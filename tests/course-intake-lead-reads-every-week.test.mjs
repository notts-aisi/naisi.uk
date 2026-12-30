/**
 * THE COURSE'S LEAD, ON A COURSE OF A PER-COURSE TERM, OPENS EVERY WEEK OF
 * THEIR OWN COURSE, BOTH SIDES: the participants' side (every week's page,
 * drafts too, Start here and the Glossary) and the facilitators' side (the
 * course's facilitator guide), admin or not, place or not, group or not. They
 * take no part through it: no ticks, no boxes, no writes.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: Tess leads the AGI Strategy
 * intake of Spring 2027, which names the AGI course's Spring run; Nadia leads
 * the term's other intake, on a course and run of its own; Claudia leads
 * Autumn's AGI Strategy programme on the combined form; Lloyd reviews the
 * intake; Fern facilitates Spring Tuesdays; Mo is told their group. Laid on
 * here: three taught weeks on the Spring run (1 published and ready, 2
 * published, 3 not published). The clock is Mon 1 Feb 2027, noon.
 *
 * ## What this guards
 *
 *  1. THE GATE carries the lead (`intakeLead`), never `canLearn`, and nobody
 *     else: not another course's lead, not a combined form's lead, not a
 *     reviewer, not an admin (who reads every week already).
 *  2. THE PAGES: every week, as an admin reads them, with the way back to
 *     the intake's Weeks tab; Start here and the Glossary; the course's home
 *     stays closed to them.
 *  3. THE OVERVIEW answers the lead what an admin with no place is answered,
 *     with no admin's flag.
 *  4. NOTHING IS WRITTEN: every write route refuses the lead, and their own
 *     rows are refused too: they take no part.
 *  5. THE FACILITATORS' SIDE already opens to an intake's lead.
 *  6. A COMBINED FORM'S LEAD reads Autumn's run exactly as before.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { glossaryDoc, startHereDoc } from "./lib/guideFixture.mjs";
import { COURSE, INTAKE, RUN, SPRING, TERM, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

/** Mon 1 Feb 2027, noon in London: before the Spring run's first week. */
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__leadReadsEveryWeek");
const { world, call, courseRoute, loadTs, draw, everything } = w;

const R = {
  overview: await courseRoute("runs", "[runId]", "overview"),
  mine: await courseRoute("runs", "[runId]", "my-exercises"),
  ticks: await courseRoute("runs", "[runId]", "ticks", "[itemId]"),
  reflections: await courseRoute("runs", "[runId]", "reflections", "[promptId]"),
  fillIn: await courseRoute("runs", "[runId]", "fill-in-boxes", "[boxId]"),
  written: await courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  send: await courseRoute("runs", "[runId]", "written-answers", "[answerId]", "send"),
  task: await courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  finish: await courseRoute("runs", "[runId]", "tasks", "[taskId]", "finish"),
  linkBox: await courseRoute("runs", "[runId]", "link-boxes", "[boxId]"),
  packs: await courseRoute("runs", "[runId]", "packs-and-cases", "[blockId]"),
  submit: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "submit"),
};
const { getRunAccess } = await loadTs(join("features", "courses", "runAccess.ts"));
const { guideDoor } = await loadTs(join("features", "courses", "guide", "door.ts"));
const { intakeLedBy } = await loadTs(join("lib", "courses", "intakeLead.ts"));
const { ownSeatOn } = await loadTs(join("lib", "courses", "weekWork", "own.ts"));
const { facilitatorGuideReader } = await loadTs(join("lib", "courses", "facilitatorGuide", "access.ts"));
const { weeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const learnPage = async (...parts) => (await loadTs(join("app", "(app)", "learn", "[runId]", ...parts))).default;
const Learn = {
  layout: await learnPage("layout.tsx"),
  home: await learnPage("page.tsx"),
  week: await learnPage("weeks", "[n]", "page.tsx"),
  startHere: await learnPage("start-here", "page.tsx"),
  glossary: await learnPage("glossary", "page.tsx"),
};
const SeeAsWeek = (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "weeks", "[n]", "page.tsx"))).default;
/** Two pages of a group that admit a lead by their own check, and so restate the run's own refusal. */
const Group = {
  person: await learnPage("group", "[groupId]", "coursework", "[uid]", "page.tsx"),
  question: await learnPage("group", "[groupId]", "question", "page.tsx"),
};

