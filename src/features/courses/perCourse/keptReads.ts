import "server-only";
import { getPublishedCourse, getCourseRunSet, listPublishedCourses } from "@/features/courses/fetchCourses";
import { fetchCourseCrests } from "@/features/courses/fetchCrests";
import { fetchCoursePage } from "@/features/courses/fetchCoursePage";
import { fetchFormRoundForCourse } from "@/features/courses/fetchFormRound";
import { fetchGroupPicker } from "@/features/courses/fetchGroupPicker";
import { fetchLiveRoundForRuns } from "@/features/courses/fetchLiveRound";
import { readPublishedTestimonials, readPublishedTestimonialsOrThrow } from "@/features/testimonials/fetchPublicTestimonials";
import { fetchPublicTerm } from "@/features/term/fetchPublicTerm";
import { readPublicIntakes } from "@/lib/applications/intakes/public";
import { findPublicTerm } from "@/lib/applications/lifecycle/publicTerm";
import { keptForAMinute } from "@/lib/cache/askedForAMinute";
import { courseCrests } from "@/lib/crests/load";
import { fetchLastTerm, readLastTerm } from "@/lib/publicNumbers/fetch";
import { fetchPublicIntakes } from "./fetchPublicIntakes";

/**
 * THE READS THAT HOME, `/courses` AND A COURSE'S PAGE KEEP FOR A MINUTE.
 *
 * Each is the read the page made before, wrapped by `keptForAMinute`
 * (`@/lib/cache/askedForAMinute`, which says why and how). The functions they
 * wrap are not changed and keep every other caller exactly as it was: only
 * these three pages and the footer under them call the ones below.
 *
 * Five of the wrapped reads swallow a failure and answer "nothing" or fail
 * closed (the term, the per-course reader, the last term's numbers, the
 * courses' crests, and the catalogue's check of which runs an intake names).
 * Each has a `read` beside it that throws instead, which is what the cache
 * runs, so a failure is not kept; its `live` is the swallowing read as it
 * was, which the page falls back to.
 *
 * ONE PAGE CAN MIX MOMENTS. Each part of a page comes from its own entry, asked
 * at its own instant within the last minute: the hero's stage and a card's
 * state, or a course's window and its seat counts, may be a few seconds apart.
 * That is accepted: every part is true within a minute of when it is drawn,
 * the page never states one that contradicts another beyond that, and nothing
 * here decides anything (the apply routes do).
 *
 * NOT kept, on purpose: the upcoming events on the home page (a live list of
 * what has just been published), `/incubator`, and the check that a run is
 * the one an intake names (`fetchRunIsNamedByAnIntake`), which stands between
 * a visitor and an application the apply route would refuse and fails closed.
 */

export const keptPublicTerm = keptForAMinute(
  "public-term",
  () => fetchPublicTerm(),
  (db) => findPublicTerm(db, new Date()),
  { liveLogs: true },
);

export const keptPublicIntakes = keptForAMinute(
  "public-intakes",
  () => fetchPublicIntakes(),
  (db) => readPublicIntakes(db, new Date()),
  { liveLogs: true },
);

/**
 * ASKED FIRST AND ALONE for a course page, and an answer of "not there" or "not
 * published" is used and never stored: what is kept is bounded by the courses
 * that exist, never by the addresses somebody asks about (see
 * `@/lib/cache/askedForAMinute`). The page stops on it before any other read.
 */
export const keptPublishedCourse = keptForAMinute(
  "published-course",
  (courseId: string) => getPublishedCourse(courseId),
  undefined,
  { keep: (answer) => answer !== null },
);

export const keptCourseRunSet = keptForAMinute("course-run-set", (courseId: string) => getCourseRunSet(courseId));

export const keptCoursePage = keptForAMinute("course-page", (courseId: string) => fetchCoursePage(courseId));

/**
 * The catalogue's read that throws when the per-course terms could not be read,
 * so a catalogue missing every run for that reason is used for the one request
 * (the page's own read, failing closed) and never kept.
 */
export const keptPublishedCourses = keptForAMinute(
  "published-courses",
  () => listPublishedCourses(),
  () => listPublishedCourses({ throwIfUnread: true }),
);

export const keptLiveRound = keptForAMinute("live-round", (runIds: string[]) => fetchLiveRoundForRuns(runIds));

export const keptFormRound = keptForAMinute("form-round", (courseId: string) => fetchFormRoundForCourse(courseId));

export const keptGroupPicker = keptForAMinute("group-picker", (runId: string) => fetchGroupPicker(runId));

const keptCrestsOf = keptForAMinute(
  "course-crests",
  (courseIds: (string | null | undefined)[]) => fetchCourseCrests(courseIds),
  (db, courseIds) => courseCrests(db, courseIds),
  { liveLogs: true },
);

/** With no course to ask about there is nothing to read, kept or not: the database is not asked. */
export const keptCourseCrests = (courseIds: (string | null | undefined)[]) =>
  courseIds.length === 0 ? Promise.resolve(new Map()) : keptCrestsOf(courseIds);

/** The last term's numbers for a course: the block, or null when none is published. */
export const keptLastTerm = keptForAMinute(
  "last-term",
  (courseId: string) => fetchLastTerm(courseId),
  (db, courseId) => readLastTerm(db, courseId),
  { liveLogs: false },
);

/**
 * A published course's testimonials, for "From past fellows". Asked only after
 * the course page has found the course published, so the keys are bounded by
 * the published courses. A course with none is an answer ([]) and is kept; a
 * read that failed is not: the cache's read throws, `live` is the swallowing
 * read as it was.
 */
export const keptTestimonials = keptForAMinute(
  "testimonials",
  (courseId: string) => readPublishedTestimonials(courseId),
  (db, courseId) => readPublishedTestimonialsOrThrow(db, courseId),
  { liveLogs: false },
);
