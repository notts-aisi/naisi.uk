/**
 * THE WORDS OF PASTING FROM A DOCUMENT INTO THE WEEK EDITOR, staff only
 * (admins and the course's lead): the one calm line under the words after a
 * paste that brought more than words, and its Undo. Nothing here is read by
 * a member.
 *
 * Each part of the line is said only when it is not none, in the singular
 * for one and the plural for more. The line is built from counts by
 * `planPaste` in `../pasteDoc.ts`.
 *
 * Pure: words and nothing else.
 */

import { counted } from "./text";

/** Where the paste came from, as the clipboard's own marks tell it. */
export const PASTE_SOURCE_WORDS = {
  googleDocs: "a Google Doc",
  word: "a Word document",
  webPage: "a web page",
  document: "a document",
} as const;

/** One and several: "1 list", "2 lists". */
function some(n: number, one: string, several: string): string {
  return `${n} ${n === 1 ? one : several}`;
}

/** Where a split at headings would have put the new texts, for the reason it was not made. */
export type PasteRoomPlace = { section: number } | "week";

function roomWords(place: PasteRoomPlace, room: number): string {
  const where = place === "week" ? "the week" : `section ${place.section}`;
  if (room <= 0) return `${where} has room for no more blocks`;
  return `${where} has room for only ${some(room, "more block", "more blocks")}`;
}

export const PASTE_WORDS = {
  /** The line's start. */
  pastedFrom: (source: string) => `Pasted from ${source}.`,
  /** What was kept, each part apart by a semicolon. */
  kept: (parts: readonly string[]) => `Kept: ${parts.join("; ")}.`,
  /** What was left out, the same way. */
  leftOut: (parts: readonly string[]) => `Left out: ${parts.join("; ")}.`,
  /** The press that puts the page back as it was before the paste. */
  undo: "Undo",
  /**
   * Said in the field's own line for what it did not take, when nothing in a
   * paste could be taken: it holds nothing a week's words can, or it is
   * built deeper than any document and was not read.
   */
  nothingTaken: "Not added: nothing in this paste could be taken.",
  /**
   * Said in the same line, in place of the field's own limit line, when a
   * paste is refused before it is read to its end: how many characters it
   * would make is not known, only that it is more than the most.
   */
  moreChars: (max: number) => `Not added: that would make more than ${counted(max)} characters, the most this can hold.`,

  // ---- Kept ----
  /** Headings made texts of their own, after the text pasted into. */
  headingsAsTexts: (n: number) => (n === 1 ? "1 heading, as a text of its own" : `${n} headings, each as a text of its own`),
  /** Headings kept as bold words: the field is not a text's words, so no text can be made of them. */
  headingsAsBold: (n: number) => `${some(n, "heading", "headings")}, as bold words`,
  /** Headings kept as bold words because the place has no room for the texts they would make. */
  headingsAsBoldNoRoom: (n: number, place: PasteRoomPlace, room: number) => `${some(n, "heading", "headings")}, as bold words, because ${roomWords(place, room)}`,
  lists: (n: number) => some(n, "list", "lists"),
  /** Lists in a field that holds none: each item a line of its own. */
  listsAsLines: (n: number) => `${some(n, "list", "lists")}, as lines`,
  tables: (n: number) => some(n, "table", "tables"),
  /** Tables in a field that holds none: each row a line of its own. */
  tablesAsLines: (n: number) => `${some(n, "table", "tables")}, as lines`,
  links: (n: number) => some(n, "link", "links"),
  code: (n: number) => some(n, "block of code", "blocks of code"),
  /** In a field of one line: lists, tables and code put into the line. */
  listsAsWords: (n: number) => `${some(n, "list", "lists")}, as words`,
  tablesAsWords: (n: number) => `${some(n, "table", "tables")}, as words`,
  codeAsWords: (n: number) => `${some(n, "block of code", "blocks of code")}, as words`,

  // ---- Left out ----
  pictures: (n: number) => some(n, "picture", "pictures"),
  drawings: (n: number) => some(n, "drawing", "drawings"),
  media: (n: number) => some(n, "video or embed", "videos or embeds"),
  /** Links a week cannot hold (not https or mailto, a place in the same document): their words kept. */
  linksAsWords: (n: number) => some(n, "link left as words", "links left as words"),
  /** Quotes: a week's words hold no quote, so each is left out as a quote and its words kept as words. */
  quotes: (n: number) => some(n, "quote left as words", "quotes left as words"),
  footnotes: (n: number) => some(n, "footnote", "footnotes"),
  comments: (n: number) => some(n, "comment", "comments"),
  rules: (n: number) => some(n, "dividing line", "dividing lines"),
  coloursAndFonts: "colours and fonts",
  underlining: "underlining",
  crossingOut: "crossing out",
} as const;
