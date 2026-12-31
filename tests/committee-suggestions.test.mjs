/**
 * "Suggested for the committee": the Flags page's second view, where admins
 * read the people facilitators picked out as "One for the committee" after a
 * session, and set Prioritise or Not now.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *   GET  /api/admin/committee-suggestions         the list, one row a person
 *   POST /api/admin/committee-suggestions/[uid]   { how: "not-now" | "flag" }
 *   src/lib/courses/facilitatorNotes/committee.ts the list and the settling, behind forAdmin
 *   /admin/flags?view=suggested                   the view; the flag form's `start`
 *
 * ## What this guards
 *
 *  1. THE LIST, for an admin: one row a person, their latest open suggestion
 *     first, with the course and group, who wrote it and when, its note, how
 *     many more, and the sessions they came to from their place's stored
 *     attendance. Reading it writes nothing and records no opening. Never the
 *     admin's own suggestions.
 *  2. WHO MAY ASK: an admin alone. The course's lead, its facilitator, its
 *     reviewer, another course's lead, committee, a member, somebody signed
 *     out and a view-as session are each refused, and nothing is written.
 *  3. NOT NOW stamps every report holding an open suggestion about the
 *     person, through the store's patch, and sets nothing else; a suggestion
 *     in a report written later brings them back; the same report saved
 *     again keeps the stamp.
 *  4. SET PRIORITISE: the flag is set by the flag route, unchanged; the
 *     form opened from the list is held to the Prioritise kind, and the
 *     line is stamped as the flag only once the form says a Prioritise flag
 *     saved. A failed save stamps nothing; a failed stamp leaves the line
 *     open and says so. The form opens as it always has for every other
 *     caller.
 *  5. THE PAGE: its two views, the list's own words, and the way back from
 *     a person's record. A visitor's row says where they came from; a note
 *     the register no longer supports is not listed (section 1).
 *
 * Real: both routes, the notes' module, the session report route, the flag
 * route and the account cascade, against the in-memory store of the intake
 * hub's world (`tests/lib/intakeHubWorld.mjs`). Every address is `example.com`.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { INTAKE, SPRING, TERM, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld, textOf } from "./lib/weeksTabWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** Tue 9 Feb 2027, 7:30pm in London: during Spring Tuesdays' first session. */
const WEEK_ONE = new Date("2027-02-09T19:30:00Z");
/** Tue 16 Feb 2027, 7:30pm: during its second. */
const WEEK_TWO = new Date("2027-02-16T19:30:00Z");

mock.timers.enable({ apis: ["Date"], now: WEEK_ONE });
const at = (when) => mock.timers.setTime(new Date(when).getTime());

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp {" +
    " static now() { return new Date(); }" +
    " static fromDate(date) { return date; }" +
    " static fromMillis(ms) { return new Date(ms); }" +
    " }" +
    " export class FieldPath { constructor(...parts) { this.parts = parts; } static documentId() { return '__name__'; } }",
);

const w = await makeWeeksTabWorld("__committeeSuggestions", [
  ["firebase-admin/firestore", FIRESTORE],
  // The dialog draws its content in place, so the flag form can be drawn on the server here.
  ["@/components/ui/Modal", "export default function Modal({ open, children }) { return open ? globalThis.__committeeSuggestions.ui.h('div', null, children) : null; }"],
]);
const { world, call, courseRoute, loadTs, everything } = w;

const reportRoute = await courseRoute("groups", "[groupId]", "session-report");
const list = await loadTs(join("app", "api", "admin", "committee-suggestions", "route.ts"));
const settle = await loadTs(join("app", "api", "admin", "committee-suggestions", "[uid]", "route.ts"));
const flagRoute = await loadTs(join("app", "api", "admin", "members", "[uid]", "conduct-flag", "route.ts"));
const reader = await loadTs(join("lib", "courses", "facilitatorNotes", "reader.ts"));
const committee = await loadTs(join("lib", "courses", "facilitatorNotes", "committee.ts"));
const accountDeletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const flagsPage = await loadTs(join("app", "(app)", "admin", "(admin-only)", "flags", "page.tsx"));
const suggestedList = await loadTs(join("features", "admin", "flags", "SuggestedList.tsx"));
const flagForm = await loadTs(join("features", "admin", "flags", "FlagForm.tsx"));
const flagViews = await loadTs(join("features", "admin", "flags", "flagViews.ts"));

const registerPath = (week) => `courseAttendance/${SPRING}__${TUESDAYS}__w0${week}`;
const reportPath = (writer, week = 1) => `courseSessionReports/${SPRING}__${TUESDAYS}__w0${week}__${writer}`;
const seatPath = (uid) => `courseEnrolments/${SPRING}__${uid}`;

/**
 * Spring Tuesdays with a second facilitator, Sana; Paula from Spring
 * Thursdays at its first session; Ottilie, a second admin. Week 1's register,
 * finished: Mo, Paula and Gwen came. Week 2's: Mo and Gwen came.
 */
