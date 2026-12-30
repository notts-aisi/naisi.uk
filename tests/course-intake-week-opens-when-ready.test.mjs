/**
 * WHETHER A WEEK IS OPEN, ON A COURSE OF A PER-COURSE TERM: one function
 * (`weekOpensTo`), asked by every gate. A week marked ready is open to
 * anybody holding a place, told their group or not, from the moment it is
 * marked; a week not marked ready is shut to them, whatever `published` says,
 * past or not; staff (an admin, a facilitator, the course's lead) read every
 * week. A course on the combined form keeps exactly its rule.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: the AGI Strategy intake of
 * Spring 2027 names the Spring run; Tess leads it; Fern facilitates Spring
 * Tuesdays, where Mo is told their place; Pia holds the run's accepted row and
 * no group. Laid on here: four taught weeks on the Spring run, week 1 in
 * sections and marked ready, week 2 with its own This week table, published
 * and not marked ready, week 3 in sections and not published, and week 4 in
 * the plan with no page. Autumn's AGI Strategy run (the combined form), with
 * Chloe told their place in Group B and weeks 1 to 4 published and none of them
 * marked ready, is the course whose rule does not change. The clock is Mon 8
 * Feb 2027, 8am: the Spring run's first week.
 *
 * ## What this guards
 *
 *  1. THE FUNCTION, as a table.
 *  2. THE OVERVIEW: each week's `open` for every reader, and a week shut to a
 *     participant carrying nothing of its content, for a week in sections and
 *     a table week; staff are handed every week whole, with each week's
 *     `open` as before (published).
 *  3. A WEEK'S ADDRESS: a shut week and a week with no page answer the same,
 *     on the server, with no title and no content; staff open each.
 *  4. EVERY WRITE AND THE OWN ROWS: refused in a shut week, a week taken back
 *     to not ready included, for somebody taking part; a facilitator works in
 *     every week.
 *  5. THE LISTS AGREE: the list of weeks, the ways either side, Home's and the
 *     programme page's card, and the progress page count what the function
 *     opens, while what they point at follows the calendar.
 *  6. THE REMINDERS list what is left of a week open to them only; the
 *     session's own reminder goes, ready or not.
 *  7. A COMBINED FORM keeps its rule: a published week open at once.
 *  8. THE EMAILS, REMIND, THE OTHER ROUTES, the public page, the give-out and
 *     the line beside Mark ready ask the same function.
 *  9. TELL PEOPLE ABOUT IT offers nobody and sends nothing about a week shut
 *     to the people taking part, as the course's lead and as an admin; a
 *     combined form's week is told about as before.
 * 10. THE READING LIST and THE COMMENTS LANE hand nothing of a shut week.
 * 11. A READ OF THE TERMS THAT FAILS never shuts a combined form's week; with
 *     the forms unread too, it is an error.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { COURSE, NOW as AUTUMN_NOW, RUN, SPRING, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

/** Mon 8 Feb 2027, 8am in London: the first day of the Spring run's first week. */
const NOW = new Date("2027-02-08T08:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekOpensWhenReady");
const { world, call, courseRoute, loadTs, draw, everything } = w;

const R = {
  overview: await courseRoute("runs", "[runId]", "overview"),
  mine: await courseRoute("runs", "[runId]", "my-exercises"),
  ticks: await courseRoute("runs", "[runId]", "ticks", "[itemId]"),
  reflections: await courseRoute("runs", "[runId]", "reflections", "[promptId]"),
  written: await courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  task: await courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  linkBox: await courseRoute("runs", "[runId]", "link-boxes", "[boxId]"),
};
const { weekOpensTo } = await loadTs(join("lib", "courses", "weekOpens.ts"));
const { weekRowsOf } = await loadTs(join("features", "courses", "weekly", "weekRows.ts"));
const { progressRows } = await loadTs(join("app", "(app)", "learn", "[runId]", "progress", "ProgressBody.tsx"));
const { weekRemindersJob } = await loadTs(join("lib", "scheduler", "jobs", "weekReminders.ts"));
const WeekPage = (await loadTs(join("app", "(app)", "learn", "[runId]", "weeks", "[n]", "page.tsx"))).default;

const W = (n, runId = SPRING) => `courseRuns/${runId}/weeks/w0${n}`;

function seed() {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = {
    ...s[`courseRuns/${SPRING}`],
    status: "running",
    groupsGoOutOn: "2027-02-01",
    weekPlan: [1, 2, 3, 4].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
  };
  s[W(1)] = { ...syntheticWeekDoc({ weekNumber: 1 }), title: "Spring week one", blocks: sectionedWeekBlocks(), published: true, ready: true };
  s[W(2)] = { ...syntheticWeekDoc({ weekNumber: 2 }), title: "Spring week two, published", published: true };
  s[W(3)] = { ...syntheticWeekDoc({ weekNumber: 3 }), title: "Spring week three, a draft", blocks: sectionedWeekBlocks(), published: false };
  w.reset(s);
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
});

