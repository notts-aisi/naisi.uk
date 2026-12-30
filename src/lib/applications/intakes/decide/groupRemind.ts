import "server-only";
import { FieldValue, type DocumentReference, type DocumentSnapshot, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { groupAnswerCourseName, groupAnswerFactsOf, groupAnswerFingerprint, publishTestId } from "@/lib/courses/allocationPublish";
import { composeGroupAnswerEmail } from "@/lib/courses/sendGroups/answerEmail";
import { sendGroupReminder } from "@/lib/email/groupReminder";
import { courseEnrolmentId, movedSinceTold, normalizeCourseEnrolment, placementIsTold, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { resolveSessions, sessionRange } from "@/lib/courses/sessions";
import {
  GROUP_REMINDERS_MOST,
  GROUP_REMINDER_KIND,
  groupReminderId,
  groupToldKey,
  normalizeGroupReminder,
  type GroupReminderDoc,
} from "@/lib/firestore/groupReminders";
import { OFFER_REMINDERS_COLLECTION, remindersHad } from "@/lib/firestore/offerReminders";
import type { Block } from "@/lib/firestore/newsletterBlocks";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { isId } from "../../keys";
import { formRef } from "../../repo";
import { canDecide } from "../access";
import { readerOf } from "../apply/context";
import { openGroupAsksOn, openOwnAskIn } from "../apply/groupAskStore";
import { isReviewable, type IntakeApplicationDoc } from "../apply/model";
import { normaliseIntakeApplication } from "../apply/normalise";
import { weekOneFirst } from "../apply/offerDays";
import { isIdPart } from "../collections";
import type { World } from "../review/world";
import { testAddressFor } from "../testDestination";
import { ASK_REFUSAL as WHEN_FREE_REFUSAL } from "../whenFree/words";
import { termRefusesWrites } from "../writable";
import { didNotGoWhy, JUST_REMINDED } from "./chaseWords";
import { CLAIM_MS } from "./emailMarker";
import { readDecisionFacts } from "./facts";
import {
  ASK_OPEN_NO_REMIND,
  GROUP_EMAIL_TEST_FIRST,
  GROUP_EMAIL_UNWRITTEN,
  GROUP_MOVED_SINCE_TOLD,
  GROUP_NO_SESSION_LEFT,
  GROUP_REMINDED_THE_MOST,
  GROUP_REMIND_WAITS_FOR_WEEK_ONE,
  NOT_WAITING_FOR_A_GROUP_ANSWER,
} from "./groupChaseWords";
import { waitsForGroupAnswer, type GroupAsked } from "./groupWaiting";
import { NOT_FOUND_ERROR } from "./model";
import type { Reminded } from "./remind";
import type { Done, Refusal } from "./store";

/**
 * REMIND: A GROUP ANSWER NOBODY HAS GIVEN, the group email sent again to one
 * person, with one line above it: "A reminder: we haven’t had your answer
 * yet." (approved for the offer, and for the group email on Wed 30 Dec 2026).
 *
 * THE GROUP EMAIL AS IT NOW READS: written by the email's own composer
 * (`composeGroupAnswerEmail`) from the facts the press writes it from
 * (`groupAnswerFactsOf`, exported by the press's plan for both), with the
 * group they are in NOW and the day to answer by stored on their seat, KEPT
 * even when it has passed (as the offer's reminder keeps its day). Their own
 * page drops "Please answer by" once the day has passed; the email keeps it,
 * as sent. Nothing about the place or the seat changes: no day moves, nothing
 * lapses, and they keep their place either way.
 *
 * WHO IS REMINDED: somebody waiting for their group answer
 * (`waitsForGroupAnswer`: asked by Send groups, not accepted, place held, and
 * no ask of theirs for a different group open, asked only through
 * `openOwnAskIn`). Refused while they were moved on the board since they were
 * told (`movedSinceTold`: Send groups tells them first, with a new told
 * moment and so a new count), while the intake's week 1 has no day (the email
 * names the first session), and while the group email's test to yourself is
 * not of its words as they are now (the reminder is that email with one line
 * above it, so a current test of it covers the reminder, as the Accepted
 * email's test covers an offer's reminder). That test is always to hand: the
 * dialog's own "Send me a test" sends the reminder itself to the presser and
 * records it (`testGroupReminder`), beside Send groups' test of the email.
 *
 * AT MOST THREE FOR ONE GROUP EMAIL, counted on its own record
 * (`courseNudges/groupremind__{run}__{uid}__t{told}`,
 * `src/lib/firestore/groupReminders.ts`), claimed in the transaction that
 * asks everything above, before the email goes: two presses send one email
 * (the second within the claim's life is refused). An email that went is
 * counted, with who pressed and when, and its claim is kept; one that did not
 * go gives its claim back and is not counted. Between the claim and the email
 * the person is asked again: one who answered, gave the place back, asked for
 * a different group or was moved or told again meanwhile gives the claim back
 * and is not reminded.
 *
 * THE PRESS LOCK: this writes no seat and no told stamp (only its own record),
 * so Send groups' press lock is not taken; the question asked again at the send
 * is what keeps a reminder from naming a group a move has just changed.
 *
 * Who may: an admin or the intake's lead, never on their own application,
 * asked again in the transaction (`canDecide`, "Not found" for anybody else).
 * A view-as session is refused by the route before anything is read.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/** What is drawn and sent, read inside the claim's transaction. */
type Planned = {
  to: string;
  email: { subject: string; blocks: Block[] };
  runId: string;
  ref: DocumentReference;
  had: number;
  /** What the seat was when claimed, asked again at the send. */
  seatRef: DocumentReference;
  appRef: DocumentReference;
  groupId: string;
  told: string;
  replyBy: string;
};

/**
 * Whether the run's last test of Send groups was of the group email's words as they are now (`answerWording`, the
 * fingerprint the press asks): the reminder is that email with one line above it, so that test covers it.
 */
export function groupEmailTestIsCurrent(record: Record<string, unknown> | undefined): boolean {
  return (record ?? {}).answerWording === groupAnswerFingerprint();
}

/** A seat as the waiting fact reads it, with whether it is told. */
const answerSeatOf = (seat: CourseEnrolmentDoc | null) => (seat ? { ...seat, told: placementIsTold(seat) } : null);

/** A seat, read and held to its own id: the person's learner's seat on the run, or null. */
function seatAt(snap: DocumentSnapshot, runId: string, uid: string): CourseEnrolmentDoc | null {
  if (!snap.exists) return null;
  const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
  return seat.uid === uid && seat.runId === runId && seat.role === "learner" ? seat : null;
}

/** Where one person's group email's record is. */
function recordRef(db: Firestore, runId: string, uid: string, toldAt: Date): DocumentReference {
  return db.collection(OFFER_REMINDERS_COLLECTION).doc(groupReminderId(runId, uid, toldAt));
}

/** What a reminder of this person's group answer would be, read inside a transaction: refused for anybody it cannot go to. */
type Read = {
  email: { subject: string; blocks: Block[] };
  /** Their own address: the proven one first, as the press writes to it. */
  to: string;
  runId: string;
  had: number;
  claimedAt: Date | null;
  /** The run's last test of the group email is of its words as they are now. */
  tested: boolean;
  seatRef: DocumentReference;
  appRef: DocumentReference;
  groupId: string;
  toldAt: Date;
  replyBy: string;
};

/** The decision's facts as a transaction read them: who may, the term, the entry and the application. */
type Facts = NonNullable<Awaited<ReturnType<typeof readDecisionFacts>>>;

/**
 * Everything a reminder of one person's group answer asks after who may and the term (each caller asks those first,
 * in its own transaction), the same for the reminder and for a test of it: whether they wait (no ask open, asked only
 * through `openOwnAskIn`), whether they were moved since they were told, week 1, their group, and the email as it
 * would go. The test of the group email, the cap and the claim are the caller's.
 */
async function readReminder(
  db: Firestore,
  tx: Transaction,
  facts: Facts,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date,
): Promise<Done<Read> | Refusal> {
  const { app, entry } = facts;
  const runId = entry.runId && isId(entry.runId) ? entry.runId : null;
  if (!app || !isReviewable(app) || !runId) return refuse(409, NOT_WAITING_FOR_A_GROUP_ANSWER);
  // The group email names the first session, dated from week 1.
  if (weekOneFirst(entry.week1)) return refuse(409, GROUP_REMIND_WAITS_FOR_WEEK_ONE);
  const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid));
  const seat = seatAt(await tx.get(seatRef), runId, uid);
  // An ask for a different group open: asked only through the asks' own helper, in this transaction.
  const open = seat ? await openOwnAskIn(readerOf(db, tx), db, uid, runId, seat) : null;
  if (!waitsForGroupAnswer(app, answerSeatOf(seat), open !== null)) return refuse(409, open ? ASK_OPEN_NO_REMIND : NOT_WAITING_FOR_A_GROUP_ANSWER);
  // Waiting: so the seat is told, in a group, with a day to answer by.
  const toldAt = seat?.allocatedEmailAt instanceof Date ? seat.allocatedEmailAt : null;
  if (!seat || !seat.groupId || !isId(seat.groupId) || !toldAt || !seat.groupReplyBy) return refuse(409, NOT_WAITING_FOR_A_GROUP_ANSWER);
  // Moved on the board since they were told: the group they are in now is one nobody has told them of.
  if (movedSinceTold(seat)) return refuse(409, GROUP_MOVED_SINCE_TOLD);
  const [groupSnap, runSnap, testSnap, accountSnap, recordSnap] = await Promise.all([
    tx.get(db.collection("courseGroups").doc(seat.groupId)),
    tx.get(db.collection("courseRuns").doc(runId)),
    tx.get(db.collection(OFFER_REMINDERS_COLLECTION).doc(publishTestId(runId))),
    tx.get(db.collection("users").doc(uid)),
    tx.get(recordRef(db, runId, uid, toldAt)),
  ]);
  const group = groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
  if (!group || group.runId !== runId || !runSnap.exists) return refuse(409, NOT_WAITING_FOR_A_GROUP_ANSWER);
  const record: GroupReminderDoc | null = recordSnap.exists ? normalizeGroupReminder((recordSnap.data() ?? {}) as Record<string, unknown>) : null;
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const account = accountSnap.exists ? ((accountSnap.data() ?? {}) as Record<string, unknown>) : undefined;
  const written = composeGroupAnswerEmail(
    groupAnswerFactsOf({
      run,
      group,
      account,
      courseName: groupAnswerCourseName(entry.name.trim(), entry.shortName.trim() || null, run.courseTitle),
      replyBy: seat.groupReplyBy,
      page: { termId, intakeId },
      now,
    }),
  );
  if (!written.ok) return refuse(409, GROUP_EMAIL_UNWRITTEN);
  // Every session of their group is over: the email would name a first session long gone, and nothing is left to answer.
  if (sessionRange(resolveSessions(run, group), now).next === null) return refuse(409, GROUP_NO_SESSION_LEFT);
  return {
    ok: true,
    value: {
      email: { subject: written.subject, blocks: written.blocks },
      // The proven address first, as the press writes to it; the application's own copy for a since-deleted account.
      to: (typeof account?.email === "string" ? account.email.trim() : "") || app.email.trim(),
      runId,
      had: remindersHad(record),
      claimedAt: record?.claimedAt ?? null,
      tested: groupEmailTestIsCurrent(testSnap.data()),
      seatRef,
      appRef: facts.appRef,
      groupId: seat.groupId,
      toldAt,
      replyBy: seat.groupReplyBy,
    },
  };
}

