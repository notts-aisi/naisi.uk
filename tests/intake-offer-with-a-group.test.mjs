/**
 * A PLACE THAT NAMES A GROUP, AND THE PERSON'S ANSWER TO IT (run via
 * `npm test`).
 *
 * The deciding package, its routes, the person's reply route, their page's
 * reader and the ask page's reader run for real against a small in-memory
 * Firestore holding Spring 2027's AGI Strategy intake and its run with two
 * groups, the mail door recording what it is handed and sending nothing.
 * Held here, as the intake's lead AND an admin for the decider's half, as the
 * person for theirs, and every other reader refused:
 *
 * 1. THE EMAIL'S SECOND FORM: the Accepted kind with a group says the group's
 *    box, the day to answer by and three choices, promises no day, and its
 *    test sends both forms, both fingerprinted.
 * 2. NAMING A GROUP: on the decision and on Offer and send now, kept on the
 *    send and on the person's result; optional before groups go out (an
 *    offer with no group goes as before) and the only offer that goes after;
 *    a group that no longer meets, and week 1 not set, refused with nothing
 *    written; the groups-out promise never asked of it.
 * 3. PLACES: an open offer naming a group is one of its places where places
 *    left are shown, never one of its people; going over asks, never refuses.
 * 4. THE YES: "Accept my place and this group" makes the reply, the seat in
 *    that group told and settled, and the group's count, in one transaction,
 *    and emails nobody; every refusal writes nothing.
 * 5. A DIFFERENT GROUP from the offer: the press only opens the ask page,
 *    which writes nothing, so somebody who leaves it still holds an
 *    unanswered offer; "Send my ask" accepts the place, seats them told and
 *    asked by the offer's own day, counts them and records the ask, in one
 *    transaction at one instant; each refusal writes nothing.
 * 6. THE FLAG: a lead's send of an offer with a group for a deprioritised
 *    person is refused, nothing written, the showing recorded.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { KEPT_STAND_IN } from "./lib/keptStandIn.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KEY = "__intakeOfferGroup";
const made = makeWorld(KEY, [
  // A view-as session is refused with a real response, as the route's own gate hands back.
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      `  return globalThis[${JSON.stringify(KEY)}].viewAs ? globalThis.__intakeOfferGroupNR.json({ error: "view-as" }, { status: 403 }) : null;\n` +
      "}\n" +
      `export async function getImpersonator() { return globalThis[${JSON.stringify(KEY)}].viewAs ? { actorUid: 'zach', actorName: 'Zach' } : null; }\n` +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  // Each test starts the limiter afresh: the suite sends far more than one person would.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeOfferGroupHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
  // The Offers view's menu reads a kept count: the minute cache stood in.
  KEPT_STAND_IN,
]);
const { world, reset, call, everything, formRoute, lib } = made;

const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const wordsLib = await lib("applications", "intakes", "decide", "words.ts");
const daysLib = await lib("applications", "intakes", "apply", "offerDays.ts");

const panelRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const replyRoute = await formRoute("intakes", "[intakeId]", "application", "reply");

{
  // The route kit's own response class, for the view-as stub above.
  world.user = null;
  const probe = await replyRoute.POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeOfferGroupNR = probe?.constructor;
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
  globalThis.__intakeOfferGroupHits?.clear();
  return reset(seed(options));
};

const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const decide = (actor, uid, change = accept, now = t(5)) => storeLib.changeDecision(world.db, as(actor), TERM, INTAKE, uid, change, now);
const send = (actor, uid, input = {}, now = NOW) => sendLib.sendDecision(world.db, as(actor), TERM, INTAKE, uid, { message: "", ...input }, now);
const offerNow = (actor, uid, input = {}, now = NOW) => send(actor, uid, { offerNow: true, ...input }, now);
const deliver = (actor, uid, sent) => sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, uid, sent.value);
const reply = (who, body, extra = {}) => call(who, replyRoute.POST, { roundId: TERM, intakeId: INTAKE }, { body, ...extra });


const ownLib = await lib("applications", "intakes", "apply", "ownOutcome.ts");
const askStore = await lib("applications", "intakes", "apply", "groupAskStore.ts");
const normaliseLib = await lib("applications", "intakes", "apply", "normalise.ts");
const rulesLib = await lib("applications", "intakes", "apply", "replyRules.ts");
const sizeLib = await lib("applications", "intakes", "placing", "size.ts");
const seatsLib = await lib("firestore", "courseEnrolments.ts");

const OTHER_GROUP = "agi-strategy-spring-2027__grp00022";
const groupPath = (id = SPRING_GROUP) => `courseGroups/${id}`;
const withGroups = (options = {}) =>
  fresh({
    ...options,
    over: { [groupPath(OTHER_GROUP)]: groupDoc({ runId: RUN.agiSpring, name: "Group B", facilitatorUids: [], session: { ...groupDoc().session, weekday: 3 } }), ...(options.over ?? {}) },
  });
const acceptIn = (groupId) => ({ ...accept, groupId });
const read = (path) => world.db.read(path);
const applicationOf = (uid) => normaliseLib.normaliseIntakeApplication(`${TERM}__${INTAKE}__${uid}`, read(appPath(uid)));
/** Their page's card on a day of the suite's own (Mon 18 Jan), never the machine's clock. */
const cardOf = (uid, now = t(6)) => ownLib.readOutcomeCard(world.db, applicationOf(uid), "AGI Strategy", RUN.agiSpring, now, "2027-02-15");

const remindLib = await lib("applications", "intakes", "decide", "remind.ts");
const moreTimeLib = await lib("applications", "intakes", "decide", "moreTime.ts");
const resendLib = await lib("applications", "intakes", "decide", "resend.ts");
const withdrawLib = await lib("applications", "intakes", "decide", "withdraw.ts");
const offersLib = await lib("applications", "intakes", "decide", "offers.ts");
const readLib = await lib("applications", "intakes", "decide", "read.ts");
const modelLib = await lib("applications", "intakes", "decide", "model.ts");
const boardLib = await lib("applications", "intakes", "placing", "model.ts");
const askWords = await lib("applications", "intakes", "apply", "groupAskWords.ts");

