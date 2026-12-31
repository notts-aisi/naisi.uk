/**
 * A REGISTER ON AN INTAKE'S COURSE, SAVED ONE LINE AT A TIME: the six answers
 * and what each stores, how late beside Late alone, the note on a line and
 * who reads it, "Held online for everybody", "Everyone else is here",
 * one save a line in order, Finish waiting for every line, and corrections
 * that carry how late. And a register of the older combined form, untouched.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: the AGI Strategy intake of
 * Spring 2027 names the Spring run, Tess leads it, Lloyd reviews it, Nadia
 * leads the term's other intake. Spring Tuesdays (Fern facilitates; Mo and
 * Gwen told) meets at 6pm on Tue 9 Feb 2027; Spring Thursdays (Kai) at 6pm
 * on Thu 11 Feb. Autumn's AGI Strategy run, named by a combined form, sits
 * beside it with Claudia as its lead.
 *
 * Held, as each reader: a facilitator of the group, a second facilitator, a
 * facilitator of another group, somebody given the session, the course's
 * lead, the lead of another intake, an Autumn lead, a reviewer, a run's track
 * lead, a member, signed out, an admin and a view-as session.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { INTAKE, RUN, SPRING, TERM, THURSDAYS, TUESDAYS, fourMoreStates, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { B, makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";

/** Mon 8 Feb 2027, noon in London. */
const MONDAY = new Date("2027-02-08T12:00:00Z");
/** Tue 9 Feb 2027, 7:30pm: Spring Tuesdays' first session, half an hour before it ends. */
const DURING_TUESDAY = new Date("2027-02-09T19:30:00Z");
/** Wed 10 Feb 2027, 10am. */
const WEDNESDAY = new Date("2027-02-10T10:00:00Z");

mock.timers.enable({ apis: ["Date"], now: MONDAY });

const FIRESTORE =
  FIELD_VALUE_STUB.replace(
    "export class Timestamp {}",
    "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }",
  ) + " export class FieldPath extends String { constructor(...segments) { super(segments.join('.')); } }";

const w = await makeWeeksTabWorld("__registerLine", [["firebase-admin/firestore", FIRESTORE]]);
const { world, call, courseRoute, loadTs } = w;

const R = {
  line: await courseRoute("groups", "[groupId]", "attendance", "line"),
  register: await courseRoute("groups", "[groupId]", "attendance"),
  push: await courseRoute("groups", "[groupId]", "attendance", "push"),
  correction: await courseRoute("groups", "[groupId]", "attendance", "requests"),
  approve: await courseRoute("requests", "[requestId]", "approve"),
  column: await courseRoute("groups", "[groupId]", "attendance", "column"),
};
const answers = await loadTs(join("lib", "courses", "registerLine", "answers.ts"));
const reading = await loadTs(join("lib", "courses", "registerLine", "reading.ts"));
const pageWords = await loadTs(join("lib", "courses", "registerCorrection", "pageWords.ts"));
const view = await loadTs(join("lib", "courses", "registerLine", "view.ts"));
const { normalizeCourseAttendance } = await loadTs(join("lib", "firestore", "courseAttendance.ts"));
const { intakeSettingsId } = await loadTs(join("lib", "applications", "intakes", "collections.ts"));

const at = (when) => mock.timers.setTime(new Date(when).getTime());
async function settle() {
  for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
}
const ask = (who, handler, params, { body, viewAs = false, query = "" } = {}) => call(who, handler, params, { body, course: true, viewAs, query });
const read = (path) => world.db.read(path);
const W1 = `courseAttendance/${SPRING}__${TUESDAYS}__w01`;

/**
 * CHANGED ON PURPOSE: a register on an intake's course is taken one line at a
 * time, and the older save refuses to TAKE one there. A register this suite
 * takes through the older save is one taken that way before the register on
 * an intake's course existed: the suite says so first (`markedByUid`), and
 * the older save then goes on exactly as it always did.
 */
function takenTheOlderWayBefore(path, uid) {
  if (world.db.read(path)) world.db.poke(path, { markedByUid: uid });
  else world.db.seed(path, { markedByUid: uid });
}
const line = (who, body, groupId = TUESDAYS) => ask(who, R.line.POST, { groupId }, { body: { sessionKey: "w01", ...body } });
const tap = (who, uid, answer, seen, lateBy) => line(who, { line: { uid, answer, seen, ...(lateBy ? { lateBy } : {}) } });
const getRegister = (who, groupId = TUESDAYS) => ask(who, R.register.GET, { groupId }, { query: "?week=1" });

function seed() {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = { ...s[`courseRuns/${SPRING}`], status: "applications-open", trackLeadUids: ["rhea"] };
  s["users/sana"] = account("sana", "Sana Whitlow");
  s["users/rhea"] = account("rhea", "Rhea Collins", "committee", true);
  // Jude was asked to accept Spring Tuesdays and has not answered.
  s["users/jude"] = account("jude", "Jude Marsh");
  s[`courseEnrolments/${SPRING}__jude`] = {
    ...s[`courseEnrolments/${SPRING}__mo`],
    uid: "jude",
    groupReplyBy: "2027-02-20",
  };
  return s;
}

beforeEach(() => {
  at(MONDAY);
  w.reset(seed());
});

// ---------------------------------------------------------------------------
// 1. The pure parts
// ---------------------------------------------------------------------------

describe("1. the six answers, what counts as set, and the order check", () => {
  test("each answer stores one of the five marks, online beside a coming one, and how late beside Late alone; and reads back as itself", () => {
    const table = [
      ["here", null, false, { mark: "present", online: false, lateBy: null }],
      ["here", null, true, { mark: "present", online: true, lateBy: null }],
      ["late", 30, false, { mark: "late", online: false, lateBy: 30 }],
      ["left-early", null, false, { mark: "left-early", online: false, lateBy: null }],
      ["online", null, false, { mark: "present", online: true, lateBy: null }],
      ["told-us", null, false, { mark: "excused", online: null, lateBy: null }],
      ["no-word", null, false, { mark: "absent", online: null, lateBy: null }],
    ];
    for (const [answer, lateBy, held, stored] of table) {
      assert.deepEqual(answers.storedOf(answer, lateBy, held), stored, answer);
      assert.equal(answers.answerOf(stored.mark, stored.online === true, held), answer, `${answer} reads back`);
    }
    assert.equal(answers.answerOf("present", true, true), "here", "held online for everybody, a present line is Here");
    assert.equal(answers.answerOf(null, false, false), null);
  });

  test("the register's reader keeps how late beside Late alone, the notes on lines and the kind; an older register reads as the first kind with none", () => {
    const doc = normalizeCourseAttendance("x", {
      shape: 2,
      records: { a: "late", b: "present" },
      lateBy: { a: 30, b: 15, c: 60 },
      lineNotes: { a: { text: " Came from a lab. ", byUid: "f", at: new Date() }, b: { text: "", byUid: "f", at: new Date() } },
      heldOnlineForAll: { byUid: "f", at: new Date() },
    });
    assert.deepEqual([doc.shape, doc.lateBy, Object.keys(doc.lineNotes), doc.lineNotes.a.text], [2, { a: 30 }, ["a"], "Came from a lab."]);
    assert.equal(doc.heldOnlineForAll.byUid, "f");
    const older = normalizeCourseAttendance("y", { records: { a: "late" } });
    assert.deepEqual([older.shape, older.lateBy, older.lineNotes, older.heldOnlineForAll], [1, {}, {}, null]);
  });

  test("a line with no mark counts as set when the person said they are joining online or runs the session; every other is not", () => {
    const base = { mark: null, online: false, toldUsAt: null, saidOnline: false, running: false };
    assert.deepEqual(reading.lineReading(base, false), { set: false, answer: null, counted: null });
    assert.deepEqual(reading.lineReading({ ...base, saidOnline: true }, false), { set: true, answer: "online", counted: "said-online" });
    assert.deepEqual(reading.lineReading({ ...base, running: true }, false), { set: true, answer: "here", counted: "running" });
    assert.deepEqual(reading.lineReading({ ...base, mark: "excused", toldUsAt: new Date() }, false), { set: true, answer: "told-us", counted: null });
    assert.deepEqual(reading.countedWrite({ ...base, saidOnline: true }, false), { mark: "present", online: true });
    const running = reading.runningUids({ rows: ["f1", "f2", "m"], facilitatorUids: ["f1", "f2", "f3"], facilitatorRecord: { f2: { state: "not-there" } }, cover: null });
    assert.deepEqual([...running], ["f1"], "a facilitator recorded not there runs nothing; one with no place is no row");
  });

  test("everyone else is here leaves a line already set and anybody at another group's session that week", () => {
    const rows = [
      { uid: "a", joinedWeekNumber: 1 },
      { uid: "b", joinedWeekNumber: 1 },
      { uid: "c", joinedWeekNumber: 1, inGroupWeeks: [{ fromWeek: 1, untilWeek: null }], awayAt: [{ weekNumber: 1 }] },
      { uid: "d", joinedWeekNumber: 2 },
    ];
    const register = { records: { a: "absent" }, online: {}, excusedInAdvance: {}, onlineSaid: { b: new Date() } };
    // Who is due is the one rule's answer, handed in: here, everybody but c, who is away.
    const dueHere = (uid) => uid !== "c";
    const lines = reading.everyoneElseLines({ rows, weekNumber: 1, dueHere, register, running: new Set(), heldOnlineForAll: false });
    assert.deepEqual([...lines], [["b", { mark: "present", online: true }]]);
  });

  test("a move's preview says the notes on the lines go with them on an intake's register alone; a clear's, and an older register's, say they stay", () => {
    const base = { weekNumber: 1, occurrence: 1, dateKey: "2031-05-06", moves: 2, clears: 2, to: { weekNumber: 2, occurrence: 1, dateKey: "2031-05-13" } };
    const staysOf = (preview) => pageWords.columnPreviewLines(preview, "A group").find((each) => each.label === "Stays").text;
    const older = "What people said in advance, and any notes on the register, stay with this week.";
    assert.equal(staysOf({ ...base, kind: "move", stays: { checkIn: false, reports: 0, notesWith: "w01" } }), older);
    assert.equal(staysOf({ ...base, kind: "clear", stays: { checkIn: false, reports: 0, notesWith: "w01", lineNotesMove: true } }), older);
    assert.equal(
      staysOf({ ...base, kind: "move", stays: { checkIn: true, reports: 0, notesWith: "w01", lineNotesMove: true } }),
      "What people said in advance stays with this week. So do its check-in: they don’t move. The notes on the lines you move go with them.",
    );
  });

  test("a save whose line moved on is caught, an approval's stamp as a reader who is not an admin sees it; how late goes with every mark but Late", () => {
    const stamp = { at: new Date("2027-02-09T18:05:00Z"), how: "facilitator" };
    assert.equal(reading.lineMovedOn(null, undefined, false), false);
    assert.equal(reading.lineMovedOn(null, stamp, false), true);
    assert.equal(reading.lineMovedOn(stamp.at.toISOString(), stamp, false), false);
    assert.equal(reading.lineMovedOn("", { ...stamp, how: "approval" }, false), false);
    const marksBefore = { a: "late", b: "late", c: "late", e: "absent" };
    assert.deepEqual(reading.lateByGoes([["a", "present"], ["b", "late"], ["c", null], ["d", "absent"]], { a: 15, b: 30, c: 60 }, marksBefore), ["a", "c"]);
    assert.deepEqual(reading.lateByGoes([["e", "late"]], { e: 30 }, marksBefore), ["e"], "an entry left beside another mark never becomes a new Late's");
  });
});

