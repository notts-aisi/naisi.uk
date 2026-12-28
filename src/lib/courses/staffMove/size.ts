import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { loadPlacingBoard } from "@/lib/applications/intakes/placing/load";
import { PLACING_WARNING_KINDS, warningsOfPlacing, type PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { askWarningsAgain, type WarningsChecked } from "@/lib/applications/intakes/placing/warningsAgain";
import type { SessionUser } from "@/lib/firebase/session";
import type { MoveFacts } from "./plan";

/**
 * A GROUP'S SIZE, ON A MOVE FOR GOOD MADE FROM THE PEOPLE TAB, on a run an
 * intake of a per-course term names (`MoveFacts.intake`). There, as on the
 * intake's placing board, a group's places are no wall: a group at or over
 * its size is offered like any other and the move is never refused for it.
 * Instead the board's own warning is asked, in the board's own words:
 * "{group} already has {n}, the group size for this course." at its size,
 * "{group} already has {n}, over its size of {N}." over it (`sizeBar`, the
 * bar's bold part; never its "Nobody is emailed.", since a move emails).
 *
 * ONE ANSWER, THE BOARD'S: the size and the count are the board's
 * (`loadPlacingBoard`, behind the board's own gate, an admin or the intake's
 * lead, the people this page and its route admit), worked out by the same
 * function the board asks (`warningsOfPlacing`), so the move page warns
 * exactly when the board would. The board's other two warnings (a campus,
 * two groups at once) are the board's alone and are not asked here.
 *
 *  - `sizeWordsOf`: for the page and the preview, the sentence for each
 *    group a move could go to that is at or over its size, from one read.
 *  - `askSizeAgain`: at the press, the warning worked out again from what is
 *    stored then (`askWarningsAgain`, the allocate route's own); the move's
 *    own transaction then finds the group and the place unchanged
 *    (`stillAsChecked`), or asks again.
 *
 * On any other run nothing here reads anything. Nothing here writes.
 */

/** The warning's kind, as the press names it back (`warningsSeen`). */
export const SIZE_WARNING: PlacingWarningKind = "size";

/** For each group of the run a move could go to, the board's sentence for it at or over its size. Empty on any other run. */
export async function sizeWordsOf(db: Firestore, actor: SessionUser, facts: MoveFacts, now: Date): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!facts.intake) return out;
  const board = await loadPlacingBoard(db, actor, facts.intake.termId, facts.intake.intakeId, "all", now);
  if (board.status !== "ok" || board.view.runId !== facts.run.id) return out;
  for (const group of facts.groups) {
    if (group.archived || group.id === facts.from.id) continue;
    const size = warningsOfPlacing(board.view, facts.person.uid, group.id).find((warning) => warning.kind === SIZE_WARNING);
    if (size) out.set(group.id, size.words.lead);
  }
  return out;
}

export type SizeAsked =
  /** Not a run an intake names, or nobody the board knows: nothing is asked. */
  | { kind: "not-asked" }
  /** The group is at or over its size and the press did not say it was shown: the board's sentence. */
  | { kind: "ask"; sentence: string }
  /** Nothing to ask: write, if the move's own transaction finds these unchanged. */
  | { kind: "clear"; checked: WarningsChecked };

/** The board's other two warnings, never asked here. */
const NOT_ASKED_HERE = PLACING_WARNING_KINDS.filter((kind) => kind !== SIZE_WARNING);

/** At the press: the size warning, from what is stored now, unless the press said it was shown. */
export async function askSizeAgain(
  db: Firestore,
  actor: SessionUser,
  facts: MoveFacts,
  toGroupId: string,
  seen: readonly PlacingWarningKind[],
  now: Date,
): Promise<SizeAsked> {
  if (!facts.intake) return { kind: "not-asked" };
  const again = await askWarningsAgain(db, actor, facts.intake, facts.run.id, { uid: facts.person.uid, groupId: toGroupId }, [...NOT_ASKED_HERE, ...seen], now);
  if (again.kind !== "ask") return again;
  const size = again.warnings.find((warning) => warning.kind === SIZE_WARNING);
  return size ? { kind: "ask", sentence: size.words.lead } : { kind: "not-asked" };
}