export async function remindGroupAnswer(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
): Promise<Done<Reminded> | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const planned = await db.runTransaction(async (tx): Promise<Done<Planned> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, from the entry this transaction read: a decider of this intake, never on their own application.
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const read = await readReminder(db, tx, facts, termId, intakeId, uid, now);
    if (!read.ok) return read;
    const { value } = read;
    // The reminder is the group email with one line above it: a current test of that email covers it.
    if (!value.tested) return refuse(409, GROUP_EMAIL_TEST_FIRST);
    if (value.had >= GROUP_REMINDERS_MOST) return refuse(409, GROUP_REMINDED_THE_MOST);
    if (value.claimedAt && now.getTime() - value.claimedAt.getTime() <= CLAIM_MS) return refuse(409, JUST_REMINDED);
    const ref = recordRef(db, value.runId, uid, value.toldAt);
    // The claim, with what the record is about: never an address, never a word of the email.
    tx.set(
      ref,
      {
        kind: GROUP_REMINDER_KIND,
        termId,
        intakeId,
        runId: value.runId,
        uid,
        told: groupToldKey(value.toldAt),
        claimedAt: now,
        claimedByUid: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return {
      ok: true,
      value: {
        to: value.to,
        email: value.email,
        runId: value.runId,
        ref,
        had: value.had,
        seatRef: value.seatRef,
        appRef: value.appRef,
        groupId: value.groupId,
        told: groupToldKey(value.toldAt),
        replyBy: value.replyBy,
      },
    };
  });
  if (!planned.ok) return planned;
  // ASKED AGAIN AT THE SEND: somebody who answered, gave the place back, asked for a different group, or was moved or
  // told again since the claim is not reminded. The claim is given back, nothing is sent and nothing is counted.
  if (!(await stillWaits(db, planned.value, termId, intakeId, uid))) {
    await letClaimGo(planned.value.ref, termId, intakeId, uid);
    return refuse(409, NOT_WAITING_FOR_A_GROUP_ANSWER);
  }
  return { ok: true, value: await deliver(db, actor, termId, intakeId, uid, planned.value, now) };
}

