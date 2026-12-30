/**
 * AN INTAKE WITH A DAY NOT SET SAYS NOTHING IT DOES NOT KNOW (run via `npm test`).
 *
 * An intake has four days of its own: the apply-by day, the day decisions are
 * made by, the day groups go out and week 1's first day. It is made, and can
 * be saved and opened, with any of them not set. A new intake's run is made
 * with the term's first day as its own first day, and only a week 1 saved on
 * the intake moves it, so the run's calendar is no day anybody set until then.
 * This suite holds:
 *
 * 1. WHERE IT STANDS, from facts with days missing: no week 1, no week under
 *    way and no last session read from the run while the intake's week 1 is
 *    not set; with no decisions day, an intake past its apply-by day is
 *    placing people once a place is sent or a group exists, and rolling until
 *    then; the milestone line says "Not set" where it would say a missing
 *    day; and with all four days set every answer is the one it always was.
 * 2. THE PAGES, drawn as the intake's lead and an admin, for an intake with
 *    none of the four days and with each combination of one, two and three
 *    of them, each saved as a draft by its lead: the home and its milestone
 *    line, the head, Settings, the guided page, the people list, the offers
 *    view and the placing board. None names the term's first day (the run's
 *    stored first day), today, or a day that is not set, and none says
 *    "undefined", "Invalid Date", "NaN" or "null", or ends a sentence at a
 *    missing day.
 * 3. OPEN WITH THE APPLY-BY DAY ONLY: what a visitor and an applicant are
 *    told, from the public reader and the words the pages draw.
 * 4. WEEK 1 EMPTIED: the Dates form refuses the whole save in the writer's
 *    words, and the writer refuses it from the lead; a changed week 1 saves.
 * 5. THE ORDER OF THE DAYS, whenever any of them changes, from the intake's
 *    own change and from the Groups tab, as the lead; a day not set is never
 *    compared.
 * 6. WHAT WAITS FOR A DAY SAYS SO: sending a place and asking when people
 *    are free name the day to set and where. (Both refusals are met through
 *    their routes as an intake's lead in `tests/intake-offer-without-a-group.test.mjs`
 *    and `tests/intake-when-free.test.mjs`.)
 * 7. AUTUMN'S COMBINED FORM, whose run no intake of a per-course term names:
 *    its week 1 is its run's own first day, its head reads as before, and its
 *    groups-out day is written with nothing compared.
 *
 * Real: the pages, their loaders, the routes, the writers and the words.
 * Faked: the session, the store, Next's navigation and the mail door. The
 * clock is pinned.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { INTAKE_TWO, TERM, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { AGI, ROUND, RUN, makePeopleWorld } from "./lib/peopleWorld.mjs";

/** Tue 16 Feb 2027, noon in London: three weeks after the term's first day (Mon 25 Jan). */
const NOW = new Date("2027-02-16T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makePeopleWorld("__intakeDaysNotSet", [
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return 'home'; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
]);
const { world, call, formRoute, lib } = w;
const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const PAGES = {
  home: (await w.loadTs(join(HUB, "(tabs)", "home", "page.tsx"))).default,
  settings: (await w.loadTs(join(HUB, "(tabs)", "settings", "page.tsx"))).default,
  "set-up": (await w.loadTs(join(HUB, "set-up", "page.tsx"))).default,
  people: (await w.loadTs(join(HUB, "(tabs)", "people", "page.tsx"))).default,
  offers: (await w.loadTs(join(HUB, "(tabs)", "offers", "page.tsx"))).default,
  groups: (await w.loadTs(join(HUB, "(tabs)", "groups", "page.tsx"))).default,
};
const layoutModule = await w.loadTs(join(HUB, "(tabs)", "layout.tsx"));
const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");
const goOutRoute = await formRoute("programmes", "[programmeId]", "groups-go-out");
const stands = await lib("applications", "intakes", "stands.ts");
const dayOrder = await lib("applications", "intakes", "dayOrder.ts");
const write = await lib("applications", "intakes", "write.ts");
const datesForm = await lib("applications", "intakes", "setUp", "datesForm.ts");
const offerDays = await lib("applications", "intakes", "apply", "offerDays.ts");
const whenFreeWords = await lib("applications", "intakes", "whenFree", "words.ts");
const askLib = await lib("applications", "intakes", "whenFree", "ask.ts");
const publicReader = await lib("applications", "intakes", "public.ts");
const viewLib = await lib("applications", "intakes", "view.ts");
const applyState = await w.loadTs(join("features", "courses", "perCourse", "applyState.ts"));
const intakeWords = await w.loadTs(join("features", "courses", "perCourse", "intakeWords.ts"));
const timelineWords = await w.loadTs(join("features", "courses", "perCourse", "timelineWords.ts"));
const applyWords = await w.loadTs(join("features", "applications", "applyIntake", "words.ts"));
const outcomeWords = await w.loadTs(join("features", "applications", "applyIntake", "outcomeWords.ts"));
const outcome = await lib("applications", "intakes", "apply", "outcome.ts");
const confirmation = await lib("applications", "intakes", "confirmationTest.ts");
const placeDays = await lib("applications", "intakes", "decide", "placeDays.ts");
const steps = await lib("applications", "intakes", "setUp", "steps.ts");

