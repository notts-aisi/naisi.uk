import "server-only";
import { FieldValue, Timestamp, type DocumentSnapshot, type Firestore, type Transaction } from "firebase-admin/firestore";
import WhenFreeReminderEmail from "@/emails/WhenFreeReminderEmail";
import { isId, own } from "@/lib/applications/keys";
import { groupsGoOutDay } from "@/lib/courses/groupsGoOut";
import { londonDateKey, isValidDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { dispatchSends } from "@/lib/email/dispatch";
import { sendEmail } from "@/lib/email/send";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { FREE_ASKS_COLLECTION, FREE_ASK_KIND, freeAskAtCap, freeAskId, normalizeFreeAsk } from "@/lib/firestore/courseFreeAsks";
import { goByNameOf } from "@/lib/names/staffName";
import { formRef } from "../../repo";
import { isDecider } from "../access";
import { freeConfirmPath } from "../apply/placing";
// The outcome tests' own answers: no intake (or not a decider of it), no settings, and words that moved.
import { WORDS_MOVED_OUTCOME as WORDS_MOVED } from "../decide/model";
import { NO_INTAKE_TO_TEST, NO_SETTINGS_TO_TEST } from "../decide/outcomeRecord";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeSettings } from "../normalise";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";
import { FREE_ASK_SAMPLE, freeAskEmail } from "./askEmail";
import { FREE_ASK_TEST_KIND, freeAskFingerprint, freeAskTestIsCurrent } from "./askTest";
import type { PlacingReading } from "./read";
import { ASK_NEEDS_A_DAY, askDayPassed } from "./words";

/**
 * "ASK N PEOPLE" ON AN INTAKE'S "WHEN PEOPLE ARE FREE": who it emails, the
 * day the email promises, the sending, and the test that comes first.
 *
 * ## Who
 *
 * Of the people holding a place for placing (the placing reader's), everybody
 * "Not yet": their week is not confirmed for this place (no mark that holds,
 * a mark made before the place was given, a list not said, or no time
 * marked at all). Less anybody Publish has told their group (the email says
 * they will be placed by a day), anybody with no address on their account,
 * and anybody at a cap (`FREE_ASKS_PER_DAY` a London day, `FREE_ASKS_IN_ALL`
 * in all, to one person for one course run: `src/lib/firestore/courseFreeAsks.ts`).
 * The page shows the count this works out, and the route works it out again
 * and refuses a press whose count is no longer the one shown.
 *
 * ## The day
 *
 * The email says "We’ll place you by [day]": the run's day its groups go out.
 * With none set, or once it has passed, nothing is sent, and the refusal says
 * which (`askDayOf`). The day a person's own offer promised is not this one
 * when the two differ: that is theirs, on their own page.
 *
 * ## Twice
 *
 * Each person's record is claimed in a transaction before their email goes,
 * and the claim is let go only when their email did not go; so two presses
 * at once email nobody twice, and the caps count every ask that went.
 *
 * TRANSACTIONAL (`tests/notification-classification.test.mjs`), as Publish's
 * group email is: owed to the person by the press, about their own place. The
 * link opens their own page, which records nothing by being opened.
 */

// ---------------------------------------------------------------------------
// The day
// ---------------------------------------------------------------------------

export type AskDay = { ok: true; day: string } | { ok: false; state: "no-day" | "day-passed"; refusal: string };

/** The day the email promises, or why there is none: not set, or passed. Today is London's. */
export function askDayOf(groupsGoOutOn: string | null, now: Date): AskDay {
  if (!groupsGoOutOn || !isValidDateKey(groupsGoOutOn)) return { ok: false, state: "no-day", refusal: ASK_NEEDS_A_DAY };
  const day = groupsGoOutDay(groupsGoOutOn, londonDateKey(now));
  if (day) return { ok: true, day };
  return { ok: false, state: "day-passed", refusal: askDayPassed(formatRunStartShort(groupsGoOutOn) ?? groupsGoOutOn) };
}

// ---------------------------------------------------------------------------
// Who
// ---------------------------------------------------------------------------

/** Somebody a press emails. `to` never leaves the server. */
export type AskPerson = { uid: string; name: string; firstName: string; to: string };

export type AskAudience = {
  /** Who a press emails now, in the table's order. */
  sendable: AskPerson[];
  /** Of the people "Not yet", how many a press does not email. */
  notEmailed: number;
};

const addressOf = (data: Record<string, unknown> | undefined): string => (typeof data?.email === "string" ? data.email.trim() : "");

