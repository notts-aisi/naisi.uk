/**
 * "START FROM ANOTHER TERM" ON AN INTAKE'S WEEKS TAB: the empty weeks of an
 * intake's run filled from another term of the same course, or from a saved
 * set of it, each through the one save of a week.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the Weeks tab's (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI
 * Strategy programme names its run on a combined form, and has its own lead)
 * with the per-course term beside it (`termDoc` in
 * `tests/lib/perCourseTermWorld.mjs`): the AGI Strategy intake names the AGI
 * course's Spring run, with its own lead and reviewer, the term's other intake
 * has another lead, and the Spring run's one group has a facilitator and a
 * member placed in it. Here the Spring run's plan
 * has five weeks: week 1 is written the older way and holds something, week
 * 2 is a page holding only bookkeeping, week 3 has no page, week 4 has no page
 * but the group has its own copy of it, week 5 has no page. Autumn's run
 * gives a week for each: weeks 1, 2 and 4 written in sections, week 3 the
 * week in the guide's own shape (its own This week, a talk pointing at its
 * packs), weeks 5 and 6 written the older way. Week 1 of Spring holds, as an
 * exercise's id, an id Autumn's week 3 holds too.
 *
 * Held:
 *  1. PURE: which weeks fill, stay and are not copied, and why, over the
 *     tree's week fixtures (no page, bookkeeping only, a page with a title, a
 *     group's own copy, an older week, a week past the plan, a source week
 *     with nothing to copy); the copied ids kept, and given a new one only
 *     when missing, unusable, repeated or used by another week of the run,
 *     with what points at it following; the words of a list of weeks and of
 *     the history's line.
 *  2. THE ROUTE AS THE INTAKE'S LEAD AND AN ADMIN: the read writes nothing
 *     and says what would happen; the fill writes each empty week once, its
 *     blocks as the source's with their ids, unpublished, with one `copied`
 *     record (and the week as found first where there was a page), Start
 *     here only where the run has none, nothing beyond the run's weeks and
 *     the run's guide, and nobody emailed; a saved set fills the same way.
 *  3. REFUSED: everybody else before anything of the run is read (the lead
 *     of another course, the intake's reviewer, a facilitator, a member, and
 *     the rest), a view-as session first, a combined form's run for everybody,
 *     a source of another course; a week somebody else holds is not filled
 *     and the rest are.
 *  4. THE GUARD: every reader of a week's save kind that names `editor`
 *     names `copied` too (`tests/week-save-kind-readers.test.mjs` walks the
 *     tree; here, that the history reads a `copied` record as one).
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { glossaryDoc, startHereDoc } from "./lib/guideFixture.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { weekDoc } from "./lib/memberPagesWorld.mjs";
import { COURSE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorStartFrom");
const { world, call, courseRoute, loadTs } = w;
const R = {
  startFrom: await courseRoute("runs", "[runId]", "start-from"),
  history: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history"),
};
const startFrom = await loadTs(join("lib", "courses", "weekEdit", "startFrom.ts"));
const { saveMarkOf, settleCopiedIds } = await loadTs(join("lib", "courses", "weekEdit", "saveWeek.ts"));
const { COPIED_LINE, START_FROM_REFUSAL, START_FROM_WORDS, STAY_REASON, weekListWords } = await loadTs(join("lib", "courses", "weeksTab", "startFromWords.ts"));
const { afterFillLines, answered, choose, rowsOffered, sourceName, sourceNote, ticked } = await loadTs(join("lib", "courses", "weeksTab", "startFromDialog.ts"));
const { emptyWeekFields, normalizeCourseWeek } = await loadTs(join("lib", "firestore", "courses.ts"));
const { weekItems } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { readWeekSave } = await loadTs(join("lib", "courses", "weekEdit", "history.ts"));
const { guidePageMark } = await loadTs(join("lib", "courses", "guide", "pageSave.ts"));
const { runGuideFields } = await loadTs(join("lib", "courses", "guide", "model.ts"));

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-made-up-group__grp00019";
const SPRING_RUN = `courseRuns/${SPRING}`;
const spring = (weekId) => `${SPRING_RUN}/weeks/${weekId}`;
const autumn = (weekId) => `courseRuns/${RUN.agi}/weeks/${weekId}`;
const SAVED = "agi-strategy-a-set-for-the-tests__tpl00001";
const SAVED_LABEL = "A set kept for these tests";
/** The id Autumn's week 3 gives its first section, which Spring's week 1 holds too. */
const SHARED_ID = "pt-1";

/** Everybody refused, with what each is on the per-course term. */
const REFUSED = [
  ["nadia", 403, "the lead of the term's other intake"],
  ["claudia", 403, "the lead of an Autumn programme, on another run of the same course"],
  ["lloyd", 403, "the intake's reviewer"],
  ["fern", 403, "a facilitator of a group on the intake's run"],
  ["mo", 403, "a member placed in that group"],
  ["yusuf", 403, "SU-recognised committee, named on nothing of Spring's"],
  ["nico", 403, "committee the Students' Union does not recognise, named on nothing"],
  ["drew", 403, "a course drafter"],
  ["nobody", 403, "a member on nothing"],
  [null, 401, "somebody signed out"],
];

