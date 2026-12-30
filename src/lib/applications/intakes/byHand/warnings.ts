import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { loadPlacingBoard } from "../placing/load";
import { warningsOfPlacing, type PlacingWarning } from "../placing/model";
import { weekOfSomebody } from "../whenFree/read";

/**
 * WHAT THE PLACING BOARD WOULD WARN OF, before a place is given by hand into
 * a group: the board's own reader and its own rule (`loadPlacingBoard`,
 * `warningsOfPlacing`), with the person drawn as the board draws anybody
 * holding a place in no group yet (their saved week and campuses, or none on
 * file). Never a second rule: a group's size is what the board says it is.
 *
 * Of the board's warnings, the add asks two: the group already has its size
 * in it, and it meets at the same time as a group of theirs on another course
 * this term. Each is a question, never a refusal. Behind the board's own gate
 * (an admin or the intake's lead); for anybody else, or with no board, there
 * is nothing to ask. Nothing here writes.
 */

/** The two kinds of the board's warning an add asks. */
export const ADD_PLACING_KINDS = ["size", "two-groups"] as const;

export async function placingWarningsOfAdd(
  db: Firestore,
  actor: SessionUser,
  at: { termId: string; intakeId: string },
  person: { uid: string; name: string },
  groupId: string,
  now: Date,
): Promise<PlacingWarning[]> {
  const week = await weekOfSomebody(db, person.uid);
  const board = await loadPlacingBoard(db, actor, at.termId, at.intakeId, "all", now, {
    uid: person.uid,
    name: person.name,
    status: "coming",
    group: null,
    week: week.week,
    campuses: week.campuses,
    confirmedAt: null,
    placeBy: null,
    offerUnanswered: false,
    // Somebody about to be given a place by hand.
    place: { via: "hand", namedGroup: false, saidYes: false },
  });
  if (board.status !== "ok") return [];
  return warningsOfPlacing(board.view, person.uid, groupId).filter((warning) => (ADD_PLACING_KINDS as readonly string[]).includes(warning.kind));
}
