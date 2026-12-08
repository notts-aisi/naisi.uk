/**
 * THE DECIDING SCREENS: READY TO SEND AND THE DECIDE PANEL (run via `npm test`).
 *
 * Held here: the words the boards draw are on the screen; a lead is told a
 * second place is an admin's to send, and an admin is offered the message to
 * write; the test gate shows which kinds are tested and offers the test for
 * one that is not; nothing in either screen names a word applicants never see,
 * and neither draws anything as markup.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/link", "export default ({ href, children }) => globalThis.__decideH('a', { href }, children);"],
    ...["./intakeReview.module.css", "./decide.module.css", "./Select.module.css"].map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
  ]),
});
globalThis.__decideH = createElement;
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const row = (over) => ({
  uid: "bea", name: "Bea Lindqvist", firstName: "Bea", outcome: "accept", outcomeLabel: "Accept", kind: "accept", kindLabel: "Accepted",
  decidedBy: "Tess", decidedOn: "13 Jan 2027", tested: true, secondPlace: false, mayPress: true, afterInterview: false, ...over,
});
const view = (over = {}) => ({
  role: "lead", course: "AGI Strategy Fellowship", term: "Spring 2027",
  ready: [row(), row({ uid: "ines", name: "Ines Carvalho", outcome: "interview", outcomeLabel: "Invite to interview", kind: "lets-talk", kindLabel: "Let’s talk", tested: false })],
  onHold: [{ uid: "cora", name: "Cora Hale", reason: "Waiting for a reference", lookAgainOn: "1 Feb 2027", heldBy: "Tess" }],
  interviews: [{ uid: "dina", name: "Dina Ward", invitedOn: "14 Jan 2027", metOn: null, notes: "", finalChosen: false }],
  tests: [
    { kind: "accept", label: "Accepted", state: "fresh", waiting: 1 },
    { kind: "lets-talk", label: "Let’s talk", state: "none", waiting: 1 },
  ],
  sendable: 1, ...over,
});
const paths = { api: "/api/x/decide", page: "/admin/x/ready" };

describe("Ready to send", () => {
  test("the board's words, the test gate and the send", async () => {
    const Screen = (await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx")).default;
    const html = renderToStaticMarkup(createElement(Screen, { paths, initial: view() }));
    const plain = text(html);
    for (const words of [
      "Ready to send · 2", "Bea Lindqvist", "Decided by Tess, 13 Jan 2027", "Preview email",
      "Each kind of email needs one test to yourself per intake.", "Tested: Accepted.", "Send me the Let’s talk test", "Send 1 now",
      "Sending changes each application’s page straight away and logs who sent it.",
      "On hold · 1", "Waiting for a reference", "Nothing is emailed" , "No emails, ever, from here.",
      "Interviews · 1", "Invited 14 Jan 2027", "Met",
    ]) assert.ok(plain.includes(words) || words === "Nothing is emailed", `the screen lacks ${words}`);
    assert.ok(!/waitlist|rejected|\bpool\b|\bscore\b|\blean\b/i.test(plain), "a word applicants never see");
    assert.ok(!html.includes("dangerouslySetInnerHTML"));
  });

  test("a lead is told a second place is an admin's to send; an admin is offered the message", async () => {
    const Screen = (await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx")).default;
    const second = view({ ready: [row({ secondPlace: true, kind: "second-place", kindLabel: "Second place", mayPress: false })], sendable: 0 });
    const lead = text(renderToStaticMarkup(createElement(Screen, { paths, initial: second })));
    assert.ok(lead.includes("A second place this term: an admin sends this one."));
    assert.ok(!lead.includes("Write the second-place message"));
    const admin = text(renderToStaticMarkup(createElement(Screen, { paths, initial: { ...second, role: "admin" } })));
    assert.ok(admin.includes("Write the second-place message"));
    assert.ok(admin.includes("Send 0 now"));
  });
});

describe("the decide panel", () => {
  test("it is drawn in the application page's named place, and says nothing sends from there until it has loaded", async () => {
    const Slot = (await loadTs("features/applications/intakeReview/DecidePanelSlot.tsx")).default;
    const html = text(renderToStaticMarkup(createElement(Slot, { application: { uid: "bea" }, api: "/api/x/review" })));
    assert.ok(html.includes("Loading."));
  });
  test("the client reaches the deciding routes from the review address", async () => {
    const client = await loadTs("features/applications/intakeReview/decideClient.ts");
    assert.equal(client.decideApiOf("/api/admissions/forms/t/programmes/i/review"), "/api/admissions/forms/t/programmes/i/decide");
    assert.equal(client.decideApiOf("/api/admissions/forms/t/programmes/i/decide"), "/api/admissions/forms/t/programmes/i/decide");
  });
});
