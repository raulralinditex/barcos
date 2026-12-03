/**
 * S250: one bad step must not cost the voyage.
 *
 * The player reported (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se
 * mueven ni hacen nada". It was not a drawing problem: an exception inside the sea's frame loop
 * killed the `requestAnimationFrame`, so the world stopped updating and the last frame stayed on
 * screen with the sails painted on it, frozen. It was the second time that class of bug bit — S235
 * was an unvalidated encounter entry — and the fix for S235 was one more field check, which is why
 * it bit again somewhere else.
 *
 * So this is the net, not another field: a step runs, and if it throws the caller keeps its world
 * and is told once. The sea still has to find and fix the throw; what it must never do again is
 * stop sailing because of it.
 *
 * Pure and UI-free: the sea passes the work and the reporter, and gets an answer back.
 */

/**
 * Run `step`, and report a throw instead of letting it escape.
 *
 * Answers `{ ok, value }` on success and `{ ok: false, error }` on failure. A missing reporter is
 * not an error: a caller that only wants the net does not have to pass one. A reporter that throws
 * is swallowed too — it is the last line, and a guard whose reporter can throw has bought nothing.
 */
export function runGuarded(step, report) {
  try {
    return { ok: true, value: step() };
  } catch (error) {
    try {
      if (typeof report === "function") report(error);
    } catch {
      /* the reporter is the last line: a broken one must not resurrect the failure */
    }
    return { ok: false, error };
  }
}
