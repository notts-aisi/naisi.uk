import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { programmeWeekNow, readRunHeader } from "@/lib/courses/programmeAttendance";
import { liveGroupsOf, runEndOf, type RunEnd } from "@/lib/courses/finishing/runEnd";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { own } from "../../keys";
import { isId, type ApplicationForm } from "../../normalise";
import { formRef } from "../../repo";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import { countPlaces, readPlaceHolders } from "../decide/places";
import { readCourses } from "../load";
import { headLineOf, reviewerHeadLineOf, stageOf, type IntakeStage, type StandsFacts } from "../stands";
import { intakeViewOf, readTerm, type IntakeView } from "../view";

/**
 * WHERE ONE INTAKE STANDS, READ: the facts `../stands.ts` works the stage, the
 * milestone line and the head's line out from, for an intake of a per-course
 * term, and nothing else. Written nowhere.
 *
 * The caller has already decided who may have it (the hub's head, behind
 * `loadHubProgrammeForStaff`; the home and the Courses page behind their own
 * gates) and says which reader it is for:
 *
 *  - `admin` or `lead`: the term, the course (for its crest), the intake's
 *    settings (the day it was made), the run it names and the run's groups,
 *    whether any place or invitation has been sent (at most one document),
 *    and, only at the stage that says them, the places held (the intake's
 *    applications that can hold a place, never more than the places sent)
 *    and how many applications came by the deadline (a count, none read), or
 *    who is taking part (`readRunHeader`: the run, its groups and its seats).
 *  - `reviewer`: the term and the course alone. A reviewer's head says where
 *    the applications stand and nothing the run's records say.
 *
 * Every query is one or more equalities (`in` among them), so none needs a
 * declared index, and none reads more than the course's own people: nothing
 * here grows with the number of applications.
 */

export type StandingReader = "admin" | "lead" | "reviewer";

export type IntakeStanding = {
  view: IntakeView;
  facts: StandsFacts;
  stage: IntakeStage;
  /** The head's worked-out line, first fact first. */
  head: string[];
  /** The run the intake names, while it is on the site; null for a reviewer. */
  run: CourseRunDoc | null;
  /** The run's groups that still meet, in the order every tab lists them; empty for a reviewer. */
  groups: CourseGroupDoc[];
  end: RunEnd | null;
  /** While a week is under way, how many are taking part (`readRunHeader`'s count); null otherwise. */
  takingPart: number | null;
  /**
   * Anybody has been given a place on the intake: an offer or an invitation sent, or a place given by hand. The tabs
   * read it (Groups is offered once somebody holds a place to place); the stage reads `facts.offerSent` alone. False
   * for a reviewer.
   */
  placeGiven: boolean;
};

/** A stored time as a Date, or null. */
function dateOf(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const maybe = value as { toDate?: () => Date } | null | undefined;
  if (maybe && typeof maybe.toDate === "function") {
    const at = maybe.toDate();
    return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
  }
  return null;
}

/** The run, as stored, while it is on the site and not being destroyed, with when its groups went out. */
async function runOf(db: Firestore, runId: string | null): Promise<{ run: CourseRunDoc; groupsOutAt: Date | null } | null> {
  if (!runId || !isId(runId)) return null;
  const snap = await db.collection("courseRuns").doc(runId).get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  if (data.destroying === true) return null;
  return { run: normalizeCourseRun(snap.id, data), groupsOutAt: dateOf(data.allocationPublishedAt) };
}

/** The run's groups that still meet. One equality on one field. */
async function groupsOf(db: Firestore, runId: string): Promise<CourseGroupDoc[]> {
  const snap = await db.collection("courseGroups").where("runId", "==", runId).get();
  return liveGroupsOf(
    runId,
    snap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})),
  ).sort(compareGroupsByMeeting);
}

/** When the intake was made: its settings document's `createdAt`. */
async function setUpOn(db: Firestore, termId: string, intakeId: string): Promise<Date | null> {
  let id: string;
  try {
    id = intakeSettingsId(termId, intakeId);
  } catch {
    return null;
  }
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(id).get();
  return snap.exists ? dateOf((snap.data() ?? {}).createdAt) : null;
}

/** Where the run's own plan is now, by the programme's week on its lead's tabs. */
function currentOf(run: CourseRunDoc, now: Date): NonNullable<StandsFacts["run"]>["current"] {
  const week = programmeWeekNow(run, now);
  return week ? { phase: week.phase, weekNumber: week.weekNumber, breakLabel: week.breakLabel } : null;
}

/** The results that are a place or an invitation sent. */
const SENT_OUTCOMES = ["accept", "invitation"];

/**
 * Whether any offer or invitation has been sent on the intake (`offerSent`,
 * which the stage reads), and whether anybody has been given a place at all
 * (`placeGiven`: an offer, an invitation, or a place given by hand, which the
 * tabs read). Two counts by the database, none read: every record whose
 * result is one of the two, and of those the ones given by hand (one more
 * equality). A place given by hand is no offer, so it never moves the stage.
 * A reversal clears the result, so a reversed send is no send.
 */
