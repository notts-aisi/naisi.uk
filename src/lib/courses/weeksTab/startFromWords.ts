/**
 * THE WORDS OF "START FROM ANOTHER TERM" on an intake's Weeks tab, and of the
 * line its fill leaves in each week's history. Staff only (admins and the
 * intake's lead): nothing here is read by a member or an applicant.
 *
 * Pure: words and nothing else, no server import, so the dialog and the
 * route say the same thing in the same words.
 */
import { OUTLINE_WORDS } from "./outlineWords";

/** "3", "3 and 5", "4 to 7", "1, 3 to 5 and 9": week numbers, lowest first, a run of three or more as "a to b". */
export function weekListWords(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    if (j - i >= 2) parts.push(`${sorted[i]} to ${sorted[j]}`);
    else for (let k = i; k <= j; k += 1) parts.push(String(sorted[k]));
    i = j + 1;
  }
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** "1 week", "{n} weeks". */
const weeksCount = (n: number) => (n === 1 ? "1 week" : `${n} weeks`);

/** Whether a list of week numbers is one week, for "Week 3 is" or "Weeks 3 to 8 are". */
const one = (numbers: readonly number[]) => new Set(numbers).size === 1;

export const START_FROM_WORDS = {
  /** The head's button, and the dialog's title: the outline's own words for it. */
  title: OUTLINE_WORDS.startFromAnotherTerm,
  /**
   * Under the title: which term it fills, and how each week it fills arrives.
   * Of the weeks it fills only: a week replaced keeps its own ready mark, and
   * a ready one's row says it is open to participants (`REPLACE_WORDS.openNow`).
   */
  fills: (term: string) => `Fills the empty weeks of ${term}. Each week it fills arrives as a draft, to change as you like.`,
  /** The choice's legend. */
  startFrom: "Start from",
  /** Under a term of the course that starts before this one: its count of weeks that hold something. */
  earlierTerm: (weeks: number) => `An earlier term. ${weeksCount(weeks)}.`,
  /** Under any other term of the course (one starting later, or either with no start day): the count alone. */
  termWeeks: (weeks: number) => `${weeksCount(weeks)}.`,
  /** A saved set's name on its card, with the day it was saved, when that is stored. */
  savedLabel: (label: string, day: string) => `${label}, saved ${day}`,
  /** Under a saved set of the course. */
  savedSet: (name: string) => `A saved set, by ${name}.`,
  /** When the course has neither. */
  noSources: "This course has no other term with weeks in it, and no saved set.",
  /** The weeks it fills. */
  willFill: (numbers: readonly number[]) =>
    one(numbers) ? `Week ${weekListWords(numbers)} is empty and will be filled.` : `Weeks ${weekListWords(numbers)} are empty and will be filled.`,
  /** A week of the source written before blocks. */
  older: (n: number) => `Week ${n} is written the older way, so it isn’t copied here.`,
  /** A week of the source beyond this term's plan. */
  pastPlan: (n: number) => `Week ${n} is past this term’s weeks, so it isn’t copied.`,
  /** An empty week whose source week the Save would not store as it is. */
  wontFill: (n: number, why: string) => `Week ${n} won’t be filled: ${why}`,
  /** The two columns. */
  comesAcross: "What comes across",
  doesNot: "What doesn’t",
  /** Under What comes across: the weeks it fills. */
  forParticipants: (numbers: readonly number[]) => `For participants: ${one(numbers) ? "week" : "weeks"} ${weekListWords(numbers)}`,
  /** Under What comes across, where this term has neither, or one of the two, yet: they are read at once. */
  guide: (startHere: boolean, glossary: boolean) =>
    startHere && glossary
      ? "Start here and the Glossary, because this term has none yet. People with a place can read them as soon as they arrive."
      : startHere
        ? "Start here, because this term has none yet. People with a place can read it as soon as it arrives."
        : "The Glossary, because this term has none yet. People with a place can read it as soon as it arrives.",
  /** Under What doesn't. */
  datesAndOwners: "Dates, ready marks and owners",
  anybodysWork: "Anybody’s work",
  facilitators: "The facilitators’ side belongs to the course for now, so it isn’t copied.",
  /** Beside the buttons. */
  nobodyEmailed: "Nobody is emailed.",
  cancel: "Cancel",
  fill: (n: number) => `Fill ${weeksCount(n)}`,
  /** Afterwards, under the head's buttons. */
  filled: (n: number) => `Filled ${weeksCount(n)}.`,
  /** Afterwards, when a fill brought Start here, the Glossary or both: they come only with a week filled. */
  guideCame: (startHere: boolean, glossary: boolean) =>
    startHere && glossary ? "Start here and the Glossary came across." : startHere ? "Start here came across." : "The Glossary came across.",
  notFilled: (n: number, why: string) => `Week ${n} wasn’t filled: ${why}`,
  /** The other terms could not be read. */
  couldNotRead: "Couldn’t read the other terms: something went wrong. Try again.",
  /** The fill's answer never came back: the tab is read again, so it shows each week as it is now. */
  failed: "Something went wrong before the answer came back, so some weeks may not be filled. The tab shows each week as it is now.",
} as const;

