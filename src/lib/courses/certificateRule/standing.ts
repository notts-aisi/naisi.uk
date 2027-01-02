import { readingStateOf, type AskFacts, type ReadingFacts, type ReadingState } from "../coursework/pieceState";
import { joinedFloor, type LineKind } from "../dueAt/line";
import { inPersonNeededOf, sessionsNeededOf, type IntakeRule } from "./model";
import type { PresentingWay } from "./presenting";
import { shortWords, type NamedPiece, type StandingState } from "./words";

/**
 * WHERE SOMEBODY STANDS AGAINST AN INTAKE'S CERTIFICATE RULE: the one
 * function that decides it (`standingOf`), for every page that says it. Pure:
 * the rule, the lines and the pieces' facts are read by the caller
 * (`./read.ts`), and the clock is in them already.
 *
 * WHAT IT COUNTS, from the person's one line a week (`linesOf`,
 * `src/lib/courses/dueAt/line.ts`):
 *  - came: `in-room`, `online`, and `not-held`;
 *  - in person: `in-room` and `not-held`. Joining online counts as coming
 *    and not as in person (the owner, Sat 26 Dec 2026). A session that did
 *    not happen counts, for everybody due at it, as came and in person (the
 *    owner, the same day: "Yes to both"). That is decided HERE, for the
 *    certificate alone: the register's own figures (`rollupOfLines`) still
 *    count such a session for nobody, and are not changed;
 *  - missed: `missed`;
 *  - still to come: `waiting`, a register not finished or not opened yet,
 *    which may still say they came;
 *  - nothing: `before-joined` and `no-session`.
 *
 * DURING THE COURSE: PAST THE RULE when what they came to and what is still
 * to come cannot reach the sessions needed, or the same in person; AT THE
 * LIMIT while they still need something and need every session left for it,
 * or every one left in person ("they need every session left, or every one
 * left in person"); ON TRACK otherwise. Coursework never puts anybody at the
 * limit or past the rule during the course (a piece is due late in the
 * course and counts late too): it is reported beside the state.
 *
 * ONCE THE RUN IS OVER (`runEndOf`): MEETS THE RULE when they came to the
 * sessions needed, in person as many as needed, and every piece that counts
 * counts; otherwise SHORT, with what is short in words (`shortWords`).
 *
 * WHERE PRESENTING COUNTS (the rule's `presenting`), it is decided here and
 * nowhere else. During the course it moves nobody's state, as coursework
 * does not. Once the course is over (the caller's `over`, from
 * `certificateEndOf`: the later of the last session and the end of the
 * occasion's latest date, and never while no first date is set), MEETS THE
 * RULE needs, as well, a record that they presented, in any
 * of the four ways; without one they are SHORT, "not presented". The answer
 * carries the way chosen and the way recorded (`presenting`), never a line of
 * why, and only where presenting counts: with it off every standing is what
 * it was before presenting existed.
 *
 * A PIECE COUNTS once it is handed in, read or not, late or not: its state
 * (`readingStateOf`, asked here and decided nowhere else) is `sent`, `late`,
 * `read`, `changed` or `new-version`. Not while it is `asked-again` (asked
 * for again, nothing new in), and not before it is handed in.
 *
 * Somebody who joined after the first session they were due at is held to
 * the same numbers (the owner: the lead decides at the end); once the run is
 * over, what is short of theirs reads "Joined in week {n}" alone, and the
 * counts stay on the standing for the page that shows them.
 *
 * The numbers are the rule's own, as it was saved and told: the sessions
 * needed over the taught sessions it said (`sessionsNeededOf`), never worked
 * out again here.
 */

/** The states of a piece that count towards the certificate: handed in, read or not. */
export const COUNTING_STATES: readonly ReadingState[] = ["sent", "late", "read", "changed", "new-version"];

/** Whether a piece in this state counts towards the certificate. */
export function pieceCounts(state: ReadingState): boolean {
  return COUNTING_STATES.includes(state);
}

/** One counting piece, where it is, what it is called, and its facts as `pieceFactsOf` built them. */
export type StandingPieceInput = {
  piece: NamedPiece & { weekId: string; blockId: string };
  facts: { piece: ReadingFacts; ask?: AskFacts };
};

export type StandingInput = {
  /** The published rule. */
  rule: Pick<IntakeRule, "gives" | "sessions" | "inPerson" | "taught" | "presenting">;
  /** The person's lines, one a session they were due at (`linesOf`). */
  lines: ReadonlyArray<{ kind: LineKind }>;
  /** Every piece on the rule, in its order, with the person's facts. */
  pieces: readonly StandingPieceInput[];
  /** The run's last session is over (`runEndOf`). */
  over: boolean;
  /** The week their place says they joined (`joinedWeekNumber` on the place). */
  joinedFrom: number;
  /** Their presenting record, where presenting counts: the way chosen and the way recorded (never the line of why). Null or absent for no record. */
  presenting?: { chose: PresentingWay | null; presented: PresentingWay | null } | null;
};

