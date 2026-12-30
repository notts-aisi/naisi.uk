import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { listTermsForHub, readRun, runStanding } from "@/lib/applications/handover/run";
import { normaliseIntakeApplication } from "@/lib/applications/intakes/apply/normalise";
import { placingHoldOf, type PlacingSeat } from "@/lib/applications/intakes/apply/placing";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "@/lib/applications/intakes/collections";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { own } from "@/lib/applications/keys";
import type { ProgrammeKind } from "@/lib/applications/model";
import type { ApplicationForm } from "@/lib/applications/normalise";
import { namingProgrammeIn } from "@/lib/courses/programmeLead";
import { holdsStanding, isNamedWithStanding } from "@/lib/firebase/eligibility";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { courseApplicationId, normalizeCourseApplication } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseWeek, weekDocId } from "@/lib/firestore/courses";
import { weekOpensTo } from "@/lib/courses/weekOpens";

/**
 * THE DOOR FOR SOMEBODY WITH A PLACE AND NO GROUP YET, on a course of a term
 * whose courses each take their own applications: may this person open the
 * course before Publish has told them a group, and if not, why not. THE ONE
 * ANSWER: every page and route that opens a course of such a term to
 * somebody holding a place with no group told asks this function and
 * nothing else (the run's gate, its home, its week pages and their data,
 * their own rows and every write to them, Start here and the Glossary).
 * Beside week 1's door (`src/lib/courses/weekOne/door.ts`), which answers
 * the same question on a combined form and opens week 1 alone; this one
 * never answers on a combined form, and that door never answers here.
 *
 * ## Who it is for
 *
 * Somebody whose place on the intake that names this run is ACCEPTED, by the
 * rule the intake's own list of everybody reads (`placingHoldOf`, which
 * `tests/intake-free-confirm.test.mjs` holds to that list's `placeOf` across
 * every case): an offer answered "I'm coming", an invitation accepted, or a
 * place no offer gave (their learner's seat on the run, or their accepted row
 * on it); or placed in a group Publish has not told them. Never an offer not
 * yet answered with no group, an invitation not answered, a place given back
 * or declined, a place staff ended, somebody who left or was taken off, a
 * reversed send (which clears the result, so nothing was sent), an account
 * that does not stand, or a view-as session.
 *
 * Somebody Publish HAS told their group, and a facilitator of one of the
 * run's live groups, come in through the run's own gate (`getRunAccess`'s
 * `canLearn`), which this does not repeat: for them it answers `in-the-run`.
 *
 * ## What it opens
 *
 * The course as somebody with a place: its home, its weeks as they open to
 * a participant, Start here and the Glossary, their own work in each week
 * open to them. Never a group, a session's time or room, a facilitator's
 * name, a pair, shared notes or anybody else's anything: those wait for
 * Publish.
 *
 * ## The answer
 *
 * `open` with the place's facts (for the pages' words), or shut with why.
 *
 * Reads, for a person in standing: every term (one equality on one field for
 * each kind), the run, their own seat on it, the run's groups (one equality
 * on the run), their own application on the intake and their own row on the
 * run's list, each by its address. Nothing of anybody else's.
 *
 * The list of a person's courses (the menu, My programmes and Home) asks the
 * same rule of every run that could be one (`placesWithNoGroupFor`), so a
 * course is listed for them exactly when its pages open to them.
 */

export type PlaceNoGroup = {
  runId: string;
  /** The term and the intake on it that name the run. */
  termId: string;
  intakeId: string;
  kind: ProgrammeKind;
  /** "Technical AI Safety". */
  shortName: string;
  /** The run's planned day groups go out, "YYYY-MM-DD", or null when none is set. */
  groupsGoOutOn: string | null;
  /**
   * What their own place was sent as, for the day it promised a group by
   * (`placeByDay`): an offer's outcome and its promised day, an invitation's
   * outcome; null for a place no offer gave, and for a place that is nobody's.
   */
  sent: { outcome: string; groupsBy: string | null } | null;
};

export type PlaceNoGroupShut =
  /** An admin viewing the site as this person: nothing is read. */
  | "view-as"
  /** The account does not stand: it holds no seat on any run. */
  | "no-standing"
  /** No intake of a per-course term names this run (a combined form's run, or a run nobody names). */
  | "no-intake"
  /** The run is gone, being destroyed, archived, over, or not a run an intake places people on. */
  | "run-shut"
  /** They come in through the run's own gate: told their group, or a facilitator of one of its groups. */
  | "in-the-run"
  /** They hold no accepted place on the intake. */
  | "no-place";

