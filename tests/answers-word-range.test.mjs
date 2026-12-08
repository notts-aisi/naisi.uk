/**
 * How long a written answer should be, counted the same way on both sides.
 *
 * Run with `npm test` (Node's built-in runner, no dependencies).
 *
 *  1. THE COUNT (`wordFit` in `src/lib/answers/wordRange.ts`) is the form's
 *     own `countWords`, run here over the same texts, and the fit against a
 *     range is held at every edge: one word under, on each bound, one over.
 *     A bound that is not a whole number not below nought is no bound.
 *  2. THE SERVER CHECK (`answersOutsideRange`) returns the ids of the answers
 *     outside their range, in question order, and nothing else. A blank, a
 *     missing or a non-text answer is another check's to refuse, and a
 *     question id only an object's prototype answers to finds nothing.
 *  3. THE METER'S WORDS read as the form shows them, and the meter
 *     (`src/components/answers/WordMeter.tsx`) draws them with a bar, says the
 *     count to a screen reader, announces nothing as the page loads, and
 *     draws no control of its own, so it can never stop anybody typing.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const STYLES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const { loadTs } = createLoader({ stubs: new Map([["./WordMeter.module.css", STYLES]]) });

const range = await loadTs("lib/answers/wordRange.ts");
const { countWords } = await loadTs("lib/applications/validate.ts");
const { default: WordMeter } = await loadTs("components/answers/WordMeter.tsx");
const { wordFit, answersOutsideRange, wordMeterWords, rangeWords, LONG_ANSWER_WORDS } = range;

const words = (n) => Array.from({ length: n }, (_, at) => `w${at}`).join(" ");

// ---------------------------------------------------------------------------
// 1. The count
// ---------------------------------------------------------------------------

describe("the count is the form's own", () => {
  test("every text counts as countWords counts it", () => {
    const texts = [
      "",
      "   ",
      "one",
      "  one  two  ",
      "one\ntwo\tthree",
      "- a bullet\n- **bold** words",
      "hyphen-ated words, and punctuation .",
      " non breaking spaces",
      "　ideographic　space",
      words(1000),
    ];
    for (const text of texts) {
      assert.equal(wordFit(text, {}).count, countWords(text), JSON.stringify(text.slice(0, 40)));
    }
  });

  test("the fit at every edge of a range", () => {
    const at = (n, r) => wordFit(words(n), r).fit;
    const both = { minWords: 250, maxWords: 1000 };
    assert.equal(at(0, both), "under");
    assert.equal(at(249, both), "under");
    assert.equal(at(250, both), "within");
    assert.equal(at(1000, both), "within");
    assert.equal(at(1001, both), "over");
    assert.equal(at(0, { minWords: 1 }), "under");
    assert.equal(at(5000, { minWords: 1 }), "within");
    assert.equal(at(0, { maxWords: 100 }), "within");
    assert.equal(at(101, { maxWords: 100 }), "over");
    assert.equal(at(7, {}), "within");
    assert.equal(at(7, { minWords: null, maxWords: null }), "within");
  });

  test("a bound that is not a whole number not below nought is no bound", () => {
    for (const bad of [Number.NaN, -1, 2.5, Infinity, -Infinity, "250", true, {}]) {
      assert.equal(wordFit("one", { minWords: bad }).fit, "within", `minWords ${String(bad)}`);
      assert.equal(wordFit(words(50), { maxWords: bad }).fit, "within", `maxWords ${String(bad)}`);
    }
  });

  test("a range the wrong way round is held as written: nothing fits it", () => {
    assert.equal(wordFit(words(150), { minWords: 200, maxWords: 100 }).fit, "under");
    assert.equal(wordFit(words(250), { minWords: 200, maxWords: 100 }).fit, "over");
  });

  test("a new long answer asks for 250 to 1,000 words", () => {
    assert.deepEqual({ ...LONG_ANSWER_WORDS }, { minWords: 250, maxWords: 1000 });
    assert.ok(Object.isFrozen(LONG_ANSWER_WORDS));
  });
});

// ---------------------------------------------------------------------------
// 2. The server check
// ---------------------------------------------------------------------------

describe("the server check returns which answers are outside their range, by id, and nothing else", () => {
  const questions = [
    { id: "under", minWords: 3, maxWords: 5 },
    { id: "within", minWords: 3, maxWords: 5 },
    { id: "over", maxWords: 2 },
    { id: "noRange" },
    { id: "blank", minWords: 2 },
    { id: "spaces", minWords: 2 },
    { id: "missing", minWords: 2 },
    { id: "notText", minWords: 2 },
    { id: "list", minWords: 2 },
    { id: "constructor", minWords: 2 },
    { id: "toString", maxWords: 0 },
  ];
  const answers = {
    under: "one two",
    within: "one two three four",
    over: "one two three",
    noRange: words(5000),
    blank: "",
    spaces: "   \n ",
    notText: 7,
    list: ["one"],
  };

  test("the ids of the answers outside their range, in the order of the questions", () => {
    assert.deepEqual(answersOutsideRange(questions, answers), ["under", "over"]);
  });

  test("a list of strings and nothing else", () => {
    const outside = answersOutsideRange(questions, answers);
    assert.ok(Array.isArray(outside));
    for (const id of outside) assert.equal(typeof id, "string");
  });

  test("a question asked twice is named once", () => {
    assert.deepEqual(answersOutsideRange([questions[0], questions[0]], answers), ["under"]);
  });

  test("an answer the map only inherits is not read", () => {
    const inherited = Object.create({ under: "one" });
    assert.deepEqual(answersOutsideRange([questions[0]], inherited), []);
  });

  test("no answers at all is nothing outside a range", () => {
    assert.deepEqual(answersOutsideRange(questions, null), []);
    assert.deepEqual(answersOutsideRange(questions, undefined), []);
    assert.deepEqual(answersOutsideRange([], answers), []);
  });

  test("it agrees with the count the meter shows, answer by answer", () => {
    for (const question of questions) {
      const value = answers[question.id];
      if (typeof value !== "string" || value.trim() === "") continue;
      const meter = wordMeterWords(value, question);
      assert.equal(answersOutsideRange([question], answers).length === 1, meter.fit !== "within", question.id);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. The meter
// ---------------------------------------------------------------------------

describe("what the meter says", () => {
  const LONG = { minWords: 250, maxWords: 1000 };

  test("outside the range, the count and the range", () => {
    assert.equal(wordMeterWords(words(180), LONG).shown, "180 words · at least 250, at most 1,000");
    assert.equal(wordMeterWords(words(1050), LONG).shown, "1,050 words · at least 250, at most 1,000");
    assert.equal(wordMeterWords("", LONG).shown, "0 words · at least 250, at most 1,000");
    assert.equal(wordMeterWords("one", LONG).shown, "1 word · at least 250, at most 1,000");
  });

  test("within the range, the count and a tick", () => {
    assert.equal(wordMeterWords(words(310), LONG).shown, "310 words ✓");
    assert.equal(wordMeterWords(words(1000), LONG).shown, "1,000 words ✓");
  });

  test("one bound, or none", () => {
    assert.equal(wordMeterWords(words(10), { minWords: 20 }).shown, "10 words · at least 20");
    assert.equal(wordMeterWords(words(120), { maxWords: 100 }).shown, "120 words · at most 100");
    assert.equal(wordMeterWords(words(80), { maxWords: 100 }).shown, "80 words ✓");
    assert.equal(wordMeterWords(words(12), {}).shown, "12 words");
    assert.equal(rangeWords({}), "");
  });

  test("a screen reader hears the same, with the tick in words", () => {
    assert.equal(wordMeterWords(words(180), LONG).spoken, "180 words, at least 250, at most 1,000");
    assert.equal(wordMeterWords(words(310), LONG).spoken, "310 words, within the range");
    assert.equal(wordMeterWords(words(12), {}).spoken, "12 words");
  });
});

describe("the meter", () => {
  const meter = (text, props = {}) =>
    renderToStaticMarkup(createElement(WordMeter, { text, minWords: 250, maxWords: 1000, id: "q1-count", ...props }));

  test("a bar for the eye, the line for the eye, the count for the box to point at, and a quiet live region", () => {
    assert.equal(
      meter(words(180)),
      '<div class="meter">' +
        '<span class="track" aria-hidden="true"><span class="fill" data-fit="under" style="width:18%"></span>' +
        '<span class="tick" style="left:25%"></span></span>' +
        '<span class="line" data-fit="under" aria-hidden="true">180 words · at least 250, at most 1,000</span>' +
        '<span id="q1-count" class="visually-hidden">180 words, at least 250, at most 1,000</span>' +
        '<span class="visually-hidden" aria-live="polite" aria-atomic="true"></span>' +
        "</div>",
    );
  });

  test("within the range the bar and the line say so", () => {
    const html = meter(words(310));
    assert.match(html, /<span class="fill" data-fit="within" style="width:31%"><\/span>/);
    assert.match(html, /<span class="line" data-fit="within" aria-hidden="true">310 words ✓<\/span>/);
  });

  test("the bar stops at its end however long the answer runs", () => {
    assert.match(meter(words(1500)), /data-fit="over" style="width:100%"/);
  });

  test("the bar's lengths are written to a tenth of a per cent", () => {
    const html = meter(words(1), { minWords: 2, maxWords: 3 });
    assert.match(html, /style="width:33\.3%"/);
    assert.match(html, /<span class="tick" style="left:66\.7%"><\/span>/);
  });

  test("with no range there is no bar, and with one bound no tick", () => {
    const none = meter(words(5), { minWords: null, maxWords: null });
    assert.ok(!none.includes('class="track"'));
    assert.match(none, /aria-hidden="true">5 words<\/span>/);
    const one = meter(words(5), { minWords: null, maxWords: 100 });
    assert.match(one, /class="fill" data-fit="within" style="width:5%"/);
    assert.ok(!one.includes('class="tick"'));
  });

  test("nothing is announced as the page loads", () => {
    for (const text of ["", words(180), words(310)]) {
      assert.match(meter(text), /<span class="visually-hidden" aria-live="polite" aria-atomic="true"><\/span><\/div>$/);
    }
  });

  test("it draws no control and sets no limit, so it never stops anybody typing", () => {
    const html = meter(words(2000));
    assert.ok(!/<(textarea|input|button|select)\b/.test(html));
    assert.ok(!/maxlength|disabled|readonly/i.test(html));
  });
});
