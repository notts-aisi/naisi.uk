import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import {
  COURSE_SESSION_REPORTS_COLLECTION,
  followUpPatch,
  isSentReport,
  normalizeSessionReport,
  spokenToPatch,
  type CourseSessionReportDoc,
} from "@/lib/firestore/courseSessionReports";
import { heldReader, notesAbout, type NotesReader } from "./reader";

/**
 * THE COURSE'S LEADS' AND THE ADMINS' TWO LINES ON SESSION REPORTS, on the
 * server: the talk with somebody after a second "Hadn’t done the reading"
 * note ("Mark as spoken to", and "Undo"), and a hand a facilitator asked for
 * in a report ("Done"). Everything here takes a reader minted by
 * `forLeadOrAdmin` (`./reader.ts`) for ONE course, and refuses anything
 * else, so only an admin or a lead of that course reads or presses.
 *
 * WRITES ONLY THROUGH THE STORE'S PATCHES (`spokenToPatch`, `followUpPatch`),
 * inside a transaction that reads each report again, so `aboutUids` and
 * `staffUids` are always worked out again and an account deletion finds who
 * pressed. Nothing else of a report is written.
 *
 *  - MARK AS SPOKEN TO stamps the reader and one time on EVERY sent report of
 *    the course holding a "Hadn’t done the reading" note about the person
 *    with no stamp for them, while their second note is open (by the one
 *    reader, `notesAbout`). A note on a report written later has no stamp, so
 *    it opens the line again.
 *  - UNDO takes off exactly the stamps one press wrote: those with its time.
 *  - DONE stamps the reader and the time as having followed up the hand on
 *    one sent report in two parts of the course that asked for one.
 *
 * Never about the reader: a lead or an admin is never shown, and never marks,
 * a talk about themselves. Nobody is emailed, and nobody is told: not the
 * person, not the facilitator who wrote the note.
 */

/** The course's sent reports, normalised and held to the course: one equality on one field. */
async function sentReportsOn(db: Firestore, runId: string): Promise<CourseSessionReportDoc[]> {
  const snap = await db.collection(COURSE_SESSION_REPORTS_COLLECTION).where("runId", "==", runId).get();
  return snap.docs
    .map((doc) => normalizeSessionReport(doc.id, doc.data() ?? {}))
    .filter((report): report is CourseSessionReportDoc => report !== null && report.runId === runId && isSentReport(report));
}

/** Whether a sent report in two parts holds a "Hadn’t done the reading" note about `uid`. */
function holdsNotReadAbout(report: CourseSessionReportDoc, uid: string): boolean {
  return report.twoPart !== null && isSentReport(report) && report.twoPart.mentions.some((mention) => mention.uid === uid && mention.notRead);
}

/** The same instant, to the millisecond. */
const sameInstant = (a: Date | null, b: Date) => a !== null && a.getTime() === b.getTime();

/**
 * MARK AS SPOKEN TO: while `uid` has an open second note on the reader's
 * course, the reader and `now` on every report holding such a note about them
 * with no stamp. Answers how many reports it stamped: none when nothing is
 * open (another lead or an admin got there first), which is the same end.
 */
export async function markSpokenTo(reader: NotesReader, uid: string, now: Date = new Date()): Promise<number> {
  heldReader(reader);
  if (!isAddressableId(uid) || uid === reader.uid) return 0;
  const person = await notesAbout(reader, reader.runId, uid);
  if (!person.second?.open) return 0;
  const { db } = reader;
  const ids = (await sentReportsOn(db, reader.runId))
    .filter((report) => holdsNotReadAbout(report, uid) && !report.spokenTo[uid])
    .map((report) => report.id)
    .filter(isAddressableId);
  if (ids.length === 0) return 0;
  const refs = ids.map((id) => db.collection(COURSE_SESSION_REPORTS_COLLECTION).doc(id));
  return db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...refs);
    let stamped = 0;
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data() ?? {};
      const report = normalizeSessionReport(snap.id, data);
      if (!report || report.runId !== reader.runId || !holdsNotReadAbout(report, uid) || report.spokenTo[uid]) continue;
      tx.update(snap.ref, spokenToPatch(data, uid, { byUid: reader.uid, at: now }));
      stamped += 1;
    }
    return stamped;
  });
}

