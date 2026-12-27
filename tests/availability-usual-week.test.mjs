/**
 * A PERSON'S USUAL WEEK AND WEEK-BY-WEEK CHANGES (`availability/{uid}`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The library (`src/lib/applications/availability/`), its four routes under
 * `/api/availability`, and the staff reader beside `paintedWeekOf` are run
 * for real, against an in-memory stand-in for the Admin SDK, as every kind of
 * caller: signed out, a rejected account, a view-as session, a pending
 * account and a member. Held here:
 *
 *  - a person saves a usual week, changes one week, sees the three states,
 *    marks it right, changes it again and the mark clears;
 *  - a week painted back to the usual week stores no differences;
 *  - a route reads and writes ONLY the session's own document, whatever the
 *    request carries;
 *  - a stored value that cannot be read gives an empty week, never a full one;
 *  - the staff reader answers given / none-given / not-on-file, with the
 *    week's differences, and a combined form's reader is unchanged;
 *  - the person's main campus: every save carries it and none goes without
 *    it, it is one of the three real campuses and never Online, a record
 *    saved before it existed reads "not said", and only the session's own
 *    record takes it, whoever the caller is;
 *  - every save from When you're free carries the usual week the page was
 *    drawn from, and is refused with the fresh week when the stored one has
 *    moved since; a change of campus alone sends the usual week back as drawn,
 *    so it never rewrites a week painted elsewhere (the bodies are built by
 *    the page's own helper, `saves.ts`);
 *  - where else they can get to on weekdays and at weekends: not said and
 *    said-nowhere never read as each other, unknown values are dropped, a new
 *    main campus leaves the weekday list and not the weekend one, a save that
 *    carries no list leaves it as it was, and only the person's own record
 *    takes them.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------
// An in-memory Admin SDK, and the world the routes run in
// ---------------------------------------------------------------------------

function makeDb() {
  const docs = new Map();
  const versions = new Map();
  const write = (path, data, options) => {
    docs.set(path, options?.merge ? { ...(docs.get(path) ?? {}), ...data } : data);
    versions.set(path, (versions.get(path) ?? 0) + 1);
  };
  const refOf = (path) => ({
    path,
    id: path.split("/").pop(),
    async get() {
      return { exists: docs.has(path), id: path.split("/").pop(), data: () => docs.get(path) };
    },
    async set(data, options) {
      write(path, data, options);
    },
  });
  const db = {
    docs,
    collection: (name) => ({ doc: (id) => refOf(`${name}/${id}`) }),
    /** Optimistic, as the real one is: a transaction whose reads changed under it runs again. */
    async runTransaction(fn) {
      for (;;) {
        const reads = new Map();
        const writes = [];
        const tx = {
          get: async (ref) => {
            reads.set(ref.path, versions.get(ref.path) ?? 0);
            await Promise.resolve();
            return ref.get();
          },
          set: (ref, data, options) => writes.push([ref.path, data, options]),
        };
        const out = await fn(tx);
        if ([...reads].every(([path, v]) => (versions.get(path) ?? 0) === v)) {
          for (const [path, data, options] of writes) write(path, data, options);
          return out;
        }
      }
    },
  };
  return db;
}

const world = { db: makeDb(), user: null, viewAs: false };
globalThis.__availabilityWorld = world;
globalThis.__availabilityNR = class NextResponse {
  constructor(body, init) {
    this.body = body;
    this.status = (init && init.status) || 200;
  }
  static json(body, init) {
    return new NextResponse(body, init);
  }
};

const loader = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/server", "export const NextResponse = globalThis.__availabilityNR;"],
    ["@/lib/firebase/admin", "export function getAdminDb() { return globalThis.__availabilityWorld.db; }"],
    ["@/lib/firebase/session", "export async function getCurrentUser() { return globalThis.__availabilityWorld.user; }"],
    [
      "@/lib/firebase/impersonation",
      "export async function assertNotImpersonating() {\n" +
        "  return globalThis.__availabilityWorld.viewAs ? globalThis.__availabilityNR.json({ error: 'view-as' }, { status: 403 }) : null;\n" +
        "}",
    ],
  ]),
});

const model = await loader.loadTs("lib/applications/availability/model.ts");
const store = await loader.loadTs("lib/applications/availability/store.ts");
const painted = {
  ...(await loader.loadTs("lib/applications/handover/paintedWeek.ts")),
  ...(await loader.loadTs("lib/applications/handover/paintedWeekOfAvailability.ts")),
};
const availability = await loader.loadTs("lib/admissions/availability.ts");
const campusWords = await loader.loadTs("lib/courses/campusWords.ts");
const campusForm = await loader.loadTs("lib/courses/campusForm.ts");
const saves = await loader.loadTs("features/applications/availability/saves.ts");
const freeWords = await loader.loadTs("features/applications/availability/words.ts");
const routes = {
  read: await loader.loadTs("app/api/availability/route.ts"),
  usual: await loader.loadTs("app/api/availability/usual/route.ts"),
  week: await loader.loadTs("app/api/availability/week/route.ts"),
  right: await loader.loadTs("app/api/availability/week/right/route.ts"),
};

const GRID = availability.DEFAULT_AVAILABILITY_GRID;
const NOW = new Date();
const WEEKS = model.changeableWeeks(NOW);
const THIS_WEEK = WEEKS[0];
const NEXT_WEEK = WEEKS[1];

const person = (uid, role) => ({ uid, role, email: `${uid}@example.com`, displayName: uid });
const asUser = (user, extra = {}) => {
  world.db = makeDb();
  world.user = user;
  world.viewAs = false;
  Object.assign(world, extra);
};

/** A week painted as columns: `[day, from, to]` runs (to exclusive) of slots. */
function paint(runs) {
  const count = availability.slotCountFor(GRID);
  const columns = Array.from({ length: 7 }, () => new Array(count).fill(false));
  for (const [day, from, to] of runs) for (let s = from; s < to; s += 1) columns[day][s] = true;
  return columns;
}
const daysOf = (runs) => availability.encodeMask(paint(runs), GRID);
/** The main campus every save on When you're free carries; a body that names its own (or `campus: undefined`) keeps it. */
const CAMPUS = "jubilee";
/** The usual week a page drawn just now would carry: what the signed-in person has stored. A body that names its own keeps it. */
const drawnUsual = () => model.normaliseAvailability(world.user ? (world.db.docs.get(`availability/${world.user.uid}`) ?? null) : null).usualWeek.days;
const withCampus = (body) => {
  if (!body || typeof body !== "object") return body;
  return { ...(Object.hasOwn(body, "campus") ? {} : { campus: CAMPUS }), ...(Object.hasOwn(body, "usual") ? {} : { usual: drawnUsual() }), ...body };
};
/** The stored usual week of one record, for a writer called with no page in front of it. */
const storedUsual = (db, uid = "pat") => model.normaliseAvailability(db.docs.get(`availability/${uid}`) ?? null).usualWeek.days;
const jsonReq = (body) =>
  new Request("https://example.test/api/availability", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(withCampus(body)),
  });

const USUAL_RUNS = [
  [1, 0, 8],
  [3, 4, 12],
];

async function put(route, body) {
  return route.PUT(jsonReq(body));
}

