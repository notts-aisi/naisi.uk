/**
 * SETTING AN INTAKE UP: WHAT IS STORED, AND WHO MAY CHANGE IT (run via `npm test`).
 *
 * An intake of a per-course term is set up on one writer, `updateIntake`,
 * behind `PUT /api/admissions/forms/[roundId]/programmes/[programmeId]/intake`.
 * An admin changes everything on it. The intake's lead, while they stand as
 * one, changes its dates (the day groups go out and the day rolling
 * applications end among them), its places, the people in a group, where
 * sessions are held, the two steps somebody says are right, and its weeks;
 * who leads, how people join, the applications switch and taking the course
 * off its term stay an admin's alone. This suite holds, ON THE SERVER:
 *
 * 1. WHO MAY CHANGE EACH FIELD, every field asked of every reader: an admin,
 *    the intake's lead, a lead whose standing has lapsed, the intake's
 *    reviewer, the lead of the term's other intake, SU-recognised committee
 *    named on nothing, committee the SU does not recognise, a facilitator on
 *    the intake's run, a member, somebody signed out, and a view-as session.
 *    Nothing is written for anybody refused.
 * 2. WHAT IS STORED, and that an intake made before any of it reads the same
 *    as it did: every new field has a meaning when it is missing.
 * 3. THE DAY ROLLING APPLICATIONS END closes the intake through the window
 *    every apply page and route already asks, and the public reader reads it
 *    closed; before it, nothing changes.
 * 4. THE WEEKS write the run's week plan through the Weeks tab's own
 *    judgement, and are refused where a change on that tab would be; the
 *    Weeks tab's own steps keep a week's session mark.
 * 5. THE DAY GROUPS GO OUT is the run's own day, the one every sentence that
 *    names it reads.
 * 6. TAKING A COURSE OFF ITS TERM, never while anybody holds a place.
 *
 * Real: every handler and library loaded. Faked: `server-only`,
 * `next/server`, the Admin SDK's sentinels and handle, the session, the
 * view-as guard and the mail door, which records and sends nothing. The
 * clock is pinned wherever a date decides anything.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, COURSE, makeWorld } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, RUN, TERM, intakeEntry, termSeed } from "./lib/perCourseTermWorld.mjs";

/** Sun 10 Jan 2027, noon: Spring's first intake takes applications. Every date here is the suite's own. */
mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-10T12:00:00Z") });

const made = makeWorld("__intakeSetUp");
const { world, reset, call, everything, formRoute, lib } = made;

const write = await lib("applications", "intakes", "write.ts");
const parse = await lib("applications", "intakes", "parse.ts");
const normalise = await lib("applications", "intakes", "normalise.ts");
const view = await lib("applications", "intakes", "view.ts");
const window = await lib("applications", "intakes", "apply", "window.ts");
const applyModel = await lib("applications", "intakes", "apply", "model.ts");
const publicReader = await lib("applications", "intakes", "public.ts");
const planModel = await lib("courses", "weekPlanEdit", "model.ts");
const planWords = await lib("courses", "weekPlanEdit", "words.ts");
const fromTimeline = await lib("courses", "weekPlanEdit", "fromTimeline.ts");
const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");

// A member who facilitates a group of the intake's run: a role on the course, none on the intake.
CAST.fern = session("fern", "member", false, "Fern Okafor");
CAST.chas = CAST.chas ?? session("chas", "committee", false, "Chas Pike");

const RUN_ID = RUN.agiSpring;
const SETTINGS = `intakeSettings/${TERM}__${INTAKE}`;
const TERM_PATH = `admissionRounds/${TERM}`;
const RUN_PATH = `courseRuns/${RUN_ID}`;

/** The world, with the facilitator on the run and, when asked, the lead's standing lapsed. */
function fresh({ lapsed = false, term = {}, over = {} } = {}) {
  const seed = termSeed({
    term,
    over: {
      "users/fern": userDoc(CAST.fern),
      "users/chas": userDoc(CAST.chas),
      [`courseGroups/agi-spring-group__grp00009`]: {
        runId: RUN_ID,
        courseId: COURSE.agi,
        name: "Group A",
        facilitatorUids: ["fern"],
        capacity: 8,
        memberCount: 0,
        archived: false,
      },
      ...over,
    },
  });
  if (lapsed) seed["users/tess"] = { ...seed["users/tess"], suRecognised: false };
  return reset(seed);
}

// The route reads both halves (the term, and the run's weeks and groups the week plan's judgement asks
// about), so it is handed the store as the course routes are: the same documents, with `limit()`.
const put = (uid, body, extra = {}) => call(uid, intakeRoute.PUT, { roundId: TERM, programmeId: INTAKE }, { body, course: true, ...extra });
const entryNow = () => world.db.read(TERM_PATH).programmes[INTAKE];
const settingsNow = () => world.db.read(SETTINGS);