const asCourse = (who, handler, params, body) => call(who, handler, params, { course: true, body });
async function overviewOf(who, runId = SPRING) {
  const answer = await call(who, R.overview.GET, { runId }, { course: true });
  assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
  return answer.body;
}
const openOf = (body) => body.weekSchedule.map((week) => [week.weekNumber, week.open]);

// ---------------------------------------------------------------------------
// 1. The function
// ---------------------------------------------------------------------------

describe("1. the one function", () => {
  test("its whole table", () => {
    const ready = { published: true, ready: true };
    const published = { published: true };
    const marked = { published: false, ready: true };
    const draft = { published: false };
    // Staff read every week there is.
    for (const week of [ready, published, marked, draft]) {
      assert.equal(weekOpensTo(week, "staff", true), true);
      assert.equal(weekOpensTo(week, "staff", false), true);
    }
    // A per-course term: ready alone opens a week to somebody taking part; published does not.
    assert.deepEqual([ready, published, marked, draft].map((week) => weekOpensTo(week, "participant", true)), [true, false, false, false]);
    // A combined form: published opens it at once, as before.
    assert.deepEqual([ready, published, marked, draft].map((week) => weekOpensTo(week, "participant", false)), [true, true, false, false]);
    // Week 1's door on a combined form: ready.
    assert.deepEqual([ready, published, marked, draft].map((week) => weekOpensTo(week, "before-groups", false)), [true, false, false, false]);
    // A week with no page opens to nobody taking part; staff read what there is (the page says there is none).
    for (const reader of ["participant", "before-groups"]) {
      assert.equal(weekOpensTo(null, reader, true), false);
      assert.equal(weekOpensTo(null, reader, false), false);
    }
    assert.equal(weekOpensTo(null, "staff", true), true);
  });
});

// ---------------------------------------------------------------------------
// 2. The overview
// ---------------------------------------------------------------------------

describe("2. the overview: open by the function, and nothing of a shut week to a participant", () => {
  test("for somebody taking part, week 1 is open and weeks 2 and 3 are not; week 4 has no page", async () => {
    for (const who of ["mo", "pia"]) {
      assert.deepEqual(openOf(await overviewOf(who)), [[1, true], [2, false], [3, false], [4, false]], who);
    }
  });

  test("staff, who open every week, are told which weeks are published, as before", async () => {
    for (const who of ["zach", "tess", "fern"]) {
      assert.deepEqual(openOf(await overviewOf(who)), [[1, true], [2, true], [3, false], [4, false]], who);
    }
  });

  test("a participant is handed nothing of weeks 2 (its own table) and 3 (in sections) but their number, title and published", async () => {
    for (const who of ["mo", "pia"]) {
      const body = await overviewOf(who);
      for (const n of [2, 3]) {
        const week = body.weeks.find((each) => each.weekNumber === n);
        assert.deepEqual(
          [week.thisWeek, week.countableIds, week.estimatedMinutes, week.work, week.feedback, week.picks, "handOut" in week],
          [null, [], null, null, null, null, false],
          `${who}, week ${n}`,
        );
      }
      const words = JSON.stringify(body.weeks.filter((each) => each.weekNumber !== 1));
      for (const part of ["Read: two short pieces", "Try the tool", "Parts 1 to 3 below", "Your written answer"]) {
        assert.ok(!words.includes(part), `${who} is handed "${part}" of a shut week`);
      }
      // Week 1, open, carries its This week.
      assert.ok(body.weeks.find((each) => each.weekNumber === 1).thisWeek);
    }
  });

  test("staff are handed every week whole", async () => {
    for (const who of ["zach", "tess", "fern"]) {
      const body = await overviewOf(who);
      assert.ok(body.weeks.find((each) => each.weekNumber === 3).thisWeek, who);
    }
  });

  test("a week taken back to not ready is shut again, work in it included", async () => {
    const tick = await asCourse("mo", R.ticks.PUT, { runId: SPRING, itemId: "src-s1" }, { weekId: "w01", completed: true });
    assert.equal(tick.status, 200, JSON.stringify(tick.body));
    world.db.poke(W(1), { ready: false });
    const body = await overviewOf("mo");
    assert.deepEqual(openOf(body).slice(0, 1), [[1, false]]);
    assert.equal(body.weeks.find((each) => each.weekNumber === 1).thisWeek, null);
  });
});

// ---------------------------------------------------------------------------
// 3. A week's address
// ---------------------------------------------------------------------------

