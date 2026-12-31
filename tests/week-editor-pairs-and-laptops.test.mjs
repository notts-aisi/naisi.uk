/**
 * IN THE SESSION'S TWO SWITCHES: "People work in pairs this week" and "Bring a
 * laptop", stored as `pairs` and `laptop` on the block and read before its
 * words. Run with `npm test` (no emulator, no credentials).
 *
 *  1. THE FIELDS AND THE ONE READER, pure: the sanitiser keeps each switch
 *     only as `true` or `false`; `sessionSwitches` takes a block's switches
 *     when it has either and never its words then, and its words as before
 *     when it has neither; `pairsAskOf` asks nothing else, so five fixture
 *     weeks, built from the tree's two week fixtures, ask exactly as they did.
 *  2. THE MARKDOWN: a switch is a mark on In the session's own line, written
 *     only when stored, read back in any order beside the minutes and the id,
 *     at the top and in a section; one marked alone takes the other from the
 *     block's words, as the panel's first press does; a week nobody has
 *     switched writes no mark; braces meant as a switch and not one stop the
 *     paste; the same braces on
 *     any other line are words, as they were.
 *  3. THE PANEL, drawn by hand inside the editor's own panel over the page's
 *     store: the two switches under the minutes, each showing what the week
 *     does now (its words' answer included, and said so), "Bring a laptop"
 *     only while the session is in pairs, either change storing both, nothing
 *     saved by a switch; read only, nothing changes. And the line under what
 *     to do before coming is true of a list.
 *  4. THROUGH THE SAVE, as the intake's lead and as an admin, each Save first
 *     sent by the lead of the term's other intake and by a member and refused
 *     with nothing written: switched on for a week whose words say nothing of
 *     pairs, the group's pairs are taken; switched off where people are
 *     paired, the Save asks its one question with the count, and their pairs
 *     are kept.
 *  5. ONE READER OF WHETHER A WEEK IS IN PAIRS: every expression of the pairs
 *     words and every read of a `pairs` or a `laptop` in `src`, each file with
 *     what it reads and why, held both ways.
 *
 * Every word in the weeks here is made up.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import ts from "typescript";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { PAIRS_ONLY, PAIRS_WITH_LAPTOPS } from "./lib/pairsWorld.mjs";
import { COURSE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorPairsSwitches");
const { world, draw, call, courseRoute, loadTs } = w;

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const EDITOR = join("features", "courses", "weekEditor");
const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await loadTs(join(EDIT, "page.tsx"))).default;
const R = {
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  pairs: await courseRoute("groups", "[groupId]", "pairs"),
};
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const { IN_THE_SESSION_WORDS: WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "inTheSession.ts"));
const { WEEK_BLOCK_LIMITS: L } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const { weekToMarkdown } = await loadTs(join("lib", "courses", "weekBlocks", "markdownWrite.ts"));
const { readWeekMarkdown } = await loadTs(join("lib", "courses", "weekBlocks", "markdownRead.ts"));
const { readPastedWeek } = await loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
const M = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const P = await loadTs(join("lib", "courses", "pairs", "model.ts"));
const { noPairsThisWeekWords } = await loadTs(join("lib", "courses", "pairs", "words.ts"));

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const IDS = { runId: SPRING, weekId: "w01", weekNumber: 1 };
const NONE = { ticks: 0, answers: 0, sent: 0 };
const p = (text) => ({ type: "p", runs: [{ text }] });
const allOf = (blocks) => blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]);

/** Made-up words for In the session, saying nothing of pairs or laptops. */
const QUIET = { body: [p("We sort made-up cards into piles.")], beforeYouCome: [p("Before you come, read the made-up page.")] };
/** Made-up words that pair people and name a laptop. */
const PAIRED = { body: [p("We sort made-up cards.")], beforeYouCome: [p("Before you come, note that you will work in pairs, so bring a laptop if you can.")] };
const sessionBlock = (over = {}) => ({ id: "is-sw0000001", type: "inTheSession", ...QUIET, ...over });

/** The editor's world: Autumn as the Weeks tab's suites have it, and Spring 2027 beside it, its week 1 the made-up week with In the session at its top. */
function seed(weekOver = {}) {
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
  docs[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), ...weekOver };
  return docs;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(seed());
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
/** The stored week's In the session (the made-up week has one, at its top). */
const storedSession = () => allOf(world.db.read(W1).blocks).find((block) => block.type === "inTheSession");

// ---------------------------------------------------------------------------
// 1. The fields and the one reader
// ---------------------------------------------------------------------------

/** How a week asked for pairs before the switches: its words alone (the reader as it stood, written out here to compare). */
function asBefore(blocks) {
  for (const block of allOf(blocks)) {
    if (block.type !== "inTheSession") continue;
    const text = block.beforeYouCome.flatMap((para) => (para.runs ?? para.items?.flatMap((item) => item.runs ?? []) ?? []).map((run) => run.text)).join(" ");
    if (/\bpair(?:s|ed|ing)?\b/i.test(text)) return { blockId: block.id, laptops: /\blaptops?\b/i.test(text) };
  }
  return null;
}

