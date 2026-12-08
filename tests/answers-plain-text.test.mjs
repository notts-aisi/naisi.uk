/**
 * An applicant's answer is drawn as plain text, with bullets and bold, and
 * nothing else; a link an applicant gave is text with a separate Open button.
 *
 * Run with `npm test` (Node's built-in runner, no dependencies).
 *
 *  1. THE FUNCTION (`answerBlocks` in `src/lib/answers/answerText.ts`) is run
 *     against a table: every rule of a bullet and of bold, the marks left
 *     unbalanced or on their own, and hostile input (HTML, script, entity
 *     strings, `$…$`, markdown links and headings). Every row says exactly
 *     what comes back.
 *  2. THE COMPONENT (`src/components/answers/AnswerText.tsx`) is rendered over
 *     the same table. It draws a paragraph, a list, an item and bold, and no
 *     other element; everything else in its output is text, and it is the
 *     text of the answer.
 *  3. A VERY LONG ANSWER is read in time that grows with its length, whatever
 *     it holds.
 *  4. THE SENTENCE beside an answer box describes what is drawn: its two
 *     examples come back as a bullet and as bold.
 *  5. A LINK AN APPLICANT GAVE (`answerLinkHref`, `AnswerLink`) gets an Open
 *     button only for an http or https address on a named site, and the text
 *     is shown as typed either way.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

/** A stylesheet: every class it is asked for is its own name. */
const STYLES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const { loadTs } = createLoader({
  stubs: new Map([
    ["./AnswerText.module.css", STYLES],
    ["./AnswerLink.module.css", STYLES],
    ["./AnswerFormatHint.module.css", STYLES],
  ]),
});

const { answerBlocks } = await loadTs("lib/answers/answerText.ts");
const { default: AnswerText } = await loadTs("components/answers/AnswerText.tsx");
const { answerLinkHref, MAX_ANSWER_LINK } = await loadTs("lib/answers/answerLink.ts");
const { default: AnswerLink } = await loadTs("components/answers/AnswerLink.tsx");
const hints = await loadTs("lib/answers/hints.ts");
const { default: AnswerFormatHint } = await loadTs("components/answers/AnswerFormatHint.tsx");

const t = (text) => ({ text, bold: false });
const b = (text) => ({ text, bold: true });
const P = (...runs) => ({ kind: "paragraph", runs });
const B = (...items) => ({ kind: "bullets", items });

// ---------------------------------------------------------------------------
// 1. The function
// ---------------------------------------------------------------------------

