/**
 * STARTING AN INTAKE ON ONE GUIDED PAGE (run via `npm test`).
 *
 * `…/programmes/[intakeId]/set-up`, the page an admin lands on once a course
 * is added to a term: its steps, each Done, To do or Optional worked out from
 * what is stored; "Start from <last term>"; and Open applications at its
 * foot. This suite holds:
 *
 * 1. THE STEPS' STATES at each stage, from stored facts alone, and what
 *    opening waits for, in the words the foot and the server share.
 * 2. OPENING APPLICATIONS refused for each thing missing (an apply-by date, a
 *    tested confirmation email, a reviewer, the questions said to be ready)
 *    and allowed when all are there; an intake that has been open before is
 *    never held to the new two, and one open now is never closed by them.
 * 3. START FROM: an admin's alone, refused for everybody else on the server;
 *    the dates moved on by whole weeks to the same weekday and London time;
 *    the places, joining, weeks and reviewers who still stand; the dates and
 *    questions left to do; refused once opened, once started, and for a
 *    course that has run nowhere else.
 * 4. THE PAGE: who is shown it, and that a step can be opened by address.
 *
 * Real: the page, its loader, the routes and the writers. Faked: the
 * session, the store, Next's navigation and the mail door. The clock is
 * pinned.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CAST } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { COURSE_TWO, RUN_TWO, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { makePeopleWorld } from "./lib/peopleWorld.mjs";

/** Mon 14 Dec 2026, noon: Spring is being set up. */
const NOW = new Date("2026-12-14T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makePeopleWorld("__intakeNewIntake", [
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return null; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
]);
const { world, call, formRoute, lib } = w;
const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const NewIntakePage = (await w.loadTs(join(HUB, "set-up", "page.tsx"))).default;
const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");
const startRoute = await formRoute("programmes", "[programmeId]", "intake", "start-from");
const steps = await lib("applications", "intakes", "setUp", "steps.ts");
const write = await lib("applications", "intakes", "write.ts");
const startFrom = await lib("applications", "intakes", "setUp", "startFrom.ts");
const confirmation = await lib("applications", "intakes", "confirmationTest.ts");

/** An earlier per-course term on which the second course ran: what Start from copies. */
const EARLIER = "autumn-2026__t3rm0099";
const EARLIER_INTAKE = "alignment-research-au26";
const EARLIER_RUN = "alignment-research-autumn-2026__run00099";

function earlierTerm() {
  return termDoc({
    label: "Autumn 2026",
    slug: "autumn-2026",
    startsOn: "2026-09-21",
    endsOn: "2026-12-11",
    createdAt: new Date("2026-06-01T10:00:00Z"),
    reviewerUids: ["nadia", "lloyd"],
    programmeIds: [EARLIER_INTAKE],
    questionSetIds: [],
    programmes: {
      [EARLIER_INTAKE]: intakeEntry({
        name: "Alignment Research",
        shortName: "Alignment Research",
        leadUid: "nadia",
        reviewerUids: ["lloyd", "gone-account"],
        runId: EARLIER_RUN,
        courseId: COURSE_TWO,
        places: 18,
        // Tue 1 Sep 2026, 10am in London; Fri 25 Sep, 5pm; Sat 3 Oct, noon.
        opensAt: new Date("2026-09-01T09:00:00Z"),
        applyBy: new Date("2026-09-25T16:00:00Z"),
        rollingEndsAt: new Date("2026-10-03T11:00:00Z"),
        resultsBy: "2026-10-01",
        week1: "2026-10-12",
        applications: "closed",
      }),
    },
  });
}

const EARLIER_SETTINGS = {
  termId: EARLIER,
  intakeId: EARLIER_INTAKE,
  reviewMode: "everyone",
  timeline: {
    phases: [
      { id: "reading", name: "Reading", colour: "programme" },
      { id: "building", name: "Building", colour: "second", sessions: "none" },
    ],
    weeks: [1, 2, 3].map((number) => ({ number, title: `Week ${number}`, phaseId: number < 3 ? "reading" : "building", summary: "" })),
  },
  peoplePerGroup: 7,
  sessionsMode: "in-person",
  emailTests: { confirmation: { byUid: "zach", at: new Date("2026-08-30T10:00:00Z"), wording: "old" } },
};