/** Who a press of "Ask N people" emails now, and how many of those "Not yet" it leaves out. */
export async function readAskAudience(db: Firestore, reading: PlacingReading, now: Date): Promise<AskAudience> {
  const notYet = reading.people.filter((person) => person.confirmedAt === null);
  const run = reading.run;
  if (!run || notYet.length === 0) return { sendable: [], notEmailed: notYet.length };
  // Told their group by Publish: the email's day is no promise to them.
  const open = notYet.filter((person) => !(person.group?.told === true) && isIdPart(person.uid));
  if (open.length === 0) return { sendable: [], notEmailed: notYet.length };
  const today = londonDateKey(now);
  const [accounts, claims]: DocumentSnapshot[][] = await Promise.all([
    db.getAll(...open.map((person) => db.collection("users").doc(person.uid))),
    db.getAll(...open.map((person) => db.collection(FREE_ASKS_COLLECTION).doc(freeAskId(run.id, person.uid)))),
  ]);
  const sendable: AskPerson[] = [];
  open.forEach((person, at) => {
    const claim = claims[at].exists ? normalizeFreeAsk((claims[at].data() ?? {}) as Record<string, unknown>) : null;
    if (freeAskAtCap(claim, today)) return;
    const account = accounts[at].exists ? ((accounts[at].data() ?? {}) as Record<string, unknown>) : undefined;
    const to = addressOf(account);
    if (!to) return;
    sendable.push({ uid: person.uid, name: person.name, firstName: firstWord(goByNameOf(account) ?? ""), to });
  });
  return { sendable, notEmailed: notYet.length - sendable.length };
}

// ---------------------------------------------------------------------------
// The sending
// ---------------------------------------------------------------------------

/** What a press came to: counted, never an address. */
export type AskTally = { sent: number; justAsked: number; suppressed: number; held: number; failed: number };

