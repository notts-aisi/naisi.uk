import "server-only";
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { sendIntakeOutcome } from "@/lib/email/intakeOutcome";
import {
  OFFER_REMINDERS_MOST,
  OFFER_REMINDER_KIND,
  normalizeOfferReminder,
  remindersHad,
} from "@/lib/firestore/offerReminders";
import { formRef } from "../../repo";
import { offerPromise, type OfferDays } from "../apply/offerDays";
import { isIdPart } from "../collections";
import { roleOnIntake } from "../access";
import { loadWorld, readRoleOnIntake } from "../review/world";
import { termRefusesWrites } from "../writable";
import { REMIND_WINDOWS, offerAwaitingAnswer, remindEveryoneAt } from "./chase";
import { normaliseIntakeApplication } from "../apply/normalise";
import { normaliseIntakeDecision } from "../review/decision";
import { readChaseFacts, type ChaseFacts } from "./chaseFacts";
import { readWaiting, remindCandidates } from "./chaseRead";
import { groupAnswersReached } from "./groupChase";
import { emailLogOnce } from "./lastEmailed";
import { remindGroupAnswer } from "./groupRemind";
import { openGroupAsksOn } from "../apply/groupAskStore";
import { JUST_REMINDED, NOT_WAITING_FOR_AN_ANSWER, NO_PROMISED_DAY, REMINDED_THE_MOST } from "./chaseWords";
import { CLAIM_MS } from "./emailMarker";
import { NOT_FOUND_ERROR, testFirst } from "./model";
import { chaseGroupNow, groupOfferDays, keepGroupOnSend } from "./offerGroup";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { firstNameOf } from "./sendOne";
import type { Done, Refusal } from "./store";
import { OFFER_REMINDER_LINE, OUTCOME_KIND_LABEL } from "./words";
import { SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE } from "../certificateRuleWords";
import { offersWaitForCertificateRule } from "../offerHold";

/**
 * REMIND: AN OFFER NOBODY HAS ANSWERED, SENT AGAIN TO ONE PERSON, with one
 * line above it: "A reminder: we haven’t had your answer yet." (approved).
 *
 * THE OFFER AS ITS SEND STORED IT. It is drawn as a first send draws it, from
 * today's words, with the days this offer named: when week 1 starts, the day
 * their group was promised by, and the day to reply by on their own result
 * (the one sent, or a later one given since). A day to reply by that has
 * passed is KEPT, as the email says it ("The date stays …"); a promised day
 * for the group that has passed refuses (`groupsDayGone`), as every new offer
 * is refused. A place that NAMES A GROUP is sent again with that group as its
 * send kept it and never asked a promised day; once that group has closed it
 * is refused (`offerGroupGoneNoChase`). The Accepted email's test must be
 * current for this intake, as for a first send. Nothing about the offer changes: no day moves, nothing
 * lapses.
 *
 * AT MOST THREE FOR ONE OFFER, counted on the offer's chase record
 * (`courseNudges/offerremind__{run}__{uid}__{send}`,
 * `src/lib/firestore/offerReminders.ts`). A later offer to the same person is
 * another send, so another record and its own count. A single Remind has no
 * rule about hours: only the cap.
 *
 * THE CLAIM, as a reminder by hand's (`src/lib/courses/groupWeekWork/remind.ts`):
 * one transaction asks everything above and claims the record before the
 * email goes, so two presses send one email (the second within the claim's
 * life is refused). An email that went is counted, with who pressed and when,
 * and its claim is never let go; one that did not go gives its claim back and
 * is not counted. Between the claim and the email the application and the
 * decision are read once more: an offer answered, withdrawn or ended in the
 * meantime gives its claim back and is not reminded.
 *
 * Who may: an admin or the intake's lead, never on their own application,
 * asked again in the transaction (`./chaseFacts.ts`). A view-as session is
 * refused by the route before anything is read.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/** What a press came to: whether the email went, why not when it did not, and how many reminders the offer has had. */
