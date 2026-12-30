/**
 * A PLACE OFFERED BEFORE THE GROUPS ARE MADE, AND THE PERSON'S ANSWER (run via
 * `npm test`).
 *
 * The deciding package, its routes, the person's reply route and their own
 * page's reader run for real against a small in-memory Firestore holding
 * Spring 2027's AGI Strategy intake, with the mail door recording what it is
 * handed and sending nothing. Held here, as the intake's lead AND an admin,
 * and for the person as a member AND a pending account:
 *
 * 1. THE DAY TO REPLY BY: set on the intake (a lead or an admin, never a day
 *    gone, cleared too, a reviewer refused); copied at each send of a place
 *    onto the person's result and onto that send's entry, and on neither when
 *    none is set; an invitation carries none; a change later leaves a place
 *    already sent as it was; a place sent before places carried a day reads
 *    with none.
 * 2. OFFER AND SEND NOW decides and sends a place in one press, with every
 *    check a send has, each a refusal that writes nothing: the test, the
 *    places and "Send anyway?", the decider's own application, a second place
 *    for a lead and for an admin with no message, after something final, after
 *    an interview not yet met, the day to reply by gone. Send from Ready to
 *    send meets the same refusals.
 * 3. HELD ALONGSIDE: the one function every second-place decision asks, its
 *    answer today, and each of its callers asking it.
 * 4. THE PROMISE: with no day for the groups to go out, or one gone, no place
 *    is sent; the sentence says to set it and where.
 * 5. THE EMAIL, exactly, with and without a day to reply by; its two choices
 *    only open the person's page, and opening the page writes nothing.
 * 6. THE PERSON'S ANSWER through the reply route: as the person, as another
 *    person, signed out, in a view-as session; no seat is made; a second
 *    press, two tabs, an answer after the offer was reversed, and one after
 *    the day to reply by.
 * 7. WHAT STAFF READ: the decide panel's place block and a sent place's day;
 *    "Read the email" for the lead and an admin, and nobody else.
 * 8. THE EARLY ROUND, named for the deciders once the deadline has passed.
 * 9. AN OFFERED PERSON IS ON PEOPLE AT ONCE, as Offered, with their day.
 * 10. WHERE A PLACE AND A GROUP STAND, the two pure answers.
 * 11. READY TO SEND OFFERS ONLY WHAT ITS SEND ALLOWS: a suggestion that invites
 *    somebody to a course the caller does not lead has no Send.
 * 12. SENDING A PLACE'S EMAIL AGAIN never tells somebody a day that has passed
 *    or days they were not told: an email that may have reached them goes
 *    with the days stored on its send, refused once one has passed; one that
 *    told them nothing goes with a first send's days, which are then stored.
 *    An invitation's email is sent again only by whoever may invite there.
 * 13. A PLACE KEEPS ITS EMAIL AS IT WENT: the subject and plain-text part the
 *    mail door was handed, small, and nothing else added; "Read the email"
 *    shows that whatever the words become, and an older place today's words
 *    under the line that says so.
 * 14. THE DAY A PERSON WAS PROMISED: their own page says the day their place
 *    promised; the refusal once that day has passed sends nobody to move it.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@react-email/render";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KEY = "__intakeOfferNow";
const made = makeWorld(KEY, [
  // A view-as session is refused with a real response, as the route's own gate hands back.
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      `  return globalThis[${JSON.stringify(KEY)}].viewAs ? globalThis.__intakeOfferNowNR.json({ error: "view-as" }, { status: 403 }) : null;\n` +
      "}\n" +
      `export async function getImpersonator() { return globalThis[${JSON.stringify(KEY)}].viewAs ? { actorUid: 'zach', actorName: 'Zach' } : null; }\n` +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  // Each test starts the limiter afresh: the suite sends far more than one person would.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeOfferNowHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, call, everything, formRoute, lib } = made;

const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const readLib = await lib("applications", "intakes", "decide", "read.ts");
const inviteLib = await lib("applications", "intakes", "decide", "invite.ts");
const interviewLib = await lib("applications", "intakes", "decide", "interview.ts");
const reverseLib = await lib("applications", "intakes", "decide", "reverse.ts");
const sendAllLib = await lib("applications", "intakes", "decide", "sendAll.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const wordsLib = await lib("applications", "intakes", "decide", "words.ts");
const modelLib = await lib("applications", "intakes", "decide", "model.ts");
const standsLib = await lib("applications", "intakes", "decide", "offerStands.ts");
const daysLib = await lib("applications", "intakes", "apply", "offerDays.ts");
const outcomeLib = await lib("applications", "intakes", "apply", "outcome.ts");
const mineLib = await lib("applications", "intakes", "apply", "mine.ts");
const alongsideLib = await lib("applications", "intakes", "heldAlongside.ts");
const earlyLib = await lib("applications", "intakes", "review", "earlyRound.ts");
const earlyWords = await lib("applications", "intakes", "review", "earlyRoundWords.ts");
const everybodyLib = await lib("applications", "intakes", "everybody", "load.ts");
const resendLib = await lib("applications", "intakes", "decide", "resend.ts");
const setUpLib = await lib("applications", "intakes", "setUp", "load.ts");
const setUpWords = await lib("applications", "intakes", "setUp", "model.ts");
const email = await lib("email", "intakeOutcome.ts");

const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");
const sendRoute = await formRoute("programmes", "[programmeId]", "decide", "send");
const sendAllRoute = await formRoute("programmes", "[programmeId]", "decide", "send-all");
const readyRoute = await formRoute("programmes", "[programmeId]", "decide", "ready");
const previewRoute = await formRoute("programmes", "[programmeId]", "decide", "preview");
const panelRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const replyRoute = await formRoute("intakes", "[intakeId]", "application", "reply");
const resendRoute = await formRoute("programmes", "[programmeId]", "decide", "resend");

{
  // The route kit's own response class, for the view-as stub above.
  world.user = null;
  const probe = await replyRoute.POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeOfferNowNR = probe?.constructor;
}

for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"]]) CAST[uid] = session(uid, "member", false, name);
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");
// SU-recognised committee with no role on this term.
CAST.yusuf = CAST.yusuf ?? session("yusuf", "committee", true, "Yusuf Demir");
// Somebody who runs a group of the intake's own run and decides nothing.
CAST.rahul ??= session("rahul", "member", false, "Rahul Mehta");

const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", wen: "Wen Zhao" };
const DAY = 24 * 60 * 60 * 1000;
/** The suite's own days: decisions made and sent in late January, the course starting in February. */
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const NOW = t(5); // Sun 17 Jan
const TODAY = "2027-01-17";
const REPLY_BY = "2027-01-22";
/** A day to reply by far ahead of the machine's clock, for the routes, which read it. */
const REPLY_LATER = "2099-01-21";
const P = () => ({ roundId: TERM, programmeId: INTAKE });
const decisionPath = (uid, intakeId = INTAKE) => `intakeDecisions/${TERM}__${intakeId}__${uid}`;
const runPath = (runId = RUN.agiSpring) => `courseRuns/${runId}`;
const SPRING_GROUP = "agi-strategy-spring-2027__grp00021";
const seatPath = (uid, runId = RUN.agiSpring) => `courseEnrolments/${runId}__${uid}`;
const rowPath = (uid, runId = RUN.agiSpring) => `courseApplications/${runId}__${uid}`;
const as = (uid) => CAST[uid];

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } },
  sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});

