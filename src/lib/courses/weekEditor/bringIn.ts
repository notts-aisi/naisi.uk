import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { isPartHeading, sectionKind } from "../weekBlocks/markdownRead";
import { proseToMarkdown, runsToMarkdown } from "../weekBlocks/markdownWrite";
import type { IdPrefix, WeekBlock } from "../weekBlocks/model";
import { readPastedWeek } from "../weekBlocks/paste";
import { runsText, type Prose } from "../weekBlocks/prose";
import { MAX_BRING_IN_TEXT } from "./bringInFit";
import { readPastedHtml, type PasteFound, type PasteRefusal, type PasteSource, type PastedPiece } from "./pasteDoc";
import { BRING_IN_WORDS as W } from "./words/bringIn";
import { PASTE_WORDS } from "./words/paste";

/**
 * BRINGING A WHOLE WEEK IN FROM A DOCUMENT: what was pasted, read by the one
 * reader a week's words have, the house Markdown reader (`readPastedWeek`).
 * Never a second grammar:
 *
 *  - A paste with HTML (a Google Doc, Word, a web page) is read by the paste's
 *    own reader of a clipboard (`readPastedHtml`, under every bound it holds
 *    a paste to: a table read only to a week's table and one more, words past
 *    what one heading's words can hold refused, depth counted), into pieces,
 *    each a heading and the words under it. The pieces are written as the
 *    house Markdown (`piecesToMarkdown`: each heading as `#` marks at its
 *    depth, the words through the writer's own `runsToMarkdown` and
 *    `proseToMarkdown`, which escape anything Markdown would read as
 *    markup), and that Markdown is what the reader reads.
 *  - A paste of plain words is read as Markdown as it is, so a week copied
 *    out as Markdown comes back in the same way the Weeks tab's paste reads it.
 *
 * The reader is asked with `stored: null`, so every id it gives is new:
 * nothing brought in is ever taken for something already in the week.
 *
 * WHAT A HEADING'S DEPTH IS. The house Markdown reads a `#` line as the
 * week's title, `##` as a section of the week and `###` as a part inside one.
 * A document's headings are written at those depths by their order in its
 * own outline, not by their number alone (`outlineOf`, the one place this is
 * worked out). A heading whose words the reader takes as one of a week's own
 * parts (Before the session, In the session, Why this week and the others its
 * `sectionKind` names), or as a part by its own pattern for one ("Part 1: …",
 * `isPartHeading`), is never the week's title. Otherwise a heading is the
 * week's TITLE only when it is the document's first heading, a Title or a
 * Heading 1, and the only heading at the
 * document's top level with a deeper heading under it (before the next top
 * heading); the next level down is then its sections. Any other heading at
 * that top level has none under it, and is read as a section beside the
 * others, at their depth, and said as a thing to check (a "Notes" at the end
 * of a titled document). In every other case no title is taken, and the
 * document's top-level headings are its sections: so a paste of one section
 * with its parts stays a section, and a document with two or more top
 * headings that each have deeper ones under them gives no title and says so,
 * as a thing to check. Levels it skips are closed up. A paragraph style that
 * is not a heading (Word's Subtitle) is never a section: its words are read
 * as words.
 *
 * A paste with HTML whose Markdown would pass the cap the plain words are
 * held to (the Weeks tab's paste's own) is refused before the reader reads
 * it, and nothing of what was pasted is answered.
 *
 * WHAT IS ANSWERED. What was pasted as read, as plain words (headings, lines,
 * list items, a table's rows, code: a link as its words, never an address);
 * the title and the blocks it made; the things to check (what the clipboard's
 * reading left out, then the reader's own checks and what it left out); and
 * the problems that stop it being added (the reader's, in its own words, or
 * why the paste could not be read at all). Fitting it to the week as typed
 * is the page's (`bringInFit.ts`): only the page holds the week as typed.
 *
 * Pure: no reads, no clock (the reader's ids are minted by `mint`).
 */

