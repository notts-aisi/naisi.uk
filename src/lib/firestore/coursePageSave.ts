import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { PublicPageFields } from "@/lib/courses/courseOwnPages/publicPage";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { normalizeCourse } from "./courses";
import {
  COURSE_PAGE_LIMITS,
  TIMELINE_STYLES,
  asCourseId,
  asTimelineStyle,
  isSafeCoverImageUrl,
  sanitizeCoursePageBlocks,
  sanitizeFaq,
  sanitizeJourney,
  sanitizeWeeklyThemes,
  type CoursePageDoc,
  type CoursePageTheme,
} from "./coursePages";

/**
 * THE ONE CHECK OF A SAVE OF A COURSE'S PUBLIC PAGE (`coursePages/{courseId}`),
 * which both of its writers that take the page from a person call:
 *
 *  - `PUT /api/courses/[courseId]/page`, the older public page editor's Save,
 *    which sends the whole page, the pitch, the cover picture, its
 *    description and the artwork's seed among it (`older: { sent: true }`);
 *  - `PUT /api/courses/[courseId]/public-page`, the editor's public page,
 *    which sends every field but those four, left as stored
 *    (`older: { sent: false }`).
 *
 * Every field is held to the same checks in the same order, so a request the
 * older editor sends meets exactly the answer it always met: the first
 * sentence that refuses it, or the fields as stored. The order is: the
 * plain-text fields, each capped and named in its own sentence; how the weeks
 * are drawn; the course this one invites from (none, or a published course
 * other than this one, which is READ); the cover picture; the lists' caps; the
 * journey's dates; the pitch's parts; the sample week. The lists are the same
 * sanitisers the read path runs, so what is stored and what is later read
 * cannot disagree about shape.
 *
 * THE PITCH IS ASKED OF BY ITS ROUTE (`richTextSaveRefusal`, handed what was
 * sent, before anything is written), and the answer is handed in here, which
 * says it in its place among the rest.
 *
 * Reads one course at most; writes nothing. The provenance of the weekly
 * themes is never taken from a request (`provenanceAfterSave`).
 */

/** The four the older public page editor alone sends, as its Save stores them. */
export type OlderEditorFields = Pick<CoursePageDoc, "pitchBlocks" | "coverImageUrl" | "coverAlt" | "visualSeed">;

/** Whether the request holds those four, and if so what the route found when it asked whether the pitch can be drawn. */
export type OlderEditorPart = { sent: true; pitchTooLong: string | null } | { sent: false };

export type CoursePageSaveRead = { ok: true; page: PublicPageFields; older: OlderEditorFields | null } | { ok: false; error: string };

/** Reject a string field that is over its cap, naming it. Empty is fine. */
function stringField(raw: unknown, field: string, max: number): { value: string } | { error: string } {
  if (raw === undefined || raw === null) return { value: "" };
  if (typeof raw !== "string") return { error: `${field} must be text.` };
  if (raw.length > max) {
    return { error: `${field} must be ${max} characters or fewer.` };
  }
  return { value: raw };
}

/** The plain-text fields, each with the name its refusal gives it, in the order they are checked. */
const TEXT_FIELDS: [keyof typeof COURSE_PAGE_LIMITS, string][] = [
  ["headline", "Headline"],
  ["whoItIsFor", "Who it is for"],
  ["howSelectionWorks", "How selection works"],
  ["membershipExpectation", "Membership expectation"],
  ["formatText", "Format"],
  ["sessionsText", "Sessions"],
  ["weeklyHoursText", "Weekly hours"],
  ["howItWorks", "How it works"],
  ["whatYouLeaveWith", "What you leave with"],
  ["timelineIntro", "The line under the timeline's heading"],
  ["invitationLabel", "The invitation's label"],
  ["invitationBody", "What the page says about the invitation"],
  ["invitationButton", "The invitation's button"],
  ["coverAlt", "Cover image description"],
  ["visualSeed", "Visual seed"],
];

/** The two plain-text fields of the four the older editor alone sends. */
const OLDER_TEXT_FIELDS = new Set<string>(["coverAlt", "visualSeed"]);

