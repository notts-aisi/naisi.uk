import "server-only";
import { getPublishedCourse, getCourseRunSet, listPublishedCourses } from "@/features/courses/fetchCourses";
import { fetchCourseCrests } from "@/features/courses/fetchCrests";
import { fetchCoursePage } from "@/features/courses/fetchCoursePage";
import { fetchFormRoundForCourse } from "@/features/courses/fetchFormRound";
import { fetchGroupPicker } from "@/features/courses/fetchGroupPicker";
import { fetchLiveRoundForRuns } from "@/features/courses/fetchLiveRound";
import { fetchPublicTerm } from "@/features/term/fetchPublicTerm";
import { readPublicIntakes } from "@/lib/applications/intakes/public";
import { findPublicTerm } from "@/lib/applications/lifecycle/publicTerm";
import { keptForAMinute } from "@/lib/cache/askedForAMinute";
import { courseCrests } from "@/lib/crests/load";
import { fetchLastTerm } from "@/lib/publicNumbers/fetch";
import { PUBLIC_NUMBERS_COLLECTION, blockOf, latestOf, normalizePublicNumbers } from "@/lib/publicNumbers/model";
import { fetchPublicIntakes } from "./fetchPublicIntakes";

/**
 * THE READS THAT HOME, `/courses` AND A COURSE'S PAGE KEEP FOR A MINUTE.
 *
 * Each is the read the page made before, wrapped by `keptForAMinute`
 * (`@/lib/cache/askedForAMinute`, which says why and how). The functions they
 * wrap are not changed and keep every other caller exactly as it was: only
 * these three pages and the footer under them call the ones below.
 *
 * Four of the wrapped reads swallow a failure and answer "nothing" (the
 * term, the per-course reader, the last term's numbers and the courses'
 * crests). Each has a `read` beside it that throws instead, which is what the
 * cache runs, so a failure is not kept; its `live` is the swallowing read as
 * it was, which the page falls back to.
 *
 * NOT kept, on purpose: the upcoming events on the home page (a live list of
 * what has just been published), `/incubator`, and the check that a run is
 * the one an intake names (`fetchRunIsNamedByAnIntake`), which stands between
 * a visitor and an application the apply route would refuse and fails closed.
 */

export const keptPublicTerm = keptForAMinute("public-term", () => fetchPublicTerm(), (db) =>
  findPublicTerm(db, new Date()),
);

export const keptPublicIntakes = keptForAMinute("public-intakes", () => fetchPublicIntakes(), (db) =>
  readPublicIntakes(db, new Date()),
);

export const keptPublishedCourse = keptForAMinute("published-course", (courseId: string) => getPublishedCourse(courseId));

export const keptCourseRunSet = keptForAMinute("course-run-set", (courseId: string) => getCourseRunSet(courseId));

export const keptCoursePage = keptForAMinute("course-page", (courseId: string) => fetchCoursePage(courseId));

export const keptPublishedCourses = keptForAMinute("published-courses", () => listPublishedCourses());

export const keptLiveRound = keptForAMinute("live-round", (runIds: string[]) => fetchLiveRoundForRuns(runIds));

export const keptFormRound = keptForAMinute("form-round", (courseId: string) => fetchFormRoundForCourse(courseId));

export const keptGroupPicker = keptForAMinute("group-picker", (runId: string) => fetchGroupPicker(runId));

const keptCrestsOf = keptForAMinute(
  "course-crests",
  (courseIds: (string | null | undefined)[]) => fetchCourseCrests(courseIds),
  (db, courseIds) => courseCrests(db, courseIds),
);

/** With no course to ask about there is nothing to read, kept or not: the database is not asked. */
export const keptCourseCrests = (courseIds: (string | null | undefined)[]) =>
  courseIds.length === 0 ? Promise.resolve(new Map()) : keptCrestsOf(courseIds);

/** The last term's numbers for a course: the block, or null when none is published. */
export const keptLastTerm = keptForAMinute(
  "last-term",
  (courseId: string) => fetchLastTerm(courseId),
  async (db, courseId) => {
    if (!courseId || courseId.includes("/")) return null;
    const snap = await db.collection(PUBLIC_NUMBERS_COLLECTION).where("courseId", "==", courseId).get();
    const docs = snap.docs
      .map((doc) => normalizePublicNumbers(doc.id, (doc.data() ?? {}) as Record<string, unknown>))
      .filter((doc) => doc.courseId === courseId);
    const latest = latestOf(docs);
    return latest ? blockOf(latest) : null;
  },
);
