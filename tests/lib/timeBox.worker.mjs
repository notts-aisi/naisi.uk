/**
 * The worker half of `timeBox.mjs`. It builds its input and loads what it
 * needs, says it is ready (the parent's limit starts then), does one piece of
 * work and reports what the work alone cost in CPU time and how long the
 * clock ran while it was done, or it is terminated by the test that started it.
 *
 * Given a `tenth` as well (an input of the same shape, a tenth as long), it
 * first does the work on that twice, once to warm the reader (so compiling it
 * falls in neither window) and once to cost it, and then on the whole input.
 * The test holds how the cost grew from the one to the other, which the
 * speed of the core does not change, and what the tenth alone cost
 * (`assertCostInStep` in `workCost.mjs`).
 */
import { parentPort, workerData } from "node:worker_threads";
import { createLoader } from "./tsLoader.mjs";
import { costOf } from "./workCost.mjs";

/** Build the input here, so two hundred thousand characters are not copied across threads. */
function inputOf({ input, repeat }) {
  if (typeof input === "string") return input;
  const [prefix, unit, total, suffix] = repeat;
  return prefix + unit.repeat(Math.ceil(total / unit.length)) + suffix;
}

const { work } = workerData;
const input = inputOf(work);
const tenthInput = work.tenth ? inputOf(work.tenth) : null;
let run;
if (work.kind === "call") {
  const { loadTs } = createLoader();
  const loaded = await loadTs(work.module);
  run = (text) => loaded[work.fn](text, ...(work.args ?? []));
} else if (work.kind === "regex-test") {
  const pattern = new RegExp(work.source, work.flags ?? "");
  run = (text) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  };
} else if (work.kind === "regex-replace") {
  const pattern = new RegExp(work.source, work.flags ?? "g");
  run = (text) => text.replace(pattern, " ");
} else {
  throw new Error(`timeBox: no such kind of work as ${JSON.stringify(work.kind)}`);
}

// Everything the work needs is here: the parent counts its limit from now.
parentPort.postMessage({ ready: true });

let tenth;
if (tenthInput !== null) {
  run(tenthInput);
  const spent = costOf(() => run(tenthInput));
  tenth = { cpu: spent.cpu, took: spent.took };
}
const { cpu, took, result } = costOf(() => run(input));
parentPort.postMessage({ cpu, took, tenth, result: typeof result === "string" ? result : String(result) });
