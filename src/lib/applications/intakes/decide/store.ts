import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { isReviewable } from "../apply/model";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { formRef } from "../../repo";
import { canDecide } from "../access";
import { isIdPart } from "../collections";
import { termRefusesWrites } from "../writable";
import {
  ALREADY_SENT_NO_CHANGE,
  COULD_NOT_DECIDE,
  DECIDED_OFFLINE,
  FINAL_AFTER_MET,
  INTERVIEW_FROM_ITS_DIALOG,
  NOT_FOUND_ERROR,
  NOT_SENT_APPLICATION,
  NO_INTERVIEW_TO_TICK,
  ON_THE_WAITING_LIST_ALREADY,
  SUGGESTED_COURSE_IS_THIS,
  SUGGESTED_COURSE_NOT_HERE,
  type DecideChange,
} from "./model";
import { finalWasSent, interviewIsOpen, readDecisionFacts, waitingListIsOpen, withdrawalIsOpen } from "./facts";
import { WAITS_FOR_AN_ADMIN, refuseForAnAdmin, waitsForAnAdmin } from "./adminFirst";
import { notMeeting, readLiveGroupIn } from "./offerGroup";

/**
 * DECIDING ONE APPLICATION: the four things a decider does on its page before
 * anything is sent. Choose an outcome, put it on hold, clear it, and (after a
 * "Let’s talk" has gone) mark that they met.
 *
 * ONE TRANSACTION, EVERYTHING ASKED INSIDE IT from what it read: whether the
 * term takes writes, whether the caller is a decider of THIS intake and not the
 * applicant (`canDecide`, from the entry this transaction read), whether the
 * application was sent, and what state the decision is in. A caller who may
 * not is told "Not found", whatever the reason. After that, and only once the
 * application is found to be there and sent, a decision that waits for an
 * admin is refused to anybody who is not one, with the marker's words and
 * nothing written (`./adminFirst.ts`).
 *
 * NOTHING IS EMAILED AND NOTHING OF THE APPLICANT'S OWN IS WRITTEN. Putting an
 * application on hold, deciding it and declining it send nobody anything,
 * ever. What a person sees is changed by a send (`./sendOne.ts`) and nowhere
 * else.
 *
 * A decision can be changed or cleared until it is sent. After an interview,
 * the waiting list or an offer withdrawn before it was answered has been sent
 * it stays open: what happens next is chosen here and goes through Ready to
 * send (after an interview, once they have met). The first two are not chosen
 * twice in a row, and none is followed by a decline or a hold: the person has
 * been told something. An interview is never
 * chosen here: it has its own dialog, which sends it at once
 * (`./interview.ts`).
 *
 * STAFF ONLY: this names the decisions collection through `./facts.ts`.
 */

export type Refusal = {
  ok: false;
  status: 400 | 403 | 404 | 409 | 429 | 500;
  error: string;
  /** On a press refused because an admin decides it (`./adminFirst.ts`): the marker, so the screen turns to it. */
  marker?: { admins: string[] };
};
export type Done<T> = { ok: true; value: T };

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

