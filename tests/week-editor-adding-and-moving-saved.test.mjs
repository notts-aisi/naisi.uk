/**
 * ADDING, MOVING, DUPLICATING AND REMOVING, SAVED: the week editor's moves
 * (`src/lib/courses/weekEditor/moves.ts`) made in the page's own store and
 * sent by its own Save body (`saveBodyOf`) through the real Save route, each
 * as the programme's lead and as an admin, on AGI Strategy's run
 * (`tests/lib/memberPagesWorld.mjs`): week 3 written as blocks
 * (`syntheticWeekBlocks`) with Chloe's reflection on its first stop, week 4
 * in sections (`sectionedWeekBlocks`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *  1. A reading added in a section and filled, saved: drawn on the member's
 *     week page. A section added and titled, saved: drawn there too.
 *  2. A task somebody left a link on, moved to another section and saved:
 *     no question, their row untouched, the link theirs to read as before.
 *  3. A reflection somebody wrote in, duplicated and saved: no question; the
 *     copy has new ids and nobody's answers.
 *  4. A reflection somebody wrote in, taken out: the page's line says so and
 *     Put it back gives the week as it was; taken out and saved, the Save
 *     asks first, the yes saves it with every row untouched, and a restore
 *     brings it back with its answer counted.
 *  5. The same moved week sent by a member on the run, and by the lead of
 *     another programme: refused, and nothing written.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { NOW, RUN, makeMemberPagesWorld } from "./lib/memberPagesWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";

const w = await makeMemberPagesWorld("__weekEditorMovesSaved");
const { world, courseRoute, loadTs } = w;
const R = {
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  editor: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "editor"),
  compare: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]"),
  restore: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]", "restore"),
  mine: await courseRoute("runs", "[runId]", "my-exercises"),
};
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const moves = await loadTs(join("lib", "courses", "weekEditor", "moves.ts"));
const { saveMarkOf } = await loadTs(join("lib", "courses", "weekEdit", "saveWeek.ts"));
const { SAVE_STORES } = await loadTs(join("lib", "courses", "weekEdit", "stillShown.ts"));

mock.timers.enable({ apis: ["Date"], now: NOW });

const weekPath = (weekId) => `courseRuns/${RUN.agi}/weeks/${weekId}`;
const at = (weekId) => ({ runId: RUN.agi, weekId });
const T_WROTE = new Date("2026-11-12T10:00:00Z");
const WORK = Object.keys(SAVE_STORES).map((name) => `${name}/`);
const workRows = () =>
  Object.fromEntries(
    world.db
      .paths()
      .filter((path) => WORK.some((prefix) => path.startsWith(prefix)))
      .sort()
      .map((path) => [path, JSON.stringify(world.db.read(path))]),
  );

/** One request as `who`. */
async function ask(who, handler, params, { body, query = "" } = {}) {
  world.user = w.sessionOf(who);
  world.course = true;
  const init = { method: handler.name, headers: { "Content-Type": "application/json" } };
  if (body !== undefined) init.body = JSON.stringify(body);
  try {
    const response = await handler(new Request(`https://naisi.invalid/api${query}`, init), { params: Promise.resolve(params) });
    return { status: response.status, body: structuredClone(response.body) };
  } finally {
    world.course = false;
  }
}

/** The week as the editor's page opens it, in the page's own store. */
async function opened(who, weekId) {
  const view = await ask(who, R.editor.GET, at(weekId));
  assert.equal(view.status, 200, JSON.stringify(view.body));
  const summary = world.db.read(weekPath(weekId))?.summary ?? "";
  return store.openEditor({ title: view.body.title, summary, blocks: view.body.blocks, mark: saveMarkOf({ title: view.body.title, summary, blocks: view.body.blocks }) });
}

/** The store after a move: the list, and the block chosen with it, as the page hands them over. */
const replaced = (state, next, select) => store.editorReducer(state, { type: "replaceBlocks", blocks: next, select });
const typed = (state, id, change) => store.editorReducer(state, { type: "setBlock", id, next: change(moves.findBlock(state.blocks, id).block) });