const refused = (error: string): CoursePageSaveRead => ({ ok: false, error });

/**
 * A save's request (a JSON object, already parsed) held to every check of the
 * page, in order: the first sentence that refuses it, or the fields as they
 * are to be stored (and, with `older.sent`, the four the older editor alone
 * sends).
 */
export async function readCoursePageSave(
  db: Firestore,
  courseId: string,
  body: Record<string, unknown>,
  older: OlderEditorPart,
): Promise<CoursePageSaveRead> {
  // --- Plain-text fields, each capped and named in its own error ---
  const text: Record<string, string> = {};
  for (const [key, label] of TEXT_FIELDS) {
    if (!older.sent && OLDER_TEXT_FIELDS.has(key)) continue;
    const result = stringField(body[key], label, COURSE_PAGE_LIMITS[key] as number);
    if ("error" in result) return refused(result.error);
    text[key] = result.value;
  }

  // --- How the weeks are drawn: one of two, or circles when nothing is sent ---
  const styleRaw = body.timelineStyle;
  if (styleRaw !== undefined && styleRaw !== null && !TIMELINE_STYLES.includes(styleRaw as (typeof TIMELINE_STYLES)[number])) {
    return refused("The timeline can be drawn as circles or as a list.");
  }
  const timelineStyle = asTimelineStyle(styleRaw);

  // --- The course this one invites from: none, or a published course other than this one ---
  const fromRaw = body.invitesFromCourseId;
  let invitesFromCourseId: string | null = null;
  if (fromRaw !== undefined && fromRaw !== null && fromRaw !== "") {
    const id = asCourseId(fromRaw);
    if (id === null) return refused("Choose a course from the list.");
    if (id === courseId) return refused("A course cannot invite from itself.");
    const fromSnap = await db.collection("courses").doc(id).get();
    if (!fromSnap.exists || normalizeCourse(fromSnap.id, fromSnap.data() ?? {}).status !== "published") {
      return refused("That course is not published.");
    }
    invitesFromCourseId = id;
  }

  // --- Cover image ---
  let coverImageUrl: string | null = null;
  if (older.sent) {
    const coverRaw = body.coverImageUrl;
    if (coverRaw !== undefined && coverRaw !== null && typeof coverRaw !== "string") {
      return refused("Cover image URL must be a link or null.");
    }
    coverImageUrl = typeof coverRaw === "string" && coverRaw.trim() ? coverRaw.trim() : null;
    if (coverImageUrl && coverImageUrl.length > COURSE_PAGE_LIMITS.coverImageUrl) {
      return refused("That cover image URL is too long.");
    }
    // The same scheme allowlist the pitch blocks' hrefs answer to, narrowed to
    // what can address an image. The read end applies it again inside
    // `normalizeCoursePage`, so a `javascript:` cover that arrived some other way
    // reads back as null rather than reaching an `src`.
    if (coverImageUrl && !isSafeCoverImageUrl(coverImageUrl)) {
      return refused("A cover image must be an https link or a path on this site.");
    }
    // An image with no alternative text is an image a screen reader announces as
    // nothing on a page whose job is to explain a programme.
    if (coverImageUrl && !text.coverAlt.trim()) {
      return refused("A cover image needs a short description for screen readers.");
    }
  }

  // --- Arrays. Each sanitiser is the same one the read path runs, so what is
  // stored and what is later read cannot disagree about shape. A caller whose
  // list is over the cap is TOLD, rather than silently truncated: a page that
  // quietly loses its twenty-first week is worse than one that refuses. ---
  if (older.sent) {
    if (body.pitchBlocks !== undefined && !Array.isArray(body.pitchBlocks)) {
      return refused("pitchBlocks must be a list.");
    }
    if (Array.isArray(body.pitchBlocks) && body.pitchBlocks.length > COURSE_PAGE_LIMITS.maxPitchBlocks) {
      return refused(`The pitch may have at most ${COURSE_PAGE_LIMITS.maxPitchBlocks} blocks.`);
    }
  }
  if (Array.isArray(body.weeklyThemes) && body.weeklyThemes.length > COURSE_PAGE_LIMITS.maxWeeklyThemes) {
    return refused(`At most ${COURSE_PAGE_LIMITS.maxWeeklyThemes} weekly themes.`);
  }
  if (Array.isArray(body.faq) && body.faq.length > COURSE_PAGE_LIMITS.maxFaq) {
    return refused(`At most ${COURSE_PAGE_LIMITS.maxFaq} FAQ entries.`);
  }
  if (Array.isArray(body.journey) && body.journey.length > COURSE_PAGE_LIMITS.maxJourney) {
    return refused(`At most ${COURSE_PAGE_LIMITS.maxJourney} journey steps.`);
  }
  // A journey step's date is a civil "YYYY-MM-DD". `2026-02-31` matches the
  // shape and is not a day, and the strip marks the current step by comparing
  // date keys, so a shape-only check would silently mark the wrong step.
  if (Array.isArray(body.journey)) {
    for (const step of body.journey) {
      const dateKey = (step as { dateKey?: unknown } | null)?.dateKey;
      if (dateKey !== undefined && dateKey !== null && dateKey !== "") {
        if (typeof dateKey !== "string" || !isValidDateKey(dateKey)) {
          return refused("Journey dates must be real YYYY-MM-DD dates.");
        }
      }
    }
  }

  // A part of the pitch longer than the page draws is refused with the
  // editor's own line, rather than stored cleaned to nothing.
  if (older.sent && older.pitchTooLong) return refused(older.pitchTooLong);

  const weeklyThemes = sanitizeWeeklyThemes(body.weeklyThemes);
  const faq = sanitizeFaq(body.faq);
  const journey = sanitizeJourney(body.journey);

  // --- Sample week ---
  const sampleRaw = body.sampleWeekNumber;
  let sampleWeekNumber: number | null = null;
  if (sampleRaw !== undefined && sampleRaw !== null && sampleRaw !== "") {
    if (typeof sampleRaw !== "number" || !Number.isFinite(sampleRaw)) {
      return refused("The sample week must be a week number.");
    }
    const n = Math.floor(sampleRaw);
    if (n < 1 || n > COURSE_PAGE_LIMITS.maxWeekNumber) {
      return refused(`The sample week must be between 1 and ${COURSE_PAGE_LIMITS.maxWeekNumber}.`);
    }
    sampleWeekNumber = n;
  }

  return {
    ok: true,
    page: {
      headline: text.headline,
      whoItIsFor: text.whoItIsFor,
      howSelectionWorks: text.howSelectionWorks,
      membershipExpectation: text.membershipExpectation,
      formatText: text.formatText,
      sessionsText: text.sessionsText,
      weeklyHoursText: text.weeklyHoursText,
      timelineStyle,
      howItWorks: text.howItWorks,
      whatYouLeaveWith: text.whatYouLeaveWith,
      timelineIntro: text.timelineIntro,
      invitesFromCourseId,
      invitationLabel: text.invitationLabel,
      invitationBody: text.invitationBody,
      invitationButton: text.invitationButton,
      weeklyThemes,
      sampleWeekNumber,
      faq,
      journey,
    },
    older: older.sent
      ? { pitchBlocks: sanitizeCoursePageBlocks(body.pitchBlocks), coverImageUrl, coverAlt: text.coverAlt, visualSeed: text.visualSeed }
      : null,
  };
}

/**
 * The provenance of the weekly themes after a save: carried forward from the
 * stored page whatever the request says, and cleared when the themes go
 * empty. It survives an edit to the themes and NOT their deletion: "generated
 * from the Autumn 2026 snapshot" printed beside an empty list describes
 * nothing, and would then be carried forward by every later save until
 * somebody regenerated.
 */
export function provenanceAfterSave(
  weeklyThemes: readonly CoursePageTheme[],
  stored: Pick<CoursePageDoc, "themesSourceTemplateId" | "themesSourceLabel">,
): Pick<CoursePageDoc, "themesSourceTemplateId" | "themesSourceLabel"> {
  return {
    themesSourceTemplateId: weeklyThemes.length > 0 ? stored.themesSourceTemplateId : null,
    themesSourceLabel: weeklyThemes.length > 0 ? stored.themesSourceLabel : null,
  };
}
