/**
 * A SECOND PLACE, AND "IN THE GROUP SINCE WEEK N": who may, and every
 * refusal, through the real handlers.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *   /api/admissions/forms/[roundId]/applications/[uid]/second-place
 *     GET, PUT { programmeId, reason }, DELETE { programmeId, reason }
 *   /api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/joined-week
 *     POST { weekNumber, reason }
 *
 * Both are an admin's alone: every other persona the lead suites use is
 * refused before anything is read or written, and a view-as session before
 * that. Each refusal of a second place says what can be done instead, and
 * nothing at all is written or emailed by a refusal. The whole path, both
 * routes pressed in turn on a run under way, is
 * `tests/applications-second-place-journey.test.mjs`.
 *
 * Real: every handler and the libraries behind them. Stubbed: what
 * `tests/lib/handoverWorld.mjs` stubs.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { INCUBATOR, applicationPath, decisionPath, loadJoin, makeWorld, seedWorld, short } from "./lib/handoverWorld.mjs";
import { AGI, B, PERSONAS, ROUND, RUN, TAIS, leadSeed } from "./lib/leadWorld.mjs";

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp {" +
    " static now() { return new Date(); }" +
    " static fromDate(date) { return date; }" +
    " static fromMillis(ms) { return new Date(ms); }" +
    " }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__secondPlaceGates", [["firebase-admin/firestore", FIRESTORE]]);
const { world, reset, call, everything, formRoute } = made;
const join_ = await loadJoin(made);
const route = await formRoute("applications", "[uid]", "second-place");
const joinedWeek = await formRoute("programmes", "[programmeId]", "people", "[uid]", "joined-week");
const words = await made.loadTs("lib/applications/intake/secondPlaceWords.ts");
const weekWords = await made.loadTs("lib/courses/joinedWeekWords.ts");
const people = await made.loadTs("lib/applications/review/people.ts");

/** The name an admin is shown for an applicant, as the refusals say it. */
const nameOf = (uid) => {
  const stored = world.db.read(applicationPath(uid));
  return people.applicantName({ fullName: "", preferredName: "", ...stored.sent.aboutYou }, stored.displayName ?? "");
};

/** Sat 24 Oct: decisions have gone out, the runs have not started. */
mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-24T10:00:00Z") });

const REASON = "Asked to join the technical track as well; agreed at the committee meeting.";
const at = (uid) => ({ roundId: ROUND, uid });
const give = (who, uid, body, options = {}) => call(who, route.PUT, at(uid), { body, ...options });
const takeBack = (who, uid, body, options = {}) => call(who, route.DELETE, at(uid), { body, ...options });
const lines = (kind) =>
  world.db
    .paths()
    .filter((path) => path.startsWith("courseAudit/"))
    .map((path) => world.db.read(path))
    .filter((row) => row.kind === kind);

describe("who may give or take back a second place", () => {
  beforeEach(() => reset(leadSeed()));

  for (const [who, label] of PERSONAS) {
    if (who === "zach") continue;
    test(`${label} is refused, before anything is read, and nothing is written`, async () => {
      const before = everything();
      const expected = who === null ? 401 : 403;
      assert.equal((await call(who, route.GET, at("dev"))).status, expected);
      assert.equal((await give(who, "dev", { programmeId: TAIS, reason: REASON })).status, expected);
      assert.equal((await takeBack(who, "dev", { programmeId: TAIS, reason: REASON })).status, expected);
      assert.equal(everything(), before);
      assert.deepEqual(world.mail, []);
    });
  }

  test("a view-as session is refused before a give or a take back, and nothing is written", async () => {
    const before = everything();
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON }, { viewAs: true })).status, 403);
    assert.equal((await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON }, { viewAs: true })).status, 403);
    assert.equal(everything(), before);
  });

  test("the body is checked before the form is read: a programme and a reason", async () => {
    assert.deepEqual(short(await give("zach", "dev", { reason: REASON })), [400, words.CHOOSE_A_PROGRAMME]);
    assert.deepEqual(short(await give("zach", "dev", { programmeId: TAIS, reason: "  " })), [400, words.SAY_WHY]);
    assert.deepEqual(short(await takeBack("zach", "dev", { programmeId: TAIS })), [400, words.SAY_WHY_BACK]);
    assert.deepEqual(short(await give("zach", "dev", { programmeId: TAIS, reason: "x".repeat(501) })), [400, words.REASON_TOO_LONG]);
  });

  test("an admin's own application is refused before anything is read", async () => {
    assert.equal((await give("zach", "zach", { programmeId: TAIS, reason: REASON })).status, 403);
    assert.equal((await call("zach", route.GET, at("zach"))).status, 404);
  });
});

