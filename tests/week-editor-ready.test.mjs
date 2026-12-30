/**
 * THE WEEK EDITOR AROUND ITS PAGE: what a week still lacks and "Mark as
 * ready", the week's settings (its owner), the week's menu (Copy as Markdown,
 * History), telling people after a Save, and the one line on the test copy
 * of the site.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the week editor's own suite's (`tests/week-editor-page.test.mjs`):
 * Spring 2027's AGI Strategy intake names the AGI course's Spring run, Tess
 * leads it, an admin opens it too; its week 1 is written in sections
 * (`sectionedWeekBlocks`), not published.
 *
 * Held:
 *  1. WHAT IS MISSING, alone (`missingOf`): a written answer with no question
 *     and a section with no minutes (each named by its section, with the
 *     block "Go to it" chooses), a section with one block of several without
 *     minutes, a section with nothing that takes time, a written answer at
 *     the week's top, and a week that lacks nothing; and the Ready press
 *     (`readyPressOf`): off while anything is missing or unsaved, each with
 *     its line, "Not ready" never held up by either.
 *  2. ONE LIST: the top bar's press and the panel at rest read `missingOf`,
 *     and neither works any part of it out again.
 *  3. THE PAGE IN A BROWSER THAT IS NO BROWSER (the editor's own suite's
 *     hand-drawn hooks, every request handed to the real routes), as the
 *     intake's lead and as an admin: the panel's list and "Go to it"; Mark as
 *     ready off with things missing and while typed, on once both are done
 *     and saved, marked through the route (published with it), "Not ready"
 *     taking it back; a refused mark (an empty week) in the route's words;
 *     the owner chosen through its route, nothing read again; Copy as
 *     Markdown giving the week as typed, read back by the paste's reader;
 *     History straight away, or after the page's question when something is
 *     typed; nothing asked of the site as the page opens but the lock.
 *  4. TELLING: after a Save of a published week, the offer, and the Weeks
 *     tab's dialog only when it is pressed; none after a Save of a week
 *     nobody reads, and none once something is typed again. A Save refused
 *     by the gate's bare code says the page's own sentence; refused with a
 *     sentence of the route's own (a view-as session), that sentence.
 *  5. THE TEST COPY: decided from the project the copy runs as; drawn on the
 *     test copy and not on the live site; and the course's day-before time
 *     handed to the page for the copy.
 */
import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorReady");
const { world, draw, call, courseRoute, loadTs } = w;

const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await loadTs(join(EDIT, "page.tsx"))).default;
const R = {
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  lock: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "lock"),
  owner: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "owner"),
  ready: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "ready"),
  tell: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "tell"),
};
const { missingOf, readyPressOf, peopleWithWorkOf } = await loadTs(join("lib", "courses", "weekEditor", "missing.ts"));
const { READY_WORDS, TEST_COPY_LINE, OPENS_LINE, UNTIMED_PHRASES } = await loadTs(join("lib", "courses", "weekEditor", "words", "ready.ts"));
const { EDITOR_WORDS, KIND_NAMES } = await loadTs(join("lib", "courses", "weekEditor", "words", "page.ts"));
const { isTestCopy, TEST_PROJECT_ID } = await loadTs(join("lib", "courses", "weekEditor", "testCopy.ts"));
const { PRODUCTION_PROJECT_ID } = await loadTs(join("lib", "email", "audience.ts"));
const { noticeOf, tellableSaveOf, GATE_REFUSAL } = await loadTs(join("features", "courses", "weekEditor", "SaveNotice.tsx"));
const { blockMinutes, takesTime } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { weekToMarkdown } = await loadTs(join("lib", "courses", "weekBlocks", "markdownWrite.ts"));
const { readPastedWeek } = await loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
const { NOT_READY, MARK_READY } = await loadTs(join("lib", "courses", "weekReady.ts"));
const { TELL_PAGE, HISTORY_PAGE } = await loadTs(join("lib", "courses", "weekEdit", "pageWords.ts"));
const { TELL_REFUSAL } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { chooseIdOf } = await loadTs(join("features", "courses", "weekEditor", "kinds", "types.tsx"));

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const WEEK_TITLE = "Looking inside a made-up model";

/** The editor's own suite's world: Autumn as the Weeks tab's suites have it, Spring 2027 beside it, its week 1 in sections. */
function editorSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  seed["users/fern"] = account("fern", "Fern Adler");
  seed["users/mo"] = account("mo", "Mo Lindgren");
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
  world.viewAs = false;
});

