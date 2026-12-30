/**
 * A WEEK'S LIST OF SECTIONS ON ONE LINE, AND DONE ONCE THE SESSION HAS
 * HAPPENED: ONE RULE FOR THE PERSON AND FOR STAFF.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The list of a week's sections says each section's title and ONE line: its
 * time as the section's button says it, and when it is due ("25 min · before
 * your session"). What finishes a section is said once, in the section's own
 * head, as a line of its own with a capital, for everybody who reads the week.
 *
 * Before the session somebody is due at that week, a talk's ready mark
 * ("Ready for my talk") is something to do on their own pages, as it always
 * was. Once their group's session that week has happened (`sessionHeldOf`:
 * the moment late is told against has passed, or the session had started
 * before they were told their group), a mark NOT ticked counts towards done
 * nowhere (`neededAfterSession` in `src/lib/courses/weekBlocks/progress.ts`):
 * a week whose only open item is that mark is done on the person's own
 * pages, as staff pages and the reminders have always said. A row that needed
 * nothing but that mark is left out of the count and carries no Done or Next
 * mark. A mark that WAS ticked stays counted and Done. What can be pressed,
 * staff counts and the reminders do not change.
 *
 *  0. THE LIST'S ONE LINE, and what finishes a section in its own head, for
 *     a participant, a facilitator taking part as themselves and staff with
 *     no place; a week with its own table as it always was.
 *  1. THE RULE, pure: what a row needs before and after, and whether the
 *     session has happened.
 *  2. A WEEK IN SECTIONS whose case study's mark is the only thing left:
 *     before the session not done, as today; after it done, on the week page,
 *     the programme page's card and list of weeks, Home and the progress
 *     page. With another section open, not done. The mark ticked. A section
 *     holding a pitch with something else. Staff counts and what a reminder
 *     lists: as today, before and after.
 *  3. THE SAME WEEK WITH ITS OWN THIS WEEK TABLE covering the case study, and
 *     a table row holding a pitch beside a reading.
 *  4. WHOSE SESSION DECIDES: a visit to another group's session that week
 *     (the session they go to), a facilitator taking part as themselves,
 *     somebody told their group after the session started (it still
 *     happened), and somebody with no session to date (the mark counts as
 *     today).
 *  5. THE GUARD: every file that works out a person's own done asks the rule,
 *     and asks whether the session has happened in one place.
 *
 * The world is `tests/lib/packsAndCasesWorld.mjs`: AGI Strategy in week 3,
 * Group B (Chloe, Farah, Kofi; Rahul and Sofia facilitating) meets on
 * Tuesdays at 6pm for two hours, tonight for week 3; Group C on Wednesdays
 * at 1pm. The clock is pinned. Every word in the weeks is made up.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { B, C, NOW, RUN, W3, blockWeekDoc, makePacksAndCasesWorld, packsSeed, textOf, weekBlocksFor } from "./lib/packsAndCasesWorld.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { asAboveSections, asBesideSections, sectionListHtml } from "./lib/sectionListForms.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const w = await makePacksAndCasesWorld("__doneAfterTheSession");
const progress = await w.loadTs(join("lib", "courses", "weekBlocks", "progress.ts"));
const model = await w.loadTs(join("lib", "courses", "weekWork", "model.ts"));
const readers = await w.loadTs(join("lib", "courses", "weekWork", "readers.ts"));
const rowsLib = await w.loadTs(join("lib", "courses", "weekBlocks", "thisWeekRows.ts"));
const weekEmails = await w.loadTs(join("lib", "courses", "weekEmails", "model.ts"));
const weekEmailWords = await w.loadTs(join("lib", "courses", "weekEmails", "words.ts"));
const sectionWords = await w.loadTs(join("lib", "courses", "weekBlocks", "sectionWords.ts"));
const pageFacts = await w.loadTs(join("lib", "courses", "weekWork", "pageFacts.ts"));

/** The progress page's module, loaded with only the browser's doors stood in, as its own suite loads it. */
const css = "export default new Proxy({}, { get: (_, name) => String(name) });";
const { progressRows } = await createLoader({
  stubs: [
    ["next/link", "export default function Link() { return null; }"],
    ["firebase/firestore", "export function collection() { return {}; }\nexport async function getDocs() { return { docs: [] }; }"],
    ["@/lib/firebase/client", "export function getClientDb() { return {}; }"],
    ["@/features/courses/useRunOverview", "export default function useRunOverview() { return { data: null, loading: true, error: null, reload() {} }; }"],
    ["@/features/courses/useRunProgress", "export default function useRunProgress() { return { byItemId: new Map(), loading: true, error: null }; }"],
    ["@/components/motion/PageEnter", "export default function PageEnter({ children }) { return children; }"],
    ...["./ProgressBody.module.css", "./Card.module.css", "./Chip.module.css", "./EmptyState.module.css", "./ProgressBar.module.css", "./Skeleton.module.css"].map((name) => [name, css]),
  ],
}).loadTs(join("app", "(app)", "learn", "[runId]", "progress", "ProgressBody.tsx"));

before(() => mock.timers.enable({ apis: ["Date"], now: NOW }));
after(() => mock.timers.reset());

/** Tue 17 Nov at 7pm: Group B's week 3 session is under way. */
const DURING = "2026-11-17T19:00:00Z";
/** Tue 17 Nov at 9pm: Group B's week 3 session is over. */
const AFTER = "2026-11-17T21:00:00Z";

// ---------------------------------------------------------------------------
// The week: a reading, the pack given out, and the case study at the top
// ---------------------------------------------------------------------------

const full = weekBlocksFor("w3");
const blockOf = (id) => structuredClone(full.find((block) => block.id === `w3-${id}`));
const READINGS = ["w3-src-1", "w3-src-7"];
/** Section 1: part 1's two readings alone. */
const reading = () => ({ ...blockOf("pt-1"), blocks: blockOf("pt-1").blocks.filter((block) => block.type === "source") });
/** A section holding a reading and the 2-minute pitch. */
function pitchSection() {
  const part = blockOf("pt-5");
  const source = blockOf("pt-1").blocks.find((block) => block.id === "w3-src-1");
  return { ...part, blocks: [{ ...source, id: "w3-src-9" }, part.blocks.find((block) => block.type === "cases")] };
}
/** The week's own This week: the reading and the pack, then the case study at the session. */
const TABLE = {
  id: "w3-tw-1",
  type: "thisWeek",
  rows: [
    { type: "task", what: "Parts 1 and 2: two readings, then your pack", time: "About 40 minutes", when: "before", whenText: "", covers: ["w3-pt-1", "w3-pt-3"] },
    { type: "task", what: "Your case study: a 3-minute talk", time: "About 30 minutes", when: "atSession", whenText: "", covers: ["w3-cs-1"] },
  ],
  total: "",
  note: [],
};

const sectionsWeek = () => [reading(), blockOf("pt-3"), blockOf("cs-1")];
const tableWeek = () => [structuredClone(TABLE), ...sectionsWeek()];

function seedWeek(blocks, over = {}) {
  w.reset(packsSeed({ [`courseRuns/${RUN.agi}/weeks/w03`]: blockWeekDoc(3, "How sure are you, again?", blocks), ...over }));
}

