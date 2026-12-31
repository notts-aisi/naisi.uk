import { counted } from "./text";

/**
 * THE WORDS OF A COURSE'S GLOSSARY IN THE EDITOR, staff only (admins and the
 * intake's lead): its fields' names, each row's menu, "Add a term" and the
 * limit on terms. What a participant reads is the member's Glossary, in its
 * own words.
 *
 * Pure: words and nothing else.
 */

export const GLOSSARY_EDITOR_WORDS = {
  /** The words before the table, to assistive technology. */
  leadLabel: "The Glossary’s opening",
  /** What an empty opening asks for. */
  leadAsks: "A line or two before the terms, if the Glossary needs one",
  /** The words after the table, to assistive technology. */
  afterLabel: "Words after the table",
  /** What empty words after the table ask for. */
  afterAsks: "Anything to say after the terms",
  /** The table's two column headings, to assistive technology. */
  firstColumn: "The first column’s heading",
  secondColumn: "The second column’s heading",
  /** A row's two fields, to assistive technology: "Term 3", "What term 3 means". */
  term: (n: number) => `Term ${n}`,
  definition: (n: number) => `What term ${n} means`,
  /** What a new row's two fields ask for. */
  termAsks: "A term",
  definitionAsks: "What it means",
  /** A row's menu, to assistive technology: "More for term 3". */
  rowMenu: (n: number) => `More for term ${n}`,
  moveUp: "Move up",
  moveDown: "Move down",
  remove: "Remove",
  /** The press at the table's foot. */
  addTerm: "Add a term",
  /** "240 of 250 terms": the limit on terms, said once it is near. */
  termsNear: (n: number, max: number) => `${counted(n)} of ${counted(max)} terms`,
} as const;