/** The caps on what is sent, kept in the page's module so the page says them before sending (held equal to the paste's own there). */
export { MAX_BRING_IN_HTML, MAX_BRING_IN_TEXT } from "./bringInFit";

/** One line of what was pasted, as read: plain words, drawn as text. */
export type PastedLine =
  | { kind: "heading"; depth: number; text: string }
  | { kind: "words"; text: string }
  | { kind: "item"; marker: string; text: string }
  | { kind: "row"; head: boolean; cells: string[] }
  | { kind: "code"; text: string };

/** What a paste made, read. */
export type BringInRead = {
  /** Where it came from: the clipboard's own marks, or "markdown" for plain words. */
  source: PasteSource | "markdown";
  /** What was pasted, as read. */
  pasted: PastedLine[];
  /** The title from the document's title line, or "". */
  title: string;
  /** The blocks it made, every id new; none when it could not be read. */
  blocks: WeekBlock[];
  /** Worth a look, never a reason to refuse. */
  checks: string[];
  /** What stops it being added. Empty when it can be. */
  problems: string[];
};

/** What was sent: the clipboard's HTML (null when there was none to read) and its plain words. */
export type BringInSent = { html: string | null; text: string };

/** The deepest level a heading may have and still give the week's title: Heading 1 (Word's Title is 0, above it). */
const TITLE_LEVEL = 1;

/** The Markdown depth of a section of the week (`##`), where a top heading read as a section beside the title's is written. */
const SECTION_DEPTH = 2;

/** A document's outline, as the house Markdown writes it. */
export type Outline = {
  /** Each heading level at its Markdown depth: 1 the title line, 2 a section, 3 a part. */
  depths: Map<number, number>;
  /** Whether the document's first heading is the week's title. */
  titled: boolean;
  /** Whether no title was taken though one could only have come from the top level, and that level holds more than one heading. */
  severalAtTop: boolean;
  /**
   * Where, among the headings in the order they come, each top heading is that is read as a section beside the
   * title's (at `SECTION_DEPTH`, not its level's depth): every top heading but the title, when the document is titled.
   */
  asSections: number[];
};

/**
 * A document's outline from its headings' levels, in the order they come:
 * which heading, if any, is the week's title, and each level's depth. `named`
 * says, for each heading in the same order, whether the reader takes its
 * words as one of a week's own parts or as a part (none, when not given). See the module's
 * comment for the rule; this is the one place it is worked out.
 */
export function outlineOf(levels: readonly number[], named: readonly boolean[] = []): Outline {
  const distinct = [...new Set(levels)].sort((a, b) => a - b);
  const top = distinct[0];
  // The top headings, by where they come, and those of them with a deeper heading under them before the next one.
  const tops = top === undefined ? [] : levels.flatMap((level, at) => (level === top ? [at] : []));
  const withDeeper = tops.filter((at, n) => (tops[n + 1] ?? levels.length) > at + 1);
  const titled = top !== undefined && top <= TITLE_LEVEL && levels[0] === top && named[0] !== true && withDeeper.length === 1 && withDeeper[0] === 0;
  const base = titled ? 1 : 2;
  return {
    depths: new Map(distinct.map((level, rank) => [level, Math.min(6, base + rank)])),
    titled,
    severalAtTop: !titled && top !== undefined && top <= TITLE_LEVEL && tops.length > 1,
    asSections: titled ? tops.slice(1) : [],
  };
}

/** The headings of a paste's pieces that are in the document's outline, in order (never Word's Subtitle). */
function outlineHeadings(pieces: readonly PastedPiece[]): { heading: string; level: number }[] {
  return pieces.flatMap((piece) => (piece.heading !== null && piece.level !== null ? [{ heading: piece.heading, level: piece.level }] : []));
}

