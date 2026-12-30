/**
 * A test that says "this is quick" bounds what the work COST its own thread,
 * never how long the clock ran alone, so a busy machine cannot fail work that
 * is fast; the bound sits far under the cost of the wrong shape; and where a
 * slower core could reach it, the test holds how the cost GREW, which no core
 * changes.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * WHY. The cleaner's test that sixty characters of quotes "return at once"
 * held the call to 50 ms of wall clock. On a machine running several test
 * suites and a browser at once, it reported 50 ms for a call that costs a
 * millisecond or two: the process had simply not been running. Nothing was
 * wrong with the cleaner. A bound on the wall clock is a bound on how busy
 * the machine is, so it fails now and then with nothing wrong, and widening
 * it until it stops failing stops it catching what it is there for. Every
 * such bound in the unit suite now goes through one helper,
 * `tests/lib/workCost.mjs`, which measures the CPU time the work used beside
 * the clock. `assertCostUnder` fails only when both are over the ceiling (the
 * work's own thread cannot have spent more than either), so a busy machine
 * cannot add a wait to it; a slower or shared core still multiplies it, so
 * where that could reach a ceiling, `assertCostInStep` also costs the work on
 * a tenth of its input and fails only when the work is over the ceiling AND
 * either grew by more than a written multiple or cost more than half the
 * ceiling on the tenth alone. A wait that must end at its limit is
 * raced against a timer of the test's own, whose order a busy machine cannot
 * change.
 *
 * WHAT IS READ (tests/lib/clockReadings.mjs, on TypeScript's parser, which
 * says exactly which spellings it reads): every `.mjs`, `.cjs`, `.js`, `.ts`
 * and `.tsx` file under `tests/`, except the two browser suites
 * (`tests/e2e`, `tests/e2e-emulators`), whose waits are for a page, with
 * limits of their own, and `node_modules`. In each file it counts:
 *  - MEASUREMENTS of how long the clock ran (`performance.now() - started`,
 *    `Date.now() < until`, the clock read under any name it was imported or
 *    taken out as): only the helper may make one;
 *  - every comparison that mentions a measured name (`took`, `cpu`,
 *    `elapsed`, or a name set from one), either way round: a CEILING when the
 *    measured name is on the smaller side, a FLOOR otherwise. Both are
 *    listed, because a floor written to fail (`if (run.took > 50)
 *    assert.fail()`) is a ceiling the reader cannot tell from one;
 *  - every `assertCostUnder` and `assertCostInStep`: the ceiling must be a
 *    number written in the file, at or above `FLOOR_MS`, and the multiple a
 *    number no more than `MOST_GROWTH`; every `assertCostUnder` (a ceiling a
 *    slower core multiplies) is listed with why a core three times slower
 *    under load cannot reach it;
 *  - every read of CPU time: only the helper reads it, so no ceiling escapes
 *    the floor;
 *  - every wall-clock LIMIT a test can fail by (the time box's, a `timeout`
 *    option, a timer race): listed with what it would take for load alone
 *    to make it fail;
 *  - a `performance.now()` or `process.hrtime` reading it cannot account for,
 *    listed with what it is for.
 * Each registry is checked in both directions: an entry whose count is not
 * what is found fails, so a reason cannot outlive what it was given for.
 *
 * ITS WRITTEN LIMIT, things it does not read and so passes without a word
 * (in full in tests/lib/clockReadings.mjs): `performance.mark` and
 * `measure`, `console.time`, a clock handed in from another module, a
 * reading or a measured value kept in an object or an array and compared
 * from there, a measured value passed through any other function before it
 * is compared, the cost checks imported under another name, and a sleep that
 * is not raced.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clockReadings } from "./lib/clockReadings.mjs";
import { CPU_TIME_OF, assertCostInStep, assertCostUnder, costOf, costOfAsync, cpuMsSince, cpuNow } from "./lib/workCost.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HELPER = "tests/lib/workCost.mjs";
const SELF = "tests/clock-time-bounds.test.mjs";

/**
 * The lowest ceiling a test may put on what work costs, in milliseconds. The
 * first call into a module a worker has just loaded is compiled as it runs:
 * on this suite's quickest call (sixty characters through the course page's
 * cleaner) that is a millisecond or two of CPU time on a fast core, now and
 * then six with the engine's background work counted, and several times that
 * on a slower core. A ceiling under this would be a bound on that compiling,
 * not on the work.
 */
