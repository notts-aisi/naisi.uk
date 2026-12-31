import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runMoveRefusal } from "@/lib/courses/staffMove/plan";
import type { SessionUser } from "@/lib/firebase/session";
import { compareGroupsByMeeting, normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { RUNS_COLLECTION, readRun } from "../handover/run";
import { hubPlacesOn, loadEverybodyOnIntake } from "../intakes/everybody/load";
import type { EverybodyView } from "../intakes/everybody/model";
import { isPerCourseReading } from "../intakes/normalise";
import { own } from "../keys";
import type { ApplicationForm } from "../normalise";
import { isId } from "../normalise";
import { loadTermForHub } from "../repo";
import { intakePeopleView, type IntakeRunFacts } from "./intake";
import { intakeListView } from "./intakeList";
import type { IntakeListView } from "./intakeListView";
import { loadProgrammePeople, type PeopleOutcome } from "./load";
import type { PeopleView } from "./views";

/**
 * A COURSE'S PEOPLE TAB IN THE HUB, FOR A TERM OF EITHER KIND, and the one
 * question the hub's pages about one person ask of an intake.
 *
 * A programme on a combined form is answered by the tab's own loader
 * (`loadProgrammePeople`), exactly as before: the same reads, the same gate,
 * nobody before decision day. An intake of a per-course term is answered from
 * the list of everybody on the course (`loadEverybodyOnIntake`), whose gate is
 * the tab's own (an admin, or the intake's lead held to the lead's bar; a
 * reviewer told it is not theirs; anybody else, and any view-as session,
 * answered as a course that is not there), drawn in the tab's shape
 * (`./intake.ts`). An intake has no decision day: whoever has been sent a
 * place or an invitation is listed from then, and anybody the run alone
 * places.
 *
 * WHAT IS READ FOR AN INTAKE: the term, then the list's own reads, then the
 * run the intake names and its groups (one document, one equality), for the
 * order rows in a group come in and whether a move is possible, as the
 * combined form's tab reads them. WHAT IS WRITTEN: nothing.
 */

/** The run's groups that still meet, in the board's order, and whether the run takes a move. */
async function runFactsOf(db: Firestore, runId: string | null, kind: string | undefined): Promise<IntakeRunFacts> {
  if (!runId || !isId(runId)) return { groupOrder: [], movable: false };
  const snap = await db.collection(RUNS_COLLECTION).doc(runId).get();
  const read = snap.exists ? readRun(snap.id, snap.data()) : null;
  if (!read || read.destroying) return { groupOrder: [], movable: false };
  // One equality on one field, so no declared index, as the combined form's tab reads them.
  const groups = await db.collection("courseGroups").where("runId", "==", runId).get();
  const live = groups.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => !group.archived && group.runId === runId)
    .sort(compareGroupsByMeeting);
  return {
    groupOrder: live.map((group) => group.id),
    // Moving somebody for good needs another group to go to: never on an incubator's run, and never
    // on a run that is over or archived (`runMoveRefusal`, which the move route asks).
    movable: runMoveRefusal(read.run, read.destroying) === null && live.length > 1 && kind !== "incubator",
  };
}

export async function loadHubProgrammePeople(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
  now: Date = new Date(),
): Promise<PeopleOutcome> {
  const outcome = await loadHubPeopleTab(db, actor, roundId, programmeId, now);
  if (outcome.status !== "ok") return outcome;
  return { status: "ok", view: outcome.view };
}

/** The People tab's answer: an intake's carries its list and the list of everybody; a combined form's carries neither. */
export type PeopleTabOutcome =
  | Exclude<PeopleOutcome, { status: "ok" }>
  | { status: "ok"; view: PeopleView; list: IntakeListView | null; everybody: EverybodyView | null };

/**
 * THE PEOPLE TAB'S OWN READ, the same gate and the same reads as
 * `loadHubProgrammePeople`, answering an intake with its list of everybody on
 * the course as well (`list`, `./intakeList.ts`): every role, every place and
 * every site admin, a row each, for the redesigned list; and the list of
 * everybody it was worked out from (`everybody`, for the server's own use: a
 * person's panel reads how they joined off it, and nothing hands it to a
 * client). A combined form's
 * programme is answered exactly as `loadHubProgrammePeople` answers it, with
 * no list.
 */
export async function loadHubPeopleTab(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
  now: Date = new Date(),
): Promise<PeopleTabOutcome> {
  if (!isId(roundId) || !isId(programmeId)) return { status: "none" };
  const term = await loadTermForHub(db, roundId);
  if (!term) return { status: "none" };
  // A programme on a combined form: the tab's own loader, read as it always was, and no list.
  if (!isPerCourseReading(term)) {
    const answer = await loadProgrammePeople(db, actor, roundId, programmeId);
    return answer.status === "ok" ? { ...answer, list: null, everybody: null } : answer;
  }

  const everybody = await loadEverybodyOnIntake(db, actor, roundId, programmeId, now);
  if (everybody.status === "not-yours") return { status: "not-yours", perCourse: true };
  if (everybody.status !== "ok") return { status: "none" };
  const { view } = everybody;
  const run = await runFactsOf(db, view.runId, own(term.programmes, view.intakeId)?.kind);
  const programmePath = `/admin/admissions/forms/${encodeURIComponent(view.termId)}/programmes/${encodeURIComponent(view.intakeId)}`;
  return { status: "ok", view: intakePeopleView({ view, viewerUid: actor.uid, programmePath, run }), list: intakeListView(view), everybody: view };
}

/**
 * Whether the term at `roundId` is read as a per-course one, for the words of
 * a refusal alone, by a route whose gate refused before it handed the term
 * back: false for a combined form, a round of the older kind and no round at
 * all, so their words are as they were.
 */
export async function termIsPerCourse(db: Firestore, roundId: string): Promise<boolean> {
  if (!isId(roundId)) return false;
  const term = await loadTermForHub(db, roundId);
  return term !== null && isPerCourseReading(term);
}

/**
 * WHETHER SOMEBODY HOLDS A PLACE ON AN INTAKE, for the hub's pages and routes
 * about one person (moving them, sending them to another group's session for
 * a week, the week they have been in their group since): the source's own
 * answer (`hubPlacesOn`), never the combined form's. `form` is the term as the
 * caller's gate read it. A combined form's pages ask the run's seat alone, as
 * they always have, and do not call this.
 *
 * False for anybody the source would not answer (a reader it refuses, a view-
 * as session), so a caller refuses as for somebody with no place there.
 */
export async function holdsPlaceOnIntake(
  db: Firestore,
  actor: SessionUser,
  form: ApplicationForm,
  programmeId: string,
  uid: string,
): Promise<boolean> {
  if (!isPerCourseReading(form)) return false;
  const answer = await hubPlacesOn(db, actor, form, programmeId);
  return answer.status === "ok" && answer.places.holders.some((holder) => holder.uid === uid);
}