// ---------------------------------------------------------------------------
// 2. The route, as each reader
// ---------------------------------------------------------------------------

describe("2. who saves a line, and what it stores", () => {
  test("nobody outside the register's own readers saves anything; a view-as session saves nothing", async () => {
    at(DURING_TUESDAY);
    for (const who of ["mo", "kai", "lloyd", "nadia", "claudia", "nobody"]) {
      const refused = await tap(who, "mo", "here", null);
      assert.equal(refused.status, 403, who);
    }
    assert.equal((await tap(null, "mo", "here", null)).status, 401);
    const viewing = await ask("zach", R.line.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", line: { uid: "mo", answer: "here", seen: null } }, viewAs: true });
    assert.equal(viewing.status, 403, "a view-as session is refused");
    assert.equal(read(W1), undefined, "nothing was written");
  });

  test("the facilitator sets Late with how late; the register is stored as an intake's; Here afterwards takes how late away", async () => {
    at(DURING_TUESDAY);
    const late = await tap("fern", "mo", "late", null, 30);
    assert.equal(late.status, 200, JSON.stringify(late.body));
    assert.deepEqual(late.body.line, { uid: "mo", answer: "late", lateBy: 30, seen: DURING_TUESDAY.toISOString() });
    let doc = read(W1);
    assert.deepEqual([doc.shape, doc.records.mo, doc.lateBy.mo, doc.online.mo, doc.setBy.mo.how, doc.markedByUid], [2, "late", 30, false, "facilitator", "fern"]);
    const here = await tap("fern", "mo", "here", late.body.line.seen);
    assert.equal(here.status, 200, JSON.stringify(here.body));
    doc = read(W1);
    assert.equal(doc.records.mo, "present");
    assert.equal(Object.hasOwn(doc.lateBy, "mo"), false, "how late is kept beside Late alone");
    assert.equal((await tap("fern", "mo", "late", null)).status, 400, "Late with no how late is refused");
    assert.equal((await tap("fern", "mo", "here", here.body.line.seen, 15)).status, 400, "how late beside Here is refused");
  });

  test("a second tap that did not see the first is refused with the line as it is now, and nothing is written", async () => {
    at(DURING_TUESDAY);
    world.db.poke(`courseGroups/${TUESDAYS}`, { facilitatorUids: ["fern", "sana"] });
    const first = await tap("fern", "gwen", "no-word", null);
    assert.equal(first.status, 200);
    const before = JSON.stringify(read(W1));
    const stale = await tap("sana", "gwen", "here", null);
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error, "Gwen’s line changed since you opened it. It now says Not here: no word.");
    assert.deepEqual(stale.body.line, first.body.line);
    assert.equal(JSON.stringify(read(W1)), before, "nothing was written");
    const fresh = await tap("sana", "gwen", "told-us", first.body.line.seen);
    assert.equal(fresh.status, 200, "a second facilitator sets Not here: told us beforehand");
    assert.equal(read(W1).records.gwen, "excused");
  });

  test("somebody asked and not yet accepted is no line for a facilitator, and a line for the course's lead", async () => {
    at(DURING_TUESDAY);
    const refused = await tap("fern", "jude", "here", null);
    assert.deepEqual([refused.status, refused.body.error], [400, "That person isn’t on this register."], "the refusal names nobody");
    assert.equal(read(W1), undefined);
    const lead = await tap("tess", "jude", "here", null);
    assert.equal(lead.status, 200, JSON.stringify(lead.body));
    assert.equal(read(W1).records.jude, "present");
  });

  test("somebody given the session takes that session's lines and no other; the lead and an admin take any", async () => {
    await fourMoreStates({ world, call, courseRoute }, (ms) => mock.timers.setTime(ms));
    at(DURING_TUESDAY);
    const given = await tap("iris", "mo", "here", null);
    assert.equal(given.status, 200, JSON.stringify(given.body));
    const other = await ask("iris", R.line.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w02", line: { uid: "mo", answer: "here", seen: null } } });
    assert.equal(other.status, 403);
    assert.equal((await tap("zach", "gwen", "online", null)).status, 200);
    assert.equal(read(W1).online.gwen, true);
  });
});

describe("3. the note on a line, and who reads it", () => {
  test("written by the facilitator, read by the lead and an admin, never by a run's track lead; an empty note takes it away", async () => {
    at(DURING_TUESDAY);
    const noted = await line("fern", { lineNote: { uid: "mo", text: "Joined after the first discussion." } });
    assert.equal(noted.status, 200, JSON.stringify(noted.body));
    assert.equal(read(W1).lineNotes.mo.byUid, "fern");
    for (const who of ["tess", "zach", "fern"]) {
      const got = await getRegister(who);
      assert.equal(got.status, 200, who);
      assert.equal(got.body.lineNotes?.w01?.mo?.text, "Joined after the first discussion.", who);
    }
    const track = await getRegister("rhea");
    assert.equal(track.status, 200);
    assert.equal(Object.hasOwn(track.body, "lineNotes"), false, "a run's track lead is sent no note on a line");
    assert.equal((await line("rhea", { lineNote: { uid: "mo", text: "A note." } })).status, 403);
    assert.equal((await getRegister("kai")).status, 403, "a facilitator of another group reads nothing of this register");
    assert.equal((await line("fern", { lineNote: { uid: "mo", text: "x".repeat(501) } })).status, 400);
    const cleared = await line("fern", { lineNote: { uid: "mo", text: "  " } });
    assert.equal(cleared.status, 200);
    assert.equal(Object.hasOwn(read(W1).lineNotes, "mo"), false);
  });
});

describe("4. held online for everybody, and everyone else is here", () => {
  test("switched on, every coming line is online, and every one set after it; off, in the room", async () => {
    at(DURING_TUESDAY);
    await tap("fern", "mo", "here", null);
    assert.equal((await line("fern", { heldOnlineForAll: true })).status, 200);
    let doc = read(W1);
    assert.deepEqual([doc.online.mo, doc.heldOnlineForAll.byUid], [true, "fern"]);
    const left = await tap("fern", "gwen", "left-early", null);
    assert.equal(read(W1).online.gwen, true);
    const joined = await tap("fern", "gwen", "online", left.body.line.seen);
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(joined.body.line.answer, "here", "Joined online while held online for everybody is answered as what it is stored as: Here");
    assert.equal((await line("fern", { heldOnlineForAll: false })).status, 200);
    doc = read(W1);
    assert.deepEqual([doc.online.mo, doc.online.gwen, doc.heldOnlineForAll], [false, false, null]);
  });

  test("an intake that holds its sessions online starts its register held online for everybody", async () => {
    const path = `intakeSettings/${intakeSettingsId(TERM, INTAKE)}`;
    w.reset({ ...seed(), [path]: { ...(seed()[path] ?? {}), sessionsMode: "online" } });
    at(DURING_TUESDAY);
    const before = await getRegister("fern");
    assert.deepEqual(before.body.heldOnlineForAll, { w01: { at: null } }, "said before the first save");
    await tap("fern", "mo", "here", null);
    const doc = read(W1);
    assert.deepEqual([doc.online.mo, doc.heldOnlineForAll.byUid], [true, "fern"]);
  });

  test("everyone else is here sets the lines not set, and leaves somebody with a place at a later session that week, whose line says where", async () => {
    at(DURING_TUESDAY);
    world.db.poke(`courseEnrolments/${SPRING}__gwen`, { visits: [{ weekNumber: 1, groupId: THURSDAYS, arrangedByUid: "zach", arrangedAt: MONDAY }] });
    const got = await getRegister("fern");
    assert.equal(got.status, 200, JSON.stringify(got.body));
    assert.deepEqual(got.body.shape, { w01: 2 });
    assert.deepEqual(got.body.elsewhere, { w01: { gwen: { groupName: "Spring Thursdays", dateKey: "2027-02-11", went: false } } });
    const pressed = await line("fern", { everyoneElse: true });
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.equal(pressed.body.set, 1);
    const doc = read(W1);
    assert.deepEqual(doc.records, { mo: "present" });
  });
});

describe("5. Finish waits for every line, and writes the lines that count as set", () => {
  test("refused while a line is not set; after everyone else is here, finished, with the facilitator who holds a place counted here", async () => {
    const s = seed();
    w.reset({ ...s, [`courseEnrolments/${SPRING}__fern`]: { ...s[`courseEnrolments/${SPRING}__mo`], uid: "fern" } });
    at(DURING_TUESDAY);
    await tap("fern", "mo", "no-word", null);
    at(WEDNESDAY);
    const waiting = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(waiting.status, 409);
    assert.equal(waiting.body.error, "1 line to set.", "Gwen is not set; Fern runs it and counts as here");
    const got = await getRegister("fern");
    assert.deepEqual(got.body.running, { w01: ["fern"] });
    await tap("fern", "gwen", "here", null);
    const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    await settle();
    const doc = read(W1);
    assert.deepEqual(doc.records, { mo: "absent", gwen: "present", fern: "present" }, "the counted line is written at Finish");
    assert.ok(doc.pushedAt);
    assert.equal((await tap("fern", "mo", "here", null)).status, 409, "a finished register changes only by a correction");
  });

  test("a facilitator Finish records as not there is not counted as running it", async () => {
    const s = seed();
    w.reset({ ...s, [`courseEnrolments/${SPRING}__fern`]: { ...s[`courseEnrolments/${SPRING}__mo`], uid: "fern" } });
    world.db.poke(`courseGroups/${TUESDAYS}`, { facilitatorUids: ["fern", "sana"] });
    at(DURING_TUESDAY);
    await tap("sana", "mo", "here", null);
    await tap("sana", "gwen", "here", null);
    at(WEDNESDAY);
    const refused = await ask("sana", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, facilitatorsHere: ["sana"] } });
    assert.deepEqual([refused.status, refused.body.error], [409, "1 line to set."], "Fern, recorded not there, runs nothing and has a line to set");
    const finished = await ask("sana", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, facilitatorsHere: ["sana", "fern"] } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    await settle();
    assert.equal(read(W1).records.fern, "present", "ticked here, Fern is counted here");
  });

  test("everyone else is here, pressed by the person given the session, leaves the line of a facilitator recorded not there: it stays to set, the register counts it, and Finish waits for it", async () => {
    const s = seed();
    w.reset({ ...s, [`courseEnrolments/${SPRING}__fern`]: { ...s[`courseEnrolments/${SPRING}__mo`], uid: "fern" } });
    await fourMoreStates({ world, call, courseRoute }, (ms) => mock.timers.setTime(ms));
    at(DURING_TUESDAY);
    assert.equal(read(W1).facilitatorRecord.fern.state, "not-there", "giving the session recorded Fern not there");
    const pressed = await line("iris", { everyoneElse: true });
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    const doc = read(W1);
    assert.equal(Object.hasOwn(doc.records, "fern"), false, "Fern's own line is not set to Here");
    assert.deepEqual([doc.records.mo, doc.records.gwen], ["present", "present"]);
    const got = await getRegister("iris");
    assert.equal((got.body.running?.w01 ?? []).includes("fern"), false, "the register counts Fern's line as one to set");
    // Finished while the session is still theirs.
    const waiting = await ask("iris", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.deepEqual([waiting.status, waiting.body.error], [409, "1 line to set."]);
    await tap("iris", "fern", "no-word", null);
    const finished = await ask("iris", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    await settle();
  });

  test("everyone else is here, pressed by the lead on a register no facilitator has started, records the facilitator not there and leaves their line", async () => {
    const s = seed();
    w.reset({ ...s, [`courseEnrolments/${SPRING}__fern`]: { ...s[`courseEnrolments/${SPRING}__mo`], uid: "fern" } });
    at(DURING_TUESDAY);
    const pressed = await line("tess", { everyoneElse: true });
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    const doc = read(W1);
    assert.equal(doc.facilitatorRecord.fern.state, "not-there", "the press takes the register in Fern's place");
    assert.equal(Object.hasOwn(doc.records, "fern"), false, "and leaves Fern's own line to set");
    assert.equal(doc.records.mo, "present");
  });

  test("a register stored as neither kind whose every line counts as set is finished as an intake's, and stores its kind", async () => {
    at(MONDAY);
    // Both said on the site they are joining online; nobody has saved a line.
    world.db.seed(W1, { runId: SPRING, groupId: TUESDAYS, weekNumber: 1, occurrence: 1, onlineSaid: { mo: MONDAY, gwen: MONDAY } });
    at(WEDNESDAY);
    const got = await getRegister("fern");
    assert.deepEqual(got.body.shape, { w01: 2 }, "the register reads as an intake's, every line set");
    const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    await settle();
    const doc = read(W1);
    assert.deepEqual([doc.shape, doc.records, doc.online], [2, { mo: "present", gwen: "present" }, { mo: true, gwen: true }]);
    assert.ok(doc.pushedAt);
  });

  test("a register stored as neither kind with a line still to set is refused as one", async () => {
    world.db.seed(W1, { runId: SPRING, groupId: TUESDAYS, weekNumber: 1, occurrence: 1, onlineSaid: { mo: MONDAY } });
    at(WEDNESDAY);
    const waiting = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.deepEqual([waiting.status, waiting.body.error], [409, "1 line to set."]);
    assert.equal(read(W1).shape, undefined, "nothing was written");
  });

  test("a Finish refused for lines to set uses up none of the presses an hour allows", async () => {
    at(DURING_TUESDAY);
    await tap("fern", "mo", "here", null);
    at(WEDNESDAY);
    for (let press = 0; press < 10; press += 1) {
      const waiting = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
      assert.deepEqual([waiting.status, waiting.body.error], [409, "1 line to set."], `press ${press + 1}`);
    }
    await tap("fern", "gwen", "no-word", null);
    const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    await settle();
  });
});

describe("6. corrections carry how late", () => {
  async function finished() {
    at(DURING_TUESDAY);
    await tap("fern", "mo", "here", null);
    await tap("fern", "gwen", "no-word", null);
    at(WEDNESDAY);
    const done = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    await settle();
  }

  test("the lead corrects a line to Late with how late, and the history row says it", async () => {
    await finished();
    const corrected = await ask("tess", R.register.PATCH, { groupId: TUESDAYS }, {
      body: { weekNumber: 1, marks: [{ uid: "mo", status: "late", lateBy: 15 }], reason: "Mo signed in at a quarter past." },
    });
    assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
    assert.deepEqual([read(W1).records.mo, read(W1).lateBy.mo], ["late", 15]);
    const rows = world.db.paths().filter((path) => path.startsWith("courseAudit/")).map(read).filter((doc) => doc.kind === "attendance-edit");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].after.lateBy, 15);
    assert.match(rows[0].detail, /about 15 minutes/);
  });

  test("moving the lines to the session they belong to carries how late, the notes and held online for everybody, and keeps the register an intake's", async () => {
    at(DURING_TUESDAY);
    await tap("fern", "mo", "late", null, 30);
    await tap("fern", "gwen", "here", null);
    assert.equal((await line("fern", { lineNote: { uid: "mo", text: "Bus was late." } })).status, 200);
    assert.equal((await line("fern", { heldOnlineForAll: true })).status, 200);
    at(WEDNESDAY);
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } })).status, 200);
    await settle();
    // The Wednesday after the second Tuesday: both sessions have happened.
    at("2027-02-17T10:00:00Z");
    const preview = await ask("tess", R.column.POST, { groupId: TUESDAYS }, {
      body: { weekNumber: 1, kind: "move", to: { weekNumber: 2 }, reason: "These were taken on the wrong week.", preview: true },
    });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.preview.stays.lineNotesMove, true);
    const stays = pageWords.columnPreviewLines(preview.body.preview, "Spring Tuesdays").find((each) => each.label === "Stays");
    assert.equal(stays.text, "What people said in advance stays with this week. The notes on the lines you move go with them.", "the preview says where the notes go");
    const moved = await ask("tess", R.column.POST, { groupId: TUESDAYS }, {
      body: { weekNumber: 1, kind: "move", to: { weekNumber: 2 }, reason: "These were taken on the wrong week." },
    });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    await settle();
    const target = read(`courseAttendance/${SPRING}__${TUESDAYS}__w02`);
    assert.deepEqual(
      [target.shape, target.records.mo, target.lateBy.mo, target.lineNotes.mo.text, target.online.gwen, target.heldOnlineForAll.byUid],
      [2, "late", 30, "Bus was late.", true, "fern"],
    );
    const source = read(W1);
    assert.equal(source.shape, 2, "the register they left stays an intake's");
    for (const field of ["lateBy", "lineNotes"]) assert.equal(Object.hasOwn(source[field] ?? {}, "mo"), false, `${field} left the session they were on`);
    assert.equal(source.heldOnlineForAll, null);
    const got = await getRegister("tess");
    assert.deepEqual(got.body.lateBy, { w02: { mo: 30 } });
  });

  test("a move is refused, writing nothing, where a moved line and its line on the other session both hold a note; the preview says so", async () => {
    const W2 = `courseAttendance/${SPRING}__${TUESDAYS}__w02`;
    at(DURING_TUESDAY);
    await tap("fern", "mo", "here", null);
    await tap("fern", "gwen", "here", null);
    assert.equal((await line("fern", { lineNote: { uid: "mo", text: "Asked about the reading." } })).status, 200);
    const onTarget = await ask("fern", R.line.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w02", lineNote: { uid: "mo", text: "Will bring a laptop." } } });
    assert.equal(onTarget.status, 200, JSON.stringify(onTarget.body));
    at(WEDNESDAY);
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } })).status, 200);
    await settle();
    at("2027-02-17T10:00:00Z");
    const words = "1 of these lines already has a note on that session. Remove one of the two notes, then move them.";
    const listed = await ask("tess", R.column.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, kind: "move", reason: "These were taken on the wrong week.", preview: true } });
    assert.equal(listed.status, 200, JSON.stringify(listed.body));
    assert.deepEqual(
      listed.body.preview.targets.filter((each) => each.sessionKey === "w02").map((each) => [each.ok, each.why]),
      [[false, words]],
      "the preview says why that session cannot take them",
    );
    const before = JSON.stringify(w.everything());
    const refused = await ask("tess", R.column.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, kind: "move", to: { weekNumber: 2 }, reason: "These were taken on the wrong week." } });
    assert.deepEqual([refused.status, refused.body.error], [409, words]);
    assert.equal(JSON.stringify(w.everything()), before, "nothing was written");
    assert.equal(read(W2).lineNotes.mo.text, "Will bring a laptop.", "the note on that session stands");
  });

  test("a move keeps held online for everybody on the register it empties where the intake holds its sessions online", async () => {
    const path = `intakeSettings/${intakeSettingsId(TERM, INTAKE)}`;
    w.reset({ ...seed(), [path]: { ...(seed()[path] ?? {}), sessionsMode: "online" } });
    at(DURING_TUESDAY);
    await tap("fern", "mo", "here", null);
    await tap("fern", "gwen", "here", null);
    at(WEDNESDAY);
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } })).status, 200);
    await settle();
    at("2027-02-17T10:00:00Z");
    const moved = await ask("tess", R.column.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, kind: "move", to: { weekNumber: 2 }, reason: "These were taken on the wrong week." } });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    await settle();
    assert.equal(read(W1).heldOnlineForAll.byUid, "fern", "the emptied register still starts held online");
    assert.equal(read(`courseAttendance/${SPRING}__${TUESDAYS}__w02`).heldOnlineForAll.byUid, "fern");
  });

  test("how late never outlives its Late: the register's own save takes it away, a stale entry is never read back as a new Late's, and an older register keeps none", async () => {
    at(DURING_TUESDAY);
    await tap("fern", "mo", "late", null, 30);
    world.db.poke(W1, { records: { ...read(W1).records, gwen: "absent" }, lateBy: { ...read(W1).lateBy, gwen: 60 } });
    const saved = await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }, { uid: "gwen", status: "late" }] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(read(W1).lateBy ?? {}, {}, "Here took Mo's minutes away, and Gwen's Late took none from beside the absent mark");
    // A finished register's correction: the same.
    world.db.poke(W1, { lateBy: { gwen: 15 }, records: { mo: "absent", gwen: "late" } });
    await tap("fern", "mo", "here", read(W1).setBy.mo.at.toISOString());
    at(WEDNESDAY);
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } })).status, 200);
    await settle();
    world.db.poke(W1, { lateBy: { gwen: 15, mo: 60 } });
    const patched = await ask("tess", R.register.PATCH, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "late" }], reason: "Mo came in late after all." } });
    assert.equal(patched.status, 200, JSON.stringify(patched.body));
    assert.deepEqual([read(W1).records.mo, Object.hasOwn(read(W1).lateBy, "mo"), read(W1).lateBy.gwen], ["late", false, 15], "the entry left beside Here is taken away, not read back");
  });

  test("the older save never takes a register the older way on an intake's course, and stores nothing when it cannot tell", async () => {
    const { OLDER_SAVE_REFUSAL } = await loadTs(join("lib", "courses", "registerLine", "words.ts"));
    at(DURING_TUESDAY);
    const marks = { weekNumber: 1, marks: [{ uid: "mo", status: "present" }] };
    const refused = await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: marks });
    assert.deepEqual([refused.status, refused.body.error], [409, OLDER_SAVE_REFUSAL.intake]);
    assert.equal(OLDER_SAVE_REFUSAL.intake, "This wasn’t saved: this register is taken one line at a time now. Open that session from the group’s page to take it.", "true from both places the older grid is drawn");
    assert.equal(read(W1), undefined, "nothing is written: the session is not taken the older way");
    // Neither the terms nor the combined forms can be read: not known, so nothing is stored either.
    const collection = world.db.collection.bind(world.db);
    world.db.collection = (name) => {
      if ((name === "admissionRounds" || name === "applicationForms") && /runNamedByIntakeIfKnown/.test(new Error().stack ?? "")) throw new Error("unavailable");
      return collection(name);
    };
    let unknown;
    try {
      unknown = await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: marks });
    } finally {
      world.db.collection = collection;
    }
    assert.deepEqual([unknown.status, unknown.body.error], [503, OLDER_SAVE_REFUSAL.unknown]);
    assert.equal(read(W1), undefined);
    // The register taken the new way first: the older save goes on writing into it, as before.
    assert.equal((await tap("fern", "gwen", "here", null)).status, 200);
    assert.equal((await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: marks })).status, 200);
    assert.equal(read(W1).shape, 2);
  });

  test("on a register taken the older way, a correction with how late stores none", async () => {
    at(DURING_TUESDAY);
    takenTheOlderWayBefore(W1, "fern");
    assert.equal((await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }, { uid: "gwen", status: "present" }] } })).status, 200);
    at(WEDNESDAY);
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } })).status, 200);
    await settle();
    const patched = await ask("tess", R.register.PATCH, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "late", lateBy: 30 }], reason: "Mo came half an hour in." } });
    assert.equal(patched.status, 200, JSON.stringify(patched.body));
    assert.deepEqual([read(W1).shape, read(W1).records.mo, read(W1).lateBy], [undefined, "late", undefined]);
  });

  test("on a register taken the older way, an ask drops how late, as a correction does", async () => {
    at(DURING_TUESDAY);
    takenTheOlderWayBefore(W1, "fern");
    const marked = await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "late" }, { uid: "gwen", status: "present" }] } });
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
    at(WEDNESDAY);
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } })).status, 200);
    await settle();
    assert.equal(read(W1).shape, undefined, "taken the older way");
    const same = await ask("fern", R.correction.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, uid: "mo", to: { status: "late", lateBy: 30 }, reason: "Mo came half an hour in." } });
    assert.equal(same.status, 409, "Late to Late with minutes is the same line here, so it is no request");
    const asked = await ask("fern", R.correction.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, uid: "gwen", to: { status: "late", lateBy: 15 }, reason: "Gwen came at quarter past." } });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.deepEqual(read(`courseRequests/${asked.body.request.id}`).change.to, { mark: "late", online: false }, "stored with no minutes");
  });

  test("an approval and a correction treat Late with no minutes the same: the minutes it had are kept", async () => {
    await finished();
    const patched = await ask("tess", R.register.PATCH, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "late", lateBy: 30 }], reason: "Mo came half an hour in." } });
    assert.equal(patched.status, 200, JSON.stringify(patched.body));
    const asked = await ask("fern", R.correction.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, uid: "mo", to: { status: "late", online: true }, reason: "Mo joined on a laptop." } });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const approved = await ask("tess", R.approve.POST, { requestId: asked.body.request.id }, { body: {} });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.deepEqual([read(W1).records.mo, read(W1).online.mo, read(W1).lateBy.mo], ["late", true, 30], "the approval kept the minutes, as a correction would");
  });

  test("a facilitator asks for Late with how late, and the lead's approval writes it", async () => {
    await finished();
    const asked = await ask("fern", R.correction.POST, { groupId: TUESDAYS }, {
      body: { weekNumber: 1, uid: "gwen", to: { status: "late", lateBy: 60 }, reason: "Gwen came at the very end." },
    });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const id = asked.body.request.id;
    assert.equal(read(`courseRequests/${id}`).change.to.lateBy, 60);
    const approved = await ask("tess", R.approve.POST, { requestId: id }, { body: {} });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.deepEqual([read(W1).records.gwen, read(W1).lateBy.gwen], ["late", 60]);
  });
});