describe("1. the fields and the one reader", () => {
  test("the sanitiser keeps each switch only as true or false, and a block with neither keeps no key", () => {
    const read = (over) => M.sanitizeWeekBlocks([sessionBlock(over)])[0];
    assert.deepEqual(read({}), sessionBlock());
    assert.equal("pairs" in read({}) || "laptop" in read({}), false);
    assert.deepEqual(read({ pairs: true, laptop: false }), sessionBlock({ pairs: true, laptop: false }));
    assert.deepEqual(read({ pairs: false, laptop: true }), sessionBlock({ pairs: false, laptop: true }));
    for (const odd of ["yes", 1, 0, null, "true", {}, []]) {
      const kept = read({ pairs: odd, laptop: odd });
      assert.equal("pairs" in kept || "laptop" in kept, false, JSON.stringify(odd));
    }
    assert.deepEqual(read({ pairs: true }), sessionBlock({ pairs: true }), "one switch alone is kept alone");
    assert.deepEqual(M.weekBlocksProblems([sessionBlock({ pairs: true, laptop: true })]), [], "the check asks nothing of them");
  });

  test("a block with neither is decided by its words, exactly as before; with either, by its switches alone", () => {
    const S = P.sessionSwitches;
    assert.deepEqual(S(sessionBlock()), { pairs: false, laptop: false, switched: false });
    assert.deepEqual(S(sessionBlock(PAIRED)), { pairs: true, laptop: true, switched: false });
    assert.deepEqual(S(sessionBlock({ beforeYouCome: PAIRS_ONLY })), { pairs: true, laptop: false, switched: false });
    assert.deepEqual(S(sessionBlock({ pairs: true })), { pairs: true, laptop: false, switched: true }, "words that say nothing: the switch decides");
    assert.deepEqual(S(sessionBlock({ ...PAIRED, pairs: false })), { pairs: false, laptop: false, switched: true }, "words that pair people: never read once switched");
    assert.deepEqual(S(sessionBlock({ ...PAIRED, laptop: false })), { pairs: false, laptop: false, switched: true }, "a missing switch is off; the words are not read for it");
    assert.deepEqual(S(sessionBlock({ pairs: false, laptop: true })), { pairs: false, laptop: true, switched: true }, "the laptop switch kept while pairs are off");
  });

  test("pairsAskOf: pairs on asks for pairs, with laptops when that is on too; pairs off asks nothing, whatever the words", () => {
    const ask = (over) => P.pairsAskOf([sessionBlock(over)]);
    assert.deepEqual(ask({ pairs: true, laptop: false }), { blockId: "is-sw0000001", laptops: false });
    assert.deepEqual(ask({ pairs: true, laptop: true }), { blockId: "is-sw0000001", laptops: true });
    assert.deepEqual(ask({ ...PAIRED, pairs: true, laptop: false }), { blockId: "is-sw0000001", laptops: false }, "the words name a laptop; the switch says none");
    assert.equal(ask({ ...PAIRED, pairs: false, laptop: true }), null, "a laptop is asked only of a session in pairs");
    assert.equal(ask({ laptop: true }), null);
    assert.equal(ask({ pairs: false }), null);
    assert.deepEqual(ask(PAIRED), { blockId: "is-sw0000001", laptops: true }, "no switch: the words, as before");
    // The first In the session that asks, in page order: one switched off is passed over for the next.
    const two = [sessionBlock({ ...PAIRED, pairs: false, laptop: false }), { ...sessionBlock(PAIRED), id: "is-sw0000002" }];
    assert.deepEqual(P.pairsAskOf(two), { blockId: "is-sw0000002", laptops: true });
    const inSection = [{ ...sectionedWeekBlocks()[1], blocks: [sessionBlock({ pairs: true, laptop: true })] }];
    assert.equal(inSection[0].type, "part");
    assert.deepEqual(P.pairsAskOf(inSection), { blockId: "is-sw0000001", laptops: true }, "inside a section too");
  });

  test("five fixture weeks ask exactly as before: no stored block has a switch, and the words decide", () => {
    const weeks = [
      ["the made-up week", syntheticWeekBlocks()],
      ["the week in sections", sectionedWeekBlocks()],
      ["the made-up week, paired", syntheticWeekBlocks().map((b) => (b.type === "inTheSession" ? { ...b, beforeYouCome: PAIRS_ONLY } : b))],
      ["the made-up week, paired with laptops", syntheticWeekBlocks().map((b) => (b.type === "inTheSession" ? { ...b, beforeYouCome: PAIRS_WITH_LAPTOPS } : b))],
      ["the made-up week, paired, in a section", [{ ...sectionedWeekBlocks()[1], blocks: [sessionBlock({ beforeYouCome: PAIRS_WITH_LAPTOPS })] }]],
    ];
    let asked = 0;
    for (const [name, blocks] of weeks) {
      for (const block of allOf(blocks)) if (block.type === "inTheSession") assert.equal(P.sessionSwitches(block).switched, false, name);
      assert.deepEqual(P.pairsAskOf(blocks), asBefore(blocks), name);
      if (asBefore(blocks)) asked += 1;
      // Switched to what the words already say, the week asks the same.
      const same = blocks.map((b) => (b.type === "inTheSession" ? { ...b, pairs: P.sessionSwitches(b).pairs, laptop: P.sessionSwitches(b).laptop } : b));
      assert.deepEqual(P.pairsAskOf(same), asBefore(blocks), `${name}, switched as its words say`);
    }
    assert.ok(asked >= 3, "some of them ask for pairs");
  });
});

// ---------------------------------------------------------------------------
// 2. The Markdown
// ---------------------------------------------------------------------------

/** A week of one In the session block at its top, or in a section. */
function weekWith(block, inSection = false) {
  const base = sectionedWeekBlocks();
  if (!inSection) return [block, ...base];
  return base.map((b, i) => (b.type === "part" && i === base.findIndex((x) => x.type === "part") ? { ...b, blocks: [block, ...b.blocks] } : b));
}
const markdownOf = (blocks) => weekToMarkdown({ weekNumber: 1, title: "Made-up cards", blocks });
const SWITCH_MARK = /\{(?:in pairs|not in pairs|laptops|no laptops)\}/;