/** Every block of a section that takes time given minutes where it has none: a week that lacks nothing. */
function complete(blocks) {
  const timed = (block) => {
    if (!takesTime(block) || blockMinutes(block) !== null) return block;
    if (block.type === "chooseOne") return { ...block, packs: block.packs.map((pack) => ({ ...pack, minutes: 10 })) };
    return { ...block, minutes: 10 };
  };
  return blocks.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.map(timed) } : block));
}
const sectionsOf = (blocks) => blocks.filter((block) => block.type === "part");
const withSection = (blocks, n, change) => {
  const id = sectionsOf(blocks)[n - 1].id;
  return blocks.map((block) => (block.id === id ? change(block) : block));
};
const answerOf = (blocks) => sectionsOf(blocks).flatMap((part) => part.blocks).find((block) => block.type === "writtenAnswer");

// ---------------------------------------------------------------------------

describe("1. what a week still lacks, alone", () => {
  test("the two things the panel names: a written answer with no question and a section with no minutes, in the rail's order, each with what Go to it chooses", () => {
    const full = complete(sectionedWeekBlocks());
    assert.deepEqual(missingOf(full), [], "a week that lacks nothing");
    const answer = answerOf(full);
    assert.ok(answer, "the fixture's week holds a written answer");
    const answerSection = sectionsOf(full).findIndex((part) => part.blocks.some((block) => block.id === answer.id)) + 1;
    let blocks = full.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.map((child) => (child.id === answer.id ? { ...child, prompt: [] } : child)) } : block));
    // Section 1: none of its blocks carries minutes.
    blocks = withSection(blocks, 1, (part) => ({ ...part, blocks: part.blocks.map((child) => (takesTime(child) ? { ...child, minutes: null, time: "" } : child)) }));
    const first = sectionsOf(blocks)[0].blocks.find((child) => takesTime(child));
    // Each thing carries its short words too, for the Weeks tab's outline, built in the same loop.
    assert.deepEqual(missingOf(blocks), [
      { blockId: first.id, words: "Section 1 has no minutes", short: "minutes in section 1" },
      { blockId: answer.id, words: `Section ${answerSection} has no question`, short: `a question in section ${answerSection}` },
    ]);
    assert.equal(READY_WORDS.things(2), "2 things");
    assert.equal(READY_WORDS.things(1), "1 thing");
  });

  test("one block of several without minutes is missing too, named by its kind; a section with nothing that takes time needs none; a question at the top is named so", () => {
    const full = complete(sectionedWeekBlocks());
    const three = sectionsOf(full)[2];
    const timed = three.blocks.filter((child) => takesTime(child));
    assert.ok(timed.length > 1, "section 3 has more than one block that takes time");
    const bare = withSection(full, 3, (part) => ({ ...part, blocks: part.blocks.map((child) => (child.id === timed[1].id ? { ...child, minutes: null } : child)) }));
    assert.deepEqual(missingOf(bare), [
      {
        blockId: timed[1].id,
        words: `Section 3 has a ${KIND_NAMES[timed[1].type].toLowerCase()} with no minutes`,
        short: `minutes for a ${KIND_NAMES[timed[1].type].toLowerCase()} in section 3`,
      },
    ]);

    // Only a block that takes time needs minutes: a section of words only, and a section with nothing in it, are not listed.
    const textOnly = { id: "pt-only01", type: "part", title: "Words only", time: "", framing: [], blocks: [{ id: "tx-only01", type: "text", role: "plain", heading: "", time: "", body: [{ type: "p", runs: [{ text: "Bring a pen." }] }] }] };
    const nothingIn = { id: "pt-none01", type: "part", title: "A section added just now", time: "", framing: [], blocks: [] };
    assert.deepEqual(missingOf([...full, textOnly, nothingIn]), []);

    const topAnswer = { ...answerOf(full), id: "wa-top01", prompt: [] };
    assert.deepEqual(missingOf([topAnswer, ...full]), [{ blockId: "wa-top01", words: READY_WORDS.noQuestion, short: "a question in a written answer" }]);
  });

  test("every kind that takes time has its own phrase, and every line about its minutes reads as English", () => {
    const timedKinds = Object.keys(KIND_NAMES).filter((type) => takesTime({ type, minutes: null, packs: [] }));
    assert.deepEqual(Object.keys(UNTIMED_PHRASES).sort(), timedKinds.sort(), "one phrase for each kind that takes time, and none for any other");
    for (const kind of timedKinds) {
      const line = READY_WORDS.sectionBlockNoMinutes(2, kind);
      assert.match(line, /^Section 2 has (?:a|the) [A-Za-z][\w -]* with no minutes$/, line);
      assert.ok(!/ has (?:a|the) (?:a|the|in) /.test(line), line);
    }
  });

  test("the Ready press: off while anything is missing, then while anything is unsaved, each with its line; Not ready is never held up by either", () => {
    const one = [{ blockId: "x", words: "Section 1 has no minutes" }];
    const base = { ready: false, empty: false, missing: [], unsaved: false, readOnly: false, busy: false };
    assert.deepEqual(readyPressOf({ ...base, empty: true, unsaved: true }), { label: "Mark as ready", on: false, why: READY_WORDS.addSomething, ready: false });
    assert.deepEqual(readyPressOf({ ...base, missing: one, unsaved: true }), { label: "Mark as ready", on: false, why: "1 thing is missing: press Escape to see what.", ready: false });
    assert.equal(READY_WORDS.missingLine(2), "2 things are missing: press Escape to see what.");
    assert.deepEqual(readyPressOf({ ...base, unsaved: true }), { label: "Mark as ready", on: false, why: READY_WORDS.saveFirst, ready: false });
    assert.deepEqual(readyPressOf(base), { label: "Mark as ready", on: true, why: null, ready: false });
    assert.equal(readyPressOf({ ...base, readOnly: true }).on, false, "while the page reads only");
    assert.equal(readyPressOf({ ...base, busy: true }).on, false, "while a press is on its way");
    assert.deepEqual(readyPressOf({ ...base, ready: true, empty: true, missing: one, unsaved: true }), { label: NOT_READY, on: true, why: null, ready: true });
    // How many have work, at least: the largest count of any one block, never a sum over blocks that may count the same people.
    assert.equal(peopleWithWorkOf({}), 0);
    assert.equal(peopleWithWorkOf({ a: { ticks: 3, answers: 1, sent: 0 }, b: { ticks: 2, answers: 2, sent: 2 } }), 3);
    assert.notEqual(READY_WORDS.markAsReady, MARK_READY, "the Weeks tab keeps its own words");
  });
});