describe("the routes, as every kind of caller", () => {
  const calls = [
    ["read", () => routes.read.GET()],
    ["usual", () => put(routes.usual, { days: daysOf(USUAL_RUNS) })],
    ["week", () => put(routes.week, { week: THIS_WEEK, days: daysOf(USUAL_RUNS) })],
    ["right", () => routes.right.POST(jsonReq({ week: THIS_WEEK, days: daysOf(USUAL_RUNS), usual: daysOf([]) }))],
  ];

  for (const [name, call] of calls) {
    test(`${name}: signed out is refused, a rejected account is refused, a view-as session is refused`, async () => {
      asUser(null);
      assert.equal((await call()).status, 401);
      asUser(person("rae", "rejected"));
      assert.equal((await call()).status, 403);
      asUser(person("mo", "member"), { viewAs: true });
      assert.equal((await call()).status, 403);
      assert.equal(world.db.docs.size, 0, "a refused caller writes nothing");
    });

    test(`${name}: a pending account and a member are let in`, async () => {
      for (const role of ["pending", "member"]) {
        asUser(person("pat", role));
        assert.equal((await call()).status, 200);
      }
    });
  }
});

describe("one person's week, end to end", () => {
  test("a usual week, one changed week, its three states, marked right, changed again", async () => {
    asUser(person("pat", "pending"));

    // The usual week creates the record.
    let res = await put(routes.usual, { days: daysOf(USUAL_RUNS) });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.availability.usual, daysOf(USUAL_RUNS));

    // A new week shows the usual week, unchanged and not marked.
    let week = res.body.availability.weeks.find((w) => w.week === NEXT_WEEK);
    assert.deepEqual(week.days, daysOf(USUAL_RUNS));
    assert.equal(week.changed, false);
    assert.equal(week.confirmedAt, null);

    // Change the week: lose Monday's first hour, gain Friday evening.
    const changed = [
      [1, 4, 8],
      [3, 4, 12],
      [5, 40, 48],
    ];
    res = await put(routes.week, { week: NEXT_WEEK, days: daysOf(changed) });
    assert.equal(res.status, 200);
    week = res.body.availability.weeks.find((w) => w.week === NEXT_WEEK);
    assert.deepEqual(week.days, daysOf(changed));
    assert.equal(week.changed, true);

    // Stored: ONLY the differences.
    const stored = world.db.docs.get("availability/pat");
    const entry = stored.weeks[NEXT_WEEK];
    assert.deepEqual(entry.added, daysOf([[5, 40, 48]]));
    assert.deepEqual(entry.removed, daysOf([[1, 0, 4]]));
    assert.equal(entry.confirmedAt, null);

    // The three states for the page: free from usual, free only this week, not free.
    const usual = availability.decodeMask(stored.usualWeek.days, GRID);
    const thisWeek = availability.decodeMask(week.days, GRID);
    assert.equal(thisWeek[3][5] && usual[3][5], true, "free from the usual week");
    assert.equal(thisWeek[5][41] && !usual[5][41], true, "free, changed for this week");
    assert.equal(!thisWeek[1][1], true, "not free");

    // Marked right.
    res = await routes.right.POST(jsonReq({ week: NEXT_WEEK, days: daysOf(changed), usual: daysOf(USUAL_RUNS) }));
    assert.equal(res.status, 200);
    assert.ok(res.body.availability.weeks.find((w) => w.week === NEXT_WEEK).confirmedAt);

    // Saving the very same week leaves the mark.
    res = await put(routes.week, { week: NEXT_WEEK, days: daysOf(changed) });
    assert.ok(res.body.availability.weeks.find((w) => w.week === NEXT_WEEK).confirmedAt);

    // Changing it afterwards clears the mark.
    res = await put(routes.week, { week: NEXT_WEEK, days: daysOf([[5, 40, 44]]) });
    assert.equal(res.body.availability.weeks.find((w) => w.week === NEXT_WEEK).confirmedAt, null);
  });

  test("a week painted back to the usual week stores no differences", async () => {
    asUser(person("pat", "member"));
    await put(routes.usual, { days: daysOf(USUAL_RUNS) });
    await put(routes.week, { week: NEXT_WEEK, days: daysOf([[2, 0, 4]]) });
    assert.ok(world.db.docs.get("availability/pat").weeks[NEXT_WEEK]);
    const res = await put(routes.week, { week: NEXT_WEEK, days: daysOf(USUAL_RUNS) });
    assert.equal(res.body.availability.weeks.find((w) => w.week === NEXT_WEEK).changed, false);
    assert.equal(world.db.docs.get("availability/pat").weeks[NEXT_WEEK], undefined);
  });

  test("changing the usual week leaves every stored week's differences as they are", async () => {
    asUser(person("pat", "member"));
    await put(routes.usual, { days: daysOf(USUAL_RUNS) });
    await put(routes.week, { week: NEXT_WEEK, days: daysOf([[1, 4, 8], [3, 4, 12], [5, 40, 48]]) });
    const before = JSON.stringify(world.db.docs.get("availability/pat").weeks);
    await put(routes.usual, { days: daysOf([[2, 0, 8]]) });
    assert.equal(JSON.stringify(world.db.docs.get("availability/pat").weeks), before);
  });

  test("a route reads and writes only the session's own document, whatever the request carries", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/zed", { grid: GRID, usualWeek: { ...GRID, days: daysOf([[0, 0, 48]]) }, weeks: {} });
    const zedBefore = JSON.stringify(world.db.docs.get("availability/zed"));
    const sneaky = { uid: "zed", id: "zed", path: "availability/zed", ownerUid: "zed" };
    await put(routes.usual, { ...sneaky, days: daysOf(USUAL_RUNS) });
    await put(routes.week, { ...sneaky, week: NEXT_WEEK, days: daysOf([[2, 0, 4]]) });
    await routes.right.POST(jsonReq({ ...sneaky, week: NEXT_WEEK, days: daysOf(USUAL_RUNS), usual: daysOf(USUAL_RUNS) }));
    const read = await routes.read.GET();
    assert.equal(JSON.stringify(world.db.docs.get("availability/zed")), zedBefore);
    assert.deepEqual([...world.db.docs.keys()].sort(), ["availability/pat", "availability/zed"]);
    assert.deepEqual(read.body.availability.usual, daysOf(USUAL_RUNS), "the read is the caller's own, not zed's");
  });

  test("the routes refuse a body that does not fit", async () => {
    asUser(person("pat", "member"));
    const good = daysOf(USUAL_RUNS);
    assert.equal((await put(routes.usual, { days: good.slice(1) })).status, 400);
    assert.equal((await put(routes.usual, { days: [...good.slice(1), "zz"] })).status, 400);
    assert.equal((await put(routes.usual, { days: [...good.slice(1), good[0] + "0"] })).status, 400);
    assert.equal((await put(routes.usual, {})).status, 400);
    const tuesday = model.changeableWeeks(NOW)[1].replace(/\d\d$/, (d) => String(Number(d) + 1).padStart(2, "0"));
    for (const week of [tuesday, "2020-01-06", "nope", null, 7]) {
      assert.equal((await put(routes.week, { week, days: good })).status, 400, String(week));
      assert.equal((await routes.right.POST(jsonReq({ week, days: good, usual: good }))).status, 400, String(week));
    }
    // More than twelve weeks ahead.
    const far = model.changeableWeeks(new Date(NOW.getTime() + 14 * 7 * 86400000)).at(-1);
    assert.equal((await put(routes.week, { week: far, days: good })).status, 400);
    // The week before this one has ended.
    const last = model.changeableWeeks(new Date(NOW.getTime() - 7 * 86400000))[0];
    assert.equal((await put(routes.week, { week: last, days: good })).status, 400);
    assert.equal(world.db.docs.size, 0, "a refused body writes nothing");
  });
});