describe("2. the Markdown", () => {
  test("a week nobody has switched writes no mark, and reads back the same, byte for byte", () => {
    for (const blocks of [syntheticWeekBlocks(), sectionedWeekBlocks(), weekWith(sessionBlock(PAIRED)), weekWith(sessionBlock({ ...PAIRED, minutes: 13 }), true)]) {
      const markdown = markdownOf(blocks);
      assert.doesNotMatch(markdown, SWITCH_MARK);
      const read = readWeekMarkdown(markdown);
      assert.deepEqual(read.problems, []);
      for (const block of allOf(read.blocks)) if (block.type === "inTheSession") assert.equal("pairs" in block || "laptop" in block, false);
      assert.equal(markdownOf(read.blocks), markdown);
    }
  });

  test("each switch stored is written as its mark on In the session's line, before its minutes and id, and read back: at the top and in a section", () => {
    // Every shape the panel makes: it stores both switches, always.
    const cases = [
      [{ pairs: true, laptop: true }, " {in pairs} {laptops}"],
      [{ pairs: true, laptop: false }, " {in pairs} {no laptops}"],
      [{ pairs: false, laptop: true }, " {not in pairs} {laptops}"],
      [{ pairs: false, laptop: false }, " {not in pairs} {no laptops}"],
    ];
    for (const inSection of [false, true]) {
      for (const [switches, marks] of cases) {
        const block = sessionBlock({ ...QUIET, minutes: 13, ...switches });
        const markdown = markdownOf(weekWith(block, inSection));
        const line = inSection ? `**In the session**${marks} {13 min} {#is-sw0000001}` : `## In the session${marks} {13 min} {#is-sw0000001}`;
        assert.ok(markdown.includes(`${line}\n`), `${JSON.stringify(switches)}: ${markdown}`);
        const read = readWeekMarkdown(markdown);
        assert.deepEqual(read.problems, [], JSON.stringify(switches));
        const back = allOf(read.blocks).find((b) => b.type === "inTheSession");
        assert.deepEqual(back, block, `${JSON.stringify(switches)}, ${inSection ? "in a section" : "at the top"}`);
        assert.equal(markdownOf(read.blocks), markdown, "and writes out the same again");
      }
    }
  });

  test("one switch marked alone takes the other from the block's words as they are, as the panel's first press does, and reads back the same", () => {
    // [its words, the line's one mark, both switches as they are then stored]
    const cases = [
      [PAIRED, " {laptops}", { pairs: true, laptop: true }],
      [{ beforeYouCome: PAIRS_ONLY }, " {laptops}", { pairs: true, laptop: true }],
      [{ beforeYouCome: PAIRS_ONLY }, " {no laptops}", { pairs: true, laptop: false }],
      [PAIRED, " {not in pairs}", { pairs: false, laptop: true }],
      [QUIET, " {in pairs}", { pairs: true, laptop: false }],
      [QUIET, " {laptops}", { pairs: false, laptop: true }],
      [QUIET, " {no laptops}", { pairs: false, laptop: false }],
    ];
    for (const inSection of [false, true]) {
      for (const [words, mark, both] of cases) {
        const name = `${JSON.stringify(words.beforeYouCome)}${mark}, ${inSection ? "in a section" : "at the top"}`;
        const unswitched = sessionBlock({ ...words, minutes: 13 });
        const plain = markdownOf(weekWith(unswitched, inSection));
        const id = " {13 min} {#is-sw0000001}";
        const head = inSection ? "**In the session**" : "## In the session";
        const markdown = plain.replace(`${head}${id}`, `${head}${mark}${id}`);
        assert.notEqual(markdown, plain, name);
        const read = readWeekMarkdown(markdown);
        assert.deepEqual(read.problems, [], name);
        const back = allOf(read.blocks).find((b) => b.type === "inTheSession");
        assert.deepEqual(back, { ...unswitched, ...both }, name);
        // The same as the panel's press of that one switch on the same block, which stores both.
        const change = mark.includes("pairs") ? { pairs: both.pairs } : { laptop: both.laptop };
        assert.deepEqual(back, P.withSwitchesSet(unswitched, change), name);
        // Written out, it carries both marks, and reads back the same again.
        assert.equal(markdownOf(read.blocks), markdownOf(weekWith(back, inSection)), name);
        assert.deepEqual(allOf(readWeekMarkdown(markdownOf(read.blocks)).blocks).find((b) => b.type === "inTheSession"), back, name);
      }
    }
    // A week whose words pair people, given "{laptops}" alone, still asks for pairs, now with laptops.
    const paired = markdownOf(weekWith(sessionBlock({ beforeYouCome: PAIRS_ONLY }))).replace("## In the session {#is-sw0000001}", "## In the session {laptops} {#is-sw0000001}");
    assert.deepEqual(P.pairsAskOf(readWeekMarkdown(paired).blocks), { blockId: "is-sw0000001", laptops: true });
  });

  test("the marks are read in any order beside the minutes and the id, and the paste of the Weeks tab stores them", () => {
    const base = markdownOf(weekWith(sessionBlock({ minutes: 13 })));
    for (const line of [
      "## In the session {13 min} {laptops} {#is-sw0000001} {in pairs}",
      "## In the session {#is-sw0000001} {in pairs} {13 min} {laptops}",
      "## In the session {laptops} {in pairs} {13 min} {#is-sw0000001}",
    ]) {
      const markdown = base.replace("## In the session {13 min} {#is-sw0000001}", line);
      assert.notEqual(markdown, base);
      const pasted = readPastedWeek({ markdown, weekNumber: 1, stored: weekWith(sessionBlock({ minutes: 13 })), dayBeforeTime: null });
      assert.deepEqual(pasted.problems, [], line);
      const back = allOf(pasted.blocks).find((b) => b.type === "inTheSession");
      assert.deepEqual([back.pairs, back.laptop, back.minutes, back.id], [true, true, 13, "is-sw0000001"], line);
    }
  });

  test("braces on In the session's line meant as a switch and not one, or a switch said twice, stop the paste with the words it takes", () => {
    const base = markdownOf(weekWith(sessionBlock()));
    for (const slip of ["{pairs}", "{In pairs}", "{laptop}", "{no laptop}"]) {
      const markdown = base.replace("## In the session {#is-sw0000001}", `## In the session ${slip} {#is-sw0000001}`);
      assert.notEqual(markdown, base);
      const read = readWeekMarkdown(markdown);
      assert.equal(read.problems.length, 1, `${slip}: ${JSON.stringify(read.problems)}`);
      assert.match(read.problems[0], /which reads as one of In the session’s switches and isn’t one: its line takes “\{in pairs\}” or “\{not in pairs\}”, and “\{laptops\}” or “\{no laptops\}”, each once\.$/, slip);
    }
    // A switch said twice is said so: both ways, or the same way again.
    for (const [slip, words] of [
      ["{in pairs} {not in pairs}", "has both “{in pairs}” and “{not in pairs}”: its line takes one of them, once."],
      ["{not in pairs} {in pairs}", "has both “{in pairs}” and “{not in pairs}”: its line takes one of them, once."],
      ["{no laptops} {laptops}", "has both “{laptops}” and “{no laptops}”: its line takes one of them, once."],
      ["{laptops} {laptops}", "has “{laptops}” twice: its line takes it once."],
      ["{in pairs} {laptops} {in pairs}", "has “{in pairs}” twice: its line takes it once."],
    ]) {
      const read = readWeekMarkdown(base.replace("## In the session {#is-sw0000001}", `## In the session ${slip} {#is-sw0000001}`));
      assert.equal(read.problems.length, 1, `${slip}: ${JSON.stringify(read.problems)}`);
      assert.ok(read.problems[0].startsWith("The line “In the session {") && read.problems[0].endsWith(`” ${words}`), `${slip}: ${read.problems[0]}`);
    }
    // In a section too.
    const sectioned = markdownOf(weekWith(sessionBlock(), true));
    const slipped = sectioned.replace("**In the session** {#is-sw0000001}", "**In the session** {pairs} {#is-sw0000001}");
    assert.notEqual(slipped, sectioned);
    assert.equal(readWeekMarkdown(slipped).problems.length, 1);
  });

  test("Copy as Markdown escapes braces at the end of a week's words that would read as a switch, so a contrived line copies out and reads back as itself", () => {
    const text = (id, heading, words) => ({ id, type: "text", role: "section", heading, time: "", body: [p(words)] });
    const contrived = [
      text("tx-sw0000001", "In the session {in pairs}", "In the session {laptop}"),
      text("tx-sw0000002", "In the session {pairs}", "In the session: {no laptops}"),
      text("tx-sw0000003", "Made-up notes {laptops}", "We work {in pairs} {quietly}"),
    ];
    const blocks = [...contrived, ...sectionedWeekBlocks()];
    const markdown = markdownOf(blocks);
    for (const escaped of ["In the session \\{in pairs}", "In the session \\{laptop}", "In the session \\{pairs}", "In the session: \\{no laptops}", "Made-up notes \\{laptops}"]) {
      assert.ok(markdown.includes(escaped), `${escaped}: ${markdown}`);
    }
    const read = readWeekMarkdown(markdown);
    assert.deepEqual(read.problems, []);
    assert.equal(read.blocks.some((b) => b.type === "inTheSession"), false, "no In the session made of words");
    assert.deepEqual(read.blocks.slice(0, 3), contrived, "each reads back as itself");
    assert.equal(markdownOf(read.blocks), markdown);
    // Without the escape, the first would come back In the session in pairs, and the second would stop the paste.
    const unescaped = readWeekMarkdown(markdown.replaceAll("\\{", "{"));
    assert.ok(unescaped.blocks.some((b) => b.type === "inTheSession") || unescaped.problems.length > 0);
  });

  test("the same braces on any other line are words, as they were; other braces leave In the session's line a heading of words, as they did", () => {
    const base = markdownOf(weekWith(sessionBlock()));
    const heading = readWeekMarkdown(`${base}\n## Made-up notes {in pairs}\n\nSome made-up words.\n`);
    assert.deepEqual(heading.problems, []);
    assert.ok(heading.blocks.some((b) => b.type === "text" && b.heading === "Made-up notes {in pairs}"), "a heading keeps them as words");
    const other = readWeekMarkdown(base.replace("## In the session {#is-sw0000001}", "## In the session {quietly} {#is-sw0000001}"));
    assert.equal(other.blocks.some((b) => b.type === "inTheSession"), false, "not In the session, as before");
    assert.ok(other.blocks.some((b) => b.type === "text" && b.heading === "In the session {quietly}"));
  });
});