const LATER = t(6); // Mon 18 Jan
const remind = (actor, uid, now = LATER) => remindLib.remindOffer(world.db, as(actor), TERM, INTAKE, uid, now);
const moreTime = (actor, uid, day, now = LATER) => moreTimeLib.giveMoreTime(world.db, as(actor), TERM, INTAKE, uid, day, now);
const resend = (actor, uid, now = LATER) => resendLib.resendDecisionEmail(world.db, as(actor), TERM, INTAKE, uid, now);
const withdraw = (actor, uid, now = LATER) => withdrawLib.withdrawOffer(world.db, as(actor), TERM, INTAKE, uid, { reason: "A reason", message: "A message" }, now);
const mailText = (at) => JSON.stringify(world.mail[at]).replace(/&#x27;/g, "’");
/** Offered a place in Group A once groups have gone out, its email sent. */
const offeredInA = async (actor, options = {}) => {
  withGroups({ groupsOut: "2027-01-10", ...options });
  const sent = await offerNow(actor, "bea", { groupId: SPRING_GROUP });
  assert.equal(sent.ok, true, JSON.stringify(sent));
  assert.equal((await deliver(actor, "bea", sent)).emailed, true);
  world.mail.length = 0;
};

const requestsLib = await lib("firestore", "courseMemberRequests.ts");
const askRoute = await formRoute("intakes", "[intakeId]", "application", "group", "ask");
const decideAskRoute = await formRoute("programmes", "[programmeId]", "decide", "different-group");
/** "Send my ask" on the page that asks for a different group, as the person. */
const askAs = (who, tickedGroupIds, words) => call(who, askRoute.POST, { roundId: TERM, intakeId: INTAKE }, { body: { tickedGroupIds, ...(words === undefined ? {} : { words }) } });
/** The person's asks as stored, each with its id. */
const asksOf = (uid) =>
  world.db
    .paths()
    .filter((path) => path.startsWith("courseRequests/"))
    .map((path) => ({ id: path.split("/")[1], ...read(path) }))
    .filter((each) => each.subjectUid === uid);

describe("1. the Accepted email's second form", () => {
  test("names the group in a box, promises no day, asks by the day and offers three choices, the first its own words", () => {
    const lines = wordsLib.outcomeLines("accept", wordsLib.OUTCOME_SAMPLE_WITH_GROUP, null);
    assert.equal(lines.subject, "You’re in: Sample course, Sample term");
    assert.equal(lines.greeting, "Hi Sample,");
    assert.equal(lines.received, "We’d love you to join us. Week 1 starts on Mon 14 Jan, and this is your group:");
    assert.equal(lines.offer.promise, null);
    assert.deepEqual(lines.offer.box, ["Sample group", "Mondays, 10am to 11:30am", "Sample room, Sample campus", "First session: Mon 14 Jan"]);
    assert.equal(lines.offer.answerBy, "Please answer by Fri 4 Jan.");
    assert.deepEqual(lines.offer.choices.map((choice) => choice.label), ["Accept my place and this group", "I’d like a different group", "Decline"]);
    assert.equal(lines.signOff, "NAISI");
    assert.ok(!JSON.stringify(lines).includes("certificate"), "no certificate words");
    // The first form is as it was.
    const before = wordsLib.outcomeLines("accept", wordsLib.OUTCOME_SAMPLE, null);
    assert.equal(before.offer.box, undefined);
    assert.deepEqual(before.offer.choices.map((choice) => choice.label), ["Accept my place", "Decline"]);
  });

  test("the fingerprint is taken over both forms, and the test sends both", () => {
    const one = testLib.outcomeWordingFingerprint("accept", { outcomeWording: {} });
    // CHANGED ON PURPOSE (it compared two kinds, which differ whatever the forms): the fingerprint of the first form
    // alone, as it was before a place could name a group, is not the one taken now.
    const firstOnly = createHash("sha256").update(JSON.stringify(["accept", "", "", wordsLib.outcomeLines("accept", wordsLib.OUTCOME_SAMPLE, undefined)]), "utf8").digest("hex");
    assert.notEqual(one, firstOnly, "the second form is fingerprinted too");
    const source = stripSource(readFileSync(join(ROOT, "src/lib/applications/intakes/decide/outcomeTest.ts"), "utf8"));
    assert.ok(source.includes("OUTCOME_SAMPLE_WITH_GROUP"));
    const route = stripSource(readFileSync(join(ROOT, "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/test/route.ts"), "utf8"));
    assert.ok(route.includes("OUTCOME_SAMPLE_WITH_GROUP"));
  });
});

describe("2. naming a group on an offer", () => {
  for (const actor of ["tess", "zach"]) {
    test(`${actor}: the decision keeps the group, the send keeps it on the entry and the result, and the email names it`, async () => {
      withGroups({ replyBy: REPLY_LATER });
      assert.equal((await decide(actor, "bea", acceptIn(SPRING_GROUP))).ok, true);
      assert.equal(read(decisionPath("bea")).groupId, SPRING_GROUP);
      world.mail.length = 0;
      const sent = await send(actor, "bea");
      assert.equal(sent.ok, true, JSON.stringify(sent));
      const kept = read(appPath("bea")).result.group;
      assert.deepEqual(
        { ...kept },
        { id: SPRING_GROUP, name: "Group A", when: "Mondays, 6pm to 7:30pm", campus: null, room: "Room B12", firstSession: "2027-02-15" },
      );
      assert.deepEqual({ ...read(decisionPath("bea")).sent[0].group }, { ...kept });
      assert.equal("groupsBy" in read(appPath("bea")).result, false, "it promises no day");
      assert.equal(read(decisionPath("bea")).sent[0].week1, "2027-02-15");
      const delivery = await deliver(actor, "bea", sent);
      assert.equal(delivery.emailed, true, JSON.stringify(delivery));
      assert.equal(world.mail.length, 1, "one email");
      const html = JSON.stringify(world.mail[0]);
      for (const words of ["Group A", "Mondays, 6pm to 7:30pm", "Room B12", "First session: Mon 15 Feb", "Accept my place and this group", "I’d like a different group"]) {
        assert.ok(html.includes(words) || html.includes(words.replace("’", "&#x27;")), words);
      }
      // Read the email is the copy kept as it went.
      assert.ok(read(decisionPath("bea")).sent[0].text.includes("Group A"));
    });
  }

  test("Offer and send now names a group in the same press", async () => {
    withGroups();
    const sent = await offerNow("tess", "bea", { groupId: OTHER_GROUP });
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(read(decisionPath("bea")).groupId, OTHER_GROUP);
    assert.equal(read(appPath("bea")).result.group.id, OTHER_GROUP);
  });

  test("once groups have gone out: an offer with no group is refused as before, one with a group goes, never asked the promise", async () => {
    withGroups({ groupsOut: "2027-01-10" });
    await decide("tess", "bea");
    const before = everything();
    const refused = await send("tess", "bea");
    assert.deepEqual([refused.ok, refused.error], [false, daysLib.groupsDayGone("Sun 10 Jan")]);
    assert.equal(everything(), before);
    await decide("tess", "bea", acceptIn(SPRING_GROUP));
    assert.equal((await send("tess", "bea")).ok, true);
    // With no day set for groups to go out at all, a place with a group still goes.
    withGroups({ groupsOut: null });
    assert.equal((await offerNow("zach", "ines", { groupId: SPRING_GROUP })).ok, true);
  });

  test("before groups go out, an offer with no group is unchanged", async () => {
    withGroups();
    await decide("tess", "bea");
    assert.equal((await send("tess", "bea")).ok, true);
    assert.equal(read(appPath("bea")).result.groupsBy, GROUPS_OUT);
    assert.equal("group" in read(appPath("bea")).result, false);
  });

  test("a group that no longer meets, and week 1 not set, are refused with nothing written", async () => {
    withGroups();
    world.db.poke(groupPath(OTHER_GROUP), { archived: true });
    let before = everything();
    const decided = await decide("tess", "bea", acceptIn(OTHER_GROUP));
    assert.deepEqual([decided.ok, decided.error], [false, "That group no longer meets. Choose another group."]);
    assert.equal(everything(), before);
    await decide("tess", "bea", acceptIn(SPRING_GROUP));
    world.db.poke(groupPath(SPRING_GROUP), { archived: true });
    before = everything();
    const sent = await send("tess", "bea");
    assert.deepEqual([sent.ok, sent.error], [false, "That group no longer meets. Choose another group."]);
    assert.equal(everything(), before);
    withGroups();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.week1`]: null });
    before = everything();
    const noWeek = await offerNow("tess", "bea", { groupId: SPRING_GROUP });
    assert.deepEqual([noWeek.ok, noWeek.error], [false, daysLib.SET_WEEK_ONE_FIRST]);
    assert.equal(everything(), before);
  });

  test("a reviewer, a committee member with no role and the applicant are refused, nothing written", async () => {
    withGroups();
    for (const who of ["lloyd", "nadia", "bea"]) {
      const before = everything();
      const refused = await offerNow(who, "ines", { groupId: SPRING_GROUP });
      assert.equal(refused.ok, false, who);
      assert.equal(everything(), before, who);
    }
  });
});

describe("3. places: an open offer naming a group is one of its places taken", () => {
  test("the one function counts open offers by group, and the people's count is never changed by them", () => {
    assert.equal(sizeLib.groupCountOf({ memberCount: 2 }), 2);
    const open = sizeLib.openOffersByGroup([
      { result: { outcome: "accept", group: { id: "g1" } }, reply: null },
      { result: { outcome: "accept", group: { id: "g1" } }, reply: { answer: "coming" } },
      { result: { outcome: "accept", group: { id: "g1" } }, reply: null, placeEnded: { how: "left" } },
      { result: { outcome: "accept", group: null }, reply: null },
    ]);
    assert.deepEqual([...open], [["g1", 1]]);
  });

  test("past the group's size the send asks, and the yes sends it; the panel shows the places left", async () => {
    withGroups({ over: { [groupPath(SPRING_GROUP)]: groupDoc({ runId: RUN.agiSpring, name: "Group A", capacity: 1, facilitatorUids: [] }) } });
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    const panel = await call("tess", panelRoute.GET, { ...P(), uid: "ines" });
    const choice = panel.body.panel.offer.groups.find((group) => group.id === SPRING_GROUP);
    assert.equal(choice.places, "0 places left", "bea's open offer holds the one place");
    const before = everything();
    const asked = await offerNow("tess", "ines", { groupId: SPRING_GROUP });
    assert.deepEqual([asked.ok, asked.error], [false, "That’s 2 offers for 1 place. Send anyway?"]);
    assert.equal(everything(), before);
    assert.equal((await offerNow("tess", "ines", { groupId: SPRING_GROUP, confirmOverPlaces: true })).ok, true);
    assert.equal(read(groupPath(SPRING_GROUP)).memberCount, 0, "an offer is never one of the group's people");
  });
});

describe("4. the yes: Accept my place and this group", () => {
  const offered = async (options = {}) => {
    withGroups(options);
    const sent = await offerNow("tess", "bea", { groupId: SPRING_GROUP });
    assert.equal(sent.ok, true, JSON.stringify(sent));
    world.mail.length = 0;
  };

  test("one transaction: the reply, the seat in that group told and settled, the group's count; nobody emailed", async () => {
    await offered();
    const answered = await reply("bea", { answer: "coming", groupId: SPRING_GROUP });
    assert.equal(answered.status, 200, JSON.stringify(answered.body));
    assert.equal(read(appPath("bea")).reply.answer, "coming");
    const seat = seatsLib.normalizeCourseEnrolment(`${RUN.agiSpring}__bea`, read(seatPath("bea")));
    assert.deepEqual([seat.status, seat.role, seat.groupId, seat.toldGroupId, seat.allocatedEmailDelivery], ["active", "learner", SPRING_GROUP, SPRING_GROUP, "sent"]);
    assert.ok(seatsLib.placementIsTold(seat), "told: Send groups owes them no first email");
    assert.ok(seatsLib.groupAcceptedIs(seat, SPRING_GROUP), "settled: Who has joined names them");
    assert.equal(seat.groupReplyBy, undefined);
    assert.equal(read(groupPath(SPRING_GROUP)).memberCount, 1);
    assert.equal(read(rowPath("bea")).status, "accepted", "the row on the run, as the send made it");
    assert.deepEqual(world.mail, [], "nobody is emailed");
    // Their page: the offer's heading stays, the group settled by the offer, its facilitator now shown.
    const card = await cardOf("bea");
    assert.equal(card.namedGroup, true);
    assert.equal(card.offered, null);
    assert.deepEqual([card.group.state, card.group.settledBy], ["accepted", "offer"]);
  });

  test("before they answer, the page shows the group as sent with no facilitator's name, and the three choices' facts", async () => {
    await offered({ replyBy: REPLY_LATER });
    const card = await cardOf("bea");
    assert.equal(card.group, null);
    assert.deepEqual(card.offered.box.facilitators, []);
    assert.deepEqual([card.offered.groupId, card.offered.box.name, card.offered.different], [SPRING_GROUP, "Group A", true]);
  });

  test("each refusal writes nothing: no group named, another group, the group closed, Send groups sending, somebody else", async () => {
    await offered();
    const cases = [
      [{ answer: "coming" }, 409, rulesLib.DOES_NOT_FIT],
      [{ answer: "coming", groupId: OTHER_GROUP }, 409, rulesLib.GROUP_CHANGED],
    ];
    for (const [body, status, error] of cases) {
      const before = everything();
      const refused = await reply("bea", body);
      assert.deepEqual([refused.status, refused.body.error], [status, error], JSON.stringify(body));
      assert.equal(everything(), before);
    }
    world.db.seed(`courseNudges/publishing__${RUN.agiSpring}`, { claimedAtMs: Date.now() });
    let before = everything();
    let refused = await reply("bea", { answer: "coming", groupId: SPRING_GROUP });
    assert.deepEqual([refused.status, refused.body.error], [409, rulesLib.COULD_NOT_RECORD_REPLY]);
    assert.equal(everything(), before);
    world.db.poke(`courseNudges/publishing__${RUN.agiSpring}`, { claimedAtMs: 0 });
    world.db.poke(groupPath(SPRING_GROUP), { archived: true });
    before = everything();
    refused = await reply("bea", { answer: "coming", groupId: SPRING_GROUP });
    assert.deepEqual([refused.status, refused.body.error], [409, rulesLib.OFFER_GROUP_GONE]);
    assert.equal(everything(), before);
    before = everything();
    refused = await reply("ines", { answer: "coming", groupId: SPRING_GROUP });
    assert.ok(refused.status >= 400, "somebody with no such offer");
    assert.equal(everything(), before);
    assert.equal((await reply("bea", { answer: "accepted", groupId: SPRING_GROUP })).status, 400, "a group goes only with a yes to a place");
  });

  test("Decline of an unanswered offer naming a group is today's: the place given back, no seat", async () => {
    await offered();
    const declined = await reply("bea", { answer: "cannot", reason: "" });
    assert.equal(declined.status, 200);
    assert.equal(read(rowPath("bea")).status, "withdrawn");
    assert.equal(read(seatPath("bea")), undefined);
    assert.deepEqual(world.mail, []);
  });
});

// CHANGED ON PURPOSE: "I’d like a different group" on an offer only opens the page that asks which groups; the place
// is accepted, the seat made and the ask recorded together when "Send my ask" is pressed. The tests that pinned the
// press seating them are rewritten here and in section 12; the reply route now refuses `different`.
describe("5. a different group, from the offer: the press opens the page, and only Send my ask accepts the place", () => {
  test("opening the page and leaving writes nothing: the offer still reads unanswered on its page, in the Offers view, to Remind and to Remind everyone", async () => {
    await offeredInA("tess", { replyBy: REPLY_LATER });
    const before = everything();
    const page = await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER);
    assert.deepEqual([page.state, page.fromOffer, page.given.name, page.back], ["ask", true, "Group A", `/applications/${TERM}/${INTAKE}`]);
    assert.deepEqual(page.rows.map((row) => row.groupId), [OTHER_GROUP]);
    assert.equal(everything(), before, "opening the page writes nothing");
    assert.equal(read(seatPath("bea")), undefined, "seated nowhere");
    assert.equal(read(appPath("bea")).reply, undefined, "nothing accepted");
    // Its page: the offer with its three choices, and no facilitator's name.
    const card = await cardOf("bea");
    assert.deepEqual([card.reply, card.group, card.offered.groupId, card.offered.different, card.offered.box.facilitators], [null, null, SPRING_GROUP, true, []]);
    // The Offers view: the offer's own pill.
    const view = await offersLib.loadOffersView(world.db, as("tess"), TERM, INTAKE, LATER);
    assert.equal(view.view.rows.find((row) => row.uid === "bea").pills.group.label, "Emailed, no answer");
    // Remind everyone reaches them as an offer.
    const everyone = await remindLib.remindEveryone(world.db, as("tess"), TERM, INTAKE, { hours: 24, emails: 1 }, LATER);
    assert.deepEqual([everyone.ok, everyone.value?.emailed], [true, 1], JSON.stringify(everyone));
    assert.ok(mailText(0).includes("Accept my place and this group"));
    // And Remind of the offer, in a world where the page was opened and left the same way.
    await offeredInA("tess", { replyBy: REPLY_LATER });
    await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER);
    const reminded = await remind("tess", "bea");
    assert.deepEqual([reminded.ok, reminded.value?.emailed], [true, true], JSON.stringify(reminded));
  });

  test("Send my ask, in one transaction: the reply, the seat told and asked by the offer's day, the count and the ask, at one instant; open at once; nobody emailed", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    await offeredInA("tess", { replyBy: REPLY_LATER });
    const sent = await askAs("bea", [OTHER_GROUP], "Labs run late on Mondays.");
    assert.deepEqual([sent.status, sent.body], [200, { ok: true }]);
    assert.equal(read(appPath("bea")).reply.answer, "coming", "the place accepted");
    const seat = seatsLib.normalizeCourseEnrolment(`${RUN.agiSpring}__bea`, read(seatPath("bea")));
    assert.deepEqual([seat.groupId, seat.toldGroupId, seat.allocatedEmailDelivery, seat.groupReplyBy, seat.groupAcceptedAt], [SPRING_GROUP, SPRING_GROUP, "sent", REPLY_LATER, undefined]);
    assert.ok(seatsLib.groupAnswerAsked(seat), "asked about the offered group");
    assert.equal(read(groupPath(SPRING_GROUP)).memberCount, 1, "counted");
    const [ask] = asksOf("bea");
    assert.deepEqual([ask.kind, ask.status, ask.groupId, ask.change.tickedGroupIds, ask.change.recordAsked, ask.reason], ["move", "waiting", SPRING_GROUP, [OTHER_GROUP], "", "Labs run late on Mondays."]);
    assert.equal(seat.allocatedEmailAt.getTime(), requestsLib.normalizeGroupAsk(ask.id, ask).askedAt.getTime(), "told and asked at one instant");
    assert.equal(seat.allocatedEmailAt.getTime(), LATER.getTime());
    assert.deepEqual(world.mail, [], "nobody is emailed");
    // The ask is open from the moment it is written, wherever an open ask is read.
    assert.ok((await askStore.openGroupAsksOn(world.db, RUN.agiSpring, ["bea"])).has("bea"));
    const page = await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER);
    // CHANGED ON PURPOSE: was true; once the ask is sent the place is accepted, so the page is their group's.
    assert.deepEqual([page.state, page.fromOffer], ["open", false]);
    // They hold a place: their card is the one anybody asked about their group reads, with its facilitator.
    const card = await cardOf("bea");
    assert.deepEqual([card.offered, card.group.state, card.group.groupId, Boolean(card.group.asking)], [null, "asked", SPRING_GROUP, true]);
    assert.equal(card.group.box.facilitators.length, 1, "the facilitator's name, once the place is accepted");
    // A second press sends nothing twice.
    const before = everything();
    const again = await askAs("bea", [OTHER_GROUP]);
    assert.deepEqual([again.status, again.body.error], [409, askWords.GROUP_ASK_REFUSAL.alreadyAsked]);
    assert.equal(everything(), before);
    assert.equal(asksOf("bea").length, 1);
  });

  test("each refusal of the send writes nothing: withdrawn, answered or declined since, the group gone, Send groups sending, the offered group ticked, no such offer", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    const refusedWith = async (status, error, body = [OTHER_GROUP], who = "bea") => {
      const before = everything();
      const refused = await askAs(who, body);
      assert.deepEqual([refused.status, refused.body.error], [status, error]);
      assert.equal(everything(), before);
    };
    await offeredInA("tess", { replyBy: REPLY_LATER });
    assert.equal((await withdraw("tess", "bea")).ok, true);
    await refusedWith(409, rulesLib.DOES_NOT_FIT);
    await offeredInA("tess", { replyBy: REPLY_LATER });
    assert.equal((await reply("bea", { answer: "coming", groupId: SPRING_GROUP })).status, 200);
    await refusedWith(409, rulesLib.DOES_NOT_FIT);
    await offeredInA("tess", { replyBy: REPLY_LATER });
    assert.equal((await reply("bea", { answer: "cannot", reason: "" })).status, 200);
    await refusedWith(409, rulesLib.PLACE_NOT_OPEN);
    await offeredInA("tess", { replyBy: REPLY_LATER });
    world.db.poke(groupPath(SPRING_GROUP), { archived: true });
    await refusedWith(409, rulesLib.OFFER_GROUP_GONE);
    await offeredInA("tess", { replyBy: REPLY_LATER });
    world.db.seed(`courseNudges/publishing__${RUN.agiSpring}`, { claimedAtMs: Date.now() });
    await refusedWith(409, rulesLib.COULD_NOT_RECORD_REPLY);
    await offeredInA("tess", { replyBy: REPLY_LATER });
    await refusedWith(409, askWords.GROUP_ASK_REFUSAL.notOffered, [SPRING_GROUP]);
    await refusedWith(409, rulesLib.NOTHING_SENT_YET, [OTHER_GROUP], "ines");
  });

  test("the lead's Needs you shows the ask; a Write back leaves them asked about the offered group with their card's three choices", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    await offeredInA("tess", { replyBy: REPLY_LATER });
    assert.equal((await askAs("bea", [OTHER_GROUP], "Labs run late on Mondays.")).status, 200);
    for (const who of ["tess", "zach"]) {
      const view = (await offersLib.loadOffersView(world.db, as(who), TERM, INTAKE, LATER)).view;
      assert.equal(view.chase.lines.find((line) => line.kind === "ask")?.title, "Bea Lindqvist asked for a different group", who);
      assert.deepEqual([view.chase.asks.bea.given.name, view.chase.asks.bea.words], ["Group A", "Labs run late on Mondays."], who);
    }
    assert.equal((await call("tess", decideAskRoute.POST, { ...P() }, { body: { action: "test" } })).status, 200);
    world.mail.length = 0;
    const seatBefore = JSON.stringify(read(seatPath("bea")));
    const [ask] = asksOf("bea");
    const wrote = await call("tess", decideAskRoute.POST, { ...P() }, { body: { action: "write-back", requestId: ask.id, words: "Group B is full of first years, sorry." } });
    assert.deepEqual([wrote.status, wrote.body.ok], [200, true], JSON.stringify(wrote.body));
    assert.equal(JSON.stringify(read(seatPath("bea"))), seatBefore, "nothing on the seat");
    const card = await cardOf("bea");
    assert.deepEqual([card.group.state, card.group.groupId, card.group.asking, card.group.anotherGroup, card.group.replyBy], ["asked", SPRING_GROUP, null, true, "Wed 21 Jan"]);
  });

  test("with no other group that meets, the page offers no way and the ask page is not theirs; the reply route refuses a different group", async () => {
    withGroups({ replyBy: REPLY_LATER });
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    world.db.poke(groupPath(OTHER_GROUP), { archived: true });
    assert.equal((await cardOf("bea")).offered.different, false, "the page offers no way to ask");
    // CHANGED ON PURPOSE: was "missing"; reached by its address, the page now says there is no other group to ask for.
    assert.equal((await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER)).state, "none");
    const before = everything();
    const refused = await reply("bea", { answer: "coming", groupId: SPRING_GROUP, different: true });
    assert.deepEqual([refused.status, refused.body.error], [400, rulesLib.NOT_AN_ANSWER]);
    assert.equal(everything(), before);
    // The offer's card hands the choice a plain link: nothing posts before the ask page's own send.
    for (const file of ["OutcomeCard.tsx", "GroupAnswer.tsx"]) {
      const source = stripSource(readFileSync(join(ROOT, "src/features/applications/applyIntake", file), "utf8"));
      assert.ok(!source.includes("differentPost") && !source.includes("different: true"), file);
    }
  });
});

describe("6. the flag: every send of an offer with a group asks Talk to an admin first", () => {
  test("the lead is refused for a deprioritised person, nothing decided or sent, the showing recorded; an admin sends", async () => {
    withGroups();
    const at = new Date("2026-11-20T10:00:00Z");
    world.db.seed("memberConductFlags/bea", {
      uid: "bea",
      entries: [{ id: "flag00000001", kind: "deprioritise", about: { kind: "other", label: "A note" }, reason: "A reason", setByUid: "zach", setByName: "Zach", setAt: at, reasonByUid: "zach", reasonByName: "Zach", reasonAt: at, changedByUid: null, changedByName: null, changedAt: null, lookAgainOn: "2099-03-17" }],
      updatedAt: at,
    });
    const before = { app: JSON.stringify(read(appPath("bea"))), decision: read(decisionPath("bea")) };
    const refused = await offerNow("tess", "bea", { groupId: SPRING_GROUP });
    assert.deepEqual([refused.ok, refused.status], [false, 403]);
    assert.equal(JSON.stringify(read(appPath("bea"))), before.app);
    assert.equal(read(decisionPath("bea")), before.decision);
    assert.equal(read(seatPath("bea")), undefined);
    assert.equal((await offerNow("zach", "bea", { groupId: SPRING_GROUP })).ok, true);
  });
});

// ---------------------------------------------------------------------------
// Chasing an offer that names a group, its pill, Ready to send, the panel's email, the board, and the page
// ---------------------------------------------------------------------------

describe("7. Remind, Give more time, the email sent again and Withdraw of an offer that names a group", () => {
  for (const actor of ["tess", "zach"]) {
    test(`${actor}: Remind sends the offer again with its group, never asked a promised day, after groups have gone out`, async () => {
      await offeredInA(actor);
      const done = await remind(actor, "bea");
      assert.equal(done.ok, true, JSON.stringify(done));
      assert.equal(done.value.emailed, true, JSON.stringify(done));
      assert.equal(world.mail.length, 1);
      const text = mailText(0);
      for (const words of ["A reminder: we haven’t had your answer yet.", "Group A", "First session: Mon 15 Feb", "Accept my place and this group", "I’d like a different group"]) {
        assert.ok(text.includes(words), words);
      }
      assert.equal("groupsBy" in read(appPath("bea")).result, false, "nothing promised");
    });

    test(`${actor}: Give more time moves their day and sends the offer with its group and the new day`, async () => {
      await offeredInA(actor);
      const done = await moreTime(actor, "bea", "2027-01-25");
      assert.equal(done.ok, true, JSON.stringify(done));
      assert.equal(done.value.emailed, true);
      assert.equal(read(appPath("bea")).result.replyBy, "2027-01-25");
      assert.equal(read(appPath("bea")).result.group.id, SPRING_GROUP, "the group stays as sent");
      const text = mailText(0);
      assert.ok(text.includes("Please answer by") && text.includes("Mon 25 Jan") && text.includes("Group A"), text);
    });

    test(`${actor}: an email that did not go is sent again with its group and a first send's days; one that may have gone, with its own`, async () => {
      withGroups({ groupsOut: "2027-01-10", replyBy: REPLY_LATER });
      world.mailFate = () => "suppressed";
      const sent = await offerNow(actor, "bea", { groupId: SPRING_GROUP });
      assert.equal((await deliver(actor, "bea", sent)).emailed, false);
      world.mailFate = null;
      world.mail.length = 0;
      const entry = read(decisionPath("bea")).sent[0];
      const again = await resend(actor, "bea");
      assert.equal(again.ok, true, JSON.stringify(again));
      assert.equal(again.value.emailed, true, JSON.stringify(again));
      assert.ok(mailText(0).includes("Accept my place and this group") && mailText(0).includes("Group A"));
      assert.deepEqual({ ...read(decisionPath("bea")).sent[0].group }, { ...entry.group }, "the group is kept on the send's entry");
      assert.equal("groupsBy" in read(appPath("bea")).result, false, "nothing promised");
      // One that may have gone (a claim never let go): the days stored on its send.
      withGroups({ groupsOut: "2027-01-10", replyBy: REPLY_LATER });
      assert.equal((await offerNow(actor, "bea", { groupId: SPRING_GROUP })).ok, true);
      world.db.poke(decisionPath("bea"), { "emails.s0_0": { claimedAt: new Date(Date.now() - 10 * 60_000) } });
      world.mail.length = 0;
      const cut = await resend(actor, "bea");
      assert.equal(cut.ok, true, JSON.stringify(cut));
      assert.ok(mailText(0).includes("Group A"));
    });
  }

  // The group as it is now (decided, against "as sent"): a group moved to Wednesdays after the offer is said so.
  test("a group whose day changed after the offer: Remind, Give more time, the email sent again and the page say it as it is now, and the send's entry keeps it", async () => {
    const moved = () => world.db.poke(groupPath(SPRING_GROUP), { "session.weekday": 3 });
    const presses = [
      ["Remind", async () => { await offeredInA("tess", { replyBy: REPLY_LATER }); moved(); return remind("tess", "bea"); }],
      ["Give more time", async () => { await offeredInA("tess", { replyBy: REPLY_LATER }); moved(); return moreTime("tess", "bea", "2099-02-01"); }],
      [
        "Send the email again",
        async () => {
          withGroups({ groupsOut: "2027-01-10", replyBy: REPLY_LATER });
          world.mailFate = () => "suppressed";
          const sent = await offerNow("tess", "bea", { groupId: SPRING_GROUP });
          await deliver("tess", "bea", sent);
          world.mailFate = null;
          world.mail.length = 0;
          moved();
          return resend("tess", "bea");
        },
      ],
    ];
    for (const [name, press] of presses) {
      const done = await press();
      assert.equal(done.ok, true, `${name}: ${JSON.stringify(done)}`);
      assert.equal(done.value.emailed, true, name);
      const text = mailText(0);
      assert.ok(text.includes("Wednesdays, 6pm to 7:30pm") && text.includes("First session: Wed 17 Feb"), `${name}: ${text}`);
      assert.ok(!text.includes("Mondays"), `${name}: never as it was`);
      assert.deepEqual([read(decisionPath("bea")).sent[0].group.when, read(decisionPath("bea")).sent[0].group.firstSession], ["Wednesdays, 6pm to 7:30pm", "2027-02-17"], name);
      const card = await cardOf("bea");
      assert.deepEqual([card.offered.box.when, card.offered.box.firstSession, card.offered.box.facilitators], ["Wednesdays, 6pm to 7:30pm", "Wed 17 Feb", []], name);
    }
  });

  test("a group closed since: Remind, Give more time and the email sent again are refused, nothing written or sent", async () => {
    await offeredInA("tess", { replyBy: REPLY_LATER });
    world.db.poke(groupPath(SPRING_GROUP), { archived: true });
    for (const press of [() => remind("tess", "bea"), () => moreTime("tess", "bea", "2099-02-01")]) {
      const before = everything();
      const refused = await press();
      assert.deepEqual([refused.ok, refused.error], [false, modelLib.offerGroupGoneNoChase("Group A")]);
      assert.equal(everything(), before);
    }
    assert.deepEqual(world.mail, []);
  });

  test("Withdraw takes the offer back, and its place in the group is no longer held; once they said yes it is refused", async () => {
    await offeredInA("tess", { replyBy: REPLY_LATER });
    const done = await withdraw("tess", "bea");
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(read(appPath("bea")).result.outcome, "withdrawn");
    assert.equal(sizeLib.openOfferGroupOf(applicationOf("bea")), null, "no longer one of the group's places");
    await offeredInA("tess", { replyBy: REPLY_LATER });
    assert.equal((await reply("bea", { answer: "coming", groupId: SPRING_GROUP })).status, 200);
    const before = everything();
    const refused = await withdraw("tess", "bea");
    assert.equal(refused.ok, false);
    assert.equal(everything(), before);
  });

  test("Remind everyone reaches an offer that names a group; an offer with no group is reminded as before", async () => {
    await offeredInA("tess");
    const done = await remindLib.remindEveryone(world.db, as("tess"), TERM, INTAKE, { hours: 24, emails: 1 }, LATER);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.emailed, 1);
    withGroups();
    await decide("tess", "ines");
    const sent = await send("tess", "ines");
    assert.equal((await deliver("tess", "ines", sent)).emailed, true);
    world.mail.length = 0;
    const plain = await remind("tess", "ines");
    assert.equal(plain.ok, true, JSON.stringify(plain));
    assert.ok(mailText(0).includes("Accept my place") && !mailText(0).includes("Accept my place and this group"));
  });

  test("a reviewer and the applicant cannot chase it", async () => {
    await offeredInA("tess");
    for (const who of ["lloyd", "bea"]) {
      const before = everything();
      assert.equal((await remind(who, "bea")).ok, false, who);
      assert.equal((await moreTime(who, "bea", "2027-01-25")).ok, false, who);
      assert.equal(everything(), before, who);
    }
  });
});

