import { fingerprintOf } from "@/lib/courses/weekEdit/model";
import type { CoursePageFrameData } from "@/lib/courses/weekEditor/coursePageData";
import type { CourseKind } from "@/lib/firestore/courses";
import type { CoursePageDoc } from "@/lib/firestore/coursePages";

/**
 * A COURSE'S PUBLIC PAGE, AS THE EDITOR CHANGES IT: every field of the older
 * public page editor's form (`coursePages/{courseId}`) but four. The pitch
 * (`pitchBlocks`, stored as HTML), the cover picture and its description
 * (`coverImageUrl`, `coverAlt`: an upload the storage rules give to course
 * authors) and the seed of the drawn artwork (`visualSeed`, beside the cover
 * on that form) stay with the older editor, and so does the provenance of the
 * weekly themes (`themesSourceTemplateId`, `themesSourceLabel`, written only
 * by the route that generates them).
 *
 *  - `PUBLIC_PAGE_FIELDS`: the fields, in one order.
 *  - `publicPageFieldsOf`: those fields of a page as stored, rebuilt key by
 *    key, so one page is one value whatever order it was handed in.
 *  - `publicPageMark`: the mark of those fields, which the page opens on and
 *    sends back with its Save; a Save whose mark is not the stored page's is
 *    refused, since somebody changed them since (on this page or the older
 *    one).
 *  - `readSentPublicPage`: what a Save's request must be: the mark, and every
 *    one of the fields (never a patch of some: a field the page failed to
 *    send would otherwise quietly keep an old value).
 *
 * Pure: the page builds its Save with these, and the route reads it with
 * them.
 */

/** The fields of the public page the editor holds, in one order. */
export const PUBLIC_PAGE_FIELDS = [
  "headline",
  "whoItIsFor",
  "howSelectionWorks",
  "membershipExpectation",
  "formatText",
  "sessionsText",
  "weeklyHoursText",
  "timelineStyle",
  "howItWorks",
  "whatYouLeaveWith",
  "timelineIntro",
  "invitesFromCourseId",
  "invitationLabel",
  "invitationBody",
  "invitationButton",
  "weeklyThemes",
  "sampleWeekNumber",
  "faq",
  "journey",
] as const satisfies readonly (keyof CoursePageDoc)[];

export type PublicPageField = (typeof PUBLIC_PAGE_FIELDS)[number];

/** Those fields of a page. */
export type PublicPageFields = Pick<CoursePageDoc, PublicPageField>;

/** The most a Save's request can be, in characters: well over every field at its limit, written out as JSON. */
export const MAX_PUBLIC_PAGE_SAVE_CHARS = 400_000;

/** The fields of a page as stored, rebuilt key by key in one order. */
export function publicPageFieldsOf(page: PublicPageFields): PublicPageFields {
  return {
    headline: page.headline,
    whoItIsFor: page.whoItIsFor,
    howSelectionWorks: page.howSelectionWorks,
    membershipExpectation: page.membershipExpectation,
    formatText: page.formatText,
    sessionsText: page.sessionsText,
    weeklyHoursText: page.weeklyHoursText,
    timelineStyle: page.timelineStyle,
    howItWorks: page.howItWorks,
    whatYouLeaveWith: page.whatYouLeaveWith,
    timelineIntro: page.timelineIntro,
    invitesFromCourseId: page.invitesFromCourseId,
    invitationLabel: page.invitationLabel,
    invitationBody: page.invitationBody,
    invitationButton: page.invitationButton,
    weeklyThemes: page.weeklyThemes.map(({ weekNumber, title, blurb }) => ({ weekNumber, title, blurb })),
    sampleWeekNumber: page.sampleWeekNumber,
    faq: page.faq.map(({ q, a }) => ({ q, a })),
    // A step's date is ABSENT when it has none, never null, as the store keeps it.
    journey: page.journey.map(({ label, detail, dateKey }) => (dateKey === undefined ? { label, detail } : { label, detail, dateKey })),
  };
}

/** The mark of the fields as stored. */
export function publicPageMark(page: PublicPageFields): string {
  return fingerprintOf(publicPageFieldsOf(page));
}

/** A Save's request, read: the mark it was opened on, and each of the fields as sent, nothing else. */
export type SentPublicPage = { mark: string; body: Record<PublicPageField, unknown> };

/**
 * A Save's request as the route reads it, or false when it is not one: an
 * object with the mark and every one of the fields. What each field holds is
 * the shared check's (`readCoursePageSave`); anything else sent is left out.
 */
export function readSentPublicPage(raw: unknown): SentPublicPage | false {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const sent = raw as Record<string, unknown>;
  if (typeof sent.mark !== "string" || !sent.mark) return false;
  const body = {} as Record<PublicPageField, unknown>;
  for (const field of PUBLIC_PAGE_FIELDS) {
    if (!(field in sent)) return false;
    body[field] = sent[field];
  }
  return { mark: sent.mark, body };
}

/** A published course the page may say it invites from: its id, its name and its kind, as the hints under the invitation's fields word them. */
export type InviteFromChoice = { id: string; title: string; kind: CourseKind | null };

/**
 * WHAT THE PUBLIC PAGE IN THE EDITOR IS DRAWN FROM, handed by its server page
 * to the page in the browser: the frame's course, term and way back; the
 * course's id (its Save's address) and name (for the invitation's hints);
 * for an admin, the address of the older public page editor, where the pitch
 * and the cover picture are changed (null for anybody else); the published
 * courses other than this one, for "Invites from"; and the fields as stored
 * with their mark. Nothing about any person but the reader's own right to
 * open it.
 */
export type PublicPageEditorData = CoursePageFrameData & {
  courseId: string;
  courseTitle: string;
  olderHref: string | null;
  inviteFrom: InviteFromChoice[];
  stored: PublicPageFields & { mark: string };
};
