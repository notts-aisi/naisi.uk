import { inWords } from "../finishing/words";
import type { CountingPiece } from "../weekBlocks/reader";
import type { PresentingWay } from "./presenting";

/**
 * THE WORDS OF AN INTAKE'S CERTIFICATE RULE, in one place: the one sentence
 * people read, the two lines staff read of the rule, and where somebody
 * stands against it.
 *
 * THE SENTENCE IS BUILT, NEVER TYPED (the owner, Wed 30 Dec 2026: "Emails and
 * pages show that course's own rule in a sentence built from its settings,
 * and nothing for a course with no certificate"). `certificateRuleSentence`
 * is its one builder. It is built when the rule is saved and stored with it
 * (`writeIntakeRuleIn`), so what people were told stays what they were told;
 * every page and email that says the rule reads the stored words.
 *
 * Every number and name comes in from a record; nothing here knows a course.
 * A piece's name is its title as the editor holds it, and no piece is
 * special.
 *
 * THE OCCASION PEOPLE PRESENT AT, where presenting counts towards the
 * certificate, is named by `occasionOf` alone ("the symposium" unless the
 * course's rule names it otherwise), and every word here that names it asks
 * that function. Its default name is written in this file and nowhere else.
 *
 * Pure: no reads, nothing server-only.
 */

/** What names a piece in the words: its kind, its week and its title. */
export type NamedPiece = Pick<CountingPiece, "kind" | "weekNumber" | "name">;

/** A written answer has no title of its own: this is what the words call it. */
export const WRITTEN_ANSWER_NAME = "the written answer";

/** A piece's name: a task's title or a link box's label as the editor holds it (a title is kept as written, whatever it ends with); a written answer as "the written answer". */
export function pieceNameWords(piece: Pick<NamedPiece, "kind" | "name">): string {
  return piece.kind === "answer" ? WRITTEN_ANSWER_NAME : piece.name.trim();
}

/** The place words, "first" to "tenth"; past ten, "11th", "12th" and on. */
const PLACES = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

function placeWords(place: number): string {
  if (place >= 1 && place <= PLACES.length) return PLACES[place - 1];
  const lastTwo = place % 100;
  const last = place % 10;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? "th" : last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th";
  return `${place}${suffix}`;
}

/**
 * EACH WRITTEN ANSWER'S PLACE among the written answers that count in its
 * week, in the order the pieces are given (page order), where its week has
 * two or more that count; null for a week with one, and for every other
 * kind of piece.
 */
function answerPlacesOf(pieces: readonly Pick<NamedPiece, "kind" | "weekNumber">[]): Array<number | null> {
  const inWeek = new Map<number, number>();
  for (const piece of pieces) if (piece.kind === "answer") inWeek.set(piece.weekNumber, (inWeek.get(piece.weekNumber) ?? 0) + 1);
  const seen = new Map<number, number>();
  return pieces.map((piece) => {
    if (piece.kind !== "answer" || (inWeek.get(piece.weekNumber) ?? 0) < 2) return null;
    const place = (seen.get(piece.weekNumber) ?? 0) + 1;
    seen.set(piece.weekNumber, place);
    return place;
  });
}

/**
 * EVERY PIECE AS THE RULE NAMES IT, in the order given: "Map the harbour from
 * week 3", "the written answer from week 2". Two or more written answers that
 * count in one week are numbered in that order: "the first written answer
 * from week 5", "the second written answer from week 5". A task or a link box
 * with no name left (its block taken out of its week since the rule was
 * saved, as a staff line reads it) is named by its kind: "the task from week
 * 4", "the link box from week 6". No sentence is built from such a piece: the
 * block reader keeps no task without a title and no link box without a label.
 */
export function piecesInRuleWords(pieces: readonly NamedPiece[]): string[] {
  const places = answerPlacesOf(pieces);
  return pieces.map((piece, index) => {
    const place = places[index];
    const name = place === null ? pieceNameWords(piece) || (piece.kind === "task" ? "the task" : "the link box") : `the ${placeWords(place)} written answer`;
    return `${name} from week ${piece.weekNumber}`;
  });
}

// ---------------------------------------------------------------------------
// The occasion people present at
// ---------------------------------------------------------------------------

/** The occasion's name when the rule names none: as it reads in a sentence. */
export const DEFAULT_OCCASION = "the symposium";

/** What names the occasion: the rule's own `symposium`, whose `name` is kept only when it is not the default. */
export type OccasionSource = { symposium?: { name?: string } | null } | null | undefined;

/**
 * THE OCCASION'S NAME, AS IT READS IN A SENTENCE: the name the rule keeps, or
 * "the symposium". The one function that answers it: every sentence, line
 * and page that names the occasion asks this (or `occasionAtLineStartOf`).
 */
export function occasionOf(rule: OccasionSource): string {
  const name = rule?.symposium?.name?.trim();
  return name ? name : DEFAULT_OCCASION;
}