/** The outline of a paste's pieces: only a heading in the document's outline counts (never Word's Subtitle). */
function outlineOfPieces(pieces: readonly PastedPiece[]): Outline {
  const headings = outlineHeadings(pieces);
  // A heading's role by its words, asked of the reader itself: one of a week's own parts, or a part by the reader's
  // own pattern for one ("Part 1: …"), is never the title.
  return outlineOf(
    headings.map((h) => h.level),
    headings.map((h) => sectionKind(h.heading) !== "section" || isPartHeading(h.heading)),
  );
}

/** Each piece's heading at its Markdown depth, in order: null for a piece whose heading is in no outline, or that has none. */
function depthsOfPieces(pieces: readonly PastedPiece[]): (number | null)[] {
  const { depths, asSections } = outlineOfPieces(pieces);
  let at = -1;
  return pieces.map((piece) => {
    if (piece.heading === null || piece.level === null) return null;
    at += 1;
    return asSections.includes(at) ? SECTION_DEPTH : (depths.get(piece.level) ?? 2);
  });
}

/** The pieces of a paste as the house Markdown: each heading at its depth, the words under it as the writer writes them. */
export function piecesToMarkdown(pieces: readonly PastedPiece[]): string {
  const depths = depthsOfPieces(pieces);
  const parts: string[] = [];
  for (const [i, piece] of pieces.entries()) {
    const depth = depths[i];
    if (piece.heading !== null && depth !== null) parts.push(`${"#".repeat(depth)} ${runsToMarkdown([{ text: piece.heading }])}`);
    // A paragraph style that is not a heading: its words, as words.
    else if (piece.heading !== null) parts.push(...proseToMarkdown([{ type: "p", runs: [{ text: piece.heading }] }]));
    parts.push(...proseToMarkdown(piece.prose));
  }
  return parts.join("\n\n");
}

/** Some words as the lines drawn on the left: each paragraph, item, row and block of code its plain words. */
function linesOfProse(prose: Prose): PastedLine[] {
  const out: PastedLine[] = [];
  for (const p of prose) {
    if (p.type === "p") out.push({ kind: "words", text: runsText(p.runs) });
    else if (p.type === "ul" || p.type === "ol") p.items.forEach((item, i) => out.push({ kind: "item", marker: p.type === "ul" ? "•" : `${i + 1}.`, text: runsText(item.runs) }));
    else if (p.type === "table") {
      out.push({ kind: "row", head: true, cells: p.header.map((cell) => runsText(cell.runs)) });
      for (const row of p.rows) out.push({ kind: "row", head: false, cells: row.cells.map((cell) => runsText(cell.runs)) });
    } else out.push({ kind: "code", text: p.text });
  }
  return out;
}

/** A paste with HTML, as read: each heading at the depth it is written at, then the words under it. */
function linesOfPieces(pieces: readonly PastedPiece[]): PastedLine[] {
  const depths = depthsOfPieces(pieces);
  const out: PastedLine[] = [];
  for (const [i, piece] of pieces.entries()) {
    const depth = depths[i];
    if (piece.heading !== null && depth !== null) out.push({ kind: "heading", depth, text: piece.heading });
    else if (piece.heading !== null) out.push({ kind: "words", text: piece.heading });
    out.push(...linesOfProse(piece.prose));
  }
  return out;
}

/** Plain words, as pasted: a line each, blank lines left out. */
function linesOfText(text: string): PastedLine[] {
  return text
    .split(/\r\n?|\n/)
    .filter((line) => line.trim() !== "")
    .map((line) => ({ kind: "words", text: line }));
}

