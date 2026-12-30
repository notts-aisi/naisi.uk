import type {
  AttendanceStatus,
  CourseAttendanceDoc,
  FacilitatorPresence,
  LateBy,
  LineSetterHow,
  RegisterCover,
} from "@/lib/firestore/courseAttendance";
import { answerOf, type LineAnswer } from "./answers";

/**
 * A row of the register as these readings need it: who, the week their line
 * starts at, and the weeks they are at another group's session. The
 * register's rows (`RegisterMember`) are exactly this and a name.
 */
export type DueRow = {
  uid: string;
  joinedWeekNumber: number;
  awayAt?: ReadonlyArray<{ weekNumber: number }>;
};

/**
 * Whether a row is due at this group's session in a week: the one rule's
 * answer (`isDueAt`, which the register's loader asks of each row's place,
 * `RegisterRoster.dueHere`), never worked out again here.
 */
export type DueAtWeek = (uid: string, weekNumber: number) => boolean;

/**
 * HOW A LINE OF A REGISTER ON AN INTAKE'S COURSE READS, and which lines a
 * press sets: what counts as set, "Everyone else is here"'s choice, the lines
 * Finish still waits for, and the order check on a save. Pure: no reads, no
 * writes, no clock; the route hands it the register as stored and the rows
 * the caller may set.
 *
 * ## What counts as set
 *
 * A line with a mark is set. So are two lines with none, because the site
 * already knows what they say: somebody who said on the site that they are
 * joining online reads as Joined online, and somebody running the session
 * who holds a place in the group (one of its facilitators who was there, or
 * the person given the session) reads as "Counted as here". Each of those is
 * written as a mark by the first press that reaches it: a tap on the line,
 * "Everyone else is here", or Finish, so a finished register stores every
 * line it counted. A line not coming that the person told us about on the
 * site carries the excused mark already, so it is set like any other.
 */

/** What the register holds about one line, as far as these readings ask. */
export type LineFacts = {
  mark: AttendanceStatus | null;
  /** Recorded online, beside a mark that says they came. */
  online: boolean;
  /** When they told us on the site that they can't make it, or null. */
  toldUsAt: Date | null;
  /** They said on the site that they are joining online. */
  saidOnline: boolean;
  /** They are running the session and hold a place in the group (`runningUids`). */
  running: boolean;
};

/** Why a line with no mark counts as set. */
export type CountedBecause = "said-online" | "running";

export type LineReading = {
  set: boolean;
  /** The answer the line reads as, set or counted; null while it is not set. */
  answer: LineAnswer | null;
  /** Why a line with no mark counts as set; null for a line set by its mark, or not set. */
  counted: CountedBecause | null;
};

/** One register's facts about one line. */
export function lineFactsOf(
  register: Pick<CourseAttendanceDoc, "records" | "online" | "excusedInAdvance" | "onlineSaid"> | null,
  uid: string,
  running: ReadonlySet<string>,
): LineFacts {
  const mark = register?.records[uid] ?? null;
  return {
    mark,
    online: register?.online[uid] === true,
    toldUsAt: register?.excusedInAdvance[uid] ?? null,
    saidOnline: Boolean(register?.onlineSaid[uid]),
    running: running.has(uid),
  };
}

/** How one line reads (see the module header). */
export function lineReading(facts: LineFacts, heldOnlineForAll: boolean): LineReading {
  if (facts.mark !== null) return { set: true, answer: answerOf(facts.mark, facts.online, heldOnlineForAll), counted: null };
  if (facts.running) return { set: true, answer: "here", counted: "running" };
  if (facts.saidOnline) return { set: true, answer: "online", counted: "said-online" };
  return { set: false, answer: null, counted: null };
}

/** The mark a press writes for a line that counts as set with no mark, or null for any other line. */
export function countedWrite(facts: LineFacts, heldOnlineForAll: boolean): { mark: "present"; online: boolean } | null {
  const reading = lineReading(facts, heldOnlineForAll);
  if (reading.counted === "running") return { mark: "present", online: heldOnlineForAll };
  if (reading.counted === "said-online") return { mark: "present", online: true };
  return null;
}

/**
 * WHO IS RUNNING THE SESSION AND HOLDS A PLACE IN THE GROUP, among the rows:
 * each of the group's facilitators the register does not record as not
 * there, and the person given the session. Their line counts as here.
 */
export function runningUids(input: {
  rows: Iterable<string>;
  facilitatorUids: readonly string[];
  facilitatorRecord: Readonly<Record<string, Pick<FacilitatorPresence, "state">>>;
  cover: Pick<RegisterCover, "kind" | "byUid"> | null;
}): Set<string> {
  const running = new Set<string>();
  for (const uid of input.facilitatorUids) {
    if (input.facilitatorRecord[uid]?.state !== "not-there") running.add(uid);
  }
  if (input.cover?.kind === "given") running.add(input.cover.byUid);
  const rows = new Set(input.rows);
  return new Set([...running].filter((uid) => rows.has(uid)));
}

/**
 * THE ROWS DUE AT THIS WEEK'S SESSION: the rows the one rule puts there
 * (`dueHere`), joined by then. Somebody whose place is at another session that
 * week is drawn beside the register with where they are going (`awayAt`):
 * they are no line Everyone else is here sets or Finish waits for, and the
 * person taking the register may still set them as having come here.
 */
