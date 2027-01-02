/**
 * ADDING A FACILITATOR BY HAND, AVAILABILITY NEEDED, AND ASKING FOR IT (run via `npm test`).
 *
 *   POST /api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add
 *   POST …/facilitators/add/test
 *   POST …/facilitators/availability
 *   GET  …/facilitators/find
 *
 * THE WORLD is Spring 2027's AGI Strategy intake (Tess leads it, Lloyd
 * reviews it, Nadia leads the term's other intake), its run with Group A
 * (Claudia facilitates it) and Group B (nobody yet). Pia and Quinn are
 * members on nothing, Wren's account waits for approval and Rex's was turned
 * down. Zach is an admin. Every press goes through the real routes and
 * writers; the mail door records what it is handed and sends nothing.
 *
 * Held:
 *
 *  1. Who may: an admin and the intake's lead; everybody else told "Not
 *     found" before the body; signed out 401; a view-as session 403; a
 *     combined form's programme 404. Nothing written for any of them.
 *  2. The add: the standing exactly, and nothing else written (no group's
 *     list, no seat); the box unticked emails nobody; each refusal on its own;
 *     two presses at once make one standing and one email.
 *  3. The email: refused before its test and after a change of its words; the
 *     owner's words, its button to the person's own free page; transactional;
 *     an email that did not go takes its claim back.
 *  4. The finder: approved accounts only, with the card's lines.
 *  5. Ask for their availability: who may, once a London day, refused once
 *     availability is given.
 *  6. Naming: on an intake's run, refused while availability is needed, on
 *     both routes; named once given; somebody with no standing as before; an
 *     Autumn run unchanged.
 *  7. The free page opens to a facilitator with a standing and no place, and
 *     closes once it has ended.
 *  8. The account's deletion and the run's: the standing goes with both.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { AGI, CAST, GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Tue 26 Jan 2027, 10am in London. */
const NOW = new Date("2027-01-26T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });
process.env.NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://naisi.invalid";
const SITE = process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__facilitatorAddByHand", [
  ["firebase-admin/firestore", FIRESTORE],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__facilitatorAddHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, courseRoute } = made;

