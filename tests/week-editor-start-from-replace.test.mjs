/**
 * "START FROM ANOTHER TERM", KEEP OR REPLACE: a week of an intake's run that
 * has something in it, and Start here or the Glossary where the run has
 * words, are each kept (chosen to start) or replaced from the term chosen; a
 * replace is the week editor's Save of the source week over this one, the
 * one question asked first when it would stop showing anything people have
 * done, and asked again by the server.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the Weeks tab's (`tests/lib/weeksTabWorld.mjs`) with the
 * per-course term beside it (`termDoc`): the AGI Strategy intake names the
 * course's Spring run, which the intake's lead leads. Here the Spring run's plan has three
 * weeks: week 1 is this term's own, in sections, sharing some ids with
 * Autumn's week 1, holding a section of its own and an id Autumn's week 1
 * holds as another kind; week 2 has no page but a group's own copy; week 3
 * has no page. Autumn's weeks 1 and 2 are in sections and week 3 in the
 * guide's own shape. People's work on Spring's week 1 is seeded per test.
 *
 * Held:
 *  1. PURE: the ids a replace keeps and gives new; the words; what the
 *     dialog decides (what the press sends and says, the lines afterwards);
 *     the source a read starts on.
 *  2. THE READ: a week marked Replace is answered with the one question
 *     (rows, total, the mark of the list), worked out by the Save's own
 *     function, and nothing is written; each staying week's row.
 *  3. THE PRESS, as the intake's lead and an admin: one `copied` record, the
 *     ids kept or given new ones, the ready mark kept, people's work all
 *     still stored, the question's total in the record; an id kept as the
 *     same kind keeps its work showing; a reading the week holds at another
 *     link is the same reading while nobody is on it, and a different
 *     reading, asked about, once anybody is (a tick, a rating alone, a note
 *     alone), never brought back by a later replace from a term holding its
 *     id; a restore brings it all back; a
 *     group's own copy is never touched.
 *  4. REFUSED, ONE WEEK ALONE: a list that changed since the yes, no yes, a
 *     week changed since the read (and, past the check before the save,
 *     inside it), a source week that is what the week holds, a source week
 *     the Save would not store, a week somebody else has open, a sent
 *     answer's due rule, a written answer reshaped, a week written the older
 *     way; the rest of the press is written.
 *  5. START HERE AND THE GLOSSARY: offered where both have words (to the
 *     intake's lead as to an admin), replaced only when chosen, refused when
 *     changed since.
 *  6. WHO: everybody else refused before anything is read, a view-as session
 *     first, a combined form's run for everybody.
 *  7. THE GUARD: the question here and the editor's Save's are one: the same
 *     functions, and over the week fixtures the same rows.
 *  8. THE DIALOG, DRAWN WITH NO BROWSER: Keep mine and Replace are never shut
 *     while a read is out, so focus stays on the one pressed; a press then is
 *     taken at once and read again, only the latest read's answer is taken,
 *     and the main press waits, marked busy; each row's line is a polite live
 *     region, drawn before the question arrives in it; the head and a ready
 *     week's row.
 */
import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { glossaryDoc, startHereDoc } from "./lib/guideFixture.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { weekDoc } from "./lib/memberPagesWorld.mjs";
import { TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const w = await makeWeeksTabWorld("__weekEditorStartFromReplace");
const { world, call, courseRoute, loadTs } = w;
const R = {
  startFrom: await courseRoute("runs", "[runId]", "start-from"),
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  restore: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]", "restore"),
};
const startFrom = await loadTs(join("lib", "courses", "weekEdit", "startFrom.ts"));
const { saveMarkOf, settleCopiedIds } = await loadTs(join("lib", "courses", "weekEdit", "saveWeek.ts"));
const { EDIT_REFUSAL, SAVE_WORDS } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { REPLACED_LINE, REPLACE_REFUSAL, REPLACE_WORDS, START_FROM_WORDS } = await loadTs(join("lib", "courses", "weeksTab", "startFromWords.ts"));
const dialog = await loadTs(join("lib", "courses", "weeksTab", "startFromDialog.ts"));
const { normalizeCourseWeek } = await loadTs(join("lib", "firestore", "courses.ts"));
const { weekItems } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { guidePageMark } = await loadTs(join("lib", "courses", "guide", "pageSave.ts"));
const { runGuideFields } = await loadTs(join("lib", "courses", "guide", "model.ts"));

const SPRING = RUN.agiSpring;
const SPRING_RUN = `courseRuns/${SPRING}`;
const GROUP = "agi-spring-another-made-up-group__grp00031";
const spring = (weekId) => `${SPRING_RUN}/weeks/${weekId}`;
const autumn = (weekId) => `courseRuns/${RUN.agi}/weeks/${weekId}`;
const AUTUMN_TERM = () => ({ kind: "term", id: RUN.agi });
const OWN_TITLE = "A made-up week one of this term";

/** A week written in sections, numbered `n`. */
const sectioned = (n, over = {}) => ({ ...syntheticWeekDoc({ weekNumber: n, title: `A sectioned week ${n}`, summary: `Sections for week ${n}.`, blocks: sectionedWeekBlocks() }), ...over });

/**
 * This term's own week 1: the sectioned week's opening text and first section
 * as they are (the same ids, the same kinds), then a section of its own with
 * a reflection of its own, and a reflection under the id Autumn's week 1
 * gives its link box.
 */
function ownWeekOne(over = {}) {
  const blocks = sectionedWeekBlocks().slice(0, 2);
  blocks.push({
    id: "pt-own1",
    type: "part",
    title: "A made-up section of this term",
    time: "",
    framing: [],
    blocks: [
      { id: "rs-own1", type: "reflection", prompts: [{ id: "rp-own1", text: "A made-up question of this term?" }] },
      { id: "lb-s1", type: "reflection", prompts: [{ id: "rp-own2", text: "A made-up question held under another kind's id?" }] },
    ],
  });
  return { ...syntheticWeekDoc({ weekNumber: 1, title: OWN_TITLE, summary: "A made-up summary of this term's week.", published: false, blocks }), ...over };
}

/** A link of this term's own, made up, for the reading both weeks hold. */
const OWN_LINK = "https://example.net/a-made-up-address-of-this-term";

/** This term's own week 1 with the reading both weeks hold (`src-s1`) at a link of its own: the same id, another link. */
function ownWeekOneAtAnotherLink() {
  const week = ownWeekOne();
  week.blocks = structuredClone(week.blocks);
  week.blocks.find((block) => block.id === "pt-s1").blocks.find((block) => block.id === "src-s1").url = OWN_LINK;
  return week;
}

function replaceSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[SPRING_RUN] = { ...seed[SPRING_RUN], weekPlan: [1, 2, 3].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })) };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "The other intake's lead"));
  seed["users/fern"] = account("fern", "A made-up facilitator");
  seed["users/mo"] = account("mo", "A made-up member");
  seed["users/nico"] = account("nico", "A made-up committee member", "committee", false);
  seed[`courseGroups/${GROUP}`] = groupDoc({
    runId: SPRING,
    name: "A made-up group",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "17:25", durationMinutes: 60, location: "A made-up hall", meetingUrl: null, notes: "" },
  });
  seed[`courseEnrolments/${SPRING}__mo`] = {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "mo",
    groupId: GROUP,
    status: "active",
    role: "learner",
    selfEnrolled: false,
    applicationId: null,
    joinedWeekNumber: 1,
    allocatedEmailAt: null,
    attendance: {},
    createdAt: NOW,
    updatedAt: NOW,
  };
  seed[spring("w01")] = ownWeekOne();
  seed[`courseGroups/${GROUP}/weeks/w02`] = { ...weekDoc(2, false), title: "The made-up group's own week 2" };
  seed[autumn("w01")] = sectioned(1);
  seed[autumn("w02")] = sectioned(2);
  seed[`courseRuns/${RUN.agi}`] = { ...seed[`courseRuns/${RUN.agi}`], startHere: startHereDoc(), glossary: glossaryDoc() };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(replaceSeed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const ask = (who, handler, params, { body, viewAs = false } = {}) => call(who, handler, params, { body, course: true, viewAs });
const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const WORK = ["courseProgress/", "courseExerciseResponses/", "coursePacksAndCases/", "courseMaterialNotes/", "coursePairs/"];
const workRows = () => JSON.stringify(world.db.paths().filter((path) => WORK.some((prefix) => path.startsWith(prefix))).sort().map((path) => [path, world.db.read(path)]));
const historyOf = (weekId) =>
  world.db
    .paths()
    .filter((path) => path.startsWith(`${spring(weekId)}/history/`))
    .sort()
    .map((path) => ({ id: path.split("/").pop(), ...world.db.read(path) }));
const idsOf = (blocks) => weekItems(blocks).map((item) => item.id);
/** A run's stored course page as its one reader reads it. */
const storedPage = (run, field) => runGuideFields(run)[field] ?? null;
const markOf = (weekId) => {
  const week = normalizeCourseWeek(weekId, world.db.read(spring(weekId)) ?? { weekNumber: Number(weekId.slice(1)) });
  return saveMarkOf({ title: week.title, summary: week.summary, blocks: week.blocks ?? [] });
};

/** A tick (or any progress row) on an item of Spring's week 1. */
const tick = (uid, itemId) =>
  world.db.seed(`courseProgress/${SPRING}__${uid}__${itemId}`, { runId: SPRING, uid, weekNumber: 1, itemKind: "material", itemId, completed: true, completedAt: NOW, hasPublicComment: false });
/** Words in a reflection's prompt, a written answer or any answer of Spring's week 1. */
const answer = (uid, exerciseId, over = {}) =>
  world.db.seed(`courseExerciseResponses/${SPRING}__${uid}__w01__${exerciseId}`, {
    runId: SPRING,
    uid,
    weekId: "w01",
    weekNumber: 1,
    exerciseId,
    kind: "reflection",
    responseType: "text",
    text: "Made-up words of an answer.",
    firstWrittenAt: NOW,
    updatedAt: NOW,
    submittedAt: null,
    reviewStatus: "pending",
    ...over,
  });

/** A rating with no tick, stored as a rating is: a progress row on an item of Spring's week 1. */
const rate = (uid, itemId) =>
  world.db.seed(`courseProgress/${SPRING}__${uid}__${itemId}`, { runId: SPRING, uid, weekNumber: 1, itemKind: "material", itemId, completed: false, rating: 4, hasPublicComment: false });
/** A facilitator's note on an item of Spring's week 1. */
const note = (uid, itemId) =>
  world.db.seed(`courseMaterialNotes/${SPRING}__${itemId}__${uid}`, { runId: SPRING, itemId, uid, weekNumber: 1, note: "A made-up note on it." });
/** The item ids of every tick, rating and note that shows on week 1 as it is stored now: those on an id the week holds. */
const shownOnWeekOne = () => {
  const ids = new Set(idsOf(normalizeCourseWeek("w01", world.db.read(spring("w01"))).blocks));
  return world.db
    .paths()
    .filter((path) => path.startsWith("courseProgress/") || path.startsWith("courseMaterialNotes/"))
    .sort()
    .map((path) => world.db.read(path).itemId)
    .filter((id) => ids.has(id));
};

/** Mo's tick on a reading both weeks hold; Mo's and Fern's words in this term's own reflection; Mo's in the one under the link box's id. */
function seedWork() {
  tick("mo", "src-s1");
  answer("mo", "rp-own1");
  answer("fern", "rp-own1");
  answer("mo", "rp-own2");
}

const readWith = (who, replace, source = AUTUMN_TERM()) => ask(who, R.startFrom.POST, { runId: SPRING }, { body: { source, replace } });
const rowOf = (read, n) => read.body.stays.find((week) => week.weekNumber === n);
/** What the press sends for weeks the read answered: each with its mark and the question's. */
const asksFrom = (read, numbers) => numbers.map((n) => ({ weekNumber: n, mark: rowOf(read, n).mark, confirm: rowOf(read, n).replace.confirm }));
const press = (who, body) => ask(who, R.startFrom.PUT, { runId: SPRING }, { body: { source: AUTUMN_TERM(), ...body } });

// ---------------------------------------------------------------------------

describe("1. pure: the ids a replace keeps, the words, what the dialog decides", () => {
  test("an id the week holds as the same kind is kept, one it holds as another kind gets a new one, and a fill is unchanged", () => {
    let n = 0;
    const mint = (prefix) => `${prefix}-made${(n += 1)}`;
    const source = structuredClone(sectionedWeekBlocks());
    const own = new Map([
      ["src-s1", "block:source"],
      ["lb-s1", "block:reflection"],
      ["tk-made1", "block:task"],
    ]);
    // src-s2 is held by another week; src-s1 too, but this week holds it as the same kind, so it is kept.
    const settled = settleCopiedIds(source, new Set(["src-s2", "src-s1"]), mint, own);
    assert.deepEqual(
      settled.reminted.map((entry) => [entry.from, entry.why, entry.kind]),
      [
        ["src-s2", "otherWeek", "block:source"],
        ["lb-s1", "otherKind", "block:linkBox"],
      ],
    );
    assert.ok(!idsOf(normalizeCourseWeek("w01", { blocks: settled.blocks }).blocks).some((id) => own.has(id) && id !== "src-s1"), "a fresh id never takes one the week holds");
    // With no ids of the week's own, it is exactly the fill's settling.
    const fill = settleCopiedIds(structuredClone(sectionedWeekBlocks()), new Set(["src-s2"]), () => "src-made9");
    assert.deepEqual(fill.reminted.map((entry) => [entry.from, entry.why]), [["src-s2", "otherWeek"]]);
  });

  test("a reading named as different is given a new id as a different reading; one held as another kind is still another kind", () => {
    let n = 0;
    const mint = (prefix) => `${prefix}-made${(n += 1)}`;
    const own = new Map([
      ["src-s1", "block:source"],
      ["src-s2", "block:source"],
      ["lb-s1", "block:reflection"],
    ]);
    const settled = settleCopiedIds(structuredClone(sectionedWeekBlocks()), new Set(), mint, own, { different: new Set(["src-s1", "lb-s1"]) });
    assert.deepEqual(
      settled.reminted.map((entry) => [entry.from, entry.why, entry.kind]),
      [
        ["src-s1", "differentReading", "block:source"],
        ["lb-s1", "otherKind", "block:linkBox"],
      ],
    );
    const ids = idsOf(normalizeCourseWeek("w01", { blocks: settled.blocks }).blocks);
    assert.ok(!own.has(settled.reminted[0].to) && ids.includes(settled.reminted[0].to), "a fresh id, never one the week holds");
    assert.ok(!ids.includes("src-s1") && ids.includes("src-s2"), "the reading named is given a new id, the one not named is kept");
  });

  test("an id people have work on that the week does not hold is given a new id, as the editor's Save gives one; one nobody has work on is kept", () => {
    let n = 0;
    const mint = (prefix) => `${prefix}-made${(n += 1)}`;
    const own = new Map([["src-s2", "block:source"]]);
    const worked = new Set(["src-s1", "rp-s1"]);
    const settled = settleCopiedIds(structuredClone(sectionedWeekBlocks()), new Set(["tk-s1"]), mint, own, { worked });
    assert.deepEqual(
      settled.reminted.map((entry) => [entry.from, entry.why]),
      [
        ["src-s1", "notHere"],
        ["rp-s1", "notHere"],
        ["tk-s1", "otherWeek"],
      ],
    );
    const ids = idsOf(normalizeCourseWeek("w01", { blocks: settled.blocks }).blocks);
    assert.ok(!ids.some((id) => worked.has(id)), "nothing people worked on comes back under its id");
    assert.ok(ids.includes("src-s2") && ids.includes("rs-s1"), "an id the week holds, and one nobody has work on, are kept");
  });

  test("the words: rows, the question, the press, the lines afterwards; no dashes and none of the words staff are never shown", () => {
    assert.equal(REPLACE_WORDS.haveSomething(1), "One week has something in it:");
    assert.equal(REPLACE_WORDS.haveSomething(2), "Two weeks have something in them:");
    assert.equal(REPLACE_WORDS.haveSomething(14), "14 weeks have something in them:");
    assert.equal(REPLACE_WORDS.row(4, "A made-up title"), "Week 4: A made-up title");
    assert.equal(REPLACE_WORDS.row(4, " "), "Week 4: No title yet");
    assert.equal(REPLACE_WORDS.press(3, 0, []), "Fill 3 weeks");
    assert.equal(REPLACE_WORDS.press(3, 2, ["startHere"]), "Fill 3 weeks and replace 2");
    assert.equal(REPLACE_WORDS.press(0, 1, []), "Replace 1 week");
    assert.equal(REPLACE_WORDS.press(0, 0, ["glossary"]), "Replace the Glossary");
    assert.equal(REPLACE_WORDS.press(0, 0, ["startHere", "glossary"]), "Replace Start here and the Glossary");
    assert.equal(REPLACE_WORDS.press(0, 0, []), "Fill 0 weeks");
    assert.equal(
      REPLACE_WORDS.question(2, [
        { line: "the reflection “One”", people: 2, whole: true },
        { line: "the task “Two”", people: 1, whole: true },
      ]),
      "Replacing it takes out 2 things people have answered: the reflection “One” and the task “Two”. Their work is kept, and comes back if you restore week 2 from its History.",
    );
    assert.equal(
      REPLACE_WORDS.question(5, [{ line: "a prompt of the reflection “One”", people: 1, whole: false }]),
      "Replacing it stops showing what somebody has done or been given in one block: a prompt of the reflection “One”. It is all kept, and comes back if you restore week 5 from its History.",
    );
    assert.equal(REPLACE_WORDS.groupCopy("A made-up group", 1, 3), "A made-up group reads its own copy of week 3, which this doesn’t change.");
    assert.equal(REPLACE_WORDS.groupCopy("Two made-up groups", 2, 3), "Two made-up groups read their own copies of week 3, which this doesn’t change.");
    assert.equal(REPLACE_WORDS.pageForGood("glossary"), "The Glossary keeps no earlier versions yet: replacing it takes out its words for good.");
    assert.equal(REPLACED_LINE.fromTerm("A term", 2), "Replaced with A term’s week 2.");
    // The head speaks of the weeks it fills only: a week replaced keeps its own ready mark, and a ready one's row says so.
    assert.equal(START_FROM_WORDS.fills("A made-up term"), "Fills the empty weeks of A made-up term. Each week it fills arrives as a draft, to change as you like.");
    assert.equal(REPLACE_WORDS.openNow(2), "Week 2 is open to participants, so they read the new version as soon as it is replaced.");
    const line = [{ line: "a line", people: 2, whole: true }];
    const said = [
      REPLACE_WORDS.haveSomething(3),
      REPLACE_WORDS.row(2, "A title"),
      REPLACE_WORDS.keepMine,
      REPLACE_WORDS.replace,
      REPLACE_WORDS.inHistory,
      REPLACE_WORDS.pagesAskToo,
      REPLACE_WORDS.pageRow("startHere"),
      REPLACE_WORDS.pageRow("glossary"),
      REPLACE_WORDS.pageForGood("startHere"),
      REPLACE_WORDS.groupCopy("A made-up group", 1, 2),
      REPLACE_WORDS.openNow(2),
      REPLACE_WORDS.question(2, line),
      REPLACE_WORDS.question(2, [{ ...line[0], whole: false }]),
      REPLACE_WORDS.cantReplace(2, "a reason."),
      REPLACE_WORDS.press(1, 1, []),
      REPLACE_WORDS.pagesComeAcross(["startHere"]),
      REPLACE_WORDS.pagesComeAcross(["startHere", "glossary"]),
      REPLACE_WORDS.replaced(2),
      REPLACE_WORDS.pagesReplaced(["glossary"]),
      REPLACE_WORDS.notReplaced(2, "a reason."),
      REPLACE_WORDS.pageNotReplaced("startHere", "a reason."),
      ...Object.values(REPLACE_REFUSAL).map((words) => (typeof words === "function" ? words(["a line", "another"]) : words)),
      REPLACED_LINE.fromSaved("A set", 3),
    ];
    assert.equal(said.length, Object.keys(REPLACE_WORDS).length + Object.keys(REPLACE_REFUSAL).length + 4, "every sentence is said here");
    for (const words of said) assert.doesNotMatch(String(words), /[–—]|\b(run|round|form|programme|collate|undefined)\b/i, String(words));
  });

  test("the dialog: the press waits for every week marked to be read, and sends each with its marks; the lines afterwards", () => {
    const preview = { ok: true, takesOut: [], total: 0, confirm: "0123456789abcdef", question: null };
    const stays = [
      { weekNumber: 1, source: { weekNumber: 1, title: "x" }, mark: "aaaaaaaaaaaaaaaa", replace: preview },
      { weekNumber: 2, source: { weekNumber: 2, title: "y" }, mark: "bbbbbbbbbbbbbbbb", replace: { ok: false, why: "a made-up reason." } },
      { weekNumber: 3, source: null, mark: "cccccccccccccccc", replace: null },
      { weekNumber: 4, source: { weekNumber: 4, title: "z" }, mark: "dddddddddddddddd", replace: null },
    ];
    assert.deepEqual(dialog.rowsOffered(stays).map((week) => week.weekNumber), [1, 2, 4], "only weeks the source has a week for");
    assert.deepEqual(dialog.marksOffered(stays, [4, 3, 1]), [4, 1], "a mark on a week the read has no row for is let go");
    assert.equal(dialog.everyMarkRead(stays, [1, 2]), true);
    assert.equal(dialog.everyMarkRead(stays, [1, 4]), false, "week 4 is marked and not read with it");
    assert.deepEqual(dialog.weeksToReplace(stays, [1, 2]), [1], "a week the read refuses is not counted");
    assert.deepEqual(dialog.replaceAsks(stays, [1, 2]), [{ weekNumber: 1, mark: "aaaaaaaaaaaaaaaa", confirm: "0123456789abcdef" }]);
    assert.equal(dialog.pressWords(2, stays, [1, 2], []), "Fill 2 weeks and replace 1");
    assert.equal(dialog.pressWrites(0, stays, [2], []), false, "nothing to write");
    assert.equal(dialog.pressWrites(0, stays, [2], ["startHere"]), true);
    // The lines around the rows: both sentences under the weeks' rows whatever the course pages; course pages alone are said first.
    const both = `${REPLACE_WORDS.inHistory} ${REPLACE_WORDS.pagesAskToo}`;
    assert.deepEqual(dialog.rowLines(2, 0), { afterWeeks: both, beforePages: null });
    assert.deepEqual(dialog.rowLines(1, 2), { afterWeeks: both, beforePages: null });
    assert.deepEqual(dialog.rowLines(0, 1), { afterWeeks: null, beforePages: REPLACE_WORDS.pagesAskToo });
    assert.deepEqual(dialog.rowLines(0, 0), { afterWeeks: null, beforePages: null });
    assert.deepEqual(
      dialog.afterFillLines({
        filled: [],
        notFilled: [],
        guide: [],
        replaced: [1],
        notReplaced: [{ weekNumber: 2, why: "a made-up reason." }],
        pages: ["glossary"],
        pagesNotReplaced: [{ page: "startHere", why: "another made-up reason." }],
      }),
      ["Replaced 1 week.", "The Glossary was replaced.", "Week 2 wasn’t replaced: a made-up reason.", "Start here wasn’t replaced: another made-up reason."],
    );
    assert.deepEqual(dialog.afterFillLines({ filled: [3], notFilled: [], guide: ["startHere"], replaced: [1], notReplaced: [], pages: [], pagesNotReplaced: [] }), [
      "Filled 1 week.",
      "Replaced 1 week.",
      "Start here came across.",
    ]);
  });

  test("a read starts on the most recent term that starts before this one, else the first offered", () => {
    const terms = [
      { kind: "term", id: "a-later-made-up-term__run00981", earlier: false },
      { kind: "term", id: "an-earlier-made-up-term__run00982", earlier: true },
      { kind: "term", id: "an-even-earlier-made-up-term__run00983", earlier: true },
      { kind: "saved", id: "a-made-up-set__tpl00981" },
    ];
    assert.deepEqual(startFrom.defaultSource(terms), { kind: "term", id: "an-earlier-made-up-term__run00982" });
    assert.deepEqual(startFrom.defaultSource([terms[0], terms[3]]), { kind: "term", id: "a-later-made-up-term__run00981" });
    assert.equal(startFrom.defaultSource([]), null);
  });
});

// ---------------------------------------------------------------------------

describe("2. the read", () => {
  test("a week marked Replace is answered with the one question, block by block with how many people; nothing is written", async () => {
    seedWork();
    const before = everything();
    const read = await readWith("tess", [1]);
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.deepEqual(read.body.fills, [3]);
    const one = rowOf(read, 1);
    assert.equal(one.title, OWN_TITLE);
    assert.equal(one.contents, "2 sections");
    assert.equal(one.groupLine, null);
    assert.equal(one.open, false);
    assert.equal(one.mark, markOf("w01"));
    assert.equal(one.replace.ok, true, JSON.stringify(one.replace));
    assert.deepEqual(Object.keys(one.replace).sort(), ["confirm", "ok", "question", "takesOut", "total"]);
    // This term's own reflection (Mo and Fern), and the reflection under the link box's id, now a link box (Mo). Mo's tick on the shared reading is not in it.
    assert.deepEqual(one.replace.takesOut.map((row) => row.people), [2, 1]);
    assert.match(one.replace.takesOut[0].line, /^the reflection “A made-up question of this term\?” \(2 people\)$/);
    assert.match(one.replace.takesOut[1].line, /, now a link box \(1 person\)$/);
    assert.equal(one.replace.total, 3);
    assert.match(one.replace.confirm, /^[0-9a-f]{16}$/);
    assert.equal(
      one.replace.question,
      REPLACE_WORDS.question(
        1,
        one.replace.takesOut.map((row) => ({ ...row, whole: true })),
      ),
    );
    assert.ok(!JSON.stringify(read.body).includes("A made-up member") && !JSON.stringify(read.body).includes('"mo"'), "counts, never who");
    // Week 2: no page, a group's own copy, named; not marked, so nothing worked out.
    const two = rowOf(read, 2);
    assert.deepEqual([two.contents, two.groupLine, two.replace], ["Nothing in it", "A made-up group reads its own copy of week 2, which this doesn’t change.", null]);
    assert.equal(everything(), before, "a read writes nothing");
    // Not marked: no question.
    const plain = await readWith("tess", []);
    assert.equal(rowOf(plain, 1).replace, null);
  });

  test("a week replacing which stops showing nothing is answered with an empty list", async () => {
    const read = await readWith("tess", [1]);
    assert.deepEqual([rowOf(read, 1).replace.takesOut, rowOf(read, 1).replace.total, rowOf(read, 1).replace.question], [[], 0, null]);
  });

  test("a body naming weeks to replace that is not a list of week numbers is refused, and nothing is written", async () => {
    const before = everything();
    for (const replace of [["1"], [0], [1, 1], "1", [{ weekNumber: 1 }]]) {
      const read = await readWith("tess", replace);
      assert.deepEqual([read.status, read.body], [400, { error: REPLACE_REFUSAL.body }], JSON.stringify(replace));
    }
    for (const replace of [[1], [{ weekNumber: 1, mark: "not-a-mark", confirm: null }], [{ weekNumber: 1, mark: "0123456789abcdef", confirm: 7 }]]) {
      const pressed = await press("tess", { replace });
      assert.deepEqual([pressed.status, pressed.body], [400, { error: REPLACE_REFUSAL.body }], JSON.stringify(replace));
    }
    const pages = await press("tess", { pages: [{ page: "faq", mark: "0123456789abcdef" }] });
    assert.deepEqual([pages.status, pages.body], [400, { error: REPLACE_REFUSAL.body }]);
    assert.equal(everything(), before);
  });

  test("opened with no term chosen, the read starts on the most recent term that starts before this one, not a later one", async () => {
    const LATER = "agi-strategy-a-later-made-up-term__run00791";
    world.db.seed(`courseRuns/${LATER}`, runDoc({ label: "A later made-up term", academicYear: "", startDate: "2031-06-16" }));
    world.db.seed(`courseRuns/${LATER}/weeks/w01`, sectioned(1));
    const read = await ask("tess", R.startFrom.POST, { runId: SPRING }, { body: {} });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.sources[0].id, LATER, "the list is still newest first");
    assert.deepEqual(read.body.source, AUTUMN_TERM());
  });
});