describe("8. the Group pill of an unanswered offer that names a group comes from the send", () => {
  test("Emailed, no answer with the group the offer named; Accepted after the yes", async () => {
    await offeredInA("tess");
    const pillOf = async () => {
      const outcome = await offersLib.loadOffersView(world.db, as("tess"), TERM, INTAKE, LATER);
      assert.equal(outcome.status, "ok");
      return outcome.view.rows.find((row) => row.uid === "bea").pills.group;
    };
    const before = await pillOf();
    assert.deepEqual([before.label, before.tone, before.line], ["Emailed, no answer", "warning", "Group A, Mondays 6pm to 7:30pm"]);
    assert.equal((await reply("bea", { answer: "coming", groupId: SPRING_GROUP })).status, 200);
    const after = await pillOf();
    assert.deepEqual([after.label, after.tone], ["Accepted", "success"]);
  });
});

describe("9. Ready to send: each place's group, chosen on its own row", () => {
  test("the rows carry the group the decision names and the groups to choose; after groups go out, a row with a group can go", async () => {
    // Ready to send reads the machine's clock: a day groups went out that is behind it.
    withGroups({ groupsOut: "2026-12-01" });
    await decide("tess", "bea", acceptIn(SPRING_GROUP));
    await decide("tess", "ines");
    const ready = await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE);
    assert.equal(ready.ok, true, JSON.stringify(ready));
    const row = (uid) => ready.value.ready.find((each) => each.uid === uid);
    assert.deepEqual(ready.value.groups.map((group) => group.id).sort(), [SPRING_GROUP, OTHER_GROUP].sort());
    assert.equal(ready.value.groupRequired, true);
    assert.deepEqual([row("bea").groupId, row("bea").blocked], [SPRING_GROUP, null]);
    assert.deepEqual([row("ines").groupId, row("ines").blocked], [null, daysLib.groupsDayGone("Tue 1 Dec")]);
    // Choosing a group on the row saves the decision again, through the decide route's own check.
    assert.equal((await decide("tess", "ines", acceptIn(OTHER_GROUP))).ok, true);
    const again = await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE);
    assert.equal(again.value.ready.find((each) => each.uid === "ines").blocked, null);
    // A reviewer reads nothing.
    assert.equal((await readLib.readReadyToSend(world.db, as("lloyd"), TERM, INTAKE)).ok, false);
  });
});