const ROWS = [
  // --- lines and paragraphs ---
  ["nothing typed", "", []],
  ["only blank lines", "\n \n\t\n", []],
  ["one line", "No wrong answer.", [P(t("No wrong answer."))]],
  ["two lines keep their break", "One\nTwo", [P(t("One\nTwo"))]],
  ["every line ending is a line break", "One\r\nTwo\rThree", [P(t("One\nTwo\nThree"))]],
  ["a blank line ends a paragraph", "One\n\nTwo", [P(t("One")), P(t("Two"))]],
  ["a line of spaces is a blank line", "One\n \t \nTwo", [P(t("One")), P(t("Two"))]],
  ["blank lines at either end are dropped", "\n\nOne\n\n\n", [P(t("One"))]],
  ["spaces inside a line are kept", "  two  spaces ", [P(t("  two  spaces "))]],

  // --- bullets ---
  ["a list", "- one\n- two", [B([t("one")], [t("two")])]],
  ["a list between paragraphs", "Intro\n- one\n- two\nOutro", [P(t("Intro")), B([t("one")], [t("two")]), P(t("Outro"))]],
  ["a blank line inside a list does not split it", "- one\n\n- two", [B([t("one")], [t("two")])]],
  ["a paragraph between bullets makes two lists", "- one\n\nBetween\n\n- two", [B([t("one")]), P(t("Between")), B([t("two")])]],
  ["an item loses the space around it", "-    spaced   ", [B([t("spaced")])]],
  ["a lone hyphen is text", "-", [P(t("-"))]],
  ["a hyphen and a space with nothing after are text", "- ", [P(t("- "))]],
  ["a hyphen and spaces with nothing after are text", "-    ", [P(t("-    "))]],
  ["a hyphen against a word is text", "-word", [P(t("-word"))]],
  ["a hyphen and a tab is text", "-\tword", [P(t("-\tword"))]],
  ["an indented hyphen is text: one level only", "  - indented", [P(t("  - indented"))]],
  ["a second hyphen inside an item is the item's text", "- - nested", [B([t("- nested")])]],
  ["a dash that is not a hyphen is text", "– en dash\n— em dash", [P(t("– en dash\n— em dash"))]],
  ["a star is not a bullet", "* star\n+ plus", [P(t("* star\n+ plus"))]],
  ["a number is not a list", "1. one\n2. two", [P(t("1. one\n2. two"))]],

  // --- bold ---
  ["bold alone", "**bold**", [P(b("bold"))]],
  ["bold in a sentence", "a **bold** word.", [P(t("a "), b("bold"), t(" word."))]],
  ["bold in brackets", "(**bold**)", [P(t("("), b("bold"), t(")"))]],
  ["bold of several words", "**two words**", [P(b("two words"))]],
  ["two bolds on a line", "**a** and **b**", [P(b("a"), t(" and "), b("b"))]],
  ["bold in an item", "- **Key point**: more", [B([b("Key point"), t(": more")])]],
  ["bold in a paragraph of two lines", "**One**\ntwo", [P(b("One"), t("\ntwo"))]],
  ["a mark that opens nothing", "**unclosed", [P(t("**unclosed"))]],
  ["a mark that closes nothing", "closed**", [P(t("closed**"))]],
  ["marks with space inside them", "** loose **", [P(t("** loose **"))]],
  ["a mark with space before it closes nothing", "**a **", [P(t("**a **"))]],
  ["two stars on their own", "**", [P(t("**"))]],
  ["four stars", "****", [P(t("****"))]],
  ["six stars", "******", [P(t("******"))]],
  ["stars round a space", "** **", [P(t("** **"))]],
  ["marks inside a word are text", "a**b**c", [P(t("a**b**c"))]],
  ["a power is not bold", "2**10 and 3**5", [P(t("2**10 and 3**5"))]],
  ["bold never runs onto the next line", "**a\nb**", [P(t("**a\nb**"))]],
  ["three stars each side", "***x***", [P(b("*x"), t("*"))]],
  ["a single star is text", "*italic* and _italic_", [P(t("*italic* and _italic_"))]],

  // --- hostile input: all of it text ---
  ["a script", "<script>alert(1)</script>", [P(t("<script>alert(1)</script>"))]],
  ["an image with a handler", "<img src=x onerror=alert(1)>", [P(t("<img src=x onerror=alert(1)>"))]],
  ["tags that would format", "<b>not bold</b> <i>nor this</i> <a href=\"https://example.org\">nor a link</a>", [
    P(t("<b>not bold</b> <i>nor this</i> <a href=\"https://example.org\">nor a link</a>")),
  ]],
  ["entity strings", "&lt;script&gt; &amp; &#x3C; &quot; &nbsp;", [P(t("&lt;script&gt; &amp; &#x3C; &quot; &nbsp;"))]],
  ["maths is a dollar sign", "$\\lambda$ and $$x^2$$ and $10^7$", [P(t("$\\lambda$ and $$x^2$$ and $10^7$"))]],
  ["markdown links", "[click](javascript:alert(1)) and [site](https://example.org)", [
    P(t("[click](javascript:alert(1)) and [site](https://example.org)")),
  ]],
  ["a bare address", "https://example.org/briefs", [P(t("https://example.org/briefs"))]],
  ["headings, quotes and code", "# Heading\n> quote\n`code`\n---", [P(t("# Heading\n> quote\n`code`\n---"))]],
  ["a script in an item", "- <script>alert(1)</script>", [B([t("<script>alert(1)</script>")])]],
  ["markup in bold", "**<img src=x onerror=alert(1)>**", [P(b("<img src=x onerror=alert(1)>"))]],
  // The mark after `<script>` is followed by a letter, so it closes nothing.
  ["a script spread over bold", "**<script>**alert(1)**</script>**", [P(b("<script>**alert(1)"), t("</script>**"))]],
  ["characters that run text the other way", "‮evil‬ and ​hidden", [P(t("‮evil‬ and ​hidden"))]],
  ["nothing but marks", "- ** - **\n**-**\n-**", [B([t("** - **")]), P(b("-"), t("\n-**"))]],
  ["a closing brace and a dollar", "}{$}{", [P(t("}{$}{"))]],
];

