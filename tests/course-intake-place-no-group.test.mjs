/**
 * SOMEBODY WITH A PLACE AND NO GROUP YET, on a course of a term whose courses
 * each take their own applications: they open the course as somebody with a
 * place (its home, its weeks, Start here and the Glossary), take part in their
 * own week with no group, and see "Your session" where the session card goes.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: the AGI Strategy intake of
 * Spring 2027 names the AGI course's Spring run, Tess leads it, Lloyd reviews
 * it; Spring Tuesdays (Fern facilitates; Mo told, Keira placed and not told,
 * Milo left, Noor taken off) and Spring Thursdays (Kai facilitates). Pia holds
 * the run's accepted row and no group. Laid on here: the run under way with
 * three taught weeks (weeks 1 and 2 published and marked ready, week 3 not
 * published), the run's planned day groups go out (Fri 5 Feb
 * 2027), and on the intake: Ola, who said yes to an offer that promised a
 * group by Thu 4 Feb; Ivo, who accepted an invitation; Uma, offered a place
 * and not answered; Gil, who gave the place back; Ian, invited and not
 * answered; Pen, who said yes and whose place staff then ended; and Rex,
 * whose offer was reversed (no result). The clock is Mon 1 Feb 2027, noon:
 * nobody has met, and no group has gone out.
 *
 * ## What this guards
 *
 *  1. THE DOOR, ONE FUNCTION (`placeNoGroupDoorFor`), for every reader.
 *  2. THE GATE (`getRunAccess`) carries it as a sibling of week 1's door,
 *     never beside `canLearn`, and the layout lets them in.
 *  3. THE OVERVIEW answers them the course with nothing of a group, a
 *     session or another person, and "Your session"'s one sentence.
 *  4. "YOUR SESSION": the offer's own day, the run's day, and by email.
 *  5. THE PAGES: the course's home, every week, Start here and the Glossary.
 *  6. THEIR OWN ROWS AND EVERY WRITE: their own work in a week open to them,
 *     a pack picked and a pitch marked ready among it, refused in a week that
 *     is not.
 *  7. "SEE IT AS" somebody with a place and no group yet draws the same as
 *     the real person, with no staff line.
 *  8. A COMBINED FORM IS AS IT WAS: the door never answers on Autumn's run.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { glossaryDoc, startHereDoc } from "./lib/guideFixture.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { INTAKE, RUN, SPRING, TERM, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { makeWeeksTabWorld, textOf } from "./lib/weeksTabWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** Mon 1 Feb 2027, noon in London: before the Spring run's first week and before groups go out. */
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

