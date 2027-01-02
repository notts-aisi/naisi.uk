/**
 * A facilitator's notes about people after a session, on a course an intake
 * names: the session report in two parts ("Anybody to mention?", then three
 * questions), the one store those notes live in, and the one module that
 * reads them.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *   PUT /api/courses/groups/[groupId]/session-report   part one, part two, or the eight questions
 *   src/lib/courses/facilitatorNotes/                  the model and the one reader
 *   /learn/[runId]/group/[groupId]/report              the form, in two parts on an intake's course
 *   .../programmes/[programmeId]/surveys/reports       the lead's and admins' page
 *
 * ## What this guards
 *
 *  1. THE RULES, pure: what a mention is, the second note (two different
 *     sessions, whoever wrote them; two writers on one session count once; a
 *     note taken back by a later save is gone), open suggestions for the
 *     committee, and what each reader is shown.
 *  2. WHO WRITES. The group's facilitators, each their own report, and the
 *     person given the session; nobody else, and never a view-as session.
 *     Notes only about people the register has down as having come (a
 *     visitor too), never the writer, never somebody asked to accept their
 *     group who has not; the route asks `writesNotesAboutPeople` first.
 *  3. PART ONE ALONE COUNTS NOWHERE: the lead's page, the Overview's counts,
 *     the module's reads. Part two sends it, keeping the notes and staff's
 *     lines as they were.
 *  4. WHO READS. The course's lead and admins, through gates the module mints
 *     itself; the list across courses is an admin's alone; a co-facilitator
 *     of the group never reads the other's notes; the person never.
 *  5. THE PAGES: the form in its own words, and the lead's page drawing a
 *     report in two parts. A combined form's course keeps its eight questions.
 *  6. DELETION: the person out of the notes and staff's lines, the writer's
 *     report kept with no writer.
 *  7. THE ONE READER AND THE ONE DOOR, walked over `src`.
 *
 * Real: the route, the loaders, the readers, the module, the cascade and the
 * pages, against the in-memory store of the intake hub's world
 * (`tests/lib/intakeHubWorld.mjs`). Every address is `example.com`.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { INTAKE, RUN, SPRING, TERM, THURSDAYS, TUESDAYS, fourMoreStates, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { B } from "./lib/weeksTabWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** Tue 9 Feb 2027, 7:30pm in London: during Spring Tuesdays' first session. */
const WEEK_ONE = new Date("2027-02-09T19:30:00Z");
/** Tue 16 Feb 2027, 7:30pm: during its second. */
const WEEK_TWO = new Date("2027-02-16T19:30:00Z");

mock.timers.enable({ apis: ["Date"], now: WEEK_ONE });
const at = (when) => mock.timers.setTime(new Date(when).getTime());

/** The Firestore module as the routes import it, with the `FieldPath` the account sweep names. */
const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp {" +
    " static now() { return new Date(); }" +
    " static fromDate(date) { return date; }" +
    " static fromMillis(ms) { return new Date(ms); }" +
    " }" +
    " export class FieldPath { constructor(...parts) { this.parts = parts; } static documentId() { return '__name__'; } }",
);

const w = await makeWeeksTabWorld("__facilitatorNotes", [["firebase-admin/firestore", FIRESTORE]]);
const { world, call, courseRoute, loadTs, draw, tabsPage } = w;

const route = await courseRoute("groups", "[groupId]", "session-report");
const reader = await loadTs(join("lib", "courses", "facilitatorNotes", "reader.ts"));
const model = await loadTs(join("lib", "courses", "facilitatorNotes", "model.ts"));
const record = await loadTs(join("lib", "firestore", "courseSessionReports.ts"));
const readers = await loadTs(join("lib", "courses", "sessionReports", "readers.ts"));
const page = await loadTs(join("lib", "courses", "sessionReports", "page.ts"));
const words = await loadTs(join("lib", "courses", "sessionReports", "words.ts"));
const reportModel = await loadTs(join("lib", "courses", "sessionReports", "model.ts"));
const { sessionReportPageTree } = await loadTs(join("features", "courses", "report", "SessionReportPageBody.tsx"));
const accountDeletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const reportsPage = await tabsPage("surveys", "reports", "page.tsx");

const registerPath = (week) => `courseAttendance/${SPRING}__${TUESDAYS}__w0${week}`;
const reportPath = (writer, week = 1) => `courseSessionReports/${SPRING}__${TUESDAYS}__w0${week}__${writer}`;
const reportPaths = () => world.db.paths().filter((path) => path.startsWith("courseSessionReports/")).sort();
const seatPath = (uid) => `courseEnrolments/${SPRING}__${uid}`;

/**
 * Spring Tuesdays with a second facilitator, Sana, and Paula from Spring
 * Thursdays at its first session. Its week 1 register, finished: Mo came and
 * joined online, Paula came late, Gwen was not here. Week 2's: Mo and Gwen came.
 */
function fresh() {
  w.reset(intakeHubSeed());
  at(WEEK_ONE);
  world.db.seed("users/sana", account("sana", "Sana Thistlewood"));
  world.db.poke(`courseGroups/${TUESDAYS}`, { facilitatorUids: ["fern", "sana"] });
  world.db.poke(seatPath("paula"), { visits: [{ weekNumber: 1, groupId: TUESDAYS, arrangedByUid: null, arrangedAt: null }] });
  for (const [week, records, online] of [
    [1, { mo: "present", paula: "late", gwen: "absent" }, { mo: true }],
    [2, { mo: "present", gwen: "present" }, {}],
  ]) {
    world.db.seed(registerPath(week), {
      runId: SPRING,
      groupId: TUESDAYS,
      weekNumber: week,
      occurrence: 1,
      sessionKey: `w0${week}`,
      records,
      online,
      held: true,
      pushedAt: new Date(week === 1 ? "2027-02-09T19:00:00Z" : "2027-02-16T19:00:00Z"),
      pushedByUid: "fern",
    });
  }
}

const put = (who, body, { groupId = TUESDAYS, viewAs = false } = {}) => call(who, route.PUT, { groupId }, { body, course: true, viewAs });
const people = (mentions, sessionKey = "w01") => ({ sessionKey, part: "people", mentions });
const questions = (answers, sessionKey = "w01") => ({ sessionKey, part: "questions", answers: { howWord: "well", forLead: "", ...answers } });
const NOT_READ = { uid: "mo", notRead: true, note: "Skipped both readings this time." };

/** A normalised report in two parts, for the pure rules. */
function stored(id, { runId = SPRING, groupId = TUESDAYS, week = 1, occurrence = 1, writer = "fern", mentions = [], sent = true, over = {} } = {}) {
  return record.normalizeSessionReport(id, {
    runId,
    groupId,
    sessionKey: `w0${week}${occurrence > 1 ? `-${occurrence}` : ""}`,
    weekNumber: week,
    occurrence,
    writerUid: writer,
    kind: "two-part",
    answers: { how: null, forLead: "", howWord: "well", wantsHand: null, handNote: "", mentions },
    mentionsSavedAt: new Date("2027-02-09T20:00:00Z"),
    sentAt: sent ? new Date("2027-02-09T20:05:00Z") : null,
    updatedAt: new Date("2027-02-09T20:05:00Z"),
    ...over,
  });
}
const m = (uid, choices, note = "") => ({ uid, notRead: false, stoodOut: false, committee: false, ...choices, note });

beforeEach(() => fresh());

// ---------------------------------------------------------------------------
// 1. The rules, pure
// ---------------------------------------------------------------------------

