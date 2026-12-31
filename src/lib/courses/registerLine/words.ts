import type { LateBy } from "@/lib/firestore/courseAttendance";
import type { LineAnswer } from "./answers";

/**
 * THE WORDS OF A REGISTER ON AN INTAKE'S COURSE THAT ITS ROUTES SAY: each
 * answer's name, and every refusal of a save, plain, each saying what to do.
 * Read by the people who take the register (the group's facilitators,
 * somebody given the session, the course's lead and admins); never by the
 * people on it. Pure, with no server import. No dash of either kind.
 */

/** Each answer by its name on the register. */
export const LINE_ANSWER_WORDS: Record<LineAnswer, string> = {
  here: "Here",
  late: "Late",
  "left-early": "Left early",
  online: "Joined online",
  "told-us": "Not here: told us beforehand",
  "no-word": "Not here: no word",
};

/** How late, as the register says it. */
export const LATE_BY_WORDS: Record<LateBy, string> = {
  15: "about 15 minutes",
  30: "about 30 minutes",
  60: "an hour or more",
};

/** One answer in a sentence: "Late, about 30 minutes", or "Here". */
export function answerWords(answer: LineAnswer, lateBy: LateBy | null): string {
  if (answer === "late" && lateBy !== null) return `${LINE_ANSWER_WORDS.late}, ${LATE_BY_WORDS[lateBy]}`;
  return LINE_ANSWER_WORDS[answer];
}

/** The refusal of a save whose line moved on since the page last saw it. */
export function lineMovedOnWords(firstName: string, answer: LineAnswer | null, lateBy: LateBy | null): string {
  const who = firstName.trim() || "This person";
  const now = answer === null ? "It has no answer now." : `It now says ${answerWords(answer, lateBy)}.`;
  return `${who}’s line changed since you opened it. ${now}`;
}

/** Finish's refusal while lines are still to set. */
export function linesToSetWords(n: number): string {
  return n === 1 ? "1 line to set." : `${n} lines to set.`;
}

export const LINE_REFUSAL = {
  /** A register of the older kind: its own page takes it as it always has. */
  olderWay: "This register is taken the older way.",
  /** A finished register changes only by a correction. */
  finished: "This register is finished, so a line changes only by a correction.",
  /** Late with no how late. */
  lateByMissing: "Choose how late they were.",
  /** How late beside an answer that is not Late. */
  lateByNotLate: "How late goes only with Late.",
  /** A note the caller is not one of the readers of. */
  noteNotYours: "Notes on lines are for the people running this session, the course’s lead and admins, so this wasn’t saved.",
  /** A note on the writer's own line: a note never reaches the person it is about. */
  noteOwnLine: "You can’t write a note on your own line, so this wasn’t saved.",
  /** A note that is not text. */
  noteText: "The note must be text.",
  /** A save naming nobody on the register. */
  notARow: "That person isn’t on this register.",
  /** A body that asks for none of the four saves, or more than one. */
  oneThing: "Save one thing at a time: a line, a note, held online for everybody, or everyone else is here.",
} as const;

/**
 * The older save's refusal on a course an intake names, where a register is
 * taken one line at a time, and nothing is stored. The older grid that sent
 * it is drawn there in two places: by a page whose read failed, and for a
 * session taken the older way before (where a reload draws the same grid).
 * The save cannot tell which, so it says the one way that is true from
 * both: the session opened from the group's page draws its own register.
 */
export const OLDER_SAVE_REFUSAL = {
  /** An intake names the run and the register is not taken yet. */
  intake: "This wasn’t saved: this register is taken one line at a time now. Open that session from the group’s page to take it.",
  /** Whether an intake names the run could not be read. */
  unknown: "This wasn’t saved: the register couldn’t be read just now. Try again in a moment.",
} as const;

/** "Thu": the day of a session's date, in London, from its date key; "" for none. */
function dayOf(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" }).format(new Date(`${dateKey}T12:00:00Z`));
}

/** Where somebody with a place at another session that week is going: "Nell has a place at Riverside on Wed." */
function placeElsewhereWords(firstName: string, groupName: string, dateKey: string): string {
  const who = firstName.trim() || "This person";
  const where = groupName.trim() || "another group";
  const day = dayOf(dateKey);
  return `${who} has a place at ${where}${day ? ` on ${day}` : " this week"}.`;
}

/**
 * The refusal of any answer but one that says they came, on the line of
 * somebody with a place at another session that week: "Nell has a place at
 * Riverside on Wed. Set this line only if they came here."
 */
export function elsewhereLineWords(firstName: string, groupName: string, dateKey: string): string {
  return `${placeElsewhereWords(firstName, groupName, dateKey)} Set this line only if they came here.`;
}

/**
 * The refusal of an answer that says they came, on that line, before this
 * session has started: until then the visit is called off on its own, which
 * tells the people it told.
 */
export function cameHereTooSoonWords(firstName: string, groupName: string, dateKey: string): string {
  return `${placeElsewhereWords(firstName, groupName, dateKey)} You can set this line once this session has started.`;
}

/**
 * The question asked before an answer that says they came is saved on that
 * line, once this session has started: saving it gives the other place up,
 * and nothing on the register can give it back.
 */
export function cameHereAskWords(firstName: string, groupName: string, dateKey: string): string {
  return `${placeElsewhereWords(firstName, groupName, dateKey)} Marking them here gives that place up, and the register can’t give it back. Mark them here?`;
}

/** A note longer than a line's note may be. */
export function noteTooLongWords(max: number): string {
  return `That note is too long (maximum ${max} characters).`;
}