// The course's home reads the overview in the browser: here it is handed the route's own answer (`world.overview`).
const w = await makeWeeksTabWorld("__placeNoGroup", [
  ["./useRunOverview", "export function useRunOverview() { return globalThis.__placeNoGroup.overview; }"],
]);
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
};
const { placeNoGroupDoorFor } = await loadTs(join("lib", "courses", "placeNoGroup", "door.ts"));
const { yourSessionLine, YOUR_SESSION } = await loadTs(join("lib", "courses", "placeNoGroup", "words.ts"));
const { getRunAccess } = await loadTs(join("features", "courses", "runAccess.ts"));
const { guideDoor } = await loadTs(join("features", "courses", "guide", "door.ts"));
const learnPage = async (...parts) => (await loadTs(join("app", "(app)", "learn", "[runId]", ...parts))).default;
const Learn = {
  layout: await learnPage("layout.tsx"),
  home: await learnPage("page.tsx"),
  week: await learnPage("weeks", "[n]", "page.tsx"),
  startHere: await learnPage("start-here", "page.tsx"),
  glossary: await learnPage("glossary", "page.tsx"),
};
const seeAsPage = async (...parts) => (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", ...parts))).default;
const SeeAs = { week: await seeAsPage("weeks", "[n]", "page.tsx"), startHere: await seeAsPage("start-here", "page.tsx"), home: await seeAsPage("page.tsx") };
const seeAsRun = await loadTs(join("lib", "courses", "seeItAs", "run.ts"));
const seeAsReader = await loadTs(join("lib", "courses", "seeItAs", "reader.ts"));
const seeAsPayload = await loadTs(join("lib", "courses", "seeItAs", "payload.ts"));
const YourSessionCard = (await loadTs(join("features", "courses", "YourSessionCard.tsx"))).default;
const RunHome = (await loadTs(join("features", "courses", "RunHome.tsx"))).default;

const appPath = (uid) => `intakeApplications/${TERM}__${INTAKE}__${uid}`;
const DAY = 24 * 60 * 60 * 1000;
const accepted = (groupsBy = "2027-02-04") => ({
  outcome: "accept",
  sentAt: new Date(NOW.getTime() - 10 * DAY),
  message: "",
  bookingLink: null,
  suggestedIntake: null,
  replyBy: null,
  groupsBy,
});
const said = (answer) => ({ answer, at: new Date(NOW.getTime() - 8 * DAY), reason: "" });
const application = (uid, extra = {}) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}@example.com`,
  displayName: uid,
  via: "form",
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: new Date(NOW.getTime() - 20 * DAY),
  afterDeadline: false,
  createdAt: new Date(NOW.getTime() - 20 * DAY),
  updatedAt: new Date(NOW.getTime() - 8 * DAY),
  ...extra,
});

const W = (n) => `courseRuns/${SPRING}/weeks/w0${n}`;
/** The three taught weeks of the Spring run, as stored. */
function springWeeks() {
  return {
    [W(1)]: { ...syntheticWeekDoc({ weekNumber: 1 }), title: "Spring week one", blocks: sectionedWeekBlocks(), published: true, ready: true },
    [W(2)]: { ...syntheticWeekDoc({ weekNumber: 2 }), title: "Spring week two", published: true, ready: true },
    [W(3)]: { ...syntheticWeekDoc({ weekNumber: 3 }), title: "Spring week three draft", blocks: sectionedWeekBlocks(), published: false },
  };
}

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
  Object.assign(s, springWeeks());
  for (const [uid, name] of [["ola", "Ola Berg"], ["ivo", "Ivo Marsh"], ["uma", "Uma Reed"], ["gil", "Gil Shaw"], ["ian", "Ian Pike"], ["pen", "Pen Ward"], ["rex", "Rex Lowe"]]) {
    s[`users/${uid}`] = account(uid, name);
  }
  s[appPath("ola")] = application("ola", { result: accepted(), reply: said("coming") });
  s[appPath("ivo")] = application("ivo", { via: "invitation", result: { ...accepted(null), outcome: "invitation" }, reply: said("accepted") });
  s[appPath("uma")] = application("uma", { result: accepted() });
  s[appPath("gil")] = application("gil", { result: accepted(), reply: said("cannot") });
  s[appPath("ian")] = application("ian", { via: "invitation", result: { ...accepted(null), outcome: "invitation" } });
  s[appPath("pen")] = application("pen", { result: accepted(), reply: said("coming"), placeEnded: { how: "taken-off", at: new Date(NOW.getTime() - DAY), byUid: "zach" } });
  s[appPath("rex")] = application("rex", { result: null });
  w.reset(s);
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
  // The course's home before its overview lands: its skeleton.
  world.overview = { data: null, loading: true, error: null, reload() {} };
});

const asCourse = (who, handler, params, body, options = {}) => call(who, handler, params, { course: true, body, ...options });
const overviewOf = (who, options = {}) => call(who, R.overview.GET, { runId: SPRING }, { course: true, ...options });
async function doorOf(who) {
  world.course = true;
  try {
    return await placeNoGroupDoorFor(world.courseDb, w.sessionOf(who), SPRING);
  } finally {
    world.course = false;
  }
}
async function accessOf(who, runId = SPRING) {
  world.user = w.sessionOf(who);
  world.course = true;
  try {
    return await getRunAccess(runId);
  } finally {
    world.course = false;
  }
}

/** Everybody with an accepted place and no group told. */
const HOLDERS = [
  ["pia", "the run's accepted row, no offer"],
  ["keira", "placed in Spring Tuesdays, not told"],
  ["ola", "said yes to an offer"],
  ["ivo", "accepted an invitation"],
];
/** Everybody else, with why the door is shut to them. */
const SHUT = [
  ["uma", "no-place", "offered a place and has not answered"],
  ["gil", "no-place", "gave the place back"],
  ["ian", "no-place", "invited, not answered"],
  ["pen", "no-place", "said yes, and staff ended the place"],
  ["rex", "no-place", "the offer was reversed"],
  ["milo", "no-place", "left the run"],
  ["noor", "no-place", "taken off the run"],
  ["mo", "in-the-run", "told their group"],
  ["fern", "in-the-run", "facilitates a group of the run"],
  ["tess", "no-place", "the intake's lead, no place"],
  ["zach", "no-place", "an admin with no place"],
  ["nadia", "no-place", "the lead of the term's other intake"],
  ["lloyd", "no-place", "the intake's reviewer"],
  ["nobody", "no-place", "a member on nothing"],
];

// ---------------------------------------------------------------------------
// 1. The door
// ---------------------------------------------------------------------------

describe("1. the door: one function, for every reader", () => {
  test("open to everybody with an accepted place and no group told, with the place's facts", async () => {
    for (const [who, what] of HOLDERS) {
      const door = await doorOf(who);
      assert.equal(door.open, true, `${who} (${what}): ${JSON.stringify(door)}`);
      assert.deepEqual(
        { runId: door.place.runId, termId: door.place.termId, intakeId: door.place.intakeId, groupsGoOutOn: door.place.groupsGoOutOn },
        { runId: SPRING, termId: TERM, intakeId: INTAKE, groupsGoOutOn: "2027-02-05" },
        who,
      );
    }
    assert.deepEqual((await doorOf("ola")).place.sent, { outcome: "accept", groupsBy: "2027-02-04" });
    assert.deepEqual((await doorOf("ivo")).place.sent, { outcome: "invitation", groupsBy: null });
    assert.equal((await doorOf("pia")).place.sent, null);
  });

  test("shut to everybody else, each with why", async () => {
    for (const [who, why, what] of SHUT) {
      const door = await doorOf(who);
      assert.deepEqual(door, { open: false, why, place: null }, `${who} (${what})`);
    }
  });

  test("a view-as session reads nothing, and an account that does not stand holds no place", async () => {
    world.viewAs = true;
    try {
      assert.deepEqual(await doorOf("pia"), { open: false, why: "view-as", place: null });
    } finally {
      world.viewAs = false;
    }
    world.db.poke("users/pia", { role: "pending" });
    assert.deepEqual(await doorOf("pia"), { open: false, why: "no-standing", place: null });
  });

  test("a run being destroyed, or archived, is shut to all of them", async () => {
    world.db.poke(`courseRuns/${SPRING}`, { archived: true });
    for (const [who] of HOLDERS) assert.deepEqual(await doorOf(who), { open: false, why: "run-shut", place: null }, who);
  });

  test("Keira, placed and not told, is the run's own gate's the moment Publish tells them", async () => {
    world.db.poke(`courseEnrolments/${SPRING}__keira`, { allocatedEmailAt: new Date(NOW.getTime() - DAY) });
    assert.deepEqual(await doorOf("keira"), { open: false, why: "in-the-run", place: null });
  });
});

// ---------------------------------------------------------------------------
// 2. The gate and the layout
// ---------------------------------------------------------------------------

describe("2. the gate carries the place, never beside canLearn, and the layout lets them in", () => {
  test("for each holder: the place, and no other way in", async () => {
    for (const [who] of HOLDERS) {
      const access = await accessOf(who);
      assert.ok(access.placeNoGroup, who);
      assert.equal(access.canLearn, false, who);
      assert.equal(access.beforeGroups, null, who);
      assert.equal(guideDoor(access), "run", who);
      assert.equal((await draw(who, Learn.layout, { runId: SPRING }, { children: "[the page]" })).to, null, `${who} is sent away by the layout`);
    }
  });

  test("for everybody else: no place, and the layout sends them where it always has", async () => {
    for (const [who, , what] of SHUT) {
      const access = await accessOf(who);
      assert.equal(access?.placeNoGroup ?? null, null, `${who} (${what})`);
    }
    for (const who of ["uma", "gil", "ian", "pen", "rex", "nobody"]) {
      assert.equal((await draw(who, Learn.layout, { runId: SPRING }, { children: "[the page]" })).to, "/learn", who);
    }
    // Somebody told their group is in through the run's own gate, as today.
    const mo = await accessOf("mo");
    assert.equal(mo.canLearn, true);
    assert.equal(mo.placeNoGroup, null);
  });
});

// ---------------------------------------------------------------------------
// 3. The overview
// ---------------------------------------------------------------------------

/** Words that belong to a group, a session or another person on the Spring run, none of which a holder is handed. */
const NOT_THEIRS = ["Spring Tuesdays", "Spring Thursdays", "Room S1", "Fern", "Kai", "Adler", "Robertson", "Mo Lindgren", "Keira Doyle", "Gwen", "Paula", "Lena", TUESDAYS];

describe("3. the overview: the course as somebody with a place, and nothing of a group", () => {
  test("every holder is answered, with no group, no session, no meeting link and nothing of anybody else", async () => {
    for (const [who] of HOLDERS) {
      const { status, body } = await overviewOf(who);
      assert.equal(status, 200, `${who}: ${JSON.stringify(body)}`);
      assert.equal(body.group, null);
      assert.deepEqual(body.groups, []);
      assert.equal(body.enrolment, null);
      assert.equal(body.ownAttendance, null);
      assert.equal(body.beforeGroups, null);
      assert.deepEqual([body.askToSwap, body.askToSwapPicked, body.forkedWeekIds], [[], [], []]);
      assert.equal(body.access.isEnrolled || body.access.isFacilitator || body.access.isAdmin, false);
      assert.equal(typeof body.placeNoGroup?.sessionLine, "string");
      const words = JSON.stringify(body);
      for (const word of NOT_THEIRS) assert.ok(!words.includes(word), `${who} is handed "${word}"`);
      assert.ok(!/meetingUrl"\s*:\s*"/.test(words), `${who} is handed a meeting link`);
    }
  });

  test("the run's own plan, each week with its days and nothing of a session, and each week's open as it is for anybody taking part", async () => {
    const { body } = await overviewOf("pia");
    assert.deepEqual(
      body.weekSchedule.map((week) => [week.weekNumber, week.slotStartKey, week.dateKey, week.startTimeLocal, week.durationMinutes, week.location, week.open]),
      [
        [1, "2027-02-08", "", "", 0, "", true],
        [2, "2027-02-15", "", "", 0, "", true],
        [3, "2027-02-22", "", "", 0, "", false],
      ],
    );
    assert.deepEqual(body.weeks.map((week) => [week.weekNumber, week.published]), [[1, true], [2, true], [3, false]]);
    // This week of every week written as blocks, with no due day: due days wait for the group.
    const one = body.weeks.find((week) => week.weekNumber === 1);
    assert.equal(one.thisWeek.shape, "sections");
    assert.ok(one.thisWeek.rows.length > 0);
    for (const row of one.thisWeek.rows) assert.equal(row.due, null, JSON.stringify(row));
    // Their own picks in each week open to them, none yet, and open: a pick stays open until a session starts, and
    // they have none. Week 3, shut to them, carries none.
    for (const week of body.weeks.filter((each) => each.weekNumber < 3)) {
      assert.deepEqual(week.picks, { packs: {}, cases: {}, ready: [], open: true }, `week ${week.weekNumber}`);
    }
    assert.equal(body.weeks.find((week) => week.weekNumber === 3).picks, null);
    assert.deepEqual([one.work.dueAt, one.work.dueBy], [null, "no-group"]);
  });

  test("everybody the door is shut to is refused, as before", async () => {
    // The intake's lead is answered the course as staff (tests/course-intake-lead-reads-every-week.test.mjs).
    for (const who of ["uma", "gil", "ian", "pen", "rex", "nadia", "lloyd", "nobody"]) {
      assert.equal((await overviewOf(who)).status, 403, who);
    }
    assert.equal((await overviewOf(null)).status, 401);
  });

  test("somebody told their group reads exactly as before: their group, and no place with no group", async () => {
    const { status, body } = await overviewOf("mo");
    assert.equal(status, 200);
    assert.equal(body.group.name, "Spring Tuesdays");
    assert.equal("placeNoGroup" in body, false);
  });
});

// ---------------------------------------------------------------------------
// 4. "Your session"
// ---------------------------------------------------------------------------

describe("4. Your session: one sentence, from the tree's own words", () => {
  // The approved sentence, set as a paragraph: the dated form ends with a full stop, as the form by email does.
  test("the offer's own promised day while it is to come, else the run's day, else by email", async () => {
    assert.equal((await overviewOf("ola")).body.placeNoGroup.sessionLine, "Your group’s day, time and campus will be confirmed by Thu 4 Feb.");
    for (const who of ["pia", "keira", "ivo"]) {
      assert.equal((await overviewOf(who)).body.placeNoGroup.sessionLine, "Your group’s day, time and campus will be confirmed by Fri 5 Feb.", who);
    }
    // The offer's day gone, the run's still to come.
    mock.timers.setTime(new Date("2027-02-05T09:00:00Z").getTime());
    assert.equal((await overviewOf("ola")).body.placeNoGroup.sessionLine, "Your group’s day, time and campus will be confirmed by Fri 5 Feb.");
    // Both gone, and with no day on the run at all.
    mock.timers.setTime(new Date("2027-02-06T09:00:00Z").getTime());
    assert.equal((await overviewOf("ola")).body.placeNoGroup.sessionLine, "Your group’s day, time and campus will be confirmed by email.");
    world.db.poke(`courseRuns/${SPRING}`, { groupsGoOutOn: null });
    assert.equal((await overviewOf("pia")).body.placeNoGroup.sessionLine, "Your group’s day, time and campus will be confirmed by email.");
  });

  test("the function says it, and the card draws its heading and that sentence and nothing else", () => {
    assert.equal(yourSessionLine({ sent: null, groupsGoOutOn: "2027-02-05" }, "2027-02-01"), "Your group’s day, time and campus will be confirmed by Fri 5 Feb.");
    const html = renderToStaticMarkup(YourSessionCard({ line: "A sentence." }));
    assert.equal(YOUR_SESSION, "Your session");
    assert.equal(textOf(html), "Your session A sentence.");
    assert.doesNotMatch(html, /<a |<button/);
  });
});

// ---------------------------------------------------------------------------
// 5. The pages
// ---------------------------------------------------------------------------

describe("5. the pages: the course's home, every week, Start here and the Glossary", () => {
  // CHANGED ON PURPOSE with the rule for when a week opens: every week of the plan marked ready opens to them (weeks 1
  // and 2); week 3, not published and so not ready, answers "Week 3 isn't up yet." on the server.
  test("a holder opens the course's home and every week of the plan marked ready as somebody taking part", async () => {
    for (const [who] of HOLDERS) {
      const home = await draw(who, Learn.home, { runId: SPRING });
      assert.equal(home.to, null, `${who}: the course's home sent them to ${home.to}`);
      assert.equal(home.element.type.name, "RunHome");
      assert.deepEqual([home.element.props.isAdmin, home.element.props.canEmailCohort, home.element.props.viewAs], [false, false, false]);
      const shut = await draw(who, Learn.week, { runId: SPRING, n: "3" });
      assert.ok(shut.text.includes("Week 3 isn’t up yet.") && !shut.text.includes("Spring week three"), `${who}: ${shut.text}`);
      for (const n of ["1", "2"]) {
        const week = await draw(who, Learn.week, { runId: SPRING, n });
        assert.equal(week.to, null, `${who}: week ${n} sent them to ${week.to}`);
        assert.equal(week.element.type.name, "WeekView");
        assert.equal(week.element.props.viewerRole, "learner");
        assert.equal(week.element.props.weekNumber, Number(n));
        assert.deepEqual(week.element.props.sharedNotes, { sections: [] }, "no group's notes and never the run's comments");
        assert.equal("pairs" in week.element.props || "predictions" in week.element.props || "seeItAsHref" in week.element.props, false);
      }
      // A week past the plan's bounds goes home, as for anybody.
      assert.equal((await draw(who, Learn.week, { runId: SPRING, n: "03" })).to, `/learn/${SPRING}`);
    }
  });

  test("the course's home draws Your session where the session card goes, the weeks, and nothing of a group", async () => {
    const { body } = await overviewOf("ola");
    world.overview = { data: body, loading: false, error: null, reload() {} };
    const html = renderToStaticMarkup(createElement(RunHome, { runId: SPRING, isAdmin: false, canEmailCohort: false, viewAs: false, uid: "ola" }));
    const text = textOf(html);
    assert.ok(text.includes("Your session Your group’s day, time and campus will be confirmed by Thu 4 Feb."), text);
    assert.ok(text.includes("Spring week one") && text.includes("Spring week two"), text);
    for (const word of NOT_THEIRS) assert.ok(!text.includes(word), `the home draws "${word}"`);
    assert.doesNotMatch(text, /Your group(?!’s day)|Can’t make it|Leave the programme/);
  });

  test("the week page hands the same card, from the same sentence, to the right of a week in sections", () => {
    // WeekView reads its week in the browser; its one line for this reader is read off its source.
    const source = readFileSync(join(SRC, "features", "courses", "WeekView.tsx"), "utf8");
    assert.match(source, /placeNoGroup \? \(\s*<YourSessionCard line=\{placeNoGroup\.sessionLine\} \/>/);
  });

  test("Start here and the Glossary open to a holder, and the way back is the course's home", async () => {
    for (const Page of [Learn.startHere, Learn.glossary]) {
      const drawn = await draw("pia", Page, { runId: SPRING });
      assert.equal(drawn.to, null);
      assert.ok(drawn.html.includes(`href="/learn/${SPRING}"`), drawn.html.slice(0, 400));
    }
  });

  test("everybody the door is shut to is sent away from each, as before", async () => {
    for (const who of ["uma", "gil", "pen", "nobody"]) {
      for (const [Page, params] of [[Learn.home, { runId: SPRING }], [Learn.week, { runId: SPRING, n: "1" }], [Learn.startHere, { runId: SPRING }], [Learn.glossary, { runId: SPRING }]]) {
        assert.equal((await draw(who, Page, params)).to, "/learn", who);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Their own rows, and every write
// ---------------------------------------------------------------------------

/** Enough words for the written answer's 100. */
const ANSWER = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");

describe("6. their own work, in a week open to them, through every write route", () => {
  test("Pia ticks, reflects, answers and sends, finishes a task and leaves a link in week 1: each Pia's own row", async () => {
    const P = { runId: SPRING };
    const ok = (answer, what) => assert.equal(answer.status, 200, `${what}: ${JSON.stringify(answer.body)}`);
    ok(await asCourse("pia", R.ticks.PUT, { ...P, itemId: "src-s1" }, { weekId: "w01", completed: true }), "tick");
    ok(await asCourse("pia", R.reflections.PUT, { ...P, promptId: "rp-s1" }, { weekId: "w01", text: "A thought." }), "reflection");
    ok(await asCourse("pia", R.written.PUT, { ...P, answerId: "wa-s1" }, { weekId: "w01", text: ANSWER }), "written answer");
    ok(await asCourse("pia", R.send.POST, { ...P, answerId: "wa-s1" }, { weekId: "w01" }), "send");
    ok(await asCourse("pia", R.task.PUT, { ...P, taskId: "tk-s3" }, { weekId: "w01", text: "It was quick." }), "task");
    ok(await asCourse("pia", R.finish.POST, { ...P, taskId: "tk-s3" }, { weekId: "w01" }), "finish");
    ok(await asCourse("pia", R.linkBox.PUT, { ...P, boxId: "lb-s1" }, { weekId: "w01", linkUrl: "https://example.com/news" }), "link box");
    assert.ok(world.db.read(`courseProgress/${SPRING}__pia__src-s1`)?.completed, "the tick is Pia's own row");
    for (const item of ["rp-s1", "wa-s1", "tk-s3", "lb-s1"]) {
      assert.equal(world.db.read(`courseExerciseResponses/${SPRING}__pia__w01__${item}`)?.uid, "pia", item);
    }
    // Pia's own rows read back, for a week open to them.
    const mine = await call("pia", R.mine.GET, P, { course: true, query: "/x?week=1" });
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    assert.deepEqual(mine.body.responses.map((row) => row.exerciseId).sort(), ["lb-s1", "rp-s1", "tk-s3", "wa-s1"]);
  });

  test("a fill-in box in week 2 takes Ola's words too", async () => {
    const answer = await asCourse("ola", R.fillIn.PUT, { runId: SPRING, boxId: "fb-1" }, { weekId: "w02", text: "A plan." });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
  });

  test("week 3, not open to anybody taking part, takes nothing of theirs, and reads nothing back", async () => {
    const before = everything();
    const P = { runId: SPRING };
    const refused = [
      await asCourse("pia", R.ticks.PUT, { ...P, itemId: "src-s1" }, { weekId: "w03", completed: true }),
      await asCourse("pia", R.reflections.PUT, { ...P, promptId: "rp-s1" }, { weekId: "w03", text: "A thought." }),
      await asCourse("pia", R.written.PUT, { ...P, answerId: "wa-s1" }, { weekId: "w03", text: ANSWER }),
      await asCourse("pia", R.send.POST, { ...P, answerId: "wa-s1" }, { weekId: "w03" }),
      await asCourse("pia", R.task.PUT, { ...P, taskId: "tk-s3" }, { weekId: "w03", text: "It was quick." }),
      await asCourse("pia", R.finish.POST, { ...P, taskId: "tk-s3" }, { weekId: "w03" }),
      await asCourse("pia", R.linkBox.PUT, { ...P, boxId: "lb-s1" }, { weekId: "w03", linkUrl: "https://example.com/news" }),
      await call("pia", R.mine.GET, P, { course: true, query: "/x?week=3" }),
    ];
    for (const answer of refused) assert.equal(answer.status, 403, JSON.stringify(answer.body));
    assert.equal(everything(), before, "a refused write wrote something");
  });

  test("Pia picks a pack and marks ready for a pitch, as anybody taking part does, and the week page is handed both", async () => {
    const P = { runId: SPRING };
    const pick = await asCourse("pia", R.packs.PUT, { ...P, blockId: "co-2" }, { weekId: "w02", packId: "pk-4" });
    assert.equal(pick.status, 200, JSON.stringify(pick.body));
    const ready = await asCourse("pia", R.packs.PUT, { ...P, blockId: "cs-2" }, { weekId: "w02", ready: true });
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    for (const blockId of ["co-2", "cs-2"]) {
      const record = world.db.read(`coursePacksAndCases/${SPRING}__pia__${blockId}`);
      assert.deepEqual([record?.uid, record?.runId, record?.weekId], ["pia", SPRING, "w02"], blockId);
    }
    // The page reads them back, open to change: there is no session to close a pick.
    const { body } = await overviewOf("pia");
    const two = body.weeks.find((week) => week.weekNumber === 2);
    assert.deepEqual(two.picks, { packs: { "co-2": "pk-4" }, cases: {}, ready: ["cs-2"], open: true });
    // The page offers a press to anybody taking part, the holder included, so the route never tells them they are not.
    const blockWeek = readFileSync(join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"), "utf8");
    assert.match(blockWeek, /const beforeGroups = Boolean\(payload\.beforeGroups\) \|\| Boolean\(payload\.placeNoGroup\);/);
    assert.match(blockWeek, /const mayWrite = learner \? learner\.status === "active" : asFacilitator \|\| beforeGroups;/);
    for (const answer of [pick, ready]) assert.ok(!JSON.stringify(answer.body).includes("Only somebody taking part"));
  });

  test("everybody the door is shut to writes nothing, a pick or a ready mark included", async () => {
    const before = everything();
    for (const who of ["uma", "gil", "pen", "tess", "nobody"]) {
      assert.equal((await asCourse(who, R.packs.PUT, { runId: SPRING, blockId: "co-2" }, { weekId: "w02", packId: "pk-4" })).status, 403, who);
      assert.equal((await asCourse(who, R.packs.PUT, { runId: SPRING, blockId: "cs-2" }, { weekId: "w02", ready: true })).status, 403, who);
      assert.equal((await asCourse(who, R.ticks.PUT, { runId: SPRING, itemId: "src-s1" }, { weekId: "w01", completed: true })).status, 403, who);
      assert.equal((await asCourse(who, R.reflections.PUT, { runId: SPRING, promptId: "rp-s1" }, { weekId: "w01", text: "x" })).status, 403, who);
      assert.equal((await asCourse(who, R.task.PUT, { runId: SPRING, taskId: "tk-s3" }, { weekId: "w01", text: "x" })).status, 403, who);
    }
    assert.equal(everything(), before);
  });

  test("a view-as session writes nothing, refused before anything is read", async () => {
    const before = everything();
    const answer = await asCourse("pia", R.ticks.PUT, { runId: SPRING, itemId: "src-s1" }, { weekId: "w01", completed: true }, { viewAs: true });
    assert.equal(answer.status, 403);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 7. See it as
// ---------------------------------------------------------------------------

describe("7. \"See it as\" somebody with a place and no group yet draws the same as the real person", () => {
  test("the payload is the real holder's, field for field, with nothing done", async () => {
    const real = await overviewOf("pia");
    assert.equal(real.status, 200);
    world.course = true;
    try {
      const run = await seeAsRun.readSeeAsRun(world.courseDb, SPRING);
      const place = await seeAsReader.placeOfNobody(world.courseDb, run);
      assert.equal(place?.kind, "no-group");
      const drawn = structuredClone(await seeAsPayload.seeAsPayload(world.courseDb, run, "no-group", null, place, new Date()));
      assert.deepEqual(drawn, real.body);
    } finally {
      world.course = false;
    }
  });

  test("the page: Your session on the right of a week in sections, no staff line, and every week of the plan opens", async () => {
    for (const n of ["1", "2"]) {
      const drawn = await draw("zach", SeeAs.week, { runId: SPRING, role: "no-group", n });
      assert.equal(drawn.to, null);
      // Week 1 is in sections, so it has the right-hand column; week 2 has its own This week table and none.
      if (n === "1") assert.ok(drawn.text.includes("Your session Your group’s day, time and campus will be confirmed by Fri 5 Feb."), drawn.text);
      assert.ok(!drawn.text.includes("This follows today’s rules"), drawn.text);
      assert.ok(!drawn.text.includes("can’t open this page today"), drawn.text);
      for (const word of NOT_THEIRS) assert.ok(!drawn.text.includes(word), `See it as draws "${word}"`);
    }
    const start = await draw("tess", SeeAs.startHere, { runId: SPRING, role: "no-group" });
    assert.ok(!start.text.includes("can’t open this page today"), start.text);
  });

  test("the course home: opened as the door opens it, with Your session where the session card goes, never can't open", async () => {
    const home = await draw("zach", SeeAs.home, { runId: SPRING, role: "no-group" });
    assert.equal(home.to, null);
    assert.ok(!home.text.includes("can’t open this page today"), home.text.slice(0, 600));
    assert.ok(home.text.includes("Your session Your group’s day, time and campus will be confirmed by Fri 5 Feb."), home.text.slice(0, 900));
    for (const word of NOT_THEIRS) assert.ok(!home.text.includes(word), `See it as's home draws "${word}"`);
  });
});

// ---------------------------------------------------------------------------
// 8. A combined form is as it was
// ---------------------------------------------------------------------------

describe("8. on a combined form the door never answers", () => {
  test("every reader of Autumn's run is answered no-intake, and the gate carries no such place", async () => {
    for (const who of ["chloe", "rahul", "claudia", "zach", "nobody", "pia", "ola"]) {
      world.course = true;
      try {
        const door = await placeNoGroupDoorFor(world.courseDb, w.sessionOf(who), RUN.agi);
        assert.deepEqual(door, { open: false, why: "no-intake", place: null }, who);
      } finally {
        world.course = false;
      }
      const access = await accessOf(who, RUN.agi);
      assert.equal(access?.placeNoGroup ?? null, null, who);
    }
  });
});
