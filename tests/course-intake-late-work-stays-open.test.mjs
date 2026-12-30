/**
 * A PAST WEEK STAYS ANSWERABLE ON A COURSE OF A PER-COURSE TERM: the
 * programme's close is dropped there (`workCloseOf`), so every route that
 * writes a person's own week takes their work after the moment the close
 * would have been, and the work is told late as it always is. A pack chosen
 * after the session has started stays refused, with today's sentence, and so
 * does every refusal that protects somebody else's work or a record. A course
 * on the combined form keeps its close exactly (its own suites hold it,
 * unedited: `course-week-work`, `course-week-task-routes`,
 * `course-hub-written-answers`, `course-draw-week`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: the AGI Strategy intake of
 * Spring 2027 names the Spring run; Mo is told their place in Spring
 * Tuesdays (Fern facilitates); Milo left it. Laid on here: two taught weeks,
 * week 1 in sections and week 2 with its own This week table, both marked
 * ready. Both groups' last sessions are in the week of Mon 15 Feb, so a close
 * by the clock would have fallen at the start of March. The clock is Mon 15
 * Mar 2027, noon: weeks past every session and past that close.
 *
 * ## What this guards
 *
 *  1. THE CLOSE, BY KIND: none on a course an intake names; a combined form's
 *     run keeps `workClosesAt`.
 *  2. EVERY ONE OF THE TEN ROUTES takes Mo's work, and the week reads as open,
 *     with no closing day, and with its session started (so the work shows
 *     late, with how late).
 *  3. THE PAGE'S UNTIL LINE says the week has no closing day, never a close.
 *  4. WHAT STILL REFUSES: a pack chosen after the session, with today's
 *     sentence; a pack the facilitators give out; somebody who left; a view-as
 *     session; a run being destroyed, at the route that refuses it today.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { RUN, SPRING, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

/** Mon 15 Mar 2027, noon in London: past every session of the Spring run and past where its close would have been. */
const NOW = new Date("2027-03-15T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__lateWorkStaysOpen");
const { world, call, courseRoute, loadTs, everything } = w;

const R = {
  overview: await courseRoute("runs", "[runId]", "overview"),
  ticks: await courseRoute("runs", "[runId]", "ticks", "[itemId]"),
  reflections: await courseRoute("runs", "[runId]", "reflections", "[promptId]"),
  fillIn: await courseRoute("runs", "[runId]", "fill-in-boxes", "[boxId]"),
  written: await courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  send: await courseRoute("runs", "[runId]", "written-answers", "[answerId]", "send"),
  packs: await courseRoute("runs", "[runId]", "packs-and-cases", "[blockId]"),
  submit: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "submit"),
  task: await courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  finish: await courseRoute("runs", "[runId]", "tasks", "[taskId]", "finish"),
  linkBox: await courseRoute("runs", "[runId]", "link-boxes", "[boxId]"),
};
const { workCloseOf, workClosesAt } = await loadTs(join("lib", "courses", "weekWork", "closes.ts"));
const { untilWhenWords, NO_CLOSING_DAY } = await loadTs(join("lib", "courses", "weekWork", "words.ts"));
const { weekWorkStateOf } = await loadTs(join("lib", "courses", "weekWork", "model.ts"));
const { normalizeCourseRun } = await loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseGroup } = await loadTs(join("lib", "firestore", "courseGroups.ts"));

const W = (n) => `courseRuns/${SPRING}/weeks/w0${n}`;
/** Enough words for the written answer's 100. */
const ANSWER = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");

function seed() {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = {
    ...s[`courseRuns/${SPRING}`],
    status: "running",
    weekPlan: [1, 2].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
  };
  s[W(1)] = { ...syntheticWeekDoc({ weekNumber: 1 }), title: "Spring week one", blocks: sectionedWeekBlocks(), published: true, ready: true };
  s[W(2)] = { ...syntheticWeekDoc({ weekNumber: 2 }), title: "Spring week two", published: true, ready: true };
  w.reset(s);
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
});

const asCourse = (who, handler, params, body, options = {}) => call(who, handler, params, { course: true, body, ...options });
const P = { runId: SPRING };

/** The run and its groups as stored, for the pure close. */
function runAndGroups(runId) {
  const run = normalizeCourseRun(runId, world.db.read(`courseRuns/${runId}`));
  const groups = world.db
    .paths()
    .filter((path) => path.startsWith("courseGroups/") && path.split("/").length === 2)
    .map((path) => normalizeCourseGroup(path.split("/")[1], world.db.read(path)))
    .filter((group) => group.runId === runId && !group.archived);
  return { run, groups };
}

describe("1. the close, by the kind of course", () => {
  test("none on a course an intake names; a combined form's run keeps workClosesAt", () => {
    const spring = runAndGroups(SPRING);
    const would = workClosesAt(spring.run, spring.groups);
    assert.ok(would && would.getTime() < NOW.getTime(), "the close by the clock would have passed");
    assert.deepEqual(workCloseOf(spring.run, spring.groups, true), { closesAt: null, staysOpen: true });
    const autumn = runAndGroups(RUN.agi);
    assert.deepEqual(workCloseOf(autumn.run, autumn.groups, false), { closesAt: workClosesAt(autumn.run, autumn.groups), staysOpen: false });
  });
});

