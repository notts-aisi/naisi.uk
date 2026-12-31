import { formatSiteDate } from "@/lib/datetime/siteTime";
import { clockWords, dayWords } from "../sessionChange/words";
import { addDaysToKey, isValidDateKey, weekOpensOn, type WeekPlanEntry } from "../weekPlan";
import type { Prose, ProseParagraph, Run } from "../weekBlocks/prose";
import type { StartHereDoc } from "./model";

/**
 * A DATE IN START HERE, NAMED AND NEVER TYPED: a few names in braces in
 * Start here's words ("The course starts on {first day}."), stored as the
 * words they are, and filled as the page draws, from the course's own dates.
 *
 * HELD AS WORDS. A slot is its name in braces inside an ordinary run of text
 * (`{first day}`), so nothing in the text model, the week's model or any
 * reader of words changes, and a reader that has not learnt slots shows the
 * name in braces, never a wrong date. Copy as Markdown writes it as it is
 * stored, so a copy to another term carries the slot and never this term's
 * date (`runGuideFields` copies the words as stored, slots and all).
 *
 * THE SET (`START_HERE_SLOTS`), and no other:
 *  - `{first day}`: the first day of the course's first taught week;
 *  - `{last day}`: the last day of its last taught week;
 *  - `{week starts}`, `{week ends}`: the weekdays a week runs between, in
 *    full ("Monday", "Sunday");
 *  - `{due time}`: the course's time for work due the day before a session,
 *    in the house's words ("noon", "4:30pm", "the end of the day").
 * A name is matched with its letters' case and its spaces aside; anything in
 * braces that reads as a name (letters and single spaces) and is not one of
 * these is refused by Start here's check (`unknownSlots`), with the names it
 * knows. Braces round anything else ("{A, B}", "{2}") are words.
 *
 * FILLED AS THE PAGE DRAWS (`fillStartHere`), by both pages that draw Start
 * here and nothing else: each slot in the opening, a heading, a section's
 * words (paragraphs, lists, a table's cells) or the credit line becomes the
 * course's date in the house's London date words (`dayWords`, "Wed 7 May"),
 * or, when the course has none yet (no start date, no taught week, no course
 * to read the time from), plain words (`SLOT_PLAIN_WORDS`). A block of code is
 * shown exactly as written. Never stored filled.
 *
 * Pure: the facts are handed in (`startHereFacts`, from the run the page
 * already holds and the course's day-before time).
 */

/** Every name Start here knows, in the order the editor offers them. */
export const START_HERE_SLOTS = ["first day", "last day", "week starts", "week ends", "due time"] as const;
export type StartHereSlot = (typeof START_HERE_SLOTS)[number];

/** What each slot reads as when the course has no date for it yet: plain words, never a date. */
export const SLOT_PLAIN_WORDS: Record<StartHereSlot, string> = {
  "first day": "your first week",
  "last day": "your last week",
  "week starts": "the first day of each week",
  "week ends": "the last day of each week",
  "due time": "the time your week’s page gives",
};

/** What Start here's check says of a name in braces it does not know. */
export function unknownSlotWords(typed: string): string {
  const names = START_HERE_SLOTS.map(slotText);
  return `${typed} isn’t a date this page knows. Use ${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}.`;
}

/** A name in braces that reads as a name: letters, and single spaces between words. */
const BRACED = /\{([A-Za-z]+(?: [A-Za-z]+){0,5})\}/g;

/** A slot as it is written in the words: `{first day}`. */
export function slotText(slot: StartHereSlot): string {
  return `{${slot}}`;
}

/** The slot a name in braces names, its letters' case and spaces aside, or null for none. */
export function slotNamed(inner: string): StartHereSlot | null {
  const name = inner.replace(/\s+/g, " ").trim().toLowerCase();
  return (START_HERE_SLOTS as readonly string[]).includes(name) ? (name as StartHereSlot) : null;
}

/** A piece of some words: words, or a slot as it was written. */
export type SlotPiece = { text: string } | { slot: StartHereSlot; written: string };

