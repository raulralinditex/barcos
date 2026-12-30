/**
 * S343, S344: the land of the sea, drawn from the model's geography.
 *
 * The rule is that shallow water is a wall (S339). An invisible wall reads as a bug, so the shoal has
 * to be visible: a hull approaching a beach must be able to see the water pale before it becomes
 * something she cannot cross (S343). And an island has to look like an island — beach, woods,
 * mountains (S344) — which is the one part of this feature that decides nothing, and therefore must
 * not touch any rule.
 *
 * This module only draws. It takes a context, the terrain and the camera, and it paints; it owns no
 * canvas, no state and no document, so it can be tested without a browser. The geography itself is
 * `src/model/terrain.js`.
 *
 * The sea is drawn by painting depth, not shapes: each island is filled with shoal bands before
 * the beach and land, so the colours come from the same `depthAt` the rule uses. Two
 * clients with one seed paint the same coast because they ask the same function.
 */

import { TERRAIN, shoalWidthAt, shoreRadiusAt } from "../model/terrain.js";

/** The palette of the coast. Land first, then the water getting deeper, in metres. */
export const COAST_PAINT = {
  land: "#5d6b45",
  sand: "#c9b98a",
  foam: "rgba(240,244,238,0.55)",
  shoal: "rgba(96,168,168,0.55)",
  shelf: "rgba(58,124,150,0.42)",
  mountain: "#7a7563",
  mountainLit: "#9c9682",
  wood: "#3f5436",
};

/**
 * How many bands the shoal is drawn in. More bands is a smoother gradient and more work per frame;
 * five is enough that the eye reads a slope instead of a step, which is all S343 asks.
 */
const SHOAL_BANDS = 5;

/**
 * How much of an island is beach, as a fraction of her shore (S344).
 *
 * The sand is a RIM, not the whole island: measured on a capture, painting the sand over everything
 * inside the waterline made the land one pale blob with the woods floating on it.
 */
const BEACH_FRACTION = 0.12;

// The model's terrain is static for a seed. Weak keys let old seas be collected on a seed change.
const terrainLayers = new WeakMap();

// Record once for contexts without Path2D (including test doubles), and compile the same commands
// into native paths for the browser. Base and relief are separate so the minimap shares the coast.
function recordLayer(draw) {
  const commands = [];
  const recorder = new Proxy({}, {
    get: (_target, name) => (...args) => commands.push({ name, args }),
    set: (_target, name, value) => { commands.push({ name, value }); return true; },
  });
  draw(recorder);
  return { commands, native: null };
}

function paintLayer(ctx, layer) {
  const nativeContext = typeof Path2D === "function" &&
    typeof CanvasRenderingContext2D === "function" && ctx instanceof CanvasRenderingContext2D;
  if (!nativeContext) {
    for (const command of layer.commands) {
      if (command.args) ctx[command.name](...command.args);
      else ctx[command.name] = command.value;
    }
    return;
  }
  if (!layer.native) {
    const operations = [];
    let path;
    for (const command of layer.commands) {
      if (command.name === "beginPath") path = new Path2D();
      else if (["moveTo", "lineTo", "quadraticCurveTo", "arc", "closePath"].includes(command.name)) {
        path[command.name](...command.args);
      } else if (command.name === "fill" || command.name === "stroke") {
        operations.push({ name: command.name, path });
      } else operations.push(command);
    }
    layer.native = operations;
  }
  for (const operation of layer.native) {
    if (operation.path) ctx[operation.name](operation.path);
    else ctx[operation.name] = operation.value;
  }
}

