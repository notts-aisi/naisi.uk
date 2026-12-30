import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { loadPlacingBoard } from "@/lib/applications/intakes/placing/load";
import { sendStops } from "@/lib/applications/intakes/placing/sendFacts";
import type { PlanIntake } from "@/lib/courses/allocationPublish";
import type { RunStaffing } from "@/lib/courses/runStaffing";
import type { SessionUser } from "@/lib/firebase/session";

/**
 * PUBLISH ON A RUN AN INTAKE NAMES: SEND GROUPS. The one press that tells an
 * intake's people their group is Publish (`loadPublishPlan` and its routes),
 * taught the intake's rules here, so the older allocation page and the
 * intake's placing board can never disagree. A run no intake names is never
 * read here, and Publish there is exactly as it was.
 *
 * ## Which intake, decided once
 *
 * `intakeOfRun` is `intakeNamingRun`, the one answer the allocate route
 * already asks (one programme of a per-course term naming the run, or
 * nobody). A route asks it once and hands the answer on.
 *
 * ## Who sends an intake's groups
 *
 * An admin, as on every run, and the lead of THE intake that names the run
 * (`sendsGroups`): the lead of an intake can do everything on it. The run's
 * track leads, the lead of the term's other intake, a reviewer, a
 * facilitator and everybody else are refused as Publish refuses them today.
 *
 * ## What the press reads of the intake
 *
 * The placing board's own facts (`loadPlacingBoard`, behind its own gate: an
 * admin or the intake's lead; nobody in a view-as session), every campus
 * counted: who holds a place and is in no group that still meets, who is
 * held back (by the board's one rule, `heldNow`), and the three things that
 * stop groups being sent (`sendStops`). Somebody held back is never waited
 * for and never emailed; an offer nobody has answered yet is not somebody
 * placing waits for, as the board says, and somebody seated before they
 * answered theirs is not told their group, nor counted, until they say yes
 * (`unanswered`). And how each person placed came to hold their place
 * (`places`: an offer, an invitation, a place given by hand; whether the
 * offer named their group and whether they said yes), read off the
 * application the board already reads, which the one choice of each
 * person's email is asked with. When the board cannot be read for
 * the caller (`"unreadable"`), the plan says nothing about who is on the run.
 */

/** The intake that names a run: its two ids, and its own name as its offer email says it. */
export type IntakeOfRun = { termId: string; intakeId: string; name: string };

/** The intake of a per-course term that names this run, or null: `intakeNamingRun`, asked once by a route. */
export async function intakeOfRun(db: Firestore, runId: string): Promise<IntakeOfRun | null> {
  return intakeNamingRun(db, runId);
}

/**
 * Who presses Send groups and sends its test: an admin on any run, and on a
 * run an intake names, that intake's own lead (`leadOf` is the programme the
 * caller leads that names the run, held to the lead's bar). On a run no
 * intake names this is "an admin", exactly as Publish has always asked.
 */
export function sendsGroups(staffing: Pick<RunStaffing, "isAdmin" | "leadOf">, intake: IntakeOfRun | null): boolean {
  if (staffing.isAdmin) return true;
  const lead = staffing.leadOf;
  return intake !== null && lead !== null && lead.roundId === intake.termId && lead.programmeId === intake.intakeId;
}

/**
 * The intake's facts a plan of this run is held to, read through the placing
 * board for this caller; null on a run no intake names. `decided` is the
 * route's own answer of `intakeOfRun`, when it has asked already.
 */
export async function readIntakeSend(
  db: Firestore,
  actor: SessionUser,
  runId: string,
  decided?: IntakeOfRun | null,
  now: Date = new Date(),
): Promise<PlanIntake | "unreadable" | null> {
  const intake = decided === undefined ? await intakeOfRun(db, runId) : decided;
  if (!intake) return null;
  const board = await loadPlacingBoard(db, actor, intake.termId, intake.intakeId, "all", now);
  if (board.status !== "ok" || board.view.runId !== runId) return "unreadable";
  const { send } = board.view;
  return {
    termId: intake.termId,
    intakeId: intake.intakeId,
    courseName: intake.name,
    notPlaced: send.notPlaced.map((person) => person.name),
    heldBack: new Set(send.heldBack.map((person) => person.uid)),
    unanswered: new Set(send.unanswered.map((person) => person.uid)),
    places: new Map(send.places.map(({ uid, ...place }) => [uid, place] as const)),
    stops: sendStops(send),
  };
}
