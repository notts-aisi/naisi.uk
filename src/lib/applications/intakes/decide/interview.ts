import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import { isReviewable } from "../apply/model";
import { canDecide } from "../access";
import { isIdPart } from "../collections";
import { formRef } from "../../repo";
import { termRefusesWrites } from "../writable";
import { finalWasSent, interviewIsOpen, readDecisionFacts } from "./facts";
import {
  ALREADY_SENT_NO_CHANGE,
  DECIDED_OFFLINE,
  INTERVIEW_AGAIN,
  INTERVIEW_HAS_PASSED,
  MAX_SENDS,
  NOTHING_TO_SEND,
  NOT_FOUND_ERROR,
  NOT_SENT_APPLICATION,
  SENT_TOO_OFTEN,
  testFirst,
  type InterviewInvite,
} from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { firstNameOf, sendsStored, type SentDecision } from "./sendOne";
import type { Done, Refusal } from "./store";
import { OUTCOME_KIND_LABEL } from "./words";

/**
 * INVITING ONE PERSON TO INTERVIEW, WITH A DAY, A TIME AND A PLACE OR A LINK:
 * a decider's act (an admin, or this intake's lead, never on their own
 * application), decided and sent in ONE press from its own dialog. It never
 * waits in Ready to send.
 *
 * ONE TRANSACTION, everything asked inside it from what it read: who may
 * (`canDecide`, "Not found" for anybody else), whether the term takes writes,
 * that the application was sent, that nothing final has been sent on it (an
 * application on the waiting list may be invited; one with an interview still
 * open may not, until something has followed it), that the decision has room
 * for another send, that the day and time are still to come, and that the
 * Interview email has been tested for THIS intake as it is worded now, as
 * every send of an outcome must be.
 *
 * It then writes TOGETHER: the decision (outcome "interview", the decider and
 * the moment, one more entry in `sent`, the interview's own invited mark with
 * any earlier "met" taken off, and the day, time and place or link with who
 * sent it, `meeting`) and the person's `result` (the interview, the decider's
 * line, and the same `meeting` without who sent it). Anything decided and
 * waiting, or on hold, is replaced: this is the decision now.
 *
 * THE EMAIL goes after the commit, once, behind the same claimed marker as
 * every send (`./sendOne.ts`, `deliverSentDecision`). It is signed with the
 * sender's first name, as staff are named to applicants, and greets the
 * person by the first name on their application.
 *
 * STAFF ONLY: it names the decisions collection through `./facts.ts`.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

export async function inviteToInterview(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  invite: InterviewInvite,
  now: Date = new Date(),
): Promise<Done<SentDecision> | Refusal> {
  const { uid, message, meeting } = invite;
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);

  return db.runTransaction(async (tx): Promise<Done<SentDecision> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, from the entry this transaction read: a decider of this intake, never on their own application.
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const { app, decision, entry, settings } = facts;
    if (!app || !isReviewable(app)) return refuse(409, NOT_SENT_APPLICATION);
    if (decision?.unreadable) return refuse(409, DECIDED_OFFLINE);
    if (finalWasSent(decision)) return refuse(409, ALREADY_SENT_NO_CHANGE);
    if (interviewIsOpen(decision)) return refuse(409, INTERVIEW_AGAIN);
    // A result is only ever written by a send, so one with nothing sent behind it cannot be read as fresh.
    if (app.resultWasSent && (!decision || decision.sent.length === 0)) return refuse(409, NOTHING_TO_SEND);
    const sentBefore = decision ? decision.sent.length : 0;
    if (sendsStored(facts.decisionRaw, sentBefore) >= MAX_SENDS) return refuse(409, SENT_TOO_OFTEN);
    if (meeting.at.getTime() <= now.getTime()) return refuse(400, INTERVIEW_HAS_PASSED);
    if (!settings || !outcomeTestIsCurrent("interview", settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL.interview));

    // The sender's own record, for the name they sign with: read before anything is written.
    const senderSnap = await tx.get(db.collection("users").doc(actor.uid));
    const senderData = senderSnap.exists ? ((senderSnap.data() ?? {}) as Record<string, unknown>) : {};
    const senderName = firstNameOfUser(senderData) || firstNameOf(actor.displayName ?? "");

    // Everything is read; now write, together.
    const kept = { at: meeting.at, mode: meeting.mode, place: meeting.place, link: meeting.link };
    const fresh = decision ? {} : { reversals: [], createdAt: FieldValue.serverTimestamp() };
    tx.set(
      facts.decisionRef,
      {
        ...fresh,
        termId,
        intakeId,
        uid,
        outcome: "interview",
        hold: null,
        message,
        bookingLink: "",
        suggestedIntake: null,
        decidedByUid: actor.uid,
        decidedAt: now,
        sentAt: now,
        sentByUid: actor.uid,
        sent: [...(decision?.sent ?? []).map((each) => ({ at: each.at, byUid: each.byUid, outcome: each.outcome })), { at: now, byUid: actor.uid, outcome: "interview" }],
        // A new interview is not met yet; the notes of an earlier one are kept.
        interview: { invitedAt: now, metAt: null, notes: decision?.interview.notes ?? "" },
        meeting: { ...kept, byUid: actor.uid },
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    tx.update(facts.appRef, {
      result: { outcome: "interview", sentAt: now, message, bookingLink: null, suggestedIntake: null, meeting: kept },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return {
      ok: true,
      value: {
        outcome: "interview",
        kind: "interview",
        secondPlace: false,
        to: app.email,
        course: entry.name,
        term: facts.term.round.label,
        message,
        bookingLink: "",
        otherCourse: "",
        wording: settings.outcomeWording.interview ?? null,
        marker: `emails.s${decision ? decision.reversals.length : 0}_${sentBefore}`,
        handedOver: false,
        firstName: firstNameOf(app.displayName),
        meeting: kept,
        senderName,
      },
    };
  });
}
