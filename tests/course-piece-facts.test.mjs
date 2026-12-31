/**
 * The one builder of the facts a piece's reading state is worked out from:
 * `pieceFactsOf` in `src/lib/courses/coursework/pieceFacts.ts`, with the one
 * rule of what may be marked read (`readableInFull`) and the pieces of a week
 * (`weekPiecesOf`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 *  1. EVERY KIND, from its stored row: a written answer before and after the
 *     session it is due at, sent, changed since, never sent; a task begun,
 *     finished and finished again; a link box with when it first held its
 *     link; a reflection and a fill-in box, written and emptied. A row that is
 *     not the person's, or not of the piece's kind, is none.
 *  2. WHAT MAY BE MARKED, and the version a page sends back.
 *  3. THE PIECES OF A WEEK, in page order, with what names them to staff.
 *  4. ONE BUILDER, by the tree: no file but `pieceFacts.ts` builds the facts.
 *     Red cases included.
 *
 * Every time and word here is made up for these tests.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const facts = await loadTs(join("lib", "courses", "coursework", "pieceFacts.ts"));
const state = await loadTs(join("lib", "courses", "coursework", "pieceState.ts"));

const HOUR = 3_600_000;
/** The session the week is due at. */
const DUE = new Date("2026-03-04T17:00:00Z");
const at = (hours) => new Date(DUE.getTime() + hours * HOUR);
const BEFORE = at(-6);
const AFTER = at(6);
const OWNER = { runId: "a-run", uid: "a-person" };

const own = (over) => ({ runId: OWNER.runId, uid: OWNER.uid, weekId: "w02", weekNumber: 2, ...over });
const answerRow = (over = {}) => own({ exerciseId: "wa", responseType: "text", text: "Two sentences of my own.", words: 5, updatedAt: at(-30), firstSentAt: at(-30), sentAt: at(-30), submittedAt: at(-30), ...over });

/** One piece's facts. */
function one(kind, row, { now = BEFORE, dueAt = DUE, marks = null, asks = null, boxesRead = false, title = "" } = {}) {
  const [out] = facts.pieceFactsOf({ pieces: [{ id: "p1", kind, title }], rows: new Map([["p1", row]]), owner: OWNER, dueAt, now, marks, asks, boxesRead });
  return out;
}

