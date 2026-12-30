/**
 * THE DECIDING SCREENS: READY TO SEND AND THE DECIDE PANEL (run via `npm test`).
 *
 * Held here: the words the boards draw are on the screen; a lead is told a
 * second place is an admin's to send, and an admin is offered the message to
 * write; the test gate shows which kinds are tested and offers the test for
 * one that is not; nothing in either screen names a word applicants never see,
 * and neither draws anything as markup. The interview's dialog says its words,
 * opens a change with what the interview says now, and posts the count of
 * sends it was opened with; closing it reads the panel again.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

/** The stylesheets the marker's pill and notice and an admin's Flags card beside the decision bring with them. */
const ADMIN_FIRST_STYLES = ["./Chip.module.css", "./Notice.module.css", "./AdminsOnly.module.css", "./ConfirmDialog.module.css", "./Dropdown.module.css", "./EmptyState.module.css", "./FlagForm.module.css", "./FlagsCard.module.css", "./Input.module.css", "./MayReadLine.module.css", "./ResponsiveSelect.module.css", "./MemberText.module.css"];

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/link", "export default (props) => globalThis.__decideH('a', { href: props.href, 'aria-label': props['aria-label'] }, props.children);"],
    // The decide panel's "Invite to interview" dialog draws the kit's radio rows and time field too.
    ...["./intakeReview.module.css", "./decide.module.css", "./Select.module.css", "./Button.module.css", "./Modal.module.css", "./OptionRow.module.css", "./TimeField.module.css", ...ADMIN_FIRST_STYLES].map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
  ]),
});
globalThis.__decideH = createElement;
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const row = (over) => ({
  uid: "bea", name: "Bea Lindqvist", firstName: "Bea", outcome: "accept", outcomeLabel: "Accept", kind: "accept", kindLabel: "Accepted",
  decidedBy: "Tess", decidedOn: "13 Jan 2027", tested: true, secondPlace: false, mayPress: true, afterInterview: false,
  pill: "Accepted", byLine: "Decided by Tess, 13 Jan 2027", needsTestOn: null, notTheirs: null, blocked: null, ...over,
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
  sendable: 1, replyBy: { key: null, label: null }, placesBlocked: null, ...over,
});
const paths = { api: "/api/x/decide", page: "/admin/x/ready" };

