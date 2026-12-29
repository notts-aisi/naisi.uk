/**
 * A PLACE IS NEVER SENT, OR GIVEN, WHILE THE INTAKE'S WEEK 1 IS NOT SET (run
 * via `npm test`; no emulator, no credentials).
 *
 * A place's email says "Week 1 starts on {day}.", and the person's own page
 * says when the course starts. So every way a place first goes out waits for
 * the intake's week 1, as it waits for the day groups go out, and is refused
 * in ONE sentence that says where to set the day, the pair of that one:
 *
 *  1. THE SENDERS, each refused as the intake's lead and as an admin, with
 *     nothing written and nobody emailed: Send from Ready to send (one),
 *     Send to many, "Offer and send now" (the decide panel, and the offers
 *     view's "Offer a place" on the waiting list, which opens it), and a
 *     place given by hand, with its email and without.
 *  2. With week 1 set, each goes as it does today, and the place's email
 *     says the day.
 *  3. A reminder of an offer ALREADY sent with no week 1 (sent before this
 *     rule) is not stopped, and leaves the week 1 sentence out as it always
 *     did.
 *  4. The days a first send is drawn with (Ready to send, the panel, the
 *     preview) ask week 1 after the day groups go out, in the same order the
 *     send itself does; a send that may have reached the person keeps the
 *     days it stored.
 *
 * Real: the routes, the deciding and adding libraries, the store's
 * transactions and the emails' words. Faked: the session, the store, the
 * clock, the rate limit and the mail door.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { INTAKE, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { RUN } from "./lib/perCourseTermWorld.mjs";
import { makePeopleWorld } from "./lib/peopleWorld.mjs";

/** Mon 1 Feb 2027, noon in London: four days before the groups go out. */
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });
process.env.NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://naisi.invalid";

