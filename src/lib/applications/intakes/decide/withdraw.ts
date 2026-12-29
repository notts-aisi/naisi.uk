import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { courseApplicationId } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId } from "@/lib/firestore/courseEnrolments";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { outcomeCopy } from "@/lib/email/intakeOutcome";
import { resolveEmailAudience, splitByAudience } from "@/lib/email/audience";
import { filterSuppressed } from "@/lib/firestore/suppression";
import { RUN_APPLICATIONS_COLLECTION, runRef } from "../../handover/run";
import { WAITS_FOR_AN_ADMIN, refuseForAnAdmin, waitsForAnAdmin } from "./adminFirst";
import { readChaseFacts } from "./chaseFacts";
import {
  NOT_WAITING_FOR_AN_ANSWER,
  NO_REPLY_BY_TO_WITHDRAW,
  OFFER_NOT_REACHABLE,
  OFFER_NOT_REACHED,
  SEATED_NO_WITHDRAW,
  WITHDRAW_NEEDS_MESSAGE,
  WITHDRAW_NEEDS_REASON,
  WITHDRAW_REASON_TOO_LONG,
} from "./chaseWords";
import { DECISION_LIMITS } from "../review/decision";
import { DECIDE_LIMITS, MAX_SENDS, SENT_TOO_OFTEN, testFirst } from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { deliverSentDecision, sendHistory, sendsStored, type Delivery, type SentDecision } from "./sendOne";
import type { Done, Refusal } from "./store";
import { OUTCOME_KIND_LABEL } from "./words";

/**
 * WITHDRAW THE OFFER: AN OFFER NOBODY HAS ANSWERED, TAKEN BACK BY A DECIDER,
 * the intake's lead as well as an admin, with a reason for the team and an
 * email to the person.
 *
 * ONLY WHILE THE PLACE IS "Emailed, no answer": an ordinary offer the person
 * has not answered, readable or not (`./chase.ts`), and which has reached them
 * (its own email went or may have gone, or a reminder or a more time for it
 * went: `offerReach`); one that reached nobody is refused, and its email goes
 * again from Ready to send, or, where the address is held back from sending
 * (`mailDoorTakes`), the refusal says so and that an admin can change the
 * decision. A second place and an
 * invitation keep their own ways. An offer that asked for no day to reply by
 * is refused (the email names that day, `NO_REPLY_BY_TO_WITHDRAW`); somebody
 * already seated in a group of the run is refused, as the reversal refuses
 * them. The email is a kind of its own, "Offer withdrawn", and needs its test
 * to somebody's own address for this intake, as the reversal does. The reason
 * is needed, at most 500 characters, kept and never sent, read by the
 * intake's deciders alone; the message is the sender's, from the approved
 * words, edited before it went.
 *
 * ONE TRANSACTION WRITES TOGETHER:
 *  - the decision: a further entry in `sent` (outcome `withdrawn`, who, when,
 *    the day to reply by it asked for, the reason, the message and its copy as
 *    it went), and its `outcome` set to `withdrawn` as the waiting list's is,
 *    so nothing waits in Ready to send. NOTHING IN `sent` IS TAKEN AWAY.
 *  - the person's `result`: a withdrawn result, with its day, the day the
 *    place was offered and the day it asked to be answered by, never a staff
 *    id;
 *  - the run's row for them, CLOSED exactly as their own Decline closes it
 *    (`status: "withdrawn"`, the run's counts moved, `../apply/replyStore.ts`),
 *    never deleted, and only a row that is still an accepted place from this
 *    intake.
 *
 * AN ADMIN DECIDES SOME APPLICATIONS ALONE (`./adminFirst.ts`): a withdrawal
 * changes a decision that was sent, so for anybody who is not an admin, on an
 * application whose person holds a Deprioritise flag, it is refused as every
 * other deciding press is. Asked inside this transaction once `readChaseFacts`
 * has asked who may, whether the term takes writes, that the application is
 * a sent one of this intake and that its offer still waits for an answer, and
 * before anything else of the withdrawal is read or written: so an id with no
 * sent application answers as it always did, and records nothing. A refused
 * press writes nothing, emails nobody and records the showing before it is
 * answered (`refuseForAnAdmin`). An admin is never refused. Remind and Give
 * more time decide nothing and never ask it.
 *
 * NOT FINAL: the same person can be decided again by any decider, with no
 * reversal (`NOT_FINAL_OUTCOMES`, `./state.ts`); a new place reopens their
 * row (`./handOver.ts`). WHY NOT THE REVERSAL: it is an admin's alone, it
 * empties `sent` and it deletes the run's row.
 *
 * THE EMAIL goes after the commit, once, behind the decision's own email
 * marker (`deliverSentDecision`), as every send's does; one that did not go is
 * on Ready to send's "the email did not go" row and goes again through the
 * resend (`./resend.ts`), with the message as it was sent.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/**
 * Whether the mail door would hand an email to this address now: the two questions `sendEmail` asks of every message,
 * asked the same way (the do-not-email list, then the addresses this copy of the site writes to), so a refusal never
 * points to a resend the door would hold back again. Reads one document by id.
 */
async function mailDoorTakes(db: Firestore, address: string): Promise<boolean> {
  const to = address.trim();
  if (!to) return false;
  const { allowed } = await filterSuppressed(db, [to]);
  if (allowed.length === 0) return false;
  return splitByAudience(allowed, resolveEmailAudience(process.env)).allowed.length > 0;
}

