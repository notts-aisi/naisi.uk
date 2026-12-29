import type { IntakeApplicationDoc } from "../apply/model";
import type { IntakeDecisionDoc } from "../review/decision";
import { interviewIsOpen, lastSentOutcome, pendingOutcome, waitingListIsOpen } from "./state";

/**
 * WHERE ONE PERSON STANDS, FOUR WAYS: the answers the Offers view draws as its
 * four pills, in their one order, Course review, Decision, Place and Group,
 * each worked out from what is stored and never stored itself. Pure, so the
 * view, a test and any other reader ask the same four functions.
 *
 * A pill's tone: grey until it applies, amber while it waits on somebody,
 * green when done, red when it ended. Colour is never its only signal: each
 * answer carries its state, and the words for each state are here too.
 *
 * Each answer is a union on `state`, with a table of its words beside it, so
 * a later state (a withdrawn offer, a place given by hand, the group's
 * answers) is one more member and one more word, and no caller changes.
 *
 * THE GROUP CAN ONLY BE NOT TOLD YET for now, because no offer names a group:
 * with the day it is promised by when a place was sent before the groups were
 * made. `GroupStands` is a union on `state`, so being told and waiting, having
 * accepted it, and having asked to move are each one more member, with the
 * facts they need added to `GroupFacts`, and no caller changes.
 */

export type PillTone = "grey" | "amber" | "green" | "red";

// ---------------------------------------------------------------------------
// Course review
// ---------------------------------------------------------------------------

export type CourseReviewStands =
  /** No review of the application has been submitted yet. */
  | { state: "not-read"; tone: "grey" }
  /** At least one review of it has been submitted. */
  | { state: "read"; tone: "green" };

/** The Course review pill's words. */
export const COURSE_REVIEW_PILL: Record<CourseReviewStands["state"], string> = {
  "not-read": "Not read",
  read: "Read",
};

/** Whether the application has been read: at least one of its reviews is submitted. A review saved for later is not a read. */
export function courseReviewStandsOf(reviews: readonly { submittedAt: Date | null }[]): CourseReviewStands {
  return reviews.some((review) => review.submittedAt !== null) ? { state: "read", tone: "green" } : { state: "not-read", tone: "grey" };
}

// ---------------------------------------------------------------------------
// Decision
// ---------------------------------------------------------------------------

/**
 * What a decider decided about the person, sent or waiting in Ready to send (`sent` says which). An outcome chosen
 * and waiting is drawn as itself: a place decided and not yet sent is "Accepted", its Place still "Not emailed".
 */
export type DecisionStands =
  /** Nothing decided, on hold (never emailed, a decider's parking spot), or a record that cannot be read. */
  | { state: "none"; tone: "grey" }
  /** The waiting list, decided and waiting to be sent, or sent and still open. */
  | { state: "waiting-list"; tone: "amber"; sent: boolean }
  /**
   * Invited to interview, from the invitation until something else is decided: with the interview's own moment, or
   * null for one sent with a booking link (it has no day) and for a Let’s talk decided and not yet sent.
   */
  | { state: "interview"; tone: "amber"; sent: boolean; at: Date | null }
  /** A place. */
  | { state: "accepted"; tone: "green"; sent: boolean }
  /** Not this time, another course suggested, or declined (spam or not eligible, which emails nobody). */
  | { state: "turned-down"; tone: "red"; sent: boolean; emailed: boolean };

/** A place given by hand (`via: "hand"`) was decided by whoever gave it: "Accepted", given. */
export const GIVEN_BY_HAND: DecisionStands = { state: "accepted", tone: "green", sent: true };

/** The Decision pill's words. */
export const DECISION_PILL: Record<DecisionStands["state"], string> = {
  none: "None yet",
  "waiting-list": "Waiting list",
  interview: "Interview",
  accepted: "Accepted",
  "turned-down": "Turned down",
};

/** An outcome as the Decision pill draws it, or null for one it does not know. */
function decisionOf(outcome: string | null, sent: boolean, at: Date | null): DecisionStands | null {
  switch (outcome) {
    case "accept":
      return { state: "accepted", tone: "green", sent };
    case "waiting-list":
      return { state: "waiting-list", tone: "amber", sent };
    case "interview":
      return { state: "interview", tone: "amber", sent, at };
    case "not-this-time":
    case "suggest":
      return { state: "turned-down", tone: "red", sent, emailed: true };
    case "decline":
      return { state: "turned-down", tone: "red", sent, emailed: false };
    // A place withdrawn before they answered was still decided a place: the Place pill says it ended.
    case "withdrawn":
      return { state: "accepted", tone: "green", sent };
    default:
      return null;
  }
}

const NONE: DecisionStands = { state: "none", tone: "grey" };

/**
 * Where the decision stands, from the decision's record alone (null: nothing decided). An outcome chosen and
 * waiting to be sent comes first, so after an interview the outcome decided is drawn, not the interview. Then what
 * was last sent: an interview still open is "Interview" with its day (`interviewIsOpen`), the waiting list still
 * open is "Waiting list" (`waitingListIsOpen`). On hold is nothing decided; a record that cannot be read is
 * nothing decided, with no line.
 */
export function decisionStandsOf(decision: IntakeDecisionDoc | null): DecisionStands {
  if (!decision || decision.unreadable) return NONE;
  const pending = pendingOutcome(decision);
  if (pending !== null) return decisionOf(pending, false, null) ?? NONE;
  if (!decision.wasSent) return NONE;
  if (interviewIsOpen(decision)) return { state: "interview", tone: "amber", sent: true, at: decision.meeting?.at ?? null };
  if (waitingListIsOpen(decision)) return { state: "waiting-list", tone: "amber", sent: true };
  // A record that says it was sent with nothing in its list of sends (an older shape) reads its chosen outcome.
  const last = decision.sent.length > 0 ? lastSentOutcome(decision) : decision.outcome;
  return decisionOf(last, true, null) ?? NONE;
}

