/**
 * Where one piece of somebody's week stands for the team that reads it, and
 * the one word for their week: `src/lib/courses/coursework/pieceState.ts`
 * and its words, `pieceStateWords.ts`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 *  1. EVERY STATE OF EVERY KIND of piece: a written answer, a task and a link
 *     box (handed in), a reflection and a fill-in box (typed).
 *  2. AN ASK FOR IT AGAIN: asked again, a new version in, read after it, and
 *     changed after that.
 *  3. A WEEK'S ONE WORD over mixed pieces, in its order of what presses most.
 *  4. THE COUNTS: read is Read and Asked again, to read is Sent, Late,
 *     Changed and New version in, people counted once each.
 *  5. THE WORDS: the grid's key, the hand-in lines across a London midnight
 *     and a clock change, how late.
 *  6. ONE HOME, by the tree: no file but the two decides a piece's or a
 *     week's state in these words, and no file but the store of the marks
 *     reads the team's marks. Red cases included.
 *
 * Every time here is made up for these tests.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const { loadTs } = createLoader({ stubs: new Map() });
const state = await loadTs(join("lib", "courses", "coursework", "pieceState.ts"));
const words = await loadTs(join("lib", "courses", "coursework", "pieceStateWords.ts"));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The session the piece was due at: Thu 8 Oct 2026, 5pm in London (4pm UTC). */
const DUE = new Date("2026-10-08T16:00:00Z");
const at = (hoursAfterDue) => new Date(DUE.getTime() + hoursAfterDue * HOUR);

/** A handed-in piece, as its facts are handed in. */
function handed(kind, over = {}) {
  return { kind, saved: true, savedAt: at(-30), firstHandedInAt: at(-30), handedInAt: at(-30), dueAt: DUE, mark: null, ...over };
}

/** A typed piece. */
function typed(kind, over = {}) {
  return { kind, saved: true, savedAt: at(-10), firstHandedInAt: null, handedInAt: null, dueAt: DUE, mark: null, ...over };
}

/** A mark made at `hours`, against the version standing then (`version`, by default the same moment). */
const mark = (hours, version = hours) => ({ at: at(hours), version: version === null ? null : at(version) });

describe("1. every state of every kind of piece", () => {
  for (const kind of ["answer", "task", "linkBox"]) {
    test(`${kind}: handed in`, () => {
      assert.equal(state.readingStateOf(handed(kind, { saved: false, savedAt: null, firstHandedInAt: null, handedInAt: null })), "not-started");
      assert.equal(state.readingStateOf(handed(kind, { firstHandedInAt: null, handedInAt: null })), "started");
      assert.equal(state.readingStateOf(handed(kind)), "sent");
      // Handed in at the very moment the session starts is not late.
      assert.equal(state.readingStateOf(handed(kind, { savedAt: DUE, firstHandedInAt: DUE, handedInAt: DUE })), "sent");
      assert.equal(state.readingStateOf(handed(kind, { savedAt: at(26), firstHandedInAt: at(26), handedInAt: at(26) })), "late");
      // No session to be late against: never late.
      assert.equal(state.readingStateOf(handed(kind, { savedAt: at(26), firstHandedInAt: at(26), handedInAt: at(26), dueAt: null })), "sent");
      assert.equal(state.readingStateOf(handed(kind, { mark: mark(-2) })), "read");
      // Late gives way to Read once read.
      assert.equal(state.readingStateOf(handed(kind, { savedAt: at(26), firstHandedInAt: at(26), handedInAt: at(26), mark: mark(30) })), "read");
      // Saved after the mark, or handed in again after it: changed.
      assert.equal(state.readingStateOf(handed(kind, { mark: mark(-2), savedAt: at(-1) })), "changed");
      assert.equal(state.readingStateOf(handed(kind, { mark: mark(-2), handedInAt: at(-1) })), "changed");
      // A mark at the very moment of the last save is a read of it.
      assert.equal(state.readingStateOf(handed(kind, { mark: mark(-30) })), "read");
      // Handed in, and no longer (an emptied link box): not in, whatever was read.
      assert.equal(state.readingStateOf(handed(kind, { handedInAt: null, mark: mark(-2) })), "started");
    });
  }

  for (const kind of ["reflection", "fillIn"]) {
    test(`${kind}: typed`, () => {
      assert.equal(state.readingStateOf(typed(kind, { saved: false, savedAt: null })), "not-started");
      assert.equal(state.readingStateOf(typed(kind)), "written");
      assert.equal(state.readingStateOf(typed(kind, { mark: mark(-5) })), "read");
      assert.equal(state.readingStateOf(typed(kind, { mark: mark(-15) })), "changed");
      // Typed late is never late: nothing is handed in.
      assert.equal(state.readingStateOf(typed(kind, { savedAt: at(40) })), "written");
      // An ask is never for a typed piece.
      assert.equal(state.readingStateOf(typed(kind), { askedAt: at(1), wantedBy: "2026-10-12" }), "written");
    });
  }

  test("every state is one of the list, and the kinds split in two", () => {
    assert.deepEqual([...state.HANDED_IN_KINDS, ...state.TYPED_KINDS].sort(), ["answer", "fillIn", "linkBox", "reflection", "task"]);
    for (const kind of state.HANDED_IN_KINDS) assert.ok(state.isHandedInKind(kind) && !state.isTypedKind(kind));
    for (const kind of state.TYPED_KINDS) assert.ok(state.isTypedKind(kind) && !state.isHandedInKind(kind));
    assert.deepEqual(Object.keys(words.READING_STATE_LABEL).sort(), [...state.READING_STATES].sort());
  });

  test("how late is the first hand-in's, against the session", () => {
    assert.equal(state.pieceLateBy(handed("answer", { firstHandedInAt: at(3), handedInAt: at(50) })), 3 * HOUR);
    // Sent in time, sent again after: not late.
    assert.equal(state.pieceLateBy(handed("answer", { handedInAt: at(50) })), null);
    assert.equal(state.pieceLateBy(typed("reflection", { savedAt: at(50) })), null);
    assert.equal(state.readingStateOf(handed("answer", { handedInAt: at(50), savedAt: at(50) })), "sent");
  });
});