function fresh({ earlier = false } = {}) {
  const seed = applySeed();
  // Spring's second intake is the one being set up: a draft, led by Nadia, with nobody reviewing yet.
  seed[`admissionRounds/${TERM}`].programmes[INTAKE_TWO] = {
    ...seed[`admissionRounds/${TERM}`].programmes[INTAKE_TWO],
    applications: "draft",
    opensAt: null,
    applyBy: null,
    resultsBy: null,
    week1: null,
    places: null,
    reviewerUids: [],
  };
  seed[settingsPath(INTAKE_TWO)] = { termId: TERM, intakeId: INTAKE_TWO, reviewMode: "everyone", timeline: { phases: [], weeks: [] } };
  if (earlier) {
    seed[`admissionRounds/${EARLIER}`] = earlierTerm();
    seed[`intakeSettings/${EARLIER}__${EARLIER_INTAKE}`] = EARLIER_SETTINGS;
    seed[`courseRuns/${EARLIER_RUN}`] = {
      ...seed[`courseRuns/${RUN_TWO}`],
      label: "Autumn 2026",
      status: "completed",
      startDate: "2026-10-12",
      groupsGoOutOn: "2026-10-06",
    };
  }
  w.reset(seed);
  // Naming a lead sets the flag the admissions tree reads, as the writer that names one does.
  world.db.poke("users/nadia", { admissionsReviewer: true });
  w.at(NOW);
  world.mail.length = 0;
}

const put = (who, body, extra = {}, intakeId = INTAKE_TWO) =>
  call(who, intakeRoute.PUT, { roundId: TERM, programmeId: intakeId }, { body, course: true, ...extra });
const start = (who, extra = {}) => call(who, startRoute.POST, { roundId: TERM, programmeId: INTAKE_TWO }, { course: true, ...extra });
const entryOf = (intakeId = INTAKE_TWO) => world.db.read(`admissionRounds/${TERM}`).programmes[intakeId];
const settingsOf = (intakeId = INTAKE_TWO) => world.db.read(settingsPath(intakeId));

/** A current test of the confirmation email, planted as the test route records one. */
function plantTest(intakeId = INTAKE_TWO) {
  const now = world.db.read(settingsPath(intakeId)) ?? {};
  const wording = confirmation.confirmationWordingFingerprint({ outcomeWording: now.outcomeWording ?? {} });
  world.db.poke(settingsPath(intakeId), { emailTests: { confirmation: { byUid: "zach", at: NOW, wording } } });
}

// ---------------------------------------------------------------------------
// 1. The steps' states
// ---------------------------------------------------------------------------

/** A view of an intake being set up, from nothing, with `over` laid on top. */
function viewWith(over = {}) {
  return {
    reader: "admin",
    termId: TERM,
    termLabel: "Spring 2027",
    intakeId: INTAKE_TWO,
    courseId: COURSE_TWO,
    name: "Alignment Research",
    hub: "/admin/x",
    reviewApi: "/api/x",
    status: "draft",
    applications: "draft",
    joinMode: "form",
    takenOff: false,
    opensAt: null,
    applyBy: null,
    rollingEndsAt: null,
    resultsBy: null,
    groupsOutOn: null,
    week1: null,
    week1Fixed: false,
    plan: [],
    timeline: { phases: [], weeks: [] },
    places: null,
    held: 0,
    coming: 0,
    peoplePerGroup: null,
    sessionsMode: "either",
    lead: null,
    reviewers: [],
    leadChoices: [],
    reviewerChoices: [],
    confirmation: "none",
    outcomeEmailsUntested: 4,
    questions: { sections: 1, questions: 5 },
    checked: { dates: false, questions: false },
    startedFrom: null,
    lastTerm: null,
    ...over,
  };
}

const DATES = {
  opensAt: "2027-01-05T10:00:00.000Z",
  applyBy: "2027-01-29T17:00:00.000Z",
  resultsBy: "2027-02-04",
  groupsOutOn: "2027-02-09",
  week1: "2027-02-15",
  timeline: { phases: [{ id: "p", name: "Weeks", colour: "programme" }], weeks: [1, 2].map((number) => ({ number, title: "", phaseId: "p", summary: "" })) },
};
const statesOf = (view) => Object.fromEntries(steps.stepsOf(view).map((step) => [step.key, step.state]));

