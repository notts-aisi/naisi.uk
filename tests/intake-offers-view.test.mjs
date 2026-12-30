/**
 * AN INTAKE'S OFFERS VIEW AND ITS FOUR PILLS (run via `npm test`).
 *
 * `src/lib/applications/intakes/decide/` runs for real against a small
 * in-memory Firestore holding an intake of a per-course term. Nothing is
 * sent: every email door records what it is handed. Held here:
 *
 *  1. THE COURSE REVIEW AND DECISION PILLS, as pure answers beside the Place
 *     and Group pills (`offerStands.ts`): every branch, decided and waiting in
 *     Ready to send, sent, on hold, an interview with and without a day, after
 *     an interview then a decision, a record that cannot be read, and their
 *     words and tones.
 *  2. WHO READS IT (`loadOffersView`): an admin and the intake's lead; its
 *     reviewer is told it is not theirs and handed nothing of it; the lead of
 *     the term's other intake, a facilitator of the run, a member, a view-as
 *     session, a programme of the combined form and a course people join by
 *     invitation are told nothing; the reader's own application is never a
 *     row.
 *  3. WHAT IT SAYS, from a world seeded through the real writers: every pill
 *     state with its line, the line under each name, the order "what needs
 *     you first", the head's sentence and its variants, the filters and the
 *     search, the waiting list in its order, no address anywhere, and how
 *     many documents one load reads.
 *  4. THE PAGE, drawn: its words exactly, for each reader; the row of views
 *     with Offers on screen.
 *  5. WHAT THE OFFER STEP'S REVIEW LEFT: a mail call that throws marks its
 *     marker, and the email goes again with the days it was sent with; a
 *     second place goes again from an admin alone; a place answered on the
 *     person's page is not emailed again; a kept copy's size at its limits;
 *     the invited course's sentence; the Groups tab's line about who was
 *     promised the day groups go out.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, setPath, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, ROUND, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { KEPT_STAND_IN, keptStandIn } from "./lib/keptStandIn.mjs";

/** Tue 19 Jan 2027, noon in London: a week after the first places went, with one day to reply by gone. */
const NOW = new Date("2027-01-19T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const STYLES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const stylesheets = () => {
  const found = new Set();
  for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) found.add(specifier);
  return [...found];
};
globalThis.__offersH = createElement;
const made = makeWorld("__intakeOffersView", [
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return 'offers'; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
  ["next/link", "export default ({ href, className, children, prefetch, scroll, ...rest }) => globalThis.__offersH('a', { href, className, ...rest }, children);"],
  ["@/hooks/useHydrated", "export function useHydrated() { return false; }"],
  // The menu's Review N, which an intake's head and its Applications tab draw, is a kept read: the minute cache stood in.
  KEPT_STAND_IN,
  ...stylesheets().map((specifier) => [specifier, STYLES]),
]);
const { world, lib, loadTs } = made;

const standsLib = await lib("applications", "intakes", "decide", "offerStands.ts");
const decisionLib = await lib("applications", "intakes", "review", "decision.ts");

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 5, 10) + days * DAY);

/** A decision as its reader reads it, from the shape the writers store. */
const read = (stored) => decisionLib.normaliseIntakeDecision(`${TERM}__${INTAKE}__bea`, stored);
const sent = (outcome, at, extra = {}) => ({ at, byUid: "tess", outcome, ...extra });
const MEETS = new Date("2027-01-21T15:00:00Z");
const MEETING = { at: MEETS, mode: "in-person", place: "Room B12, the library", link: "", byUid: "tess" };

// ---------------------------------------------------------------------------
// 1. The Course review and Decision pills
// ---------------------------------------------------------------------------

