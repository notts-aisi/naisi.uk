/**
 * Saving a week from the week editor, whole, in place:
 * `PUT /api/courses/runs/[runId]/weeks/[weekId]/save`, driven as every kind
 * of caller on AGI Strategy's run (`tests/lib/memberPagesWorld.mjs`), with
 * week 3 written as blocks (`tests/lib/weekBlocksFixture.mjs`) and people's
 * work on it: Chloe's tick on Part 1's first source and Chloe's reflection,
 * Farah's written answer, sent, and Kofi's pick in Part 5's Choose one. Week
 * 4 is a week in sections whose tasks Kofi has finished one of; week 5 is
 * written as blocks and published to nobody.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *  1. Who: an admin and the programme's lead, the lead answered as the
 *     admin; everybody else refused before anything of the run is read; a
 *     view-as session refused first; a week somebody else holds refused
 *     with their name.
 *  2. A Save lands at once, on a week nobody can open and on a ready week
 *     people have used alike, with one record in the history, kind `editor`,
 *     which the History page lists, compare reads and restore brings back
 *     the week before.
 *  3. A Save from a week that changed since it was opened (its blocks, its
 *     title or its summary) is refused, saying who changed it and when, and
 *     writes nothing.
 *  4. Ids: kept through every edit and move; only an id the week holds now
 *     is kept, so a page's own new ones, one from another week, run or
 *     group's copy, and one the week held only before are given new ones;
 *     one missing, unusable, used twice or held for another kind given a new
 *     one, said, and followed by what points at it; a change of kind takes
 *     the old thing out.
 *  5. The one question: taking out, or changing the kind of, anything
 *     somebody has answered asks first, with the people per block, and
 *     again when the list changed, a yes holding only for the list it was
 *     asked about; it counts at least what the paste counts; nothing is
 *     deleted, row by row in every store a week's work is kept in, nothing
 *     beyond the week is written, and a restore brings every count back.
 *  6. A reading's new link: the same reading keeps its id and ticks; a
 *     different one takes the old out, asked about when ticked; neither said
 *     is refused.
 *  7. A written answer's due rule stays once anybody has sent it.
 *  8. Telling people stays as it is: the `whole` letter, a test to the
 *     presser alone, the newest save only.
 *  9. The paste, the Change panel and restore keep working after a Save.
 * 10. What cannot be stored is refused, and nothing is written.
 * 11. The summary a Save writes is kept in its record and the week as found
 *     before it, and a restore brings it back; a record that kept none
 *     leaves it alone.
 * 12. Beyond a block taken out: a pack or a case moved to another block, a
 *     written answer's box moved, a task that no longer asks for what people
 *     left in it, and a session that no longer pairs people each ask first;
 *     a written answer somebody wrote in never changes between one box and
 *     labelled boxes; the member's own pick and case show until the yes, stay
 *     stored, and show again after a restore. A labelled box taken out after
 *     the yes keeps the words written in it, even when the person then
 *     empties every box left: kept as an earlier version, and drawn above the
 *     box for them.
 * 13. Minutes and a section's Due: what a Save stores is settled (a
 *     section's time follows its blocks' minutes, said in the paste's words;
 *     an answer takes its section's Due); a sent answer's rule never changes,
 *     on its section or by a move; an answer's own due is not set where its
 *     section sets one; a Due or a minute asks nothing; no This week of its
 *     own on a week drawn in sections; and saved, read and saved again, the
 *     week is the same document.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { B, account } from "./lib/hubAttendanceWorld.mjs";
import { NOW, RUN, makeMemberPagesWorld, memberSeed } from "./lib/memberPagesWorld.mjs";
import { sectionedWeekBlocks, syntheticGuideMarkdown, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";

const w = await makeMemberPagesWorld("__weekSaveRoute");
const { world, courseRoute, loadTs } = w;
const R = {
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  block: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks", "[blockId]"),
  editor: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "editor"),
  history: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history"),
  compare: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]"),
  restore: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]", "restore"),
  lock: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "lock"),
  tell: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "tell"),
  paste: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks"),
  settings: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "settings"),
  // The written answer's own save, and its writer's own read: what a person does after a Save.
  answer: await courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  mine: await courseRoute("runs", "[runId]", "my-exercises"),
};
const { settingsFingerprint } = await loadTs(join("lib", "courses", "weekSettings", "model.ts"));
const { weekItems } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { EDIT_REFUSAL, HISTORY_WORDS, LOCK_WORDS, NOTICE_LETTERS, RESTORE_WORDS, SAVE_WORDS, TELL_REFUSAL } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { TITLE_EMPTY } = await loadTs(join("lib", "courses", "weekSettings", "words.ts"));
const { saveMarkOf } = await loadTs(join("lib", "courses", "weekEdit", "saveWeek.ts"));
// What the written answer's card draws above the box, from its writer's own row.
const { wordsBeforeTheChange } = await loadTs(join("features", "courses", "weekBlocks", "WrittenAnswerCard.tsx"));

mock.timers.enable({ apis: ["Date"], now: NOW });

const weekPath = (weekId) => `courseRuns/${RUN.agi}/weeks/${weekId}`;
const W3 = weekPath("w03");
const W4 = weekPath("w04");
const W5 = weekPath("w05");
const at = (weekId = "w03") => ({ runId: RUN.agi, weekId });
const T_WROTE = new Date("2026-11-12T10:00:00Z");

/** One request as `who`. */
async function ask(who, handler, params, { body, raw, query = "", viewAs = false } = {}) {
  world.user = w.sessionOf(who);
  world.course = true;
  world.viewAs = viewAs;
  const init = { method: handler.name, headers: { "Content-Type": "application/json" } };
  if (raw !== undefined) init.body = raw;
  else if (body !== undefined) init.body = JSON.stringify(body);
  try {
    const response = await handler(new Request(`https://naisi.invalid/api${query}`, init), { params: Promise.resolve(params) });
    return { status: response.status, body: structuredClone(response.body) };
  } catch (err) {
    return { status: 599, body: { error: String(err?.stack ?? err) } };
  } finally {
    world.course = false;
    world.viewAs = false;
  }
}

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const historyOf = (weekId = "w03") =>
  world.db
    .paths()
    .filter((path) => path.startsWith(`${weekPath(weekId)}/history/`))
    .sort()
    .map((path) => ({ id: path.split("/").pop(), ...world.db.read(path) }));
const stored = (weekId = "w03") => world.db.read(weekPath(weekId));

/** Every row of every store a run's weeks keep (`SAVE_STORES`), by path, as stored: what no Save may delete or change. */
const { SAVE_STORES } = await loadTs(join("lib", "courses", "weekEdit", "stillShown.ts"));
const WORK = Object.keys(SAVE_STORES).map((name) => `${name}/`);
/** Every document but the week itself and what sits under it (its history, its lock): what a Save never writes. */
const outsideTheWeek = (weekId = "w03") =>
  JSON.stringify(
    world.db
      .paths()
      .filter((path) => path !== weekPath(weekId) && !path.startsWith(`${weekPath(weekId)}/`))
      .sort()
      .map((path) => [path, world.db.read(path)]),
  );
const workRows = () =>
  Object.fromEntries(
    world.db
      .paths()
      .filter((path) => WORK.some((prefix) => path.startsWith(prefix)))
      .sort()
      .map((path) => [path, JSON.stringify(world.db.read(path))]),
  );

/** Weeks 3, 4 and 5 as blocks, and people's work on 3 and 4. Nico is committee the Students' Union does not recognise. */
function seedWeeks() {
  world.db.seed(W3, syntheticWeekDoc({ weekNumber: 3, ready: true, summary: "Base rates and calibration." }));
  world.db.seed(W4, syntheticWeekDoc({ weekNumber: 4, title: "Looking inside", blocks: sectionedWeekBlocks() }));
  world.db.seed(W5, syntheticWeekDoc({ weekNumber: 5, title: "Not open yet", published: false }));
  world.db.seed("users/nico", account("nico", "Nico Brennan", "committee", false));
  world.db.seed(`courseProgress/${RUN.agi}__chloe__src-1`, {
    runId: RUN.agi,
    uid: "chloe",
    weekNumber: 3,
    itemKind: "material",
    itemId: "src-1",
    completed: true,
    completedAt: T_WROTE,
    hasPublicComment: false,
  });
  world.db.seed(`courseExerciseResponses/${RUN.agi}__chloe__w03__rp-1`, {
    runId: RUN.agi,
    uid: "chloe",
    weekId: "w03",
    weekNumber: 3,
    exerciseId: "rp-1",
    kind: "reflection",
    responseType: "text",
    text: "About one in ten.",
    firstWrittenAt: T_WROTE,
    updatedAt: T_WROTE,
    submittedAt: null,
    reviewStatus: "pending",
  });
  world.db.seed(`courseExerciseResponses/${RUN.agi}__farah__w03__wa-1`, {
    runId: RUN.agi,
    uid: "farah",
    weekId: "w03",
    weekNumber: 3,
    exerciseId: "wa-1",
    responseType: "text",
    text: "My forecast is sixty percent, for three reasons.",
    words: 8,
    firstWrittenAt: T_WROTE,
    updatedAt: T_WROTE,
    firstSentAt: T_WROTE,
    submittedAt: T_WROTE,
    reviewStatus: "pending",
  });
  world.db.seed(`coursePacksAndCases/${RUN.agi}__kofi__co-2`, {
    runId: RUN.agi,
    uid: "kofi",
    weekId: "w03",
    weekNumber: 3,
    blockId: "co-2",
    kind: "pack",
    packId: "pk-4",
    caseId: null,
    ready: false,
    readyAt: null,
    givenAt: T_WROTE,
    updatedAt: T_WROTE,
  });
  world.db.seed(`courseExerciseResponses/${RUN.agi}__kofi__w04__tk-s2`, {
    runId: RUN.agi,
    uid: "kofi",
    weekId: "w04",
    weekNumber: 4,
    exerciseId: "tk-s2",
    kind: "task",
    responseType: "text",
    text: "",
    firstWrittenAt: T_WROTE,
    updatedAt: T_WROTE,
    firstSentAt: T_WROTE,
    submittedAt: T_WROTE,
  });
}

/** The week as the editor opens it: its mark (its title, summary and blocks, as the page works it out), blocks, title and summary. */
async function open(who, weekId = "w03") {
  const view = await ask(who, R.editor.GET, at(weekId));
  assert.equal(view.status, 200, JSON.stringify(view.body));
  const summary = stored(weekId)?.summary ?? "";
  const mark = saveMarkOf({ title: view.body.title, summary, blocks: view.body.blocks });
  return { mark, blocks: view.body.blocks, title: view.body.title, summary, view: view.body };
}

/** The editor's counts beside one block. */
async function countsOf(blockId, weekId = "w03") {
  const view = await ask("zach", R.editor.GET, at(weekId));
  return view.body.items.find((item) => item.blockId === blockId)?.counts ?? null;
}

/** Open the week as `who`, change what the editor holds, and press Save. */
async function save(who, change = () => {}, { weekId = "w03", extra = {}, opened = null } = {}) {
  const week = opened ?? (await open(who, weekId));
  const held = { blocks: structuredClone(week.blocks), title: week.title, summary: week.summary };
  change(held);
  return ask(who, R.save.PUT, at(weekId), { body: { mark: week.mark, title: held.title, summary: held.summary, blocks: held.blocks, ...extra } });
}

/** A block of a week as the editor holds it, by id, wherever it sits. */
function blockIn(blocks, id) {
  for (const block of blocks) {
    if (block.id === id) return block;
    if (block.type === "part") for (const child of block.blocks) if (child.id === id) return child;
  }
  return null;
}