describe("1. the rules, pure", () => {
  test("a mention is a person with at least one choice; anything else stored is read as nobody", () => {
    assert.deepEqual(
      record.normalizeMentions([m("mo", { notRead: true }, "x".repeat(400)), m("mo", { stoodOut: true }), m("gwen", {}), { uid: "" }, "paula", m("lena", { committee: "yes" })]),
      [m("mo", { notRead: true }, "x".repeat(300))],
    );
    const read = stored("r1", { mentions: [m("mo", { committee: true }), m("gwen", { stoodOut: true })], over: { spokenTo: { pia: { byUid: "tess", at: new Date() } } } });
    assert.equal(read.forCommittee, true);
    assert.deepEqual(read.aboutUids, ["gwen", "mo", "pia"], "staff's lines keep their uid findable");
    assert.equal(read.answers.how, null);
    assert.equal(read.twoPart.howWord, "well");
    // A report of the eight questions has none of it.
    const eight = record.normalizeSessionReport("r2", { runId: SPRING, groupId: TUESDAYS, sessionKey: "w01", weekNumber: 1, answers: { how: 3, mentions: [m("mo", { notRead: true })] } });
    assert.equal(eight.twoPart, null);
    assert.equal(eight.forCommittee, false);
    assert.deepEqual(eight.aboutUids, []);
    assert.equal(eight.unsent, false, "a report written before the field could be null is sent");
    assert.equal(stored("r3", { sent: false }).unsent, true);
  });

  test("a second note: two different sessions, whoever wrote each; two writers on one session count once; a note taken back is gone", () => {
    const one = stored("a", { week: 1, writer: "fern", mentions: [m("mo", { notRead: true })] });
    const sameSession = stored("b", { week: 1, writer: "sana", mentions: [m("mo", { notRead: true })] });
    assert.deepEqual(model.secondNotesIn([one, sameSession]), [], "two writers on one evening are one session");
    const two = stored("c", { week: 2, writer: "sana", mentions: [m("mo", { notRead: true })] });
    const [second] = model.secondNotesIn([one, sameSession, two]);
    assert.deepEqual(second.sessions.map((session) => session.weekNumber), [1, 2]);
    assert.deepEqual(second.writerUids, ["fern", "sana"], "who wrote the notes it counts");
    assert.equal(second.open, true);
    // The second note taken back by a later save of week 2's report.
    const takenBack = stored("c", { week: 2, writer: "sana", mentions: [m("mo", { stoodOut: true })] });
    assert.deepEqual(model.secondNotesIn([one, takenBack]), []);
    // Part one alone, not sent, counts for nothing.
    assert.deepEqual(model.secondNotesIn([one, stored("d", { week: 3, mentions: [m("mo", { notRead: true })], sent: false })]), []);
    // A session on another group counts: a visitor noted there.
    assert.equal(model.secondNotesIn([one, stored("e", { groupId: THURSDAYS, week: 2, writer: "kai", mentions: [m("mo", { notRead: true })] })]).length, 1);
  });

  test("spoken to on every report counted closes the prompt; another such note opens it again", () => {
    const line = { byUid: "tess", at: new Date("2027-02-18T10:00:00Z") };
    const one = stored("a", { week: 1, mentions: [m("mo", { notRead: true })], over: { spokenTo: { mo: line } } });
    const two = stored("b", { week: 2, mentions: [m("mo", { notRead: true })], over: { spokenTo: { mo: line } } });
    const [closed] = model.secondNotesIn([one, two]);
    assert.equal(closed.open, false);
    assert.deepEqual(closed.spokenTo, line);
    const [again] = model.secondNotesIn([one, two, stored("c", { week: 3, mentions: [m("mo", { notRead: true })] })]);
    assert.equal(again.open, true);
  });

  test("suggestions for the committee: open until settled on their own report; a new report suggesting again is a new line", () => {
    const one = stored("a", { week: 1, mentions: [m("mo", { committee: true, stoodOut: true }, "Led the whole debate.")] });
    assert.deepEqual(model.openSuggestionsIn([one]).map((each) => [each.uid, each.rows.length]), [["mo", 1]]);
    const settled = stored("a", { week: 1, mentions: [m("mo", { committee: true })], over: { committeeSettled: { mo: { byUid: "zach", at: new Date(), how: "not-now" } } } });
    assert.deepEqual(model.openSuggestionsIn([settled]), []);
    assert.deepEqual(model.openSuggestionsIn([settled, stored("b", { week: 2, mentions: [m("mo", { committee: true })] })]).map((each) => each.rows.map((row) => row.reportId)), [["b"]]);
  });

  test("what each reader is shown: how a suggestion was settled is an admin's alone", () => {
    const report = stored("a", { mentions: [m("mo", { committee: true })], over: { committeeSettled: { mo: { byUid: "zach", at: null, how: "flag" } } } });
    const [row] = model.noteRowsOf([report]);
    const place = { groupName: "Lakeside", sessionAt: new Date("2027-02-09T18:00:00Z") };
    assert.equal("settled" in model.noteViewFor("lead", row, report, place), false);
    assert.equal(model.noteViewFor("admin", row, report, place).settled.how, "flag");
    assert.deepEqual([model.noteViewFor("lead", row, report, place).groupName, model.noteViewFor("lead", row, report, place).sessionAt], [place.groupName, place.sessionAt]);
  });

  test("the writer's own earlier notes: their own sent reports before this session, never another facilitator's", () => {
    const reports = [
      stored("a", { week: 1, writer: "fern", mentions: [m("mo", { notRead: true })] }),
      stored("b", { week: 1, writer: "sana", mentions: [m("gwen", { notRead: true })] }),
      stored("c", { week: 3, writer: "fern", mentions: [m("mo", { notRead: true })] }),
    ];
    assert.deepEqual(model.ownEarlierIn(reports, { writerUid: "fern", uid: "mo", before: { weekNumber: 2, occurrence: 1 } }), [{ sessionKey: "w01", weekNumber: 1, occurrence: 1 }]);
    assert.deepEqual(model.ownEarlierIn(reports, { writerUid: "fern", uid: "gwen", before: { weekNumber: 2, occurrence: 1 } }), []);
  });

  test("the words: the three choices, a staff line, and every sentence a facilitator reads, exactly", () => {
    assert.deepEqual(model.NOTE_WORDS, { notRead: "Hadn’t done the reading", stoodOut: "Stood out", committee: "One for the committee" });
    assert.equal(model.mentionLineWords("Odile Fenn", m("x", { notRead: true, stoodOut: true })), "Odile Fenn: Hadn’t done the reading, Stood out");
    assert.equal(model.notedBeforeWords(5, "Odile", "Bastian"), "You noted this in week 5 too, so Odile will be asked to talk to Bastian.");
    assert.equal(model.notedBeforeWords(5, "", "Bastian"), "");
    assert.equal(words.mentionReadersLine("Odile"), "Odile and the admins read this. The person isn’t told, and neither is the rest of the group.");
    assert.equal(words.mentionReadersLine(""), "The admins read this. The person isn’t told, and neither is the rest of the group.");
    assert.equal(words.questionsReadersLine("Odile"), "Odile and the admins read this. Your group doesn’t. Nobody is emailed.");
    assert.equal(words.questionsReadersLine(""), "The admins read this. Your group doesn’t. Nobody is emailed.");
    assert.equal(words.shouldKnowLabel("Odile"), "Anything Odile should know?");
    assert.equal(words.onlyCameLine([]), "Only people who came are listed.");
    assert.equal(words.onlyCameLine(["Bastian Kerr"]), "Only people who came are listed. Bastian Kerr wasn’t here.");
    assert.equal(words.onlyCameLine(["Bastian Kerr", "Odile Fenn", "Marit Vosper"]), "Only people who came are listed. Bastian Kerr, Odile Fenn and Marit Vosper weren’t here.");
    assert.equal(words.clearAskWords(["Bastian", "Marit"]), "Clear what you chose for Bastian and Marit?");
    assert.equal(words.fromGroupWords("Lakeside"), "From Lakeside");
    assert.equal(words.sendItLine(4), "Send it and you’re all done for week 4");
    assert.equal(words.allDoneLine(4), "All done for week 4");
    assert.equal(words.changeUntilSessionLine(new Date("2027-03-09T18:00:00Z"), 5), "You can change it until week 5’s session, Tue 9 Mar at 6pm.");
    for (const file of [join(SRC, "lib", "courses", "facilitatorNotes", "model.ts"), join(SRC, "features", "courses", "report", "TwoPartReportForm.tsx")]) {
      const source = readFileSync(file, "utf8");
      assert.doesNotMatch(source, /[–—]/, `${file} carries a dash`);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Who writes
// ---------------------------------------------------------------------------

describe("2. who writes notes on Spring Tuesdays' first session", () => {
  test("its two facilitators, each their own report; nobody else, and nothing is written for a refusal", async () => {
    const said = {};
    for (const who of ["fern", "sana", "kai", "tess", "zach", "nadia", "claudia", "mo", "paula", "nobody"]) {
      said[who] = (await put(who, people([NOT_READ]))).status;
    }
    assert.deepEqual(said, { fern: 200, sana: 200, kai: 403, tess: 403, zach: 403, nadia: 403, claudia: 403, mo: 403, paula: 403, nobody: 403 });
    assert.deepEqual(reportPaths(), [reportPath("fern"), reportPath("sana")]);
    assert.equal((await put(null, people([NOT_READ]))).status, 401);
  });

  test("a view-as session is refused first, even as the group's own facilitator", async () => {
    assert.deepEqual([(await put("fern", people([NOT_READ]), { viewAs: true })).status], [403]);
    assert.deepEqual(reportPaths(), []);
  });

  test("the person given the session writes their own report, with its notes", async () => {
    // A session is given before its register is finished.
    world.db.poke(registerPath(1), { pushedAt: null, pushedByUid: "" });
    await fourMoreStates(w, (ms) => mock.timers.setTime(ms));
    at(WEEK_ONE);
    const answer = await put("iris", people([NOT_READ]));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(world.db.read(reportPath("iris")).answers.mentions, [{ uid: "mo", notRead: true, stoodOut: false, committee: false, note: "Skipped both readings this time." }]);
  });

  test("only people the register has down as having come, a visitor included; never the writer, nobody absent, nobody not yet told", async () => {
    assert.equal((await put("fern", people([m("paula", { stoodOut: true })]))).status, 200, "a visitor from another group who came");
    for (const uid of ["gwen", "keira", "fern", "sana", "lena", "nobody"]) {
      const answer = await put("fern", people([m(uid, { notRead: true })]));
      assert.deepEqual([uid, answer.status, answer.body.error], [uid, 400, words.REPORT_REFUSAL.mentionedCame]);
    }
    assert.deepEqual(world.db.read(reportPath("fern")).answers.mentions.map((each) => each.uid), ["paula"], "a refusal changed what was kept");
  });

  test("somebody asked to accept their group who has not is no row for a facilitator, so cannot be noted", async () => {
    world.db.poke(seatPath("mo"), { groupReplyBy: "2027-02-20" });
    const answer = await put("fern", people([NOT_READ]));
    assert.deepEqual([answer.status, answer.body.error], [400, words.REPORT_REFUSAL.mentionedCame]);
    assert.deepEqual(reportPaths(), []);
  });

  test("a note over its limit, a body that is not one, and the eight questions on this course are refused, writing nothing", async () => {
    const long = await put("fern", people([{ ...NOT_READ, note: "x".repeat(301) }]));
    assert.deepEqual([long.status, long.body.error], [400, "Your note about somebody you mentioned is too long: keep it to 300 characters."]);
    assert.equal((await put("fern", { sessionKey: "w01", part: "elsewhere" })).status, 400);
    assert.equal((await put("fern", people([{ uid: "mo", notRead: "yes" }]))).status, 400);
    const eight = await put("fern", { sessionKey: "w01", answers: { how: 4 } });
    assert.deepEqual([eight.status, eight.body.error], [400, words.REPORT_REFUSAL.twoParts]);
    assert.equal((await put("fern", questions({ howWord: "fine" }))).body.error, words.REPORT_REFUSAL.howWord);
    assert.deepEqual(reportPaths(), []);
  });

  test("the route asks the one predicate before it keeps any note about a person", () => {
    const source = readFileSync(join(SRC, "app", "api", "courses", "groups", "[groupId]", "session-report", "route.ts"), "utf8");
    const asked = source.indexOf("const mayNote = writesNotesAboutPeople(gated);");
    assert.ok(asked !== -1, "the route no longer asks writesNotesAboutPeople");
    assert.match(source, /if \(parsed\.form === "people" && !mayNote\) return NextResponse\.json\(\{ error: REPORT_REFUSAL\.noNotes \}, \{ status: 403 \}\);/);
    assert.ok(asked < source.indexOf("mentionRefusal(parsed.mentions"), "the route checks the people before it asks who may note them");
    assert.ok(asked < source.lastIndexOf("tx.set(ref, {"), "the route keeps notes before it asks");
    const context = readFileSync(join(SRC, "lib", "courses", "sessionReports", "context.ts"), "utf8");
    assert.equal(context.match(/export function writesNotesAboutPeople\(/g)?.length, 1);
    // The notes' writer gate asks it too, so a writer it answers no for reads none of their own back.
    assert.match(readFileSync(join(SRC, "lib", "courses", "facilitatorNotes", "reader.ts"), "utf8"), /!writesNotesAboutPeople\(gated\)/);
  });

  test("on a combined form's course the two parts are refused and the eight questions go on", async () => {
    at("2026-11-10T19:30:00Z");
    const answer = await put("rahul", people([], "w02"), { groupId: B });
    assert.deepEqual([answer.status, answer.body.error], [400, words.REPORT_REFUSAL.body]);
    assert.equal(reportPaths().length, 0);
  });
});

// ---------------------------------------------------------------------------
// 2b. A stored report decides its own kind
// ---------------------------------------------------------------------------

/**
 * While `run` runs, the terms cannot be read: the per-course terms alone
 * (the combined forms still read), or `all` of them. Every error logged in
 * the meantime is kept in the answer's `logged`.
 */
async function termsUnread(run, { all = false } = {}) {
  const real = world.courseDb.collection;
  const logged = mock.method(console, "error", () => {});
  world.courseDb.collection = function (name, ...rest) {
    const collection = real.call(this, name, ...rest);
    if (name !== "admissionRounds") return collection;
    return new Proxy(collection, {
      get(target, key) {
        if (key === "where") {
          return (field, op, value) =>
            field === "formVersion" && (all || value === 3)
              ? { get: async () => Promise.reject(new Error("the terms could not be read")) }
              : target.where(field, op, value);
        }
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };
  try {
    const answer = await run();
    return { answer, logged: logged.mock.calls.map((each) => String(each.arguments[0])) };
  } finally {
    world.courseDb.collection = real;
    logged.mock.restore();
  }
}

/** A report of the eight questions on Spring Tuesdays' first session, as one sent before the course took two parts. */
function eightSentBefore(writer = "fern") {
  world.db.seed(reportPath(writer), {
    runId: SPRING,
    groupId: TUESDAYS,
    sessionKey: "w01",
    weekNumber: 1,
    occurrence: 1,
    writerUid: writer,
    answers: { how: 3, wentWell: "EIGHTSTORED", didnt: "", unclear: [], engaged: [], notRead: [], needsHand: [], forLead: "" },
    aboutUids: [],
    parts: [],
    sentAt: new Date("2027-02-09T19:20:00Z"),
    updatedAt: new Date("2027-02-09T19:20:00Z"),
  });
  return world.db.read(reportPath(writer));
}

const EIGHT = (sessionKey = "w01") => ({ sessionKey, answers: { how: 4 } });

describe("2b. a stored report decides its own kind; neither kind is written over the other", () => {
  test("the eight questions over a stored report in two parts are refused, and nothing is written, even when the terms cannot be read", async () => {
    await put("fern", people([NOT_READ]));
    await put("fern", questions({ forLead: "TWOPARTKEPT" }));
    const kept = JSON.stringify(world.db.read(reportPath("fern")));
    const { answer } = await termsUnread(() => put("fern", EIGHT()), { all: true });
    assert.deepEqual([answer.status, answer.body.error], [400, words.REPORT_REFUSAL.twoParts]);
    assert.equal(JSON.stringify(world.db.read(reportPath("fern"))), kept, "the eight questions wrote over a report in two parts");
    // The stored kind decides: part two goes on while the terms are unread.
    const again = await termsUnread(() => put("fern", questions({ forLead: "CHANGED" })), { all: true });
    assert.equal(again.answer.status, 200, JSON.stringify(again.answer.body));
    assert.equal(world.db.read(reportPath("fern")).answers.forLead, "CHANGED");
  });

  test("part one or part two over a stored report of the eight questions is refused, writing nothing; the page draws it, and the eight questions change it, as before", async () => {
    const before = JSON.stringify(eightSentBefore());
    for (const body of [people([NOT_READ]), people([]), questions({ forLead: "OVERWRITE" })]) {
      const answer = await put("fern", body);
      assert.deepEqual([body.part, answer.status, answer.body.error], [body.part, 400, words.REPORT_REFUSAL.body]);
      assert.equal(JSON.stringify(world.db.read(reportPath("fern"))), before, `part ${body.part} wrote over the eight questions`);
    }
    const view = await page.loadReportPage(world.courseDb, w.sessionOf("fern"), SPRING, TUESDAYS, "w01", new Date());
    assert.equal(view.kind, "open", "the page drew the two parts over a report of the eight questions");
    assert.equal(view.form.answers.wentWell, "EIGHTSTORED");
    const changed = await put("fern", { sessionKey: "w01", answers: { how: 5, wentWell: "CHANGEDEIGHT" } });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    const now = world.db.read(reportPath("fern"));
    assert.deepEqual([now.kind, now.answers.how, now.answers.wentWell, now.sentAt.toISOString()], [undefined, 5, "CHANGEDEIGHT", "2027-02-09T19:20:00.000Z"]);
    // Another writer on the same session, with nothing stored, takes the course's two parts.
    assert.equal((await put("sana", people([NOT_READ]))).status, 200);
    assert.equal((await page.loadReportPage(world.courseDb, w.sessionOf("sana"), SPRING, TUESDAYS, "w01", new Date())).kind, "two-part");
  });

  test("when the kind cannot be known and nothing stored decides it, every press is refused with the step's sentence and nothing is stored", async () => {
    for (const body of [people([NOT_READ]), questions({}), EIGHT()]) {
      const { answer, logged } = await termsUnread(() => put("fern", body), { all: true });
      assert.deepEqual([body.part ?? "eight", answer.status, answer.body.error], [body.part ?? "eight", 503, "Your report wasn’t sent. Check your connection and try again."]);
      assert.ok(logged.some((line) => line.startsWith("[session report] could not read which kind")), JSON.stringify(logged));
    }
    // The combined forms read, and none names Spring: still not known.
    const { answer } = await termsUnread(() => put("fern", EIGHT()));
    assert.equal(answer.status, 503);
    assert.deepEqual(reportPaths(), []);
  });

  test("on a combined form's course with the terms unread, the eight questions go on exactly as today; with nothing readable, nothing is stored", async () => {
    at("2026-11-10T19:30:00Z");
    const path = `courseSessionReports/${RUN.agi}__${B}__w02__rahul`;
    const none = await termsUnread(() => put("rahul", EIGHT("w02"), { groupId: B }), { all: true });
    assert.equal(none.answer.status, 503);
    assert.equal(world.db.read(path), undefined);
    const { answer } = await termsUnread(() => put("rahul", EIGHT("w02"), { groupId: B }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const kept = world.db.read(path);
    assert.deepEqual([kept.kind, kept.answers.how, "mentions" in kept.answers, "sentAt" in kept], [undefined, 4, false, true]);
    // The two parts on that course are still refused.
    const parts = await termsUnread(() => put("rahul", people([], "w02"), { groupId: B }));
    assert.deepEqual([parts.answer.status, parts.answer.body.error], [400, words.REPORT_REFUSAL.body]);
  });
});

// ---------------------------------------------------------------------------
// 3. Part one alone, then part two
// ---------------------------------------------------------------------------

describe("3. part one alone counts nowhere; part two sends it", () => {
  test("part one keeps the notes, not sent; nobody's page or count has it", async () => {
    const saved = await put("fern", people([NOT_READ, m("paula", { stoodOut: true, committee: true })]));
    assert.deepEqual(saved, { status: 200, body: { ok: true, mentionsSavedAt: WEEK_ONE.toISOString() } });
    const kept = world.db.read(reportPath("fern"));
    assert.equal(kept.kind, "two-part");
    assert.equal(kept.sentAt, null);
    assert.equal(kept.forCommittee, true);
    assert.deepEqual(kept.aboutUids, ["mo", "paula"]);
    assert.deepEqual(await readers.readRunSessionReports(world.courseDb, SPRING, { role: "committee" }), []);
    assert.deepEqual(await readers.countRunReportsByWeek(world.courseDb, SPRING), []);
    assert.deepEqual(await readers.weekReportsForReview(world.courseDb, SPRING, 1), []);
    const lead = await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("tess"), SPRING);
    assert.deepEqual((await reader.notesAbout(lead, SPRING, "mo")).notes, []);
    const admin = reader.forAdmin(w.sessionOf("zach"), world.courseDb);
    assert.deepEqual(await reader.suggestedForCommittee(admin), []);
    // "Nobody this week" keeps an empty list, still not sent.
    assert.equal((await put("sana", people([]))).status, 200);
    assert.deepEqual([world.db.read(reportPath("sana")).answers.mentions, world.db.read(reportPath("sana")).sentAt], [[], null]);
  });

  test("part two sends it, keeping the notes; a later part one keeps part two and staff's lines whole", async () => {
    await put("fern", people([NOT_READ]));
    at("2027-02-09T19:40:00Z");
    const sent = await put("fern", questions({ howWord: "mixed", forLead: "The room was cold.", wantsHand: true, handNote: "Time with the lead before the next session." }));
    assert.deepEqual(sent, { status: 200, body: { ok: true, sentAt: "2027-02-09T19:40:00.000Z", updatedAt: "2027-02-09T19:40:00.000Z" } });
    const report = world.db.read(reportPath("fern"));
    assert.deepEqual(report.answers, {
      how: null,
      forLead: "The room was cold.",
      howWord: "mixed",
      wantsHand: true,
      handNote: "Time with the lead before the next session.",
      mentions: [{ uid: "mo", notRead: true, stoodOut: false, committee: false, note: "Skipped both readings this time." }],
    });
    // Staff's lines, as the lead's and admins' pieces write them.
    const lines = {
      spokenTo: { mo: { byUid: "tess", at: new Date("2027-02-10T10:00:00Z") } },
      committeeSettled: { paula: { byUid: "zach", at: new Date("2027-02-10T11:00:00Z"), how: "not-now" } },
      followUp: { doneByUid: "tess", doneAt: new Date("2027-02-10T12:00:00Z") },
    };
    world.db.poke(reportPath("fern"), lines);
    at("2027-02-10T09:00:00Z");
    assert.equal((await put("fern", people([m("mo", { stoodOut: true })]))).status, 200);
    const after = world.db.read(reportPath("fern"));
    assert.deepEqual([after.spokenTo, after.committeeSettled, after.followUp], [lines.spokenTo, lines.committeeSettled, lines.followUp]);
    assert.equal(after.sentAt.toISOString(), "2027-02-09T19:40:00.000Z", "a later part one unsent the report");
    assert.equal(after.answers.howWord, "mixed");
    assert.deepEqual(after.aboutUids, ["mo", "paula"], "a staff line's uid left aboutUids");
    // "No, all fine" keeps no note of what would help.
    assert.equal((await put("fern", questions({ wantsHand: false, handNote: "Typed, then changed my mind." }))).status, 200);
    assert.equal(world.db.read(reportPath("fern")).answers.handNote, "");
  });
});

describe("3b. part two sends only the notes that still stand", () => {
  test("the register corrected between the two parts: the note is not sent and does not count towards a second note", async () => {
    await put("fern", people([NOT_READ, m("paula", { stoodOut: true }, "PAULASTANDS")]));
    // The register now says Mo was not there.
    world.db.poke(registerPath(1), { records: { mo: "absent", paula: "late", gwen: "absent" } });
    assert.equal((await put("fern", questions({}))).status, 200);
    const sent = world.db.read(reportPath("fern"));
    assert.deepEqual(sent.answers.mentions.map((each) => [each.uid, each.note]), [["paula", "PAULASTANDS"]]);
    assert.deepEqual(sent.aboutUids, ["paula"]);
    // Week 2's note about Mo is the only one: no second note.
    at(WEEK_TWO);
    await put("fern", people([m("mo", { notRead: true })], "w02"));
    await put("fern", questions({}, "w02"));
    const lead = await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("tess"), SPRING);
    assert.deepEqual((await reader.notesAbout(lead, SPRING, "mo")).notes.map((note) => note.weekNumber), [2]);
    assert.deepEqual(await reader.secondNotesOn(lead, SPRING), []);
  });

  test("the rule, pure: only people still down as having come, never the writer, none from a writer who may not note people", () => {
    const stored = [m("mo", { notRead: true }), m("paula", { stoodOut: true }), m("fern", { stoodOut: true })];
    const rules = reportModel;
    assert.deepEqual(rules.mentionsStillStanding(stored, new Set(["paula", "fern"]), "fern", true).map((each) => each.uid), ["paula"]);
    assert.deepEqual(rules.mentionsStillStanding(stored, new Set(["mo", "paula"]), "fern", false), []);
    const source = readFileSync(join(SRC, "app", "api", "courses", "groups", "[groupId]", "session-report", "route.ts"), "utf8");
    assert.match(source, /mentionsStillStanding\(was\?\.mentions \?\? \[\], new Set\(session\.came\.map\(\(person\) => person\.uid\)\), actorUid, mayNote\)/);
  });
});

// ---------------------------------------------------------------------------
// 4. Who reads
// ---------------------------------------------------------------------------

describe("4. who reads the notes", () => {
  beforeEach(async () => {
    await put("fern", people([NOT_READ, m("paula", { stoodOut: true, committee: true }, "Kept the group going.")]));
    await put("fern", questions({}));
    await put("sana", people([m("mo", { notRead: true }, "SANANOTE")]));
    await put("sana", questions({}));
    at(WEEK_TWO);
    await put("fern", people([m("mo", { notRead: true })], "w02"));
    await put("fern", questions({}, "w02"));
  });

  test("the course's lead and admins, through the module's own gates; nobody else", async () => {
    const minted = {};
    for (const who of ["zach", "tess", "nadia", "claudia", "fern", "sana", "kai", "mo", "yusuf"]) {
      minted[who] = (await reader.forLeadOrAdmin(world.courseDb, w.sessionOf(who), SPRING))?.kind ?? null;
    }
    assert.deepEqual(minted, { zach: "admin", tess: "lead", nadia: null, claudia: null, fern: null, sana: null, kai: null, mo: null, yusuf: null });
    assert.equal(await reader.forLeadOrAdmin(world.courseDb, null, SPRING), null);
    assert.equal(reader.forAdmin(w.sessionOf("tess"), world.courseDb), null);
    assert.equal(reader.forAdmin(w.sessionOf("zach"), world.courseDb).kind, "admin");
    // A reader made anywhere else is refused, and one minted for a course reads no other.
    await assert.rejects(() => reader.notesAbout({ kind: "admin", runId: SPRING, uid: "zach", viewer: { role: "admin" }, db: world.courseDb }, SPRING, "mo"));
    const lead = await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("tess"), SPRING);
    assert.deepEqual((await reader.notesAbout(lead, RUN.agi, "mo")).notes, []);
  });

  test("one person's notes, oldest first, with who wrote each; how a suggestion was settled is an admin's alone", async () => {
    world.db.poke(reportPath("fern"), { committeeSettled: { paula: { byUid: "zach", at: new Date("2027-02-17T09:00:00Z"), how: "flag" } } });
    const lead = await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("tess"), SPRING);
    const mo = await reader.notesAbout(lead, SPRING, "mo");
    assert.equal(mo.name, "Mo Lindgren");
    assert.deepEqual(mo.notes.map((note) => [note.weekNumber, note.writerName, note.notRead, note.note]), [
      [1, "Fern Adler", true, "Skipped both readings this time."],
      [1, "Sana Thistlewood", true, "SANANOTE"],
      [2, "Fern Adler", true, ""],
    ]);
    assert.deepEqual(mo.second.sessions.map((session) => session.sessionKey), ["w01", "w02"], "two writers on one session counted twice");
    const paulaForLead = await reader.notesAbout(lead, SPRING, "paula");
    assert.equal("settled" in paulaForLead.notes[0], false, "the lead is shown how an admin settled a suggestion");
    const admin = await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("zach"), SPRING);
    assert.equal((await reader.notesAbout(admin, SPRING, "paula")).notes[0].settled.how, "flag");
    assert.deepEqual((await reader.secondNotesOn(lead, SPRING)).map((each) => [each.uid, each.name, each.open]), [["mo", "Mo Lindgren", true]]);
  });

  test("for the lead's page: who wrote a second note, each note's group and session as the reports page says them, a writer gone named, and each report's own anchor", async () => {
    const lead = await reader.forLeadOrAdmin(world.courseDb, w.sessionOf("tess"), SPRING);
    const [second] = await reader.secondNotesOn(lead, SPRING);
    assert.deepEqual(second.writerUids, ["fern", "sana"]);
    // The group's name and the session's instant, as the reports page reads the same reports.
    const weeks = await readers.readRunSessionReports(world.courseDb, SPRING, w.sessionOf("tess"));
    const shown = new Map(weeks.flatMap((week) => week.reports).map((view) => [view.id, view]));
    const mo = await reader.notesAbout(lead, SPRING, "mo");
    for (const note of mo.notes) {
      const view = shown.get(note.reportId);
      assert.ok(view && note.groupName && note.sessionAt, JSON.stringify(note));
      assert.deepEqual([note.groupName, note.sessionAt.toISOString()], [view.groupName, view.sessionAt.toISOString()]);
    }
    assert.notEqual(mo.notes[0].sessionAt.toISOString(), mo.notes[2].sessionAt.toISOString(), "two weeks, one instant");
    // A writer whose account has gone is named, never "".
    await accountDeletion.clearSessionReports(world.courseDb, "sana");
    const after = await reader.notesAbout(lead, SPRING, "mo");
    assert.deepEqual(after.notes.map((note) => note.writerName).sort(), ["A former facilitator", "Fern Adler", "Fern Adler"]);
    // Each report on the programme's reports page has its own anchor, from its id.
    const drawn = await draw("tess", reportsPage, { roundId: TERM, programmeId: INTAKE });
    for (const id of shown.keys()) {
      if (id.includes("sana")) continue;
      assert.ok(drawn.html.includes(`id="${words.reportAnchorId(id)}"`), `no anchor for ${id}`);
    }
    assert.match(words.reportAnchorId("a/b c"), /^report-a-b-c$/);
  });

  test("the writer's door asks the report's own gate itself, and mints for the signed-in user alone", async () => {
    const minted = {};
    for (const who of ["fern", "sana", "kai", "tess", "zach", "nadia", "mo", "paula", "nobody"]) {
      const writer = await reader.forReportWriter(world.courseDb, w.sessionOf(who), TUESDAYS, "w02");
      minted[who] = writer ? writer.writerUid : null;
    }
    assert.deepEqual(minted, { fern: "fern", sana: "sana", kai: null, tess: null, zach: null, nadia: null, mo: null, paula: null, nobody: null });
    assert.equal(await reader.forReportWriter(world.courseDb, null, TUESDAYS, "w02"), null);
    assert.equal(await reader.forReportWriter(world.courseDb, w.sessionOf("fern"), TUESDAYS, "w09"), null, "a session the group does not hold");
    // It takes no object a caller made: the gate's answer is never an argument.
    const source = withoutComments(readFileSync(join(SRC, "lib", "courses", "facilitatorNotes", "reader.ts"), "utf8"));
    assert.match(source, /export async function forReportWriter\(\s*db: Firestore,\s*user: SessionUser \| null,\s*groupId: string,\s*sessionKey: string,/);
    assert.match(source, /const first = await gateReportWriter\(db, user, groupId\);/);
    assert.match(source, /writerUid: user\.uid,/);
    await assert.rejects(() => reader.ownEarlierNotes({ writerUid: "fern", runId: SPRING, session: { sessionKey: "w02", weekNumber: 2, occurrence: 1 }, db: world.courseDb }, SPRING, "mo"));
  });

  test("the list across courses is an admin's: settled lines leave it", async () => {
    const admin = reader.forAdmin(w.sessionOf("zach"), world.courseDb);
    assert.deepEqual((await reader.suggestedForCommittee(admin)).map((each) => [each.uid, each.name, each.rows.map((row) => row.writerName)]), [["paula", "Paula Grant", ["Fern Adler"]]]);
    world.db.poke(reportPath("fern"), { committeeSettled: { paula: { byUid: "zach", at: new Date(), how: "not-now" } } });
    assert.deepEqual(await reader.suggestedForCommittee(admin), []);
  });

  test("a co-facilitator of the group never reads the other's notes: each writer's earlier notes are their own", async () => {
    const writer = await reader.forReportWriter(world.courseDb, w.sessionOf("sana"), TUESDAYS, "w02");
    assert.deepEqual(await reader.ownEarlierNotes(writer, SPRING, "mo"), [{ sessionKey: "w01", weekNumber: 1, occurrence: 1 }]);
    // Week 2 holds a note of Fern's about Mo and none of Sana's: neither reads it as earlier, nor the other's.
    const fern = await reader.forReportWriter(world.courseDb, w.sessionOf("fern"), TUESDAYS, "w02");
    assert.deepEqual((await reader.ownEarlierNotes(fern, SPRING, "mo")).map((each) => each.sessionKey), ["w01"]);
    assert.deepEqual(await reader.ownEarlierNotes(writer, SPRING, "gwen"), []);
    // Sana's own page carries nothing of Fern's notes.
    const view = await page.loadReportPage(world.courseDb, w.sessionOf("sana"), SPRING, TUESDAYS, "w02", new Date());
    assert.equal(view.kind, "two-part");
    assert.deepEqual(view.form.writer.mentions, []);
    assert.doesNotMatch(JSON.stringify(view), /Skipped both/);
  });
});

// ---------------------------------------------------------------------------
// 5. The pages
// ---------------------------------------------------------------------------

const pageText = (view) =>
  renderToStaticMarkup(sessionReportPageTree({ view, backHref: "/learn" }))
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

describe("5. the pages", () => {
  test("the form in two parts, in its own words, from the register as it stands", async () => {
    const view = await page.loadReportPage(world.courseDb, w.sessionOf("fern"), SPRING, TUESDAYS, "w01", new Date());
    assert.equal(view.kind, "two-part");
    assert.deepEqual(
      view.form.session.people.map((person) => [person.uid, person.online, person.from]),
      [
        ["mo", true, ""],
        ["paula", false, "Spring Thursdays"],
      ],
    );
    const text = pageText(view);
    for (const said of [
      "Report Part 1 of 2 Anybody to mention?",
      "Tess and the admins read this. The person isn’t told, and neither is the rest of the group.",
      "Nobody this week",
      "Online Hadn’t done the reading Stood out One for the committee",
      "From Spring Thursdays Hadn’t done the reading Stood out One for the committee",
      "Only people who came are listed. Gwen Price wasn’t here.",
      "Write what you saw. People can ask to see what NAISI holds about them, so leave out anything about their health.",
      "Save and go to the questions",
      "Report Part 2 of 2 · About two minutes How did it go? Really well Well Mixed Hard going",
      "Anything Tess should know?",
      "Do you want a hand with anything? No, all fine Yes, please",
      "Tess and the admins read this. Your group doesn’t. Nobody is emailed.",
      "Send it and you’re all done for week 1",
      "You can change it until week 2’s session, Tue 16 Feb at 6pm.",
      "Send my report",
    ]) {
      assert.ok(text.includes(said), `the form does not say: ${said}\n${text}`);
    }
    assert.doesNotMatch(text, /Write this as if the person may read it\./, "no note box is open yet");
    // Once a note is kept, its box is open with the quiet line under it.
    await put("fern", people([NOT_READ]));
    const again = pageText(await page.loadReportPage(world.courseDb, w.sessionOf("fern"), SPRING, TUESDAYS, "w01", new Date()));
    assert.ok(again.includes("A note, if it helps Skipped both readings this time. Write this as if the person may read it."), again);
  });

  test("the form: focus goes to the new part's heading, the hidden part and an unticked note box are not drawn but keep what was typed, and the choices keep one row", async () => {
    await put("fern", people([NOT_READ]));
    const view = await page.loadReportPage(world.courseDb, w.sessionOf("fern"), SPRING, TUESDAYS, "w01", new Date());
    const html = renderToStaticMarkup(sessionReportPageTree({ view, backHref: "/learn" }));
    assert.match(html, /<h2 id="report-people-title" tabindex="-1"[^>]*>Anybody to mention\?<\/h2>/);
    assert.match(html, /<h2 id="report-questions-part" tabindex="-1"[^>]*>Part 2 of 2 · About two minutes<\/h2>/);
    const form = withoutComments(readFileSync(join(SRC, "features", "courses", "report", "TwoPartReportForm.tsx"), "utf8"));
    // Every switch goes through the one function that moves focus, and none sets the part directly.
    assert.equal((form.match(/setPart\(/g) ?? []).length, 1, "a switch that does not move focus");
    assert.equal((form.match(/switchTo\("(?:people|questions)"\)/g) ?? []).length, 2);
    assert.match(form, /\(part === "people" \? peopleHeadRef : questionsHeadRef\)\.current\?\.focus\(\);/);
    // A note box stays in the page while its person has no choice, hidden, so what was typed comes back with a tick.
    assert.match(form, /\{noteOpen\.has\(person\.uid\) \? \(\s*<div className=\{report\.aboutOne\} hidden=\{!chosen\.has\(person\.uid\)\}>/);
    assert.match(form, /\.filter\(\(mention\) => mention\.notRead \|\| mention\.stoodOut \|\| mention\.committee\)/, "a note sent for a person with no choice");
    const css = readFileSync(join(SRC, "features", "courses", "report", "twoPartReport.module.css"), "utf8");
    assert.match(css, /\.report \[hidden\] \{\s*display: none;\s*\}/, "a hidden part is still drawn: the report's boxes set their own display");
    assert.doesNotMatch(css, /\.beside \{[^}]*flex: none/, "a long group name can push the row wider");
    const wraps = [...css.matchAll(/@media \(max-width: ([\d.]+)rem\) \{([^@]*)\}/g)].filter(([, , body]) => /flex-wrap: wrap|grid-template-columns/.test(body) && /\.options \{/.test(body));
    assert.deepEqual(wraps.map(([, width]) => Number(width)), [19.99], "the three choices wrap above 320px");
  });

  test("a combined form's course keeps the eight questions", async () => {
    at("2026-11-10T19:30:00Z");
    const view = await page.loadReportPage(world.courseDb, w.sessionOf("rahul"), RUN.agi, B, "w02", new Date());
    assert.equal(view.kind, "open");
  });

  test("the lead's page draws a report in two parts: how it went, what to know, the hand and the notes, by name", async () => {
    await put("fern", people([NOT_READ, m("paula", { stoodOut: true, committee: true })]));
    await put("fern", questions({ howWord: "really-well", forLead: "The room booking clashed.", wantsHand: true, handNote: "A second reader for week 3." }));
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(who, reportsPage, { roundId: TERM, programmeId: INTAKE });
      for (const said of [
        "How it went Really well",
        "For the lead and admins The room booking clashed.",
        "Asked for a hand A second reader for week 3.",
        "Notes about people Mo Lindgren: Hadn’t done the reading Skipped both readings this time. Paula Grant: Stood out, One for the committee",
      ]) {
        assert.ok(drawn.text.includes(said), `${who}'s page does not say: ${said}\n${drawn.text}`);
      }
    }
    for (const who of ["fern", "mo", "nadia"]) {
      const drawn = await draw(who, reportsPage, { roundId: TERM, programmeId: INTAKE });
      assert.doesNotMatch(drawn.text, /Skipped both/, `${who} is shown a note`);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Deletion
// ---------------------------------------------------------------------------

describe("6. deleting an account", () => {
  test("the person comes out of the notes and staff's lines; the staff named inside stay as ids", async () => {
    await put("fern", people([NOT_READ, m("paula", { committee: true })]));
    await put("fern", questions({}));
    world.db.poke(reportPath("fern"), {
      spokenTo: { mo: { byUid: "tess", at: new Date() } },
      committeeSettled: { paula: { byUid: "zach", at: new Date(), how: "not-now" }, mo: { byUid: "zach", at: new Date(), how: "flag" } },
      aboutUids: ["mo", "paula"],
      followUp: { doneByUid: "tess", doneAt: new Date() },
    });
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "paula"), 1);
    let left = world.db.read(reportPath("fern"));
    assert.deepEqual(left.answers.mentions.map((each) => each.uid), ["mo"]);
    assert.equal(left.forCommittee, false);
    assert.deepEqual(Object.keys(left.committeeSettled), ["mo"]);
    assert.deepEqual(left.aboutUids, ["mo"]);
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "mo"), 1);
    left = world.db.read(reportPath("fern"));
    assert.deepEqual([left.answers.mentions, left.spokenTo, left.committeeSettled, left.aboutUids], [[], {}, {}, []]);
    assert.equal(left.followUp.doneByUid, "tess");
    assert.ok(!JSON.stringify(left).includes('"mo"') && !JSON.stringify(left).includes('"paula"'));
  });

  test("staff's lines written through the store's patches keep who pressed findable, and a writer's save keeps them", async () => {
    await put("fern", people([NOT_READ, m("paula", { committee: true })]));
    await put("fern", questions({}));
    const T1 = new Date("2027-02-11T10:00:00Z");
    const T2 = new Date("2027-02-11T11:00:00Z");
    const T3 = new Date("2027-02-11T12:00:00Z");
    const write = (patch) => world.db.poke(reportPath("fern"), patch(world.db.read(reportPath("fern"))));
    write((data) => record.spokenToPatch(data, "mo", { byUid: "tess", at: T1 }));
    write((data) => record.committeeSettledPatch(data, "paula", { byUid: "zach", at: T2, how: "not-now" }));
    write((data) => record.followUpPatch(data, { doneByUid: "tess", doneAt: T3 }));
    let kept = world.db.read(reportPath("fern"));
    assert.deepEqual([kept.staffUids, kept.aboutUids], [["tess", "zach"], ["mo", "paula"]]);
    // A writer's later save keeps the lines and who pressed.
    at("2027-02-11T13:00:00Z");
    assert.equal((await put("fern", people([m("paula", { stoodOut: true })]))).status, 200);
    kept = world.db.read(reportPath("fern"));
    assert.deepEqual([kept.staffUids, kept.aboutUids, kept.spokenTo.mo.byUid], [["tess", "zach"], ["mo", "paula"], "tess"]);
    // A line taken off works both arrays out again.
    write((data) => record.followUpPatch(data, null));
    write((data) => record.spokenToPatch(data, "mo", null));
    kept = world.db.read(reportPath("fern"));
    assert.deepEqual([kept.staffUids, kept.aboutUids, kept.followUp, kept.spokenTo], [["zach"], ["paula"], null, {}]);
  });

  test("a member of staff's account: who pressed becomes nobody, each line stays with its time and how, and they leave staffUids", async () => {
    await put("fern", people([NOT_READ, m("paula", { committee: true })]));
    await put("fern", questions({}));
    const T1 = new Date("2027-02-11T10:00:00Z");
    const write = (patch) => world.db.poke(reportPath("fern"), patch(world.db.read(reportPath("fern"))));
    write((data) => record.spokenToPatch(data, "mo", { byUid: "tess", at: T1 }));
    write((data) => record.committeeSettledPatch(data, "paula", { byUid: "tess", at: T1, how: "flag" }));
    write((data) => record.followUpPatch(data, { doneByUid: "zach", doneAt: T1 }));
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "tess"), 1);
    const left = world.db.read(reportPath("fern"));
    assert.deepEqual(left.spokenTo, { mo: { byUid: null, at: T1 } });
    assert.deepEqual(left.committeeSettled, { paula: { byUid: null, at: T1, how: "flag" } });
    assert.deepEqual(left.followUp, { doneByUid: "zach", doneAt: T1 });
    assert.deepEqual(left.staffUids, ["zach"]);
    assert.deepEqual(left.aboutUids, ["mo", "paula"], "the people the lines are about stay");
    assert.doesNotMatch(JSON.stringify(left), /"tess"/);
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "zach"), 1);
    const after = world.db.read(reportPath("fern"));
    assert.deepEqual([after.followUp, after.staffUids], [{ doneByUid: null, doneAt: T1 }, []]);
    // The person a line is about still goes as before, and their lines with them.
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "mo"), 1);
    assert.deepEqual(world.db.read(reportPath("fern")).spokenTo, {});
  });

  test("the writer's account: part one never sent goes with it; a sent report stays", async () => {
    await put("fern", people([NOT_READ]));
    await put("sana", people([m("mo", { stoodOut: true })]));
    await put("sana", questions({}));
    assert.equal(world.db.read(reportPath("fern")).sentAt, null);
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "fern"), 1);
    assert.deepEqual(reportPaths(), [reportPath("sana")], "part one never sent was kept, or moved");
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "sana"), 1);
    const [moved] = reportPaths().map((path) => world.db.read(path));
    assert.deepEqual([reportPaths().length, moved.writerUid, moved.answers.mentions.map((each) => each.uid)], [1, null, ["mo"]]);
  });

  test("the writer's account: the report stays, in two parts, with no writer at all", async () => {
    await put("fern", people([NOT_READ]));
    await put("fern", questions({ forLead: "Kept." }));
    assert.equal(await accountDeletion.clearSessionReports(world.courseDb, "fern"), 1);
    const [moved] = reportPaths().map((path) => world.db.read(path));
    assert.equal(reportPaths().some((path) => path.includes("fern")), false);
    assert.deepEqual([moved.writerUid, moved.kind, moved.answers.forLead, moved.answers.mentions.map((each) => each.uid)], [null, "two-part", "Kept.", ["mo"]]);
  });
});

// ---------------------------------------------------------------------------
// 7. The one reader and the one door
// ---------------------------------------------------------------------------

function sourceFiles(dir = SRC, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(path, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path);
  }
  return out;
}
const inSrc = (path) => relative(SRC, path).split(sep).join("/");
const withoutComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/**
 * EVERY FILE THAT TOUCHES A FACILITATOR'S NOTES ABOUT PEOPLE as stored: staff's
 * lines by their names anywhere (or by the store's patches that write them,
 * which every writer of staff's lines calls), and `mentions` in a file that
 * reaches session reports. Each is here with why; a new one fails until
 * somebody decides. The account cascade is left out: it takes people out of
 * every collection through the store's own patches and reads none of it.
 */
