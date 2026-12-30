/**
 * The course page's HTML cleaner reads a block in time that grows with its
 * length, does not read one longer or deeper than its bounds at all, and what
 * it writes is safe whatever it read.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * `neuterRichTextHtml` (src/lib/firestore/coursePages.ts) is the shared rich
 * text cleaner with the page list (`src/lib/html/cleanRichText.ts`), applied
 * where the course page route writes a pitch and where the page reads one.
 * This file holds four things about it:
 *
 *  1. WHAT THE EDITOR WRITES comes through as written, over a hand-written
 *     corpus, and several thousand generated documents come out safe and at
 *     rest (cleaning them again changes nothing).
 *  2. SAFE OUTPUT on any input. Several thousand strings of markup soup, each
 *     checked against a statement of what the output may contain that does not
 *     depend on how the input was read.
 *  3. TIME. The cleaner reads a block only when it is inside every one of its
 *     bounds (`RICH_TEXT_BOUNDS`: how many characters, how many elements open
 *     at once and how many images), and an email keeps a style only up to the
 *     length there. Every family of input that could make a reader slow,
 *     built just under the bounds, costs less than a bound a slower core
 *     meets with room to spare; the same families at twice and ten times a
 *     bound come back empty at once, because nothing reads them. What is
 *     bounded is what the work cost its own thread, read from its CPU time,
 *     never how long the clock ran alone, so a busy machine cannot fail a
 *     reader that is fast (`tests/lib/workCost.mjs`).
 *  4. THE EDGES, written down so each answer is a decision.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";
import { timeBoxed } from "./lib/timeBox.mjs";
import { assertCostInStep, assertCostUnder, costOf } from "./lib/workCost.mjs";

const { loadTs } = createLoader();
const { neuterRichTextHtml } = await loadTs("lib/firestore/coursePages.ts");
const { cleanRichText, mostOpenAtOnce, imagesIn, RICH_TEXT_BOUNDS } = await loadTs("lib/html/cleanRichText.ts");

// A tag pattern that backtracks, kept to prove the time box below can tell.
const BACKTRACKING_TAG = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>])*)>/g;

// ---------------------------------------------------------------------------
// A generator that can be replayed: the same seed is the same documents.
// ---------------------------------------------------------------------------

function seeded(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { pick: (list) => list[Math.floor(next() * list.length)], int: (n) => Math.floor(next() * n) };
}

const TAG_NAMES = ["p", "strong", "em", "a", "ul", "li", "h2", "span", "div", "img", "table", "b", "code", "section", "font", "P", "A", "Strong"];
const TEXTS = [
  "Any student, no prerequisites.", "5 < 6", "a > b", "R&D", "&amp;", "&lt;script&gt;", "it's", 'she said "hi"',
  "", " ", "\n", "Six weeks", "x = y", "100%", "a/b", "&#60;", "café", " ",
];
const ATTR_NAMES = ["href", "title", "class", "style", "onclick", "onerror", "target", "rel", "id", "data-x", "HREF", "Title", "src", "download"];
const ATTR_VALUES = [
  "https://naisi.uk/courses", "http://example.org/a?b=1", "mailto:hello@naisi.uk", "/courses", "#top", "//elsewhere.example/x",
  "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "noopener noreferrer", "_blank",
  "Catalogue", "a > b", "it's", "x y z", "", "1", "color:red", "alert(1)",
];

/** One well-formed attribute: a balanced quoted value, or an unquoted one with nothing in it that needs quotes. */
function attribute(r) {
  const name = r.pick(ATTR_NAMES);
  const kind = r.int(10);
  if (kind === 0) return ` ${name}`; // bare
  const value = r.pick(ATTR_VALUES);
  const eq = r.pick(["=", "=", "=", " = ", "= ", " ="]);
  if (kind <= 5) return ` ${name}${eq}"${value.replace(/"/g, "")}"`;
  if (kind <= 7) return ` ${name}${eq}'${value.replace(/'/g, "")}'`;
  const bare = value.replace(/[\s"'<>]/g, "");
  return bare ? ` ${name}=${bare}` : ` ${name}=""`;
}

/** A document whose tags all close and whose quotes all balance: the old reader's home ground. */
function wellFormed(r) {
  let html = "";
  const pieces = 1 + r.int(14);
  for (let i = 0; i < pieces; i += 1) {
    const kind = r.int(12);
    if (kind <= 3) html += r.pick(TEXTS).replace(/<(?=[a-zA-Z/])/g, "< ");
    else if (kind <= 7) {
      const name = r.pick(TAG_NAMES);
      let attrs = "";
      for (let k = r.int(4); k > 0; k -= 1) attrs += attribute(r);
      html += `<${name}${attrs}${r.pick(["", "", " ", "/", " /"])}>`;
    } else if (kind <= 9) html += `</${r.pick(TAG_NAMES)}${r.pick(["", " ", ' x="1"'])}>`;
    else if (kind === 10) html += r.pick(["<script>alert(1)</script>", "<style>p{}</style>", "<svg><a/></svg>", "<iframe src=x></iframe>", "<SCRIPT>x</SCRIPT >"]);
    else html += r.pick(["<!-- a comment -->", "<br>", "<br/>", "<hr />", "< p>", "<3", "<>", "</>", "<!doctype html>"]);
  }
  return html;
}

/** Markup soup: nothing about it is promised. */
const SOUP = ["<", ">", '"', "'", "=", "/", " ", "\n", "\t", "a", "p", "href", "title", "onclick", "onerror", "script", "style", "javascript:", "https://x", "&", "&lt;", ";", "x", "<a ", "<p>", "</a>", "</", '="', "='", "<script>", "</script>", "<!--", "-->"];
function soup(r) {
  let out = "";
  for (let k = 1 + r.int(40); k > 0; k -= 1) out += r.pick(SOUP);
  return out;
}

// ---------------------------------------------------------------------------
// What the output may contain, stated without reference to how input is read
// ---------------------------------------------------------------------------

const ALLOWED_TAGS = ["p", "br", "hr", "strong", "em", "u", "s", "code", "blockquote", "ul", "ol", "li", "a"];
const VOID = new Set(["br", "hr"]);
const NAMES = ALLOWED_TAGS.join("|");
// A tag the cleaner writes: a closing tag, a line break or rule in its closed
// form, or an opening tag whose attributes are on the list for it, each
// double-quoted with no quote or angle bracket that could end it early.
const BUILT_TAG = new RegExp(
  `</(?:${NAMES})>|<(?:br|hr) />|<(?:${NAMES})>|<a(?: (?:href|title|target|rel)="[^"<>]*")+>|<ol(?: (?:start|type)="[^"<>]*")+>`,
  "g",
);
const decode = (value) => value.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// A web address, a mail address, a phone number to call or text and nothing
// after it, a path on this site, or a place on the page.
const ALLOWED_HREF = /^(?:https?:|mailto:|(?:tel|sms):\+?[ ().-]*[0-9][0-9 ().-]*$|\/(?![/\\])|#)/i;

function assertSafe(output, input) {
  const context = `\n  input:  ${JSON.stringify(input.slice(0, 300))}\n  output: ${JSON.stringify(output.slice(0, 300))}`;
  const text = output.replace(BUILT_TAG, "");
  assert.ok(!text.includes("<"), `a "<" reached the output outside a tag the cleaner built${context}`);
  assert.ok(!text.includes(">"), `a ">" reached the output outside a tag the cleaner built${context}`);
  const open = [];
  for (const [tag] of output.matchAll(BUILT_TAG)) {
    const name = tag.match(/^<\/?([a-z0-9]+)/)[1];
    if (tag.startsWith("</")) {
      assert.equal(open.pop(), name, `${tag} does not close the element last opened${context}`);
    } else if (!VOID.has(name)) {
      open.push(name);
    }
    for (const [, attr, value] of tag.matchAll(/ (href|target|rel|start|type)="([^"]*)"/g)) {
      const written = decode(value);
      const read = written.replace(/[\t\n\r]/g, "");
      if (attr === "href") {
        assert.match(written, ALLOWED_HREF, `an href outside the allowlist${context}`);
        assert.match(read, ALLOWED_HREF, `an href that reads outside the allowlist${context}`);
      }
      if (attr === "target") assert.equal(value, "_blank", context);
    }
  }
  assert.deepEqual(open, [], `elements left open at the end of the block${context}`);
}

// ---------------------------------------------------------------------------
// 1. What the editor writes comes through as written
// ---------------------------------------------------------------------------

describe("what the page's editor writes comes through as written", () => {
  const written = [
    "",
    "plain text",
    "<p>Any student, <strong>no prerequisites</strong>.</p>",
    '<ul><li><p>Six weeks</p></li><li><p>One session a week</p></li></ul><p><a target="_blank" rel="noopener noreferrer nofollow" href="https://naisi.uk/courses" title="The catalogue">the catalogue</a></p>',
    '<p><a target="_blank" rel="noopener noreferrer" href="https://example.org/a?b=1&amp;c=2">out</a></p>',
    '<ol start="4"><li><p>Fourth</p></li></ol><blockquote><p><em>Quoted</em> and <u>underlined</u>, <s>struck</s>, <code>coded</code>.</p></blockquote>',
    "<p>line</p><hr /><p>a<br />break</p>",
    "<p>R&amp;D &amp; &lt;b&gt; and 5 &lt; 6</p>",
  ];

  test("over a hand-written corpus", () => {
    for (const html of written) assert.equal(neuterRichTextHtml(html), html, JSON.stringify(html));
  });

  test("over four thousand generated documents, safe and at rest", () => {
    const r = seeded(20261002);
    for (let i = 0; i < 4000; i += 1) {
      const html = wellFormed(r);
      const once = neuterRichTextHtml(html);
      assertSafe(once, html);
      assert.equal(neuterRichTextHtml(once), once, `document ${i}: ${JSON.stringify(html)}`);
    }
  });

  test("the generator reaches what it is meant to reach", () => {
    // A generator that never produced a link would prove nothing about links.
    const r = seeded(20261002);
    const all = Array.from({ length: 4000 }, () => neuterRichTextHtml(wellFormed(r))).join("\n");
    for (const needle of ['<a href="https://naisi.uk/courses"', ' title="', "<strong>", "</li>", "&lt;", "&gt;", '<a href="mailto:']) {
      assert.ok(all.includes(needle), `no generated document produced ${needle}`);
    }
    assert.doesNotMatch(all, /href="(?:javascript|data|vbscript):/i);
  });
});

// ---------------------------------------------------------------------------
// 2. Safe output on any input
// ---------------------------------------------------------------------------

describe("the output is safe whatever the input", () => {
  test("over six thousand strings of markup soup", () => {
    const r = seeded(77);
    for (let i = 0; i < 6000; i += 1) {
      const html = soup(r);
      assertSafe(neuterRichTextHtml(html), html);
    }
  });

  test("over the generated well-formed documents too", () => {
    const r = seeded(5);
    for (let i = 0; i < 2000; i += 1) {
      const html = wellFormed(r);
      assertSafe(neuterRichTextHtml(html), html);
    }
  });

  test("over the ways a tag is usually smuggled", () => {
    for (const html of [
      '<a href="javascript:alert(1)">x</a>',
      "<a href=javascript:alert(1)>x</a>",
      "<a href='  javascript:alert(1)'>x</a>",
      '<a href="&#106;avascript:alert(1)">x</a>',
      '<a href="jav\tascript:alert(1)">x</a>',
      '<a title="x" onmouseover="alert(1)" href="#">x</a>',
      '<a title=\'"><script>alert(1)</script>\'>x</a>',
      '<a title="\'><img src=x onerror=alert(1)>">x</a>',
      '<a href="https://x" title="><svg onload=alert(1)>">x</a>',
      "<p><<script>script>alert(1)<</script>/script></p>",
      "<p title='unclosed><script>alert(1)</script>",
      '<a href="https://x"onclick="alert(1)">x</a>',
      "<a/href=\"javascript:alert(1)\"/title=x>y</a>",
      "<img src=x onerror=alert(1)//",
      "<<p>>",
      "<p <script>alert(1)</script>>",
      '<a href="https://x" title="a"b" onclick="alert(1)">x</a>',
      "<math><mi xlink:href=\"data:x,<script>alert(1)</script>\">",
      "<iframe srcdoc=\"<script>alert(1)</script>\">",
      "<p>ok</p><a href=\"x",
      "<a title=\"never closes>and then <b>bold</b>",
    ]) {
      const out = neuterRichTextHtml(html);
      assertSafe(out, html);
      // Said again in plain terms, so a mistake in assertSafe cannot hide one.
      // A quoted value is text (a title may say anything), so it is read empty.
      assert.doesNotMatch(out, /<(?:script|img|svg|iframe|math)\b/i, html);
      assert.doesNotMatch(out.replace(/"[^"]*"/g, '""'), /<[a-z][^<>]*\son[a-z]+\s*=/i, html);
    }
  });

  test("reading the output again keeps it safe", () => {
    // The route neuters on write and the normaliser neuters again on read.
    const r = seeded(9);
    for (let i = 0; i < 2000; i += 1) {
      const html = soup(r);
      const twice = neuterRichTextHtml(neuterRichTextHtml(html));
      assertSafe(twice, html);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Time
// ---------------------------------------------------------------------------

describe("a block is read in time that grows with its length, and one longer or deeper than the cleaner reads is not drawn", () => {
  const { characters: MOST, open: DEEPEST, images: MOST_IMAGES, styleCharacters: LONGEST_STYLE } = RICH_TEXT_BOUNDS;
  // What the work cost, with room for a core several times slower: the
  // slowest block inside both bounds costs some tens of milliseconds of its
  // own thread's time on its first call in a fresh worker, and a block
  // outside them is turned away before anything reads it. Each family inside
  // the bounds runs in a worker that is stopped at the limit
  // (tests/lib/timeBox.mjs), so a reader that has gone slow fails here by
  // name instead of hanging the suite.
  const BOUND_MS = 1000;
  const LIMIT_MS = 6000;
  // The families inside the bounds are also costed on a tenth of their
  // length, in the same worker, and a family over BOUND_MS (as on a core far
  // slower than this one) passes only if it grew by no more than this from
  // the tenth to the whole and its tenth alone cost no more than half of
  // BOUND_MS. Measured on every family, the reader warmed first: growth at
  // most 9.8 when quiet and at most 22.2 with the machine kept busy, the
  // most on families whose tenth costs under a millisecond. A
  // reader made to read every character again from a fortieth of the others
  // grew 41 to 82 times; one that backtracks grows far more, or never
  // returns. A cost that does not grow at all (the same on the tenth as on
  // the whole) is held by the half instead: a cost that puts the whole over
  // BOUND_MS puts nearly as much on the tenth, while an honest family's
  // tenth costs a few milliseconds, at most about 80 on slow cores with the
  // machine kept busy, so a core some six times slower again would be needed
  // before an honest tenth reached half of BOUND_MS.
  const IN_STEP = 25;
  // Sixty characters cost a millisecond or two of CPU time on the first call
  // in a fresh worker. The tag pattern below that backtracks spends about 40
  // ms on fourteen pairs of quotes, 280 ms on sixteen and 1.7 seconds on
  // eighteen, and about two and a half times as long for every pair after
  // that, so on the twenty-nine here it would run for hours.
  const AT_ONCE_MS = 50;
  const MODULE = { kind: "call", module: "lib/firestore/coursePages.ts", fn: "neuterRichTextHtml" };
  const CLEANER = (list) => ({ kind: "call", module: "lib/html/cleanRichText.ts", fn: "cleanRichText", args: [list] });

  /** `[prefix, unit, total, suffix]` as the worker builds it: at most `most` characters in all, or one unit when a unit is longer. */
  const upTo = ([prefix, unit, suffix], most) => [prefix, unit, Math.max(1, most - prefix.length - suffix.length - unit.length + 1), suffix];
  /** The input the worker builds from `[prefix, unit, total, suffix]`. */
  const built = ([prefix, unit, total, suffix]) => prefix + unit.repeat(Math.ceil(total / unit.length)) + suffix;
  // [prefix, repeated unit, suffix]
  const families = {
    'a tag followed by pairs of quotes ("" repeated)': ["<a", '""', ""],
    "a tag followed by a run of double quotes": ["<a ", '"', ""],
    "a tag followed by alternating quotes": ["<a ", "'\"", ""],
    "a tag followed by quoted values that never reach a bracket": ["<a ", '"x" ', ""],
    "tags opening inside quoted values, over and over": ["", '<a "', ""],
    "the same with both kinds of quote": ["", "<a '\"<a \"'", ""],
    "a run of opening brackets": ["", "<", ""],
    "a run of tag openers with no bracket to close them": ["", "<a", ""],
    "a run of closing-tag openers": ["", "</a", ""],
    "one tag with a very long attribute name": ["<a ", "a", ">"],
    "one tag with a very long run of bare attributes": ["<a ", "b ", ">"],
    "one tag with a very long run of equals signs": ["<a ", "=", ">"],
    "one tag with many attributes that have no value": ["<a ", "a= ", ">"],
    "one link with a value that never closes": ['<a href="', "x", ""],
    "one link with a very long unquoted value": ["<a href=", "x", ">"],
    "a run of script openers that never close": ["", "<script", ""],
    "a script closer followed by a long run of spaces, repeated": ["", `</script${" ".repeat(500)}`, ""],
    "many real tags": ["", "<p>x</p>", ""],
    "a run of ampersands": ["", "&", ""],
    "a run of closing brackets": ["", ">", ""],
    "a long ordinary document": [
      "",
      '<p>Any student, <strong>no prerequisites</strong>. <a href="https://naisi.uk/courses" title="Catalogue">the catalogue</a></p>',
      "",
    ],
  };

  for (const [name, shape] of Object.entries(families)) {
    test(`${name}: just under the length the cleaner reads, inside ${BOUND_MS} ms`, async () => {
      const repeat = upTo(shape, MOST);
      const tenth = upTo(shape, MOST / 10);
      assert.ok(built(repeat).length <= MOST);
      const run = await timeBoxed({ ...MODULE, repeat, tenth: { repeat: tenth } }, LIMIT_MS);
      assert.ok(run.finished, `still running after ${LIMIT_MS} ms and was stopped: the reader no longer reads this once`);
      assertCostInStep(run, BOUND_MS, IN_STEP, name);
      assertSafe(run.result, `${shape[0]}${shape[1]}${shape[1]}${shape[1]}...${shape[2]}`);
    });
  }

  test(`each of those families at twice and ten times that length is not drawn, inside ${BOUND_MS} ms`, () => {
    for (const [name, shape] of Object.entries(families)) {
      for (const times of [2, 10]) {
        const html = built(upTo(shape, times * MOST));
        assert.ok(html.length > MOST, name);
        const run = costOf(() => neuterRichTextHtml(html));
        assert.equal(run.result, "", `${name} at ${times} times`);
        assertCostUnder(run, BOUND_MS, `${name} at ${times} times`);
      }
    }
  });

  // The shapes that make the library's parser keep many elements open, or
  // break its text into many pieces, each as `[prefix, unit, suffix]` for a
  // given number of elements open at once and of images, on the list it is
  // slowest on.
  const runs = (perUnit, open) => Math.max(1, Math.floor(open / perUnit));
  /** A style of `color:` and then words, ending in a keyword, as long as an email keeps. */
  const longestStyle = (word) => `color:${word.repeat(Math.floor((LONGEST_STYLE - 16) / word.length))} important`;
  const heavy = {
    "a paragraph, an unknown element, a list and an item, opened over and over and then closed": {
      list: "email",
      at: (open) => ["", "<p>a<x><ul><li>b".repeat(runs(4, open)) + "</li></ul></x></p>".repeat(runs(4, open)), ""],
      deepens: true,
    },
    "divisions opened over and over and then closed": {
      list: "web",
      at: (open) => ["", "<div>a".repeat(open) + "</div>".repeat(open), ""],
      deepens: true,
    },
    "an svg element and then paragraphs": {
      list: "email",
      at: (open) => [`<svg>${"<p>".repeat(open - 1)}`, "a", ""],
      deepens: true,
    },
    "a noscript element and a paragraph's end tag, over and over and then closed": {
      list: "web",
      at: (open) => ["", "<noscript></p>".repeat(open - 1) + "</noscript>".repeat(open - 1), ""],
      deepens: true,
    },
    "the most elements open, and one more opened and closed over and over": {
      list: "email",
      at: (open) => ["<div>".repeat(open - 1), "<b>x</b>", ""],
      deepens: true,
    },
    "the most elements open, and an end tag that closes nothing over and over": {
      list: "web",
      at: (open) => ["<div>".repeat(open), "</x>", ""],
      deepens: true,
    },
    "markup that takes more than one pass to come to rest": {
      list: "email",
      at: (open) => ["", "<p>a<b><hr>".repeat(runs(2, open)) + "</b></p>".repeat(runs(2, open)), ""],
      deepens: true,
    },
    "a bracket that opens nothing, at every character": { list: "email", at: () => ["<p>", "<", "</p>"] },
    "a bracket and a space, over and over": { list: "web", at: () => ["<p>", "< ", "</p>"] },
    "line breaks": { list: "web", at: () => ["", "<br>", ""] },
    "as many images with no address as a block holds, after a long run of ampersands": {
      list: "email",
      at: (open, images) => ["ā", "&", "<img>".repeat(images)],
      adds: "images",
    },
    "a title of quotes, then as many images with no address as a block holds": {
      list: "email",
      at: (open, images) => ["<a title='ā", '"', `'>x</a>${"<img>".repeat(images)}`],
      adds: "images",
    },
    "paragraphs that each carry their own styles": {
      list: "email",
      at: () => ["", '<p style="margin:0 0 14px;font-size:13px;color:#71717a">Sent by the committee</p>', ""],
    },
    "paragraphs whose styles are each as long as an email keeps, short words and then a keyword": {
      list: "email",
      at: () => ["", `<p style="${longestStyle(" ā")}">x</p>`, ""],
    },
    "links whose styles are each as long as an email keeps, short words and then a keyword": {
      list: "email",
      at: () => ["", `<a href="https://example.org/" style="${longestStyle(" ā")}">x</a>`, ""],
    },
    "one paragraph whose style fills the block, short words and then a keyword": {
      list: "email",
      at: () => ['<p style="color:', " ā", ' important">x</p>'],
    },
    "one link whose style fills the block, short words and then a keyword": {
      list: "email",
      at: () => ['<a href="https://example.org/" style="color:', " ā", ' important">x</a>'],
    },
  };

  for (const [name, { list, at }] of Object.entries(heavy)) {
    test(`${name}: just under every bound, on the ${list} list, inside ${BOUND_MS} ms`, async () => {
      const repeat = upTo(at(DEEPEST, MOST_IMAGES), MOST);
      // A tenth of the length, at the same depth and with the same images.
      const tenth = upTo(at(DEEPEST, MOST_IMAGES), MOST / 10);
      const html = built(repeat);
      assert.ok(html.length <= MOST && mostOpenAtOnce(html) <= DEEPEST, "the family is not inside both bounds");
      assert.ok(imagesIn(html) <= MOST_IMAGES, "the family holds more images than a block may");
      const run = await timeBoxed({ ...CLEANER(list), repeat, tenth: { repeat: tenth } }, LIMIT_MS);
      assert.ok(run.finished, `still running after ${LIMIT_MS} ms and was stopped`);
      assertCostInStep(run, BOUND_MS, IN_STEP, name);
      assert.equal(run.result, cleanRichText(html, list));
      if (list === "web") assertSafe(run.result, name);
    });
  }

  test(`each of those families at twice and ten times a bound is not drawn, inside ${BOUND_MS} ms`, () => {
    for (const [name, { list, at, deepens, adds }] of Object.entries(heavy)) {
      const cases = [2, 10].map((times) => [`${times} times the length`, built(upTo(at(DEEPEST, MOST_IMAGES), times * MOST))]);
      if (deepens) {
        for (const times of [2, 10]) cases.push([`${times} times the depth`, built(upTo(at(times * DEEPEST, MOST_IMAGES), MOST))]);
      }
      if (adds === "images") {
        for (const times of [2, 10]) cases.push([`${times} times the images`, built(upTo(at(DEEPEST, times * MOST_IMAGES), MOST))]);
      }
      for (const [over, html] of cases) {
        assert.ok(
          html.length > MOST || mostOpenAtOnce(html) > DEEPEST || imagesIn(html) > MOST_IMAGES,
          `${name}, ${over}: inside every bound`,
        );
        const run = costOf(() => cleanRichText(html, list));
        assert.equal(run.result, "", `${name}, ${over}`);
        assertCostUnder(run, BOUND_MS, `${name}, ${over}`);
      }
    }
  });

  test(`an image with no address after every letter, as long as a block may be, holds more images than a block may and is not drawn, inside ${BOUND_MS} ms`, () => {
    for (const list of ["web", "email"]) {
      const html = built(upTo(["", "a<img>", ""], MOST));
      assert.ok(html.length <= MOST && mostOpenAtOnce(html) <= DEEPEST && imagesIn(html) > MOST_IMAGES);
      const run = costOf(() => cleanRichText(html, list));
      assert.equal(run.result, "", list);
      assertCostUnder(run, BOUND_MS, list);
    }
  });

  test("sixty characters of quotes return at once", async () => {
    const run = await timeBoxed({ ...MODULE, input: `<A${'""'.repeat(29)}` }, LIMIT_MS);
    assert.ok(run.finished, "sixty characters of quotes did not return");
    assertCostUnder(run, AT_ONCE_MS, "sixty characters of quotes");
  });

  test("the time limit itself works: a pattern that does backtrack is stopped and reported", async () => {
    // A tag pattern that backtracks, on forty characters. If this ever
    // FINISHES, the box is not measuring what it claims to.
    const run = await timeBoxed(
      { kind: "regex-test", source: BACKTRACKING_TAG.source, flags: "", input: `<a${'""'.repeat(40)}` },
      400,
    );
    assert.equal(run.finished, false);
  });
});

// ---------------------------------------------------------------------------
// 4. The edges
// ---------------------------------------------------------------------------

describe("a tag that never closes", () => {
  test("a tag the input ends inside is not drawn, and what came before it is", () => {
    assert.equal(neuterRichTextHtml('<p>ok</p><a href="x'), "<p>ok</p>");
    assert.equal(neuterRichTextHtml("before <strong and after"), "before ");
    assert.equal(neuterRichTextHtml('<a title="never closes>and then <b>bold</b>'), "");
    assert.equal(neuterRichTextHtml('<h2>Title</h2><p onclick="x">body</p><em'), "Title<p>body</p>");
  });

  test("an element opened and never closed ends where the block ends", () => {
    assert.equal(
      neuterRichTextHtml('<p>Apply via <a href="https://naisi.uk/apply">the form'),
      '<p>Apply via <a href="https://naisi.uk/apply">the form</a></p>',
    );
    assert.equal(neuterRichTextHtml("<s>strike everything after"), "<s>strike everything after</s>");
  });

  test("a bracket that opens nothing is text, and one that opens a comment is not drawn", () => {
    for (const [html, out] of [
      ["5 < 6", "5 &lt; 6"],
      ["<3", "&lt;3"],
      ["< p>", "&lt; p&gt;"],
      ["<>", "&lt;&gt;"],
      ["a <", "a &lt;"],
      ["<1a>", "&lt;1a&gt;"],
      ["</>", ""],
      ["</ p>", ""],
      ["<!-- c -->", ""],
    ]) {
      assert.equal(neuterRichTextHtml(html), out, html);
    }
  });
});

describe("attributes are read the way they were", () => {
  const link = (attrs) => neuterRichTextHtml(`<a${attrs}>x</a>`);

  test("quoted, unquoted, spaced and upper-case", () => {
    assert.equal(link(' href="https://naisi.uk"'), '<a href="https://naisi.uk">x</a>');
    assert.equal(link(" href='https://naisi.uk'"), '<a href="https://naisi.uk">x</a>');
    assert.equal(link(" href=https://naisi.uk"), '<a href="https://naisi.uk">x</a>');
    assert.equal(link(' href = "https://naisi.uk"'), '<a href="https://naisi.uk">x</a>');
    assert.equal(link(' HREF="https://naisi.uk" TITLE="T"'), '<a href="https://naisi.uk" title="T">x</a>');
  });

  test("a bare attribute is passed over and the next one is still read", () => {
    assert.equal(link(' download href="/courses"'), '<a href="/courses">x</a>');
    assert.equal(link(' hidden disabled title="t"'), '<a title="t">x</a>');
  });

  test("a link keeps its address, its title and a new tab, and an href has to be on the allowlist", () => {
    assert.equal(
      link(' class="c" style="s" onclick="o" target="_blank" href="#a"'),
      '<a target="_blank" href="#a" rel="noopener noreferrer">x</a>',
    );
    assert.equal(link(' href="javascript:alert(1)" title="t"'), '<a title="t">x</a>');
    assert.equal(link(' href="data:text/html,x"'), "<a>x</a>");
  });

  test("a name that merely ends in href is not href", () => {
    assert.equal(link(' data-href="https://naisi.uk"'), "<a>x</a>");
    assert.equal(link(' xhref="https://naisi.uk"'), "<a>x</a>");
  });

  test("a value is escaped so it cannot end its own quotes", () => {
    assert.equal(link(" title='say \"hi\"'"), '<a title="say &quot;hi&quot;">x</a>');
    assert.equal(link(' title="a<b"'), '<a title="a&lt;b">x</a>');
  });
});
