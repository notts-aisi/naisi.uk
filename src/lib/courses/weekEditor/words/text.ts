/**
 * THE WORDS OF TYPING ON THE WEEK EDITOR'S PAGE, staff only (admins and the
 * course's lead): the text toolbar's names, the link's little box, a limit
 * that is near, what an empty field asks for, and a Text's panel. Nothing
 * here is read by a member.
 *
 * Pure: words and nothing else, so the page in the browser and every test
 * read the same ones.
 */

/** "1,950": a whole number with a comma between each three figures, as the site writes one. */
function counted(n: number): string {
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
  /** An address the reader of weeks would not keep as a link. */
  notALink: "A link starts https:// or mailto:.",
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
  /** "1,950 of 2,000 characters": a limit that is near, said before it is reached. */
  nearLimit: (used: number, max: number) => `${counted(used)} of ${counted(max)} characters`,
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
  wordsLabel: "Text",
  /** The heading Why this week and Before the session carry, when the week stored none. */
  whyHeading: "Why this week",
  beforeHeading: "Before the session",

  /** The panel. */
  whatItIs: "What it is",
  why: "Why this week",
  before: "Before the session",
  headingAndWords: "A heading and words",
  oneWhy: "A week has one Why this week, and it is the only text that is public.",
  beforeAddsUp: "Before the session also shows the week’s minutes, added up from its blocks.",
  /** Why this week, off on a second Text. */
  whyTaken: "This week already has a Why this week.",
  /** A Text inside a section, which is always words. */
  inSection: "A text in a section is words, with a small heading if it needs one.",
} as const;
