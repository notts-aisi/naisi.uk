/**
 * "WEEK N OF M" OVER A WEEK'S PAGE COUNTS THE TAUGHT WEEKS IN THE RUN'S OWN
 * PLAN, for every reader, on both pages (a week in sections and a week
 * written before blocks), never a group's own plan.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`, with the Spring run's plan laid
 * on here as three taught weeks and a break, and Spring Tuesdays (Fern
 * facilitates it alone; Mo is told their place in it) paced by a plan of its own
 * with five taught weeks. Spring Thursdays (Kai) tracks the run. Pia holds a
 * place with no group; Tess leads the intake. Autumn's run, on the combined
 * form, keeps its own six weeks, and a holder there before groups go out
 * reads week 1 through its door. The clock is Mon 1 Feb 2027, noon.
 *
 * Held: the one function (`runTaughtWeeks`); `run.planWeekCount` on every
 * payload a week's page is drawn from (the overview for an admin with no
 * group, the course's lead, a member of the group with its own plan, the one
 * facilitator of that group, a facilitator of a group that tracks the run,
 * somebody with a place and no group yet, a holder through week 1's door on a
 * combined form, and "See it as"); both headers read it and nothing else; and
 * `run.totalWeeks` keeps its meaning (the reader's resolved calendar) for the
 * run's home.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SPRING, THURSDAYS, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
/** Mon 1 Feb 2027, noon in London. */
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekOfRunPlan");
const { world, call, courseRoute, loadTs } = w;
const overviewRoute = await courseRoute("runs", "[runId]", "overview");
const { runTaughtWeeks } = await loadTs(join("lib", "courses", "weekPlan.ts"));
const words = await loadTs(join("lib", "courses", "memberPageWords.ts"));
const sessionWords = await loadTs(join("lib", "courses", "sessionChange", "words.ts"));
const seeAsRun = await loadTs(join("lib", "courses", "seeItAs", "run.ts"));
const seeAsReader = await loadTs(join("lib", "courses", "seeItAs", "reader.ts"));
const seeAsPayload = await loadTs(join("lib", "courses", "seeItAs", "payload.ts"));

