import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { canonicalRuns, proseChars, runsText, safeLinkUrl, sanitizeProse, sanitizeRuns, type Prose, type ProseItem, type Run, type TableCell } from "../weekBlocks/prose";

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
 * `measureProse`, `measureRuns`, `capsFor` and `refusedBy` say how much of
 * each limit some words use, and which limit a change would go past, so the
 * editor can stop taking more at a limit, and say so, rather than lose words
 * at the Save.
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

/**
 * A table's rows of cells, laid out as the table draws them: a cell that
 * spans columns or rows keeps its words in its first place, and every other
 * place it covers is an empty cell, so no word moves to another column. Rows
 * are as wide as the widest.
 */
function tableRowsOf(table: EditorNode): TableCell[][] {
  const grid: (TableCell | undefined)[][] = [];
  const span = (value: unknown) => (typeof value === "number" && value > 1 ? Math.floor(value) : 1);
  const rows = (table.content ?? []).filter((child) => child.type === "tableRow");
  rows.forEach((tableRow, r) => {
    grid[r] ??= [];
    let c = 0;
    for (const cell of tableRow.content ?? []) {
      if (cell.type !== "tableCell" && cell.type !== "tableHeader") continue;
      while (grid[r][c] !== undefined) c += 1;
      const across = span(cell.attrs?.colspan);
      const down = Math.min(span(cell.attrs?.rowspan), rows.length - r);
      for (let dr = 0; dr < down; dr += 1) {
        grid[r + dr] ??= [];
        for (let dc = 0; dc < across; dc += 1) grid[r + dr][c + dc] = dr === 0 && dc === 0 ? { runs: lineOf(cell) } : { runs: [] };
      }
      c += across;
    }
  });
  // Counted in a loop, never spread into a call: a pasted table may have more rows than a call takes arguments.
  const width = grid.reduce((most, cells) => Math.max(most, cells.length), 0);
  return grid.map((cells) => Array.from({ length: width }, (_, i) => cells[i] ?? { runs: [] }));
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
      const rows = tableRowsOf(node);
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
      m.columns = p.rows.reduce((most, r) => Math.max(most, r.cells.length), Math.max(m.columns, p.header.length));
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

/** The limit a change would go past, and by how much: the words over it, and the most it holds. */
export type Refusal = { limit: keyof ProseMeasure; count: number; max: number };

/**
 * The limit a change goes past, or null when the editor takes it: it takes a
 * change when the words after it are inside every limit, and otherwise only
 * when nothing already past its limit grew (so words over a limit can always
 * be cut, never added to).
 */
export function refusedBy(before: ProseMeasure, after: ProseMeasure, caps: ProseMeasure): Refusal | null {
  for (const key of Object.keys(caps) as (keyof ProseMeasure)[]) {
    if (after[key] > caps[key] && after[key] > before[key]) return { limit: key, count: after[key], max: caps[key] };
  }
  return null;
}

/** Whether the editor takes a change (`refusedBy` finds no limit it goes past). */
export function takesChange(before: ProseMeasure, after: ProseMeasure, caps: ProseMeasure): boolean {
  return refusedBy(before, after, caps) === null;
}

/**
 * Why an address typed for a link is not one, or null when the reader of
 * weeks keeps it (`safeLinkUrl`): it does not start https:// or mailto:
 * (`scheme`), it is longer than a link holds (`long`), or it cannot be one
 * for another reason, a user name in it or no site (`other`).
 */
export function whyNotALink(raw: string): "scheme" | "long" | "other" | null {
  if (safeLinkUrl(raw)) return null;
  const typed = raw.trim();
  if (!/^(?:https:\/\/|mailto:)/i.test(typed)) return "scheme";
  if (typed.length > L.linkUrl) return "long";
  return "other";
}

/** Whether a limit is near: from nine tenths of it, said before it is reached. */
export function limitIsNear(used: number, max: number): boolean {
  return max > 0 && used >= Math.floor(max * 0.9);
}
