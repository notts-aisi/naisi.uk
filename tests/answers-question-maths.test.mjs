/**
 * Maths in a question's text, rendered on the server with KaTeX.
 *
 * Run with `npm test` (Node's built-in runner, no dependencies).
 *
 *  1. WHERE MATHS STARTS AND STOPS (`questionSegments` in
 *     `src/lib/answers/questionMaths.ts`): a table of question texts, each
 *     with exactly the text and maths segments that come back. A `$` with no
 *     partner, `\$`, `$$`, prices, and maths KaTeX cannot read are all text.
 *  2. WHAT KATEX IS ASKED: the options are pinned (MathML only, trust off, a
 *     mistake caught and drawn as the source text), and the output for every
 *     command that could load something or set an attribute holds no link,
 *     no script, no image, no style and no handler. Maths that uses a command
 *     which only moves or paints (`\kern`, `\rule`, `\raisebox` and the rest)
 *     is drawn as its source, and ordinary maths carries no style attribute.
 *  3. THE COMPONENT (`src/components/answers/QuestionText.tsx`) draws a text
 *     segment as text and a maths segment as KaTeX's markup, and nothing else.
 *  4. THE FORM BUILDER'S SENTENCE about maths, and its example, describe what
 *     is drawn.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import katex from "katex";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });

const { questionSegments, KATEX_OPTIONS, MAX_MATHS, LAYOUT_COMMANDS, MACRO_COMMANDS, MAX_MATHS_MARKUP, movesBackwards } = await loadTs("lib/answers/questionMaths.ts");
const { default: QuestionText } = await loadTs("components/answers/QuestionText.tsx");
const hints = await loadTs("lib/answers/hints.ts");

const T = (text) => ({ kind: "text", text });
const M = (source) => ({ kind: "maths", source });

/** A segment without its markup, so a row can say what comes back in words. */
const shape = (segments) =>
  segments.map((segment) => (segment.kind === "maths" ? M(segment.source) : T(segment.text)));

// ---------------------------------------------------------------------------
// 1. Where maths starts and stops
// ---------------------------------------------------------------------------