describe("2. one list: the press, the panel and See it as's view read it, and work none of it out again", () => {
  // ADDED: See it as's view of the week as typed, whose "Still missing" reads the same list.
  const READERS = ["src/features/courses/weekEditor/MarkAsReady.tsx", "src/features/courses/weekEditor/panels/resting.tsx", "src/features/courses/seeItAs/SeeAsTypedWeek.tsx"];
  /** What a second copy of the rule would ask for: the rail's rows, a section's minutes, a block's, the rail's missing words. */
  const RULE = /\b(?:railOf|wholeMinutesOf|minutesOf|blockMinutes|takesTime|noQuestionYet|noMinutesYet|sectionNoMinutes|sectionNoQuestion)\b/;
  const secondCopies = (texts) => [...texts].filter(([, text]) => !/import \{[^}]*\bmissingOf\b[^}]*\} from "@\/lib\/courses\/weekEditor\/missing"/.test(text) || RULE.test(text)).map(([file]) => file);
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
  const real = new Map(READERS.map((file) => [file, readFileSync(join(ROOT, file), "utf8")]));

  test("the top bar's press, the panel at rest and See it as's view import missingOf and nothing the rule is made of", () => {
    assert.deepEqual(secondCopies(real), []);
    assert.match(real.get(READERS[0]), /readyPressOf\(/, "the press asks the one press rule");
  });
  test("red case: a panel that works out a section's minutes itself is found", () => {
    const copy = new Map(real);
    copy.set(READERS[1], `${real.get(READERS[1])}\nexport const own = (part) => wholeMinutesOf(part) === null;\n`);
    assert.deepEqual(secondCopies(copy), [READERS[1]]);
  });
});

// ---------------------------------------------------------------------------
// 3. The page in a browser that is no browser
// ---------------------------------------------------------------------------