const FLOOR_MS = 50;

/**
 * The most a test may let work grow from a tenth of its input to the whole.
 * A reader in step with its length grows about ten times (measured on the
 * course page's cleaner, warmed first: at most 22.2, with the machine kept
 * busy); one that reads every character again from a fortieth
 * of the others grew 41 times and more. A multiple over this would let such
 * a reader through.
 */
const MOST_GROWTH = 30;

/** Where the clock's run may be measured, and why. */
const MEASUREMENTS = [
  {
    file: HELPER,
    count: 2,
    reason:
      "costOf and costOfAsync time the call beside its CPU time. The clock is held to a ceiling only with the CPU time, in the cost checks, which fail only when both are over, so a busy machine cannot fail them.",
  },
];

/** Ceilings on something named for a time, and why each is not a ceiling on the clock alone. */
const CEILINGS = [
  {
    file: HELPER,
    count: 4,
    reason:
      "The cost checks' own: the smaller of the CPU time and the clock under the ceiling (in each check), the whole against the multiple of the tenth, and the tenth against half the ceiling. Every other ceiling goes through these.",
  },
  {
    file: "tests/course-deletion.test.mjs",
    count: 1,
    reason: "`took` there is how many rows one page of a sweep deleted, counted against the page size; no clock is read.",
  },
];

/** Floors on something named for a time, and why each is a floor a busy machine cannot fail and not a ceiling written the other way. */
const FLOORS = [
  {
    file: "tests/time-box.test.mjs",
    count: 4,
    reason:
      "The box's own test: the clock ran at least the slow load, at least the load and the limit, at least the limit, and the whole load fell outside the call. Each is asserted to hold; load only makes the clock run longer.",
  },
  {
    file: SELF,
    count: 2,
    reason: "The helper's own test: a 300 ms wait ran at least 300 ms on the clock, and work run until 100 ms of CPU time had gone was measured as at least that.",
  },
];

/** Where CPU time is read. */
const CPU_READS = [
  { file: HELPER, count: 4, reason: "The one place CPU time is read: the thread's own where Node has it, the process's before that." },
];

/** Wall-clock readings the reader cannot account for, and what each is for. */
const UNRESOLVED = [
  {
    file: "tests/hero-scene.test.mjs",
    count: 1,
    reason: "The moment handed to an animation frame, as a browser would hand it; nothing is measured or bounded.",
  },
];

/**
 * Wall-clock limits a test can fail by, and what it would take for load
 * alone to make each one fail. A limit fails a test only when the clock runs
 * past it, so each is either far past what the work costs or decided by the
 * order timers are due in. The time box's two limits are wall clocks with no
 * way to tell a starved call from a hung one: a process held off its cores
 * for most of the limit reaches them. They stop work and do not measure it,
 * so no cost check reads them.
 */
const LIMITS = [
  {
    file: "tests/html-neuter-reader.test.mjs",
    kind: "time box",
    count: 4,
    reason:
      "6,000 ms behind work that costs at most a few hundred ms, the warm call and the tenth included: it stops a reader that does not end, and honest work reaches it only if the process is held off its cores for most of six seconds (or of the box's minute to load); and 400 ms behind a pattern that must NOT finish, which load only makes later.",
  },
  {
    file: "tests/input-pattern-bounds.test.mjs",
    kind: "time box",
    count: 1,
    reason: "6,000 ms behind a pattern that costs at most 9 ms: it stops a pattern that does not end, and an honest one reaches it only if the process is held off its cores for most of six seconds.",
  },
  {
    file: "tests/time-box.test.mjs",
    kind: "time box",
    count: 7,
    reason:
      "The box's own test: every limit there is asserted to stop work (a call or a tenth that never returns, a load that never ends) or to be met by an instant call behind a load the limit does not count.",
  },
  {
    file: "tests/time-box.test.mjs",
    kind: "timeout",
    count: 1,
    reason: "A 200 ms load limit asserted to be OVERRUN by a load that waits 1,200 ms; load only makes the overrun larger.",
  },
  {
    file: "tests/ai-survey-flow.test.mjs",
    kind: "timer race",
    count: 1,
    reason: "The call's own 40 ms limit against the test's 2,000 ms timer, both set in the same turn: decided by which timer is due first, which load does not change.",
  },
  {
    file: "tests/applications-d2-delta-join.test.mjs",
    kind: "timer race",
    count: 1,
    reason: "The step's own 40 ms limit against the test's 2,000 ms timer, set in the same turn: decided by which timer is due first.",
  },
  {
    file: "tests/e2e-emulators-keep-failed-page.test.mjs",
    kind: "timeout",
    count: 3,
    reason:
      "Browser waits against a real page, run only where Playwright is installed: two of 5,000 ms for a heading and a button already on the page, and one of 300 ms asserted to run OUT for a heading that is never drawn, which load cannot prevent.",
  },
];

