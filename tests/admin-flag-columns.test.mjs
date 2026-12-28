/**
 * AN ADMIN'S FLAG COLUMNS BESIDE A COURSE'S LISTS (run via `npm test`).
 *
 * On an intake's All applications and on its People tab, an admin is shown
 * the kinds each listed person's flags are (Prioritise, Deprioritise, For the
 * record), and on All applications what the newest is about, two filters and
 * a strip naming the prioritised people still waiting for a decision to go
 * out. Never a reason, who set a flag, a day or how many. Held here, against
 * the real routes on a small in-memory Firestore (`tests/lib/handoverWorld.mjs`):
 *
 *  1. As an admin, All applications: each flagged person on the admin's own
 *     list is answered their kinds and the newest one's subject, in the list's
 *     order, with where the prioritised ones stand; one opening is recorded
 *     naming exactly those people, before the answer.
 *  2. Nobody flagged: an empty answer and nothing recorded. The record of
 *     openings failing: nothing answered. A flag on somebody who is not on the
 *     list (no application here, one on the other intake only, one kept back
 *     for a check, the admin's own): never answered, never recorded.
 *  3. Every other caller, on both routes: refused, nothing recorded, nothing
 *     of a flag in the answer.
 *  4. A flag changes nothing in the list: the stage tiles, the averages, the
 *     order and every row are the same with and without flags, for an admin
 *     and for the lead.
 *  5. The People tab of an intake, as an admin: the kinds alone of each
 *     flagged person on the tab, recorded first. A programme of a combined
 *     form draws no column: "Not found", and nothing recorded.
 *  6. The words, exactly, and their variants.
 *  7. The screens: for the lead, no column, no filter, no strip and no line;
 *     for an admin, the column, the filters (each count the rows it shows)
 *     and the strip, drawn from the answer, and nothing of them, no number,
 *     before it or after a read that failed. The column asked once the list
 *     is drawn and again each time it is fetched again, each a recorded
 *     opening, an older answer dropped (the hook run between drawings by
 *     hand, `hooks`).
 *  8. "For next time", on a course whose run has finished by its own record:
 *     several people flagged at once, as every kind of caller; a press that
 *     stops part way answers how many it dealt with first and the bar unticks
 *     exactly those; the bar shut past fifty; the limit asked before
 *     anything is read; and what "over" is and is not.
 *
 * Every person, reason and day here is made up for this file.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, ROUND, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const made = makeWorld("__adminFlagColumns");
const { world, reset, call, formRoute, lib, loadTs, sessionOf } = made;

const COURSE_ROUTES = join("app", "api", "admin", "flags", "courses", "[roundId]", "[programmeId]");
const applicationsRoute = await loadTs(join(COURSE_ROUTES, "applications", "route.ts"));
const peopleRoute = await loadTs(join(COURSE_ROUTES, "people", "route.ts"));
const severalRoute = await loadTs(join(COURSE_ROUTES, "several", "route.ts"));
const choicesRoute = await loadTs(join("app", "api", "admin", "flags", "choices", "route.ts"));
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const decideRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const sendRoute = await formRoute("programmes", "[programmeId]", "decide", "send");
const interviewRoute = await formRoute("programmes", "[programmeId]", "decide", "interview");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const columns = await lib("applications", "adminFlags", "lists.ts");
const hub = await lib("applications", "people", "hubLoad.ts");
const words = await loadTs(join("features", "admin", "flags", "courseFlagWords.ts"));

// The people. Tess leads the intake and Lloyd reviews it; Nadia leads the term's other intake; Yusuf is SU-recognised
// committee named on nothing; Cole is committee the SU does not recognise; Fola facilitates a group; Rowan is a second
// admin; one member holds each permission alone. Bea and the others applied.
const PERMISSION_KEYS = ["draftNewsletter", "approveNewsletter", "draftEvent", "approveEvent", "draftCourse", "approveCourse", "manageMembership", "circulateWorksheet"];
for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"], ["eli", "Eli Moss"], ["fola", "Fola Adeyemi"]]) CAST[uid] = session(uid, "member", false, name);
CAST.cole = session("cole", "committee", false, "Cole Brennan");
CAST.rowan = session("rowan", "admin", false, "Rowan Hale");
for (const key of PERMISSION_KEYS) {
  const uid = `holds${key.toLowerCase()}`;
  CAST[uid] = { ...session(uid, "member", false, `Holder of ${key}`), permissions: { ...session(uid, "member", false, "").permissions, [key]: true } };
}
const HOLDERS = PERMISSION_KEYS.map((key) => `holds${key.toLowerCase()}`);

const P = { roundId: TERM, programmeId: INTAKE };
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss", tariq: "Tariq Mensah" };
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
/** When each sent: Ines first, so Ines is the first of the prioritised still waiting. */
const SENT_DAY = { ines: 1, cora: 2, bea: 3, dina: 4, eli: 5, tariq: 6 };
const sentApp = (uid, intakeId = INTAKE) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid] ?? CAST[uid]?.displayName ?? uid, via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: `zq-${uid}-explain` } }, sharedSnapshot: null, sentAt: t(SENT_DAY[uid] ?? 7),
  afterDeadline: false, createdAt: t(0), updatedAt: t(SENT_DAY[uid] ?? 7),
});
const KINDS = ["accept", "lets-talk", "interview", "another-course", "invitation", "waiting-list", "not-this-time", "reversal", "second-place"];
const tested = () => ({
  termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
  emailTests: Object.fromEntries(KINDS.map((kind) => [kind, { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }])),
});

// What a flag holds, planted so that any of it reaching an answer is found.
const PLANTED_REASON = "Planted words zq5521: missed three sessions in a row.";
const PLANTED_SETTER = "Quill Marsh";
const PLANTED_DAY = "2099-03-17";
const OLDER_ABOUT = "Planted course zq1100, an older term";
const NEWER_ABOUT = "Planted course zq2200, a newer term";
const entry = (id, kind, { about = OLDER_ABOUT, at = new Date("2026-06-01T10:00:00Z") } = {}) => ({
  id, kind, about: { kind: "other", label: about }, reason: PLANTED_REASON,
  setByUid: "quill", setByName: PLANTED_SETTER, setAt: at,
  reasonByUid: "quill", reasonByName: PLANTED_SETTER, reasonAt: at,
  changedByUid: null, changedByName: null, changedAt: null, lookAgainOn: PLANTED_DAY,
});
const NEWER = new Date("2026-11-20T10:00:00Z");
const record = (uid, ...entries) => ({ uid, entries, updatedAt: NEWER });
/** Each person's flags. Bea's newest is the second; Dina holds two kinds; Omar, Nell, Wen and Zach are on no row of the list. */
const FLAGS = {
  ines: record("ines", entry("plant0000001", "deprioritise"), entry("plant0000002", "prioritise", { about: NEWER_ABOUT, at: NEWER })),
  cora: record("cora", entry("plant0000003", "prioritise")),
  bea: record("bea", entry("plant0000004", "prioritise", { about: NEWER_ABOUT, at: NEWER }), entry("plant0000005", "record")),
  dina: record("dina", entry("plant0000006", "record"), entry("plant0000007", "prioritise")),
  eli: record("eli", entry("plant0000008", "deprioritise")),
  tariq: record("tariq", entry("plant0000009", "prioritise")),
  omar: record("omar", entry("plant0000010", "prioritise")),
  nobody: record("nobody", entry("plant0000011", "deprioritise")),
  wen: record("wen", entry("plant0000012", "prioritise")),
  zach: record("zach", entry("plant0000013", "deprioritise")),
};
const flagPath = (uid) => `memberConductFlags/${uid}`;

/** A seat on the intake's run, as the run alone places somebody. */
const seat = (uid) => ({
  runId: RUN.agiSpring, courseId: "agi-strategy-fellowship__c0urse01", uid, groupId: null, status: "active", role: "learner", selfEnrolled: false,
  applicationId: null, joinedWeekNumber: 1, allocatedEmailAt: null, attendance: {}, createdAt: t(20), updatedAt: t(20),
});