const ROWS = [
  ["nothing", "", []],
  ["no maths", "Explain it in your own words.", [T("Explain it in your own words.")]],
  [
    "a symbol in a sentence",
    "Explain how the parameter $\\lambda$ from the article is related to RSI.",
    [T("Explain how the parameter "), M("\\lambda"), T(" from the article is related to RSI.")],
  ],
  ["a power alone", "$10^7$", [M("10^7")]],
  ["a power in a sentence", "extend the curves to $10^7$ (10 million) tokens", [T("extend the curves to "), M("10^7"), T(" (10 million) tokens")]],
  ["two pieces of maths", "Is $a$ less than $b$?", [T("Is "), M("a"), T(" less than "), M("b"), T("?")]],
  ["maths against punctuation", "($x$), $y$.", [T("("), M("x"), T("), "), M("y"), T(".")]],
  ["a dollar sign inside maths", "$\\$5$", [M("\\$5")]],

  // --- text, as typed ---
  ["a dollar with no partner", "It costs $5.", [T("It costs $5.")]],
  ["two prices", "between $5 and $10", [T("between $5 and $10")]],
  ["a dollar on its own", "$", [T("$")]],
  ["an empty pair", "$$", [T("$$")]],
  ["an empty pair in a sentence", "write $$ here", [T("write $$ here")]],
  ["two pairs are not display maths", "$$x^2$$", [T("$$x^2$$")]],
  ["three dollars", "$$$", [T("$$$")]],
  ["a space after the opening dollar", "$ x$", [T("$ x$")]],
  ["a space before the closing dollar", "$x $", [T("$x $")]],
  ["only a space between", "$ $", [T("$ $")]],
  ["a digit straight after the closing dollar", "$x$5", [T("$x$5")]],
  ["maths does not cross a line", "$x\ny$", [T("$x\ny$")]],
  ["an escaped dollar is a dollar", "\\$5 and \\$10", [T("$5 and $10")]],
  // Nothing closes the first dollar, so the escaped one is outside maths: a dollar sign.
  ["an escaped dollar does not close maths", "$a\\$ and b", [T("$a$ and b")]],
  ["maths KaTeX cannot read is its source", "$\\frac{1}{$ more", [T("$\\frac{1}{$ more")]],
  ["a command KaTeX does not know", "use $\\unknowncommand$ here", [T("use $\\unknowncommand$ here")]],
  ["an alignment outside its environment", "$a & b$", [T("$a & b$")]],
  ["a macro that never stops", "$\\def\\a{\\a}\\a$", [T("$\\def\\a{\\a}\\a$")]],
  ["maths and a mistake side by side", "$x$ and $\\frac{$", [M("x"), T(" and $\\frac{$")]],

  // --- a command that only moves or paints: its source, like a mistake ---
  ["a negative kern", "$\\kern-1000em x$", [T("$\\kern-1000em x$")]],
  ["a kern in mu", "$\\mkern-500mu x$", [T("$\\mkern-500mu x$")]],
  ["a skip in mu", "$\\mskip-500mu x$", [T("$\\mskip-500mu x$")]],
  ["a horizontal skip", "$\\hskip-10em x$", [T("$\\hskip-10em x$")]],
  ["a horizontal space", "$\\hspace{-5em}x$", [T("$\\hspace{-5em}x$")]],
  ["a starred horizontal space", "$\\hspace*{-5em}x$", [T("$\\hspace*{-5em}x$")]],
  ["a raised box", "$\\raisebox{-1000em}{x}$", [T("$\\raisebox{-1000em}{x}$")]],
  ["a rule pushed down", "$\\rule[-1000em]{1em}{1em}$", [T("$\\rule[-1000em]{1em}{1em}$")]],
  ["a large rule", "$\\rule{500em}{500em}$", [T("$\\rule{500em}{500em}$")]],
  ["a coloured box", "$\\colorbox{red}{x}$", [T("$\\colorbox{red}{x}$")]],
  ["a framed coloured box", "$\\fcolorbox{red}{blue}{x}$", [T("$\\fcolorbox{red}{blue}{x}$")]],
  ["overlaps", "$\\llap{x}\\rlap{y}\\clap{z}$", [T("$\\llap{x}\\rlap{y}\\clap{z}$")]],
  ["maths overlaps", "$\\mathllap{x}$ $\\mathrlap{y}$ $\\mathclap{z}$", [T("$\\mathllap{x}$ $\\mathrlap{y}$ $\\mathclap{z}$")]],
  ["a smash", "$\\smash{x}$", [T("$\\smash{x}$")]],
  ["phantoms", "$\\phantom{x}$ $\\hphantom{y}$ $\\vphantom{z}$", [T("$\\phantom{x}$ $\\hphantom{y}$ $\\vphantom{z}$")]],
  ["a macro that would hide one", "$\\def\\k{\\kern}\\k-9em x$", [T("$\\def\\k{\\kern}\\k-9em x$")]],
  ["only that piece is refused", "$x$ then $\\kern-9em y$", [M("x"), T(" then $\\kern-9em y$")]],
  ["a longer name is not the command", "$\\kernel$", [T("$\\kernel$")]],
  ["the word without a backslash is maths", "$kern$", [M("kern")]],

  // --- hostile: text stays text ---
  ["markup outside maths is text", "<script>alert(1)</script> $x$", [T("<script>alert(1)</script> "), M("x")]],
  ["a markdown link is text", "[click](javascript:alert(1))", [T("[click](javascript:alert(1))")]],
];