const R = {
  add: await formRoute("programmes", "[programmeId]", "facilitators", "add"),
  test: await formRoute("programmes", "[programmeId]", "facilitators", "add", "test"),
  ask: await formRoute("programmes", "[programmeId]", "facilitators", "availability"),
  find: await formRoute("programmes", "[programmeId]", "facilitators", "find"),
  start: await formRoute("programmes", "[programmeId]", "placing", "start"),
  name: await courseRoute("groups", "[groupId]", "facilitators"),
};
const W = await loadTs(join("lib", "courses", "facilitating", "words.ts"));
const S = await loadTs(join("lib", "courses", "facilitating", "standing.ts"));
const store = await loadTs(join("lib", "courses", "facilitating", "standingStore.ts"));
const testLib = await loadTs(join("lib", "applications", "intakes", "byHand", "facilitatorTest.ts"));
const freePage = await loadTs(join("lib", "applications", "intakes", "apply", "freePage.ts"));
const deletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const decideModel = await loadTs(join("lib", "applications", "intakes", "decide", "model.ts"));
const confirmationWords = await loadTs(join("lib", "applications", "intakes", "confirmationWords.ts"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

for (const [uid, role, name] of [
  ["pia", "member", "Pia Marsh"],
  ["quinn", "member", "Quinn Abel"],
  ["wren", "pending", "Wren Tate"],
]) {
  CAST[uid] = session(uid, role, false, name);
}
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");
CAST.rex ??= session("rex", "rejected", false, "Rex Lamb");

const SPRING = RUN.agiSpring;
const GROUP_A = "agi-spring-2027-group-a__grp00081";
const GROUP_B = "agi-spring-2027-group-b__grp00082";
const AUTUMN_GROUP = "agi-autumn-group__grp00083";
const P = { roundId: TERM, programmeId: INTAKE };
const COMBINED = { roundId: ROUND, programmeId: AGI };
const standingPath = (uid, runId = SPRING) => `courseFacilitating/${runId}__standing__${uid}`;
const read = (path) => world.db.read(path);

/** A saved week and campuses, confirmed at `confirmed` (or not). */
function savedWeek(confirmed) {
  const usual = week({ 2: [["17:00", "21:00"]] });
  const base = { grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] };
  return confirmed ? { ...base, usualConfirmedAt: confirmed.toISOString(), usualConfirmedReading: usual.days.join("") } : base;
}

function seed({ tested = true } = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", trackLeadUids: ["yusuf"] });
  base[`courseGroups/${GROUP_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["claudia"], capacity: null, memberCount: 0 });
  base[`courseGroups/${GROUP_B}`] = groupDoc({ runId: SPRING, name: "Group B", facilitatorUids: [], capacity: null, memberCount: 0 });
  base[`courseGroups/${AUTUMN_GROUP}`] = groupDoc({ runId: RUN.agi, name: "Autumn group", facilitatorUids: ["claudia"] });
  for (const uid of ["pia", "quinn", "wren", "rex", "nadia"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  if (tested) {
    const settings = base[settingsPath(INTAKE)];
    base[settingsPath(INTAKE)] = {
      ...settings,
      emailTests: { ...(settings.emailTests ?? {}), "facilitator-added": { byUid: "tess", at: new Date("2027-01-20T10:00:00Z"), wording: testLib.facilitatorAddedFingerprint(), to: "me" } },
    };
  }
  return base;
}

function fresh(options) {
  globalThis.__facilitatorAddHits?.clear();
  reset(seed(options));
  world.mail.length = 0;
  world.mailFate = null;
  mock.timers.setTime(NOW.getTime());
}

const add = (who, body, options = {}) => call(who, R.add.POST, options.params ?? P, { body, viewAs: options.viewAs });
const ask = (who, uid, options = {}) => call(who, R.ask.POST, options.params ?? P, { body: { uid }, viewAs: options.viewAs });
const find = (who, q, options = {}) => call(who, R.find.GET, options.params ?? P, { query: `?q=${encodeURIComponent(q)}`, viewAs: options.viewAs });
const sendTest = (who, options = {}) => call(who, R.test.POST, options.params ?? P, { body: {}, viewAs: options.viewAs });
const name = (who, groupId, uids) => call(who, R.name.POST, { groupId }, { body: { uids }, course: true });

/** An email as its reader reads it. */
async function emailText(sent) {
  const html = await render(sent.react);
  return html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#820[23];|[\u200b-\u200f]/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everybody who may not add, with what each is. */
const OUTSIDERS = [
  ["nadia", "the lead of the term's other intake"],
  ["lloyd", "a reviewer of the intake"],
  ["claudia", "a facilitator of one of its groups"],
  ["yusuf", "the run's track lead"],
  ["nobody", "a member on nothing"],
];

// ---------------------------------------------------------------------------
// 1. Who may
// ---------------------------------------------------------------------------

describe("1. who may add, ask and test", () => {
  test("everybody but an admin and the intake's lead is Not found, before the body, and nothing is written", async () => {
    fresh();
    const before = everything();
    for (const [who, what] of OUTSIDERS) {
      assert.deepEqual([(await add(who, { uid: "pia", email: false })).status, (await add(who, {})).status], [404, 404], `${what}: add`);
      assert.equal((await ask(who, "pia")).status, 404, `${what}: ask`);
      assert.equal((await find(who, "pi")).status, 404, `${what}: find`);
      assert.equal((await sendTest(who)).status, 404, `${what}: test`);
    }
    assert.equal((await add(null, { uid: "pia", email: false })).status, 401);
    assert.equal((await find(null, "pi")).status, 401);
    assert.equal((await add("tess", { uid: "pia", email: false }, { viewAs: true })).status, 403, "a view-as session is refused first");
    assert.equal((await ask("tess", "pia", { viewAs: true })).status, 403);
    assert.equal((await sendTest("tess", { viewAs: true })).status, 403);
    assert.equal((await find("tess", "pi", { viewAs: true })).status, 404, "a view-as session finds nobody");
    for (const who of ["zach", "claudia"]) {
      assert.equal((await add(who, { uid: "pia", email: false }, { params: COMBINED })).status, 404, `${who} on a combined form`);
      assert.equal((await ask(who, "pia", { params: COMBINED })).status, 404);
      assert.equal((await find(who, "pi", { params: COMBINED })).status, 404);
      assert.equal((await sendTest(who, { params: COMBINED })).status, 404);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 2. The add
// ---------------------------------------------------------------------------

describe("2. the add", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who}: the box unticked writes the standing, and nothing else, and emails nobody`, async () => {
      fresh();
      const paths = new Set(world.db.paths());
      const groups = [read(`courseGroups/${GROUP_A}`), read(`courseGroups/${GROUP_B}`)];
      const done = await add(who, { uid: "pia", email: false });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual(done.body, { ok: true, emailed: false, said: "Added Pia. Nobody was emailed." });
      const stored = read(standingPath("pia"));
      assert.deepEqual(
        { ...stored, at: stored.at.toISOString() },
        {
          kind: "standing", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "pia", role: "facilitator", how: "by-hand", byUid: who,
          at: NOW.toISOString(), availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "",
        },
      );
      assert.deepEqual(world.db.paths().filter((path) => !paths.has(path)), [standingPath("pia")], "one document, the standing");
      assert.deepEqual([read(`courseGroups/${GROUP_A}`), read(`courseGroups/${GROUP_B}`)], groups, "no group's list changes");
      assert.equal(read(`courseEnrolments/${SPRING}__pia`), undefined, "no seat");
      assert.equal(world.mail.length, 0);
      assert.equal(S.availabilityNeeded(S.normaliseStanding(stored), null), true, "and they read Availability needed");
    });
  }

  test("a co-lead of the intake who stands adds as the lead does, answered and written the same; one named below the lead's bar is Not found", async () => {
    fresh();
    // Nadia leads the term's other intake, and is named a co-lead of this one too, as an admin would name her.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: ["nadia"] });
    const done = await add("nadia", { uid: "pia", email: false });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(done.body, { ok: true, emailed: false, said: "Added Pia. Nobody was emailed." });
    assert.equal(read(standingPath("pia")).byUid, "nadia");
    assert.equal(world.mail.length, 0);
    // A member named a co-lead does not stand as a lead: the same Not found as anybody else, and nothing written.
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: ["quinn"] });
    const before = everything();
    assert.equal((await add("quinn", { uid: "pia", email: false })).status, 404);
    assert.equal(everything(), before);
  });

  test("the caller may add themselves", async () => {
    fresh();
    assert.equal((await add("tess", { uid: "tess", email: false })).status, 200);
    assert.equal(read(standingPath("tess")).byUid, "tess");
  });

  test("each refusal on its own, writing nothing", async () => {
    fresh();
    const cases = [
      [{ email: false }, 400, W.SAY_WHO],
      [{ uid: "pia" }, 400, W.SAY_HOW],
      [{ uid: "pia", email: "yes" }, 400, W.SAY_HOW],
      [{ uid: "ghost", email: false }, 404, W.NOT_FOUND],
      [{ uid: "wren", email: false }, 409, "Wren can’t be added: their account isn’t approved."],
      [{ uid: "rex", email: false }, 409, "Rex can’t be added: their account isn’t approved."],
      [{ uid: "claudia", email: false }, 409, "Claudia already facilitates Group A."],
    ];
    const before = everything();
    for (const [body, status, error] of cases) {
      const answer = await add("tess", body);
      assert.deepEqual([answer.status, answer.body.error], [status, error], JSON.stringify(body));
    }
    assert.equal(everything(), before);
    // A standing that holds.
    assert.equal((await add("tess", { uid: "pia", email: false })).status, 200);
    const again = everything();
    const twice = await add("zach", { uid: "pia", email: false });
    assert.deepEqual([twice.status, twice.body.error], [409, "Pia is already a facilitator on this course."]);
    assert.equal(everything(), again);
    // One that has ended is replaced.
    world.db.poke(standingPath("pia"), { endedAt: new Date("2027-01-25T10:00:00Z"), endedByUid: "zach" });
    assert.equal((await add("zach", { uid: "pia", email: false })).status, 200);
    assert.deepEqual([read(standingPath("pia")).endedAt, read(standingPath("pia")).byUid], [null, "zach"]);
    world.mail.length = 0;
  });

  test("a term being destroyed or archived takes no add", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { archived: true });
    const answer = await add("zach", { uid: "pia", email: false });
    assert.equal(answer.status, 409);
    assert.equal(read(standingPath("pia")), undefined);
  });

  test("two presses at once make one standing and one email", async () => {
    fresh();
    const answers = await Promise.all([add("tess", { uid: "pia", email: true }), add("zach", { uid: "pia", email: true })]);
    assert.deepEqual(answers.map((each) => each.status).sort(), [200, 409]);
    assert.equal(world.mail.length, 1);
    assert.equal(read(standingPath("pia")).availabilityAsks, 1);
  });
});

