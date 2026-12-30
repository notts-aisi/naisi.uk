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
  /** Under the title: which term it fills, and how each week arrives. */
  fills: (term: string) => `Fills the empty weeks of ${term}. Each week arrives as a draft, to change as you like.`,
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
  /** The weeks that have something in them. */
  stays: (numbers: readonly number[]) =>
    one(numbers)
      ? `Week ${weekListWords(numbers)} has something in it and stays as it is.`
      : `Weeks ${weekListWords(numbers)} have something in them and stay as they are.`,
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