// ---------------------------------------------------------------------------

describe("3. the press", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} replaces a ready week with the yes: one record, the ids as decided, the week still ready, everybody's work still stored`, async () => {
      world.db.poke(spring("w01"), { published: true, ready: true });
      seedWork();
      const rows = workRows();
      const read = await readWith(who, [1]);
      assert.equal(rowOf(read, 1).open, true, "a ready week is open to participants");
      const pressed = await press(who, { replace: asksFrom(read, [1]) });
      assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
      assert.deepEqual([pressed.body.replaced, pressed.body.notReplaced, pressed.body.filled], [[1], [], [3]]);
      const stored = world.db.read(spring("w01"));
      const source = normalizeCourseWeek("w01", world.db.read(autumn("w01")));
      assert.equal(stored.title, source.title);
      assert.equal(stored.summary, source.summary);
      assert.deepEqual([stored.published, stored.ready], [true, true], "its ready mark and published are its own");
      // Every id is the source's but the one this week held as another kind, which is given a new one.
      const fresh = pressed.body.reminted.find((entry) => entry.weekNumber === 1 && entry.from === "lb-s1");
      assert.deepEqual([fresh?.why, fresh?.kind], ["otherKind", "block:linkBox"]);
      assert.deepEqual(
        idsOf(normalizeCourseWeek("w01", stored).blocks),
        idsOf(source.blocks).map((id) => (id === "lb-s1" ? fresh.to : id)),
      );
      // One record of the replace, the week as it stood kept first.
      const records = historyOf("w01");
      assert.deepEqual(records.map((record) => record.kind), ["found", "copied"]);
      const copied = records[1];
      assert.equal(copied.byUid, who);
      assert.equal(copied.summary, REPLACED_LINE.fromTerm(world.db.read(`courseRuns/${RUN.agi}`).label, 1));
      assert.equal(copied.work.takenOut, 3, "the question's total");
      assert.equal(records[0].title, OWN_TITLE);
      // Nothing is deleted: every row of people's work is as it was.
      assert.equal(workRows(), rows);
      assert.equal(world.mail.length, 0, "nobody is emailed");
    });
  }

  test("an id kept as the same kind keeps its work showing: Mo's tick on it is still found on the week", async () => {
    seedWork();
    const read = await readWith("tess", [1]);
    await press("tess", { replace: asksFrom(read, [1]) });
    assert.ok(idsOf(normalizeCourseWeek("w01", world.db.read(spring("w01"))).blocks).includes("src-s1"));
    // Asked of a source week without that reading, replacing the week now would take out the reading Mo ticked.
    const without = sectioned(1);
    without.blocks.find((block) => block.id === "pt-s1").blocks.shift();
    world.db.seed(autumn("w01"), without);
    const again = await readWith("tess", [1]);
    assert.deepEqual(
      rowOf(again, 1).replace.takesOut.map((row) => [row.line, row.people]),
      [["the reading “A first made-up piece” (1 person)", 1]],
    );
  });

  test("a reading this week holds at another link that nobody has ticked is kept as the same reading, at the source's link, and asked about by nobody", async () => {
    world.db.seed(spring("w01"), ownWeekOneAtAnotherLink());
    const read = await readWith("tess", [1]);
    assert.deepEqual(rowOf(read, 1).replace.takesOut, [], "nothing anybody made would stop showing");
    const pressed = await press("tess", { replace: asksFrom(read, [1]) });
    assert.deepEqual(pressed.body.replaced, [1], JSON.stringify(pressed.body));
    assert.ok(!pressed.body.reminted.some((entry) => entry.from === "src-s1"), "its id is kept");
    const kept = normalizeCourseWeek("w01", world.db.read(spring("w01"))).blocks.find((block) => block.id === "pt-s1").blocks.find((block) => block.id === "src-s1");
    assert.equal(kept?.url, normalizeCourseWeek("w01", world.db.read(autumn("w01"))).blocks.find((block) => block.id === "pt-s1").blocks[0].url, "at the source's link");
  });

  test("a reading this week holds at another link that somebody has ticked is a different reading: listed in the question, given a new id by the yes, and the tick no longer shows on it", async () => {
    world.db.seed(spring("w01"), ownWeekOneAtAnotherLink());
    tick("mo", "src-s1");
    const rows = workRows();
    const read = await readWith("tess", [1]);
    const preview = rowOf(read, 1).replace;
    assert.deepEqual(
      preview.takesOut.map((row) => [row.line, row.people]),
      [["the reading “A first made-up piece”, now a different reading (1 person)", 1]],
    );
    assert.equal(preview.question, REPLACE_WORDS.question(1, preview.takesOut.map((row) => ({ ...row, whole: true }))));
    // With no yes it waits, as the editor's Save waits.
    const unasked = await press("tess", { replace: [{ weekNumber: 1, mark: rowOf(read, 1).mark, confirm: null }] });
    assert.deepEqual(unasked.body.replaced, [], JSON.stringify(unasked.body));
    // The yes covers it.
    const pressed = await press("tess", { replace: asksFrom(read, [1]) });
    assert.deepEqual(pressed.body.replaced, [1], JSON.stringify(pressed.body));
    const fresh = pressed.body.reminted.find((entry) => entry.weekNumber === 1 && entry.from === "src-s1");
    assert.deepEqual([fresh?.why, fresh?.kind], ["differentReading", "block:source"]);
    const ids = idsOf(normalizeCourseWeek("w01", world.db.read(spring("w01"))).blocks);
    assert.ok(!ids.includes("src-s1") && ids.includes(fresh.to), "the source's reading under an id of its own");
    assert.equal(historyOf("w01").at(-1).work.takenOut, 1, "the question's total in the record");
    assert.equal(workRows(), rows, "Mo's tick is still stored, on the reading it was made on");
  });

  test("a reading taken out as a different reading stays out at every later replace from a term holding its id: no tick, rating or note on it shows on that term's reading, and restoring brings each back", async () => {
    world.db.seed(spring("w01"), ownWeekOneAtAnotherLink());
    tick("mo", "src-s1");
    rate("nico", "src-s1");
    note("fern", "src-s1");
    const rows = workRows();
    assert.deepEqual(shownOnWeekOne(), ["src-s1", "src-s1", "src-s1"], "all three show on this term's reading");
    // The first replace: a different reading, asked about with its three people.
    const first = await readWith("tess", [1]);
    assert.deepEqual(
      rowOf(first, 1).replace.takesOut.map((row) => [row.line, row.people]),
      [["the reading “A first made-up piece”, now a different reading (3 people)", 3]],
    );
    const once = await press("tess", { replace: asksFrom(first, [1]) });
    assert.deepEqual(once.body.replaced, [1], JSON.stringify(once.body));
    assert.deepEqual(shownOnWeekOne(), [], "after the first replace, none shows on the other term's reading");
    // The second replace from the same term, which still holds the old id: nothing showing is taken out, and the old id stays out.
    const second = await readWith("tess", [1]);
    assert.deepEqual(rowOf(second, 1).replace.takesOut, []);
    const twice = await press("tess", { replace: asksFrom(second, [1]) });
    assert.deepEqual(twice.body.replaced, [1], JSON.stringify(twice.body));
    assert.equal(twice.body.reminted.find((entry) => entry.from === "src-s1")?.why, "notHere", "given a new id, as the editor's Save gives one");
    assert.deepEqual(shownOnWeekOne(), [], "after the second replace, none shows either");
    assert.equal(workRows(), rows, "every tick, rating and note still stored as it was");
    // Restoring the version before the first replace brings each back on this term's reading.
    const found = historyOf("w01").find((record) => record.kind === "found");
    const restored = await ask("tess", R.restore.POST, { runId: SPRING, weekId: "w01", saveId: found.id }, { body: { base: markOf("w01") } });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    assert.deepEqual(shownOnWeekOne(), ["src-s1", "src-s1", "src-s1"]);
  });

  for (const [only, seedOn, who] of [
    ["a rating and no tick", rate, "nico"],
    ["a facilitator's note and nothing else", note, "fern"],
  ]) {
    test(`a reading this week holds at another link with ${only} on it is asked about as a different reading, and neither replace shows it on the other term's reading`, async () => {
      world.db.seed(spring("w01"), ownWeekOneAtAnotherLink());
      seedOn(who, "src-s1");
      const rows = workRows();
      assert.deepEqual(shownOnWeekOne(), ["src-s1"]);
      const first = await readWith("tess", [1]);
      assert.deepEqual(
        rowOf(first, 1).replace.takesOut.map((row) => [row.line, row.people]),
        [["the reading “A first made-up piece”, now a different reading (1 person)", 1]],
      );
      const once = await press("tess", { replace: asksFrom(first, [1]) });
      assert.equal(once.body.reminted.find((entry) => entry.from === "src-s1")?.why, "differentReading");
      assert.deepEqual(shownOnWeekOne(), []);
      const second = await readWith("tess", [1]);
      const twice = await press("tess", { replace: asksFrom(second, [1]) });
      assert.equal(twice.body.reminted.find((entry) => entry.from === "src-s1")?.why, "notHere");
      assert.deepEqual(shownOnWeekOne(), []);
      assert.equal(workRows(), rows, "kept as it was");
    });
  }

  test("a session people are paired in, which an earlier save took out of the week, comes back from the other term under a new id: people's work found through their pairs alone", async () => {
    // The other term's week 1 holds a session in pairs; this term's no longer does, but its pairs are still stored.
    const withSession = sectioned(1);
    withSession.blocks.push({ id: "is-s1", type: "inTheSession", body: [{ type: "p", runs: [{ text: "A made-up session in pairs." }] }], beforeYouCome: [], pairs: true, laptop: false });
    world.db.seed(autumn("w01"), withSession);
    world.db.seed(`coursePairs/${SPRING}__${GROUP}__mo__is-s1`, { runId: SPRING, groupId: GROUP, uid: "mo", blockId: "is-s1", pair: 1, laptop: false });
    assert.ok(idsOf(normalizeCourseWeek("w01", world.db.read(autumn("w01"))).blocks).includes("is-s1"), "the other term's week holds the session");
    const rows = workRows();
    const read = await readWith("tess", [1]);
    const pressed = await press("tess", { replace: asksFrom(read, [1]) });
    assert.deepEqual(pressed.body.replaced, [1], JSON.stringify(pressed.body));
    assert.equal(pressed.body.reminted.find((entry) => entry.weekNumber === 1 && entry.from === "is-s1")?.why, "notHere", "given a new id, as the editor's Save gives one");
    assert.ok(!idsOf(normalizeCourseWeek("w01", world.db.read(spring("w01"))).blocks).includes("is-s1"), "the old pairs do not show on the session brought back");
    assert.equal(workRows(), rows, "the pairs are kept as they were");
  });

  test("restoring the version before the replace brings the week and every count back", async () => {
    seedWork();
    const original = normalizeCourseWeek("w01", world.db.read(spring("w01")));
    const first = await readWith("tess", [1]);
    await press("tess", { replace: asksFrom(first, [1]) });
    const found = historyOf("w01")[0];
    const restored = await ask("tess", R.restore.POST, { runId: SPRING, weekId: "w01", saveId: found.id }, { body: { base: markOf("w01") } });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    const back = normalizeCourseWeek("w01", world.db.read(spring("w01")));
    assert.deepEqual([back.title, back.summary, back.blocks], [original.title, original.summary, original.blocks]);
    const again = await readWith("tess", [1]);
    assert.deepEqual(rowOf(again, 1).replace.takesOut, rowOf(first, 1).replace.takesOut, "the same people on the same blocks again");
  });

  test("a week only a group's own copy holds is replaced on the course, and the group's copy is not touched", async () => {
    const copy = JSON.stringify(world.db.read(`courseGroups/${GROUP}/weeks/w02`));
    const read = await readWith("tess", [2]);
    assert.equal(rowOf(read, 2).replace.ok, true, JSON.stringify(rowOf(read, 2).replace));
    const pressed = await press("tess", { replace: asksFrom(read, [2]) });
    assert.deepEqual(pressed.body.replaced, [2], JSON.stringify(pressed.body));
    assert.equal(world.db.read(spring("w02")).title, "A sectioned week 2");
    assert.equal(JSON.stringify(world.db.read(`courseGroups/${GROUP}/weeks/w02`)), copy);
  });

  test("a week not marked Replace is kept as it is", async () => {
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    const pressed = await press("tess", {});
    assert.deepEqual([pressed.body.filled, pressed.body.replaced], [[3], []]);
    assert.equal(JSON.stringify(world.db.read(spring("w01"))), w01);
    assert.deepEqual(historyOf("w01"), []);
  });
});

