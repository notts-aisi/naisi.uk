import "server-only";
import { renderToString, type KatexOptions } from "katex";

/**
 * MATHS IN THE TEXT OF A QUESTION A DECIDER WROTE.
 *
 * A question's text is plain text, and `$…$` in it is drawn as maths:
 * `the parameter $\lambda$ from the article`, `$10^7$ tokens`. This is the
 * only text on the site drawn that way. An applicant's answer is never put
 * through here: it goes through `src/lib/answers/answerText.ts`, which draws
 * a `$` as a dollar sign, and `tests/answers-markup-boundary.test.mjs` holds
 * the two apart.
 *
 * `questionSegments` splits the text into text segments and maths segments,
 * and renders each maths segment here, on the server, with KaTeX.
 * `src/components/answers/QuestionText.tsx` draws the segments, and a client
 * component is handed the segments, never this module: it is `server-only`,
 * so KaTeX never reaches a browser bundle.
 *
 * ## Where maths starts and stops
 *
 * A `$` opens maths when the character after it is not white space. The
 * first `$` after it closes it, when that `$` follows a character that is not
 * white space and is not followed by a digit, and the two are on one line.
 * Otherwise the opening `$` is a dollar sign and reading carries on from the
 * next character. So prices read as prices: `between $5 and $10` is text.
 *
 * These draw as text, as typed:
 *  - a `$` with no partner;
 *  - `$$`, which is two dollar signs, never empty maths or display maths
 *    (so `$$x$$` is text too);
 *  - maths KaTeX cannot read, or longer than `MAX_MATHS` characters, which is
 *    drawn as the source text, dollar signs and all;
 *  - maths that uses a command which only moves or paints
 *    (`LAYOUT_COMMANDS`: `\kern`, `\raisebox`, `\rule`, `\colorbox`, `\smash`,
 *    `\phantom` and the rest), drawn as its source text like a mistake.
 *    `maxSize` caps a size a decider types but not a negative one, so
 *    `\kern-1000em` or `\rule[-1000em]{1em}{1em}` could draw over the rest of
 *    the page. Only deciders write question text (an admin, or the lead of an intake for its own questions), so this is a second fence,
 *    not the first: nothing a question needs is lost by it.
 *
 * `\$` is an escaped dollar: outside maths it is drawn as `$`, and inside
 * maths it is KaTeX's own dollar sign and closes nothing.
 *
 * ## How KaTeX is asked
 *
 * `KATEX_OPTIONS`, with the reason for each. Its output is MathML only, so the
 * page needs no stylesheet and no fonts of KaTeX's. With `trust` off, KaTeX
 * refuses every command that could load something or set an attribute
 * (`\href`, `\url`, `\includegraphics`, `\htmlClass` and the rest) and draws
 * its name in the error colour instead. It is asked to throw on a mistake
 * rather than draw its own error markup (a span with an inline style and the
 * parser's message in a title), and the throw is caught here: the maths is
 * drawn as the text the decider typed, as a text node, and nothing is thrown out
 * of this function.
 *
 * Every maths segment's `html` is KaTeX's own output from input a decider wrote,
 * and it is the one thing in this package that is set as HTML. Its type,
 * `RenderedMaths`, is only made here.
 */

declare const RENDERED_BY_KATEX: unique symbol;

/** Markup KaTeX wrote. Only `questionSegments` makes one. */
export type RenderedMaths = string & { readonly [RENDERED_BY_KATEX]: true };

export type QuestionSegment =
  /** Drawn as a text node. */
  | { kind: "text"; text: string }
  /** `source` is what was between the dollar signs; `html` is KaTeX's MathML for it. */
  | { kind: "maths"; source: string; html: RenderedMaths };

/** The longest maths drawn as maths. Longer is drawn as the text it is. */
export const MAX_MATHS = 1000;

/** Commands that only move or paint. Maths that uses one is drawn as its source text. */
export const LAYOUT_COMMANDS = Object.freeze([
  "kern",
  "mkern",
  "mskip",
  "hskip",
  "hspace",
  "raisebox",
  "rule",
  "colorbox",
  "fcolorbox",
  "llap",
  "rlap",
  "clap",
  "mathllap",
  "mathrlap",
  "mathclap",
  "smash",
  "phantom",
  "hphantom",
  "vphantom",
  // KaTeX macros that expand to a kern or a skip with a NEGATIVE amount: the source never says `\kern`, so the
  // list has to name them. (`!` is the one that is not a word.)
  "tmspace",
  "!",
  "negthinspace",
  "negmedspace",
  "negthickspace",
] as const);

/**
 * One of `LAYOUT_COMMANDS`, as a command: the backslash and the name, with no letter after a name made of letters. A
 * name that is not a word (`!`) is a command wherever it stands: after `\!` an x is an x.
 */
const LAYOUT_COMMAND = new RegExp(
  `\\\\(?:(?:${LAYOUT_COMMANDS.filter((name) => /^[A-Za-z]+$/.test(name)).join("|")})(?![A-Za-z])|!)`,
);

