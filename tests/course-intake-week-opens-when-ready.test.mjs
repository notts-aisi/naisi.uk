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
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { NOW as AUTUMN_NOW, RUN, SPRING, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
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
