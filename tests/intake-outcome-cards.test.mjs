/**
 * AFTER A DECISION: WHAT A PERSON SEES (run via `npm test`).
 *
 * The application's own page, the list and the dashboard are drawn for real,
 * against a small in-memory Firestore, for a member AND a pending account,
 * with the records a send will leave planted as the deciding package stores
 * them. Held:
 *
 * 1. WHILE WE READ (no `result`): exactly the one sentence it always was, no
 *    card; and a `result` nobody can read draws the same, never a card.
 * 2. EACH OF THE SEVEN OUTCOMES draws its own card and nothing of any other;
 *    a decider's message is plain text, a booking link is drawn by the link
 *    rule only (a look-alike or local address draws no button). The waiting
 *    list says what its email says and nothing about places or chances; an
 *    interview with a day and a time shows them in London time, with the
 *    place or the link.
 * 3. A SUGGESTION'S BUTTON follows the other intake's state, read live.
 * 4. AN INVITATION at an intake joined by invitation is the card alone, on its
 *    own page and on the dashboard; one answered says what was chosen.
 * 5. AFTER A REPLY the card says what was chosen and when, and the buttons go
 *    (except the one that can still be changed).
 * 6. THE LIST AND THE DASHBOARD say "News on your application" and never the
 *    outcome; a member with only an Autumn application sees what they saw.
 * 7. ANOTHER PERSON'S APPLICATION answers exactly as one that does not exist.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const STYLES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const CSS = [
  "../../applications.module.css",
  "./outcome.module.css",
  "./readOnly.module.css",
  "./AnswerText.module.css",
  "./AnswerLink.module.css",
  "./YourApplications.module.css",
  "./Card.module.css",
  "./Modal.module.css",
  "./Input.module.css",
  "./form.module.css",
  "./accessRequirements.module.css",
  "@/features/applications/apply/form.module.css",
  // A place's page draws the course's crest, or the NAISI emblem in its place.
  "./BrandMark.module.css",
];
const HANDLE = `globalThis["__intakeOutcomeCards"]`;
const made = makeWorld("__intakeOutcomeCards", [
  [
    "next/link",
    `export default function Link({ href, children, className }) { return ${HANDLE}.createElement('a', { href, className }, children); }`,
  ],
  [
    "next/navigation",
    "export function redirect(to) { throw new Error('redirect to ' + to); }\nexport function notFound() { throw new Error('not found'); }\nexport function useRouter() { return { refresh() {} }; }",
  ],
  ["@/components/ui/Card", `export default function Card({ children }) { return ${HANDLE}.createElement('div', { 'data-card': '' }, children); }`],
  ["@/components/ui/Badge", `export default function Badge({ children }) { return ${HANDLE}.createElement('span', null, children); }`],
  ...CSS.map((name) => [name, STYLES]),
  [
    "@/lib/firebase/impersonation",
    `export async function assertNotImpersonating() { return null; }\nexport async function getImpersonator() { return ${HANDLE}.viewAs ? { actorUid: 'zach', actorName: 'Zach' } : null; }\nexport function markerIsLive(marker, uid) { return marker !== null && marker.actorUid !== uid; }`,
  ],
]);
const { world, reset, loadTs } = made;
world.createElement = createElement;

const { default: Page } = await loadTs("app/(public)/applications/[roundId]/[intakeId]/page.tsx");
const mine = await loadTs("lib/applications/intakes/apply/mine.ts");
const W = await loadTs("features/applications/applyIntake/outcomeWords.ts");
const { default: YourApplications } = await loadTs("features/applications/home/YourApplications.tsx");

const AT = new Date("2027-02-01T10:00:00Z");
const fresh = () => reset(applySeed());
const plant = (uid, result, { intakeId = INTAKE, via = "form", over = {} } = {}) =>
  world.db.seed(appPath(uid, intakeId), {
    termId: TERM,
    intakeId,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: uid,
    via,
    stage: via === "invitation" ? "started" : "sent",
    answers: {},
    sharedSnapshot: null,
    sentAt: AT,
    afterDeadline: false,
    createdAt: AT,
    updatedAt: AT,
    ...(result === undefined ? {} : { result }),
    ...over,
  });
const result = (outcome, over = {}) => ({ outcome, sentAt: AT, message: "", bookingLink: null, suggestedIntake: null, ...over });
const markup = async (who, intakeId = INTAKE) => {
  world.user = made.sessionOf(who);
  const node = await Page({ params: Promise.resolve({ roundId: TERM, intakeId }) });
  return renderToStaticMarkup(node);
};
const user = (uid) => ({ uid, email: `${uid}@example.com`, role: "member", displayName: uid });
const WHILE = "We’re reading applications as they come in, and we’ll be in touch.";

/** Words that belong to one card and to no other. */
const TELLS = {
  accept: "Accept my place",
  interview: "We’d like to meet you",
  suggest: "suits you better",
  invitation: "Accept the invitation",
  "not-this-time": "See upcoming events",
  "waiting-list": "have put you on the waiting list",
  decline: "This application is closed.",
};
const decoded = (html) => html.replace(/&#x27;/g, "’").replace(/&#39;/g, "’").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

describe("1. while we read", () => {
  test("no result: the one sentence and no card, for a member and a pending account", async () => {
    fresh();
    for (const uid of ["bea", "wen"]) {
      plant(uid, undefined);
      const html = decoded(await markup(uid));
      assert.ok(html.includes(WHILE), uid);
      assert.ok(html.includes('data-outcome-slot="" hidden'), "an empty named place");
      for (const tell of Object.values(TELLS)) assert.ok(!html.includes(tell), `${uid}: ${tell}`);
    }
  });
  test("a result nobody can read draws no card, and says nothing of an outcome", async () => {
    fresh();
    for (const bad of [{ outcome: "waitlist" }, { outcome: 4 }, "accept", [], 7, {}]) {
      plant("bea", bad);
      const html = decoded(await markup("bea"));
      assert.ok(html.includes(WHILE));
      for (const tell of Object.values(TELLS)) assert.ok(!html.includes(tell), `${JSON.stringify(bad)}: ${tell}`);
    }
  });
});

describe("2. each outcome draws its own card and nothing of another", () => {
  for (const [outcome, tell] of Object.entries(TELLS)) {
    test(outcome, async () => {
      fresh();
      for (const uid of ["bea", "wen"]) {
        plant(uid, result(outcome, outcome === "suggest" ? { suggestedIntake: { termId: TERM, intakeId: INTAKE_TWO } } : {}));
        const html = decoded(await markup(uid));
        assert.ok(html.includes(tell), `${uid} sees ${tell}`);
        for (const [other, otherTell] of Object.entries(TELLS)) {
          if (other !== outcome) assert.ok(!html.includes(otherTell), `${outcome} also drew ${other}`);
        }
      }
    });
  }

  test("a place says what happens next, with its two buttons", async () => {
    fresh();
    plant("bea", result("accept"));
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("You’re in, bea"), "greeted by the first name on the application");
    assert.ok(html.includes("AGI Strategy Fellowship · Spring 2027"));
    assert.ok(html.includes("Accept, then check when you’re free.") && html.includes("We’ll email your group. You can accept it or ask for a different one."));
    assert.ok(html.includes(">Accept my place<") && html.includes(">Decline<"));
    assert.ok(!html.includes("I’m coming") && !html.includes(WHILE), "no older buttons and no reading line once a place is sent");
  });

  test("the decider's own words are plain text and a booking link only when the link rule would open it", async () => {
    fresh();
    plant("bea", result("interview", { message: "Come to the café. <script>alert(1)</script>\n\n**bold**", bookingLink: "https://cal.example.org/slot" }));
    const html = decoded(await markup("bea"));
    assert.ok(!html.includes("<script>"), "never HTML");
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes('href="https://cal.example.org/slot"'));
    assert.match(html, /rel="noopener noreferrer nofollow"/);
    assert.match(html, /target="_blank"/);
    assert.ok(html.includes("Book a time on cal.example.org"), "the button names the site it goes to");
    for (const link of ["http://cal.example.org/slot", "http://localhost/x", "javascript:alert(1)", "https://127.0.0.1/x", null]) {
      plant("bea", result("interview", { message: "hi", bookingLink: link }));
      const again = decoded(await markup("bea"));
      assert.ok(!again.includes("Book a time"), String(link));
    }
  });

  test("not this time carries the message as it was sent, then the events line", async () => {
    fresh();
    plant("bea", result("not-this-time", { message: "Thank you for applying. We had far more than places." }));
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("Thank you for applying. We had far more than places."));
    assert.ok(html.includes("We’d love you at our events in the meantime, and we’ll tell you when the next intake opens."));
    assert.ok(html.includes('href="/events"'));
  });

  test("the waiting list's card is its sentences and the decider's words, and NOTHING else: no title, no chip, nothing about places or chances", async () => {
    fresh();
    // The whole of what the named place holds, as text: any sentence added to the card fails here, wherever it is.
    const slotText = (html) => {
      const at = html.indexOf('data-outcome-slot="waiting-list"');
      assert.ok(at >= 0, "the card is drawn in its named place");
      const open = html.lastIndexOf("<div", at);
      let depth = 0;
      let end = open;
      for (const match of html.slice(open).matchAll(/<\/?div\b[^>]*>/g)) {
        depth += match[0].startsWith("</") ? -1 : 1;
        if (depth === 0) {
          end = open + match.index + match[0].length;
          break;
        }
      }
      return html.slice(open, end).replace(/<[^>]*>/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
    };
    const SITE = [
      "Thank you for applying. We can’t offer you a place yet and have put you on the waiting list.",
      "If we can offer you one, we’ll email you. You don’t need to do anything.",
      "If you no longer want a place, email ai-safety@uonsu.com and tell us.",
    ];
    plant("bea", result("waiting-list", { message: "We will know more after the first week." }));
    const html = decoded(await markup("bea"));
    assert.deepEqual(slotText(html), [SITE[0], "We will know more after the first week.", SITE[1], SITE[2]]);
    plant("bea", result("waiting-list"));
    assert.deepEqual(slotText(decoded(await markup("bea"))), SITE, "with no words of the decider's, the site's three and nothing more");
    for (const line of SITE) {
      assert.doesNotMatch(line.replace("ai-safety@uonsu.com", ""), /capacit|\bfull\b|\bplaces\b|\bspaces?\b|\bnumbers?\b|\bchances?\b|\blikely\b|\bposition\b|\bqueue\b|\branked?\b|\d/i, line);
    }
    assert.ok(!html.includes("I’m coming"), "nothing to answer");
  });

  test("an interview with a day and a time shows them in London time, with the place, or with the link", async () => {
    fresh();
    const at = new Date("2027-06-08T13:00:00Z");
    plant("bea", result("interview", { message: "Come and talk.", meeting: { at, mode: "in-person", place: "Room B12, the library", link: "" } }));
    const html = decoded(await markup("bea"));
    for (const words of ["We’d like to meet you", "Thank you for applying. We’d like to talk to you before we decide:", "Tue 8 Jun, 2pm", "In person", "Room B12, the library", "Come and talk.", "If you can’t make it, email ai-safety@uonsu.com and we’ll find another time."]) {
      assert.ok(html.includes(words), words);
    }
    assert.ok(!html.includes("Book a time"));
    plant("bea", result("interview", { message: "Come and talk.", meeting: { at, mode: "remote", place: "", link: "https://meet.example.org/abc" } }));
    const remote = decoded(await markup("bea"));
    assert.ok(remote.includes("Remote") && remote.includes('href="https://meet.example.org/abc"'));
    assert.match(remote, /rel="noopener noreferrer nofollow"/);
    plant("bea", result("interview", { message: "Come and talk.", meeting: { at, mode: "remote", place: "", link: "http://meet.example.org/abc" } }));
    const refused = decoded(await markup("bea"));
    assert.ok(!refused.includes("meet.example.org") && !refused.includes("Tue 8 Jun"), "a link the rule would not open is no meeting at all");
  });

  test("a closed application is one line and no card", async () => {
    fresh();
    plant("bea", result("decline"));
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("This application is closed."));
    assert.ok(!html.includes("I’m coming") && !html.includes("Accept"));
  });
});

