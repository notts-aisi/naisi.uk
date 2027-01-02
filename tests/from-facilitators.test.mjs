/**
 * "From facilitators" on a person's panel, and the course's leads' two lines
 * on an intake's Home: after a second "Hadn’t done the reading" note ("Mark as
 * spoken to", "Undo"), and a hand a facilitator asked for in a report
 * ("Done").
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *   POST, DELETE .../programmes/[programmeId]/people/[uid]/spoken-to
 *   POST         .../programmes/[programmeId]/reports/[reportId]/follow-up
 *   src/lib/courses/facilitatorNotes/leadLines.ts      the two writers, through the store's patches
 *   src/lib/courses/personPage/fromFacilitators.ts     the card's loader
 *   src/lib/applications/intakes/home/noteLines.ts     Home's two lines
 *
 * ## What this guards
 *
 *  1. THE WORDS, pure: "twice" and "{n} times", who wrote the notes and in
 *     which weeks, who spoke to them (the day alone once that account is
 *     gone), who wrote each note, and who reads them, for a lead (every other
 *     lead named after "you") and for an admin.
 *  2. THE LINE'S RULE: one note, no line; two sessions, the line; spoken to,
 *     gone; a third note after, back ("3 times"); undo, back. A note the
 *     register no longer supports counts for nothing while it says so.
 *  3. WHO MAY PRESS: an admin and every lead who stands; nobody else, never a
 *     view-as session, never about the reader, nothing on a combined form's
 *     course. Every write goes through the store's patch.
 *  4. THE CARD, drawn on the People page's panel and the person's page, for
 *     the lead, a second lead and an admin; nothing for anybody else, and
 *     nothing about the reader themselves.
 *  5. A HAND ASKED FOR: the line, Done, gone; never the reader's own report;
 *     a report of another course is not here.
 *  6. EVERY PRESS ON HOME SENDS TO A ROUTE THE VIEW-AS GUARD LISTS.
 *
 * Real: the routes, the loaders, the reader, the store, the pages, against
 * the in-memory store of the intake hub's world (`tests/lib/intakeHubWorld.mjs`).
 * Every address is `example.com`.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { AGI, INTAKE, INTAKE_PATH, ROUND, RUN, SPRING, TERM, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO, "src");

/** During Spring Tuesdays' first, second and third sessions (7:30pm in London). */
const WEEK = {
  1: new Date("2027-02-09T19:30:00Z"),
  2: new Date("2027-02-16T19:30:00Z"),
  3: new Date("2027-02-23T19:30:00Z"),
};
/** A while after the third session, noon in London. */
const AFTER = new Date("2027-03-06T12:00:00Z");

mock.timers.enable({ apis: ["Date"], now: WEEK[1] });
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

const w = await makeWeeksTabWorld("__fromFacilitators", [["firebase-admin/firestore", FIRESTORE]]);
const { world, call, courseRoute, loadTs, draw, tabsPage } = w;

const reportRoute = await courseRoute("groups", "[groupId]", "session-report");
const spokenRoute = await w.formRoute("programmes", "[programmeId]", "people", "[uid]", "spoken-to");
const followRoute = await w.formRoute("programmes", "[programmeId]", "reports", "[reportId]", "follow-up");
const words = await loadTs(join("lib", "courses", "facilitatorNotes", "leadWords.ts"));
const reader = await loadTs(join("lib", "courses", "facilitatorNotes", "reader.ts"));
const { noteLinesOf } = await loadTs(join("lib", "applications", "intakes", "home", "noteLines.ts"));
const { fromFacilitatorsOf } = await loadTs(join("lib", "courses", "personPage", "fromFacilitators.ts"));
const { reportAnchorId } = await loadTs(join("lib", "courses", "sessionReports", "words.ts"));
const peoplePage = await tabsPage("people", "page.tsx");
const homePage = await tabsPage("home", "page.tsx");
const personPage = (await loadTs(join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "people", "[uid]", "page.tsx"))).default;

const registerPath = (week) => `courseAttendance/${SPRING}__${TUESDAYS}__w0${week}`;
const reportPath = (writer, week) => `courseSessionReports/${SPRING}__${TUESDAYS}__w0${week}__${writer}`;
const intake = { roundId: TERM, programmeId: INTAKE };