describe("1. every kind, from its stored row", () => {
  test("a written answer: what its readers read, before and after the session", () => {
    const sent = one("answer", answerRow());
    assert.deepEqual(
      [sent.piece.saved, sent.piece.savedAt, sent.piece.firstHandedInAt, sent.piece.handedInAt, sent.piece.dueAt],
      [true, at(-30), at(-30), at(-30), DUE],
    );
    assert.equal(state.readingStateOf(sent.piece), "sent");
    assert.equal(sent.markable, true);

    // Changed after it was sent, before the session: its readers read the words as sent, kept as an earlier version.
    const kept = { text: "Two sentences of my own.", words: 5, savedAt: at(-30), replacedAt: at(-20), sentAt: at(-30), reasons: ["sent"] };
    const edited = answerRow({ text: "A third sentence added.", words: 4, updatedAt: at(-20), earlierVersions: [kept] });
    const before = one("answer", edited);
    assert.equal(before.piece.savedAt.getTime(), at(-30).getTime());
    assert.equal(before.version, at(-30).toISOString());
    // After the session, the latest words: a new version to read.
    const after = one("answer", edited, { now: AFTER });
    assert.equal(after.piece.savedAt.getTime(), at(-20).getTime());
    assert.equal(after.version, at(-20).toISOString());

    // Never sent: started before the session, and nothing may be read or marked.
    const draft = one("answer", answerRow({ firstSentAt: null, sentAt: null, submittedAt: null }));
    assert.deepEqual([draft.piece.saved, draft.piece.savedAt, draft.piece.handedInAt, draft.version, draft.markable], [true, null, null, null, false]);
    assert.equal(state.readingStateOf(draft.piece), "started");
    // After the session its words may be read and marked, though it is not handed in.
    const read = one("answer", answerRow({ firstSentAt: null, sentAt: null, submittedAt: null }), { now: AFTER });
    assert.deepEqual([read.markable, read.piece.handedInAt, state.readingStateOf(read.piece)], [true, null, "started"]);
    // Empty words are never marked; nothing written is not started.
    assert.equal(one("answer", answerRow({ text: "", words: 0 }), { now: AFTER }).markable, false);
    assert.equal(state.readingStateOf(one("answer", null).piece), "not-started");
    // Sent late: its first send against the session.
    const late = one("answer", answerRow({ updatedAt: at(3), firstSentAt: at(3), sentAt: at(3) }), { now: AFTER });
    assert.equal(state.readingStateOf(late.piece), "late");
    // Sent only by the old Submit: its first hand-in is when that was pressed.
    const old = one("answer", answerRow({ firstSentAt: null, sentAt: null, submittedAt: at(-40), updatedAt: at(-41) }), { now: AFTER });
    assert.equal(old.piece.firstHandedInAt.getTime(), at(-40).getTime());
  });

  test("a task: begun, finished, finished again", () => {
    const begun = one("task", own({ kind: "task", text: "Half a plan.", updatedAt: at(-10) }));
    assert.deepEqual([begun.piece.saved, begun.piece.handedInAt, begun.markable, state.readingStateOf(begun.piece)], [true, null, false, "started"]);
    const done = one("task", own({ kind: "task", text: "A plan.", updatedAt: at(-10), firstSentAt: at(-9), sentAt: at(-9) }));
    assert.deepEqual([done.piece.firstHandedInAt.getTime(), done.piece.handedInAt.getTime(), done.markable], [at(-9).getTime(), at(-9).getTime(), true]);
    assert.equal(done.version, at(-9).toISOString());
    // Finished again later with nothing changed: its version moves with the finish.
    const again = one("task", own({ kind: "task", text: "A plan.", updatedAt: at(-10), firstSentAt: at(-9), sentAt: at(2) }));
    assert.equal(again.version, at(2).toISOString());
    assert.equal(again.piece.firstHandedInAt.getTime(), at(-9).getTime());
  });

  test("a link box: handed in while it holds a link, first handed in when it first held it", () => {
    const box = one("linkBox", own({ kind: "linkBox", linkUrl: "https://example.com/plan", updatedAt: at(4), firstWrittenAt: at(-8) }));
    assert.deepEqual([box.piece.firstHandedInAt.getTime(), box.piece.handedInAt.getTime(), box.markable], [at(-8).getTime(), at(4).getTime(), true]);
    // Changing the link after the session is not late: it first held one before.
    assert.equal(state.readingStateOf(box.piece), "sent");
    // With no first-written stamp (a row from before it), its last save.
    assert.equal(one("linkBox", own({ kind: "linkBox", linkUrl: "https://example.com/plan", updatedAt: at(4) })).piece.firstHandedInAt.getTime(), at(4).getTime());
    // A row kept emptied holds nothing.
    const emptied = one("linkBox", own({ kind: "linkBox", linkUrl: "", updatedAt: at(4), emptiedAt: at(4) }));
    assert.deepEqual([emptied.piece.saved, emptied.piece.handedInAt, emptied.markable], [false, null, false]);
  });

  test("a reflection and a fill-in box: typed, never handed in; a box only for a reader the boxes' gate lets read it", () => {
    const reflection = one("reflection", own({ kind: "reflection", text: "I changed my mind.", updatedAt: at(-2) }));
    assert.deepEqual([reflection.piece.saved, reflection.piece.firstHandedInAt, reflection.piece.handedInAt, reflection.markable], [true, null, null, true]);
    assert.equal(reflection.version, at(-2).toISOString());
    assert.equal(one("reflection", own({ kind: "reflection", text: "", emptiedAt: at(-1), updatedAt: at(-1) })).markable, false);
    const box = own({ kind: "fillIn", text: "Ask at the desk.", updatedAt: at(-2) });
    assert.equal(one("fillIn", box).markable, false);
    assert.equal(one("fillIn", box, { boxesRead: true }).markable, true);
  });

  test("a row that is not the person's, or not of the piece's kind, is none", () => {
    for (const [kind, row] of [
      ["answer", { ...answerRow(), uid: "somebody-else" }],
      ["answer", { ...answerRow(), runId: "another-run" }],
      ["answer", { ...answerRow(), kind: "reflection" }],
      ["task", own({ kind: "linkBox", linkUrl: "https://example.com/x", updatedAt: at(1) })],
      ["reflection", own({ kind: "fillIn", text: "Words.", updatedAt: at(1) })],
    ]) {
      const out = one(kind, row, { boxesRead: true, now: AFTER });
      assert.deepEqual([kind, out.piece.saved, out.version, out.markable], [kind, false, null, false]);
    }
  });

  test("marks and asks are handed in, never read here", () => {
    const mark = { at: at(-1), version: at(-30) };
    const out = one("answer", answerRow(), { marks: new Map([["p1", mark]]), asks: new Map([["p1", { askedAt: at(-5), wantedBy: "2026-03-09" }]]) });
    assert.equal(out.piece.mark, mark);
    assert.equal(state.readingStateOf(out.piece, out.ask), "asked-again");
    assert.equal(one("answer", answerRow()).ask, null);
  });
});