describe("8. what the register's page asks of the route", () => {
  test("a line is cleared back to no answer by whoever sets it, with the same stale check; its how late and stamp go with it", async () => {
    at(DURING_TUESDAY);
    const late = await tap("fern", "mo", "late", null, 30);
    assert.equal(late.status, 200);
    const stale = await tap("tess", "mo", null, null);
    assert.equal(stale.status, 409, "a clear that did not see the line is refused");
    assert.equal(read(W1).records.mo, "late", "and writes nothing");
    const cleared = await tap("tess", "mo", null, late.body.line.seen);
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
    assert.deepEqual(cleared.body.line, { uid: "mo", answer: null, lateBy: null, seen: null });
    const doc = read(W1);
    for (const field of ["records", "lateBy", "online", "setBy"]) assert.equal(Object.hasOwn(doc[field] ?? {}, "mo"), false, field);
    assert.equal((await tap("fern", "mo", "here", null)).status, 200, "the cleared line is set again from no stamp");
    assert.equal((await tap("fern", "mo", null, null, 15)).status, 400, "how late beside a clear is refused");
  });

  test("an answer and its note are saved in one write, or neither is", async () => {
    at(DURING_TUESDAY);
    const both = await line("fern", { line: { uid: "mo", answer: "late", lateBy: 15, seen: null, note: "Came straight from a lecture." } });
    assert.equal(both.status, 200, JSON.stringify(both.body));
    assert.deepEqual(both.body.lineNote, { uid: "mo", text: "Came straight from a lecture.", at: DURING_TUESDAY.toISOString() });
    let doc = read(W1);
    assert.deepEqual([doc.records.mo, doc.lateBy.mo, doc.lineNotes.mo.text, doc.lineNotes.mo.byUid], ["late", 15, "Came straight from a lecture.", "fern"]);
    const before = JSON.stringify(read(W1));
    const stale = await line("fern", { line: { uid: "mo", answer: "here", seen: null, note: "Changed my mind." } });
    assert.equal(stale.status, 409);
    assert.equal(JSON.stringify(read(W1)), before, "a refused answer saves no note either");
    const track = await line("rhea", { line: { uid: "gwen", answer: "here", seen: null, note: "A note." } });
    assert.equal(track.status, 403, "a run's track lead sets lines and writes no note, so neither is saved");
    doc = read(W1);
    assert.equal(Object.hasOwn(doc.records, "gwen"), false);
    const withoutNote = await line("fern", { line: { uid: "mo", answer: "here", seen: both.body.line.seen } });
    assert.equal(withoutNote.status, 200);
    assert.equal(Object.hasOwn(withoutNote.body, "lineNote"), false);
    assert.equal(read(W1).lineNotes.mo.text, "Came straight from a lecture.", "an answer sent with no note leaves the note as it was");
    const emptied = await line("fern", { line: { uid: "mo", answer: "here", seen: withoutNote.body.line.seen, note: "" } });
    assert.equal(emptied.status, 200);
    assert.equal(Object.hasOwn(read(W1).lineNotes, "mo"), false, "empty words take the note away");
  });

  test("where somebody else is going covers an earlier session too, and says once they were marked there", async () => {
    at(MONDAY);
    world.db.poke(`courseEnrolments/${SPRING}__paula`, { visits: [{ weekNumber: 1, groupId: TUESDAYS, arrangedByUid: "tess", arrangedAt: MONDAY }] });
    const before = await getRegister("kai", THURSDAYS);
    assert.equal(before.status, 200, JSON.stringify(before.body));
    assert.deepEqual(before.body.elsewhere, { w01: { paula: { groupName: "Spring Tuesdays", dateKey: "2027-02-09", went: false } } });
    at(DURING_TUESDAY);
    assert.equal((await tap("fern", "paula", "here", null)).status, 200, "the host's facilitator marks the visitor");
    const after = await getRegister("kai", THURSDAYS);
    assert.deepEqual(after.body.elsewhere, { w01: { paula: { groupName: "Spring Tuesdays", dateKey: "2027-02-09", went: true } } });
  });

  test("who reads a note on a line: the course's lead by first name, and the person given the session while it is theirs", async () => {
    at(MONDAY);
    const plain = await getRegister("fern");
    assert.deepEqual(plain.body.noteReaders, { w01: { leads: ["Tess"], given: null } });
    await fourMoreStates({ world, call, courseRoute }, (ms) => mock.timers.setTime(ms));
    const given = await getRegister("fern");
    assert.deepEqual(given.body.noteReaders.w01, { leads: ["Tess"], given: "Iris" });
    // Iris no longer runs anything on the programme: the grant no longer stands, and names nobody.
    world.db.poke("users/iris", { role: "member" });
    const gone = await getRegister("fern");
    assert.deepEqual(gone.body.noteReaders.w01, { leads: ["Tess"], given: null }, "a grant that no longer stands names nobody");
    world.db.poke("users/iris", { role: "committee" });
    const track = await getRegister("rhea");
    assert.equal(Object.hasOwn(track.body, "noteReaders"), false, "sent only with the notes, to a reader of them");
  });

  test("a run's track lead given the session reads no notes, so nobody is told they do", async () => {
    at(MONDAY);
    const cover = await courseRoute("groups", "[groupId]", "attendance", "cover");
    const given = await ask("tess", cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "rhea" } });
    assert.equal(given.status, 200, JSON.stringify(given.body));
    const facilitator = await getRegister("fern");
    assert.equal(facilitator.body.covers.w01.kind, "given", "the session is Rhea's to take");
    assert.deepEqual(facilitator.body.noteReaders.w01, { leads: ["Tess"], given: null }, "Rhea is not named: the gate lets her read no note");
    const rhea = await getRegister("rhea");
    assert.equal(Object.hasOwn(rhea.body, "lineNotes"), false, "and she is sent none");
  });

  test("a lead whose name cannot be read is still sent as a reader, without a name", async () => {
    at(MONDAY);
    const collection = world.db.collection.bind(world.db);
    // The lead's account cannot be read by the note readers' own read, once; every other read goes on.
    world.db.collection = (name) => {
      const c = collection(name);
      if (name !== "users") return c;
      return new Proxy(c, {
        get(target, prop) {
          if (prop !== "doc") return typeof target[prop] === "function" ? target[prop].bind(target) : target[prop];
          return (id) => {
            const ref = target.doc(id);
            if (id !== "tess") return ref;
            return new Proxy(ref, {
              get(inner, key) {
                if (key === "get" && /noteReadersFor/.test(new Error().stack ?? "")) return async () => { throw new Error("unavailable"); };
                return typeof inner[key] === "function" ? inner[key].bind(inner) : inner[key];
              },
            });
          };
        },
      });
    };
    const error = console.error;
    console.error = () => {};
    let unread;
    try {
      unread = await getRegister("fern");
    } finally {
      world.db.collection = collection;
      console.error = error;
    }
    assert.equal(unread.status, 200, JSON.stringify(unread.body));
    // CHANGED ON PURPOSE: a failed read names no lead and says it could not be read, so the sheet's sentence is true
    // whether the course has a lead or not (it was `leads: [""]`, which named a lead who might not exist).
    assert.deepEqual(unread.body.noteReaders.w01, { leads: [], given: null, leadUnread: true });
  });

  test("a lead whose account holds no name is still sent as a reader, and nothing says the lead could not be read", async () => {
    at(MONDAY);
    world.db.poke("users/tess", { displayName: "", profile: { preferredName: "" } });
    const nameless = await getRegister("fern");
    assert.equal(nameless.status, 200, JSON.stringify(nameless.body));
    assert.equal(nameless.body.noteReaders.w01.leadUnread, undefined);
    assert.equal(nameless.body.noteReaders.w01.leads.length, 1, "the lead still reads");
  });

  test("a failed read of whether the person given the session leads the run fails nothing: they are named as before, with one log line", async () => {
    at(MONDAY);
    const cover = await courseRoute("groups", "[groupId]", "attendance", "cover");
    assert.equal((await ask("tess", cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "rhea" } })).status, 200);
    const collection = world.db.collection.bind(world.db);
    // Every read the staffing check makes for the note readers fails; every other read goes on.
    world.db.collection = (name) => {
      const stack = new Error().stack ?? "";
      if (/runStaffingOf/.test(stack) && /noteReadersFor/.test(stack)) throw new Error("unavailable");
      return collection(name);
    };
    const error = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args.map(String).join(" "));
    let got;
    try {
      got = await getRegister("fern");
    } finally {
      world.db.collection = collection;
      console.error = error;
    }
    assert.equal(got.status, 200, JSON.stringify(got.body));
    assert.equal(got.body.noteReaders.w01.given, "Rhea", "named, as before the check was asked");
    assert.deepEqual(got.body.noteReaders.w01.leads, ["Tess"]);
    assert.equal(logged.filter((line) => line.includes("could not read whether a person given a session leads the run")).length, 1);
  });

  test("a failed read of whether the person given the session still stands fails nothing: they are named as before it was asked, with one log line", async () => {
    at(MONDAY);
    await fourMoreStates({ world, call, courseRoute }, (ms) => mock.timers.setTime(ms));
    // Their grant no longer stands, so only a read that failed can leave them named.
    world.db.poke("users/iris", { role: "member" });
    const getAll = world.db.getAll;
    // The standing check's read for the note readers fails; every other read goes on.
    world.db.getAll = (...refs) => {
      const stack = new Error().stack ?? "";
      return /givenStanding/.test(stack) && /noteReadersFor/.test(stack) ? Promise.reject(new Error("unavailable")) : getAll(...refs);
    };
    const error = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args.map(String).join(" "));
    let got;
    try {
      got = await getRegister("fern");
    } finally {
      world.db.getAll = getAll;
      console.error = error;
    }
    assert.equal(got.status, 200, JSON.stringify(got.body));
    assert.deepEqual(got.body.noteReaders.w01, { leads: ["Tess"], given: "Iris" }, "named, as before the check was asked");
    assert.equal(logged.filter((line) => line.includes("could not read whether the people given a session still stand")).length, 1);
  });
});