/** Every reader, with what each is on Spring 2027, the answer for a lead's field, and for an admin's alone. */
const READERS = [
  { uid: "zach", who: "an admin", leadField: 200, adminField: 200 },
  { uid: "tess", who: "the intake's lead", leadField: 200, adminField: 403 },
  { uid: "tess", who: "a lead whose standing has lapsed", leadField: 403, adminField: 403, lapsed: true },
  { uid: "lloyd", who: "the intake's reviewer", leadField: 403, adminField: 403 },
  { uid: "nadia", who: "the lead of the term's other intake", leadField: 403, adminField: 403 },
  { uid: "yusuf", who: "SU-recognised committee named on nothing", leadField: 403, adminField: 403 },
  { uid: "chas", who: "committee the SU does not recognise", leadField: 403, adminField: 403 },
  { uid: "fern", who: "a facilitator on the intake's run", leadField: 403, adminField: 403 },
  { uid: "nobody", who: "a member", leadField: 403, adminField: 403 },
  { uid: null, who: "somebody signed out", leadField: 401, adminField: 401 },
  { uid: "zach", who: "an admin in a view-as session", leadField: 403, adminField: 403, viewAs: true },
];

/** Spring's two intakes, the first with `over` laid on top. */
const withIntake = (over) => ({ programmes: { [INTAKE]: intakeEntry(over), [INTAKE_TWO]: termSeed()[TERM_PATH].programmes[INTAKE_TWO] } });

/** A lead's field: the request, what it stores when it is taken, and the term it is asked of (the suite's own by default). */
const LEAD_FIELDS = [
  // CHANGED ON PURPOSE: asked of an intake switched open whose opening day is still ahead, moved to another
  // day ahead. Once it has opened, its opening day is an admin's ("a lead does not open or close
  // applications through a date", below).
  [
    "opensAt",
    { opensAt: "2027-01-16T09:00:00.000Z" },
    () => entryNow().opensAt.toISOString?.() ?? String(entryNow().opensAt),
    "2027-01-16T09:00:00.000Z",
    withIntake({ opensAt: new Date("2027-01-15T09:00:00Z") }),
  ],
  ["applyBy", { applyBy: "2027-01-30T23:59:00.000Z" }, () => new Date(entryNow().applyBy).toISOString(), "2027-01-30T23:59:00.000Z"],
  ["resultsBy", { resultsBy: "2027-02-05" }, () => entryNow().resultsBy, "2027-02-05"],
  ["week1", { week1: "2027-02-15" }, () => [entryNow().week1, world.db.read(RUN_PATH).startDate], ["2027-02-15", "2027-02-15"]],
  ["groupsOutOn", { groupsOutOn: "2027-02-07" }, () => world.db.read(RUN_PATH).groupsGoOutOn, "2027-02-07"],
  ["rollingEndsAt", { rollingEndsAt: "2027-02-04T17:00:00.000Z" }, () => new Date(entryNow().rollingEndsAt).toISOString(), "2027-02-04T17:00:00.000Z"],
  ["places", { places: 30 }, () => entryNow().places, 30],
  ["peoplePerGroup", { peoplePerGroup: 9 }, () => settingsNow()?.peoplePerGroup, 9],
  ["sessionsMode", { sessionsMode: "in-person" }, () => settingsNow()?.sessionsMode, "in-person"],
  ["checked.dates", { checked: { dates: true } }, () => typeof settingsNow()?.checked?.dates?.byUid, "string"],
  ["checked.questions", { checked: { questions: true } }, () => typeof settingsNow()?.checked?.questions?.byUid, "string"],
  [
    "the weeks",
    {
      timeline: {
        phases: [
          { id: "taught", name: "Taught weeks", colour: "programme", sessions: "weekly" },
          { id: "project", name: "Project weeks", colour: "second", sessions: "none" },
        ],
        weeks: [
          { number: 1, title: "", phaseId: "taught", summary: "" },
          { number: 2, title: "", phaseId: "taught", summary: "" },
          { number: 3, title: "", phaseId: "project", summary: "" },
        ],
      },
      writeWeekPlan: true,
    },
    () => world.db.read(RUN_PATH).weekPlan.map((entry) => `${entry.weekNumber}${entry.sessions === "none" ? "-" : ""}`).join(" "),
    "1 2 3-",
  ],
];

/** An admin's field alone: the request, and what it stores when an admin sends it. */
const ADMIN_FIELDS = [
  ["leadUid", { leadUid: "yusuf" }, () => entryNow().leadUid, "yusuf"],
  ["joinMode", { joinMode: "invitation", applications: "closed" }, () => entryNow().joinMode, "invitation"],
  ["applications", { applications: "closed" }, () => entryNow().applications, "closed"],
  ["takeOff", { takeOff: true }, () => entryNow().closed, true],
];

// ---------------------------------------------------------------------------
// 1. Who may change each field
// ---------------------------------------------------------------------------

