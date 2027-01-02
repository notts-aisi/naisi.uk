/**
 * The team's read marks and point-outs on somebody's week: the store
 * (`src/lib/courses/coursework/readMarks.ts`), its one writer
 * (`POST /api/courses/runs/[runId]/work-read`), the rating's comment made
 * optional on a course of a per-course term, and what takes them away.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 *  1. THE ROUTE AS EVERY READER: a member and the person whose work it is are
 *     refused; the facilitators named on the person's group mark and point
 *     out, and read back only their own point-out; a facilitator of another
 *     group, somebody who facilitates another group and holds a place in
 *     this one, and the lead of another course are refused; the course's lead
 *     and an admin mark and read every point-out with who wrote it; a
 *     view-as session is refused first. A facilitator's own work is the
 *     lead's and admins'. Somebody asked to accept their group and not yet
 *     is the lead's and admins' too.
 *  2. WHAT MAY BE MARKED: only a piece of that week the reader may read in
 *     full now. A written answer not sent before the session cannot be; a
 *     reflection can, as typed; a task once finished; a link box holding a
 *     link; a fill-in box. Undo takes off only the caller's own mark.
 *  3. A COURSE OF A COMBINED FORM: 409, nothing written, and its first-read
 *     beacon writes `firstReadAt` as it always has.
 *  4. THE RATING'S COMMENT, optional on an intake's run, required on a
 *     combined form's.
 *  5. THE STORE, pure: never throws, who reads which point-out, the patches.
 *  6. THE MARKS NEVER REACH THE PERSON, by the record's normaliser and by the
 *     tree (every page and route that can reach the store is listed, and none
 *     is a page of the person's own), and the two point-out fields always
 *     written together. Red cases included.
 *  7. ACCOUNT DELETION: a deleted account's point-outs are taken off other
 *     people's weeks.
 *
 * Real: the route, the ratings route, the gates, the account sweep's step.
 * Faked: see `tests/lib/facilitatorWeekWorld.mjs`. Every word is made up for
 * these tests, and every address is on example.com.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { importersOf, walkEachFrom } from "./lib/clientGraph.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { AGI, B, NOW, ROUND, RUN, facilitatorWeekSeed, makeFacilitatorWeekWorld } from "./lib/facilitatorWeekWorld.mjs";
import { enrolment } from "./lib/hubAttendanceWorld.mjs";
import { COURSE, INTAKE, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeFacilitatorWeekWorld("__readMarksSuite");
const route = await w.courseRoute("runs", "[runId]", "work-read");
const ratings = await w.courseRoute("runs", "[runId]", "work-ratings");
const firstRead = await w.courseRoute("runs", "[runId]", "first-read");
const marks = await w.loadTs(join("lib", "courses", "coursework", "readMarks.ts"));
const pieceFacts = await w.loadTs(join("lib", "courses", "coursework", "pieceFacts.ts"));
const pieceState = await w.loadTs(join("lib", "courses", "coursework", "pieceState.ts"));
const door = await w.loadTs(join("lib", "courses", "coursework", "newVersionRead.ts"));
const stateWords = await w.loadTs(join("lib", "courses", "coursework", "pieceStateWords.ts"));
const ratingWords = await w.loadTs(join("lib", "courses", "workRatings", "words.ts"));
const weekWorkStore = await w.loadTs(join("lib", "firestore", "courseWeekWork.ts"));
const accountDeletion = await w.loadTs(join("lib", "firestore", "accountDeletion.ts"));

const run = (text) => ({ text });
const p = (...runs) => ({ type: "p", runs });

/** Week 3: week 1's shape, then a written answer, a fill-in box, a task and a link box in a fourth part. */
function weekThree() {
  return {
    weekNumber: 3,
    title: "The ferry timetable",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: true,
    blocks: [
      ...weekOneBlocks("k3"),
      {
        id: "k3-p4",
        type: "part",
        title: "Your crossing",
        time: "About 30 minutes",
        framing: [],
        blocks: [
          { id: "k3-wa", type: "writtenAnswer", prompt: [p(run("Which crossing would you cut first, and why?"))], boxes: [], guidance: [], words: { min: 1, max: 200 }, due: "dayBefore" },
          { id: "k3-fi", type: "fillIn", title: "My crossing plan", groups: [{ heading: "My first step", boxes: [{ id: "k3-fb1", label: "" }] }] },
          { id: "k3-tk", type: "task", title: "Find a timetable", what: [p(run("Find an old ferry timetable and keep a link to it."))], closes: "link", linkLabel: "Link to it", question: "", answerWords: null, driveOnly: false, minutes: null },
          { id: "k3-lb", type: "linkBox", label: "Your map", hint: "", driveOnly: false, minutes: null },
        ],
      },
    ],
  };
}

const SENT = new Date("2026-11-16T09:00:00Z");
const row = (uid, id) => `courseExerciseResponses/${RUN.agi}__${uid}__w03__${id}`;

/** A written answer as its routes store one: sent unless `sent` is null. */
function answer(uid, text, { sent = SENT, saved = SENT } = {}) {
  return {
    runId: RUN.agi,
    uid,
    weekId: "w03",
    weekNumber: 3,
    exerciseId: "k3-wa",
    responseType: "text",
    text,
    words: text.split(/\s+/).length,
    ...(sent ? { submittedAt: sent, firstSentAt: sent, sentAt: sent } : {}),
    updatedAt: saved,
    reviewStatus: "unreviewed",
  };
}

const base = (uid, id, kind, over) => ({ runId: RUN.agi, uid, weekId: "w03", weekNumber: 3, exerciseId: id, kind, submittedAt: null, reviewStatus: "unreviewed", updatedAt: SENT, ...over });

