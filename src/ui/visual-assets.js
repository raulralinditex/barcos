/**
 * Non-blocking browser image cache for the approved visual atlas sheets.
 *
 * Canvas drawing must remain live while SVGs decode: every caller checks `drawVisualFrame`'s
 * boolean and keeps the existing procedural art as its fallback. No animation/game state waits on
 * a network or decode promise.
 */
import { iconFrame } from "../model/visual-atlas.js";
import { assetsVisible, illustratedInForce } from "../model/visual-settings.js";

const ASSET_PATHS = Object.freeze({
  fleetAlly: "../../assets/visual-v1/fleet-ally.svg",
  fleetHostile: "../../assets/visual-v1/fleet-hostile.svg",
  ocean: "../../assets/visual-v1/ocean-128.svg",
  shallow: "../../assets/visual-v1/shallow-128.svg",
  effects: "../../assets/visual-v1/effects-atlas.svg",
  icons: "../../assets/visual-v1/icons-ui-atlas.svg",
});

const urls = Object.freeze(Object.fromEntries(
  Object.entries(ASSET_PATHS).map(([key, path]) => [key, new URL(path, import.meta.url).href]),
));

let images = null;
const patterns = new WeakMap();
const scaledTiles = new Map();

/** Start all local SVG requests once; callers never await this from the frame loop. */
export function preloadVisualAssets() {
  if (images || typeof Image === "undefined") return;
  images = Object.create(null);
  for (const [key, src] of Object.entries(urls)) {
    const image = new Image();
    image.decoding = "async";
    image.src = src;
    if (typeof image.decode === "function") image.decode().catch(() => {});
    images[key] = image;
  }
}

/**
 * An atlas that has decoded pixels and whose pack the player is actually drawing with, or null
 * so the caller can draw its procedural fallback.
 *
 * The pack check lives here and not in the callers: every drawing site asks this same
 * question, and a pack that is off has to look exactly like art that has not decoded yet — the
 * procedural fallback, never an empty frame.
 */
export function visualImage(key) {
  if (!assetsVisible(illustratedInForce() ? 1 : 0, key)) return null;
  const image = images?.[key];
  return image?.complete && image.naturalWidth > 0 ? image : null;
}

/** A cached repeating tile for one Canvas context; the scale changes only its visual frequency. */
export function visualPattern(ctx, key, scale = 1, angle = 0) {
  const image = visualImage(key);
  if (!ctx || !image || !Number.isFinite(scale) || scale <= 0) return null;
  let cache = patterns.get(ctx);
  if (!cache) {
    cache = new Map();
    patterns.set(ctx, cache);
  }
  const turn = Number.isFinite(angle) ? angle : 0;
  const cacheKey = `${key}:${scale}:${turn}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const pattern = ctx.createPattern(image, "repeat");
  if (!pattern) return null;
  if (scale !== 1 || turn !== 0) {
    if (typeof pattern.setTransform === "function" && typeof DOMMatrix === "function") {
      // The tile is turned by `turn` and scaled by `scale`: its crests follow the wind (S-waves).
      const c = Math.cos(turn) * scale;
      const s = Math.sin(turn) * scale;
      pattern.setTransform(new DOMMatrix([c, s, -s, c, 0, 0]));
    } else if (scale !== 1) {
      // Older mobile Canvas implementations lack CanvasPattern.setTransform; a cached scaled
      // canvas gives the same tile frequency without a per-frame allocation.
      const tileKey = `${key}:${scale}`;
      let tile = scaledTiles.get(tileKey);
      if (!tile) {
        tile = document.createElement("canvas");
        tile.width = Math.max(1, Math.round(image.naturalWidth * scale));
        tile.height = Math.max(1, Math.round(image.naturalHeight * scale));
        tile.getContext("2d")?.drawImage(image, 0, 0, tile.width, tile.height);
        scaledTiles.set(tileKey, tile);
      }
      const scaledPattern = ctx.createPattern(tile, "repeat");
      if (!scaledPattern) return null;
      cache.set(cacheKey, scaledPattern);
      return scaledPattern;
    }
  }
  cache.set(cacheKey, pattern);
  return pattern;
}

/** Draw one source cell; invalid/missing optional art returns false instead of interrupting a frame. */
export function drawVisualFrame(ctx, key, source, destination) {
  const image = visualImage(key);
  const values = [source?.x, source?.y, source?.width, source?.height,
    destination?.x, destination?.y, destination?.width, destination?.height];
  if (!ctx || !image || values.some((value) => !Number.isFinite(value)) ||
      source.width <= 0 || source.height <= 0 || destination.width <= 0 || destination.height <= 0) {
    return false;
  }
  try {
    ctx.drawImage(
      image,
      source.x, source.y, source.width, source.height,
      destination.x, destination.y, destination.width, destination.height,
    );
    return true;
  } catch {
    // Art is optional; the procedural fallback is safer than taking down the frame loop.
    return false;
  }
}

/** Add a decorative CSS sprite to a label without changing its accessible text. */
export function applyVisualIcon(node, icon) {
  if (!node) return false;
  // The classic pack has no icon atlas: the label stays text-only, exactly as it read before.
  if (!illustratedInForce()) {
    node.classList.remove("has-visual-icon");
    return false;
  }
  const rect = iconFrame(icon);
  if (!rect) return false;
  // 32px source cells scale to 12px icons in the dense HUD. The label stays the accessible name.
  const scale = 12 / 32;
  node.classList.add("has-visual-icon");
  node.style.setProperty("--visual-icon-x", `${-rect.x * scale}px`);
  node.style.setProperty("--visual-icon-y", `${-rect.y * scale}px`);
  return true;
}

export { ASSET_PATHS };
