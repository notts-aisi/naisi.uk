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
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/link", "export default (props) => globalThis.__decideH('a', { href: props.href, 'aria-label': props['aria-label'] }, props.children);"],
    // The decide panel's "Invite to interview" dialog draws the kit's radio rows and time field too.
    ...["./intakeReview.module.css", "./decide.module.css", "./Select.module.css", "./Button.module.css", "./Modal.module.css", "./OptionRow.module.css", "./TimeField.module.css"].map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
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
    // CHANGED ON PURPOSE: with nothing that can go, the press said "Send 0 now" as the page's main action. It now
    // says there is nothing to send, and cannot be pressed (the next test).
    assert.ok(admin.includes("Nothing to send"));
    assert.ok(!admin.includes("Send 0"));
  });

  test("with nothing to send, the press cannot be pressed, does not read as the main action, and says no 0", async () => {
    const mod = await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx");
    // Two states with nothing ticked, told apart: no row that can go ("Nothing to send"), and rows that can go, every
    // one unticked by the person ("Nobody is ticked").
    assert.equal(mod.sendNowWords(0, 0), "Nothing to send");
    assert.equal(mod.sendNowWords(0, 1), "Nobody is ticked");
    assert.equal(mod.sendNowWords(0, 4), "Nobody is ticked");
    assert.equal(mod.sendNowWords(1, 1), "Send 1 now");
    assert.equal(mod.sendNowWords(3, 4), "Send 3 now");
    /** The press that sends the ticked rows, as drawn: its markup. */
    const pressOf = (initial) => {
      const html = renderToStaticMarkup(createElement(mod.default, { paths, initial }));
      return [...html.matchAll(/<button[^>]*>(?:(?!<\/button>).)*<\/button>/g)].map((match) => match[0]).find((button) => /Nothing to send|Send \d+ now/.test(button));
    };
    // An empty Ready to send: the kit's button in its quiet look, disabled (drawn on the server, it stays so once the
    // page is live: nothing is ticked), with no number on it.
    const empty = pressOf(view({ ready: [], sendable: 0, tests: [] }));
    assert.match(empty, /class="btn secondary md"/);
    assert.match(empty, /disabled=""/);
    assert.match(text(empty), /^Nothing to send$/);
    // Every button is disabled until the page is live; this one stays so while nothing ticked can go.
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "features", "applications", "intakeReview", "ReadyToSendScreen.tsx"), "utf8");
    assert.match(source, /<HydratedUiButton\s+type="button"\s+variant=\{ticked\.length === 0 \? "secondary" : "primary"\}\s+disabled=\{busy \|\| ticked\.length === 0\}/);
    // Its words are told how many rows could go, whether ticked or not: the rows a box can tick.
    assert.match(source, /\{sendNowWords\(ticked\.length, view\.ready\.filter\(canSend\)\.length\)\}/);
    assert.match(source, /const ticked = view\.ready\.filter\(\(row\) => canSend\(row\) && !off\.includes\(row\.uid\)\);/);
    // Rows nobody can send (a kind not yet tested): the same.
    const untested = pressOf(view({ ready: [row({ tested: false })], sendable: 0 }));
    assert.match(untested, /class="btn secondary md"/);
    assert.match(text(untested), /^Nothing to send$/);
    // One that can go: the page's main action, filled, with its count.
    const one = pressOf(view());
    assert.match(one, /class="btn primary md"/);
    assert.match(text(one), /^Send 1 now$/);
  });
});

describe("a send past the places, on the screen", () => {
  const receipt = (over) => ({ sent: 2, emailed: 2, notEmailed: 0, skipped: 0, untested: 0, firstRefusal: null, ...over });

  test("a press stopped part-way says what went and what did not, and asks again about exactly the rows stopped for the places", async () => {
    const { receiptWords, askAfterBatch } = await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx");
    // Bea went. Cora and Eli were stopped for the places (3 held, so 5 for 3). Dina's row of the same press was left for
    // another reason (out of time), so it is still waiting too, and is NOT part of the question.
    const stopped = receipt({ sent: 1, emailed: 1, left: 1, pastPlaces: 2, pastPlacesUids: ["cora", "eli"], overPlaces: { offers: 5, places: 3 } });
    assert.equal(receiptWords(stopped), "Sent 1. 1 are left: press Send again. 2 left where they were, because sending them would go past the places.");
    const ready = [row({ uid: "cora", name: "Cora Hale" }), row({ uid: "dina", name: "Dina Ward" }), row({ uid: "eli", name: "Eli Moss" })];
    const asked = askAfterBatch(stopped, ready);
    // The question's offers, the count on its button and the rows its yes sends are one set: Cora and Eli.
    assert.deepEqual(asked, { kind: "all", uids: ["cora", "eli"], emailing: 2, over: { offers: 5, places: 3 } });
    assert.equal(asked.over.offers - 3, asked.uids.length, "the offers past the places held are the rows the yes sends");
    // Somebody else sent Eli's meanwhile: the question is about Cora alone, and its number drops by one.
    assert.deepEqual(askAfterBatch(stopped, ready.filter((each) => each.uid !== "eli")), { kind: "all", uids: ["cora"], emailing: 1, over: { offers: 4, places: 3 } });
    // Only Cora is left and she now fits: no question.
    assert.equal(askAfterBatch(receipt({ pastPlaces: 2, pastPlacesUids: ["cora", "eli"], overPlaces: { offers: 4, places: 3 } }), ready.filter((each) => each.uid === "cora")), null);
    // Nothing stopped for the places, or none of it still waiting: no question.
    assert.equal(askAfterBatch(receipt({}), ready), null);
    assert.equal(askAfterBatch(stopped, ready.filter((each) => each.uid === "dina")), null);
    // Room came back by the end of the press: no question, and the words say to press Send again.
    const roomAgain = receipt({ pastPlaces: 1, pastPlacesUids: ["cora"] });
    assert.equal(askAfterBatch(roomAgain, ready), null);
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