/** Spring Tuesdays with a second facilitator, three weeks and three registers: Mo came every week, Gwen in weeks 1 and 3. */
function fresh() {
  w.reset(intakeHubSeed());
  at(WEEK[1]);
  world.db.poke(`courseRuns/${SPRING}`, {
    weekPlan: [1, 2, 3].map((weekNumber) => ({ kind: "week", weekNumber, weekId: `w0${weekNumber}` })),
  });
  world.db.seed("users/sana", account("sana", "Sana Thistlewood"));
  world.db.poke(`courseGroups/${TUESDAYS}`, { facilitatorUids: ["fern", "sana"] });
  for (const [week, records] of [
    [1, { mo: "present", gwen: "present" }],
    [2, { mo: "present", gwen: "absent" }],
    [3, { mo: "present", gwen: "present" }],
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
      pushedAt: new Date(WEEK[week].getTime() - 30 * 60_000),
      pushedByUid: "fern",
    });
  }
}

const put = (who, body) => call(who, reportRoute.PUT, { groupId: TUESDAYS }, { body, course: true });
const notRead = (uid, note = "") => ({ uid, notRead: true, stoodOut: false, committee: false, note });

/** One facilitator's report on one week: its notes, then its three questions. */
async function report(who, week, mentions, answers = {}) {
  at(WEEK[week]);
  const one = await put(who, { sessionKey: `w0${week}`, part: "people", mentions });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  const two = await put(who, { sessionKey: `w0${week}`, part: "questions", answers: { howWord: "well", forLead: "", ...answers } });
  assert.equal(two.status, 200, JSON.stringify(two.body));
  at(AFTER);
}

const spoken = (who, uid, { method = "POST", body, viewAs = false, params = intake } = {}) =>
  call(who, spokenRoute[method], { ...params, uid }, { body, course: true, viewAs });
const followUp = (who, reportId, { viewAs = false, params = intake } = {}) =>
  call(who, followRoute.POST, { ...params, reportId }, { course: true, viewAs });

/** Home's lines for `who`, as the home's loader gathers them. */
const homeLines = (who) =>
  noteLinesOf(world.courseDb, w.sessionOf(who), { runId: SPRING, termId: TERM, intakeId: INTAKE, base: INTAKE_PATH });
const cardFor = (who, uid, firstName = "Mo") =>
  fromFacilitatorsOf(world.courseDb, w.sessionOf(who), { runId: SPRING, uid, firstName, termId: TERM, intakeId: INTAKE });

/** Yusuf, SU-recognised committee, beside Tess as a second lead of the intake. */
function withSecondLead(uid = "yusuf") {
  const path = `admissionRounds/${TERM}`;
  const term = world.db.read(path);
  world.db.poke(path, { programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], coLeadUids: [uid] } } });
}

beforeEach(() => fresh());

// ---------------------------------------------------------------------------
// 1. The words
// ---------------------------------------------------------------------------

