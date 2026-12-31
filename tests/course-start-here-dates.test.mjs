/**
 * START HERE'S DATES, NAMED AND NEVER TYPED: a few names in braces in Start
 * here's words (`{first day}`), stored as words, refused by the check when
 * the name is unknown, and filled as each page that draws Start here draws
 * it, from the course's own dates (`src/lib/courses/guide/slots.ts`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The pages' world is `tests/lib/intakeHubWorld.mjs`: Spring 2027's AGI
 * Strategy intake names the AGI course's Spring run, Tess leads it, Mo is
 * told a place in Spring Tuesdays (Fern facilitates). Laid on here: the run
 * under way with three taught weeks and a break between the second and the
 * third, and a Start here that names every slot.
 *
 * Held:
 *  1. THE FILL: every slot with the run's dates set, with none set, across a
 *     break; the weekday slots in full; `{due time}` for both kinds of
 *     day-before setting and for no course; a name in braces it does not
 *     know never filled; a block of code as written.
 *  2. THE CHECK refuses a name in braces it does not know, with the names it
 *     knows, at the loader's read and at the editor's Save; braces round
 *     anything else are words.
 *  3. THE ROUND TRIP: Start here with slots through Copy as Markdown and the
 *     loader's read, unchanged; a copy of the run carries the slots, never a
 *     date.
 *  4. THE PAGES: the member's Start here and See it as's, filled; a Start
 *     here with no slot drawn exactly as stored.
 *  5. ONE FILLER: both Start here pages fill through `fillStartHere`; every
 *     module that imports the slots module is listed with why; and every
 *     caller of Start here's three readers (`readRunStartHere`,
 *     `loadRunGuide`, `runGuideFields`) is listed as filling the words,
 *     keeping the names on purpose, or reading none of them, each held to
 *     its kind by its own code.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { startHereDoc } from "./lib/guideFixture.mjs";
import { SPRING, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { COURSE, makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const rel = (file) => relative(ROOT, file).split(sep).join("/");

/** Mon 1 Feb 2027, noon in London: before the Spring run's first week. */
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__startHereDates");
const { world, loadTs, draw } = w;