describe("how an answer is read", () => {
  for (const [name, input, expected] of ROWS) {
    test(name, () => {
      assert.deepEqual(answerBlocks(input), expected);
    });
  }

  test("no block is empty, and no two lists or two runs of the same kind are next to each other", () => {
    for (const [name, input] of ROWS) {
      const blocks = answerBlocks(input);
      blocks.forEach((block, at) => {
        if (block.kind === "paragraph") {
          assert.ok(block.runs.length > 0, name);
        } else {
          assert.ok(block.items.length > 0, name);
          if (at > 0) assert.notEqual(blocks[at - 1].kind, "bullets", `${name}: two lists side by side`);
        }
        const lines = block.kind === "paragraph" ? [block.runs] : block.items;
        for (const runs of lines) {
          for (let i = 0; i < runs.length; i += 1) {
            assert.ok(runs[i].text.length > 0, `${name}: an empty run`);
            if (i > 0) assert.notEqual(runs[i].bold, runs[i - 1].bold, `${name}: two runs that should be one`);
          }
        }
      });
    }
  });
});

// ---------------------------------------------------------------------------
// 2. The component
// ---------------------------------------------------------------------------

const unescape = (html) =>
  html
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&");

/** Every element in a piece of markup, as its tag. Text is escaped, so a `<` is always a tag. */
const tagsIn = (html) => html.match(/<[^>]*>/g) ?? [];

/** The answer as a reader sees it: the markup's text, with every tag taken out. */
const shownText = (html) => unescape(html.replace(/<[^>]*>/g, ""));

const runsText = (runs) => runs.map((run) => run.text).join("");
const blocksText = (blocks) =>
  blocks.map((block) => (block.kind === "paragraph" ? runsText(block.runs) : block.items.map(runsText).join(""))).join("");

const draw = (text, props = {}) => renderToStaticMarkup(createElement(AnswerText, { text, ...props }));

const ANSWER_TAG =
  /^<div class="text">$|^<\/div>$|^<p class="paragraph">$|^<\/p>$|^<ul class="bullets">$|^<\/ul>$|^<li class="item">$|^<\/li>$|^<strong>$|^<\/strong>$/;

describe("the component draws the blocks as text, and nothing else", () => {
  test("every element drawn is a paragraph, a list, an item or bold, over the whole table", () => {
    for (const [name, input] of ROWS) {
      for (const tag of tagsIn(draw(input))) {
        assert.match(tag, ANSWER_TAG, `${name} drew ${tag}`);
      }
    }
  });

  test("the text drawn is the text the function read, in order", () => {
    for (const [name, input] of ROWS) {
      assert.equal(shownText(draw(input)), blocksText(answerBlocks(input)), name);
    }
  });

  test("nothing typed is lost: only the marks and the white space round them go", () => {
    const squeeze = (text) => text.replace(/[\s*-]/g, "");
    for (const [name, input] of ROWS) {
      assert.equal(squeeze(shownText(draw(input))), squeeze(input), name);
    }
  });

  test("hostile input is drawn as the text it is", () => {
    const hostile = [
      "<script>alert(1)</script>",
      "<img src=x onerror=alert(1)>",
      "&lt;script&gt; &amp; &#x3C;",
      "$\\lambda$",
      "[click](javascript:alert(1))",
      "<a href=\"javascript:alert(1)\">x</a>",
    ];
    for (const input of hostile) {
      const html = draw(input);
      assert.equal(html, `<div class="text"><p class="paragraph">${input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")}</p></div>`);
      assert.ok(!/<(script|img|a|math|span|iframe)\b/i.test(html), `${input} drew markup`);
      assert.ok(!/katex/.test(html), `${input} was drawn as maths`);
    }
  });

  test("the drawing of a list and of bold", () => {
    assert.equal(
      draw("Intro **here**\n- one\n- **two** too"),
      '<div class="text"><p class="paragraph">Intro <strong>here</strong></p>' +
        '<ul class="bullets"><li class="item">one</li><li class="item"><strong>two</strong> too</li></ul></div>',
    );
  });

  test("a caller's look is added to the block's own", () => {
    assert.equal(draw("Hi", { className: "answer" }), '<div class="text answer"><p class="paragraph">Hi</p></div>');
  });

  test("nothing typed draws an empty block", () => {
    assert.equal(draw(""), '<div class="text"></div>');
  });
});

