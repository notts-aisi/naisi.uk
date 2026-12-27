/**
 * "YES, THIS IS RIGHT" FOR A PERSON'S USUAL WEEK (`availability/{uid}`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The mark is two fields on the person's own record: when they said it
 * (`usualConfirmedAt`) and the usual week as it read then
 * (`usualConfirmedReading`). The model, the one function that writes it
 * (`confirmUsualWeek`) and its route (`POST /api/availability/usual/right`)
 * run for real against an in-memory stand-in for the Admin SDK. Held here:
 *
 *  - the mark present, absent, and lapsed by a later change to the usual week
 *    through any writer, with no write to the mark; a week saved before the
 *    mark existed reads as not confirmed, and is stored exactly as before;
 *  - the route as the person (a pending account and a member), as another
 *    person (only the session's own record is touched), signed out, a
 *    rejected account and a view-as session (refused, nothing written);
 *  - a week moved since the page was drawn: 409 with the fresh view, nothing
 *    written;
 *  - a changed week and the campus ticks saved with the mark in ONE write;
 *  - whether a mark counts for a place: it holds, it was made after the place
 *    was given (any mark, for a place no send is on record for), and both
 *    lists are said.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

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
  return {
    docs,
    versions,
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
}

const world = { db: makeDb(), user: null, viewAs: false };
globalThis.__usualRightWorld = world;
globalThis.__usualRightNR = class NextResponse {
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
    ["next/server", "export const NextResponse = globalThis.__usualRightNR;"],
    ["@/lib/firebase/admin", "export function getAdminDb() { return globalThis.__usualRightWorld.db; }"],
    ["@/lib/firebase/session", "export async function getCurrentUser() { return globalThis.__usualRightWorld.user; }"],
    [
      "@/lib/firebase/impersonation",
      "export async function assertNotImpersonating() {\n" +
        "  return globalThis.__usualRightWorld.viewAs ? globalThis.__usualRightNR.json({ error: 'view-as' }, { status: 403 }) : null;\n" +
        "}",
    ],
  ]),
});

const model = await loader.loadTs("lib/applications/availability/model.ts");
const store = await loader.loadTs("lib/applications/availability/store.ts");
const availability = await loader.loadTs("lib/admissions/availability.ts");
const campusWords = await loader.loadTs("lib/courses/campusWords.ts");
const routes = {
  right: await loader.loadTs("app/api/availability/usual/right/route.ts"),
  usual: await loader.loadTs("app/api/availability/usual/route.ts"),
  week: await loader.loadTs("app/api/availability/week/route.ts"),
  weekRight: await loader.loadTs("app/api/availability/week/right/route.ts"),
};

const GRID = availability.DEFAULT_AVAILABILITY_GRID;
const NOW = new Date();
const NEXT_WEEK = model.changeableWeeks(NOW)[1];

const person = (uid, role) => ({ uid, role, email: `${uid}@example.com`, displayName: uid });
const asUser = (user, extra = {}) => {
  world.db = makeDb();
  world.user = user;
  world.viewAs = false;
  Object.assign(world, extra);
};

/** A week painted as `[day, from, to]` runs of quarter-hour slots (day 0 is Sunday, `to` exclusive). */
function daysOf(runs) {
  const count = availability.slotCountFor(GRID);
  const columns = Array.from({ length: 7 }, () => new Array(count).fill(false));
  for (const [day, from, to] of runs) for (let s = from; s < to; s += 1) columns[day][s] = true;
  return availability.encodeMask(columns, GRID);
}

/** The suite's own weeks and ticks: Monday afternoon and Friday morning, changed to a Tuesday evening; Sutton Bonington, with Jubilee on weekdays. */
const USUAL = daysOf([
  [1, 20, 32],
  [5, 0, 8],
]);
const CHANGED = daysOf([[2, 28, 40]]);
const TICKS = { campus: "sutton-bonington", weekdayCampuses: ["jubilee"], weekendCampuses: ["sutton-bonington"] };

/** A record saved before the mark existed: a usual week, a main campus and both lists, and no mark. */
const OLD_RECORD = (days = USUAL) => ({
  grid: { ...GRID },
  usualWeek: { ...GRID, days },
  weeks: {},
  mainCampus: "sutton-bonington",
  weekdayCampuses: [],
  weekendCampuses: ["sutton-bonington"],
  updatedAt: "2026-12-01T10:00:00.000Z",
});