/** What the clipboard's reading passed over, in the paste's own words: one thing to check, or none. */
export function clipboardLeftOut(found: PasteFound): string[] {
  const parts: string[] = [];
  if (found.pictures > 0) parts.push(PASTE_WORDS.pictures(found.pictures));
  if (found.drawings > 0) parts.push(PASTE_WORDS.drawings(found.drawings));
  if (found.media > 0) parts.push(PASTE_WORDS.media(found.media));
  if (found.linksAsWords > 0) parts.push(PASTE_WORDS.linksAsWords(found.linksAsWords));
  if (found.quotes > 0) parts.push(PASTE_WORDS.quotes(found.quotes));
  if (found.footnotes > 0) parts.push(PASTE_WORDS.footnotes(found.footnotes));
  if (found.comments > 0) parts.push(PASTE_WORDS.comments(found.comments));
  if (found.rules > 0) parts.push(PASTE_WORDS.rules(found.rules));
  if (found.colours.size > 1 || found.fonts.size > 1 || found.highlight) parts.push(PASTE_WORDS.coloursAndFonts);
  if (found.underlining) parts.push(PASTE_WORDS.underlining);
  if (found.crossingOut) parts.push(PASTE_WORDS.crossingOut);
  return parts.length > 0 ? [PASTE_WORDS.leftOut(parts)] : [];
}

/** Why a paste the clipboard's reader stopped at could not be read, as a thing that keeps Add off. */
function refusalWords(refusal: PasteRefusal): string {
  if (refusal.limit === "columns") return W.cannotYet(W.tableColumns(refusal.count, refusal.max));
  if (refusal.limit === "rows") return W.cannotYet(W.tableRows(refusal.count, refusal.max));
  return W.cannotYet(refusal.max >= L.maxWeekBlocksChars ? W.inAll(L.maxWeekBlocksChars) : W.underOneHeading(L.proseChars));
}

/**
 * The paste, read: by the clipboard's reader and then the house Markdown
 * reader when it brought HTML, by the house reader alone when it is plain
 * words. `week` is the week it is brought into (its number, which a title
 * line naming another week is refused against, and the course's day-before
 * time); `mint` makes each new id (tests pass their own).
 */
export function bringInRead(
  sent: BringInSent,
  week: { weekNumber: number; dayBeforeTime: string | null },
  mint?: (prefix: IdPrefix) => string,
): BringInRead {
  let source: BringInRead["source"] = "markdown";
  let pasted: PastedLine[];
  let markdown: string;
  const checks: string[] = [];
  if (sent.html !== null && sent.html.trim() !== "") {
    const read = readPastedHtml(sent.html);
    source = read.source;
    if (read.stopped) return { source, pasted: [], title: "", blocks: [], checks: [], problems: [W.cannotYet(W.tooDeep)] };
    if (read.refusal) return { source, pasted: [], title: "", blocks: [], checks: [], problems: [refusalWords(read.refusal)] };
    markdown = piecesToMarkdown(read.pieces);
    // Held to the cap the plain words are held to, before the reader reads it, and nothing of it answered.
    if (markdown.length > MAX_BRING_IN_TEXT) return { source, pasted: [], title: "", blocks: [], checks: [], problems: [W.cannotYet(W.madeTooLong(MAX_BRING_IN_TEXT))] };
    pasted = linesOfPieces(read.pieces);
    const outline = outlineOfPieces(read.pieces);
    if (outline.severalAtTop) checks.push(W.severalTopHeadings);
    const headings = outlineHeadings(read.pieces);
    for (const at of outline.asSections) checks.push(W.topHeadingAsSection(headings[at].heading));
    checks.push(...clipboardLeftOut(read.found));
  } else {
    pasted = linesOfText(sent.text);
    markdown = sent.text;
  }
  const made = readPastedWeek({ markdown, weekNumber: week.weekNumber, stored: null, dayBeforeTime: week.dayBeforeTime, mint });
  checks.push(...made.checks);
  return {
    source,
    pasted,
    title: made.title,
    blocks: made.problems.length === 0 ? made.blocks : [],
    checks: made.problems.length === 0 ? checks : [],
    problems: made.problems.map((problem) => W.cannotYet(problem)),
  };
}