// ADDED (December 2026): a place withdrawn before it was answered, drawn.
describe("2b. a place withdrawn before it was answered", () => {
  test("the card says what the withdrawal's email said, and offers nothing to press; with a day it needs missing, the closed line alone", async () => {
    fresh();
    plant("bea", result("withdrawn", { offeredOn: "2027-01-17", replyBy: "2027-01-22" }));
    const html = decoded(await markup("bea"));
    assert.ok(
      html.includes("We offered you a place on AGI Strategy Fellowship on Sun 17 Jan and asked for an answer by Fri 22 Jan. We haven’t heard from you, so we have withdrawn the offer."),
      html,
    );
    assert.ok(!/<button/.test(html) && !html.includes("Accept my place") && !html.includes(">Decline<"), "a button is drawn after a withdrawal");
    assert.ok(!html.includes("This application is closed."));
    // A day the sentences need cannot be read: the closed line, and nothing else.
    fresh();
    plant("bea", result("withdrawn", { offeredOn: "2027-01-17", replyBy: null }));
    const closed = decoded(await markup("bea"));
    assert.ok(closed.includes("This application is closed."));
    assert.ok(!closed.includes("withdrawn the offer") && !/<button/.test(closed));
  });
});

describe("3. the suggested course's button follows its state, read live", () => {
  const suggest = (over = {}) => plant("bea", result("suggest", { message: "Worth a look.", suggestedIntake: { termId: TERM, intakeId: INTAKE_TWO }, ...over }));
  const setIntake = (patch) => world.db.poke(`admissionRounds/${TERM}`, Object.fromEntries(Object.entries(patch).map(([k, v]) => [`programmes.${INTAKE_TWO}.${k}`, v])));

  test("open: Apply for the course, to its apply page, with the line about saved answers", async () => {
    fresh();
    suggest();
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("We think Alignment Research suits you better"));
    assert.ok(html.includes("Worth a look."));
    assert.ok(html.includes("Your saved answers are already filled in, so it’s only that course’s own questions left."));
    assert.ok(html.includes("Apply for Alignment Research"));
    assert.ok(html.includes(`href="/apply/${TERM}/${INTAKE_TWO}"`));
  });
  test("not open yet: Tell me when it opens, to the mailing list, recording the course", async () => {
    fresh();
    suggest();
    setIntake({ applications: "draft" });
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("Tell me when it opens"));
    assert.match(html, /href="\/\?course=alignment-research__c0urse04#stay-in-touch"/);
    assert.ok(!html.includes("Apply for Alignment Research"));
  });
  test("closed: the next intake", async () => {
    fresh();
    suggest();
    setIntake({ applications: "closed" });
    assert.ok(decoded(await markup("bea")).includes("Tell me about the next intake"));
  });
  test("by invitation: no application button, and the person's invitation there when they have one", async () => {
    fresh();
    suggest();
    setIntake({ joinMode: "invitation" });
    const none = decoded(await markup("bea"));
    assert.ok(!none.includes("Apply for") && !none.includes("Tell me"));
    plant("bea", result("invitation"), { intakeId: INTAKE_TWO, via: "invitation" });
    const invited = decoded(await markup("bea"));
    assert.ok(invited.includes("See your invitation"));
    assert.ok(invited.includes(`href="/applications/${TERM}/${INTAKE_TWO}"`));
  });
  test("a suggestion that points nowhere draws no button", async () => {
    fresh();
    plant("bea", result("suggest", { suggestedIntake: { termId: TERM, intakeId: "no-such-intake" } }));
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("We think another course suits you better"));
    assert.ok(!html.includes("Apply for") && !html.includes("Tell me"));
  });
});

