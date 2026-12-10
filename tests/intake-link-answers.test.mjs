/**
 * LINK ANSWERS ON A PER-COURSE APPLICATION (run via `npm test`).
 *
 * Held here, each against the real libraries:
 *
 * 1. EVERY LINK ANSWER STARTS `https://`: save and send refuse an `http://` address in the sentence that
 *    already says so, and a stored `http://` answer is drawn as plain text with no Open button. The shared
 *    default (`answerLinkTarget`, `answerLinks`) is unchanged: it still opens `http://` unless asked not to.
 * 2. "GOOGLE DRIVE OR DOCS LINKS ONLY" is a per-question setting, read as off when absent or unreadable,
 *    stored only when on, and held on the server: exactly `drive.google.com` or `docs.google.com` over
 *    `https://`, with no other subdomain, no look-alike, no userinfo and no port.
 * 3. THE READER'S OPEN BUTTON opens in a new tab with `rel="noopener noreferrer nofollow"` and names the
 *    site before the press, for every link answer on a per-course application.
 * 4. THE STARTER QUESTIONS carry the setting on the CV question, with its help text.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";
import { TERM } from "./lib/intakeApplyWorld.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STYLES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const { loadTs } = createLoader({ stubs: new Map([["./AnswerLink.module.css", STYLES]]) });
const { answerLinkTarget, answerLinks } = await loadTs("lib/answers/answerLink.ts");
const { default: AnswerLink } = await loadTs("components/answers/AnswerLink.tsx");

const { lib } = makeWorld("__intakeLinkAnswers");
const answers = await lib("applications", "intakes", "apply", "answers.ts");
const formNormalise = await lib("applications", "intakes", "formNormalise.ts");
const formParse = await lib("applications", "intakes", "formParse.ts");

const question = (over = {}) =>
  formNormalise.normaliseFormQuestion({ id: "cv", text: "Your CV", help: "", type: "link", options: [], required: false, scored: false, ...over });

describe("1. every link answer starts https://", () => {
  test("an http address is refused in the sentence that says https, on save and on send", () => {
    const q = question();
    assert.equal(answers.cleanAnswer(q, "http://example.org/x").ok, false);
    assert.equal(answers.cleanAnswer(q, "http://example.org/x").error, answers.NOT_A_LINK);
    assert.match(answers.NOT_A_LINK, /starts with https:\/\//);
    assert.equal(answers.questionProblem(q, "http://example.org/x"), answers.NOT_A_LINK);
    assert.deepEqual(answers.cleanAnswer(q, "https://example.org/x"), { ok: true, value: "https://example.org/x" });
    assert.equal(answers.questionProblem(q, "https://a.example.org https://b.example.org"), null);
    assert.equal(answers.questionProblem(q, "https://a.example.org http://b.example.org"), answers.NOT_A_LINK);
  });

  test("a stored http address is drawn as plain text with no button; the shared default is unchanged", () => {
    const plain = renderToStaticMarkup(createElement(AnswerLink, { text: "http://example.org/x", httpsOnly: true }));
    assert.ok(plain.includes("http://example.org/x"));
    assert.equal(plain.includes("<a "), false, plain);
    const shared = renderToStaticMarkup(createElement(AnswerLink, { text: "http://example.org/x" }));
    assert.ok(shared.includes("<a "), "the shared default still gives http a button");
    assert.deepEqual(answerLinkTarget("http://example.org/x")?.host, "example.org");
    assert.equal(answerLinkTarget("http://example.org/x", { httpsOnly: true }), null);
    assert.equal(answerLinks("https://a.example.org http://b.example.org", { httpsOnly: true }).kind, "text");
    assert.equal(answerLinks("https://a.example.org http://b.example.org").kind, "links");
  });
});

describe("2. Google Drive or Docs links only", () => {
  const q = question({ googleOnly: true });

  test("the setting is stored only when on, and read as off when absent or unreadable", () => {
    assert.equal(q.googleOnly, true);
    for (const bad of [undefined, false, "true", 1, null, {}]) {
      assert.equal("googleOnly" in question({ googleOnly: bad }), false, String(bad));
    }
    // It belongs to a link question only.
    assert.equal("googleOnly" in question({ googleOnly: true, type: "short" }), false);
    assert.deepEqual(formNormalise.questionToStore(q).googleOnly, true);
    assert.equal("googleOnly" in formNormalise.questionToStore(question()), false);
  });

  test("the parser keeps it on a link question and refuses it on any other", () => {
    const body = { text: "Your CV", type: "link", required: false, googleOnly: true };
    const parsed = formParse.parseFormQuestion(body, 1);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.value.googleOnly, true);
    assert.equal("googleOnly" in formParse.parseFormQuestion({ ...body, googleOnly: false }, 1).value, false);
    assert.equal(formParse.parseFormQuestion({ ...body, type: "short" }, 1).ok, false);
  });

  test("only drive.google.com and docs.google.com over https are accepted", () => {
    for (const ok of ["https://drive.google.com/file/d/1/view", "https://docs.google.com/document/d/1/edit", "https://DOCS.google.com/x"]) {
      assert.equal(answers.questionProblem(q, ok), null, ok);
      assert.equal(answers.cleanAnswer(q, ok).ok, true, ok);
    }
    for (const bad of [
      "https://example.org/cv",
      "http://drive.google.com/x",
      "https://sites.google.com/x",
      "https://mail.drive.google.com/x",
      "https://drive.google.com.evil.example/x",
      "https://evildrive.google.com/x",
      "https://google.com/x",
      "https://drive.google.com@evil.example/x",
      "https://evil.example\u0040drive.google.com/x",
      "https://user:pw\u0040drive.google.com/x",
      "https://drive.google.com:8443/x",
      "https://drive.google.com:443/x",
      "https://docs.google.com:443",
      "https://drive.google.com https://example.org",
      "drive.google.com/x",
      "n/a",
    ]) {
      assert.equal(answers.questionProblem(q, bad), answers.NOT_A_GOOGLE_LINK, bad);
      const cleaned = answers.cleanAnswer(q, bad);
      assert.equal(cleaned.ok, false, bad);
      assert.equal(cleaned.error, answers.NOT_A_GOOGLE_LINK, bad);
    }
    assert.equal(answers.NOT_A_GOOGLE_LINK, "Give a Google Drive or Google Docs link, starting https://drive.google.com or https://docs.google.com.");
  });

  test("a question without the setting accepts any https address", () => {
    assert.equal(answers.questionProblem(question(), "https://example.org/cv"), null);
  });
});

describe("3. the reader's Open button", () => {
  test("opens in a new tab, with no way back and no referrer, and names its site", () => {
    const html = renderToStaticMarkup(createElement(AnswerLink, { text: "https://drive.google.com/file/d/1/view", httpsOnly: true }));
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener noreferrer nofollow"/);
    assert.match(html, /Open drive\.google\.com/);
  });

  test("every per-course screen that draws a link answer draws it https-only", () => {
    for (const file of ["src/features/applications/intakeReview/OneApplication.tsx", "src/features/applications/applyIntake/ReadOnlyAnswers.tsx"]) {
      const source = readFileSync(join(ROOT, file), "utf8");
      const uses = source.match(/<AnswerLink [^>]*>/g) ?? [];
      assert.ok(uses.length > 0, file);
      for (const use of uses) assert.match(use, /httpsOnly/, `${file}: ${use}`);
    }
  });
});

describe("4. the starter questions", () => {
  test("the CV question accepts Google Drive and Docs links only, with its help text", () => {
    const data = JSON.parse(readFileSync(join(ROOT, "scripts/data/intake-starter-questions.json"), "utf8"));
    const cv = data.shared.flatMap((section) => section.questions).find((each) => /CV/.test(each.text));
    assert.equal(cv.type, "link");
    assert.equal(cv.googleOnly, true);
    assert.equal(cv.help, "Upload your CV to Google Drive and share a link set to 'Anyone with the link can view'.");
    const others = data.shared.concat(data.course).flatMap((section) => section.questions).filter((each) => each !== cv);
    assert.ok(others.every((each) => each.googleOnly !== true));
    assert.ok(TERM);
  });
});