// ---------------------------------------------------------------------------

describe("4. refused, one week alone, and the rest written", () => {
  /** Week 1 is refused with `why`, written nowhere, and week 3 is still filled. */
  const refusedAlone = (pressed, why, w01) => {
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.deepEqual(pressed.body.replaced, []);
    assert.deepEqual(pressed.body.notReplaced, [{ weekNumber: 1, why }]);
    assert.deepEqual(pressed.body.filled, [3]);
    assert.equal(JSON.stringify(world.db.read(spring("w01"))), w01);
    assert.deepEqual(historyOf("w01"), []);
  };

  test("the list changed since the yes: refused with the list as it is now", async () => {
    seedWork();
    const read = await readWith("tess", [1]);
    // Somebody else writes in this term's own reflection after the question was shown.
    answer("nico", "rp-own1");
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    const pressed = await press("tess", { replace: asksFrom(read, [1]) });
    const now = await readWith("tess", [1]);
    refusedAlone(pressed, REPLACE_REFUSAL.countChanged(rowOf(now, 1).replace.takesOut.map((row) => row.line)), w01);
    assert.match(pressed.body.notReplaced[0].why, /\(3 people\)/, "the count as it is now");
  });

  test("no yes where replacing it takes something out: refused, as the editor's Save waits for it", async () => {
    seedWork();
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    const pressed = await press("tess", { replace: [{ weekNumber: 1, mark: markOf("w01"), confirm: null }] });
    assert.match(pressed.body.notReplaced[0]?.why ?? "", /^what it would take out changed since you were asked/);
    refusedAlone(pressed, pressed.body.notReplaced[0].why, w01);
  });

  test("the week changed since the read: refused by its mark", async () => {
    const read = await readWith("tess", [1]);
    world.db.poke(spring("w01"), { title: "A title typed meanwhile" });
    refusedAlone(await press("tess", { replace: asksFrom(read, [1]) }), REPLACE_REFUSAL.changedNow, JSON.stringify(world.db.read(spring("w01"))));
  });

  test("the week changed after the press read it and before its save: refused inside the save by its mark, the check before it having passed", async () => {
    const asks = asksFrom(await readWith("tess", [1]), [1]);
    // The press's own read of everything, as the PUT makes it; then a change lands before the save's transaction.
    const read = await startFrom.readStartFrom(world.courseDb, w.sessionOf("tess"), SPRING, AUTUMN_TERM());
    world.db.poke(spring("w01"), { title: "A title typed meanwhile" });
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    const filled = await startFrom.fillFromSource(world.courseDb, w.sessionOf("tess"), read, new Date(), { replace: asks, pages: [] });
    assert.deepEqual([filled.replaced, filled.notReplaced], [[], [{ weekNumber: 1, why: REPLACE_REFUSAL.changedNow }]]);
    assert.deepEqual(filled.filled, [3], "the rest is written");
    assert.equal(JSON.stringify(world.db.read(spring("w01"))), w01);
    assert.deepEqual(historyOf("w01"), []);
  });

  test("a source week that is exactly what the week holds: said under its row, and refused, nothing changed", async () => {
    world.db.seed(spring("w01"), sectioned(1));
    const read = await readWith("tess", [1]);
    assert.deepEqual(rowOf(read, 1).replace, { ok: false, why: REPLACE_REFUSAL.same });
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    refusedAlone(await press("tess", { replace: [{ weekNumber: 1, mark: markOf("w01"), confirm: null }] }), REPLACE_REFUSAL.same, w01);
  });

  test("a source week the editor's Save would not store (it holds facilitator material): said under its row, and refused in the Save's words", async () => {
    const week = sectioned(1);
    week.blocks.find((block) => block.type === "part").title = "An answer key for the made-up check";
    world.db.seed(autumn("w01"), week);
    const read = await readWith("tess", [1]);
    const why = rowOf(read, 1).replace.why ?? "";
    assert.equal(rowOf(read, 1).replace.ok, false);
    assert.match(why, /Facilitator material never goes in a week/);
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    refusedAlone(await press("tess", { replace: [{ weekNumber: 1, mark: markOf("w01"), confirm: null }] }), why, w01);
  });

  test("somebody else has it open: said under its row before the press, and refused by it, in the lock's own words", async () => {
    world.db.seed(`${spring("w01")}/editLock/current`, { holderUid: "zach", since: NOW, keptAt: NOW });
    const read = await readWith("tess", [1]);
    const row = rowOf(read, 1);
    assert.equal(row.replace.ok, false);
    assert.ok(row.replace.why.includes(world.db.read("users/zach").displayName.split(" ")[0]), row.replace.why);
    assert.equal(dialog.weeksToReplace(read.body.stays, [1]).length, 0, "the press does not count it");
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    const pressed = await press("tess", { replace: [{ weekNumber: 1, mark: row.mark, confirm: null }] });
    refusedAlone(pressed, row.replace.why, w01);
  });

  test("a written answer somebody has sent would change what it is due by: refused in the Save's words", async () => {
    world.db.poke(spring("w01"), {
      blocks: [
        ...ownWeekOne().blocks,
        { id: "pt-s4", type: "part", title: "A made-up section to write in", time: "", framing: [], blocks: [{ ...sectionedWeekBlocks().at(-1).blocks[0], due: "dayBefore" }] },
      ],
    });
    answer("mo", "wa-s1", { kind: "writtenAnswer", firstSentAt: NOW, submittedAt: NOW });
    const read = await readWith("tess", [1]);
    assert.deepEqual(rowOf(read, 1).replace, { ok: false, why: EDIT_REFUSAL.dueAfterSent(1) });
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    refusedAlone(await press("tess", { replace: [{ weekNumber: 1, mark: markOf("w01"), confirm: null }] }), EDIT_REFUSAL.dueAfterSent(1), w01);
  });

  test("a written answer somebody has written in would change between one box and labelled boxes: refused in the Save's words", async () => {
    world.db.poke(spring("w01"), { blocks: [...ownWeekOne().blocks, sectionedWeekBlocks().at(-1)] });
    answer("mo", "wa-s1", { kind: "writtenAnswer" });
    const boxed = sectioned(1);
    boxed.blocks.at(-1).blocks[0].boxes = [{ id: "wb-made1", label: "A made-up box" }, { id: "wb-made2", label: "Another made-up box" }];
    world.db.seed(autumn("w01"), boxed);
    const read = await readWith("tess", [1]);
    assert.deepEqual(rowOf(read, 1).replace, { ok: false, why: SAVE_WORDS.answerReshaped(1) });
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    refusedAlone(await press("tess", { replace: [{ weekNumber: 1, mark: markOf("w01"), confirm: null }] }), SAVE_WORDS.answerReshaped(1), w01);
  });

  test("a week written the older way: refused in the Save's words", async () => {
    world.db.seed(spring("w01"), { ...weekDoc(1, false), exercises: [{ id: "ex-made1", prompt: "A made-up older question?", responseType: "text", required: false, maxLength: 2000, peerVisible: false }] });
    const read = await readWith("tess", [1]);
    assert.deepEqual(rowOf(read, 1).replace, { ok: false, why: EDIT_REFUSAL.notBlocks });
    assert.equal(rowOf(read, 1).contents, null, "nothing counted of a week written the older way");
  });

  test("a week marked Replace that the term chosen has no week for is said, and kept", async () => {
    world.db.seed(autumn("w01"), { weekNumber: 1, title: "", summary: "", published: false });
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    const pressed = await press("tess", { replace: [{ weekNumber: 1, mark: markOf("w01"), confirm: null }] });
    assert.deepEqual(pressed.body.notReplaced, [{ weekNumber: 1, why: REPLACE_REFUSAL.noSourceWeek }]);
    assert.equal(JSON.stringify(world.db.read(spring("w01"))), w01);
  });
});

