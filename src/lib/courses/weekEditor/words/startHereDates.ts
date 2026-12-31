import type { StartHereSlot } from "../../guide/slots";

/**
 * THE WORDS OF A DATE FROM THE COURSE IN START HERE'S EDITOR, staff only
 * (admins and the intake's lead): the toolbar's press, each date's name in
 * its menu, and a date's chip in the words. What a participant reads in its
 * place is the member's Start here's own (`src/lib/courses/guide/slots.ts`).
 *
 * Pure: words and nothing else.
 */

/** Each date by name, in the menu and on its chip. */
const NAMES = {
  "first day": "First day",
  "last day": "Last day",
  "week starts": "Day a week starts",
  "week ends": "Day a week ends",
  "due time": "Time work is due the day before",
} as const satisfies Record<StartHereSlot, string>;

export const DATE_WORDS = {
  /** The toolbar's press, and its menu's name. */
  menu: "Date from the course",
  /** Each date by name, in the menu and on its chip. */
  names: NAMES,
  /** "First day: Wed 7 May": a date as a participant reads it now, on its chip and in the menu. */
  chip: (name: string, value: string) => `${name}: ${value}`,
} as const;
