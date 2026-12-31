/**
 * THE WEEK EDITOR'S FORMS FOR A SECTION, THIS WEEK, A READING AND A
 * REFLECTION. Run with `npm test` (no emulator, no credentials).
 *
 * The forms are drawn by hand (React's hooks drawn by `tests/lib/
 * handRenderer.mjs`) inside the editor's own panel (`Panel.tsx`), over the
 * page's own store (`store.ts`), and every Save goes through the real Save
 * route, as the intake's lead and as an admin. What is stored is then read
 * as the member's page reads it.
 *
 *  1. A SECTION'S DUE: set from the section's panel and from This week's,
 *     the same field through the one function; nothing chosen says what the
 *     page works out now; the written answer in it takes it at Save; once
 *     anybody has sent that answer the choice is words and a lock, and a Save
 *     forced with a change is refused in the server's own sentence.
 *  2. A READING: every fact set in its panel, saved and drawn on the
 *     member's card; minutes as a number, then none (no key); a link changed
 *     with nobody on it kept as the same reading; with ticks, the question,
 *     the link held until it is answered, "same" keeping the id and the
 *     ticks, "different" asked at Save and a new id, the old ticks kept.
 *  3. A REFLECTION: one to two adds a question with a new id, typed in place,
 *     the first's answers untouched; two to one with an answer on the second
 *     is asked at Save; the limit is said only near it.
 *  4. EACH KIND DRAWN AS THE MEMBER'S CARD DRAWS IT, with nothing done: the
 *     reading's and the reflection's words (a question typed in place read by
 *     its value) equal to the member's card's; the section's title and
 *     opening words; This week and each section's minutes on the page.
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

const w = await makeWeeksTabWorld("__weekEditorForms");
const { world, draw, call, courseRoute, loadTs } = w;

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const EDITOR = join("features", "courses", "weekEditor");
const Page = (await loadTs(join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]", "page.tsx"))).default;
const R = { save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save") };
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const forms = await loadTs(join("lib", "courses", "weekEditor", "sectionsAndReadings.ts"));
const { SECTION_WORDS, THIS_WEEK_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "section.ts"));
const { MINUTES_WORDS, READING_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "reading.ts"));
const { REFLECTION_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "reflection.ts"));
const { EDITOR_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "page.ts"));
const { weekMinutesWords } = await loadTs(join("lib", "courses", "weekEditor", "outline.ts"));
const { EDIT_REFUSAL, SAVE_WORDS } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { WEEK_BLOCK_LIMITS } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const { thisWeekRows } = await loadTs(join("lib", "courses", "weekBlocks", "thisWeekRows.ts"));
const { taskWhenWords } = await loadTs(join("lib", "courses", "memberPageWords.ts"));
const { kindHasForm } = await loadTs(join(EDITOR, "kindList.ts"));
const { HAS_FORM: THIS_WEEK_HAS_FORM } = await loadTs(join(EDITOR, "panels", "thisWeek.tsx"));
const ThisWeekBox = (await loadTs(join(EDITOR, "ThisWeekBox.tsx"))).default;
const P = await loadTs(join(EDITOR, "kinds", "participant.ts"));
const KINDS = {
  part: (await loadTs(join(EDITOR, "kinds", "section.tsx"))).default,
  source: (await loadTs(join(EDITOR, "kinds", "reading.tsx"))).default,
  reflection: (await loadTs(join(EDITOR, "kinds", "reflection.tsx"))).default,
};
const CARDS = {
  SourceCard: (await loadTs(join("features", "courses", "weekBlocks", "SourceCard.tsx"))).default,
  ReflectStop: (await loadTs(join("features", "courses", "weekBlocks", "ReflectStop.tsx"))).default,
};

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const IDS = { runId: SPRING, weekId: "w01", weekNumber: 1 };
const NONE = { ticks: 0, answers: 0, sent: 0 };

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
const tick = (who, item) =>
  world.db.seed(`courseProgress/${SPRING}__${who}__${item}`, { runId: SPRING, uid: who, weekNumber: 1, itemKind: "material", itemId: item, completed: true, completedAt: NOW });
const wrote = (who, item, more = {}) =>
  world.db.seed(`courseExerciseResponses/${SPRING}__${who}__w01__${item}`, { runId: SPRING, uid: who, weekId: "w01", weekNumber: 1, exerciseId: item, responseType: "text", text: "Some words of mine.", ...more });

/** The data the page hands its client half, as `who` opens it. */
async function dataFor(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return page.element.props.data;
}

/** Everybody the same Save must refuse, each with nothing written: the lead of the term's other intake, and a member placed in the course's group. */
const REFUSED = [
  ["nadia", "the lead of the term's other intake"],
  ["mo", "a member placed in the course's group"],
];

/**
 * A Save of the store's week, through the real route, as `who`: the route's
 * answer read as the page reads it. The same Save is first sent by each
 * caller it must refuse, and each is refused with nothing written.
 */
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

/** A Save that asks first, said yes to: the answer to the yes. */
async function saveSayingYes(who, state) {
  const asked = await saveAs(who, state);
  assert.equal(asked.answer.status, 409, JSON.stringify(asked.answer.body));
  assert.equal(asked.outcome.kind, "asks");
  return saveAs(who, state, asked.outcome.confirm);
}

// ---------------------------------------------------------------------------
// The forms, drawn by hand inside the editor's own panel, over the page's store
// ---------------------------------------------------------------------------

const HAND = "__weekEditorFormsHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
globalThis.__weekEditorFormsBrowser = { h };
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorFormsBrowser.h('a', { href, ...rest }, children); }"],
    ["next/navigation", "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} }; }\nexport function usePathname() { return '/edit'; }"],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
    // Words with marks, typeable: the slot a later change makes typeable, stood in by one box that hands back what is typed.
    [
      "../ProseSlot",
      "export default function ProseSlot(p) { return globalThis.__weekEditorFormsBrowser.h('textarea', { 'aria-label': p.label, 'data-line': p.line ? 'line' : 'prose', value: JSON.stringify(p.value), readOnly: p.readOnly, onChange: (e) => p.onChange(JSON.parse(e.target.value)) }); }",
    ],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const HandPanel = (await hand.loadTs(join(EDITOR, "Panel.tsx"))).default;