// ---------------------------------------------------------------------------

describe("5. Start here and the Glossary", () => {
  test("an admin is offered both where both have words; each is replaced only when chosen, and never when it changed since", async () => {
    world.db.poke(SPRING_RUN, { startHere: { ...startHereDoc(), title: "The made-up term's own start here" }, glossary: { ...glossaryDoc(), title: "The made-up term's own glossary" } });
    const read = await readWith("zach", []);
    const runNow = world.db.read(SPRING_RUN);
    assert.deepEqual(read.body.pages, [
      { page: "startHere", mark: guidePageMark(storedPage(runNow, "startHere")) },
      { page: "glossary", mark: guidePageMark(storedPage(runNow, "glossary")) },
    ]);
    // The Glossary chosen, Start here kept.
    const pressed = await press("zach", { pages: [read.body.pages[1]] });
    assert.deepEqual([pressed.body.pages, pressed.body.pagesNotReplaced], [["glossary"], []], JSON.stringify(pressed.body));
    const after = world.db.read(SPRING_RUN);
    assert.equal(after.glossary.title, glossaryDoc().title, "the Glossary is the earlier term's");
    assert.equal(after.startHere.title, "The made-up term's own start here", "Start here is kept");
    assert.deepEqual(dialog.afterFillLines(pressed.body), ["Filled 1 week.", "The Glossary was replaced."]);
    // Start here changed since the read: refused, kept.
    const again = await readWith("zach", []);
    world.db.poke(SPRING_RUN, { startHere: { ...startHereDoc(), title: "Typed meanwhile" } });
    const late = await press("zach", { pages: [again.body.pages[0]] });
    assert.deepEqual([late.body.pages, late.body.pagesNotReplaced], [[], [{ page: "startHere", why: REPLACE_REFUSAL.changedNow }]]);
    assert.equal(world.db.read(SPRING_RUN).startHere.title, "Typed meanwhile");
  });

  // CHANGED ON PURPOSE: this pinned the lead offered Start here alone and the Glossary sent anyway refused (`pageNotOffered`).
  // The lead saves both pages through the course pages' save, so is offered both, as an admin is; what is still refused is
  // what that save refuses, a page changed since it was read. The refusal of a page not offered is held by the test after it.
  test("the intake's lead is offered both where both have words, as a lead saves both; the Glossary is replaced when chosen, and never when it changed since", async () => {
    world.db.poke(SPRING_RUN, { startHere: { ...startHereDoc(), title: "The made-up term's own start here" }, glossary: { ...glossaryDoc(), title: "The made-up term's own glossary" } });
    const read = await readWith("tess", []);
    const runNow = world.db.read(SPRING_RUN);
    assert.deepEqual(read.body.pages, [
      { page: "startHere", mark: guidePageMark(storedPage(runNow, "startHere")) },
      { page: "glossary", mark: guidePageMark(storedPage(runNow, "glossary")) },
    ]);
    // The Glossary changed since the read: refused inside the save, kept.
    world.db.poke(SPRING_RUN, { glossary: { ...glossaryDoc(), title: "Typed meanwhile" } });
    const late = await press("tess", { pages: [read.body.pages[1]] });
    assert.deepEqual([late.body.pages, late.body.pagesNotReplaced], [[], [{ page: "glossary", why: REPLACE_REFUSAL.changedNow }]]);
    assert.equal(world.db.read(SPRING_RUN).glossary.title, "Typed meanwhile");
    // Read again: the Glossary chosen, Start here kept.
    const again = await readWith("tess", []);
    const pressed = await press("tess", { pages: [again.body.pages[1]] });
    assert.deepEqual([pressed.body.pages, pressed.body.pagesNotReplaced], [["glossary"], []], JSON.stringify(pressed.body));
    const after = world.db.read(SPRING_RUN);
    assert.equal(after.glossary.title, glossaryDoc().title, "the Glossary is the earlier term's");
    assert.equal(after.startHere.title, "The made-up term's own start here", "Start here is kept");
    // Read again: Start here chosen by the lead, and written as the earlier term's.
    const third = await readWith("tess", []);
    const startHere = await press("tess", { pages: third.body.pages.filter((row) => row.page === "startHere") });
    assert.deepEqual([startHere.body.pages, startHere.body.pagesNotReplaced], [["startHere"], []], JSON.stringify(startHere.body));
    assert.equal(world.db.read(SPRING_RUN).startHere.title, startHereDoc().title, "Start here is the earlier term's");
  });

  test("a page the term chosen has no words in is not offered, and sent anyway by the lead is refused and kept", async () => {
    world.db.poke(SPRING_RUN, { startHere: { ...startHereDoc(), title: "The made-up term's own start here" }, glossary: { ...glossaryDoc(), title: "The made-up term's own glossary" } });
    const autumnRun = { ...world.db.read(`courseRuns/${RUN.agi}`) };
    delete autumnRun.startHere;
    world.db.seed(`courseRuns/${RUN.agi}`, autumnRun);
    const read = await readWith("tess", []);
    assert.deepEqual(read.body.pages.map((row) => row.page), ["glossary"]);
    const startHereMark = guidePageMark(storedPage(world.db.read(SPRING_RUN), "startHere"));
    const pressed = await press("tess", { pages: [read.body.pages[0], { page: "startHere", mark: startHereMark }] });
    assert.deepEqual([pressed.body.pages, pressed.body.pagesNotReplaced], [["glossary"], [{ page: "startHere", why: REPLACE_REFUSAL.pageNotOffered }]]);
    assert.equal(world.db.read(SPRING_RUN).startHere.title, "The made-up term's own start here");
    assert.equal(world.db.read(SPRING_RUN).glossary.title, glossaryDoc().title);
  });

  test("not chosen: kept", async () => {
    world.db.poke(SPRING_RUN, { startHere: { ...startHereDoc(), title: "The made-up term's own start here" } });
    await press("tess", {});
    assert.equal(world.db.read(SPRING_RUN).startHere.title, "The made-up term's own start here");
  });
});