// ---------------------------------------------------------------------------
// 3. The panel, drawn by hand inside the editor's own panel, over the page's store
// ---------------------------------------------------------------------------

const HAND = "__weekEditorPairsSwitchesHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
globalThis.__weekEditorPairsSwitchesBrowser = { h };
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorPairsSwitchesBrowser.h('a', { href, ...rest }, children); }"],
    ["next/navigation", "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} }; }\nexport function usePathname() { return '/edit'; }"],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
    // Words with marks: the slot's own editor brings a React of its own, so one box (nothing here types in it).
    ["../ProseSlot", "export default function ProseSlot(p) { return globalThis.__weekEditorPairsSwitchesBrowser.h('textarea', { 'aria-label': p.label, value: JSON.stringify(p.value), readOnly: p.readOnly, onChange() {} }); }"],
    // The kit list's drag: a package with React of its own (no panel drawn here orders anything).
    [
      "./EditorListDrag",
      "export default function EditorListDrag(p) { return p.children; }\nexport function useListRow() { return { setNodeRef() {}, handleRef() {}, handleProps: {}, style: undefined, dragging: false }; }",
    ],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const HandPanel = (await hand.loadTs(join(EDITOR, "Panel.tsx"))).default;

const live = { state: null, dispatch: null };

/** The editor's panel with In the session chosen, over the page's own store, as the page draws it. */
function Editor({ data, readOnly }) {
  const hooks = globalThis[HAND];
  const [state, dispatch] = hooks.useReducer(store.editorReducer, null, () => ({
    ...store.openEditor(data.stored),
    selected: allOf(data.stored.blocks).find((block) => block.type === "inTheSession").id,
  }));
  live.state = state;
  live.dispatch = dispatch;
  return h(HandPanel, {
    blocks: state.blocks,
    stored: state.stored.blocks,
    selected: state.selected,
    setBlock: (id, next) => dispatch({ type: "setBlock", id, next }),
    replaceBlocks: (next, select) => dispatch({ type: "replaceBlocks", blocks: next, select }),
    select: (id) => dispatch({ type: "select", id }),
    readOnly,
    countsOf: (id) => data.counts[id] ?? NONE,
    readings: state.readings,
    chooseReading: (id, choice) => dispatch({ type: "chooseReading", id, choice }),
    ids: IDS,
    limits: L,
    tools: {},
  });
}

