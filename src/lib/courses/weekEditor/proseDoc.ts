import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { canonicalRuns, proseChars, runsText, sanitizeProse, sanitizeRuns, type Prose, type ProseItem, type Run, type TableCell } from "../weekBlocks/prose";

/**
 * A WEEK'S WORDS AND THE TEXT EDITOR'S DOCUMENT, BOTH WAYS. The week editor
 * types words with marks in place (`ProseSlot`), and the editor it uses
 * holds a document of its own: a tree of nodes, written out as plain data
 * (`EditorNode`). This module is the one place that tree meets a week's
 * words (`Prose`, or a line of `Run`s for a one-line field):
 *
 *  - `proseToEditor` / `runsToEditor`: the words as stored, as the editor's
 *    document, to type into.
 *  - `proseFromEditor` / `runsFromEditor`: the editor's document, read back
 *    as words. Every line comes back canonical (`canonicalRuns`), and
 *    nothing is cut: the caller hands the result to `sanitizeProse` or
 *    `sanitizeRuns`, which cut it to the field's limits, and that is what
 *    the store keeps.
 *
 * NEVER MARKUP. Both sides are data: a run's text is a string the editor
 * holds as a text node, so typed `<b>` is four characters, both ways. No
 * HTML is written or read here, and nothing here imports the editor or the
 * browser: the module is pure, and is tested alone.
 *
 * What the editor's document may hold is a week's words and nothing more:
 * paragraphs, bulleted and numbered lists of one line an item, tables of one
 * line a cell with the first row as the header, and code kept exactly. Bold,
 * italic and a link are its only marks. Anything else read back (a node the
 * editor should never hold) gives its words as a line, or nothing.
 *
 * `measureProse`, `measureRuns`, `capsFor` and `takesChange` say how much of
 * each limit some words use, so the editor can stop taking more at a limit
 * rather than lose words at the Save.
 */

/** A mark on some text in the editor's document. */
export type EditorMark = { type: string; attrs?: Record<string, unknown> };

/** One node of the editor's document, as plain data. */
export type EditorNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?: string;
  marks?: EditorMark[];
};

/** What a field may hold beyond paragraphs and marks. */
export type ProseHolds = { lists: boolean; table: boolean };

/** No cut: the reader of weeks cuts, once, to the field's own limits. */
const NO_CUT = Number.MAX_SAFE_INTEGER;

// ---------------------------------------------------------------------------
// Words to the editor
// ---------------------------------------------------------------------------

function textNode(run: Run): EditorNode | null {
  if (!run.text) return null;
  const marks: EditorMark[] = [];
  if (run.bold) marks.push({ type: "bold" });
  if (run.italic) marks.push({ type: "italic" });
  if (run.href) marks.push({ type: "link", attrs: { href: run.href } });
  return marks.length > 0 ? { type: "text", text: run.text, marks } : { type: "text", text: run.text };
}

function paragraph(runs: readonly Run[]): EditorNode {
  const content = runs.map(textNode).filter((node): node is EditorNode => node !== null);
  return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
}

function row(cells: readonly TableCell[], cellType: "tableHeader" | "tableCell"): EditorNode {
  return { type: "tableRow", content: cells.map((cell) => ({ type: cellType, content: [paragraph(cell.runs)] })) };
}

/** A week's words as the editor's document. Nothing written is one empty paragraph. */
export function proseToEditor(prose: Prose): EditorNode {
  const content: EditorNode[] = [];
  for (const p of prose) {
    switch (p.type) {
      case "p":
        content.push(paragraph(p.runs));
        break;
      case "ul":
      case "ol":
        content.push({
          type: p.type === "ul" ? "bulletList" : "orderedList",
          content: p.items.map((item) => ({ type: "listItem", content: [paragraph(item.runs)] })),
        });
        break;
      case "table":
        content.push({ type: "table", content: [row(p.header, "tableHeader"), ...p.rows.map((r) => row(r.cells, "tableCell"))] });
        break;
      case "code":
        content.push(
          p.text
            ? { type: "codeBlock", attrs: { language: p.lang || null }, content: [{ type: "text", text: p.text }] }
            : { type: "codeBlock", attrs: { language: p.lang || null } },
        );
        break;
    }
  }
  return { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] };
}

