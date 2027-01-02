import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { programmeLedBy } from "@/lib/courses/programmeLead";
import {
  gateCoveringReportWriter,
  gateReportWriter,
  sessionsOf,
  writesNotesAboutPeople,
} from "@/lib/courses/sessionReports/context";
import { getAdminDb } from "@/lib/firebase/admin";
import type { SessionUser } from "@/lib/firebase/session";
import {
  COURSE_SESSION_REPORTS_COLLECTION,
  normalizeSessionReport,
  type CourseSessionReportDoc,
} from "@/lib/firestore/courseSessionReports";
import { isAddressableId } from "@/lib/addressableId";
import { CAME } from "@/lib/courses/sessionReports/model";
import { runSessionPlaces } from "@/lib/courses/sessionReports/readers";
import { attendanceDocId, type AttendanceStatus } from "@/lib/firestore/courseAttendance";
import { RUN_REPORTS_WORDS } from "@/lib/courses/sessionReports/words";
import { accountNamesOf, nameForViewer, type NameViewer } from "@/lib/names/staffName";
import {
  noteRowsOf,
  noteViewFor,
  openSuggestionsIn,
  ownEarlierIn,
  secondNotesIn,
  standingSuggestions,
  type EarlierNote,
  type NoteReaderKind,
  type NoteRow,
  type NoteView,
  type SecondNote,
} from "./model";

/**
 * THE READER OF FACILITATORS' NOTES ABOUT PEOPLE, on the server, by person
 * and across reports: one person's notes, the second notes and the
 * suggestions for the committee are read here and nowhere else. Two other
 * readers draw notes report by report, each behind its page's own gate: the
 * programme's reports page (its lead and admins, `loadHubProgrammeRun`) and
 * the writer's own closed page ("What you sent", their own report alone),
 * both through `twoPartViewOf` in `src/lib/courses/sessionReports/readers.ts`;
 * and the writer's own form reads their own report so far
 * (`src/lib/courses/sessionReports/page.ts`). No other file names
 * `mentions`, `spokenTo`, `committeeSettled` or `forCommittee` off a report
 * (`tests/facilitator-notes.test.mjs` walks the tree for each file that does,
 * and for every importer of this module).
 *
 * EACH FUNCTION TAKES A READER MINTED BY ITS OWN GATE, here, and refuses
 * anything else, so a caller cannot ask before deciding who is reading:
 *
 *  - `forLeadOrAdmin(db, user, runId)`: an admin, or a lead of the
 *    programme or intake that names the run (`programmeLedBy`, held to the bar
 *    a lead is appointed behind: every co-lead who stands). One course's
 *    notes: `notesAbout` and `secondNotesOn`, each held to the run the reader
 *    was minted for, never about the reader. Read by the card "From
 *    facilitators" on a person's panel and page
 *    (`src/lib/courses/personPage/fromFacilitators.ts`) and by an intake's
 *    Home (`src/lib/applications/intakes/home/noteLines.ts`); the talk marked
 *    and the hand followed up are written by `./leadLines.ts`, the module's
 *    writer of `spokenTo` and `followUp`, through the store's patches.
 *  - `forAdmin(user)`: an admin alone. The list across every course
 *    (`suggestedForCommittee`), and through it the admins' view of that list
 *    and how an admin settles a line on it (`./committee.ts`, the module's
 *    one writer of `committeeSettled`, through the store's patch).
 *  - `forReportWriter(db, user, groupId, sessionKey)`: the signed-in writer
 *    of a report, through the report's own gate asked here, who may write
 *    notes about people (`writesNotesAboutPeople`). Their own earlier notes
 *    alone (`ownEarlierNotes`).
 *
 * The person a note is about, and their group, are never a reader. Only sent
 * reports are read. Every read is one equality on one field, so none needs a
 * declared index. Names follow the names rule for the reader
 * (`nameForViewer`). Nothing here writes, and nothing is emailed.
 */

