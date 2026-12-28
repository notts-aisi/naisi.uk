import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { courseEnrolmentId, normalizeCourseEnrolment, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { loadPlacingBoard } from "./load";
import { PLACING_WARNING_KINDS, warningsOfPlacing, type PlacingWarning, type PlacingWarningKind } from "./model";
import { warningQuestion } from "./words";

/**
 * THE PLACING BOARD'S WARNINGS, ASKED AGAIN AT THE PRESS. The board works its
 * three warnings out from the board it drew (`warningsOfPlacing`): somebody
 * placed where they said they cannot get to, a group at or over its size, two
 * groups of theirs in one term at the same time. A board that has gone stale
 * (two staff placing at once, a person who changed their campuses since, a
 * second place made on the term's other course) would place with no warning,
 * so the allocate route asks again, here, for a press that says which
 * warnings the person pressing was shown and said yes to (`warningsSeen`).
 *
 *  - WHO IS ASKED FOR: the board's own reader (`loadPlacingBoard`, behind its
 *    own gate: an admin or the intake's lead). Anybody else who may place on
 *    the run (a track lead) is answered as a press with no list, so nothing
 *    about a person's week or campuses is worked out for somebody who may
 *    not read it.
 *  - WHAT IS ASKED: the three warnings for the one placement, from the board
 *    read now, by the same function the board asks. A warning that applies
 *    and is not on the list is the answer: the question, with each warning's
 *    kind and words. A warning never refuses: a press naming every warning
 *    that applies is placed.
 *  - WHAT IS CHECKED AFTER: the group moved into and the person's seat, read
 *    BEFORE the board, are what the write's own transaction reads again
 *    (`stillAsChecked`); when either has changed, nothing is written and the
 *    warnings are asked again. The person's campuses and their other places
 *    are read by the board, a moment before the write, and not again.
 *
 * Nothing here writes.
 */

/**
 * The press's `warningsSeen`: null when it has none (the press is answered as
 * it always was); the kinds, each once; or not ok when it is not a list of
 * the warnings' kinds.
 */
export function parseWarningsSeen(body: unknown): { ok: true; seen: PlacingWarningKind[] | null } | { ok: false } {
  const raw = body && typeof body === "object" ? (body as { warningsSeen?: unknown }).warningsSeen : undefined;
  if (raw === undefined) return { ok: true, seen: null };
  if (!Array.isArray(raw) || raw.length > PLACING_WARNING_KINDS.length * 2) return { ok: false };
  const seen: PlacingWarningKind[] = [];
  for (const kind of raw) {
    const known = PLACING_WARNING_KINDS.find((each) => each === kind);
    if (!known) return { ok: false };
    if (!seen.includes(known)) seen.push(known);
  }
  return { ok: true, seen };
}

/** What the warnings were worked out from, to be found the same inside the write's own transaction. */
export type WarningsChecked = { groupId: string; group: string; seat: string };

/** The group's facts the three warnings read: its count, places, facilitators, campus and weekly time. */
function groupPrint(group: CourseGroupDoc | null): string {
  if (!group) return "none";
  const { weekday, startTimeLocal, durationMinutes } = group.session;
  return JSON.stringify([group.runId, group.archived, group.memberCount, group.capacity, [...group.facilitatorUids].sort(), group.campus, weekday, startTimeLocal, durationMinutes]);
}

/** The person's seat as the warnings read it: where they sit, and whether they still do. */
function seatPrint(seat: CourseEnrolmentDoc | null): string {
  return seat ? JSON.stringify([seat.runId, seat.uid, seat.role, seat.status, seat.groupId]) : "none";
}

/** Whether the group and the seat, as a transaction read them, are what the warnings were worked out from. */
export function stillAsChecked(checked: WarningsChecked, group: CourseGroupDoc | null, seat: CourseEnrolmentDoc | null): boolean {
  return groupPrint(group) === checked.group && seatPrint(seat) === checked.seat;
}

export type WarningsAgain =
  /** Not asked: the caller is not the board's reader, or the placement is nobody's on the board. */
  | { kind: "not-asked" }
  /** A warning applies that the list does not name: the question, nothing to be written. */
  | { kind: "ask"; question: string; warnings: PlacingWarning[] }
  /** Every warning that applies is on the list: place, if the transaction finds the group and seat unchanged. */
  | { kind: "clear"; checked: WarningsChecked };

export async function askWarningsAgain(
  db: Firestore,
  actor: SessionUser,
  intake: { termId: string; intakeId: string },
  runId: string,
  placement: { uid: string; groupId: string },
  seen: readonly PlacingWarningKind[],
  now: Date = new Date(),
): Promise<WarningsAgain> {
  const { uid, groupId } = placement;
  if (!uid || !groupId || uid.includes("/") || groupId.includes("/")) return { kind: "not-asked" };
  // Read first, so a change after it is found by the write's own transaction.
  const [groupSnap, seatSnap] = await Promise.all([
    db.collection("courseGroups").doc(groupId).get(),
    db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get(),
  ]);
  const checked: WarningsChecked = {
    groupId,
    group: groupPrint(groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null),
    seat: seatPrint(seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null),
  };
  const board = await loadPlacingBoard(db, actor, intake.termId, intake.intakeId, "all", now);
  if (board.status !== "ok" || board.view.runId !== runId) return { kind: "not-asked" };
  const unseen = warningsOfPlacing(board.view, uid, groupId).filter((warning) => !seen.includes(warning.kind));
  if (unseen.length > 0) return { kind: "ask", question: warningQuestion(unseen.map((warning) => warning.words)), warnings: unseen };
  return { kind: "clear", checked };
}