/** The term's first day, which a new intake's run is made with: the day nobody set as week 1. */
const TERM_FIRST_DAY = "2027-01-25";
const TERM_FIRST_DAY_WORDS = "25 Jan";
const TODAY_WORDS = "16 Feb";

/** The four days the suite sets, in order and all still to come: Mon 1 Mar 5pm, Fri 5 Mar, Wed 10 Mar, Mon 15 Mar. */
const DAYS = {
  applyBy: { body: { applyBy: "2027-03-01T17:00:00.000Z" }, words: "Mon 1 Mar" },
  resultsBy: { body: { resultsBy: "2027-03-05" }, words: "Fri 5 Mar" },
  groupsOutOn: { body: { groupsOutOn: "2027-03-10" }, words: "Wed 10 Mar" },
  week1: { body: { week1: "2027-03-15" }, words: "Mon 15 Mar" },
};
const KEYS = Object.keys(DAYS);

const SIX_WEEKS = Array.from({ length: 6 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` }));

/**
 * Spring's second intake as adding its course to the term made it: a draft
 * with none of the four days, led by Nadia, and a run whose first day is the
 * term's own with six weeks in its plan.
 */
function fresh(entry = {}) {
  const seed = applySeed();
  seed[`admissionRounds/${TERM}`].programmes[INTAKE_TWO] = {
    ...seed[`admissionRounds/${TERM}`].programmes[INTAKE_TWO],
    applications: "draft",
    opensAt: null,
    applyBy: null,
    resultsBy: null,
    week1: null,
    places: null,
    reviewerUids: [],
    ...entry,
  };
  seed[settingsPath(INTAKE_TWO)] = { termId: TERM, intakeId: INTAKE_TWO, reviewMode: "everyone", timeline: { phases: [], weeks: [] } };
  seed[`courseRuns/${RUN_TWO}`] = { ...seed[`courseRuns/${RUN_TWO}`], startDate: TERM_FIRST_DAY, weekPlan: SIX_WEEKS, groupsGoOutOn: null };
  w.reset(seed);
  world.db.poke("users/nadia", { admissionsReviewer: true });
  w.at(NOW);
  world.mail.length = 0;
}

const PARAMS = { roundId: TERM, programmeId: INTAKE_TWO };
const put = (who, body) => call(who, intakeRoute.PUT, PARAMS, { body, course: true });
const goOut = (who, on, params = PARAMS) => call(who, goOutRoute.PUT, params, { body: { on } });
const entryNow = () => world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE_TWO];
const runNow = () => world.db.read(`courseRuns/${RUN_TWO}`);
const drawHead = (who, params = PARAMS) => w.draw(({ params: p }) => layoutModule.default({ children: null, params: p }), who, params);
const homeOf = (drawn) => drawn.element?.props?.home ?? null;

/** Every combination of the four days, from none to all four, each in the order they are kept. */
function combinations() {
  const out = [];
  for (let mask = 0; mask < 16; mask += 1) out.push(KEYS.filter((_, at) => mask & (1 << at)));
  return out;
}

/** What no page may say: a day nobody set, today, a value that is not words, or a sentence cut at a missing day. */
function saysNothingItDoesNotKnow(text, set, where) {
  assert.ok(!text.includes(TERM_FIRST_DAY_WORDS), `${where}: names the term's first day, which nobody set as week 1`);
  assert.ok(!text.includes(TODAY_WORDS), `${where}: names today as one of its days`);
  for (const bad of ["undefined", "Invalid Date", "NaN"]) assert.ok(!text.includes(bad), `${where}: says ${bad}`);
  assert.doesNotMatch(text, /\bnull\b/, `${where}: says null`);
  assert.doesNotMatch(text, /\b(?:by|on|from|starts|after)\s*(?:[.,·]|$)/i, `${where}: a sentence ends at a missing day`);
  for (const key of KEYS) {
    if (set.includes(key)) continue;
    assert.ok(!text.includes(DAYS[key].words), `${where}: names ${key}, which is not set`);
  }
  // "Week 1 starts" only as a label: Settings' beside Not set, the Dates field's beside its hint, or beside the day set.
  for (const match of text.matchAll(/Week 1 starts\s*(\S+ \S+ \S+)?/g)) {
    const after = (match[1] ?? "").trim();
    const fine =
      after.startsWith("Not set") || after.startsWith("Can’t be changed") || (set.includes("week1") && after.startsWith(DAYS.week1.words));
    assert.ok(fine, `${where}: says "Week 1 starts ${after}"`);
  }
}

// ---------------------------------------------------------------------------
// 1. Where it stands, from facts with days missing
// ---------------------------------------------------------------------------

const at = (iso) => new Date(iso);

/** An intake's facts as `loadIntakeStanding` reads them, with all four days set, and `over` laid on top. */
function facts(over = {}, run = {}) {
  return {
    status: "draft",
    joinMode: "form",
    opensAt: at("2027-01-11T09:00:00Z"),
    applyBy: at("2027-01-31T23:59:00Z"),
    resultsBy: "2027-02-05",
    week1: "2027-02-15",
    setUpOn: at("2026-12-14T10:00:00Z"),
    offerSent: false,
    run: {
      startDate: "2027-02-15",
      weekPlan: SIX_WEEKS,
      groupsGoOutOn: "2027-02-10",
      groupsOutAt: null,
      groupCount: 0,
      end: { over: false, lastDateKey: "2027-03-26" },
      completed: false,
      cancelled: false,
      current: { phase: "before", weekNumber: null, breakLabel: null },
      ...run,
    },
    ...over,
  };
}

/** A run made with the term's first day and never moved, read three weeks in: its own calendar says week 4. */
const inventedRun = {
  startDate: TERM_FIRST_DAY,
  groupsGoOutOn: null,
  end: { over: false, lastDateKey: "2027-03-05" },
  current: { phase: "running", weekNumber: 4, breakLabel: null },
};
const byKey = (line, key) => line.find((milestone) => milestone.key === key);
const everything = (f, when) => ({
  stage: stands.stageOf(f, when),
  week: stands.weekOf(f, when),
  next: stands.nextWeekOf(f, when),
  first: stands.weekOneDay(f),
  head: stands.headLineOf(f, 24, when),
  sentence: stands.lineSentenceOf(f, when),
  line: stands.milestonesOf(f, when),
});

describe("1. where an intake stands, with days not set", () => {
  test("with no week 1 the run's calendar is no calendar: no week 1, no week under way, no next week, no last session", () => {
    const f = facts({ week1: null, resultsBy: null, status: "draft" }, inventedRun);
    const told = everything(f, NOW);
    assert.equal(told.stage, "setting-up", "a draft intake is setting up, whatever the run's calendar says");
    assert.equal(told.week, null);
    assert.equal(told.next, null);
    assert.equal(told.first, null);
    assert.equal(stands.nextWeekStartsWords(f, NOW), null);
    assert.equal(byKey(told.line, "weeks").when, stands.DAY_NOT_SET);
    assert.equal(byKey(told.line, "certificates").when, "After week 6", "the last session is not dated, so the plan's last week is said");
    assert.ok(!JSON.stringify(told).includes("25 Jan") && !JSON.stringify(told).includes("5 Mar"), JSON.stringify(told));
    // The same run with week 1 set reads its calendar as it always did.
    const set = facts({ week1: TERM_FIRST_DAY, resultsBy: null, status: "draft" }, inventedRun);
    assert.equal(stands.stageOf(set, NOW), "weeks");
    assert.deepEqual(stands.weekOf(set, NOW), { weekNumber: 4, breakLabel: null, of: 6 });
    assert.equal(stands.weekOneDay(set), TERM_FIRST_DAY);
  });

  test("placing people with no week 1: the head and the sentence leave week 1 out; groups gone out with none: no Week 1 starts", () => {
    const placing = facts({ week1: null, status: "closed", offerSent: true }, { ...inventedRun, groupsGoOutOn: "2027-02-20", groupCount: 2 });
    assert.equal(stands.stageOf(placing, NOW), "placing");
    assert.deepEqual(stands.headLineOf(placing, 24, NOW), ["Placing people in groups", "Groups go out on Sat 20 Feb"]);
    const out = facts({ week1: null, status: "closed", offerSent: true }, { ...inventedRun, groupCount: 2, groupsOutAt: at("2027-02-12T10:00:00Z") });
    assert.equal(stands.stageOf(out, NOW), "groups-out", "never the weeks, never finished, by a calendar nobody set");
    assert.deepEqual(stands.headLineOf(out, 24, NOW), ["Groups have gone out"]);
    assert.deepEqual(stands.lineSentenceOf(out, NOW), { lead: "Groups have gone out.", rest: "" });
    assert.equal(byKey(stands.milestonesOf(out, NOW), "weeks").when, "Now");
    // Not finished by the clock either: the run's last session counted from the term's first day has passed.
    const late = facts({ week1: null, status: "closed", offerSent: true }, { ...inventedRun, groupCount: 2, groupsOutAt: at("2027-02-12T10:00:00Z"), end: { over: true, lastDateKey: "2027-03-05" } });
    assert.equal(stands.stageOf(late, at("2027-04-01T12:00:00Z")), "groups-out");
  });

  test("past the apply-by day with no decisions day: rolling until a place is sent or a group is made, then placing", () => {
    const when = at("2027-02-02T12:00:00Z");
    const none = facts({ status: "past-deadline", resultsBy: null });
    assert.equal(stands.stageOf(none, when), "rolling");
    assert.equal(stands.stageOf(none, at("2027-05-01T12:00:00Z")), "rolling", "never moved on by a day nobody set");
    assert.equal(stands.stageOf({ ...none, offerSent: true }, when), "placing", "after the first place is sent");
    assert.equal(stands.stageOf(facts({ status: "past-deadline", resultsBy: null }, { groupCount: 1 }), when), "placing", "with a group and no place sent");
    // The line follows: the early decisions are done once placing, and their day says Not set.
    const placing = stands.milestonesOf({ ...none, offerSent: true }, when);
    assert.deepEqual([byKey(placing, "early-decisions").state, byKey(placing, "early-decisions").when], ["done", "Not set"]);
    assert.equal(byKey(placing, "groups").state, "now");
    const rolling = stands.milestonesOf(none, when);
    assert.deepEqual([byKey(rolling, "early-decisions").state, byKey(rolling, "early-decisions").when], ["to-come", "Not set"]);
    assert.equal(byKey(rolling, "rolling").state, "now");
    // The head and the sentence say no day for the decisions.
    assert.deepEqual(stands.headLineOf(none, 24, when, { held: 0 }), ["Rolling applications", "0 of 24 places offered"]);
    assert.deepEqual(stands.lineSentenceOf(none, when, { rounds: { early: 4, later: 0 } }), { lead: "The early round is 4 applications.", rest: "" });
    // With the day set, as always: rolling until it has passed, whatever has been sent.
    const set = facts({ status: "past-deadline", offerSent: true });
    assert.equal(stands.stageOf(set, when), "rolling");
    assert.equal(stands.stageOf(set, at("2027-02-06T12:00:00Z")), "placing");
    assert.equal(stands.stageOf(facts({ status: "past-deadline" }, { groupCount: 1 }), when), "rolling");
  });

  test("every milestone that would say a missing day says Not set; with the day, the day", () => {
    const when = at("2026-12-20T12:00:00Z");
    const line = stands.milestonesOf(facts({ applyBy: null, resultsBy: null, week1: null }, { groupsGoOutOn: null }), when);
    for (const key of ["early-deadline", "early-decisions", "groups", "weeks"]) assert.equal(byKey(line, key).when, "Not set", key);
    const full = stands.milestonesOf(facts(), when);
    assert.deepEqual(
      ["early-deadline", "early-decisions", "groups", "weeks"].map((key) => byKey(full, key).when),
      ["Sun 31 Jan", "Fri 5 Feb", "Wed 10 Feb", "From Mon 15 Feb"],
    );
  });

  test("with all four days set nothing is read differently: the facts are the facts, and the answers are the ones they always were", () => {
    const stages = [
      [facts(), at("2026-12-14T12:00:00Z")],
      [facts({ status: "open", offerSent: true }), at("2027-01-20T12:00:00Z")],
      [facts({ status: "past-deadline", offerSent: true }), at("2027-02-02T12:00:00Z")],
      [facts({ status: "past-deadline", offerSent: true }, { groupCount: 3 }), at("2027-02-08T12:00:00Z")],
      [facts({ status: "past-deadline", offerSent: true }, { groupCount: 3, groupsOutAt: at("2027-02-10T10:00:00Z") }), at("2027-02-12T12:00:00Z")],
      [facts({ status: "past-deadline", offerSent: true }, { groupCount: 3, groupsOutAt: at("2027-02-10T10:00:00Z"), current: { phase: "running", weekNumber: 3, breakLabel: null } }), at("2027-03-02T12:00:00Z")],
      [facts({ status: "closed", offerSent: true }, { groupCount: 3, groupsOutAt: at("2027-02-10T10:00:00Z"), end: { over: true, lastDateKey: "2027-03-26" }, current: { phase: "after", weekNumber: null, breakLabel: null } }), at("2027-03-29T12:00:00Z")],
    ];
    for (const [f, when] of stages) {
      assert.equal(stands.dated(f), f, "the facts handed on are the very facts read");
      assert.ok(!stands.milestonesOf(f, when).some((milestone) => milestone.when === "Not set"), when.toISOString());
    }
    // The answers at each stage, as the intake's home suite has always pinned them.
    assert.deepEqual(stages.map(([f, when]) => stands.stageOf(f, when)), ["setting-up", "applying", "rolling", "placing", "groups-out", "weeks", "finished"]);
    assert.deepEqual(stands.headLineOf(stages[3][0], 24, stages[3][1]), ["Placing people in groups", "Groups go out on Wed 10 Feb", "Week 1 starts Mon 15 Feb"]);
    assert.deepEqual(stands.lineSentenceOf(stages[4][0], stages[4][1]), { lead: "Groups have gone out.", rest: "Week 1 starts on Mon 15 Feb." });
    assert.deepEqual(stands.headLineOf(stages[5][0], 24, stages[5][1], { takingPart: { people: 21, groups: 3 } }), ["Week 3 of 6", "21 people in 3 groups"]);
    assert.equal(byKey(stands.milestonesOf(stages[6][0], stages[6][1]), "weeks").when, "Mon 15 Feb to Fri 26 Mar");
    assert.equal(stands.weekOneDay(stages[0][0]), "2027-02-15");
  });
});

// ---------------------------------------------------------------------------
// 2. The pages, with none, one, two, three and four of the days
// ---------------------------------------------------------------------------

describe("2. an intake's pages with days not set, saved as a draft by its lead", () => {
  test("none of the four: a draft, and every page drawn says nothing it does not know", async () => {
    fresh();
    for (const who of ["zach", "nadia"]) {
      for (const [name, Page] of Object.entries(PAGES)) {
        const drawn = await w.draw(Page, who, PARAMS);
        assert.equal(drawn.to ?? null, null, `${name} as ${who} sent them away`);
        saysNothingItDoesNotKnow(drawn.text, [], `${name} as ${who}`);
      }
      const head = await drawHead(who);
      saysNothingItDoesNotKnow(head.text, [], `the head as ${who}`);
      assert.match(head.text, /Setting up · Not open yet/, "never Week 4 of 6, by a calendar nobody set");
    }
    const home = homeOf(await w.draw(PAGES.home, "nadia", PARAMS));
    assert.equal(home.stage, "setting-up");
    assert.deepEqual(
      ["early-deadline", "early-decisions", "groups", "weeks"].map((key) => byKey(home.milestones, key).when),
      ["Not set", "Not set", "Not set", "Not set"],
    );
    assert.deepEqual(
      home.setUp.applicants.filter((row) => ["Apply by", "Decisions by", "Week 1"].includes(row.label)).map((row) => row.value),
      ["Not set", "Not set", "Not set"],
    );
  });

  for (const set of combinations().filter((keys) => keys.length > 0)) {
    test(`set by its lead: ${set.join(", ")}; still a draft, and every page says only those`, async () => {
      fresh();
      const body = Object.assign({}, ...set.map((key) => DAYS[key].body));
      const saved = await put("nadia", body);
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      const entry = entryNow();
      assert.equal(entry.applications, "draft");
      for (const key of ["applyBy", "resultsBy", "week1"]) {
        assert.equal(entry[key] === null || entry[key] === undefined, !set.includes(key), key);
      }
      assert.equal(runNow().groupsGoOutOn ?? null, set.includes("groupsOutOn") ? "2027-03-10" : null);
      assert.equal(runNow().startDate, set.includes("week1") ? "2027-03-15" : TERM_FIRST_DAY, "only a saved week 1 moves the run's first day");
      for (const who of ["zach", "nadia"]) {
        for (const [name, Page] of Object.entries(PAGES)) {
          const drawn = await w.draw(Page, who, PARAMS);
          saysNothingItDoesNotKnow(drawn.text, set, `${name} as ${who}`);
        }
        saysNothingItDoesNotKnow((await drawHead(who)).text, set, `the head as ${who}`);
      }
      // Settings says each day set, and Not set for each other.
      const settings = (await w.draw(PAGES.settings, "nadia", PARAMS)).text;
      for (const key of set) assert.ok(settings.includes(DAYS[key].words), `Settings does not say ${key}`);
      // The home's line: the day where it is set, Not set where it is not.
      const home = homeOf(await w.draw(PAGES.home, "nadia", PARAMS));
      const whenOf = (key) => byKey(home.milestones, key).when;
      assert.equal(whenOf("early-deadline"), set.includes("applyBy") ? DAYS.applyBy.words : "Not set");
      assert.equal(whenOf("early-decisions"), set.includes("resultsBy") ? DAYS.resultsBy.words : "Not set");
      assert.equal(whenOf("groups"), set.includes("groupsOutOn") ? DAYS.groupsOutOn.words : "Not set");
      assert.equal(whenOf("weeks"), set.includes("week1") ? `From ${DAYS.week1.words}` : "Not set");
      assert.equal(home.stage, "setting-up");
    });
  }
});

// ---------------------------------------------------------------------------
// 3. Open with the apply-by day only
// ---------------------------------------------------------------------------

describe("3. open with the apply-by day only: what a visitor and an applicant are told", () => {
  test("the public reader hands on no day it does not hold, and the course page, its card and the form say only the apply-by day", async () => {
    fresh({ applications: "open", opensAt: new Date("2027-02-01T09:00:00Z"), applyBy: new Date("2027-03-01T17:00:00Z") });
    world.db.poke(settingsPath(INTAKE_TWO), { timeline: { phases: [{ id: "p", name: "Weeks", colour: "programme" }], weeks: [1, 2, 3].map((number) => ({ number, title: `Week ${number}`, phaseId: "p", summary: "" })) } });
    const read = await publicReader.readPublicIntakes(world.db, NOW);
    const intake = read.terms.flatMap((term) => term.intakes).find((each) => each.intakeId === INTAKE_TWO);
    assert.ok(intake, "the open intake is shown");
    assert.deepEqual([intake.resultsBy, intake.week1], [null, null]);
    // The term's own first day is handed on as the term's (and drawn by nothing); nothing else carries it.
    const { termStartsOn, ...rest } = intake;
    assert.equal(termStartsOn, TERM_FIRST_DAY);
    assert.ok(!JSON.stringify(rest).includes(TERM_FIRST_DAY), "the run's first day is never handed to a visitor's page as week 1");
    // The course page's apply block, its card and the weeks.
    const view = applyState.applyView({ stage: intake.stage, termId: TERM, intakeId: INTAKE_TWO, courseId: intake.courseId, opensAt: intake.opensAt, applyBy: intake.applyBy, resultsBy: intake.resultsBy, mine: null });
    assert.equal(view.line, "Apply by Mon 1 Mar");
    assert.equal(view.hearBack, null, "no day to hear back by is said");
    assert.equal(intakeWords.stateLineOf(intake).label, "Open · apply by Mon 1 Mar");
    assert.equal(timelineWords.currentWeekOf(intake.week1, 3, "2027-02-16"), null, "no week is marked as this week");
    // The application form's line and its late note.
    assert.equal(applyWords.applyByLine("Mon 1 Mar, 5pm"), "APPLY BY MON 1 MAR, 5PM");
    assert.equal(applyWords.lateNote(null), "We read late applications when we can.");
    // A place offered with no week 1 says no week: the offer's own lead sentence.
    assert.equal(outcomeWords.offerLead(null), outcome.OFFER_WELCOME);
  });
});

// ---------------------------------------------------------------------------
// 4. Week 1 emptied
// ---------------------------------------------------------------------------

describe("4. a week 1 emptied is refused, with words; a week 1 changed is saved", () => {
  const form = (over = {}) => ({
    opensDay: "",
    opensTime: "09:00",
    applyByDay: "2027-03-01",
    applyByTime: "17:00",
    closesDay: "",
    closesTime: "17:00",
    resultsBy: "",
    groupsOut: "",
    week1: "2027-03-15",
    parts: [],
    weeksTyped: null,
    partWeeksTyped: {},
    unreadable: [],
    ...over,
  });
  const stored = { phases: [], weeks: [] };

  test("the Dates form refuses the whole save in the writer's words, and sends nothing", () => {
    const refused = datesForm.datesBody(form({ week1: "", resultsBy: "2027-03-05" }), form(), stored, false);
    assert.deepEqual(refused, { ok: false, error: write.WEEK1_CANNOT_CLEAR });
    assert.equal(datesForm.WEEK1_CANNOT_CLEAR, "Once set, the day week 1 starts can be changed but not cleared. Set the new day instead.");
    // Changed, it is sent; never set and left empty, nothing about it is sent; fixed, never sent.
    assert.deepEqual(datesForm.datesBody(form({ week1: "2027-03-22" }), form(), stored, false), { ok: true, body: { week1: "2027-03-22", checked: { dates: true } } });
    assert.deepEqual(datesForm.datesBody(form({ week1: "" }), form({ week1: "" }), stored, false), { ok: true, body: { checked: { dates: true } } });
    assert.deepEqual(datesForm.datesBody(form({ week1: "" }), form(), stored, true), { ok: true, body: { checked: { dates: true } } });
  });

  test("from the lead, the writer refuses a cleared week 1 and saves nothing else; a changed one is saved", async () => {
    fresh({ week1: "2027-03-15" });
    world.db.poke(`courseRuns/${RUN_TWO}`, { startDate: "2027-03-15" });
    const refused = await put("nadia", { week1: null, resultsBy: "2027-03-05" });
    assert.deepEqual([refused.status, refused.body.error], [400, write.WEEK1_CANNOT_CLEAR]);
    assert.deepEqual([entryNow().week1, entryNow().resultsBy ?? null, runNow().startDate], ["2027-03-15", null, "2027-03-15"]);
    const changed = await put("nadia", { week1: "2027-03-22" });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.deepEqual([entryNow().week1, runNow().startDate], ["2027-03-22", "2027-03-22"]);
  });
});

// ---------------------------------------------------------------------------
// 5. The order of the days
// ---------------------------------------------------------------------------

describe("5. the order of the four days, whenever any of them changes", () => {
  test("the order as a table: each pair out of order named in its words, a day not set never compared", () => {
    const all = { applyByDay: "2027-03-01", resultsBy: "2027-03-05", groupsOutOn: "2027-03-10", week1: "2027-03-15" };
    assert.equal(dayOrder.daysOutOfOrder(all), null);
    assert.equal(dayOrder.daysOutOfOrder({ ...all, resultsBy: "2027-02-28" }), dayOrder.RESULTS_BEFORE_DEADLINE);
    assert.equal(dayOrder.daysOutOfOrder({ ...all, applyByDay: "2027-03-06" }), dayOrder.RESULTS_BEFORE_DEADLINE);
    assert.equal(dayOrder.daysOutOfOrder({ ...all, resultsBy: null, week1: "2027-02-28", groupsOutOn: null }), dayOrder.WEEK1_BEFORE_DEADLINE);
    assert.equal(dayOrder.daysOutOfOrder({ ...all, groupsOutOn: "2027-03-04" }), dayOrder.GROUPS_BEFORE_DECISIONS);
    assert.equal(dayOrder.daysOutOfOrder({ ...all, groupsOutOn: "2027-03-16" }), dayOrder.GROUPS_AFTER_WEEK1);
    assert.equal(dayOrder.daysOutOfOrder({ ...all, week1: "2027-03-09" }), dayOrder.GROUPS_AFTER_WEEK1);
    // Every subset of the four, in order, is in order.
    for (const keys of combinations()) {
      const days = { applyByDay: null, resultsBy: null, groupsOutOn: null, week1: null };
      for (const key of keys) days[key === "applyBy" ? "applyByDay" : key] = all[key === "applyBy" ? "applyByDay" : key];
      assert.equal(dayOrder.daysOutOfOrder(days), null, keys.join(", "));
    }
    // The words are the writer's, unchanged.
    assert.deepEqual(
      [write.RESULTS_BEFORE_DEADLINE, write.WEEK1_BEFORE_DEADLINE, write.GROUPS_BEFORE_DECISIONS, write.GROUPS_AFTER_WEEK1],
      [
        "Decisions by cannot be before the apply-by day.",
        "Week 1 cannot start before the apply-by day.",
        "Groups can’t go out before the day decisions are made by.",
        "Groups have to go out by the day week 1 starts.",
      ],
    );
  });

  test("from the lead's own change: each day moved past another is refused in its words, and nothing is written", async () => {
    const moves = [
      ["the apply-by day moved past decisions", { applyBy: "2027-03-06T17:00:00.000Z" }, write.RESULTS_BEFORE_DEADLINE],
      ["decisions moved past the day groups go out", { resultsBy: "2027-03-11" }, write.GROUPS_BEFORE_DECISIONS],
      ["week 1 moved before the day groups go out", { week1: "2027-03-09" }, write.GROUPS_AFTER_WEEK1],
      ["the day groups go out moved past week 1", { groupsOutOn: "2027-03-16" }, write.GROUPS_AFTER_WEEK1],
      ["the day groups go out moved before decisions", { groupsOutOn: "2027-03-04" }, write.GROUPS_BEFORE_DECISIONS],
    ];
    for (const [what, change, words] of moves) {
      fresh();
      const all = Object.assign({}, ...KEYS.map((key) => DAYS[key].body));
      assert.equal((await put("nadia", all)).status, 200, what);
      const before = JSON.stringify([entryNow(), runNow()]);
      const refused = await put("nadia", change);
      assert.deepEqual([refused.status, refused.body.error], [400, words], what);
      assert.equal(JSON.stringify([entryNow(), runNow()]), before, `${what}: a refusal wrote something`);
    }
    // Week 1 before the apply-by day with nothing between them: refused in its own words.
    fresh();
    assert.equal((await put("nadia", { ...DAYS.applyBy.body, ...DAYS.week1.body })).status, 200);
    const early = await put("nadia", { week1: "2027-02-22" });
    assert.deepEqual([early.status, early.body.error], [400, write.WEEK1_BEFORE_DEADLINE]);
  });

  test("a day not set is never compared: an intake with the groups-out day and week 1 far apart, and no decisions, saves", async () => {
    fresh();
    assert.equal((await put("nadia", { groupsOutOn: "2027-03-10" })).status, 200);
    assert.equal((await put("nadia", { applyBy: "2027-03-12T17:00:00.000Z" })).status, 200, "the apply-by day after the groups-out day: no pair with words between them");
    assert.equal((await put("nadia", { week1: "2027-03-15" })).status, 200);
  });

  test("from the Groups tab, as the lead: a day out of order is refused in the same words and not written; one in order is", async () => {
    fresh();
    assert.equal((await put("nadia", { ...DAYS.applyBy.body, ...DAYS.resultsBy.body, ...DAYS.week1.body })).status, 200);
    const before = runNow().groupsGoOutOn ?? null;
    const late = await goOut("nadia", "2027-03-16");
    assert.deepEqual([late.status, late.body.error], [400, write.GROUPS_AFTER_WEEK1]);
    const early = await goOut("nadia", "2027-03-04");
    assert.deepEqual([early.status, early.body.error], [400, write.GROUPS_BEFORE_DECISIONS]);
    assert.equal(runNow().groupsGoOutOn ?? null, before, "a refusal wrote the day");
    const fine = await goOut("nadia", "2027-03-10");
    assert.deepEqual([fine.status, fine.body], [200, { ok: true, on: "2027-03-10" }]);
    assert.equal(runNow().groupsGoOutOn, "2027-03-10");
    // Clearing it is never out of order.
    assert.equal((await goOut("nadia", null)).status, 200);
    assert.equal(runNow().groupsGoOutOn, null);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 6. What waits for a day says so
// ---------------------------------------------------------------------------

describe("6. what waits for the day groups go out names the day and where to set it", () => {
  test("sending a place and asking when people are free", () => {
    for (const refusal of [offerDays.SET_GROUPS_DAY_FIRST, whenFreeWords.ASK_NEEDS_A_DAY]) {
      assert.match(refusal, /^Set when groups go out, in Settings under Dates, before you /, refusal);
    }
    assert.deepEqual(offerDays.offerPromise({ week1: null, groupsGoOutOn: null, replyBy: null }, "2027-02-16"), { ok: false, error: offerDays.SET_GROUPS_DAY_FIRST });
    assert.equal(askLib.askDayOf(null, NOW).refusal, whenFreeWords.ASK_NEEDS_A_DAY);
    // CHANGED ON PURPOSE: a FIRST send of a place waits for week 1 too, in the pair of the groups-out sentence
    // (`tests/intake-week-one-first.test.mjs`); a reminder's days, through offerPromise, never ask it.
    assert.deepEqual(placeDays.placeDaysNow({ week1: null, groupsGoOutOn: "2027-03-10", replyBy: null }, NOW), { ok: false, error: offerDays.SET_WEEK_ONE_FIRST });
    assert.match(offerDays.SET_WEEK_ONE_FIRST, /^Set when week 1 starts, in Settings under Dates, before you send an offer: /);
    assert.deepEqual(offerDays.offerPromise({ week1: null, groupsGoOutOn: "2027-03-10", replyBy: null }, "2027-02-16"), {
      ok: true,
      days: { week1: "", groupsBy: "Wed 10 Mar", replyBy: "" },
    });
  });
});

// ---------------------------------------------------------------------------
// 7. Autumn's combined form
// ---------------------------------------------------------------------------

describe("7. Autumn's combined form reads as it always has", () => {
  test("its week 1 is its run's own first day, its head is the form's, and its groups-out day is written with nothing compared", async () => {
    fresh();
    const run = world.db.read(`courseRuns/${RUN.agi}`);
    assert.ok(run && run.startDate, "the combined form's run has a first day of its own");
    const read = viewLib.readTerm(ROUND, world.db.read(`admissionRounds/${ROUND}`));
    const view = viewLib.intakeViewOf(read, AGI, { id: RUN.agi, status: run.status, startDate: run.startDate }, NOW);
    assert.equal(view.termKind, "legacy");
    assert.equal(view.week1, run.startDate, "a combined form's week 1 is its run's own first day");
    // Its head is the form's own, never an intake's line, and says no Not set.
    const head = await drawHead("zach", { roundId: ROUND, programmeId: AGI });
    assert.ok(head.text.length > 0);
    assert.doesNotMatch(head.text, /Not set|Setting up/);
    // The Groups tab writes its day as before, with nothing compared, even a day long after its run began.
    const answer = await goOut("zach", "2099-12-31", { roundId: ROUND, programmeId: AGI });
    assert.deepEqual([answer.status, answer.body], [200, { ok: true, on: "2099-12-31" }]);
    assert.equal(world.db.read(`courseRuns/${RUN.agi}`).groupsGoOutOn, "2099-12-31");
  });
});

// ---------------------------------------------------------------------------
// 8. Opening waits for the decisions-by date
// ---------------------------------------------------------------------------

describe("8. opening applications waits for the decisions-by date, as for the apply-by date", () => {
  /** Everything else a first opening waits for, done: a reviewer, the questions said ready, the confirmation email tested. */
  function readyButForTheDates() {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"] });
    const settings = world.db.read(settingsPath(INTAKE_TWO)) ?? {};
    const wording = confirmation.confirmationWordingFingerprint({ outcomeWording: settings.outcomeWording ?? {} });
    world.db.poke(settingsPath(INTAKE_TWO), { emailTests: { confirmation: { byUid: "zach", at: NOW, wording } }, "checked.questions": { byUid: "nadia", at: NOW } });
  }
  const foot = async (who) => homeOf(await w.draw(PAGES.home, who, PARAMS)).setUp.waiting.map((item) => `${item.title}: ${item.todo}`);

  test("the foot's list, as an admin and as the lead: the Dates item names which of the two dates to set", async () => {
    fresh();
    readyButForTheDates();
    for (const who of ["zach", "nadia"]) {
      assert.deepEqual(await foot(who), ["Dates: set the apply-by and decisions-by dates."], who);
      const drawn = await w.draw(PAGES.home, who, PARAMS);
      assert.match(drawn.text, /1 step to do before you can open applications/, who);
      assert.match(drawn.text, /Dates\s*: set the apply-by and decisions-by dates\./, who);
    }
    assert.equal((await put("nadia", DAYS.applyBy.body)).status, 200);
    for (const who of ["zach", "nadia"]) {
      assert.deepEqual(await foot(who), ["Dates: set the decisions-by date."], who);
      assert.match((await w.draw(PAGES.home, who, PARAMS)).text, /Dates\s*: set the decisions-by date\./, who);
    }
    assert.equal((await put("nadia", DAYS.resultsBy.body)).status, 200);
    for (const who of ["zach", "nadia"]) assert.deepEqual(await foot(who), [], who);
  });

  test("the server's refusal: an admin's press names the decisions-by date and opens nothing; the lead's is the admin's alone, as today", async () => {
    fresh(DAYS.applyBy.body);
    readyButForTheDates();
    const before = w.everything();
    const refused = await put("zach", { applications: "open" });
    assert.deepEqual([refused.status, refused.body], [409, { error: "1 step to do before you can open applications. Dates: set the decisions-by date." }]);
    const lead = await put("nadia", { applications: "open" });
    assert.equal(lead.status, 403, JSON.stringify(lead.body));
    assert.equal(w.everything(), before, "a refused opening wrote something");
    assert.equal(entryNow().applications, "draft");
    assert.deepEqual(world.mail, []);
  });

  test("with the decisions-by date set it opens as today, nobody emailed; an intake already open is never closed for want of one", async () => {
    fresh({ ...DAYS.applyBy.body, ...DAYS.resultsBy.body });
    readyButForTheDates();
    const opened = await put("zach", { applications: "open" });
    assert.equal(opened.status, 200, JSON.stringify(opened.body));
    assert.equal(entryNow().applications, "open");
    assert.deepEqual(world.mail, []);
    // Open now, and its decisions-by date cleared: still open, and a save goes on.
    assert.equal((await put("nadia", { resultsBy: null })).status, 200);
    assert.equal((await put("nadia", { places: 30 })).status, 200);
    assert.equal(entryNow().applications, "open");
  });

  test("an intake people join by invitation waits for neither date, as today", () => {
    const view = { applyBy: null, resultsBy: null, reviewers: [], checked: { questions: false, dates: false }, confirmation: "none", joinMode: "invitation", startedFrom: null };
    assert.deepEqual(steps.waitingToOpen(view), []);
    assert.deepEqual(
      steps.waitingToOpen({ ...view, joinMode: "form" }).map((item) => `${item.title}: ${item.todo}`)[0],
      "Dates: set the apply-by and decisions-by dates.",
    );
  });
});
