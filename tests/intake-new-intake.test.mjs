/**
 * STARTING AN INTAKE ON ONE GUIDED PAGE (run via `npm test`).
 *
 * `…/programmes/[intakeId]/set-up`, the page an admin lands on once a course
 * is added to a term: its steps, each Done, To do or Optional worked out from
 * what is stored; "Start from <last term>"; and Open applications at its
 * foot. This suite holds:
 *
 * 1. THE STEPS' STATES at each stage, from stored facts alone, and what
 *    opening waits for, in the words the foot and the server share: places
 *    done with no limit once people in a group is set, an invitation intake's
 *    dates waiting for no application date, and a first save of the dates
 *    storing weeks that were only on the run's plan.
 * 2. OPENING APPLICATIONS refused, in one sentence naming everything still
 *    missing (an apply-by date, the dates said to be right on a copy, a
 *    tested confirmation email, a reviewer, the questions said to be ready),
 *    and allowed when all are there; an intake that has been open before is
 *    never held to the new ones, and one open now (a copy among them) is
 *    never closed or refused by them.
 * 3. START FROM: an admin's alone, refused for everybody else on the server;
 *    the source the latest intake of the course on an EARLIER per-course term
 *    (never a combined form, a later term or one taken off); the dates moved
 *    on by whole weeks to the same weekday and London time; the places,
 *    joining and weeks, and nothing about a person; the dates and questions
 *    left to do; refused, changing nothing, once opened, once started, with
 *    anything set it would fill (asked inside the writing transaction), and
 *    for a course that has run on no earlier per-course term.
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
import { AGI, ROUND, makePeopleWorld } from "./lib/peopleWorld.mjs";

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
const model = await lib("applications", "intakes", "setUp", "model.ts");
const datesForm = await lib("applications", "intakes", "setUp", "datesForm.ts");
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

/** A term after Spring with the second course on it: never a source for Spring. */
const LATER = "summer-2027__t3rm0098";
function laterTerm() {
  const doc = earlierTerm();
  return {
    ...doc,
    label: "Summer 2027",
    slug: "summer-2027",
    startsOn: "2027-04-19",
    endsOn: "2027-06-11",
    programmes: { [EARLIER_INTAKE]: { ...doc.programmes[EARLIER_INTAKE], runId: null } },
  };
}

