import type { IntakeApplicationDoc } from "../apply/model";
import type { IntakeDecisionDoc } from "../review/decision";

/**
 * WHAT A DECISION'S RECORD SAYS ABOUT WHERE IT STANDS, as pure functions of
 * the record: what is waiting to be sent, whether a final outcome has gone,
 * whether an interview is open. No server import and no read, so the stage
 * function's caller, the writers and the screens ask the same questions.
 */

/** The outcome of the last thing sent, or null when nothing has been. */
export function lastSentOutcome(decision: IntakeDecisionDoc | null): string | null {
  const last = decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1] : null;
  return last ? (last.outcome ?? "unreadable") : null;
}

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

/** A final outcome has gone: something other than an interview was the last thing sent, or the record cannot say. */
export function finalWasSent(decision: IntakeDecisionDoc | null): boolean {
  if (!decision || !decision.wasSent) return false;
  const last = lastSentOutcome(decision);
  return last === null || last !== "interview";
}

/** An interview was sent and nothing has followed it. */
export function interviewIsOpen(decision: IntakeDecisionDoc | null): boolean {
  return Boolean(decision && decision.wasSent && !decision.unreadable && lastSentOutcome(decision) === "interview");
}

/** Whether this application's `result` says the person holds a place. */
export function holdsAPlace(app: IntakeApplicationDoc): boolean {
  if (!app.result) return false;
  return app.result.outcome === "accept" || (app.result.outcome === "invitation" && app.reply?.answer === "accepted");
}

