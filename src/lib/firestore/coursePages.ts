import { cleanRichText, richTextProblem } from "../html/cleanRichText";
import { sanitizeBlocks, type Block } from "./newsletterBlocks";
import { isValidDateKey } from "../courses/weekPlan";

/**
 * `coursePages/{courseId}`: the AUTHORED public page for a course.
 *
 * The doc id IS the course id, so a course can never have two pages and no
 * uniqueness query is needed anywhere. There is no `status`: this object is
 * the shop window's copy, and the thing that decides whether the world sees it
 * is `courses.status === "published"`, which the publish route already gates
 * on `approveCourse`.
 *
 * ## ROUTES-ONLY, and why that is not paranoia
 *
 * The rules block is `allow read: if isAdmin() || canDraftCourse() ||
 * canApproveCourse(); allow write: if false`, and every write goes through a
 * route: `PUT /api/courses/[courseId]/page` (the older editor's Save, the
 * whole page) and `PUT /api/courses/[courseId]/public-page` (the editor's,
 * every field but the pitch, the cover picture, its description and the
 * seed), both through the one check in `coursePageSave.ts`, and the route
 * that generates the weekly themes. Only `useCoursePage` reads it from a
 * client, and only from inside `/admin/courses`.
 *
 * Client-direct authoring with a route beside it (which is how `courses` and
 * `courseRuns` work) is not used here, for one specific reason: a `richText`
 * block's `html` is rendered through `dangerouslySetInnerHTML` (see
 * `features/events/BlockView.tsx`), and for THIS collection that render
 * happens on a LOGGED-OUT marketing page. `sanitizeBlocks` is a shape filter,
 * `raw.filter(isValidBlock)`, so the HTML itself is neutered by
 * `sanitizeCoursePageBlocks` below.
 *
 * Two write paths cannot enforce one sanitisation. One can. So the older
 * Save is the only writer of the pitch, and `sanitizeCoursePageBlocks` below
 * runs at BOTH ends: the route sanitises what it stores, and
 * `normalizeCoursePage` sanitises again at read time (the `normalizeCourse`
 * pattern in `courses.ts`), so a row that reached the collection by any other
 * means is still neutered before it reaches a renderer.
 *
 * ## Deletion
 *
 * The page is COURSE-scoped, not member-scoped: it holds no uid, no member
 * text and no PII. It is therefore counted in the course destroy manifest and
 * deleted by `destroyCourseCascade` (see `courseDeletion.ts`), and it is
 * deliberately NOT part of the per-account deletion sweep in
 * `accountDeletion.ts`. There is nothing of a member's in here to erase, and
 * a sweep keyed on `updatedByUid` would delete a course's public page because
 * the person who last edited it closed their account.
 */

export const COURSE_PAGES_COLLECTION = "coursePages";

/**
 * Field budgets. The route is the security boundary (clients cannot write this
 * collection at all), so these are a cost ceiling on a document with no other
 * one, plus the counters the editor shows.
 */
export const COURSE_PAGE_LIMITS = {
  headline: 200,
  whoItIsFor: 4000,
  howSelectionWorks: 4000,
  membershipExpectation: 2000,
  formatText: 400,
  sessionsText: 400,
  weeklyHoursText: 200,
  howItWorks: 1200,
  whatYouLeaveWith: 1200,
  timelineIntro: 400,
  invitesFromCourseId: 120,
  invitationLabel: 40,
  invitationBody: 400,
  invitationButton: 60,
  themeTitle: 160,
  themeBlurb: 600,
  faqQuestion: 200,
  faqAnswer: 4000,
  journeyLabel: 80,
  journeyDetail: 300,
  coverImageUrl: 500,
  coverAlt: 300,
  visualSeed: 60,
  themesSourceTemplateId: 200,
  themesSourceLabel: 120,
  maxPitchBlocks: 40,
  maxWeeklyThemes: 20,
  maxFaq: 12,
  maxJourney: 8,
  /** Highest week a `sampleWeekNumber` may name. Matches the week-id range. */
  maxWeekNumber: 60,
} as const;

/** One "week 3: Goal misgeneralisation" row on the public themes list. */
export type CoursePageTheme = {
  weekNumber: number;
  title: string;
  /** One or two sentences. Plain text: rendered as a text node, never HTML. */
  blurb: string;
};

export type CoursePageFaq = {
  /** Plain text. */
  q: string;
  /** Plain text. */
  a: string;
};

