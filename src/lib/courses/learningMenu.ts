import { isMenuId } from "./facilitatingMenu";

/**
 * THE COURSES SOMEBODY IS ON NOW, AS A PARTICIPANT: what the menu draws a
 * section for, named after the course.
 *
 * Worked out from `GET /api/courses/me`, the one answer `/learn` draws from:
 * the caller's own rows and nothing about anybody else. Nothing is read for
 * the menu that `/learn` does not read. The shell asks once when it opens,
 * sharing the request with Home when both ask on one page; nothing of the
 * answer is kept in the browser.
 *
 * WHO COUNTS. A run is a course somebody is on now when the row says they
 * learn on it (the `learner` role, from a live seat), they are enrolled (a
 * seat, not an offer), the run is not archived, cancelled or marked
 * completed, and its calendar is not past its last week. A run on which they
 * also facilitate is left out: their Facilitating section holds it. So is,
 * by the same rules, a course of a per-course term on which they hold an
 * accepted place and no group yet (`membership: "place"`, no role), whose
 * home and weeks open to them through that place's own door.
 *
 * WHAT. Its run's id (for the addresses), the course's title (for the
 * section's name) and, while the run is under way, the week their group is
 * on (for "This week"). During a break, before the run begins and after it,
 * there is no "This week".
 *
 * Pure, with no server import, so the shell can call it.
 */

/** One course somebody is on now, as the menu draws it. */
export type LearningCourse = {
  runId: string;
  /** "Technical AI Safety": the section's name. */
  title: string;
  /** The week their group is on, or null when there is none to open. */
  week: number | null;
  /** A course an intake names, under way: its section has "Your sessions". Absent on every other course. */
  yourSessions?: true;
};

/** The words for a course whose title and label are both empty. */
export const UNNAMED_COURSE_WORDS = "Your course";

/** Run statuses that are no longer a course somebody is on. */
const OVER_STATUSES = new Set(["completed", "cancelled"]);

const oneLine = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/**
 * The courses `GET /api/courses/me`'s `runs` say the caller is on now, in the
 * order the answer lists them. Anything that is not a row is dropped; an
 * answer that is not a list is none.
 */
export function learningCoursesOf(raw: unknown): LearningCourse[] {
  if (!Array.isArray(raw)) return [];
  const out: LearningCourse[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (!isMenuId(r.runId) || out.some((each) => each.runId === r.runId)) continue;
    const roles = Array.isArray(r.roles) ? r.roles : [];
    // A place and no group yet: no role, and the course opens to them all the same.
    const place = r.membership === "place";
    if ((!place && !roles.includes("learner")) || roles.includes("facilitator")) continue;
    if ((r.membership !== "enrolled" && !place) || r.archived !== false) continue;
    if (typeof r.status !== "string" || OVER_STATUSES.has(r.status)) continue;
    const current = r.currentWeek && typeof r.currentWeek === "object" ? (r.currentWeek as Record<string, unknown>) : null;
    if (current?.phase === "after") continue;
    const week =
      current?.phase === "running" && typeof current.weekNumber === "number" && Number.isInteger(current.weekNumber) && current.weekNumber > 0
        ? current.weekNumber
        : null;
    out.push({ runId: r.runId, title: oneLine(r.courseTitle) || oneLine(r.label) || UNNAMED_COURSE_WORDS, week, ...(r.yourSessions === true ? { yourSessions: true as const } : {}) });
  }
  return out;
}

/**
 * How long the shell waits for the answer. Past it the request is let go, and
 * the menu stays the one it was drawn with for the rest of this page load.
 */
export const LEARNING_MENU_WAIT_MS = 3_000;

/** What the ask hands back: whether the route answered, and its body. */
export type AskedRuns = { ok: boolean; body: unknown };

/**
 * The courses from one ask of `GET /api/courses/me` (`ask`, the request the
 * shell shares with Home and `/learn`, `askMyRuns`). Never throws: a refusal,
 * a failed request, an answer that is not one, one slower than `waitMs` and
 * one the shell let go of (`signal`) are all no courses. The request itself
 * is never called off here, because another part of the page may be waiting
 * on it.
 */
export async function askLearningMenu(
  ask: () => Promise<AskedRuns>,
  waitMs: number = LEARNING_MENU_WAIT_MS,
  signal?: AbortSignal,
): Promise<LearningCourse[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let letGo: (() => void) | undefined;
  const late = new Promise<LearningCourse[]>((resolve) => {
    timer = setTimeout(() => resolve([]), waitMs);
    letGo = () => resolve([]);
    signal?.addEventListener("abort", letGo);
  });
  const asked = Promise.resolve()
    .then(ask)
    .then((res) => (res.ok ? learningCoursesOf((res.body as { runs?: unknown } | null)?.runs) : []))
    .catch((): LearningCourse[] => []);
  try {
    return await Promise.race([asked, late]);
  } finally {
    clearTimeout(timer);
    if (letGo) signal?.removeEventListener("abort", letGo);
  }
}