/** The world on a combined form, as the rest of the suites have it. */
function combinedSeed() {
  return facilitatorWeekSeed({
    [`courseRuns/${RUN.agi}/weeks/w03`]: weekThree(),
    [row("chloe", "k3-wa")]: answer("chloe", "The night crossing, since nobody takes it."),
    [row("farah", "k3-wa")]: answer("farah", "A draft that is not sent yet.", { sent: null, saved: new Date("2026-11-16T20:00:00Z") }),
    [row("rahul", "k3-wa")]: answer("rahul", "The winter crossing, which loses money."),
    [row("kofi", "k3-wa")]: answer("kofi", "None of them: they all carry post."),
    [row("chloe", "k3-fb1")]: base("chloe", "k3-fb1", "fillIn", { responseType: "text", text: "Ask the harbour office." }),
    [row("chloe", "k3-tk")]: base("chloe", "k3-tk", "task", { responseType: "link", linkUrl: "https://example.com/timetable", text: "", firstSentAt: SENT, sentAt: SENT }),
    [row("farah", "k3-tk")]: base("farah", "k3-tk", "task", { responseType: "link", linkUrl: "https://example.com/draft", text: "" }),
    [row("chloe", "k3-lb")]: base("chloe", "k3-lb", "linkBox", { responseType: "link", linkUrl: "https://example.com/map" }),
    // Kofi was asked to accept his group and has not yet: named to the lead and admins alone.
    [`courseEnrolments/${RUN.agi}__kofi`]: enrolment("kofi", B, { groupReplyBy: "2026-11-20" }),
    // Tom facilitates Group C, and holds a place in Group B.
    [`courseEnrolments/${RUN.agi}__tom`]: enrolment("tom", B),
  });
}

/** The same world with the run named by an intake of a per-course term, led by Claudia, and by no combined form. */
function intakeSeed() {
  const seed = combinedSeed();
  seed[`admissionRounds/${ROUND}`] = structuredClone(seed[`admissionRounds/${ROUND}`]);
  seed[`admissionRounds/${ROUND}`].programmes[AGI].runId = "";
  seed[`admissionRounds/${TERM}`] = termDoc({
    programmeIds: [INTAKE],
    programmes: { [INTAKE]: intakeEntry({ leadUid: "claudia", reviewerUids: [], runId: RUN.agi, courseId: COURSE.agi }) },
  });
  return seed;
}

beforeEach(() => w.reset(intakeSeed()));

/** Every piece of week 3, as a page lists them. */
const PIECES = pieceFacts.weekPiecesOf(weekThree());

/**
 * The pieces named, each with its version as a page that drew it now would
 * send it (the one builder of the facts, over what is stored): null for a
 * piece the week does not ask or nothing saved. `dueAt` is the person's
 * session: none before it, a past one after it.
 */
function drawn(uid, ids, { dueAt = null } = {}) {
  const pieces = PIECES.filter((piece) => ids.includes(piece.id));
  const rows = new Map(pieces.map((piece) => [piece.id, w.world.db.read(row(uid, piece.id)) ?? null]));
  const built = pieceFacts.pieceFactsOf({ pieces, rows, owner: { runId: RUN.agi, uid }, dueAt, now: new Date(), boxesRead: true });
  return ids.map((id) => ({ id, version: built.find((piece) => piece.id === id)?.version ?? null }));
}

const AFTER_SESSION = new Date("2026-11-17T18:30:00Z");
const PAST_SESSION = new Date("2026-11-17T18:00:00Z");

const recordPath = (uid) => `courseWeekWork/${RUN.agi}__${uid}__w03`;
const record = (uid) => w.world.db.read(recordPath(uid)) ?? null;
const ask = (who, body, options = {}) => w.call(who, route.POST, { runId: RUN.agi }, { body, course: true, ...options });
const markRead = (who, uid, ids, extra = {}) => ask(who, { uid, weekId: "w03", read: drawn(uid, ids, extra.drawnAt ? { dueAt: extra.drawnAt } : {}), ...omit(extra, "drawnAt") });
function omit(object, key) {
  const { [key]: _gone, ...rest } = object;
  return rest;
}
const notFinished = (name) => stateWords.pieceNotFinishedWords(name);

