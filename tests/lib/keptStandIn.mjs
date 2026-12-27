/**
 * A STAND-IN FOR THE MINUTE CACHE (`@/lib/cache/askedForAMinute`), for a
 * suite whose pages reach a kept read.
 *
 * The real wrapper keeps an answer in Next's data cache, which needs the
 * request Next runs a page inside, and imports `next/cache`, which a suite
 * cannot load. An intake's head and the pages of its Applications tab draw the
 * menu's "Review N" through the menu's kept copy (`keptIntakeWaiting`), so
 * every suite that draws them stands this in, as it stands in for Next's other
 * modules.
 *
 * What it does: each call of a kept read runs the read it wraps (`live`), as
 * the real wrapper does when its cache cannot answer, so a suite sees the
 * number the database holds now. A suite that asks (`keptStandIn.keep(true)`)
 * has answers kept, per read and arguments, as the real cache keeps them for
 * its minute (an answer the read says is not kept, never). And a suite can
 * ask, from inside any database call, whether it runs inside a kept read
 * (`keptStandIn.inside()`), which is how a test tells the one kept reading
 * from a read the page makes itself.
 *
 * The stub's source imports nothing (the loader's rule): it hands each call to
 * a function on `globalThis` that this module sets.
 */
import { AsyncLocalStorage } from "node:async_hooks";

const HANDLE = "__keptForAMinuteStandIn";
const running = new AsyncLocalStorage();
const state = { keep: false, kept: new Map(), asked: [] };

globalThis[HANDLE] = {
  async ask(name, live, args, options) {
    const key = JSON.stringify([name, args]);
    state.asked.push({ name, args });
    if (state.keep && state.kept.has(key)) return state.kept.get(key);
    const answer = await running.run(name, () => live(...args));
    if (state.keep && (!options?.keep || options.keep(answer))) state.kept.set(key, answer);
    return answer;
  },
};

/** The stub entry, for a loader's map or a world's extra stubs. */
export const KEPT_STAND_IN = [
  "@/lib/cache/askedForAMinute",
  "export const KEPT_FOR_SECONDS = 60;\n" +
    "export class DatabaseNotAsked extends Error {}\n" +
    "export function keptForAMinute(name, live, read, options = {}) {\n" +
    `  return (...args) => globalThis[${JSON.stringify(HANDLE)}].ask(name, live, args, options);\n` +
    "}",
];

export const keptStandIn = {
  /** Keep answers from now on (true), or ask the read every time and forget what was kept (false). */
  keep(on) {
    state.keep = on;
    state.kept.clear();
  },
  /** Forget every kept answer and every call seen, as a minute passing would. */
  clear() {
    state.kept.clear();
    state.asked.length = 0;
  },
  /** Every call of a kept read since the last `clear`: its name and arguments. */
  get asked() {
    return state.asked;
  },
  /** Whether the code running now runs inside a kept read. */
  inside() {
    return running.getStore() !== undefined;
  },
};
