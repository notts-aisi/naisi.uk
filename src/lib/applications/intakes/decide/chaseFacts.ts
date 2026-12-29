import "server-only";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { OFFER_REMINDERS_COLLECTION, chaseReachedThem, normalizeOfferReminder, offerReminderId, type OfferReminderDoc } from "@/lib/firestore/offerReminders";
import { isId, own } from "../../keys";
import { formRef } from "../../repo";
import { canDecide } from "../access";
import { isReviewable } from "../apply/model";
import { isIdPart } from "../collections";
import { termRefusesWrites } from "../writable";
import { neverAnOfferHere, offerAwaitingAnswer, type AwaitedOffer } from "./chase";
import { mayHaveGone } from "./emailMarker";
import { NOT_AN_OFFER_HERE, NOT_WAITING_FOR_AN_ANSWER } from "./chaseWords";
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
  /** Whether anything of the offer has reached the person yet (`offerReach`), as this transaction read it. */
  reach: OfferReach;
};

/**
 * WHAT OF ONE OFFER HAS REACHED THE PERSON: the one answer Ready to send's "the email did not go" row, its resend and
 * Withdraw the offer each ask. From the offer's own email marker on the decision (`emails.s{reversals}_{index}`) and
 * its chase record as stored:
 *  - "sent": the offer's own email went;
 *  - "chased": it did not, but a reminder or a more time for it did, so the person has had the offer (with a day they
 *    were told since): its email is never sent again, and nobody's day is written over;
 *  - "may-have-gone": its email may have reached them (a claim never let go, or a mail call that threw);
 *  - null: nothing of it reached them.
 */
export type OfferReach = "sent" | "chased" | "may-have-gone" | null;

export function offerReach(mark: Record<string, unknown> | null | undefined, chase: Record<string, unknown> | null | undefined): OfferReach {
  if (mark && (mark.doneAt || mark.outcome === "went")) return "sent";
  if (chaseReachedThem(chase)) return "chased";
  if (mayHaveGone(mark ?? null)) return "may-have-gone";
  return null;
}

/** The email marker of one send of a decision, as stored, or null. */
export function sendMarkOf(decisionRaw: Record<string, unknown> | null | undefined, send: string): Record<string, unknown> | null {
  const marks = decisionRaw ? own(decisionRaw, "emails") : undefined;
  if (!marks || typeof marks !== "object") return null;
  const mark = own(marks as Record<string, unknown>, send);
  return mark && typeof mark === "object" ? (mark as Record<string, unknown>) : null;
}

/** Where an offer's chase record is: the run, the person and which send it chases. */
export function chaseRefOf(db: Firestore, runId: string, uid: string, send: string): DocumentReference {
  return db.collection(OFFER_REMINDERS_COLLECTION).doc(offerReminderId(runId, uid, send));
}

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
  // Nothing here that could wait for an answer is said so; one that no longer waits (answered, withdrawn, ended) too.
  if (!offer) return refuse(409, neverAnOfferHere(app, decision) ? NOT_AN_OFFER_HERE : NOT_WAITING_FOR_AN_ANSWER);
  if (!runId || !isId(runId)) return refuse(409, NOT_WAITING_FOR_AN_ANSWER);
  const chaseRef = chaseRefOf(db, runId, uid, offer.send);
  const snap = await tx.get(chaseRef);
  const stored = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
  const record = stored ? normalizeOfferReminder(stored) : null;
  const reach = offerReach(sendMarkOf(facts.decisionRaw, offer.send), stored);
  return { ok: true, value: { facts, offer, runId, chaseRef, record, reach } };
}