describe("3. a week's address: decided on the server, before anything of the week is read", () => {
  test("a week not ready and a week with no page answer the same, with no title and no content", async () => {
    for (const who of ["mo", "pia"]) {
      const drawn = [];
      for (const n of [2, 3, 4]) {
        const page = await draw(who, WeekPage, { runId: SPRING, n: String(n) });
        assert.equal(page.to, null, `${who}, week ${n}`);
        assert.ok(page.text.includes(`Week ${n} isn’t up yet.`), page.text);
        assert.ok(page.html.includes(`href="/learn/${SPRING}"`) && page.text.includes("Back to the course"), page.html);
        for (const title of ["Spring week two", "Spring week three", "How sure are you"]) assert.ok(!page.text.includes(title), page.text);
        drawn.push(page.html.replace(`Week ${n}`, "Week N"));
      }
      assert.equal(new Set(drawn).size, 1, `${who}: a draft and a week with no page read differently`);
      // Week 1, ready, is the member's own page.
      const one = await draw(who, WeekPage, { runId: SPRING, n: "1" });
      assert.equal(one.element.type.name, "WeekView", who);
    }
  });

  test("staff open each week's page; a number past the plan is as before", async () => {
    for (const who of ["zach", "tess", "fern"]) {
      for (const n of ["2", "3", "4"]) assert.equal((await draw(who, WeekPage, { runId: SPRING, n })).element?.type.name, "WeekView", `${who}, week ${n}`);
    }
    assert.equal((await draw("mo", WeekPage, { runId: SPRING, n: "5" })).element?.type.name, "WeekView");
  });
});

// ---------------------------------------------------------------------------
// 4. Every write and the own rows
// ---------------------------------------------------------------------------

describe("4. a shut week takes no work from somebody taking part, and hands none back", () => {
  test("Mo and Pia: refused in week 2, in Home's own sentence, and nothing is written", async () => {
    const before = everything();
    for (const who of ["mo", "pia"]) {
      const answers = [
        await asCourse(who, R.ticks.PUT, { runId: SPRING, itemId: "src-2" }, { weekId: "w02", completed: true }),
        await asCourse(who, R.reflections.PUT, { runId: SPRING, promptId: "rp-3" }, { weekId: "w02", text: "x" }),
        await asCourse(who, R.written.PUT, { runId: SPRING, answerId: "wa-1" }, { weekId: "w02", text: "x" }),
        await asCourse(who, R.task.PUT, { runId: SPRING, taskId: "tk-s3" }, { weekId: "w03", text: "x" }),
        await asCourse(who, R.linkBox.PUT, { runId: SPRING, boxId: "lb-s1" }, { weekId: "w03", linkUrl: "https://example.com/x" }),
        await call(who, R.mine.GET, { runId: SPRING }, { course: true, query: "/x?week=2" }),
      ];
      for (const answer of answers) assert.equal(answer.status, 403, `${who}: ${JSON.stringify(answer.body)}`);
    }
    assert.equal((await asCourse("mo", R.ticks.PUT, { runId: SPRING, itemId: "src-2" }, { weekId: "w02", completed: true })).body.error, "Week 2 isn’t up yet.");
    assert.equal(everything(), before);
  });

  test("week 1, ready, takes Mo's work; taken back to not ready, it takes none", async () => {
    assert.equal((await asCourse("mo", R.reflections.PUT, { runId: SPRING, promptId: "rp-s1" }, { weekId: "w01", text: "A thought." })).status, 200);
    world.db.poke(W(1), { ready: false });
    assert.equal((await asCourse("mo", R.reflections.PUT, { runId: SPRING, promptId: "rp-s1" }, { weekId: "w01", text: "Another." })).status, 403);
    assert.equal((await call("mo", R.mine.GET, { runId: SPRING }, { course: true, query: "/x?week=1" })).status, 403);
  });

  test("a facilitator, who reads every week, works in week 2 as themselves", async () => {
    const answer = await asCourse("fern", R.reflections.PUT, { runId: SPRING, promptId: "rp-3" }, { weekId: "w02", text: "A facilitator's own." });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
  });
});

// ---------------------------------------------------------------------------
// 5. The lists agree
// ---------------------------------------------------------------------------

