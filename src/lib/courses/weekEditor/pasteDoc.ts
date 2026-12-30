import { Parser } from "htmlparser2";
import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { ID_PREFIX, newWeekItemId, type IdPrefix, type TextBlock, type WeekBlock } from "../weekBlocks/model";
import { canonicalRuns, proseLines, runsText, safeLinkUrl, type Prose, type ProseParagraph, type Run } from "../weekBlocks/prose";
import { findBlock, sectionNumberOf } from "./moves";
import { capsFor, measureProse, proseFromEditor, proseToEditor, refusedBy, type EditorMark, type EditorNode, type Refusal } from "./proseDoc";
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

/** One piece of a paste: a heading (none for the words before the first) and the words under it. */
export type PastedPiece = { heading: string | null; prose: Prose };

/** A paste, read. */
export type PasteRead = { source: PasteSource; pieces: PastedPiece[]; found: PasteFound };

/** What the field pasted into holds: one line, or paragraphs with lists and a table where it holds them. */
export type PasteField = { line: boolean; lists: boolean; table: boolean };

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
  /** A new Text past a limit of a week's words: the paste is not made, and the field says which. */
  refusal: Refusal | null;
};

// ---------------------------------------------------------------------------
// The clipboard's HTML, as a tree of plain data
// ---------------------------------------------------------------------------

type HtmlElement = { kind: "element"; tag: string; attrs: Record<string, string>; children: HtmlNode[] };
type HtmlNode = HtmlElement | { kind: "text"; text: string } | { kind: "comment"; text: string };

/**
 * Deeper than this, the tree is made no deeper: an element's words join the
 * deepest element kept, and nothing more is made of its shape (a paste of a
 * few thousand elements one inside the next would otherwise outrun every
 * walk below). What is never words (`NOT_WORDS`) is still passed over there.
 */
const TREE_DEPTH = 64;

/**
 * Open this deep, reading stops: what came before is read and the rest is
 * not. No document nests anywhere near this; the parser's own count of open
 * elements grows slower with every one, so a paste built only to be deep
 * would hold the page for seconds.
 */
const MOST_OPEN = 1000;