/**
 * Ceilings a slower core multiplies (`assertCostUnder`), each with the most
 * its work was seen to cost: the worst of many runs, quiet, with the machine
 * kept busy, and held to its slowest cores while busy. Three times that is
 * still well under every ceiling here.
 */
const PLAIN_CEILINGS = [
  {
    file: "tests/html-neuter-reader.test.mjs",
    count: 4,
    reason:
      "Sixty characters of quotes: at most 2.9 ms of 50. Blocks over a bound, refused before they are read (three tests): at most a few ms of 1,000. None can be cut to a tenth that still says the same: sixty characters is the input the test is about, and a tenth of a block over a bound is a block inside it.",
  },
  {
    file: "tests/input-pattern-bounds.test.mjs",
    count: 3,
    reason: "An 800,000-character address: at most 29 ms of 1,000. The address pattern on four shapes: at most 9 ms of 250. A long title rendered: at most 74 ms of 2,000.",
  },
  { file: "tests/answers-plain-text.test.mjs", count: 2, reason: "Eleven 200,000-character answers and a long run of marks: at most 48 ms of 3,000." },
  { file: "tests/answers-question-maths.test.mjs", count: 2, reason: "Five 200,000-character questions: at most 55 ms of 3,000. Macros in three levels: at most 2.3 ms of 500." },
  { file: "tests/answers-word-range.test.mjs", count: 1, reason: "100,000 words: at most 35 ms of 3,000." },
  { file: "tests/applications-linked-text.test.mjs", count: 1, reason: "Fourteen 200,000-character lines: at most 427 ms of 3,000 (1,282 at three times)." },
  { file: "tests/email-unfilled-tokens.test.mjs", count: 2, reason: "Hostile 300,000-character wordings: at most 460 ms of 3,000 (1,381 at three times)." },
  { file: "tests/time-box.test.mjs", count: 1, reason: "An echo behind a slow load: at most 0.4 ms of 50." },
  { file: SELF, count: 9, reason: "The helper's own test, on a wait, on work run to 100 ms, and on costs written out by hand." },
];

function walk(dir) {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((name) => {
      const path = `${dir}/${name}`;
      if (statSync(join(ROOT, path)).isDirectory()) {
        if (name === "node_modules" || path === "tests/e2e" || path === "tests/e2e-emulators") return [];
        return walk(path);
      }
      return /\.(mjs|cjs|js|ts|tsx)$/.test(name) ? [path] : [];
    });
}

const lines = (list, file) => list.map((found) => `${file}:${found.line} ${found.text}`);