describe("who may change each field of an intake, asked on the server", () => {
  for (const [name, body, read, stored, term = {}] of LEAD_FIELDS) {
    test(`${name}: an admin and the intake's lead, and nobody else`, async () => {
      for (const reader of READERS) {
        fresh({ lapsed: reader.lapsed, term });
        const before = everything();
        const answer = await put(reader.uid, body, { viewAs: reader.viewAs ?? false });
        assert.equal(answer.status, reader.leadField, `${reader.who}: ${JSON.stringify(answer.body)}`);
        if (reader.leadField === 200) assert.deepEqual(read(), stored, reader.who);
        else assert.equal(everything(), before, `${reader.who} wrote something`);
        assert.deepEqual(world.mail, [], "nobody is emailed");
      }
    });
  }

  for (const [name, body, read, stored] of ADMIN_FIELDS) {
    test(`${name}: an admin's alone, the intake's lead refused with nothing written`, async () => {
      for (const reader of READERS) {
        fresh({ lapsed: reader.lapsed });
        const before = everything();
        const answer = await put(reader.uid, body, { viewAs: reader.viewAs ?? false });
        assert.equal(answer.status, reader.adminField, `${reader.who}: ${JSON.stringify(answer.body)}`);
        if (reader.adminField === 200) assert.deepEqual(read(), stored, reader.who);
        else assert.equal(everything(), before, `${reader.who} wrote something`);
        if (reader.uid === "tess" && !reader.lapsed) assert.equal(answer.body.error, write.ONLY_ADMINS_FIELDS);
      }
    });
  }

  test("a lead's change that carries one field of an admin's is refused whole", async () => {
    fresh();
    const before = everything();
    const answer = await put("tess", { places: 12, applications: "closed" });
    assert.deepEqual([answer.status, answer.body], [403, { error: write.ONLY_ADMINS_FIELDS }]);
    assert.equal(everything(), before);
  });

  test("the lead's standing is asked of the stored term and account at the moment of the change", async () => {
    fresh();
    assert.equal((await put("tess", { places: 12 })).status, 200);
    // Somebody else is made the lead: Tess is nobody on the intake now.
    world.db.poke(TERM_PATH, { [`programmes.${INTAKE}.leadUid`]: "nadia" });
    const replaced = await put("tess", { places: 13 });
    assert.equal(replaced.status, 403);
    assert.equal(entryNow().places, 12);
    // And the writer asks it again, whatever a route asked first.
    const direct = await write.updateIntake(world.db, CAST.tess, TERM, INTAKE, { places: 14 });
    assert.deepEqual([direct.ok, direct.status, direct.error], [false, 403, write.ONLY_DECIDERS_CONFIGURE]);
  });

  test("the lead of the term's other intake changes theirs, and only theirs", async () => {
    fresh();
    const theirs = await call("nadia", intakeRoute.PUT, { roundId: TERM, programmeId: INTAKE_TWO }, { body: { places: 6 }, course: true });
    assert.equal(theirs.status, 200, JSON.stringify(theirs.body));
    assert.equal(world.db.read(TERM_PATH).programmes[INTAKE_TWO].places, 6);
    assert.equal(entryNow().places, 24);
  });
});

