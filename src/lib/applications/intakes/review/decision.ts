import "server-only";
import { isId } from "../../keys";
import { readMeeting, readOfferGroup, readReplyBy, type OfferGroup, type ResultMeeting } from "../apply/outcome";
import { parseIntakeApplicationId } from "../collections";

/**
 * A DECISION ON ONE APPLICATION, as this package READS it. It is written by
 * the package that decides, so here there is a type and a fail-closed reader
 * and nothing that writes.
 *
 * STAFF ONLY. A decision is what the committee has thought about somebody
 * before they are told, so this module is server-only and nothing an
 * applicant's request loads may reach it
 * (`tests/applications-boundary.test.mjs`).
 *
 * ## Fail closed, in both directions
 *
 *  - {@link IntakeDecisionDoc.wasSent} says the document reads as SENT in any
 *    way it can say so: a `sentAt`, a `sentByUid`, anything in `sent`, a
 *    document that is there and is not an object. It is what refuses a
 *    change to a review. A document that cannot be read counts as sent.
 *  - What a screen SHOWS of a decision is only what was read cleanly: an
 *    `outcome` this build does not know is nothing, so no outcome is shown
 *    for a document nobody can read.
 */

/**
 * What a decision says. `withdrawn` is never chosen by a decider: it is what an offer withdrawn before the person
 * answered leaves, on the decision and on its send, as the waiting list leaves its own.
 */
export type DecisionOutcome = "accept" | "interview" | "suggest" | "waiting-list" | "not-this-time" | "decline" | "withdrawn";

export const DECISION_OUTCOMES: readonly DecisionOutcome[] = ["accept", "interview", "suggest", "waiting-list", "not-this-time", "decline", "withdrawn"];

export const DECISION_LIMITS = {
  holdReason: 200,
  message: 4_000,
  bookingLink: 500,
  interviewNotes: 4_000,
  maxSent: 12,
  maxReversals: 12,
  reversalReason: 500,
  /** The team's reason for withdrawing an offer. */
  withdrawalReason: 500,
} as const;

export type DecisionHold = { reason: string; lookAgainOn: string | null };

export type SuggestedIntake = { termId: string; intakeId: string };

export type DecisionInterview = { invitedAt: Date | null; metAt: Date | null; notes: string };

/**
 * The day, time and place or link of the last interview sent with one, and
 * who sent it. Null for an interview sent with a booking link, and for every
 * decision that sent none. Read through the same door as the person's own
 * copy (`readMeeting`), so the two say the same.
 */
export type DecisionMeeting = ResultMeeting & { byUid: string };

/**
 * One send of the decision to the applicant: when, by whom, and what it was. An interview's send also keeps its day,
 * time and place or link (`meeting`), and `moved` when it changed the time of an interview still open, so the history
 * says every time a person was given and who gave it. A place's send keeps the day it asked to be answered by
 * (`replyBy`, a civil date), or null when it asked for none, and the two days its email named as they stood when it
 * went (`groupsBy`, the day the group was promised by; `week1`, when week 1 starts, null when none was set), so it
 * can be sent again with the days the person was told. A second place names none of the three: its email is the
 * admin's own message. Every place's send also keeps its email's subject and plain-text part as it went (`copy`), so
 * "Read the email" shows that email and not today's words; a place sent before the site kept a copy has none. A
 * withdrawal (`outcome: "withdrawn"`) keeps the day the place asked to be answered by, its email's copy, and
 * `withdrawal`: the team's reason (staff only, never sent) and the message as it was sent. Every other send carries
 * none of these.
 */
export type DecisionSend = {
  at: Date | null;
  byUid: string;
  outcome: DecisionOutcome | null;
  meeting: ResultMeeting | null;
  moved: boolean;
  replyBy: string | null;
  groupsBy: string | null;
  week1: string | null;
  copy: { subject: string; text: string } | null;
  withdrawal: { reason: string; message: string } | null;
  /** A place sent as a second place in the term (an admin's, with their own message, naming no day). */
  second: boolean;
  /** A place that named a group: the group as that send named it (`OfferGroup`), kept so it is sent again as it went. Null otherwise. */
  group: OfferGroup | null;
};

/**
 * One reversal of a sent decision: when, by whom, and why, and the message to
 * the person the admin wrote (staff only; "" for a decline, which sends
 * nothing, and for a reversal made before the message was kept). It is kept so
 * a reversal email that did not go can be sent again.
 */
export type DecisionReversal = { at: Date | null; byUid: string; reason: string; message: string };

export type IntakeDecisionDoc = {
  id: string;
  termId: string;
  intakeId: string;
  uid: string;
  outcome: DecisionOutcome | null;
  hold: DecisionHold | null;
  message: string;
  bookingLink: string;
  suggestedIntake: SuggestedIntake | null;
  /**
   * The group a place is offered in, chosen with the decision (one of the intake's run's groups, by id), or null for a
   * place that names none and for every other outcome. Copied onto the send that sends it (`DecisionSend.group`).
   */
  groupId: string | null;
  decidedByUid: string | null;
  decidedAt: Date | null;
  sentByUid: string | null;
  sentAt: Date | null;
  interview: DecisionInterview;
  meeting: DecisionMeeting | null;
  sent: DecisionSend[];
  reversals: DecisionReversal[];
  /**
   * The document reads as sent in ANY way it can say so, or cannot be read at
   * all. Never stored. What refuses a change to a review.
   */
  wasSent: boolean;
  /** The document is there and could not be read as a decision. Never stored. */
  unreadable: boolean;
};

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const asRecord = (v: unknown): Raw => (isRecord(v) ? v : {});
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const uidOrNull = (v: unknown): string | null => (isId(v) ? v : null);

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