const S = await loadTs(join("lib", "courses", "guide", "slots.ts"));
const M = await loadTs(join("lib", "courses", "guide", "model.ts"));
const md = await loadTs(join("lib", "courses", "guide", "markdown.ts"));
const { pageProblems } = await loadTs(join("lib", "courses", "guide", "pageSave.ts"));
const LearnStartHere = (await loadTs(join("app", "(app)", "learn", "[runId]", "start-here", "page.tsx"))).default;
const SeeAsStartHere = (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "start-here", "page.tsx"))).default;

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });
const week = (n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` });
const PLAN = [week(1), week(2), { kind: "break", label: "A week off" }, week(3)];

/** A Start here that names every slot, in each place a slot can stand, and one name it does not know inside code. */
function datedStartHere() {
  const doc = startHereDoc();
  return {
    ...doc,
    lead: [p(run("The course starts on "), run("{first day}", { bold: true }), run(" and ends on {last day}."))],
    sections: [
      { heading: "From {first day}", level: 2, body: [p(run("Each week runs from {week starts} to {week ends}."))] },
      {
        heading: "Written work",
        level: 3,
        body: [
          { type: "ul", items: [{ runs: [run("Send it by {due time} the day before.")] }] },
          { type: "table", header: [{ runs: [run("When")] }, { runs: [run("What")] }], rows: [{ cells: [{ runs: [run("{First Day}")] }, { runs: [run("The first evening")] }] }] },
          { type: "code", lang: "", text: "{first day} stays {as typed}" },
        ],
      },
    ],
    credit: [run("Adapted from a guide written before {last day}.")],
  };
}

// ---------------------------------------------------------------------------
// 1. The fill
// ---------------------------------------------------------------------------

describe("1. the fill, from the course's own dates", () => {
  test("every slot, the run's dates set, a break counted where the week maths counts it", () => {
    // Wed 7 May 2031; week 3 opens on the fourth slot (Wed 28 May), so the last day is Tue 3 Jun.
    const facts = S.startHereFacts({ startDate: "2031-05-07", weekPlan: PLAN }, { dayBeforeTime: "12:00" });
    assert.deepEqual(facts, { "first day": "Wed 7 May", "last day": "Tue 3 Jun", "week starts": "Wednesday", "week ends": "Tuesday", "due time": "noon" });
  });

  test("a plan whose first entry is a break: the first day is week 1's slot, not the start date", () => {
    const facts = S.startHereFacts({ startDate: "2031-05-07", weekPlan: [{ kind: "break", label: "Before" }, week(1)] }, null);
    assert.equal(facts["first day"], "Wed 14 May");
    assert.equal(facts["last day"], "Tue 20 May");
  });

  test("no start date yet: every slot reads as its plain words, never a date", () => {
    const facts = S.startHereFacts({ startDate: "", weekPlan: PLAN }, null);
    assert.deepEqual(facts, { "first day": null, "last day": null, "week starts": null, "week ends": null, "due time": null });
    const filled = S.fillStartHere(datedStartHere(), facts);
    assert.deepEqual(filled.lead, [p(run("The course starts on "), run("your first week", { bold: true }), run(" and ends on your last week."))]);
    assert.equal(filled.sections[0].body[0].runs[0].text, "Each week runs from the first day of each week to the last day of each week.");
    assert.equal(filled.sections[1].body[0].items[0].runs[0].text, "Send it by the time your week’s page gives the day before.");
  });

  test("a plan with no taught week: no first or last day, the weekdays from the start date", () => {
    const facts = S.startHereFacts({ startDate: "2031-05-07", weekPlan: [] }, null);
    assert.deepEqual([facts["first day"], facts["last day"], facts["week starts"], facts["week ends"]], [null, null, "Wednesday", "Tuesday"]);
  });

  test("the time for work due the day before: the course's own, in the house's words", () => {
    const due = (course) => S.startHereFacts({ startDate: "2031-05-07", weekPlan: PLAN }, course)["due time"];
    assert.equal(due({ dayBeforeTime: "12:00" }), "noon");
    assert.equal(due({ dayBeforeTime: "09:45" }), "9:45am");
    assert.equal(due({ dayBeforeTime: null }), "the end of the day");
    assert.equal(due(null), null, "no course to read it from: the plain words");
  });

  test("each place a slot stands is filled; code is shown as written; the stored document is not changed", () => {
    const stored = datedStartHere();
    const before = JSON.stringify(stored);
    const facts = S.startHereFacts({ startDate: "2031-05-07", weekPlan: PLAN }, { dayBeforeTime: null });
    const filled = S.fillStartHere(stored, facts);
    assert.equal(JSON.stringify(stored), before, "the stored document is untouched");
    assert.deepEqual(filled.lead, [p(run("The course starts on "), run("Wed 7 May", { bold: true }), run(" and ends on Tue 3 Jun."))]);
    assert.equal(filled.sections[0].heading, "From Wed 7 May");
    assert.equal(filled.sections[0].body[0].runs[0].text, "Each week runs from Wednesday to Tuesday.");
    assert.equal(filled.sections[1].body[0].items[0].runs[0].text, "Send it by the end of the day the day before.");
    assert.equal(filled.sections[1].body[1].rows[0].cells[0].runs[0].text, "Wed 7 May", "case and spaces aside");
    assert.deepEqual(filled.sections[1].body[2], { type: "code", lang: "", text: "{first day} stays {as typed}" });
    assert.deepEqual(filled.credit, [run("Adapted from a guide written before Tue 3 Jun.")]);
    assert.equal(filled.title, stored.title);
  });

  test("a name it does not know is never filled, and braces round anything else are words", () => {
    const facts = S.startHereFacts({ startDate: "2031-05-07", weekPlan: PLAN }, null);
    const doc = { ...startHereDoc(), lead: [p(run("From {first week} to {A, B} and {2}."))] };
    assert.deepEqual(S.fillStartHere(doc, facts).lead, doc.lead);
  });

  test("a Start here with no slot is drawn exactly as stored, whatever the facts", () => {
    for (const facts of [S.startHereFacts({ startDate: "2031-05-07", weekPlan: PLAN }, { dayBeforeTime: "09:00" }), S.startHereFacts({ startDate: "", weekPlan: [] }, null)]) {
      assert.deepEqual(S.fillStartHere(startHereDoc(), facts), startHereDoc());
    }
  });
});

// ---------------------------------------------------------------------------
// 2. The check
// ---------------------------------------------------------------------------

describe("2. the check refuses a name in braces it does not know", () => {
  const REFUSAL = "{first week} isn’t a date this page knows. Use {first day}, {last day}, {week starts}, {week ends} or {due time}.";

  test("in the words, in a heading, in a table's cell and in the credit line; never in code", () => {
    for (const doc of [
      { ...startHereDoc(), lead: [p(run("From {first week}."))] },
      { ...startHereDoc(), sections: [{ heading: "From {first week}", level: 2, body: [] }] },
      { ...startHereDoc(), sections: [{ heading: "When", level: 2, body: [{ type: "table", header: [{ runs: [run("{first week}")] }], rows: [] }] }] },
      { ...startHereDoc(), credit: [run("Adapted from {first week}.")] },
    ]) {
      assert.ok(M.startHereProblems(doc).includes(REFUSAL), JSON.stringify(M.startHereProblems(doc)));
    }
    assert.deepEqual(M.startHereProblems({ ...startHereDoc(), sections: [{ heading: "Code", level: 2, body: [{ type: "code", lang: "", text: "{first week}" }] }] }), []);
  });

  test("every slot it knows, in any case, and braces round anything else pass", () => {
    assert.deepEqual(M.startHereProblems(datedStartHere()), []);
    assert.deepEqual(M.startHereProblems({ ...startHereDoc(), lead: [p(run("Pick {A, B}, or {2}, or $x^{2}$."))] }), []);
  });

  test("refused at the loader's read and at the editor's Save, in the same sentence", () => {
    const pasted = `# A guide\n\nFrom {first week}.\n\n## A section\n\nWords.\n`;
    assert.ok(md.readStartHereMarkdown(pasted).problems.includes(REFUSAL));
    const page = { ...startHereDoc(), lead: [p(run("From {first week}."))] };
    assert.deepEqual(pageProblems("start-here", page), [REFUSAL]);
  });
});