describe("1. the words, pure", () => {
  test("twice, then a count; who wrote the notes and in which weeks", () => {
    assert.equal(words.notedTitleWords("Mo Lindgren", 2), "Mo Lindgren has been noted as not prepared twice. Talk to them.");
    assert.equal(words.notedTitleWords("Mo Lindgren", 3), "Mo Lindgren has been noted as not prepared 3 times. Talk to them.");
    assert.equal(words.notedPromptWords(2), "Noted as not prepared twice. Talk to them.");
    assert.equal(words.notedPromptWords(4), "Noted as not prepared 4 times. Talk to them.");
    assert.equal(words.notedByWords(["Fern Adler"], false, [2, 1]), "By Fern Adler, in weeks 1 and 2.");
    assert.equal(words.notedByWords(["Fern Adler", "Sana Thistlewood"], true, [1, 2, 4]), "By Fern Adler, Sana Thistlewood and a former facilitator, in weeks 1, 2 and 4.");
    assert.equal(words.notedByWords([], true, [3, 3]), "By a former facilitator, in week 3.");
    assert.equal(words.notedByWords([], false, [1, 2]), "In weeks 1 and 2.");
    assert.equal(words.notesCountWords(1), "1 note");
    assert.equal(words.notesCountWords(3), "3 notes");
  });

  test("who spoke to them, by who pressed; the day alone once that account has gone", () => {
    const day = new Date("2027-04-19T10:00:00Z");
    assert.equal(words.spokeToWords("Perpetua", day), "Perpetua spoke to them on Mon 19 Apr.");
    assert.equal(words.spokeToWords(null, day), "Spoken to on Mon 19 Apr.");
    assert.equal(words.notedAgainWords("Mo"), "If Mo is noted again after this, Home asks again.");
  });

  test("each note's head and writer", () => {
    assert.equal(words.noteWhenWords(2, new Date("2027-02-16T18:00:00Z")), "Week 2 · Tue 16 Feb");
    assert.equal(words.noteWhenWords(2, null), "Week 2");
    assert.equal(words.noteKindsWords({ notRead: true, stoodOut: false, committee: false }), "Hadn’t done the reading");
    assert.equal(words.noteKindsWords({ notRead: false, stoodOut: true, committee: true }), "Stood out, One for the committee");
    assert.equal(words.noteByWords("Fern Adler", "Riverside", false), "Fern Adler, Riverside’s facilitator");
    assert.equal(words.noteByWords("Ines Calder", "Riverside", true), "Ines Calder, covering Riverside’s session");
    assert.equal(words.noteByWords(null, "Riverside", false), "A former facilitator of Riverside");
  });

  test("who reads them: a lead is 'you', every other lead named, the verb agreeing; an admin reads the role", () => {
    const tess = { uid: "tess", firstName: "Tess" };
    const odile = { uid: "odile", firstName: "Odile" };
    const tail = "Mo isn’t told about them, and neither is the group. “Stood out” and “One for the committee” notes show here too.";
    assert.equal(words.fromFacilitatorsFootWords([tess], "tess", "Mo"), `Only you and the admins read these. ${tail}`);
    assert.equal(words.fromFacilitatorsFootWords([tess, odile], "odile", "Mo"), `Only you, Tess and the admins read these. ${tail}`);
    assert.equal(words.fromFacilitatorsFootWords([tess], "uid-admin", "Mo"), "Only the course’s lead and the admins read these. Mo isn’t told about them, and neither is the group.");
    assert.equal(words.fromFacilitatorsFootWords([tess, odile], "uid-admin", "Mo"), "Only the course’s leads and the admins read these. Mo isn’t told about them, and neither is the group.");
    assert.equal(words.fromFacilitatorsFootWords([], "uid-admin", "Mo"), "Only the admins read these. Mo isn’t told about them, and neither is the group.");
  });

  test("a hand asked for", () => {
    assert.equal(words.handAskedWords("Fern", 2), "Fern asked for a hand in the week 2 report");
    assert.equal(words.handAskedWords(null, 2), "A former facilitator asked for a hand in the week 2 report");
    assert.equal(words.handAskedWords("", 2), "A facilitator asked for a hand in the week 2 report");
    assert.equal(words.handNoteWords("  Two of them want more examples.  "), "“Two of them want more examples.”");
    assert.equal(words.handNoteWords(""), null);
  });
});

// ---------------------------------------------------------------------------
// 2. The line's rule
// ---------------------------------------------------------------------------

const secondLines = async (who = "tess") => (await homeLines(who)).filter((line) => line.key.startsWith("second-note:"));