/** Spring with its people: every applicant sent, Omar to the other intake only, Wen kept back for a check, Zach (an admin) applied too. */
function seed({ flags = true } = {}) {
  const base = applySeed();
  for (const uid of Object.keys(NAMES)) base[appPath(uid)] = sentApp(uid);
  base[appPath("omar", INTAKE_TWO)] = sentApp("omar", INTAKE_TWO);
  base[appPath("wen")] = { ...sentApp("wen"), keptBack: { reason: "unconfirmed-email", email: "unconfirmed", at: t(1) } };
  base[appPath("zach")] = sentApp("zach");
  base[settingsPath(INTAKE)] = tested();
  for (const uid of ["cora", "dina", "eli", "fola", "rowan", "cole", ...HOLDERS]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  base["courseGroups/afc-group-one"] = { runId: RUN.agiSpring, facilitatorUids: ["fola"], name: "Group one" };
  // On the People tab: those the run places (the admin among them).
  for (const uid of ["bea", "ines", "cora", "zach"]) base[`courseEnrolments/${RUN.agiSpring}__${uid}`] = seat(uid);
  if (flags) for (const [uid, doc] of Object.entries(FLAGS)) base[flagPath(uid)] = doc;
  return base;
}

/**
 * Autumn's combined form with its course still running, whatever today's date: its run marked running, and none of
 * its groups left to date a last session by, so nothing reads it as over.
 */
function autumnRunning(base) {
  const out = { ...base, [`courseRuns/${RUN.agi}`]: runDoc({ status: "running" }) };
  for (const path of Object.keys(out)) if (path.startsWith("courseGroups/") && out[path]?.runId === RUN.agi) delete out[path];
  return out;
}

/** Where each prioritised applicant stands, made through the real deciding routes as an admin. */
async function decideAll() {
  const ok = async (press) => { const answer = await press; assert.equal(answer.status, 200, JSON.stringify(answer.body)); };
  await ok(call("zach", decideRoute.PUT, { ...P, uid: "ines" }, { body: { kind: "hold", reason: "Waiting for the reading", lookAgainOn: "2027-02-02" } }));
  await ok(call("zach", decideRoute.PUT, { ...P, uid: "cora" }, { body: { kind: "decide", outcome: "accept" } }));
  await ok(call("zach", decideRoute.PUT, { ...P, uid: "dina" }, { body: { kind: "decide", outcome: "not-this-time" } }));
  await ok(call("zach", decideRoute.PUT, { ...P, uid: "tariq" }, { body: { kind: "decide", outcome: "accept" } }));
  await ok(call("zach", sendRoute.POST, P, { body: { uid: "tariq", message: "" } }));
}

/** Somebody put on the waiting list through the real routes as an admin: decided, then sent. */
async function waitList(uid) {
  assert.equal((await call("zach", decideRoute.PUT, { ...P, uid }, { body: { kind: "decide", outcome: "waiting-list" } })).status, 200);
  assert.equal((await call("zach", sendRoute.POST, P, { body: { uid, message: "" } })).status, 200);
}

/** Somebody invited to interview through the real route as an admin, in person, well ahead. */
async function inviteToInterview(uid) {
  const body = { uid, mode: "in-person", day: "2099-02-04", time: "14:00", place: "A room on campus", link: "", message: "Come and talk to us." };
  const answer = await call("zach", interviewRoute.POST, P, { body });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
}

const openings = () =>
  world.db
    .paths()
    .filter((path) => path.startsWith("recordOpenings/"))
    .map((path) => world.db.read(path));
const listOpenings = () =>
  openings()
    .filter((row) => row.kind === "conduct-flags-list")
    .map((row) => ({ actorUid: row.actorUid, actorName: row.actorName, subjectUids: row.subjectUids, where: row.where }));

/** The record of openings refuses every write, as a database that will not take them would. */
function logFails() {
  world.db.batch = () => ({ create: () => {}, set: () => {}, update: () => {}, delete: () => {}, commit: async () => { throw new Error("the record of openings refused the write"); } });
}

/** Nothing of a flag: no reason, setter, day, subject, kind's name or count. */
const NOTHING_OF_A_FLAG = /zq5521|missed three|Quill|quill|2099|zq1100|zq2200|plant0000|prioriti|Prioriti|For the record|"record"|entries|setBy|lookAgain/;

const applications = (who, extra = {}) => call(who, applicationsRoute.POST, P, extra);
const people = (who, params = P, extra = {}) => call(who, peopleRoute.POST, params, extra);

/** Every stylesheet a module under `src` imports, by the specifier it is imported by. */
const SHEETS = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) SHEETS.add(specifier);
const SHEET_STUBS = [...SHEETS].map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]);

let hooksLoader = null;
/**
 * A React of five hooks, enough to run a client hook or component between drawings by hand, with no browser: state,
 * refs, ids and callbacks by the order they are called, and effects run after each drawing when what they depend on
 * changes. Every other export is React's own. `load` loads a file under `src` against it; `draw(fn)` is one drawing,
 * `settle()` lets what it asked answer. Each call starts a fresh set of hooks.
 */
