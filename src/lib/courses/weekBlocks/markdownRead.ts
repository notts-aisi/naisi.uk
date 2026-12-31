import { marked, type Token, type Tokens } from "marked";
import { WEEK_BLOCK_LIMITS as L } from "./limits";
import {
  type AnswerBox,
  type Case,
  type CaseGroup,
  type CasesBlock,
  type ChecklistBlock,
  type ChooseOneBlock,
  type ContentNoteBlock,
  type FillInBlock,
  type GivenBy,
  type GoFurtherBlock,
  type GoFurtherItem,
  type HandsOnBlock,
  type InTheSessionBlock,
  type LinkBoxBlock,
  type OutcomesBlock,
  type Pack,
  type PartBlock,
  type PartChild,
  type ReflectionBlock,
  type SourceBlock,
  type SourceFields,
  type SourceKind,
  type TableBlock,
  type TaskBlock,
  type TaskCloses,
  type TextBlock,
  type ThisWeekBlock,
  type ThisWeekRow,
  type TopBlock,
  type When,
  type WeekBlock,
  type WordRange,
  type WrittenAnswerBlock,
  wordRangeProblem,
} from "./model";
import { SESSION_MARKS, dueLineWhen, isMarkAttempt, isSessionMarkAttempt } from "./markdownWrite";
import { withSwitchesSet } from "../pairs/model";
import { canonicalRuns, runsText, safeLinkUrl, safeSourceUrl, type CodeEnds, type Prose, type Run, type TableCell } from "./prose";
import { choiceBlocks, type ChooserRule } from "./whoChooses";
import { rangeIn } from "./wordRule";

/**
 * READING A WEEK'S MARKDOWN INTO BLOCKS. The contract is
 * `docs/course-weeks.md`: the fellow guide's own export as it is (a title
 * line, "This week" and its table, "Why this week" and "After this week you
 * can:", "Before the session (time)", parts with their times in brackets,
 * numbered sources that start with a bold kind, a bold "Reflect" and its
 * bullets, tables of packs, the written answer's part, "Your case study" and
 * its table, "In the session", "Where to go next", "Go further" and the
 * hands-on route), and the same with ids written in, which is what
 * `markdownWrite.ts` writes.
 *
 * What it gives back is blocks with the ids the Markdown carried and "" for
 * an id it did not (`merge.ts` keeps the stored ones and mints the rest),
 * the title and week number from the first line, what it had to leave out,
 * and why a part could not be read at all. Nothing is guessed silently: what
 * it cannot place is said.
 *
 * Server side only: the loader's route reads a paste with it. `marked` reads
 * Markdown's own grammar; which line is a source and which a prompt is this
 * file.
 */

export type ParsedWeek = {
  /** The week's title from its first line, without "Week 3:". */
  title: string;
  /** The number in "Week 3:", or null when the first line has none. */
  weekNumber: number | null;
  blocks: WeekBlock[];
  /** Why a part of the Markdown could not be read. Any one stops a save. */
  problems: string[];
  /** What was left out on purpose, said so the person can check it. */
  leftOut: string[];
  /** The numbers of the parts whose packs were read from a table (the guide's shape). */
  packTables: number[];
  /**
   * What the Markdown says written work is due by on the day before the
   * session: "12:00" for "by noon", "" for "by the end of the day", null
   * when it says neither. The loader holds it against the course's setting.
   */
  dayBeforeSaid: string | null;
  /**
   * Why each Choose one and Cases block reads as given out or picked, by
   * place (`choiceBlocks` in `./whoChooses.ts`): the rule that set its
   * `givenBy`, for the check to name.
   */
  choices: Array<ChooserRule | null>;
};

// ---------------------------------------------------------------------------
// Inline text: tokens to runs
// ---------------------------------------------------------------------------

/**
 * A run as read, before it is made canonical: it may hold line breaks, and
 * remembers an escaped character and a link the site will not draw.
 */
type RawRun = Run & { literal?: true; refused?: string };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: String.fromCharCode(0x2013),
  mdash: String.fromCharCode(0x2014),
  hellip: String.fromCharCode(0x2026),
  lsquo: String.fromCharCode(0x2018),
  rsquo: String.fromCharCode(0x2019),
  ldquo: String.fromCharCode(0x201c),
  rdquo: String.fromCharCode(0x201d),
  pound: String.fromCharCode(0x00a3),
  euro: String.fromCharCode(0x20ac),
  copy: String.fromCharCode(0x00a9),
  frac14: String.fromCharCode(0x00bc),
  frac12: String.fromCharCode(0x00bd),
  frac34: String.fromCharCode(0x00be),
};

/** HTML character references in text, read as the characters they stand for. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z0-9]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

type Marks = { bold?: true; italic?: true; href?: string };

/** What was left out while reading inline text: pictures, and links that are not https or mailto. */
type InlineCounts = { images: number; refused: string[] };

function inlineRuns(tokens: readonly Token[] | undefined, marks: Marks, counts: InlineCounts): RawRun[] {
  const out: RawRun[] = [];
  for (const token of tokens ?? []) {
    switch (token.type) {
      case "text": {
        const t = token as Tokens.Text;
        if (t.tokens && t.tokens.length > 0) out.push(...inlineRuns(t.tokens, marks, counts));
        else out.push({ ...marks, text: decodeEntities(t.text) });
        break;
      }
      case "escape":
        out.push({ ...marks, text: (token as Tokens.Escape).text, literal: true });
        break;
      case "strong":
        out.push(...inlineRuns((token as Tokens.Strong).tokens, { ...marks, bold: true }, counts));
        break;
      case "em":
        out.push(...inlineRuns((token as Tokens.Em).tokens, { ...marks, italic: true }, counts));
        break;
      case "del":
        out.push(...inlineRuns((token as Tokens.Del).tokens, marks, counts));
        break;
      case "codespan":
        // Inline code keeps its backticks as text: nothing on the page is code to run.
        out.push({ ...marks, text: `\`${decodeEntities((token as Tokens.Codespan).text)}\``, literal: true });
        break;
      case "br":
        out.push({ ...marks, text: "\n" });
        break;
      case "link": {
        const link = token as Tokens.Link;
        // A bare address in running text stays text: only "[words](address)"
        // and "<address>" are links, so a line reads back as it was written.
        const written = link.raw.startsWith("[") || link.raw.startsWith("<");
        const href = written ? safeLinkUrl(link.href) : null;
        if (href) out.push(...inlineRuns(link.tokens, { ...marks, href }, counts));
        else if (written) {
          // Its words stay; the link does not. Said, so it can be fixed.
          counts.refused.push(link.href);
          out.push(...inlineRuns(link.tokens, marks, counts).map((run) => ({ ...run, refused: link.href })));
        } else out.push({ ...marks, text: link.raw, literal: true });
        break;
      }
      case "image":
        counts.images += 1;
        break;
      case "html": {
        const html = (token as Tokens.HTML).raw;
        if (/^<br\s*\/?>$/i.test(html.trim())) out.push({ ...marks, text: "\n" });
        break;
      }
      default:
        if ("text" in token && typeof token.text === "string") out.push({ ...marks, text: decodeEntities(token.text) });
    }
  }
  return out;
}

/** Runs split at their line breaks, one list of runs per line. */
function splitLines(runs: readonly RawRun[]): RawRun[][] {
  const lines: RawRun[][] = [[]];
  for (const run of runs) {
    const parts = run.text.split("\n");
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ ...run, text: part });
    });
  }
  return lines;
}

/** Lines joined back into one line, a space where each break was. */
function joinLines(lines: readonly RawRun[][]): RawRun[] {
  return lines.flatMap((l, i) => (i > 0 ? [{ text: " " }, ...l] : l));
}

/**
 * THE MARKS AT THE END OF A LINE: tokens in braces that sit where a block's
 * id sits, in either order, never inside its words. Two kinds, each at most
 * once: the id, "{#src-abc123}", and the minutes, "{25 min}" (a whole number
 * of minutes, the only way the Markdown carries a block's minutes). Every
 * other brace is words, as it always was ("$x^{2}$", "one of {A, B}"): only
 * braces plainly meant as a mark and not one (`isMarkAttempt`, "{25}",
 * "{25 mins}", "{#a b}", a second id) are a slip, and so is a mark's shape
 * anywhere but at the end ("{#src-1} · 20 minutes"). "Copy as Markdown"
 * escapes ("\{") any brace of a week's words a mark could be read from.
 */