/**
 * UNDO: takes off every stamp about `uid` on the reader's course whose time
 * is `at`, the one press it shows, whoever pressed it. Answers how many it
 * took off: none when nothing carries that time any more.
 */
export async function undoSpokenTo(reader: NotesReader, uid: string, at: Date): Promise<number> {
  heldReader(reader);
  if (!isAddressableId(uid) || uid === reader.uid || Number.isNaN(at.getTime())) return 0;
  const { db } = reader;
  const ids = (await sentReportsOn(db, reader.runId))
    .filter((report) => sameInstant(report.spokenTo[uid]?.at ?? null, at))
    .map((report) => report.id)
    .filter(isAddressableId);
  if (ids.length === 0) return 0;
  const refs = ids.map((id) => db.collection(COURSE_SESSION_REPORTS_COLLECTION).doc(id));
  return db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...refs);
    let undone = 0;
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data() ?? {};
      const report = normalizeSessionReport(snap.id, data);
      if (!report || report.runId !== reader.runId || !sameInstant(report.spokenTo[uid]?.at ?? null, at)) continue;
      tx.update(snap.ref, spokenToPatch(data, uid, null));
      undone += 1;
    }
    return undone;
  });
}

/** A hand a facilitator asked for in a sent report in two parts, not followed up yet. */
export type HandAsked = {
  reportId: string;
  /** Null once the writer's account is deleted. */
  writerUid: string | null;
  weekNumber: number;
  occurrence: number;
  handNote: string;
};

/**
 * THE HANDS ASKED FOR ON THE READER'S COURSE that nobody has followed up yet,
 * oldest session first. Never a report the reader wrote: their own ask is for
 * the others to answer.
 */
export async function handsAskedOn(reader: NotesReader, runId: string): Promise<HandAsked[]> {
  heldReader(reader);
  if (runId !== reader.runId) return [];
  return (await sentReportsOn(reader.db, runId))
    .filter((report) => report.twoPart?.wantsHand === true && report.followUp === null && (report.writerUid === null || report.writerUid !== reader.uid))
    .sort((a, b) => a.weekNumber - b.weekNumber || a.occurrence - b.occurrence || a.groupId.localeCompare(b.groupId) || a.id.localeCompare(b.id))
    .map((report) => ({
      reportId: report.id,
      writerUid: report.writerUid,
      weekNumber: report.weekNumber,
      occurrence: report.occurrence,
      handNote: report.twoPart?.handNote ?? "",
    }));
}

/**
 * DONE: the reader and `now` as having followed up the hand asked for in one
 * report of the reader's course. "done" when it is followed up (by this press
 * or one before it); "not-here" for a report that is not a sent report in two
 * parts of this course asking for a hand.
 */
export async function markHandDone(reader: NotesReader, reportId: string, now: Date = new Date()): Promise<"done" | "not-here"> {
  heldReader(reader);
  if (!isAddressableId(reportId)) return "not-here";
  const { db } = reader;
  const ref = db.collection(COURSE_SESSION_REPORTS_COLLECTION).doc(reportId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "not-here";
    const data = snap.data() ?? {};
    const report = normalizeSessionReport(snap.id, data);
    if (!report || report.runId !== reader.runId || !isSentReport(report) || report.twoPart?.wantsHand !== true) return "not-here";
    if (report.followUp === null) tx.update(snap.ref, followUpPatch(data, { doneByUid: reader.uid, doneAt: now }));
    return "done";
  });
}

/** The first word of the name each of these accounts goes by, by uid; an account gone is absent. */
export async function firstNamesOf(db: Firestore, uids: Iterable<string>): Promise<Map<string, string>> {
  const wanted = [...new Set(uids)].filter(isAddressableId);
  const out = new Map<string, string>();
  if (wanted.length === 0) return out;
  for (const snap of await db.getAll(...wanted.map((uid) => db.collection("users").doc(uid)))) {
    if (snap.exists) out.set(snap.id, firstNameOfUser((snap.data() ?? {}) as Record<string, unknown>));
  }
  return out;
}