/** Everything of week 3 done but the case study's ready mark: the pack and the case given, every reading ticked. */
const EVERYTHING_BUT_THE_MARK = [...READINGS, W3.elections];
function givenPackAndCase(uid) {
  w.seedDraw(uid, "w3", { pack: W3.elections, caseId: W3.surprise });
}

/**
 * The week page's list of sections (its rail), alone, as words, as drawn ABOVE the sections (a tablet, a phone).
 * CHANGED ON PURPOSE: the markup now carries the row's form beside the sections as well, which the stylesheet
 * shows from 60rem; this reads the form above them, which is the list exactly as it was. The form beside them
 * is read by `besideRailOf`, and section 0 pins both.
 */
function railOf(html) {
  return textOf(asAboveSections(sectionListHtml(html)));
}

/** The same list as drawn BESIDE the sections (a laptop): the state first in each row's line, no chip. */
const besideRailOf = (html) => textOf(asBesideSections(sectionListHtml(html)));

/**
 * Each row's button in a list's HTML, as a screen reader names it: its words with the marks (hidden from
 * assistive technology) left out, in page order.
 */
const rowNamesOf = (listHtml) =>
  [...listHtml.matchAll(/<button[^>]*class="sectionRow"[^>]*>([\s\S]*?)<\/button>/g)].map((m) =>
    textOf(m[1].replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<span[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, "")),
  );

/** The case study's row in a list of sections, as words: from its title to the end of the list. */
const caseRowOf = (rail) => rail.slice(rail.indexOf("Your case study"));

/** Week 3's row of the programme page's list of weeks, as words. */
function weekThreeRow(text) {
  const at = text.lastIndexOf("How sure are you, again?");
  assert.ok(at >= 0, `no week 3 row: ${text}`);
  return text.slice(at, at + 80);
}

/** The staff count and what a reminder would list for `uid` on week 3, as staff pages and the reminders read them. */
async function staffSay(uid) {
  const blocks = w.world.db.read(`courseRuns/${RUN.agi}/weeks/w03`).blocks;
  const found = await readers.loadPeopleWeekProgress(w.world.courseDb, { runId: RUN.agi, weekNumber: 3, blocks, uids: [uid], submittedAt: () => null });
  const facts = await readers.loadPeopleWeekFacts(w.world.courseDb, { runId: RUN.agi, weekNumber: 3, blocks, uids: [uid] });
  const left = weekEmails.weekLeft({ blocks, tasks: rowsLib.weekTaskNeeds(blocks), state: facts.get(uid).state });
  const person = found.get(uid);
  return { done: person.done, of: person.of, weekDone: person.weekDone, started: person.started, left: weekEmailWords.weekLeftWords(left) };
}

/** The progress page's row for week 3, as [completed, total]. */
async function progressOf(uid, ticked) {
  const body = (await w.overview(uid)).body;
  const byItemId = new Map(ticked.map((id) => [id, { completed: true }]));
  const row = progressRows({ weeks: body.weeks, currentWeekNumber: 3, byWeek: new Map(), byItemId, joinedWeek: 1 }).find((each) => each.weekNumber === 3);
  return [row.completed, row.total];
}

// ---------------------------------------------------------------------------
// 0. The list's one line, and what finishes a section in its own head
// ---------------------------------------------------------------------------

