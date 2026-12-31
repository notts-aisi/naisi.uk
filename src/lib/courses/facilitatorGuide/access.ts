import "server-only";

import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { standsOnCourse } from "@/lib/courses/facilitating/noGroup";
import { programmeLedBy } from "@/lib/courses/programmeLead";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourse, normalizeCourseRun } from "@/lib/firestore/courses";
import type { GuideSlot } from "./model";
import { guideGroupOf, type GuideGroup } from "./nextSession";

/**
 * WHO MAY READ A COURSE'S FACILITATOR GUIDE: the one gate.
 *
 *  - an admin;
 *  - a facilitator of a LIVE group (not archived) on a run of the course,
 *    while their account still stands behind the role
 *    (`isNamedWithStanding`), the run being there and not mid-destroy;
 *  - the lead of a programme that names a run of the course, while they still
 *    stand as one (`programmeLedBy`, the one answer to who leads a run);
 *  - somebody who facilitates the course with NO LIVE GROUP of it yet: a
 *    standing as a facilitator on a run of the course that counts for the
 *    menu (the menu's own rule, so this door opens and shuts with the menu's
 *    Facilitator guide), not ended, the account still standing behind it
 *    (`standsOnCourse`, `src/lib/courses/facilitating/noGroup.ts`). Asked
 *    last, so it never narrows the three above: it opens the facilitators'
 *    side and nothing a group gives, and its reader carries no groups.
 *
 * Nobody else: not a run's track lead, reviewer or run-level facilitator, not
 * a facilitator of another course, and never anybody taking part, whose
 * group's facilitators read this beside them. A group's facilitators take
 * part in the course themselves as well (Zach, 26 Oct 2026); they read it
 * because they facilitate.
 *
 * WHAT IT GIVES BACK is a `GuideReader`, the only thing the store's reads
 * take (`src/lib/courses/facilitatorGuide/store.ts`), so no page or route can
 * read a document without having asked here first. It is minted in this file
 * and nowhere else; `tests/course-facilitator-guide-guard.test.mjs` holds
 * that, and walks every page and route that reaches the store. The
 * facilitators' door is also asked for a whole group, by Publish, for the
 * email it sends them (`facilitatorGuideReaderForGroup`, below).
 *
 * ONE ANSWER FOR EVERYBODY REFUSED: null, whether the course is missing, the
 * id is not one, or the caller is not one of the four. The pages turn it
 * into one calm sentence, so nobody learns which courses exist.
 *
 * WHAT A FACILITATOR IS HANDED BACK BESIDE IT: their own live groups on the
 * course, the very groups and runs the facilitators' door read to let them
 * in, projected to named fields (`GuideGroup`, `./nextSession.ts`: the
 * group's id, run and name and its sessions by week, day and clock; never a
 * meeting link, a room or anybody's name). The guide's pages draw the
 * reader's next session and the way back to their group from them, at no
 * read the gate does not already make.
 *
 * Reads: the course, then (for anybody who is not an admin) the course's
 * groups by one equality and the runs those groups name, then the course's
 * runs and the forms for a lead, then, for anybody still refused, their own
 * standings by one equality on their uid and the runs those name. No query
 * needs a composite index.
 */

declare const MINTED_HERE: unique symbol;

/** Proof that the gate admitted this caller to this course's guide. */
export type GuideReader = {
  readonly courseId: string;
  readonly courseTitle: string;
  /** Which of the four doors let them in. */
  readonly as: "admin" | "facilitator" | "lead" | "standing";
  /**
   * Through the facilitators' door only: the caller's own live groups on the
   * course, in meeting order, as named fields. Absent through every other
   * door, the facilitators' door asked for a group and the standing's door
   * included.
   */
  readonly groups?: readonly GuideGroup[];
  readonly [MINTED_HERE]: true;
};