describe("10b. the notes' reader asked per session, in the extras themselves", () => {
  test("a reader of one session's notes of two is sent that session's notes and who reads them, and nothing of the other's", () => {
    const at1 = new Date("2031-05-06T18:30:00Z");
    const register = (sessionKey, text) =>
      normalizeCourseAttendance(`x__${sessionKey}`, { shape: 2, records: { p: "present" }, lineNotes: { p: { text, byUid: "f", at: at1 } } });
    const registers = new Map([
      ["w01", { ...register("w01", "First words."), sessionKey: "w01" }],
      ["w02", { ...register("w02", "Second words."), sessionKey: "w02" }],
    ]);
    const extras = view.registerLineExtras({
      columns: [{ sessionKey: "w01", weekNumber: 1 }, { sessionKey: "w02", weekNumber: 2 }],
      registers,
      untaken: new Set(),
      intakesCourse: true,
      rows: [{ uid: "p", joinedWeekNumber: 1 }],
      dueHere: () => true,
      readsLineNotesAt: (sessionKey) => sessionKey === "w01",
      viewerUid: "reader",
      facilitatorUids: ["f"],
      startsOnline: () => false,
      hostOf: () => null,
      leadFirstNames: ["Lead"],
      givenFirstName: () => null,
    });
    assert.deepEqual(Object.keys(extras.lineNotes), ["w01"]);
    assert.equal(extras.lineNotes.w01.p.text, "First words.");
    assert.deepEqual(Object.keys(extras.noteReaders), ["w01"]);
    assert.deepEqual(Object.keys(extras.shape).sort(), ["w01", "w02"], "both columns are still an intake's");
  });
});