// ---------------------------------------------------------------------------
// 3. The email
// ---------------------------------------------------------------------------

describe("3. the email", () => {
  test("ticked: the owner's words, one button to the person's own free page, to that person alone, claimed on the standing", async () => {
    fresh();
    const done = await add("tess", { uid: "pia", email: true });
    assert.deepEqual(done.body, { ok: true, emailed: true, said: "Added Pia and emailed them." });
    assert.equal(world.mail.length, 1);
    const [sent] = world.mail;
    assert.deepEqual(
      { to: sent.to, subject: sent.subject, kind: sent.kind, actorUid: sent.actorUid, referenceId: sent.referenceId },
      { to: "pia@example.com", subject: "You’re a facilitator for AGI Strategy Fellowship", kind: "course-facilitator-added", actorUid: "tess", referenceId: SPRING },
    );
    const text = await emailText(sent);
    assert.ok(
      text.includes(
        "Hi Pia, You've been added as a facilitator for AGI Strategy Fellowship. Tell us when you're free and which campuses you can get to, so we can give you a group: Tell us when you’re free NAISI",
      ),
      text,
    );
    assert.ok((await render(sent.react)).includes(`href="${SITE}/applications/${TERM}/${INTAKE}/free"`));
    const stored = read(standingPath("pia"));
    assert.deepEqual([stored.availabilityAskedAt.toISOString(), stored.availabilityAsks], [NOW.toISOString(), 1]);
  });

  test("refused before its test, and after a change of its words, writing nothing; unticked needs no test", async () => {
    fresh({ tested: false });
    const before = everything();
    const refused = await add("tess", { uid: "pia", email: true });
    assert.deepEqual([refused.status, refused.body.error], [409, W.TEST_FIRST]);
    assert.equal(W.TEST_FIRST, decideModel.testFirst("“You’re a facilitator”"), "the house's own sentence");
    assert.deepEqual([(await ask("tess", "pia")).status], [409]);
    assert.equal(everything(), before);
    world.db.poke(settingsPath(INTAKE), { emailTests: { "facilitator-added": { byUid: "tess", at: NOW, wording: "words that were", to: "me" } } });
    assert.equal((await add("tess", { uid: "pia", email: true })).body.error, W.TEST_FIRST, "stale once its words change");
    assert.equal((await add("tess", { uid: "pia", email: false })).status, 200, "unticked needs no test");
    assert.equal(world.mail.length, 0);
  });

  test("the test: to the caller's own address alone, marked a test, then recorded for this intake only", async () => {
    fresh({ tested: false });
    const went = await sendTest("tess");
    assert.equal(went.status, 200, JSON.stringify(went.body));
    assert.equal(went.body.said, "The “You’re a facilitator” test went to tess@example.com.");
    assert.deepEqual(world.mail.map((each) => [each.to, each.subject, each.kind]), [
      ["tess@example.com", `${confirmationWords.TEST_SUBJECT_MARK}You’re a facilitator for AGI Strategy Fellowship`, "application-test"],
    ]);
    const tests = read(settingsPath(INTAKE)).emailTests;
    assert.deepEqual([tests["facilitator-added"].byUid, tests["facilitator-added"].wording], ["tess", testLib.facilitatorAddedFingerprint()]);
    assert.equal((read(settingsPath(INTAKE_TWO))?.emailTests ?? {})["facilitator-added"], undefined, "not the other intake's");
    world.mail.length = 0;
    assert.equal((await add("tess", { uid: "pia", email: true })).status, 200);
    assert.equal(world.mail.length, 1);
  });

  test("an email that did not go takes its claim back, and says so", async () => {
    fresh();
    world.mailFate = () => "held";
    const done = await add("tess", { uid: "pia", email: true });
    assert.deepEqual(done.body, { ok: true, emailed: false, said: "Added Pia. The email didn’t go, so ask for their availability again later." });
    const stored = read(standingPath("pia"));
    assert.deepEqual([stored.availabilityAskedAt, stored.availabilityAsks], [null, 0]);
    world.mailFate = null;
    assert.equal((await ask("tess", "pia")).status, 200, "so it can be asked again the same day");
  });
});

