/**
 * THE READS HOME, /courses AND A COURSE'S PAGE KEEP FOR A MINUTE, AND THE ONE
 * RULE THEY KEEP: A READ THE DATABASE DID NOT ANSWER IS NEVER KEPT.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The pages stay rendered per request and the reads are kept with Next's data
 * cache (`unstable_cache`, which stores a result only after the function it
 * wraps has returned, and which on a request hands back an entry of ANY age
 * and refreshes a stale one behind the request: read
 * `node_modules/next/dist/server/web/spec-extension/unstable-cache.js`). Here
 * the cache is a stand-in that does both, with a clock, so what is held is the
 * wrapper's own rule:
 *
 *  - no database handle, or a read that throws: nothing is kept, the page's
 *    own read (`live`, unchanged) answers, and the NEXT call asks again;
 *  - a read that returns, "nothing there" included: kept for the minute, and
 *    the next call does not ask;
 *  - what is kept comes back as it went in: a Date is a Date and a Map a Map;
 *  - nothing in the three pages, the footer or the kept reads reads a cookie,
 *    a header or the address, and no other file calls a kept read.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = (...parts) => readFileSync(join(REPO_ROOT, ...parts), "utf8");

globalThis.__kept = { db: {}, store: new Map(), now: 0, refreshes: [] };

// A data cache as Next's is on a request: a result is stored only once the function has returned; an entry is
// handed back WHATEVER ITS AGE, and one past `revalidate` is refreshed behind the request.
const CACHE = `
export function unstable_cache(cb, keys, options) {
  return async (...args) => {
    const w = globalThis.__kept;
    const key = JSON.stringify([keys, args]);
    const hit = w.store.get(key);
    if (hit) {
      if (w.now - hit.at >= options.revalidate * 1000 && !hit.refreshing) {
        hit.refreshing = true;
        w.refreshes.push(
          cb(...args).then(
            (value) => { w.store.set(key, { value, at: w.now }); },
            () => { hit.refreshing = false; },
          ),
        );
      }
      return hit.value;
    }
    const value = await cb(...args);
    w.store.set(key, { value, at: w.now });
    return value;
  };
}`;

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/cache", CACHE],
    ["next/navigation", "export function unstable_rethrow(err) { if (err && err.digest === 'NEXT_INTERNAL') throw err; }"],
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

/** Lets every refresh Next would run behind a request finish. */
const settle = () => Promise.all(globalThis.__kept.refreshes.splice(0));