describe("1b. a mark keeps the version it was made against", () => {
  test("a save after the version drawn reads Changed, whenever the press landed", () => {
    // Drawn at the version of 30 hours before, changed an hour before, the press landing 2 hours after: never read.
    for (const kind of ["answer", "task", "linkBox"]) {
      assert.equal(state.readingStateOf(handed(kind, { savedAt: at(-1), mark: mark(2, -30) })), "changed", kind);
      assert.equal(state.readingStateOf(handed(kind, { handedInAt: at(-1), mark: mark(2, -30) })), "changed", kind);
      assert.equal(state.readingStateOf(handed(kind, { mark: mark(2, -30) })), "read", kind);
    }
    assert.equal(state.readingStateOf(typed("reflection", { savedAt: at(-1), mark: mark(2, -10) })), "changed");
    assert.equal(state.readingStateOf(typed("reflection", { mark: mark(2, -10) })), "read");
    // A mark stored before marks kept a version is compared by when it was made.
    assert.equal(state.readingStateOf(handed("answer", { savedAt: at(-1), mark: mark(2, null) })), "read");
  });

  test("a piece's version is the later of its readable save and its latest hand-in", () => {
    assert.equal(state.pieceVersionOf({ savedAt: at(-5), handedInAt: at(-2) }).getTime(), at(-2).getTime());
    assert.equal(state.pieceVersionOf({ savedAt: at(-1), handedInAt: at(-2) }).getTime(), at(-1).getTime());
    assert.equal(state.pieceVersionOf({ savedAt: null, handedInAt: at(-2) }).getTime(), at(-2).getTime());
    assert.equal(state.pieceVersionOf({ savedAt: at(-3), handedInAt: null }).getTime(), at(-3).getTime());
    assert.equal(state.pieceVersionOf({ savedAt: null, handedInAt: null }), null);
  });
});

