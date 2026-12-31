/**
 * WHO READS WHAT, DRAWN, ON AN INTAKE'S RUN: every line on a member's and a
 * facilitator's own pages that says who reads somebody's work, as the page
 * draws it, for a course in a term whose courses take their own applications.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The pages are drawn as the browser draws them, from the routes' own answers:
 * a week's page (`WeekView`, from the run's overview), the same week in "See
 * it as" for a participant (the page the Weeks tab's "See it as" opens, in
 * the first group to start), the facilitator's group page, the page of one
 * question across the group, and Start here. So a line that stopped reading the lead
 * from where it reads it now fails here, whichever page it is on.
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: the AGI Strategy intake of
 * Spring 2027 names the AGI course's Spring run, Tess leads it; the term's
 * other intake is Nadia's. Spring Tuesdays (Fern facilitates; Mo told) and
 * Spring Thursdays (Kai facilitates). Kai also takes part in Spring
 * Tuesdays, so Kai's own week reads as a facilitator's own work. Week 1 of
 * the Spring run is the synthetic block week (fill-in boxes, reflections,
 * sources, a written answer); week 2 is the week in sections (a task closed
 * by a link and a short answer). The other intake's run has one group,
 * Alignment Wednesdays, which Ines facilitates, with Bea told.
 *
 * Held:
 *
 *  1. Every line names Tess, in the words a combined form's course uses.
 *  2. A run the term's OTHER intake names names Nadia on every line, and
 *     never Tess.
 *  3. An intake with no lead, whose lead's account is gone, or whose lead's
 *     account has no first name, draws every line with nobody named, in the
 *     no-lead sentences of the words files, and reads cleanly: no empty name,
 *     no "undefined", no doubled comma, no "and and".
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COURSE_TWO, INTAKE, RUN_TWO, SPRING, TERM, TUESDAYS, findElements, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeekBlocksPageWorld, textOf } from "./lib/weekBlocksPageWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { groupDoc } from "./lib/handoverWorld.mjs";

/** Mon 8 Feb 2027, noon: the Spring run's first week, before its first session. */
const MONDAY = new Date("2027-02-08T12:00:00Z");
/** Tue 9 Feb 2027, 7:30pm: Spring Tuesdays' first session. */
const DURING_TUESDAY = new Date("2027-02-09T19:30:00Z");
/** Wed 10 Feb 2027, 10am: week 2 is open for Spring Tuesdays. */
const WEDNESDAY = new Date("2027-02-10T10:00:00Z");
/** Wed 10 Feb 2027, 7:30pm: Alignment Wednesdays' first session. */
const DURING_WEDNESDAY = new Date("2027-02-10T19:30:00Z");

mock.timers.enable({ apis: ["Date"], now: MONDAY });

const w = await makeWeekBlocksPageWorld("__intakeWhoReads");
const { world, call, loadTs, sessionOf, ui, components } = w;
const PAGES = {
  week: (await loadTs(join("app", "(app)", "learn", "[runId]", "weeks", "[n]", "page.tsx"))).default,
  group: (await loadTs(join("app", "(app)", "learn", "[runId]", "group", "[groupId]", "page.tsx"))).default,
  question: (await loadTs(join("app", "(app)", "learn", "[runId]", "group", "[groupId]", "question", "page.tsx"))).default,
  startHere: (await loadTs(join("app", "(app)", "learn", "[runId]", "start-here", "page.tsx"))).default,
};
const SeeAsWeekPage = (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "weeks", "[n]", "page.tsx"))).default;
const { normalizeCourseWeek } = await loadTs(join("lib", "firestore", "courses.ts"));
const memberWords = await loadTs(join("lib", "courses", "memberPageWords.ts"));
const fillInWords = await loadTs(join("lib", "courses", "fillInWords.ts"));
const handInWords = await loadTs(join("lib", "courses", "handIns", "words.ts"));
const weekWorkWords = await loadTs(join("lib", "courses", "weekWork", "words.ts"));
const writtenAnswerWords = await loadTs(join("lib", "courses", "writtenAnswerWords.ts"));
const sharedNotesWords = await loadTs(join("lib", "courses", "sharedNotes", "words.ts"));
const facilitatorPageWords = await loadTs(join("lib", "courses", "facilitatorPageWords.ts"));
const facilitatorWeekWords = await loadTs(join("lib", "courses", "facilitatorWeek", "words.ts"));
const guideWords = await loadTs(join("lib", "courses", "guide", "words.ts"));
const drawWords = await loadTs(join("lib", "courses", "drawCard", "words.ts"));