const HandKinds = {
  part: (await hand.loadTs(join(EDITOR, "kinds", "section.tsx"))).default,
  source: (await hand.loadTs(join(EDITOR, "kinds", "reading.tsx"))).default,
  reflection: (await hand.loadTs(join(EDITOR, "kinds", "reflection.tsx"))).default,
};

/** What the drawn page holds now: the store's state, read after each press. */
const live = { state: null };

/** The editor's store and its panel (and the kinds named in `shown`, drawn on the page), as the page wires them. */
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
    sectionTitleMax: WEEK_BLOCK_LIMITS.partTitle,
    limits: WEEK_BLOCK_LIMITS,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
  };
  const all = state.blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]);
  return h(
    "div",
    null,
    ...shown.map((id) => {
      const block = all.find((each) => each.id === id);
      return h(HandKinds[block.type], { key: id, block, ctx, sectionNumber: 1 });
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
      limits: WEEK_BLOCK_LIMITS,
      tools: {},
    }),
  );
}

async function editor(data, chosen, shown = [], readOnly = false) {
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
/** The choice named `label`, and its option saying `words`. */
const groupNamed = (r, label) => r.elements().find((el) => el.props?.role === "radiogroup" && el.props["aria-label"] === label);
const option = (r, label, words) => {
  const group = groupNamed(r, label);
  assert.ok(group, `a choice named ${label}`);
  const found = within(group).find((el) => el.props?.role === "radio" && wordsIn(el).includes(words));
  assert.ok(found, `${label}: ${words}`);
  return found;
};
/** The field labelled `words` (a label over it, by its id). */
const fieldLabelled = (r, words) => {
  const label = r.elements().find((el) => el.type === "label" && wordsIn(el).trim() === words);
  assert.ok(label, `a label ${words}`);
  return r.elements().find((el) => (el.type === "input" || el.type === "select") && el.props.id === label.props.htmlFor);
};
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

describe("1. a section's Due, from its own panel and from This week's", () => {
  test("both panels set the same field through the one function; nothing chosen says what the page works out now", async () => {
    const data = await dataFor("tess");
    const r = await editor(data, store.THIS_WEEK);
    const text = r.text();
    for (const words of [THIS_WEEK_WORDS.title, THIS_WEEK_WORDS.writesItself, THIS_WEEK_WORDS.due, THIS_WEEK_WORDS.inAll, weekMinutesWords(data.stored.blocks)]) {
      assert.ok(text.includes(words), `This week's panel: ${words}`);
    }
    // Each section by its number and title, with the three choices and none chosen.
    const titles = data.stored.blocks.filter((block) => block.type === "part").map((part, index) => THIS_WEEK_WORDS.sectionLabel(index + 1, part.title));
    assert.deepEqual(titles, ["1. Read: two short pieces", "2. Reflect on what you read", "3. Try the tool", "4. Your written answer"]);
    for (const label of titles) {
      const group = groupNamed(r, label);
      assert.deepEqual(within(group).filter((el) => el.props?.role === "radio").map((el) => wordsIn(el).trim()), ["Before the session", "The day before", "At the session"]);
      assert.ok(within(group).every((el) => el.props?.["aria-checked"] !== true), `${label}: nothing chosen`);
    }
    const notChosen = (words) => words.split(SECTION_WORDS.notChosen("before", false)).length - 1;
    assert.equal(notChosen(text), 3, "each of the three sections with no written answer");
    assert.equal(SECTION_WORDS.notChosen("before", true), "Not chosen: it follows its written answer, before the session.");
    assert.ok(text.includes(SECTION_WORDS.notChosen("before", true)), "the section with a written answer follows it");
    assert.equal(text.split(SECTION_WORDS.answerTakesIt).length - 1, 1, "the line under the one section holding a written answer");

    // From This week's panel.
    const stored1 = data.stored.blocks.find((block) => block.id === "pt-s1");
    await press(r, option(r, "1. Read: two short pieces", "At the session"));
    assert.deepEqual(blockIn(live.state, "pt-s1"), forms.withSectionDue(stored1, "atSession"));
    assert.equal(groupNamed(r, "1. Read: two short pieces") && option(r, "1. Read: two short pieces", "At the session").props["aria-checked"], true);
    assert.equal(notChosen(r.text()), 2, "the chosen one no longer says it is not chosen");
    assert.equal(live.state.unsaved, true);

    // From the section's own panel: the same field, through the same function.
    live.state = null;
    const own = await editor(data, "pt-s4");
    assert.ok(own.text().includes(SECTION_WORDS.minutes) && own.text().includes(SECTION_WORDS.addedUp));
    assert.ok(own.text().includes(EDITOR_WORDS.noMinutesYet), "a section whose blocks carry no minutes says so, as the rail does");
    assert.ok(own.text().includes(SECTION_WORDS.answerTakesIt));
    await press(own, option(own, SECTION_WORDS.due, "The day before"));
    const stored4 = data.stored.blocks.find((block) => block.id === "pt-s4");
    assert.deepEqual(blockIn(live.state, "pt-s4"), forms.withSectionDue(stored4, "dayBefore"));
    assert.equal(blockIn(live.state, "wa-s1").due, "dayBefore", "its written answer takes it");
  });

  test("the section's panel says its minutes as the rail says them", async () => {
    const data = await dataFor("tess");
    const r = await editor(data, "pt-s3");
    assert.ok(r.text().includes("35 min"), r.text());
  });

  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} sets a Due in This week's panel and saves: the section and its written answer take it, and the member's This week says it`, async () => {
      const data = await dataFor(who);
      const r = await editor(data, store.THIS_WEEK);
      await press(r, option(r, "4. Your written answer", "The day before"));
      await press(r, option(r, "2. Reflect on what you read", "At the session"));
      const { answer, outcome } = await saveAs(who, live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(outcome.kind, "saved");
      assert.equal(storedBlock("pt-s4").due, "dayBefore");
      assert.equal(storedBlock("wa-s1").due, "dayBefore", "the written answer in it takes the section's Due at Save");
      assert.equal(storedBlock("pt-s2").due, "atSession");
      assert.equal(storedBlock("pt-s1").due ?? null, null, "a section nobody chose for keeps none");
      // What the member's page reads: This week, worked out from the sections, by the one reader every page asks.
      const rows = thisWeekRows(world.db.read(W1).blocks).rows;
      assert.deepEqual(
        rows.map((row) => [row.key, row.when]),
        [
          ["pt-s1", "before"],
          ["pt-s2", "atSession"],
          ["pt-s3", "before"],
          ["pt-s4", "dayBefore"],
        ],
      );
    });
  }

  test("once anybody has sent the written answer, the choice is words and a lock, and a Save forced with a change is refused in the server's sentence", async () => {
    wrote("mo", "wa-s1", { firstSentAt: NOW, submittedAt: NOW });
    const data = await dataFor("tess");
    assert.deepEqual(data.counts["wa-s1"], { ticks: 0, answers: 1, sent: 1 });
    for (const [chosen, label] of [
      ["pt-s4", SECTION_WORDS.due],
      [store.THIS_WEEK, "4. Your written answer"],
    ]) {
      const r = await editor(data, chosen);
      assert.equal(groupNamed(r, label), undefined, `${label}: no choice offered`);
      const text = r.text();
      assert.ok(text.includes(`${label} Before the session ${SECTION_WORDS.lockedSent(1)}`), text);
      assert.equal(SECTION_WORDS.lockedSent(1), "It can’t change now: 1 person has sent this answer.");
      assert.equal(SECTION_WORDS.lockedSent(3), "It can’t change now: 3 people have sent this answer.");
    }
    // The other sections can still be chosen.
    const r = await editor(data, store.THIS_WEEK);
    assert.ok(groupNamed(r, "1. Read: two short pieces"));
    // A Save forced with a change: refused in the server's own sentence, and nothing written.
    let state = store.openEditor(data.stored);
    const part = state.blocks.find((block) => block.id === "pt-s4");
    state = store.editorReducer(state, { type: "setBlock", id: "pt-s4", next: forms.withSectionDue(part, "atSession") });
    const before = everything();
    const { answer } = await saveAs("tess", state);
    assert.equal(answer.status, 409);
    assert.equal(answer.body.error, EDIT_REFUSAL.dueAfterSent(1));
    assert.equal(everything(), before);
  });

  test("while somebody else holds the week, a Due can't be chosen", async () => {
    const r = await editor(await dataFor("tess"), store.THIS_WEEK, [], true);
    for (const el of within(groupNamed(r, "1. Read: two short pieces")).filter((each) => each.props?.role === "radio")) assert.equal(el.props.disabled, true);
  });
});

// ---------------------------------------------------------------------------

describe("2. a reading", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} sets each fact in the panel; saved, the member's card draws it`, async () => {
      const data = await dataFor(who);
      const r = await editor(data, "src-s2", ["src-s2"]);
      for (const words of [READING_WORDS.whatItIs, READING_WORDS.title, READING_WORDS.link, READING_WORDS.opensInNewTab, READING_WORDS.openIt, READING_WORDS.by, READING_WORDS.byHint, READING_WORDS.date, READING_WORDS.minutes, READING_WORDS.min, READING_WORDS.lead, READING_WORDS.note]) {
        assert.ok(r.text().includes(words), `the panel says ${words}`);
      }
      assert.ok(!r.text().includes(READING_WORDS.compute), "what a notebook needs, only for a notebook");
      const leadField = fieldLabelled(r, READING_WORDS.lead);
      assert.equal(leadField.props.placeholder, READING_WORDS.leadPlaceholder);
      // "Open it" opens the link as typed, in a new tab.
      const open = r.elements().find((el) => el.type === "a" && wordsIn(el).includes(READING_WORDS.openIt));
      assert.deepEqual([open.props.href, open.props.target, open.props.rel], ["https://example.org/second", "_blank", "noopener noreferrer"]);

      await typeInto(r, fieldLabelled(r, READING_WORDS.whatItIs), "watchOrRead");
      await typeInto(r, fieldLabelled(r, READING_WORDS.title), "A second made-up piece, read again");
      await typeInto(r, fieldLabelled(r, READING_WORDS.by), "A made-up author");
      await typeInto(r, fieldLabelled(r, READING_WORDS.date), "2026");
      await typeInto(r, fieldLabelled(r, READING_WORDS.minutes), "25");
      await typeInto(r, fieldLabelled(r, READING_WORDS.lead), "pages 3 to 9 of");
      const note = r.elements().find((el) => el.type === "textarea" && el.props["aria-label"] === READING_WORDS.note);
      assert.equal(note.props["data-line"], "line", "the note is one line with marks");
      await typeInto(r, note, JSON.stringify([{ text: "The made-up part to read first." }]));
      // On the page, the card follows at once, its time the one the Save will write from the minutes.
      const card = r.text();
      for (const words of ["Watch or read", "About 25 minutes", "A made-up author · 2026", "pages 3 to 9 of", "A second made-up piece, read again", "The made-up part to read first."]) {
        assert.ok(card.includes(words), `drawn at once: ${words}`);
      }
      const { answer } = await saveAs(who, live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      const saved = storedBlock("src-s2");
      assert.equal(saved.id, "src-s2");
      assert.deepEqual(
        { kind: saved.kind, title: saved.title, by: saved.by, date: saved.date, minutes: saved.minutes, time: saved.time, lead: saved.lead, note: saved.note },
        { kind: "watchOrRead", title: "A second made-up piece, read again", by: "A made-up author", date: "2026", minutes: 25, time: "About 25 minutes", lead: "pages 3 to 9 of", note: [{ text: "The made-up part to read first." }] },
      );
      // The member's own card, drawn from what is stored.
      const member = textOf(renderToStaticMarkup(memberCard(saved)));
      for (const words of ["Watch or read", "About 25 minutes", "A made-up author · 2026", "pages 3 to 9 of", "A second made-up piece, read again", "The made-up part to read first."]) {
        assert.ok(member.includes(words), `the member reads: ${words}`);
      }
    });
  }

  test("minutes are a whole number up to the model's most, or none: anything else is not taken, and said; emptied, the reading keeps no key at all", async () => {
    assert.deepEqual(forms.minutesTyped("", 600), { minutes: null });
    assert.deepEqual(forms.minutesTyped("007", 600), { minutes: 7 });
    assert.deepEqual(forms.minutesTyped("600", 600), { minutes: 600 });
    for (const typed of ["2.5", "abc", "1 hour", "15 to 20", "601", "-5"]) assert.equal(forms.minutesTyped(typed, 600), "refused", typed);
    {
      const r = await editor(await dataFor("tess"), "src-s1");
      await typeInto(r, fieldLabelled(r, READING_WORDS.minutes), "15");
      await typeInto(r, fieldLabelled(r, READING_WORDS.minutes), "15 to 20");
      assert.equal(blockIn(live.state, "src-s1").minutes, 15, "words are never read as another number: the field keeps what it had");
      assert.equal(fieldLabelled(r, READING_WORDS.minutes).props.value, "15");
      assert.ok(r.text().includes(MINUTES_WORDS.refused(600)), "and says why");
      assert.equal(MINUTES_WORDS.refused(600), "Minutes are a whole number, up to 600. What you typed wasn’t taken.");
      await typeInto(r, fieldLabelled(r, READING_WORDS.minutes), "6000");
      assert.equal(blockIn(live.state, "src-s1").minutes, 15, "more than the most is not taken either");
      await typeInto(r, fieldLabelled(r, READING_WORDS.minutes), "20");
      assert.ok(!r.text().includes(MINUTES_WORDS.refused(600)), "the line goes once a number is taken");
    }
    const data = await dataFor("tess");
    const r = await editor(data, "src-s1");
    await typeInto(r, fieldLabelled(r, READING_WORDS.minutes), "20");
    assert.equal(blockIn(live.state, "src-s1").minutes, 20);
    let { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(storedBlock("src-s1").minutes, 20);
    const again = await editor(await dataFor("tess"), "src-s1");
    assert.equal(fieldLabelled(again, READING_WORDS.minutes).props.value, "20");
    await typeInto(again, fieldLabelled(again, READING_WORDS.minutes), "");
    assert.ok(!("minutes" in blockIn(live.state, "src-s1")), "no key, never null");
    ({ answer } = await saveAs("tess", live.state));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.ok(!("minutes" in storedBlock("src-s1")));
  });

  test("a notebook says what it needs to run; another kind keeps none", async () => {
    const r = await editor(await dataFor("tess"), "src-s1");
    await typeInto(r, fieldLabelled(r, READING_WORDS.whatItIs), "notebook");
    await typeInto(r, fieldLabelled(r, READING_WORDS.compute), "A free notebook service");
    assert.equal(blockIn(live.state, "src-s1").compute, "A free notebook service");
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(storedBlock("src-s1").compute, "A free notebook service");
    const back = await editor(await dataFor("tess"), "src-s1");
    await typeInto(back, fieldLabelled(back, READING_WORDS.whatItIs), "read");
    assert.equal(blockIn(live.state, "src-s1").compute, "");
    assert.ok(!back.text().includes(READING_WORDS.compute));
  });

  test("a link changed on a reading nobody had ticked: kept as typed, the choice offered and not needed; sent with no choice, the Save keeps it as the same reading", async () => {
    const r = await editor(await dataFor("tess"), "src-s1");
    await typeInto(r, fieldLabelled(r, READING_WORDS.link), "https://example.com/first-moved");
    assert.equal(blockIn(live.state, "src-s1").url, "https://example.com/first-moved", "kept as typed");
    assert.deepEqual(live.state.readings, {}, "no choice is sent that nobody chose");
    assert.ok(r.text().includes(READING_WORDS.sameQuestion) && r.text().includes(READING_WORDS.askedNobody), "the choice is offered, with what the Save does without it");
    assert.ok(!r.text().includes(READING_WORDS.asked));
    assert.ok(within(groupNamed(r, READING_WORDS.sameQuestion)).every((el) => el.props?.["aria-checked"] !== true), "nothing chosen");
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body.reminted, []);
    assert.equal(storedBlock("src-s1").url, "https://example.com/first-moved");
    // Typed back to the stored link, any choice is taken back, and nothing is asked.
    const again = await editor(await dataFor("tess"), "src-s1");
    await typeInto(again, fieldLabelled(again, READING_WORDS.link), "https://example.com/other");
    await press(again, option(again, READING_WORDS.sameQuestion, READING_WORDS.same));
    assert.deepEqual(live.state.readings, { "src-s1": "same" });
    await typeInto(again, fieldLabelled(again, READING_WORDS.link), "https://example.com/first-moved");
    assert.deepEqual(live.state.readings, {});
    assert.ok(!again.text().includes(READING_WORDS.sameQuestion));
  });

  test("a link longer than a reading keeps is said, never cut short", async () => {
    const r = await editor(await dataFor("tess"), "src-s1");
    const field = fieldLabelled(r, READING_WORDS.link);
    assert.equal(field.props.maxLength, undefined, "nothing cuts it");
    const long = `https://example.com/${"a".repeat(WEEK_BLOCK_LIMITS.linkUrl)}`;
    assert.ok(!r.text().includes(READING_WORDS.linkTooLong(WEEK_BLOCK_LIMITS.linkUrl)));
    await typeInto(r, field, long);
    assert.equal(fieldLabelled(r, READING_WORDS.link).props.value, long, "the whole address is there");
    assert.ok(r.text().includes(READING_WORDS.linkTooLong(WEEK_BLOCK_LIMITS.linkUrl)));
    assert.equal(READING_WORDS.linkTooLong(500), "This link is longer than 500 characters, so it can’t be saved. Use a shorter address.");
  });

  test("“Open it” and the card's title link are drawn only under the scheme the code writes itself, and open the same place the old link did", async () => {
    const { safeSourceUrl } = await loadTs(join("lib", "courses", "weekBlocks", "prose.ts"));
    // [typed, whether it is linked]
    const CASES = [
      ["https://example.com", true],
      ["https://example.com/a/b?c=1&d=two#part-3", true],
      ["https://example.com:8443/with-a-port", true],
      ["HTTPS://Example.COM/Upper", true],
      ["  https://example.com/spaced  ", true],
      ["https://exam\nple.com/pa\tth", true],
      ["javascript:alert(1)", false],
      ["JavaScript:alert(1)", false],
      ["java\nscript:alert(1)", false],
      ["data:text/html,<script>alert(1)</script>", false],
      ["https://user:pass@example.com/", false],
      ["https://user@example.com/", false],
      ["http://example.com/", false],
      ["//example.com/path", false],
      ["mailto:someone@example.com", false],
      ["", false],
    ];
    // The panel's "Open it", and the card on the page, whose title is its link.
    const r = await editor(await dataFor("tess"), "src-s1", ["src-s1"]);
    const openIt = () => r.elements().filter((el) => el.type === "a" && wordsIn(el).includes(READING_WORDS.openIt));
    const cardLinks = () => r.elements().filter((el) => el.type === "a" && !wordsIn(el).includes(READING_WORDS.openIt));
    for (const [typed, linked] of CASES) {
      const href = forms.openItHref(typed);
      await typeInto(r, fieldLabelled(r, READING_WORDS.link), typed);
      const drawn = openIt();
      if (!linked) {
        assert.equal(href, null, JSON.stringify(typed));
        assert.equal(drawn.length, 0, `no Open it for ${JSON.stringify(typed)}`);
        assert.equal(cardLinks().length, 0, `no link on the card for ${JSON.stringify(typed)}`);
        continue;
      }
      assert.ok(typeof href === "string" && href.startsWith("https://"), `${JSON.stringify(typed)}: ${href}`);
      assert.equal(new URL(href).host, new URL(typed.trim()).host, `the typed host: ${JSON.stringify(typed)}`);
      assert.deepEqual(drawn.map((el) => el.props.href), [href], `the panel draws it: ${JSON.stringify(typed)}`);
      assert.deepEqual(cardLinks().map((el) => el.props.href), [href], `the card draws it: ${JSON.stringify(typed)}`);
    }
    // Every address the old code linked (the source's address as typed) opens the same place now.
    for (const [typed] of CASES) {
      const old = safeSourceUrl(typed.trim());
      if (old === null) {
        assert.equal(forms.openItHref(typed), null, JSON.stringify(typed));
        continue;
      }
      const [was, now] = [new URL(old), new URL(forms.openItHref(typed))];
      assert.deepEqual([now.protocol, now.host, now.pathname, now.search, now.hash], [was.protocol, was.host, was.pathname, was.search, was.hash], JSON.stringify(typed));
    }
  });

  test("with ticks, the question; the new link held, not kept, until it is answered: a Save meanwhile keeps the old link", async () => {
    tick("mo", "src-s1");
    const data = await dataFor("tess");
    assert.equal(data.counts["src-s1"].ticks, 1);
    const r = await editor(data, "src-s1");
    await typeInto(r, fieldLabelled(r, READING_WORDS.link), "https://example.com/first-moved");
    const text = r.text();
    for (const words of [READING_WORDS.sameQuestion, READING_WORDS.same, READING_WORDS.sameLine, READING_WORDS.different, READING_WORDS.differentLine, READING_WORDS.asked]) {
      assert.ok(text.includes(words), `asked: ${words}`);
    }
    assert.equal(fieldLabelled(r, READING_WORDS.link).props.value, "https://example.com/first-moved", "the field shows what was typed");
    assert.equal(blockIn(live.state, "src-s1").url, "https://example.com/first", "the store keeps the old link");
    assert.deepEqual(live.state.readings, {});
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(storedBlock("src-s1").url, "https://example.com/first", "the question unanswered keeps the old link");
  });

  test("“Yes, the same reading”: saved at the new address, its id kept, the tick still shown on the member's card", async () => {
    tick("mo", "src-s1");
    const r = await editor(await dataFor("tess"), "src-s1");
    await typeInto(r, fieldLabelled(r, READING_WORDS.link), "https://example.com/first-moved");
    await press(r, option(r, READING_WORDS.sameQuestion, READING_WORDS.same));
    assert.equal(blockIn(live.state, "src-s1").url, "https://example.com/first-moved");
    assert.deepEqual(live.state.readings, { "src-s1": "same" });
    assert.equal(option(r, READING_WORDS.sameQuestion, READING_WORDS.same).props["aria-checked"], true);
    const { answer } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const saved = storedBlock("src-s1");
    assert.equal(saved.url, "https://example.com/first-moved");
    const row = world.db.read(`courseProgress/${SPRING}__mo__src-s1`);
    assert.equal(row.itemId, saved.id, "the tick keys the reading still");
    assert.match(renderToStaticMarkup(memberCard(saved, (id) => id === row.itemId)), /checked=""/, "the member's card shows it ticked");
  });

  test("“No, a different one”: the Save asks before it takes the old reading out; then a new id, the old tick kept and no longer shown", async () => {
    tick("mo", "src-s1");
    const r = await editor(await dataFor("tess"), "src-s1");
    await typeInto(r, fieldLabelled(r, READING_WORDS.link), "https://example.com/another-piece");
    await press(r, option(r, READING_WORDS.sameQuestion, READING_WORDS.different));
    assert.deepEqual(live.state.readings, { "src-s1": "different" });
    const before = everything();
    const asked = await saveAs("tess", live.state);
    assert.equal(asked.answer.status, 409, JSON.stringify(asked.answer.body));
    assert.equal(asked.outcome.kind, "asks");
    assert.equal(everything(), before, "nothing written before the yes");
    const yes = await saveAs("tess", live.state, asked.outcome.confirm);
    assert.equal(yes.answer.status, 200, JSON.stringify(yes.answer.body));
    assert.equal(storedBlock("src-s1"), null, "the old reading is out");
    const fresh = world.db.read(W1).blocks.find((block) => block.id === "pt-s1").blocks[0];
    assert.equal(fresh.url, "https://example.com/another-piece");
    assert.notEqual(fresh.id, "src-s1");
    assert.ok(world.db.read(`courseProgress/${SPRING}__mo__src-s1`), "the old tick is kept");
  });
});

