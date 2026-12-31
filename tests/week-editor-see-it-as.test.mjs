/**
 * THE WEEK EDITOR'S "SEE IT AS" ON WHAT IS TYPED, AND WHERE THE EDITOR MEETS
 * WHO CAN OPEN A WEEK.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the week editor's own suites' (`tests/week-editor-ready.test.mjs`):
 * Spring 2027's AGI Strategy intake names the AGI course's Spring run, Tess
 * leads it, Mo holds a place in its one group, Fern facilitates that group;
 * its week 1 is written in sections, not published. Claudia leads the Autumn
 * programme, a combined form's course.
 *
 * Held:
 *  1. THE ROUTE'S GATE (`POST .../weeks/[weekId]/see-as`), as every reader the
 *     editor's other routes are asked as: only the course's lead and an admin;
 *     a view-as session refused first, in its own sentence; nothing written
 *     for anybody. A combined form's course: its editor's page forwards with
 *     nothing drawn, so the press is never there, and the route refuses it
 *     too, for its admin and its lead, before the body is read.
 *  2. WHAT IT ANSWERS: the week as typed and not saved, drawn for the reader
 *     (This week worked out again of the typed blocks), every other week as
 *     stored (only the week typed replaced), its keys and no more, the same
 *     for an admin as for the lead; a week the Save would refuse for what it
 *     holds refused in the Save's own sentence; nothing stored.
 *  3. AGREEMENT: for a week typed and then saved, what the route answers each
 *     reader in each group is what the "See it as" week page hands the member's
 *     week page, and both draw the same; and for a group with its own copy of
 *     the week, the same again (the copy, not the typing), under one staff line.
 *  4. THE TOOL, in a browser that is no browser, as the lead and as an admin:
 *     nothing asked before the press; the press sends the typing; the view
 *     draws it, marked as See it as marks its pages, with Still missing from
 *     the one list; another reader asks again; Back to editing keeps the
 *     typing; nothing saved; while the request is away, and when it is
 *     refused or never comes back, the tool says so. The view is a modal
 *     (a dialog opened with showModal, the editor's controls all outside it);
 *     Escape closes it with the typing kept and the focus back on the press
 *     once it is off the page; an answer that lands after it was closed is
 *     dropped; a link in it is not followed; the member's page in it, with
 *     every request failing, ticked and typed in, asks for nothing.
 *  5. WHERE THE EDITOR MEETS WHO CAN OPEN A WEEK: the Opens line from the one
 *     function; the staff line beside Mark as ready from the Weeks tab's own
 *     read and words, shown when the one function the Weeks tab asks says so;
 *     the question before Not ready true by the one function (the member's
 *     own overview says the week is shut); and the offer to tell people after
 *     a Save follows whether the week opens to them, Mark as ready and Not
 *     ready included, and never for a Save of a draft.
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
import { COURSE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorSeeItAs");
const { world, draw, call, courseRoute, loadTs, everything } = w;

const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await loadTs(join(EDIT, "page.tsx"))).default;
const SeeAsWeekPage = (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "weeks", "[n]", "page.tsx"))).default;
const SeeAsWeek = (await loadTs(join("features", "courses", "seeItAs", "SeeAsWeek.tsx"))).default;
const SeeAsTypedWeek = (await loadTs(join("features", "courses", "seeItAs", "SeeAsTypedWeek.tsx"))).default;
const R = {
  "see-as": await courseRoute("runs", "[runId]", "weeks", "[weekId]", "see-as"),
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  lock: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "lock"),
  ready: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "ready"),
  tell: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "tell"),
};
const overview = await courseRoute("runs", "[runId]", "overview");
const { missingOf } = await loadTs(join("lib", "courses", "weekEditor", "missing.ts"));
const { READY_WORDS, OPENS_LINE } = await loadTs(join("lib", "courses", "weekEditor", "words", "ready.ts"));
const { SEE_TYPED_WORDS, SEE_TYPED_REFUSAL } = await loadTs(join("lib", "courses", "weekEditor", "words", "seeItAs.ts"));
const { EDITOR_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "page.ts"));
const seeAsWords = await loadTs(join("lib", "courses", "seeItAs", "words.ts"));
const { SAVE_WORDS, EDIT_REFUSAL } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { OUTCOMES_WORDS, OUTCOMES_HEADING } = await loadTs(join("lib", "courses", "weekEditor", "words", "outcomes.ts"));
const { typedProblemNow } = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const { MAX_SAVE_CHARS } = await loadTs(join("lib", "courses", "weekEdit", "saveWeek.ts"));
const { TITLE_EMPTY } = await loadTs(join("lib", "courses", "weekSettings", "words.ts"));
const { NOT_READY } = await loadTs(join("lib", "courses", "weekReady.ts"));
const { TELL_PAGE } = await loadTs(join("lib", "courses", "weekEdit", "pageWords.ts"));
const { readySendsEmailShown, readySendsEmailWords } = await loadTs(join("lib", "courses", "weeksTab", "words.ts"));
const { blockMinutes, takesTime } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { chooseIdOf } = await loadTs(join("features", "courses", "weekEditor", "kinds", "types.tsx"));

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const WEEK_TITLE = "Looking inside a made-up model";
const TYPED = "A title typed and not saved";
const TYPED_SECTION = "Read: two short pieces, typed again";
const ROLES = ["participant", "facilitator", "co-facilitator", "no-group"];
/** The end of the line that says a group has its own copy of week 1, whatever the group is called. */
const OWN_COPY_TAIL = SEE_TYPED_WORDS.ownCopy("x", 1).slice(1);
/** The keys the route answers, and no more. */
const ANSWER_KEYS = ["cannot", "groupId", "groups", "guide", "notOpenYet", "payload", "predictions", "routes", "staffLines", "week"];

/** The editor's own suites' world: Autumn as the Weeks tab's suites have it, Spring 2027 beside it, its week 1 in sections. */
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
  return blocks.map((block) => (block.type === "part" ? { ...timed(block), blocks: block.blocks.map(timed) } : timed(block)));
}

/** The stored week's blocks with section 1's title typed again. */
const typedBlocks = (blocks = world.db.read(W1).blocks) => blocks.map((block) => (block.id === "pt-s1" ? { ...block, title: TYPED_SECTION } : block));

/** The route, as `who`. */
const seeAs = (who, body, options = {}) => call(who, R["see-as"].POST, AT, { body, course: true, ...options });
const typedBody = (over = {}) => ({ role: "participant", groupId: null, title: TYPED, blocks: typedBlocks(), ...over });

// ---------------------------------------------------------------------------
// 1. The route's gate
// ---------------------------------------------------------------------------

describe("1. the route: only the course's lead and an admin, a view-as session refused first, nothing written", () => {
  test("every reader the editor's other routes are asked as", async () => {
    const before = everything();
    const refused = [
      ["nobody", "a member on nothing"],
      ["mo", "somebody with a place on the course"],
      ["fern", "a facilitator of the course's group"],
      ["lloyd", "a reviewer"],
      ["claudia", "the lead of another course"],
      ["chloe", "a member placed on another course"],
      ["rahul", "a facilitator on another course"],
      ["nadia", "committee the Students' Union recognises"],
      ["drew", "a course drafter"],
    ];
    assert.equal((await seeAs(null, typedBody())).status, 401, "signed out");
    for (const [who, whom] of refused) {
      const answer = await seeAs(who, typedBody());
      assert.equal(answer.status, 403, whom);
      assert.deepEqual(Object.keys(answer.body), ["error"], `${whom}: nothing but the refusal`);
    }
    for (const who of ["tess", "zach"]) assert.equal((await seeAs(who, typedBody())).status, 200, who);
    const viewing = await seeAs("zach", typedBody(), { viewAs: true });
    assert.equal(viewing.status, 403, "a view-as session");
    assert.notEqual(viewing.body.error, "Forbidden", "in its own sentence");
    assert.equal(everything(), before, "nothing written for anybody");
  });

  test("a course of the older combined form never reaches it: its editor's page forwards, drawing nothing", async () => {
    const page = await draw("claudia", Page, { runId: RUN.agi, weekId: "w03" });
    assert.notEqual(page.to, null, "forwarded to where its weeks are changed today");
    assert.equal(page.element, null, "no editor, so no See it as to press");
  });

  test("a course of the older combined form is refused at the route too, for an admin and for its lead, before the body is read, in the gate's own word", async () => {
    const before = everything();
    const autumn = { runId: RUN.agi, weekId: "w03" };
    for (const [who, whom] of [
      ["zach", "an admin"],
      ["claudia", "the lead of the combined form's programme"],
    ]) {
      for (const [body, what] of [
        [typedBody(), "a week it could read"],
        ["a week", "a body it cannot read"],
      ]) {
        const answer = await call(who, R["see-as"].POST, autumn, { body, course: true });
        assert.equal(answer.status, 403, `${whom}, ${what}: ${JSON.stringify(answer.body)}`);
        assert.deepEqual(answer.body, { error: "Forbidden" }, `${whom}, ${what}: the gate's own word and nothing else`);
      }
    }
    assert.equal(everything(), before, "nothing written");
    const route = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", "see-as", "route.ts"), "utf8");
    assert.match(route, /import \{ intakeNamingRun \} from "@\/lib\/applications\/intakes\/placing\/intakeRun"/, "asked of the one function the editor's page asks");
  });
});