/** One line of words as the editor's document: one paragraph. */
export function runsToEditor(runs: readonly Run[]): EditorNode {
  return { type: "doc", content: [paragraph(runs)] };
}

// ---------------------------------------------------------------------------
// The editor back to words
// ---------------------------------------------------------------------------

function marksOf(node: EditorNode): Run {
  const run: Run = { text: node.text ?? "" };
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") run.bold = true;
    else if (mark.type === "italic") run.italic = true;
    else if (mark.type === "link" && typeof mark.attrs?.href === "string" && mark.attrs.href) run.href = mark.attrs.href;
  }
  return run;
}

/** Every stretch of text under a node, in order; a break, or the gap between two blocks, a space. */
function runsUnder(node: EditorNode, out: Run[]): void {
  if (node.type === "text") {
    out.push(marksOf(node));
    return;
  }
  if (node.type === "hardBreak") {
    out.push({ text: " " });
    return;
  }
  const children = node.content ?? [];
  children.forEach((child, index) => {
    if (index > 0 && child.type !== "text" && child.type !== "hardBreak") out.push({ text: " " });
    runsUnder(child, out);
  });
}

/** A node's words as one canonical line. */
function lineOf(node: EditorNode): Run[] {
  const runs: Run[] = [];
  runsUnder(node, runs);
  return canonicalRuns(runs, NO_CUT);
}

/** A node's text exactly as written: code keeps every space and line. */
function plainTextOf(node: EditorNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(plainTextOf).join("");
}

/** A list's items, one line each; a list inside an item gives its items after it. */
function itemsOf(list: EditorNode, out: ProseItem[]): void {
  for (const item of list.content ?? []) {
    const own: EditorNode = { type: item.type, content: (item.content ?? []).filter((child) => child.type !== "bulletList" && child.type !== "orderedList") };
    const runs = lineOf(own);
    if (runs.length > 0) out.push({ runs });
    for (const child of item.content ?? []) if (child.type === "bulletList" || child.type === "orderedList") itemsOf(child, out);
  }
}

/** A table row's cells, a cell spanning columns giving empty cells after it. */
function cellsOf(tableRow: EditorNode): TableCell[] {
  const cells: TableCell[] = [];
  for (const cell of tableRow.content ?? []) {
    if (cell.type !== "tableCell" && cell.type !== "tableHeader") continue;
    cells.push({ runs: lineOf(cell) });
    const span = typeof cell.attrs?.colspan === "number" && cell.attrs.colspan > 1 ? Math.floor(cell.attrs.colspan) : 1;
    for (let i = 1; i < span; i += 1) cells.push({ runs: [] });
  }
  return cells;
}

function blockFrom(node: EditorNode, out: Prose): void {
  switch (node.type) {
    case "paragraph": {
      const runs = lineOf(node);
      if (runs.length > 0) out.push({ type: "p", runs });
      return;
    }
    case "bulletList":
    case "orderedList": {
      const items: ProseItem[] = [];
      itemsOf(node, items);
      if (items.length > 0) out.push({ type: node.type === "bulletList" ? "ul" : "ol", items });
      return;
    }
    case "table": {
      const rows = (node.content ?? []).filter((child) => child.type === "tableRow").map(cellsOf);
      if (rows.length === 0 || rows[0].length === 0) return;
      const [header, ...body] = rows;
      out.push({ type: "table", header, rows: body.map((cells) => ({ cells })) });
      return;
    }
    case "codeBlock": {
      const text = plainTextOf(node);
      if (!text.trim()) return;
      const lang = typeof node.attrs?.language === "string" ? node.attrs.language : "";
      out.push({ type: "code", lang, text });
      return;
    }
    default: {
      // Never held by the week's editor; its words, if any, as a line.
      const runs = lineOf(node);
      if (runs.length > 0) out.push({ type: "p", runs });
    }
  }
}

/** The editor's document read back as a week's words: canonical lines, nothing cut. */
export function proseFromEditor(doc: EditorNode): Prose {
  const out: Prose = [];
  for (const node of doc.content ?? []) blockFrom(node, out);
  return out;
}

/** The editor's document read back as one line: every block's words, a space apart. */
export function runsFromEditor(doc: EditorNode): Run[] {
  return lineOf(doc);
}