describe("2. an ask for it again", () => {
  const ask = { askedAt: at(48), wantedBy: "2026-10-14" };

  test("nothing handed in since the ask: asked again, whatever the mark", () => {
    assert.equal(state.readingStateOf(handed("answer", { mark: mark(40) }), ask), "asked-again");
    assert.equal(state.readingStateOf(handed("answer", { mark: null }), ask), "asked-again");
    // Saved since, not handed in again: nothing new is in yet.
    assert.equal(state.readingStateOf(handed("answer", { mark: mark(40), savedAt: at(60) }), ask), "asked-again");
    // A link box emptied since: still nothing new in.
    assert.equal(state.readingStateOf(handed("linkBox", { handedInAt: null }), ask), "asked-again");
  });

  test("a new version in: to read until somebody marks it after it came in", () => {
    const fresh = { savedAt: at(70), handedInAt: at(70) };
    assert.equal(state.readingStateOf(handed("answer", { ...fresh, mark: mark(40) }), ask), "new-version");
    assert.equal(state.readingStateOf(handed("answer", { ...fresh, mark: null }), ask), "new-version");
    // A mark between the ask and the new version reads nothing of it.
    assert.equal(state.readingStateOf(handed("answer", { ...fresh, mark: mark(50) }), ask), "new-version");
    // Changed again before anybody read it: still the new version to read.
    assert.equal(state.readingStateOf(handed("answer", { handedInAt: at(70), savedAt: at(75), mark: mark(40) }), ask), "new-version");
  });

  test("read after the new version, and changed after that", () => {
    assert.equal(state.readingStateOf(handed("answer", { savedAt: at(70), handedInAt: at(70), mark: mark(80) }), ask), "read");
    assert.equal(state.readingStateOf(handed("answer", { savedAt: at(90), handedInAt: at(70), mark: mark(80) }), ask), "changed");
  });

  test("asked again counts as read; a new version as to read", () => {
    assert.equal(state.readingOf("asked-again"), "read");
    assert.equal(state.readingOf("new-version"), "to-read");
    assert.equal(state.readingOf("read"), "read");
    for (const word of ["sent", "late", "changed", "written"]) assert.equal(state.readingOf(word), "to-read", word);
    for (const word of ["started", "not-started"]) assert.equal(state.readingOf(word), null, word);
  });
});

describe("3. a week's one word", () => {
  const answer = (over) => ({ piece: handed("answer", over) });
  const task = (over) => ({ piece: handed("task", over) });
  const reflection = (over) => ({ piece: typed("reflection", over) });
  const notIn = { firstHandedInAt: null, handedInAt: null };
  const nothing = { saved: false, savedAt: null, firstHandedInAt: null, handedInAt: null };

  test("nothing to hand in or write: no word", () => {
    assert.equal(state.weekCellOf([]), null);
  });

  test("nothing handed in: Started when anything is begun, else Not started, and never Sent", () => {
    assert.equal(state.weekCellOf([answer(nothing), reflection({ saved: false, savedAt: null })]), "not-started");
    // A reflection written, the answer not sent: started.
    assert.equal(state.weekCellOf([answer(nothing), reflection({})]), "started");
    assert.equal(state.weekCellOf([answer(notIn), reflection({ mark: mark(-5) })]), "started");
    // A week of reflections alone, written and nothing sent: started, not sent.
    assert.equal(state.weekCellOf([reflection({ saved: false, savedAt: null }), reflection({ saved: false, savedAt: null })]), "not-started");
    assert.equal(state.weekCellOf([reflection({ saved: false, savedAt: null }), reflection({})]), "started");
    assert.equal(state.weekCellOf([reflection({}), reflection({ mark: mark(-5) })]), "started");
  });

  test("a sent answer beside an unfinished task reads by the answer, and counts in to read", () => {
    const week = state.weekCellOf([answer({}), task(notIn)]);
    assert.equal(week, "sent");
    assert.equal(state.readingOf(week), "to-read");
    assert.equal(state.weekCountsOf([week]).toRead, 1);
    // Nothing of the task begun either: still the answer's word.
    assert.equal(state.weekCellOf([answer({ mark: mark(-2) }), task(nothing)]), "read");
  });

  test("among the pieces in, the one that most needs a reader: New version in, Changed, Late, Sent, Asked again, Read", () => {
    const ask = { askedAt: at(1), wantedBy: "2026-10-12" };
    const fresh = { piece: handed("task", { savedAt: at(5), handedInAt: at(5), mark: mark(2, -30) }), ask };
    const changed = answer({ mark: mark(-20, -40), savedAt: at(-10) });
    const late = { piece: handed("linkBox", { savedAt: at(30), firstHandedInAt: at(30), handedInAt: at(30) }) };
    const sent = answer({});
    const asked = { piece: handed("answer", { mark: mark(-2) }), ask };
    const read = answer({ mark: mark(-2) });
    const order = [fresh, changed, late, sent, asked, read];
    const words = ["new-version", "changed", "late", "sent", "asked-again", "read"];
    for (const [index, word] of words.entries()) {
      // The word of a week holding this piece and every one after it in the order, in any arrangement.
      const rest = order.slice(index);
      assert.equal(state.weekCellOf(rest), word, word);
      assert.equal(state.weekCellOf([...rest].reverse()), word, word);
    }
  });

  test("typed pieces never decide a week with something in: a changed or unread reflection beside a read answer", () => {
    assert.equal(state.weekCellOf([answer({ mark: mark(-2) }), reflection({ mark: mark(-20) })]), "read");
    assert.equal(state.weekCellOf([answer({ mark: mark(-2) }), reflection({})]), "read");
    assert.equal(state.weekCellOf([answer({}), reflection({ savedAt: at(40) })]), "sent");
  });

  test("a late piece read and an on-time one not: Sent; the late piece keeps its line for ever", () => {
    const lateRead = answer({ savedAt: at(30), firstHandedInAt: at(30), handedInAt: at(30), mark: mark(31) });
    const onTime = task({});
    assert.equal(state.weekCellOf([lateRead, onTime]), "sent");
    assert.equal(state.weekCellOf([lateRead]), "read");
    // Late until read.
    assert.equal(state.weekCellOf([answer({ savedAt: at(30), firstHandedInAt: at(30), handedInAt: at(30) }), onTime]), "late");
    // "Handed in late on {day}" is the piece's, read or not.
    assert.equal(words.handedInLineOf(lateRead.piece), "Handed in late on Fri 9 Oct");
  });
});