/** The section heads' lines that say what finishes each section, in page order. */
const headLinesOf = (html) => [...html.matchAll(/<p class="partCloses">([^<]*)<\/p>/g)].map((m) => m[1].replace(/&#x27;/g, "'"));

describe("0. the list says each section's time and when it is due on one line; the section says what finishes it", () => {
  test("the one line: the time, then when it is due with a lower-case first letter; either alone as it is; neither, nothing", () => {
    assert.equal(sectionWords.sectionListLineWords("About 25 minutes", "Before your session"), "About 25 minutes · before your session");
    assert.equal(sectionWords.sectionListLineWords("About 25 minutes", "Before your session, Tue 17 Nov"), "About 25 minutes · before your session, Tue 17 Nov");
    assert.equal(sectionWords.sectionListLineWords("20 to 40 words", "By noon on Mon 9 Nov"), "20 to 40 words · by noon on Mon 9 Nov");
    assert.equal(sectionWords.sectionListLineWords("25 min", "At your first session"), "25 min · at your first session");
    assert.equal(sectionWords.sectionListLineWords("About 25 minutes", null), "About 25 minutes");
    assert.equal(sectionWords.sectionListLineWords("", "At your session, Tue 17 Nov"), "At your session, Tue 17 Nov");
    assert.equal(sectionWords.sectionListLineWords("", null), "");
  });

  for (const [who, why] of [
    ["chloe", "a participant"],
    ["rahul", "a facilitator taking part as themselves"],
    ["zach", "staff with no place"],
  ]) {
    test(`${why}: the list's rows are the title and one line; each section's own head says what finishes it`, async () => {
      seedWeek(sectionsWeek());
      const page = await w.weekPage(who, 3);
      const rail = railOf(page.html);
      // CHANGED ON PURPOSE: the time short wherever it is one number of minutes ("About 20 minutes" is "20 min");
      // "20 to 30 minutes" is not one number and stays as written.
      assert.ok(rail.includes("Start with a base rate 20 min · before your session"), rail);
      assert.ok(rail.includes("Your pack 20 to 30 minutes · before your session"), rail);
      assert.ok(rail.includes("Your case study At your session"), rail);
      assert.doesNotMatch(rail, /tick both pieces|tick your pick’s reading|get ready for your talk/i);
      // Once, in each section's own head, in the words the list used to say them with: a line of its own, so
      // its first letter is a capital.
      assert.deepEqual(headLinesOf(page.html), ["Tick both pieces", "Tick your pick’s reading"]);
      // Under the title and before the author's framing.
      assert.match(page.html, /<h3 id="[^"]+" class="partTitle">Start with a base rate<\/h3><p class="partCloses">Tick both pieces<\/p><div class="body">/);
    });
  }

  test("the list says a section's time as the section's own button does: its minutes, short, where they are added up or written as one number; else the author's words", async () => {
    const share = {
      id: "w3-pt-9",
      type: "part",
      title: "Share what you found",
      time: "",
      framing: [],
      blocks: [{ id: "w3-lb-9", type: "linkBox", label: "Link to your notes", hint: "", driveOnly: false, minutes: 25 }],
    };
    seedWeek([reading(), share]);
    const page = await w.weekPage("chloe", 3);
    const rail = railOf(page.html);
    assert.ok(rail.includes("Share what you found 25 min · before your session, Tue 17 Nov"), rail);
    // CHANGED ON PURPOSE: a time its author wrote as one number of minutes is said the same short way.
    assert.ok(rail.includes("Start with a base rate 20 min · before your session, Tue 17 Nov"), rail);
    // The very words on each section's button, which a phone shows.
    const captions = [...page.html.matchAll(/class="sectionToggleCaption">([^<]*)</g)].map((m) => m[1]);
    assert.deepEqual(captions, ["20 min", "25 min"]);
  });

  test("beside the sections the list scrolls inside its own box, and every row keeps its focus ring whatever marks it", () => {
    const css = readFileSync(join(SRC, "features", "courses", "weekBlocks", "blockWeek.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const wide = css.slice(css.indexOf("@container blockweek (min-width: 60rem)"), css.indexOf("@container blockweek (min-width: 70rem)"));
    assert.ok(wide.length > 0, "no rule for the width where the list sits beside the sections");
    // Never taller than the window less the space above and below it; what does not fit scrolls inside.
    assert.match(wide, /\.sectionsNav > \.thisWeek \{[^}]*max-height: calc\(100dvh - 2 \* var\(--space-6\)\);[^}]*overflow-y: auto;[^}]*\}/);
    // Only there: on a phone the list sits above the sections, whole, as before.
    const narrow = css.replace(wide, "");
    assert.doesNotMatch(narrow, /\.thisWeek[^{]*\{[^}]*(?:max-height|overflow-y)/);
    // A row state that draws its own box-shadow would cover the focus ring: each has a later rule giving it back.
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m, at) => ({ at, selector: m[1].trim(), body: m[2] }));
    const states = rules.filter((rule) => /\.sectionRow\b/.test(rule.selector) && !/:focus-visible/.test(rule.selector) && /box-shadow:/.test(rule.body));
    assert.ok(states.some((rule) => rule.selector === '.sectionRow[aria-current="true"]'), "the row of the section on show no longer draws its line");
    for (const state of states) {
      const ring = rules.find((rule) => rule.at > state.at && rule.selector === `${state.selector}:focus-visible`);
      assert.ok(ring && /var\(--focus-ring\)/.test(ring.body), `${state.selector} covers the focus ring with its own box-shadow and nothing later gives it back`);
    }
  });

  test("a week with its own This week is drawn as it always was: its table, and nothing new in a part's head", async () => {
    seedWeek(tableWeek());
    const page = await w.weekPage("chloe", 3);
    assert.deepEqual(headLinesOf(page.html), []);
    assert.doesNotMatch(page.html, /This week’s sections/);
    assert.match(page.text, /This week 0 of 2 done Not done yet: Parts 1 and 2: two readings, then your pack About 40 minutes Before your session, Tue 17 Nov/);
    // Nor anything of the list's row beside the sections: its table's rows are its own.
    assert.doesNotMatch(page.html, /sectionLineBeside|sectionLineAbove|sectionChip|class="sectionRow"/);
  });

  test("beside the sections a row's state comes first in its line: a done row as its own button says it, the next row with Next before its line, any other row its line", () => {
    const due = "Before your session, Tue 17 Nov";
    assert.equal(sectionWords.sectionListBesideWords("done", "25 min", due), "Done · 25 min");
    assert.equal(sectionWords.sectionListBesideWords("done", "25 min", due), sectionWords.sectionCaptionWords(true, "25 min"), "the phone's section button says a done section so");
    assert.equal(sectionWords.sectionListBesideWords("done", "200 to 300 words, about 30 minutes", "By the end of Mon 16 Nov"), "Done · 200 to 300 words, about 30 minutes");
    assert.equal(sectionWords.sectionListBesideWords("done", "", due), "Done");
    assert.equal(sectionWords.sectionListBesideWords("next", "25 min", due), "Next · 25 min · before your session, Tue 17 Nov");
    assert.equal(sectionWords.sectionListBesideWords("next", "", "At your session, Tue 17 Nov"), "Next · at your session, Tue 17 Nov");
    assert.equal(sectionWords.sectionListBesideWords("next", "25 min", null), "Next · 25 min");
    assert.equal(sectionWords.sectionListBesideWords("next", "", null), "Next");
    for (const [time, when] of [["25 min", due], ["", due], ["25 min", null], ["", null]]) {
      assert.equal(sectionWords.sectionListBesideWords(null, time, when), sectionWords.sectionListLineWords(time, when), "a row with no state reads its line, as above the sections");
    }
  });

  test("every state a participant's row shows before the session, in both forms: its words, its name to a screen reader, one button each, and the row on show", async () => {
    seedWeek(sectionsWeek());
    givenPackAndCase("chloe");
    const list = sectionListHtml((await w.weekPage("chloe", 3, READINGS)).html);
    // Above the sections (a tablet, a phone), exactly as the list always read: the line, then the state in a chip.
    assert.deepEqual(rowNamesOf(asAboveSections(list)), [
      "Done: Start with a base rate 20 min · before your session, Tue 17 Nov Done",
      "Not done yet: Your pack 20 to 30 minutes · before your session, Tue 17 Nov Next",
      "Not done yet: Your case study At your session, Tue 17 Nov",
    ]);
    // Beside them (a laptop), no chip: the state first in the line, a done row as its own button says it.
    const beside = asBesideSections(list);
    assert.deepEqual(rowNamesOf(beside), [
      "Done: Start with a base rate Done · 20 min",
      "Not done yet: Your pack Next · 20 to 30 minutes · before your session, Tue 17 Nov",
      "Not done yet: Your case study At your session, Tue 17 Nov",
    ]);
    assert.doesNotMatch(beside, /class="chip/, "a chip is drawn beside the sections");
    // The marks are one markup, hidden from a screen reader: the stylesheet draws them small beside the sections.
    const marks = [...list.matchAll(/<button[^>]*>(<svg[^>]*class="(mark\w+)"|<span class="numberMark" aria-hidden="true">(\d+))/g)].map((m) => m[2] ?? m[3]);
    assert.deepEqual(marks, ["markDone", "2", "markOpen"]);
    assert.match(list, /<svg[^>]*aria-hidden="true"[^>]*class="markDone"><circle/);
    // One button a row, with its focus ring (the stylesheet's test below); the row of the section on show,
    // the first not done, says so.
    const buttons = [...list.matchAll(/<button([^>]*)>/g)].map((m) => m[1]);
    assert.equal(buttons.length, 3);
    assert.deepEqual(buttons.map((attrs) => /aria-current="true"/.test(attrs)), [false, true, false]);
    // Every row a list item with one button in it.
    assert.deepEqual([...list.matchAll(/<li class="sectionItem">([\s\S]*?)<\/li>/g)].map((m) => (m[1].match(/<button/g) ?? []).length), [1, 1, 1]);
  });

  test("after the session: a row still to do reads as it did before its due (the list has no word for late), and a row with nothing left to count shows no state", async () => {
    seedWeek(sectionsWeek());
    givenPackAndCase("chloe");
    w.at(AFTER);
    const list = sectionListHtml((await w.weekPage("chloe", 3, READINGS)).html);
    assert.deepEqual(rowNamesOf(asAboveSections(list)), [
      "Done: Start with a base rate 20 min · before your session, Tue 17 Nov Done",
      "Not done yet: Your pack 20 to 30 minutes · before your session, Tue 17 Nov Next",
      "Your case study At your session, Tue 17 Nov",
    ]);
    assert.deepEqual(rowNamesOf(asBesideSections(list)), [
      "Done: Start with a base rate Done · 20 min",
      "Not done yet: Your pack Next · 20 to 30 minutes · before your session, Tue 17 Nov",
      "Your case study At your session, Tue 17 Nov",
    ]);
    // The case study's row: the drawn line for a mark, and one line drawn once, the same in both forms.
    const caseRow = list.slice(list.lastIndexOf('<li class="sectionItem">'));
    assert.match(caseRow, /class="markNone"/);
    assert.doesNotMatch(caseRow, /sectionLineBeside|sectionLineAbove|sectionChip/);
  });

  test("a week with no dates for the reader (their group has no session time): the rule alone after the state", async () => {
    seedWeek(sectionsWeek());
    givenPackAndCase("chloe");
    const group = `courseGroups/${B}`;
    w.world.db.seed(group, { ...w.world.db.read(group), session: null });
    const list = sectionListHtml((await w.weekPage("chloe", 3, READINGS)).html);
    assert.deepEqual(rowNamesOf(asAboveSections(list)), [
      "Done: Start with a base rate 20 min · before your session Done",
      "Not done yet: Your pack 20 to 30 minutes · before your session Next",
      "Not done yet: Your case study At your session",
    ]);
    assert.deepEqual(rowNamesOf(asBesideSections(list)), [
      "Done: Start with a base rate Done · 20 min",
      "Not done yet: Your pack Next · 20 to 30 minutes · before your session",
      "Not done yet: Your case study At your session",
    ]);
  });

  test("somebody who takes no part: no state, so each row draws its one line once, the same above and beside the sections", async () => {
    seedWeek(sectionsWeek());
    const list = sectionListHtml((await w.weekPage("zach", 3)).html);
    assert.doesNotMatch(list, /sectionLineBeside|sectionLineAbove|sectionChip|class="chip/);
    assert.deepEqual(rowNamesOf(list), ["Start with a base rate 20 min · before your session", "Your pack 20 to 30 minutes · before your session", "Your case study At your session"]);
    assert.equal(asBesideSections(list), asAboveSections(list));
  });

  test("beside the sections the row has no chip column and says its state in its line; above them it is drawn as before, and the phone's section buttons are not touched", () => {
    const css = readFileSync(join(SRC, "features", "courses", "weekBlocks", "blockWeek.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const wide = css.slice(css.indexOf("@container blockweek (min-width: 60rem)"), css.indexOf("@container blockweek (min-width: 70rem)"));
    const narrow = css.replace(wide, "");
    const rulesOf = (text) => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim().replace(/\s+/g, " "), body: m[2] }));
    const bodyOf = (rules, selector) => {
      const bodies = rules.filter((rule) => rule.selector === selector).map((rule) => rule.body);
      assert.ok(bodies.length > 0, `no rule for ${selector}`);
      return bodies.join("");
    };
    const wideRules = rulesOf(wide);
    const narrowRules = rulesOf(narrow);
    // Beside the sections: two columns, the mark's and the words'; none for a chip.
    assert.match(bodyOf(wideRules, ".sectionsNav .sectionRow"), /grid-template-columns: 24px minmax\(0, 1fr\);/);
    // The chip and the line drawn above the sections are not drawn beside them; the line with the state first is.
    assert.match(bodyOf(wideRules, ".sectionsNav .sectionRow .sectionChip, .sectionsNav .sectionRow .sectionLineAbove"), /display: none;/);
    assert.match(bodyOf(wideRules, ".sectionsNav .sectionRow .sectionLineBeside"), /display: block;/);
    // Titles and lines wrap at words: a word breaks only when it alone is wider than the column.
    assert.match(bodyOf(wideRules, ".sectionsNav .sectionRow .taskWhat, .sectionsNav .sectionRow .taskMeta"), /overflow-wrap: break-word;/);
    // The mark small and plain: the tick without its ring, the number without its circle.
    assert.match(bodyOf(wideRules, ".sectionsNav .sectionRow .markDone circle"), /display: none;/);
    assert.match(bodyOf(wideRules, ".sectionsNav .sectionRow > .numberMark"), /border: 0;/);
    // The row of the section on show, as the design marks it: its ground and an accent line, the ring kept.
    assert.match(bodyOf(wideRules, '.sectionRow[aria-current="true"]'), /box-shadow: inset 0 0 0 1px var\(--color-accent-line\);/);
    assert.match(bodyOf(wideRules, '.sectionRow[aria-current="true"]:focus-visible'), /box-shadow: var\(--focus-ring\), inset 0 0 0 1px var\(--color-accent-line\);/);
    // Every rule of the compact row names the list beside the sections, so nothing else is restyled.
    for (const rule of wideRules.filter((each) => /sectionRow|sectionItem|sectionChip|sectionLine|numberMark|markDone|markOpen/.test(each.selector))) {
      for (const part of rule.selector.split(",").map((each) => each.trim())) {
        assert.ok(part.startsWith(".sectionsNav ") || part.startsWith('.sectionRow[aria-current="true"]'), `${part} reaches beyond the list beside the sections`);
      }
    }
    // Above the sections: the row's three columns as before, the chip's among them; the line with the state
    // first never drawn; nothing there hides the chip or the line.
    assert.match(bodyOf(narrowRules, ".sectionRow"), /grid-template-columns: 26px minmax\(0, 1fr\) auto;[^}]*align-items: center;[^}]*column-gap: 12px;/);
    assert.match(bodyOf(narrowRules, ".sectionRow .sectionLineBeside"), /^\s*display: none;\s*$/);
    assert.doesNotMatch(narrow, /sectionChip|sectionLineAbove/);
    assert.match(bodyOf(narrowRules, ".numberMark"), /border: 1\.5px solid var\(--color-control-border\);/);
    // The phone's section buttons: their own three columns, and beside the sections not drawn, as before.
    assert.match(bodyOf(narrowRules, ".sectionToggle"), /grid-template-columns: 26px minmax\(0, 1fr\) 18px;/);
    assert.deepEqual(wideRules.filter((rule) => /sectionToggle/.test(rule.selector)).map((rule) => [rule.selector, rule.body.trim()]), [[".sectionToggle", "display: none;"]]);
  });

  test("the form not on screen stays hidden: no rule in the module that could reach it shows it again, by coming later or being more specific", () => {
    const css = readFileSync(join(SRC, "features", "courses", "weekBlocks", "blockWeek.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // Every rule in source order, with the at-rule block it sits in ("" at the top level).
    const rules = [];
    let block = "";
    let words = "";
    for (let at = 0; at < css.length; at += 1) {
      const ch = css[at];
      if (ch === "{") {
        const prelude = words.trim().replace(/\s+/g, " ");
        words = "";
        if (prelude.startsWith("@")) {
          block = prelude;
        } else {
          const end = css.indexOf("}", at);
          for (const selector of prelude.split(",").map((each) => each.trim())) rules.push({ order: rules.length, selector, body: css.slice(at + 1, end), block });
          at = end;
        }
      } else if (ch === "}") {
        block = "";
        words = "";
      } else {
        words += ch;
      }
    }
    assert.ok(rules.length > 100, `only ${rules.length} rules were read`);
    const WIDE = "@container blockweek (min-width: 60rem)";
    // Which blocks can apply where the list sits above the sections (the page under 60rem) and where it sits
    // beside them (60rem and over). A block of any other kind (reduced motion, say) is taken to apply at both.
    const minWidth = (block) => Number(block.match(/^@container blockweek \(min-width: ([\d.]+)rem\)$/)?.[1] ?? NaN);
    const NARROW_BLOCKS = { has: (block) => (Number.isNaN(minWidth(block)) ? true : minWidth(block) < 60) };
    const WIDE_BLOCKS = { has: (block) => !/^@media \(max-width: ([\d.]+)rem\)$/.test(block) || Number(block.match(/[\d.]+/)[0]) >= 60 };
    assert.equal(NARROW_BLOCKS.has(WIDE), false);
    assert.equal(WIDE_BLOCKS.has("@media (max-width: 48rem)"), false);
    assert.equal(WIDE_BLOCKS.has("@container blockweek (min-width: 70rem)"), true);
    const specificity = (selector) => {
      const bare = selector.replace(/\[[^\]]*\]/g, "[]");
      const ids = (bare.match(/#[\w-]+/g) ?? []).length;
      const classes = (bare.match(/\.[\w-]+/g) ?? []).length + (bare.match(/\[\]/g) ?? []).length + (bare.match(/(?<!:):(?!:)[\w-]+/g) ?? []).length;
      const types = (bare.match(/(?:^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
      return ids * 10000 + classes * 100 + types;
    };
    // A rule can reach a piece when its last compound names only classes the piece carries, and no element but a span.
    const reaches = (selector, piece) => {
      if (selector.includes("::")) return false;
      const subject = selector.split(/\s*[\s>+~]\s*/).pop();
      const classes = subject.match(/\.[\w-]+/g) ?? [];
      const tag = subject.match(/^[a-z][\w-]*/i)?.[0] ?? null;
      return classes.every((name) => piece.classes.includes(name.slice(1))) && (tag === null || tag === "span");
    };
    const shows = (rule) => {
      const display = rule.body.match(/(?:^|[;\s])display\s*:\s*([^;]+)/);
      return display !== null && !/^none\b/.test(display[1].trim());
    };
    const pieces = [
      { name: "the line with the state first", classes: ["taskMeta", "sectionLineBeside"], hiddenWhere: NARROW_BLOCKS, hider: ".sectionRow .sectionLineBeside", hiderBlock: "" },
      { name: "the line without it", classes: ["taskMeta", "sectionLineAbove"], hiddenWhere: WIDE_BLOCKS, hider: ".sectionsNav .sectionRow .sectionLineAbove", hiderBlock: WIDE },
      { name: "the chip", classes: ["sectionChip"], hiddenWhere: WIDE_BLOCKS, hider: ".sectionsNav .sectionRow .sectionChip", hiderBlock: WIDE },
    ];
    for (const piece of pieces) {
      const hider = rules.find((rule) => rule.selector === piece.hider && rule.block === piece.hiderBlock);
      assert.ok(hider && /display: none;/.test(hider.body), `nothing hides ${piece.name}`);
      const rival = rules.filter((rule) => piece.hiddenWhere.has(rule.block) && shows(rule) && reaches(rule.selector, piece));
      for (const rule of rival) {
        const [mine, theirs] = [specificity(hider.selector), specificity(rule.selector)];
        const wins = /!important/.test(rule.body) || theirs > mine || (theirs === mine && rule.order > hider.order);
        assert.ok(!wins, `${rule.selector} (${rule.block || "top level"}) shows ${piece.name} again where it should be hidden`);
      }
    }
    // The guard sees the rules that could reach a piece and lose: a narrower line's own display, which the hiding rules outrank.
    assert.ok(rules.some((rule) => rule.selector === ".sectionRow .taskMeta" && shows(rule)), "the row's line rule this guard is measured against is gone");
  });
});

// ---------------------------------------------------------------------------
// 1. The rule
// ---------------------------------------------------------------------------

describe("1. the rule: what a row needs, before and after the session", () => {
  const needs = { tickIds: ["r1"], promptIds: ["p1"], answerIds: [], chooseOneIds: ["co"], talkIds: ["t1"], fillInIds: [], handInIds: ["h1"], unseenIds: [] };
  const notReady = () => false;
  const ready = (id) => id === "t1";

  test("before the session, or with no session at all, a row needs exactly what it always did", () => {
    assert.equal(progress.neededAfterSession(needs, false, notReady), needs);
    for (const due of [{ at: null, by: "no-group" }, { at: null, by: "joined-late" }, { at: null, by: "undated" }]) {
      assert.equal(model.sessionHasStarted(due, new Date("2027-01-01T00:00:00Z")), false, due.by);
    }
  });

  test("once it has started, a mark not ticked is not asked for, and a row of nothing but that mark is counted for nothing", () => {
    assert.deepEqual(progress.neededAfterSession(needs, true, notReady), { ...needs, talkIds: [] });
    // Its own copy: the row as handed is not changed.
    assert.deepEqual(needs.talkIds, ["t1"]);
    const talkOnly = { ...progress.noNeeds(), talkIds: ["t1"] };
    assert.equal(progress.isCounted(talkOnly), true);
    assert.equal(progress.isCounted(progress.neededAfterSession(talkOnly, true, notReady)), false);
    assert.equal(progress.taskDone(progress.neededAfterSession(talkOnly, true, notReady), { isTicked: () => true }), false, "never Done beside a mark not ticked");
    // A row with no talk is the very row it was.
    const noTalk = { ...needs, talkIds: [] };
    assert.equal(progress.neededAfterSession(noTalk, true, notReady), noTalk);
    // The moment is the start of the session they are due at.
    const due = { at: new Date(AFTER), by: "session" };
    assert.equal(model.sessionHasStarted(due, new Date(Date.parse(AFTER) - 1)), false);
    assert.equal(model.sessionHasStarted(due, new Date(AFTER)), true);
  });

  test("a mark that was ticked stays counted and Done after the session: nobody's Done goes away", () => {
    assert.equal(progress.neededAfterSession(needs, true, ready), needs);
    const talkOnly = { ...progress.noNeeds(), talkIds: ["t1"] };
    const after = progress.neededAfterSession(talkOnly, true, ready);
    assert.equal(progress.isCounted(after), true);
    assert.equal(progress.taskDone(after, { isTicked: () => true, isReady: ready }), true);
    // Two talks, one ticked: only the one not ticked goes.
    assert.deepEqual(progress.neededAfterSession({ ...talkOnly, talkIds: ["t1", "t2"] }, true, ready).talkIds, ["t1"]);
  });

  test("whether the session has happened: the session they are due at has started, or it had before they were told their group", () => {
    const later = new Date("2027-01-01T00:00:00Z");
    // No group, or no session to date that week: nothing has happened, however late it is.
    assert.equal(pageFacts.sessionHeldOf(null, later), false);
    assert.equal(pageFacts.sessionHeldOf({ dueAt: null, dueBy: "no-group" }, later), false);
    assert.equal(pageFacts.sessionHeldOf({ dueAt: null, dueBy: "undated" }, later), false);
    // Told their group after its session that week had started: no moment late is told against, and the
    // session still happened, before they were told.
    assert.equal(pageFacts.sessionHeldOf({ dueAt: null, dueBy: "joined-late" }, new Date(NOW)), true);
    // A session to date: from its start, the very moment `sessionHasStarted` reads, cancelled or not.
    for (const dueBy of ["session", "cancelled"]) {
      const work = { dueAt: "2026-11-17T18:00:00.000Z", dueBy };
      assert.equal(pageFacts.sessionHeldOf(work, new Date("2026-11-17T17:59:59Z")), false, dueBy);
      assert.equal(pageFacts.sessionHeldOf(work, new Date("2026-11-17T18:00:00Z")), true, dueBy);
      assert.equal(pageFacts.sessionHeldOf(work, new Date(AFTER)), model.sessionHasStarted(pageFacts.dueOfWire(work), new Date(AFTER)));
    }
  });

  test("tasks as the overview hands them: only their needs change, only after, and by the marks they hand", () => {
    const tasks = [
      { needs, written: ["p1"], sent: [], ready: [], label: "One" },
      { needs: { ...progress.noNeeds(), talkIds: ["t2"] }, written: [], sent: [], ready: [], label: "Two" },
      { needs: { ...progress.noNeeds(), talkIds: ["t3"] }, written: [], sent: [], ready: ["t3"], label: "Three" },
    ];
    assert.deepEqual(progress.handedAfterSession(tasks, false), tasks);
    const later = progress.handedAfterSession(tasks, true);
    assert.deepEqual(later.map((task) => [task.label, task.needs.talkIds, task.written]), [["One", [], ["p1"]], ["Two", [], []], ["Three", ["t3"], []]]);
    const ticked = (id) => id === "r1";
    assert.deepEqual(progress.handedTasksDone(tasks, ticked), { done: 1, of: 3 });
    assert.deepEqual(progress.handedTasksDone(later, ticked), { done: 1, of: 2 });
  });
});

// ---------------------------------------------------------------------------
// 2. A week in sections
// ---------------------------------------------------------------------------

describe("2. a week in sections whose case study's mark is all that is left", () => {
  beforeEach(() => {
    seedWeek(sectionsWeek());
    givenPackAndCase("chloe");
  });

  test("before the session: not done, as today, on every page", async () => {
    const page = await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK);
    const rail = railOf(page.html);
    assert.ok(rail.includes("2 of 3 sections done"), rail);
    assert.ok(caseRowOf(rail).startsWith("Your case study"), rail);
    assert.ok(rail.includes("Not done yet: Your case study"), rail);
    assert.ok(caseRowOf(rail).includes("Your case: The surprise result, 2016 Not ready yet"), rail);
    assert.match(caseRowOf(rail), /Next/);
    // Beside the sections the same row says Next first in its line, with no chip after it.
    const beside = besideRailOf(page.html);
    assert.ok(caseRowOf(beside).startsWith("Your case study Next · at your session, Tue 17 Nov Your case: The surprise result, 2016 Not ready yet"), beside);
    const home = await w.programmeHome("chloe", EVERYTHING_BUT_THE_MARK);
    assert.ok(home.text.includes("This week 2 of 3 sections done"), home.text);
    assert.match(weekThreeRow(home.text), /2 of 3/);
    assert.ok((await w.homeCard("chloe", EVERYTHING_BUT_THE_MARK)).text.includes("2 of 3 sections done"));
    assert.deepEqual(await progressOf("chloe", EVERYTHING_BUT_THE_MARK), [2, 3]);
  });

  test("once the session has started: done, everywhere the person reads it, and the case study's row carries no mark", async () => {
    w.at(DURING);
    const page = await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK);
    const rail = railOf(page.html);
    assert.ok(rail.includes("2 of 2 sections done"), rail);
    // No Done or Next on the case study's row, and no "Not done" for a screen reader: it is out of the count.
    assert.ok(!rail.includes("Not done"), rail);
    assert.doesNotMatch(caseRowOf(rail), /Next|Done/);
    assert.doesNotMatch(caseRowOf(besideRailOf(page.html)), /Next|Done|Not done/);
    assert.match(page.html, /<li class="sectionItem"><button[^>]*>(?:(?!<\/button>).)*markNone(?:(?!<\/button>).)*Your case study/);
    // What it says of the talk is what its control says: the case, and the mark not ticked.
    assert.ok(caseRowOf(rail).includes("Your case: The surprise result, 2016 Not ready yet"), rail);
    // The control is offered as it was.
    assert.match(page.text, /Ready for my talk/);
    // The programme page's card and Home's card, while the session is under way.
    assert.ok((await w.programmeHome("chloe", EVERYTHING_BUT_THE_MARK)).text.includes("This week 2 of 2 sections done"));
    assert.ok((await w.homeCard("chloe", EVERYTHING_BUT_THE_MARK)).text.includes("2 of 2 sections done"));
    // Once it is over, the list of weeks says Done beside the same count, and so does the progress page.
    w.at(AFTER);
    const row = weekThreeRow((await w.programmeHome("chloe", EVERYTHING_BUT_THE_MARK)).text);
    assert.match(row, /Tue 17 Nov · Done/);
    assert.doesNotMatch(row, /Not done/);
    assert.match(row, /2 of 2/);
    assert.deepEqual(await progressOf("chloe", EVERYTHING_BUT_THE_MARK), [2, 2]);
  });

  test("with a reading still open after the session: not done, and the count says so", async () => {
    w.at(AFTER);
    const ticked = [READINGS[0], W3.elections];
    const rail = railOf((await w.weekPage("chloe", 3, ticked)).html);
    assert.ok(rail.includes("1 of 2 sections done"), rail);
    const row = weekThreeRow((await w.programmeHome("chloe", ticked)).text);
    assert.match(row, /Not done/);
    assert.match(row, /1 of 2/);
    assert.deepEqual(await progressOf("chloe", ticked), [1, 2]);
  });

  test("the mark ticked: counted and Done before the session and exactly so after it", async () => {
    const ready = await w.markReady("chloe", W3.caseStudy, "w03", true);
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    const beforeHtml = (await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK)).html;
    const before = railOf(beforeHtml);
    assert.ok(before.includes("3 of 3 sections done"), before);
    assert.ok(before.includes("Done: Your case study"), before);
    // Beside the sections: the state first in the row's line, which has no time to follow it.
    assert.ok(besideRailOf(beforeHtml).includes("Done: Your case study Done Your case: The surprise result, 2016"), besideRailOf(beforeHtml));
    w.at(AFTER);
    const afterHtml = (await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK)).html;
    const rail = railOf(afterHtml);
    // Nobody's Done goes away: the row and the count are what they were, in both forms.
    assert.equal(rail, before);
    assert.equal(besideRailOf(afterHtml), besideRailOf(beforeHtml));
    const row = weekThreeRow((await w.programmeHome("chloe", EVERYTHING_BUT_THE_MARK)).text);
    assert.match(row, /Tue 17 Nov · Done/);
    assert.match(row, /3 of 3/);
    assert.deepEqual(await progressOf("chloe", EVERYTHING_BUT_THE_MARK), [3, 3]);
    // Two people, after the same session: the total is theirs. Farah, given the same pack and case, never ticked.
    givenPackAndCase("farah");
    assert.deepEqual(await progressOf("farah", EVERYTHING_BUT_THE_MARK), [2, 2]);
  });

  test("staff counts and what a reminder lists: exactly as today, before and after the session", async () => {
    const today = {
      done: 2,
      of: 3,
      weekDone: true,
      started: true,
      left: ["You haven’t said you’re ready for your talk yet."],
    };
    // The readings ticked as the page ticks them: the person's own rows.
    for (const id of EVERYTHING_BUT_THE_MARK) {
      w.world.db.seed(`courseProgress/${RUN.agi}__chloe__${id}`, { runId: RUN.agi, uid: "chloe", itemId: id, itemKind: "material", weekNumber: 3, completed: true, completedAt: NOW });
    }
    assert.deepEqual(await staffSay("chloe"), today);
    w.at(AFTER);
    assert.deepEqual(await staffSay("chloe"), today);
  });

  test("a section holding a pitch beside a reading: after the session done on its reading, with no Not ready yet beside Done", async () => {
    seedWeek([pitchSection()]);
    const before = railOf((await w.weekPage("chloe", 3, ["w3-src-9"])).html);
    assert.ok(before.includes("0 of 1 section done"), before);
    assert.ok(before.includes("Not ready yet"), before);
    w.at(AFTER);
    const page = await w.weekPage("chloe", 3, ["w3-src-9"]);
    const rail = railOf(page.html);
    assert.ok(rail.includes("1 of 1 section done"), rail);
    assert.ok(rail.includes("Done: Plan and pitch"), rail);
    assert.ok(!rail.includes("Not ready yet"), rail);
    // The section's own control is the person's to press, as before.
    assert.match(page.text, /Ready for my pitch/);
  });
});

// ---------------------------------------------------------------------------
// 3. A week with its own This week table
// ---------------------------------------------------------------------------

describe("3. the same week with its own This week, its table covering the case study", () => {
  beforeEach(() => {
    seedWeek(tableWeek());
    givenPackAndCase("chloe");
  });

  test("before the session: 1 of 2 done, the case study's row open, as today", async () => {
    const page = await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK);
    assert.match(page.text, /This week 1 of 2 done/);
    assert.match(page.text, /Not done yet: Your case study: a 3-minute talk/);
    const home = await w.programmeHome("chloe", EVERYTHING_BUT_THE_MARK);
    assert.match(home.text, /This week 1 of 2 done/);
    assert.deepEqual(await progressOf("chloe", EVERYTHING_BUT_THE_MARK), [1, 2]);
  });

  test("after it: 1 of 1 done, the case study's row out of the count, the list of weeks Done", async () => {
    w.at(AFTER);
    const page = await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK);
    assert.match(page.text, /This week 1 of 1 done/);
    assert.doesNotMatch(page.text, /Not done yet: Your case study/);
    // Its line about the talk is what the control says.
    assert.match(page.text, /Your case study: a 3-minute talk[^.]*Your case: The surprise result, 2016 Not ready yet/);
    const home = await w.programmeHome("chloe", EVERYTHING_BUT_THE_MARK);
    assert.match(home.text, /This week 1 of 1 done/);
    assert.match(weekThreeRow(home.text), /Tue 17 Nov · Done/);
    assert.deepEqual(await progressOf("chloe", EVERYTHING_BUT_THE_MARK), [1, 1]);
  });

  test("a row of the table holding a pitch beside a reading: after the session Done on its reading, with no Not ready yet beside Done", async () => {
    const table = {
      ...structuredClone(TABLE),
      rows: [{ type: "task", what: "Plan and pitch: a reading, then your pitch", time: "About 40 minutes", when: "before", whenText: "", covers: ["w3-pt-5"] }],
    };
    seedWeek([table, pitchSection()]);
    /** The table's own box, as words. */
    const boxOf = (html) => {
      const from = html.indexOf('id="block-w3-tw-1"');
      assert.ok(from >= 0, "the page draws no table");
      return textOf(html.slice(from, html.indexOf("</section>", from)));
    };
    const before = boxOf((await w.weekPage("chloe", 3, ["w3-src-9"])).html);
    assert.match(before, /This week 0 of 1 done Not done yet: Plan and pitch: a reading, then your pitch/);
    assert.match(before, /Not ready yet/);
    w.at(AFTER);
    const page = await w.weekPage("chloe", 3, ["w3-src-9"]);
    const box = boxOf(page.html);
    assert.match(box, /This week 1 of 1 done Done: Plan and pitch: a reading, then your pitch/);
    // Done says the row is finished; a line under it saying the pitch is not ready would contradict it.
    assert.ok(!box.includes("Not ready yet"), box);
    // The section's own control is the person's to press, as before.
    assert.match(page.text, /Ready for my pitch/);
  });

  test("staff counts and what a reminder lists: exactly as today, before and after", async () => {
    for (const id of EVERYTHING_BUT_THE_MARK) {
      w.world.db.seed(`courseProgress/${RUN.agi}__chloe__${id}`, { runId: RUN.agi, uid: "chloe", itemId: id, itemKind: "material", weekNumber: 3, completed: true, completedAt: NOW });
    }
    const today = { done: 1, of: 2, weekDone: true, started: true, left: ["You haven’t said you’re ready for your talk yet."] };
    assert.deepEqual(await staffSay("chloe"), today);
    w.at(AFTER);
    assert.deepEqual(await staffSay("chloe"), today);
  });
});