describe("10. the decide panel shows the email a place naming the chosen group would be", () => {
  // CHANGED ON PURPOSE: the panel route reads the clock, so the suite's own day is set (the first session it names
  // would otherwise be behind the machine's clock from mid February 2027).
  test("each group carries its email: the box, three choices, no promise", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: NOW });
    withGroups({ replyBy: REPLY_LATER });
    const panel = await call("zach", panelRoute.GET, { ...P(), uid: "bea" });
    const choice = panel.body.panel.offer.groups.find((group) => group.id === SPRING_GROUP);
    assert.equal(choice.email.offer.promise, null);
    assert.deepEqual(choice.email.offer.box, ["Group A", "Mondays, 6pm to 7:30pm", "Room B12", "First session: Mon 15 Feb"]);
    assert.deepEqual(choice.email.offer.choices, ["Accept my place and this group", "I’d like a different group", "Decline"]);
    assert.ok(panel.body.panel.offer.email.offer.promise, "with no group chosen, the email as before");
  });
});

describe("11. the placing board's places left count open offers naming the group", () => {
  test("one open offer is one place taken, never one of the people", () => {
    const input = (openOffers) =>
      boardLib.placingBoardOf({
        roundId: TERM, programmeId: INTAKE, runId: RUN.agiSpring, choice: "all", kind: "fellowship",
        grid: { startHour: 8, endHour: 22, slotMinutes: 30, days: [0, 1, 2, 3, 4, 5, 6] }, peoplePerGroup: 2,
        groups: [{ id: "g1", name: "Group A", session: { weekday: 1, startTimeLocal: "18:00", durationMinutes: 90 }, campus: null, facilitatorUids: [], room: "Room 1", capacity: null }],
        people: [], facilitators: [], offered: [], heldBack: new Set(), otherPlaces: new Map(), askElsewhereTested: false,
        ...(openOffers ? { openOffers } : {}),
      }).groups.g1;
    assert.deepEqual([input(null).left, input(null).count], ["2 places left", 0]);
    const open = sizeLib.openOffersByGroup([{ result: { outcome: "accept", group: { id: "g1" } }, reply: null }]);
    assert.deepEqual([input(open).left, input(open).count, input(open).countLine], ["1 place left", 0, "0 of 2"]);
    const three = sizeLib.openOffersByGroup([1, 2, 3].map(() => ({ result: { outcome: "accept", group: { id: "g1" } }, reply: null })));
    assert.deepEqual([input(three).left, input(three).over], ["1 over", true]);
  });
});

