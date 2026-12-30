import { GUIDE_LIMITS as G } from "../guide/limits";
import type { GuideSection } from "../guide/model";
import { proseChars, sanitizeProse, type Prose } from "../weekBlocks/prose";
import { capsFor, measureProse, proseFromEditor, proseToEditor, type EditorNode } from "./proseDoc";

/**
 * A COURSE PAGE'S WORDS AND THE TEXT EDITOR'S DOCUMENT, BOTH WAYS: Start
 * here's opening and its sections, typed as ONE text editor where a heading
 * starts each section (`StartHereWords`). The sibling of `./proseDoc.ts`,
 * whose document holds a week's words and no heading; this one holds the
 * same words and a heading of two levels, and nothing else.
 *
 *  - `startHereToEditor`: the opening and the sections as stored, as the
 *    editor's document. The opening's paragraphs first, then for each section
 *    its heading (level 2 or 3) and the words under it.
 *  - `startHereFromEditor`: the editor's document read back. Everything
 *    before the first heading is the opening; each heading and the words
 *    under it, up to the next heading, a section. A heading's words are
 *    plain (no bold, no link), one line. Nothing is cut.
 *  - `startHereOut`: what leaves the editor for the page's store: read back,
 *    each part's words canonical through the reader of weeks.
 *
 * A heading made "Plain words" is a paragraph again, so its words join the
 * section above (or the opening, when it was the first heading). A heading
 * with no words yet is kept as a section with no heading, so the check at
 * Save says so rather than its words going quietly.
 *
 * NEVER MARKUP: both sides are data. Pure, with no import of the editor or the
 * browser; tested alone. The limits a course page holds to while it is typed
 * are `measurePage` and `PAGE_CAPS` below; the check at Save is the guide
 * model's own (`startHereProblems`).
 */

/** What the one text editor of Start here types: its opening and its sections. The title and the credit line are not in it. */
export type StartHerePage = { lead: Prose; sections: GuideSection[] };

/** The levels a course page's heading takes: Heading and Smaller heading. */
export type HeadingLevel = 2 | 3;

/** No cut: the limits stop the words growing past them while they are typed, and the check at Save says so. */
const NO_CUT = Number.MAX_SAFE_INTEGER;

/** Some words as the editor's nodes: none for no words (the week converter's empty paragraph is for a field alone). */
function nodesOf(prose: Prose): EditorNode[] {
  return prose.length === 0 ? [] : (proseToEditor(prose).content ?? []);
}

/** A section's heading as the editor's node: its words as one text, no marks. */
function headingNode(section: GuideSection): EditorNode {
  const attrs = { level: section.level === 3 ? 3 : 2 };
  return section.heading ? { type: "heading", attrs, content: [{ type: "text", text: section.heading }] } : { type: "heading", attrs };
}

/** Start here's opening and sections as the editor's document. Nothing written is one empty paragraph. */
export function startHereToEditor(page: StartHerePage): EditorNode {
  const content: EditorNode[] = [...nodesOf(page.lead)];
  for (const section of page.sections) content.push(headingNode(section), ...nodesOf(section.body));
  return { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] };
}

/** Every text under a node, joined: a heading's words, plain. */
function textUnder(node: EditorNode): string {
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(textUnder).join("");
}

/** A heading's words as one plain line. */
function headingWords(node: EditorNode): string {
  return textUnder(node).replace(/\s+/g, " ").trim();
}

/** The editor's document read back as Start here's opening and sections: canonical lines, nothing cut. */
export function startHereFromEditor(doc: EditorNode): StartHerePage {
  const lead: EditorNode[] = [];
  const sections: Array<{ heading: string; level: HeadingLevel; nodes: EditorNode[] }> = [];
  for (const node of doc.content ?? []) {
    if (node.type === "heading") {
      sections.push({ heading: headingWords(node), level: node.attrs?.level === 3 ? 3 : 2, nodes: [] });
      continue;
    }
    (sections.length > 0 ? sections[sections.length - 1].nodes : lead).push(node);
  }
  return {
    lead: proseFromEditor({ type: "doc", content: lead }),
    sections: sections.map((section) => ({ heading: section.heading, level: section.level, body: proseFromEditor({ type: "doc", content: section.nodes }) })),
  };
}

/** What leaves the editor for the page's store: read back, each part's words canonical through the reader of weeks. */
export function startHereOut(doc: EditorNode): StartHerePage {
  const page = startHereFromEditor(doc);
  return {
    lead: sanitizeProse(page.lead, NO_CUT),
    sections: page.sections.map((section) => ({ heading: section.heading, level: section.level, body: sanitizeProse(section.body, NO_CUT) })),
  };
}