describe("the main campus, kept with the week", () => {
  const USUAL = daysOf(USUAL_RUNS);
  const stored = () => world.db.docs.get("availability/pat");

  test("saved with the usual week, changed by one week's save and by This week is right, and read back", async () => {
    asUser(person("pat", "member"));
    let res = await put(routes.usual, { days: USUAL, campus: "jubilee" });
    assert.equal(res.status, 200);
    assert.equal(res.body.availability.mainCampus, "jubilee");
    assert.equal(stored().mainCampus, "jubilee");
    res = await put(routes.week, { week: NEXT_WEEK, days: daysOf([[2, 0, 4]]), campus: "sutton-bonington" });
    assert.equal(res.status, 200);
    assert.equal(stored().mainCampus, "sutton-bonington");
    assert.ok(stored().weeks[NEXT_WEEK], "the week is saved with it");
    assert.deepEqual(stored().usualWeek.days, USUAL, "and the usual week is as it was");
    res = await routes.right.POST(jsonReq({ week: NEXT_WEEK, days: daysOf([[2, 0, 4]]), usual: USUAL, campus: "university-park" }));
    assert.equal(res.status, 200);
    assert.equal(stored().mainCampus, "university-park");
    const read = await routes.read.GET();
    assert.equal(read.body.availability.mainCampus, "university-park");
  });

  test("no save goes without one, and Online or anything not one of the three is refused; nothing is written", async () => {
    asUser(person("pat", "member"));
    for (const campus of [undefined, null, "", "online", "Online", "Jubilee", "Sutton Bonington", "kings-meadow", 3, ["jubilee"], { campus: "jubilee" }]) {
      const label = JSON.stringify(campus) ?? "missing";
      for (const [name, call] of [
        ["usual", () => put(routes.usual, { days: USUAL, campus })],
        ["week", () => put(routes.week, { week: NEXT_WEEK, days: USUAL, campus })],
        ["right", () => routes.right.POST(jsonReq({ week: NEXT_WEEK, days: USUAL, usual: daysOf([]), campus }))],
      ]) {
        const res = await call();
        assert.equal(res.status, 400, `${name}, ${label}`);
        assert.equal(res.body.error, campusWords.MAIN_CAMPUS_REFUSED, `${name}, ${label}`);
      }
    }
    assert.equal(world.db.docs.size, 0, "a refused save writes nothing");
    // A stored campus is not a pass for a save that carries none.
    world.db.docs.set("availability/pat", { grid: GRID, usualWeek: { ...GRID, days: USUAL }, weeks: {}, mainCampus: "jubilee" });
    const before = JSON.stringify(stored());
    assert.equal((await put(routes.usual, { days: daysOf([[2, 0, 4]]), campus: undefined })).status, 400);
    assert.equal(JSON.stringify(stored()), before);
  });

  test("a record saved before the question reads not said, and keeps its week", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", { grid: GRID, usualWeek: { ...GRID, days: USUAL }, weeks: {}, updatedAt: NOW.toISOString() });
    const read = await routes.read.GET();
    assert.equal(read.body.availability.mainCampus, null);
    assert.deepEqual(read.body.availability.usual, USUAL);
    assert.equal(model.normaliseAvailability({ grid: GRID, usualWeek: { ...GRID, days: USUAL } }).mainCampus, null);
    for (const garbled of ["online", "Online", "Jubilee", "", 3, null, {}]) {
      assert.equal(model.normaliseAvailability({ grid: GRID, usualWeek: { ...GRID, days: USUAL }, mainCampus: garbled }).mainCampus, null, String(garbled));
    }
    // A week that cannot be read never hides a campus that can.
    const unreadable = model.normaliseAvailability({ grid: {}, mainCampus: "sutton-bonington" });
    assert.equal(unreadable.mainCampus, "sutton-bonington");
    assert.deepEqual(unreadable.usualWeek.days, daysOf([]));
  });

  test("changing the usual week another way keeps the campus as it is", async () => {
    const db = makeDb();
    db.docs.set("availability/pat", { grid: GRID, usualWeek: { ...GRID, days: USUAL }, weeks: {}, mainCampus: "sutton-bonington" });
    await store.saveUsualWeek(db, "pat", { days: daysOf([[2, 0, 4]]) }, { now: NOW });
    assert.equal(db.docs.get("availability/pat").mainCampus, "sutton-bonington");
    await store.changeUsualWeek(db, "pat", daysOf([[4, 0, 4]]), storedUsual(db), NOW);
    assert.equal(db.docs.get("availability/pat").mainCampus, "sutton-bonington");
    await store.changeWeek(db, "pat", NEXT_WEEK, daysOf([[1, 0, 4]]), storedUsual(db), NOW);
    assert.equal(db.docs.get("availability/pat").mainCampus, "sutton-bonington");
  });

  test("saveCampuses, for the application's time step: one merge write of the three that leaves the week, and only a real main campus", async () => {
    const db = makeDb();
    const save = (mainCampus, weekdayCampuses = null, weekendCampuses = null) => ({ mainCampus, weekdayCampuses, weekendCampuses });
    await store.saveCampuses(db, "pat", model.emptyRecord(), save("jubilee"), { now: NOW });
    assert.deepEqual(db.docs.get("availability/pat"), { mainCampus: "jubilee", weekdayCampuses: null, weekendCampuses: null, updatedAt: NOW.toISOString() });
    db.docs.set("availability/pat", { grid: GRID, usualWeek: { ...GRID, days: USUAL }, weeks: {}, mainCampus: "jubilee" });
    await db.runTransaction(async (tx) => {
      const current = model.normaliseAvailability((await tx.get(db.collection("availability").doc("pat"))).data());
      await store.saveCampuses(db, "pat", current, save("university-park", ["jubilee"], []), { tx, now: NOW });
    });
    assert.equal(db.docs.get("availability/pat").mainCampus, "university-park");
    assert.deepEqual(db.docs.get("availability/pat").weekdayCampuses, ["jubilee"]);
    assert.deepEqual(db.docs.get("availability/pat").weekendCampuses, []);
    assert.deepEqual(db.docs.get("availability/pat").usualWeek.days, USUAL);
    for (const campus of ["online", "Jubilee", "", null]) {
      await assert.rejects(store.saveCampuses(db, "pat", model.emptyRecord(), save(campus, [], [])), { name: "AvailabilityError", message: campusWords.MAIN_CAMPUS_REFUSED });
    }
    assert.equal(db.docs.get("availability/pat").mainCampus, "university-park");
  });

  test("whoever the caller, only their own record takes it", async () => {
    // A member, a facilitator and a lead are signed-in people like any other; an admin cannot write somebody else's either.
    for (const role of ["pending", "member", "committee", "admin"]) {
      asUser(person("pat", role));
      world.db.docs.set("availability/zed", { grid: GRID, usualWeek: { ...GRID, days: USUAL }, weeks: {}, mainCampus: "jubilee" });
      const zedBefore = JSON.stringify(world.db.docs.get("availability/zed"));
      const sneaky = { uid: "zed", id: "zed", path: "availability/zed", ownerUid: "zed" };
      assert.equal((await put(routes.usual, { ...sneaky, days: USUAL, campus: "sutton-bonington" })).status, 200, role);
      assert.equal((await put(routes.week, { ...sneaky, week: NEXT_WEEK, days: USUAL, campus: "sutton-bonington" })).status, 200, role);
      assert.equal(JSON.stringify(world.db.docs.get("availability/zed")), zedBefore, role);
      assert.equal(stored().mainCampus, "sutton-bonington", role);
    }
    // Signed out, a rejected account and a view-as session are refused first, and nothing is written.
    for (const [user, extra] of [[null, {}], [person("rae", "rejected"), {}], [person("mo", "member"), { viewAs: true }]]) {
      asUser(user, extra);
      const res = await put(routes.usual, { days: USUAL, campus: "jubilee" });
      assert.ok([401, 403].includes(res.status));
      assert.equal(world.db.docs.size, 0);
    }
  });
});