// CHANGED ON PURPOSE: the seat is made by "Send my ask", not by the press on the offer's page, and a first session
// already behind them no longer stops the ask (a passed day stands, as everywhere a day is kept).
describe("12. an offer with no day to answer by, and a different group", () => {
  test("the seat Send my ask makes is asked by the day of the group's first session, so the page offers the way", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    withGroups();
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    assert.equal((await cardOf("bea")).offered.different, true, "the page offers the way");
    assert.equal((await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER)).state, "ask");
    const sent = await askAs("bea", [OTHER_GROUP]);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const seat = seatsLib.normalizeCourseEnrolment(`${RUN.agiSpring}__bea`, read(seatPath("bea")));
    assert.deepEqual([seat.groupReplyBy, seat.groupAcceptedAt], ["2027-02-15", undefined]);
    assert.ok(seatsLib.groupAnswerAsked(seat));
  });

  test("once that first session has passed, the way is still offered and the seat is asked by that day: nobody who chose no group is told a group can’t be chosen", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    withGroups();
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    world.db.poke(appPath("bea"), { "result.group.firstSession": "2026-01-05" });
    assert.equal((await cardOf("bea")).offered.different, true);
    const sent = await askAs("bea", [OTHER_GROUP]);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(read(seatPath("bea")).groupReplyBy, "2026-01-05");
    const source = stripSource(readFileSync(join(ROOT, "src/lib/applications/intakes/apply/replyStore.ts"), "utf8"));
    assert.ok(!source.includes("GROUP_ASK_REFUSAL"), "the reply no longer refuses in the words for a group ticked");
  });
});

