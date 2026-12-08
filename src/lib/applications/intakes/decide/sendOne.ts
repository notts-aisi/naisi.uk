import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { sendIntakeOutcome } from "@/lib/email/intakeOutcome";
import type { SessionUser } from "@/lib/firebase/session";
import { own } from "../../keys";
import { formRef } from "../../repo";
import { canDecide, roleOnIntake } from "../access";
import { normaliseIntakeApplication } from "../apply/normalise";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { INTAKE_DECISIONS_COLLECTION } from "../staffCollections";
import { termRefusesWrites } from "../writable";
import { claimEmail, finishEmail } from "./emailMarker";
import { finalWasSent, interviewIsOpen, pendingOutcome, readDecisionFacts } from "./facts";
import { applyHandOver, planHandOver } from "./handOver";
import {
  COULD_NOT_SEND_DECISION,
  DECIDED_OFFLINE,
  EMAIL_KIND_OF,
  NEEDS_THE_MESSAGE,
  NOTHING_DECIDED,
  NOTHING_TO_SEND,
  NOT_FOUND_ERROR,
  NOT_SENT_APPLICATION,
  SECOND_PLACE_ADMIN_ONLY,
  testFirst,
  type DecideOutcome,
} from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { holdsAPlace } from "./state";
import { OUTCOME_KIND_LABEL, type OutcomeEmailKind } from "./words";
import type { Done, Refusal } from "./store";

/**
 * SENDING ONE DECISION: the only moment anything here changes an applicant's
 * own document.
 *
 * ONE TRANSACTION. It reads the term, the intake and its settings, the
 * decision and the application, and the person's other applications to this
 * term (for a second place), and REFUSES when:
 *
 *  - the caller is not a decider of this intake, or it is their own
 *    application (`canDecide`): "Not found", whatever the reason;
 *  - the term takes no writes;
 *  - nothing is waiting to be sent, because nothing was decided, it is on
 *    hold, or what is decided was sent already;
 *  - the email that goes with this outcome has not been tested to somebody's
 *    own address for THIS intake as it is worded now (`outcomeTestIsCurrent`);
 *  - it is a SECOND PLACE (an accept for somebody who already holds a place
 *    on another intake of the term) and the caller is not an admin, or the
 *    admin has not written their message;
 *  - it is an accept and the person cannot be handed onto the intake's run.
 *
 * It then writes TOGETHER: the decision (`sentAt`, `sentByUid`, one entry in
 * `sent`) and the person's `result`, and for an accept the hand-over onto the
 * run (`./handOver.ts`).
 *
 * THE EMAIL goes AFTER the commit, once, behind a claimed marker
 * (`./emailMarker.ts`). A person whose application is declined is sent
 * nothing, and "on hold" is never sent at all: neither has an email kind.
 * What an email cannot do is undo a send: a failure is logged, the application
 * stays sent, and the marker lets a retry finish it.
 */

export type SentDecision = {
  /** What was sent; null for a reversal, which is a message and no outcome. */
  outcome: DecideOutcome | null;
  kind: OutcomeEmailKind | null;
  secondPlace: boolean;
  /** Where the emailed copy goes, or "" when the application carries no address. */
  to: string;
  course: string;
  term: string;
  message: string;
  bookingLink: string;
  otherCourse: string;
  wording: { subject: string; body: string } | null;
  /** The marker's path, on the decision document (or on the application, for an invitation). */
  marker: string;
  markerOn?: "application";
  handedOver: boolean;
};