async function offersSent(db: Firestore, termId: string, intakeId: string): Promise<{ offerSent: boolean; placeGiven: boolean }> {
  const [all, byHand] = await Promise.all([
    db
      .collection(INTAKE_APPLICATIONS_COLLECTION)
      .where("termId", "==", termId)
      .where("intakeId", "==", intakeId)
      .where("result.outcome", "in", SENT_OUTCOMES)
      .count()
      .get(),
    db
      .collection(INTAKE_APPLICATIONS_COLLECTION)
      .where("termId", "==", termId)
      .where("intakeId", "==", intakeId)
      .where("result.outcome", "in", SENT_OUTCOMES)
      .where("via", "==", "hand")
      .count()
      .get(),
  ]);
  const total = all.data().count;
  return { offerSent: total - byHand.data().count > 0, placeGiven: total > 0 };
}

const NOTHING_SENT = { offerSent: false, placeGiven: false };

/**
 * How many of the intake's applications were sent by its deadline, counted by
 * the database: none is read. The early round the head's "Early decisions
 * by" is about.
 */
async function countEarlyRound(db: Firestore, termId: string, intakeId: string): Promise<number> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("stage", "==", "sent")
    .where("afterDeadline", "==", false)
    .count()
    .get();
  return snap.data().count;
}

/**
 * ONE INTAKE'S STANDING, or null when the round is not a per-course term or
 * holds no such intake. `form` is the term as the hub read it, for its id;
 * the term is read again here as a term of its own kind, for the intake's
 * dates and switch, which the hub's reading leaves out.
 */
export async function loadIntakeStanding(
  db: Firestore,
  form: { round: Pick<ApplicationForm["round"], "id"> },
  intakeId: string,
  reader: StandingReader,
  now: Date,
): Promise<IntakeStanding | null> {
  const termId = form.round.id;
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const snap = await formRef(db, termId).get();
  const read = snap.exists ? readTerm(snap.id, snap.data()) : null;
  if (!read || read.kind !== "per-course") return null;
  const entry = own(read.term.programmes, intakeId);
  if (!entry) return null;

  const staff = reader !== "reviewer";
  const [courses, stored, settingsMade, { offerSent, placeGiven }] = await Promise.all([
    readCourses(db, entry.courseId ? [entry.courseId] : []),
    staff ? runOf(db, entry.runId) : Promise.resolve(null),
    staff ? setUpOn(db, termId, intakeId) : Promise.resolve(null),
    staff ? offersSent(db, termId, intakeId) : Promise.resolve(NOTHING_SENT),
  ]);
  const run = stored?.run ?? null;
  const groups = run ? await groupsOf(db, run.id) : [];
  const end = run ? runEndOf(run, groups, now) : null;
  const view = intakeViewOf(
    read,
    intakeId,
    run ? { id: run.id, status: run.status, startDate: run.startDate } : null,
    now,
    entry.courseId ? (courses.get(entry.courseId) ?? null) : null,
  );
  if (!view) return null;

  const facts: StandsFacts = {
    status: view.status,
    joinMode: view.joinMode,
    opensAt: view.opensAt,
    applyBy: view.applyBy,
    resultsBy: view.resultsBy,
    week1: view.week1,
    setUpOn: settingsMade,
    offerSent,
    run: run
      ? {
          startDate: run.startDate,
          weekPlan: run.weekPlan,
          groupsGoOutOn: run.groupsGoOutOn,
          groupsOutAt: stored?.groupsOutAt ?? null,
          groupCount: groups.length,
          end: { over: end?.over ?? false, lastDateKey: end?.lastDateKey ?? null },
          completed: run.status === "completed",
          cancelled: run.status === "cancelled",
          current: currentOf(run, now),
        }
      : null,
  };
  const stage = stageOf(facts, now);

  if (!staff) {
    return { view, facts, stage, head: reviewerHeadLineOf(facts, view.places, now), run: null, groups: [], end: null, takingPart: null, placeGiven: false };
  }
  // What the head says beside the stage, read only at the stage that says it.
  const held = stage === "rolling" ? countPlaces(view.places, await readPlaceHolders(db, termId, intakeId), { termId, intakeId }).held : null;
  const earlyRound = stage === "rolling" ? await countEarlyRound(db, termId, intakeId) : null;
  const header = stage === "weeks" && run ? await readRunHeader(db, run.id, { isAdmin: reader === "admin" }, now) : null;
  const head = headLineOf(facts, view.places, now, {
    held,
    earlyRound,
    takingPart: header ? { people: header.takingPart, groups: header.groups } : null,
  });
  return { view, facts, stage, head, run, groups, end, takingPart: header?.takingPart ?? null, placeGiven };
}
