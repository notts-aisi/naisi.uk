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
 * nothing at all is written or emailed by a refusal. A second place leaves
 * the programme's entry exactly as it found it once taken back (nothing, a
 * lead's Accept, a Pool or a Decline), and is taken back whenever the person
 * holds no active seat on the programme's run. The whole path, both
 * routes pressed in turn on a run under way, is
 * `tests/applications-second-place-journey.test.mjs`.
 *
 * Real: every handler and the libraries behind them. Stubbed: what
 * `tests/lib/handoverWorld.mjs` stubs.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { COURSE, INCUBATOR, applicationPath, decisionPath, groupDoc, loadJoin, makeWorld, seedWorld, short } from "./lib/handoverWorld.mjs";
import { AGI, B, PERSONAS, ROUND, RUN, TAIS, leadSeed, slot } from "./lib/leadWorld.mjs";
import { takeOff } from "./lib/takeOff.mjs";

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
const normalise = await made.loadTs("lib/applications/normalise.ts");
const decisions = await made.loadTs("lib/applications/decisions.ts");
const repo = await made.loadTs("lib/applications/repo.ts");
const staffRepo = await made.loadTs("lib/applications/staffRepo.ts");
const peopleLoad = await made.loadTs("lib/applications/people/load.ts");

/** Technical AI Safety's one group, for a second place placed on its run. */
const T = "tais-autumn-2026-wednesday__grp00009";
/** The lead suites' term, with Technical AI Safety's run under way and one group on it. */
const taisSeed = () => {
  const seed = leadSeed();
  seed[`courseRuns/${RUN.tais}`] = { ...seed[`courseRuns/${RUN.tais}`], status: "running", groupCount: 1 };
  seed[`courseGroups/${T}`] = groupDoc({ runId: RUN.tais, courseId: COURSE.tais, name: "Group T", facilitatorUids: ["rahul"], session: slot({ weekday: 3 }) });
  return seed;
};

/** The name an admin is shown for an applicant, as the refusals say it. */
const nameOf = (uid) => {
  const stored = world.db.read(applicationPath(uid));
  return people.applicantName({ fullName: "", preferredName: "", ...stored.sent.aboutYou }, stored.displayName ?? "");
};

/** Sat 24 Oct: decisions have gone out, the runs have not started. */
mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-24T10:00:00Z") });

const REASON = "Asked to join the technical track as well; agreed at the committee meeting.";
const at = (uid) => ({ roundId: ROUND, uid });
// A second place goes with the admin's own message: every give carries one unless the test is about its absence.
const MESSAGE = "We would like to offer you a second place, from the committee.";
const give = (who, uid, body, options = {}) => call(who, route.PUT, at(uid), { body: body && typeof body === "object" && !("message" in body) ? { ...body, message: MESSAGE } : body, ...options });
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
    world.mail.length = 0;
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
    // Each give emailed its person the admin's own message, and nobody else.
    assert.deepEqual(world.mail.map((message) => message.kind), ["application", "application"]);
    assert.deepEqual(world.pushes, []);
  });
});