async function dataFor(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return page.element.props.data;
}

/** The panel as `who` opens week 1, In the session's words first set to `words` (a typing, not a Save). */
async function panel(who, { words = null, readOnly = false } = {}) {
  live.state = null;
  const r = makeHandRenderer(HAND);
  await r.mount(h(Editor, { data: await dataFor(who), readOnly }));
  if (words) {
    const id = live.state.selected;
    live.dispatch({ type: "setBlock", id, next: { ...chosen(), ...words } });
    await r.settle();
  }
  return r;
}
const chosen = () => allOf(live.state.blocks).find((block) => block.id === live.state.selected);
const wordsIn = (node) => (typeof node === "string" ? node : (node.children ?? []).map(wordsIn).join(" ").replace(/\s+/g, " ").trim());
const inside = (node) => (typeof node === "string" ? [] : [node, ...(node.children ?? []).flatMap(inside)]);
/** The kit's Switch whose label starts with `words`: its tick box, or null when it is not drawn. */
function switchNamed(r, words) {
  const labels = r.elements().filter((el) => el.type === "label" && wordsIn(el).startsWith(words));
  assert.ok(labels.length <= 1, `at most one ${words}`);
  return labels.length === 0 ? null : inside(labels[0]).find((el) => el.type === "input" && el.props.type === "checkbox");
}
async function press(r, box) {
  box.props.onChange({ target: { checked: !box.props.checked } });
  await r.settle();
}
const switchesOf = (block) => [block.pairs, block.laptop];

describe("3. the panel", () => {
  test("words that say nothing of pairs: the pairs switch off, no laptop switch, and the line that the words decide; switched on, both are stored and the laptop switch is offered", async () => {
    const r = await panel("tess");
    const text = r.text();
    assert.ok(text.indexOf(WORDS.pairs) > text.indexOf(WORDS.minutes), "under the minutes");
    assert.ok(text.includes(WORDS.pairsHint));
    assert.ok(text.includes(WORDS.byWords));
    const pairs = switchNamed(r, WORDS.pairs);
    assert.equal(pairs.props.checked, false);
    assert.equal(switchNamed(r, WORDS.laptop), null, "a laptop is asked only of a session in pairs");
    await press(r, pairs);
    assert.deepEqual(switchesOf(chosen()), [true, false], "both stored, so the words no longer decide");
    assert.equal(switchNamed(r, WORDS.pairs).props.checked, true);
    assert.equal(r.text().includes(WORDS.byWords), false);
    const laptop = switchNamed(r, WORDS.laptop);
    assert.equal(laptop.props.checked, false);
    assert.ok(r.text().includes(WORDS.laptopHint));
    await press(r, laptop);
    assert.deepEqual(switchesOf(chosen()), [true, true]);
    assert.deepEqual(P.pairsAskOf(live.state.blocks), { blockId: chosen().id, laptops: true });
  });

  test("words that pair people and name a laptop: both shown on, as the week does now; off keeps the laptop switch where it was, for on again", async () => {
    const r = await panel("zach", { words: PAIRED });
    assert.deepEqual([switchNamed(r, WORDS.pairs).props.checked, switchNamed(r, WORDS.laptop).props.checked], [true, true]);
    assert.ok(r.text().includes(WORDS.byWords), "said to be the words' answer");
    await press(r, switchNamed(r, WORDS.pairs));
    assert.deepEqual(switchesOf(chosen()), [false, true]);
    assert.equal(switchNamed(r, WORDS.laptop), null);
    assert.equal(P.pairsAskOf(live.state.blocks), null, "the words still pair people, and nobody is asked");
    await press(r, switchNamed(r, WORDS.pairs));
    assert.deepEqual(switchesOf(chosen()), [true, true]);
    assert.equal(chosen().beforeYouCome, PAIRED.beforeYouCome, "the words are left as they are");
  });

  test("nothing is saved by a switch: the week stored is untouched until Save", async () => {
    const before = everything();
    const r = await panel("tess");
    await press(r, switchNamed(r, WORDS.pairs));
    assert.equal(live.state.unsaved, true);
    assert.equal(everything(), before);
  });

  test("read only, the switches are off to a press and show where they stand", async () => {
    const r = await panel("tess", { readOnly: true });
    const box = switchNamed(r, WORDS.pairs);
    assert.equal(box.props.disabled, true);
  });

  test("the line under what to do before coming is true of a list: the check takes a sentence that begins “Before you come”, never a list that does", () => {
    assert.equal(WORDS.beforeRule, "Start with a sentence, not a list, that begins “Before you come”.");
    const list = [{ type: "ul", items: [{ runs: [{ text: "Before you come, read the made-up page." }] }] }];
    const refused = M.weekBlocksProblems([sessionBlock({ beforeYouCome: list })]);
    assert.equal(refused.length, 1, JSON.stringify(refused));
    assert.match(refused[0], /starts with a line that begins “Before you come”/);
    assert.deepEqual(M.weekBlocksProblems([sessionBlock({ beforeYouCome: [p("Before you come, read the made-up page."), ...list] })]), [], "a sentence, then a list");
  });
});