/** The HTML as a tree: elements, text (entities read) and comments. Nothing else is kept. */
function treeOf(html: string): HtmlElement {
  const root: HtmlElement = { kind: "element", tag: "#root", attrs: {}, children: [] };
  const stack: HtmlElement[] = [root];
  const top = () => stack[stack.length - 1];
  // Past `TREE_DEPTH`: the tags still open, each marked when it holds no words (a script, a style).
  const deeper: boolean[] = [];
  let notWords = 0;
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const tag = name.toLowerCase();
        if (stack.length + deeper.length >= MOST_OPEN) {
          parser.pause();
          return;
        }
        if (stack.length > TREE_DEPTH || deeper.length > 0) {
          const hidden = NOT_WORDS.has(tag);
          deeper.push(hidden);
          if (hidden) notWords += 1;
          return;
        }
        const element: HtmlElement = { kind: "element", tag, attrs, children: [] };
        top().children.push(element);
        stack.push(element);
      },
      onclosetag() {
        if (deeper.length > 0) {
          if (deeper.pop()) notWords -= 1;
          return;
        }
        if (stack.length > 1) stack.pop();
      },
      ontext(text) {
        if (notWords > 0) return;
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
  return root;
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
  return sourceOf(treeOf(html));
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

/** The walk over one paste. */
class Walk {
  readonly found = newFound();
  readonly pieces: { heading: string | null; blocks: EditorNode[] }[];
  readonly top: Container;

  constructor() {
    this.top = newContainer(true);
    this.pieces = [{ heading: null, blocks: this.top.blocks }];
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
      if (!ctx.inLink) {
        tally(this.found.colours, ctx.colour, n);
        if (ctx.highlight) this.found.highlight = true;
        if (ctx.underline) this.found.underlining = true;
      }
      if (ctx.font) tally(this.found.fonts, ctx.font, n);
      if (ctx.strike) this.found.crossingOut = true;
    }
    const marks: EditorMark[] = [];
    if (ctx.bold) marks.push({ type: "bold" });
    if (ctx.italic) marks.push({ type: "italic" });
    if (ctx.href) marks.push({ type: "link", attrs: { href: ctx.href } });
    const para = (c.para ??= []);
    // Words with the same marks as the words just before them join them here, once, rather than at every reading after.
    const last = para[para.length - 1];
    if (last?.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) {
      last.text = `${last.text ?? ""}${text}`;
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

  table(element: HtmlElement, ctx: Context, c: Container): void {
    const rows: EditorNode[] = [];
    const caption = newContainer();
    const cellCtx = { ...ctx, nested: true };
    const readRows = (parent: HtmlElement) => {
      for (const child of parent.children) {
        if (child.kind !== "element") continue;
        if (child.tag === "thead" || child.tag === "tbody" || child.tag === "tfoot") readRows(child);
        else if (child.tag === "caption") this.children(child.children, cellCtx, caption);
        else if (child.tag === "tr") {
          const cells: EditorNode[] = [];
          for (const cell of child.children) {
            if (cell.kind !== "element" || (cell.tag !== "td" && cell.tag !== "th")) continue;
            const inside = newContainer();
            this.children(cell.children, { ...this.marks(cell, styleOf(cell), cellCtx), nested: true }, inside);
            this.flush(inside);
            cells.push({
              type: "tableCell",
              attrs: { colspan: spanOf(cell.attrs.colspan, L.maxProseTableColumns + 1), rowspan: spanOf(cell.attrs.rowspan, L.maxProseTableRows + 1) },
              content: inside.blocks.length > 0 ? inside.blocks : [{ type: "paragraph" }],
            });
          }
          if (cells.length > 0) rows.push({ type: "tableRow", content: cells });
        }
      }
    };
    readRows(element);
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
    const piece = { heading: text, blocks: [] as EditorNode[] };
    this.pieces.push(piece);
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
  const root = treeOf(html);
  const walk = new Walk();
  walk.children(root.children, START, walk.top);
  walk.flush(walk.top);
  const pieces = walk.pieces.map((piece) => ({ heading: piece.heading, prose: proseFromEditor({ type: "doc", content: piece.blocks }) }));
  return { source: sourceOf(root), pieces, found: walk.found };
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

/** Links in some words: each stretch of words with one address. */
function linksIn(prose: Prose): number {
  return proseLines(prose).reduce((n, line) => n + line.filter((run) => run.href).length, 0);
}

/** Where a paste goes in a field, and what is said about it. `room` is given only in a Text's words. */
export function planPaste(read: PasteRead, field: PasteField, room: PasteRoom | null): PastePlan {
  const headed = read.pieces.filter((piece): piece is PastedPiece & { heading: string } => piece.heading !== null);
  const splits = room !== null && !field.line && headed.length > 0 && headed.length <= room.room;
  const texts: PastedText[] = splits ? headed.map((piece) => ({ heading: piece.heading, body: piece.prose })) : [];
  const words: Prose = splits
    ? read.pieces.filter((piece) => piece.heading === null).flatMap((piece) => piece.prose)
    : read.pieces.flatMap((piece) => (piece.heading === null ? piece.prose : [boldLine(piece.heading), ...piece.prose]));
  const fit = fitted(words, field);
  const into = fit.prose;
  const all = [...into, ...texts.flatMap((text) => text.body)];

  const kept: string[] = [];
  if (splits) kept.push(PASTE_WORDS.headingsAsTexts(texts.length));
  else if (headed.length > 0)
    kept.push(room !== null && !field.line ? PASTE_WORDS.headingsAsBoldNoRoom(headed.length, room.place, room.room) : PASTE_WORDS.headingsAsBold(headed.length));
  const lists = all.filter((p) => p.type === "ul" || p.type === "ol").length;
  if (lists > 0) kept.push(PASTE_WORDS.lists(lists));
  if (fit.lists > 0) kept.push(field.line ? PASTE_WORDS.listsAsWords(fit.lists) : PASTE_WORDS.listsAsLines(fit.lists));
  const tables = all.filter((p) => p.type === "table").length;
  if (tables > 0) kept.push(PASTE_WORDS.tables(tables));
  if (fit.tables > 0) kept.push(field.line ? PASTE_WORDS.tablesAsWords(fit.tables) : PASTE_WORDS.tablesAsLines(fit.tables));
  const links = linksIn(all);
  if (links > 0) kept.push(PASTE_WORDS.links(links));
  const code = all.filter((p) => p.type === "code").length;
  if (code > 0) kept.push(PASTE_WORDS.code(code));
  if (fit.code > 0) kept.push(PASTE_WORDS.codeAsWords(fit.code));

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

  const said = kept.length > 0 || leftOut.length > 0;
  const line = said
    ? [PASTE_WORDS.pastedFrom(PASTE_SOURCE_WORDS[read.source]), kept.length > 0 ? PASTE_WORDS.kept(kept) : null, leftOut.length > 0 ? PASTE_WORDS.leftOut(leftOut) : null]
        .filter(Boolean)
        .join(" ")
    : null;

  // A new Text holds what a Text's words hold; past any limit, the paste is not made.
  const caps = capsFor(L.proseChars);
  const none = measureProse([]);
  let refusal: Refusal | null = null;
  for (const text of texts) {
    refusal = refusedBy(none, measureProse(text.body), caps);
    if (refusal) break;
  }
  return { source: read.source, into, texts, kept, leftOut, words: line, refusal };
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