function fresh() {
  w.reset(intakeHubSeed());
  at(WEEK_ONE);
  world.db.seed("users/sana", account("sana", "Sana Thistlewood"));
  world.db.seed("users/ottilie", account("ottilie", "Ottilie Marsh", "admin"));
  world.db.poke(`courseGroups/${TUESDAYS}`, { facilitatorUids: ["fern", "sana"] });
  world.db.poke(seatPath("paula"), { visits: [{ weekNumber: 1, groupId: TUESDAYS, arrangedByUid: null, arrangedAt: null }] });
  for (const [week, records] of [
    [1, { mo: "present", paula: "late", gwen: "present" }],
    [2, { mo: "present", gwen: "present" }],
  ]) {
    world.db.seed(registerPath(week), {
      runId: SPRING,
      groupId: TUESDAYS,
      weekNumber: week,
      occurrence: 1,
      sessionKey: `w0${week}`,
      records,
      online: {},
      held: true,
      pushedAt: new Date(week === 1 ? "2027-02-09T19:00:00Z" : "2027-02-16T19:00:00Z"),
      pushedByUid: "fern",
    });
  }
  // Mo's place, as the register's push leaves it after two sessions: one in full, one late.
  world.db.poke(seatPath("mo"), { attendance: { sessionsHeld: 2, attendedInFull: 1, late: 1, leftEarly: 0, absent: 0, excused: 0, online: 0, lastPushedSessionKey: "w02" } });
}

const put = (who, body) => call(who, reportRoute.PUT, { groupId: TUESDAYS }, { body, course: true });
const people = (mentions, sessionKey = "w01") => ({ sessionKey, part: "people", mentions });
const questions = (sessionKey = "w01") => ({ sessionKey, part: "questions", answers: { howWord: "well", forLead: "" } });
const m = (uid, choices, note = "") => ({ uid, notRead: false, stoodOut: false, committee: false, ...choices, note });

/** A report in two parts, both parts sent. */
async function sends(who, mentions, sessionKey = "w01") {
  assert.equal((await put(who, people(mentions, sessionKey))).status, 200, `${who}'s part one`);
  assert.equal((await put(who, questions(sessionKey))).status, 200, `${who}'s part two`);
}

const listAs = (who, options = {}) => call(who, list.GET, {}, { course: true, ...options });
const settleAs = (who, uid, body, options = {}) => call(who, settle.POST, { uid }, { body, course: true, ...options });
const listed = async () => (await listAs("zach")).body.people.map((row) => row.uid);

/**
 * Week 1: Fern suggests Paula (with a note) and Mo (with none); Sana suggests
 * Mo too. Week 2: Fern suggests Mo again.
 */
async function suggestions() {
  await sends("fern", [m("paula", { stoodOut: true, committee: true }, "PAULA-NOTE-ONE"), m("mo", { committee: true })]);
  at("2027-02-09T19:45:00Z");
  await sends("sana", [m("mo", { committee: true }, "SANA-ON-MO")]);
  at(WEEK_TWO);
  await sends("fern", [m("mo", { committee: true, stoodOut: true })], "w02");
}

beforeEach(() => fresh());

// ---------------------------------------------------------------------------
// 1. The list
// ---------------------------------------------------------------------------