// ---------------------------------------------------------------------------
// 4. Through the Save
// ---------------------------------------------------------------------------

const REFUSED = [
  ["nadia", "the lead of the term's other intake"],
  ["mo", "a member placed in the course's group"],
];

/** A Save of the store's week through the real route, as `who`, first refused for each caller it must refuse. */
async function saveAs(who, confirm = null) {
  const built = store.saveBodyOf(live.state, confirm);
  assert.ok(built.ok, JSON.stringify(built));
  for (const [refused, what] of REFUSED) {
    const before = everything();
    const answer = await call(refused, R.save.PUT, AT, { body: built.body, course: true });
    assert.equal(answer.status, 403, `${what}: ${JSON.stringify(answer.body)}`);
    assert.equal(everything(), before, `${what}: nothing written`);
  }
  return call(who, R.save.PUT, AT, { body: built.body, course: true });
}

/** The group's pairs for week 1, put in by an admin through the pairs route (Mo and Fern, Fern the group's facilitator, bringing a laptop when `fernLaptop`). */
const pairUp = (blockId, fernLaptop = false) =>
  call("zach", R.pairs.PUT, { groupId: SPRING_GROUP }, {
    body: { weekId: "w01", blockId, entries: [{ uid: "mo", pair: 1, laptop: false }, { uid: "fern", pair: 1, laptop: fernLaptop }] },
    course: true,
  });
const pairRecords = () => world.db.paths().filter((path) => path.startsWith("coursePairs/")).sort().map((path) => [path, world.db.read(path)]);

describe("4. through the Save", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} switches pairs on for a week whose words say nothing of them and saves: the group's pairs are taken; then off, and the Save asks first, with the count`, async () => {
      const id = storedSession().id;
      assert.deepEqual(P.sessionSwitches(storedSession()), { pairs: false, laptop: false, switched: false }, "the made-up week's words say nothing of pairs before you come");
      const refused = await pairUp(id);
      assert.equal(refused.status, 404, JSON.stringify(refused.body));
      assert.equal(refused.body.error, `${noPairsThisWeekWords(1)} Reload the page.`);

      let r = await panel(who);
      await press(r, switchNamed(r, WORDS.pairs));
      const saved = await saveAs(who);
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.deepEqual(switchesOf(storedSession()), [true, false]);
      assert.equal(world.mail.length, 0, "nobody is emailed");

      const paired = await pairUp(id);
      assert.equal(paired.status, 200, JSON.stringify(paired.body));
      const records = pairRecords();
      assert.equal(records.length, 2);

      // Off again, where two people are paired: the one question, with the count, before anything is written.
      r = await panel(who);
      await press(r, switchNamed(r, WORDS.pairs));
      assert.deepEqual(switchesOf(chosen()), [false, false]);
      const before = everything();
      const asked = await saveAs(who);
      assert.equal(asked.status, 409, JSON.stringify(asked.body));
      assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.people, row.line]), [[id, "shape", 2, "In the session, which no longer pairs people (2 people)"]]);
      assert.equal(everything(), before, "nothing written before the question is answered");
      const confirmed = await saveAs(who, asked.body.confirm);
      assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
      assert.deepEqual(switchesOf(storedSession()), [false, false]);
      assert.deepEqual(pairRecords(), records, "their pairs are kept");
      assert.equal(P.pairsAskOf(world.db.read(W1).blocks), null);
    });
  }

  test("switched on where the words already pair people asks nothing: the same block still asks", async () => {
    w.reset(seed({ blocks: syntheticWeekBlocks().map((b) => (b.type === "inTheSession" ? { ...b, beforeYouCome: PAIRS_ONLY } : b)) }));
    const id = storedSession().id;
    assert.equal((await pairUp(id)).status, 200);
    const r = await panel("tess");
    assert.equal(switchNamed(r, WORDS.pairs).props.checked, true, "the words' answer");
    await press(r, switchNamed(r, WORDS.laptop));
    assert.deepEqual(switchesOf(chosen()), [true, true]);
    const saved = await saveAs("tess");
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(P.pairsAskOf(world.db.read(W1).blocks), { blockId: id, laptops: true });
  });

  test("Bring a laptop switched off where a facilitator has noted one asks first, counting how many, keeps the notes, and on again asks nothing", async () => {
    w.reset(seed({ blocks: syntheticWeekBlocks().map((b) => (b.type === "inTheSession" ? { ...b, beforeYouCome: PAIRS_WITH_LAPTOPS } : b)) }));
    const id = storedSession().id;
    assert.deepEqual(P.pairsAskOf(world.db.read(W1).blocks), { blockId: id, laptops: true }, "the words ask for laptops");
    // Paired with nobody bringing one: switching it off takes nothing out of view, so the Save asks nothing.
    assert.equal((await pairUp(id)).status, 200);
    let r = await panel("tess");
    await press(r, switchNamed(r, WORDS.laptop));
    assert.deepEqual(switchesOf(chosen()), [true, false]);
    let saved = await saveAs("tess");
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    // On again, and Fern noted as bringing one.
    r = await panel("tess");
    await press(r, switchNamed(r, WORDS.laptop));
    assert.equal((await saveAs("tess")).status, 200);
    assert.equal((await pairUp(id, true)).status, 200);
    const records = pairRecords();
    assert.equal(records.filter(([, row]) => row.laptop === true).length, 1);

    // Off where one is noted: the one question, how many and never who, before anything is written.
    r = await panel("tess");
    await press(r, switchNamed(r, WORDS.laptop));
    assert.deepEqual(switchesOf(chosen()), [true, false]);
    const before = everything();
    const asked = await saveAs("tess");
    assert.equal(asked.status, 409, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.takesOut.map((row) => [row.blockId, row.change, row.people, row.line]), [[id, "shape", 1, "In the session, which no longer asks who is bringing a laptop (1 person)"]]);
    assert.doesNotMatch(JSON.stringify(asked.body), /fern|Fern Adler/, "never who");
    assert.equal(everything(), before, "nothing written before the question is answered");
    saved = await saveAs("tess", asked.body.confirm);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(P.pairsAskOf(world.db.read(W1).blocks), { blockId: id, laptops: false });
    assert.deepEqual(pairRecords(), records, "the notes are kept");

    // On again: nothing is taken out of view, so nothing is asked, and the same notes are asked for again.
    r = await panel("tess");
    await press(r, switchNamed(r, WORDS.laptop));
    saved = await saveAs("tess");
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(P.pairsAskOf(world.db.read(W1).blocks), { blockId: id, laptops: true });
    assert.deepEqual(pairRecords(), records);
    assert.equal(world.mail.length, 0, "nobody is emailed");
  });
});