const TOUCHES_NOTES = {
  "lib/firestore/courseSessionReports.ts": "the store: the shape, the normaliser, and what a deletion writes over it",
  "lib/courses/facilitatorNotes/model.ts": "the module's pure model: the second note, the suggestions and what each reader is shown",
  "lib/courses/facilitatorNotes/reader.ts": "the one reader, for the course's lead and admins, each function behind its own gate",
  "app/api/courses/groups/[groupId]/session-report/route.ts": "the one writer: part one's notes, kept with staff's lines whole on every save",
  "lib/courses/sessionReports/model.ts": "the route's check of part one's body, before anything is read",
  "lib/courses/sessionReports/page.ts": "the writer's own form's loader: their own report so far",
  "lib/courses/sessionReports/formProps.ts": "the writer's own form's props, types alone",
  "features/courses/report/TwoPartReportForm.tsx": "the writer's own form",
  "lib/courses/sessionReports/readers.ts": "the programme's reports page's reader (lead and admins), drawing each note through the module's words; and the writer's own report once closed",
  "features/courses/report/ReportCard.tsx": "the card on the programme's reports page (lead and admins) and the writer's own report once closed",
  // ADDED: the admins' list of people suggested for the committee, and how an admin settles a line on it.
  "lib/courses/facilitatorNotes/committee.ts":
    "the admins' list across courses, read through suggestedForCommittee behind forAdmin, and the one writer of how an admin settled a line, through committeeSettledPatch",
  // ADDED: the course's leads' lines, "Mark as spoken to" after a second note and "Done" on a hand asked for.
  "lib/courses/facilitatorNotes/leadLines.ts":
    "the one writer of the lead's talk (spokenTo, through spokenToPatch) and of a hand followed up (followUp, through followUpPatch), each behind a reader forLeadOrAdmin minted for one course",
  "lib/courses/personPage/fromFacilitators.ts":
    "the card on a person's panel and page, read through notesAbout behind forLeadOrAdmin: whether the lead has spoken to them, and who pressed",
};