// ---------------------------------------------------------------------------
// 3. The round trip
// ---------------------------------------------------------------------------

describe("3. a slot travels as words, never as a date", () => {
  test("Copy as Markdown writes each slot as it is stored, and the loader reads the same document back", () => {
    const doc = datedStartHere();
    const markdown = md.startHereToMarkdown(doc);
    for (const slot of ["{first day}", "{last day}", "{week starts}", "{week ends}", "{due time}", "{First Day}"]) assert.ok(markdown.includes(slot), slot);
    const read = md.readStartHereMarkdown(markdown);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.doc, doc);
  });

  test("a copy of the run carries the slots, never a date", () => {
    const copied = M.runGuideFields({ startDate: "2031-05-07", weekPlan: PLAN, startHere: datedStartHere() });
    assert.deepEqual(copied.startHere, datedStartHere());
    assert.ok(!JSON.stringify(copied).includes("May"), "no date in the copy");
  });
});

// ---------------------------------------------------------------------------
// 4. The pages
// ---------------------------------------------------------------------------

describe("4. both pages that draw Start here fill it, as the participant reads it", () => {
  const RUN_PATH = `courseRuns/${SPRING}`;
  beforeEach(() => {
    mock.timers.setTime(NOW.getTime());
    const seed = intakeHubSeed();
    seed[RUN_PATH] = { ...seed[RUN_PATH], status: "running", weekPlan: PLAN, startHere: datedStartHere() };
    seed[`courses/${COURSE.agi}`] = { ...seed[`courses/${COURSE.agi}`], dayBeforeDueTime: "12:00" };
    w.reset(seed);
  });

  // The Spring run starts on Mon 8 Feb 2027; week 3 opens after the break, on Mon 1 Mar, so its last day is Sun 7 Mar.
  const FILLED = ["The course starts on Mon 8 Feb and ends on Sun 7 Mar.", "From Mon 8 Feb", "Each week runs from Monday to Sunday.", "Send it by noon the day before.", "Adapted from a guide written before Sun 7 Mar."];

  test("the member's Start here, as somebody with a place", async () => {
    const page = await draw("mo", LearnStartHere, { runId: SPRING });
    assert.equal(page.to, null);
    for (const said of FILLED) assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}\n${page.text.slice(0, 900)}`);
    assert.ok(!/\{(first|last) day\}|\{week (starts|ends)\}|\{due time\}/.test(page.text.replace("{first day} stays {as typed}", "")), "no slot is drawn as its name");
    assert.ok(page.text.includes("{first day} stays {as typed}"), "code as written");
  });

  test("See it as a participant, for the intake's lead and an admin: the same dates", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, SeeAsStartHere, { runId: SPRING, role: "participant" }, { searchParams: { group: TUESDAYS } });
      assert.equal(page.to, null, who);
      for (const said of FILLED) assert.ok(page.text.includes(said), `${who}: missing ${JSON.stringify(said)}\n${page.text.slice(0, 900)}`);
    }
  });

  test("before the course has a start date: the plain words, on both pages", async () => {
    world.db.poke(RUN_PATH, { startDate: "" });
    const member = await draw("mo", LearnStartHere, { runId: SPRING });
    const seeAs = await draw("tess", SeeAsStartHere, { runId: SPRING, role: "participant" }, { searchParams: { group: TUESDAYS } });
    for (const page of [member, seeAs]) {
      assert.equal(page.to, null);
      assert.ok(page.text.includes("The course starts on your first week and ends on your last week."), page.text.slice(0, 900));
      assert.ok(page.text.includes("Each week runs from the first day of each week to the last day of each week."), page.text.slice(0, 900));
    }
  });

  test("a Start here with no slot draws exactly as it is stored", async () => {
    world.db.poke(RUN_PATH, { startHere: startHereDoc() });
    const page = await draw("mo", LearnStartHere, { runId: SPRING });
    const StartHere = (await loadTs(join("features", "courses", "guide", "StartHere.tsx"))).default;
    assert.equal(page.element.type, StartHere);
    assert.deepEqual(page.element.props.doc, startHereDoc());
  });
});

// ---------------------------------------------------------------------------
// 5. One filler
// ---------------------------------------------------------------------------

/**
 * Every module that reads a slot's name out of Start here's words, each with
 * why. Checked both ways: a module importing the slots module that is not
 * listed fails, and a listed one that no longer imports it fails.
 */
const SLOT_READERS = new Map([
  ["src/lib/courses/guide/model.ts", "Start here's check: a name in braces it does not know is refused, with the names it knows"],
  ["src/lib/courses/guide/load.ts", "the facts for a page: the course's day-before time is read only when Start here names {due time}"],
  ["src/app/(app)/learn/[runId]/start-here/page.tsx", "the member's Start here: each slot filled as the page draws, through fillStartHere"],
  ["src/app/(app)/see-as/[runId]/[role]/start-here/page.tsx", "See it as's Start here: each slot filled as the member's page fills it, through fillStartHere"],
  ["src/lib/courses/weekEditor/coursePageDoc.ts", "the editor's converter: a slot in the stored words goes into the editor as a node of its own, and comes out as its name"],
  ["src/features/courses/weekEditor/coursePageSchema.ts", "the editor's date node draws its chip by the slot it names, and a name typed by hand becomes one; never filled into the words"],
  ["src/features/courses/weekEditor/coursePage/StartHereWords.tsx", "the toolbar's Date from the course: the five in order, each chip's words from the course's facts, put in by name"],
  ["src/features/courses/weekEditor/coursePage/open.ts", "the editor's page: each date as a participant reads it now, for the chips, from the run and its course"],
]);

/** The two pages that draw Start here, each filling it through the one filler. */
const START_HERE_PAGES = ["src/app/(app)/learn/[runId]/start-here/page.tsx", "src/app/(app)/see-as/[runId]/[role]/start-here/page.tsx"];

const SLOTS = "src/lib/courses/guide/slots";

/** Where an import specifier of `path` leads, without its extension: `@/` is `src/`. */
function resolved(path, spec) {
  if (spec.startsWith("@/")) return `src/${spec.slice(2)}`;
  if (!spec.startsWith(".")) return spec;
  return rel(join(ROOT, dirname(path), spec));
}

function slotImporters() {
  const out = [];
  for (const file of walkSource(SRC)) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const path = rel(file);
    if (path === `${SLOTS}.ts`) continue;
    const source = readFileSync(file, "utf8");
    // A type alone carries no code: an `import type` reads no slot.
    const code = source.replace(/\bimport\s+type\s[^;]*?\bfrom\s*["'][^"']+["']/g, "");
    const specs = [...code.matchAll(/\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2]);
    if (specs.some((spec) => resolved(path, spec).replace(/\.tsx?$/, "") === SLOTS)) out.push(path);
  }
  return out.sort();
}

/**
 * Every module that calls one of Start here's three readers (`readRunStartHere`, `loadRunGuide`,
 * `runGuideFields`), as what it does with the words: FILLS them through `fillStartHere` before they are drawn;
 * KEEPS the names on purpose (a copy, the Markdown, the editor, the Save's own read: never filled, so no date is
 * carried or stored); or reads NO WORDS of Start here (whether it exists, or the Glossary alone). Checked both
 * ways, and each kind against the module's own code: one that fills calls `fillStartHere`, one that keeps never
 * does, and one that reads no words neither fills nor reads Start here's document.
 */
const START_HERE_CALLERS = new Map([
  ["src/app/(app)/learn/[runId]/start-here/page.tsx", ["fills", "the member's Start here, drawn from the run's stored words with each slot filled"]],
  ["src/app/(app)/see-as/[runId]/[role]/start-here/page.tsx", ["fills", "See it as's Start here, drawn as the member's page draws it, each slot filled"]],
  ["src/app/(app)/learn/[runId]/glossary/page.tsx", ["none", "the member's Glossary: the run's guide read for the Glossary alone, Start here's words never drawn"]],
  ["src/app/(app)/see-as/[runId]/[role]/glossary/page.tsx", ["none", "See it as's Glossary: the run's guide read for the Glossary alone, Start here's words never drawn"]],
  ["src/lib/courses/weeksTab/documents.ts", ["none", "the Weeks tab's Course pages card: only whether the run has a Start here, for the card's row and its line"]],
  ["src/lib/courses/guide/load.ts", ["keeps", "hands the stored words, names and all, to the pages above that called it; guideLinksOf reads only whether Start here exists"]],
  ["src/lib/courses/guide/model.ts", ["keeps", "the one copy (runGuideFields) reads the stored words through the one reader and carries them on as stored, names and all"]],
  ["src/app/api/courses/runs/[runId]/guide/[doc]/route.ts", ["keeps", "an admin's Copy as Markdown and the loader's read compare and write the stored words, each slot as its name in braces"]],
  ["src/app/api/courses/runs/[runId]/guide/[doc]/save/route.ts", ["keeps", "the Save reads the stored page for its mark and stores what the editor sent, each slot as its name"]],
  ["src/features/courses/weekEditor/coursePage/open.ts", ["keeps", "the editor's page: the stored words with their names, which the editor draws as chips and saves as names"]],
  ["src/app/api/courses/[courseId]/templates/route.ts", ["keeps", "a template saved from a run carries the run's Start here as stored, so the next course fills it with its own dates"]],
  ["src/app/api/courses/runs/[runId]/apply-template/route.ts", ["keeps", "a template applied to a run carries its Start here as stored, so the run fills it with its own dates"]],
  ["src/app/api/courses/runs/[runId]/clone-weeks/route.ts", ["keeps", "a copy of a run's weeks forward carries its Start here as stored, so the next run fills it with its own dates"]],
  ["src/lib/courses/weekEdit/startFrom.ts", ["keeps", "Start from another term carries the earlier term's Start here as stored, so this term fills it with its own dates"]],
]);

const READER_CALL = /\b(?:readRunStartHere|loadRunGuide|runGuideFields)\s*\(/;

/** A module's code with its comments taken out and the three readers' own definitions set aside. */
function codeOf(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1")
    .replace(/\bfunction\s+(?:readRunStartHere|loadRunGuide|runGuideFields)\s*\(/g, "function defined(");
}

/** Whether a module's code does with Start here's words what its kind says. */
function kindHolds(kind, code) {
  const fills = /\bfillStartHere\s*\(/.test(code);
  if (kind === "fills") return fills;
  if (kind === "keeps") return !fills;
  // No words: never fills, never reads the guide's Start here, and asks the one reader only whether there is one.
  return !fills && !/\bguide\.startHere\b/.test(code) && !/\breadRunStartHere\([^)]*\)(?!\s*!==\s*null)/.test(code);
}

function startHereCallers() {
  const out = [];
  for (const file of walkSource(SRC)) {
    const path = rel(file);
    if (READER_CALL.test(codeOf(readFileSync(file, "utf8")))) out.push(path);
  }
  return out.sort();
}

describe("5. one filler, and every reader of a slot's name listed", () => {
  test("both pages that draw Start here fill it through fillStartHere, and hand the drawing the filled document", () => {
    for (const path of START_HERE_PAGES) {
      const source = readFileSync(join(ROOT, path), "utf8");
      assert.match(source, /\bfillStartHere\(guide\.startHere,/, path);
      assert.match(source, /doc=\{startHere\}/, `${path}: the drawing is handed the filled document`);
    }
  });

  test("the drawing itself never reads a slot: it draws what it is handed", () => {
    const source = readFileSync(join(SRC, "features", "courses", "guide", "StartHere.tsx"), "utf8");
    assert.doesNotMatch(source, /guide\/slots|fillStartHere|slotPieces/);
  });

  test("every module that imports the slots module is listed with why, and every listed one still does", () => {
    assert.deepEqual(slotImporters(), [...SLOT_READERS.keys()].sort());
    for (const [path, why] of SLOT_READERS) assert.ok(why.length > 40, path);
  });

  test("red: a module reading a slot that is not listed is caught, and a listed one that stopped is caught", () => {
    const listed = new Set(SLOT_READERS.keys());
    const found = [...slotImporters(), "src/features/elsewhere/Reads.tsx"];
    assert.deepEqual(found.filter((path) => !listed.has(path)), ["src/features/elsewhere/Reads.tsx"]);
    const dropped = slotImporters().filter((path) => path !== "src/lib/courses/guide/load.ts");
    assert.deepEqual([...listed].filter((path) => !dropped.includes(path)), ["src/lib/courses/guide/load.ts"]);
  });

  test("every caller of Start here's three readers is listed as filling, keeping the names on purpose, or reading no words, and each does what it is listed as", () => {
    assert.deepEqual(startHereCallers(), [...START_HERE_CALLERS.keys()].sort());
    for (const [path, [kind, why]] of START_HERE_CALLERS) {
      assert.ok(["fills", "keeps", "none"].includes(kind), path);
      assert.ok(why.length > 40, path);
      assert.ok(kindHolds(kind, codeOf(readFileSync(join(ROOT, path), "utf8"))), `${path} is listed as "${kind}" and its code does otherwise`);
    }
    // Both pages that draw Start here are listed as filling it.
    for (const path of START_HERE_PAGES) assert.equal(START_HERE_CALLERS.get(path)?.[0], "fills", path);
  });

  test("red: a caller that is not listed, a listed one that stopped, and a caller that does other than its kind are each caught", () => {
    const listed = new Set(START_HERE_CALLERS.keys());
    const found = [...startHereCallers(), "src/features/elsewhere/QuotesStartHere.tsx"];
    assert.deepEqual(found.filter((path) => !listed.has(path)), ["src/features/elsewhere/QuotesStartHere.tsx"]);
    const dropped = startHereCallers().filter((path) => path !== "src/lib/courses/weeksTab/documents.ts");
    assert.deepEqual([...listed].filter((path) => !dropped.includes(path)), ["src/lib/courses/weeksTab/documents.ts"]);
    // A reader in a comment, or a reader's own definition, is no call.
    assert.equal(READER_CALL.test(codeOf("// readRunStartHere(run)\n/* loadRunGuide(db, id) */\nexport function runGuideFields(run) {}")), false);
    assert.equal(READER_CALL.test(codeOf("const doc = readRunStartHere(run);")), true);
    // An email that quotes Start here's words unfilled, listed as filling or as reading no words: caught.
    const quotes = codeOf("const guide = await loadRunGuide(db, runId);\nsend(guide.startHere);");
    assert.equal(kindHolds("fills", quotes), false);
    assert.equal(kindHolds("none", quotes), false);
    assert.equal(kindHolds("none", codeOf("const words = readRunStartHere(run);")), false);
    assert.equal(kindHolds("none", codeOf("const has = readRunStartHere(run) !== null;")), true);
    // A copy that filled the words (and so would carry a date onto the next term), listed as keeping them: caught.
    assert.equal(kindHolds("keeps", codeOf("const startHere = fillStartHere(readRunStartHere(run), facts);")), false);
  });
});
