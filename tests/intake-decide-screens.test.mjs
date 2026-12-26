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
    ["next/link", "export default (props) => globalThis.__decideH('a', { href: props.href, 'aria-label': props['aria-label'] }, props.children);"],
    ...["./intakeReview.module.css", "./decide.module.css", "./Select.module.css", "./Button.module.css", "./Modal.module.css"].map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
  ]),
});
globalThis.__decideH = createElement;
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const row = (over) => ({
  uid: "bea", name: "Bea Lindqvist", firstName: "Bea", outcome: "accept", outcomeLabel: "Accept", kind: "accept", kindLabel: "Accepted",
  decidedBy: "Tess", decidedOn: "13 Jan 2027", tested: true, secondPlace: false, mayPress: true, afterInterview: false,
  pill: "Accepted", byLine: "Decided by Tess, 13 Jan 2027", needsTestOn: null, ...over,
});
const view = (over = {}) => ({
  role: "lead", course: "AGI Strategy Fellowship", term: "Spring 2027",
  ready: [row(), row({ uid: "ines", name: "Ines Carvalho", outcome: "interview", outcomeLabel: "Invite to interview", kind: "lets-talk", kindLabel: "Let’s talk", tested: false, pill: "Let’s talk", byLine: "Own message written" })],
  onHold: [{ uid: "cora", name: "Cora Hale", reason: "Waiting for a reference", lookAgainOn: "1 Feb 2027", when: "Look again 1 Feb 2027", score: "3.6", heldBy: "Tess" }, { uid: "dina", name: "Dina Ward", reason: "Unsure", lookAgainOn: null, when: "No date set", score: "No reviews", heldBy: "Tess" }],
  emailNotSent: [],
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
      "Ready to send · 2", "Bea Lindqvist", "Accepted", "Let’s talk", "Own message written", "Decided by Tess, 13 Jan 2027", "Preview email",
      "Each kind of email needs one test to yourself per intake.", "Tested: Accepted.", "Send me the Let’s talk test", "Send 1 now",
      "Sending changes each application’s page straight away and logs who sent it. An admin can still reverse a sent decision; that asks for a reason and is logged.",
      "On hold · 2", "Waiting for a reference", "3.6", "Look again 1 Feb 2027", "No date set", "Leaning one way, waiting to see who else applies. No emails, ever, from here.",
      "Interviews · 1", "Invited 14 Jan 2027", "Met",
    ]) assert.ok(plain.includes(words), `the screen lacks ${words}`);
    assert.ok(!/waitlist|rejected|\bpool\b|\bscore\b|\blean\b/i.test(plain), "a word applicants never see");
    assert.ok(!html.includes("dangerouslySetInnerHTML"));
    // Each row has a box with a name, and the count on the button is the ticked rows that can go.
    assert.ok(html.includes("Send Bea Lindqvist now") && html.includes("Open Bea Lindqvist’s application"));
  });

  test("nothing says a send starts a run; an email that did not go is listed to be sent again; a course that must be tested elsewhere says so", async () => {
    const Screen = (await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx")).default;
    const html = text(
      renderToStaticMarkup(
        createElement(Screen, {
          paths,
          initial: view({
            role: "admin",
            ready: [row(), row({ uid: "cora", name: "Cora Hale", kind: "invitation", kindLabel: "Invitation", tested: false, needsTestOn: "Alignment Research", pill: "Another course: Alignment Research" })],
            emailNotSent: [{ uid: "dina", name: "Dina Ward", kindLabel: "Accepted" }],
          }),
        }),
      ),
    );
    assert.ok(!/starts .*run|run for Spring/.test(html), "a sentence about a send starting the course's run");
    assert.ok(html.includes("Sent, and the email did not go · 1") && html.includes("Send the email again"));
    assert.ok(html.includes("The Invitation email has to be tested on Alignment Research’s own Ready to send tab first."));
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

describe("a send past the places, on the screen", () => {
  const receipt = (over) => ({ sent: 2, emailed: 2, notEmailed: 0, skipped: 0, untested: 0, firstRefusal: null, ...over });

  test("a press stopped part-way says what went and what did not, and asks again for the rows of that press still waiting", async () => {
    const { receiptWords, askAfterBatch } = await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx");
    const stopped = receipt({ pastPlaces: 1, overPlaces: { offers: 4, places: 3 } });
    assert.equal(receiptWords(stopped), "2 sent, 2 emailed. 1 left where they were, because sending them would go past the places.");
    const ready = [row({ uid: "cora", name: "Cora Hale" }), row({ uid: "dina", name: "Dina Ward", outcome: "decline", kind: null }), row({ uid: "eli" })];
    assert.deepEqual(askAfterBatch(stopped, ["bea", "cora", "dina"], ready), { kind: "all", uids: ["cora", "dina"], emailing: 1, over: { offers: 4, places: 3 } });
    // Nothing of that press still waiting, or nothing stopped for the places: no question.
    assert.equal(askAfterBatch(stopped, ["bea"], ready), null);
    assert.equal(askAfterBatch(receipt({}), ["cora"], ready), null);
    // Room came back by the end of the press: no question, and the words say to press Send again.
    const roomAgain = receipt({ pastPlaces: 1 });
    assert.equal(askAfterBatch(roomAgain, ["cora"], ready), null);
    assert.match(receiptWords(roomAgain), /There is room for them now: press Send again\.$/);
  });

  test("the client carries the two numbers of the server's question on the error it throws", async () => {
    const client = await loadTs("features/applications/intakeReview/decideClient.ts");
    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ error: "That’s 4 offers for 3 places. Send anyway?", overPlaces: { offers: 4, places: 3 } }), { status: 409 });
      await assert.rejects(client.sendAll("/api/x/decide", ["bea"]), (err) => {
        assert.ok(err instanceof client.DecideError);
        assert.deepEqual([err.message, err.overPlaces], ["That’s 4 offers for 3 places. Send anyway?", { offers: 4, places: 3 }]);
        return true;
      });
      globalThis.fetch = async () => new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
      await assert.rejects(client.sendOne("/api/x/decide", "bea"), (err) => err.overPlaces === null);
      let body = null;
      globalThis.fetch = async (_, init) => {
        body = JSON.parse(init.body);
        return new Response(JSON.stringify({ ok: true, emailed: true, why: null }), { status: 200 });
      };
      await client.sendOne("/api/x/decide", "bea", "", true);
      assert.deepEqual(body, { uid: "bea", message: "", confirmOverPlaces: true });
      await client.sendOne("/api/x/decide", "bea");
      assert.deepEqual(body, { uid: "bea", message: "" }, "the yes is sent only after the question");
    } finally {
      globalThis.fetch = realFetch;
    }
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
