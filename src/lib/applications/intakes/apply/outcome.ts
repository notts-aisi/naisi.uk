import { answerLinkTarget } from "@/lib/answers/answerLink";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { isValidDateKey } from "@/lib/courses/weekPlan";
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

/**
 * What a person was last sent. `withdrawn` is a place they never answered, withdrawn by a decider: it holds no place,
 * there is nothing to answer, and it is not final (the next decision can be anything, with no reversal).
 */
export type ResultOutcome = "accept" | "interview" | "suggest" | "invitation" | "waiting-list" | "not-this-time" | "decline" | "withdrawn";

export const RESULT_OUTCOMES: readonly ResultOutcome[] = ["accept", "interview", "suggest", "invitation", "waiting-list", "not-this-time", "decline", "withdrawn"];

/**
 * WHAT A PERSON WHOSE OFFER WAS WITHDRAWN READS on their own page: the first two sentences of the email that told them,
 * exactly, with the greeting left off (a page greets nobody). The days are the offer's own, said in London.
 */
export const withdrawnOfferSaid = (course: string, offeredOn: string, replyBy: string) =>
  `We offered you a place on ${course.trim() || "this course"} on ${offeredOn} and asked for an answer by ${replyBy}. We haven’t heard from you, so we have withdrawn the offer.`;

/**
 * THE SENTENCE A PERSON PUT ON THE WAITING LIST READS, in the email and on
 * their own page, exactly: written here once, so the two cannot drift. Not
 * final, and it says nothing about how many places there are or what the
 * chances are: nothing the site writes about a waiting list ever does.
 */
export const WAITING_LIST_SENTENCE = "We can’t offer you a place yet and have put you on the waiting list.";

/** The waiting list's first line, in the email and on the page. */
export const WAITING_LIST_FIRST = `Thank you for applying. ${WAITING_LIST_SENTENCE}`;
/** What follows it (after the decider's own words, when there are some), in the email and on the page. */
export const WAITING_LIST_WE_WILL_EMAIL = "If we can offer you one, we’ll email you. You don’t need to do anything.";
/** An interview with a day and a time: its first line, in the email and on the page. */
export const INTERVIEW_FIRST = "Thank you for applying. We’d like to talk to you before we decide:";

/**
 * A PLACE OFFERED BEFORE THE GROUPS ARE MADE: the sentences its email and the
 * person's own page share, written here once so the two cannot drift. The
 * days in them are the intake's own, said in London ("Wed 10 Feb").
 */
export const OFFER_WELCOME = "We’d love you to join us.";
/** "Your group’s day, time and campus will be confirmed by", before the day. */
export const OFFER_CONFIRMED_BY = "Your group’s day, time and campus will be confirmed by";
/** "Please answer by Fri 22 Jan." */
export const answerBy = (day: string) => `Please answer by ${day}.`;
/** The two choices on a place offered without a group, in the email and on the page. */
export const ACCEPT_MY_PLACE = "Accept my place";
export const DECLINE_THE_PLACE = "Decline";

/**
 * THEIR GROUP, ONCE SEND GROUPS ASKS THEM TO ACCEPT IT: the words the group
 * email that takes an answer (`src/lib/courses/sendGroups/answerEmail.ts`, its
 * push title and its first two buttons) and the person's own page share,
 * written here once. Its third choice is `DECLINE_THE_PLACE`. The first
 * button is "Accept this group": their place is accepted already.
 */
export const GROUP_READY = "Your group is ready";
export const ACCEPT_THIS_GROUP = "Accept this group";
export const DIFFERENT_GROUP = "I’d like a different group";
/**
 * THE OFFER THAT NAMES A GROUP's first button, for its email and page:
 * accepting it accepts the place and the group at once. Never the
 * group email's or the card's, which say `ACCEPT_THIS_GROUP`.
 */
export const OFFER_ACCEPT_PLACE_AND_GROUP = "Accept my place and this group";

/** How an interview is held: in a room the decider names, or remotely by a link they paste. */
export type MeetingMode = "in-person" | "remote";

export const MEETING_MODES: readonly MeetingMode[] = ["in-person", "remote"];

/** How an interview is held, as the person reads it. */
export const MEETING_HOW: Record<MeetingMode, string> = { "in-person": "In person", remote: "Remote" };

/**
 * An interview with a day and a time: when (an instant, said in London time),
 * how, and where. `place` is the decider's plain text for in person, and ""
 * for remote; `link` is an address the site's link rule opens over https for
 * remote, and "" for in person.
 */
export type ResultMeeting = { at: Date; mode: MeetingMode; place: string; link: string };

/** An interview's day and time, in London, as the site says them: "Tue 26 Jan, 3pm". The email and the person's page both say it so. */
export const meetingWhen = (at: Date) => `${londonDayLabel(at)}, ${londonClockLabel(at)}`;

export type ReplyAnswer = "coming" | "cannot" | "accepted" | "declined";