// ---------------------------------------------------------------------------
// Place
// ---------------------------------------------------------------------------

export type PlaceStands =
  /** No place has been sent: nothing decided, decided and waiting in Ready to send, another outcome, or reversed. */
  | { state: "not-emailed"; tone: "grey" }
  /** A place (or an invitation) was sent and they have not answered. Past the day to reply by it is still this: nothing lapses. */
  | { state: "emailed"; tone: "amber"; sentAt: Date | null; replyBy: string | null; pastReplyBy: boolean }
  /** They accepted the place ("Accept my place", or an invitation taken up). */
  | { state: "accepted"; tone: "green"; on: Date | null }
  /** They gave it back ("Decline", "I can't make it", or "No thanks" to an invitation). */
  | { state: "declined"; tone: "red"; on: Date | null }
  /**
   * Staff ended the place they held (`placeEnded`): recorded as having left at their request ("They've left"), or
   * taken off by the team's choice. When, and the account of whoever recorded it, as their application keeps them.
   */
  | { state: "left" | "taken-off"; tone: "red"; on: Date | null; byUid: string | null }
  /**
   * A decider withdrew it before they answered: `on` is when. Who did is on the decision, never on the person's own
   * record, so the Offers view adds the name. It holds no place.
   */
  | { state: "withdrawn"; tone: "red"; on: Date | null };

/** The Place pill's words, as the Offers view draws each state: an ended place in the People list's own words. */
export const PLACE_PILL: Record<PlaceStands["state"], string> = {
  "not-emailed": "Not emailed",
  emailed: "Emailed, no answer",
  accepted: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrawn",
  left: "Left",
  "taken-off": "Taken off",
};

/**
 * Where a person's place stands, from their own application: what was sent
 * (`result`), what they answered (`reply`), and whether staff ended it
 * (`placeEnded`, which comes before any answer: an ended place is never
 * "Accepted"). It agrees with `holdsAPlace`: a reply that cannot be read is
 * no reply, so the place is still waiting. `todayKey` is London's day,
 * "YYYY-MM-DD", for whether the day to reply by has gone.
 *
 * A place withdrawn before they answered is "Withdrawn", by its own result.
 * A withdrawn result and an ended place are never on one application: a
 * place is ended only while the application holds it, which a withdrawn
 * result does not, and an ended place awaits no answer, so it is never
 * withdrawn.
 */
export function placeStandsOf(
  app: Pick<IntakeApplicationDoc, "result" | "reply"> & { placeEnded?: IntakeApplicationDoc["placeEnded"]; via?: IntakeApplicationDoc["via"] },
  todayKey: string,
): PlaceStands {
  const result = app.result;
  // Withdrawn before they answered: the moment it was withdrawn is the result's own.
  if (result && result.outcome === "withdrawn") return { state: "withdrawn", tone: "red", on: result.sentAt };
  if (!result || (result.outcome !== "accept" && result.outcome !== "invitation")) return { state: "not-emailed", tone: "grey" };
  const ended = app.placeEnded ?? null;
  if (ended) return { state: ended.how, tone: "red", on: ended.at, byUid: ended.byUid };
  const answer = app.reply?.answer ?? null;
  const on = app.reply?.at ?? null;
  if (answer === "coming" || answer === "accepted") return { state: "accepted", tone: "green", on };
  if (answer === "cannot" || answer === "declined") return { state: "declined", tone: "red", on };
  // A place given by hand asks for no answer: it is accepted from the moment it was given.
  if (app.via === "hand") return { state: "accepted", tone: "green", on: result.sentAt };
  const replyBy = result.outcome === "accept" ? result.replyBy : null;
  return { state: "emailed", tone: "amber", sentAt: result.sentAt, replyBy, pastReplyBy: replyBy !== null && replyBy < todayKey };
}

// ---------------------------------------------------------------------------
// Group
// ---------------------------------------------------------------------------

export type GroupStands =
  /**
   * Nobody has told them a group yet. `promisedBy` is the day ("YYYY-MM-DD") their own place promised it by, the day
   * its email named, while that place is held or waiting; null otherwise, and for a place that named no day.
   */
  { state: "not-told"; tone: "grey"; promisedBy: string | null };

/** The Group pill's words, and the line under it for a place sent before the groups were made. */
export const GROUP_PILL: Record<GroupStands["state"], string> = {
  "not-told": "Not emailed",
};
/** "Timings by {day}", under the Group pill. */
export const timingsBy = (day: string) => `Timings by ${day}`;

/** What the Group pill is worked out from. More facts join this as the ways a group can stand do. */
export type GroupFacts = {
  /** Where their place stands (`placeStandsOf`). */
  place: PlaceStands;
  /**
   * The day their own place promised them their group by, as it was kept on their result when it was sent
   * (`result.groupsBy`): what their email and their own page say, whatever the intake's day becomes. Null for a place
   * that named no day (a second place), and for one sent before that day was kept.
   */
  promisedBy: string | null;
};

/** Where a person's group stands: the day their place promised, while that place is emailed or accepted. */
export function groupStandsOf(facts: GroupFacts): GroupStands {
  const waitingOrHeld = facts.place.state === "emailed" || facts.place.state === "accepted";
  return { state: "not-told", tone: "grey", promisedBy: waitingOrHeld ? facts.promisedBy : null };
}
