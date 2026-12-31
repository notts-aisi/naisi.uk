import {
  INTAKE_REGISTER_SHAPE,
  type CourseAttendanceDoc,
  type LateBy,
} from "@/lib/firestore/courseAttendance";
import { lateByOf, rowsDueIn, rowsElsewhereIn, runningUids, type DueAtWeek, type DueRow } from "./reading";

/**
 * WHAT THE REGISTER'S GET ADDS FOR A REGISTER ON AN INTAKE'S COURSE, by
 * session key, the columns of that kind alone. Every key is absent from the
 * answer while no column is of that kind, so the answer about any other
 * register is exactly what it was.
 *
 *  - `shape`: 2 for a column whose register is stored as that kind, or has
 *    not been taken yet on a course an intake names (its first save stores
 *    it). A column taken the older way has none.
 *  - `lateBy`: how late, beside each Late line, rows only.
 *  - `lineNotes`: the note on each line, rows only, and only to a reader of
 *    that session's notes (`readsLineNotesAt`); the key is absent for
 *    anybody who reads none. Never the note on the reader's own line.
 *  - `heldOnlineForAll`: when it was switched on, for a column held online
 *    for everybody; `at` null for a column not taken yet that its first save
 *    will switch on (the intake holds its sessions online, or the session is
 *    online for everybody).
 *  - `elsewhere`: each row with a place at another session that week,
 *    earlier or later, with that group's name and day, and whether that
 *    session's own register records them as having come (`went`), for the
 *    line to say where they are going, or that they went there instead.
 *  - `running`: the rows counted as here because they run the session.
 *  - `noteReaders`: who reads a note on a line of this session, beside the
 *    group's facilitators and the admins (said by role): the course's lead
 *    or leads, and the person given this session to run while it is theirs,
 *    by first name. Sent with `lineNotes`, to a reader of them alone.
 *
 * Pure: the GET hands it the registers, the rows and where each row away is
 * going.
 */
export type RegisterLineExtras = {
  shape: Record<string, 2>;
  lateBy: Record<string, Record<string, LateBy>>;
  lineNotes?: Record<string, Record<string, { text: string; at: string }>>;
  noteReaders?: Record<string, NoteReaders>;
  heldOnlineForAll: Record<string, { at: string | null }>;
  elsewhere: Record<string, Record<string, Elsewhere>>;
  running: Record<string, string[]>;
};

/** Where a row with a place at another session that week is going, and whether that session's register records them as having come. */
export type Elsewhere = { groupName: string; dateKey: string; went: boolean };

/**
 * Who reads a note on a line of one session, beside the group's
 * facilitators and the admins: the course's lead or leads, and the person
 * given the session, by first name ("" for an account with no name).
 * `leadUnread` is there, and true, only when who leads the course could not
 * be read: no lead is named, and the sheet says the course's lead reads
 * notes when it has one.
 */
export type NoteReaders = { leads: string[]; given: string | null; leadUnread?: true };

/** One column as these extras need it. */
export type ExtrasColumn = { sessionKey: string; weekNumber: number };

/** Where a row away in one week is going: the host group's name, its session's day, and whether its register records them as having come. */
export type AwayHost = Elsewhere;

