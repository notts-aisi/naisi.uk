/**
 * THE WEEK EDITOR'S PAGE: who opens it, what it draws, the week as it holds
 * it, and its Save through the real route.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the Weeks tab's (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI
 * Strategy programme names its run on a combined form, Claudia leads it) with
 * Spring 2027 beside it (`termDoc` in `tests/lib/perCourseTermWorld.mjs`):
 * the AGI Strategy intake names the AGI course's Spring run, Tess leads it
 * and Lloyd reviews it, and the term's other intake is Nadia's. On the Spring
 * run there is one group, which Fern facilitates and Mo is placed in; its
 * week 1 is written in sections (`sectionedWeekBlocks`: Why this week, two
 * readings, a reflection, three tasks and a link box, a written answer), not
 * published.
 *
 * Held:
 *  1. WHO: an admin and the intake's lead open the page (the layout and the
 *     page both ask); the lead of the term's other intake, Autumn's lead, the
 *     intake's reviewer, a facilitator, a participant, SU and non-SU
 *     committee, a drafter and a member on nothing are sent to My programmes;
 *     signed out, to sign in; a view-as session to the member's course page
 *     before anything of the run is read. A run no intake names (Autumn's)
 *     forwards whoever is admitted to its Weeks tab week page, and draws
 *     nothing. A week the plan does not hold goes back to the Weeks tab.
 *  2. THE WAY IN: an intake's Weeks tab carries "Edit" on every week; a
 *     combined form's does not.
 *  3. THE STORE, alone: typing, choosing (This week too), unsaved, a Save's
 *     answer replacing the blocks with re-minted ids and keeping its record's
 *     id and whether the week is live, a Save that changed nothing, a refused
 *     Save keeping the typing (signed out or no longer the lead: the route's
 *     sentence and a way on), where the week stands, a reading's choice, and
 *     what a Save sends.
 *  4. THE PAGE DRAWN: its top bar, rail, This week, sections, panel; each of
 *     the six kinds drawn by the member's own card with the member's words
 *     (an agreement of the text, kind by kind), inert, with no write
 *     provider; "Also on the public page" on exactly what the public page
 *     draws, read off its own drawing: only on a published week of the run
 *     it reads, never on a draft, and following a Text typed into Why this
 *     week.
 *  5. SAVE, through the real route, as the lead and as an admin: a section
 *     retitled, the record's line, the page's blocks after; the one question
 *     asked, in its dialog's words, and answered; a week saved elsewhere since
 *     it opened, and a week somebody else holds, each refused with the
 *     typing kept; nothing written before Save.
 *  6. THE LOCK: while somebody else holds the week the page reads, nothing
 *     can be typed, Save is off and the lock's own words say who.
 *  7. THE PAGE IN A BROWSER THAT IS NO BROWSER (React's hooks drawn by hand,
 *     `tests/lib/handRenderer.mjs`, every request handed to the real routes):
 *     the week is taken as the page opens; a section's title typed in place
 *     changes the rail and This week at once and writes nothing; Save sends
 *     the one request and the saved line reads "Saved at"; a hold given back
 *     from a hidden tab says so and keeps what was typed; the browser's Back
 *     with something typed asks first (staying keeps the typing, leaving goes
 *     where Back would have gone) and is untouched once all is saved; a week
 *     the site could not be reached to take is said and taken again.
 *  8. THE SEAMS, each filled by a stand-in in memory as the later change
 *     will fill it, with no other file changed: a words-with-marks slot
 *     made typeable hands every caller's words to the store and reads only
 *     while somebody else holds the week; the add line, the block's menu and
 *     the rail's foot change the list and choose what they add; the tools
 *     and the panel at rest change where the week stands; This week, a kind
 *     with a form and the save notice each draw from their own file.
 */
