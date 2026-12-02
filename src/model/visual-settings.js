/**
 * Which graphics pack the game draws with (S240).
 *
 * The player asked for it (verbatim): "en design hemos implementado otros graficos para el
 * juego, teniendo ahora dos, pon en configuracion un selector para poder elegir uno u otro",
 * and named where the two live: "tenemos en esta rama uno y en la rama develop otro". The
 * illustrated pack is the vector art this branch carries (`assets/visual-v1/`); the classic
 * one is the procedural Canvas drawing `develop` shipped, which is still here as the fallback
 * every drawing helper already keeps.
 *
 * The rule this file exists for: choosing a pack only chooses which of the two drawings wins.
 * Neither pack may leave the game unplayable, so a pack the player picked never removes the
 * procedural art — it only stops the vector sheets from being drawn on top of it.
 */

/**
 * The live pack, as the number the settings model stores and the renderer reads.
 *
 * 1 is the illustrated pack, 0 the classic one. The number is not an accident: the whole
 * settings system is numeric (S33), so the stored value, its default, its clamp and its
 * reload all come from `SETTINGS_FIELDS` without a special case.
 */
export const VISUAL = { pack: 1 };

/** The two packs, in the order the selector shows them. */
export const VISUAL_PACKS = Object.freeze([
  { value: 0, id: "classic", label: "settings.visual.classic" },
  { value: 1, id: "illustrated", label: "settings.visual.illustrated" },
]);

/** The pack id a stored value means, or `null` for anything that is not a pack. */
export function packOf(value) {
  const pack = VISUAL_PACKS.find((entry) => entry.value === Number(value));
  return pack ? pack.id : null;
}

/**
 * Whether one atlas of the illustrated pack may be drawn.
 *
 * Both arguments are explicit so the answer is a pure question about the pack, and the
 * renderer can ask it every frame without reading module state it does not own. An atlas the
 * illustrated pack does not declare is never drawn, whatever the player chose.
 */
export function assetsVisible(pack, atlas) {
  if (Number(pack) !== 1) return false;
  return Object.prototype.hasOwnProperty.call(ILLUSTRATED_ATLASES, atlas);
}

/** The atlas keys the illustrated pack owns; the classic pack owns none of them. */
export const ILLUSTRATED_ATLASES = Object.freeze({
  fleetAlly: true,
  fleetHostile: true,
  ocean: true,
  shallow: true,
  effects: true,
  icons: true,
});

/** Whether the live pack is the illustrated one, read fresh so a change lands on the next frame. */
export const illustratedInForce = () => Number(VISUAL.pack) === 1;
