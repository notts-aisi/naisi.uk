import { Parser } from "htmlparser2";
import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { ID_PREFIX, newWeekItemId, type IdPrefix, type TextBlock, type WeekBlock } from "../weekBlocks/model";
import { canonicalRuns, proseLines, runsText, safeLinkUrl, type Prose, type ProseParagraph, type Run } from "../weekBlocks/prose";
import { findBlock, sectionNumberOf } from "./moves";
import { capOf, capsFor, measureProse, proseFromEditor, proseToEditor, refusedBy, type EditorMark, type EditorNode, type Refusal } from "./proseDoc";
import { PASTE_SOURCE_WORDS, PASTE_WORDS, type PasteRoomPlace } from "./words/paste";

/**
 * PASTING FROM A DOCUMENT INTO A WEEK'S WORDS: what a paste from a Google
 * Doc, a Word document or a web page keeps, what it leaves out, and the line
 * that says so. Pure: no browser, no editor, no clock.
 *
 *  - `readPastedHtml(html)`: the clipboard's HTML, read with `htmlparser2`
 *    (a maintained parser that builds no document and runs anywhere), walked
 *    into the text editor's document (`EditorNode`), and read back through
 *    the converter (`proseFromEditor`) as a week's words. The words are cut
 *    at each heading into pieces, each a heading and the words under it.
 *    What a week's words cannot hold is counted as it is passed over.
 *  - `planPaste(read, field, room)`: where the pieces go. In a Text's words
 *    (`room` given) each heading becomes a new Text of its own, when the
 *    place has room for all of them; otherwise, and in any other field, a
 *    heading is a paragraph of bold words. Lists and tables in a field that
 *    holds none are lines; in a field of one line everything is one line.
 *    The notice's words are counted from what the plan holds, never from the
 *    paste, so the line never says more was kept than was.
 *  - `pasteRoomOf`, `splitIntoTexts`: the room after a Text, and the blocks
 *    with the new Texts put straight after it, with new ids.
 *
 * NEVER MARKUP OUT. HTML is only ever read here, into data: a run's text is
 * a string, and a link is kept only when `safeLinkUrl` keeps its address.
 * What leaves is `Prose` (or one line of `Run`s), which the editor takes
 * through the converter's own document (`proseToEditor`).
 *
 * What is kept: paragraphs, headings, bold, italic, links a week can hold,
 * both kinds of list (one level: a list inside an item gives its items
 * after it), tables (a merged cell's words in its first place), code. What
 * is left out, and counted: pictures, drawings, videos and embeds, links a
 * week cannot hold (their words kept), footnotes, comments, dividing lines,
 * colours and fonts (said when the words carried more than one colour, more
 * than one named font, or a highlight), underlining and crossing out
 * (outside a link), quotes (their words kept as words). Word's own fallbacks
 * (a list's number drawn by hand, a footnote's number, a comment's
 * initials) and its lists written as paragraphs are read as Word means them.
 */

/** Where a paste came from, told from the clipboard's own marks. */
export type PasteSource = keyof typeof PASTE_SOURCE_WORDS;

/** What a paste passed over, counted. */
export type PasteFound = {
  pictures: number;
  drawings: number;
  media: number;
  footnotes: number;
  comments: number;
  rules: number;
  linksAsWords: number;
  quotes: number;
  /** Characters of words (outside a link) in each colour; "" is the words' own. */
  colours: Map<string, number>;
  /** Characters of words in each font named. */
  fonts: Map<string, number>;
  highlight: boolean;
  underlining: boolean;
  crossingOut: boolean;
};

/**
 * One piece of a paste: a heading (none for the words before the first) and
 * the words under it. `level` is the heading's place in the document's own
 * outline (1 to 6 for a heading of that level, 0 for Word's Title; null with
 * no heading, and null for Word's Subtitle, a paragraph style that is no
 * heading of the outline): a paste into a field reads none of it, and
 * bringing a whole document in writes each heading at its depth and a
 * Subtitle's words as words.
 */
export type PastedPiece = { heading: string | null; prose: Prose; level: number | null };

/**
 * A paste, read. `refusal`: reading stopped at something no field can hold
 * (a table wider or longer than a week's table, more words under one heading
 * than any field holds, more words than a week holds), so nothing is put in.
 * `stopped`: reading stopped because the paste is built deeper than any
 * document, so nothing is put in either.
 */
export type PasteRead = { source: PasteSource; pieces: PastedPiece[]; found: PasteFound; refusal?: PasteRefusal | null; stopped?: boolean };

/**
 * A paste not made, and the limit why, as the field says one. `moreThan`:
 * reading stopped before the paste's end, so how much it would make is not
 * known, only that it is more than `max`, and the line says so without a
 * count (`count` is then only how much was read when reading stopped).
 */
export type PasteRefusal = Refusal & { moreThan?: true };

/**
 * What the field pasted into holds: one line, or paragraphs with lists and a
 * table where it holds them; and the most it holds in characters (`cap`; the
 * week's own for its shape when none is given).
 */
export type PasteField = { line: boolean; lists: boolean; table: boolean; cap?: number };

/** Room for new blocks after the Text pasted into: where it sits, and how many more blocks fit there. */
export type PasteRoom = { place: PasteRoomPlace; room: number };

/** A new Text a heading makes. */
export type PastedText = { heading: string; body: Prose };

/**
 * What a Text's words hand their field so a paste can split at its headings:
 * the Text's id, the week's blocks and the block chosen as they stand (put
 * back by Undo), and the store's way to put the whole list in.
 */
export type PasteSplit = {
  blockId: string;
  blocks: readonly WeekBlock[];
  selected: string | null;
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
};

/** Where a paste goes, and what is said about it. */
export type PastePlan = {
  source: PasteSource;
  /** The words put into the field where the cursor is (a field of one line: one paragraph, or none). */
  into: Prose;
  /** The new Texts, after the Text pasted into, in order. */
  texts: PastedText[];
  kept: string[];
  leftOut: string[];
  /** The notice's line, or null when there is nothing to say (words, perhaps bold or italic, and nothing else). */
  words: string | null;
  /** A new Text past a limit of a week's words, or a paste no field can hold: the paste is not made, and the field says which limit. */
  refusal: PasteRefusal | null;
  /** Nothing could be taken from the paste (it holds nothing a week's words can, or it is built too deep to read): the field says so. */
  nothing: boolean;
  /** What the line is made of, to say it again from what the field took (`pasteWordsTaken`); none when nothing is put in. */
  parts?: PasteLineParts;
};

// ---------------------------------------------------------------------------
// The clipboard's HTML, as a tree of plain data
// ---------------------------------------------------------------------------