describe("4. the counts", () => {
  test("people, one word each", () => {
    const counts = state.weekCountsOf(["read", "asked-again", "sent", "late", "late", "changed", "new-version", "started", "not-started", null]);
    assert.equal(counts.read, 2);
    assert.equal(counts.toRead, 5);
    assert.equal(counts.of, 7);
    assert.deepEqual(counts.byWord, { "not-started": 1, started: 1, sent: 1, late: 2, read: 1, changed: 1, "asked-again": 1, "new-version": 1 });
    assert.equal(words.readCountWords(counts.read, counts.of), "2 of 7 read");
  });

  test("nobody: nothing counted", () => {
    const counts = state.weekCountsOf([]);
    assert.equal(counts.of, 0);
    assert.ok(Object.values(counts.byWord).every((n) => n === 0));
  });
});

describe("5. the words", () => {
  test("the grid's key, exactly, in order", () => {
    assert.deepEqual(words.KEY_LINES.map(words.keyLineWords), [
      "Sent: in time, and nobody has read it yet",
      "Late: sent after the session, not read yet",
      "Changed: after feedback, so it needs reading again",
      "Read: by somebody on the team",
      "Started: something is saved but not sent",
      "Not started: nothing is saved",
      "Asked again: sent back, and nothing new is in yet",
      "New version in: sent again after it was asked for again, not read yet",
    ]);
    for (const line of words.KEY_LINES) assert.equal(words.weekWordLabel(line.word), line.label);
    assert.equal(words.weekWordLabel("new-version"), "New version in");
    assert.equal(words.NOT_READ_YET, "Not read yet");
  });

  test("the hand-in lines, in London days, across a midnight and a clock change", () => {
    // 11:59pm and 12:30am in British Summer Time: the day turns at London's midnight, not UTC's.
    assert.equal(words.handedInWords(new Date("2026-10-06T22:59:00Z")), "Handed in on Tue 6 Oct");
    assert.equal(words.handedInWords(new Date("2026-10-06T23:30:00Z")), "Handed in on Wed 7 Oct");
    // The clocks go back on Sun 25 Oct 2026: 11:30pm UTC is 12:30am Monday before, and 11:30pm Sunday after.
    assert.equal(words.handedInLateWords(new Date("2026-10-24T23:30:00Z")), "Handed in late on Sun 25 Oct");
    assert.equal(words.handedInLateWords(new Date("2026-10-25T23:30:00Z")), "Handed in late on Sun 25 Oct");
    assert.equal(words.handedInLateWords(new Date("2026-10-26T00:30:00Z")), "Handed in late on Mon 26 Oct");
  });

  test("a piece's own line: on time, late, never handed in, typed", () => {
    assert.equal(words.handedInLineOf(handed("answer", { firstHandedInAt: at(-30) })), "Handed in on Wed 7 Oct");
    assert.equal(words.handedInLineOf(handed("task", { firstHandedInAt: at(10), handedInAt: at(10) })), "Handed in late on Fri 9 Oct");
    assert.equal(words.handedInLineOf(handed("answer", { firstHandedInAt: null, handedInAt: null })), null);
    assert.equal(words.handedInLineOf(typed("reflection")), null);
  });

  test("how late: a day, days, and under a day", () => {
    assert.equal(words.lateByWords(DAY + 2 * HOUR), "Late by 1 day");
    assert.equal(words.lateByWords(3 * DAY + HOUR), "Late by 3 days");
    assert.equal(words.lateByWords(5 * HOUR), "Late by 5 hours");
    assert.equal(words.pieceLateWords(handed("answer", { firstHandedInAt: at(97), handedInAt: at(97) })), "Late by 4 days");
    assert.equal(words.pieceLateWords(handed("answer")), null);
    // Across the clock change: 24 hours on the clock is a day, however the wall clock moved.
    const due = new Date("2026-10-24T16:00:00Z");
    assert.equal(words.pieceLateWords(handed("answer", { dueAt: due, firstHandedInAt: new Date(due.getTime() + DAY), handedInAt: new Date(due.getTime() + DAY) })), "Late by 1 day");
  });

  test("pointing out, and the route's refusals", () => {
    assert.deepEqual(words.POINT_OUT_WORDS, { heading: "Point out to the team", standout: "Standout", "needs-a-hand": "Needs a hand" });
    assert.equal(words.READ_MARKS_INTAKE_ONLY, "Reading marks are kept on a course’s new pages only.");
    assert.equal(words.READ_MARK_STALE, "Somebody changed this since you opened it. Open it again to read the latest.");
    assert.equal(words.pieceChangedWords(words.pieceNameWords("answer")), "The written answer changed while you were reading it. Open it again to read the latest.");
    assert.equal(words.pieceNotFinishedWords(words.pieceNameWords("task", " Map the harbour ")), "The task “Map the harbour” isn’t finished yet, so it isn’t marked as read.");
    assert.deepEqual(
      [words.pieceNameWords("task"), words.pieceNameWords("linkBox", "Your sketch"), words.pieceNameWords("linkBox"), words.pieceNameWords("reflection", "ignored"), words.pieceNameWords("fillIn", "First step"), words.pieceNameWords("fillIn")],
      ["The task", "The link box “Your sketch”", "The link box", "The reflection", "The box “First step”", "The box"],
    );
  });

  test("never a word a member must not read, and never a tool finding anything", () => {
    const all = JSON.stringify({ ...words, KEY_LINES: words.KEY_LINES }) + Object.values(words.READING_STATE_LABEL).join(" ");
    for (const banned of [/\bgrade/i, /\bscore/i, /\bflag/i, /detect/i, /\bAI\b/, /—|–/]) {
      assert.doesNotMatch(all, banned, String(banned));
    }
  });
});

