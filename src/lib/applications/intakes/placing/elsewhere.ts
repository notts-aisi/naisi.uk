import "server-only";
import { FieldValue, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import WhenFreeReminderEmail from "@/emails/WhenFreeReminderEmail";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { sendEmail } from "@/lib/email/send";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { ELSEWHERE_ASKS_COLLECTION, ELSEWHERE_ASK_KIND, elsewhereAskId } from "@/lib/firestore/courseElsewhereAsks";
import { freeAskAtCap, freeAskCapOf, normalizeFreeAsk } from "@/lib/firestore/courseFreeAsks";
import { filterSuppressed } from "@/lib/firestore/suppression";
import { goByNameOf } from "@/lib/names/staffName";
import { TEST_SUBJECT_MARK } from "../confirmationWords";
import { freeConfirmUrl } from "../whenFree/ask";
import { countedLength, noGroupPossible, type FreePerson } from "../whenFree/counts";
import { readPlacingWeeks } from "../whenFree/read";
import { ASK_REFUSAL, leftOutLines } from "../whenFree/words";
import { ELSEWHERE_SAMPLE, elsewhereEmail } from "./elsewhereEmail";
import { elsewhereTested } from "./elsewhereTestRecord";
import { ELSEWHERE_REFUSAL } from "./words";

/**
 * "ASK IF THEY CAN GET ELSEWHERE" ON AN INTAKE'S PLACING BOARD: one email, to
 * one person holding a place for whom no group is possible at their main
 * campus, asking whether they could get to another, with a button to their
 * own confirm page (`/applications/<term>/<course>/free`), which records
 * nothing by being opened. It emails them and nobody else.
 *
 * ## In this order
 *
 *  1. Who may: the placing board's gate (`readPlacingWeeks`): an admin or the
 *     intake's lead (a reviewer 403; anybody else 404).
 *  2. It holds for them: they hold a place, are in no group, and "No group
 *     possible at their campus" is true of them now, by the one function
 *     (`noGroupPossible`); refused otherwise (409), nothing sent.
 *  3. The email has been tested as it is worded now, for this intake (409).
 *  4. An address the site can email: on their account, and not on the
 *     do-not-email list (409); and no cap reached (409).
 *  5. Claimed before it goes, in a transaction, so two presses at once email
 *     them once: the record is `courseNudges/freeelsewhere__{runId}__{uid}`
 *     (`src/lib/firestore/courseElsewhereAsks.ts`), held to the caps of the
 *     ask to check a week (`FREE_ASKS_PER_DAY`, `FREE_ASKS_IN_ALL`), and let
 *     go only when the email did not go.
 *
 * TRANSACTIONAL (`tests/notification-classification.test.mjs`), as "Ask N
 * people" is: owed to the person by the press, about their own place. The
 * test that comes first is sent here and recorded by
 * `./elsewhereTestRecord.ts`.
 */

export type ElsewhereTally = { sent: number; justAsked: number; suppressed: number; held: number; failed: number };

export type ElsewhereOutcome =
  | { ok: true; tally: ElsewhereTally }
  | { ok: false; status: 403 | 404 | 409 | 502 | 503; error: string };

const addressOf = (data: Record<string, unknown> | undefined): string => (typeof data?.email === "string" ? data.email.trim() : "");

/** Claim one person's record for this press, or say a cap stops it. One transaction. */
async function claim(db: Firestore, input: { runId: string; termId: string; intakeId: string; uid: string; actorUid: string; now: Date }): Promise<boolean> {
  const ref = db.collection(ELSEWHERE_ASKS_COLLECTION).doc(elsewhereAskId(input.runId, input.uid));
  const today = londonDateKey(input.now);
  return db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(ref);
    const record = snap.exists ? normalizeFreeAsk((snap.data() ?? {}) as Record<string, unknown>) : null;
    if (freeAskAtCap(record, today)) return false;
    tx.set(
      ref,
      {
        kind: ELSEWHERE_ASK_KIND,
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

export async function askElsewhere(db: Firestore, actor: SessionUser, termId: string, intakeId: string, uid: string, now: Date = new Date()): Promise<ElsewhereOutcome> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status === "not-yours") return { ok: false, status: 403, error: ASK_REFUSAL.notYours };
  if (read.status !== "ok" || !read.reading.run) return { ok: false, status: 404, error: ASK_REFUSAL.notHere };
  const { reading } = read;
  const run = reading.run as NonNullable<typeof reading.run>;

  // It holds for them, now, by the one function.
  const live = new Set(reading.groups.map((group) => group.id));
  const people: FreePerson[] = reading.people.map((person) => {
    const inGroup = person.group !== null && live.has(person.group.id);
    return {
      uid: person.uid,
      name: person.name,
      status: inGroup ? "placed" : "coming",
      group: inGroup && person.group ? { id: person.group.id, name: person.group.name } : null,
      week: person.week,
      campuses: person.campuses,
      confirmedAt: person.confirmedAt,
    };
  });
  const groups = reading.groups.map((group) => ({ id: group.id, name: group.name, session: group.session, campus: group.campus }));
  const person = people.find((each) => each.uid === uid);
  const minutes = countedLength(groups, reading.kind);
  if (!person || !noGroupPossible(person, people, groups, reading.grid, minutes) || person.campuses.mainCampus === null) {
    return { ok: false, status: 409, error: ELSEWHERE_REFUSAL.doesNotHold };
  }
  const campus = CAMPUS_LABEL[person.campuses.mainCampus];

  if (!(await elsewhereTested(db, reading.termId, reading.intakeId))) {
    return { ok: false, status: 409, error: ELSEWHERE_REFUSAL.testFirst };
  }
  const link = freeConfirmUrl(reading.termId, reading.intakeId);
  if (!link) return { ok: false, status: 503, error: ASK_REFUSAL.noAddress };

  const [accountSnap, claimSnap] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection(ELSEWHERE_ASKS_COLLECTION).doc(elsewhereAskId(run.id, uid)).get(),
  ]);
  const account = accountSnap.exists ? ((accountSnap.data() ?? {}) as Record<string, unknown>) : undefined;
  const cap = freeAskCapOf(claimSnap.exists ? normalizeFreeAsk((claimSnap.data() ?? {}) as Record<string, unknown>) : null, londonDateKey(now));
  if (cap === "today") return { ok: false, status: 409, error: leftOutLines({ told: 0, today: 1, inAll: 0, noAddress: 0, unanswered: 0 })[0] };
  if (cap === "in-all") return { ok: false, status: 409, error: leftOutLines({ told: 0, today: 0, inAll: 1, noAddress: 0, unanswered: 0 })[0] };
  const to = addressOf(account);
  const blocked = to ? (await filterSuppressed(db, [to])).suppressed : [];
  if (!to || blocked.includes(to)) return { ok: false, status: 409, error: leftOutLines({ told: 0, today: 0, inAll: 0, noAddress: 1, unanswered: 0 })[0] };

  const tally: ElsewhereTally = { sent: 0, justAsked: 0, suppressed: 0, held: 0, failed: 0 };
  const ref = db.collection(ELSEWHERE_ASKS_COLLECTION).doc(elsewhereAskId(run.id, uid));
  let claimed: boolean;
  try {
    claimed = await claim(db, { runId: run.id, termId: reading.termId, intakeId: reading.intakeId, uid, actorUid: actor.uid, now });
  } catch (err) {
    console.error("[elsewhere ask] claim failed", run.id, uid, err);
    return { ok: false, status: 502, error: ASK_REFUSAL.notSent };
  }
  if (!claimed) return { ok: false, status: 409, error: ASK_REFUSAL.justAsked };
  // Only ever for an email that did not go.
  const letGo = () => ref.update({ count: FieldValue.increment(-1), dayCount: FieldValue.increment(-1), claimedAt: null }).catch(() => {});
  try {
    const email = elsewhereEmail({ firstName: firstWord(goByNameOf(account) ?? ""), campus, link });
    // ONE address. One message. Never an array, never a Cc.
    const result = await sendEmail({
      to,
      subject: email.subject,
      react: WhenFreeReminderEmail({ email }),
      kind: "application",
      actorUid: actor.uid,
      referenceId: `${reading.termId}__${reading.intakeId}`,
    });
    if (result.held.length > 0) tally.held += 1;
    else if (result.suppressed.length > 0) tally.suppressed += 1;
    else tally.sent += 1;
  } catch (err) {
    // A uid, never an address.
    console.error("[elsewhere ask] send failed", run.id, uid, err);
    tally.failed += 1;
  }
  if (tally.sent === 0) {
    await letGo();
    if (tally.failed > 0) return { ok: false, status: 502, error: ASK_REFUSAL.notSent };
    return { ok: true, tally };
  }
  try {
    await ref.update({ at: Timestamp.fromDate(now), byUid: actor.uid });
  } catch (err) {
    console.error("[elsewhere ask] the record of an ask that went could not be written", run.id, uid, err);
  }
  return { ok: true, tally };
}

// ---------------------------------------------------------------------------
// The test that comes first
// ---------------------------------------------------------------------------

/**
 * The test email, its subject marked, to the caller's own address: the
 * sample's first name and campus, and the confirm page's own address (the
 * sample's on a copy of the site that does not know its address).
 */
export async function sendElsewhereTest(input: { to: string; byUid: string; termId: string; intakeId: string }) {
  const link = freeConfirmUrl(input.termId, input.intakeId) || ELSEWHERE_SAMPLE.link;
  const email = elsewhereEmail({ ...ELSEWHERE_SAMPLE, link });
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