/** What lay below the deepest element kept (`TREE_DEPTH`) and a week's words cannot hold, counted there. */
type Below = { pictures: number; drawings: number; media: number; rules: number; linksAsWords: number; quotes: number };

type HtmlElement = { kind: "element"; tag: string; attrs: Record<string, string>; children: HtmlNode[]; below?: Below };
type HtmlNode = HtmlElement | { kind: "text"; text: string } | { kind: "comment"; text: string };

/** Pictures, drawings, and videos and embeds: never words, inside or out. */
const DRAWINGS = new Set(["svg", "canvas"]);
const MEDIA = new Set(["video", "audio", "iframe", "object", "embed"]);

/**
 * Deeper than this, the tree is made no deeper: an element's words join the
 * deepest element kept, and nothing more is made of its shape (a paste of a
 * few thousand elements one inside the next would otherwise outrun every
 * walk below). What is never words (`NOT_WORDS`, and the insides of a
 * drawing or a video) is still passed over there, and what a week's words
 * cannot hold (a picture, a drawing, a video or embed, a dividing line, a
 * link or a quote with words in it) is counted on the deepest element kept
 * (`below`), so the line still says it was left out.
 */
const TREE_DEPTH = 64;

/**
 * Open this deep, reading stops: what came before is read and the rest is
 * not. No document nests anywhere near this; the parser's own count of open
 * elements grows slower with every one, so a paste built only to be deep
 * would hold the page for seconds.
 */
const MOST_OPEN = 1000;

/** A tag open past `TREE_DEPTH`: whether it holds no words, and whether it is a link or a quote waiting for words. */
type Deeper = { hidden: boolean; counts: "linksAsWords" | "quotes" | null; words: boolean };

/**
 * The HTML as a tree: elements, text (entities read) and comments. Nothing
 * else is kept. `stopped` when reading stopped at `MOST_OPEN`.
 */
function treeOf(html: string): { root: HtmlElement; stopped: boolean } {
  const root: HtmlElement = { kind: "element", tag: "#root", attrs: {}, children: [] };
  const stack: HtmlElement[] = [root];
  const top = () => stack[stack.length - 1];
  // Past `TREE_DEPTH`: the tags still open, and the links and quotes among them with no words in them yet.
  const deeper: Deeper[] = [];
  const waiting: Deeper[] = [];
  let notWords = 0;
  let stopped = false;
  const below = (): Below => (top().below ??= { pictures: 0, drawings: 0, media: 0, rules: 0, linksAsWords: 0, quotes: 0 });
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const tag = name.toLowerCase();
        if (stack.length + deeper.length >= MOST_OPEN) {
          stopped = true;
          parser.pause();
          return;
        }
        if (stack.length > TREE_DEPTH || deeper.length > 0) {
          const shown = notWords === 0;
          const drawing = DRAWINGS.has(tag) || tag.startsWith("v:");
          const media = MEDIA.has(tag);
          if (shown && tag === "img") below().pictures += 1;
          if (shown && drawing) below().drawings += 1;
          if (shown && media) below().media += 1;
          if (shown && tag === "hr") below().rules += 1;
          const counts = shown && tag === "a" && attrs.href !== undefined ? "linksAsWords" : shown && tag === "blockquote" ? "quotes" : null;
          const frame: Deeper = { hidden: NOT_WORDS.has(tag) || drawing || media, counts, words: false };
          deeper.push(frame);
          if (counts) waiting.push(frame);
          if (frame.hidden) notWords += 1;
          return;
        }
        const element: HtmlElement = { kind: "element", tag, attrs, children: [] };
        top().children.push(element);
        stack.push(element);
      },
      onclosetag() {
        if (deeper.length > 0) {
          const frame = deeper.pop() as Deeper;
          if (frame.hidden) notWords -= 1;
          if (waiting[waiting.length - 1] === frame) waiting.pop();
          if (frame.counts && frame.words) below()[frame.counts] += 1;
          return;
        }
        if (stack.length > 1) stack.pop();
      },
      ontext(text) {
        if (notWords > 0) return;
        // The links and quotes open below the depth have words in them now: each is counted once it closes.
        if (waiting.length > 0 && /\S/.test(text)) {
          for (const frame of waiting) frame.words = true;
          waiting.length = 0;
        }
        const children = top().children;
        const last = children[children.length - 1];
        if (last?.kind === "text") last.text += text;
        else children.push({ kind: "text", text });
      },
      oncomment(text) {
        if (notWords > 0) return;
        top().children.push({ kind: "comment", text });
      },
    },
    { decodeEntities: true },
  );
  parser.write(html);
  parser.end();
  return { root, stopped };
}

function* elementsOf(node: HtmlElement): Generator<HtmlElement> {
  for (const child of node.children) {
    if (child.kind !== "element") continue;
    yield child;
    yield* elementsOf(child);
  }
}

function* commentsOf(node: HtmlElement): Generator<string> {
  for (const child of node.children) {
    if (child.kind === "comment") yield child.text;
    else if (child.kind === "element") yield* commentsOf(child);
  }
}

/** An element's words, as written. */
function textOf(node: HtmlNode): string {
  if (node.kind === "text") return node.text;
  if (node.kind === "comment") return "";
  return node.children.map(textOf).join("");
}

/** Where a paste came from: a Google Doc and Word by their own marks; a web page by a browser's, with no program named. */
export function pasteSourceOf(html: string): PasteSource {
  return sourceOf(treeOf(html).root);
}

function sourceOf(root: HtmlElement): PasteSource {
  let browser = false;
  let program = false;
  let word = false;
  for (const element of elementsOf(root)) {
    const { tag, attrs } = element;
    if ((attrs.id ?? "").startsWith("docs-internal-guid-")) return "googleDocs";
    if (tag === "google-sheets-html-origin") program = true;
    if (tag === "meta") {
      const name = (attrs.name ?? "").toLowerCase();
      const content = attrs.content ?? "";
      if ((name === "generator" || name === "progid" || name === "originator") && content) {
        if (/microsoft word|word\.document/i.test(content)) word = true;
        else program = true;
      }
      if (attrs.charset !== undefined) browser = true;
    }
    if (Object.entries(attrs).some(([key, value]) => key.startsWith("xmlns:") && /office:word/i.test(value))) word = true;
    if (/\bMso[A-Z]/.test(attrs.class ?? "") || attrs.paraid !== undefined) word = true;
  }
  if (word) return "word";
  for (const comment of commentsOf(root)) if (/^\s*StartFragment\s*$/.test(comment)) browser = true;
  return browser && !program ? "webPage" : "document";
}