/** The term's other intake's run: one group, Wednesdays at 6pm. */
const WEDNESDAYS = "alignment-spring-2027-wednesdays__grp00012";

/**
 * Spring's first weeks, both intakes' runs taking applications, their weeks written as blocks and marked ready.
 * CHANGED ON PURPOSE: on a course of a per-course term a week opens to people taking part once it is marked ready.
 */
function whoReadsSeed() {
  const seed = intakeHubSeed();
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], status: "applications-open" };
  seed[`courseRuns/${SPRING}/weeks/w01`] = { ...syntheticWeekDoc({ weekNumber: 1 }), ready: true };
  // Week 2: week 1's blocks, with the section of the week in sections that holds its tasks after them.
  const tasks = sectionedWeekBlocks().filter((block) => block.type === "part" && block.blocks.some((child) => child.type === "task"));
  seed[`courseRuns/${SPRING}/weeks/w02`] = { ...syntheticWeekDoc({ weekNumber: 2, title: "Week two with tasks", blocks: [...syntheticWeekDoc().blocks, ...tasks] }), ready: true };
  // Kai facilitates Spring Thursdays and takes part in Spring Tuesdays, told their group.
  seed[`courseEnrolments/${SPRING}__kai`] = { ...seed[`courseEnrolments/${SPRING}__mo`], uid: "kai" };
  // The term's other intake's run, with a group, its facilitator and somebody told.
  seed[`courseRuns/${RUN_TWO}`] = { ...seed[`courseRuns/${RUN_TWO}`], status: "applications-open" };
  seed[`courseRuns/${RUN_TWO}/weeks/w01`] = { ...syntheticWeekDoc({ weekNumber: 1 }), ready: true };
  seed["users/ines"] = account("ines", "Ines Carvalho");
  seed["users/bea"] = account("bea", "Bea Lindqvist");
  seed[`courseGroups/${WEDNESDAYS}`] = groupDoc({
    runId: RUN_TWO,
    courseId: COURSE_TWO,
    name: "Alignment Wednesdays",
    facilitatorUids: ["ines"],
    session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 120, location: "Room A1", meetingUrl: null, notes: "" },
  });
  seed[`courseEnrolments/${RUN_TWO}__bea`] = { ...seed[`courseEnrolments/${SPRING}__mo`], runId: RUN_TWO, courseId: COURSE_TWO, uid: "bea", groupId: WEDNESDAYS };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(MONDAY.getTime());
  w.reset(whoReadsSeed());
});

/** A server page called as `who`: the element it hands back, never drawn. */
async function serverPage(who, Page, params, searchParams = {}) {
  world.user = sessionOf(who);
  world.course = true;
  try {
    return await Page({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) });
  } finally {
    world.course = false;
  }
}

/** A week's page as `who` reads it: the server shell's props, then `WeekView` drawn from the overview route's own answer. */
async function weekText(who, n, runId = SPRING) {
  const shell = await serverPage(who, PAGES.week, { runId, n: String(n) });
  assert.ok(shell?.props, `${who}: no week page for week ${n}`);
  const answer = await call(who, w.routes.overview.GET, { runId }, { course: true });
  assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
  ui.overview = answer.body;
  const id = `w0${n}`;
  ui.weekDocs = { [id]: normalizeCourseWeek(id, world.db.read(`courseRuns/${runId}/weeks/${id}`)) };
  ui.authUser = { uid: who };
  ui.roster = { group: null, facilitators: [], members: [], loading: false, error: null };
  ui.ownRows = new Map();
  ui.progress = new Map();
  return textOf(renderToStaticMarkup(createElement(components.WeekView, shell.props)));
}

/** The week in "See it as" for a participant, as an admin opens it from the Weeks tab, drawn. */
async function previewText(n, runId = SPRING) {
  const page = await serverPage("zach", SeeAsWeekPage, { runId, role: "participant", n: String(n) });
  assert.ok(page, "no page");
  return textOf(renderToStaticMarkup(page));
}