describe("1. the list, for an admin", () => {
  test("one row a person, the latest suggestion first, with its course and group, who and when, the note, how many more, and the sessions they came to", async () => {
    await suggestions();
    const answer = await listAs("zach");
    assert.equal(answer.status, 200);
    assert.deepEqual(Object.keys(answer.body), ["people"]);
    assert.deepEqual(answer.body.people, [
      {
        uid: "mo",
        name: "Mo Lindgren",
        where: "AGI Strategy Fellowship, Spring Tuesdays",
        visiting: "",
        runId: SPRING,
        by: "Fern Adler",
        when: "Tue 16 Feb, week 2",
        note: "",
        more: 2,
        sessions: "2 of 2 sessions",
      },
      {
        uid: "paula",
        name: "Paula Grant",
        where: "AGI Strategy Fellowship, Spring Tuesdays",
        // At Spring Tuesdays' session on a one-week visit, in the host's register's words.
        visiting: "Visiting from Spring Thursdays",
        runId: SPRING,
        by: "Fern Adler",
        when: "Tue 9 Feb, week 1",
        note: "PAULA-NOTE-ONE",
        more: 0,
        sessions: "No sessions counted yet",
      },
    ]);
  });

  test("reading it writes nothing and records no opening; a part one never sent lists nobody", async () => {
    await put("fern", people([m("paula", { committee: true }, "NOT-SENT-YET")]));
    const before = everything();
    assert.deepEqual((await listAs("zach")).body, { people: [] });
    await sends("sana", [m("mo", { committee: true })]);
    const sent = everything();
    assert.deepEqual(await listed(), ["mo"]);
    assert.equal(everything(), sent, "reading the list wrote something");
    assert.ok(!world.db.paths().some((path) => path.startsWith("recordOpenings/")), "reading the list recorded an opening");
    assert.notEqual(before, sent);
  });

  test("never the admin's own: a suggestion about an admin is listed for another admin, and they cannot settle it themselves", async () => {
    // As a report holds a suggestion about somebody who is also an admin.
    world.db.seed(reportPath("fern"), {
      runId: SPRING,
      groupId: TUESDAYS,
      sessionKey: "w01",
      weekNumber: 1,
      occurrence: 1,
      writerUid: "fern",
      kind: "two-part",
      answers: { how: null, forLead: "", howWord: "well", wantsHand: null, handNote: "", mentions: [m("ottilie", { committee: true }, "OWN-NOTE")] },
      mentionsSavedAt: new Date("2027-02-09T19:20:00Z"),
      sentAt: new Date("2027-02-09T19:25:00Z"),
      updatedAt: new Date("2027-02-09T19:25:00Z"),
      aboutUids: ["ottilie"],
      forCommittee: true,
    });
    // Ottilie's register line for that session, so the note stands.
    world.db.poke(registerPath(1), { records: { ottilie: "present" } });
    // The list, and so the count beside the view's link (the same answer's length), leave her out for herself.
    assert.deepEqual((await listAs("ottilie")).body, { people: [] });
    assert.deepEqual((await listAs("zach")).body.people.map((row) => [row.uid, row.note]), [["ottilie", "OWN-NOTE"]]);
    const views = readFileSync(join(SRC, "features", "admin", "flags", "FlagsViews.tsx"), "utf8");
    assert.match(views, /readSuggested\(\)\s*\.then\(\(rows\) => \{\s*if \(!cancelled\) setAsked\(rows\.length\);/, "the count is not the list's own length");
    // The press about herself is refused, and the module settles nothing for her.
    const before = everything();
    assert.equal((await settleAs("ottilie", "ottilie", { how: "not-now" })).status, 400);
    assert.equal(everything(), before);
    const admin = reader.forAdmin(w.sessionOf("ottilie"), world.courseDb);
    assert.equal(await committee.settleCommittee(admin, "ottilie", "not-now"), 0, "the module settled an admin's own line");
    assert.deepEqual((await committee.committeeRows(admin)).map((row) => row.uid), [], "the module listed an admin's own line");
    assert.deepEqual(await reader.suggestedForCommittee(admin), [], "the reader read an admin their own line");
  });

  test("a note the register no longer supports is not listed: corrected to not having come, the suggestion goes, and comes back when put right", async () => {
    await suggestions();
    // Week 1's register is put right afterwards: Mo and Paula were not there after all.
    world.db.poke(registerPath(1), { records: { mo: "absent", paula: "excused", gwen: "present" } });
    const rows = (await listAs("zach")).body.people;
    assert.deepEqual(rows.map((row) => [row.uid, row.when, row.more]), [["mo", "Tue 16 Feb, week 2", 0]], "a note about somebody not there was listed");
    // Not now settles what stands, and nothing about a session the register no longer supports.
    const before = world.db.read(reportPath("sana"));
    assert.deepEqual(await settleAs("zach", "paula", { how: "not-now" }), { status: 200, body: { ok: true } });
    assert.equal(world.db.read(reportPath("fern")).committeeSettled?.paula, undefined, "a suggestion that does not stand was settled");
    await settleAs("zach", "mo", { how: "not-now" });
    assert.equal(world.db.read(reportPath("fern", 2)).committeeSettled.mo.how, "not-now");
    assert.deepEqual(world.db.read(reportPath("sana")), before, "week 1's report about Mo was stamped though it does not stand");
    // Put right again: week 1's notes stand, and the ones nobody settled are back.
    world.db.poke(registerPath(1), { records: { mo: "late", paula: "present", gwen: "present" } });
    assert.deepEqual(
      (await listAs("zach")).body.people.map((row) => [row.uid, row.more]),
      [["mo", 1], ["paula", 0]],
    );
  });

  test("a visitor's row says where they came from in the register's words; anybody else's says nothing more", () => {
    const names = { home: "Riverside", host: "Hilltop" };
    const nameOf = (groupId) => names[groupId] ?? "Untitled group";
    const row = { groupId: "host", weekNumber: 4 };
    const visit = (groupId, weekNumber = 4) => ({ weekNumber, groupId, arrangedByUid: null, arrangedAt: null });
    assert.equal(committee.visitingWordsOf({ groupId: "home", visits: [visit("host")] }, row, nameOf), "Visiting from Riverside");
    assert.equal(committee.visitingWordsOf({ groupId: "home", visits: [visit("host", 3)] }, row, nameOf), "", "a visit in another week");
    assert.equal(committee.visitingWordsOf({ groupId: "home", visits: [visit("elsewhere")] }, row, nameOf), "", "a visit to another group");
    assert.equal(committee.visitingWordsOf({ groupId: "host" }, row, nameOf), "", "one of the group's own");
    assert.equal(committee.visitingWordsOf(null, row, nameOf), "", "no place read");
    // Somebody who belonged to the host that week, by the record of moves, is not a visitor.
    assert.equal(committee.visitingWordsOf({ groupId: "home", groupsByWeek: [{ groupId: "host", fromWeek: 1 }, { groupId: "home", fromWeek: 6 }], visits: [visit("host")] }, row, nameOf), "");
  });

  test("the words, pure: when, the sessions, the latest", () => {
    assert.equal(committee.suggestionWhenWords(5, new Date("2027-03-09T18:00:00Z")), "Tue 9 Mar, week 5");
    assert.equal(committee.suggestionWhenWords(5, null), "Week 5");
    const rollup = (over) => ({ sessionsHeld: 0, attendedInFull: 0, late: 0, leftEarly: 0, absent: 0, excused: 0, online: 0, lastPushedSessionKey: null, lastComputedAt: null, ...over });
    assert.equal(committee.sessionsWords(rollup({ sessionsHeld: 4, attendedInFull: 1, late: 1, leftEarly: 1, absent: 1 })), "3 of 4 sessions");
    assert.equal(committee.sessionsWords(rollup({ sessionsHeld: 1, excused: 1 })), "0 of 1 session");
    assert.equal(committee.sessionsWords(rollup({})), "No sessions counted yet");
    assert.equal(committee.sessionsWords(null), "No sessions counted yet");
    const rows = [{ at: new Date("2027-02-09T20:00:00Z"), id: "a" }, { at: new Date("2027-02-16T20:00:00Z"), id: "b" }, { at: new Date("2027-02-16T20:00:00Z"), id: "c" }];
    assert.equal(committee.latestSuggestion(rows).id, "c", "a tie goes to the later session");
  });
});

// ---------------------------------------------------------------------------
// 2. Who may ask
// ---------------------------------------------------------------------------

describe("2. who may ask: an admin alone", () => {
  test("everybody else is refused the list and the press, and nothing is written", async () => {
    await suggestions();
    const before = everything();
    const refused = {};
    for (const who of ["tess", "fern", "sana", "lloyd", "nadia", "claudia", "yusuf", "nico", "mo", "paula", "nobody", null]) {
      const read = await listAs(who);
      const press = await settleAs(who, "paula", { how: "not-now" });
      refused[who ?? "signed out"] = [read.status, press.status];
      assert.doesNotMatch(JSON.stringify(read.body), /PAULA-NOTE-ONE|SANA-ON-MO/, `${who} was shown a note`);
    }
    assert.deepEqual(refused, {
      tess: [403, 403],
      fern: [403, 403],
      sana: [403, 403],
      lloyd: [403, 403],
      nadia: [403, 403],
      claudia: [403, 403],
      yusuf: [403, 403],
      nico: [403, 403],
      mo: [403, 403],
      paula: [403, 403],
      nobody: [403, 403],
      "signed out": [401, 401],
    });
    assert.equal(everything(), before, "a refused press wrote something");
  });

  test("a view-as session is refused the press before anything is read, and the list is the member's, refused", async () => {
    await suggestions();
    const before = everything();
    assert.equal((await settleAs("zach", "paula", { how: "not-now" }, { viewAs: true })).status, 403);
    assert.equal((await settleAs("mo", "paula", { how: "not-now" }, { viewAs: true })).status, 403);
    assert.equal((await listAs("mo", { viewAs: true })).status, 403);
    assert.equal(everything(), before);
    const source = readFileSync(join(SRC, "app", "api", "admin", "committee-suggestions", "[uid]", "route.ts"), "utf8");
    assert.ok(source.indexOf("await assertNotImpersonating()") < source.indexOf("await getCurrentUser()"), "the view-as guard is not first");
  });

  test("an admin's press needs a how; an id that names no document is told so", async () => {
    await suggestions();
    const before = everything();
    assert.equal((await settleAs("zach", "paula", {})).status, 400);
    assert.equal((await settleAs("zach", "paula", { how: "prioritise" })).status, 400);
    assert.equal((await settleAs("zach", "a/b", { how: "not-now" })).status, 404);
    assert.deepEqual(await settleAs("zach", "nobody-at-all", { how: "not-now" }), { status: 200, body: { ok: true } });
    assert.equal(everything(), before);
  });

  test("a reader made anywhere but the module's own gate is refused", async () => {
    const forged = { kind: "admin", uid: "zach", viewer: { role: "admin" }, db: world.courseDb };
    await assert.rejects(() => committee.committeeRows(forged));
    await assert.rejects(() => committee.settleCommittee(forged, "paula", "not-now"));
    assert.equal(reader.forAdmin(w.sessionOf("tess"), world.courseDb), null);
  });
});

// ---------------------------------------------------------------------------
// 3. Not now
// ---------------------------------------------------------------------------

describe("3. Not now", () => {
  test("stamps every report holding an open suggestion about the person, through the store's patch, and sets nothing else", async () => {
    await suggestions();
    at("2027-02-19T11:15:00Z");
    assert.deepEqual(await settleAs("zach", "mo", { how: "not-now" }), { status: 200, body: { ok: true } });
    const line = { byUid: "zach", at: new Date("2027-02-19T11:15:00Z"), how: "not-now" };
    for (const path of [reportPath("fern"), reportPath("sana"), reportPath("fern", 2)]) {
      const report = world.db.read(path);
      assert.deepEqual(report.committeeSettled.mo, line, path);
      assert.ok(report.staffUids.includes("zach"), `${path}: who pressed cannot be found for a deletion`);
      assert.ok(report.aboutUids.includes("mo"), path);
    }
    assert.equal(world.db.read(reportPath("fern")).committeeSettled.paula, undefined, "Paula was settled with Mo");
    assert.deepEqual(await listed(), ["paula"]);
    assert.ok(!world.db.paths().some((path) => path.startsWith("memberConductFlags/")), "Not now set a flag");
    assert.equal(world.mail.length, 0, "somebody was emailed");
  });

  test("a suggestion in a report written later brings them back; the same report saved again keeps them settled", async () => {
    await sends("fern", [m("paula", { committee: true }, "PAULA-NOTE-ONE"), m("mo", { committee: true })]);
    await settleAs("zach", "mo", { how: "not-now" });
    await settleAs("zach", "paula", { how: "not-now" });
    assert.deepEqual(await listed(), []);
    // Fern saves week 1's report again, still suggesting both: nobody comes back.
    at("2027-02-09T20:30:00Z");
    await sends("fern", [m("paula", { committee: true }, "PAULA-NOTE-TWO"), m("mo", { committee: true })]);
    assert.deepEqual(await listed(), []);
    // A new report, after week 2, suggests Mo: Mo is back, with that note alone.
    at(WEEK_TWO);
    await sends("fern", [m("mo", { committee: true }, "MO-AGAIN")], "w02");
    const rows = (await listAs("zach")).body.people;
    assert.deepEqual(rows.map((row) => [row.uid, row.note, row.more]), [["mo", "MO-AGAIN", 0]]);
  });

  test("who pressed goes with their account; the line stays settled", async () => {
    await suggestions();
    await settleAs("zach", "paula", { how: "not-now" });
    await accountDeletion.clearSessionReports(world.courseDb, "zach");
    assert.equal(world.db.read(reportPath("fern")).committeeSettled.paula.byUid, null);
    assert.equal(world.db.read(reportPath("fern")).committeeSettled.paula.how, "not-now");
    const admin = reader.forAdmin(w.sessionOf("ottilie"), world.courseDb);
    assert.deepEqual((await committee.committeeRows(admin)).map((row) => row.uid), ["mo"]);
  });
});

// ---------------------------------------------------------------------------
// 4. Set Prioritise
// ---------------------------------------------------------------------------

describe("4. Set Prioritise", () => {
  const ABOUT = { kind: "course", termId: TERM, intakeId: INTAKE, courseId: null, runId: SPRING, label: "AGI Strategy, Spring 2027" };

  test("the flag route sets the flag as it always has; the list then settles the line as the flag", async () => {
    await suggestions();
    const flagged = await call("zach", flagRoute.POST, { uid: "paula" }, { body: { kind: "prioritise", about: ABOUT, reason: "PAULA-NOTE-ONE", lookAgainOn: "2027-06-01" }, course: true });
    assert.equal(flagged.status, 200);
    assert.deepEqual(Object.keys(flagged.body).sort(), ["id", "ok"]);
    assert.deepEqual(await settleAs("zach", "paula", { how: "flag" }), { status: 200, body: { ok: true } });
    assert.equal(world.db.read(reportPath("fern")).committeeSettled.paula.how, "flag");
    assert.deepEqual(await listed(), ["mo"]);
    const admin = await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("zach"), SPRING);
    assert.equal((await reader.notesAbout(admin, SPRING, "paula")).notes[0].settled.how, "flag");
  });

  test("with no note there is no reason to start from: the flag route refuses an empty one, and nothing is settled", async () => {
    await suggestions();
    const before = everything();
    const refused = await call("zach", flagRoute.POST, { uid: "mo" }, { body: { kind: "prioritise", about: ABOUT, reason: "", lookAgainOn: "2027-06-01" }, course: true });
    assert.equal(refused.status, 400);
    assert.equal(everything(), before);
    assert.deepEqual(await listed(), ["mo", "paula"]);
  });

  /** The flag form drawn as an admin opens it, with what it offers as text. */
  const drawForm = (props) =>
    textOf(
      renderToStaticMarkup(
        createElement(flagForm.default, { open: true, onClose() {}, uid: "paula", name: "Paula Grant", firstName: "Paula", entry: null, onSaved() {}, ...props }),
      ),
    );

  test("opened from the list, the form is held to the Prioritise kind; everywhere else it offers all three, as it always has", () => {
    const held = drawForm({ start: { kind: "prioritise", kindHeld: true, runId: SPRING, reason: "PAULA-NOTE-ONE" } });
    assert.match(held, /Prioritise/);
    assert.doesNotMatch(held, /Deprioritise|For the record/, "a kind other than Prioritise is offered from the list");
    for (const [why, props] of [
      ["the record's own form", {}],
      ["a start that does not hold its kind", { start: { kind: "prioritise", runId: SPRING, reason: "" } }],
    ]) {
      const all = drawForm(props);
      for (const kind of ["Prioritise", "Deprioritise", "For the record"]) assert.ok(all.includes(kind), `${why} lacks ${kind}`);
    }
    // Pure: the kinds offered.
    const start = { kind: "prioritise", kindHeld: true, runId: null, reason: "" };
    assert.deepEqual(flagForm.kindsOffered(null, start), ["prioritise"]);
    assert.deepEqual(flagForm.kindsOffered(null, { ...start, kindHeld: false }), ["prioritise", "deprioritise", "record"]);
    assert.deepEqual(flagForm.kindsOffered(null, undefined), ["prioritise", "deprioritise", "record"]);
    assert.deepEqual(flagForm.kindsOffered({ id: "x", kind: "record" }, start), ["prioritise", "deprioritise", "record"], "a flag being changed is held");
    // The view opens it so, and the form sends the held kind whatever else it holds.
    const view = readFileSync(join(SRC, "features", "admin", "flags", "SuggestedList.tsx"), "utf8").replace(/\s+/g, " ");
    assert.ok(view.includes('start={{ kind: "prioritise", kindHeld: true, runId: flagging.runId, reason: flagging.note }}'));
    const form = readFileSync(join(SRC, "features", "admin", "flags", "FlagForm.tsx"), "utf8").replace(/\s+/g, " ");
    assert.ok(form.includes("const sending = heldKind ?? kind;"));
    assert.ok(form.includes("await addFlag(uid, { kind: sending, about: chosen, reason, lookAgainOn });"));
  });

  test("the line is stamped as the flag only after the form says a Prioritise flag saved, and never for another kind", async () => {
    const stamped = [];
    const stamp = async (uid, how) => {
      stamped.push([uid, how]);
    };
    assert.equal(await suggestedList.stampAfterFlag("paula", { kind: "prioritise" }, stamp), "settled");
    assert.deepEqual(stamped, [["paula", "flag"]]);
    for (const saved of [{ kind: "deprioritise" }, { kind: "record" }, null, undefined]) {
      assert.equal(await suggestedList.stampAfterFlag("paula", saved, stamp), "left-open", String(saved?.kind));
    }
    assert.deepEqual(stamped, [["paula", "flag"]], "a line was stamped for a flag that is not Prioritise");
    // The form hands back what it saved only once the route answered: after the write, inside the try, never in the catch.
    const form = readFileSync(join(SRC, "features", "admin", "flags", "FlagForm.tsx"), "utf8").replace(/\s+/g, " ");
    const saved = form.indexOf("onSaved({ kind: sending });");
    assert.equal(form.split("onSaved(").length - 1, 1, "the form calls onSaved somewhere else");
    assert.ok(form.indexOf("await addFlag(uid,") < saved && form.indexOf("await changeFlag(uid,") < saved);
    assert.ok(saved < form.indexOf("} catch (err) {", saved), "onSaved is not inside the try");
    // The view: the stamp after a save goes through stampAfterFlag alone.
    const view = readFileSync(join(SRC, "features", "admin", "flags", "SuggestedList.tsx"), "utf8").replace(/\s+/g, " ");
    assert.ok(view.includes("onSaved={(saved) => void afterFlag(flagging, saved)}"));
    assert.ok(view.includes("const outcome = await stampAfterFlag(row.uid, saved, settleSuggested);"));
    assert.doesNotMatch(view, /settleSuggested\([^)]*"flag"/, "the view stamps the flag some other way");
  });

  test("the flag's save fails: nothing is stamped; the stamp fails after the flag saved: the line stays open and the row says so", async () => {
    await suggestions();
    // The flag route refuses (no reason): the form never says saved, so nothing reaches the stamp.
    const before = everything();
    const refused = await call("zach", flagRoute.POST, { uid: "paula" }, { body: { kind: "prioritise", about: ABOUT, reason: "", lookAgainOn: "2027-06-01" }, course: true });
    assert.equal(refused.status, 400);
    assert.equal(everything(), before);
    // The flag saves; the stamp does not land.
    assert.equal((await call("zach", flagRoute.POST, { uid: "paula" }, { body: { kind: "prioritise", about: ABOUT, reason: "PAULA-NOTE-ONE", lookAgainOn: "2027-06-01" }, course: true })).status, 200);
    const failing = async () => {
      throw new Error("no answer");
    };
    assert.equal(await suggestedList.stampAfterFlag("paula", { kind: "prioritise" }, failing), "not-caught-up");
    assert.equal(world.db.read(reportPath("fern")).committeeSettled?.paula, undefined, "the line reads settled");
    assert.deepEqual(await listed(), ["mo", "paula"]);
    // The row says the flag is saved and the list is not, and offers only Try again: no second flag, no Not now beside it.
    const row = { uid: "paula", name: "Paula Grant", where: "AGI Strategy Fellowship, Spring Tuesdays", visiting: "", runId: SPRING, by: "Fern Adler", when: "Tue 9 Feb, week 1", note: "PAULA-NOTE-ONE", more: 0, sessions: "No sessions counted yet" };
    const text = textOf(
      renderToStaticMarkup(
        createElement(suggestedList.SuggestedPanel, {
          rows: [row],
          busy: new Set(),
          problems: new Map([["paula", suggestedList.SUGGESTED_WORDS.notCaughtUp]]),
          flagSaved: new Set(["paula"]),
          onSetPrioritise() {},
          onNotNow() {},
          onTryAgain() {},
        }),
      ),
    );
    assert.ok(text.includes("No sessions counted yet Try again The Prioritise flag is saved, but this list didn’t catch up. Try again to take them off it."), text);
    assert.doesNotMatch(text.slice(text.indexOf("Paula Grant"), text.indexOf("Try again")), /Set Prioritise|Not now/);
    assert.doesNotMatch(text, /Press Not now/);
    // Try again stamps the flag through the same rule, and the line is settled as the flag.
    const view = readFileSync(join(SRC, "features", "admin", "flags", "SuggestedList.tsx"), "utf8").replace(/\s+/g, " ");
    assert.ok(view.includes('onTryAgain={(row) => void afterFlag(row, { kind: "prioritise" })}'));
    const through = async (uid, how) => {
      const answer = await settleAs("zach", uid, { how });
      if (answer.status !== 200) throw new Error(answer.body.error);
    };
    assert.equal(await suggestedList.stampAfterFlag("paula", { kind: "prioritise" }, through), "settled");
    assert.equal(world.db.read(reportPath("fern")).committeeSettled.paula.how, "flag");
    assert.deepEqual(await listed(), ["mo"]);
  });

  test("the flag form starts where it is told, and opens as it always has for every other caller", () => {
    const courses = [
      { termId: "autumn", intakeId: "one", courseId: null, runId: "run-a", label: "A" },
      { termId: TERM, intakeId: INTAKE, courseId: null, runId: SPRING, label: "B" },
    ];
    assert.equal(flagForm.courseChoiceFor(courses, SPRING), `course:${TERM}:${INTAKE}`);
    assert.equal(flagForm.courseChoiceFor(courses, "not-offered"), "");
    assert.equal(flagForm.courseChoiceFor(courses, null), "");
    const form = readFileSync(join(SRC, "features", "admin", "flags", "FlagForm.tsx"), "utf8");
    // Only a new flag starts anywhere; a flag being changed opens as it is.
    assert.match(form, /const begin = entry \? null : \(start \?\? null\);/);
    assert.match(form, /useState<FlagKind \| null>\(entry\?\.kind \?\? begin\?\.kind \?\? null\)/);
    assert.match(form, /useState\(entry\?\.reason \?\? begin\?\.reason \?\? ""\)/);
    // The admin's own choice of what it is about is never replaced.
    assert.match(form, /setAbout\(\(chosen\) => chosen \|\| startsAbout\)/);
    // Every other caller hands no start.
    const card = readFileSync(join(SRC, "features", "admin", "flags", "FlagsCard.tsx"), "utf8");
    assert.doesNotMatch(card, /\bstart=/);
  });
});

// ---------------------------------------------------------------------------
// 5. The page
// ---------------------------------------------------------------------------

describe("5. the page", () => {
  test("two views, each its own address: Every flag by default, the second only when asked", async () => {
    const suggested = await flagsPage.default({ searchParams: Promise.resolve({ view: "suggested" }) });
    assert.equal(suggested.type.name, "SuggestedList");
    const every = await flagsPage.default({ searchParams: Promise.resolve({}) });
    assert.equal(every.type.name, "FlagsList");
    assert.equal(every.props.views.props.current, "every");
    for (const view of [undefined, "", "every", "SUGGESTED", ["every", "suggested"]]) assert.equal(flagViews.flagsViewOf(view), "every", String(view));
    assert.equal(flagViews.flagsViewOf(["suggested"]), "suggested");
    assert.deepEqual(flagViews.flagsViewLinks(4), [
      { key: "every", label: "Every flag", href: "/admin/flags" },
      { key: "suggested", label: "Suggested for the committee", href: "/admin/flags?view=suggested", count: 4 },
    ]);
    assert.equal("count" in flagViews.flagsViewLinks(null)[1], false);
  });

  test("the list in its words: who, where, when, the note or none, how many more, the record, the two buttons, what each does and who sees none of it", () => {
    const rows = [
      { uid: "mo", name: "Mo Lindgren", where: "AGI Strategy Fellowship, Spring Tuesdays", visiting: "", runId: SPRING, by: "Fern Adler", when: "Tue 16 Feb, week 2", note: "", more: 2, sessions: "2 of 2 sessions" },
      { uid: "paula", name: "Paula Grant", where: "AGI Strategy Fellowship, Spring Tuesdays", visiting: "Visiting from Spring Thursdays", runId: SPRING, by: "Fern Adler", when: "Tue 9 Feb, week 1", note: "PAULA-NOTE-ONE", more: 0, sessions: "No sessions counted yet" },
    ];
    const draw = (shown, problems = new Map()) =>
      textOf(renderToStaticMarkup(createElement(suggestedList.SuggestedPanel, { rows: shown, busy: new Set(), problems, onSetPrioritise() {}, onNotNow() {} })));
    const text = draw(rows, new Map([["paula", suggestedList.SUGGESTED_WORDS.notCaughtUp]]));
    for (const said of [
      "Suggested for the committee Facilitators picked these people out after a session.",
      "Person Suggested by Their note Record so far Decide",
      "Mo Lindgren AGI Strategy Fellowship, Spring Tuesdays Fern Adler Tue 16 Feb, week 2 No note written and 2 more 2 of 2 sessions Set Prioritise Not now",
      "Paula Grant AGI Strategy Fellowship, Spring Tuesdays Visiting from Spring Thursdays Fern Adler Tue 9 Feb, week 1 “PAULA-NOTE-ONE” No sessions counted yet Set Prioritise Not now",
      "The Prioritise flag is saved, but this list didn’t catch up. Try again to take them off it.",
      "Set Prioritise Opens the flag with the facilitator’s note as its reason, for you to change or finish. Only admins see the flag.",
      "Not now Takes them off this list and sets no flag. They come back if a facilitator suggests them in another session report.",
      "Leads and facilitators don’t see this list or what you decide. Nobody is emailed, and the person isn’t told.",
    ]) {
      assert.ok(text.includes(said), `the list does not say: ${said}\n${text}`);
    }
    assert.doesNotMatch(text, /None of them has a flag yet/);
    const empty = draw([]);
    assert.ok(empty.includes("Nobody is waiting here."), empty);
    assert.doesNotMatch(empty, /Person Suggested by/);
    // A row's name leads to the person's record, whose crumb leads back to this view.
    const html = renderToStaticMarkup(createElement(suggestedList.SuggestedPanel, { rows, busy: new Set(), problems: new Map(), onSetPrioritise() {}, onNotNow() {} }));
    assert.ok(html.includes('href="/admin/members/mo?from=suggested"'));
    assert.doesNotMatch(html, /from=flags/);
    assert.equal(flagViews.recordFromSuggested("a b"), "/admin/members/a%20b?from=suggested");
    assert.equal(suggestedList.firstWordOf("Paula Grant"), "Paula");
  });

  test("the record opened from this view leads back to it; from Every flag, back to Every flag; from anywhere else, to Accounts", () => {
    const page = readFileSync(join(SRC, "app", "(app)", "admin", "(admin-only)", "members", "[uid]", "page.tsx"), "utf8");
    assert.ok(page.includes('from={from === "flags" || from === "suggested" ? from : "accounts"}'));
    const item = readFileSync(join(SRC, "features", "admin", "MemberItem.tsx"), "utf8").replace(/\s+/g, " ");
    assert.ok(item.includes('export type PersonCrumbFrom = "accounts" | "flags" | "suggested";'));
    assert.ok(item.includes('{from === "suggested" ? ( <Link href="/admin/flags?view=suggested">Flags</Link> ) : from === "flags" ? ( <Link href="/admin/flags">Flags</Link> ) : ( <Link href="/admin/members">Accounts</Link> )}'));
    assert.equal(flagViews.FLAGS_VIEW_HREF.suggested, "/admin/flags?view=suggested");
  });

  test("its stylesheet ends with a phone block, and a person's name is a 44px target there", () => {
    const css = readFileSync(join(SRC, "features", "admin", "flags", "SuggestedList.module.css"), "utf8");
    const phone = css.slice(css.lastIndexOf("@media (max-width:"));
    assert.ok(phone.length > 0 && css.trimEnd().endsWith("}"));
    assert.match(phone.slice(phone.indexOf(".name {")), /min-height: 2\.75rem;/);
  });
});
