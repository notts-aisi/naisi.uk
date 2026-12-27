/**
 * THE OUTCOME EMAILS OF AN INTAKE (run via `npm test`).
 *
 * The template draws every sentence from `outcomeLines` and writes none of its
 * own, which is what makes the test each kind needs go stale when a sentence
 * changes. Held here: the template says nothing the words module does not;
 * each kind says what it should and never a word applicants do not see; a
 * booking link is a button only when there is one; the fingerprint of each
 * kind is its own and goes stale when the words change.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const loader = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const words = await loader.loadTs("lib/applications/intakes/decide/words.ts");
const outcomeTest = await loader.loadTs("lib/applications/intakes/decide/outcomeTest.ts");
const Template = (await loader.loadTs("emails/ApplicationOutcomeEmail.tsx")).default;

const V = { ...words.OUTCOME_SAMPLE, course: "Technical AI Safety", term: "Spring 2027" };
const draw = (kind, values = V, wording = null) =>
  renderToStaticMarkup(createElement(Template, { lines: words.outcomeLines(kind, values, wording), applicationUrl: values.applicationUrl }));

describe("the template writes no sentence of its own", () => {
  test("no string with a space and no text node in the file", () => {
    const source = readFileSync(join(ROOT, "src/emails/ApplicationOutcomeEmail.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/^[ \t]*\/\/.*$/gm, " ")
      .replace(/^import .*$/gm, " ");
    for (const match of source.matchAll(/"([^"\n]*)"/g)) assert.doesNotMatch(match[1], /[A-Za-z]+\s+[A-Za-z]+/, match[1]);
    for (const match of source.matchAll(/>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g)) assert.fail(`text written in the template: ${match[1]}`);
  });
});

describe("what each kind says", () => {
  test("a place names the course and term and promises a day; Let's talk carries the message and a Book a time button", () => {
    assert.match(draw("accept"), /You’re in: Technical AI Safety, Spring 2027/);
    const accepted = words.outcomeLines("accept", V, null);
    assert.equal(accepted.subject, "You’re in: Technical AI Safety, Spring 2027", "no full stop in the subject");
    assert.equal(accepted.received, "We’d love you to join us. Week 1 starts on Mon 14 Jan.");
    assert.deepEqual(accepted.paragraphs, [V.message], "a decider's note, when there is one, follows the promise");
    assert.deepEqual(words.outcomeLines("accept", { ...V, message: "" }, { subject: "", body: "Our own paragraph." }).paragraphs, ["Our own paragraph."], "the intake's own paragraph follows the promise");
    const talk = draw("lets-talk");
    assert.match(talk, /We’d like to talk with you/);
    assert.match(talk, /Sample message from the person who decided\./);
    assert.match(talk, /Book a time on example\.org/);
    assert.ok(talk.includes('href="https://example.org/book"'));
    assert.doesNotMatch(draw("lets-talk", { ...V, bookingLink: "" }), /Book a time/);
  });
  test("a booking link that is not https is never drawn as a button", () => {
    for (const link of ["http://example.org/book", "HTTP://example.org/book", "ftp://example.org/book", "example.org/book"]) {
      assert.doesNotMatch(draw("lets-talk", { ...V, bookingLink: link }), /Book a time/, link);
    }
  });
  test("another course names the other course; invitation says where to answer; not this time mentions events", () => {
    assert.match(draw("another-course"), /We can’t offer you a place on it this time, but we think Sample other course would suit you better/);
    assert.equal(words.outcomeLines("another-course", V, null).subject, "A suggestion about your application to Technical AI Safety");
    assert.match(draw("invitation"), /You’re invited to join Technical AI Safety, Spring 2027\./);
    assert.match(draw("not-this-time"), /We can’t offer you a place this time\./);
    assert.match(draw("not-this-time"), /We’d love to see you at our events\./);
    assert.equal(words.outcomeLines("lets-talk", V, null).subject, "We’d like to talk about Technical AI Safety, Spring 2027");
  });
  test("a reversal and a second place are the admin's own message", () => {
    for (const kind of ["reversal", "second-place"]) {
      const lines = words.outcomeLines(kind, { ...V, message: "First line.\n\nSecond line." });
      assert.equal(lines.received, "First line.");
      assert.deepEqual(lines.paragraphs, ["Second line."]);
      assert.equal(lines.preheader, "Second line.", "the preview is the second paragraph, not the greeting");
    }
  });
  test("every kind carries the link, and none holds a word applicants never see", () => {
    // "waiting list" stands in its one sentence and nowhere else: that sentence, exactly, is taken out first.
    const sentence = "We can’t offer you a place yet and have put you on the waiting list.".toLowerCase();
    for (const kind of words.OUTCOME_EMAIL_KINDS) {
      const lines = words.outcomeLines(kind, V, null);
      assert.ok(draw(kind).includes(`href="${V.applicationUrl}"`), kind);
      const said = JSON.stringify(lines).toLowerCase().replace(JSON.stringify(V.message).toLowerCase(), "").split(sentence).join(" ");
      for (const banned of ["waitlist", "waiting list", "waiting-list", "rejected", "pool", "on hold", "score", "lean"]) assert.ok(!said.includes(banned), `${kind}: ${banned}`);
    }
    for (const template of [words.reversalTemplate({ firstName: "A", course: "C", term: "T" }), words.secondPlaceTemplate({ firstName: "A", course: "C", term: "T" })]) {
      for (const banned of ["waitlist", "rejected", "pool", "on hold", "score", "lean"]) assert.ok(!template.toLowerCase().includes(banned));
    }
  });
  test("the two templates are the owner's, with contractions, and the second place's is one text for both forms", () => {
    const reversal = words.reversalTemplate({ firstName: "Bea", course: "C", term: "T" }).split("\n\n");
    assert.deepEqual(reversal, ["Hello Bea,", "We’ve changed what we told you about your application to C, T. Please read your application on the site for where it stands now.", "We’re sorry for the confusion."]);
    const second = words.secondPlaceTemplate({ firstName: "Bea", course: "C", term: "T" }).split("\n\n");
    assert.deepEqual(second, ["Hello Bea,", "We’d like to offer you a place on C, T. This is a second place this term, beside the one you already hold.", "Your application on the site has the details."]);
  });
  test("with no address the template refuses", () => {
    assert.throws(() => draw("accept", { ...V, applicationUrl: "" }), /no-application-address/);
  });
  test("the intake's own wording replaces the subject and is drawn as text", () => {
    const html = draw("not-this-time", V, { subject: "Thanks", body: "<b>Ours</b>" });
    assert.match(html, /Thanks/);
    assert.ok(!html.includes("<b>Ours</b>"));
  });
});

describe("the fingerprint", () => {
  const settings = { outcomeWording: {} };
  test("is its own for each kind, steady, and changes with the intake's wording and the template's sentences", () => {
    const seen = new Set(words.OUTCOME_EMAIL_KINDS.map((kind) => outcomeTest.outcomeWordingFingerprint(kind, settings)));
    assert.equal(seen.size, words.OUTCOME_EMAIL_KINDS.length);
    assert.equal(outcomeTest.outcomeWordingFingerprint("accept", settings), outcomeTest.outcomeWordingFingerprint("accept", { outcomeWording: {} }));
    assert.notEqual(outcomeTest.outcomeWordingFingerprint("accept", { outcomeWording: { accept: { subject: "S", body: "" } } }), outcomeTest.outcomeWordingFingerprint("accept", settings));
    const edited = { ...words.outcomeLines("accept", words.OUTCOME_SAMPLE, null), received: "A changed sentence." };
    assert.notEqual(outcomeTest.outcomeWordingFingerprint("accept", settings, edited), outcomeTest.outcomeWordingFingerprint("accept", settings));
  });
  test("a recorded test counts only while the words are the ones it went with", () => {
    const fp = outcomeTest.outcomeWordingFingerprint("accept", settings);
    const tested = { outcomeWording: {}, emailTests: { accept: { byUid: "zach", at: null, wording: fp } } };
    assert.equal(outcomeTest.outcomeTestIsCurrent("accept", tested), true);
    assert.equal(outcomeTest.outcomeTestIsCurrent("lets-talk", tested), false);
    assert.equal(outcomeTest.outcomeTestStanding("lets-talk", tested).state, "none");
    const changed = { ...tested, outcomeWording: { accept: { subject: "New", body: "" } } };
    assert.equal(outcomeTest.outcomeTestStanding("accept", changed).state, "stale");
  });
});
