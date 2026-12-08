/**
 * THE READS HOME, /courses AND A COURSE'S PAGE KEEP FOR A MINUTE, AND THE ONE
 * RULE THEY KEEP: A READ THE DATABASE DID NOT ANSWER IS NEVER KEPT.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The pages stay rendered per request and the reads are kept with Next's data
 * cache (`unstable_cache`, which stores a result only after the function it
 * wraps has returned). Here the cache is a faithful stand-in with that one
 * property and a clock, so what is held is the wrapper's own rule:
 *
 *  - no database handle, or a read that throws: nothing is kept, the page's
 *    own read (`live`, unchanged) answers, and the NEXT call asks again;
 *  - a read that returns, "nothing there" included: kept for the minute, and
 *    the next call does not ask;
 *  - what is kept comes back as it went in: a Date is a Date and a Map a Map;
 *  - nothing in the three pages, the footer or the kept reads reads a cookie,
 *    a header or the address, and no other file calls a kept read.
 */
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = (...parts) => readFileSync(join(REPO_ROOT, ...parts), "utf8");

globalThis.__kept = { db: {}, store: new Map(), now: 0 };

// A data cache with Next's rule: a result is stored only once the function has returned, and is fresh for `revalidate` seconds.
const CACHE = `
export function unstable_cache(cb, keys, options) {
  return async (...args) => {
    const w = globalThis.__kept;
    const key = JSON.stringify([keys, args]);
    const hit = w.store.get(key);
    if (hit && w.now - hit.at < options.revalidate * 1000) return hit.value;
    const value = await cb(...args);
    w.store.set(key, { value, at: w.now });
    return value;
  };
}`;

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/cache", CACHE],
    ["@/lib/firebase/admin", "export function getAdminDb() { return globalThis.__kept.db; }"],
  ]),
});
const { keptForAMinute, KEPT_FOR_SECONDS } = await loadTs("lib/cache/askedForAMinute.ts");
const { encode, decode } = await loadTs("lib/cache/keepJson.ts");

/** A pair of reads that count how often each is asked. */
function reads({ value, readThrows = false } = {}) {
  const asked = { live: 0, read: 0 };
  const live = async () => {
    asked.live += 1;
    return "live";
  };
  const read = async () => {
    asked.read += 1;
    if (readThrows) throw new Error("the read did not come back");
    return typeof value === "function" ? value() : value;
  };
  return { asked, live, read };
}

const quiet = async (fn) => {
  const real = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = real;
  }
};

beforeEach(() => {
  globalThis.__kept = { db: {}, store: new Map(), now: 0 };
});

describe("a read that was not answered is not kept", () => {
  test("with no database the page's own read answers, nothing is stored, and the next call asks again", async () => {
    globalThis.__kept.db = null;
    const { asked, live, read } = reads({ value: "from the database" });
    const kept = keptForAMinute("t-null-db", live, read);
    assert.equal(await kept(), "live");
    assert.equal(await kept(), "live");
    assert.deepEqual(asked, { live: 2, read: 0 }, "the database was never asked, and nothing was kept");
    assert.equal(globalThis.__kept.store.size, 0);
    // The database comes back: the very next call reads it and keeps the answer.
    globalThis.__kept.db = {};
    assert.equal(await kept(), "from the database");
    assert.equal(asked.read, 1);
    assert.equal(globalThis.__kept.store.size, 1);
  });

  test("a read that throws is not kept, the page's own read answers, and the next call asks again", async () => {
    const { asked, live, read } = reads({ readThrows: true });
    const kept = keptForAMinute("t-throws", live, read);
    assert.equal(await quiet(() => kept()), "live");
    assert.equal(await quiet(() => kept()), "live");
    assert.deepEqual(asked, { live: 2, read: 2 }, "asked again each time");
    assert.equal(globalThis.__kept.store.size, 0);
  });

  test("a read the page made before that throws still throws, from the page's own read", async () => {
    const kept = keptForAMinute(
      "t-old-throws",
      async () => {
        throw new Error("as it always did");
      },
      async () => {
        throw new Error("the cache's copy");
      },
    );
    await assert.rejects(quiet(() => kept()), /as it always did/);
  });
});

