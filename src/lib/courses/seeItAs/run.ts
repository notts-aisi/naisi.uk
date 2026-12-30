import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { displayNameOf } from "@/app/api/courses/runs/[runId]/overview/route";
import { runProgrammeOf, type RunProgramme } from "@/lib/applications/handover/runProgramme";
import { runNamedByIntake, runOpensWeeksWhenReady } from "@/lib/applications/intakes/placing/intakeRun";
import { campusLabel } from "@/lib/courses/campus";
import { guideLinksOf } from "@/lib/courses/guide/load";
import type { GuideLinks } from "@/lib/courses/guide/model";
import { leadFirstNamesOf, readRunLeads } from "@/lib/courses/programmeLead";
import type { PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import { wordRuleOfRun } from "@/lib/courses/wordRuleOfRun";
import type { CourseRoutes } from "@/lib/courses/routes/model";
import { slotRangeWords } from "@/lib/courses/sessionChange/words";
import { resolveSessions, sessionInstants } from "@/lib/courses/sessions";
import { runCrests } from "@/lib/crests/runs";
import type { ShownCrest } from "@/lib/crests/resolve";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourse, normalizeCourseRun, type CourseDoc, type CourseRunDoc } from "@/lib/firestore/courses";

/**
 * WHAT "SEE IT AS" READS OF A RUN: the run, its live groups, its course, the
 * programme or intake that names it and its lead's first name, the course's
 * word rule, the crest beside its name, its Start here and Glossary, the
 * course's routes, and the names of its groups' facilitators (the names
 * everybody in a group reads).
 * The run, its course, its weeks and its groups, and nothing of anybody's:
 * no seat, no answer, no tick, no register.
 *
 * A run being destroyed reads as no run, as the learning space's gate reads
 * it (`getRunAccess`).
 */

/** The most groups one run is read with, the learning space's own bound. */
const MAX_GROUPS = 50;

export type SeeAsRun = {
  run: CourseRunDoc;
  /** The run's live groups, the first to start first. */
  groups: CourseGroupDoc[];
  /** The run's course. */
  courseDoc: CourseDoc | null;
  programme: RunProgramme | null;
  /** Whoever leads the programme or intake that names the run, while they stand, or null: the first of `leadFirstNames`. */
  leadFirstName: string | null;
  /** Every lead's first name, the lead first (an intake's co-leads too), as the member's own pages name who reads. */
  leadFirstNames: string[];
  /** The course's word rule, as the member's own page reads it (`wordRuleOfRun`; "unread" on a read that fails, so the page blocks nothing and each route decides at the press). */
  wordRule: PageWordRule;
  shownCrest: ShownCrest;
  guide: GuideLinks | null;
  routes: CourseRoutes | null;
  /** The groups' facilitators' names, by uid, as a member's own pages name them. */
  namesByUid: Map<string, string>;
  /**
   * An intake of a per-course term names the run (`runOpensWeeksWhenReady`): there a
   * week opens to somebody taking part once it is marked ready (`weekOpensTo`).
   */
  perCourse: boolean;
  /**
   * The terms, read, say an intake of a per-course term names the run (`runNamedByIntake`): false when they
   * cannot be read, where `perCourse` is the open rule's own answer. This week (`ownCurrentWeek`) goes by this,
   * as the overview and the list of somebody's own courses do, so a failed read keeps the calendar's week.
   */
  namedForCertain: boolean;
};

/** When a group first meets: its first taught session's start, or null while none can be dated. */
function firstMeets(run: CourseRunDoc, group: CourseGroupDoc): number | null {
  const first = resolveSessions(run, group).find((session) => session.dateKey !== "");
  const at = first ? sessionInstants(first).startsAt : null;
  return at ? at.getTime() : null;
}

/** The live groups, the first to start first; a group that cannot be dated after every one that can. */
function firstToStart(run: CourseRunDoc, groups: readonly CourseGroupDoc[]): CourseGroupDoc[] {
  const starts = new Map(groups.map((group) => [group.id, firstMeets(run, group)]));
  return [...groups].sort((a, b) => {
    const at = starts.get(a.id) ?? null;
    const bt = starts.get(b.id) ?? null;
    if (at !== null && bt !== null && at !== bt) return at - bt;
    if (at === null && bt !== null) return 1;
    if (bt === null && at !== null) return -1;
    return compareGroupsByMeeting(a, b);
  });
}