/** Take a block out of the editor's week. */
function takeOut(blocks, id) {
  const top = blocks.findIndex((block) => block.id === id);
  if (top >= 0) return blocks.splice(top, 1)[0];
  for (const block of blocks) {
    if (block.type !== "part") continue;
    const at = block.blocks.findIndex((child) => child.id === id);
    if (at >= 0) return block.blocks.splice(at, 1)[0];
  }
  throw new Error(`no block ${id}`);
}

const ids = (blocks) => weekItems(blocks).map((item) => `${item.kind}:${item.id}`).sort();
const text = (id, words, heading = "") => ({ id, type: "text", role: "plain", heading, time: "", body: [{ type: "p", runs: [{ text: words }] }] });

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset();
  seedWeeks();
});

// ---------------------------------------------------------------------------
// 1. Who
// ---------------------------------------------------------------------------

describe("1. who may save a week from the editor", () => {
  const REFUSED = [
    ["tess", 403, "the lead of another programme"],
    ["yusuf", 403, "SU-recognised committee, the run's track lead"],
    ["lloyd", 403, "the programme's reviewer"],
    ["nico", 403, "committee the Students' Union does not recognise"],
    ["rahul", 403, "a facilitator of one of the run's groups"],
    ["chloe", 403, "a member placed on the run"],
    ["nobody", 403, "a member on nothing"],
    [null, 401, "somebody signed out"],
  ];
  for (const [who, status, what] of REFUSED) {
    test(`${what}: refused, told nothing about the week, and nothing is written`, async () => {
      const week = await open("zach");
      const body = { mark: week.mark, title: "A new title", summary: week.summary, blocks: week.blocks };
      const before = everything();
      const answer = await ask(who, R.save.PUT, at(), { body });
      assert.equal(answer.status, status, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body), ["error"]);
      assert.equal(everything(), before);
      assert.equal(world.mail.length, 0);
    });
  }

  test("a view-as session is refused before anything else, a body it cannot read included", async () => {
    const week = await open("zach");
    const before = everything();
    for (const raw of [JSON.stringify({ mark: week.mark, title: "A new title", summary: "", blocks: week.blocks }), "not json"]) {
      const answer = await ask("zach", R.save.PUT, at(), { raw, viewAs: true });
      assert.equal(answer.status, 403, JSON.stringify(answer.body));
    }
    assert.equal(everything(), before);
  });

  test("the programme's lead saves as an admin does, and the save is recorded as theirs", async () => {
    const saved = await save("claudia", (held) => {
      held.title = "How sure are you, really?";
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(stored().title, "How sure are you, really?");
    assert.equal(stored().updatedByUid, "claudia");
    assert.equal(historyOf().at(-1).byUid, "claudia");
    assert.equal(historyOf().at(-1).kind, "editor");
  });

  test("while somebody else holds the week it is refused with their name; its holder saves", async () => {
    assert.equal((await ask("claudia", R.lock.POST, at())).status, 200);
    const week = await open("zach");
    const before = everything();
    const refused = await save("zach", (held) => (held.title = "Zach's title"), { opened: week });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, LOCK_WORDS.heldBy("Claudia", 3, "12pm"));
    assert.deepEqual(refused.body.holder, { name: "Claudia", since: "12pm" });
    assert.equal(everything(), before, "nothing written");
    const theirs = await save("claudia", (held) => (held.title = "Claudia's title"));
    assert.equal(theirs.status, 200, JSON.stringify(theirs.body));
  });
});

// ---------------------------------------------------------------------------
// 2. It lands at once, with one record in the history
// ---------------------------------------------------------------------------

