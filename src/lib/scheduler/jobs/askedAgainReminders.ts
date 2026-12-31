import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import AskedAgainReminderEmail from "@/emails/AskedAgainReminderEmail";
import { asksPatch, askFactsOf, latestAskOf, readAsks, type AskEntry } from "@/lib/courses/askAgain/model";
import { askForThePerson } from "@/lib/courses/askAgain/person";
import { ASKED_AGAIN_REMINDERS_JOB_ID, ASK_REMINDER_COLLECTION, ASK_REMINDER_KIND, readAskReminder, type AskReminder } from "@/lib/courses/askAgain/reminder";
import { reminderEmailWords } from "@/lib/courses/askAgain/words";
import { pieceFactsOf, weekPiecesOf } from "@/lib/courses/coursework/pieceFacts";
import { isHandedInKind, readingStateOf } from "@/lib/courses/coursework/pieceState";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { copyGroupIdFor } from "@/lib/courses/weekCopy";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { courseWeekUrl } from "@/lib/email/courseNudgeEmail";
import { sendNotice } from "@/lib/email/notice";
import { getAdminDb } from "@/lib/firebase/admin";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";
import { COURSE_WEEK_WORK_COLLECTION, courseWeekWorkId } from "@/lib/firestore/courseWeekWork";
import { normalizeCourseRun, type CourseRunStatus } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import type { JobContext, JobRegistration, JobResult } from "../registry";

/**
 * `courses-asked-again-reminders`: THE ONE REMINDER OF A PIECE ASKED FOR
 * AGAIN, the day before the day wanted, between 9am and 6pm in London, to the
 * person asked alone.
 *
 * ── WHAT IT READS ─────────────────────────────────────────────────────────────
 * The day's reminder records not yet claimed (`courseNudges`, kind
 * `ask-again-reminder`, `remindOn` today, `claimedAt` null: three equalities,
 * which need no declared index; written by the asking route,
 * `src/lib/courses/askAgain/reminder.ts`), a page at a time: every record a
 * tick reads is claimed (sent or skipped) before the next tick reads, so a
 * day with more reminders than one tick takes is finished by the ticks after
 * it, each told there is more (`hasMore`). For each, inside one transaction
 * that claims it (`claimedAt`, so it is sent once whatever two ticks do): the
 * person's week record and the ask on it, the piece's row, their seat and the
 * run. It sends only while the ask is still the latest on the piece and not
 * reminded, nothing has been handed in after it (`readingStateOf` says Asked
 * again), the seat is live and told its group (or a facilitator's own), and
 * the run takes work. Otherwise the record says why (`skipped`) and nothing
 * goes. A claim whose send then fails is not tried again: a missed reminder
 * is the lesser harm.
 *
 * ── A NOTICE ────────────────────────────────────────────────────────────────
 * Part of running the programme, as the reminders before a session are: it
 * reaches the person whatever their settings say, says why above its words,
 * carries no unsubscribe link and goes by email alone, through the notice
 * lane's door (`sendNotice`, surface `course-asked-again-reminder`). No push.
 * Once sent, the record's `sentAt` and the ask's `remindedAt` are stamped.
 *
 * `enabledByDefault: false`: it emails people. The person's card says "We’ll
 * remind you once, the day before." only while a scheduled run lists this job
 * (`jobRunsNow`).
 */

const JOB_ID = ASKED_AGAIN_REMINDERS_JOB_ID;

/** The person's week record. Addressed here rather than through the week's own routes' module, which a scheduled job need not load. */
function weekWorkRef(db: Firestore, runId: string, uid: string, weekId: string) {
  return db.collection(COURSE_WEEK_WORK_COLLECTION).doc(courseWeekWorkId(runId, uid, weekId));
}

/** The hours in London it sends in: from 9am, until 6pm. */
const FROM_HOUR = 9;
const UNTIL_HOUR = 18;

const LIVE_STATUSES: readonly CourseRunStatus[] = ["applications-open", "applications-closed", "running"];

const HOUR_PARTS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hourCycle: "h23" });

/** The hour it is in London. */
function londonHour(at: Date): number {
  return Number(HOUR_PARTS.formatToParts(at).find((part) => part.type === "hour")?.value ?? "0");
}

/** Why a reminder was not sent. */
export type AskReminderSkip = "not-latest" | "handed-in" | "no-seat" | "run-over" | "piece-gone" | "no-address" | "suppressed";

