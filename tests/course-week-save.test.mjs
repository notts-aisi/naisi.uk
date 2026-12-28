/**
 * Saving a week from the week editor, whole, in place:
 * `PUT /api/courses/runs/[runId]/weeks/[weekId]/save`, driven as every kind
 * of caller on AGI Strategy's run (`tests/lib/memberPagesWorld.mjs`), with
 * week 3 written as blocks (`tests/lib/weekBlocksFixture.mjs`) and people's
 * work on it: Chloe's tick on Part 1's first source and her reflection,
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
 *  3. A Save from a week that changed since it was opened is refused,
 *     saying who changed it and when, and writes nothing.
 *  4. Ids: kept through every edit and move; a page's own new ones kept; one
 *     missing, unusable, used twice or once used for another kind given a
 *     new one, said, and followed by what points at it; a change of kind
 *     takes the old thing out.
 *  5. The one question: taking out, or changing the kind of, anything
 *     somebody has answered asks first, with the people per block, and
 *     again when the total changed; nothing is deleted, row by row, and a
 *     restore brings every count back.
 *  6. A reading's new link: the same reading keeps its id and ticks; a
 *     different one takes the old out, asked about when ticked; neither said
 *     is refused.
 *  7. A written answer's due rule stays once anybody has sent it.
 *  8. Telling people stays as it is: the `whole` letter, a test to the
 *     presser alone, the newest save only.
 *  9. The paste, the Change panel and restore keep working after a Save.
 * 10. What cannot be stored is refused, and nothing is written.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { account } from "./lib/hubAttendanceWorld.mjs";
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
};
const { weekItems } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { EDIT_REFUSAL, LOCK_WORDS, NOTICE_LETTERS, SAVE_WORDS, TELL_REFUSAL } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { TITLE_EMPTY } = await loadTs(join("lib", "courses", "weekSettings", "words.ts"));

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

/** Every row of people's work, by path, as stored: what no Save may delete or change. */
const WORK = ["courseProgress/", "courseExerciseResponses/", "coursePacksAndCases/", "courseMaterialNotes/"];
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

/** The week as the editor opens it: its mark, blocks, title and summary. */
async function open(who, weekId = "w03") {
  const view = await ask(who, R.editor.GET, at(weekId));
  assert.equal(view.status, 200, JSON.stringify(view.body));
  return { mark: view.body.fingerprint, blocks: view.body.blocks, title: view.body.title, summary: stored(weekId)?.summary ?? "", view: view.body };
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
    assert.deepEqual(ids(page.blocks), ["block:part:pt-a1b2c3d4e5", "block:text:tx-a1b2c3d4e5"], "the page's own ids kept");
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

  test("a duplicate made with the page's own new ids keeps them", async () => {
    const saved = await save("zach", (held) => {
      const copy = structuredClone(blockIn(held.blocks, "rs-1"));
      copy.id = "rs-dup0000001";
      copy.prompts = copy.prompts.map((prompt, i) => ({ ...prompt, id: `rp-dup000000${i + 1}` }));
      blockIn(held.blocks, "pt-2").blocks.push(copy);
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.reminted, []);
    assert.ok(blockIn(stored().blocks, "rs-dup0000001"));
    assert.deepEqual(await countsOf("rs-dup0000001"), { ticks: 0, answers: 0, sent: 0 }, "nobody's answer follows the copy");
    assert.equal(saved.body.summary, "Added: 1");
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
    assert.equal(saved.body.reminted.length, 5);
    assert.equal(saved.body.remintedLine, SAVE_WORDS.reminted(5));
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

  test("an id the week's history once held for another kind is never given to a new kind", async () => {
    const first = await save("zach", (held) => takeOut(held.blocks, "tx-2"));
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const second = await save("zach", (held) => {
      blockIn(held.blocks, "pt-2").blocks.push({ id: "tx-2", type: "reflection", prompts: [{ id: "rp-new0000001", text: "A new question?" }] });
    });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.deepEqual(second.body.reminted.map((entry) => [entry.from, entry.why]), [["tx-2", "otherKind"]]);
    assert.equal(blockIn(stored().blocks, "tx-2"), null);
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
      assert.equal(everything(), before, "asking writes nothing");
      const saved = await save("zach", (held) => takeOut(held.blocks, blockId), { weekId, extra: { confirmTakesOut: 1 } });
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.equal(blockIn(stored(weekId).blocks, blockId), null);
      assert.deepEqual(workRows(), rows, "every row of people's work, exactly as it was");
      assert.ok(historyOf(weekId).at(-1).work.takenOut > 0);
    });
  }

  test("several at once: the list in page order, the people on each, the total; nothing deleted; a restore brings every count back", async () => {
    // Kofi has also ticked the pack he picked, and written in Part 5's plan.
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
    const saved = await save("zach", drop, { extra: { confirmTakesOut: 5 } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    // Nothing deleted, nothing changed: row by row.
    assert.deepEqual(world.db.paths().filter((path) => WORK.some((prefix) => path.startsWith(prefix))).sort(), paths);
    assert.deepEqual(workRows(), rows);
    const record = historyOf().at(-1);
    assert.equal(record.kind, "editor");
    assert.ok(record.work.takenOut >= 5, JSON.stringify(record.work));
    assert.match(record.summary, /^Removed: 5, \d+ answers kept with the people who wrote them$/);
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
    const again = await save("zach", drop, { extra: { confirmTakesOut: 1 } });
    assert.equal(again.status, 409);
    assert.equal(again.body.error, SAVE_WORDS.countChanged);
    assert.equal(again.body.total, 2);
    assert.match(again.body.question, /the reflection “Pick a question you care about\. What is its base…” \(2 people\)/);
    assert.equal(everything(), before);
    const saved = await save("zach", drop, { extra: { confirmTakesOut: 2 } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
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
      "Saving takes out what somebody has answered in one block: a prompt of the reflection “Pick a question you care about. What is its base…” (1 person). " +
        "Their answer is kept and comes back if you restore the version before this save from History.",
    );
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

  test("neither said: refused in the Change panel's words", async () => {
    const before = everything();
    const answer = await save("zach", moveLink);
    assert.deepEqual([answer.status, answer.body.error], [400, EDIT_REFUSAL.sayWhichReading]);
    assert.equal(everything(), before);
  });

  test("a different reading takes the old one out, asked about when ticked, and the new one gets a new id; the tick never moves", async () => {
    const rows = workRows();
    const asked = await save("zach", moveLink, { extra: { readings: { "src-1": "different" } } });
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.line]), [
      ["src-1", "reading", "the reading “A field guide to base rates”, now a different reading (1 person)"],
    ]);
    const saved = await save("zach", moveLink, { extra: { readings: { "src-1": "different" }, confirmTakesOut: 1 } });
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
    const saved = await save("zach", (held) => takeOut(held.blocks, "rs-1"), { extra: { confirmTakesOut: 1 } });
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
    assert.deepEqual(historyOf().map((row) => row.kind), ["found", "editor", "edit", "paste", "restore"]);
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
    assert.deepEqual([unreadable.status, unreadable.body.error], [400, EDIT_REFUSAL.wouldNotRead("A text in Part 2")]);
    const untrimmed = await save("zach", (held) => (blockIn(held.blocks, "src-1").title = "A field guide to base rates "));
    assert.deepEqual([untrimmed.status, untrimmed.body.error], [400, EDIT_REFUSAL.wouldNotRead("A source in Part 1")], "stored exactly as sent, or not at all");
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
