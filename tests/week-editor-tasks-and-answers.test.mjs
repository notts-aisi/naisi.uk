/**
 * THE WEEK EDITOR'S FORMS FOR A TASK, A LINK BOX AND A WRITTEN ANSWER.
 * Run with `npm test` (no emulator, no credentials).
 *
 * The forms are drawn by hand (React's hooks drawn by `tests/lib/
 * handRenderer.mjs`) inside the editor's own panel (`Panel.tsx`), over the
 * page's own store (`store.ts`), and every Save goes through the real Save
 * route, as the intake's lead and as an admin (each Save is first sent by the
 * lead of the term's other intake and by a member of the course's group, and
 * refused for both with nothing written). What is stored is read as the
 * member's own cards read it. The course is one an intake names, as every
 * course the editor opens is.
 *
 *  1. A LINK BOX: its label and the line under it typed on the page, its
 *     minutes in the panel, saved and drawn on the member's card; whether
 *     only Google Drive or Docs is taken is drawn on the page and kept by
 *     every Save, on and off (it has no control yet).
 *  2. A TASK: each way of closing it, its parts shown and emptied and brought
 *     back; "Fewest words" and "Most words", one end alone, both, neither, a
 *     short answer with no most; what is not taken; the fewest over the most
 *     said and refused by the Save; closed by a tick where people left links,
 *     said first, asked at Save, what they left kept.
 *  3. A WRITTEN ANSWER: one box to labelled boxes before anybody wrote, and
 *     not after (off, with the Save's own sentence; a forced Save refused);
 *     the boxes as a list (added, renamed, moved up, taken out with words in
 *     it, asked at Save, the words kept; the count when near; the last never
 *     taken out); its range; its Due set on its section, shown as such and
 *     locked once sent; its own Due outside one, locked once sent.
 *  4. EACH KIND DRAWN AS THE MEMBER'S CARD DRAWS IT, with nothing done, on a
 *     course that takes its own applications: a range with one end draws the
 *     member's own words for it.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, textOf, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorTasks");
const { world, draw, call, courseRoute, loadTs } = w;

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const EDITOR = join("features", "courses", "weekEditor");
const Page = (await loadTs(join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]", "page.tsx"))).default;
const R = { save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save") };
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const forms = await loadTs(join("lib", "courses", "weekEditor", "tasksAndAnswers.ts"));
const { TASK_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "task.ts"));
const { LINK_BOX_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "linkBox.ts"));
const { WORD_RANGE_WORDS, WRITTEN_ANSWER_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "writtenAnswer.ts"));
const { SECTION_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "section.ts"));
const { MINUTES_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "reading.ts"));
const { EDIT_REFUSAL, SAVE_WORDS } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { WEEK_BLOCK_LIMITS } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const { kindHasForm } = await loadTs(join(EDITOR, "kindList.ts"));
const P = await loadTs(join(EDITOR, "kinds", "participant.ts"));
const { SEND_MY_ANSWER } = await loadTs(join("lib", "courses", "weekWork", "words.ts"));
const KINDS = {
  task: (await loadTs(join(EDITOR, "kinds", "task.tsx"))).default,
  linkBox: (await loadTs(join(EDITOR, "kinds", "linkBox.tsx"))).default,
  writtenAnswer: (await loadTs(join(EDITOR, "kinds", "writtenAnswer.tsx"))).default,
};
const CARDS = {
  TaskCard: (await loadTs(join("features", "courses", "weekBlocks", "TaskCard.tsx"))).default,
  LinkBoxCard: (await loadTs(join("features", "courses", "weekBlocks", "LinkBoxCard.tsx"))).default,
  WrittenAnswerCard: (await loadTs(join("features", "courses", "weekBlocks", "WrittenAnswerCard.tsx"))).default,
};

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const IDS = { runId: SPRING, weekId: "w01", weekNumber: 1 };
const NONE = { ticks: 0, answers: 0, sent: 0 };
const L = WEEK_BLOCK_LIMITS;

/** The sectioned week with section 4's written answer replaced by `answer` (and that section's Due set, or not). */
function withAnswer(answer, due = undefined) {
  return sectionedWeekBlocks().map((block) => (block.id === "pt-s4" ? { ...block, ...(due ? { due } : {}), blocks: [{ ...block.blocks[0], ...answer }] } : block));
}

