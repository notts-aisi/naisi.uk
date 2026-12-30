import "server-only";
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { sendIntakeOutcome } from "@/lib/email/intakeOutcome";
import { OFFER_MORE_TIME_MOST, OFFER_REMINDER_KIND } from "@/lib/firestore/offerReminders";
import type { OfferDays } from "../apply/offerDays";
import { offerAwaitingAnswer } from "./chase";
import { readChaseFacts } from "./chaseFacts";
import { MORE_TIME_NOT_TO_COME, MORE_TIME_TOO_OFTEN, NOT_WAITING_FOR_AN_ANSWER, SAME_REPLY_BY, moreTimeNotLater } from "./chaseWords";
import { claimEmailResult, finishAfterSend, releaseEmail, type StillStands } from "./emailMarker";
import { testFirst } from "./model";
import { chaseGroupNow, keepGroupOnSend } from "./offerGroup";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { chaseDays } from "./remind";
import { firstNameOf } from "./sendOne";
import { normaliseIntakeApplication } from "../apply/normalise";
import { normaliseIntakeDecision } from "../review/decision";
import type { Done, Refusal } from "./store";
import { OUTCOME_KIND_LABEL, moreTimeLine } from "./words";

/**
 * GIVE MORE TIME: AN OFFER NOBODY HAS ANSWERED, GIVEN A LATER DAY TO REPLY BY
 * AND SENT AGAIN, with one line above it: "We’ve given you a little longer:
 * please answer by [new day]." (approved).
 *
 * The new day is today or later (else refused, as the intake's own day to
 * reply by is), and later than the day they have now when they have one: the
 * same day is "They already have that day", an earlier one is refused. An
 * offer that named no day takes any day from today. A promised day for the
 * group that has passed refuses (`groupsDayGone`), as every new offer is; a
 * place that names a group promises none and goes with its group as sent, and
 * is refused once that group has closed. The
 * Accepted email's test must be current, as for a first send. It is not a
 * reminder: it does not count toward the three.
 *
 * ONE TRANSACTION WRITES TOGETHER: the person's own `result.replyBy`, the new
 * day (so their page says it); who gave it and when, on their application
 * (`moreTimeByUid`, `moreTimeAt`: the latest, and never handed to anything the
 * person reads); and one more entry on the offer's chase record (the day, who
 * and when: the history says each one). The send's own entry in `sent` keeps
 * the day it went with, so "Read the email" is still the email as it went.
 *
 * THE EMAIL goes after the commit, once, behind a claimed marker on the chase
 * record (`claims.t{n}`, one for each time more time is given), so a retry of
 * the same press, or the same press twice, sends one email; and a second press
 * with the same day meets "They already have that day" in its transaction. A
 * failed email gives its claim back; the day stays moved, and the press says
 * the email did not go. A place whose earlier email never went (or whose mail
 * call threw) is given more time like any other: this email is the offer.
 *
 * Who may: an admin or the intake's lead, never on their own application,
 * asked again in the transaction (`./chaseFacts.ts`).
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/** What a press came to: the day as the site says it, and whether the email went. */
export type MoreTimeGiven = { replyBy: string; emailed: boolean; why: string | null };

type Planned = {
  to: string;
  course: string;
  term: string;
  message: string;
  wording: { subject: string; body: string } | null;
  firstName: string;
  offer: OfferDays;
  chaseRef: DocumentReference;
  appRef: DocumentReference;
  decisionRef: DocumentReference;
  claim: string;
  day: string;
};