describe("1. the Course review and Decision pills", () => {
  const { courseReviewStandsOf, decisionStandsOf, COURSE_REVIEW_PILL, DECISION_PILL } = standsLib;
  const state = (stands) => [stands.state, stands.tone];

  test("Course review: grey Not read until a review is submitted, a review saved for later included; green Read after", () => {
    assert.deepEqual(state(courseReviewStandsOf([])), ["not-read", "grey"]);
    assert.deepEqual(state(courseReviewStandsOf([{ submittedAt: null }, { submittedAt: null }])), ["not-read", "grey"]);
    assert.deepEqual(state(courseReviewStandsOf([{ submittedAt: null }, { submittedAt: t(3) }])), ["read", "green"]);
    assert.deepEqual(COURSE_REVIEW_PILL, { "not-read": "Not read", read: "Read" });
  });

  test("the words of the Decision pill, one each, and no fifth pill's", () => {
    assert.deepEqual(DECISION_PILL, { none: "None yet", "waiting-list": "Waiting list", interview: "Interview", accepted: "Accepted", "turned-down": "Turned down" });
  });

  test("nothing decided, on hold, and a record that cannot be read: grey None yet", () => {
    assert.deepEqual(state(decisionStandsOf(null)), ["none", "grey"]);
    assert.deepEqual(state(decisionStandsOf(read({ outcome: null }))), ["none", "grey"]);
    assert.deepEqual(state(decisionStandsOf(read({ outcome: null, hold: { reason: "Ask about their week", lookAgainOn: null } }))), ["none", "grey"]);
    // An outcome this build does not know, and a document that is not an object.
    assert.deepEqual(state(decisionStandsOf(read({ outcome: "lapsed" }))), ["none", "grey"]);
    assert.deepEqual(state(decisionStandsOf(read("not a record"))), ["none", "grey"]);
    // A send this build cannot read is not drawn as anything decided.
    assert.deepEqual(state(decisionStandsOf(read({ outcome: null, sentAt: t(5), sent: [sent("lapsed", t(5))] }))), ["none", "grey"]);
  });

  test("decided and waiting in Ready to send: drawn as what was decided, and said to be unsent", () => {
    const cases = [
      ["accept", "accepted", "green"],
      ["waiting-list", "waiting-list", "amber"],
      ["not-this-time", "turned-down", "red"],
      ["suggest", "turned-down", "red"],
      ["decline", "turned-down", "red"],
      // A Let’s talk decided the older way and not yet sent: an interview, with no day.
      ["interview", "interview", "amber"],
    ];
    for (const [outcome, want, tone] of cases) {
      const stands = decisionStandsOf(read({ outcome, decidedByUid: "tess", decidedAt: t(4) }));
      assert.deepEqual(state(stands), [want, tone], outcome);
      assert.equal(stands.sent, false, outcome);
    }
    assert.equal(decisionStandsOf(read({ outcome: "interview" })).at, null);
    // Declined as spam or not eligible emails nobody; the other two turned down are emailed.
    assert.equal(decisionStandsOf(read({ outcome: "decline" })).emailed, false);
    assert.equal(decisionStandsOf(read({ outcome: "not-this-time" })).emailed, true);
  });

  test("sent: a place, the waiting list still open, and turned down", () => {
    const place = decisionStandsOf(read({ outcome: "accept", sentAt: t(5), sentByUid: "tess", sent: [sent("accept", t(5))] }));
    assert.deepEqual([...state(place), place.sent], ["accepted", "green", true]);
    const waiting = decisionStandsOf(read({ outcome: "waiting-list", sentAt: t(5), sent: [sent("waiting-list", t(5))] }));
    assert.deepEqual([...state(waiting), waiting.sent], ["waiting-list", "amber", true]);
    const told = decisionStandsOf(read({ outcome: "not-this-time", sentAt: t(5), sent: [sent("not-this-time", t(5))] }));
    assert.deepEqual([...state(told), told.sent, told.emailed], ["turned-down", "red", true, true]);
    const declined = decisionStandsOf(read({ outcome: "decline", sentAt: t(5), sent: [sent("decline", t(5))] }));
    assert.deepEqual([...state(declined), declined.emailed], ["turned-down", "red", false]);
    // A record of the older shape that says it was sent with no list of sends reads its chosen outcome.
    assert.deepEqual(state(decisionStandsOf(read({ outcome: "accept", sentAt: t(5), sentByUid: "tess" }))), ["accepted", "green"]);
  });

  test("an interview: amber Interview with its moment from the invitation until something is decided; none for one sent with a booking link", () => {
    const invited = decisionStandsOf(read({ outcome: "interview", sentAt: t(5), sent: [sent("interview", t(5), { meeting: MEETING })], interview: { invitedAt: t(5) }, meeting: MEETING }));
    assert.deepEqual([...state(invited), invited.sent], ["interview", "amber", true]);
    assert.equal(invited.at.getTime(), MEETS.getTime());
    const older = decisionStandsOf(read({ outcome: "interview", bookingLink: "https://example.org/book", sentAt: t(5), sent: [sent("interview", t(5))], interview: { invitedAt: t(5) } }));
    assert.deepEqual(state(older), ["interview", "amber"]);
    assert.equal(older.at, null, "an interview sent with a booking link has no day");
    // Met, and nothing chosen yet: still the interview.
    const met = decisionStandsOf(read({ outcome: "interview", sentAt: t(5), sent: [sent("interview", t(5), { meeting: MEETING })], interview: { invitedAt: t(5), metAt: t(9) }, meeting: MEETING }));
    assert.deepEqual(state(met), ["interview", "amber"]);
  });

  test("after an interview, then a decision: the decision, waiting and then sent; the waiting list after one, then a place", () => {
    const base = { sentAt: t(5), interview: { invitedAt: t(5), metAt: t(9) }, meeting: MEETING };
    const chosen = decisionStandsOf(read({ ...base, outcome: "accept", sent: [sent("interview", t(5), { meeting: MEETING })] }));
    assert.deepEqual([...state(chosen), chosen.sent], ["accepted", "green", false]);
    const gone = decisionStandsOf(read({ ...base, outcome: "accept", sent: [sent("interview", t(5), { meeting: MEETING }), sent("accept", t(10))] }));
    assert.deepEqual([...state(gone), gone.sent], ["accepted", "green", true]);
    const listed = decisionStandsOf(read({ ...base, outcome: "waiting-list", sent: [sent("interview", t(5), { meeting: MEETING }), sent("waiting-list", t(10))] }));
    assert.deepEqual(state(listed), ["waiting-list", "amber"]);
    const thenNo = decisionStandsOf(read({ ...base, outcome: "not-this-time", sent: [sent("interview", t(5), { meeting: MEETING }), sent("not-this-time", t(10))] }));
    assert.deepEqual(state(thenNo), ["turned-down", "red"]);
    // The waiting list, then a place decided and waiting, then sent.
    const offered = decisionStandsOf(read({ sentAt: t(5), outcome: "accept", sent: [sent("waiting-list", t(5))] }));
    assert.deepEqual([...state(offered), offered.sent], ["accepted", "green", false]);
  });

  test("each answer is a union with its own words: every state a function can answer has a word", () => {
    const { PLACE_PILL, GROUP_PILL } = standsLib;
    for (const table of [COURSE_REVIEW_PILL, DECISION_PILL, PLACE_PILL, GROUP_PILL]) {
      for (const word of Object.values(table)) assert.match(word, /^[A-Z][a-z ,]+$/, word);
    }
  });
});

// ---------------------------------------------------------------------------
// The world: an intake with everybody somewhere on the way to a place
// ---------------------------------------------------------------------------

const offersLib = await lib("applications", "intakes", "decide", "offers.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const interviewLib = await lib("applications", "intakes", "decide", "interview.ts");
const readLib = await lib("applications", "intakes", "decide", "read.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const countsLib = await lib("applications", "intakes", "review", "applicationsCounts.ts");
const resendLib = await lib("applications", "intakes", "decide", "resend.ts");
const modelLib = await lib("applications", "intakes", "decide", "model.ts");
const wordsLib = await lib("applications", "intakes", "decide", "offersWords.ts");
const filterLib = await loadTs(join("features", "applications", "intakeReview", "offersFilter.ts"));
const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)");
const OffersPage = (await loadTs(join(HUB, "offers", "page.tsx"))).default;

const PEOPLE = {
  bea: "Bea Lindqvist",
  ines: "Ines Carvalho",
  cora: "Cora Hale",
  dina: "Dina Ward",
  eli: "Eli Moss",
  omar: "Omar Haddad",
  tariq: "Tariq Mensah",
  nina: "Nina Petrova",
  amara: "Amara Okafor",
  dev: "Dev Patel",
  sofia: "Sofia Rossi",
  hugo: "Hugo Brandt",
  yusuf: "Yusuf Demir",
};
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] = CAST[uid] ?? session(uid, "member", false, name);
CAST.rahul = CAST.rahul ?? session("rahul", "member", false, "Rahul Mehta");

