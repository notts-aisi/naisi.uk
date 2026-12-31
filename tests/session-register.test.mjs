/**
 * THE REGISTER ON AN INTAKE'S COURSE, AS ITS PAGE DRAWS IT (run with
 * `npm test`): `src/features/courses/sessionRegister/`.
 *
 *  1. The model, pure, over one session's GET: which lines there are and
 *     what each says (every answer, a visitor, somebody with a place at
 *     another session this week before and after they went there, somebody
 *     who said they are joining online, somebody who told us, the person
 *     running it, held online on and off), the head's counts, the ONE count
 *     of lines to set, what "Everyone else is here" sets, when Finish is
 *     offered, Finish's list, the sheet's answers and the note it sends, a
 *     save applied, the correction's choices, and the head of a reader
 *     taking the register in a facilitator's place.
 *  2. The words, exactly.
 *  3. The guards: the folder reads the register's GET and writes only the
 *     line route and the push, imports no Firestore and no server module;
 *     the choice between the two registers is made in one place; the
 *     combined form's grid is still what every other course draws.
 *
 * Every person, group and date here is made up for this file.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const read = (...parts) => readFileSync(join(SRC, ...parts), "utf8");

// One loader for the file: the chooser's two doors to the server are stubbed (the model and the words reach neither).
const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    [
      "@/lib/applications/intakes/placing/intakeRun",
      `export async function runNamedByIntake(db, runId) { if (runId === "broken") throw new Error("down"); return runId === "intake-run"; }`,
    ],
  ]),
});
const M = await loadTs("features/courses/sessionRegister/model.ts");
const W = await loadTs("features/courses/sessionRegister/words.ts");

// ---------------------------------------------------------------------------
// One session's GET, as the route answers it for one of the group's facilitators
// ---------------------------------------------------------------------------

const KEY = "w05";
const SESSION = {
  weekNumber: 5,
  occurrence: 1,
  sessionKey: KEY,
  weekId: "w05",
  title: "",
  dateKey: "2027-05-11",
  held: true,
  notes: "",
  pushedAt: null,
  facilitatorStarted: true,
  startsAt: "2027-05-11T17:00:00.000Z",
  endsAt: "2027-05-11T19:00:00.000Z",
};

const row = (uid, displayName, extra = {}) => ({ uid, displayName, joinedWeekNumber: 1, ...extra });

function world(over = {}) {
  return {
    group: { id: "g1", name: "Group L" },
    sessions: [SESSION],
    members: [
      row("ola", "Ola Brennan"),
      row("iris", "Iris Vance"),
      row("tomas", "Tomas Ruel"),
      row("bea", "Bea Kowal"),
      row("neil", "Neil Achebe"),
      row("pia", "Pia Laurent"),
      row("rafe", "Rafe Dunn", { joinedWeekNumber: 5, inGroupWeeks: [{ fromWeek: 5, untilWeek: 6 }], visitingFrom: [{ weekNumber: 5, groupName: "Group M" }] }),
      row("june", "June Okoro", { inGroupWeeks: [{ fromWeek: 1, untilWeek: 5 }, { fromWeek: 6, untilWeek: null }], awayAt: [{ weekNumber: 5, groupName: "Group K" }] }),
      row("max", "Max Hale", { inGroupWeeks: [{ fromWeek: 1, untilWeek: 5 }, { fromWeek: 6, untilWeek: null }], awayAt: [{ weekNumber: 5, groupName: "Group K" }] }),
      row("fern", "Fern Ito"),
      row("later", "Lee Marsh", { joinedWeekNumber: 6 }),
    ],
    notYetTold: false,
    leavers: [],
    records: { [KEY]: { iris: "present", bea: "excused", neil: "late" } },
    online: { [KEY]: { iris: false, neil: false } },
    onlineSaid: { [KEY]: ["tomas"] },
    participantNotes: {},
    canEditPushed: false,
    ending: { scheduled: true, groupName: "Group L", focus: { sessionKey: KEY, weekNumber: 5, occurrence: 1, line: "", finished: false }, hasNext: true, pushEmails: { [KEY]: { kind: "scheduled" } }, nextEmail: null, reminder: null, task: null },
    cantMakeIt: [],
    setBy: {
      [KEY]: {
        iris: { name: "Ola Brennan", at: "2027-05-11T17:06:00.000Z", how: "facilitator", yours: true },
        neil: { name: "Ola Brennan", at: "2027-05-11T17:31:00.000Z", how: "facilitator", yours: true },
        bea: { name: "Bea Kowal", at: "2027-05-09T10:00:00.000Z", how: "self", yours: false },
      },
    },
    covers: {},
    facilitators: [
      { uid: "ola", name: "Ola Brennan", you: true },
      { uid: "fern", name: "Fern Ito", you: false },
    ],
    caller: {
      standing: "facilitator",
      facilitates: true,
      readsNotes: true,
      readsFacilitatorRecord: false,
      corrects: false,
      marksExcused: false,
      sessions: { [KEY]: { writes: true, checksIn: true, readsCheckInTotals: false, reports: true, holdsCover: false } },
    },
    corrections: {},
    requests: {},
    excuseRequests: {},
    excusalStands: {},
    shape: { [KEY]: 2 },
    lateBy: { [KEY]: { neil: 30 } },
    lineNotes: { [KEY]: { iris: { text: "Came straight from a lab", at: "2027-05-11T17:07:00.000Z" } } },
    noteReaders: { [KEY]: { leads: ["Isolde"], given: null } },
    heldOnlineForAll: {},
    elsewhere: { [KEY]: { june: { groupName: "Group K", dateKey: "2027-05-13", went: false }, max: { groupName: "Group K", dateKey: "2027-05-10", went: true } } },
    running: { [KEY]: ["ola"] },
    ...over,
  };
}

const viewOf = (data, viewer = "ola") => M.registerView(data, M.sessionShown(data, null), viewer);
const lineOf = (view, uid) => view.lines.find((line) => line.uid === uid);

describe("1. the model", () => {
  test("every line due, and the two away, in the rows' order; nobody who joins later", () => {
    const view = viewOf(world());
    assert.deepEqual(
      view.lines.map((line) => [line.uid, line.kind, line.answer, line.counted]),
      [
        ["ola", "running", "here", "running"],
        ["iris", "due", "here", null],
        ["tomas", "due", "online", "said-online"],
        ["bea", "due", "told-us", null],
        ["neil", "due", "late", null],
        ["pia", "due", null, null],
        ["rafe", "due", null, null],
        ["june", "away", null, null],
        ["max", "went", null, null],
        ["fern", "due", null, null],
      ],
    );
    assert.equal(view.heldOnline, false);
    assert.equal(view.finished, false);
    assert.equal(view.writes, true);
  });

  test("what each line says under the name", () => {
    const view = viewOf(world());
    const sub = (uid) => lineOf(view, uid).sub;
    assert.deepEqual(sub("ola"), ["Counted as here"]);
    assert.deepEqual(sub("tomas"), ["Said so beforehand"]);
    assert.deepEqual(sub("bea"), ["Told us Sun 9 May"]);
    assert.deepEqual(sub("neil"), ["About 30 minutes late"]);
    assert.deepEqual(sub("rafe"), ["Swapping in from Group M"]);
    assert.deepEqual(sub("june"), ["Has a place at Group K on Thu"]);
    assert.deepEqual(sub("max"), ["Went to Group K instead"]);
    assert.deepEqual(sub("pia"), []);
    assert.equal(lineOf(view, "neil").lateBy, 30);
    assert.equal(lineOf(view, "iris").seen, "2027-05-11T17:06:00.000Z");
    assert.equal(lineOf(view, "pia").seen, null);
  });

  test("the note box: a reader of the session's notes, never on their own line; no box for a reader of none", () => {
    const view = viewOf(world());
    assert.equal(lineOf(view, "iris").noteBox, true);
    assert.equal(lineOf(view, "iris").note, "Came straight from a lab");
    assert.equal(lineOf(view, "ola").noteBox, false, "the reader's own line");
    const { lineNotes, noteReaders, ...none } = world();
    void lineNotes;
    void noteReaders;
    const unread = viewOf(none);
    assert.ok(unread.lines.every((line) => line.noteBox === false && line.note === ""));
    assert.equal(unread.noteReaders, null);
  });

  test("held online for everybody: a line recorded online reads as Here; off, as Joined online", () => {
    const data = world({ records: { [KEY]: { iris: "present" } }, online: { [KEY]: { iris: true } } });
    assert.equal(lineOf(viewOf(data), "iris").answer, "online");
    const held = { ...data, heldOnlineForAll: { [KEY]: { at: null } } };
    const view = viewOf(held);
    assert.equal(view.heldOnline, true);
    assert.equal(lineOf(view, "iris").answer, "here");
  });

  test("the head's counts; the one count of lines to set leaves the two away out", () => {
    const view = viewOf(world());
    assert.deepEqual(M.registerCounts(view.lines), { due: 8, here: 3, online: 1, notHere: 1, toSet: 3 });
    assert.deepEqual(M.linesToSet(view.lines).map((line) => line.uid), ["pia", "rafe", "fern"]);
  });

  test("Everyone else is here counts the lines the press sets: never one of the group's own facilitators recorded not there", () => {
    // The session is given to somebody to run, and the give recorded the
    // group's own facilitator (who holds a place) as not there: the GET's
    // `running` has the person given it only, and not that facilitator.
    const data = world({
      covers: { [KEY]: { kind: "given", by: { uid: "gus", name: "Gus Mendel" }, at: "2027-05-10T09:00:00.000Z", covering: [], givenBy: null, until: null, live: true, yours: false } },
      running: { [KEY]: [] },
      members: world().members.filter((member) => member.uid !== "ola"),
      facilitators: [{ uid: "fern", name: "Fern Ito", you: false }],
    });
    const view = viewOf(data, "gus");
    assert.equal(M.linesToSet(view.lines).length, 3, "pia, rafe and fern are still to set");
    assert.deepEqual(M.linesEveryoneElseSets(view.lines, data, KEY).map((line) => line.uid), ["pia", "rafe"], "the press sets two, and the button says two");
    assert.equal(W.setsTheRestWords(M.linesEveryoneElseSets(view.lines, data, KEY).length), "Sets the 2 left");
  });

  test("Finish is offered once every line due is set, on a stored register, and not once it is finished", () => {
    const all = world({ records: { [KEY]: { iris: "present", bea: "excused", neil: "late", pia: "absent", rafe: "present", fern: "absent" } } });
    assert.equal(M.registerCounts(viewOf(all).lines).toSet, 0);
    assert.equal(M.finishReady(viewOf(all), all), true);
    assert.equal(M.finishReady(viewOf(world()), world()), false, "lines to set");
    const done = { ...all, sessions: [{ ...SESSION, pushedAt: "2027-05-11T19:10:00.000Z" }] };
    assert.equal(M.finishReady(viewOf(done), done), false, "finished");
    // Every line counts as set with nothing stored: the push would refuse it, so it is not offered.
    const bare = world({
      members: [row("ola", "Ola Brennan")],
      records: {},
      online: {},
      onlineSaid: {},
      setBy: {},
      elsewhere: {},
    });
    assert.equal(M.registerCounts(viewOf(bare).lines).toSet, 0);
    assert.equal(M.registerStored(bare, KEY), false);
    assert.equal(M.finishReady(viewOf(bare), bare), false);
    assert.equal(M.registerStored(world(), KEY), true);
  });

  test("Finish's list: here with who was late and how late, online, and not here with who told us when", () => {
    const summary = M.finishSummary(viewOf(world()), world());
    assert.deepEqual(summary, {
      here: 3,
      late: [{ name: "Neil Achebe", lateBy: 30 }],
      online: ["Tomas Ruel"],
      notHere: [{ name: "Bea Kowal", toldUs: "2027-05-09T10:00:00.000Z" }],
    });
    assert.equal(W.lateSummaryWords(summary.late), "1 late: Neil Achebe, about 30 minutes");
    assert.equal(W.notHereNameWords("Bea Kowal", summary.notHere[0].toldUs), "Bea Kowal, who told us Sun 9 May");
    assert.equal(W.notHereNameWords("Pia Laurent", null), "Pia Laurent");
  });

  test("the session shown: the address's, else the foot's, else the last", () => {
    const two = world({ sessions: [{ ...SESSION, sessionKey: "w04", weekNumber: 4 }, SESSION] });
    assert.equal(M.sessionShown(two, "w04").sessionKey, "w04");
    assert.equal(M.sessionShown(two, "w09").sessionKey, KEY);
    assert.equal(M.sessionShown({ ...two, ending: { ...two.ending, focus: null } }, null).sessionKey, KEY);
    assert.equal(M.weekOfSessionKey("w03-2"), 3);
    assert.equal(M.weekOfSessionKey("week"), null);
    assert.equal(M.isLineRegister(world(), KEY), true);
    assert.equal(M.isLineRegister({ shape: {} }, KEY), false, "taken the older way");
  });

  test("the sheet's answers carry how late, and the line's answer is ticked again", () => {
    assert.deepEqual(M.answerOfSheet("late-60"), { answer: "late", lateBy: 60 });
    assert.deepEqual(M.answerOfSheet("told-us"), { answer: "told-us", lateBy: null });
    assert.equal(M.sheetValueOf({ answer: "late", lateBy: 30 }), "late-30");
    assert.equal(M.sheetValueOf({ answer: null, lateBy: null }), null);
    for (const value of ["here", "late-15", "late-30", "late-60", "left-early", "online", "told-us", "no-word"]) {
      assert.equal(M.sheetValueOf(M.answerOfSheet(value)), value);
    }
  });

  test("a note is sent only from a note box, only when it changed, and empty words take it away", () => {
    const box = { noteBox: true, note: "Came straight from a lab" };
    assert.equal(M.noteToSend(box, "  Came straight from a lab "), undefined, "unchanged");
    assert.equal(M.noteToSend(box, "Left at the break"), "Left at the break");
    assert.equal(M.noteToSend(box, "   "), "");
    assert.equal(M.noteToSend({ noteBox: true, note: "" }, ""), undefined);
    assert.equal(M.noteToSend({ noteBox: false, note: "" }, "anything"), undefined, "no box, no note key at all");
  });

  test("a save applied as the route answered it: the answer stored, its stamp, its note; a clear takes all four away", () => {
    const data = world();
    const late = M.withLineSaved(data, KEY, { uid: "pia", answer: "late", lateBy: 15, seen: "2027-05-11T17:40:00.000Z" }, { text: "Bus", at: "2027-05-11T17:40:00.000Z" }, "facilitator");
    assert.equal(late.records[KEY].pia, "late");
    assert.equal(late.online[KEY].pia, false);
    assert.equal(late.lateBy[KEY].pia, 15);
    assert.equal(late.setBy[KEY].pia.at, "2027-05-11T17:40:00.000Z");
    assert.equal(late.lineNotes[KEY].pia.text, "Bus");
    assert.equal(lineOf(viewOf(late), "pia").answer, "late");
    const cleared = M.withLineSaved(late, KEY, { uid: "pia", answer: null, lateBy: null, seen: null }, null, "facilitator");
    assert.equal(cleared.records[KEY].pia, undefined);
    assert.equal(cleared.lateBy[KEY].pia, undefined);
    assert.equal(cleared.setBy[KEY].pia, undefined);
    assert.equal(cleared.lineNotes[KEY].pia.text, "Bus", "a clear sends no note, so the note stays");
    assert.equal(data.records[KEY].pia, undefined, "the GET's answer itself is untouched");
  });

  test("after Finish, a line can be put to every other answer once, in the register's words", () => {
    const now = M.correctionChoices({ answer: "late", lateBy: 30 }, false);
    assert.equal(now.says, "Late, about 30 minutes");
    assert.deepEqual(
      now.choices.map((choice) => [choice.words, choice.status, choice.online, choice.lateBy ?? null]),
      [
        ["Here", "present", false, null],
        ["Late, about 15 minutes", "late", false, 15],
        ["Late, an hour or more", "late", false, 60],
        ["Left early", "left-early", false, null],
        ["Joined online", "present", true, null],
        ["Not here: told us beforehand", "excused", false, null],
        ["Not here: no word", "absent", false, null],
      ],
    );
    // Held online for everybody: Joined online stores what Here does, so it is offered once.
    const held = M.correctionChoices({ answer: "no-word", lateBy: null }, true);
    assert.deepEqual(held.choices.map((choice) => choice.words).slice(0, 5), ["Here", "Late, about 15 minutes", "Late, about 30 minutes", "Late, an hour or more", "Left early"]);
    assert.equal(held.choices.some((choice) => choice.words === "Joined online"), false);
    assert.equal(M.correctionChoices({ answer: null, lateBy: null }, false).says, "Not set");
  });

  test("the head of a reader taking the register in a facilitator's place, from the GET's cover and stamps", () => {
    const admin = { ...world().caller, standing: "admin", facilitates: false };
    assert.equal(M.takingHead(world(), SESSION, false), null, "one of the group's facilitators");
    const untaken = world({ caller: admin, setBy: {} });
    assert.deepEqual(M.takingHead(untaken, { ...SESSION, facilitatorStarted: false }, false), ["You’re taking this register in Ola Brennan and Fern Ito’s place."]);
    const covered = world({
      caller: admin,
      covers: { [KEY]: { kind: "self", by: { uid: "zed", name: "Zed Admin" }, at: "2027-05-11T17:22:00.000Z", covering: [{ uid: "ola", name: "Ola Brennan", you: false }], givenBy: null, until: null, live: true, yours: true } },
    });
    assert.deepEqual(M.takingHead(covered, SESSION, false), [
      "You’re taking this register in Ola Brennan’s place.",
      "The 2 lines Ola set are kept. The register will say who finished it.",
    ]);
    const helping = world({ caller: admin, setBy: { [KEY]: { iris: world().setBy[KEY].iris } } });
    assert.deepEqual(M.takingHead(helping, SESSION, false), ["The 1 line Ola set is kept. The register will say who finished it."]);
    assert.equal(M.takingHead(covered, SESSION, true), null, "finished");
  });
});

describe("2. the words", () => {
  test("who reads notes, with and without somebody covering the session", () => {
    assert.equal(W.noteReadersWords({ leads: ["Isolde"], given: null }), "Isolde, this group’s facilitators and the admins read notes.");
    assert.equal(W.noteReadersWords({ leads: ["Isolde"], given: "Gus" }), "Isolde, this group’s facilitators, Gus (covering this session) and the admins read notes.");
    assert.equal(W.noteReadersWords({ leads: ["Isolde", "Odile"], given: null }), "Isolde and Odile, this group’s facilitators and the admins read notes.");
    assert.equal(W.noteReadersWords({ leads: [], given: null }), "This group’s facilitators and the admins read notes.");
    // A lead the GET could not name still reads: said as the course's lead, never left out.
    assert.equal(W.noteReadersWords({ leads: [""], given: null }), "The course’s lead, this group’s facilitators and the admins read notes.");
    assert.equal(W.noteReadersWords({ leads: [" "], given: "Gus" }), "The course’s lead, this group’s facilitators, Gus (covering this session) and the admins read notes.");
    // Who leads could not be read: no lead named, and the sentence true whether the course has one or not.
    assert.equal(W.noteReadersWords({ leads: [], given: null, leadUnread: true }), "This group’s facilitators and the admins read notes, and so does the course’s lead when it has one.");
    assert.equal(W.noteReadersWords({ leads: [], given: "Gus", leadUnread: true }), "This group’s facilitators, Gus (covering this session) and the admins read notes, and so does the course’s lead when it has one.");
  });

  test("the head, the foot and Finish", () => {
    assert.deepEqual(W.countWords({ due: 9, here: 5, online: 2, notHere: 1, toSet: 1 }), ["9 due", "5 here", "2 online", "1 not here", "1 to set"]);
    assert.deepEqual(W.countWords({ due: 3, here: 3, online: 0, notHere: 0, toSet: 0 }), ["3 due", "3 here", "0 online", "0 not here"]);
    assert.equal(W.linesLeftWords(1), "1 line to set");
    assert.equal(W.linesLeftWords(4), "4 lines to set");
    assert.equal(W.savedAtWords("2027-05-11T17:14:00.000Z"), "Saved at 6:14pm");
    assert.equal(W.savedAtWords(""), "");
    assert.equal(W.lateLineWords(60), "An hour or more late");
    assert.equal(W.placeElsewhereLineWords("Group K", ""), "Has a place at Group K this week");
    assert.equal(W.FINISH_AND_REPORT, "Finish and go to your report");
    assert.equal(W.CLEAR_THIS_LINE, "Clear this line");
    assert.equal(W.LOCKS_LINE, "The register locks. To change a line after that, ask from the line itself.");
    assert.equal(W.OWN_LINE_ONLY, "Each person can see their own line, and nobody else’s.");
    assert.equal(W.NOBODY_IS_EMAILED, "Nobody is emailed.");
  });

  test("no dash of either kind, and none of the words the house does not use", () => {
    for (const file of ["words.ts", "model.ts", "SessionRegister.tsx", "CorrectionSheet.tsx", "api.ts"]) {
      const code = read("features", "courses", "sessionRegister", file);
      assert.doesNotMatch(code, /[–—]/, `${file} has a dash`);
      assert.doesNotMatch(stripSource(code, { keepStrings: true }), /\b(collate|grade|score|dropped out)\b/i, file);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Guards
// ---------------------------------------------------------------------------

function filesIn(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesIn(path));
    else if (/\.tsx?$/.test(path)) out.push(path);
  }
  return out;
}
const inSrc = (path) => relative(SRC, path).split(sep).join("/");

describe("3. guards", () => {
  const FOLDER = join(SRC, "features", "courses", "sessionRegister");
  const files = filesIn(FOLDER).map((path) => ({ file: inSrc(path), code: readFileSync(path, "utf8") }));

  test("the folder imports no Firestore and nothing server-only", () => {
    for (const { file, code } of files) {
      assert.doesNotMatch(code, /from\s+["'](?:firebase|firebase-admin)[^"']*["']/, `${file} imports Firestore`);
      assert.doesNotMatch(code, /["']server-only["']|@\/lib\/firebase\/(?:admin|client)/, `${file} reaches a server module or a Firestore client`);
      for (const [, specifier] of code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)) {
        assert.ok(!specifier.startsWith("@/app/api/"), `${file} imports a route's code (${specifier}); only its types may come from there`);
      }
    }
  });

  test("it reads the register's GET and writes only the line route and the push, all from one file", () => {
    const calling = files.filter(({ code }) => /\bfetch\(/.test(code)).map(({ file }) => file);
    assert.deepEqual(calling, ["features/courses/sessionRegister/api.ts"]);
    const api = read("features", "courses", "sessionRegister", "api.ts");
    const addresses = [...api.matchAll(/`\$\{base\(groupId\)\}([^`$]*)/g)].map((m) => m[1]).sort();
    // CHANGED ON PURPOSE: the push twice, Finish's and an admin's Resend's (the same push with `force`).
    assert.deepEqual(addresses, ["", "/line", "/line", "/line", "/push", "/push"]);
    assert.match(api, /const base = \(groupId: string\) => `\/api\/courses\/groups\/\$\{encodeURIComponent\(groupId\)\}\/attendance`;/);
    assert.equal((api.match(/\bfetch\(/g) ?? []).length, 1);
    for (const { file, code } of files) {
      if (file !== "features/courses/sessionRegister/api.ts") assert.doesNotMatch(stripSource(code, { keepStrings: true }), /["'`]\/api\//, `${file} names an address of its own`);
    }
  });

  test("the choice between the two registers is made in one place, and both pages reach it through the one body", () => {
    const all = filesIn(SRC).map((path) => ({ file: inSrc(path), code: stripSource(readFileSync(path, "utf8"), { keepStrings: false }) }));
    const asking = all.filter(({ code }) => /\bregisterKindOf\(/.test(code)).map(({ file }) => file).sort();
    assert.deepEqual(asking, ["features/courses/register/RegisterPageBody.tsx", "lib/courses/registerLine/choose.ts"]);
    const drawing = all.filter(({ code }) => /<SessionRegister\b/.test(code)).map(({ file }) => file);
    assert.deepEqual(drawing, ["features/courses/register/RegisterPageBody.tsx"]);
    const grids = all.filter(({ code }) => /<AttendanceGrid\b/.test(code)).map(({ file }) => file).sort();
    assert.deepEqual(grids, ["features/courses/register/RegisterPageBody.tsx"], "the grid is drawn only by the one body, which chose it");
    for (const page of ["app/(app)/learn/[runId]/group/[groupId]/register/page.tsx", "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/register/page.tsx"]) {
      const code = stripSource(read(...page.split("/")), { keepStrings: false });
      assert.match(code, /return RegisterPageBody\(\{/, `${page} no longer draws the one body`);
      assert.doesNotMatch(code, /AttendanceGrid|SessionRegister|registerKindOf|runNamedByIntake|intakeNamingRun/, `${page} chooses a register of its own`);
    }
    const body = stripSource(read("features", "courses", "register", "RegisterPageBody.tsx"), { keepStrings: true });
    assert.match(body, /\{kind === "line" \? \(\s*<SessionRegister/);
    assert.match(body, /olderWay=\{grid\}/);
  });

  test("the chooser: an intake's course draws the new register; any other, and a failed read, the grid", async () => {
    const said = [];
    const { registerKindOf } = await loadTs("lib/courses/registerLine/choose.ts");
    const error = console.error;
    console.error = (...args) => said.push(args.join(" "));
    try {
      assert.equal(await registerKindOf({}, "intake-run"), "line");
      assert.equal(await registerKindOf({}, "combined-run"), "grid");
      assert.equal(await registerKindOf({}, "broken"), "grid");
    } finally {
      console.error = error;
    }
    assert.equal(said.length, 1);
    assert.ok(said[0].length < 200);
  });

  test("the sheet saves as it is chosen: no Save button anywhere in the folder, and the note box carries the quiet line", () => {
    const component = read("features", "courses", "sessionRegister", "SessionRegister.tsx");
    assert.doesNotMatch(stripSource(component, { keepStrings: true }), /["'>]\s*Save\s*["'<]/);
    assert.match(component, /<MayReadLine \/>/);
    assert.match(component, /foot=\{W\.CHOOSING_SAVES_IT\}/);
    assert.match(component, /useHydrated\(\)/);
  });

  test("its stylesheet ends with its phone block, and every control is 44px or taller", () => {
    const css = read("features", "courses", "sessionRegister", "SessionRegister.module.css");
    assert.match(css, /@media \(max-width: 48rem\)/);
    assert.match(css, /\.answer \{[^}]*min-height: 2\.75rem;/);
    assert.match(css, /\.barButton \{[^}]*min-height: 3rem;/);
    assert.match(css.trim(), /\}\s*\}$/, "the file ends inside a media block");
  });
});

// ---------------------------------------------------------------------------
// 4. Finish says what the push answered, before it leaves
// ---------------------------------------------------------------------------

describe("4. Finish says what the push answered", () => {
  const grid = read("features", "courses", "AttendanceGrid.tsx");
  const answer = (over = {}) => ({ alreadyPushed: false, sent: 0, reason: null, scheduled: false, ...over });
  const endingWords = read("features", "courses", "registerEndingWords.ts");

  // CHANGED ON PURPOSE: Finish stops only when what happened differs from what its dialog said (the count its button
  // said, 0 for "Nobody is emailed."); one test for each answer the push can give.
  const unread = "The course settings couldn't be read, so no reminder was sent. Try the push again in a moment.";

  test("the email went to everybody the dialog said: Finish goes on", () => {
    assert.equal(W.finishSaysWords(answer({ sent: 6 }), 6), null);
    assert.equal(W.finishSaysWords(answer({ sent: 7 }), 6), null, "a send that found one more is not fewer");
    assert.equal(W.pushAnswerWords(answer({ sent: 6 })), "Register locked. 6 people emailed about the next session.");
    assert.equal(W.pushAnswerWords(answer({ sent: 1 })), "Register locked. 1 person emailed about the next session.");
  });

  test("the email went to fewer people than the dialog said: Finish stops and says how many", () => {
    assert.equal(W.finishSaysWords(answer({ sent: 3 }), 5), "Register locked. 3 people emailed about the next session.");
    assert.equal(W.finishSaysWords(answer({ sent: 0 }), 5), "Register locked. No email was sent.", "claimed, and every message failed");
  });

  test("an email went where the dialog said nobody: Finish stops and says it", () => {
    assert.equal(W.finishSaysWords(answer({ sent: 3 }), 0), "Register locked. 3 people emailed about the next session.");
  });

  test("the email the dialog said goes was held, or could not be sent: Finish stops with the push's reason, as the reader may act on it", () => {
    const held = "Week 6 isn’t marked ready yet, so nobody was emailed. Mark it ready, then use Resend on this register.";
    assert.equal(W.finishSaysWords(answer({ reason: held }), 4), `Register locked. ${held}`);
    assert.equal(W.finishSaysWords(answer({ reason: unread }), 4), `Register locked. ${unread}`, "an admin");
    assert.equal(W.finishSaysWords(answer({ reason: unread }), 4, false), "Register locked. The course settings couldn't be read, so no reminder was sent. An admin can send it from this register.", "anybody else");
    const nobody = "Nobody in this group is set up to receive email, so none was sent.";
    assert.equal(W.finishSaysWords(answer({ reason: nobody }), 4, false), `Register locked. ${nobody}`);
  });

  test("the schedule switched on since the dialog said it emails: Finish stops and says nobody was emailed", () => {
    const scheduled = answer({ scheduled: true, reason: "Each week’s email goes on its schedule, so finishing the register emailed nobody." });
    assert.equal(W.finishSaysWords(scheduled, 4), "Register finished. Everyone can see their mark, and nobody was emailed.");
  });

  test("nobody was to be emailed and nobody was, on the schedule, the last session or a hold the dialog said: Finish goes on", () => {
    const scheduled = answer({ scheduled: true, reason: "Each week’s email goes on its schedule, so finishing the register emailed nobody." });
    assert.equal(W.finishSaysWords(scheduled, 0), null, "on its schedule");
    assert.equal(W.finishSaysWords(answer({ reason: "That was the group's last session, so there's nothing to remind them about." }), 0), null, "the last session");
    assert.equal(W.finishSaysWords(answer({ reason: "Week 6 isn’t marked ready yet, so nobody was emailed. Odile marks it ready." }), 0), null, "a hold the dialog said");
    assert.equal(W.finishSaysWords(answer({ reason: unread }), 0), null, "nobody was to be emailed, and nobody was");
    assert.equal(W.finishSaysWords(answer(), 0), null);
  });

  test("somebody else had finished it first: Finish stops and says so, whatever the dialog said", () => {
    assert.equal(W.finishSaysWords(answer({ alreadyPushed: true, reason: "x" }), 4), "That register was already finished, so nothing was sent again.");
    assert.equal(W.finishSaysWords(answer({ alreadyPushed: true, reason: "x" }), 0), "That register was already finished, so nothing was sent again.");
    assert.equal(W.finishSaysWords(answer({ alreadyPushed: true, scheduled: true, reason: "x" }), 0), "That register was already finished, so nothing changed.");
  });

  test("in an intake's words where the grid's differ: a register already finished, and the course's lead", () => {
    // CHANGED ON PURPOSE: the grid says "already pushed"; this register says finished, as its own presses do.
    assert.ok(grid.includes("That register was already pushed, so nothing was sent again."), "the grid's own");
    assert.equal(W.pushAnswerWords(answer({ alreadyPushed: true })), "That register was already finished, so nothing was sent again.");
    const lead = "Week 6 isn’t marked ready yet, so nobody was emailed. The programme’s lead marks it ready.";
    assert.ok(endingWords.includes('"The programme’s lead marks it ready."'), "the push's words for a lead with no name");
    assert.equal(W.pushAnswerWords(answer({ reason: lead }), false), "Register locked. Week 6 isn’t marked ready yet, so nobody was emailed. The course’s lead marks it ready.");
    assert.equal(W.pushAnswerWords(answer({ reason: "Week 6 isn’t marked ready yet, so nobody was emailed. Odile marks it ready." }), false), "Register locked. Week 6 isn’t marked ready yet, so nobody was emailed. Odile marks it ready.");
    for (const words of [W.pushAnswerWords(answer({ alreadyPushed: true })), W.pushAnswerWords(answer({ reason: lead }), false), W.resendFailedWords("Group L")]) {
      assert.doesNotMatch(words, /\bpushed\b|\bprogramme\b|\brun\b/, words);
    }
  });

  test("every sentence is the grid's own, word for word", () => {
    for (const words of [
      "That register was already finished, so nothing changed.",
      "Register finished. Everyone can see their mark, and nobody was emailed.",
      "so nothing was sent again.",
      "emailed about the next session.",
      "Register locked. ${",
      "No email was sent.",
    ]) {
      assert.ok(grid.includes(words), `the grid says ${words}`);
    }
  });

  test("the page asks it of the push's answer and the dialog's count, and stays to say it, with the way on to the report", () => {
    const component = stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });
    // CHANGED ON PURPOSE: asked as the reader may act on the push's reason.
    assert.match(component, /const says = W\.finishSaysWords\(pushed, emailCount, admin\);\s*if \(says !== null\) \{\s*setSaid\(says\);/);
    assert.match(component, /<ReportLink href=\{props\.reportHref\} sessionKey=\{view\.key\} \/>/);
  });
});

// ---------------------------------------------------------------------------
// 5. A read that failed never takes a session the older way
// ---------------------------------------------------------------------------

describe("5. a read that could not say the register's kind", () => {
  const empty = { records: {}, online: {}, onlineSaid: {}, setBy: {}, covers: {}, heldOnlineForAll: {}, lineNotes: {}, lateBy: {} };

  test("no kind sent and nothing stored: a read that failed, never the older grid", () => {
    assert.equal(M.kindUnread(world({ ...empty, shape: undefined }), SESSION), true);
    assert.equal(M.kindUnread(world({ ...empty, shape: {} }), SESSION), true);
  });

  test("a session of the new kind, and one taken the older way before, are drawn as they are", () => {
    assert.equal(M.kindUnread(world(), SESSION), false, "the new kind");
    assert.equal(M.kindUnread(world({ shape: {} }), SESSION), false, "marks stored with no kind: taken the older way");
    assert.equal(M.kindUnread(world({ ...empty, shape: {} }), { ...SESSION, pushedAt: "2027-05-11T19:10:00.000Z" }), false, "finished");
    assert.equal(M.kindUnread(world({ ...empty, shape: {} }), { ...SESSION, held: false }), false, "said not to have happened");
    assert.equal(M.kindUnread(world({ ...empty, shape: {}, onlineSaid: { [KEY]: ["tomas"] } }), SESSION), false, "a word in advance is stored: the grid, whose first save the server refuses");
  });

  test("the page draws Try again for it, ahead of the older grid, and reads the page and the register again", () => {
    const component = stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });
    const unread = component.indexOf("if (kindUnread(data, session))");
    const older = component.indexOf("if (!isLineRegister(data, session.sessionKey)) return <>{props.olderWay}</>;");
    assert.ok(unread > 0 && older > unread, "asked before the older grid is drawn");
    assert.match(component.slice(unread, older), /title=\{W\.REGISTER_UNREAD\}[\s\S]*router\.refresh\(\);\s*reload\(\);[\s\S]*TRY_AGAIN_WORDS/);
    assert.equal(W.REGISTER_UNREAD, "This register couldn’t be read just now. Try again in a moment.");
  });
});

// ---------------------------------------------------------------------------
// 6. A read that started before a save never redraws the line unset
// ---------------------------------------------------------------------------

describe("6. the order of a read and a save", () => {
  test("a read held past a save that landed is dropped and read again; the read after it is drawn", async () => {
    const order = M.readOrder();
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    // The register's GET starts (after "Everyone else is here", say) and is held.
    const token = order.begin();
    const drawn = held.then((body) => (order.current(token) ? body : "read again"));
    // A tap's save lands while it is held.
    order.saved();
    release({ line: "unset" });
    assert.equal(await drawn, "read again", "the older read is never drawn over the save");
    const again = order.begin();
    assert.equal(order.current(again), true, "the read started after the save is drawn");
    // With no save between, a read is drawn as it comes.
    const quiet = M.readOrder();
    assert.equal(quiet.current(quiet.begin()), true);
  });

  test("the page asks the order on every read and moves it on every save that lands, and reads again after a line elsewhere changed", () => {
    const component = stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });
    assert.match(component, /const token = order\.current\.begin\(\);\s*void readRegister\(groupId, week\)\.then\(\(answer\) => \{\s*if \(cancelled\) return;\s*[\s\S]{0,140}if \(!order\.current\.current\(token\)\) return setNonce\(\(n\) => n \+ 1\);/);
    assert.match(component, /if \(answered\.ok\) \{\s*order\.current\.saved\(\);/);
    assert.match(component, /if \(answered\.status === 409 && now && typeof now\.uid === "string"\) \{\s*order\.current\.saved\(\);[\s\S]{0,260}if \(line\.kind !== "due"\) reload\(\);/);
  });
});

// ---------------------------------------------------------------------------
// 7. The page under a thumb
// ---------------------------------------------------------------------------

describe("7. the page under a thumb", () => {
  const component = () => stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });
  const css = () => read("features", "courses", "sessionRegister", "SessionRegister.module.css");
  const grid = read("features", "courses", "AttendanceGrid.tsx");

  test("a press that is saving disables nothing, so the press that has focus keeps it; a second press is ignored", () => {
    const code = component();
    assert.doesNotMatch(code, /const live\b|!live\b/, "no press is disabled while another saves");
    assert.equal((code.match(/aria-disabled=\{saving \|\| undefined\}/g) ?? []).length, 5, "the line's two buttons, Add a note and the foot's two presses");
    for (const press of ["const open = (line: RegisterLineView, target: HTMLElement) => {", "const pressHere = (line: RegisterLineView, target: HTMLElement) => {", "const pressOnce = async ("]) {
      const at = code.indexOf(press);
      assert.ok(at > 0, press);
      assert.match(code.slice(at, at + 200), /if \(saving\) return;/, `${press} ignores a press while one is saving`);
    }
  });

  test("a refusal and a sentence have their own place under the lines, which never move under a finger, outside the foot that sticks", () => {
    const code = component();
    const lines = code.indexOf("<ul className={styles.lines}>");
    assert.ok(lines > 0);
    for (const slot of ["className={styles.problem}", "className={styles.said}"]) {
      assert.equal(code.indexOf(slot), code.lastIndexOf(slot), `${slot} is drawn in one place`);
      assert.ok(code.indexOf(slot) > lines, `${slot} sits under the lines`);
    }
    // CHANGED ON PURPOSE: in the flow under the lines, outside the foot that sticks on a phone.
    const said = code.indexOf("<div className={styles.footSaid}>");
    const foot = code.indexOf("<div className={styles.foot}>");
    assert.ok(said > lines && said < code.indexOf("className={styles.problem}"), "in the block under the lines");
    assert.ok(foot > code.indexOf("className={styles.said}"), "and before the foot, never inside it");
    assert.doesNotMatch(code.slice(foot, code.indexOf("{props.handOut}")), /styles\.problem|styles\.said|styles\.resend/, "the sticky foot holds the bar alone");
    assert.doesNotMatch(css(), /\.footSaid \{[^}]*position: sticky/, "never sticky itself");
  });

  test("the foot is the card's last child, sticky on a phone, so its bar overlaps no line above it", () => {
    const code = component();
    const foot = code.indexOf("<div className={styles.foot}>");
    const cardEnd = code.indexOf("{props.handOut}");
    assert.ok(foot > 0 && cardEnd > foot);
    assert.doesNotMatch(code.slice(foot, cardEnd), /className=\{styles\.footLine\}/, "no line of the foot comes after it");
    const sheet = css();
    assert.match(sheet, /\.foot \{\s*position: sticky;\s*bottom: var\(--app-bottom-inset, 0px\);/);
    assert.doesNotMatch(sheet, /\.bar \{[^}]*position: sticky/, "the bar alone no longer sticks");
  });

  test("the head's counts are kept apart: a dot drawn between them, and spaces for a screen reader and a copy", () => {
    const code = component();
    assert.match(code, /<span className=\{styles\.countGap\} aria-hidden="true">\s*·\s*<\/span>\{" "\}/);
    assert.match(code, /\{words\}<\/span>\{" "\}/);
  });

  test("Try again is the kit's full-size button, 44px on a phone", () => {
    const code = component();
    assert.doesNotMatch(code, /size="sm"/);
    assert.equal((code.match(/\{TRY_AGAIN_WORDS\}/g) ?? []).length, 2);
  });

  test("with no session to show, and on a session that did not happen, the page says what the grid says for the same case", () => {
    const code = component();
    assert.match(code, /if \(!session\) return <EmptyState title=\{W\.NO_SESSIONS_TITLE\} body=\{W\.NO_SESSIONS_BODY\} \/>;/);
    assert.ok(grid.includes(`title="${W.NO_SESSIONS_TITLE}"`) && grid.includes(`body="${W.NO_SESSIONS_BODY}"`), "the grid's own empty state");
    assert.ok(grid.includes(`>${W.NOT_HELD}<`), "the grid's own head for a session that did not happen");
    assert.match(code, /const headRight = notHeld \? W\.NOT_HELD :/);
    assert.match(code, /const writes = view\.writes && !notHeld;/);
    assert.match(code, /const showButtons = notHeld \? false :/, "and nothing to press on it");
    assert.match(code, /\{!view\.finished && !notHeld && props\.didntHappen && /, "and no way to say it did not happen under Not held");
  });
});

// ---------------------------------------------------------------------------
// 8. What a press sends
// ---------------------------------------------------------------------------

const api = await loadTs("features/courses/sessionRegister/api.ts");

describe("8. what a press sends", () => {

  async function sent(press) {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    try {
      await press();
    } finally {
      globalThis.fetch = real;
    }
    return calls;
  }

  test("a line sends no note key unless a note box sent one, and asks to give a place up only when told to", async () => {
    const [plain] = await sent(() => api.saveLine("g 1", "w05", { uid: "bea", answer: "here", lateBy: null, seen: null, givesUpPlace: false }));
    assert.equal(plain.url, "/api/courses/groups/g%201/attendance/line");
    assert.deepEqual(plain.body, { sessionKey: "w05", line: { uid: "bea", answer: "here", seen: null } });
    const [noted] = await sent(() => api.saveLine("g1", "w05", { uid: "bea", answer: "late", lateBy: 30, seen: "2027-05-11T17:06:00.000Z", note: "" }));
    assert.deepEqual(noted.body.line, { uid: "bea", answer: "late", lateBy: 30, seen: "2027-05-11T17:06:00.000Z", note: "" }, "empty words are sent: they take a note away");
    const [yes] = await sent(() => api.saveLine("g1", "w05", { uid: "june", answer: "here", lateBy: null, seen: null, givesUpPlace: true }));
    assert.equal(yes.body.line.givesUpPlace, true);
    const [clear] = await sent(() => api.saveLine("g1", "w05", { uid: "bea", answer: null, lateBy: null, seen: null }));
    assert.deepEqual(clear.body.line, { uid: "bea", answer: null, seen: null }, "Clear sends no note and no yes");
  });

  test("the page sends the yes only from the question's Mark them here, and its two words are Mark them here and Leave it", () => {
    const code = stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });
    const yeses = [...code.matchAll(/savePress\([^)]*, true\)/g)];
    assert.equal(yeses.length, 1, "one press sends the yes");
    const dialog = code.slice(code.lastIndexOf("<ConfirmDialog", code.indexOf("confirmLabel={W.MARK_THEM_HERE}")), code.indexOf("confirmLabel={W.MARK_THEM_HERE}") + 400);
    assert.ok(dialog.includes(yeses[0][0]), "and it is the question's confirm");
    assert.match(code, /if \(answered\.status === 409 && body\.elsewhere && answer !== null\) \{\s*setAsk\(/, "the question opens only on the route's 409 that asks it");
    assert.deepEqual([W.MARK_THEM_HERE, W.LEAVE_IT], ["Mark them here", "Leave it"]);
  });

  test("Finish's button says how many people it emails, from the GET's own count, and nobody when the push emails nobody", () => {
    const code = stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });
    assert.match(code, /const emailCount = pushLine\?\.kind === "sends" \? pushLine\.emails : 0;/);
    assert.match(code, /confirmLabel=\{withEmails\(finishLabel, emailCount\)\}/);
    assert.match(code, /<p>\{pushLine && !emailsNobody \? pushEmailSentence\(groupName, pushLine\) : W\.NOBODY_IS_EMAILED\}<\/p>/);
  });
});

// ---------------------------------------------------------------------------
// 9. The register can do what its sentences tell people to do
// ---------------------------------------------------------------------------

describe("9. an admin's Resend, and no instruction a reader cannot follow", () => {
  const grid = read("features", "courses", "AttendanceGrid.tsx");
  const pushRoute = readFileSync(join(SRC, "app", "api", "courses", "groups", "[groupId]", "attendance", "push", "route.ts"), "utf8");
  const endingWords = read("features", "courses", "registerEndingWords.ts");
  const component = () => stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });
  const finished = { key: KEY, finished: true };
  const sends = { kind: "sends", weekNumber: 6, day: "Tue 18 May", cancelled: false, emails: 4, people: 4 };
  const withLine = (line, over = {}) => ({ canEditPushed: true, ending: { ...world().ending, pushEmails: line ? { [KEY]: line } : {} }, ...over });
  const none = { failed: null, resent: null };

  test("offered to an admin on a finished register whose week's email has not gone and would go now, with how many it emails", () => {
    // CHANGED ON PURPOSE: the offer carries what it was offered over, which the press sends beside force.
    assert.deepEqual(M.resendOffer(withLine(sends), finished, none), { emails: 4, again: false, line: sends, offered: { claimed: false } });
  });

  test("never to anybody else, never on a register still being taken, never while the email cannot go or once it has gone", () => {
    assert.equal(M.resendOffer(withLine(sends, { canEditPushed: false }), finished, none), null, "a facilitator, the lead, somebody given the session");
    assert.equal(M.resendOffer(withLine(sends), { key: KEY, finished: false }, none), null, "not finished: Finish says what it emails");
    for (const why of ["not-ready", "unpublished", "claimed", "nobody", "had", "missing", "no-date", "refused"]) {
      assert.equal(M.resendOffer(withLine({ kind: "held", why, weekNumber: 6 }), finished, none), null, why);
    }
    for (const kind of ["scheduled", "last", "not-held"]) assert.equal(M.resendOffer(withLine({ kind }), finished, none), null, kind);
    assert.equal(M.resendOffer(withLine(null), finished, none), null, "the GET said nothing about it");
    assert.equal(M.resendOffer(withLine(sends), finished, { failed: null, resent: KEY }), null, "once a Resend sent it, never a second time");
  });

  test("an email Finish just found went to fewer people than its dialog said: offered again, with the dialog's count, until a Resend sends it", () => {
    const claimed = withLine({ kind: "held", why: "claimed", weekNumber: 6 });
    // CHANGED ON PURPOSE: offered over the claim the page's own press just made, which carries no resend.
    assert.deepEqual(M.resendOffer(claimed, finished, { failed: { key: KEY, emails: 5 }, resent: null }), { emails: 5, again: true, line: null, offered: { claimed: true, forceCount: 0 } });
    assert.equal(M.resendOffer(claimed, finished, { failed: { key: "w04", emails: 5 }, resent: null }), null, "another session's");
    assert.equal(M.resendOffer(claimed, finished, { failed: { key: KEY, emails: 5 }, resent: KEY }), null);
    assert.equal(M.resendOffer({ ...claimed, canEditPushed: false }, finished, { failed: { key: KEY, emails: 5 }, resent: null }), null);
  });

  test("its words are the grid's Resend's, and its answer the grid's or the push's own", () => {
    assert.ok(grid.includes(`${W.RESEND_THE_WEEKS_EMAIL}\n`), "the grid's button");
    assert.ok(grid.includes(`"${W.RESEND_CONFIRM}"`) && grid.includes(`"${W.RESEND_BUSY}"`), "the grid's confirm");
    assert.equal(W.resendTitleWords(5, 1), "Re-send the week’s email after week 5?");
    assert.equal(W.resendTitleWords(5, 2), "Re-send the week’s email after week 5, session 2?");
    assert.ok(grid.includes("Re-send the week’s email after week{\" \"}") && grid.includes('`, session ${resendSession.occurrence}`'));
    const flat = grid.replace(/\s+/g, " ");
    assert.ok(flat.includes("This group has already been sent (or claimed) this email. Use it when the push locked the register but the email failed: "));
    assert.ok(flat.includes("gets the message again, and nobody outside the group is emailed. The re-send is recorded against your name."));
    assert.equal(
      W.resendFailedWords("Group L"),
      "This group has already been sent (or claimed) this email. Use it when the push locked the register but the email failed: everyone in Group L gets the message again, and nobody outside the group is emailed. The re-send is recorded against your name.",
    );
    assert.ok(flat.includes(W.RESEND_RECORDED));
    const answered = (over) => ({ alreadyPushed: true, sent: 0, reason: null, scheduled: false, forced: false, ...over });
    assert.equal(W.resendAnswerWords(answered({ sent: 4, forced: true })), "4 people emailed again about the next session.");
    assert.ok(grid.includes("emailed again about the next session."));
    assert.equal(W.resendAnswerWords(answered({ sent: 1 })), "1 person emailed about the next session.", "an email that had not gone is not sent again");
    assert.equal(W.resendAnswerWords(answered({ reason: "Nobody in this group is set up to receive email, so none was sent." })), "Nobody in this group is set up to receive email, so none was sent.");
    assert.equal(W.resendAnswerWords(answered()), "No email was sent.");
  });

  test("the page draws it in the foot, its button and its confirm saying how many it emails, and sends the push with force once a press", async () => {
    const code = component();
    assert.match(code, /const offer = resendOffer\(data, view, \{ failed: failedHere, resent: resentFor \}\);/);
    assert.match(code, /\{withEmails\(W\.RESEND_THE_WEEKS_EMAIL, offer\.emails\)\}/);
    assert.match(code, /confirmLabel=\{withEmails\(W\.RESEND_CONFIRM, offer\?\.emails \?\? 0\)\}/);
    // CHANGED ON PURPOSE: the press sends what it was offered over, and a first send that reached fewer people is offered again over its own claim.
    assert.match(code, /const answered = await resendWeekEmail\(groupId, session, offer\.offered\);/);
    assert.match(code, /if \(!resent\.forced && resent\.reason === null && resent\.sent < offer\.emails\) setFailedHere\(\{ key: view\.key, emails: offer\.emails \}\);\s*else \{\s*if \(resent\.sent > 0 \|\| resent\.forced\) setResentFor\(view\.key\);/, "once it has sent, never offered again");
    assert.match(code, /if \(admin && emailCount > 0 && !pushed\.alreadyPushed && !pushed\.scheduled && pushed\.reason === null && pushed\.sent < emailCount\) \{\s*setFailedHere\(\{ key: view\.key, emails: emailCount \}\);/);
    const foot = code.indexOf("<div className={styles.footSaid}>");
    assert.ok(code.indexOf("<div className={styles.resend}>") > foot, "under the lines, with the sentence about it");
    const real = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ ok: true, sent: 4 }) };
    };
    try {
      await api.resendWeekEmail("g1", { weekNumber: 5, occurrence: 1 }, { claimed: false });
      await api.resendWeekEmail("g1", { weekNumber: 5, occurrence: 1 }, { claimed: true, forceCount: 0 });
    } finally {
      globalThis.fetch = real;
    }
    assert.deepEqual(calls, [
      { url: "/api/courses/groups/g1/attendance/push", body: { weekNumber: 5, occurrence: 1, force: true, offered: { claimed: false } } },
      { url: "/api/courses/groups/g1/attendance/push", body: { weekNumber: 5, occurrence: 1, force: true, offered: { claimed: true, forceCount: 0 } } },
    ]);
  });

  test("the page reads the register again before the Resend's dialog opens, opens it only while that read still offers it, and after any failure closes it and reads again", () => {
    const code = component();
    assert.match(code, /onClick=\{\(\) => void askResend\(\)\}/, "the button asks first");
    const asking = code.slice(code.indexOf("const askResend = async"), code.indexOf("const onResend = async"));
    assert.ok(asking.includes("const fresh = await readRegister(groupId, week);"), "a fresh read");
    assert.match(asking, /const stillOffered = freshSession \? resendOffer\(fresh\.body, registerView\(fresh\.body, freshSession, viewerUid\), \{ failed: failedHere, resent: resentFor \}\) : null;\s*if \(stillOffered\) setResendOpen\(true\);/);
    assert.equal((code.match(/setResendOpen\(true\)/g) ?? []).length, 1, "nothing else opens it");
    const pressing = code.slice(code.indexOf("const onResend = async"), code.indexOf("return (", code.indexOf("const onResend = async")));
    assert.match(pressing, /setResending\(false\);\s*close\(\);\s*if \(!answered\.ok\) \{/, "closed before the answer is read, so no confirm stays live");
    assert.match(pressing, /if \(answered\.status === 409\) \{\s*setFailedHere\(null\);\s*setSaid\(answered\.error\);\s*\} else setProblem\(answered\.error\);\s*reload\(\);\s*return;/);
    assert.doesNotMatch(code, /resendProblem/, "no problem drawn inside a dialog left open");
  });

  test("a reader who is not an admin reads the first sentence and then that an admin can send it; an admin reads the push's reason whole", () => {
    const unread = "The course settings couldn't be read, so no reminder was sent. Try the push again in a moment.";
    const notReady = "Week 6 isn’t marked ready yet, so nobody was emailed. Mark it ready, then use Resend on this register.";
    assert.equal(W.reasonForReader(unread, false), "The course settings couldn't be read, so no reminder was sent. An admin can send it from this register.");
    assert.equal(W.reasonForReader(notReady, false), "Week 6 isn’t marked ready yet, so nobody was emailed. An admin can send it from this register.");
    assert.equal(W.reasonForReader(unread, true), unread);
    const other = "Week 6 isn’t marked ready yet, so nobody was emailed. An admin marks it ready.";
    assert.equal(W.reasonForReader(other, false), other, "a reason that asks nothing of the reader is theirs whole");
    assert.equal(W.pushAnswerWords({ alreadyPushed: false, sent: 0, reason: unread, scheduled: false }, false), "Register locked. The course settings couldn't be read, so no reminder was sent. An admin can send it from this register.");
    assert.equal(W.pushAnswerWords({ alreadyPushed: false, sent: 0, reason: unread, scheduled: false }), `Register locked. ${unread}`);
    assert.ok(pushRoute.includes(W.ADMIN_ONLY_INSTRUCTIONS[1]), "the push's own instruction");
    assert.ok(endingWords.includes(`"${W.ADMIN_ONLY_INSTRUCTIONS[0]}"`), "the push's words for an admin");
    assert.match(component(), /const says = W\.finishSaysWords\(pushed, [^)]*, admin\);/, "the page says it as the reader may act on it");
  });
});

// ---------------------------------------------------------------------------
// 10. A finished register leads on to its report whenever its writer comes back
// ---------------------------------------------------------------------------

/** The report's link drawn as the site draws it, its `next/link` an anchor and its stylesheet stubbed. */
const LINK_HANDLE = "__sessionRegisterReportLink";
globalThis[LINK_HANDLE] = { h: createElement };
const linkLoader = createLoader({
  stubs: new Map([
    ["next/link", `export default ({ href, className, children }) => globalThis[${JSON.stringify(LINK_HANDLE)}].h("a", { href, className }, children);`],
    ["./sessionReport.module.css", "export default { next: 'next' };"],
  ]),
});
const { default: ReportLink } = await linkLoader.loadTs("features/courses/report/ReportLink.tsx");