/** Why a week with something in it stays as it is, as the read answers each staying week (`why`). */
export const STAY_REASON = {
  hasSomething: "It has something in it, so it stays as it is.",
  groupCopy: "A group reads its own copy of it, so it stays as it is.",
} as const;

/** What a route refuses a source with, in its own words. */
export const START_FROM_REFUSAL = {
  body: "Choose a term or a saved set to start from.",
  sameTerm: "That’s this term. Choose another to start from.",
  /** A term of this course that is being deleted. */
  termGone: "That term isn’t there any more.",
  /** A term or a saved set of another course, and one that is not there, alike: nothing is learnt of another course's ids. */
  otherCourse: "That isn’t a term or a saved set of this course, so its weeks can’t come here.",
  runGone: "This course is being deleted, so nothing can be copied into it.",
  /** A week that had nothing in it when the fill was read, and has something now. */
  notEmptyNow: "something was put in it meanwhile, so it stays as it is.",
} as const;

/** The line each filled week's history keeps of where it started. */
export const COPIED_LINE = {
  fromTerm: (term: string, n: number) => `Started from ${term}’s week ${n}.`,
  fromSaved: (label: string, n: number) => `Started from the saved set ${label}, week ${n}.`,
} as const;

// ---------------------------------------------------------------------------
// Keep or replace: a week with something in it, and Start here or the Glossary with words
// ---------------------------------------------------------------------------

/** One of the two course pages, by the field the run keeps it in. */
export type CoursePage = "startHere" | "glossary";

/** A count at the start of a sentence: "One" to "Ten" in words, digits beyond. */
const COUNT_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const countWord = (n: number) => COUNT_WORDS[n] ?? String(n);

/** "a, b and c". */
function listWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** A course page as a sentence names it at its start, and inside one. */
const PAGE_NAME: Record<CoursePage, string> = { startHere: "Start here", glossary: "The Glossary" };
/** A course page as its row names it. */
const PAGE_ROW: Record<CoursePage, string> = { startHere: "Start here", glossary: "Glossary" };

/** One block the question lists: its line, in the editor's Save's own words, and how many people. */
export type ReplaceLine = { line: string; people: number; whole: boolean };

