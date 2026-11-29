/**
 * S229-C: which port painting belongs to which shipyard.
 *
 * The player asked for the shipyard's "El buque" panel to show port cities (verbatim): "el panel
 * de 'El buque' sera igual, pero mostrando imagenes de ciudades portuarias". The pictures are in
 * `assets/yards/`, and this is the rule that says which yard shows which: a fact about the map,
 * not about the screen, so a new yard gets hers by adding a line here.
 *
 * Pure and storage-free: same yard, same picture.
 */

/** The paintings, in the order they were added. Each entry is a file in `assets/yards/`. */
export const YARD_PICTURES = [
  { id: "merchants-southern-port", file: "assets/yards/merchants-southern-port.jpg" },
  { id: "peeters-harbor-town", file: "assets/yards/peeters-harbor-town.jpg" },
  { id: "minderhout-harbour", file: "assets/yards/minderhout-harbour.jpg" },
  { id: "danckerts-portsmouth", file: "assets/yards/danckerts-portsmouth.jpg" },
  { id: "goupy-malta", file: "assets/yards/goupy-malta.jpg" },
];

/**
 * The painting a shipyard shows.
 *
 * The three yards of the shipped map take one each, in catalogue order, so no two ports look the
 * same. A yard the list does not reach answers by position, wrapping around: a bigger map reuses
 * the paintings instead of showing empty frames, which is honest — they are places of the same
 * world.
 */
export function yardPicture(yardId, yardIds = null) {
  if (typeof yardId !== "string" || yardId === "") return null;
  const order = Array.isArray(yardIds) && yardIds.length > 0 ? yardIds : null;
  const index = order ? Math.max(0, order.indexOf(yardId)) : 0;
  if (YARD_PICTURES.length === 0) return null;
  return YARD_PICTURES[index % YARD_PICTURES.length] ?? null;
}

/** The file of a yard's painting, or null when she has none. */
export function yardPicturePath(yardId, yardIds = null) {
  return yardPicture(yardId, yardIds)?.file ?? null;
}