const GROUP_AT_END = /\{([^{}\n]*)\}\s*$/;
const ID_MARK = /^#([A-Za-z0-9][A-Za-z0-9_-]*)$/;
const MINUTES_MARK = /^(\d{1,3}) min$/;
/** A mark's shape inside a line's words: an id's "{#…}", a time's "{25 min…}". */
const MARK_SHAPED = /\{\s*(?:#|\d{1,4}\s*min)[^{}\n]*\}?/i;

/** In the session's switches, as its line's marks set them: a key only for a switch the line carries. */
type SessionSwitchMarks = { pairs?: boolean; laptop?: boolean };

type LineMarks = {
  id: string;
  minutes: number | null;
  /** In the session's switches ("{in pairs}", "{no laptops}"), read only on In the session's own line (`lineMarks`). */
  switches: SessionSwitchMarks;
  /** The line without its marks (and without braces that were plainly meant as one). */
  runs: RawRun[];
  /** The first braces on the line plainly meant as a mark that are not one, at its end or anywhere else; null when none. */
  slip: string | null;
  /** The slip is braces meant as one of In the session's switches (only on its own line). */
  slipIsSwitch: boolean;
  /** The slip is one of In the session's switches said a second time: which, and whether the same way both times. */
  twice: { key: "pairs" | "laptop"; same: boolean } | null;
};

/**
 * The marks at the end of a line, the line without them, and the first slip:
 * braces at its end plainly meant as a mark and not one (or a second id or
 * time), or a mark's shape anywhere else on it. Braces that are words stay
 * words. Never an escaped brace, and never a link's words. A time is a token
 * of its own (after a space, or opening the run); an id may close up to the
 * words before it, as it always could.
 */
function takeMarks(lineRuns: readonly RawRun[], session = false): LineMarks {
  const runs = [...lineRuns];
  let id = "";
  let minutes: number | null = null;
  const switches: SessionSwitchMarks = {};
  let slip: string | null = null;
  let slipIsSwitch = false;
  let twice: LineMarks["twice"] = null;
  for (;;) {
    const last = runs[runs.length - 1];
    if (!last || last.literal || last.href) break;
    const found = GROUP_AT_END.exec(last.text);
    if (!found) break;
    const before = last.text.slice(0, found.index);
    const token = before === "" || /\s$/.test(before);
    const inner = found[1];
    const idMark = ID_MARK.exec(inner);
    const minutesMark = token ? MINUTES_MARK.exec(inner) : null;
    // In the session's switches, on its own line only: each once, in the reader's exact words.
    const switchMark = session && token && Object.hasOwn(SESSION_MARKS, inner) ? SESSION_MARKS[inner] : null;
    const switchSlip = session && token && !switchMark && isSessionMarkAttempt(inner);
    if (idMark && !id) id = idMark[1];
    else if (minutesMark && minutes === null) minutes = Number(minutesMark[1]);
    else if (switchMark && switches[switchMark.key] === undefined) switches[switchMark.key] = switchMark.on;
    else if (switchMark || switchSlip) {
      if (slip === null) {
        slipIsSwitch = true;
        // A switch the line already took, said again.
        if (switchMark) twice = { key: switchMark.key, same: switches[switchMark.key] === switchMark.on };
      }
      slip ??= found[0].trim();
    } else if (idMark || minutesMark || /^\s*#/.test(inner) || (token && isMarkAttempt(inner))) slip ??= found[0].trim();
    else break;
    runs[runs.length - 1] = { ...last, text: before.replace(/\s+$/, "") };
  }
  const inWords = runs.find((run) => !run.literal && !run.href && MARK_SHAPED.test(run.text));
  if (inWords) slip ??= (MARK_SHAPED.exec(inWords.text) as RegExpExecArray)[0];
  return { id, minutes, switches, runs, slip, slipIsSwitch, twice };
}

/**
 * A LINE'S MARKS, In the session's switches among them on In the session's
 * own line ("## In the session" at the top, "**In the session**" in a
 * section): there "{in pairs}", "{not in pairs}", "{laptops}" and "{no
 * laptops}" are marks, beside its minutes and its id in any order, and
 * braces plainly meant as one of them and not one ("{pairs}", "{In pairs}")
 * are a slip. On every other line those braces are words, as they always
 * were, and a line with braces that are none of these is no In the session
 * line, as it never was.
 */
function lineMarks(lineRuns: readonly RawRun[]): LineMarks {
  const session = takeMarks(lineRuns, true);
  return /^in the session$/i.test(lineText(session.runs).replace(/[:.]\s*$/, "").trim()) ? session : takeMarks(lineRuns);
}

/** The id written at the end of a line, if one is, and the line without its marks. */
function takeId(lineRuns: readonly RawRun[]): { id: string; runs: RawRun[] } {
  const { id, runs } = takeMarks(lineRuns);
  return { id, runs };
}

/** A line of runs, canonical. */
/**
 * Runs as one canonical line. Never cut: a line longer than its field's cap
 * is named by the check (`weekBlocksProblems`), so nothing a person wrote
 * goes missing without a word.
 */
function line(runs: readonly RawRun[]): Run[] {
  return canonicalRuns(runs, Number.MAX_SAFE_INTEGER);
}

function lineText(runs: readonly RawRun[]): string {
  return runsText(line(runs));
}

/** The runs of some tokens (a paragraph's, a cell's), as one line. */
function tokensLine(tokens: readonly Token[] | undefined, counts: InlineCounts): RawRun[] {
  return joinLines(splitLines(inlineRuns(tokens, {}, counts)));
}

/** A list item's first line, its marks (its id, and its minutes when it has them), and the lines after it (nested lists left out). */
function readItem(item: Tokens.ListItem, counts: InlineCounts): { id: string; minutes: number | null; first: RawRun[]; rest: RawRun[][] } {
  const lines: RawRun[][] = [];
  for (const token of item.tokens) {
    if (token.type === "text" || token.type === "paragraph") lines.push(...splitLines(inlineRuns((token as Tokens.Text).tokens, {}, counts)));
  }
  const { id, minutes, runs } = takeMarks(lines[0] ?? []);
  return { id, minutes, first: runs, rest: lines.slice(1).filter((l) => lineText(l) !== "") };
}

/** Runs with their first `n` characters taken off. */
function dropChars(runs: readonly RawRun[], n: number): RawRun[] {
  const out: RawRun[] = [];
  let left = n;
  for (const run of runs) {
    if (left <= 0) out.push(run);
    else if (run.text.length <= left) left -= run.text.length;
    else {
      out.push({ ...run, text: run.text.slice(left) });
      left = 0;
    }
  }
  return out;
}

/** Runs cut at character `n`: the runs before it and the runs from it on. */
function cutAt(runs: readonly RawRun[], n: number): [RawRun[], RawRun[]] {
  const before: RawRun[] = [];
  const after: RawRun[] = [];
  let at = 0;
  for (const run of runs) {
    const end = at + run.text.length;
    if (end <= n) before.push(run);
    else if (at >= n) after.push(run);
    else {
      before.push({ ...run, text: run.text.slice(0, n - at) });
      after.push({ ...run, text: run.text.slice(n - at) });
    }
    at = end;
  }
  return [before, after];
}

/** The plain text of runs, as written (no folding), to find a position in. */
function rawText(runs: readonly RawRun[]): string {
  return runs.map((run) => run.text).join("");
}

/** Runs with their leading spaces taken off. */
function trimStart(runs: readonly RawRun[]): RawRun[] {
  const text = rawText(runs);
  return dropChars(runs, text.length - text.trimStart().length);
}

/** The first letter of some runs made a capital ("the introduction ..." to "The introduction ..."). */
function capitalise(runs: readonly RawRun[]): RawRun[] {
  const out = trimStart(runs);
  if (out[0]) out[0] = { ...out[0], text: out[0].text.charAt(0).toUpperCase() + out[0].text.slice(1) };
  return out;
}

function capitaliseText(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Split runs at a separator string, keeping each side's marks. Links are never split. */
function splitRuns(runs: readonly RawRun[], separator: string): RawRun[][] {
  const out: RawRun[][] = [[]];
  for (const run of runs) {
    if (run.literal || run.href) {
      out[out.length - 1].push(run);
      continue;
    }
    const parts = run.text.split(separator);
    parts.forEach((part, i) => {
      if (i > 0) out.push([]);
      if (part) out[out.length - 1].push({ ...run, text: part });
    });
  }
  return out;
}

/**
 * Where the first sentence of some runs ends: the index of a full stop that
 * is followed by a space or the end, outside any link. -1 when there is none.
 */
function sentenceEnd(runs: readonly RawRun[]): number {
  let at = 0;
  for (const run of runs) {
    if (!run.href) {
      const found = /\.(?=\s|$)/.exec(run.text);
      if (found) return at + found.index;
    }
    at += run.text.length;
  }
  return -1;
}

/** How many links some runs hold. */
function runsLinksCount(runs: readonly RawRun[]): number {
  let n = 0;
  for (let i = 0; i < runs.length; i += 1) if (runs[i].href && runs[i].href !== runs[i - 1]?.href) n += 1;
  return n;
}

/** Does a link come before character `n`? */
function linkBefore(runs: readonly RawRun[], n: number): boolean {
  let at = 0;
  for (const run of runs) {
    if (at >= n) return false;
    if (run.href || run.refused) return true;
    at += run.text.length;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Words the reader recognises
// ---------------------------------------------------------------------------

/** A time: minutes, hours or days ("About 65 to 80 minutes", "About 2¼ hours", "An hour or more"). */
function isTime(text: string): boolean {
  return /\b(?:minutes?|mins?|hours?|hrs?|days?|weeks?)\b/i.test(text) && text.length <= L.partTime;
}

/** A word range a written answer can have ("250 to 350 words", "at least 200 words", "up to 300 words"; `rangeIn`). */
function wordsIn(text: string): WordRange | null {
  const found = rangeIn(text);
  return found && wordRangeProblem(found, L.maxAnswerWords) === null ? found : null;
}

/** "at least 200 words" or "up to 300 words" opening the words, alone or before a comma, semicolon or middle dot; or ending them after one. */
const ONE_END = String.raw`(?:at\s+least|up\s+to)\s+\d+\s*words?`;
const ONE_END_FIRST = new RegExp(String.raw`^(${ONE_END})(?:\s*[,;·]\s*(.*))?$`, "i");
const ONE_END_LAST = new RegExp(String.raw`^(.*?)\s*[,;·]\s*(${ONE_END})$`, "i");

/**
 * A word range a section's TIME says, which is also what makes words a time
 * where they name no minutes: "250 to 350 words" wherever it sits, as it
 * always was read. One end alone ("at least 200 words", "up to 300 words")
 * only where it is the whole of the words, or where what stands on the other
 * side of its comma, semicolon or middle dot is itself a time ("At least 200
 * words, about 30 minutes", "About 20 minutes; up to 300 words"), as a
 * section's time is written. So a line that names one end in a sentence
 * ("Write at least 200 words on the question below:", "At least 200 words,
 * about why the plan could fail") is never taken for a section's time, nor
 * for its answer's range: it stays the section's words. The answer's own
 * line keeps the free search (`labelledAnswer`).
 */
function timeWordsIn(text: string): WordRange | null {
  const found = wordsIn(text);
  if (!found || (found.min !== null && found.max !== null)) return found;
  const trimmed = text.trim();
  const first = ONE_END_FIRST.exec(trimmed);
  if (first && (first[2] === undefined || first[2].trim() === "" || isTime(first[2]))) return wordsIn(first[1]);
  const last = ONE_END_LAST.exec(trimmed);
  return last && isTime(last[1]) ? wordsIn(last[2]) : null;
}

/** A date as a source line writes it: a year, perhaps with a month. */
function isDate(text: string): boolean {
  return /^(?:(?:early|mid|late)\s+)?(?:[A-Z][a-z]+\.?\s+)?(?:19|20)\d{2}$/.test(text.trim());
}

/**
 * A sentence that starts with how long something takes ("22 minutes", "About
 * 2½ hours; the first 40 minutes ...", "Nearly 2 hours").
 */
const TIME_FIRST =
  /^(?:(?:about|nearly|around|roughly|under|over|at least|up to|less than|more than)\s+)?(?:\d[\d.,]*[¼½¾]?|[¼½¾]|an?|half an|one|two|three|four|five|ten)(?:\s*(?:to|or)\s*\d[\d.,]*[¼½¾]?)?\s*(?:minutes?|mins?|hours?|hrs?|days?)\b/i;

const KIND_WORDS: Array<[RegExp, SourceKind]> = [
  [/^watch or listen\b/i, "watchOrListen"],
  [/^watch or read\b/i, "watchOrRead"],
  [/^read\b/i, "read"],
  [/^watch\b/i, "watch"],
  [/^listen\b/i, "listen"],
  [/^explore\b/i, "explore"],
  [/^notebook\b/i, "notebook"],
];

/**
 * The kind a line opens with ("Read:", "Watch or listen:", "Listen, after
 * the session:"), how many characters that took, and a qualifier written
 * between the kind and its colon.
 */
function kindAt(text: string): { kind: SourceKind; length: number; qualifier: string } | null {
  const trimmed = text.trimStart();
  const lead = text.length - trimmed.length;
  for (const [pattern, kind] of KIND_WORDS) {
    const found = pattern.exec(trimmed);
    if (!found) continue;
    const after = /^(?:,\s*([^:]{1,60}))?\s*:\s*/.exec(trimmed.slice(found[0].length));
    if (!after) continue;
    return { kind, length: lead + found[0].length + after[0].length, qualifier: (after[1] ?? "").trim() };
  }
  return null;
}

/** The board's three whens, from a This week cell or a due line. */
function whenIn(text: string): When | null {
  if (/\bday before\b/i.test(text)) return "dayBefore";
  if (/\bat (?:the |your |each |)?session\b|\bat session\b|\bin the session\b/i.test(text)) return "atSession";
  if (/\bbefore\b|\bbring it\b/i.test(text)) return "before";
  return null;
}

/** "by noon the day before" is "12:00"; "by the end of the day before" is ""; anything else, null. */
function dayBeforeTimeIn(text: string): string | null {
  if (/\bby (?:the )?(?:noon|midday)\b[^.|]*\bday before\b/i.test(text)) return "12:00";
  const clock = /\bby (\d{1,2})(?::(\d{2}))?\s*(am|pm)\b[^.|]*\bday before\b/i.exec(text);
  if (clock) {
    const hour = (Number(clock[1]) % 12) + (clock[3].toLowerCase() === "pm" ? 12 : 0);
    return `${String(hour).padStart(2, "0")}:${clock[2] ?? "00"}`;
  }
  if (/\bby the end of the day before\b/i.test(text)) return "";
  return null;
}

/** "a 3-minute talk", "a 2-minute pitch", "a 2-minute brief" */
function talkIn(text: string): { minutes: number; name: string } | null {
  const found = /(\d+)[\s-]*minutes?\s+(talk|pitch|brief|presentation)\b/i.exec(text);
  if (!found) return null;
  const minutes = Number(found[1]);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > L.maxTalkMinutes) return null;
  return { minutes, name: found[2].toLowerCase() };
}

/** "given out by your facilitator", "picked by each person". */
function givenByIn(text: string): GivenBy | null {
  if (/\bgiven out\b/i.test(text)) return "facilitator";
  if (/\bpicked by\b/i.test(text)) return "fellow";
  return null;
}

/** The label a paragraph opens with ("Reflect", "Choose one:", "Written answer ·"), and what follows it. */
function labelOf(runs: readonly RawRun[]): { label: string; rest: RawRun[] } | null {
  const text = rawText(runs);
  const trimmed = text.trimStart();
  const found = /^(reflect|choose one|written answer|fill in|checklist|talk)\b\s*:?/i.exec(trimmed);
  if (!found) return null;
  // "Reflect" opens a stop only as a line of its own, or as "Reflect:" with its prompt.
  const label = found[1].toLowerCase();
  const rest = trimStart(dropChars(runs, text.length - trimmed.length + found[0].length));
  if (label === "reflect" && lineText(rest) && !found[0].includes(":")) return null;
  return { label, rest };
}

/** `{ minutes }` for a number, no key for none: a block read with no minutes carries no key, as one stored before them. */
function minutesKey(minutes: number | null): { minutes?: number } {
  return minutes === null ? {} : { minutes };
}

/** A heading's words: its marks taken off, and a time in brackets or after " · " apart. */
function headingParts(token: Tokens.Heading, counts: InlineCounts): { id: string; minutes: number | null; switches: SessionSwitchMarks; text: string; after: string } {
  const { id, minutes, switches, runs } = lineMarks(tokensLine(token.tokens, counts));
  let text = lineText(runs);
  let after = "";
  const bracket = /\s*\(([^()]*)\)\s*$/.exec(text);
  if (bracket && (isTime(bracket[1]) || timeWordsIn(bracket[1]))) {
    after = capitaliseText(bracket[1].trim());
    text = text.slice(0, bracket.index).trim();
  } else {
    const dot = text.lastIndexOf(" · ");
    if (dot > 0 && (isTime(text.slice(dot + 3)) || timeWordsIn(text.slice(dot + 3)))) {
      after = capitaliseText(text.slice(dot + 3).trim());
      text = text.slice(0, dot).trim();
    }
  }
  return { id, minutes, switches, text, after };
}

function allBold(runs: readonly Run[]): boolean {
  return runs.length > 0 && runs.every((run) => run.bold === true || run.text.trim() === "");
}

// ---------------------------------------------------------------------------
// Prose
// ---------------------------------------------------------------------------

function paragraphRuns(token: Token, counts: InlineCounts): Run[] {
  return line(tokensLine((token as Tokens.Paragraph).tokens, counts));
}

function itemRuns(item: Tokens.ListItem, counts: InlineCounts): Run[] {
  const { first, rest } = readItem(item, counts);
  return line(joinLines([first, ...rest]));
}

/** A list in prose: each item one line; a list inside an item becomes items after it. */
function listItems(list: Tokens.List, counts: InlineCounts): Array<{ runs: Run[] }> {
  const out: Array<{ runs: Run[] }> = [];
  for (const item of list.items) {
    const runs = itemRuns(item, counts);
    if (runs.length > 0) out.push({ runs });
    for (const nested of item.tokens) if (nested.type === "list") out.push(...listItems(nested as Tokens.List, counts));
  }
  return out;
}

function tableCells(cells: readonly Tokens.TableCell[], counts: InlineCounts): TableCell[] {
  return cells.map((cell) => ({ runs: line(tokensLine(cell.tokens, counts)) }));
}

/**
 * Tokens as prose, in order: paragraphs, lists, tables and code. A block of
 * code loses the blank lines at its very end unless `codeEnds` keeps them, as
 * a facilitator guide's reader asks (`CodeEnds` in `prose.ts`).
 */
function proseOf(tokens: readonly Token[], counts: InlineCounts, leftOut: string[], codeEnds: CodeEnds = {}): Prose {
  const out: Prose = [];
  for (const token of tokens) {
    switch (token.type) {
      case "paragraph": {
        const runs = paragraphRuns(token, counts);
        if (runs.length > 0) out.push({ type: "p", runs });
        break;
      }
      case "list": {
        const list = token as Tokens.List;
        const items = listItems(list, counts);
        if (items.length > 0) out.push({ type: list.ordered ? "ol" : "ul", items });
        break;
      }
      case "table": {
        const table = token as Tokens.Table;
        out.push({ type: "table", header: tableCells(table.header, counts), rows: table.rows.map((row) => ({ cells: tableCells(row, counts) })) });
        break;
      }
      case "code": {
        const code = token as Tokens.Code;
        // Shown exactly as written: every space and line break kept.
        const text = codeEnds.keepBlankLinesAtEnd ? code.text : code.text.replace(/\n+$/, "");
        if (code.text.trim()) out.push({ type: "code", lang: (code.lang ?? "").trim().split(/\s+/)[0] ?? "", text });
        break;
      }
      case "blockquote":
        out.push(...proseOf((token as Tokens.Blockquote).tokens, counts, leftOut, codeEnds));
        break;
      case "heading": {
        // A heading prose cannot hold keeps its words, as a bold line.
        const text = lineText(tokensLine((token as Tokens.Heading).tokens, counts));
        if (text) out.push({ type: "p", runs: [{ text, bold: true }] });
        break;
      }
      case "html":
        if ((token as Tokens.HTML).raw.trim() && !/^<!--[\s\S]*-->$/.test((token as Tokens.HTML).raw.trim())) {
          leftOut.push("A piece of HTML was left out: write it as Markdown.");
        }
        break;
      default:
        break;
    }
  }
  return out;
}

/**
 * THE SAME READING OF TEXT, FOR A PAGE OF THE GUIDE THAT IS NOT A WEEK (a
 * programme's Start here and Glossary, `src/lib/courses/guide/`): Markdown's
 * own grammar through `marked`, inline text read into runs as a week's text
 * is (bold, italics, entities, and only https or mailto links), and a run of
 * blocks read as prose as a week's text is (paragraphs, lists, tables,
 * code). One reader, so what a week refuses or leaves out, those pages
 * refuse or leave out too. Each reader keeps its own count of what it left
 * out, for the person who pasted to check.
 */
export type GuideTextReader = {
  /** The Markdown's top-level blocks, read with GitHub's tables as a week's are. */
  tokens(markdown: string): Token[];
  /** Blocks as prose. */
  prose(tokens: readonly Token[]): Prose;
  /** A heading's or a table cell's inline text as one canonical line, never cut. */
  line(tokens: readonly Token[] | undefined): Run[];
  /** What was left out so far: HTML (one sentence each), pictures, and links that are not https or mailto. */
  leftOut(): { html: string[]; images: number; refused: string[] };
};

export function guideTextReader(): GuideTextReader {
  const counts: InlineCounts = { images: 0, refused: [] };
  const html: string[] = [];
  return {
    tokens: (markdown) => marked.lexer(markdown, { gfm: true }),
    prose: (tokens) => proseOf(tokens, counts, html),
    line: (tokens) => line(tokensLine(tokens, counts)),
    leftOut: () => ({ html: [...new Set(html)], images: counts.images, refused: [...new Set(counts.refused)] }),
  };
}

// ---------------------------------------------------------------------------
// The document's sections
// ---------------------------------------------------------------------------

type Section = { heading: Tokens.Heading | null; tokens: Token[] };

/** Tokens split at each heading of `depth` or shallower. Blank lines go. */
function sectionsAt(tokens: readonly Token[], depth: number): Section[] {
  const out: Section[] = [{ heading: null, tokens: [] }];
  for (const token of tokens) {
    if (token.type === "heading" && (token as Tokens.Heading).depth <= depth) {
      out.push({ heading: token as Tokens.Heading, tokens: [] });
    } else if (token.type !== "space") {
      out[out.length - 1].tokens.push(token);
    }
  }
  return out;
}

export type SectionKind =
  | "thisWeek"
  | "why"
  | "outcomes"
  | "contentNote"
  | "before"
  | "inTheSession"
  | "goFurther"
  | "handsOn"
  | "cases"
  | "section";

/** What a heading names by its words: one of a week's own parts, or "section" for any other words. */
export function sectionKind(text: string): SectionKind {
  const name = text.replace(/[:.]\s*$/, "").trim();
  if (/^this week$/i.test(name)) return "thisWeek";
  if (/^why this week$/i.test(name)) return "why";
  if (/^after this week,? you(?:’ll| will)? (?:can|be able to)$/i.test(name)) return "outcomes";
  if (/^content note$/i.test(name)) return "contentNote";
  if (/^before (?:the|your|each) session$/i.test(name)) return "before";
  if (/^in the session$/i.test(name)) return "inTheSession";
  if (/^go further\b/i.test(name)) return "goFurther";
  if (/^hands-on route\b/i.test(name)) return "handsOn";
  if (/^(?:your )?case stud(?:y|ies)$/i.test(name)) return "cases";
  return "section";
}

const PART_HEADING = /^part\s+(\d+)\s*[:.]\s*(.*)$/i;

/** Whether a heading's words name a part by the pattern this reader reads a part by ("Part 1: …"). */
export function isPartHeading(text: string): boolean {
  return PART_HEADING.test(text);
}

/** Is this an id on a line of its own? */
function standaloneId(token: Token): string | null {
  if (token.type !== "paragraph") return null;
  const found = /^\s*\{#([A-Za-z0-9][A-Za-z0-9_-]*)\}\s*$/.exec((token as Tokens.Paragraph).text);
  return found ? found[1] : null;
}

/** "After this week you can:" on a line of its own. */
function isOutcomesLine(token: Token, counts: InlineCounts): { id: string; text: string } | null {
  if (token.type !== "paragraph") return null;
  const { id, runs } = takeId(tokensLine((token as Tokens.Paragraph).tokens, counts));
  const text = lineText(runs);
  return sectionKind(text) === "outcomes" ? { id, text: text.replace(/[:.]\s*$/, "") } : null;
}

/** "Send it to your facilitator by the end of the day before your session." */
function isSendLine(token: Token): boolean {
  return token.type === "paragraph" && /^send (?:it|them|your \w+) to your facilitator\b/i.test((token as Tokens.Paragraph).text.trim());
}

/**
 * A paragraph whose first line opens with one of `labels` in bold ("**Settings:**"),
 * and what follows the label, with the id at the end of the line taken off.
 * Only a bold label counts, so a guide's own sentence that starts with the
 * same word stays the guide's sentence.
 */
function boldLabelled(token: Token, labels: RegExp): { label: string; id: string; rest: RawRun[] } | null {
  if (token.type !== "paragraph") return null;
  const { id, runs } = takeId(splitLines(inlineRuns((token as Tokens.Paragraph).tokens, {}, { images: 0, refused: [] }))[0] ?? []);
  const first = runs[0];
  if (!first || first.bold !== true) return null;
  const found = labels.exec(first.text.trim());
  if (!found) return null;
  return { label: found[1].toLowerCase(), id, rest: trimStart(runs.slice(1)) };
}

/**
 * THE LINE THAT OPENS A TASK OR A LINK BOX: "**Task:** Find a feature
 * {#tk-...}" or "**Link box:** A story where a check failed {#lb-...}". It
 * carries an id mark, which is how it is told from a guide's own sentence
 * that happens to start with a bold "Task:": a new one is written with any
 * id (`{#tk-1}`), and the paste gives it a fresh one.
 */
function newKindLine(token: Token): { kind: "task" | "linkBox"; id: string; rest: RawRun[] } | null {
  const found = boldLabelled(token, /^(task|link box)\s*:$/i);
  if (!found || !found.id) return null;
  return { kind: found.label === "task" ? "task" : "linkBox", id: found.id, rest: found.rest };
}

/**
 * THE LINE THAT OPENS IN THE SESSION OR GO FURTHER INSIDE A SECTION: "**In
 * the session** {#is-...}" (with "{10 min}" beside its id when it has
 * minutes) or "**Go further (optional)** {#gf-...}". At the top of a week
 * each is a heading of its own; inside a section a heading would end the
 * section, so each is this bold line, told from a guide's own bold words by
 * its id mark, as a Task line is.
 */
type PlacedLine = { kind: "inTheSession" | "goFurther"; id: string; minutes: number | null; switches: SessionSwitchMarks; heading: string; rest: RawRun[] };

function placedLine(token: Token): PlacedLine | null {
  if (token.type !== "paragraph") return null;
  const { id, minutes, switches, runs } = lineMarks(splitLines(inlineRuns((token as Tokens.Paragraph).tokens, {}, { images: 0, refused: [] }))[0] ?? []);
  if (!id) return null;
  let bold = 0;
  while (bold < runs.length && runs[bold].bold === true && !runs[bold].href) bold += 1;
  if (bold === 0) return null;
  const heading = lineText(runs.slice(0, bold)).trim();
  const rest = trimStart(runs.slice(bold));
  if (/^in the session$/i.test(heading)) return { kind: "inTheSession", id, minutes, switches, heading, rest };
  if (/^go further\b/i.test(heading) && lineText(rest) === "") return { kind: "goFurther", id, minutes, switches, heading, rest };
  return null;
}

/** A list whose every item opens with a kind ("Read:", "Watch or listen:"): Go further's list of sources. */
function isSourceList(list: Tokens.List): boolean {
  return list.items.length > 0 && list.items.every((item) => kindAt(rawText(readItem(item, { images: 0, refused: [] }).first)) !== null);
}

/**
 * GO FURTHER'S OWN LIST OF SOURCES: every item opens with its kind as a bold
 * label alone ("**Read:**", "**Listen, after the session:**"), as the guide
 * and "Copy as Markdown" write a source. Inside a section Go further ends
 * with the first such list, so a reading of the section after it is the
 * section's, as it is when the same lines are pasted with no Go further
 * line. (A list in Go further's introduction is written with the label's
 * colon escaped, `markdownWrite.ts`, so it is never taken for this.)
 */
function isSourcesList(list: Tokens.List): boolean {
  return (
    list.items.length > 0 &&
    list.items.every((item) => {
      const first = trimStart(readItem(item, { images: 0, refused: [] }).first)[0];
      const kind = first && first.bold && !first.href && !first.literal ? kindAt(first.text) : null;
      return kind !== null && first.text.slice(kind.length).trim() === "";
    })
  );
}

/**
 * A list of sources whose every item carries its id mark, as "Copy as
 * Markdown" writes a section's own readings: after In the session or Go
 * further inside a section, only such a list is the section's again. A list
 * of readings with no marks there is the words of the block above it, so
 * nothing written under In the session becomes a reading by where it sits.
 */
function isMarkedSourceList(list: Tokens.List): boolean {
  return isSourceList(list) && list.items.every((item) => readItem(item, { images: 0, refused: [] }).id !== "");
}

/**
 * Whether this token ends a task's "what to do" (or the line under a link
 * box's label): only what opens the next block as "Copy as Markdown" writes
 * it, which is an id on a line of its own (words, a table), another Task or
 * Link box line, or a label in bold ("**Reflect**", "**Fill in: ...**",
 * "**Talk:** ...", "**Checklist**", "**Choose one** ...", "**Written
 * answer** ..."). A plain paragraph of the task's own that happens to start
 * with the same word ("Fill in the form", "Talk it through", "Reflect: ...")
 * is the task's, so a task copied out and pasted back keeps every word. A
 * heading, a table and a list of sources end it too (the caller asks).
 */
function endsNewKindWords(token: Token): boolean {
  if (standaloneId(token)) return true;
  if (token.type !== "paragraph") return false;
  if (newKindLine(token) !== null || placedLine(token) !== null) return true;
  const runs = takeId(splitLines(inlineRuns((token as Tokens.Paragraph).tokens, {}, { images: 0, refused: [] }))[0] ?? []).runs;
  const first = runs[0];
  // The label word itself in bold, and a label by the reader's one rule.
  return first?.bold === true && labelOf([first]) !== null && labelOf(runs) !== null;
}

/** The lines under a Task or a Link box line that set it, each opened by its bold label. */
const NEW_KIND_SETTING = /^(settings|label on the link box|question for the short answer)\s*:$/i;

/**
 * "a link and a short answer of up to 80 words": what finishes a task, and the
 * words its answer takes, after "of" in a word range's three shapes ("of 50 to
 * 80 words", "of at least 50 words", "of up to 80 words"; `rangeIn`).
 */
const CLOSES_WORDS = /^(a tick|a link|a short answer|a link and a short answer)(?:\s+of\s+((?:\d+\s*(?:to|-|\u2013)\s*\d+|at\s+least\s+\d+|up\s+to\s+\d+)\s+words?))?$/i;

const CLOSES_OF: Record<string, TaskCloses> = {
  "a tick": "tick",
  "a link": "link",
  "a short answer": "answer",
  "a link and a short answer": "link-and-answer",
};

/** Text in "Mixed CASE like THIS" made sentence case, keeping "I". */
function sentenceCase(text: string): string {
  const lowered = text
    .split(/(\s+)/)
    .map((word) => (/^[A-Z][A-Z'’]+$/.test(word) ? word.toLowerCase() : word))
    .join("")
    .replace(/\bi\b/g, "I");
  return capitaliseText(lowered);
}

/** The part numbers a This week task names: "Part 4", "Parts 1 to 3", "Parts 1 and 2". */
export function partNumbersIn(what: string): number[] {
  const range = new RegExp(`\\bparts?\\s+(\\d+)\\s*(?:to|-|${String.fromCharCode(0x2013)})\\s*(\\d+)`, "i").exec(what);
  if (range) {
    const [from, to] = [Number(range[1]), Number(range[2])];
    if (from >= 1 && to >= from && to - from < 60) return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }
  const listed = /\bparts?\s+(\d+(?:\s*(?:,|and|&)\s*\d+)*)/i.exec(what);
  return listed ? listed[1].split(/\s*(?:,|and|&)\s*/).map(Number).filter((n) => Number.isInteger(n) && n >= 1) : [];
}

/**
 * Who gives a table's packs out, from the part's own words: "Choose one
 * agenda" is the person's pick; "the one you chose at session 2", "you'll be
 * given one" and anything else is a facilitator's draw.
 */
function givenByFrom(tokens: readonly Token[], counts: InlineCounts, line: boolean): { givenBy: GivenBy; rule: ChooserRule } {
  const text = tokens.map((token) => (token.type === "paragraph" ? lineText(tokensLine((token as Tokens.Paragraph).tokens, counts)) : "")).join(" ");
  // The words that decided it, for the paste's check to name.
  const asks = /\bchoose one\b|\bpick one\b/i.exec(text)?.[0].toLowerCase() ?? null;
  const but = /\b(?:chose|given|draw)\b/i.exec(text)?.[0].toLowerCase() ?? null;
  return { givenBy: asks && !but ? "fellow" : "facilitator", rule: { rule: "partWords", line, asks, but } };
}

/** The words of the block's own line that said who chooses: `givenByIn` reads "given out" as the facilitator's and "picked by" as the person's. */
function saidRule(line: "chooseOne" | "cases", givenBy: GivenBy): ChooserRule {
  return { rule: "said", line, words: givenBy === "facilitator" ? "given out" : "picked by" };
}

/** A content note inside "What happened": "Content note: ..." or "... talk to your facilitator before you take this one." */
function splitContentNote(runs: readonly RawRun[]): { what: Run[]; contentNote: string } {
  const text = rawText(runs);
  const marked = /\s*content note:\s*/i.exec(text);
  if (marked) {
    const [before] = cutAt(runs, marked.index);
    return { what: line(before), contentNote: text.slice(marked.index + marked[0].length).trim() };
  }
  const sentences = text.split(/(?<=\.)\s+/);
  const at = sentences.findIndex((sentence) => /\btalk to your facilitator before you take\b/i.test(sentence));
  if (at < 0) return { what: line(runs), contentNote: "" };
  const start = sentences.slice(0, at).join(" ").length + (at > 0 ? 1 : 0);
  return { what: line(cutAt(runs, start)[0]), contentNote: sentences.slice(at).join(" ").trim() };
}

/**
 * A template to fill in, written as a block of plain text (week 6's action
 * plan): a title line in capitals, then numbered headings, each either a
 * box of its own or the boxes written under it ("The problem it helps
 * with:", or a line with blanks, "IF I ____, THEN ____ will happen").
 * Null for anything else, which stays code.
 */
function fillInFromTemplate(code: string): FillInBlock | null {
  let title = "";
  const groups: Array<{ heading: string; lines: string[] }> = [];
  for (const raw of code.split("\n")) {
    const text = raw.trim();
    if (!text) continue;
    const numbered = /^(\d+)\.\s+(.*)$/.exec(text);
    if (numbered) groups.push({ heading: numbered[2].trim(), lines: [] });
    else if (groups.length > 0) groups[groups.length - 1].lines.push(text);
    else if (!title) title = sentenceCase(text);
    else return null;
  }
  if (groups.length < 2) return null;
  return {
    id: "",
    type: "fillIn",
    title,
    groups: groups.map((group) => {
      if (group.lines.length === 0) return { heading: group.heading, boxes: [{ id: "", label: "" }] };
      const joined = group.lines.join("\n");
      if (/_{3,}/.test(joined)) return { heading: group.heading, boxes: blanksToBoxes(joined) };
      return { heading: group.heading, boxes: group.lines.map((label) => ({ id: "", label: label.replace(/:\s*$/, "").trim() })) };
    }),
  };
}

/** "IF I ____, THEN ____ will happen, ..." as boxes "If I…", "Then… will happen", ... */
function blanksToBoxes(text: string): Array<{ id: string; label: string }> {
  const pieces = text.split(/_{3,}/);
  const ellipsis = String.fromCharCode(0x2026);
  const boxes: Array<{ id: string; label: string }> = [];
  // Between two blanks: the first blank's trailing words, then the next blank's lead.
  const split = (between: string): [string, string] => {
    const newline = between.indexOf("\n");
    if (newline >= 0) return [between.slice(0, newline), between.slice(newline + 1)];
    const comma = between.indexOf(",");
    return comma >= 0 ? [between.slice(0, comma + 1), between.slice(comma + 1)] : ["", between];
  };
  const leads: string[] = [];
  const trails: string[] = [];
  for (let i = 0; i < pieces.length; i += 1) {
    if (i === 0) {
      leads.push(pieces[0]);
    } else if (i === pieces.length - 1) {
      trails.push(pieces[i]);
    } else {
      const [trail, lead] = split(pieces[i]);
      trails.push(trail);
      leads.push(lead);
    }
  }
  for (let i = 0; i < leads.length; i += 1) {
    const lead = sentenceCase(leads[i].replace(/^[,.;\s]+|\s+$/g, ""));
    const trail = (trails[i] ?? "").replace(/^[\s,]+|[,.;\s]+$/g, "");
    boxes.push({ id: "", label: `${lead}${ellipsis}${/\w/.test(trail) ? ` ${trail}` : ""}` });
  }
  return boxes;
}

// ---------------------------------------------------------------------------
// The reader
// ---------------------------------------------------------------------------

class Reader {
  readonly problems: string[] = [];
  readonly leftOut: string[] = [];
  readonly counts: InlineCounts = { images: 0, refused: [] };
  /** The numbers of the parts whose packs were read from a table. */
  readonly packTables: number[] = [];
  /** The part numbers This week's tasks name. */
  readonly namedParts = new Set<number>();
  /** Each Choose one and Cases block read, to the rule that set who chooses it. */
  readonly rules = new Map<ChooseOneBlock | CasesBlock, ChooserRule>();
  /** The written answers whose own line (or the line after them) said when they are due. */
  readonly dueSaid = new Set<WrittenAnswerBlock>();

  // ---- This week ----

  thisWeek(id: string, tokens: readonly Token[]): ThisWeekBlock | null {
    const tableAt = tokens.findIndex((token) => token.type === "table");
    if (tableAt < 0) {
      this.problems.push("This week has no table: give it one row per task, with Do this, Time and When.");
      return null;
    }
    const table = tokens[tableAt] as Tokens.Table;
    const rows: ThisWeekRow[] = [];
    let total = "";
    const cut = (text: string, max: number) => text.slice(0, max);
    for (const cells of table.rows) {
      const [what = "", time = "", when = ""] = cells.map((cell) => lineText(tokensLine(cell.tokens, this.counts)));
      if (!what && !time) continue;
      if (/^in all\b/i.test(what)) {
        total = cut(time, L.thisWeekTime);
        continue;
      }
      if (/^none\b/i.test(time)) {
        rows.push({ type: "none", what: cut(what, L.thisWeekWhat), time: cut(time, L.thisWeekTime), note: cut(when, L.thisWeekRowNote) });
        continue;
      }
      if (/\(optional\b/i.test(what) || /\bnot counted\b/i.test(when)) {
        rows.push({ type: "optional", what: cut(what, L.thisWeekWhat), time: cut(time, L.thisWeekTime), note: cut(when, L.thisWeekRowNote) });
        continue;
      }
      const parsedWhen = whenIn(when);
      if (!parsedWhen) {
        this.problems.push(`This week: say when “${what}” is due: before the session, by the end of the day before, or at the session.`);
      }
      rows.push({
        type: "task",
        what: cut(what, L.thisWeekWhat),
        time: cut(time, L.thisWeekTime),
        when: parsedWhen ?? "before",
        whenText: cut(when, L.thisWeekRowNote),
        covers: [],
      });
      for (const n of partNumbersIn(what)) this.namedParts.add(n);
      if (/\b(?:the |all |every )?(?:\w+ )?parts below\b/i.test(what)) this.namedParts.add(0);
    }
    const note = proseOf([...tokens.slice(0, tableAt), ...tokens.slice(tableAt + 1)], this.counts, this.leftOut);
    return { id, type: "thisWeek", rows, total, note };
  }

  // ---- Lists of things ----

  outcomes(id: string, heading: string, tokens: readonly Token[]): OutcomesBlock {
    const items: string[] = [];
    for (const token of tokens) {
      if (token.type === "list") for (const item of listItems(token as Tokens.List, this.counts)) items.push(runsText(item.runs));
      else if (token.type === "paragraph") {
        const runs = paragraphRuns(token, this.counts);
        if (runs.length > 0) items.push(runsText(runs));
      }
    }
    return { id, type: "outcomes", heading, items };
  }

  contentNote(id: string, tokens: readonly Token[]): ContentNoteBlock {
    const links: ContentNoteBlock["links"] = [];
    const body: Token[] = [];
    for (const token of tokens) {
      if (token.type === "list") {
        const asLinks = (token as Tokens.List).items.map((item) => {
          const { first } = readItem(item, this.counts);
          const head = trimStart(first)[0];
          if (!head?.href) return null;
          const label = first.filter((run) => run.href === head.href).map((run) => run.text).join("");
          const detail = lineText(first.filter((run) => run.href !== head.href)).replace(/^[:·,\s]+/, "");
          return { label: label.replace(/\s+/g, " ").trim(), url: head.href, detail };
        });
        if (asLinks.every(Boolean)) {
          links.push(...(asLinks as ContentNoteBlock["links"]));
          continue;
        }
      }
      body.push(token);
    }
    return { id, type: "contentNote", body: proseOf(body, this.counts, this.leftOut), links };
  }

  goFurther(id: string, heading: string, tokens: readonly Token[]): GoFurtherBlock {
    const items: GoFurtherItem[] = [];
    const intro: Token[] = [];
    // The items are the section's last list; anything before it is its introduction, lists included.
    const itemsAt = tokens.map((token) => token.type).lastIndexOf("list");
    for (const [at, token] of tokens.entries()) {
      if (at !== itemsAt) {
        intro.push(token);
        continue;
      }
      for (const item of (token as Tokens.List).items) {
        const { first, rest } = readItem(item, this.counts);
        const read = this.sourceLine(joinLines([first, ...rest]));
        if (!read) {
          this.problems.push(`Go further: “${lineText(first).slice(0, 60)}” needs a kind first: Read, Watch, Listen, Watch or listen, Watch or read, Explore or Notebook.`);
          continue;
        }
        if ("refused" in read) {
          this.problems.push(`Go further: “${read.title}” needs an https link: ${read.refused} isn’t one.`);
          continue;
        }
        const { note, ...fields } = read;
        // Words before a link that is one of several make the item a line of its own
        // ("Watch or read: the incident, told in [a video] or [an essay]").
        const several = runsLinksCount(joinLines([first, ...rest])) > 1;
        if (fields.url && !(fields.lead && several)) {
          items.push({ ...fields, why: note });
        } else if (fields.url) {
          const kind = kindAt(rawText(joinLines([first, ...rest])));
          const whole = line(trimStart(dropChars(joinLines([first, ...rest]), kind?.length ?? 0)));
          items.push({ ...fields, lead: "", title: "", url: "", by: "", date: "", time: "", compute: "", why: whole });
        } else {
          // No link of its own: the item is its line, links and all ("Watch or read: the Hugging Face incident ...").
          const whole = line(joinLines([[{ text: fields.title }], ...(note.length > 0 ? [[{ text: ". " }, ...note]] : [])]));
          items.push({ ...fields, title: "", lead: "", why: whole });
        }
      }
    }
    return { id, type: "goFurther", heading, intro: proseOf(intro, this.counts, this.leftOut), items };
  }

  // ---- A source line ----

  /**
   * A source line: "Read: [Title](https://...), Ada Example, 2024. 22
   * minutes. A note." Also "Read: section 2, of the [Report](...)" (the
   * words before the link are its lead), and "Read: METR's time horizons.
   * Start with [...]" (no link of its own: its note carries the links).
   * Null when the line does not open with a kind.
   */
  sourceLine(runs: readonly RawRun[]): SourceFields | { refused: string; title: string } | null {
    const kind = kindAt(rawText(runs));
    if (!kind) return null;
    const rest = trimStart(dropChars(runs, kind.length));
    const firstLink = rest.findIndex((run) => run.href || run.refused);
    const leadText = rawText(firstLink < 0 ? rest : rest.slice(0, firstLink));
    const sentence = /[.:](?=\s)/.exec(leadText);
    const base = { kind: kind.kind, by: "", date: "", time: "", compute: "" };

    if (firstLink < 0 || sentence) {
      // No link of its own: a title up to its first full stop or colon, then a note with the links.
      const titleEnd = sentence ? sentence.index : rawText(rest).length;
      const [titleRuns, after] = cutAt(rest, titleEnd);
      return { ...base, lead: kind.qualifier, title: lineText(titleRuns), url: "", note: line(capitalise(dropChars(after, 1))) };
    }

    const head = rest[firstLink];
    if (head.refused) {
      const title = rest
        .filter((run) => run.refused === head.refused)
        .map((run) => run.text)
        .join("")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^["“](.*)["”]$/, "$1");
      return { refused: head.refused, title };
    }
    let i = firstLink;
    let title = "";
    while (i < rest.length && rest[i].href === head.href) {
      title += rest[i].text;
      i += 1;
    }
    title = title.replace(/\s+/g, " ").trim().replace(/^["“](.*)["”]$/, "$1");
    const lead = [kind.qualifier, lineText(rest.slice(0, firstLink))].filter(Boolean).join(" ");
    const parsed = afterTitle(rest.slice(i), kind.kind);
    return { ...base, ...parsed, lead: lead, title: title, url: safeSourceUrl(head.href) ?? "" };
  }

  // ---- A part's own blocks ----

  /**
   * A list of sources: each item a source line, or a "choose one" (a
   * source line with no link of its own, ending in a colon, with one linked
   * option per line under it). Null when an item opens with no kind.
   */
  sourcesFrom(list: Tokens.List): Array<SourceBlock | ChooseOneBlock> | null {
    const out: Array<SourceBlock | ChooseOneBlock> = [];
    for (const item of list.items) {
      const { id, minutes, first, rest } = readItem(item, this.counts);
      const nested = item.tokens.find((token) => token.type === "list") as Tokens.List | undefined;
      const choice = nested ? this.choiceFromItem(id, first, nested) : null;
      if (choice) {
        out.push(choice);
        continue;
      }
      const read = this.sourceLine(joinLines([first, ...rest]));
      if (!read) return null;
      if ("refused" in read) {
        this.problems.push(`The source “${read.title}” needs an https link: ${read.refused} isn’t one.`);
        continue;
      }
      // Its minutes come from its mark alone ("{20 min}"), never from its time's words.
      out.push({ id, type: "source", ...read, ...minutesKey(minutes) });
    }
    return out;
  }

  /** "Read: one 80,000 Hours career review that fits you, 15 to 35 minutes:" and its options. */
  choiceFromItem(id: string, first: RawRun[], nested: Tokens.List): ChooseOneBlock | null {
    const text = lineText(first);
    const kind = kindAt(text);
    if (!kind || !/:\s*$/.test(text) || first.some((run) => run.href)) return null;
    let title = text.slice(kind.length).replace(/:\s*$/, "").trim();
    let time = "";
    const comma = title.lastIndexOf(", ");
    if (comma > 0 && isTime(title.slice(comma + 2))) {
      time = title.slice(comma + 2).trim();
      title = title.slice(0, comma).trim();
    }
    const packs: Pack[] = [];
    for (const option of nested.items) {
      const { id: packId, minutes, first: optionRuns } = readItem(option, this.counts);
      const linkAt = optionRuns.findIndex((run) => run.href);
      if (linkAt < 0) return null;
      let end = linkAt;
      while (end < optionRuns.length && optionRuns[end].href === optionRuns[linkAt].href) end += 1;
      const name = optionRuns.slice(linkAt, end).map((run) => run.text).join("").replace(/\s+/g, " ").trim();
      const after = rawText(optionRuns.slice(end));
      const comma2 = /^\s*,\s*/.exec(after);
      packs.push({
        id: packId,
        name,
        time: "",
        note: line(comma2 ? dropChars(optionRuns.slice(end), comma2[0].length) : optionRuns.slice(end)),
        read: line(optionRuns.slice(0, end)),
        // An option's minutes come from its mark beside its id ("{20 min}").
        ...minutesKey(minutes),
      });
    }
    const block: ChooseOneBlock = { id, type: "chooseOne", form: "list", title, givenBy: "fellow", kind: kind.kind, time, noteHeading: "", questions: [], packs };
    this.rules.set(block, { rule: "list" });
    return block;
  }

  reflection(id: string, inline: RawRun[], following: Token | undefined, minutes: number | null): { block: ReflectionBlock | null; used: number } {
    const prompts: ReflectionBlock["prompts"] = [];
    const inlineText = lineText(inline);
    if (inlineText) prompts.push({ id: "", text: inlineText });
    let used = 0;
    if (!inlineText && following?.type === "list") {
      used = 1;
      for (const item of (following as Tokens.List).items) {
        const { id: promptId, first, rest } = readItem(item, this.counts);
        const text = lineText(joinLines([first, ...rest]));
        if (text) prompts.push({ id: promptId, text });
      }
    }
    if (prompts.length === 0) {
      this.problems.push("A Reflect line has no prompt after it: list the prompts under it, one to a line.");
      return { block: null, used };
    }
    return { block: { id, type: "reflection", prompts, ...minutesKey(minutes) }, used };
  }

  /**
   * A table of packs: a column naming each pack, perhaps a note column ("In
   * one line"), a column of what to read (with its links) and a Time
   * column. Null when the table has no Time column or no column of links.
   */
  packsFromTable(table: Tokens.Table): { title: string; noteHeading: string; packs: Pack[] } | null {
    const header = table.header.map((cell) => lineText(tokensLine(cell.tokens, this.counts)));
    const timeAt = header.findIndex((text) => /^time$/i.test(text.trim()));
    if (timeAt < 0) return null;
    const rows = table.rows.map((cells) => cells.map((cell) => tokensLine(cell.tokens, this.counts)));
    const readAt = header.findIndex((text, column) => column > 0 && column !== timeAt && /^read$/i.test(text.trim()));
    const linkAt =
      readAt >= 0
        ? readAt
        : header.findIndex((_, column) => column > 0 && column !== timeAt && rows.every((row) => row[column]?.some((run) => run.href)));
    if (linkAt < 0) return null;
    const noteAt = header.findIndex((_, column) => column > 0 && column !== timeAt && column !== linkAt);
    const packs: Pack[] = rows.map((row) => {
      // A pack's marks sit at the end of its first cell: its minutes ("{20 min}") beside its id.
      const { id, minutes, runs } = takeMarks(row[0] ?? []);
      for (const run of row[linkAt] ?? []) {
        if (run.refused) this.problems.push(`“${lineText(runs)}”: “${run.text.trim()}” needs an https link: ${run.refused} isn’t one.`);
      }
      return {
        id,
        name: lineText(runs),
        time: lineText(row[timeAt] ?? []),
        note: noteAt >= 0 ? line(row[noteAt] ?? []) : [],
        read: line(row[linkAt] ?? []),
        ...minutesKey(minutes),
      };
    });
    return { title: header[0] ?? "", noteHeading: noteAt >= 0 ? header[noteAt] : "", packs };
  }

  table(id: string, table: Tokens.Table): TableBlock {
    return { id, type: "table", header: tableCells(table.header, this.counts), rows: table.rows.map((row) => ({ cells: tableCells(row, this.counts) })) };
  }

  fillIn(id: string, rest: RawRun[], following: Token | undefined, where: string, minutes: number | null): { block: FillInBlock | null; used: number } {
    const title = lineText(rest).replace(/^:\s*/, "").trim();
    if (following?.type !== "list") {
      this.problems.push(`${where}: a Fill in line needs a numbered list of headings after it.`);
      return { block: null, used: 0 };
    }
    const groups: FillInBlock["groups"] = [];
    for (const item of (following as Tokens.List).items) {
      const { id: headId, first } = readItem(item, this.counts);
      const boxes: FillInBlock["groups"][number]["boxes"] = [];
      for (const nested of item.tokens) {
        if (nested.type !== "list") continue;
        for (const boxItem of (nested as Tokens.List).items) {
          const { id: boxId, first: boxFirst } = readItem(boxItem, this.counts);
          boxes.push({ id: boxId, label: lineText(boxFirst) });
        }
      }
      if (boxes.length === 0) boxes.push({ id: headId, label: "" });
      groups.push({ heading: lineText(first), boxes });
    }
    return { block: { id, type: "fillIn", title, groups, ...minutesKey(minutes) }, used: 1 };
  }

  checklist(id: string, list: Tokens.List, minutes: number | null = null): ChecklistBlock {
    const items = list.items.map((item) => {
      const { id: itemId, first, rest } = readItem(item, this.counts);
      const detail = rest.map(lineText).join(" ").trim();
      return { id: itemId, title: lineText(first), ...(detail ? { detail } : {}), mirrorToMyWork: false };
    });
    return { id, type: "checklist", items, ...minutesKey(minutes) };
  }

  /** A Talk line and what follows it: intro paragraphs, then a "Prepare ..." paragraph and its list. `minutes`: the block's mark's. */
  talk(id: string, rest: RawRun[], tokens: readonly Token[], from: number, heading: string, minutes: number | null): { block: CasesBlock; used: number } {
    const segments = splitRuns(rest, " · ").map(lineText);
    const talk = /^none$/i.test(segments[0] ?? "") ? null : talkIn(segments[0] ?? "");
    const said = segments.slice(1).map(givenByIn).find((given): given is GivenBy => given !== null) ?? null;
    const givenBy = said ?? (heading ? "facilitator" : "fellow");
    const rule: ChooserRule = said ? saidRule("cases", said) : heading ? { rule: "heading", heading } : { rule: "inPart" };
    let used = 0;
    const intro: Token[] = [];
    const prepare: Token[] = [];
    while (from + used < tokens.length) {
      const token = tokens[from + used];
      if (this.isBoundary(token) || token.type === "table" || token.type === "heading") break;
      if (token.type === "list" && this.sourcesFrom(token as Tokens.List)) break;
      if (prepare.length === 0 && token.type === "paragraph" && /^prepare\b/i.test(lineText(paragraphRuns(token, this.counts)))) {
        prepare.push(token);
      } else if (prepare.length > 0) {
        prepare.push(token);
      } else {
        intro.push(token);
      }
      used += 1;
    }
    const block: CasesBlock = {
      id,
      type: "cases",
      heading,
      intro: proseOf(intro, this.counts, this.leftOut),
      talk,
      prepare: proseOf(prepare, this.counts, this.leftOut),
      givenBy,
      groupLabel: "",
      startLabel: "Start here",
      groups: [],
      note: [],
      ...minutesKey(minutes),
    };
    this.rules.set(block, rule);
    return { block, used };
  }

  /** Does this token start a block of its own: a label line, a due line, or an id on its own line? */
  isBoundary(token: Token): boolean {
    if (standaloneId(token)) return true;
    if (token.type !== "paragraph") return false;
    const runs = takeId(splitLines(inlineRuns((token as Tokens.Paragraph).tokens, {}, { images: 0, refused: [] }))[0] ?? []).runs;
    return labelOf(runs) !== null || isSendLine(token) || newKindLine(token) !== null || placedLine(token) !== null;
  }

  // ---- A task and a link box ----

  /**
   * "**Task:** Find a feature {#tk-...}" or "**Link box:** ... {#lb-...}",
   * then its lines that set it ("**Settings:** a link and a short answer of
   * up to 80 words · Google Drive or Docs only · 30 minutes", "**Label on the
   * link box:** ...", "**Question for the short answer:** ..."), then what to
   * do (a task) or the line under the label (a link box), up to the next
   * block of the section.
   */
  newKind(
    opened: { kind: "task" | "linkBox"; id: string; rest: RawRun[] },
    tokens: readonly Token[],
    from: number,
    where: string,
  ): { block: TaskBlock | LinkBoxBlock | null; used: number } {
    const name = lineText(opened.rest).trim();
    const what = opened.kind === "task" ? "A Task" : "A Link box";
    let closes: TaskCloses | null = null;
    let answerWords: number | null = null;
    let answerFewest: number | null = null;
    let driveOnly = false;
    let minutes: number | null = null;
    let linkLabel = "";
    let question = "";
    let used = 0;
    for (; from + used < tokens.length; used += 1) {
      const setting = boldLabelled(tokens[from + used], NEW_KIND_SETTING);
      if (!setting) break;
      const words = lineText(setting.rest).trim();
      if (setting.label === "label on the link box") {
        linkLabel = words;
        continue;
      }
      if (setting.label === "question for the short answer") {
        question = words;
        continue;
      }
      for (const segment of splitRuns(setting.rest, " · ").map(lineText).map((text) => text.trim()).filter(Boolean)) {
        const closing = CLOSES_WORDS.exec(segment);
        const time = /^(\d{1,3})\s+minutes?$/i.exec(segment);
        if (closing && opened.kind === "task") {
          closes = CLOSES_OF[closing[1].toLowerCase()];
          const range = closing[2] ? rangeIn(closing[2]) : null;
          answerWords = range ? range.max : null;
          answerFewest = range ? range.min : null;
        } else if (/^google drive or docs only$/i.test(segment)) {
          driveOnly = true;
        } else if (/^any site$/i.test(segment)) {
          driveOnly = false;
        } else if (time) {
          minutes = Number(time[1]);
        } else {
          this.problems.push(`${where}: “${segment}” isn’t something ${what.toLowerCase()} can be set to.`);
        }
      }
    }
    const body: Token[] = [];
    for (; from + used < tokens.length; used += 1) {
      const token = tokens[from + used];
      // Only a block's own opening line ends what to do: a plain paragraph of it that starts "Fill in" or "Talk" stays.
      if (endsNewKindWords(token) || token.type === "heading" || token.type === "table") break;
      if (token.type === "list" && this.sourcesFrom(token as Tokens.List)) break;
      body.push(token);
    }
    if (!name) {
      this.problems.push(`${where}: ${what} line needs ${opened.kind === "task" ? "a title" : "a label"} after it.`);
      return { block: null, used };
    }
    if (opened.kind === "linkBox") {
      const hint = body
        .filter((token) => token.type === "paragraph")
        .map((token) => lineText(paragraphRuns(token, this.counts)))
        .join(" ")
        .trim();
      if (body.some((token) => token.type !== "paragraph" && token.type !== "space")) {
        this.problems.push(`${where}: under a Link box line goes one line of words, nothing more.`);
      }
      return { block: { id: opened.id, type: "linkBox", label: name, hint, driveOnly, minutes }, used };
    }
    if (closes === null) {
      this.problems.push(`${where}: say what finishes the task “${name}” on a Settings line: a tick, a link, a short answer, or a link and a short answer.`);
      closes = "tick";
    }
    return {
      block: {
        id: opened.id,
        type: "task",
        title: name,
        what: proseOf(body, this.counts, this.leftOut),
        closes,
        linkLabel,
        question,
        answerWords,
        // No key for none, as the store reads a task with no fewest.
        ...(answerFewest !== null ? { answerFewest } : {}),
        driveOnly,
        minutes,
      },
      used,
    };
  }

  // ---- In the session and Go further inside a section ----

  /**
   * "**In the session** {10 min} {#is-...}" or "**Go further (optional)**
   * {#gf-...}" inside a section, and what follows it, up to the next block's
   * own line (as a task's words end), a heading, or a list of readings that
   * carry their id marks (the section's own, as "Copy as Markdown" writes
   * them). In the session: a list of readings with no marks is its own
   * words, split at "Before you come" as at the top of a week, and the check
   * says so, so nothing written under it becomes one of the section's
   * readings, public and counted, by where it sits. Go further: its
   * introduction, then its own list of sources (`isSourcesList`), where it
   * ends, so a reading of the section after it stays the section's.
   */
  placedBlock(opened: PlacedLine, tokens: readonly Token[], from: number, where: string): { block: InTheSessionBlock | GoFurtherBlock | null; used: number } {
    const taken: Token[] = [];
    let used = 0;
    let readingsKept = false;
    for (; from + used < tokens.length; used += 1) {
      const token = tokens[from + used];
      if (endsNewKindWords(token) || token.type === "heading") break;
      if (token.type === "list" && isMarkedSourceList(token as Tokens.List)) break;
      if (token.type === "list" && isSourceList(token as Tokens.List)) readingsKept = true;
      taken.push(token);
      if (opened.kind === "goFurther" && token.type === "list" && isSourcesList(token as Tokens.List)) {
        used += 1;
        break;
      }
    }
    if (opened.kind === "inTheSession") {
      const session = this.inTheSession(opened.id, taken);
      if (session.body.length === 0 && session.beforeYouCome.length === 0) {
        this.problems.push(`${where}: an In the session line needs its words under it.`);
        return { block: null, used };
      }
      if (readingsKept) {
        this.leftOut.push(
          `${where}: the list of readings under its In the session line is read as part of In the session, not as the section’s readings. A reading of the section goes before that line, or carries its id mark.`,
        );
      }
      return { block: withSwitchesSet({ ...session, ...minutesKey(opened.minutes) }, opened.switches), used };
    }
    if (!taken.some((token) => token.type === "list" && isSourceList(token as Tokens.List))) {
      this.problems.push(`${where}: a Go further line needs its list of sources under it, each starting with its kind (“Read:”, “Watch:”).`);
      return { block: null, used };
    }
    return { block: this.goFurther(opened.id, opened.heading, taken), used };
  }

  // ---- A part ----

  part(heading: Tokens.Heading, tokens: readonly Token[], partNumber: number): PartBlock {
    const { id, minutes, text, after } = headingParts(heading, this.counts);
    const found = PART_HEADING.exec(text);
    const title = (found ? found[2] : text).trim();
    const where = `Part ${partNumber}`;
    if (minutes !== null) {
      this.problems.push(`${where}: a section’s time is its blocks’ minutes added up, so its heading carries no time mark. Put each block’s minutes beside its own id.`);
    }
    const body = this.partBody(tokens, where, title, after);
    const part: PartBlock = { id, type: "part", title, time: body.time, framing: body.framing, blocks: body.blocks, ...(body.due ? { due: body.due } : {}) };
    if (body.packTable) this.packTables.push(partNumber);
    this.addTalkFromTitle(part);
    if (this.namedParts.has(partNumber) || this.namedParts.has(0)) this.checklistFromList(part);
    return part;
  }

  /** "Your 2-minute pitch", "Your rival plan, a 2-minute brief": a talk to get ready for, at the end of the part. */
  addTalkFromTitle(part: PartBlock): void {
    const talk = talkIn(part.title);
    if (!talk || part.blocks.some((block) => block.type === "cases")) return;
    const given = part.blocks.find((block): block is ChooseOneBlock => block.type === "chooseOne");
    const block: CasesBlock = {
      id: "",
      type: "cases",
      heading: "",
      intro: [],
      talk,
      prepare: [],
      givenBy: given?.givenBy ?? "fellow",
      groupLabel: "",
      startLabel: "Start here",
      groups: [],
      note: [],
    };
    this.rules.set(block, { rule: "partTitle", followsChooseOne: given !== undefined });
    part.blocks.push(block);
  }

  /**
   * A part This week names that holds nothing to tick or write in (week 6's
   * "go deep on one route"): its first bulleted list is its checklist, so
   * the part can be done.
   */
  checklistFromList(part: PartBlock): void {
    if (part.blocks.some((block) => block.type !== "text" && block.type !== "table")) return;
    const lift = (prose: Prose): { before: Prose; items: Run[][]; after: Prose } | null => {
      const at = prose.findIndex((p) => p.type === "ul");
      const list = prose[at];
      if (at < 0 || !list || list.type !== "ul") return null;
      return { before: prose.slice(0, at), items: list.items.map((item) => item.runs), after: prose.slice(at + 1) };
    };
    const toChecklist = (items: Run[][]): ChecklistBlock => ({
      id: "",
      type: "checklist",
      items: items.map((runs) => ({ id: "", title: runsText(runs), mirrorToMyWork: false })),
    });
    const plain = (body: Prose): TextBlock => ({ id: "", type: "text", role: "plain", heading: "", time: "", body });
    const inFraming = lift(part.framing);
    if (inFraming) {
      part.framing = inFraming.before;
      part.blocks.unshift(toChecklist(inFraming.items), ...(inFraming.after.length > 0 ? [plain(inFraming.after)] : []));
      return;
    }
    for (let i = 0; i < part.blocks.length; i += 1) {
      const block = part.blocks[i];
      if (block.type !== "text") continue;
      const inText = lift(block.body);
      if (!inText) continue;
      const replaced: PartChild[] = [
        ...(inText.before.length > 0 ? [{ ...block, body: inText.before }] : []),
        toChecklist(inText.items),
        ...(inText.after.length > 0 ? [plain(inText.after)] : []),
      ];
      part.blocks.splice(i, 1, ...replaced);
      return;
    }
  }

  /**
   * A part's blocks, from the tokens under its heading. Prose before its
   * first block of its own is the part's framing; prose after one is plain
   * text. A line holding only an id starts a block of its own (plain text, or
   * the table after it). A part whose title says it is the week's written
   * answer (or written piece) holds the written answer even with no
   * "Written answer" line (see `answerRange`).
   */
  partBody(
    tokens: readonly Token[],
    where: string,
    title: string,
    headingTime: string,
  ): { framing: Prose; blocks: PartChild[]; time: string; packTable: boolean; due: When | null } {
    const blocks: PartChild[] = [];
    let due: When | null = null;
    const framing: Token[] = [];
    let pendingText: { id: string; heading: string; tokens: Token[] } | null = null;
    let time = headingTime;
    let packTable = false;
    let start = 0;
    /** The token a Reflect line with its prompt inline was read from, to join a second one to it. */
    let lastInlineReflect = -1;
    /** A Choose one line's id and who gives its packs out, waiting for its table. */
    let choose: { id: string; givenBy: GivenBy | null; questions: Token[] } | null = null;

    const flushText = () => {
      if (!pendingText) return;
      const body = proseOf(pendingText.tokens, this.counts, this.leftOut);
      if (body.length > 0 || pendingText.heading) {
        blocks.push({ id: pendingText.id, type: "text", role: "plain", heading: pendingText.heading, time: "", body });
      }
      pendingText = null;
    };
    const addText = (token: Token) => {
      if (choose) choose.questions.push(token);
      else if (pendingText) pendingText.tokens.push(token);
      else if (blocks.length === 0) framing.push(token);
      else pendingText = { id: "", heading: "", tokens: [token] };
    };

    // With no time on its heading, a short time line straight under it is the part's time: never a block's own
    // opening line ("**Reflect** {5 min}", "**In the session** {5 min} {#is-...}") or the section's Due line.
    const opensSomething = (token: Token) => this.isBoundary(token) || boldLabelled(token, /^(due)\s*:$/i) !== null;
    if (!time && tokens[0]?.type === "paragraph" && !opensSomething(tokens[0])) {
      const text = lineText(paragraphRuns(tokens[0], this.counts));
      if ((isTime(text) || timeWordsIn(text)) && !/[.!?]$/.test(text)) {
        time = capitaliseText(text);
        start = 1;
      }
    }

    // The section's own Due: "**Due:** before the session", one line straight under its heading (and its time), its
    // words exactly one of the three the writer writes. Any other words keep the line as words, every one of them.
    const dueLine = tokens[start] ? boldLabelled(tokens[start], /^(due)\s*:$/i) : null;
    if (dueLine) {
      const said = dueLineWhen(lineText(dueLine.rest));
      if (said && !dueLine.id && splitLines(inlineRuns((tokens[start] as Tokens.Paragraph).tokens, {}, { images: 0, refused: [] })).length === 1) {
        due = said;
        start += 1;
      } else {
        this.leftOut.push(
          `${where}: the “Due:” line under its heading isn’t “before the session”, “by the end of the day before the session” or “at the session” and nothing more, so it stays as words.`,
        );
      }
    }

    // The written answer written the guide's way, with no line of its own.
    const labelled = tokens.some(
      (token) => token.type === "paragraph" && labelOf(takeId(tokensLine((token as Tokens.Paragraph).tokens, { images: 0, refused: [] })).runs)?.label === "written answer",
    );
    const answerPart = /\bwritten (?:answer|piece)\b/i.test(title) && !labelled;
    const answer = answerPart ? answerRange(tokens, start) : null;

    for (let i = start; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (answer && i === answer.from) {
        flushText();
        const block = this.writtenAnswerFrom(tokens.slice(answer.from, answer.guidance), tokens.slice(answer.guidance, answer.to), timeWordsIn(title) ?? timeWordsIn(time), where);
        const send = tokens[answer.to];
        const sent = send && isSendLine(send) ? whenIn((send as Tokens.Paragraph).text) : null;
        if (sent) {
          block.due = sent;
          this.dueSaid.add(block);
        }
        blocks.push(block);
        i = answer.to;
        continue;
      }
      if (isSendLine(token)) {
        // The site says when it is due: the line's own words set the rule.
        const sendDue = whenIn((token as Tokens.Paragraph).text);
        const last = blocks[blocks.length - 1];
        if (sendDue && last?.type === "writtenAnswer") {
          last.due = sendDue;
          this.dueSaid.add(last);
        }
        continue;
      }
      const ownId = standaloneId(token);
      if (ownId) {
        flushText();
        const next = tokens[i + 1];
        if (next?.type === "table") {
          blocks.push(this.table(ownId, next as Tokens.Table));
          i += 1;
        } else {
          pendingText = { id: ownId, heading: "", tokens: [] };
        }
        continue;
      }
      if (token.type === "heading") {
        flushText();
        const { id, text } = headingParts(token as Tokens.Heading, this.counts);
        pendingText = { id, heading: text, tokens: [] };
        continue;
      }
      const opened = newKindLine(token);
      if (opened) {
        flushText();
        const { block, used } = this.newKind(opened, tokens, i + 1, where);
        if (block) blocks.push(block);
        i += used;
        continue;
      }
      const placed = placedLine(token);
      if (placed) {
        flushText();
        const { block, used } = this.placedBlock(placed, tokens, i + 1, where);
        if (block) blocks.push(block);
        i += used;
        continue;
      }
      if (token.type === "paragraph") {
        // A block's own line ends with its marks: its id, and its minutes when it has them ("{10 min}").
        const { id, minutes, runs } = takeMarks(splitLines(inlineRuns((token as Tokens.Paragraph).tokens, {}, this.counts))[0] ?? []);
        const label = labelOf(runs);
        if (!label) {
          addText(token);
          continue;
        }
        flushText();
        const following = tokens[i + 1];
        if (label.label === "reflect") {
          const { block, used } = this.reflection(id, label.rest, following, minutes);
          const last = blocks[blocks.length - 1];
          // Two Reflect lines in a row, each with its prompt inline, are one stop.
          const joins =
            block !== null &&
            used === 0 &&
            !id &&
            last?.type === "reflection" &&
            lastInlineReflect === i - 1 &&
            last.prompts.length + block.prompts.length <= L.maxReflectionPrompts;
          if (joins) last.prompts.push(...block.prompts);
          else if (block) blocks.push(block);
          lastInlineReflect = used === 0 ? i : -1;
          i += used;
        } else if (label.label === "choose one") {
          const segments = splitRuns(label.rest, " · ").map(lineText);
          choose = { id, givenBy: segments.map(givenByIn).find((given): given is GivenBy => given !== null) ?? null, questions: [] };
        } else if (label.label === "written answer") {
          const detail = lineText(label.rest);
          const { block, used } = this.labelledAnswer(id, detail, tokens, i + 1, where);
          if (block) blocks.push({ ...block, ...minutesKey(minutes) });
          if (block && whenIn(detail)) this.dueSaid.add(blocks[blocks.length - 1] as WrittenAnswerBlock);
          i += used;
        } else if (label.label === "fill in") {
          const { block, used } = this.fillIn(id, label.rest, following, where, minutes);
          if (block) blocks.push(block);
          i += used;
        } else if (label.label === "checklist") {
          if (following?.type === "list") {
            blocks.push(this.checklist(id, following as Tokens.List, minutes));
            i += 1;
          } else {
            this.problems.push(`${where}: a Checklist line needs its items listed under it.`);
          }
        } else if (label.label === "talk") {
          const { block, used } = this.talk(id, label.rest, tokens, i + 1, "", minutes);
          blocks.push(block);
          i += used;
        }
        continue;
      }
      if (token.type === "list") {
        const list = token as Tokens.List;
        const sources = choose ? null : this.sourcesFrom(list);
        if (sources) {
          flushText();
          blocks.push(...sources);
          continue;
        }
        if (!choose && list.items.length > 0 && list.items.every((item) => item.task)) {
          flushText();
          blocks.push(this.checklist("", list));
          continue;
        }
        addText(token);
        continue;
      }
      if (token.type === "table") {
        const table = token as Tokens.Table;
        const packs = this.packsFromTable(table);
        if (!packs) {
          if (choose) {
            this.problems.push(`${where}: a Choose one line needs a table of packs after it, with a Read column and a Time column.`);
            choose = null;
          }
          flushText();
          blocks.push(this.table("", table));
          continue;
        }
        // Questions to read the packs against: what the Choose one line led
        // into, or in the guide's shape the last list just before the table
        // and the lines after it.
        let questions: Token[] = choose?.questions ?? [];
        if (!choose) {
          const holder = pendingText ? pendingText.tokens : blocks.length === 0 ? framing : null;
          if (holder) {
            const listAt = holder.map((t) => t.type).lastIndexOf("list");
            if (listAt >= 0 && holder.slice(listAt + 1).every((t) => t.type === "paragraph") && holder.length - listAt <= 3) {
              questions = holder.splice(listAt);
            }
          }
        }
        const from = choose?.givenBy ? null : givenByFrom([...framing, ...(pendingText?.tokens ?? [])], this.counts, choose !== null);
        const givenBy = choose?.givenBy ?? from?.givenBy ?? "facilitator";
        flushText();
        const block: ChooseOneBlock = {
          id: choose?.id ?? "",
          type: "chooseOne",
          form: "table",
          title: packs.title,
          givenBy,
          kind: "read",
          time: "",
          noteHeading: packs.noteHeading,
          questions: proseOf(questions, this.counts, this.leftOut),
          packs: packs.packs,
        };
        this.rules.set(block, from ? from.rule : saidRule("chooseOne", givenBy));
        blocks.push(block);
        if (!choose) packTable = true;
        choose = null;
        continue;
      }
      if (token.type === "code") {
        const template = fillInFromTemplate((token as Tokens.Code).text);
        if (template) {
          flushText();
          blocks.push(template);
          continue;
        }
      }
      addText(token);
    }
    flushText();
    if (choose) this.problems.push(`${where}: a Choose one line needs a table of packs after it.`);
    if (answerPart && !answer) this.problems.push(`${where} is the week’s written answer, but its question couldn’t be found: put the question in its own paragraph.`);
    // A written answer in a section with a Due takes the section's: a due of its own that says otherwise is said, and goes.
    if (due && blocks.some((block) => block.type === "writtenAnswer" && this.dueSaid.has(block) && block.due !== due)) {
      this.leftOut.push(`${where}: its written answer is due when the section is, by the section’s “Due:” line, so the due on the answer’s own line is left out.`);
    }
    return { framing: proseOf(framing, this.counts, this.leftOut), blocks, time, packTable, due };
  }

  /**
   * The written answer from its tokens: the question, then the guidance.
   * With no word range, the question's last numbered list of bold headings
   * is its boxes (Technical AI Safety week 6's one-page plan); a word range
   * is counted over one box, so with one the headings stay in the question.
   * Boxes that carry ids are boxes whatever else is said, so a word range
   * beside them is kept, for the check to refuse.
   */
  writtenAnswerFrom(question: readonly Token[], guidance: readonly Token[], words: WordRange | null, where: string): WrittenAnswerBlock {
    let boxes: AnswerBox[] = [];
    let promptTokens = [...question];
    for (let listAt = question.length - 1; listAt >= 0; listAt -= 1) {
      const token = question[listAt];
      if (token.type !== "list" || !(token as Tokens.List).ordered) continue;
      const list = token as Tokens.List;
      const labelled = list.items.map((item) => this.answerBox(item));
      const withIds = list.items.every((item) => readItem(item, { images: 0, refused: [] }).id !== "");
      if (labelled.every(Boolean) && (!words || withIds)) {
        boxes = labelled as AnswerBox[];
        promptTokens = [...question.slice(0, listAt), ...question.slice(listAt + 1)];
      }
      break;
    }
    const prompt = proseOf(promptTokens, this.counts, this.leftOut);
    if (prompt.length === 0) this.problems.push(`${where}’s written answer has no question.`);
    return {
      id: "",
      type: "writtenAnswer",
      prompt,
      boxes,
      guidance: proseOf(guidance.filter((token) => !isSendLine(token)), this.counts, this.leftOut),
      words,
      due: "dayBefore",
    };
  }

  /** "1. **What I bring:** your subject, skills, and anything you've made. {#id}" as a labelled box. */
  answerBox(item: Tokens.ListItem): AnswerBox | null {
    const { id, first, rest } = readItem(item, this.counts);
    const runs = trimStart(joinLines([first, ...rest]));
    const boldEnd = runs.findIndex((run) => !run.bold && run.text.trim() !== "");
    const labelRuns = boldEnd < 0 ? runs : runs.slice(0, boldEnd);
    if (labelRuns.length === 0 || !labelRuns.some((run) => run.bold)) return null;
    const label = lineText(labelRuns).replace(/[:.,]\s*$/, "").trim();
    const hint = boldEnd < 0 ? "" : lineText(runs.slice(boldEnd));
    return label ? { id, label, hint } : null;
  }

  /** "**Written answer** · 250 to 350 words · due by the end of the day before the session" and what follows it. */
  labelledAnswer(id: string, detail: string, tokens: readonly Token[], from: number, where: string): { block: WrittenAnswerBlock | null; used: number } {
    const words = wordsIn(detail);
    const due = whenIn(detail) ?? "dayBefore";
    let used = 0;
    while (from + used < tokens.length) {
      const token = tokens[from + used];
      if (this.isBoundary(token) || token.type === "table" || token.type === "heading") break;
      if (token.type === "list" && !(token as Tokens.List).ordered && this.sourcesFrom(token as Tokens.List)) break;
      used += 1;
    }
    const range = tokens.slice(from, from + used);
    if (range.length === 0) {
      this.problems.push(`${where}: the Written answer line needs its question in the paragraph after it.`);
      return { block: null, used: 0 };
    }
    const guidanceAt = range.findIndex((token) => token.type === "paragraph" && GUIDANCE.test((token as Tokens.Paragraph).text));
    const at = guidanceAt >= 0 ? guidanceAt : range.length;
    const block = this.writtenAnswerFrom(range.slice(0, at), range.slice(at), words, where);
    return { block: { ...block, id, due }, used };
  }

  // ---- The case study ----

  /** The case study at the top of a week; `minutes` from its heading's mark ("## Your case study {15 min} {#cs-...}"). */
  cases(id: string, heading: string, tokens: readonly Token[], minutes: number | null): CasesBlock | null {
    const subsections = sectionsAt(tokens, 3);
    const lead = subsections[0].tokens;
    const tableAt = lead.findIndex((token) => token.type === "table");
    const before = tableAt >= 0 ? lead.slice(0, tableAt) : lead;
    const after = tableAt >= 0 ? lead.slice(tableAt + 1) : [];
    // A Talk line (the canonical shape), intro paragraphs, a "Prepare ..." paragraph and its list.
    const talkAt = before.findIndex(
      (token) => token.type === "paragraph" && labelOf(takeId(tokensLine((token as Tokens.Paragraph).tokens, this.counts)).runs)?.label === "talk",
    );
    let block: CasesBlock;
    if (talkAt >= 0) {
      const runs = takeId(tokensLine((before[talkAt] as Tokens.Paragraph).tokens, this.counts)).runs;
      const { block: talk } = this.talk(id, labelOf(runs)?.rest ?? [], before, talkAt + 1, heading, minutes);
      block = { ...talk, intro: [...proseOf(before.slice(0, talkAt), this.counts, this.leftOut), ...talk.intro] };
      const rule = this.rules.get(talk);
      if (rule) this.rules.set(block, rule);
    } else {
      block = this.talk(id, [], before, 0, heading, minutes).block;
      // The guide's own case study names its talk in its words ("Prepare a 3-minute talk").
      block.talk =
        talkIn(runsText(block.prepare.flatMap((p) => (p.type === "p" ? p.runs : [])))) ??
        talkIn(runsText(block.intro.flatMap((p) => (p.type === "p" ? p.runs : []))));
    }
    const groups: CaseGroup[] = [];
    if (tableAt >= 0) {
      const read = this.caseTable(lead[tableAt] as Tokens.Table);
      block.groupLabel = read.groupLabel;
      block.startLabel = read.startLabel;
      groups.push(...read.groups);
    }
    // Groups written as headings over their own tables.
    for (const subsection of subsections.slice(1)) {
      const { text } = headingParts(subsection.heading as Tokens.Heading, this.counts);
      const name = /^all\s+\d+\s+cases\b/i.test(text) ? "" : text.replace(/\s*\(\d+\s+cases?\)\s*$/i, "").trim();
      for (const token of subsection.tokens) {
        if (token.type !== "table") continue;
        const read = this.caseTable(token as Tokens.Table);
        block.startLabel = read.startLabel;
        groups.push(...read.groups.map((group) => ({ ...group, name: group.name || name })));
      }
    }
    block.groups = groups.filter((group) => group.cases.length > 0);
    block.note = proseOf(after, this.counts, this.leftOut);
    if (block.groups.length === 0 && !block.talk) {
      this.problems.push(`“${heading}” has no cases and no talk: give it a table of cases, or a Talk line.`);
      return null;
    }
    return block;
  }

  /**
   * A table of cases: Case, What happened, and Start here (or Where to
   * start), perhaps after a column that groups them ("Pathway"). A content
   * note written into "What happened" is the case's own.
   */
  caseTable(table: Tokens.Table): { groupLabel: string; startLabel: string; groups: CaseGroup[] } {
    const header = table.header.map((cell) => lineText(tokensLine(cell.tokens, this.counts)));
    const caseAt = Math.max(0, header.findIndex((text) => /^case$/i.test(text.trim())));
    const whatAt = header.findIndex((text) => /what happened/i.test(text));
    const startAt = header.length - 1;
    const groupLabel = caseAt > 0 ? header[0] : "";
    const groups: CaseGroup[] = [];
    for (const cells of table.rows) {
      const lines = cells.map((cell) => tokensLine(cell.tokens, this.counts));
      const { id, runs } = takeId(lines[caseAt] ?? []);
      const title = lineText(runs);
      if (!title) continue;
      const { what, contentNote } = splitContentNote(whatAt >= 0 ? (lines[whatAt] ?? []) : []);
      const item: Case = { id, title, what, start: line(lines[startAt] ?? []), contentNote };
      const name = groupLabel ? lineText(lines[0] ?? []) : "";
      const group = groups.find((g) => g.name === name);
      if (group) group.cases.push(item);
      else groups.push({ name, packId: null, cases: [item] });
    }
    return { groupLabel, startLabel: header[startAt] || "Start here", groups };
  }

  // ---- In the session, the hands-on route ----

  inTheSession(id: string, tokens: readonly Token[]): InTheSessionBlock {
    const at = tokens.findIndex((token) => token.type === "paragraph" && /^\**before you come\b/i.test((token as Tokens.Paragraph).text.trim()));
    const body = at >= 0 ? tokens.slice(0, at) : tokens;
    const beforeYouCome = at >= 0 ? tokens.slice(at) : [];
    return { id, type: "inTheSession", body: proseOf(body, this.counts, this.leftOut), beforeYouCome: proseOf(beforeYouCome, this.counts, this.leftOut) };
  }

  handsOn(id: string, heading: string, tokens: readonly Token[]): HandsOnBlock {
    return { id, type: "handsOn", heading, body: proseOf(tokens, this.counts, this.leftOut) };
  }
}

/** "A strong answer ...", "Your answer to the question in bold is your position. ...": the guidance starts here. */
const GUIDANCE = /^(?:a strong (?:answer|memo|plan)|your answer to the question in bold)\b/i;

/**
 * Where the written answer sits in a part written the guide's way, as
 * indices into the part's tokens: the question starts at the first wholly
 * bold paragraph, or else at the first paragraph after the one that says
 * "This is the week's ..."; "A strong answer ..." starts its guidance; the
 * line that says where to send it ends it. Null when there is no question.
 */
function answerRange(tokens: readonly Token[], start: number): { from: number; guidance: number; to: number } | null {
  const counts = { images: 0, refused: [] };
  const paragraphs: number[] = [];
  for (let i = start; i < tokens.length; i += 1) if (tokens[i].type === "paragraph" && !isSendLine(tokens[i])) paragraphs.push(i);
  if (paragraphs.length === 0) return null;
  const bold = paragraphs.find((i) => allBold(paragraphRuns(tokens[i], counts)));
  let from = bold ?? paragraphs[0];
  if (bold === undefined && /^this is the week[’']s\b/i.test((tokens[paragraphs[0]] as Tokens.Paragraph).text)) {
    from = paragraphs[1] ?? -1;
  }
  if (from < 0) return null;
  const send = tokens.findIndex((token, i) => i > from && isSendLine(token));
  const to = send >= 0 ? send : tokens.length;
  const guidanceAt = tokens.findIndex((token, i) => i > from && i < to && token.type === "paragraph" && GUIDANCE.test((token as Tokens.Paragraph).text));
  return { from, guidance: guidanceAt >= 0 ? guidanceAt : to, to };
}

/** ", Ada Example, 2024. About 22 minutes; the first half is enough. A note." */
function afterTitle(after: readonly RawRun[], kind: SourceKind): Pick<SourceFields, "by" | "date" | "time" | "compute" | "note"> {
  let by = "";
  let date = "";
  let time = "";
  let compute = "";
  let rest: RawRun[] = [...after];
  // Who and when: the words up to the first full stop, when no link comes first.
  const end = sentenceEnd(rest);
  const headEnd = end < 0 ? rawText(rest).length : end;
  if (/^\s*,/.test(rawText(rest)) && !linkBefore(rest, headEnd)) {
    const [headRuns, tail] = cutAt(rest, headEnd);
    const parts = rawText(headRuns).replace(/^\s*,\s*/, "").split(/,\s+/).map((part) => part.trim()).filter(Boolean);
    if (parts.length > 0 && isDate(parts[parts.length - 1])) date = parts.pop() as string;
    by = parts.join(", ");
    rest = dropChars(tail, 1);
  } else if (/^\s*\./.test(rawText(rest))) {
    rest = dropChars(rest, rawText(rest).indexOf(".") + 1);
  }
  rest = trimStart(rest);
  // How long: a first sentence that starts with a time, up to a semicolon.
  const first = sentenceEnd(rest);
  const firstText = rawText(rest).slice(0, first < 0 ? undefined : first);
  if (TIME_FIRST.test(firstText.trim()) && !linkBefore(rest, firstText.length)) {
    const semicolon = firstText.indexOf(";");
    if (semicolon >= 0) {
      time = firstText.slice(0, semicolon).trim();
      rest = capitalise(dropChars(rest, semicolon + 1));
    } else {
      time = firstText.trim();
      rest = trimStart(dropChars(rest, first < 0 ? firstText.length : first + 1));
    }
  } else if (first >= 0 && sentenceEnd(dropChars(rest, first + 1)) < 0 && !rest.some((run) => run.href)) {
    // One sentence that ends ", about 10 minutes.": the time is its end.
    const tailTime = /,\s*((?:about |nearly |around )?\d[\d.,]*\s*(?:to\s*\d+\s*)?(?:minutes?|hours?))\s*\.?\s*$/i.exec(rawText(rest));
    if (tailTime) {
      time = tailTime[1].trim();
      rest = [...cutAt(rest, tailTime.index)[0], { text: "." }];
    }
  }
  // What a notebook needs to run: a sentence starting "Runs on" or "Needs".
  if (kind === "notebook") {
    const text = rawText(rest);
    const found = /(^|\.\s+)((?:Runs on|Needs)\b[^.]*)\./.exec(text);
    if (found) {
      compute = found[2].trim();
      const from = found.index + found[1].length;
      rest = [...cutAt(rest, from)[0], ...cutAt(rest, from + found[2].length + 1)[1]];
    }
  }
  return {
    by: by,
    date: date,
    time: capitaliseText(time),
    compute: compute,
    note: line(capitalise(rest)),
  };
}

/**
 * The week in some Markdown, read into blocks (ids as written, "" where
 * none), with the title from its first line and what could not be read.
 *
 * NOT YET A WEEK TO STORE OR DRAW. Ids are not settled here, so nothing that
 * points at an id is filled in: This week's `covers` are empty and a case
 * group's `packId` is null. `readPastedWeek` (`paste.ts`) is the one way in:
 * it keeps or mints the ids (`merge.ts`) and then works out what points at
 * what (`finishWeekBlocks`). Anything that wants a week's blocks from its
 * Markdown, a page's preview included, goes through it.
 */
export function readWeekMarkdown(markdown: string): ParsedWeek {
  const reader = new Reader();
  const tokens = marked.lexer(markdown, { gfm: true });
  const blocks: TopBlock[] = [];
  let title = "";
  let weekNumber: number | null = null;
  let partNumber = 0;

  const titleAt = tokens.findIndex((token) => token.type === "heading" && (token as Tokens.Heading).depth === 1);
  if (titleAt >= 0) {
    const text = lineText(takeId(tokensLine((tokens[titleAt] as Tokens.Heading).tokens, reader.counts)).runs);
    const found = /^week\s+(\d+)\s*[:.·-]\s*(.*)$/i.exec(text);
    weekNumber = found ? Number(found[1]) : null;
    title = (found ? found[2] : text).trim();
  }
  const rest = tokens.filter((_, i) => i !== titleAt);

  for (const section of sectionsAt(rest, 2)) {
    if (!section.heading) {
      // Under the title and before the first section: plain text at the top,
      // then any parts written without a section around them.
      const parts = sectionsAt(section.tokens, 3);
      const lead = parts[0].tokens;
      if (lead.length > 0) {
        const id = standaloneId(lead[0]) ?? "";
        const body = proseOf(id ? lead.slice(1) : lead, reader.counts, reader.leftOut);
        if (body.length > 0) blocks.push({ id, type: "text", role: "plain", heading: "", time: "", body });
      }
      for (const sub of parts.slice(1)) partNumber = topSubsection(reader, sub, blocks, partNumber, "section");
      continue;
    }
    if (section.heading.depth === 1) {
      reader.problems.push("The Markdown has more than one title line (a line starting “# ”): keep one, for the week.");
      continue;
    }
    const { id, minutes, switches, text, after } = headingParts(section.heading, reader.counts);
    if (PART_HEADING.test(text)) {
      // A part written as a section: everything under it is the part's.
      partNumber += 1;
      blocks.push(reader.part(section.heading, section.tokens, partNumber));
      continue;
    }
    const kind = sectionKind(text);
    const parts = sectionsAt(section.tokens, 3);
    const lead = parts[0].tokens;
    switch (kind) {
      case "thisWeek": {
        const block = reader.thisWeek(id, lead);
        if (block) blocks.push(block);
        break;
      }
      case "why": {
        // "After this week you can:" and its list are the outcomes, after Why this week.
        const at = lead.findIndex((token) => isOutcomesLine(token, reader.counts));
        blocks.push({ id, type: "text", role: "why", heading: text, time: "", body: proseOf(at >= 0 ? lead.slice(0, at) : lead, reader.counts, reader.leftOut) });
        if (at >= 0) {
          const outcomesLine = isOutcomesLine(lead[at], reader.counts) as { id: string; text: string };
          blocks.push(reader.outcomes(outcomesLine.id, outcomesLine.text, lead.slice(at + 1)));
        }
        break;
      }
      case "outcomes":
        blocks.push(reader.outcomes(id, text, lead));
        break;
      case "contentNote":
        blocks.push(reader.contentNote(id, lead));
        break;
      case "before": {
        let time = after;
        let body = lead;
        if (!time && lead[0]?.type === "paragraph") {
          const firstText = lineText(paragraphRuns(lead[0], reader.counts));
          if (isTime(firstText) && !/[.!?]$/.test(firstText)) {
            time = capitaliseText(firstText);
            body = lead.slice(1);
          }
        }
        blocks.push({ id, type: "text", role: "before", heading: text, time, body: proseOf(body, reader.counts, reader.leftOut) });
        break;
      }
      case "inTheSession":
        // Its minutes and its switches from its heading's marks ("## In the session {in pairs} {10 min} {#is-...}"); a switch
        // its line does not mark is where its words put it, as the panel's first flip leaves it (`withSwitchesSet`).
        blocks.push(withSwitchesSet({ ...reader.inTheSession(id, lead), ...minutesKey(minutes) }, switches));
        break;
      case "goFurther":
        blocks.push(reader.goFurther(id, text, lead));
        break;
      case "handsOn":
        // Everything under it, sub-headings included, is the route's.
        blocks.push(reader.handsOn(id, lineText(takeId(tokensLine(section.heading.tokens, reader.counts)).runs), section.tokens));
        continue;
      case "cases": {
        // Its own sub-headings are its groups of cases.
        const block = reader.cases(id, text, section.tokens, minutes);
        if (block) blocks.push(block);
        continue;
      }
      case "section":
        blocks.push({ id, type: "text", role: "section", heading: text, time: "", body: proseOf(lead, reader.counts, reader.leftOut) });
        break;
    }
    for (const sub of parts.slice(1)) partNumber = topSubsection(reader, sub, blocks, partNumber, kind);
  }

  // A Task or a Link box line anywhere but in a section would be read as words: say so instead.
  const opened = rest.filter((token) => newKindLine(token) !== null).length;
  const read = blocks.reduce(
    (n, block) => n + (block.type === "part" ? block.blocks.filter((child) => child.type === "task" || child.type === "linkBox").length : 0),
    0,
  );
  if (opened > read) {
    reader.problems.push("A Task or a Link box line sits outside a section: move it under a section’s heading (“### Part 2: ...”).");
  }

  const refused = [...new Set(reader.counts.refused)];
  if (refused.length > 0) {
    reader.leftOut.push(
      `${refused.length === 1 ? "A link was" : `${refused.length} links were`} left as words: a link has to start with https:// (or mailto: for an address). ${refused.join(", ")}`,
    );
  }
  if (reader.counts.images > 0) {
    reader.leftOut.push(
      reader.counts.images === 1
        ? "1 picture was left out: the week page shows no pictures."
        : `${reader.counts.images} pictures were left out: the week page shows no pictures.`,
    );
  }
  if (blocks.length === 0) reader.problems.push("Nothing in this Markdown reads as a week: paste the week’s Markdown, starting with its title line.");

  // Braces a mark could be meant by and is not, anywhere: never an id minted from a slip, never braces on a member's page.
  const marks = marksOnEveryLine(tokens);
  reader.problems.push(...marks.slips);
  // Every time mark read is a block's minutes: one where nothing takes minutes is said, never dropped.
  const carried = minutesCarried(blocks);
  if (reader.problems.length === 0 && marks.minutes > carried) {
    const n = marks.minutes - carried;
    reader.problems.push(
      `${n === 1 ? "A time mark (“{25 min}”) sits" : `${n} time marks (“{25 min}”) sit`} where nothing takes minutes. Minutes go beside the id of a block that takes time: a reading, a pack, a Reflect line, a written answer, a talk, fill-in boxes, a checklist or In the session. A task’s and a link box’s go on their Settings line.`,
    );
  }

  return {
    title,
    weekNumber,
    blocks,
    problems: [...new Set(reader.problems)],
    leftOut: [...new Set(reader.leftOut)],
    packTables: reader.packTables,
    dayBeforeSaid: dayBeforeTimeIn(markdown),
    // Every Choose one and Cases block is made through a method that records its rule; null would be a block made without one.
    choices: choiceBlocks(blocks).map((block) => reader.rules.get(block) ?? null),
  };
}

/**
 * One of In the session's switches said twice on its line: "The line “In the
 * session” has both “{in pairs}” and “{not in pairs}”: its line takes one of
 * them, once.", or, the same mark again, "… has “{laptops}” twice: its line
 * takes it once."
 */
function switchTwiceWords(start: string, slip: string, twice: { key: "pairs" | "laptop"; same: boolean }): string {
  if (twice.same) return `The line “${start}” has “${slip}” twice: its line takes it once.`;
  const [on, off] = Object.entries(SESSION_MARKS)
    .filter(([, mark]) => mark.key === twice.key)
    .sort(([, a], [, b]) => Number(b.on) - Number(a.on))
    .map(([words]) => `{${words}}`);
  return `The line “${start}” has both “${on}” and “${off}”: its line takes one of them, once.`;
}

/**
 * EVERY LINE OF THE MARKDOWN'S TEXT HELD TO THE MARKS THE READER KNOWS: each
 * line of every paragraph, heading, list item and table cell (code is never
 * text here, and an escaped brace or a link's words are never a mark). A
 * line may end with its id and its minutes, in either order; braces at its
 * end plainly meant as a mark and not one, and a mark's shape ("{#…",
 * "{25 min") anywhere else on it, are a problem that stops a save, so a
 * typing slip never becomes a new id, a lost time or braces on the page.
 * Every other brace is words, as it always was. Also how many time marks the
 * Markdown holds, for `minutesCarried` to account for.
 */
function marksOnEveryLine(tokens: readonly Token[]): { slips: string[]; minutes: number } {
  const slips: string[] = [];
  let minutes = 0;
  const lines = (inline: readonly Token[] | undefined) => {
    for (const runs of splitLines(inlineRuns(inline, {}, { images: 0, refused: [] }))) {
      const read = lineMarks(runs);
      if (read.minutes !== null) minutes += 1;
      if (!read.slip) continue;
      const words = lineText(runs);
      const start = words.length > 60 ? `${words.slice(0, 60).trimEnd()}…` : words;
      slips.push(
        read.twice
          ? switchTwiceWords(start, read.slip, read.twice)
          : read.slipIsSwitch
          ? `The line “${start}” has “${read.slip}”, which reads as one of In the session’s switches and isn’t one: its line takes “{in pairs}” or “{not in pairs}”, and “{laptops}” or “{no laptops}”, each once.`
          : `The line “${start}” has “${read.slip}”, which reads as a mark and isn’t one: a block’s line ends with its id (“{#…}”) and its minutes (“{25 min}”), in either order. To keep it as words, write “\\{”.`,
      );
    }
  };
  const walk = (list: readonly Token[]) => {
    for (const token of list) {
      if (token.type === "paragraph" || token.type === "heading" || token.type === "text") lines((token as Tokens.Paragraph).tokens);
      else if (token.type === "list") for (const item of (token as Tokens.List).items) walk(item.tokens);
      else if (token.type === "table") {
        const table = token as Tokens.Table;
        for (const cell of [...table.header, ...table.rows.flat()]) lines(cell.tokens);
      } else if (token.type === "blockquote") walk((token as Tokens.Blockquote).tokens);
    }
  };
  walk(tokens);
  return { slips: [...new Set(slips)], minutes };
}

/** How many of the read blocks (and packs) carry minutes from a mark: every kind but a task and a link box, whose minutes are their Settings line's. */
function minutesCarried(blocks: readonly WeekBlock[]): number {
  let carried = 0;
  const count = (block: WeekBlock) => {
    if (block.type === "task" || block.type === "linkBox") return;
    if (block.type === "chooseOne") carried += block.packs.filter((pack) => pack.minutes !== undefined).length;
    else if ((block as { minutes?: unknown }).minutes !== undefined) carried += 1;
  };
  for (const block of blocks) {
    count(block);
    if (block.type === "part") block.blocks.forEach(count);
  }
  return carried;
}

/** A sub-heading at the top of a section: the outcomes, a part, or a section of its own. */
function topSubsection(reader: Reader, sub: Section, blocks: TopBlock[], partNumber: number, within: SectionKind): number {
  const heading = sub.heading as Tokens.Heading;
  const { id, text } = headingParts(heading, reader.counts);
  if (sectionKind(text) === "outcomes") {
    blocks.push(reader.outcomes(id, text, sub.tokens));
    return partNumber;
  }
  if (within === "before" || PART_HEADING.test(text)) {
    const number = partNumber + 1;
    blocks.push(reader.part(heading, sub.tokens, number));
    return number;
  }
  blocks.push({ id, type: "text", role: "section", heading: text, time: "", body: proseOf(sub.tokens, reader.counts, reader.leftOut) });
  return partNumber;
}

// ---------------------------------------------------------------------------
// The same reader of text, for a document that is not a week
// ---------------------------------------------------------------------------

/**
 * What reading some text left out: links kept as words (not https or mailto),
 * pictures, and pieces of HTML. A caller says each, so nothing goes missing
 * without a word.
 */
export type TextLeftOut = { refused: string[]; images: number; leftOut: string[] };

/** An empty record of what reading left out, to hand to the readers below. */
export function noneLeftOut(): TextLeftOut {
  return { refused: [], images: 0, leftOut: [] };
}

/**
 * Some top-level Markdown tokens as prose, read exactly as a week's text is:
 * paragraphs, lists, tables and code, a quote's words kept, a heading kept as
 * a bold line. For a document that is not a week (a course's facilitator
 * guide, `src/lib/courses/facilitatorGuide/`), so one reader decides what a
 * line of text is, wherever it is written. `codeEnds` says whether a block of
 * code keeps the blank lines at its end (a guide's templates do).
 */
export function readProseTokens(tokens: readonly Token[], seen: TextLeftOut, codeEnds: CodeEnds = {}): Prose {
  const counts: InlineCounts = { images: 0, refused: [] };
  const prose = proseOf(tokens, counts, seen.leftOut, codeEnds);
  seen.images += counts.images;
  seen.refused.push(...counts.refused);
  return prose;
}

/**
 * Inline tokens (a heading's, a list item's text) as one canonical line, its
 * words exactly as a week's are read. Line breaks become spaces.
 */
export function readInlineRuns(tokens: readonly Token[] | undefined, seen: TextLeftOut): Run[] {
  const counts: InlineCounts = { images: 0, refused: [] };
  const runs = line(tokensLine(tokens, counts));
  seen.images += counts.images;
  seen.refused.push(...counts.refused);
  return runs;
}