const HAND = "__weekEditorReadyHand";
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const browser = { h: createElement, pushed: [], replaced: [], refreshed: 0 };
globalThis.__weekEditorReadyBrowser = browser;
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorReadyBrowser.h('a', { href, ...rest }, children); }"],
    [
      "next/navigation",
      "export function useRouter() { const b = globalThis.__weekEditorReadyBrowser; return { push(to) { b.pushed.push(to); }, replace(to) { b.replaced.push(to); }, refresh() { b.refreshed += 1; }, back() {} }; }\n" +
        "export function usePathname() { return '/edit'; }\nexport function useSearchParams() { return new URLSearchParams(); }",
    ],
    [
      "@/components/ui/ConfirmDialog",
      "export default function ConfirmDialog(p) { const h = globalThis.__weekEditorReadyBrowser.h; if (!p.open) return null;\n" +
        "  return h('div', { role: 'dialog' }, h('h2', null, p.title), p.body, h('button', { type: 'button', onClick: p.onClose }, p.cancelLabel || 'Cancel'), h('button', { type: 'button', onClick: () => p.onConfirm('', p.onClose) }, p.confirmLabel)); }",
    ],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
    ["../ProseSlot", "export default function ProseSlot(p) { return globalThis.__weekEditorReadyBrowser.h('div', { 'data-slot': p.label }); }"],
    // The drag package's file: a package with React of its own never runs under these hand-drawn hooks (the browser
    // journey drags through it). Here it draws what it wraps, and nothing starts a drag.
    ["./DragSurface", "export default function DragSurface(p) { return p.children; }\nexport function useDragSource() { return { setNodeRef() {}, handlers: {} }; }\nexport function useDropTarget() { return () => {}; }"],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const HandEditor = (await hand.loadTs(join("features", "courses", "weekEditor", "WeekEditor.tsx"))).default;

/** The data the page hands its client half, as `who` opens it. */
async function dataFor(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return page.element.props.data;
}