/** The editor's world: Autumn as the Weeks tab's suites have it, and Spring 2027 beside it, its week 1 in sections. */
function seed(blocks = sectionedWeekBlocks()) {
  const docs = weeksTabSeed();
  docs[`admissionRounds/${TERM}`] = termDoc();
  docs[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  docs[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  docs[`courseRuns/${SPRING}`] = { ...docs[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  docs["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  docs["users/fern"] = account("fern", "Fern Adler");
  docs["users/mo"] = account("mo", "Mo Lindgren");
  docs[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "Spring Tuesdays",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S1", meetingUrl: null, notes: "" },
  });
  docs[`courseEnrolments/${SPRING}__mo`] = {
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
  docs[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: "Looking inside a made-up model", blocks };
  return docs;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(seed());
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const storedBlock = (id) => world.db.read(W1).blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]).find((block) => block.id === id) ?? null;
/** Somebody's row on a task, a link box or a written answer of week 1. */
const wrote = (who, item, more = {}) =>
  world.db.seed(`courseExerciseResponses/${SPRING}__${who}__w01__${item}`, { runId: SPRING, uid: who, weekId: "w01", weekNumber: 1, exerciseId: item, responseType: "text", text: "Some words of mine.", ...more });

async function dataFor(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return page.element.props.data;
}

const REFUSED = [
  ["nadia", "the lead of the term's other intake"],
  ["mo", "a member placed in the course's group"],
];

/** A Save of the store's week through the real route, as `who`, first refused for each caller it must refuse. */
async function saveAs(who, state, confirm = null) {
  const built = store.saveBodyOf(state, confirm);
  assert.ok(built.ok, JSON.stringify(built));
  for (const [refused, what] of REFUSED) {
    const before = everything();
    const answer = await call(refused, R.save.PUT, AT, { body: built.body, course: true });
    assert.equal(answer.status, 403, `${what}: ${JSON.stringify(answer.body)}`);
    assert.equal(everything(), before, `${what}: nothing written`);
  }
  const answer = await call(who, R.save.PUT, AT, { body: built.body, course: true });
  return { answer, outcome: store.saveOutcomeOf(answer.status, answer.body) };
}

/** A Save that asks first, said yes to: the question, then the answer to the yes. */
async function saveSayingYes(who, state) {
  const before = everything();
  const asked = await saveAs(who, state);
  assert.equal(asked.answer.status, 409, JSON.stringify(asked.answer.body));
  assert.equal(asked.outcome.kind, "asks");
  assert.equal(everything(), before, "nothing written before the yes");
  return { asked, yes: await saveAs(who, state, asked.outcome.confirm) };
}

// ---------------------------------------------------------------------------
// The forms, drawn by hand inside the editor's own panel, over the page's store
// ---------------------------------------------------------------------------

const HAND = "__weekEditorTasksHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
globalThis.__weekEditorTasksBrowser = { h };
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorTasksBrowser.h('a', { href, ...rest }, children); }"],
    ["next/navigation", "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} }; }\nexport function usePathname() { return '/edit'; }"],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
    // Words with marks, typeable: the slot's own editor brings a React of its own, so one box that hands back what is typed.
    [
      "../ProseSlot",
      "export default function ProseSlot(p) { return globalThis.__weekEditorTasksBrowser.h('textarea', { 'aria-label': p.label, 'data-line': p.line ? 'line' : 'prose', value: JSON.stringify(p.value), readOnly: p.readOnly, onChange: (e) => p.onChange(JSON.parse(e.target.value)) }); }",
    ],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const HandPanel = (await hand.loadTs(join(EDITOR, "Panel.tsx"))).default;
const HandKinds = {
  task: (await hand.loadTs(join(EDITOR, "kinds", "task.tsx"))).default,
  linkBox: (await hand.loadTs(join(EDITOR, "kinds", "linkBox.tsx"))).default,
  writtenAnswer: (await hand.loadTs(join(EDITOR, "kinds", "writtenAnswer.tsx"))).default,
};

const live = { state: null };

function Editor({ data, chosen, shown = [], readOnly = false }) {
  const hooks = globalThis[HAND];
  const [state, dispatch] = hooks.useReducer(store.editorReducer, null, () => ({ ...store.openEditor(data.stored), selected: chosen }));
  live.state = state;
  const countsOf = (id) => data.counts[id] ?? NONE;
  const setBlock = (id, next) => dispatch({ type: "setBlock", id, next });
  const replaceBlocks = (next, select) => dispatch({ type: "replaceBlocks", blocks: next, select });
  const select = (id) => dispatch({ type: "select", id });
  const chooseReading = (id, choice) => dispatch({ type: "chooseReading", id, choice });
  const ctx = {
    ...IDS,
    readOnly,
    selected: state.selected,
    select,
    setBlock,
    blocks: state.blocks,
    stored: state.stored.blocks,
    replaceBlocks,
    publicIds: new Set(),
    countsOf,
    readings: state.readings,
    chooseReading,
    firstStopId: null,
    firstSourceId: null,
    sectionTitleMax: L.partTitle,
    limits: L,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
  };
  const all = state.blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]);
  return h(
    "div",
    null,
    ...shown.map((id) => {
      const block = all.find((each) => each.id === id);
      return h(HandKinds[block.type], { key: id, block, ctx });
    }),
    h(HandPanel, {
      blocks: state.blocks,
      stored: state.stored.blocks,
      selected: state.selected,
      setBlock,
      replaceBlocks,
      select,
      readOnly,
      countsOf,
      readings: state.readings,
      chooseReading,
      ids: IDS,
      limits: L,
      tools: {},
    }),
  );
}

async function editor(data, chosen, shown = [], readOnly = false) {
  live.state = null;
  const renderer = makeHandRenderer(HAND);
  await renderer.mount(h(Editor, { data, chosen, shown, readOnly }));
  return renderer;
}

const wordsIn = (node) => (typeof node === "string" ? node : (node.children ?? []).map(wordsIn).join(" "));
const within = (node) => {
  const out = [];
  const walk = (each) => {
    if (typeof each === "string") return;
    out.push(each);
    for (const child of each.children ?? []) walk(child);
  };
  walk(node);
  return out;
};
const groupNamed = (r, label) => r.elements().find((el) => el.props?.role === "radiogroup" && el.props["aria-label"] === label);
const radios = (r, label) => within(groupNamed(r, label)).filter((el) => el.props?.role === "radio");
const option = (r, label, words) => {
  const found = radios(r, label).find((el) => wordsIn(el).includes(words));
  assert.ok(found, `${label}: ${words}`);
  return found;
};
/** Every field labelled `words` (a label over each, by its id), in order. */
const fieldsLabelled = (r, words) =>
  r
    .elements()
    .filter((el) => el.type === "label" && wordsIn(el).trim() === words)
    .map((label) => r.elements().find((el) => el.type === "input" && el.props.id === label.props.htmlFor));
const fieldLabelled = (r, words) => {
  const found = fieldsLabelled(r, words);
  assert.equal(found.length, 1, `one field labelled ${words}`);
  return found[0];
};
const named = (r, label) => r.elements().find((el) => (el.type === "input" || el.type === "textarea") && el.props["aria-label"] === label);
const buttons = (r, words) => r.elements().filter((el) => el.type === "button" && wordsIn(el).trim() === words);
const typeInto = async (r, field, value) => {
  field.props.onChange({ target: { value }, currentTarget: { value } });
  await r.settle();
};
const press = async (r, element) => {
  element.props.onClick({ stopPropagation() {}, preventDefault() {} });
  await r.settle();
};
const blockIn = (state, id) => state.blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]).find((block) => block.id === id);