const readOutcome = (v: unknown): DecisionOutcome | null =>
  typeof v === "string" && (DECISION_OUTCOMES as readonly string[]).includes(v) ? (v as DecisionOutcome) : null;

function readHold(v: unknown): DecisionHold | null {
  if (!isRecord(v)) return null;
  const lookAgain = typeof v.lookAgainOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.lookAgainOn) ? v.lookAgainOn : null;
  return { reason: str(v.reason, DECISION_LIMITS.holdReason), lookAgainOn: lookAgain };
}

function readSuggested(v: unknown): SuggestedIntake | null {
  if (!isRecord(v) || !isId(v.termId) || !isId(v.intakeId)) return null;
  return { termId: v.termId, intakeId: v.intakeId };
}

function readDecisionMeeting(v: unknown): DecisionMeeting | null {
  const meeting = readMeeting(v);
  return meeting ? { ...meeting, byUid: isRecord(v) && isId(v.byUid) ? v.byUid : "" } : null;
}

function readSends(v: unknown): DecisionSend[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, DECISION_LIMITS.maxSent).map((entry) => {
    const raw = asRecord(entry);
    const outcome = readOutcome(raw.outcome);
    const kept = outcome === "accept" || outcome === "withdrawn";
    return {
      at: tsToDate(raw.at),
      byUid: isId(raw.byUid) ? raw.byUid : "",
      outcome,
      meeting: readMeeting(raw.meeting),
      moved: raw.moved === true,
      replyBy: kept ? readReplyBy(raw.replyBy) : null,
      groupsBy: outcome === "accept" ? readReplyBy(raw.groupsBy) : null,
      week1: outcome === "accept" ? readReplyBy(raw.week1) : null,
      copy: kept && typeof raw.subject === "string" && typeof raw.text === "string" ? { subject: raw.subject, text: raw.text } : null,
      withdrawal:
        outcome === "withdrawn"
          ? { reason: str(raw.reason, DECISION_LIMITS.withdrawalReason), message: str(raw.message, DECISION_LIMITS.message) }
          : null,
      second: raw.second === true,
      group: outcome === "accept" ? readOfferGroup(raw.group) : null,
    };
  });
}

function readReversals(v: unknown): DecisionReversal[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, DECISION_LIMITS.maxReversals).map((entry) => {
    const raw = asRecord(entry);
    return { at: tsToDate(raw.at), byUid: isId(raw.byUid) ? raw.byUid : "", reason: str(raw.reason, DECISION_LIMITS.reversalReason), message: str(raw.message, DECISION_LIMITS.message) };
  });
}

/**
 * `intakeDecisions/{id}` as stored, or null when the id is not an
 * application's. Called only for a document that exists: no document is no
 * decision at all, and a caller holds null for it.
 */
export function normaliseIntakeDecision(id: string, data: unknown): IntakeDecisionDoc | null {
  const key = parseIntakeApplicationId(id);
  if (!key) return null;
  const readable = isRecord(data);
  const raw = asRecord(data);
  const sentList = Array.isArray(raw.sent) ? raw.sent : [];
  // A sentAt of any kind (even one that cannot be read as a time), a sender,
  // anything in `sent`, or a `sent` that is not a list, reads as sent.
  const saysSent =
    (raw.sentAt !== undefined && raw.sentAt !== null) ||
    (raw.sentByUid !== undefined && raw.sentByUid !== null && raw.sentByUid !== "") ||
    sentList.length > 0 ||
    (raw.sent !== undefined && raw.sent !== null && !Array.isArray(raw.sent));
  const outcomeStored = raw.outcome !== undefined && raw.outcome !== null;
  const outcome = readOutcome(raw.outcome);
  const interview = asRecord(raw.interview);
  return {
    id,
    termId: key.termId,
    intakeId: key.intakeId,
    uid: key.uid,
    outcome,
    hold: readHold(raw.hold),
    message: str(raw.message, DECISION_LIMITS.message),
    bookingLink: str(raw.bookingLink, DECISION_LIMITS.bookingLink),
    suggestedIntake: readSuggested(raw.suggestedIntake),
    groupId: outcome === "accept" && isId(raw.groupId) ? raw.groupId : null,
    decidedByUid: uidOrNull(raw.decidedByUid),
    decidedAt: tsToDate(raw.decidedAt),
    sentByUid: uidOrNull(raw.sentByUid),
    sentAt: raw.sentAt === undefined || raw.sentAt === null ? null : tsToDate(raw.sentAt),
    interview: {
      invitedAt: tsToDate(interview.invitedAt),
      metAt: tsToDate(interview.metAt),
      notes: str(interview.notes, DECISION_LIMITS.interviewNotes),
    },
    meeting: readDecisionMeeting(raw.meeting),
    sent: readSends(raw.sent),
    reversals: readReversals(raw.reversals),
    wasSent: !readable || saysSent,
    unreadable: !readable || (outcomeStored && outcome === null),
  };
}