describe("where else they can get to, on weekdays and at weekends", () => {
  const USUAL = daysOf(USUAL_RUNS);
  const stored = () => world.db.docs.get("availability/pat");
  const recordWith = (fields) => ({ grid: GRID, usualWeek: { ...GRID, days: USUAL }, weeks: {}, ...fields });
  const read = (fields) => model.normaliseAvailability(recordWith(fields));

  test("not said and said-nowhere never read as each other: a week saved before the questions reads not said", () => {
    const before = read({ mainCampus: "jubilee" });
    assert.equal(before.weekdayCampuses, null);
    assert.equal(before.weekendCampuses, null);
    const nowhere = read({ mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] });
    assert.deepEqual(nowhere.weekdayCampuses, []);
    assert.deepEqual(nowhere.weekendCampuses, []);
    for (const notAList of [null, undefined, "university-park", 3, {}, { 0: "jubilee" }]) {
      assert.equal(read({ weekdayCampuses: notAList }).weekdayCampuses, null, String(notAList));
      assert.equal(read({ weekendCampuses: notAList }).weekendCampuses, null, String(notAList));
    }
  });

  test("unknown values are dropped on read, each campus once, in the questions' order, and the main campus is never a weekday one", () => {
    const r = read({
      mainCampus: "university-park",
      weekdayCampuses: ["sutton-bonington", "online", "Jubilee", 3, null, "university-park", "jubilee", "jubilee"],
      weekendCampuses: ["sutton-bonington", "online", "university-park", "kings-meadow"],
    });
    assert.deepEqual(r.weekdayCampuses, ["jubilee", "sutton-bonington"]);
    assert.deepEqual(r.weekendCampuses, ["university-park", "sutton-bonington"]);
    assert.deepEqual(read({ weekendCampuses: ["online"] }).weekendCampuses, [], "a said list of nothing it can read is said, and empty");
    // Read apart from the grid, as the main campus is.
    const unreadable = model.normaliseAvailability({ grid: {}, mainCampus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: [] });
    assert.deepEqual(unreadable.weekdayCampuses, ["sutton-bonington"]);
    assert.deepEqual(unreadable.weekendCampuses, []);
  });

  test("saved with the usual week, one week and This week is right, as ticked, and read back by the person", async () => {
    asUser(person("pat", "member"));
    let res = await put(routes.usual, { days: USUAL, campus: "jubilee", weekdayCampuses: ["university-park"], weekendCampuses: ["jubilee"] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.availability.weekdayCampuses, ["university-park"]);
    assert.deepEqual(res.body.availability.weekendCampuses, ["jubilee"]);
    assert.deepEqual(stored().weekdayCampuses, ["university-park"]);
    res = await put(routes.week, { week: NEXT_WEEK, days: daysOf([[2, 0, 4]]), campus: "jubilee", weekdayCampuses: [], weekendCampuses: [] });
    assert.equal(res.status, 200);
    assert.deepEqual(stored().weekdayCampuses, [], "nowhere else, said");
    assert.deepEqual(stored().weekendCampuses, [], "nowhere at weekends, said");
    res = await routes.right.POST(
      jsonReq({ week: NEXT_WEEK, days: daysOf([[2, 0, 4]]), usual: USUAL, campus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: ["sutton-bonington", "jubilee"] }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(stored().weekdayCampuses, ["sutton-bonington"]);
    assert.deepEqual(stored().weekendCampuses, ["jubilee", "sutton-bonington"]);
    const back = await routes.read.GET();
    assert.deepEqual(back.body.availability.weekdayCampuses, ["sutton-bonington"]);
    assert.deepEqual(back.body.availability.weekendCampuses, ["jubilee", "sutton-bonington"]);
  });

  test("a save that carries no lists leaves them as they were, said or not said", async () => {
    asUser(person("pat", "member"));
    // Not said stays not said: a page that does not ask never says "nowhere".
    await put(routes.usual, { days: USUAL, campus: "jubilee" });
    assert.equal(stored().weekdayCampuses, null);
    assert.equal(stored().weekendCampuses, null);
    assert.equal((await routes.read.GET()).body.availability.weekendCampuses, null);
    // Said stays as said, the empty list included.
    await put(routes.usual, { days: USUAL, campus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: [] });
    await put(routes.week, { week: NEXT_WEEK, days: daysOf([[2, 0, 4]]), campus: "jubilee", weekdayCampuses: "not a list" });
    assert.deepEqual(stored().weekdayCampuses, ["sutton-bonington"]);
    assert.deepEqual(stored().weekendCampuses, []);
  });

  test("a new main campus leaves the weekday list; the weekend list stays exactly as said", async () => {
    asUser(person("pat", "member"));
    await put(routes.usual, { days: USUAL, campus: "jubilee", weekdayCampuses: ["university-park", "sutton-bonington"], weekendCampuses: ["sutton-bonington"] });
    // A page that sends only the main campus: the weekday list loses it, the weekend list is untouched.
    await put(routes.usual, { days: USUAL, campus: "university-park" });
    assert.deepEqual(stored().weekdayCampuses, ["sutton-bonington"]);
    assert.deepEqual(stored().weekendCampuses, ["sutton-bonington"], "the weekend list does not take the new main campus");
    // A page that sends a weekday list naming the main campus: it is dropped there too.
    await put(routes.usual, { days: USUAL, campus: "sutton-bonington", weekdayCampuses: ["sutton-bonington", "jubilee"], weekendCampuses: ["sutton-bonington"] });
    assert.deepEqual(stored().weekdayCampuses, ["jubilee"]);
    // And in the model, with no route.
    const r = model.withCampuses(read({ mainCampus: "jubilee", weekdayCampuses: ["university-park"], weekendCampuses: [] }), { mainCampus: "university-park", weekdayCampuses: null, weekendCampuses: null }, NOW);
    assert.deepEqual(r.weekdayCampuses, []);
    assert.deepEqual(r.weekendCampuses, []);
    assert.equal(r.mainCampus, "university-park");
  });

  test("the week's other writers leave both lists as stored, not said included", async () => {
    for (const lists of [{}, { weekdayCampuses: [], weekendCampuses: ["jubilee"] }]) {
      const db = makeDb();
      db.docs.set("availability/pat", recordWith({ mainCampus: "jubilee", ...lists }));
      const expect = model.normaliseAvailability(db.docs.get("availability/pat"));
      await store.saveUsualWeek(db, "pat", { days: daysOf([[2, 0, 4]]) }, { now: NOW });
      await store.changeUsualWeek(db, "pat", daysOf([[4, 0, 4]]), storedUsual(db), NOW);
      await store.changeWeek(db, "pat", NEXT_WEEK, daysOf([[1, 0, 4]]), storedUsual(db), NOW);
      await store.markWeekRight(db, "pat", NEXT_WEEK, daysOf([[1, 0, 4]]), daysOf([[4, 0, 4]]), NOW);
      const after = model.normaliseAvailability(db.docs.get("availability/pat"));
      assert.deepEqual(after.weekdayCampuses, expect.weekdayCampuses, JSON.stringify(lists));
      assert.deepEqual(after.weekendCampuses, expect.weekendCampuses, JSON.stringify(lists));
    }
  });

  test("a full write keeps not said as not said and an empty list as an empty list", () => {
    const notSaid = model.storedForm(read({ mainCampus: "jubilee" }));
    assert.equal(notSaid.weekdayCampuses, null);
    assert.equal(notSaid.weekendCampuses, null);
    const empty = model.storedForm(read({ mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }));
    assert.deepEqual(empty.weekdayCampuses, []);
    assert.deepEqual(empty.weekendCampuses, []);
    assert.deepEqual(model.normaliseAvailability(empty).weekendCampuses, []);
    assert.equal(model.normaliseAvailability(notSaid).weekendCampuses, null);
  });

  test("whoever the caller, only their own record takes the lists", async () => {
    for (const role of ["pending", "member", "committee", "admin"]) {
      asUser(person("pat", role));
      world.db.docs.set("availability/zed", recordWith({ mainCampus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: [] }));
      const zedBefore = JSON.stringify(world.db.docs.get("availability/zed"));
      const sneaky = { uid: "zed", id: "zed", path: "availability/zed", ownerUid: "zed" };
      const lists = { campus: "university-park", weekdayCampuses: ["jubilee"], weekendCampuses: ["jubilee", "university-park"] };
      assert.equal((await put(routes.usual, { ...sneaky, days: USUAL, ...lists })).status, 200, role);
      assert.equal(JSON.stringify(world.db.docs.get("availability/zed")), zedBefore, role);
      assert.deepEqual(stored().weekdayCampuses, ["jubilee"], role);
    }
    // Signed out, a rejected account and a view-as session are refused first, and nothing is written.
    for (const [user, extra] of [[null, {}], [person("rae", "rejected"), {}], [person("mo", "member"), { viewAs: true }]]) {
      asUser(user, extra);
      const res = await put(routes.usual, { days: USUAL, campus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: [] });
      assert.ok([401, 403].includes(res.status));
      assert.equal(world.db.docs.size, 0);
    }
  });
});

describe("what When you're free sends, and a save that never rewrites a week painted elsewhere", () => {
  const U1 = daysOf(USUAL_RUNS);
  const U2 = daysOf([[2, 0, 8]]);
  const stored = () => world.db.docs.get("availability/pat");
  const view = async () => (await routes.read.GET()).body.availability;
  const form = (mainCampus, weekdayCampuses = null, weekendCampuses = null) => campusForm.campusFormOf({ mainCampus, weekdayCampuses, weekendCampuses });
  /** Sends a body the page built, exactly as built: nothing is filled in. */
  const sendAsBuilt = (request) =>
    (request.path === "/api/availability/usual" ? routes.usual : routes.week).PUT(
      new Request("https://example.test/api/availability", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request.body) }),
    );

  test("the bodies: every save carries the usual week it was drawn from and the campuses as ticked; none without a main campus", () => {
    const drawn = { usual: U1 };
    assert.equal(saves.freeSaveOf({ tab: saves.USUAL_TAB, painted: null, view: drawn, campuses: form(null) }), null);
    assert.equal(saves.rightBodyOf({ week: NEXT_WEEK, days: U1, view: drawn, campuses: form(null) }), null);
    const ticked = { campus: "university-park", weekdayCampuses: [], weekendCampuses: ["university-park"] };
    // Only the campuses changed, on the usual week's tab or on a week's: the usual week goes back exactly as drawn.
    for (const tab of [saves.USUAL_TAB, NEXT_WEEK]) {
      const request = saves.freeSaveOf({ tab, painted: null, view: drawn, campuses: form("university-park") });
      assert.equal(request.path, "/api/availability/usual", tab);
      assert.equal(request.key, saves.USUAL_TAB);
      assert.deepEqual(request.body, { days: U1, usual: U1, ...ticked }, tab);
    }
    // Painting on the usual week's tab, and on a week's.
    const painted = daysOf([[3, 0, 8]]);
    assert.deepEqual(saves.freeSaveOf({ tab: saves.USUAL_TAB, painted, view: drawn, campuses: form("university-park") }).body, { days: painted, usual: U1, ...ticked });
    const week = saves.freeSaveOf({ tab: NEXT_WEEK, painted, view: drawn, campuses: form("university-park", ["jubilee"], []) });
    assert.equal(week.path, "/api/availability/week");
    assert.deepEqual(week.body, { week: NEXT_WEEK, days: painted, usual: U1, campus: "university-park", weekdayCampuses: ["jubilee"], weekendCampuses: [] });
    assert.deepEqual(saves.rightBodyOf({ week: NEXT_WEEK, days: painted, view: drawn, campuses: form("jubilee") }), {
      week: NEXT_WEEK,
      days: painted,
      usual: U1,
      campus: "jubilee",
      weekdayCampuses: [],
      weekendCampuses: ["jubilee"],
    });
  });

  test("a change of campus alone, from a page drawn before the usual week was painted elsewhere, is refused with the fresh week and writes nothing", async () => {
    asUser(person("pat", "member"));
    await put(routes.usual, { days: U1 });
    const drawn = await view();
    // Another tab, another device or an application's time step paints the usual week since.
    await store.saveUsualWeek(world.db, "pat", { days: U2 }, { now: NOW });
    const before = JSON.stringify(stored());
    for (const tab of [saves.USUAL_TAB, NEXT_WEEK]) {
      const res = await sendAsBuilt(saves.freeSaveOf({ tab, painted: null, view: drawn, campuses: form("sutton-bonington") }));
      assert.equal(res.status, 409, tab);
      assert.equal(res.body.error, store.USUAL_MOVED, "the page's own words for this");
      assert.deepEqual(res.body.availability.usual, U2, "the fresh week comes back");
      assert.equal(JSON.stringify(stored()), before, "the week painted elsewhere is as it was, and nothing else moved");
    }
    // A painted week drawn from the old usual week is refused the same way.
    const res = await sendAsBuilt(saves.freeSaveOf({ tab: NEXT_WEEK, painted: daysOf([[5, 0, 4]]), view: drawn, campuses: form("jubilee") }));
    assert.equal(res.status, 409);
    assert.equal(JSON.stringify(stored()), before);
  });

  test("a change of campus alone leaves a week painted elsewhere untouched, and keeps a week's mark", async () => {
    asUser(person("pat", "member"));
    await put(routes.usual, { days: U1 });
    await routes.right.POST(jsonReq({ week: THIS_WEEK, days: U1, usual: U1 }));
    const drawn = await view();
    // Since the page was drawn, one week was painted on another device.
    const elsewhere = daysOf([[4, 0, 12]]);
    await store.changeWeek(world.db, "pat", NEXT_WEEK, elsewhere, U1, NOW);
    const weeksBefore = JSON.stringify(stored().weeks);
    const res = await sendAsBuilt(saves.freeSaveOf({ tab: NEXT_WEEK, painted: null, view: drawn, campuses: form("university-park", ["jubilee"], []) }));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(JSON.stringify(stored().weeks), weeksBefore, "every week, the one painted elsewhere included, is as it was");
    assert.deepEqual(stored().usualWeek.days, U1);
    assert.equal(stored().mainCampus, "university-park");
    assert.deepEqual(stored().weekdayCampuses, ["jubilee"]);
    assert.deepEqual(stored().weekendCampuses, []);
    assert.ok(res.body.availability.weeks.find((w) => w.week === THIS_WEEK).confirmedAt, "the mark stands");
    assert.deepEqual(res.body.availability.weeks.find((w) => w.week === NEXT_WEEK).days, elsewhere);
  });

  test("what the page says after a change of campus alone is about the week as it is: nothing says the week or the painting changed", () => {
    const { weekLineOf, leaveBodyOf, FREE_WORDS } = freeWords;
    const marked = { confirmedAt: NOW.toISOString(), changed: false };
    // A change of campus is no painting: a week marked right still reads as marked, an untouched week as the usual week.
    assert.equal(weekLineOf(marked, false), "marked");
    assert.equal(weekLineOf({ confirmedAt: null, changed: false }, false), "usual");
    assert.equal(weekLineOf({ confirmedAt: null, changed: true }, false), "changed", "stored differences are a change");
    // Painting on the tab is.
    assert.equal(weekLineOf(marked, true), "changed");
    assert.equal(weekLineOf(null, true), "changed");
    // Leaving with only a campus ticked: a change not saved, never "painting".
    assert.equal(leaveBodyOf(false), FREE_WORDS.unsaved);
    assert.equal(leaveBodyOf(true), FREE_WORDS.leaveBody);
    assert.doesNotMatch(FREE_WORDS.unsaved, /paint|week/i);
  });

  test("a save from a page that is up to date still works: painting and campuses together", async () => {
    asUser(person("pat", "member"));
    await put(routes.usual, { days: U1 });
    let drawn = await view();
    const painted = daysOf([[3, 0, 8]]);
    let res = await sendAsBuilt(saves.freeSaveOf({ tab: saves.USUAL_TAB, painted, view: drawn, campuses: form("jubilee") }));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(stored().usualWeek.days, painted);
    drawn = res.body.availability;
    res = await sendAsBuilt(saves.freeSaveOf({ tab: NEXT_WEEK, painted: daysOf([[1, 0, 4]]), view: drawn, campuses: form("jubilee") }));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(stored().weeks[NEXT_WEEK]);
    // A body with no usual week at all is refused, and writes nothing.
    const before = JSON.stringify(stored());
    assert.equal((await put(routes.usual, { days: painted, usual: undefined })).status, 400);
    assert.equal((await put(routes.week, { week: NEXT_WEEK, days: painted, usual: "nope" })).status, 400);
    assert.equal(JSON.stringify(stored()), before);
  });
});