export async function readSeeAsRun(db: Firestore, runId: string): Promise<SeeAsRun | null> {
  if (!runId || runId.includes("/") || runId === "." || runId === "..") return null;
  const [runSnap, groupSnap] = await Promise.all([
    db.collection("courseRuns").doc(runId).get(),
    db.collection("courseGroups").where("runId", "==", runId).limit(MAX_GROUPS).get(),
  ]);
  if (!runSnap.exists) return null;
  const raw = runSnap.data() ?? {};
  if (raw.destroying === true) return null;
  const run = normalizeCourseRun(runSnap.id, raw);
  const live = groupSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => !group.archived);
  const facilitatorUids = [...new Set(live.flatMap((group) => group.facilitatorUids))];
  const [courseSnap, programme, crests, guide, userDocs, wordRule, named] = await Promise.all([
    run.courseId ? db.collection("courses").doc(run.courseId).get() : Promise.resolve(null),
    runProgrammeOf(db, run.id).catch(() => null),
    runCrests(db, [{ id: run.id, courseId: run.courseId }]).catch(() => new Map<string, ShownCrest>()),
    guideLinksOf(db, run.id).catch(() => null),
    facilitatorUids.length ? db.getAll(...facilitatorUids.map((uid) => db.collection("users").doc(uid))) : Promise.resolve([]),
    wordRuleOfRun(db, run.id).catch((): PageWordRule => "unread"),
    // Whether an intake of a per-course term names the run: null when the terms cannot be read.
    runNamedByIntake(db, run.id).catch(() => null),
  ]);
  // The open rule, as the overview asks it: with the terms unread, its own answer (a combined form's run keeps its
  // rule, any other is answered as an intake's), and with the forms unread as well, this throws as it did.
  const perCourse = named ?? (await runOpensWeeksWhenReady(db, run.id));
  const course = courseSnap?.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null;
  // As the member's own pages name the lead: the programme's, else whoever leads the intake naming the run.
  const leadFirstNames = programme
    ? programme.leadFirstName
      ? [programme.leadFirstName]
      : []
    : leadFirstNamesOf(await readRunLeads(db, run.id).catch(() => []));
  const leadFirstName = leadFirstNames[0] ?? null;
  const namesByUid = new Map<string, string>();
  for (const doc of userDocs) if (doc.exists) namesByUid.set(doc.id, displayNameOf(doc.data() ?? {}));
  return {
    run,
    groups: firstToStart(run, live),
    courseDoc: course,
    programme,
    leadFirstName,
    leadFirstNames,
    wordRule,
    shownCrest: crests.get(run.id) ?? null,
    guide,
    routes: course ? course.routes : null,
    namesByUid,
    perCourse,
    namedForCertain: named === true,
  };
}

/** The group a role reads as: the one asked for when it is one of the run's live groups, else the first to start. */
export function chosenGroup(seeAs: SeeAsRun, asked: string | null): CourseGroupDoc | null {
  return (asked ? seeAs.groups.find((group) => group.id === asked) : null) ?? seeAs.groups[0] ?? null;
}

/** "Rahul and Sofia": first names, as a group's people read them. */
function firstNamesWords(names: readonly string[]): string {
  const firsts = names.map((name) => name.trim().split(/\s+/)[0] ?? "").filter(Boolean);
  if (firsts.length <= 1) return firsts.join("");
  return `${firsts.slice(0, -1).join(", ")} and ${firsts[firsts.length - 1]}`;
}

/**
 * How a group reads in the choice of group: its name, when it meets, its
 * campus and room, and its facilitators' first names. "Group B: Tuesdays 6pm
 * to 7:30pm, University Park, Room C20, with Rahul and Sofia".
 */
export function groupChoiceWords(seeAs: SeeAsRun, group: CourseGroupDoc): string {
  const slot = group.session.startTimeLocal ? slotRangeWords(group.session.weekday, group.session.startTimeLocal, group.session.durationMinutes) : "";
  const campus = group.campus ? campusLabel(group.campus) : "";
  const room = group.session.location.trim();
  const names = firstNamesWords(group.facilitatorUids.map((uid) => seeAs.namesByUid.get(uid) ?? "").filter(Boolean));
  const facts = [slot, campus, room, names ? `with ${names}` : ""].filter(Boolean).join(", ");
  const name = group.name.trim() || "A group with no name";
  return facts ? `${name}: ${facts}` : name;
}