describe("a read that was answered is kept for the minute", () => {
  test("an answer of 'nothing there' is kept, and asked again only after the minute", async () => {
    const { asked, live, read } = reads({ value: null });
    const kept = keptForAMinute("t-nothing", live, read);
    assert.equal(await kept(), null);
    assert.equal(await kept(), null);
    assert.deepEqual(asked, { live: 0, read: 1 }, "the second call did not ask");
    globalThis.__kept.now = (KEPT_FOR_SECONDS - 1) * 1000;
    assert.equal(await kept(), null);
    assert.equal(asked.read, 1);
    globalThis.__kept.now = (KEPT_FOR_SECONDS + 1) * 1000;
    assert.equal(await kept(), null);
    assert.equal(asked.read, 2, "after the minute it asks again");
    assert.equal(KEPT_FOR_SECONDS, 60);
  });

  test("an empty list and an empty map are answers too", async () => {
    const list = reads({ value: [] });
    const keptList = keptForAMinute("t-empty-list", list.live, list.read);
    await keptList();
    await keptList();
    assert.equal(list.asked.read, 1);
    const map = reads({ value: () => new Map() });
    const keptMap = keptForAMinute("t-empty-map", map.live, map.read);
    assert.ok((await keptMap()) instanceof Map);
    await keptMap();
    assert.equal(map.asked.read, 1);
  });

  test("a Date, a Map and a Set come back as they went in", async () => {
    const at = new Date("2027-01-31T23:59:00Z");
    const { live, read } = reads({
      value: () => ({ at, byId: new Map([["a", { when: at }]]), ids: new Set(["x", "y"]), none: null, list: [1, "two"] }),
    });
    const kept = keptForAMinute("t-shapes", live, read);
    await kept();
    const again = await kept();
    assert.ok(again.at instanceof Date && again.at.getTime() === at.getTime());
    assert.ok(again.byId instanceof Map && again.byId.get("a").when instanceof Date);
    assert.deepEqual([...again.ids], ["x", "y"]);
    assert.equal(again.none, null);
    assert.deepEqual(again.list, [1, "two"]);
  });

  test("each argument is its own entry, and an argument that failed does not poison another", async () => {
    let calls = 0;
    const kept = keptForAMinute(
      "t-args",
      async (id) => `live ${id}`,
      async (_db, id) => {
        calls += 1;
        if (id === "bad") throw new Error("down");
        return `read ${id}`;
      },
    );
    assert.equal(await kept("a"), "read a");
    assert.equal(await quiet(() => kept("bad")), "live bad");
    assert.equal(await kept("b"), "read b");
    assert.equal(await kept("a"), "read a");
    assert.equal(calls, 3, "a was kept, bad and b were asked once each");
  });
});

describe("keepJson", () => {
  test("a round trip keeps an instant, and an unreadable one stays unreadable", () => {
    const back = decode(encode({ a: new Date("2027-02-01T00:00:00Z"), b: new Date(Number.NaN), c: [new Date(0)] }));
    assert.equal(back.a.toISOString(), "2027-02-01T00:00:00.000Z");
    assert.ok(Number.isNaN(back.b.getTime()));
    assert.equal(back.c[0].getTime(), 0);
  });

  test("a plain value that only looks tagged is left alone", () => {
    assert.deepEqual(decode(encode({ v: "Date", t: "Map" })), { v: "Date", t: "Map" });
  });
});

describe("what the kept pages may read", () => {
  const files = [
    ["src", "app", "(public)", "page.tsx"],
    ["src", "app", "(public)", "courses", "page.tsx"],
    ["src", "app", "(public)", "courses", "[courseId]", "page.tsx"],
    ["src", "app", "(public)", "ThisTerm.tsx"],
    ["src", "app", "(public)", "ThisTermCourses.tsx"],
    ["src", "layout", "PublicFooter.tsx"],
    ["src", "features", "courses", "perCourse", "keptReads.ts"],
    ["src", "lib", "cache", "askedForAMinute.ts"],
  ];
  const code = (parts) => source(...parts).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  test("no cookie, header, address, session or request-dependent call", () => {
    for (const parts of files) {
      assert.doesNotMatch(
        code(parts),
        /\b(cookies|headers|connection|draftMode|getCurrentUser|useSearchParams|searchParams)\b/,
        parts.join("/"),
      );
    }
  });

  test("the pages stay rendered per request, so a build with no database makes no copy of them", () => {
    for (const parts of files.slice(0, 3)) {
      assert.match(code(parts), /export const dynamic = "force-dynamic";/, parts.join("/"));
      assert.doesNotMatch(code(parts), /export const revalidate/, `${parts.join("/")}: a page kept whole would keep an empty state`);
    }
  });

  test("the three pages and the footer ask the kept reads, not the reads they replaced", () => {
    const course = code(files[2]);
    for (const live of ["getPublishedCourse(", "getCourseRunSet(", "fetchCoursePage(", "fetchPublicTerm(", "fetchLastTerm(", "fetchLiveRoundForRuns(", "fetchFormRoundForCourse(", "fetchGroupPicker("]) {
      assert.ok(!course.includes(live), `the course page still calls ${live}`);
    }
    assert.match(course, /fetchRunIsNamedByAnIntake/, "the check that stands between a visitor and an apply link stays live");
    const courses = code(files[1]);
    for (const live of ["listPublishedCourses(", "fetchCourseCrests(", "fetchPublicTerm(", "fetchPublicIntakes("]) {
      assert.ok(!courses.includes(live), `/courses still calls ${live}`);
    }
    const home = code(files[0]);
    assert.ok(!/fetchPublicTerm\(|fetchPublicIntakes\(/.test(home));
    assert.ok(!/getPublishedCourse\(/.test(code(files[3])));
  });

  test("nothing else calls a kept read: every other caller of a shared read is untouched", () => {
    const callers = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && /from\s+"[^"]*\/(keptReads|askedForAMinute)"/.test(readFileSync(path, "utf8"))) {
          callers.push(path.slice(REPO_ROOT.length + 1));
        }
      }
    };
    walk(join(REPO_ROOT, "src"));
    assert.deepEqual(callers.sort(), [
      "src/app/(public)/ThisTerm.tsx",
      "src/app/(public)/courses/[courseId]/page.tsx",
      "src/app/(public)/courses/page.tsx",
      "src/app/(public)/page.tsx",
      "src/features/courses/perCourse/keptReads.ts",
      "src/layout/PublicFooter.tsx",
    ]);
  });

  test("a course page that is not there is the same answer from the database, and the page is unchanged by it", () => {
    const course = code(files[2]);
    assert.match(course, /if \(!found\) notFound\(\);/);
  });
});