const week = (n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` });
/** The run's own plan: three taught weeks and a break. */
const RUN_PLAN = [week(1), week(2), { kind: "break", label: "Reading week" }, week(3)];
/** Spring Tuesdays' own plan: five taught weeks. */
const TUESDAYS_PLAN = [1, 2, 3, 4, 5].map(week);

function seed() {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = { ...s[`courseRuns/${SPRING}`], status: "running", groupsGoOutOn: "2027-02-05", weekPlan: RUN_PLAN };
  s[`courseGroups/${TUESDAYS}`] = { ...s[`courseGroups/${TUESDAYS}`], paceWeekPlan: TUESDAYS_PLAN };
  for (const n of [1, 2, 3]) s[`courseRuns/${SPRING}/weeks/w0${n}`] = { ...syntheticWeekDoc({ weekNumber: n }), blocks: sectionedWeekBlocks(), published: true };
  w.reset(s);
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
});

const overviewOf = async (who, runId = SPRING) => {
  const answer = await call(who, overviewRoute.GET, { runId }, { course: true });
  assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
  return answer.body;
};

describe("the one function, and every payload a week's page is drawn from", () => {
  test("runTaughtWeeks counts the run's own taught weeks, breaks left out", () => {
    assert.equal(runTaughtWeeks({ weekPlan: RUN_PLAN }), 3);
    assert.equal(runTaughtWeeks({ weekPlan: [] }), 0);
  });

  test("every reader of the Spring run is handed 3, whatever their own calendar says", async () => {
    const readers = [
      ["zach", "an admin with no group"],
      ["tess", "the intake's lead, no group"],
      ["mo", "told their place in the group with its own plan"],
      ["fern", "the one facilitator of that group"],
      ["kai", "a facilitator of a group that tracks the run"],
      ["pia", "a place and no group yet"],
    ];
    for (const [who, what] of readers) assert.equal((await overviewOf(who)).run.planWeekCount, 3, `${who} (${what})`);
  });

  test("totalWeeks keeps its meaning: the reader's resolved calendar, five for Spring Tuesdays' people", async () => {
    assert.equal((await overviewOf("mo")).run.totalWeeks, 5);
    assert.equal((await overviewOf("fern")).run.totalWeeks, 5);
    assert.equal((await overviewOf("kai")).run.totalWeeks, 3);
    assert.equal((await overviewOf("zach")).run.totalWeeks, 3);
  });

  test("See it as a participant in the group with its own plan, and with a place and no group yet: 3", async () => {
    world.course = true;
    try {
      const run = await seeAsRun.readSeeAsRun(world.courseDb, SPRING);
      const tuesdays = run.groups.find((group) => group.id === TUESDAYS);
      assert.equal((await seeAsPayload.seeAsPayload(world.courseDb, run, "participant", tuesdays, null)).run.planWeekCount, 3);
      assert.equal((await seeAsPayload.seeAsPayload(world.courseDb, run, "facilitator", run.groups.find((group) => group.id === THURSDAYS), null)).run.planWeekCount, 3);
      const place = await seeAsReader.placeOfNobody(world.courseDb, run);
      assert.equal((await seeAsPayload.seeAsPayload(world.courseDb, run, "no-group", null, place)).run.planWeekCount, 3);
    } finally {
      world.course = false;
    }
  });
});

describe("a holder through week 1's door on a combined form", () => {
  test("the payload week 1's door hands them carries the run's own taught weeks too", async () => {
    const { normalizeCourseRun } = await loadTs(join("lib", "firestore", "courses.ts"));
    const run = normalizeCourseRun("autumn-run__run00009", { courseId: "c", courseTitle: "A course", label: "Autumn", status: "running", startDate: "2026-10-26", weekPlan: RUN_PLAN });
    const payload = overviewRoute.beforeGroupsPayloadOf({
      run,
      week: null,
      programme: null,
      leadFirstName: null,
      shownCrest: null,
      thisWeekCourse: { dayBeforeTime: null },
      work: overviewRoute.NO_OWN_WORK,
      weekWork: null,
      place: { runId: run.id, roundId: "r", programmeId: "p", kind: "fellowship", shortName: "A course", groupsGoOutOn: null, firstWeek: null },
      roles: { isReviewer: false, isTrackLead: false },
      now: NOW,
    });
    assert.equal(payload.run.planWeekCount, 3);
  });
});

describe("both headers read it and nothing else", () => {
  test("a week in sections and a week written before blocks say 'Week 2 of 3' from the payload's planWeekCount", () => {
    const blockWeek = readFileSync(join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"), "utf8");
    const weekView = readFileSync(join(SRC, "features", "courses", "WeekView.tsx"), "utf8");
    assert.match(blockWeek, /blockWeekEyebrow\(\{[^}]*totalWeeks: payload\.run\.planWeekCount,/s);
    assert.match(weekView, /weekHeading\(weekNumber, payload\.run\.planWeekCount, range\)/);
    assert.doesNotMatch(blockWeek, /blockWeekEyebrow\(\{[^}]*payload\.run\.totalWeeks/s);
    assert.doesNotMatch(weekView, /weekHeading\([^)]*totalWeeks/);
    assert.equal(words.blockWeekEyebrow({ kind: "fellowship", name: "AGI Strategy", weekNumber: 2, totalWeeks: 3, range: "" }), "Fellowship: AGI Strategy · Week 2 of 3");
    assert.match(sessionWords.weekHeading(2, 3, ""), /Week 2 of 3/);
  });

  test("the run's home keeps reading the reader's own calendar for its chip and its reading list", () => {
    // The course home's drawing moved into its view (`RunHomeView`); the same two readings are held there.
    const home = readFileSync(join(SRC, "features", "courses", "RunHomeView.tsx"), "utf8");
    assert.match(home, /weekOfWords\(currentWeek\.weekNumber \?\? currentWeek\.anchorWeekNumber, run\.totalWeeks\)/);
    assert.match(home, /readingListKeepWords\(overview\.run\.totalWeeks\)/);
  });
});