/** The group page's two lines and the page of one question's, as `facilitator` (and an admin) meet them during a session. */
async function facilitatorPages(facilitator, runId, groupId, during) {
  mock.timers.setTime(during.getTime());
  try {
    const group = await serverPage(facilitator, PAGES.group, { runId, groupId });
    const asFacilitator = await serverPage(facilitator, PAGES.question, { runId, groupId }, { week: "1", first: "reflection" });
    const asAdmin = await serverPage("zach", PAGES.question, { runId, groupId }, { week: "1", first: "reflection" });
    return {
      groupNotes: findElements(group, "GroupNotesCard")[0]?.props.whoLine ?? "",
      groupOwn: findElements(group, "ThisWeeksWork")[0]?.props.ownLine ?? "",
      readOut: asFacilitator?.props?.view?.readOut?.line ?? "",
      ownAnswers: asAdmin?.props?.view?.ownLine ?? "",
    };
  } finally {
    mock.timers.setTime(MONDAY.getTime());
  }
}

/**
 * Every page with a line that says who reads somebody's work, as each reader
 * meets it on the Spring run (or, with `other`, on the term's other intake's
 * run): its words, one string per page.
 */
async function everyPage({ other = false } = {}) {
  if (other) {
    const pages = {
      memberWeek: await weekText("bea", 1, RUN_TWO),
      preview: await previewText(1, RUN_TWO),
      startHere: (await serverPage("bea", PAGES.startHere, { runId: RUN_TWO }))?.props?.onThisSite ?? "",
      ...(await facilitatorPages("ines", RUN_TWO, WEDNESDAYS, DURING_WEDNESDAY)),
    };
    // Nobody on that run facilitates and takes part, so no facilitator's own answer is listed.
    delete pages.ownAnswers;
    return pages;
  }
  const pages = {
    memberWeek: await weekText("mo", 1),
    facilitatorWeek: await weekText("kai", 1),
    preview: await previewText(1),
    startHere: (await serverPage("mo", PAGES.startHere, { runId: SPRING }))?.props?.onThisSite ?? "",
    ...(await facilitatorPages("fern", SPRING, TUESDAYS, DURING_TUESDAY)),
  };
  mock.timers.setTime(WEDNESDAY.getTime());
  pages.memberTask = await weekText("mo", 2);
  pages.facilitatorTask = await weekText("kai", 2);
  mock.timers.setTime(MONDAY.getTime());
  return pages;
}

/** Each sentence is on its page, word for word. */
function holds(pages, expected) {
  for (const [page, sentences] of Object.entries(expected)) {
    assert.ok(page in pages, `no page called ${page}`);
    for (const sentence of sentences) assert.ok(pages[page].includes(sentence), `${page} does not say: ${sentence}\n${pages[page]}`);
  }
}

/** No line reads badly once a name is left out, and every page drew its lines. */
function readsCleanly(pages) {
  for (const [page, drawn] of Object.entries(pages)) {
    assert.ok(drawn.length > 0, `${page}: nothing drawn`);
    // CHANGED ON PURPOSE: a week stored with its own This week is drawn as it always was, with "On this page",
    // whose rows tell a screen reader a section's state after its name (", Not done yet", ", Done"). Flattened,
    // that reads " , ": a section's state, not a line about who reads. Only that exact mark is set aside.
    const text = drawn.replace(/ , (?:Not done yet|Done)(?= |$)/g, "");
    for (const bad of ["undefined", "null", " , ", ",,", ", ,", " and and ", ", and admins", ", and the admins", "Only  ", "  and admins"]) {
      assert.ok(!text.includes(bad), `${page} reads "${bad}": ${text}`);
    }
  }
}

/** The lines every reader meets, with the lead named: `lead`, the group and its facilitator. */
function withLead(lead, group, facilitator) {
  return {
    memberWeek: [
      `${facilitator}, ${lead} and admins can read your plan. Other fellows can’t.`,
      `${facilitator}, ${lead} and admins can read your reflections. Other fellows can’t.`,
      `${facilitator}, ${lead} and admins can see which sources you tick.`,
      `Once you send it, or once your session has started, ${facilitator}, ${lead} and admins can read your written answer.`,
      `Everyone in ${group}, your facilitators, ${lead} and admins can see these.`,
    ],
    // "See it as" a participant, in the first group to start: their facilitator named, as on the member's own week.
    preview: [
      `${facilitator}, ${lead} and admins can read your plan. Other fellows can’t.`,
      `${facilitator}, ${lead} and admins can read your reflections. Other fellows can’t.`,
      `${facilitator}, ${lead} and admins can see which sources you tick.`,
      `Once you send it, or once your session has started, ${facilitator}, ${lead} and admins can read your written answer.`,
    ],
    startHere: [`${facilitator}, ${lead} and admins can read them; other fellows can’t.`],
    groupNotes: [`Only ${group}’s facilitators, ${lead} and admins see these.`],
    groupOwn: [`Facilitators’ own work is for ${lead} and admins to read, so it isn’t listed here.`],
    readOut: [`${group}’s facilitators, ${lead} and admins read reflections with names. Fellows can’t see each other’s. To read a line out in the session, pick it on the page without names.`],
  };
}