/** When a test of the reminder went to its sender but could not be recorded: Send groups' test's own words. */
export const REMINDER_TEST_NOT_RECORDED = "The test was sent to you, but it could not be recorded. Send it again in a minute.";

/**
 * "SEND ME A TEST" IN A GROUP REMIND'S DIALOG: the reminder exactly as it would go to this person (their group email as
 * it reads now, for the group they are in, with the approved line above it), marked as a test in its subject, to the
 * address on the presser's own session and nobody else. Asked as the reminder is asked (`readReminder`), less the test
 * itself and the claim: nothing of the person's record is written and nothing is counted.
 *
 * A TEST THAT REACHED ITS SENDER RECORDS THE GROUP EMAIL'S WORDS AS TESTED, by MERGE on the run's test record
 * (`recordReminderTest`): only `answerWording`, the fingerprint Send groups' own test writes when it sends that email,
 * with the record's kind and run, so the run's destroy drains it as before. Who tested Send groups' emails and when, and
 * the wording of those, are left as they were. One the site held, or to a suppressed address, reached nobody and is
 * not recorded.
 */
export async function testGroupReminder(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
): Promise<Done<Reminded> | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const read = await db.runTransaction(async (tx): Promise<Done<Read> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, as for the reminder itself: a decider of this intake, never on their own application.
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    // It records on the run's test record, so a term that takes no writes takes no test either.
    const closed = termRefusesWrites(facts.stored);
    if (closed) return refuse(409, closed);
    return readReminder(db, tx, facts, termId, intakeId, uid, now);
  });
  if (!read.ok) return read;
  const { email, runId, had } = read.value;
  // Nothing more can be sent them, so there is nothing to test.
  if (had >= GROUP_REMINDERS_MOST) return refuse(409, GROUP_REMINDED_THE_MOST);
  // To the presser's own address, as every other test to yourself goes: none on the account is refused in their words.
  const where = testAddressFor("me", actor.email, WHEN_FREE_REFUSAL.noOwnAddress);
  if (!where.ok) return refuse(where.status, where.error);
  let result: Awaited<ReturnType<typeof sendGroupReminder>>;
  try {
    result = await sendGroupReminder({ to: where.address, email, actorUid: actor.uid, runId, test: true });
  } catch (err) {
    console.error("[intake-group-chase] a test of a reminder did not go", termId, intakeId, uid, mailFailureCodes(err));
    return { ok: true, value: { emailed: false, why: didNotGoWhy("failed"), reminders: had } };
  }
  if (result.delivered.length === 0) {
    return { ok: true, value: { emailed: false, why: didNotGoWhy(result.suppressed.length > 0 ? "suppressed" : "held"), reminders: had } };
  }
  try {
    await recordReminderTest(db, runId, actor.uid);
  } catch (err) {
    console.error("[intake-group-chase] a test of a reminder could not be recorded", termId, intakeId, uid, err);
    return refuse(500, REMINDER_TEST_NOT_RECORDED);
  }
  return { ok: true, value: { emailed: true, why: null, reminders: had } };
}