describe("1. the steps, worked out from what is stored", () => {
  test("from nothing: the course and term and how people join are done, the public page optional, the rest to do", () => {
    const view = viewWith();
    assert.deepEqual(statesOf(view), {
      course: "done",
      dates: "to-do",
      places: "to-do",
      joining: "done",
      who: "to-do",
      questions: "to-do",
      emails: "to-do",
      page: "optional",
    });
    assert.deepEqual(steps.doneCount(steps.stepsOf(view)), { done: 2, of: 8 });
    assert.equal(steps.stepsOf(view).find((step) => step.key === "dates").line, "Set the dates");
    assert.deepEqual(
      steps.waitingToOpen(view).map((item) => `${item.title}: ${item.todo}`),
      ["Dates: set the apply-by date.", "Who: choose at least one reviewer.", "Questions: say they’re ready.", "Emails: test the confirmation email."],
    );
    assert.equal(steps.stepsFirstWords(4), "Four steps to do first:");
    assert.equal(steps.waitingTitle(3), "3 steps to do before you can open applications");
  });

  test("each step is done when what it asks for is stored", () => {
    const view = viewWith({
      ...DATES,
      places: 20,
      peoplePerGroup: 6,
      lead: { uid: "nadia", name: "Nadia" },
      reviewers: [{ uid: "lloyd", name: "Lloyd", note: "reviewer" }],
      checked: { dates: false, questions: true },
      confirmation: "fresh",
    });
    assert.deepEqual(statesOf(view), {
      course: "done",
      dates: "done",
      places: "done",
      joining: "done",
      who: "done",
      questions: "done",
      emails: "done",
      page: "optional",
    });
    assert.deepEqual(steps.waitingToOpen(view), []);
    const dates = steps.stepsOf(view).find((step) => step.key === "dates");
    assert.equal(dates.detail, "Opens Tue 5 Jan, apply by Fri 29 Jan, decisions by Thu 4 Feb, groups out on Tue 9 Feb. Week 1 from Mon 15 Feb, for 2 weeks.");
    const emails = steps.stepsOf(view).find((step) => step.key === "emails");
    assert.equal(emails.detail, "The confirmation email is tested. The other 4 each need a test before they’re first sent.");
  });

  test("a copy from another term leaves the dates to do until they are said to be right", () => {
    const copied = viewWith({ ...DATES, startedFrom: { termLabel: "Autumn 2026" } });
    const dates = steps.stepsOf(copied).find((step) => step.key === "dates");
    assert.deepEqual([dates.state, dates.line], ["to-do", "Check these are right"]);
    assert.equal(statesOf({ ...copied, checked: { dates: true, questions: false } }).dates, "done");
    assert.equal(steps.stepsOf(copied).find((step) => step.key === "questions").line, "5 questions from Autumn 2026");
  });

  test("an intake people join by invitation needs no reviewer, and its questions and emails are optional", () => {
    const view = viewWith({ joinMode: "invitation", lead: { uid: "nadia", name: "Nadia" } });
    const states = statesOf(view);
    assert.deepEqual([states.who, states.questions, states.emails], ["done", "optional", "optional"]);
    assert.deepEqual(steps.waitingToOpen(view), []);
  });

  test("what opening waits for is said the same by the server", () => {
    assert.equal(write.openingWaitsFor({ reviewerUids: [], questionsChecked: false }), "2 steps to do before you can open applications. Who: choose at least one reviewer. Questions: say they’re ready.");
    assert.equal(write.openingWaitsFor({ reviewerUids: ["lloyd"], questionsChecked: false }), "1 step to do before you can open applications. Questions: say they’re ready.");
    assert.equal(write.openingWaitsFor({ reviewerUids: ["lloyd"], questionsChecked: true }), null);
  });

  test("after opening, people can apply from the day it opens, or straight away", () => {
    const label = () => "Tue 5 Jan, 10am";
    assert.equal(steps.afterOpeningWords("2027-01-05T10:00:00.000Z", NOW, label), "After that, people can apply from Tue 5 Jan, 10am. Nobody is emailed.");
    assert.equal(steps.afterOpeningWords("2026-12-01T10:00:00.000Z", NOW, label), "After that, people can apply straight away. Nobody is emailed.");
  });
});

// ---------------------------------------------------------------------------
// 2. Opening applications
// ---------------------------------------------------------------------------