describe("limits and fail-closed reading", () => {
  test("a write prunes weeks that ended more than four weeks ago and keeps at most 26", () => {
    const now = new Date("2027-03-01T12:00:00Z");
    const monday = (offset) => {
      const d = new Date("2027-03-01T12:00:00Z");
      d.setUTCDate(d.getUTCDate() + offset * 7);
      return d.toISOString().slice(0, 10);
    };
    const entry = { added: daysOf([]), removed: daysOf([]), confirmedAt: "2027-01-01T00:00:00.000Z" };
    let record = model.emptyRecord();
    record = {
      ...record,
      weeks: {
        [monday(-3)]: entry, // ended 2 weeks ago: kept
        [monday(-5)]: entry, // ended exactly 28 days ago: kept (only MORE than 28 days goes)
        [monday(-6)]: entry, // ended 35 days ago: dropped
        [monday(-9)]: entry, // long gone: dropped
      },
    };
    record = model.withWeekRight(record, monday(1), now);
    assert.deepEqual(Object.keys(record.weeks).sort(), [monday(-5), monday(-3), monday(1)]);

    const many = {};
    for (let i = 0; i < 40; i += 1) many[monday(i)] = entry;
    const capped = model.prune({ ...model.emptyRecord(), weeks: many }, now);
    assert.equal(Object.keys(capped.weeks).length, model.MAX_WEEK_ENTRIES);
    assert.ok(capped.weeks[monday(39)], "the oldest are the ones dropped");
    assert.equal(capped.weeks[monday(0)], undefined);
  });

  test("a stored value that cannot be read is an empty week, never a full one", () => {
    const week = (record, key) => model.readWeek(record, key).mask.days;
    const empty = daysOf([]);
    for (const raw of [null, undefined, "x", 7, [], { grid: { version: 9 } }, { grid: GRID, usualWeek: "x", weeks: 5 }]) {
      const record = model.normaliseAvailability(raw);
      assert.deepEqual(record.usualWeek.days, empty);
      assert.deepEqual(week(record, THIS_WEEK), empty);
    }
    // A usual week of garbage columns.
    const garbage = model.normaliseAvailability({ grid: GRID, usualWeek: { ...GRID, days: ["zz", 1, null, {}, "g", "", "!"] } });
    assert.deepEqual(garbage.usualWeek.days, empty);
    // A week entry that cannot be read is an empty week even when the usual week is full.
    const full = daysOf([0, 1, 2, 3, 4, 5, 6].map((d) => [d, 0, 48]));
    const bad = model.normaliseAvailability({
      grid: GRID,
      usualWeek: { ...GRID, days: full },
      weeks: { [NEXT_WEEK]: { added: "nope", removed: 3 }, [THIS_WEEK]: "x", "not-a-monday": { added: full, removed: full } },
    });
    assert.deepEqual(week(bad, NEXT_WEEK), empty);
    assert.deepEqual(week(bad, THIS_WEEK), empty);
    assert.equal(bad.weeks["not-a-monday"], undefined);
    assert.deepEqual(week(bad, WEEKS[2]), full, "a week with no entry shows the usual week");
  });

  test("a stored document that cannot be read gives an empty week on the read route", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", { grid: "x", usualWeek: 3, weeks: [] });
    const res = await routes.read.GET();
    assert.deepEqual(res.body.availability.usual, daysOf([]));
    assert.ok(res.body.availability.weeks.every((w) => w.days.every((d) => /^0*$/.test(d))));
  });
});