// ---------------------------------------------------------------------------
// 4. The finder
// ---------------------------------------------------------------------------

describe("4. finding somebody to add", () => {
  test("approved accounts only, the caller among them, each with the card's line and nothing else", async () => {
    fresh();
    await add("tess", { uid: "quinn", email: false });
    const found = async (q) => (await find("tess", q)).body.found;
    assert.deepEqual(await found("pia"), [{ uid: "pia", name: "Pia Marsh", initials: "PM", first: "Pia", line: W.FOUND_FREE, state: "free" }]);
    assert.deepEqual((await found("quinn")).map((each) => each.line), ["Already a facilitator on this course."]);
    assert.deepEqual((await found("claudia")).map((each) => each.line), ["Already facilitates Group A."]);
    assert.deepEqual(await found("wren"), [], "a waiting account cannot be added, so it is not found");
    assert.deepEqual(await found("rex"), [], "nor a turned-down one");
    assert.deepEqual((await found("tess")).map((each) => each.uid), ["tess"], "the caller may add themselves");
    assert.deepEqual((await found("pia@example.com")).map((each) => each.uid), ["pia"]);
    assert.equal((await find("tess", "p")).status, 400);
  });

  test("somebody who takes part in the course is said only to have an account; one who has left reads as anybody", async () => {
    fresh();
    const seat = (status) => ({ runId: SPRING, courseId: "spring-course", uid: "pia", groupId: null, status, role: "learner", selfEnrolled: false });
    world.db.seed(`courseEnrolments/${SPRING}__pia`, seat("active"));
    assert.deepEqual((await find("tess", "pia")).body.found.map((each) => [each.line, each.state]), [["Has an account.", "free"]]);
    world.db.seed(`courseEnrolments/${SPRING}__pia`, seat("withdrawn"));
    assert.deepEqual((await find("tess", "pia")).body.found.map((each) => each.line), [W.FOUND_FREE]);
    // A seat on another course's run says nothing here.
    world.db.seed(`courseEnrolments/${RUN.agi}__pia`, { ...seat("active"), runId: RUN.agi });
    assert.deepEqual((await find("tess", "pia")).body.found.map((each) => each.line), [W.FOUND_FREE]);
  });
});