describe("2. opening applications waits for what the steps say, and nothing else", () => {
  test("refused for each thing missing, in order, and allowed when all are there; nobody is emailed", async () => {
    fresh();
    const open = () => put("zach", { applications: "open" });
    let answer = await open();
    assert.deepEqual([answer.status, answer.body], [409, { error: write.NEEDS_APPLY_BY }]);
    assert.equal((await put("zach", { applyBy: DATES.applyBy })).status, 200);
    answer = await open();
    assert.deepEqual([answer.status, answer.body], [409, { error: write.NO_CONFIRMATION_TEST }]);
    plantTest();
    answer = await open();
    assert.deepEqual([answer.status, answer.body], [409, { error: "2 steps to do before you can open applications. Who: choose at least one reviewer. Questions: say they’re ready." }]);
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"] });
    answer = await open();
    assert.deepEqual([answer.status, answer.body], [409, { error: "1 step to do before you can open applications. Questions: say they’re ready." }]);
    assert.equal(entryOf().applications, "draft");
    // The lead says the questions are ready; only an admin opens.
    assert.equal((await put("nadia", { checked: { questions: true } })).status, 200);
    assert.equal((await put("nadia", { applications: "open" })).status, 403);
    answer = await open();
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(entryOf().applications, "open");
    assert.deepEqual(world.mail, []);
  });

  test("an intake open now is never closed or refused by the new checks, and one opened before reopens without them", async () => {
    fresh();
    // Spring's first intake is open, with no questions marked ready: made before the mark existed.
    assert.equal(settingsOf(INTAKE)?.checked, undefined);
    assert.equal((await put("tess", { places: 30 }, {}, INTAKE)).status, 200);
    assert.equal(entryOf(INTAKE).applications, "open", "a save leaves it open");
    assert.equal((await put("zach", { applications: "closed" }, {}, INTAKE)).status, 200);
    plantTest(INTAKE);
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.reviewerUids`]: [] });
    const again = await put("zach", { applications: "open" }, {}, INTAKE);
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(entryOf(INTAKE).applications, "open");
  });
});

// ---------------------------------------------------------------------------
// 3. Start from the last term
// ---------------------------------------------------------------------------

describe("3. start from the course's last intake", () => {
  test("an admin's alone: everybody else is refused before anything is read, and nothing is written", async () => {
    for (const [who, status, extra] of [
      ["nadia", 403, {}],
      ["lloyd", 403, {}],
      ["yusuf", 403, {}],
      ["nobody", 403, {}],
      [null, 401, {}],
      ["zach", 403, { viewAs: true }],
    ]) {
      fresh({ earlier: true });
      const before = w.everything();
      const answer = await start(who, extra);
      assert.equal(answer.status, status, `${who}: ${JSON.stringify(answer.body)}`);
      assert.equal(w.everything(), before, `${who} wrote something`);
    }
    // The lead cannot send its marker through the intake's own route either: it is an admin's field.
    fresh({ earlier: true });
    const sneaked = await write.updateIntake(world.db, CAST.nadia ?? w.sessionOf("nadia"), TERM, INTAKE_TWO, { startedFrom: { termId: EARLIER, intakeId: EARLIER_INTAKE } });
    assert.deepEqual([sneaked.ok, sneaked.status, sneaked.error], [false, 403, write.ONLY_ADMINS_FIELDS]);
  });

  test("the dates move on by whole weeks, each on the same weekday at the same London time", async () => {
    fresh({ earlier: true });
    const answer = await start("zach");
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body, { termLabel: "Autumn 2026", reviewersAdded: 1, reviewersLeftOff: 1 });
    const entry = entryOf();
    // Eighteen weeks between the two terms' first days.
    assert.equal(new Date(entry.opensAt).toISOString(), "2027-01-05T10:00:00.000Z", "Tue, 10am in London, in winter time");
    assert.equal(new Date(entry.applyBy).toISOString(), "2027-01-29T17:00:00.000Z", "Fri, 5pm");
    assert.equal(new Date(entry.rollingEndsAt).toISOString(), "2027-02-06T12:00:00.000Z", "Sat, noon");
    assert.equal(entry.resultsBy, "2027-02-04");
    assert.equal(entry.week1, "2027-02-15");
    assert.equal(world.db.read(`courseRuns/${RUN_TWO}`).groupsGoOutOn, "2027-02-09");
    assert.equal(world.db.read(`courseRuns/${RUN_TWO}`).startDate, "2027-02-15");
  });

  test("the places, joining, weeks and the reviewers who still stand come too; the lead and tested emails do not; dates and questions are left to do", async () => {
    fresh({ earlier: true });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.leadUid`]: null });
    assert.equal((await start("zach")).status, 200);
    const entry = entryOf();
    const settings = settingsOf();
    assert.equal(entry.places, 18);
    assert.equal(entry.joinMode, "form");
    assert.deepEqual(entry.reviewerUids, ["lloyd"], "an account that is gone is left off");
    assert.equal(entry.leadUid, null, "an admin names the lead");
    assert.equal(settings.peoplePerGroup, 7);
    assert.equal(settings.sessionsMode, "in-person");
    assert.deepEqual(settings.timeline.phases.map((phase) => [phase.id, phase.sessions ?? "weekly"]), [["reading", "weekly"], ["building", "none"]]);
    assert.deepEqual(world.db.read(`courseRuns/${RUN_TWO}`).weekPlan.map((slot) => `${slot.weekNumber}${slot.sessions === "none" ? "-" : ""}`), ["1", "2", "3-"]);
    assert.equal(settings.emailTests?.confirmation, undefined, "tested emails are tested again");
    assert.equal(settings.startedFrom.termId, EARLIER);
    assert.equal(settings.startedFrom.byUid, "zach");
    assert.deepEqual(settings.checked, { dates: null, questions: null });
    assert.deepEqual(world.mail, []);
  });

  test("refused once applications have opened, once it has been started, and for a course that has run nowhere else", async () => {
    fresh({ earlier: true });
    assert.equal((await start("zach")).status, 200);
    const twice = await start("zach");
    assert.deepEqual([twice.status, twice.body], [409, { error: startFrom.ALREADY_STARTED }]);
    fresh({ earlier: true });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.applications`]: "closed" });
    const opened = await start("zach");
    assert.deepEqual([opened.status, opened.body], [409, { error: startFrom.ALREADY_OPENED }]);
    fresh();
    const nowhere = await start("zach");
    assert.deepEqual([nowhere.status, nowhere.body], [409, { error: startFrom.NO_LAST_INTAKE }]);
  });
});

// ---------------------------------------------------------------------------
// 4. The page
// ---------------------------------------------------------------------------

const on = (programmeId = INTAKE_TWO) => ({ roundId: TERM, programmeId });
const draw = (who, params = on(), query = {}) => w.draw(NewIntakePage, who, params, query);
const propsOf = (drawn) => {
  const visit = (node) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = visit(child);
        if (found) return found;
      }
      return null;
    }
    if (node.props?.view && node.props.view.intakeId) return node.props;
    return visit(node.props?.children);
  };
  return drawn.element ? visit(drawn.element) : null;
};

describe("4. the guided page", () => {
  test("an admin is shown it, with the steps, the foot, and the term it could start from", async () => {
    fresh({ earlier: true });
    const drawn = await draw("zach");
    assert.equal(drawn.to, null);
    assert.equal(drawn.wrote, false);
    const props = propsOf(drawn);
    assert.deepEqual(props.view.lastTerm, { termLabel: "Autumn 2026" });
    assert.match(drawn.text, /New intake/);
    assert.match(drawn.text, /Alignment Research, Spring 2027/);
    assert.match(drawn.text, /2 of 8 steps done/);
    assert.match(drawn.text, /Nobody outside the team can see this yet/);
    assert.match(drawn.text, /Start from Autumn 2026/);
    assert.match(drawn.text, /Open applications/);
    assert.match(drawn.text, /Four steps to do first:/);
  });

  test("the intake's lead is shown it, offered nothing that is an admin's", async () => {
    fresh({ earlier: true });
    const drawn = await draw("nadia");
    const props = propsOf(drawn);
    assert.equal(props.view.reader, "lead");
    assert.equal(props.view.lastTerm, null);
    assert.deepEqual(props.view.leadChoices, []);
    assert.doesNotMatch(drawn.text, /Start from Autumn 2026/);
    assert.match(drawn.text, /Only an admin opens applications\./);
  });

  test("a step is opened by address", async () => {
    fresh();
    const drawn = await draw("zach", on(), { step: "who" });
    assert.equal(propsOf(drawn).initialStep, "who");
    assert.match(drawn.text, /Step 5 of 8/);
    const unknown = await draw("zach", on(), { step: "nonsense" });
    assert.equal(propsOf(unknown).initialStep, null);
  });

  test("a reviewer is turned away with the way to Review; the lead of another intake and a lapsed lead are shown no programme", async () => {
    fresh();
    // CHANGED ON PURPOSE: the reviewer was forwarded to Review; every page of an intake now turns its reviewer
    // away in place with the one refusal and its "Go to Review", and this page does the same.
    const reviewer = await draw("lloyd", on(INTAKE));
    assert.equal(reviewer.to, null);
    assert.equal(propsOf(reviewer), null);
    assert.match(reviewer.text, /Setting up this course is for the lead and admins/);
    assert.match(reviewer.html, new RegExp(`href="/admin/admissions/forms/${TERM}/programmes/${INTAKE}/review"[^>]*>Go to Review<`));
    const other = await draw("tess");
    assert.equal(propsOf(other), null);
    world.db.poke("users/nadia", { suRecognised: false });
    assert.equal(propsOf(await draw("nadia")), null);
  });
});

// ---------------------------------------------------------------------------
// 5. The home while an intake is set up
// ---------------------------------------------------------------------------

const HomePage = (await w.loadTs(join(HUB, "(tabs)", "home", "page.tsx"))).default;
const drawHome = (who) => w.draw(HomePage, who, on());
const homeOf = (drawn) => drawn.element?.props?.home ?? null;

describe("5. an intake's home, while it is set up, is the checklist of the same steps", () => {
  test("the checklist is the guided page's steps, each opening the guided page at that step, with what opening waits for", async () => {
    fresh();
    const drawn = await drawHome("zach");
    const home = homeOf(drawn);
    assert.equal(home.stage, "setting-up");
    const guided = propsOf(await draw("zach"));
    assert.deepEqual(
      home.setUp.steps.map((step) => [step.key, step.state]),
      steps.stepsOf(guided.view).map((step) => [step.key, step.state]),
      "the home and the guided page say the same of every step",
    );
    assert.equal(home.setUp.guided, `/admin/admissions/forms/${TERM}/programmes/${INTAKE_TWO}/set-up`);
    assert.match(drawn.html, new RegExp(`href="/admin/admissions/forms/${TERM}/programmes/${INTAKE_TWO}/set-up\\?step=dates"`));
    assert.match(drawn.text, /Set up this intake/);
    assert.match(drawn.text, /2 of 8 done/);
    assert.match(drawn.text, /4 steps to do before you can open applications/);
    assert.match(drawn.text, /Who\s*: choose at least one reviewer\./);
    assert.doesNotMatch(drawn.text, /Open the intake’s tab/);
    assert.equal(drawn.wrote, false);
  });

  test("once nothing waits, an admin is shown the way to open applications, and the lead is not", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.applyBy`]: new Date("2027-01-29T17:00:00Z"),
      [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"],
    });
    plantTest();
    world.db.poke(settingsPath(INTAKE_TWO), { "checked.questions": { byUid: "nadia", at: NOW } });
    const admin = await drawHome("zach");
    assert.deepEqual(homeOf(admin).setUp.waiting, []);
    assert.match(admin.text, /Open applications/);
    const lead = await drawHome("nadia");
    assert.equal(homeOf(lead).setUp.opens, false);
    assert.doesNotMatch(lead.text, /Open applications/);
  });

  test("an intake whose applications are open has no checklist, and one switched on to open later offers no opening", async () => {
    fresh();
    // Switched on, opening on a day still ahead: still setting up, with nothing to open from here.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.opensAt`]: new Date("2027-01-04T09:00:00Z") });
    const later = homeOf(await w.draw(HomePage, "zach", on(INTAKE)));
    assert.equal(later.stage, "setting-up");
    assert.deepEqual([later.setUp.opens, later.setUp.waiting], [false, []]);
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.opensAt`]: new Date("2026-12-01T09:00:00Z") });
    const open = homeOf(await w.draw(HomePage, "zach", on(INTAKE)));
    assert.notEqual(open.stage, "setting-up");
    assert.equal(open.setUp, null);
  });
});