export function registerLineExtras(input: {
  columns: readonly ExtrasColumn[];
  /** The registers stored, by session key. */
  registers: ReadonlyMap<string, CourseAttendanceDoc>;
  /** The columns whose register has not been taken: the older way's, or the new. */
  untaken: ReadonlySet<string>;
  /** A course an intake names: an untaken column is of the new kind. */
  intakesCourse: boolean;
  rows: readonly (DueRow & { uid: string })[];
  /** Whether a row is due at this group's session in a week (the one rule, `RegisterRoster.dueHere`). */
  dueHere: DueAtWeek;
  /** Whether the reader reads the notes on lines of this session (`readsLineNotesAt`). */
  readsLineNotesAt: (sessionKey: string) => boolean;
  /** Who is reading: never sent the note on their own line. */
  viewerUid: string;
  facilitatorUids: readonly string[];
  /** An untaken column its first save switches to held online for everybody. */
  startsOnline: (sessionKey: string) => boolean;
  /** Where a row away in a week is going, or null when it cannot be said. */
  hostOf: (uid: string, weekNumber: number) => AwayHost | null;
  /** The course's lead or leads by first name, who read every session's notes. */
  leadFirstNames: readonly string[];
  /** True when who leads the course could not be read: no lead is named, and the readers say so (absent reads as false). */
  leadUnread?: boolean;
  /** The first name of the person given this session to run while it is theirs, or null. */
  givenFirstName: (sessionKey: string) => string | null;
}): RegisterLineExtras | null {
  const out: RegisterLineExtras = { shape: {}, lateBy: {}, heldOnlineForAll: {}, elsewhere: {}, running: {} };
  // The notes, and who reads them, only to a reader of them: the keys are
  // absent for a reader of no session's notes.
  if (input.columns.some((column) => input.readsLineNotesAt(column.sessionKey))) {
    out.lineNotes = {};
    out.noteReaders = {};
  }
  const rowUids = new Set(input.rows.map((row) => row.uid));
  for (const column of input.columns) {
    const register = input.registers.get(column.sessionKey) ?? null;
    const newKind =
      register?.shape === INTAKE_REGISTER_SHAPE || (input.intakesCourse && input.untaken.has(column.sessionKey));
    if (!newKind) continue;
    const key = column.sessionKey;
    out.shape[key] = INTAKE_REGISTER_SHAPE;
    const due = rowsDueIn(input.rows, column.weekNumber, input.dueHere);
    const running = runningUids({
      rows: due.map((row) => row.uid),
      facilitatorUids: input.facilitatorUids,
      facilitatorRecord: register?.facilitatorRecord ?? {},
      cover: register?.cover ?? null,
    });
    if (running.size > 0) out.running[key] = due.map((row) => row.uid).filter((uid) => running.has(uid));
    const away: Record<string, Elsewhere> = {};
    for (const row of rowsElsewhereIn(input.rows, column.weekNumber)) {
      const host = input.hostOf(row.uid, column.weekNumber);
      if (host) away[row.uid] = { groupName: host.groupName, dateKey: host.dateKey, went: host.went };
    }
    if (Object.keys(away).length > 0) out.elsewhere[key] = away;
    const readsHere = input.readsLineNotesAt(key);
    if (out.noteReaders && readsHere) out.noteReaders[key] = { leads: [...input.leadFirstNames], given: input.givenFirstName(key), ...(input.leadUnread ? { leadUnread: true as const } : {}) };
    if (register?.shape !== INTAKE_REGISTER_SHAPE && input.startsOnline(key)) out.heldOnlineForAll[key] = { at: null };
    if (!register) continue;
    const late: Record<string, LateBy> = {};
    for (const uid of Object.keys(register.lateBy)) {
      const by = rowUids.has(uid) ? lateByOf(register, uid) : null;
      if (by !== null) late[uid] = by;
    }
    if (Object.keys(late).length > 0) out.lateBy[key] = late;
    if (out.lineNotes && readsHere) {
      const notes: Record<string, { text: string; at: string }> = {};
      for (const [uid, note] of Object.entries(register.lineNotes)) {
        // Never the note on the reader's own line: a reader who holds a place
        // in the group is sent their line's answer and nothing written about it.
        if (rowUids.has(uid) && uid !== input.viewerUid) notes[uid] = { text: note.text, at: note.at.toISOString() };
      }
      if (Object.keys(notes).length > 0) out.lineNotes[key] = notes;
    }
    if (register.heldOnlineForAll) out.heldOnlineForAll[key] = { at: register.heldOnlineForAll.at.toISOString() };
  }
  return Object.keys(out.shape).length > 0 ? out : null;
}