export async function changeDecision(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  change: DecideChange,
  now: Date = new Date(),
): Promise<Done<{ outcome: string | null; onHold: boolean }> | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);

  const result = await db.runTransaction(async (tx): Promise<Done<{ outcome: string | null; onHold: boolean }> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, from the entry this transaction read. Asked before whether the term takes writes.
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    if (!facts.app || !isReviewable(facts.app)) return refuse(409, NOT_SENT_APPLICATION);
    // Only now, on a sent application of this intake the caller may decide: whether an admin decides this one
    // (`./adminFirst.ts`). Nothing is written.
    if (await waitsForAnAdmin(db, tx, actor, facts.access, uid)) return WAITS_FOR_AN_ADMIN;
    const { decision } = facts;
    if (decision?.unreadable) return refuse(409, DECIDED_OFFLINE);
    if (finalWasSent(decision)) return refuse(409, ALREADY_SENT_NO_CHANGE);
    const afterInterview = interviewIsOpen(decision);
    const onWaitingList = waitingListIsOpen(decision);
    // An offer withdrawn before it was answered is open as the waiting list is: they were told, so never a hold or a decline.
    const afterWithdrawal = withdrawalIsOpen(decision);

    const base = {
      termId,
      intakeId,
      uid,
      updatedAt: FieldValue.serverTimestamp(),
    };
    const fresh = decision
      ? {}
      : {
          sentAt: null,
          sentByUid: null,
          sent: [],
          reversals: [],
          interview: { invitedAt: null, metAt: null, notes: "" },
          createdAt: FieldValue.serverTimestamp(),
        };
    const blank = { outcome: null, hold: null, message: "", bookingLink: "", suggestedIntake: null, groupId: null, decidedByUid: null, decidedAt: null };

    if (change.kind === "met") {
      if (!afterInterview) return refuse(409, NO_INTERVIEW_TO_TICK);
      tx.set(
        facts.decisionRef,
        {
          ...base,
          interview: { invitedAt: decision?.interview.invitedAt ?? null, metAt: decision?.interview.metAt ?? now, notes: change.notes },
        },
        { merge: true },
      );
      return { ok: true, value: { outcome: decision?.outcome ?? null, onHold: false } };
    }

    if (change.kind === "hold") {
      if (afterInterview || onWaitingList || afterWithdrawal) return refuse(409, ALREADY_SENT_NO_CHANGE);
      tx.set(
        facts.decisionRef,
        { ...fresh, ...base, ...blank, hold: { reason: change.reason, lookAgainOn: change.lookAgainOn }, decidedByUid: actor.uid, decidedAt: now },
        { merge: true },
      );
      return { ok: true, value: { outcome: null, onHold: true } };
    }

    if (change.kind === "clear") {
      if (!decision) return { ok: true, value: { outcome: null, onHold: false } };
      // After an interview, the waiting list or a withdrawal there is nothing to clear to but what was sent, still waiting for what next.
      const back = afterInterview ? "interview" : onWaitingList ? "waiting-list" : afterWithdrawal ? "withdrawn" : null;
      const cleared = back ? { ...blank, outcome: back } : blank;
      tx.set(facts.decisionRef, { ...base, ...cleared }, { merge: true });
      return { ok: true, value: { outcome: back, onHold: false } };
    }

    // Choosing an outcome. An interview is sent from its own dialog, never left waiting here.
    if (change.outcome === "interview") return refuse(400, INTERVIEW_FROM_ITS_DIALOG);
    if (afterInterview) {
      if (change.outcome === "decline") return refuse(409, ALREADY_SENT_NO_CHANGE);
      if (!decision?.interview.metAt) return refuse(409, FINAL_AFTER_MET);
    }
    if (onWaitingList) {
      if (change.outcome === "waiting-list") return refuse(409, ON_THE_WAITING_LIST_ALREADY);
      if (change.outcome === "decline") return refuse(409, ALREADY_SENT_NO_CHANGE);
    }
    if (afterWithdrawal && change.outcome === "decline") return refuse(409, ALREADY_SENT_NO_CHANGE);
    let suggestedIntake: { termId: string; intakeId: string } | null = null;
    if (change.outcome === "suggest") {
      if (change.suggestedIntakeId === intakeId) return refuse(400, SUGGESTED_COURSE_IS_THIS);
      if (!change.suggestedIntakeId || !own(facts.term.programmes, change.suggestedIntakeId)) return refuse(400, SUGGESTED_COURSE_NOT_HERE);
      suggestedIntake = { termId, intakeId: change.suggestedIntakeId };
    }
    // A PLACE MAY NAME A GROUP: one of the intake's run's groups that still meets, read here. Whether one must be named
    // (the day groups go out has passed) is asked when it is sent, where every place's days are asked.
    let groupId: string | null = null;
    if (change.outcome === "accept" && change.groupId) {
      const runId = facts.entry.runId && isId(facts.entry.runId) ? facts.entry.runId : null;
      const group = runId ? await readLiveGroupIn(tx, db, runId, change.groupId) : null;
      if (!group) return refuse(409, notMeeting(null));
      groupId = group.id;
    }
    tx.set(
      facts.decisionRef,
      {
        ...fresh,
        ...base,
        outcome: change.outcome,
        hold: null,
        message: change.message,
        bookingLink: "",
        suggestedIntake,
        groupId,
        decidedByUid: actor.uid,
        decidedAt: now,
      },
      { merge: true },
    );
    return { ok: true, value: { outcome: change.outcome, onHold: false } };
  });
  // The showing is recorded before the refusal that carries the marker is answered.
  if (result === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);
  return result;
}

/** One sentence for a decide that threw. */
export const DECIDE_FAILED = COULD_NOT_DECIDE;