describe("2. the line after a second note: shown, spoken to, back again", () => {
  test("one note, no line; two sessions, the line, with who wrote them and the weeks", async () => {
    await report("fern", 1, [notRead("mo", "Had not opened the readings.")]);
    assert.deepEqual(await secondLines(), []);
    await report("sana", 2, [notRead("mo")]);
    const [line] = await secondLines();
    assert.equal(line.title, "Mo Lindgren has been noted as not prepared twice. Talk to them.");
    assert.equal(line.detail, "By Fern Adler and Sana Thistlewood, in weeks 1 and 2.");
    assert.equal(line.tone, "warning");
    assert.deepEqual(line.action, { href: `${INTAKE_PATH}/people?person=mo`, label: "Read the notes" });
    assert.equal(line.press.label, "Mark as spoken to");
    assert.equal(line.press.method, "POST");
    assert.equal("quiet" in line.press, false);
    assert.equal(line.press.action, `/api/admissions/forms/${TERM}/programmes/${INTAKE}/people/mo/spoken-to`);
  });

  test("spoken to takes the line away; a third note brings it back; undo brings it back", async () => {
    await report("fern", 1, [notRead("mo")]);
    await report("fern", 2, [notRead("mo")]);
    const pressed = await spoken("tess", "mo");
    assert.deepEqual(pressed, { status: 200, body: { ok: true } });
    assert.deepEqual(await secondLines(), []);
    // Each report holding the note carries who pressed and when, through the store's patch.
    for (const week of [1, 2]) {
      const stored = world.db.read(reportPath("fern", week));
      assert.deepEqual(stored.spokenTo.mo.byUid, "tess");
      assert.equal(new Date(stored.spokenTo.mo.at).getTime(), AFTER.getTime());
      assert.deepEqual(stored.staffUids, ["tess"]);
      assert.ok(stored.aboutUids.includes("mo"));
    }
    // The notes stay.
    assert.equal((await cardFor("tess", "mo")).notes.length, 2);
    // A third note: the line comes back, counting every session.
    await report("fern", 3, [notRead("mo")]);
    const [again] = await secondLines();
    assert.equal(again.title, "Mo Lindgren has been noted as not prepared 3 times. Talk to them.");
    assert.equal("spokenTo" in world.db.read(reportPath("fern", 3)), false, "a report written after the press carries no stamp");
    // Marked again, then undone: only the later press's stamp goes.
    const later = new Date("2027-04-20T09:00:00Z");
    at(later);
    assert.equal((await spoken("zach", "mo")).status, 200);
    assert.deepEqual(world.db.read(reportPath("fern", 3)).spokenTo.mo.byUid, "zach");
    assert.deepEqual(await secondLines(), []);
    const undone = await spoken("tess", "mo", { method: "DELETE", body: { at: later.toISOString() } });
    assert.deepEqual(undone, { status: 200, body: { ok: true } });
    assert.equal("mo" in (world.db.read(reportPath("fern", 3)).spokenTo ?? {}), false);
    assert.equal(world.db.read(reportPath("fern", 1)).spokenTo.mo.byUid, "tess", "an earlier press's stamps stay");
    assert.equal((await secondLines()).length, 1);
    assert.deepEqual(world.db.read(reportPath("fern", 3)).staffUids, []);
  });

  test("a note the register no longer supports counts for nothing while it says so", async () => {
    await report("fern", 1, [notRead("mo")]);
    await report("fern", 2, [notRead("mo")]);
    assert.equal((await secondLines()).length, 1);
    world.db.poke(registerPath(2), { records: { mo: "absent", gwen: "absent" } });
    assert.deepEqual(await secondLines(), []);
    assert.equal((await cardFor("tess", "mo")).notes.length, 1);
    assert.equal((await spoken("tess", "mo")).status, 200);
    assert.equal("spokenTo" in world.db.read(reportPath("fern", 1)), false, "nothing is open, so nothing is stamped");
    world.db.poke(registerPath(2), { records: { mo: "present", gwen: "absent" } });
    assert.equal((await secondLines()).length, 1);
  });

  test("two presses at once, by two leads: each report is stamped once, by one of them, and the later press writes nothing", async () => {
    withSecondLead();
    await report("fern", 1, [notRead("mo")]);
    await report("fern", 2, [notRead("mo")]);
    const writesBefore = world.db.stats.writes.length;
    const answers = await Promise.all([spoken("tess", "mo"), spoken("yusuf", "mo")]);
    assert.deepEqual(answers, [{ status: 200, body: { ok: true } }, { status: 200, body: { ok: true } }], "both are answered as done");
    const stamps = [1, 2].map((week) => world.db.read(reportPath("fern", week)).spokenTo.mo);
    assert.equal(new Set(stamps.map((stamp) => stamp.byUid)).size, 1, "the two reports carry two pressers");
    assert.ok(["tess", "yusuf"].includes(stamps[0].byUid));
    const reportWrites = world.db.stats.writes.slice(writesBefore).filter((write) => JSON.stringify(write).includes("courseSessionReports/"));
    assert.equal(reportWrites.length, 2, `the reports were written ${reportWrites.length} times`);
    // Pressed again, once nothing is open: nothing is written.
    const settled = world.db.stats.writes.length;
    assert.deepEqual(await spoken("yusuf", "mo"), { status: 200, body: { ok: true } });
    assert.equal(world.db.stats.writes.length, settled);
  });

  test("a report whose part one was saved and never sent is never stamped, though it holds the same note", async () => {
    await report("fern", 1, [notRead("mo")]);
    await report("fern", 2, [notRead("mo")]);
    // Sana saves the notes of week 3 and never sends the questions: the report is not sent.
    at(WEEK[3]);
    const saved = await put("sana", { sessionKey: "w03", part: "people", mentions: [notRead("mo", "Said the readings did not load.")] });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    at(AFTER);
    assert.equal((await secondLines()).length, 1, "the line counts the two sent reports");
    assert.equal((await spoken("tess", "mo")).status, 200);
    assert.equal(world.db.read(reportPath("fern", 1)).spokenTo.mo.byUid, "tess");
    assert.equal(world.db.read(reportPath("fern", 2)).spokenTo.mo.byUid, "tess");
    const unsent = world.db.read(reportPath("sana", 3));
    assert.ok(unsent, "the saved part one is not there to be left alone");
    assert.equal("mo" in (unsent.spokenTo ?? {}), false, "a report never sent was stamped");
    assert.equal((unsent.staffUids ?? []).includes("tess"), false);
  });
});

// ---------------------------------------------------------------------------
// 3. Who may press
// ---------------------------------------------------------------------------