// ---------------------------------------------------------------------------
// The walk: the tree into the editor's document, counting what is passed over
// ---------------------------------------------------------------------------

/** What the words being walked carry from the elements round them. */
type Context = {
  bold: boolean;
  italic: boolean;
  /** The address a link keeps (`safeLinkUrl`), or null. */
  href: string | null;
  /** Inside a link of any kind: its colour and underline are the link's, not the words'. */
  inLink: boolean;
  colour: string;
  font: string;
  highlight: boolean;
  underline: boolean;
  strike: boolean;
  /** Inside a list, a table or a quote: a heading here is bold words, never a new piece. */
  nested: boolean;
  /** Where a hand-drawn list marker's words are put (Word's), when one is being read. */
  marker: { text: string } | null;
};

/** Where blocks are put: a list of blocks, and the paragraph being filled. */
type Container = { blocks: EditorNode[]; para: EditorNode[] | null; top: boolean; wordList: EditorNode | null; wordListId: string };

const newContainer = (top = false): Container => ({ blocks: [], para: null, top, wordList: null, wordListId: "" });

/** Elements whose content is never words. */
const NOT_WORDS = new Set([
  "head",
  "style",
  "script",
  "title",
  "meta",
  "link",
  "base",
  "noscript",
  "template",
  "xml",
  "button",
  "select",
  "option",
  "datalist",
  "input",
  "textarea",
  "map",
  "area",
  "colgroup",
  "col",
  "o:p",
]);

/** Elements that stand as blocks: a paragraph ends before them and after them. */
const BLOCKS = new Set([
  "p",
  "div",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "nav",
  "figure",
  "figcaption",
  "address",
  "center",
  "dl",
  "dt",
  "dd",
  "details",
  "summary",
  "form",
  "fieldset",
  "legend",
  "hgroup",
  "li",
  "body",
  "html",
]);

const HEADINGS = /^h[1-6]$/;

/** An element's style, as property and value, lower case. */
function styleOf(element: HtmlElement): Map<string, string> {
  const out = new Map<string, string>();
  for (const declaration of (element.attrs.style ?? "").split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim().toLowerCase();
    if (property && value) out.set(property, value);
  }
  return out;
}

