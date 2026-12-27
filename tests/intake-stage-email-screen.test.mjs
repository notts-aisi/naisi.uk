/**
 * EMAIL BY STAGE: THE VIEW (run via `npm test`).
 *
 * The fourth view of an intake's Review tab, drawn from a real route payload
 * (`tests/intake-stage-email-routes.test.mjs` holds the routes). Held here:
 *
 * 1. The board's words are on the screen: "Email people at a stage", the five
 *    groups with their counts, Subject, Message, the line about the two
 *    fill-ins and the reply-to, "Send me a test", "Send to [n] people" and
 *    "Unlocks after the test.", with Send locked before any test.
 * 2. The sentence beside the on-hold group is there, and says they are not
 *    told.
 * 3. What has been sent is listed with the sender's name and its words, and
 *    an email that missed people has its button.
 * 4. The tab is a decider's: a reviewer's screen has no such view and loads
 *    nothing of it.
 * 5. The screen writes no address and no group a person is told of.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/link", "export default ({ href, className, children }) => globalThis.__stageH('a', { href, className }, children);"],
    // The last five: an admin's flag column on All applications, which the screen imports (its own, and the kit's
    // lock, pill, notice and filter pills).
    ...["./intakeReview.module.css", "./decide.module.css", "./stageEmail.module.css", "./AnswerText.module.css", "./AnswerLink.module.css", "./Select.module.css", "./Button.module.css", "./MemberText.module.css", "./parts.module.css", "./ReviewScreen.module.css", "./AccessRequirementsBlock.module.css", "./kit.module.css", "@/features/applications/kit/kit.module.css", "./CourseFlags.module.css", "./adminList.module.css", "./AdminsOnly.module.css", "./Chip.module.css", "./Notice.module.css"].map((path) => [
      path,
      "export default new Proxy({}, { get: (_, name) => String(name) });",
    ]),
  ]),
});
globalThis.__stageH = createElement;

const StageEmails = (await loadTs("features/applications/intakeReview/StageEmails.tsx")).default;
const Screen = (await loadTs("features/applications/intakeReview/IntakeReviewScreen.tsx")).default;

const PATHS = { api: "/api/admissions/forms/t/programmes/i/review", page: "/admin/admissions/forms/t/programmes/i/review" };
const VIEW = {
  courseName: "Technical AI Safety",
  termLabel: "Spring 2027",
  replyTo: "replies@example.org",
  groups: [
    { id: "started", label: "Started, not sent", count: 23, note: null },
    { id: "in-review", label: "Sent, still in review", count: 31, note: null },
    { id: "on-hold", label: "On hold", count: 5, note: "They don’t know they’re on hold. Write as you would to anybody whose application we’re still reading." },
    { id: "accepted-no-reply", label: "Accepted, no reply yet", count: 4, note: null },
    { id: "everyone", label: "Everyone who sent one", count: 64, note: null },
  ],
  sent: [
    { id: "r1", group: "started", groupLabel: "Started, not sent", subject: "Three days left", body: "Hi {first name}, pick up where you left off.", sentBy: "Tess", sentOn: "14 Jan 2027, 10:30", reached: 20, held: 1, missed: 2 },
    { id: "r2", group: "everyone", groupLabel: "Everyone who sent one", subject: "Thank you", body: "Thanks.", sentBy: "A former member", sentOn: "10 Jan 2027, 09:00", reached: 64, held: 0, missed: 0 },
  ],
};
const draw = (props = {}) => renderToStaticMarkup(createElement(StageEmails, { paths: PATHS, initial: VIEW, ...props }));

describe("1. the board's words", () => {
  test("the five groups with counts, the two fields, the notes and the buttons", () => {
    const html = draw();
    for (const words of [
      "Email people at a stage", "Started, not sent", "Sent, still in review", "On hold", "Accepted, no reply yet", "Everyone who sent one",
      "Subject", "Message", "Send me a test", "Send to 23 people", "Unlocks after the test.",
      "Each person’s first name and their own link are filled in. Reply-to: replies@example.org.",
    ]) assert.ok(html.includes(words), words);
    for (const count of ["23", "31", "5", "4", "64"]) assert.ok(html.includes(`>${count}<`), count);
  });

  test("Send is locked before any test, and says so", () => {
    const html = draw();
    assert.match(html, /<button[^>]*disabled[^>]*>Send to 23 people<\/button>/);
    assert.match(html, /<button[^>]*disabled[^>]*>Send me a test<\/button>/, "and there are no words to test yet");
  });

  test("the cap is said before anything is sent", () => {
    assert.match(draw(), /three emails an hour, and each group can have ten a day/);
    assert.match(draw(), /at most 300 people/);
  });
});

describe("1b. what a decider is told before they write", () => {
  test("the examples are placeholders, never text in the fields, and name no course", () => {
    const html = draw();
    assert.match(html, /placeholder="A note about your application"/);
    assert.match(html, /placeholder="Hi \{first name\},[\s\S]*Your application: \{link to their application\}"/);
    assert.ok(!/<input[^>]*value="[^"]/.test(html.replace(/type="radio"[^>]*/g, "")), "the subject starts empty");
    assert.ok(!html.includes("Technical AI Safety</textarea>"));
  });

  test("the notice paragraph says what it is for, and the reply-to is read from the site's setting", () => {
    assert.ok(draw().includes("Use it for things about their application. It is not for promoting anything else."));
    const none = draw({ initial: { ...VIEW, replyTo: null } });
    assert.ok(none.includes("Each person’s first name and their own link are filled in.<"), "the sentence ends after filled in.");
    assert.ok(!none.includes("Reply-to"));
  });

  test("Send says why it is locked to a screen reader, and the card says when it is busy", () => {
    const html = draw();
    assert.match(html, /<button[^>]*aria-describedby="stage-unlock"[^>]*>Send to 23 people<\/button>/);
    assert.ok(html.includes('id="stage-unlock"'));
    assert.match(html, /aria-busy="false"/);
  });
});