const sentApp = (uid, name, sentAt, extra = {}) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}@example.com`, displayName: name, via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null,
  sentAt, afterDeadline: false, createdAt: sentAt, updatedAt: sentAt, ...extra,
});
const reviewPath = (uid, reviewer) => `intakeReviews/${TERM}__${INTAKE}__${uid}__${reviewer}`;
const review = (uid, reviewer, score) => ({ termId: TERM, intakeId: INTAKE, applicantUid: uid, reviewerUid: reviewer, scores: { [`${OWN_A}.explain`]: score }, submittedAt: t(3), createdAt: t(2), updatedAt: t(3) });

const KINDS = ["accept", "lets-talk", "interview", "another-course", "invitation", "waiting-list", "not-this-time", "reversal", "second-place"];
function testedSettings(replyBy) {
  const emailTests = {};
  for (const kind of KINDS) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null, offerReplyBy: replyBy };
}

const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00041";

/** Everybody sent an application on Wed 6 Jan; Dev a day later. Bea, Cora, Ines and Eli were read twice. */
function baseSeed() {
  // Applications open on fixed days around the suite's clock, so nothing here reads the machine's own.
  const seed = applySeed({ intake: { opensAt: new Date("2027-01-04T09:00:00Z"), applyBy: new Date("2027-01-31T23:59:00Z") } });
  seed[setPath(OWN_A)].questions[0].scored = true;
  for (const [uid, name] of Object.entries(PEOPLE)) {
    seed[appPath(uid)] = sentApp(uid, name, uid === "dev" ? t(2) : t(1));
    seed[`users/${uid}`] = seed[`users/${uid}`] ?? userDoc(CAST[uid]);
  }
  // The intake's lead applied to their own course: never a row of their own view.
  seed[appPath("tess")] = sentApp("tess", "Tess Okoro", t(1));
  // A started application: not one the committee reads.
  seed[appPath("nobody")] = { ...sentApp("nobody", "Nell Carter", null), stage: "started" };
  for (const uid of ["bea", "ines", "cora", "dina", "eli", "omar", "nina", "amara", "sofia"]) seed[reviewPath(uid, "lloyd")] = review(uid, "lloyd", 4);
  seed[reviewPath("tariq", "lloyd")] = review("tariq", "lloyd", 4);
  seed[reviewPath("tariq", "tess")] = review("tariq", "tess", 3);
  // Saved for later and not submitted: Dev is still not read.
  seed[reviewPath("dev", "lloyd")] = { ...review("dev", "lloyd", 2), submittedAt: null };
  seed[settingsPath(INTAKE)] = testedSettings("2027-01-26");
  seed[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "draft", startDate: "2027-02-08", groupsGoOutOn: "2027-02-06" });
  // A facilitator of the intake's run, with no role on the intake.
  seed[`courseGroups/${SPRING_GROUP}`] = groupDoc({ runId: RUN.agiSpring, name: "Spring Tuesdays", facilitatorUids: ["rahul"] });
  seed["users/rahul"] = userDoc(CAST.rahul);
  return seed;
}

const as = (uid) => CAST[uid] ?? made.sessionOf(uid);
const decide = (uid, change, at = t(4)) => storeLib.changeDecision(world.db, as("tess"), TERM, INTAKE, uid, change, at);
const send = (uid, at) => sendLib.sendDecision(world.db, as("tess"), TERM, INTAKE, uid, { message: "" }, at);
const outcome = (name) => ({ kind: "decide", outcome: name, message: "", suggestedIntakeId: null });

/** The world as the view is read in it, built through the writers a decider presses. */
async function seeded() {
  made.reset(baseSeed());
  const ok = (answer, what) => assert.equal(answer.ok, true, `${what}: ${JSON.stringify(answer)}`);
  // Places: Bea, Cora and Dina asked to answer by Tue 26 Jan; Ines by Fri 15 Jan, which has passed.
  for (const uid of ["bea", "cora", "dina"]) {
    ok(await decide(uid, outcome("accept")), uid);
    ok(await send(uid, uid === "bea" ? t(6) : t(5)), uid);
  }
  world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-01-15" });
  ok(await decide("ines", outcome("accept")), "ines");
  ok(await send("ines", t(6)), "ines");
  world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-01-26" });
  // Cora said she is coming; Dina that she can't make it.
  world.db.poke(appPath("cora"), { reply: { answer: "coming", at: t(8), reason: "" } });
  world.db.poke(appPath("dina"), { reply: { answer: "cannot", at: t(9), reason: "" } });
  // Eli: a place decided and waiting in Ready to send.
  ok(await decide("eli", outcome("accept")), "eli");
  // The waiting list: Omar first, Tariq second.
  for (const [uid, at] of [["omar", t(6)], ["tariq", t(7)]]) {
    ok(await decide(uid, outcome("waiting-list")), uid);
    ok(await send(uid, at), uid);
  }
  // Nina: invited to interview on Thu 21 Jan, 3pm.
  ok(
    await interviewLib.inviteToInterview(world.db, as("tess"), TERM, INTAKE, { uid: "nina", message: "Come and talk to us.", meeting: { at: new Date("2027-01-21T15:00:00Z"), mode: "in-person", place: "Room B12, the library", link: "" }, seen: null }, t(6)),
    "nina",
  );
  // Amara: not this time, told. Hugo: declined, nobody emailed. Sofia: on hold.
  for (const [uid, name] of [["amara", "not-this-time"], ["hugo", "decline"]]) {
    ok(await decide(uid, outcome(name)), uid);
    ok(await send(uid, t(6)), uid);
  }
  ok(await decide("sofia", { kind: "hold", reason: "Ask about their week", lookAgainOn: null }), "sofia");
  // Yusuf: a decision that cannot be read.
  world.db.seed(`intakeDecisions/${TERM}__${INTAKE}__yusuf`, { termId: TERM, intakeId: INTAKE, uid: "yusuf", outcome: "lapsed" });
  return world.db;
}

async function load(who, { now = NOW, intakeId = INTAKE, termId = TERM } = {}) {
  return offersLib.loadOffersView(world.db, as(who), termId, intakeId, now);
}
const rowOf = (view, uid) => view.rows.find((row) => row.uid === uid);
const pills = (row) => [row.pills.review.label, row.pills.decision.label, row.pills.place.label, row.pills.group.label];
const lines = (row) => [row.pills.review.line, row.pills.decision.line, row.pills.place.line, row.pills.group.line];

// ---------------------------------------------------------------------------
// 2. Who reads it
// ---------------------------------------------------------------------------

describe("2. who reads the Offers view", () => {
  test("an admin and the intake's lead; the lead never finds their own application, an admin does", async () => {
    await seeded();
    const lead = await load("tess");
    const admin = await load("zach");
    assert.equal(lead.status, "ok");
    assert.equal(admin.status, "ok");
    assert.ok(!lead.view.rows.some((row) => row.uid === "tess"), "the lead's own application");
    assert.ok(admin.view.rows.some((row) => row.uid === "tess"));
    // Neither reads a started application.
    for (const view of [lead.view, admin.view]) assert.ok(!view.rows.some((row) => row.uid === "nobody"));
    assert.equal(lead.view.rows.length, Object.keys(PEOPLE).length);
  });

  test("its reviewer is told it is not theirs, with no key of the view; everybody else is told nothing; nothing is written", async () => {
    await seeded();
    const before = made.everything();
    assert.deepEqual(await load("lloyd"), { status: "reviewer" });
    for (const who of ["nadia", "rahul", "bea", "nobody", "claudia"]) assert.deepEqual(await load(who), { status: "none" }, who);
    // A view-as session (an admin's, so the session is the person viewed), even one viewing the lead or the reviewer.
    world.viewAs = true;
    try {
      for (const who of ["tess", "lloyd"]) assert.deepEqual(await load(who), { status: "none" }, `view-as ${who}`);
    } finally {
      world.viewAs = false;
    }
    // A programme of Autumn's combined form, an intake that is not there, and ids that are not ids.
    assert.deepEqual(await load("zach", { termId: ROUND, intakeId: AGI }), { status: "none" });
    assert.deepEqual(await load("claudia", { termId: ROUND, intakeId: AGI }), { status: "none" });
    assert.deepEqual(await load("zach", { intakeId: "no-such-intake" }), { status: "none" });
    assert.deepEqual(await load("zach", { intakeId: "a/b" }), { status: "none" });
    assert.equal(made.everything(), before, "reading wrote something");
    assert.equal(world.mail.length, 0);
  });

  test("a course people join by invitation has no offers: an admin and its own lead are told nothing", async () => {
    await seeded();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    for (const who of ["zach", "nadia"]) assert.deepEqual(await load(who, { intakeId: INTAKE_TWO }), { status: "none" }, who);
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.joinMode`]: "invitation" });
    for (const who of ["zach", "tess", "lloyd"]) assert.deepEqual(await load(who), { status: "none" }, who);
  });
});