/**
 * Proof that the caller may load documents into this course's guide: an
 * admin, or the lead of a programme naming a live run of it. It carries which
 * kinds of place it loads (`writerLoads`): every place for an admin; a week's
 * session plan and notes alone for a lead, since the course's own documents
 * are shared by every run of the course and are an admin's to read, load and
 * replace through the loader.
 */
export type GuideWriter = {
  readonly courseId: string;
  readonly loads: "every place" | "weeks only";
  readonly [MINTED_HERE]: true;
};

function mintWriter(courseId: string, loads: GuideWriter["loads"]): GuideWriter {
  return { courseId, loads } as GuideWriter;
}

/**
 * Whether this writer loads this place: a week's session plan or notes for
 * every writer, a course-wide document for an admin's alone. The loader's
 * route asks it before it reads, and the store asks it again on every read
 * and write a writer makes, so no caller can reach a course-wide document
 * through a lead's writer.
 */
export function writerLoads(writer: GuideWriter, slot: GuideSlot): boolean {
  return slot.kind === "week" || writer.loads === "every place";
}

function mintReader(courseId: string, courseTitle: string, as: GuideReader["as"], groups?: readonly GuideGroup[]): GuideReader {
  return (groups ? { courseId, courseTitle, as, groups } : { courseId, courseTitle, as }) as GuideReader;
}

/** The course, while it is there and not being destroyed. */
async function liveCourse(db: Firestore, courseId: string): Promise<{ title: string } | null> {
  const snap = await db.collection("courses").doc(courseId).get();
  if (!snap.exists) return null;
  const raw = snap.data() ?? {};
  if (raw.destroying === true) return null;
  return { title: normalizeCourse(snap.id, raw).title };
}

/**
 * The live groups on a live run of this course that this caller facilitates:
 * empty when there are none, which is when the facilitators' door is shut.
 * Each in the named fields the guide's pages use (`guideGroupOf`), in
 * meeting order.
 *
 * Exported for the guide's pages to ask about an admin, whom the gate lets
 * in before it reads any group: it decides nobody's way in.
 */
export async function ownGroupsOnCourse(db: Firestore, user: SessionUser, courseId: string): Promise<GuideGroup[]> {
  const groups = await db.collection("courseGroups").where("courseId", "==", courseId).get();
  const named: CourseGroupDoc[] = [];
  for (const doc of groups.docs) {
    const group = normalizeCourseGroup(doc.id, doc.data() ?? {});
    if (group.archived || !isNamedWithStanding(user, "courseGroups.facilitatorUids", group.facilitatorUids)) continue;
    if (isAddressableId(group.runId)) named.push(group);
  }
  // The group's run, read again: it has to be a run of this very course, and
  // one still there. A group's own `courseId` is not taken on trust. Each run
  // once, however many of the caller's groups it holds. A run whose read
  // fails is passed over, as one that fails its bars is: the answer is
  // decided by the runs that could be read, so a failed read of one run
  // never turns away somebody another run lets in, and lets nobody in.
  const runIds = [...new Set(named.map((group) => group.runId))];
  const own: GuideGroup[] = [];
  for (const runId of runIds) {
    let run: DocumentSnapshot;
    try {
      run = await db.collection("courseRuns").doc(runId).get();
    } catch {
      continue;
    }
    const raw = run.data() ?? {};
    if (!run.exists || raw.courseId !== courseId || raw.destroying === true) continue;
    for (const group of named.filter((each) => each.runId === runId).sort(compareGroupsByMeeting)) {
      own.push(projected(runId, raw, group));
    }
  }
  return own;
}

/**
 * One group in the named fields the guide's pages use. A run or a group the
 * session resolver cannot read lends the group no sessions, never a refusal:
 * who the door lets in is decided above, by the group and its run alone.
 */
function projected(runId: string, raw: Record<string, unknown>, group: CourseGroupDoc): GuideGroup {
  try {
    return guideGroupOf(normalizeCourseRun(runId, raw), group);
  } catch {
    return { groupId: group.id, runId, name: group.name, weekCount: 0, sessions: [] };
  }
}