describe("5. the list of weeks, the ways either side, the cards and the progress page follow the function", () => {
  test("the list of weeks shuts weeks 2 to 4 for Mo, and counts nothing of them", async () => {
    const body = await overviewOf("mo");
    const rows = weekRowsOf(body, 1, () => 0, NOW, { beforeFirstSession: false, takesPart: true });
    assert.deepEqual(rows.map((row) => [row.weekNumber, row.state === "shut"]), [[1, false], [2, true], [3, true], [4, true]]);
    for (const row of rows.filter((each) => each.state === "shut")) assert.equal(row.of, null);
  });

  test("the progress page counts week 1 alone, the one open to Mo", async () => {
    const body = await overviewOf("mo");
    const rows = progressRows({ weeks: body.weeks, currentWeekNumber: 1, byWeek: new Map(), byItemId: new Map(), joinedWeek: 1, schedule: body.weekSchedule, now: NOW });
    assert.deepEqual(rows.map((row) => row.weekNumber), [1]);
  });

  test("what the pages point at is the calendar's week: this week is week 1, and the week after is week 2, shut", async () => {
    const body = await overviewOf("mo");
    assert.equal(body.currentWeek.weekNumber, 1);
    const next = body.weekSchedule.find((week) => week.weekNumber === 2);
    assert.equal(next.open, false, "the way to week 2, and the cards pointing at it, say it is not up yet");
    mock.timers.setTime(new Date("2027-02-15T08:00:00Z").getTime());
    const later = await overviewOf("mo");
    assert.equal(later.currentWeek.weekNumber, 2, "the calendar moves on whether or not the week is ready");
  });
});

// ---------------------------------------------------------------------------
// 6. The reminders
// ---------------------------------------------------------------------------

async function runReminders(when) {
  mock.timers.setTime(new Date(when).getTime());
  world.course = true;
  try {
    return await weekRemindersJob.handler({
      now: new Date(when),
      budget: { remainingMs: () => 20_000, expired: () => false },
      log: () => {},
      policy: { reclaimAfterMinutes: Math.max(weekRemindersJob.reclaimAfterMinutes, 5), maxAttempts: 3 },
      maxPerTick: weekRemindersJob.maxPerTick,
      maxLateHours: weekRemindersJob.maxLateHours,
    });
  } finally {
    world.course = false;
  }
}
const settle = async () => {
  for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
};
/** Mo's reminder about Spring Tuesdays' session on Tue 9 Feb, sent the day before at 9am. */
const DAY_BEFORE = "2027-02-08T09:00:00Z";
const mosMail = () => world.mail.filter((message) => message.to === "mo@example.com");

describe("6. the reminders: what is left only of a week open to them; the session's own reminder goes, ready or not", () => {
  test("week 1 ready: Mo's reminder lists what is left of it", async () => {
    await runReminders(DAY_BEFORE);
    await settle();
    assert.equal(mosMail().length, 1, JSON.stringify(world.mail.map((message) => message.to)));
    assert.ok(JSON.stringify(mosMail()[0]).includes("Week 1 isn’t finished yet:"), JSON.stringify(mosMail()[0]).slice(0, 2000));
  });

  test("week 1 published and not ready: the session's reminder still goes, listing nothing of week 1", async () => {
    world.db.poke(W(1), { ready: false });
    await runReminders(DAY_BEFORE);
    await settle();
    assert.equal(mosMail().length, 1, JSON.stringify(world.mail.map((message) => message.to)));
    const words = JSON.stringify(mosMail()[0]);
    assert.ok(words.includes("Spring Tuesdays’s week 1 session is on Tue 9 Feb"), words.slice(0, 2000));
    assert.ok(!words.includes("Week 1 isn’t finished yet:"), words.slice(0, 2000));
  });
});

// ---------------------------------------------------------------------------
// 7. A combined form
// ---------------------------------------------------------------------------

describe("7. on a combined form a published week opens at once, as before, whatever is stored", () => {
  test("Chloe's weeks 1 to 4 are open, none of them marked ready, and their content is handed to Chloe", async () => {
    mock.timers.setTime(AUTUMN_NOW.getTime());
    const body = await overviewOf("chloe", RUN.agi);
    const open = new Map(openOf(body));
    for (const week of body.weeks) {
      assert.equal(open.get(week.weekNumber) ?? false, week.published && open.has(week.weekNumber), `week ${week.weekNumber}`);
    }
    assert.ok(body.weeks.some((week) => week.published && week.thisWeek !== null), "a published week in blocks carries its This week");
    // Chloe's own week 3 (published, not marked ready) takes their work, as before.
    const answer = await asCourse("chloe", R.reflections.PUT, { runId: RUN.agi, promptId: "rp-1" }, { weekId: "w03", text: "As before." });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    // Chloe's week 3 page is the member's own, decided in the browser as before.
    assert.equal((await draw("chloe", WeekPage, { runId: RUN.agi, n: "3" })).element.type.name, "WeekView");
  });
});

// ---------------------------------------------------------------------------
// 8. Every other way into a week asks the same function
// ---------------------------------------------------------------------------

