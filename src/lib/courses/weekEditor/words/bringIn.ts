/**
 * THE WORDS OF BRINGING A DOCUMENT IN, staff only (admins and the course's
 * lead), in the week editor: the dialog over the editor, its things to check,
 * what keeps "Add these to week N" off, and the notice after it with Undo.
 * Nothing here is read by a member.
 *
 * Pure: words and nothing else.
 */

import { counted } from "./text";

/** One and several: "1 block", "2 blocks". */
function some(n: number, one: string, several: string): string {
  return `${n} ${n === 1 ? one : several}`;
}

export const BRING_IN_WORDS = {
  /** The week's menu item, and the dialog's title. */
  menuItem: "Bring in a document",
  title: "Bring in a document",
  /** Over the title: which week it goes into. */
  eyebrow: (week: number) => `Week ${week}`,
  /** Under the title: nothing is stored by bringing a document in. */
  line: (week: number) =>
    `Nothing is added until you press Add these to week ${week}, and nothing is saved until you press Save. Nothing is replaced, and nobody is emailed.`,
  /** In the dialog's own bar while it is open. */
  nothingSaved: "Nothing saved yet",
  whatYouPasted: "What you pasted",
  pasteSomethingElse: "Paste something else",
  whatItMade: "What it made",
  goesInto: (n: number) => `Goes into ${some(n, "place", "places")}`,
  toCheck: "To check",
  things: (n: number) => some(n, "thing", "things"),
  goToIt: "Go to it",
  cancel: "Cancel",
  add: (week: number) => `Add these to week ${week}`,
  /** The box a document is pasted into, before anything is pasted. */
  pasteLabel: "Paste the week here",
  pasteHint: "Copy the whole week from a Google Doc, Word or a web page, and paste it here.",
  /** While what was pasted is being read. */
  reading: "Reading what you pasted",
  /** The dialog's label for a screen reader. */
  dialogLabel: (week: number) => `Bring in a document for week ${week}`,

  /** The notice after Add, and its press. */
  added: (blocks: number, week: number, checks: number) =>
    `Added ${some(blocks, "block", "blocks")} to week ${week}.${checks > 0 ? ` ${some(checks, "thing", "things")} to check.` : ""}`,
  undo: "Undo",
  /** The notice's close: its words on the press, and its name, which says what closing leaves. */
  close: "Close",
  closeNotice: "Close. The blocks stay in the week.",
  /** In the notice, on a line of its own, when Add set the week's title (the week had none). */
  titleSet: (title: string) => `The week’s title is now “${title}”, from the document.`,

  /** What reading the document found about its title, a thing to check. */
  severalTopHeadings: "The document has more than one top heading, so none was taken as the week’s title.",
  /** A titled document's other top heading, with no deeper heading under it, read as a section beside the others. */
  topHeadingAsSection: (heading: string) => `“${heading}” was a top heading in the document. It was read as a section.`,

  /** What fitting the week changed or left out, each a thing to check. */
  titleLeftOut: (title: string) => `The document’s title, ${title}, was left out: the week keeps its own.`,
  titleTooLong: (n: number, max: number) => `The title is ${counted(n)} characters; the most is ${counted(max)}.`,
  thisWeekLeftOut: "This week’s table was left out: the week writes its own from its sections.",
  secondWhy: "A second Why this week was added as a text with a heading.",
  secondOutcomes: "A second After this week you can was left out.",

  /** What keeps Add off. */
  cannotYet: (sentence: string) => `It can’t be added yet: ${sentence}`,
  wouldPass: (limit: string, words: string) => `Adding these would pass ${limit}: ${words}.`,
  limitBlocks: "the most blocks a week holds",
  blocksWords: (n: number, max: number) => `the week would have ${counted(n)} blocks, and the most is ${counted(max)}`,
  limitChars: "the most a week holds",
  charsWords: (n: number, max: number) => `it would be ${counted(n)} characters stored, and the most is ${counted(max)}`,

  /** A paste too long to read at all: said before it is sent, and by the route. */
  tooLong: (n: number, max: number) => `That paste is ${counted(n)} characters with its formatting; the most is ${counted(max)}. Bring the week in a part at a time.`,
  textTooLong: (n: number, max: number) => `That paste is ${counted(n)} characters; the most is ${counted(max)}. Bring the week in a part at a time.`,
  /** What was sent, in all, is past what is read at once: said without a count, since the count would not be the paste's. */
  sentTooLong: "That paste is longer than the most that is read at once. Bring the week in a part at a time.",
  emptyPaste: "Nothing was pasted: copy the week from its document, then paste it here.",
  notSent: "What you pasted wasn’t read: the site couldn’t be reached. Paste it again.",

  /** Why a document could not be read at all, each after `cannotYet`. */
  tooDeep: "it is built too deep to read.",
  madeTooLong: (max: number) => `written as a week it would be more than ${counted(max)} characters, the most a paste reads.`,
  underOneHeading: (max: number) => `it has more than ${counted(max)} characters under one heading, the most a text holds.`,
  inAll: (max: number) => `it has more than ${counted(max)} characters in all, the most a week holds.`,
  tableColumns: (n: number, max: number) => `a table in it has ${counted(n)} columns; the most is ${counted(max)}.`,
  tableRows: (n: number, max: number) => `a table in it has ${counted(n)} rows; the most is ${counted(max)}.`,
};