describe("13. a named group that has gone is said on the page as it loads", () => {
  test("the sentence in place of the box and the choices, Decline still gives the place back", async () => {
    withGroups({ replyBy: REPLY_LATER });
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    assert.equal((await cardOf("bea")).offered.gone, false);
    world.db.poke(groupPath(SPRING_GROUP), { archived: true });
    const card = await cardOf("bea");
    assert.deepEqual([card.offered.gone, card.offered.different], [true, false]);
    assert.equal(rulesLib.OFFER_GROUP_GONE, "That group no longer meets, so this place can’t be accepted from here. Email ai-safety@uonsu.com and we’ll sort it out.");
    const source = stripSource(readFileSync(join(ROOT, "src/features/applications/applyIntake/OutcomeCard.tsx"), "utf8"));
    assert.ok(source.includes("gone={offered.gone ? W.OFFER_GROUP_GONE : null}"), "the card hands the sentence to the group's box");
    const declined = await reply("bea", { answer: "cannot", reason: "" });
    assert.equal(declined.status, 200);
    assert.equal(read(rowPath("bea")).status, "withdrawn");
  });
});

describe("14. both the group and the intake would go over: both in the one question, one yes", () => {
  test("the decider is asked both, and one yes sends past both", async () => {
    withGroups({
      places: 1,
      over: { [groupPath(SPRING_GROUP)]: groupDoc({ runId: RUN.agiSpring, name: "Group A", capacity: 1, facilitatorUids: [] }) },
    });
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP, confirmOverPlaces: true })).ok, true);
    const before = everything();
    const asked = await offerNow("tess", "ines", { groupId: SPRING_GROUP });
    assert.deepEqual([asked.ok, asked.error], [false, "That’s 2 offers for 1 place. That’s 2 offers for 1 place in Group A. Send anyway?"]);
    assert.deepEqual(asked.overPlaces, { offers: 2, places: 1, group: { offers: 2, places: 1, name: "Group A" } });
    assert.equal(everything(), before);
    assert.equal((await offerNow("tess", "ines", { groupId: SPRING_GROUP, confirmOverPlaces: true })).ok, true);
    assert.equal(modelLib.overPlacesQuestion({ offers: 13, places: 12 }), "That’s 13 offers for 12 places. Send anyway?", "the intake's alone, as before");
  });
});

const sendAllLib = await lib("applications", "intakes", "decide", "sendAll.ts");

describe("15. Preview email on a Ready to send row that names a group shows the email that will go", () => {
  test("before and after groups go out: the box and three choices, never the no-group form, never a refusal for a row whose Send works", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    for (const groupsOut of [GROUPS_OUT, "2027-01-10"]) {
      withGroups({ groupsOut, replyBy: REPLY_LATER });
      assert.equal((await decide("tess", "bea", acceptIn(SPRING_GROUP))).ok, true);
      const ready = await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE);
      assert.equal(ready.value.ready.find((row) => row.uid === "bea").blocked, null, "its Send works");
      for (const who of ["tess", "zach"]) {
        const preview = await readLib.readPreview(world.db, as(who), TERM, INTAKE, "bea");
        assert.equal(preview.ok, true, `${groupsOut} ${who}: ${JSON.stringify(preview)}`);
        assert.equal(preview.value.offer.promise, null, "no promised day");
        assert.deepEqual(preview.value.offer.box, ["Group A", "Mondays, 6pm to 7:30pm", "Room B12", "First session: Mon 15 Feb"]);
        assert.deepEqual(preview.value.offer.choices, ["Accept my place and this group", "I’d like a different group", "Decline"]);
      }
    }
    // A row with no group once groups have gone out is refused as its send is; a group closed since, as its row says.
    assert.equal((await decide("tess", "ines")).ok, true);
    const plain = await readLib.readPreview(world.db, as("tess"), TERM, INTAKE, "ines");
    assert.deepEqual([plain.ok, plain.error], [false, daysLib.groupsDayGone("Sun 10 Jan")]);
    world.db.poke(groupPath(SPRING_GROUP), { archived: true });
    const closed = await readLib.readPreview(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.deepEqual([closed.ok, closed.error], [false, "That group no longer meets. Choose another group."]);
    assert.equal((await readLib.readPreview(world.db, as("lloyd"), TERM, INTAKE, "bea")).ok, false, "a reviewer reads nothing");
  });
});

describe("16. Send n now asks each group's places question too, and its yes sends them", () => {
  const twoInA = (options = {}) => {
    withGroups({
      groupsOut: "2027-01-10",
      replyBy: REPLY_LATER,
      ...options,
      over: { [groupPath(SPRING_GROUP)]: groupDoc({ runId: RUN.agiSpring, name: "Group A", capacity: 1, facilitatorUids: [] }) },
    });
  };

  test("past the group's size the one question names the group; with the intake's too, both lines; the yes sends them all", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    for (const [places, question] of [
      [24, "That’s 2 offers for 1 place in Group A. Send anyway?"],
      [1, "That’s 2 offers for 1 place. That’s 2 offers for 1 place in Group A. Send anyway?"],
    ]) {
      twoInA({ places });
      for (const uid of ["bea", "ines"]) assert.equal((await decide("tess", uid, acceptIn(SPRING_GROUP))).ok, true);
      const before = everything();
      const asked = await sendAllLib.sendAllReady(world.db, as("tess"), TERM, INTAKE, null, LATER);
      assert.deepEqual([asked.ok, asked.status, asked.error], [false, 409, question]);
      assert.deepEqual(asked.overPlaces.groups, [{ id: SPRING_GROUP, offers: 2, places: 1, name: "Group A" }]);
      assert.equal(modelLib.overPlacesQuestion(asked.overPlaces), question, "the screen draws the same question");
      assert.equal(everything(), before, "nothing sent");
      const yes = await sendAllLib.sendAllReady(world.db, as("tess"), TERM, INTAKE, null, LATER, () => 0, true);
      assert.equal(yes.ok, true, JSON.stringify(yes));
      assert.deepEqual([yes.value.sent, yes.value.pastPlaces], [2, undefined]);
    }
  });

  test("within the group's places nothing is asked, and one-at-a-time Send still asks as before", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    twoInA();
    assert.equal((await decide("tess", "bea", acceptIn(SPRING_GROUP))).ok, true);
    assert.equal((await decide("tess", "ines", acceptIn(OTHER_GROUP))).ok, true);
    const done = await sendAllLib.sendAllReady(world.db, as("tess"), TERM, INTAKE, null, LATER);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.sent, 2);
  });
});

const archiveRead = await lib("courses", "groupArchive", "read.ts");
const archivePlan = await lib("courses", "groupArchive", "plan.ts");
const archiveWords = await lib("courses", "groupArchive", "words.ts");
const placingWords = await lib("applications", "intakes", "placing", "words.ts");
const sendFactsLib = await lib("applications", "intakes", "placing", "sendFacts.ts");

