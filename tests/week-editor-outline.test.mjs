/**
 * AN INTAKE'S WEEKS TAB AS ITS OUTLINE: each week's sections and minutes,
 * what a draft lacks by name, whether participants can open it, who has it
 * open in the editor, and Edit or Read it.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the Weeks tab's (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI
 * Strategy programme names its run on a combined form, Claudia leads it)
 * with Spring 2027 beside it (`termDoc` in `tests/lib/perCourseTermWorld.mjs`):
 * the AGI Strategy intake names the AGI course's Spring run, Tess leads it
 * and Lloyd reviews it, and the term's other intake is Nadia's. The Spring
 * run's plan has two weeks; week 1 is written in sections and not published,
 * week 2 has no page.
 *
 * Held:
 *  1. EACH ROW, FROM ITS STORED WEEK (`outlineFactsOf`, pure): a week with no
 *     page, one with nothing in it, a draft lacking minutes in a section and
 *     for one reading of several, a week whose block that takes time has no
 *     minutes ("so far"), a ready week (open to participants), a week written
 *     the older way, and the tree's own week fixtures. What a draft lacks is
 *     `missingOf`'s list, its short words, and the short and the long words
 *     come from the same loop: one thing each, the same block, the same
 *     section. Whether participants can open a week is exactly the one
 *     function's answer (`weekOpensTo`), on a run of either kind.
 *  2. THE GUARDS: one place builds a sentence about what a week lacks
 *     (`missing.ts`), walked over `src` both ways with a reason per entry;
 *     and the outline's open line is drawn only from `weekOpensTo`, with no
 *     test of its own on a stored flag or a date.
 *  3. THE PAGE, AS EACH READER: the intake's lead sees the outline with no
 *     facilitators' column and the line saying why; an admin sees the column
 *     from the course's guide; the lead of the term's other intake and the
 *     intake's reviewer are given today's refusals; a member is sent away. A
 *     week somebody else holds says who and offers Read it; a hold that has
 *     expired, or the reader's own, says neither. A combined form's tab draws
 *     its list as before. Drawing writes nothing. Every link's name begins
 *     with the words drawn on it, then the week, and no two share one; a
 *     hold by an account that is gone names nobody; an admin is told "No
 *     plan yet" only where the guide was read; the plan's controls, with a
 *     break, are drawn only where the route takes them; the head comes
 *     first, then the weeks, then the course's documents; and the outline
 *     reads only the locks beside the week documents the tab's loader read.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, INTAKE, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { AGI, COURSE, NOW, ROUND, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorOutline");
const { world, draw, tabsPage, call, courseRoute, loadTs } = w;

const WeeksTab = await tabsPage("weeks", "page.tsx");
const planRoute = await courseRoute("runs", "[runId]", "week-plan");
const { planKeyOf } = await loadTs(join("lib", "courses", "weekPlanEdit", "model.ts"));
const { ADD_A_BREAK, ADD_A_WEEK, WEEK_PLAN_READ_ONLY } = await loadTs(join("lib", "courses", "weekPlanEdit", "words.ts"));
const { DOCUMENTS_TITLE, WEEKS_TAB } = await loadTs(join("lib", "courses", "weeksTab", "words.ts"));
const { COURSE_PAGES_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));
const { loadOutline, outlineFactsOf } = await loadTs(join("lib", "courses", "weeksTab", "outline.ts"));
const { OUTLINE_WORDS, MISSING_SHORT } = await loadTs(join("lib", "courses", "weeksTab", "outlineWords.ts"));
const { missingOf } = await loadTs(join("lib", "courses", "weekEditor", "missing.ts"));
const { weekMinutesWords } = await loadTs(join("lib", "courses", "weekEditor", "outline.ts"));
const { READY_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "ready.ts"));
const { normalizeCourseWeek } = await loadTs(join("lib", "firestore", "courses.ts"));
const { weekOpensTo } = await loadTs(join("lib", "courses", "weekOpens.ts"));
const { editWeekPath } = await loadTs(join("lib", "courses", "weekEditor", "paths.ts"));
const { copyWeeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const { LOCK_TTL_MS } = await loadTs(join("lib", "courses", "weekEdit", "lock.ts"));
const { accountNamesOf, nameForViewer } = await loadTs(join("lib", "names", "staffName.ts"));

const SPRING = RUN.agiSpring;
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const PARAMS = { roundId: TERM, programmeId: INTAKE };
const WEEK_TITLE = "Looking inside a made-up model";
const NO_PROGRAMME = "There is no programme here";
/** The course's guide holds week 1's session plan: the admin's column says so. */
const GUIDE_W1_PLAN = `courseFacilitatorGuide/${COURSE.agi}__w01-plan`;
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");