/**
 * The group email's words, recorded as tested on the run's test record, by merge, with who sent this test and when:
 * the record never goes on naming somebody else (Send groups' last tester) for a test this presser sent. Send groups'
 * own wording is untouched, so what a press counts as tested is unchanged.
 */
async function recordReminderTest(db: Firestore, runId: string, byUid: string): Promise<void> {
  const testRef = db.collection(OFFER_REMINDERS_COLLECTION).doc(publishTestId(runId));
  // The record's own kind and run, as Send groups' test writes them, so a record made here is drained with the run.
  await testRef.set({ kind: "allocation-test", runId, answerWording: groupAnswerFingerprint(), byUid, at: FieldValue.serverTimestamp() }, { merge: true });
}

/** Whether the person still waits for their group answer about the same group email and day, read again. */
async function stillWaits(db: Firestore, plan: Planned, termId: string, intakeId: string, uid: string): Promise<boolean> {
  try {
    const [appSnap, seatSnap] = await Promise.all([plan.appRef.get(), plan.seatRef.get()]);
    const app = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    const seat = seatAt(seatSnap, plan.runId, uid);
    if (!seat || !(seat.allocatedEmailAt instanceof Date)) return false;
    if (seat.groupId !== plan.groupId || groupToldKey(seat.allocatedEmailAt) !== plan.told || seat.groupReplyBy !== plan.replyBy) return false;
    const open = (await openGroupAsksOn(db, plan.runId, [uid])).has(uid);
    return waitsForGroupAnswer(app && app.uid === uid ? app : null, answerSeatOf(seat), open);
  } catch (err) {
    console.error("[intake-group-chase] could not read the person again before a reminder", termId, intakeId, uid, err);
    return false;
  }
}

