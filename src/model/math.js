/** Clamp using the same numeric coercion and NaN behaviour as Math.min/Math.max. */
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Wrap to the signed shortest-angle interval, preserving both pi boundaries. */
export const normalizeSignedAngle = (angle) => {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/** Signed smallest rotation from `from` to `to`. */
export const angleDiff = (to, from) => normalizeSignedAngle(to - from);

/** Wrap to a positive turn, preserving the sign of zero. */
export function normalizePositiveAngle(angle) {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}
