/**
 * A test that says "this is quick" bounds what the work COST its own thread,
 * never how long the clock ran alone, so a busy machine cannot fail work that
 * is fast; and the bound sits far under the cost of the wrong shape, with
 * room for a slower core.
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
 * the clock and fails only when both are over the ceiling (`assertCostUnder`:
 * the work's own thread cannot have spent more than either); a wait that must
 * end at its limit is raced against a timer of the test's own, whose order a
 * busy machine cannot change.
 *
 * WHAT IS READ (tests/lib/clockReadings.mjs, on TypeScript's parser): every
 * `.mjs`, `.cjs`, `.js`, `.ts` and `.tsx` file under `tests/`, except the two
 * browser suites (`tests/e2e`, `tests/e2e-emulators`), whose waits are for a
 * page, with limits of their own, and `node_modules`. In each file it finds:
 *  - a MEASUREMENT of how long the clock ran (`performance.now() - started`,
 *    `Date.now() < until`): only the helper may make one;
 *  - a CEILING on something named `took`, `cpu` or `elapsed`: only the
 *    helper's own, and one listed below that is not a time;
 *  - every `assertCostUnder`, whose ceiling must be written as a number, or as
 *    a name the file sets once to one, and must not be under `FLOOR_MS`;
 *  - every mention of `process.cpuUsage`, `threadCpuUsage` or `resourceUsage`:
 *    only the helper reads CPU time, so no ceiling escapes the floor;
 *  - a `performance.now()` or `process.hrtime` reading it cannot account for,
 *    each listed below with what it is for.
 * A FLOOR on a clock reading (`took >= LOAD_MS`) is not a ceiling: a busy
 * machine can only make the clock run longer, so it can never fail one.
 *
 * Each registry is checked in both directions: an entry whose count is not
 * what is found fails, so a reason cannot outlive what it was given for.
 *
 * ITS WRITTEN LIMIT, things it does not read and so passes without a word
 * (also in tests/lib/clockReadings.mjs): a `Date` object's arithmetic
 * (`new Date() - started`), `performance.mark` and `measure`,
 * `console.time`, `hrtime` or `now` imported as a bare name, a measured time
 * renamed as it is taken out (`const { took: t } = …`) or copied into a name
 * of another kind (`const t = run.took`) and then compared, and
 * `assertCostUnder` imported under another name.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clockReadings } from "./lib/clockReadings.mjs";
import { CPU_TIME_OF, assertCostUnder, costOf, costOfAsync, cpuMsSince, cpuNow } from "./lib/workCost.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HELPER = "tests/lib/workCost.mjs";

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

/** Where the clock's run may be measured, and why. */
const MEASUREMENTS = [
  {
    file: HELPER,
    count: 2,
    reason:
      "costOf and costOfAsync time the call beside its CPU time. The clock is held to a ceiling only with the CPU time, in assertCostUnder, which fails only when both are over, so a busy machine cannot fail it.",
  },
];

