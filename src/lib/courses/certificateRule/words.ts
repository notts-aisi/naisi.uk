import { inWords } from "../finishing/words";
import type { CountingPiece } from "../weekBlocks/reader";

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
 * Pure: no reads, nothing server-only.
 */

/** What names a piece in the words: its kind, its week and its title. */
export type NamedPiece = Pick<CountingPiece, "kind" | "weekNumber" | "name">;

/** A written answer has no title of its own: this is what the words call it. */
export const WRITTEN_ANSWER_NAME = "the written answer";

/** A piece's name: a task's title or a link box's label as the editor holds it; a written answer as "the written answer". */
export function pieceNameWords(piece: Pick<NamedPiece, "kind" | "name">): string {
  return piece.kind === "answer" ? WRITTEN_ANSWER_NAME : piece.name.trim();
}

/** "Map the harbour from week 3", "the written answer from week 2". */
export function pieceInRuleWords(piece: NamedPiece): string {
  return `${pieceNameWords(piece)} from week ${piece.weekNumber}`;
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
 * part. {m} equal to {n}: ", all of them in person"; {n} equal to {t}: "come
 * to all {t} sessions"; {t} of 1: "come to the session".
 */
export function certificateRuleSentence(facts: RuleWordsFacts): string | null {
  if (!facts.gives) return null;
  const { needed, taught, inPerson, pieces } = facts;
  const come = taught === 1 ? "come to the session" : needed === taught ? `come to all ${taught} sessions` : `come to at least ${needed} of the ${taught} sessions`;
  const there = inPerson > 0 ? (inPerson === needed ? ", all of them in person" : `, ${inPerson} of them in person`) : "";
  const handIn = pieces.length > 0 ? `, and hand in ${inWords(pieces.map(pieceInRuleWords))}` : "";
  return `To earn the certificate, ${come}${there}${handIn}. ${AFTER_THE_RULE}`;
}

/**
 * THE RULE IN ONE LINE, FOR STAFF (Home, Sessions and Certificates: "The
 * rule: …"), or null for a course that gives no certificate:
 * "{n} of the {t} sessions, {m} of them in person, and {pieces} handed in."
 */
export function ruleSummaryWords(facts: RuleWordsFacts): string | null {
  if (!facts.gives) return null;
  const there = facts.inPerson > 0 ? `, ${facts.inPerson} of them in person` : "";
  const handedIn = facts.pieces.length > 0 ? `, and ${inWords(facts.pieces.map(pieceInRuleWords))} handed in` : "";
  return `${facts.needed} of the ${facts.taught} sessions${there}${handedIn}.`;
}

/** THE RULE ON A CARD, FOR STAFF, or null for no certificate: "{n} of {t} sessions · {m} in person · {k} handed in". */
export function ruleCardWords(facts: RuleWordsFacts): string | null {
  if (!facts.gives) return null;
  const parts = [`${facts.needed} of ${facts.taught} sessions`];
  if (facts.inPerson > 0) parts.push(`${facts.inPerson} in person`);
  if (facts.pieces.length > 0) parts.push(`${facts.pieces.length} handed in`);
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
  /** The pieces that do not count, in page order. */
  missing: readonly Pick<NamedPiece, "kind" | "name">[];
};

/** A part after the first starts lower case, as the parts are joined: "1 session short, no Map the harbour". */
function lowerFirst(words: string): string {
  return words.charAt(0).toLowerCase() + words.slice(1);
}

/**
 * WHAT IS SHORT, IN WORDS, or null when nothing is: "Joined in week {n}"
 * first for somebody who joined late, then "1 session short" or "{k} sessions
 * short", "{m} in person, needs {p}", and "No {piece}" for each piece that
 * does not count; the parts joined with ", ", every one after the first
 * starting lower case.
 */
export function shortWords(facts: ShortFacts): string | null {
  const parts: string[] = [];
  if (facts.sessionsShort > 0) parts.push(facts.sessionsShort === 1 ? "1 session short" : `${facts.sessionsShort} sessions short`);
  if (facts.inPersonNeeded > 0 && facts.inPerson < facts.inPersonNeeded) parts.push(`${facts.inPerson} in person, needs ${facts.inPersonNeeded}`);
  for (const piece of facts.missing) parts.push(`No ${pieceNameWords(piece)}`);
  if (parts.length === 0) return null;
  if (facts.joinedWeek !== null) parts.unshift(`Joined in week ${facts.joinedWeek}`);
  return parts.map((part, index) => (index === 0 ? part : lowerFirst(part))).join(", ");
}