// ---------------------------------------------------------------------------
// 5. One reader of whether a week is in pairs
// ---------------------------------------------------------------------------

/**
 * Every file in `src` that holds an expression of the pairs words (a regular
 * expression naming a pair or a laptop), with how many and why.
 */
const WORDS_EXPRESSIONS = {
  "lib/courses/pairs/model.ts": {
    count: 2,
    why: "PAIRS_WORDS and LAPTOP_WORDS: what to do before you come on a block nobody has switched, read by sessionSwitches and nothing else",
  },
  "lib/courses/weekBlocks/markdownWrite.ts": {
    count: 1,
    why: "isSessionMarkAttempt: tells braces meant as one of In the session's marks in the Markdown, and reads no words of a week",
  },
};

/**
 * Every read of a `pairs` or a `laptop` in `src` (a property, an element by
 * name, a name taken out of an object), by file, with why. The names are the
 * block's two switches, and also a group's pairs and a person's laptop, which
 * share them: each read is listed, so a new read of a block's switch outside
 * the one reader is seen and has to say why.
 */
const READS = {
  "lib/courses/pairs/model.ts": {
    reads: ["block.pairs", "block.laptop", "switches.pairs", "switches.laptop", "change.pairs", "change.laptop", "entry.laptop", "view.pairs"],
    why:
      "the one reader: sessionSwitches reads a block's switches, pairsAskOf what it answers, and withSwitchesSet the switch a panel or a paste sets; the rest is a person's entry and a group's pairs",
  },
  "lib/courses/weekBlocks/model.ts": { reads: ["raw.pairs", "raw.laptop"], why: "the sanitiser keeps each switch only as true or false, deciding nothing" },
  "lib/courses/weekBlocks/markdownWrite.ts": { reads: ["block.pairs", "block.laptop"], why: "Copy as Markdown writes each switch the block stores as its mark, deciding nothing" },
  "features/courses/weekEditor/panels/inTheSession.tsx": {
    reads: ["now.pairs", "now.laptop", "IN_THE_SESSION_WORDS.pairs", "IN_THE_SESSION_WORDS.laptop"],
    why: "the panel's switches show what sessionSwitches answers (now), and their own words",
  },
  "app/(app)/learn/pairs/[groupId]/page.tsx": { reads: ["entry.laptop"], why: "a person's stored entry on the pairs page, not a block" },
  "app/api/courses/groups/[groupId]/pairs/route.ts": { reads: ["entry.laptop", "record.laptop", "before.laptop"], why: "the pairs route's entries and records, not a block" },
  "features/courses/WeekView.tsx": { reads: ["{ pairs }"], why: "the reader's own pairs, handed by the page, not a block" },
  "features/courses/groupPage/GroupPage.tsx": { reads: ["links.pairs"], why: "the way to the group's pairs page, not a block" },
  "features/courses/pairs/PairsCard.tsx": { reads: ["view.pairs"], why: "a group's pairs view, not a block" },
  "features/courses/pairs/PairsEditor.tsx": { reads: ["now.laptop", "was.laptop"], why: "a person's entry on the pairs page as typed and as stored, not a block" },
  "features/courses/pairs/PairsList.tsx": { reads: ["view.pairs"], why: "a group's pairs view, not a block" },
  "features/courses/pairs/YourPair.tsx": { reads: ["{ pairs }"], why: "the reader's own pairs, handed in, not a block" },
  "features/courses/report/TwoPartReportForm.tsx": { reads: ["styles.pairs"], why: "the session report's stylesheet class that sets two answers side by side, not a block" },
  "features/courses/weekBlocks/BlockWeek.tsx": { reads: ["{ pairs = NO_PAIRS }", "ctx.pairs", "{ pairs }"], why: "the reader's own pairs, handed by the page, not a block" },
  "layout/appNav.ts": { reads: ["FACILITATING_ADDRESSES.pairs"], why: "the pairs page's address, not a block" },
  "lib/courses/pairs/readers.ts": { reads: ["record.laptop", "own.laptop"], why: "stored pair records, not a block; which week asks is pairsAskOf's" },
  "lib/courses/weekEdit/counts.ts": {
    reads: ["held.pairs", "row.laptop"],
    why: "pair records held by block id for the Save's question, and which of them note a laptop, not a block",
  },
  "lib/courses/weekEdit/stillShown.ts": { reads: ["held.pairs"], why: "pair records held by block id, counted where pairsAskOf stops asking, not a block" },
  "lib/firestore/coursePairs.ts": { reads: ["data.laptop"], why: "a stored pair record, not a block" },
  "lib/courses/weekEdit/startFrom.ts": {
    reads: ["held.pairs"],
    why: "pair records held by block id, from the Save's own read, among the ids people have work on that a replace gives a new id, not a block",
  },
};

