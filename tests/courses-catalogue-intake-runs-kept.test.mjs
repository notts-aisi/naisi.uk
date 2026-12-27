/**
 * THE OLDER COURSE CATALOGUE'S KEPT READ NEVER KEEPS A FAILED CHECK OF WHICH
 * RUNS AN INTAKE NAMES (run via `npm test`).
 *
 * `/courses` keeps its catalogue read for a minute (`keptPublishedCourses`).
 * The catalogue leaves out every run an intake names, from one read of the
 * per-course terms, and when that read fails it fails closed: every run is
 * left out. That answer is used for the one request and must never be kept, so
 * the very next request reads again. Held here with the real kept read, the
 * real catalogue and a stand-in for Next's data cache that stores a result
 * only once the function it wraps has returned, as Next's does.
 */
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { applySeed } from "./lib/intakeApplyWorld.mjs";
import { COURSE, RUN, makeWorld } from "./lib/handoverWorld.mjs";

/** The `formVersion` a per-course term is stored with. */
const PER_COURSE_FORM_VERSION = 3;

const CACHE = `
export function unstable_cache(cb, keys) {
  return async (...args) => {
    const store = (globalThis.__catalogueKeptStore ??= new Map());
    const key = JSON.stringify([keys, args]);
    if (store.has(key)) return store.get(key);
    const value = await cb(...args);
    store.set(key, value);
    return value;
  };
}`;

const made = makeWorld("__catalogueKept", [
  ["next/cache", CACHE],
  ["next/navigation", "export function unstable_rethrow() {}\nexport function notFound() { throw new Error('NEXT_NOT_FOUND'); }\nexport function redirect() { throw new Error('NEXT_REDIRECT'); }"],
]);
const { world, reset, loadTs } = made;
const { keptPublishedCourses } = await loadTs(join("features", "courses", "perCourse", "keptReads.ts"));

/** The world's database, with the read of the per-course terms failing while `failing` is true. */
let failing = false;
function withFailingTermsRead(db) {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "collection") return Reflect.get(target, prop, receiver);
      return (name) => {
        const real = target.collection(name);
        if (name !== "admissionRounds") return real;
        return new Proxy(real, {
          get(collection, key, inner) {
            if (key !== "where") return Reflect.get(collection, key, inner);
            return (field, op, value) => {
              if (failing && field === "formVersion" && value === PER_COURSE_FORM_VERSION) {
                return { get: async () => { throw new Error("the per-course terms did not come back"); } };
              }
              return collection.where(field, op, value);
            };
          },
        });
      };
    },
  });
}

const cardRun = (entries, courseId) => entries.find((entry) => entry.course.id === courseId)?.featuredRun?.run.id ?? null;

beforeEach(() => {
  globalThis.__catalogueKeptStore = new Map();
  failing = false;
  reset(applySeed());
  world.db = withFailingTermsRead(world.db);
});

describe("a failed check of the runs intakes name", () => {
  test("is used for that request, failing closed, and not kept: the next request reads again", async () => {
    failing = true;
    const first = await keptPublishedCourses();
    assert.equal(cardRun(first, COURSE.agi), null, "failing closed, no run is a card's run for this request");
    assert.equal(globalThis.__catalogueKeptStore.size, 0, "nothing was kept");
    failing = false;
    const second = await keptPublishedCourses();
    assert.equal(cardRun(second, COURSE.agi), RUN.agi, "the next request read again, and Autumn's run is the card's run");
    assert.equal(globalThis.__catalogueKeptStore.size, 1, "an answer the database gave is kept");
  });

  test("an answer the database gave is kept for the minute, so a later failure is not even asked", async () => {
    const first = await keptPublishedCourses();
    assert.equal(cardRun(first, COURSE.agi), RUN.agi);
    failing = true;
    const second = await keptPublishedCourses();
    assert.equal(cardRun(second, COURSE.agi), RUN.agi);
  });
});