describe("a lead does not open or close applications through a date", () => {
  // Sun 10 Jan 2027, noon, is the suite's clock. Each case as the intake's lead, a lead whose standing has
  // lapsed and an admin: the lead is refused as for an admin's own field, with nothing written.
  const CASES = [
    {
      what: "a change to the day rolling applications end once it has passed (opening them again)",
      intake: { applyBy: new Date("2027-01-05T17:00:00Z"), rollingEndsAt: new Date("2027-01-08T17:00:00Z") },
      body: { rollingEndsAt: null },
      admin: () => entryNow().rollingEndsAt,
      stored: null,
    },
    {
      what: "a passed end moved later",
      intake: { applyBy: new Date("2027-01-05T17:00:00Z"), rollingEndsAt: new Date("2027-01-08T17:00:00Z") },
      body: { rollingEndsAt: "2027-01-20T17:00:00.000Z" },
      admin: () => new Date(entryNow().rollingEndsAt).toISOString(),
      stored: "2027-01-20T17:00:00.000Z",
    },
    {
      what: "a new end at or before now (closing them now)",
      intake: { applyBy: new Date("2027-01-05T17:00:00Z") },
      body: { rollingEndsAt: "2027-01-09T17:00:00.000Z" },
      admin: () => new Date(entryNow().rollingEndsAt).toISOString(),
      stored: "2027-01-09T17:00:00.000Z",
    },
    {
      what: "a change to the opening day of an intake switched open once it has opened (closing them until then)",
      intake: {},
      body: { opensAt: "2027-01-20T09:00:00.000Z" },
      admin: () => new Date(entryNow().opensAt).toISOString(),
      stored: "2027-01-20T09:00:00.000Z",
    },
    {
      what: "a new opening day at or before now on an intake switched open to open later (opening them now)",
      intake: { opensAt: new Date("2027-01-15T09:00:00Z") },
      body: { opensAt: "2027-01-09T09:00:00.000Z" },
      admin: () => new Date(entryNow().opensAt).toISOString(),
      stored: "2027-01-09T09:00:00.000Z",
    },
    {
      what: "the opening day of an intake switched open to open later, cleared (opening them now)",
      intake: { opensAt: new Date("2027-01-15T09:00:00Z") },
      body: { opensAt: null },
      admin: () => entryNow().opensAt,
      stored: null,
    },
  ];
  for (const each of CASES) {
    test(`${each.what}: an admin's alone`, async () => {
      for (const [uid, lapsed, status, error] of [
        ["tess", false, 403, write.ONLY_ADMINS_FIELDS],
        ["tess", true, 403, write.ONLY_DECIDERS_CONFIGURE],
        ["zach", false, 200, null],
      ]) {
        fresh({ lapsed, term: withIntake(each.intake) });
        const before = everything();
        const answer = await put(uid, each.body);
        const who = lapsed ? "a lapsed lead" : uid;
        assert.equal(answer.status, status, `${who}: ${JSON.stringify(answer.body)}`);
        if (error) {
          assert.equal(answer.body.error, error, who);
          assert.equal(everything(), before, `${who} wrote something`);
        } else assert.deepEqual(each.admin(), each.stored);
        // The writer asks it again, whatever a route asked first.
        if (uid === "tess" && !lapsed) {
          const direct = await write.updateIntake(world.db, CAST.tess, TERM, INTAKE, each.body.opensAt !== undefined
            ? { opensAt: each.body.opensAt === null ? null : new Date(each.body.opensAt) }
            : { rollingEndsAt: each.body.rollingEndsAt === null ? null : new Date(each.body.rollingEndsAt) });
          assert.deepEqual([direct.ok, direct.status, direct.error], [false, 403, write.ONLY_ADMINS_FIELDS]);
        }
      }
    });
  }

  test("the lead still moves dates that open or close nothing now, and a date sent as stored is no change", async () => {
    // A draft: its opening day opens nothing until an admin switches it on.
    fresh({ term: withIntake({ applications: "draft" }) });
    assert.equal((await put("tess", { opensAt: "2027-01-05T09:00:00.000Z" })).status, 200);
    // An end still ahead, moved to another day ahead, and cleared.
    fresh({ term: withIntake({ rollingEndsAt: new Date("2027-02-05T17:00:00Z") }) });
    assert.equal((await put("tess", { rollingEndsAt: "2027-02-06T17:00:00.000Z" })).status, 200);
    assert.equal((await put("tess", { rollingEndsAt: null })).status, 200);
    // The opening day of an intake that has opened, sent as it is stored, beside a change of the lead's.
    fresh();
    const same = await put("tess", { opensAt: "2027-01-04T09:00:00.000Z", places: 25 });
    assert.equal(same.status, 200, JSON.stringify(same.body));
    assert.equal(entryNow().places, 25);
  });

  test("the Dates fields show the lead each such date read only, worked out the same way", async () => {
    const datesForm = await lib("applications", "intakes", "setUp", "datesForm.ts");
    const now = new Date("2027-01-10T12:00:00Z");
    const at = (applications, opensAt, rollingEndsAt) => datesForm.datesOnlyAnAdminChanges({ applications, opensAt, rollingEndsAt }, now);
    assert.deepEqual(at("open", "2027-01-04T09:00:00.000Z", null), { opens: true, closes: false });
    assert.deepEqual(at("open", null, null), { opens: true, closes: false }, "switched open with no day: opened at the switch");
    assert.deepEqual(at("open", "2027-01-15T09:00:00.000Z", "2027-01-08T17:00:00.000Z"), { opens: false, closes: true });
    assert.deepEqual(at("draft", "2027-01-04T09:00:00.000Z", null), { opens: false, closes: false });
    assert.deepEqual(at("closed", "2027-01-04T09:00:00.000Z", "2027-02-01T17:00:00.000Z"), { opens: false, closes: false });
  });
});

// ---------------------------------------------------------------------------
// 2. What is stored, and an intake made before it
// ---------------------------------------------------------------------------