describe("10. a finished register offers its report to the reader who writes one, whenever they come back to it", () => {
  const PUSHED = "2027-05-11T19:04:00.000Z";
  const REPORT = "/learn/run-q/group/g1/report";
  const finished = (over = {}) => world({ sessions: [{ ...SESSION, pushedAt: PUSHED }], ...over });
  /** The GET as it answers a reader of another standing, who writes this session's report or not. */
  const readerOf = (standing, reports, over = {}) => {
    const caller = world().caller;
    return { caller: { ...caller, standing, facilitates: standing === "facilitator", ...over, sessions: { [KEY]: { ...caller.sessions[KEY], reports } } } };
  };
  const offered = (data, justFinished = false) => {
    const session = M.sessionShown(data, KEY);
    return M.reportOffered(data, session, M.registerView(data, session, "ola"), justFinished);
  };
  const component = () => stripSource(read("features", "courses", "sessionRegister", "SessionRegister.tsx"), { keepStrings: true });

  test("a facilitator opens a register finished earlier: the way on to the report, in the words and to the address of the grid's own link", () => {
    assert.equal(offered(finished()), true, "nothing pressed on this page");
    const html = renderToStaticMarkup(createElement(ReportLink, { href: REPORT, sessionKey: KEY }));
    assert.ok(html.includes(`href="${REPORT}?session=${KEY}"`), html);
    assert.ok(html.includes(">Next: two minutes on how it went.<"), html);
    const code = component();
    assert.match(code, /const offersReport = reportOffered\(data, session, view, Boolean\(said\) && finishedHere === view\.key\);/);
    assert.match(code, /\{\(problem \|\| said \|\| offer \|\| offersReport\) && \(\s*<div className=\{styles\.footSaid\}>/, "its place under the lines opens for it alone");
    assert.match(code, /\{offersReport && <ReportLink href=\{props\.reportHref\} sessionKey=\{view\.key\} \/>\}/);
    assert.equal((code.match(/<ReportLink\b/g) ?? []).length, 1, "drawn in one place");
    // The grid's own link, and the one address the page hands both registers.
    assert.match(code, /import ReportLink from "\.\.\/report\/ReportLink";/);
    assert.match(read("features", "courses", "AttendanceGrid.tsx"), /import ReportLink from "\.\/report\/ReportLink";/);
    const body = stripSource(read("features", "courses", "register", "RegisterPageBody.tsx"), { keepStrings: true });
    assert.match(body, /<AttendanceGrid [^>]*reportHref=\{reportHref\}/);
    assert.match(body, /<SessionRegister[^>]*reportHref=\{reportHref\}/);
  });

  test("a reader who writes no report for the session is never offered it, finished or straight after Finish: an admin or the course's lead who did not take it", () => {
    for (const standing of ["admin", "lead", "given"]) {
      assert.equal(offered(finished(readerOf(standing, false))), false, standing);
      assert.equal(offered(finished(readerOf(standing, false)), true), false, `${standing}, straight after Finish`);
    }
    assert.equal(offered(finished({ caller: null })), false, "a GET that says nothing of the reader");
    // Whoever took the register in a facilitator's place writes the report, as the grid offers it them.
    assert.equal(offered(finished(readerOf("given", true, { holdsCover: true }))), true, "somebody given the session who took it");
  });

  test("the grid asks the same: the register's answer of who writes the report, on a session that was held", () => {
    const grid = stripSource(read("features", "courses", "AttendanceGrid.tsx"), { keepStrings: true });
    assert.match(grid, /const panelAccess = panelKey && caller \? \(caller\.sessions\[panelKey\] \?\? null\) : null;/);
    assert.match(grid, /const writesReport = panelAccess \? panelAccess\.reports : Boolean\(reportHref\);/);
    assert.match(grid, /const reportFor = panelSession && reportHref && writesReport && panelSession\.held \? panelSession : null;/);
    assert.match(read("features", "courses", "sessionRegister", "model.ts"), /return data\.caller\?\.sessions\[view\.key\]\?\.reports === true && session\.held && \(view\.finished \|\| justFinished\);/);
  });

  test("a register not finished: not offered, whoever reads it", () => {
    assert.equal(offered(world()), false, "the facilitator, while it is taken");
    assert.equal(offered(world(readerOf("admin", false))), false, "an admin");
  });

  test("straight after a Finish that stayed to say the push's answer: offered as before, before the register is read again and after", () => {
    assert.equal(offered(world(), true), true, "the register not read again yet");
    assert.equal(offered(finished(), true), true, "read again, finished");
    assert.equal(offered(world(readerOf("lead", false)), true), false, "never to a reader who writes none");
  });

  test("a session that did not happen has no report: never offered, as the grid offers none", () => {
    assert.equal(offered(world({ sessions: [{ ...SESSION, pushedAt: PUSHED, held: false }] })), false);
    assert.equal(offered(world({ sessions: [{ ...SESSION, pushedAt: PUSHED, held: false }] }), true), false);
  });
});