export type Reminded = { emailed: boolean; why: string | null; reminders: number };

/** What the email is drawn with, read inside the claim's transaction. */
type Planned = {
  to: string;
  course: string;
  term: string;
  message: string;
  wording: { subject: string; body: string } | null;
  firstName: string;
  offer: OfferDays;
  chaseRef: DocumentReference;
  had: number;
  /** The person's application and their decision, read again at the send. */
  appRef: DocumentReference;
  decisionRef: DocumentReference;
  /** Which send of the decision the claim is for. */
  send: string;
};

/**
 * The days a chase sends the offer again with: this offer's own, its day to reply by `replyBy`, refused once its
 * group's day has gone. A place that NAMES A GROUP promises no day, so it is never refused for one: it goes with its
 * group as its send kept it (`groupOfferDays`).
 */
export function chaseDays(
  offer: Pick<ChaseFacts["offer"], "groupsBy" | "week1" | "group">,
  replyBy: string | null,
  todayKey: string,
): { ok: true; days: OfferDays } | { ok: false; error: string } {
  if (offer.group) return { ok: true, days: groupOfferDays(offer.group, offer.week1, replyBy) };
  if (!offer.groupsBy) return { ok: false, error: NO_PROMISED_DAY };
  return offerPromise({ week1: offer.week1, groupsGoOutOn: offer.groupsBy, replyBy }, todayKey);
}

export async function remindOffer(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
): Promise<Done<Reminded> | Refusal> {
  const planned = await db.runTransaction(async (tx): Promise<Done<Planned> | Refusal> => {
    const read = await readChaseFacts(db, tx, actor, termId, intakeId, uid);
    if (!read.ok) return read;
    const { facts, offer, runId, chaseRef, record } = read.value;
    const { app, entry, settings } = facts;
    if (!app?.result) return refuse(409, NOT_WAITING_FOR_AN_ANSWER);
    // A REMINDER IS THE OFFER'S EMAIL with a line above it, so it is held while offers are (`../offerHold.ts`): asked
    // after who may, before the claim is written.
    if (offersWaitForCertificateRule()) return refuse(409, SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE);
    if (!settings || !outcomeTestIsCurrent("accept", settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL.accept));
    // A place that names a group is sent again with its group as it is now, and not once it has closed.
    const group = offer.group ? await chaseGroupNow(tx, db, runId, offer.group, now) : null;
    if (group && !group.ok) return refuse(409, group.error);
    const days = chaseDays({ ...offer, group: group ? group.group : null }, offer.replyBy, londonDateKey(now));
    if (!days.ok) return refuse(409, days.error);
    const had = remindersHad(record);
    if (had >= OFFER_REMINDERS_MOST) return refuse(409, REMINDED_THE_MOST);
    if (record?.claimedAt && now.getTime() - record.claimedAt.getTime() <= CLAIM_MS) return refuse(409, JUST_REMINDED);
    // The claim, with what the record is about: never an address, never a word of the email.
    tx.set(
      chaseRef,
      {
        kind: OFFER_REMINDER_KIND,
        termId,
        intakeId,
        runId,
        uid,
        send: offer.send,
        claimedAt: now,
        claimedByUid: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      },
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
        had,
        appRef: facts.appRef,
        decisionRef: facts.decisionRef,
        send: offer.send,
      },
    };
  });
  if (!planned.ok) return planned;
  // ASKED AGAIN AT THE SEND, as a more time's claim asks it: an offer answered, withdrawn or ended since the claim (or
  // replaced by another send) is not reminded. Its claim is given back, nothing is sent and nothing is counted.
  if (!(await stillWaits(planned.value))) {
    await letClaimGo(planned.value.chaseRef, termId, intakeId, uid);
    return refuse(409, NOT_WAITING_FOR_AN_ANSWER);
  }
  return { ok: true, value: await deliverReminder(db, actor, termId, intakeId, uid, planned.value, now) };
}