describe("what giving a second place refuses, each with what to do instead", () => {
  beforeEach(() => reset(leadSeed()));

  const refused = async (uid, programmeId, sentence) => {
    const before = everything();
    assert.deepEqual(short(await give("zach", uid, { programmeId, reason: REASON })), [409, sentence]);
    assert.equal(everything(), before, "a refusal writes nothing");
    assert.deepEqual(world.mail, []);
  };

  test("before decision day the ordinary decisions are the way", async () => {
    reset(seedWorld({ sent: false }));
    await refused("dev", TAIS, words.NOT_YET_DECISION_DAY);
    assert.deepEqual(short(await call("zach", route.GET, at("dev"))), [409, words.NOT_YET_DECISION_DAY]);
  });

  test("somebody who has withdrawn, and somebody who holds no place by their own ranking", async () => {
    await refused("nina", TAIS, words.hasWithdrawn(nameOf("nina")));
    // Told no offer this time, and invited and not yet answered: neither holds a place their ranking gives.
    await refused("omar", TAIS, words.holdsNoPlace(nameOf("omar")));
    await refused("ines", TAIS, words.holdsNoPlace(nameOf("ines")));
  });

  test("the place they hold, a programme not on the form, and one whose run cannot take people", async () => {
    await refused("dev", AGI, words.alreadyHolds("AGI Strategy"));
    await refused("dev", "not-a-programme", words.NOT_ON_THE_FORM);
    await refused("dev", INCUBATOR, words.runCannotTake("Research incubator", "Say which course run this programme places people on first."));
  });

  test("a programme they ranked above the place they hold would move the place, so it is refused", async () => {
    // Amara ranked Technical AI Safety first; it pooled her, and AGI Strategy placed her.
    const seed = leadSeed();
    seed[applicationPath("amara")].sent.rankedProgrammeIds = [TAIS, AGI];
    seed[decisionPath("amara")].programmes[TAIS] = { ...seed[decisionPath("amara")].programmes[AGI], decision: "pool", poolReason: "capacity" };
    reset(seed);
    await refused("amara", TAIS, words.rankedAbove("Technical AI Safety", "AGI Strategy"));
  });

  test("one they already hold a second place on", async () => {
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    await refused("dev", TAIS, words.alreadySecond("Technical AI Safety"));
  });

  test("ranked lower or not ranked at all, the same write and one line naming nobody", async () => {
    for (const uid of ["amara", "dev"]) {
      const given = await give("zach", uid, { programmeId: TAIS, reason: REASON });
      assert.equal(given.status, 200, JSON.stringify(given.body));
      const stored = world.db.read(decisionPath(uid));
      assert.deepEqual(stored.exception.programmeIds, [TAIS]);
      assert.equal(stored.programmes[TAIS].decision, "accept");
    }
    assert.deepEqual(lines("application-exception").map((row) => row.subjectUid).sort(), ["amara", "dev"]);
    for (const row of lines("application-exception")) assert.ok(!/Amara|Dev /.test(JSON.stringify(row)));
    assert.deepEqual(world.mail, []);
    assert.deepEqual(world.pushes, []);
  });
});