// ---------------------------------------------------------------------------
// 3. What it says
// ---------------------------------------------------------------------------

describe("3. what the Offers view says", () => {
  test("every pill state and its line, from what the writers stored", async () => {
    await seeded();
    const { view } = await load("tess");
    const expect = {
      bea: [["Read", "Accepted", "Emailed, no answer", "Not emailed"], [null, null, "Reply by Tue 26 Jan", "Timings by Sat 6 Feb"]],
      ines: [["Read", "Accepted", "Emailed, no answer", "Not emailed"], [null, null, "Was due Fri 15 Jan", "Timings by Sat 6 Feb"]],
      cora: [["Read", "Accepted", "Accepted", "Not emailed"], [null, null, null, "Timings by Sat 6 Feb"]],
      dina: [["Read", "Accepted", "Declined", "Not emailed"], [null, null, "On Thu 14 Jan", null]],
      eli: [["Read", "Accepted", "Not emailed", "Not emailed"], [null, null, null, null]],
      omar: [["Read", "Waiting list", "Not emailed", "Not emailed"], [null, null, null, null]],
      tariq: [["Read", "Waiting list", "Not emailed", "Not emailed"], [null, null, null, null]],
      nina: [["Read", "Interview", "Not emailed", "Not emailed"], [null, "Thu 21 Jan, 3pm", null, null]],
      amara: [["Read", "Turned down", "Not emailed", "Not emailed"], [null, null, null, null]],
      dev: [["Not read", "None yet", "Not emailed", "Not emailed"], [null, null, null, null]],
      sofia: [["Read", "None yet", "Not emailed", "Not emailed"], [null, null, null, null]],
      hugo: [["Not read", "Turned down", "Not emailed", "Not emailed"], [null, null, null, null]],
      yusuf: [["Not read", "None yet", "Not emailed", "Not emailed"], [null, null, null, null]],
    };
    for (const [uid, [words, under]] of Object.entries(expect)) {
      const row = rowOf(view, uid);
      assert.deepEqual(pills(row), words, uid);
      assert.deepEqual(lines(row), under, uid);
    }
    // The tones: grey until it applies, amber while it waits on somebody, green when done, red when it ended.
    const tones = (uid) => Object.values(rowOf(view, uid).pills).map((pill) => pill.tone);
    assert.deepEqual(tones("ines"), ["success", "success", "warning", "neutral"]);
    assert.deepEqual(tones("dina"), ["success", "success", "danger", "neutral"]);
    assert.deepEqual(tones("nina"), ["success", "warning", "neutral", "neutral"]);
    assert.deepEqual(tones("amara"), ["success", "danger", "neutral", "neutral"]);
    assert.deepEqual(tones("dev"), ["neutral", "neutral", "neutral", "neutral"]);
    // Past the day to reply by is still amber, and its line is said strongly; no other line is.
    assert.equal(rowOf(view, "ines").pills.place.strong, true);
    assert.ok(view.rows.every((row) => Object.values(row.pills).every((pill) => pill.strong === (row.uid === "ines" && pill === row.pills.place))));
  });

  test("Timings by is the day each person's own place promised them: kept when the course's day moves after, and none for a second place", async () => {
    await seeded();
    // The course's day for its groups to go out moves after the places went: nobody was told the new day, so every
    // line keeps the day that person's email named.
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { groupsGoOutOn: "2027-02-07" });
    const moved = (await load("tess")).view;
    for (const uid of ["bea", "ines", "cora"]) assert.equal(rowOf(moved, uid).pills.group.line, "Timings by Sat 6 Feb", uid);
    // Somebody who gave their place back, or was never emailed one, has no line, whatever the day.
    for (const uid of ["dina", "eli", "omar"]) assert.equal(rowOf(moved, uid).pills.group.line, null, uid);
    // A place sent once the day had moved names the new day, to that person alone.
    assert.equal((await decide("omar", outcome("accept"), t(9))).ok, true);
    assert.equal((await send("omar", t(9))).ok, true);
    const after = (await load("tess")).view;
    assert.equal(rowOf(after, "omar").pills.group.line, "Timings by Sun 7 Feb");
    assert.equal(rowOf(after, "bea").pills.group.line, "Timings by Sat 6 Feb");
  });

  test("a second place named no day in its email, and keeps none: its Group pill has no line", async () => {
    made.reset(baseSeed());
    world.db.seed(appPath("bea", INTAKE_TWO), { ...sentApp("bea", PEOPLE.bea, t(1)), intakeId: INTAKE_TWO, result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } });
    assert.equal((await decide("bea", outcome("accept"))).ok, true);
    const sent = await sendLib.sendDecision(world.db, as("zach"), TERM, INTAKE, "bea", { message: "A second place, with our thanks." }, t(6));
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.kind, "second-place");
    assert.equal(world.db.read(appPath("bea")).result.groupsBy, undefined, "a second place keeps no day");
    for (const who of ["zach", "tess"]) {
      const row = rowOf((await load(who)).view, "bea");
      assert.deepEqual([row.pills.place.label, row.pills.group.label, row.pills.group.line], ["Emailed, no answer", "Not emailed", null], who);
    }
  });

  test("the line under each name", async () => {
    await seeded();
    const { view } = await load("tess");
    const said = Object.fromEntries(view.rows.map((row) => [row.uid, row.line]));
    assert.deepEqual(said, {
      bea: "Early decision, Mon 11 Jan",
      ines: "Early decision, Mon 11 Jan",
      cora: "Early decision, Sun 10 Jan",
      dina: "Early decision, Sun 10 Jan",
      eli: "In Ready to send",
      omar: "First on the waiting list",
      tariq: "Second on the waiting list",
      nina: "Invited Mon 11 Jan",
      amara: "Told Mon 11 Jan",
      dev: "Applied Thu 7 Jan",
      sofia: "Applied Wed 6 Jan",
      hugo: "Decided Mon 11 Jan, no email",
      yusuf: "Applied Wed 6 Jan",
    });
    assert.deepEqual([1, 2, 3, 10, 11, 12, 21, 22, 23, 101].map(wordsLib.onTheWaitingList), [
      "First on the waiting list", "Second on the waiting list", "Third on the waiting list", "Tenth on the waiting list",
      "11th on the waiting list", "12th on the waiting list", "21st on the waiting list", "22nd on the waiting list", "23rd on the waiting list", "101st on the waiting list",
    ]);
  });

  test("what needs you first: past the day, then waiting for an answer, then Ready to send, then an interview and the waiting list, then nothing decided, then accepted, then the rest", async () => {
    await seeded();
    const { view } = await load("tess");
    assert.deepEqual(view.rows.map((row) => row.uid), ["ines", "bea", "eli", "nina", "omar", "tariq", "sofia", "yusuf", "dev", "cora", "amara", "hugo", "dina"]);
    // Two past the day: the earliest due first. Two waiting: the earliest day to reply by first.
    world.db.poke(appPath("bea"), { "result.replyBy": "2027-01-13" });
    assert.deepEqual((await load("tess")).view.rows.slice(0, 2).map((row) => row.uid), ["bea", "ines"]);
    world.db.poke(appPath("bea"), { "result.replyBy": "2027-01-31" });
    world.db.poke(appPath("cora"), { reply: null, "result.replyBy": "2027-01-24" });
    assert.deepEqual((await load("tess")).view.rows.slice(0, 3).map((row) => row.uid), ["ines", "cora", "bea"]);
  });

  test("the head: who has not answered about their place, and the places left counting those ready to send; each variant", async () => {
    await seeded();
    // 24 places; Bea, Ines and Cora hold one (Dina gave hers back); Eli's waits in Ready to send.
    assert.equal((await load("tess")).view.head, "2 people haven’t answered about their place. 20 places are left, counting the 1 ready to send.");
    assert.equal(wordsLib.offersHead(1, { left: 1, ready: 0 }), "1 person hasn’t answered about their place. 1 place is left.");
    assert.equal(wordsLib.offersHead(0, { left: 0, ready: 2 }), "Nobody has a place waiting for their answer. No places are left, counting the 2 ready to send.");
    assert.equal(wordsLib.offersHead(3, { left: -1, ready: 1 }), "3 people haven’t answered about their place. 1 more place is offered than there are, counting the 1 ready to send.");
    assert.equal(wordsLib.offersHead(3, { left: -2, ready: 0 }), "3 people haven’t answered about their place. 2 more places are offered than there are.");
    // No number of places set: the first sentence alone.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.places`]: null });
    assert.equal((await load("tess")).view.head, "2 people haven’t answered about their place.");
  });

  test("the head's count of the places waiting in Ready to send leaves out the reader's own application, as the row of views does", async () => {
    await seeded();
    // An admin decides the lead's own application as a place, not yet sent.
    assert.equal((await storeLib.changeDecision(world.db, as("zach"), TERM, INTAKE, "tess", outcome("accept"), t(4))).ok, true);
    // The lead: Eli's place alone, as their own Ready to send and its number in the row count it.
    // CHANGED ON PURPOSE (December 2026): the places left are one number for every reader, the lead's own place waiting
    // counted (it was 20 for the lead and 19 for an admin); only the number said ready to send is the reader's own.
    const lead = (await load("tess")).view;
    assert.equal(lead.head, "2 people haven’t answered about their place. 19 places are left, counting the 1 ready to send.");
    assert.equal(lead.counts.ready, 1);
    // An admin: Eli's and the lead's.
    const admin = (await load("zach")).view;
    assert.equal(admin.head, "2 people haven’t answered about their place. 19 places are left, counting the 2 ready to send.");
    assert.equal(admin.counts.ready, 2);
  });

  test("the filters list each pill's states, every row's state is one of them, and the search looks at names alone", async () => {
    await seeded();
    const { view } = await load("tess");
    assert.deepEqual(
      view.filters.map((filter) => [filter.label, filter.options.map((option) => option.label)]),
      [
        ["Course review", ["Not read", "Read"]],
        ["Decision", ["None yet", "Waiting list", "Interview", "Accepted", "Turned down"]],
        // A place staff ended (taken off the course, or recorded as having left it) is a state of its own: see
        // `tests/intake-take-off.test.mjs`, section 10.
        // CHANGED ON PURPOSE (December 2026): an offer withdrawn before it was answered is a state of the Place pill.
        ["Place", ["Not emailed", "Emailed, no answer", "Accepted", "Declined", "Withdrawn", "Left", "Taken off"]],
        // CHANGED ON PURPOSE (December 2026): a group told by the email that takes an answer and not answered, and a
        // group told with no answer asked, are states of the Group pill: see `tests/intake-group-email.test.mjs`.
        // CHANGED ON PURPOSE (December 2026): an open ask for a different group is the Group pill's fourth state.
        ["Group", ["Not emailed", "Emailed, no answer", "Accepted", "Asked to move"]],
      ],
    );
    for (const filter of view.filters) {
      for (const row of view.rows) assert.ok(filter.options.some((option) => option.value === row.pills[filter.key].state), `${row.uid} ${filter.key}`);
    }
    const shown = (chosen, search = "") => view.rows.filter((row) => filterLib.offerRowShows(row, { ...filterLib.NOTHING_CHOSEN, ...chosen }, search)).map((row) => row.uid);
    assert.equal(shown({}).length, view.rows.length);
    assert.deepEqual(shown({ review: "not-read" }), ["yusuf", "dev", "hugo"]);
    assert.deepEqual(shown({ decision: "waiting-list" }), ["omar", "tariq"]);
    assert.deepEqual(shown({ decision: "accepted", place: "emailed" }), ["ines", "bea"]);
    assert.deepEqual(shown({ place: "declined" }), ["dina"]);
    assert.deepEqual(shown({ group: "not-told" }).length, view.rows.length);
    assert.deepEqual(shown({}, "  LIND "), ["bea"]);
    assert.deepEqual(shown({ decision: "none" }, "dev"), ["dev"]);
    // Names alone: an address or an answer finds nobody.
    assert.deepEqual(shown({}, "example.com"), []);
    assert.deepEqual(shown({}, "something"), []);
  });

  test("the waiting list under the table: in its order, how often each was read and their average, and the way to their application", async () => {
    await seeded();
    const { view } = await load("tess");
    const base = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;
    assert.deepEqual(view.waiting, [
      { uid: "omar", name: "Omar Haddad", position: 1, read: "Read once, average 4.0.", href: `${base}/review/applications/omar` },
      { uid: "tariq", name: "Tariq Mensah", position: 2, read: "Read twice, average 3.5.", href: `${base}/review/applications/tariq` },
    ]);
    assert.deepEqual([wordsLib.readAndAverage(0, null), wordsLib.readAndAverage(1, null), wordsLib.readAndAverage(3, "2.7"), wordsLib.readAndAverage(5, "3.0")], [
      "Not read yet.", "Read once, not scored.", "Read three times, average 2.7.", "Read 5 times, average 3.0.",
    ]);
    // Offered a place from it: off the list, and the next moves up.
    assert.equal((await decide("omar", outcome("accept"), t(9))).ok, true);
    assert.equal((await send("omar", t(9))).ok, true);
    const after = (await load("tess")).view;
    assert.deepEqual(after.waiting.map((row) => [row.uid, row.position]), [["tariq", 1]]);
    assert.equal(rowOf(after, "tariq").line, "First on the waiting list");
  });

  test("no address anywhere in what it hands on, for the lead and an admin", async () => {
    await seeded();
    for (const who of ["tess", "zach"]) {
      const text = JSON.stringify((await load(who)).view);
      assert.doesNotMatch(text, /@/, who);
      assert.doesNotMatch(text, /something|Come and talk to us|Ask about their week|Room B12/, `${who}: an answer, a message, a reason or a place`);
    }
  });

  test("the row of views' numbers come with it: To review while the intake takes applications, and Ready to send as its page counts it", async () => {
    await seeded();
    const { view } = await load("tess");
    const ready = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.ready.length;
    assert.equal(ready, 1);
    assert.equal(view.counts.ready, ready);
    // Dev and Yusuf still to be read or decided, the lead's own application aside.
    assert.equal(view.counts.toReview, 2);
    // CHANGED ON PURPOSE (December 2026): the Offers view carries its own number too, how many lines its Needs you has,
    // worked out on this page alone; the other pages' counts are the two they were.
    const { offers: offersCount, ...two } = view.counts;
    assert.equal(offersCount, view.chase.lines.length > 0 ? view.chase.lines.length : null);
    assert.deepEqual(await countsLib.readApplicationsCounts(world.db, as("tess"), TERM, INTAKE, {}, NOW), two);
    assert.deepEqual(await countsLib.readApplicationsCounts(world.db, as("tess"), TERM, INTAKE, { ready }, NOW), two);
    // Its reviewer, and anybody else, is handed no numbers.
    for (const who of ["lloyd", "nadia", "bea"]) assert.equal(await countsLib.readApplicationsCounts(world.db, as(who), TERM, INTAKE, {}, NOW), null, who);
    // Once applications are switched off, To review is not counted, as the menu does not count it.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "closed" });
    assert.equal((await load("tess")).view.counts.toReview, null);
  });

  test("one load reads the intake once: what it reads for an intake of sixty applications", async (context) => {
    await seeded();
    for (let n = 0; n < 60 - Object.keys(PEOPLE).length - 1; n += 1) {
      const uid = `extra${String(n).padStart(2, "0")}`;
      world.db.seed(appPath(uid), sentApp(uid, `Extra Person ${n}`, t(1)));
    }
    // To review is the menu's copy, kept for a minute per reader and intake: kept here as the menu leaves it.
    keptStandIn.keep(true);
    context.after(() => keptStandIn.keep(false));
    const kept = await load("zach");
    const before = world.db.stats.reads;
    const answer = await load("zach");
    const reads = world.db.stats.reads - before;
    assert.equal(answer.status, "ok");
    assert.equal(answer.view.rows.length, 60);
    assert.deepEqual(answer.view.counts, kept.view.counts);
    assert.deepEqual(keptStandIn.asked.at(-1), { name: "intake-waiting-for-reader", args: [{ uid: "zach", role: "admin", suRecognised: as("zach").suRecognised === true }, TERM, INTAKE] });
    // Read operations, each a document or a query: the term asked twice before anything else (is it joined by
    // invitation; the caller's role), then one read of the intake (its term, its question sets, its run, its
    // settings, and one query each for its applications, reviews, decisions and the term's rankings), and the saved
    // answers of the one started application. To review is the kept copy, so it reads nothing here. None of them
    // grows with the number of applications. A change here is a change to what one load costs: say why.
    // CHANGED ON PURPOSE (December 2026): 12 became 11. The run's day for its groups to go out is no longer read: the
    // Group pill says the day each person's own place promised them, which their result keeps. To review was worked
    // out over the load's own read, and is now the menu's kept copy.
    // CHANGED ON PURPOSE (December 2026), for Needs you: one more document for each person whose offer waits for
    // their answer (their chase record, read by id: two here, Bea and Ines), and ONE range read of the email log over
    // 72 hours, because somebody could be reminded. Names are read only for somebody who chased or withdrew an offer:
    // nobody here. These grow with the offers waiting for an answer, never with the applications.
    // CHANGED ON PURPOSE (December 2026): and one more document for each person who could be reminded (their account,
    // read by id, so an email to any address it has on file counts as their last email). Still never the applications.
    // CHANGED ON PURPOSE (December 2026), for the Group pill: one more document for each person holding their place
    // (their seat on the course, read by id), and their groups by id only once a seat is told: nobody here is. These
    // grow with the places held, never with the applications.
    // CHANGED ON PURPOSE (December 2026), for asks for a different group: one query of the run's requests of the move
    // kind, read once whoever holds a place (their seats by id only when one of them has an ask: nobody here does).
    const waiting = answer.view.rows.filter((row) => row.pills.place.state === "emailed").length;
    const holding = answer.view.rows.filter((row) => row.pills.place.state === "accepted").length;
    assert.equal(waiting, 2);
    assert.equal(reads, 11 + waiting + waiting + 1 + holding + 1);
  });
});