/** The most a field holds, in characters: its own limit, or the week's for its shape. */
export function capOf(line: boolean, max?: number): number {
  return max ?? (line ? L.inlineChars : L.proseChars);
}

/**
 * What leaves the editor for the store: the document read back, then cut to
 * the field's limit by the reader of weeks itself. The words a Save sends
 * are these, and the reader keeps them unchanged.
 */
export function proseOut(doc: EditorNode, cap: number): Prose {
  return sanitizeProse(proseFromEditor(doc), cap);
}

/** What leaves a one-line field for the store: its line read back, then cut to its limit. */
export function runsOut(doc: EditorNode, cap: number): Run[] {
  return sanitizeRuns(runsFromEditor(doc), cap);
}

/** How many characters some stored words hold, as the field counts them. */
export function charsOf(value: Prose | readonly Run[], line: boolean): number {
  return line ? runsText(value as readonly Run[]).length : proseChars(value as Prose);
}

/** What some stored words already hold, so the editor's document can hold them too. */
export function proseHolds(prose: Prose): ProseHolds {
  return {
    lists: prose.some((p) => p.type === "ul" || p.type === "ol"),
    table: prose.some((p) => p.type === "table"),
  };
}

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

/** How much of each limit some words use. */
export type ProseMeasure = {
  /** Characters of text in all (`proseChars`). */
  chars: number;
  /** Paragraphs, lists, tables and blocks of code. */
  blocks: number;
  /** Items in the longest list. */
  listItems: number;
  /** Columns of the widest table, and rows of the longest. */
  columns: number;
  rows: number;
  /** Characters in the longest table cell. */
  cellChars: number;
  /** Changes of style in the busiest line. */
  runs: number;
  /** Characters in the longest block of code. */
  codeChars: number;
};

/** The limits a field holds to: `max` characters in all, and the caps every week's words keep. */
export function capsFor(max: number): ProseMeasure {
  return {
    chars: max,
    blocks: L.maxProseParagraphs,
    listItems: L.maxProseListItems,
    columns: L.maxProseTableColumns,
    rows: L.maxProseTableRows,
    cellChars: L.inlineChars,
    runs: L.maxRuns,
    codeChars: L.codeChars,
  };
}

/** How much of each limit some words use. */
export function measureProse(prose: Prose): ProseMeasure {
  const m: ProseMeasure = { chars: proseChars(prose), blocks: prose.length, listItems: 0, columns: 0, rows: 0, cellChars: 0, runs: 0, codeChars: 0 };
  const line = (runs: readonly Run[]) => {
    m.runs = Math.max(m.runs, runs.length);
  };
  for (const p of prose) {
    if (p.type === "p") line(p.runs);
    else if (p.type === "ul" || p.type === "ol") {
      m.listItems = Math.max(m.listItems, p.items.length);
      for (const item of p.items) line(item.runs);
    } else if (p.type === "table") {
      m.columns = Math.max(m.columns, p.header.length, ...p.rows.map((r) => r.cells.length));
      m.rows = Math.max(m.rows, p.rows.length);
      for (const cell of [...p.header, ...p.rows.flatMap((r) => r.cells)]) {
        line(cell.runs);
        m.cellChars = Math.max(m.cellChars, runsText(cell.runs).length);
      }
    } else if (p.type === "code") m.codeChars = Math.max(m.codeChars, p.text.length);
  }
  return m;
}

/** How much of each limit one line uses. */
export function measureRuns(runs: readonly Run[]): ProseMeasure {
  return { chars: runsText(runs).length, blocks: 0, listItems: 0, columns: 0, rows: 0, cellChars: 0, runs: runs.length, codeChars: 0 };
}

/**
 * Whether the editor takes a change: it does when the words after it are
 * inside every limit, and otherwise only when nothing already past its limit
 * grew (so words over a limit can always be cut, never added to).
 */
export function takesChange(before: ProseMeasure, after: ProseMeasure, caps: ProseMeasure): boolean {
  for (const key of Object.keys(caps) as (keyof ProseMeasure)[]) {
    if (after[key] > caps[key] && after[key] > before[key]) return false;
  }
  return true;
}

/** Whether a limit is near: from nine tenths of it, said before it is reached. */
export function limitIsNear(used: number, max: number): boolean {
  return max > 0 && used >= Math.floor(max * 0.9);
}
