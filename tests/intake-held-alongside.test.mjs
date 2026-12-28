/**
 * A PLACE HELD ALONGSIDE ANOTHER INTAKE OF THE TERM (run via `npm test`).
 *
 * An admin ticks, on an intake's Settings, the term's other intakes a place on
 * it may be held beside. The tick is stored on both intakes' settings, in one
 * transaction, through the intake's own route; between two intakes ticked that
 * way a place is an ordinary place, asked of the one second-place question
 * (`isSecondPlaceBeside`), which every caller hands the list the place's
 * intake holds. Held here, as the intake's lead AND an admin:
 *
 * 1. THE TICK: written on both and unticked from both by an admin, from either
 *    side, with nothing about any place touched; an intake with no settings
 *    yet is given them as a new intake's are made, with the tick; refused
 *    for the lead (the admin-only keys' answer), the other intake's lead, a
 *    reviewer, a facilitator, a member, signed out and a view-as session,
 *    each writing nothing; an id
 *    that is not another intake of this term refused, and a course taken off
 *    its term never newly ticked.
 * 2. SETTINGS: the row, its choices and its ticks for an admin; shown to the
 *    lead and never pressable; a reviewer, the other intake's lead and a
 *    member are not shown the page.
 * 3. THE ONE QUESTION: its answer with and without a list, and every caller
 *    asking it with the list (the source pin).
 * 4. EACH CALLER, ticked and not, both ways round: the decide panel's read,
 *    sending a place (the lead's goes through with the ordinary email once
 *    ticked, and is refused as before once not), an invitation, the
 *    person's own yes to an invitation, and putting somebody back.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { RUN, RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { makePeopleWorld } from "./lib/peopleWorld.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Sun 17 Jan 2027, noon in London: applications are being decided, the course starts in February. */
const NOW = new Date("2027-01-17T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makePeopleWorld("__heldAlongside", [
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return 'settings'; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
  // Each test starts the limiter afresh: the suite presses far more than one person would.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__heldAlongsideHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world } = w;

const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const SettingsPage = (await w.loadTs(join(HUB, "(tabs)", "settings", "page.tsx"))).default;
const intakeRoute = await w.formRoute("programmes", "[programmeId]", "intake");
const sendRoute = await w.formRoute("programmes", "[programmeId]", "decide", "send");
const parse = await w.lib("applications", "intakes", "parse.ts");
const write = await w.lib("applications", "intakes", "write.ts");
const normalise = await w.lib("applications", "intakes", "normalise.ts");
const setUpLib = await w.lib("applications", "intakes", "setUp", "load.ts");
const setUpWords = await w.lib("applications", "intakes", "setUp", "model.ts");
const alongsideLib = await w.lib("applications", "intakes", "heldAlongside.ts");
const storeLib = await w.lib("applications", "intakes", "decide", "store.ts");
const readLib = await w.lib("applications", "intakes", "decide", "read.ts");
const inviteLib = await w.lib("applications", "intakes", "decide", "invite.ts");
const modelLib = await w.lib("applications", "intakes", "decide", "model.ts");
const testLib = await w.lib("applications", "intakes", "decide", "outcomeTest.ts");
const wordsLib = await w.lib("applications", "intakes", "decide", "words.ts");
const replies = await w.lib("applications", "intakes", "apply", "replyStore.ts");
const replyRules = await w.lib("applications", "intakes", "apply", "replyRules.ts");
const ended = await w.lib("courses", "takeOff", "placeEnded.ts");

for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"]]) CAST[uid] = session(uid, "member", false, name);
CAST.rahul ??= session("rahul", "member", false, "Rahul Mehta");
CAST.yusuf ??= session("yusuf", "committee", true, "Yusuf Demir");
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward" };

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const SPRING_GROUP = "agi-strategy-spring-2027__grp00031";
const as = (uid) => w.sessionOf(uid);
const P = (intakeId = INTAKE) => ({ roundId: TERM, programmeId: intakeId });
const decisionPath = (uid, intakeId = INTAKE) => `intakeDecisions/${TERM}__${intakeId}__${uid}`;

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}-ha@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: intakeId === INTAKE ? { [OWN_A]: { explain: "something" } } : {},
  sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});