// ---------------------------------------------------------------------------
// 6. One home
// ---------------------------------------------------------------------------

/** The two words only a piece's or a week's state says. Built anywhere else, they are a second home. */
const STATE_ONLY_WORDS = ["Asked again", "New version in"];
/** The four short words, which other pages use for other things: held only on the reading surfaces. */
const READING_WORDS = ["Sent", "Late", "Changed", "Read"];

/** The reading surfaces: the coursework library and features, and every page or route about reading coursework. */
function isReadingSurface(rel) {
  return (
    rel.startsWith("lib/courses/coursework/") ||
    rel.startsWith("features/courses/coursework/") ||
    (rel.startsWith("app/") && /\/(coursework|question|work-read|work-ratings|first-read)(\/|$)/.test(rel))
  );
}

/** What a file says that only the one home may: the state words it builds, and whether it reads the team's marks. */
function scan(rel, source) {
  const literals = [];
  const code = stripSource(source, { keepStrings: true, literals });
  const found = new Set();
  for (const literal of literals) {
    if (STATE_ONLY_WORDS.includes(literal)) found.add(literal);
    if (isReadingSurface(rel) && READING_WORDS.includes(literal)) found.add(literal);
  }
  return { words: [...found].sort(), teamRead: /\bteamRead\b/.test(code) };
}