export type PlaceNoGroupDoor = { open: true; place: PlaceNoGroup } | { open: false; why: PlaceNoGroupShut; place: null };

/** The run's groups read for who facilitates: the run gate's own bound. */
const MAX_GROUPS = 50;

const shut = (why: PlaceNoGroupShut): PlaceNoGroupDoor => ({ open: false, why, place: null });

/**
 * May `person` open the course `runId` with a place and no group yet, and
 * why not. `terms` is every term of either kind, when the caller has read
 * them already; otherwise they are read here.
 */
export async function placeNoGroupDoorFor(
  db: Firestore,
  person: SessionUser,
  runId: string,
  options: { terms?: readonly ApplicationForm[] } = {},
): Promise<PlaceNoGroupDoor> {
  if (markerIsLive(await getImpersonator(), person.uid)) return shut("view-as");
  // A place on a run is a seat for an account in standing, as an enrolment is.
  if (!person.uid || !holdsStanding(person, "courseEnrolments.uid")) return shut("no-standing");
  return doorFor(db, person, runId, options);
}

/** A person's own per-course applications read for the list of their courses: one an intake, a handful at most. */
const MAX_OWN_APPLICATIONS = 50;

/**
 * EVERY COURSE THIS DOOR OPENS TO `person`, for the member area's list of
 * their courses (`GET /api/courses/me`, which the menu, My programmes and
 * Home draw from): the place on each, by the door's own rule (`doorFor`)
 * asked of each run that could be one, in no particular order.
 *
 * A run could be one when an intake of a per-course term names it and
 * something of the person's own points at a place on it: their application
 * on that intake with a place or an invitation sent on it, or (handed in as
 * `runIds`, which the caller has read already) a seat of theirs on the run or
 * a row of theirs on its list, which is how a place no offer gave is held.
 * Nothing is read in a view-as session, as the door reads nothing there, nor
 * for an account that does not stand. When nothing of theirs points at a
 * place, the one thing read is their own per-course applications (an
 * equality on their uid): never the terms.
 */
export async function placesWithNoGroupFor(
  db: Firestore,
  person: SessionUser,
  options: { runIds?: readonly string[] } = {},
): Promise<PlaceNoGroup[]> {
  if (markerIsLive(await getImpersonator(), person.uid)) return [];
  if (!person.uid || !isIdPart(person.uid) || !holdsStanding(person, "courseEnrolments.uid")) return [];
  const uid = person.uid;
  const applied = await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("uid", "==", uid).limit(MAX_OWN_APPLICATIONS).get();
  // The intakes a place or an invitation was sent on to them, as "termId/intakeId".
  const sentOn = new Set<string>();
  for (const doc of applied.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    if (read && read.uid === uid && read.result) sentOn.add(`${read.termId}/${read.intakeId}`);
  }
  const pointed = new Set((options.runIds ?? []).filter((runId) => typeof runId === "string" && runId !== "" && !runId.includes("/")));
  if (sentOn.size === 0 && pointed.size === 0) return [];

  const terms = await listTermsForHub(db);
  const runIds = new Set<string>();
  for (const term of terms) {
    if (!isPerCourseReading(term)) continue;
    for (const intakeId of term.programmeIds) {
      const runId = own(term.programmes, intakeId)?.runId ?? null;
      if (runId && (pointed.has(runId) || sentOn.has(`${term.round.id}/${intakeId}`))) runIds.add(runId);
    }
  }
  const doors = await Promise.all([...runIds].map((runId) => doorFor(db, person, runId, { terms })));
  return doors.flatMap((door) => (door.open ? [door.place] : []));
}

/**
 * THE SAME DOOR, ASKED FOR A PLACE THAT IS NOBODY'S: a reader who holds an
 * accepted place on the intake that names the run, has no seat on it, runs
 * none of its groups and has been told no group. What "See it as" draws for
 * "a place, no group yet" (`src/lib/courses/seeItAs/`). Nobody's account,
 * application, seat or row is read: only the terms and the run.
 */
export async function placeNoGroupDoorForAPlace(
  db: Firestore,
  runId: string,
  options: { terms?: readonly ApplicationForm[] } = {},
): Promise<PlaceNoGroupDoor> {
  return doorFor(db, null, runId, options);
}