/** A place held: a sent accept they said yes to. */
const heldPlace = (uid, intakeId) =>
  sentApp(uid, intakeId, { result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null }, reply: { answer: "coming", at: t(3), reason: "" } });

function testedSettings(intakeId) {
  const emailTests = {};
  for (const kind of wordsLib.OUTCOME_EMAIL_KINDS) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

/**
 * Spring 2027 with both intakes taking applications, every email tested on both, both runs under way with their
 * groups' day set. Cora holds a place on Alignment Research and has applied to AGI Strategy; Dina holds a place on AGI
 * Strategy and has applied to Alignment Research; Bea and Ines have applied to AGI Strategy alone.
 */
function seed() {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].week1 = "2027-02-15";
  for (const uid of ["bea", "ines", "cora"]) base[appPath(uid)] = sentApp(uid);
  base[appPath("cora", INTAKE_TWO)] = heldPlace("cora", INTAKE_TWO);
  base[appPath("dina")] = heldPlace("dina", INTAKE);
  base[appPath("dina", INTAKE_TWO)] = sentApp("dina", INTAKE_TWO);
  base[settingsPath(INTAKE)] = testedSettings(INTAKE);
  base[settingsPath(INTAKE_TWO)] = testedSettings(INTAKE_TWO);
  for (const uid of ["cora", "dina", "yusuf", "rahul"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", groupsGoOutOn: GROUPS_OUT });
  base[`courseGroups/${SPRING_GROUP}`] = groupDoc({ runId: RUN.agiSpring, name: "Group A", facilitatorUids: ["rahul"] });
  base[`courseRuns/${RUN_TWO}`] = { ...base[`courseRuns/${RUN_TWO}`], status: "running", groupsGoOutOn: GROUPS_OUT };
  return base;
}

function fresh() {
  globalThis.__heldAlongsideHits?.clear();
  w.reset(seed());
  w.at(NOW);
  world.mail.length = 0;
}

const put = (who, body, options = {}) => w.call(who, intakeRoute.PUT, P(options.intakeId), { body, viewAs: options.viewAs ?? false });
const tickedOn = (intakeId) => normalise.normaliseIntakeSettings("x", world.db.read(settingsPath(intakeId)) ?? {}).heldAlongside;
/** Ticks the two intakes beside each other, as an admin, through the route. */
async function tick(on = true) {
  const done = await put("zach", { heldAlongside: on ? [INTAKE_TWO] : [] });
  assert.equal(done.status, 200, JSON.stringify(done.body));
}
/** Takes a document away, as somebody else might. */
const remove = (path) => world.db.collection(path.slice(0, path.indexOf("/"))).doc(path.slice(path.indexOf("/") + 1)).delete();
/** Every intake application, by path, as stored: what ticking must never touch. */
const places = () => JSON.stringify(world.db.paths().filter((path) => path.startsWith("intakeApplications/")).sort().map((path) => [path, world.db.read(path)]));

// ---------------------------------------------------------------------------
// 1. The tick
// ---------------------------------------------------------------------------

describe("1. the tick, on both intakes", () => {
  test("an admin ticks it from one side: written on both in one save, and unticked from both; no place is touched", async () => {
    fresh();
    const before = places();
    await tick();
    assert.deepEqual(tickedOn(INTAKE), [INTAKE_TWO]);
    assert.deepEqual(tickedOn(INTAKE_TWO), [INTAKE]);
    assert.equal(places(), before, "no place changed when it was ticked");
    await tick(false);
    assert.deepEqual([tickedOn(INTAKE), tickedOn(INTAKE_TWO)], [[], []]);
    assert.equal(places(), before, "no place changed when it was unticked");
  });

  test("from the other side, the same; a mark a place already carries is kept", async () => {
    fresh();
    world.db.poke(appPath("cora", INTAKE_TWO), { secondPlaceByUid: "zach" });
    const done = await put("zach", { heldAlongside: [INTAKE] }, { intakeId: INTAKE_TWO });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual([tickedOn(INTAKE), tickedOn(INTAKE_TWO)], [[INTAKE_TWO], [INTAKE]]);
    assert.equal(world.db.read(appPath("cora", INTAKE_TWO)).secondPlaceByUid, "zach");
    assert.equal((await put("zach", { heldAlongside: [] }, { intakeId: INTAKE_TWO })).status, 200);
    assert.deepEqual([tickedOn(INTAKE), tickedOn(INTAKE_TWO)], [[], []]);
    assert.equal(world.db.read(appPath("cora", INTAKE_TWO)).secondPlaceByUid, "zach");
  });

  // CHANGED ON PURPOSE: the other side's settings, when it has none, are made as a new intake's are (the writer's own
  // `newSettings`), with the tick; never a document with the tick alone, which would read as a review mode nobody can read.
  test("an intake with no settings yet is given them as a new intake's are made, with the tick", async () => {
    fresh();
    await remove(settingsPath(INTAKE_TWO));
    await tick();
    const stored = world.db.read(settingsPath(INTAKE_TWO));
    assert.deepEqual(Object.keys(stored).sort(), [
      "batches", "createdAt", "emailTests", "heldAlongside", "intakeId", "outcomeWording", "questionsLockedAt", "reviewMode", "reviewsNeeded",
      "termId", "timeline", "updatedAt",
    ]);
    assert.deepEqual([stored.termId, stored.intakeId, stored.reviewMode, stored.reviewsNeeded], [TERM, INTAKE_TWO, "everyone", 1]);
    const read = normalise.normaliseIntakeSettings("x", stored);
    assert.deepEqual(read.heldAlongside, [INTAKE]);
    assert.equal(read.reviewModeUnreadable, false, "its reviewers read as on any new intake");
  });

  test("the lead is refused on the key, in the admin-only keys' answer, and writes nothing", async () => {
    fresh();
    const before = w.everything();
    const refused = await put("tess", { heldAlongside: [INTAKE_TWO] });
    assert.deepEqual([refused.status, refused.body], [403, { error: write.ONLY_ADMINS_FIELDS }]);
    assert.equal(w.everything(), before);
    assert.ok(parse.ADMIN_ONLY_KEYS.includes("heldAlongside"));
  });

  test("the other intake's lead, a reviewer, a facilitator, a member, SU committee on nothing, signed out and a view-as session are refused", async () => {
    fresh();
    const before = w.everything();
    for (const who of ["nadia", "lloyd", "rahul", "bea", "yusuf"]) {
      const refused = await put(who, { heldAlongside: [INTAKE_TWO] });
      assert.deepEqual([refused.status, refused.body], [403, { error: write.ONLY_DECIDERS_CONFIGURE }], who);
    }
    assert.equal((await put(null, { heldAlongside: [INTAKE_TWO] })).status, 401);
    assert.equal((await put("zach", { heldAlongside: [INTAKE_TWO] }, { viewAs: true })).status, 403, "a view-as session");
    assert.equal(w.everything(), before);
  });

  test("an id that is not another intake of this term is refused, and a course taken off its term is never newly ticked", async () => {
    fresh();
    const before = w.everything();
    for (const sent of [["agi-strategy-fellowship"], [INTAKE], [INTAKE_TWO, INTAKE_TWO], "x", [7], null]) {
      const refused = await put("zach", { heldAlongside: sent });
      assert.equal(refused.status, 400, JSON.stringify(sent));
      assert.equal(refused.body.error, parse.NOT_ALONGSIDE, JSON.stringify(sent));
    }
    assert.equal(w.everything(), before);
    // Taken off its term: not newly ticked, but one ticked before can be unticked.
    await tick();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.closed`]: true });
    assert.equal((await put("zach", { heldAlongside: [] })).status, 200);
    assert.deepEqual([tickedOn(INTAKE), tickedOn(INTAKE_TWO)], [[], []]);
    assert.equal((await put("zach", { heldAlongside: [INTAKE_TWO] })).status, 400);
  });
});

// ---------------------------------------------------------------------------
// 2. Settings
// ---------------------------------------------------------------------------

describe("2. the row on Settings", () => {
  const draw = (who) => w.draw(SettingsPage, who, P());
  const viewOf = (drawn) => drawn.element?.props?.view ?? null;

  test("an admin is shown the term's other courses, as ticked, and can press them", async () => {
    fresh();
    let drawn = await draw("zach");
    assert.deepEqual(viewOf(drawn).alongside, { options: [{ intakeId: INTAKE_TWO, name: "Alignment Research" }], ticked: [] });
    assert.ok(drawn.text.includes(setUpWords.HELD_ALONGSIDE_LABEL));
    const box = drawn.html.match(/<input[^>]*name="settings-alongside"[^>]*>/)?.[0] ?? "";
    assert.ok(box, "a tick is drawn");
    assert.doesNotMatch(box, /disabled/);
    assert.doesNotMatch(box, /checked/);
    await tick();
    drawn = await draw("zach");
    assert.deepEqual(viewOf(drawn).alongside.ticked, [INTAKE_TWO]);
    assert.match(drawn.html.match(/<input[^>]*name="settings-alongside"[^>]*>/)?.[0] ?? "", /checked/);
  });

  test("the lead is shown what is ticked and cannot press it", async () => {
    fresh();
    await tick();
    const drawn = await draw("tess");
    assert.equal(viewOf(drawn).reader, "lead");
    assert.deepEqual(viewOf(drawn).alongside.ticked, [INTAKE_TWO]);
    const box = drawn.html.match(/<input[^>]*name="settings-alongside"[^>]*>/)?.[0] ?? "";
    assert.match(box, /disabled/);
    assert.match(box, /checked/);
    assert.ok(drawn.text.includes(setUpWords.ONLY_AN_ADMIN_CHANGES));
  });

  test("a reviewer, the other intake's lead and a member are not given the view", async () => {
    fresh();
    for (const [who, status] of [["lloyd", "not-yours"], ["nadia", "none"], ["bea", "none"], ["rahul", "none"]]) {
      const outcome = await setUpLib.loadIntakeSetUp(world.db, as(who), TERM, INTAKE, NOW);
      assert.equal(outcome.status, status, who);
    }
  });

  test("a course taken off its term is listed only while it is still ticked; a term with one course draws no row", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.closed`]: true });
    let view = (await setUpLib.loadIntakeSetUp(world.db, as("zach"), TERM, INTAKE, NOW)).view;
    assert.deepEqual(view.alongside.options, []);
    assert.doesNotMatch((await draw("zach")).text, /People can hold this alongside/);
    world.db.poke(settingsPath(INTAKE), { heldAlongside: [INTAKE_TWO] });
    view = (await setUpLib.loadIntakeSetUp(world.db, as("zach"), TERM, INTAKE, NOW)).view;
    assert.deepEqual(view.alongside, { options: [{ intakeId: INTAKE_TWO, name: "Alignment Research" }], ticked: [INTAKE_TWO] });
  });
});

