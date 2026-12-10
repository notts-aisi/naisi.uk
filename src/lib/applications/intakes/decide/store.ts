import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { isReviewable } from "../apply/model";
import { bookingLinkTarget } from "../apply/outcome";
import type { SessionUser } from "@/lib/firebase/session";
import { own } from "../../keys";
import { formRef } from "../../repo";
import { canDecide } from "../access";
import { isIdPart } from "../collections";
import { termRefusesWrites } from "../writable";
import {
  ALREADY_SENT_NO_CHANGE,
  BOOKING_LINK_NOT_OPENABLE,
  COULD_NOT_DECIDE,
  DECIDED_OFFLINE,
  FINAL_AFTER_MET,
  INTERVIEW_AGAIN,
  NOT_FOUND_ERROR,
  NOT_SENT_APPLICATION,
  NO_INTERVIEW_TO_TICK,
  SUGGESTED_COURSE_IS_THIS,
  SUGGESTED_COURSE_NOT_HERE,
  type DecideChange,
} from "./model";
import { finalWasSent, interviewIsOpen, readDecisionFacts } from "./facts";

/**
 * DECIDING ONE APPLICATION: the four things a decider does on its page before
 * anything is sent. Choose an outcome, put it on hold, clear it, and (after a
 * "Let’s talk" has gone) mark that they met.
 *
 * ONE TRANSACTION, EVERYTHING ASKED INSIDE IT from what it read: whether the
 * term takes writes, whether the caller is a decider of THIS intake and not the
 * applicant (`canDecide`, from the entry this transaction read), whether the
 * application was sent, and what state the decision is in. A caller who may
 * not is told "Not found", whatever the reason.
 *
 * NOTHING IS EMAILED AND NOTHING OF THE APPLICANT'S OWN IS WRITTEN. Putting an
 * application on hold, deciding it and declining it send nobody anything,
 * ever. What a person sees is changed by a send (`./sendOne.ts`) and nowhere
 * else.
 *
 * A decision can be changed or cleared until it is sent. After an interview
 * has been sent it is open for one more thing: once they have met, a final
 * outcome, which goes through Ready to send again.
 *
 * STAFF ONLY: this names the decisions collection through `./facts.ts`.
 */

export type Refusal = { ok: false; status: 400 | 403 | 404 | 409 | 429 | 500; error: string };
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

  return db.runTransaction(async (tx): Promise<Done<{ outcome: string | null; onHold: boolean }> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, from the entry this transaction read. Asked before whether the term takes writes.
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    if (!facts.app || !isReviewable(facts.app)) return refuse(409, NOT_SENT_APPLICATION);
    const { decision } = facts;
    if (decision?.unreadable) return refuse(409, DECIDED_OFFLINE);
    if (finalWasSent(decision)) return refuse(409, ALREADY_SENT_NO_CHANGE);
    const afterInterview = interviewIsOpen(decision);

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
    const blank = { outcome: null, hold: null, message: "", bookingLink: "", suggestedIntake: null, decidedByUid: null, decidedAt: null };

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
      if (afterInterview) return refuse(409, ALREADY_SENT_NO_CHANGE);
      tx.set(
        facts.decisionRef,
        { ...fresh, ...base, ...blank, hold: { reason: change.reason, lookAgainOn: change.lookAgainOn }, decidedByUid: actor.uid, decidedAt: now },
        { merge: true },
      );
      return { ok: true, value: { outcome: null, onHold: true } };
    }

    if (change.kind === "clear") {
      if (!decision) return { ok: true, value: { outcome: null, onHold: false } };
      // After an interview there is nothing to clear to but the interview itself, still waiting for a final outcome.
      const cleared = afterInterview ? { ...blank, outcome: "interview" } : blank;
      tx.set(facts.decisionRef, { ...base, ...cleared }, { merge: true });
      return { ok: true, value: { outcome: afterInterview ? "interview" : null, onHold: false } };
    }

    // Choosing an outcome.
    if (afterInterview) {
      if (change.outcome === "interview" || change.outcome === "decline") return refuse(409, change.outcome === "interview" ? INTERVIEW_AGAIN : ALREADY_SENT_NO_CHANGE);
      if (!decision?.interview.metAt) return refuse(409, FINAL_AFTER_MET);
    }
    let suggestedIntake: { termId: string; intakeId: string } | null = null;
    if (change.outcome === "suggest") {
      if (change.suggestedIntakeId === intakeId) return refuse(400, SUGGESTED_COURSE_IS_THIS);
      if (!change.suggestedIntakeId || !own(facts.term.programmes, change.suggestedIntakeId)) return refuse(400, SUGGESTED_COURSE_NOT_HERE);
      suggestedIntake = { termId, intakeId: change.suggestedIntakeId };
    }
    // The booking link was held to the site's link rule when it was read, and is held again where it is stored.
    if (change.bookingLink && !bookingLinkTarget(change.bookingLink)) return refuse(400, BOOKING_LINK_NOT_OPENABLE);
    tx.set(
      facts.decisionRef,
      {
        ...fresh,
        ...base,
        outcome: change.outcome,
        hold: null,
        message: change.message,
        bookingLink: change.bookingLink,
        suggestedIntake,
        decidedByUid: actor.uid,
        decidedAt: now,
      },
      { merge: true },
    );
    return { ok: true, value: { outcome: change.outcome, onHold: false } };
  });
}

/** One sentence for a decide that threw. */
export const DECIDE_FAILED = COULD_NOT_DECIDE;