/** Save the store's week as `who`, as the page sends it. */
async function saved(who, weekId, state, confirm = null) {
  const built = store.saveBodyOf(state, confirm);
  assert.ok(built.ok, JSON.stringify(built));
  return ask(who, R.save.PUT, at(weekId), { body: built.body });
}

/** The editor's counts beside each block. */
async function countsIn(weekId) {
  const view = await ask("zach", R.editor.GET, at(weekId));
  return Object.fromEntries(view.body.items.map((item) => [item.blockId, item.counts]));
}

/** Week 3's words a member reads on their week page. */
async function memberReads(who, weekNumber) {
  await w.asBrowser(who);
  return w.weekPage(who, weekNumber).text;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset();
  world.db.seed(weekPath("w03"), syntheticWeekDoc({ weekNumber: 3 }));
  world.db.seed(weekPath("w04"), syntheticWeekDoc({ weekNumber: 4, title: "Looking inside", blocks: sectionedWeekBlocks() }));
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
  world.db.seed(`courseExerciseResponses/${RUN.agi}__chloe__w04__tk-s1`, {
    runId: RUN.agi,
    uid: "chloe",
    weekId: "w04",
    weekNumber: 4,
    exerciseId: "tk-s1",
    kind: "task",
    responseType: "text",
    linkUrl: "https://docs.google.com/document/d/made-up-notes",
    text: "A made-up name, fairly sure.",
    firstWrittenAt: T_WROTE,
    updatedAt: T_WROTE,
    firstSentAt: T_WROTE,
    sentAt: T_WROTE,
    submittedAt: T_WROTE,
  });
});

const WHO = [
  ["claudia", "the programme's lead"],
  ["zach", "an admin"],
];