// ---------------------------------------------------------------------------
// 5. Ask for their availability
// ---------------------------------------------------------------------------

describe("5. ask for their availability", () => {
  test("the same email, once a London day, only while needed", async () => {
    fresh();
    await add("tess", { uid: "pia", email: true });
    world.mail.length = 0;
    const same = await ask("zach", "pia");
    assert.deepEqual([same.status, same.body.error], [409, "Pia was asked today. You can ask again tomorrow."]);
    mock.timers.setTime(new Date("2027-01-27T09:00:00Z").getTime());
    const next = await ask("zach", "pia");
    assert.deepEqual([next.status, next.body], [200, { ok: true, emailed: true, said: "Emailed Pia to ask for their availability." }]);
    assert.deepEqual(world.mail.map((each) => [each.to, each.kind, each.actorUid]), [["pia@example.com", "course-facilitator-added", "zach"]]);
    assert.equal(read(standingPath("pia")).availabilityAsks, 2);
    // Given since they were added: refused.
    world.db.seed("availability/pia", savedWeek(new Date("2027-01-27T09:30:00Z")));
    mock.timers.setTime(new Date("2027-01-28T09:00:00Z").getTime());
    const given = await ask("tess", "pia");
    assert.deepEqual([given.status, given.body.error], [409, "Pia has given their availability already."]);
    // Somebody with no standing, and somebody unknown.
    assert.deepEqual([(await ask("tess", "quinn")).body.error], ["Quinn isn’t a facilitator on this course."]);
    assert.equal((await ask("tess", "ghost")).status, 404);
    assert.equal(world.mail.length, 1);
  });

  test("an account no longer approved is emailed nothing, and one with no address is told so, nothing claimed", async () => {
    fresh();
    await add("tess", { uid: "pia", email: false });
    world.db.poke("users/pia", { role: "rejected" });
    const refused = await ask("tess", "pia");
    assert.deepEqual([refused.status, refused.body.error], [409, "Pia can’t be emailed: their account isn’t approved."]);
    // No address on the account: the add says so, and Ask says trying again will not help.
    world.db.poke("users/quinn", { email: "" });
    const added = await add("tess", { uid: "quinn", email: true });
    assert.deepEqual(added.body, { ok: true, emailed: false, said: "Added Quinn. There’s no email address on their account, so nobody was emailed." });
    assert.deepEqual([read(standingPath("quinn")).availabilityAskedAt, read(standingPath("quinn")).availabilityAsks], [null, 0], "nothing claimed");
    const none = await ask("zach", "quinn");
    assert.deepEqual([none.status, none.body.error], [409, "There’s no email address on Quinn’s account, so they can’t be emailed."]);
    assert.equal(read(standingPath("quinn")).availabilityAsks, 0);
    assert.equal(world.mail.length, 0);
  });

  test("a confirmation from before they were added does not count", async () => {
    fresh();
    world.db.seed("availability/pia", savedWeek(new Date("2026-10-01T09:00:00Z")));
    await add("tess", { uid: "pia", email: false });
    assert.equal((await ask("tess", "pia")).status, 200);
  });
});

// ---------------------------------------------------------------------------
// 6. Naming on a group
// ---------------------------------------------------------------------------