/** The absolute address of the confirm page, or "" when the site has no address of its own. */
export function freeConfirmUrl(termId: string, intakeId: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}${freeConfirmPath(termId, intakeId)}` : "";
}

/**
 * Claim one person's record for this press, or say a cap stops it (another
 * press a moment ago, today's ask, or every ask there may be). One transaction.
 */
async function claimAsk(
  db: Firestore,
  input: { runId: string; termId: string; intakeId: string; uid: string; actorUid: string; now: Date },
): Promise<boolean> {
  const ref = db.collection(FREE_ASKS_COLLECTION).doc(freeAskId(input.runId, input.uid));
  const today = londonDateKey(input.now);
  return db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(ref);
    const record = snap.exists ? normalizeFreeAsk((snap.data() ?? {}) as Record<string, unknown>) : null;
    if (freeAskAtCap(record, today)) return false;
    tx.set(
      ref,
      {
        kind: FREE_ASK_KIND,
        runId: input.runId,
        termId: input.termId,
        intakeId: input.intakeId,
        uid: input.uid,
        count: (record?.count ?? 0) + 1,
        day: today,
        dayCount: record && record.day === today ? record.dayCount + 1 : 1,
        claimedAt: Timestamp.fromDate(input.now),
        claimedByUid: input.actorUid,
      },
      { merge: true },
    );
    return true;
  });
}

/**
 * SEND ONE PRESS'S ASKS: each person claimed, emailed and recorded. The
 * caller has checked who may, the day, the test and the count on the button.
 */
export async function sendFreeAsks(
  db: Firestore,
  input: { reading: PlacingReading; people: readonly AskPerson[]; day: string; actor: SessionUser; now: Date },
): Promise<AskTally> {
  const { reading, actor, now } = input;
  const run = reading.run;
  const tally: AskTally = { sent: 0, justAsked: 0, suppressed: 0, held: 0, failed: 0 };
  if (!run) return tally;
  const link = freeConfirmUrl(reading.termId, reading.intakeId);
  await dispatchSends([...input.people], async (person) => {
    const ref = db.collection(FREE_ASKS_COLLECTION).doc(freeAskId(run.id, person.uid));
    let claimed: boolean;
    try {
      claimed = await claimAsk(db, { runId: run.id, termId: reading.termId, intakeId: reading.intakeId, uid: person.uid, actorUid: actor.uid, now });
    } catch (err) {
      console.error("[free ask] claim failed", run.id, person.uid, err);
      tally.failed += 1;
      return;
    }
    if (!claimed) {
      tally.justAsked += 1;
      return;
    }
    // Only ever for an email that did not go.
    const letGo = () =>
      ref.update({ count: FieldValue.increment(-1), dayCount: FieldValue.increment(-1), claimedAt: null }).catch(() => {});
    let result: Awaited<ReturnType<typeof sendEmail>>;
    try {
      const email = freeAskEmail({ firstName: person.firstName, course: reading.courseName, day: input.day, link });
      // ONE address. One message. Never an array, never a Cc.
      result = await sendEmail({
        to: person.to,
        subject: email.subject,
        react: WhenFreeReminderEmail({ email }),
        kind: "application",
        actorUid: actor.uid,
        referenceId: `${reading.termId}__${reading.intakeId}`,
      });
    } catch (err) {
      // A uid, never an address.
      console.error("[free ask] send failed", run.id, person.uid, err);
      tally.failed += 1;
      await letGo();
      return;
    }
    if (result.held.length > 0) {
      tally.held += 1;
      await letGo();
      return;
    }
    if (result.suppressed.length > 0) {
      tally.suppressed += 1;
      await letGo();
      return;
    }
    // The email went: its claim is kept whatever happens to the record below.
    tally.sent += 1;
    try {
      await ref.update({ at: Timestamp.fromDate(now), byUid: actor.uid });
    } catch (err) {
      console.error("[free ask] the record of an ask that went could not be written", run.id, person.uid, err);
    }
  });
  return tally;
}

// ---------------------------------------------------------------------------
// The test that comes first
// ---------------------------------------------------------------------------

async function readIntake(db: Firestore, tx: Transaction | null, termId: string, intakeId: string) {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const [termSnap, settingsSnap] = tx ? await Promise.all([tx.get(termRef), tx.get(settingsRef)]) : await Promise.all([termRef.get(), settingsRef.get()]);
  if (!termSnap.exists) return null;
  const term = readTerm(termSnap.id, termSnap.data());
  if (!term || term.kind !== "per-course") return null;
  const entry = own(term.term.programmes, intakeId);
  if (!entry) return null;
  return { entry, settingsRef, settingsSnap, closed: termRefusesWrites(termSnap.data()) };
}

const accessOf = (termId: string, intakeId: string, entry: { leadUid: string | null; reviewerUids: readonly string[] }) => ({
  termId,
  intakeId,
  leadUid: entry.leadUid,
  reviewerUids: entry.reviewerUids,
});

/** Whether somebody has tested the email as it is worded now, for this intake: its settings, read by id. */
export async function freeAskTested(db: Firestore, termId: string, intakeId: string): Promise<boolean> {
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  return snap.exists && freeAskTestIsCurrent(normaliseIntakeSettings(snap.id, snap.data()));
}

export type PreparedAskTest ={ ok: false; status: 404 | 409; error: string } | { ok: true; course: string; fingerprint: string };

/** Who may send the test (an admin or the intake's lead), and the course it is drawn for. */
export async function prepareFreeAskTest(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<PreparedAskTest> {
  const found = await readIntake(db, null, termId, intakeId);
  if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  return { ok: true, course: found.entry.shortName.trim() || found.entry.name.trim(), fingerprint: freeAskFingerprint() };
}

/**
 * The test email, its subject marked, to the caller's own address: the
 * course's own name and the confirm page's own address (the sample's on a
 * copy of the site that does not know its address), with the sample's first
 * name and day.
 */
export async function sendFreeAskTest(input: { to: string; course: string; byUid: string; termId: string; intakeId: string }) {
  const link = freeConfirmUrl(input.termId, input.intakeId) || FREE_ASK_SAMPLE.link;
  const email = freeAskEmail({ ...FREE_ASK_SAMPLE, course: input.course, link });
  const subject = `${TEST_SUBJECT_MARK}${email.subject}`;
  return sendEmail({
    to: input.to,
    subject,
    react: WhenFreeReminderEmail({ email: { ...email, subject } }),
    kind: "application-test",
    actorUid: input.byUid,
    referenceId: `${input.termId}__${input.intakeId}`,
  });
}

/** Records the test after it went, asking again who may and whether the words are still the ones sent. */
export async function recordFreeAskTest(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  sentWith: string,
): Promise<{ ok: true } | { ok: false; status: 404 | 409; error: string }> {
  return db.runTransaction(async (tx: Transaction) => {
    const found = await readIntake(db, tx, termId, intakeId);
    if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
    if (found.closed) return { ok: false, status: 409, error: found.closed };
    if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
    if (freeAskFingerprint() !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      [`emailTests.${FREE_ASK_TEST_KIND}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