/** Every offence in one file's readings against the registries as they stand. */
function judge(file, read) {
  const offences = [];
  const listed = (registry, kind) => registry.some((entry) => entry.file === file && (kind === undefined || entry.kind === kind));
  if (read.parseErrors > 0) offences.push(`${file} could not be read as code (${read.parseErrors} parse errors), so nothing in it was checked`);
  if (read.measurements.length > 0 && !listed(MEASUREMENTS)) {
    offences.push(
      ...lines(read.measurements, file).map(
        (line) => `${line}: measures how long the clock ran. Hold what the work costs with costOf and the cost checks (${HELPER}), or race a wait against a timer of the test's own`,
      ),
    );
  }
  if (read.ceilings.length > 0 && !listed(CEILINGS)) {
    offences.push(...lines(read.ceilings, file).map((line) => `${line}: a ceiling on a measured time. Bound what the work costs through the cost checks; a clock reading may only be held to a floor`));
  }
  if (read.floors.length > 0 && !listed(FLOORS)) {
    offences.push(
      ...lines(read.floors, file).map((line) => `${line}: a comparison of a measured time the guard reads as a floor; list it under FLOORS with why it is asserted to hold, not written to fail`),
    );
  }
  if (read.cpuReads.length > 0 && !listed(CPU_READS)) {
    offences.push(...lines(read.cpuReads, file).map((line) => `${line}: reads CPU time outside ${HELPER}, so a ceiling on it would not be held to the floor`));
  }
  if (read.unresolved.length > 0 && !listed(UNRESOLVED)) {
    offences.push(...lines(read.unresolved, file).map((line) => `${line}: a clock reading the guard cannot account for; name it, measure through ${HELPER}, or list it with what it is for`));
  }
  for (const limit of read.limits) {
    if (!listed(LIMITS, limit.kind)) offences.push(`${file}:${limit.line} ${limit.text}: a wall-clock limit (${limit.kind}); list it under LIMITS with what it would take for load alone to make it fail`);
  }
  const plain = read.costBounds.filter((bound) => bound.check === "assertCostUnder");
  if (plain.length > 0 && !listed(PLAIN_CEILINGS)) {
    offences.push(
      ...plain.map(
        (bound) => `${file}:${bound.line} ${bound.text}: a ceiling a slower core multiplies; list it under PLAIN_CEILINGS with what its work costs, or hold its growth with assertCostInStep`,
      ),
    );
  }
  for (const bound of read.costBounds) {
    if (bound.bound === null) offences.push(`${file}:${bound.line} ${bound.text}: its ceiling (${bound.ceiling}) is not a number written in this file, so the guard cannot read it`);
    else if (bound.bound < FLOOR_MS) offences.push(`${file}:${bound.line} ${bound.text}: a ceiling of ${bound.bound} ms on what the work costs is under the floor of ${FLOOR_MS} ms`);
    if (bound.check === "assertCostInStep") {
      if (bound.multiple === null) offences.push(`${file}:${bound.line} ${bound.text}: its multiple (${bound.multipleText}) is not a number written in this file, so the guard cannot read it`);
      else if (bound.multiple > MOST_GROWTH) offences.push(`${file}:${bound.line} ${bound.text}: a multiple of ${bound.multiple} is over the most growth allowed, ${MOST_GROWTH}`);
    }
  }
  return offences;
}

const read = (source) => clockReadings(source, "probe.test.mjs");

test("the helper counts the work and not the waiting, in milliseconds, fails only when the CPU time and the clock are both over, and says both", () => {
  // A wait costs nothing, however long the clock runs.
  const waited = costOf(() => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300));
  assert.equal(waited.result, "timed-out");
  assert.ok(waited.took >= 300, `the wait ran ${waited.took} ms on the clock`);
  assertCostUnder(waited, 100, "three hundred milliseconds of waiting");
  // Work is counted, and counted in milliseconds: this runs until a hundred have been spent.
  const worked = costOf(() => {
    const from = cpuNow();
    let spins = 0;
    while (cpuMsSince(from) < 100) spins += 1;
    return spins;
  });
  assert.ok(worked.cpu >= 100, `a hundred milliseconds of work was measured as ${worked.cpu}`);
  assertCostUnder(worked, 1000, "a hundred milliseconds of work");
  // Over on the CPU time and on the clock: the work's own thread spent at least the smaller, and it fails, saying both.
  assert.throws(
    () => assertCostUnder({ cpu: 120.4, took: 900.2, result: "" }, 100, "a call"),
    { message: `a call: 120 ms of CPU time (${CPU_TIME_OF}) and 900 ms on the clock, both over 100 ms` },
  );
  // Over on the clock alone: the machine was busy, and the thread cannot have spent more than 40 ms.
  assertCostUnder({ cpu: 40, took: 900 }, 100, "a call on a busy machine");
  // Over on the CPU time alone: the process's other threads were busy beside a call that ran 40 ms.
  assertCostUnder({ cpu: 900, took: 40 }, 100, "a call beside the engine's background work");
  // A cost with either number missing cannot pass.
  assert.throws(() => assertCostUnder({ took: 1 }, 100, "a bare clock reading"), /a bare clock reading: no CPU time was measured/);
  assert.throws(() => assertCostUnder({ cpu: Number.NaN, took: 1 }, 100, "nothing"), /no CPU time was measured/);
  assert.throws(() => assertCostUnder({ cpu: 1 }, 100, "a bare CPU reading"), /a bare CPU reading: the clock was not read/);
});