// ---------------------------------------------------------------------------
// 4. Whose session decides
// ---------------------------------------------------------------------------

describe("4. the session the person is due at decides, and with none the mark counts as today", () => {
  test("a visit to Group C's session that week: its session (Wed 1pm) decides, never Group B's", async () => {
    seedWeek(sectionsWeek());
    givenPackAndCase("chloe");
    const seat = `courseEnrolments/${RUN.agi}__chloe`;
    w.world.db.seed(seat, { ...w.world.db.read(seat), visits: [{ weekNumber: 3, groupId: C, arrangedByUid: "zach", arrangedAt: NOW }] });
    w.at(AFTER);
    const week = (await w.overview("chloe")).body.weeks.find((each) => each.weekNumber === 3);
    assert.equal(week.work.dueAt, "2026-11-18T13:00:00.000Z");
    // After Group B's session and before Group C's: the mark is still something to do.
    assert.ok(railOf((await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK)).html).includes("2 of 3 sections done"));
    w.at("2026-11-18T13:30:00Z");
    assert.ok(railOf((await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK)).html).includes("2 of 2 sections done"));
  });

  test("a facilitator taking part as themselves: their own session that week decides", async () => {
    seedWeek(sectionsWeek());
    givenPackAndCase("rahul");
    assert.ok(railOf((await w.weekPage("rahul", 3, EVERYTHING_BUT_THE_MARK)).html).includes("2 of 3 sections done"));
    w.at(AFTER);
    assert.ok(railOf((await w.weekPage("rahul", 3, EVERYTHING_BUT_THE_MARK)).html).includes("2 of 2 sections done"));
  });

  test("somebody told their group once its session had started: the session still happened, so the mark not ticked counts for nothing", async () => {
    seedWeek(sectionsWeek());
    givenPackAndCase("chloe");
    const seat = `courseEnrolments/${RUN.agi}__chloe`;
    w.world.db.seed(seat, { ...w.world.db.read(seat), allocatedEmailAt: new Date("2026-11-17T18:30:00Z") });
    w.at(AFTER);
    const week = (await w.overview("chloe")).body.weeks.find((each) => each.weekNumber === 3);
    // Nothing of theirs is late that week: no moment late is told against.
    assert.deepEqual([week.work.dueAt, week.work.dueBy], [null, "joined-late"]);
    // CHANGED ON PURPOSE: it read "2 of 3", with the case study not done, for good. The group's session that
    // week took place, whenever they were told, so the week is done on their pages as staff pages read it.
    const rail = railOf((await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK)).html);
    assert.ok(rail.includes("2 of 2 sections done"), rail);
    assert.ok(!rail.includes("Not done"), rail);
    assert.doesNotMatch(caseRowOf(rail), /Next|Done/);
    const home = await w.programmeHome("chloe", EVERYTHING_BUT_THE_MARK);
    assert.match(weekThreeRow(home.text), /Tue 17 Nov · Done/);
    assert.deepEqual(await progressOf("chloe", EVERYTHING_BUT_THE_MARK), [2, 2]);
  });

  test("somebody whose group has no session to date that week: the mark counts as it always did", async () => {
    seedWeek(sectionsWeek());
    givenPackAndCase("chloe");
    // Group B's time taken away: no session to date, so nothing has happened, however late it is.
    const group = `courseGroups/${B}`;
    w.world.db.seed(group, { ...w.world.db.read(group), session: null });
    w.at(AFTER);
    const week = (await w.overview("chloe")).body.weeks.find((each) => each.weekNumber === 3);
    assert.deepEqual([week.work.dueAt, week.work.dueBy], [null, "undated"]);
    const rail = railOf((await w.weekPage("chloe", 3, EVERYTHING_BUT_THE_MARK)).html);
    assert.ok(rail.includes("2 of 3 sections done"), rail);
    assert.ok(rail.includes("Not done yet: Your case study"), rail);
  });

  test("somebody only reading (an admin with no place) reads no count, before or after", async () => {
    seedWeek(sectionsWeek());
    const before = railOf((await w.weekPage("zach", 3)).html);
    w.at(AFTER);
    assert.equal(railOf((await w.weekPage("zach", 3)).html), before);
    assert.doesNotMatch(before, /sections done/);
  });
});