/** Some words cut at each slot: the words between, and each slot as written. A name it does not know stays words. */
export function slotPieces(text: string): SlotPiece[] {
  const out: SlotPiece[] = [];
  let from = 0;
  for (const found of text.matchAll(BRACED)) {
    const slot = slotNamed(found[1]);
    if (!slot) continue;
    const at = found.index ?? 0;
    if (at > from) out.push({ text: text.slice(from, at) });
    out.push({ slot, written: found[0] });
    from = at + found[0].length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

/** Every name in braces in some words that reads as a name and is no slot, as written ("{first week}"). */
export function unknownSlots(text: string): string[] {
  return [...text.matchAll(BRACED)].filter((found) => slotNamed(found[1]) === null).map((found) => found[0]);
}

// ---------------------------------------------------------------------------
// The facts: the course's own dates, read from the run and the course
// ---------------------------------------------------------------------------

/** What each slot reads as now: the course's date in words, or null when it has none yet (the slot's plain words). */
export type StartHereFacts = Record<StartHereSlot, string | null>;

/** The run as the facts need it: its start date and its plan. */
export type SlotRun = { startDate: string; weekPlan: readonly WeekPlanEntry[] };

/** "Monday": a date's weekday in full, in London. */
function weekdayWords(dateKey: string): string {
  return formatSiteDate(new Date(`${dateKey}T12:00:00Z`), { weekday: "long" });
}

/** "noon", "4:30pm", "the end of the day": the course's time for work due the day before, as Start here says it. */
function dueTimeWords(dayBeforeTime: string | null): string {
  if (!dayBeforeTime) return "the end of the day";
  return dayBeforeTime === "12:00" ? "noon" : clockWords(dayBeforeTime) || "the end of the day";
}

/**
 * Each slot's words for a course, from its run (the start date and the plan,
 * breaks counted as the week maths counts them: `weekOpensOn`) and its
 * course's day-before time (`course`: null when there is no course to read it
 * from). A run with no start date yet has no dates; a plan with no taught
 * week has no first or last day.
 */
export function startHereFacts(run: SlotRun, course: { dayBeforeTime: string | null } | null): StartHereFacts {
  const dated = isValidDateKey(run.startDate);
  const weeks = run.weekPlan.flatMap((entry) => (entry.kind === "week" ? [entry.weekNumber] : []));
  const opens = (weekNumber: number | undefined) => (dated && weekNumber !== undefined ? weekOpensOn(run, weekNumber) : null);
  const first = opens(weeks[0]);
  const lastOpens = opens(weeks[weeks.length - 1]);
  return {
    "first day": first ? dayWords(first) : null,
    "last day": lastOpens ? dayWords(addDaysToKey(lastOpens, 6)) : null,
    "week starts": dated ? weekdayWords(run.startDate) : null,
    "week ends": dated ? weekdayWords(addDaysToKey(run.startDate, 6)) : null,
    "due time": course ? dueTimeWords(course.dayBeforeTime) : null,
  };
}

/** What one slot reads as now. */
export function slotWords(slot: StartHereSlot, facts: StartHereFacts): string {
  return facts[slot] ?? SLOT_PLAIN_WORDS[slot];
}

// ---------------------------------------------------------------------------
// Filled as the page draws
// ---------------------------------------------------------------------------

/** Some words with each slot filled. */
function filledText(text: string, facts: StartHereFacts): string {
  return slotPieces(text)
    .map((piece) => ("slot" in piece ? slotWords(piece.slot, facts) : piece.text))
    .join("");
}

function fillRuns(runs: readonly Run[], facts: StartHereFacts): Run[] {
  return runs.map((run) => ({ ...run, text: filledText(run.text, facts) }));
}

function fillParagraph(paragraph: ProseParagraph, facts: StartHereFacts): ProseParagraph {
  if (paragraph.type === "p") return { type: "p", runs: fillRuns(paragraph.runs, facts) };
  if (paragraph.type === "ul" || paragraph.type === "ol") return { type: paragraph.type, items: paragraph.items.map((item) => ({ runs: fillRuns(item.runs, facts) })) };
  if (paragraph.type === "table") {
    return {
      type: "table",
      header: paragraph.header.map((cell) => ({ runs: fillRuns(cell.runs, facts) })),
      rows: paragraph.rows.map((row) => ({ cells: row.cells.map((cell) => ({ runs: fillRuns(cell.runs, facts) })) })),
    };
  }
  // A block of code is shown exactly as written.
  return paragraph;
}

function fillProse(prose: Prose, facts: StartHereFacts): Prose {
  return prose.map((paragraph) => fillParagraph(paragraph, facts));
}

/**
 * THE ONE FILLER: Start here as a page draws it, each slot in its words
 * filled from the course's facts. The stored document is not changed, and
 * nothing filled is ever stored.
 */
export function fillStartHere(doc: StartHereDoc, facts: StartHereFacts): StartHereDoc {
  return {
    title: doc.title,
    lead: fillProse(doc.lead, facts),
    sections: doc.sections.map((section) => ({ heading: filledText(section.heading, facts), level: section.level, body: fillProse(section.body, facts) })),
    credit: fillRuns(doc.credit, facts),
  };
}

/**
 * Every piece of words Start here holds that a slot can be in: each heading,
 * and each run of text of the opening, the sections and the credit line
 * (never code). A slot is inside one run: its words carry one set of marks.
 */
export function startHereTexts(doc: StartHereDoc): string[] {
  const runs = (prose: Prose): string[] =>
    prose.flatMap((paragraph) => {
      if (paragraph.type === "p") return paragraph.runs.map((run) => run.text);
      if (paragraph.type === "ul" || paragraph.type === "ol") return paragraph.items.flatMap((item) => item.runs.map((run) => run.text));
      if (paragraph.type === "table") return [...paragraph.header, ...paragraph.rows.flatMap((row) => row.cells)].flatMap((cell) => cell.runs.map((run) => run.text));
      return [];
    });
  return [...runs(doc.lead), ...doc.sections.flatMap((section) => [section.heading, ...runs(section.body)]), ...doc.credit.map((run) => run.text)];
}

/** Whether Start here names a slot anywhere it is filled. */
export function startHereNames(doc: StartHereDoc, slot: StartHereSlot): boolean {
  return startHereTexts(doc).some((text) => slotPieces(text).some((piece) => "slot" in piece && piece.slot === slot));
}
