import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { own } from "@/lib/applications/keys";
import { loadPlacingBoard } from "@/lib/applications/intakes/placing/load";
import { PLACING_WARNING_KINDS, warningsOfPlacing, type PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { askWarningsAgain, type WarningsChecked } from "@/lib/applications/intakes/placing/warningsAgain";
import { sizeBar } from "@/lib/applications/intakes/placing/words";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { BoardGroupSize, MoveFacts } from "./plan";

/**
 * A GROUP'S SIZE ON THE PATHS BESIDE THE PLACING BOARD, on a run an intake of
 * a per-course term names: a move for good made from the People tab, a
 * member's request to change group approved, a facilitator appointed by
 * hand, and somebody put back on the course. There, as on the intake's placing board, a group's places are no
 * wall: a group at or over its size is offered like any other and nothing is
 * refused for it. Instead the board's own warning is asked, in the board's
 * own words: "{group} already has {n}, the group size for this course." at
 * its size, "{group} already has {n}, over its size of {N}." over it
 * (`sizeBar`, the bar's bold part; never its "Nobody is emailed.", since a
 * move emails).
 *
 * ONE ANSWER, THE BOARD'S: the count and the size are the board's
 * (`loadPlacingBoard`, behind the board's own gate, an admin or the intake's
 * lead; its count is `groupCountOf`, the people who hold a place in the
 * group), and a page that draws the board's sentence draws the board's count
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
 *  - `boardForAppointment` and `appointmentSizeWords`: at an appointment's
 *    press, the same warning for the GROUP. Facilitating is not a place, so
 *    naming somebody who holds no place in the group, or who holds one there
 *    already, changes no count and asks nothing. The one appointment that
 *    changes the count is one that PLACES somebody (they hold a place on the
 *    run and sit in no group: `placementsFor` places them in this group), so
 *    the question is asked of those placements, inside the appointment's own
 *    transaction, once it knows who they are; there it also finds the group
 *    unchanged since the board was read (`stillAsAppointed`), or asks again.
 *    Putting somebody back on the course in the group they left (the
 *    reinstate route) asks the same, for its one place.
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

/**
 * What an appointment's size question is asked from: the group as stored
 * when the board was read (`print`), and the board's name, count and size of
 * it.
 */
export type AppointmentChecked = { groupId: string; print: string; name: string; count: number; size: number };

export type AppointmentSizeAsked =
  /** Not the board's reader, or a group the board does not draw: nothing is asked. */
  | { kind: "not-asked" }
  /** The board's count and size of the group, for the appointment's own transaction to ask with. */
  | { kind: "board"; checked: AppointmentChecked };

/** The group's stored facts the board's count of it moves with: its run, whether it meets, its people, its places, its facilitators. */
function appointmentPrintOf(group: CourseGroupDoc | null): string {
  if (!group) return "none";
  return JSON.stringify([group.runId, group.archived, group.memberCount, group.capacity, [...group.facilitatorUids].sort()]);
}

/** Whether the group, as the appointment's own transaction read it, is what the board was read beside. */
export function stillAsAppointed(checked: AppointmentChecked, group: CourseGroupDoc | null): boolean {
  return appointmentPrintOf(group) === checked.print;
}

/**
 * The board's sentence an appointment that PLACES `placing` people in the
 * group meets, or null. Only a placement changes the group's count
 * (`groupCountOf`: the people who hold a place in it); naming a facilitator
 * places nobody, so with no placement there is nothing to ask. When the
 * placements take the group over its size, the sentence is the bar the last
 * of them would ask, placed into the group as it would then be: for one
 * person placed in a group at its size, exactly the column's own bar. Pure.
 */
export function appointmentSizeWords(column: Pick<AppointmentChecked, "name" | "count" | "size">, placing: number): string | null {
  if (!Number.isInteger(placing) || placing <= 0) return null;
  const then = column.count + placing;
  if (then <= column.size) return null;
  return sizeBar(column.name, then - 1, column.size).lead;
}

/**
 * At an appointment's press, on a run an intake names: the board's count and
 * size of the group, read from what is stored now, for its readers (an admin
 * or the intake's lead). The group is read first, so a change after it is
 * found by the appointment's own transaction, which asks the question
 * (`appointmentSizeWords`) once it knows whom the appointment places.
 */
export async function boardForAppointment(
  db: Firestore,
  actor: SessionUser,
  intake: { termId: string; intakeId: string },
  runId: string,
  groupId: string,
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
  return { kind: "board", checked: { groupId, print: appointmentPrintOf(group), name: column.name, count: column.count, size: column.size } };
}
