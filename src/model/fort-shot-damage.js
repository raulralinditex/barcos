/**
 * The existing fort-volley damage split, shared by friendly and occupied forts.
 * Callers retain hit/catalogue guards, range gates, RNG and visual effects. The scale
 * is supplied at the time of the shot so live combat configuration is never cached.
 */
export function fortShotDamage(piece, ammo, distance, damageScale) {
  const falloff = 1 - 0.5 * (distance / piece.rangeM);
  const total = piece.shotKg * ammo.massFactor * damageScale * falloff;
  return {
    hull: total * ammo.damageSplit.hull,
    rigging: total * ammo.damageSplit.rigging,
    crew: total * ammo.damageSplit.crew,
  };
}