import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, INTAKE, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { AGI, COURSE, NOW, ROUND, RUN, makeWeeksTabWorld, textOf, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorPage");
const { world, draw, tabsPage, call, courseRoute, loadTs } = w;

const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await loadTs(join(EDIT, "page.tsx"))).default;
const Layout = (await loadTs(join(EDIT, "layout.tsx"))).default;
const WeeksTab = await tabsPage("weeks", "page.tsx");
const R = {
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  lock: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "lock"),
  owner: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "owner"),
};
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const { EDITOR_WORDS, PANEL_LINES } = await loadTs(join("lib", "courses", "weekEditor", "words", "page.ts"));
const { publicPageDrawsWeeksOf, runShowsWeeksPublicly } = await loadTs(join("lib", "courses", "weekEditor", "publicMarks.ts"));
const { publicBlockWeek } = await loadTs(join("lib", "courses", "weekBlocks", "publicWeek.ts"));
const { editWeekPath } = await loadTs(join("lib", "courses", "weekEditor", "paths.ts"));
const { weeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const { LOCK_NOTICE, PANEL_WORDS } = await loadTs(join("lib", "courses", "weekEdit", "pageWords.ts"));
const { SAVE_WORDS } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { noticeOf } = await loadTs(join("features", "courses", "weekEditor", "SaveNotice.tsx"));
const { kindHasForm } = await loadTs(join("features", "courses", "weekEditor", "kindList.ts"));
const { HAS_FORM: THIS_WEEK_HAS_FORM } = await loadTs(join("features", "courses", "weekEditor", "panels", "thisWeek.tsx"));
const { publicMarksOf } = await loadTs(join("lib", "courses", "weekEditor", "publicMarks.ts"));
const { partsOf, allBlocks: allBlocksOf } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const KINDS = {
  reading: (await loadTs(join("features", "courses", "weekEditor", "kinds", "reading.tsx"))).default,
  reflection: (await loadTs(join("features", "courses", "weekEditor", "kinds", "reflection.tsx"))).default,
  task: (await loadTs(join("features", "courses", "weekEditor", "kinds", "task.tsx"))).default,
  linkBox: (await loadTs(join("features", "courses", "weekEditor", "kinds", "linkBox.tsx"))).default,
  writtenAnswer: (await loadTs(join("features", "courses", "weekEditor", "kinds", "writtenAnswer.tsx"))).default,
};
const P = await loadTs(join("features", "courses", "weekEditor", "kinds", "participant.ts"));
const CARDS = {
  SourceCard: (await loadTs(join("features", "courses", "weekBlocks", "SourceCard.tsx"))).default,
  ReflectStop: (await loadTs(join("features", "courses", "weekBlocks", "ReflectStop.tsx"))).default,
  TaskCard: (await loadTs(join("features", "courses", "weekBlocks", "TaskCard.tsx"))).default,
  LinkBoxCard: (await loadTs(join("features", "courses", "weekBlocks", "LinkBoxCard.tsx"))).default,
  WrittenAnswerCard: (await loadTs(join("features", "courses", "weekBlocks", "WrittenAnswerCard.tsx"))).default,
};

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const WEEK_TITLE = "Looking inside a made-up model";

/** Autumn's world as the Weeks tab's suites have it, and Spring 2027 beside it, its week 1 in sections. */
function editorSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  seed["users/fern"] = account("fern", "Fern Adler");
  seed["users/mo"] = account("mo", "Mo Lindgren");
  seed["users/nico"] = account("nico", "Nico Brennan", "committee", false);
  seed[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "Spring Tuesdays",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S1", meetingUrl: null, notes: "" },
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
  seed[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: WEEK_TITLE, blocks: sectionedWeekBlocks() };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(editorSeed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
  world.viewAs = false;
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));

/** The page as `who`, with a view-as session when asked: what it drew, or where it sent them. */
async function open(who, params = AT, { viewAs = false } = {}) {
  world.viewAs = viewAs;
  try {
    return await draw(who, Page, params);
  } finally {
    world.viewAs = false;
  }
}

/** The data the page hands its client half, as `who` opens it. */
async function dataFor(who) {
  const page = await open(who);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return page.element.props.data;
}

/** A section retitled in the store, from the week as `who` opened it. */
function retitled(data, sectionId, title) {
  const state = store.openEditor(data.stored);
  const section = state.blocks.find((block) => block.id === sectionId);
  return store.editorReducer(state, { type: "setBlock", id: sectionId, next: { ...section, title } });
}

/** A Save of the store's week, through the real route, as `who`: the route's answer read as the page reads it. */
async function saveAs(who, state, confirm = null) {
  const built = store.saveBodyOf(state, confirm);
  assert.ok(built.ok, JSON.stringify(built));
  const answer = await call(who, R.save.PUT, AT, { body: built.body, course: true });
  return { answer, outcome: store.saveOutcomeOf(answer.status, answer.body) };
}

const historyOf = () =>
  world.db
    .paths()
    .filter((path) => path.startsWith(`${W1}/history/`))
    .sort()
    .map((path) => world.db.read(path));

// ---------------------------------------------------------------------------

describe("1. who opens the week editor", () => {
  const REFUSED = [
    ["nadia", "the lead of the term's other intake"],
    ["claudia", "the lead of an Autumn programme, on another run of the same course"],
    ["lloyd", "the intake's reviewer"],
    ["fern", "a facilitator of a group on the intake's run"],
    ["mo", "a member placed in that group"],
    ["yusuf", "SU-recognised committee, named on nothing of Spring's"],
    ["nico", "committee the Students' Union does not recognise"],
    ["drew", "a course drafter"],
    ["nobody", "a member on nothing"],
  ];

  test("an admin and the intake's lead open the page, through the layout and the page", async () => {
    for (const who of ["zach", "tess"]) {
      const layout = await draw(who, Layout, AT, { children: "the page" });
      assert.equal(layout.to, null, who);
      const page = await open(who);
      assert.equal(page.to, null, `${who}: ${page.to}`);
      assert.ok(page.text.includes(WEEK_TITLE) || page.html.includes(WEEK_TITLE), who);
      assert.ok(page.text.includes("Read: two short pieces") || page.html.includes("Read: two short pieces"), who);
    }
  });

  test("everybody else is sent to My programmes, by the layout and by the page, and nothing is written", async () => {
    const before = everything();
    for (const [who, what] of REFUSED) {
      assert.equal((await draw(who, Layout, AT, { children: "the page" })).to, "/learn", `${who} (${what}): layout`);
      assert.equal((await open(who)).to, "/learn", `${who} (${what}): page`);
    }
    assert.equal(everything(), before);
  });

  test("somebody signed out is sent to sign in, coming back to the editor", async () => {
    assert.equal((await open(null)).to, `/login?next=${encodeURIComponent(editWeekPath(SPRING, "w01"))}`);
  });

  test("a view-as session is sent to the member's own course page before anything of the run is read", async () => {
    // The admin is viewing as the intake's lead. A run id that is no run: had anything of it been read, the page would have forwarded elsewhere.
    for (const runId of [SPRING, "no-such-run"]) {
      assert.equal((await open("tess", { runId, weekId: "w01" }, { viewAs: true })).to, `/learn/${runId}`);
    }
  });

  test("a run no intake names forwards whoever is admitted to its Weeks tab week page, and draws nothing", async () => {
    for (const who of ["zach", "claudia"]) {
      const page = await open(who, { runId: RUN.agi, weekId: "w03" });
      assert.equal(page.to, weeksPath(ROUND, AGI, "w03"), who);
    }
    assert.equal((await open("tess", { runId: RUN.agi, weekId: "w03" })).to, "/learn", "the intake's lead leads nothing of Autumn's");
  });

  test("a week the run's plan does not hold goes back to the intake's Weeks tab; a week that is no week id is nobody's", async () => {
    assert.equal((await open("tess", { runId: SPRING, weekId: "w59" })).to, weeksPath(TERM, INTAKE));
    assert.equal((await open("tess", { runId: SPRING, weekId: "week-1" })).to, "/learn");
  });
});

describe("2. the Weeks tab's way in", () => {
  test("every week of an intake's Weeks tab carries Edit, to the editor's address", async () => {
    // Its name: the word drawn on it, then the week and the week's title.
    const name = `Edit: week 1, ${world.db.read(W1).title}`;
    assert.ok(world.db.read(W1).title, "week 1 has a title");
    for (const who of ["zach", "tess"]) {
      const tab = await draw(who, WeeksTab, { roundId: TERM, programmeId: INTAKE });
      assert.equal(tab.to, null, who);
      assert.match(tab.html, new RegExp(`<a href="${editWeekPath(SPRING, "w01").replace(/[/]/g, "\\/")}"[^>]*aria-label="${name}"[^>]*>Edit</a>`), who);
    }
  });

  test("a combined form's Weeks tab carries no Edit at all", async () => {
    const tab = await draw("claudia", WeeksTab, { roundId: ROUND, programmeId: AGI });
    assert.equal(tab.to, null);
    assert.ok(!tab.html.includes('href="/edit/'), "no way into the editor on Autumn's weeks");
    assert.ok(!/>Edit</.test(tab.html));
  });
});

describe("3. the week as the page holds it (the store, alone)", () => {
  const stored = { title: "A week", summary: "One line about it.", blocks: sectionedWeekBlocks(), mark: "0123456789abcdef" };

  test("typing a title or a block makes the week unsaved, and typing it back makes it saved again", () => {
    let state = store.openEditor(stored);
    assert.equal(state.unsaved, false);
    state = store.editorReducer(state, { type: "setTitle", title: "Another week" });
    assert.equal(state.unsaved, true);
    state = store.editorReducer(state, { type: "setTitle", title: "A week" });
    assert.equal(state.unsaved, false);
    const section = state.blocks.find((block) => block.id === "pt-s2");
    state = store.editorReducer(state, { type: "setBlock", id: "pt-s2", next: { ...section, title: "Think it over" } });
    assert.equal(state.unsaved, true);
    assert.equal(state.blocks.find((block) => block.id === "pt-s2").title, "Think it over");
    assert.deepEqual(state.stored, stored, "the week as stored is untouched by typing");
  });

  test("a block inside a section is replaced where it stands", () => {
    const state = store.openEditor(stored);
    const task = state.blocks.find((block) => block.id === "pt-s3").blocks[0];
    const next = store.editorReducer(state, { type: "setBlock", id: task.id, next: { ...task, title: "Name two patterns" } });
    assert.equal(next.blocks.find((block) => block.id === "pt-s3").blocks[0].title, "Name two patterns");
    assert.equal(next.unsaved, true);
  });

  test("one block is chosen at a time; an id the week does not hold chooses nothing new; none clears it", () => {
    let state = store.openEditor(stored);
    state = store.editorReducer(state, { type: "select", id: "rs-s1" });
    assert.equal(state.selected, "rs-s1");
    state = store.editorReducer(state, { type: "select", id: "no-such-block" });
    assert.equal(state.selected, "rs-s1");
    state = store.editorReducer(state, { type: "select", id: null });
    assert.equal(state.selected, null);
  });

  test("replaceBlocks takes the whole list, and drops a choice whose block is gone", () => {
    let state = store.editorReducer(store.openEditor(stored), { type: "select", id: "lb-s1" });
    const without = state.blocks.map((block) => (block.id === "pt-s3" ? { ...block, blocks: block.blocks.filter((child) => child.id !== "lb-s1") } : block));
    state = store.editorReducer(state, { type: "replaceBlocks", blocks: without });
    assert.equal(state.selected, null);
    assert.equal(state.unsaved, true);
  });

  test("a Save's answer replaces the week as stored and as typed, the choice following an id given anew", () => {
    let state = store.editorReducer(store.openEditor(stored), { type: "setTitle", title: "Saved week" });
    state = store.editorReducer(state, { type: "select", id: "rs-s1" });
    const blocks = structuredClone(state.blocks);
    blocks.find((block) => block.id === "pt-s2").blocks[0].id = "rs-new00001";
    state = store.editorReducer(state, {
      type: "saved",
      answer: { saved: true, mark: "fedcba9876543210", title: "Saved week", weekSummary: "One line about it.", blocks, reminted: [{ from: "rs-s1", to: "rs-new00001" }], saveId: "s0001", live: false },
    });
    assert.equal(state.unsaved, false);
    assert.equal(state.stored.mark, "fedcba9876543210");
    assert.deepEqual(state.blocks, blocks);
    assert.equal(state.selected, "rs-new00001");
  });

  test("a Save that changed nothing puts the typing back to the week as stored", () => {
    let state = store.editorReducer(store.openEditor(stored), { type: "setTitle", title: "A week " });
    state = store.editorReducer(state, { type: "saved", answer: { saved: false, mark: stored.mark } });
    assert.equal(state.title, "A week");
    assert.equal(state.unsaved, false);
  });

  test("a refused Save is never handed to the store: the typing is kept as it was", () => {
    const state = store.editorReducer(store.openEditor(stored), { type: "setTitle", title: "Still typed" });
    for (const [status, body] of [
      [409, { error: SAVE_WORDS.changed, changed: null }],
      [409, { error: "Zach is editing week 1.", holder: { name: "Zach", since: "11:20am" } }],
      [400, { error: "Send the week’s blocks as a list." }],
    ]) {
      const outcome = store.saveOutcomeOf(status, body);
      assert.ok(["stale", "held", "refused"].includes(outcome.kind), JSON.stringify(outcome));
      assert.ok(!("answer" in outcome));
    }
    assert.equal(state.title, "Still typed");
    assert.equal(state.unsaved, true);
  });

  test("what a Save sends: the blocks as the reader stores them, the mark and the summary as loaded; a problem the typing brings is said, not sent", () => {
    let state = store.openEditor(stored);
    const section = state.blocks.find((block) => block.id === "pt-s1");
    state = store.editorReducer(state, { type: "setBlock", id: "pt-s1", next: { ...section, title: "  Read two pieces  " } });
    const built = store.saveBodyOf(state);
    assert.equal(built.ok, true);
    assert.equal(built.body.mark, stored.mark);
    assert.equal(built.body.summary, stored.summary);
    assert.equal(built.body.blocks.find((block) => block.id === "pt-s1").title, "Read two pieces", "trimmed as the reader stores it");
    assert.ok(!("confirmTakesOut" in built.body));
    assert.equal(store.saveBodyOf(state, "aaaaaaaaaaaaaaaa").body.confirmTakesOut, "aaaaaaaaaaaaaaaa");
    const untitled = store.editorReducer(state, { type: "setBlock", id: "pt-s2", next: { ...state.blocks.find((block) => block.id === "pt-s2"), title: "" } });
    const refused = store.saveBodyOf(untitled);
    assert.equal(refused.ok, false);
    assert.ok(refused.problems.some((line) => line.endsWith("has no title.")), JSON.stringify(refused.problems));
    // A title of spaces alone, which the reader would drop with its section, is sent as typed, never quietly left out.
    const spaces = store.editorReducer(state, { type: "setBlock", id: "pt-s2", next: { ...state.blocks.find((block) => block.id === "pt-s2"), title: "   " } });
    const sent = store.saveBodyOf(spaces);
    assert.ok(!sent.ok || sent.body.blocks.some((block) => block.id === "pt-s2"), "the section is still sent");
    // A problem the week as stored already had is the Save's to judge, as it judges only what a Save brings.
    const storedUntitled = store.openEditor({ ...stored, blocks: untitled.blocks });
    assert.equal(store.saveBodyOf(storedUntitled).ok, true);
  });

  test("This week can be chosen as a block is, and stays chosen through a Save; replaceBlocks chooses the block it names", () => {
    let state = store.editorReducer(store.openEditor(stored), { type: "select", id: store.THIS_WEEK });
    assert.equal(state.selected, store.THIS_WEEK);
    state = store.editorReducer(state, { type: "replaceBlocks", blocks: state.blocks });
    assert.equal(state.selected, store.THIS_WEEK, "a new list keeps This week chosen");
    // Adding a block and choosing it is one step: the new list, and the block to choose.
    const added = { id: "tx-added01", type: "text", role: "plain", heading: "", time: "", body: [] };
    state = store.editorReducer(state, { type: "replaceBlocks", blocks: [...state.blocks, added], select: added.id });
    assert.equal(state.selected, added.id);
    assert.equal(state.unsaved, true);
    // A block the new list does not hold is never chosen; null clears the choice.
    assert.equal(store.editorReducer(state, { type: "replaceBlocks", blocks: stored.blocks, select: "tx-added01" }).selected, null);
    assert.equal(store.editorReducer(state, { type: "replaceBlocks", blocks: state.blocks, select: null }).selected, null);
    // A Save keeps This week chosen.
    state = store.editorReducer(store.editorReducer(store.openEditor(stored), { type: "select", id: store.THIS_WEEK }), {
      type: "saved",
      answer: { saved: true, mark: stored.mark, title: stored.title, weekSummary: stored.summary, blocks: stored.blocks, reminted: [], saveId: "s0002", live: true },
    });
    assert.equal(state.selected, store.THIS_WEEK);
    assert.equal(state.facts.published, true, "the Save's answer says whether people read the week");
  });

  test("where the week stands is held in the store: a route's answer changes it at once, and Ready, Draft or Empty follows", () => {
    let state = store.openEditor(stored, { published: false, ready: false, ownerUid: null });
    assert.equal(store.weekStateOf(state), "draft");
    state = store.editorReducer(state, { type: "facts", facts: { ready: true } });
    assert.equal(store.weekStateOf(state), "draft", "ready counts only on a published week");
    state = store.editorReducer(state, { type: "facts", facts: { published: true } });
    assert.equal(store.weekStateOf(state), "ready");
    state = store.editorReducer(state, { type: "facts", facts: { ownerUid: "lloyd" } });
    assert.deepEqual(state.facts, { published: true, ready: true, ownerUid: "lloyd" });
    assert.equal(store.weekStateOf(store.openEditor({ ...stored, blocks: [] })), "empty");
    // A Save leaves the facts as they were, but for whether the week is read.
    state = store.editorReducer(state, { type: "saved", answer: { saved: true, mark: stored.mark, title: "A week", weekSummary: "", blocks: stored.blocks, reminted: [], saveId: "s0003", live: true } });
    assert.deepEqual(state.facts, { published: true, ready: true, ownerUid: "lloyd" });
  });

  test("a reading said to be the same at a new address goes with the Save as `readings`, only while the week holds it, and the Save's answer clears it", () => {
    let state = store.openEditor(stored);
    assert.ok(!("readings" in store.saveBodyOf(state).body), "nothing said, nothing sent");
    state = store.editorReducer(state, { type: "chooseReading", id: "src-s1", choice: "same" });
    state = store.editorReducer(state, { type: "chooseReading", id: "src-gone", choice: "different" });
    assert.deepEqual(store.saveBodyOf(state).body.readings, { "src-s1": "same" });
    state = store.editorReducer(state, { type: "chooseReading", id: "src-s1", choice: null });
    assert.ok(!("readings" in store.saveBodyOf(state).body), "taken back");
    state = store.editorReducer(state, { type: "chooseReading", id: "src-s1", choice: "different" });
    state = store.editorReducer(state, { type: "saved", answer: { saved: false, mark: stored.mark } });
    assert.deepEqual(state.readings, {});
  });

  test("the title or summary saved by another route is taken as stored with its mark, and what is typed is kept", () => {
    let state = store.openEditor(stored);
    state = store.editorReducer(state, { type: "storedElsewhere", week: { title: "A week renamed", summary: "Another line.", mark: "1111111111111111" } });
    assert.equal(state.title, "A week renamed", "nothing typed into the title: it follows");
    assert.equal(state.unsaved, false);
    assert.equal(store.saveBodyOf(state).body.mark, "1111111111111111");
    assert.equal(store.saveBodyOf(state).body.summary, "Another line.");
    state = store.editorReducer(state, { type: "setTitle", title: "Typed here" });
    state = store.editorReducer(state, { type: "storedElsewhere", week: { title: "Renamed again", summary: "", mark: "2222222222222222" } });
    assert.equal(state.title, "Typed here", "what was typed is kept");
    assert.equal(state.unsaved, true);
  });

  test("a Save's outcome keeps the record's id and whether the week is live", () => {
    const outcome = store.saveOutcomeOf(200, { saved: true, saveId: "s0004", summary: "Changed a title.", mark: "0123456789abcdef", title: "A week", weekSummary: "", blocks: [], reminted: [], remintedLine: null, timesWritten: [], live: true });
    assert.equal(outcome.kind, "saved");
    assert.equal(outcome.saveId, "s0004");
    assert.equal(outcome.live, true);
    assert.equal(outcome.answer.saveId, "s0004");
    assert.equal(store.saveOutcomeOf(200, { saved: true, mark: "0123456789abcdef", title: "A week", blocks: [] }).kind, "failed", "a saved answer with no record's id is not read as saved");
  });

  test("a Save refused for who is asking says the route's sentence and the way on that keeps the typing, never Open it as it is now", () => {
    const signedOut = store.saveOutcomeOf(401, { error: "Not signed in" });
    assert.deepEqual(signedOut, { kind: "stopped", error: "Not signed in", signedOut: true });
    assert.deepEqual(noticeOf(signedOut), { words: "Not signed in", lines: [EDITOR_WORDS.signedOut], tone: "warn", reopen: false });
    const gone = store.saveOutcomeOf(403, { error: "Forbidden" });
    assert.deepEqual(gone, { kind: "stopped", error: "Forbidden", signedOut: false });
    // The gate's own sentence is a bare code: the page says what happened in its own words, and the way on.
    assert.deepEqual(noticeOf(gone), { words: EDITOR_WORDS.notAllowed, lines: [], tone: "warn", reopen: false });
    assert.deepEqual(store.saveOutcomeOf(401, {}), { kind: "failed" }, "with no sentence of the route's, the general line");
  });

  test("an answer that never came back is offline only when the browser says so", () => {
    assert.deepEqual(store.saveOutcomeOf(null, null, false), { kind: "offline" });
    assert.deepEqual(store.saveOutcomeOf(null, null, true), { kind: "failed" });
    assert.deepEqual(store.saveOutcomeOf(500, { error: "boom" }), { kind: "failed" });
    assert.equal(noticeOf({ kind: "offline" }).words, EDITOR_WORDS.offline);
    assert.equal(noticeOf({ kind: "failed" }).words, EDITOR_WORDS.failed);
  });
});

describe("4. the page as it is drawn", () => {
  test("the top bar, the sheet's head, the rail, This week, the sections and the panel at rest", async () => {
    const page = await open("tess");
    const text = page.text;
    for (const words of [
      "Weeks",
      "Week 1",
      "Draft",
      "Save",
      // The rail.
      "This week",
      "Writes itself",
      "Why this week",
      "1. Read: two short pieces",
      "2. Reflect on what you read",
      "3. Try the tool",
      "4. Your written answer",
      "Link box",
      "Somewhere a check went wrong",
      // This week, worked out from the sections (while its panel has no form of its own: then its own suite holds it).
      ...(THIS_WEEK_HAS_FORM ? [] : ["Writes itself from the sections"]),
      // The panel at rest.
      EDITOR_WORDS.minutesInAll,
      EDITOR_WORDS.addedUp,
      EDITOR_WORDS.chooseAnything,
    ]) {
      assert.ok(text.includes(words), `missing: ${words}`);
    }
    assert.match(page.html, /aria-label="What is in week 1"/);
    assert.match(page.html, /aria-label="The week’s title"[^>]*value="Looking inside a made-up model"|value="Looking inside a made-up model"[^>]*aria-label="The week’s title"/);
    assert.match(page.html, /aria-label="Section 3’s title"/);
    // Sections without minutes on every block say so; a section whose blocks all carry them says its sum.
    assert.ok(text.includes(EDITOR_WORDS.noMinutesYet));
    if (!kindHasForm("part")) {
      assert.ok(text.includes("Section 3 · 35 min"), "the task section's blocks carry 25, 5 and 5 minutes, the tick task none: 35 min, written as its sum");
    }
    assert.ok(!text.includes("Not saved yet"), "nothing typed yet");
  });

  test("the four cards a participant answers are the member's own, inert, with the member's words for a participant with nothing done", () => {
    const blocks = sectionedWeekBlocks();
    const child = (id) => blocks.flatMap((block) => (block.type === "part" ? block.blocks : [block])).find((block) => block.id === id);
    const ctx = { runId: SPRING, weekId: "w01", weekNumber: 1, readOnly: false, selected: null, select() {}, setBlock() {}, publicIds: new Set(), firstStopId: "rs-s1", firstSourceId: "src-s1", sectionTitleMax: 200, renderBlock: () => null };
    const common = { runId: SPRING, weekId: "w01" };
    const pairs = [
      [
        "reading",
        KINDS.reading,
        "src-s1",
        (block) =>
          createElement(CARDS.SourceCard, {
            sources: [block],
            runId: SPRING,
            uid: "",
            weekNumber: 1,
            showTicks: true,
            canWrite: true,
            canNote: true,
            due: P.NO_DUE,
            now: P.NO_MOMENT,
            isDone: () => false,
            rows: new Map(),
            onTick() {},
            ticksLine: P.PARTICIPANT_LINES.ticks,
            privateNoteHint: P.PARTICIPANT_LINES.noteHint,
            canRate: true,
          }),
      ],
      [
        "reflection",
        KINDS.reflection,
        "rs-s1",
        (block) =>
          createElement(CARDS.ReflectStop, {
            block,
            ...common,
            rows: new Map(),
            loaded: true,
            loading: false,
            onRetry() {},
            ownBoxes: true,
            canWrite: true,
            readers: P.PARTICIPANT_LINES.reflections,
            due: P.NO_DUE,
            now: P.NO_MOMENT,
            onSaved() {},
          }),
      ],
      [
        "task",
        KINDS.task,
        "tk-s1",
        (block) =>
          createElement(CARDS.TaskCard, {
            block,
            ...common,
            row: null,
            loaded: true,
            ownBox: true,
            canWrite: true,
            openFor: ["the admins"],
            readers: P.PARTICIPANT_LINES.handIn.readers,
            due: P.NO_DUE,
            now: P.NO_MOMENT,
            onSaved() {},
          }),
      ],
      [
        "linkBox",
        KINDS.linkBox,
        "lb-s1",
        (block) =>
          createElement(CARDS.LinkBoxCard, {
            block,
            ...common,
            row: null,
            loaded: true,
            ownBox: true,
            canWrite: true,
            openFor: ["the admins"],
            readers: P.PARTICIPANT_LINES.handIn.readers,
            due: P.NO_DUE,
            now: P.NO_MOMENT,
            onSaved() {},
          }),
      ],
      [
        "writtenAnswer",
        KINDS.writtenAnswer,
        "wa-s1",
        (block) =>
          createElement(CARDS.WrittenAnswerCard, {
            block,
            ...common,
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
            onSaved() {},
          }),
      ],
    ];
    for (const [kind, Kind, id, member] of pairs) {
      const block = child(id);
      // A kind given a form of its own is held by its own suite: this holds the ones still drawn by the member's card.
      if (kindHasForm(block.type)) continue;
      const drawn = renderToStaticMarkup(createElement(Kind, { block, ctx }));
      const theirs = renderToStaticMarkup(member(block));
      assert.ok(drawn.startsWith('<div inert="">'), `${kind}: drawn inert`);
      assert.equal(textOf(drawn), textOf(theirs), `${kind}: the member's own words`);
      assert.ok(textOf(drawn).length > 0, kind);
    }
    // The task's own press is drawn, as the participant meets it.
    if (!kindHasForm("task")) assert.ok(textOf(renderToStaticMarkup(createElement(KINDS.task, { block: child("tk-s1"), ctx }))).includes("Finish the task"));
  });

  test("a section and a text are drawn with the member page's words: the section's title and framing, Why this week's heading and words", async () => {
    // Each kind while it has no form of its own: a kind given one is held by its own suite.
    const page = await open("tess");
    if (!kindHasForm("text")) {
      assert.ok(page.text.includes("A made-up week for the sectioned page."), "Why this week's words");
      assert.match(page.html, /class="h2"[^>]*>Why this week</);
    }
    if (!kindHasForm("part")) {
      for (const title of ["Read: two short pieces", "Reflect on what you read", "Try the tool", "Your written answer"]) {
        assert.ok(page.html.includes(`value="${title}"`), `${title}, typed in place`);
      }
    }
  });

  test("the panel, with a block chosen, says its kind's one staff line and nothing else", () => {
    assert.equal(PANEL_LINES.change, "This is changed on the week’s page in Weeks for now, by pasting the week or Change.");
  });

  test("no write provider is mounted on the page", async () => {
    const page = await open("tess");
    const providers = [];
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach(walk);
      const name = typeof node.type === "function" ? node.type.name : "";
      if (/Writes|Provider/.test(name)) providers.push(name);
      walk(node.props?.children);
    };
    walk(page.element);
    assert.deepEqual(providers, []);
  });
});