/** Give a reminder's claim back, so the press can be made again. Never throws. */
async function letClaimGo(ref: DocumentReference, termId: string, intakeId: string, uid: string): Promise<void> {
  await ref.update({ claimedAt: FieldValue.delete() }).catch((err) => console.error("[intake-group-chase] could not let a reminder's claim go", termId, intakeId, uid, err));
}

/** The email of a claimed reminder, once. Never throws: a failure gives the claim back and says why, in the decision panel's words. */
async function deliver(db: Firestore, actor: SessionUser, termId: string, intakeId: string, uid: string, plan: Planned, now: Date): Promise<Reminded> {
  const letGo = () => letClaimGo(plan.ref, termId, intakeId, uid);
  if (!plan.to) {
    await letGo();
    return { emailed: false, why: didNotGoWhy("no-address"), reminders: plan.had };
  }
  let result: Awaited<ReturnType<typeof sendGroupReminder>>;
  try {
    result = await sendGroupReminder({ to: plan.to, email: plan.email, actorUid: actor.uid, runId: plan.runId });
  } catch (err) {
    // An account id, never an address.
    console.error("[intake-group-chase] a reminder did not go", termId, intakeId, uid, mailFailureCodes(err));
    await letGo();
    return { emailed: false, why: didNotGoWhy("failed"), reminders: plan.had };
  }
  if (result.delivered.length === 0) {
    await letGo();
    return { emailed: false, why: didNotGoWhy(result.suppressed.length > 0 ? "suppressed" : "held"), reminders: plan.had };
  }
  // It went: counted, with who pressed and when, and its claim kept, whatever happens to this write.
  try {
    const had = await db.runTransaction(async (tx) => {
      const snap = await tx.get(plan.ref);
      const record = normalizeGroupReminder((snap.data() ?? {}) as Record<string, unknown>);
      const reminders = [...record.reminders.map((each) => ({ at: each.at, byUid: each.byUid })), { at: now, byUid: actor.uid }].slice(0, GROUP_REMINDERS_MOST);
      const count = Math.min(remindersHad(record) + 1, GROUP_REMINDERS_MOST);
      tx.set(plan.ref, { count, at: now, byUid: actor.uid, reminders, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return count;
    });
    return { emailed: true, why: null, reminders: had };
  } catch (err) {
    console.error("[intake-group-chase] the record of a reminder that went could not be written", termId, intakeId, uid, err);
    return { emailed: true, why: null, reminders: plan.had + 1 };
  }
}

// ---------------------------------------------------------------------------
// Everybody asked about their group on an intake, for its deciders
// ---------------------------------------------------------------------------

/** What the chases read of one person asked about their group: their application, as the offers' chases read it. */
export type GroupAskedOf = GroupAsked<IntakeApplicationDoc> & { record: GroupReminderDoc | null };

/** The seat as much as `groupAskedFrom` reads it. */
export type AskedSeat = Pick<CourseEnrolmentDoc, "role" | "status" | "groupId" | "toldGroupId" | "groupReplyBy" | "groupAcceptedAt" | "allocatedEmailAt" | "selfEnrolled">;

/**
 * One person asked about their group and not answered, from their application and seat, or null for anybody else
 * (`groupAnswerStateOf` "asked", asked here with the ask left aside: `asking` says whether one is open, and only the
 * people with none open wait). Pure.
 */
export function groupAskedFrom(app: IntakeApplicationDoc, seat: AskedSeat | null, asking: boolean): Omit<GroupAskedOf, "record"> | null {
  if (!seat) return null;
  const answer = { ...seat, told: placementIsTold(seat) };
  if (!waitsForGroupAnswer(app, answer, false)) return null;
  if (!seat.groupId || !seat.groupReplyBy || !(seat.allocatedEmailAt instanceof Date)) return null;
  return { app, groupId: seat.groupId, replyBy: seat.groupReplyBy, toldAt: seat.allocatedEmailAt, asking, moved: movedSinceTold(seat) };
}

/** The reminders' records of these people's group emails on the run, by id in one read. A run that is not one reads none. */
export async function readGroupRecords(
  db: Firestore,
  runId: string | null,
  people: readonly Omit<GroupAskedOf, "record">[],
): Promise<GroupAskedOf[]> {
  if (!runId || !isId(runId) || people.length === 0) return people.map((each) => ({ ...each, record: null }));
  const snaps = await db.getAll(...people.map((each) => recordRef(db, runId, each.app.uid, each.toldAt)));
  return people.map((each, at) => ({
    ...each,
    record: snaps[at].exists ? normalizeGroupReminder((snaps[at].data() ?? {}) as Record<string, unknown>) : null,
  }));
}

/**
 * Everybody on this intake asked about their group who has not answered, the caller's own left out, for "Remind
 * everyone": the seats of everybody who said yes to an offer, by id in one read; their open asks for a different group
 * (`openGroupAsksOn`); and the records of their group emails, by id in one read.
 */
export async function readGroupAsked(db: Firestore, user: SessionUser, world: Pick<World, "termId" | "intakeId" | "access" | "applications" | "context">): Promise<GroupAskedOf[]> {
  const runId = world.context.entry.runId && isId(world.context.entry.runId) ? world.context.entry.runId : null;
  if (!runId) return [];
  const saidYes = world.applications.filter(
    (app) =>
      isReviewable(app) &&
      app.result?.outcome === "accept" &&
      app.reply?.answer === "coming" &&
      isIdPart(app.uid) &&
      canDecide(user, world.access, { termId: world.termId, intakeId: world.intakeId, uid: app.uid }),
  );
  if (saidYes.length === 0) return [];
  const seats = await db.getAll(...saidYes.map((app) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, app.uid))));
  const found = saidYes.flatMap((app, at) => {
    const seat = seatAt(seats[at], runId, app.uid);
    const each = groupAskedFrom(app, seat, false);
    return each && isId(each.groupId) ? [each] : [];
  });
  if (found.length === 0) return [];
  // Only a seat whose group is on this run, as the Offers view reads them (`toldGroupsOf`): the page and the press count
  // the same people. One read, by id.
  const groupIds = [...new Set(found.map((each) => each.groupId))];
  const onRun = new Set(
    (await db.getAll(...groupIds.map((id) => db.collection("courseGroups").doc(id))))
      .filter((snap) => snap.exists && normalizeCourseGroup(snap.id, snap.data() ?? {}).runId === runId)
      .map((snap) => snap.id),
  );
  const asked = found.filter((each) => onRun.has(each.groupId));
  if (asked.length === 0) return [];
  const open = await openGroupAsksOn(db, runId, asked.map((each) => each.app.uid));
  return readGroupRecords(
    db,
    runId,
    asked.map((each) => ({ ...each, asking: open.has(each.app.uid) })),
  );
}