const p = (text) => ({ type: "p", runs: [{ text }] });
const reading = (id, title, minutes) => ({ id, type: "source", kind: "read", lead: "", title, url: `https://example.com/${id}`, by: "", date: "", time: "", compute: "", note: [], minutes });
const answer = (id, question) => ({ id, type: "writtenAnswer", prompt: question ? [p(question)] : [], boxes: [], guidance: [], words: null, due: "before" });
const section = (id, title, blocks) => ({ id, type: "part", title, time: "", framing: [], blocks });

/** A week as the store keeps it, read as every reader reads it. */
const stored = (over = {}) => normalizeCourseWeek("w01", { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: "A made-up week", ...over });

/** The intake's world: Autumn as the Weeks tab's suites have it, Spring 2027 beside it, its week 1 in sections. */
function outlineSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  seed["users/fern"] = account("fern", "Fern Adler");
  seed["users/mo"] = account("mo", "Mo Lindgren");
  seed[`courseGroups/agi-spring-2027-tuesdays__grp00009`] = groupDoc({
    runId: SPRING,
    name: "Spring Tuesdays",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S1", meetingUrl: null, notes: "" },
  });
  seed[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: WEEK_TITLE, blocks: sectionedWeekBlocks() };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(outlineSeed());
  // The term's other intake's lead reviews on the term, so the admissions pages' gate admits her to its pages.
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));