// ---------------------------------------------------------------------------
// 3. The one question
// ---------------------------------------------------------------------------

describe("3. the one question", () => {
  test("another intake of the same term is a second place unless the place's own intake names it; never the same intake or another term", () => {
    const here = { termId: TERM, intakeId: INTAKE };
    const there = { termId: TERM, intakeId: INTAKE_TWO };
    assert.equal(alongsideLib.isSecondPlaceBeside(here, there, null), true, "no settings to read: as before");
    assert.equal(alongsideLib.isSecondPlaceBeside(here, there, []), true);
    assert.equal(alongsideLib.isSecondPlaceBeside(here, there, [INTAKE_TWO]), false);
    assert.equal(alongsideLib.isSecondPlaceBeside(here, there, ["another-intake"]), true);
    assert.equal(alongsideLib.isSecondPlaceBeside(here, here, []), false);
    assert.equal(alongsideLib.isSecondPlaceBeside(here, { termId: "another-term", intakeId: INTAKE_TWO }, []), false);
    assert.equal(alongsideLib.alongsideOf(null), null);
    assert.deepEqual(alongsideLib.alongsideOf({ heldAlongside: [INTAKE_TWO] }), [INTAKE_TWO]);
  });

  test("every caller hands it the list its intake's settings hold", () => {
    for (const file of [
      "src/lib/applications/intakes/decide/invite.ts",
      "src/lib/applications/intakes/decide/read.ts",
      "src/lib/applications/intakes/decide/sendOne.ts",
      "src/lib/applications/intakes/apply/replyStore.ts",
      "src/lib/courses/takeOff/placeEnded.ts",
      "src/lib/applications/intakes/byHand/add.ts",
    ]) {
      const code = stripSource(readFileSync(join(ROOT, file), "utf8"));
      assert.match(code, /isSecondPlaceBeside\(\{ termId, intakeId \}, \w+, alongsideOf\(\w+\)\)/, file);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Each caller
// ---------------------------------------------------------------------------

const ACCEPT = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };

describe("4. each caller, ticked and not, both ways round", () => {
  test("the decide panel's read: a second place unticked, an ordinary one ticked", async () => {
    fresh();
    const panel = async (who, intakeId, uid) => (await readLib.readDecisionPanel(world.db, as(who), TERM, intakeId, uid)).value.secondPlace;
    assert.equal(await panel("tess", INTAKE, "cora"), true);
    assert.equal(await panel("nadia", INTAKE_TWO, "dina"), true);
    await tick();
    assert.equal(await panel("tess", INTAKE, "cora"), false);
    assert.equal(await panel("nadia", INTAKE_TWO, "dina"), false);
    assert.equal(await panel("zach", INTAKE, "cora"), false);
  });

  for (const [lead, intakeId, uid] of [["tess", INTAKE, "cora"], ["nadia", INTAKE_TWO, "dina"]]) {
    test(`sending a place on ${intakeId === INTAKE ? "one" : "the other"} intake: refused for the lead unticked, and the ordinary email once ticked`, async () => {
      fresh();
      const decided = await storeLib.changeDecision(world.db, as(lead), TERM, intakeId, uid, ACCEPT, t(4));
      assert.equal(decided.ok, true, JSON.stringify(decided));
      const before = w.everything();
      const refused = await w.call(lead, sendRoute.POST, P(intakeId), { body: { uid, message: "" } });
      assert.deepEqual([refused.status, refused.body.error], [403, modelLib.SECOND_PLACE_ADMIN_ONLY]);
      assert.equal(w.everything(), before, "nothing written unticked");
      assert.equal(world.mail.length, 0);
      await tick();
      const sent = await w.call(lead, sendRoute.POST, P(intakeId), { body: { uid, message: "" } });
      assert.equal(sent.status, 200, JSON.stringify(sent.body));
      assert.equal(sent.body.emailed, true);
      const entry = world.db.read(decisionPath(uid, intakeId)).sent[0];
      assert.equal(entry.outcome, "accept");
      assert.notEqual(entry.second, true, "not marked as a second place");
      assert.equal(world.db.read(appPath(uid, intakeId)).secondPlaceByUid, undefined);
      assert.equal(world.mail.length, 1);
      assert.equal(world.mail[0].to, `${uid}-ha@example.com`);
      assert.equal(world.mail[0].subject, entry.subject, "the place's own email, as its send kept it");
    });
  }

  test("an admin's send between intakes not ticked is a second place, as before", async () => {
    fresh();
    await storeLib.changeDecision(world.db, as("zach"), TERM, INTAKE, "cora", ACCEPT, t(4));
    const bare = await w.call("zach", sendRoute.POST, P(), { body: { uid: "cora", message: "" } });
    assert.deepEqual([bare.status, bare.body.error], [400, modelLib.NEEDS_THE_MESSAGE]);
    const sent = await w.call("zach", sendRoute.POST, P(), { body: { uid: "cora", message: "We can offer this beside your other place." } });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(world.db.read(decisionPath("cora")).sent[0].second, true);
  });

  for (const [lead, intakeId, holder] of [["nadia", INTAKE_TWO, "dina"], ["tess", INTAKE, "cora"]]) {
    test(`an invitation to ${intakeId === INTAKE ? "one" : "the other"} intake: refused for the lead unticked, an ordinary invitation ticked`, async () => {
      fresh();
      world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${intakeId}.joinMode`]: "invitation", [`programmes.${intakeId}.applications`]: "closed" });
      await remove(appPath(holder, intakeId));
      const before = w.everything();
      const refused = await inviteLib.inviteToIntake(world.db, as(lead), TERM, intakeId, holder, t(4));
      assert.deepEqual([refused.ok, refused.status, refused.error], [false, 403, modelLib.SECOND_PLACE_ADMIN_ONLY]);
      assert.equal(w.everything(), before);
      await tick();
      const invited = await inviteLib.inviteToIntake(world.db, as(lead), TERM, intakeId, holder, t(4));
      assert.equal(invited.ok, true, JSON.stringify(invited));
      assert.deepEqual([invited.value.kind, invited.value.secondPlace], ["invitation", false]);
      assert.equal(world.db.read(appPath(holder, intakeId)).secondPlaceByUid, undefined);
    });
  }

  for (const [intakeId, holder] of [[INTAKE_TWO, "dina"], [INTAKE, "cora"]]) {
    test(`the person's own yes to an invitation on ${intakeId === INTAKE ? "one" : "the other"} intake: refused unticked, taken up ticked`, async () => {
      fresh();
      world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${intakeId}.joinMode`]: "invitation", [`programmes.${intakeId}.applications`]: "closed" });
      // An invitation made before they held their other place: no admin made it a second place.
      world.db.seed(appPath(holder, intakeId), {
        termId: TERM, intakeId, uid: holder, courseId: null, email: `${holder}-ha@example.com`, displayName: NAMES[holder], via: "invitation",
        stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false, invitedByUid: "zach",
        result: { outcome: "invitation", sentAt: t(1), message: "", bookingLink: null, suggestedIntake: null }, reply: null,
        createdAt: t(1), updatedAt: t(1),
      });
      const before = w.everything();
      const user = { uid: holder, email: `${holder}-ha@example.com`, role: "member", displayName: NAMES[holder] };
      await assert.rejects(
        replies.recordIntakeReply(world.db, user, TERM, intakeId, "accepted", "", NOW),
        (err) => err.status === 409 && err.message === replyRules.alreadyHoldsAPlace(intakeId === INTAKE ? "Alignment Research" : "AGI Strategy Fellowship"),
      );
      assert.equal(w.everything(), before);
      await tick();
      const said = await replies.recordIntakeReply(world.db, user, TERM, intakeId, "accepted", "", NOW);
      assert.deepEqual(said, { answer: "accepted", changed: true });
    });
  }

  test("putting somebody back after staff ended their place: a second place unticked, an ordinary place ticked, both ways round", async () => {
    fresh();
    world.db.poke(appPath("dina"), { placeEnded: { how: "taken-off", at: t(4), byUid: "tess" } });
    world.db.poke(appPath("cora", INTAKE_TWO), { placeEnded: { how: "taken-off", at: t(4), byUid: "nadia" } });
    // Each holds a place on the other intake while the one ended.
    world.db.seed(appPath("dina", INTAKE_TWO), heldPlace("dina", INTAKE_TWO));
    world.db.seed(appPath("cora"), heldPlace("cora", INTAKE));
    const ask = (uid, intakeId) => world.db.runTransaction((tx) => ended.readEndedPlace(tx, world.db, { termId: TERM, intakeId }, uid));
    assert.equal((await ask("dina", INTAKE)).secondPlace, true);
    assert.equal((await ask("cora", INTAKE_TWO)).secondPlace, true);
    await tick();
    assert.equal((await ask("dina", INTAKE)).secondPlace, false);
    assert.equal((await ask("cora", INTAKE_TWO)).secondPlace, false);
  });
});