describe("saveUsualWeek, for the package that applies to an intake", () => {
  test("writes the usual week, creates the record, and joins a transaction it is handed", async () => {
    const db = makeDb();
    await store.saveUsualWeek(db, "pat", { ...GRID, days: daysOf(USUAL_RUNS) }, { now: NOW });
    assert.deepEqual(db.docs.get("availability/pat").usualWeek.days, daysOf(USUAL_RUNS));
    await db.runTransaction(async (tx) => {
      await store.saveUsualWeek(db, "pat", { days: daysOf([[2, 0, 4]]) }, { tx });
    });
    assert.deepEqual(db.docs.get("availability/pat").usualWeek.days, daysOf([[2, 0, 4]]));
  });

  test("keeps the weeks it finds, and refuses a mask that does not fit, writing nothing", async () => {
    const db = makeDb();
    await store.saveUsualWeek(db, "pat", { days: daysOf(USUAL_RUNS) });
    await store.changeWeek(db, "pat", NEXT_WEEK, daysOf([[2, 0, 4]]), storedUsual(db), NOW);
    const weeks = JSON.stringify(db.docs.get("availability/pat").weeks);
    await store.saveUsualWeek(db, "pat", { days: daysOf([[4, 0, 4]]) });
    assert.equal(JSON.stringify(db.docs.get("availability/pat").weeks), weeks);
    const before = JSON.stringify([...db.docs]);
    await assert.rejects(store.saveUsualWeek(db, "pat", { days: ["00"] }), { name: "AvailabilityError" });
    await assert.rejects(
      store.saveUsualWeek(db, "pat", { startMinute: 480, days: daysOf(USUAL_RUNS) }),
      { name: "AvailabilityError" },
    );
    assert.equal(JSON.stringify([...db.docs]), before);
  });
});