/** The words' own colour, however written ("" is the words' own: black, or none named). */
function colourOf(value: string): string {
  const v = value.replace(/\s+/g, "").replace(/!important$/, "");
  if (/^(?:black|#000|#000000|rgb\(0,0,0\)|windowtext|inherit|initial|auto|currentcolor|unset)$/.test(v)) return "";
  return v;
}

/** The first font named, without quotes. */
function fontOf(value: string): string {
  return (value.split(",")[0] ?? "").replace(/["']/g, "").trim();
}

/** A background that marks words (a highlight), not the page's own white or none. */
function highlights(value: string): boolean {
  const v = value.replace(/\s+/g, "").replace(/!important$/, "");
  return !/^(?:transparent|none|initial|inherit|unset|auto|white|window|#fff|#ffffff|rgb\(255,255,255\)|rgba\(\d+,\d+,\d+,0\)|rgba\(255,255,255,1\))$/.test(v);
}

/** A footnote's or an endnote's number, in Word, a Google Doc or a web page. */
function isFootnoteLink(href: string, style: Map<string, string>): boolean {
  if (style.has("mso-footnote-id") || style.has("mso-endnote-id")) return true;
  return /^#(?:_ftn\d|_edn\d|ftnt\d|cite_note|fn[-_:]?\d|footnote)/i.test(href);
}

/** The way back from a footnote to its number: part of the footnote, passed over with it. */
function isFootnoteBackLink(href: string): boolean {
  return /^#(?:_ftnref|_ednref|ftnt_ref|cite_ref|fnref)/i.test(href);
}

/** A comment's mark in the words: Word's and a Google Doc's. */
function isCommentLink(href: string): boolean {
  return /^#(?:_msocom_|cmnt\d)/i.test(href);
}

function newFound(): PasteFound {
  return {
    pictures: 0,
    drawings: 0,
    media: 0,
    footnotes: 0,
    comments: 0,
    rules: 0,
    linksAsWords: 0,
    quotes: 0,
    colours: new Map(),
    fonts: new Map(),
    highlight: false,
    underlining: false,
    crossingOut: false,
  };
}

const tally = (map: Map<string, number>, key: string, n: number) => map.set(key, (map.get(key) ?? 0) + n);

/**
 * How many columns or rows a cell spans: 1 unless a whole number above it,
 * and never more than one past what a week's table holds. A table that wide
 * or that long is refused either way; a span written as a million is not
 * drawn out a million times first.
 */
function spanOf(value: string | undefined, most: number): number {
  const n = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(n) && n > 1 ? Math.min(n, most) : 1;
}

/** Items put on the end of a list one by one, never spread into a call: a paste may hold more than a call takes arguments. */
function append<T>(list: T[], items: readonly T[]): void {
  for (const item of items) list.push(item);
}

/** Reading stops: the paste holds something no field can hold, and nothing of it is put in. */
class Stop {
  constructor(readonly refusal: PasteRefusal) {}
}

/** The rows a week's table holds with its headings, and one more; the cells a row holds, and one more. */
const ROWS_READ = L.maxProseTableRows + 2;
const CELLS_READ = L.maxProseTableColumns + 1;

/** Words in one of a mark's runs (anything but spaces): a run with none is only a space between words. */
const WORDS = /\S/;

/** Two runs' marks are the same. */
function sameMarksAs(a: EditorNode, marks: readonly EditorMark[]): boolean {
  return JSON.stringify(a.marks ?? []) === JSON.stringify(marks);
}

/** The walk over one paste. */
class Walk {
  readonly found = newFound();
  readonly pieces: { heading: string | null; level: number | null; blocks: EditorNode[] }[];
  readonly top: Container;
  /** Characters of words (not spaces) read: under the heading being read, and in all. */
  private pieceChars = 0;
  private allChars = 0;

  constructor() {
    this.top = newContainer(true);
    this.pieces = [{ heading: null, level: null, blocks: this.top.blocks }];
  }

  /**
   * Words read: past what any field holds under one heading (a Text's words,
   * `proseChars`) or what a week holds in all (`maxWeekBlocksChars`), reading
   * stops, because no field could take it (a week's characters count every
   * space as well as every word).
   */
  count(n: number): void {
    this.pieceChars += n;
    this.allChars += n;
    // A heading's own words are read before the words under it start: room for one is left.
    // Said as more than the most, never as a count: the words not read yet, and the spaces, would make it more.
    if (this.pieceChars > L.proseChars + L.textHeading) throw new Stop({ limit: "chars", count: this.pieceChars, max: L.proseChars, moreThan: true });
    if (this.allChars > L.maxWeekBlocksChars) throw new Stop({ limit: "chars", count: this.allChars, max: L.maxWeekBlocksChars, moreThan: true });
  }

  /** What lay below the depth kept, under this element, counted as left out. */
  addBelow(below: Below): void {
    this.found.pictures += below.pictures;
    this.found.drawings += below.drawings;
    this.found.media += below.media;
    this.found.rules += below.rules;
    this.found.linksAsWords += below.linksAsWords;
    this.found.quotes += below.quotes;
  }

  flush(c: Container): void {
    if (c.para === null) return;
    c.blocks.push(c.para.length > 0 ? { type: "paragraph", content: c.para } : { type: "paragraph" });
    c.para = null;
  }

  push(c: Container, block: EditorNode): void {
    this.flush(c);
    c.blocks.push(block);
  }

  text(text: string, ctx: Context, c: Container): void {
    if (text === "") return;
    if (c.para === null && !/\S/.test(text)) return;
    const n = text.replace(/\s+/g, "").length;
    if (n > 0) {
      this.count(n);
      if (!ctx.inLink) {
        tally(this.found.colours, ctx.colour, n);
        if (ctx.highlight) this.found.highlight = true;
        if (ctx.underline) this.found.underlining = true;
      }
      if (ctx.font) tally(this.found.fonts, ctx.font, n);
      if (ctx.strike) this.found.crossingOut = true;
    }
    // Only spaces carry no mark a week keeps (the reader of weeks makes them a plain space either way).
    const marks: EditorMark[] = [];
    if (n > 0 && ctx.bold) marks.push({ type: "bold" });
    if (n > 0 && ctx.italic) marks.push({ type: "italic" });
    if (n > 0 && ctx.href) marks.push({ type: "link", attrs: { href: ctx.href } });
    const para = (c.para ??= []);
    // Words join the words before them here, once, as the reader of weeks would join them, rather than at every
    // reading after: words with the same marks as the words just before them; and words with marks after a space
    // that follows words with the same marks ("**a** **b**" is "**a b**"), which the reader would otherwise join one
    // pair at a time, a line of them taking as long again for every pair.
    const last = para[para.length - 1];
    if (last?.type === "text" && sameMarksAs(last, marks)) {
      last.text = `${last.text ?? ""}${text}`;
      return;
    }
    const before = para[para.length - 2];
    if (
      marks.length > 0 &&
      last?.type === "text" &&
      (last.marks ?? []).length === 0 &&
      !WORDS.test(last.text ?? "") &&
      before?.type === "text" &&
      sameMarksAs(before, marks) &&
      WORDS.test(before.text ?? "")
    ) {
      before.text = `${before.text ?? ""}${last.text ?? ""}${text}`;
      para.pop();
      return;
    }
    para.push(marks.length > 0 ? { type: "text", text, marks } : { type: "text", text });
  }

  /** Children in order, Word's fallbacks for older readers (`<![if !support…]>`) passed over; their words are handed back. */
  children(nodes: readonly HtmlNode[], ctx: Context, c: Container): string {
    let skipping = false;
    let skipped = "";
    for (const node of nodes) {
      if (node.kind === "comment") {
        const said = node.text.trim();
        if (/^\[if !support/i.test(said)) skipping = true;
        else if (/^\[endif\]$/i.test(said)) skipping = false;
        continue;
      }
      if (skipping) {
        skipped += textOf(node);
        continue;
      }
      this.node(node, ctx, c);
    }
    return skipped;
  }

  node(node: HtmlNode, ctx: Context, c: Container): void {
    if (node.kind === "text") return this.text(node.text, ctx, c);
    if (node.kind === "comment") return;
    this.element(node, ctx, c);
  }

  element(element: HtmlElement, ctx: Context, c: Container): void {
    const { tag, attrs } = element;
    const style = styleOf(element);
    const css = (attrs.style ?? "").toLowerCase();
    const klass = attrs.class ?? "";
    if (NOT_WORDS.has(tag)) return;
    // Drawn for the eye alone (an icon beside a heading), or a page's own list of its footnotes: passed over with the footnote marks.
    if (attrs["aria-hidden"] === "true" || /\bfootnotes\b/.test(klass) || /^doc-(?:endnotes|footnotes)$/.test(attrs.role ?? "")) return;
    if (style.get("display") === "none" || style.get("visibility") === "hidden" || style.get("mso-hide") === "all") return;
    if (element.below) this.addBelow(element.below);
    if (tag.includes(":")) {
      if (tag.startsWith("v:")) {
        this.found.drawings += 1;
        return;
      }
      if (tag.startsWith("w:") || tag.startsWith("m:") || tag.startsWith("o:")) return;
    }
    // Word's lists of footnotes, endnotes and comments at the end, and a comment's mark in the words.
    if (/mso-element:\s*(?:footnote-list|endnote-list|comment-list)/.test(css) || /\bmsocomtxt\b/.test(klass)) return;
    if (/\bMsoCommentReference\b/.test(klass)) {
      this.found.comments += 1;
      return;
    }
    if (/mso-special-character:\s*comment/.test(css)) return;
    // A hand-drawn list marker (Word's): its words say whether the list is numbered.
    if (/mso-list:\s*ignore/.test(css)) {
      if (ctx.marker) ctx.marker.text += textOf(element);
      return;
    }

    switch (tag) {
      case "img": {
        const shapes = attrs["v:shapes"] ?? "";
        if (shapes && !/picture|image|graphic/i.test(shapes)) this.found.drawings += 1;
        else this.found.pictures += 1;
        return;
      }
      case "svg":
      case "canvas":
        this.found.drawings += 1;
        return;
      case "video":
      case "audio":
      case "iframe":
      case "object":
      case "embed":
        this.found.media += 1;
        return;
      case "hr":
        this.flush(c);
        this.found.rules += 1;
        return;
      case "br":
        this.flush(c);
        return;
      case "a":
        return this.link(element, style, ctx, c);
      case "pre":
        return this.code(element, c);
      case "blockquote": {
        this.flush(c);
        if (textOf(element).trim()) this.found.quotes += 1;
        this.children(element.children, { ...this.marks(element, style, ctx), nested: true }, c);
        this.flush(c);
        return;
      }
      case "ul":
      case "ol":
        return this.list(element, tag === "ol", this.marks(element, style, ctx), c);
      case "table":
        return this.table(element, this.marks(element, style, ctx), c);
    }

    const next = this.marks(element, style, ctx);
    const heading = HEADINGS.test(tag) || /\bMso(?:Title|Subtitle)\b/.test(klass);
    if (heading && !ctx.nested && c.top) return this.heading(element, next, c);
    if (heading) {
      this.flush(c);
      this.children(element.children, { ...next, bold: true }, c);
      this.flush(c);
      return;
    }
    if (tag === "p" && /mso-list:\s*l\d/.test(css) && !ctx.nested) return this.wordListItem(element, next, c);
    if (BLOCKS.has(tag)) {
      this.flush(c);
      // Anything but one of Word's list paragraphs between two ends a list of them.
      c.wordList = null;
      this.children(element.children, next, c);
      this.flush(c);
      return;
    }
    this.children(element.children, next, c);
  }

  /** The marks an element puts on the words inside it. */
  marks(element: HtmlElement, style: Map<string, string>, ctx: Context): Context {
    const { tag, attrs } = element;
    const next: Context = { ...ctx };
    if (tag === "b" || tag === "strong") next.bold = true;
    if (tag === "i" || tag === "em") next.italic = true;
    const weight = style.get("font-weight");
    if (weight) next.bold = /^(?:bold|bolder)/.test(weight) || Number.parseInt(weight, 10) >= 600;
    const fontStyle = style.get("font-style");
    if (fontStyle) next.italic = /italic|oblique/.test(fontStyle);
    const decoration = `${style.get("text-decoration") ?? ""} ${style.get("text-decoration-line") ?? ""}`;
    if (tag === "u" || /underline/.test(decoration)) next.underline = true;
    if (/none/.test(decoration) && !/underline/.test(decoration)) next.underline = tag === "u";
    if (tag === "s" || tag === "strike" || tag === "del" || /line-through/.test(decoration)) next.strike = true;
    const colour = style.get("color") ?? (tag === "font" ? attrs.color : undefined);
    if (colour) next.colour = colourOf(colour);
    const font = style.get("font-family") ?? (tag === "font" ? attrs.face : undefined);
    if (font) next.font = fontOf(font);
    const background = style.get("background-color") ?? style.get("background") ?? style.get("mso-highlight");
    if (background && highlights(background)) next.highlight = true;
    if (tag === "mark") next.highlight = true;
    return next;
  }

  link(element: HtmlElement, style: Map<string, string>, ctx: Context, c: Container): void {
    const raw = (element.attrs.href ?? "").trim();
    const next = this.marks(element, style, ctx);
    if (element.attrs.href === undefined) return void this.children(element.children, next, c);
    if (isFootnoteLink(raw, style)) {
      this.found.footnotes += 1;
      return;
    }
    if (isFootnoteBackLink(raw)) return;
    if (isCommentLink(raw)) {
      this.found.comments += 1;
      return;
    }
    const href = safeLinkUrl(raw);
    if (!href && textOf(element).trim()) this.found.linksAsWords += 1;
    this.children(element.children, { ...next, href, inLink: true, underline: false }, c);
  }

  code(element: HtmlElement, c: Container): void {
    const exactly = (node: HtmlNode): string => {
      if (node.kind === "text") return node.text;
      if (node.kind === "comment") return "";
      if (node.tag === "br") return "\n";
      return node.children.map(exactly).join("");
    };
    const text = exactly(element).replace(/\r\n?/g, "\n");
    if (!text.trim()) return;
    this.push(c, { type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text }] });
  }

  list(element: HtmlElement, ordered: boolean, ctx: Context, c: Container): void {
    const items: EditorNode[] = [];
    for (const child of element.children) {
      if (child.kind !== "element") {
        if (child.kind === "text" && /\S/.test(child.text)) items.push({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: child.text }] }] });
        continue;
      }
      const inside = newContainer();
      if (child.tag === "li") {
        const styled = { ...this.marks(child, styleOf(child), ctx), nested: true };
        this.children(child.children, styled, inside);
        this.flush(inside);
        if (inside.blocks.length > 0) items.push({ type: "listItem", content: inside.blocks });
        continue;
      }
      // Something else straight inside a list (a list nested without an item round it): its items join this list.
      this.node(child, { ...ctx, nested: true }, inside);
      this.flush(inside);
      for (const block of inside.blocks) {
        if (block.type === "bulletList" || block.type === "orderedList") append(items, block.content ?? []);
        else items.push({ type: "listItem", content: [block] });
      }
    }
    if (items.length > 0) this.push(c, { type: ordered ? "orderedList" : "bulletList", content: items });
  }

  /**
   * A table. Its rows and the cells of each row are counted, but only as
   * many are read as a week's table holds and one more (`ROWS_READ`,
   * `CELLS_READ`): a table wider or longer than that is refused whole, with
   * the table's own limit, wherever it is pasted (as lines it would lose its
   * shape, and read in full it could be thousands of cells wide by thousands
   * of rows long). A row is as wide as it will be drawn: the rows read are
   * laid out as the converter lays them out (`tableRowsOf` in `proseDoc.ts`),
   * a cell that spans rows down taking its places in the rows below it, and
   * the cells past those read add their spans at the end. So a table whose
   * cells span down, each row pushed further right, is refused here too,
   * before any of it is built (read in full, 61 rows of eight such cells
   * would be drawn 488 wide, thousands of cells from a few lines of HTML).
   */
  table(element: HtmlElement, ctx: Context, c: Container): void {
    const rows: EditorNode[] = [];
    const caption = newContainer();
    const cellCtx = { ...ctx, nested: true };
    let seen = 0;
    let widest = 0;
    // For each place across, the last row (counted as `seen`) a cell spanning down from a row above still takes.
    const takenTo: number[] = [];
    const readRows = (parent: HtmlElement) => {
      for (const child of parent.children) {
        if (child.kind !== "element") continue;
        if (child.tag === "thead" || child.tag === "tbody" || child.tag === "tfoot") readRows(child);
        else if (child.tag === "caption") this.children(child.children, cellCtx, caption);
        else if (child.tag === "tr") {
          // A row is one that holds a cell, as the converter reads a table: an empty row is not counted.
          if (!child.children.some((cell) => cell.kind === "element" && (cell.tag === "td" || cell.tag === "th"))) continue;
          seen += 1;
          // Where the next cell read goes, as drawn; and the spans of the cells past those read, after them.
          let place = 0;
          let past = 0;
          const cells: EditorNode[] = [];
          for (const cell of child.children) {
            if (cell.kind !== "element" || (cell.tag !== "td" && cell.tag !== "th")) continue;
            const across = spanOf(cell.attrs.colspan, CELLS_READ);
            if (seen > ROWS_READ || cells.length >= CELLS_READ) {
              past += across;
              continue;
            }
            const down = spanOf(cell.attrs.rowspan, L.maxProseTableRows + 1);
            while ((takenTo[place] ?? 0) >= seen) place += 1;
            for (let i = 0; i < across; i += 1) takenTo[place + i] = Math.max(takenTo[place + i] ?? 0, seen + down - 1);
            place += across;
            const inside = newContainer();
            this.children(cell.children, { ...this.marks(cell, styleOf(cell), cellCtx), nested: true }, inside);
            this.flush(inside);
            cells.push({
              type: "tableCell",
              attrs: { colspan: across, rowspan: down },
              content: inside.blocks.length > 0 ? inside.blocks : [{ type: "paragraph" }],
            });
          }
          // A row's places taken from above, past its own cells, were counted in the row they came from.
          const width = place + past;
          widest = Math.max(widest, width);
          if (cells.length > 0) rows.push({ type: "tableRow", content: cells });
        }
      }
    };
    readRows(element);
    // Every row is counted, so a table longer than the rows read says its rows; how wide the rows not read would be
    // drawn is not known, so its width is said only when every row was read.
    if (seen > ROWS_READ) throw new Stop({ limit: "rows", count: seen - 1, max: L.maxProseTableRows });
    if (widest > L.maxProseTableColumns) throw new Stop({ limit: "columns", count: widest, max: L.maxProseTableColumns });
    if (seen - 1 > L.maxProseTableRows) throw new Stop({ limit: "rows", count: seen - 1, max: L.maxProseTableRows });
    this.flush(caption);
    this.flush(c);
    append(c.blocks, caption.blocks);
    if (rows.length > 0) c.blocks.push({ type: "table", content: rows });
  }

  /** A heading at the top of the paste: the words after it are a new piece, under it. */
  heading(element: HtmlElement, ctx: Context, c: Container): void {
    const inside = newContainer();
    this.children(element.children, { ...ctx, nested: true, bold: false, italic: false }, inside);
    this.flush(inside);
    const runs = oneLineOf({ type: "doc", content: inside.blocks });
    const text = runsText(runs);
    if (!text) return;
    // A heading keeps no link: each one's words stay, as words.
    this.found.linksAsWords += runs.filter((run) => run.href).length;
    this.flush(c);
    if (text.length > L.textHeading) {
      // Longer than a text's heading holds: bold words where it stands.
      c.blocks.push({ type: "paragraph", content: [{ type: "text", text, marks: [{ type: "bold" }] }] });
      return;
    }
    const piece = { heading: text, level: levelOf(element), blocks: [] as EditorNode[] };
    this.pieces.push(piece);
    this.pieceChars = 0;
    c.blocks = piece.blocks;
    c.wordList = null;
  }

  /** Word's list, written as paragraphs each marked as an item: consecutive ones are one list. */
  wordListItem(element: HtmlElement, ctx: Context, c: Container): void {
    this.flush(c);
    const marker = { text: "" };
    const inside = newContainer();
    marker.text += this.children(element.children, { ...ctx, nested: true, marker }, inside);
    this.flush(inside);
    if (inside.blocks.length === 0) return;
    const item: EditorNode = { type: "listItem", content: inside.blocks };
    const last = c.blocks[c.blocks.length - 1];
    const id = /mso-list:\s*(l\d+)/.exec((element.attrs.style ?? "").toLowerCase())?.[1] ?? "";
    if (last !== undefined && last === c.wordList && id === c.wordListId) {
      (last.content ??= []).push(item);
      return;
    }
    const numbered = /^\(?[0-9a-z]{1,5}[.)]/i.test(marker.text.trim());
    const list: EditorNode = { type: numbered ? "orderedList" : "bulletList", content: [item] };
    c.blocks.push(list);
    c.wordList = list;
    c.wordListId = id;
  }
}

