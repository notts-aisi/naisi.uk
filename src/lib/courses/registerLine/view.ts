import {
  INTAKE_REGISTER_SHAPE,
  type CourseAttendanceDoc,
  type LateBy,
} from "@/lib/firestore/courseAttendance";
import { lateByOf, rowsDueIn, rowsElsewhereIn, runningUids, type DueRow } from "./reading";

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
 *    them (`readsLineNotes`); the key is absent for anybody else.
 *  - `heldOnlineForAll`: when it was switched on, for a column held online
 *    for everybody; `at` null for a column not taken yet that its first save
 *    will switch on (the intake holds its sessions online, or the session is
 *    online for everybody).
 *  - `elsewhere`: each row with a place at a later session that week, with
 *    that group's name and day, for the line to say where they are going.
 *  - `running`: the rows counted as here because they run the session.
 *
 * Pure: the GET hands it the registers, the rows and where each row away is
 * going.
 */
export type RegisterLineExtras = {
  shape: Record<string, 2>;
  lateBy: Record<string, Record<string, LateBy>>;
  lineNotes?: Record<string, Record<string, { text: string; at: string }>>;
  heldOnlineForAll: Record<string, { at: string | null }>;
  elsewhere: Record<string, Record<string, { groupName: string; dateKey: string }>>;
  running: Record<string, string[]>;
};

/** One column as these extras need it. */
export type ExtrasColumn = { sessionKey: string; weekNumber: number; startsAt: Date | null; dateKey: string };

/** Where a row away in one week is going: the host group's name, and its session's day and start. */
export type AwayHost = { groupName: string; dateKey: string; startsAt: Date | null };

/** Whether a host's session is later than this one: by its start, or by its day when either has no time. */
function later(host: AwayHost, column: ExtrasColumn): boolean {
  if (host.startsAt && column.startsAt) return host.startsAt.getTime() > column.startsAt.getTime();
  return host.dateKey !== "" && column.dateKey !== "" && host.dateKey > column.dateKey;
}

export function registerLineExtras(input: {
  columns: readonly ExtrasColumn[];
  /** The registers stored, by session key. */
  registers: ReadonlyMap<string, CourseAttendanceDoc>;
  /** The columns whose register has not been taken: the older way's, or the new. */
  untaken: ReadonlySet<string>;
  /** A course an intake names: an untaken column is of the new kind. */
  intakesCourse: boolean;
  rows: readonly (DueRow & { uid: string })[];
  readsLineNotes: boolean;
  facilitatorUids: readonly string[];
  /** An untaken column its first save switches to held online for everybody. */
  startsOnline: (sessionKey: string) => boolean;
  /** Where a row away in a week is going, or null when it cannot be said. */
  hostOf: (uid: string, weekNumber: number) => AwayHost | null;
}): RegisterLineExtras | null {
  const out: RegisterLineExtras = { shape: {}, lateBy: {}, heldOnlineForAll: {}, elsewhere: {}, running: {} };
  if (input.readsLineNotes) out.lineNotes = {};
  const rowUids = new Set(input.rows.map((row) => row.uid));
  for (const column of input.columns) {
    const register = input.registers.get(column.sessionKey) ?? null;
    const newKind =
      register?.shape === INTAKE_REGISTER_SHAPE || (input.intakesCourse && input.untaken.has(column.sessionKey));
    if (!newKind) continue;
    const key = column.sessionKey;
    out.shape[key] = INTAKE_REGISTER_SHAPE;
    const due = rowsDueIn(input.rows, column.weekNumber);
    const running = runningUids({
      rows: due.map((row) => row.uid),
      facilitatorUids: input.facilitatorUids,
      facilitatorRecord: register?.facilitatorRecord ?? {},
      cover: register?.cover ?? null,
    });
    if (running.size > 0) out.running[key] = due.map((row) => row.uid).filter((uid) => running.has(uid));
    const away: Record<string, { groupName: string; dateKey: string }> = {};
    for (const row of rowsElsewhereIn(input.rows, column.weekNumber)) {
      const host = input.hostOf(row.uid, column.weekNumber);
      if (host && later(host, column)) away[row.uid] = { groupName: host.groupName, dateKey: host.dateKey };
    }
    if (Object.keys(away).length > 0) out.elsewhere[key] = away;
    if (register?.shape !== INTAKE_REGISTER_SHAPE && input.startsOnline(key)) out.heldOnlineForAll[key] = { at: null };
    if (!register) continue;
    const late: Record<string, LateBy> = {};
    for (const uid of Object.keys(register.lateBy)) {
      const by = rowUids.has(uid) ? lateByOf(register, uid) : null;
      if (by !== null) late[uid] = by;
    }
    if (Object.keys(late).length > 0) out.lateBy[key] = late;
    if (out.lineNotes) {
      const notes: Record<string, { text: string; at: string }> = {};
      for (const [uid, note] of Object.entries(register.lineNotes)) {
        if (rowUids.has(uid)) notes[uid] = { text: note.text, at: note.at.toISOString() };
      }
      if (Object.keys(notes).length > 0) out.lineNotes[key] = notes;
    }
    if (register.heldOnlineForAll) out.heldOnlineForAll[key] = { at: register.heldOnlineForAll.at.toISOString() };
  }
  return Object.keys(out.shape).length > 0 ? out : null;
}