// ---------------------------------------------------------------------------
// 3. A very long answer
// ---------------------------------------------------------------------------

describe("how long an answer can be", () => {
  test("a very long answer is read in time that grows with its length, whatever it holds", () => {
    const size = 200_000;
    const fill = (piece) => piece.repeat(Math.ceil(size / piece.length)).slice(0, size);
    const answers = {
      "nothing but stars": fill("*"),
      "marks that open and never close": fill("**a "),
      "marks that open with nothing to hold": fill("** "),
      "a mark, then stars to the end": `**${fill("*")}`,
      "a mark, a word, then closing marks that close nothing": `**a${fill(" **")}`,
      "marks inside words": fill("a**b"),
      "one long word": fill("a"),
      "nothing but hyphens and spaces": fill("- "),
      "a line of bullets, one after another": fill("- a\n"),
      "blank lines": fill("\n \n"),
      "bold, thousands of times": fill("**bold** and "),
    };
    for (const [name, answer] of Object.entries(answers)) {
      const before = performance.now();
      const blocks = answerBlocks(answer);
      const took = performance.now() - before;
      assert.ok(took < 3000, `${name}: ${Math.round(took)} ms for ${answer.length} characters`);
      assert.ok(Array.isArray(blocks), name);
    }
    // The last one is full of bold, so it proves the others were read at all.
    const [block] = answerBlocks(answers["bold, thousands of times"]);
    const bold = block.runs.filter((run) => run.bold);
    assert.ok(bold.length > 10_000, `only ${bold.length} bold runs were found in an answer full of them`);
    // And a long answer draws as text.
    const html = draw(answers["marks that open and never close"]);
    assert.ok(!html.includes("<strong>"));
    assert.equal(shownText(html), answers["marks that open and never close"]);
  });
});

// ---------------------------------------------------------------------------
// 4. The sentence beside an answer box
// ---------------------------------------------------------------------------

describe("the sentence beside an answer box describes what is drawn", () => {
  test("its two examples come back as a bullet and as bold", () => {
    assert.deepEqual(answerBlocks(hints.ANSWER_FORMAT_EXAMPLES.bullet), [B([t("bullet")])]);
    assert.deepEqual(answerBlocks(hints.ANSWER_FORMAT_EXAMPLES.bold), [P(b("bold"))]);
  });

  test("it says what the two marks do, and that nothing else is formatted", () => {
    assert.equal(
      hints.ANSWER_FORMAT_HINT,
      "Bullet points are welcome. Your text stays plain: we only turn dashes into bullets and stars into bold.",
    );
  });

  test("the line draws the examples for the eye and the sentence for everyone", () => {
    assert.equal(
      renderToStaticMarkup(createElement(AnswerFormatHint, { id: "q1-format" })),
      '<p id="q1-format" class="hint"><span class="examples" aria-hidden="true">' +
        '<code class="example">- bullet</code><code class="example">**bold**</code></span>' +
        `<span>${hints.ANSWER_FORMAT_HINT}</span></p>`,
    );
  });
});

// ---------------------------------------------------------------------------
// 5. A link an applicant gave
// ---------------------------------------------------------------------------