export async function sendDecision(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  input: { message: string },
  now: Date = new Date(),
): Promise<Done<SentDecision> | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return { ok: false, status: 404, error: NOT_FOUND_ERROR };
  const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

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
    if (!app || app.stage !== "sent") return refuse(409, NOT_SENT_APPLICATION);
    if (!decision) return refuse(409, NOTHING_DECIDED);
    if (decision.unreadable) return refuse(409, DECIDED_OFFLINE);
    const pending = pendingOutcome(decision);
    if (pending === null) return refuse(409, decision.wasSent ? NOTHING_TO_SEND : NOTHING_DECIDED);
    const outcome = pending as DecideOutcome;
    // A result is only ever written by a send, so one with nothing sent behind it cannot be read as fresh.
    if (app.resultWasSent && decision.sent.length === 0) return refuse(409, NOTHING_TO_SEND);

    // Whether this accept is a second place: the person already holds one on another intake of this term.
    let secondPlace = false;
    if (outcome === "accept") {
      const others = await tx.get(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", uid));
      for (const doc of others.docs) {
        const read = normaliseIntakeApplication(doc.id, doc.data());
        if (read && read.intakeId !== intakeId && read.uid === uid && holdsAPlace(read)) secondPlace = true;
      }
    }
    const message = input.message.trim();
    if (secondPlace) {
      if (roleOnIntake(actor, facts.access) !== "admin") return refuse(403, SECOND_PLACE_ADMIN_ONLY);
      if (!message) return refuse(400, NEEDS_THE_MESSAGE);
    }

    const baseKind = EMAIL_KIND_OF[outcome];
    const kind: OutcomeEmailKind | null = secondPlace ? "second-place" : baseKind;
    if (kind && (!settings || !outcomeTestIsCurrent(kind, settings))) return refuse(409, testFirst(OUTCOME_KIND_LABEL[kind]));

    const suggested = outcome === "suggest" ? decision.suggestedIntake : null;
    const otherEntry = suggested && suggested.termId === termId ? own(facts.term.programmes, suggested.intakeId) : undefined;
    if (outcome === "suggest" && !otherEntry) return refuse(409, NOTHING_TO_SEND);

    const plan = outcome === "accept" ? await planHandOver(db, tx, entry, uid, now) : null;
    if (plan && !plan.ok) return refuse(409, plan.error);

    // Everything is read; now write, together.
    const words = secondPlace ? message : decision.message;
    const bookingLink = outcome === "interview" ? decision.bookingLink : "";
    const sentList = [
      ...decision.sent.map((each) => ({ at: each.at, byUid: each.byUid, outcome: each.outcome })),
      { at: now, byUid: actor.uid, outcome, ...(secondPlace ? { second: true } : {}) },
    ];
    tx.update(facts.decisionRef, {
      sentAt: now,
      sentByUid: actor.uid,
      sent: sentList,
      ...(outcome === "interview" ? { "interview.invitedAt": now } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(facts.appRef, {
      result: {
        outcome,
        sentAt: now,
        message: outcome === "decline" || outcome === "not-this-time" ? "" : words,
        bookingLink: bookingLink || null,
        suggestedIntake: suggested,
      },
      updatedAt: FieldValue.serverTimestamp(),
    });
    let handedOver = false;
    if (plan && plan.ok) {
      handedOver = applyHandOver(tx, db, plan, {
        termId,
        intakeId,
        term: facts.term.round.label,
        shortName: entry.shortName,
        uid,
        displayName: app.displayName,
        actorUid: actor.uid,
      });
    }
    return {
      ok: true,
      value: {
        outcome,
        kind,
        secondPlace,
        to: app.email,
        course: entry.name,
        term: facts.term.round.label,
        message: words,
        bookingLink,
        otherCourse: otherEntry?.name ?? "",
        wording: kind && settings ? (settings.outcomeWording[kind] ?? null) : null,
        marker: `emails.s${decision.reversals.length}_${decision.sent.length}`,
        handedOver,
      },
    };
  });
}

/**
 * The email of a send that committed, once. Never throws: the application is
 * already sent. Returns whether an email went from here.
 */
export async function deliverSentDecision(db: Firestore, actor: SessionUser, termId: string, intakeId: string, uid: string, sent: SentDecision): Promise<boolean> {
  if (!sent.kind || !sent.to) return false;
  const id = intakeApplicationId(termId, intakeId, uid);
  const ref = db.collection(sent.markerOn === "application" ? INTAKE_APPLICATIONS_COLLECTION : INTAKE_DECISIONS_COLLECTION).doc(id);
  try {
    if (!(await claimEmail(db, ref, sent.marker))) return false;
    await sendIntakeOutcome({
      kind: sent.kind,
      to: sent.to,
      termId,
      intakeId,
      course: sent.course,
      term: sent.term,
      message: sent.message,
      bookingLink: sent.bookingLink,
      otherCourse: sent.otherCourse,
      wording: sent.wording,
      actorUid: actor.uid,
    });
    await finishEmail(ref, sent.marker);
    return true;
  } catch (err) {
    console.error("[intake-decide] the outcome email did not go", termId, intakeId, err);
    return false;
  }
}

export { COULD_NOT_SEND_DECISION, finalWasSent, interviewIsOpen };