describe("Ready to send", () => {
  test("the board's words, the test gate and the send", async () => {
    const Screen = (await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx")).default;
    const html = renderToStaticMarkup(createElement(Screen, { paths, initial: view() }));
    const plain = text(html);
    for (const words of [
      "Ready to send · 2", "Bea Lindqvist", "Accepted", "Let’s talk", "Own message written", "Decided by Tess, 13 Jan 2027", "Preview email",
      "Each kind of email needs one test to yourself per intake.", "Tested: Accepted.", "Send me the Let’s talk test",
      "Sending changes each application’s page straight away and logs who sent it. An admin can still reverse a sent decision; that asks for a reason and is logged.",
      "On hold · 2", "Waiting for a reference", "3.6", "Look again 1 Feb 2027", "No date set", "Leaning one way, waiting to see who else applies. No emails, ever, from here.",
      "Interviews · 1", "Invited 14 Jan 2027", "Met",
    ]) assert.ok(plain.includes(words), `the screen lacks ${words}`);
    assert.ok(!/waitlist|rejected|\bpool\b|\bscore\b|\blean\b/i.test(plain), "a word applicants never see");
    assert.ok(!html.includes("dangerouslySetInnerHTML"));
    assert.ok(html.includes("Open Bea Lindqvist’s application"));
    // CHANGED ON PURPOSE: this read "Send 1 now" and each row's box off the lead's page as it is first drawn. A lead's
    // page now draws no box, no Send, no "Send n now" and no Met until the server has said which rows an admin decides
    // alone (`tests/intake-admin-first.test.mjs` draws it answered), and says it is loading in their place. An
    // admin's page asks nothing first: there each row has a box with a name, and the count on the button is the
    // ticked rows that can go.
    assert.ok(!plain.includes("Send 1 now") && !html.includes("Send Bea Lindqvist now") && plain.includes("Loading."));
    const admin = renderToStaticMarkup(createElement(Screen, { paths, initial: view({ role: "admin" }) }));
    assert.ok(text(admin).includes("Send 1 now") && admin.includes("Send Bea Lindqvist now"));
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
    /**
     * The press that sends the ticked rows, as drawn: its markup. CHANGED ON PURPOSE: drawn on an admin's page, which
     * asks nothing first; a lead's draws no press until the server has said which rows an admin decides alone.
     */
    const pressOf = (initial) => {
      const html = renderToStaticMarkup(createElement(mod.default, { paths, initial: { ...initial, role: "admin" } }));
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
    // CHANGED ON PURPOSE: a row an admin decides alone is shown to a lead with the marker and has no tick, so the rows
    // a box can tick are `sendable`: a row answered for as not waiting for an admin (none while the ask failed), and
    // `canSend`. A row not yet answered for counts for nothing.
    assert.match(source, /if \(failed !== null \|\| known === undefined\) return "waiting";/);
    assert.match(source, /const sendable = \(row: ReadyRow\) => rowAnswer\(row\.uid\) === "clear" && canSend\(row\);/);
    assert.match(source, /\{sendNowWords\(ticked\.length, view\.ready\.filter\(sendable\)\.length\)\}/);
    assert.match(source, /const ticked = view\.ready\.filter\(\(row\) => sendable\(row\) && !off\.includes\(row\.uid\)\);/);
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

  test("rows a group's places stopped: the receipt never says there is room, and the question asked again keeps the group's line", async () => {
    const { receiptWords, askAfterBatch } = await loadTs("features/applications/intakeReview/ReadyToSendScreen.tsx");
    const { overPlacesQuestion } = await loadTs("lib/applications/intakes/decide/model.ts");
    // The intake has room; Group A has none: the server's question names the group alone.
    const groupA = { id: "g-a", offers: 3, places: 2, name: "Group A" };
    const stopped = receipt({ sent: 1, emailed: 1, pastPlaces: 1, pastPlacesUids: ["cora"], overPlaces: { offers: 0, places: 0, groups: [groupA] } });
    assert.equal(receiptWords(stopped), "1 sent, 1 emailed. 1 left where they were, because sending them would go past the places.");
    const ready = [row({ uid: "cora", name: "Cora Hale", groupId: "g-a" }), row({ uid: "dina", name: "Dina Ward" })];
    const asked = askAfterBatch(stopped, ready);
    assert.deepEqual(asked, { kind: "all", uids: ["cora"], emailing: 1, over: { offers: 0, places: 0, groups: [groupA] } });
    assert.equal(overPlacesQuestion(asked.over), "That’s 3 offers for 2 places in Group A. Send anyway?");
    // Cora is no longer waiting: nothing to ask.
    assert.equal(askAfterBatch(stopped, ready.filter((each) => each.uid !== "cora")), null);
    // Both: the intake's line first, then each group's.
    assert.equal(
      overPlacesQuestion({ offers: 13, places: 12, groups: [groupA, { id: "g-b", offers: 2, places: 1, name: "Group B" }] }),
      "That’s 13 offers for 12 places. That’s 3 offers for 2 places in Group A. That’s 2 offers for 1 place in Group B. Send anyway?",
    );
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

  test("a press refused because an admin decides it carries the marker on the error it throws, and no other refusal does", async () => {
    const client = await loadTs("features/applications/intakeReview/decideClient.ts");
    const realFetch = globalThis.fetch;
    const REFUSAL = "An admin decides this one. To talk about it, ask Rowan Hale or Zach Levin.";
    try {
      globalThis.fetch = async () => new Response(JSON.stringify({ error: REFUSAL, marker: { admins: ["Rowan Hale", "Zach Levin"] } }), { status: 403 });
      for (const press of [() => client.sendOne("/api/x/decide", "bea"), () => client.saveDecision("/api/x/review", "bea", { kind: "clear" })]) {
        await assert.rejects(press(), (err) => {
          assert.ok(err instanceof client.DecideError);
          assert.deepEqual([err.message, err.adminFirst, err.overPlaces], [REFUSAL, { admins: ["Rowan Hale", "Zach Levin"] }, null]);
          return true;
        });
      }
      // Anything else, and a marker that is not a list of names, carries none.
      for (const body of [{ error: "Not found" }, { error: "No.", marker: { admins: "Zach" } }, { error: "No.", marker: null }]) {
        globalThis.fetch = async () => new Response(JSON.stringify(body), { status: 403 });
        await assert.rejects(client.sendOne("/api/x/decide", "bea"), (err) => err.adminFirst === null);
      }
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
  test("once they are marked as met, the panel no longer tells the decider to mark them as met", () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "features", "applications", "intakeReview", "DecidePanel.tsx"), "utf8");
    const flat = source.replace(/\s+/g, " ");
    // The line under an open interview: said while not met, gone once met.
    assert.match(flat, /Invited \{panel\.interview\.invitedOn \?\? ""\}\. \{emailLine\} \{met \? null : " Mark them as met when you have talked, then choose what happens next\."\}/);
    assert.equal(flat.split("Mark them as met when you have talked").length, 2, "said in one place");
  });

  test("closing the interview's dialog reads the panel again, so the dialog opened next carries what is true now", () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "features", "applications", "intakeReview", "DecidePanel.tsx"), "utf8");
    const flat = source.replace(/\s+/g, " ");
    assert.match(flat, /<InterviewDialog open=\{inviting\} onClose=\{\(\) => \{ \/\/ [^\n]*? setInviting\(false\); void refresh\(\); \}\}/);
    // The dialog is drawn afresh on each opening, from the panel as it was last read, with its count of sends.
    assert.match(flat, /\{inviting \? \( <InterviewDialog /);
    assert.match(flat, / seen=\{panel\.sends\} /);
  });
});

describe("the interview's dialog", () => {
  /**
   * The dialog drawn open: the site's modal stood in by a frame that hands its content `dismiss` (which closes it,
   * as the real one's does), and each button kept with its words, whether it can be pressed, and its press.
   */
  const pressed = { buttons: [], dismissed: 0 };
  globalThis.__interviewDialog = pressed;
  const { loadTs: loadDialog } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      [
        "@/components/ui/Modal",
        "export default ({ ariaLabel, onClose, children }) => globalThis.__decideH('section', { 'data-dialog': ariaLabel }, typeof children === 'function' ? children(() => { globalThis.__interviewDialog.dismissed += 1; onClose(); }) : children);",
      ],
      [
        "@/components/ui/Hydrated",
        "export function HydratedButton({ children, ...rest }) { globalThis.__interviewDialog.buttons.push({ words: [].concat(children).join(''), disabled: rest.disabled === true, press: rest.onClick }); return globalThis.__decideH('button', { type: 'button', disabled: rest.disabled }, children); }",
      ],
      ...["./intakeReview.module.css", "./decide.module.css", "./Select.module.css", "./OptionRow.module.css", "./TimeField.module.css"].map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
    ]),
  });
  const LINK = "https://meet.example.org/abc-defg-hij";
  const API = "/api/admissions/forms/t/programmes/i/review";

  /** Draws the dialog with `over`, and says what it shows and what each of its buttons does. */
  async function open(over = {}) {
    const Dialog = (await loadDialog("features/applications/intakeReview/InterviewDialog.tsx")).default;
    pressed.buttons = [];
    pressed.dismissed = 0;
    const told = { closed: 0, sent: [], tested: [] };
    const props = {
      open: true, api: API, uid: "bea", current: null, seen: 0, name: "Bea Lindqvist", firstName: "Bea", tested: true, sharedInbox: null,
      onClose: () => { told.closed += 1; },
      onSent: (words) => told.sent.push(words),
      onTested: (words) => told.tested.push(words),
      ...over,
    };
    const html = renderToStaticMarkup(createElement(Dialog, props));
    const button = (words) => {
      const found = pressed.buttons.find((each) => each.words === words);
      assert.ok(found, `no button says ${words}`);
      return found;
    };
    return { html, plain: text(html).replace(/&#x27;/g, "’").replace(/&quot;/g, '"'), button, told };
  }

  /** The route stood in: every request kept, each answered as `answer` says. */
  async function pressing(press, answer) {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      return { ok: answer.status === 200, status: answer.status, json: async () => answer.body };
    };
    try {
      press();
      // The press is a promise the button does not return: let it run to its end.
      for (let tick = 0; tick < 5; tick += 1) await new Promise((resolve) => setImmediate(resolve));
    } finally {
      globalThis.fetch = real;
    }
    return calls;
  }

  test("a first invitation: its words, the test offered until the email is tested, and its press carries the count it was opened with", async () => {
    const drawn = await open({ tested: false, seen: 2 });
    for (const words of [
      "Invite Bea Lindqvist to interview",
      "In person", "You say where.", "Remote", "You paste a Meet link instead.",
      "Day", "Time", "Place", "A line to Bea",
      "The email gives the day, time and place, and asks them to reply if they can’t make it.",
      "Their Decision pill reads “Interview” until you decide.",
      "Send yourself the Interview test first. Each kind of email needs one test to yourself per intake.",
      "Send me the Interview test", "Cancel", "Invite Bea by email",
    ]) assert.ok(drawn.plain.includes(words), `the dialog lacks ${words}`);
    assert.ok(!drawn.plain.includes("new time") && !drawn.plain.includes("Change"), "nothing of a change");
    assert.equal(drawn.html.match(/data-dialog="([^"]*)"/)[1], "Invite Bea Lindqvist to interview");
    assert.equal(drawn.button("Invite Bea by email").disabled, true, "nothing typed, and the email not tested");
    // Pressed anyway, it carries the count of sends the panel saw, which the server holds it to.
    const calls = await pressing(drawn.button("Invite Bea by email").press, { status: 409, body: { error: "This application changed since you opened it. Close this and open it again." } });
    assert.deepEqual(calls, [
      { url: "/api/admissions/forms/t/programmes/i/decide/interview", method: "POST", body: { uid: "bea", mode: "in-person", day: "", time: "", place: "", link: "", message: "", seen: 2 } },
    ]);
    // Refused: the dialog stays open, says nothing went, and closes only when Cancel is pressed, which tells the panel.
    assert.deepEqual([pressed.dismissed, drawn.told.closed, drawn.told.sent], [0, 0, []]);
    drawn.button("Cancel").press();
    assert.deepEqual([pressed.dismissed, drawn.told.closed], [1, 1]);
  });

  test("refused because an admin decides it: the dialog closes itself and hands the panel the admins to ask", async () => {
    const turned = [];
    const drawn = await open({ current: { mode: "in-person", day: "2099-01-28", time: "10:30", place: "Room B12, the library", link: "", message: "Hello." }, onAdminFirst: (admins) => turned.push(admins) });
    const marker = { admins: ["Rowan Hale", "Zach Levin"] };
    await pressing(drawn.button("Change it and email Bea").press, { status: 403, body: { error: "An admin decides this one. To talk about it, ask Rowan Hale or Zach Levin.", marker } });
    assert.deepEqual([pressed.dismissed, drawn.told.closed, drawn.told.sent, turned], [1, 1, [], [marker.admins]]);
    // Any other refusal leaves it open, saying why, as before.
    const again = await open({ current: { mode: "in-person", day: "2099-01-28", time: "10:30", place: "Room B12, the library", link: "", message: "Hello." }, onAdminFirst: (admins) => turned.push(admins) });
    await pressing(again.button("Change it and email Bea").press, { status: 409, body: { error: "This application changed since you opened it. Close this and open it again." } });
    assert.deepEqual([pressed.dismissed, again.told.closed, turned.length], [0, 0, 1]);
  });

  test("with no name, each title still reads as a sentence", async () => {
    assert.equal((await open({ name: "", firstName: "" })).html.match(/data-dialog="([^"]*)"/)[1], "Invite them to interview");
    const change = await open({ name: "  ", firstName: "", current: { mode: "in-person", day: "2027-01-28", time: "10:30", place: "Room B12, the library", link: "", message: "Hello." } });
    assert.equal(change.html.match(/data-dialog="([^"]*)"/)[1], "Change the interview");
    assert.ok(change.plain.includes("Change it and email them"));
  });

  test("a change: opened with what the interview says now, and its press sends that, with the count it was opened with, and closes it", async () => {
    const current = { mode: "remote", day: "2027-01-28", time: "10:30", place: "", link: LINK, message: "Come and talk to us." };
    const drawn = await open({ current, seen: 1 });
    for (const words of [
      "Change Bea Lindqvist’s interview",
      "The email gives the day, time and link, and asks them to reply if they can’t make it.",
      "Their Decision pill reads “Interview” until you decide.",
      "Their page then shows the new day, time and place only. If they were emailed about it, the email starts by saying it is a new time.",
      "Meet link", "A line to Bea", "Come and talk to us.", "Cancel", "Change it and email Bea",
    ]) assert.ok(drawn.plain.includes(words), `the dialog lacks ${words}`);
    assert.ok(!drawn.plain.includes("Send me the Interview test"), "no test offered once it is tested");
    // The day, the time, the link and the remote choice are filled in from the interview as it is.
    assert.ok(drawn.html.includes('type="date" value="2027-01-28"'));
    assert.ok(drawn.html.includes('value="10:30"'));
    assert.ok(drawn.html.includes(`value="${LINK}"`));
    const rowOf = (words) => drawn.html.split("<label").find((part) => part.includes(`>${words}<`));
    assert.match(rowOf("Remote"), /type="radio"/);
    assert.match(rowOf("Remote"), /checked=""/);
    assert.doesNotMatch(rowOf("In person"), /checked=""/);
    assert.equal(drawn.button("Change it and email Bea").disabled, false);
    const calls = await pressing(drawn.button("Change it and email Bea").press, { status: 200, body: { ok: true, emailed: true, why: null } });
    assert.deepEqual(calls.map((each) => each.body), [{ uid: "bea", mode: "remote", day: "2027-01-28", time: "10:30", place: "", link: LINK, message: "Come and talk to us.", seen: 1 }]);
    // It went: the dialog closes itself (the panel then reads itself again) and the panel is told once.
    assert.deepEqual([pressed.dismissed, drawn.told.closed, drawn.told.sent], [1, 1, ["Interview changed, and emailed."]]);
  });
});
