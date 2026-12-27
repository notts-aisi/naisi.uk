import { richTextProblem, type RichTextProblem, type RichTextRules } from "./cleanRichText";

/**
 * A SAVE WITH A PART LONGER THAN THE SITE DRAWS IS REFUSED, with a line that
 * says which part and by how much.
 *
 * `cleanRichText` draws nothing for a rich text block over its bounds (a
 * length, a number of elements open at once, a number of images). So every
 * place that writes rich text blocks to the store asks these first, with the
 * list the blocks will be drawn with (both, when a page and an email draw
 * them), and writes nothing when one fails. The editors ask before they write
 * to the store; the routes ask before they write, and answer 400 with the
 * same line. `tests/rich-text-writers.test.mjs` holds that every writer asks.
 *
 * Pure: no store, no clock. The same in the browser and on the server.
 */

/** A rich text block in a list that the cleaner would not draw, and where it is. */
export type RichTextBlockProblem = {
  /** Its place in the list, counted from 0. */
  index: number;
  /** Its place among the list's rich text blocks, counted from 1 as an author counts them. */
  textBlock: number;
  problem: RichTextProblem;
};

function isRichTextBlock(block: unknown): block is { type: "richText"; html: string } {
  if (typeof block !== "object" || block === null) return false;
  const { type, html } = block as { type?: unknown; html?: unknown };
  return type === "richText" && typeof html === "string";
}

/**
 * The first rich text block in a list that `cleanRichText` would refuse under
 * `rules`, or null when every one is drawn. Any other kind of block is passed
 * over, and is not counted.
 */
export function firstRichTextProblem(
  blocks: readonly unknown[],
  rules: RichTextRules | readonly RichTextRules[],
): RichTextBlockProblem | null {
  let textBlock = 0;
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (!isRichTextBlock(block)) continue;
    textBlock += 1;
    const problem = richTextProblem(block.html, rules);
    if (problem) return { index, textBlock, problem };
  }
  return null;
}

/**
 * What staff are shown where a stored part too long to draw would have been:
 * on a page (`PartTooLongNote`) and in an email preview (`BlockRenderer`'s
 * `staffPreview`). Never in a real send, never to anybody else.
 */
export const PART_TOO_LONG_TO_SHOW = "This part is too long to show. Edit it to split it up.";

/** How an editor that names no block of its own names one: "Text block 2". */
export function textBlockPart(textBlock: number): string {
  return `Text block ${textBlock}`;
}

const GROUPED = new Intl.NumberFormat("en-GB");

/** "1 character", "1,234 characters". */
function characters(count: number): string {
  return count === 1 ? "1 character" : `${GROUPED.format(count)} characters`;
}

/** The line a refused save shows, for the part named `part`. */
export function richTextProblemLine(part: string, problem: RichTextProblem): string {
  switch (problem.kind) {
    case "too-long":
      return `${part} is too long by ${characters(problem.over)}. Shorten it, or split it into two parts.`;
    case "too-deep":
      return `${part} has lists or quotes nested too deeply to save. Flatten it.`;
    case "too-many-images":
      return `${part} holds too many pictures to save. Split it into two parts.`;
  }
}

/**
 * The line that refuses a save of these blocks, or null when every rich text
 * block in them is drawn. The part is named by `name`, or as "Text block k"
 * when the editor names no block of its own.
 */
export function richTextSaveRefusal(
  blocks: readonly unknown[],
  rules: RichTextRules | readonly RichTextRules[],
  name: (found: RichTextBlockProblem) => string = (found) => textBlockPart(found.textBlock),
): string | null {
  const found = firstRichTextProblem(blocks, rules);
  return found ? richTextProblemLine(name(found), found.problem) : null;
}