describe("4 and 5. an invitation, and what a reply leaves on the card", () => {
  const invited = (uid = "bea", over = {}) => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    plant(uid, result("invitation"), { intakeId: INTAKE_TWO, via: "invitation", over });
  };

  test("its own page is the card alone: Join the course, no application, two buttons", async () => {
    fresh();
    for (const uid of ["bea", "wen"]) {
      invited(uid);
      const html = decoded(await markup(uid, INTAKE_TWO));
      assert.ok(html.includes("Join the Alignment Research"));
      assert.ok(html.includes("There’s no application: accepting takes the place."));
      assert.ok(html.includes("Accept the invitation") && html.includes("No thanks"));
      assert.ok(html.includes("final"), "the page says it is final before the press");
      assert.ok(!html.includes("Your answers"));
    }
  });
  test("an invitation whose result cannot be read is not here", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    plant("bea", { outcome: "nope" }, { intakeId: INTAKE_TWO, via: "invitation" });
    const html = decoded(await markup("bea", INTAKE_TWO));
    assert.ok(html.includes("There’s no application form here"));
    assert.ok(!html.includes("Accept the invitation"));
  });
  test("after a reply: what was chosen and when, and the buttons go", async () => {
    fresh();
    invited("bea", { reply: { answer: "accepted", at: AT, reason: "" } });
    let html = decoded(await markup("bea", INTAKE_TWO));
    assert.ok(html.includes("You accepted the invitation on 1 Feb 2027."));
    assert.ok(!html.includes("Accept the invitation") && !html.includes("No thanks"));
    invited("bea", { reply: { answer: "declined", at: AT, reason: "" } });
    html = decoded(await markup("bea", INTAKE_TWO));
    assert.ok(html.includes("You said no thanks on 1 Feb 2027."));
    assert.ok(!html.includes(">No thanks<"));
  });
  test("a place: coming leaves the one button that can still change it; cannot leaves none", async () => {
    fresh();
    plant("bea", result("accept"), { over: { reply: { answer: "coming", at: AT, reason: "" } } });
    let html = decoded(await markup("bea"));
    assert.ok(html.includes("You accepted your place on Mon 1 Feb."));
    assert.ok(!html.includes(">Accept my place<"));
    assert.ok(html.includes(">Decline<"), "a place accepted can still be given back");
    plant("bea", result("accept"), { over: { reply: { answer: "cannot", at: AT, reason: "private reason" } } });
    html = decoded(await markup("bea"));
    assert.ok(html.includes("You told us you can’t make it on 1 Feb 2027."));
    assert.ok(!html.includes(">I can’t make it<") && !html.includes(">I’m coming<"));
    assert.ok(!html.includes("private reason"), "the reason is never drawn back");
  });
  test("the card says the place went back only when a place was moved", async () => {
    fresh();
    plant("bea", result("accept"), { over: { reply: { answer: "cannot", at: AT, reason: "" } } });
    let html = decoded(await markup("bea"));
    assert.ok(html.includes("You told us you can’t make it on 1 Feb 2027."));
    assert.ok(!html.includes("given your place back"), "no row was closed, so nothing went back");
    world.db.seed(`courseApplications/${"agi-strategy-spring-2027__run00002"}__bea`, { runId: "agi-strategy-spring-2027__run00002", uid: "bea", status: "withdrawn", fromForm: { roundId: TERM, programmeId: INTAKE } });
    html = decoded(await markup("bea"));
    assert.ok(html.includes("You told us you can’t make it on 1 Feb 2027. We’ve given your place back."));
  });
  test("a place given back says what they told us and nothing that says they are in or that we are reading", async () => {
    fresh();
    plant("bea", result("accept"), { over: { reply: { answer: "cannot", at: AT, reason: "" } } });
    world.db.seed(`courseApplications/${"agi-strategy-spring-2027__run00002"}__bea`, { runId: "agi-strategy-spring-2027__run00002", uid: "bea", status: "withdrawn", fromForm: { roundId: TERM, programmeId: INTAKE } });
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("You told us you can’t make it on 1 Feb 2027. We’ve given your place back."));
    assert.ok(!html.includes("You’re in"), "never You're in");
    assert.ok(!html.includes(WHILE) && !html.includes("We’re reading applications"), "never that applications are being read");
    assert.ok(!html.includes("You have a place"));
    assert.ok(!html.includes(">Accept my place<") && !html.includes(">Decline<"));
    assert.ok(html.includes("Your answers"), "what they sent is still there to read");
  });

  test("a reply that cannot be read draws no said-line and no buttons that would work", async () => {
    fresh();
    plant("bea", result("accept"), { over: { reply: { answer: "maybe" } } });
    const html = decoded(await markup("bea"));
    assert.ok(html.includes("You’re in, bea"));
    assert.ok(!html.includes("You told us") && !html.includes("You accepted your place"));
  });
});