/** Every kind tested to somebody's own address, as the wording stands. */
function testedSettings(intakeId = INTAKE, kinds = wordsLib.OUTCOME_EMAIL_KINDS) {
  const emailTests = {};
  for (const kind of kinds) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

/** Spring 2027 with sent applications, every email tested, the run under way and its groups' day set. */
function seed({ replyBy = null, groupsOut = GROUPS_OUT, apps = ["bea", "ines", "cora"], tested = true, places = 24, over = {} } = {}) {
  const base = applySeed({ intake: { places, week1: "2027-02-15" } });
  for (const uid of apps) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = { ...(tested ? testedSettings() : testedSettings(INTAKE, [])), ...(replyBy ? { offerReplyBy: replyBy } : {}) };
  base[settingsPath(INTAKE_TWO)] = testedSettings(INTAKE_TWO);
  for (const uid of ["cora", "dina", "yusuf", "rahul"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[runPath()] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", ...(groupsOut ? { groupsGoOutOn: groupsOut } : {}) });
  base[`courseGroups/${SPRING_GROUP}`] = groupDoc({ runId: RUN.agiSpring, name: "Group A", facilitatorUids: ["rahul"] });
  base[runPath(RUN_TWO)] = { ...base[runPath(RUN_TWO)], status: "running", groupsGoOutOn: GROUPS_OUT };
  return { ...base, ...over };
}
const fresh = (options) => {
  globalThis.__intakeOfferNowHits?.clear();
  return reset(seed(options));
};

const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const decide = (actor, uid, change = accept, now = t(5)) => storeLib.changeDecision(world.db, as(actor), TERM, INTAKE, uid, change, now);
const send = (actor, uid, input = {}, now = NOW) => sendLib.sendDecision(world.db, as(actor), TERM, INTAKE, uid, { message: "", ...input }, now);
const offerNow = (actor, uid, input = {}, now = NOW) => send(actor, uid, { offerNow: true, ...input }, now);
const deliver = (actor, uid, sent) => sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, uid, sent.value);
const reply = (who, body, extra = {}) => call(who, replyRoute.POST, { roundId: TERM, intakeId: INTAKE }, { body, ...extra });

// ---------------------------------------------------------------------------
// 1. The day to reply by
// ---------------------------------------------------------------------------

describe("1. the day to reply by", () => {
  test("a lead and an admin set it on the intake, clear it, and never to a day gone; a reviewer and a member cannot", async () => {
    fresh();
    const put = (who, body, extra) => call(who, intakeRoute.PUT, P(), { body, ...extra });
    assert.equal((await put("tess", { offerReplyBy: REPLY_LATER })).status, 200);
    assert.equal(world.db.read(settingsPath(INTAKE)).offerReplyBy, REPLY_LATER);
    assert.equal((await put("zach", { offerReplyBy: null })).status, 200);
    assert.equal(world.db.read(settingsPath(INTAKE)).offerReplyBy, null);
    const gone = await put("tess", { offerReplyBy: "2020-01-01" });
    assert.deepEqual([gone.status, gone.body.error], [400, "Choose a day to reply by that is today or later."]);
    assert.equal((await put("tess", { offerReplyBy: "not a day" })).status, 400);
    for (const who of ["lloyd", "nadia", "bea", null]) {
      const before = everything();
      const refused = await put(who, { offerReplyBy: REPLY_LATER });
      assert.ok([401, 403].includes(refused.status), `${who}: ${refused.status}`);
      assert.equal(everything(), before, `${who} wrote nothing`);
    }
    assert.equal((await put("tess", { offerReplyBy: REPLY_LATER }, { viewAs: true })).status, 403, "a view-as session");
  });

  test("a place copies it onto the result and onto that send's entry; with none set, onto neither", async () => {
    fresh({ replyBy: REPLY_BY });
    await decide("tess", "bea");
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(world.db.read(appPath("bea")).result.replyBy, REPLY_BY);
    assert.equal(world.db.read(decisionPath("bea")).sent[0].replyBy, REPLY_BY);
    // The setting changes: the place already sent keeps its day.
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-01-30" });
    assert.equal(world.db.read(appPath("bea")).result.replyBy, REPLY_BY);
    // A place sent with none set carries none.
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: null });
    await decide("tess", "ines");
    assert.equal((await send("tess", "ines")).ok, true);
    assert.equal("replyBy" in world.db.read(appPath("ines")).result, false);
    assert.equal("replyBy" in world.db.read(decisionPath("ines")).sent[0], false);
  });

  test("an invitation carries none, and a place sent before places carried a day reads with none", async () => {
    fresh({ replyBy: REPLY_BY });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    const invited = await inviteLib.inviteToIntake(world.db, as("nadia"), TERM, INTAKE_TWO, "dina", t(5));
    assert.equal(invited.ok, true, JSON.stringify(invited));
    assert.equal("replyBy" in world.db.read(appPath("dina", INTAKE_TWO)).result, false);
    const older = outcomeLib.readResult({ outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null });
    assert.equal(older.replyBy, null);
    assert.equal(outcomeLib.readResult({ outcome: "accept", sentAt: t(2), message: "", replyBy: "27 Jan" }).replyBy, null, "only a real day is read");
    assert.equal(outcomeLib.readResult({ outcome: "interview", sentAt: t(2), message: "", replyBy: REPLY_BY }).replyBy, null, "only a place has one");
  });

  test("a day to reply by already gone refuses the send, which writes nothing", async () => {
    fresh({ replyBy: "2027-01-10" });
    await decide("tess", "bea");
    const before = everything();
    const refused = await send("tess", "bea");
    assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, modelLib.replyByGone("Sun 10 Jan")]);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 2. Offer and send now
// ---------------------------------------------------------------------------

describe("2. offer and send now", () => {
  test("decides and sends a place in one press, for the lead and for an admin, and emails once", async () => {
    for (const actor of ["tess", "zach"]) {
      fresh({ replyBy: REPLY_BY });
      const sent = await offerNow(actor, "bea");
      assert.equal(sent.ok, true, JSON.stringify(sent));
      const decision = world.db.read(decisionPath("bea"));
      assert.equal(decision.outcome, "accept");
      assert.equal(decision.decidedByUid, actor);
      assert.equal(decision.sentByUid, actor);
      assert.equal(decision.sent.length, 1);
      assert.deepEqual([decision.sent[0].outcome, decision.sent[0].groupsBy, decision.sent[0].week1], ["accept", GROUPS_OUT, "2027-02-15"]);
      assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
      assert.equal(world.db.read(rowPath("bea")).status, "accepted", "handed onto the run as any place is");
      assert.equal(world.db.read(seatPath("bea")), undefined, "nobody is given a seat in a group");
      assert.equal((await deliver(actor, "bea", sent)).emailed, true);
      assert.equal(world.mail.length, 1);
      assert.equal(world.mail[0].subject, "You’re in: AGI Strategy Fellowship, Spring 2027");
    }
  });

  test("it replaces what was decided and waiting, or on hold, and the waiting list", async () => {
    fresh();
    await decide("tess", "bea", { kind: "decide", outcome: "not-this-time", message: "", suggestedIntakeId: null });
    await decide("tess", "ines", { kind: "hold", reason: "Waiting", lookAgainOn: null });
    for (const uid of ["bea", "ines"]) {
      assert.equal((await offerNow("tess", uid)).ok, true, uid);
      const decision = world.db.read(decisionPath(uid));
      assert.deepEqual([decision.outcome, decision.hold], ["accept", null], uid);
    }
    await decide("tess", "cora", { kind: "decide", outcome: "waiting-list", message: "", suggestedIntakeId: null });
    assert.equal((await send("tess", "cora")).ok, true);
    assert.equal((await offerNow("tess", "cora")).ok, true, "a place may follow the waiting list");
    assert.deepEqual(world.db.read(decisionPath("cora")).sent.map((each) => each.outcome), ["waiting-list", "accept"]);
  });

  test("pressed twice on the same place, the second press is refused and nothing more is sent or written", async () => {
    for (const actor of ["tess", "zach"]) {
      fresh({ replyBy: REPLY_BY });
      const first = await offerNow(actor, "bea");
      assert.equal(first.ok, true, JSON.stringify(first));
      assert.equal((await deliver(actor, "bea", first)).emailed, true);
      const before = everything();
      const second = await offerNow(actor, "bea");
      assert.deepEqual([second.ok, second.status], [false, 409], actor);
      assert.equal(second.error, modelLib.ALREADY_SENT_NO_CHANGE);
      assert.equal(everything(), before, `${actor}: the second press wrote nothing`);
      assert.equal(world.mail.length, 1, "one email");
      // Through the route as well.
      const again = await call(actor, sendRoute.POST, P(), { body: { uid: "bea", message: "", offerNow: true } });
      assert.equal(again.status, 409);
      assert.equal(world.mail.length, 1);
    }
  });

  test("a second place asks for no day to reply by, even with one set", async () => {
    fresh({ replyBy: REPLY_BY, over: { [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO, { result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } }) } });
    const sent = await offerNow("zach", "bea", { message: "Hello Bea, a second place." });
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal("replyBy" in world.db.read(appPath("bea")).result, false);
    assert.equal("replyBy" in world.db.read(decisionPath("bea")).sent[0], false);
    const panel = (await readLib.readDecisionPanel(world.db, as("zach"), TERM, INTAKE, "bea")).value;
    assert.deepEqual(panel.sentOffer.replyBy, null, "the panel says no day was set");
  });

  test("every check a send has refuses it, and a refused press decides nothing", async () => {
    const refusedWith = async (actor, uid, input, pattern, status = 409) => {
      const before = everything();
      const done = await offerNow(actor, uid, input);
      assert.equal(done.ok, false, `${actor} ${uid}: ${JSON.stringify(done)}`);
      assert.equal(done.status, status, done.error);
      assert.match(done.error, pattern);
      assert.equal(everything(), before, `${actor} ${uid}: nothing written`);
    };
    // The Accepted email untested for this intake as worded now.
    fresh({ tested: false });
    await refusedWith("tess", "bea", {}, /Send yourself the Accepted test first/);
    // Past the places: asked, then the yes sends it.
    fresh({ places: 0 });
    const asked = await offerNow("tess", "bea");
    assert.deepEqual([asked.ok, asked.status, asked.overPlaces], [false, 409, { offers: 1, places: 0 }]);
    assert.equal(asked.error, "That’s 1 offer for 0 places. Send anyway?");
    assert.equal(world.db.read(decisionPath("bea")), undefined, "the question decides nothing");
    assert.equal((await offerNow("tess", "bea", { confirmOverPlaces: true })).ok, true);
    // Never on one's own application: the lead applied.
    fresh({ apps: ["bea", "tess"] });
    await refusedWith("tess", "tess", {}, /Not found/, 404);
    // Somebody with no role, a reviewer, the lead of the other intake and a facilitator of this intake's own run are told "Not found".
    for (const who of ["lloyd", "nadia", "yusuf", "rahul", "bea"]) await refusedWith(who, "ines", {}, /Not found/, 404);
    // A second place: refused for a lead, and for an admin with no message.
    fresh({ over: { [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO, { result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } }) } });
    await refusedWith("tess", "bea", {}, /only an admin can send/, 403);
    await refusedWith("zach", "bea", {}, /Write it first/, 400);
    assert.equal((await offerNow("zach", "bea", { message: "Hello Bea, a second place." })).ok, true);
    assert.equal(world.db.read(decisionPath("bea")).sent[0].second, true);
    // A second place's email is the admin's own message and names no day: it keeps none, on its send or on the result.
    for (const field of ["replyBy", "groupsBy", "week1"]) {
      assert.equal(field in world.db.read(decisionPath("bea")).sent[0], false, `the send keeps no ${field}`);
      assert.equal(field in world.db.read(appPath("bea")).result, false, `the result keeps no ${field}`);
    }
    // Something final already sent, and an interview not yet met.
    fresh();
    await decide("tess", "bea", { kind: "decide", outcome: "not-this-time", message: "", suggestedIntakeId: null });
    assert.equal((await send("tess", "bea")).ok, true);
    await refusedWith("tess", "bea", {}, /can no longer be changed/);
    const invited = await interviewLib.inviteToInterview(world.db, as("tess"), TERM, INTAKE, { uid: "ines", message: "Come and talk.", meeting: { at: t(12), mode: "in-person", place: "A room", link: "" }, seen: null }, NOW);
    assert.equal(invited.ok, true, JSON.stringify(invited));
    await refusedWith("tess", "ines", {}, /Mark them as met/);
  });

  test("through the send route: a view-as session and a body that cannot say are refused, and Send from Ready to send meets the same refusals", async () => {
    fresh();
    const post = (who, body, extra) => call(who, sendRoute.POST, P(), { body, ...extra });
    const before = everything();
    assert.equal((await post("tess", { uid: "bea", message: "", offerNow: true }, { viewAs: true })).status, 403);
    assert.equal((await post("tess", { uid: "bea", message: "", offerNow: "yes" })).status, 400);
    assert.equal((await post(null, { uid: "bea", message: "", offerNow: true })).status, 401);
    assert.equal(everything(), before);
    const done = await post("tess", { uid: "bea", message: "", offerNow: true });
    assert.deepEqual([done.status, done.body.emailed], [200, true]);
    // Ready to send's own press, with no day for the groups to go out: refused in the same words.
    fresh({ groupsOut: null });
    await decide("tess", "ines");
    const one = await post("tess", { uid: "ines", message: "" });
    assert.deepEqual([one.status, one.body.error], [409, daysLib.SET_GROUPS_DAY_FIRST]);
    const all = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["ines"] } });
    assert.deepEqual([all.status, all.body.sent, all.body.skipped, all.body.firstRefusal], [200, 0, 1, daysLib.SET_GROUPS_DAY_FIRST]);
    assert.equal(world.db.read(appPath("ines")).result, undefined);
  });
});