// ---------------------------------------------------------------------------

describe("1. a link box", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} types its label and line on the page and its minutes in the panel; saved, the member's card draws them`, async () => {
      const r = await editor(await dataFor(who), "lb-s1", ["lb-s1"]);
      assert.equal(named(r, LINK_BOX_WORDS.labelLabel).props.maxLength, L.linkBoxLabel);
      await typeInto(r, named(r, LINK_BOX_WORDS.labelLabel), "A made-up story of a check");
      await typeInto(r, named(r, LINK_BOX_WORDS.hintLabel), "Leave a link to it here.");
      assert.ok(r.text().includes(LINK_BOX_WORDS.minutes) && r.text().includes(LINK_BOX_WORDS.min));
      await typeInto(r, fieldLabelled(r, LINK_BOX_WORDS.minutes), "12");
      assert.deepEqual(blockIn(live.state, "lb-s1"), { id: "lb-s1", type: "linkBox", label: "A made-up story of a check", hint: "Leave a link to it here.", driveOnly: false, minutes: 12 });
      const { answer } = await saveAs(who, live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      const saved = storedBlock("lb-s1");
      assert.deepEqual([saved.label, saved.hint, saved.minutes, saved.driveOnly], ["A made-up story of a check", "Leave a link to it here.", 12, false]);
      const member = textOf(renderToStaticMarkup(linkBoxCard(saved)));
      for (const words of ["A made-up story of a check", "Leave a link to it here."]) assert.ok(member.includes(words), words);
    });
  }

  test("its minutes emptied keep null, as a link box keeps none; words are not taken, and said", async () => {
    const r = await editor(await dataFor("tess"), "lb-s1");
    await typeInto(r, fieldLabelled(r, LINK_BOX_WORDS.minutes), "a few");
    assert.equal(blockIn(live.state, "lb-s1").minutes, 5, "kept what it had");
    assert.ok(r.text().includes(MINUTES_WORDS.refused(L.maxBlockMinutes)));
    await typeInto(r, fieldLabelled(r, LINK_BOX_WORDS.minutes), "");
    assert.equal(blockIn(live.state, "lb-s1").minutes, null);
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(storedBlock("lb-s1").minutes, null);
  });

  for (const driveOnly of [true, false]) {
    test(`Google Drive or Docs only ${driveOnly ? "on" : "off"}: drawn on the page as a participant reads it, set by nothing in the panel, and kept by a Save`, async () => {
      w.reset(seed(sectionedWeekBlocks().map((block) => (block.id === "pt-s3" ? { ...block, blocks: block.blocks.map((child) => (child.id === "lb-s1" ? { ...child, driveOnly } : child)) } : block))));
      const r = await editor(await dataFor("zach"), "lb-s1", ["lb-s1"]);
      assert.equal(r.text().includes("Google Drive or Docs only."), driveOnly, "the participant's line, while it is on");
      assert.ok(!r.elements().some((el) => el.type === "input" && el.props.type === "checkbox"), "no switch yet");
      await typeInto(r, named(r, LINK_BOX_WORDS.labelLabel), "Another made-up label");
      const { answer } = await saveAs("zach", live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(storedBlock("lb-s1").driveOnly, driveOnly);
    });
  }
});

/** The member's own link box card, for somebody taking part. */
function linkBoxCard(block) {
  return h(CARDS.LinkBoxCard, {
    block,
    runId: SPRING,
    weekId: "w01",
    row: null,
    loaded: true,
    ownBox: true,
    canWrite: true,
    openFor: P.PARTICIPANT_LINES.handIn.openFor,
    readers: P.PARTICIPANT_LINES.handIn.readers,
    due: P.NO_DUE,
    now: P.NO_MOMENT,
    onSaved() {},
  });
}

// ---------------------------------------------------------------------------

