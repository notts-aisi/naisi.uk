import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { sendIntakeStageEmail, sendIntakeStageTest } from "@/lib/email/intakeStageEmail";
import { DAY_MS, HOUR_MS, NOTICES_PER_DAY, NOTICES_PER_HOUR, noticeSlotsIn, type NoticeWindow } from "@/lib/email/noticeCaps";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { canEmailByStage } from "../access";
import { readerOf } from "../apply/context";
import { isIdPart } from "../collections";
import { claimEmail, finishEmail } from "../decide/emailMarker";
import { INTAKE_STAGE_EMAILS_COLLECTION } from "../staffCollections";
import { termRefusesWrites } from "../writable";
import type { StageWords } from "./message";
import {
  GROUP_MOVED,
  NOBODY_TO_SEND_TO,
  NOBODY_TO_TEST_AS,
  NOT_FOUND_ERROR,
  NO_ADDRESS_FOR_TEST,
  NO_SUCH_RECORD,
  RECORD_UNREADABLE,
  SEND_TEST_FIRST,
  STAGE_EMAIL_LIMITS,
  TEST_NOT_DELIVERED,
  THROTTLE_UNREADABLE,
  overTheCeiling,
  tooManyForNow,
  type StageGroup,
} from "./model";
import { openStage, peopleIn, readPeople, type StagePerson } from "./read";
import { normaliseStageEmail, testIsCurrent, tallyOf, wordsFingerprint } from "./record";

/**
 * TESTING AN EMAIL BY STAGE ON YOURSELF, AND SENDING IT.
 *
 * ## The test
 *
 * The message goes to the DECIDER'S OWN address, from their session, as the
 * first person of the group would get it (their name, their link), with its
 * subject marked as a test, and to nobody else. Only when it was delivered is
 * it recorded, in a transaction that asks again who may: the stage email's
 * record gets the words and a fingerprint of them (`test`). A record is made
 * on the first test and reused by later ones, until it is sent.
 *
 * ## The send
 *
 * ONE TRANSACTION PLANS IT. Inside it: whether the term takes writes, whether
 * the caller is a decider of THIS intake (`canEmailByStage`, from the term
 * that transaction read), whether the test on the record is of exactly these
 * words, who is in the group AT THAT MOMENT (never the list a page showed),
 * whether it is over the ceiling, and the notice lane's durable caps (3 an
 * hour per sender and group, 10 a day per group), claimed together and only
 * when somebody will be emailed. It stamps the record and names the people it
 * is about to reach.
 *
 * THE EMAILS GO AFTER THE COMMIT, each behind its own claimed marker on the
 * record (`claims.<uid>`, the same mechanism a decision's email uses,
 * `../decide/emailMarker.ts`): the claim succeeds for one caller only, a
 * finished claim is never taken again, and one older than any press can live
 * is taken over, so a retry and a second press cannot email anybody twice for
 * the same record. A send that did not go releases its claim and is counted
 * as missed, which "Send to the n it missed" sends again.
 *
 * STAFF ONLY: it names the stage emails' collection.
 */

export type Refusal = { ok: false; status: 400 | 404 | 409 | 429 | 500; error: string; retryAfterSeconds?: number };
export type Done<T> = { ok: true; value: T };

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

const recordsOf = (db: Firestore) => db.collection(INTAKE_STAGE_EMAILS_COLLECTION);

// ---------------------------------------------------------------------------
// The test
// ---------------------------------------------------------------------------

export type TestInput = { group: StageGroup; words: StageWords; draftId: string | null };