/**
 * One step of the "how this term goes" strip: applications open, applications
 * close, decisions, first session, last session.
 */
export type CoursePageJourneyStep = {
  label: string;
  detail: string;
  /**
   * Civil "YYYY-MM-DD" (Europe/London), ABSENT when the step has no fixed
   * date. Present so the strip can mark the current step against today's
   * London date key without inventing an instant or a timezone.
   */
  dateKey?: string;
};

/** How a course's weeks are drawn on its page: a line of numbered circles, or a plain list. */
export type TimelineStyle = "circles" | "list";

export const TIMELINE_STYLES: readonly TimelineStyle[] = ["circles", "list"];

export type CoursePageDoc = {
  /** Firestore doc id, and the course id. The two are the same string. */
  id: string;
  /** The big line at the top. Plain text. */
  headline: string;
  /** The pitch. Authored content, sanitised at both ends. */
  pitchBlocks: Block[];
  /** Plain text prose blocks of the facts rail. */
  whoItIsFor: string;
  howSelectionWorks: string;
  membershipExpectation: string;
  formatText: string;
  sessionsText: string;
  weeklyHoursText: string;
  /**
   * The words of a course's page that draws its own timeline (a course in a
   * term whose courses each take their own applications). All optional: the
   * page leaves out what is empty. The third fact under the title is
   * `formatText`; there is no second field for it.
   */
  /** How the weeks are drawn: a line of numbered circles, or a plain list. */
  timelineStyle: TimelineStyle;
  /** "How it works": a short paragraph. */
  howItWorks: string;
  /** "What you leave with": a short paragraph. */
  whatYouLeaveWith: string;
  /** A short paragraph under the timeline's heading. */
  timelineIntro: string;
  /**
   * For a course people join by invitation: the course it invites from, by
   * id, or null. Its page then says so and links to that course. The route
   * checks it names a published course other than this one; the public reader
   * checks it again before it uses it.
   */
  invitesFromCourseId: string | null;
  /**
   * The course's own words for that: the label that stands where an Apply
   * button would, the sentence in the box, and the button to the course it
   * invites from. Plain text. Each is used only while `invitesFromCourseId`
   * names a course, and an empty one leaves the page its usual words.
   */
  invitationLabel: string;
  invitationBody: string;
  invitationButton: string;
  /** The weekly themes list. Generated from a template or a run, then edited. */
  weeklyThemes: CoursePageTheme[];
  /** Which week the "view a sample of the course" section renders. */
  sampleWeekNumber: number | null;
  faq: CoursePageFaq[];
  journey: CoursePageJourneyStep[];
  coverImageUrl: string | null;
  coverAlt: string;
  /**
   * Seed for the generated per-track visual, so a course's artwork is stable
   * across renders instead of re-rolling on every request.
   */
  visualSeed: string;
  /**
   * PROVENANCE for `weeklyThemes`: which snapshot or run they were generated
   * from, and what that source was called at the time.
   *
   * Written ONLY by `POST /api/courses/[courseId]/page/generate-themes`. The
   * PUT route carries the stored values forward untouched, whatever the body
   * says, for the reason `courseRuns.templateId` is server-owned: provenance
   * the editor can also type is not provenance.
   *
   * `themesSourceLabel` is STAFF-FACING. It may name a run, and a run's free
   * text label is exactly the string V3 stopped showing visitors, so it
   * belongs in the authoring UI and never on the public page.
   */
  themesSourceTemplateId: string | null;
  themesSourceLabel: string | null;
  updatedAt?: Date | null;
  updatedByUid?: string | null;
};

/**
 * The page as a STRANGER may see it: the stored document minus the provenance
 * pair.
 *
 * Both dropped keys are staff-facing. `themesSourceLabel` can be a run's free
 * text label, which is the exact string V3 stopped showing visitors and which
 * an author may well have written for themselves ("Autumn 2026 (pilot, do not
 * publish)"); `themesSourceTemplateId` names an internal snapshot. Neither is
 * copy, so neither travels to a public renderer.
 *
 * This is a TYPE, not a convention: `fetchCoursePage` returns it, so a public
 * component cannot render `page.themesSourceLabel` without the compiler saying
 * no first.
 */
export type PublicCoursePage = Omit<
  CoursePageDoc,
  "themesSourceTemplateId" | "themesSourceLabel"
>;

