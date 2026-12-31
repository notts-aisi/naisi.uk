/**
 * START HERE IN THE EDITOR: its Save (`PUT /api/courses/runs/[runId]/guide/[doc]/save`),
 * its page (`/edit/[runId]/pages/[page]`) and the Weeks tab's Course pages card.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the week editor's own suites' (`tests/week-editor-see-it-as.test.mjs`):
 * Spring 2027's AGI Strategy intake names the AGI course's Spring run, Tess
 * leads it, Mo holds a place in its one group, Fern facilitates that group,
 * Lloyd reviews it; Nadia leads Spring's other intake. Claudia leads the
 * Autumn programme, a combined form's course, whose run keeps today's loader.
 *
 * Held:
 *  1. THE SAVE'S GATE, as every reader: only an admin and the intake's lead;
 *     a view-as session refused first, in its own sentence; a combined form's
 *     course refused for its admin and its lead; nothing written for anybody
 *     refused.
 *  2. WHAT IT STORES: the page as its sanitiser reads it, with who and when
 *     inside the stored map, which no reader and no copy carries; the mark's
 *     refusal naming who and when; a page over its caps refused in the
 *     check's own sentence; a run being destroyed; the Glossary from an
 *     admin and from the intake's lead.
 *  3. THE PAGE (`/edit/[runId]/pages/[page]`), by its layout and by itself,
 *     as every reader: only an admin and the intake's lead; a view-as session
 *     sent to the member's own course page; a combined form's course
 *     forwarded to its Weeks tab for its admin and refused for its lead; a
 *     name that is no page back to the Weeks tab; Start here drawn as the
 *     member's page draws it, in the frame, with the staff line where the
 *     member's page names who reads reflections; nothing written.
 *  4. THE WEEKS TAB'S COURSE PAGES CARD on an intake's course, for the lead
 *     and for an admin: when and by whom each page was last saved, Edit into
 *     the editor for both, the facilitators' two and the Markdown loaders an
 *     admin's alone.
 *  5. THE FRAME every editor page that is not a week shares: a page that
 *     names neither its crumb nor its line under Save draws today's two
 *     ("Course pages", live at once for everybody with a place); a page that
 *     names both draws its own and neither of today's.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { glossaryDoc, startHereDoc } from "./lib/guideFixture.mjs";
import { COURSE_TWO, INTAKE, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { AGI, COURSE, NOW, ROUND, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__coursePageEditor");
const { world, call, courseRoute, loadTs, everything, draw } = w;

const R = { save: await courseRoute("runs", "[runId]", "guide", "[doc]", "save") };
const PAGES = join("app", "(app)", "edit", "[runId]", "pages", "[page]");
const Page = (await loadTs(join(PAGES, "page.tsx"))).default;
const Layout = (await loadTs(join(PAGES, "layout.tsx"))).default;
const { editCoursePagePath } = await loadTs(join("lib", "courses", "weekEditor", "pagePaths.ts"));
const { weeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const { COURSE_PAGES_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));
const TabPage = await w.tabsPage("weeks", "page.tsx");
const M = await loadTs(join("lib", "courses", "guide", "model.ts"));
const { guidePageMark, PAGE_SAVE_WORDS } = await loadTs(join("lib", "courses", "guide", "pageSave.ts"));
const { COURSE_PAGE_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const RUN_PATH = `courseRuns/${SPRING}`;
const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });

/** The editor's own suites' world, with Start here on the Spring run and on the Autumn run. */
function editorSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  seed[RUN_PATH] = { ...seed[RUN_PATH], startDate: "2027-02-08", startHere: startHereDoc() };
  seed[`courseRuns/${RUN.agi}`] = { ...seed[`courseRuns/${RUN.agi}`], startHere: startHereDoc() };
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
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(editorSeed());
  world.viewAs = false;
});