const w = await makePeopleWorld("__weekOneFirst", [
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return 'people'; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
  // Each test starts the limiter afresh: the suite presses far more than one person would.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__weekOneFirstHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world } = w;

const R = {
  send: await w.formRoute("programmes", "[programmeId]", "decide", "send"),
  sendAll: await w.formRoute("programmes", "[programmeId]", "decide", "send-all"),
  remind: await w.formRoute("programmes", "[programmeId]", "decide", "remind"),
  add: await w.formRoute("programmes", "[programmeId]", "people", "add"),
};
const offerDays = await w.lib("applications", "intakes", "apply", "offerDays.ts");
const placeDays = await w.lib("applications", "intakes", "decide", "placeDays.ts");
const decideStore = await w.lib("applications", "intakes", "decide", "store.ts");
const decideWords = await w.lib("applications", "intakes", "decide", "words.ts");
const outcomeTest = await w.lib("applications", "intakes", "decide", "outcomeTest.ts");
const byHandWords = await w.lib("applications", "intakes", "byHand", "words.ts");
const emailTestLib = await w.lib("applications", "intakes", "byHand", "emailTest.ts");

const SPRING = RUN.agiSpring;
const GROUP_A = "agi-spring-2027-group-a__grp00011";
/** Fri 5 Feb: the day the intake's groups go out, still to come. */
const GROUPS_DAY = "2027-02-05";
/** Mon 8 Feb: week 1, once it is set. */
const WEEK_ONE = "2027-02-08";
const at = (iso) => new Date(iso);

CAST.cora = CAST.cora ?? session("cora", "member", false, "Cora Hale");
CAST.rahul = CAST.rahul ?? session("rahul", "member", false, "Rahul Mehta");

const sentApp = (uid, extra = {}) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}@example.com`, displayName: CAST[uid].displayName, via: "form",
  stage: "sent", answers: {}, sharedSnapshot: null, sentAt: at("2027-01-20T10:00:00Z"), afterDeadline: false,
  createdAt: at("2027-01-18T10:00:00Z"), updatedAt: at("2027-01-20T10:00:00Z"), ...extra,
});

/** Every outcome email and both emails of a place given by hand tested to somebody's own address, as worded now. */
function testedEmails() {
  const tests = {};
  for (const kind of decideWords.OUTCOME_EMAIL_KINDS) {
    tests[kind] = { byUid: "tess", at: at("2027-01-25T10:00:00Z"), wording: outcomeTest.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  }
  for (const email of ["added", "join-link"]) {
    tests[email === "added" ? "added-by-hand" : "join-link"] = { byUid: "tess", at: at("2027-01-25T10:00:00Z"), wording: emailTestLib.byHandFingerprint(email), to: "me" };
  }
  return tests;
}

/**
 * Spring 2027's first intake as a new intake stands before its week 1 is set:
 * its run has no first day, its groups go out on Fri 5 Feb, Bea's application
 * is decided a place and waiting to be sent, Ines's is sent and undecided, and
 * Cora has an account and no record here. Every email is tested.
 */
function seed({ week1 = null } = {}) {
  const base = applySeed({ intake: { places: 24, week1 } });
  base[`courseRuns/${SPRING}`] = runDoc({
    label: "Spring 2027", status: "applications-open", startDate: week1 ?? "", groupsGoOutOn: GROUPS_DAY,
    weekPlan: Array.from({ length: 8 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` })),
  });
  base[`courseGroups/${GROUP_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["rahul"], capacity: 12, memberCount: 0 });
  for (const uid of ["cora", "rahul"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[appPath("bea")] = sentApp("bea");
  base[appPath("ines")] = sentApp("ines");
  base[settingsPath(INTAKE)] = { ...base[settingsPath(INTAKE)], outcomeWording: {}, emailTests: testedEmails() };
  return base;
}

async function fresh(options) {
  globalThis.__weekOneFirstHits?.clear();
  w.reset(seed(options));
  w.at(NOW);
  const decided = await decideStore.changeDecision(
    world.db,
    w.sessionOf("tess"),
    TERM,
    INTAKE,
    "bea",
    { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null },
    NOW,
  );
  assert.equal(decided.ok, true, JSON.stringify(decided));
  world.mail.length = 0;
}

const P = { roundId: TERM, programmeId: INTAKE };
const post = (who, route, body) => w.call(who, route.POST, P, { body });
const read = (path) => world.db.read(path);
const SENDERS = [
  ["Send, from Ready to send", (who) => post(who, R.send, { uid: "bea", message: "" })],
  ["Offer and send now", (who) => post(who, R.send, { uid: "ines", message: "", offerNow: true })],
  ["Add, with its email", (who) => post(who, R.add, { uid: "cora", groupId: null, email: true, warningsSeen: [] })],
  ["Add, without emailing", (who) => post(who, R.add, { uid: "cora", groupId: null, email: false, warningsSeen: [] })],
];
const refusalOf = (label) => (label.startsWith("Add") ? byHandWords.WEEK_ONE_TO_ADD : offerDays.SET_WEEK_ONE_FIRST);

// ---------------------------------------------------------------------------
// 1. Every sender, refused while week 1 is not set
// ---------------------------------------------------------------------------

describe("1. with week 1 not set, no place is sent or given, by anybody", () => {
  for (const who of ["tess", "zach"]) {
    for (const [label, press] of SENDERS) {
      test(`${label}, as ${who === "tess" ? "the intake's lead" : "an admin"}: refused in the sentence that says where to set week 1; nothing written, nobody emailed`, async () => {
        await fresh();
        const before = w.everything();
        const answer = await press(who);
        assert.deepEqual([answer.status, answer.body.error], [409, refusalOf(label)], JSON.stringify(answer.body));
        assert.equal(w.everything(), before, "a refused press wrote something");
        assert.deepEqual(world.mail, [], "a refused press emailed somebody");
      });
    }
    test(`Send to many, as ${who === "tess" ? "the intake's lead" : "an admin"}: nothing sent, the first refusal is the week 1 sentence, nobody emailed`, async () => {
      await fresh();
      const all = await post(who, R.sendAll, { uids: ["bea"] });
      assert.deepEqual([all.status, all.body.sent, all.body.skipped, all.body.firstRefusal], [200, 0, 1, offerDays.SET_WEEK_ONE_FIRST], JSON.stringify(all.body));
      assert.equal(read(appPath("bea")).result, undefined);
      assert.deepEqual(world.mail, []);
    });
  }

  test("the two sentences, each the pair of the one for the day groups go out", () => {
    assert.equal(
      offerDays.SET_WEEK_ONE_FIRST,
      "Set when week 1 starts, in Settings under Dates, before you send an offer: the email tells people the day week 1 starts.",
    );
    assert.equal(byHandWords.WEEK_ONE_TO_ADD, "Set when week 1 starts, in Settings under Dates, before you add somebody: a place tells them the day week 1 starts.");
    for (const [ours, theirs] of [
      [offerDays.SET_WEEK_ONE_FIRST, offerDays.SET_GROUPS_DAY_FIRST],
      [byHandWords.WEEK_ONE_TO_ADD, byHandWords.DAY_TO_EMAIL],
    ]) {
      assert.match(ours, /^Set when week 1 starts, in Settings under Dates, /);
      assert.match(theirs, /^Set when groups go out, in Settings under Dates, /);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. With week 1 set, as today
// ---------------------------------------------------------------------------

describe("2. with week 1 set, every sender goes as it does today", () => {
  for (const who of ["tess", "zach"]) {
    test(`as ${who === "tess" ? "the intake's lead" : "an admin"}: Send emails Bea a place, naming week 1; Offer and send now, and Add without emailing, each give the place`, async () => {
      await fresh({ week1: WEEK_ONE });
      const sent = await post(who, R.send, { uid: "bea", message: "" });
      assert.equal(sent.status, 200, JSON.stringify(sent.body));
      assert.equal(read(appPath("bea")).result.outcome, "accept");
      assert.deepEqual(world.mail.map((message) => message.to), ["bea@example.com"]);
      assert.ok(JSON.stringify(world.mail[0]).includes("Week 1 starts on Mon 8 Feb."), "the place's email names week 1");
      world.mail.length = 0;
      const now = await post(who, R.send, { uid: "ines", message: "", offerNow: true });
      assert.equal(now.status, 200, JSON.stringify(now.body));
      assert.equal(read(appPath("ines")).result.outcome, "accept");
      world.mail.length = 0;
      const added = await post(who, R.add, { uid: "cora", groupId: null, email: false, warningsSeen: [] });
      assert.equal(added.status, 200, JSON.stringify(added.body));
      assert.equal(read(appPath("cora")).via, "hand");
      assert.deepEqual(world.mail, [], "added without emailing");
    });
  }
});

// ---------------------------------------------------------------------------
// 3. An offer already sent
// ---------------------------------------------------------------------------

describe("3. a reminder of an offer already sent, before week 1 waited, is not stopped", () => {
  test("Bea's offer, sent with no week 1 on it: the reminder goes, as the lead and as an admin, and says no week 1", async () => {
    for (const who of ["tess", "zach"]) {
      await fresh({ week1: WEEK_ONE });
      assert.equal((await post("tess", R.send, { uid: "bea", message: "" })).status, 200);
      // As an offer sent before a place waited for week 1: no week 1 on its send, and none on the intake now.
      const decision = `intakeDecisions/${TERM}__${INTAKE}__bea`;
      const sent = read(decision).sent.map((entry) => {
        const rest = { ...entry };
        delete rest.week1;
        return rest;
      });
      world.db.poke(decision, { sent });
      world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.week1`]: null });
      world.mail.length = 0;
      const reminded = await post(who, R.remind, { uid: "bea" });
      assert.equal(reminded.status, 200, `${who}: ${JSON.stringify(reminded.body)}`);
      assert.deepEqual(world.mail.map((message) => message.to), ["bea@example.com"], who);
      assert.ok(!JSON.stringify(world.mail[0]).includes("Week 1 starts"), `${who}: the reminder names a week 1 nobody set`);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The days a first send is drawn with