/** The occasion's name at the start of a line: "The symposium". */
export function occasionAtLineStartOf(rule: OccasionSource): string {
  const name = occasionOf(rule);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * HOW EACH WAY OF PRESENTING READS after "present": the first names the
 * occasion. "in person at the symposium", "in person on the second date",
 * "live over a video call", "in a video recorded beforehand".
 */
export function presentingWayWords(way: PresentingWay, rule: OccasionSource): string {
  switch (way) {
    case "first-date":
      return `in person at ${occasionOf(rule)}`;
    case "second-date":
      return "in person on the second date";
    case "live-call":
      return "live over a video call";
    case "recorded":
      return "in a video recorded beforehand";
  }
}

/** What the sentence and the staff lines are built from. */
export type RuleWordsFacts = {
  /** Whether the course gives a certificate. With false there are no words at all. */
  gives: boolean;
  /** The sessions needed, as a number (`sessionsNeededOf`). */
  needed: number;
  /** The taught sessions. */
  taught: number;
  /** The sessions needed in person (`inPersonNeededOf`), 0 for none. */
  inPerson: number;
  /** The pieces that count, in page order. */
  pieces: readonly NamedPiece[];
  /** Presenting counts towards the certificate (the rule's `presenting`). Absent or false: nothing is said of it. */
  presenting?: boolean;
  /** The rule's occasion, whose name the presenting clause reads through `occasionOf`. */
  symposium?: { name?: string } | null;
};

/** The rule's own last sentences: the same for every course. */
const AFTER_THE_RULE =
  "If you don’t, we’ll record that you audited the course. Keep on top of your sessions and arrange a swap early if you can’t make yours. " +
  "The certificate is for work you’ve done yourself. If it’s clear you haven’t done the readings or written your own answers, we may ask you to do a piece again, or record that you audited the course.";

/**
 * THE ONE SENTENCE PEOPLE READ, or null for a course that gives no
 * certificate, which says nothing anywhere:
 *
 * "To earn the certificate, come to at least {n} of the {t} sessions, {m} of
 * them in person, and hand in {pieces}. If you don’t, …"
 *
 * With none in person, no "in person" part; with no piece, no "hand in"
 * part. {m} equal to {n}: ", all of them in person", or ", in person" where
 * that number is one ("come to the session, in person"; "come to at least 1
 * of the {t} sessions, in person"); {m} below {n}: ", {m} of them in person";
 * {n} equal to {t}: "come to all {t} sessions"; {t} of 1: "come to the
 * session". Two or more written answers that count in one week are numbered
 * ("the first written answer from week {w}"); a title is as written.
 *
 * Where presenting counts, its clause comes last, ", and present your work,
 * in person at {the occasion} if you can", and the pieces' clause loses its
 * "and" (", hand in {pieces}"). No date, time or place is in the words, so
 * setting or moving one changes neither the words nor their fingerprint;
 * switching presenting on or off, or renaming the occasion, changes both.
 */
export function certificateRuleSentence(facts: RuleWordsFacts): string | null {
  if (!facts.gives) return null;
  const { needed, taught, inPerson, pieces } = facts;
  const presents = facts.presenting === true;
  const come = taught === 1 ? "come to the session" : needed === taught ? `come to all ${taught} sessions` : `come to at least ${needed} of the ${taught} sessions`;
  const there = inPerson > 0 ? (inPerson === needed ? (needed === 1 ? ", in person" : ", all of them in person") : `, ${inPerson} of them in person`) : "";
  const handIn = pieces.length > 0 ? `, ${presents ? "" : "and "}hand in ${inWords(piecesInRuleWords(pieces))}` : "";
  const present = presents ? `, and present your work, in person at ${occasionOf(facts)} if you can` : "";
  return `To earn the certificate, ${come}${there}${handIn}${present}. ${AFTER_THE_RULE}`;
}

/**
 * THE RULE IN ONE LINE, FOR STAFF (Home, Sessions and Certificates: "The
 * rule: …"), or null for a course that gives no certificate:
 * "{n} of the {t} sessions, {m} of them in person, and {pieces} handed in."
 * Where presenting counts: "…, {pieces} handed in, and presented." One
 * taught session: "the 1 session"; one session needed, in person: ", in
 * person". The pieces are named as the sentence names them.
 */
export function ruleSummaryWords(facts: RuleWordsFacts): string | null {
  if (!facts.gives) return null;
  const presents = facts.presenting === true;
  const sessions = facts.taught === 1 ? "the 1 session" : `${facts.needed} of the ${facts.taught} sessions`;
  const there = facts.inPerson > 0 ? (facts.inPerson === 1 && facts.needed === 1 ? ", in person" : `, ${facts.inPerson} of them in person`) : "";
  const handedIn = facts.pieces.length > 0 ? `, ${presents ? "" : "and "}${inWords(piecesInRuleWords(facts.pieces))} handed in` : "";
  const presented = presents ? ", and presented" : "";
  return `${sessions}${there}${handedIn}${presented}.`;
}

/** THE RULE ON A CARD, FOR STAFF, or null for no certificate: "{n} of {t} sessions · {m} in person · {k} handed in · presented" ("1 of 1 session"). */
export function ruleCardWords(facts: RuleWordsFacts): string | null {
  if (!facts.gives) return null;
  const parts = [`${facts.needed} of ${facts.taught} ${facts.taught === 1 ? "session" : "sessions"}`];
  if (facts.inPerson > 0) parts.push(`${facts.inPerson} in person`);
  if (facts.pieces.length > 0) parts.push(`${facts.pieces.length} handed in`);
  if (facts.presenting === true) parts.push("presented");
  return parts.join(" · ");
}

// ---------------------------------------------------------------------------
// Where somebody stands, for staff
// ---------------------------------------------------------------------------

/** The states a standing can be in (`standingOf`): three during the course, two once it is over. */
export const STANDING_STATES = ["on-track", "at-the-limit", "past-the-rule", "meets", "short"] as const;
export type StandingState = (typeof STANDING_STATES)[number];

/** The word for each state; somebody short is said by what is short (`shortWords`). */
export const STANDING_WORDS: Record<Exclude<StandingState, "short">, string> = {
  "on-track": "On track",
  "at-the-limit": "At the limit",
  "past-the-rule": "Past the rule",
  meets: "Meets the rule",
};

/** What "At the limit" means, where a page explains it. */
export const AT_THE_LIMIT_MEANS = "At the limit means they need every session left, or every one left in person.";

/** What is short of the rule once the course is over, as `standingOf` works it out. */
export type ShortFacts = {
  /** The week they joined, when it was after the first session they were due at; null otherwise. */
  joinedWeek: number | null;
  /** Sessions short of the sessions needed, 0 for none. */
  sessionsShort: number;
  /** Sessions in person, and the sessions needed in person. */
  inPerson: number;
  inPersonNeeded: number;
  /** Every piece on the rule, in its order, and whether it counts: those that do not are named. */
  pieces: readonly (NamedPiece & { counts: boolean })[];
  /** Presenting counts and nobody has recorded that they presented. */
  notPresented?: boolean;
};

/** A part after the first starts lower case, as the parts are joined: "1 session short, no Map the harbour". */
function lowerFirst(words: string): string {
  return words.charAt(0).toLowerCase() + words.slice(1);
}

/**
 * EACH PIECE THAT DOES NOT COUNT, NAMED FOR STAFF, in the rule's order: a
 * task's title or a link box's label; a written answer as "written answer
 * from week {w}", numbered as the sentence numbers it where its week has two
 * or more that count ("second written answer from week {w}"); a piece whose
 * block has been taken out of its week (no name left) by its kind and week
 * ("task from week {w}", "link box from week {w}"); and "from week {w}" after
 * any name two of the missing pieces share.
 */
function missingNamesOf(pieces: ShortFacts["pieces"]): string[] {
  const places = answerPlacesOf(pieces);
  const named = pieces.map((piece, index) => ({ piece, place: places[index], name: piece.kind === "answer" ? "" : piece.name.trim() })).filter(({ piece }) => !piece.counts);
  const shared = new Map<string, number>();
  for (const { name } of named) if (name) shared.set(name, (shared.get(name) ?? 0) + 1);
  return named.map(({ piece, place, name }) => {
    const week = `from week ${piece.weekNumber}`;
    if (piece.kind === "answer") return `${place === null ? "" : `${placeWords(place)} `}written answer ${week}`;
    if (!name) return `${piece.kind === "task" ? "task" : "link box"} ${week}`;
    return (shared.get(name) ?? 0) > 1 ? `${name} ${week}` : name;
  });
}

/**
 * WHAT IS SHORT, IN WORDS, or null when nothing is: "1 session short" or
 * "{k} sessions short", "{m} in person, needs {p}", "No {piece}" for each
 * piece that does not count (named by `missingNamesOf`), and last "Not
 * presented" where presenting counts and it is not recorded; the parts
 * joined with ", ", every one after the first starting lower case. Somebody
 * who joined late and is short of anything reads "Joined in week {n}" alone:
 * what they came to and handed in stays on their standing, for the page that
 * shows it.
 */
export function shortWords(facts: ShortFacts): string | null {
  const parts: string[] = [];
  if (facts.sessionsShort > 0) parts.push(facts.sessionsShort === 1 ? "1 session short" : `${facts.sessionsShort} sessions short`);
  if (facts.inPersonNeeded > 0 && facts.inPerson < facts.inPersonNeeded) parts.push(`${facts.inPerson} in person, needs ${facts.inPersonNeeded}`);
  for (const name of missingNamesOf(facts.pieces)) parts.push(`No ${name}`);
  if (facts.notPresented === true) parts.push("Not presented");
  if (parts.length === 0) return null;
  if (facts.joinedWeek !== null) return `Joined in week ${facts.joinedWeek}`;
  return parts.map((part, index) => (index === 0 ? part : lowerFirst(part))).join(", ");
}