// ---------------------------------------------------------------------------
// 3. Held alongside
// ---------------------------------------------------------------------------

describe("3. held alongside: one question, asked by every place that decides a second place", () => {
  test("with nothing ticked: another intake of the same term, always; the same intake and another term, never", () => {
    // CHANGED ON PURPOSE: the question now takes the list of intakes the place's own intake may be held beside
    // (`tests/intake-held-alongside.test.mjs` holds the list's answers); with none, or no settings, it answers as before.
    const a = { termId: TERM, intakeId: INTAKE };
    for (const alongside of [null, []]) {
      assert.equal(alongsideLib.isSecondPlaceBeside(a, { termId: TERM, intakeId: INTAKE_TWO }, alongside), true);
      assert.equal(alongsideLib.isSecondPlaceBeside(a, a, alongside), false);
      assert.equal(alongsideLib.isSecondPlaceBeside(a, { termId: "another-term", intakeId: INTAKE_TWO }, alongside), false);
    }
  });

  test("each caller asks it, and nothing else decides a second place by intake ids", () => {
    const callers = [
      "src/lib/applications/intakes/decide/invite.ts",
      "src/lib/applications/intakes/decide/read.ts",
      "src/lib/applications/intakes/decide/sendOne.ts",
      "src/lib/applications/intakes/apply/replyStore.ts",
      // Putting somebody back after staff ended their place: giving it back must not make a second place without an admin.
      "src/lib/courses/takeOff/placeEnded.ts",
      // Giving somebody a place by hand: a second place in the term is an admin's alone there too.
      "src/lib/applications/intakes/byHand/add.ts",
    ];
    for (const file of callers) {
      const code = stripSource(readFileSync(join(ROOT, file), "utf8"));
      // CHANGED ON PURPOSE: each caller now hands in the list its intake's settings hold (`alongsideOf`).
      assert.match(code, /isSecondPlaceBeside\(\{ termId, intakeId \}, \w+, alongsideOf\(\w+\)\)/, `${file} asks the one question`);
      assert.doesNotMatch(code, /intakeId\s*!==\s*intakeId|\.intakeId\s*===\s*intakeId\)\s*continue/, `${file} decides it again by hand`);
    }
  });

  const placeOn = (uid, intakeId) => ({ [appPath(uid, intakeId)]: sentApp(uid, intakeId, { result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } }) });
  const holdingElsewhere = () => fresh({ over: placeOn("bea", INTAKE_TWO) });

  test("the decide panel's read says so", async () => {
    holdingElsewhere();
    const panel = await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.equal(panel.value.secondPlace, true);
    assert.equal((await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "ines")).value.secondPlace, false);
  });

  test("the send route refuses a lead and Send n now leaves it for an admin", async () => {
    holdingElsewhere();
    await decide("tess", "bea");
    const one = await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "" } });
    assert.equal(one.status, 403);
    const all = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["bea"] } });
    assert.deepEqual([all.status, all.body.sent, all.body.skipped], [200, 0, 1]);
    assert.equal(world.db.read(appPath("bea")).result, undefined);
  });

  test("planning an invitation and the person's own yes to one ask it too", async () => {
    // Dina holds a place on the other course and has no application to this one, which people join by invitation.
    fresh({ over: placeOn("dina", INTAKE_TWO) });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.joinMode`]: "invitation" });
    const refused = await inviteLib.inviteToIntake(world.db, as("tess"), TERM, INTAKE, "dina", t(5));
    assert.deepEqual([refused.ok, refused.status], [false, 403], "a lead's invitation to a second place");
    const made = await inviteLib.inviteToIntake(world.db, as("zach"), TERM, INTAKE, "dina", t(5), { message: "A second place." });
    assert.equal(made.ok, true, JSON.stringify(made));
    assert.equal(world.db.read(appPath("dina")).secondPlaceByUid, "zach");
    // Their own yes to an invitation an admin did NOT make a second place is refused.
    world.db.poke(appPath("dina"), { secondPlaceByUid: null });
    const yes = await reply("dina", { answer: "accepted" });
    assert.equal(yes.status, 409);
    assert.match(yes.body.error, /already have a place on/);
  });
});

// ---------------------------------------------------------------------------
// 4. The promise
// ---------------------------------------------------------------------------

describe("4. a place promises the day groups go out, and is never sent without it", () => {
  test("with no day set, or a day gone, nothing is sent; the sentence says what to set and where", async () => {
    for (const [groupsOut, want] of [
      [null, daysLib.SET_GROUPS_DAY_FIRST],
      ["2027-01-15", daysLib.groupsDayGone("Fri 15 Jan")],
    ]) {
      fresh({ groupsOut });
      await decide("tess", "bea");
      const before = everything();
      for (const press of [() => send("tess", "bea"), () => offerNow("zach", "bea")]) {
        const refused = await press();
        assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, want]);
      }
      assert.equal(everything(), before);
    }
    assert.match(daysLib.SET_GROUPS_DAY_FIRST, /Settings under Dates/);
  });

  test("an outcome that is not a place is sent as it always was", async () => {
    fresh({ groupsOut: null });
    await decide("tess", "bea", { kind: "decide", outcome: "not-this-time", message: "", suggestedIntakeId: null });
    assert.equal((await send("tess", "bea")).ok, true);
  });

  test("the promise's days, said in London", () => {
    assert.deepEqual(daysLib.offerPromise({ week1: "2027-02-15", groupsGoOutOn: "2027-02-10", replyBy: REPLY_BY }, TODAY), {
      ok: true,
      days: { week1: "Mon 15 Feb", groupsBy: "Wed 10 Feb", replyBy: "Fri 22 Jan" },
    });
    assert.deepEqual(daysLib.offerPromise({ week1: null, groupsGoOutOn: TODAY, replyBy: null }, TODAY).days, { week1: "", groupsBy: "Sun 17 Jan", replyBy: "" }, "today is still a day to come");
    assert.equal(daysLib.promisedGroupsDay("2027-01-16", TODAY), null);
  });
});

// ---------------------------------------------------------------------------
// 5. The email
// ---------------------------------------------------------------------------

describe("5. the email of a place offered before the groups are made", () => {
  const values = (replyBy) => ({
    course: "Sample course",
    term: "Sample term",
    applicationUrl: "https://example.org/applications/t/i",
    message: "",
    bookingLink: "",
    otherCourse: "",
    firstName: "Noor",
    offer: { week1: "Mon 15 Feb", groupsBy: "Wed 10 Feb", replyBy },
  });

  test("its words exactly, with a day to answer by", () => {
    const lines = wordsLib.outcomeLines("accept", values("Fri 22 Jan"), null);
    assert.equal(lines.subject, "You’re in: Sample course, Sample term");
    assert.equal(lines.greeting, "Hi Noor,");
    assert.equal(lines.received, "We’d love you to join us. Week 1 starts on Mon 15 Feb.");
    assert.deepEqual(lines.offer.promise, {
      before: "Your group’s day, time and campus will be confirmed by ",
      day: "Wed 10 Feb",
      after: ". If you can’t make it, you can ask for a different one then.",
    });
    assert.equal(lines.offer.answerBy, "Please answer by Fri 22 Jan.");
    assert.deepEqual(lines.offer.choices.map((choice) => choice.label), ["Accept my place", "Decline"]);
    assert.deepEqual(lines.paragraphs, []);
    assert.equal(lines.signOff, "NAISI");
    const said = JSON.stringify(lines).toLowerCase();
    for (const left of ["certificate", "audited"]) assert.ok(!said.includes(left), `the certificate's lines are another step's: ${left}`);
  });

  test("with no day to answer by, that line is left out and nothing else changes", () => {
    const lines = wordsLib.outcomeLines("accept", values(""), null);
    assert.equal(lines.offer.answerBy, null);
    assert.equal(lines.received, "We’d love you to join us. Week 1 starts on Mon 15 Feb.");
    const noWeek = wordsLib.outcomeLines("accept", { ...values(""), offer: { week1: "", groupsBy: "Wed 10 Feb", replyBy: "" } }, null);
    assert.equal(noWeek.received, "We’d love you to join us.");
  });

  test("never drawn without the day it promises", () => {
    const args = { kind: "accept", to: "", termId: TERM, intakeId: INTAKE, course: "C", term: "T", message: "", bookingLink: "", otherCourse: "", wording: null };
    process.env.NEXT_PUBLIC_APP_URL ??= "https://naisi.invalid";
    assert.throws(() => email.drawOutcome({ ...args, offer: null }), /no-offer-day/);
    assert.throws(() => email.drawOutcome({ ...args, offer: { week1: "", groupsBy: " ", replyBy: "" } }), /no-offer-day/);
  });

  test("both choices only open the person's own page, and opening it writes nothing", async () => {
    fresh({ replyBy: REPLY_BY });
    const sent = await offerNow("tess", "bea");
    await deliver("tess", "bea", sent);
    const html = renderToStaticMarkup(world.mail[0].react).replace(/&#x27;/g, "’").replace(/&amp;/g, "&");
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]).filter((href) => !href.startsWith("mailto:"));
    const page = hrefs.filter((href) => href.includes("/applications/"));
    assert.ok(page.length >= 3, "the two choices and the footer link");
    for (const href of page) assert.match(href, new RegExp(`/applications/${TERM}/${INTAKE}$`), "the page itself, with nothing that answers");
    assert.ok(html.includes("Please answer by Fri 22 Jan."));
    assert.ok(html.includes("Wed 28 Jan"), "the day groups go out, in bold");
    const before = everything();
    const read = await mineLib.loadOwnApplicationPage(world.db, { uid: "bea", email: null, role: "member", displayName: NAMES.bea }, TERM, INTAKE, NOW);
    assert.equal(read.outcome.kind, "accept");
    assert.equal(everything(), before, "reading the page answers nothing");
  });
});

// ---------------------------------------------------------------------------
// 6. The person's answer
// ---------------------------------------------------------------------------

describe("6. the person's answer, on their own page", () => {
  const offered = async (options = {}) => {
    fresh({ apps: ["bea", "ines", "wen"], ...options });
    world.db.seed(`users/wen`, userDoc(CAST.wen));
    for (const uid of ["bea", "wen"]) {
      const sent = await offerNow("tess", uid);
      assert.equal(sent.ok, true, JSON.stringify(sent));
    }
  };

  test("Accept my place is recorded as an accept, as the person, a member or a pending account; no seat is made", async () => {
    await offered({ replyBy: REPLY_BY });
    for (const uid of ["bea", "wen"]) {
      const said = await reply(uid, { answer: "coming" });
      assert.deepEqual([said.status, said.body.changed, said.body.reply.answer], [200, true, "coming"], uid);
      assert.equal(world.db.read(appPath(uid)).reply.answer, "coming");
      assert.equal(world.db.read(rowPath(uid)).status, "accepted", "the place stays handed to the course record");
      assert.equal(world.db.read(seatPath(uid)), undefined, "and nobody is placed in a group");
    }
    const page = await mineLib.loadOwnApplicationPage(world.db, { uid: "bea", email: null, role: "member", displayName: NAMES.bea }, TERM, INTAKE, NOW);
    assert.deepEqual(page.outcome.offer, {
      firstName: "Bea",
      week1: "Mon 15 Feb",
      groupsBy: "Wed 28 Jan",
      replyBy: "Fri 22 Jan",
      inAGroup: false,
      // Accepted, and the groups have not gone out: the first step is the way to check when she is free.
      checkFree: `/applications/${TERM}/${INTAKE}/free`,
    });
    assert.equal(page.outcome.reply.answer, "coming");
    assert.equal(world.mail.length, 0, "an answer emails nobody");
  });

  test("another person, nobody signed in and a view-as session are refused, and nothing is written", async () => {
    await offered();
    const before = everything();
    assert.equal((await reply("ines", { answer: "coming" })).status, 409, "ines has no place to answer");
    assert.equal((await reply(null, { answer: "coming" })).status, 401);
    assert.equal((await reply("bea", { answer: "coming" }, { viewAs: true })).status, 403);
    assert.equal(everything(), before);
  });

  test("a second press, and two tabs: one write each, then Decline once, then nothing more", async () => {
    await offered();
    assert.equal((await reply("bea", { answer: "coming" })).body.changed, true);
    const again = await reply("bea", { answer: "coming" });
    assert.deepEqual([again.status, again.body.changed], [200, false], "the same answer twice is one write");
    // The other tab, still showing both choices, declines: today's "I can't make it", with its reason.
    const no = await reply("bea", { answer: "cannot", reason: "A clash" });
    assert.equal(no.status, 200);
    assert.deepEqual([world.db.read(appPath("bea")).reply.answer, world.db.read(appPath("bea")).reply.reason], ["cannot", "A clash"]);
    assert.equal(world.db.read(rowPath("bea")).status, "withdrawn", "the place goes back");
    const before = everything();
    for (const answer of ["coming", "cannot"]) assert.equal((await reply("bea", { answer })).status, 409, `${answer} after a decline`);
    assert.equal(everything(), before);
  });

  test("after the offer was reversed there is nothing to answer; after the day to reply by, the answer still counts", async () => {
    await offered({ replyBy: REPLY_BY });
    const reversed = await reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "bea", { reason: "Sent to the wrong person", message: "Sorry, that was a mistake." }, NOW);
    assert.equal(reversed.ok, true, JSON.stringify(reversed));
    const before = everything();
    const late = await reply("bea", { answer: "coming" });
    assert.deepEqual([late.status, late.body.error], [409, "There is nothing to answer yet."]);
    assert.equal(everything(), before);
    // Wen's day to reply by is long gone by any clock: nothing lapsed, so the answer is taken.
    world.db.poke(appPath("wen"), { result: { ...world.db.read(appPath("wen")).result, replyBy: "2020-01-06" } });
    assert.equal(world.db.read(appPath("wen")).result.replyBy, "2020-01-06");
    const yes = await reply("wen", { answer: "coming" });
    assert.deepEqual([yes.status, yes.body.changed], [200, true]);
  });
});

// ---------------------------------------------------------------------------
// 7. What staff read
// ---------------------------------------------------------------------------

describe("7. what staff read of one place", () => {
  test("the panel's place block: places left, the day to reply by, the test and the email, for the lead and an admin", async () => {
    fresh({ replyBy: REPLY_BY, places: 10 });
    await decide("tess", "ines");
    for (const who of ["tess", "zach"]) {
      const panel = (await readLib.readDecisionPanel(world.db, as(who), TERM, INTAKE, "bea")).value;
      assert.deepEqual([panel.offer.placesLeft, panel.offer.ready, panel.offer.replyBy], [8, 1, "Fri 22 Jan"], who);
      assert.deepEqual(panel.offer.tested, { on: "Tue 12 Jan", byYou: who === "zach" });
      assert.equal(panel.offer.blocked, null);
      assert.equal(panel.offer.email.subject, "You’re in: AGI Strategy Fellowship, Spring 2027");
      assert.equal(panel.offer.email.greeting, "Hi Bea,");
      assert.equal(panel.sentOffer, null);
    }
    // With no day for the groups to go out, the block says why nothing can go and draws no email.
    world.db.poke(runPath(), { groupsGoOutOn: null });
    const blocked = (await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value.offer;
    assert.deepEqual([blocked.blocked, blocked.email], [daysLib.SET_GROUPS_DAY_FIRST, null]);
  });

  test("a sent place: its own day to reply by, and Read the email for the lead and an admin alone", async () => {
    fresh({ replyBy: REPLY_LATER });
    const done = await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "", offerNow: true } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const panel = await call("zach", panelRoute.GET, { ...P(), uid: "bea" });
    assert.deepEqual(panel.body.panel.sentOffer, { replyBy: "Wed 21 Jan", readable: true });
    for (const who of ["tess", "zach"]) {
      const read = await call(who, previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
      assert.equal(read.status, 200, who);
      assert.deepEqual(Object.keys(read.body).sort(), ["kept", "subject", "text"]);
      assert.equal(read.body.kept, true);
      assert.equal(read.body.subject, "You’re in: AGI Strategy Fellowship, Spring 2027");
      assert.ok(read.body.text.includes("Please answer by Wed 21 Jan."));
      assert.ok(read.body.text.includes("Wed 28 Jan"));
      assert.ok(!JSON.stringify(read.body).includes("@example.com"), "no address");
    }
    // The setting changes after the send: the email reads as it went.
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: null });
    world.db.poke(runPath(), { groupsGoOutOn: "2099-02-04" });
    const again = await call("tess", previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
    assert.ok(again.body.text.includes("Please answer by Wed 21 Jan.") && again.body.text.includes("Wed 28 Jan"));
    // A reviewer, the other intake's lead, committee with no role, a facilitator of this run, a member, the person
    // themselves and nobody: not found.
    for (const who of ["lloyd", "nadia", "yusuf", "rahul", "ines", "bea", null]) {
      const refused = await call(who, previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
      assert.ok([401, 404].includes(refused.status), `${who}: ${refused.status}`);
      assert.ok(!JSON.stringify(refused.body).includes("You’re in"), who);
    }
    assert.equal((await call("tess", previewRoute.GET, P(), { query: "?uid=bea&sent=1", viewAs: true })).status, 403);
    // A place's panel is a decider's: a reviewer and a facilitator never read the reply or the address.
    for (const who of ["lloyd", "rahul"]) assert.equal((await call(who, panelRoute.GET, { ...P(), uid: "bea" })).status, 404, who);
  });

  test("a place sent before the site kept a copy reads as today's words under the line that says so, or not at all with no day to draw", async () => {
    fresh();
    world.db.seed(appPath("bea"), sentApp("bea", INTAKE, { result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } }));
    world.db.seed(decisionPath("bea"), { termId: TERM, intakeId: INTAKE, uid: "bea", outcome: "accept", hold: null, message: "", bookingLink: "", suggestedIntake: null, decidedByUid: "tess", decidedAt: t(2), sentAt: t(2), sentByUid: "tess", sent: [{ at: t(2), byUid: "tess", outcome: "accept" }], reversals: [], interview: { invitedAt: null, metAt: null, notes: "" } });
    const panel = (await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value;
    assert.deepEqual(panel.sentOffer, { replyBy: null, readable: true });
    const read = await call("tess", previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
    assert.equal(read.status, 200);
    assert.equal(read.body.kept, false);
    assert.equal(read.body.note, "Sent before the site kept a copy. This is how that email reads today.");
    assert.equal(read.body.note, modelLib.SENT_BEFORE_A_COPY);
    assert.equal(read.body.email.subject, "You’re in: AGI Strategy Fellowship, Spring 2027");
    assert.equal(read.body.email.offer.promise.day, "Wed 28 Jan", "with no day kept, the intake's day as it is now");
    // A send that kept its days and no copy is drawn with the days it kept.
    world.db.poke(decisionPath("bea"), { sent: [{ at: t(2), byUid: "tess", outcome: "accept", groupsBy: "2099-02-10", week1: "2027-02-15" }] });
    const kept = await call("tess", previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
    assert.deepEqual([kept.body.kept, kept.body.email.offer.promise.day], [false, "Tue 10 Feb"]);
    // With no day kept and none set now, there is nothing to draw: not offered, and not found.
    world.db.poke(decisionPath("bea"), { sent: [{ at: t(2), byUid: "tess", outcome: "accept" }] });
    world.db.poke(runPath(), { groupsGoOutOn: null });
    assert.deepEqual((await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value.sentOffer, { replyBy: null, readable: false });
    assert.equal((await readLib.readSentOffer(world.db, as("tess"), TERM, INTAKE, "bea")).status, 404);
  });
});

// ---------------------------------------------------------------------------
// 8. The early round
// ---------------------------------------------------------------------------

describe("8. the early round, named", () => {
  test("its words, from dates and counts", () => {
    const applyBy = new Date("2027-01-21T23:59:00Z");
    assert.deepEqual(earlyWords.earlyRoundLines({ early: 12, since: 3, applyBy, resultsBy: "2027-01-23" }), {
      early: "Early round: 12 sent by Thu 21 Jan. Decisions by Sat 23 Jan.",
      rolling: "Rolling: 3 since.",
    });
    assert.equal(earlyWords.earlyRoundLines({ early: 0, since: 3, applyBy, resultsBy: "2027-01-23" }).early, "Early round: 0 sent by Thu 21 Jan.", "no early round, no day for it");
    assert.equal(earlyWords.earlyRoundLines({ early: 2, since: 0, applyBy, resultsBy: null }).early, "Early round: 2 sent by Thu 21 Jan.");
  });

  test("for the lead and an admin once the deadline has passed; nobody else, and not before", async () => {
    fresh({ over: {} });
    const deadline = new Date(Date.UTC(2027, 0, 21, 23, 59));
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applyBy`]: deadline, [`programmes.${INTAKE}.resultsBy`]: "2027-01-23" });
    world.db.poke(appPath("cora"), { afterDeadline: true });
    const after = new Date(Date.UTC(2027, 0, 22, 10));
    for (const who of ["tess", "zach"]) {
      assert.deepEqual(await earlyLib.readEarlyRound(world.db, as(who), TERM, INTAKE, after), {
        early: "Early round: 2 sent by Thu 21 Jan. Decisions by Sat 23 Jan.",
        rolling: "Rolling: 1 since.",
      });
    }
    assert.equal(await earlyLib.readEarlyRound(world.db, as("tess"), TERM, INTAKE, new Date(Date.UTC(2027, 0, 17))), null, "before the deadline");
    for (const who of ["lloyd", "nadia", "rahul", "bea"]) assert.equal(await earlyLib.readEarlyRound(world.db, as(who), TERM, INTAKE, after), null, who);
  });

  test("Rolling: N since. only while the intake takes rolling applications, as the head says Rolling applications", async () => {
    const deadline = new Date(Date.UTC(2027, 0, 21, 23, 59));
    const after = new Date(Date.UTC(2027, 0, 22, 10));
    const stage = async (over) => {
      fresh();
      world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applyBy`]: deadline, [`programmes.${INTAKE}.resultsBy`]: "2027-01-23", ...over });
      world.db.poke(appPath("cora"), { afterDeadline: true });
      return earlyLib.readEarlyRound(world.db, as("tess"), TERM, INTAKE, after);
    };
    const early = "Early round: 2 sent by Thu 21 Jan. Decisions by Sat 23 Jan.";
    // Switched on and past the deadline: rolling.
    assert.deepEqual(await stage({}), { early, rolling: "Rolling: 1 since." });
    // Switched off at the deadline.
    assert.deepEqual(await stage({ [`programmes.${INTAKE}.applications`]: "closed" }), { early, rolling: null });
    // Closed by its own closing day, which has passed.
    assert.deepEqual(await stage({ [`programmes.${INTAKE}.rollingEndsAt`]: new Date(Date.UTC(2027, 0, 22, 9)) }), { early, rolling: null });
    // Never rolling: its applications closed at the deadline itself.
    assert.deepEqual(await stage({ [`programmes.${INTAKE}.rollingEndsAt`]: deadline }), { early, rolling: null });
    // Still rolling until a closing day ahead.
    assert.deepEqual(await stage({ [`programmes.${INTAKE}.rollingEndsAt`]: new Date(Date.UTC(2027, 0, 29, 17)) }), { early, rolling: "Rolling: 1 since." });
    assert.deepEqual(earlyWords.earlyRoundLines({ early: 2, since: null, applyBy: deadline, resultsBy: null }).rolling, null);
  });

  test("the rule is the one every head asks, and nobody writes a second", () => {
    const raw = readFileSync(join(ROOT, "src/lib/applications/intakes/review/earlyRound.ts"), "utf8");
    assert.match(stripSource(raw), /const rolling = applicationsStandOf\(view\)\.stand ===/);
    assert.match(raw, /applicationsStandOf\(view\)\.stand === "rolling"/);
    assert.doesNotMatch(stripSource(raw), /\.status\b/, "no second reading of the status");
  });
});

// ---------------------------------------------------------------------------
// 9. People
// ---------------------------------------------------------------------------

describe("9. an offered person is on People at once", () => {
  test("as Offered, with the day to reply by, the moment the place is sent; Coming once they accept", async () => {
    fresh({ replyBy: REPLY_LATER });
    assert.equal((await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "", offerNow: true } })).status, 200);
    const people = await everybodyLib.loadEverybodyOnIntake(world.db, as("tess"), TERM, INTAKE);
    const bea = people.view.people.find((person) => person.uid === "bea");
    const place = bea.roles.find((role) => role.kind === "participant").place;
    assert.equal(place.status, "offered");
    assert.deepEqual(place.replyBy, { key: REPLY_LATER, words: "Wed 21 Jan" });
    assert.ok(bea.filters.includes("offered"));
    assert.equal((await reply("bea", { answer: "coming" })).status, 200);
    const later = await everybodyLib.loadEverybodyOnIntake(world.db, as("tess"), TERM, INTAKE);
    assert.equal(later.view.people.find((person) => person.uid === "bea").roles.find((role) => role.kind === "participant").place.status, "coming");
  });
});

// ---------------------------------------------------------------------------
// 10. Where a place and a group stand
// ---------------------------------------------------------------------------

describe("10. where a place and a group stand", () => {
  const result = (outcome, over = {}) => ({ outcome, sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null, meeting: null, replyBy: null, ...over });
  const placeOf = (app) => standsLib.placeStandsOf(app, TODAY);

  test("the place: not emailed, emailed with its day, accepted, declined; past the day still waiting", () => {
    assert.equal(placeOf({ result: null, reply: null }).state, "not-emailed");
    assert.equal(placeOf({ result: result("not-this-time"), reply: null }).state, "not-emailed");
    assert.equal(placeOf({ result: result("waiting-list"), reply: null }).state, "not-emailed");
    const waiting = placeOf({ result: result("accept", { replyBy: REPLY_BY }), reply: null });
    assert.deepEqual([waiting.state, waiting.tone, waiting.replyBy, waiting.pastReplyBy], ["emailed", "amber", REPLY_BY, false]);
    assert.equal(standsLib.placeStandsOf({ result: result("accept", { replyBy: REPLY_BY }), reply: null }, "2027-01-23").pastReplyBy, true);
    assert.equal(standsLib.placeStandsOf({ result: result("accept", { replyBy: REPLY_BY }), reply: null }, "2027-01-23").state, "emailed", "nothing lapses");
    assert.deepEqual([placeOf({ result: result("accept"), reply: { answer: "coming", at: t(3), reason: "" } }).state, placeOf({ result: result("invitation"), reply: { answer: "accepted", at: t(3), reason: "" } }).tone], ["accepted", "green"]);
    assert.deepEqual([placeOf({ result: result("accept"), reply: { answer: "cannot", at: t(3), reason: "" } }).state, placeOf({ result: result("invitation"), reply: { answer: "declined", at: t(3), reason: "" } }).tone], ["declined", "red"]);
    assert.equal(standsLib.PLACE_PILL.emailed, "Emailed, no answer");
  });

  test("the group: not told yet, with the day it is promised by while the place is waiting or held", () => {
    // CHANGED ON PURPOSE (December 2026): the day is the one the person's own place promised (`result.groupsBy`, handed
    // in as `promisedBy`), never the course's day as it stands now, which the Offers view no longer reads.
    const groupOf = (app) => standsLib.groupStandsOf({ place: placeOf(app), promisedBy: "2027-02-10" });
    assert.deepEqual(groupOf({ result: result("accept"), reply: null }), { state: "not-told", tone: "grey", promisedBy: "2027-02-10" });
    assert.deepEqual(groupOf({ result: result("accept"), reply: { answer: "coming", at: t(3), reason: "" } }).promisedBy, "2027-02-10");
    assert.equal(groupOf({ result: result("accept"), reply: { answer: "cannot", at: t(3), reason: "" } }).promisedBy, null);
    assert.equal(groupOf({ result: null, reply: null }).promisedBy, null);
    assert.equal(standsLib.timingsBy("Wed 10 Feb"), "Timings by Wed 10 Feb");
  });
});

// ---------------------------------------------------------------------------
// 11. Ready to send offers only what its send allows
// ---------------------------------------------------------------------------

describe("11. a suggestion that invites somebody elsewhere is sent by whoever may invite there", () => {
  const suggesting = () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
  };

  test("the lead of this course who does not lead that one has no Send, and Send n now leaves it", async () => {
    suggesting();
    await decide("tess", "bea", { kind: "decide", outcome: "suggest", message: "", suggestedIntakeId: INTAKE_TWO });
    const view = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value;
    const row = view.ready.find((each) => each.uid === "bea");
    assert.deepEqual([row.mayPress, row.notTheirs], [false, modelLib.ONLY_THE_INVITED_COURSES_DECIDERS]);
    assert.equal(view.sendable, 0);
    const all = await sendAllLib.sendAllReady(world.db, as("tess"), TERM, INTAKE, ["bea"], NOW, () => 0, false);
    assert.deepEqual([all.value.sent, all.value.skipped], [0, 1]);
    // The route refuses the press the page no longer offers.
    assert.equal((await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "" } })).status, 403);
  });

  test("an admin, and a lead of both, may send it", async () => {
    suggesting();
    await decide("tess", "bea", { kind: "decide", outcome: "suggest", message: "", suggestedIntakeId: INTAKE_TWO });
    const admin = (await readLib.readReadyToSend(world.db, as("zach"), TERM, INTAKE)).value.ready.find((each) => each.uid === "bea");
    assert.deepEqual([admin.mayPress, admin.notTheirs], [true, null]);
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.leadUid`]: "tess" });
    const both = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.ready.find((each) => each.uid === "bea");
    assert.deepEqual([both.mayPress, both.notTheirs], [true, null]);
  });

  test("the lead of the other course cannot open this course's Ready to send at all", async () => {
    suggesting();
    await decide("tess", "bea", { kind: "decide", outcome: "suggest", message: "", suggestedIntakeId: INTAKE_TWO });
    assert.equal((await readLib.readReadyToSend(world.db, as("nadia"), TERM, INTAKE)).ok, false);
    assert.equal((await call("nadia", readyRoute.GET, P())).status, 404);
  });
});