const W = (n) => `courseRuns/${SPRING}/weeks/w0${n}`;

function seed() {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = {
    ...s[`courseRuns/${SPRING}`],
    status: "running",
    groupsGoOutOn: "2027-02-05",
    weekPlan: [1, 2, 3].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
    startHere: startHereDoc(),
    glossary: glossaryDoc(),
  };
  s[W(1)] = { ...syntheticWeekDoc({ weekNumber: 1 }), title: "Spring week one", blocks: sectionedWeekBlocks(), published: true, ready: true };
  s[W(2)] = { ...syntheticWeekDoc({ weekNumber: 2 }), title: "Spring week two", published: true };
  s[W(3)] = { ...syntheticWeekDoc({ weekNumber: 3 }), title: "Spring week three draft", blocks: sectionedWeekBlocks(), published: false };
  w.reset(s);
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
});

async function accessOf(who, runId = SPRING) {
  world.user = w.sessionOf(who);
  world.course = true;
  try {
    return await getRunAccess(runId);
  } finally {
    world.course = false;
  }
}
const asCourse = (who, handler, params, body, options = {}) => call(who, handler, params, { course: true, body, ...options });

/** Everybody who is not the course's lead, and would not be let in by being one. */
const NOT_THE_LEAD = [
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "the lead of Autumn's programme, on the combined form"],
  ["lloyd", "the intake's reviewer"],
  ["yusuf", "SU-recognised committee, named on nothing of Spring's"],
  ["nico", "committee the Students' Union does not recognise"],
  ["nobody", "a member on nothing"],
];

// ---------------------------------------------------------------------------
// 1. The gate
// ---------------------------------------------------------------------------

describe("1. the gate carries the course's lead, and nobody else", () => {
  test("Tess: the intake Tess leads, never canLearn, and the guide door's own answer for a lead", async () => {
    const access = await accessOf("tess");
    assert.deepEqual(access.intakeLead, { roundId: TERM, programmeId: INTAKE });
    assert.equal(access.canLearn, false);
    assert.equal(access.placeNoGroup, null);
    assert.equal(guideDoor(access), "lead");
  });

  test("another course's lead, a combined form's lead, a reviewer and every other reader: no lead", async () => {
    for (const [who, what] of NOT_THE_LEAD) {
      const access = await accessOf(who);
      assert.equal(access.intakeLead, null, `${who} (${what})`);
    }
    // An admin reads every week already, and is never asked.
    assert.equal((await accessOf("zach")).intakeLead, null);
    // Somebody below the lead's bar is never read for it.
    world.course = true;
    try {
      assert.equal(await intakeLedBy(world.courseDb, w.sessionOf("mo"), SPRING), null);
    } finally {
      world.course = false;
    }
  });

  test("a lead who no longer meets the lead's bar is a lead no more", async () => {
    world.db.poke("users/tess", { role: "member", suRecognised: false });
    assert.equal((await accessOf("tess")).intakeLead, null);
  });
});

// ---------------------------------------------------------------------------
// 2. The pages
// ---------------------------------------------------------------------------