describe("1. on the intake's run, every line names Tess, the intake's lead, in a combined form's words", () => {
  test("a member's week, a facilitator taking part, the preview, Start here, the group page and the page of one question", async () => {
    const pages = await everyPage();
    holds(pages, {
      ...withLead("Tess", "Spring Tuesdays", "Fern"),
      memberTask: ["Fern, Tess and the admins can read this, with your name. Other people in your group can’t. You can change it later."],
      facilitatorWeek: [
        "Only Tess and admins can read your plan.",
        "Only Tess and admins can read your reflections.",
        "Only Tess and admins can see which sources you tick.",
        "Once you send it, or once your session has started, Tess and admins can read your written answer.",
        "Tess and admins read it and may give feedback on it.",
        "You run Spring Thursdays, so your own work is read by Tess and admins, not by your group.",
      ],
      facilitatorTask: ["Only Tess and the admins can read this, with your name. You can change it later."],
      ownAnswers: ["Only Tess and admins read these. They’re never read out."],
    });
    readsCleanly(pages);
  });
});

describe("1b. See it as on an intake's run", () => {
  test("the intake's lead opens it as an admin does, and the other intake's lead is sent away", async () => {
    for (const who of ["tess", "zach"]) {
      const text = await (async () => {
        const page = await serverPage(who, SeeAsWeekPage, { runId: SPRING, role: "participant", n: "1" });
        return textOf(renderToStaticMarkup(page));
      })();
      assert.ok(text.includes("You’re seeing this as a participant. Nothing you type here is saved."), `${who}: ${text.slice(0, 200)}`);
    }
    await assert.rejects(serverPage("nadia", SeeAsWeekPage, { runId: SPRING, role: "participant", n: "1" }), (err) => err?.to === "/learn");
  });
});

describe("2. on the run the term's other intake names, every line names Nadia, its lead, and never Tess", () => {
  test("a member's week, the preview, Start here, the group page and the page of one question", async () => {
    const pages = await everyPage({ other: true });
    holds(pages, withLead("Nadia", "Alignment Wednesdays", "Ines"));
    for (const [page, text] of Object.entries(pages)) assert.ok(!text.includes("Tess"), `${page} names Tess: ${text}`);
    readsCleanly(pages);
  });
});

/** The lines with nobody named, each the no-lead sentence of its words file (held to it by the first test below). */
const NOBODY = {
  memberWeek: [
    "Fern and admins can read your plan. Other fellows can’t.",
    "Fern and admins can read your reflections. Other fellows can’t.",
    "Fern and admins can see which sources you tick.",
    "Once you send it, or once your session has started, Fern and admins can read your written answer.",
    "Everyone in Spring Tuesdays, your facilitators and admins can see these.",
  ],
  memberTask: ["Fern and the admins can read this, with your name. Other people in your group can’t. You can change it later."],
  facilitatorWeek: [
    "Only admins can read your plan.",
    "Only admins can read your reflections.",
    "Only admins can see which sources you tick.",
    "Once you send it, or once your session has started, admins can read your written answer.",
    "Admins read it and may give feedback on it.",
    "You run Spring Thursdays, so your own work is read by admins, not by your group.",
  ],
  facilitatorTask: ["Only the admins can read this, with your name. You can change it later."],
  preview: [
    "Fern and admins can read your plan. Other fellows can’t.",
    "Fern and admins can read your reflections. Other fellows can’t.",
    "Fern and admins can see which sources you tick.",
    "Once you send it, or once your session has started, Fern and admins can read your written answer.",
  ],
  startHere: ["Fern and admins can read them; other fellows can’t."],
  groupNotes: ["Only Spring Tuesdays’s facilitators and admins see these."],
  groupOwn: ["Facilitators’ own work is for admins to read, so it isn’t listed here."],
  readOut: ["Spring Tuesdays’s facilitators and admins read reflections with names. Fellows can’t see each other’s. To read a line out in the session, pick it on the page without names."],
  ownAnswers: ["Only admins read these. They’re never read out."],
};