describe("9. nobody is sent the note on their own line", () => {
  test("a facilitator who holds a place in the group reads every note but their own line's, and writes none on it", async () => {
    const s = seed();
    w.reset({ ...s, [`courseEnrolments/${SPRING}__fern`]: { ...s[`courseEnrolments/${SPRING}__mo`], uid: "fern" } });
    at(DURING_TUESDAY);
    assert.equal((await line("tess", { lineNote: { uid: "fern", text: "Ran the room and took part." } })).status, 200);
    assert.equal((await line("tess", { lineNote: { uid: "mo", text: "Asked good questions." } })).status, 200);
    const own = await getRegister("fern");
    assert.equal(own.status, 200);
    assert.deepEqual(Object.keys(own.body.lineNotes.w01), ["mo"], "their own line's note is left out");
    assert.deepEqual((await getRegister("tess")).body.lineNotes.w01.fern.text, "Ran the room and took part.");
    const before = JSON.stringify(read(W1));
    for (const body of [{ lineNote: { uid: "fern", text: "" } }, { line: { uid: "fern", answer: "here", seen: null, note: "Me." } }]) {
      const refused = await line("fern", body);
      assert.deepEqual([refused.status, refused.body.error], [403, "You can’t write a note on your own line, so this wasn’t saved."]);
    }
    assert.equal(JSON.stringify(read(W1)), before, "nothing was written, the lead's note on their line included");
    assert.equal((await tap("fern", "fern", "here", null)).status, 200, "their own line's answer they still set");
  });

  test("the person given the session who holds a place in the group is sent their line's answer and never its note", async () => {
    await fourMoreStates({ world, call, courseRoute }, (ms) => mock.timers.setTime(ms));
    world.db.seed(`courseEnrolments/${SPRING}__iris`, { ...read(`courseEnrolments/${SPRING}__mo`), uid: "iris" });
    at(DURING_TUESDAY);
    assert.equal((await tap("fern", "iris", "here", null)).status, 200);
    assert.equal((await line("fern", { lineNote: { uid: "iris", text: "Took the register too." } })).status, 200);
    assert.equal((await line("fern", { lineNote: { uid: "gwen", text: "Left at the break." } })).status, 200);
    const given = await getRegister("iris");
    assert.equal(given.status, 200, JSON.stringify(given.body));
    assert.equal(given.body.records.w01.iris, "present", "their own line's answer");
    assert.deepEqual(Object.keys(given.body.lineNotes.w01), ["gwen"]);
  });
});