describe("2. a task", () => {
  test("what closes it: four choices, stacked; a part it no longer asks for is emptied and comes back when asked for again", async () => {
    const r = await editor(await dataFor("tess"), "tk-s1", ["tk-s1"]);
    assert.deepEqual(radios(r, TASK_WORDS.closes).map((el) => wordsIn(el).trim()), ["A tick", "A link", "A short answer", "A link and a short answer"]);
    assert.equal(option(r, TASK_WORDS.closes, "A link and a short answer").props["aria-checked"], true);
    for (const words of [TASK_WORDS.minutes, TASK_WORDS.linkLabel, TASK_WORDS.question, WORD_RANGE_WORDS.fewest, WORD_RANGE_WORDS.most, WORD_RANGE_WORDS.words]) {
      assert.ok(r.text().includes(words), words);
    }
    const stored = blockIn(live.state, "tk-s1");
    await press(r, option(r, TASK_WORDS.closes, "A tick"));
    const tick = blockIn(live.state, "tk-s1");
    assert.deepEqual([tick.closes, tick.linkLabel, tick.question, tick.answerWords, "answerFewest" in tick, tick.driveOnly], ["tick", "", "", null, false, true]);
    for (const words of [TASK_WORDS.linkLabel, TASK_WORDS.question, WORD_RANGE_WORDS.fewest]) assert.ok(!r.text().includes(words), `gone: ${words}`);
    await press(r, option(r, TASK_WORDS.closes, "A short answer"));
    assert.deepEqual([blockIn(live.state, "tk-s1").question, blockIn(live.state, "tk-s1").answerWords], [stored.question, 80], "the short answer comes back");
    assert.ok(!r.text().includes(TASK_WORDS.linkLabel));
    await typeInto(r, fieldLabelled(r, TASK_WORDS.question), "A question typed again?");
    await press(r, option(r, TASK_WORDS.closes, "A link"));
    await press(r, option(r, TASK_WORDS.closes, "A link and a short answer"));
    const back = blockIn(live.state, "tk-s1");
    assert.deepEqual([back.linkLabel, back.question, back.answerWords], [stored.linkLabel, "A question typed again?", 80], "each part as it was last, typed or stored");
  });

  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} saves each way of closing it`, async () => {
      for (const [closes, words] of [
        ["link", "A link"],
        ["answer", "A short answer"],
        ["link-and-answer", "A link and a short answer"],
        ["tick", "A tick"],
      ]) {
        w.reset(seed());
        const r = await editor(await dataFor(who), "tk-s2", ["tk-s2"]);
        await press(r, option(r, TASK_WORDS.closes, words));
        if (closes === "link" || closes === "link-and-answer") await typeInto(r, fieldLabelled(r, TASK_WORDS.linkLabel), "Link to your made-up notes");
        if (closes === "answer" || closes === "link-and-answer") await typeInto(r, fieldLabelled(r, TASK_WORDS.question), "What did you find?");
        if (closes === "tick") await typeInto(r, named(r, TASK_WORDS.titleLabel), "Install the made-up tool today");
        const { answer } = await saveAs(who, live.state);
        assert.equal(answer.status, 200, `${closes}: ${JSON.stringify(answer.body)}`);
        const saved = storedBlock("tk-s2");
        assert.equal(saved.closes, closes);
        assert.equal(saved.linkLabel, closes.startsWith("link") ? "Link to your made-up notes" : "");
        assert.equal(saved.question, closes.endsWith("answer") ? "What did you find?" : "");
        // The member's card asks for what it closes with.
        const member = textOf(renderToStaticMarkup(taskCard(saved)));
        assert.equal(member.includes("Link to your made-up notes"), closes.startsWith("link"), closes);
        assert.equal(member.includes("What did you find?"), closes.endsWith("answer"), closes);
        assert.ok(member.includes("Finish the task"));
      }
    });
  }

  test("its title and what to do are typed on the page and saved", async () => {
    const r = await editor(await dataFor("tess"), "tk-s3", ["tk-s3"]);
    await typeInto(r, named(r, TASK_WORDS.titleLabel), "A made-up line on the tool");
    const what = named(r, TASK_WORDS.whatLabel("A made-up line on the tool"));
    assert.equal(what.props["data-line"], "prose");
    await typeInto(r, what, JSON.stringify([{ type: "p", runs: [{ text: "Write one line." }] }]));
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(storedBlock("tk-s3").title, "A made-up line on the tool");
    assert.deepEqual(storedBlock("tk-s3").what, [{ type: "p", runs: [{ text: "Write one line." }] }]);
  });

  test("Fewest words and Most words: one end alone, both, neither; a short answer with no most saves; each stored as the model keeps it", async () => {
    for (const [fewest, most, expected] of [
      ["10", "", { answerFewest: 10, answerWords: null }],
      ["", "40", { answerWords: 40 }],
      ["10", "40", { answerFewest: 10, answerWords: 40 }],
      ["", "", { answerWords: null }],
    ]) {
      w.reset(seed());
      const r = await editor(await dataFor("tess"), "tk-s3");
      await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.fewest), fewest);
      await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.most), most);
      const typed = blockIn(live.state, "tk-s3");
      assert.equal(typed.answerWords, expected.answerWords);
      assert.equal("answerFewest" in typed, "answerFewest" in expected, "no key for no fewest, never null");
      const { answer } = await saveAs("tess", live.state);
      assert.equal(answer.status, 200, `${fewest}/${most}: ${JSON.stringify(answer.body)}`);
      const saved = storedBlock("tk-s3");
      assert.equal(saved.answerWords, expected.answerWords);
      assert.equal(saved.answerFewest, expected.answerFewest);
      assert.equal("answerFewest" in saved, "answerFewest" in expected);
    }
  });

  test("words that are not a whole number from 1 to 300 are not taken, and said; the fewest over the most is said, and the Save refuses it", async () => {
    const r = await editor(await dataFor("tess"), "tk-s3");
    for (const typed of ["abc", "0", "301", "2.5"]) {
      await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.most), typed);
      assert.equal(blockIn(live.state, "tk-s3").answerWords, 30, `${typed}: kept what it had`);
      assert.ok(r.text().includes(WORD_RANGE_WORDS.refused(300)), typed);
    }
    assert.equal(WORD_RANGE_WORDS.refused(300), "Words are a whole number, from 1 to 300. What you typed wasn’t taken.");
    await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.fewest), "40");
    assert.ok(!r.text().includes(WORD_RANGE_WORDS.refused(300)), "the line goes once a number is taken");
    assert.ok(r.text().includes(WORD_RANGE_WORDS.backwards), "taken as typed, and said");
    // The page's own check before anything is sent, in the model's sentence; and the route's, for a Save sent all the same.
    const built = store.saveBodyOf(live.state);
    assert.equal(built.ok, false);
    assert.deepEqual(built.problems, ["Part 3’s task “One line on the tool”: a short answer’s fewest words can’t be more than its most."]);
    const before = everything();
    const sent = await call("tess", R.save.PUT, AT, { body: { ...store.saveBodyOf(store.openEditor(live.state.stored)).body, blocks: live.state.blocks }, course: true });
    assert.equal(sent.status, 400, JSON.stringify(sent.body));
    assert.match(sent.body.error, /fewest words can’t be more than its most/);
    assert.equal(everything(), before);
    await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.most), "4");
    await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.most), "45");
    assert.ok(!r.text().includes(WORD_RANGE_WORDS.backwards), "lowering then raising the most a digit at a time never sticks");
  });

  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"}: closed by a tick where people left links, said first; the Save asks, and what they left is kept`, async () => {
      wrote("mo", "tk-s1", { kind: "task", text: null, linkUrl: "https://docs.google.com/document/d/a-made-up-doc" });
      const row = world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__tk-s1`);
      const data = await dataFor(who);
      assert.equal(data.counts["tk-s1"].answers, 1);
      const r = await editor(data, "tk-s1");
      assert.ok(!r.text().includes(TASK_WORDS.stopsAsking(1)));
      await press(r, option(r, TASK_WORDS.closes, "A tick"));
      assert.ok(r.text().includes(TASK_WORDS.stopsAsking(1)), r.text());
      assert.equal(
        TASK_WORDS.stopsAsking(1),
        "1 person has left a link or a short answer in this task. If it no longer asks for what they left, Save asks first, and what they left is kept.",
      );
      const { asked, yes } = await saveSayingYes(who, live.state);
      assert.match(asked.outcome.question, /the task “Name a pattern”, which no longer asks for a link/);
      assert.equal(yes.answer.status, 200, JSON.stringify(yes.answer.body));
      assert.equal(storedBlock("tk-s1").closes, "tick");
      assert.deepEqual(world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__tk-s1`), row, "the link they left is kept");
    });
  }

  test("while somebody else holds the week, nothing in the panel changes it", async () => {
    const r = await editor(await dataFor("tess"), "tk-s1", [], true);
    for (const el of radios(r, TASK_WORDS.closes)) assert.equal(el.props.disabled, true);
    for (const words of [TASK_WORDS.linkLabel, TASK_WORDS.question, WORD_RANGE_WORDS.fewest, WORD_RANGE_WORDS.most, TASK_WORDS.minutes]) assert.equal(fieldLabelled(r, words).props.readOnly, true, words);
  });
});