describe("3. with nobody to name, every line names nobody and reads cleanly, in the words files' own no-lead sentences", () => {
  test("each sentence pinned here is its words file's own, with no lead", () => {
    const pinned = [
      [fillInWords.fillInReadersWords(["Fern"], null, "My plan"), NOBODY.memberWeek[0]],
      [memberWords.reflectionsReadByWords(["Fern"], null), NOBODY.memberWeek[1]],
      [memberWords.ticksSeenByWords(["Fern"], null), NOBODY.memberWeek[2]],
      [weekWorkWords.answerReadersWords({ kind: "facilitators", names: ["Fern"] }, null), NOBODY.memberWeek[3]],
      [sharedNotesWords.sharedNotesWhoLine({ groupName: "Spring Tuesdays", reader: "member", leadFirstName: null }), NOBODY.memberWeek[4]],
      [handInWords.taskReadersWords(["Fern"]), NOBODY.memberTask[0]],
      [fillInWords.facilitatorFillInReadersWords(null, "My plan"), NOBODY.facilitatorWeek[0]],
      [memberWords.facilitatorReflectionsReadByWords(null), NOBODY.facilitatorWeek[1]],
      [memberWords.facilitatorTicksSeenByWords(null), NOBODY.facilitatorWeek[2]],
      [weekWorkWords.answerReadersWords({ kind: "lead", leadName: null }, null), NOBODY.facilitatorWeek[3]],
      [writtenAnswerWords.readersFeedbackWords({ kind: "lead", leadName: null }), NOBODY.facilitatorWeek[4]],
      [handInWords.facilitatorTaskReadersWords(null), NOBODY.facilitatorTask[0]],
      [memberWords.reflectionsReadByWords(["Fern"], null), NOBODY.preview[1]],
      [facilitatorPageWords.notesWhoLine("Spring Tuesdays", null), NOBODY.groupNotes[0]],
      [facilitatorWeekWords.facilitatorsWorkLine(null), NOBODY.groupOwn[0]],
      [facilitatorWeekWords.namedReadersLine("Spring Tuesdays", null), NOBODY.readOut[0]],
      [facilitatorWeekWords.facilitatorsOwnLine(null), NOBODY.ownAnswers[0]],
    ];
    for (const [fromWords, here] of pinned) assert.equal(fromWords, here);
    assert.ok(guideWords.onThisSiteWords({ facilitatorFirstNames: ["Fern"], leadFirstName: null, asFacilitator: false }).includes(NOBODY.startHere[0]));
    assert.match(
      weekWorkWords.ownWorkWords({ due: { at: null, by: "session" }, runs: "Spring Thursdays", meets: "Spring Tuesdays", readers: "admins", now: MONDAY }),
      /^You run Spring Thursdays, so your own work is read by admins, not by your group\./,
    );
  });

  const CASES = [
    ["an intake with no lead", () => world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...world.db.read(`admissionRounds/${TERM}`).programmes, [INTAKE]: { ...world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE], leadUid: null } } })],
    ["an intake whose lead's account is gone", () => world.db.collection("users").doc("tess").delete()],
    ["an intake whose lead's account has no first name", () => world.db.poke("users/tess", { displayName: "", profile: { ...world.db.read("users/tess").profile, preferredName: "" } })],
  ];
  for (const [label, make] of CASES) {
    test(`${label}: every line names nobody, and never Tess`, async () => {
      await make();
      const pages = await everyPage();
      holds(pages, NOBODY);
      for (const [page, text] of Object.entries(pages)) assert.ok(!text.includes("Tess"), `${page} names Tess: ${text}`);
      readsCleanly(pages);
    });
  }
});

// ---------------------------------------------------------------------------
// 4. More than one lead: what a member is told about who reads names every lead
// ---------------------------------------------------------------------------

const surveyWords = await loadTs(join("lib", "surveys", "words.ts"));
const checkInWords = await loadTs(join("lib", "surveys", "checkIns", "words.ts"));
const personFacts = await loadTs(join("lib", "surveys", "personFacts.ts"));
const checkInView = await loadTs(join("lib", "surveys", "checkIns", "answerView.ts"));

/** The intake's entry given co-leads beside Tess, each made SU-recognised committee (Odile is on no group). */
async function withCoLeads(coLeads) {
  const termPath = `admissionRounds/${TERM}`;
  const term = world.db.read(termPath);
  world.db.poke(termPath, { programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], coLeadUids: coLeads } } });
  world.db.poke("users/fern", { role: "committee", suRecognised: true });
  await world.db.collection("users").doc("odile").set(account("odile", "Odile Brandt", "committee", true));
}

