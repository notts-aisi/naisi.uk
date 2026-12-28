import type { IntakeDecisionDoc } from "../review/decision";
import { NOT_FINAL_OUTCOMES, type DecideOutcome } from "./model";

/**
 * WHAT A DECISION'S RECORD SAYS ABOUT WHERE IT STANDS, as pure functions of
 * the record: what is waiting to be sent, whether a final outcome has gone,
 * whether an interview or the waiting list is open. No server import and no
 * read, so the stage function's caller, the writers and the screens ask the
 * same questions.
 *
 * Two sent outcomes are NOT FINAL: an interview, and the waiting list. After
 * either, the same person can be decided again by any decider, with no
 * reversal. {@link openAfterSend} is the one question "was something sent,
 * and is it still open?", and {@link interviewIsOpen} and
 * {@link waitingListIsOpen} say which. Reviews of the application stay open
 * after either, and lock on a final one ({@link reviewsLocked}).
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

/** A final outcome has gone: something other than an interview or the waiting list was the last thing sent, or the record cannot say. */
export function finalWasSent(decision: IntakeDecisionDoc | null): boolean {
  if (!decision || !decision.wasSent) return false;
  const last = lastSentOutcome(decision);
  return last === null || !NOT_FINAL.includes(last);
}

/** Something was sent and it is still open: an interview or the waiting list was the last thing sent. */
export function openAfterSend(decision: IntakeDecisionDoc | null): boolean {
  if (!decision || !decision.wasSent || decision.unreadable) return false;
  const last = lastSentOutcome(decision);
  return last !== null && NOT_FINAL.includes(last);
}

/**
 * The outcome that was sent and is still open, one of `NOT_FINAL_OUTCOMES`: what the person was last told, while
 * nothing final has followed it. Null when nothing was sent, when what was last sent is final, and when the record
 * cannot be read.
 */
export function openOutcome(decision: IntakeDecisionDoc | null): DecideOutcome | null {
  return openAfterSend(decision) ? (lastSentOutcome(decision) as DecideOutcome) : null;
}

/**
 * WHETHER REVIEWS OF THE APPLICATION ARE LOCKED: a FINAL decision on it has been sent. Every sent outcome is final
 * but those in `NOT_FINAL_OUTCOMES`, so after the waiting list or an interview the reviews stay open, for a reviewer
 * to add what the interview showed, and they lock when an offer or a no is sent. A record that says something was
 * sent and cannot say what, or cannot be read at all, locks: the safe answer. No decision, one not yet sent and one
 * reversed are open. The one question every asker reads: the review's writer inside its transaction
 * (`../review/store.ts`), and the page's loader (`../review/world.ts`), whose answer the screen draws.
 */
export function reviewsLocked(decision: IntakeDecisionDoc | null): boolean {
  return decision !== null && decision.wasSent && !openAfterSend(decision);
}

/** An interview was sent and nothing has followed it. */
export function interviewIsOpen(decision: IntakeDecisionDoc | null): boolean {
  return openAfterSend(decision) && lastSentOutcome(decision) === "interview";
}

/** The person was told they are on the waiting list and nothing has followed it. */
export function waitingListIsOpen(decision: IntakeDecisionDoc | null): boolean {
  return openAfterSend(decision) && lastSentOutcome(decision) === "waiting-list";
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