const lib = {
  load: await loadTs(join("lib", "courses", "groupWeekWork", "load.ts")),
  earlier: await loadTs(join("lib", "courses", "groupWeekWork", "earlier.ts")),
  remindWords: await loadTs(join("lib", "courses", "groupWeekWork", "words.ts")),
  courses: await loadTs(join("lib", "firestore", "courses.ts")),
  groups: await loadTs(join("lib", "firestore", "courseGroups.ts")),
  draw: await loadTs(join("lib", "courses", "packsAndCases", "readers.ts")),
  fetchCourses: await loadTs(join("features", "courses", "fetchCourses.ts")),
  weeksWords: await loadTs(join("lib", "courses", "weeksTab", "words.ts")),
};
const R2 = {
  task: await courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  exercise: await courseRoute("runs", "[runId]", "exercises", "[exerciseId]", "submit"),
};
/** A library function asked as the server asks it. */
async function onServer(work) {
  world.course = true;
  try {
    return await work();
  } finally {
    world.course = false;
  }
}
const runOf = (runId) => lib.courses.normalizeCourseRun(runId, world.db.read(`courseRuns/${runId}`));
const groupOf = (groupId) => lib.groups.normalizeCourseGroup(groupId, world.db.read(`courseGroups/${groupId}`));

describe("8. the emails, Remind, the other routes, a week past the plan, the public page and the give-out ask the one function", () => {
  test("the weekly email's earlier weeks never name a week shut to them; marked ready, it is named", async () => {
    // Wed 17 Feb: weeks 1 and 2 of Spring Tuesdays have met; Mo has done nothing in either.
    const now = new Date("2027-02-17T12:00:00Z");
    mock.timers.setTime(now.getTime());
    const ask = () => onServer(() => lib.earlier.earlierWeeksNotDone(world.courseDb, { run: runOf(SPRING), group: groupOf(TUESDAYS), weekNumber: 3, uids: ["mo"], now }));
    assert.deepEqual((await ask()).get("mo"), [1], "week 2, published and not ready, is named");
    world.db.poke(W(2), { ready: true });
    assert.deepEqual((await ask()).get("mo"), [1, 2]);
  });

  test("Remind refuses a week shut to the people taking part, in its own staff sentence", async () => {
    const read = (n) => onServer(() => lib.load.readGroupWeek(world.courseDb, { run: runOf(SPRING), group: groupOf(TUESDAYS), weekNumber: n, uids: ["mo"], now: NOW }));
    assert.deepEqual(await read(2), { ok: false, why: "notReady" });
    assert.equal(lib.remindWords.REMIND_REFUSAL.notReady, "That week isn’t marked ready yet, so there’s nothing to remind anybody about.");
    assert.equal((await read(1)).ok, true);
  });

  test("a week shut while the page is open is refused in one sentence, whichever route, for a told learner and a place with no group", async () => {
    const answers = [
      await asCourse("mo", R2.task.PUT, { runId: SPRING, taskId: "tk-s3" }, { weekId: "w03", text: "x" }),
      await asCourse("mo", R.ticks.PUT, { runId: SPRING, itemId: "src-2" }, { weekId: "w02", completed: true }),
      await asCourse("pia", R.ticks.PUT, { runId: SPRING, itemId: "src-2" }, { weekId: "w02", completed: true }),
      await asCourse("pia", R2.task.PUT, { runId: SPRING, taskId: "tk-s3" }, { weekId: "w03", text: "x" }),
      await asCourse("mo", R2.exercise.POST, { runId: SPRING, exerciseId: "ex-1" }, { weekId: "w02", text: "x" }),
    ];
    for (const answer of answers) {
      assert.equal(answer.status, 403, JSON.stringify(answer.body));
      assert.match(answer.body.error, /^Week [23] isn’t up yet\.$/, JSON.stringify(answer.body));
    }
    // Somebody with no place is refused as before.
    assert.notEqual((await asCourse("nobody", R2.task.PUT, { runId: SPRING, taskId: "tk-s3" }, { weekId: "w03", text: "x" })).body.error, "Week 3 isn’t up yet.");
  });

  test("a week stored past the run's plan opens only as any other does", async () => {
    world.db.seed(W(6), { ...syntheticWeekDoc({ weekNumber: 6 }), title: "Spring week six, past the plan", published: true });
    const page = await draw("mo", WeekPage, { runId: SPRING, n: "6" });
    assert.ok(page.text.includes("Week 6 isn’t up yet.") && !page.text.includes("past the plan"), page.text);
    world.db.poke(W(6), { ready: true });
    assert.equal((await draw("mo", WeekPage, { runId: SPRING, n: "6" })).element?.type.name, "WeekView");
  });

  test("the public page shows a per-course course's week only once it is ready; a combined form's every published week, as before", async () => {
    world.db.poke(`courses/${COURSE.agi}`, { status: "published", showcaseRunId: SPRING });
    const spring = await onServer(() => lib.fetchCourses.getPublishedCourse(COURSE.agi));
    assert.deepEqual(spring.weeks.map((week) => week.weekNumber), [1]);
    world.db.poke(`courses/${COURSE.agi}`, { showcaseRunId: RUN.agi });
    const autumn = await onServer(() => lib.fetchCourses.getPublishedCourse(COURSE.agi));
    const published = world.db.paths().filter((path) => path.startsWith(`courseRuns/${RUN.agi}/weeks/`) && world.db.read(path).published === true).length;
    assert.equal(autumn.weeks.length, published);
    assert.ok(autumn.weeks.some((week) => week.ready !== true), "a published week not marked ready is public on a combined form");
  });

  test("the facilitators' give-out has no close on a per-course course; a combined form's keeps it", async () => {
    const spring = await onServer(() => lib.draw.readDrawRoster(world.courseDb, SPRING, groupOf(TUESDAYS), { isAdmin: false }, NOW));
    assert.equal(spring.closesAt, null);
    const autumnGroup = world.db.paths().find((path) => path.startsWith("courseGroups/") && world.db.read(path).runId === RUN.agi);
    const autumn = await onServer(() => lib.draw.readDrawRoster(world.courseDb, RUN.agi, groupOf(autumnGroup.split("/")[1]), { isAdmin: false }, NOW));
    assert.ok(autumn.closesAt instanceof Date);
  });

  // CHANGED ON PURPOSE: the line said "…their session is less than 6 days away.", untrue from 9am six days before a
  // 6pm session, when it is shown first; it now says what is true for the whole of the window, by date.
  test("beside Mark ready: the words, true from the window's first moment, and no group whose email would stay held", async () => {
    assert.equal(
      lib.weeksWords.readySendsEmailWords(2, ["Spring Tuesdays", "Spring Thursdays"]),
      "Marking it ready sends week 2’s email to Spring Tuesdays and Spring Thursdays shortly: it was due to go 6 days before their sessions.",
    );
    assert.equal(lib.weeksWords.readySendsEmailWords(2, ["Spring Tuesdays"]), "Marking it ready sends week 2’s email to Spring Tuesdays shortly: it was due to go 6 days before its session.");
    const onReady = await loadTs(join("lib", "courses", "weekEmails", "onReady.ts"));
    const named = (at) => onServer(() => onReady.groupsEmailedOnReady(world.courseDb, runOf(SPRING), 2, new Date(at)));
    // Off its schedule, nobody.
    assert.deepEqual(await named("2027-02-10T12:00:00Z"), []);
    world.db.seed("config/scheduler", { jobs: { "courses-next-week-email": { enabled: true } } });
    // Spring Tuesdays meets for week 2 on Tue 16 Feb at 6pm: its email fell due at 9am on Wed 10 Feb, and the line
    // is shown from then (Spring Thursdays' falls due on Fri 12 Feb).
    assert.deepEqual(await named("2027-02-10T08:59:00Z"), []);
    assert.deepEqual(await named("2027-02-10T09:00:00Z"), ["Spring Tuesdays"]);
    assert.deepEqual(await named("2027-02-12T09:00:00Z"), ["Spring Tuesdays", "Spring Thursdays"]);
    // A group with its own copy of the week, not published, keeps its email held when the run's week is marked
    // ready, so it is not named; published, it is.
    world.db.seed(`courseGroups/${TUESDAYS}/weeks/w02`, { ...world.db.read(W(2)), published: false });
    assert.deepEqual(await named("2027-02-10T12:00:00Z"), []);
    world.db.poke(`courseGroups/${TUESDAYS}/weeks/w02`, { published: true });
    assert.deepEqual(await named("2027-02-10T12:00:00Z"), ["Spring Tuesdays"]);
  });
});