describe("10. the person given a session reads and writes the notes of that session alone", () => {
  test("given week 1, they read its notes and write one; week 2's notes they neither read nor write; a run's track lead is told who notes are for", async () => {
    await fourMoreStates({ world, call, courseRoute }, (ms) => mock.timers.setTime(ms));
    const W2 = `courseAttendance/${SPRING}__${TUESDAYS}__w02`;
    at(DURING_TUESDAY);
    assert.equal((await line("fern", { lineNote: { uid: "mo", text: "Week one words." } })).status, 200);
    const second = await ask("fern", R.line.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w02", lineNote: { uid: "mo", text: "Week two words." } } });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(read(W2).lineNotes.mo.text, "Week two words.");
    for (const query of ["?week=1", "?week=2", ""]) {
      const given = await ask("iris", R.register.GET, { groupId: TUESDAYS }, { query });
      assert.equal(given.status, 200, query);
      assert.deepEqual(Object.keys(given.body.lineNotes), ["w01"], `only the session given (${query || "no week"})`);
      assert.equal(given.body.lineNotes.w01.mo.text, "Week one words.");
      assert.deepEqual(Object.keys(given.body.noteReaders), ["w01"]);
    }
    assert.equal((await line("iris", { lineNote: { uid: "gwen", text: "Quiet tonight." } })).status, 200, "they write a note on the session given");
    const before = JSON.stringify(read(W2));
    const other = await ask("iris", R.line.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w02", lineNote: { uid: "mo", text: "Not mine to write." } } });
    assert.deepEqual([other.status, other.body.error], [403, "Forbidden"], "another session's register is refused before the note is asked about");
    assert.equal(JSON.stringify(read(W2)), before, "nothing was written on another session");
    const track = await line("rhea", { lineNote: { uid: "mo", text: "A note." } });
    assert.deepEqual([track.status, track.body.error], [403, "Notes on lines are for the people running this session, the course’s lead and admins, so this wasn’t saved."]);
  });
});

describe("11. somebody with a place at another session that week", () => {
  const away = () => world.db.poke(`courseEnrolments/${SPRING}__gwen`, { visits: [{ weekNumber: 1, groupId: THURSDAYS, arrangedByUid: "tess", arrangedAt: MONDAY }] });

  test("their line may say only that they came here: anything else, or a note, is refused and nothing is written; Finish does not wait for them", async () => {
    at(DURING_TUESDAY);
    away();
    for (const answer of ["no-word", "told-us", null]) {
      const refused = await tap("fern", "gwen", answer, null);
      assert.deepEqual([refused.status, refused.body.error], [400, "Gwen has a place at Spring Thursdays on Thu. Set this line only if they came here."], String(answer));
    }
    const noted = await line("fern", { lineNote: { uid: "gwen", text: "Said hello." } });
    assert.deepEqual([noted.status, noted.body.error], [400, "Gwen is at Spring Thursdays this week."]);
    assert.equal(read(W1), undefined, "nothing was written");
    assert.equal(read(`courseEnrolments/${SPRING}__gwen`).visits.length, 1, "and the place stands");
    await tap("fern", "mo", "here", null);
    at(WEDNESDAY);
    const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    await settle();
  });

  test("set as having come here, once the person taking the register says yes, their place at the other session is called off in the same write, and nobody is emailed", async () => {
    at(DURING_TUESDAY);
    away();
    world.mail.length = 0;
    const before = JSON.stringify(w.everything());
    const question = "Gwen has a place at Spring Thursdays on Thu. Marking them here gives that place up, and the register can’t give it back. Mark them here?";
    for (const givesUpPlace of [undefined, false]) {
      const asked = await line("fern", { line: { uid: "gwen", answer: "late", lateBy: 15, seen: null, ...(givesUpPlace === undefined ? {} : { givesUpPlace }) } });
      assert.deepEqual(
        [asked.status, asked.body.error, asked.body.elsewhere],
        [409, question, { uid: "gwen", groupName: "Spring Thursdays", dateKey: "2027-02-11" }],
        `asked first (${givesUpPlace})`,
      );
    }
    assert.equal(JSON.stringify(w.everything()), before, "while asked, nothing is written and the place stands");
    const came = await line("fern", { line: { uid: "gwen", answer: "late", lateBy: 15, seen: null, givesUpPlace: true } });
    assert.equal(came.status, 200, JSON.stringify(came.body));
    assert.deepEqual(came.body.line, { uid: "gwen", answer: "late", lateBy: 15, seen: DURING_TUESDAY.toISOString() });
    assert.deepEqual([read(W1).records.gwen, read(W1).lateBy.gwen], ["late", 15]);
    assert.equal(Object.hasOwn(read(`courseEnrolments/${SPRING}__gwen`), "visits"), false, "their place at the other session is called off");
    const rows = world.db.paths().filter((path) => path.startsWith("courseAudit/")).map(read).filter((doc) => doc.kind === "member-visit-off");
    assert.deepEqual(rows.map((row) => [row.groupId, row.emailed]).sort(), [[THURSDAYS, 0], [TUESDAYS, 0]], "both groups' history says so, emailing nobody");
    await settle();
    assert.equal(world.mail.length, 0, "nobody is emailed");
    const host = await getRegister("kai", THURSDAYS);
    assert.equal(host.body.members.some((member) => member.uid === "gwen"), false, "the other session's register no longer lists them");
    const home = await getRegister("fern");
    assert.equal(Object.hasOwn(home.body.elsewhere ?? {}, "w01"), false);
  });

  test("before this session has started, their line is not set as having come here: nothing is written and the place stands", async () => {
    at(MONDAY);
    away();
    const before = JSON.stringify(w.everything());
    // A minute before Spring Tuesdays' 6pm start, and the day before.
    for (const when of [MONDAY, "2027-02-09T17:59:00Z"]) {
      at(when);
      const early = await line("fern", { line: { uid: "gwen", answer: "here", seen: null, givesUpPlace: true } });
      assert.deepEqual([early.status, early.body.error], [409, "Gwen has a place at Spring Thursdays on Thu. You can set this line once this session has started."], String(when));
    }
    assert.equal(JSON.stringify(w.everything()), before, "nothing was written");
    assert.equal(read(`courseEnrolments/${SPRING}__gwen`).visits.length, 1, "and the place stands");
    at("2027-02-09T18:00:00Z");
    const started = await line("fern", { line: { uid: "gwen", answer: "here", seen: null, givesUpPlace: true } });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(Object.hasOwn(read(`courseEnrolments/${SPRING}__gwen`), "visits"), false, "once it has started, the line calls the place off");
    await settle();
  });

  test("saying yes on a line that gives up no place is ignored, and saying it with anything but true or false is refused", async () => {
    at(DURING_TUESDAY);
    const saved = await line("fern", { line: { uid: "mo", answer: "here", seen: null, givesUpPlace: true } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.line, { uid: "mo", answer: "here", lateBy: null, seen: DURING_TUESDAY.toISOString() });
    assert.equal(read(W1).records.mo, "present");
    const rows = world.db.paths().filter((path) => path.startsWith("courseAudit/")).map(read);
    assert.equal(rows.some((row) => row.kind === "member-visit-off"), false, "nothing is called off");
    const odd = await line("fern", { line: { uid: "gwen", answer: "here", seen: null, givesUpPlace: "yes" } });
    assert.deepEqual([odd.status, odd.body.error], [400, "givesUpPlace must be true or false."]);
    assert.equal(Object.hasOwn(read(W1).records, "gwen"), false);
    await settle();
  });

  test("a place called off while the line was being saved answers that the line changed, and writes nothing", async () => {
    at(DURING_TUESDAY);
    away();
    // The visit is called off by somebody else after this save has read it.
    world.db.beforeCommit = () => world.db.poke(`courseEnrolments/${SPRING}__gwen`, { visits: [] });
    const raced = await line("fern", { line: { uid: "gwen", answer: "here", seen: null, givesUpPlace: true } });
    assert.deepEqual([raced.status, raced.body.error], [409, "Gwen’s line changed since you opened it. It has no answer now."]);
    assert.deepEqual(raced.body.line, { uid: "gwen", answer: null, lateBy: null, seen: null });
    assert.equal(read(W1), undefined, "nothing was written");
    const rows = world.db.paths().filter((path) => path.startsWith("courseAudit/")).map(read);
    assert.equal(rows.some((row) => row.kind === "member-visit-off"), false);
  });

  test("a visit arranged while an ordinary line was being set as having come is not met by that line", async () => {
    at(DURING_TUESDAY);
    // The visit is arranged by somebody else after this save has read their place.
    world.db.beforeCommit = () => away();
    const raced = await tap("fern", "gwen", "here", null);
    assert.deepEqual([raced.status, raced.body.error], [409, "Gwen’s line changed since you opened it. It has no answer now."]);
    assert.equal(read(W1), undefined, "nothing was written");
    assert.equal(read(`courseEnrolments/${SPRING}__gwen`).visits.length, 1, "and the visit stands");
  });

  test("somebody already marked at the session they had a place at is not set here", async () => {
    at(MONDAY);
    world.db.poke(`courseEnrolments/${SPRING}__paula`, { visits: [{ weekNumber: 1, groupId: TUESDAYS, arrangedByUid: "tess", arrangedAt: MONDAY }] });
    at(DURING_TUESDAY);
    assert.equal((await tap("fern", "paula", "here", null)).status, 200, "the host's facilitator marks them there");
    at("2027-02-11T18:30:00Z");
    const refused = await ask("kai", R.line.POST, { groupId: THURSDAYS }, { body: { sessionKey: "w01", line: { uid: "paula", answer: "here", seen: null } } });
    assert.deepEqual([refused.status, refused.body.error], [409, "Paula is already marked on Spring Tuesdays’s register for week 1."]);
    assert.equal(read(`courseAttendance/${SPRING}__${THURSDAYS}__w01`), undefined, "nothing was written");
    assert.equal(read(`courseEnrolments/${SPRING}__paula`).visits.length, 1);
  });
});

describe("7. a register of the older combined form", () => {
  test("is refused by the line route in one sentence, before its body is read, and nothing is written", async () => {
    const before = JSON.stringify(w.everything());
    for (const who of ["zach", "claudia"]) {
      const refused = await ask(who, R.line.POST, { groupId: B }, { body: {} });
      assert.deepEqual([refused.status, refused.body.error], [409, "This register is taken the older way."], who);
    }
    assert.equal(JSON.stringify(w.everything()), before);
    const got = await getRegister("zach", B);
    assert.equal(got.status, 200);
    for (const key of ["shape", "lateBy", "lineNotes", "noteReaders", "heldOnlineForAll", "elsewhere", "running"]) {
      assert.equal(Object.hasOwn(got.body, key), false, `an older register's answer has no ${key}`);
    }
    assert.equal(RUN.agi !== SPRING, true);
  });
});

// ---------------------------------------------------------------------------
// 12. An admin's Resend on a finished register of the new kind
// ---------------------------------------------------------------------------

describe("12. an admin's Resend of the week's email from a finished register of the new kind", () => {
  const mailedUids = () => world.mail.map((message) => String(message.to).split("@")[0]);

  test("after a hold: offered to an admin alone, once the email can go, with how many it emails; it sends once, to the people the hold kept back; then it is offered no more", async () => {
    const s = seed();
    s[`courseRuns/${SPRING}/weeks/w02`] = { ...s[`courseRuns/${RUN.agi}/weeks/w02`], published: true, ready: false };
    w.reset(s);
    at(DURING_TUESDAY);
    assert.equal((await line("fern", { everyoneElse: true })).status, 200);
    at(WEDNESDAY);
    const held = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(held.status, 200, JSON.stringify(held.body));
    await settle();
    assert.deepEqual([held.body.sent, world.mail.length], [0, 0], "week 2 is not marked ready: nobody is emailed");
    // Held still: the admin is told why, and nobody is offered a Resend that would send nothing.
    assert.deepEqual((await getRegister("zach")).body.ending.pushEmails.w01, { kind: "held", why: "not-ready", weekNumber: 2 });
    world.db.poke(`courseRuns/${SPRING}/weeks/w02`, { ready: true });
    const offered = await getRegister("zach");
    const line2 = offered.body.ending.pushEmails.w01;
    assert.equal(line2.kind, "sends", JSON.stringify(line2));
    assert.ok(line2.emails > 0);
    for (const who of ["fern", "tess"]) {
      const got = await getRegister(who);
      assert.equal(got.status, 200);
      assert.equal(Object.hasOwn(got.body.ending.pushEmails, "w01"), false, `${who} is offered no Resend`);
    }
    const refused = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, force: true } });
    assert.equal(refused.status, 403, "and the push refuses a facilitator's");
    const resent = await ask("zach", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, force: true } });
    assert.equal(resent.status, 200, JSON.stringify(resent.body));
    await settle();
    assert.deepEqual([resent.body.sent, resent.body.forced], [line2.emails, false], "the number the page said, and the email's first send");
    const once = mailedUids();
    assert.equal(once.length, line2.emails);
    assert.equal(new Set(once).size, once.length, "each person once");
    for (const uid of ["mo", "gwen"]) assert.ok(once.includes(uid), `${uid}, whom the hold kept back`);
    for (const uid of ["fern", "keira", "milo", "noor", "paula", "lena"]) assert.equal(once.includes(uid), false, uid);
    world.mail.length = 0;
    // Gone now: the page offers no second Resend, and a second ordinary push sends nothing.
    assert.deepEqual((await getRegister("zach")).body.ending.pushEmails.w01, { kind: "held", why: "claimed", weekNumber: 2 });
    const again = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(again.body.alreadyPushed, true);
    await settle();
    assert.deepEqual(world.mail, []);
  });

  test("an email that went as Finish said is offered no Resend, and neither is a register still being taken", async () => {
    const s = seed();
    s[`courseRuns/${SPRING}/weeks/w02`] = { ...s[`courseRuns/${RUN.agi}/weeks/w02`], published: true, ready: true };
    w.reset(s);
    at(DURING_TUESDAY);
    assert.equal((await line("fern", { everyoneElse: true })).status, 200);
    const taking = await getRegister("zach");
    assert.equal(taking.body.ending.pushEmails.w01.kind, "sends", "the unfinished register's Finish says what it emails, as before");
    at(WEDNESDAY);
    const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200);
    await settle();
    assert.ok(world.mail.length > 0);
    assert.deepEqual((await getRegister("zach")).body.ending.pushEmails.w01, { kind: "held", why: "claimed", weekNumber: 2 });
  });

  test("a register of the older combined form: an admin's answer about a finished register is as it was, with nothing about a Resend", async () => {
    const path = `courseAttendance/${RUN.agi}__${B}__w01`;
    world.db.seed(path, { pushedAt: new Date("2026-10-01T20:17:00Z"), pushedByUid: "zach", records: {} });
    const got = await getRegister("zach", B);
    assert.equal(got.status, 200);
    const finished = got.body.sessions.filter((session) => session.pushedAt).map((session) => session.sessionKey);
    assert.ok(finished.length > 0, "the finished register is a column");
    for (const key of finished) assert.equal(Object.hasOwn(got.body.ending.pushEmails, key), false, key);
  });

  // A RESEND SENDS ONLY WHAT IT WAS OFFERED TO SEND: the page sends what it
  // was shown (`offered`), and the push compares it with the claim inside its
  // own claim. Every case below would email the group a second time without it.
  const MOVED_ON = "This group has already had the reminder for its next session.";
  const resend = (who, offered) => ask(who, R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, force: true, offered } });
  const groupClaim = () =>
    world.db
      .paths()
      .filter((path) => path.startsWith("courseNudges/"))
      .map((path) => read(path))
      .filter((doc) => doc?.kind === "group-week-nudge" && doc.groupId === TUESDAYS);
  /** Week 1 finished while week 2 was not marked ready, then week 2 marked ready: what the admin's page is offered. */
  async function heldThenPutRight() {
    const s = seed();
    s[`courseRuns/${SPRING}/weeks/w02`] = { ...s[`courseRuns/${RUN.agi}/weeks/w02`], published: true, ready: false };
    s["users/ottilie"] = account("ottilie", "Ottilie Brand", "admin");
    w.reset(s);
    at(DURING_TUESDAY);
    assert.equal((await line("fern", { everyoneElse: true })).status, 200);
    at(WEDNESDAY);
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } })).status, 200);
    await settle();
    world.db.poke(`courseRuns/${SPRING}/weeks/w02`, { ready: true });
    const offered = (await getRegister("zach")).body.ending.pushEmails.w01;
    assert.equal(offered.kind, "sends", JSON.stringify(offered));
    assert.deepEqual([world.mail.length, groupClaim().length], [0, 0], "nothing went and nothing is claimed");
    return offered;
  }
  /** Week 1 finished with week 2's email sent: the claim Finish made, with no resend on it. */
  async function finishedAndSent() {
    const s = seed();
    s[`courseRuns/${SPRING}/weeks/w02`] = { ...s[`courseRuns/${RUN.agi}/weeks/w02`], published: true, ready: true };
    s["users/ottilie"] = account("ottilie", "Ottilie Brand", "admin");
    w.reset(s);
    at(DURING_TUESDAY);
    assert.equal((await line("fern", { everyoneElse: true })).status, 200);
    at(WEDNESDAY);
    const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    await settle();
    assert.ok(finished.body.sent > 0 && world.mail.length === finished.body.sent, JSON.stringify(finished.body));
    assert.equal(groupClaim()[0].forceCount, 0);
    world.mail.length = 0;
    return finished.body.sent;
  }

  test("two admins press one after the other after a hold: the first emails the number its page said, the second sends nothing and is told so", async () => {
    const offered = await heldThenPutRight();
    const first = await resend("zach", { claimed: false });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    await settle();
    assert.deepEqual([first.body.sent, first.body.forced, world.mail.length], [offered.emails, false, offered.emails], "the dialog's count is the count emailed");
    world.mail.length = 0;
    const second = await resend("ottilie", { claimed: false });
    assert.deepEqual([second.status, second.body], [409, { error: MOVED_ON }]);
    await settle();
    assert.deepEqual(world.mail, [], "nobody is emailed a second time");
    const [claim] = groupClaim();
    assert.deepEqual([claim.sentByUid, claim.forceCount, claim.forces], ["zach", 0, []], "nothing recorded as a resend");
  });

  test("two presses at once after a hold, two tabs: one sends, the other sends nothing", async () => {
    const offered = await heldThenPutRight();
    const answers = await Promise.all([resend("zach", { claimed: false }), resend("zach", { claimed: false })]);
    assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 409], JSON.stringify(answers.map((answer) => answer.body)));
    await settle();
    const mailed = mailedUids();
    assert.equal(mailed.length, offered.emails);
    assert.equal(new Set(mailed).size, mailed.length, "each person once");
  });

  test("a retry after an answer that never arrived sends nothing, after a hold", async () => {
    const offered = await heldThenPutRight();
    assert.equal((await resend("zach", { claimed: false })).status, 200, "the press whose answer was lost");
    await settle();
    assert.equal(world.mail.length, offered.emails);
    world.mail.length = 0;
    const retry = await resend("zach", { claimed: false });
    assert.deepEqual([retry.status, retry.body], [409, { error: MOVED_ON }]);
    await settle();
    assert.deepEqual(world.mail, []);
  });

  test("over the claim a press made: the Resend sends once, recorded; a retry, a second admin and a second tab after it send nothing", async () => {
    const count = await finishedAndSent();
    const over = { claimed: true, forceCount: 0 };
    const resent = await resend("zach", over);
    assert.deepEqual([resent.status, resent.body.forced], [200, true], JSON.stringify(resent.body));
    await settle();
    assert.equal(world.mail.length, count, "the group, once more");
    world.mail.length = 0;
    // The same press again (a retry, or a second tab's), then another admin's from a page that saw the same claim.
    for (const who of ["zach", "zach", "ottilie"]) {
      const retry = await resend(who, over);
      assert.deepEqual([retry.status, retry.body], [409, { error: MOVED_ON }]);
    }
    await settle();
    assert.deepEqual(world.mail, []);
    const [claim] = groupClaim();
    assert.deepEqual([claim.forceCount, claim.forces.length, claim.lastForcedByUid], [1, 1, "zach"], "one resend on the record");
  });

  /**
   * Two presses at once in the one order that could send twice: `second`
   * runs whole between the first press's read of the group's claim inside a
   * transaction and that transaction's commit.
   */
  function betweenReadAndCommit(claimPath, second) {
    const real = world.db.runTransaction;
    let ran = null;
    world.db.runTransaction = (fn) =>
      real(async (tx) => {
        let readsClaim = false;
        const watched = Object.assign(Object.create(tx), {
          get: (target) => {
            if (target.path === claimPath) readsClaim = true;
            return tx.get(target);
          },
        });
        const result = await fn(watched);
        if (readsClaim && !ran) {
          ran = second();
          await ran;
          world.course = true;
        }
        return result;
      });
    return () => {
      world.db.runTransaction = real;
      return ran;
    };
  }

  test("two presses at once over the claim a press made, the second whole between the first's read of the claim and its commit: one resends, the other sends nothing", async () => {
    const count = await finishedAndSent();
    const claimPath = world.db.paths().find((path) => path.startsWith("courseNudges/") && read(path)?.kind === "group-week-nudge");
    const over = { claimed: true, forceCount: 0 };
    const restore = betweenReadAndCommit(claimPath, () => resend("zach", over));
    const first = await resend("zach", over);
    const second = await restore();
    assert.ok(second, "the second press ran inside the first's claim");
    assert.deepEqual([first.status, second.status].sort(), [200, 409], JSON.stringify([first.body, second.body]));
    await settle();
    assert.equal(world.mail.length, count, "the group, once more, and no more");
    assert.equal(groupClaim()[0].forceCount, 1);
  });

  test("a force that says nothing of what it was offered over is the grid's Resend, exactly as before: it goes over the claim every time", async () => {
    const count = await finishedAndSent();
    for (let press = 1; press <= 2; press += 1) {
      const resent = await ask("zach", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, force: true } });
      assert.deepEqual([resent.status, resent.body.forced], [200, true], JSON.stringify(resent.body));
      await settle();
      assert.equal(world.mail.length, count, `press ${press}`);
      world.mail.length = 0;
    }
    assert.equal(groupClaim()[0].forceCount, 2);
  });

  test("what a Resend was offered over is refused when it is not one, or comes without force, before anything is spent or sent", async () => {
    await heldThenPutRight();
    const slots = () => world.db.paths().filter((path) => path.includes("push__")).map((path) => JSON.stringify(read(path)));
    const before = slots();
    for (const offered of [{ claimed: "no" }, { claimed: true }, { claimed: false, forceCount: 0 }, { claimed: true, forceCount: -1 }, { claimed: true, forceCount: 0.5 }, { claimed: false, also: 1 }, [], null]) {
      const got = await resend("zach", offered);
      assert.equal(got.status, 400, JSON.stringify(offered));
    }
    const unforced = await ask("zach", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, offered: { claimed: false } } });
    assert.equal(unforced.status, 400);
    await settle();
    assert.deepEqual([world.mail.length, groupClaim().length], [0, 0]);
    assert.deepEqual(slots(), before, "no press of the hour spent");
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, force: true, offered: { claimed: false } } })).status, 403, "and a facilitator's is refused as every force is");
  });
});
