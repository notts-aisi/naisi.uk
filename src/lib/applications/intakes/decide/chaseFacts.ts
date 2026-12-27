import "server-only";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { OFFER_REMINDERS_COLLECTION, normalizeOfferReminder, offerReminderId, type OfferReminderDoc } from "@/lib/firestore/offerReminders";
import { isId } from "../../keys";
import { formRef } from "../../repo";
import { canDecide } from "../access";
import { isReviewable } from "../apply/model";
import { isIdPart } from "../collections";
import { termRefusesWrites } from "../writable";
import { offerAwaitingAnswer, type AwaitedOffer } from "./chase";
import { NOT_WAITING_FOR_AN_ANSWER } from "./chaseWords";
import { readDecisionFacts, type DecisionFacts } from "./facts";
import { DECIDED_OFFLINE, NOT_FOUND_ERROR, NOT_SENT_APPLICATION } from "./model";
import type { Refusal } from "./store";

/**
 * WHAT A CHASE OF ONE OFFER READS AND ASKS FIRST, inside its own transaction:
 * Remind, Give more time and Withdraw the offer each begin here.
 *
 * In this order, each from what THIS transaction read: the term, the intake's
 * entry, its settings, the person's application and the decision
 * (`readDecisionFacts`); who may (an admin or the intake's lead, never on their
 * own application: `canDecide`, the one answer "Not found" for everybody else);
 * whether the term takes writes; the application sent and read by the
 * committee; the decision readable; and an ordinary offer waiting for their
 * answer (`offerAwaitingAnswer`). Then the offer's chase record, by id.
 *
 * STAFF ONLY: it names the decisions collection through `./facts.ts`.
 */

export type ChaseFacts = {
  facts: DecisionFacts;
  offer: AwaitedOffer;
  runId: string;
  chaseRef: DocumentReference;
  /** The offer's chase record as this transaction read it, or null for none yet. */
  record: OfferReminderDoc | null;
};

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

export async function readChaseFacts(
  db: Firestore,
  tx: Transaction,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
): Promise<{ ok: true; value: ChaseFacts } | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const termSnap = await tx.get(formRef(db, termId));
  const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
  if (!facts) return refuse(404, NOT_FOUND_ERROR);
  // WHO MAY, from the entry this transaction read: a decider of this intake, never on their own application.
  if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
  const closed = termRefusesWrites(facts.stored);
  if (closed) return refuse(409, closed);
  const { app, decision, entry } = facts;
  if (!app || !isReviewable(app)) return refuse(409, NOT_SENT_APPLICATION);
  if (decision?.unreadable) return refuse(409, DECIDED_OFFLINE);
  const offer = offerAwaitingAnswer(app, decision);
  const runId = entry.runId;
  if (!offer || !runId || !isId(runId)) return refuse(409, NOT_WAITING_FOR_AN_ANSWER);
  const chaseRef = db.collection(OFFER_REMINDERS_COLLECTION).doc(offerReminderId(runId, uid, offer.send));
  const snap = await tx.get(chaseRef);
  const record = snap.exists ? normalizeOfferReminder((snap.data() ?? {}) as Record<string, unknown>) : null;
  return { ok: true, value: { facts, offer, runId, chaseRef, record } };
}