describe("5b. the days a place promised, on the person's own page", () => {
  const SEAT = `courseEnrolments/${"agi-strategy-spring-2027__run00002"}__bea`;
  test("the day their group was promised by is the one their place was sent with, and none with none kept", async () => {
    fresh();
    world.db.poke(`courseRuns/${"agi-strategy-spring-2027__run00002"}`, { groupsGoOutOn: "2099-03-03" });
    plant("bea", result("accept", { groupsBy: "2099-02-10" }));
    let html = decoded(await markup("bea"));
    assert.ok(html.includes("Your group’s day, time and campus will be confirmed by Tue 10 Feb"));
    assert.ok(!html.includes("3 Mar"), "never the intake's day as it is now");
    // CHANGED ON PURPOSE: with no day kept on the place, the run's day while it is to come, by the one reader
    // "Your session" and the confirm page ask (`placeByDay`); "by email." only with neither to come.
    plant("bea", result("accept"));
    html = decoded(await markup("bea"));
    assert.ok(html.includes("Your group’s day, time and campus will be confirmed by Tue 3 Mar"), html.slice(0, 400));
    world.db.poke(`courseRuns/${"agi-strategy-spring-2027__run00002"}`, { groupsGoOutOn: null });
    html = decoded(await markup("bea"));
    assert.ok(html.includes("Your group’s day, time and campus will be confirmed by email."));
  });

  test("a day to reply by that has passed is not asked for, and both choices stay", async () => {
    fresh();
    plant("bea", result("accept", { groupsBy: "2099-02-10", replyBy: "2099-01-21" }));
    let html = decoded(await markup("bea"));
    assert.ok(html.includes("Please answer by") && html.includes("Wed 21 Jan"));
    plant("bea", result("accept", { groupsBy: "2099-02-10", replyBy: "2020-01-06" }));
    html = decoded(await markup("bea"));
    assert.ok(!html.includes("Please answer by"), "the form with no day");
    assert.ok(html.includes(">Accept my place<") && html.includes(">Decline<"), "nothing lapsed");
  });

  test("somebody told their group is promised no group by email; a placement nobody has told changes nothing", async () => {
    fresh();
    plant("bea", result("accept"));
    const seat = { runId: "agi-strategy-spring-2027__run00002", uid: "bea", courseId: "c", groupId: "agi-strategy-spring-2027__grp00021", status: "active", role: "learner" };
    world.db.seed(SEAT, { ...seat, allocatedEmailAt: null });
    assert.ok(decoded(await markup("bea")).includes("Your group’s day, time and campus will be confirmed by email."), "the email Publish will send");
    world.db.seed(SEAT, { ...seat, allocatedEmailAt: AT });
    let html = decoded(await markup("bea"));
    assert.ok(!html.includes("confirmed by email"), "no promise line");
    assert.ok(!html.includes("will be confirmed by"));
    assert.ok(html.includes(">Accept my place<"));
    // CHANGED ON PURPOSE (December 2026): told their group, they are promised nothing on any day. A day still to come
    // draws no heading, and neither step is drawn, the second being the group email in other words.
    plant("bea", result("accept", { groupsBy: "2099-02-10" }));
    html = decoded(await markup("bea"));
    assert.ok(!html.includes("will be confirmed by"), "no heading, whatever the day");
    for (const step of ["Accept, then check when you’re free.", "We’ll email your group. You can accept it or ask for a different one."]) {
      assert.ok(!html.includes(step), `a step: ${step}`);
    }
    assert.ok(html.includes(">Accept my place<") && html.includes(">Decline<"), "the two choices stay");
    // Before they are told, the day and both steps are there.
    world.db.seed(SEAT, { ...seat, allocatedEmailAt: null });
    html = decoded(await markup("bea"));
    assert.ok(html.includes("Your group’s day, time and campus will be confirmed by Tue 10 Feb"));
    assert.ok(html.includes("We’ll email your group. You can accept it or ask for a different one."));
  });

  test("somebody who accepted and has been told their group: no promise, no steps, and one link to check when they are free while that page is theirs", async () => {
    fresh();
    const seat = { runId: "agi-strategy-spring-2027__run00002", uid: "bea", courseId: "c", groupId: "agi-strategy-spring-2027__grp00021", role: "learner" };
    const FREE = `href="/applications/${TERM}/${INTAKE}/free"`;
    const CHECK = "Check when you’re free";
    const count = (html, what) => html.split(what).length - 1;
    plant("bea", result("accept", { groupsBy: "2099-02-10" }), { over: { reply: { answer: "coming", at: AT, reason: "" } } });
    world.db.seed(SEAT, { ...seat, status: "active", allocatedEmailAt: AT });
    let html = decoded(await markup("bea"));
    assert.ok(!html.includes("will be confirmed by"), "no promise heading");
    assert.ok(!html.includes("<ol"), "no steps list");
    for (const step of ["Accept, then check when you’re free.", "We’ll email your group. You can accept it or ask for a different one."]) {
      assert.ok(!html.includes(step), `a step: ${step}`);
    }
    assert.equal(count(html, FREE), 1, "one link to the page that checks their week");
    assert.equal(count(html, CHECK), 1);
    assert.ok(html.includes("You accepted your place"), "the day they accepted");
    // Their place finished: the page is no longer theirs to open, so nothing points to it, and still no promise or steps.
    world.db.seed(SEAT, { ...seat, status: "completed", allocatedEmailAt: AT });
    html = decoded(await markup("bea"));
    assert.equal(count(html, FREE), 0, "no way to a page that does not open for them");
    assert.ok(!html.includes(CHECK));
    assert.ok(!html.includes("will be confirmed by") && !html.includes("<ol"));
    // Accepted and placed but not told yet: the heading, the steps, and the first step the link.
    world.db.seed(SEAT, { ...seat, status: "active", allocatedEmailAt: null });
    html = decoded(await markup("bea"));
    assert.ok(html.includes("Your group’s day, time and campus will be confirmed by Tue 10 Feb"));
    assert.ok(html.includes("<ol"));
    assert.equal(count(html, FREE), 1);
  });
});