/** A heading's level in the document's outline: its tag's number, Word's Title above every heading; null for its Subtitle, which is in no outline. */
function levelOf(element: HtmlElement): number | null {
  const tagged = /^h([1-6])$/.exec(element.tag);
  if (tagged) return Number(tagged[1]);
  return /\bMsoTitle\b/.test(element.attrs.class ?? "") ? 0 : null;
}

const START: Context = {
  bold: false,
  italic: false,
  href: null,
  inLink: false,
  colour: "",
  font: "",
  highlight: false,
  underline: false,
  strike: false,
  nested: false,
  marker: null,
};

/** The clipboard's HTML, read as a week's words: its pieces, where it came from, and what it passed over. */
export function readPastedHtml(html: string): PasteRead {
  const { root, stopped } = treeOf(html);
  const source = sourceOf(root);
  const walk = new Walk();
  if (stopped) return { source, pieces: [], found: walk.found, refusal: null, stopped: true };
  try {
    walk.children(root.children, START, walk.top);
  } catch (error) {
    if (error instanceof Stop) return { source, pieces: [], found: walk.found, refusal: error.refusal, stopped: false };
    throw error;
  }
  walk.flush(walk.top);
  const pieces = walk.pieces.map((piece) => ({ heading: piece.heading, prose: proseFromEditor({ type: "doc", content: piece.blocks }), level: piece.level }));
  return { source, pieces, found: walk.found, refusal: null, stopped: false };
}

