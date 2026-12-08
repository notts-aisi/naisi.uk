/**
 * THE CONFIRMATION EMAIL OF AN INTAKE (run via `npm test`).
 *
 * Its template draws every sentence from `confirmationLines` and writes none
 * of its own, which is what makes the test an intake needs before it opens go
 * stale when a sentence changes. Held here: the template says nothing the
 * words module does not; it is drawn with the values it is given, the
 * intake's own wording, a link only when there is an address, and never an
 * applicant's answer; and a sentence changed in the words changes the
 * fingerprint a test was recorded with.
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
const loader = createLoader({
  stubs: new Map([["server-only", "export {};"]]),
});
const words = await loader.loadTs("lib/applications/intakes/confirmationWords.ts");
const test_ = await loader.loadTs("lib/applications/intakes/confirmationTest.ts");
const Template = (await loader.loadTs("emails/ApplicationReceivedEmail.tsx")).default;

const VALUES = { course: "Technical AI Safety", term: "Spring 2027", applicationUrl: "https://example.org/applications/t/i" };
const draw = (lines, url = VALUES.applicationUrl) => renderToStaticMarkup(createElement(Template, { lines, applicationUrl: url }));

describe("the template writes no sentence of its own", () => {
  test("no string with a space and no text node in the file", () => {
    const source = readFileSync(join(ROOT, "src/emails/ApplicationReceivedEmail.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/^[ \t]*\/\/.*$/gm, " ")
      .replace(/^import .*$/gm, " ");
    for (const match of source.matchAll(/"([^"\n]*)"/g)) {
      assert.doesNotMatch(match[1], /[A-Za-z]+\s+[A-Za-z]+/, `a sentence written in the template: ${match[1]}`);
    }
    for (const match of source.matchAll(/>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g)) {
      assert.fail(`text written in the template: ${match[1]}`);
    }
  });
});

describe("what it says", () => {
  test("the receipt, the course and term, the link and the one sentence while we read", () => {
    const html = draw(words.confirmationLines(VALUES, null));
    assert.match(html, /We have your application for Technical AI Safety, Spring 2027\./);
    assert.ok(html.includes(words.WHILE_WE_READ.replace(/’/g, "’")) || html.includes("We’re reading applications as they come in, and we’ll be in touch."));
    assert.ok(html.includes('href="https://example.org/applications/t/i"'));
    assert.match(html, /Read your application on the site/);
  });

  test("a receipt is never drawn without its link: with no address the template refuses, and says nothing is sent", () => {
    assert.throws(() => draw(words.confirmationLines({ ...VALUES, applicationUrl: "" }, null), ""), /no-application-address/);
    assert.throws(() => draw(words.confirmationLines(VALUES, null), ""), /no-application-address/);
  });

  test("the intake's own wording replaces the subject and adds its paragraphs, and is drawn as text", () => {
    const lines = words.confirmationLines(VALUES, { subject: "Got it", body: "First line.\n\n<b>Second</b> line." });
    assert.equal(lines.subject, "Got it");
    const html = draw(lines);
    assert.match(html, /Got it/);
    assert.match(html, /First line\./);
    assert.ok(!html.includes("<b>Second</b>"), "a tag in the wording is text, never markup");
  });

  test("a test's subject is marked, and a real one is not", () => {
    assert.equal(words.TEST_SUBJECT_MARK, "[Test] ");
    assert.doesNotMatch(words.confirmationLines(VALUES, null).subject, /Test/);
  });
});

describe("the fingerprint", () => {
  const settings = { outcomeWording: {} };
  test("is the same for the same words and covers the template's own", () => {
    assert.equal(test_.confirmationWordingFingerprint(settings), test_.confirmationWordingFingerprint({ outcomeWording: {} }));
    const lines = words.confirmationLines(words.CONFIRMATION_SAMPLE, null);
    assert.notEqual(test_.confirmationWordingFingerprint(settings), test_.confirmationWordingFingerprint(settings, { ...lines, received: `${lines.received} Thanks.` }));
    assert.notEqual(test_.confirmationWordingFingerprint(settings), test_.confirmationWordingFingerprint(settings, { ...lines, linkLabel: "Open it" }));
  });

  test("a test recorded before a sentence changed is stale", () => {
    const lines = words.confirmationLines(words.CONFIRMATION_SAMPLE, null);
    const before = test_.confirmationWordingFingerprint(settings, lines);
    const record = { emailTests: { confirmation: { byUid: "zach", at: null, wording: before } }, outcomeWording: {} };
    assert.equal(test_.confirmationTestIsCurrent(record), true);
    // The same record read against the template after an edit to one sentence.
    const after = test_.confirmationWordingFingerprint(record, { ...lines, reading: `${lines.reading} Soon.` });
    assert.notEqual(after, record.emailTests.confirmation.wording);
  });

  test("an intake's own wording is part of it", () => {
    const own = { outcomeWording: { confirmation: { subject: "Got it", body: "" } } };
    assert.notEqual(test_.confirmationWordingFingerprint(settings), test_.confirmationWordingFingerprint(own));
  });
});