test("over its ceiling, work passes on its growth from a tenth to the whole, and fails when it grew by more than the multiple or its tenth alone cost more than half the ceiling", () => {
  const tenth = (cpu, took = cpu) => ({ cpu, took });
  // Under the ceiling: passes whatever the tenth cost.
  assertCostInStep({ cpu: 900, took: 950, tenth: tenth(1) }, 1000, 30, "under the ceiling");
  // Over it, as on a core several times slower: the whole cost ten times the tenth, as a reader in step with its length does.
  assertCostInStep({ cpu: 3000, took: 9000, tenth: tenth(300, 700) }, 1000, 30, "a slow core");
  // Over it, and grown a hundredfold, as a reader that reads every character again from every other does.
  assert.throws(
    () => assertCostInStep({ cpu: 3000.4, took: 3100.2, tenth: tenth(30) }, 1000, 30, "a quadratic reader"),
    {
      message: `a quadratic reader: 3000 ms of CPU time (${CPU_TIME_OF}) and 3100 ms on the clock, both over 1000 ms, and 100.0 times what a tenth of the input cost (30.0 ms), more than the 30 allowed`,
    },
  );
  // The smaller of CPU time and clock, for the tenth as for the whole.
  assertCostInStep({ cpu: 3000, took: 3000, tenth: tenth(5000, 120) }, 1000, 30, "a tenth beside the engine's background work");
  // Over it, with a cost that does not grow: the tenth alone cost more than half the ceiling.
  assert.throws(
    () => assertCostInStep({ cpu: 2600, took: 2700, tenth: tenth(2500) }, 1000, 30, "the same cost on any input"),
    {
      message: `the same cost on any input: 2600 ms of CPU time (${CPU_TIME_OF}) and 2700 ms on the clock, both over 1000 ms, and a tenth of the input alone cost 2500.0 ms, more than half of 1000 ms: a cost that does not grow with the input`,
    },
  );
  // Half the ceiling exactly on the tenth still passes; the smaller of CPU time and clock decides it.
  assertCostInStep({ cpu: 1200, took: 1300, tenth: tenth(500) }, 1000, 30, "a tenth at half the ceiling");
  assert.throws(() => assertCostInStep({ cpu: 1200, took: 1300, tenth: tenth(501, 900) }, 1000, 30, "a tenth just over half"), /more than half of 1000 ms/);
  // Nothing costed cannot pass.
  assert.throws(() => assertCostInStep({ cpu: 3000, took: 3000 }, 1000, 30, "no tenth"), /no tenth: no tenth of the input was costed/);
  assert.throws(() => assertCostInStep({ took: 3000, tenth: tenth(1) }, 1000, 30, "no whole"), /no whole: the whole was not costed/);
});

test("a call that returns a promise is costed until it settles, and its waiting is not counted", async () => {
  const cost = await costOfAsync(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return "settled";
  });
  assert.equal(cost.result, "settled");
  assertCostUnder(cost, 100, "waiting on a timer");
});

