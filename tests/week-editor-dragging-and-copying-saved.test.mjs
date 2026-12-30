/**
 * DRAGGING AND COPYING TO ANOTHER WEEK, SAVED: drops made with the week
 * editor's drag (`src/lib/courses/weekEditor/drag.ts`) in the page's own
 * store and sent by its own Save body through the real Save route; and "Copy
 * to another week" (`CopyToWeek.tsx`) drawn with React's hooks drawn by hand
 * and pressed, its requests answered by the real routes. Each as the
 * programme's lead and as an admin, on AGI Strategy's run
 * (`tests/lib/memberPagesWorld.mjs`): week 3 written as blocks
 * (`syntheticWeekBlocks`), week 4 in sections (`sectionedWeekBlocks`) with
 * Chloe's link on its task.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *  1. A block dragged to another section, and a section dragged among the
 *     sections, saved: no question, every id kept, a section's blocks with
 *     it, nobody's row touched, and the member's week page draws it.
 *  2. Copy to another week: the dialog reads the other week, offers its
 *     sections, and Copy saves the block as typed into that week at once:
 *     at the end of the section chosen, every id new, one history record
 *     there, nobody's work with it, this week untouched; then "Open week N"
 *     goes there, asking first when anything here is unsaved.
 *  3. Refused while somebody else holds that week, in the lock's own words,
 *     with nothing written; said before anything is sent when that week
 *     cannot take it, for each reason its own Save refuses (full, no title
 *     yet, its This week worked out from its sections, written the older
 *     way: each Save's refusal asked of the real route beside it), never in
 *     the Save's words for the week being edited; after a first read that
 *     failed, copied into that week's first section; a week open to the
 *     people taking part says so above Copy, in the dialog's own words
 *     (published alone does not); an answer that never came back (a request
 *     that failed after the Save, or before it, a 5xx, a read that failed
 *     too) is checked against that week and never makes a second copy, a
 *     copy to another week in between included; a Save that saved nothing
 *     says nothing was saved; the editor read's summary, mark, whether
 *     it is open to people and whether it is written the older way, and the
 *     Save, are refused to a member on the run and to the lead of another
 *     programme.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { NOW, RUN, makeMemberPagesWorld } from "./lib/memberPagesWorld.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";

const w = await makeMemberPagesWorld("__weekEditorDragSaved");
const { world, courseRoute, loadTs } = w;
const R = {
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  editor: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "editor"),
  lock: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "lock"),
  mine: await courseRoute("runs", "[runId]", "my-exercises"),
};
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const moves = await loadTs(join("lib", "courses", "weekEditor", "moves.ts"));
const drag = await loadTs(join("lib", "courses", "weekEditor", "drag.ts"));
const copying = await loadTs(join("lib", "courses", "weekEditor", "copy.ts"));
const M = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { WEEK_BLOCK_LIMITS: L } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const { saveMarkOf } = await loadTs(join("lib", "courses", "weekEdit", "saveWeek.ts"));
const { SAVE_STORES } = await loadTs(join("lib", "courses", "weekEdit", "stillShown.ts"));
const { COPY_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "moves.ts"));
const { PANEL_WORDS } = await loadTs(join("lib", "courses", "weekEdit", "pageWords.ts"));
const { EDIT_REFUSAL, SAVE_WORDS } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { TITLE_EMPTY } = await loadTs(join("lib", "courses", "weekSettings", "words.ts"));
const { editWeekPath } = await loadTs(join("lib", "courses", "weekEditor", "paths.ts"));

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
const under = (prefix) =>
  JSON.stringify(
    world.db
      .paths()
      .filter((path) => path.startsWith(prefix))
      .sort()
      .map((path) => [path, world.db.read(path)]),
  );
const NO_SENT = () => 0;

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

/** The week as the editor's page opens it, in the page's own store: its read's summary and mark are the page's own. */
async function opened(who, weekId) {
  const view = await ask(who, R.editor.GET, at(weekId));
  assert.equal(view.status, 200, JSON.stringify(view.body));
  const doc = world.db.read(weekPath(weekId));
  assert.equal(view.body.summary, doc?.summary ?? "");
  assert.equal(view.body.mark, saveMarkOf({ title: view.body.title, summary: view.body.summary, blocks: view.body.blocks }));
  return store.openEditor({ title: view.body.title, summary: view.body.summary, blocks: view.body.blocks, mark: view.body.mark });
}
const replaced = (state, next, select) => store.editorReducer(state, { type: "replaceBlocks", blocks: next, select });
async function saved(who, weekId, state) {
  const built = store.saveBodyOf(state);
  assert.ok(built.ok, JSON.stringify(built));
  return ask(who, R.save.PUT, at(weekId), { body: built.body });
}
async function memberReads(who, weekNumber) {
  await w.asBrowser(who);
  return w.weekPage(who, weekNumber).text;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset();
  world.db.seed(weekPath("w03"), syntheticWeekDoc({ weekNumber: 3 }));
  world.db.seed(weekPath("w04"), syntheticWeekDoc({ weekNumber: 4, title: "Looking inside", blocks: sectionedWeekBlocks() }));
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
  ["claudia", "the programme's lead", "zach"],
  ["zach", "an admin", "claudia"],
];