// Use a conservative bound before constructing paths, including shelf, relief and foam. Bounds are
// in world metres; absent or invalid bounds deliberately disable culling (the whole minimap).
function outsideView(island, camera) {
  const bounds = camera?.bounds;
  if (!bounds || ![bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(Number.isFinite) ||
      bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) return false;
  const x = Number(island.x);
  const y = Number(island.y);
  const radius = Number(island.radiusM);
  const shelf = Number.isFinite(Number(island.shelfM)) ? Number(island.shelfM) : TERRAIN.shelfM;
  if (![x, y, radius, shelf].every(Number.isFinite) || radius <= 0 || shelf < 0) return false;
  const shore = radius * (1 + Math.max(0, TERRAIN.shapeAmount));
  const reach = 2 * shore + shelf + Math.max(1.5, shelf * 0.03) + 4 / Math.max(Number(camera.pxPerM) || 1, 0.0001);
  return x + reach < bounds.minX || x - reach > bounds.maxX ||
    y + reach < bounds.minY || y - reach > bounds.maxY;
}

/**
 * Draw the whole coast of a sea. The context is in world metres; optional camera bounds cull
 * off-screen islands, while the minimap omits bounds and paints every island.
 */
export function drawTerrain(ctx, terrain, camera = {}) {
  if (!ctx || typeof ctx.beginPath !== "function") return;
  const islands = Array.isArray(terrain?.islands) ? terrain.islands : [];
  if (islands.length === 0) return;

  const pxPerM = Number(camera?.pxPerM);
  // Below this the coast is a couple of pixels: not worth the rings, and the relief would be noise.
  const detailed = !Number.isFinite(pxPerM) || pxPerM > 0.08;

  let cache = terrainLayers.get(terrain);
  if (!cache || cache.seed !== terrain.seed) {
    cache = { seed: terrain.seed, islands: new WeakMap() };
    terrainLayers.set(terrain, cache);
  }
  const visible = [];
  for (const island of islands) {
    if (!island || typeof island !== "object" || !Number.isFinite(Number(island.radiusM)) || outsideView(island, camera)) continue;
    let layers = cache.islands.get(island);
    if (!layers) {
      layers = {
        shoal: recordLayer((recorder) => drawShoal(recorder, island)),
        land: recordLayer((recorder) => drawIsland(recorder, island)),
        relief: null,
      };
      cache.islands.set(island, layers);
    }
    visible.push({ island, layers });
    paintLayer(ctx, layers.shoal);
  }
  // Islands can overlap: all shoals must be below all land, not only their own island's land.
  for (const { island, layers } of visible) {
    paintLayer(ctx, layers.land);
    if (detailed) {
      if (!layers.relief) layers.relief = recordLayer((recorder) => drawRelief(recorder, terrain, island, Number(island.radiusM)));
      paintLayer(ctx, layers.relief);
    }
  }
}

/**
 * The outline of one island as a closed polygon (S346).
 *
 * Built from `shoreRadiusAt`, the same function the depth rule asks, so the coast the player sees is
 * exactly the coast a hull is refused by. `scale` lets a caller draw a ring outside the shore — the
 * shoal bands — without asking the model for a second shape.
 */
function islandOutline(island, { scale = 1, points = TERRAIN.shapePoints } = {}) {
  const count = Math.max(12, Math.min(256, Math.round(points)));
  const outline = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const shore = shoreRadiusAt(island, angle) * scale;
    outline.push({
      x: Number(island.x) + Math.cos(angle) * shore,
      y: Number(island.y) + Math.sin(angle) * shore,
    });
  }
  return outline;
}

/**
 * Trace a closed outline, smoothed (S346).
 *
 * A coast drawn as straight segments between sampled points reads as a polygon: measured at the
 * project's scale, 64 points around an island left 35 px between corners, which is a shape with
 * visible edges. The outline is joined with quadratic curves through the midpoints of each segment,
 * which is smooth at every sample without needing a second, denser sampling.
 */
function tracePolygon(ctx, outline) {
  if (!Array.isArray(outline) || outline.length < 3) return false;
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  ctx.beginPath();
  const start = midpoint(outline[outline.length - 1], outline[0]);
  ctx.moveTo(start.x, start.y);
  for (let index = 0; index < outline.length; index += 1) {
    const current = outline[index];
    const next = outline[(index + 1) % outline.length];
    const end = midpoint(current, next);
    ctx.quadraticCurveTo(current.x, current.y, end.x, end.y);
  }
  ctx.closePath();
  return true;
}