// ---------------------------------------------------------------------------
// The plan: where each piece goes, and what is said
// ---------------------------------------------------------------------------

const boldLine = (text: string): ProseParagraph => ({ type: "p", runs: [{ text, bold: true }] });

/** A table as lines: a line a row, its cells apart by a bar (as a week's words read a table as text). */
function rowsAsLines(table: Extract<ProseParagraph, { type: "table" }>): ProseParagraph[] {
  const out: ProseParagraph[] = [];
  for (const cells of [table.header, ...table.rows.map((row) => row.cells)]) {
    const runs: Run[] = [];
    cells.forEach((cell, index) => {
      if (index > 0) runs.push({ text: " | " });
      append(runs, cell.runs);
    });
    const line = canonicalRuns(runs, Number.MAX_SAFE_INTEGER);
    if (runsText(line).replace(/[|\s]/g, "")) out.push({ type: "p", runs: line });
  }
  return out;
}

/**
 * Some words as one line, exactly as the converter reads a document as one
 * line (`runsFromEditor`: every stretch of words in order, a space between
 * two blocks), with neighbours of the same marks put together as they are
 * met, so a paste of many thousands of lines is read in one pass rather than
 * joined again at every line.
 */
function oneLineOf(doc: EditorNode): Run[] {
  const runs: Run[] = [];
  let parts: string[] = [];
  let marks: Run | null = null;
  const keyOf = (run: Run) => `${run.bold ? "b" : ""}${run.italic ? "i" : ""}:${run.href ?? ""}`;
  const add = (run: Run) => {
    if (marks === null || keyOf(marks) !== keyOf(run)) {
      if (marks !== null) runs.push({ ...marks, text: parts.join("") });
      marks = run;
      parts = [];
    }
    parts.push(run.text);
  };
  const under = (node: EditorNode) => {
    if (node.type === "text") {
      const run: Run = { text: node.text ?? "" };
      for (const mark of node.marks ?? []) {
        if (mark.type === "bold") run.bold = true;
        else if (mark.type === "italic") run.italic = true;
        else if (mark.type === "link" && typeof mark.attrs?.href === "string" && mark.attrs.href) run.href = mark.attrs.href;
      }
      return add(run);
    }
    if (node.type === "hardBreak") return add({ text: " " });
    (node.content ?? []).forEach((child, index) => {
      if (index > 0 && child.type !== "text" && child.type !== "hardBreak") add({ text: " " });
      under(child);
    });
  };
  under(doc);
  if (marks !== null) runs.push({ ...(marks as Run), text: parts.join("") });
  return canonicalRuns(runs, Number.MAX_SAFE_INTEGER);
}