/** One counting piece of a person's, as their standing reports it. */
export type StandingPiece = {
  weekId: string;
  blockId: string;
  kind: NamedPiece["kind"];
  weekNumber: number;
  name: string;
  /** Handed in, read or not, and not asked for again with nothing new in. */
  counts: boolean;
  /** Its state for the team reading it. */
  reading: ReadingState;
};

export type Standing = {
  state: StandingState;
  /** Sessions came to, in person or online, a session that did not happen among them. */
  came: number;
  /** Of those, in the room (a session that did not happen among them). */
  inPerson: number;
  missed: number;
  /** Sessions whose register is not finished yet, or still to come. */
  toCome: number;
  /** Sessions decided so far: came and missed. */
  dueSoFar: number;
  /** The sessions needed, as a number, of the taught sessions the rule said. */
  needed: number;
  /** The sessions needed in person, 0 for none. */
  inPersonNeeded: number;
  taught: number;
  pieces: StandingPiece[];
  /** How many of the pieces count. */
  piecesCounting: number;
  /** The week they joined, when it was after the first session they were due at; null otherwise. */
  joinedWeek: number | null;
  /** What is short, in words, once the run is over; null unless Short. */
  short: string | null;
  /**
   * Where presenting counts, and only there: that it counts, the way they said
   * they would present (null for nothing said, the first way) and the way a
   * lead or an admin recorded (null while nobody has). Never a line of why.
   */
  presenting?: StandingPresenting;
};

/** What a standing says of presenting. */
export type StandingPresenting = { counts: true; chose: PresentingWay | null; presented: PresentingWay | null };

/** Whether a total can still reach what is needed: past, at the limit, or fine. */
function reach(have: number, toCome: number, needed: number): "past" | "limit" | "fine" {
  if (needed <= 0 || have >= needed) return "fine";
  if (have + toCome < needed) return "past";
  return have + toCome === needed ? "limit" : "fine";
}

/** WHERE ONE PERSON STANDS (see the module comment); null for a course that gives no certificate. */
export function standingOf(input: StandingInput): Standing | null {
  const { rule } = input;
  if (!rule.gives) return null;
  const taught = rule.taught;
  const needed = sessionsNeededOf(rule, taught);
  const inPersonNeeded = inPersonNeededOf(rule, taught);

  let came = 0;
  let inPerson = 0;
  let missed = 0;
  let toCome = 0;
  let joinedLate = false;
  for (const line of input.lines) {
    switch (line.kind) {
      case "in-room":
      case "not-held":
        came += 1;
        inPerson += 1;
        break;
      case "online":
        came += 1;
        break;
      case "missed":
        missed += 1;
        break;
      case "waiting":
        toCome += 1;
        break;
      case "before-joined":
        joinedLate = true;
        break;
      case "no-session":
        break;
    }
  }

  const pieces: StandingPiece[] = input.pieces.map(({ piece, facts }) => {
    const reading = readingStateOf(facts.piece, facts.ask ?? null);
    return { weekId: piece.weekId, blockId: piece.blockId, kind: piece.kind, weekNumber: piece.weekNumber, name: piece.name, counts: pieceCounts(reading), reading };
  });
  const piecesCounting = pieces.filter((piece) => piece.counts).length;
  const joinedWeek = joinedLate ? joinedFloor(input.joinedFrom) : null;
  const presenting: StandingPresenting | null =
    rule.presenting === true ? { counts: true, chose: input.presenting?.chose ?? null, presented: input.presenting?.presented ?? null } : null;
  const notPresented = presenting !== null && presenting.presented === null;

  let state: StandingState;
  let short: string | null = null;
  if (input.over) {
    const met = came >= needed && inPerson >= inPersonNeeded && piecesCounting === pieces.length && !notPresented;
    state = met ? "meets" : "short";
    if (!met) {
      short = shortWords({
        joinedWeek,
        sessionsShort: Math.max(0, needed - came),
        inPerson,
        inPersonNeeded,
        pieces,
        ...(notPresented ? { notPresented } : {}),
      });
    }
  } else {
    const sessions = reach(came, toCome, needed);
    const there = reach(inPerson, toCome, inPersonNeeded);
    state = sessions === "past" || there === "past" ? "past-the-rule" : sessions === "limit" || there === "limit" ? "at-the-limit" : "on-track";
  }

  return { state, came, inPerson, missed, toCome, dueSoFar: came + missed, needed, inPersonNeeded, taught, pieces, piecesCounting, joinedWeek, short, ...(presenting ? { presenting } : {}) };
}