describe("17. a group that unanswered offers name is not empty, and cannot be closed under them", () => {
  test("the board: no empty stop, the foot says how many are offered it; with none offered it is empty as before", () => {
    const board = (openOffers) =>
      boardLib.placingBoardOf({
        roundId: TERM, programmeId: INTAKE, runId: RUN.agiSpring, choice: "all", kind: "fellowship",
        grid: { startHour: 8, endHour: 22, slotMinutes: 30, days: [0, 1, 2, 3, 4, 5, 6] }, peoplePerGroup: 2,
        groups: [{ id: "g1", name: "Group D", session: { weekday: 1, startTimeLocal: "18:00", durationMinutes: 90 }, campus: null, facilitatorUids: ["rahul"], room: "Room 1", capacity: null }],
        people: [], facilitators: [], offered: [], heldBack: new Set(), otherPlaces: new Map(), askElsewhereTested: false,
        ...(openOffers ? { openOffers } : {}),
      });
    const offered = board(sizeLib.openOffersByGroup([1, 2].map(() => ({ result: { outcome: "accept", group: { id: "g1" } }, reply: null }))));
    assert.deepEqual(offered.send.empty, [], "not empty");
    assert.equal(sendFactsLib.stopsSending(sendFactsLib.sendStops(offered.send)), false, "it stops nothing");
    assert.deepEqual(offered.foot.pills.map((pill) => pill.text), ["Group D has nobody in it yet: 2 offers wait for an answer"]);
    assert.equal(placingWords.offeredOnlyPill("Group D", 1), "Group D has nobody in it yet: 1 offer waits for an answer");
    const none = board(null);
    assert.deepEqual(none.send.empty, [{ id: "g1", name: "Group D" }]);
    assert.deepEqual(none.foot.pills.map((pill) => pill.text), ["Group D is empty"]);
  });

  test("closing it (and so removing it) is refused while an unanswered offer names it, in words that say how many and what to do; once withdrawn it may", async () => {
    await offeredInA("tess", { replyBy: REPLY_LATER });
    const refusalNow = async () => archivePlan.archiveRefusal(await archiveRead.readGroupArchiveFacts(world.db, SPRING_GROUP, LATER), LATER);
    const refused = await refusalNow();
    assert.equal(refused?.error, "Group A is named in 1 offer not answered yet. Archive it once that person has declined, or withdraw the offer in Offers.");
    assert.equal(archiveWords.openOffersWords("Group A", 2), "Group A is named in 2 offers not answered yet. Archive it once they have declined, or withdraw the offers in Offers.");
    assert.equal((await withdraw("tess", "bea")).ok, true);
    assert.equal((await refusalNow())?.error ?? null, null, "a withdrawn offer names it no more");
    // Answered: the person is in it, which refuses as before (people), never as an offer.
    await offeredInA("tess", { replyBy: REPLY_LATER });
    assert.equal((await reply("bea", { answer: "coming", groupId: SPRING_GROUP })).status, 200);
    assert.notEqual((await refusalNow())?.error, refused.error);
  });

  test("an offer whose person staff have since seated in another group names it no more: no open offer, and staff may archive it", async () => {
    await offeredInA("tess", { replyBy: REPLY_LATER });
    const facts = () => archiveRead.readGroupArchiveFacts(world.db, SPRING_GROUP, LATER);
    assert.equal((await facts()).openOffers, 1);
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, courseId: read(runPath()).courseId, uid: "bea", groupId: OTHER_GROUP, status: "active", role: "learner" });
    assert.equal((await facts()).openOffers, 0, "the seat wins in the count");
    assert.equal(archivePlan.archiveRefusal(await facts(), LATER)?.error ?? null, null, "the offered group may be archived");
    // The places count: the same rule, wherever the run's seats were read.
    const offer = { uid: "bea", result: { outcome: "accept", group: { id: SPRING_GROUP } }, reply: null };
    assert.deepEqual([...sizeLib.openOffersByGroup([offer])], [[SPRING_GROUP, 1]]);
    assert.deepEqual([...sizeLib.openOffersByGroup([offer], new Map([["bea", OTHER_GROUP]]))], []);
    assert.deepEqual([...sizeLib.openOffersByGroup([offer], new Map([["bea", SPRING_GROUP]]))], [[SPRING_GROUP, 1]], "seated in the group it names: its own count, as before");
  });

  /** Staff seat somebody holding an open offer in another group before they answer. */
  const seatedBy = (uid, groupId) =>
    world.db.seed(seatPath(uid), { runId: RUN.agiSpring, courseId: read(runPath()).courseId, uid, groupId, status: "active", role: "learner" });

  test("an offer whose person staff seated in another group holds no place in the group it named: the decider's choices and the send's own count read as the board does", async () => {
    withGroups({ over: { [groupPath(SPRING_GROUP)]: groupDoc({ runId: RUN.agiSpring, name: "Group A", capacity: 1, facilitatorUids: [] }) } });
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    const choiceIn = async () => (await call("tess", panelRoute.GET, { ...P(), uid: "ines" })).body.panel.offer.groups.find((group) => group.id === SPRING_GROUP);
    const readyIn = async () => (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.groups.find((group) => group.id === SPRING_GROUP);
    assert.equal((await choiceIn()).places, "0 places left", "Bea's open offer holds the one place");
    assert.equal((await readyIn()).places, "0 places left");
    seatedBy("bea", OTHER_GROUP);
    assert.equal((await choiceIn()).places, "1 place left", "seated in Group B, Bea's offer holds no place in Group A");
    assert.equal((await readyIn()).places, "1 place left");
    // The send's own count, in its transaction: no "Send anyway?" for the one place there is.
    const sent = await offerNow("tess", "ines", { groupId: SPRING_GROUP });
    assert.equal(sent.ok, true, JSON.stringify(sent));
  });

  test("an offer whose person staff seated in another group holds no place there on the page for asking for a different group, nor in the lead's view of the ask", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    // Group B with one place: Ines's offer naming it fills it, until staff seat Ines in Group A.
    withGroups({
      replyBy: REPLY_LATER,
      over: { [groupPath(OTHER_GROUP)]: groupDoc({ runId: RUN.agiSpring, name: "Group B", capacity: 1, facilitatorUids: [], session: { ...groupDoc().session, weekday: 3 } }) },
    });
    assert.equal((await offerNow("tess", "ines", { groupId: OTHER_GROUP })).ok, true);
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    const placesOnPage = async () => (await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER)).rows.find((row) => row.groupId === OTHER_GROUP).places;
    assert.equal(await placesOnPage(), 0, "Ines's open offer holds Group B's one place");
    seatedBy("ines", SPRING_GROUP);
    assert.equal(await placesOnPage(), 1, "seated in Group A, Ines's offer holds no place in Group B: never Full");
    // Bea asks for Group B: the lead's view of the ask has a place in it.
    assert.equal((await askAs("bea", [OTHER_GROUP], "Labs run late on Mondays.")).status, 200);
    const view = (await offersLib.loadOffersView(world.db, as("tess"), TERM, INTAKE, LATER)).view;
    assert.deepEqual(view.chase.asks.bea.choices.map((each) => [each.groupId, each.places, each.full]), [[OTHER_GROUP, "1 place left", false]]);
  });

  test("a refusal of \"Send my ask\" stays under the form in its own words: the page is drawn again only once the ask is stored", () => {
    const form = readFileSync(join(ROOT, "src/features/applications/applyIntake/GroupAskForm.tsx"), "utf8");
    assert.match(form, /if \(response\.ok \|\| answer\?\.error === A\.GROUP_ASK_REFUSAL\.alreadyAsked\) startRedraw\(\(\) => router\.refresh\(\)\);/);
    assert.equal((form.match(/router\.refresh\(\)/g) ?? []).length, 1, "a second redraw would replace the refusal with the not-here card");
  });
});

const chaseLib = await lib("applications", "intakes", "decide", "chase.ts");
const chaseWordsLib = await lib("applications", "intakes", "decide", "chaseWords.ts");
const groupAskLib = await lib("applications", "intakes", "apply", "groupAsk.ts");
const whenFreeLib = await lib("applications", "intakes", "whenFree", "read.ts");

describe("18. the rest of the review", () => {
  test("Remind everyone counts only the people it emails: an offer whose group has closed is left out with a reason of its own", async () => {
    await offeredInA("tess", { replyBy: REPLY_LATER });
    world.db.poke(groupPath(SPRING_GROUP), { archived: true });
    const asked = await remindLib.remindEveryone(world.db, as("tess"), TERM, INTAKE, { hours: 24, emails: 1 }, LATER);
    assert.deepEqual([asked.ok, asked.error], [false, remindLib.COUNT_CHANGED], "nobody to email, so a dialog that said 1 is refused");
    const none = await remindLib.remindEveryone(world.db, as("tess"), TERM, INTAKE, { hours: 24, emails: 0 }, LATER);
    assert.deepEqual([none.ok, none.value.emailed, none.value.skipped], [true, 0, 0]);
    assert.equal(chaseLib.remindEveryoneAt([{ uid: "bea", reminders: 0, gone: false, closed: true, lastEmailedAt: null }], 24, LATER).leftOut.closed, 1);
    assert.equal(
      chaseWordsLib.leftOutLine({ emailed: 0, most: 0, gone: 0, closed: 2 }, 24).reasons,
      "2 were offered a group that no longer meets.",
    );
    // ADDED: as the Offers view draws it, through the line it builds from both halves' left-out counts.
    const view = (await offersLib.loadOffersView(world.db, as("tess"), TERM, INTAKE, LATER)).view;
    assert.deepEqual(view.chase.everyone.windows.find((each) => each.hours === 24).leftOut, { lead: "1 person is left out:", reasons: "1 was offered a group that no longer meets." });
  });

  test("every reason either half of Remind everyone leaves somebody out for is drawn on the Offers view's line", async () => {
    const groupChaseLib = await lib("applications", "intakes", "decide", "groupChase.ts");
    const placeKeys = Object.keys(chaseLib.remindEveryoneAt([], 24, LATER).leftOut);
    const groupKeys = Object.keys(groupChaseLib.groupEveryoneAt([], 24, LATER, true).leftOut);
    const drawn = stripSource(readFileSync(join(ROOT, "src/lib/applications/intakes/decide/offersChase.ts"), "utf8"));
    const line = drawn.slice(drawn.indexOf("leftOut: leftOutLine("), drawn.indexOf("hours,", drawn.indexOf("leftOut: leftOutLine(")));
    for (const key of placeKeys) assert.match(line, new RegExp(`(?<!byGroup\\.)leftOut\\.${key}\\b`), `the place half's ${key} is drawn`);
    for (const key of groupKeys) assert.match(line, new RegExp(`byGroup\\.leftOut\\.${key}\\b`), `the group half's ${key} is drawn`);
  });

  test("the seat wins: seated by staff in another group before answering, the page offers the place alone, the plain yes takes it, and Send groups asks about their group", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: LATER });
    await offeredInA("tess", { replyBy: REPLY_LATER });
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, courseId: read(runPath()).courseId, uid: "bea", groupId: OTHER_GROUP, status: "active", role: "learner" });
    const card = await cardOf("bea");
    assert.deepEqual([card.offered, card.group, card.namedGroup], [null, null, true], "an offer with no group named");
    const before = everything();
    const named = await reply("bea", { answer: "coming", groupId: SPRING_GROUP });
    assert.deepEqual([named.status, named.body.error], [409, rulesLib.GROUP_CHANGED]);
    assert.equal(everything(), before);
    assert.equal((await reply("bea", { answer: "coming" })).status, 200, "the plain yes");
    assert.equal(read(seatPath("bea")).groupId, OTHER_GROUP, "the seat is left as staff made it");
    const coming = applicationOf("bea");
    assert.deepEqual(whenFreeLib.sendPlaceOf(coming, OTHER_GROUP), { via: "offer", namedGroup: false, saidYes: true }, "asked about the group they are in");
    assert.deepEqual(whenFreeLib.sendPlaceOf(coming, SPRING_GROUP), { via: "offer", namedGroup: true, saidYes: true }, "the offered group: never asked");
  });

  test("a kept group that cannot be read: the page says the group no longer meets, with Decline alone", async () => {
    withGroups({ replyBy: REPLY_LATER });
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    world.db.poke(appPath("bea"), { "result.group.when": 7 });
    const card = await cardOf("bea");
    assert.deepEqual([card.offered.gone, card.offered.different], [true, false]);
    assert.equal((await reply("bea", { answer: "cannot", reason: "" })).status, 200, "Decline gives the place back");
  });

  test("a group of another run is refused; the lead of another intake and a reviewer are refused; open offers count in the ask page's places left", async () => {
    withGroups({ replyBy: REPLY_LATER, over: { "courseGroups/other-run__grp00001": groupDoc({ runId: RUN_TWO, name: "Group Z", facilitatorUids: [] }) } });
    const before = everything();
    const other = await offerNow("tess", "bea", { groupId: "other-run__grp00001" });
    assert.deepEqual([other.ok, other.error], [false, "That group no longer meets. Choose another group."]);
    assert.equal(everything(), before);
    // Ines is offered Group B: one of its places, on Bea's ask page.
    assert.equal((await offerNow("tess", "ines", { groupId: OTHER_GROUP })).ok, true);
    assert.equal((await offerNow("tess", "bea", { groupId: SPRING_GROUP })).ok, true);
    const page = await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER);
    const stored = read(groupPath(OTHER_GROUP));
    const alone = groupAskLib.groupPlacesLeft({ capacity: stored.capacity ?? null, memberCount: stored.memberCount ?? 0 }, null);
    assert.equal(page.rows.find((row) => row.groupId === OTHER_GROUP).places, alone - 1, "Ines's open offer is one of Group B's places");
    // The lead of another intake, a reviewer and committee with no role here.
    for (const who of ["nadia", "lloyd", "yusuf"]) {
      const refused = await offerNow(who, "cora", { groupId: SPRING_GROUP });
      assert.equal(refused.ok, false, who);
    }
  });

  test("the choice's first option once a group must be named, and Ready to send's top line only over a row it holds back", async () => {
    assert.equal(modelLib.CHOOSE_A_GROUP, "Choose a group");
    for (const file of ["DecidePanel.tsx", "ReadyToSendScreen.tsx"]) {
      const source = stripSource(readFileSync(join(ROOT, "src/features/applications/intakeReview", file), "utf8"));
      assert.ok(source.includes("? CHOOSE_A_GROUP : NO_GROUP_YET"), file);
    }
    const screen = stripSource(readFileSync(join(ROOT, "src/features/applications/intakeReview/ReadyToSendScreen.tsx"), "utf8"));
    assert.ok(screen.includes("row.blocked === view.placesBlocked) ? ("), "the top line is drawn only over a row it holds back");
  });
});

