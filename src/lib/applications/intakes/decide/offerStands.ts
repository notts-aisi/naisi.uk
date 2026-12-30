import type { GroupCampus } from "@/lib/courses/campus";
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
 * THE GROUP: not told yet, with the day it is promised by when a place was
 * sent before the groups were made; told by Send groups' email that takes an
 * answer and not answered yet ("Emailed, no answer"); or told with no answer
 * asked (a place given by hand, an invitation, a facilitator in their own
 * group), or answered yes ("Accepted"). Each names the group they are in now.
 * `GroupStands` is a union on `state`: having asked for a different group,
 * while that ask is open, is "Asked to move", over the group they asked
 * from (`GroupFacts.told.asking`).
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

/** The group somebody was told, as the Group pill's line names it: the group they are in now. */
export type ToldGroup = { name: string; weekday: number; startTimeLocal: string; campus: GroupCampus | null };

export type GroupStands =
  /**
   * Nobody has told them a group yet. `promisedBy` is the day ("YYYY-MM-DD") their own place promised it by, the day
   * its email named, while that place is held or waiting; null otherwise, and for a place that named no day.
   */
  | { state: "not-told"; tone: "grey"; promisedBy: string | null }
  /** Told their group by the email that asks them to accept it, and no answer yet. */
  | { state: "emailed"; tone: "amber"; group: ToldGroup }
  /** Offered a place that names a group, and no answer yet: the group as the offer's send named it. */
  | { state: "emailed"; tone: "amber"; offered: OfferedGroupSaid }
  /** Told their group with no answer asked of them, or asked and accepted it. */
  | { state: "accepted"; tone: "green"; group: ToldGroup }
  /** Asked to accept their group, and asked for a different one instead: the ask is open. `group` is the one they are in. */
  | { state: "asking"; tone: "amber"; group: ToldGroup };

/** The Group pill's words, and the line under it for a place sent before the groups were made. */
export const GROUP_PILL: Record<GroupStands["state"], string> = {
  "not-told": "Not emailed",
  emailed: "Emailed, no answer",
  accepted: "Accepted",
  asking: "Asked to move",
};
/** "Timings by {day}", under the Group pill. */
export const timingsBy = (day: string) => `Timings by ${day}`;

/** The group an unanswered offer names, as its send kept it: its name, when it meets as said, and its campus as said. */
export type OfferedGroupSaid = { name: string; when: string; campus: string | null };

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
  /**
   * Their seat on the intake's course, while it is active, in a group and told: the group it is in now, and whether
   * they were asked to accept it and have not (`groupAnswerAsked`). Null otherwise. Absent reads as null.
   */
  told?: { asked: boolean; group: ToldGroup; asking?: boolean } | null;
  /**
   * The group their place's offer named, from its send (`result.group`), while that offer waits for their answer: there
   * is no seat until their yes. Absent reads as null.
   */
  offered?: OfferedGroupSaid | null;
};

/**
 * Where a person's group stands. While they hold their place and their seat is told: "Emailed, no answer" while they
 * were asked to accept their group and have not, else "Accepted", naming the group they are in now. An offer that named
 * a group and waits for their answer: "Emailed, no answer", naming the group the offer named. Otherwise not told, with
 * the day their place promised, while that place is emailed or accepted.
 */
export function groupStandsOf(facts: GroupFacts): GroupStands {
  const told = facts.told ?? null;
  if (told && facts.place.state === "accepted") {
    // An ask for a different group, while it is open, says so over the group they asked from.
    if (told.asked && told.asking === true) return { state: "asking", tone: "amber", group: told.group };
    return told.asked ? { state: "emailed", tone: "amber", group: told.group } : { state: "accepted", tone: "green", group: told.group };
  }
  // An offer that names a group, not answered yet: "Emailed, no answer" over the group the offer named.
  if (facts.offered && facts.place.state === "emailed") return { state: "emailed", tone: "amber", offered: facts.offered };
  const waitingOrHeld = facts.place.state === "emailed" || facts.place.state === "accepted";
  return { state: "not-told", tone: "grey", promisedBy: waitingOrHeld ? facts.promisedBy : null };
}
