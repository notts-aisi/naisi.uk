import { answerLinkTarget } from "@/lib/answers/answerLink";
import { isId } from "../../keys";
import { isIdPart } from "../collections";

/**
 * WHAT A PERSON IS SENT, AND WHAT THEY SAY BACK: the two things on a person's
 * own application record that only the deciding package and the applicant
 * write.
 *
 *  - `result`: what a decider SENT this person. Written ONLY by a send in the
 *    deciding package, in the same transaction as the decision's own stamp.
 *    `null` until then.
 *  - `reply`: what the person answered. Written ONLY by the applicant's own
 *    routes. Declared here and never written by the deciding package.
 *
 * APPLICANT-SAFE. An applicant's page and route read this file, so it imports
 * nothing a staff-only module owns, and it holds nothing a decider thought
 * about somebody before telling them: a `result` is what was already said.
 * `tests/applications-boundary.test.mjs` lets an applicant's request reach it.
 *
 * ## Fail closed, in both directions
 *
 *  - A `result` that cannot be read shows a person NOTHING of an outcome
 *    ({@link readResult} answers null), and still counts as sent for refusing
 *    a change ({@link storedResultSaysSent}).
 *  - A `reply` that cannot be read is no reply for showing, and counts as an
 *    answer given for refusing another ({@link storedReplySaysAnswered}).
 *
 * Pure.
 */

export type ResultOutcome = "accept" | "interview" | "suggest" | "invitation" | "not-this-time" | "decline";

export const RESULT_OUTCOMES: readonly ResultOutcome[] = ["accept", "interview", "suggest", "invitation", "not-this-time", "decline"];

export type ReplyAnswer = "coming" | "cannot" | "accepted" | "declined";

export const REPLY_ANSWERS: readonly ReplyAnswer[] = ["coming", "cannot", "accepted", "declined"];

export const OUTCOME_LIMITS = {
  /** The decider's own words to a person. */
  message: 4_000,
  /** A booking link: an address, held to the site's link rule. */
  bookingLink: 500,
  /** A person's reason for a reply. */
  replyReason: 1_000,
} as const;

export type SuggestedIntakeRef = { termId: string; intakeId: string };

/** What a send wrote on a person's application. */
export type ApplicationResult = {
  outcome: ResultOutcome;
  sentAt: Date | null;
  /** The decider's own words for this person, plain text. Empty when the outcome has none. */
  message: string;
  /** A link the site can open, or null. */
  bookingLink: string | null;
  suggestedIntake: SuggestedIntakeRef | null;
};

/** What the person answered. */
export type ApplicationReply = {
  answer: ReplyAnswer;
  at: Date | null;
  reason: string;
};

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const obj = v as { toDate?: () => Date };
  if (typeof obj?.toDate === "function") {
    const at = obj.toDate();
    return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
  }
  return null;
}

/** Plain text only: control characters other than a line break or tab are dropped, and it is cut at `max`. */
export function plainOutcomeText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, max);
}

/**
 * Where a booking link goes, or null: the site's link rule must open it AND it must be `https://`. One door for
 * everything that draws a booking button (the applicant's card, the email, the decider's save), so a stored address
 * that is not https is never drawn or sent, whatever was stored.
 */
export function bookingLinkTarget(v: unknown): { href: string; host: string } | null {
  if (typeof v !== "string") return null;
  const text = v.trim();
  if (!/^https:\/\//i.test(text)) return null;
  return answerLinkTarget(text);
}

/** The button's words: it names the site it goes to, so the reader sees where before pressing. */
export const bookATimeOn = (host: string) => `Book a time on ${host}`;

/** A booking link as stored: only one the site's link rule would open over https, or null. */
export function readBookingLink(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const text = v.trim();
  if (!text || text.length > OUTCOME_LIMITS.bookingLink) return null;
  return bookingLinkTarget(text) ? text : null;
}

function readSuggestion(v: unknown): SuggestedIntakeRef | null {
  if (!isRecord(v)) return null;
  const { termId, intakeId } = v;
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  return { termId, intakeId };
}

const outcomeOf = (v: unknown): ResultOutcome | null =>
  typeof v === "string" && (RESULT_OUTCOMES as readonly string[]).includes(v) ? (v as ResultOutcome) : null;

/**
 * A stored `result` for SHOWING. Null for no result and for one that cannot
 * be read: an outcome this build does not know, or a value that is not an
 * object. Never throws.
 */
export function readResult(v: unknown): ApplicationResult | null {
  if (!isRecord(v)) return null;
  const outcome = outcomeOf(v.outcome);
  if (outcome === null) return null;
  return {
    outcome,
    sentAt: tsToDate(v.sentAt),
    message: plainOutcomeText(v.message, OUTCOME_LIMITS.message),
    bookingLink: readBookingLink(v.bookingLink),
    suggestedIntake: outcome === "suggest" ? readSuggestion(v.suggestedIntake) : null,
  };
}

/**
 * True when the stored value says an outcome was sent in ANY way, readable or
 * not: anything that is neither absent nor null. What refuses a change to a
 * decision and a second send.
 */
export function storedResultSaysSent(v: unknown): boolean {
  return v !== undefined && v !== null;
}

const answerOf = (v: unknown): ReplyAnswer | null =>
  typeof v === "string" && (REPLY_ANSWERS as readonly string[]).includes(v) ? (v as ReplyAnswer) : null;

/** A stored `reply` for SHOWING. Null for no reply and for one that cannot be read. */
export function readReply(v: unknown): ApplicationReply | null {
  if (!isRecord(v)) return null;
  const answer = answerOf(v.answer);
  if (answer === null) return null;
  return { answer, at: tsToDate(v.at), reason: plainOutcomeText(v.reason, OUTCOME_LIMITS.replyReason) };
}

/** True when the stored value says an answer was given in ANY way, readable or not. */
export function storedReplySaysAnswered(v: unknown): boolean {
  return v !== undefined && v !== null;
}
