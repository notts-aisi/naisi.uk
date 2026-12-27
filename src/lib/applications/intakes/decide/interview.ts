import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import { isReviewable } from "../apply/model";
import { canDecide } from "../access";
import { isIdPart } from "../collections";
import type { IntakeDecisionDoc } from "../review/decision";
import { own } from "../../keys";
import { formRef } from "../../repo";
import { termRefusesWrites } from "../writable";
import { WAITS_FOR_AN_ADMIN, refuseForAnAdmin, waitsForAnAdmin } from "./adminFirst";
import { finalWasSent, interviewIsOpen, readDecisionFacts } from "./facts";
import {
  ALREADY_SENT_NO_CHANGE,
  DECIDED_OFFLINE,
  INTERVIEW_CHANGED_SINCE,
  INTERVIEW_HAS_PASSED,
  INTERVIEW_MET_ALREADY,
  INTERVIEW_SAME_AS_BEFORE,
  MAX_SENDS,
  NOTHING_TO_SEND,
  NOT_FOUND_ERROR,
  NOT_SENT_APPLICATION,
  SENT_TOO_OFTEN,
  testFirst,
  type InterviewInvite,
} from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { firstNameOf, sendHistory, sendsStored, type SentDecision } from "./sendOne";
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
 * that the application was sent, then whether the decision waits for an admin
 * (`./adminFirst.ts`, refused to anybody else), that nothing final has been sent on it (an
 * application on the waiting list may be invited), that the decision has room
 * for another send, that the day and time are still to come, and that the
 * Interview email has been tested for THIS intake as it is worded now, as
 * every send of an outcome must be.
 *
 * AN INTERVIEW STILL OPEN IS CHANGED THE SAME WAY, until they are marked as
 * met: the same checks, a further entry in `sent`, and the new day, time and
 * place replace the old on the decision and on the person's `result`, so
 * nothing the person reads keeps the old time. The old ones are kept in the
 * history through every later send (a reversal starts the record again):
 * each interview's entry in `sent` keeps its own `meeting`, with who sent it
 * and when. Its email is the same, with a first sentence saying it is a new
 * time (`moved`), once an email of that interview has reached the person;
 * until one has, a change goes as the first invitation, complete. A change to
 * exactly what they have already is refused.
 * A press from a screen that saw a different number of sends (`seen`: a double
 * press, or another decider's send since) is refused, so one press emails once.
 *
 * It then writes TOGETHER: the decision (outcome "interview", the decider and
 * the moment, one more entry in `sent`, the interview's own invited mark (kept
 * from the first invitation when it is a change) with any earlier "met" taken
 * off, and the day, time and place or link with who sent it, `meeting`) and
 * the person's `result` (the interview, the decider's line, and the same
 * `meeting` without who sent it). Anything decided and waiting, or on hold, is
 * replaced: this is the decision now.
 *
 * THE EMAIL goes after the commit, once, behind the same claimed marker as
 * every send (`./sendOne.ts`, `deliverSentDecision`). It is signed with the
 * sender's first name, as staff are named to applicants, and greets the
 * person by the first name on their application.
 *
 * STAFF ONLY: it names the decisions collection through `./facts.ts`.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/**
 * Whether an email of the interview still open has reached the person: its first invitation or a change since, each
 * the last sends of the decision with a day and a time, read off each send's own marker as Ready to send reads it.
 */
function toldOfOpenInterview(raw: Record<string, unknown>, decision: IntakeDecisionDoc): boolean {
  const marks = own(raw, "emails");
  for (let at = decision.sent.length - 1; at >= 0 && decision.sent[at].outcome === "interview" && decision.sent[at].meeting; at -= 1) {
    const mark = marks && typeof marks === "object" ? own(marks as Record<string, unknown>, `s${decision.reversals.length}_${at}`) : undefined;
    const record = mark && typeof mark === "object" ? (mark as Record<string, unknown>) : null;
    if (record && (record.doneAt || record.outcome === "went")) return true;
  }
  return false;
}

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

  const result = await db.runTransaction(async (tx): Promise<Done<SentDecision> | Refusal> => {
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
    // Only now, on a sent application of this intake the caller may decide: whether an admin decides this one
    // (`./adminFirst.ts`). Nothing is written.
    if (await waitsForAnAdmin(db, tx, actor, facts.access, uid)) return WAITS_FOR_AN_ADMIN;
    if (decision?.unreadable) return refuse(409, DECIDED_OFFLINE);
    if (finalWasSent(decision)) return refuse(409, ALREADY_SENT_NO_CHANGE);
    const sentBefore = decision ? decision.sent.length : 0;
    // A screen that saw another number of sends is out of date: a second press, or somebody else's send since.
    if (typeof invite.seen === "number" && invite.seen !== sentBefore) return refuse(409, INTERVIEW_CHANGED_SINCE);
    // An interview still open is changed, not sent again: until they have met, and only to something new.
    const open = interviewIsOpen(decision);
    if (open && decision?.interview.metAt) return refuse(409, INTERVIEW_MET_ALREADY);
    const before = open ? (decision?.meeting ?? null) : null;
    if (
      before &&
      before.at.getTime() === meeting.at.getTime() &&
      before.mode === meeting.mode &&
      before.place === meeting.place &&
      before.link === meeting.link
    ) {
      return refuse(409, INTERVIEW_SAME_AS_BEFORE);
    }
    // A new time only to somebody told of this interview: until one of its emails has gone, a change goes as the first invitation.
    const moved = before !== null && decision !== null && toldOfOpenInterview(facts.decisionRaw, decision);
    // A result is only ever written by a send, so one with nothing sent behind it cannot be read as fresh.
    if (app.resultWasSent && (!decision || decision.sent.length === 0)) return refuse(409, NOTHING_TO_SEND);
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
        // The history: every earlier send as it was, and this one with its own day, time and place.
        sent: [...sendHistory(decision), { at: now, byUid: actor.uid, outcome: "interview", meeting: kept, ...(moved ? { moved: true } : {}) }],
        // A new interview is not met yet; the notes of an earlier one are kept. A change keeps when they were first invited.
        interview: { invitedAt: open ? (decision?.interview.invitedAt ?? now) : now, metAt: null, notes: decision?.interview.notes ?? "" },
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
        ...(moved ? { moved: true } : {}),
      },
    };
  });
  // The showing is recorded before the refusal that carries the marker is answered.
  if (result === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);
  return result;
}