export function rowsDueIn<T extends DueRow>(rows: readonly T[], weekNumber: number, dueHere: DueAtWeek): T[] {
  return rows.filter((row) => dueHere(row.uid, weekNumber) && weekNumber >= row.joinedWeekNumber);
}

/** The rows with a place at another group's session this week. */
export function rowsElsewhereIn<T extends DueRow>(rows: readonly T[], weekNumber: number): T[] {
  return rows.filter((row) => (row.awayAt ?? []).some((away) => away.weekNumber === weekNumber));
}

/** One line a press writes: a mark, and online beside it. */
export type PressedLine = { mark: "present"; online: boolean };

/**
 * "EVERYONE ELSE IS HERE": Here on every line due at this session that is
 * not set, and the lines that count as set without a mark written as what
 * they count as. Online when the register is held online for everybody, or
 * when the person said on the site they are joining online. Somebody with a
 * place at another session this week is never one of them, and nor is
 * anybody in `leaves`: the group's facilitators the register records as not
 * there, as the press leaves the record. Their line stays to set.
 */
export function everyoneElseLines(input: {
  rows: readonly DueRow[];
  weekNumber: number;
  dueHere: DueAtWeek;
  register: Pick<CourseAttendanceDoc, "records" | "online" | "excusedInAdvance" | "onlineSaid"> | null;
  running: ReadonlySet<string>;
  heldOnlineForAll: boolean;
  leaves?: ReadonlySet<string>;
}): Map<string, PressedLine> {
  const lines = new Map<string, PressedLine>();
  for (const row of rowsDueIn(input.rows, input.weekNumber, input.dueHere)) {
    if (input.leaves?.has(row.uid)) continue;
    const facts = lineFactsOf(input.register, row.uid, input.running);
    if (facts.mark !== null) continue;
    lines.set(row.uid, countedWrite(facts, input.heldOnlineForAll) ?? { mark: "present", online: input.heldOnlineForAll || facts.saidOnline });
  }
  return lines;
}

/**
 * WHAT FINISH STILL WAITS FOR, AND WHAT IT WRITES: the lines due at this
 * session that are not set (Finish is refused while there is one), and the
 * lines that count as set with no mark, which Finish writes.
 */
export function linesAtFinish(input: {
  rows: readonly DueRow[];
  weekNumber: number;
  dueHere: DueAtWeek;
  register: Pick<CourseAttendanceDoc, "records" | "online" | "excusedInAdvance" | "onlineSaid"> | null;
  running: ReadonlySet<string>;
  heldOnlineForAll: boolean;
}): { unset: string[]; counted: Map<string, PressedLine> } {
  const unset: string[] = [];
  const counted = new Map<string, PressedLine>();
  for (const row of rowsDueIn(input.rows, input.weekNumber, input.dueHere)) {
    const facts = lineFactsOf(input.register, row.uid, input.running);
    const write = countedWrite(facts, input.heldOnlineForAll);
    if (write) counted.set(row.uid, write);
    else if (!lineReading(facts, input.heldOnlineForAll).set) unset.push(row.uid);
  }
  return { unset, counted };
}

// ---------------------------------------------------------------------------
// One save a line, in order
// ---------------------------------------------------------------------------

/**
 * WHAT A PAGE KNOWS OF A LINE'S STAMP, as the register's GET sends it
 * (`registerCoverExtras`): its time, or "" for a line an approval set when
 * the reader is not an admin (who approved it, and when, are an admin's),
 * or null for a line nobody has set. The page sends this back with its next
 * save of the line.
 */
export function seenOf(stamp: { at: Date; how: LineSetterHow } | undefined, viewerIsAdmin: boolean): string | null {
  if (!stamp) return null;
  if (stamp.how === "approval" && !viewerIsAdmin) return "";
  return stamp.at.toISOString();
}

/**
 * WHETHER A LINE MOVED ON since the page last saw it: what the page sent is
 * not what it would be sent now. Two taps from two phones then never land
 * out of order: the second is refused with the line as it is.
 */
export function lineMovedOn(seen: string | null, stamp: { at: Date; how: LineSetterHow } | undefined, viewerIsAdmin: boolean): boolean {
  return seen !== seenOf(stamp, viewerIsAdmin);
}

// ---------------------------------------------------------------------------
// How late, kept beside Late alone
// ---------------------------------------------------------------------------

/**
 * THE LINES WHOSE HOW LATE GOES WITH A WRITE THAT SAYS NONE: every line the
 * write sets to anything but late, or clears, that has one stored, and every
 * line it sets to late over a stored mark that was not late (an entry left
 * beside another mark by a writer that does not know how late is never read
 * back as this Late's). `before` and `recordsBefore` are the register's raw
 * maps as stored. Every writer of a register's marks that does not say how
 * late asks this, so how late never outlives the Late it was said beside.
 */
export function lateByGoes(lines: Iterable<readonly [string, AttendanceStatus | null]>, before: unknown, recordsBefore: unknown): string[] {
  const asMap = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
  const stored = asMap(before);
  const marks = asMap(recordsBefore);
  const out: string[] = [];
  for (const [uid, mark] of lines) {
    if (Object.hasOwn(stored, uid) && (mark !== "late" || marks[uid] !== "late")) out.push(uid);
  }
  return out;
}

/** How late as a page is sent it: beside a Late line only. */
export function lateByOf(register: Pick<CourseAttendanceDoc, "records" | "lateBy">, uid: string): LateBy | null {
  return register.records[uid] === "late" ? (register.lateBy[uid] ?? null) : null;
}