/** Does this caller lead a programme that names a live run of this course? */
async function leadsOnCourse(db: Firestore, user: SessionUser, courseId: string): Promise<boolean> {
  const runs = await db.collection("courseRuns").where("courseId", "==", courseId).get();
  for (const doc of runs.docs) {
    if ((doc.data() ?? {}).destroying === true) continue;
    if (await programmeLedBy(db, user, doc.id)) return true;
  }
  return false;
}

/**
 * THE GATE. A reader of this course's facilitator guide, or null for
 * everybody it does not admit (see the module comment).
 */
export async function facilitatorGuideReader(
  db: Firestore,
  user: SessionUser | null,
  courseId: string,
): Promise<GuideReader | null> {
  if (!user || !isAddressableId(courseId)) return null;
  const course = await liveCourse(db, courseId);
  if (!course) return null;
  if (user.role === "admin") return mintReader(courseId, course.title, "admin");
  const groups = await ownGroupsOnCourse(db, user, courseId);
  if (groups.length > 0) return mintReader(courseId, course.title, "facilitator", groups);
  if (await leadsOnCourse(db, user, courseId)) return mintReader(courseId, course.title, "lead");
  if (await standsOnCourse(db, user, courseId)) return mintReader(courseId, course.title, "standing");
  return null;
}

/**
 * THE FACILITATORS' DOOR, ASKED FOR A GROUP RATHER THAN A PERSON: a reader of
 * what the facilitators of `group` are shown of their course's guide, for the
 * email Publish sends them, which says week 1's guide is on their group page
 * only when that page shows it (`src/lib/courses/allocationPublish.ts`).
 *
 * The bars are the facilitator door's above, without the person: the group
 * is live (not archived) and names somebody to facilitate it; its run is
 * there, not being destroyed, and a run of a course that is there and not
 * being destroyed, the run read again here and its course taken from it,
 * never from the group. Each facilitator of such a group is let in by
 * `facilitatorGuideReader` on their group page while their account stands,
 * and one whose account does not stand cannot open that page at all.
 *
 * Nobody else is ever answered through it, and nothing a document says is
 * handed on by its one caller: Publish asks only which weeks have something.
 */
export async function facilitatorGuideReaderForGroup(
  db: Firestore,
  group: { runId: string; archived: boolean; facilitatorUids: readonly string[] },
): Promise<GuideReader | null> {
  if (group.archived || group.facilitatorUids.length === 0 || !isAddressableId(group.runId)) return null;
  const run = await db.collection("courseRuns").doc(group.runId).get();
  const raw = run.data() ?? {};
  const courseId = raw.courseId;
  if (!run.exists || raw.destroying === true || typeof courseId !== "string" || !isAddressableId(courseId)) return null;
  const course = await liveCourse(db, courseId);
  return course ? mintReader(courseId, course.title, "facilitator") : null;
}

/**
 * The loader's gate: an admin, on an id that is one, decided on the session
 * alone (the admin's loader page and the run's Weeks tab), for every place;
 * and the lead of a programme that names a live run of the course, while they
 * still stand as one, on a course that is there and not being destroyed, for
 * a week's session plan and notes alone: the Weeks tab's "Facilitator guide"
 * box on a week's page is theirs. The same lead the reader gate admits
 * (`leadsOnCourse`), so nobody may write a guide they may not read.
 * Everybody else: null, the same refusal.
 */
export async function facilitatorGuideWriter(db: Firestore, user: SessionUser, courseId: string): Promise<GuideWriter | null> {
  if (!isAddressableId(courseId)) return null;
  if (user.role === "admin") return mintWriter(courseId, "every place");
  if (!(await liveCourse(db, courseId))) return null;
  if (await leadsOnCourse(db, user, courseId)) return mintWriter(courseId, "weeks only");
  return null;
}