// ---------------------------------------------------------------------------
// 12. Sending a place's email again
// ---------------------------------------------------------------------------

describe("12. sending a place's email again never tells somebody a day that has passed or a day they were not told", () => {
  const resend = (actor, uid, now) => resendLib.resendDecisionEmail(world.db, as(actor), TERM, INTAKE, uid, now);
  /** A claim made and never let go: the press was cut off, perhaps after the email had gone. */
  const cutOff = (uid) => world.db.poke(decisionPath(uid), { "emails.s0_0": { claimedAt: new Date(Date.now() - 10 * 60_000) } });
  /**
   * The first email of a place did not go: the person was told nothing.
   * CHANGED ON PURPOSE (December 2026): a suppressed address, which the mail service answers for certain, and no longer
   * a mail call that throws: a throw may come after the service took the email, so its marker now says it may have
   * reached them (held in tests/intake-offers-view.test.mjs, section 5).
   */
  const failedFirst = async (uid) => {
    world.mailFate = () => "suppressed";
    const sent = await offerNow("tess", uid);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal((await deliver("tess", uid, sent)).emailed, false);
    world.mailFate = null;
    world.mail.length = 0;
  };
  const html = (at) => renderToStaticMarkup(world.mail[at].react).replace(/&#x27;/g, "’").replace(/&amp;/g, "&");
  /** The intake's days, moved after the send. */
  const moveTheDays = () => {
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-01-29" });
    world.db.poke(runPath(), { groupsGoOutOn: "2099-02-04" });
  };

  test("an email that may have reached them goes with the days stored on its send, never today's settings, and stores nothing new", async () => {
    for (const actor of ["tess", "zach"]) {
      fresh({ replyBy: REPLY_BY });
      assert.equal((await offerNow("tess", "bea")).ok, true);
      cutOff("bea");
      const entry = world.db.read(decisionPath("bea")).sent[0];
      moveTheDays();
      const again = await resend(actor, "bea", t(6));
      assert.equal(again.ok, true, JSON.stringify(again));
      assert.equal(again.value.emailed, true, actor);
      const drawn = html(0);
      assert.ok(drawn.includes("Please answer by Fri 22 Jan.") && drawn.includes("Wed 28 Jan") && drawn.includes("Week 1 starts on Mon 15 Feb."), actor);
      assert.ok(!drawn.includes("29 Jan") && !drawn.includes("4 Feb"), "today's days are not the days they were told");
      assert.deepEqual(world.db.read(decisionPath("bea")).sent[0], entry, "the send's entry is as it was");
      assert.deepEqual([world.db.read(appPath("bea")).result.replyBy, world.db.read(appPath("bea")).result.groupsBy], [REPLY_BY, GROUPS_OUT]);
      assert.equal(entry.text, await render(world.mail[0].react, { plainText: true }), "the kept copy is the email sent again");
    }
  });

  test("an email that may have reached them is refused once its day to reply by, or the day it promised, has passed", async () => {
    fresh({ replyBy: REPLY_BY });
    assert.equal((await offerNow("tess", "bea")).ok, true);
    cutOff("bea");
    let before = everything();
    const late = await resend("tess", "bea", t(11));
    assert.deepEqual([late.ok, late.status, late.error], [false, 409, "That offer’s day to reply by, Fri 22 Jan, has passed, so its email is not sent again."]);
    assert.equal(late.error, modelLib.replyByGoneResend("Fri 22 Jan"));
    assert.equal(everything(), before, "nothing written");
    assert.equal(world.mail.length, 0, "and nobody emailed");
    // The day it promised their group by has passed.
    fresh({ groupsOut: "2027-01-25" });
    assert.equal((await offerNow("tess", "bea")).ok, true);
    cutOff("bea");
    before = everything();
    const gone = await resend("tess", "bea", t(14));
    assert.deepEqual([gone.ok, gone.status, gone.error], [false, 409, "Groups were due to go out on Mon 25 Jan, so a place can’t be offered without a group now."]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("an email that told them nothing goes with the days a first send would use today, and those become the days stored", async () => {
    fresh({ replyBy: REPLY_BY });
    await failedFirst("bea");
    moveTheDays();
    const again = await resend("tess", "bea", t(8));
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(again.value.emailed, true);
    const drawn = html(0);
    assert.ok(drawn.includes("Please answer by Fri 29 Jan.") && drawn.includes("Wed 4 Feb"));
    assert.ok(!drawn.includes("22 Jan") && !drawn.includes("28 Jan"), "never the days of an email they did not get");
    const entry = world.db.read(decisionPath("bea")).sent[0];
    assert.deepEqual([entry.replyBy, entry.groupsBy, entry.week1, entry.outcome, entry.byUid], ["2027-01-29", "2099-02-04", "2027-02-15", "accept", "tess"]);
    assert.deepEqual([entry.subject, entry.text], [world.mail[0].subject, await render(world.mail[0].react, { plainText: true })]);
    const result = world.db.read(appPath("bea")).result;
    assert.deepEqual([result.replyBy, result.groupsBy], ["2027-01-29", "2099-02-04"]);
    const page = await mineLib.loadOwnApplicationPage(world.db, { uid: "bea", email: null, role: "member", displayName: NAMES.bea }, TERM, INTAKE, t(8));
    assert.deepEqual([page.outcome.offer.groupsBy, page.outcome.offer.replyBy], ["Wed 4 Feb", "Fri 29 Jan"], "their page says the days they were told");
    // With no day to reply by set now, the email asks for none and the place keeps none.
    fresh({ replyBy: REPLY_BY });
    await failedFirst("bea");
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: null });
    assert.equal((await resend("tess", "bea", t(8))).ok, true);
    assert.ok(!html(0).includes("Please answer by"));
    assert.equal("replyBy" in world.db.read(decisionPath("bea")).sent[0], false);
    assert.equal("replyBy" in world.db.read(appPath("bea")).result, false);
  });

  test("an email that told them nothing is refused as a first send is", async () => {
    for (const [poke, want] of [
      [() => world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-01-18" }), modelLib.replyByGone("Mon 18 Jan")],
      [() => world.db.poke(runPath(), { groupsGoOutOn: "2027-01-19" }), daysLib.groupsDayGone("Tue 19 Jan")],
      [() => world.db.poke(runPath(), { groupsGoOutOn: null }), daysLib.SET_GROUPS_DAY_FIRST],
    ]) {
      fresh({ replyBy: REPLY_BY });
      await failedFirst("bea");
      poke();
      const before = everything();
      const refused = await resend("tess", "bea", t(8));
      assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, want]);
      assert.equal(everything(), before);
      assert.equal(world.mail.length, 0);
    }
  });

  test("an invitation a suggestion made is sent again only by whoever may invite to that course, as its send asks", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    await decide("tess", "bea", { kind: "decide", outcome: "suggest", message: "", suggestedIntakeId: INTAKE_TWO });
    world.mailFate = () => "fail";
    const sent = await send("zach", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal((await deliver("zach", "bea", sent)).emailed, false);
    world.mailFate = null;
    const post = (who) => call(who, resendRoute.POST, P(), { body: { uid: "bea" } });
    // This course's lead, who does not lead the invited course: refused, and Ready to send offers no button.
    let before = everything();
    const lead = await post("tess");
    assert.deepEqual([lead.status, lead.body.error], [403, modelLib.ONLY_THE_INVITED_COURSES_DECIDERS]);
    assert.equal(everything(), before);
    const row = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent.find((each) => each.uid === "bea");
    assert.equal(row.notTheirs, modelLib.ONLY_THE_INVITED_COURSES_DECIDERS);
    // The invited course's lead, who does not decide here: not found, as before.
    before = everything();
    assert.equal((await post("nadia")).status, 404);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0, "neither lead's press emailed anybody");
    // An admin may.
    assert.equal((await readLib.readReadyToSend(world.db, as("zach"), TERM, INTAKE)).value.emailNotSent.find((each) => each.uid === "bea").notTheirs, null);
    const admin = await post("zach");
    assert.deepEqual([admin.status, admin.body.emailed], [200, true]);
    assert.equal(world.mail.length, 1);
    // A lead of both may too.
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation", [`programmes.${INTAKE_TWO}.leadUid`]: "tess" });
    await decide("tess", "bea", { kind: "decide", outcome: "suggest", message: "", suggestedIntakeId: INTAKE_TWO });
    world.mailFate = () => "fail";
    const theirs = await send("tess", "bea");
    assert.equal(theirs.ok, true, JSON.stringify(theirs));
    await deliver("tess", "bea", theirs);
    world.mailFate = null;
    assert.equal((await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent.find((each) => each.uid === "bea").notTheirs, null);
    assert.deepEqual([(await post("tess")).status, world.mail.length], [200, 1]);
  });
});

// ---------------------------------------------------------------------------
// 13. A place keeps its email as it went
// ---------------------------------------------------------------------------

describe("13. a place keeps its email as it went", () => {
  test("the subject and plain-text part the mail door was handed, a few kilobytes at most, and nothing else added", async () => {
    fresh({ replyBy: REPLY_BY });
    const sent = await offerNow("tess", "bea");
    assert.equal((await deliver("tess", "bea", sent)).emailed, true);
    const entry = world.db.read(decisionPath("bea")).sent[0];
    assert.deepEqual(Object.keys(entry).sort(), ["at", "byUid", "groupsBy", "outcome", "replyBy", "subject", "text", "week1"]);
    assert.equal(typeof entry.subject, "string");
    assert.equal(typeof entry.text, "string");
    assert.equal(entry.subject, world.mail[0].subject);
    assert.equal(entry.text, await render(world.mail[0].react, { plainText: true }));
    const size = Buffer.byteLength(JSON.stringify(entry), "utf8");
    assert.ok(size < 4 * 1024, `a send's entry stays small: ${size} bytes`);
    assert.ok(!entry.text.includes("@example.com"), "no address in it");
    // The person's result gains the day it promised, and nothing else new.
    assert.deepEqual(Object.keys(world.db.read(appPath("bea")).result).sort(), ["bookingLink", "groupsBy", "message", "outcome", "replyBy", "sentAt", "suggestedIntake"]);
    // Any other outcome keeps no copy.
    await decide("tess", "ines", { kind: "decide", outcome: "not-this-time", message: "", suggestedIntakeId: null });
    assert.equal((await send("tess", "ines")).ok, true);
    assert.deepEqual(Object.keys(world.db.read(decisionPath("ines")).sent[0]).sort(), ["at", "byUid", "outcome"]);
  });

  test("a second place keeps its email, the admin's own message, and no day", async () => {
    fresh({ replyBy: REPLY_BY, over: { [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO, { result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } }) } });
    const sent = await offerNow("zach", "bea", { message: "Hello Bea, a second place." });
    assert.equal((await deliver("zach", "bea", sent)).emailed, true);
    const entry = world.db.read(decisionPath("bea")).sent[0];
    assert.deepEqual(Object.keys(entry).sort(), ["at", "byUid", "outcome", "second", "subject", "text"]);
    assert.equal(entry.text, await render(world.mail[0].react, { plainText: true }));
    assert.ok(entry.text.includes("Hello Bea, a second place."));
    const read = await call("zach", previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
    assert.deepEqual(read.body, { kept: true, subject: entry.subject, text: entry.text });
  });

  test("Read the email shows the email as it went whatever the course, the intake's own words or its days become", async () => {
    fresh({ replyBy: REPLY_LATER });
    assert.equal((await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "", offerNow: true } })).status, 200);
    const first = await call("tess", previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
    assert.equal(first.status, 200);
    assert.equal(first.body.text, await render(world.mail[0].react, { plainText: true }));
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.name`]: "A renamed course" });
    world.db.poke(settingsPath(INTAKE), { "outcomeWording.accept": { subject: "Our own subject", body: "Our own paragraph." }, offerReplyBy: null });
    world.db.poke(runPath(), { groupsGoOutOn: "2099-02-04" });
    for (const who of ["tess", "zach"]) {
      const later = await call(who, previewRoute.GET, P(), { query: "?uid=bea&sent=1" });
      assert.deepEqual(later.body, first.body, who);
    }
    assert.ok(!first.body.text.includes("renamed") && !first.body.text.includes("Our own"));
  });
});

// ---------------------------------------------------------------------------
// 14. The day a person was promised
// ---------------------------------------------------------------------------

describe("14. the day a person was promised their group by", () => {
  const pageOf = (now = NOW, uid = "bea") => mineLib.loadOwnApplicationPage(world.db, { uid, email: null, role: "member", displayName: NAMES[uid] }, TERM, INTAKE, now);

  test("their own page says the day their place promised, whatever the intake's day becomes", async () => {
    fresh({ replyBy: REPLY_BY });
    assert.equal((await offerNow("tess", "bea")).ok, true);
    assert.equal(world.db.read(appPath("bea")).result.groupsBy, GROUPS_OUT);
    world.db.poke(runPath(), { groupsGoOutOn: "2099-02-04" });
    assert.equal((await pageOf()).outcome.offer.groupsBy, "Wed 28 Jan");
    // CHANGED ON PURPOSE: a place sent before the day was kept promised none, so the page names the run's day
    // while it is to come, by the one reader "Your session" and the confirm page ask (`placeByDay`).
    const older = { ...world.db.read(appPath("bea")).result };
    delete older.groupsBy;
    world.db.poke(appPath("bea"), { result: older });
    assert.equal((await pageOf()).outcome.offer.groupsBy, "Wed 4 Feb");
  });

  test("once the day to reply by has passed, the page asks as it does with no day, and both choices stay", async () => {
    fresh({ replyBy: REPLY_BY });
    assert.equal((await offerNow("tess", "bea")).ok, true);
    assert.equal((await pageOf(t(10))).outcome.offer.replyBy, "Fri 22 Jan", "on the day itself");
    const late = await pageOf(t(11));
    assert.equal(late.outcome.offer.replyBy, null);
    assert.equal(late.outcome.reply, null, "nothing lapsed: still waiting for their answer");
  });

  test("somebody holding a seat in one of the run's groups that Publish has told them about is known to the page; nobody else is", async () => {
    fresh();
    assert.equal((await offerNow("tess", "bea")).ok, true);
    assert.equal((await pageOf()).outcome.offer.inAGroup, false);
    const seat = { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: SPRING_GROUP, status: "active", role: "learner", allocatedEmailAt: t(4) };
    world.db.seed(seatPath("bea"), seat);
    assert.equal((await pageOf()).outcome.offer.inAGroup, true);
    world.db.seed(seatPath("bea"), { ...seat, allocatedEmailAt: null });
    assert.equal((await pageOf()).outcome.offer.inAGroup, false, "a placement Publish has not told is as no seat");
    world.db.seed(seatPath("bea"), { ...seat, groupId: null });
    assert.equal((await pageOf()).outcome.offer.inAGroup, false, "a seat with no group is no group");
    world.db.seed(seatPath("bea"), { ...seat, status: "withdrawn" });
    assert.equal((await pageOf()).outcome.offer.inAGroup, false, "a seat given up is no group");
  });

  test("once the day groups go out has passed, every path that would offer a place says so, and sends nobody to move the day", async () => {
    const want = "Groups were due to go out on Wed 15 Jan, so a place can’t be offered without a group now.";
    assert.equal(daysLib.groupsDayGone("Wed 15 Jan"), want);
    assert.doesNotMatch(want, /Settings|Change it/);
    fresh({ groupsOut: "2020-01-15" });
    await decide("tess", "ines");
    const before = everything();
    assert.equal((await send("tess", "ines")).error, want, "Send from Ready to send");
    assert.equal((await offerNow("tess", "bea")).error, want, "Offer and send now");
    const all = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["ines"] } });
    assert.equal(all.body.firstRefusal, want, "Send n now");
    const ready = await call("tess", readyRoute.GET, P());
    assert.equal(ready.body.placesBlocked, want, "Ready to send says why");
    assert.equal(ready.body.ready.find((row) => row.uid === "ines").blocked, want);
    const preview = await call("tess", previewRoute.GET, P(), { query: "?uid=ines" });
    assert.deepEqual([preview.status, preview.body.error], [409, want], "the preview");
    const panel = await call("tess", panelRoute.GET, { ...P(), uid: "bea" });
    assert.equal(panel.body.panel.offer.blocked, want, "the decide panel");
    assert.equal(everything(), before, "nothing written by any of them");
    // Sending the email again of a place that told them nothing (CHANGED ON PURPOSE, December 2026: a suppressed
    // address, which told them nothing for certain, where a mail call that throws may have handed the email over).
    fresh({ groupsOut: GROUPS_OUT });
    world.mailFate = () => "suppressed";
    const sent = await offerNow("tess", "bea");
    await deliver("tess", "bea", sent);
    world.mailFate = null;
    world.db.poke(runPath(), { groupsGoOutOn: "2020-01-15" });
    const again = await call("tess", resendRoute.POST, P(), { body: { uid: "bea" } });
    assert.deepEqual([again.status, again.body.error], [409, want], "Send the email again");
  });

  test("Settings counts the places that promised the day stored now, answered or not, and not one withdrawn", async () => {
    fresh({ apps: ["bea", "ines", "cora", "dina"] });
    for (const uid of ["bea", "ines", "cora"]) assert.equal((await offerNow("tess", uid)).ok, true, uid);
    assert.equal((await reply("ines", { answer: "cannot", reason: "" })).status, 200);
    assert.equal((await reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "cora", { reason: "Sent to the wrong person", message: "Sorry, that was a mistake." }, NOW)).ok, true);
    // A place sent before the day was kept promised nothing.
    world.db.seed(appPath("dina"), sentApp("dina", INTAKE, { result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } }));
    const view = async (who = "tess") => (await setUpLib.loadIntakeSetUp(world.db, as(who), TERM, INTAKE, NOW)).view;
    assert.equal((await view()).promisedGroupsBy, 2);
    assert.equal((await view("zach")).promisedGroupsBy, 2);
    assert.equal(setUpWords.promisedGroupsBySentence(2, "Wed 28 Jan"), "2 people were promised their group by Wed 28 Jan. Changing this does not tell them.");
    assert.equal(setUpWords.promisedGroupsBySentence(1, "Wed 28 Jan"), "1 person was promised their group by Wed 28 Jan. Changing this does not tell them.");
    // Once the day stored is another, nobody was promised it.
    world.db.poke(runPath(), { groupsGoOutOn: "2099-02-04" });
    assert.equal((await view()).promisedGroupsBy, null);
  });
});