describe("1. the route as every reader", () => {
  test("a facilitator named on the group marks the person's pieces for the whole team, with who, the server's time and the version read", async () => {
    const out = await markRead("rahul", "chloe", ["k3-wa", "k3-rp1"]);
    assert.equal(out.status, 200, JSON.stringify(out.body));
    assert.deepEqual(Object.keys(out.body).sort(), ["notSaved", "ok", "pointedOut", "read"]);
    assert.deepEqual(out.body, { ok: true, read: ["k3-rp1", "k3-wa"], notSaved: [], pointedOut: {} });
    const stored = record("chloe");
    assert.deepEqual(Object.keys(stored.teamRead).sort(), ["k3-rp1", "k3-wa"]);
    assert.equal(stored.teamRead["k3-wa"].byUid, "rahul");
    assert.equal(stored.teamRead["k3-wa"].at.getTime(), NOW.getTime());
    assert.equal(stored.teamRead["k3-wa"].version.getTime(), SENT.getTime());
    assert.deepEqual([stored.runId, stored.uid, stored.weekId, stored.weekNumber], [RUN.agi, "chloe", "w03", 3]);
    // A co-facilitator named on the group marks too: one mark for the team, the next reader's.
    const again = await markRead("sofia", "chloe", ["k3-wa"]);
    assert.equal(again.status, 200);
    assert.equal(record("chloe").teamRead["k3-wa"].byUid, "sofia");
    assert.equal(record("chloe").teamRead["k3-rp1"].byUid, "rahul");
  });

  test("the course's lead and an admin mark", async () => {
    assert.equal((await markRead("claudia", "chloe", ["k3-wa"])).status, 200);
    assert.equal(record("chloe").teamRead["k3-wa"].byUid, "claudia");
    assert.equal((await markRead("zach", "farah", ["k3-rp1"])).status, 200);
    assert.equal(record("farah").teamRead["k3-rp1"].byUid, "zach");
  });

  test("everybody else is told the same 404, and nothing is written", async () => {
    const before = w.everything();
    for (const who of [
      "chloe", // the person whose work it is: nobody marks their own
      "farah", // a member in the same group
      "amara", // a member in another group
      "tom", // facilitates another group, and holds a place in this one
      "grace", // facilitates another group
      "tess", // leads another course
      "lloyd", // reviews applications
      "yusuf", // the run's track lead, no other role
    ]) {
      const out = await markRead(who, "chloe", ["k3-wa"], { pointedOut: { "k3-wa": "standout" } });
      assert.deepEqual([who, out.status, out.body], [who, 404, { error: "Not found" }]);
    }
    assert.equal(w.everything(), before);
  });

  test("signed out is 401 and a view-as session is refused first", async () => {
    const before = w.everything();
    assert.equal((await markRead(null, "chloe", ["k3-wa"])).status, 401);
    const refused = await ask("zach", { uid: "chloe", weekId: "w03", read: drawn("chloe", ["k3-wa"]) }, { viewAs: true });
    assert.equal(refused.status, 403);
    assert.equal(w.everything(), before);
  });

  test("a facilitator's own work is the lead's and admins', never a co-facilitator's", async () => {
    assert.equal((await markRead("sofia", "rahul", ["k3-wa"])).status, 404);
    assert.equal((await markRead("rahul", "rahul", ["k3-wa"])).status, 404);
    assert.equal((await markRead("claudia", "rahul", ["k3-wa"])).status, 200);
    // Somebody who facilitates another group and holds a place here: their work is a facilitator's own.
    assert.equal((await markRead("rahul", "tom", ["k3-rp1"])).status, 404);
  });

  test("somebody asked to accept their group and not yet: the lead's and admins' alone", async () => {
    assert.equal((await markRead("rahul", "kofi", ["k3-wa"])).status, 404);
    assert.equal((await markRead("sofia", "kofi", ["k3-wa"], { pointedOut: { "k3-wa": "standout" } })).status, 404);
    assert.equal((await markRead("claudia", "kofi", ["k3-wa"])).status, 200);
    assert.equal((await markRead("zach", "kofi", ["k3-wa"])).status, 200);
  });

  test("pointing a piece out: each writer's own, one a piece, with who and as what; a facilitator reads back only their own", async () => {
    const rahul = await markRead("rahul", "chloe", [], { pointedOut: { "k3-wa": "standout", "k3-rp1": "needs-a-hand" } });
    assert.deepEqual(rahul.body, { ok: true, read: [], notSaved: [], pointedOut: { "k3-rp1": "needs-a-hand", "k3-wa": "standout" } });
    const lead = await markRead("claudia", "chloe", [], { pointedOut: { "k3-wa": "needs-a-hand" } });
    assert.deepEqual(lead.body.pointedOut, { "k3-wa": "needs-a-hand" });
    const stored = record("chloe");
    assert.deepEqual(stored.pointOutByUids.sort(), ["claudia", "rahul"]);
    assert.deepEqual(Object.keys(stored.pointOuts.rahul).sort(), ["k3-rp1", "k3-wa"]);
    assert.equal(stored.pointOuts.rahul["k3-wa"].kind, "standout");
    assert.equal(stored.pointOuts.rahul["k3-wa"].role, "facilitator");
    assert.equal(stored.pointOuts.claudia["k3-wa"].role, "lead");
    // The answer names the caller's own point-outs, never anybody else's.
    assert.deepEqual((await markRead("sofia", "chloe", [])).body.pointedOut, {});
    assert.deepEqual((await markRead("rahul", "chloe", [])).body.pointedOut, { "k3-rp1": "needs-a-hand", "k3-wa": "standout" });

    const read = marks.readMarksOf(record("chloe"));
    const reader = (uid, isAdmin, isLead, mayAct = true) => ({ uid, isAdmin, isLead, mayAct });
    assert.deepEqual(marks.pointOutsFor(reader("claudia", false, true), read).map((entry) => [entry.byUid, entry.pieceId, entry.kind, entry.role]).sort(), [
      ["claudia", "k3-wa", "needs-a-hand", "lead"],
      ["rahul", "k3-rp1", "needs-a-hand", "facilitator"],
      ["rahul", "k3-wa", "standout", "facilitator"],
    ]);
    assert.equal(marks.pointOutsFor(reader("zach", true, false), read).length, 3);
    assert.deepEqual(marks.pointOutsFor(reader("rahul", false, false), read).map((entry) => entry.byUid), ["rahul", "rahul"]);
    assert.deepEqual(marks.pointOutsFor(reader("sofia", false, false), read), []);
    // The person, and anybody the gate does not let act on the work, an admin included: none.
    assert.deepEqual(marks.pointOutsFor(reader("chloe", false, false, false), read), []);
    assert.deepEqual(marks.pointOutsFor(reader("zach", true, false, false), read), []);

    // One taken off with null: the rest stay, and the writer stays on the list.
    const one = await markRead("rahul", "chloe", [], { pointedOut: { "k3-rp1": null } });
    assert.deepEqual(one.body.pointedOut, { "k3-wa": "standout" });
    assert.deepEqual(Object.keys(record("chloe").pointOuts.rahul), ["k3-wa"]);
    assert.deepEqual(record("chloe").pointOutByUids.sort(), ["claudia", "rahul"]);
    // The last taken off: the writer's entry goes whole, and they leave the list in the same write.
    const off = await markRead("rahul", "chloe", [], { pointedOut: { "k3-wa": null } });
    assert.deepEqual(off.body.pointedOut, {});
    assert.deepEqual(Object.keys(record("chloe").pointOuts), ["claudia"]);
    assert.deepEqual(record("chloe").pointOutByUids, ["claudia"]);
    // Taking off what is not there, or setting what is, writes nothing.
    const before = w.everything();
    assert.equal((await markRead("sofia", "chloe", [], { pointedOut: { "k3-wa": null } })).status, 200);
    assert.equal((await markRead("claudia", "chloe", [], { pointedOut: { "k3-wa": "needs-a-hand" } })).status, 200);
    assert.equal(w.everything(), before);
  });
});