export async function giveMoreTime(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  replyBy: string,
  now: Date = new Date(),
): Promise<Done<MoreTimeGiven> | Refusal> {
  const today = londonDateKey(now);
  // The body's shape alone before anything is read; whether the day is still to come is asked once the offer is found.
  if (!isValidDateKey(replyBy)) return refuse(400, MORE_TIME_NOT_TO_COME);
  const planned = await db.runTransaction(async (tx): Promise<Done<Planned> | Refusal> => {
    const read = await readChaseFacts(db, tx, actor, termId, intakeId, uid);
    if (!read.ok) return read;
    if (replyBy < today) return refuse(400, MORE_TIME_NOT_TO_COME);
    const { facts, offer, runId, chaseRef, record } = read.value;
    const { app, entry, settings } = facts;
    if (!app?.result) return refuse(409, NOT_WAITING_FOR_AN_ANSWER);
    if (offer.replyBy === replyBy) return refuse(409, SAME_REPLY_BY);
    // More time is a LATER day than the one they have now, when they have one: never an earlier one.
    if (offer.replyBy !== null && replyBy < offer.replyBy) return refuse(400, moreTimeNotLater(formatRunStartShort(offer.replyBy) ?? offer.replyBy));
    if (!settings || !outcomeTestIsCurrent("accept", settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL.accept));
    // A place that names a group goes with its group as it is now, and is given no more time once it has closed.
    const group = offer.group ? await chaseGroupNow(tx, db, runId, offer.group, now) : null;
    if (group && !group.ok) return refuse(409, group.error);
    const days = chaseDays({ ...offer, group: group ? group.group : null }, replyBy, today);
    if (!days.ok) return refuse(409, days.error);
    const given = record?.moreTime ?? [];
    if (given.length >= OFFER_MORE_TIME_MOST) return refuse(409, MORE_TIME_TOO_OFTEN);
    const moreTime = [...given.map((each) => ({ at: each.at, byUid: each.byUid, replyBy: each.replyBy })), { at: now, byUid: actor.uid, replyBy }];
    // Everything is read; now write, together.
    tx.update(facts.appRef, {
      "result.replyBy": replyBy,
      moreTimeAt: now,
      moreTimeByUid: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(
      chaseRef,
      { kind: OFFER_REMINDER_KIND, termId, intakeId, runId, uid, send: offer.send, moreTime, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    if (group) keepGroupOnSend(tx, facts.decisionRef, facts.decisionRaw, offer.index, group.group);
    return {
      ok: true,
      value: {
        to: app.email,
        course: entry.name,
        term: facts.term.round.label,
        message: app.result.message,
        wording: settings.outcomeWording.accept ?? null,
        firstName: firstNameOf(app.displayName),
        offer: days.days,
        chaseRef,
        appRef: facts.appRef,
        decisionRef: facts.decisionRef,
        claim: `claims.t${moreTime.length}`,
        day: replyBy,
      },
    };
  });
  if (!planned.ok) return planned;
  const plan = planned.value;
  const label = formatRunStartShort(plan.day) ?? plan.day;
  return { ok: true, value: { replyBy: label, ...(await deliverMoreTime(db, actor, termId, intakeId, uid, plan, label)) } };
}

/** Whether what a more-time email is for still stands: the person's day is still this one, and the offer still waits for them. */
function moreTimeStands(plan: Pick<Planned, "appRef" | "decisionRef" | "day">): StillStands {
  return async (tx) => {
    const [appSnap, decisionSnap] = await Promise.all([tx.get(plan.appRef), tx.get(plan.decisionRef)]);
    if (!appSnap.exists) return false;
    const app = normaliseIntakeApplication(appSnap.id, appSnap.data());
    if (!app || app.result?.replyBy !== plan.day) return false;
    const decision = decisionSnap.exists ? normaliseIntakeDecision(decisionSnap.id, decisionSnap.data()) : null;
    return offerAwaitingAnswer(app, decision) !== null;
  };
}

/** The email of a day given, once, behind its claim. Never throws. */
async function deliverMoreTime(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  plan: Planned,
  label: string,
): Promise<{ emailed: boolean; why: string | null }> {
  if (!plan.to) return { emailed: false, why: "their application has no address" };
  let went = false;
  try {
    const claim = await claimEmailResult(db, plan.chaseRef, plan.claim, new Date(), moreTimeStands(plan));
    if (claim === "changed") return { emailed: false, why: "their offer has changed since" };
    if (claim === "taken") return { emailed: false, why: "it is being sent already, or has gone" };
    const result = await sendIntakeOutcome({
      kind: "accept",
      to: plan.to,
      termId,
      intakeId,
      course: plan.course,
      term: plan.term,
      message: plan.message,
      bookingLink: "",
      otherCourse: "",
      wording: plan.wording,
      actorUid: actor.uid,
      firstName: plan.firstName,
      offer: plan.offer,
      above: moreTimeLine(label),
      chase: "more-time",
    });
    if (result.delivered.length > 0) {
      went = true;
      await finishAfterSend(plan.chaseRef, plan.claim, "went", (err, attempt) =>
        console.error("[intake-chase] the finish of a more-time email could not be written", termId, intakeId, uid, attempt, err),
      );
      return { emailed: true, why: null };
    }
    await releaseEmail(plan.chaseRef, plan.claim);
    return { emailed: false, why: result.suppressed.length > 0 ? "that address is suppressed" : result.held.length > 0 ? "mail is held on this copy of the site" : "no mail went" };
  } catch (err) {
    console.error("[intake-chase] a more-time email did not go", termId, intakeId, uid, mailFailureCodes(err));
    if (went) return { emailed: true, why: null };
    await releaseEmail(plan.chaseRef, plan.claim);
    return { emailed: false, why: "the mail service refused it" };
  }
}
