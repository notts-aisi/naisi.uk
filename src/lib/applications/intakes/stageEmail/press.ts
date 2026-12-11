import "server-only";
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { intakeApplicationUrl } from "@/lib/email/intakeConfirmation";
import { sendIntakeStageEmail, sendIntakeStageTest } from "@/lib/email/intakeStageEmail";
import { DAY_MS, HOUR_MS, NOTICES_PER_DAY, NOTICES_PER_HOUR, noticeSlotsIn, type NoticeWindow } from "@/lib/email/noticeCaps";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { canEmailByStage } from "../access";
import { readerOf } from "../apply/context";
import { MADE_UP_FIRST_NAME, NOT_DELIVERED_SHARED, testAddressFor, type TestTo } from "../testDestination";
import { isIdPart } from "../collections";
import { claimEmail, finishAfterSend, type StillStands } from "../decide/emailMarker";
import { INTAKE_STAGE_EMAILS_COLLECTION } from "../staffCollections";
import { termRefusesWrites } from "../writable";
import type { StageWords } from "./message";
import {
  GROUP_MOVED,
  ALREADY_SENT_USE_MISSED,
  NOBODY_TO_SEND_TO,
  NO_SITE_ADDRESS_STAGE,
  STAGE_SEND_BUDGET_MS,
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
import { claimIsDone, normaliseStageEmail, testIsCurrent, tallyOf, wordsFingerprint } from "./record";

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
 * as missed, which "Send to the n it missed" sends again; a send whose email
 * DID go never releases its claim, whatever happens to its finish write.
 *
 * A SENT RECORD ONLY EVER GOES TO ITS OWN PEOPLE: the ones it planned, with no
 * finished claim, who are still in the group at that moment. Nobody who
 * joined the group since is on it, and the first press is the only one that
 * takes the group as it stands.
 *
 * A PRESS THAT CANNOT FINISH IN THE REQUEST SAYS SO: the loop stops taking new
 * people at `STAGE_SEND_BUDGET_MS` (the clock is passed in so a test can move
 * it) and answers how many are left, which stay on the record as missed.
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

export type TestInput = { group: StageGroup; words: StageWords; draftId: string | null; to?: TestTo };

export async function pressStageTest(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  input: TestInput,
  now: Date = new Date(),
): Promise<Done<{ recordId: string; sentTo: string }> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(actor.uid)) return refuse(404, NOT_FOUND_ERROR);
  if (!intakeApplicationUrl(termId, intakeId)) return refuse(409, NO_SITE_ADDRESS_STAGE);
  // Where it goes: the decider's own address, or the society's shared inbox when they asked for it by the word.
  const where = testAddressFor(input.to ?? "me", actor.email, NO_ADDRESS_FOR_TEST);

  // Who may, whether the term takes writes, who is in the group and which draft is reused, read together BEFORE
  // the test goes, so a decider is not sent a test that the record would then refuse.
  const ahead = await db.runTransaction(async (tx) => {
    const reader = readerOf(db, tx);
    const open = await openStage(db, reader, termId, intakeId, now);
    if (!open || !canEmailByStage(actor, open.access)) return refuse(404, NOT_FOUND_ERROR);
    const draft = input.draftId && isIdPart(input.draftId) ? await tx.get(recordsOf(db).doc(input.draftId)) : null;
    const stored = open.context.stored;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    if (!where.ok) return refuse(where.status, where.error);
    const people = await readPeople(db, reader, open, actor);
    return { ok: true as const, open, first: peopleIn(people, input.group)[0], draft };
  });
  if (!ahead.ok) return ahead;
  if (!where.ok) return refuse(where.status, where.error);
  const { open, first, draft } = ahead;
  if (!first) return refuse(409, NOBODY_TO_TEST_AS);

  // A draft is reused only while it is this intake's and unsent: a sent record is never written over.
  let recordRef = recordsOf(db).doc();
  const read = draft && draft.exists ? normaliseStageEmail(draft.id, draft.data()) : null;
  if (read && read.termId === termId && read.intakeId === intakeId && !read.wasSent) recordRef = recordsOf(db).doc(read.id);

  const sent = await sendIntakeStageTest({
    to: where.address,
    termId,
    intakeId,
    courseName: open.context.entry.name,
    termLabel: open.context.term.round.label,
    subject: input.words.subject,
    body: input.words.body,
    // To the shared inbox the test names nobody: a made-up first name stands in for the first person's.
    firstName: (input.to ?? "me") === "shared" ? MADE_UP_FIRST_NAME : first.firstName,
    madeUpName: (input.to ?? "me") === "shared",
    recordId: recordRef.id,
    actorUid: actor.uid,
  });
  if (sent.delivered.length === 0) return refuse(409, (input.to ?? "me") === "shared" ? NOT_DELIVERED_SHARED : TEST_NOT_DELIVERED);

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
    const test = { byUid: actor.uid, at: now, fingerprint: wordsFingerprint(input.words, input.group), to: input.to ?? "me" };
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
    return { ok: true, value: { recordId: recordRef.id, sentTo: where.address } };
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
  /** Not reached because the press ran out of time: still on the record as missed. */
  left: number;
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
  clock: () => number = () => Date.now(),
): Promise<Done<SendReceipt> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(actor.uid) || !isIdPart(input.recordId)) return refuse(404, NOT_FOUND_ERROR);
  const recordRef = recordsOf(db).doc(input.recordId);
  if (!intakeApplicationUrl(termId, intakeId)) return refuse(409, NO_SITE_ADDRESS_STAGE);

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
      if (record.wasSent && record.group === null) return refuse(409, RECORD_UNREADABLE);
      // The test is of one group's first person: it binds the group, here on the server and not only on the screen.
      if (record.group !== input.group) return refuse(409, GROUP_MOVED);
      // The test has to be of exactly these words, for this group, as the record holds them now.
      if (!testIsCurrent(record, input.words, input.group) || record.subject !== input.words.subject || record.body !== input.words.body) {
        return refuse(409, SEND_TEST_FIRST);
      }
      // A sent record only ever goes to its own people. A first press is the group as it stands now.
      if (record.wasSent && input.only !== "missed") return refuse(409, ALREADY_SENT_USE_MISSED);

      // THE GROUP, AT THIS MOMENT.
      const people = await readPeople(db, reader, open, actor);
      const members = peopleIn(people, input.group);
      const theirs = new Set(record.recipientUids);
      const recipients = members.filter((person) => {
        if (isDone(record, person.uid)) return false;
        // Somebody who has joined the group since the first press, or left it, is not this record's.
        return record.wasSent ? theirs.has(person.uid) : true;
      });
      if (recipients.length === 0) {
        if (!record.wasSent) return refuse(409, NOBODY_TO_SEND_TO);
        return { ok: true, value: { recordId: record.id, courseName: open.context.entry.name, termLabel: open.context.term.round.label, words: input.words, recipients: [] } };
      }
      if (recipients.length > STAGE_EMAIL_LIMITS.maxRecipients) return refuse(400, overTheCeiling(recipients.length));

      // THE CAPS: both windows or neither, claimed only because somebody will be emailed, and only by the first press:
      // "Send to the n it missed" was counted when the message first went, and emails nobody twice.
      if (!record.wasSent) {
        let slots;
        try {
          slots = await noticeSlotsIn(tx, db, { windows: stageWindows(termId, intakeId, input.group, actor.uid), noun: "emails" });
        } catch (err) {
          console.error("[intake-stage-email] the throttle could not be read", termId, intakeId, err);
          return refuse(500, THROTTLE_UNREADABLE);
        }
        if (slots.refusal) return { ok: false, status: 429, error: slots.refusal.refusal ?? THROTTLE_UNREADABLE, retryAfterSeconds: slots.refusal.retryAfterSeconds };
        slots.write();
      }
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
  let left = 0;
  const startedAt = clock();
  // One at a time: every claim and every finished marker is a write to the one record, which is not a
  // document to write to from several places at once, and three hundred emails still fit in a request.
  for (const [at, person] of plan.recipients.entries()) {
    // A press that cannot finish inside the request says so: it stops taking new people at the budget, and the
    // people it did not reach stay on the record as missed.
    if (clock() - startedAt >= STAGE_SEND_BUDGET_MS) {
      left = plan.recipients.length - at;
      break;
    }
    const path = `claims.${person.uid}`;
    try {
      // The claim asks, inside its own transaction, that the person is still on the record's recipients: an account
      // deleted since the plan was made has been taken off it, and is neither emailed nor written back onto it.
      const stillThere: StillStands = async (_tx, data) => Array.isArray(data.recipientUids) && data.recipientUids.includes(person.uid);
      if (!(await claimEmail(db, recordRef, path, new Date(), stillThere))) {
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
        // It went. Whatever happens to the finish write, this person is never counted as failed or released.
        await finishSent(recordRef, path, "went", plan.recordId, person.uid);
        tally.sent += 1;
      } else {
        // Kept back by the suppression list (or a copy of the site that may not write to the address): nothing to retry.
        await finishSent(recordRef, path, "held", plan.recordId, person.uid);
        tally.held += 1;
      }
    } catch (err) {
      // An account id, never an address.
      console.error("[intake-stage-email] an email did not go", plan.recordId, person.uid, mailFailureCodes(err));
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
  return { ok: true, value: { recordId: plan.recordId, planned: plan.recipients.length, ...tally, left, totalSent, totalMissed } };
}

/**
 * Mark a claim as gone (or held) BEFORE its finish write, then finish it, each write tried twice on its own. A claim
 * so marked is never taken over and never counted as missed, so if a write still fails the person is not emailed
 * again: it is logged by account id and the claim stays.
 */
function finishSent(ref: DocumentReference, path: string, outcome: "went" | "held", recordId: string, uid: string): Promise<void> {
  return finishAfterSend(ref, path, outcome, (err, attempt) =>
    console.error("[intake-stage-email] the finish of a sent email could not be written", recordId, uid, attempt, err),
  );
}

function isDone(record: { claims: Record<string, { doneAt: Date | null; outcome: "held" | "went" | null }> }, uid: string): boolean {
  return claimIsDone(own(record.claims, uid));
}