/**
 * Strip the provenance pair. Written as a destructure so a field ADDED to
 * `CoursePageDoc` later is carried through by default: a new key is far more
 * likely to be copy than to be a staff-only field, and the failure mode of the
 * opposite default (an allowlist) is a public page silently missing content an
 * author wrote.
 */
export function toPublicCoursePage(page: CoursePageDoc): PublicCoursePage {
  const {
    themesSourceTemplateId: _templateId,
    themesSourceLabel: _label,
    ...publicFields
  } = page;
  return publicFields;
}

// ---------------------------------------------------------------------------
// The pitch's HTML, cleaned by the shared rich text cleaner
// ---------------------------------------------------------------------------

/** Attribute values that must resolve to an http(s) or mailto target. */
export const SAFE_HREF = /^(https?:|mailto:|\/|#)/i;

/**
 * The two `SAFE_HREF` targets that cannot address an image. A link may point
 * at an inbox or at an anchor on the same page; an `<img src>` that does is
 * either a broken image or a mistyped field.
 */
const NOT_AN_IMAGE_SRC = /^(mailto:|#)/i;

/**
 * Is this a cover image URL we are willing to put in an `src`?
 *
 * `SAFE_HREF` is the allowlist, narrowed to an http(s) URL or a site-relative
 * path by two subtractions:
 *
 *  - `mailto:` and `#`, which are link targets rather than image sources; and
 *  - a PROTOCOL-RELATIVE `//host/x`, which passes the site-relative branch of
 *    `SAFE_HREF` by looking like a path and then loads from another origin.
 *
 * Control characters are stripped before the test because `java\nscript:` is
 * the same URL to a browser, so a check run on the raw string can be walked
 * straight past.
 */
export function isSafeCoverImageUrl(raw: string): boolean {
  const cleaned = raw.replace(/[\u0000-\u0020]/g, "");
  if (!cleaned) return false;
  if (cleaned.startsWith("//")) return false;
  if (NOT_AN_IMAGE_SRC.test(cleaned)) return false;
  return SAFE_HREF.test(cleaned);
}

/**
 * A pitch block's HTML, cleaned: `cleanRichText` with the page list, the same
 * cleaning every page gives a rich text block (`src/lib/html/cleanRichText.ts`
 * says what it keeps). Applied at both the write and the read end.
 */
export function neuterRichTextHtml(raw: string): string {
  return cleanRichText(raw, "web");
}

/**
 * `sanitizeBlocks` (the shape filter) PLUS the HTML neutering above, capped.
 *
 * Both halves are needed and neither substitutes for the other: the shape
 * filter drops a block whose `type` is nonsense, and the neutering is the only
 * thing standing between a stored `<script>` and `dangerouslySetInnerHTML`.
 *
 * A block the cleaner will not draw at all (`richTextProblem`: too long, too
 * deep, too many images) is passed on as stored rather than as the empty
 * string the cleaner gives it, so that `BlockView`, which cleans it again at
 * the draw and draws nothing of it, can tell staff a part is missing, and the
 * page's editor holds the part to split. The route refuses such a block
 * before it writes, so only a block stored before that refusal reads this way.
 */
export function sanitizeCoursePageBlocks(raw: unknown): Block[] {
  return sanitizeBlocks(raw)
    .slice(0, COURSE_PAGE_LIMITS.maxPitchBlocks)
    .map((block) => {
      if (block.type !== "richText") return block;
      const html = neuterRichTextHtml(block.html);
      if (html === "" && richTextProblem(block.html, "web") !== null) return block;
      return { ...block, html };
    });
}

// ---------------------------------------------------------------------------
// Who may author a page
// ---------------------------------------------------------------------------

/** The half of the session the page gate reads. Structural, so this module
 *  stays free of the server-only session import chain. */
export type CoursePageActor = {
  uid: string;
  role: string;
  permissions: { draftCourse?: boolean; approveCourse?: boolean };
};

/** The half of the course doc the page gate reads. */
export type CoursePageCourse = {
  authorUid: string;
  collaboratorUids: string[];
};

/**
 * May this caller write this course's public page?
 *
 * An admin, or a LIVE `draftCourse` / `approveCourse` holder who is either the
 * course's author or one of its named collaborators.
 *
 * NARROWER than the `courses` update rule beside it, which lets any
 * `approveCourse` holder edit any course and lets a bare collaborator with no
 * permission at all edit this one. Both widenings are deliberate there and
 * neither is wanted here: this document is the public marketing copy for a
 * programme, so the writer should hold a live course permission AND have a
 * stated relationship to this particular course. A permission holder with no
 * relationship to the course gets a 403 rather than the run of the catalogue.
 *
 * The permission is re-read from the session on every call, so revoking
 * `draftCourse` takes effect on the next request rather than at the next
 * roster edit.
 */
export function canAuthorCoursePage(
  actor: CoursePageActor,
  course: CoursePageCourse,
): boolean {
  if (actor.role === "admin") return true;
  // THE ROSTER FLOOR, written out here rather than imported: the caller must
  // hold a standing role before their permission or their place on the course
  // counts. `canDraftCourse` in `firestore/users.ts` and `holdsStanding` in
  // `firebase/eligibility.ts` carry the same test; neither can be imported
  // here, because this module is reached from client components (see the type
  // above) and the second of the two is `server-only`.
  const onTheRoster =
    actor.role === "member" || actor.role === "committee" || actor.role === "admin";
  if (!onTheRoster) return false;
  const holdsPermission = Boolean(
    actor.permissions.draftCourse || actor.permissions.approveCourse,
  );
  if (!holdsPermission) return false;
  return (
    course.authorUid === actor.uid || course.collaboratorUids.includes(actor.uid)
  );
}

// ---------------------------------------------------------------------------
// Normaliser
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function strOrNull(v: unknown, max: number): string | null {
  const value = str(v, max).trim();
  return value ? value : null;
}

export function sanitizeWeeklyThemes(raw: unknown): CoursePageTheme[] {
  if (!Array.isArray(raw)) return [];
  const out: CoursePageTheme[] = [];
  const seen = new Set<number>();
  for (const value of raw) {
    if (!value || typeof value !== "object") continue;
    const t = value as Raw;
    if (typeof t.weekNumber !== "number" || !Number.isFinite(t.weekNumber)) continue;
    const weekNumber = Math.floor(t.weekNumber);
    if (weekNumber < 1 || weekNumber > COURSE_PAGE_LIMITS.maxWeekNumber) continue;
    // One row per week. A duplicated week number would render the same week
    // twice and make "week 4 of 8" a lie on a list the visitor counts.
    if (seen.has(weekNumber)) continue;
    seen.add(weekNumber);
    out.push({
      weekNumber,
      title: str(t.title, COURSE_PAGE_LIMITS.themeTitle),
      blurb: str(t.blurb, COURSE_PAGE_LIMITS.themeBlurb),
    });
    if (out.length >= COURSE_PAGE_LIMITS.maxWeeklyThemes) break;
  }
  return out.sort((a, b) => a.weekNumber - b.weekNumber);
}

export function sanitizeFaq(raw: unknown): CoursePageFaq[] {
  if (!Array.isArray(raw)) return [];
  const out: CoursePageFaq[] = [];
  for (const value of raw) {
    if (!value || typeof value !== "object") continue;
    const f = value as Raw;
    const q = str(f.q, COURSE_PAGE_LIMITS.faqQuestion);
    const a = str(f.a, COURSE_PAGE_LIMITS.faqAnswer);
    // A question with no answer is an unanswered question on a page whose
    // whole job is answering them. Dropped rather than rendered blank.
    if (!q.trim()) continue;
    out.push({ q, a });
    if (out.length >= COURSE_PAGE_LIMITS.maxFaq) break;
  }
  return out;
}

export function sanitizeJourney(raw: unknown): CoursePageJourneyStep[] {
  if (!Array.isArray(raw)) return [];
  const out: CoursePageJourneyStep[] = [];
  for (const value of raw) {
    if (!value || typeof value !== "object") continue;
    const s = value as Raw;
    const label = str(s.label, COURSE_PAGE_LIMITS.journeyLabel);
    if (!label.trim()) continue;
    const step: CoursePageJourneyStep = {
      label,
      detail: str(s.detail, COURSE_PAGE_LIMITS.journeyDetail),
    };
    // ABSENT, never null: `isValidDateKey` rather than a shape regex, because
    // `2026-02-31` matches the shape and is not a day, and the strip marks the
    // current step by comparing date keys.
    if (typeof s.dateKey === "string" && isValidDateKey(s.dateKey)) {
      step.dateKey = s.dateKey;
    }
    out.push(step);
    if (out.length >= COURSE_PAGE_LIMITS.maxJourney) break;
  }
  return out;
}

/**
 * The stored cover image, or null when it is missing, over its cap, or not a
 * scheme we will put in an `src`.
 *
 * The read end runs the same check as the route for the reason the block
 * neutering does: a row that reached the collection some other way still ends
 * up harmless, rather than harmless only when the route was the writer.
 */
function coverImageUrlOrNull(v: unknown): string | null {
  const value = strOrNull(v, COURSE_PAGE_LIMITS.coverImageUrl);
  if (!value) return null;
  return isSafeCoverImageUrl(value) ? value : null;
}

function asSampleWeekNumber(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const n = Math.floor(v);
  if (n < 1 || n > COURSE_PAGE_LIMITS.maxWeekNumber) return null;
  return n;
}

const COURSE_ID_SHAPE = /^[A-Za-z0-9_-]{1,120}$/;

/** A course id as this site makes them, or null. Says nothing about whether the course exists. */
export function asCourseId(v: unknown): string | null {
  return typeof v === "string" && COURSE_ID_SHAPE.test(v) ? v : null;
}

/**
 * A course page's own label for "By invitation only", read from the stored
 * document: trimmed, cut to its limit, and "" for none. The public reader
 * uses it for a course's card, where no page is read.
 */
export function asInvitationLabel(v: unknown): string {
  return typeof v === "string" ? v.trim().slice(0, COURSE_PAGE_LIMITS.invitationLabel) : "";
}

/** A stored style, or circles: the drawing a page has when nobody has chosen. */
export function asTimelineStyle(v: unknown): TimelineStyle {
  return TIMELINE_STYLES.includes(v as TimelineStyle) ? (v as TimelineStyle) : "circles";
}

/**
 * Read one stored page. `pitchBlocks` goes through
 * `sanitizeCoursePageBlocks` HERE as well as in the route. See the module
 * comment for why the read end is not redundant.
 */
export function normalizeCoursePage(id: string, data: Raw): CoursePageDoc {
  return {
    id,
    headline: str(data.headline, COURSE_PAGE_LIMITS.headline),
    pitchBlocks: sanitizeCoursePageBlocks(data.pitchBlocks),
    whoItIsFor: str(data.whoItIsFor, COURSE_PAGE_LIMITS.whoItIsFor),
    howSelectionWorks: str(data.howSelectionWorks, COURSE_PAGE_LIMITS.howSelectionWorks),
    membershipExpectation: str(
      data.membershipExpectation,
      COURSE_PAGE_LIMITS.membershipExpectation,
    ),
    formatText: str(data.formatText, COURSE_PAGE_LIMITS.formatText),
    sessionsText: str(data.sessionsText, COURSE_PAGE_LIMITS.sessionsText),
    weeklyHoursText: str(data.weeklyHoursText, COURSE_PAGE_LIMITS.weeklyHoursText),
    timelineStyle: asTimelineStyle(data.timelineStyle),
    howItWorks: str(data.howItWorks, COURSE_PAGE_LIMITS.howItWorks),
    whatYouLeaveWith: str(data.whatYouLeaveWith, COURSE_PAGE_LIMITS.whatYouLeaveWith),
    timelineIntro: str(data.timelineIntro, COURSE_PAGE_LIMITS.timelineIntro),
    invitesFromCourseId: asCourseId(data.invitesFromCourseId),
    invitationLabel: str(data.invitationLabel, COURSE_PAGE_LIMITS.invitationLabel),
    invitationBody: str(data.invitationBody, COURSE_PAGE_LIMITS.invitationBody),
    invitationButton: str(data.invitationButton, COURSE_PAGE_LIMITS.invitationButton),
    weeklyThemes: sanitizeWeeklyThemes(data.weeklyThemes),
    sampleWeekNumber: asSampleWeekNumber(data.sampleWeekNumber),
    faq: sanitizeFaq(data.faq),
    journey: sanitizeJourney(data.journey),
    coverImageUrl: coverImageUrlOrNull(data.coverImageUrl),
    coverAlt: str(data.coverAlt, COURSE_PAGE_LIMITS.coverAlt),
    visualSeed: str(data.visualSeed, COURSE_PAGE_LIMITS.visualSeed),
    themesSourceTemplateId: strOrNull(
      data.themesSourceTemplateId,
      COURSE_PAGE_LIMITS.themesSourceTemplateId,
    ),
    themesSourceLabel: strOrNull(
      data.themesSourceLabel,
      COURSE_PAGE_LIMITS.themesSourceLabel,
    ),
    updatedAt: tsToDate(data.updatedAt),
    updatedByUid: (data.updatedByUid as string | null | undefined) ?? null,
  };
}

// ---------------------------------------------------------------------------
// The theme merge behind POST /page/generate-themes
// ---------------------------------------------------------------------------

/** One week of curriculum, as either source hands it to the generator. */
export type GeneratedThemeSource = {
  weekNumber: number;
  title: string;
  summary: string;
};

export type ThemeMergeResult = {
  weeklyThemes: CoursePageTheme[];
  /** Weeks the source has, left alone because they carried an edited blurb. */
  kept: { weekNumber: number; title: string }[];
  /** Weeks the source does not have at all, kept because the author wrote them. */
  carriedForward: { weekNumber: number; title: string }[];
};

/**
 * Merge a source's weeks into the page's stored themes.
 *
 * Lives here rather than in the route because it is the whole behaviour of
 * that route and it is decidable from three plain arguments, which makes it
 * the part worth pinning with a test.
 *
 * TWO SEPARATE RULES, and it is easy to collapse them into one by accident:
 *
 *  - a week the source HAS, whose stored row already carries a blurb, is kept
 *    when `overwrite` is false. That is the documented default: an author
 *    writes for the visitor, a week summary is written for the cohort, and a
 *    regeneration must not silently swap one for the other.
 *  - a week the source DOES NOT HAVE is kept when `overwrite` is false
 *    whatever its blurb says, because the source has no opinion about it. The
 *    result is a UNION, not a replacement, and without it a regeneration from
 *    a five-week snapshot deletes the theme an author wrote for week 7.
 *
 * `overwrite: true` waives both and makes the source the whole list, which is
 * the only way to shrink it from the generator.
 */
export function mergeGeneratedThemes(args: {
  existing: CoursePageTheme[];
  weeks: GeneratedThemeSource[];
  overwrite: boolean;
}): ThemeMergeResult {
  const { existing, weeks, overwrite } = args;
  const existingByWeek = new Map(existing.map((theme) => [theme.weekNumber, theme]));

  const kept: { weekNumber: number; title: string }[] = [];
  const carriedForward: { weekNumber: number; title: string }[] = [];

  const themes: CoursePageTheme[] = weeks.map((week) => {
    const stored = existingByWeek.get(week.weekNumber);
    // "Edited" means "has a blurb". There is no record of what was generated
    // last time, and inventing one (a hash of the source summary, say) would
    // make a curriculum edit look like an author edit. A non-empty blurb is
    // the honest, checkable version of the question.
    if (!overwrite && stored && stored.blurb.trim()) {
      kept.push({ weekNumber: stored.weekNumber, title: stored.title });
      return stored;
    }
    return {
      weekNumber: week.weekNumber,
      // The title follows the blurb: keeping a hand-written title beside a
      // regenerated blurb reads as a mismatch on the page.
      title: week.title.slice(0, COURSE_PAGE_LIMITS.themeTitle),
      blurb: week.summary.trim().slice(0, COURSE_PAGE_LIMITS.themeBlurb),
    };
  });

  if (!overwrite) {
    const sourceWeeks = new Set(weeks.map((week) => week.weekNumber));
    for (const theme of existing) {
      if (sourceWeeks.has(theme.weekNumber)) continue;
      carriedForward.push({ weekNumber: theme.weekNumber, title: theme.title });
      themes.push(theme);
    }
    // Sorted before sanitising because `sanitizeWeeklyThemes` applies its cap
    // in INPUT order and only then sorts, so an unsorted union over the cap
    // would drop an arbitrary week rather than the highest ones.
    themes.sort((a, b) => a.weekNumber - b.weekNumber);
  }

  return { weeklyThemes: sanitizeWeeklyThemes(themes), kept, carriedForward };
}

/**
 * The empty page, for a course that has never been authored. Returned by the
 * fetcher and the editor so neither has to branch on "no document yet".
 */
export function emptyCoursePage(id: string): CoursePageDoc {
  return normalizeCoursePage(id, {});
}

/**
 * Does this page have enough on it to be worth rendering? The public page
 * falls back to the course's own `summaryBlocks` when it does not.
 *
 * Typed on `PublicCoursePage` so the public renderer, which only ever holds
 * that narrower object, can ask. A full `CoursePageDoc` satisfies it too.
 */
export function coursePageHasContent(page: PublicCoursePage): boolean {
  return (
    page.headline.trim().length > 0
    || page.pitchBlocks.length > 0
    || page.weeklyThemes.length > 0
    || page.whoItIsFor.trim().length > 0
  );
}
