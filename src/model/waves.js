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

/**
 * S328: the tile turns in steps of 5 degrees, not 1.
 *
 * A new step is a NEW pattern: `visualPattern` caches one canvas pattern per turn, and building one
 * means a `DOMMatrix` and a new tile. At 1 degree the sea rebuilt its pattern every few frames as
 * the wind crept round, which the player read as the water lashing about (verbatim: "la simulacion
 * de las olas en el mar es muy agresiva"). At 5 degrees the crests move in steps the eye reads as
 * calm water, and the pattern is rebuilt five times less often.
 *
 * Five, not four: 90 is a whole number of 5-degree steps (18), so a cardinal wind still draws its
 * crests exactly perpendicular. With 4 the quarter turn landed on 92 degrees, and the sea was
 * visibly crooked at the four winds the player sees most.
 *
 * The cost is accuracy elsewhere: a crest can be up to 2.5 degrees off perpendicular to the wind
 * instead of half. That is not visible on a 128 px tile, and the rule the player asked for — crests
 * perpendicular to the wind — still holds to the eye.
 */
import { WIND } from "./wind.js";

const QUANTUM = (5 * Math.PI) / 180;

/** The turn, in radians, that makes the tile's crests perpendicular to a wind of `direction`. */
export function waveTileAngle(direction) {
  const wind = Number(direction);
  if (!Number.isFinite(wind)) return 0;
  const steps = Math.round((wind + Math.PI / 2) / QUANTUM);
  return steps * QUANTUM;
}

/**
 * S369: how strongly the swell is painted, so the sea says how hard it blows.
 *
 * The player's rule (verbatim): "la ola se hace mas marcada con el viento, ademas para saber hacia
 * donde va, el dibujo de la ola es con una cresta mas clara sobre fondo azul, pues en el sentido del
 * viento el cambio entre cresta y mar es mas abrupto que en el lado en contra de viento".
 *
 * Two halves, deliberately split: the DIRECTION lives in the tile (S369's asymmetric crest, whose
 * abrupt edge is on the downwind side) and the STRENGTH lives here, as one opacity multiplier. A
 * calm sea is barely there; a fresh wind makes the crests read at a glance.
 *
 * A strength that cannot be read answers a calm sea: the tile is still drawn, faintly, so a broken
 * save costs the player nothing.
 */
export function waveSwell(strengthKn) {
  const kn = Number(strengthKn);
  if (!Number.isFinite(kn)) return CALM_WEIGHT;
  const span = WIND.maxStrengthKn - WIND.minStrengthKn;
  if (!(span > 0)) return CALM_WEIGHT;
  const fraction = Math.max(0, Math.min(1, (kn - WIND.minStrengthKn) / span));
  return CALM_WEIGHT + (1 - CALM_WEIGHT) * fraction;
}

const CALM_WEIGHT = 0.18;