describe("3. the page in a browser that is no browser", () => {
  const kept = {};
  let requests;
  let who;
  let copied;
  const timers = new Set();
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
      addEventListener() {},
      removeEventListener() {},
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      history: { state: null, length: 2, pushState() {}, back() {}, go() {} },
    };
    globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {}, getElementById: () => null };
    Object.defineProperty(globalThis, "navigator", {
      value: { onLine: true, clipboard: { writeText: async (text) => void copied.push(text) } },
      configurable: true,
    });
    globalThis.fetch = async (url, init = {}) => {
      const path = String(url);
      const method = init.method ?? "GET";
      requests.push(`${method} ${path}`);
      const [address, query = ""] = path.split("?");
      const route = address.split("/").at(-1);
      const handler = R[route]?.[method] ?? null;
      if (!handler) throw new Error(`the page asked for ${method} ${path}`);
      const answer = await call(who, handler, AT, { body: init.body ? JSON.parse(init.body) : undefined, course: true, query: query ? `?${query}` : "" });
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
    copied = [];
    browser.pushed = [];
    browser.replaced = [];
    browser.refreshed = 0;
  });
  const stopTimers = () => {
    for (const id of timers) clearInterval(id);
    timers.clear();
  };

  const textOf = (children) => JSON.stringify(children ?? "");
  const buttonSaying = (renderer, words) => renderer.elements().find((el) => el.type === "button" && textOf(el.children).includes(`"${words}"`));
  const buttonNamed = (renderer, label) => renderer.elements().find((el) => el.type === "button" && el.props["aria-label"] === label);
  const inputNamed = (renderer, label) => renderer.elements().find((el) => el.type === "input" && el.props["aria-label"] === label);
  const press = async (renderer, element) => {
    assert.ok(element, "the press is drawn");
    await element.props.onClick({ stopPropagation() {}, preventDefault() {} });
    await renderer.settle();
  };
  const typeTitle = async (renderer, title) => {
    inputNamed(renderer, EDITOR_WORDS.weekTitleLabel).props.onChange({ target: { value: title }, currentTarget: { value: title } });
    await renderer.settle();
  };
  const chosen = (renderer, id) => renderer.elements().find((el) => el.props?.id === chooseIdOf(id))?.props["aria-current"] === "true";
  async function mount(asWho) {
    who = asWho;
    const data = await dataFor(asWho);
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(HandEditor, { data }));
    return { data, renderer };
  }

  for (const [asWho, whom] of [
    ["tess", "the intake's lead"],
    ["zach", "an admin"],
  ]) {
    test(`${whom}: the panel lists what is missing with Go to it, and Mark as ready is off until it is done and saved`, async () => {
      const { data, renderer } = await mount(asWho);
      try {
        assert.deepEqual(requests, [`POST /api/courses/runs/${SPRING}/weeks/w01/lock`], "nothing but the lock is asked as the page opens");
        const missing = missingOf(data.stored.blocks);
        assert.ok(missing.length > 0, "the fixture's week lacks something");
        const text = renderer.text();
        assert.ok(text.includes(READY_WORDS.beforeReady));
        assert.ok(text.includes(READY_WORDS.things(missing.length)));
        for (const thing of missing) assert.ok(text.includes(thing.words), thing.words);
        const mark = buttonSaying(renderer, READY_WORDS.markAsReady);
        assert.equal(mark.props.disabled, true, "off while anything is missing");
        assert.ok(text.includes(READY_WORDS.missingLine(missing.length)));
        // Go to it: that block chosen.
        await press(renderer, renderer.elements().filter((el) => el.type === "button" && textOf(el.children).includes(`"${READY_WORDS.goToIt}"`))[0]);
        assert.ok(chosen(renderer, missing[0].blockId), "Go to it chose the block");
      } finally {
        stopTimers();
      }

      // The same week with nothing missing.
      world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()) });
      const done = await mount(asWho);
      try {
        assert.ok(!done.renderer.text().includes(READY_WORDS.beforeReady), "nothing listed when nothing is missing");
        assert.equal(buttonSaying(done.renderer, READY_WORDS.markAsReady).props.disabled, false, "on once nothing is missing and all is saved");
        await typeTitle(done.renderer, "A week typed again");
        assert.equal(buttonSaying(done.renderer, READY_WORDS.markAsReady).props.disabled, true, "off while something is typed");
        assert.ok(done.renderer.text().includes(READY_WORDS.saveFirst));
        await typeTitle(done.renderer, WEEK_TITLE);
        assert.equal(buttonSaying(done.renderer, READY_WORDS.markAsReady).props.disabled, false, "on again once typed back");

        await press(done.renderer, buttonSaying(done.renderer, READY_WORDS.markAsReady));
        assert.ok(requests.includes(`PUT /api/courses/runs/${SPRING}/weeks/w01/ready`));
        assert.equal(world.db.read(W1).ready, true, "marked through the route");
        assert.equal(world.db.read(W1).published, true, "and published with it");
        assert.ok(done.renderer.text().includes("Ready"), "the top bar says it at once");
        const back = buttonSaying(done.renderer, NOT_READY);
        assert.ok(back, "a ready week reads Not ready");
        await press(done.renderer, back);
        assert.equal(world.db.read(W1).ready, false, "Not ready takes it back");
        assert.equal(world.db.read(W1).published, true, "and leaves Published as it is");
        assert.ok(buttonSaying(done.renderer, READY_WORDS.markAsReady));
      } finally {
        stopTimers();
      }
    });
  }

  test("an empty week: Mark as ready off with its own line, the owner shown and not offered", async () => {
    world.db.poke(W1, { blocks: [] });
    const { renderer } = await mount("tess");
    try {
      assert.equal(buttonSaying(renderer, READY_WORDS.markAsReady).props.disabled, true);
      assert.ok(renderer.text().includes(READY_WORDS.addSomething));
      assert.ok(renderer.text().includes(READY_WORDS.ownerOnceSaved));
      assert.ok(!renderer.elements().some((el) => el.props?.id === "week-owner-w01"), "no owner to choose until the week has a page");
    } finally {
      stopTimers();
    }
  });

  test("a mark the route refuses (the week emptied since the page opened) is said in the route's own words", async () => {
    world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()) });
    const { renderer } = await mount("tess");
    try {
      world.db.poke(W1, { blocks: [] });
      await press(renderer, buttonSaying(renderer, READY_WORDS.markAsReady));
      const alert = renderer.elements().find((el) => el.props?.role === "alert");
      assert.ok(alert && textOf(alert.children).includes("Week 1 has nothing in it yet."), textOf(alert?.children));
      assert.notEqual(world.db.read(W1).ready, true);
    } finally {
      stopTimers();
    }
  });

  test("Not ready on a week people have work in asks first, with how many at least and never who; with nobody's work in it, it goes ahead", async () => {
    world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()), published: true, ready: true });
    world.db.seed(`courseProgress/${SPRING}__mo__src-s1`, { runId: SPRING, uid: "mo", weekNumber: 1, itemKind: "material", itemId: "src-s1", completed: true, completedAt: NOW });
    const { data, renderer } = await mount("tess");
    try {
      assert.equal(peopleWithWorkOf(data.counts), 1);
      await press(renderer, buttonSaying(renderer, NOT_READY));
      const dialog = renderer.elements().find((el) => el.props?.role === "dialog");
      assert.ok(dialog, "asked first");
      const said = renderer.text();
      for (const words of [READY_WORDS.notReadyTitle(1), READY_WORDS.notReadyPeople(1, 1), READY_WORDS.notReadyShut]) assert.ok(said.includes(words), words);
      assert.ok(!said.includes("Mo"), "nobody named");
      assert.ok(!requests.some((line) => line.endsWith("/ready")), "nothing sent before the answer");
      await press(renderer, buttonSaying(renderer, READY_WORDS.keepReady));
      assert.equal(world.db.read(W1).ready, true, "kept");
      await press(renderer, buttonSaying(renderer, NOT_READY));
      await press(renderer, buttonSaying(renderer, READY_WORDS.notReadyConfirm));
      assert.equal(world.db.read(W1).ready, false, "taken back once the person says so");
    } finally {
      stopTimers();
    }
  });

  test("the owner is chosen through its route, the answer told to the page, nothing read again", async () => {
    const { renderer } = await mount("tess");
    try {
      assert.ok(renderer.text().includes(READY_WORDS.weeksSettings));
      // CHANGED ON PURPOSE: when the week opens is drawn now, asked of the one function for it (the week is not marked ready).
      assert.ok(renderer.text().includes(READY_WORDS.opens));
      assert.ok(renderer.text().includes(OPENS_LINE.notReady));
      const select = renderer.elements().find((el) => el.props?.id === "week-owner-w01" && typeof el.props.onChange === "function");
      assert.equal(select.props.value, "tess", "the lead owns a week nobody was chosen for");
      await select.props.onChange({ target: { value: "tess" } });
      await renderer.settle();
      assert.ok(requests.includes(`PUT /api/courses/runs/${SPRING}/weeks/w01/owner`));
      assert.equal(browser.refreshed, 0, "the page is not read again");
      assert.equal(world.db.read(W1).ownerUid ?? null, null, "the lead, stored as nobody chosen");
    } finally {
      stopTimers();
    }
  });

  test("Copy as Markdown copies the week as typed, which the paste's reader reads back; nothing is sent", async () => {
    world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: "17:30" });
    const { data, renderer } = await mount("tess");
    try {
      assert.equal(data.dayBeforeTime, "17:30", "the course's day-before time, as the paste's copy uses it");
      await typeTitle(renderer, "A title typed and not saved");
      const asked = requests.length;
      await press(renderer, buttonNamed(renderer, READY_WORDS.menuLabel(1)));
      await press(renderer, buttonSaying(renderer, READY_WORDS.copyAsMarkdown));
      assert.equal(copied.length, 1);
      const expected = weekToMarkdown({ weekNumber: 1, title: "A title typed and not saved", blocks: data.stored.blocks }, { dayBeforeTime: "17:30" });
      assert.equal(copied[0], expected, "the week as typed, written by the paste's own writer");
      let n = 0;
      const read = readPastedWeek({ markdown: copied[0], weekNumber: 1, stored: data.stored.blocks, dayBeforeTime: "17:30", mint: (prefix) => `${prefix}-copy${(n += 1)}` });
      assert.deepEqual(read.problems ?? [], []);
      assert.equal(weekToMarkdown({ weekNumber: 1, title: "A title typed and not saved", blocks: read.blocks }, { dayBeforeTime: "17:30" }), copied[0], "read back, it writes the same");
      assert.ok(renderer.text().includes(READY_WORDS.copied));
      assert.equal(requests.length, asked, "nothing asked of the site");
    } finally {
      stopTimers();
    }
  });

  test("History goes straight to the week's history with nothing typed, and after the page's question with something typed", async () => {
    const { data, renderer } = await mount("tess");
    const href = `${data.weeksHref}/w01/history`;
    try {
      await press(renderer, buttonNamed(renderer, READY_WORDS.menuLabel(1)));
      await press(renderer, buttonSaying(renderer, HISTORY_PAGE.title));
      assert.deepEqual(browser.pushed, [href]);
      await typeTitle(renderer, "Something typed");
      await press(renderer, buttonNamed(renderer, READY_WORDS.menuLabel(1)));
      await press(renderer, buttonSaying(renderer, HISTORY_PAGE.title));
      assert.ok(renderer.text().includes(EDITOR_WORDS.leaveTitle), "asked first");
      assert.deepEqual(browser.replaced, []);
      await press(renderer, buttonSaying(renderer, EDITOR_WORDS.leaveWithout));
      assert.deepEqual(browser.replaced, [href], "and taken there in the editor's own place on the history");
    } finally {
      stopTimers();
    }
  });

  test("after a Save of a published week, the offer to tell people, and the Weeks tab's dialog only when pressed; none after a Save of a week nobody reads", async () => {
    // Published AND marked ready: on a course that takes its own applications, only a ready week is open to the people with a place.
    world.db.poke(W1, { published: true, ready: true });
    const { renderer } = await mount("tess");
    try {
      await typeTitle(renderer, "A title for people who read it");
      await press(renderer, buttonSaying(renderer, EDITOR_WORDS.save));
      assert.equal(world.db.read(W1).title, "A title for people who read it");
      assert.ok(renderer.text().includes(TELL_PAGE.titleAfterSave), "Saved. Tell people about it?");
      assert.ok(!requests.some((line) => line.includes("/tell")), "no dialog opens by itself");
      // Typing again: the offer about that Save no longer holds; typed back to what was saved, it does again.
      await typeTitle(renderer, "Typed again after the Save");
      assert.ok(!renderer.text().includes(TELL_PAGE.titleAfterSave), "the offer is gone once something is typed");
      assert.ok(!buttonSaying(renderer, TELL_PAGE.tellFromHistory));
      await typeTitle(renderer, "A title for people who read it");
      await press(renderer, buttonSaying(renderer, TELL_PAGE.tellFromHistory));
      const read = requests.find((line) => line.startsWith(`GET /api/courses/runs/${SPRING}/weeks/w01/tell?save=`));
      assert.ok(read, "the dialog reads who could be told");
      assert.ok(!requests.some((line) => line.startsWith("POST ") && line.includes("/tell")), "nothing is sent until somebody is chosen");
      assert.ok(renderer.text().includes(TELL_PAGE.whoToTell) || renderer.text().includes(TELL_PAGE.reading), "the Weeks tab's own dialog is drawn");
    } finally {
      stopTimers();
    }

    // CHANGED ON PURPOSE: published and NOT marked ready is shut to everybody with a place (the one function), so the
    // offer is not made at all, and nothing is asked of the tell route. (It used to be offered, and its dialog then
    // said the route's sentence, TELL_REFUSAL.notReady, that there was nobody to tell.)
    world.db.poke(W1, { published: true, ready: false });
    const shut = await mount("tess");
    const before = requests.length;
    try {
      await typeTitle(shut.renderer, "A title for a week not marked ready");
      await press(shut.renderer, buttonSaying(shut.renderer, EDITOR_WORDS.save));
      assert.equal(world.db.read(W1).title, "A title for a week not marked ready");
      assert.ok(!shut.renderer.text().includes(TELL_PAGE.titleAfterSave), "not offered for a week nobody with a place can open");
      assert.ok(!buttonSaying(shut.renderer, TELL_PAGE.tellFromHistory));
      assert.ok(!shut.renderer.text().includes(TELL_REFUSAL.notReady));
      assert.ok(!requests.slice(before).some((line) => line.includes("/tell")), "nothing asked of the tell route");
    } finally {
      stopTimers();
    }

    world.db.poke(W1, { published: false });
    const draft = await mount("tess");
    try {
      await typeTitle(draft.renderer, "A title nobody reads yet");
      await press(draft.renderer, buttonSaying(draft.renderer, EDITOR_WORDS.save));
      assert.equal(world.db.read(W1).title, "A title nobody reads yet");
      assert.ok(!draft.renderer.text().includes(TELL_PAGE.titleAfterSave), "nothing offered for a week nobody reads");
      assert.ok(!buttonSaying(draft.renderer, TELL_PAGE.tellFromHistory));
    } finally {
      stopTimers();
    }
  });
});