describe("the staff reader beside paintedWeekOf", () => {
  const record = (usual, weeks = {}) => model.normaliseAvailability({ grid: GRID, usualWeek: { ...GRID, days: daysOf(usual) }, weeks });
  const session = (weekday, start, minutes = 60) => ({ weekday, startTimeLocal: start, durationMinutes: minutes });

  test("no record is not-on-file; an empty week is none-given", () => {
    assert.deepEqual(painted.paintedWeekOfAvailability(null, THIS_WEEK), { kind: "not-on-file" });
    assert.deepEqual(painted.paintedWeekOfAvailability(record([]), THIS_WEEK), { kind: "none-given" });
    assert.deepEqual(painted.paintedWeekOfAvailability(model.normaliseAvailability("junk"), THIS_WEEK), { kind: "none-given" });
  });

  test("a week with differences is read with them; a week without falls back to the usual week", () => {
    // Usual: Monday 09:00 to 15:00 (slots 0 to 24). This week loses Monday morning's first hour.
    const usual = [[1, 0, 24], [3, 0, 24]];
    const stored = {
      [NEXT_WEEK]: { added: daysOf([]), removed: daysOf([[1, 0, 4]]), confirmedAt: null },
    };
    const r = record(usual, stored);
    const usualWeek = painted.paintedWeekOfAvailability(r, THIS_WEEK);
    const changedWeek = painted.paintedWeekOfAvailability(r, NEXT_WEEK);
    assert.equal(usualWeek.kind, "given");
    assert.equal(changedWeek.kind, "given");
    assert.equal(usualWeek.covers(session(1, "09:00")), true);
    assert.equal(changedWeek.covers(session(1, "09:00")), false);
    assert.equal(changedWeek.covers(session(1, "10:00")), true);
    assert.equal(changedWeek.covers(session(3, "09:00")), true);
  });

  test("a combined form's reader answers exactly as it did", () => {
    const sent = { availability: { ...GRID, days: daysOf([[1, 0, 24]]) } };
    assert.deepEqual(painted.paintedWeekOf(GRID, null), { kind: "not-on-file" });
    assert.deepEqual(painted.paintedWeekOf(GRID, { sent: null }), { kind: "not-on-file" });
    assert.deepEqual(painted.paintedWeekOf(GRID, { sent: { availability: availability.emptyMask(GRID) } }), { kind: "none-given" });
    const given = painted.paintedWeekOf(GRID, { sent });
    assert.equal(given.kind, "given");
    assert.equal(given.minimal, false);
    assert.equal(given.covers(session(1, "09:00")), true);
    assert.equal(given.covers(session(2, "09:00")), false);
  });

  test("no loader reads the new source yet: each still reads the application alone", () => {
    const loaders = [
      "src/lib/applications/arrange/load.ts",
      "src/lib/applications/handover/board.ts",
      "src/lib/applications/handover/timesLoad.ts",
      "src/lib/applications/handover/whyOffered.ts",
      "src/lib/applications/freedPlaces/load.ts",
      "src/lib/applications/people/model.ts",
      "src/lib/courses/facilitatorAsks/people.ts",
      "src/lib/courses/placementNotes/section.ts",
    ];
    for (const file of loaders) {
      const source = readFileSync(join(REPO_ROOT, file), "utf8");
      assert.ok(source.includes("paintedWeekOf("), `${file} reads the application's week`);
      assert.ok(!source.includes("paintedWeekOfAvailability"), `${file} serves a combined form alone`);
    }
  });
});