/** The member's own task card, for somebody taking part on a course that takes its own applications. */
function taskCard(block) {
  return h(CARDS.TaskCard, {
    block,
    runId: SPRING,
    weekId: "w01",
    row: null,
    loaded: true,
    ownBox: true,
    canWrite: true,
    openFor: P.PARTICIPANT_LINES.handIn.openFor,
    readers: P.PARTICIPANT_LINES.handIn.readers,
    due: P.NO_DUE,
    now: P.NO_MOMENT,
    onSaved() {},
    wordRule: "intake",
  });
}

// ---------------------------------------------------------------------------

const BOXES = [
  { id: "wb-b1", label: "What I would check", hint: "" },
  { id: "wb-b2", label: "Who would run it", hint: "Two or three sentences." },
];

describe("3. a written answer", () => {
  test("its question and what a strong answer does are typed on the page and saved", async () => {
    const r = await editor(await dataFor("tess"), "wa-s1", ["wa-s1"]);
    await typeInto(r, named(r, WRITTEN_ANSWER_WORDS.questionLabel), JSON.stringify([{ type: "p", runs: [{ text: "Why look inside a made-up model?" }] }]));
    await typeInto(r, named(r, WRITTEN_ANSWER_WORDS.guidanceLabel), JSON.stringify([{ type: "p", runs: [{ text: "A strong answer names one reason." }] }]));
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(storedBlock("wa-s1").prompt, [{ type: "p", runs: [{ text: "Why look inside a made-up model?" }] }]);
    assert.deepEqual(storedBlock("wa-s1").guidance, [{ type: "p", runs: [{ text: "A strong answer names one reason." }] }]);
  });

  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"}: one box to labelled boxes before anybody wrote: a box to label, no range; saved`, async () => {
      const r = await editor(await dataFor(who), "wa-s1", ["wa-s1"]);
      assert.equal(option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.oneBox).props["aria-checked"], true);
      assert.ok(!r.text().includes(WRITTEN_ANSWER_WORDS.noRangeInBoxes));
      await press(r, option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.labelledBoxes));
      const typed = blockIn(live.state, "wa-s1");
      assert.equal(typed.words, null, "an answer in boxes keeps no range");
      assert.equal(typed.boxes.length, 1);
      assert.match(typed.boxes[0].id, /^wb-[a-z0-9]{10}$/);
      assert.ok(r.text().includes(WRITTEN_ANSWER_WORDS.noRangeInBoxes) && r.text().includes(WRITTEN_ANSWER_WORDS.boxNeedsLabel));
      assert.ok(!r.text().includes(WORD_RANGE_WORDS.fewest));
      assert.equal(buttons(r, WRITTEN_ANSWER_WORDS.remove).length, 0, "the last box is never taken out: one box is the other choice");
      await typeInto(r, fieldLabelled(r, WRITTEN_ANSWER_WORDS.boxLabel), "What I would check");
      assert.ok(!r.text().includes(WRITTEN_ANSWER_WORDS.boxNeedsLabel));
      const { answer } = await saveAs(who, live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      const saved = storedBlock("wa-s1");
      assert.deepEqual([saved.boxes.map((box) => box.label), saved.words], [["What I would check"], null]);
      // Back to one box before a Save: its range as it was.
      const again = await editor(await dataFor(who), "wa-s1");
      await press(again, option(again, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.oneBox));
      assert.deepEqual(blockIn(live.state, "wa-s1").boxes, []);
    });
  }

  test("changed back before a Save, each way brings back what it held: the range, then the boxes", async () => {
    const r = await editor(await dataFor("tess"), "wa-s1");
    await press(r, option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.labelledBoxes));
    await typeInto(r, fieldLabelled(r, WRITTEN_ANSWER_WORDS.boxLabel), "A made-up heading");
    await press(r, option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.oneBox));
    assert.deepEqual(blockIn(live.state, "wa-s1").words, { min: 100, max: 250 });
    await press(r, option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.labelledBoxes));
    assert.deepEqual(blockIn(live.state, "wa-s1").boxes.map((box) => box.label), ["A made-up heading"]);
    await press(r, option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.oneBox));
    assert.equal(live.state.unsaved, false, "nothing changed in the end");
  });

  test("once anybody has written in it, the other way is off with the Save's own sentence; a Save forced with it is refused, nothing written", async () => {
    wrote("mo", "wa-s1");
    const data = await dataFor("tess");
    assert.equal(data.counts["wa-s1"].answers, 1);
    const r = await editor(data, "wa-s1");
    assert.equal(option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.labelledBoxes).props.disabled, true);
    assert.equal(option(r, WRITTEN_ANSWER_WORDS.answerIn, WRITTEN_ANSWER_WORDS.oneBox).props["aria-checked"], true);
    assert.ok(r.text().includes(SAVE_WORDS.answerReshaped(1)), r.text());
    let state = store.openEditor(data.stored);
    state = store.editorReducer(state, { type: "setBlock", id: "wa-s1", next: forms.withAnswerShape(blockIn(state, "wa-s1"), "boxes", forms.KEPT_NOTHING) });
    const label = state.blocks.find((block) => block.id === "pt-s4").blocks[0].boxes[0].id;
    state = store.editorReducer(state, { type: "setBlock", id: "wa-s1", next: forms.withBoxChanged(blockIn(state, "wa-s1"), label, { label: "A forced heading" }) });
    const before = everything();
    const { answer } = await saveAs("tess", state);
    assert.equal(answer.status, 409, JSON.stringify(answer.body));
    assert.equal(answer.body.error, SAVE_WORDS.answerReshaped(1));
    assert.equal(everything(), before);
  });

  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"}: the boxes as a list: one added and named, one renamed, one moved up, one with words in it taken out, asked at Save, the words kept`, async () => {
      w.reset(seed(withAnswer({ boxes: BOXES, words: null })));
      wrote("mo", "wa-s1", { text: null, boxes: { "wb-b1": "Words of mine in the first box." } });
      const row = world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__wa-s1`);
      const r = await editor(await dataFor(who), "wa-s1", ["wa-s1"]);
      assert.deepEqual(fieldsLabelled(r, WRITTEN_ANSWER_WORDS.boxLabel).map((field) => field.props.value), ["What I would check", "Who would run it"]);
      assert.ok(r.text().includes("Box 1") && r.text().includes("Box 2"));
      // The first can't move up, the last can't move down: off, and each in its own box.
      assert.deepEqual(buttons(r, WRITTEN_ANSWER_WORDS.moveUp).map((el) => el.props.disabled), [true, false]);
      assert.deepEqual(buttons(r, WRITTEN_ANSWER_WORDS.moveDown).map((el) => el.props.disabled), [false, true]);
      await press(r, buttons(r, WRITTEN_ANSWER_WORDS.addBox)[0]);
      await typeInto(r, fieldsLabelled(r, WRITTEN_ANSWER_WORDS.boxLabel)[2], "What could go wrong");
      await typeInto(r, fieldsLabelled(r, WRITTEN_ANSWER_WORDS.boxHint)[2], "One sentence.");
      await typeInto(r, fieldsLabelled(r, WRITTEN_ANSWER_WORDS.boxLabel)[1], "Who would run it, and when");
      await press(r, buttons(r, WRITTEN_ANSWER_WORDS.moveUp)[2]);
      assert.deepEqual(blockIn(live.state, "wa-s1").boxes.map((box) => box.label), ["What I would check", "What could go wrong", "Who would run it, and when"]);
      assert.ok(!r.text().includes(WRITTEN_ANSWER_WORDS.boxTakenOut(1)));
      await press(r, buttons(r, WRITTEN_ANSWER_WORDS.remove)[0]);
      assert.ok(r.text().includes(WRITTEN_ANSWER_WORDS.boxTakenOut(1)), "said first");
      assert.equal(
        WRITTEN_ANSWER_WORDS.boxTakenOut(1),
        "1 person has written in this answer. If a box they wrote in is taken out, Save asks first, and their words are kept.",
      );
      const { yes } = await saveSayingYes(who, live.state);
      assert.equal(yes.answer.status, 200, JSON.stringify(yes.answer.body));
      const saved = storedBlock("wa-s1");
      assert.deepEqual(saved.boxes.map((box) => [box.label, box.hint]), [
        ["What could go wrong", "One sentence."],
        ["Who would run it, and when", "Two or three sentences."],
      ]);
      assert.equal(saved.boxes[1].id, "wb-b2", "a box keeps its id when renamed and moved");
      assert.deepEqual(world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__wa-s1`), row, "the words are kept");
    });
  }

  test("the count is said when the most is near; at the most, Add a box is off and the count says why", async () => {
    const many = (n) => Array.from({ length: n }, (_, i) => ({ id: `wb-many${String(i).padStart(2, "0")}`, label: `A made-up heading ${i + 1}`, hint: "" }));
    w.reset(seed(withAnswer({ boxes: many(8), words: null })));
    const r = await editor(await dataFor("tess"), "wa-s1");
    assert.ok(!r.text().includes(WRITTEN_ANSWER_WORDS.boxesNear(8, 12)));
    await press(r, buttons(r, WRITTEN_ANSWER_WORDS.addBox)[0]);
    assert.ok(r.text().includes(WRITTEN_ANSWER_WORDS.boxesNear(9, 12)), "near: said");
    for (let n = 9; n < 12; n += 1) await press(r, buttons(r, WRITTEN_ANSWER_WORDS.addBox)[0]);
    assert.equal(blockIn(live.state, "wa-s1").boxes.length, L.maxAnswerBoxes);
    assert.ok(r.text().includes("12 of 12 boxes"));
    assert.equal(buttons(r, WRITTEN_ANSWER_WORDS.addBox)[0].props.disabled, true);
  });

  test("its range: the fewest alone, the most alone, both; saved as one end or both", async () => {
    for (const [fewest, most, expected] of [
      ["200", "", { min: 200, max: null }],
      ["", "300", { min: null, max: 300 }],
      ["150", "300", { min: 150, max: 300 }],
      ["", "", null],
    ]) {
      w.reset(seed());
      const r = await editor(await dataFor("zach"), "wa-s1");
      await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.fewest), fewest);
      await typeInto(r, fieldLabelled(r, WORD_RANGE_WORDS.most), most);
      const { answer } = await saveAs("zach", live.state);
      assert.equal(answer.status, 200, `${fewest}/${most}: ${JSON.stringify(answer.body)}`);
      assert.deepEqual(storedBlock("wa-s1").words, expected);
    }
  });

  test("Due set on its section: words and a lock, no choice; once anybody has sent it, why it can't change", async () => {
    w.reset(seed(withAnswer({ due: "dayBefore" }, "dayBefore")));
    let r = await editor(await dataFor("tess"), "wa-s1");
    assert.equal(groupNamed(r, WRITTEN_ANSWER_WORDS.due), undefined, "no choice");
    assert.ok(r.text().includes(`${WRITTEN_ANSWER_WORDS.due} The day before · set on the section`), r.text());
    assert.equal(WRITTEN_ANSWER_WORDS.setOnSection("before"), "Before the session · set on the section");
    assert.ok(!r.text().includes("It can’t change now"));
    wrote("mo", "wa-s1", { firstSentAt: NOW, submittedAt: NOW });
    r = await editor(await dataFor("tess"), "wa-s1");
    assert.ok(r.text().includes(SECTION_WORDS.lockedSent(1)));
  });

  test("its own Due outside a section with one: the choice of three, saved; once anybody has sent it, words and a lock, and a forced Save is refused", async () => {
    const r = await editor(await dataFor("tess"), "wa-s1");
    assert.deepEqual(radios(r, WRITTEN_ANSWER_WORDS.due).map((el) => wordsIn(el).trim()), ["Before the session", "The day before", "At the session"]);
    assert.equal(option(r, WRITTEN_ANSWER_WORDS.due, "Before the session").props["aria-checked"], true);
    await press(r, option(r, WRITTEN_ANSWER_WORDS.due, "The day before"));
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(storedBlock("wa-s1").due, "dayBefore");
    wrote("mo", "wa-s1", { firstSentAt: NOW, submittedAt: NOW });
    const data = await dataFor("tess");
    const locked = await editor(data, "wa-s1");
    assert.equal(groupNamed(locked, WRITTEN_ANSWER_WORDS.due), undefined);
    assert.ok(locked.text().includes(`${WRITTEN_ANSWER_WORDS.due} The day before ${SECTION_WORDS.lockedSent(1)}`), locked.text());
    let state = store.openEditor(data.stored);
    state = store.editorReducer(state, { type: "setBlock", id: "wa-s1", next: { ...blockIn(state, "wa-s1"), due: "atSession" } });
    const before = everything();
    const forced = await saveAs("tess", state);
    assert.equal(forced.answer.status, 409);
    assert.equal(forced.answer.body.error, EDIT_REFUSAL.dueAfterSent(1));
    assert.equal(everything(), before);
  });

  test("its minutes: a number, then none (no key)", async () => {
    const r = await editor(await dataFor("tess"), "wa-s1");
    await typeInto(r, fieldLabelled(r, WRITTEN_ANSWER_WORDS.minutes), "30");
    let { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(storedBlock("wa-s1").minutes, 30);
    const again = await editor(await dataFor("tess"), "wa-s1");
    await typeInto(again, fieldLabelled(again, WRITTEN_ANSWER_WORDS.minutes), "");
    ({ answer } = await saveAs("tess", live.state));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.ok(!("minutes" in storedBlock("wa-s1")));
  });
});