/** Start here as stored now, read as the store reads it. */
const storedStartHere = (runPath = RUN_PATH) => M.readRunStartHere(world.db.read(runPath));
/** The mark the editor would open on now. */
const markNow = (runPath = RUN_PATH) => guidePageMark(storedStartHere(runPath));
/** The page as the editor sends it: the opening, the sections and the credit line, typed. */
const pageOf = (doc) => ({ lead: doc.lead, sections: doc.sections, credit: doc.credit });
/** Start here with one more section typed at its end. */
const typed = (heading = "A section typed in the editor", body = [p(run("Words typed under it."))]) => {
  const doc = startHereDoc();
  return pageOf({ ...doc, sections: [...doc.sections, { heading, level: 2, body }] });
};
const save = (who, body, { runId = SPRING, doc = "start-here", ...options } = {}) => call(who, R.save.PUT, { runId, doc }, { body, course: true, ...options });

// ---------------------------------------------------------------------------
// 1. The Save's gate
// ---------------------------------------------------------------------------

describe("1. the Save: only an admin and the intake's lead, a view-as session refused first, nothing written for anybody refused", () => {
  test("every reader", async () => {
    const before = everything();
    const refused = [
      ["nobody", "a member on nothing"],
      ["mo", "somebody with a place on the course"],
      ["fern", "a facilitator of the course's group"],
      ["lloyd", "the intake's reviewer"],
      ["nadia", "the lead of another course"],
      ["claudia", "the lead of a programme on a combined form"],
      ["chloe", "a member placed on another course"],
      ["rahul", "a facilitator on another course"],
      ["yusuf", "committee the Students' Union recognises, named on nothing here"],
      ["drew", "a course drafter"],
    ];
    assert.equal((await save(null, { mark: markNow(), page: typed() })).status, 401, "signed out");
    for (const [who, whom] of refused) {
      const answer = await save(who, { mark: markNow(), page: typed() });
      assert.equal(answer.status, 403, whom);
      assert.deepEqual(answer.body, { error: "Forbidden" }, `${whom}: nothing but the refusal`);
    }
    const viewing = await save("zach", { mark: markNow(), page: typed() }, { viewAs: true });
    assert.equal(viewing.status, 403, "a view-as session");
    assert.notEqual(viewing.body.error, "Forbidden", "in its own sentence");
    assert.equal(everything(), before, "nothing written for anybody refused");
  });

  test("a course of the older combined form is refused for its admin and its lead, before the body is read", async () => {
    const before = everything();
    for (const who of ["zach", "claudia"]) {
      const answer = await save(who, "not even JSON", { runId: RUN.agi });
      assert.deepEqual([answer.status, answer.body], [403, { error: "Forbidden" }], who);
    }
    assert.equal(everything(), before);
  });

  test("the address is checked before the body: a page that is neither start-here nor glossary", async () => {
    const answer = await save("tess", "not even JSON", { doc: "handbook" });
    assert.equal(answer.status, 400);
    assert.match(answer.body.error, /start-here or glossary/);
  });
});

// ---------------------------------------------------------------------------
// 2. What it stores
// ---------------------------------------------------------------------------