/**
 * The blocks the public page draws something of, read off the public page's own drawing (`publicBlockWeek`) by
 * what it says, never by the editor's own function: Why this week, the outcomes, the time Before the session
 * gives, and each section it draws with every reading and Choose one in it.
 */
function drawnIds(blocks) {
  const shown = publicBlockWeek(blocks);
  const ids = [];
  const first = (match) => blocks.find(match)?.id;
  if (shown.why.length > 0) ids.push(first((block) => block.type === "text" && block.role === "why"));
  if (shown.outcomes && (shown.outcomes.items.length > 0 || shown.outcomes.heading !== "After this week you can")) ids.push(first((block) => block.type === "outcomes"));
  if (shown.beforeTime) ids.push(first((block) => block.type === "text" && block.role === "before"));
  const parts = partsOf(blocks);
  for (const part of shown.parts) {
    const section = parts[part.number - 1];
    assert.equal(section.title, part.title, "the drawing's section is the week's");
    ids.push(section.id);
    const read = section.blocks.filter((child) => child.type === "source" || child.type === "chooseOne");
    assert.equal(read.length, part.items.length);
    part.items.forEach((item, index) => {
      assert.equal(item.type === "source" ? "source" : "chooseOne", read[index].type);
      ids.push(read[index].id);
    });
  }
  return ids.sort();
}