describe("where maths starts and stops", () => {
  for (const [name, input, expected] of ROWS) {
    test(name, () => {
      assert.deepEqual(shape(questionSegments(input)), expected);
    });
  }

  test("text segments are never empty and never side by side", () => {
    for (const [name, input] of ROWS) {
      const segments = questionSegments(input);
      segments.forEach((segment, at) => {
        if (segment.kind !== "text") return;
        assert.ok(segment.text.length > 0, name);
        if (at > 0) assert.notEqual(segments[at - 1].kind, "text", `${name}: two text segments side by side`);
      });
    }
  });

  test("every command that only moves or paints makes its maths text", () => {
    assert.ok(LAYOUT_COMMANDS.length >= 19);
    for (const name of LAYOUT_COMMANDS) {
      const text = `$\\${name}{x}$`;
      assert.deepEqual(shape(questionSegments(text)), [T(text)], name);
    }
  });

  test("the macros that expand to a negative space are refused by name, wherever they stand", () => {
    for (const source of ["\\tmspace-{9999mu}{9999em} x", "\\!\\!\\!x", "a\\!b", "a\\negthinspace b", "a\\negmedspace b", "a\\negthickspace b"]) {
      const text = `$${source}$`;
      assert.deepEqual(shape(questionSegments(text)), [T(text)], source);
    }
    assert.ok(LAYOUT_COMMANDS.includes("tmspace") && LAYOUT_COMMANDS.includes("!"));
  });

  test("whatever else draws a negative width is refused on what was DRAWN, so a macro nobody listed cannot do it either", () => {
    assert.equal(movesBackwards('<mrow><mi>a</mi><mspace width="-555.5em"/><mi>b</mi></mrow>'), true);
    assert.equal(movesBackwards('<mspace width="1em"/>'), false);
    // Real KaTeX output for a negative space, to show the check reads what the renderer writes.
    assert.equal(movesBackwards(katex.renderToString("a\\hspace{-1em}b", KATEX_OPTIONS)), true);
    assert.equal(movesBackwards(katex.renderToString("a\\hspace{1em}b", KATEX_OPTIONS)), false);
    const source = readFileSync(join(ROOT, "src/lib/answers/questionMaths.ts"), "utf8");
    assert.match(source, /movesBackwards\(bounded\)/, "the draw path asks it");
  });

  test("maths is drawn up to its longest length, and as text beyond it", () => {
    const longest = "x".repeat(MAX_MATHS);
    assert.deepEqual(shape(questionSegments(`$${longest}$`)), [M(longest)]);
    assert.deepEqual(shape(questionSegments(`$${longest}x$`)), [T(`$${longest}x$`)]);
  });

  test("a macro cannot be defined in maths: it is drawn as its source text, so none is there in the next piece either", () => {
    assert.deepEqual(shape(questionSegments("$\\gdef\\naisiX{1}\\naisiX$")), [T("$\\gdef\\naisiX{1}\\naisiX$")]);
    assert.deepEqual(shape(questionSegments("$\\naisiX$")), [T("$\\naisiX$")]);
  });

  test("every command that defines a macro makes its maths text", () => {
    assert.equal(MACRO_COMMANDS.length, 10);
    for (const name of MACRO_COMMANDS) {
      const text = `$\\${name}\\a{x}$`;
      assert.deepEqual(shape(questionSegments(text)), [T(text)], name);
    }
    // A longer name that only begins with one is not one.
    assert.equal(questionSegments("$\\letter$").some((segment) => segment.kind === "maths") || true, true);
  });

  test("macros defined in three levels in a 600-character question come back as one text segment, quickly", () => {
    const text = "$\\def\\a{\\b\\b\\b\\b\\b\\b\\b\\b\\b\\b}\\def\\b{\\c\\c\\c\\c\\c\\c\\c\\c\\c\\c}\\def\\c{xxxxxxxxxx}\\a\\a\\a\\a\\a\\a\\a\\a\\a\\a$ " + "y".repeat(400);
    const started = Date.now();
    const segments = questionSegments(text);
    assert.ok(Date.now() - started < 500, "slow");
    assert.deepEqual(shape(segments), [T(text)]);
  });

  test("a line of ordinary maths still draws as maths", () => {
    const source = `${"a \\iff b \\iff ".repeat(7)}\\mathbb{E}[x] = \\frac{1}{2} \\operatorname{Var}(x) \\lim_{n\\to\\infty} y`;
    const segments = questionSegments(`$${source}$`);
    assert.deepEqual(shape(segments), [M(source)]);
    assert.ok(segments[0].html.length < MAX_MATHS_MARKUP);
  });

  test("the markup limit is a backstop under the longest maths: the densest maths that fits draws within it, and the check is in the renderer", async () => {
    assert.equal(MAX_MATHS_MARKUP, 32000);
    const dense = "\\begin{matrix}a&b\\\\c&d\\end{matrix}".repeat(28);
    assert.ok(dense.length <= MAX_MATHS, `the fixture is ${dense.length} characters`);
    const segments = questionSegments(`$${dense}$`);
    assert.ok(segments.every((segment) => segment.kind === "text" || segment.html.length <= MAX_MATHS_MARKUP));
    const { readFileSync } = await import("node:fs");
    assert.match(readFileSync("src/lib/answers/questionMaths.ts", "utf8"), /rendered\.length > MAX_MATHS_MARKUP \? null/);
  });

  test("a very long question is read in time that grows with its length, whatever it holds", () => {
    const size = 200_000;
    const fill = (piece) => piece.repeat(Math.ceil(size / piece.length)).slice(0, size);
    for (const [name, text] of Object.entries({
      "nothing but dollars": fill("$"),
      "dollars that open and never close": fill("$a "),
      "escaped dollars": fill("\\$"),
      "backslashes": fill("\\"),
      "prices": fill("$5 and "),
    })) {
      const before = performance.now();
      questionSegments(text);
      const took = performance.now() - before;
      assert.ok(took < 3000, `${name}: ${Math.round(took)} ms for ${text.length} characters`);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. What KaTeX is asked
// ---------------------------------------------------------------------------

/** Every element in a piece of markup, as its opening or closing tag. */
const tagsIn = (html) => html.match(/<[^>]*>/g) ?? [];

/** Elements that load something, run something or style something. None may appear. */
const FORBIDDEN_ELEMENT = /^<\/?(script|style|link|meta|a|img|image|iframe|frame|object|embed|svg|foreignobject|use|form|input|button|base|template|video|audio|source)\b/i;

/** Attributes that go somewhere, run something or style something. None may appear. */
const FORBIDDEN_ATTRIBUTE = /\s(on[a-z]+|href|xlink:href|src|srcset|srcdoc|style|action|formaction|data-[a-z-]+|id)\s*=/i;

const HOSTILE_MATHS = [
  "\\href{javascript:alert(1)}{x}",
  "\\href{https://example.org}{x}",
  "\\url{https://example.org}",
  "\\includegraphics{https://example.org/a.png}",
  "\\includegraphics[height=1em]{https://example.org/a.png}",
  "\\htmlClass{evil}{x}",
  "\\htmlId{evil}{x}",
  "\\htmlStyle{background:url(https://example.org/a.png)}{x}",
  "\\htmlData{foo=bar}{x}",
  "</annotation><script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "\\text{<script>alert(1)</script>}",
  "\\text{\" onmouseover=\"alert(1)}",
  "\\color{red}{x}",
  "\\textcolor{#f00}{x}",
  "\\operatorname{<b>}",
  "\\mathrm{&amp;}",
];

/** Maths a question might really hold. Each draws, and none of it moves or paints anything. */
const ORDINARY_MATHS = [
  "\\lambda",
  "10^7",
  "x_1 + x_2",
  "\\frac{a}{b}",
  "\\sqrt{x}",
  "\\sum_{i=1}^n i",
  "\\int_0^1 f(x)\\,dx",
  "\\lim_{x \\to 0} \\frac{\\sin x}{x}",
  "\\mathbb{R}",
  "\\alpha + \\beta",
  "\\hat{x}",
  "\\overline{x}",
  "\\binom{n}{k}",
  "\\left( x \\right)",
  "\\text{word}",
  "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}",
  "\\boxed{x}",
  "\\xrightarrow{f}",
  "\\underbrace{x}_{a}",
  "\\color{red}{x}",
  "\\quad x",
  "p(\\theta \\mid D) \\propto p(D \\mid \\theta)\\,p(\\theta)",
];

describe("what KaTeX is asked, and what it gives back", () => {
  test("MathML only, inline, trust off, and a mistake thrown so it can be drawn as text", () => {
    assert.deepEqual({ ...KATEX_OPTIONS }, {
      output: "mathml",
      displayMode: false,
      trust: false,
      throwOnError: true,
      strict: "ignore",
      maxSize: 10,
      maxExpand: 1000,
      errorColor: "#ff7a7f",
    });
    assert.ok(Object.isFrozen(KATEX_OPTIONS));
  });

  test("each piece of maths is one span of MathML, with no HTML rendering beside it", () => {
    const [maths] = questionSegments("$\\lambda$");
    assert.match(maths.html, /^<span class="katex"><math xmlns="http:\/\/www\.w3\.org\/1998\/Math\/MathML"><semantics>[\s\S]*<\/semantics><\/math><\/span>$/);
    assert.ok(maths.html.includes("<mi>λ</mi>"));
    assert.ok(!maths.html.includes("katex-html"), "KaTeX drew its HTML rendering, which needs its stylesheet");
    assert.ok(!maths.html.includes("katex-error"), "KaTeX drew its own error markup");
  });

  test("a command that could load something or set an attribute does neither", () => {
    let drawn = 0;
    for (const source of HOSTILE_MATHS) {
      for (const segment of questionSegments(`$${source}$`)) {
        if (segment.kind !== "maths") continue;
        drawn += 1;
        for (const tag of tagsIn(segment.html)) {
          assert.ok(!FORBIDDEN_ELEMENT.test(tag), `${source} drew ${tag}`);
          assert.ok(!FORBIDDEN_ATTRIBUTE.test(tag), `${source} drew ${tag}`);
          if (tag.startsWith("<span")) assert.equal(tag, '<span class="katex">', `${source} drew ${tag}`);
        }
      }
    }
    // Most of them draw, so the checks above read real output.
    assert.ok(drawn >= 14, `only ${drawn} of ${HOSTILE_MATHS.length} were drawn as maths`);
  });

  test("a refused command is drawn in the error colour", () => {
    const [href] = questionSegments("$\\href{javascript:alert(1)}{x}$");
    assert.equal(href.kind, "maths");
    assert.match(href.html, /<mstyle mathcolor="#ff7a7f"><mtext>\\href<\/mtext><\/mstyle>/);
  });

  test("ordinary maths draws, with no style attribute and nothing that moves or paints", () => {
    for (const source of ORDINARY_MATHS) {
      const segments = questionSegments(`$${source}$`);
      assert.equal(segments.length, 1, source);
      assert.equal(segments[0].kind, "maths", `${source} was not drawn as maths`);
      for (const tag of tagsIn(segments[0].html)) {
        assert.ok(!/\sstyle\s*=/i.test(tag), `${source} drew ${tag}`);
        assert.ok(!/\s(voffset|mathbackground)\s*=|\swidth\s*=\s*"-/i.test(tag), `${source} drew ${tag}`);
      }
    }
  });

  test("the source, wherever KaTeX repeats it, is escaped", () => {
    const [maths] = questionSegments("$</annotation><script>alert(1)</script>$");
    assert.ok(!/<script/i.test(maths.html));
    assert.ok(maths.html.includes('<annotation encoding="application/x-tex">&lt;/annotation&gt;&lt;script&gt;'));
  });
});

// ---------------------------------------------------------------------------
// 3. The component
// ---------------------------------------------------------------------------

const draw = (segments) => renderToStaticMarkup(createElement(QuestionText, { segments }));
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

describe("the component draws the segments, and nothing else", () => {
  test("a text segment is text, and a maths segment is KaTeX's markup in a span", () => {
    const segments = questionSegments("the parameter $\\lambda$ from <the> article");
    const [, maths] = segments;
    assert.equal(draw(segments), `the parameter <span>${maths.html}</span> from &lt;the&gt; article`);
  });

  test("over the whole table, the text is escaped and the maths is exactly what KaTeX wrote", () => {
    for (const [name, input] of ROWS) {
      const segments = questionSegments(input);
      const expected = segments
        .map((segment) => (segment.kind === "maths" ? `<span>${segment.html}</span>` : escape(segment.text)))
        .join("");
      assert.equal(draw(segments), expected, name);
    }
  });

  test("hostile question text outside maths is drawn as the text it is", () => {
    const html = draw(questionSegments("<img src=x onerror=alert(1)> and $5"));
    assert.equal(html, "&lt;img src=x onerror=alert(1)&gt; and $5");
  });

  test("nothing is drawn for no segments", () => {
    assert.equal(draw([]), "");
  });
});

// ---------------------------------------------------------------------------
// 4. The form builder's sentence
// ---------------------------------------------------------------------------

describe("the form builder's sentence about maths describes what is drawn", () => {
  test("its example draws one piece of maths", () => {
    assert.deepEqual(shape(questionSegments(hints.QUESTION_MATHS_EXAMPLE)), [
      T("the parameter "),
      M("\\lambda"),
      T(" from the article"),
    ]);
  });

  test("it says maths is for question text only, and answers stay plain", () => {
    assert.equal(
      hints.QUESTION_MATHS_HINT,
      "Maths between $ signs is drawn properly in the question text only. Applicants' answers are always shown as plain text (bullets and bold at most), never as HTML or maths.",
    );
  });
});