describe("2. what the Save stores", () => {
  for (const [who, uid] of [
    ["the intake's lead", "tess"],
    ["an admin", "zach"],
  ]) {
    test(`${who}: the page as its sanitiser reads it, live at once, with who and when inside the stored map`, async () => {
      const page = typed();
      const answer = await save(uid, { mark: markNow(), page });
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body).sort(), ["mark", "saved"]);
      assert.equal(answer.body.saved, true);
      const raw = world.db.read(RUN_PATH).startHere;
      assert.equal(raw.changedByUid, uid);
      assert.equal(M.readGuideChange(world.db.read(RUN_PATH), "start-here").at?.getTime(), NOW.getTime());
      // The stored title is kept, never offered; everything else is the page as typed.
      assert.deepEqual(storedStartHere(), { title: startHereDoc().title, ...page });
      assert.equal(answer.body.mark, markNow(), "the answer's mark is the stored page's");
    });
  }

  test("no reader and no copy carries who or when: the readers read the named fields alone", async () => {
    await save("tess", { mark: markNow(), page: typed() });
    const stored = world.db.read(RUN_PATH);
    assert.ok("changedAt" in stored.startHere && "changedByUid" in stored.startHere, "both keys are stored");
    const copy = M.runGuideFields(stored);
    assert.deepEqual(Object.keys(copy.startHere).sort(), ["credit", "lead", "sections", "title"]);
    assert.ok(!JSON.stringify(copy).includes("changedByUid") && !JSON.stringify(M.readRunStartHere(stored)).includes("changedAt"));
    assert.deepEqual([...M.GUIDE_CHANGE_KEYS], ["changedAt", "changedByUid"]);
  });

  test("a Save from a page opened before somebody else's: refused, naming who and when, and nothing written", async () => {
    const opened = markNow();
    assert.equal((await save("tess", { mark: opened, page: typed("Tess's section") })).status, 200);
    const after = everything();
    const late = await save("zach", { mark: opened, page: typed("The admin's section") });
    assert.equal(late.status, 409);
    assert.match(late.body.error, /^Nothing was saved: Tess changed Start here at \S+ on \w{3} \d{1,2} \w{3}, after you opened it\. Open it again to see their change\.$/);
    assert.equal(late.body.changed.name, "Tess");
    assert.equal(everything(), after, "nothing written");
  });

  test("a Save landing inside the write after the page was read outside it: refused, naming who, and nothing of it written", async () => {
    const opened = markNow();
    const theirs = { ...startHereDoc(), lead: [p(run("Words saved by somebody else meanwhile."))], changedAt: NOW, changedByUid: "nadia" };
    // Somebody else's Save lands after the route has read the run and before its transaction reads it again.
    const real = world.db.runTransaction;
    world.db.runTransaction = async (fn) => {
      world.db.runTransaction = real;
      world.db.seed(RUN_PATH, { ...world.db.read(RUN_PATH), startHere: theirs });
      return real.call(world.db, fn);
    };
    try {
      const late = await save("tess", { mark: opened, page: typed() });
      assert.equal(late.status, 409, JSON.stringify(late.body));
      assert.match(late.body.error, /^Nothing was saved: Nadia changed Start here at /);
    } finally {
      world.db.runTransaction = real;
    }
    assert.deepEqual(world.db.read(RUN_PATH).startHere.lead, theirs.lead, "their Save stands, and nothing of this one is written");
  });

  test("a page loaded from Markdown since, which says nobody: refused plainly", async () => {
    const opened = markNow();
    world.db.seed(RUN_PATH, { ...world.db.read(RUN_PATH), startHere: { ...startHereDoc(), lead: [p(run("Loaded again."))] } });
    const late = await save("tess", { mark: opened, page: typed() });
    assert.deepEqual([late.status, late.body.error, late.body.changed], [409, COURSE_PAGE_WORDS.changed("Start here"), null]);
  });

  test("a page over its caps: refused in the check's own sentence, and nothing written", async () => {
    const before = everything();
    const long = "A heading far too long ".repeat(10).trim();
    const answer = await save("tess", { mark: markNow(), page: typed(long) });
    assert.equal(answer.status, 400);
    assert.equal(answer.body.error, `“${long}”: the heading is ${long.length} characters; the most is 160.`);
    const empty = await save("tess", { mark: markNow(), page: typed("") });
    assert.equal(empty.body.error, "A section’s heading has no words: give it some.");
    const nothing = await save("tess", { mark: markNow(), page: { lead: [], sections: [], credit: [] } });
    assert.equal(nothing.body.error, PAGE_SAVE_WORDS.empty);
    assert.equal(everything(), before);
  });

  test("a body that is not a page: refused", async () => {
    for (const body of ["not even JSON", {}, { mark: markNow() }, { page: typed() }]) assert.equal((await save("tess", body)).status, 400, JSON.stringify(body));
  });

  test("a run being destroyed: refused, as the loader refuses it", async () => {
    world.db.seed(RUN_PATH, { ...world.db.read(RUN_PATH), destroying: true });
    const answer = await save("zach", { mark: markNow(), page: typed() });
    assert.deepEqual([answer.status, answer.body.error], [409, PAGE_SAVE_WORDS.destroying]);
  });

  test("a Save that changes nothing writes nothing", async () => {
    const before = everything();
    const answer = await save("tess", { mark: markNow(), page: pageOf(startHereDoc()) });
    assert.deepEqual(answer.body, { saved: false, mark: markNow() });
    assert.equal(everything(), before);
  });

  test("the Glossary, through the same route, from an admin", async () => {
    world.db.seed(RUN_PATH, { ...world.db.read(RUN_PATH), glossary: glossaryDoc() });
    const doc = glossaryDoc();
    const page = { lead: doc.lead, columns: doc.columns, terms: [...doc.terms, { term: [run("Lamp room")], definition: [run("Where the light is kept.")] }], after: doc.after };
    const answer = await save("zach", { mark: guidePageMark(M.readRunGlossary(world.db.read(RUN_PATH))), page }, { doc: "glossary" });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(M.readRunGlossary(world.db.read(RUN_PATH)).terms.length, doc.terms.length + 1);
    assert.equal(world.db.read(RUN_PATH).glossary.changedByUid, "zach");
  });

  // CHANGED ON PURPOSE: the lead was refused the Glossary until its form in the editor existed; it does now, so the
  // intake's lead saves it as an admin does (`tests/course-glossary-editor.test.mjs` holds the rest).
  test("the Glossary from the intake's lead: saved, as Start here is", async () => {
    world.db.seed(RUN_PATH, { ...world.db.read(RUN_PATH), glossary: glossaryDoc() });
    const doc = glossaryDoc();
    const page = { lead: doc.lead, columns: doc.columns, terms: doc.terms, after: [p(run("Typed by the lead."))] };
    const answer = await save("tess", { mark: guidePageMark(M.readRunGlossary(world.db.read(RUN_PATH))), page }, { doc: "glossary" });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(M.readRunGlossary(world.db.read(RUN_PATH)).after, [p(run("Typed by the lead."))]);
    assert.equal(world.db.read(RUN_PATH).glossary.changedByUid, "tess");
    assert.equal((await save("tess", { mark: markNow(), page: typed() })).status, 200);
  });
});