test("each way of holding work to the clock is red, and each mended form reads clean", () => {
  // Red for the reason named: each offence the guard gives is matched, so a case red for some other reason does not count.
  const red = (source, what, why) => {
    const offences = judge("tests/probe.test.mjs", read(source));
    assert.ok(offences.some((offence) => why.test(offence)), `${what} passes the guard, or is red only for another reason:\n${source}\n${offences.join("\n")}`);
  };
  const clean = (source, what) => assert.deepEqual(judge("tests/probe.test.mjs", read(source)), [], `${what} is red:\n${source}`);

  // The test that failed, as it was: the box's wall time under a ceiling.
  red("const run = await timeBoxed(work, 6000);\nassert.ok(run.took < 50, `took ${Math.round(run.took)} ms`);", "a ceiling on the box's took", /a ceiling on a measured time/);
  // The other shapes the suite used.
  red("const before = performance.now();\nconst out = read(text);\nconst took = performance.now() - before;\nassert.ok(took < 3000);", "a measured took under a ceiling", /measures how long the clock ran/);
  red("const before = performance.now();\nread(text);\nassert.ok(performance.now() - before < 3000);", "a measurement inside the assertion", /measures how long the clock ran/);
  red("const started = Date.now();\nread(text);\nassert.ok(Date.now() - started < 500);", "Date.now() measured", /measures how long the clock ran/);
  red("let took = Infinity;\nfor (let i = 0; i < 2; i++) { const from = performance.now(); run(); took = Math.min(took, performance.now() - from); }\nassert.ok(took <= 3000);", "the least of two attempts", /measures how long the clock ran/);
  red("const until = Date.now() + 500;\nwhile (Date.now() < until) poll();", "a deadline read off the clock", /measures how long the clock ran/);
  red("const t0 = process.hrtime.bigint();\nwork();\nconst ns = process.hrtime.bigint() - t0;", "a high-resolution measurement", /measures how long the clock ran/);
  red("assert.ok(3000 > run.took);", "a ceiling written the other way round", /a ceiling on a measured time/);
  red("assert.ok(Math.round(cost.cpu) <= 10);", "a ceiling on CPU time outside the helper", /a ceiling on a measured time/);
  red("expect(run.elapsed).toBeLessThan(50);", "an expect-style ceiling", /a ceiling on a measured time/);
  red("const spent = process.cpuUsage();", "CPU time read outside the helper", /reads CPU time outside/);
  red("frame(performance.now());", "a reading the guard cannot account for", /cannot account for/);
  red("assertCostUnder(run, 10, \"x\");", "a CPU ceiling under the floor", /under the floor of 50 ms/);
  red("assertCostUnder(run, LIMIT, \"x\");", "a CPU ceiling the guard cannot read", /is not a number written/);
  red("const LIMIT = 100;\nconst LIMIT_TOO = 1;\nfunction f() { const LIMIT = 5; }\nassertCostUnder(run, LIMIT, \"x\");", "a CPU ceiling set twice to different numbers", /is not a number written/);
  // Each spelling a ceiling got past the guard by before.
  red("const run = await timeBoxed(work, 6000);\nif (run.took > 50) assert.fail(\"slow\");", "a ceiling written as a branch that fails", /reads as a floor/);
  red("assert.equal(run.took >= 50, false);", "a ceiling written as a floor asserted false", /reads as a floor/);
  red("assert.ok(!(run.took >= 50));", "a ceiling written as a negated floor", /reads as a floor/);
  red("const { performance: perf } = await import(\"node:perf_hooks\");\nconst from = perf.now();\nwork();\nconst ms = perf.now() - from;", "the clock taken out of an import under another name", /measures how long the clock ran/);
  red("import { performance as perf } from \"node:perf_hooks\";\nconst from = perf.now();\nwork();\nconst ms = perf.now() - from;", "the clock imported under another name", /measures how long the clock ran/);
  red("const { now } = performance;\nconst from = now();\nwork();\nconst ms = now() - from;", "now taken out of performance", /measures how long the clock ran/);
  red("const now = Date.now.bind(Date);\nconst from = now();\nwork();\nassert.ok(now() - from < 50);", "Date.now kept under another name", /measures how long the clock ran/);
  red("import { hrtime } from \"node:process\";\nconst from = hrtime.bigint();\nwork();\nconst ns = hrtime.bigint() - from;", "hrtime imported", /measures how long the clock ran/);
  red("const from = new Date();\nwork();\nassert.ok(new Date() - from < 50);", "a Date's own arithmetic", /measures how long the clock ran/);
  red("const { took: ms } = costOf(work);\nassert.ok(ms < 50);", "a measured time renamed as it is taken out", /a ceiling on a measured time/);
  red("const cost = costOf(work);\nconst t = cost.took;\nassert.ok(t < 50);", "a measured time copied into another name", /a ceiling on a measured time/);
  red("import { cpuUsage } from \"node:process\";\nconst spent = cpuUsage();", "CPU time imported", /reads CPU time outside/);
  red("let B = 1000;\nB = 1;\nassertCostUnder(run, B, \"x\");", "a ceiling read from a name that is set again", /is not a number written/);
  red("const B = 1000;\nlet M = 30;\nM *= 10;\nassertCostInStep(run, B, M, \"x\");", "a multiple read from a name that is set again", /its multiple \(M\) is not a number written/);
  red("assertCostInStep(run, 1000, 100, \"x\");", "a multiple over the most growth allowed", /over the most growth allowed/);
  red("await test(\"t\", { timeout: 100 }, () => {});", "a test's own timeout", /wall-clock limit \(timeout\)/);
  red("const said = await Promise.race([work(), new Promise((r) => setTimeout(r, 100))]);", "work raced against a short timer", /wall-clock limit \(timer race\)/);
  red("await fetch(url, { signal: AbortSignal.timeout(100) });", "a call cut off at a time", /wall-clock limit \(timeout\)/);
  red("const run = await timeBoxed(work, 100);", "a time box nobody listed", /wall-clock limit \(time box\)/);
  red("const cost = costOf(work);\nassertCostUnder(cost, 1000, \"x\");", "a ceiling a slower core multiplies, nobody listed", /a ceiling a slower core multiplies/);

  // The mended forms.
  clean("assertCostInStep(run, BOUND_MS, IN_STEP, \"a family\");\nconst BOUND_MS = 1000;\nconst IN_STEP = 30;", "a cost held to its growth");
  clean("const real = Date.now();\nconst stale = real - HOUR - MINUTE;\nconst when = new Date(Date.now() - 60_000);\nconst now = new Date();", "the clock read as a date");
  clean("for (const took of [1, 2]) if (rows === took) break;\nconst comment = \"run.took < 50\";\n// assert.ok(run.took < 50)", "a name in a loop, a string and a comment");
  clean("const spins = cpuMsSince(from) < 100;\nconst total = items.length < 10;", "comparisons that mention no measured time");
});

