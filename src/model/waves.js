/**
 * The wave lines of the illustrated chart follow the wind (player's request, verbatim: "esas lineas
 * tienen que ser coherentes con el viento, siendo perpendiculares a el").
 *
 * The ocean tile draws its crests horizontally, which is the direction a tile has at zero turn. A
 * crest perpendicular to the wind is the wind's direction plus a quarter turn, so the tile is turned
 * by that much. The angle is rounded to whole degrees: a wind that turns a fraction of a degree in
 * a frame keeps the same tile, so the sea does not rebuild its pattern every frame. The rounding
 * means a crest can be at most half a degree off perpendicular.
 *
 * Pure: the same direction in, the same turn out.
 */

const QUANTUM = Math.PI / 180;

/** The turn, in radians, that makes the tile's crests perpendicular to a wind of `direction`. */
export function waveTileAngle(direction) {
  const wind = Number(direction);
  if (!Number.isFinite(wind)) return 0;
  const steps = Math.round((wind + Math.PI / 2) / QUANTUM);
  return steps * QUANTUM;
}
