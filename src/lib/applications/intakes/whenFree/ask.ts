import "server-only";
import { FieldValue, Timestamp, type DocumentSnapshot, type Firestore, type Transaction } from "firebase-admin/firestore";
import WhenFreeReminderEmail from "@/emails/WhenFreeReminderEmail";
import { groupsGoOutDay } from "@/lib/courses/groupsGoOut";
import { londonDateKey, isValidDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { dispatchSends } from "@/lib/email/dispatch";
import { sendEmail } from "@/lib/email/send";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { FREE_ASKS_COLLECTION, FREE_ASK_KIND, freeAskAtCap, freeAskCapOf, freeAskId, normalizeFreeAsk } from "@/lib/firestore/courseFreeAsks";
import { filterSuppressed } from "@/lib/firestore/suppression";
import { goByNameOf } from "@/lib/names/staffName";
import { hasTimesOnFile, usualWeekOnFile } from "../apply/timesOnFile";
import { freeConfirmPath } from "../apply/placing";
import { AVAILABILITY_COLLECTION, availabilityId, isIdPart } from "../collections";
import { FREE_ASK_SAMPLE, FREE_ASK_VERSIONS, freeAskEmail } from "./askEmail";
import type { PlacingReading } from "./read";
import { ASK_NEEDS_A_DAY, NOBODY_LEFT_OUT, askDayPassed, type LeftOutCounts } from "./words";

/**
 * "ASK N PEOPLE" ON AN INTAKE'S "WHEN PEOPLE ARE FREE": who it emails, the
 * day the email promises, the sending, and the test that comes first.
 *
 * ## Who
 *
 * Of the people holding a place for placing (the placing reader's), everybody
 * "Not yet": their week is not confirmed for this place (no mark that holds,
 * a mark made before the place was given, a list not said, or no time
 * marked at all). Less, each counted under the first that holds, in the
 * order the page says them (`LeftOutCounts`): anybody Publish has told their
 * group (the email says they will be placed by a day); anybody at a cap
 * (`FREE_ASKS_PER_DAY` a London day, `FREE_ASKS_IN_ALL` in all, to one person
 * for one course run: `src/lib/firestore/courseFreeAsks.ts`), today's first;
 * anybody with no address the site can email (none on their account, or it
 * is on the do-not-email list, read before the count is shown so a press
 * never counts somebody it will not email); and anybody sent an offer they
 * have not answered (staff can seat somebody before they answer: the email
 * is for people who have said yes). The page shows the count this works out,
 * and the route works it out again and refuses a press whose count is no
 * longer the one shown.
 *
 * ## The day
 *
 * The email says "We’ll place you by [day]". The run must have a day its
 * groups go out, still to come, or nothing is sent and the refusal says
 * which (`askDayOf`). Each person's own email then names the day from the
 * one function their own confirm page asks (`placeByDay`: their offer's
 * promised day while it is to come, else the run's day), so the email and
 * the page it opens cannot name two days. With the run's day to come that
 * function always names one, for everybody a press can email (nobody told
 * their group is asked, and only they see no day on their page).
 *
 * ## Which version
 *
 * The email has two approved versions (`./askEmail.ts`): for somebody with
 * times on file and for somebody without. Which one each person gets is
 * asked of their saved week, read by id just before their email is drawn, by
 * the one question the page the button opens asks for its title
 * (`hasTimesOnFile`); never of how they came by their place.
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

/** Somebody a press emails, with the day their own email names. `to` never leaves the server. */
export type AskPerson = { uid: string; name: string; firstName: string; to: string; day: string };

export type AskAudience = {
  /** Who a press emails now, in the table's order. */
  sendable: AskPerson[];
  /** Of the people "Not yet", how many a press does not email. */
  notEmailed: number;
  /** Why, each of them counted once (`notEmailed` is their sum). */
  leftOut: LeftOutCounts;
};

const addressOf = (data: Record<string, unknown> | undefined): string => (typeof data?.email === "string" ? data.email.trim() : "");

/**
 * Who a press of "Ask N people" emails now, and why the others "Not yet" are
 * left out. `day` is the run's day its groups go out, as the site says it,
 * already found to be set and still to come (`askDayOf`): the day an email
 * names when the person's own page names none.
 */
export async function readAskAudience(db: Firestore, reading: PlacingReading, now: Date, day: string): Promise<AskAudience> {
  const notYet = reading.people.filter((person) => person.confirmedAt === null);
  const leftOut: LeftOutCounts = { ...NOBODY_LEFT_OUT };
  const run = reading.run;
  if (!run || notYet.length === 0) return { sendable: [], notEmailed: notYet.length, leftOut };
  const today = londonDateKey(now);
  const readable = notYet.filter((person) => isIdPart(person.uid));
  const [accounts, claims]: DocumentSnapshot[][] =
    readable.length === 0
      ? [[], []]
      : await Promise.all([
          db.getAll(...readable.map((person) => db.collection("users").doc(person.uid))),
          db.getAll(...readable.map((person) => db.collection(FREE_ASKS_COLLECTION).doc(freeAskId(run.id, person.uid)))),
        ]);
  // Each read back by its own document id, never by its place in the answer.
  const accountOf = new Map(accounts.filter((snap) => snap.exists).map((snap) => [snap.id, (snap.data() ?? {}) as Record<string, unknown>] as const));
  const claimOf = new Map(claims.filter((snap) => snap.exists).map((snap) => [snap.id, normalizeFreeAsk((snap.data() ?? {}) as Record<string, unknown>)] as const));
  const addressFor = (uid: string) => (isIdPart(uid) ? addressOf(accountOf.get(uid)) : "");
  // The do-not-email list, read once for every address there is: an address on it is no address we can email.
  const addresses = notYet.map((person) => addressFor(person.uid)).filter(Boolean);
  const blocked = new Set(addresses.length === 0 ? [] : (await filterSuppressed(db, addresses)).suppressed);

  const sendable: AskPerson[] = [];
  for (const person of notYet) {
    // Told their group by Publish: the email's day is no promise to them.
    if (person.group?.told === true) {
      leftOut.told += 1;
      continue;
    }
    const cap = isIdPart(person.uid) ? freeAskCapOf(claimOf.get(freeAskId(run.id, person.uid)) ?? null, today) : null;
    if (cap === "today") {
      leftOut.today += 1;
      continue;
    }
    if (cap === "in-all") {
      leftOut.inAll += 1;
      continue;
    }
    const to = addressFor(person.uid);
    if (!to || blocked.has(to)) {
      leftOut.noAddress += 1;
      continue;
    }
    if (person.offerUnanswered) {
      leftOut.unanswered += 1;
      continue;
    }
    // `placeBy` names a day for everybody here, since the run's day (`day`) is to come; the fallback is for the type alone.
    sendable.push({ uid: person.uid, name: person.name, firstName: firstWord(goByNameOf(accountOf.get(person.uid)) ?? ""), to, day: person.placeBy ?? day });
  }
  return { sendable, notEmailed: notYet.length - sendable.length, leftOut };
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
  input: { reading: PlacingReading; people: readonly AskPerson[]; actor: SessionUser; now: Date },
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
      // Which version: whether they have times on file, read now, as the page the button opens reads it.
      const stored = await db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(person.uid)).get();
      const timesOnFile = hasTimesOnFile(usualWeekOnFile(stored.exists ? ((stored.data() ?? {}) as Record<string, unknown>) : null));
      const email = freeAskEmail({ firstName: person.firstName, courseName: reading.courseName, day: person.day, link, timesOnFile });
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
// The test that comes first (its record: ./askTestRecord.ts)
// ---------------------------------------------------------------------------

/**
 * The test, its subject marked, to the caller's own address: BOTH VERSIONS,
 * with times on file and without, one email each (the fingerprint on record
 * is of both). The course's own name and the confirm page's own address (the
 * sample's on a copy of the site that does not know its address), with the
 * sample's first name and day. `delivered` only when both went; the second is
 * not sent once the first did not go.
 */
export async function sendFreeAskTest(input: { to: string; courseName: string; byUid: string; termId: string; intakeId: string }): Promise<{ delivered: boolean }> {
  const link = freeConfirmUrl(input.termId, input.intakeId) || FREE_ASK_SAMPLE.link;
  for (const timesOnFile of FREE_ASK_VERSIONS) {
    const email = freeAskEmail({ ...FREE_ASK_SAMPLE, courseName: input.courseName, link, timesOnFile });
    const subject = `${TEST_SUBJECT_MARK}${email.subject}`;
    const result = await sendEmail({
      to: input.to,
      subject,
      react: WhenFreeReminderEmail({ email: { ...email, subject } }),
      kind: "application-test",
      actorUid: input.byUid,
      referenceId: `${input.termId}__${input.intakeId}`,
    });
    if (result.delivered.length === 0) return { delivered: false };
  }
  return { delivered: true };
}