describe("6. nobody waiting on their availability is given a group on an intake's run", () => {
  test("the group's facilitators route: refused while needed, named once given; nobody else changes", async () => {
    fresh();
    await add("tess", { uid: "pia", email: false });
    const before = everything();
    for (const who of ["tess", "zach"]) {
      const refused = await name(who, GROUP_B, ["pia"]);
      assert.deepEqual(
        [refused.status, refused.body.error],
        [409, "Pia Marsh can’t be given a group yet: we don’t know when they’re free and their main campus. Ask for their availability from the facilitators’ list."],
      );
    }
    assert.equal(everything(), before, "nothing written");
    world.db.seed("availability/pia", savedWeek(new Date("2027-01-26T11:00:00Z")));
    const named = await name("tess", GROUP_B, ["pia"]);
    assert.equal(named.status, 200, JSON.stringify(named.body));
    assert.deepEqual(read(`courseGroups/${GROUP_B}`).facilitatorUids, ["pia"]);
  });

  test("somebody with no standing is named as before, and one already named is kept", async () => {
    fresh();
    assert.equal((await name("tess", GROUP_B, ["quinn"])).status, 200);
    await add("tess", { uid: "pia", email: false });
    // Group A keeps Claudia, who has no standing.
    assert.equal((await name("tess", GROUP_A, ["claudia"])).status, 200);
  });

  test("Start the group refuses a facilitator whose availability is needed, and makes nothing", async () => {
    fresh();
    await add("tess", { uid: "pia", email: false });
    const before = everything();
    const body = { name: "Group C", weekday: 3, start: "19:00", minutes: 120, places: 15, campus: "jubilee", room: "Room 7", facilitatorUid: "pia", place: [] };
    const refused = await call("tess", R.start.POST, P, { body });
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.match(refused.body.error, /^Pia Marsh can’t be given a group yet:/);
    assert.equal(everything(), before);
  });

  test("a facilitator id that cannot name a document is nobody's standing: Start the group answers as before, never a server error", async () => {
    fresh();
    const body = { name: "Group K", weekday: 4, start: "18:30", minutes: 90, places: 12, campus: "jubilee", room: "Room 3", facilitatorUid: "x/y", place: [] };
    const answer = await call("tess", R.start.POST, P, { body });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual([answer.body.facilitator.uid, answer.body.facilitator.set], ["x/y", false], "the group is made and names nobody, as before");
    assert.deepEqual(read(`courseGroups/${answer.body.groupId}`).facilitatorUids, []);
  });

  test("an Autumn run names exactly as before, whatever is stored about the person", async () => {
    fresh();
    // A by-hand standing on Autumn's run cannot be made by the add (a combined form is Not found); written here, it changes nothing.
    world.db.seed(standingPath("pia", RUN.agi), { kind: "standing", runId: RUN.agi, termId: ROUND, intakeId: AGI, uid: "pia", role: "facilitator", how: "by-hand", byUid: "zach", at: NOW, availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "" });
    const named = await name("zach", AUTUMN_GROUP, ["claudia", "pia"]);
    assert.equal(named.status, 200, JSON.stringify(named.body));
  });
});

// ---------------------------------------------------------------------------
// 7. The free page
// ---------------------------------------------------------------------------

describe("7. the free page", () => {
  const pageFor = (uid) => freePage.loadFreeConfirmPage(world.db, uid, TERM, INTAKE, new Date(), made.sessionOf(uid));

  test("open to a facilitator with a standing and no place; closed again once it has ended; closed to anybody else", async () => {
    fresh();
    assert.equal((await pageFor("pia")).state, "missing", "before the add");
    await add("tess", { uid: "pia", email: false });
    const page = await pageFor("pia");
    assert.equal(page.state, "page");
    assert.deepEqual([page.courseName, page.placeBy, page.confirmedOn, page.applicationWeek], ["AGI Strategy Fellowship", null, null, null]);
    world.db.seed("availability/pia", savedWeek(new Date("2027-01-26T11:00:00Z")));
    assert.equal((await pageFor("pia")).confirmedOn, "Tue 26 Jan");
    // Without the caller's own session the loader asks nothing of a standing.
    assert.equal((await freePage.loadFreeConfirmPage(world.db, "pia", TERM, INTAKE, new Date())).state, "missing");
    world.db.poke(standingPath("pia"), { endedAt: new Date("2027-01-26T12:00:00Z"), endedByUid: "zach" });
    assert.equal((await pageFor("pia")).state, "missing");
    assert.equal((await pageFor("quinn")).state, "missing");
    assert.equal((await pageFor("nobody")).state, "missing");
  });

  test("a confirmation made before the standing began counts for one that came by an invitation or an application, never for one added by hand", async () => {
    // Weeks before the standings, in London.
    const earlier = new Date("2026-12-07T16:30:00Z");
    for (const how of ["invitation", "application", "by-hand"]) {
      fresh();
      world.db.seed(standingPath("quinn"), { kind: "standing", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "quinn", role: "facilitator", how, byUid: "tess", at: NOW, availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "" });
      world.db.seed("availability/quinn", savedWeek(earlier));
      const page = await pageFor("quinn");
      assert.equal(page.state, "page", how);
      assert.equal(page.confirmedOn, how === "by-hand" ? null : "Mon 7 Dec", how);
    }
  });
});

// ---------------------------------------------------------------------------
// 8. Deletion
// ---------------------------------------------------------------------------

describe("8. the standing goes with the account and with the run", () => {
  test("the account's deletion deletes a standing about it and clears byUid naming it", async () => {
    fresh();
    await add("tess", { uid: "pia", email: false });
    await add("tess", { uid: "quinn", email: false });
    await deletion.clearFacilitatorAsks(world.db, "pia");
    assert.equal(read(standingPath("pia")), undefined);
    await deletion.clearFacilitatorAsks(world.db, "tess");
    assert.equal(read(standingPath("quinn")).byUid, "");
    assert.equal(S.normaliseStanding(read(standingPath("quinn"))).uid, "quinn", "still a standing");
  });

  test("the run's drain finds it by the one equality the store reads it by", async () => {
    fresh();
    await add("tess", { uid: "pia", email: false });
    assert.deepEqual((await store.readStandingsOfRun(world.db, SPRING)).map((each) => each.uid), ["pia"]);
    const cascade = readFileSync(join(ROOT, "src", "lib", "firestore", "courseDeletion.ts"), "utf8");
    assert.match(cascade, /drainQuery\(db, FACILITATING_COLLECTION, byRunId\(FACILITATING_COLLECTION\), budget\)/);
    assert.equal(read(standingPath("pia")).runId, SPRING);
  });
});