export type NotesReader = {
  readonly kind: NoteReaderKind;
  readonly runId: string;
  readonly uid: string;
  readonly viewer: NameViewer;
  readonly db: Firestore;
};

export type NotesAdminReader = { readonly kind: "admin"; readonly uid: string; readonly viewer: NameViewer; readonly db: Firestore };

export type NotesWriter = {
  readonly writerUid: string;
  readonly runId: string;
  readonly session: { sessionKey: string; weekNumber: number; occurrence: number };
  readonly db: Firestore;
};

const MINTED = new WeakSet<object>();

function mint<T extends object>(reader: T): T {
  const frozen = Object.freeze(reader);
  MINTED.add(frozen);
  return frozen;
}

function held(reader: object): void {
  if (!MINTED.has(reader)) throw new Error("A reader of facilitators' notes must come from this module's own gate.");
}

/**
 * The same check for the module's other files, which take a reader minted
 * here (`./committee.ts`): throws unless `reader` came from this module's own
 * gate. It mints nothing.
 */
export function heldReader(reader: object): void {
  held(reader);
}

/** An admin, or the lead of the programme or intake that names the run; null for anybody else. */
export async function forLeadOrAdmin(db: Firestore, user: SessionUser | null, runId: string): Promise<NotesReader | null> {
  if (!user || !runId) return null;
  if (user.role === "admin") return mint<NotesReader>({ kind: "admin", runId, uid: user.uid, viewer: user, db });
  if (await programmeLedBy(db, user, runId)) return mint<NotesReader>({ kind: "lead", runId, uid: user.uid, viewer: user, db });
  return null;
}

/** An admin alone, for the list across every course; null for anybody else. */
export function forAdmin(user: SessionUser | null, db: Firestore | null | undefined = getAdminDb()): NotesAdminReader | null {
  if (!user || user.role !== "admin" || !db) return null;
  return mint<NotesAdminReader>({ kind: "admin", uid: user.uid, viewer: user, db });
}

/**
 * The signed-in writer of one session's report on one group, while they may
 * write notes about people: the report's own gate is asked here, as the
 * report route asks it (a live facilitator of the group, else whoever took
 * this session's register in a facilitator's place), and the reader is
 * minted for the signed-in user's own uid. Null for anybody else, and for a
 * session the group does not hold.
 */
export async function forReportWriter(
  db: Firestore,
  user: SessionUser | null,
  groupId: string,
  sessionKey: string,
  now: Date = new Date(),
): Promise<NotesWriter | null> {
  if (!user || !groupId || !sessionKey) return null;
  const first = await gateReportWriter(db, user, groupId);
  const gated = first.ok ? first : await gateCoveringReportWriter(db, user, groupId, sessionKey, now);
  if (!gated || !gated.ok || !writesNotesAboutPeople(gated)) return null;
  const session = sessionsOf(gated.run, gated.group).find((each) => each.sessionKey === sessionKey);
  if (!session) return null;
  return mint<NotesWriter>({
    writerUid: user.uid,
    runId: gated.run.id,
    session: { sessionKey, weekNumber: session.weekNumber, occurrence: session.occurrence },
    db,
  });
}

/** Every sent report on one run, normalised and held to the run. */
async function sentReportsOfRun(db: Firestore, runId: string): Promise<CourseSessionReportDoc[]> {
  const snap = await db.collection(COURSE_SESSION_REPORTS_COLLECTION).where("runId", "==", runId).get();
  return snap.docs
    .map((doc) => normalizeSessionReport(doc.id, doc.data() ?? {}))
    .filter((report): report is CourseSessionReportDoc => report !== null && report.runId === runId && !report.unsent);
}