describe("2b. a changed link sent with no choice: the Save decides, at the Save", () => {
  const MOVED = "https://example.com/first-moved";
  const QUESTION = () => SAVE_WORDS.sayWhich([{ sourceKind: "read", label: "A first made-up piece", people: 1 }]);
  /** The Save's question about src-s1, with one person counted and nobody named, and nothing written. */
  async function askedAbout(who, before) {
    const { answer, outcome } = await saveAs(who, live.state);
    assert.equal(answer.status, 409, JSON.stringify(answer.body));
    assert.equal(answer.body.error, QUESTION());
    assert.equal(
      QUESTION(),
      "Nothing was saved: the link of the reading “A first made-up piece” (1 person) has changed, and somebody has ticked, rated or written a note on it. Say in its panel whether it’s the same reading at a new address, which keeps every tick, or a different one.",
    );
    assert.equal(answer.body.question, answer.body.error);
    assert.deepEqual(answer.body.sayWhich, [{ blockId: "src-s1", type: "source", label: "A first made-up piece", people: 1 }]);
    assert.equal(answer.body.total, 1);
    assert.ok(!/"mo"|Lindgren|"uid"/.test(JSON.stringify(answer.body)), "counted, never named");
    // The page says the Save's own sentence.
    assert.deepEqual([outcome.kind, outcome.error], ["refused", QUESTION()]);
    assert.equal(everything(), before, "nothing written");
  }

  for (const who of ["tess", "zach"]) {
    const as = who === "tess" ? "the intake's lead" : "an admin";

    test(`${as}: a tick made after the page's data was read stops the Save, which asks; the page asks, and “the same reading” then saves, the id and the tick kept`, async () => {
      const r = await editor(await dataFor(who), "src-s1");
      await typeInto(r, fieldLabelled(r, READING_WORDS.link), MOVED);
      assert.deepEqual(live.state.readings, {});
      tick("mo", "src-s1");
      await askedAbout(who, everything());
      // The page's question, for that reading: answered, the Save is sent again with the answer.
      await press(r, option(r, READING_WORDS.sameQuestion, READING_WORDS.same));
      assert.deepEqual(live.state.readings, { "src-s1": "same" });
      const { answer } = await saveAs(who, live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(answer.body.reminted, []);
      assert.equal(storedBlock("src-s1").url, MOVED);
      assert.equal(world.db.read(`courseProgress/${SPRING}__mo__src-s1`).itemId, "src-s1", "the tick keys the reading still");
    });

    test(`${as}: a rating and a private note with no tick stop it too; “a different one” then makes a new reading, asked first, the rating and the note kept where they were`, async () => {
      const path = `courseProgress/${SPRING}__mo__src-s1`;
      world.db.seed(path, { runId: SPRING, uid: "mo", weekNumber: 1, itemKind: "material", itemId: "src-s1", completed: false, rating: 4, privateNote: "A made-up note of mine." });
      const kept = world.db.read(path);
      const data = await dataFor(who);
      assert.equal(data.counts["src-s1"]?.ticks ?? 0, 0, "the page's counts see no tick");
      const r = await editor(data, "src-s1");
      await typeInto(r, fieldLabelled(r, READING_WORDS.link), "https://example.com/another-piece");
      await askedAbout(who, everything());
      await press(r, option(r, READING_WORDS.sameQuestion, READING_WORDS.different));
      const yes = await saveSayingYes(who, live.state);
      assert.equal(yes.answer.status, 200, JSON.stringify(yes.answer.body));
      assert.equal(storedBlock("src-s1"), null, "the old reading is out");
      assert.equal(world.db.read(W1).blocks.find((block) => block.id === "pt-s1").blocks[0].url, "https://example.com/another-piece");
      assert.deepEqual(world.db.read(path), kept, "the rating and the note are kept, on the old reading");
    });

    test(`${as}: nobody with anything on it: saved as the same reading, nothing asked`, async () => {
      const r = await editor(await dataFor(who), "src-s2");
      await typeInto(r, fieldLabelled(r, READING_WORDS.link), "https://example.org/second-moved");
      assert.deepEqual(live.state.readings, {});
      const { answer } = await saveAs(who, live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(answer.body.reminted, []);
      assert.equal(storedBlock("src-s2").url, "https://example.org/second-moved");
    });

    test(`${as}: staff's own choice is sent and taken, each way, with nobody on it: the same keeps the id, a different one is a new reading and nothing is asked`, async () => {
      const r = await editor(await dataFor(who), "src-s2");
      await typeInto(r, fieldLabelled(r, READING_WORDS.link), "https://example.org/second-moved");
      await press(r, option(r, READING_WORDS.sameQuestion, READING_WORDS.same));
      assert.deepEqual(store.saveBodyOf(live.state).body.readings, { "src-s2": "same" });
      let { answer } = await saveAs(who, live.state);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(answer.body.reminted, []);
      const again = await editor(await dataFor(who), "src-s2");
      await typeInto(again, fieldLabelled(again, READING_WORDS.link), "https://example.org/a-third-piece");
      await press(again, option(again, READING_WORDS.sameQuestion, READING_WORDS.different));
      assert.deepEqual(store.saveBodyOf(live.state).body.readings, { "src-s2": "different" });
      ({ answer } = await saveAs(who, live.state));
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(answer.body.reminted.map((entry) => [entry.from, entry.why]), [["src-s2", "differentReading"]]);
      assert.equal(storedBlock("src-s2"), null);
    });
  }
});

/** The member's own card for one reading, as the member's page hands it to somebody taking part. */
function memberCard(block, isDone = () => false) {
  return h(CARDS.SourceCard, {
    sources: [block],
    runId: SPRING,
    uid: "mo",
    weekNumber: 1,
    showTicks: true,
    canWrite: true,
    canNote: true,
    due: P.NO_DUE,
    now: P.NO_MOMENT,
    isDone,
    rows: new Map(),
    onTick() {},
    ticksLine: null,
    privateNoteHint: P.PARTICIPANT_LINES.noteHint,
    canRate: false,
  });
}

// ---------------------------------------------------------------------------

describe("3. a reflection", () => {
  test("one to two adds a question with a new id, typed in place; saved, the first and what people wrote to it are untouched", async () => {
    wrote("mo", "rp-s1", { kind: "reflection" });
    const answered = world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__rp-s1`);
    const data = await dataFor("tess");
    const r = await editor(data, "rs-s1", ["rs-s1"]);
    for (const words of [REFLECTION_WORDS.questions, REFLECTION_WORDS.one, REFLECTION_WORDS.two, REFLECTION_WORDS.twoIsMost, REFLECTION_WORDS.minutes, REFLECTION_WORDS.min]) {
      assert.ok(r.text().includes(words), words);
    }
    assert.equal(option(r, REFLECTION_WORDS.questions, REFLECTION_WORDS.one).props["aria-checked"], true);
    await press(r, option(r, REFLECTION_WORDS.questions, REFLECTION_WORDS.two));
    const prompts = blockIn(live.state, "rs-s1").prompts;
    assert.equal(prompts.length, 2);
    assert.deepEqual(prompts[0], { id: "rp-s1", text: "What would change your mind?" });
    assert.match(prompts[1].id, /^rp-[a-z0-9]{10}$/);
    assert.equal(prompts[1].text, "");
    // The second question, typed where a participant reads it.
    // CHANGED ON PURPOSE: a question is typed in a box that wraps its words (a textarea of one line of words).
    const second = r.elements().find((el) => el.type === "textarea" && el.props["aria-label"] === REFLECTION_WORDS.questionLabel(2));
    assert.equal(second.props.placeholder, REFLECTION_WORDS.questionPlaceholder);
    await typeInto(r, second, "What would you check first?");
    await typeInto(r, fieldLabelled(r, REFLECTION_WORDS.minutes), "5");
    const { answer, outcome } = await saveAs("tess", live.state);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const saved = storedBlock("rs-s1");
    assert.equal(saved.minutes, 5);
    assert.deepEqual(saved.prompts.map((prompt) => prompt.text), ["What would change your mind?", "What would you check first?"]);
    assert.equal(saved.prompts[0].id, "rp-s1", "the first keeps its id");
    assert.match(saved.prompts[1].id, /^rp-[a-z0-9]{10}$/);
    assert.deepEqual(world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__rp-s1`), answered, "what was written to the first is untouched");
    assert.equal(outcome.kind, "saved");
  });

  test("two to one, with somebody's words on the second, takes it out only after the Save asks; the words are kept", async () => {
    const blocks = sectionedWeekBlocks().map((block) =>
      block.id === "pt-s2"
        ? { ...block, blocks: [{ id: "rs-s1", type: "reflection", prompts: [{ id: "rp-s1", text: "What would change your mind?" }, { id: "rp-s2", text: "What would you check first?" }] }] }
        : block,
    );
    w.reset(seed(blocks));
    wrote("mo", "rp-s2", { kind: "reflection" });
    const r = await editor(await dataFor("zach"), "rs-s1");
    assert.equal(option(r, REFLECTION_WORDS.questions, REFLECTION_WORDS.two).props["aria-checked"], true);
    await press(r, option(r, REFLECTION_WORDS.questions, REFLECTION_WORDS.one));
    assert.deepEqual(blockIn(live.state, "rs-s1").prompts, [{ id: "rp-s1", text: "What would change your mind?" }]);
    assert.ok(!r.text().includes("Save and take it out"), "nothing is asked on the page");
    const yes = await saveSayingYes("zach", live.state);
    assert.equal(yes.answer.status, 200, JSON.stringify(yes.answer.body));
    assert.deepEqual(storedBlock("rs-s1").prompts.map((prompt) => prompt.id), ["rp-s1"]);
    assert.ok(world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__rp-s2`), "what was written is kept");
  });

  test("one, then two again, brings back the second question as stored, its words and its id; a reflection stored with one gets an empty one", async () => {
    const two = [{ id: "rp-s1", text: "What would change your mind?" }, { id: "rp-s2", text: "What would you check first?" }];
    w.reset(seed(sectionedWeekBlocks().map((block) => (block.id === "pt-s2" ? { ...block, blocks: [{ id: "rs-s1", type: "reflection", prompts: two }] } : block))));
    const r = await editor(await dataFor("tess"), "rs-s1");
    await press(r, option(r, REFLECTION_WORDS.questions, REFLECTION_WORDS.one));
    assert.equal(blockIn(live.state, "rs-s1").prompts.length, 1);
    await press(r, option(r, REFLECTION_WORDS.questions, REFLECTION_WORDS.two));
    assert.deepEqual(blockIn(live.state, "rs-s1").prompts, two);
    assert.equal(live.state.unsaved, false, "nothing changed in the end");
    // Pure: a reflection stored with one question, or none stored, gets an empty question with a new id.
    const one = { id: "rs-x", type: "reflection", prompts: [two[0]] };
    assert.deepEqual(forms.withQuestionCount(one, 2, one, () => "rp-new").prompts, [two[0], { id: "rp-new", text: "" }]);
    assert.deepEqual(forms.withQuestionCount(one, 2, null, () => "rp-new").prompts, [two[0], { id: "rp-new", text: "" }]);
  });

  test("a question's limit is said only near it", async () => {
    const r = await editor(await dataFor("tess"), "rs-s1", ["rs-s1"]);
    const words = REFLECTION_WORDS.upTo(WEEK_BLOCK_LIMITS.reflectionPrompt);
    assert.equal(words, "Each question up to 600 characters");
    assert.ok(!r.text().includes(words));
    const first = r.elements().find((el) => el.type === "textarea" && el.props["aria-label"] === REFLECTION_WORDS.questionLabel(1));
    assert.equal(first.props.maxLength, 600);
    await typeInto(r, first, "x".repeat(560));
    assert.ok(r.text().includes(words));
  });
});

// ---------------------------------------------------------------------------

/** The words a drawing says: its text, with a line typed in place read by its value, in order. */
function wordsOf(html) {
  return textOf(html.replace(/<input[^>]*?\svalue="([^"]*)"[^>]*>/g, " $1 "));
}

describe("4. each kind drawn as the member's card draws it, with nothing done", () => {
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
    firstStopId: "rs-s1",
    firstSourceId: "src-s1",
    sectionTitleMax: WEEK_BLOCK_LIMITS.partTitle,
    limits: WEEK_BLOCK_LIMITS,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
  };

  test("each kind is formed: its panel has a form of its own, and This week's", () => {
    for (const type of ["part", "source", "reflection"]) assert.equal(kindHasForm(type), true, type);
    assert.equal(THIS_WEEK_HAS_FORM, true);
  });

  test("a reading: the member's card's words, for the first reading and any other", () => {
    for (const [id, ticksLine] of [
      ["src-s1", P.PARTICIPANT_LINES.ticks],
      ["src-s2", null],
    ]) {
      const block = { ...child(id), lead: "section 2 of", by: "A made-up author", date: "2026", note: [{ text: "Read the start." }] };
      const drawn = renderToStaticMarkup(h(KINDS.source, { block, ctx }));
      const theirs = renderToStaticMarkup(h(CARDS.SourceCard, { ...memberCard(block).props, uid: "", ticksLine, canRate: true }));
      assert.ok(drawn.startsWith("<div inert=\"\""), "drawn inert: nothing on the card can be focused or sent");
      assert.equal(wordsOf(drawn), wordsOf(theirs), id);
      assert.ok(wordsOf(drawn).includes("A made-up author · 2026"));
    }
  });

  test("a reflection: the member's stop's words, its questions typed in place, for the first and any other", () => {
    const block = { ...child("rs-s1"), prompts: [{ id: "rp-s1", text: "What would change your mind?" }, { id: "rp-s2", text: "What would you check first?" }] };
    for (const first of [true, false]) {
      const drawn = renderToStaticMarkup(h(KINDS.reflection, { block, ctx: { ...ctx, firstStopId: first ? "rs-s1" : null } }));
      const theirs = renderToStaticMarkup(
        h(CARDS.ReflectStop, {
          block,
          runId: SPRING,
          weekId: "w01",
          rows: new Map(),
          loaded: true,
          loading: false,
          onRetry() {},
          ownBoxes: true,
          canWrite: true,
          readers: first ? P.PARTICIPANT_LINES.reflections : null,
          due: P.NO_DUE,
          now: P.NO_MOMENT,
          onSaved() {},
        }),
      );
      assert.equal(wordsOf(drawn), wordsOf(theirs), first ? "the first" : "another");
      // CHANGED ON PURPOSE: the question is typed in a box that wraps its words, so its words are the box's own.
      assert.match(drawn, /<textarea[^>]*aria-label="Reflection question 2"[^>]*>What would you check first\?<\/textarea>/);
    }
  });

  test("a section: its title typed in place, its opening words drawn by the member page's own renderer, its minutes in its eyebrow", () => {
    const block = { ...blocks.find((each) => each.id === "pt-s3"), framing: [{ type: "p", runs: [{ text: "A made-up section's opening words." }] }] };
    const html = renderToStaticMarkup(h(KINDS.part, { block, ctx, sectionNumber: 3 }));
    assert.match(html, /aria-label="Section 3’s title"[^>]*value="Try the tool"|value="Try the tool"[^>]*aria-label="Section 3’s title"/);
    assert.ok(textOf(html).includes("A made-up section's opening words."));
    assert.ok(textOf(html).includes("Section 3 · 35 min"), "its blocks carry 25, 5 and 5 minutes, the tick task none: 35 min, its sum");
  });

  test("This week in the editor says the course's own time for the day before, from the participant's own words for it", async () => {
    /** The editor's This week card, as its words. */
    const cardOf = async () => {
      const page = await draw("tess", Page, AT);
      const at = page.text.indexOf(EDITOR_WORDS.writesItselfFromSections);
      assert.ok(at >= 0, "the card is drawn");
      return page.text.slice(at);
    };
    // Section 1 due the day before (its own Due), the rest as the week has them.
    world.db.poke(W1, { blocks: world.db.read(W1).blocks.map((block) => (block.id === "pt-s1" ? { ...block, due: "dayBefore" } : block)) });
    assert.ok(thisWeekRows(world.db.read(W1).blocks).rows.some((row) => row.when === "dayBefore"), "the week has a section due the day before");
    // A course with a time: noon, as the participant reads it ("By noon the day before your first session").
    world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: "12:00" });
    let card = await cardOf();
    assert.ok(card.includes("By noon the day before the session"), card);
    assert.ok(!card.includes("By the end of the day before the session"), "never the rule's fixed name over the course's time");
    assert.equal(taskWhenWords("dayBefore", null, { first: true, todayKey: "", dayBeforeTime: "12:00" }), "By noon the day before your first session", "the participant's words, the same time");
    world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: "17:30" });
    assert.ok((await cardOf()).includes("By 5:30pm the day before the session"));
    // A course with none: the end of the day, as before.
    world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: null });
    card = await cardOf();
    assert.ok(card.includes("By the end of the day before the session"), card);
    assert.ok(card.includes("Before the session"), "the other rules as they were");
  });

  test("This week in the editor: a section whose blocks are all given 0 shows no time, as the participant's page; only one whose minutes are not known says “No minutes yet”", () => {
    const week = sectionedWeekBlocks().map((block) => {
      // Section 1: both readings given 0 and no time of its own written, so its minutes are 0.
      if (block.id === "pt-s1") return { ...block, time: "", blocks: block.blocks.map((child) => ({ ...child, minutes: 0 })) };
      // Section 2: its reflection carries no minutes and it was written with no time, so its minutes are not known.
      if (block.id === "pt-s2") return { ...block, time: "" };
      return block;
    });
    const sections = thisWeekRows(week).rows.filter((row) => row.from.kind === "section").map((row) => row.from.row);
    assert.deepEqual(
      sections.slice(0, 2).map((row) => [row.minutes, row.time]),
      [
        [0, ""],
        [null, ""],
      ],
    );
    const html = renderToStaticMarkup(h(ThisWeekBox, { blocks: week, dayBeforeTime: null, selected: false, onSelect() {} }));
    const rows = html.split("<li ").slice(1).map((part) => textOf(`<li ${part}`));
    assert.equal(rows.length, 4, html);
    assert.ok(rows[0].includes("Read: two short pieces"), rows[0]);
    assert.ok(!rows[0].includes(EDITOR_WORDS.noMinutesYet), `a section at 0 is not missing its minutes: ${rows[0]}`);
    assert.ok(!/\b0 min/.test(rows[0]), `and draws no time: ${rows[0]}`);
    assert.ok(rows[1].includes(EDITOR_WORDS.noMinutesYet), `a section whose minutes are not known says so: ${rows[1]}`);
    assert.equal(html.split(EDITOR_WORDS.noMinutesYet).length - 1, 1, "said of that section alone");
    assert.ok(rows[2].includes("35 min") && rows[3].includes("30 min"), "the others as before");
  });

  test("the page: This week writes itself from the sections, each section's title typed in place", async () => {
    const page = await draw("tess", Page, AT);
    assert.ok(page.text.includes(EDITOR_WORDS.writesItselfFromSections));
    assert.ok(page.text.includes("Section 3 · 35 min"));
    for (const title of ["Read: two short pieces", "Reflect on what you read", "Try the tool", "Your written answer"]) assert.ok(page.html.includes(`value="${title}"`), title);
  });
});