describe("3. who may mark a talk, and undo one", () => {
  beforeEach(async () => {
    await report("fern", 1, [notRead("mo")]);
    await report("fern", 2, [notRead("mo")]);
  });

  test("the lead, a second lead who stands and an admin; nobody else, and nothing is written for a refusal", async () => {
    const before = JSON.stringify(world.db.read(reportPath("fern", 1)));
    const refused = {};
    for (const who of [null, "nadia", "claudia", "lloyd", "fern", "kai", "mo", "yusuf", "nobody"]) {
      const answer = await spoken(who, "mo");
      refused[who ?? "signed out"] = answer.status;
    }
    assert.deepEqual(refused, { "signed out": 401, nadia: 404, claudia: 404, lloyd: 403, fern: 404, kai: 404, mo: 404, yusuf: 404, nobody: 404 });
    assert.equal(JSON.stringify(world.db.read(reportPath("fern", 1))), before);
    // A view-as session is refused first, even as the lead.
    assert.equal((await spoken("tess", "mo", { viewAs: true })).status, 403);
    assert.equal((await spoken("tess", "mo", { method: "DELETE", body: { at: AFTER.toISOString() }, viewAs: true })).status, 403);
    assert.equal(JSON.stringify(world.db.read(reportPath("fern", 1))), before);
    // A second lead who stands marks it as the lead does.
    withSecondLead("yusuf");
    assert.equal((await spoken("yusuf", "mo")).status, 200);
    assert.equal(world.db.read(reportPath("fern", 1)).spokenTo.mo.byUid, "yusuf");
  });

  test("a second lead below the lead's bar is no lead, and the reviewer is told it is not theirs", async () => {
    withSecondLead("nico");
    assert.equal((await spoken("nico", "mo")).status, 404);
    assert.equal((await spoken("lloyd", "mo")).body.error, "Only a lead of this course or an admin can do this.");
    assert.equal("spokenTo" in world.db.read(reportPath("fern", 1)), false);
  });

  test("never about the reader; an undo must say which press", async () => {
    const own = await spoken("zach", "zach");
    assert.deepEqual(own, { status: 400, body: { error: "Notes about you are for an admin or another lead." } });
    for (const body of [undefined, {}, { at: "yesterday" }, { at: 5 }]) {
      assert.equal((await spoken("tess", "mo", { method: "DELETE", body })).status, 400, JSON.stringify(body));
    }
  });

  test("a course of a combined form has no lines to press: refused for everybody its gate admits", async () => {
    const autumn = { roundId: ROUND, programmeId: AGI };
    for (const who of ["zach", "claudia"]) {
      const answer = await spoken(who, "chloe", { params: autumn });
      // CHANGED ON PURPOSE: this said "Nothing from facilitators is kept on this course.", untrue of a combined form's
      // course, whose session reports keep the eight questions. It answers as the other intake-only routes do.
      assert.deepEqual(answer, { status: 404, body: { error: "Not found" } }, who);
      assert.deepEqual(await followUp(who, `${RUN.agi}__x__w01__rahul`, { params: autumn }), { status: 404, body: { error: "Not found" } }, who);
    }
    assert.deepEqual(await noteLinesOf(world.courseDb, w.sessionOf("claudia"), { runId: RUN.agi, termId: ROUND, intakeId: AGI, base: "/x" }), []);
  });

  test("the route writes only through the store's patch, after the view-as guard, the term's gate and the notes' own", () => {
    const route = readFileSync(join(SRC, "app", "api", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "people", "[uid]", "spoken-to", "route.ts"), "utf8");
    for (const method of ["POST", "DELETE"]) {
      const body = route.slice(route.indexOf(`export async function ${method}(`));
      assert.match(body, /^export async function \w+\([^)]*\) \{\s*const blocked = await assertNotImpersonating\(\);\s*if \(blocked\) return blocked;/);
    }
    assert.match(route, /await loadHubProgrammeRun\(db, user, roundId, programmeId\)[\s\S]*await forLeadOrAdmin\(db, user, run\.id\)/);
    const lines = readFileSync(join(SRC, "lib", "courses", "facilitatorNotes", "leadLines.ts"), "utf8");
    assert.match(lines, /tx\.update\(snap\.ref, spokenToPatch\(data, uid, \{ byUid: reader\.uid, at: now \}\)\);/);
    assert.match(lines, /tx\.update\(snap\.ref, spokenToPatch\(data, uid, null\)\);/);
    assert.match(lines, /tx\.update\(snap\.ref, followUpPatch\(data, \{ doneByUid: reader\.uid, doneAt: now \}\)\);/);
  });

  test("nobody is emailed", async () => {
    const before = world.mail.length;
    assert.equal((await spoken("tess", "mo")).status, 200);
    assert.equal((await spoken("tess", "mo", { method: "DELETE", body: { at: AFTER.toISOString() } })).status, 200);
    assert.equal(world.mail.length, before);
  });
});