describe("1. dragged, saved", () => {
  for (const [who, what] of WHO) {
    test(`${what}: the task somebody left a link on, dragged to the start of another section and saved: no question, its id kept, nobody's row touched, drawn on the member's page`, async () => {
      const rows = workRows();
      let state = await opened(who, "w04");
      const target = M.partsOf(state.blocks)[0];
      const place = { sectionId: target.id, index: 0 };
      const { stops } = drag.stopsFor(state.blocks, "tk-s1", NO_SENT);
      assert.ok(stops.some((each) => drag.placeKey(each) === drag.placeKey(place)), "a stop the keyboard reaches");
      state = replaced(state, drag.dropAt(state.blocks, "tk-s1", place, NO_SENT), "tk-s1");
      const answer = await saved(who, "w04", state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(answer.body.saved, true, "no question: a drop keeps every id");
      const stored = world.db.read(weekPath("w04")).blocks;
      assert.equal(stored.find((block) => block.id === target.id).blocks[0].id, "tk-s1", "first in that section");
      assert.deepEqual(workRows(), rows, "nobody's row touched");
      const mine = await ask("chloe", R.mine.GET, { runId: RUN.agi }, { query: "?week=4" });
      assert.equal(mine.body.responses.find((each) => each.exerciseId === "tk-s1")?.linkUrl, "https://docs.google.com/document/d/made-up-notes");
      const task = moves.findBlock(stored, "tk-s1").block;
      assert.ok((await memberReads("chloe", 4)).includes(task.title), "the member's page draws it");
    });

    test(`${what}: the last section dragged to the week's first section's place and saved: its blocks with it, every id kept`, async () => {
      let state = await opened(who, "w04");
      const parts = M.partsOf(state.blocks);
      const last = parts.at(-1);
      const place = { sectionId: null, index: state.blocks.indexOf(parts[0]) };
      state = replaced(state, drag.dropAt(state.blocks, last.id, place, NO_SENT), last.id);
      const answer = await saved(who, "w04", state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      const stored = M.partsOf(world.db.read(weekPath("w04")).blocks);
      assert.equal(stored[0].id, last.id, "now section 1");
      assert.deepEqual(stored[0].blocks.map((block) => block.id), last.blocks.map((block) => block.id));
      assert.deepEqual(stored.map((part) => part.id).sort(), parts.map((part) => part.id).sort());
      assert.ok((await memberReads("chloe", 4)).includes(last.title));
    });
  }
});

// ---------------------------------------------------------------------------
// The copy dialog, drawn and pressed
// ---------------------------------------------------------------------------

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const SHEETS = new Set();
for (const file of walkSource(SRC_DIR)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) SHEETS.add(specifier);
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const HAND = "__weekEditorCopyHand";
const page = { h: createElement, pushed: [], replaced: [] };
globalThis.__weekEditorCopyPage = page;
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    [
      "next/navigation",
      "export function useRouter() { const p = globalThis.__weekEditorCopyPage; return { push(to) { p.pushed.push(to); }, replace(to) { p.replaced.push(to); }, refresh() {}, back() {} }; }",
    ],
    // The kit's dialog is held by its own suite: here its title, its words, what went wrong, and its two presses.
    [
      "@/components/ui/ConfirmDialog",
      "export default function ConfirmDialog(p) { const h = globalThis.__weekEditorCopyPage.h; if (!p.open) return null;\n" +
        "  return h('div', { role: 'dialog' }, h('h2', null, p.title), p.body, p.problem ? h('p', { 'data-problem': 'yes' }, p.problem) : null,\n" +
        "    h('button', { type: 'button', 'data-press': 'quiet', onClick: p.onClose }, p.cancelLabel),\n" +
        "    p.confirmLabel ? h('button', { type: 'button', 'data-press': 'main', disabled: p.ready === false || p.busy === true, onClick: () => { if (p.closeOnConfirm !== false) p.onClose(); p.onConfirm('', p.onClose); } }, p.busy ? p.busyLabel : p.confirmLabel) : null); }",
    ],
    ["@/hooks/useHistoryDismiss", "export function overlayEntryOnTop() { return false; }"],
    ...[...SHEETS].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const CopyToWeek = (await hand.loadTs(join("features", "courses", "weekEditor", "CopyToWeek.tsx"))).default;

const WEEKS = [
  { weekId: "w03", weekNumber: 3 },
  { weekId: "w04", weekNumber: 4 },
];

describe("2 and 3. copy to another week", () => {
  const kept = {};
  let requests;
  /**
   * What goes wrong on the way, for a test that says so: handed each request
   * ("GET editor", "PUT save"), the way to have the real route answer it and
   * the week it is for, it answers, or throws as a lost connection does.
   */
  let trouble = null;
  /** A browser whose requests the real routes answer as `who`. */
  const browser = (who) => {
    requests = [];
    trouble = null;
    for (const name of ["window", "document", "fetch"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.window = { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} };
    globalThis.document = { getElementById: () => null };
    globalThis.fetch = async (url, init = {}) => {
      const method = init.method ?? "GET";
      requests.push(`${method} ${url}`);
      const match = /^\/api\/courses\/runs\/([^/]+)\/weeks\/([^/]+)\/(editor|save)$/.exec(url);
      if (!match) throw new Error(`the dialog asked for ${method} ${url}`);
      const handler = match[3] === "save" ? R.save[method] : R.editor[method];
      const real = async () => {
        const answer = await ask(who, handler, { runId: decodeURIComponent(match[1]), weekId: decodeURIComponent(match[2]) }, { body: init.body ? JSON.parse(init.body) : undefined });
        return { ok: answer.status < 300, status: answer.status, json: async () => answer.body };
      };
      return trouble ? trouble(`${method} ${match[3]}`, real, decodeURIComponent(match[2])) : real();
    };
    page.pushed = [];
    page.replaced = [];
  };
  const restore = () => {
    for (const name of ["window", "document", "fetch"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  };
  const wait = async (renderer) => {
    for (let round = 0; round < 4; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2));
      await renderer.settle();
    }
  };
  const pressOf = (renderer, which) => renderer.elements().find((el) => el.type === "button" && el.props["data-press"] === which);
  const problemOf = (renderer) => renderer.elements().find((el) => el.props?.["data-problem"]);
  /** The copies of `title` week 3 holds now, anywhere in it. */
  const copiesIn3 = (title) => M.allBlocks(world.db.read(weekPath("w03")).blocks).filter((each) => each.title === title).length;
  const LOST = () => new TypeError("the connection was lost");

  /** The dialog for `block` (as typed on week 4's page), drawn and settled. */
  async function dialog(block, { unsaved = false, weeks = WEEKS } = {}) {
    const asked = [];
    const closed = [];
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(
      createElement(CopyToWeek, {
        block,
        page: { runId: RUN.agi, weekId: "w04", weekNumber: 4, weeks, unsaved, leave: (go) => (asked.push("asked"), go()) },
        onClose: () => closed.push("closed"),
      }),
    );
    await wait(renderer);
    return { renderer, asked, closed };
  }
  /** Week 4's reading in its first section, with a title typed and not saved. */
  const typedReading = () => {
    const part = M.partsOf(sectionedWeekBlocks())[0];
    const reading = part.blocks.find((block) => block.type === "source");
    return { ...reading, title: "A piece retitled and not saved" };
  };

  for (const [who, what, other] of WHO) {
    test(`${what}: Copy saves the block as typed into that week at once: at the end of the section chosen, every id new, one record there, nobody's work, this week untouched; then Open week 3`, async () => {
      browser(who);
      try {
        const rows = workRows();
        const here = under(weekPath("w04"));
        const before = world.db.read(weekPath("w03")).blocks;
        const history = () => world.db.paths().filter((path) => path.startsWith(`${weekPath("w03")}/history/`)).length;
        const records = history();
        const block = typedReading();
        const { renderer, asked } = await dialog(block);
        assert.ok(renderer.text().includes(COPY_WORDS.copyToAnotherWeek));
        assert.ok(renderer.text().includes(COPY_WORDS.weekOption(3)) && !renderer.text().includes(COPY_WORDS.weekOption(4)), "the other weeks only, the next first");
        assert.ok(renderer.text().includes(COPY_WORDS.atSectionEnd));
        const sections = M.partsOf(before);
        const select = renderer.elements().filter((el) => el.type === "select")[1];
        assert.deepEqual(select.props.children.map((option) => option.props.value), sections.map((part) => part.id), "week 3's sections, by number");
        await select.props.onChange({ target: { value: sections.at(-1).id } });
        await renderer.settle();
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.deepEqual(requests, [
          `GET /api/courses/runs/${RUN.agi}/weeks/w03/editor`,
          `GET /api/courses/runs/${RUN.agi}/weeks/w03/editor`,
          `PUT /api/courses/runs/${RUN.agi}/weeks/w03/save`,
        ]);
        assert.ok(renderer.text().includes(COPY_WORDS.copiedToSection(3, sections.length)), renderer.text());
        const stored = world.db.read(weekPath("w03")).blocks;
        const into = M.partsOf(stored).at(-1);
        const copy = into.blocks.at(-1);
        assert.equal(copy.type, "source");
        assert.equal(copy.title, "A piece retitled and not saved", "the block as typed");
        assert.notEqual(copy.id, block.id);
        assert.ok(!M.weekItems(sectionedWeekBlocks()).some((item) => item.id === copy.id), "a new id");
        assert.equal(into.blocks.length, sections.at(-1).blocks.length + 1);
        // The Save's own record there; on the week's first save here, the week as it was before is kept first (`history.ts`).
        assert.equal(history(), records + (records === 0 ? 2 : 1), "one record of the Save there");
        assert.equal(world.db.read(weekPath("w03")).updatedByUid, who);
        assert.deepEqual(workRows(), rows, "nobody's work");
        assert.equal(under(weekPath("w04")), here, "this week untouched");
        assert.ok((await memberReads("chloe", 3)).includes("A piece retitled and not saved"), "drawn there at once");
        await pressOf(renderer, "main").props.onClick();
        assert.deepEqual(asked, ["asked"], "the page's own way to leave");
        assert.deepEqual(page.pushed, [editWeekPath(RUN.agi, "w03")]);
      } finally {
        restore();
      }
    });

    test(`${what}: with something unsaved on this page, Open week 3 leaves by the page's question and replaces this page`, async () => {
      browser(who);
      try {
        const { renderer, asked } = await dialog(typedReading(), { unsaved: true });
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        await pressOf(renderer, "main").props.onClick();
        assert.deepEqual(asked, ["asked"]);
        assert.deepEqual(page.replaced, [editWeekPath(RUN.agi, "w03")]);
        assert.deepEqual(page.pushed, []);
      } finally {
        restore();
      }
    });

    test(`${what}: refused while somebody else holds that week, in the lock's own words, and nothing written`, async () => {
      browser(who);
      try {
        const took = await ask(other, R.lock.POST, at("w03"));
        assert.equal(took.status, 200, JSON.stringify(took.body));
        const there = under(weekPath("w03"));
        const { renderer } = await dialog(typedReading());
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        const problem = renderer.elements().find((el) => el.props?.["data-problem"]);
        // The Save's own answer to the same person, for the sentence it gives.
        const direct = await ask(who, R.save.PUT, at("w03"), { body: store.saveBodyOf(await opened(who, "w03")).body });
        assert.equal(direct.status, 409);
        assert.ok(problem, "said");
        assert.equal(JSON.stringify(problem.children), JSON.stringify([direct.body.error]), "the lock's own sentence");
        assert.equal(under(weekPath("w03")), there, "nothing written");
        assert.ok(!renderer.text().includes(COPY_WORDS.copiedToSection(3, 1)));
      } finally {
        restore();
      }
    });

    test(`${what}: a week that cannot hold it is said so before anything is sent`, async () => {
      browser(who);
      try {
        const doc = world.db.read(weekPath("w03"));
        const first = M.partsOf(doc.blocks)[0];
        const filled = doc.blocks.map((block) =>
          block.id === first.id
            ? {
                ...block,
                blocks: [
                  ...block.blocks,
                  ...Array.from({ length: L.maxPartBlocks - block.blocks.length }, (_, n) => ({
                    id: `src-fill${n}`,
                    type: "source",
                    kind: "read",
                    lead: "",
                    title: `A filler piece ${n}`,
                    url: `https://example.com/filler-${n}`,
                    by: "",
                    date: "",
                    time: "",
                    compute: "",
                    note: [],
                  })),
                ],
              }
            : block,
        );
        world.db.seed(weekPath("w03"), { ...doc, blocks: filled });
        const there = under(weekPath("w03"));
        const { renderer } = await dialog(typedReading());
        assert.ok(renderer.text().includes(COPY_WORDS.cannotHold(3, COPY_WORDS.sectionFull)), renderer.text());
        assert.equal(pressOf(renderer, "main").props.disabled, true, "Copy is off");
        assert.deepEqual(requests, [`GET /api/courses/runs/${RUN.agi}/weeks/w03/editor`], "only the read");
        assert.equal(under(weekPath("w03")), there);
      } finally {
        restore();
      }
    });

    /** Week 3 seeded as `doc`; the dialog for `block` drawn; what it says, and the real Save's own answer to `blocks` sent there. */
    async function refusedThere(doc, block, why) {
      world.db.seed(weekPath("w03"), doc);
      const there = under(weekPath("w03"));
      const { renderer } = await dialog(block);
      const said = renderer.text();
      assert.ok(said.includes(COPY_WORDS.cannotHold(3, why)), said);
      assert.ok(!said.includes(TITLE_EMPTY) && !said.includes(SAVE_WORDS.thisWeekWorkedOut) && !said.includes(EDIT_REFUSAL.notBlocks), "never the Save's own words for the week being edited");
      assert.ok(!said.includes(COPY_WORDS.atSectionEnd) && !said.includes(COPY_WORDS.atWeekEnd), "not offered as if it would take it");
      assert.equal(pressOf(renderer, "main").props.disabled, true, "Copy is off");
      assert.deepEqual(requests, [`GET /api/courses/runs/${RUN.agi}/weeks/w03/editor`], "only the read");
      assert.equal(under(weekPath("w03")), there, "nothing written");
    }

    test(`${what}: a week with no title yet says so before anything is sent, and its own Save refuses it for that`, async () => {
      browser(who);
      try {
        await refusedThere({ ...syntheticWeekDoc({ weekNumber: 3 }), title: "" }, typedReading(), COPY_WORDS.noTitle);
        // The real Save, sent the copy the dialog would have built: refused in the week's settings' words.
        const state = await opened(who, "w03");
        const made = copying.copyInto(state.blocks, typedReading(), M.partsOf(state.blocks)[0].id);
        const direct = await saved(who, "w03", replaced(state, made.blocks, null));
        assert.deepEqual([direct.status, direct.body.error], [400, TITLE_EMPTY]);
      } finally {
        restore();
      }
    });

    test(`${what}: the author's own This week table, into a week with sections, is said before anything is sent, and the Save refuses it for that`, async () => {
      browser(who);
      try {
        const table = syntheticWeekBlocks().find((each) => each.type === "thisWeek");
        assert.ok(table, "a This week of its author's own in the fixtures");
        await refusedThere(syntheticWeekDoc({ weekNumber: 3, blocks: sectionedWeekBlocks() }), table, COPY_WORDS.thisWeekFromSections);
        const state = await opened(who, "w03");
        // Its rows pointing at nothing of this week, as a copy's would.
        const fresh = moves.withFreshIds(table);
        const copy = { ...fresh, rows: fresh.rows.map((row) => (row.type === "task" ? { ...row, covers: [] } : row)) };
        const brought = moves.insertAt(state.blocks, { sectionId: null, index: state.blocks.length }, copy);
        const direct = await saved(who, "w03", replaced(state, brought, null));
        assert.deepEqual([direct.status, direct.body.error], [400, SAVE_WORDS.thisWeekWorkedOut]);
      } finally {
        restore();
      }
    });

    test(`${what}: a week written the older way is said before anything is sent, and the Save refuses it for that`, async () => {
      browser(who);
      try {
        const { blocks: _blocks, ...older } = syntheticWeekDoc({ weekNumber: 3 });
        const material = { id: "m1", type: "reading", title: "A made-up older reading", url: "https://example.com/older", estimatedMinutes: 20, required: true };
        await refusedThere({ ...older, materials: [material] }, typedReading(), COPY_WORDS.olderWay);
        const direct = await ask(who, R.save.PUT, at("w03"), { body: { mark: saveMarkOf({ title: older.title, summary: older.summary, blocks: [] }), title: older.title, summary: "", blocks: [] } });
        assert.deepEqual([direct.status, direct.body.error], [400, EDIT_REFUSAL.notBlocks]);
      } finally {
        restore();
      }
    });

    test(`${what}: after a first read that failed, Copy reads that week again and copies into its first section, never "it can't sit in a section"`, async () => {
      browser(who);
      try {
        let reads = 0;
        trouble = async (request, real) => {
          if (request === "GET editor" && (reads += 1) === 1) throw LOST();
          return real();
        };
        const { renderer } = await dialog(typedReading());
        assert.ok(renderer.text().includes(COPY_WORDS.couldNotOpen(3)), renderer.text());
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.ok(!renderer.text().includes(COPY_WORDS.notInASection), renderer.text());
        assert.ok(renderer.text().includes(COPY_WORDS.copiedToSection(3, 1)), renderer.text());
        const first = M.partsOf(world.db.read(weekPath("w03")).blocks)[0];
        assert.equal(first.blocks.at(-1).title, "A piece retitled and not saved", "at the end of section 1");
      } finally {
        restore();
      }
    });

    test(`${what}: a week open to the people taking part says so above Copy, in the dialog's own words (never the Change panel's "after saving"); published and not marked ready, it does not`, async () => {
      browser(who);
      try {
        world.db.seed(weekPath("w03"), syntheticWeekDoc({ weekNumber: 3, published: true, ready: true }));
        const open = await dialog(typedReading());
        assert.ok(open.renderer.text().includes(COPY_WORDS.liveThere(3)), open.renderer.text());
        assert.equal(COPY_WORDS.liveThere(3), "Week 3 is live: people see this straight away. You can tell them about it from that week’s history.");
        assert.ok(!open.renderer.text().includes(PANEL_WORDS.liveLine(3)), "the dialog offers no telling after saving");
        world.db.seed(weekPath("w03"), syntheticWeekDoc({ weekNumber: 3, published: true }));
        const shut = await dialog(typedReading());
        assert.ok(!shut.renderer.text().includes(COPY_WORDS.liveThere(3)), "published alone: not open to them");
        assert.ok(shut.renderer.text().includes(COPY_WORDS.atSectionEnd));
      } finally {
        restore();
      }
    });

    test(`${what}: the Save's answer lost after it saved (a failed request, then a 5xx): that week read again, the copy said to be there, and never copied twice`, async () => {
      for (const lost of ["thrown", "5xx"]) {
        browser(who);
        try {
          w.reset();
          world.db.seed(weekPath("w03"), syntheticWeekDoc({ weekNumber: 3 }));
          trouble = async (request, real) => {
            if (request !== "PUT save") return real();
            await real();
            if (lost === "thrown") throw LOST();
            return { ok: false, status: 503, json: async () => ({}) };
          };
          const { renderer } = await dialog(typedReading());
          await pressOf(renderer, "main").props.onClick();
          await wait(renderer);
          const sections = M.partsOf(world.db.read(weekPath("w03")).blocks);
          assert.ok(renderer.text().includes(COPY_WORDS.copiedToSection(3, 1)), `${lost}: ${renderer.text()}`);
          assert.equal(problemOf(renderer), undefined, `${lost}: nothing said to have gone wrong`);
          assert.equal(copiesIn3("A piece retitled and not saved"), 1, `${lost}: one copy`);
          assert.equal(sections[0].blocks.at(-1).title, "A piece retitled and not saved");
          assert.deepEqual(requests.slice(-2), [`PUT /api/courses/runs/${RUN.agi}/weeks/w03/save`, `GET /api/courses/runs/${RUN.agi}/weeks/w03/editor`], `${lost}: read again after the Save`);
          // What remains to press goes to that week: nothing copies again.
          await pressOf(renderer, "main").props.onClick();
          assert.equal(copiesIn3("A piece retitled and not saved"), 1);
        } finally {
          restore();
        }
      }
    });

    test(`${what}: a request that failed before the Save got it: nothing there, said so, and Copy then copies once`, async () => {
      browser(who);
      try {
        let failed = false;
        trouble = async (request, real) => {
          if (request === "PUT save" && !failed) {
            failed = true;
            throw LOST();
          }
          return real();
        };
        const { renderer } = await dialog(typedReading());
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.deepEqual(problemOf(renderer)?.children, [COPY_WORDS.failed], "nothing was saved, and that is true: that week was read again");
        assert.equal(copiesIn3("A piece retitled and not saved"), 0);
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.ok(renderer.text().includes(COPY_WORDS.copiedToSection(3, 1)), renderer.text());
        assert.equal(copiesIn3("A piece retitled and not saved"), 1);
      } finally {
        restore();
      }
    });

    test(`${what}: the answer lost after it saved and that week unreadable too: not said either way, and the next Copy looks first and finds it there`, async () => {
      browser(who);
      try {
        let saves = 0;
        let readsAfter = 0;
        trouble = async (request, real) => {
          if (request === "PUT save") {
            saves += 1;
            await real();
            throw LOST();
          }
          if (saves > 0 && (readsAfter += 1) === 1) throw LOST();
          return real();
        };
        const { renderer } = await dialog(typedReading());
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.deepEqual(problemOf(renderer)?.children, [COPY_WORDS.notSure(3)]);
        assert.ok(!renderer.text().includes("Nothing was saved"), "not said to be unsaved: it was");
        assert.equal(copiesIn3("A piece retitled and not saved"), 1);
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.ok(renderer.text().includes(COPY_WORDS.copiedToSection(3, 1)), renderer.text());
        assert.equal(saves, 1, "Copy looked first, and sent nothing");
        assert.equal(copiesIn3("A piece retitled and not saved"), 1, "one copy");
      } finally {
        restore();
      }
    });

    test(`${what}: the next Copy to a week whose answer was lost and which could not be read looks there first, though Copy was pressed for another week in between`, async () => {
      browser(who);
      try {
        w.reset();
        world.db.seed(weekPath("w03"), syntheticWeekDoc({ weekNumber: 3 }));
        world.db.seed(weekPath("w05"), syntheticWeekDoc({ weekNumber: 5 }));
        const sent = { w03: 0, w05: 0 };
        let unreadable = false;
        trouble = async (request, real, weekId) => {
          if (request === "PUT save") {
            sent[weekId] += 1;
            // Week 3's request is lost before its Save gets it; week 5's after its Save saved, and week 5 then unreadable once.
            if (weekId === "w03") throw LOST();
            await real();
            unreadable = true;
            throw LOST();
          }
          if (unreadable && weekId === "w05") {
            unreadable = false;
            throw LOST();
          }
          return real();
        };
        const { renderer } = await dialog(typedReading(), { weeks: [...WEEKS, { weekId: "w05", weekNumber: 5 }] });
        const choose = async (weekId) => {
          await renderer.elements().filter((el) => el.type === "select")[0].props.onChange({ target: { value: weekId } });
          await wait(renderer);
        };
        const copiesIn = (weekId) => M.allBlocks(world.db.read(weekPath(weekId)).blocks).filter((each) => each.title === "A piece retitled and not saved").length;
        // Week 5 first (the next week): copied, its answer lost, and week 5 unreadable after it.
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.deepEqual(problemOf(renderer)?.children, [COPY_WORDS.notSure(5)]);
        assert.equal(copiesIn("w05"), 1);
        // Copy pressed for week 3 in between: nothing saved there, said so.
        await choose("w03");
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.deepEqual(problemOf(renderer)?.children, [COPY_WORDS.failed]);
        assert.equal(copiesIn("w03"), 0);
        // Back to week 5: Copy looks first, finds the copy there, and sends nothing.
        await choose("w05");
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.ok(renderer.text().includes(COPY_WORDS.copiedToSection(5, 1)), renderer.text());
        assert.deepEqual(sent, { w03: 1, w05: 1 }, "Copy looked first in week 5, and sent nothing there");
        assert.equal(copiesIn("w05"), 1, "one copy in week 5");
      } finally {
        restore();
      }
    });

    test(`${what}: a Save that answers it saved nothing says nothing was saved, and Copy is there to press again`, async () => {
      browser(who);
      try {
        trouble = async (request, real) => {
          if (request !== "PUT save") return real();
          return { ok: true, status: 200, json: async () => ({ saved: false, mark: "unchanged", summary: "", timesWritten: [] }) };
        };
        const { renderer } = await dialog(typedReading());
        await pressOf(renderer, "main").props.onClick();
        await wait(renderer);
        assert.deepEqual(problemOf(renderer)?.children, [COPY_WORDS.failed]);
        assert.ok(!renderer.text().includes(COPY_WORDS.copiedToSection(3, 1)), "not said to be copied");
        assert.equal(copiesIn3("A piece retitled and not saved"), 0);
        assert.ok(pressOf(renderer, "main"), "Copy is there to press again");
      } finally {
        restore();
      }
    });
  }

  test("whether a week is written the older way is one rule, the editing gate's, imported by the Save, the editor's read and the editor's page, so the dialog never offers a copy the Save refuses", () => {
    const ONE = "lib/courses/weekEdit/gate.ts";
    // A copy written out elsewhere, each with why it is still there; checked both ways below.
    const STILL_WRITTEN = new Map([["lib/courses/seeItAs/typed.ts", "See it as asks the Save's rule of the week as typed; its files are changed by that work alone, and it is to import the gate's rule when they next change"]]);
    const written = [...walkSource(SRC_DIR)]
      .filter((file) => /\bfunction\s+holdsOlderContent\b/.test(readFileSync(file, "utf8")))
      .map((file) => relative(SRC_DIR, file))
      .sort();
    assert.deepEqual(written, [ONE, ...STILL_WRITTEN.keys()].sort(), "the rule is written once, in the gate");
    for (const reason of STILL_WRITTEN.values()) assert.ok(reason.length > 30);
    const route = (name) => join("app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", name, "route.ts");
    for (const user of [route("save"), route("editor"), join("features", "courses", "weekEditor", "open.ts")]) {
      assert.match(readFileSync(join(SRC_DIR, user), "utf8"), /import \{[^}]*\bholdsOlderContent\b[^}]*\} from "@\/lib\/courses\/weekEdit\/gate";/, user);
    }
  });

  for (const [who, what] of [
    ["chloe", "a member placed on the run"],
    ["tess", "the lead of another programme"],
  ]) {
    test(`${what}: the other week's read and its Save are refused, and nothing is written`, async () => {
      const everything = under("");
      const read = await ask(who, R.editor.GET, at("w03"));
      assert.equal(read.status, 403);
      assert.deepEqual(Object.keys(read.body), ["error"], "no summary, no mark, nothing of who it is open to, no older way");
      const state = await opened("zach", "w03");
      const made = copying.copyInto(state.blocks, typedReading(), M.partsOf(state.blocks)[0].id);
      assert.ok(made.ok);
      const answer = await saved(who, "w03", replaced(state, made.blocks, null));
      assert.equal(answer.status, 403, JSON.stringify(answer.body));
      assert.equal(under(""), everything);
    });
  }
});