/**
 * Whether KaTeX's own markup carries a negative width: a space that pulls the rest of the line back over what is
 * already drawn. A backstop for a macro nobody listed above, checked on what was DRAWN, not on what was typed.
 */
export const movesBackwards = (markup: string): boolean => markup.includes('width="-');

/**
 * Commands that DEFINE a macro or change how later commands read. Maths that
 * uses one is drawn as its source text, as the layout commands are: a
 * definition can be written to expand into far more than its own length, and
 * nothing a question needs is lost by refusing it.
 */
export const MACRO_COMMANDS = Object.freeze([
  "def",
  "gdef",
  "edef",
  "xdef",
  "let",
  "futurelet",
  "global",
  "newcommand",
  "renewcommand",
  "providecommand",
] as const);

const MACRO_COMMAND = new RegExp(`\\\\(?:${MACRO_COMMANDS.join("|")})(?![A-Za-z])`);

/** The most characters of markup one piece of maths may draw. A longer one is drawn as its source text. */
export const MAX_MATHS_MARKUP = 32000;

export const KATEX_OPTIONS = Object.freeze({
  /** MathML alone: browsers draw it natively, with no stylesheet or fonts. */
  output: "mathml",
  /** Inline, inside a line of the question. */
  displayMode: false,
  /** No command that loads a resource or sets an attribute is obeyed. */
  trust: false,
  /** A mistake is thrown, caught below, and drawn as the source text. */
  throwOnError: true,
  /** Warnings about LaTeX faithfulness are not errors, and nobody reads the server's console for them. */
  strict: "ignore",
  /** No size a decider types (`\rule{500em}{500em}`) is drawn larger than this many ems. */
  maxSize: 10,
  /** KaTeX's own limit on macro expansions, stated so a loop is always cut short. */
  maxExpand: 1000,
  /** A refused command is drawn in the site's danger text colour (--color-danger-text). */
  errorColor: "#ff7a7f",
} satisfies KatexOptions);

/** The source of one piece of maths as MathML, or null when KaTeX cannot read it. */
function renderMaths(source: string): RenderedMaths | null {
  try {
    return renderToString(source, { ...KATEX_OPTIONS }) as RenderedMaths;
  } catch {
    // A ParseError, a refusal or anything else KaTeX throws: the caller draws
    // the source as text.
    return null;
  }
}

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch);
const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= "0" && ch <= "9";

/**
 * Where the `$` that closes maths opened at `open` is, or null when nothing
 * closes it. The search stops at the first `$` that is not escaped, or at the
 * end of the line, whichever comes first.
 */
function closingDollar(text: string, open: number): number | null {
  for (let at = open + 1; at < text.length; at += 1) {
    const ch = text[at];
    if (ch === "\n" || ch === "\r") return null;
    if (ch === "\\") {
      // A command or an escape is two characters at least, and the second can be a `$`.
      at += 1;
      continue;
    }
    if (ch !== "$") continue;
    if (at === open + 1 || isSpace(text[at - 1]) || isDigit(text[at + 1])) return null;
    return at;
  }
  return null;
}

/**
 * A question's text as the segments it is drawn from, in order. Text segments
 * are never empty and no two are next to each other.
 */
export function questionSegments(text: string): QuestionSegment[] {
  const segments: QuestionSegment[] = [];
  let plain = "";
  const endText = () => {
    if (plain !== "") segments.push({ kind: "text", text: plain });
    plain = "";
  };

  let at = 0;
  while (at < text.length) {
    const ch = text[at];
    if (ch === "\\" && text[at + 1] === "$") {
      plain += "$";
      at += 2;
      continue;
    }
    if (ch !== "$") {
      plain += ch;
      at += 1;
      continue;
    }
    // Two dollar signs together are two dollar signs.
    if (text[at + 1] === "$") {
      plain += "$$";
      at += 2;
      continue;
    }
    const close = isSpace(text[at + 1]) || at + 1 >= text.length ? null : closingDollar(text, at);
    if (close === null) {
      plain += "$";
      at += 1;
      continue;
    }
    const source = text.slice(at + 1, close);
    const rendered =
      source.length > MAX_MATHS || LAYOUT_COMMAND.test(source) || MACRO_COMMAND.test(source)
        ? null
        : renderMaths(source);
    // A backstop: whatever the maths is, it draws a bounded amount of markup.
    const bounded = rendered !== null && rendered.length > MAX_MATHS_MARKUP ? null : rendered;
    // A second backstop: maths that draws a space running backwards is drawn as its source text.
    const html = bounded !== null && movesBackwards(bounded) ? null : bounded;
    if (html === null) {
      plain += text.slice(at, close + 1);
    } else {
      endText();
      segments.push({ kind: "maths", source, html });
    }
    at = close + 1;
  }
  endText();
  return segments;
}