// ---------------------------------------------------------------------------
// 9. The read route's `waiting`
// ---------------------------------------------------------------------------

const readRoute = await courseRoute("runs", "[runId]", "facilitators");

describe("9. the facilitators with no group yet, as the Facilitators view reads them", () => {
  const readAs = (who, runId = SPRING) => call(who, readRoute.GET, { runId }, { course: true });

  test("for the intake's lead and an admin: each with no group, by hand, and what is known; nobody else, and no other run", async () => {
    fresh();
    await add("tess", { uid: "pia", email: true });
    await add("tess", { uid: "quinn", email: false });
    world.db.seed("availability/quinn", savedWeek(new Date("2027-01-26T11:00:00Z")));
    for (const who of ["tess", "zach"]) {
      const answer = await readAs(who);
      assert.equal(answer.status, 200);
      assert.deepEqual(answer.body.waiting, [
        { uid: "pia", name: "Pia Marsh", first: "Pia", how: "by-hand", addedOn: "Tue 26 Jan", availabilityNeeded: true, askedOn: "Tue 26 Jan", givenOn: null },
        { uid: "quinn", name: "Quinn Abel", first: "Quinn", how: "by-hand", addedOn: "Tue 26 Jan", availabilityNeeded: false, askedOn: null, givenOn: "Tue 26 Jan" },
      ]);
    }
    // Named on a group, Quinn has one: off the list.
    assert.equal((await name("tess", GROUP_B, ["quinn"])).status, 200);
    assert.deepEqual((await readAs("tess")).body.waiting.map((each) => each.uid), ["pia"]);
    // The run's track lead reads the groups and not this; an Autumn run has none.
    const track = await readAs("yusuf");
    assert.equal(track.status, 200);
    assert.equal("waiting" in track.body, false);
    const autumn = await readAs("zach", RUN.agi);
    assert.equal(autumn.status, 200);
    assert.equal("waiting" in autumn.body, false);
    assert.equal(JSON.stringify((await readAs("tess")).body.waiting).includes("@"), false, "never an address");
  });

  test("somebody who goes by another name: the row's first name is the one the email greets, so the preview and its button say what goes", async () => {
    fresh();
    const who = session("ottoline", "member", false, "Ottoline Brack");
    world.db.seed("users/ottoline", userDoc(who, { profile: { ...userDoc(who).profile, preferredName: "Lina" } }));
    // And somebody whose account holds no name at all: the email greets "Hi there,".
    const unnamed = session("unnamed", "member", false, "Unnamed Person");
    world.db.seed("users/unnamed", userDoc(unnamed, { displayName: "", profile: { ...userDoc(unnamed).profile, preferredName: "" } }));
    assert.equal((await add("tess", { uid: "ottoline", email: true })).status, 200);
    assert.equal((await add("tess", { uid: "unnamed", email: true })).status, 200);
    const greetings = await Promise.all(world.mail.map(async (sent) => [sent.to, (await emailText(sent)).match(/(Hi [^,]*,) You've been added/)?.[1]]));
    assert.deepEqual(greetings, [["ottoline@example.com", "Hi Lina,"], ["unnamed@example.com", "Hi there,"]]);
    const rows = new Map((await readAs("tess")).body.waiting.map((each) => [each.uid, each]));
    assert.deepEqual([rows.get("ottoline").name, rows.get("ottoline").first], ["Ottoline Brack", "Lina"], "the list names them in full, the email greets the name they go by");
    assert.equal(rows.get("unnamed").first, "");
    // The preview is drawn by the email's own function from the row: it greets as the email did.
    for (const [uid, greeting] of [["ottoline", "Hi Lina,"], ["unnamed", "Hi there,"]]) {
      const preview = W.facilitatorAddedEmail({ firstName: rows.get(uid).first, courseName: "AGI Strategy Fellowship", link: "#" });
      assert.equal(preview.paragraphs[0], greeting, uid);
    }
    assert.equal(W.emailName(rows.get("ottoline").first || rows.get("ottoline").name), "Email Lina");
    // The component draws the preview and the button from the row's `first`, never from the name.
    // (And the dialog's course line is the course and the term.)
    assert.equal(W.courseAndTerm("Ethics of Machines", "Winter 2031"), "Ethics of Machines · Winter 2031");
    assert.equal(W.courseAndTerm("Ethics of Machines", " "), "Ethics of Machines");
    const component = readFileSync(join(ROOT, "src", "features", "applications", "groups", "facilitators", "FacilitatorsWithNoGroup.tsx"), "utf8");
    assert.match(component, /facilitatorAddedEmail\(\{ firstName: person\.first,/);
    assert.match(component, /W\.emailName\(person\.first \|\| person\.name\)/);
    assert.match(component, /W\.courseAndTerm\(courseName, termLabel\)/);
  });

  test("drawn only on an intake's Facilitators view, so a combined form's view reads no more than it did; the picker reads who is held again after a change", () => {
    const page = readFileSync(join(ROOT, "src", "app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)", "groups", "facilitators", "page.tsx"), "utf8");
    assert.match(page, /<GroupFacilitators\s+runId=\{view\.run\.id\}\s+intake=\{isPerCourseReading\(outcome\.form\) \? \{ termLabel: outcome\.form\.round\.label \} : null\}/);
    const view = readFileSync(join(ROOT, "src", "features", "applications", "groups", "GroupFacilitators.tsx"), "utf8");
    assert.match(view, /\{intake \? \(\s*<FacilitatorsWithNoGroup/);
    assert.equal((view.match(/<FacilitatorsWithNoGroup/g) ?? []).length, 1, "mounted once, behind intake");
    assert.match(view, /onChanged=\{\(\) => \{[^}]*setCandidates\(null\);\s*reload\(\);/);
  });
});

// ---------------------------------------------------------------------------
// 10. Restoring a group puts nobody back whose availability is needed
// ---------------------------------------------------------------------------

const archiveRoute = await courseRoute("groups", "[groupId]", "archive");

describe("10. somebody added by hand after their group was archived is not put back on it at a restore", () => {
  const restore = (who, groupId) => call(who, archiveRoute.PATCH, { groupId }, { body: { archived: false }, course: true });
  const question = (who, groupId) => call(who, archiveRoute.GET, { groupId }, { course: true });
  const archivedBy = { archived: true, archivedAt: new Date("2027-01-19T12:00:00Z"), archivedByUid: "zach" };
  const auditRows = () => world.db.paths().filter((path) => path.startsWith("courseAudit/")).map((path) => read(path));

  test("on an intake's run: the question says who, the restore leaves them off with its own History row, and somebody with no standing comes back", async () => {
    fresh();
    world.db.poke(`courseGroups/${GROUP_A}`, { ...archivedBy, facilitatorUids: ["claudia", "quinn"] });
    // Claudia is on nothing that still meets, so the add takes her.
    assert.equal((await add("tess", { uid: "claudia", email: false })).status, 200);
    const asked = await question("tess", GROUP_A);
    assert.equal(asked.status, 200);
    assert.equal(
      asked.body.note,
      "Claudia Reyes won’t be put back on Group A: we don’t know when they’re free and their main campus yet. Ask for their availability from the facilitators’ list.",
    );
    const done = await restore("tess", GROUP_A);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const group = read(`courseGroups/${GROUP_A}`);
    assert.deepEqual([group.archived, group.facilitatorUids], [false, ["quinn"]], "Quinn, with no standing, comes back; Claudia does not");
    assert.deepEqual(
      auditRows().map((row) => [row.kind, row.subjectUid ?? null]).sort(),
      [["facilitator-removed", "claudia"], ["group-restored", null]],
    );
    assert.equal(world.mail.length, 0, "nobody is emailed");
  });

  test("once they have given it, they come back with the group", async () => {
    fresh();
    world.db.poke(`courseGroups/${GROUP_A}`, archivedBy);
    assert.equal((await add("tess", { uid: "claudia", email: false })).status, 200);
    world.db.seed("availability/claudia", savedWeek(new Date("2027-01-26T13:00:00Z")));
    assert.equal((await question("zach", GROUP_A)).body.note, "");
    assert.equal((await restore("zach", GROUP_A)).status, 200);
    assert.deepEqual(read(`courseGroups/${GROUP_A}`).facilitatorUids, ["claudia"]);
  });

  test("a combined form's course restores exactly as before, whatever is stored about the person", async () => {
    fresh();
    // While Autumn's course still meets: once it is over, its groups stay as they are.
    mock.timers.setTime(new Date("2026-10-13T09:00:00Z").getTime());
    world.db.poke(`courseGroups/${AUTUMN_GROUP}`, { ...archivedBy, archivedAt: new Date("2026-10-06T12:00:00Z") });
    world.db.seed(standingPath("claudia", RUN.agi), { kind: "standing", runId: RUN.agi, termId: ROUND, intakeId: AGI, uid: "claudia", role: "facilitator", how: "by-hand", byUid: "zach", at: NOW, availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "" });
    assert.equal((await question("zach", AUTUMN_GROUP)).body.note, "");
    const done = await restore("zach", AUTUMN_GROUP);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(read(`courseGroups/${AUTUMN_GROUP}`).facilitatorUids, ["claudia"]);
    assert.deepEqual(auditRows().map((row) => row.kind), ["group-restored"]);
  });
});
