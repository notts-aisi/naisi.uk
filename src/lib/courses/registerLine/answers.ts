import {
  LATE_BY_MINUTES,
  cameBy,
  type AttendanceStatus,
  type LateBy,
} from "@/lib/firestore/courseAttendance";

/**
 * THE SIX ANSWERS A LINE OF A REGISTER ON AN INTAKE'S COURSE TAKES, and what
 * each stores. A register of that kind (`shape: 2` on the document) is taken
 * one line at a time, each line set by choosing one answer, which saves it.
 * Nothing new is stored for an answer: each is one of the five marks, with
 * `online` beside a mark that says the person came, and how late beside
 * `late` alone.
 *
 *   Here                          present      online false, or true while
 *                                              "Held online for everybody" is on
 *   Late (about 15, about 30,     late         lateBy 15, 30 or 60
 *     an hour or more)
 *   Left early                    left-early
 *   Joined online                 present      online true
 *   Not here: told us beforehand  excused      (their own word in advance, kept
 *                                              beside it when they gave one)
 *   Not here: no word             absent
 *
 * Pure, with no server import, so a page can ask the same table.
 */

/** One line's answer. */
export type LineAnswer = "here" | "late" | "left-early" | "online" | "told-us" | "no-word";

export const LINE_ANSWERS: readonly LineAnswer[] = ["here", "late", "left-early", "online", "told-us", "no-word"];

/** What one answer stores on the line. `online` is null beside a mark that does not say the person came. */
export type StoredLine = { mark: AttendanceStatus; online: boolean | null; lateBy: LateBy | null };

/**
 * WHAT AN ANSWER STORES. `lateBy` is how late, for Late alone (required
 * there, refused anywhere else, by the parser below). Here, Late and Left
 * early are online exactly while the register is held online for everybody;
 * Joined online is always online.
 */
export function storedOf(answer: LineAnswer, lateBy: LateBy | null, heldOnlineForAll: boolean): StoredLine {
  switch (answer) {
    case "here":
      return { mark: "present", online: heldOnlineForAll, lateBy: null };
    case "late":
      return { mark: "late", online: heldOnlineForAll, lateBy };
    case "left-early":
      return { mark: "left-early", online: heldOnlineForAll, lateBy: null };
    case "online":
      return { mark: "present", online: true, lateBy: null };
    case "told-us":
      return { mark: "excused", online: null, lateBy: null };
    case "no-word":
      return { mark: "absent", online: null, lateBy: null };
  }
}

/**
 * THE ANSWER A STORED LINE READS AS, or null for a line with no mark. A
 * present line recorded online reads as Joined online unless the whole
 * register is held online for everybody, where everybody who came was online
 * and it reads as Here.
 */
export function answerOf(mark: AttendanceStatus | null | undefined, online: boolean, heldOnlineForAll: boolean): LineAnswer | null {
  switch (mark) {
    case "present":
      return online && !heldOnlineForAll ? "online" : "here";
    case "late":
      return "late";
    case "left-early":
      return "left-early";
    case "excused":
      return "told-us";
    case "absent":
      return "no-word";
    default:
      return null;
  }
}

/** Whether a value is one of the six answers. */
export function isLineAnswer(value: unknown): value is LineAnswer {
  return LINE_ANSWERS.includes(value as LineAnswer);
}

/** Whether a value is how late a person may be recorded as. */
export function isLateBy(value: unknown): value is LateBy {
  return LATE_BY_MINUTES.includes(value as LateBy);
}

/** Whether an answer says the person came. */
export function answerCame(answer: LineAnswer): boolean {
  return cameBy(storedOf(answer, null, false).mark);
}

/**
 * HOW LATE, AS A CORRECTION'S MARKS CARRY IT: `lateBy` on an entry of a
 * `marks` list, 15, 30 or 60 beside `late` alone. The uids that carry one,
 * or null for a list where one is not a value it may be. A list with none,
 * or no list, carries none.
 */
export function marksLateBy(raw: unknown): Map<string, LateBy> | null {
  const out = new Map<string, LateBy>();
  if (!Array.isArray(raw)) return out;
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { uid, status, lateBy } = entry as Record<string, unknown>;
    if (lateBy === undefined || lateBy === null) continue;
    if (typeof uid !== "string" || status !== "late" || !isLateBy(lateBy)) return null;
    out.set(uid, lateBy);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The route's answer: `POST /api/courses/groups/[groupId]/attendance/line`
// ---------------------------------------------------------------------------

/**
 * ONE LINE AS IT STANDS, as the route answers it: its answer (null while it
 * has none), how late beside Late, and `seen`, the stamp a page sends back
 * with its next save of this line (null while nobody has set it). A save
 * whose `seen` is not the line's now is refused, with the line as it is.
 */
export type LineNow = { uid: string; answer: LineAnswer | null; lateBy: LateBy | null; seen: string | null };

/** A note on a line as the route answers it: the words ("" once cleared) and when, null once cleared. */
export type LineNoteNow = { uid: string; text: string; at: string | null };

/**
 * The route's answer to each of the four saves. A line's answer comes back
 * with `answer: null` and `seen: null` once cleared, and with `lineNote`
 * when its note was saved with it.
 */
export type LineSaveResult =
  | { ok: true; sessionKey: string; line: LineNow; lineNote?: LineNoteNow }
  | { ok: true; sessionKey: string; lineNote: LineNoteNow }
  | { ok: true; sessionKey: string; heldOnlineForAll: boolean }
  | { ok: true; sessionKey: string; set: number; at: string };

/** The route's refusal of a save whose line moved on: the sentence, and the line as it is now. */
export type LineMovedOnRefusal = { error: string; line: LineNow };
