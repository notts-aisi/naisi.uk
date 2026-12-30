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