// ---------------------------------------------------------------------------
// 2. What it answers
// ---------------------------------------------------------------------------

describe("2. what it answers: the week as typed, drawn for the reader; refusals in the Save's own sentences", () => {
  test("the week as typed and not saved, and This week worked out again of the typed blocks; nothing stored", async () => {
    const before = everything();
    const answer = await seeAs("tess", typedBody({ role: "facilitator", groupId: SPRING_GROUP }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(Object.keys(answer.body).sort(), ANSWER_KEYS);
    assert.equal(answer.body.week.title, TYPED);
    assert.equal(answer.body.week.blocks.find((block) => block.id === "pt-s1").title, TYPED_SECTION);
    const entry = answer.body.payload.weeks.find((week) => week.id === "w01");
    assert.ok(entry.thisWeek.rows.some((row) => row.what === TYPED_SECTION), "This week's row for the section says the typed title");
    assert.equal(answer.body.groupId, SPRING_GROUP);
    assert.deepEqual(answer.body.groups.map((group) => group.id), [SPRING_GROUP]);
    assert.match(answer.body.groups[0].label, /^Spring Tuesdays/);
    assert.equal(everything(), before, "nothing stored");
    assert.equal(world.db.read(W1).title, WEEK_TITLE);
  });

  test("an admin is answered exactly as the lead: the same keys, and every key inside them the same, for every reader", async () => {
    for (const role of ROLES) {
      const lead = await seeAs("tess", typedBody({ role, groupId: SPRING_GROUP }));
      const admin = await seeAs("zach", typedBody({ role, groupId: SPRING_GROUP }));
      assert.equal(admin.status, 200, `${role}: ${JSON.stringify(admin.body)}`);
      assert.deepEqual(Object.keys(admin.body).sort(), ANSWER_KEYS, `${role}: the admin's keys`);
      assert.deepEqual(Object.keys(lead.body).sort(), ANSWER_KEYS, `${role}: the lead's keys`);
      assert.deepEqual(admin.body, lead.body, `${role}: every key inside, as the lead is answered`);
    }
  });

  test("only the week typed is replaced: week 2, stored differently, is drawn as stored, as the See it as page reads it", async () => {
    const W2 = `courseRuns/${SPRING}/weeks/w02`;
    const STORED_TWO = "Week two as it is stored";
    world.db.seed(W2, { ...syntheticWeekDoc({ weekNumber: 2, published: true }), ready: true, title: STORED_TWO, blocks: sectionedWeekBlocks() });
    world.db.poke(W1, { published: true, ready: true });
    const storedTwo = world.db.read(W2);
    for (const role of ["participant", "facilitator"]) {
      const answer = (await seeAs("tess", typedBody({ role, groupId: SPRING_GROUP }))).body;
      const weekOf = (id) => answer.payload.weeks.find((week) => week.id === id);
      assert.equal(weekOf("w01").title, TYPED, `${role}: week 1 as typed`);
      assert.equal(weekOf("w02").title, STORED_TWO, `${role}: week 2 as stored`);
      assert.ok(!weekOf("w02").thisWeek?.rows?.some((row) => row.what === TYPED_SECTION), `${role}: nothing typed in week 1 reaches week 2's This week`);
      // Every week but the one typed is what the See it as week page hands the member's page.
      const page = await draw("tess", SeeAsWeekPage, { runId: SPRING, role, n: "1" }, { searchParams: { group: SPRING_GROUP } });
      const drawn = seeAsWeekIn(page.element).props.payload.weeks;
      assert.deepEqual(
        answer.payload.weeks.filter((week) => week.id !== "w01"),
        drawn.filter((week) => week.id !== "w01"),
        `${role}: every other week as stored`,
      );
      assert.notDeepEqual(weekOf("w01"), drawn.find((week) => week.id === "w01"), `${role}: and week 1 not`);
    }
    assert.deepEqual(world.db.read(W2), storedTwo, "week 2 untouched");
  });

  test("a participant: the week shut to them until it is marked ready, said over it; then drawn with the typing", async () => {
    const shut = (await seeAs("tess", typedBody())).body;
    assert.equal(shut.notOpenYet, true, "not marked ready: nobody taking part can open it yet");
    assert.equal(shut.week.title, TYPED, "drawn anyway, as See it as draws it, with the typing");
    world.db.poke(W1, { published: true, ready: true });
    const open = (await seeAs("tess", typedBody())).body;
    assert.equal(open.notOpenYet, false);
    assert.ok(open.payload.weeks.find((week) => week.id === "w01").thisWeek.rows.some((row) => row.what === TYPED_SECTION));
    assert.deepEqual(open.staffLines, []);
    assert.deepEqual((await seeAs("tess", typedBody({ role: "co-facilitator" }))).body.staffLines, [seeAsWords.CO_FACILITATOR_LINE]);
  });

  test("a week the Save would refuse for what it holds is refused here in the Save's own sentence", async () => {
    const data = await dataFor("tess");
    const save = (title, blocks) => call("tess", R.save.PUT, AT, { body: { mark: data.stored.mark, title, summary: data.stored.summary, blocks }, course: true });
    const cases = [
      ["no title", "   ", typedBlocks()],
      ["a block the reader cannot read back", TYPED, [...typedBlocks(), { id: "zz-1", type: "nothing-like-it" }]],
    ];
    for (const [what, title, blocks] of cases) {
      const saved = await save(title, blocks);
      const seen = await seeAs("tess", typedBody({ title, blocks }));
      assert.equal(saved.status, 400, `${what}: the Save refuses it`);
      assert.equal(seen.status, 400, what);
      assert.equal(seen.body.error, saved.body.error, `${what}: in the same sentence`);
    }
    assert.equal((await seeAs("tess", typedBody({ title: "  " }))).body.error, TITLE_EMPTY);
    assert.equal((await seeAs("tess", typedBody({ blocks: "a week" }))).body.error, SAVE_WORDS.blocks);
    assert.equal((await seeAs("tess", { ...typedBody(), pad: "x".repeat(MAX_SAVE_CHARS) })).body.error, SAVE_WORDS.tooBig(MAX_SAVE_CHARS), "under the Save's own size limit");
    assert.equal((await seeAs("tess", typedBody({ role: "lead" }))).body.error, SEE_TYPED_REFUSAL.reader);
    assert.equal((await seeAs("tess", "a week")).body.error, SEE_TYPED_REFUSAL.body);
    assert.equal(world.db.read(W1).title, WEEK_TITLE, "nothing stored");
  });

  test("an empty line of the outcomes is refused by both in one sentence naming the line, never the general one", async () => {
    const data = await dataFor("tess");
    const save = (blocks) => call("tess", R.save.PUT, AT, { body: { mark: data.stored.mark, title: TYPED, summary: data.stored.summary, blocks }, course: true });
    const outcomes = (items) => [{ id: "oc-sa00001", type: "outcomes", heading: OUTCOMES_HEADING, items }, ...typedBlocks()];
    for (const [items, line] of [
      [["A made-up line to keep.", ""], 2],
      [["", "A made-up line to keep."], 1],
      [["  "], 1],
    ]) {
      const saved = await save(outcomes(items));
      const seen = await seeAs("tess", typedBody({ blocks: outcomes(items) }));
      assert.deepEqual([saved.status, saved.body.error], [400, EDIT_REFUSAL.emptyOutcome(line)], JSON.stringify(items));
      assert.deepEqual([seen.status, seen.body.error], [400, EDIT_REFUSAL.emptyOutcome(line)], JSON.stringify(items));
    }
    assert.equal(EDIT_REFUSAL.emptyOutcome(2), "Line 2 of the outcomes is empty. Write it, or take it out.");
    assert.equal(world.db.read(W1).title, WEEK_TITLE, "nothing stored");
  });

  test("the route and its module write nothing by construction: no write to the database anywhere in them", () => {
    const SRC_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
    const WRITES = /\.(?:set|update|delete|create)\s*\(|\b(?:runTransaction|batch|bulkWriter|recursiveDelete)\s*\(|\bFieldValue\b/;
    for (const file of [join("app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", "see-as", "route.ts"), join("lib", "courses", "seeItAs", "typed.ts")]) {
      const code = readFileSync(join(SRC_ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      assert.doesNotMatch(code, WRITES, file);
      assert.doesNotMatch(code, /\bsendEmail\b|\bsendMail\b/, file);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Agreement with the "See it as" week page
// ---------------------------------------------------------------------------

/** The `SeeAsWeek` element in a page's tree, or null. */
function seeAsWeekIn(node) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = seeAsWeekIn(child);
      if (found) return found;
    }
    return null;
  }
  if (node.type === SeeAsWeek || node.type?.name === "SeeAsWeek") return node;
  return seeAsWeekIn(node.props?.children);
}

describe("3. a week typed and then saved: the route answers what the See it as week page hands the member's page, and both draw the same", () => {
  for (const ready of [false, true]) {
    test(`${ready ? "marked ready" : "not marked ready"}: every reader, in the course's group`, async () => {
      world.db.poke(W1, { published: ready, ready });
      const data = await dataFor("tess");
      const saved = await call("tess", R.save.PUT, AT, { body: { mark: data.stored.mark, title: TYPED, summary: data.stored.summary, blocks: typedBlocks(data.stored.blocks) }, course: true });
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      const stored = world.db.read(W1);
      const drew = [];
      for (const role of ROLES) {
        const page = await draw("tess", SeeAsWeekPage, { runId: SPRING, role, n: "1" }, { searchParams: { group: SPRING_GROUP } });
        assert.equal(page.to, null, role);
        const answer = await seeAs("tess", { role, groupId: SPRING_GROUP, title: stored.title, blocks: stored.blocks });
        assert.equal(answer.status, 200, `${role}: ${JSON.stringify(answer.body)}`);
        // The course's group has no copy of its own: no line says it has, for any reader.
        assert.ok(!answer.body.staffLines.some((line) => line.endsWith(OWN_COPY_TAIL)), `${role}: no line about a group's own copy`);
        const element = seeAsWeekIn(page.element);
        if (!element) {
          assert.equal(answer.body.week, null, `${role}: the page draws no week, and the route answers none`);
          assert.ok(page.text.includes(answer.body.cannot), `${role}: in the page's own sentence`);
          continue;
        }
        drew.push(role);
        const props = element.props;
        assert.deepEqual(answer.body.week, props.week, `${role}: the week`);
        assert.deepEqual(answer.body.payload, props.payload, `${role}: the payload`);
        assert.deepEqual([answer.body.guide, answer.body.routes, answer.body.predictions], [props.guide ?? null, props.routes ?? null, props.predictions ?? null], role);
        assert.equal(answer.body.groupId, props.groupId, role);
        assert.equal(answer.body.notOpenYet, page.text.includes(seeAsWords.NOT_OPEN_YET_LINE), `${role}: the line over a week nobody taking part can open yet`);
        const drawn = renderToStaticMarkup(
          createElement(SeeAsWeek, {
            runId: SPRING,
            weekNumber: 1,
            role,
            groupId: answer.body.groupId,
            week: answer.body.week,
            payload: answer.body.payload,
            guide: answer.body.guide,
            routes: answer.body.routes,
            predictions: answer.body.predictions,
          }),
        );
        assert.equal(drawn, renderToStaticMarkup(element), `${role}: drawn the same`);
      }
      for (const role of ["participant", "facilitator", "co-facilitator"]) assert.ok(drew.includes(role), `${role}: the week was drawn and compared`);
    });
  }

  test("a group with its own copy of the week: the route answers that copy, not the typing, as the See it as week page draws it, under one staff line; a reader in no group sees the typing", async () => {
    world.db.poke(W1, { published: true, ready: true });
    const COPY = `courseGroups/${SPRING_GROUP}/weeks/w01`;
    const COPY_TITLE = "Week one, as the Tuesday group has it";
    world.db.seed(COPY, { ...world.db.read(W1), title: COPY_TITLE, forkedAt: NOW, forkedByUid: "tess" });
    const line = SEE_TYPED_WORDS.ownCopy("Spring Tuesdays", 1);
    assert.equal(line, "Spring Tuesdays has its own copy of week 1. Its people see that copy, shown here, not what you’ve typed.");
    const before = everything();
    for (const role of ["participant", "facilitator", "co-facilitator"]) {
      const page = await draw("tess", SeeAsWeekPage, { runId: SPRING, role, n: "1" }, { searchParams: { group: SPRING_GROUP } });
      const element = seeAsWeekIn(page.element);
      assert.ok(element, `${role}: the page draws the week`);
      const answer = await seeAs("tess", typedBody({ role, groupId: SPRING_GROUP }));
      assert.equal(answer.status, 200, `${role}: ${JSON.stringify(answer.body)}`);
      const { body } = answer;
      assert.equal(body.week.title, COPY_TITLE, `${role}: the group's copy, not what is typed`);
      assert.deepEqual(body.week, element.props.week, `${role}: the week, as the page hands it`);
      assert.deepEqual(body.payload, element.props.payload, `${role}: the payload`);
      assert.ok(body.payload.forkedWeekIds.includes("w01"), `${role}: marked as the page marks a group's copy`);
      assert.deepEqual([body.guide, body.routes, body.predictions], [element.props.guide ?? null, element.props.routes ?? null, element.props.predictions ?? null], role);
      assert.equal(body.groupId, element.props.groupId, role);
      assert.equal(body.notOpenYet, page.text.includes(seeAsWords.NOT_OPEN_YET_LINE), role);
      const props = { runId: SPRING, weekNumber: 1, role, groupId: body.groupId, week: body.week, payload: body.payload, guide: body.guide, routes: body.routes, predictions: body.predictions };
      assert.equal(renderToStaticMarkup(createElement(SeeAsWeek, props)), renderToStaticMarkup(element), `${role}: drawn the same`);
      assert.deepEqual(body.staffLines.filter((each) => each === line), [line], `${role}: one staff line, once`);
      assert.equal(body.staffLines.at(-1), line, `${role}: under the reader's own staff lines`);
      const html = renderToStaticMarkup(
        createElement(SeeAsTypedWeek, { runId: SPRING, weekNumber: 1, role, answer: body, blocks: typedBlocks(), ready: true, busy: false, problem: null, onRole() {}, onGroup() {}, onBack() {}, onGo() {} }),
      );
      assert.ok(html.includes(line), `${role}: the view draws the line`);
      assert.ok(html.includes(COPY_TITLE) && !html.includes(TYPED), `${role}: and the copy, not the typing`);
    }
    // A reader in no group reads the run's own week: the typing, with no such line.
    const nobody = (await seeAs("tess", typedBody({ role: "no-group" }))).body;
    assert.ok(!nobody.staffLines.includes(line), "no line for a reader in no group");
    if (nobody.week) assert.equal(nobody.week.title, TYPED, "the week as typed");
    assert.equal(everything(), before, "nothing written");
  });

  test("a group whose own copy of the week is written the older way: not drawn, as the See it as week page draws none, under the same line saying whose copy it is", async () => {
    world.db.poke(W1, { published: true, ready: true });
    const COPY = `courseGroups/${SPRING_GROUP}/weeks/w01`;
    // Written before weeks were written in blocks: the copy carries no blocks at all.
    const older = { ...world.db.read(W1), title: "Week one, kept the older way", forkedAt: NOW, forkedByUid: "tess" };
    delete older.blocks;
    world.db.seed(COPY, older);
    const line = SEE_TYPED_WORDS.ownCopy("Spring Tuesdays", 1);
    const before = everything();
    for (const role of ["participant", "facilitator", "co-facilitator"]) {
      const page = await draw("tess", SeeAsWeekPage, { runId: SPRING, role, n: "1" }, { searchParams: { group: SPRING_GROUP } });
      assert.equal(seeAsWeekIn(page.element), null, `${role}: the page draws no week`);
      const answer = await seeAs("tess", typedBody({ role, groupId: SPRING_GROUP }));
      assert.equal(answer.status, 200, `${role}: ${JSON.stringify(answer.body)}`);
      const { body } = answer;
      assert.equal(body.cannot, seeAsWords.olderWeekWords(1), `${role}: the older-way sentence`);
      assert.ok(page.text.includes(body.cannot), `${role}: the page's own sentence`);
      assert.deepEqual([body.week, body.payload], [null, null], `${role}: nothing drawn, the typing included`);
      assert.deepEqual(body.staffLines.filter((each) => each === line), [line], `${role}: the group's own copy, said once`);
      assert.equal(body.staffLines.at(-1), line, `${role}: under the reader's own staff lines`);
      const html = renderToStaticMarkup(
        createElement(SeeAsTypedWeek, { runId: SPRING, weekNumber: 1, role, answer: body, blocks: typedBlocks(), ready: true, busy: false, problem: null, onRole() {}, onGroup() {}, onBack() {}, onGo() {} }),
      );
      assert.ok(html.includes(line) && html.includes(seeAsWords.olderWeekWords(1)), `${role}: the view draws the line and the sentence`);
      assert.ok(!html.includes(TYPED), `${role}: and not the typing`);
    }
    assert.equal(everything(), before, "nothing written");
  });

  test("a group with its own copy of ANOTHER week, this one typed: the typing is drawn, with no line about a copy", async () => {
    world.db.poke(W1, { published: true, ready: true });
    const W2 = `courseRuns/${SPRING}/weeks/w02`;
    world.db.seed(W2, { ...syntheticWeekDoc({ weekNumber: 2, published: true }), ready: true, title: "Week two as it is stored", blocks: sectionedWeekBlocks() });
    world.db.seed(`courseGroups/${SPRING_GROUP}/weeks/w02`, { ...world.db.read(W2), title: "Week two, as the Tuesday group has it", forkedAt: NOW, forkedByUid: "tess" });
    const before = everything();
    for (const role of ["participant", "facilitator", "co-facilitator"]) {
      const answer = await seeAs("tess", typedBody({ role, groupId: SPRING_GROUP }));
      assert.equal(answer.status, 200, `${role}: ${JSON.stringify(answer.body)}`);
      const { body } = answer;
      assert.equal(body.groupId, SPRING_GROUP, `${role}: drawn for the group with the copy`);
      assert.equal(body.week.title, TYPED, `${role}: week 1 as typed`);
      assert.ok(!body.staffLines.some((each) => each.endsWith(OWN_COPY_TAIL)), `${role}: no line about a group's own copy`);
      assert.ok(body.payload.forkedWeekIds.includes("w02") && !body.payload.forkedWeekIds.includes("w01"), `${role}: the group's copy is of week 2 alone`);
      const html = renderToStaticMarkup(
        createElement(SeeAsTypedWeek, { runId: SPRING, weekNumber: 1, role, answer: body, blocks: typedBlocks(), ready: true, busy: false, problem: null, onRole() {}, onGroup() {}, onBack() {}, onGo() {} }),
      );
      assert.ok(html.includes(TYPED) && !html.includes(OWN_COPY_TAIL), `${role}: the view draws the typing, with no such line`);
    }
    assert.equal(everything(), before, "nothing written");
  });

  test("the editor's view draws the week it is answered, marked as See it as marks its pages, with Still missing from the one list", async () => {
    const answer = (await seeAs("tess", typedBody())).body;
    const blocks = typedBlocks();
    const html = renderToStaticMarkup(
      createElement(SeeAsTypedWeek, {
        runId: SPRING,
        weekNumber: 1,
        role: "participant",
        answer,
        blocks,
        ready: false,
        busy: false,
        problem: null,
        onRole() {},
        onGroup() {},
        onBack() {},
        onGo() {},
      }),
    );
    for (const words of [seeAsWords.seeingAsWords("participant"), SEE_TYPED_WORDS.backToEditing, seeAsWords.NOT_OPEN_YET_LINE, TYPED, READY_WORDS.stillMissing, SEE_TYPED_WORDS.notReadyUntil(1)]) {
      assert.ok(html.replace(/&#x27;/g, "'").includes(words.replace(/’/g, "’")), words);
    }
    for (const thing of missingOf(blocks)) assert.ok(html.includes(thing.words), thing.words);
    assert.ok(!html.includes(seeAsWords.BACK_TO_MY_VIEW), "Back to editing in place of Back to my view");
  });
});

// ---------------------------------------------------------------------------
// 4. The tool, on the page, in a browser that is no browser
// ---------------------------------------------------------------------------

const HAND = "__weekEditorSeeItAsHand";
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const browser = { h: createElement, pushed: [], replaced: [] };
globalThis.__weekEditorSeeItAsBrowser = browser;
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorSeeItAsBrowser.h('a', { href, ...rest }, children); }"],
    [
      "next/navigation",
      "export function useRouter() { const b = globalThis.__weekEditorSeeItAsBrowser; return { push(to) { b.pushed.push(to); }, replace(to) { b.replaced.push(to); }, refresh() {}, back() {} }; }\n" +
        "export function usePathname() { return '/edit'; }\nexport function useSearchParams() { return new URLSearchParams(); }",
    ],
    [
      "@/components/ui/ConfirmDialog",
      "export default function ConfirmDialog(p) { const h = globalThis.__weekEditorSeeItAsBrowser.h; if (!p.open) return null;\n" +
        "  return h('div', { role: 'dialog' }, h('h2', null, p.title), p.body, h('button', { type: 'button', onClick: p.onClose }, p.cancelLabel || 'Cancel'), h('button', { type: 'button', onClick: () => p.onConfirm('', p.onClose) }, p.confirmLabel)); }",
    ],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
    ["../ProseSlot", "export default function ProseSlot(p) { return globalThis.__weekEditorSeeItAsBrowser.h('div', { 'data-slot': p.label }); }"],
    // The drag package's file: a package with React of its own never runs under these hand-drawn hooks (the browser
    // journey drags through it). Here it draws what it wraps, and nothing starts a drag.
    ["./DragSurface", "export default function DragSurface(p) { return p.children; }\nexport function useDragSource() { return { setNodeRef() {}, handlers: {} }; }\nexport function useDropTarget() { return () => {}; }"],
    // The panel's list drags through the same package: here it draws its rows, and nothing starts a drag.
    ["./EditorListDrag", "export default function EditorListDrag(p) { return p.children; }\nexport function useListRow() { return { setNodeRef() {}, handleRef() {}, handleProps: {}, style: undefined, dragging: false }; }"],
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

describe("4. the tool on the page: the press sends the typing, the view draws it, Back to editing keeps it, nothing is saved", () => {
  const kept = {};
  let requests;
  let sent;
  let who;
  let hold = null;
  const timers = new Set();
  before(() => {
    for (const name of ["window", "document", "fetch", "navigator", "requestAnimationFrame", "cancelAnimationFrame"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    // The member's week page, drawn in the view, waits a frame for some of its own drawing.
    globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
    globalThis.window = {
      requestAnimationFrame: globalThis.requestAnimationFrame,
      cancelAnimationFrame: globalThis.cancelAnimationFrame,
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
      sessionStorage: { getItem: () => null, setItem() {} },
    };
    globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {}, getElementById: () => null };
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
    globalThis.fetch = async (url, init = {}) => {
      const path = String(url);
      const method = init.method ?? "GET";
      requests.push(`${method} ${path}`);
      if (hold) await hold;
      const [address, query = ""] = path.split("?");
      const route = address.split("/").at(-1);
      const handler = R[route]?.[method] ?? null;
      if (!handler) throw new Error(`the page asked for ${method} ${path}`);
      const body = init.body ? JSON.parse(init.body) : undefined;
      if (route === "see-as") sent.push(body);
      const answer = await call(who, handler, AT, { body, course: true, query: query ? `?${query}` : "" });
      return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body };
    };
  });
  after(() => {
    for (const name of ["window", "document", "fetch", "navigator", "requestAnimationFrame", "cancelAnimationFrame"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  });
  beforeEach(() => {
    requests = [];
    sent = [];
    hold = null;
    browser.pushed = [];
    browser.replaced = [];
  });
  const stopTimers = () => {
    for (const id of timers) clearInterval(id);
    timers.clear();
  };

  const textOf = (children) => JSON.stringify(children ?? "");
  const buttonSaying = (renderer, words) => renderer.elements().find((el) => el.type === "button" && textOf(el.children).includes(`"${words}"`));
  const inputNamed = (renderer, label) => renderer.elements().find((el) => (el.type === "input" || el.type === "textarea") && el.props["aria-label"] === label);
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
  /** Settle until `ok`, for a request that takes longer than one settling: the view's own read. */
  const until = async (renderer, ok) => {
    for (let round = 0; round < 40 && !ok(); round += 1) await renderer.settle();
  };
  const viewShown = (renderer) => renderer.text().includes(seeAsWords.seeingAsWords("participant")) || renderer.text().includes(seeAsWords.seeingAsWords("facilitator"));

  for (const [asWho, whom] of [
    ["tess", "the intake's lead"],
    ["zach", "an admin"],
  ]) {
    test(`${whom}: the press sends what is typed, the view draws it as a participant, another reader asks again, and Back to editing keeps the typing`, async () => {
      const { renderer } = await mount(asWho);
      try {
        assert.deepEqual(requests, [`POST /api/courses/runs/${SPRING}/weeks/w01/lock`], "nothing but the lock asked as the page opens");
        await typeTitle(renderer, TYPED);
        const before = everything();
        await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
        await until(renderer, () => viewShown(renderer));
        assert.deepEqual(requests.slice(1), [`POST /api/courses/runs/${SPRING}/weeks/w01/see-as`], "asked on the press, once");
        assert.equal(sent[0].title, TYPED, "with the title as typed");
        assert.equal(sent[0].role, "participant");
        assert.deepEqual(sent[0].blocks, world.db.read(W1).blocks, "and the blocks as the page holds them");
        const text = renderer.text();
        assert.ok(text.includes(seeAsWords.seeingAsWords("participant")), "the reader's line: nothing typed here is saved");
        assert.ok(text.includes(TYPED), "the typed title, drawn");
        assert.ok(text.includes(seeAsWords.NOT_OPEN_YET_LINE), "over a week nobody taking part can open yet");
        assert.ok(text.includes(READY_WORDS.stillMissing));
        for (const thing of missingOf(world.db.read(W1).blocks)) assert.ok(text.includes(thing.words), thing.words);
        assert.ok(text.includes(SEE_TYPED_WORDS.notReadyUntil(1)));
        // Another reader: asked again with the same typing.
        await press(renderer, buttonSaying(renderer, seeAsWords.ROLE_CHOICE_WORDS.facilitator));
        await until(renderer, () => renderer.text().includes(seeAsWords.seeingAsWords("facilitator")));
        assert.equal(sent.length, 2);
        assert.deepEqual([sent[1].role, sent[1].title], ["facilitator", TYPED]);
        assert.ok(renderer.text().includes(seeAsWords.seeingAsWords("facilitator")));
        // Back to editing: the view gone, the typing where it was, nothing saved.
        await press(renderer, buttonSaying(renderer, SEE_TYPED_WORDS.backToEditing));
        assert.ok(!viewShown(renderer), "the view is closed");
        assert.equal(inputNamed(renderer, EDITOR_WORDS.weekTitleLabel).props.value, TYPED, "the typing is still there");
        assert.ok(renderer.text().includes(EDITOR_WORDS.notSavedYet));
        assert.ok(!requests.some((line) => line.includes("/save")), "nothing saved");
        assert.equal(everything(), before, "nothing written");
        assert.equal(world.db.read(W1).title, WEEK_TITLE);
      } finally {
        stopTimers();
      }
    });
  }

  /** The view, as drawn: the one dialog on the page. */
  const dialogOf = (renderer) => renderer.elements().find((el) => el.type === "dialog");
  /** Every element drawn inside `node`. */
  const within = (node) => {
    const out = [];
    const walk = (nodes) => {
      for (const each of nodes) {
        if (typeof each === "string") continue;
        out.push(each);
        walk(each.children);
      }
    };
    walk(node.children);
    return out;
  };
  /** `document.getElementById` handing out elements that note each focus, and whether the view was still drawn then. */
  const noteFocus = (renderer) => {
    const focused = [];
    const kept = globalThis.document.getElementById;
    globalThis.document.getElementById = (id) => ({ focus: () => focused.push({ id, viewOpen: viewShown(renderer) }), scrollIntoView() {} });
    return { focused, restore: () => (globalThis.document.getElementById = kept) };
  };

  test("Go to it beside a missing thing closes the view and chooses that block, with the focus on it once the view is off the page", async () => {
    const { data, renderer } = await mount("tess");
    const notes = noteFocus(renderer);
    try {
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => viewShown(renderer));
      const first = missingOf(data.stored.blocks)[0];
      const go = renderer.elements().filter((el) => el.type === "button" && textOf(el.children).includes(`"${READY_WORDS.goToIt}"`));
      // The view is drawn by the top bar's tool, so its Go to it comes before the panel's in the page.
      assert.equal(go.length, 2 * missingOf(data.stored.blocks).length, "the view's, and the panel's under it");
      await press(renderer, go[0]);
      assert.ok(!viewShown(renderer), "back to editing");
      assert.ok(chosen(renderer, first.blockId), "on the block that lacks it");
      assert.deepEqual(
        notes.focused.filter((each) => each.id === chooseIdOf(first.blockId)),
        [{ id: chooseIdOf(first.blockId), viewOpen: false }],
        "the focus on the block's press, once the view is off the page (nothing under a modal can take it)",
      );
    } finally {
      notes.restore();
      stopTimers();
    }
  });

  test("the view is a modal: a dialog opened with showModal as it is drawn, the editor's own controls all outside it, so none can be reached while it is open", async () => {
    const { renderer } = await mount("tess");
    try {
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => viewShown(renderer));
      const dialogs = renderer.elements().filter((el) => el.type === "dialog");
      assert.equal(dialogs.length, 1, "the view is drawn as a dialog");
      const [view] = dialogs;
      assert.equal(view.props["aria-label"], SEE_TYPED_WORDS.viewLabel(1));
      assert.equal(view.props.open, undefined, "never opened by its attribute, which is not modal");
      const opened = [];
      const element = {
        open: false,
        showModal() {
          opened.push("showModal");
          this.open = true;
        },
        show() {
          opened.push("show");
          this.open = true;
        },
      };
      assert.equal(typeof view.props.ref, "function", "opened as it is put on the page");
      view.props.ref(element);
      view.props.ref(element);
      assert.deepEqual(opened, ["showModal"], "opened once, as a modal: the browser makes the rest of the page inert and keeps Tab inside");
      // Everything of the editor's own is outside the view (and so inert while it is open); none of it is inside.
      const inside = new Set(within(view));
      for (const words of [EDITOR_WORDS.save, READY_WORDS.markAsReady, seeAsWords.SEE_IT_AS]) {
        const outside = renderer.elements().find((el) => el.type === "button" && textOf(el.children).includes(`"${words}"`) && !inside.has(el));
        assert.ok(outside, `${words}: drawn outside the view`);
        assert.ok(!within(view).some((el) => el.type === "button" && textOf(el.children).includes(`"${words}"`)), `${words}: nothing of it inside the view`);
      }
      const back = renderer.elements().find((el) => el.type === "a" && textOf(el.children).includes(EDITOR_WORDS.back));
      assert.ok(back && !inside.has(back), "the editor's way back: outside the view");
    } finally {
      stopTimers();
    }
  });

  test("Escape (and the browser's own request to close) closes the view and keeps the typing, with the focus back on the press once the view is off the page", async () => {
    const { renderer } = await mount("tess");
    const notes = noteFocus(renderer);
    try {
      await typeTitle(renderer, TYPED);
      const pressId = buttonSaying(renderer, seeAsWords.SEE_IT_AS).props.id;
      assert.ok(pressId, "the press has an id to come back to");
      // Escape, pressed in the view.
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => viewShown(renderer));
      const handled = [];
      dialogOf(renderer).props.onKeyDown({ key: "Escape", stopPropagation: () => handled.push("stopped"), preventDefault: () => handled.push("prevented") });
      await renderer.settle();
      assert.ok(!viewShown(renderer), "Escape closes the view");
      assert.deepEqual(handled.sort(), ["prevented", "stopped"], "and is neither the editor's own Escape nor the browser's own close");
      assert.equal(inputNamed(renderer, EDITOR_WORDS.weekTitleLabel).props.value, TYPED, "the typing is still there");
      assert.ok(renderer.text().includes(EDITOR_WORDS.notSavedYet));
      assert.deepEqual(notes.focused, [{ id: pressId, viewOpen: false }], "the focus back on the press, once the view is off the page");
      // The browser's own request to close it (a phone's back gesture): the same.
      notes.focused.length = 0;
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => viewShown(renderer));
      let prevented = false;
      dialogOf(renderer).props.onCancel({
        preventDefault: () => {
          prevented = true;
        },
      });
      await renderer.settle();
      assert.ok(!viewShown(renderer) && prevented, "closed by the tool, not left on the page closed by the browser");
      assert.equal(inputNamed(renderer, EDITOR_WORDS.weekTitleLabel).props.value, TYPED);
      assert.deepEqual(notes.focused, [{ id: pressId, viewOpen: false }]);
      assert.ok(!requests.some((line) => line.includes("/save")), "nothing saved");
    } finally {
      notes.restore();
      stopTimers();
    }
  });

  /**
   * The history as a browser keeps it, for one test: its entries, where it stands, the page's listeners for a move
   * and every move the page asks for, in order. `userBack()` is the browser's own Back; the page's `back()` and
   * `go(n)` move it the same way. As in a browser, a move happens after the call has returned: until then the
   * history stands where it stood (its state included), and then the page is told.
   * Put on before the editor is drawn, so its listeners are these; `restore()` puts the section's stand-in back.
   */
  const keptHistory = () => {
    const listeners = [];
    const past = { entries: [{ before: true }, {}], at: 1 };
    const moved = [];
    const move = (by) =>
      queueMicrotask(() => {
        past.at += by;
        for (const fn of [...listeners]) fn({ state: past.entries[past.at] });
      });
    const was = { history: globalThis.window.history, add: globalThis.window.addEventListener, remove: globalThis.window.removeEventListener };
    globalThis.window.history = {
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
        moved.push(["push"]);
      },
      back: () => {
        moved.push(["back"]);
        move(-1);
      },
      go: (n) => {
        moved.push(["go", n]);
        move(n);
      },
    };
    globalThis.window.addEventListener = (name, fn) => {
      if (name === "popstate") listeners.push(fn);
    };
    globalThis.window.removeEventListener = (name, fn) => {
      if (name === "popstate" && listeners.includes(fn)) listeners.splice(listeners.indexOf(fn), 1);
    };
    return {
      past,
      moved,
      /** Every move the page asked for but putting an entry on. */
      movedBy: () => moved.filter(([what]) => what !== "push"),
      userBack: () => move(-1),
      restore: () => {
        globalThis.window.history = was.history;
        globalThis.window.addEventListener = was.add;
        globalThis.window.removeEventListener = was.remove;
      },
    };
  };
  const asked = (renderer) => renderer.text().includes(EDITOR_WORDS.leaveTitle);

  test("the browser's Back with the view open closes the view first: with something typed nothing is asked and a second Back meets the editor's own question; with nothing typed it stays in the editor", async () => {
    for (const typed of [true, false]) {
      const kept = keptHistory();
      const { renderer } = await mount("tess");
      const notes = noteFocus(renderer);
      const how = typed ? "typed" : "nothing typed";
      try {
        if (typed) await typeTitle(renderer, TYPED);
        const pressId = buttonSaying(renderer, seeAsWords.SEE_IT_AS).props.id;
        const opened = kept.past.at;
        await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
        await until(renderer, () => viewShown(renderer));
        assert.equal(kept.past.at, opened + 1, `${how}: the view puts one entry of its own on top`);
        assert.equal(kept.past.entries[kept.past.at].__naisiOverlays?.length, 1, `${how}: marked as an overlay's`);
        // The browser's Back.
        kept.userBack();
        await until(renderer, () => !viewShown(renderer));
        assert.ok(!viewShown(renderer), `${how}: Back closes the view`);
        assert.ok(!asked(renderer), `${how}: and nothing is asked`);
        assert.equal(kept.past.at, opened, `${how}: back on the entry the view was opened from`);
        assert.deepEqual(kept.movedBy(), [], `${how}: nothing else moved: no Back of the page's own, no leaving`);
        assert.deepEqual(browser.pushed, [], `${how}: the editor not left`);
        assert.deepEqual(notes.focused, [{ id: pressId, viewOpen: false }], `${how}: the focus back on the press, once the view is off the page`);
        if (typed) {
          assert.equal(inputNamed(renderer, EDITOR_WORDS.weekTitleLabel).props.value, TYPED, "the typing is still there");
          // A second Back: the editor's own guard, as before.
          kept.userBack();
          await until(renderer, () => asked(renderer));
          assert.ok(asked(renderer), "a second Back asks the editor's own question");
          assert.equal(inputNamed(renderer, EDITOR_WORDS.weekTitleLabel).props.value, TYPED, "with the typing kept");
          assert.deepEqual(kept.movedBy(), [], "and leaves nothing yet");
        } else {
          assert.equal(kept.past.at, 1, "still on the editor's own entry");
          await renderer.settle();
          assert.ok(!asked(renderer), "and nothing asked");
        }
        assert.ok(!requests.some((line) => line.includes("/save")), `${how}: nothing saved`);
      } finally {
        notes.restore();
        kept.restore();
        stopTimers();
      }
    }
  });

  test("every way out of the view takes its own history entry off first, once: Back to editing, Escape, the browser's own close and Go to it; Escape and the browser's own close together count once", async () => {
    const goToIt = (renderer) => within(dialogOf(renderer)).find((el) => el.type === "button" && textOf(el.children).includes(`"${READY_WORDS.goToIt}"`));
    const ways = [
      ["Back to editing", (renderer) => press(renderer, buttonSaying(renderer, SEE_TYPED_WORDS.backToEditing))],
      [
        "Escape, then the browser's own close",
        async (renderer) => {
          const view = dialogOf(renderer);
          view.props.onKeyDown({ key: "Escape", stopPropagation() {}, preventDefault() {} });
          view.props.onCancel({ preventDefault() {} });
          await renderer.settle();
        },
      ],
      ["Go to it", (renderer) => press(renderer, goToIt(renderer))],
    ];
    for (const [how, closeIt] of ways) {
      const kept = keptHistory();
      const { data, renderer } = await mount("tess");
      try {
        await typeTitle(renderer, TYPED);
        const opened = kept.past.at;
        await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
        await until(renderer, () => viewShown(renderer));
        await closeIt(renderer);
        await until(renderer, () => !viewShown(renderer));
        assert.ok(!viewShown(renderer), `${how}: closed`);
        assert.deepEqual(kept.movedBy(), [["back"]], `${how}: one entry taken off, the view's own`);
        assert.equal(kept.past.at, opened, `${how}: the history as it was before the view opened`);
        assert.ok(!asked(renderer), `${how}: nothing asked`);
        assert.equal(inputNamed(renderer, EDITOR_WORDS.weekTitleLabel).props.value, TYPED, `${how}: the typing kept`);
        if (how === "Go to it") assert.ok(chosen(renderer, missingOf(data.stored.blocks)[0].blockId), "on the block that lacks it");
      } finally {
        kept.restore();
        stopTimers();
      }
    }
  });

  test("a closed view stays closed: an answer for another reader that lands after Back to editing, Escape or Go to it is dropped", async () => {
    const closers = [
      ["Back to editing", (renderer) => press(renderer, buttonSaying(renderer, SEE_TYPED_WORDS.backToEditing))],
      [
        "Escape",
        async (renderer) => {
          dialogOf(renderer).props.onKeyDown({ key: "Escape", stopPropagation() {}, preventDefault() {} });
          await renderer.settle();
        },
      ],
      ["Go to it", (renderer) => press(renderer, within(dialogOf(renderer)).find((el) => el.type === "button" && textOf(el.children).includes(`"${READY_WORDS.goToIt}"`)))],
    ];
    for (const [how, closeIt] of closers) {
      const { renderer } = await mount("tess");
      try {
        await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
        await until(renderer, () => viewShown(renderer));
        let letGo;
        hold = new Promise((resolve) => {
          letGo = resolve;
        });
        const asked = sent.length;
        await press(renderer, buttonSaying(renderer, seeAsWords.ROLE_CHOICE_WORDS.facilitator));
        assert.ok(renderer.text().includes(SEE_TYPED_WORDS.drawing), `${how}: another reader on its way`);
        await closeIt(renderer);
        assert.ok(!viewShown(renderer), `${how}: closed`);
        letGo();
        hold = null;
        await until(renderer, () => sent.length > asked);
        for (let round = 0; round < 5; round += 1) await renderer.settle();
        assert.equal(sent.length, asked + 1, `${how}: the answer for a facilitator came back`);
        assert.ok(!viewShown(renderer), `${how}: and was dropped: the view stays closed`);
        assert.ok(!renderer.text().includes(seeAsWords.seeingAsWords("facilitator")), `${how}: nothing drawn for it`);
        assert.ok(!renderer.text().includes(SEE_TYPED_WORDS.drawing), `${how}: nothing said to be on its way`);
      } finally {
        hold = null;
        stopTimers();
      }
    }
  });

  test("a link in the member's page drawn in the view is not followed; a link to a place on the same page, and a click on no link, are left alone", async () => {
    world.db.poke(W1, { published: true, ready: true });
    const { renderer } = await mount("tess");
    const kept = Object.getOwnPropertyDescriptor(globalThis, "Element");
    class Element {
      constructor(link) {
        this.link = link;
      }
      closest(selector) {
        return selector === "a[href]" ? this.link : null;
      }
    }
    globalThis.Element = Element;
    try {
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => viewShown(renderer));
      const view = dialogOf(renderer);
      const clicked = (href) => {
        let prevented = false;
        const link = href === null ? null : { getAttribute: (name) => (name === "href" ? href : null) };
        view.props.onClickCapture({
          target: new Element(link),
          preventDefault: () => {
            prevented = true;
          },
        });
        return prevented;
      };
      const links = within(view).filter((el) => el.type === "a" && typeof el.props.href === "string" && !el.props.href.startsWith("#"));
      assert.ok(links.length > 0, "the member's page draws links to other pages");
      for (const link of links) assert.equal(clicked(link.props.href), true, `not followed: ${link.props.href}`);
      assert.equal(clicked("#week-top"), false, "a place on the same page");
      assert.equal(clicked(null), false, "a click on no link");
      assert.deepEqual([browser.pushed, browser.replaced], [[], []], "nowhere was gone");
    } finally {
      if (kept) Object.defineProperty(globalThis, "Element", kept);
      else delete globalThis.Element;
      stopTimers();
    }
  });

  test("the member's page drawn in the view sends nothing: with every request failing, ticking and typing in it ask for nothing", async () => {
    world.db.poke(W1, { published: true, ready: true });
    const { renderer } = await mount("tess");
    const real = globalThis.fetch;
    try {
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => viewShown(renderer));
      const asked = [];
      globalThis.fetch = async (url, init = {}) => {
        asked.push(`${init.method ?? "GET"} ${url}`);
        throw new TypeError("Failed to fetch");
      };
      const boxes = () => within(dialogOf(renderer)).filter((el) => el.type === "input" && el.props.type === "checkbox" && typeof el.props.onChange === "function");
      const boxesFound = boxes().length;
      assert.ok(boxesFound > 0, "something to tick");
      for (let at = 0; at < boxesFound; at += 1) {
        const box = boxes()[at];
        box.props.onChange({ target: { checked: !box.props.checked }, currentTarget: { checked: !box.props.checked } });
        await renderer.settle();
      }
      const fields = () => within(dialogOf(renderer)).filter((el) => el.type === "textarea" && typeof el.props.onChange === "function");
      const fieldsFound = fields().length;
      assert.ok(fieldsFound > 0, "somewhere to type");
      for (let at = 0; at < fieldsFound; at += 1) {
        fields()[at].props.onChange({ target: { value: "Typed in See it as" }, currentTarget: { value: "Typed in See it as" } });
        await renderer.settle();
      }
      assert.ok(viewShown(renderer), "the view is still open");
      assert.deepEqual(asked, [], "nothing asked of the site by any of it");
    } finally {
      globalThis.fetch = real;
      stopTimers();
    }
  });

  test("while the request is away the tool says so; refused, in the route's own sentence; never back, in the page's own way; and nothing opens", async () => {
    const { renderer } = await mount("tess");
    try {
      let let_go;
      hold = new Promise((resolve) => {
        let_go = resolve;
      });
      const pressed = press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await renderer.settle();
      assert.ok(renderer.text().includes(SEE_TYPED_WORDS.drawing), "while it is away");
      let_go();
      hold = null;
      await pressed;
      await until(renderer, () => viewShown(renderer));
      assert.ok(viewShown(renderer));
      await press(renderer, buttonSaying(renderer, SEE_TYPED_WORDS.backToEditing));

      // Refused: a title the Save would refuse, in its own sentence.
      await typeTitle(renderer, "");
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => renderer.elements().some((el) => el.props?.role === "alert"));
      const alert = renderer.elements().find((el) => el.props?.role === "alert");
      assert.ok(alert && textOf(alert.children).includes(TITLE_EMPTY), textOf(alert?.children));
      assert.ok(!viewShown(renderer), "nothing opens");

      // Never back: the browser offline, then something else.
      const real = globalThis.fetch;
      try {
        globalThis.fetch = async () => {
          throw new TypeError("Failed to fetch");
        };
        globalThis.navigator.onLine = false;
        await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
        assert.ok(renderer.text().includes(SEE_TYPED_WORDS.offline));
        globalThis.navigator.onLine = true;
        await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
        assert.ok(renderer.text().includes(SEE_TYPED_WORDS.failed));
        assert.ok(!viewShown(renderer));
      } finally {
        globalThis.fetch = real;
        globalThis.navigator.onLine = true;
      }
    } finally {
      stopTimers();
    }
  });

  /** The element whose class is `name` (the stylesheets stood in by their class names), and every one inside it. */
  const classed = (renderer, name) => renderer.elements().filter((el) => String(el.props?.className ?? "").split(" ").includes(name));
  const alertsIn = (node) => within(node).filter((el) => el.props?.role === "alert");

  test("an empty line of the outcomes: See it as names the line on a line of its own under the top bar's row, and the words go as soon as the line has words", async () => {
    w.reset({ ...editorSeed(), [W1]: { ...editorSeed()[W1], blocks: [{ id: "oc-sa00001", type: "outcomes", heading: OUTCOMES_HEADING, items: ["A made-up line to keep.", "A second made-up line."] }, ...sectionedWeekBlocks()] } });
    const { renderer } = await mount("tess");
    try {
      inputNamed(renderer, OUTCOMES_WORDS.line(2)).props.onChange({ target: { value: "" }, currentTarget: { value: "" } });
      await renderer.settle();
      // CHANGED ON PURPOSE: Mark as ready's line (the week lacks minutes, and is typed) is drawn under the row too, never
      // among the tools, where it would squeeze a press; See it as has said nothing there yet.
      const missingLine = READY_WORDS.missingLine(missingOf(world.db.read(W1).blocks).length);
      const [under] = classed(renderer, "topLine");
      assert.ok(under && textOf(under.children).includes(missingLine), "Mark as ready's line, under the row");
      assert.deepEqual(alertsIn(under), [], "and no refusal before anything is pressed");
      assert.ok(!textOf(classed(renderer, "tools")[0].children).includes(missingLine), "nothing of it among the tools");
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => renderer.elements().some((el) => el.props?.role === "alert"));
      assert.ok(!viewShown(renderer), "nothing opens");
      const [bar] = renderer.elements().filter((el) => el.type === "header" && String(el.props.className).split(" ").includes("top"));
      assert.ok(String(bar.props.className).split(" ").includes("topWithLine"), "the bar takes its line");
      const [line] = classed(renderer, "topLine");
      assert.deepEqual(alertsIn(line).map((el) => textOf(el.children)), [JSON.stringify([EDIT_REFUSAL.emptyOutcome(2)])], "the sentence, under the row");
      const [tools] = classed(renderer, "tools");
      assert.deepEqual(alertsIn(tools), [], "nothing said inside the row of tools, where it would push Save off");
      // Words typed on the line again: the sentence goes at once, with no press.
      inputNamed(renderer, OUTCOMES_WORDS.line(2)).props.onChange({ target: { value: "A second made-up line, again." }, currentTarget: { value: "A second made-up line, again." } });
      await renderer.settle();
      assert.ok(!renderer.text().includes(EDIT_REFUSAL.emptyOutcome(2)), "gone with its cause");
      assert.deepEqual(alertsIn(classed(renderer, "topLine")[0]), [], "and nothing refused is left under the row");
    } finally {
      stopTimers();
    }
  });

  test("an empty line of the outcomes: See it as's message stays while any line is empty, reads as the lines now stand, goes when none is, and is not said again until the next press", async () => {
    const KEEP = "A made-up line to keep.";
    w.reset({ ...editorSeed(), [W1]: { ...editorSeed()[W1], blocks: [{ id: "oc-sa00001", type: "outcomes", heading: OUTCOMES_HEADING, items: [KEEP, "A second made-up line.", "A third made-up line."] }, ...sectionedWeekBlocks()] } });
    const { renderer } = await mount("tess");
    const said = () => alertsIn(classed(renderer, "topLine")[0] ?? { children: [] }).map((el) => textOf(el.children));
    const lineTo = async (n, value) => {
      inputNamed(renderer, OUTCOMES_WORDS.line(n)).props.onChange({ target: { value }, currentTarget: { value } });
      await renderer.settle();
    };
    try {
      // Line 2 emptied and refused by See it as.
      await lineTo(2, "");
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => said().length > 0);
      assert.deepEqual(said(), [JSON.stringify([EDIT_REFUSAL.emptyOutcome(2)])]);
      // Line 1 taken out from the outcomes' list in the panel: the empty line is line 1 now, and the message says so.
      await press(renderer, renderer.elements().find((el) => el.props?.id === chooseIdOf("oc-sa00001")));
      await press(renderer, renderer.elements().find((el) => el.type === "button" && el.props["aria-label"] === OUTCOMES_WORDS.list.more(KEEP)));
      await press(renderer, buttonSaying(renderer, OUTCOMES_WORDS.list.remove));
      assert.equal(inputNamed(renderer, OUTCOMES_WORDS.line(1)).props.value, "", "the empty line is line 1 now");
      assert.deepEqual(said(), [JSON.stringify([EDIT_REFUSAL.emptyOutcome(1)])], "the message follows the line's new number, with no press");
      // Filled: gone.
      await lineTo(1, "A line typed into the empty one.");
      assert.deepEqual(said(), [], "gone with its cause");
      assert.ok(!renderer.text().includes("of the outcomes is empty"));
      // Another line emptied: nothing is said until the next press.
      await lineTo(2, "");
      assert.deepEqual(said(), [], "an old sentence never comes back by itself");
      assert.ok(!renderer.text().includes("of the outcomes is empty"));
      await press(renderer, buttonSaying(renderer, seeAsWords.SEE_IT_AS));
      await until(renderer, () => said().length > 0);
      assert.deepEqual(said(), [JSON.stringify([EDIT_REFUSAL.emptyOutcome(2)])], "said again at the next press");
    } finally {
      stopTimers();
    }
  });

  test("typedProblemNow: an empty line of the outcomes as the lines now stand, while any is empty; any other refusal while it still holds", () => {
    const outcomes = (items) => [{ id: "oc-sa00002", type: "outcomes", heading: OUTCOMES_HEADING, items }, ...sectionedWeekBlocks()];
    assert.equal(typedProblemNow(EDIT_REFUSAL.emptyOutcome(2), outcomes(["", "A made-up line."])), EDIT_REFUSAL.emptyOutcome(1));
    assert.equal(typedProblemNow(EDIT_REFUSAL.emptyOutcome(1), outcomes(["A made-up line.", "Another made-up line.", ""])), EDIT_REFUSAL.emptyOutcome(3));
    assert.equal(typedProblemNow(EDIT_REFUSAL.emptyOutcome(2), outcomes(["A made-up line.", "Another made-up line."])), null);
    assert.equal(typedProblemNow("A made-up sentence no check says.", outcomes(["A made-up line."])), null);
  });

  test("an outcomes with its only line empty: Save is refused in the same sentence, which goes as soon as the line has words", async () => {
    w.reset({ ...editorSeed(), [W1]: { ...editorSeed()[W1], blocks: [{ id: "oc-sa00001", type: "outcomes", heading: OUTCOMES_HEADING, items: ["A made-up line to keep."] }, ...sectionedWeekBlocks()] } });
    const { renderer } = await mount("tess");
    try {
      inputNamed(renderer, OUTCOMES_WORDS.line(1)).props.onChange({ target: { value: "" }, currentTarget: { value: "" } });
      await renderer.settle();
      const before = everything();
      await press(renderer, buttonSaying(renderer, EDITOR_WORDS.save));
      await until(renderer, () => renderer.text().includes(EDIT_REFUSAL.emptyOutcome(1)));
      assert.ok(renderer.text().includes(EDIT_REFUSAL.emptyOutcome(1)), "the Save's answer, in the same sentence");
      assert.equal(everything(), before, "nothing saved");
      inputNamed(renderer, OUTCOMES_WORDS.line(1)).props.onChange({ target: { value: "A made-up line, typed again." }, currentTarget: { value: "A made-up line, typed again." } });
      await renderer.settle();
      assert.ok(!renderer.text().includes(EDIT_REFUSAL.emptyOutcome(1)), "gone with its cause, before any press");
      // Emptied again: the Save's old answer is not said again until the next Save.
      inputNamed(renderer, OUTCOMES_WORDS.line(1)).props.onChange({ target: { value: "" }, currentTarget: { value: "" } });
      await renderer.settle();
      assert.ok(!renderer.text().includes(EDIT_REFUSAL.emptyOutcome(1)), "an old answer never comes back by itself");
    } finally {
      stopTimers();
    }
  });

  // -------------------------------------------------------------------------
  // 5. Where the editor meets who can open a week
  // -------------------------------------------------------------------------

  test("5a. Opens: the one function's answer for the week as the page holds it, changing at once with Mark as ready and Not ready", async () => {
    world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()) });
    const { renderer } = await mount("tess");
    try {
      assert.ok(renderer.text().includes(READY_WORDS.opens));
      assert.ok(renderer.text().includes(OPENS_LINE.notReady));
      assert.ok(!renderer.text().includes(OPENS_LINE.ready));
      await press(renderer, buttonSaying(renderer, READY_WORDS.markAsReady));
      assert.ok(renderer.text().includes(OPENS_LINE.ready), "marked ready: open to everybody with a place");
      await press(renderer, buttonSaying(renderer, NOT_READY));
      assert.ok(renderer.text().includes(OPENS_LINE.notReady), "taken back: shut again");
    } finally {
      stopTimers();
    }
    const resting = readFileSync(join(SRC, "features", "courses", "weekEditor", "panels", "resting.tsx"), "utf8");
    assert.match(resting, /weekOpensTo\(facts, "participant", true\) \? OPENS_LINE\.ready : OPENS_LINE\.notReady/, "asked of the one function, with no rule of the editor's own");
  });

  test("5b. beside Mark as ready: the Weeks tab's own line, from its own read, exactly while the week is not marked ready", async () => {
    world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()) });
    const data = await dataFor("tess");
    assert.deepEqual(data.readyEmails, [], "nothing in the email's window on this day");
    // As the server read it: the groups marking it ready would email (the Weeks tab's own read, asked by the page).
    const names = ["Spring Tuesdays"];
    who = "tess";
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(createElement(HandEditor, { data: { ...data, readyEmails: names } }));
    try {
      const line = readySendsEmailWords(1, names);
      assert.ok(renderer.text().includes(line), "shown while not marked ready");
      await press(renderer, buttonSaying(renderer, READY_WORDS.markAsReady));
      assert.ok(!renderer.text().includes(line), "gone once marked ready");
    } finally {
      stopTimers();
    }
    const open = readFileSync(join(SRC, "features", "courses", "weekEditor", "open.ts"), "utf8");
    assert.match(open, /groupsEmailedOnReady\(db, run, weekNumber, new Date\(\)\)/, "the page reads the Weeks tab's own read");
  });

  test("5b'. when that line is shown is one function, which the Weeks tab's week page and the editor's Mark as ready both ask, with no condition of their own and no stand-in for the groups", () => {
    const week = { hasPage: true, empty: false, ready: false };
    const names = ["Spring Tuesdays"];
    assert.equal(readySendsEmailShown(week, true, names), true, "a page with something in it, not ready, on an intake's course, with a group in the window");
    assert.equal(readySendsEmailShown({ ...week, ready: true }, true, names), false, "marked ready");
    assert.equal(readySendsEmailShown({ ...week, hasPage: false }, true, names), false, "no page");
    assert.equal(readySendsEmailShown({ ...week, empty: true }, true, names), false, "a page with nothing in it");
    assert.equal(readySendsEmailShown(week, false, names), false, "a course of the combined form");
    assert.equal(readySendsEmailShown(week, true, []), false, "no group in the window");
    const tab = readFileSync(join(SRC, "features", "applications", "weeks", "WeekPageView.tsx"), "utf8");
    const ready = readFileSync(join(SRC, "features", "courses", "weekEditor", "MarkAsReady.tsx"), "utf8");
    assert.match(tab, /\{readySendsEmailShown\(page, perCourse, readyEmails\) && \(/, "the Weeks tab asks it");
    assert.match(ready, /readySendsEmailShown\(stands, true, data\.readyEmails\) \?/, "the editor asks it");
    for (const [file, text] of [
      ["WeekPageView.tsx", tab],
      ["MarkAsReady.tsx", ready],
    ]) {
      assert.doesNotMatch(text, /readyEmails\.length > 0/, `${file}: no condition of its own`);
      assert.doesNotMatch(text, /readyEmails \?\? \[\]/, `${file}: no stand-in for page data that carries none`);
    }
  });

  test("5c. Not ready's question is true: once it is not ready, the member's own overview says the week is shut, and open again once ready", async () => {
    world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()), published: true, ready: true });
    world.db.seed(`courseProgress/${SPRING}__mo__src-s1`, { runId: SPRING, uid: "mo", weekNumber: 1, itemKind: "material", itemId: "src-s1", completed: true, completedAt: NOW });
    const opensToMo = async () => (await call("mo", overview.GET, { runId: SPRING }, { course: true })).body.weekSchedule.find((week) => week.weekNumber === 1)?.open;
    assert.equal(await opensToMo(), true, "marked ready: open to Mo");
    const { renderer } = await mount("tess");
    try {
      await press(renderer, buttonSaying(renderer, NOT_READY));
      assert.ok(renderer.text().includes(READY_WORDS.notReadyShut), "asked first");
      await press(renderer, buttonSaying(renderer, READY_WORDS.notReadyConfirm));
      assert.equal(await opensToMo(), false, "they can't open it");
      await press(renderer, buttonSaying(renderer, READY_WORDS.markAsReady));
      assert.equal(await opensToMo(), true, "until it is marked ready again");
    } finally {
      stopTimers();
    }
  });

  test("5d. the offer to tell people follows whether the week opens to them: none after a Save of a week not marked ready, then offered once it is marked ready, and gone with Not ready", async () => {
    world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()), published: true, ready: false });
    const { renderer } = await mount("tess");
    try {
      await typeTitle(renderer, "A title for a week marked ready later");
      await press(renderer, buttonSaying(renderer, EDITOR_WORDS.save));
      assert.equal(world.db.read(W1).title, "A title for a week marked ready later");
      assert.ok(!renderer.text().includes(TELL_PAGE.titleAfterSave), "not offered: nobody with a place can open it");
      await press(renderer, buttonSaying(renderer, READY_WORDS.markAsReady));
      assert.equal(world.db.read(W1).ready, true);
      assert.ok(renderer.text().includes(TELL_PAGE.titleAfterSave), "the newest Save offered once the week opens to them");
      assert.ok(buttonSaying(renderer, TELL_PAGE.tellFromHistory));
      await press(renderer, buttonSaying(renderer, NOT_READY));
      assert.ok(!renderer.text().includes(TELL_PAGE.titleAfterSave), "and taken away with Ready");
      assert.ok(!requests.some((line) => line.includes("/tell")), "nothing asked of the tell route by any of it");
    } finally {
      stopTimers();
    }
  });

  test("5e. a Save of a draft, then Mark as ready (which publishes it): nothing offered about that Save, which nobody could have seen", async () => {
    world.db.poke(W1, { blocks: complete(sectionedWeekBlocks()), published: false, ready: false });
    const { renderer } = await mount("tess");
    try {
      await typeTitle(renderer, "A title saved while the week is a draft");
      await press(renderer, buttonSaying(renderer, EDITOR_WORDS.save));
      assert.equal(world.db.read(W1).title, "A title saved while the week is a draft");
      assert.ok(!renderer.text().includes(TELL_PAGE.titleAfterSave), "not offered: a draft");
      await press(renderer, buttonSaying(renderer, READY_WORDS.markAsReady));
      assert.deepEqual([world.db.read(W1).ready, world.db.read(W1).published], [true, true], "marked ready, and so published");
      assert.ok(!renderer.text().includes(TELL_PAGE.titleAfterSave), "still not offered: that Save was of a draft");
      assert.ok(!buttonSaying(renderer, TELL_PAGE.tellFromHistory));
      assert.ok(!requests.some((line) => line.includes("/tell")), "nothing asked of the tell route");
    } finally {
      stopTimers();
    }
  });
});