const SURVEY = { runId: SPRING, namesOffOn: "2029-06-30", programmeKind: "fellowship", kind: "before" };
const surveyBox = async (uid) => surveyWords.confidentialPoints(await personFacts.confidentialFactsFor(world.db, SURVEY, uid)).points.join(" ");
const checkInBox = async () =>
  (
    await checkInView.checkInSurveyFor(
      world.db,
      { ...SURVEY, title: "How was week 1?", minutes: 2, programmeName: "AGI Strategy", checkIn: { groupName: "Spring Tuesdays", startsAt: null }, closesAt: null },
      { pages: [], submit: null, now: MONDAY },
    )
  ).box.points.join(" ");
const startHereLine = async (uid) => (await serverPage(uid, PAGES.startHere, { runId: SPRING }))?.props?.onThisSite ?? "";

describe("4. with co-leads, every sentence a member reads about who reads names every lead, from the one helper", () => {
  test("the words, for one lead word for word as before, and for two with the verb agreeing", () => {
    const one = surveyWords.confidentialPoints({ leadName: "Tess", facilitatorNames: ["Fern"], namesOffOn: "2029-06-30", programmeKind: "fellowship" });
    assert.equal(one.points[1], "Tess sees totals and comments, never names. Fern never sees your answers.");
    const two = surveyWords.confidentialPoints({ leadName: ["Tess", "Odile"], facilitatorNames: ["Fern"], namesOffOn: "2029-06-30", programmeKind: "fellowship" });
    assert.equal(two.points[1], "Tess and Odile see totals and comments, never names. Fern never sees your answers.");
    const three = surveyWords.confidentialPoints({ leadName: ["Tess", "Odile", "Fern"], facilitatorNames: [], namesOffOn: "2029-06-30", programmeKind: "fellowship" });
    assert.equal(three.points[1], "Tess, Odile and Fern see totals and comments, never names.");
    const box = (leadName) => checkInWords.checkInBoxPoints({ leadName, programmeName: "AGI Strategy", namesOffOn: "2029-06-30", programmeKind: "fellowship" })[1];
    assert.equal(box("Tess"), "Tess, who leads AGI Strategy, sees totals and comments without names.");
    assert.equal(box(["Tess"]), "Tess, who leads AGI Strategy, sees totals and comments without names.");
    assert.equal(box(["Tess", "Odile"]), "Tess and Odile, who lead AGI Strategy, see totals and comments without names.");
    assert.equal(box([]), "Your facilitators see your group’s totals, never your answers.", "no lead: the sentence is left out, as before");
    const site = (leadFirstName, asFacilitator = false) => guideWords.onThisSiteWords({ facilitatorFirstNames: ["Fern"], leadFirstName, asFacilitator });
    assert.ok(site("Tess").includes("Fern, Tess and admins can read them; other fellows can’t."));
    assert.ok(site(["Tess", "Odile"]).includes("Fern, Tess, Odile and admins can read them; other fellows can’t."));
    assert.ok(site(["Tess", "Fern"]).includes("Fern, Tess and admins can read them;"), "a lead who facilitates is named once, as the lead is");
    assert.ok(site("Tess", true).endsWith("Only Tess and admins can read them."));
    assert.ok(site(["Tess", "Odile"], true).endsWith("Only Tess, Odile and admins can read them."));
    assert.ok(site([], true).endsWith("Only admins can read them."));
  });

  test("one lead: the survey box, the check-in box and Start here read as they always have", async () => {
    assert.ok((await surveyBox("mo")).startsWith("Only NAISI’s admins can see who said what. Tess sees totals and comments, never names. Fern never sees your answers. "));
    assert.ok((await checkInBox()).includes("Tess, who leads AGI Strategy, sees totals and comments without names."));
    assert.ok((await startHereLine("mo")).includes("Fern, Tess and admins can read them; other fellows can’t."));
  });

  test("a co-lead who facilitates the member's group is treated as the lead is: named as a lead, never as a facilitator who sees nothing", async () => {
    await withCoLeads(["fern"]);
    const survey = await surveyBox("mo");
    assert.ok(survey.includes("Tess and Fern see totals and comments, never names."), survey);
    assert.ok(!survey.includes("never sees your answers"), `Fern reads totals, so is never said to see nothing: ${survey}`);
    const checkIn = await checkInBox();
    assert.ok(checkIn.includes("Tess and Fern, who lead AGI Strategy, see totals and comments without names."), checkIn);
    assert.ok((await startHereLine("mo")).includes("Fern, Tess and admins can read them; other fellows can’t."));
  });

  test("a co-lead on no group is named beside the lead, and the group's facilitator keeps their sentence", async () => {
    await withCoLeads(["odile"]);
    const survey = await surveyBox("mo");
    assert.ok(survey.includes("Tess and Odile see totals and comments, never names. Fern never sees your answers."), survey);
    assert.ok((await checkInBox()).includes("Tess and Odile, who lead AGI Strategy, see totals and comments without names."));
    assert.ok((await startHereLine("mo")).includes("Fern, Tess, Odile and admins can read them; other fellows can’t."));
  });

  test("a co-lead below the lead's bar is named nowhere, and a lead whose account went leaves the co-lead named", async () => {
    await withCoLeads(["odile"]);
    world.db.poke("users/odile", { suRecognised: false });
    assert.ok((await surveyBox("mo")).includes("Tess sees totals and comments, never names."));
    assert.ok(!(await startHereLine("mo")).includes("Odile"));
    world.db.poke("users/odile", { suRecognised: true });
    await world.db.collection("users").doc("tess").delete();
    assert.ok((await surveyBox("mo")).includes("Odile sees totals and comments, never names."));
    assert.ok((await checkInBox()).includes("Odile, who leads AGI Strategy, sees totals and comments without names."));
  });
});