/** The door's one rule: `person` null asks it of a place that is nobody's, with every personal step passed. */
async function doorFor(
  db: Firestore,
  person: SessionUser | null,
  runId: string,
  options: { terms?: readonly ApplicationForm[] },
): Promise<PlaceNoGroupDoor> {
  if (!runId || runId.includes("/")) return shut("no-intake");

  const terms = options.terms ?? (await listTermsForHub(db));
  const naming = namingProgrammeIn(terms, runId);
  const term = naming ? terms.find((candidate) => candidate.round.id === naming.roundId) : undefined;
  const intake = naming && term ? own(term.programmes, naming.programmeId) : undefined;
  if (!naming || !term || !intake || !isPerCourseReading(term)) return shut("no-intake");

  const uid = person && isIdPart(person.uid) ? person.uid : null;
  if (person && uid === null) return shut("no-place");
  const runRef = db.collection("courseRuns").doc(runId);
  const [runSnap, seatSnap, groupSnap, appSnap, rowSnap] = await Promise.all([
    runRef.get(),
    uid ? db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get() : null,
    uid ? db.collection("courseGroups").where("runId", "==", runId).limit(MAX_GROUPS).get() : null,
    uid ? db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(naming.roundId, naming.programmeId, uid)).get() : null,
    uid ? db.collection("courseApplications").doc(courseApplicationId(runId, uid)).get() : null,
  ]);

  // The run the intake names, as the hand-over itself would take it.
  const read = runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null;
  if (!read || !runStanding(read, intake.courseId).ok) return shut("run-shut");
  const run = read.run;

  let sent: PlaceNoGroup["sent"] = null;
  // Every step about one person, for a person: a place that is nobody's holds
  // an accepted place, has no seat and runs no group.
  if (person && uid) {
    const groups = (groupSnap?.docs ?? [])
      .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
      .filter((group) => !group.archived && group.runId === runId);
    if (groups.some((group) => isNamedWithStanding(person, "courseGroups.facilitatorUids", group.facilitatorUids))) {
      return shut("in-the-run");
    }
    // Their own learner's seat: one Publish has told them about is the run's own gate's.
    const seatDoc = seatSnap?.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    const learnerSeat = seatDoc && seatDoc.uid === uid && seatDoc.runId === runId && seatDoc.role === "learner" ? seatDoc : null;
    if (learnerSeat && learnerSeat.status === "active" && placementIsTold(learnerSeat)) return shut("in-the-run");
    const seat: PlacingSeat | null = learnerSeat ? { status: learnerSeat.status, groupId: learnerSeat.groupId } : null;

    const stored = appSnap?.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    const application =
      stored && stored.uid === uid && stored.termId === naming.roundId && stored.intakeId === naming.programmeId ? stored : null;
    const row = rowSnap?.exists ? normalizeCourseApplication(rowSnap.id, rowSnap.data() ?? {}) : null;
    const acceptedRow =
      row !== null &&
      row.runId === runId &&
      row.uid === uid &&
      row.status === "accepted" &&
      (row.fromForm === null || (row.fromForm.roundId === naming.roundId && row.fromForm.programmeId === naming.programmeId));
    const live = new Set(groups.map((group) => group.id));
    // The intake's own rule for an accepted place: said yes, accepted, given
    // with no offer, or in one of the run's groups (and, by the check above,
    // not told it).
    if (placingHoldOf(application, seat, (id) => live.has(id), acceptedRow) === null) return shut("no-place");
    const result = application?.result ?? null;
    sent = result && (result.outcome === "accept" || result.outcome === "invitation") ? { outcome: result.outcome, groupsBy: result.groupsBy ?? null } : null;
  }

  return {
    open: true,
    place: {
      runId: run.id,
      termId: naming.roundId,
      intakeId: naming.programmeId,
      kind: intake.kind,
      shortName: intake.shortName.trim() || intake.name.trim(),
      groupsGoOutOn: run.groupsGoOutOn,
      sent,
    },
  };
}

/**
 * WHETHER SOMEBODY THROUGH THIS DOOR TAKES PART IN ONE WEEK, for the routes
 * that write their own work and read it back: the door is open to them, and
 * the run's own week (never a group's copy: they have no group) opens to
 * them as it opens to anybody taking part on such a course (`weekOpensTo`:
 * marked ready). False for everybody else.
 */
export async function placeNoGroupTakesPartIn(db: Firestore, person: SessionUser, runId: string, weekNumber: number): Promise<boolean> {
  const door = await placeNoGroupDoorFor(db, person, runId);
  if (!door.open) return false;
  const snap = await db.collection("courseRuns").doc(runId).collection("weeks").doc(weekDocId(weekNumber)).get();
  const week = snap.exists ? normalizeCourseWeek(snap.id, snap.data() ?? {}) : null;
  // The one rule for whether a week is open, on a course of a per-course term: marked ready.
  return weekOpensTo(week, "participant", true);
}