/** Words fitted to the field: a field of one line takes one line; lists and tables a field does not hold, as lines. */
function fitted(prose: Prose, field: PasteField): { prose: Prose; lists: number; tables: number; code: number } {
  const lists = prose.filter((p) => p.type === "ul" || p.type === "ol").length;
  const tables = prose.filter((p) => p.type === "table").length;
  if (field.line) {
    const runs = oneLineOf(proseToEditor(prose));
    return { prose: runs.length > 0 ? [{ type: "p", runs }] : [], lists, tables, code: prose.filter((p) => p.type === "code").length };
  }
  const out: Prose = [];
  for (const p of prose) {
    if ((p.type === "ul" || p.type === "ol") && !field.lists) append(out, p.items.map((item): ProseParagraph => ({ type: "p", runs: item.runs })));
    else if (p.type === "table" && !field.table) append(out, rowsAsLines(p));
    else out.push(p);
  }
  return { prose: out, lists: field.lists ? 0 : lists, tables: field.table ? 0 : tables, code: 0 };
}

/**
 * Links in some words: each stretch of neighbouring words with one address is
 * one link, however its words are marked (a space the reader of weeks moves
 * out of a link's edge does not end it).
 */
function linksIn(prose: Prose): number {
  let n = 0;
  for (const line of proseLines(prose)) {
    let open: string | undefined;
    for (const run of line) {
      if (run.href) {
        if (run.href !== open) n += 1;
        open = run.href;
      } else if (WORDS.test(run.text)) open = undefined;
    }
  }
  return n;
}

/** Where a paste goes in a field, and what is said about it. `room` is given only in a Text's words. */
export function planPaste(read: PasteRead, field: PasteField, room: PasteRoom | null): PastePlan {
  const cap = field.cap ?? capOf(field.line);
  const notMade = (refusal: PasteRefusal | null): PastePlan => ({ source: read.source, into: [], texts: [], kept: [], leftOut: [], words: null, refusal, nothing: refusal === null });
  // Reading stopped: past what any field holds (said with the field's own limit), or built too deep to read.
  if (read.refusal) return notMade(read.refusal.limit === "chars" ? { ...read.refusal, max: Math.min(read.refusal.max, cap) } : read.refusal);
  if (read.stopped) return notMade(null);
  if (field.line) {
    // A field of one line holds no more than its own characters: past them, the words are not made one line.
    const chars = read.pieces.reduce((n, piece) => n + (piece.heading?.length ?? 0) + measureProse(piece.prose).chars, 0);
    if (chars > cap) return notMade({ limit: "chars", count: chars, max: cap });
  }
  const headed = read.pieces.filter((piece): piece is PastedPiece & { heading: string } => piece.heading !== null);
  const splits = room !== null && !field.line && headed.length > 0 && headed.length <= room.room;
  const texts: PastedText[] = splits ? headed.map((piece) => ({ heading: piece.heading, body: piece.prose })) : [];
  const words: Prose = splits
    ? read.pieces.filter((piece) => piece.heading === null).flatMap((piece) => piece.prose)
    : read.pieces.flatMap((piece) => (piece.heading === null ? piece.prose : [boldLine(piece.heading), ...piece.prose]));
  const fit = fitted(words, field);
  const into = fit.prose;

  const f = read.found;
  const leftOut: string[] = [];
  if (f.pictures > 0) leftOut.push(PASTE_WORDS.pictures(f.pictures));
  if (f.drawings > 0) leftOut.push(PASTE_WORDS.drawings(f.drawings));
  if (f.media > 0) leftOut.push(PASTE_WORDS.media(f.media));
  if (f.linksAsWords > 0) leftOut.push(PASTE_WORDS.linksAsWords(f.linksAsWords));
  if (f.quotes > 0) leftOut.push(PASTE_WORDS.quotes(f.quotes));
  if (f.footnotes > 0) leftOut.push(PASTE_WORDS.footnotes(f.footnotes));
  if (f.comments > 0) leftOut.push(PASTE_WORDS.comments(f.comments));
  if (f.rules > 0) leftOut.push(PASTE_WORDS.rules(f.rules));
  if (f.colours.size > 1 || f.fonts.size > 1 || f.highlight) leftOut.push(PASTE_WORDS.coloursAndFonts);
  if (f.underlining) leftOut.push(PASTE_WORDS.underlining);
  if (f.crossingOut) leftOut.push(PASTE_WORDS.crossingOut);

  const headings = headed.map((piece) => piece.heading);
  const parts: PasteLineParts = {
    source: read.source,
    headings,
    texts: texts.length,
    room: room !== null && !field.line ? room : null,
    line: field.line,
    inTexts: countsIn(texts.flatMap((text) => text.body), headings),
    fit: { lists: fit.lists, tables: fit.tables, code: fit.code },
    leftOut,
  };
  const { kept, words: line } = lineOf(parts, countsIn(into, headings));

  // A new Text holds what a Text's words hold; past any limit, the paste is not made.
  const caps = capsFor(L.proseChars);
  const none = measureProse([]);
  let refusal: Refusal | null = null;
  for (const text of texts) {
    refusal = refusedBy(none, measureProse(text.body), caps);
    if (refusal) break;
  }
  return { source: read.source, into, texts, kept, leftOut, words: line, refusal, nothing: refusal === null && into.length === 0 && texts.length === 0 && line === null, parts };
}