describe("6. the list and the dashboard say there is news, never what", () => {
  test("a line reads News on your application once a readable result is there", async () => {
    fresh();
    plant("bea", undefined);
    plant("ines", result("not-this-time", { message: "A kind no." }));
    plant("wen", { outcome: "waitlist" });
    const lines = async (uid) => mine.listOwnIntakeApplications(world.db, uid, new Date());
    assert.equal((await lines("bea"))[0].news, false);
    assert.equal((await lines("ines"))[0].news, true);
    assert.equal((await lines("wen"))[0].news, false, "an unreadable result is no news");
    for (const line of [...(await lines("bea")), ...(await lines("ines")), ...(await lines("wen"))]) {
      // CHANGED ON PURPOSE: `placeLine`, the line of a place given by hand (null on every application), joins the list.
      assert.deepEqual(Object.keys(line).sort(), ["confirm", "course", "done", "href", "intakeId", "keptBack", "news", "placeLine", "sentLabel", "state", "term", "termId", "toAnswer", "total"]);
      assert.equal(line.placeLine, null);
    }
    assert.equal(JSON.stringify(await lines("ines")).includes("A kind no."), false, "never the outcome");
  });

  test("the dashboard's block: the word on the row, and an unanswered invitation as a card", () => {
    const html = decoded(
      renderToStaticMarkup(
        YourApplications({
          rows: [
            { roundId: "t__a", label: "AGI Strategy Fellowship · Spring 2027", href: "/applications/t/a", news: true },
            { roundId: "t__b", label: "Alignment Research · Spring 2027", href: "/applications/t/b", news: true, toAnswer: { termId: "t", intakeId: "b", course: "Alignment Research" } },
            { roundId: "autumn", label: "Autumn 2026" },
          ],
        }),
      ),
    );
    assert.equal((html.match(/News on your application/g) ?? []).length, 2);
    assert.ok(html.includes("Join the Alignment Research"));
    assert.ok(html.includes("Accept the invitation"));
    assert.ok(html.includes(">Open<"), "Autumn's row is as it was");
    assert.ok(!html.includes("You’re in."));
  });

  test("a member with only an Autumn application sees exactly the rows they saw", () => {
    const html = decoded(renderToStaticMarkup(YourApplications({ rows: [{ roundId: "autumn", label: "Autumn 2026" }] })));
    assert.ok(html.includes("Autumn 2026") && html.includes(">Open<"));
    assert.ok(!html.includes("News on your application"));
    assert.equal(renderToStaticMarkup(YourApplications({ rows: [] })), "");
  });
});