// ---------------------------------------------------------------------------

/**
 * The words a drawing says: its text, with a line typed in place read by its
 * value, in order; what an empty slot asks for (its placeholder, which a
 * participant never reads) left out.
 */
function wordsOf(html) {
  const asks = [TASK_WORDS.whatPlaceholder, WRITTEN_ANSWER_WORDS.questionPlaceholder, WRITTEN_ANSWER_WORDS.guidancePlaceholder];
  const text = textOf(html.replace(/<input[^>]*?\svalue="([^"]*)"[^>]*>/g, " $1 "));
  return asks.reduce((left, ask) => left.split(ask).join(" "), text).replace(/\s+/g, " ").trim();
}

describe("4. each kind drawn as the member's card draws it, with nothing done, on a course that takes its own applications", () => {
  const blocks = sectionedWeekBlocks();
  const child = (id) => blocks.flatMap((block) => (block.type === "part" ? block.blocks : [block])).find((block) => block.id === id);
  const ctx = {
    ...IDS,
    readOnly: false,
    selected: null,
    select() {},
    setBlock() {},
    blocks,
    stored: blocks,
    replaceBlocks() {},
    publicIds: new Set(),
    countsOf: () => NONE,
    readings: {},
    chooseReading() {},
    firstStopId: null,
    firstSourceId: null,
    sectionTitleMax: L.partTitle,
    limits: L,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
  };

  test("each kind is formed: its panel has a form of its own", () => {
    for (const type of ["task", "linkBox", "writtenAnswer"]) assert.equal(kindHasForm(type), true, type);
  });

  test("a task, each way it closes and each range, Google Drive or Docs only on and off: the member's card's words, its title typed in place", () => {
    const base = child("tk-s1");
    const variants = [
      base,
      { ...base, driveOnly: false },
      { ...base, closes: "link" },
      { ...base, closes: "answer", answerFewest: 10, answerWords: 40 },
      { ...base, closes: "answer", answerFewest: 10, answerWords: null },
      { ...base, closes: "answer", answerWords: null },
      { ...child("tk-s2") },
      { ...child("tk-s3") },
    ];
    for (const block of variants) {
      const drawn = renderToStaticMarkup(h(KINDS.task, { block, ctx }));
      const theirs = renderToStaticMarkup(taskCard(block));
      assert.equal(wordsOf(drawn), textOf(theirs), JSON.stringify([block.closes, block.answerFewest, block.answerWords, block.driveOnly]));
      assert.match(drawn, new RegExp(`aria-label="The task’s title"[^>]*value="${block.title}"|value="${block.title}"[^>]*aria-label="The task’s title"`));
    }
    // A fewest alone draws the member's words for it.
    assert.ok(wordsOf(renderToStaticMarkup(h(KINDS.task, { block: variants[4], ctx }))).includes("At least 10 words. Saves as you type."));
    assert.ok(wordsOf(renderToStaticMarkup(h(KINDS.task, { block: base, ctx }))).includes("Finish the task"), "the rulings' press, drawn");
  });

  test("a link box, with and without the line under its label, Google Drive or Docs only on and off: the member's card's words", () => {
    const base = child("lb-s1");
    for (const block of [base, { ...base, hint: "" }, { ...base, driveOnly: true }]) {
      const drawn = renderToStaticMarkup(h(KINDS.linkBox, { block, ctx }));
      assert.equal(wordsOf(drawn), textOf(renderToStaticMarkup(linkBoxCard(block))), JSON.stringify(block));
    }
  });

  test("a written answer, in one box with each range and in labelled boxes: the member's card's words, and Send my answer drawn", () => {
    const base = { ...child("wa-s1"), guidance: [{ type: "p", runs: [{ text: "A strong answer names one reason." }] }] };
    for (const block of [
      base,
      { ...base, words: { min: 200, max: null } },
      { ...base, words: { min: null, max: 300 } },
      { ...base, words: null, guidance: [] },
      { ...base, words: null, boxes: BOXES, due: "dayBefore" },
    ]) {
      const drawn = wordsOf(renderToStaticMarkup(h(KINDS.writtenAnswer, { block, ctx })));
      const theirs = textOf(renderToStaticMarkup(answerCard(block)));
      assert.ok(drawn.includes(` ${SEND_MY_ANSWER} `), "the rulings' press, drawn");
      assert.equal(drawn.replace(` ${SEND_MY_ANSWER} `, " "), theirs, JSON.stringify([block.words, block.boxes.length]));
    }
    const fewest = wordsOf(renderToStaticMarkup(h(KINDS.writtenAnswer, { block: { ...base, words: { min: 200, max: null } }, ctx })));
    assert.ok(fewest.includes("At least 200 words") && fewest.includes("0 of at least 200 words"), "a fewest alone draws the member's words for it");
  });
});

/** The member's own written answer card, for somebody taking part whose facilitators are not named yet, on a course that takes its own applications. */
function answerCard(block) {
  return h(CARDS.WrittenAnswerCard, {
    block,
    runId: SPRING,
    weekId: "w01",
    weekNumber: 1,
    row: null,
    loaded: true,
    loading: false,
    onRetry() {},
    ownBox: true,
    canWrite: true,
    readers: { kind: "facilitators", names: [] },
    leadName: null,
    feedback: null,
    dueDay: null,
    dayBeforeTime: null,
    first: false,
    todayKey: "",
    due: P.NO_DUE,
    rest: null,
    askedThen: null,
    wordRule: "intake",
    onSaved() {},
  });
}