/** A week written in sections, numbered `n`. */
const sectioned = (n, over = {}) => ({ ...syntheticWeekDoc({ weekNumber: n, title: `A sectioned week ${n}`, summary: `Sections for week ${n}.`, blocks: sectionedWeekBlocks() }), ...over });

/** Autumn's world as the Weeks tab's suites have it, and the per-course term beside it, as the module comment says. */
function startFromSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Another course's term", status: "draft" });
  seed[SPRING_RUN] = {
    ...seed[SPRING_RUN],
    weekPlan: [1, 2, 3, 4, 5].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
    // The term's own Glossary, which a start from another term never replaces.
    glossary: { ...glossaryDoc(), title: "The Spring term's own glossary" },
  };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "The other intake's lead"));
  seed["users/fern"] = account("fern", "A made-up facilitator");
  seed["users/mo"] = account("mo", "A made-up member");
  seed["users/nico"] = account("nico", "A made-up committee member", "committee", false);
  seed[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "A made-up group",
    facilitatorUids: ["fern"],
    session: { weekday: 3, startTimeLocal: "19:15", durationMinutes: 75, location: "A made-up room", meetingUrl: null, notes: "" },
  });
  seed[`courseEnrolments/${SPRING}__mo`] = {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "mo",
    groupId: SPRING_GROUP,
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
  // Spring: week 1 has something (and an id Autumn's week 3 holds), week 2 only bookkeeping, week 4 a group's own copy.
  seed[spring("w01")] = { ...weekDoc(1, false), exercises: [{ id: SHARED_ID, prompt: "What is week 1 about?", responseType: "text", required: false, maxLength: 2000, peerVisible: false }] };
  seed[spring("w02")] = { weekNumber: 2, title: "", summary: "", blocks: [], published: false, updatedAt: NOW, updatedByUid: "zach" };
  seed[`courseGroups/${SPRING_GROUP}/weeks/w04`] = { ...weekDoc(4, false), title: "The group's own week 4" };
  // Autumn: weeks 1, 2 and 4 in sections, week 3 in the guide's own shape (the seed's), weeks 5 and 6 the older way.
  seed[autumn("w01")] = sectioned(1);
  seed[autumn("w02")] = sectioned(2);
  seed[autumn("w04")] = sectioned(4);
  seed[`courseRuns/${RUN.agi}`] = { ...seed[`courseRuns/${RUN.agi}`], startHere: startHereDoc(), glossary: glossaryDoc() };
  return seed;
}

