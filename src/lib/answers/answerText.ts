/**
 * HOW AN APPLICANT'S ANSWER IS READ BEFORE IT IS DRAWN.
 *
 * An answer is stored as the plain text the applicant typed, and it is shown
 * as plain text. Two marks in it are formatted, and nothing else ever is:
 *
 *  - a line that begins `- ` (a hyphen and a space) is a bullet;
 *  - `**words**` is bold.
 *
 * No links, no headings, no italics, no nested lists, no HTML, and never
 * maths: a `$` in an answer is a dollar sign. `answerBlocks` turns the text
 * into a small structure (paragraphs, bullet lists, runs of plain and bold
 * text) and `src/components/answers/AnswerText.tsx` draws that structure as
 * React text nodes. Nothing here builds markup, so nothing an applicant types
 * can become any.
 *
 * ## The rules
 *
 * LINES. Line endings are read as one: `\r\n`, `\r` and `\n`. A line made
 * only of white space is a blank line, and a blank line ends a paragraph.
 * The lines of one paragraph keep their line breaks (the drawing keeps white
 * space as typed, as `MemberText` does).
 *
 * BULLETS. A line that begins with exactly a hyphen and a space, with
 * something after them, is a bullet, and the text after the space is the
 * item. Bullets one after another are one list, and a blank line between two
 * bullets does not split it. Any other line ends the list. A lone `-`, `- `
 * with nothing after it, `-word`, a dash that is not a hyphen and an indented
 * `  - ` are all plain text: a list is one level deep.
 *
 * BOLD. `**` opens bold when it starts a word (it is at the start of the
 * line, or after a character that is not a letter or a digit) and the
 * character after it is not white space. The first `**` after that which
 * follows a character that is not white space, and ends a word (the end of
 * the line, or a character that is not a letter or a digit), closes it. What
 * is between must hold at least one character that is neither white space
 * nor a star. Bold never runs from one line to the next. A `**` that opens
 * nothing or closes nothing stays as two stars, so `2**10`, `** loose **`,
 * `**` on its own and `****` all read as the text they are.
 *
 * ## How it is read
 *
 * One pass over each line. The search for a closing mark is never repeated
 * over the same stretch: when a line has no closing mark after an opening
 * one, nothing later on that line can be bold either, so the rest of the line
 * is taken as plain text at once. A very long answer costs time in proportion
 * to its length whatever it holds.
 *
 * Pure, with no import: the same function runs on the server, in the browser
 * and in a test.
 */

/** A stretch of an answer, drawn as a text node: in bold, or not. */
export type AnswerRun = { text: string; bold: boolean };

export type AnswerBlock =
  /** Lines of text. A line break inside the paragraph is a `"\n"` in a plain run. */
  | { kind: "paragraph"; runs: AnswerRun[] }
  /** A bulleted list, one entry per line that began `- `. */
  | { kind: "bullets"; items: AnswerRun[][] };

/** What begins a bullet: a hyphen and one space. */
export const BULLET_MARK = "- ";

/** What opens and closes bold. */
export const BOLD_MARK = "**";

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch);

/** A letter or a digit, in any alphabet. A mark of bold never sits inside a word. */
const isWordChar = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

/** Adds a run, joining it to the one before when both are plain or both bold. */
function pushRun(runs: AnswerRun[], text: string, bold: boolean): void {
  if (text === "") return;
  const last = runs[runs.length - 1];
  if (last && last.bold === bold) last.text += text;
  else runs.push({ text, bold });
}

/** One line as its runs of plain and bold text. */
export function lineRuns(line: string): AnswerRun[] {
  const runs: AnswerRun[] = [];
  let plainFrom = 0;
  let at = 0;
  while (at < line.length) {
    const open = line.indexOf(BOLD_MARK, at);
    if (open === -1) break;
    const first = open + BOLD_MARK.length;
    const opens = (open === 0 || !isWordChar(line[open - 1])) && first < line.length && !isSpace(line[first]);
    if (!opens) {
      at = open + 1;
      continue;
    }
    // The first character inside that is neither white space nor a star.
    let word = first;
    while (word < line.length && (line[word] === "*" || isSpace(line[word]))) word += 1;
    // Nothing after this can be bold: no later mark has a word to hold.
    if (word >= line.length) break;
    let close = line.indexOf(BOLD_MARK, word + 1);
    while (
      close !== -1 &&
      (isSpace(line[close - 1]) || isWordChar(line[close + BOLD_MARK.length]))
    ) {
      close = line.indexOf(BOLD_MARK, close + 1);
    }
    // No mark closes this one, and none could close a later one either.
    if (close === -1) break;
    pushRun(runs, line.slice(plainFrom, open), false);
    pushRun(runs, line.slice(first, close), true);
    at = close + BOLD_MARK.length;
    plainFrom = at;
  }
  pushRun(runs, line.slice(plainFrom), false);
  return runs;
}

/** The item a line holds when it is a bullet, or null when it is not one. */
function bulletItem(line: string): string | null {
  if (!line.startsWith(BULLET_MARK)) return null;
  const item = line.slice(BULLET_MARK.length).trim();
  return item === "" ? null : item;
}

const isBlank = (line: string): boolean => line.trim() === "";

/**
 * An answer as the blocks it is drawn from, in order. No block is empty, two
 * paragraphs are never next to each other without a blank line between them
 * in the text, and two lists are never next to each other at all.
 */
export function answerBlocks(text: string): AnswerBlock[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: AnswerBlock[] = [];
  let paragraph: string[] = [];
  let items: AnswerRun[][] = [];

  const endParagraph = () => {
    if (paragraph.length === 0) return;
    const runs: AnswerRun[] = [];
    paragraph.forEach((line, index) => {
      if (index > 0) pushRun(runs, "\n", false);
      for (const run of lineRuns(line)) pushRun(runs, run.text, run.bold);
    });
    blocks.push({ kind: "paragraph", runs });
    paragraph = [];
  };
  const endList = () => {
    if (items.length === 0) return;
    blocks.push({ kind: "bullets", items });
    items = [];
  };

  for (const line of lines) {
    if (isBlank(line)) {
      // A blank line ends a paragraph. A list carries on if a bullet comes next.
      endParagraph();
      continue;
    }
    const item = bulletItem(line);
    if (item !== null) {
      endParagraph();
      items.push(lineRuns(item));
    } else {
      endList();
      paragraph.push(line);
    }
  }
  endParagraph();
  endList();
  return blocks;
}