/** Each week's row of the outline, in the words a screen reader is given. */
function rowsOf(html) {
  return [...html.matchAll(/<li class="row[^"]*">(.*?)<\/li>/g)].map((m) =>
    m[1]
      .replace(/<span aria-hidden="true">[^<]*<\/span>/g, " ")
      .replace(/<span[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

/** A hold on week 1 by `uid`, last kept alive `ago` milliseconds before `from` (the world's now). */
function holdWeekOne(uid, ago, from = NOW) {
  const at = new Date(from.getTime() - ago);
  world.db.seed(`${W1}/editLock/current`, { holderUid: uid, since: at, keptAt: at });
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Every link in the outline's list of weeks: its name (`aria-label`) and the words drawn on it. */
function linksOf(html) {
  const list = /<ol aria-label="Weeks, in order"[^>]*>([\s\S]*?)<\/ol>/.exec(html);
  assert.ok(list, "the outline's list is drawn");
  return [...list[1].matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    name: /aria-label="([^"]*)"/.exec(m[1])?.[1] ?? null,
    drawn: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
  }));
}

/** Week 1's first session (the Spring run's Tuesday group, Tue of its first week, 6pm) is past, week 2's is not. */
const AFTER_WEEK_ONE = new Date("2027-02-10T12:00:00Z");

// ---------------------------------------------------------------------------

describe("1. each week's row, from its stored week", () => {
  test("a week with no page, and a page with nothing in it, say there is nothing in it and are empty", () => {
    assert.deepEqual(outlineFactsOf(null, true), { title: "", contents: OUTLINE_WORDS.nothingInIt, state: "empty", missing: null, open: false });
    assert.deepEqual(outlineFactsOf(stored({ blocks: [] }), true), { title: "A made-up week", contents: "Nothing in it", state: "empty", missing: null, open: false });
  });

  test("a draft says its sections and minutes so far, and what it lacks by name in the editor's order", () => {
    const week = stored({ blocks: [section("pt-a", "One", [reading("s-a", "A first piece", null)]), section("pt-b", "Two", [reading("s-b", "A second piece", 20)])] });
    assert.deepEqual(outlineFactsOf(week, true), {
      title: "A made-up week",
      contents: "2 sections · 20 min so far",
      state: "draft",
      missing: "1 thing missing: minutes in section 1",
      open: false,
    });
    const several = stored({
      blocks: [
        section("pt-a", "One", [reading("s-a", "A first piece", 20), reading("s-b", "A second piece", null)]),
        section("pt-b", "Two", [reading("s-c", "A third piece", 15)]),
        section("pt-c", "Three", [reading("s-d", "A fourth piece", null)]),
      ],
    });
    assert.deepEqual(outlineFactsOf(several, true).missing, "2 things missing: minutes for a reading in section 1, minutes in section 3");
    assert.equal(outlineFactsOf(several, true).contents, "3 sections · 35 min so far");
  });

  test("a week whose blocks all sit outside any section says No sections yet where the count would be, never 0 sections", () => {
    const why = { id: "tx-why", type: "text", role: "why", heading: "Why this week", time: "", body: [p("A made-up reason for the week.")] };
    const top = stored({ blocks: [why] });
    assert.equal(top.blocks.length, 1, "the week's top block is kept by the store's reader");
    const facts = outlineFactsOf(top, true);
    assert.equal(facts.contents, `${OUTLINE_WORDS.noSectionsYet} · ${weekMinutesWords(top.blocks)}`, "the minutes words as they are");
    assert.equal(facts.contents, "No sections yet · No minutes yet");
    assert.doesNotMatch(facts.contents, /\b0 sections\b/);
    // A week with nothing in it keeps its own words.
    assert.equal(outlineFactsOf(stored({ blocks: [] }), true).contents, OUTLINE_WORDS.nothingInIt);
  });

  test("a week whose every block that takes time has minutes says them whole; a section's count is singular for one", () => {
    const week = stored({ blocks: [section("pt-a", "One", [reading("s-a", "A first piece", 70)])] });
    assert.deepEqual(outlineFactsOf(week, true), { title: "A made-up week", contents: "1 section · 1 hour 10 min", state: "draft", missing: null, open: false });
    const none = stored({ blocks: [section("pt-a", "One", [reading("s-a", "A first piece", null)])] });
    assert.equal(outlineFactsOf(none, true).contents, "1 section · No minutes yet", "the rail's own words while nothing has minutes");
  });

  test("a ready week is open to participants and lists nothing missing", () => {
    const week = stored({ published: true, ready: true, blocks: [section("pt-a", "One", [reading("s-a", "A first piece", 30)])] });
    assert.deepEqual(outlineFactsOf(week, true), { title: "A made-up week", contents: "1 section · 30 min", state: "ready", missing: null, open: true });
  });

  test("a week written the older way says nothing of sections it does not have", () => {
    const older = stored({ blocks: undefined, materials: [{ id: "m-1", type: "reading", title: "An older piece", url: "https://example.com/older", minutes: 10, required: true, notes: "" }] });
    assert.equal(older.blocks, undefined, "read as a week written before blocks");
    const facts = outlineFactsOf(older, true);
    assert.equal(facts.contents, null);
    assert.equal(facts.state, "draft");
    assert.equal(facts.missing, null);
  });

  test("over the tree's own week fixtures: the contents are the rail's words and the missing line is missingOf's short words, in its order", () => {
    for (const [name, blocks] of [["sectioned", sectionedWeekBlocks()], ["synthetic", syntheticWeekBlocks()]]) {
      const week = stored({ blocks });
      const facts = outlineFactsOf(week, true);
      const sections = week.blocks.filter((block) => block.type === "part").length;
      assert.equal(facts.contents, `${OUTLINE_WORDS.sections(sections)} · ${weekMinutesWords(week.blocks)}`, name);
      const things = missingOf(week.blocks);
      assert.ok(things.length > 0, `${name}: the fixture lacks something`);
      assert.equal(facts.missing, OUTLINE_WORDS.missing(things.map((thing) => thing.short)), name);
      assert.equal(facts.state, "draft", name);
    }
  });

  test("the short and the long words come from the same loop: one thing each, the same block, the same section", () => {
    // Typed in the editor (never stored like this): a written answer with no question in a section, and one at the top.
    const typed = [
      answer("wa-top", ""),
      section("pt-a", "One", [reading("s-a", "A first piece", null), answer("wa-a", "")]),
      section("pt-b", "Two", [reading("s-b", "A second piece", 10), reading("s-c", "A third piece", null)]),
      ...sectionedWeekBlocks(),
    ];
    const things = missingOf(typed);
    assert.ok(things.length >= 4);
    const PAIRS = [
      [/^Section (\d+) has no minutes$/, (n) => MISSING_SHORT.sectionNoMinutes(Number(n))],
      [/^Section (\d+) has no question$/, (n) => MISSING_SHORT.sectionNoQuestion(Number(n))],
      [/^Section (\d+) has (a|the) ([\w -]+) with no minutes$/, (n, article, kind) => `minutes for ${article} ${kind} in section ${n}`],
      [/^A written answer has no question$/, () => MISSING_SHORT.noQuestion],
    ];
    const kinds = new Set();
    for (const thing of things) {
      assert.deepEqual(Object.keys(thing).sort(), ["blockId", "short", "words"], "one field added, nothing else");
      const pair = PAIRS.find(([shape]) => shape.test(thing.words));
      assert.ok(pair, `a long sentence with no short pair: ${thing.words}`);
      const [, ...parts] = pair[0].exec(thing.words);
      assert.equal(thing.short, pair[1](...parts), thing.words);
      kinds.add(pair[0].source);
    }
    assert.equal(kinds.size, PAIRS.length, "every kind of missing thing was seen");
    // The long words are the editor's, unchanged.
    assert.ok(things.some((thing) => thing.words === READY_WORDS.noQuestion));
  });

  test("whether participants can open a week is exactly the one function's answer, on a run of either kind", () => {
    const weeks = [
      null,
      stored({ blocks: [] }),
      stored({ published: true, blocks: [section("pt-a", "One", [reading("s-a", "A piece", 10)])] }),
      stored({ published: true, ready: true, blocks: [section("pt-a", "One", [reading("s-a", "A piece", 10)])] }),
      stored({ published: false, ready: true, blocks: [section("pt-a", "One", [reading("s-a", "A piece", 10)])] }),
    ];
    for (const perCourse of [true, false]) {
      for (const week of weeks) assert.equal(outlineFactsOf(week, perCourse).open, weekOpensTo(week, "participant", perCourse), JSON.stringify([perCourse, week?.published, week?.ready]));
    }
    // On an intake a published week not marked ready is shut; on a combined form the same week is open.
    assert.equal(outlineFactsOf(weeks[2], true).open, false);
    assert.equal(outlineFactsOf(weeks[2], false).open, true);
  });
});

// ---------------------------------------------------------------------------

describe("2. the guards", () => {
  const FILES = new Map([...walkSource(SRC)].map((file) => [inSrc(file), readFileSync(file, "utf8")]));
  const BUILDERS = "sectionNoMinutes|sectionBlockNoMinutes|sectionNoQuestion|noQuestion";
  /** A call of a builder of the words for what a week lacks, by its object, or a builder taken out of its object. */
  const CALLS = new RegExp(`\\b(?:READY_WORDS|MISSING_SHORT)\\s*(?:\\?\\.|\\.)\\s*(?:${BUILDERS})\\b|\\{[^}]*\\b(?:${BUILDERS})\\b[^}]*\\}\\s*=\\s*(?:READY_WORDS|MISSING_SHORT)\\b`);
  /** The sentences' own shapes, long and short, in a string a file writes (comments set aside). */
  const SHAPES = /Section \$\{[^}]*\} has|has no minutes|with no minutes|A written answer has no question|minutes in section|minutes for \$\{|a question in section|a question in a written answer/;

  /** Every file that builds a sentence about what a week lacks, and why. */
  const BUILDS = {
    "lib/courses/weekEditor/missing.ts": "the one list of what a week lacks (missingOf): each thing's long words and its short words, in one loop",
    "lib/courses/weekEditor/words/ready.ts": "defines the long words the editor's panel and its Ready press say, called by missing.ts alone",
    "lib/courses/weeksTab/outlineWords.ts": "defines the short words the Weeks tab's outline lists, called by missing.ts alone",
  };

  function builders(files) {
    const found = [];
    for (const [path, raw] of files) {
      const code = stripSource(raw, { keepStrings: true });
      if (CALLS.test(stripSource(raw)) || SHAPES.test(code)) found.push(path);
    }
    return found.sort();
  }

  test("only missing.ts builds the words, and the two words files define them; each entry still does", () => {
    assert.ok(FILES.size > 400, `only ${FILES.size} files were read`);
    assert.deepEqual(builders(FILES), Object.keys(BUILDS).sort(), "a file builds a sentence about what a week lacks: read missingOf's list instead");
    for (const [path, why] of Object.entries(BUILDS)) assert.ok(why.length > 40, `${path} needs its reason`);
    assert.match(stripSource(FILES.get("lib/courses/weekEditor/missing.ts")), /MISSING_SHORT\.sectionNoMinutes\(/);
    assert.match(stripSource(FILES.get("lib/courses/weekEditor/missing.ts")), /READY_WORDS\.sectionNoMinutes\(/);
  });

  test("red cases: a second builder is found, by a call or by writing the sentence itself", () => {
    const outline = "lib/courses/weeksTab/outline.ts";
    for (const added of [
      "\nexport const own = (n: number) => MISSING_SHORT.sectionNoMinutes(n);\n",
      "\nexport const own = (n: number) => READY_WORDS.sectionNoQuestion(n);\n",
      "\nconst { sectionBlockNoMinutes } = MISSING_SHORT;\n",
      "\nexport const own = (n: number) => `minutes in section ${n}`;\n",
      '\nexport const own = "A written answer has no question";\n',
    ]) {
      const copy = new Map(FILES);
      copy.set(outline, `${FILES.get(outline)}${added}`);
      assert.ok(builders(copy).includes(outline), added);
    }
  });

  /** A test of its own on whether a week is open: the stored flags, or a date. */
  const OWN_OPEN_RULE = /\.published\b|\bpublished\s*[:=!]|\.ready\b|\bweekIsReady\b|\bgetTime\(|\bDate\.now\(|\bnew Date\(|\bdateKey\b|\bstartDate\b|\bfirstSession\b|\bopensAt\b/;

  test("the outline's open line comes from weekOpensTo alone: the loader asks it, holds no rule of its own, and the row draws the line only where it said so", () => {
    const outline = stripSource(FILES.get("lib/courses/weeksTab/outline.ts"));
    assert.match(FILES.get("lib/courses/weeksTab/outline.ts"), /import \{ weekOpensTo \} from "\.\.\/weekOpens";/);
    assert.match(stripSource(FILES.get("lib/courses/weeksTab/outline.ts"), { keepStrings: true }), /\bopen = weekOpensTo\(week, "participant", perCourse\)/);
    assert.doesNotMatch(outline, OWN_OPEN_RULE);
    const rows = stripSource(FILES.get("features/applications/weeks/outline/OutlineWeeks.tsx"));
    const drawn = [...rows.matchAll(/OUTLINE_WORDS\.openToParticipants/g)];
    assert.equal(drawn.length, 1);
    assert.match(rows, /\{row\.open && <span className=\{own\.quiet\}>\{OUTLINE_WORDS\.openToParticipants\}<\/span>\}/);
    assert.doesNotMatch(rows, /\.published\b|\bweekIsReady\b|\bweekOpensTo\b/);
  });

  test("red case: a loader that tests a stored flag or a date is found", () => {
    for (const rule of ["const open = week?.published === true;", "const open = week ? weekIsReady(week) : false;", "const open = start.getTime() <= now.getTime();"]) {
      assert.match(rule, OWN_OPEN_RULE, rule);
    }
  });
});

// ---------------------------------------------------------------------------

describe("3. the page, as each reader", () => {
  test("the intake's lead sees the outline: each week's contents, state and what it lacks, Edit, and no facilitators' column", async () => {
    const before = everything();
    const page = await draw("tess", WeeksTab, PARAMS);
    assert.equal(page.to, null);
    const facts = outlineFactsOf(normalizeCourseWeek("w01", world.db.read(W1)), true);
    const rows = rowsOf(page.html);
    assert.equal(rows.length, 2, page.text);
    assert.ok(rows[0].startsWith(`Week 1 ${WEEK_TITLE} ${facts.contents}`), rows[0]);
    assert.ok(rows[0].includes(`For participants Draft ${facts.missing}`), rows[0]);
    assert.match(facts.missing, /^\d+ things missing: minutes in section 1, /);
    assert.ok(!rows[0].includes(OUTLINE_WORDS.openToParticipants), "a draft is shut on an intake");
    assert.ok(rows[1].startsWith("Week 2 No title yet Nothing in it"), rows[1]);
    assert.ok(rows[1].includes("For participants Empty"), rows[1]);
    for (const [weekId, name] of [["w01", `Edit: week 1, ${WEEK_TITLE}`], ["w02", "Edit: week 2"]]) {
      assert.match(page.html, new RegExp(`<a href="${escape(editWeekPath(SPRING, weekId))}"[^>]*aria-label="${escape(name)}"[^>]*>Edit</a>`), name);
    }
    assert.ok(!page.text.includes(OUTLINE_WORDS.forFacilitators), "no facilitators' column for the lead");
    assert.ok(!page.text.includes(OUTLINE_WORDS.planLoaded) && !page.text.includes(OUTLINE_WORDS.noPlanYet));
    assert.ok(page.text.includes(OUTLINE_WORDS.facilitatorsForLead));
    // The head: the line about when a week opens, Start from another term (a press that opens its dialog over the tab,
    // shut until the page's script has arrived), and the plan's own buttons. The copy page is not linked from the outline.
    assert.match(page.html, /<button type="button" class="button" disabled="">Start from another term<\/button>/);
    assert.ok(!page.html.includes(copyWeeksPath(TERM, INTAKE)), "the outline links no copy page");
    assert.ok(page.text.includes("Each week opens to everybody with a place once it’s marked ready"), page.text);
    assert.ok(!page.text.includes("Copy weeks from the course"), "the list's own link is the head's button now");
    assert.match(page.html, /<ol aria-label="Weeks, in order"/);
    assert.equal(everything(), before, "drawing writes nothing");
  });

  test("an admin sees the facilitators' column, from the course's guide, and no lead's line", async () => {
    world.db.seed(GUIDE_W1_PLAN, { courseId: COURSE.agi, slot: "w01-plan", weekNumber: 1, title: "Session 1: a made-up plan", blocks: [], updatedAt: NOW });
    const page = await draw("zach", WeeksTab, PARAMS);
    assert.equal(page.to, null);
    const rows = rowsOf(page.html);
    assert.equal(rows.length, 2);
    assert.ok(rows[0].includes(`${OUTLINE_WORDS.forFacilitators} ${OUTLINE_WORDS.planLoaded}`), rows[0]);
    assert.ok(rows[1].includes(`${OUTLINE_WORDS.forFacilitators} ${OUTLINE_WORDS.noPlanYet}`), rows[1]);
    assert.ok(!page.text.includes(OUTLINE_WORDS.facilitatorsForLead));
    assert.ok(!page.text.includes("Session 1: a made-up plan"), "the plan's title is not drawn");
    // The lead is read nothing of the guide: the same stored plan, and no column.
    const lead = await draw("tess", WeeksTab, PARAMS);
    assert.ok(!lead.text.includes(OUTLINE_WORDS.planLoaded));
  });

  test("a ready week says it is open to participants, and lacks nothing", async () => {
    world.db.seed(W1, { ...syntheticWeekDoc({ weekNumber: 1, published: true }), ready: true, title: WEEK_TITLE, blocks: [section("pt-a", "One", [reading("s-a", "A piece", 45)])] });
    const rows = rowsOf((await draw("tess", WeeksTab, PARAMS)).html);
    assert.ok(rows[0].startsWith(`Week 1 ${WEEK_TITLE} 1 section · 45 min `), rows[0]);
    assert.ok(rows[0].includes(`For participants Ready ${OUTLINE_WORDS.openToParticipants}`), rows[0]);
    assert.ok(!rows[0].includes("missing"), rows[0]);
  });

  test("the lead of the term's other intake and the intake's reviewer are given today's refusals; a member is sent away; nobody is drawn the outline", async () => {
    const nadia = await draw("nadia", WeeksTab, PARAMS);
    assert.ok(nadia.text.includes(NO_PROGRAMME), nadia.text);
    const lloyd = await draw("lloyd", WeeksTab, PARAMS);
    assert.ok(lloyd.text.includes("Go to Review"), lloyd.text);
    for (const who of ["mo", "fern", "nobody"]) {
      const drawn = await draw(who, WeeksTab, PARAMS);
      assert.notEqual(drawn.to, null, `${who} was drawn the page`);
    }
    for (const drawn of [nadia, lloyd]) {
      assert.ok(!drawn.text.includes(OUTLINE_WORDS.forParticipants));
      assert.ok(!drawn.html.includes("/edit/"));
    }
  });

  test("a week somebody else has open says who and offers Read it; an expired hold and the reader's own say neither", async () => {
    holdWeekOne("zach", 10_000);
    const page = await draw("tess", WeeksTab, PARAMS);
    const name = nameForViewer(w.sessionFor("tess"), accountNamesOf(world.db.read("users/zach")), "Somebody");
    assert.match(name, /Zach/);
    const rows = rowsOf(page.html);
    assert.ok(rows[0].includes(`${name} is editing`), rows[0]);
    assert.match(page.html, new RegExp(`<a href="${escape(editWeekPath(SPRING, "w01"))}"[^>]*aria-label="${escape(`Read it: week 1, ${WEEK_TITLE}`)}"[^>]*>Read it</a>`));
    assert.ok(!page.html.includes(`aria-label="Edit: week 1, ${WEEK_TITLE}"`), "no Edit while somebody else has it open");
    assert.ok(page.html.includes('aria-label="Edit: week 2"'), "week 2 is free");
    assert.ok(!rows[1].includes("is editing"));

    holdWeekOne("zach", LOCK_TTL_MS + 1_000);
    const expired = await draw("tess", WeeksTab, PARAMS);
    assert.ok(!expired.text.includes("is editing"), "an expired hold holds nothing");
    assert.ok(expired.html.includes(`aria-label="Edit: week 1, ${WEEK_TITLE}"`));

    holdWeekOne("tess", 10_000);
    const own = await draw("tess", WeeksTab, PARAMS);
    assert.ok(!own.text.includes("is editing"), "the reader's own hold names nobody");
    assert.ok(own.html.includes(`aria-label="Edit: week 1, ${WEEK_TITLE}"`));
    // The holder sees the other side of it.
    const admin = await draw("zach", WeeksTab, PARAMS);
    assert.ok(rowsOf(admin.html)[0].includes(" is editing"), "the admin is told the lead has it open");
  });

  test("every link on a week's row is named by the words drawn on it, then the week and its title; no two share a name", async () => {
    // After week 1's first session, so the admin is offered its review and notes too; the lead holds week 1.
    mock.timers.setTime(AFTER_WEEK_ONE.getTime());
    holdWeekOne("tess", 10_000, AFTER_WEEK_ONE);
    const links = linksOf((await draw("zach", WeeksTab, PARAMS)).html);
    assert.deepEqual(
      links.map((link) => link.name),
      [
        `${WEEK_TITLE}: week 1`,
        `Read it: week 1, ${WEEK_TITLE}`,
        `Review: week 1, ${WEEK_TITLE}`,
        `Notes: week 1, ${WEEK_TITLE}`,
        "No title yet: week 2",
        "Edit: week 2",
      ],
    );
    for (const link of links) assert.ok(link.name.startsWith(`${link.drawn}:`), `"${link.name}" begins with the words drawn on it, "${link.drawn}"`);
    assert.equal(new Set(links.map((link) => link.name)).size, links.length, "no two links share a name");
    // A week with no title is named by its number alone, so two untitled weeks are told apart.
    assert.equal(OUTLINE_WORDS.linkName("Edit", 11, ""), "Edit: week 11");
    assert.equal(OUTLINE_WORDS.titleLinkName(OUTLINE_WORDS.noTitleYet, 11), "No title yet: week 11");
  });

  test("a week held by somebody whose account is gone: no name is made up, and Read it is offered while the hold is live", async () => {
    assert.equal(world.db.read("users/gone-account") ?? null, null, "no such account");
    holdWeekOne("gone-account", 10_000);
    const page = await draw("tess", WeeksTab, PARAMS);
    const rows = rowsOf(page.html);
    assert.ok(rows[0].includes("Somebody is editing"), rows[0]);
    assert.ok(!page.text.includes("gone-account"), "the holder's id is drawn nowhere");
    assert.match(page.html, new RegExp(`<a href="${escape(editWeekPath(SPRING, "w01"))}"[^>]*aria-label="${escape(`Read it: week 1, ${WEEK_TITLE}`)}"[^>]*>Read it</a>`));
    assert.ok(!page.html.includes(`aria-label="Edit: week 1, ${WEEK_TITLE}"`));
    holdWeekOne("gone-account", LOCK_TTL_MS + 1_000);
    const expired = await draw("tess", WeeksTab, PARAMS);
    assert.ok(!expired.text.includes("is editing"), expired.text);
    assert.ok(expired.html.includes(`aria-label="Edit: week 1, ${WEEK_TITLE}"`));
  });

  test("an admin is told No plan yet only where the guide was read; where it was not, the column says nothing of any week", async () => {
    // Read, and holding no plan for either week.
    for (const row of rowsOf((await draw("zach", WeeksTab, PARAMS)).html)) {
      assert.ok(row.includes(`${OUTLINE_WORDS.forFacilitators} ${OUTLINE_WORDS.noPlanYet}`), row);
    }
    // Not read: the course is being destroyed, so the guide's reader is refused; and a run that names no course, so it is never asked.
    for (const [why, path, change] of [
      ["the course is being destroyed", `courses/${COURSE.agi}`, { destroying: true }],
      ["the run names no course", `courseRuns/${SPRING}`, { courseId: "" }],
    ]) {
      w.reset(outlineSeed());
      world.db.poke(path, change);
      world.db.seed(GUIDE_W1_PLAN, { courseId: COURSE.agi, slot: "w01-plan", weekNumber: 1, title: "Session 1: a made-up plan", blocks: [], updatedAt: NOW });
      const page = await draw("zach", WeeksTab, PARAMS);
      assert.equal(page.to, null, why);
      const rows = rowsOf(page.html);
      assert.equal(rows.length, 2, `${why}: ${page.text}`);
      for (const row of rows) {
        for (const words of [OUTLINE_WORDS.forFacilitators, OUTLINE_WORDS.noPlanYet, OUTLINE_WORDS.planLoaded]) assert.ok(!row.includes(words), `${why}: ${row}`);
      }
      assert.ok(!page.text.includes(OUTLINE_WORDS.noPlanYet), why);
      assert.ok(!page.text.includes(OUTLINE_WORDS.facilitatorsForLead), `${why}: an admin is never drawn the lead's line`);
    }
  });

  test("the plan's controls on an intake's outline, with a break: each drawn only where its route would take it now", async () => {
    const runPath = `courseRuns/${SPRING}`;
    const [first, ...rest] = world.db.read(runPath).weekPlan;
    world.db.poke(runPath, { weekPlan: [first, { kind: "break", label: "A made-up break" }, ...rest] });
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, WeeksTab, PARAMS);
      const said = rowsOf(page.html);
      assert.equal(said.length, 2, page.text);
      assert.match(said[0], /Move down Remove…$/, said[0]);
      assert.doesNotMatch(said[0], /Move up/);
      assert.match(said[1], /Move up Remove…$/, said[1]);
      assert.doesNotMatch(said[1], /Move down/);
      const breaks = [...page.html.matchAll(/<li class="breakRow">(.*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
      assert.equal(breaks.length, 1, page.text);
      assert.match(breaks[0], /^Break A made-up break .*Move up Move down Remove…$/, breaks[0]);
      assert.match(page.html, /aria-label="Move week 1 down"/);
      // Add a week and Add a break are in the head, above the weeks.
      const nav = page.html.indexOf('<nav aria-label="Weeks"');
      for (const words of [ADD_A_WEEK, ADD_A_BREAK]) assert.ok(page.html.indexOf(`>${words}<`) >= 0 && page.html.indexOf(`>${words}<`) < nav, `${who}: ${words}`);
    }
    // The route takes what is drawn: week 1 moves down.
    const moved = await call("tess", planRoute.POST, { runId: SPRING }, { body: { planKey: planKeyOf(world.db.read(runPath).weekPlan), action: "move", index: 0, direction: "down" }, course: true });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    // Groups gone out: no control drawn, the plan's own line says why, and the route refuses the same.
    world.db.poke(runPath, { allocationPublishedAt: NOW });
    const gone = await draw("tess", WeeksTab, PARAMS);
    for (const row of rowsOf(gone.html)) assert.doesNotMatch(row, /Move up|Move down|Remove…/, row);
    assert.ok(!gone.text.includes(ADD_A_WEEK) && !gone.text.includes(ADD_A_BREAK), gone.text);
    assert.ok(gone.text.includes(WEEK_PLAN_READ_ONLY), gone.text);
    const refused = await call("tess", planRoute.POST, { runId: SPRING }, { body: { planKey: planKeyOf(world.db.read(runPath).weekPlan), action: "add-week" }, course: true });
    assert.deepEqual([refused.status, refused.body.error], [409, WEEK_PLAN_READ_ONLY]);
  });

  test("the head comes first, then the weeks, then the course's pages; a combined form keeps its documents first", async () => {
    for (const who of ["tess", "zach"]) {
      const { html } = await draw(who, WeeksTab, PARAMS);
      const head = html.search(new RegExp(`<h2[^>]*>${WEEKS_TAB}</h2>`));
      const weeks = html.indexOf('<nav aria-label="Weeks"');
      // An intake's card is its Course pages, under its own heading.
      const pages = html.search(new RegExp(`<h2 id="course-pages-title"[^>]*>${COURSE_PAGES_WORDS.title}</h2>`));
      assert.ok(head >= 0 && weeks > head && pages > weeks, `${who}: head ${head}, weeks ${weeks}, course pages ${pages}`);
    }
    const combined = (await draw("claudia", WeeksTab, { roundId: ROUND, programmeId: AGI })).html;
    assert.ok(combined.indexOf(DOCUMENTS_TITLE) >= 0 && combined.indexOf(DOCUMENTS_TITLE) < combined.indexOf("Weeks, in order"), "the combined form's order is as it was");
  });

  test("the outline reads only each week's lock, beside the week documents the tab's loader read: no week is read twice", async () => {
    const asked = [];
    const ref = (path) => ({ path, id: path.split("/").pop(), collection: (name) => ({ doc: (id) => ref(`${path}/${name}/${id}`) }) });
    const db = {
      collection: (name) => ({ doc: (id) => ref(`${name}/${id}`) }),
      getAll: async (...refs) => {
        asked.push(...refs.map((each) => each.path));
        return refs.map((each) => ({ id: each.id, exists: false, data: () => undefined }));
      },
    };
    const weekDocs = new Map([["w01", normalizeCourseWeek("w01", world.db.read(W1))]]);
    const tab = { runId: SPRING, weeks: [{ weekId: "w01", weekNumber: 1 }, { weekId: "w02", weekNumber: 2 }] };
    const rows = await loadOutline(db, tab, weekDocs, w.sessionFor("tess"), true, NOW);
    assert.deepEqual(asked, [`courseRuns/${SPRING}/weeks/w01/editLock/current`, `courseRuns/${SPRING}/weeks/w02/editLock/current`]);
    assert.deepEqual(rows.get("w01"), { ...outlineFactsOf(weekDocs.get("w01"), true), weekId: "w01", weekNumber: 1, editing: null });
    assert.equal(rows.get("w01").title, WEEK_TITLE, "week 1's row is drawn from the document handed in");
    assert.deepEqual(rows.get("w02"), { ...outlineFactsOf(null, true), weekId: "w02", weekNumber: 2, editing: null }, "no document handed in: no page");
  });

  test("on a phone each row stacks, each column says what it is, and the week's title and Edit are a finger's press", () => {
    const css = readFileSync(join(SRC, "features", "applications", "weeks", "outline", "outline.module.css"), "utf8");
    const phone = /@media \(max-width: 48rem\) \{([\s\S]*)\}\s*$/.exec(css);
    assert.ok(phone, "the stylesheet ends with its phone block");
    assert.match(phone[1], /\.row,\s*\.rowLead \{\s*grid-template-columns: 2\.5rem minmax\(0, 1fr\);/);
    assert.match(phone[1], /\.cellLabel \{\s*position: static;/);
    assert.match(phone[1], /\.titleLink \{\s*min-height: 44px;/);
    // Edit and Read it are drawn with the tab's own press, 44px high at every width.
    assert.match(readFileSync(join(SRC, "features", "applications", "weeks", "weeks.module.css"), "utf8"), /\.reviewLink \{[^}]*min-height: 44px;/);
  });

  test("a combined form's tab draws its list as before, with none of the outline", async () => {
    const page = await draw("claudia", WeeksTab, { roundId: ROUND, programmeId: AGI });
    assert.equal(page.to, null);
    assert.match(page.text, /Weeks, in order/);
    assert.match(page.text, /Copy weeks from the course/);
    for (const words of [OUTLINE_WORDS.forParticipants, OUTLINE_WORDS.startFromAnotherTerm, OUTLINE_WORDS.facilitatorsForLead, OUTLINE_WORDS.nothingInIt]) {
      assert.ok(!page.text.includes(words), words);
    }
  });
});