/** A saved set of the AGI course, holding week 3 in sections. */
function savedSetSeed(courseId = COURSE.agi) {
  return {
    [`courseTemplates/${SAVED}`]: {
      courseId,
      courseTitle: "AGI Strategy Fellowship",
      label: SAVED_LABEL,
      sourceRunId: RUN.agi,
      sourceGroupId: null,
      savedAt: new Date("2026-11-03T08:20:00Z"),
      savedByUid: "zach",
      savedByName: "An admin",
      weekCount: 1,
      retrospective: null,
    },
    [`courseTemplates/${SAVED}/weeks/w03`]: sectioned(3, { title: "A saved week three" }),
  };
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(startFromSeed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const ask = (who, handler, params, { body, viewAs = false } = {}) => call(who, handler, params, { body, course: true, viewAs });
const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
/** Every document but the Spring run's weeks and what sits under them: what a fill leaves alone, beside the run's guide. */
const beyondSpringWeeks = () =>
  JSON.stringify(
    world.db
      .paths()
      .filter((path) => !path.startsWith(`${SPRING_RUN}/weeks/`) && path !== SPRING_RUN)
      .sort()
      .map((path) => [path, world.db.read(path)]),
  );
const historyOf = (weekId) =>
  world.db
    .paths()
    .filter((path) => path.startsWith(`${spring(weekId)}/history/`))
    .sort()
    .map((path) => world.db.read(path));
const idsOf = (blocks) => weekItems(blocks).map((item) => item.id);
const AUTUMN_TERM = () => ({ kind: "term", id: RUN.agi });

// ---------------------------------------------------------------------------

describe("1. pure: what fills, what stays, what is not copied, and the ids", () => {
  const plan = (sourceWeeks, target = {}, { taught = [1, 2, 3, 4, 5], copies = [] } = {}) =>
    startFrom.planStartFrom({
      sourceWeeks: Object.entries(sourceWeeks).map(([id, data]) => ({ id, data })),
      taught: new Set(taught),
      targetWeeks: new Map(Object.entries(target)),
      groupCopies: new Set(copies),
    });

  test("an empty week fills: no page, or a page holding only bookkeeping", () => {
    const got = plan({ w01: sectioned(1), w02: sectioned(2) }, { w02: { weekNumber: 2, title: "", blocks: [], published: false, updatedAt: NOW, updatedByUid: "zach" } });
    assert.deepEqual(
      got.fills.map((fill) => [fill.weekNumber, fill.weekId, fill.week.title]),
      [
        [1, "w01", "A sectioned week 1"],
        [2, "w02", "A sectioned week 2"],
      ],
    );
    assert.deepEqual([got.stays, got.older, got.pastPlan], [[], [], []]);
  });

  test("a week with anything in it, or a group's own copy, stays as it is, with the source week it would be replaced from and why", () => {
    const got = plan(
      { w01: sectioned(1), w02: sectioned(2), w03: sectioned(3), w04: sectioned(4) },
      { w01: { weekNumber: 1, title: "A title and nothing else" }, w02: { weekNumber: 2, ownerUid: "tess" }, w03: { weekNumber: 3, published: true } },
      { copies: ["w04"] },
    );
    assert.deepEqual(got.fills, []);
    assert.deepEqual(
      got.stays.map((week) => [week.weekNumber, week.weekId, week.source?.title ?? null, week.reason]),
      [
        [1, "w01", "A sectioned week 1", "hasSomething"],
        [2, "w02", "A sectioned week 2", "hasSomething"],
        [3, "w03", "A sectioned week 3", "hasSomething"],
        [4, "w04", "A sectioned week 4", "groupCopy"],
      ],
    );
    // The source week whole, as a fill carries its week, for a replace to be built from.
    assert.deepEqual(got.stays[0].source, normalizeCourseWeek("w01", sectioned(1)));
    // As the read answers it: the source week by its number and title, and why in the step's own words.
    assert.deepEqual(startFrom.stayAnswer(got.stays[3]), { weekNumber: 4, source: { weekNumber: 4, title: "A sectioned week 4" }, why: STAY_REASON.groupCopy });
    assert.deepEqual(startFrom.stayAnswer(got.stays[0]).why, STAY_REASON.hasSomething);
  });

  test("a week with something in it that the source has no week in blocks for stays too, its source week null", () => {
    const got = plan(
      { w01: weekDoc(1, true), w03: sectioned(3) },
      { w01: { weekNumber: 1, title: "Kept as it is" }, w02: { weekNumber: 2, title: "Kept too" }, w03: { weekNumber: 3, ownerUid: "tess" } },
      { taught: [1, 2, 3, 4] },
    );
    assert.deepEqual(
      got.stays.map((week) => [week.weekNumber, week.source?.title ?? null, week.reason]),
      [
        [1, null, "hasSomething"],
        [2, null, "hasSomething"],
        [3, "A sectioned week 3", "hasSomething"],
      ],
      "week 1's source is written the older way, so nothing would replace it; the source has no week 2; week 4 is empty and stays out",
    );
    assert.deepEqual(got.older, [1]);
    assert.deepEqual(startFrom.stayAnswer(got.stays[1]), { weekNumber: 2, source: null, why: STAY_REASON.hasSomething });
    // CHANGED ON PURPOSE: the dialog offers keep or replace only for the weeks the source has a week for (it named them in one line).
    assert.deepEqual(
      rowsOffered(got.stays.map(startFrom.stayAnswer)).map((week) => week.weekNumber),
      [3],
    );
  });

  test("a source week written the older way is not copied, nor one past the plan, and one with nothing to copy is not listed", () => {
    const got = plan(
      {
        w01: weekDoc(1, true),
        w02: { weekNumber: 2, title: "", summary: "", blocks: [], published: true, ownerUid: "tess" },
        w03: sectioned(3),
        w06: sectioned(6),
        w07: weekDoc(7, true),
        notAWeek: sectioned(1),
      },
      {},
      { taught: [1, 2, 3] },
    );
    assert.deepEqual(got.older, [1]);
    assert.deepEqual(got.pastPlan, [6, 7], "past the plan is said first, whichever way the week is written");
    assert.deepEqual(
      got.fills.map((fill) => fill.weekNumber),
      [3],
    );
    assert.deepEqual(got.stays, []);
  });

  test("the copied ids are kept, and given a new one only when missing, unusable, repeated or used by another week of the run", () => {
    const blocks = structuredClone(syntheticWeekDoc().blocks);
    const kept = settleCopiedIds(blocks, new Set(["w1r1", "x1"]));
    assert.deepEqual(kept.reminted, []);
    assert.deepEqual(kept.blocks, blocks, "nothing changed");

    let n = 0;
    const mint = (prefix) => `${prefix}-made${(n += 1)}`;
    const sent = structuredClone(blocks);
    const parts = sent.filter((block) => block.type === "part");
    parts[1].id = "pt 2 has a space";
    delete parts[2].id;
    parts[3].id = "pt-5";
    const settled = settleCopiedIds(sent, new Set([SHARED_ID]), mint);
    assert.deepEqual(
      settled.reminted.map((entry) => [entry.from, entry.why, entry.kind]),
      [
        [SHARED_ID, "otherWeek", "block:part"],
        ["pt 2 has a space", "unusable", "block:part"],
        [null, "none", "block:part"],
        ["pt-5", "repeated", "block:part"],
      ],
    );
    const settledParts = settled.blocks.filter((block) => block.type === "part");
    assert.equal(settledParts[0].id, "pt-made1");
    assert.equal(settledParts[3].id, "pt-5", "the first of a repeated id keeps it");
    assert.equal(settledParts[4].id, "pt-made4", "the second is given a new one");
    // This week's row that covered the shared section follows it to its new id; the other two name what the source named.
    const thisWeek = settled.blocks.find((block) => block.type === "thisWeek");
    assert.deepEqual(thisWeek.rows[0].covers, ["pt-made1", "pt-2", "pt-3"]);
    // Every id the copy keeps is one the source gave.
    const sourceIds = new Set(idsOf(normalizeCourseWeek("w03", syntheticWeekDoc()).blocks));
    for (const id of idsOf(normalizeCourseWeek("w03", { ...syntheticWeekDoc(), blocks: settled.blocks }).blocks)) {
      assert.ok(sourceIds.has(id) || id.includes("-made"), id);
    }
  });

  test("the words of a list of weeks, of the dialog and of the history's line", () => {
    assert.equal(weekListWords([4, 5, 6, 7]), "4 to 7");
    assert.equal(weekListWords([2, 1]), "1 and 2");
    assert.equal(weekListWords([1, 2, 3, 5]), "1 to 3 and 5");
    assert.equal(weekListWords([1, 3, 5]), "1, 3 and 5");
    assert.equal(START_FROM_WORDS.willFill([4]), "Week 4 is empty and will be filled.");
    assert.equal(START_FROM_WORDS.willFill([2, 3]), "Weeks 2 and 3 are empty and will be filled.");
    assert.equal(START_FROM_WORDS.fill(1), "Fill 1 week");
    assert.equal(START_FROM_WORDS.fill(7), "Fill 7 weeks");
    assert.equal(START_FROM_WORDS.earlierTerm(9), "An earlier term. 9 weeks.");
    assert.equal(START_FROM_WORDS.forParticipants([2, 3]), "For participants: weeks 2 and 3");
    assert.equal(COPIED_LINE.fromTerm("A term", 4), "Started from A term’s week 4.");
    assert.equal(COPIED_LINE.fromSaved("A set", 4), "Started from the saved set A set, week 4.");
    assert.equal(START_FROM_WORDS.termWeeks(1), "1 week.");
    assert.equal(START_FROM_WORDS.savedLabel("A set", "Fri 4 Jun"), "A set, saved Fri 4 Jun");
    assert.equal(START_FROM_WORDS.guideCame(true, true), "Start here and the Glossary came across.");
    assert.equal(START_FROM_WORDS.guideCame(true, false), "Start here came across.");
    assert.equal(START_FROM_WORDS.guideCame(false, true), "The Glossary came across.");
    for (const words of [...Object.values(START_FROM_WORDS), ...Object.values(STAY_REASON), ...Object.values(START_FROM_REFUSAL)]) {
      const said = typeof words === "function" ? words.length === 1 ? words([1, 2]) : words(true, false) : words;
      assert.doesNotMatch(String(said), /[–—]|\b(run|round|form|programme|collate)\b/i, String(said));
    }
  });

  test("a choice card's name and line: an earlier term only when it is one, a saved set with the day it was saved", () => {
    assert.equal(sourceNote({ kind: "term", weeks: 3, earlier: true }), "An earlier term. 3 weeks.");
    assert.equal(sourceNote({ kind: "term", weeks: 3, earlier: false }), "3 weeks.", "a later term, or one with no start day: the count alone");
    assert.equal(sourceNote({ kind: "saved", by: "A made-up saver" }), "A saved set, by A made-up saver.");
    assert.equal(sourceName({ kind: "saved", label: "A set", savedOn: "Fri 4 Jun" }), "A set, saved Fri 4 Jun");
    assert.equal(sourceName({ kind: "saved", label: "A set", savedOn: null }), "A set", "no day stored: the label alone");
    assert.equal(sourceName({ kind: "term", label: "A term (2030/31)" }), "A term (2030/31)");
    assert.equal(startFrom.startsBefore("2030-01-07", "2030-09-30"), true);
    assert.equal(startFrom.startsBefore("2030-09-30", "2030-09-30"), false, "the same day is not earlier");
    assert.equal(startFrom.startsBefore("", "2030-09-30"), false, "with no start day it is never said to be earlier");
    assert.equal(startFrom.startsBefore("2030-01-07", ""), false);
  });

  test("the dialog: after a failed read of a newly chosen source, the choice goes back to the source last read", () => {
    const A = { kind: "term", id: "a-made-up-term__run00001" };
    const B = { kind: "saved", id: "a-made-up-set__tpl00001" };
    const C = { kind: "term", id: "another-made-up-term__run00002" };
    // The first read, of the first offered.
    let state = choose({ asked: null, read: null }, null);
    assert.equal(ticked(state), null);
    state = answered(state, { ok: true, read: { source: A } });
    assert.deepEqual(ticked(state), A);
    // B chosen: ticked at once while its read is on its way; Fill would still send what was last read.
    state = choose(state, B);
    assert.deepEqual(ticked(state), B);
    assert.deepEqual(state.read.source, A);
    // B's read fails: the card ticked goes back to A, which is what Fill sends.
    state = answered(state, { ok: false });
    assert.deepEqual(ticked(state), A);
    assert.deepEqual(state.read.source, A);
    // C chosen and read: C is ticked and sent.
    state = answered(choose(state, C), { ok: true, read: { source: C } });
    assert.deepEqual([ticked(state), state.read.source], [C, C]);
  });

  test("the line after a fill: Start here and the Glossary are said only when they came", () => {
    assert.deepEqual(afterFillLines({ filled: [], notFilled: [{ weekNumber: 3, why: "a made-up reason." }], guide: [] }), ["Filled 0 weeks.", "Week 3 wasn’t filled: a made-up reason."]);
    assert.deepEqual(afterFillLines({ filled: [2], notFilled: [], guide: ["startHere"] }), ["Filled 1 week.", "Start here came across."]);
    assert.deepEqual(afterFillLines({ filled: [2, 3], notFilled: [], guide: ["startHere", "glossary"] }), ["Filled 2 weeks.", "Start here and the Glossary came across."]);
  });
});

// ---------------------------------------------------------------------------

describe("2. the route, as the intake's lead and an admin", () => {
  test("the read says what would happen and writes nothing", async () => {
    world.db.seed(`courseTemplates/${SAVED}`, savedSetSeed()[`courseTemplates/${SAVED}`]);
    world.db.seed(`courseTemplates/${SAVED}/weeks/w03`, savedSetSeed()[`courseTemplates/${SAVED}/weeks/w03`]);
    const before = everything();
    const read = await ask("tess", R.startFrom.POST, { runId: SPRING }, { body: {} });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.term, termDoc().label);
    // The earlier term first, then the saved set.
    assert.deepEqual(
      read.body.sources.map((source) => [source.kind, source.id]),
      [
        ["term", RUN.agi],
        ["saved", SAVED],
      ],
    );
    assert.equal(read.body.sources[0].weeks, 6);
    assert.equal(read.body.sources[0].earlier, true, "Autumn starts before Spring");
    assert.equal(read.body.sources[1].by, world.db.read("users/zach").displayName, "who saved it, by their account's name, as staff are shown names");
    assert.match(read.body.sources[1].savedOn, /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/, "the day it was saved, in the house's short form");
    assert.deepEqual(Object.keys(read.body.sources[0]).sort(), ["earlier", "id", "kind", "label", "weeks"]);
    assert.deepEqual(Object.keys(read.body.sources[1]).sort(), ["by", "id", "kind", "label", "savedOn"]);
    assert.deepEqual(read.body.source, AUTUMN_TERM(), "the first offered is read when none is chosen");
    assert.deepEqual(
      [read.body.fills, read.body.stays.map((week) => week.weekNumber), read.body.older, read.body.pastPlan, read.body.refused, read.body.guide],
      [[2, 3], [1, 4], [5], [6], [], ["startHere"]],
    );
    // Each week that stays with the source week it would be replaced from, and why; CHANGED ON PURPOSE: with what its keep or
    // replace row draws (this term's own title, what is in it, a group's own copy, whether participants can open it) and its mark.
    const w01 = normalizeCourseWeek("w01", world.db.read(spring("w01")));
    const markOfW01 = saveMarkOf({ title: w01.title, summary: w01.summary, blocks: [] });
    const markOfNoPage = saveMarkOf({ title: "", summary: "", blocks: normalizeCourseWeek("w04", emptyWeekFields(4)).blocks ?? [] });
    const row = (over) => ({ title: "", contents: null, groupLine: null, open: false, replace: null, ...over });
    assert.deepEqual(read.body.stays, [
      row({ weekNumber: 1, source: { weekNumber: 1, title: "A sectioned week 1" }, why: STAY_REASON.hasSomething, title: w01.title, mark: markOfW01 }),
      row({
        weekNumber: 4,
        source: { weekNumber: 4, title: "A sectioned week 4" },
        why: STAY_REASON.groupCopy,
        contents: "Nothing in it",
        groupLine: "A made-up group reads its own copy of week 4, which this doesn’t change.",
        mark: markOfNoPage,
      }),
    ]);
    // CHANGED ON PURPOSE: the course pages offered as keep or replace: Spring's own Glossary, which Autumn has too, offered to
    // the intake's lead as to an admin, with the mark of the page as stored.
    assert.deepEqual(read.body.pages, [{ page: "glossary", mark: guidePageMark(runGuideFields(world.db.read(SPRING_RUN)).glossary) }]);
    assert.deepEqual(Object.keys(read.body).sort(), ["fills", "guide", "older", "pages", "pastPlan", "refused", "source", "sources", "stays", "term"]);
    const saved = await ask("tess", R.startFrom.POST, { runId: SPRING }, { body: { source: { kind: "saved", id: SAVED } } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    // The set has weeks 3 alone: Spring's weeks 1 and 4 stay, with no source week to be replaced from.
    assert.deepEqual(
      [saved.body.fills, saved.body.stays.map(({ weekNumber, source, why }) => ({ weekNumber, source, why })), saved.body.guide],
      [[3], [
        { weekNumber: 1, source: null, why: STAY_REASON.hasSomething },
        { weekNumber: 4, source: null, why: STAY_REASON.groupCopy },
      ], []],
    );
    assert.equal(everything(), before, "a read writes nothing");
  });

  test("the terms offered: another of the course's runs that holds a week with something in it, counted by those weeks, earlier only when it is", async () => {
    const LATER = "agi-strategy-a-later-made-up-term__run00771";
    const UNDATED = "agi-strategy-an-undated-made-up-term__run00772";
    const PAGES_ONLY = "agi-strategy-only-empty-made-up-pages__run00773";
    const bookkeeping = (n) => ({ weekNumber: n, title: "", summary: "", blocks: [], published: false, updatedAt: NOW, updatedByUid: "zach" });
    world.db.seed(`courseRuns/${LATER}`, runDoc({ label: "A later made-up term", academicYear: "", startDate: "2031-05-05" }));
    world.db.seed(`courseRuns/${LATER}/weeks/w01`, bookkeeping(1));
    world.db.seed(`courseRuns/${LATER}/weeks/w02`, sectioned(2));
    world.db.seed(`courseRuns/${UNDATED}`, runDoc({ label: "An undated made-up term", academicYear: "", startDate: "" }));
    world.db.seed(`courseRuns/${UNDATED}/weeks/w03`, sectioned(3));
    world.db.seed(`courseRuns/${PAGES_ONLY}`, runDoc({ label: "Made-up empty pages", academicYear: "", startDate: "2030-01-07" }));
    world.db.seed(`courseRuns/${PAGES_ONLY}/weeks/w01`, bookkeeping(1));
    world.db.seed(`courseRuns/${PAGES_ONLY}/weeks/w02`, { weekNumber: 2, published: true, ownerUid: "tess" });
    const read = await ask("tess", R.startFrom.POST, { runId: SPRING }, { body: {} });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    const terms = read.body.sources.filter((source) => source.kind === "term");
    assert.deepEqual(
      terms.map((term) => [term.id, term.weeks, term.earlier]),
      [
        [LATER, 1, false],
        [RUN.agi, 6, true],
        [UNDATED, 1, false],
      ],
      "newest start first; a week page holding nothing is not counted, and a term with none that holds something is not offered",
    );
    assert.deepEqual(
      terms.map((term) => sourceNote(term)),
      ["1 week.", "An earlier term. 6 weeks.", "1 week."],
    );
  });

  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} fills each empty week once, as a save, and nothing else`, async () => {
      const outside = beyondSpringWeeks();
      const w01 = JSON.stringify(world.db.read(spring("w01")));
      const filled = await ask(who, R.startFrom.PUT, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
      assert.equal(filled.status, 200, JSON.stringify(filled.body));
      assert.deepEqual(filled.body.filled, [2, 3]);
      assert.deepEqual(filled.body.notFilled, []);
      assert.deepEqual(filled.body.guide, ["startHere"]);
      assert.deepEqual(afterFillLines(filled.body), ["Filled 2 weeks.", "Start here came across."], "the line afterwards says Start here came");
      // CHANGED ON PURPOSE: the press also answers what it replaced, of weeks and course pages; nothing was marked Replace here.
      assert.deepEqual(Object.keys(filled.body).sort(), ["filled", "guide", "notFilled", "notReplaced", "pages", "pagesNotReplaced", "reminted", "replaced"]);
      assert.deepEqual([filled.body.replaced, filled.body.notReplaced, filled.body.pages, filled.body.pagesNotReplaced], [[], [], [], []]);
      // The one id Spring's week 1 holds is given a new one, and said; every other id is the source's.
      assert.deepEqual(
        filled.body.reminted.map((entry) => [entry.weekNumber, entry.from, entry.why]),
        [[3, SHARED_ID, "otherWeek"]],
      );
      const fresh = filled.body.reminted[0].to;

      const termName = world.db.read(`courseRuns/${RUN.agi}`).label;
      for (const n of [2, 3]) {
        const stored = world.db.read(spring(`w0${n}`));
        const source = normalizeCourseWeek(`w0${n}`, world.db.read(autumn(`w0${n}`)));
        assert.equal(stored.title, source.title);
        assert.equal(stored.summary, source.summary);
        assert.equal(stored.published, false, "a filled week is not published");
        assert.notEqual(stored.ready, true, "nor ready");
        assert.equal(stored.updatedByUid, who);
        const want = idsOf(source.blocks).map((id) => (id === SHARED_ID ? fresh : id));
        assert.deepEqual(idsOf(normalizeCourseWeek(`w0${n}`, stored).blocks), want, `week ${n}'s ids are the source's`);
        // And the week itself is the source's as it stands: nothing settled again, a This week of its author's own kept.
        const back = JSON.parse(JSON.stringify(normalizeCourseWeek(`w0${n}`, stored).blocks).split(JSON.stringify(fresh)).join(JSON.stringify(SHARED_ID)));
        assert.deepEqual(back, source.blocks, `week ${n} is the source's week`);
        const records = historyOf(`w0${n}`);
        const copied = records.filter((record) => record.kind === "copied");
        assert.equal(copied.length, 1, `week ${n}: one copied record`);
        assert.equal(copied[0].byUid, who);
        assert.equal(copied[0].summary, COPIED_LINE.fromTerm(termName, n));
        assert.equal(readWeekSave("s", copied[0]).kind, "copied", "the history reads a copied record as one");
        // Week 2 had a page, so the week as found is kept first; week 3 had none.
        assert.deepEqual(
          records.map((record) => record.kind),
          n === 2 ? ["found", "copied"] : ["copied"],
        );
      }
      // This week's row that covered the shared section follows it.
      const thisWeek = world.db.read(spring("w03")).blocks.find((block) => block.type === "thisWeek");
      assert.equal(thisWeek.rows[0].covers[0], fresh);
      // Weeks that stay are as they were; nothing else of the course changed but Spring's Start here.
      assert.equal(JSON.stringify(world.db.read(spring("w01"))), w01);
      assert.equal(world.db.read(spring("w04")), undefined);
      assert.equal(world.db.read(spring("w05")), undefined);
      assert.deepEqual(world.db.read(SPRING_RUN).startHere, startHereDoc());
      assert.equal(world.db.read(SPRING_RUN).glossary.title, "The Spring term's own glossary", "the term's own Glossary is kept");
      assert.equal(beyondSpringWeeks(), outside);
      assert.equal(world.mail.length, 0, "nobody is emailed");

      // Read again, nothing is left to fill, and the History page lists the record.
      const again = await ask(who, R.startFrom.POST, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
      assert.deepEqual([again.body.fills, again.body.stays.map((week) => week.weekNumber), again.body.guide], [[], [1, 2, 3, 4], []]);
      const listed = await ask(who, R.history.GET, { runId: SPRING, weekId: "w03" });
      assert.equal(listed.status, 200, JSON.stringify(listed.body));
      assert.ok(JSON.stringify(listed.body).includes(COPIED_LINE.fromTerm(termName, 3)), JSON.stringify(listed.body));
    });
  }

  test("a saved set fills the same way, with its own line", async () => {
    for (const [path, data] of Object.entries(savedSetSeed())) world.db.seed(path, data);
    const filled = await ask("tess", R.startFrom.PUT, { runId: SPRING }, { body: { source: { kind: "saved", id: SAVED } } });
    assert.equal(filled.status, 200, JSON.stringify(filled.body));
    assert.deepEqual(filled.body.filled, [3]);
    assert.deepEqual(filled.body.guide, []);
    assert.equal(world.db.read(spring("w03")).title, "A saved week three");
    assert.deepEqual(
      historyOf("w03").map((record) => [record.kind, record.summary]),
      [["copied", COPIED_LINE.fromSaved(SAVED_LABEL, 3)]],
    );
    assert.equal(world.db.read(spring("w02")).title, "", "the set has no week 2, so week 2 is left");
  });
});