export const REPLY_ANSWERS: readonly ReplyAnswer[] = ["coming", "cannot", "accepted", "declined"];

export const OUTCOME_LIMITS = {
  /** The decider's own words to a person. */
  message: 4_000,
  /** A booking link: an address, held to the site's link rule. */
  bookingLink: 500,
  /** A person's reason for a reply. */
  replyReason: 1_000,
  /** Where an interview in person is held: the decider's plain text. */
  meetingPlace: 200,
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
  /** An interview's day, time and place or link; null for every other outcome and for an interview sent with a booking link. */
  meeting: ResultMeeting | null;
  /**
   * The day a place was sent asking to be answered by, a London civil date
   * ("2027-01-22"), copied from the intake's setting when it was sent (or the
   * later day a decider gave when they gave more time). Null for every other
   * outcome, for a place sent with no such day set, and for one sent before
   * places carried a day. Nothing lapses on it. A withdrawn place keeps the
   * day it asked for, which its sentences name.
   */
  replyBy: string | null;
  /**
   * A withdrawn place alone: the London day the place was offered on ("2027-01-17"), which its sentences name. Null
   * for every other outcome.
   */
  offeredOn: string | null;
  /**
   * The day a place promised the person their group's day, time and campus
   * by, a London civil date: the intake's day for its groups to go out as it
   * stood when the place was sent. What their own page says, whatever that day
   * becomes. Null for every other outcome, for a second place (its email names
   * no day), and for a place sent before it was kept.
   */
  groupsBy: string | null;
  /**
   * A place that NAMED A GROUP: the group as it was when the place was sent (`OfferGroup`), so their page and every
   * email about this offer say what was sent whatever the group becomes. Null for an offer that named none, for a
   * second place and for every other outcome.
   */
  group: OfferGroup | null;
};

/**
 * THE GROUP AN OFFER NAMED, as it was sent: its id, its name, when it meets each week as said
 * ("Wednesdays, 2pm to 3:30pm"), where (`campus` is the campus's own word, or "Online" for a group that meets
 * online, with no room; `room` is the room's text, or null), and the London day of its first session
 * ("2027-02-11"). Every field but the id and the day is words already said, kept as they went.
 */
export type OfferGroup = { id: string; name: string; when: string; campus: string | null; room: string | null; firstSession: string };

const shortText = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const text = plainOutcomeText(v, max).replace(/\s+/g, " ").trim();
  return text ? text : null;
};

/** The group an offer named, as stored, or null: fail closed, so a group that cannot be read is no group shown. */
export function readOfferGroup(v: unknown): OfferGroup | null {
  if (!isRecord(v) || !isId(v.id)) return null;
  const name = shortText(v.name, 200);
  const when = shortText(v.when, 120);
  const firstSession = typeof v.firstSession === "string" && isValidDateKey(v.firstSession) ? v.firstSession : null;
  if (!name || !when || !firstSession) return null;
  return { id: v.id, name, when, campus: shortText(v.campus, 80), room: shortText(v.room, 200), firstSession };
}

/** Whether a stored `result` names a group in any way, readable or not: what refuses a yes that names none. */
export function storedResultNamesGroup(v: unknown): boolean {
  return isRecord(v) && v.group !== undefined && v.group !== null;
}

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
 * An interview's day, time and place or link as stored, for SHOWING, or null.
 * Fail closed: no readable instant, a mode this build does not know, an in
 * person meeting with no place, or a remote one whose link the site's link
 * rule would not open over https, is no meeting at all. One door for the
 * decision's copy and the person's own.
 */
export function readMeeting(v: unknown): ResultMeeting | null {
  if (!isRecord(v)) return null;
  const at = tsToDate(v.at);
  const mode = typeof v.mode === "string" && (MEETING_MODES as readonly string[]).includes(v.mode) ? (v.mode as MeetingMode) : null;
  if (!at || !mode) return null;
  if (mode === "in-person") {
    const place = plainOutcomeText(v.place, OUTCOME_LIMITS.meetingPlace).trim();
    return place ? { at, mode, place, link: "" } : null;
  }
  const link = readBookingLink(v.link);
  return link ? { at, mode, place: "", link } : null;
}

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
    meeting: outcome === "interview" ? readMeeting(v.meeting) : null,
    replyBy: outcome === "accept" || outcome === "withdrawn" ? readReplyBy(v.replyBy) : null,
    groupsBy: outcome === "accept" ? readReplyBy(v.groupsBy) : null,
    offeredOn: outcome === "withdrawn" ? readReplyBy(v.offeredOn) : null,
    group: outcome === "accept" ? readOfferGroup(v.group) : null,
  };
}

/** A day to reply by (or any other civil date a result keeps) as stored: a real "YYYY-MM-DD", or null. */
export function readReplyBy(v: unknown): string | null {
  return typeof v === "string" && isValidDateKey(v) ? v : null;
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