describe("2. what may be marked, and a press never refused whole for one piece", () => {
  test("a written answer not sent before the session is not marked; a reflection beside it is", async () => {
    const both = await markRead("rahul", "farah", ["k3-rp1", "k3-wa"]);
    assert.equal(both.status, 200, JSON.stringify(both.body));
    assert.deepEqual(both.body.read, ["k3-rp1"]);
    assert.deepEqual(both.body.notSaved, [{ id: "k3-wa", why: "not-finished", error: notFinished("The written answer") }]);
    assert.deepEqual(Object.keys(record("farah").teamRead), ["k3-rp1"]);
  });

  test("once the session has started, the unsent answer is read in full, and may be marked", async () => {
    mock.timers.setTime(AFTER_SESSION.getTime());
    try {
      const out = await markRead("rahul", "farah", ["k3-wa"], { drawnAt: PAST_SESSION });
      assert.deepEqual([out.status, out.body.read, out.body.notSaved], [200, ["k3-wa"], []]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("a task once finished, a link box holding a link, a fill-in box; each piece that may not be marked says why", async () => {
    const out = await markRead("rahul", "chloe", ["k3-tk", "k3-lb", "k3-fb1"]);
    assert.deepEqual([out.status, out.body.notSaved], [200, []]);
    assert.deepEqual(Object.keys(record("chloe").teamRead).sort(), ["k3-fb1", "k3-lb", "k3-tk"]);
    // Farah's task is not finished; she has no link box, no fill-in box and nothing in one reflection; one id is no piece of the week.
    const farah = await markRead("rahul", "farah", ["k3-tk", "k3-lb", "k3-fb1", "k3-rp5", "not-a-piece"]);
    assert.equal(farah.status, 200);
    assert.deepEqual(farah.body.notSaved, [
      { id: "k3-tk", why: "not-finished", error: notFinished("The task “Find a timetable”") },
      { id: "k3-lb", why: "not-finished", error: notFinished("The link box “Your map”") },
      { id: "k3-fb1", why: "not-finished", error: notFinished("The box “My first step”") },
      // A reflection of the week she has not written in.
      { id: "k3-rp5", why: "not-finished", error: notFinished("The reflection") },
      { id: "not-a-piece", why: "stale", error: stateWords.READ_MARK_STALE },
    ]);
    assert.equal(record("farah"), null);
    // Kofi wrote no reflection: nothing to read in it.
    assert.deepEqual((await markRead("claudia", "kofi", ["k3-rp1"])).body.notSaved, [{ id: "k3-rp1", why: "not-finished", error: notFinished("The reflection") }]);
  });

  test("an edit saved while the reader had the page open is not stamped Read", async () => {
    const page = drawn("chloe", ["k3-rp1", "k3-wa"]);
    // Chloe changes her reflection while Rahul reads.
    w.world.db.poke(row("chloe", "k3-rp1"), { text: "Thirty-nine, now I think of it.", updatedAt: new Date("2026-11-17T11:50:00Z") });
    const out = await ask("rahul", { uid: "chloe", weekId: "w03", read: page });
    assert.equal(out.status, 200);
    assert.deepEqual(out.body.read, ["k3-wa"]);
    assert.deepEqual(out.body.notSaved, [
      { id: "k3-rp1", why: "changed", error: "The reflection changed while you were reading it. Open it again to read the latest." },
    ]);
    assert.deepEqual(Object.keys(record("chloe").teamRead), ["k3-wa"]);
    // Opened again: the latest is read and marked.
    assert.deepEqual((await markRead("rahul", "chloe", ["k3-rp1"])).body.notSaved, []);
    assert.equal(record("chloe").teamRead["k3-rp1"].version.getTime(), new Date("2026-11-17T11:50:00Z").getTime());
  });

  test("a mark keeps its version: a save after it reads Changed, never Read", async () => {
    await markRead("rahul", "chloe", ["k3-rp1"]);
    const reading = () => {
      const stored = marks.readMarksOf(record("chloe"));
      const [piece] = pieceFacts.pieceFactsOf({
        pieces: PIECES.filter((each) => each.id === "k3-rp1"),
        rows: new Map([["k3-rp1", w.world.db.read(row("chloe", "k3-rp1"))]]),
        owner: { runId: RUN.agi, uid: "chloe" },
        dueAt: null,
        now: new Date(),
        marks: marks.pieceMarksOf(stored),
      });
      return pieceState.readingStateOf(piece.piece);
    };
    assert.equal(reading(), "read");
    w.world.db.poke(row("chloe", "k3-rp1"), { text: "Forty-one.", updatedAt: new Date("2026-11-17T11:00:00Z") });
    // Saved before the press landed, after the version read: changed all the same.
    assert.equal(reading(), "changed");
  });

  test("Undo takes off only the caller's own mark", async () => {
    await markRead("rahul", "chloe", ["k3-wa", "k3-rp1"]);
    await markRead("sofia", "chloe", ["k3-rp1"]);
    const out = await markRead("rahul", "chloe", [], { unread: ["k3-wa", "k3-rp1"] });
    assert.deepEqual(out.body, { ok: true, read: ["k3-rp1"], notSaved: [], pointedOut: {} });
    assert.deepEqual(Object.keys(record("chloe").teamRead), ["k3-rp1"]);
    assert.equal(record("chloe").teamRead["k3-rp1"].byUid, "sofia");
  });

  test("a point-out on a piece the week does not ask is not kept, and says why", async () => {
    const out = await markRead("rahul", "chloe", [], { pointedOut: { "not-a-piece": "standout" } });
    assert.deepEqual([out.status, out.body.notSaved, out.body.pointedOut], [200, [{ id: "not-a-piece", why: "stale", error: stateWords.READ_MARK_STALE }], {}]);
    assert.equal(record("chloe"), null);
  });

  test("the body is checked before anything is read", async () => {
    const before = w.everything();
    const version = SENT.toISOString();
    for (const body of [
      {},
      { uid: "chloe" },
      { uid: "chloe", weekId: "week3" },
      { uid: "chloe", weekId: "w00" },
      { uid: "chloe", weekId: "w03", read: "k3-wa" },
      { uid: "chloe", weekId: "w03", read: ["k3-wa"] },
      { uid: "chloe", weekId: "w03", read: [7] },
      { uid: "chloe", weekId: "w03", read: [{ id: "a/b", version }] },
      { uid: "chloe", weekId: "w03", read: [{ id: "k3-wa", version: "yesterday" }] },
      { uid: "chloe", weekId: "w03", read: [{ id: "k3-wa" }] },
      { uid: "chloe", weekId: "w03", read: [{ id: "k3-wa", version }, { id: "k3-wa", version: "2026-11-16T10:00:00.000Z" }] },
      { uid: "chloe", weekId: "w03", read: [{ id: "k3-wa", version }], unread: ["k3-wa"] },
      { uid: "chloe", weekId: "w03", pointedOut: "standout" },
      { uid: "chloe", weekId: "w03", pointedOut: { "k3-wa": "flag" } },
      { uid: "chloe", weekId: "w03", pointedOut: ["k3-wa"] },
      { uid: "chloe", weekId: "w03", read: Array.from({ length: 61 }, (_, n) => ({ id: `id-${n}`, version })) },
    ]) {
      const out = await ask("chloe", body);
      assert.deepEqual([JSON.stringify(body).slice(0, 60), out.status, out.body.error], [JSON.stringify(body).slice(0, 60), 400, stateWords.SAY_WHICH_PIECES]);
    }
    assert.equal(w.everything(), before);
  });
});

describe("3. a course of a combined form keeps its reading as it was", () => {
  beforeEach(() => w.reset(combinedSeed()));

  test("the gate first: refused callers the same 404, those it admits 409 with one sentence; nothing written", async () => {
    const before = w.everything();
    for (const who of ["rahul", "claudia", "zach"]) {
      const out = await markRead(who, "chloe", ["k3-wa"], { pointedOut: { "k3-wa": "standout" } });
      assert.deepEqual([who, out.status, out.body.error], [who, 409, stateWords.READ_MARKS_INTAKE_ONLY]);
    }
    // A signed-in stranger learns nothing about what kind of course the run is.
    for (const who of ["farah", "chloe", "tess", "amara"]) {
      const out = await markRead(who, "chloe", ["k3-wa"]);
      assert.deepEqual([who, out.status, out.body], [who, 404, { error: "Not found" }]);
    }
    // A run that does not exist: the same 404.
    const none = await w.call("rahul", route.POST, { runId: "no-such-run" }, { body: { uid: "chloe", weekId: "w03", read: drawn("chloe", ["k3-wa"]) }, course: true });
    assert.deepEqual([none.status, none.body], [404, { error: "Not found" }]);
    assert.equal(w.everything(), before);
  });

  test("its first-read beacon writes firstReadAt as it always has", async () => {
    const out = await w.call("rahul", firstRead.POST, { runId: RUN.agi }, { body: { weekId: "w03", people: [{ uid: "chloe", ids: ["k3-wa"] }] }, course: true });
    assert.equal(out.status, 200);
    assert.ok(record("chloe").firstReadAt["k3-wa"]);
    assert.equal(record("chloe").teamRead, undefined);
  });
});

describe("4. the rating's comment", () => {
  const rate = (who, uid, comment) =>
    w.call(who, ratings.PUT, { runId: RUN.agi }, { body: { uid, weekId: "w03", itemId: "k3-wa", rating: 7, ...(comment === undefined ? {} : { comment }) }, course: true });

  test("optional on an intake's run: a rating saves with none, stored as nothing", async () => {
    for (const comment of [undefined, "", "   "]) {
      const out = await rate("claudia", "chloe", comment);
      assert.equal(out.status, 200, JSON.stringify(out.body));
      const stored = w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`);
      assert.deepEqual([stored.rating, stored.comment], [7, ""]);
    }
    // A comment still saves as it always has.
    assert.equal((await rate("zach", "chloe", "Clear about the trade-off.")).status, 200);
    // The rating stays required, and a comment that is not words is still refused.
    const none = await w.call("claudia", ratings.PUT, { runId: RUN.agi }, { body: { uid: "chloe", weekId: "w03", itemId: "k3-wa" }, course: true });
    assert.deepEqual([none.status, none.body.error], [400, ratingWords.PICK_A_RATING]);
    assert.deepEqual([(await rate("claudia", "chloe", 42)).status], [400]);
    // A facilitator never rates, comment or none.
    assert.equal((await rate("rahul", "chloe", "")).status, 403);
  });

  test("required on a combined form's run, exactly as before, for those the gate admits", async () => {
    w.reset(combinedSeed());
    for (const comment of [undefined, "", "   "]) {
      const out = await rate("claudia", "chloe", comment);
      assert.deepEqual([out.status, out.body.error], [400, ratingWords.WRITE_A_COMMENT]);
    }
    assert.equal((await rate("claudia", "chloe", "Clear about the trade-off.")).status, 200);
  });

  test("the gate answers first: a refused caller with no comment is told the same on both kinds of course", async () => {
    const intake = [];
    for (const who of ["rahul", "farah", "tess"]) intake.push([who, (await rate(who, "chloe", undefined)).status]);
    w.reset(combinedSeed());
    const combined = [];
    for (const who of ["rahul", "farah", "tess"]) combined.push([who, (await rate(who, "chloe", undefined)).status]);
    assert.deepEqual(combined, intake);
    assert.ok(intake.every(([, status]) => status === 403), JSON.stringify(intake));
  });
});

describe("5. the store, pure", () => {
  test("reads a record, never throwing on what is not of the shape", () => {
    const at = new Date("2026-11-10T10:00:00Z");
    const version = new Date("2026-11-09T10:00:00Z");
    const read = marks.readMarksOf({
      teamRead: { a: { at, byUid: "rahul", version }, b: { at: "yesterday" }, c: null, d: { at: { toDate: () => at } } },
      pointOuts: {
        rahul: { "k3-wa": { kind: "standout", role: "facilitator", at }, "k3-rp1": { kind: "flag", role: "lead", at }, "k3-rp2": "no" },
        y: { "k3-wa": { kind: "standout", role: "nobody", at } },
        z: "no",
      },
      pointOutByUids: ["rahul", 7, "", "rahul"],
    });
    assert.deepEqual([...read.teamRead.keys()].sort(), ["a", "d"]);
    assert.equal(read.teamRead.get("d").byUid, "");
    assert.equal(read.teamRead.get("d").version, null);
    assert.deepEqual(read.pointOuts.map((entry) => [entry.byUid, entry.pieceId]), [["rahul", "k3-wa"]]);
    assert.deepEqual(read.pointOutByUids, ["rahul"]);
    assert.deepEqual(marks.markOf(read, "a"), { at, version });
    assert.deepEqual(marks.markOf(read, "d"), { at, version: null });
    assert.equal(marks.markOf(read, "b"), null);
    assert.deepEqual([...marks.pieceMarksOf(read).keys()].sort(), ["a", "d"]);
    assert.deepEqual([...marks.ownPointOuts(read, "rahul")], [["k3-wa", "standout"]]);
    for (const odd of [null, undefined, {}, { teamRead: [], pointOuts: "x", pointOutByUids: {} }]) {
      const empty = marks.readMarksOf(odd);
      assert.deepEqual([empty.teamRead.size, empty.pointOuts.length, empty.pointOutByUids.length], [0, 0, 0]);
    }
  });

  test("the patches: no change names no field; a point-out always writes its list beside it", () => {
    const version = new Date("2026-11-09T10:00:00Z");
    assert.deepEqual(marks.teamReadPatch({ read: [], unread: [], byUid: "rahul" }), {});
    const patch = marks.teamReadPatch({ read: [{ id: "a", version }], unread: ["b"], byUid: "rahul" });
    assert.deepEqual(Object.keys(patch.teamRead).sort(), ["a", "b"]);
    assert.equal(patch.teamRead.a.byUid, "rahul");
    assert.equal(patch.teamRead.a.version, version);
    const lead = { kind: "standout", role: "lead" };
    assert.deepEqual(marks.pointOutPatch("rahul", new Map(), new Map()), {});
    assert.deepEqual(marks.pointOutPatch("rahul", new Map([["a", null]]), new Map()), {});
    assert.deepEqual(marks.pointOutPatch("rahul", new Map([["a", lead]]), new Map([["a", "standout"]])), {});
    for (const [changes, stored] of [
      [new Map([["a", lead]]), new Map()],
      [new Map([["a", null]]), new Map([["a", "standout"]])],
      [new Map([["a", null]]), new Map([["a", "standout"], ["b", "needs-a-hand"]])],
    ]) {
      assert.deepEqual(Object.keys(marks.pointOutPatch("rahul", changes, stored)).sort(), ["pointOutByUids", "pointOuts"]);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. The marks never reach the person
// ---------------------------------------------------------------------------

const FIELDS = ["teamRead", "pointOuts", "pointOutByUids"];

/** The fields a file names in its code (comments never count). */
function fieldsNamed(source) {
  const code = stripSource(source, { keepStrings: true });
  return FIELDS.filter((field) => new RegExp(`\\b${field}\\b`).test(code));
}

/** The files that name the fields, each with why. */
const NAMERS = {
  "lib/courses/coursework/readMarks.ts": "the one store: reads the fields off a record, writes them as patches, says who reads which point-out",
  "lib/firestore/accountDeletion.ts":
    "the account sweep: finds a deleted account's own point-outs on other people's weeks by the list, and takes each out with its name in the same write; reads nothing back to anybody",
};

/**
 * The pages and routes that can reach the store, each with why. None is a
 * page of the person's own: a page under `/learn/[runId]` is one only when it
 * is a group's staff page (`/learn/[runId]/group/[groupId]/...`).
 */
const DOORS = {
  "app/api/courses/runs/[runId]/work-read/route.ts":
    "the one writer: the one gate on whose work admits the caller first, and it answers the pieces read and the caller's own point-out, never anybody else's",
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/coursework/page.tsx":
    "an intake's Coursework grid, for its lead and admins behind the tab's own gate: the marks of people whose work the reader acts on, handed to pieceFactsOf for each week's one word; never a point-out, never who marked what",
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/home/page.tsx":
    "an intake's Home, for its lead and admins: Work to read asks the Coursework tab's own gate again and reads the same marks for the counts of the reading list's week; never a point-out, never who marked what",
  "app/api/courses/runs/[runId]/asked-again/route.ts":
    "asking for a piece again is reading it: the one gate on whose work and who may ask admit the caller first, it writes the team's mark of read beside the ask, and it answers the ask's id, time and day, never a mark",
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]/page.tsx":
    "the reading view of one person's week on an intake, for its lead and admins behind the Coursework tab's own gate: the marks of people whose work the reader acts on, for each week's one word and who is left, and the reader's own point-out; never anybody else's point-out, never who marked what",
  "app/(app)/learn/[runId]/group/[groupId]/coursework/[uid]/page.tsx":
    "the reading view of one person's week on an intake from the group's side, behind the group's reading gate and then the one gate on whose work: the same marks for the group's people, and the reader's own point-out; never anybody else's point-out, never who marked what",
  "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/question/page.tsx":
    "reading by question on an intake, for its lead and admins behind the lead's door: the marks of people whose work the reader acts on, handed to pieceFactsOf for each card's state, and the reader's own point-out on the piece; never who marked what",
  "app/(app)/learn/[runId]/group/[groupId]/question/page.tsx":
    "reading by question on an intake, behind the group page's gate (its live facilitators, the lead, admins): the marks of the group's people whose work the reader acts on, handed to pieceFactsOf, and the reader's own point-out; never anybody else's point-out, never who marked what",
};

/** Why a door is not one for the person's own pages, or null when it may be. */
function doorProblem(rel) {
  if (rel.startsWith("app/(app)/learn/[runId]/") && !rel.startsWith("app/(app)/learn/[runId]/group/[groupId]/")) return "a page of the person's own course";
  if (/^app\/api\/courses\/runs\/\[runId\]\/(my-|overview|reflections|written-answers|fill-in-boxes|tasks|link-boxes)/.test(rel)) return "a route the person calls about their own work";
  return null;
}

/** The top field a key or a dotted path names: "pointOuts" for "pointOuts.rahul". */
function fieldOfPath(path) {
  return path.split(".")[0];
}

/** Every object literal in a file that names `pointOuts` without `pointOutByUids` beside it, by line. */
function pointOutsAlone(source, file = "x.ts") {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const keyOf = (prop) => {
    const name = prop.name;
    if (!name) return null;
    if (ts.isIdentifier(name)) return name.text;
    // A quoted key may be a dotted path for an update: "pointOuts.a".
    if (ts.isStringLiteral(name)) return fieldOfPath(name.text);
    if (ts.isComputedPropertyName(name)) {
      const inner = name.expression;
      if (ts.isIdentifier(inner) && inner.text === "POINT_OUTS_FIELD") return "pointOuts";
      if (ts.isIdentifier(inner) && inner.text === "POINT_OUT_BY_UIDS_FIELD") return "pointOutByUids";
      if (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner)) return fieldOfPath(inner.text);
      // A dotted path built for an update: `pointOuts.${uid}`.
      if (ts.isTemplateExpression(inner)) return fieldOfPath(inner.head.text);
    }
    return null;
  };
  const alone = [];
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const keys = node.properties.map(keyOf);
      if (keys.includes("pointOuts") && !keys.includes("pointOutByUids")) alone.push(sf.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return alone;
}

describe("6. the marks never reach the person", () => {
  test("the record as every reader of a person's own record reads it carries none of them", () => {
    const at = new Date("2026-11-10T10:00:00Z");
    const read = weekWorkStore.normalizeCourseWeekWork("x", {
      runId: "r",
      uid: "u",
      weekId: "w03",
      weekNumber: 3,
      teamRead: { "k3-wa": { at, byUid: "rahul" } },
      pointOuts: { rahul: { kind: "standout", role: "facilitator", at } },
      pointOutByUids: ["rahul"],
    });
    assert.ok(!Object.keys(read).some((key) => /read|point/i.test(key)), "the normaliser carries a mark");
    const said = JSON.stringify(read);
    for (const words of [at.toISOString(), "rahul", "standout"]) assert.ok(!said.includes(words), `the normaliser carries ${words}`);
  });

  test("the person's own week, read back to them, names none of them", async () => {
    const marked = await markRead("rahul", "chloe", ["k3-wa", "k3-rp1"], { pointedOut: { "k3-wa": "needs-a-hand" } });
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
    // The record holds the point-out, so the overview's silence below is about a point-out that is there.
    assert.equal(record("chloe").pointOuts.rahul["k3-wa"].kind, "needs-a-hand");
    const overview = await w.call("chloe", (await w.courseRoute("runs", "[runId]", "overview")).GET, { runId: RUN.agi }, { course: true });
    assert.equal(overview.status, 200);
    const said = JSON.stringify(overview.body);
    for (const words of ["teamRead", "pointOut", "needs-a-hand", "Needs a hand"]) assert.ok(!said.includes(words), `her overview names ${words}`);
  });

  test("the tree: only the store and the account sweep name the fields", () => {
    const naming = [];
    for (const file of walkSource(SRC)) {
      const rel = relative(SRC, file).split(sep).join("/");
      if (fieldsNamed(readFileSync(file, "utf8")).length > 0) naming.push(rel);
    }
    assert.deepEqual(naming.sort(), Object.keys(NAMERS).sort(), "a file names the team's marks outside their store: read them through readMarks.ts");
    for (const [rel, why] of Object.entries(NAMERS)) assert.ok(why.length > 40, `${rel}: say why`);
  });

  test("the tree: every page and route that can reach the store but through the person's one door is listed, and none is the person's own", () => {
    const doors = staffDoors().map((file) => rel(file)).sort();
    assert.deepEqual(doors, Object.keys(DOORS).sort(), "a page or route can now reach the team's marks: say why here, and that it is not the person's own");
    for (const [path, why] of Object.entries(DOORS)) {
      assert.ok(why.length > 40, `${path}: say why`);
      assert.equal(doorProblem(path), null, `${path} is ${doorProblem(path)}`);
    }
  });

  test("the two point-out fields agree: every write of one writes the other", () => {
    for (const rel of Object.keys(NAMERS)) {
      assert.deepEqual(pointOutsAlone(readFileSync(join(SRC, rel), "utf8"), rel), [], `${rel} writes pointOuts without pointOutByUids beside it`);
    }
  });

  test("red: a page of the person's own, a second namer, and a lone write are caught", () => {
    assert.equal(doorProblem("app/(app)/learn/[runId]/weeks/[n]/page.tsx"), "a page of the person's own course");
    assert.equal(doorProblem("app/api/courses/runs/[runId]/my-exercises/route.ts"), "a route the person calls about their own work");
    assert.equal(doorProblem("app/(app)/learn/[runId]/group/[groupId]/coursework/[uid]/page.tsx"), null);
    assert.deepEqual(fieldsNamed('const marks = data["teamRead"];'), ["teamRead"]);
    assert.deepEqual(fieldsNamed("// pointOuts are read in readMarks.ts\nconst a = 1;"), []);
    assert.deepEqual(pointOutsAlone("ref.set({ pointOuts: { [uid]: FieldValue.delete() } }, { merge: true });"), [1]);
    assert.deepEqual(pointOutsAlone("const patch = { [POINT_OUTS_FIELD]: {} };"), [1]);
    assert.deepEqual(pointOutsAlone("ref.set({ pointOuts: {}, pointOutByUids: [] });"), []);
    assert.deepEqual(pointOutsAlone("ref.update({ [`pointOuts.${uid}`]: FieldValue.delete() });"), [1]);
    assert.deepEqual(pointOutsAlone("ref.update({ [`pointOuts.${uid}`]: FieldValue.delete(), pointOutByUids: FieldValue.arrayRemove(uid) });"), []);
    assert.deepEqual(pointOutsAlone('ref.update({ "pointOuts.a": FieldValue.delete() });'), [1]);
  });
});

// ---------------------------------------------------------------------------
// 6b. The person's one door
// ---------------------------------------------------------------------------

const READ_MARKS_FILE = join(SRC, "lib", "courses", "coursework", "readMarks.ts");
const rel = (file) => relative(SRC, file).split(sep).join("/");

/**
 * THE ONE DOOR from the person's own pages and routes to the team's marks:
 * one module exporting one function, which answers one question.
 */
const PERSON_DOOR = {
  file: "lib/courses/coursework/newVersionRead.ts",
  name: "newVersionReadBy",
  why:
    "for one piece asked for again, whether its new version has been read since it was handed in, by whom (a name by the names rule) and on which " +
    "day, for the person's own card and for refusing a change once read; never a uid, never a point-out, a rating or any other piece",
};
const DOOR_FILE = join(SRC, ...PERSON_DOOR.file.split("/"));

/** Every name a module exports, values and types alike. */
function exportsOf(source, file = "x.ts") {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const names = [];
  for (const statement of sf.statements) {
    const exported = ts.canHaveModifiers(statement) && (ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) names.push(statement.getText(sf));
    else if (exported && ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) names.push(declaration.name.getText(sf));
    else if (exported && "name" in statement && statement.name) names.push(statement.name.getText(sf));
  }
  return names;
}

/** The pages and routes that reach the store, each walked again stopping at the person's door: those that still reach it. */
function staffDoors(overrides = new Map()) {
  const { reached, unresolved } = importersOf([READ_MARKS_FILE]);
  assert.deepEqual(unresolved, [], "the walk could not place an import: it would go quiet past it");
  const entries = [...new Set([...reached.keys(), ...overrides.keys()])].filter((file) => /\/(?:page|route|layout)\.tsx?$/.test(rel(file)) && rel(file).startsWith("app/"));
  const walked = walkEachFrom(entries, { stopAt: (file) => file === DOOR_FILE, overrides });
  assert.deepEqual(walked.unresolved, [], "the walk could not place an import: it would go quiet past it");
  return entries.filter((entry) => walked.walks.get(entry)?.reached.has(READ_MARKS_FILE));
}

describe("6b. the person's own pages reach the marks through one door alone", () => {
  test("the door is one module exporting one function, and it reaches the marks", () => {
    assert.deepEqual(exportsOf(readFileSync(DOOR_FILE, "utf8"), PERSON_DOOR.file), [PERSON_DOOR.name], "the person's door exports one function and nothing else");
    assert.equal(typeof door[PERSON_DOOR.name], "function");
    assert.ok(PERSON_DOOR.why.length > 40);
    const walked = walkEachFrom([DOOR_FILE]);
    assert.ok(walked.walks.get(DOOR_FILE).reached.has(READ_MARKS_FILE), "the door no longer reaches the marks: take it out of the registry");
  });

  test("the one builder of the facts never reaches the marks, so the person's pages may build their own", () => {
    const facts = join(SRC, "lib", "courses", "coursework", "pieceFacts.ts");
    assert.ok(!walkEachFrom([facts]).walks.get(facts).reached.has(READ_MARKS_FILE));
  });

  test("no page or route of the person's own reaches the marks but through the door", () => {
    const theirs = staffDoors().filter((file) => doorProblem(rel(file)) !== null);
    assert.deepEqual(theirs.map(rel), [], "a page or route of the person's own reaches the team's marks: ask newVersionReadBy, and nothing else");
  });

  test("red: a page of the person's own importing the store is caught; through the door it is not; a second export is caught", () => {
    const page = join(SRC, "app", "(app)", "learn", "[runId]", "weeks", "[n]", "page.tsx");
    const direct = staffDoors(new Map([[page, 'import { markOf } from "@/lib/courses/coursework/readMarks";\nexport default function Page() { return markOf; }\n']]));
    assert.ok(direct.includes(page), "a direct import of the store from the person's week page went unseen");
    const through = staffDoors(new Map([[page, 'import { newVersionReadBy } from "@/lib/courses/coursework/newVersionRead";\nexport default function Page() { return newVersionReadBy; }\n']]));
    assert.ok(!through.includes(page));
    const second = `${readFileSync(DOOR_FILE, "utf8")}\nexport function marksFor() { return null; }\n`;
    assert.deepEqual(exportsOf(second), [PERSON_DOOR.name, "marksFor"]);
    assert.notDeepEqual(exportsOf(second), [PERSON_DOOR.name]);
  });

  test("it answers who read a piece asked for again, and when, after the new version came in; nothing else", async () => {
    const piece = { id: "k3-wa", kind: "answer" };
    const askedBefore = { askedAt: new Date("2026-11-15T09:00:00Z"), wantedBy: "2026-11-20" };
    const askedAfter = { askedAt: new Date("2026-11-16T12:00:00Z"), wantedBy: "2026-11-20" };
    const asking = (ask) =>
      door.newVersionReadBy(w.world.courseDb, { runId: RUN.agi, uid: "chloe", weekId: "w03", piece, ask, dueAt: null, viewer: { role: "member" }, now: new Date() });
    // Never asked for again: nothing, read or not.
    await markRead("rahul", "chloe", ["k3-wa"]);
    assert.equal(await asking(null), null);
    // Nothing handed in since the ask: nothing.
    assert.equal(await asking(askedAfter), null);
    // Handed in since the ask and read since it came in: the reader's name, by the names rule, and the London day.
    const said = await asking(askedBefore);
    assert.deepEqual(said, { name: w.world.db.read("users/rahul").profile.preferredName, day: "Tue 17 Nov" });
    assert.ok(!JSON.stringify(said).includes('"rahul"'));
    // Changed since it was read: nothing.
    w.world.db.poke(row("chloe", "k3-wa"), { sentAt: new Date("2026-11-17T11:30:00Z") });
    w.world.db.poke(recordPath("chloe"), { "teamRead.k3-wa.version": SENT });
    assert.equal(await asking(askedBefore), null);
    // A new version not read yet: nothing.
    w.reset(intakeSeed());
    assert.equal(await asking(askedBefore), null);
  });
});

describe("7. account deletion", () => {
  test("a deleted account's point-outs come off other people's weeks; everything else stays", async () => {
    await markRead("rahul", "chloe", ["k3-wa"], { pointedOut: { "k3-wa": "standout", "k3-rp1": "needs-a-hand" } });
    await markRead("claudia", "chloe", [], { pointedOut: { "k3-wa": "needs-a-hand" } });
    await markRead("rahul", "farah", ["k3-rp1"], { pointedOut: { "k3-rp1": "needs-a-hand" } });
    assert.equal(await accountDeletion.clearPointOutsBy(w.world.courseDb, "rahul"), 2);
    assert.deepEqual(Object.keys(record("chloe").pointOuts), ["claudia"]);
    assert.deepEqual(record("chloe").pointOutByUids, ["claudia"]);
    assert.deepEqual(record("farah").pointOuts, {});
    assert.deepEqual(record("farah").pointOutByUids, []);
    // A read mark naming the account stays as an id.
    assert.equal(record("chloe").teamRead["k3-wa"].byUid, "rahul");
    assert.equal(record("farah").teamRead["k3-rp1"].byUid, "rahul");
    assert.equal(await accountDeletion.clearPointOutsBy(w.world.courseDb, "rahul"), 0);
  });

  test("a record deleted after the sweep found it is skipped, never brought back", async () => {
    await markRead("rahul", "chloe", [], { pointedOut: { "k3-wa": "standout" } });
    await markRead("rahul", "farah", [], { pointedOut: { "k3-rp1": "standout" } });
    const db = w.world.courseDb;
    // Farah's record goes between the sweep's query and its write.
    const racing = Object.create(db);
    racing.collection = (path) => {
      const collection = db.collection(path);
      return {
        where: (...args) => ({
          get: async () => {
            const snap = await collection.where(...args).get();
            await db.collection("courseWeekWork").doc(`${RUN.agi}__farah__w03`).delete();
            return snap;
          },
        }),
      };
    };
    assert.equal(await accountDeletion.clearPointOutsBy(racing, "rahul"), 1);
    assert.equal(record("farah"), null);
    assert.deepEqual(record("chloe").pointOutByUids, []);
  });

  test("the person's own records go whole, the marks and point-outs on them included", async () => {
    await markRead("rahul", "chloe", ["k3-wa"], { pointedOut: { "k3-wa": "standout" } });
    const removed = await accountDeletion.deleteCourseWeekWork(w.world.courseDb, "chloe");
    assert.ok(removed.weeks >= 1);
    assert.equal(record("chloe"), null);
  });

  test("the cascade asks the step, and counts it apart, held back from the person's own answer", () => {
    const code = stripSource(readFileSync(join(SRC, "lib", "firestore", "accountDeletion.ts"), "utf8"));
    assert.match(code, /try \{\s*summary\.coursePointOutsCleared = await clearPointOutsBy\(db, uid\);\s*\} catch \(err\) \{[^}]*partialFailure = true;/);
    assert.ok(!accountDeletion.SELF_DELETION_ANSWER_FIELDS.includes("coursePointOutsCleared"));
  });
});