test("no unit test holds work to the clock, every cost check is readable and within bounds, and every registry entry is still needed", () => {
  const files = walk("tests");
  assert.ok(files.length > 600, `only ${files.length} files were found under tests/`);
  for (const known of [HELPER, SELF, "tests/html-neuter-reader.test.mjs", "tests/lib/timeBox.worker.mjs"]) {
    assert.ok(files.includes(known), `${known} was not read`);
  }
  const offences = [];
  const counts = { measurements: new Map(), ceilings: new Map(), floors: new Map(), cpuReads: new Map(), unresolved: new Map(), plain: new Map(), limits: new Map() };
  let checksRead = 0;
  for (const file of files) {
    const found = clockReadings(readFileSync(join(ROOT, file), "utf8"), file);
    offences.push(...judge(file, found));
    for (const kind of ["measurements", "ceilings", "floors", "cpuReads", "unresolved"]) if (found[kind].length > 0) counts[kind].set(file, found[kind].length);
    const plain = found.costBounds.filter((bound) => bound.check === "assertCostUnder").length;
    if (plain > 0) counts.plain.set(file, plain);
    for (const limit of found.limits) counts.limits.set(`${file}\u0000${limit.kind}`, (counts.limits.get(`${file}\u0000${limit.kind}`) ?? 0) + 1);
    checksRead += found.costBounds.length;
  }
  // The suite's cost checks were read at all, so a reader that has stopped looking fails here.
  assert.ok(checksRead >= 25, `only ${checksRead} cost checks were found`);
  for (const [registry, kind] of [
    [MEASUREMENTS, "measurements"],
    [CEILINGS, "ceilings"],
    [FLOORS, "floors"],
    [CPU_READS, "cpuReads"],
    [UNRESOLVED, "unresolved"],
    [PLAIN_CEILINGS, "plain"],
    [LIMITS, "limits"],
  ]) {
    for (const entry of registry) {
      const key = kind === "limits" ? `${entry.file}\u0000${entry.kind}` : entry.file;
      const found = counts[kind].get(key) ?? 0;
      const named = kind === "limits" ? `${entry.kind} limits` : kind;
      if (found !== entry.count) offences.push(`${entry.file} is listed with ${entry.count} ${named} and has ${found}: change the entry, or remove it if nothing is left`);
      assert.ok(entry.reason.length > 20, `${entry.file} is listed under ${kind} with no reason`);
    }
  }
  assert.deepEqual(offences, []);
});
