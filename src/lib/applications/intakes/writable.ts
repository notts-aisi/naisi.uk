/**
 * WHETHER A STORED TERM TAKES WRITES. One question, asked by every writer of
 * a per-course term, an intake on one, or any of a term's collections
 * (`./collections.ts`), inside the transaction that writes, of the term
 * document that transaction read.
 *
 * A term refuses writes while it is being destroyed, and once it is archived:
 *
 *  - BEING DESTROYED. The round destroy (`src/lib/admissions/destroy.ts`)
 *    marks the round `destroying` before its first delete and removes it in
 *    pages, so between two pages the term is half gone. A run, a side
 *    document or a question set made then would be made on a term whose next
 *    page deletes what it hangs from, or, once the round itself has gone, be
 *    left with nothing that names it.
 *  - ARCHIVED. The combined form's own writers refuse an archived form
 *    (`closedToNewProgrammes` in `../lifecycle/status.ts`), and a term is
 *    held to the same.
 *
 * It fails closed: any stored value for either field that is not absent,
 * null or false reads as set.
 *
 * Pure, with no Firestore import: handed what the transaction read.
 * `tests/intakes-term-writes.test.mjs` lists every function under
 * `src/lib/applications/intakes/` that writes, with where it asks this.
 */

export const TERM_BEING_DESTROYED = "This term is being destroyed, so nothing more can be added to it.";
export const TERM_ARCHIVED = "This term is archived, so nothing more can be added to it.";

const isSet = (v: unknown): boolean => v !== undefined && v !== null && v !== false;

/** Why this stored term takes no writes, as the one sentence a writer refuses with, or null when it does. */
export function termRefusesWrites(stored: unknown): string | null {
  const raw = stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  if (isSet(raw.destroying)) return TERM_BEING_DESTROYED;
  if (isSet(raw.archived)) return TERM_ARCHIVED;
  return null;
}