function hooks() {
  if (!hooksLoader) {
    const real = ReactModule.default ?? ReactModule;
    globalThis.__flagColumnsHookReact = real;
    const OWN = ["useState", "useRef", "useCallback", "useEffect", "useId"];
    const names = Object.keys(real).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default" && !OWN.includes(name));
    const stub = [
      "const R = globalThis.__flagColumnsHookReact;",
      "const H = () => globalThis.__flagColumnsHooks;",
      "export default R;",
      `export const { ${names.join(", ")} } = R;`,
      "const slot = (make) => { const h = H(); const at = h.at++; if (!(at in h.slots)) h.slots[at] = make(); return h.slots[at]; };",
      "export function useState(init) { const s = slot(() => ({ value: typeof init === 'function' ? init() : init })); return [s.value, (next) => { s.value = typeof next === 'function' ? next(s.value) : next; }]; }",
      "export function useRef(init) { return slot(() => ({ current: init })); }",
      "export function useCallback(fn) { H().at++; return fn; }",
      "export function useId() { H().at++; return 'bar'; }",
      "export function useEffect(fn, deps) { const s = slot(() => ({ deps: null })); if (!s.deps || deps.length !== s.deps.length || deps.some((d, k) => !Object.is(d, s.deps[k]))) { s.deps = deps; H().queue.push(fn); } }",
    ].join("\n");
    hooksLoader = createLoader({ stubs: new Map([["server-only", "export {};"], ["react", stub], ["next/link", "export default () => null;"], ...SHEET_STUBS]) }).loadTs;
  }
  const state = { slots: [], at: 0, queue: [] };
  globalThis.__flagColumnsHooks = state;
  return {
    load: hooksLoader,
    draw(fn) {
      state.at = 0;
      const out = fn();
      for (const effect of state.queue.splice(0)) effect();
      return out;
    },
    async settle() {
      for (let at = 0; at < 60; at += 1) await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

// ---------------------------------------------------------------------------
describe("1. as an admin, an intake's All applications", () => {
  test("each flagged person on the admin's own list: their kinds, the newest's subject, in the list's order; recorded first", async () => {
    reset(seed());
    await decideAll();
    const before = openings().length;
    const answer = await applications("zach");
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body.marks, [
      { uid: "ines", kinds: ["prioritise", "deprioritise"], about: NEWER_ABOUT },
      { uid: "cora", kinds: ["prioritise"], about: OLDER_ABOUT },
      { uid: "bea", kinds: ["prioritise", "record"], about: NEWER_ABOUT },
      { uid: "dina", kinds: ["prioritise", "record"], about: OLDER_ABOUT },
      { uid: "eli", kinds: ["deprioritise"], about: OLDER_ABOUT },
      { uid: "tariq", kinds: ["prioritise"], about: OLDER_ABOUT },
    ]);
    // Where the prioritised stand: Bea to decide, Ines on hold, Cora's offer and Dina's decision waiting; Tariq told.
    assert.deepEqual(answer.body.notOffered, { toDecide: 1, onHold: 1, interview: 0, interviewDone: 0, waitingList: 0, offersReady: 1, othersReady: 1, first: "ines" });
    assert.deepEqual(Object.keys(answer.body).sort(), ["marks", "notOffered"]);
    // One opening, naming exactly the people answered a kind, the admin and where.
    assert.equal(openings().length, before + 1);
    assert.deepEqual(listOpenings(), [{ actorUid: "zach", actorName: "Zach Levin", subjectUids: ["ines", "cora", "bea", "dina", "eli", "tariq"], where: "applications" }]);
    // Never a reason, a setter, a day or a count.
    assert.doesNotMatch(JSON.stringify(answer.body), /zq5521|missed three|Quill|quill|2099|plant0000|entries|setBy|lookAgain|reason/);
  });

  test("drawn again, it is another opening", async () => {
    reset(seed());
    await applications("zach");
    await applications("rowan");
    assert.deepEqual(listOpenings().map((row) => row.actorUid), ["zach", "rowan"]);
  });

  test("the offer the strip counts is the Decision pill the list draws for an accepted place not yet sent", async () => {
    reset(seed());
    await call("zach", decideRoute.PUT, { ...P, uid: "cora" }, { body: { kind: "decide", outcome: "accept" } });
    const list = await call("zach", listRoute.GET, P, { query: "?view=all" });
    assert.equal(list.body.view.rows.find((row) => row.uid === "cora").decision.label, columns.OFFER_READY_PILL);
  });

  test("every prioritised person on the waiting list is counted, so the strip is drawn", async () => {
    reset(seed());
    for (const uid of ["ines", "cora", "bea", "dina", "tariq"]) await waitList(uid);
    const answer = await applications("zach");
    assert.deepEqual(answer.body.notOffered, { toDecide: 0, onHold: 0, interview: 0, interviewDone: 0, waitingList: 5, offersReady: 0, othersReady: 0, first: "ines" });
    assert.equal(words.notOfferedHead(answer.body.notOffered), "5 prioritised applicants haven’t been offered a place yet.");
    assert.equal(words.notOfferedLine(answer.body.notOffered), "Five are on the waiting list.");
  });

  test("one invited to interview is counted beside the others", async () => {
    reset(seed());
    await decideAll();
    await inviteToInterview("bea");
    const answer = await applications("zach");
    // Bea invited to interview, Ines on hold, Cora's offer and Dina's decision waiting to be sent; Tariq told.
    assert.deepEqual(answer.body.notOffered, { toDecide: 0, onHold: 1, interview: 1, interviewDone: 0, waitingList: 0, offersReady: 1, othersReady: 1, first: "ines" });
    assert.equal(
      words.notOfferedLine(answer.body.notOffered),
      "One is on hold, one is invited to interview, one offer is ready to send, and one other decision is ready to send.",
    );
  });

  test("Open the first is the one sent longest ago, whichever part they are in", async () => {
    reset(seed());
    // Ines sent first and now on the waiting list, Cora sent next and invited to interview, the others to decide.
    await waitList("ines");
    await inviteToInterview("cora");
    assert.equal((await applications("zach")).body.notOffered.first, "ines");
    // Ines offered a place, the offer sent: no longer counted, and the next sent is first, whatever part.
    assert.equal((await call("zach", decideRoute.PUT, { ...P, uid: "ines" }, { body: { kind: "decide", outcome: "accept" } })).status, 200);
    assert.equal((await call("zach", sendRoute.POST, P, { body: { uid: "ines", message: "" } })).status, 200);
    const answer = await applications("zach");
    assert.deepEqual(answer.body.notOffered, { toDecide: 3, onHold: 0, interview: 1, interviewDone: 0, waitingList: 0, offersReady: 0, othersReady: 0, first: "cora" });
  });

  test("an interview held is a part of its own, in the row's own word for it", async () => {
    reset(seed());
    await decideAll();
    await inviteToInterview("bea");
    assert.equal((await call("zach", decideRoute.PUT, { ...P, uid: "bea" }, { body: { kind: "met", notes: "Talked through the reading." } })).status, 200);
    // The row says the interview is done, and so does the strip.
    const list = await call("zach", listRoute.GET, P, { query: "?view=all" });
    assert.equal(list.body.view.rows.find((row) => row.uid === "bea").decision.label, "Interview done");
    const answer = await applications("zach");
    assert.deepEqual(answer.body.notOffered, { toDecide: 0, onHold: 1, interview: 0, interviewDone: 1, waitingList: 0, offersReady: 1, othersReady: 1, first: "ines" });
    assert.equal(
      words.notOfferedLine(answer.body.notOffered),
      "One is on hold, one interview is done, one offer is ready to send, and one other decision is ready to send.",
    );
  });

  test("the strip has a part, with words, for every outcome a sent decision stays open after, less those it leaves off for a reason", async () => {
    const { NOT_FINAL_OUTCOMES } = await lib("applications", "intakes", "decide", "model.ts");
    // CHANGED ON PURPOSE: a not-final outcome the strip does not count is listed here with why, and must still be one.
    const OFF_THE_STRIP = new Map([
      ["withdrawn", "an offer withdrawn before it was answered: the person was offered a place, and the strip counts prioritised people not offered one yet"],
    ]);
    for (const each of OFF_THE_STRIP.keys()) assert.ok(NOT_FINAL_OUTCOMES.includes(each), `${each} is left off the strip but is not an outcome a sent decision stays open after`);
    assert.deepEqual(
      NOT_FINAL_OUTCOMES.filter((each) => !OFF_THE_STRIP.has(each)).sort(),
      ["interview", "waiting-list"],
      "a new not-final outcome needs a part on the strip (readAllWithOpenDecisions, partOf) and words for it (notOfferedLine), or its place here with why",
    );
  });
});

// ---------------------------------------------------------------------------
describe("2. nobody flagged, the record failing, and people not on the list", () => {
  test("nobody flagged: an empty answer, and nothing recorded", async () => {
    reset(seed({ flags: false }));
    const answer = await applications("zach");
    assert.deepEqual([answer.status, answer.body], [200, { marks: [], notOffered: null }]);
    assert.deepEqual(openings(), []);
  });

  test("when the opening cannot be recorded, nothing of the list is answered", async () => {
    reset(seed());
    logFails();
    const answer = await applications("zach");
    assert.deepEqual([answer.status, answer.body], [500, { error: "We couldn’t record that you opened the list, so it stays closed. Try again." }]);
    assert.deepEqual(openings(), []);
  });

  test("a flag on somebody the list does not show is never answered and never recorded", async () => {
    reset(seed());
    const answer = await applications("zach");
    const named = answer.body.marks.map((mark) => mark.uid);
    // Omar applied to the other intake only, Nell to nothing, Wen is kept back for a check, Zach is the admin asking.
    for (const uid of ["omar", "nobody", "wen", "zach"]) {
      assert.ok(!named.includes(uid), `${uid} is answered`);
      assert.ok(!listOpenings().some((row) => row.subjectUids.includes(uid)), `${uid} is recorded`);
    }
    // The same answer whether or not those four hold a flag.
    const withThem = JSON.stringify(answer.body);
    const seeded = seed();
    for (const uid of ["omar", "nobody", "wen", "zach"]) delete seeded[flagPath(uid)];
    reset(seeded);
    const without = await applications("zach");
    assert.equal(JSON.stringify(without.body), withThem);
  });

  test("an intake or a term that is not there is \"Not found\", and nothing is read or recorded", async () => {
    reset(seed());
    for (const params of [{ roundId: TERM, programmeId: "no-such-intake" }, { roundId: "no-such-term__t3rm9999", programmeId: INTAKE }, { roundId: ROUND, programmeId: AGI }]) {
      const answer = await call("zach", applicationsRoute.POST, params);
      assert.deepEqual([answer.status, answer.body], [404, { error: "Not found" }], JSON.stringify(params));
    }
    assert.deepEqual(openings(), []);
  });
});

// ---------------------------------------------------------------------------
describe("3. every other caller", () => {
  const REFUSED = { error: "Only an admin can read or change flags." };
  const callers = [
    ["signed out", null, 401, { error: "Not signed in" }],
    ["a member", "nobody", 403, REFUSED],
    ["an applicant", "bea", 403, REFUSED],
    ["the intake's reviewer", "lloyd", 403, REFUSED],
    ["the intake's lead", "tess", 403, REFUSED],
    ["the other intake's lead", "nadia", 403, REFUSED],
    ["a facilitator", "fola", 403, REFUSED],
    ["SU-recognised committee", "yusuf", 403, REFUSED],
    ["committee the SU does not recognise", "cole", 403, REFUSED],
    ...HOLDERS.map((uid) => [`a member holding ${uid.slice(5)} alone`, uid, 403, REFUSED]),
  ];

  test("both routes refuse each of them, record nothing, and say nothing of a flag", async () => {
    reset(seed());
    await decideAll();
    for (const [what, who, status, body] of callers) {
      for (const [route, ask] of [["applications", () => applications(who)], ["people", () => people(who)]]) {
        const answer = await ask();
        assert.deepEqual([answer.status, answer.body], [status, body], `${what}, ${route}`);
        assert.doesNotMatch(JSON.stringify(answer.body), NOTHING_OF_A_FLAG, `${what}, ${route}`);
      }
    }
    assert.deepEqual(listOpenings(), []);
  });

  test("a view-as session is refused before anything, an admin's included", async () => {
    reset(seed());
    for (const who of ["zach", "tess"]) {
      assert.equal((await applications(who, { viewAs: true })).status, 403);
      assert.equal((await people(who, P, { viewAs: true })).status, 403);
    }
    assert.deepEqual(openings(), []);
  });
});

// ---------------------------------------------------------------------------
describe("4. a flag changes nothing in the list", () => {
  test("the tiles, the averages, the order and every row are the same with and without flags, for an admin and the lead", async () => {
    const lists = {};
    for (const flags of [false, true]) {
      reset(seed({ flags }));
      await decideAll();
      for (const who of ["zach", "tess"]) {
        const list = await call(who, listRoute.GET, P, { query: "?view=all" });
        assert.equal(list.status, 200);
        lists[`${who} ${flags}`] = JSON.stringify(list.body);
      }
    }
    assert.equal(lists["zach true"], lists["zach false"]);
    assert.equal(lists["tess true"], lists["tess false"]);
  });
});

// ---------------------------------------------------------------------------
describe("5. an intake's People tab", () => {
  test("as an admin: the kinds alone of each flagged person on the tab, never the admin's own, recorded first", async () => {
    reset(seed());
    const answer = await people("zach");
    assert.equal(answer.status, 200);
    assert.deepEqual(Object.keys(answer.body), ["marks"]);
    // The run places Bea, Ines, Cora and Zach; Zach is the admin asking. In the tab's own order, whatever it is.
    const order = (await hub.loadHubProgrammePeople(world.db, sessionOf("zach"), TERM, INTAKE)).view.rows.map((row) => row.uid);
    const kinds = { bea: ["prioritise", "record"], ines: ["prioritise", "deprioritise"], cora: ["prioritise"] };
    assert.deepEqual(answer.body.marks, order.filter((uid) => uid in kinds).map((uid) => ({ uid, kinds: kinds[uid] })));
    assert.deepEqual(listOpenings().map((row) => ({ ...row, subjectUids: [...row.subjectUids].sort() })), [
      { actorUid: "zach", actorName: "Zach Levin", subjectUids: ["bea", "cora", "ines"], where: "people" },
    ]);
    assert.doesNotMatch(JSON.stringify(answer.body), /zq5521|Quill|2099|zq1100|zq2200|plant0000|about/);
  });

  test("the tab's own rows decide who is named: the marks follow the tab, never the flags", async () => {
    reset(seed());
    const tab = await hub.loadHubProgrammePeople(world.db, sessionOf("zach"), TERM, INTAKE);
    const listed = (await columns.peopleFlagList(world.db, sessionOf("zach"), TERM, INTAKE)).uids;
    assert.deepEqual(listed, tab.view.rows.map((row) => row.uid).filter((uid) => uid !== "zach"));
  });

  test("nobody flagged records nothing; the record failing answers nothing", async () => {
    reset(seed({ flags: false }));
    assert.deepEqual(await people("zach"), { status: 200, body: { marks: [] } });
    assert.deepEqual(openings(), []);
    reset(seed());
    logFails();
    assert.deepEqual(await people("zach"), { status: 500, body: { error: "We couldn’t record that you opened the list, so it stays closed. Try again." } });
  });

  test("a programme of a combined form draws no column while its course runs: \"Not found\", and nothing is read or recorded", async () => {
    // CHANGED ON PURPOSE with "For next time": a combined form's course draws no column while it runs (it does once
    // over, section 8), so the course here is held running.
    reset(autumnRunning(seed()));
    assert.deepEqual(await people("zach", { roundId: ROUND, programmeId: AGI }), { status: 404, body: { error: "Not found" } });
    assert.equal(await columns.peopleFlagColumn(world.db, sessionOf("zach"), ROUND, AGI), null);
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE), { forNextTime: false });
    // Nobody but an admin is handed the column, the intake's lead included.
    for (const who of ["tess", "lloyd", "yusuf", "nadia"]) assert.equal(await columns.peopleFlagColumn(world.db, sessionOf(who), TERM, INTAKE), null, who);
    assert.deepEqual(openings(), []);
  });
});

