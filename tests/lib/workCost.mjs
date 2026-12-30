/**
 * What a piece of work COST, in CPU time, beside how long the clock ran while
 * it was done; and the ways a test here bounds it.
 *
 * WHY CPU TIME. A test that says "this reader does not backtrack" or "this is
 * read in time that grows with its length" is saying how much work a call
 * does. The wall clock answers a different question: how long the call took
 * to come back, which on a busy machine includes every moment the operating
 * system spent running something else. Bound the wall clock and a fast reader
 * fails whenever the machine is busy enough, with nothing wrong in it; widen
 * the bound to cope and it stops catching what it was written for. CPU time
 * counts only the moments the work was actually being done, so a busy machine
 * cannot add a wait to it; a slower core, or one shared with another thread,
 * multiplies it.
 *
 * WHOSE CPU TIME. The thread's own where Node can read it
 * (`process.threadCpuUsage`: Node 23.9 on, and the current 22.x), and the
 * whole process's before that (`process.cpuUsage`). The process's is the
 * thread's plus whatever its other threads did meanwhile: in a test file,
 * whose tests run one at a time, that is the engine collecting garbage and
 * compiling the call's code in the background, which on the first call in a
 * fresh worker can be several times the call's own time.
 *
 * WHAT A CEILING HOLDS (`assertCostUnder`): the most the work's own thread
 * can have spent, which is the smaller of the CPU time read and how long the
 * clock ran. The thread the call ran on cannot have used more than either:
 * not more than the clock ran, being one thread, and not more than the CPU
 * time read, which is its own or more. On a busy machine the CPU time is the
 * smaller; on a quiet one reading the whole process's, the clock can be. So
 * work that costs its own thread more than the ceiling fails on any machine,
 * busy or quiet, and a busy machine cannot fail work that is cheap.
 *
 * WHAT A CEILING STILL DEPENDS ON. How fast the core is. A slower core, or
 * the same core shared with another thread, does the same work in more CPU
 * time, by a factor (a core two or three times slower spends two or three
 * times as long), never by the open-ended amount a wait adds. So a ceiling is
 * set from what the work is measured to cost, with room for a core several
 * times slower, and far under what the wrong shape costs: a pattern that
 * backtracks spends seconds, or never returns and is stopped by the time box
 * (`tests/lib/timeBox.mjs`).
 *
 * GROWTH, WHICH NO CORE CHANGES (`assertCostInStep`). Where a slower core
 * could reach a ceiling, the work is also costed on a tenth of its input, in
 * the same worker just before the whole (the time box does it when the work
 * carries a `tenth`). A reader in step with its length costs about ten times
 * as much on ten times the input, one that reads every character again from
 * every other about a hundred times, and one that backtracks far more, on any
 * core. So the work fails only when it is over the ceiling AND grew by more
 * than the multiple the test allows: a slow core makes both calls slower
 * together and does not change how the one grew from the other.
 *
 * A COST THAT DOES NOT GROW (the same extra time on the tenth as on the
 * whole) looks like a slow core to growth alone, so over the ceiling the work
 * also fails when the tenth ALONE cost more than half the ceiling. A cost
 * that puts the whole over the ceiling without growing puts nearly as much on
 * the tenth, while an honest reader's tenth is a small part of the ceiling:
 * on the course page's cleaner a few milliseconds, at most about 80 on slow
 * cores with the machine kept busy, against half of 1,000. That half is the
 * one place a core's speed still counts: a core some six times slower again,
 * kept as busy, would bring an honest tenth to it.
 */
import assert from "node:assert/strict";

const read =
  typeof process.threadCpuUsage === "function"
    ? (since) => process.threadCpuUsage(since)
    : (since) => process.cpuUsage(since);

/** Which CPU time `costOf` reads here, as a failure names it. */
export const CPU_TIME_OF = typeof process.threadCpuUsage === "function" ? "this thread" : "this process";

/** A reading to hand to `cpuMsSince` later. */
export function cpuNow() {
  return read();
}

/** The CPU time spent since `reading`, in milliseconds. */
export function cpuMsSince(reading) {
  const spent = read(reading);
  return (spent.user + spent.system) / 1000;
}

/**
 * Do `call` once and say what it cost.
 *
 * @returns {{ cpu: number, took: number, result: unknown }} `cpu` the CPU time
 *   it used and `took` how long the clock ran, both in milliseconds.
 */
export function costOf(call) {
  const cpuFrom = cpuNow();
  const started = performance.now();
  const result = call();
  const took = performance.now() - started;
  return { cpu: cpuMsSince(cpuFrom), took, result };
}

/** As `costOf`, for a call that returns a promise: what it cost until the promise settled. */
export async function costOfAsync(call) {
  const cpuFrom = cpuNow();
  const started = performance.now();
  const result = await call();
  const took = performance.now() - started;
  return { cpu: cpuMsSince(cpuFrom), took, result };
}

/**
 * Hold what a piece of work cost its own thread under `boundMs`: it fails
 * only when both the CPU time and the clock are over. `cost` is what
 * `costOf`, `costOfAsync` or the time box handed back. The message gives both
 * numbers.
 */
export function assertCostUnder(cost, boundMs, what) {
  const measured = (value) => typeof value === "number" && Number.isFinite(value);
  assert.ok(measured(cost?.cpu), `${what}: no CPU time was measured, so nothing here can say what the work cost`);
  assert.ok(measured(cost.took), `${what}: the clock was not read, so nothing here can say what the work cost`);
  assert.ok(
    Math.min(cost.cpu, cost.took) < boundMs,
    `${what}: ${Math.round(cost.cpu)} ms of CPU time (${CPU_TIME_OF}) and ${Math.round(cost.took)} ms on the clock, both over ${boundMs} ms`,
  );
}

/**
 * Hold what a piece of work cost to its ceiling, or, where it is over, to
 * how its cost grew: `cost` is what the time box handed back for work that
 * carried a `tenth`. It passes when the whole cost its own thread less than
 * `boundMs`, as `assertCostUnder` does. Over that, it fails when the whole
 * cost more than `multiple` times the tenth, or when the tenth alone cost
 * more than half of `boundMs`, and says every number.
 */
export function assertCostInStep(cost, boundMs, multiple, what) {
  const measured = (value) => typeof value === "number" && Number.isFinite(value);
  assert.ok(measured(cost?.cpu) && measured(cost.took), `${what}: the whole was not costed, so nothing here can say what the work cost`);
  assert.ok(
    measured(cost.tenth?.cpu) && measured(cost.tenth.took),
    `${what}: no tenth of the input was costed, so nothing here can say how the cost grew`,
  );
  const whole = Math.min(cost.cpu, cost.took);
  if (whole < boundMs) return;
  const tenth = Math.min(cost.tenth.cpu, cost.tenth.took);
  const over = `${what}: ${Math.round(cost.cpu)} ms of CPU time (${CPU_TIME_OF}) and ${Math.round(cost.took)} ms on the clock, both over ${boundMs} ms`;
  assert.ok(
    whole <= multiple * tenth,
    `${over}, and ${(whole / tenth).toFixed(1)} times what a tenth of the input cost (${tenth.toFixed(1)} ms), more than the ${multiple} allowed`,
  );
  assert.ok(
    tenth <= boundMs / 2,
    `${over}, and a tenth of the input alone cost ${tenth.toFixed(1)} ms, more than half of ${boundMs} ms: a cost that does not grow with the input`,
  );
}