// ---------------------------------------------------------------------------

describe("6. who", () => {
  const REFUSED = [
    ["nadia", 403, "the lead of the term's other intake"],
    ["claudia", 403, "the lead of an Autumn programme, on another run of the same course"],
    ["lloyd", 403, "the intake's reviewer"],
    ["fern", 403, "a facilitator of a group on the intake's run"],
    ["mo", 403, "a member placed in that group"],
    ["yusuf", 403, "SU-recognised committee, named on nothing of Spring's"],
    ["nobody", 403, "a member on nothing"],
    [null, 401, "somebody signed out"],
  ];
  for (const [who, status, what] of REFUSED) {
    test(`${what}: refused before anything is read, a replace included, and nothing is written`, async () => {
      seedWork();
      const before = everything();
      const read = await ask(who, R.startFrom.POST, { runId: SPRING }, { body: { source: AUTUMN_TERM(), replace: [1] } });
      const pressed = await ask(who, R.startFrom.PUT, { runId: SPRING }, { body: { source: AUTUMN_TERM(), replace: [{ weekNumber: 1, mark: "0123456789abcdef", confirm: null }] } });
      for (const answer of [read, pressed]) {
        assert.equal(answer.status, status, JSON.stringify(answer.body));
        assert.deepEqual(Object.keys(answer.body), ["error"]);
      }
      assert.equal(everything(), before);
    });
  }

  test("a view-as session is refused first, and a combined form's run for everybody", async () => {
    const before = everything();
    for (const who of ["zach", "tess"]) {
      const pressed = await ask(who, R.startFrom.PUT, { runId: SPRING }, { body: { source: AUTUMN_TERM(), replace: [{ weekNumber: 1, mark: markOf("w01"), confirm: null }] }, viewAs: true });
      assert.equal(pressed.status, 403);
    }
    for (const who of ["claudia", "zach"]) {
      const pressed = await ask(who, R.startFrom.PUT, { runId: RUN.agi }, { body: { source: { kind: "term", id: SPRING }, replace: [{ weekNumber: 1, mark: "0123456789abcdef", confirm: null }] } });
      assert.deepEqual([pressed.status, pressed.body], [403, { error: "Forbidden" }]);
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------

describe("7. the guard: the question here and the editor's Save's are one", () => {
  test("the route asks the very functions the editor's Save asks: takeOutOf and waitsForYes, imported from the one module", () => {
    const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const here = strip(readFileSync(join(ROOT, "src", "lib", "courses", "weekEdit", "startFrom.ts"), "utf8"));
    const save = strip(readFileSync(join(ROOT, "src", "app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", "save", "route.ts"), "utf8"));
    const importsFrom = (text, from) => [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)].filter((m) => m[2] === from).flatMap((m) => m[1].split(",").map((name) => name.trim()));
    for (const name of ["takeOutOf", "waitsForYes"]) {
      assert.ok(importsFrom(here, "./saveWeek").includes(name), `startFrom.ts imports ${name} from ./saveWeek`);
      assert.ok(importsFrom(save, "@/lib/courses/weekEdit/saveWeek").includes(name), `the Save imports ${name} from the same module`);
      assert.match(here, new RegExp(`\\b${name}\\(`), `startFrom.ts calls ${name}`);
      assert.doesNotMatch(here, new RegExp(`function\\s+${name}\\b`), `startFrom.ts declares no ${name} of its own`);
    }
    // And the Save's own refusals, from their one homes.
    for (const [name, from] of [
      ["dueLockedChanges", "../weekBlocks/settle"],
      ["writtenAnswerReshaped", "./stillShown"],
      ["readSaveWork", "./counts"],
    ]) {
      assert.ok(importsFrom(here, from).includes(name), `startFrom.ts imports ${name} from ${from}`);
    }
  });

  /** Week 1 targets over the tree's week fixtures: each with somebody's work on every item it holds. */
  const TARGETS = {
    "this term's own week, sharing ids, one under another kind": () => ownWeekOne().blocks,
    "a week in the guide's own shape, sharing no id": () => syntheticWeekBlocks(),
    "the sectioned week with a second prompt in its reflection": () => {
      const blocks = sectionedWeekBlocks();
      blocks.find((block) => block.id === "pt-s2").blocks[0].prompts.push({ id: "rp-own3", text: "A made-up second question?" });
      return blocks;
    },
    "the sectioned week as the source has it": () => sectionedWeekBlocks(),
    "this term's own week, a reading it shares at a link of its own": () => ownWeekOneAtAnotherLink().blocks,
  };
  /** What the editor's Save is told of a reading whose link the source week changes: here, that it is a different reading. */
  const READINGS = { "this term's own week, a reading it shares at a link of its own": { "src-s1": "different" } };

  for (const [name, blocksOf] of Object.entries(TARGETS)) {
    test(`over the fixtures, ${name}: replacing it asks about exactly the rows the editor's Save asks about saving the source week over it`, async () => {
      world.db.seed(spring("w01"), ownWeekOne({ blocks: blocksOf() }));
      const items = idsOf(normalizeCourseWeek("w01", world.db.read(spring("w01"))).blocks);
      items.forEach((id, at) => {
        tick("mo", id);
        if (at % 2 === 0) tick("fern", id);
      });
      const read = await readWith("tess", [1]);
      const preview = rowOf(read, 1).replace;
      assert.equal(preview.ok, true, JSON.stringify(preview));
      // The editor's Save of the source week over the week as stored, by the same lead.
      const target = normalizeCourseWeek("w01", world.db.read(spring("w01")));
      const source = normalizeCourseWeek("w01", world.db.read(autumn("w01")));
      const saved = await ask("tess", R.save.PUT, { runId: SPRING, weekId: "w01" }, {
        body: {
          mark: saveMarkOf({ title: target.title, summary: target.summary, blocks: target.blocks }),
          title: target.title,
          summary: target.summary,
          blocks: source.blocks,
          ...(READINGS[name] ? { readings: READINGS[name] } : {}),
        },
      });
      if (preview.takesOut.length === 0) {
        assert.equal(saved.status, 200, `the Save asks nothing either: ${JSON.stringify(saved.body)}`);
        return;
      }
      assert.equal(saved.status, 409, JSON.stringify(saved.body));
      assert.deepEqual(
        preview.takesOut.map((row) => [row.line, row.people]),
        saved.body.takesOut.map((row) => [row.line, row.people]),
      );
      assert.equal(preview.total, saved.body.total);
    });
  }
});

// ---------------------------------------------------------------------------

const HAND = "__weekEditorStartFromReplaceHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(join(ROOT, "src"))) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const browser = { h: createElement, refreshed: 0 };
globalThis.__weekEditorStartFromReplaceBrowser = browser;
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/navigation", "export function useRouter() { const b = globalThis.__weekEditorStartFromReplaceBrowser; return { push() {}, replace() {}, refresh() { b.refreshed += 1; }, back() {} }; }"],
    // The dialog's frame: its words drawn whenever it is open, with the dismiss it hands them.
    [
      "@/components/ui/Modal",
      "export default function Modal(p) { const h = globalThis.__weekEditorStartFromReplaceBrowser.h; if (!p.open) return null;\n" +
        "  return h('div', { role: 'dialog', 'aria-label': p.ariaLabel }, typeof p.children === 'function' ? p.children(p.onClose) : p.children); }",
    ],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const Dialog = (await hand.loadTs(join("features", "applications", "weeks", "outline", "StartFromAnotherTerm.tsx"))).default;

describe("8. the dialog, drawn with no browser: the keyboard, a press never lost, the question announced, the head", () => {
  const kept = {};
  let requests;
  /** While set, each answer waits in `held` until it is let go: a read that is out. */
  let holding = false;
  let held = [];
  before(() => {
    kept.fetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
    globalThis.fetch = async (url, init = {}) => {
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(init.body) : undefined;
      requests.push({ method, body });
      const handler = String(url) === `/api/courses/runs/${encodeURIComponent(SPRING)}/start-from` ? R.startFrom[method] : null;
      if (!handler) throw new Error(`the dialog asked for ${method} ${String(url)}`);
      const answer = await call("tess", handler, { runId: SPRING }, { body, course: true });
      if (holding) await new Promise((resolve) => held.push(resolve));
      return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body };
    };
  });
  after(() => {
    if (kept.fetch) Object.defineProperty(globalThis, "fetch", kept.fetch);
    else delete globalThis.fetch;
  });
  beforeEach(() => {
    requests = [];
    holding = false;
    held = [];
  });

  const textOf = (node) => (typeof node === "string" ? node : (node.children ?? []).map(textOf).join(" "));
  const under = (node) => (typeof node === "string" ? [] : [node, ...(node.children ?? []).flatMap(under)]);
  /** The dialog open, as the intake's lead opens it, with its first read back. */
  async function opened() {
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(Dialog, { runId: SPRING }));
    const head = renderer.elements().find((el) => el.type === "button" && textOf(el).trim() === START_FROM_WORDS.title);
    assert.ok(head, "the head's button is drawn");
    head.props.onClick();
    await renderer.settle();
    return renderer;
  }
  /** A week's row, by its name: its Keep mine and Replace radios, and its line. */
  function rowNamed(renderer, name) {
    const item = renderer.elements().find((el) => el.type === "li" && under(el).some((inner) => inner.props?.role === "radiogroup" && inner.props["aria-label"] === name));
    assert.ok(item, `${name} has a row`);
    const radios = under(item).filter((el) => el.type === "input" && el.props.type === "radio");
    const [keep, replace] = radios.map((input) => ({ input, label: textOf(under(item).find((el) => el.type === "label" && el.children.includes(input))) }));
    assert.deepEqual([keep.label.trim(), replace.label.trim()], [REPLACE_WORDS.keepMine, REPLACE_WORDS.replace]);
    const said = under(item).filter((el) => el.props?.role === "status");
    assert.equal(said.length, 1, "one line under the row");
    return { keep: keep.input, replace: replace.input, said: said[0] };
  }
  const rowOne = (renderer) => rowNamed(renderer, REPLACE_WORDS.row(1, OWN_TITLE));
  const rowTwo = (renderer) => rowNamed(renderer, REPLACE_WORDS.row(2, ""));
  /** The dialog's main press. */
  const mainPress = (renderer) => renderer.elements().find((el) => el.type === "button" && String(el.props.className).includes("buttonPrimary"));
  /** Let one held answer land (by the order its read was asked), and draw again. */
  const land = async (renderer, at) => {
    held[at]();
    await renderer.settle();
  };
  const reads = () => requests.filter((request) => request.method === "POST");

  test("Replace pressed: the control stays pressable while the read is out, so focus stays on it, and the press waits, marked busy; the question arrives in a polite live region drawn before it", async () => {
    seedWork();
    const renderer = await opened();
    const before = rowOne(renderer);
    assert.equal(before.said.props["aria-live"], "polite");
    assert.deepEqual(before.said.children, [], "drawn, and empty, before anything is marked");
    const asked = reads().length;
    holding = true;
    before.replace.props.onChange();
    await renderer.settle();
    // The read is out.
    assert.equal(reads().length, asked + 1, "marking Replace reads again");
    const out = rowOne(renderer);
    assert.equal(out.replace.props.checked, true, "Replace is chosen");
    for (const input of [out.keep, out.replace]) assert.ok(!input.props.disabled, "never shut while the read is out");
    assert.deepEqual(out.said.children, [], "nothing said until the read is back");
    assert.deepEqual([mainPress(renderer).props.disabled, mainPress(renderer).props["aria-busy"]], [true, true], "the press waits, and says it is busy");
    // The read comes back: the question is in the row's live region, the control is as it was, and the press may be made.
    await land(renderer, 0);
    const back = rowOne(renderer);
    assert.equal(back.said.props["aria-live"], "polite");
    assert.match(textOf(back.said).replace(/\s+/g, " ").trim(), /^Replacing it takes out 2 things people have answered: /);
    assert.equal(back.replace.props.checked, true);
    for (const input of [back.keep, back.replace]) assert.ok(!input.props.disabled);
    assert.deepEqual([mainPress(renderer).props.disabled, mainPress(renderer).props["aria-busy"]], [false, undefined]);
  });

  test("Keep mine pressed while a read is out is taken at once and read again; the press waits for the later read, not the earlier one; the press then keeps the week", async () => {
    seedWork();
    const w01 = JSON.stringify(world.db.read(spring("w01")));
    const renderer = await opened();
    holding = true;
    rowOne(renderer).replace.props.onChange();
    await renderer.settle();
    // Changed mind while that read is out.
    rowOne(renderer).keep.props.onChange();
    await renderer.settle();
    assert.equal(rowOne(renderer).keep.props.checked, true, "Keep mine is shown at once");
    assert.deepEqual(reads().slice(-2).map((request) => request.body.replace), [[1], []], "read again for the choices as they are now");
    assert.equal(mainPress(renderer).props.disabled, true, "the press waits while any read is out");
    // The earlier read lands first: it is not the one taken, so the press still waits.
    await land(renderer, 0);
    assert.deepEqual([mainPress(renderer).props.disabled, mainPress(renderer).props["aria-busy"]], [true, true], "still waiting for the later read");
    assert.equal(rowOne(renderer).keep.props.checked, true, "still Keep mine");
    await land(renderer, 1);
    assert.equal(mainPress(renderer).props.disabled, false);
    assert.equal(rowOne(renderer).keep.props.checked, true, "still Keep mine");
    assert.deepEqual(rowOne(renderer).said.children, [], "no question under a week kept");
    assert.equal(textOf(mainPress(renderer)).trim(), "Fill 1 week");
    holding = false;
    mainPress(renderer).props.onClick();
    await renderer.settle();
    const put = requests.find((request) => request.method === "PUT");
    assert.deepEqual(put?.body.replace, [], "the press sends no week to replace");
    assert.equal(JSON.stringify(world.db.read(spring("w01"))), w01, "week 1 is kept");
    assert.deepEqual(historyOf("w01"), []);
  });

  test("Replace pressed on a second week while a read is out is taken, its question appears once the later read lands, the earlier read landing after takes nothing away, and the press counts it", async () => {
    seedWork();
    const renderer = await opened();
    holding = true;
    rowTwo(renderer).replace.props.onChange();
    await renderer.settle();
    rowOne(renderer).replace.props.onChange();
    await renderer.settle();
    assert.deepEqual([rowOne(renderer).replace.props.checked, rowTwo(renderer).replace.props.checked], [true, true], "both shown at once");
    assert.deepEqual([...reads().at(-1).body.replace].sort(), [1, 2], "read again with both");
    assert.deepEqual(rowOne(renderer).said.children, [], "no question until the read with it marked is back");
    // The later read lands first: week 1's question is under its row, and the press counts both.
    await land(renderer, 1);
    const asked = /^Replacing it takes out 2 things people have answered: /;
    assert.match(textOf(rowOne(renderer).said).replace(/\s+/g, " ").trim(), asked);
    assert.deepEqual([mainPress(renderer).props.disabled, textOf(mainPress(renderer)).trim()], [false, "Fill 1 week and replace 2"]);
    // The earlier read, asked before week 1 was marked, lands after: it is not taken, so nothing is taken away.
    await land(renderer, 0);
    assert.match(textOf(rowOne(renderer).said).replace(/\s+/g, " ").trim(), asked);
    assert.deepEqual([mainPress(renderer).props.disabled, textOf(mainPress(renderer)).trim()], [false, "Fill 1 week and replace 2"]);
    holding = false;
    mainPress(renderer).props.onClick();
    await renderer.settle();
    assert.deepEqual(requests.find((request) => request.method === "PUT")?.body.replace.map((each) => each.weekNumber), [1, 2]);
    assert.deepEqual(historyOf("w01").map((record) => record.kind), ["found", "copied"], "week 1 replaced, with the yes the press carried");
    assert.deepEqual(historyOf("w02").map((record) => record.kind).at(-1), "copied", "week 2 replaced");
  });

  test("a ready week marked Replace says before the press that participants read the new version at once, and the head says only the weeks it fills arrive as drafts", async () => {
    world.db.poke(spring("w01"), { published: true, ready: true });
    const renderer = await opened();
    const head = renderer.elements().find((el) => el.type === "p" && textOf(el).startsWith("Fills the empty weeks of "));
    assert.ok(head, "the head's line is drawn");
    assert.ok(textOf(head).endsWith(". Each week it fills arrives as a draft, to change as you like."), textOf(head));
    rowOne(renderer).replace.props.onChange();
    await renderer.settle();
    assert.equal(textOf(rowOne(renderer).said).trim(), REPLACE_WORDS.openNow(1));
  });
});