/** Whether the offer a reminder was claimed for still waits for this person's answer, read again. */
async function stillWaits(plan: Pick<Planned, "appRef" | "decisionRef" | "send">): Promise<boolean> {
  try {
    const [appSnap, decisionSnap] = await Promise.all([plan.appRef.get(), plan.decisionRef.get()]);
    const app = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    const decision = decisionSnap.exists ? normaliseIntakeDecision(decisionSnap.id, decisionSnap.data()) : null;
    return offerAwaitingAnswer(app, decision)?.send === plan.send;
  } catch (err) {
    console.error("[intake-chase] could not read the offer again before a reminder", err);
    return false;
  }
}

/** Give a reminder's claim back, so the press can be made again. Never throws. */
async function letClaimGo(ref: DocumentReference, termId: string, intakeId: string, uid: string): Promise<void> {
  await ref.update({ claimedAt: FieldValue.delete() }).catch((err) => console.error("[intake-chase] could not let a reminder's claim go", termId, intakeId, uid, err));
}

/** The email of a claimed reminder, once. Never throws: a failure gives the claim back and says why. */
async function deliverReminder(db: Firestore, actor: SessionUser, termId: string, intakeId: string, uid: string, plan: Planned, now: Date): Promise<Reminded> {
  const letGo = () => letClaimGo(plan.chaseRef, termId, intakeId, uid);
  if (!plan.to) {
    await letGo();
    return { emailed: false, why: "their application has no address", reminders: plan.had };
  }
  let result: Awaited<ReturnType<typeof sendIntakeOutcome>>;
  try {
    result = await sendIntakeOutcome({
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
      above: OFFER_REMINDER_LINE,
      chase: "reminder",
    });
  } catch (err) {
    // An account id, never an address.
    console.error("[intake-chase] a reminder did not go", termId, intakeId, uid, mailFailureCodes(err));
    await letGo();
    return { emailed: false, why: "the mail service refused it", reminders: plan.had };
  }
  if (result.delivered.length === 0) {
    await letGo();
    return { emailed: false, why: result.suppressed.length > 0 ? "that address is suppressed" : result.held.length > 0 ? "mail is held on this copy of the site" : "no mail went", reminders: plan.had };
  }
  // It went: counted, with who pressed and when, and its claim kept, whatever happens to this write.
  try {
    const had = await db.runTransaction(async (tx) => {
      const snap = await tx.get(plan.chaseRef);
      const record = normalizeOfferReminder((snap.data() ?? {}) as Record<string, unknown>);
      const reminders = [...record.reminders.map((each) => ({ at: each.at, byUid: each.byUid })), { at: now, byUid: actor.uid }].slice(0, OFFER_REMINDERS_MOST);
      const count = Math.min(remindersHad(record) + 1, OFFER_REMINDERS_MOST);
      tx.set(plan.chaseRef, { count, at: now, byUid: actor.uid, reminders, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return count;
    });
    return { emailed: true, why: null, reminders: had };
  } catch (err) {
    console.error("[intake-chase] the record of a reminder that went could not be written", termId, intakeId, uid, err);
    return { emailed: true, why: null, reminders: plan.had + 1 };
  }
}

// ---------------------------------------------------------------------------
// Remind everyone who hasn't answered
// ---------------------------------------------------------------------------

/** The sentence a press is refused with when the number it would email is not the one the dialog showed. */
export const COUNT_CHANGED = "The number of people this reminder emails has changed. Reload the page to see who it reaches now.";

/** What one press of "Remind everyone" came to, in counts. */
export type RemindedEveryone = { emailed: number; failed: number; skipped: number };

/**
 * "REMIND EVERYONE WHO HASN'T ANSWERED" COUNTS GROUP ANSWERS TOO: everybody waiting for their group answer
 * (`./groupWaiting.ts`), by the same hours from the email log, their own cap of three for their group email, an ask
 * for a different group open left out, and anybody moved since they were told; each sent what a group Remind sends
 * them, through its own claim (`remindGroupAnswer`). While the group email's test is not current they are all left
 * out and the press goes for the rest (`groupAnswersReached`). The Accepted email's test is asked only of a press that
 * reaches somebody about their place. The count it is held to is of PEOPLE, both kinds.
 *
 * "REMIND EVERYONE WHO HASN'T ANSWERED": every person on this intake whose ordinary offer waits for their answer, the
 * reader's own left out, less anybody whose last email of any kind is within the chosen hours, less anybody with 3
 * reminders for this offer, less anybody whose promised day for the group has passed. EVERYTHING IS READ AGAIN: the
 * intake, the records and the email log; if the number it reaches now is not `emails` (what the dialog showed), it is
 * refused with `COUNT_CHANGED`. Then each person gets exactly what Remind sends them, through Remind's own claim and
 * cap (`remindOffer`), so a person reminded a moment ago by somebody else is skipped, never emailed twice.
 */
export async function remindEveryone(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  input: { hours: number; emails: number },
  now: Date = new Date(),
): Promise<Done<RemindedEveryone> | Refusal> {
  if (!isIdPart(intakeId) || !(REMIND_WINDOWS as readonly number[]).includes(input.hours)) return refuse(404, NOT_FOUND_ERROR);
  // The role is asked of the term alone, BEFORE the intake's applications, reviews, decisions and rankings are read.
  const opened = await readRoleOnIntake(db, actor, termId, intakeId);
  if (!opened || (opened.role !== "admin" && opened.role !== "lead")) return refuse(404, NOT_FOUND_ERROR);
  const termSnap = await formRef(db, termId).get();
  const closed = termSnap.exists ? termRefusesWrites(termSnap.data()) : null;
  if (closed) return refuse(409, closed);
  const world = await loadWorld(db, termId, intakeId, now);
  if (!world) return refuse(404, NOT_FOUND_ERROR);
  const role = roleOnIntake(actor, world.access);
  if (role !== "admin" && role !== "lead") return refuse(404, NOT_FOUND_ERROR);
  const waiting = await readWaiting(db, actor, world);
  // Anybody with an ask for a different group open is left out, as the dialog said.
  const asking = await openGroupAsksOn(db, world.context.entry.runId ?? null, waiting.map((each) => each.app.uid));
  const log = emailLogOnce(db, now);
  const candidates = await remindCandidates(db, waiting, now, new Set(asking.keys()), log);
  const { reached } = remindEveryoneAt(candidates, input.hours, now);
  // A press that reaches anybody about their place is held while offers are, as each Remind is; group answers alone go.
  if (reached.length > 0 && offersWaitForCertificateRule()) return refuse(409, SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE);
  if (reached.length > 0 && (!world.settings || !outcomeTestIsCurrent("accept", world.settings))) return refuse(409, testFirst(OUTCOME_KIND_LABEL.accept));
  // Everybody waiting for their group answer, by the same rule: left out, never refused, while the group email's test is not current.
  const groupReached = await groupAnswersReached(db, actor, world, input.hours, now, log);
  if (reached.length + groupReached.length !== input.emails) return refuse(409, COUNT_CHANGED);
  const tally: RemindedEveryone = { emailed: 0, failed: 0, skipped: 0 };
  // One at a time: each is its own claim, and a press of this size is a handful of people.
  for (const person of reached) {
    const done = await remindOffer(db, actor, termId, intakeId, person.uid, now);
    if (!done.ok) tally.skipped += 1;
    else if (done.value.emailed) tally.emailed += 1;
    else tally.failed += 1;
  }
  for (const person of groupReached) {
    const done = await remindGroupAnswer(db, actor, termId, intakeId, person.uid, now);
    if (!done.ok) tally.skipped += 1;
    else if (done.value.emailed) tally.emailed += 1;
    else tally.failed += 1;
  }
  return { ok: true, value: tally };
}