/** One island's shoal, painted before any island's land. */
function drawShoal(ctx, island) {
  // Draw the outer bands first: these are filled polygons, not hollow rings, so the beach and
  // land must be painted over them rather than tinted by them.
  //
  // B6: the rings follow the shoal s REAL width at each bearing, not a uniform shelf. A ring at
  // `radiusM + shelfM * t` painted shallow water where there was none and hid the passage at a
  // headland: measured, it drew 1564 m of shoal at a bay and 1580 m at a cape, when the water under
  // them was 300 m and 40 m.
  for (let band = SHOAL_BANDS; band >= 1; band -= 1) {
    const t = band / SHOAL_BANDS;
    tracePolygon(ctx, shoalOutline(island, t));
    // The shallowest band is the most opaque: the wall is nearest the sand, and that is what the
    // player has to read first.
    ctx.fillStyle = t > 0.5 ? COAST_PAINT.shelf : COAST_PAINT.shoal;
    ctx.globalAlpha = 0.18 + (1 - t) * 0.34;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** One island's opaque beach and land, followed by its foam line. */
function drawIsland(ctx, island) {
  const radiusM = Number(island.radiusM);
  const shelfM = Number.isFinite(Number(island.shelfM)) ? Number(island.shelfM) : TERRAIN.shelfM;
  const sandScale = 1 + (shelfM * 0.06) / radiusM;
  // Sand covers the waterline; the interior land leaves a beach rim.
  tracePolygon(ctx, islandOutline(island, { scale: sandScale }));
  ctx.fillStyle = COAST_PAINT.sand;
  ctx.fill();
  tracePolygon(ctx, islandOutline(island, { scale: sandScale - BEACH_FRACTION }));
  ctx.fillStyle = COAST_PAINT.land;
  ctx.fill();

  // The foam line: the waterline itself, where the sand and the water meet.
  tracePolygon(ctx, islandOutline(island, { scale: sandScale }));
  ctx.strokeStyle = COAST_PAINT.foam;
  ctx.lineWidth = Math.max(1.5, shelfM * 0.03);
  ctx.stroke();
}

/**
 * The relief of an island (S344): woods and mountains, derived from the seed like everything else.
 *
 * The trees stand in the outer ring, where the land is low; the peaks rise in the middle. Both are
 * placed by a deterministic scatter over the island's disc, so the same seed gives the same woods
 * and two clients draw the same mountain in the same place.
 */
function drawRelief(ctx, terrain, island, radiusM) {
  const seed = Number(terrain?.seed);
  const base = Number.isFinite(seed) ? seed >>> 0 : 0;
  const islandIndex = Math.max(0, Math.round(Math.abs(Number(island.x) + Number(island.y))));
  // A cheap deterministic scatter: the same island always grows the same trees.
  const scatter = (salt) => {
    let t = (base + Math.imul(islandIndex + 1, 0x9e3779b9) + Math.imul(salt, 0x85ebca6b)) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Where the land is, at a bearing (S346). The shore is irregular, so placing relief at a fraction
  // of the NOMINAL radius puts trees in the sea wherever the coast runs inward: measured on a
  // capture, and now impossible by construction because every point is asked of the shore.
  const onLand = (angle, fraction) => {
    const shore = shoreRadiusAt(island, angle);
    return {
      shore,
      x: island.x + Math.cos(angle) * shore * fraction,
      y: island.y + Math.sin(angle) * shore * fraction,
    };
  };

  // Peaks: three at most, always inside the shore so they read as the island's own mountains.
  const peaks = 2 + Math.floor(scatter(1) * 2);
  for (let index = 0; index < peaks; index += 1) {
    const angle = scatter(10 + index) * Math.PI * 2;
    const foot = onLand(angle, 0.1 + scatter(20 + index) * 0.18);
    const height = foot.shore * (0.2 + scatter(30 + index) * 0.16);
    const width = height * (1 + scatter(40 + index) * 0.35);
    const { x, y } = foot;

    ctx.beginPath();
    ctx.moveTo(x - width / 2, y + height * 0.35);
    ctx.lineTo(x, y - height * 0.65);
    ctx.lineTo(x + width / 2, y + height * 0.35);
    ctx.closePath();
    ctx.fillStyle = COAST_PAINT.mountain;
    ctx.fill();
    // A lit face, so a mountain is not a flat triangle.
    ctx.beginPath();
    ctx.moveTo(x, y - height * 0.65);
    ctx.lineTo(x + width / 2, y + height * 0.35);
    ctx.lineTo(x + width * 0.06, y + height * 0.35);
    ctx.closePath();
    ctx.fillStyle = COAST_PAINT.mountainLit;
    ctx.fill();
  }

  // Woods: a scatter of small crowns in the outer ring, where the land is low and flat.
  const trees = 8 + Math.floor(scatter(2) * 8);
  for (let index = 0; index < trees; index += 1) {
    const angle = scatter(50 + index) * Math.PI * 2;
    // The outer ring, where the land is low: a fraction of THIS bearing's shore, never of the
    // nominal radius.
    const { x, y } = onLand(angle, 0.5 + scatter(60 + index) * 0.38);
    const size = Math.max(1.2, radiusM * (0.018 + scatter(70 + index) * 0.014));
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = COAST_PAINT.wood;
    ctx.fill();
  }
}

/**
 * The coastline as polylines, for a chart that draws with lines instead of rings (the minimap).
 *
 * Each island answers one closed ring at its waterline. A caller that wants the shoal as well can
 * ask for a second ring; the minimap only needs the land, because at that scale the shoal is a
 * pixel.
 */
export function terrainCoastLines(terrain, { pxPerM = 0.4, segments = 48 } = {}) {
  const islands = Array.isArray(terrain?.islands) ? terrain.islands : [];
  const count = Math.max(12, Math.min(96, Math.round(segments)));
  const lines = [];
  for (const island of islands) {
    const radiusM = Number(island?.radiusM);
    if (!Number.isFinite(radiusM) || radiusM <= 0) continue;
    const points = [];
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2;
      // S346: the chart's coast is the island's own outline too, not a circle.
      const shore = shoreRadiusAt(island, angle);
      points.push({
        x: Number(island.x) + Math.cos(angle) * shore,
        y: Number(island.y) + Math.sin(angle) * shore,
      });
    }
    lines.push({ id: island.id, points });
  }
  return lines;
}

/**
 * One band of the shoal, following its real width (B6).
 *
 * `t` runs from 1 (the outer edge of the shoal, where the water falls away) to 0 (the sand). The ring
 * for a bearing sits at the shore plus that fraction of the shoal's OWN width there, so a bay paints a
 * wide band and a cape paints almost none. That is what makes the passage at a headland visible: the
 * player reads where the shallow water stops.
 */
function shoalOutline(island, t) {
  const count = Math.max(12, Math.min(256, Math.round(TERRAIN.shapePoints)));
  const outline = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const shore = shoreRadiusAt(island, angle);
    const width = shoalWidthAt(island, angle);
    // The outermost band (t=1) ends at the shelf edge, where the water is open. The innermost (t=0) ends
    // at the shoal s own edge, which is the line the player reads: a bay pushes it far out, a cape
    // keeps it against the sand.
    const shelfM = Number.isFinite(Number(island.shelfM)) ? Number(island.shelfM) : TERRAIN.shelfM;
    const reach = shore + width * (1 - t) + shelfM * t;
    outline.push({
      x: Number(island.x) + Math.cos(angle) * reach,
      y: Number(island.y) + Math.sin(angle) * reach,
    });
  }
  return outline;
}