// ---------------------------------------------------------------------------
// 4. The card
// ---------------------------------------------------------------------------

describe("4. the card on the person's panel and page", () => {
  beforeEach(async () => {
    await report("fern", 1, [notRead("mo", "Could not say what either reading argued."), { uid: "gwen", notRead: false, stoodOut: true, committee: true, note: "Kept the pairs going." }]);
    await report("sana", 2, [notRead("mo")]);
  });

  test("the lead reads every note about the person on this course, newest first, with the prompt and who reads them", async () => {
    const card = await cardFor("tess", "mo");
    assert.equal(card.count, "2 notes");
    assert.equal(card.prompt, "Noted as not prepared twice. Talk to them.");
    assert.equal(card.spoken, null);
    assert.deepEqual(card.notes.map((note) => [note.when, note.kinds, note.note, note.by]), [
      ["Week 2 · Tue 16 Feb", "Hadn’t done the reading", "", "Sana Thistlewood, Spring Tuesdays’s facilitator"],
      ["Week 1 · Tue 9 Feb", "Hadn’t done the reading", "Could not say what either reading argued.", "Fern Adler, Spring Tuesdays’s facilitator"],
    ]);
    assert.equal(card.foot, "Only you and the admins read these. Mo isn’t told about them, and neither is the group. “Stood out” and “One for the committee” notes show here too.");
    assert.equal(card.action, `/api/admissions/forms/${TERM}/programmes/${INTAKE}/people/mo/spoken-to`);
    // "Stood out" and "One for the committee" show too.
    const gwen = await cardFor("tess", "gwen", "Gwen");
    assert.deepEqual(gwen.notes.map((note) => note.kinds), ["Stood out, One for the committee"]);
    assert.equal(gwen.prompt, null);
  });

  test("an admin reads it with the admins' foot; a second lead is 'you' and names the lead", async () => {
    assert.equal((await cardFor("zach", "mo")).foot, "Only the course’s lead and the admins read these. Mo isn’t told about them, and neither is the group.");
    withSecondLead("yusuf");
    assert.match((await cardFor("yusuf", "mo")).foot, /^Only you, Tess and the admins read these\./);
    assert.match((await cardFor("tess", "mo")).foot, /^Only you, Yusuf and the admins read these\./);
    assert.match((await cardFor("zach", "mo")).foot, /^Only the course’s leads and the admins read these\./);
  });

  test("after the press: who spoke to them and when, Undo with that press's time, and that another note asks again", async () => {
    at(new Date("2027-04-19T10:00:00Z"));
    assert.equal((await spoken("tess", "mo")).status, 200);
    const card = await cardFor("zach", "mo");
    assert.equal(card.prompt, null);
    assert.deepEqual(card.spoken, {
      line: "Tess spoke to them on Mon 19 Apr.",
      at: "2027-04-19T10:00:00.000Z",
      again: "If Mo is noted again after this, Home asks again.",
    });
    // Who pressed has since gone: the day alone.
    world.db.poke(reportPath("fern", 1), { spokenTo: { mo: { byUid: null, at: new Date("2027-04-19T10:00:00Z") } } });
    world.db.poke(reportPath("sana", 2), { spokenTo: { mo: { byUid: null, at: new Date("2027-04-19T10:00:00Z") } } });
    assert.equal((await cardFor("zach", "mo")).spoken.line, "Spoken to on Mon 19 Apr.");
  });

  test("nobody else is given the card: not another course's lead, the reviewer, a facilitator, the person or anybody on nothing", async () => {
    for (const who of ["nadia", "claudia", "lloyd", "fern", "sana", "kai", "mo", "gwen", "yusuf", "nobody"]) {
      assert.equal(await cardFor(who, "mo"), null, who);
    }
  });

  test("never about the reader: a second lead noted after a session reads nothing about themselves, and is not on Home", async () => {
    withSecondLead("yusuf");
    for (const week of [1, 2]) {
      world.db.seed(`courseSessionReports/${SPRING}__${TUESDAYS}__w0${week}__kai`, storedReport(week, "kai", [notRead("yusuf")]));
      world.db.poke(registerPath(week), { records: { ...world.db.read(registerPath(week)).records, yusuf: "present" } });
    }
    assert.equal(await cardFor("yusuf", "yusuf", "Yusuf"), null);
    assert.equal((await reader.notesAbout(await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("yusuf"), SPRING), SPRING, "yusuf")).notes.length, 0);
    assert.deepEqual((await secondLines("yusuf")).map((line) => line.key), ["second-note:mo"]);
    // The lead reads them, and is asked to talk to them.
    assert.equal((await cardFor("tess", "yusuf", "Yusuf")).notes.length, 2);
    assert.deepEqual((await secondLines("tess")).map((line) => line.key).sort(), ["second-note:mo", "second-note:yusuf"]);
    assert.equal((await spoken("yusuf", "yusuf")).status, 400);
  });

  test("drawn on the People page's panel and on the person's page, once at each width", async () => {
    const panel = await draw("tess", peoplePage, intake, { searchParams: { person: "mo" } });
    assert.match(panel.text, /From facilitators/);
    assert.match(panel.text, /Noted as not prepared twice\. Talk to them\./);
    assert.match(panel.text, /Mark as spoken to/);
    assert.match(panel.text, /Could not say what either reading argued\./);
    assert.match(panel.text, /Only you and the admins read these\./);
    // The card sits under the actions and before Sessions, as the panel draws it.
    assert.ok(panel.text.indexOf("From facilitators") < panel.text.indexOf("Sessions"), "the card comes before Sessions");
    const page = await draw("tess", personPage, { ...intake, uid: "mo" });
    assert.equal((page.html.match(/id="panel-from-facilitators-mo"/g) ?? []).length, 1, "the phone's panel draws it");
    assert.equal((page.html.match(/id="person-from-facilitators"/g) ?? []).length, 1, "the laptop's page draws it");
    const admin = await draw("zach", peoplePage, intake, { searchParams: { person: "mo" } });
    assert.match(admin.text, /Only the course’s lead and the admins read these\./);
    // Nobody else draws the panel at all; the person's own course pages carry none of it.
    for (const who of ["lloyd", "nadia", "fern"]) {
      const drawn = await draw(who, peoplePage, intake, { searchParams: { person: "mo" } });
      assert.doesNotMatch(drawn.html, /From facilitators|Could not say what either reading/, who);
    }
  });
});