describe("2. a Save lands at once, with one record", () => {
  for (const [weekId, what] of [
    ["w05", "a week nobody can open"],
    ["w03", "a ready week people have used"],
  ]) {
    test(`${what}: saved at once, one record, listed, compared and restored`, async () => {
      const original = structuredClone(stored(weekId).blocks);
      const saved = await save(
        "zach",
        (held) => {
          blockIn(held.blocks, "tx-before").body = [{ type: "p", runs: [{ text: "Work through the sections in order." }] }];
        },
        { weekId },
      );
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.equal(saved.body.saved, true);
      assert.equal(saved.body.summary, "Changed: 1");
      assert.deepEqual(saved.body.reminted, []);
      assert.equal(blockIn(stored(weekId).blocks, "tx-before").body[0].runs[0].text, "Work through the sections in order.", "live the moment it is saved");
      assert.equal(saved.body.mark, (await open("zach", weekId)).mark, "the answer's mark is the week as it now stands");
      const rows = historyOf(weekId);
      assert.deepEqual(rows.map((row) => [row.id, row.kind, row.byUid]), [
        ["s000001", "found", null],
        ["s000002", "editor", "zach"],
      ]);
      assert.equal(rows[1].summary, "Changed: 1");
      assert.equal(rows[1].title, stored(weekId).title);
      assert.deepEqual(rows[1].blocks, stored(weekId).blocks);
      assert.equal(rows[1].asked["rp-1"].text, "Pick a question you care about. What is its base rate?");

      const list = await ask("claudia", R.history.GET, at(weekId));
      assert.equal(list.status, 200);
      assert.deepEqual(list.body.saves.map((row) => [row.id, row.kind, row.by, row.summary, row.current]), [
        ["s000002", "editor", "Zach", "Changed: 1", true],
        ["s000001", "found", null, "The week before its first change here", false],
      ]);

      const compared = await ask("claudia", R.compare.GET, { ...at(weekId), saveId: "s000001" });
      assert.equal(compared.status, 200, JSON.stringify(compared.body));
      assert.deepEqual(compared.body.comparison.rows.map((row) => [row.state, row.blockId, row.fields]), [["changed", "tx-before", "words"]]);
      assert.equal(compared.body.line, "Changed: 1");
      const self = await ask("claudia", R.compare.GET, { ...at(weekId), saveId: "s000002" });
      assert.equal(self.body.line, "No block differs.");

      const restored = await ask("claudia", R.restore.POST, { ...at(weekId), saveId: "s000001" }, { body: { base: compared.body.restore.base } });
      assert.equal(restored.status, 200, JSON.stringify(restored.body));
      assert.deepEqual(stored(weekId).blocks, original, "the week before the Save, back");
      assert.deepEqual(historyOf(weekId).map((row) => row.kind), ["found", "editor", "restore"]);
    });
  }

  test("the title and the summary are saved with the blocks, and the line says so", async () => {
    const saved = await save("zach", (held) => {
      held.title = "  Base rates, then calibration ";
      held.summary = "Two ideas, one written answer.";
      blockIn(held.blocks, "tx-before").heading = "Before you come";
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.summary, "Changed: 1 · New title and summary");
    assert.equal(stored().title, "Base rates, then calibration");
    assert.equal(stored().summary, "Two ideas, one written answer.");
    const only = await save("zach", (held) => (held.summary = "Two ideas."));
    assert.equal(only.body.summary, "New summary");
    assert.equal(historyOf().at(-1).summary, "New summary");
  });

  test("a week of the plan with no page gets its page from its first Save, unpublished", async () => {
    const seed = memberSeed();
    delete seed[weekPath("w06")];
    w.reset(seed);
    seedWeeks();
    const week = await open("zach", "w06");
    assert.equal(week.view.hasPage, false);
    const saved = await save(
      "zach",
      (held) => {
        held.title = "Your plan";
        held.blocks = [{ id: "pt-a1b2c3d4e5", type: "part", title: "Make a plan", time: "", framing: [], blocks: [text("tx-a1b2c3d4e5", "Write down one forecast.")] }];
      },
      { weekId: "w06", opened: week },
    );
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const page = stored("w06");
    assert.equal(page.published, false);
    assert.equal(page.title, "Your plan");
    // The week held neither id: each is given a new one here, said, and the page follows the answer.
    assert.deepEqual(saved.body.reminted.map((entry) => [entry.from, entry.why]), [
      ["pt-a1b2c3d4e5", "notHere"],
      ["tx-a1b2c3d4e5", "notHere"],
    ]);
    assert.equal(saved.body.remintedLine, null, "a new block's new id is not something to tell the editor");
    assert.deepEqual(ids(page.blocks), saved.body.reminted.map((entry) => `${entry.kind}:${entry.to}`).sort());
    assert.deepEqual(saved.body.blocks, page.blocks);
    assert.deepEqual(historyOf("w06").map((row) => row.kind), ["editor"], "a week with no blocks before has nothing to keep as found");
  });

  test("a page not written as blocks that holds the older content is refused in the Change panel's words", async () => {
    const before = everything();
    const answer = await ask("zach", R.save.PUT, at("w01"), {
      body: { mark: (await open("zach", "w01")).mark, title: "Week 1", summary: "", blocks: [text("tx-a1b2c3d4e5", "Hello.")] },
    });
    assert.deepEqual([answer.status, answer.body.error], [400, EDIT_REFUSAL.notBlocks]);
    assert.equal(everything(), before);
  });

  test("a Save that changes nothing writes nothing, and a title is needed", async () => {
    const before = everything();
    const same = await save("zach");
    assert.deepEqual([same.status, same.body.saved, same.body.summary], [200, false, SAVE_WORDS.nothing]);
    const untitled = await save("zach", (held) => (held.title = "   "));
    assert.deepEqual([untitled.status, untitled.body.error], [400, TITLE_EMPTY]);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 3. A stale Save
// ---------------------------------------------------------------------------

describe("3. a Save from a week that changed since it was opened", () => {
  test("is refused, naming who changed it and when, and writes nothing", async () => {
    const week = await open("zach");
    mock.timers.setTime(new Date("2026-11-17T14:14:00Z").getTime());
    const item = (await ask("claudia", R.editor.GET, at())).body.items.find((row) => row.blockId === "src-1");
    const theirs = await ask("claudia", R.block.PATCH, { ...at(), blockId: "src-1" }, { body: { base: item.fingerprint, fields: { title: "Base rates, a field guide" } } });
    assert.equal(theirs.status, 200, JSON.stringify(theirs.body));
    const before = everything();
    const stale = await save("zach", (held) => (held.title = "Zach's title"), { opened: week });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error, "Nothing was saved: Claudia changed this week at 2:14pm on Tue 17 Nov, after you opened it.");
    assert.equal(stale.body.error, SAVE_WORDS.changedBy("Claudia", "2:14pm", "Tue 17 Nov"));
    assert.equal(stale.body.changed.name, "Claudia");
    assert.equal(everything(), before);
  });

  test("a week changed where no history is kept is refused plainly", async () => {
    const week = await open("zach");
    const doc = stored();
    blockIn(doc.blocks, "tx-before").body = [{ type: "p", runs: [{ text: "Changed elsewhere." }] }];
    world.db.seed(W3, doc);
    const before = everything();
    const stale = await save("zach", (held) => (held.title = "Zach's title"), { opened: week });
    assert.deepEqual([stale.status, stale.body.error], [409, SAVE_WORDS.changed]);
    assert.equal(everything(), before);
  });

  test("a title or a summary changed on the week's settings since it was opened is refused too, naming who, and nothing is written over", async () => {
    for (const [field, value] of [
      ["summary", "Base rates, then calibration, then a forecast."],
      ["title", "How sure are you, really?"],
    ]) {
      w.reset();
      seedWeeks();
      const week = await open("zach");
      mock.timers.setTime(new Date("2026-11-17T16:05:00Z").getTime());
      const doc = stored();
      const settings = { title: doc.title, summary: doc.summary, pitching: doc.pitching === true, questions: doc.questions ?? [] };
      const theirs = await ask("claudia", R.settings.PUT, at(), { body: { base: settingsFingerprint(settings), ...settings, [field]: value } });
      assert.equal(theirs.status, 200, JSON.stringify(theirs.body));
      const before = everything();
      // The editor's lock lapsed meanwhile: only the mark stands between the two.
      const stale = await save("zach", (held) => {
        held.title = "Zach's title";
        held.summary = "Zach's summary.";
      }, { opened: week });
      assert.equal(stale.status, 409, `${field}: ${JSON.stringify(stale.body)}`);
      assert.equal(stale.body.error, SAVE_WORDS.changedBy("Claudia", "4:05pm", "Tue 17 Nov"), field);
      assert.equal(everything(), before, `${field}: nothing written`);
      assert.equal(stored()[field], value, `${field} is still Claudia's`);
    }
  });

  test("a summary changed where no history is kept is refused plainly", async () => {
    const week = await open("zach");
    world.db.seed(W3, { ...stored(), summary: "Changed elsewhere." });
    const before = everything();
    const stale = await save("zach", (held) => (held.title = "Zach's title"), { opened: week });
    assert.deepEqual([stale.status, stale.body.error], [409, SAVE_WORDS.changed]);
    assert.equal(everything(), before);
  });

  test("a Save that does not say which week it was opened from is refused", async () => {
    const week = await open("zach");
    const answer = await ask("zach", R.save.PUT, at(), { body: { title: week.title, summary: "", blocks: week.blocks } });
    assert.deepEqual([answer.status, answer.body.error], [400, SAVE_WORDS.mark]);
  });
});

// ---------------------------------------------------------------------------
// 4. Ids
// ---------------------------------------------------------------------------

describe("4. ids", () => {
  test("an edit and a move keep every id, and every tick and answer stays with its block", async () => {
    const before = ids(stored().blocks);
    const saved = await save("zach", (held) => {
      // Part 1's second source moves to Part 2; the outcomes and the content note change places; a prompt is reworded.
      const moved = takeOut(held.blocks, "src-7");
      blockIn(held.blocks, "pt-2").blocks.unshift(moved);
      const outcomes = held.blocks.findIndex((block) => block.id === "oc-1");
      [held.blocks[outcomes], held.blocks[outcomes + 1]] = [held.blocks[outcomes + 1], held.blocks[outcomes]];
      blockIn(held.blocks, "rs-1").prompts[1].text = "What makes your case different?";
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted, []);
    assert.deepEqual(ids(stored().blocks), before, "every id kept");
    assert.ok(blockIn(blockIn(stored().blocks, "pt-2").blocks, "src-7"), "src-7 is in Part 2 now");
    assert.match(saved.body.summary, /^Changed: 1 · Moved: \d+$/);
    assert.deepEqual(await countsOf("src-1"), { ticks: 1, answers: 0, sent: 0 });
    assert.deepEqual(await countsOf("rs-1"), { ticks: 0, answers: 1, sent: 0 });
    assert.deepEqual(await countsOf("wa-1"), { ticks: 0, answers: 1, sent: 1 });
  });

  test("a duplicate's new ids, which the week has never held, are given ids of the Save's own, and nobody's answer follows the copy", async () => {
    const saved = await save("zach", (held) => {
      const copy = structuredClone(blockIn(held.blocks, "rs-1"));
      copy.id = "rs-dup0000001";
      copy.prompts = copy.prompts.map((prompt, i) => ({ ...prompt, id: `rp-dup000000${i + 1}` }));
      blockIn(held.blocks, "pt-2").blocks.push(copy);
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted.map((entry) => [entry.from, entry.why, entry.kind]), [
      ["rs-dup0000001", "notHere", "block:reflection"],
      ["rp-dup0000001", "notHere", "prompt"],
      ["rp-dup0000002", "notHere", "prompt"],
    ]);
    assert.equal(saved.body.remintedLine, null);
    const copy = saved.body.reminted[0].to;
    assert.match(copy, /^rs-[a-z0-9]{10}$/);
    assert.equal(blockIn(stored().blocks, "rs-dup0000001"), null);
    assert.deepEqual(await countsOf(copy), { ticks: 0, answers: 0, sent: 0 }, "nobody's answer follows the copy");
    assert.deepEqual(await countsOf("rs-1"), { ticks: 0, answers: 1, sent: 0 }, "the original keeps its own");
    assert.equal(saved.body.summary, "Added: 1");
  });

  test("an id from another week of the run, from another run and from a group's own copy is never kept, so nothing of theirs is read against this week", async () => {
    // Chloe ticked week 4's first reading; Kofi ticked a reading of another run's week 3; a group's own copy of week 3 has a text of its own.
    world.db.seed(`courseProgress/${RUN.agi}__chloe__src-s1`, { runId: RUN.agi, uid: "chloe", weekNumber: 4, itemKind: "material", itemId: "src-s1", completed: true, completedAt: T_WROTE });
    const OTHER_RUN = "another-run-for-ids";
    world.db.seed(`courseRuns/${OTHER_RUN}/weeks/w03`, syntheticWeekDoc({ weekNumber: 3, blocks: [{ id: "pt-other00001", type: "part", title: "Elsewhere", time: "", framing: [], blocks: [{ ...blockIn(sectionedWeekBlocks(), "src-s2"), id: "src-other0001" }] }] }));
    world.db.seed(`courseProgress/${OTHER_RUN}__kofi__src-other0001`, { runId: OTHER_RUN, uid: "kofi", weekNumber: 3, itemKind: "material", itemId: "src-other0001", completed: true, completedAt: T_WROTE });
    world.db.seed(`courseGroups/grp-own-copy/weeks/w03`, syntheticWeekDoc({ weekNumber: 3, blocks: [text("tx-grp0000001", "Our own words.", "Ours")] }));
    const rows = workRows();
    const saved = await save("zach", (held) => {
      const pt2 = blockIn(held.blocks, "pt-2");
      pt2.blocks.push({ ...blockIn(sectionedWeekBlocks(), "src-s1") });
      pt2.blocks.push({ ...blockIn(sectionedWeekBlocks(), "src-s2"), id: "src-other0001" });
      held.blocks.splice(held.blocks.length - 1, 0, { ...text("tx-grp0000001", "Our own words."), role: "section", heading: "Ours" });
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted.map((entry) => [entry.from, entry.why]), [
      ["src-s1", "notHere"],
      ["src-other0001", "notHere"],
      ["tx-grp0000001", "notHere"],
    ]);
    const week = stored().blocks;
    for (const id of ["src-s1", "src-other0001", "tx-grp0000001"]) assert.equal(blockIn(week, id), null, `${id} is not this week's`);
    for (const entry of saved.body.reminted) {
      assert.ok(blockIn(week, entry.to), `${entry.to} is stored`);
      if (entry.kind === "block:source") assert.deepEqual(await countsOf(entry.to), { ticks: 0, answers: 0, sent: 0 }, `nobody's tick follows ${entry.from}`);
    }
    assert.deepEqual(workRows(), rows, "the ticks stay where they were, on their own week and run");
  });

  test("an id missing, unusable or used twice gets a new one of its kind, said, and what points at it follows", async () => {
    const saved = await save("zach", (held) => {
      const pt5 = blockIn(held.blocks, "pt-5");
      pt5.blocks.push(text("bad id!", "An unusable id."));
      pt5.blocks.push(text("tx-why", "The id of Why this week, used twice."));
      const none = text(undefined, "No id at all.");
      delete none.id;
      pt5.blocks.push(none);
      pt5.blocks.push({ id: "rs-new0000001", type: "reflection", prompts: [{ id: "", text: "A prompt with no id?" }] });
      // A new section with an unusable id, and This week's row pointing at it.
      held.blocks.splice(held.blocks.length - 1, 0, { id: "new part", type: "part", title: "A new section", time: "", framing: [], blocks: [] });
      held.blocks[0].rows[0].covers = [...held.blocks[0].rows[0].covers, "new part"];
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const byWhy = Object.fromEntries(saved.body.reminted.map((entry) => [entry.from ?? `none:${entry.kind}`, entry]));
    assert.equal(byWhy["bad id!"].why, "unusable");
    assert.match(byWhy["bad id!"].to, /^tx-[a-z0-9]{10}$/);
    assert.equal(byWhy["tx-why"].why, "repeated");
    assert.match(byWhy["tx-why"].to, /^tx-/);
    assert.equal(byWhy["none:block:text"].why, "none");
    assert.equal(byWhy["none:prompt"].why, "none");
    assert.match(byWhy["none:prompt"].to, /^rp-/);
    assert.equal(byWhy["new part"].why, "unusable");
    assert.match(byWhy["new part"].to, /^pt-/);
    assert.equal(byWhy["rs-new0000001"].why, "notHere", "an id the week does not hold, though well formed");
    assert.equal(saved.body.reminted.length, 6);
    assert.equal(saved.body.remintedLine, SAVE_WORDS.reminted(3), "the line says only the ids that came wrong: two unusable, one used twice");
    // Where each sat in the blocks sent, so the page can follow.
    assert.match(byWhy["none:prompt"].at, /^\/\d+\/blocks\/\d+\/prompts\/0$/);
    const week = stored().blocks;
    for (const entry of saved.body.reminted) assert.ok(weekItems(week).some((item) => item.id === entry.to), `${entry.to} is stored`);
    assert.ok(week[0].rows[0].covers.includes(byWhy["new part"].to), "This week's row follows the new section's id");
    assert.equal(blockIn(week, "tx-why").heading, "Why this week", "the first use keeps the id");
  });

  test("an id stored as another kind of thing is a change of kind: the old thing is taken out, the new one gets its own id", async () => {
    const saved = await save("zach", (held) => {
      const at = held.blocks.findIndex((block) => block.id === "oc-1");
      held.blocks.splice(at, 1, { ...text("oc-1", "What you will be able to do."), role: "why", heading: "After this week" });
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted.map((entry) => [entry.from, entry.why, entry.kind]), [["oc-1", "otherKind", "block:text"]]);
    assert.match(saved.body.reminted[0].to, /^tx-/);
    assert.equal(blockIn(stored().blocks, "oc-1"), null, "the outcomes are taken out");
    assert.equal(blockIn(stored().blocks, saved.body.reminted[0].to).type, "text");
  });

  test("an id the week held only in an earlier version is given a new one, of any kind, so its old answers never come back under new words", async () => {
    const first = await save("zach", (held) => takeOut(held.blocks, "tx-2"));
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const second = await save("zach", (held) => {
      blockIn(held.blocks, "pt-2").blocks.push({ id: "tx-2", type: "reflection", prompts: [{ id: "rp-new0000001", text: "A new question?" }] });
    });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.deepEqual(second.body.reminted.map((entry) => [entry.from, entry.why]), [
      ["tx-2", "notHere"],
      ["rp-new0000001", "notHere"],
    ]);
    assert.equal(blockIn(stored().blocks, "tx-2"), null);
    // The same kind too: Chloe's reflection on rp-1 stays with the prompt it was written on.
    const asked = await save("zach", (held) => takeOut(held.blocks, "rs-1"));
    const third = await save("zach", (held) => takeOut(held.blocks, "rs-1"), { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(third.status, 200, JSON.stringify(third.body));
    const back = await save("zach", (held) => {
      blockIn(held.blocks, "pt-1").blocks.push({ id: "rs-1", type: "reflection", prompts: [{ id: "rp-1", text: "A reworded question?" }] });
    });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual(back.body.reminted.map((entry) => [entry.from, entry.why]), [
      ["rs-1", "notHere"],
      ["rp-1", "notHere"],
    ]);
    assert.deepEqual(await countsOf(back.body.reminted[0].to), { ticks: 0, answers: 0, sent: 0 }, "nobody's answer comes back under new words");
  });
});

// ---------------------------------------------------------------------------
// 5. The one question
// ---------------------------------------------------------------------------

describe("5. the one question", () => {
  const KINDS = [
    ["a reflection somebody wrote in", "w03", "rs-1", "the reflection “Pick a question you care about. What is its base…” (1 person)"],
    ["a reading somebody ticked", "w03", "src-1", "the reading “A field guide to base rates” (1 person)"],
    ["a written answer somebody sent", "w03", "wa-1", "the written answer “Will your pack’s question come true by next year?” (1 person)"],
    ["a Choose one somebody picked from", "w03", "co-2", "the choice of packs “one short guide that fits you” (1 person)"],
    ["a task somebody finished", "w04", "tk-s2", "the task “Install the made-up tool” (1 person)"],
  ];
  for (const [what, weekId, blockId, line] of KINDS) {
    test(`taking out ${what} asks first, then saves with the yes, and keeps every row`, async () => {
      const rows = workRows();
      const before = everything();
      const asked = await save("zach", (held) => takeOut(held.blocks, blockId), { weekId });
      assert.equal(asked.status, 409, JSON.stringify(asked.body));
      assert.equal(asked.body.total, 1);
      assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.people, row.change, row.line]), [[blockId, 1, "removed", line]]);
      assert.equal(
        asked.body.error,
        `Saving takes out a block somebody has answered: ${line}. Their answer is kept and comes back if you restore the version before this save from History.`,
      );
      assert.equal(asked.body.question, asked.body.error);
      assert.deepEqual([asked.body.takeOut, asked.body.keep], ["Save and take it out", "Keep it"]);
      assert.match(asked.body.confirm, /^[0-9a-f]{16}$/);
      assert.equal(everything(), before, "asking writes nothing");
      const outside = outsideTheWeek(weekId);
      const saved = await save("zach", (held) => takeOut(held.blocks, blockId), { weekId, extra: { confirmTakesOut: asked.body.confirm } });
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.equal(blockIn(stored(weekId).blocks, blockId), null);
      assert.deepEqual(workRows(), rows, "every row of people's work, exactly as it was");
      assert.equal(outsideTheWeek(weekId), outside, "nothing but the week and its history is written");
      assert.equal(historyOf(weekId).at(-1).work.takenOut, 1);
    });
  }

  test("several at once: the list in page order, the people on each, the total; nothing deleted; a restore brings every count back", async () => {
    // Kofi has also ticked the pack Kofi picked, and written in Part 5's plan.
    world.db.seed(`courseProgress/${RUN.agi}__kofi__pk-4`, { runId: RUN.agi, uid: "kofi", weekNumber: 3, itemKind: "material", itemId: "pk-4", completed: true, completedAt: T_WROTE });
    world.db.seed(`courseExerciseResponses/${RUN.agi}__kofi__w03__fb-1`, { runId: RUN.agi, uid: "kofi", weekId: "w03", exerciseId: "fb-1", kind: "fillIn", text: "Rain tomorrow." });
    const counts = {};
    for (const id of ["src-1", "rs-1", "wa-1", "co-2", "fi-1"]) counts[id] = await countsOf(id);
    const rows = workRows();
    const paths = world.db.paths().filter((path) => WORK.some((prefix) => path.startsWith(prefix))).sort();
    const drop = (held) => {
      for (const id of ["src-1", "rs-1", "wa-1", "co-2", "fi-1"]) takeOut(held.blocks, id);
    };
    const asked = await save("zach", drop);
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.people]), [
      ["src-1", 1],
      ["rs-1", 1],
      ["wa-1", 1],
      ["co-2", 1],
      ["fi-1", 1],
    ]);
    assert.equal(asked.body.total, 5);
    assert.equal(
      asked.body.error,
      "Saving takes out 5 blocks people have answered: the reading “A field guide to base rates” (1 person), " +
        "the reflection “Pick a question you care about. What is its base…” (1 person), " +
        "the written answer “Will your pack’s question come true by next year?” (1 person), " +
        "the choice of packs “one short guide that fits you” (1 person) and the fill-in boxes “My plan” (1 person). " +
        "Their answers are kept and come back if you restore the version before this save from History.",
    );
    assert.deepEqual([asked.body.takeOut, asked.body.keep], ["Save and take them out", "Keep them"]);
    const outside = outsideTheWeek();
    const saved = await save("zach", drop, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    // Nothing deleted, nothing changed: row by row, in every store a week's work is kept in, and nothing beyond the week.
    assert.deepEqual(world.db.paths().filter((path) => WORK.some((prefix) => path.startsWith(prefix))).sort(), paths);
    assert.deepEqual(workRows(), rows);
    assert.equal(outsideTheWeek(), outside);
    const record = historyOf().at(-1);
    assert.equal(record.kind, "editor");
    assert.equal(record.work.takenOut, 5, "the people the question counted, each block's once, a written answer's writer once");
    assert.equal(record.summary, "Removed: 5, 5 answers kept with the people who wrote them");
    // Gone from the page while the blocks are gone.
    for (const id of ["src-1", "rs-1", "wa-1", "co-2", "fi-1"]) assert.equal(await countsOf(id), null);
    // A restore of the version before brings the blocks back with their ids, and every count with them.
    const compared = await ask("zach", R.compare.GET, { ...at(), saveId: "s000001" });
    const restored = await ask("zach", R.restore.POST, { ...at(), saveId: "s000001" }, { body: { base: compared.body.restore.base } });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    for (const id of ["src-1", "rs-1", "wa-1", "co-2", "fi-1"]) assert.deepEqual(await countsOf(id), counts[id], id);
    assert.deepEqual(workRows(), rows, "and still nothing touched");
  });

  test("a total that changed since the question asks again with the new list, and writes nothing", async () => {
    const drop = (held) => takeOut(held.blocks, "rs-1");
    const asked = await save("zach", drop);
    assert.equal(asked.body.total, 1);
    world.db.seed(`courseExerciseResponses/${RUN.agi}__kofi__w03__rp-2`, { runId: RUN.agi, uid: "kofi", weekId: "w03", exerciseId: "rp-2", kind: "reflection", text: "It is rarer." });
    const before = everything();
    const again = await save("zach", drop, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(again.status, 409);
    assert.equal(again.body.error, SAVE_WORDS.countChanged);
    assert.equal(again.body.total, 2);
    assert.notEqual(again.body.confirm, asked.body.confirm);
    assert.match(again.body.question, /the reflection “Pick a question you care about\. What is its base…” \(2 people\)/);
    assert.equal(everything(), before);
    const saved = await save("zach", drop, { extra: { confirmTakesOut: again.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
  });

  test("the yes is to exactly the list it was asked about: another set of blocks with the same total asks again", async () => {
    // Somebody also wrote in Part 2's reflection: rs-1 and rs-2 each have one person.
    world.db.seed(`courseExerciseResponses/${RUN.agi}__kofi__w03__rp-3`, { runId: RUN.agi, uid: "kofi", weekId: "w03", exerciseId: "rp-3", kind: "reflection", text: "In March." });
    const one = await save("zach", (held) => takeOut(held.blocks, "rs-1"));
    assert.deepEqual([one.status, one.body.total], [409, 1]);
    const before = everything();
    const other = await save("zach", (held) => takeOut(held.blocks, "rs-2"), { extra: { confirmTakesOut: one.body.confirm } });
    assert.equal(other.status, 409, "a yes to rs-1 takes nothing else out");
    assert.equal(other.body.error, SAVE_WORDS.countChanged);
    assert.deepEqual(other.body.takesOut.map((row) => [row.blockId, row.people]), [["rs-2", 1]]);
    assert.equal(everything(), before);
    for (const bad of [1, "not a mark"]) {
      const refused = await save("zach", (held) => takeOut(held.blocks, "rs-1"), { extra: { confirmTakesOut: bad } });
      assert.deepEqual([refused.status, refused.body.error], [400, SAVE_WORDS.confirm], String(bad));
    }
    assert.equal(everything(), before);
  });

  test("a reading with only a facilitator's note on it, and one rated and commented on but unticked, are asked about as the paste asks", async () => {
    world.db.seed(`courseMaterialNotes/${RUN.agi}__src-7__rahul`, { runId: RUN.agi, itemId: "src-7", uid: "rahul", weekNumber: 3, note: "It landed well." });
    world.db.seed(`courseProgress/${RUN.agi}__farah__src-2`, {
      runId: RUN.agi,
      uid: "farah",
      weekNumber: 3,
      itemKind: "material",
      itemId: "src-2",
      completed: false,
      rating: 4,
      publicComment: "Clear and short.",
      hasPublicComment: true,
    });
    const rows = workRows();
    const drop = (held) => {
      takeOut(held.blocks, "src-7");
      takeOut(held.blocks, "src-2");
    };
    const asked = await save("zach", drop);
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.people, row.line]), [
      ["src-7", 1, "the reading “The forecaster’s handbook” (1 person)"],
      ["src-2", 1, "the video “Overconfidence, explained” (1 person)"],
    ]);
    assert.doesNotMatch(JSON.stringify(asked.body), /rahul|farah|Rahul|Farah|landed|Clear/, "counts, never whose, never what");
    const saved = await save("zach", drop, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(workRows(), rows, "the note, the rating and the comment, kept");
  });

  test("the Save asks wherever the paste's own count finds something on what goes, and more", async () => {
    // Every kind of row the paste counts: a tick, a rating with no tick, a reflection, a written answer, a facilitator's note.
    world.db.seed(`courseMaterialNotes/${RUN.agi}__src-8__rahul`, { runId: RUN.agi, itemId: "src-8", uid: "rahul", weekNumber: 3, note: "Hard going." });
    world.db.seed(`courseProgress/${RUN.agi}__chloe__ci-1`, { runId: RUN.agi, uid: "chloe", weekNumber: 3, itemKind: "checklist", itemId: "ci-1", completed: false, hasPublicComment: false });
    const { answersOnRemoved } = await loadTs(join("lib", "courses", "weekPaste.ts"));
    const blocks = stored().blocks;
    for (const id of ["src-1", "src-7", "src-8", "rs-1", "rs-2", "wa-1", "co-1", "co-2", "fi-1", "ck-1", "cs-1", "tb-1"]) {
      const gone = weekItems([blockIn(blocks, id)]);
      const pasteCounts = await answersOnRemoved(world.courseDb, RUN.agi, "w03", gone);
      const pasteAsks = [...pasteCounts.values()].some((n) => n > 0);
      const asked = await save("zach", (held) => takeOut(held.blocks, id));
      if (pasteAsks) assert.equal(asked.status, 409, `${id}: the paste would ask, and the Save did not`);
      // And where the paste counts nothing, the Save may still ask (a pick is not in the paste's count).
      if (asked.status === 200) {
        assert.ok(!pasteAsks, id);
        // CHANGED ON PURPOSE: a restore's mark is the week's title, summary and blocks, the mark the editor opens with.
        const back = await ask("zach", R.restore.POST, { ...at(), saveId: historyOf().at(-2).id }, { body: { base: (await open("zach")).mark } });
        assert.equal(back.status, 200, JSON.stringify(back.body));
      }
    }
  });

  test("taking out nothing anybody answered asks nothing", async () => {
    const saved = await save("zach", (held) => {
      takeOut(held.blocks, "tb-1");
      takeOut(held.blocks, "tx-3");
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.summary, "Removed: 2");
  });

  test("changing the kind of an answered block asks first, said as a change of kind", async () => {
    const asked = await save("zach", (held) => {
      const pt1 = blockIn(held.blocks, "pt-1");
      const at = pt1.blocks.findIndex((block) => block.id === "rs-1");
      pt1.blocks.splice(at, 1, { id: "rs-1", type: "task", title: "Find a base rate", what: [], closes: "tick", linkLabel: "", question: "", answerWords: null, driveOnly: false, minutes: null });
    });
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.line]), [
      ["rs-1", "kind", "the reflection “Pick a question you care about. What is its base…”, now a task (1 person)"],
    ]);
  });

  test("taking an answered prompt out of a reflection that stays asks about that part of it", async () => {
    const asked = await save("zach", (held) => {
      blockIn(held.blocks, "rs-1").prompts.shift();
    });
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.equal(
      asked.body.error,
      "Saving stops showing what somebody has done or been given in one block: a prompt of the reflection “Pick a question you care about. What is its base…” (1 person). " +
        "It is all kept, and comes back if you restore the version before this save from History.",
    );
  });

  test("a yes for one thing inside a block never carries a Save that takes out another with the same count", async () => {
    // Somebody also wrote in the reflection's second prompt: each prompt has one person.
    world.db.seed(`courseExerciseResponses/${RUN.agi}__kofi__w03__rp-2`, { runId: RUN.agi, uid: "kofi", weekId: "w03", exerciseId: "rp-2", kind: "reflection", text: "It is rarer." });
    const first = await save("zach", (held) => blockIn(held.blocks, "rs-1").prompts.splice(0, 1));
    assert.deepEqual([first.status, first.body.total], [409, 1]);
    const before = everything();
    const second = await save("zach", (held) => blockIn(held.blocks, "rs-1").prompts.splice(1, 1), { extra: { confirmTakesOut: first.body.confirm } });
    assert.equal(second.status, 409, "a yes to the first prompt takes out the second");
    assert.equal(second.body.error, SAVE_WORDS.countChanged);
    assert.deepEqual(second.body.takesOut.map((row) => [row.blockId, row.change, row.people]), [["rs-1", "items", 1]]);
    assert.notEqual(second.body.confirm, first.body.confirm);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 6. A reading's new link
// ---------------------------------------------------------------------------

describe("6. a reading's new link", () => {
  const moveLink = (held) => (blockIn(held.blocks, "src-1").url = "https://example.com/base-rates-2025");

  test("the same reading at a new address keeps its id and its ticks", async () => {
    const saved = await save("zach", moveLink, { extra: { readings: { "src-1": "same" } } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted, []);
    assert.equal(blockIn(stored().blocks, "src-1").url, "https://example.com/base-rates-2025");
    assert.deepEqual(await countsOf("src-1"), { ticks: 1, answers: 0, sent: 0 });
  });

  test("neither said, on a reading somebody has ticked: nothing saved, the question asked with people counted, never named", async () => {
    const before = everything();
    const answer = await save("zach", moveLink);
    assert.equal(answer.status, 409, JSON.stringify(answer.body));
    assert.equal(answer.body.error, SAVE_WORDS.sayWhich([{ sourceKind: "read", label: "A field guide to base rates", people: 1 }]));
    assert.equal(
      answer.body.error,
      "Nothing was saved: the link of the reading “A field guide to base rates” (1 person) has changed, and somebody has ticked, rated or written a note on it. Say in its panel whether it’s the same reading at a new address, which keeps every tick, or a different one.",
    );
    assert.equal(answer.body.question, answer.body.error);
    assert.deepEqual(answer.body.sayWhich, [{ blockId: "src-1", type: "source", label: "A field guide to base rates", people: 1 }]);
    assert.equal(answer.body.total, 1);
    assert.ok(!JSON.stringify(answer.body).includes("chloe"), "nobody named");
    assert.equal(everything(), before);
  });

  test("neither said, on a reading nobody has ticked, rated or noted: kept as the same reading, its id kept", async () => {
    const saved = await save("zach", (held) => (blockIn(held.blocks, "src-7").url = "https://example.org/another-handbook"));
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted, []);
    assert.equal(blockIn(stored().blocks, "src-7").url, "https://example.org/another-handbook");
  });

  test("a different reading takes the old one out, asked about when ticked, and the new one gets a new id; the tick never moves", async () => {
    const rows = workRows();
    const asked = await save("zach", moveLink, { extra: { readings: { "src-1": "different" } } });
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.line]), [
      ["src-1", "reading", "the reading “A field guide to base rates”, now a different reading (1 person)"],
    ]);
    const saved = await save("zach", moveLink, { extra: { readings: { "src-1": "different" }, confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted.map((entry) => [entry.from, entry.why]), [["src-1", "differentReading"]]);
    const fresh = saved.body.reminted[0].to;
    assert.match(fresh, /^src-/);
    assert.equal(blockIn(stored().blocks, "src-1"), null);
    assert.equal(blockIn(stored().blocks, fresh).url, "https://example.com/base-rates-2025");
    assert.deepEqual(await countsOf(fresh), { ticks: 0, answers: 0, sent: 0 }, "nobody's tick is on the new reading");
    assert.deepEqual(workRows(), rows, "Chloe's tick on the old one is kept");
  });

  test("a different reading nobody ticked gets a new id with no question", async () => {
    const saved = await save("zach", (held) => (blockIn(held.blocks, "src-7").url = "https://example.org/another-handbook"), {
      extra: { readings: { "src-7": "different" } },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted.map((entry) => [entry.from, entry.why]), [["src-7", "differentReading"]]);
  });
});

// ---------------------------------------------------------------------------
// 7. A written answer's due rule
// ---------------------------------------------------------------------------

describe("7. a written answer's due rule", () => {
  test("once anybody has sent it, it stays: refused in the Change panel's words", async () => {
    const before = everything();
    const answer = await save("zach", (held) => (blockIn(held.blocks, "wa-1").due = "before"));
    assert.deepEqual([answer.status, answer.body.error], [409, EDIT_REFUSAL.dueAfterSent(1)]);
    assert.equal(everything(), before);
  });

  test("before anybody has sent it, it is saved", async () => {
    const saved = await save("zach", (held) => (blockIn(held.blocks, "wa-s1").due = "atSession"), { weekId: "w04" });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(blockIn(stored("w04").blocks, "wa-s1").due, "atSession");
  });
});

// ---------------------------------------------------------------------------
// 8. Telling people
// ---------------------------------------------------------------------------

describe("8. telling people about a Save, as today", () => {
  test("the whole week's letter, the choices as today, a test to the presser alone", async () => {
    const saved = await save("zach", (held) => (blockIn(held.blocks, "tx-before").heading = "Before you come"));
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.live, true);
    const preview = await ask("zach", R.tell.GET, at(), { query: `?save=${saved.body.saveId}` });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.canTell, true);
    assert.deepEqual(preview.body.letter, NOTICE_LETTERS.whole(3, 0));
    assert.equal(preview.body.letter.lines[0], "Week 3 has been updated. What you’ve already ticked or written is kept.");
    assert.deepEqual(preview.body.choices.map((choice) => choice.audience), ["nobody", "started", "open", "programme"]);
    assert.equal(preview.body.choices.find((choice) => choice.audience === "started").count, 3, "Chloe, Farah and Kofi");
    const test = await ask("zach", R.tell.POST, at(), { body: { save: saved.body.saveId, test: true } });
    assert.equal(test.status, 200, JSON.stringify(test.body));
    assert.equal(world.mail.length, 1, "one message, to the presser's own address alone");
    assert.equal(world.mail[0].subject, "[TEST] A change to week 3");
    assert.equal(world.mail[0].kind, "course-test");
    assert.equal(historyOf().at(-1).told, null, "a test tells nobody");
  });

  test("a Save that took out answered blocks is told with the taken-out letter", async () => {
    const asked = await save("zach", (held) => takeOut(held.blocks, "rs-1"));
    const saved = await save("zach", (held) => takeOut(held.blocks, "rs-1"), { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const preview = await ask("zach", R.tell.GET, at(), { query: `?save=${saved.body.saveId}` });
    const takenOut = historyOf().at(-1).work.takenOut;
    assert.ok(takenOut > 0);
    assert.deepEqual(preview.body.letter, NOTICE_LETTERS.whole(3, takenOut));
    assert.match(preview.body.letter.lines[0], /^Week 3 has been updated, and some of it has been taken out\./);
  });

  test("a Save that is not the newest is refused as today, and nothing is sent", async () => {
    const first = await save("zach", (held) => (blockIn(held.blocks, "tx-before").heading = "Before you come"));
    const second = await save("zach", (held) => (blockIn(held.blocks, "tx-before").heading = "Before the session"));
    assert.equal(second.status, 200);
    const refused = await ask("zach", R.tell.POST, at(), { body: { save: first.body.saveId, audience: "started", count: 3 } });
    assert.deepEqual([refused.status, refused.body.error], [409, TELL_REFUSAL.notLatest]);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 9. The older ways, after a Save
// ---------------------------------------------------------------------------

describe("9. the paste, the Change panel and restore keep working after a Save", () => {
  test("each saves as before, after the editor's Save, and the history holds every kind in order", async () => {
    assert.equal((await save("zach", (held) => (held.title = "Base rates"))).status, 200);
    const item = (await ask("zach", R.editor.GET, at())).body.items.find((row) => row.blockId === "src-1");
    const edit = await ask("zach", R.block.PATCH, { ...at(), blockId: "src-1" }, { body: { base: item.fingerprint, fields: { title: "Base rates, a field guide" } } });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const check = await ask("zach", R.paste.POST, at(), { body: { markdown: syntheticGuideMarkdown() } });
    const paste = await ask("zach", R.paste.PUT, at(), { body: { markdown: syntheticGuideMarkdown(), confirmAnswers: check.body.answers } });
    assert.equal(paste.status, 200, JSON.stringify(paste.body));
    const compared = await ask("zach", R.compare.GET, { ...at(), saveId: "s000002" });
    const restore = await ask("zach", R.restore.POST, { ...at(), saveId: "s000002" }, { body: { base: compared.body.restore.base, confirmAnswers: compared.body.restore.answers } });
    assert.equal(restore.status, 200, JSON.stringify(restore.body));
    // The restore brings back the editor's title and summary; the paste's record kept no summary, so the
    // week as it stood (the paste's title, the summary then) is stored first, where a restore finds it.
    assert.deepEqual(historyOf().map((row) => row.kind), ["found", "editor", "edit", "paste", "found", "restore"]);
    assert.equal(historyOf().at(-2).summary, HISTORY_WORDS.settingsFound);
  });
});

// ---------------------------------------------------------------------------
// 10. What cannot be stored
// ---------------------------------------------------------------------------

describe("10. what cannot be stored is refused, and nothing is written", () => {
  test("facilitator material, a field over its cap, a block the reader would not keep, a body too large", async () => {
    const before = everything();
    const material = await save("zach", (held) => (blockIn(held.blocks, "pt-2").title = "Answer key"));
    assert.equal(material.status, 400);
    assert.match(material.body.error, /Facilitator material never goes in a week/);
    const long = await save("zach", (held) => (blockIn(held.blocks, "src-1").title = "x".repeat(400)));
    assert.equal(long.status, 400);
    assert.match(long.body.error, /title is 400 characters; the most is \d+/);
    const unreadable = await save("zach", (held) => blockIn(held.blocks, "pt-2").blocks.push({ id: "tx-odd0000001", type: "text", role: "why", heading: "A why inside a part", time: "", body: [] }));
    assert.deepEqual([unreadable.status, unreadable.body.error], [400, EDIT_REFUSAL.wouldNotRead("A text in section 2")]);
    const untrimmed = await save("zach", (held) => (blockIn(held.blocks, "src-1").title = "A field guide to base rates "));
    assert.deepEqual([untrimmed.status, untrimmed.body.error], [400, EDIT_REFUSAL.wouldNotRead("A source in section 1")], "stored exactly as sent, or not at all");
    const huge = await ask("zach", R.save.PUT, at(), { raw: JSON.stringify({ mark: "0123456789abcdef", title: "x", summary: "y".repeat(700_000), blocks: [] }) });
    assert.equal(huge.status, 400);
    assert.match(huge.body.error, /^That’s more than one week can hold/);
    assert.equal(everything(), before);
  });

  test("text is the week's own runs: what is sent as markup is kept as words, never as HTML", async () => {
    const saved = await save("zach", (held) => (blockIn(held.blocks, "tx-before").body = [{ type: "p", runs: [{ text: "<b>Read</b> first." }] }]));
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(blockIn(stored().blocks, "tx-before").body, [{ type: "p", runs: [{ text: "<b>Read</b> first." }] }]);
  });
});

// ---------------------------------------------------------------------------
// 11. The week's summary in its history
// ---------------------------------------------------------------------------

describe("11. the summary a Save writes is kept in the history, and a restore brings it back", () => {
  /** Restore one record of week 3's history, as the History page does. */
  async function restore(saveId) {
    const compared = await ask("zach", R.compare.GET, { ...at(), saveId });
    assert.equal(compared.status, 200, JSON.stringify(compared.body));
    return ask("zach", R.restore.POST, { ...at(), saveId }, { body: { base: compared.body.restore.base, confirmAnswers: compared.body.restore.answers } });
  }

  test("each Save's record keeps the summary it saved, the week as found before it keeps the one it found, and restoring either brings it back", async () => {
    const original = stored().summary;
    assert.equal((await save("zach", (held) => (held.summary = "One idea."))).status, 200);
    assert.equal((await save("zach", (held) => (held.summary = "Two ideas."))).status, 200);
    assert.deepEqual(historyOf().map((row) => [row.id, row.kind, row.weekSummary]), [
      ["s000001", "found", original],
      ["s000002", "editor", "One idea."],
      ["s000003", "editor", "Two ideas."],
    ]);
    const back = await restore("s000002");
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(stored().summary, "One idea.");
    assert.equal(historyOf().at(-1).weekSummary, "One idea.", "the restore keeps what it wrote");
    assert.equal((await restore("s000001")).status, 200);
    assert.equal(stored().summary, original);
  });

  test("a version that kept no summary (an edit in place, or any record made before) leaves the summary as it is, never blank", async () => {
    const item = (await ask("zach", R.editor.GET, at())).body.items.find((row) => row.blockId === "src-1");
    const edit = await ask("zach", R.block.PATCH, { ...at(), blockId: "src-1" }, { body: { base: item.fingerprint, fields: { title: "Base rates, a field guide" } } });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const saved = await save("zach", (held) => {
      held.summary = "The editor's own summary.";
      blockIn(held.blocks, "tx-before").heading = "Before you come";
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    // The edit's record kept no summary, so the Save stores the week as it stood first, with the
    // summary it replaces, though its blocks are the edit's: that summary is never in no record.
    assert.deepEqual(historyOf().map((row) => [row.kind, row.weekSummary ?? null, row.summary]), [
      ["found", null, HISTORY_WORDS.firstFound],
      ["edit", null, historyOf()[1].summary],
      ["found", "Base rates and calibration.", HISTORY_WORDS.settingsFound],
      ["editor", "The editor's own summary.", historyOf()[3].summary],
    ]);
    assert.equal(historyOf()[2].fingerprint, historyOf()[1].fingerprint, "the same blocks as the edit's record");
    const back = await restore("s000002");
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(blockIn(stored().blocks, "tx-before").heading, "Before the session", "the blocks of the version, back");
    assert.equal(stored().summary, "The editor's own summary.", "a version with no summary leaves the summary as it is");
    assert.equal((await restore("s000003")).status, 200);
    assert.equal(stored().summary, "Base rates and calibration.", "the summary the editor's Save replaced, back");
    assert.equal((await restore("s000001")).status, 200);
    assert.equal(stored().summary, "Base rates and calibration.", "and a version with none leaves it");
  });

  test("whatever saved the week before (its settings, a paste), the title and summary an editor's Save replaces are always in a record a restore brings back", async () => {
    // The week's settings change the summary: their records keep no summary.
    const doc = stored();
    const settings = { title: doc.title, summary: "Set on the week's settings.", pitching: doc.pitching === true, questions: doc.questions ?? [] };
    const base = settingsFingerprint({ ...settings, summary: doc.summary });
    assert.equal((await ask("claudia", R.settings.PUT, at(), { body: { base, ...settings } })).status, 200);
    const saved = await save("zach", (held) => {
      held.title = "A title of the editor's";
      held.summary = "A summary of the editor's.";
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const before = historyOf().at(-2);
    assert.deepEqual([before.kind, before.title, before.weekSummary], ["found", "How sure are you?", "Set on the week's settings."]);
    const back = await restore(before.id);
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual([stored().title, stored().summary], ["How sure are you?", "Set on the week's settings."]);
    // A Save that leaves the title and summary as they are stores no such record.
    const count = historyOf().length;
    assert.equal((await save("zach", (held) => (blockIn(held.blocks, "tx-before").heading = "Before you come"))).status, 200);
    assert.equal(historyOf().length, count + 1, "one record, the Save's own");
  });

  test("a restore is refused when the week's title or summary changed after its history was compared, before the save or inside it, and writes nothing over them", async () => {
    // A version that brings back a title and a summary of its own.
    assert.equal((await save("zach", (held) => {
      held.title = "A title of the editor's";
      held.summary = "A summary of the editor's.";
    })).status, 200);
    for (const [field, value] of [
      ["title", "How sure are you, really?"],
      ["summary", "Base rates, then calibration, then a forecast."],
    ]) {
      const compared = await ask("zach", R.compare.GET, { ...at(), saveId: "s000001" });
      assert.equal(compared.status, 200, JSON.stringify(compared.body));
      // Somebody changes it on the week's settings while the History page is open.
      const doc = stored();
      const settings = { title: doc.title, summary: doc.summary, pitching: doc.pitching === true, questions: doc.questions ?? [] };
      assert.equal((await ask("claudia", R.settings.PUT, at(), { body: { base: settingsFingerprint(settings), ...settings, [field]: value } })).status, 200);
      const before = everything();
      const refused = await ask("zach", R.restore.POST, { ...at(), saveId: "s000001" }, { body: { base: compared.body.restore.base } });
      assert.deepEqual([refused.status, refused.body.error], [409, RESTORE_WORDS.weekChanged], field);
      assert.equal(everything(), before, `${field}: nothing written`);
      assert.equal(stored()[field], value, `${field} is still Claudia's`);
    }
    // And a change that lands while the restore is being saved is read inside it.
    const compared = await ask("zach", R.compare.GET, { ...at(), saveId: "s000001" });
    const records = JSON.stringify(historyOf());
    world.db.beforeCommit = () => world.db.seed(W3, { ...stored(), summary: "Changed meanwhile." });
    const refused = await ask("zach", R.restore.POST, { ...at(), saveId: "s000001" }, { body: { base: compared.body.restore.base } });
    world.db.beforeCommit = null;
    assert.deepEqual([refused.status, refused.body.error], [409, RESTORE_WORDS.weekChanged]);
    assert.equal(stored().summary, "Changed meanwhile.");
    assert.equal(JSON.stringify(historyOf()), records, "no record written");
  });
});

// ---------------------------------------------------------------------------
// 12. What a Save would stop showing, beyond a block taken out
// ---------------------------------------------------------------------------

describe("12. a Save asks before anything a person made would stop being shown where it was, whatever the edit", () => {
  /** What a member's pages draw of their picks and cases in week 3 (the overview's own answer). */
  async function picksOf(who) {
    const answer = await w.overview(who);
    assert.equal(answer.status, 200, JSON.stringify(answer.body).slice(0, 300));
    const week = answer.body.weeks.find((entry) => entry.id === "w03");
    return { packs: week?.picks?.packs ?? null, cases: week?.picks?.cases ?? null };
  }

  /** Restore the version before the newest save. */
  async function restoreBefore() {
    const saveId = historyOf().at(-2).id;
    const compared = await ask("zach", R.compare.GET, { ...at(), saveId });
    return ask("zach", R.restore.POST, { ...at(), saveId }, { body: { base: compared.body.restore.base, confirmAnswers: compared.body.restore.answers } });
  }

  test("a pack moved to another Choose one keeps its id and asks, by the people who picked it; the member's pick shows until the yes, is kept, and shows again after a restore", async () => {
    // Split the Choose one: pack 4 goes, with a new pack, into a Choose one of its own; pack 5 stays, with another new one.
    const move = (held) => {
      const co2 = blockIn(held.blocks, "co-2");
      const [pk4, pk5] = co2.packs;
      co2.packs = [pk5, { ...structuredClone(pk5), id: "pk-new0000002", name: "Forecasting in teams" }];
      const pt5 = blockIn(held.blocks, "pt-5");
      pt5.blocks.splice(1, 0, { ...structuredClone(co2), id: "co-new0000001", title: "another short guide", packs: [pk4, { ...structuredClone(pk5), id: "pk-new0000001", name: "Forecasting alone" }] });
    };
    assert.deepEqual((await picksOf("kofi")).packs, { "co-2": "pk-4" });
    const rows = workRows();
    const asked = await save("zach", move);
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.people, row.line]), [
      ["co-2", "moved", 1, "a pack of the choice of packs “one short guide that fits you”, now in another block (1 person; a new pick in this block replaces theirs)"],
    ]);
    assert.equal(
      asked.body.error,
      "Saving stops showing what somebody has done or been given in one block: " +
        "a pack of the choice of packs “one short guide that fits you”, now in another block (1 person; a new pick in this block replaces theirs). " +
        "It is all kept, and comes back if you restore the version before this save from History.",
    );
    assert.deepEqual((await picksOf("kofi")).packs, { "co-2": "pk-4" }, "Keep: Kofi's pick still shows");
    const outside = outsideTheWeek();
    const saved = await save("zach", move, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.ok(weekItems(stored().blocks).some((item) => item.id === "pk-4"), "the pack keeps its id");
    assert.deepEqual((await picksOf("kofi")).packs, {}, "after the yes, the pick no longer shows");
    assert.deepEqual(workRows(), rows, "and is still stored");
    assert.equal(outsideTheWeek(), outside);
    const back = await restoreBefore();
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual((await picksOf("kofi")).packs, { "co-2": "pk-4" }, "a restore brings it back");
  });

  test("a case moved to another talk asks, by the people given it, and the member's case shows again after a restore", async () => {
    world.db.seed(`coursePacksAndCases/${RUN.agi}__chloe__cs-1`, {
      runId: RUN.agi,
      uid: "chloe",
      weekId: "w03",
      weekNumber: 3,
      blockId: "cs-1",
      kind: "talk",
      packId: null,
      caseId: "ca-1",
      ready: false,
      readyAt: null,
      givenAt: T_WROTE,
      updatedAt: T_WROTE,
    });
    // A second case study, after the first, takes case 1 with it.
    const move = (held) => {
      const cs1 = blockIn(held.blocks, "cs-1");
      const [ca1] = cs1.groups[0].cases.splice(0, 1);
      const at = held.blocks.findIndex((block) => block.id === "cs-1");
      held.blocks.splice(at + 1, 0, { ...structuredClone(cs1), id: "cs-new0000001", heading: "Another case study", groups: [{ name: "Elections", packId: "pk-1", cases: [ca1] }] });
    };
    assert.deepEqual((await picksOf("chloe")).cases, { "cs-1": "ca-1" });
    const rows = workRows();
    const asked = await save("zach", move);
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.people, row.line]), [
      ["cs-1", "moved", 1, "a case of the talk “Your case study”, now in another block (1 person; a case given again in this talk replaces theirs)"],
    ]);
    const saved = await save("zach", move, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual((await picksOf("chloe")).cases, {});
    assert.deepEqual(workRows(), rows);
    assert.equal((await restoreBefore()).status, 200);
    assert.deepEqual((await picksOf("chloe")).cases, { "cs-1": "ca-1" });
  });

  test("a written answer's box moved to another written answer asks; one in boxes turned into one box, or back, once written in, is refused", async () => {
    const doc = stored();
    const wa = blockIn(doc.blocks, "wa-1");
    wa.boxes = [
      { id: "wb-1", label: "Your number", hint: "" },
      { id: "wb-2", label: "Your reasons", hint: "" },
    ];
    wa.words = null;
    world.db.seed(W3, doc);
    const { text: _oneBox, ...answer } = world.db.read(`courseExerciseResponses/${RUN.agi}__farah__w03__wa-1`);
    world.db.seed(`courseExerciseResponses/${RUN.agi}__farah__w03__wa-1`, { ...answer, words: 4, boxes: { "wb-1": "Sixty percent.", "wb-2": "Three reasons." } });
    const rows = workRows();
    const move = (held) => {
      const [wb2] = blockIn(held.blocks, "wa-1").boxes.splice(1, 1);
      blockIn(held.blocks, "pt-4").blocks.push({ ...structuredClone(blockIn(held.blocks, "wa-1")), id: "wa-new0000001", boxes: [wb2] });
    };
    const asked = await save("zach", move);
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.people, row.line]), [
      ["wa-1", "moved", 1, "a box of the written answer “Will your pack’s question come true by next year?”, now in another block (1 person)"],
    ]);
    const before = everything();
    const oneBox = await save("zach", (held) => {
      const answer = blockIn(held.blocks, "wa-1");
      answer.boxes = [];
      answer.words = { min: 200, max: 300 };
    });
    assert.deepEqual([oneBox.status, oneBox.body.error], [409, SAVE_WORDS.answerReshaped(1)]);
    assert.equal(everything(), before, "nothing written");
    const saved = await save("zach", move, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(workRows(), rows, "Farah's words, both boxes, kept on Farah's answer's row");
  });

  test("a labelled box taken out after the yes: the words in it are counted in the question, and kept and shown when the person then empties every box left", async () => {
    const doc = stored();
    const wa = blockIn(doc.blocks, "wa-1");
    wa.boxes = [
      { id: "wb-1", label: "Your number", hint: "" },
      { id: "wb-2", label: "Your reasons", hint: "" },
    ];
    wa.words = null;
    world.db.seed(W3, doc);
    const ROW = `courseExerciseResponses/${RUN.agi}__farah__w03__wa-1`;
    // Farah's draft in both boxes, never sent; the clock is before Group B's session, so no other line keeps a version.
    const { text: _oneBox, ...answer } = world.db.read(ROW);
    world.db.seed(ROW, { ...answer, words: 4, boxes: { "wb-1": "Sixty percent.", "wb-2": "Three reasons." }, firstSentAt: null, submittedAt: null });
    const dropBox = (held) => {
      blockIn(held.blocks, "wa-1").boxes.splice(1, 1);
    };

    const asked = await save("zach", dropBox);
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(
      asked.body.takesOut.map((row) => [row.blockId, row.change, row.people]),
      [["wa-1", "items", 1]],
      "the question counts Farah's words in the box taken out",
    );
    const saved = await save("zach", dropBox, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(blockIn(stored().blocks, "wa-1").boxes.map((box) => box.id), ["wb-1"]);
    assert.equal(world.db.read(ROW).boxes["wb-2"], "Three reasons.", "the Save writes nobody's row");

    // Farah empties every box the answer still asks for.
    const emptied = await ask("farah", R.answer.PUT, { runId: RUN.agi, answerId: "wa-1" }, { body: { weekId: "w03", boxes: { "wb-1": "" } } });
    assert.equal(emptied.status, 200, JSON.stringify(emptied.body));
    const row = world.db.read(ROW);
    assert.ok(row, "Farah's row is still stored");
    const kept = (row.earlierVersions ?? []).find((version) => (version.reasons ?? []).includes("shape"));
    assert.ok(kept, `no version kept because the block changed:\n${JSON.stringify(row, null, 2)}`);
    assert.equal(kept.boxes?.["wb-2"], "Three reasons.", "the words of the box taken out are kept");

    // Shown above the box: what Farah's own read hands the card, and what the card draws from it.
    const mine = await ask("farah", R.mine.GET, { runId: RUN.agi }, { query: "?week=3" });
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    const own = mine.body.responses.find((each) => each.exerciseId === "wa-1");
    assert.ok(own?.written?.keptShapes?.some((version) => version.boxes?.["wb-2"] === "Three reasons."), "Farah's own read carries the kept words");
    const drawn = wordsBeforeTheChange(blockIn(stored().blocks, "wa-1"), own, own);
    // First the words where the answer no longer asks; then, for the box left empty, the words that same version kept of it.
    assert.deepEqual(
      drawn.map((each) => each.boxes),
      [{ "wb-2": "Three reasons." }, { "wb-1": "Sixty percent." }],
      "the card draws the box taken out's words above the box",
    );
  });

  test("a written answer in one box turned into labelled boxes once somebody wrote in it is refused in words that say what to do; before anybody has, it saves", async () => {
    const before = everything();
    const boxes = (held, id) => {
      const answer = blockIn(held.blocks, id);
      answer.boxes = [
        { id: "wb-new0000001", label: "Your number", hint: "" },
        { id: "wb-new0000002", label: "Your reasons", hint: "" },
      ];
      answer.words = null;
    };
    const refused = await save("zach", (held) => boxes(held, "wa-1"));
    assert.deepEqual([refused.status, refused.body.error], [409, SAVE_WORDS.answerReshaped(1)]);
    assert.equal(
      refused.body.error,
      "A written answer can’t change between one box and labelled boxes once somebody has written in it, and 1 person has: " +
        "their words fit the way it was asked. Add a new written answer instead, and take this one out.",
    );
    assert.equal(everything(), before);
    const saved = await save("zach", (held) => boxes(held, "wa-s1"), { weekId: "w04" });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(blockIn(stored("w04").blocks, "wa-s1").boxes.length, 2);
  });

  test("a first word typed into a written answer while a Save changing its shape is being saved is read inside the save, which is refused", async () => {
    const week = await open("zach", "w04");
    const typed = `courseExerciseResponses/${RUN.agi}__kofi__w04__wa-s1`;
    // Kofi's first words land after the question was worked out, while the save is in progress.
    world.db.beforeCommit = () =>
      world.db.seed(typed, { runId: RUN.agi, uid: "kofi", weekId: "w04", weekNumber: 4, exerciseId: "wa-s1", responseType: "text", text: "Because it can lie.", words: 4 });
    const pageAndHistory = () => JSON.stringify([stored("w04"), historyOf("w04")]);
    const before = pageAndHistory();
    const refused = await save(
      "zach",
      (held) => {
        const answer = blockIn(held.blocks, "wa-s1");
        answer.boxes = [
          { id: "wb-new0000001", label: "Your reason", hint: "" },
          { id: "wb-new0000002", label: "What would change it", hint: "" },
        ];
        answer.words = null;
      },
      { weekId: "w04", opened: week },
    );
    world.db.beforeCommit = null;
    assert.deepEqual([refused.status, refused.body.error], [409, SAVE_WORDS.answerReshaped(1)]);
    assert.equal(pageAndHistory(), before, "nothing written");
    assert.equal(world.db.read(typed).text, "Because it can lie.", "and Kofi's words are there, in the shape they were written");
  });

  test("a pick taken out of a Choose one that stays is warned about as a move is; a pack moved that nobody picked has no warning", async () => {
    const asked = await save("zach", (held) => {
      const co2 = blockIn(held.blocks, "co-2");
      co2.packs = [co2.packs[1], { ...structuredClone(co2.packs[1]), id: "pk-new0000005", name: "Forecasting in teams" }];
    });
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.line]), [
      ["co-2", "items", "a pack of the choice of packs “one short guide that fits you” (1 person; a new pick in this block replaces theirs)"],
    ]);
    // Ticked but never picked: nothing a new pick would replace.
    world.db.seed(`courseProgress/${RUN.agi}__chloe__pk-5`, { runId: RUN.agi, uid: "chloe", weekNumber: 3, itemKind: "material", itemId: "pk-5", completed: true, completedAt: T_WROTE });
    const ticked = await save("zach", (held) => {
      const co2 = blockIn(held.blocks, "co-2");
      co2.packs = [co2.packs[0], { ...structuredClone(co2.packs[1]), id: "pk-new0000006", name: "Forecasting in teams" }];
    });
    assert.deepEqual(ticked.body.takesOut.map((row) => row.line), ["a pack of the choice of packs “one short guide that fits you” (1 person)"]);
  });

  test("a task that no longer asks for a link, or for a short answer, asks by the people who left one; the row is kept", async () => {
    world.db.seed(`courseExerciseResponses/${RUN.agi}__kofi__w04__tk-s1`, {
      runId: RUN.agi,
      uid: "kofi",
      weekId: "w04",
      weekNumber: 4,
      exerciseId: "tk-s1",
      kind: "task",
      responseType: "link",
      linkUrl: "https://docs.google.com/document/d/made-up",
      text: "I called it the counter.",
      firstSentAt: T_WROTE,
      submittedAt: null,
      reviewStatus: "unreviewed",
    });
    const rows = workRows();
    for (const [closes, line] of [
      ["answer", "the task “Name a pattern”, which no longer asks for a link (1 person)"],
      ["link", "the task “Name a pattern”, which no longer asks for a short answer (1 person)"],
      ["tick", "the task “Name a pattern”, which no longer asks for a link or a short answer (1 person)"],
    ]) {
      const change = (held) => {
        const task = blockIn(held.blocks, "tk-s1");
        task.closes = closes;
        if (closes === "answer" || closes === "tick") task.linkLabel = "";
        if (closes === "link" || closes === "tick") {
          task.question = "";
          task.answerWords = null;
        }
      };
      const asked = await save("zach", change, { weekId: "w04" });
      assert.equal(asked.status, 409, `${closes}: ${JSON.stringify(asked.body)}`);
      assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.line]), [["tk-s1", "shape", line]], closes);
    }
    const change = (held) => {
      const task = blockIn(held.blocks, "tk-s1");
      task.closes = "answer";
      task.linkLabel = "";
    };
    const asked = await save("zach", change, { weekId: "w04" });
    const saved = await save("zach", change, { weekId: "w04", extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(workRows(), rows, "the link and the answer, kept on Kofi's row");
  });

  test("a session in pairs whose words no longer pair people asks, by the people paired; the pairs are kept", async () => {
    const doc = stored();
    const before = (words) => [{ type: "p", runs: [{ text: "Before you come (about 5 minutes).", bold: true }, { text: words }] }];
    blockIn(doc.blocks, "is-1").beforeYouCome = before(" You’ll work in pairs, so bring a laptop if you have one.");
    world.db.seed(W3, doc);
    world.db.seed(`coursePairs/${RUN.agi}__${B}__chloe__is-1`, { runId: RUN.agi, groupId: B, uid: "chloe", blockId: "is-1", pair: 1, laptop: true });
    world.db.seed(`coursePairs/${RUN.agi}__${B}__kofi__is-1`, { runId: RUN.agi, groupId: B, uid: "kofi", blockId: "is-1", pair: 1, laptop: false });
    const rows = workRows();
    const change = (held) => (blockIn(held.blocks, "is-1").beforeYouCome = before(" Bring your number on a slip of paper."));
    const asked = await save("zach", change);
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.people, row.line]), [
      ["is-1", "shape", 2, "In the session, which no longer pairs people (2 people)"],
    ]);
    const saved = await save("zach", change, { extra: { confirmTakesOut: asked.body.confirm } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(workRows(), rows);
  });

  test("moves that lose nothing ask nothing: a prompt, a reading and a pack nobody picked, each found by its own id wherever it goes", async () => {
    const saved = await save("zach", (held) => {
      const [rp1] = blockIn(held.blocks, "rs-1").prompts.splice(0, 1);
      blockIn(held.blocks, "rs-2").prompts.push(rp1);
      const co2 = blockIn(held.blocks, "co-2");
      const [pk4, pk5] = co2.packs;
      co2.packs = [pk4, { ...structuredClone(pk5), id: "pk-new0000003", name: "Forecasting in teams" }];
      blockIn(held.blocks, "pt-5").blocks.splice(1, 0, { ...structuredClone(co2), id: "co-new0000002", title: "another short guide", packs: [pk5, { ...structuredClone(pk5), id: "pk-new0000004", name: "Forecasting alone" }] });
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(await countsOf("rs-2"), { ticks: 0, answers: 1, sent: 0 }, "Chloe's reflection is with its prompt, in its new block");
  });
});

// ---------------------------------------------------------------------------
// 13. Minutes and a section's Due, under a Save
// ---------------------------------------------------------------------------

describe("13. a Save is settled and held to a sent answer's rule, as every save of a week's blocks is", () => {
  /** Every `minutes` key in a week's blocks, wherever it sits, by the id of what holds it. */
  function minutesIn(blocks) {
    const out = [];
    const each = (holder) => {
      if (holder && typeof holder === "object" && "minutes" in holder) out.push([holder.id, holder.type ?? "pack", holder.minutes]);
    };
    for (const block of blocks) {
      each(block);
      if (block.type === "chooseOne") block.packs.forEach(each);
      if (block.type === "part") {
        for (const child of block.blocks) {
          each(child);
          if (child.type === "chooseOne") child.packs.forEach(each);
        }
      }
    }
    return out;
  }

  test("a section's time and a reading's follow the minutes set on its blocks, and the answer says each in the paste's own words", async () => {
    const saved = await save(
      "zach",
      (held) => {
        blockIn(held.blocks, "src-s1").minutes = 20;
        blockIn(held.blocks, "src-s2").minutes = 25;
      },
      { weekId: "w04" },
    );
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const week = stored("w04").blocks;
    assert.deepEqual(
      [blockIn(week, "pt-s1").time, blockIn(week, "src-s1").time, blockIn(week, "src-s2").time],
      ["About 45 minutes", "20 minutes", "About 25 minutes"],
      "the section follows its sum; a reading's own words stay while they say its number",
    );
    // CHANGED ON PURPOSE: the editor's Save names a section by the editor's word ("Section 1"); the paste keeps "Part".
    assert.deepEqual(saved.body.timesWritten, [
      "The reading “A second made-up piece” said “20 minutes”; its time mark says 25 minutes, so its time is “About 25 minutes” now.",
      "Section 1 said “About 40 minutes”; what it holds adds up to “About 45 minutes”, which is its time now.",
    ]);
    assert.deepEqual(saved.body.blocks, week, "the answer hands back the week as settled and stored");
    assert.equal(saved.body.mark, (await open("zach", "w04")).mark);
  });

  test("a reading taken out of a numbered section changes the section's written time, said in the paste's words; the record's line counts the section as changed", async () => {
    const numbered = await save(
      "zach",
      (held) => {
        blockIn(held.blocks, "src-s1").minutes = 20;
        blockIn(held.blocks, "src-s2").minutes = 25;
      },
      { weekId: "w04" },
    );
    assert.equal(numbered.status, 200, JSON.stringify(numbered.body));
    const saved = await save("zach", (held) => takeOut(held.blocks, "src-s2"), { weekId: "w04" });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(blockIn(stored("w04").blocks, "pt-s1").time, "About 20 minutes");
    // CHANGED ON PURPOSE: "Section 1", the editor's word (was "Part 1").
    assert.deepEqual(saved.body.timesWritten, ["Section 1 said “About 45 minutes”; what it holds adds up to “About 20 minutes”, which is its time now."]);
    assert.equal(saved.body.summary, "Changed: 1 · Removed: 1");
    assert.equal(historyOf("w04").at(-1).summary, "Changed: 1 · Removed: 1");
  });

  test("a section's time typed by hand that its minutes put back saves nothing, and the answer says the time it wrote in its place", async () => {
    const numbered = await save(
      "zach",
      (held) => {
        blockIn(held.blocks, "src-s1").minutes = 20;
        blockIn(held.blocks, "src-s2").minutes = 25;
      },
      { weekId: "w04" },
    );
    assert.equal(numbered.status, 200, JSON.stringify(numbered.body));
    const before = everything();
    const typed = await save("zach", (held) => (blockIn(held.blocks, "pt-s1").time = "About 60 minutes"), { weekId: "w04" });
    assert.equal(typed.status, 200, JSON.stringify(typed.body));
    assert.equal(typed.body.saved, false);
    assert.equal(typed.body.summary, "Nothing changed, so nothing was saved.");
    assert.deepEqual(typed.body.timesWritten, ["Section 1 said “About 60 minutes”; what it holds adds up to “About 45 minutes”, which is its time now."]);
    assert.equal(everything(), before, "nothing is written");
  });

  test("a written answer in a section with a Due takes the section's, whatever due it is sent with; a Save that sets none settles nothing", async () => {
    const kept = await save("zach", (held) => (blockIn(held.blocks, "pt-s4").due = "atSession"), { weekId: "w04" });
    assert.equal(kept.status, 200, JSON.stringify(kept.body));
    assert.deepEqual([blockIn(stored("w04").blocks, "pt-s4").due, blockIn(stored("w04").blocks, "wa-s1").due], ["atSession", "atSession"]);
    const followed = await save(
      "zach",
      (held) => {
        blockIn(held.blocks, "pt-s4").due = "dayBefore";
        blockIn(held.blocks, "wa-s1").due = "dayBefore";
      },
      { weekId: "w04" },
    );
    assert.equal(followed.status, 200, JSON.stringify(followed.body));
    assert.deepEqual([blockIn(stored("w04").blocks, "pt-s4").due, blockIn(stored("w04").blocks, "wa-s1").due], ["dayBefore", "dayBefore"]);
    // A Save of words alone leaves every time and due as it was stored.
    const before = structuredClone(stored("w03").blocks);
    const words = await save("zach", (held) => (blockIn(held.blocks, "tx-before").heading = "Before you come"));
    assert.equal(words.status, 200, JSON.stringify(words.body));
    assert.deepEqual(words.body.timesWritten, []);
    blockIn(before, "tx-before").heading = "Before you come";
    assert.deepEqual(stored("w03").blocks, before);
  });

  test("an answer's own due changed where its section sets one is refused in the Change panel's words, and nothing is written", async () => {
    const before = everything();
    const answer = await save(
      "zach",
      (held) => {
        blockIn(held.blocks, "pt-s4").due = "before";
        blockIn(held.blocks, "wa-s1").due = "atSession";
      },
      { weekId: "w04" },
    );
    assert.deepEqual([answer.status, answer.body.error], [400, EDIT_REFUSAL.dueOnSection]);
    assert.equal(everything(), before);
  });

  test("once anybody has sent a written answer, its section's Due can't change what it is due by: set on its section, or by moving it into a section with another Due", async () => {
    const before = everything();
    // Farah has sent the written answer, due by the end of the day before; Part 4 holds it and sets no Due.
    const onItsSection = await save("zach", (held) => (blockIn(held.blocks, "pt-4").due = "before"));
    assert.deepEqual([onItsSection.status, onItsSection.body.error], [409, EDIT_REFUSAL.dueAfterSent(1)]);
    const moveInto = (due) => (held) => {
      const answer = takeOut(held.blocks, "wa-1");
      const pt1 = blockIn(held.blocks, "pt-1");
      pt1.due = due;
      pt1.blocks.push(answer);
      blockIn(held.blocks, "pt-4").blocks.push(text("tx-new0000001", "Your answer now sits in Part 1."));
    };
    const moved = await save("zach", moveInto("before"));
    assert.deepEqual([moved.status, moved.body.error], [409, EDIT_REFUSAL.dueAfterSent(1)]);
    assert.equal(everything(), before, "nothing written by either refusal");
    // The same Due it was sent against, on its own section or on the one it moves into, keeps its rule: saved.
    const same = await save("zach", (held) => (blockIn(held.blocks, "pt-4").due = "dayBefore"));
    assert.equal(same.status, 200, JSON.stringify(same.body));
    const movedSame = await save("zach", moveInto("dayBefore"));
    assert.equal(movedSame.status, 200, JSON.stringify(movedSame.body));
    assert.equal(blockIn(blockIn(stored().blocks, "pt-1").blocks, "wa-1").due, "dayBefore");
  });

  test("a change to a section's Due, or to minutes, hides nobody's work: the Save asks nothing, and every row stays as it was", async () => {
    const rows = workRows();
    const saved = await save("zach", (held) => {
      // Part 1 holds Chloe's tick and reflection, Part 5 Kofi's pick, Part 4 Farah's sent answer.
      blockIn(held.blocks, "src-1").minutes = 15;
      blockIn(held.blocks, "src-7").minutes = 5;
      blockIn(held.blocks, "rs-1").minutes = 10;
      blockIn(held.blocks, "pt-1").due = "before";
      const co2 = blockIn(held.blocks, "co-2");
      co2.packs[0].minutes = 10;
      co2.packs[1].minutes = 15;
      blockIn(held.blocks, "pt-5").due = "atSession";
      blockIn(held.blocks, "pt-4").due = "dayBefore";
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.saved, true);
    assert.equal(blockIn(stored().blocks, "pt-1").time, "About 30 minutes");
    assert.equal(historyOf().at(-1).work.takenOut, 0);
    assert.deepEqual(workRows(), rows);
  });

  test("a This week of its own is never brought onto a week drawn in sections; a week stored with its author's own keeps it", async () => {
    const before = everything();
    const answer = await save(
      "zach",
      (held) => {
        held.blocks.unshift({
          id: "tw-new0000001",
          type: "thisWeek",
          rows: [{ type: "task", what: "Part 1 below: two readings", time: "About 40 minutes", when: "before", whenText: "", covers: ["pt-s1"] }],
          total: "",
          note: [],
        });
      },
      { weekId: "w04" },
    );
    assert.deepEqual([answer.status, answer.body.error], [400, SAVE_WORDS.thisWeekWorkedOut]);
    assert.equal(everything(), before);
    const own = await save("zach", (held) => (blockIn(held.blocks, "tw-1").rows[0].time = "About 60 minutes"));
    assert.equal(own.status, 200, JSON.stringify(own.body));
    assert.equal(blockIn(stored().blocks, "tw-1").rows[0].time, "About 60 minutes");
  });

  test("the round trip: a week with minutes, a section's Due, and In the session and Go further inside a section, saved, read and saved again, is the same document", async () => {
    const saved = await save("zach", (held) => {
      const pt1 = blockIn(held.blocks, "pt-1");
      pt1.due = "before";
      blockIn(held.blocks, "src-1").minutes = 15;
      blockIn(held.blocks, "src-7").minutes = 5;
      blockIn(held.blocks, "rs-1").minutes = 10;
      const session = takeOut(held.blocks, "is-1");
      session.minutes = 20;
      pt1.blocks.push(session, takeOut(held.blocks, "gf-1"));
      const co2 = blockIn(held.blocks, "co-2");
      co2.packs[0].minutes = 10;
      co2.packs[1].minutes = 15;
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const first = structuredClone(stored());
    const pt1 = blockIn(first.blocks, "pt-1");
    assert.deepEqual(
      [pt1.due, pt1.time, pt1.blocks.map((block) => block.id)],
      ["before", "About 50 minutes", ["src-1", "src-7", "rs-1", "is-1", "gf-1"]],
      "stored as sent, settled: In the session and Go further inside the section, its time its sum",
    );
    assert.deepEqual(
      minutesIn(first.blocks).sort(),
      [
        ["is-1", "inTheSession", 20],
        ["pk-4", "pack", 10],
        ["pk-5", "pack", 15],
        ["rs-1", "reflection", 10],
        ["src-1", "source", 15],
        ["src-7", "source", 5],
      ],
      "minutes only where set, never a key for none",
    );
    // Read it as the editor does, and save exactly that again.
    const all = everything();
    const again = await save("zach");
    assert.deepEqual([again.status, again.body.saved, again.body.summary], [200, false, SAVE_WORDS.nothing]);
    assert.equal(everything(), all, "the same document: nothing written, no record added");
    assert.deepEqual(stored(), first);
  });
});
