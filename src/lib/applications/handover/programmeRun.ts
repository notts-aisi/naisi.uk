import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { namesInWords, weeklySlotWords } from "@/lib/courses/facilitatingEmail";
import { readPitchingWeek } from "@/lib/courses/pitching/week";
import { displayNameOf } from "@/lib/courses/registerAccess";
import type { SessionUser } from "@/lib/firebase/session";
import { compareGroupsByMeeting, normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { opensProgrammeGroups, roleOnProgramme } from "../access";
import { isPerCourseReading } from "../intakes/normalise";
import { own } from "../keys";
import { isId, type ApplicationForm } from "../normalise";
import { loadForm, loadTermForHub } from "../repo";
import { RUNS_COLLECTION, readRun } from "./run";

/**
 * THE COURSE RUN A PROGRAMME NAMES, for the tabs of its page that act on it:
 * Groups (who is in which group, who facilitates them) and Attendance (every
 * register of the run).
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`opensProgrammeGroups`), decided
 * from the form's own settings before the run is read. A reviewer is
 * answered `not-yours`, and anybody with no role on the programme as for a
 * programme that is not there.
 *
 * WHAT IS READ: the form, the run its programme names, and whether one of
 * the run's weeks is its pitching week (the Groups tab then offers that
 * week's Pitches). Nothing about anybody: the tabs' own views read the run's
 * people through the course routes, which ask again who the caller is on the
 * run (`runStaffingOf`).
 */

export type ProgrammeRunView = {
  roundId: string;
  programmeId: string;
  /** The programme in a sentence: "AGI Strategy". */
  programmeName: string;
  /** Who is looking. A lead is not offered what only an admin can do (naming the run, the run editor). */
  viewer: "admin" | "lead";
  /** The run the programme names, while it is on the site. */
  run: { id: string; courseId: string } | null;
  /** Why there is no run: none named yet, or the one named is no longer on the site. Null when there is one. */
  blank: "no-run" | "run-gone" | null;
  /** The run's pitching week, when one of its weeks is ticked as one; null otherwise. */
  pitchingWeek: number | null;
  /** The programme is an incubator, so it has teams, and pitching week's settings, on Groups, Pitches. */
  hasTeams: boolean;
  /**
   * Decisions have gone out on the form. Until then Times draws no picture
   * and no "Add a group", so nothing leads there to add one.
   */
  decisionsSent: boolean;
};

export type ProgrammeRunOutcome =
  /** With the form as read, so a page that needs it does not read it again. */
  | { status: "ok"; view: ProgrammeRunView; form: ApplicationForm }
  /** No form here, no such programme on it, or no role on it. */
  | { status: "none" }
  /**
   * A role on the programme that is neither an admin's nor its lead's. The run
   * was not read. `perCourse` is there, true, only for an intake of a
   * per-course term read by `loadHubProgrammeRun`, so a page can send a
   * reviewer to the intake's own Review tab without reading the term again.
   */
  | { status: "not-yours"; perCourse?: boolean };

export async function loadProgrammeRun(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
): Promise<ProgrammeRunOutcome> {
  if (!isId(roundId) || !isId(programmeId)) return { status: "none" };
  return programmeRunOf(db, actor, await loadForm(db, roundId), programmeId);
}

/**
 * THE RUN OF A PROGRAMME ON A TERM OF EITHER KIND: a programme on a combined
 * form, as `loadProgrammeRun` reads it, or an intake of a per-course term,
 * read through `loadTermForHub` in the same shape. The same answers, decided
 * the same way. For the course hub's pages that opt in to per-course terms
 * (the Weeks tab, a week's own page, its history, its preview and Copy weeks
 * from the course); every other caller of `loadProgrammeRun` still answers a
 * per-course term as no programme here.
 *
 * A per-course term has no decision day, so `decisionsSent` is false for an
 * intake, and a page that waits for it names nobody there: it needs who is
 * on the intake from somewhere else before it can move onto this loader.
 */
export async function loadHubProgrammeRun(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
): Promise<ProgrammeRunOutcome> {
  if (!isId(roundId) || !isId(programmeId)) return { status: "none" };
  const form = await loadTermForHub(db, roundId);
  const outcome = await programmeRunOf(db, actor, form, programmeId);
  // A combined form's answer is exactly `programmeRunOf`'s.
  return outcome.status === "not-yours" && form !== null && isPerCourseReading(form) ? { status: "not-yours", perCourse: true } : outcome;
}

/** The view, from a term already read (or null for none). */
async function programmeRunOf(
  db: Firestore,
  actor: SessionUser,
  form: ApplicationForm | null,
  programmeId: string,
): Promise<ProgrammeRunOutcome> {
  if (!form) return { status: "none" };
  const programme = own(form.programmes, programmeId);
  if (!programme) return { status: "none" };
  const role = roleOnProgramme(actor, form, programmeId);
  if (role === null) return { status: "none" };
  if (!opensProgrammeGroups(role)) return { status: "not-yours" };

  const view: ProgrammeRunView = {
    roundId: form.round.id,
    programmeId: programme.id,
    programmeName: programme.shortName,
    viewer: role === "admin" ? "admin" : "lead",
    run: null,
    blank: "no-run",
    pitchingWeek: null,
    hasTeams: programme.kind === "incubator",
    decisionsSent: form.decisionsSentAt !== null,
  };
  if (programme.runId === null) return { status: "ok", view, form };
  const snap = await db.collection(RUNS_COLLECTION).doc(programme.runId).get();
  const read = snap.exists ? readRun(snap.id, snap.data()) : null;
  // A run being destroyed is gone already for everybody it served.
  if (!read || read.destroying) return { status: "ok", view: { ...view, blank: "run-gone" }, form };
  const pitchingWeek = (await readPitchingWeek(db, read.run.id))?.weekNumber ?? null;
  return {
    status: "ok",
    view: { ...view, run: { id: read.run.id, courseId: read.run.courseId }, blank: null, pitchingWeek },
    form,
  };
}

/** One group of the run, as a tab heads it: names and its weekly time only. */
export type RunGroupHeading = {
  id: string;
  name: string;
  /** "Tuesdays at 6pm", or null while the group has no day and time. */
  when: string | null;
  /** Who facilitates it, in a sentence ("Rahul and Sofia"), or "" for nobody. */
  facilitators: string;
};

/**
 * The run's groups that still meet, Monday first, as the allocation board
 * orders its columns (`compareGroupsByMeeting`): names, the weekly time and
 * who facilitates. Nobody's address, and nothing about the people in them.
 */
export async function loadRunGroupHeadings(db: Firestore, runId: string): Promise<RunGroupHeading[]> {
  // One equality on one field, so no declared index, as the times picture reads them.
  const snap = await db.collection("courseGroups").where("runId", "==", runId).get();
  const groups = snap.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => !group.archived)
    .sort(compareGroupsByMeeting);
  const uids = [...new Set(groups.flatMap((group) => group.facilitatorUids))];
  const accounts = uids.length ? await db.getAll(...uids.map((uid) => db.collection("users").doc(uid))) : [];
  const nameOf = new Map(accounts.filter((doc) => doc.exists).map((doc) => [doc.id, displayNameOf(doc.data() ?? {})] as const));
  return groups.map((group) => ({
    id: group.id,
    name: group.name.trim() || "Untitled group",
    when: weeklySlotWords(group.session),
    facilitators: namesInWords(group.facilitatorUids.map((uid) => nameOf.get(uid) ?? "NAISI member")),
  }));
}