describe("2. every route takes Mo's work after the close would have been, and it shows late", () => {
  test("the ten routes, each Mo's own row", async () => {
    const ok = (answer, what) => assert.equal(answer.status, 200, `${what}: ${JSON.stringify(answer.body)}`);
    ok(await asCourse("mo", R.ticks.PUT, { ...P, itemId: "src-s1" }, { weekId: "w01", completed: true }), "tick");
    ok(await asCourse("mo", R.reflections.PUT, { ...P, promptId: "rp-s1" }, { weekId: "w01", text: "A late thought." }), "reflection");
    ok(await asCourse("mo", R.written.PUT, { ...P, answerId: "wa-s1" }, { weekId: "w01", text: ANSWER }), "written answer");
    ok(await asCourse("mo", R.send.POST, { ...P, answerId: "wa-s1" }, { weekId: "w01" }), "send");
    ok(await asCourse("mo", R.task.PUT, { ...P, taskId: "tk-s3" }, { weekId: "w01", text: "Done late." }), "task");
    ok(await asCourse("mo", R.finish.POST, { ...P, taskId: "tk-s3" }, { weekId: "w01" }), "finish");
    ok(await asCourse("mo", R.linkBox.PUT, { ...P, boxId: "lb-s1" }, { weekId: "w01", linkUrl: "https://example.com/late" }), "link box");
    ok(await asCourse("mo", R.fillIn.PUT, { ...P, boxId: "fb-1" }, { weekId: "w02", text: "A late plan." }), "fill-in box");
    ok(await asCourse("mo", R.packs.PUT, { ...P, blockId: "cs-2" }, { weekId: "w02", ready: true }), "ready mark");
    ok(await asCourse("mo", R.submit.POST, { ...P, weekId: "w01" }, { submit: true }), "submit");
    assert.ok(world.db.read(`courseProgress/${SPRING}__mo__src-s1`)?.completed, "the tick is Mo's own row");
    for (const item of ["rp-s1", "wa-s1", "tk-s3", "lb-s1"]) {
      assert.equal(world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__${item}`)?.uid, "mo", item);
    }
  });

  test("Mo's weeks read open, with no closing day, and their session started, so what is saved now shows late", async () => {
    const { status, body } = await call("mo", R.overview.GET, P, { course: true });
    assert.equal(status, 200, JSON.stringify(body));
    for (const n of [1, 2]) {
      const work = body.weeks.find((week) => week.weekNumber === n).work;
      assert.deepEqual([work.closed, work.closesAt, work.staysOpen, work.sessionStarted, work.dueBy], [false, null, true, true, "session"], `week ${n}`);
    }
  });
});

describe("3. the page's until line says the week has no closing day", () => {
  test("from the wire Mo is handed, never a close", async () => {
    const { body } = await call("mo", R.overview.GET, P, { course: true });
    const line = untilWhenWords(weekWorkStateOf(body.weeks[0].work), { room: "", now: NOW });
    assert.equal(line, NO_CLOSING_DAY);
    assert.equal(NO_CLOSING_DAY, "This week has no closing day: you can keep adding to it and changing it.");
    assert.ok(!/closes|closed/.test(line), line);
  });
});

describe("4. what still refuses, after the session and with no close", () => {
  test("a pack chosen after the session has started stays refused, with today's sentence", async () => {
    const before = everything();
    const answer = await asCourse("mo", R.packs.PUT, { ...P, blockId: "co-2" }, { weekId: "w02", packId: "pk-4" });
    assert.deepEqual([answer.status, answer.body.error], [409, "Your session has started, so your choice stays as it is."]);
    assert.equal(everything(), before);
  });

  test("a pack the facilitators give out, somebody who left, a view-as session and a run being destroyed", async () => {
    const before = everything();
    const given = await asCourse("mo", R.packs.PUT, { ...P, blockId: "co-1" }, { weekId: "w02", packId: "pk-1" });
    assert.deepEqual([given.status, given.body.error], [403, "Your facilitators give these out. To switch, ask one of them."]);
    assert.equal((await asCourse("milo", R.ticks.PUT, { ...P, itemId: "src-s1" }, { weekId: "w01", completed: true })).status, 403);
    assert.equal((await asCourse("milo", R.task.PUT, { ...P, taskId: "tk-s3" }, { weekId: "w01", text: "x" })).status, 403);
    assert.equal((await asCourse("mo", R.ticks.PUT, { ...P, itemId: "src-s1" }, { weekId: "w01", completed: true }, { viewAs: true })).status, 403);
    assert.equal(everything(), before);
    // A run being destroyed: refused by the route that refuses it today, the packs route, as before.
    world.db.poke(`courseRuns/${SPRING}`, { destroying: true });
    const after = everything();
    const destroying = await asCourse("mo", R.packs.PUT, { ...P, blockId: "cs-2" }, { weekId: "w02", ready: true });
    assert.equal(destroying.status, 404, JSON.stringify(destroying.body));
    assert.equal(everything(), after);
  });
});