type Claimed =
  | { send: true; ask: AskEntry; seat: CourseEnrolmentDoc; title: string; weekNumber: number }
  | { send: false; why: AskReminderSkip | null };

/** A seat that is still the person's on the run, and told its group. */
function seatIsLive(seat: CourseEnrolmentDoc | null): seat is CourseEnrolmentDoc {
  return seat !== null && seat.status === "active" && placementIsTold(seat);
}

/** Claims one reminder in a transaction, and says whether to send it. */
async function claimOne(db: Firestore, reminder: AskReminder, now: Date): Promise<Claimed> {
  const ref = db.collection(ASK_REMINDER_COLLECTION).doc(reminder.id);
  const weekNumber = Number(reminder.weekId.slice(1));
  return db.runTransaction(async (tx): Promise<Claimed> => {
    const snap = await tx.get(ref);
    const current = readAskReminder(reminder.id, snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null);
    if (!current || current.claimed || current.sent) return { send: false, why: null };
    const [recordSnap, seatSnap, rowSnap] = await Promise.all([
      tx.get(weekWorkRef(db, reminder.runId, reminder.uid, reminder.weekId)),
      tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(reminder.runId, reminder.uid))),
      tx.get(db.collection("courseExerciseResponses").doc(exerciseResponseId(reminder.runId, reminder.uid, reminder.weekId, reminder.itemId))),
    ]);
    const skip = (why: AskReminderSkip): Claimed => {
      tx.update(ref, { claimedAt: now, skipped: why });
      return { send: false, why };
    };
    const record = recordSnap.exists ? ((recordSnap.data() ?? {}) as Record<string, unknown>) : null;
    const asks = readAsks(record && record.uid === reminder.uid && record.runId === reminder.runId ? record : null);
    const latest = latestAskOf(asks, reminder.itemId);
    if (!latest || latest.id !== reminder.askId || latest.remindedAt !== null) return skip("not-latest");
    const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    if (!seatIsLive(seat)) return skip("no-seat");
    const runSnap = await db.collection("courseRuns").doc(reminder.runId).get();
    const run = runSnap.exists && (runSnap.data() ?? {}).destroying !== true ? normalizeCourseRun(runSnap.id, runSnap.data() ?? {}) : null;
    if (!run || !LIVE_STATUSES.includes(run.status)) return skip("run-over");
    const { week } = await resolveWeekDoc(db, run.id, seat.groupId ? copyGroupIdFor(seat, weekNumber, seat.groupId) : null, reminder.weekId);
    const piece = week && isBlockWeek(week) ? (weekPiecesOf(week).find((candidate) => candidate.id === reminder.itemId) ?? null) : null;
    if (!piece || !isHandedInKind(piece.kind)) return skip("piece-gone");
    const row = rowSnap.exists ? ((rowSnap.data() ?? {}) as Record<string, unknown>) : null;
    // Handed in after the ask, by the one builder of the facts: a send, a finish or a link since. No session is
    // needed for that, so none is read.
    const [facts] = pieceFactsOf({ pieces: [piece], rows: new Map([[piece.id, row]]), owner: { runId: run.id, uid: reminder.uid }, dueAt: null, now, asks: new Map([[piece.id, askFactsOf(latest)]]) });
    if (!facts || readingStateOf(facts.piece, facts.ask) !== "asked-again") return skip("handed-in");
    tx.update(ref, { claimedAt: now });
    return { send: true, ask: latest, seat, title: piece.title, weekNumber };
  });
}

/** Stamps the reminder sent, on its record and on the ask. */
async function stampSent(db: Firestore, reminder: AskReminder, now: Date): Promise<void> {
  await db.runTransaction(async (tx) => {
    const recordRef = weekWorkRef(db, reminder.runId, reminder.uid, reminder.weekId);
    const snap = await tx.get(recordRef);
    const record = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
    const list = readAsks(record && record.uid === reminder.uid && record.runId === reminder.runId ? record : null).get(reminder.itemId) ?? [];
    tx.update(db.collection(ASK_REMINDER_COLLECTION).doc(reminder.id), { sentAt: now });
    if (list.some((ask) => ask.id === reminder.askId)) {
      tx.set(recordRef, asksPatch(reminder.itemId, list.map((ask) => (ask.id === reminder.askId ? { ...ask, remindedAt: now } : ask))), { merge: true });
    }
  });
}