// ---------------------------------------------------------------------------
// 5. More than one lead, on every page drawn above: each line names every lead
// ---------------------------------------------------------------------------

const leavingWords = await loadTs(join("lib", "courses", "leavingWords.ts"));
const reportWords = await loadTs(join("lib", "courses", "sessionReports", "words.ts"));
const changeWords = await loadTs(join("lib", "courses", "sessionChange", "words.ts"));
const endingWords = await loadTs(join("features", "courses", "registerEndingWords.ts"));
const leadNames = await loadTs(join("lib", "courses", "leadNames.ts"));

describe("5. with a co-lead, every line on a member's and a facilitator's pages names both leads, the lead first", () => {
  test("the week, a facilitator's own week, the preview, Start here, the group page and the page of one question", async () => {
    await withCoLeads(["odile"]);
    const pages = await everyPage();
    holds(pages, {
      ...withLead("Tess, Odile", "Spring Tuesdays", "Fern"),
      memberTask: ["Fern, Tess, Odile and the admins can read this, with your name. Other people in your group can’t. You can change it later."],
      facilitatorWeek: [
        "Only Tess, Odile and admins can read your plan.",
        "Only Tess, Odile and admins can read your reflections.",
        "Only Tess, Odile and admins can see which sources you tick.",
        "Once you send it, or once your session has started, Tess, Odile and admins can read your written answer.",
        "Tess, Odile and admins read it and may give feedback on it.",
        "You run Spring Thursdays, so your own work is read by Tess, Odile and admins, not by your group.",
      ],
      facilitatorTask: ["Only Tess, Odile and the admins can read this, with your name. You can change it later."],
      ownAnswers: ["Only Tess, Odile and admins read these. They’re never read out."],
    });
    readsCleanly(pages);
  });

  test("the group page's pathways and cases card asks every lead, or an admin, to change the week", async () => {
    const drawCardLead = async () => {
      mock.timers.setTime(DURING_TUESDAY.getTime());
      try {
        const cards = findElements(await serverPage("fern", PAGES.group, { runId: SPRING, groupId: TUESDAYS }), "DrawCard");
        assert.equal(cards.length, 1, "the card is on the page");
        return cards[0].props.leadFirstName;
      } finally {
        mock.timers.setTime(MONDAY.getTime());
      }
    };
    // One lead: their name, as a combined form's card has always said it.
    assert.equal(await drawCardLead(), "Tess");
    assert.equal(drawWords.casesNotSetWords(2, "Tess").split(". ").pop(), "To give them out, ask Tess or an admin to change the week.");
    // Two: both, the lead first.
    await withCoLeads(["odile"]);
    const two = await drawCardLead();
    assert.deepEqual(two, ["Tess", "Odile"]);
    assert.equal(drawWords.casesNotSetWords(2, two).split(". ").pop(), "To give them out, ask Tess, Odile or an admin to change the week.");
    // A co-lead below the bar changes no week, so is not named.
    world.db.poke("users/odile", { suRecognised: false });
    assert.equal(await drawCardLead(), "Tess");
  });

  test("a co-lead below the lead's bar is named on none of those pages", async () => {
    await withCoLeads(["odile"]);
    world.db.poke("users/odile", { suRecognised: false });
    const pages = await everyPage();
    holds(pages, withLead("Tess", "Spring Tuesdays", "Fern"));
    for (const [page, text] of Object.entries(pages)) assert.ok(!text.includes("Odile"), `${page} names Odile: ${text}`);
  });

  test("the overview answers every lead only when more than one stands: one lead's answer is as before", async () => {
    const one = await call("mo", w.routes.overview.GET, { runId: SPRING }, { course: true });
    assert.equal(one.body.leadFirstName, "Tess");
    assert.ok(!("leadFirstNames" in one.body), "one lead: no new key");
    await withCoLeads(["odile"]);
    const two = await call("mo", w.routes.overview.GET, { runId: SPRING }, { course: true });
    assert.equal(two.body.leadFirstName, "Tess");
    assert.deepEqual(two.body.leadFirstNames, ["Tess", "Odile"]);
  });

  test("the sentences of the other pages that say who reads or decides, for one lead word for word as before and for two", () => {
    const pairs = [
      [leavingWords.reasonReaders({ kind: "form", leadFirstName: "Tess", name: "AGI Strategy" }), "Only Tess, who leads AGI Strategy, and admins read this."],
      [leavingWords.reasonReaders({ kind: "form", leadFirstName: ["Tess"], name: "AGI Strategy" }), "Only Tess, who leads AGI Strategy, and admins read this."],
      [leavingWords.reasonReaders({ kind: "form", leadFirstName: ["Tess", "Odile"], name: "AGI Strategy" }), "Only Tess and Odile, who lead AGI Strategy, and admins read this."],
      [leavingWords.reasonReaders({ kind: "form", leadFirstName: [], name: "AGI Strategy" }), "Only the programme’s lead and admins read this."],
      [reportWords.reportIntro("Spring Tuesdays", "Tue 9 Feb", "Tess"), "Spring Tuesdays, Tue 9 Feb. Tess and admins read this. Nobody in the group does on the site, though anyone can ask for what’s written about them."],
      [reportWords.reportIntro("Spring Tuesdays", "Tue 9 Feb", ["Tess", "Odile"]), "Spring Tuesdays, Tue 9 Feb. Tess, Odile and admins read this. Nobody in the group does on the site, though anyone can ask for what’s written about them."],
      [reportWords.reportIntro("Spring Tuesdays", "Tue 9 Feb", []), "Spring Tuesdays, Tue 9 Feb. Admins read this. Nobody in the group does on the site, though anyone can ask for what’s written about them."],
      [reportWords.forLeadLabel("Tess"), "Anything for Tess or the admins?"],
      [reportWords.forLeadLabel(["Tess", "Odile"]), "Anything for Tess, Odile or the admins?"],
      [reportWords.forLeadLabel(""), "Anything for the admins?"],
      [changeWords.whoCanLine(["Fern", "Tess", "Odile"]), "Fern, Tess, Odile and admins can change a session."],
      [sharedNotesWords.sharedNotesWhoLine({ groupName: "Spring Tuesdays", reader: "member", leadFirstName: "Tess" }), "Everyone in Spring Tuesdays, your facilitators, Tess and admins can see these."],
      [sharedNotesWords.sharedNotesWhoLine({ groupName: "Spring Tuesdays", reader: "member", leadFirstName: ["Tess", "Odile"] }), "Everyone in Spring Tuesdays, your facilitators, Tess, Odile and admins can see these."],
      [facilitatorPageWords.notesWhoLine("Spring Tuesdays", { firstName: "Tess", isReader: false }), "Only Spring Tuesdays’s facilitators, Tess and admins see these."],
      [facilitatorPageWords.notesWhoLine("Spring Tuesdays", { firstName: [], isReader: false }), "Only Spring Tuesdays’s facilitators and admins see these."],
      [facilitatorWeekWords.namedReadersLine("Spring Tuesdays", ["Tess", "Odile"]).split(" read reflections")[0], "Spring Tuesdays’s facilitators, Tess, Odile and admins"],
    ];
    for (const [said, expected] of pairs) assert.equal(said, expected);
    const ending = (leadName) =>
      endingWords.chaseSentence({ scheduled: true, groupName: "Spring Tuesdays", focus: null, hasNext: false, pushEmails: [], nextEmail: null, reminder: null, task: { hours: 48, leadName } });
    assert.match(ending("Tess"), /Tess and admins get a task\./);
    assert.match(ending(["Tess", "Odile"]), /Tess, Odile and admins get a task\./);
    assert.match(ending(""), /dmins get a task\./);
    assert.equal(leadNames.leadsOrTheAdminsWords([]), "the admins");
  });
});