describe("4. telling and refusals, alone", () => {
  const saved = (live, saveId = "save-one") => ({ kind: "outcome", outcome: { kind: "saved", answer: {}, summary: "", remintedLine: null, timesWritten: [], saveId, live } });
  // CHANGED ON PURPOSE: the offer also asks where the week stands now (the page's facts), by the one function.
  const OPEN = { published: true, ready: true };
  test("the offer is the newest save of a week its people can open, while nothing is typed since", () => {
    assert.equal(tellableSaveOf(saved(true), false, OPEN), "save-one");
    assert.equal(tellableSaveOf(saved(true), true, OPEN), null, "typed since");
    assert.equal(tellableSaveOf(saved(false), false, { published: false, ready: false }), null, "a week nobody reads");
    assert.equal(tellableSaveOf(saved(true), false, { published: true, ready: false }), null, "a published week not marked ready, which nobody with a place can open");
    // A Save of a draft, then Mark as ready (which publishes it): the week opens to them now, and nobody could have seen that Save.
    assert.equal(tellableSaveOf(saved(false), false, OPEN), null, "a Save of a draft, offered nothing even once the week is marked ready");
    assert.equal(tellableSaveOf({ kind: "problems", problems: ["Part 2 has no title."] }, false, OPEN), null);
    assert.equal(tellableSaveOf(null, false, OPEN), null);
  });
  test("the page's own sentence only for the gate's bare code; any other refusal of who is asking in the route's words", () => {
    assert.equal(GATE_REFUSAL, "Forbidden");
    const gate = readFileSync(join(SRC, "lib", "courses", "weekEdit", "gate.ts"), "utf8");
    assert.match(gate, /status: 403, error: "Forbidden"/, "the Save's gate still refuses with the bare code the notice reads");
    assert.deepEqual(noticeOf({ kind: "stopped", error: "Forbidden", signedOut: false }), { words: EDITOR_WORDS.notAllowed, lines: [], tone: "warn", reopen: false });
    const own = "A sentence of the route's own.";
    assert.deepEqual(noticeOf({ kind: "stopped", error: own, signedOut: false }), { words: own, lines: [EDITOR_WORDS.signedOut], tone: "warn", reopen: false });
  });
  test("a Save refused because a view-as session started in another tab says the route's own sentence", async () => {
    const save = R.save.PUT;
    const answer = await call("zach", save, AT, { body: {}, course: true, viewAs: true });
    assert.equal(answer.status, 403);
    const { saveOutcomeOf } = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
    assert.deepEqual(noticeOf(saveOutcomeOf(answer.status, answer.body)), { words: answer.body.error, lines: [EDITOR_WORDS.signedOut], tone: "warn", reopen: false }, "with the way on that keeps the typing");
    assert.notEqual(answer.body.error, "Forbidden");
  });
});