const press = (body) =>
  routes.right.POST(
    new Request("https://example.test/api/availability/usual/right", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
const putUsual = (body) =>
  routes.usual.PUT(
    new Request("https://example.test/api/availability/usual", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
const stored = (uid = "pat") => world.db.docs.get(`availability/${uid}`);
const recordOf = (uid = "pat") => model.normaliseAvailability(stored(uid) ?? null);

describe("the mark, as the model reads it", () => {
  test("a week saved before the mark existed reads as not confirmed, and is written back exactly as it was", () => {
    const record = model.normaliseAvailability(OLD_RECORD());
    assert.deepEqual([record.usualConfirmedAt, record.usualConfirmedReading], [null, null]);
    assert.deepEqual(model.usualMarkOf(record), { confirmedAt: null, lost: false });
    assert.equal(model.usualConfirmedSince(record, null), null);
    const written = model.storedForm(record);
    assert.equal(Object.hasOwn(written, "usualConfirmedAt"), false, "no mark, no field");
    assert.equal(Object.hasOwn(written, "usualConfirmedReading"), false);
    assert.deepEqual(model.emptyRecord().usualConfirmedAt, null);
  });

  test("present: stamped from the usual week as it stands, and read back through the one reader", () => {
    const at = new Date("2027-01-20T09:30:00Z");
    const record = model.withUsualRight(model.normaliseAvailability(OLD_RECORD()), at);
    assert.equal(record.usualConfirmedAt, at.toISOString());
    assert.equal(record.usualConfirmedReading, USUAL.join(""));
    const again = model.normaliseAvailability(model.storedForm(record));
    assert.deepEqual(model.usualMarkOf(again), { confirmedAt: at.toISOString(), lost: false });
  });

  test("lapsed by a changed usual week, with no write to the mark; a week painted back exactly as it read holds it again", () => {
    const at = new Date("2027-01-20T09:30:00Z");
    const marked = model.withUsualRight(model.normaliseAvailability(OLD_RECORD()), at);
    const moved = model.withUsualWeek(marked, CHANGED, new Date("2027-01-21T09:30:00Z"));
    assert.equal(moved.usualConfirmedAt, at.toISOString(), "the stored mark is untouched");
    assert.deepEqual(model.usualMarkOf(moved), { confirmedAt: null, lost: true });
    assert.equal(model.usualConfirmedSince(moved, null), null);
    const back = model.withUsualWeek(moved, USUAL, new Date("2027-01-22T09:30:00Z"));
    assert.deepEqual(model.usualMarkOf(back), { confirmedAt: at.toISOString(), lost: false });
  });

  test("a stored mark that cannot be read is no mark: a reading of the wrong shape, a time that is not one, or a grid nobody here wrote", () => {
    const at = "2027-01-20T09:30:00.000Z";
    for (const over of [
      { usualConfirmedAt: at, usualConfirmedReading: "nope" },
      { usualConfirmedAt: at, usualConfirmedReading: USUAL.join("").slice(1) },
      { usualConfirmedAt: "not a time", usualConfirmedReading: USUAL.join("") },
      { usualConfirmedAt: at },
      { usualConfirmedReading: USUAL.join("") },
      { usualConfirmedAt: at, usualConfirmedReading: USUAL.join(""), grid: { ...GRID, slotMinutes: 30 } },
    ]) {
      const record = model.normaliseAvailability({ ...OLD_RECORD(), ...over });
      assert.deepEqual(model.usualMarkOf(record), { confirmedAt: null, lost: false }, JSON.stringify(over));
    }
  });

  test("whether a mark counts for a place: made after the place was given, both lists said; any mark for a place with no send on record", () => {
    const at = new Date("2027-01-20T09:30:00Z");
    const record = model.withUsualRight(model.normaliseAvailability(OLD_RECORD()), at);
    const before = new Date("2027-01-19T09:00:00Z");
    const after = new Date("2027-01-21T09:00:00Z");
    assert.equal(model.usualConfirmedSince(record, before), at.toISOString(), "made after the place was given");
    assert.equal(model.usualConfirmedSince(record, before.toISOString()), at.toISOString(), "the send as text reads the same");
    assert.equal(model.usualConfirmedSince(record, after), null, "a mark from before the place never counts for it");
    assert.equal(model.usualConfirmedSince(record, at), null, "made at the same instant is not after");
    assert.equal(model.usualConfirmedSince(record, null), at.toISOString(), "no send on record: any mark that holds");
    assert.equal(model.usualConfirmedSince(record, "not a time"), null, "a send that cannot be read counts nothing");
    assert.equal(model.usualConfirmedSince({ ...record, weekdayCampuses: null }, null), null, "the weekday list not said");
    assert.equal(model.usualConfirmedSince({ ...record, weekendCampuses: null }, null), null, "the weekend list not said");
    assert.equal(model.usualConfirmedSince({ ...record, weekdayCampuses: [], weekendCampuses: [] }, null), at.toISOString(), "said nowhere is said");
  });

  test("a mark on a week with no time marked holds as a mark, and is never a confirmation, decided in the model", () => {
    const at = new Date("2027-01-20T09:30:00Z");
    // Stamped on an empty week, as code before the refusal could write it: the mark reads, the confirmation does not.
    const record = model.withUsualRight(model.normaliseAvailability(OLD_RECORD(model.emptyRecord().usualWeek.days)), at);
    assert.deepEqual(model.usualMarkOf(record), { confirmedAt: at.toISOString(), lost: false });
    assert.equal(model.weekHasTime(record.usualWeek.days), false);
    assert.equal(model.usualConfirmedSince(record, null), null, "no send on record");
    assert.equal(model.usualConfirmedSince(record, new Date("2027-01-19T09:00:00Z")), null, "after the place was given");
    assert.equal(model.weekHasTime(USUAL), true);
  });
});

describe("the route, as every kind of caller", () => {
  const body = () => ({ usual: USUAL, ...TICKS });

  test("signed out, a rejected account and a view-as session are refused, and nothing is written", async () => {
    asUser(null);
    world.db.docs.set("availability/pat", OLD_RECORD());
    assert.equal((await press(body())).status, 401);
    for (const [user, extra] of [
      [person("rae", "rejected"), {}],
      [person("pat", "member"), { viewAs: true }],
    ]) {
      asUser(user, extra);
      world.db.docs.set(`availability/${user.uid}`, OLD_RECORD());
      const before = JSON.stringify(stored(user.uid));
      assert.equal((await press(body())).status, 403, user.uid);
      assert.equal(JSON.stringify(stored(user.uid)), before, "nothing written");
      assert.equal(world.db.versions.size, 0);
    }
  });

  test("the person, a pending account or a member: the mark, the ticks as said, the week untouched, in one write", async () => {
    for (const role of ["pending", "member"]) {
      asUser(person("pat", role));
      world.db.docs.set("availability/pat", OLD_RECORD());
      const res = await press(body());
      assert.equal(res.status, 200, role);
      const record = recordOf();
      assert.equal(world.db.versions.get("availability/pat"), 1, "one write");
      assert.deepEqual(record.usualWeek.days, USUAL, "the week as it was");
      assert.equal(record.usualConfirmedReading, USUAL.join(""));
      assert.ok(Math.abs(new Date(record.usualConfirmedAt).getTime() - Date.now()) < 60_000, "stamped now");
      assert.equal(res.body.confirmedAt, record.usualConfirmedAt, "the answer says when");
      assert.deepEqual(
        [record.mainCampus, record.weekdayCampuses, record.weekendCampuses],
        ["sutton-bonington", ["jubilee"], ["sutton-bonington"]],
        "the three answers as ticked",
      );
      assert.deepEqual(res.body.availability.usual, USUAL, "the answer carries the record as it now stands");
    }
  });

  test("a changed week and the ticks are saved with the mark in one write, and the mark is of the week as changed", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", { ...OLD_RECORD(), weekdayCampuses: null, weekendCampuses: null });
    const res = await press({ ...body(), days: CHANGED, weekendCampuses: [] });
    assert.equal(res.status, 200);
    assert.equal(world.db.versions.get("availability/pat"), 1, "one write");
    const record = recordOf();
    assert.deepEqual(record.usualWeek.days, CHANGED);
    assert.equal(record.usualConfirmedReading, CHANGED.join(""));
    assert.deepEqual([record.weekdayCampuses, record.weekendCampuses], [["jubilee"], []], "said, an empty list included");
    assert.deepEqual(model.usualMarkOf(record).lost, false);
  });

  test("a week sent unchanged writes no new usual week, only the mark", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", OLD_RECORD());
    assert.equal((await press({ ...body(), days: USUAL })).status, 200);
    assert.deepEqual(recordOf().usualWeek.days, USUAL);
    assert.equal(recordOf().usualConfirmedReading, USUAL.join(""));
  });

  test("the usual week moved since the page was drawn: 409 with the fresh view, and nothing written", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", OLD_RECORD(CHANGED));
    const before = JSON.stringify(stored());
    const res = await press({ ...body(), days: daysOf([[5, 0, 8]]) });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, store.USUAL_MOVED);
    assert.deepEqual(res.body.availability.usual, CHANGED, "the week as it now stands, for the page to show");
    assert.equal(JSON.stringify(stored()), before);
    assert.equal(world.db.versions.size, 0, "nothing written");
  });

  test("another person's record is never touched, whatever the request carries", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", OLD_RECORD());
    world.db.docs.set("availability/zed", OLD_RECORD(CHANGED));
    const zed = JSON.stringify(stored("zed"));
    const res = await press({ ...body(), uid: "zed", id: "zed", path: "availability/zed" });
    assert.equal(res.status, 200);
    assert.equal(JSON.stringify(stored("zed")), zed);
    assert.ok(recordOf("pat").usualConfirmedAt, "the caller's own record took it");
  });

  test("a body that does not fit is refused before anything is read: no main campus, a week that is not one", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", OLD_RECORD());
    const no = await press({ ...body(), campus: undefined });
    assert.deepEqual([no.status, no.body.error], [400, campusWords.MAIN_CAMPUS_REFUSED]);
    assert.equal((await press({ ...body(), campus: "online" })).status, 400, "Online is no main campus");
    assert.equal((await press({ ...TICKS })).status, 400, "no usual week the page was drawn from");
    assert.equal((await press({ ...body(), days: USUAL.slice(1) })).status, 400, "six days");
    assert.equal((await press({ ...body(), days: "every day" })).status, 400);
    assert.equal(world.db.versions.size, 0, "nothing written");
  });
});