/** A term before Autumn with the second course on it: Autumn began later, so it is the source. */
const OLDER = "spring-2026__t3rm0097";
function olderTerm() {
  const doc = earlierTerm();
  return { ...doc, label: "Spring 2026", slug: "spring-2026", startsOn: "2026-01-26", endsOn: "2026-03-27" };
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

function fresh({ earlier = false, combined = false } = {}) {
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
  // A run as adding a course to a term makes it: no weeks in its plan yet.
  seed[`courseRuns/${RUN_TWO}`] = { ...seed[`courseRuns/${RUN_TWO}`], weekPlan: [] };
  if (combined) {
    // The course on Autumn's combined form too: a programme of the form, never a source.
    const form = seed[`admissionRounds/${ROUND}`];
    seed[`admissionRounds/${ROUND}`] = {
      ...form,
      programmes: { ...form.programmes, [AGI]: { ...form.programmes[AGI], courseId: COURSE_TWO } },
    };
  }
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
    // CHANGED ON PURPOSE: opening waits for the decisions-by date too, said in the one Dates item with the apply-by date.
    assert.deepEqual(
      steps.waitingToOpen(view).map((item) => `${item.title}: ${item.todo}`),
      ["Dates: set the apply-by and decisions-by dates.", "Who: choose at least one reviewer.", "Questions: say they’re ready.", "Emails: test the confirmation email."],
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
    const copied = viewWith({ ...DATES, startedFrom: { termLabel: "Autumn 2026", weeks: 2 } });
    const dates = steps.stepsOf(copied).find((step) => step.key === "dates");
    assert.deepEqual([dates.state, dates.line], ["to-do", "Check these are right"]);
    assert.equal(statesOf({ ...copied, checked: { dates: true, questions: false } }).dates, "done");
    // CHANGED ON PURPOSE: Start from copies no questions, and nothing stored says where an intake's questions
    // came from, so the line gives the count and names no term.
    const questions = steps.stepsOf(copied).find((step) => step.key === "questions");
    assert.equal(questions.line, "5 questions");
    assert.equal(questions.detail, "5 questions. Read them through, then say they’re ready.");
  });

  test("places are done once people in a group is set, with no limit on places too", () => {
    const noLimit = viewWith({ places: null, peoplePerGroup: 6 });
    const places = steps.stepsOf(noLimit).find((step) => step.key === "places");
    assert.deepEqual([places.state, places.line, places.detail], ["done", "No limit, groups of up to 6", "No limit on places, up to 6 in a group. In person, with joining online allowed."]);
    assert.equal(statesOf(viewWith({ places: 20, peoplePerGroup: null })).places, "to-do");
    assert.equal(steps.stepsOf(viewWith()).find((step) => step.key === "places").line, "No places set yet");
  });

  test("an intake people join by invitation takes no applications: its dates wait for no application date", () => {
    const view = viewWith({ joinMode: "invitation", groupsOutOn: DATES.groupsOutOn, week1: DATES.week1, timeline: DATES.timeline });
    const dates = steps.stepsOf(view).find((step) => step.key === "dates");
    assert.deepEqual([dates.state, dates.line], ["done", "Week 1 from Mon 15 Feb"]);
    // By application, the same dates are not enough.
    assert.equal(statesOf({ ...view, joinMode: "form" }).dates, "to-do");
  });

  test("an intake people join by invitation needs no reviewer, and its questions and emails are optional", () => {
    const view = viewWith({ joinMode: "invitation", lead: { uid: "nadia", name: "Nadia" } });
    const states = statesOf(view);
    assert.deepEqual([states.who, states.questions, states.emails], ["done", "optional", "optional"]);
    assert.deepEqual(steps.waitingToOpen(view), []);
  });

  test("what opening waits for is said the same by the server, everything in one sentence", () => {
    // CHANGED ON PURPOSE: the decisions-by date joins what opening waits for, on both sides, in the apply-by date's form.
    const nothing = { applyBy: null, resultsBy: null, confirmationTested: false, reviewerUids: [], questionsChecked: false, startedFrom: false, datesChecked: false, first: true };
    const all =
      "4 steps to do before you can open applications. Dates: set the apply-by and decisions-by dates. Who: choose at least one reviewer. " +
      "Questions: say they’re ready. Emails: test the confirmation email.";
    assert.equal(write.openingWaitsFor(nothing), all);
    // The foot lists the same, in the same order, from the same list.
    assert.equal(steps.waitingSentence(steps.waitingToOpen(viewWith())), all);
    const set = { ...nothing, applyBy: new Date(DATES.applyBy), resultsBy: DATES.resultsBy, confirmationTested: true, reviewerUids: ["lloyd"], questionsChecked: true };
    assert.equal(write.openingWaitsFor(set), null);
    // Each of the two dates alone, in the form the list uses for the apply-by date.
    assert.equal(write.openingWaitsFor({ ...set, resultsBy: null }), "1 step to do before you can open applications. Dates: set the decisions-by date.");
    assert.equal(write.openingWaitsFor({ ...set, applyBy: null }), "1 step to do before you can open applications. Dates: set the apply-by date.");
    assert.equal(steps.waitingSentence(steps.waitingToOpen(viewWith({ resultsBy: DATES.resultsBy }))), write.openingWaitsFor({ ...nothing, resultsBy: DATES.resultsBy }));
    assert.equal(steps.waitingSentence(steps.waitingToOpen(viewWith({ applyBy: DATES.applyBy }))), write.openingWaitsFor({ ...nothing, applyBy: new Date(DATES.applyBy) }));
    // A copy's dates were moved by arithmetic: a first opening waits for somebody to say they are right.
    assert.equal(write.openingWaitsFor({ ...set, startedFrom: true }), "1 step to do before you can open applications. Dates: check these are right.");
    assert.equal(write.openingWaitsFor({ ...set, startedFrom: true, datesChecked: true }), null);
    assert.deepEqual(
      steps.waitingToOpen(viewWith({ ...DATES, startedFrom: { termLabel: "Autumn 2026", weeks: 2 }, reviewers: [{ uid: "lloyd" }], checked: { dates: false, questions: true }, confirmation: "fresh" })).map((item) => item.key),
      ["dates"],
    );
    // Opened before: only an apply-by date and the confirmation test are asked again.
    assert.equal(write.openingWaitsFor({ ...nothing, startedFrom: true, first: false }), "2 steps to do before you can open applications. Dates: set the apply-by and decisions-by dates. Emails: test the confirmation email.");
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
    // CHANGED ON PURPOSE: each refusal names everything still missing, in one sentence, not a thing at a time.
    // CHANGED ON PURPOSE: the decisions-by date is waited for as the apply-by date is.
    let answer = await open();
    assert.deepEqual([answer.status, answer.body], [
      409,
      {
        error:
          "4 steps to do before you can open applications. Dates: set the apply-by and decisions-by dates. Who: choose at least one reviewer. " +
          "Questions: say they’re ready. Emails: test the confirmation email.",
      },
    ]);
    assert.equal((await put("zach", { applyBy: DATES.applyBy })).status, 200);
    answer = await open();
    assert.deepEqual([answer.status, answer.body], [
      409,
      {
        error:
          "4 steps to do before you can open applications. Dates: set the decisions-by date. Who: choose at least one reviewer. " +
          "Questions: say they’re ready. Emails: test the confirmation email.",
      },
    ]);
    assert.equal((await put("zach", { resultsBy: DATES.resultsBy })).status, 200);
    answer = await open();
    assert.deepEqual([answer.status, answer.body], [
      409,
      { error: "3 steps to do before you can open applications. Who: choose at least one reviewer. Questions: say they’re ready. Emails: test the confirmation email." },
    ]);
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

  test("the dates of an intake whose weeks are only on its run's plan: the first save stores them, and the step reads Done", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.opensAt`]: new Date(DATES.opensAt),
      [`programmes.${INTAKE_TWO}.applyBy`]: new Date(DATES.applyBy),
      [`programmes.${INTAKE_TWO}.resultsBy`]: DATES.resultsBy,
      [`programmes.${INTAKE_TWO}.week1`]: DATES.week1,
    });
    // Four weeks on the run's plan (set on the Weeks tab), none on the intake's own timeline.
    world.db.poke(`courseRuns/${RUN_TWO}`, {
      groupsGoOutOn: DATES.groupsOutOn,
      startDate: DATES.week1,
      weekPlan: [1, 2, 3, 4].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
    });
    let view = propsOf(await draw("nadia")).view;
    assert.deepEqual(view.timeline, { phases: [], weeks: [] });
    assert.equal(statesOf(view).dates, "to-do");
    // The form shows the plan's four weeks as one part; saved as it stands, they are stored.
    const form = datesForm.datesFormOf(view);
    assert.deepEqual(form.parts.map((part) => part.weeks), [4]);
    const built = datesForm.datesBody(form, datesForm.datesFormOf(view), view.timeline, view.week1Fixed, view.plan);
    assert.equal(built.ok, true);
    assert.equal(built.body.writeWeekPlan, true, "the weeks are sent although nothing in the form changed");
    const saved = await put("nadia", built.body);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    view = propsOf(await draw("nadia")).view;
    assert.equal(view.timeline.weeks.filter((week) => week.number >= 1).length, 4);
    assert.equal(statesOf(view).dates, "done");
    // The run's plan is as it was: the same four weeks.
    assert.deepEqual(world.db.read(`courseRuns/${RUN_TWO}`).weekPlan.map((slot) => slot.weekNumber), [1, 2, 3, 4]);
    // Saved again unchanged, the weeks are no longer sent.
    const again = datesForm.datesBody(datesForm.datesFormOf(view), datesForm.datesFormOf(view), view.timeline, view.week1Fixed, view.plan);
    assert.equal(again.body.timeline, undefined);
  });

  test("the dates of an intake whose weeks came from its course page: the first save writes the run's plan, through its own judgement, and the step reads Done", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.opensAt`]: new Date(DATES.opensAt),
      [`programmes.${INTAKE_TWO}.applyBy`]: new Date(DATES.applyBy),
      [`programmes.${INTAKE_TWO}.resultsBy`]: DATES.resultsBy,
      [`programmes.${INTAKE_TWO}.week1`]: DATES.week1,
    });
    world.db.poke(`courseRuns/${RUN_TWO}`, { groupsGoOutOn: DATES.groupsOutOn, startDate: DATES.week1 });
    // The timeline adding the course wrote from its page's three weekly themes; the run's plan is still empty.
    const themes = [1, 2, 3].map((weekNumber) => ({ weekNumber, title: `Theme ${weekNumber}`, blurb: "" }));
    world.db.poke(settingsPath(INTAKE_TWO), { timeline: write.timelineFromThemes("Alignment Research", { weeklyThemes: themes }) });
    assert.deepEqual(world.db.read(`courseRuns/${RUN_TWO}`).weekPlan, []);
    let view = propsOf(await draw("nadia")).view;
    const form = datesForm.datesFormOf(view);
    assert.deepEqual(form.parts.map((part) => part.weeks), [3], "the form shows the stored weeks, unchanged");
    const built = datesForm.datesBody(form, form, view.timeline, view.week1Fixed, view.groupsOut ? null : view.plan);
    assert.equal(built.body.writeWeekPlan, true, "the weeks are sent although they equal what is stored");
    const saved = await put("nadia", built.body);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(world.db.read(`courseRuns/${RUN_TWO}`).weekPlan.map((slot) => slot.weekId), ["w01", "w02", "w03"]);
    view = propsOf(await draw("nadia")).view;
    assert.equal(statesOf(view).dates, "done");
    // A plan with weeks of another count is never written merely for that: weeks nobody touched stay.
    const two = { kind: "week" };
    const plan = [1, 2, 3, 4, 5].map((weekNumber) => ({ ...two, weekNumber }));
    assert.equal(datesForm.datesBody(form, form, view.timeline, view.week1Fixed, plan).body.writeWeekPlan, undefined);
    // Nor once its groups have gone out (the page hands no plan then), nor with no run.
    assert.equal(datesForm.datesBody(form, form, view.timeline, view.week1Fixed, null).body.writeWeekPlan, undefined);
  });

  test("a copy's first opening also waits for its dates to be said right; an intake set up from nothing is never asked", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.applyBy`]: new Date(DATES.applyBy),
      // CHANGED ON PURPOSE: opening waits for the decisions-by date too.
      [`programmes.${INTAKE_TWO}.resultsBy`]: DATES.resultsBy,
      [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"],
    });
    plantTest();
    world.db.poke(settingsPath(INTAKE_TWO), { "checked.questions": { byUid: "nadia", at: NOW } });
    // Not started from another: nothing more is asked, and it opens.
    assert.equal((await put("zach", { applications: "open" })).status, 200);
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.applyBy`]: new Date(DATES.applyBy),
      // CHANGED ON PURPOSE: opening waits for the decisions-by date too.
      [`programmes.${INTAKE_TWO}.resultsBy`]: DATES.resultsBy,
      [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"],
    });
    plantTest();
    world.db.poke(settingsPath(INTAKE_TWO), {
      "checked.questions": { byUid: "nadia", at: NOW },
      startedFrom: { termId: EARLIER, intakeId: EARLIER_INTAKE, at: NOW, byUid: "zach" },
    });
    const refused = await put("zach", { applications: "open" });
    assert.deepEqual([refused.status, refused.body], [409, { error: "1 step to do before you can open applications. Dates: check these are right." }]);
    assert.equal(entryOf().applications, "draft");
    // The lead says the dates are right; then it opens.
    assert.equal((await put("nadia", { checked: { dates: true } })).status, 200);
    assert.equal((await put("zach", { applications: "open" })).status, 200);
  });

  test("a copy open now, with nothing said right and nobody reviewing, is never closed or refused by any of it", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.reviewerUids`]: [] });
    world.db.poke(settingsPath(INTAKE), { startedFrom: { termId: EARLIER, intakeId: EARLIER_INTAKE, at: NOW, byUid: "zach" } });
    assert.equal(entryOf(INTAKE).applications, "open");
    assert.equal((await put("tess", { places: 31 }, {}, INTAKE)).status, 200);
    assert.equal((await put("zach", { applications: "open", places: 32 }, {}, INTAKE)).status, 200);
    assert.equal(entryOf(INTAKE).applications, "open");
    // Closed and opened again: a copy is not asked for its dates then either.
    assert.equal((await put("zach", { applications: "closed" }, {}, INTAKE)).status, 200);
    plantTest(INTAKE);
    const again = await put("zach", { applications: "open" }, {}, INTAKE);
    assert.equal(again.status, 200, JSON.stringify(again.body));
  });
});

// ---------------------------------------------------------------------------
// 3. Start from the last term
// ---------------------------------------------------------------------------

describe("3. start from the course's intake on an earlier term", () => {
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
    // CHANGED ON PURPOSE: no reviewer is copied, so the answer counts none; it says how many weeks the plan copied has.
    assert.deepEqual(answer.body, { termLabel: "Autumn 2026", weeks: 3, sessions: true });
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

  test("the places, joining and the plan of weeks come too; nothing about a person and no tested email; dates and questions are left to do", async () => {
    fresh({ earlier: true });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.leadUid`]: null });
    const termBefore = world.db.read(`admissionRounds/${TERM}`);
    assert.equal((await start("zach")).status, 200);
    const entry = entryOf();
    const settings = settingsOf();
    assert.equal(entry.places, 18);
    assert.equal(entry.joinMode, "form");
    // CHANGED ON PURPOSE: reviewers are not copied. Nobody is named on the intake or the term by it.
    assert.deepEqual(entry.reviewerUids, [], "no reviewer is copied");
    assert.equal(entry.leadUid, null, "an admin names the lead");
    assert.deepEqual(world.db.read(`admissionRounds/${TERM}`).reviewerUids, termBefore.reviewerUids, "the term names nobody new");
    assert.equal(settings.peoplePerGroup, 7);
    assert.equal(settings.sessionsMode, "in-person");
    assert.deepEqual(settings.timeline.phases.map((phase) => [phase.id, phase.sessions ?? "weekly"]), [["reading", "weekly"], ["building", "none"]]);
    assert.deepEqual(world.db.read(`courseRuns/${RUN_TWO}`).weekPlan.map((slot) => `${slot.weekNumber}${slot.sessions === "none" ? "-" : ""}`), ["1", "2", "3-"]);
    assert.equal(settings.emailTests?.confirmation, undefined, "tested emails are tested again");
    assert.equal(settings.startedFrom.termId, EARLIER);
    assert.equal(settings.startedFrom.byUid, "zach");
    // CHANGED ON PURPOSE: only the dates' mark is cleared; no questions are copied, so their mark is left alone.
    assert.deepEqual(settings.checked, { dates: null });
    assert.deepEqual(world.mail, []);
  });

  test("the questions said to be ready stay so: Start from copies no questions", async () => {
    fresh({ earlier: true });
    world.db.poke(settingsPath(INTAKE_TWO), { checked: { questions: { byUid: "nadia", at: NOW } } });
    assert.equal(propsOf(await draw("zach")).view.lastTerm?.termLabel, "Autumn 2026", "still offered: the mark is nothing it fills");
    assert.equal((await start("zach")).status, 200);
    assert.equal(settingsOf().checked.questions.byUid, "nadia");
    assert.equal(settingsOf().checked.dates, null);
    assert.equal(statesOf(propsOf(await draw("zach")).view).questions, "done");
  });

  test("its words say only what it copied: the plan of weeks only when the earlier intake had one, where sessions are held only when it came, and no reviewers", async () => {
    // CHANGED ON PURPOSE: where sessions are held is named, as it is copied.
    const MOVED = " The dates moved to Spring 2027, each on the same weekday, so check them. Reviewers and tested emails aren’t copied.";
    assert.equal(
      model.startedFromWords("Spring 2027", { weeks: 3, sessions: true }),
      `Copied: the plan of the 3 weeks, the places and group size, where sessions are held, and how people join.${MOVED}`,
    );
    assert.equal(
      model.startedFromWords("Spring 2027", { weeks: null, sessions: true }),
      `Copied: the places and group size, where sessions are held, and how people join.${MOVED}`,
    );
    assert.equal(model.startedFromWords("Spring 2027", { weeks: null, sessions: false }), `Copied: the places and how people join.${MOVED}`);
    assert.equal(model.startedFromWords("Spring 2027", { weeks: 1, sessions: true }).slice(0, 34), "Copied: the plan of the one week, ");
    assert.equal(
      model.startFromWords("Autumn 2026", "Spring 2027", { weeks: 3, sessions: true }),
      "Fills the dates, the plan of the 3 weeks, the places and group size, where sessions are held, and how people join from Autumn 2026, " +
        "with the dates moved to Spring 2027. Reviewers and tested emails aren’t copied. Nobody is emailed.",
    );
    // An earlier intake with no weeks: none are written, and the words name none.
    fresh({ earlier: true });
    world.db.poke(`intakeSettings/${EARLIER}__${EARLIER_INTAKE}`, { timeline: { phases: [], weeks: [] } });
    const answer = await start("zach");
    assert.deepEqual([answer.status, answer.body], [200, { termLabel: "Autumn 2026", weeks: null, sessions: true }]);
    assert.deepEqual(world.db.read(`courseRuns/${RUN_TWO}`).weekPlan, []);
    const drawn = await draw("zach");
    assert.deepEqual(propsOf(drawn).view.startedFrom, { termLabel: "Autumn 2026", weeks: null, sessions: true });
    assert.match(drawn.text, /Copied: the places and group size, where sessions are held, and how people join\./);
    assert.doesNotMatch(drawn.text, /reviewers who still stand|questions from/);
  });

  test("refused, changing nothing, once applications have opened, once it has been started, and for a course that has run on no earlier term", async () => {
    fresh({ earlier: true });
    assert.equal((await start("zach")).status, 200);
    const twice = await start("zach");
    assert.deepEqual([twice.status, twice.body], [409, { error: startFrom.ALREADY_STARTED }]);
    fresh({ earlier: true });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.applications`]: "closed" });
    const before = w.everything();
    const opened = await start("zach");
    assert.deepEqual([opened.status, opened.body], [409, { error: startFrom.ALREADY_OPENED }]);
    assert.equal(w.everything(), before);
    fresh();
    const nowhere = await start("zach");
    assert.deepEqual([nowhere.status, nowhere.body], [409, { error: startFrom.NO_LAST_INTAKE }]);
  });

  test("never over anything already set: one date, places, group size, sessions, invitation or weeks of its own refuses it, and nothing changes", async () => {
    const SET = [
      ["one date", () => world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.resultsBy`]: "2027-02-04" })],
      ["the day groups go out", () => world.db.poke(`courseRuns/${RUN_TWO}`, { groupsGoOutOn: "2027-02-09" })],
      ["places", () => world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.places`]: 12 })],
      ["people in a group", () => world.db.poke(settingsPath(INTAKE_TWO), { peoplePerGroup: 5 })],
      ["where sessions are held", () => world.db.poke(settingsPath(INTAKE_TWO), { sessionsMode: "online" })],
      ["joining by invitation", () => world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" })],
      ["a week plan on its run", () => world.db.poke(`courseRuns/${RUN_TWO}`, { weekPlan: [{ kind: "week", weekNumber: 1, weekId: "w01" }] })],
      [
        "weeks of its own",
        () => world.db.poke(settingsPath(INTAKE_TWO), { timeline: { phases: [{ id: "own", name: "Our weeks", colour: "programme" }], weeks: [{ number: 1, title: "", phaseId: "own", summary: "" }] } }),
      ],
    ];
    for (const [what, plant] of SET) {
      fresh({ earlier: true });
      plant();
      const drawn = await draw("zach");
      assert.equal(propsOf(drawn).view.lastTerm, null, `${what}: Start from is drawn`);
      assert.doesNotMatch(drawn.text, /Start from Autumn 2026/, what);
      const before = w.everything();
      const refused = await start("zach");
      assert.deepEqual([refused.status, refused.body], [409, { error: startFrom.ALREADY_SET }], what);
      assert.equal(w.everything(), before, `${what}: something changed`);
    }
  });

  test("the weeks a new intake starts with, copied from the course's page, are not weeks of its own", async () => {
    fresh({ earlier: true });
    // The course's page has two weekly themes, and the intake's timeline is still exactly what adding the course made of them.
    world.db.seed(`coursePages/${COURSE_TWO}`, {
      weeklyThemes: [
        { weekNumber: 1, title: "Foundations", blurb: "Where the field stands." },
        { weekNumber: 2, title: "Methods", blurb: "How the work is done." },
      ],
    });
    world.db.poke(settingsPath(INTAKE_TWO), { timeline: write.timelineFromThemes("Alignment Research", world.db.read(`coursePages/${COURSE_TWO}`)) });
    assert.deepEqual(propsOf(await draw("zach")).view.lastTerm, { termLabel: "Autumn 2026", weeks: 3, sessions: true });
    assert.equal((await start("zach")).status, 200);
    assert.deepEqual(settingsOf().timeline.phases.map((phase) => phase.id), ["reading", "building"]);
    // Changed by hand, the same weeks are the intake's own.
    fresh({ earlier: true });
    world.db.seed(`coursePages/${COURSE_TWO}`, { weeklyThemes: [{ weekNumber: 1, title: "Foundations", blurb: "Where the field stands." }] });
    const own = write.timelineFromThemes("Alignment Research", world.db.read(`coursePages/${COURSE_TWO}`));
    own.weeks[0].title = "Foundations, by hand";
    world.db.poke(settingsPath(INTAKE_TWO), { timeline: own });
    assert.deepEqual((await start("zach")).body, { error: startFrom.ALREADY_SET });
  });

  test("a course's title longer than a part's name: the part is named at its last whole word, and the weeks an intake made before was given are still not its own", async () => {
    const TITLE = "Governance and Macrostrategy Research Incubator";
    const page = { weeklyThemes: [{ weekNumber: 1, title: "Foundations", blurb: "Where the field stands." }] };
    // A new intake's part: cut at the last whole word that fits, never inside one.
    const now = write.timelineFromThemes(TITLE, page);
    assert.equal(now.phases[0].name, "Governance and Macrostrategy Research");
    // An intake made before was given the title cut at the limit, wherever that fell.
    const before = write.timelineFromThemes(TITLE, page);
    before.phases[0].name = TITLE.slice(0, 40);
    assert.equal(before.phases[0].name, "Governance and Macrostrategy Research In");
    for (const timeline of [now, before]) {
      fresh({ earlier: true });
      world.db.poke(`courses/${COURSE_TWO}`, { title: TITLE });
      world.db.seed(`coursePages/${COURSE_TWO}`, page);
      world.db.poke(settingsPath(INTAKE_TWO), { timeline });
      assert.equal((await start("zach")).status, 200, timeline.phases[0].name);
    }
    // Renamed by hand, the same weeks are the intake's own.
    fresh({ earlier: true });
    world.db.poke(`courses/${COURSE_TWO}`, { title: TITLE });
    world.db.seed(`coursePages/${COURSE_TWO}`, page);
    world.db.poke(settingsPath(INTAKE_TWO), { timeline: { ...now, phases: [{ ...now.phases[0], name: "Research" }] } });
    assert.deepEqual((await start("zach")).body, { error: startFrom.ALREADY_SET });
  });

  test("asked of what the writing transaction reads: a date set after the press was read is never overwritten", async () => {
    fresh({ earlier: true });
    const real = world.db.runTransaction;
    let raced = false;
    world.db.runTransaction = async function (fn) {
      // Somebody else saves a date between Start from reading the intake and writing it.
      if (!raced) {
        raced = true;
        world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.resultsBy`]: "2027-02-03" });
      }
      return real.call(this, fn);
    };
    try {
      const runBefore = JSON.stringify(world.db.read(`courseRuns/${RUN_TWO}`));
      const settingsBefore = JSON.stringify(settingsOf());
      const refused = await start("zach");
      assert.deepEqual([refused.status, refused.body], [409, { error: startFrom.ALREADY_SET }]);
      // The date saved in between stands, and nothing of Start from was written.
      assert.equal(entryOf().resultsBy, "2027-02-03");
      assert.deepEqual([entryOf().opensAt, entryOf().applyBy, entryOf().places], [null, null, null]);
      assert.equal(JSON.stringify(world.db.read(`courseRuns/${RUN_TWO}`)), runBefore);
      assert.equal(JSON.stringify(settingsOf()), settingsBefore);
    } finally {
      world.db.runTransaction = real;
    }
  });

  test("the source is the latest intake of the course on an earlier per-course term: never a later term, one taken off, or a combined form", async () => {
    // A later term with the course on it is not a source.
    fresh({ earlier: true });
    world.db.seed(`admissionRounds/${LATER}`, laterTerm());
    assert.deepEqual((await start("zach")).body, { termLabel: "Autumn 2026", weeks: 3, sessions: true });
    // The earlier intake taken off its term holds nothing to start from.
    fresh({ earlier: true });
    world.db.poke(`admissionRounds/${EARLIER}`, { [`programmes.${EARLIER_INTAKE}.closed`]: true });
    const takenOff = await start("zach");
    assert.deepEqual([takenOff.status, takenOff.body], [409, { error: startFrom.NO_LAST_INTAKE }]);
    // Of two earlier terms, the one that began last.
    fresh({ earlier: true });
    world.db.seed(`admissionRounds/${OLDER}`, olderTerm());
    assert.deepEqual((await start("zach")).body, { termLabel: "Autumn 2026", weeks: 3, sessions: true });
    // A course whose only earlier term is a combined form: not drawn, refused, nothing changed.
    fresh({ combined: true });
    const drawn = await draw("zach");
    assert.equal(propsOf(drawn).view.lastTerm, null);
    assert.doesNotMatch(drawn.text, /Start from/);
    const before = w.everything();
    const combined = await start("zach");
    assert.deepEqual([combined.status, combined.body], [409, { error: startFrom.NO_LAST_INTAKE }]);
    assert.equal(w.everything(), before);
    // Picked by the pure reading the page and the route share.
    const read = (id, startsOn, over = {}) => ({ kind: "per-course", term: { round: { id, createdAt: null }, startsOn, programmeIds: ["i"], programmes: { i: { courseId: "c", closed: false, ...over } } } });
    const reads = [read("a", "2026-01-05"), read("b", "2026-09-21"), read("c", "2027-04-19"), read("d", "2026-10-01", { closed: true }), read("here", "2027-01-25")];
    assert.deepEqual(startFrom.earlierIntakeOf(reads, "c", "here", "2027-01-25"), { termId: "b", intakeId: "i" });
    assert.equal(startFrom.earlierIntakeOf([{ kind: "legacy", form: {} }], "c", "here", "2027-01-25"), null);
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
    // CHANGED ON PURPOSE: it also says how many weeks the plan it would copy has.
    assert.deepEqual(props.view.lastTerm, { termLabel: "Autumn 2026", weeks: 3, sessions: true });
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

  test("the Dates step as the intake's lead shows a date that is an admin's read only, and says so; an admin's is editable", async () => {
    fresh();
    // Spring's first intake is switched open and its opening day has passed: that day is an admin's now.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.opensAt`]: new Date("2026-12-01T09:00:00Z") });
    const lead = await draw("tess", on(INTAKE), { step: "dates" });
    assert.equal(propsOf(lead).view.reader, "lead");
    assert.match(lead.html, /<input[^>]*id="new-intake-dates-opens"[^>]*disabled=""/);
    assert.match(lead.text, /Applications opened/);
    assert.match(lead.text, /Only an admin changes this\./);
    assert.doesNotMatch(lead.html, /<input[^>]*id="new-intake-dates-apply-by"[^>]*disabled=""/, "the lead's own dates stay the lead's");
    const admin = await draw("zach", on(INTAKE), { step: "dates" });
    assert.match(admin.html, /<input[^>]*id="new-intake-dates-opens"/);
    assert.doesNotMatch(admin.html, /<input[^>]*id="new-intake-dates-opens"[^>]*disabled=""/);
    assert.doesNotMatch(admin.text, /Only an admin changes this/);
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
      // CHANGED ON PURPOSE: opening waits for the decisions-by date too.
      [`programmes.${INTAKE_TWO}.resultsBy`]: "2027-02-04",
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

  test("once nothing waits, the foot says what opening does in a sentence of its own: to an admin with the way to open them, to the lead who opens them", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.applyBy`]: new Date("2027-01-29T17:00:00Z"),
      // CHANGED ON PURPOSE: opening waits for the decisions-by date too.
      [`programmes.${INTAKE_TWO}.resultsBy`]: "2027-02-04",
      [`programmes.${INTAKE_TWO}.opensAt`]: new Date("2027-01-04T09:00:00Z"),
      [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"],
    });
    plantTest();
    world.db.poke(settingsPath(INTAKE_TWO), { "checked.questions": { byUid: "nadia", at: NOW } });
    const admin = await drawHome("zach");
    assert.deepEqual(homeOf(admin).setUp.foot, {
      title: "Open applications",
      waiting: [],
      lines: ["Once you open applications, people can apply from Mon 4 Jan, 9am. Nobody is emailed."],
      openLink: true,
    });
    assert.doesNotMatch(admin.text, /After that/, "nothing comes before it to follow");
    const lead = await drawHome("nadia");
    assert.deepEqual(homeOf(lead).setUp.foot.lines, ["Only an admin opens applications.", "After that, people can apply from Mon 4 Jan, 9am. Nobody is emailed."]);
    assert.equal(homeOf(lead).setUp.foot.openLink, false);
    assert.match(lead.text, /Only an admin opens applications\. *After that, people can apply from Mon 4 Jan, 9am\./);
    // With steps still to do the lead is told the same, after the list, as the guided page tells them.
    fresh();
    const waitingLead = homeOf(await drawHome("nadia")).setUp.foot;
    assert.equal(waitingLead.title, "4 steps to do before you can open applications");
    assert.deepEqual(waitingLead.lines[0], "Only an admin opens applications.");
  });

  test("the sentence under the line says how far setting up has come, then when applications open", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.opensAt`]: new Date("2027-01-04T09:00:00Z") });
    for (const who of ["zach", "nadia"]) {
      const home = homeOf(await drawHome(who));
      const counted = home.setUp.done;
      const left = home.setUp.steps.filter((step) => step.state === "to-do").length;
      assert.deepEqual(home.sentence, {
        lead: "Setting up.",
        rest: `${counted.done} of ${counted.of} steps are done and ${left} are left to do. Applications open on Mon 4 Jan.`,
      }, who);
    }
    const stands = await lib("applications", "intakes", "stands.ts");
    assert.equal(stands.stepsLeftWords(8, 8, 0), "8 of 8 steps are done and none are left to do.");
    assert.equal(stands.stepsLeftWords(7, 8, 1), "7 of 8 steps are done and 1 is left to do.");
  });

  test("switched on to open later: the head, the pill, the guided page, Settings and the home all say not open yet, and when", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.opensAt`]: new Date("2027-01-04T09:00:00Z") });
    const sentence = "Not open yet. They open on Mon 4 Jan, 9am.";
    // The guided page: its pill and its foot.
    const guided = await draw("zach", on(INTAKE));
    assert.match(guided.html, /Not open yet<\/span>/);
    assert.ok(guided.text.includes(sentence));
    assert.doesNotMatch(guided.text, /Applications have been opened/);
    // Settings offers nothing to press while the day is ahead, so neither page says they are opened and closed there.
    assert.doesNotMatch(guided.text, /opened and closed again on Settings/);
    // The home: its foot says the same, and offers no opening.
    const home = await w.draw(HomePage, "zach", on(INTAKE));
    assert.deepEqual(homeOf(home).setUp.foot, { title: null, waiting: [], lines: [sentence], openLink: false });
    assert.doesNotMatch(home.text, /opened and closed again on Settings/);
    // The head over the intake's pages, and Settings' own row.
    assert.equal(model.applicationsRow(propsOf(guided).view, NOW).sentence, sentence);
    assert.equal(model.applicationsRow(propsOf(guided).view, NOW).button, null);
    assert.equal(model.switchedOnWords(propsOf(guided).view, NOW), sentence);
    // Once open, the guided page says they have been opened.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.opensAt`]: new Date("2026-12-01T09:00:00Z") });
    assert.match((await draw("zach", on(INTAKE))).text, /Applications have been opened\. They are opened and closed again on Settings\./);
  });

  test("on a phone each step's Open is a touch target both ways, 44 by 44 however short its word", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(process.cwd(), "src", "features", "applications", "intakeSetUp", "setUp.module.css"), "utf8");
    const phone = css.slice(css.indexOf("@media (max-width: 48rem)"));
    const rule = phone.slice(phone.indexOf(".checkRow > .textLink {"), phone.indexOf("}", phone.indexOf(".checkRow > .textLink {")));
    assert.match(rule, /min-width: 2\.75rem;/);
    assert.match(css.slice(css.indexOf(".textLink {"), css.indexOf("}", css.indexOf(".textLink {"))), /min-height: 2\.75rem;/);
    // Each step's Open is the link the rule names, a child of its row.
    fresh();
    assert.match((await drawHome("zach")).html, /<li class="checkRow">(?:(?!<\/li>).)*<a href="[^"]+" class="textLink" aria-label="Open: [^"]+">Open<\/a><\/li>/s);
  });

  test("what applicants will see says there is no limit when no number of places is set and people in a group is", async () => {
    fresh();
    world.db.poke(settingsPath(INTAKE_TWO), { peoplePerGroup: 6 });
    const home = homeOf(await drawHome("zach"));
    assert.equal(home.setUp.applicants.find((row) => row.label === "Places").value, "No limit");
    assert.equal(home.setUp.steps.find((step) => step.key === "places").line, "No limit, groups of up to 6");
    // With neither said, it is not set.
    fresh();
    assert.equal(homeOf(await drawHome("zach")).setUp.applicants.find((row) => row.label === "Places").value, "Not set");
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
