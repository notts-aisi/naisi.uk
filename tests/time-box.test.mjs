/**
 * The time box (`tests/lib/timeBox.mjs`) counts its limit from when the work
 * is ready to run, not from when its worker was made, and a load that never
 * ends is stopped by a limit of its own and reported by name.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Why: before the work runs, the worker builds its input and, for a call,
 * loads and compiles a TypeScript module. On a machine with a load average of
 * about 24 that load alone used the whole of a suite's six seconds, and a
 * reader that is fast was reported as "still running after 6000 ms and was
 * stopped". So the worker says when it is ready and the limit starts then;
 * `took` was always measured around the call alone.
 *
 * The slow load here is real: `tests/fixtures/time-box/slowToLoad.ts` waits
 * `LOAD_MS` while it is evaluated, so loading it takes at least that long, on
 * top of whatever the loader itself takes.
 *
 * Every clock reading here is held to a FLOOR, never a ceiling: a busy
 * machine can only make the clock run longer, so it can never fail one. What
 * the work cost is held to a ceiling through `tests/lib/workCost.mjs`, which
 * reads it from the CPU time the work used.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LOAD_LIMIT_MS, timeBoxed } from "./lib/timeBox.mjs";
import { assertCostUnder, costOfAsync } from "./lib/workCost.mjs";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "time-box", "slowToLoad.ts");
/** What the fixture waits while it loads (its own `LOAD_MS`). */
const LOAD_MS = 1200;
/** A limit far shorter than the load. */
const SHORT_MS = 300;

/** The box's answer, and how long the clock ran before it gave it. */
async function timed(work, limitMs, options) {
  const { result: run, took } = await costOfAsync(() => timeBoxed(work, limitMs, options));
  return { run, took };
}

describe("the limit counts the work, not the load", () => {
  test("a quick call behind a slow load finishes inside a limit shorter than the load", async () => {
    const { run, took } = await timed({ kind: "call", module: FIXTURE, fn: "echo", input: "hello" }, SHORT_MS);
    assert.ok(took >= LOAD_MS, `the module loaded in ${Math.round(took)} ms, so this proves nothing`);
    assert.equal(run.finished, true, `stopped after ${SHORT_MS} ms although the call itself is instant: the limit counted the load`);
    assert.equal(run.result, "hello");
    // The work's own time is the call alone, never the load: the clock ran
    // the whole load outside it, however busy the machine.
    assert.ok(took - run.took >= LOAD_MS, `the call was timed at ${Math.round(run.took)} of the ${Math.round(took)} ms in all, so its time took in the load`);
    // And what it cost is next to nothing.
    assertCostUnder(run, 50, "an echo");
  });

  test("a call that never returns is stopped at the limit, counted from when its module had loaded", async () => {
    const { run, took } = await timed({ kind: "call", module: FIXTURE, fn: "forever", input: "x" }, SHORT_MS);
    assert.deepEqual(run, { finished: false, limitMs: SHORT_MS });
    assert.ok(took >= LOAD_MS + SHORT_MS, `stopped after ${Math.round(took)} ms: before the load and the limit had both passed`);
  });

  test("a pattern that backtracks is still stopped at the limit and reported", async () => {
    // Nested quantifiers on a string that almost matches: if this ever
    // finishes, the box is not measuring what it claims to.
    const { run, took } = await timed({ kind: "regex-test", source: "^(a+)+$", input: `${"a".repeat(40)}!` }, SHORT_MS);
    assert.deepEqual(run, { finished: false, limitMs: SHORT_MS });
    assert.ok(took >= SHORT_MS, `stopped after ${Math.round(took)} ms`);
  });
});

describe("work given a tenth of its input is costed on that first, inside the same limit", () => {
  test("the tenth's cost comes back beside the whole's, and only the whole's answer", async () => {
    const run = await timeBoxed(
      { kind: "call", module: FIXTURE, fn: "echo", repeat: ["<", "ab", 2000, ">"], tenth: { repeat: ["<", "ab", 200, ">"] } },
      SHORT_MS,
    );
    assert.equal(run.finished, true);
    assert.equal(run.result, `<${"ab".repeat(1000)}>`);
    assert.deepEqual(Object.keys(run.tenth).sort(), ["cpu", "took"]);
    assert.ok(Number.isFinite(run.tenth.cpu) && Number.isFinite(run.tenth.took), "the tenth was not costed");
    // Work given no tenth hands none back.
    const plain = await timeBoxed({ kind: "call", module: FIXTURE, fn: "echo", input: "x" }, SHORT_MS);
    assert.equal(plain.tenth, undefined);
  });

  test("a tenth that never returns is stopped at the limit like the whole", async () => {
    const run = await timeBoxed({ kind: "regex-test", source: "^(a+)+$", input: "a", tenth: { input: `${"a".repeat(40)}!` } }, SHORT_MS);
    assert.deepEqual(run, { finished: false, limitMs: SHORT_MS });
  });
});

describe("a load that never ends is stopped by a limit of its own", () => {
  test("the load limit is a minute from when the worker is made", () => {
    assert.equal(LOAD_LIMIT_MS, 60_000);
  });

  test("a load that overruns it is stopped and reported by name, as a load and never as slow work", async () => {
    await assert.rejects(
      timeBoxed({ kind: "call", module: FIXTURE, fn: "echo", input: "x" }, 6000, { loadLimitMs: 200 }),
      (err) => {
        assert.match(err.message, /^timeBox: echo from .*slowToLoad\.ts did not load within 200 ms and was stopped before it ran$/);
        return true;
      },
    );
  });

  test("work that cannot start is reported by name rather than waited for", async () => {
    await assert.rejects(timeBoxed({ kind: "nonsense", input: "x" }, SHORT_MS), /no such kind of work as "nonsense"/);
    await assert.rejects(timeBoxed({ kind: "call", module: FIXTURE, fn: "notThere", input: "x" }, SHORT_MS), /is not a function/);
  });
});