// ---------------------------------------------------------------------------

describe("3. refused", () => {
  for (const [who, status, what] of REFUSED) {
    test(`${what}: refused before anything of the run is read, and nothing is written`, async () => {
      const before = everything();
      for (const handler of [R.startFrom.POST, R.startFrom.PUT]) {
        const answer = await ask(who, handler, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
        assert.equal(answer.status, status, `${handler.name}: ${JSON.stringify(answer.body)}`);
        assert.deepEqual(Object.keys(answer.body), ["error"]);
      }
      assert.equal(everything(), before);
    });
  }

  test("a view-as session is refused first, the intake's lead's and an admin's alike", async () => {
    const before = everything();
    for (const who of ["zach", "tess"]) {
      for (const handler of [R.startFrom.POST, R.startFrom.PUT]) {
        const answer = await ask(who, handler, { runId: SPRING }, { body: { source: AUTUMN_TERM() }, viewAs: true });
        assert.equal(answer.status, 403, `${who} ${handler.name}`);
      }
    }
    assert.equal(everything(), before);
  });

  test("a combined form's run is refused for everybody, its own lead and an admin included, and nothing is written", async () => {
    const before = everything();
    for (const who of ["claudia", "zach", "tess"]) {
      for (const handler of [R.startFrom.POST, R.startFrom.PUT]) {
        const answer = await ask(who, handler, { runId: RUN.agi }, { body: { source: { kind: "term", id: SPRING } } });
        assert.equal(answer.status, 403, `${who} ${handler.name}: ${JSON.stringify(answer.body)}`);
        assert.deepEqual(answer.body, { error: "Forbidden" });
      }
    }
    assert.equal(everything(), before);
  });

  test("a source of another course and a source that is not there are refused alike, this term itself too, and nothing is written", async () => {
    for (const [path, data] of Object.entries(savedSetSeed(COURSE_TWO))) world.db.seed(path, data);
    // A term of this course being deleted is said as gone: it is this course's, so nothing is learnt of another's.
    const GOING = "agi-strategy-a-made-up-term-going__run00774";
    world.db.seed(`courseRuns/${GOING}`, runDoc({ label: "A made-up term going", destroying: true }));
    const before = everything();
    for (const [source, status, words] of [
      [{ kind: "term", id: RUN.tais }, 400, START_FROM_REFUSAL.otherCourse],
      [{ kind: "saved", id: SAVED }, 400, START_FROM_REFUSAL.otherCourse],
      // Not there: answered exactly as another course's, so a lead cannot tell whether an id exists.
      [{ kind: "term", id: "agi-strategy-not-a-term__run09999" }, 400, START_FROM_REFUSAL.otherCourse],
      [{ kind: "saved", id: "agi-strategy-not-a-set__tpl09999" }, 400, START_FROM_REFUSAL.otherCourse],
      [{ kind: "term", id: GOING }, 404, START_FROM_REFUSAL.termGone],
      [{ kind: "term", id: SPRING }, 400, START_FROM_REFUSAL.sameTerm],
      [{ kind: "week", id: RUN.agi }, 400, START_FROM_REFUSAL.body],
    ]) {
      for (const handler of [R.startFrom.POST, R.startFrom.PUT]) {
        const answer = await ask("tess", handler, { runId: SPRING }, { body: { source } });
        assert.equal(answer.status, status, `${JSON.stringify(source)} ${handler.name}: ${JSON.stringify(answer.body)}`);
        assert.deepEqual(answer.body, { error: words });
      }
    }
    const none = await ask("tess", R.startFrom.PUT, { runId: SPRING }, { body: {} });
    assert.deepEqual([none.status, none.body], [400, { error: START_FROM_REFUSAL.body }], "a fill always names its source");
    assert.equal(everything(), before);
  });

  test("a week somebody else holds is said before the press, not counted, and not filled, in the lock's own words, and the rest are", async () => {
    // The admin has week 3 open in the editor, kept alive just now.
    world.db.seed(`${spring("w03")}/editLock/current`, { holderUid: "zach", since: NOW, keptAt: NOW });
    const before = everything();
    const read = await ask("tess", R.startFrom.POST, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.deepEqual(read.body.fills, [2], "the count before the press is the count the press can fill");
    assert.deepEqual(
      read.body.refused.map((week) => week.weekNumber),
      [3],
    );
    assert.ok(read.body.refused[0].why.includes(world.db.read("users/zach").displayName.split(" ")[0]), read.body.refused[0].why);
    assert.equal(START_FROM_WORDS.fill(read.body.fills.length), "Fill 1 week");
    assert.equal(everything(), before, "the read writes nothing, the lock included");
    // The admin's own hold is no hold against the admin.
    const own = await ask("zach", R.startFrom.POST, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
    assert.deepEqual([own.body.fills, own.body.refused], [[2, 3], []]);
    const filled = await ask("tess", R.startFrom.PUT, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
    assert.equal(filled.status, 200, JSON.stringify(filled.body));
    assert.deepEqual(filled.body.filled, [2]);
    assert.deepEqual(
      filled.body.notFilled.map((week) => week.weekNumber),
      [3],
    );
    assert.ok(filled.body.notFilled[0].why.includes(world.db.read("users/zach").displayName.split(" ")[0]), filled.body.notFilled[0].why);
    assert.equal(world.db.read(spring("w03")), undefined, "the held week is not written");
    assert.deepEqual(historyOf("w03"), []);
    assert.equal(historyOf("w02").filter((record) => record.kind === "copied").length, 1);
  });

  test("a press that fills no week writes neither Start here nor the Glossary, and the line says nothing of them", async () => {
    // Both empty weeks are open in the editor elsewhere: the read offers neither the weeks nor Start here.
    for (const weekId of ["w02", "w03"]) world.db.seed(`${spring(weekId)}/editLock/current`, { holderUid: "zach", since: NOW, keptAt: NOW });
    const read = await ask("tess", R.startFrom.POST, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
    assert.deepEqual([read.body.fills, read.body.guide], [[], []], "with no week to fill, Start here is not offered");
    // The press anyway (the dialog keeps it off): no week is filled, so nothing of the guide is written.
    const filled = await ask("tess", R.startFrom.PUT, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
    assert.equal(filled.status, 200, JSON.stringify(filled.body));
    assert.deepEqual([filled.body.filled, filled.body.guide], [[], []]);
    assert.deepEqual(
      filled.body.notFilled.map((week) => week.weekNumber),
      [2, 3],
    );
    assert.equal(world.db.read(SPRING_RUN).startHere, undefined, "Start here is not written");
    assert.equal(world.db.read(SPRING_RUN).glossary.title, "The Spring term's own glossary");
    const lines = afterFillLines(filled.body);
    assert.equal(lines[0], "Filled 0 weeks.");
    assert.ok(!lines.some((line) => /Start here|Glossary/.test(line)), JSON.stringify(lines));
  });

  test("an empty week whose source week the Save would not store is said before the press as not to be filled, and is not filled by it", async () => {
    // Autumn's week 2 holds facilitator material: a section headed as an answer key, which no Save stores in a week.
    const week = sectioned(2);
    const first = week.blocks.find((block) => block.type === "part");
    first.title = "An answer key for the made-up check";
    world.db.seed(autumn("w02"), week);
    const w02 = JSON.stringify(world.db.read(spring("w02")));
    const read = await ask("tess", R.startFrom.POST, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.deepEqual(read.body.fills, [3]);
    assert.deepEqual(
      read.body.refused.map((each) => each.weekNumber),
      [2],
    );
    assert.match(read.body.refused[0].why, /Facilitator material never goes in a week/);
    assert.match(START_FROM_WORDS.wontFill(2, read.body.refused[0].why), /^Week 2 won’t be filled: /);
    const filled = await ask("tess", R.startFrom.PUT, { runId: SPRING }, { body: { source: AUTUMN_TERM() } });
    assert.equal(filled.status, 200, JSON.stringify(filled.body));
    assert.deepEqual(filled.body.filled, [3]);
    assert.deepEqual(filled.body.notFilled, read.body.refused, "the press refuses it with the same sentence");
    assert.equal(JSON.stringify(world.db.read(spring("w02"))), w02, "week 2 is as it was");
    assert.deepEqual(historyOf("w02"), []);
  });

  test("a week that has something put in it after the read is left, and said", async () => {
    const read = await startFrom.readStartFrom(world.courseDb, w.sessionOf("tess"), SPRING, AUTUMN_TERM());
    assert.ok(!("status" in read), JSON.stringify(read));
    world.db.seed(spring("w03"), { weekNumber: 3, title: "Typed meanwhile" });
    const out = await startFrom.fillFromSource(world.courseDb, w.sessionOf("tess"), read, NOW);
    assert.deepEqual(out.filled, [2]);
    assert.deepEqual(out.notFilled, [{ weekNumber: 3, why: START_FROM_REFUSAL.notEmptyNow }]);
    assert.equal(world.db.read(spring("w03")).title, "Typed meanwhile");
    assert.deepEqual(historyOf("w03"), []);
  });
});