/** A sent report in two parts, as the route stores one, for a writer the route would not take here. */
function storedReport(week, writer, mentions, answers = {}) {
  const sent = new Date(WEEK[week].getTime() + 60 * 60_000);
  return {
    runId: SPRING,
    groupId: TUESDAYS,
    sessionKey: `w0${week}`,
    weekNumber: week,
    occurrence: 1,
    writerUid: writer,
    kind: "two-part",
    answers: { how: null, forLead: "", howWord: "well", wantsHand: null, handNote: "", mentions, ...answers },
    aboutUids: mentions.map((mention) => mention.uid).sort(),
    forCommittee: mentions.some((mention) => mention.committee),
    parts: [],
    coveringFor: [],
    mentionsSavedAt: sent,
    sentAt: sent,
    updatedAt: sent,
  };
}

// ---------------------------------------------------------------------------
// 5. A hand asked for
// ---------------------------------------------------------------------------

const handLines = async (who = "tess") => (await homeLines(who)).filter((line) => line.key.startsWith("hand:"));

describe("5. a hand asked for: the line, Done, gone", () => {
  test("the line, its words and its ways; Done stamps who and when through the store's patch; then it is gone", async () => {
    await report("fern", 2, [], { wantsHand: true, handNote: "Two of them want more worked examples." });
    const [line] = await handLines();
    const id = `${SPRING}__${TUESDAYS}__w02__fern`;
    assert.equal(line.title, "Fern asked for a hand in the week 2 report");
    assert.equal(line.detail, "“Two of them want more worked examples.”");
    assert.equal(line.tone, "accent");
    assert.deepEqual(line.action, { href: `${INTAKE_PATH}/surveys/reports#${reportAnchorId(id)}`, label: "Read it" });
    assert.equal(line.press.label, "Done");
    assert.equal(line.press.quiet, true, "Done is a quiet press");
    assert.equal(line.press.action, `/api/admissions/forms/${TERM}/programmes/${INTAKE}/reports/${encodeURIComponent(id)}/follow-up`);
    const before = JSON.stringify(world.db.read(reportPath("fern", 2)));
    for (const [who, status] of [[null, 401], ["nadia", 404], ["lloyd", 403], ["fern", 404], ["mo", 404]]) {
      assert.equal((await followUp(who, id)).status, status, String(who));
    }
    assert.equal((await followUp("tess", id, { viewAs: true })).status, 403);
    assert.equal(JSON.stringify(world.db.read(reportPath("fern", 2))), before);
    assert.deepEqual(await followUp("tess", id), { status: 200, body: { ok: true } });
    const stored = world.db.read(reportPath("fern", 2));
    assert.equal(stored.followUp.doneByUid, "tess");
    assert.equal(new Date(stored.followUp.doneAt).getTime(), AFTER.getTime());
    assert.deepEqual(stored.staffUids, ["tess"]);
    assert.deepEqual(await handLines(), []);
    assert.deepEqual(await handLines("zach"), []);
    // Pressed again: the same end, nothing written over.
    assert.deepEqual(await followUp("zach", id), { status: 200, body: { ok: true } });
    assert.equal(world.db.read(reportPath("fern", 2)).followUp.doneByUid, "tess");
  });

  test("no hand, no line; never a report the reader wrote; a report of another course or no hand is not here", async () => {
    await report("fern", 1, [], { wantsHand: false });
    assert.deepEqual(await handLines(), []);
    world.db.seed(`courseSessionReports/${SPRING}__${TUESDAYS}__w02__zach`, storedReport(2, "zach", [], { wantsHand: true, handNote: "Cover notes." }));
    assert.deepEqual(await handLines("zach"), [], "an admin who wrote it does not see their own ask");
    assert.equal((await handLines("tess")).length, 1);
    assert.equal((await followUp("tess", `${SPRING}__${TUESDAYS}__w01__fern`)).status, 404, "a report that asked for no hand");
    assert.equal((await followUp("tess", "no-such-report")).status, 404);
    world.db.seed(`courseSessionReports/${RUN.agi}__other__w02__rahul`, { ...storedReport(2, "rahul", [], { wantsHand: true }), runId: RUN.agi, groupId: "other" });
    assert.deepEqual(await followUp("zach", `${RUN.agi}__other__w02__rahul`), { status: 404, body: { error: "That report isn’t on this course." } });
    assert.equal("followUp" in world.db.read(`courseSessionReports/${RUN.agi}__other__w02__rahul`), false);
  });
});