describe("4b. Also on the public page", () => {
  const SHOWN = { drawsWeeks: true };

  test("only on a published week of the run the course's public page reads: never on another run, never on a draft week", async () => {
    // Not the showcase run: nothing is marked.
    assert.ok(!(await open("tess")).text.includes(EDITOR_WORDS.alsoOnPublic));
    world.db.poke(`courses/${COURSE.agi}`, { status: "published", showcaseRunId: SPRING });
    world.db.poke(`courseRuns/${SPRING}`, { status: "running", archived: false });
    // The showcase run, but a draft week: the public page reads only published weeks, so nothing is marked.
    const draft = await open("tess");
    assert.equal(draft.element.props.data.publicPage.drawsWeeks, true);
    assert.equal(draft.element.props.data.facts.published, false);
    assert.ok(!draft.text.includes(EDITOR_WORDS.alsoOnPublic), "a draft week carries no marker");
    // Published: exactly what the public page draws.
    world.db.poke(W1, { published: true });
    const page = await open("tess");
    const data = page.element.props.data;
    const marked = publicMarksOf(data.publicPage, data.facts.published, data.stored.blocks);
    assert.deepEqual([...marked].sort(), drawnIds(data.stored.blocks));
    assert.deepEqual([...marked].sort(), ["pt-s1", "src-s1", "src-s2", "tx-s1"], "Why this week, the section of readings with its title, and the two readings");
    assert.equal(page.text.split(EDITOR_WORDS.alsoOnPublic).length - 1, marked.length);
  });

  test("what is marked is exactly what the public page draws: a draft week, a published week, and a Text whose role changes as it is typed", () => {
    for (const blocks of [sectionedWeekBlocks(), syntheticWeekBlocks()]) {
      assert.deepEqual(publicMarksOf(SHOWN, false, blocks), [], "a draft week");
      assert.deepEqual(publicMarksOf({ drawsWeeks: false }, true, blocks), [], "a run the public page does not read");
      assert.deepEqual([...publicMarksOf(SHOWN, true, blocks)].sort(), drawnIds(blocks), "a published week");
    }
    // The synthetic week holds outcomes, a time Before the session and Choose one: each is marked as drawn.
    const synthetic = publicMarksOf(SHOWN, true, syntheticWeekBlocks());
    const types = new Set(synthetic.map((id) => allBlocksOf(syntheticWeekBlocks()).find((block) => block.id === id).type));
    for (const type of ["outcomes", "chooseOne", "part", "source", "text"]) assert.ok(types.has(type), type);
    // Typed in the store: Why this week turned into plain words leaves the public page, and back again returns to it.
    let state = store.openEditor({ title: "A week", summary: "", blocks: sectionedWeekBlocks(), mark: "0123456789abcdef" }, { published: true, ready: false, ownerUid: null });
    const why = state.blocks.find((block) => block.id === "tx-s1");
    state = store.editorReducer(state, { type: "setBlock", id: "tx-s1", next: { ...why, role: "plain" } });
    assert.ok(!publicMarksOf(SHOWN, true, state.blocks).includes("tx-s1"));
    assert.deepEqual([...publicMarksOf(SHOWN, true, state.blocks)].sort(), drawnIds(state.blocks));
    state = store.editorReducer(state, { type: "setBlock", id: "tx-s1", next: { ...why, role: "why" } });
    assert.ok(publicMarksOf(SHOWN, true, state.blocks).includes("tx-s1"));
    // A section's new title is the public page's at once: still marked, and the drawing carries the typed title.
    const section = state.blocks.find((block) => block.id === "pt-s1");
    state = store.editorReducer(state, { type: "setBlock", id: "pt-s1", next: { ...section, title: "Two readings, typed" } });
    assert.ok(publicMarksOf(SHOWN, true, state.blocks).includes("pt-s1"));
    assert.equal(publicBlockWeek(state.blocks).parts[0].title, "Two readings, typed");
  });

  test("the public page's own test of a run, said the same way as the public page says it", () => {
    // `getPublishedCourse` keeps its own line (the archive protocol's guard pins it); the editor's says the same.
    const fetchers = readFileSync(join(SRC, "features", "courses", "fetchCourses.ts"), "utf8");
    assert.match(fetchers, /if \(showcaseRun\.status === "draft" \|\| showcaseRun\.archived\) \{\n\s*return \{ course, showcaseRun: null, weeks: \[\] \};/);
    assert.match(fetchers, /if \(!course\.showcaseRunId\) return \{ course, showcaseRun: null, weeks: \[\] \};/);
    assert.match(fetchers, /if \(course\.status !== "published"\) return null;/);
    assert.equal(runShowsWeeksPublicly({ status: "draft", archived: false }), false);
    assert.equal(runShowsWeeksPublicly({ status: "running", archived: true }), false);
    assert.equal(runShowsWeeksPublicly({ status: "running", archived: false }), true);
    const run = { id: "r1", status: "running", archived: false };
    assert.equal(publicPageDrawsWeeksOf({ status: "published", showcaseRunId: "r1" }, run), true);
    assert.equal(publicPageDrawsWeeksOf({ status: "draft", showcaseRunId: "r1" }, run), false);
    assert.equal(publicPageDrawsWeeksOf({ status: "published", showcaseRunId: "r2" }, run), false);
    assert.equal(publicPageDrawsWeeksOf(null, run), false);
  });
});

describe("5. Save, through the real route", () => {
  test("the intake's lead and an admin retitle a section, saved live; the record's line; the page's blocks are the stored ones after", async () => {
    for (const [who, title] of [
      ["tess", "Read two short pieces"],
      ["zach", "Read two made-up pieces"],
    ]) {
      const data = await dataFor(who);
      let state = retitled(data, "pt-s1", title);
      assert.equal(state.unsaved, true);
      const { answer, outcome } = await saveAs(who, state);
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      assert.equal(outcome.kind, "saved");
      state = store.editorReducer(state, { type: "saved", answer: outcome.answer });
      assert.equal(state.unsaved, false);
      const stored = world.db.read(W1);
      assert.equal(stored.blocks.find((block) => block.id === "pt-s1").title, title, who);
      assert.deepEqual(state.blocks, stored.blocks, `${who}: the page holds what is stored`);
      assert.equal(state.stored.mark, answer.body.mark);
      const record = historyOf().at(-1);
      assert.equal(record.kind, "editor");
      assert.equal(record.byUid, who);
      assert.equal(record.summary, answer.body.summary);
      assert.equal(noticeOf(outcome), null, "nothing more to say");
    }
  });

  test("a Save that would take out a reading somebody ticked asks first, in the dialog's words, and the yes saves it, the tick kept", async () => {
    world.db.seed(`courseProgress/${SPRING}__mo__src-s1`, { runId: SPRING, uid: "mo", weekNumber: 1, itemKind: "material", itemId: "src-s1", completed: true, completedAt: NOW });
    const data = await dataFor("tess");
    let state = store.openEditor(data.stored);
    state = store.editorReducer(state, {
      type: "replaceBlocks",
      blocks: state.blocks.map((block) => (block.id === "pt-s1" ? { ...block, blocks: block.blocks.filter((child) => child.id !== "src-s1") } : block)),
    });
    const before = everything();
    const asked = await saveAs("tess", state);
    assert.equal(asked.answer.status, 409);
    assert.equal(asked.outcome.kind, "asks");
    assert.equal(everything(), before, "nothing written before the yes");
    assert.equal(asked.outcome.takeOut, "Save and take it out");
    assert.equal(asked.outcome.keep, "Keep it");
    assert.equal(EDITOR_WORDS.questionTitle(asked.outcome.takeOut), "Save and take it out?");
    assert.match(asked.outcome.question, /“A first made-up piece” \(1 person\)/);
    const yes = await saveAs("tess", state, asked.outcome.confirm);
    assert.equal(yes.answer.status, 200, JSON.stringify(yes.answer.body));
    assert.ok(!JSON.stringify(world.db.read(W1).blocks).includes('"src-s1"'));
    assert.ok(world.db.read(`courseProgress/${SPRING}__mo__src-s1`), "the tick is kept");
  });

  test("a week saved elsewhere since it opened is refused naming who, the typing kept, with Open it as it is now", async () => {
    const data = await dataFor("tess");
    const state = retitled(data, "pt-s2", "Think it over");
    const meanwhile = await saveAs("zach", retitled(await dataFor("zach"), "pt-s4", "Your answer"));
    assert.equal(meanwhile.answer.status, 200);
    const before = everything();
    const { answer, outcome } = await saveAs("tess", state);
    assert.equal(answer.status, 409);
    assert.equal(outcome.kind, "stale");
    assert.match(outcome.error, /^Nothing was saved: Zach changed this week at /);
    assert.equal(everything(), before);
    assert.equal(state.blocks.find((block) => block.id === "pt-s2").title, "Think it over", "the typing is kept");
    const notice = noticeOf(outcome);
    assert.equal(notice.reopen, true);
    assert.equal(notice.words, outcome.error);
  });

  test("a week somebody else holds is refused with the lock's words, the typing kept", async () => {
    const data = await dataFor("tess");
    world.db.seed(`${W1}/editLock/current`, { holderUid: "zach", since: NOW, keptAt: NOW });
    const state = retitled(data, "pt-s2", "Think it over");
    const before = everything();
    const { answer, outcome } = await saveAs("tess", state);
    assert.equal(answer.status, 409);
    assert.equal(outcome.kind, "held");
    assert.equal(outcome.holder.name, "Zach");
    assert.equal(everything(), before);
    assert.equal(noticeOf(outcome).reopen, true);
  });

  test("a Save that changes nothing says so", async () => {
    const data = await dataFor("tess");
    const { answer, outcome } = await saveAs("tess", retitled(data, "pt-s1", "Read: two short pieces "));
    assert.equal(answer.status, 200);
    assert.equal(outcome.kind, "nothing");
    assert.equal(noticeOf(outcome).words, "Nothing changed, so nothing was saved.");
  });

  test("opening and drawing the page writes nothing: nothing typed reaches the week before Save", async () => {
    const before = everything();
    await open("tess");
    await open("zach");
    assert.equal(everything(), before);
  });
});

describe("6. the lock", () => {
  test("while somebody else holds the week, the page reads: the lock's words, nothing typeable, Save off", async () => {
    world.db.seed(`${W1}/editLock/current`, { holderUid: "zach", since: NOW, keptAt: NOW });
    const page = await open("tess");
    const data = page.element.props.data;
    assert.equal(data.lock.state, "held");
    assert.equal(data.lock.name, "Zach");
    assert.ok(page.text.includes(LOCK_NOTICE.title("Zach", 1)));
    assert.ok(page.text.includes(LOCK_NOTICE.line("Zach", data.lock.since)));
    for (const input of page.html.match(/<input[^>]*>/g) ?? []) {
      if (/aria-label="(The week’s title|Section \d’s title)"/.test(input)) assert.match(input, /readOnly=""|readonly=""/, input);
    }
    const save = page.html.match(/<button[^>]*>(?:<span>)?Save(?:<\/span>)?<\/button>/)?.[0] ?? "";
    assert.match(save, /disabled=""/);
  });

  test("the lock as the page opens it, for the holder and for nobody", async () => {
    assert.equal((await dataFor("tess")).lock.state, "free");
    world.db.seed(`${W1}/editLock/current`, { holderUid: "tess", since: NOW, keptAt: NOW });
    assert.equal((await dataFor("tess")).lock.state, "yours");
  });
});

describe("4c. what the stylesheets and the kinds' types hold", () => {
  const source = (...parts) => readFileSync(join(SRC, ...parts), "utf8");
  /** A rule's body, written outside every @media block (comments set aside). */
  const ruleOf = (css, selector) => {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
    let depth = 0;
    let start = 0;
    for (let at = 0; at < code.length; at += 1) {
      if (code[at] === "{") {
        if (depth === 0 && code.slice(start, at).trim() === selector) return code.slice(at + 1, code.indexOf("}", at));
        depth += 1;
      } else if (code[at] === "}") {
        depth -= 1;
        if (depth === 0) start = at + 1;
      } else if (depth === 0 && code[at] === ";") start = at + 1;
    }
    assert.fail(`no rule for ${selector} outside @media`);
  };

  test("Save is the kit's 44px button, at every width", () => {
    assert.match(source("features", "courses", "weekEditor", "WeekEditor.tsx"), /<HydratedUiButton size="md" onClick=\{\(\) => void save\(\)\}/);
    assert.match(ruleOf(source("components", "ui", "Button.module.css"), ".md"), /min-height: 2\.75rem/);
  });

  test("the view-as banner sits flush on a page that draws its own frame, at every width", () => {
    assert.match(ruleOf(source("layout", "AppShell.module.css"), ".ownFrame .impersonationBanner"), /^\s*margin: 0;\s*$/);
  });

  test("the top bar keeps clear of the status bar in the installed app, growing by the inset", () => {
    const top = ruleOf(source("components", "ui", "EditorParts.module.css"), ".top");
    assert.match(top, /min-height: calc\(3\.5rem \+ env\(safe-area-inset-top, 0px\)\);/);
    assert.match(top, /padding: calc\(var\(--space-2\) \+ env\(safe-area-inset-top, 0px\)\) max\(var\(--space-4\), env\(safe-area-inset-right, 0px\)\)/);
  });

  test("the layout at every width, where a stylesheet can hold it: words wrap, the tab clears the heading, the due goes under, the title keeps room, the plus keeps its line", () => {
    const editorCss = source("features", "courses", "weekEditor", "weekEditor.module.css");
    const kitCss = source("components", "ui", "EditorParts.module.css");
    // Outcome lines and reflection questions: a box that wraps its words, never a one-line input, with no fixed height.
    for (const kind of ["outcomes.tsx", "reflection.tsx"]) assert.match(source("features", "courses", "weekEditor", "kinds", kind), /<LineSlot(?:(?!\/>)[\s\S])*?\bwraps\b(?:(?!\/>)[\s\S])*?\/>/, kind);
    assert.match(source("features", "courses", "weekEditor", "LineSlot.tsx"), /<textarea[\s\S]*?styles\.lineSlotWraps/);
    const wraps = ruleOf(editorCss, ".lineSlotWraps");
    assert.match(wraps, /white-space: pre-wrap;/);
    assert.match(wraps, /field-sizing: content;/);
    assert.doesNotMatch(wraps, /nowrap|(?:^|[^-])height:/);
    // The kind's tab sits wholly above the frame, off its heading.
    assert.match(ruleOf(kitCss, ".kindTab"), /transform: translateY\(-100%\);/);
    // This week: a long due goes under a long title rather than squeezing it to a word a line.
    assert.match(ruleOf(editorCss, ".editor .thisWeekRow"), /flex-wrap: wrap;/);
    assert.match(ruleOf(editorCss, ".editor .thisWeekRow > :nth-child(2)"), /flex: 1 1 12rem;\s*min-width: 0;/);
    assert.doesNotMatch(ruleOf(editorCss, ".thisWeekWhen"), /nowrap/);
    // The top bar: where you are keeps a least width, the tools give way first, "Not saved yet" wraps.
    assert.match(ruleOf(kitCss, ".where"), /min-width: var\(--top-where-least, 0\);/);
    assert.match(ruleOf(kitCss, ".tools"), /flex: 0 3 auto;/);
    assert.match(ruleOf(editorCss, ".editor"), /--top-where-least: 15rem;/);
    assert.match(ruleOf(editorCss, ".weekTitle"), /min-width: 4rem;/);
    assert.doesNotMatch(ruleOf(editorCss, ".savedLine"), /nowrap/);
    // A picture inside a button's words is a block on a line of its own (globals.css): every plus is the button's own slot.
    const files = [...walkSource(join(SRC, "features", "courses", "weekEditor")), ...walkSource(join(SRC, "components", "ui"))].filter((file) => file.endsWith(".tsx"));
    for (const file of files) assert.doesNotMatch(readFileSync(file, "utf8"), /<(?:HydratedUiButton|Button)\b[^>]*>\s*<svg/, file);
  });

  test("a kind's fields are declared against one type the kinds' file gives, every key with where it is set and why", () => {
    const types = source("features", "courses", "weekEditor", "kinds", "types.tsx");
    assert.match(types, /export type FieldPlace = "page" \| "panel" \| "worked out" \| "not settable yet";/);
    assert.match(types, /export type KindFields<B extends WeekBlock> = \{\n\s*readonly \[K in Exclude<keyof B, "id" \| "type">\]-\?: \{ readonly place: FieldPlace; readonly why: string \};\n\};/);
    // No kind declares a type of its own for it: each imports this one.
    for (const file of walkSource(join(SRC, "features", "courses", "weekEditor", "kinds"))) {
      if (file.endsWith("types.tsx")) continue;
      assert.ok(!/\btype\s+KindFields\b\s*[=<]/.test(readFileSync(file, "utf8")), file);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. The page in a browser that is no browser
// ---------------------------------------------------------------------------

const HAND = "__weekEditorHand";
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const browser = { h: createElement, pushed: [], replaced: [], refreshed: 0 };
globalThis.__weekEditorBrowser = browser;
const HAND_STUBS = [
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorBrowser.h('a', { href, ...rest }, children); }"],
    [
      "next/navigation",
      "export function useRouter() { const b = globalThis.__weekEditorBrowser; return { push(to) { b.pushed.push(to); }, replace(to) { b.replaced.push(to); }, refresh() { b.refreshed += 1; }, back() {} }; }\n" +
        "export function usePathname() { return '/edit'; }\nexport function useSearchParams() { return new URLSearchParams(); }",
    ],
    // The kit's dialog is held by its own suite (tests/ui-kit.test.mjs); here it is its title, its words and its two presses.
    [
      "@/components/ui/ConfirmDialog",
      "export default function ConfirmDialog(p) { const h = globalThis.__weekEditorBrowser.h; if (!p.open) return null;\n" +
        "  return h('div', { role: 'dialog' }, h('h2', null, p.title), p.body, h('button', { type: 'button', onClick: p.onClose }, p.cancelLabel || 'Cancel'), h('button', { type: 'button', onClick: () => p.onConfirm('', p.onClose) }, p.confirmLabel)); }",
    ],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
    // Words with marks, read only: whatever a typeable ProseSlot later loads (a package with React of its own) never
    // runs under these hand-drawn hooks. Section 7 types only into the titles; the seams' test below types here.
    ["../ProseSlot", "export default function ProseSlot(p) { return globalThis.__weekEditorBrowser.h('div', { 'data-slot': p.label }); }"],
    // The drag package's file: a package with React of its own never runs under these hand-drawn hooks (the browser
    // journey drags through it). Here it draws what it wraps, and nothing starts a drag.
    ["./DragSurface", "export default function DragSurface(p) { return p.children; }\nexport function useDragSource() { return { setNodeRef() {}, handlers: {} }; }\nexport function useDropTarget() { return () => {}; }"],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ];
const hand = createLoader({ stubs: new Map(HAND_STUBS) });
const HandEditor = (await hand.loadTs(join("features", "courses", "weekEditor", "WeekEditor.tsx"))).default;

/**
 * THE SEAMS, FILLED BY STAND-INS: each file a later step fills is replaced, in memory, by a stand-in that records
 * what it is handed and uses it, as that step's file will. A stand-in for `ProseSlot` that can be typed in is one
 * line. Nothing the page holds is replaced: if a seam needed a shared file changed to be filled, these fail.
 */
const SEAMS = "globalThis.__weekEditorSeams";
const seen = { last: {}, all: {} };
globalThis.__weekEditorSeams = seen;
const standIn = (name, draws = "null", more = "") =>
  `${more}export default function ${name}(p) { ${SEAMS}.last.${name} = p; (${SEAMS}.all.${name} ??= []).push(p); const h = globalThis.__weekEditorBrowser.h; return ${draws}; }`;
const STAND_INS = [
  // The one line that makes words typeable: every caller's words, handed back through its own onChange.
  ["../ProseSlot", standIn("ProseSlot", "h('textarea', { 'aria-label': p.label, 'data-line': p.line ? 'line' : 'prose', value: JSON.stringify(p.value), readOnly: p.readOnly, onChange: (e) => p.onChange(JSON.parse(e.target.value)) })")],
  ["./AddLine", standIn("AddLine")],
  ["./BlockMenu", standIn("BlockMenu")],
  ["./RailFoot", standIn("RailFoot")],
  ["./SeeItAsTool", standIn("SeeItAsTool")],
  ["./WeekMenu", standIn("WeekMenu")],
  ["./MarkAsReady", standIn("MarkAsReady")],
  ["./SaveNotice", standIn("SaveNotice")],
  ["./panels/resting", standIn("RestingPanel", "h('p', null, 'The panel at rest, filled')")],
  ["./panels/thisWeek", standIn("ThisWeekPanel", "h('p', null, 'This week, filled')")],
  // A kind given a form: its panel file alone, and its own HAS_FORM.
  ["./panels/reading", standIn("ReadingPanel", "h('p', null, 'A reading, filled')", "export const HAS_FORM = true;\n")],
];
const seamHand = createLoader({ stubs: new Map([...HAND_STUBS, ...STAND_INS]) });
const SeamEditor = (await seamHand.loadTs(join("features", "courses", "weekEditor", "WeekEditor.tsx"))).default;
const seamKinds = await seamHand.loadTs(join("features", "courses", "weekEditor", "kindList.ts"));
const { chooseIdOf, frameIdOf } = await loadTs(join("features", "courses", "weekEditor", "kinds", "types.tsx"));

describe("7. the page in a browser that is no browser", () => {
  const kept = {};
  const listeners = { window: new Map(), document: new Map() };
  let requests;
  let who;
  let moved;
  const past = { entries: [], at: 0 };
  const unreachable = new Set();
  // The page's own timers (the lock's keep-alive and its read again), every one cleared when a test ends: the hand
  // renderer draws a new page from nothing and runs no clean-up of the old one.
  const timers = new Set();
  const on = (map) => (name, fn) => map.set(name, [...(map.get(name) ?? []), fn]);
  const off = (map) => (name, fn) => map.set(name, (map.get(name) ?? []).filter((each) => each !== fn));
  before(() => {
    for (const name of ["window", "document", "fetch", "navigator"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.window = {
      setTimeout,
      clearTimeout,
      setInterval: (fn, ms) => {
        const id = setInterval(fn, ms);
        timers.add(id);
        return id;
      },
      clearInterval: (id) => {
        timers.delete(id);
        clearInterval(id);
      },
      addEventListener: on(listeners.window),
      removeEventListener: off(listeners.window),
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      // The history as the page sees it: its entries, where it stands, and every move the page asks for, in order
      // (an entry put on, with its state; Back; a move by n). A test moves it itself, then fires popstate.
      history: {
        get state() {
          return past.entries[past.at];
        },
        get length() {
          return past.entries.length;
        },
        pushState: (state) => {
          past.entries.splice(past.at + 1);
          past.entries.push(state ?? {});
          past.at += 1;
          moved.push(["push", state]);
        },
        back: () => {
          past.at -= 1;
          moved.push(["back"]);
        },
        go: (n) => {
          past.at += n;
          moved.push(["go", n]);
        },
      },
    };
    globalThis.document = { visibilityState: "visible", addEventListener: on(listeners.document), removeEventListener: off(listeners.document), getElementById: () => null };
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
    globalThis.fetch = async (url, init = {}) => {
      const path = String(url);
      const method = init.method ?? "GET";
      requests.push(`${method} ${path}`);
      // A request the site is made unreachable for, once: the browser's own failure, nothing answered.
      if (unreachable.delete(`${method} ${path.split("/").at(-1)}`)) throw new TypeError("Failed to fetch");
      const handler = path.endsWith("/save") ? R.save[method] : path.endsWith("/lock") ? R.lock[method] : path.endsWith("/owner") ? R.owner[method] : null;
      if (!handler) throw new Error(`the page asked for ${method} ${path}`);
      const answer = await call(who, handler, AT, { body: init.body ? JSON.parse(init.body) : undefined, course: true });
      return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body };
    };
  });
  after(() => {
    for (const name of ["window", "document", "fetch", "navigator"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  });
  beforeEach(() => {
    requests = [];
    moved = [];
    // A page before the editor, then the editor's own entry.
    past.entries = [{ before: true }, {}];
    past.at = 1;
    browser.replaced = [];
    browser.refreshed = 0;
    unreachable.clear();
    listeners.window.clear();
    listeners.document.clear();
    globalThis.document.visibilityState = "visible";
  });

  const inputNamed = (renderer, label) => renderer.elements().find((el) => el.type === "input" && el.props["aria-label"] === label);
  const buttonSaying = (renderer, words) =>
    renderer.elements().find((el) => el.type === "button" && JSON.stringify(el.children).includes(`"${words}"`));

  test("taken as it opens; typed in place it writes nothing; Save sends the one request and says Saved at; a hold given back keeps the typing", async () => {
    who = "tess";
    const data = await dataFor("tess");
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(HandEditor, { data }));
    try {
      const lockPath = `/api/courses/runs/${SPRING}/weeks/w01/lock`;
      const savePath = `/api/courses/runs/${SPRING}/weeks/w01/save`;
      assert.deepEqual(requests, [`POST ${lockPath}`], "the week is taken as the page opens, and nothing else is asked");
      assert.equal(world.db.read(`${W1}/editLock/current`).holderUid, "tess");

      const before = JSON.stringify(world.db.read(W1));
      inputNamed(renderer, "Section 1’s title").props.onChange({ target: { value: "Read three short pieces" }, currentTarget: { value: "Read three short pieces" } });
      await renderer.settle();
      const typed = renderer.text();
      assert.ok(typed.includes("Not saved yet"));
      assert.ok(typed.includes("1. Read three short pieces"), "the rail follows at once");
      assert.equal(JSON.stringify(world.db.read(W1)), before, "nothing typed is written before Save");
      assert.deepEqual(requests, [`POST ${lockPath}`]);

      const save = buttonSaying(renderer, "Save");
      assert.ok(save && !save.props.disabled, "Save is on once something is typed");
      await save.props.onClick();
      await renderer.settle();
      assert.deepEqual(
        requests.filter((line) => line.startsWith("PUT ") && line.endsWith("/save")),
        [`PUT ${savePath}`],
        "one Save, one request",
      );
      assert.equal(world.db.read(W1).blocks.find((block) => block.id === "pt-s1").title, "Read three short pieces");
      assert.match(renderer.text(), /Saved at \d{1,2}(:\d\d)?(am|pm)/);
      assert.ok(buttonSaying(renderer, "Save").props.disabled, "nothing to save again");

      // Typed again, then the tab is hidden: the hold is given back, the page says so, and the typing stays.
      inputNamed(renderer, "Section 1’s title").props.onChange({ target: { value: "Read four short pieces" }, currentTarget: { value: "Read four short pieces" } });
      await renderer.settle();
      globalThis.document.visibilityState = "hidden";
      for (const fn of listeners.document.get("visibilitychange") ?? []) fn();
      await renderer.settle();
      assert.ok(renderer.text().includes(PANEL_WORDS.lost), "the hold that ended is said");
      assert.equal(inputNamed(renderer, "Section 1’s title").props.value, "Read four short pieces", "the typing is kept");
      assert.ok(requests.includes(`DELETE ${lockPath}`), "the hold is given back from a hidden tab");
      assert.equal(world.db.read(W1).blocks.find((block) => block.id === "pt-s1").title, "Read three short pieces", "and nothing typed since Save is written");
    } finally {
      for (const id of timers) clearInterval(id);
      timers.clear();
    }
  });

  test("while somebody else holds the week, nothing is taken from them and Save stays off whatever is typed", async () => {
    who = "tess";
    world.db.seed(`${W1}/editLock/current`, { holderUid: "zach", since: NOW, keptAt: NOW });
    const data = await dataFor("tess");
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(HandEditor, { data }));
    try {
      assert.ok(!requests.some((line) => line.startsWith("POST ")), "the page does not try to take a week somebody holds");
      assert.equal(world.db.read(`${W1}/editLock/current`).holderUid, "zach");
      const title = inputNamed(renderer, "The week’s title");
      assert.equal(title.props.readOnly, true);
      assert.ok(buttonSaying(renderer, "Save").props.disabled);
    } finally {
      for (const id of timers) clearInterval(id);
      timers.clear();
    }
  });

  /** Every listener the page put on the window for `name`, each handed `event`. */
  const fire = (name, event = {}) => {
    for (const fn of listeners.window.get(name) ?? []) fn(event);
  };
  const dialogOpen = (renderer) => renderer.elements().some((el) => el.props?.role === "dialog");
  const stopTimers = () => {
    for (const id of timers) clearInterval(id);
    timers.clear();
  };

  /** What the kit's dialog does with the history: an entry of its own on top while it is open (`useHistoryDismiss`). */
  const dialogEntryOn = () => {
    past.entries.splice(past.at + 1);
    past.entries.push({ ...past.entries[past.at], __naisiOverlays: [7] });
    past.at += 1;
  };
  /** Back, or an entry coming off: the history moves one back and the page is told. */
  const backOne = () => {
    past.at -= 1;
    fire("popstate");
  };
  const pushes = () => moved.filter(([what]) => what === "push");

  test("the browser's Back with something typed asks first: staying keeps the typing, leaving goes where Back would have gone; with nothing typed, Back is untouched", async () => {
    who = "tess";
    const data = await dataFor("tess");
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(HandEditor, { data }));
    try {
      // Nothing typed: the page adds nothing to the history, and Back is the browser's alone.
      fire("popstate");
      await renderer.settle();
      assert.deepEqual(moved, [], "nothing added to the history, nothing moved");
      assert.equal(dialogOpen(renderer), false);

      // Typed: one entry of the page's own goes on the history, holding a mark and nothing typed.
      inputNamed(renderer, "Section 1’s title").props.onChange({ target: { value: "Read three short pieces" }, currentTarget: { value: "Read three short pieces" } });
      await renderer.settle();
      assert.equal(pushes().length, 1);
      assert.deepEqual(Object.keys(pushes()[0][1]), ["__naisiWeekEditor"], "the history's state as it was, and the editor's mark");
      assert.ok(!JSON.stringify(past.entries).includes("Read three"), "nothing typed is kept on the history");

      // Back takes that entry: the page puts it back and asks.
      backOne();
      await renderer.settle();
      assert.equal(dialogOpen(renderer), true);
      assert.ok(renderer.text().includes(EDITOR_WORDS.leaveTitle));
      assert.equal(pushes().length, 2);
      dialogEntryOn();

      // Keep editing: the question goes and its own entry comes off, which is no Back: nothing is asked again.
      await buttonSaying(renderer, EDITOR_WORDS.keepEditing).props.onClick();
      backOne();
      await renderer.settle();
      assert.equal(dialogOpen(renderer), false);
      assert.equal(pushes().length, 2, "nothing put back for the dialog's own entry");
      assert.equal(inputNamed(renderer, "Section 1’s title").props.value, "Read three short pieces");
      assert.ok(!moved.some(([what]) => what === "go"));

      // Back again, and leave: once the question's own entry is off, two back, past the page's entry and the page.
      backOne();
      await renderer.settle();
      assert.equal(dialogOpen(renderer), true);
      dialogEntryOn();
      await buttonSaying(renderer, EDITOR_WORDS.leaveWithout).props.onClick();
      await renderer.settle();
      assert.ok(!moved.some(([what]) => what === "go"), "waits for the question's own entry to come off");
      backOne();
      await renderer.settle();
      assert.deepEqual(moved.at(-1), ["go", -2]);
      assert.equal(past.at, 0, "where Back would have gone: the page before the editor");
      assert.deepEqual(browser.replaced, []);
    } finally {
      stopTimers();
    }
  });

  test("on a tab opened on the editor, where Back has nowhere to go, leaving by Back goes to the Weeks tab instead of nowhere", async () => {
    who = "tess";
    past.entries = [{}];
    past.at = 0;
    const data = await dataFor("tess");
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(HandEditor, { data }));
    try {
      inputNamed(renderer, "Section 1’s title").props.onChange({ target: { value: "Read three short pieces" }, currentTarget: { value: "Read three short pieces" } });
      await renderer.settle();
      backOne();
      await renderer.settle();
      assert.equal(dialogOpen(renderer), true);
      dialogEntryOn();
      await buttonSaying(renderer, EDITOR_WORDS.leaveWithout).props.onClick();
      backOne();
      await renderer.settle();
      assert.ok(!moved.some(([what]) => what === "go"), "no move past the start of the history, which would go nowhere");
      assert.deepEqual(browser.replaced, [data.weeksHref], "the page's own way out, over its own entry");
    } finally {
      stopTimers();
    }
  });

  test("the Owner field drawn alone hands the editor the owner as stored, and on the Weeks tab reads the page again as before", async () => {
    who = "tess";
    const data = await dataFor("tess");
    const { WeekOwnerField } = await hand.loadTs(join("features", "applications", "weeks", "WeekOwnerField.tsx"));
    // The Weeks tab draws the very same field, re-exported.
    assert.equal((await loadTs(join("features", "applications", "weeks", "WeekControls.tsx"))).WeekOwnerField, (await loadTs(join("features", "applications", "weeks", "WeekOwnerField.tsx"))).WeekOwnerField);
    const chose = [];
    for (const onChosen of [(uid) => chose.push(uid), undefined]) {
      const renderer = makeHandRenderer(HAND);
      await renderer.mount(createElement(WeekOwnerField, { runId: SPRING, weekId: "w01", owners: data.owners, value: "tess", onChosen }));
      const select = renderer.elements().find((el) => el.props?.id === "week-owner-w01" && typeof el.props.onChange === "function");
      await select.props.onChange({ target: { value: "tess" } });
      await renderer.settle();
    }
    assert.ok(requests.some((line) => line === `PUT /api/courses/runs/${SPRING}/weeks/w01/owner`));
    assert.deepEqual(chose, [null], "the course's lead, stored as nobody chosen: handed to the editor, nothing read again");
    assert.equal(browser.refreshed, 1, "without onChosen, the Weeks tab reads the page again, as it always has");
  });

  test("once what was typed is saved, the page takes its entry off the history, so Back leaves at the first press", async () => {
    who = "tess";
    const data = await dataFor("tess");
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(HandEditor, { data }));
    try {
      inputNamed(renderer, "Section 1’s title").props.onChange({ target: { value: "Read three short pieces" }, currentTarget: { value: "Read three short pieces" } });
      await renderer.settle();
      await buttonSaying(renderer, "Save").props.onClick();
      await renderer.settle();
      assert.equal(world.db.read(W1).blocks.find((block) => block.id === "pt-s1").title, "Read three short pieces");
      assert.deepEqual(
        moved.map(([what]) => what),
        ["push", "back"],
        "the page's own entry is taken off once nothing is unsaved",
      );
      assert.equal(past.at, 1);
      // The move that takes it off is not a person leaving: nothing is asked, nothing put back.
      fire("popstate");
      await renderer.settle();
      assert.equal(dialogOpen(renderer), false);
      // And the next Back is the browser's alone.
      backOne();
      await renderer.settle();
      assert.equal(dialogOpen(renderer), false);
      assert.deepEqual(
        moved.map(([what]) => what),
        ["push", "back"],
      );
    } finally {
      stopTimers();
    }
  });

  test("when the site cannot be reached to take the week, the page says it does not hold it, and tries again", async () => {
    who = "tess";
    const data = await dataFor("tess");
    const waiting = [];
    const realTimeout = globalThis.window.setTimeout;
    globalThis.window.setTimeout = (fn) => {
      waiting.push(fn);
      return waiting.length;
    };
    unreachable.add("POST lock");
    const renderer = makeHandRenderer(HAND);
    try {
      await renderer.mount(createElement(HandEditor, { data }));
      assert.ok(renderer.text().includes(EDITOR_WORDS.notHolding), "said while the page does not hold the week");
      assert.equal(world.db.read(`${W1}/editLock/current`) ?? null, null, "nothing taken");
      assert.equal(waiting.length, 1, "a try again is waiting");
      waiting.shift()();
      await renderer.settle();
      assert.equal(requests.filter((line) => line.startsWith("POST ") && line.endsWith("/lock")).length, 2);
      assert.equal(world.db.read(`${W1}/editLock/current`).holderUid, "tess");
      assert.ok(!renderer.text().includes(EDITOR_WORDS.notHolding), "said no more once the week is held");
    } finally {
      globalThis.window.setTimeout = realTimeout;
      stopTimers();
    }
  });

  /** The stand-ins' records, emptied; then what each was handed when the page last drew. */
  const forget = () => {
    seen.last = {};
    seen.all = {};
  };
  const tick = (who, item) => world.db.seed(`courseProgress/${SPRING}__${who}__${item}`, { runId: SPRING, uid: who, weekNumber: 1, itemKind: "material", itemId: item, completed: true, completedAt: NOW });
  const press = async (renderer, element) => {
    await element.props.onClick({ stopPropagation() {}, preventDefault() {} });
    await renderer.settle();
  };
  const chosen = (renderer, id) => renderer.elements().find((el) => el.props?.id === chooseIdOf(id))?.props["aria-current"] === "true";
  const typeProse = (text) => [{ type: "p", runs: [{ text }] }];

  test("seam: every words-with-marks slot hands what is typed to the store once it can be typed, and is read only while somebody else holds the week", async () => {
    who = "tess";
    forget();
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(SeamEditor, { data: await dataFor("tess") }));
    try {
      const labels = [...new Set(seen.all.ProseSlot.map((p) => p.label))];
      // Every caller there is: a section's framing and a text's words, while their own files draw them as now.
      assert.ok(labels.length >= 5, JSON.stringify(labels));
      const expected = [
        ...(kindHasForm("part") ? [] : [1, 2, 3, 4].map((n) => EDITOR_WORDS.framingLabel(n))),
        ...(kindHasForm("text") ? [] : ["Why this week"]),
      ];
      for (const label of expected) assert.ok(labels.includes(label), `a slot for ${label}`);
      for (const label of labels) {
        const slot = renderer.elements().find((el) => el.type === "textarea" && el.props["aria-label"] === label);
        assert.equal(slot.props.readOnly, false, label);
        // A slot for one line (a reading's note) is handed a line of runs; any other, paragraphs.
        const typed = slot.props["data-line"] === "line" ? [{ text: `Typed into ${label}` }] : typeProse(`Typed into ${label}`);
        slot.props.onChange({ target: { value: JSON.stringify(typed) } });
        await renderer.settle();
        const after = renderer.elements().find((el) => el.type === "textarea" && el.props["aria-label"] === label);
        assert.equal(after.props.value, JSON.stringify(typed), `${label}: the store holds what was typed`);
      }
      assert.ok(renderer.text().includes("Not saved yet"));
      await press(renderer, buttonSaying(renderer, "Save"));
      const stored = JSON.stringify(world.db.read(W1).blocks);
      for (const label of labels) assert.ok(stored.includes(`Typed into ${label}`), `${label}: saved`);
    } finally {
      stopTimers();
    }
    world.db.seed(`${W1}/editLock/current`, { holderUid: "zach", since: NOW, keptAt: NOW });
    const held = makeHandRenderer(HAND);
    await held.mount(createElement(SeamEditor, { data: await dataFor("tess") }));
    try {
      // The stand-in's own boxes, told apart by their names (the member's cards hold boxes of their own, inert).
      const named = new Set(seen.all.ProseSlot.map((p) => p.label));
      const slots = held.elements().filter((el) => el.type === "textarea" && named.has(el.props["aria-label"]));
      assert.ok(slots.length >= 5);
      for (const slot of slots) assert.equal(slot.props.readOnly, true, slot.props["aria-label"]);
    } finally {
      stopTimers();
    }
  });

  test("seam: the add line, the block's menu and the rail's foot are handed the week and the one way to change it, and adding chooses what was added", async () => {
    who = "tess";
    tick("mo", "src-s1");
    forget();
    const data = await dataFor("tess");
    assert.deepEqual(data.counts["src-s1"], { ticks: 1, answers: 0, sent: 0 }, "the page is handed the counts per block");
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(SeamEditor, { data }));
    try {
      // Where a block can be added: between two blocks and at the foot of every section and of the week's top.
      const lines = new Map(seen.all.AddLine.map((p) => [`${p.sectionId}:${p.index}:${p.at}`, p]));
      for (const section of data.stored.blocks.filter((block) => block.type === "part")) {
        assert.ok(lines.has(`${section.id}:${section.blocks.length}:foot`), `${section.id}: its foot`);
        for (let index = 1; index < section.blocks.length; index += 1) assert.ok(lines.has(`${section.id}:${index}:between`), `${section.id}: before its block ${index}`);
      }
      assert.ok(lines.has("null:1:foot"), "the foot of the blocks at the week's top, at their place in the week's own list");
      const top = data.stored.blocks;
      for (let index = 1; index < top.length; index += 1) {
        if (top[index - 1].type === "part") assert.ok(lines.has(`null:${index}:gap`), `the gap after the section at ${index - 1}`);
      }
      // The block's menu: the week, the counts, and the one way to change the list.
      const menu = seen.last.BlockMenu && seen.all.BlockMenu.find((p) => p.blockId === "src-s1");
      assert.equal(menu.countsOf("src-s1").ticks, 1);
      assert.equal(menu.countsOf("src-new"), menu.countsOf("rs-s1"), "a block nobody has done anything with counts none");
      assert.deepEqual(menu.blocks, data.stored.blocks);

      // A section's foot adds a block and chooses it.
      const foot = lines.get(`pt-s2:${data.stored.blocks.find((block) => block.id === "pt-s2").blocks.length}:foot`);
      const added = { id: "tx-added01", type: "text", role: "plain", heading: "", time: "", body: typeProse("Added at the foot.") };
      foot.replaceBlocks(
        foot.blocks.map((block) => (block.id === "pt-s2" ? { ...block, blocks: [...block.blocks, added] } : block)),
        added.id,
      );
      await renderer.settle();
      assert.ok(chosen(renderer, added.id), "what was added is chosen");
      assert.ok(renderer.text().includes("Not saved yet"));

      // The menu takes a block out, through the same one way.
      forget();
      await renderer.settle();
      const lb = seen.all.BlockMenu.find((p) => p.blockId === "lb-s1");
      lb.replaceBlocks(lb.blocks.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.filter((child) => child.id !== "lb-s1") } : block)));
      await renderer.settle();
      assert.ok(!renderer.elements().some((el) => el.props?.id === frameIdOf("lb-s1")), "taken off the page");
      // Where it stood, the add line knows: in the week as stored, not as typed, with how many people did something with it.
      const ids = (list) => list.flatMap((block) => [block.id, ...(block.type === "part" ? block.blocks.map((child) => child.id) : [])]);
      const line = seen.last.AddLine;
      assert.ok(ids(line.stored).includes("lb-s1") && !ids(line.blocks).includes("lb-s1"), "taken out here, not saved yet");
      assert.equal(typeof line.countsOf("lb-s1").answers, "number");
      assert.equal(line.countsOf("src-s1").ticks, 1);

      // The rail's foot adds a section and chooses it.
      const railFoot = seen.last.RailFoot;
      const section = { id: "pt-added01", type: "part", title: "A section added from the rail", time: "", framing: [], blocks: [] };
      railFoot.replaceBlocks([...railFoot.blocks, section], section.id);
      await renderer.settle();
      assert.ok(chosen(renderer, section.id));
      assert.ok(renderer.text().includes("5. A section added from the rail"), "the rail follows");
      railFoot.select("rs-s1");
      await renderer.settle();
      assert.ok(chosen(renderer, "rs-s1"), "the rail's foot can choose a block");
    } finally {
      stopTimers();
    }
    // A week that opens with a section has a place above it; an empty week has one place.
    for (const [what, blocks] of [
      ["a first card that is a section", data.stored.blocks.filter((block) => block.type === "part")],
      ["an empty sheet", []],
    ]) {
      forget();
      const drawn = makeHandRenderer(HAND);
      await drawn.mount(createElement(SeamEditor, { data: { ...data, stored: { ...data.stored, blocks } } }));
      try {
        assert.ok(
          seen.all.AddLine.some((p) => p.sectionId === null && p.index === 0 && p.at === "gap"),
          `${what}: a place at the top of the week`,
        );
      } finally {
        stopTimers();
      }
    }
  });

  test("seam: the tools and the panel at rest are handed where the week stands, its owner and the ways to change both; This week, a kind with a form and the save notice each have a file of their own", async () => {
    who = "tess";
    tick("mo", "src-s1");
    forget();
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(SeamEditor, { data: await dataFor("tess") }));
    try {
      const ready = seen.last.MarkAsReady;
      assert.equal(ready.state, "draft");
      assert.deepEqual(ready.facts, { published: false, ready: false, ownerUid: null });
      assert.equal(ready.owner.uid, "tess", "the lead owns a week nobody was chosen for");
      assert.equal(ready.owners[0].lead, true);
      assert.equal(seen.last.RestingPanel.owner.uid, "tess", "the panel at rest is handed what the tools are");
      assert.ok(renderer.text().includes("The panel at rest, filled"));
      // A route's answer told to the store: the top bar says it at once.
      ready.setFacts({ published: true, ready: true });
      await renderer.settle();
      assert.ok(renderer.text().includes("Ready"));
      assert.equal(seen.last.MarkAsReady.state, "ready");
      // Go to it, from a tool.
      seen.last.WeekMenu.select("rs-s1");
      await renderer.settle();
      assert.ok(chosen(renderer, "rs-s1"));
      // Leaving from a tool, with nothing unsaved: at once.
      let went = 0;
      seen.last.WeekMenu.leave(() => {
        went += 1;
      });
      await renderer.settle();
      assert.equal(went, 1);
      // See it as is handed the week as typed.
      inputNamed(renderer, "The week’s title").props.onChange({ target: { value: "A week typed again" }, currentTarget: { value: "A week typed again" } });
      await renderer.settle();
      assert.equal(seen.last.SeeItAsTool.title, "A week typed again");
      assert.equal(seen.last.SeeItAsTool.unsaved, true);
      // With something unsaved, a tool's way out asks the page's own question first.
      seen.last.WeekMenu.leave(() => {
        went += 1;
      });
      await renderer.settle();
      assert.ok(dialogOpen(renderer) && renderer.text().includes(EDITOR_WORDS.leaveTitle));
      await buttonSaying(renderer, EDITOR_WORDS.leaveWithout).props.onClick();
      await renderer.settle();
      assert.equal(went, 2, "and goes once the person says so");
      assert.equal(seen.last.SaveNotice.unsaved, true, "the save notice knows something is typed since");

      // This week, chosen from the rail: its own panel.
      await press(renderer, buttonSaying(renderer, "This week"));
      assert.ok(chosen(renderer, store.THIS_WEEK));
      assert.ok(renderer.text().includes("This week, filled"));
      assert.equal(seen.last.ThisWeekPanel.ids.runId, SPRING);

      // A kind given a form: its panel file is drawn, handed its counts, its section, the ids and the limits.
      assert.equal(seamKinds.kindHasForm("source"), true);
      assert.equal(seamKinds.kindHasForm("cases"), false, "a kind with no file of its own has no form");
      await press(renderer, renderer.elements().find((el) => el.props?.id === chooseIdOf("src-s1")));
      assert.ok(renderer.text().includes("A reading, filled"));
      const reading = seen.last.ReadingPanel;
      assert.equal(reading.block.id, "src-s1");
      assert.deepEqual(reading.counts, { ticks: 1, answers: 0, sent: 0 });
      assert.equal(reading.sectionNumber, 1);
      assert.deepEqual(reading.ids, { runId: SPRING, weekId: "w01", weekNumber: 1 });
      assert.equal(typeof reading.limits.partTitle, "number");
      assert.deepEqual(reading.stored, reading.blocks, "the week as stored, beside the week as typed");

      // The save notice is handed the Save's whole answer: the record's id and whether people read the week.
      await press(renderer, buttonSaying(renderer, "Save"));
      const said = seen.last.SaveNotice.said;
      assert.equal(said.kind, "outcome");
      assert.equal(said.outcome.kind, "saved");
      assert.equal(typeof said.outcome.saveId, "string");
      assert.equal(said.outcome.live, false);
      assert.equal(seen.last.SaveNotice.unsaved, false);
    } finally {
      stopTimers();
    }
  });
});
