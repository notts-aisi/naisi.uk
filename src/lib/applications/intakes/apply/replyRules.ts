import type { IntakeApplicationDoc } from "./model";
import { plainOutcomeText, OUTCOME_LIMITS, REPLY_ANSWERS, type ReplyAnswer, type ResultOutcome } from "./outcome";

/**
 * WHAT A PERSON MAY ANSWER TO WHAT THEY WERE SENT, and when the answer
 * stands. Pure: the route parses a request with it, and the writer asks it of
 * what its transaction read.
 *
 * ## What fits what
 *
 *  - A PLACE (`accept`): "coming" or "cannot".
 *  - AN INVITATION (`invitation`): "accepted" or "declined".
 *  - Everything else (a meeting, another course, the waiting list, not this
 *    time, closed, a place withdrawn) has nothing to answer.
 *
 * ## What is final
 *
 * "coming" can be changed, once, to "cannot". "cannot", "accepted" and
 * "declined" are final. Saying "coming" again is a quiet no-op, so a
 * double-tapped button is not an error. A stored reply that cannot be read
 * counts as an answer given, so it is never written over.
 */

export const REPLIES_THAT_FIT: Readonly<Record<ResultOutcome, readonly ReplyAnswer[]>> = {
  accept: ["coming", "cannot"],
  interview: [],
  suggest: [],
  invitation: ["accepted", "declined"],
  "waiting-list": [],
  "not-this-time": [],
  decline: [],
  // A place withdrawn before they answered: nothing is left to answer on the page. They can reply to the email.
  withdrawn: [],
};

/** The answers that give something back or take something: they write the place. */
export const FINAL_REPLIES: readonly ReplyAnswer[] = ["cannot", "accepted", "declined"];

export const NOTHING_SENT_YET = "There is nothing to answer yet.";
export const DOES_NOT_FIT = "That isn’t something you can answer for this application.";
export const ALREADY_ANSWERED = "You have already answered this, and it can’t be changed.";
export const NOT_AN_ANSWER = "Choose one of the answers on the page.";
export const REASON_TOO_LONG = "Keep the reason to 1,000 characters or fewer.";
export const SOCIETY_ADDRESS = "ai-safety@uonsu.com";
const email = `email ${SOCIETY_ADDRESS}`;

/** Why an invitation cannot be taken up on the run an intake names. */
export type NoPlaceWhy = "not-ready" | "ended" | "open-enrolment";

/**
 * The one sentence for each, true of it: "try again" is said only of what can
 * change (a run not set up or still a draft), never of a run that is over.
 */
export function noPlaceSentence(why: NoPlaceWhy, course: string): string {
  const name = course.trim() || "This course";
  switch (why) {
    case "not-ready":
      return `${name} isn’t ready for people to join yet. Try again in a few days, or ${email}.`;
    case "ended":
      return `${name} isn’t running any more, so this invitation can’t be taken up.`;
    case "open-enrolment":
      return `${name} takes sign-ups from its own page, so there is nothing to accept here. If that looks wrong, ${email}.`;
  }
}
export const PLACE_NOT_OPEN = `That place is no longer open. Email ${SOCIETY_ADDRESS} and we’ll sort it out.`;
export const inAGroup = (course: string) =>
  `You’re already in a group on ${course.trim() || "this course"}. To give your place back, ${email} and we’ll take you out of the group.`;
export const PLACEMENT_IN_HAND = `We can’t take that back from this page just now. Email ${SOCIETY_ADDRESS} and we’ll sort it out.`;
/** What a person who holds a place on another course this term is told when they accept an invitation that is not an admin's second place. */
export const alreadyHoldsAPlace = (course: string) =>
  `You already have a place on ${course.trim() || "another course"} this term, so this invitation can’t be accepted from this page. ${email.charAt(0).toUpperCase()}${email.slice(1)} and we’ll sort it out.`;

/**
 * Whether this application's `result` says the person holds a place: a sent accept, or an accepted invitation. The ONE
 * function that says so (the decide side re-exports it). A person who pressed "I can’t make it" on a sent accept gave
 * the place back, so it is not one; a reply that cannot be read is no reply, and the place still counts (fail safe).
 * A place staff ended (`placeEnded`: taken off the course, or recorded as having left it) is not one either, so the
 * places count and the second-place checks stop counting it the moment it ends, and count it again once they are put
 * back (which clears the mark).
 */