export type Withdrawn = Delivery & { placeGivenBack: boolean };

export async function withdrawOffer(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  input: { reason: string; message: string },
  now: Date = new Date(),
): Promise<Done<Withdrawn> | Refusal> {
  const reason = input.reason.trim();
  const message = input.message.trim();
  const result = await db.runTransaction(async (tx): Promise<Done<SentDecision & { placeGivenBack: boolean }> | Refusal> => {
    const read = await readChaseFacts(db, tx, actor, termId, intakeId, uid);
    if (!read.ok) return read;
    const { facts, offer, runId, reach } = read.value;
    // An offer that has reached nobody (its email did not go, and nothing of a reminder or a more time did) cannot be
    // told it was withdrawn: the withdrawal's email says we offered a place and heard nothing back. Its email goes
    // again from Ready to send first, unless the address is held back from sending, when that resend would be too.
    if (reach === null) return refuse(409, (await mailDoorTakes(db, facts.app?.email ?? "")) ? OFFER_NOT_REACHED : OFFER_NOT_REACHABLE);
    // Only now, on a sent application of this intake whose offer waits for an answer, and that the caller may decide:
    // whether an admin decides this one (`./adminFirst.ts`). Nothing is written.
    if (await waitsForAnAdmin(db, tx, actor, facts.access, uid)) return WAITS_FOR_AN_ADMIN;
    const { app, decision, entry, settings } = facts;
    if (!app?.result || !decision) return refuse(409, NOT_WAITING_FOR_AN_ANSWER);
    if (!reason) return refuse(400, WITHDRAW_NEEDS_REASON);
    if (reason.length > DECISION_LIMITS.withdrawalReason) return refuse(400, WITHDRAW_REASON_TOO_LONG);
    if (!message) return refuse(400, WITHDRAW_NEEDS_MESSAGE);
    if (!offer.replyBy) return refuse(409, NO_REPLY_BY_TO_WITHDRAW);
    if (!settings || !outcomeTestIsCurrent("withdrawn", settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL.withdrawn));
    const sentBefore = decision.sent.length;
    if (sendsStored(facts.decisionRaw, sentBefore) >= MAX_SENDS) return refuse(409, SENT_TOO_OFTEN);

    // Their place on the run: a seat in a group refuses; a row still an accepted place from THIS intake is closed.
    const rowRef = db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, uid));
    const [row, seat] = await Promise.all([tx.get(rowRef), tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)))]);
    if (seat.exists && (seat.data() ?? {}).status !== "withdrawn") return refuse(409, SEATED_NO_WITHDRAW);
    const stored = (row.data() ?? {}) as Record<string, unknown>;
    const from = stored.fromForm && typeof stored.fromForm === "object" ? (stored.fromForm as Record<string, unknown>) : null;
    const giveBack = row.exists && stored.status === "accepted" && stored.uid === uid && from?.roundId === termId && from?.programmeId === intakeId;

    const kept = message.slice(0, DECIDE_LIMITS.message);
    const wording = settings.outcomeWording.withdrawn ?? null;
    const copy = await outcomeCopy({ kind: "withdrawn", to: "", termId, intakeId, course: entry.name, term: facts.term.round.label, message: kept, bookingLink: "", otherCourse: "", wording });
    const offeredOn = offer.sentAt ? londonDateKey(offer.sentAt) : null;

    // Everything is read; now write, together.
    tx.update(facts.decisionRef, {
      outcome: "withdrawn",
      hold: null,
      message: "",
      bookingLink: "",
      suggestedIntake: null,
      decidedByUid: actor.uid,
      decidedAt: now,
      sentAt: now,
      sentByUid: actor.uid,
      sent: [
        ...sendHistory(decision),
        {
          at: now,
          byUid: actor.uid,
          outcome: "withdrawn",
          replyBy: offer.replyBy,
          reason,
          message: kept,
          ...(copy ? { subject: copy.subject, text: copy.text } : {}),
        },
      ],
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(facts.appRef, {
      result: {
        outcome: "withdrawn",
        sentAt: now,
        message: "",
        bookingLink: null,
        suggestedIntake: null,
        replyBy: offer.replyBy,
        ...(offeredOn ? { offeredOn } : {}),
      },
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (giveBack) {
      tx.update(rowRef, { status: "withdrawn", updatedAt: FieldValue.serverTimestamp() });
      tx.update(runRef(db, runId), {
        "applicationCounts.accepted": FieldValue.increment(-1),
        "applicationCounts.withdrawn": FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return {
      ok: true,
      value: {
        outcome: null,
        kind: "withdrawn",
        secondPlace: false,
        to: app.email,
        course: entry.name,
        term: facts.term.round.label,
        message: kept,
        bookingLink: "",
        otherCourse: "",
        wording,
        marker: `emails.s${decision.reversals.length}_${sentBefore}`,
        handedOver: false,
        placeGivenBack: giveBack,
      },
    };
  });
  // The showing is recorded before the refusal that carries the marker is answered.
  if (result === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);
  if (!result.ok) return result;
  const delivery = await deliverSentDecision(db, actor, termId, intakeId, uid, result.value);
  return { ok: true, value: { ...delivery, placeGivenBack: result.value.placeGivenBack } };
}
