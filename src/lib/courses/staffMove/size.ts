import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { own } from "@/lib/applications/keys";
import { loadPlacingBoard } from "@/lib/applications/intakes/placing/load";
import { PLACING_WARNING_KINDS, warningsOfPlacing, type BoardGroupView, type PlacingBoardView, type PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { askWarningsAgain, type WarningsChecked } from "@/lib/applications/intakes/placing/warningsAgain";
import { sizeBar } from "@/lib/applications/intakes/placing/words";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { BoardGroupSize, MoveFacts } from "./plan";

/**
 * A GROUP'S SIZE ON THE PATHS BESIDE THE PLACING BOARD, on a run an intake of
 * a per-course term names: a move for good made from the People tab, a
 * member's request to change group approved, and a facilitator appointed by
 * hand. There, as on the intake's placing board, a group's places are no
 * wall: a group at or over its size is offered like any other and nothing is
 * refused for it. Instead the board's own warning is asked, in the board's
 * own words: "{group} already has {n}, the group size for this course." at
 * its size, "{group} already has {n}, over its size of {N}." over it
 * (`sizeBar`, the bar's bold part; never its "Nobody is emailed.", since a
 * move emails).
 *
 * ONE ANSWER, THE BOARD'S: the count and the size are the board's
 * (`loadPlacingBoard`, behind the board's own gate, an admin or the intake's
 * lead), and a page that draws the board's sentence draws the board's count
 * beside it, never the run's own seats. Somebody else the paths admit (a
 * run's track lead, on an appointment) cannot read the board, so nothing is
 * worked out for them and nothing asked, as the allocate route answers them.
 * The board's other two warnings (a campus, two groups at once) are the
 * board's alone and are not asked here.
 *
 *  - `boardSizesOf`: for the move page, its preview and a request's page,
 *    each group a move could go to as the board counts it, from one read.
 *  - `askSizeAgain`: at a move's press, the warning worked out again from
 *    what is stored then (`askWarningsAgain`, the allocate route's own); the
 *    move's own transaction then finds the group and the place unchanged
 *    (`stillAsChecked`), or asks again.
 *  - `askAppointmentSize`: at an appointment's press, the same warning for
 *    the GROUP, as the board would count it once the appointment is made. A
 *    person's warning (`warningsOfPlacing`) says nothing of a facilitator who
 *    holds no place, who is nobody on the board until named, and the board
 *    counts every facilitator; so the question is the group's. The
 *    appointment's own transaction then finds the group unchanged
 *    (`stillAsAppointed`), or asks again.
 *
 * On any other run nothing here reads anything. Nothing here writes.
 */

/** The warning's kind, as a press names it back (`warningsSeen`). */
export const SIZE_WARNING: PlacingWarningKind = "size";

/**
 * Each group of the run a move could go to, as the placing board counts it:
 * its count, its size and, at or over that size, the board's sentence for
 * placing this person in it. Empty on any other run, and for a reader the
 * board does not admit.
 */
export async function boardSizesOf(db: Firestore, actor: SessionUser, facts: MoveFacts, now: Date): Promise<Map<string, BoardGroupSize>> {
  const out = new Map<string, BoardGroupSize>();
  if (!facts.intake) return out;
  const board = await loadPlacingBoard(db, actor, facts.intake.termId, facts.intake.intakeId, "all", now);
  if (board.status !== "ok" || board.view.runId !== facts.run.id) return out;
  for (const group of facts.groups) {
    if (group.archived || group.id === facts.from.id) continue;
    const column = own(board.view.groups, group.id);
    if (!column) continue;
    const size = warningsOfPlacing(board.view, facts.person.uid, group.id).find((warning) => warning.kind === SIZE_WARNING);
    out.set(group.id, { count: column.count, size: column.size, sentence: size ? size.words.lead : null });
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

/** At a move's press: the size warning, from what is stored now, unless the press said it was shown. */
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

// ---------------------------------------------------------------------------
// An appointment by hand
// ---------------------------------------------------------------------------

/** What an appointment's size question was worked out from: the group as stored then. */
export type AppointmentChecked = { groupId: string; print: string };

export type AppointmentSizeAsked =
  /** Not the board's reader, or a group the board does not draw: nothing is asked. */
  | { kind: "not-asked" }
  /** The appointment takes the group over its size and the press did not say it was shown: the board's sentence. */
  | { kind: "ask"; sentence: string }
  /** Nothing to ask: write, if the appointment's own transaction finds the group unchanged. */
  | { kind: "clear"; checked: AppointmentChecked };

/** The group's stored facts the board's count of it moves with: its run, whether it meets, its people, its places, its facilitators. */
function appointmentPrintOf(group: CourseGroupDoc | null): string {
  if (!group) return "none";
  return JSON.stringify([group.runId, group.archived, group.memberCount, group.capacity, [...group.facilitatorUids].sort()]);
}

/** Whether the group, as the appointment's own transaction read it, is what the question was worked out from. */
export function stillAsAppointed(checked: AppointmentChecked, group: CourseGroupDoc | null): boolean {
  return appointmentPrintOf(group) === checked.print;
}

/**
 * The board's sentence an appointment that changes a group's facilitators
 * from `current` to `next` meets, or null. The column after it is the
 * board's column now (`count`), less each facilitator taken off whom it
 * lists and who is not placed in the group, with each one added whom it does
 * not list yet. When somebody is added to it and that is over the group's
 * size, the sentence is the bar the last of them would ask, placed into the
 * group as it would then be: for one person added to a group at its size,
 * exactly the column's own bar. Pure.
 */
export function appointmentSizeWords(
  view: Pick<PlacingBoardView, "people">,
  column: Pick<BoardGroupView, "id" | "name" | "count" | "size" | "members">,
  current: readonly string[],
  next: readonly string[],
): string | null {
  const listed = new Set(column.members.map((member) => member.uid));
  const before = new Set(current);
  const after = new Set(next);
  const newcomers = [...after].filter((uid) => !before.has(uid) && !listed.has(uid));
  if (newcomers.length === 0) return null;
  const leaving = [...before].filter((uid) => !after.has(uid) && listed.has(uid) && own(view.people, uid)?.groupId !== column.id);
  const then = column.count - leaving.length + newcomers.length;
  if (then <= column.size) return null;
  return sizeBar(column.name, then - 1, column.size).lead;
}

/**
 * At an appointment's press, on a run an intake names: the size warning for
 * the group, from what is stored now, unless the press said it was shown
 * (`seen` naming `size`). The group is read first, so a change after it is
 * found by the appointment's own transaction.
 */
export async function askAppointmentSize(
  db: Firestore,
  actor: SessionUser,
  intake: { termId: string; intakeId: string },
  runId: string,
  groupId: string,
  next: readonly string[],
  seen: readonly PlacingWarningKind[],
  now: Date,
): Promise<AppointmentSizeAsked> {
  if (!groupId || groupId.includes("/")) return { kind: "not-asked" };
  const snap = await db.collection("courseGroups").doc(groupId).get();
  const group = snap.exists ? normalizeCourseGroup(snap.id, snap.data() ?? {}) : null;
  if (!group || group.runId !== runId) return { kind: "not-asked" };
  const board = await loadPlacingBoard(db, actor, intake.termId, intake.intakeId, "all", now);
  if (board.status !== "ok" || board.view.runId !== runId) return { kind: "not-asked" };
  const column = own(board.view.groups, groupId);
  if (!column) return { kind: "not-asked" };
  const sentence = appointmentSizeWords(board.view, column, group.facilitatorUids, next);
  if (sentence !== null && !seen.includes(SIZE_WARNING)) return { kind: "ask", sentence };
  return { kind: "clear", checked: { groupId, print: appointmentPrintOf(group) } };
}
