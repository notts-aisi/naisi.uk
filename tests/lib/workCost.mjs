/**
 * What a piece of work COST, in CPU time, beside how long the clock ran while
 * it was done; and the one way a test here bounds either.
 *
 * WHY CPU TIME. A test that says "this reader does not backtrack" or "this is
 * read in time that grows with its length" is saying how much work a call
 * does. The wall clock answers a different question: how long the call took
 * to come back, which on a busy machine includes every moment the operating
 * system spent running something else. Bound the wall clock and a fast reader
 * fails whenever the machine is busy enough, with nothing wrong in it; widen
 * the bound to cope and it stops catching what it was written for. CPU time
 * counts only the moments the work was actually being done, so a machine
 * running many other things cannot add to it.
 *
 * WHAT CPU TIME STILL DEPENDS ON. How fast the core is. A slower core, or the
 * same core shared with another thread, does the same work in more CPU time,
 * by a factor (a core two or three times slower spends two or three times as
 * long), never by the open-ended amount a wait adds. So a bound is set from
 * what the work is measured to cost, with room for a core several times
 * slower, and far under what the wrong shape costs: a pattern that backtracks
 * spends seconds, or never returns and is stopped by the time box
 * (`tests/lib/timeBox.mjs`).
 *
 * WHOSE CPU TIME. The thread's own where Node can read it
 * (`process.threadCpuUsage`, from Node 23.9), and the whole process's before
 * that (`process.cpuUsage`). The process's is the thread's plus whatever its
 * other threads did meanwhile (the engine collecting garbage or compiling in
 * the background, and in a test file nothing else, because its tests run one
 * at a time), so it is never less than the thread's: it can only make a
 * bound fail sooner, never let work that costs more through.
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
 * Hold what a piece of work cost under `boundMs` of CPU time. `cost` is what
 * `costOf`, `costOfAsync` or the time box handed back. The message says both
 * numbers, so a failure shows whether the work grew or the machine was busy.
 */
export function assertCostUnder(cost, boundMs, what) {
  assert.ok(
    typeof cost?.cpu === "number" && Number.isFinite(cost.cpu),
    `${what}: no CPU time was measured, so nothing here can say what the work cost`,
  );
  assert.ok(
    cost.cpu < boundMs,
    `${what}: used ${Math.round(cost.cpu)} ms of CPU time (${CPU_TIME_OF}), over ${boundMs} ms; the clock ran ${Math.round(cost.took)} ms`,
  );
}