beforeEach(() => {
  globalThis.__kept = { db: {}, store: new Map(), now: 0, refreshes: [] };
  // The wrapper's own clock is the stand-in's clock.
  mock.method(Date, "now", () => globalThis.__kept.now);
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
  test("an answer of 'nothing there' is kept: the next call within the minute does not ask", async () => {
    const { asked, live, read } = reads({ value: null });
    const kept = keptForAMinute("t-nothing", live, read);
    assert.equal(await kept(), null);
    assert.equal(await kept(), null);
    assert.deepEqual(asked, { live: 0, read: 1 }, "the second call did not ask");
    globalThis.__kept.now = (KEPT_FOR_SECONDS - 1) * 1000;
    assert.equal(await kept(), null);
    assert.equal(asked.read, 1);
    assert.equal(KEPT_FOR_SECONDS, 60);
  });

  test("an entry older than a minute is not used: the page's own read answers, and the next call within the minute uses the refreshed one", async () => {
    let said = "first";
    const { asked, live, read } = reads({ value: () => said });
    const kept = keptForAMinute("t-stale", live, read);
    assert.equal(await kept(), "first");
    // A quiet spell: Next still hands the old entry back (and refreshes it behind the request).
    said = "second";
    globalThis.__kept.now = 5 * 3600 * 1000;
    assert.equal(await kept(), "live", "an answer from hours ago is not shown");
    assert.equal(asked.live, 1);
    await settle();
    assert.equal(asked.read, 2, "the entry was refreshed behind that call");
    assert.equal(await kept(), "second", "within the minute the refreshed answer is used");
    assert.equal(asked.live, 1);
    globalThis.__kept.now += 59 * 1000;
    assert.equal(await kept(), "second");
    globalThis.__kept.now += 2 * 1000;
    assert.equal(await kept(), "live", "and a minute later it is not");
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

describe("what is kept is bounded by what exists", () => {
  test("an answer that is used and not kept is stored nowhere, asked again next time, and live is not asked", async () => {
    const { asked, live, read } = reads({ value: null });
    const kept = keptForAMinute("t-not-kept", live, read, { keep: (answer) => answer !== null });
    assert.equal(await kept("made-up"), null);
    assert.equal(await kept("made-up"), null);
    assert.deepEqual(asked, { live: 0, read: 2 }, "asked again, and live never");
    assert.equal(globalThis.__kept.store.size, 0, "nothing was stored for an address that is not a course");
  });

  test("an answer that is wanted is kept as before", async () => {
    const { asked, live, read } = reads({ value: () => ({ title: "A course" }) });
    const kept = keptForAMinute("t-keep", live, read, { keep: (answer) => answer !== null });
    assert.deepEqual(await kept("real"), { title: "A course" });
    assert.deepEqual(await kept("real"), { title: "A course" });
    assert.equal(asked.read, 1);
    assert.equal(globalThis.__kept.store.size, 1);
  });

  test("a made-up address is never asked about, and no other read runs for a course that is not there", () => {
    const page = source("src", "app", "(public)", "courses", "[courseId]", "page.tsx").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const at = (needle) => page.indexOf(needle);
    const body = page.slice(at("export default async function PublicCoursePage"));
    assert.ok(body.indexOf("asCourseId(courseId) === null") < body.indexOf("keptPublishedCourse(courseId)"));
    assert.ok(body.indexOf("if (!found) notFound();") < body.indexOf("keptCourseRunSet(courseId)"), "the page stops before any other read");
    assert.ok(body.indexOf("keptPublishedCourse(courseId)") < body.indexOf("Promise.all"), "the published course is asked for first and alone");
    assert.doesNotMatch(body.slice(0, body.indexOf("Promise.all")), /keptCourseRunSet|keptCoursePage|keptLastTerm|keptPublicTerm|keptPublicIntakes/);
    const meta = page.slice(at("export async function generateMetadata"), at("export default async function PublicCoursePage"));
    assert.ok(meta.indexOf("asCourseId(courseId) === null") < meta.indexOf("keptPublishedCourse(courseId)"));
    assert.ok(meta.indexOf("keptPublishedCourse(courseId)") < meta.indexOf("keptCoursePage(courseId)"));
    const kept = source("src", "features", "courses", "perCourse", "keptReads.ts");
    assert.match(kept, /"published-course",[\s\S]*keep: \(answer\) => answer !== null/);
  });
});

describe("the wrapper's own manners", () => {
  test("a name is a key: one used twice throws when the module loads", () => {
    keptForAMinute("t-name", async () => 1);
    assert.throws(() => keptForAMinute("t-name", async () => 2), /used twice/);
  });

  test("Next's own errors are rethrown, never read as a failed read", async () => {
    const internal = Object.assign(new Error("redirect"), { digest: "NEXT_INTERNAL" });
    let liveCalls = 0;
    const kept = keptForAMinute("t-internal", async () => (liveCalls += 1), async () => {
      throw internal;
    });
    await assert.rejects(kept(), (err) => err === internal);
    assert.equal(liveCalls, 0);
  });

  test("a failure is logged once, and not at all where the page's own read logs its own", async () => {
    const logged = [];
    const real = console.error;
    console.error = (...args) => logged.push(args);
    try {
      const boom = async () => {
        throw new Error("down");
      };
      await keptForAMinute("t-log-once", async () => "live", boom)();
      assert.equal(logged.length, 1);
      await keptForAMinute("t-log-live", async () => "live", boom, { liveLogs: true })();
      assert.equal(logged.length, 1, "left to the page's own read to log");
      globalThis.__kept.db = null;
      await keptForAMinute("t-log-none", async () => "live", boom)();
      assert.equal(logged.length, 1, "no database is not a failure to report");
    } finally {
      console.error = real;
    }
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

describe("the layout that draws on every public page reads nothing", () => {
  // The public layout and the footer draw on EVERY public page. A read there (a kept read, the per-course
  // reader, the Admin SDK handle, or the data cache) would make each page built once at deploy (about, join,
  // privacy and its versions, terms and its versions, status, resources) a page rebuilt on a timer, and every
  // page that was static would then wait on the database. Only home, /courses and a course's page read, and
  // they do it themselves.
  const FORBIDDEN =
    /from\s+["'](?:@\/features\/courses\/perCourse\/(?:keptReads|fetchPublicIntakes)|@\/lib\/applications\/intakes\/public|@\/lib\/cache\/[^"']*|@\/lib\/firebase\/admin|next\/cache|firebase-admin[^"']*)["']/;

  const layoutFiles = () => {
    const found = [join(REPO_ROOT, "src", "app", "(public)", "layout.tsx")];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name)) found.push(path);
      }
    };
    walk(join(REPO_ROOT, "src", "layout"));
    return found;
  };

  test("nothing under src/layout, and not the public layout, imports a read", () => {
    const files = layoutFiles();
    assert.ok(files.length >= 6, "the walk found the layout files");
    for (const path of files) {
      assert.doesNotMatch(readFileSync(path, "utf8"), FORBIDDEN, path.slice(REPO_ROOT.length + 1));
    }
  });

  test("the footer is a plain component: not async, no await", () => {
    const footer = readFileSync(join(REPO_ROOT, "src", "layout", "PublicFooter.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(footer, /\basync\b|\bawait\b/);
  });

  test("the footer no longer links to leading a group, and the callout on /courses is as it was", () => {
    const nav = readFileSync(join(REPO_ROOT, "src", "layout", "publicNav.ts"), "utf8");
    assert.doesNotMatch(nav.replace(/\/\/.*$/gm, ""), /lead-a-group|"facilitate"/);
    const courses = readFileSync(join(REPO_ROOT, "src", "app", "(public)", "courses", "page.tsx"), "utf8");
    assert.match(courses, /id="lead-a-group"/);
    assert.match(courses, /title="Want to lead a group\?"/);
  });

  test("the guard sees a read: a layout that imported one would fail it", () => {
    assert.match('import { keptPublicIntakes } from "@/features/courses/perCourse/keptReads";', FORBIDDEN);
    assert.match('import { unstable_cache } from "next/cache";', FORBIDDEN);
    assert.match('import { getAdminDb } from "@/lib/firebase/admin";', FORBIDDEN);
    assert.doesNotMatch('import Link from "next/link";', FORBIDDEN);
  });
});

describe("what the kept pages may read", () => {
  const files = [
    ["src", "app", "(public)", "page.tsx"],
    ["src", "app", "(public)", "courses", "page.tsx"],
    ["src", "app", "(public)", "courses", "[courseId]", "page.tsx"],
    ["src", "app", "(public)", "ThisTerm.tsx"],
    ["src", "app", "(public)", "ThisTermCourses.tsx"],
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
      "src/features/courses/perCourse/PastFellows.tsx",
      "src/features/courses/perCourse/keptReads.ts",
      // The menu's Review N on an intake, kept per reader and intake: the reader
      // is handed in as an argument and is part of the key, never read from the
      // request (tests/kept-reads-walk.test.mjs walks what it runs).
      "src/lib/applications/intakes/menuCounts.ts",
    ]);
  });

  test("a course page that is not there is the same answer from the database, and the page is unchanged by it", () => {
    const course = code(files[2]);
    assert.match(course, /if \(!found\) notFound\(\);/);
  });
});