// ---------------------------------------------------------------------------
// 4. The page, drawn
// ---------------------------------------------------------------------------

const textOf = (html) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

async function draw(who, params = { roundId: TERM, programmeId: INTAKE }) {
  world.user = who ? { ...made.sessionOf(who), admissionsReviewer: true } : null;
  try {
    const html = renderToStaticMarkup(await OffersPage({ params: Promise.resolve(params) }));
    return { html, text: textOf(html), to: null };
  } catch (err) {
    if (err?.message === "NEXT_REDIRECT") return { html: "", text: "", to: err.to };
    throw err;
  }
}

describe("4. the page, drawn", () => {
  test("for the lead: the row of views with Offers on screen, the head, the filters, the table and the waiting list, in their words", async () => {
    await seeded();
    const { html, text } = await draw("tess");
    const base = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;
    // The row of views, Offers on screen, with To review's and Ready to send's numbers.
    const row = /<nav[^>]*aria-label="Views"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
    // CHANGED ON PURPOSE (December 2026): Offers carries how many lines its Needs you has.
    const needs = (await load("tess")).view.chase.lines.length;
    assert.ok(needs > 0);
    assert.equal(textOf(row), `To review 2 All applications Ready to send 1 Offers ${needs} Email by stage Questions`);
    assert.match(row, new RegExp(`<a href="${base}/offers"[^>]*aria-current="page"[^>]*>Offers<span class="count">${needs}</span></a>`));
    for (const words of [
      "Where everybody stands",
      "2 people haven’t answered about their place. 20 places are left, counting the 1 ready to send.",
      "Find a person",
      "Course review Any Not read Read",
      "Decision Any None yet Waiting list Interview Accepted Turned down",
      "Place Any Not emailed Emailed, no answer Accepted Declined",
      "Group Any Not emailed",
      "Name Course review Decision Place Group",
      "Ines Carvalho Early decision, Mon 11 Jan Course review Read Decision Accepted Place Emailed, no answer Was due Fri 15 Jan Group Not emailed Timings by Sat 6 Feb",
      "Nina Petrova Invited Mon 11 Jan Course review Read Decision Interview Thu 21 Jan, 3pm Place Not emailed Group Not emailed",
      "Showing 13 of 13, what needs you first. Applicants never see this.",
      "Waiting list 2 Each has been emailed to say so. Offer a place from here by hand, when there’s one to give.",
      "Omar Haddad Read once, average 4.0. Invite to interview : Omar Haddad Offer a place : Omar Haddad",
      "Tariq Mensah Read twice, average 3.5.",
    ]) {
      assert.ok(text.includes(words), `the page lacks: ${words}`);
    }
    // Every name opens that person's application; nothing else of the hub is linked but the row of views.
    assert.match(html, new RegExp(`<a href="${base}/review/applications/ines"[^>]*>Ines Carvalho</a>`));
    assert.ok(!text.includes("Show more"), "every row is drawn");
    // Nothing the lead may not read: no address, no answer, no reason, no score but the waiting list's average.
    assert.doesNotMatch(html, /@|something|Ask about their week|Room B12/);
    assert.ok(!/—|–/.test(text), "no dash");
  });

  test("past the first page: Show more, and how many are shown of how many", async () => {
    await seeded();
    for (let n = 0; n < 20; n += 1) world.db.seed(appPath(`extra${n}`), sentApp(`extra${n}`, `Extra Person ${n}`, t(1)));
    const { text } = await draw("zach");
    assert.ok(text.includes("Showing 25 of 34, what needs you first. Applicants never see this."), text.slice(-400));
    assert.ok(text.includes("Show more"));
  });

  test("its reviewer is sent to Review in the words of the pages that are not theirs; everybody else is told there is no programme here", async () => {
    await seeded();
    const reviewer = await draw("lloyd");
    assert.ok(reviewer.text.includes("Offers are for the lead and admins This course’s lead and admins decide its applications and follow each offer. You can still read the applications."), reviewer.text);
    assert.match(reviewer.html, new RegExp(`href="/admin/admissions/forms/${TERM}/programmes/${INTAKE}/review"[^>]*>Go to Review<`));
    assert.doesNotMatch(reviewer.text, /Where everybody stands|Bea|Omar/);
    for (const who of ["nadia", "claudia"]) {
      const drawn = await draw(who);
      assert.ok(drawn.text.includes("There is no programme here"), who);
      assert.doesNotMatch(drawn.text, /Bea|Omar/, who);
    }
    // A programme of Autumn's combined form: an admin and its own lead alike.
    for (const who of ["zach", "claudia"]) assert.ok((await draw(who, { roundId: ROUND, programmeId: AGI })).text.includes("There is no programme here"), who);
    // A view-as session viewing the lead.
    world.viewAs = true;
    try {
      assert.ok((await draw("tess")).text.includes("There is no programme here"));
    } finally {
      world.viewAs = false;
    }
    // Signed out, and a member: the admissions tree sends them away before anything is read.
    assert.equal((await draw(null)).to, "/dashboard");
    assert.equal((await draw("bea")).to, "/dashboard");
  });
});