/** Text that gets an Open button, and the address the button goes to. */
const OPENS = [
  ["https://example.org", "https://example.org/"],
  ["http://example.org/cv.pdf", "http://example.org/cv.pdf"],
  ["HTTPS://Example.ORG/Path", "https://example.org/Path"],
  ["Http://example.org", "http://example.org/"],
  ["  https://github.com/someone/repo  ", "https://github.com/someone/repo"],
  ["https://docs.google.com/document/d/abc123/edit?usp=sharing#heading=h.1", "https://docs.google.com/document/d/abc123/edit?usp=sharing#heading=h.1"],
  ["https://example.org:8443/notebook", "https://example.org:8443/notebook"],
  ["https://example.org/a<b>\"c\"", "https://example.org/a%3Cb%3E%22c%22"],
];

/** Text that gets no button, grouped by why. */
const TEXT_ALONE = {
  "another scheme": [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "javascript://example.org/%0aalert(1)",
    "data:text/html,<script>alert(1)</script>",
    "mailto:someone@example.org",
    "ftp://example.org/cv.pdf",
    "file:///etc/passwd",
    "vbscript:msgbox(1)",
  ],
  "no scheme, or not one written out": [
    "",
    "   ",
    "//example.org",
    "/apply",
    "example.org",
    "www.example.org",
    "http:example.org",
    "https:/example.org",
    "https:\\\\example.org",
  ],
  "a sentence with an address in it": [
    "see https://example.org",
    "https://example.org and more",
    "https://example.org\nhttps://elsewhere.example",
  ],
  "a character a parser would drop, or that hides what the address says": [
    "https://exa\tmple.org",
    "https://exa\nmple.org",
    "https://example.org/‮gro",
    "​https://example.org",
    "https://example.org/​",
    "https://example.org/\u0000",
  ],
  "a name before the site": [
    "https://example.org@elsewhere.example/",
    "https://user:secret@example.org/",
    "https://:secret@example.org/",
  ],
  "no named site": [
    "https://",
    "https:///cv",
    "https://localhost/cv",
    "http://127.0.0.1:8080/admin",
    "http://192.168.1.1/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://[::1]/",
    "https://example",
    "https://exa_mple.org",
    "https://-example.org",
  ],
};

const OPEN_BUTTON = /<a href="([^"]*)" target="_blank" rel="noopener nofollow" class="open">Open<span class="visually-hidden"> this link \(opens in a new tab\)<\/span><span aria-hidden="true"> ↗<\/span><\/a>/;

describe("a link an applicant gave", () => {
  for (const [text, href] of OPENS) {
    test(`gets an Open button: ${JSON.stringify(text)}`, () => {
      assert.equal(answerLinkHref(text), href);
    });
  }

  for (const [why, texts] of Object.entries(TEXT_ALONE)) {
    test(`is text alone: ${why}`, () => {
      for (const text of texts) assert.equal(answerLinkHref(text), null, JSON.stringify(text));
    });
  }

  test("an address is opened up to its longest length, and not one character beyond", () => {
    const head = "https://example.org/";
    const longest = head + "a".repeat(MAX_ANSWER_LINK - head.length);
    assert.equal(answerLinkHref(longest), longest);
    assert.equal(answerLinkHref(`${longest}a`), null);
  });

  test("the component shows the text as typed, and the button only where the function gave an address", () => {
    const drawLink = (text) => renderToStaticMarkup(createElement(AnswerLink, { text }));
    for (const [text, href] of OPENS) {
      const html = drawLink(text);
      const button = OPEN_BUTTON.exec(html);
      assert.ok(button, `${JSON.stringify(text)} has no Open button`);
      assert.equal(unescape(button[1]), href);
      assert.equal((html.match(/<a /g) ?? []).length, 1);
      // The text is a text node of its own, outside the button.
      const shown = /^<div class="link"><span class="address">([\s\S]*?)<\/span><a /.exec(html);
      assert.ok(shown, `${JSON.stringify(text)} is not shown as text before the button`);
      assert.equal(unescape(shown[1]), text);
    }
    for (const text of Object.values(TEXT_ALONE).flat()) {
      const html = drawLink(text);
      assert.ok(!html.includes("<a"), `${JSON.stringify(text)} was drawn with a button`);
      assert.ok(!html.includes("href"), `${JSON.stringify(text)} was drawn with an address`);
      const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      assert.equal(html, `<div class="link"><span class="address">${escaped}</span></div>`);
    }
  });
});
