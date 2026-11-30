/** Draw the shipyard silhouette using the current canvas size and display scale. */
export function drawShip(ship, { canvas, t, fmtTwo, view }) {
  const ctx = canvas.getContext("2d");
  const dpr = view.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth || 900;
  const cssHeight = 300;

  if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const hull = ship.hull;
  const longest = 55;
  const scale = Math.min(1, (cssWidth * 0.74) / (longest * 10));
  const lengthPx = hull.lengthM * 10 * scale;
  const beamPx = Math.max(26, hull.beamM * 6 * scale);
  const cx = cssWidth / 2;
  const cy = cssHeight * 0.56;

  // waterline
  ctx.strokeStyle = "rgba(23,54,93,0.22)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i += 1) {
    const y = cy + beamPx * 0.42 + i * 9;
    ctx.beginPath();
    ctx.moveTo(cx - lengthPx * 0.7, y);
    ctx.bezierCurveTo(
      cx - lengthPx * 0.2, y + 3,
      cx + lengthPx * 0.2, y - 3,
      cx + lengthPx * 0.7, y,
    );
    ctx.stroke();
  }

  // hull outline: a pointed bow to the right, a squared stern to the left
  const halfLen = lengthPx / 2;
  const halfBeam = beamPx / 2;
  ctx.beginPath();
  ctx.moveTo(cx - halfLen, cy - halfBeam * 0.55);
  ctx.lineTo(cx + halfLen * 0.55, cy - halfBeam * 0.78);
  ctx.quadraticCurveTo(cx + halfLen * 1.06, cy - halfBeam * 0.3, cx + halfLen, cy);
  ctx.quadraticCurveTo(cx + halfLen * 1.06, cy + halfBeam * 0.3, cx + halfLen * 0.55, cy + halfBeam * 0.78);
  ctx.lineTo(cx - halfLen, cy + halfBeam * 0.55);
  ctx.quadraticCurveTo(cx - halfLen * 1.05, cy, cx - halfLen, cy - halfBeam * 0.55);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, cy - halfBeam, 0, cy + halfBeam);
  grad.addColorStop(0, "#3c5a7a");
  grad.addColorStop(0.5, "#22384f");
  grad.addColorStop(1, "#152435");
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "#0f1a26";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // deck line
  ctx.strokeStyle = "rgba(244,239,228,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - halfLen * 0.94, cy);
  ctx.lineTo(cx + halfLen * 0.92, cy);
  ctx.stroke();

  // masts
  const mastPositions = [0.18, 0.0, -0.22];
  ctx.strokeStyle = "#5b4a33";
  ctx.lineWidth = 2.4;
  for (const pos of mastPositions) {
    const x = cx + halfLen * pos;
    ctx.beginPath();
    ctx.moveTo(x, cy - halfBeam * 0.1);
    ctx.lineTo(x, cy - beamPx * 1.25);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - beamPx * 0.26, cy - beamPx * 0.55);
    ctx.lineTo(x + beamPx * 0.26, cy - beamPx * 0.55);
    ctx.stroke();
  }

  // gun ports: one square per piece, upper row to starboard, lower row to port
  const sides = ship.guns.sides;
  const maxSide = Math.max(hull.maxPiecesPerSide, 1);
  const portSize = Math.max(4, Math.min(9, lengthPx / (maxSide * 2.6)));
  const usable = lengthPx * 0.72;
  const startX = cx - usable / 2;

  const drawRow = (count, y, sign) => {
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const x = startX + usable * t;
      const taper = 1 - Math.abs(t - 0.45) * 0.5;
      ctx.fillStyle = "#0a0f14";
      ctx.fillRect(x - portSize / 2, y - portSize / 2, portSize, portSize * taper);
      ctx.strokeStyle = "rgba(184,134,11,0.85)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - portSize / 2, y - portSize / 2, portSize, portSize * taper);

      // a stub of barrel poking out on the side that faces the viewer
      ctx.strokeStyle = "#1c1c1c";
      ctx.lineWidth = Math.max(1.4, portSize * 0.28);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + sign * portSize * 0.9);
      ctx.stroke();
    }
  };

  drawRow(sides.babor, cy + halfBeam * 0.34, 1);
  drawRow(sides.estribor, cy - halfBeam * 0.34, -1);

  // swivels ride the rail on the centre line: a pivot post, not a gun port (S20)
  for (let i = 0; i < sides.swivel; i += 1) {
    const frac = sides.swivel === 1 ? 0.5 : i / (sides.swivel - 1);
    const x = startX + usable * frac;
    ctx.beginPath();
    ctx.arc(x, cy, Math.max(2.5, portSize * 0.45), 0, Math.PI * 2);
    ctx.fillStyle = "#b8860b";
    ctx.fill();
    ctx.strokeStyle = "#1c1c1c";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // side labels
  ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
  ctx.fillStyle = "rgba(23,54,93,0.75)";
  ctx.textAlign = "left";
  ctx.fillText(t("shipyard.canvasBabor", { count: sides.babor }), 10, cssHeight - 22);
  ctx.textAlign = "right";
  ctx.fillText(t("shipyard.canvasEstribor", { count: sides.estribor }), cssWidth - 10, 18);
  if (sides.swivel > 0) {
    ctx.textAlign = "center";
    ctx.fillText(t("shipyard.canvasSwivel", { count: sides.swivel }), cssWidth / 2, cssHeight - 22);
  }

  // draft marker
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(16,22,31,0.6)";
  ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(t("shipyard.canvasDraft", { value: fmtTwo.format(ship.budget.draftM) }), 10, 18);
}