/**
 * Pasted words as they land when the cursor is in a heading: a paste's first
 * paragraph joins the heading's line, and a heading's words are plain, so
 * that paragraph's bold, italic and links are taken off here, at the paste,
 * and the rest is as it was. `plain` says whether anything was taken off.
 */
export function plainHeadingStart(into: Prose): { into: Prose; plain: boolean } {
  const first = into[0];
  if (!first || first.type !== "p" || !first.runs.some((run) => run.bold || run.italic || run.href)) return { into, plain: false };
  return { into: [{ type: "p", runs: first.runs.map((run) => ({ text: run.text })) }, ...into.slice(1)], plain: true };
}

/**
 * Some pasted words as the piece a paste puts in: the words before the first
 * heading where the cursor is, then each heading the paste found as a
 * Heading (the reading keeps no level, so every one is level 2), with its
 * words under it.
 */
export function pastedPageDoc(into: Prose, texts: ReadonlyArray<{ heading: string; body: Prose }>): EditorNode {
  const content: EditorNode[] = [...nodesOf(into)];
  for (const text of texts) content.push(headingNode({ heading: text.heading, level: 2, body: [] }), ...nodesOf(text.body));
  return { type: "doc", content };
}

// ---------------------------------------------------------------------------
// Limits while typing
// ---------------------------------------------------------------------------

/**
 * How much of each limit a course page uses: Start here's own (sections, a
 * heading's characters, the opening's, the longest section's, all of them)
 * and, inside each part, the week's own caps on words (`capsFor`), as the
 * guide's limits say ("Everything inside a section's text keeps the week's
 * own caps").
 */
export type PageMeasure = {
  sections: number;
  headingChars: number;
  leadChars: number;
  sectionChars: number;
  totalChars: number;
  blocks: number;
  listItems: number;
  columns: number;
  rows: number;
  cellChars: number;
  runs: number;
  codeChars: number;
};

/** The limits the page holds to while it is typed. */
export const PAGE_CAPS: PageMeasure = (() => {
  const week = capsFor(G.sectionChars);
  return {
    sections: G.maxSections,
    headingChars: G.heading,
    leadChars: G.leadChars,
    sectionChars: G.sectionChars,
    totalChars: G.startHereChars,
    blocks: week.blocks,
    listItems: week.listItems,
    columns: week.columns,
    rows: week.rows,
    cellChars: week.cellChars,
    runs: week.runs,
    codeChars: week.codeChars,
  };
})();

/** How much of each limit Start here's opening and sections use. */
export function measurePage(page: StartHerePage): PageMeasure {
  const m: PageMeasure = {
    sections: page.sections.length,
    headingChars: 0,
    leadChars: proseChars(page.lead),
    sectionChars: 0,
    totalChars: proseChars(page.lead),
    blocks: 0,
    listItems: 0,
    columns: 0,
    rows: 0,
    cellChars: 0,
    runs: 0,
    codeChars: 0,
  };
  const inside = (prose: Prose) => {
    const each = measureProse(prose);
    m.blocks = Math.max(m.blocks, each.blocks);
    m.listItems = Math.max(m.listItems, each.listItems);
    m.columns = Math.max(m.columns, each.columns);
    m.rows = Math.max(m.rows, each.rows);
    m.cellChars = Math.max(m.cellChars, each.cellChars);
    m.runs = Math.max(m.runs, each.runs);
    m.codeChars = Math.max(m.codeChars, each.codeChars);
  };
  inside(page.lead);
  for (const section of page.sections) {
    m.headingChars = Math.max(m.headingChars, section.heading.length);
    const chars = proseChars(section.body);
    m.sectionChars = Math.max(m.sectionChars, chars);
    m.totalChars += chars;
    inside(section.body);
  }
  return m;
}

/** The limit a change would go past on a course page, and by how much. */
export type PageRefusal = { limit: keyof PageMeasure; count: number; max: number };

/**
 * The limit a change goes past, or null when the editor takes it: taken when
 * the page after it is inside every limit, and otherwise only when nothing
 * already past its limit grew (so words over a limit can always be cut).
 */
export function pageRefusedBy(before: PageMeasure, after: PageMeasure, caps: PageMeasure = PAGE_CAPS): PageRefusal | null {
  for (const key of Object.keys(caps) as (keyof PageMeasure)[]) {
    if (after[key] > caps[key] && after[key] > before[key]) return { limit: key, count: after[key], max: caps[key] };
  }
  return null;
}