describe("7. another person's application", () => {
  test("answers exactly as one that does not exist", async () => {
    fresh();
    plant("bea", result("accept"));
    const stranger = decoded(await markup("ines"));
    // Nobody made an application: the page says the one thing it says to anybody who has none.
    const nobody = decoded(await markup("ines", "no-such-intake"));
    assert.ok(!stranger.includes("You’re in"));
    assert.ok(!stranger.includes(WHILE), "ines sent nothing, so she is not told we are reading hers");
    const page = await mine.loadOwnApplicationPage(world.db, user("ines"), TERM, INTAKE, new Date());
    assert.equal(page.state, "none");
    assert.ok(nobody.includes("There’s no application form here"));
  });
});

describe("8. nothing here sends mail", () => {
  test("drawing every card sends nothing", async () => {
    fresh();
    for (const o of ["accept", "interview", "suggest", "waiting-list", "not-this-time", "decline"]) {
      plant("bea", result(o));
      await markup("bea");
    }
    assert.equal(world.mail.length, 0);
  });
});

describe("9. what the source promises", () => {
  const src = (path) => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const files = [
    "src/lib/applications/intakes/apply/replyRules.ts",
    "src/lib/applications/intakes/apply/replyStore.ts",
    "src/lib/applications/intakes/apply/ownOutcome.ts",
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/reply/route.ts",
    "src/features/applications/applyIntake/OutcomeReply.tsx",
    "src/features/applications/applyIntake/OutcomeCard.tsx",
    "src/features/applications/applyIntake/OutcomeSlot.tsx",
  ];
  test("nothing here asks for an email, and nothing reads what the committee wrote", () => {
    for (const file of files) {
      const code = src(file);
      assert.doesNotMatch(code, /@\/lib\/email|sendEmail|sendMail|@\/emails/, file);
      assert.doesNotMatch(code, /staffCollections|intakeReviews|intakeDecisions|admissionDecisions/, file);
    }
  });
  test("giving the place back is asked twice, the screen waits for its scripts, and the page is drawn again from what is stored", () => {
    const code = src("src/features/applications/applyIntake/OutcomeReply.tsx");
    assert.match(code, /setAsking\(true\)/);
    assert.match(code, /send\("cannot", reason\.trim\(\)\)/);
    assert.doesNotMatch(code, /onClick=\{\(\) => send\("cannot"\)\}/, "the first press only opens the question");
    assert.match(code, /<Modal open=\{asking\}/, "the question is asked in the site's dialog, not an inline panel");
    assert.match(code, /<CountedTextarea/);
    assert.match(code, /startsWith\("\/learn\/"\)/, "a leave link is only ever a path on this site");
    assert.match(code, /useHydrated\(\)/);
    assert.match(code, /router\.refresh\(\)/);
  });
  test("the reply words say the final answers are final, and give the place back plainly", () => {
    assert.match(W.INVITE_HINT, /can’t change your mind/);
    assert.match(W.GIVE_BACK_BODY, /can’t change this afterwards/);
  });
});