// ---------------------------------------------------------------------------
describe("6. the words", () => {
  test("the column, the filters and the line under the list, exactly", () => {
    assert.equal(words.FLAG_COLUMN, "Flag");
    assert.equal(words.PRIORITISED, "Prioritised");
    assert.equal(words.DEPRIORITISED, "Deprioritised");
    assert.equal(words.OPEN_THE_FIRST, "Open the first");
    assert.equal(words.FLAG_LIST_FOOT, "A flag doesn’t change an average or the order. Only admins see the Flag column and these two filters. To read a reason, open the person’s record.");
  });

  test("the strip says how many and where they stand, for one and for several", () => {
    const counts = (toDecide, onHold, offersReady, othersReady, interview = 0, waitingList = 0, interviewDone = 0) => ({ toDecide, onHold, interview, interviewDone, waitingList, offersReady, othersReady });
    assert.equal(words.notOfferedHead(counts(1, 1, 1, 0)), "3 prioritised applicants haven’t been offered a place yet.");
    assert.equal(words.notOfferedLine(counts(1, 1, 1, 0)), "One is to decide, one is on hold, and one offer is ready to send.");
    assert.equal(words.notOfferedLine(counts(1, 1, 1, 1)), "One is to decide, one is on hold, one offer is ready to send, and one other decision is ready to send.");
    assert.equal(words.notOfferedLine(counts(2, 0, 3, 0)), "Two are to decide and three offers are ready to send.");
    assert.equal(words.notOfferedLine(counts(4, 0, 0, 0)), "Four are to decide.");
    assert.equal(words.notOfferedLine(counts(0, 2, 0, 2)), "Two are on hold and two other decisions are ready to send.");
    assert.equal(words.notOfferedLine(counts(15, 0, 0, 0)), "15 are to decide.");
    assert.equal(words.notOfferedHead(counts(0, 1, 0, 0)), "1 prioritised applicant hasn’t been offered a place yet.");
    assert.equal(words.notOfferedLine(counts(1, 0, 0, 0)), "Their application is to decide.");
    assert.equal(words.notOfferedLine(counts(0, 1, 0, 0)), "Their application is on hold.");
    assert.equal(words.notOfferedLine(counts(0, 0, 1, 0)), "Their offer is ready to send.");
    assert.equal(words.notOfferedLine(counts(0, 0, 0, 1)), "Their decision is ready to send.");
    // Told a decision that is still open: invited to interview, or on the waiting list.
    assert.equal(words.notOfferedLine(counts(0, 0, 0, 0, 1, 0)), "They are invited to interview.");
    assert.equal(words.notOfferedLine(counts(0, 0, 0, 0, 0, 1)), "They are on the waiting list.");
    // An interview held, nothing decided since: the row's "Interview done".
    assert.equal(words.notOfferedLine(counts(0, 0, 0, 0, 0, 0, 1)), "Their interview is done.");
    assert.equal(words.notOfferedLine(counts(0, 0, 0, 0, 1, 0, 2)), "One is invited to interview and two interviews are done.");
    assert.equal(words.notOfferedHead(counts(0, 0, 0, 0, 1, 0, 2)), "3 prioritised applicants haven’t been offered a place yet.");
    assert.equal(words.notOfferedHead(counts(0, 0, 0, 0, 2, 3)), "5 prioritised applicants haven’t been offered a place yet.");
    assert.equal(words.notOfferedLine(counts(0, 0, 0, 0, 2, 3)), "Two are invited to interview and three are on the waiting list.");
    assert.equal(
      words.notOfferedLine(counts(1, 1, 1, 0, 1, 1)),
      "One is to decide, one is on hold, one is invited to interview, one is on the waiting list, and one offer is ready to send.",
    );
  });

  test("the new files carry no dash, no gendered pronoun and not the one word the house style bans", () => {
    const files = [
      "features/admin/flags/courseFlagWords.ts",
      "features/admin/flags/CourseFlags.tsx",
      "lib/applications/adminFlags/lists.ts",
      "app/api/admin/flags/courses/[roundId]/[programmeId]/applications/route.ts",
      "app/api/admin/flags/courses/[roundId]/[programmeId]/people/route.ts",
      "features/admin/flags/ForNextTime.tsx",
      "app/api/admin/flags/courses/[roundId]/[programmeId]/several/route.ts",
    ];
    for (const file of files) {
      const source = readFileSync(join(SRC, ...file.split("/")), "utf8");
      assert.doesNotMatch(source, /[–—]/, `${file} carries a dash`);
      assert.doesNotMatch(source, /\b(?:he|she|him|her|his|hers)\b/i, `${file} carries a gendered pronoun`);
      assert.doesNotMatch(source, /\bcollate\b/i, file);
    }
  });
});