describe("adding, moving, duplicating and removing, saved", () => {
  for (const [who, what] of WHO) {
    test(`${what}: a reading added at a section's foot and filled, saved, is drawn on the member's week page`, async () => {
      let state = await opened(who, "w03");
      const section = state.blocks.find((block) => block.id === "pt-1");
      const made = moves.addBlock(state.blocks, { sectionId: "pt-1", index: section.blocks.length }, "source");
      state = replaced(state, made.blocks, made.id);
      assert.equal(state.selected, made.id, "chosen as it is added");
      // As its form fills it.
      state = typed(state, made.id, (block) => ({ ...block, title: "A third made-up piece", url: "https://example.com/third" }));
      const answer = await saved(who, "w03", state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(answer.body.saved, true);
      const part = world.db.read(weekPath("w03")).blocks.find((block) => block.id === "pt-1");
      assert.equal(part.blocks.at(-1).title, "A third made-up piece", "exactly where it was added");
      assert.equal(world.db.read(weekPath("w03")).updatedByUid, who);
      assert.ok((await memberReads("chloe", 3)).includes("A third made-up piece"));
    });

    test(`${what}: a section added from the rail and titled, saved, is drawn on the member's week page`, async () => {
      let state = await opened(who, "w03");
      const made = moves.addSection(state.blocks);
      state = replaced(state, made.blocks, made.id);
      assert.ok(!store.saveBodyOf(state).ok, "untitled, the page says what is missing before anything is sent");
      state = typed(state, made.id, (block) => ({ ...block, title: "A section added on the page" }));
      const answer = await saved(who, "w03", state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      const stored = world.db.read(weekPath("w03")).blocks;
      assert.equal(stored.findLastIndex((block) => block.type === "part"), stored.findIndex((block) => block.title === "A section added on the page"));
      assert.ok((await memberReads("chloe", 3)).includes("A section added on the page"));
    });

    test(`${what}: a task somebody left a link on, moved to another section: no question, their row untouched, their link theirs to read`, async () => {
      const rows = workRows();
      const before = await countsIn("w04");
      let state = await opened(who, "w04");
      const targets = moves.moveTargets(state.blocks, "tk-s1", (id) => before[id]?.sent ?? 0);
      assert.ok(targets.find((target) => target.sectionId === "pt-s1" && target.off === null));
      state = replaced(state, moves.moveToSection(state.blocks, "tk-s1", "pt-s1"), "tk-s1");
      const answer = await saved(who, "w04", state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(answer.body.saved, true, "no question: a move keeps every id");
      const stored = world.db.read(weekPath("w04")).blocks;
      assert.ok(stored.find((block) => block.id === "pt-s1").blocks.some((block) => block.id === "tk-s1"), "in its new section, its id kept");
      assert.deepEqual(workRows(), rows, "nobody's row touched");
      assert.deepEqual((await countsIn("w04"))["tk-s1"], before["tk-s1"]);
      const mine = await ask("chloe", R.mine.GET, { runId: RUN.agi }, { query: "?week=4" });
      assert.equal(mine.status, 200, JSON.stringify(mine.body));
      assert.equal(mine.body.responses.find((each) => each.exerciseId === "tk-s1")?.linkUrl, "https://docs.google.com/document/d/made-up-notes");
    });

    test(`${what}: a reflection somebody wrote in, duplicated: no question; the copy has new ids and nobody's answers`, async () => {
      const rows = workRows();
      let state = await opened(who, "w03");
      const made = moves.duplicate(state.blocks, "rs-1");
      state = replaced(state, made.blocks, made.id);
      const answer = await saved(who, "w03", state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(answer.body.saved, true);
      const part = world.db.read(weekPath("w03")).blocks.find((block) => block.id === "pt-1");
      const at = part.blocks.findIndex((block) => block.id === "rs-1");
      const copy = part.blocks[at + 1];
      assert.equal(copy.type, "reflection");
      assert.notEqual(copy.id, "rs-1");
      assert.notEqual(copy.prompts[0].id, "rp-1");
      assert.equal(copy.prompts[0].text, part.blocks[at].prompts[0].text);
      const counts = await countsIn("w03");
      assert.equal(counts["rs-1"].answers, 1, "the original keeps its answer");
      assert.equal(counts[copy.id]?.answers ?? 0, 0, "the copy has none");
      assert.deepEqual(workRows(), rows);
    });

    test(`${what}: a reflection somebody wrote in, taken out: the line and Put it back; saved, the Save asks first, keeps every row and a restore brings it back`, async () => {
      const counts = await countsIn("w03");
      const countsOf = (id) => counts[id] ?? { ticks: 0, answers: 0, sent: 0 };
      let state = await opened(who, "w03");
      const stored = state.stored.blocks;
      const without = moves.remove(state.blocks, "rs-1");
      const [item] = moves.takenOut(without, stored);
      assert.match(moves.takenOutLine(item, without, countsOf), /comes out when you save\. 1 answer is written in it; the Save will ask first\. What you typed into it since you last saved isn’t kept\.$/);
      assert.deepEqual(moves.putBack(without, stored, "rs-1"), stored, "Put it back: the week as last saved");

      const rows = workRows();
      state = replaced(state, without, null);
      const asked = await saved(who, "w03", state);
      assert.equal(asked.status, 409, JSON.stringify(asked.body));
      assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.people]), [["rs-1", 1]]);
      const yes = await saved(who, "w03", state, asked.body.confirm);
      assert.equal(yes.status, 200, JSON.stringify(yes.body));
      assert.ok(!moves.findBlock(world.db.read(weekPath("w03")).blocks, "rs-1"));
      assert.deepEqual(workRows(), rows, "nothing deleted: Chloe's answer is kept");

      const compared = await ask(who, R.compare.GET, { ...at("w03"), saveId: "s000001" });
      const restored = await ask(who, R.restore.POST, { ...at("w03"), saveId: "s000001" }, { body: { base: compared.body.restore.base } });
      assert.equal(restored.status, 200, JSON.stringify(restored.body));
      assert.ok(moves.findBlock(world.db.read(weekPath("w03")).blocks, "rs-1"), "back, with its id");
      assert.equal((await countsIn("w03"))["rs-1"].answers, 1, "and her answer counted again");
    });
  }

  for (const [who, what] of [
    ["chloe", "a member placed on the run"],
    ["tess", "the lead of another programme"],
  ]) {
    test(`${what}: the same moved week sent to the Save is refused, and nothing is written`, async () => {
      let state = await opened("zach", "w04");
      state = replaced(state, moves.moveToSection(state.blocks, "tk-s1", "pt-s1"), "tk-s1");
      const before = JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
      const answer = await saved(who, "w04", state);
      assert.equal(answer.status, 403, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body), ["error"]);
      assert.equal(JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)])), before);
    });
  }
});