describe("1c. a request that fails", () => {
  const source = readFileSync(join(REPO, "src/features/applications/intakeReview/StageEmails.tsx"), "utf8");

  test("the list is read again after EVERY press, failed or not, and a cut request is never said to have failed", () => {
    assert.match(source, /finally \{[\s\S]*await refresh\(\);/);
    assert.ok(source.includes("This may have partly gone. The list below shows what was sent."));
    assert.ok(source.includes("Sending…"));
    assert.match(source, /window\.addEventListener\("focus"/);
  });

  test("a network error and a server error may have partly gone; a refusal has not", async () => {
    const real = globalThis.fetch;
    const client = await loadTs("features/applications/intakeReview/stageEmailClient.ts");
    try {
      globalThis.fetch = async () => { throw new TypeError("network"); };
      const net = await client.loadStageView("/api/x/review").catch((err) => err);
      assert.equal(client.mayHavePartlyGone(net), true);
      globalThis.fetch = async () => ({ ok: false, status: 504, json: async () => ({}) });
      const cut = await client.loadStageView("/api/x/review").catch((err) => err);
      assert.equal(client.mayHavePartlyGone(cut), true);
      globalThis.fetch = async () => ({ ok: false, status: 409, json: async () => ({ error: "Send yourself a test of these words first." }) });
      const refused = await client.loadStageView("/api/x/review").catch((err) => err);
      assert.equal(client.mayHavePartlyGone(refused), false);
      assert.equal(refused.message, "Send yourself a test of these words first.");
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe("2. the on-hold sentence", () => {
  test("is beside the on-hold group and says they are not told", () => {
    const html = draw();
    assert.ok(html.includes("They don’t know they’re on hold. Write as you would to anybody whose application we’re still reading."));
    assert.ok(html.indexOf("They don’t know") > html.indexOf(">On hold<"));
  });
});

describe("3. what has been sent", () => {
  test("each email with who sent it, its words and how many it reached, and the button for the ones it missed", () => {
    const html = draw();
    assert.match(html, /Sent from this tab/);
    assert.match(html, /Sent by Tess, 14 Jan 2027, 10:30\. Reached 20 people, 1 could not be emailed \(their address is not accepting email, or this copy of the site only emails its own testers\), 2 missed\./);
    assert.match(html, /Sent by A former member, 10 Jan 2027, 09:00\. Reached 64 people\./);
    assert.match(html, /Send to the 2 it missed/);
    assert.equal((html.match(/it missed/g) ?? []).length, 1, "only the email that missed anybody has the button");
    assert.ok(html.includes("Hi {first name}, pick up where you left off."), "the words, as written");
  });

  test("an empty list says so", () => {
    assert.match(draw({ initial: { ...VIEW, sent: [] } }), /Nothing has been sent from here yet\./);
  });
});

describe("4. the tab is a decider's", () => {
  const props = { paths: PATHS, initialQueue: null, initialAll: null, initialSetup: null };
  // CHANGED ON PURPOSE (December 2026): the views are the Applications tab's row of links now, drawn by its pages, and
  // Email by stage is an address (`review?view=emails`) a decider is handed and a reviewer never is.
  test("Email by stage is a decider's view, after To review, All applications, Ready to send and Offers; a reviewer has none", async () => {
    const { applicationsViewLinks, reviewViewFor } = await loadTs("features/applications/intakeReview/viewsRow.ts");
    assert.deepEqual(applicationsViewLinks("/x", { toReview: null, ready: null }).map((link) => link.label), ["To review", "All applications", "Ready to send", "Offers", "Email by stage", "Questions"]);
    for (const role of ["admin", "lead"]) {
      assert.equal(reviewViewFor(true, "emails"), "emails");
      const html = renderToStaticMarkup(createElement(Screen, { ...props, role, view: "emails" }));
      assert.ok(html.includes("Email people at a stage"), role);
    }
    assert.equal(reviewViewFor(false, "emails"), "mine");
    for (const view of ["emails", "mine"]) {
      const reviewer = renderToStaticMarkup(createElement(Screen, { ...props, role: "reviewer", view }));
      assert.ok(!reviewer.includes("Email by stage"), view);
      assert.ok(!reviewer.includes("Email people at a stage"), view);
    }
  });

  test("the screen is chosen by the server for its caller: the component asks nothing of who the caller is", () => {
    const source = readFileSync(join(REPO, "src/features/applications/intakeReview/StageEmails.tsx"), "utf8");
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/IntakeRole|\.role\b/.test(code), "no role is read in the screen");
  });
});

describe("5. what the screen says of a stage", () => {
  test("no address in the markup, and nothing is promised the applicant", () => {
    const html = draw();
    assert.ok(!html.replace("replies@example.org", "").includes("@"), "no address but the site's own reply-to");
    const source = readFileSync(join(REPO, "src/features/applications/intakeReview/StageEmails.tsx"), "utf8");
    for (const banned of ["waitlist", "rejected", "pool", "score", "lean"]) assert.ok(!new RegExp(`\\b${banned}\\b`, "i").test(source.replace(/\/\*[\s\S]*?\*\//g, "")), banned);
  });
});