// ---------------------------------------------------------------------------
describe("7. on the screens", () => {
  /** Every stylesheet under `src`, by the specifier it is imported by, as its own class names. */
  const sheets = new Set();
  for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
  /**
   * React itself, with one door: `useState` hands back the value a test sets for the Nth call of one render
   * (`globalThis.__flagColumnsPreset`), so a client screen is drawn on the server as it stands once its own request
   * has answered. Every other export is React's own.
   */
  const REAL_REACT = ReactModule.default ?? ReactModule;
  globalThis.__flagColumnsReact = REAL_REACT;
  const REACT_NAMES = Object.keys(REAL_REACT).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "useState" && name !== "default");
  const REACT_STUB = [
    "const R = globalThis.__flagColumnsReact;",
    "export default R;",
    `export const { ${REACT_NAMES.join(", ")} } = R;`,
    "export function useState(init) {",
    "  const real = R.useState(init);",
    "  const preset = globalThis.__flagColumnsPreset;",
    "  if (!preset) return real;",
    "  const at = preset.calls++;",
    "  return Object.prototype.hasOwnProperty.call(preset.values, at) ? [preset.values[at], real[1]] : real;",
    "}",
  ].join("\n");
  const { loadTs: loadScreen } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["react", REACT_STUB],
      ["next/link", "export default ({ href, className, children }) => globalThis.__flagColumnsH('a', { href, className }, children);"],
      ...[...sheets].map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
    ]),
  });
  globalThis.__flagColumnsH = ReactModule.createElement;
  const { createElement } = ReactModule;

  function drawWith(values, element) {
    globalThis.__flagColumnsPreset = { calls: 0, values };
    try {
      return renderToStaticMarkup(element);
    } finally {
      globalThis.__flagColumnsPreset = null;
    }
  }
  const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
  const PATHS = { api: `/api/admissions/forms/${TERM}/programmes/${INTAKE}/review`, page: `/admin/admissions/forms/${TERM}/programmes/${INTAKE}/review` };
  /** The list's filters, none chosen, as the screen holds them. */
  const NO_FILTER = { stage: "", batch: "", lean: "", score: "", late: "", ranked: "", flagged: false, q: "" };
  const NEW_WORDS = /Admins only|Prioritised|Deprioritised|Open the first|A flag doesn’t change|haven’t been offered|>Flag</;

  /** All applications' state once its requests have answered: [view, error, marks, notOffered, problem, kept, access markers, only]. */
  const ALL_STATE = { marks: 2, notOffered: 3, problem: 4, kept: 5, only: 7 };

  async function screens() {
    reset(seed());
    await decideAll();
    const all = (await call("zach", listRoute.GET, P, { query: "?view=all" })).body.view;
    const lead = (await call("tess", listRoute.GET, P, { query: "?view=all" })).body.view;
    const marks = (await applications("zach")).body;
    const AllApplications = (await loadScreen("features/applications/intakeReview/AllApplications.tsx")).default;
    return { all, lead, marks, AllApplications };
  }

  test("the lead's All applications draws nothing of a flag, whatever is preset", async () => {
    const { lead, marks, AllApplications } = await screens();
    const props = { paths: PATHS, initial: lead, filters: NO_FILTER, onFilters: () => {} };
    const plain = renderToStaticMarkup(createElement(AllApplications, props));
    // Even with an answer preset where an admin's would be, no flag is drawn: the lead is handed no intake.
    const preset = drawWith({ [ALL_STATE.marks]: new Map(marks.marks.map((mark) => [mark.uid, mark])), [ALL_STATE.notOffered]: marks.notOffered }, createElement(AllApplications, props));
    for (const html of [plain, preset]) {
      assert.doesNotMatch(html, NEW_WORDS);
      assert.equal((html.match(/<th>/g) ?? []).length, 8, "the lead's table has a column more or fewer");
      assert.ok(html.includes('colSpan="8"') || !html.includes("colSpan"), "the empty row spans other than eight");
    }
    assert.equal(preset, plain);
  });

  test("an admin's All applications: the Flag column, the filters each counting the rows they show, the strip and the line", async () => {
    const { all, marks, AllApplications } = await screens();
    const props = { paths: PATHS, initial: all, admin: true, flags: { roundId: TERM, programmeId: INTAKE }, filters: NO_FILTER, onFilters: () => {} };
    const byUid = new Map(marks.marks.map((mark) => [mark.uid, mark]));
    // CHANGED ON PURPOSE: before the column's answer, the heading and the line, and no filter, no number, no pill and
    // no strip (the filters were drawn at nought before it answered).
    const asking = renderToStaticMarkup(createElement(AllApplications, props));
    assert.match(text(asking), /Flag Admins only/);
    assert.doesNotMatch(text(asking), /Prioritised|Deprioritised|Prioritise|haven’t been offered|Open the first/);
    assert.ok(asking.includes(words.FLAG_LIST_FOOT));
    // Answered: each row its pills and subject; the strip with the first to open.
    const answered = drawWith({ [ALL_STATE.marks]: byUid, [ALL_STATE.notOffered]: marks.notOffered }, createElement(AllApplications, props));
    const plain = text(answered);
    assert.match(plain, /4 prioritised applicants haven’t been offered a place yet\. One is to decide, one is on hold, one offer is ready to send, and one other decision is ready to send\. Admins only Open the first/);
    assert.ok(answered.includes(`href="${PATHS.page}/applications/ines"`), "Open the first does not open the oldest");
    const rows = all.rows.map((row) => row.uid);
    const prioritised = rows.filter((uid) => byUid.get(uid)?.kinds.includes("prioritise"));
    const deprioritised = rows.filter((uid) => byUid.get(uid)?.kinds.includes("deprioritise"));
    assert.match(plain, new RegExp(`Prioritised ${prioritised.length} Deprioritised ${deprioritised.length} Admins only`));
    assert.match(plain, new RegExp(`Prioritise Deprioritise ${NEWER_ABOUT.replace(/[,]/g, "\\$&")}`), "Ines's pills and subject");
    assert.equal((answered.match(/<th>/g) ?? []).length, 9);
    // Prioritised on: exactly the rows it counted, and nobody else.
    const only = drawWith({ [ALL_STATE.marks]: byUid, [ALL_STATE.notOffered]: marks.notOffered, [ALL_STATE.only]: "prioritise" }, createElement(AllApplications, props));
    const drawnRows = [...only.matchAll(/href="[^"]*\/applications\/([^"]+)"[^>]*class="applicant"/g)].map((m) => m[1]);
    assert.deepEqual(drawnRows, prioritised);
    const deOnly = drawWith({ [ALL_STATE.marks]: byUid, [ALL_STATE.only]: "deprioritise" }, createElement(AllApplications, props));
    assert.deepEqual([...deOnly.matchAll(/href="[^"]*\/applications\/([^"]+)"[^>]*class="applicant"/g)].map((m) => m[1]), deprioritised);
    // The reviewers' own flags are where they were, under their own heading, apart from the admins'.
    assert.match(plain, /Applicant Stage Reviews Score Leans Flags Notes Decision Flag Admins only/);
    assert.ok(plain.includes("Flagged · "));
  });

  test("after a read that failed, an admin's All applications draws its words and Try again, and nothing else of the column", async () => {
    const { all, marks, AllApplications } = await screens();
    const props = { paths: PATHS, initial: all, admin: true, flags: { roundId: TERM, programmeId: INTAKE }, filters: NO_FILTER, onFilters: () => {} };
    const byUid = new Map(marks.marks.map((mark) => [mark.uid, mark]));
    const failed = "We couldn’t record that you opened the list, so it stays closed. Try again.";
    // Whether or not an older answer is still held, and with a filter chosen: every row, and no pill, filter, number or strip.
    for (const values of [{ [ALL_STATE.problem]: failed }, { [ALL_STATE.marks]: byUid, [ALL_STATE.notOffered]: marks.notOffered, [ALL_STATE.problem]: failed, [ALL_STATE.kept]: byUid, [ALL_STATE.only]: "prioritise" }]) {
      const html = drawWith(values, createElement(AllApplications, props));
      const plain = text(html);
      assert.ok(plain.includes(`${failed} Try again`), "the problem and Try again are not drawn");
      assert.doesNotMatch(plain, /Prioritised|Deprioritised|Prioritise|haven’t been offered|Open the first/);
      assert.deepEqual([...html.matchAll(/href="[^"]*\/applications\/([^"]+)"[^>]*class="applicant"/g)].map((m) => m[1]), all.rows.map((row) => row.uid));
    }
  });

  test("while the column is asked again, a filter that is on keeps the rows the last answer gave it, and draws no number", async () => {
    const { all, marks, AllApplications } = await screens();
    const props = { paths: PATHS, initial: all, admin: true, flags: { roundId: TERM, programmeId: INTAKE }, filters: NO_FILTER, onFilters: () => {} };
    const byUid = new Map(marks.marks.map((mark) => [mark.uid, mark]));
    const prioritised = all.rows.map((row) => row.uid).filter((uid) => byUid.get(uid)?.kinds.includes("prioritise"));
    const html = drawWith({ [ALL_STATE.kept]: byUid, [ALL_STATE.only]: "prioritise" }, createElement(AllApplications, props));
    assert.deepEqual([...html.matchAll(/href="[^"]*\/applications\/([^"]+)"[^>]*class="applicant"/g)].map((m) => m[1]), prioritised);
    assert.doesNotMatch(text(html), /Prioritised|Deprioritised|Prioritise|haven’t been offered|Open the first/);
  });

  test("the column is asked once the list is drawn, asked again each time it is fetched again, and an older answer never lands", async (t) => {
    // The read made to fail logs why, as the route does in production.
    t.mock.method(console, "error", () => {});
    const harness = hooks();
    const { useApplicationsFlags } = await harness.load("features/admin/flags/CourseFlags.tsx");
    const draw = (course, listDrawn) => harness.draw(() => useApplicationsFlags(course, listDrawn));
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    const realFetch = globalThis.fetch;
    let asked = 0;
    globalThis.fetch = async () => {
      asked += 1;
      const answer = await applications("zach");
      return json(answer.body, answer.status);
    };
    try {
      reset(seed());
      await decideAll();
      const course = { roundId: TERM, programmeId: INTAKE };
      // Nothing is asked before the list is drawn; once it is, one asking, and nothing is held until it answers.
      let state = draw(course, false);
      assert.equal(asked, 0);
      state = draw(course, true);
      assert.equal(asked, 1);
      assert.deepEqual([state.marks, state.notOffered, state.problem], [null, null, null]);
      await harness.settle();
      state = draw(course, true);
      assert.equal(state.marks.size, 6);
      assert.equal(state.notOffered.first, "ines");
      // Drawn again over the same list: no second asking.
      state = draw(course, true);
      assert.equal(asked, 1);
      // The list fetched again: what was held is put away at once, and the column is asked again, a second opening.
      const again = state.redraw();
      state = draw(course, true);
      assert.deepEqual([state.marks, state.notOffered, state.problem], [null, null, null]);
      // Meanwhile the last answer's marks are kept apart, for a filter that is on.
      assert.equal(state.kept.size, 6);
      await again;
      state = draw(course, true);
      assert.equal(asked, 2);
      assert.equal(state.marks.size, 6);
      assert.deepEqual(listOpenings().map((row) => row.where), ["applications", "applications"]);
      // A read that fails: nothing of the column is held but its words.
      logFails();
      await state.draw();
      state = draw(course, true);
      assert.deepEqual([state.marks, state.notOffered, state.problem], [null, null, "We couldn’t record that you opened the list, so it stays closed. Try again."]);
      assert.equal(state.kept, null, "a read that failed keeps the last answer for a filter");
      // Two askings whose answers come back the other way round: the older one is dropped.
      const held = [];
      globalThis.fetch = () => new Promise((resolve) => held.push(resolve));
      const older = state.draw();
      const newer = state.redraw();
      held[1](json({ marks: [{ uid: "bea", kinds: ["record"] }], notOffered: null }));
      await newer;
      held[0](json({ marks: [{ uid: "cora", kinds: ["prioritise"] }], notOffered: null }));
      await older;
      state = draw(course, true);
      assert.deepEqual([[...state.marks.keys()], state.problem], [["bea"], null]);
      // Nothing is ever asked for a reader not handed the intake.
      const lead = hooks();
      let strayed = 0;
      globalThis.fetch = async () => {
        strayed += 1;
        throw new Error("asked");
      };
      const none = lead.draw(() => useApplicationsFlags(null, true));
      await none.redraw();
      await none.draw();
      assert.equal(strayed, 0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("All applications asks the column again each time its list is fetched again", () => {
    const source = readFileSync(join(SRC, "features", "applications", "intakeReview", "AllApplications.tsx"), "utf8");
    const from = source.indexOf("const fetchNow = useCallback(");
    const fetchNow = source.slice(from, source.indexOf("useEffect(() => {", from));
    assert.ok(from > -1 && fetchNow.indexOf("setView(") > -1, "All applications no longer fetches its list");
    assert.ok(fetchNow.indexOf("setView(") < fetchNow.indexOf("void redraw();"), "a list fetched again does not ask its column again");
    assert.match(source, /const adminFlags = useApplicationsFlags\(flags \?\? null, view !== null\);/);
  });

  test("the People tab: no column for the lead; for an admin the kinds alone, drawn from the answer", async () => {
    reset(seed());
    const tab = await hub.loadHubProgrammePeople(world.db, sessionOf("zach"), TERM, INTAKE);
    const answer = (await people("zach")).body;
    const ProgrammePeople = (await loadScreen("features/applications/people/ProgrammePeople.tsx")).default;
    const plain = renderToStaticMarkup(createElement(ProgrammePeople, { view: tab.view }));
    // Even with an answer preset where an admin's would be, nothing is drawn for somebody not handed the column.
    const preset = drawWith({ 0: new Map(answer.marks.map((mark) => [mark.uid, mark])) }, createElement(ProgrammePeople, { view: tab.view }));
    assert.doesNotMatch(plain, NEW_WORDS);
    assert.equal(preset, plain);
    const admin = drawWith({ 0: new Map(answer.marks.map((mark) => [mark.uid, mark])) }, createElement(ProgrammePeople, { view: tab.view, flags: { forNextTime: false, self: "zach" } }));
    assert.match(text(admin), /Flag Admins only/);
    for (const mark of answer.marks) for (const kind of mark.kinds) assert.ok(admin.includes({ prioritise: "Prioritise", deprioritise: "Deprioritise", record: "For the record" }[kind]));
    assert.doesNotMatch(admin, /zq1100|zq2200|Open the first|Prioritised/, "the People column says more than the kinds");
    assert.equal((admin.match(/<th /g) ?? []).length, (plain.match(/<th /g) ?? []).length + 1);
    // While the course runs: no tick and no "For next time".
    assert.doesNotMatch(admin, /type="checkbox"|For next time/);
  });

  test("once over: \"For next time\", a tick on each row but the admin's own, and the bar for the people ticked", async () => {
    reset(seed());
    const tab = await hub.loadHubProgrammePeople(world.db, sessionOf("zach"), TERM, INTAKE);
    const marks = new Map((await people("zach")).body.marks.map((mark) => [mark.uid, mark]));
    const ProgrammePeople = (await loadScreen("features/applications/people/ProgrammePeople.tsx")).default;
    const flags = { forNextTime: true, self: "zach" };
    // The People tab's own state, as drawn: [marks, notOffered, problem, kept, chosen, flagged, ...].
    const html = drawWith({ 0: marks }, createElement(ProgrammePeople, { view: tab.view, flags }));
    assert.match(text(html), /For next time Admins only/);
    const ticks = [...html.matchAll(/<input type="checkbox"[^>]*aria-label="Choose ([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ticks, tab.view.rows.filter((row) => row.uid !== "zach").map((row) => row.name));
    assert.ok(!html.includes("people chosen"), "the bar is drawn with nobody ticked");
    const chosen = tab.view.rows.filter((row) => row.uid !== "zach").map((row) => row.uid);
    const ticked = drawWith({ 0: marks, 4: chosen }, createElement(ProgrammePeople, { view: tab.view, flags }));
    assert.match(text(ticked), new RegExp(`${chosen.length} people chosen`));
    assert.match(text(ticked), /Nobody is emailed\. Each flag is about this course\./);
    // For a lead, and for an admin while the course runs, nothing of it, whatever is preset.
    for (const props of [{ view: tab.view }, { view: tab.view, flags: { forNextTime: false, self: "zach" } }]) {
      const none = drawWith({ 0: marks, 4: chosen }, createElement(ProgrammePeople, props));
      assert.doesNotMatch(none, /type="checkbox"|people chosen|For next time/);
    }
  });
});

// ---------------------------------------------------------------------------
// "For next time": several people of a finished course flagged at once
// ---------------------------------------------------------------------------
describe("8. for next time, on a course that is over", () => {
  /** A day to look again, well inside the five years a flag allows, from the real clock the route reads. */
  const DAY_AHEAD = new Date(Date.now() + 120 * DAY).toISOString().slice(0, 10);
  const REASON = "Came to every session and helped the others with the reading.";
  const several = (who, body, params = P, extra = {}) => call(who, severalRoute.POST, params, { body, ...extra });
  const body = (uids, over = {}) => ({ uids, kind: "prioritise", reason: REASON, lookAgainOn: DAY_AHEAD, ...over });

  /** Spring's intake with its course over by the run's own record (marked completed), or still running. */
  function overSeed({ status = "completed", flags = false, extra = {} } = {}) {
    const base = seed({ flags });
    base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status, startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
    return { ...base, ...extra };
  }
  const flagsOf = (uid) => world.db.read(flagPath(uid));
  const writtenFlags = () => world.db.paths().filter((path) => path.startsWith("memberConductFlags/")).sort();

  test("an intake's tab is \"For next time\" once over, by the run's own record, and a Flag column while it runs", async () => {
    reset(overSeed());
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE), { forNextTime: true });
    reset(overSeed({ status: "running" }));
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE), { forNextTime: false });
    for (const who of ["tess", "lloyd", "yusuf"]) assert.equal(await columns.peopleFlagColumn(world.db, sessionOf(who), TERM, INTAKE), null, who);
  });

  test("an admin flags the people chosen, each about this course, and is answered counts alone", async () => {
    reset(overSeed());
    const answer = await several("zach", body(["bea", "cora"]));
    assert.deepEqual([answer.status, answer.body], [200, { ok: true, added: 2, notAdded: 0 }]);
    // What a flag about this course keeps, worded as the form's choices word it.
    const choices = (await call("zach", choicesRoute.GET, {})).body;
    const course = choices.courses.find((each) => each.termId === TERM && each.intakeId === INTAKE);
    for (const uid of ["bea", "cora"]) {
      const [entry, ...rest] = flagsOf(uid).entries;
      assert.deepEqual(rest, []);
      assert.deepEqual(entry.about, { kind: "course", courseId: course.courseId, runId: course.runId, termId: TERM, intakeId: INTAKE, label: course.label });
      assert.deepEqual([entry.kind, entry.reason, entry.lookAgainOn, entry.setByUid, entry.setByName], ["prioritise", REASON, DAY_AHEAD, "zach", "Zach Levin"]);
    }
    // Adding records no opening, and the people not chosen are untouched.
    assert.deepEqual(openings(), []);
    assert.deepEqual(writtenFlags(), [flagPath("bea"), flagPath("cora")]);
  });

  test("each person is their own transaction, on their own record", async () => {
    reset(overSeed());
    const real = world.db.runTransaction.bind(world.db);
    let transactions = 0;
    world.db.runTransaction = (fn) => {
      transactions += 1;
      return real(fn);
    };
    assert.deepEqual((await several("zach", body(["bea", "ines", "cora"]))).body, { ok: true, added: 3, notAdded: 0 });
    assert.equal(transactions, 3);
  });

  test("fifty is the most; none, more, a repeat and anything not an id are refused, and nothing is written", async () => {
    reset(overSeed());
    const made = Array.from({ length: 47 }, (_, at) => `made-up-person-${at}`);
    for (const [uids, why] of [[[], "none"], [[...made, "bea", "ines", "cora", "zz-one-more"], "fifty-one"], [["bea", "bea"], "a repeat"], [["bea", 7], "not an id"], ["bea", "not a list"]]) {
      const answer = await several("zach", body(uids));
      assert.deepEqual([answer.status, answer.body], [400, { error: "Choose between 1 and 50 people." }], why);
    }
    assert.deepEqual(writtenFlags(), []);
    // Fifty: the three the tab lists are flagged; the made-up ids are not, and nothing of theirs is read or recorded.
    const fifty = await several("zach", body(["bea", "ines", "cora", ...made]));
    assert.deepEqual(fifty.body, { ok: true, added: 3, notAdded: 47 });
    assert.deepEqual(writtenFlags(), [flagPath("bea"), flagPath("cora"), flagPath("ines")]);
    assert.deepEqual(openings(), []);
  });

  test("never the admin's own account, whoever else is chosen; nothing is written", async () => {
    reset(overSeed());
    const answer = await several("zach", body(["bea", "zach"]));
    assert.deepEqual([answer.status, answer.body], [400, { error: "You cannot flag your own account. Ask another admin." }]);
    assert.deepEqual(writtenFlags(), []);
  });

  test("somebody the tab does not list, or whose account is gone, is not flagged, and nothing is recorded", async () => {
    // Omar applied to the other intake; Ghost holds a seat on the run with no account behind it.
    reset(overSeed({ extra: { [`courseEnrolments/${RUN.agiSpring}__ghost`]: seat("ghost") } }));
    const answer = await several("zach", body(["omar", "nobody", "ghost", "bea"]));
    assert.deepEqual(answer.body, { ok: true, added: 1, notAdded: 3 });
    assert.deepEqual(writtenFlags(), [flagPath("bea")]);
    assert.deepEqual(openings(), []);
  });

  test("a record holding twenty is recorded as an opening of it before it is counted, and shut when that cannot be", async () => {
    const twenty = record("cora", ...Array.from({ length: 20 }, (_, at) => entry(`fullflag${String(at).padStart(4, "0")}`, "record")));
    reset(overSeed({ extra: { [flagPath("cora")]: twenty } }));
    const answer = await several("zach", body(["cora", "bea"]));
    assert.deepEqual(answer.body, { ok: true, added: 1, notAdded: 1 });
    assert.equal(flagsOf("cora").entries.length, 20);
    assert.deepEqual(
      openings().map((row) => ({ kind: row.kind, actorUid: row.actorUid, subjectUid: row.subjectUid, where: row.where })),
      [{ kind: "conduct-flag", actorUid: "zach", subjectUid: "cora", where: "record" }],
    );
    // When the opening cannot be recorded: nothing counted, the route's own failure, Cora's record untouched.
    reset(overSeed({ extra: { [flagPath("cora")]: twenty } }));
    const realCollection = world.db.collection.bind(world.db);
    world.db.collection = (name) =>
      name === "recordOpenings" ? { doc: () => ({ create: async () => { throw new Error("the record of openings refused the write"); } }) } : realCollection(name);
    const shut = await several("zach", body(["cora"]));
    assert.deepEqual([shut.status, shut.body], [500, { error: "Could not save the flags." }]);
    assert.equal(flagsOf("cora").entries.length, 20);
  });

  test("a course still running takes nobody at once: \"Not found\" before the body is read, and nothing is written", async () => {
    reset(overSeed({ status: "running" }));
    for (const sent of [body(["bea"]), { uids: "not even a list" }, undefined]) {
      assert.deepEqual(await several("zach", sent), { status: 404, body: { error: "Not found" } });
    }
    assert.deepEqual(writtenFlags(), []);
    assert.deepEqual(await several("zach", body(["bea"]), { roundId: TERM, programmeId: "no-such-intake" }), { status: 404, body: { error: "Not found" } });
  });

  test("every other caller is refused, and nothing is written or recorded", async () => {
    reset(overSeed());
    const REFUSED = { error: "Only an admin can read or change flags." };
    for (const [who, status, answer] of [[null, 401, { error: "Not signed in" }], ...["nobody", "bea", "lloyd", "tess", "nadia", "fola", "yusuf", "cole", ...HOLDERS].map((uid) => [uid, 403, REFUSED])]) {
      assert.deepEqual(await several(who, body(["bea"])), { status, body: answer }, String(who));
    }
    assert.equal((await several("zach", body(["bea"]), P, { viewAs: true })).status, 403);
    assert.deepEqual(writtenFlags(), []);
    assert.deepEqual(openings(), []);
  });

  test("a programme of a combined form takes it too once its course is over, and its tab is as it was while it runs", async () => {
    reset(autumnRunning(overSeed()));
    const params = { roundId: ROUND, programmeId: AGI };
    // Running: no column for anybody, the admin included; nothing to ask, nothing to press.
    assert.equal(await columns.peopleFlagColumn(world.db, sessionOf("zach"), ROUND, AGI), null);
    assert.deepEqual(await people("zach", params), { status: 404, body: { error: "Not found" } });
    assert.deepEqual(await several("zach", body(["bea"]), params), { status: 404, body: { error: "Not found" } });
    // Over by the run's own record: "For next time" for an admin, and nobody else.
    reset(overSeed({ extra: { [`courseRuns/${RUN.agi}`]: runDoc({ status: "completed" }) } }));
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), ROUND, AGI), { forNextTime: true });
    assert.equal(await columns.peopleFlagColumn(world.db, sessionOf("claudia"), ROUND, AGI), null);
    const listed = (await columns.peopleFlagList(world.db, sessionOf("zach"), ROUND, AGI)).uids;
    assert.ok(listed.length > 0, "the combined form's tab lists nobody here");
    const answer = await several("zach", body([listed[0]]), params);
    assert.deepEqual(answer.body, { ok: true, added: 1, notAdded: 0 });
    const [kept] = flagsOf(listed[0]).entries;
    assert.deepEqual([kept.about.kind, kept.about.termId, kept.about.intakeId], ["course", ROUND, AGI]);
    assert.equal((await people("zach", params)).status, 200);
  });

  test("the bar's words, exactly, with the two lines by the reason box", async () => {
    const { loadTs: loadBar } = createLoader({
      stubs: new Map([
        ["server-only", "export {};"],
        ["next/link", "export default ({ href, className, children }) => globalThis.__flagColumnsH('a', { href, className }, children);"],
        ...[...new Set([...readFileSync(join(SRC, "features", "admin", "flags", "ForNextTime.tsx"), "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)].map((m) => m[1]))].map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
        ...["./AdminsOnly.module.css", "./Button.module.css", "./Input.module.css", "./MayReadLine.module.css", "./SegmentedControl.module.css", "./FlagForm.module.css", "./Modal.module.css", "./Notice.module.css", "./OptionRow.module.css", "./ResponsiveSelect.module.css", "./Dropdown.module.css"].map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
      ]),
    });
    globalThis.__flagColumnsH = ReactModule.createElement;
    const Bar = (await loadBar(join("features", "admin", "flags", "ForNextTime.tsx"))).default;
    const flat = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
    const draw = (chosen) => renderToStaticMarkup(ReactModule.createElement(Bar, { roundId: TERM, programmeId: INTAKE, chosen, onClear: () => {}, onFlagged: () => {} }));
    const three = draw([{ uid: "a", firstName: "Bea" }, { uid: "b", firstName: "Ines" }, { uid: "c", firstName: "Cora" }]);
    const plain = flat(three);
    for (const words of ["3 people chosen", "Bea, Ines and Cora", "Clear", "Admins only", "Prioritise", "Deprioritise", "For the record", "One reason for all three", "Look again on", "Flag 3 people", "Nobody is emailed. Each flag is about this course."]) {
      assert.ok(plain.includes(words), `the bar lacks ${words}`);
    }
    // By the box: the line about personal data, and under it, exactly, the quiet line.
    assert.match(plain, /One reason for all three \S*.*This is personal data about named people, and they can ask to see it\. Leave out health information and allegations of crimes\. Write this as if the person may read it\./);
    const one = flat(draw([{ uid: "a", firstName: "Bea" }]));
    for (const words of ["1 person chosen", "Reason", "Flag 1 person", "This is personal data about a named person, and they can ask to see it. Leave out health information and allegations of crimes. Write this as if the person may read it."]) {
      assert.ok(one.includes(words), `the bar for one lacks ${words}`);
    }
    assert.equal(words.chosenNames(["A", "B", "C", "D", "E", "F"]), "A, B, C, D and 2 others");
    assert.equal(words.chosenNames(["A", "B", "C", "D", "E"]), "A, B, C, D and 1 other");
    assert.equal(words.reasonLabel(14), "One reason for all 14");
    assert.equal(words.flaggedWords(3, 0), "Flagged 3 people.");
    assert.equal(words.flaggedWords(1, 0), "Flagged 1 person.");
    assert.equal(words.flaggedWords(2, 1), "Flagged 2 of 3 people.");
  });

  // -------------------------------------------------------------------------
  // A press that stops part way, the bar past fifty, the limit, and what "over" means
  // -------------------------------------------------------------------------

  /** The first element of a drawn tree that `test` holds for, walking each element's children. */
  function find(node, test) {
    if (Array.isArray(node)) {
      for (const each of node) {
        const hit = find(each, test);
        if (hit) return hit;
      }
      return null;
    }
    if (!node || typeof node !== "object") return null;
    if (test(node)) return node;
    return find(node.props?.children, test);
  }

  /** The database refuses the `nth` transaction from here on, as one that will not take a write would; returns the mend. */
  function failTransaction(nth) {
    const real = world.db.runTransaction.bind(world.db);
    let count = 0;
    world.db.runTransaction = (fn) => {
      count += 1;
      return count === nth ? Promise.reject(new Error("the database would not take the write")) : real(fn);
    };
    return () => {
      world.db.runTransaction = real;
    };
  }

  /** The record of openings refuses a single opening, as a database that will not take it would. */
  function openingsFail() {
    const realCollection = world.db.collection.bind(world.db);
    world.db.collection = (name) =>
      name === "recordOpenings" ? { doc: () => ({ create: async () => { throw new Error("the record of openings refused the write"); } }) } : realCollection(name);
  }

  const twenty = (uid) => record(uid, ...Array.from({ length: 20 }, (_, at) => entry(`fullflag${String(at).padStart(4, "0")}`, "record")));
  const json = (answer) => new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } });

  /** The bar's own call, its request answered by the real route as `who`, with the route's answer as it gave it. */
  async function pressAs(who, uids) {
    const calls = await loadTs(join("features", "admin", "flags", "flagCalls.ts"));
    const realFetch = globalThis.fetch;
    let raw = null;
    globalThis.fetch = async (_url, init) => {
      raw = await several(who, JSON.parse(init.body));
      return json(raw);
    };
    try {
      const outcome = await calls.flagSeveral(TERM, INTAKE, { uids, kind: "prioritise", reason: REASON, lookAgainOn: DAY_AHEAD });
      return { raw, outcome };
    } finally {
      globalThis.fetch = realFetch;
    }
  }

  test("a press whose second write fails: the first holds one flag, the answer says 1, and a second press of the rest doubles nobody", async (t) => {
    t.mock.method(console, "error", () => {});
    reset(overSeed());
    const mend = failTransaction(2);
    const first = await pressAs("rowan", ["bea", "ines", "cora"]);
    mend();
    assert.deepEqual([first.raw.status, first.raw.body], [500, { error: "This stopped part way.", done: 1 }]);
    assert.deepEqual(writtenFlags(), [flagPath("bea")]);
    assert.equal(flagsOf("bea").entries.length, 1);
    // What the bar is handed: the first, to untick, and what it says.
    assert.deepEqual(first.outcome, { ok: false, done: ["bea"], problem: "This stopped part way. The first person is done and no longer ticked. Press again for the rest." });
    // The two still ticked, pressed again: each of them flagged once, and the first nothing more.
    const second = await pressAs("rowan", ["ines", "cora"]);
    assert.deepEqual([second.raw.status, second.outcome], [200, { ok: true, added: 2, notAdded: 0 }]);
    for (const uid of ["bea", "ines", "cora"]) assert.equal(flagsOf(uid).entries.length, 1, uid);
  });

  test("a full record met third whose opening cannot be recorded: the two before it are done, and it is untouched", async () => {
    reset(overSeed({ extra: { [flagPath("cora")]: twenty("cora") } }));
    openingsFail();
    const { raw, outcome } = await pressAs("rowan", ["bea", "ines", "cora"]);
    assert.deepEqual([raw.status, raw.body], [500, { error: "This stopped part way.", done: 2 }]);
    assert.deepEqual(outcome, { ok: false, done: ["bea", "ines"], problem: "This stopped part way. The first two are done and no longer ticked. Press again for the rest." });
    assert.deepEqual([flagsOf("bea").entries.length, flagsOf("ines").entries.length, flagsOf("cora").entries.length], [1, 1, 20]);
  });

  test("stopped before anybody was dealt with: the answer is the failure alone, and nobody is unticked", async (t) => {
    t.mock.method(console, "error", () => {});
    reset(overSeed());
    const mend = failTransaction(1);
    const { raw, outcome } = await pressAs("rowan", ["bea", "ines"]);
    mend();
    assert.deepEqual([raw.status, raw.body], [500, { error: "Could not save the flags." }]);
    assert.deepEqual(outcome, { ok: false, done: [], problem: "Could not save the flags." });
    assert.deepEqual(writtenFlags(), []);
  });

  test("the bar after a press that stopped part way: it unticks those done, keeps the kind and the reason as typed, and says so", async (t) => {
    t.mock.method(console, "error", () => {});
    reset(overSeed());
    const harness = hooks();
    const Bar = (await harness.load("features/admin/flags/ForNextTime.tsx")).default;
    let chosen = [{ uid: "bea", firstName: "Bea" }, { uid: "ines", firstName: "Ines" }, { uid: "cora", firstName: "Cora" }];
    const stopped = [];
    const flagged = [];
    const props = () => ({
      roundId: TERM,
      programmeId: INTAKE,
      chosen,
      onClear: () => {},
      onFlagged: (added, notAdded) => flagged.push([added, notAdded]),
      onStopped: (done) => {
        stopped.push(done);
        chosen = chosen.filter((person) => !done.includes(person.uid));
      },
    });
    const kinds = (tree) => find(tree, (el) => el.props?.ariaLabel === "What the flags say");
    const box = (tree) => find(tree, (el) => typeof el.props?.id === "string" && el.props.id.endsWith("-reason"));
    const button = (tree, words) => find(tree, (el) => el.props?.children === words);
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => json(String(url).endsWith("/choices") ? await call("rowan", choicesRoute.GET, {}) : await several("rowan", JSON.parse(init.body)));
    try {
      harness.draw(() => Bar(props()));
      await harness.settle();
      // A kind and a reason through the bar's own controls; the day is the choices route's.
      kinds(harness.draw(() => Bar(props()))).props.onChange("prioritise");
      box(harness.draw(() => Bar(props()))).props.onChange({ target: { value: REASON } });
      const mend = failTransaction(2);
      button(harness.draw(() => Bar(props())), "Flag 3 people").props.onClick();
      await harness.settle();
      mend();
      assert.deepEqual([stopped, flagged], [[["bea"]], []]);
      // Drawn again with the two still ticked: the kind and the reason as typed, the sentence, and the button for two.
      let tree = harness.draw(() => Bar(props()));
      assert.equal(kinds(tree).props.value, "prioritise");
      assert.equal(box(tree).props.value, REASON);
      assert.ok(find(tree, (el) => el.props?.role === "alert" && el.props.children === "This stopped part way. The first person is done and no longer ticked. Press again for the rest."));
      // Pressed again: the two flagged once each, and the first nothing more.
      button(tree, "Flag 2 people").props.onClick();
      await harness.settle();
      assert.deepEqual(flagged, [[2, 0]]);
      for (const uid of ["bea", "ines", "cora"]) assert.equal(flagsOf(uid).entries.length, 1, uid);
      tree = harness.draw(() => Bar(props()));
      assert.deepEqual([kinds(tree).props.value, box(tree).props.value], ["", ""]);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("past fifty ticks the bar's button is shut, with the route's own sentence beside it", async () => {
    const harness = hooks();
    const Bar = (await harness.load("features/admin/flags/ForNextTime.tsx")).default;
    const chosen = (n) => Array.from({ length: n }, (_, at) => ({ uid: `person-${at}`, firstName: `Person ${at}` }));
    const draw = (n) => harness.draw(() => Bar({ roundId: TERM, programmeId: INTAKE, chosen: chosen(n), onClear: () => {}, onFlagged: () => {}, onStopped: () => {} }));
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => json({ status: 200, body: { courses: [], events: [], lookAgainOn: DAY_AHEAD } });
    try {
      const fifty = draw(50);
      assert.equal(find(fifty, (el) => el.props?.children === "Flag 50 people").props.disabled, false);
      assert.equal(find(fifty, (el) => el.props?.children === words.CHOOSE_PEOPLE), null);
      const more = draw(51);
      const press = find(more, (el) => el.props?.children === "Flag 51 people");
      const line = find(more, (el) => el.props?.children === "Choose between 1 and 50 people.");
      assert.equal(press.props.disabled, true);
      assert.ok(line, "the route's sentence is not beside the button");
      assert.equal(press.props["aria-describedby"], line.props.id);
      await harness.settle();
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.deepEqual([words.SEVERAL_MOST, words.CHOOSE_PEOPLE], [50, "Choose between 1 and 50 people."]);
  });

  test("the limit on presses is asked before the course is read: past it, a course still running and a made-up one are refused alike", async () => {
    CAST.wren = session("wren", "admin", false, "Wren Okafor");
    const withWren = (seeded) => ({ ...seeded, "users/wren": userDoc(CAST.wren) });
    reset(withWren(overSeed()));
    for (let at = 0; at < 30; at += 1) assert.equal((await several("wren", { uids: "not a list" })).status, 400);
    const asked = [];
    const realCollection = world.db.collection.bind(world.db);
    world.db.collection = (name) => {
      asked.push(name);
      return realCollection(name);
    };
    const TOO_MANY = { status: 429, body: { error: "Too many attempts. Please wait a few minutes and try again." } };
    assert.deepEqual(await several("wren", body(["bea"])), TOO_MANY);
    assert.deepEqual(await several("wren", body(["bea"]), { roundId: TERM, programmeId: "no-such-intake" }), TOO_MANY);
    assert.deepEqual(asked, [], "something was read before the limit");
    reset(withWren(overSeed({ status: "running" })));
    assert.deepEqual(await several("wren", body(["bea"])), TOO_MANY);
    // An id that cannot name a document is still "Not found" first, and another admin's presses are their own.
    assert.deepEqual(await several("wren", body(["bea"]), { roundId: TERM, programmeId: "__reserved__" }), { status: 404, body: { error: "Not found" } });
    assert.deepEqual(await several("rowan", body(["bea"])), { status: 404, body: { error: "Not found" } });
    assert.deepEqual(writtenFlags(), []);
  });

  test("over is the run's own ending: a programme closed while its run still meets, and a cancelled run, are not over", async () => {
    // A combined form's programme closed on its form while its run still meets: its sessions are years ahead.
    const closed = overSeed({ extra: { [`courseRuns/${RUN.agi}`]: runDoc({ status: "running", startDate: "2098-10-26" }) } });
    const roundPath = `admissionRounds/${ROUND}`;
    closed[roundPath] = { ...closed[roundPath], programmes: { ...closed[roundPath].programmes, [AGI]: { ...closed[roundPath].programmes[AGI], closed: true } } };
    reset(closed);
    const params = { roundId: ROUND, programmeId: AGI };
    assert.equal(await columns.peopleFlagColumn(world.db, sessionOf("zach"), ROUND, AGI), null);
    assert.deepEqual(await people("rowan", params), { status: 404, body: { error: "Not found" } });
    for (const sent of [body(["bea"]), { uids: "not even a list" }]) assert.deepEqual(await several("rowan", sent, params), { status: 404, body: { error: "Not found" } });
    // A cancelled run, its sessions past: an intake keeps its Flag column and takes nobody at once; a combined form draws nothing.
    reset(overSeed({ status: "cancelled" }));
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE), { forNextTime: false });
    assert.deepEqual(await several("rowan", body(["bea"])), { status: 404, body: { error: "Not found" } });
    reset(overSeed({ extra: { [`courseRuns/${RUN.agi}`]: runDoc({ status: "cancelled" }) } }));
    assert.equal(await columns.peopleFlagColumn(world.db, sessionOf("zach"), ROUND, AGI), null);
    assert.deepEqual(writtenFlags(), []);
  });

  test("over is the run's own ending: marked completed, or past its last dated session, and never a run that cannot be dated", async () => {
    // Autumn's run as the form's world holds it: not marked completed, its groups meeting from late October 2026.
    reset(overSeed());
    assert.equal(await columns.peopleFlagColumn(world.db, sessionOf("zach"), ROUND, AGI, new Date("2026-10-28T12:00:00Z")), null);
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), ROUND, AGI, new Date("2027-03-01T12:00:00Z")), { forNextTime: true });
    // By today's date its last session has passed, so the route takes several.
    const listed = (await columns.peopleFlagList(world.db, sessionOf("rowan"), ROUND, AGI)).uids;
    assert.deepEqual((await several("rowan", body([listed[0]]), { roundId: ROUND, programmeId: AGI })).body, { ok: true, added: 1, notAdded: 0 });
    // An intake whose run is marked completed, and one whose run's last dated session has passed.
    reset(overSeed());
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE), { forNextTime: true });
    reset(overSeed({ status: "running", extra: { "courseGroups/afc-group-one": groupDoc({ runId: RUN.agiSpring, name: "Group one", facilitatorUids: ["fola"] }) } }));
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE, new Date("2027-01-01T12:00:00Z")), { forNextTime: false });
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE, new Date("2027-06-01T12:00:00Z")), { forNextTime: true });
    // A run still running with no session that can be dated has not finished, whatever the day.
    reset(overSeed({ status: "running" }));
    assert.deepEqual(await columns.peopleFlagColumn(world.db, sessionOf("zach"), TERM, INTAKE, new Date("2099-12-01T12:00:00Z")), { forNextTime: false });
  });

  test("the People tab hands the bar's stop back as unticking exactly those done, and reads the column again", () => {
    const source = readFileSync(join(SRC, "features", "applications", "people", "ProgrammePeople.tsx"), "utf8");
    const at = source.indexOf("onStopped={(done) => {");
    assert.ok(at > -1, "the People tab hands the bar no way to say it stopped");
    const handler = source.slice(at, source.indexOf("}}", at));
    assert.match(handler, /setChosen\(\(was\) => was\.filter\(\(uid\) => !done\.includes\(uid\)\)\);/);
    assert.match(handler, /void adminFlags\.draw\(\);/);
  });
});