export async function runAskedAgainReminders(db: Firestore, ctx: Pick<JobContext, "now" | "budget" | "maxPerTick">): Promise<JobResult> {
  const hour = londonHour(ctx.now);
  if (hour < FROM_HOUR || hour >= UNTIL_HOUR) return { processed: 0, hasMore: false, note: "outside 9am to 6pm" };
  const today = londonDateKey(ctx.now);
  // Only the records nobody has claimed: a claimed one is sent or skipped, and never read again.
  const page = ctx.maxPerTick * 2;
  const snap = await db
    .collection(ASK_REMINDER_COLLECTION)
    .where("kind", "==", ASK_REMINDER_KIND)
    .where("remindOn", "==", today)
    .where("claimedAt", "==", null)
    .limit(page)
    .get();
  // A full page may leave more behind it: the next tick reads them.
  const more = snap.docs.length >= page;
  const waiting = snap.docs
    .map((doc) => readAskReminder(doc.id, (doc.data() ?? {}) as Record<string, unknown>))
    .filter((reminder): reminder is AskReminder => reminder !== null && !reminder.claimed && !reminder.sent);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  let processed = 0;
  let skipped = 0;
  for (const reminder of waiting) {
    if (processed >= ctx.maxPerTick || ctx.budget.expired()) return { processed, hasMore: true, note: `${processed} sent, ${skipped} skipped` };
    try {
      const claimed = await claimOne(db, reminder, ctx.now);
      if (!claimed.send) {
        if (claimed.why) skipped += 1;
        continue;
      }
      const [person, asker] = await Promise.all([
        db.collection("users").doc(reminder.uid).get(),
        claimed.ask.byUid ? db.collection("users").doc(claimed.ask.byUid).get() : Promise.resolve(null),
      ]);
      const address = person.exists && typeof person.data()?.email === "string" ? (person.data()?.email as string).trim() : "";
      if (!address) {
        await db.collection(ASK_REMINDER_COLLECTION).doc(reminder.id).update({ skipped: "no-address" });
        skipped += 1;
        continue;
      }
      const viewer = { role: typeof person.data()?.role === "string" ? (person.data()?.role as string) : null };
      const askerName = asker?.exists ? nameForViewer(viewer, accountNamesOf(asker.data() ?? {}), "") : "";
      const words = reminderEmailWords(askForThePerson(claimed.ask, askerName ? { name: askerName, firstName: askerName.split(/\s+/)[0] } : null), {
        title: claimed.title,
        weekNumber: claimed.weekNumber,
      });
      // ONE address. One message.
      const result = await sendNotice({
        to: address,
        subject: words.subject,
        surface: "course-asked-again-reminder",
        actorUid: JOB_ID,
        referenceId: reminder.runId,
        render: (notice) => AskedAgainReminderEmail({ words, link: courseWeekUrl(appUrl, reminder.runId, claimed.weekNumber), notice }),
      });
      if (result.suppressed.length > 0) {
        await db.collection(ASK_REMINDER_COLLECTION).doc(reminder.id).update({ skipped: "suppressed" });
        skipped += 1;
        continue;
      }
      await stampSent(db, reminder, ctx.now);
      processed += 1;
    } catch (err) {
      // Uid only: an address must not reach the logs.
      console.error(`[scheduler:${JOB_ID}] reminder failed`, { runId: reminder.runId, uid: reminder.uid, itemId: reminder.itemId, err });
    }
  }
  return { processed, hasMore: more, note: `${processed} sent, ${skipped} skipped` };
}

export const askedAgainRemindersJob: JobRegistration = {
  // The same id as ASKED_AGAIN_REMINDERS_JOB_ID, written out so the scheduler's guards can read it.
  id: "courses-asked-again-reminders",
  label: "Reminders of a piece asked for again",
  description:
    "One reminder, the day before the day wanted, between 9am and 6pm in London, to somebody asked for a piece of their work again who has handed nothing in since. Sent as a notice, by email only.",
  handler: async (ctx) => {
    const db = getAdminDb();
    if (!db) return { processed: 0, hasMore: false, note: "no database" };
    return runAskedAgainReminders(db, ctx);
  },
  maxPerTick: 100,
  maxLateHours: 12,
  reclaimAfterMinutes: 30,
  enabledByDefault: false,
};