/** Ceilings on something named for a time, and why each is not a ceiling on the clock. */
const CEILINGS = [
  { file: HELPER, count: 1, reason: "assertCostUnder's own ceiling, on the smaller of the CPU time and the clock: the one ceiling every other goes through." },
  {
    file: "tests/course-deletion.test.mjs",
    count: 1,
    reason: "`took` there is how many rows one page of a sweep deleted, counted against the page size; no clock is read.",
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
  const listed = (registry) => registry.some((entry) => entry.file === file);
  if (read.parseErrors > 0) offences.push(`${file} could not be read as code (${read.parseErrors} parse errors), so nothing in it was checked`);
  if (read.measurements.length > 0 && !listed(MEASUREMENTS)) {
    offences.push(
      ...lines(read.measurements, file).map(
        (line) => `${line}: measures how long the clock ran. Hold what the work costs with costOf and assertCostUnder (${HELPER}), or race a wait against a timer of the test's own`,
      ),
    );
  }
  if (read.ceilings.length > 0 && !listed(CEILINGS)) {
    offences.push(...lines(read.ceilings, file).map((line) => `${line}: a ceiling on a measured time. Bound what the work costs through assertCostUnder; a clock reading may only be held to a floor`));
  }
  if (read.cpuReads.length > 0 && !listed(CPU_READS)) {
    offences.push(...lines(read.cpuReads, file).map((line) => `${line}: reads CPU time outside ${HELPER}, so a ceiling on it would not be held to the floor`));
  }
  if (read.unresolved.length > 0 && !listed(UNRESOLVED)) {
    offences.push(...lines(read.unresolved, file).map((line) => `${line}: a clock reading the guard cannot account for; name it, measure through ${HELPER}, or list it with what it is for`));
  }
  for (const bound of read.costBounds) {
    if (bound.bound === null) offences.push(`${file}:${bound.line} ${bound.text}: its ceiling (${bound.ceiling}) is not a number written in this file, so the guard cannot read it`);
    else if (bound.bound < FLOOR_MS) offences.push(`${file}:${bound.line} ${bound.text}: a ceiling of ${bound.bound} ms on what the work costs is under the floor of ${FLOOR_MS} ms`);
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

test("a call that returns a promise is costed until it settles, and its waiting is not counted", async () => {
  const cost = await costOfAsync(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return "settled";
  });
  assert.equal(cost.result, "settled");
  assertCostUnder(cost, 100, "waiting on a timer");
});

test("each way of holding work to the clock is red, and each mended form reads clean", () => {
  const red = (source, what) => assert.ok(judge("tests/probe.test.mjs", read(source)).length > 0, `${what} passes the guard:\n${source}`);
  const clean = (source, what) => assert.deepEqual(judge("tests/probe.test.mjs", read(source)), [], `${what} is red:\n${source}`);

  // The test that failed, as it was: the box's wall time under a ceiling.
  red("const run = await timeBoxed(work, 6000);\nassert.ok(run.took < 50, `took ${Math.round(run.took)} ms`);", "a ceiling on the box's took");
  // The other shapes the suite used.
  red("const before = performance.now();\nconst out = read(text);\nconst took = performance.now() - before;\nassert.ok(took < 3000);", "a measured took under a ceiling");
  red("const before = performance.now();\nread(text);\nassert.ok(performance.now() - before < 3000);", "a measurement inside the assertion");
  red("const started = Date.now();\nread(text);\nassert.ok(Date.now() - started < 500);", "Date.now() measured");
  red("let took = Infinity;\nfor (let i = 0; i < 2; i++) { const from = performance.now(); run(); took = Math.min(took, performance.now() - from); }\nassert.ok(took <= 3000);", "the least of two attempts");
  red("const until = Date.now() + 500;\nwhile (Date.now() < until) poll();", "a deadline read off the clock");
  red("const t0 = process.hrtime.bigint();\nwork();\nconst ns = process.hrtime.bigint() - t0;", "a high-resolution measurement");
  red("assert.ok(3000 > run.took);", "a ceiling written the other way round");
  red("assert.ok(Math.round(cost.cpu) <= 10);", "a ceiling on CPU time outside the helper");
  red("expect(run.elapsed).toBeLessThan(50);", "an expect-style ceiling");
  red("const spent = process.cpuUsage();", "CPU time read outside the helper");
  red("frame(performance.now());", "a reading the guard cannot account for");
  red("assertCostUnder(run, 10, \"x\");", "a CPU ceiling under the floor");
  red("assertCostUnder(run, LIMIT, \"x\");", "a CPU ceiling the guard cannot read");
  red("const LIMIT = 100;\nconst LIMIT_TOO = 1;\nfunction f() { const LIMIT = 5; }\nassertCostUnder(run, LIMIT, \"x\");", "a CPU ceiling set twice to different numbers");

  // The mended forms.
  clean("const run = await timeBoxed(work, 6000);\nassert.ok(run.finished);\nassertCostUnder(run, AT_ONCE_MS, \"sixty characters\");\nconst AT_ONCE_MS = 50;", "a box's cost under a named ceiling");
  clean("assertCostUnder(costOf(() => read(text)), 3_000, `${name}`);", "an in-process cost under a written ceiling");
  clean("const { run, took } = await timed(work);\nassert.ok(took >= LOAD_MS);\nassert.ok(took - run.took >= LOAD_MS);", "floors on the clock");
  clean("const real = Date.now();\nconst stale = real - HOUR - MINUTE;\nconst when = new Date(Date.now() - 60_000);", "the clock read as a date");
  clean("let clock;\nconst said = await Promise.race([call(40), new Promise((r) => { clock = setTimeout(() => r(\"still waiting\"), 2000); })]);", "a wait raced against a timer");
  clean("for (const took of [1, 2]) if (rows === took) break;\nconst comment = \"run.took < 50\";\n// assert.ok(run.took < 50)", "a name in a loop, a string and a comment");
});

test("no unit test holds work to the clock, every CPU ceiling is at or above the floor, and every registry entry is still needed", () => {
  const files = walk("tests");
  assert.ok(files.length > 600, `only ${files.length} files were found under tests/`);
  for (const known of [HELPER, "tests/html-neuter-reader.test.mjs", "tests/lib/timeBox.worker.mjs"]) {
    assert.ok(files.includes(known), `${known} was not read`);
  }
  const offences = [];
  const counts = { measurements: new Map(), ceilings: new Map(), cpuReads: new Map(), unresolved: new Map() };
  let ceilingsRead = 0;
  for (const file of files) {
    const found = clockReadings(readFileSync(join(ROOT, file), "utf8"), file);
    offences.push(...judge(file, found));
    for (const [kind, map] of Object.entries(counts)) if (found[kind].length > 0) map.set(file, found[kind].length);
    ceilingsRead += found.costBounds.length;
  }
  // The suite's cost ceilings were read at all, so a reader that has stopped looking fails here.
  assert.ok(ceilingsRead >= 15, `only ${ceilingsRead} calls of assertCostUnder were found`);
  for (const [registry, kind] of [
    [MEASUREMENTS, "measurements"],
    [CEILINGS, "ceilings"],
    [CPU_READS, "cpuReads"],
    [UNRESOLVED, "unresolved"],
  ]) {
    for (const entry of registry) {
      const found = counts[kind].get(entry.file) ?? 0;
      if (found !== entry.count) offences.push(`${entry.file} is listed with ${entry.count} ${kind} and has ${found}: change the entry, or remove it if nothing is left`);
      assert.ok(entry.reason.length > 20, `${entry.file} is listed under ${kind} with no reason`);
    }
  }
  assert.deepEqual(offences, []);
});
