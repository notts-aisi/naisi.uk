import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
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
 */

export type SendAllReceipt = { sent: number; emailed: number; skipped: number; untested: number };

export async function sendAllReady(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
): Promise<{ ok: true; value: SendAllReceipt } | Refusal> {
  const view = await readReadyToSend(db, actor, termId, intakeId);
  if (!view.ok) return { ok: false, status: 404, error: view.error };
  const receipt: SendAllReceipt = { sent: 0, emailed: 0, skipped: 0, untested: 0 };
  for (const row of view.value.ready.slice(0, DECIDE_LIMITS.maxSendAll)) {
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
      continue;
    }
    receipt.sent += 1;
    if (await deliverSentDecision(db, actor, termId, intakeId, row.uid, sent.value)) receipt.emailed += 1;
  }
  return { ok: true, value: receipt };
}