// ---------------------------------------------------------------------------
// 9. Telling people about a saved change
// ---------------------------------------------------------------------------

const R3 = {
  editor: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "editor"),
  block: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks", "[blockId]"),
  tell: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "tell"),
  comments: await courseRoute("runs", "[runId]", "comments"),
};
const { TELL_REFUSAL } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const ask = (who, handler, params, { body, query = "" } = {}) => call(who, handler, params, { body, course: true, query });

/** A save of one source's title in a week, as the Weeks tab makes it, by `who`: its id. */
async function savedChange(who, runId, weekId) {
  const opened = await ask(who, R3.editor.GET, { runId, weekId });
  assert.equal(opened.status, 200, JSON.stringify(opened.body));
  const source = opened.body.items.find((item) => item.blockId === "src-1");
  const changed = await ask(who, R3.block.PATCH, { runId, weekId, blockId: "src-1" }, {
    body: { base: source.fingerprint, fields: { title: `A field guide to base rates, as ${who} saved it` } },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  return changed.body.saveId;
}

describe("9. Tell people about it: who a week is open for is the one function's answer, not whether it is published", () => {
  test("the staff line, exactly", () => {
    assert.equal(TELL_REFUSAL.notReady, "This week isn’t marked ready, so nobody with a place can open it yet and there’s nobody to tell.");
  });

  for (const who of ["tess", "zach"]) {
    test(`a per-course course's week published and not marked ready, as ${who === "tess" ? "the course's lead" : "an admin"}: nobody is offered, with why, and no notice or test goes`, async () => {
      const saveId = await savedChange(who, SPRING, "w02");
      const at = { runId: SPRING, weekId: "w02" };
      const preview = await ask(who, R3.tell.GET, at, { query: `?save=${saveId}` });
      assert.equal(preview.status, 200, JSON.stringify(preview.body));
      assert.deepEqual(
        [preview.body.live, preview.body.canTell, preview.body.nobodyOnly, preview.body.choices.map((choice) => choice.audience)],
        [false, false, TELL_REFUSAL.notReady, ["nobody"]],
      );
      const before = everything();
      for (const body of [
        { save: saveId, audience: "open", count: 4 },
        { save: saveId, audience: "started", count: 0 },
        { save: saveId, audience: "programme", count: 4 },
        { save: saveId, test: true },
      ]) {
        const pressed = await ask(who, R3.tell.POST, at, { body });
        assert.deepEqual([pressed.status, pressed.body.error], [400, TELL_REFUSAL.notReady], JSON.stringify(body));
      }
      assert.equal(world.mail.length, 0);
      assert.equal(everything(), before, "nothing is claimed or recorded");
    });
  }

  test("marked ready, the same save can be told, and the link it carries opens week 2 to the people it reaches", async () => {
    const saveId = await savedChange("tess", SPRING, "w02");
    world.db.poke(W(2), { ready: true });
    const at = { runId: SPRING, weekId: "w02" };
    const preview = await ask("tess", R3.tell.GET, at, { query: `?save=${saveId}` });
    assert.deepEqual([preview.body.live, preview.body.canTell, preview.body.nobodyOnly], [true, true, null]);
    const open = preview.body.choices.find((choice) => choice.audience === "open");
    assert.ok(open.count > 0, JSON.stringify(preview.body.choices));
    const sent = await ask("tess", R3.tell.POST, at, { body: { save: saveId, audience: "open", count: open.count } });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(mosMail().length, 1);
    assert.ok(JSON.stringify(mosMail()[0]).includes(`/learn/${SPRING}/weeks/2`));
    assert.equal((await draw("mo", WeekPage, { runId: SPRING, n: "2" })).element?.type.name, "WeekView");
  });

  for (const who of ["claudia", "zach"]) {
    test(`a combined form's week published and not marked ready, as ${who === "claudia" ? "the programme's lead" : "an admin"}: offered and told as before`, async () => {
      mock.timers.setTime(AUTUMN_NOW.getTime());
      const saveId = await savedChange(who, RUN.agi, "w03");
      const at = { runId: RUN.agi, weekId: "w03" };
      const preview = await ask(who, R3.tell.GET, at, { query: `?save=${saveId}` });
      assert.equal(preview.status, 200, JSON.stringify(preview.body));
      assert.deepEqual(
        [preview.body.live, preview.body.canTell, preview.body.nobodyOnly, preview.body.choices.map((choice) => choice.audience)],
        [true, true, null, ["nobody", "started", "open", "programme"]],
      );
      const tested = await ask(who, R3.tell.POST, at, { body: { save: saveId, test: true } });
      assert.equal(tested.status, 200, JSON.stringify(tested.body));
      const open = preview.body.choices.find((choice) => choice.audience === "open");
      const sent = await ask(who, R3.tell.POST, at, { body: { save: saveId, audience: "open", count: open.count } });
      assert.equal(sent.status, 200, JSON.stringify(sent.body));
      const chloes = world.mail.filter((message) => message.to === "chloe@example.com");
      assert.equal(chloes.length, 1);
      assert.ok(JSON.stringify(chloes[0]).includes(`/learn/${RUN.agi}/weeks/3`));
    });
  }
});

// ---------------------------------------------------------------------------
// 10. The reading list and the comments lane
// ---------------------------------------------------------------------------

const ReadingPage = (await loadTs(join("app", "(app)", "learn", "[runId]", "reading", "page.tsx"))).default;

describe("10. the reading list and the comments lane hand nothing of a week shut to them", () => {
  test("the reading list lists week 1 alone for Mo; marked ready, week 2's readings join it", async () => {
    const shut = await draw("mo", ReadingPage, { runId: SPRING });
    assert.ok(shut.text.includes("Spring week one") && !shut.text.includes("Spring week two"), shut.text);
    world.db.poke(W(2), { ready: true });
    const opened = await draw("mo", ReadingPage, { runId: SPRING });
    assert.ok(opened.text.includes("Spring week one") && opened.text.includes("Spring week two"), opened.text);
  });

  test("a combined form's reading list keeps every published week, none of them marked ready", async () => {
    mock.timers.setTime(AUTUMN_NOW.getTime());
    const list = await draw("chloe", ReadingPage, { runId: RUN.agi });
    const title = world.db.read(W(3, RUN.agi)).title;
    assert.ok(list.text.includes(title), list.text);
  });

  test("the comments of a shut week: refused to Mo in the sentence of their own pages; staff and an open week as before", async () => {
    const comments = (who, runId, week) => call(who, R3.comments.GET, { runId }, { course: true, query: `?week=${week}` });
    assert.deepEqual([(await comments("mo", SPRING, 2)).status, (await comments("mo", SPRING, 2)).body.error], [403, "Week 2 isn’t up yet."]);
    assert.equal((await comments("mo", SPRING, 1)).status, 200);
    assert.equal((await comments("zach", SPRING, 2)).status, 200);
    world.db.poke(W(2), { ready: true });
    assert.equal((await comments("mo", SPRING, 2)).status, 200);
    mock.timers.setTime(AUTUMN_NOW.getTime());
    assert.equal((await comments("chloe", RUN.agi, 3)).status, 200, "a combined form's published week, not marked ready");
  });
});

// ---------------------------------------------------------------------------
// 11. A read of the terms that fails
// ---------------------------------------------------------------------------

const opensRead = await loadTs(join("lib", "courses", "weekOpensRead.ts"));
const { readSeeAsRun } = await loadTs(join("lib", "courses", "seeItAs", "run.ts"));

/**
 * `work` while reads of the terms fail, as a store that cannot be reached would: `which` is "per-course" (only the
 * per-course terms' read fails) or "all" (the combined forms' read fails as well). Every other read answers.
 */
async function withTermsUnread(which, work) {
  const view = world.courseDb;
  const own = view.collection;
  const failing = (query) =>
    new Proxy(query, { get: (target, key) => (key === "get" ? () => Promise.reject(new Error("the terms could not be read")) : Reflect.get(target, key)) });
  view.collection = (path) => {
    const collection = own.call(view, path);
    if (path !== "admissionRounds") return collection;
    return new Proxy(collection, {
      get: (target, key) =>
        key === "where"
          ? (field, op, value) => {
              const query = target.where(field, op, value);
              return field === "formVersion" && (which === "all" || value === 3) ? failing(query) : query;
            }
          : Reflect.get(target, key),
    });
  };
  try {
    return await work();
  } finally {
    view.collection = own;
  }
}

describe("11. a read of the terms that fails never shuts a combined form's week", () => {
  test("the per-course terms unread: Chloe's week 3 opens as before, everywhere; Spring's week 2 stays shut to Mo", async () => {
    mock.timers.setTime(AUTUMN_NOW.getTime());
    await withTermsUnread("per-course", async () => {
      assert.equal(await onServer(() => opensRead.weekShutToParticipant(world.courseDb, RUN.agi, 3)), false);
      assert.equal(new Map(openOf(await overviewOf("chloe", RUN.agi))).get(3), true);
      assert.equal((await draw("chloe", WeekPage, { runId: RUN.agi, n: "3" })).element?.type.name, "WeekView");
      const wrote = await asCourse("chloe", R.reflections.PUT, { runId: RUN.agi, promptId: "rp-1" }, { weekId: "w03", text: "As before." });
      assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
      assert.equal((await onServer(() => readSeeAsRun(world.courseDb, RUN.agi))).perCourse, false);
      // A run no combined form names is answered as an intake's: only a week marked ready opens.
      assert.equal(await onServer(() => opensRead.weekShutToParticipant(world.courseDb, SPRING, 2)), true);
      assert.equal(await onServer(() => opensRead.weekShutToParticipant(world.courseDb, SPRING, 1)), false);
    });
  });

  test("the combined forms unread as well: an error, as before anything was asked, and never \"Week 3 isn’t up yet.\"", async () => {
    mock.timers.setTime(AUTUMN_NOW.getTime());
    await withTermsUnread("all", async () => {
      await assert.rejects(onServer(() => opensRead.weekShutToParticipant(world.courseDb, RUN.agi, 3)));
      const wrote = await asCourse("chloe", R.reflections.PUT, { runId: RUN.agi, promptId: "rp-1" }, { weekId: "w03", text: "Not now." });
      assert.ok(wrote.status >= 500, JSON.stringify(wrote.body));
      assert.ok(!JSON.stringify(wrote.body).includes("isn’t up yet"), JSON.stringify(wrote.body));
    });
  });
});