describe("2. every week, drafts too, Start here and the Glossary; the way back is the Weeks tab", () => {
  test("Tess opens weeks 1, 2 and 3 as the course's lead, back to the intake's Weeks tab", async () => {
    assert.equal((await draw("tess", Learn.layout, { runId: SPRING }, { children: "[the page]" })).to, null);
    for (const n of [1, 2, 3]) {
      const week = await draw("tess", Learn.week, { runId: SPRING, n: String(n) });
      assert.equal(week.to, null, `week ${n}: sent to ${week.to}`);
      assert.equal(week.element.type.name, "WeekView");
      assert.equal(week.element.props.viewerRole, "lead");
      assert.equal(week.element.props.backHref, weeksPath(TERM, INTAKE, `w0${n}`));
    }
  });

  test("Start here and the Glossary open to Tess, with the way back to the intake's Weeks tab", async () => {
    for (const Page of [Learn.startHere, Learn.glossary]) {
      const drawn = await draw("tess", Page, { runId: SPRING });
      assert.equal(drawn.to, null);
      assert.ok(drawn.html.includes(`href="${weeksPath(TERM, INTAKE)}"`), drawn.html.slice(0, 600));
    }
  });

  test("See it as is offered to Tess on every week, and its way back is the member's own week, which opens to Tess now", async () => {
    for (const n of [1, 2, 3]) {
      const week = await draw("tess", Learn.week, { runId: SPRING, n: String(n) });
      assert.equal(week.element.props.seeItAsHref, `/see-as/${SPRING}/participant/weeks/${n}`, `week ${n}`);
    }
    // The member's pages and See it as ask one function for which weeks a reader opens.
    const seeAs = await draw("tess", SeeAsWeek, { runId: SPRING, role: "participant", n: "2" });
    assert.equal(seeAs.to, null);
    assert.match(seeAs.html, new RegExp(`href="/learn/${SPRING}/weeks/2"[^>]*>Back to my view<`));
    // A combined form's lead is still sent back to the Weeks tab: see tests/see-as-pages.test.mjs.
  });

  test("the course's home is not the lead's: the layout lets Tess in, the page sends Tess to My programmes", async () => {
    assert.equal((await draw("tess", Learn.home, { runId: SPRING })).to, "/learn");
  });

  test("a group's own pages are as they were: one person's week and the question view send Tess to the course's home", async () => {
    // The layout now lets the course's lead in to read the weeks; these two pages admit a lead by their own check,
    // so they restate the run's refusal. The lead reads the same work on the intake's own Coursework and Question pages.
    for (const [Page, params] of [
      [Group.person, { runId: SPRING, groupId: TUESDAYS, uid: "mo" }],
      [Group.question, { runId: SPRING, groupId: TUESDAYS }],
    ]) {
      assert.equal((await draw("tess", Page, params)).to, `/learn/${SPRING}`);
    }
  });

  test("everybody else is sent where they always were, from every week and both guide pages", async () => {
    for (const [who, what] of NOT_THE_LEAD) {
      for (const [Page, params] of [[Learn.week, { runId: SPRING, n: "3" }], [Learn.startHere, { runId: SPRING }], [Learn.glossary, { runId: SPRING }]]) {
        const drawn = await draw(who, Page, params);
        assert.notEqual(drawn.to, null, `${who} (${what}) opened ${JSON.stringify(params)}`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 3. The overview
// ---------------------------------------------------------------------------

describe("3. the overview: what an admin with no place is answered, with no admin's flag", () => {
  test("field for field the admin's, but `access.isAdmin`", async () => {
    const lead = await asCourse("tess", R.overview.GET, { runId: SPRING });
    const admin = await asCourse("zach", R.overview.GET, { runId: SPRING });
    assert.equal(lead.status, 200, JSON.stringify(lead.body));
    assert.equal(admin.status, 200);
    assert.equal(lead.body.access.isAdmin, false);
    assert.deepEqual({ ...lead.body, access: { ...lead.body.access, isAdmin: true } }, admin.body);
    // Every week as the run holds it, the draft included, and nothing of a group or a person.
    assert.deepEqual(lead.body.weeks.map((week) => [week.weekNumber, week.published]), [[1, true], [2, true], [3, false]]);
    assert.deepEqual([lead.body.group, lead.body.groups, lead.body.enrolment, lead.body.ownAttendance], [null, [], null, null]);
    for (const week of lead.body.weeks) assert.deepEqual([week.work, week.picks, week.feedback], [null, null, null]);
  });

  test("another course's lead and every other reader not on the run are refused, as before", async () => {
    for (const [who] of NOT_THE_LEAD) assert.equal((await asCourse(who, R.overview.GET, { runId: SPRING })).status, 403, who);
  });
});

// ---------------------------------------------------------------------------
// 4. Nothing is written
// ---------------------------------------------------------------------------

describe("4. the lead takes no part: every write refused, and no own rows", () => {
  test("each write route refuses Tess, and nothing is written", async () => {
    const before = everything();
    const P = { runId: SPRING };
    const answers = [
      await asCourse("tess", R.ticks.PUT, { ...P, itemId: "src-s1" }, { weekId: "w01", completed: true }),
      await asCourse("tess", R.reflections.PUT, { ...P, promptId: "rp-s1" }, { weekId: "w01", text: "x" }),
      await asCourse("tess", R.fillIn.PUT, { ...P, boxId: "fb-1" }, { weekId: "w02", text: "x" }),
      await asCourse("tess", R.written.PUT, { ...P, answerId: "wa-s1" }, { weekId: "w01", text: "x" }),
      await asCourse("tess", R.send.POST, { ...P, answerId: "wa-s1" }, { weekId: "w01" }),
      await asCourse("tess", R.task.PUT, { ...P, taskId: "tk-s3" }, { weekId: "w01", text: "x" }),
      await asCourse("tess", R.finish.POST, { ...P, taskId: "tk-s3" }, { weekId: "w01" }),
      await asCourse("tess", R.linkBox.PUT, { ...P, boxId: "lb-s1" }, { weekId: "w01", linkUrl: "https://example.com/x" }),
      await asCourse("tess", R.packs.PUT, { ...P, blockId: "co-2" }, { weekId: "w02", packId: "pk-4" }),
      await asCourse("tess", R.submit.POST, { ...P, weekId: "w01" }, { submit: true }),
      await call("tess", R.mine.GET, P, { course: true, query: "/x?week=1" }),
    ];
    for (const answer of answers) assert.equal(answer.status, 403, JSON.stringify(answer.body));
    assert.equal(everything(), before);
  });

  test("the one rule every write asks gives the lead no seat, in any week", async () => {
    world.course = true;
    try {
      for (const n of [1, 2, 3]) assert.equal(await ownSeatOn(world.courseDb, w.sessionOf("tess"), SPRING, n), null, `week ${n}`);
    } finally {
      world.course = false;
    }
  });
});

// ---------------------------------------------------------------------------
// 5. The facilitators' side
// ---------------------------------------------------------------------------

describe("5. the facilitators' side: the course's guide already opens to an intake's lead", () => {
  test("Tess reads the AGI course's facilitator guide as its lead; Nadia, who leads another course, does not", async () => {
    world.course = true;
    try {
      const tess = await facilitatorGuideReader(world.courseDb, w.sessionOf("tess"), COURSE.agi);
      assert.equal(tess?.as, "lead", JSON.stringify(tess));
      assert.equal(await facilitatorGuideReader(world.courseDb, w.sessionOf("nadia"), COURSE.agi), null);
      assert.equal(await facilitatorGuideReader(world.courseDb, w.sessionOf("mo"), COURSE.agi), null);
    } finally {
      world.course = false;
    }
  });
});

// ---------------------------------------------------------------------------
// 6. A combined form's lead
// ---------------------------------------------------------------------------

describe("6. a combined form's lead reads Autumn's run exactly as before", () => {
  test("Claudia, who leads Autumn's programme, is carried as no lead and opens no week of its run", async () => {
    const access = await accessOf("claudia", RUN.agi);
    assert.equal(access.intakeLead, null);
    assert.equal(guideDoor(access), null);
    assert.notEqual((await draw("claudia", Learn.week, { runId: RUN.agi, n: "1" })).to, null);
    assert.equal((await asCourse("claudia", R.overview.GET, { runId: RUN.agi })).status, 403);
  });
});
