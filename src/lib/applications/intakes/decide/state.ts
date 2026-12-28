import type { IntakeDecisionDoc } from "../review/decision";
import { NOT_FINAL_OUTCOMES, type DecideOutcome } from "./model";

/**
 * WHAT A DECISION'S RECORD SAYS ABOUT WHERE IT STANDS, as pure functions of
 * the record: what is waiting to be sent, whether a final outcome has gone,
 * whether an interview or the waiting list is open. No server import and no
 * read, so the stage function's caller, the writers and the screens ask the
 * same questions.
 *
 * Three sent outcomes are NOT FINAL: an interview, the waiting list, and an
 * offer withdrawn before it was answered. After any of them, the same person
 * can be decided again by any decider, with no reversal. {@link openAfterSend}
 * is the one question "was something sent, and is it still open?", and
 * {@link interviewIsOpen}, {@link waitingListIsOpen} and
 * {@link withdrawalIsOpen} say which. Reviews of the application stay open
 * after the waiting list or an interview, and lock on anything else sent, a
 * withdrawn offer among them ({@link reviewsLocked}).
 */

/** The outcome of the last thing sent, or null when nothing has been. */
export function lastSentOutcome(decision: IntakeDecisionDoc | null): string | null {
  const last = decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1] : null;
  return last ? (last.outcome ?? "unreadable") : null;
}

/** The sent outcomes a decision stays open after: the one list, in `./model.ts`. */
const NOT_FINAL: readonly string[] = NOT_FINAL_OUTCOMES;

/**
 * What the decision says is waiting to be sent: the chosen outcome, when it is
 * not what was last sent. Null when nothing is chosen, when it is on hold, or
 * when it cannot be read.
 */
export function pendingOutcome(decision: IntakeDecisionDoc | null): string | null {
  if (!decision || decision.unreadable || decision.outcome === null || decision.hold) return null;
  if (decision.wasSent && decision.sent.length === 0) return null;
  return lastSentOutcome(decision) === decision.outcome ? null : decision.outcome;
}

/** A final outcome has gone: something not final (an interview, the waiting list, a withdrawal) was not the last thing sent, or the record cannot say. */
export function finalWasSent(decision: IntakeDecisionDoc | null): boolean {
  if (!decision || !decision.wasSent) return false;
  const last = lastSentOutcome(decision);
  return last === null || !NOT_FINAL.includes(last);
}

/** Something was sent and it is still open: an interview, the waiting list or a withdrawal was the last thing sent. */
export function openAfterSend(decision: IntakeDecisionDoc | null): boolean {
  if (!decision || !decision.wasSent || decision.unreadable) return false;
  const last = lastSentOutcome(decision);
  return last !== null && NOT_FINAL.includes(last);
}

/**
 * The sent outcomes reviews of the application stay open after: the waiting list and an interview, so a reviewer can
 * add what the interview showed. Both are in `NOT_FINAL_OUTCOMES`; the third there, an offer withdrawn before it was
 * answered, is not here: an offer locked the reviews, and withdrawing it for want of an answer tells a reviewer
 * nothing new.
 */
export const REVIEWS_STAY_OPEN_AFTER: readonly DecideOutcome[] = ["waiting-list", "interview"];

/**
 * The outcome that was sent and is still open, and that reviews stay open after (`REVIEWS_STAY_OPEN_AFTER`): what the
 * person was last told, while nothing final has followed it, for the line above a review that stays open. Null when
 * nothing was sent, when what was last sent is final or an offer withdrawn, and when the record cannot be read.
 */
export function openOutcome(decision: IntakeDecisionDoc | null): DecideOutcome | null {
  if (!openAfterSend(decision)) return null;
  const last = lastSentOutcome(decision);
  return REVIEWS_STAY_OPEN_AFTER.find((each) => each === last) ?? null;
}

/**
 * WHETHER REVIEWS OF THE APPLICATION ARE LOCKED: a decision on it has been sent, and it is not the waiting list or an
 * interview still open: reviews stay open only after those two (`openOutcome`, from `REVIEWS_STAY_OPEN_AFTER`), for
 * a reviewer to add what the interview showed. They lock when an offer or a no is sent, and stay locked when an offer
 * is withdrawn. A record that says something was sent and cannot say what, or cannot be read at all, locks: the safe
 * answer. No decision, one not yet sent and one reversed are open. The one question every asker reads: the review's
 * writer inside its transaction (`../review/store.ts`), and the page's loader (`../review/world.ts`), whose answer the
 * screen draws.
 */
export function reviewsLocked(decision: IntakeDecisionDoc | null): boolean {
  return decision !== null && decision.wasSent && openOutcome(decision) === null;
}

/** An interview was sent and nothing has followed it. */
export function interviewIsOpen(decision: IntakeDecisionDoc | null): boolean {
  return openAfterSend(decision) && lastSentOutcome(decision) === "interview";
}

/** The person was told they are on the waiting list and nothing has followed it. */
export function waitingListIsOpen(decision: IntakeDecisionDoc | null): boolean {
  return openAfterSend(decision) && lastSentOutcome(decision) === "waiting-list";
}

/** Their offer was withdrawn before they answered, and nothing has followed it: they can be decided again. */
export function withdrawalIsOpen(decision: IntakeDecisionDoc | null): boolean {
  return openAfterSend(decision) && lastSentOutcome(decision) === "withdrawn";
}

/**
 * When the person was put on the waiting list, as it stands: the time of the
 * send that told them. Null when they are not on it now, or the send carries
 * no time.
 */
export function onWaitingListSince(decision: IntakeDecisionDoc | null): Date | null {
  if (!decision || !waitingListIsOpen(decision)) return null;
  return decision.sent[decision.sent.length - 1].at;
}

/**
 * THE WAITING LIST, IN ITS ORDER: the rows whose decision says the person is
 * on it now, earliest put on it first. Nothing is stored for the order: it is
 * the time each was told. A row whose send carries no time goes last; two at
 * the same moment go by account id, so the order never changes between reads.
 * Pure; rows not on the list are left out.
 */
export function waitingListOrder<T extends { uid: string; decision: IntakeDecisionDoc | null }>(rows: readonly T[]): T[] {
  const on = rows.flatMap((row) => (waitingListIsOpen(row.decision) ? [{ row, at: onWaitingListSince(row.decision)?.getTime() ?? Number.POSITIVE_INFINITY }] : []));
  on.sort((a, b) => (a.at === b.at ? (a.row.uid < b.row.uid ? -1 : a.row.uid > b.row.uid ? 1 : 0) : a.at - b.at));
  return on.map((each) => each.row);
}

/** Whether this application's `result` says the person holds a place. One predicate, asked by the applicant's reply as well. */
export { holdsAPlace } from "../apply/replyRules";