describe("5. the test copy of the site", () => {
  test("shown only when the copy knows it is the test copy: the test project's own id; never the live id, an empty, misspelt or unknown one", () => {
    assert.equal(isTestCopy({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: TEST_PROJECT_ID }), true);
    assert.equal(isTestCopy({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: ` ${TEST_PROJECT_ID} ` }), true);
    assert.equal(isTestCopy({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: PRODUCTION_PROJECT_ID }), false, "the live site");
    assert.equal(isTestCopy({}), false, "missing");
    assert.equal(isTestCopy({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "" }), false, "empty");
    assert.equal(isTestCopy({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "naisi-uk-dve" }), false, "misspelt");
    assert.equal(isTestCopy({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "naisi-uk-staging" }), false, "unknown");
    // The test project's id is the one the repository's project aliases name for it.
    const aliases = JSON.parse(readFileSync(join(SRC, "..", ".firebaserc"), "utf8")).projects;
    assert.equal(aliases.dev, TEST_PROJECT_ID, ".firebaserc's test alias and TEST_PROJECT_ID are changed together");
    assert.notEqual(TEST_PROJECT_ID, PRODUCTION_PROJECT_ID);
    // Nothing about a hostname is read.
    const source = readFileSync(join(SRC, "lib", "courses", "weekEditor", "testCopy.ts"), "utf8");
    assert.ok(!/\bhost|location|naisi\.uk\b/i.test(source.replace(/\/\*\*[\s\S]*?\*\//g, "")));
  });
  // CHANGED ON PURPOSE: the opens line is drawn now, on both copies, as the one function answers for the week.
  test("the line is drawn on the test copy and not on the live site, and the opens line on both", async () => {
    const kept = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    try {
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = TEST_PROJECT_ID;
      const test = await draw("tess", Page, AT);
      assert.equal(test.element.props.data.testCopy, true);
      assert.ok(test.text.includes(TEST_COPY_LINE), "drawn on the test copy");
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = PRODUCTION_PROJECT_ID;
      const live = await draw("tess", Page, AT);
      assert.equal(live.element.props.data.testCopy, false);
      assert.ok(!live.text.includes(TEST_COPY_LINE), "never on the live site");
      delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
      const unknown = await draw("tess", Page, AT);
      assert.ok(!unknown.text.includes(TEST_COPY_LINE), "nor where the copy does not know what it is");
      for (const drawn of [live, test]) {
        assert.ok(drawn.text.includes(OPENS_LINE.notReady), "a week not marked ready opens once it is");
        assert.ok(!drawn.text.includes(OPENS_LINE.ready));
      }
    } finally {
      if (kept === undefined) delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
      else process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = kept;
    }
  });
});