export function holdsAPlace(app: Pick<IntakeApplicationDoc, "result" | "reply"> & { placeEnded?: IntakeApplicationDoc["placeEnded"] }): boolean {
  if (!app.result) return false;
  if (app.placeEnded) return false;
  if (app.result.outcome === "accept") return app.reply?.answer !== "cannot";
  return (app.result.outcome === "invitation" && app.reply?.answer === "accepted");
}

export const COULD_NOT_RECORD_REPLY = "We could not record that. Try again in a moment.";

/**
 * Accepting a group refused because the group the page showed is not the one their seat is in now (staff moved them
 * since the page was drawn), or no longer meets. Nothing is written.
 */
export const GROUP_CHANGED = "Your group has changed since this page was drawn. Reload it to see your group now.";

/**
 * A yes to a place that NAMES A GROUP ("Accept my place and this group"): the group the page showed (its id). It
 * settles the group. "I’d like a different group" is no reply: it opens the page that asks which groups, and the place
 * is accepted only when that ask is sent (`recordGroupAsk`).
 */
export type ReplyGroup = { id: string };

export type ParsedReply = { ok: true; answer: ReplyAnswer; reason: string; group: ReplyGroup | null } | { ok: false; error: string };

/**
 * A place that named a group, refused at the person's yes because the group no longer meets (closed, or its course is
 * not running): nothing is written.
 */
export const OFFER_GROUP_GONE = `That group no longer meets, so this place can’t be accepted from here. Email ${SOCIETY_ADDRESS} and we’ll sort it out.`;

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * A request body as `{ answer, reason? }`, or for a yes to a place that
 * names a group `{ answer: "coming", groupId }`. Checked before
 * any document is read. Only "cannot" keeps a reason: the others record the
 * answer and nothing else, whatever is sent beside it.
 */
export function parseReplyBody(raw: unknown): ParsedReply {
  if (!isRecord(raw)) return { ok: false, error: NOT_AN_ANSWER };
  const answer = raw.answer;
  if (typeof answer !== "string" || !(REPLY_ANSWERS as readonly string[]).includes(answer)) {
    return { ok: false, error: NOT_AN_ANSWER };
  }
  const given = raw.reason;
  if (given !== undefined && given !== null && typeof given !== "string") return { ok: false, error: NOT_AN_ANSWER };
  if (typeof given === "string" && given.length > OUTCOME_LIMITS.replyReason * 2) return { ok: false, error: REASON_TOO_LONG };
  const reason = answer === "cannot" ? plainOutcomeText(given ?? "", OUTCOME_LIMITS.replyReason).trim() : "";
  // A yes to a place that names a group carries the group shown (an id), and nothing else may carry one. Asking for a
  // different group is never a reply (`different` is refused): the ask's own send accepts the place.
  const { groupId } = raw;
  if (raw.different !== undefined) return { ok: false, error: NOT_AN_ANSWER };
  if (groupId === undefined) return { ok: true, answer: answer as ReplyAnswer, reason, group: null };
  const isGroupId = typeof groupId === "string" && groupId.length > 0 && groupId.length <= 200 && !groupId.includes("/") && groupId === groupId.trim();
  if (answer !== "coming" || !isGroupId) return { ok: false, error: NOT_AN_ANSWER };
  return { ok: true, answer: "coming", reason, group: { id: groupId } };
}

/** Whether an answer fits what was sent. */
export function replyFits(outcome: ResultOutcome, answer: ReplyAnswer): boolean {
  return REPLIES_THAT_FIT[outcome].includes(answer);
}

export type ReplyDecision =
  | { kind: "refuse"; status: 409; error: string }
  | { kind: "same" }
  | { kind: "write" };

/**
 * What an answer does, given what was sent and what is already stored.
 *
 * `sent` is the readable outcome, or null when a result is absent or cannot
 * be read (nothing to answer in either case). `existing` is the stored
 * reply: `null` when there is none, `"unreadable"` when something is stored
 * that this build cannot read, else the answer it holds.
 */
export function decideReply(
  sent: ResultOutcome | null,
  existing: ReplyAnswer | "unreadable" | null,
  answer: ReplyAnswer,
): ReplyDecision {
  if (sent === null) return { kind: "refuse", status: 409, error: NOTHING_SENT_YET };
  if (!replyFits(sent, answer)) return { kind: "refuse", status: 409, error: DOES_NOT_FIT };
  if (existing === null) return { kind: "write" };
  if (existing === "coming" && answer === "coming") return { kind: "same" };
  if (existing === "coming" && answer === "cannot") return { kind: "write" };
  return { kind: "refuse", status: 409, error: ALREADY_ANSWERED };
}