describe("taking a second place back", () => {
  beforeEach(() => reset(leadSeed()));

  test("before the hand-over: the Accept and the exception go, and one line says so", async () => {
    const before = structuredClone(world.db.read(decisionPath("dev")));
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    const back = await takeBack("zach", "dev", { programmeId: TAIS, reason: "Given on the wrong person." });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual(back.body.secondPlace.given, []);
    const after = world.db.read(decisionPath("dev"));
    assert.equal(after.exception, undefined);
    assert.equal(after.programmes[TAIS], undefined);
    assert.deepEqual(after.programmes[AGI], before.programmes[AGI]);
    assert.deepEqual(lines("application-exception-taken-back").map((row) => [row.subjectUid, row.programmeId, row.runId]), [["dev", TAIS, ""]]);
    assert.deepEqual(world.mail, []);
  });

  test("something that is no second place of theirs", async () => {
    const before = everything();
    assert.deepEqual(short(await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON })), [409, words.notASecondPlace("Technical AI Safety")]);
    assert.equal(everything(), before);
  });

  test("once they are on the programme's run, it is Take off the run on the Groups tab", async () => {
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.equal((await join_.press("zach", TAIS)).status, 200);
    const read = await call("zach", route.GET, at("dev"));
    assert.deepEqual(read.body.secondPlace.given.map((place) => place.onRun), [true]);
    const before = everything();
    assert.deepEqual(short(await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON })), [409, words.onTheRunAlready("Technical AI Safety")]);
    assert.equal(everything(), before);
  });
});

describe("in the group since week N", () => {
  const params = (uid, programmeId = AGI) => ({ roundId: ROUND, programmeId, uid });
  const set = (who, uid, body, options = {}) => call(who, joinedWeek.POST, params(uid), { body, course: true, ...options });

  beforeEach(async () => {
    reset(leadSeed());
    assert.equal((await join_.press("zach", AGI)).status, 200);
    assert.equal((await join_.place("zach", [{ uid: "amara", groupId: B }])).status, 200);
  });

  for (const [who, label] of PERSONAS) {
    if (who === "zach") continue;
    test(`${label} is refused before the body is read, and nothing is written`, async () => {
      const before = everything();
      assert.equal((await set(who, "amara", { weekNumber: 1, reason: REASON })).status, who === null ? 401 : 403);
      assert.equal(everything(), before);
    });
  }

  test("a view-as session is refused first", async () => {
    const before = everything();
    assert.equal((await set("zach", "amara", { weekNumber: 1, reason: REASON }, { viewAs: true })).status, 403);
    assert.equal(everything(), before);
  });

  test("the body, a seat that is not in a group, and a week the group's clock has not reached", async () => {
    const before = everything();
    assert.deepEqual(short(await set("zach", "amara", { weekNumber: 0, reason: REASON })), [400, weekWords.JOINED_WEEK_WORDS.chooseWeek]);
    assert.deepEqual(short(await set("zach", "amara", { weekNumber: 1 })), [400, weekWords.JOINED_WEEK_WORDS.sayWhy]);
    assert.deepEqual(short(await set("zach", "nobody", { weekNumber: 1, reason: REASON })), [409, weekWords.JOINED_WEEK_WORDS.noSeat]);
    // Before the run starts, a group is in week 1.
    assert.deepEqual(short(await set("zach", "amara", { weekNumber: 2, reason: REASON })), [409, weekWords.notReachedWords("Group B", 1)]);
    assert.equal(everything(), before);
  });

  test("the week it already says writes nothing, and nobody is emailed", async () => {
    const before = everything();
    const same = await set("zach", "amara", { weekNumber: 1, reason: REASON });
    assert.equal(same.status, 200, JSON.stringify(same.body));
    assert.equal(same.body.changed, false);
    assert.equal(everything(), before);
    assert.deepEqual(world.mail, []);
    assert.equal(world.db.read(`courseEnrolments/${RUN.agi}__amara`).joinedWeekNumber, 1);
  });
});