export const REPLACE_WORDS = {
  /** After the weeks it fills: how many weeks the source has a week for that have something in them. */
  haveSomething: (n: number) => (n === 1 ? "One week has something in it:" : `${countWord(n)} weeks have something in them:`),
  /** A week's row: its number and this term's own title. */
  row: (n: number, title: string) => `Week ${n}: ${title.trim() || OUTLINE_WORDS.noTitleYet}`,
  /** The two choices on each row; Keep mine is chosen to start. */
  keepMine: "Keep mine",
  replace: "Replace",
  /** Under the weeks' rows: of weeks only. */
  inHistory: "What you replace stays in its History.",
  /** Under the weeks' rows after `inHistory`, whatever the course pages; before the course pages' rows when no week has a row. */
  pagesAskToo: "A course page that already has words asks the same: keep, or replace.",
  /** A course page's row. */
  pageRow: (page: CoursePage) => PAGE_ROW[page],
  /** Under a course page marked Replace: neither keeps an earlier version yet. */
  pageForGood: (page: CoursePage) => `${PAGE_NAME[page]} keeps no earlier versions yet: replacing it takes out its words for good.`,
  /** On a week's row, said before it is offered: a group's own copy, which a replace on the course does not touch. */
  groupCopy: (groups: string, count: number, n: number) =>
    count === 1 ? `${groups} reads its own copy of week ${n}, which this doesn’t change.` : `${groups} read their own copies of week ${n}, which this doesn’t change.`,
  /** Under a week marked Replace that participants can open now. */
  openNow: (n: number) => `Week ${n} is open to participants, so they read the new version as soon as it is replaced.`,
  /**
   * THE ONE QUESTION, under a week marked Replace whose replacing would stop
   * showing anything somebody has done there: each block in the editor's
   * Save's own line ("the reflection “{its words}” ({n} people)"), never who.
   * Whole blocks taken out are things answered; something inside a block that
   * stays, or a change of how it is answered, is said as what stops showing.
   */
  question: (n: number, lines: readonly ReplaceLine[]) => {
    const people = lines.reduce((sum, line) => sum + line.people, 0);
    const who = people === 1 ? "somebody has" : "people have";
    const list = listWords(lines.map((line) => line.line));
    if (lines.every((line) => line.whole)) {
      return `Replacing it takes out ${lines.length === 1 ? "1 thing" : `${lines.length} things`} ${who} answered: ${list}. Their work is kept, and comes back if you restore week ${n} from its History.`;
    }
    return `Replacing it stops showing what ${who} done or been given in ${lines.length === 1 ? "one block" : `${lines.length} blocks`}: ${list}. It is all kept, and comes back if you restore week ${n} from its History.`;
  },
  /** Under a week marked Replace that the read says would be refused. */
  cantReplace: (n: number, why: string) => `Week ${n} can’t be replaced: ${why}`,
  /** The press: the weeks it fills and the weeks it replaces; the course pages alone when it does nothing else. */
  press: (fills: number, replaces: number, pages: readonly CoursePage[]) => {
    const weeks = (n: number) => (n === 1 ? "1 week" : `${n} weeks`);
    if (fills > 0 && replaces > 0) return `Fill ${weeks(fills)} and replace ${replaces}`;
    if (replaces > 0) return `Replace ${weeks(replaces)}`;
    if (fills === 0 && pages.length > 0) {
      return pages.length > 1 ? "Replace Start here and the Glossary" : pages[0] === "startHere" ? "Replace Start here" : "Replace the Glossary";
    }
    return START_FROM_WORDS.fill(fills);
  },
  /** Under What comes across: the course pages marked Replace. */
  pagesComeAcross: (pages: readonly CoursePage[]) =>
    pages.length > 1 ? "Start here and the Glossary, in place of this term’s" : `${PAGE_NAME[pages[0] ?? "startHere"]}, in place of this term’s`,
  /** Afterwards. */
  replaced: (n: number) => (n === 1 ? "Replaced 1 week." : `Replaced ${n} weeks.`),
  pagesReplaced: (pages: readonly CoursePage[]) =>
    pages.length > 1 ? "Start here and the Glossary were replaced." : `${PAGE_NAME[pages[0] ?? "startHere"]} was replaced.`,
  notReplaced: (n: number, why: string) => `Week ${n} wasn’t replaced: ${why}`,
  pageNotReplaced: (page: CoursePage, why: string) => `${PAGE_NAME[page]} wasn’t replaced: ${why}`,
} as const;

/** What the press refuses a replace with, for one week or one course page, after "wasn’t replaced: ". */
export const REPLACE_REFUSAL = {
  /** A body whose weeks or course pages to replace are not a list the dialog sends. */
  body: "Say which weeks and course pages to replace, each with the mark it was read with.",
  /** The week or page is not what the dialog read: somebody changed it since. */
  changedNow: "it was changed meanwhile, so it stays as it is.",
  /** What replacing it would take out is not the list the yes was given to: the list as it is now. */
  countChanged: (lines: readonly string[]) => `what it would take out changed since you were asked, so it stays as it is. Now it would take out ${listWords(lines)}.`,
  /** The replacement is what the week holds already. */
  same: "it already holds that week as it is, so nothing changed.",
  /** The source has no week for it now (or none written as blocks). */
  noSourceWeek: "the term or saved set chosen has no week for it, so it stays as it is.",
  /** A course page this press may not replace: one with no words, one the source has none of, or one only an admin replaces. */
  pageNotOffered: "it isn’t one this can replace, so it stays as it is.",
} as const;

/** The line each replaced week's history keeps of where its new version came from. */
export const REPLACED_LINE = {
  fromTerm: (term: string, n: number) => `Replaced with ${term}’s week ${n}.`,
  fromSaved: (label: string, n: number) => `Replaced with the saved set ${label}, week ${n}.`,
} as const;