/** The names of these accounts as `viewer` is shown them, by uid. */
async function namesOf(db: Firestore, viewer: NameViewer, uids: Iterable<string>): Promise<Map<string, string>> {
  const wanted = [...new Set(uids)].filter((uid) => uid && !uid.includes("/"));
  const names = new Map<string, string>();
  if (wanted.length === 0) return names;
  for (const snap of await db.getAll(...wanted.map((uid) => db.collection("users").doc(uid)))) {
    names.set(snap.id, nameForViewer(viewer, accountNamesOf(snap.exists ? (snap.data() ?? {}) : {}), "NAISI member"));
  }
  return names;
}

/**
 * What a writer is called beside a note: their name by the names rule, or
 * the reports' own word for a writer whose account was deleted
 * (`RUN_REPORTS_WORDS.writerGone`), never "".
 */
export type NamedNoteView = NoteView & { writerName: string };

/** A writer's name as read, or the reports' own word for one whose account was deleted. */
function writerNameOf(names: ReadonlyMap<string, string>, writerUid: string | null): string {
  return writerUid ? (names.get(writerUid) ?? "NAISI member") : RUN_REPORTS_WORDS.writerGone;
}

export type PersonNotes = { uid: string; name: string; notes: NamedNoteView[]; second: SecondNote | null };

/**
 * EVERY NOTE ABOUT ONE PERSON ON ONE COURSE, oldest session first, for the
 * course's lead or an admin. Never about the reader: the person a note is
 * about never reads it, a lead or an admin included. Only a note the
 * session's register still supports (`cameAtOf`, the rule the list for the
 * committee and part two keep): a register corrected to not having come
 * takes the note out of the list and out of the second note while it says
 * so, and puts it back when it is put right. Nothing is written.
 */
export async function notesAbout(reader: NotesReader, runId: string, uid: string): Promise<PersonNotes> {
  held(reader);
  if (runId !== reader.runId || uid === reader.uid) return { uid, name: "", notes: [], second: null };
  const [reports, placeOf] = await Promise.all([sentReportsOfRun(reader.db, runId), runSessionPlaces(reader.db, runId)]);
  const byId = new Map(reports.map((report) => [report.id, report]));
  const about = noteRowsOf(reports, uid);
  const cameAt = await cameAtOf(reader.db, about);
  const rows = about.filter(cameAt);
  const names = await namesOf(reader.db, reader.viewer, [uid, ...rows.flatMap((row) => (row.writerUid ? [row.writerUid] : []))]);
  return {
    uid,
    name: names.get(uid) ?? "NAISI member",
    notes: rows.map((row) => ({
      ...noteViewFor(reader.kind, row, byId.get(row.reportId) ?? { spokenTo: {}, committeeSettled: {} }, placeOf(row.groupId, row.sessionKey)),
      writerName: writerNameOf(names, row.writerUid),
    })),
    second: secondNotesIn(reports, cameAt).find((each) => each.uid === uid) ?? null,
  };
}

/**
 * EVERYBODY WITH A SECOND NOTE ON ONE COURSE, named, for the course's lead or
 * an admin, with the names of who wrote the notes it counts (by the names
 * rule for the reader, in `writerUids`' order). Never the reader themselves,
 * and only notes the sessions' registers still support, as `notesAbout`.
 */
export async function secondNotesOn(reader: NotesReader, runId: string): Promise<Array<SecondNote & { name: string; writerNames: string[] }>> {
  held(reader);
  if (runId !== reader.runId) return [];
  const reports = await sentReportsOfRun(reader.db, runId);
  const cameAt = await cameAtOf(
    reader.db,
    noteRowsOf(reports).filter((row) => row.mention.notRead && row.mention.uid !== reader.uid),
  );
  const seconds = secondNotesIn(reports, cameAt).filter((each) => each.uid !== reader.uid);
  const names = await namesOf(reader.db, reader.viewer, seconds.flatMap((each) => [each.uid, ...each.writerUids]));
  return seconds.map((each) => ({
    ...each,
    name: names.get(each.uid) ?? "NAISI member",
    writerNames: each.writerUids.map((writerUid) => writerNameOf(names, writerUid)),
  }));
}