const KEYS = new Set(["pairs", "laptop"]);
/** A regular expression that names a pair or a laptop: "\bpair", "pairs", "laptop"; never "impair". */
const NAMES_PAIRS = /(?:^|[^a-z]|\\b)pair|laptop/i;

/** What one file holds: its expressions of the pairs words and its reads of `pairs` and `laptop`. */
function scanOf(name, source) {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const reads = new Set();
  let words = 0;
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral && NAMES_PAIRS.test(node.text)) words += 1;
    if (ts.isNewExpression(node) && node.expression.getText() === "RegExp" && node.arguments?.some((arg) => ts.isStringLiteralLike(arg) && NAMES_PAIRS.test(arg.text))) words += 1;
    if (ts.isPropertyAccessExpression(node) && KEYS.has(node.name.text)) reads.add(node.getText().replace(/\s+/g, "").replace(/\?\./g, "."));
    if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && KEYS.has(node.argumentExpression.text)) reads.add(node.getText());
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) && KEYS.has((node.propertyName ?? node.name).getText())) reads.add(`{ ${node.getText()} }`);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { reads: [...reads].sort(), words };
}

/** Everything in `src` that does not match the registers, in words; empty when they agree both ways. */
function readerProblems(files) {
  const out = [];
  const seen = new Set();
  for (const [name, source] of files) {
    const { reads, words } = scanOf(name, source);
    if (reads.length > 0 || words > 0) seen.add(name);
    const listed = READS[name];
    if (reads.length > 0 && !listed) out.push(`${name} reads ${reads.join(", ")}: list it in READS with why (a block's switches are read by sessionSwitches alone)`);
    if (listed && JSON.stringify(reads) !== JSON.stringify([...listed.reads].sort())) out.push(`${name} reads ${reads.join(", ") || "nothing"}; READS lists ${listed.reads.join(", ")}`);
    const expressions = WORDS_EXPRESSIONS[name];
    if (words > 0 && !expressions) out.push(`${name} holds ${words} expression(s) of the pairs words: whether a week is in pairs is read in lib/courses/pairs/model.ts alone`);
    if (expressions && expressions.count !== words) out.push(`${name} holds ${words} expression(s) of the pairs words; WORDS_EXPRESSIONS says ${expressions.count}`);
  }
  for (const name of new Set([...Object.keys(READS), ...Object.keys(WORDS_EXPRESSIONS)])) if (!seen.has(name)) out.push(`${name} is listed and reads nothing of the kind`);
  return out;
}

const srcFiles = () =>
  new Map(
    [...walkSource(SRC)]
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => [relative(SRC, file).split(sep).join("/"), readFileSync(file, "utf8")]),
  );

describe("5. one reader of whether a week is in pairs", () => {
  test("every expression of the pairs words and every read of a pairs or a laptop in src is listed with why, both ways", () => {
    for (const [name, entry] of [...Object.entries(READS), ...Object.entries(WORDS_EXPRESSIONS)]) assert.ok(entry.why.length > 30, name);
    assert.deepEqual(readerProblems(srcFiles()), []);
  });

  test("its own self-test: a block's switch read outside the one reader, a second expression of the words, and a listed read that has gone, are each found", () => {
    const files = srcFiles();
    const stillShown = "lib/courses/weekEdit/stillShown.ts";
    const withRead = new Map(files).set(stillShown, `${files.get(stillShown)}\nexport const spotted = (block: { pairs?: boolean }) => block.pairs === true;\n`);
    assert.match(readerProblems(withRead).join("\n"), /stillShown\.ts reads block\.pairs, held\.pairs; READS lists held\.pairs/);
    const fresh = new Map(files).set("lib/courses/somewhereNew.ts", "export const inPairs = (text: string) => /\\bin pairs\\b/i.test(text);\n");
    assert.match(readerProblems(fresh).join("\n"), /somewhereNew\.ts holds 1 expression\(s\) of the pairs words/);
    const newRead = new Map(files).set("lib/courses/somewhereElse.ts", "export const laptopOf = (block: { laptop?: boolean }) => block.laptop;\n");
    assert.match(readerProblems(newRead).join("\n"), /somewhereElse\.ts reads block\.laptop: list it in READS/);
    const gone = new Map(files).set("layout/appNav.ts", files.get("layout/appNav.ts").replaceAll("FACILITATING_ADDRESSES.pairs", "FACILITATING_ADDRESSES['pairs' + '']"));
    assert.match(readerProblems(gone).join("\n"), /layout\/appNav\.ts is listed and reads nothing of the kind/);
  });
});
