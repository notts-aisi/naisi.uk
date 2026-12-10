import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { STAGE_SEND_BUDGET_MS } from "../stageEmail/model";
import { DECIDE_LIMITS } from "./model";
import { readReadyToSend } from "./read";
import { deliverSentDecision, sendDecision } from "./sendOne";
import type { Refusal } from "./store";

/**
 * "Send n now": every listed application whose kind is TESTED, and only
 * those, one at a time. Each is its own `sendDecision` (its own transaction,
 * asking everything again), so a decision changed or sent by somebody else a
 * moment ago is skipped, not overridden. A second place is never in it: that
 * is an admin's own press, with the admin's own message. Counts only: nobody
 * is named in the answer.
 *
 * A PRESS THAT CANNOT FINISH IN THE REQUEST SAYS SO, as email by stage does
 * (`../stageEmail/press.ts`): the loop stops taking new applications at
 * `STAGE_SEND_BUDGET_MS` (the same constant's value; the clock is passed in so
 * a test can move it) and answers how many are LEFT, which stay exactly where
 * they were, ready to send, for the next press. An ordinary batch finishes
 * inside the budget and its answer is unchanged: `left` is only there when
 * something was left.
 */

export type SendAllReceipt = {
  sent: number;
  emailed: number;
  /** Sent, and the email did not go (held, suppressed or refused): each can be sent again from its row. */
  notEmailed: number;
  skipped: number;
  untested: number;
  /** The first sentence a skipped one was refused with, so the screen can say why. Null when nothing was refused. */
  firstRefusal: string | null;
  /** How many that would have gone were not reached before the press ran out of time: press Send again. Absent when none. */
  left?: number;
  /** Sent, and the account stays waiting because its university email is not confirmed: an admin approves it from Approvals. Absent when none. */
  stayedWaiting?: number;
};

export async function sendAllReady(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  /** Only these, when given (the rows ticked on the screen); each is still asked of the server again. */
  only: readonly string[] | null = null,
  now: Date = new Date(),
  clock: () => number = () => Date.now(),
): Promise<{ ok: true; value: SendAllReceipt } | Refusal> {
  const view = await readReadyToSend(db, actor, termId, intakeId);
  if (!view.ok) return { ok: false, status: 404, error: view.error };
  const receipt: SendAllReceipt = { sent: 0, emailed: 0, notEmailed: 0, skipped: 0, untested: 0, firstRefusal: null };
  const rows = view.value.ready.filter((each) => only === null || only.includes(each.uid)).slice(0, DECIDE_LIMITS.maxSendAll);
  const startedAt = clock();
  for (const [at, row] of rows.entries()) {
    // Out of time: stop taking new ones, and say how many that would have gone are still waiting.
    if (clock() - startedAt >= STAGE_SEND_BUDGET_MS) {
      const left = rows.slice(at).filter((each) => each.tested && !each.secondPlace && each.mayPress).length;
      if (left > 0) receipt.left = left;
      break;
    }
    if (!row.tested) {
      receipt.untested += 1;
      continue;
    }
    if (row.secondPlace || !row.mayPress) {
      receipt.skipped += 1;
      continue;
    }
    const sent = await sendDecision(db, actor, termId, intakeId, row.uid, { message: "" }, now);
    if (!sent.ok) {
      receipt.skipped += 1;
      receipt.firstRefusal ??= sent.error;
      continue;
    }
    receipt.sent += 1;
    if (sent.value.accountStillWaiting) receipt.stayedWaiting = (receipt.stayedWaiting ?? 0) + 1;
    const delivery = await deliverSentDecision(db, actor, termId, intakeId, row.uid, sent.value);
    if (delivery.emailed) receipt.emailed += 1;
    else if (sent.value.kind) receipt.notEmailed += 1;
  }
  return { ok: true, value: receipt };
}
