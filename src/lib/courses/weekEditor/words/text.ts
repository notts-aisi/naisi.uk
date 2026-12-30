/**
 * THE WORDS OF TYPING ON THE WEEK EDITOR'S PAGE, staff only (admins and the
 * course's lead): the text toolbar's names, the link's little box, a limit
 * that is near, what an empty field asks for, and a Text's panel. Nothing
 * here is read by a member.
 *
 * Pure: words and nothing else, so the page in the browser and every test
 * read the same ones.
 */

/** "7,250": a whole number with a comma between each three figures, as the site writes one. */
export function counted(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export const TOOLBAR_WORDS = {
  /** The toolbar's own name, to assistive technology. */
  toolbar: "Text",
  /** Each press's name, to assistive technology (each is drawn as a picture). */
  bold: "Bold",
  italic: "Italic",
  link: "Link",
  bulletList: "Bulleted list",
  numberedList: "Numbered list",
  table: "Table",
} as const;

export const LINK_WORDS = {
  /** Over the address. */
  label: "Link",
  /** Under it, for an https address. */
  opensNewTab: "Opens in a new tab",
  takeOff: "Take the link off",
  change: "Change the link",
  /** For words that have no link yet. */
  add: "Add the link",
  /** An address the reader of weeks would not keep as a link, by why (`whyNotALink`). */
  notALink: "A link starts https:// or mailto:.",
  tooLong: "A link holds at most 500 characters.",
  cannotLink: "That address cannot be a link.",
} as const;

/** Inside a table, the table press opens these. */
export const TABLE_WORDS = {
  menu: "Table",
  addRow: "Add a row",
  addColumn: "Add a column",
  removeRow: "Remove this row",
  removeColumn: "Remove this column",
  removeTable: "Remove the table",
} as const;

export const FIELD_WORDS = {
  /** "7,250 of 8,000 characters": a limit that is near, said before it is reached. */
  nearLimit: (used: number, max: number) => `${counted(used)} of ${counted(max)} characters`,
} as const;

/**
 * WHAT A FIELD SAYS WHEN IT DID NOT TAKE A CHANGE, at that moment: a paste,
 * a press or a key that would have taken its words past a limit. Nothing of
 * what was there changes. Each says what the change would have made, in the
 * reader of weeks' own words for a limit ("…; the most is 40.").
 */
export const LIMIT_WORDS = {
  chars: (n: number, max: number) => `Not added: that would make ${counted(n)} characters; the most is ${counted(max)}.`,
  blocks: (n: number, max: number) => `Not added: that would make ${counted(n)} paragraphs, lists, tables and code blocks; the most is ${counted(max)}.`,
  listItems: (n: number, max: number) => `Not added: that would make ${counted(n)} items in a list; the most is ${counted(max)}.`,
  columns: (n: number, max: number) => `Not added: that would make ${counted(n)} columns in a table; the most is ${counted(max)}.`,
  rows: (n: number, max: number) => `Not added: that would make ${counted(n)} rows in a table under its headings; the most is ${counted(max)}.`,
  cellChars: (n: number, max: number) => `Not added: that would make ${counted(n)} characters in one cell of a table; the most is ${counted(max)}.`,
  runs: (n: number, max: number) => `Not added: that would make ${counted(n)} changes of style in one line; the most is ${counted(max)}.`,
  codeChars: (n: number, max: number) => `Not added: that would make ${counted(n)} characters in one block of code; the most is ${counted(max)}.`,
} as const;

export const TEXT_WORDS = {
  /** What an empty Text asks for. */
  askWords: "What should people read here?",
  /** What an empty Why this week asks for. */
  askWhy: "Why does this week matter?",
  /** What a Text's heading asks for, when it is a heading and words. */
  askHeading: "A heading for these words",
  /** What a Text's small heading in a section asks for: it may have none. */
  askSmallHeading: "A small heading, if it needs one",
  /** The heading's name, to assistive technology. */
  headingLabel: "The text’s heading",
  /** Its words' name, to assistive technology, when it has no heading. */
  wordsLabel: "The text’s words",
  /** The heading Why this week and Before the session carry, when the week stored none. */
  whyHeading: "Why this week",
  beforeHeading: "Before the session",

  /** The panel. */
  whatItIs: "What it is",
  why: "Why this week",
  before: "Before the session",
  headingAndWords: "A heading and words",
  oneWhy: "A week has one Why this week, and it is the only text that is public.",
  /**
   * What Save does with Before the session's time, exactly: nothing is added
   * by itself (`settleWeekBlocks`, step 4), and minutes are set on each block.
   */
  beforeTime:
    "Before the session’s time is never typed, and nothing fills it in by itself. Save writes it from the minutes set on the blocks due before the session, once every one of them has its minutes and one of those minutes has changed. Choose a block to see where its minutes are set.",
  /** Why this week, off on a second Text. */
  whyTaken: "This week already has a Why this week.",
  /** A Text inside a section, which is always words. */
  inSection: "A text in a section is words, with a small heading if it needs one.",
} as const;