// ---------------------------------------------------------------------------
// 6. Home, drawn; every press sends to a route the view-as guard lists
// ---------------------------------------------------------------------------

/** Every route file under src/app/api, as the address it answers (a dynamic segment matches one path part). */
function routeAddresses() {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === "route.ts") {
        const file = relative(REPO, path).split(sep).join("/");
        const parts = relative(join(SRC, "app"), dirname(path)).split(sep);
        const source = parts.map((part) => (/^\[[^\]]+\]$/.test(part) ? "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/");
        out.push({ file, pattern: new RegExp(`^/${source}$`) });
      }
    }
  };
  walk(join(SRC, "app", "api"));
  return out;
}

describe("6. Home draws both lines with their presses, and every press sends to a guarded route", () => {
  test("Needs you, drawn for the lead: the two lines, their links and their presses", async () => {
    await report("fern", 1, [notRead("mo")]);
    await report("fern", 2, [notRead("mo")], { wantsHand: true, handNote: "More time on the second reading." });
    const drawn = await draw("tess", homePage, intake);
    assert.match(drawn.text, /Mo Lindgren has been noted as not prepared twice\. Talk to them\./);
    assert.match(drawn.text, /By Fern Adler, in weeks 1 and 2\./);
    assert.match(drawn.text, /Fern asked for a hand in the week 2 report/);
    assert.match(drawn.text, /“More time on the second reading\.”/);
    for (const words of ["Read the notes", "Mark as spoken to", "Read it", "Done"]) assert.match(drawn.text, new RegExp(words), words);
    // The facilitator's home is not this page: nothing of it reaches them.
    const fern = await draw("fern", homePage, intake);
    assert.doesNotMatch(fern.html, /not prepared|asked for a hand/);
  });

  test("every press on a line is sent to a route the view-as guard lists", async () => {
    await report("fern", 1, [notRead("mo")]);
    await report("fern", 2, [notRead("mo")], { wantsHand: true });
    const lines = await homeLines("tess");
    const presses = lines.filter((line) => line.press).map((line) => line.press.action);
    assert.equal(presses.length, 2);
    const guard = readFileSync(join(REPO, "tests", "impersonation-guard.test.mjs"), "utf8");
    const routes = routeAddresses();
    for (const action of presses) {
      const matched = routes.filter((route) => route.pattern.test(action.split("?")[0]));
      assert.equal(matched.length, 1, `${action} answers to one route`);
      assert.ok(guard.includes(`"${matched[0].file}"`), `${matched[0].file} is not on the view-as guard's list`);
    }
    // The card's press too.
    const card = await cardFor("tess", "mo");
    const [route] = routes.filter((each) => each.pattern.test(card.action));
    assert.ok(route && guard.includes(`"${route.file}"`));
  });
});