/**
 * The files under `src` a file's imports reach inside the notes' module, by the
 * alias or by a relative path (`../facilitatorNotes/model`), static or
 * dynamic: what the door walk reads, so a relative import is not missed.
 */
function notesImportsOf(file, code) {
  const reached = [];
  for (const [, spec] of code.matchAll(/(?:\bfrom|\bimport\s*\(|\bimport|\brequire\s*\()\s*["'`]([^"'`]+)["'`]/g)) {
    const path = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? posix.normalize(posix.join(posix.dirname(file), spec)) : null;
    if (path && (path === "lib/courses/facilitatorNotes" || path.startsWith("lib/courses/facilitatorNotes/"))) reached.push(path);
  }
  return reached;
}

/** Every importer of the module, with the gate it passes. */
const DOOR = {
  "lib/courses/sessionReports/readers.ts": "the model's words alone, behind the programme's reports page's own gate (loadHubProgrammeRun: the lead or an admin)",
  "features/courses/report/TwoPartReportForm.tsx": "own: the model's words alone, on the writer's own form",
  // ADDED: the Flags page's second view, an admin's alone. An entry that starts "admins:" is a route under the admin
  // API that mints its reader through forAdmin, held below.
  "app/api/admin/committee-suggestions/route.ts": "admins: the list of people suggested for the committee, through forAdmin and committeeRows",
  "app/api/admin/committee-suggestions/[uid]/route.ts": "admins: Not now, or the Prioritise flag saved, settled through forAdmin and settleCommittee",
  // ADDED: the course's leads and admins. An entry that starts "leads:" is a route under an intake's own API that
  // refuses a view-as session first and mints its reader through forLeadOrAdmin, held below.
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/spoken-to/route.ts":
    "leads: Mark as spoken to and Undo, behind the term's gate and forLeadOrAdmin, written through markSpokenTo and undoSpokenTo",
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/reports/[reportId]/follow-up/route.ts":
    "leads: Done on a hand asked for, behind the term's gate and forLeadOrAdmin, written through markHandDone",
  "lib/applications/intakes/home/noteLines.ts":
    "an intake's Home, after its own gate: the line after a second note and the hands asked for, through secondNotesOn and handsAskedOn behind forLeadOrAdmin, and the words",
  "lib/courses/personPage/fromFacilitators.ts":
    "the person's page's loader, after its own gate: the card, through notesAbout behind forLeadOrAdmin, and the words",
  "lib/courses/coursework/deskLoad.ts":
    "the reading view of one person's week on an intake: one person's notes that week through forLeadOrAdmin and notesAbout, asked only for an admin or the course's lead and drawn in the report fold to them alone, never to a facilitator",
};

/**
 * A "leads:" door: a route under an intake's own API (never a member's or a
 * public one) whose every handler refuses a view-as session as its first
 * statement, and which mints its reader through `forLeadOrAdmin`.
 */
function leadsDoorHolds(file, code) {
  const plain = withoutComments(code);
  const handlers = [...plain.matchAll(/export async function (?:GET|POST|PUT|PATCH|DELETE)\([^)]*\) \{\s*([^\n]*)/g)];
  return (
    file.startsWith("app/api/admissions/forms/[roundId]/programmes/[programmeId]/") &&
    /\bforLeadOrAdmin\(/.test(plain) &&
    handlers.length > 0 &&
    handlers.every(([, first]) => /^const blocked = await assertNotImpersonating\(\);/.test(first))
  );
}

/** The store, which defines staff's lines and their patches. */
const STAFF_LINES_HOME = "lib/firestore/courseSessionReports.ts";

/**
 * The files that write a report naming staff's lines without one of the
 * store's three patches, each with why it may and the code that shows it.
 * Every other writer of a report that names a line must call that line's
 * patch.
 */
const KEEPS_STAFF_LINES = {
  "app/api/courses/groups/[groupId]/session-report/route.ts": {
    proof: /kept\.staffUids = staffUidsOf\(kept\);/,
    why: "the writer's own save: copies spokenTo, committeeSettled and followUp whole from the stored report, and works staffUids out again from them",
  },
  "lib/firestore/accountDeletion.ts": {
    proof: /reportPatchWithoutStaff\(/,
    why: "the account cascade: finds a member of staff by staffUids and writes the store's own deletion patches, reportPatchWithout and reportPatchWithoutStaff",
  },
};

/** Each staff line, and the patch a writer of it must call. */
const STAFF_LINE_PATCHES = {
  spokenTo: /\bspokenToPatch\(/,
  committeeSettled: /\bcommitteeSettledPatch\(/,
  followUp: /\bfollowUpPatch\(/,
  doneByUid: /\bfollowUpPatch\(/,
  staffUids: /\b(?:spokenToPatch|committeeSettledPatch|followUpPatch)\(/,
};

/** The text between the parenthesis at `open` and the one that closes it. */
function balancedFrom(text, open) {
  let depth = 0;
  for (let at = open; at < text.length; at += 1) {
    if (text[at] === "(") depth += 1;
    else if (text[at] === ")" && --depth === 0) return text.slice(open + 1, at);
  }
  return text.slice(open + 1);
}

/**
 * The arguments of each write a file makes (a set, update or create on a
 * transaction or batch, and a set or update handed an object literal), with
 * every call of a staff line's patch taken out of them: what is left is
 * written raw.
 */
function rawWriteArgs(plain) {
  const out = [];
  for (const write of plain.matchAll(/\b(?:tx|batch|transaction)\.(?:set|update|create)\(|\.(?:set|update)\((?=\s*\{)/g)) {
    let args = balancedFrom(plain, write.index + write[0].length - 1);
    for (let patch; (patch = /\b(?:spokenToPatch|committeeSettledPatch|followUpPatch)\(/.exec(args)); ) {
      const open = patch.index + patch[0].length - 1;
      args = args.slice(0, patch.index) + args.slice(open + balancedFrom(args, open).length + 2);
    }
    out.push(args);
  }
  return out;
}

/**
 * The staff lines a file names without their patch, when the file reaches
 * session reports and writes something: none for a file that does neither.
 * Two checks: a line named anywhere in a file that never calls its patch;
 * and a line named inside a write's own arguments, outside a patch call,
 * even in a file that calls the patch somewhere else. ITS LIMITS: a write
 * handed a variable (`ref.update(patch)`) is seen only by the first check,
 * and a transaction or batch named other than `tx`, `batch` or
 * `transaction` only when its write is handed an object literal. The "one
 * writer" list of `tests/course-session-reports.test.mjs` bounds which files
 * write reports at all.
 */
function staffLineWritesOutsidePatches(code) {
  const plain = withoutComments(code);
  if (!/courseSessionReports|COURSE_SESSION_REPORTS_COLLECTION|sessionReports\/|facilitatorNotes\//.test(plain)) return [];
  if (!/\b(?:tx|batch|transaction)\.(?:set|update|create)\(|\.(?:set|update)\(\s*\{/.test(plain)) return [];
  const raw = rawWriteArgs(plain);
  return Object.entries(STAFF_LINE_PATCHES)
    .filter(([key, patch]) => {
      const named = new RegExp(`\\b${key}\\b`);
      return (named.test(plain) && !patch.test(plain)) || raw.some((args) => named.test(args));
    })
    .map(([key]) => key);
}

describe("7. the one reader and the one door", () => {
  const files = sourceFiles().map((path) => [inSrc(path), readFileSync(path, "utf8")]);
  assert.ok(files.length > 500, `the walk found only ${files.length} files`);

  test("only the listed files name a note's stored keys, and every listed file does", () => {
    const touching = files
      .filter(([, code]) => {
        const plain = withoutComments(code);
        // Staff's lines by their stored names, and by the store's patches that write them.
        if (/\b(?:spokenTo|committeeSettled|forCommittee|mentionsSavedAt|spokenToPatch|committeeSettledPatch|followUpPatch)\b/.test(plain)) return true;
        const reachesReports = /courseSessionReports|sessionReports\/|facilitatorNotes\//.test(plain);
        return reachesReports && /\bmentions\b/.test(plain);
      })
      .map(([file]) => file)
      .sort();
    assert.deepEqual(touching, Object.keys(TOUCHES_NOTES).sort());
  });

  test("every importer of the module is listed with its gate; none is a member's page, a public page or another route", () => {
    const importers = files
      .filter(([file, code]) => !file.startsWith("lib/courses/facilitatorNotes/") && notesImportsOf(file, code).length > 0)
      .map(([file]) => file)
      .sort();
    assert.deepEqual(importers, Object.keys(DOOR).sort());
    for (const [file, code] of files) {
      const reached = notesImportsOf(file, code);
      if (reached.length === 0 || file.startsWith("lib/courses/facilitatorNotes/")) continue;
      const own = DOOR[file]?.startsWith("own:");
      // CHANGED ON PURPOSE: an admins' route, under the admin API, listed as one, that mints its reader through forAdmin.
      const admins = DOOR[file]?.startsWith("admins:") && file.startsWith("app/api/admin/") && /\bforAdmin\(/.test(withoutComments(code));
      // CHANGED ON PURPOSE (the course's leads' lines): a route under an intake's own API, listed as one, that refuses a
      // view-as session first and mints its reader through forLeadOrAdmin.
      const leads = DOOR[file]?.startsWith("leads:") && leadsDoorHolds(file, code);
      if (/^app\/\(app\)\/learn\/|^app\/\(public\)\/|^app\/api\//.test(file)) assert.ok(own || admins || leads, `${file} reaches the notes from a page or route a member can reach`);
      if (DOOR[file]?.startsWith("admins:")) assert.ok(admins, `${file} is listed as an admins' route and is not one, or does not mint its reader through forAdmin`);
      if (DOOR[file]?.startsWith("leads:")) assert.ok(leads, `${file} is listed as a leads' route and is not one under an intake, or does not refuse view-as first and mint its reader through forLeadOrAdmin`);
      // The reader is the server's: a client file imports the model's words alone.
      if (/^\s*["']use client["']/.test(code)) assert.ok(!reached.some((path) => /facilitatorNotes\/reader/.test(path)), `${file} is a client file and imports the reader`);
    }
    assert.match(readFileSync(join(SRC, "lib", "courses", "facilitatorNotes", "reader.ts"), "utf8"), /^import "server-only";/);
  });

  // ADDED: the leads' door is held to its route's place, its guard and its gate.
  test("a leads' door is a route under an intake whose every handler refuses view-as first and mints through forLeadOrAdmin", () => {
    const at = "app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/x/route.ts";
    const good =
      "export async function POST(req: Request, ctx: Ctx) {\n  const blocked = await assertNotImpersonating();\n  if (blocked) return blocked;\n  const r = await forLeadOrAdmin(db, user, runId);\n}";
    assert.equal(leadsDoorHolds(at, good), true);
    assert.equal(leadsDoorHolds("app/api/courses/runs/[runId]/x/route.ts", good), false, "not under an intake");
    assert.equal(leadsDoorHolds(at, good.replace("forLeadOrAdmin(", "forAdmin(")), false, "no lead's gate");
    assert.equal(leadsDoorHolds(at, good.replace("const blocked = await assertNotImpersonating();\n  ", "")), false, "no view-as guard first");
    assert.equal(
      leadsDoorHolds(at, `${good}\nexport async function DELETE(req: Request) {\n  const user = await getCurrentUser();\n}`),
      false,
      "one handler without the guard first",
    );
    assert.equal(leadsDoorHolds(at, "const r = forLeadOrAdmin(db, user, runId);"), false, "no handler at all");
  });

  test("the door walk sees the module reached by a relative path, static or dynamic, as surely as by the alias", () => {
    const red = [
      ["lib/courses/sessionReports/nearby.ts", 'import { NOTE_WORDS } from "../facilitatorNotes/model";'],
      ["features/courses/report/Nearby.tsx", 'import { notesAbout } from "../../../lib/courses/facilitatorNotes/reader";'],
      ["app/api/courses/nearby/route.ts", 'const reader = await import("../../../../lib/courses/facilitatorNotes/reader");'],
      ["lib/courses/nearby.ts", 'export { NOTE_KINDS } from "./facilitatorNotes/model";'],
      ["lib/courses/other.ts", 'import { x } from "@/lib/courses/facilitatorNotes/model";'],
    ];
    for (const [file, code] of red) assert.equal(notesImportsOf(file, code).length, 1, `${file} reaches the module unseen`);
    const green = [
      ["lib/courses/sessionReports/nearby.ts", 'import { x } from "./facilitatorNotesWords";'],
      ["lib/other/thing.ts", 'import { x } from "../facilitatorNotes/model";'],
      ["lib/courses/other.ts", 'import { x } from "@/lib/courses/facilitatorNotesElsewhere/model";'],
    ];
    for (const [file, code] of green) assert.deepEqual(notesImportsOf(file, code), [], `${file} is read as reaching the module`);
  });

  test("the name of a facilitator's remark is a note, never a flag, in every name a person can read in code", () => {
    for (const [file, code] of files) {
      if (!(file in TOUCHES_NOTES)) continue;
      // The admins' own flag is named only where an admin settles a suggestion with it.
      const named = withoutComments(code).replace(/how: "flag" \| "not-now"|raw\.how === "flag"|"flag"/g, "");
      assert.doesNotMatch(named, /\bflag/i, `${file} names a facilitator's note a flag`);
    }
  });

  test("the week's review reads no note: its gathering names none of the new answers", () => {
    const gather = withoutComments(readFileSync(join(SRC, "lib", "courses", "weekReview", "gather.ts"), "utf8"));
    assert.doesNotMatch(gather, /\bmentions\b|handNote|wantsHand|howWord|twoPart|\.\.\.report\.answers/);
  });

  // ADDED: staff's lines are written only through the store's patches, which keep `aboutUids` and `staffUids`.
  test("staff's lines on a report are written only through the store's patches, so who pressed is always findable", () => {
    for (const [file, code] of files) {
      if (file === STAFF_LINES_HOME) continue;
      const missing = staffLineWritesOutsidePatches(code);
      if (file in KEEPS_STAFF_LINES) {
        assert.match(withoutComments(code), KEEPS_STAFF_LINES[file].proof, `${file} no longer keeps staff's lines as its entry says`);
        continue;
      }
      assert.deepEqual(missing, [], `${file} writes a report naming ${missing.join(", ")} without the store's patch for it`);
    }
    for (const file of Object.keys(KEEPS_STAFF_LINES)) assert.ok(files.some(([each]) => each === file), `${file} is listed and is gone`);
  });

  test("the walk of staff's lines catches a write outside the patches, and lets through one through them", () => {
    const red = [
      "import { COURSE_SESSION_REPORTS_COLLECTION } from '@/lib/firestore/courseSessionReports'; tx.update(ref, { [`committeeSettled.${uid}`]: { byUid, at, how } });",
      "import { COURSE_SESSION_REPORTS_COLLECTION } from '@/lib/firestore/courseSessionReports'; tx.update(ref, { followUp: { doneByUid: uid, doneAt: now } });",
      "import { x } from '@/lib/courses/sessionReports/readers'; batch.set(ref, { spokenTo: { [uid]: line } }, { merge: true });",
      "const ref = db.collection(COURSE_SESSION_REPORTS_COLLECTION).doc(id); await ref.update({ staffUids: [] });",
      "import { y } from '@/lib/courses/facilitatorNotes/model'; tx.update(ref, { doneByUid: uid });",
      // A raw write beside a call of the same line's patch, in one file.
      "import { committeeSettledPatch, COURSE_SESSION_REPORTS_COLLECTION } from '@/lib/firestore/courseSessionReports'; tx.update(ref, committeeSettledPatch(data, uid, line)); tx.update(other, { [`committeeSettled.${uid}`]: null });",
      "import { spokenToPatch } from '@/lib/firestore/courseSessionReports'; tx.update(ref, spokenToPatch(data, uid, line)); await ref.update({ staffUids: [] });",
    ];
    for (const code of red) assert.notDeepEqual(staffLineWritesOutsidePatches(code), [], `the walk let through: ${code}`);
    const green = [
      "import { committeeSettledPatch, COURSE_SESSION_REPORTS_COLLECTION } from '@/lib/firestore/courseSessionReports'; const s = report.committeeSettled; tx.update(ref, committeeSettledPatch(data, uid, line));",
      "import { followUpPatch, COURSE_SESSION_REPORTS_COLLECTION } from '@/lib/firestore/courseSessionReports'; tx.update(ref, followUpPatch(data, { doneByUid: uid, doneAt: now }));",
      // A patch call nested in a write, with a line's name in the patch's own arguments.
      "import { committeeSettledPatch, COURSE_SESSION_REPORTS_COLLECTION } from '@/lib/firestore/courseSessionReports'; tx.update(snap.ref, committeeSettledPatch(data, uid, { byUid: reader.uid, at: now, how }));",
      // Somewhere else that is not a session report: a circulation's staffUids, a survey's follow-up.
      "import { circulations } from '@/lib/firestore/circulations'; tx.update(ref, { staffUids: [] });",
      // A reader of reports that writes nothing.
      "import { COURSE_SESSION_REPORTS_COLLECTION } from '@/lib/firestore/courseSessionReports'; const by = report.followUp?.doneByUid;",
    ];
    for (const code of green) assert.deepEqual(staffLineWritesOutsidePatches(code), [], `the walk caught: ${code}`);
  });
});