// ---------------------------------------------------------------------------
// 5. What the offer step's review left
// ---------------------------------------------------------------------------

describe("5. what the offer step's review left", () => {
  const deliver = (actor, uid, sent) => sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, uid, sent.value);
  const resend = (actor, uid, at) => resendLib.resendDecisionEmail(world.db, as(actor), TERM, INTAKE, uid, at);
  const decisionPath = (uid, intakeId = INTAKE) => `intakeDecisions/${TERM}__${intakeId}__${uid}`;
  const drawn = (at) => renderToStaticMarkup(world.mail[at].react).replace(/&#x27;/g, "’").replace(/&amp;/g, "&");

  /** Bea's place, decided and sent asking for an answer by Tue 26 Jan, its email delivered as `fate` says. */
  async function placeSent(fate) {
    made.reset(baseSeed());
    assert.equal((await decide("bea", outcome("accept"))).ok, true);
    const sent = await send("bea", t(6));
    assert.equal(sent.ok, true, JSON.stringify(sent));
    world.mailFate = () => fate;
    const delivery = await deliver("tess", "bea", sent);
    world.mailFate = null;
    world.mail.length = 0;
    return delivery;
  }

  test("a mail call that throws lets its claim go and marks the marker, and the email goes again with the days it was sent with", async () => {
    const delivery = await placeSent("fail");
    assert.deepEqual(delivery, { emailed: false, why: "the mail service refused it" });
    const marker = world.db.read(decisionPath("bea")).emails.s0_0;
    assert.equal(marker.claimedAt, undefined, "the claim is let go, so it can be sent again");
    assert.ok(marker.threwAt, "and the marker says the email may have gone");
    // Ready to send still lists it, with its button.
    const row = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent.find((each) => each.uid === "bea");
    assert.deepEqual([row.kindLabel, row.notTheirs], ["Accepted", null]);
    // The intake's day to reply by moves; the email goes again asking for the day it was sent with.
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-01-23" });
    const entry = world.db.read(decisionPath("bea")).sent[0];
    const again = await resend("tess", "bea", t(8));
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(again.value.emailed, true);
    assert.ok(drawn(0).includes("Please answer by Tue 26 Jan."), "the day it was sent with");
    assert.ok(!drawn(0).includes("23 Jan"), "never today's day");
    assert.deepEqual(world.db.read(decisionPath("bea")).sent[0], entry, "the send's entry is as it was");
    assert.equal(world.db.read(appPath("bea")).result.replyBy, "2027-01-26");
  });

  test("an address the mail service answered for (suppressed) told them nothing: the email goes with today's day, and that day is kept", async () => {
    const delivery = await placeSent("suppressed");
    assert.equal(delivery.emailed, false);
    const marker = world.db.read(decisionPath("bea")).emails.s0_0;
    assert.equal(marker.threwAt, undefined, "nothing threw");
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-01-23" });
    assert.equal((await resend("tess", "bea", t(8))).ok, true);
    assert.ok(drawn(0).includes("Please answer by Sat 23 Jan."));
    assert.equal(world.db.read(appPath("bea")).result.replyBy, "2027-01-23");
  });

  test("a place answered on the person's page is not emailed again, readable answer or not, and Ready to send says so in place of its button", async () => {
    for (const reply of [{ answer: "coming", at: t(7), reason: "" }, { answer: "cannot", at: t(7), reason: "" }, { answer: "a word nobody wrote" }]) {
      await placeSent("suppressed");
      world.db.poke(appPath("bea"), { reply });
      const before = made.everything();
      for (const who of ["tess", "zach"]) {
        const refused = await resend(who, "bea", t(8));
        assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, "They have already answered about this place on their page, so its email is not sent again."], `${who} ${JSON.stringify(reply)}`);
      }
      assert.equal(made.everything(), before);
      assert.equal(world.mail.length, 0);
      // CHANGED ON PURPOSE (December 2026): an answer this build cannot read is held here too. Ready to send asks the
      // stored reply as the resend asks it, so it never offers a button the resend then refuses.
      const row = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent.find((each) => each.uid === "bea");
      assert.equal(row.notTheirs, modelLib.ANSWERED_NO_RESEND, JSON.stringify(reply));
    }
  });

  test("a second place's email goes again only from an admin; Ready to send gives the intake's lead the second place's sentence", async () => {
    made.reset(baseSeed());
    world.db.seed(appPath("bea", INTAKE_TWO), { ...sentApp("bea", PEOPLE.bea, t(1)), intakeId: INTAKE_TWO, result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } });
    assert.equal((await decide("bea", outcome("accept"))).ok, true);
    const sent = await sendLib.sendDecision(world.db, as("zach"), TERM, INTAKE, "bea", { message: "A second place, with our thanks." }, t(6));
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.kind, "second-place");
    world.mailFate = () => "suppressed";
    await deliver("zach", "bea", sent);
    world.mailFate = null;
    world.mail.length = 0;
    const words = modelLib.SECOND_PLACE_ADMIN_ONLY;
    const rowFor = async (who) => (await readLib.readReadyToSend(world.db, as(who), TERM, INTAKE)).value.emailNotSent.find((each) => each.uid === "bea");
    assert.equal((await rowFor("tess")).notTheirs, words);
    assert.equal((await rowFor("zach")).notTheirs, null);
    const before = made.everything();
    const lead = await resend("tess", "bea", t(8));
    assert.deepEqual([lead.ok, lead.status, lead.error], [false, 403, words]);
    assert.equal(made.everything(), before);
    assert.equal(world.mail.length, 0);
    const admin = await resend("zach", "bea", t(8));
    assert.equal(admin.ok, true, JSON.stringify(admin));
    assert.equal(world.mail.length, 1);
    assert.ok(drawn(0).includes("A second place, with our thanks."));
  });

  test("a kept copy at its limits: the decider's words and the intake's paragraph at their longest stay within a stated size per send", async () => {
    for (const [letter, ceiling] of [["a", 12 * 1024], ["é", 20 * 1024]]) {
      made.reset(baseSeed());
      const wording = { subject: `${letter.repeat(100)} [course]`.slice(0, 120), body: letter.repeat(4000) };
      const settings = testedSettings("2027-01-26");
      settings.outcomeWording = { accept: wording };
      settings.emailTests.accept = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint("accept", { outcomeWording: { accept: wording } }) };
      world.db.seed(settingsPath(INTAKE), settings);
      const message = letter.repeat(4000);
      assert.equal((await storeLib.changeDecision(world.db, as("tess"), TERM, INTAKE, "bea", { kind: "decide", outcome: "accept", message, suggestedIntakeId: null }, t(4))).ok, true);
      const sent = await send("bea", t(6));
      assert.equal(sent.ok, true, JSON.stringify(sent));
      const entry = world.db.read(decisionPath("bea")).sent[0];
      assert.ok(entry.text.includes(message.slice(0, 200)), "the decider's words are in the copy");
      const bytes = Buffer.byteLength(JSON.stringify(entry), "utf8");
      // Twelve sends at this size stay far under a document's 1 MiB.
      assert.ok(bytes <= ceiling, `${letter}: one send's entry is ${bytes} bytes, over ${ceiling}`);
      assert.ok(bytes * 12 < 512 * 1024);
    }
  });

  test("the invited course's sentence names an admin alone, as the only one who can send it from here", async () => {
    assert.equal(modelLib.ONLY_THE_INVITED_COURSES_DECIDERS, "That course is by invitation, and only an admin or its own lead can invite somebody to it. Ask an admin to send this one.");
  });

  test("the Groups tab's day groups go out says who was promised it, as the intake's Settings does, from the same count", async () => {
    await seeded();
    // Bea, Ines, Cora and Dina were each promised Sat 6 Feb; Dina gave hers back and is still counted, as Settings counts.
    const setUpLib = await lib("applications", "intakes", "setUp", "model.ts");
    const holders = Object.keys(PEOPLE).map((uid) => world.db.read(appPath(uid))).map((app) => ({ result: app.result ? { outcome: app.result.outcome, groupsBy: app.result.groupsBy ?? null } : null }));
    assert.equal(setUpLib.promisedTheDayCount(holders, "2027-02-06"), 4);
    assert.equal(setUpLib.promisedTheDayCount(holders, "2027-02-07"), 0);
    assert.equal(setUpLib.promisedTheDayCount(holders, null), 0);
    const Page = (await loadTs(join(HUB, "groups", "sessions", "page.tsx"))).default;
    const drawAs = async (who) => {
      world.user = { ...made.sessionOf(who), admissionsReviewer: true };
      world.course = true;
      try {
        return textOf(renderToStaticMarkup(await Page({ params: Promise.resolve({ roundId: TERM, programmeId: INTAKE }), searchParams: Promise.resolve({}) })));
      } finally {
        world.course = false;
      }
    };
    for (const who of ["tess", "zach"]) {
      assert.ok((await drawAs(who)).includes("4 people were promised their group by Sat 6 Feb. Changing this does not tell them."), who);
    }
    // The day moved: nobody was promised the day stored now, and nothing is said.
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { groupsGoOutOn: "2027-02-07" });
    assert.ok(!(await drawAs("tess")).includes("were promised their group"));
  });
});