describe("taking a second place back", () => {
  beforeEach(() => reset(taisSeed()));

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
    // Only the message that came with the give: taking a place back emails nobody.
    assert.equal(world.mail.length, 1);
  });

  test("something that is no second place of theirs", async () => {
    const before = everything();
    assert.deepEqual(short(await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON })), [409, words.notASecondPlace("Technical AI Safety")]);
    assert.equal(everything(), before);
  });

  /** Who the readers say holds a place on Technical AI Safety, and its free places. */
  const readers = async () => {
    const form = await repo.loadForm(world.db, ROUND);
    const applications = await staffRepo.listSentApplications(world.db, form);
    const decided = await staffRepo.listDecisions(world.db, ROUND);
    const applicants = applications.filter(decisions.isInTerm).map((application) => ({
      uid: application.uid,
      ranked: application.sent.rankedProgrammeIds.filter((id) => form.programmeIds.includes(id)),
      decision: decided.get(application.uid) ?? null,
      application,
    }));
    const tally = decisions.tallyTerm(form, applicants);
    const dev = applicants.find((each) => each.uid === "dev");
    const people = await peopleLoad.loadProgrammePeople(world.db, made.sessionOf("zach"), ROUND, TAIS);
    return {
      devHolds: decisions.holdingOf(dev, new Set(form.programmeIds)).places,
      people: people.view.rows.map((row) => row.uid),
      placed: tally.programmes[TAIS].placed,
      free: decisions.freePlaces(form, tally, TAIS),
    };
  };

  test("handed over and not in a group: taken back, the run's own row left as it is", async () => {
    const before = await readers();
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.equal((await join_.press("zach", TAIS)).status, 200);
    const row = JSON.stringify(world.db.read(`courseApplications/${RUN.tais}__dev`));
    const back = await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(world.db.read(decisionPath("dev")).exception, undefined);
    assert.equal(JSON.stringify(world.db.read(`courseApplications/${RUN.tais}__dev`)), row);
    assert.deepEqual(await readers(), before);
  });

  test("in a group of the run and active: refused, saying to take them off the run first", async () => {
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.equal((await join_.press("zach", TAIS)).status, 200);
    assert.equal((await call("zach", join_.routes.allocate.POST, { runId: RUN.tais }, { body: { placements: [{ uid: "dev", groupId: T }] }, course: true })).status, 200);
    const read = await call("zach", route.GET, at("dev"));
    assert.deepEqual(read.body.secondPlace.given.map((place) => place.seated), [true]);
    const before = everything();
    const refused = await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON });
    assert.deepEqual(short(refused), [
      409,
      "They are in a group on Technical AI Safety’s run. Take them off the run on Technical AI Safety’s Groups tab first, then take the second place back here.",
    ]);
    assert.equal(everything(), before);
  });

  test("taken off the run: taken back, and no reader counts the place any more", async () => {
    const before = await readers();
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.equal((await join_.press("zach", TAIS)).status, 200);
    assert.equal((await call("zach", join_.routes.allocate.POST, { runId: RUN.tais }, { body: { placements: [{ uid: "dev", groupId: T }] }, course: true })).status, 200);
    const removed = await takeOff(call, "zach", join_.routes.remove.POST, { runId: RUN.tais, uid: "dev" });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    // Taking them off the run gives the second place back by itself to nobody: the readers still count it.
    const off = await readers();
    assert.deepEqual([off.devHolds, off.placed], [[AGI, TAIS], before.placed + 1]);
    const back = await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    const after = await readers();
    assert.deepEqual(after, before);
    assert.deepEqual(after.devHolds, [AGI]);
    assert.ok(!after.people.includes("dev"));
  });
});