// ---------------------------------------------------------------------------
// 19. Remind everyone over every way of waiting at once
// ---------------------------------------------------------------------------

const publishLib = await lib("courses", "allocationPublish.ts");
CAST.wen ??= session("wen", "member", false, NAMES.wen);

describe("19. Remind everyone, over people waiting about a place and about a group, in one press", () => {
  test("an offer with no group, an offer naming a group, somebody asked by Send groups, somebody whose ask from an offer was written back, and an open ask left out: the count is the emails", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: LATER });
    withGroups({
      replyBy: REPLY_LATER,
      apps: ["bea", "ines", "cora", "dina", "wen"],
      over: {
        "users/wen": userDoc(CAST.wen),
        // The group email's own test, current: a group answer's reminder is that email with one line above it.
        [`courseNudges/publishtest__${RUN.agiSpring}`]: { kind: "allocation-test", runId: RUN.agiSpring, byUid: "tess", at: t(0), wording: "w", answerWording: publishLib.groupAnswerFingerprint() },
      },
    });
    const offer = async (uid, input) => {
      if (!input.groupId) await decide("tess", uid);
      const sent = input.groupId ? await offerNow("tess", uid, input) : await send("tess", uid, input);
      assert.equal(sent.ok, true, `${uid} ${JSON.stringify(sent)}`);
      assert.equal((await deliver("tess", uid, sent)).emailed, true, uid);
    };
    // Waiting about their place: Ines (no group), Bea (Group A named).
    await offer("ines", {});
    await offer("bea", { groupId: SPRING_GROUP });
    // Waiting about their group: Cora, who said yes to an offer with no group and whom Send groups asked about Group A.
    await offer("cora", {});
    assert.equal((await reply("cora", { answer: "coming" })).status, 200);
    world.db.seed(seatPath("cora"), {
      runId: RUN.agiSpring, courseId: read(runPath()).courseId, uid: "cora", groupId: SPRING_GROUP, status: "active", role: "learner",
      allocatedEmailAt: t(5), allocatedEmailDelivery: "sent", toldGroupId: SPRING_GROUP, groupReplyBy: "2027-02-08",
    });
    // And Dina, seated from her offer by her ask for a different group, which the lead then wrote back to.
    await offer("dina", { groupId: SPRING_GROUP });
    assert.equal((await askAs("dina", [OTHER_GROUP])).status, 200);
    assert.equal((await call("tess", decideAskRoute.POST, { ...P() }, { body: { action: "test" } })).status, 200);
    const wrote = await call("tess", decideAskRoute.POST, { ...P() }, { body: { action: "write-back", requestId: asksOf("dina")[0].id, words: "Group B is full, sorry." } });
    assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
    // Left out: Wen, seated from her offer by an ask still open.
    await offer("wen", { groupId: SPRING_GROUP });
    assert.equal((await askAs("wen", [OTHER_GROUP])).status, 200);

    const view = (await offersLib.loadOffersView(world.db, as("tess"), TERM, INTAKE, LATER)).view;
    const window = view.chase.everyone.windows.find((each) => each.hours === 24);
    assert.deepEqual(window.rows.map((row) => [row.uid, row.group === true]).sort(), [["bea", false], ["cora", true], ["dina", true], ["ines", false]]);
    assert.equal(window.count, 4);
    assert.equal(window.leftOut.lead, "1 person is left out:");
    assert.match(window.leftOut.reasons, /^1 asked for a different group/);

    world.mail.length = 0;
    const done = await remindLib.remindEveryone(world.db, as("tess"), TERM, INTAKE, { hours: 24, emails: window.count }, LATER);
    assert.deepEqual([done.ok, done.value], [true, { emailed: 4, failed: 0, skipped: 0 }], JSON.stringify(done));
    assert.equal(world.mail.length, window.count, "the button's count is the emails sent");
    const groupReminders = world.mail.filter((mail) => mail.kind === "group-reminder");
    assert.deepEqual(groupReminders.map((mail) => mail.to).sort(), [read("users/cora").email, read("users/dina").email].sort());
    for (const mail of groupReminders) assert.ok(JSON.stringify(mail).includes("A reminder: we haven’t had your answer yet."), mail.to);
    const wens = [read("users/wen").email, read(appPath("wen")).email];
    assert.ok(!world.mail.some((mail) => wens.includes(mail.to)), "an open ask is left out");
  });
});

describe("20. \"Sending this accepts your place\" is for somebody asking straight from an unanswered offer alone", () => {
  test("a second ask after a Write back reads as their group's page, not the offer's", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: LATER });
    await offeredInA("tess", { replyBy: REPLY_LATER });
    assert.equal((await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER)).fromOffer, true, "straight from the offer");
    assert.equal((await askAs("bea", [OTHER_GROUP])).status, 200);
    assert.equal((await call("tess", decideAskRoute.POST, { ...P() }, { body: { action: "test" } })).status, 200);
    const wrote = await call("tess", decideAskRoute.POST, { ...P() }, { body: { action: "write-back", requestId: asksOf("bea")[0].id, words: "Group B is full, sorry." } });
    assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
    const again = await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER);
    assert.deepEqual([again.state, again.fromOffer], ["ask", false]);
  });

  test("somebody staff seated in another group, whom Send groups then asked, reads their group's page", async (context) => {
    // The suite's own day, never the machine's clock: the reply below goes through the reply route.
    context.mock.timers.enable({ apis: ["Date"], now: LATER });
    await offeredInA("tess", { replyBy: REPLY_LATER });
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, courseId: read(runPath()).courseId, uid: "bea", groupId: OTHER_GROUP, status: "active", role: "learner" });
    assert.equal((await reply("bea", { answer: "coming" })).status, 200);
    world.db.poke(seatPath("bea"), { allocatedEmailAt: t(6), allocatedEmailDelivery: "sent", toldGroupId: OTHER_GROUP, groupReplyBy: "2027-02-08" });
    const page = await askStore.loadGroupAskPage(world.db, "bea", TERM, INTAKE, LATER);
    assert.deepEqual([page.state, page.fromOffer], ["ask", false]);
  });
});