// ---------------------------------------------------------------------------
// 3. The page
// ---------------------------------------------------------------------------

describe("3. the page: only an admin and the intake's lead, drawn as the member's Start here is drawn", () => {
  const AT = { runId: SPRING, page: "start-here" };
  const open = async (who, params = AT, { viewAs = false } = {}) => {
    world.viewAs = viewAs;
    try {
      return await draw(who, Page, params);
    } finally {
      world.viewAs = false;
    }
  };
  const REFUSED = [
    ["nobody", "a member on nothing"],
    ["mo", "somebody with a place on the course"],
    ["fern", "a facilitator of the course's group"],
    ["lloyd", "the intake's reviewer"],
    ["nadia", "the lead of another course"],
    ["claudia", "the lead of a programme on a combined form"],
    ["drew", "a course drafter"],
  ];

  test("everybody else is sent to My programmes, by the layout and by the page, and nothing is written", async () => {
    const before = everything();
    for (const [who, what] of REFUSED) {
      assert.equal((await draw(who, Layout, AT, { children: "the page" })).to, "/learn", `${who} (${what}): layout`);
      assert.equal((await open(who)).to, "/learn", `${who} (${what}): page`);
    }
    assert.equal(everything(), before);
  });

  test("signed out: to sign in, coming back here; a view-as session: to the member's own course page", async () => {
    assert.equal((await open(null)).to, `/login?next=${encodeURIComponent(editCoursePagePath(SPRING, "start-here"))}`);
    for (const runId of [SPRING, "no-such-run"]) assert.equal((await open("tess", { runId, page: "start-here" }, { viewAs: true })).to, `/learn/${runId}`);
  });

  test("a course of the older combined form: its admin is forwarded to its Weeks tab, where today's loader stays; its lead is refused", async () => {
    assert.equal((await open("zach", { runId: RUN.agi, page: "start-here" })).to, weeksPath(ROUND, AGI));
    assert.equal((await open("claudia", { runId: RUN.agi, page: "start-here" })).to, "/learn");
  });

  // CHANGED ON PURPOSE: the Glossary went back to the Weeks tab until it had a form here; it has one now.
  test("a name that is no page goes back to the intake's Weeks tab; the Glossary draws its own form", async () => {
    assert.equal((await open("tess", { runId: SPRING, page: "handbook" })).to, weeksPath(TERM, INTAKE));
    assert.equal((await open("tess", { runId: SPRING, page: "glossary" })).to, null);
  });

  for (const who of ["tess", "zach"]) {
    test(`${who}: Start here drawn in the frame, as the member's page draws it, with the staff line and nothing written`, async () => {
      const before = everything();
      const page = await open(who);
      assert.equal(page.to, null);
      for (const said of [
        "Weeks",
        "Course pages",
        "Start here",
        "See it as",
        "Save",
        COURSE_PAGE_WORDS.liveAtOnce,
        COURSE_PAGE_WORDS.reflectionsLine,
        ...startHereDoc().sections.map((section) => section.heading),
        "Adapted from",
      ]) {
        assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}`);
      }
      // The staff line sits straight after the member's own Reflections paragraph, and the title line is never drawn.
      assert.ok(page.text.indexOf("Jot a few lines for each as you go.") < page.text.indexOf(COURSE_PAGE_WORDS.reflectionsLine));
      assert.ok(page.text.indexOf(COURSE_PAGE_WORDS.reflectionsLine) < page.text.indexOf("Go further."));
      assert.ok(!page.text.includes(startHereDoc().title), "the title line is kept and not drawn");
      const data = page.element.props.data;
      assert.equal(data.weeksHref, weeksPath(TERM, INTAKE));
      assert.equal(data.seeItAsHref, `/see-as/${SPRING}/participant/start-here`);
      assert.equal(data.stored.mark, markNow());
      // CHANGED ON PURPOSE: `dates`, what each date from the course reads as now, for the chips (never stored).
      assert.deepEqual(Object.keys(data).sort(), ["courseName", "dates", "eyebrow", "runId", "seeItAsHref", "shownCrest", "stored", "termLabel", "weeksHref"]);
      assert.equal(everything(), before);
    });
  }

  test("a course with no Start here yet: an empty page to write in, its mark the mark of none", async () => {
    const { startHere, ...rest } = world.db.read(RUN_PATH);
    assert.ok(startHere);
    world.db.seed(RUN_PATH, rest);
    const data = (await open("tess")).element.props.data;
    assert.deepEqual([data.stored.lead, data.stored.sections, data.stored.credit, data.stored.mark], [[], [], [], guidePageMark(null)]);
  });
});

// ---------------------------------------------------------------------------
// 4. The Weeks tab's Course pages card
// ---------------------------------------------------------------------------

describe("4. the Course pages card, under the weeks on an intake's Weeks tab", () => {
  const TAB = { roundId: TERM, programmeId: INTAKE };

  // CHANGED ON PURPOSE: the Glossary's row said an admin loads it; it has Edit into its form now, for the lead too.
  test("the intake's lead: Start here and the Glossary, each with its line and Edit, and nothing of the facilitators' or the loaders", async () => {
    const page = await draw("tess", TabPage, TAB);
    assert.equal(page.to, null);
    for (const said of [
      COURSE_PAGES_WORDS.title,
      COURSE_PAGES_WORDS.belongTo("Spring 2027"),
      COURSE_PAGES_WORDS.forParticipants,
      `Start here ${COURSE_PAGES_WORDS.written} ${COURSE_PAGES_WORDS.edit}`,
      `Glossary ${COURSE_PAGES_WORDS.notWritten} ${COURSE_PAGES_WORDS.edit}`,
    ]) {
      assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}\n${page.text.slice(0, 600)}`);
    }
    for (const absent of [COURSE_PAGES_WORDS.forFacilitators, "Handbook", "Printables", COURSE_PAGES_WORDS.loadFromMarkdown, "Course documents: an admin loads these.", "Replace"]) {
      assert.ok(!page.text.includes(absent), absent);
    }
    assert.match(page.html, new RegExp(`<a[^>]*href="${editCoursePagePath(SPRING, "start-here").replace(/[/.]/g, "\\$&")}"[^>]*aria-label="Edit Start here"`));
    assert.match(page.html, new RegExp(`<a[^>]*href="${editCoursePagePath(SPRING, "glossary").replace(/[/.]/g, "\\$&")}"[^>]*aria-label="Edit Glossary"`));
  });

  test("after a Save from the editor, the line says when and by whom, by the names rule for the reader", async () => {
    assert.equal((await save("tess", { mark: markNow(), page: typed() })).status, 200);
    // The card's readers are the committee and admins: the full name, never only the first.
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, TabPage, TAB);
      assert.match(page.text, /Start here Changed \w{3} \d{1,2} \w{3} by Tess Okoro Edit/, who);
    }
  });

  // CHANGED ON PURPOSE: the card said "somebody" for an account that is gone; it says the names rule's own word now.
  test("a page last saved by an account that is gone names it by the names rule's word for one", async () => {
    assert.equal((await save("tess", { mark: markNow(), page: typed() })).status, 200);
    const { startHere, ...rest } = world.db.read(RUN_PATH);
    world.db.seed(RUN_PATH, { ...rest, startHere: { ...startHere, changedByUid: "an-account-that-is-gone" } });
    const page = await draw("zach", TabPage, TAB);
    assert.match(page.text, /Start here Changed \w{3} \d{1,2} \w{3} by NAISI member Edit/);
  });

  // CHANGED ON PURPOSE: the Glossary's row had the loader's Load for an admin; it has Edit now, its loader folded with Start here's.
  test("an admin: the same, with the facilitators' two and both pages' Markdown loaders folded", async () => {
    const page = await draw("zach", TabPage, TAB);
    for (const said of [COURSE_PAGES_WORDS.title, `Start here ${COURSE_PAGES_WORDS.written} ${COURSE_PAGES_WORDS.edit}`, `Glossary ${COURSE_PAGES_WORDS.notWritten} ${COURSE_PAGES_WORDS.edit}`, COURSE_PAGES_WORDS.forFacilitators, "Handbook", "Printables", COURSE_PAGES_WORDS.loadFromMarkdown]) {
      assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}\n${page.text.slice(0, 800)}`);
    }
  });

  test("a combined form's course keeps today's card, for its admin and its lead", async () => {
    assert.ok((await draw("claudia", TabPage, { roundId: ROUND, programmeId: AGI })).text.includes("Course documents: an admin loads these."));
    const admin = await draw("zach", TabPage, { roundId: ROUND, programmeId: AGI });
    assert.ok(admin.text.includes("Course documents") && !admin.text.includes(COURSE_PAGES_WORDS.title));
  });

  test("drawing the card writes nothing", async () => {
    const before = everything();
    for (const who of ["tess", "zach"]) await draw(who, TabPage, TAB);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 5. The frame
// ---------------------------------------------------------------------------

describe("5. the frame every editor page that is not a week shares", () => {
  const FRAME = join("features", "courses", "weekEditor", "pageFrame", "PageFrame.tsx");
  const data = { runId: SPRING, courseName: "A made-up course", termLabel: "A made-up term", shownCrest: null, weeksHref: weeksPath(TERM, INTAKE) };
  const frame = async (props) => {
    const PageFrame = (await loadTs(FRAME)).default;
    const element = createElement(PageFrame, { data, pageName: "A made-up page", unsaved: false, saving: false, savedAt: null, onSave: () => {}, seeItAsHref: null, menu: [], ...props }, "The page's own words.");
    return renderToStaticMarkup(element);
  };

  test("a page that names neither draws today's crumb and today's line under Save", async () => {
    const html = await frame({});
    assert.match(html, new RegExp(`>${COURSE_PAGES_WORDS.title}</span>`));
    assert.ok(html.includes(`>${COURSE_PAGE_WORDS.liveAtOnce}</p>`), html);
    assert.ok(html.includes("A made-up page") && html.includes("The page&#x27;s own words."), html);
  });

  test("a page that names both draws its own, and neither of today's", async () => {
    const html = await frame({ crumb: "A crumb of its own", saveNote: "A line of its own under Save." });
    assert.match(html, />A crumb of its own<\/span>/);
    assert.ok(html.includes(">A line of its own under Save.</p>"), html);
    assert.ok(!html.includes(COURSE_PAGES_WORDS.title), "no Course pages crumb");
    assert.ok(!html.includes(COURSE_PAGE_WORDS.liveAtOnce), "no live-at-once line");
  });
});

// ---------------------------------------------------------------------------
// 6. The pieces in the browser half
// ---------------------------------------------------------------------------

describe("6. the pieces the page's browser half is made of", () => {
  const render = async (file, props, children = null) => {
    const Component = (await loadTs(file)).default;
    return renderToStaticMarkup(createElement(Component, props, children));
  };

  test("the Save's answer, as the page says it", async () => {
    const { pageSaveOutcomeOf } = await loadTs(join("features", "courses", "weekEditor", "pageFrame", "sendPageSave.ts"));
    const { EDITOR_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "page.ts"));
    const cases = [
      [[200, { saved: true, mark: "m1" }], { kind: "saved", mark: "m1" }],
      [[200, { saved: false, mark: "m2" }], { kind: "nothing", mark: "m2" }],
      [[200, { saved: true }], { kind: "refused", problem: EDITOR_WORDS.failed, problems: [] }],
      [[401, { error: "Not signed in" }], { kind: "refused", problem: EDITOR_WORDS.signedOut, problems: [] }],
      [[403, { error: "Forbidden" }], { kind: "refused", problem: COURSE_PAGE_WORDS.notAllowed("Start here"), problems: [] }],
      // CHANGED ON PURPOSE: this row passed the Glossary's own 403 through; that refusal is gone, so a 403 in a route's own words is made up.
      [[403, { error: "Not saved: a made-up refusal in a route's own words." }], { kind: "refused", problem: "Not saved: a made-up refusal in a route's own words.", problems: [] }],
      [[409, { error: "Nothing was saved: a made-up refusal." }], { kind: "refused", problem: "Nothing was saved: a made-up refusal.", problems: [] }],
      [[400, { error: "The first.", problems: ["The first.", "The second.", 3] }], { kind: "refused", problem: "The first.", problems: ["The second."] }],
      [[500, "not an object"], { kind: "refused", problem: EDITOR_WORDS.failed, problems: [] }],
      [[400, { error: "   " }], { kind: "refused", problem: EDITOR_WORDS.failed, problems: [] }],
    ];
    for (const [[status, body], want] of cases) assert.deepEqual(pageSaveOutcomeOf(status, body, "Start here"), want, `${status} ${JSON.stringify(body)}`);
    assert.deepEqual(pageSaveOutcomeOf(null, null, "Start here", true), { kind: "refused", problem: EDITOR_WORDS.failed, problems: [] }, "no answer, online");
    assert.deepEqual(pageSaveOutcomeOf(null, null, "Start here", false), { kind: "refused", problem: EDITOR_WORDS.offline, problems: [] }, "no answer, offline");
  });

  test("the addresses the site's frame is not drawn round: a course page and a course part, nothing above or below them", async () => {
    const { isEditorPagePath, editCoursePartPath } = await loadTs(join("lib", "courses", "weekEditor", "pagePaths.ts"));
    for (const path of [editCoursePagePath(SPRING, "start-here"), editCoursePagePath(SPRING, "glossary"), editCoursePartPath(SPRING, "details"), editCoursePagePath("a run/with a slash", "start-here")]) {
      assert.equal(isEditorPagePath(path), true, path);
    }
    for (const path of [
      `/edit/${SPRING}/pages`,
      `/edit/${SPRING}/pages/`,
      `/edit/${SPRING}/pages/start-here/more`,
      `/edit/${SPRING}/course`,
      `/edit/${SPRING}/weeks/week-1`,
      `/edit/${SPRING}/other/start-here`,
      `/edit//pages/start-here`,
      `/learn/${SPRING}/pages/start-here`,
      `/x/edit/${SPRING}/pages/start-here`,
      weeksPath(TERM, INTAKE),
    ]) {
      assert.equal(isEditorPagePath(path), false, path);
    }
  });

  test("the text toolbar: a week's presses with no choice; with one, the choice last, after the table, named with its word", async () => {
    const TOOLBAR = join("components", "ui", "EditorToolbar.tsx");
    const tools = ["Bold", "Italic", "Link", "Bulleted list", "Numbered list", "Table"].map((label, i) => ({ key: `k${i}`, label, icon: "bold", onPress: () => {} }));
    const labels = (html) => [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
    const week = await render(TOOLBAR, { label: "Text", tools, onLeave: () => {} });
    assert.deepEqual(labels(week), ["Bold", "Italic", "Link", "Bulleted list", "Numbered list", "Table"]);
    const choice = { key: "heading", label: "Heading", current: "Plain words", expanded: false, onPress: () => {} };
    const page = await render(TOOLBAR, { label: "Text", tools, onLeave: () => {}, choice });
    assert.deepEqual(labels(page), ["Bold", "Italic", "Link", "Bulleted list", "Numbered list", "Table", "Heading: Plain words"]);
    assert.match(page, /aria-label="Heading: Plain words"[^>]*aria-expanded="false"[^>]*aria-haspopup="true"/);
    assert.match(page, />Plain words<\/span>/, "drawn as its word");
    // The tab stop is the bar's first press either way.
    for (const html of [week, page]) assert.match(html, /<button[^>]*aria-label="Bold"[^>]*tabindex="0"/i);
  });

  test("the frame's menu is the kit's editor menu: its press named for the page, closed until pressed", async () => {
    const FRAME = join("features", "courses", "weekEditor", "pageFrame", "PageFrame.tsx");
    const data = { runId: SPRING, courseName: "A made-up course", termLabel: "A made-up term", shownCrest: null, weeksHref: weeksPath(TERM, INTAKE) };
    const html = await render(FRAME, { data, pageName: "Start here", unsaved: false, saving: false, savedAt: null, onSave: () => {}, seeItAsHref: null, menu: [{ key: "copy", label: "Copy as Markdown", onPress: () => null }] }, "Words.");
    assert.match(html, /<button[^>]*aria-label="More for Start here"[^>]*aria-expanded="false"/);
    assert.ok(!html.includes("Copy as Markdown"), "closed until pressed");
    assert.ok(!html.includes(">…<"), "not the copied menu's own press");
    const none = await render(FRAME, { data, pageName: "Start here", unsaved: false, saving: false, savedAt: null, onSave: () => {}, seeItAsHref: null, menu: [] }, "Words.");
    assert.ok(!none.includes("More for Start here"), "no items, no menu");
  });
});