describe("2. the pieces of a week", () => {
  const p = (text) => ({ type: "p", runs: [{ text }] });
  const week = {
    summary: "",
    materials: [],
    exercises: [],
    checklist: [],
    blocks: [
      {
        id: "s1",
        type: "part",
        title: "One part",
        time: "",
        framing: [],
        blocks: [
          { id: "r1", type: "reflection", prompts: [{ id: "r1-a", text: "What surprised you?" }] },
          { id: "wa", type: "writtenAnswer", prompt: [p("Say why.")], boxes: [], guidance: [], words: null, due: "session" },
          { id: "tk", type: "task", title: "Draw the route", what: [p("Draw it.")], closes: "tick", linkLabel: "", question: "", answerWords: null, driveOnly: false, minutes: null },
          { id: "lb", type: "linkBox", label: "Your drawing", hint: "", driveOnly: false, minutes: null },
          { id: "fi", type: "fillIn", title: "Next steps", groups: [{ heading: "First", boxes: [{ id: "fi-1", label: "" }, { id: "fi-2", label: "Then" }] }] },
        ],
      },
    ],
  };

  test("every piece, once, with its kind and what names it", () => {
    assert.deepEqual(facts.weekPiecesOf(week), [
      { id: "wa", kind: "answer", title: "" },
      { id: "tk", kind: "task", title: "Draw the route" },
      { id: "lb", kind: "linkBox", title: "Your drawing" },
      { id: "r1-a", kind: "reflection", title: "" },
      { id: "fi-1", kind: "fillIn", title: "First" },
      { id: "fi-2", kind: "fillIn", title: "Then" },
    ]);
    // A week written before blocks has none.
    assert.deepEqual(facts.weekPiecesOf({ summary: "", materials: [], exercises: [{ id: "e1", prompt: "Old.", maxLength: null, required: true }], checklist: [] }), []);
  });
});

// ---------------------------------------------------------------------------
// 3. One builder
// ---------------------------------------------------------------------------

/** The lines of a file holding an object built as a piece's facts: one naming `firstHandedInAt`, or `handedInAt` beside `dueAt`. */
function buildsFacts(source, file = "x.ts") {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const keyOf = (prop) => {
    const name = prop.name;
    if (ts.isShorthandPropertyAssignment(prop)) return prop.name.text;
    if (!name) return null;
    if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
    return null;
  };
  const lines = [];
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const keys = new Set(node.properties.map(keyOf));
      if (keys.has("firstHandedInAt") || (keys.has("handedInAt") && keys.has("dueAt"))) lines.push(sf.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return lines;
}

/** The files that build a piece's facts, each with why. */
const BUILDS_FACTS = {
  "lib/courses/coursework/pieceFacts.ts": "the one builder of the facts a piece's reading state is worked out from, for every kind of piece and every page that draws one",
};

describe("3. one builder of the facts, by the tree", () => {
  test("no file but the one builder builds a piece's facts", () => {
    const building = [];
    for (const file of walkSource(SRC)) {
      const rel = relative(SRC, file).split(sep).join("/");
      if (buildsFacts(readFileSync(file, "utf8"), rel).length > 0) building.push(rel);
    }
    assert.deepEqual(building.sort(), Object.keys(BUILDS_FACTS).sort(), "a file builds a piece's facts outside pieceFacts.ts: call pieceFactsOf, or say why here");
    for (const [rel, why] of Object.entries(BUILDS_FACTS)) assert.ok(why.length > 40, `${rel}: say why`);
  });

  test("red: a page building facts of its own is caught, a page reading them is not", () => {
    assert.deepEqual(buildsFacts("const piece = { kind: 'task', saved: true, savedAt, firstHandedInAt: first, handedInAt, dueAt, mark };"), [1]);
    assert.deepEqual(buildsFacts("const piece = { handedInAt: x, dueAt: due.at };"), [1]);
    assert.deepEqual(buildsFacts("const line = handedInLineOf(entry.piece); const at = entry.piece.firstHandedInAt;"), []);
    // A copy of what was handed in, kept for another purpose, names no due session.
    assert.deepEqual(buildsFacts("const copy = { text, linkUrl, handedInAt };"), []);
  });
});
