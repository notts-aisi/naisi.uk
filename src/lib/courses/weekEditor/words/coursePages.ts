import type { PageMeasure } from "../coursePageDoc";
import type { PastePlan } from "../pasteDoc";
import { PASTE_SOURCE_WORDS, PASTE_WORDS } from "./paste";
import { LIMIT_WORDS, counted } from "./text";

/**
 * THE WORDS OF A COURSE'S OWN PAGES IN THE EDITOR (Start here, the Glossary),
 * staff only (admins and the intake's lead): the Weeks tab's Course pages
 * card, a course page's frame, its text editor's Heading choice, its Save and
 * its refusals. Nothing here is read by a participant: the page they read is
 * the member's own Start here, drawn in its own words.
 *
 * Pure: words and nothing else.
 */

export const COURSE_PAGES_WORDS = {
  /** The Weeks tab's card, and the crumb in a course page's top bar. */
  title: "Course pages",
  /** "These belong to Spring 2027." */
  belongTo: (term: string) => `These belong to ${term}.`,
  forParticipants: "For participants",
  forFacilitators: "For facilitators",
  startHere: "Start here",
  glossary: "Glossary",
  /** "Changed Thu 7 Jan by Robin Vale": when and by whom a page was last saved here. */
  changed: (day: string, name: string) => `Changed ${day} by ${name}`,
  /** Who saved a page, when the account is gone or holds no name: in a sentence, as the stale Save's refusal says it. */
  somebody: "somebody",
  /** A page stored before it was saved here (a load from Markdown): nothing says who or when. */
  written: "Written",
  /** A page with nothing stored yet. */
  notWritten: "Not written yet",
  edit: "Edit",
  /** The way in, told apart from its neighbours. */
  editLabel: (page: string) => `Edit ${page}`,
  /** The Glossary's row for the lead, until it is typed here too. */
  glossaryByAdmin: "An admin loads the Glossary for now.",
  /** An admin's older loaders, folded under the card. */
  loadFromMarkdown: "Load from Markdown",
} as const;

/** A course page's own frame and Save. */
export const COURSE_PAGE_WORDS = {
  /** The way back, to the intake's Weeks tab. */
  back: "Weeks",
  /** The one press that makes what is typed live. */
  save: "Save",
  /** Under the main button: what a Save does. */
  liveAtOnce: "Saved changes are live at once for everybody with a place.",
  /** See it as, with something typed and not saved. */
  saveFirst: "Save first: See it as shows what is saved.",
  /** The page's menu, to assistive technology. */
  menuLabel: (page: string) => `More for ${page}`,
  /** Where the member's page draws who reads each person's reflections. */
  reflectionsLine: "Here the page names who reads each person’s reflections, from the course’s people.",
  /** Start here's words, to assistive technology. */
  wordsLabel: "Start here’s words",
  /** What an empty Start here asks for. */
  wordsAsks: "What should people read first?",
  /** The credit line at the foot, to assistive technology. */
  creditLabel: "The credit line",
  /** What an empty credit line asks for. */
  creditAsks: "A line at the foot, if the course comes from somewhere else",
  /** The Save's refusal for anybody no longer an admin or the course's lead. */
  notAllowed: (page: string) => `Not saved: only an admin or the course’s lead can save ${page}. What you typed is still on this page: copy it before you close.`,
  /** "Nothing was saved: Robin changed Start here at 7:20pm on Thu 7 Jan, after you opened it. Open it again to see their change." */
  changedBy: (name: string, page: string, clock: string, day: string) =>
    `Nothing was saved: ${name === "Somebody" ? "somebody" : name} changed ${page} at ${clock} on ${day}, after you opened it. Open it again to see their change.`,
  /** The same, when the stored page does not say who changed it. */
  changed: (page: string) => `Nothing was saved: ${page} has changed since you opened it. Open it again to see the change.`,
} as const;

/** The text toolbar's Heading choice on a course page: levels 2, 3, and a paragraph. */
export const HEADING_WORDS = {
  /** The choice's own name, to assistive technology, and its menu's. */
  label: "Heading",
  heading: "Heading",
  smaller: "Smaller heading",
  plain: "Plain words",
} as const;

/** What the field says when it did not take a change on a course page: Start here's own limits, then a week's. */
export const PAGE_LIMIT_WORDS: Record<keyof PageMeasure, (n: number, max: number) => string> = {
  sections: (n, max) => `Not added: that would make ${counted(n)} sections; the most is ${counted(max)}.`,
  headingChars: (n, max) => `Not added: that would make a heading of ${counted(n)} characters; the most is ${counted(max)}.`,
  leadChars: (n, max) => `Not added: that would make the opening ${counted(n)} characters; the most is ${counted(max)}.`,
  sectionChars: (n, max) => `Not added: that would make a section of ${counted(n)} characters; the most is ${counted(max)}.`,
  totalChars: (n, max) => `Not added: that would make Start here ${counted(n)} characters; the most is ${counted(max)}.`,
  blocks: LIMIT_WORDS.blocks,
  listItems: LIMIT_WORDS.listItems,
  columns: LIMIT_WORDS.columns,
  rows: LIMIT_WORDS.rows,
  cellChars: LIMIT_WORDS.cellChars,
  runs: LIMIT_WORDS.runs,
  codeChars: LIMIT_WORDS.codeChars,
};

/** A paste's headings, kept as Headings: "1 heading", "3 headings". */
export function headingsKept(n: number): string {
  return `${n} ${n === 1 ? "heading" : "headings"}`;
}

/** What a paste into a heading's line left out: a heading's words are plain. */
export const MARKS_IN_HEADING = "bold, italic and links in a heading";

/**
 * What a paste with the cursor in a heading took off the words that joined
 * the heading's line (`plainHeadingStart`): whether anything, and the links
 * the line would have said were kept and the links it keeps.
 */
export type HeadingPaste = { plain: boolean; linksPlanned: number; linksKept: number };

/**
 * The line after a paste onto a course page, from the week editor's own plan
 * of it (`planPaste`, given room for every heading), or null when there is
 * nothing to say: the week's line, with its headings said as Headings rather
 * than as texts of their own. With the cursor in a heading (`inHeading`), the
 * line keeps no link the heading's plain words did not keep, and says what
 * they left out.
 */
export function coursePagePasteLine(plan: Pick<PastePlan, "source" | "kept" | "leftOut" | "texts" | "words">, inHeading: HeadingPaste | null = null): string | null {
  const plain = inHeading?.plain === true;
  if (plan.words === null && !plain) return null;
  // The week's line says the headings first, as texts of their own: here each is a Heading.
  let kept = plan.texts.length > 0 ? [headingsKept(plan.texts.length), ...plan.kept.slice(1)] : plan.kept;
  if (inHeading && inHeading.linksKept !== inHeading.linksPlanned) {
    const planned = PASTE_WORDS.links(inHeading.linksPlanned);
    kept = kept.flatMap((part) => (part !== planned ? [part] : inHeading.linksKept > 0 ? [PASTE_WORDS.links(inHeading.linksKept)] : []));
  }
  const leftOut = plain ? [...plan.leftOut, MARKS_IN_HEADING] : plan.leftOut;
  return [PASTE_WORDS.pastedFrom(PASTE_SOURCE_WORDS[plan.source]), kept.length > 0 ? PASTE_WORDS.kept(kept) : null, leftOut.length > 0 ? PASTE_WORDS.leftOut(leftOut) : null]
    .filter(Boolean)
    .join(" ");
}