describe("the mark beside the other writers of the record", () => {
  test("a later change to the usual week through When you're free lapses the mark, and a week's own save keeps it stored", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", OLD_RECORD());
    assert.equal((await press({ usual: USUAL, ...TICKS })).status, 200);
    const at = recordOf().usualConfirmedAt;

    // One week's own save: the usual week is untouched, so the mark still holds.
    const week = await routes.week.PUT(
      new Request("https://example.test/api/availability/week", {
        method: "PUT",
        body: JSON.stringify({ week: NEXT_WEEK, days: CHANGED, usual: USUAL, ...TICKS }),
      }),
    );
    assert.equal(week.status, 200);
    assert.deepEqual(model.usualMarkOf(recordOf()), { confirmedAt: at, lost: false });

    // The usual week changed: the mark lapses, and stays stored.
    assert.equal((await putUsual({ days: CHANGED, usual: USUAL, ...TICKS })).status, 200);
    assert.deepEqual(model.usualMarkOf(recordOf()), { confirmedAt: null, lost: true });
    assert.equal(stored().usualConfirmedAt, at);

    // The application's own write of the week (one merge write, no read) lapses it the same way.
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", OLD_RECORD());
    assert.equal((await press({ usual: USUAL, ...TICKS })).status, 200);
    await store.saveUsualWeek(world.db, "pat", { days: CHANGED });
    assert.deepEqual(model.usualMarkOf(recordOf()).lost, true);
    assert.equal(stored().usualConfirmedReading, USUAL.join(""), "the merge write left the mark's fields alone");
  });

  test("This week is right on one week leaves the usual week's mark as it was", async () => {
    asUser(person("pat", "member"));
    world.db.docs.set("availability/pat", OLD_RECORD());
    assert.equal((await press({ usual: USUAL, ...TICKS })).status, 200);
    const at = recordOf().usualConfirmedAt;
    const res = await routes.weekRight.POST(
      new Request("https://example.test/api/availability/week/right", {
        method: "POST",
        body: JSON.stringify({ week: NEXT_WEEK, days: USUAL, usual: USUAL, ...TICKS }),
      }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(model.usualMarkOf(recordOf()), { confirmedAt: at, lost: false });
  });

  test("a week with no time marked is never confirmed: refused, and nothing written, the ticks included", async () => {
    asUser(person("pat", "member"));
    const empty = model.emptyRecord().usualWeek.days;
    const res = await press({ usual: empty, ...TICKS });
    assert.deepEqual([res.status, res.body.error], [400, "Add at least one hour you’re free, then confirm."]);
    assert.equal(store.NOTHING_TO_CONFIRM, "Add at least one hour you’re free, then confirm.");
    assert.equal(world.db.docs.has("availability/pat"), false, "no record is made");
    // Nor by painting the week empty on the page.
    world.db.docs.set("availability/pat", OLD_RECORD());
    const emptied = await press({ usual: USUAL, days: empty, ...TICKS });
    assert.equal(emptied.status, 400);
    assert.deepEqual(recordOf().usualWeek.days, USUAL, "the week as it was");
    assert.equal(recordOf().usualConfirmedAt, null, "no mark");
  });

  test("a person with no record yet: confirming a week they painted makes one, with the week and the ticks", async () => {
    asUser(person("pat", "member"));
    const empty = model.emptyRecord().usualWeek.days;
    const res = await press({ usual: empty, days: CHANGED, ...TICKS });
    assert.equal(res.status, 200);
    assert.equal(recordOf().usualConfirmedReading, CHANGED.join(""));
    assert.equal(recordOf().mainCampus, "sutton-bonington");
  });
});