// ---------------------------------------------------------------------------
// 5. The guard
// ---------------------------------------------------------------------------

/** Files that count a person's week and do not ask the rule, each with why. Paths are relative to `src`. */
const NOT_A_PERSONS_OWN_PAGE = new Map([
  ["lib/courses/weekBlocks/progress.ts", "where the counts and the rule after the session are both written"],
  [
    "lib/courses/weekWork/model.ts",
    "staff's count of one person's week (`personWeekProgress`): its done is `weekDone`, which never asks a talk's ready mark, and its N of M is kept exactly as staff read it",
  ],
  [
    "lib/courses/weekWork/waiting.ts",
    "whether a task waits on the facilitator's slip, asked of the needs its caller hands it; a person's own page hands them after the rule",
  ],
]);

describe("5. the guard: every page that works out a person's own done asks the one rule", () => {
  const COUNTS = /\b(?:handedTasksDone|handedTaskDone|tasksDone|taskDone)\(/;
  const ASKS = /\b(?:neededAfterSession|handedAfterSession)\(/;
  const rel = (file) => file.slice(SRC.length + 1).split("\\").join("/");

  test("each file that counts a person's own week asks it, or is listed with why", () => {
    const unasked = [];
    const counting = new Set();
    for (const file of walkSource(SRC)) {
      const code = stripSource(readFileSync(file, "utf8"));
      if (!COUNTS.test(code)) continue;
      counting.add(rel(file));
      if (!ASKS.test(code) && !NOT_A_PERSONS_OWN_PAGE.has(rel(file))) unasked.push(rel(file));
    }
    assert.deepEqual(unasked, [], "these count a person's week without asking what it needs after the session (`neededAfterSession`)");
    for (const [path, why] of NOT_A_PERSONS_OWN_PAGE) {
      assert.ok(counting.has(path), `listed and no longer counts a week: ${path}`);
      assert.ok(why.trim().length > 20, `no reason given for ${path}`);
    }
    assert.ok(counting.size >= 8, `only ${counting.size} files count a week: the pattern has stopped matching`);
  });

  test("the rule is written once, and the programme page hands its card whether the session has happened", () => {
    const defined = [];
    for (const file of walkSource(SRC)) {
      if (/export function neededAfterSession\b/.test(readFileSync(file, "utf8"))) defined.push(rel(file));
    }
    assert.deepEqual(defined, ["lib/courses/weekBlocks/progress.ts"]);
    const runHome = stripSource(readFileSync(join(SRC, "features", "courses", "RunHomeView.tsx"), "utf8"));
    assert.match(runHome, /<ThisWeekCard[^>]*sessionHeld=\{sessionHeldOf\(thisDoc\?\.work \?\? null, now\)\}/s);
  });

  /** Files that ask the rule and are handed whether the session has happened by their caller, each with who asks. */
  const HANDED_THE_FACT = new Map([["features/courses/weekly/ThisWeekCardView.tsx", "the programme page (RunHomeView.tsx) asks sessionHeldOf and hands the card its answer"]]);

  test("whether the session has happened is asked in one place, by every page that asks the rule", () => {
    const ASKS_HELD = /\bsessionHeldOf\(/;
    const defined = [];
    const unasked = [];
    const asking = new Set();
    for (const file of walkSource(SRC)) {
      const raw = readFileSync(file, "utf8");
      if (/export function sessionHeldOf\b/.test(raw)) defined.push(rel(file));
      const code = stripSource(raw);
      // Nobody works the moment out for themselves: that misses somebody told their group after it started.
      assert.doesNotMatch(code, /sessionHasStarted\(\s*dueOfWire\(/, `${rel(file)} works out whether the session has happened without sessionHeldOf`);
      if (!ASKS.test(code) || rel(file) === "lib/courses/weekBlocks/progress.ts") continue;
      asking.add(rel(file));
      if (!ASKS_HELD.test(code) && !HANDED_THE_FACT.has(rel(file))) unasked.push(rel(file));
    }
    assert.deepEqual(defined, ["lib/courses/weekWork/pageFacts.ts"]);
    assert.deepEqual(unasked, [], "these ask the rule after the session without asking whether it has happened (`sessionHeldOf`)");
    for (const [path, why] of HANDED_THE_FACT) {
      assert.ok(asking.has(path), `listed and no longer asks the rule: ${path}`);
      assert.ok(why.trim().length > 20, `no reason given for ${path}`);
    }
    // The week page, the programme page's list of weeks and its card's caller, Home's card and the progress page.
    for (const path of [
      "features/courses/weekBlocks/BlockWeek.tsx",
      "features/courses/weekly/weekRows.ts",
      "features/courses/RunHomeView.tsx",
      "app/(app)/dashboard/HomeProgramme.tsx",
      "app/(app)/learn/[runId]/progress/ProgressBody.tsx",
    ]) {
      assert.match(stripSource(readFileSync(join(SRC, ...path.split("/")), "utf8")), ASKS_HELD, path);
    }
  });
});