describe("what is stored, and an intake made before any of it", () => {
  test("an intake and its settings with none of the new fields read as they did", () => {
    const entry = normalise.normaliseIntakeEntry(INTAKE, intakeEntry());
    assert.equal(entry.rollingEndsAt, null);
    assert.equal(entry.datesUnreadable, false);
    const settings = normalise.normaliseIntakeSettings("x", {
      termId: TERM,
      intakeId: INTAKE,
      timeline: { phases: [{ id: "reading", name: "Reading", colour: "programme" }], weeks: [{ number: 1, title: "", phaseId: "reading", summary: "" }] },
      reviewMode: "everyone",
    });
    assert.equal(settings.peoplePerGroup, null);
    assert.equal(settings.sessionsMode, "either");
    assert.equal(settings.startedFrom, null);
    assert.deepEqual(settings.checked, { dates: null, questions: null });
    assert.deepEqual(settings.timeline.phases, [{ id: "reading", name: "Reading", colour: "programme" }], "a phase with nothing stored has a session each week");
    assert.equal(normalise.normaliseIntakeSettings("x", undefined).sessionsMode, "either");
  });

  test("an intake made before any of it is open, taking applications, as it was", () => {
    const read = view.readTerm(TERM, termSeed()[TERM_PATH]);
    const intake = view.intakeViewOf(read, INTAKE, null, new Date("2027-01-10T12:00:00Z"));
    assert.equal(intake.status, "open");
    assert.equal(intake.rollingEndsAt, null);
    assert.deepEqual(window.intakeTaking(intake, new Date("2027-01-10T12:00:00Z")), { ok: true, late: false });
    // After its apply-by date it still takes applications, marked late: no day ends it.
    const late = view.intakeViewOf(read, INTAKE, null, new Date("2027-03-10T12:00:00Z"));
    assert.equal(late.status, "past-deadline");
  });

  test("values out of range read as nothing said, and an unreadable rolling end closes the intake", () => {
    const settings = normalise.normaliseIntakeSettings("x", {
      peoplePerGroup: 1,
      sessionsMode: "sometimes",
      startedFrom: { termId: "not an id!", intakeId: INTAKE },
      checked: { dates: { byUid: "" }, questions: "yes", other: { byUid: "zach", at: new Date() } },
      timeline: { phases: [{ id: "p", name: "P", colour: "programme", sessions: "fortnightly" }], weeks: [] },
    });
    assert.equal(settings.peoplePerGroup, null);
    assert.equal(settings.sessionsMode, "either");
    assert.equal(settings.startedFrom, null);
    assert.deepEqual(settings.checked, { dates: null, questions: null });
    assert.equal(settings.timeline.phases[0].sessions, undefined);
    const entry = normalise.normaliseIntakeEntry(INTAKE, intakeEntry({ rollingEndsAt: "not a time" }));
    assert.equal(entry.datesUnreadable, true);
  });

  test("a mark whose author's account has gone still counts", () => {
    const settings = normalise.normaliseIntakeSettings("x", { checked: { questions: { byUid: null, at: new Date("2027-01-02T10:00:00Z") } } });
    assert.deepEqual(settings.checked.questions, { byUid: null, at: new Date("2027-01-02T10:00:00Z") });
  });

  test("the request is read before any document, field by field", () => {
    for (const [body, error] of [
      [{ peoplePerGroup: 1 }, parse.NOT_PEOPLE_PER_GROUP],
      [{ peoplePerGroup: 31 }, parse.NOT_PEOPLE_PER_GROUP],
      [{ peoplePerGroup: 4.5 }, parse.NOT_PEOPLE_PER_GROUP],
      [{ sessionsMode: "hybrid" }, parse.NOT_A_SESSIONS_MODE],
      [{ checked: { dates: "yes" } }, parse.NOT_A_CHECK],
      [{ checked: { places: true } }, parse.NOT_A_CHECK],
      [{ checked: {} }, parse.NOT_A_CHECK],
      [{ takeOff: false }, parse.NOT_TAKE_OFF],
      [{ groupsOutOn: "2027-02-30" }, parse.NOT_A_DAY],
      [{ rollingEndsAt: "soon" }, parse.NOT_AN_INSTANT],
      [{ writeWeekPlan: true }, parse.WEEK_PLAN_NEEDS_TIMELINE],
    ]) {
      const parsed = parse.parseIntakeChange(body);
      assert.deepEqual(parsed, { ok: false, error }, JSON.stringify(body));
    }
    assert.deepEqual(parse.parseIntakeChange({ peoplePerGroup: null, checked: { dates: false } }), {
      ok: true,
      value: { peoplePerGroup: null, checked: { dates: false } },
    });
  });

  test("a mark is taken back, and the other mark is left as it was", async () => {
    fresh();
    assert.equal((await put("tess", { checked: { dates: true, questions: true } })).status, 200);
    assert.equal((await put("zach", { checked: { dates: false } })).status, 200);
    assert.equal(settingsNow().checked.dates, null);
    assert.equal(settingsNow().checked.questions.byUid, "tess");
  });

  test("a phase sent without saying whether it has sessions keeps what is stored", async () => {
    fresh({
      over: {
        [SETTINGS]: {
          termId: TERM,
          intakeId: INTAKE,
          reviewMode: "everyone",
          timeline: { phases: [{ id: "project", name: "Project", colour: "second", sessions: "none" }], weeks: [] },
        },
      },
    });
    // The timeline card on the course's page sends its phases with no word about sessions.
    const saved = await put("zach", { timeline: { phases: [{ id: "project", name: "The project", colour: "second" }], weeks: [] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(settingsNow().timeline.phases, [{ id: "project", name: "The project", colour: "second", sessions: "none" }]);
  });
});

// ---------------------------------------------------------------------------
// 3. The day rolling applications end
// ---------------------------------------------------------------------------

describe("the day rolling applications end", () => {
  // The intake's apply-by instant is the world's own, the end of 31 January.
  const ENDS = new Date("2027-02-05T17:00:00Z");
  const withEnd = () => view.readTerm(TERM, termSeed({ term: { programmes: { [INTAKE]: intakeEntry({ rollingEndsAt: ENDS }) } } })[TERM_PATH]);

  test("before it the intake takes applications, after the apply-by date marked late; past it, it is closed", () => {
    const read = withEnd();
    const at = (iso) => view.intakeViewOf(read, INTAKE, null, new Date(iso));
    assert.equal(at("2027-01-10T12:00:00Z").status, "open");
    assert.equal(at("2027-02-03T12:00:00Z").status, "past-deadline");
    assert.deepEqual(window.intakeTaking(at("2027-02-03T12:00:00Z"), new Date("2027-02-03T12:00:00Z")), { ok: true, late: true });
    assert.equal(at("2027-02-05T17:00:00Z").status, "past-deadline", "the very moment it ends is still before it");
    const after = at("2027-02-05T17:00:01Z");
    assert.equal(after.status, "closed");
    assert.deepEqual(window.intakeTaking(after, new Date("2027-02-05T17:00:01Z")), { ok: false, why: "closed", sentence: applyModel.HAVE_CLOSED });
  });

  test("the public reader reads it closed past its day, with the words a closed intake already has", async () => {
    fresh({ term: { programmes: { [INTAKE]: intakeEntry({ rollingEndsAt: ENDS }), [INTAKE_TWO]: termSeed()[TERM_PATH].programmes[INTAKE_TWO] } } });
    const stageAt = async (iso) => {
      const read = await publicReader.readPublicIntakes(world.db, new Date(iso));
      const intake = read.terms.flatMap((term) => term.intakes).find((each) => each.intakeId === INTAKE);
      return intake?.stage ?? null;
    };
    assert.equal(await stageAt("2027-02-03T12:00:00Z"), "past-apply-by");
    assert.equal(await stageAt("2027-02-06T12:00:00Z"), "closed");
  });

  test("it has to come after the apply-by date, and an intake with no apply-by date has none", async () => {
    fresh();
    const before = everything();
    const early = await put("tess", { rollingEndsAt: "2027-01-31T23:59:00.000Z" });
    assert.deepEqual([early.status, early.body], [400, { error: write.ROLLING_BEFORE_DEADLINE }]);
    assert.equal(everything(), before);
    // Moving the apply-by date past a stored end is refused the same way.
    assert.equal((await put("tess", { rollingEndsAt: ENDS.toISOString() })).status, 200);
    const moved = await put("tess", { applyBy: "2027-02-05T20:00:00.000Z" });
    assert.deepEqual([moved.status, moved.body], [400, { error: write.ROLLING_BEFORE_DEADLINE }]);
    fresh({ term: { programmes: { [INTAKE]: intakeEntry({ applyBy: null, applications: "draft" }), [INTAKE_TWO]: termSeed()[TERM_PATH].programmes[INTAKE_TWO] } } });
    const none = await put("tess", { rollingEndsAt: ENDS.toISOString() });
    assert.deepEqual([none.status, none.body], [400, { error: write.ROLLING_NEEDS_APPLY_BY }]);
  });

  test("it is cleared with null, and the intake takes applications until its switch is turned off again", async () => {
    fresh({ term: { programmes: { [INTAKE]: intakeEntry({ rollingEndsAt: ENDS }), [INTAKE_TWO]: termSeed()[TERM_PATH].programmes[INTAKE_TWO] } } });
    assert.equal((await put("tess", { rollingEndsAt: null })).status, 200);
    assert.equal(entryNow().rollingEndsAt, null);
    const read = view.readTerm(TERM, world.db.read(TERM_PATH));
    assert.equal(view.intakeViewOf(read, INTAKE, null, new Date("2027-03-01T12:00:00Z")).status, "past-deadline");
  });
});

// ---------------------------------------------------------------------------
// 4. The weeks, and the run's week plan
// ---------------------------------------------------------------------------

const phases = [
  { id: "taught", name: "Taught weeks", colour: "programme", sessions: "weekly" },
  { id: "project", name: "Project weeks", colour: "second", sessions: "none" },
];
/** A timeline of `taught` weeks with a session and `project` weeks with none. */
const weeksOf = (taught, project = 0) => ({
  phases,
  weeks: Array.from({ length: taught + project }, (_, i) => ({ number: i + 1, title: "", phaseId: i < taught ? "taught" : "project", summary: "" })),
});
const planOf = () => world.db.read(RUN_PATH).weekPlan;
const shape = (plan) => plan.map((entry) => (entry.kind === "break" ? `[${entry.label}]` : `${entry.weekNumber}${entry.sessions === "none" ? "-" : ""}`)).join(" ");

describe("the weeks write the run's week plan, judged as the Weeks tab judges it", () => {
  test("weeks are added at the end and marked, a break stays where it is, and the plan's addresses are its numbers'", async () => {
    fresh({ over: { [RUN_PATH]: { ...termSeed()[RUN_PATH], weekPlan: [{ kind: "week", weekNumber: 1, weekId: "w01" }, { kind: "break", label: "Reading week" }, { kind: "week", weekNumber: 2, weekId: "w02" }] } } });
    const saved = await put("tess", { timeline: weeksOf(4, 2), writeWeekPlan: true });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(shape(planOf()), "1 [Reading week] 2 3 4 5- 6-");
    assert.deepEqual(planOf().filter((e) => e.kind === "week").map((e) => e.weekId), ["w01", "w02", "w03", "w04", "w05", "w06"]);
    // The timeline is stored with it, project weeks' phase saying so.
    assert.deepEqual(settingsNow().timeline.phases.map((p) => p.sessions ?? "weekly"), ["weekly", "none"]);
  });

  test("fewer weeks take the last ones off, and a week that is now taught loses its mark", async () => {
    fresh();
    assert.equal((await put("zach", { timeline: weeksOf(3, 2), writeWeekPlan: true })).status, 200);
    assert.equal(shape(planOf()), "1 2 3 4- 5-");
    assert.equal((await put("zach", { timeline: weeksOf(4, 0), writeWeekPlan: true })).status, 200);
    assert.equal(shape(planOf()), "1 2 3 4");
  });

  test("the same weeks again write nothing", async () => {
    fresh();
    assert.equal((await put("zach", { timeline: weeksOf(2, 0), writeWeekPlan: true })).status, 200);
    const plan = JSON.stringify(planOf());
    assert.equal((await put("zach", { timeline: weeksOf(2, 0), writeWeekPlan: true })).status, 200);
    assert.equal(JSON.stringify(planOf()), plan);
  });

  test("weeks that skip a number are refused, and nothing is written", async () => {
    fresh();
    const before = everything();
    const gap = { phases, weeks: [1, 2, 4].map((number) => ({ number, title: "", phaseId: "taught", summary: "" })) };
    const refused = await put("tess", { timeline: gap, writeWeekPlan: true });
    assert.deepEqual([refused.status, refused.body], [400, { error: write.WEEKS_NOT_IN_ORDER }]);
    assert.equal(everything(), before);
  });

  test("once groups have gone out the plan is read only, as on the Weeks tab", async () => {
    fresh({ over: { [RUN_PATH]: { ...termSeed()[RUN_PATH], allocationPublishedAt: new Date("2027-02-01T10:00:00Z") } } });
    const before = everything();
    const refused = await put("tess", { timeline: weeksOf(3, 1), writeWeekPlan: true });
    assert.deepEqual([refused.status, refused.body], [409, { error: planWords.WEEK_PLAN_READ_ONLY }]);
    assert.equal(everything(), before, "neither the plan nor the timeline is written");
  });

  test("a week with blocks in it is never taken off", async () => {
    fresh({ over: { [`${RUN_PATH}/weeks/w02`]: { title: "Week two", weekNumber: 2, blocks: [{ id: "b1", kind: "text", text: "Read this." }] } } });
    const before = everything();
    const refused = await put("tess", { timeline: weeksOf(1, 0), writeWeekPlan: true });
    assert.deepEqual([refused.status, refused.body], [409, { error: planWords.removeHasBlocks(2) }]);
    assert.equal(everything(), before);
  });

  test("an empty week taken off goes as the Weeks tab takes it", async () => {
    fresh({ over: { [`${RUN_PATH}/weeks/w02`]: { title: "Week two", weekNumber: 2 } } });
    assert.equal((await put("tess", { timeline: weeksOf(1, 0), writeWeekPlan: true })).status, 200);
    assert.equal(shape(planOf()), "1");
    assert.equal(world.db.read(`${RUN_PATH}/weeks/w02`), undefined);
  });

  test("with a register kept against the run's weeks, weeks are still added at the end, but none is taken off or re-marked", async () => {
    const register = { [`courseAttendance/${RUN_ID}__agi-spring-group__grp00009__w01`]: { runId: RUN_ID, groupId: "agi-spring-group__grp00009", weekNumber: 1, marks: {} } };
    fresh({ over: register });
    assert.equal((await put("tess", { timeline: weeksOf(3, 0), writeWeekPlan: true })).status, 200, "added at the end");
    assert.equal(shape(planOf()), "1 2 3");
    const fewer = await put("tess", { timeline: weeksOf(2, 0), writeWeekPlan: true });
    assert.deepEqual([fewer.status, fewer.body], [409, { error: planWords.DONE_RECORDS }]);
    const remarked = await put("tess", { timeline: weeksOf(2, 1), writeWeekPlan: true });
    assert.deepEqual([remarked.status, remarked.body], [409, { error: planWords.DONE_RECORDS }]);
    // A week added at the end as a project week is marked as it is added.
    assert.equal((await put("tess", { timeline: weeksOf(3, 1), writeWeekPlan: true })).status, 200);
    assert.equal(shape(planOf()), "1 2 3 4-");
  });

  test("the Weeks tab's own steps keep a week's mark with the week", () => {
    const plan = [
      { kind: "week", weekNumber: 1, weekId: "w01" },
      { kind: "week", weekNumber: 2, weekId: "w02", sessions: "none" },
    ];
    const breakAdded = planModel.applyStep(plan, { kind: "add-break", afterWeek: 1, label: "Reading week" });
    assert.equal(shape(breakAdded.change.plan), "1 [Reading week] 2-");
    const moved = planModel.applyStep(plan, { kind: "move", index: 1, direction: "up" });
    assert.equal(shape(moved.change.plan), "1- 2");
    const added = planModel.applyStep(plan, { kind: "add-week" });
    assert.equal(shape(added.change.plan), "1 2- 3");
    assert.equal(shape(planModel.matchedPlan(plan)), "1 2-");
    // A plan with no mark anywhere is stored exactly as before.
    assert.deepEqual(planModel.applyStep([{ kind: "week", weekNumber: 1, weekId: "w01" }], { kind: "add-week" }).change.plan, [
      { kind: "week", weekNumber: 1, weekId: "w01" },
      { kind: "week", weekNumber: 2, weekId: "w02" },
    ]);
  });

  test("the weeks a timeline asks for, worked out", () => {
    assert.deepEqual(fromTimeline.wantedWeeksOf(weeksOf(2, 1)), { count: 3, noSessions: new Set([3]) });
    // A week before week 1 is the public page's alone.
    const withNought = { phases, weeks: [{ number: 0, title: "", phaseId: "project", summary: "" }, ...weeksOf(1).weeks] };
    assert.deepEqual(fromTimeline.wantedWeeksOf(withNought), { count: 1, noSessions: new Set() });
    assert.equal(fromTimeline.wantedWeeksOf({ phases, weeks: [{ number: 2, title: "", phaseId: null, summary: "" }] }), null);
  });
});

// ---------------------------------------------------------------------------
// 5. The day groups go out
// ---------------------------------------------------------------------------

describe("the day groups go out is the run's own", () => {
  test("it is written to the run, where the head and every sentence that names it read it, and cleared with null", async () => {
    fresh();
    assert.equal((await put("tess", { groupsOutOn: "2027-02-07" })).status, 200);
    assert.equal(world.db.read(RUN_PATH).groupsGoOutOn, "2027-02-07");
    assert.equal(entryNow().groupsOutOn, undefined, "nothing of it is stored on the term");
    assert.equal((await put("tess", { groupsOutOn: null })).status, 200);
    assert.equal(world.db.read(RUN_PATH).groupsGoOutOn, null);
  });

  test("it falls between the decisions day and week 1", async () => {
    fresh();
    const before = everything();
    const early = await put("tess", { groupsOutOn: "2027-02-05" });
    assert.deepEqual([early.status, early.body], [400, { error: write.GROUPS_BEFORE_DECISIONS }]);
    const late = await put("tess", { groupsOutOn: "2027-02-09" });
    assert.deepEqual([late.status, late.body], [400, { error: write.GROUPS_AFTER_WEEK1 }]);
    assert.equal(everything(), before);
    assert.equal((await put("tess", { groupsOutOn: "2027-02-08" })).status, 200, "on the day week 1 starts");
  });
});

// ---------------------------------------------------------------------------
// 6. Taking a course off its term
// ---------------------------------------------------------------------------

describe("taking a course off its term", () => {
  const held = (uid, over = {}) => ({
    [`intakeApplications/${TERM}__${INTAKE}__${uid}`]: {
      termId: TERM,
      intakeId: INTAKE,
      courseId: COURSE.agi,
      uid,
      via: "form",
      stage: "sent",
      sentAt: new Date("2027-01-12T10:00:00Z"),
      result: { outcome: "accept", sentAt: new Date("2027-01-20T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null },
      ...over,
    },
  });

  test("is refused while anybody holds a place, and nothing is written", async () => {
    fresh({ over: { ...held("bea"), ...held("ines") } });
    const before = everything();
    const refused = await put("zach", { takeOff: true });
    assert.deepEqual([refused.status, refused.body], [409, { error: write.placesHeldWords(2) }]);
    assert.equal(refused.body.error, "It can’t be done while 2 people hold a place.");
    assert.equal(everything(), before);
  });

  test("is refused while anybody has a seat on its run", async () => {
    fresh({ over: { [`courseEnrolments/${RUN_ID}__omar`]: { runId: RUN_ID, uid: "omar", courseId: COURSE.agi, status: "active" } } });
    const refused = await put("zach", { takeOff: true });
    assert.deepEqual([refused.status, refused.body], [409, { error: write.placesHeldWords(1) }]);
  });

  test("a place given back holds nothing, and the course comes off: nothing is deleted, and the intake reads closed", async () => {
    fresh({ over: held("bea", { reply: { answer: "cannot", at: new Date("2027-01-22T10:00:00Z"), reason: "" } }) });
    const paths = world.db.paths().length;
    const taken = await put("zach", { takeOff: true });
    assert.equal(taken.status, 200, JSON.stringify(taken.body));
    assert.equal(entryNow().closed, true);
    assert.equal(world.db.paths().length, paths, "nothing is deleted");
    assert.ok(world.db.read(TERM_PATH).programmeIds.includes(INTAKE), "the intake stays on the term");
    const read = view.readTerm(TERM, world.db.read(TERM_PATH));
    assert.equal(view.intakeViewOf(read, INTAKE, null, new Date("2027-01-10T12:00:00Z")).status, "closed");
    // A visitor is shown nothing of it.
    const shown = await publicReader.readPublicIntakes(world.db, new Date("2027-01-10T12:00:00Z"));
    assert.equal(shown.terms.flatMap((term) => term.intakes).some((each) => each.intakeId === INTAKE), false);
    // And nothing more is changed on it, by anybody.
    const after = await put("zach", { places: 3 });
    assert.deepEqual([after.status, after.body], [409, { error: write.TAKEN_OFF }]);
  });
});