// ---------------------------------------------------------------------------

describe("4. the days a first send is drawn with ask week 1 after the day groups go out; a send that may have reached them keeps its own", () => {
  test("in order: a day to reply by gone, then the groups' day, then week 1", () => {
    const now = NOW;
    assert.deepEqual(placeDays.placeDaysNow({ replyBy: null, week1: null, groupsGoOutOn: null }, now), { ok: false, error: offerDays.SET_GROUPS_DAY_FIRST });
    assert.deepEqual(placeDays.placeDaysNow({ replyBy: null, week1: null, groupsGoOutOn: GROUPS_DAY }, now), { ok: false, error: offerDays.SET_WEEK_ONE_FIRST });
    assert.deepEqual(placeDays.placeDaysNow({ replyBy: null, week1: "next week", groupsGoOutOn: GROUPS_DAY }, now), { ok: false, error: offerDays.SET_WEEK_ONE_FIRST });
    assert.deepEqual(placeDays.placeDaysNow({ replyBy: null, week1: WEEK_ONE, groupsGoOutOn: GROUPS_DAY }, now), {
      ok: true,
      days: { week1: "Mon 8 Feb", groupsBy: "Fri 5 Feb", replyBy: "" },
    });
    // A send that may already have reached the person is sent again with the days it stored, week 1 or none.
    assert.equal(placeDays.placeDaysSent({ replyBy: null, groupsBy: GROUPS_DAY, week1: null }, now).ok, true);
    // A reminder's days are the offer's own, through offerPromise, which never asks week 1.
    assert.equal(offerDays.offerPromise({ week1: null, groupsGoOutOn: GROUPS_DAY, replyBy: null }, "2027-02-01").ok, true);
    assert.equal(offerDays.weekOneFirst(WEEK_ONE), null);
    for (const none of [null, undefined, "", "Mon 8 Feb"]) assert.equal(offerDays.weekOneFirst(none), offerDays.SET_WEEK_ONE_FIRST, String(none));
  });
});