export async function pressStageTest(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  input: TestInput,
  now: Date = new Date(),
): Promise<Done<{ recordId: string; sentTo: string }> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(actor.uid)) return refuse(404, NOT_FOUND_ERROR);
  const reader = readerOf(db);
  const open = await openStage(db, reader, termId, intakeId, now);
  if (!open || !canEmailByStage(actor, open.access)) return refuse(404, NOT_FOUND_ERROR);
  const to = (actor.email ?? "").trim();
  if (!to) return refuse(409, NO_ADDRESS_FOR_TEST);
  const people = await readPeople(db, reader, open, actor);
  const first = peopleIn(people, input.group)[0];
  if (!first) return refuse(409, NOBODY_TO_TEST_AS);

  // A draft is reused only while it is this intake's and unsent: a sent record is never written over.
  let recordRef = recordsOf(db).doc();
  if (input.draftId && isIdPart(input.draftId)) {
    const found = await recordsOf(db).doc(input.draftId).get();
    const read = found.exists ? normaliseStageEmail(found.id, found.data()) : null;
    if (read && read.termId === termId && read.intakeId === intakeId && !read.wasSent) recordRef = recordsOf(db).doc(input.draftId);
  }

  const sent = await sendIntakeStageTest({
    to,
    termId,
    intakeId,
    courseName: open.context.entry.name,
    termLabel: open.context.term.round.label,
    subject: input.words.subject,
    body: input.words.body,
    firstName: first.firstName,
    recordId: recordRef.id,
    actorUid: actor.uid,
  });
  if (sent.delivered.length === 0) return refuse(409, TEST_NOT_DELIVERED);

  return db.runTransaction(async (tx): Promise<Done<{ recordId: string; sentTo: string }> | Refusal> => {
    const again = await openStage(db, readerOf(db, tx), termId, intakeId, now);
    if (!again || !canEmailByStage(actor, again.access)) return refuse(404, NOT_FOUND_ERROR);
    const snap = await tx.get(recordRef);
    const stored = again.context.stored;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const existing = snap.exists ? normaliseStageEmail(snap.id, snap.data()) : null;
    if (snap.exists && (!existing || existing.termId !== termId || existing.intakeId !== intakeId || existing.wasSent)) {
      return refuse(409, NO_SUCH_RECORD);
    }
    const test = { byUid: actor.uid, at: now, fingerprint: wordsFingerprint(input.words) };
    if (existing) {
      tx.update(recordRef, { group: input.group, subject: input.words.subject, body: input.words.body, test, updatedAt: FieldValue.serverTimestamp() });
    } else {
      tx.set(recordRef, {
        termId,
        intakeId,
        group: input.group,
        subject: input.words.subject,
        body: input.words.body,
        test,
        sentByUid: null,
        sentAt: null,
        sentCount: 0,
        recipientUids: [],
        claims: {},
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return { ok: true, value: { recordId: recordRef.id, sentTo: to } };
  });
}

// ---------------------------------------------------------------------------
// The send
// ---------------------------------------------------------------------------

export type SendInput = { recordId: string; group: StageGroup; words: StageWords; only: "all" | "missed" };

type Plan = {
  recordId: string;
  courseName: string;
  termLabel: string;
  words: StageWords;
  recipients: StagePerson[];
};

export type SendReceipt = {
  recordId: string;
  /** Who this press set out to email. */
  planned: number;
  sent: number;
  /** Kept back by the suppression list. */
  held: number;
  /** Did not go, and can be sent again. */
  failed: number;
  /** Already claimed by another press a moment ago. */
  skipped: number;
  /** On the whole record: gone, and not gone. */
  totalSent: number;
  totalMissed: number;
};

/** The two windows a press claims. */
export function stageWindows(termId: string, intakeId: string, group: StageGroup, senderUid: string): NoticeWindow[] {
  const audience = `${termId}__${intakeId}__${group}`;
  return [
    { key: `intakestage__${audience}__${senderUid}`, limit: NOTICES_PER_HOUR, windowMs: HOUR_MS, refusal: tooManyForNow(true) },
    { key: `intakestageday__${audience}`, limit: NOTICES_PER_DAY, windowMs: DAY_MS, refusal: tooManyForNow(false) },
  ];
}

export async function pressStageSend(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  input: SendInput,
  now: Date = new Date(),
): Promise<Done<SendReceipt> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(actor.uid) || !isIdPart(input.recordId)) return refuse(404, NOT_FOUND_ERROR);
  const recordRef = recordsOf(db).doc(input.recordId);

  let planned: Done<Plan> | Refusal;
  try {
    planned = await db.runTransaction(async (tx): Promise<Done<Plan> | Refusal> => {
      const reader = readerOf(db, tx);
      const open = await openStage(db, reader, termId, intakeId, now);
      // WHO MAY, from the term this transaction read: a decider of this intake.
      if (!open || !canEmailByStage(actor, open.access)) return refuse(404, NOT_FOUND_ERROR);
      const snap = await tx.get(recordRef);
      const stored = open.context.stored;
      const closed = termRefusesWrites(stored);
      if (closed) return refuse(409, closed);
      const record = snap.exists ? normaliseStageEmail(snap.id, snap.data()) : null;
      if (!record || record.termId !== termId || record.intakeId !== intakeId) return refuse(404, NO_SUCH_RECORD);
      if (record.wasSent) {
        if (record.group === null) return refuse(409, RECORD_UNREADABLE);
        if (record.group !== input.group) return refuse(409, GROUP_MOVED);
      }
      // The test has to be of exactly these words, as the record holds them now.
      if (!testIsCurrent(record, input.words) || record.subject !== input.words.subject || record.body !== input.words.body) {
        return refuse(409, SEND_TEST_FIRST);
      }

      // THE GROUP, AT THIS MOMENT.
      const people = await readPeople(db, reader, open, actor);
      const members = peopleIn(people, input.group);
      const recipients = members.filter((person) => {
        const done = isDone(record, person.uid);
        if (done) return false;
        return input.only === "missed" ? record.recipientUids.includes(person.uid) : true;
      });
      if (recipients.length === 0) {
        if (!record.wasSent) return refuse(409, NOBODY_TO_SEND_TO);
        return { ok: true, value: { recordId: record.id, courseName: open.context.entry.name, termLabel: open.context.term.round.label, words: input.words, recipients: [] } };
      }
      if (recipients.length > STAGE_EMAIL_LIMITS.maxRecipients) return refuse(400, overTheCeiling(recipients.length));

      // THE CAPS: both windows or neither, claimed only because somebody will be emailed.
      let slots;
      try {
        slots = await noticeSlotsIn(tx, db, { windows: stageWindows(termId, intakeId, input.group, actor.uid), noun: "emails" });
      } catch (err) {
        console.error("[intake-stage-email] the throttle could not be read", termId, intakeId, err);
        return refuse(500, THROTTLE_UNREADABLE);
      }
      if (slots.refusal) return { ok: false, status: 429, error: slots.refusal.refusal ?? THROTTLE_UNREADABLE, retryAfterSeconds: slots.refusal.retryAfterSeconds };

      slots.write();
      tx.update(recordRef, {
        group: input.group,
        recipientUids: FieldValue.arrayUnion(...recipients.map((person) => person.uid)),
        ...(record.wasSent ? {} : { sentByUid: actor.uid, sentAt: now }),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { ok: true, value: { recordId: record.id, courseName: open.context.entry.name, termLabel: open.context.term.round.label, words: input.words, recipients } };
    });
  } catch (err) {
    console.error("[intake-stage-email] the send could not be planned", termId, intakeId, err);
    return refuse(500, "We could not send that. Try again in a moment.");
  }
  if (!planned.ok) return planned;
  const plan = planned.value;

  // THE EMAILS, after the commit, each behind its own claim on the record.
  const tally = { sent: 0, held: 0, failed: 0, skipped: 0 };
  // One at a time: every claim and every finished marker is a write to the one record, which is not a
  // document to write to from several places at once, and three hundred emails still fit in a request.
  for (const person of plan.recipients) {
    const path = `claims.${person.uid}`;
    try {
      if (!(await claimEmail(db, recordRef, path))) {
        tally.skipped += 1;
        continue;
      }
      const result = await sendIntakeStageEmail({
        to: person.to,
        termId,
        intakeId,
        courseName: plan.courseName,
        termLabel: plan.termLabel,
        subject: plan.words.subject,
        body: plan.words.body,
        firstName: person.firstName,
        recordId: plan.recordId,
        actorUid: actor.uid,
      });
      if (result.delivered.length > 0) {
        await finishEmail(recordRef, path);
        tally.sent += 1;
      } else {
        // Kept back by the suppression list (or a copy of the site that may not write to the address): nothing to retry.
        await recordRef.update({ [`${path}.outcome`]: "held" });
        await finishEmail(recordRef, path);
        tally.held += 1;
      }
    } catch (err) {
      // An account id, never an address.
      console.error("[intake-stage-email] an email did not go", plan.recordId, person.uid, err);
      tally.failed += 1;
      await recordRef
        .update({ [`${path}.claimedAt`]: FieldValue.delete(), [`${path}.failedAt`]: FieldValue.serverTimestamp() })
        .catch(() => undefined);
    }
  }

  // What the record now says, for the screen and for the list.
  let totalSent = tally.sent;
  let totalMissed = tally.failed;
  try {
    const after = await recordRef.get();
    const read = after.exists ? normaliseStageEmail(after.id, after.data()) : null;
    if (read) {
      const standing = tallyOf(read);
      totalSent = standing.sent;
      totalMissed = standing.missed;
      await recordRef.update({ sentCount: standing.sent, updatedAt: FieldValue.serverTimestamp() });
    }
  } catch (err) {
    console.error("[intake-stage-email] the record's count could not be written", plan.recordId, err);
  }
  return { ok: true, value: { recordId: plan.recordId, planned: plan.recipients.length, ...tally, totalSent, totalMissed } };
}

function isDone(record: { claims: Record<string, { doneAt: Date | null }> }, uid: string): boolean {
  return Boolean(own(record.claims, uid)?.doneAt);
}