describe("what a second place finds on the programme is what taking it back leaves", () => {
  /** The decision document without its `updatedAt`, which every write moves. */
  const doc = (uid) => {
    const { updatedAt: _updatedAt, ...rest } = structuredClone(world.db.read(decisionPath(uid)) ?? {});
    return rest;
  };
  const lead = (decision, over = {}) => ({
    decision,
    poolReason: null,
    couldSuitProgrammeId: null,
    decidedByUid: "tess",
    decidedAt: new Date("2026-10-20T09:00:00Z"),
    ...over,
  });

  test("no entry: the Accept is the second place's own, and taking it back deletes it", async () => {
    reset(leadSeed());
    const before = doc("dev");
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    const given = world.db.read(decisionPath("dev"));
    assert.deepEqual([given.programmes[TAIS].decision, given.programmes[TAIS].decidedByUid], ["accept", "zach"]);
    assert.equal(given.exception.grants[TAIS].before, null);
    assert.equal((await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.deepEqual(doc("dev"), before);
  });

  test("the lead's own Accept: left exactly as it is, and still there after taking it back", async () => {
    const seed = leadSeed();
    seed[decisionPath("amara")].programmes[TAIS] = lead("accept");
    reset(seed);
    const before = doc("amara");
    assert.equal((await give("zach", "amara", { programmeId: TAIS, reason: REASON })).status, 200);
    const given = world.db.read(decisionPath("amara"));
    assert.deepEqual(given.programmes[TAIS], before.programmes[TAIS]);
    assert.equal(given.exception.grants[TAIS].before, "accept");
    assert.deepEqual(given.exception.programmeIds, [TAIS]);
    assert.equal((await takeBack("zach", "amara", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.deepEqual(doc("amara"), before);
  });

  for (const kept of [lead("pool", { poolReason: "better-fit", couldSuitProgrammeId: INCUBATOR }), lead("decline")]) {
    test(`the lead's ${kept.decision}: kept beside the exception, and put back field for field`, async () => {
      const seed = leadSeed();
      seed[decisionPath("amara")].programmes[TAIS] = kept;
      reset(seed);
      const before = doc("amara");
      assert.equal((await give("zach", "amara", { programmeId: TAIS, reason: REASON })).status, 200);
      const given = world.db.read(decisionPath("amara"));
      assert.deepEqual([given.programmes[TAIS].decision, given.programmes[TAIS].decidedByUid], ["accept", "zach"]);
      assert.deepEqual(given.exception.grants[TAIS].before, kept);
      assert.equal((await takeBack("zach", "amara", { programmeId: TAIS, reason: REASON })).status, 200);
      assert.deepEqual(doc("amara"), before);
    });
  }

  test("an exception with no grants kept reads and is taken back as before", async () => {
    const seed = leadSeed();
    const live = {
      ...seed[decisionPath("dev")],
      programmes: {
        ...seed[decisionPath("dev")].programmes,
        [TAIS]: { decision: "accept", poolReason: null, couldSuitProgrammeId: null, decidedByUid: "zach", decidedAt: new Date("2026-11-20T10:00:00Z") },
      },
      exception: { programmeIds: [TAIS], reason: REASON, setByUid: "zach", setAt: new Date("2026-11-20T10:00:00Z") },
    };
    seed[decisionPath("dev")] = live;
    reset(seed);
    const stored = normalise.normaliseDecision(`${ROUND}__dev`, world.db.read(decisionPath("dev")));
    assert.deepEqual(stored.exception.grants, {});
    const read = await call("zach", route.GET, at("dev"));
    assert.deepEqual(
      read.body.secondPlace.given.map((place) => [place.programmeId, place.reason, place.seated]),
      [[TAIS, REASON, false]],
    );
    assert.equal((await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    const after = doc("dev");
    assert.equal(after.exception, undefined);
    assert.equal(after.programmes[TAIS], undefined);
    assert.deepEqual(after.programmes[AGI], live.programmes[AGI]);
  });

  test("a further second place beside one in the live shape keeps the first one's own reason and giver", async () => {
    // Incubator names Technical AI Safety's run here, so it can take a second place too.
    const seed = taisSeed();
    seed[`admissionRounds/${ROUND}`].programmes[INCUBATOR].runId = RUN.tais;
    seed[`admissionRounds/${ROUND}`].programmes[INCUBATOR].courseId = COURSE.tais;
    seed["users/nadia"] = { ...seed["users/nadia"], role: "admin" };
    const firstAt = new Date("2026-11-20T10:00:00Z");
    const tais = { decision: "accept", poolReason: null, couldSuitProgrammeId: null, decidedByUid: "zach", decidedAt: firstAt };
    seed[decisionPath("dev")] = {
      ...seed[decisionPath("dev")],
      programmes: { ...seed[decisionPath("dev")].programmes, [TAIS]: tais },
      exception: { programmeIds: [TAIS], reason: REASON, setByUid: "zach", setAt: firstAt },
    };
    reset(seed);
    const firstName = (await call("zach", route.GET, at("dev"))).body.secondPlace.given[0].by;
    const other = "Also joining the incubator, agreed with its lead.";
    const given = await give("nadia", "dev", { programmeId: INCUBATOR, reason: other });
    assert.equal(given.status, 200, JSON.stringify(given.body));
    assert.deepEqual(
      given.body.secondPlace.given.map((place) => [place.programmeId, place.reason, place.by]),
      [
        [TAIS, REASON, firstName],
        [INCUBATOR, other, given.body.secondPlace.given[1].by],
      ],
    );
    assert.notEqual(given.body.secondPlace.given[1].by, firstName);
    assert.equal((await takeBack("nadia", "dev", { programmeId: INCUBATOR, reason: other })).status, 200);
    const stored = normalise.normaliseDecision(`${ROUND}__dev`, world.db.read(decisionPath("dev")));
    assert.deepEqual(stored.exception.programmeIds, [TAIS]);
    assert.deepEqual(stored.exception.grants[TAIS], { reason: REASON, setByUid: "zach", setAt: firstAt, before: null });
    assert.deepEqual(world.db.read(decisionPath("dev")).programmes[TAIS], tais);
    assert.equal(world.db.read(decisionPath("dev")).programmes[INCUBATOR], undefined);
    const ranked = world.db.read(applicationPath("dev")).sent.rankedProgrammeIds;
    assert.deepEqual(decisions.placesHeld(ranked, stored), [AGI, TAIS]);
    const read = await call("zach", route.GET, at("dev"));
    assert.deepEqual(read.body.secondPlace.given.map((place) => [place.programmeId, place.reason, place.by]), [[TAIS, REASON, firstName]]);
  });

  test("a kept entry in any other shape is no entry to put back, and a kept map naming no programme of the exception is ignored", () => {
    const read = (given) =>
      normalise.normaliseDecision("d", {
        programmes: {},
        exception: { programmeIds: [TAIS], reason: REASON, setByUid: "zach", setAt: null, grants: given },
      }).exception.grants;
    assert.deepEqual(read(undefined), {});
    assert.deepEqual(read({ [AGI]: { reason: REASON, setByUid: "zach", setAt: null, before: null } }), {});
    assert.deepEqual(read({ [TAIS]: { reason: REASON, setByUid: "zach", setAt: null, before: { decision: "accept", decidedByUid: "tess" } } }), {});
    assert.deepEqual(read({ [TAIS]: { reason: REASON, setByUid: "zach", setAt: null, before: { decision: "pool", decidedByUid: "tess" } } }), {});
    assert.deepEqual(read({ [TAIS]: { reason: REASON, setByUid: "zach", setAt: null } }), {});
    assert.equal(read({ [TAIS]: { reason: REASON, setByUid: "zach", setAt: null, before: "accept" } })[TAIS].before, "accept");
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

describe("the message that goes with a second place", () => {
  beforeEach(() => reset(taisSeed()));

  test("a blank or missing message is refused before anything is read, and nothing is written or sent", async () => {
    const before = everything();
    for (const body of [{ programmeId: TAIS, reason: REASON, message: "   " }, { programmeId: TAIS, reason: REASON, message: undefined }]) {
      const answer = await call("zach", route.PUT, at("dev"), { body });
      assert.deepEqual(short(answer), [400, words.SAY_YOUR_MESSAGE]);
    }
    assert.deepEqual(short(await call("zach", route.PUT, at("dev"), { body: { programmeId: TAIS, reason: REASON, message: "x".repeat(4001) } })), [400, words.MESSAGE_TOO_LONG]);
    assert.equal(everything(), before);
    assert.deepEqual(world.mail, []);
  });

  test("it is emailed once, to that person, as the admin wrote it, and a place taken back sends nothing", async () => {
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.equal(world.mail.length, 1);
    assert.match(JSON.stringify(world.mail[0].react), /second place, from the committee/);
    assert.equal((await give("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 409, "a second press gives nothing and sends nothing");
    assert.equal(world.mail.length, 1);
    assert.equal((await takeBack("zach", "dev", { programmeId: TAIS, reason: REASON })).status, 200);
    assert.equal(world.mail.length, 1);
  });

  test("a message that did not go is told to the admin, never reported as sent", async () => {
    world.mailFate = () => "suppressed";
    const suppressed = await give("zach", "dev", { programmeId: TAIS, reason: REASON });
    assert.equal(suppressed.status, 200);
    assert.deepEqual([suppressed.body.emailed, suppressed.body.why], [false, "that address is suppressed"]);
    reset(taisSeed());
    world.mailFate = () => "fail";
    const refused = await give("zach", "dev", { programmeId: TAIS, reason: REASON });
    assert.deepEqual([refused.status, refused.body.emailed, refused.body.why], [200, false, "the mail service refused it"]);
    reset(taisSeed());
    const fine = await give("zach", "dev", { programmeId: TAIS, reason: REASON });
    assert.equal(fine.body.emailed, true);
  });

  test("the template for the box names them, the programme and the term, and no word applicants never see", async () => {
    const template = words.secondPlaceMessageTemplate({ firstName: "Dev", programme: "Technical AI Safety", term: "Autumn 2026" });
    assert.match(template, /Hello Dev,/);
    assert.match(template, /Technical AI Safety, Autumn 2026/);
    assert.ok(!/waitlist|rejected|\bpool\b|on hold|\bscore\b|\blean\b/i.test(template));
  });
});