/** The files that build a state word, each with why. The one home is first. */
const BUILDS_WORDS = {
  "lib/courses/coursework/pieceStateWords.ts": "the one home of a piece's and a week's state in words",
  "lib/courses/coursework/words.ts":
    "the Coursework tab of a combined form: its \"Read\" link to the reading view of an answer, a link and not a state; a course of a per-course term reads its states from the one home",
  "lib/courses/groupPage/model.ts": "a session change's preview: \"Asked again\" says whether people are asked about the new time again, nothing about anybody's work",
  "lib/courses/predictions/words.ts": "a sealed prediction's opened card: its second column, \"Asked again\", is the prediction asked again, nothing about anybody's work",
};

/** The files that read the team's marks, each with why. */
const READS_MARKS = {
  "lib/courses/coursework/readMarks.ts": "the one store of the team's read marks and point-outs: reads them off a record, writes them, says who reads which point-out",
};

describe("6. one home for a piece's state", () => {
  const files = [...walkSource(SRC)].map((file) => [relative(SRC, file).split(sep).join("/"), readFileSync(file, "utf8")]);

  test("the tree: every file building a state word is the one home or says why", () => {
    const building = files.filter(([rel, source]) => scan(rel, source).words.length > 0).map(([rel]) => rel).sort();
    assert.deepEqual(building, Object.keys(BUILDS_WORDS).sort(), "a file builds a piece's or a week's state in words outside pieceStateWords.ts: read it from there, or say why here");
    for (const [rel, why] of Object.entries(BUILDS_WORDS)) assert.ok(why.length > 40, `${rel}: say why`);
  });

  test("the tree: only the store reads the team's marks", () => {
    const reading = files.filter(([rel, source]) => scan(rel, source).teamRead).map(([rel]) => rel).sort();
    assert.deepEqual(reading, Object.keys(READS_MARKS).sort(), "a file reads the team's read marks outside readMarks.ts: ask readingStateOf, over facts from pieceFactsOf");
  });

  test("the state function decides from a mark it is handed, and names no stored field", () => {
    const code = stripSource(readFileSync(join(SRC, "lib", "courses", "coursework", "pieceState.ts"), "utf8"));
    assert.doesNotMatch(code, /\bimport\b/, "the state function imports nothing: every fact is the caller's");
    assert.doesNotMatch(code, /new Date\(|Date\.now\(/, "the state function reads no clock of its own");
  });

  test("red: a page building a word of state, or reading the marks, is caught", () => {
    assert.deepEqual(scan("features/courses/coursework/Grid.tsx", 'const label = done ? "Read" : "Sent";').words, ["Read", "Sent"]);
    assert.deepEqual(scan("lib/courses/home/card.ts", 'return "New version in";').words, ["New version in"]);
    assert.deepEqual(scan("app/(app)/learn/[runId]/group/[groupId]/question/page.tsx", "const word = `Late`;").words, ["Late"]);
    assert.equal(scan("lib/courses/home/card.ts", "const read = data.teamRead?.[id];").teamRead, true);
    assert.equal(scan("lib/courses/home/card.ts", 'const read = data["teamRead"];').teamRead, true);
    // Elsewhere the short words are other pages' own, and a comment is never code.
    assert.deepEqual(scan("features/newsletter/Rail.tsx", 'label: "Sent"').words, []);
    assert.deepEqual(scan("lib/courses/coursework/x.ts", '// says "Read" here\nconst a = 1;').words, []);
    assert.equal(scan("lib/courses/home/card.ts", "// teamRead is read in readMarks.ts\n").teamRead, false);
  });
});