/** One person suggested for the committee, across every course, with each suggestion and who wrote it. */
export type CommitteeSuggestion = { uid: string; name: string; rows: Array<NoteRow & { writerName: string }> };

/** The register of the session a note is about. */
const registerIdOf = (row: NoteRow) => attendanceDocId(row.runId, row.groupId, row.weekNumber, row.occurrence);

/**
 * Whether each row's person is STILL down as having come at the session the
 * note is about (in full, late or leaving early), read off those sessions'
 * registers by id: the rule part two sends notes by (`mentionsStillStanding`),
 * asked again when the list is read. A register gone reads as nobody came.
 */
async function cameAtOf(db: Firestore, rows: readonly NoteRow[]): Promise<(row: NoteRow) => boolean> {
  const ids = [...new Set(rows.map(registerIdOf))].filter(isAddressableId);
  const marks = new Map<string, Record<string, unknown>>();
  if (ids.length > 0) {
    for (const snap of await db.getAll(...ids.map((id) => db.collection("courseAttendance").doc(id)))) {
      const records = snap.exists ? (snap.data() ?? {}).records : null;
      marks.set(snap.id, records && typeof records === "object" ? (records as Record<string, unknown>) : {});
    }
  }
  return (row) => CAME.includes(marks.get(registerIdOf(row))?.[row.mention.uid] as AttendanceStatus);
}

/**
 * EVERY OPEN SUGGESTION FOR THE COMMITTEE, across every course, by person,
 * newest first: for an admin alone. One equality on `forCommittee`. Never
 * the reader's own: the person a note is about never reads it, an admin
 * included. Only a note the session's register still supports: somebody
 * since corrected to not having come is not listed for it while the
 * register says so, as part two would no longer send it.
 */
export async function suggestedForCommittee(reader: NotesAdminReader): Promise<CommitteeSuggestion[]> {
  held(reader);
  if (reader.kind !== "admin") return [];
  const snap = await reader.db.collection(COURSE_SESSION_REPORTS_COLLECTION).where("forCommittee", "==", true).get();
  const reports = snap.docs
    .map((doc) => normalizeSessionReport(doc.id, doc.data() ?? {}))
    .filter((report): report is CourseSessionReportDoc => report !== null && !report.unsent);
  const notOwn = openSuggestionsIn(reports).filter((each) => each.uid !== reader.uid);
  const cameAt = await cameAtOf(reader.db, notOwn.flatMap((each) => each.rows));
  const open = standingSuggestions(notOwn, cameAt);
  const names = await namesOf(reader.db, reader.viewer, [
    ...open.map((each) => each.uid),
    ...open.flatMap((each) => each.rows.flatMap((row) => (row.writerUid ? [row.writerUid] : []))),
  ]);
  return open.map((each) => ({
    uid: each.uid,
    name: names.get(each.uid) ?? "NAISI member",
    rows: each.rows.map((row) => ({ ...row, writerName: writerNameOf(names, row.writerUid) })),
  }));
}

/**
 * THE WRITER'S OWN EARLIER "HADN’T DONE THE READING" NOTES about one person
 * on this course, before the session they are writing about: from the
 * reports they sent (one equality on `writerUid`), never another
 * facilitator's.
 */
export async function ownEarlierNotes(writer: NotesWriter, runId: string, uid: string): Promise<EarlierNote[]> {
  held(writer);
  if (runId !== writer.runId) return [];
  const snap = await writer.db.collection(COURSE_SESSION_REPORTS_COLLECTION).where("writerUid", "==", writer.writerUid).get();
  const reports = snap.docs
    .map((doc) => normalizeSessionReport(doc.id, doc.data() ?? {}))
    .filter((report): report is CourseSessionReportDoc => report !== null && report.runId === runId && !report.unsent);
  return ownEarlierIn(reports, { writerUid: writer.writerUid, uid, before: writer.session });
}