describe("the page and the routes are closed the way the brief says", () => {
  test("the rules deny every client read and write of availability", () => {
    const rules = readFileSync(join(REPO_ROOT, "firestore.rules"), "utf8");
    assert.match(rules, /match \/availability\/\{uid\} \{\s*allow read, write: if false;\s*\}/);
  });

  test("every route calls the intake applicant's gate first and takes no id from the request", () => {
    for (const file of ["", "usual/", "week/", "week/right/"]) {
      const source = readFileSync(join(REPO_ROOT, `src/app/api/availability/${file}route.ts`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      assert.match(source, /await requireIntakeApplicant\(\)/);
      assert.ok(source.indexOf("requireIntakeApplicant()") < source.indexOf("readJsonBody(req)") || !source.includes("readJsonBody(req)"));
      assert.ok(!/body\??\.(uid|id)\b/.test(source), "no id comes from the body");
      assert.ok(!/params/.test(source), "no id comes from the address");
    }
  });
});

// ---------------------------------------------------------------------------
// Marks, overlaps, the clock and two saves at once
// ---------------------------------------------------------------------------

describe("a mark that is no longer true does not count, whichever way the usual week was written", () => {
  const writers = {
    saveUsualWeek: (db, days) => store.saveUsualWeek(db, "pat", { days }, { now: NOW }),
    changeUsualWeek: (db, days) => store.changeUsualWeek(db, "pat", days, storedUsual(db), NOW),
  };
  for (const [name, write] of Object.entries(writers)) {
    test(`${name}: weeks whose reading changed lose the mark; a week that reads the same keeps it`, async () => {
      const db = makeDb();
      const U1 = daysOf([[1, 0, 8]]);
      await store.changeUsualWeek(db, "pat", U1, storedUsual(db), NOW);
      // A week emptied for a holiday, and marked right.
      await store.markWeekRight(db, "pat", WEEKS[1], daysOf([]), U1, NOW);
      // A week that adds Friday evening, marked right.
      const withFriday = daysOf([[1, 0, 8], [5, 40, 48]]);
      await store.markWeekRight(db, "pat", WEEKS[2], withFriday, U1, NOW);
      let view = model.viewOf(await store.readOwnAvailability(db, "pat"), NOW);
      assert.equal(view.lostMarks, 0);
      assert.ok(view.weeks[1].confirmedAt && view.weeks[2].confirmedAt);

      // The usual week now has Friday evening too.
      await write(db, daysOf([[1, 0, 8], [5, 40, 48]]));
      view = model.viewOf(await store.readOwnAvailability(db, "pat"), NOW);
      assert.equal(view.weeks[1].confirmedAt, null, "the emptied week gained the new slots: no longer marked");
      assert.equal(view.weeks[1].changed, true);
      assert.ok(view.weeks[2].confirmedAt, "a week that reads exactly the same keeps its mark");
      assert.equal(view.lostMarks, 1);
      // A save of an identical usual week moves nothing.
      await write(db, daysOf([[1, 0, 8], [5, 40, 48]]));
      assert.equal(model.viewOf(await store.readOwnAvailability(db, "pat"), NOW).lostMarks, 1);
      // Marking it again stands, and the count goes.
      await store.markWeekRight(db, "pat", WEEKS[1], daysOf([[1, 0, 8], [5, 40, 48]]), daysOf([[1, 0, 8], [5, 40, 48]]), NOW);
      assert.equal(model.viewOf(await store.readOwnAvailability(db, "pat"), NOW).lostMarks, 0);
    });
  }
});

describe("This week is right marks what the person is looking at", () => {
  test("unsaved painting is saved and stamped together, and a moved usual week is refused with the fresh week", async () => {
    asUser(person("pat", "member"));
    const U = daysOf(USUAL_RUNS);
    await put(routes.usual, { days: U });
    const painted = daysOf([[2, 0, 4]]);
    let res = await routes.right.POST(jsonReq({ week: NEXT_WEEK, days: painted, usual: U }));
    assert.equal(res.status, 200);
    const week = res.body.availability.weeks.find((w) => w.week === NEXT_WEEK);
    assert.deepEqual(week.days, painted, "what was painted is what is stored");
    assert.ok(week.confirmedAt);

    // Another tab changed the usual week since this page was drawn.
    await put(routes.usual, { days: daysOf([[4, 0, 8]]) });
    const before = JSON.stringify(world.db.docs.get("availability/pat"));
    res = await routes.right.POST(jsonReq({ week: THIS_WEEK, days: painted, usual: U }));
    assert.equal(res.status, 409);
    assert.match(res.body.error, /usual week changed/);
    assert.deepEqual(res.body.availability.usual, daysOf([[4, 0, 8]]), "the fresh week comes back");
    assert.equal(JSON.stringify(world.db.docs.get("availability/pat")), before, "nothing was written");
  });
});

describe("an entry whose added and removed overlap is unreadable", () => {
  test("it reads as an empty week, not a free one", () => {
    const U = daysOf([[1, 0, 8]]);
    const record = model.normaliseAvailability({
      grid: GRID,
      usualWeek: { ...GRID, days: U },
      weeks: { [NEXT_WEEK]: { added: daysOf([[1, 0, 4]]), removed: daysOf([[1, 0, 2]]), confirmedAt: null } },
    });
    assert.deepEqual(model.readWeek(record, NEXT_WEEK).mask.days, daysOf([]));
  });
});

describe("the clock, in London, whatever zone the server is in", () => {
  const zones = ["UTC", "Pacific/Auckland", "America/Los_Angeles"];
  const withZone = (zone, fn) => {
    const old = process.env.TZ;
    process.env.TZ = zone;
    try {
      fn();
    } finally {
      if (old === undefined) delete process.env.TZ;
      else process.env.TZ = old;
    }
  };

  test("a week containing the last Sunday of March or October is seven days, from a Monday, thirteen weeks on", () => {
    for (const zone of zones) {
      withZone(zone, () => {
        for (const now of [new Date("2027-03-24T12:00:00Z"), new Date("2027-10-27T12:00:00Z")]) {
          const weeks = model.changeableWeeks(now);
          assert.equal(weeks.length, 13);
          assert.ok(weeks.every(model.isMonday), zone);
          assert.ok(weeks.every((w, i) => i === 0 || (Date.parse(w) - Date.parse(weeks[i - 1])) / 864e5 === 7), zone);
          assert.ok(weeks.every((w) => model.isChangeableWeek(w, now)));
        }
        assert.equal(model.changeableWeeks(new Date("2027-03-24T12:00:00Z"))[0], "2027-03-22");
        assert.equal(model.changeableWeeks(new Date("2027-10-27T12:00:00Z"))[0], "2027-10-25");
      });
    }
  });

  test("a week turns over at midnight in London, not in the server's zone", () => {
    for (const zone of zones) {
      withZone(zone, () => {
        const monday = (iso) => model.mondayOfInstant(new Date(iso));
        // The clocks went forward at 01:00 UTC on 28 March: Monday begins at 23:00 UTC on Sunday.
        assert.equal(monday("2027-03-28T22:59:59Z"), "2027-03-22");
        assert.equal(monday("2027-03-28T23:00:00Z"), "2027-03-29");
        // They went back at 01:00 UTC on 31 October: Monday begins at 00:00 UTC on 1 November.
        assert.equal(monday("2027-10-31T23:59:59Z"), "2027-10-25");
        assert.equal(monday("2027-11-01T00:00:00Z"), "2027-11-01");
        assert.equal(model.isChangeableWeek("2027-03-22", new Date("2027-03-28T22:59:59Z")), true);
        assert.equal(model.isChangeableWeek("2027-03-22", new Date("2027-03-28T23:00:00Z")), false, "that week has ended");
      });
    }
  });
});

describe("two saves at once", () => {
  test("the usual week and one week saved together, both drawn from the same page: the week goes first or is refused, never torn", async () => {
    const outcomes = new Set();
    for (let round = 0; round < 5; round += 1) {
      const db = makeDb();
      const U1 = daysOf([[1, 0, 8]]);
      const U2 = daysOf([[2, 0, 8]]);
      const painted = daysOf([[1, 0, 4], [3, 0, 4]]);
      await store.changeUsualWeek(db, "pat", U1, storedUsual(db), NOW);
      const [usual, week] = await Promise.allSettled([
        store.changeUsualWeek(db, "pat", U2, U1, NOW),
        store.changeWeek(db, "pat", NEXT_WEEK, painted, U1, NOW),
      ]);
      assert.equal(usual.status, "fulfilled");
      const doc = db.docs.get("availability/pat");
      assert.deepEqual(doc.usualWeek.days, U2);
      if (week.status === "rejected") {
        // The usual week moved under the week's save: refused with the fresh view, and nothing of it written.
        assert.equal(week.reason.status, 409);
        assert.equal(week.reason.message, store.USUAL_MOVED);
        assert.deepEqual(week.reason.extra.availability.usual, U2);
        assert.equal(doc.weeks[NEXT_WEEK], undefined);
        outcomes.add("week refused");
        continue;
      }
      const d = model.differencesOf(availability.decodeMask(U1, GRID), availability.decodeMask(painted, GRID));
      const entry = { added: doc.weeks[NEXT_WEEK].added, removed: doc.weeks[NEXT_WEEK].removed };
      assert.deepEqual(entry, { added: availability.encodeMask(d.added, GRID), removed: availability.encodeMask(d.removed, GRID) }, "computed against the usual week it was drawn from");
      outcomes.add("week first");
    }
    assert.ok(outcomes.size >= 1);
  });
});

describe("the 27th week entry", () => {
  test("a save is never refused for want of room: the oldest other entry goes and the week written stays", async () => {
    const db = makeDb();
    const far = Array.from({ length: 26 }, (_, i) =>
      new Date(Date.parse(`${THIS_WEEK}T12:00:00Z`) + (20 + i) * 7 * 864e5).toISOString().slice(0, 10),
    );
    const entry = { added: daysOf([]), removed: daysOf([]), confirmedAt: null, confirmedReading: null };
    db.docs.set("availability/pat", {
      grid: GRID,
      usualWeek: { ...GRID, days: daysOf(USUAL_RUNS) },
      weeks: Object.fromEntries(far.map((w) => [w, entry])),
    });
    assert.equal(model.normaliseAvailability(db.docs.get("availability/pat")).weeks[far[0]] !== undefined, true);
    const record = await store.changeWeek(db, "pat", NEXT_WEEK, daysOf([[2, 0, 4]]), storedUsual(db), NOW);
    const keys = Object.keys(record.weeks);
    assert.equal(keys.length, model.MAX_WEEK_ENTRIES);
    assert.ok(keys.includes(NEXT_WEEK), "the week just written is kept");
    assert.ok(!keys.includes(far[0]), "the oldest other entry went");
    // Marking right is no different.
    const marked = await store.markWeekRight(db, "pat", THIS_WEEK, daysOf(USUAL_RUNS), daysOf(USUAL_RUNS), NOW);
    assert.ok(Object.keys(marked.weeks).includes(THIS_WEEK));
    assert.ok(Object.keys(marked.weeks).length <= model.MAX_WEEK_ENTRIES);
  });
});

describe("the page's look", () => {
  const css = (path) => readFileSync(join(REPO_ROOT, path), "utf8");

  test("changed time differs from usual time by more than colour, in the grid and in the legend", () => {
    const grid = css("src/features/applications/apply/availability.module.css");
    const page = css("src/features/applications/availability/availability.module.css");
    assert.match(grid, /\.block\[data-changed="true"\]\s*\{[^}]*repeating-linear-gradient/);
    assert.match(page, /\.swatch\[data-kind="changed"\]\s*\{[^}]*repeating-linear-gradient/);
    const text = readFileSync(join(REPO_ROOT, "src/features/applications/apply/AvailabilityStep.tsx"), "utf8");
    assert.match(text, /FREE_STATE_WORDS\.changed/, "the typed list says which is which in words");
  });

  test("only tokens that exist are used, and dates are in the meta face", () => {
    const page = css("src/features/applications/availability/availability.module.css");
    const tokens = css("src/theme/tokens.css") + css("src/theme/typography.css");
    for (const [, name] of page.matchAll(/var\((--[a-z0-9-]+)/g)) {
      assert.ok(tokens.includes(`${name}:`), `${name} is not a token`);
    }
    assert.ok(!page.includes("--font-mono"));
  });
});