/** The kinds the line counts as kept, in some words: headings left as bold words, lists, tables, links and blocks of code. */
export type PastedCounts = { headingsAsBold: number; lists: number; tables: number; links: number; code: number };

const COUNTED = ["headingsAsBold", "lists", "tables", "links", "code"] as const;

/** What the line is made of, beside what the words put into the field hold (`PastedCounts`, counted where they landed). */
export type PasteLineParts = {
  source: PasteSource;
  /** The headings the paste was cut at. */
  headings: string[];
  /** Headings made texts of their own. */
  texts: number;
  /** Where the texts would have gone, said when the headings are bold words for want of room; null in any field but a Text's words. */
  room: PasteRoom | null;
  line: boolean;
  /** What the new texts hold (taken as planned: they are new blocks, not fitted into the field). */
  inTexts: PastedCounts;
  /** Lists, tables and code put into the field as lines or words. */
  fit: { lists: number; tables: number; code: number };
  leftOut: string[];
};

/** The kinds in some words: a heading as bold words is a run of bold words that is exactly a heading the paste was cut at. */
export function countsIn(prose: Prose, headings: readonly string[]): PastedCounts {
  const heads = new Set(headings);
  return {
    headingsAsBold: proseLines(prose)
      .flat()
      .filter((run) => run.bold && !run.italic && !run.href && heads.has(run.text)).length,
    lists: prose.filter((p) => p.type === "ul" || p.type === "ol").length,
    tables: prose.filter((p) => p.type === "table").length,
    links: linksIn(prose),
    code: prose.filter((p) => p.type === "code").length,
  };
}

/** The line, from what it is made of and what the words put into the field hold. */
function lineOf(parts: PasteLineParts, into: PastedCounts): { kept: string[]; words: string | null } {
  const kept: string[] = [];
  const all = (kind: (typeof COUNTED)[number]) => into[kind] + parts.inTexts[kind];
  if (parts.texts > 0) kept.push(PASTE_WORDS.headingsAsTexts(parts.texts));
  else if (into.headingsAsBold > 0)
    kept.push(parts.room ? PASTE_WORDS.headingsAsBoldNoRoom(into.headingsAsBold, parts.room.place, parts.room.room) : PASTE_WORDS.headingsAsBold(into.headingsAsBold));
  if (all("lists") > 0) kept.push(PASTE_WORDS.lists(all("lists")));
  if (parts.fit.lists > 0) kept.push(parts.line ? PASTE_WORDS.listsAsWords(parts.fit.lists) : PASTE_WORDS.listsAsLines(parts.fit.lists));
  if (all("tables") > 0) kept.push(PASTE_WORDS.tables(all("tables")));
  if (parts.fit.tables > 0) kept.push(parts.line ? PASTE_WORDS.tablesAsWords(parts.fit.tables) : PASTE_WORDS.tablesAsLines(parts.fit.tables));
  if (all("links") > 0) kept.push(PASTE_WORDS.links(all("links")));
  if (all("code") > 0) kept.push(PASTE_WORDS.code(all("code")));
  if (parts.fit.code > 0) kept.push(PASTE_WORDS.codeAsWords(parts.fit.code));
  const said = kept.length > 0 || parts.leftOut.length > 0;
  const words = said
    ? [PASTE_WORDS.pastedFrom(PASTE_SOURCE_WORDS[parts.source]), kept.length > 0 ? PASTE_WORDS.kept(kept) : null, parts.leftOut.length > 0 ? PASTE_WORDS.leftOut(parts.leftOut) : null]
        .filter(Boolean)
        .join(" ")
    : null;
  return { kept, words };
}

/**
 * The line after a paste, from what the field's own words hold once the
 * editor has taken it: the editor fits what is put in to where the cursor is
 * (in a list's item or a block of code it may close the item or drop a link),
 * so each kind the line counts as kept in the field is counted again from the
 * field's words before and after, and said no more than that. Never more
 * than the plan said; less where the editor took less.
 */
export function pasteWordsTaken(plan: PastePlan, before: Prose, after: Prose): string | null {
  if (!plan.parts) return plan.words;
  const { headings } = plan.parts;
  const planned = countsIn(plan.into, headings);
  const had = countsIn(before, headings);
  const has = countsIn(after, headings);
  const took = { ...planned };
  for (const kind of COUNTED) took[kind] = Math.max(0, Math.min(planned[kind], has[kind] - had[kind]));
  return lineOf(plan.parts, took).words;
}

// ---------------------------------------------------------------------------
// The blocks: room after a Text, and the new Texts put in
// ---------------------------------------------------------------------------

/** The room for new blocks after this Text: in its section, or at the week's top. Null when it is not in the blocks. */
export function pasteRoomOf(blocks: readonly WeekBlock[], blockId: string): PasteRoom | null {
  const found = findBlock(blocks, blockId);
  if (!found) return null;
  if (found.sectionId !== null) return { place: { section: sectionNumberOf(blocks, found.sectionId) }, room: L.maxPartBlocks - found.list.length };
  return { place: "week", room: L.maxWeekBlocks - blocks.length };
}

/**
 * The blocks with the Text's words set to `body` and a new Text for each of
 * `texts` straight after it, in its section (plain, with the heading as its
 * small heading) or at the week's top (a heading and words), each with a new
 * id. Null when the block is not a Text in the blocks. Pure: the blocks
 * handed in are not changed.
 */
export function splitIntoTexts(
  blocks: readonly WeekBlock[],
  blockId: string,
  body: Prose,
  texts: readonly PastedText[],
  mint: (prefix: IdPrefix) => string = newWeekItemId,
): { blocks: WeekBlock[]; ids: string[] } | null {
  const found = findBlock(blocks, blockId);
  if (!found || found.block.type !== "text") return null;
  const inSection = found.sectionId !== null;
  const made: TextBlock[] = texts.map((text) => ({
    id: mint(ID_PREFIX.text),
    type: "text",
    role: inSection ? "plain" : "section",
    heading: text.heading,
    time: "",
    body: text.body,
  }));
  const placed = (list: readonly WeekBlock[]): WeekBlock[] => {
    const at = list.findIndex((block) => block.id === blockId);
    return [...list.slice(0, at), { ...(list[at] as TextBlock), body }, ...made, ...list.slice(at + 1)];
  };
  const next = inSection
    ? blocks.map((block) => (block.type === "part" && block.id === found.sectionId ? { ...block, blocks: placed(block.blocks) as typeof block.blocks } : block))
    : placed(blocks);
  return { blocks: next, ids: made.map((block) => block.id) };
}
