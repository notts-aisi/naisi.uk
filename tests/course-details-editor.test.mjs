/**
 * A COURSE'S DETAILS IN THE EDITOR: the course's own gate (`courseOwnPagesGate`),
 * the details' Save (`PUT /api/courses/[courseId]/details`), its page
 * (`/edit/[runId]/course/details`) and the Weeks tab's card "The course’s own
 * pages".
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the editor's own suites' (`tests/course-page-editor.test.mjs`):
 * Spring 2027's AGI Strategy intake names the AGI course's Spring run, Tess
 * leads it, Mo holds a place in its one group, Fern facilitates that group,
 * Lloyd reviews the intake; Nadia leads Spring's other intake, of another
 * course. Claudia leads the AGI course's Autumn programme, on a combined form.
 * The AGI course holds made-up details of its own, and fields beside them
 * that only the older course page changes.
 *
 * Held:
 *  1. THE GATE, as every reader, both ways: an admin; the lead of an intake of
 *     this course that is not over (and not once it is over, by each of
 *     `programmeIsOver`'s causes or by its term being cancelled or archived,
 *     nor once the lead no longer stands, when nothing is read); never
 *     the lead of another course, of a combined form's programme, a
 *     facilitator, a reviewer or a member; and a pure table that the gate
 *     admits exactly whom `programmeIsOver` does not call over.
 *  2. THE SAVE: the gate first (a view-as session before it), then the body;
 *     the name an admin's alone (a lead's request naming another refused
 *     whole, every stored field unchanged); the five saved by the lead, the
 *     six by an admin; the stale mark, the change landing inside the write, a
 *     course being deleted, each field over its cap or not a crest or colour
 *     the site knows, and a Save that changes nothing.
 *  3. THE PAGE, by its layout and by itself, as every reader, drawn in the
 *     frame with its own crumb and line under Save; the name shown and not a
 *     field for the lead, a field for an admin.
 *  4. THE CARD under the Course pages card on an intake's Weeks tab.
 *  5. THE GUARD: every page and route of the course's own pages asks the
 *     course's own gate (a route found by its folder, by what it imports or by
 *     asking the gate), with red cases run through the walkers' own
 *     functions, and the colour and crest checks are the routes' own.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { cloneElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, INTAKE, INTAKE_TWO, RUN_TWO, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { AGI, COURSE, NOW, ROUND, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__courseDetailsEditor");
const { world, call, courseRoute, loadTs, everything, draw } = w;

const R = { save: await courseRoute("[courseId]", "details") };
const TREE = join("app", "(app)", "edit", "[runId]", "course", "details");
const Page = (await loadTs(join(TREE, "page.tsx"))).default;
const Layout = (await loadTs(join(TREE, "layout.tsx"))).default;
const G = await loadTs(join("lib", "courses", "courseOwnPages", "gate.ts"));
const D = await loadTs(join("lib", "courses", "courseOwnPages", "details.ts"));
const { programmeIsOver } = await loadTs(join("lib", "applications", "programmes", "list.ts"));
const { editCoursePartPath } = await loadTs(join("lib", "courses", "weekEditor", "pagePaths.ts"));
const { weeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const { COURSE_DETAILS_WORDS: W, COURSE_OWN_PAGES_WORDS: OWN } = await loadTs(join("lib", "courses", "weekEditor", "words", "courseDetails.ts"));
const { COURSE_PAGES_WORDS, COURSE_PAGE_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));
const { CREST_NOT_ONE_OF_THE_FOUR } = await loadTs(join("lib", "crests", "choice.ts"));
const KC = await loadTs(join("lib", "courses", "kindAndColour.ts"));
const TabPage = await w.tabsPage("weeks", "page.tsx");

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-made-up-group__grp00031";
const COURSE_PATH = `courses/${COURSE.agi}`;
const RUN_PATH = `courseRuns/${SPRING}`;

/** The AGI course's details, made up, and fields beside them that only the older course page changes. */
const DETAILS = {
  title: "AGI Strategy Fellowship",
  tagline: "A made-up line under the name",
  estimatedWeeklyHours: 4,
  crest: "agi-strategy",
  colour: "agi-strategy",
  credit: "a made-up line for the foot",
};
const BESIDE = { track: "governance", level: "A made-up level", summaryBlocks: [], dayBeforeDueTime: "09:45" };

function seedWorld() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[COURSE_PATH] = { ...seed[COURSE_PATH], ...DETAILS, ...BESIDE, kind: "fellowship" };
  seed[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  seed[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  seed[RUN_PATH] = { ...seed[RUN_PATH], startDate: "2027-02-08" };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  seed["users/fern"] = account("fern", "Fern Adler");
  seed["users/mo"] = account("mo", "Mo Lindgren");
  seed[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "A made-up group",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "16:40", durationMinutes: 90, location: "A made-up room", meetingUrl: null, notes: "" },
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
  w.reset(seedWorld());
  world.viewAs = false;
});

/** The six as stored now, read as the store reads them. */
const storedNow = async () => {
  const { normalizeCourse } = await loadTs(join("lib", "firestore", "courses.ts"));
  return D.detailsOfCourse(normalizeCourse(COURSE.agi, world.db.read(COURSE_PATH)));
};
const markNow = async () => D.detailsMark(await storedNow());
/** A Save's body: the five, changed as asked, and the mark the page opened on. */
const body = async (over = {}) => {
  const { title: _name, ...five } = DETAILS;
  return { mark: await markNow(), ...five, ...over };
};
const save = (who, sent, { courseId = COURSE.agi, ...options } = {}) => call(who, R.save.PUT, { courseId }, { body: sent, course: true, ...options });
/** The gate, asked directly as `who`, of a course. */
const gate = (who, courseId = COURSE.agi) => G.courseOwnPagesGate(world.courseDb, w.sessionFor(who), courseId);

/** Everybody the gate refuses on the AGI course, with what they are. */
const REFUSED = [
  ["nobody", "a member on nothing"],
  ["mo", "somebody with a place on the course"],
  ["fern", "a facilitator of the course's group"],
  ["lloyd", "the intake's reviewer"],
  ["nadia", "the lead of another course"],
  ["claudia", "the lead of the course's programme on a combined form"],
  ["yusuf", "committee the Students' Union recognises, named on nothing here"],
  ["drew", "a course drafter"],
];

// ---------------------------------------------------------------------------
// 1. The gate
// ---------------------------------------------------------------------------

describe("1. the course's own gate: an admin, or the lead of an intake of this course that is not over", () => {
  test("an admin, and the intake's lead; everybody else refused, and nothing written", async () => {
    const before = everything();
    assert.deepEqual(await gate("zach"), { who: "admin" });
    const lead = await gate("tess");
    assert.equal(lead?.who, "lead");
    assert.deepEqual([lead.intake.roundId, lead.intake.programmeId, lead.intake.runId], [TERM, INTAKE, SPRING]);
    for (const [who, whom] of REFUSED) assert.equal(await gate(who), null, whom);
    assert.equal(everything(), before);
  });

  test("the lead of another course is admitted on their own course and not on this one, and this course's lead the other way round", async () => {
    assert.equal((await gate("nadia", COURSE_TWO))?.who, "lead");
    assert.equal(await gate("tess", COURSE_TWO), null);
    assert.equal(await gate("nadia", COURSE.agi), null);
  });

  test("a co-lead of the intake who stands is admitted as the lead is and saves; one named without the lead's bar is refused", async () => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: ["yusuf", "mo"] });
    const co = await gate("yusuf");
    assert.equal(co?.who, "lead");
    assert.deepEqual([co.intake.roundId, co.intake.programmeId, co.intake.runId], [TERM, INTAKE, SPRING]);
    assert.equal(await gate("yusuf", COURSE_TWO), null, "a co-lead of one course is nobody on another");
    // Mo holds a place on the course and is named a co-lead below the lead's bar: Mo holds nothing.
    assert.equal(await gate("mo"), null);
    const saved = await save("yusuf", await body());
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
  });

  for (const [why, change] of [
    ["the intake is closed on its term", () => world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.closed`]: true })],
    ["its run is marked completed", () => world.db.poke(RUN_PATH, { status: "completed" })],
    ["its run is cancelled", () => world.db.poke(RUN_PATH, { status: "cancelled" })],
    ["its run is archived", () => world.db.poke(RUN_PATH, { archived: true })],
    ["its run is being destroyed", () => world.db.poke(RUN_PATH, { destroying: true })],
    ["its run is gone", () => world.db.collection("courseRuns").doc(SPRING).delete()],
  ]) {
    test(`the same lead once the intake is over: ${why}`, async () => {
      await change();
      assert.equal(await gate("tess"), null);
      assert.deepEqual(await gate("zach"), { who: "admin" }, "an admin whatever the intake");
    });
  }

  for (const [why, change] of [
    ["its term is cancelled", () => world.db.poke(`admissionRounds/${TERM}`, { status: "cancelled" })],
    ["its term is archived", () => world.db.poke(`admissionRounds/${TERM}`, { archived: true })],
  ]) {
    test(`the same lead once the intake's term is over, though nothing closed the intake or marked its run: ${why}`, async () => {
      await change();
      assert.equal(await gate("tess"), null);
      assert.deepEqual(await gate("zach"), { who: "admin" }, "an admin whatever the term");
    });
  }

  test("the same lead while the term is at any other stage, finished or not: still admitted", async () => {
    world.db.poke(`admissionRounds/${TERM}`, { status: "settled" });
    assert.equal((await gate("tess"))?.who, "lead");
  });

  test("the same lead once the intake is over: its run's last session has ended", async () => {
    // The run's group meets weekly from its first week; a clock well past its plan.
    mock.timers.setTime(new Date("2028-06-01T08:30:00Z").getTime());
    assert.equal(await gate("tess"), null);
  });

  test("a lead who no longer stands: below the bar, the terms are not even read", async () => {
    /** The gate asked as `who` through a handle that counts every use of the database: none means nothing read. */
    const usesOfTheDatabase = async (who) => {
      let uses = 0;
      const counted = new Proxy(world.courseDb, {
        get(target, key) {
          uses += 1;
          const value = Reflect.get(target, key, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      const answer = await G.courseOwnPagesGate(counted, w.sessionFor(who), COURSE.agi);
      return { answer, uses };
    };
    // The counter counts: the lead while standing is read for.
    const standing = await usesOfTheDatabase("tess");
    assert.equal(standing.answer?.who, "lead");
    assert.ok(standing.uses > 0, "a standing lead's terms are read");
    world.db.poke("users/tess", { suRecognised: false });
    assert.deepEqual(await usesOfTheDatabase("tess"), { answer: null, uses: 0 }, "no longer recognised by the Students' Union");
    world.db.poke("users/tess", { suRecognised: true, role: "member" });
    assert.deepEqual(await usesOfTheDatabase("tess"), { answer: null, uses: 0 }, "no longer on the committee");
    for (const [who, whom] of [["nobody", "a member on nothing"], ["mo", "somebody with a place"], ["fern", "a facilitator"]]) {
      assert.deepEqual(await usesOfTheDatabase(who), { answer: null, uses: 0 }, whom);
    }
  });

  test("a run two programmes name is led through neither", async () => {
    world.db.poke(`admissionRounds/${TERM}`, {
      programmeIds: [INTAKE, INTAKE_TWO, "a-made-up-twin"],
      "programmes.a-made-up-twin": intakeEntry({ name: "A made-up twin", shortName: "Twin", leadUid: "tess" }),
    });
    assert.equal(await gate("tess"), null);
  });

  test("the pure table, both ways: the gate admits exactly the reads programmeIsOver does not call over, on a term neither cancelled nor archived", () => {
    const runOf = (over = {}) => ({ id: SPRING, courseId: COURSE.agi, status: "draft", archived: false, ...over });
    const end = (over) => ({ over, lastDay: null });
    // Each row: what the term holds of the intake, the run as read, and the term's stage (when not "deciding").
    const table = [
      [{ closed: false }, { run: runOf(), groups: [], end: end(false) }],
      [{ closed: false }, { run: runOf(), groups: [], end: null }],
      [{ closed: true }, { run: runOf(), groups: [], end: end(false) }],
      [{ closed: false }, { run: runOf(), groups: [], end: end(true) }],
      [{ closed: false }, { run: runOf({ status: "completed" }), groups: [], end: null }],
      [{ closed: false }, { run: runOf({ status: "cancelled" }), groups: [], end: null }],
      [{ closed: false }, { run: runOf({ archived: true }), groups: [], end: end(false) }],
      [{ closed: false }, { run: runOf({ status: "running" }), groups: [], end: end(false) }],
      [{ closed: false }, "gone"],
      [{ closed: false }, { run: runOf(), groups: [], end: null }, "cancelled"],
      [{ closed: false }, { run: runOf(), groups: [], end: null }, "settled"],
    ];
    let admitted = 0;
    let refused = 0;
    for (const [programme, read, termStage = "deciding"] of table) {
      const intake = { roundId: TERM, termStage, programmeId: INTAKE, runId: SPRING, programme: { ...programme, runId: SPRING } };
      const found = G.intakeOfCourseNotOver(COURSE.agi, [intake], new Map([[SPRING, read]]));
      const over = programmeIsOver(intake.programme, read) || termStage === "cancelled" || termStage === "archived";
      assert.equal(found !== null, !over, JSON.stringify([programme, read, termStage]));
      if (found) admitted += 1;
      else refused += 1;
    }
    assert.ok(admitted >= 3 && refused >= 7, "both ways are in the table");
    // A run of another course, and a run not read, admit nobody, whatever programmeIsOver says.
    const intake = { roundId: TERM, termStage: "deciding", programmeId: INTAKE, runId: SPRING, programme: { closed: false, runId: SPRING } };
    assert.equal(G.intakeOfCourseNotOver(COURSE.agi, [intake], new Map([[SPRING, { run: runOf({ courseId: COURSE_TWO }), groups: [], end: null }]])), null);
    assert.equal(G.intakeOfCourseNotOver(COURSE.agi, [intake], new Map()), null);
    assert.equal(G.intakeOfCourseNotOver("", [intake], new Map([[SPRING, { run: runOf(), groups: [], end: null }]])), null);
  });
});

// ---------------------------------------------------------------------------
// 2. The Save
// ---------------------------------------------------------------------------

describe("2. the Save: the gate first, the name an admin's, the five the lead's", () => {
  test("every reader: signed out 401, everybody the gate refuses 403 with nothing but the refusal, a view-as session refused first", async () => {
    const before = everything();
    const sent = await body({ tagline: "A made-up line nobody may save" });
    assert.equal((await save(null, sent)).status, 401);
    for (const [who, whom] of REFUSED) {
      const answer = await save(who, sent);
      assert.deepEqual([answer.status, answer.body], [403, { error: "Forbidden" }], whom);
    }
    const viewing = await save("zach", sent, { viewAs: true });
    assert.equal(viewing.status, 403);
    assert.notEqual(viewing.body.error, "Forbidden", "in its own sentence");
    assert.equal(everything(), before, "nothing written for anybody refused");
  });

  test("the gate comes before the body: a refused reader sending no JSON is told the same 403", async () => {
    for (const [who] of REFUSED) assert.equal((await save(who, "not even JSON")).status, 403, who);
    assert.equal((await save("tess", "not even JSON")).status, 400);
  });

  test("the lead's request naming the course anything else is refused whole: 403 in its own words, every stored field unchanged", async () => {
    const before = everything();
    const stored = structuredClone(world.db.read(COURSE_PATH));
    const answer = await save("tess", await body({ title: "A made-up new name", tagline: "A made-up tagline that must not land", credit: "nor this" }));
    assert.deepEqual([answer.status, answer.body], [403, { error: W.nameByAdmin }]);
    assert.deepEqual(world.db.read(COURSE_PATH), stored, "every field of the course as it was");
    assert.equal(everything(), before);
  });

  test("the lead's blank or over-long name is refused whole by the name's rule (403), before the name's own checks; an admin's keeps the name's own sentences (400)", async () => {
    const before = everything();
    const stored = structuredClone(world.db.read(COURSE_PATH));
    for (const [what, title, adminSaid] of [
      ["blank", "   ", W.noName],
      ["over the name's limit", "x".repeat(121), W.nameTooLong(120)],
    ]) {
      const lead = await save("tess", await body({ title, tagline: "A made-up tagline that must not land" }));
      assert.deepEqual([lead.status, lead.body], [403, { error: W.nameByAdmin }], `the lead, ${what}`);
      const admin = await save("zach", await body({ title, tagline: "A made-up tagline that must not land" }));
      assert.deepEqual([admin.status, admin.body], [400, { error: adminSaid }], `an admin, ${what}`);
    }
    assert.deepEqual(world.db.read(COURSE_PATH), stored, "every field of the course as it was");
    assert.equal(everything(), before);
    // The check itself: the name's own checks are an admin's; anybody else's name is passed on, trimmed, for the route to hold to the stored one.
    const sent = { ...(await body()), title: "   " };
    assert.deepEqual(D.readSentDetails(sent, true), { error: W.noName });
    assert.equal(D.readSentDetails(sent, false).details?.title, "");
    assert.deepEqual(D.readSentDetails({ ...sent, title: 7 }, false), { error: W.body }, "a name that is not words is the body's refusal for anybody");
  });

  for (const [how, title] of [
    ["with no name", undefined],
    ["with the stored name unchanged", DETAILS.title],
  ]) {
    test(`the lead's request ${how} saves the five and leaves the name`, async () => {
      const five = { tagline: "A made-up tagline the lead typed", estimatedWeeklyHours: 6, crest: null, colour: "alignment", credit: "a made-up line the lead typed" };
      const sent = await body({ ...five, ...(title === undefined ? {} : { title }) });
      const answer = await save("tess", sent);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body).sort(), ["mark", "saved"]);
      assert.equal(answer.body.saved, true);
      const raw = world.db.read(COURSE_PATH);
      assert.deepEqual({ ...(await storedNow()) }, { title: DETAILS.title, ...five });
      for (const [key, value] of Object.entries(BESIDE)) assert.deepEqual(raw[key], value, `${key} is the older page's, untouched`);
      assert.equal(raw.kind, "fellowship");
      assert.equal(answer.body.mark, await markNow(), "the answer's mark is the stored details'");
    });
  }

  test("an admin saves the name with the rest, trimmed", async () => {
    const answer = await save("zach", await body({ title: "  A made-up new name  ", tagline: "" }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual([world.db.read(COURSE_PATH).title, world.db.read(COURSE_PATH).tagline], ["A made-up new name", ""]);
    // The run's own copy of the title, made when it was made, stays as it was.
    assert.equal(world.db.read(RUN_PATH).courseTitle, seedWorld()[RUN_PATH].courseTitle);
  });

  test("details changed since the page opened them: refused plainly, and nothing written", async () => {
    const opened = await markNow();
    assert.equal((await save("tess", { ...(await body({ tagline: "Saved first" })), mark: opened })).status, 200);
    const after = everything();
    const late = await save("zach", { ...(await body({ tagline: "Saved second" })), mark: opened });
    assert.deepEqual([late.status, late.body], [409, { error: COURSE_PAGE_WORDS.changed("Course details") }]);
    assert.equal(everything(), after);
  });

  test("a change landing inside the write after the course was read outside it: refused, and theirs stands", async () => {
    const sent = await body({ tagline: "A made-up tagline sent late" });
    const real = world.db.runTransaction;
    world.db.runTransaction = async (fn) => {
      world.db.runTransaction = real;
      world.db.poke(COURSE_PATH, { tagline: "A made-up tagline saved meanwhile" });
      return real.call(world.db, fn);
    };
    try {
      const late = await save("tess", sent);
      assert.equal(late.status, 409, JSON.stringify(late.body));
    } finally {
      world.db.runTransaction = real;
    }
    assert.equal(world.db.read(COURSE_PATH).tagline, "A made-up tagline saved meanwhile");
  });

  test("a course being deleted: refused in the house's own sentence", async () => {
    world.db.poke(COURSE_PATH, { destroying: true });
    const before = everything();
    for (const who of ["zach", "tess"]) {
      const answer = await save(who, await body({ tagline: "No" }));
      assert.deepEqual([answer.status, answer.body.error], [409, W.beingDeleted], who);
    }
    assert.equal(everything(), before);
  });

  test("a course that is not there: an admin is told so after the body; nothing written", async () => {
    const before = everything();
    const answer = await save("zach", await body(), { courseId: "a-made-up-course" });
    assert.deepEqual([answer.status, answer.body.error], [404, W.noCourse]);
    assert.equal((await save("tess", await body(), { courseId: "a-made-up-course" })).status, 403, "the lead leads no intake of it");
    assert.equal(everything(), before);
  });

  test("each field over its cap, or not a crest, colour or number of hours the site knows: refused in the check's own sentence, and nothing written", async () => {
    const before = everything();
    const cases = [
      [{ tagline: "x".repeat(201) }, W.taglineTooLong(200)],
      [{ credit: "x".repeat(81) }, W.creditTooLong(80)],
      [{ crest: "a-made-up-crest" }, CREST_NOT_ONE_OF_THE_FOUR],
      [{ colour: "a-made-up-colour" }, KC.NOT_A_COLOUR],
      [{ estimatedWeeklyHours: 0 }, W.hoursNot(1, 40)],
      [{ estimatedWeeklyHours: 41 }, W.hoursNot(1, 40)],
      [{ estimatedWeeklyHours: 2.5 }, W.hoursNot(1, 40)],
      [{ estimatedWeeklyHours: "4" }, W.hoursNot(1, 40)],
    ];
    for (const [over, said] of cases) {
      const answer = await save("tess", await body(over));
      assert.deepEqual([answer.status, answer.body.error], [400, said], JSON.stringify(over));
    }
    for (const [over, said] of [
      [{ title: "x".repeat(121) }, W.nameTooLong(120)],
      [{ title: "   " }, W.noName],
    ]) {
      const answer = await save("zach", await body(over));
      assert.deepEqual([answer.status, answer.body.error], [400, said], JSON.stringify(over));
    }
    assert.equal(everything(), before);
  });

  test("a body that is not the details: refused", async () => {
    const { tagline: _tagline, ...noTagline } = await body();
    for (const sent of ["not even JSON", {}, { mark: await markNow() }, noTagline, { ...(await body()), mark: "" }]) {
      assert.deepEqual([(await save("tess", sent)).status], [400], JSON.stringify(sent));
    }
    const huge = await save("tess", { ...(await body()), padding: "x".repeat(D.MAX_DETAILS_SAVE_CHARS) });
    assert.deepEqual([huge.status, huge.body.error], [400, W.tooBig(D.MAX_DETAILS_SAVE_CHARS)]);
  });

  test("a Save that changes nothing writes nothing", async () => {
    const before = everything();
    const answer = await save("tess", await body());
    assert.deepEqual(answer.body, { saved: false, mark: await markNow() });
    assert.equal(everything(), before);
  });

  test("an admin's Save on a combined form's course is the same Save: the details belong to the course", async () => {
    // The Autumn programme's course is the AGI course too: there is one set of details, whichever term it is reached from.
    const answer = await save("zach", await body({ tagline: "A made-up tagline from an admin" }));
    assert.equal(answer.status, 200);
    assert.equal(world.db.read(COURSE_PATH).tagline, "A made-up tagline from an admin");
  });
});

// ---------------------------------------------------------------------------
// 3. The page
// ---------------------------------------------------------------------------

describe("3. the page: only an admin and the lead of an intake of the course, in the frame", () => {
  const AT = { runId: SPRING };
  const open = async (who, params = AT, { viewAs = false } = {}) => {
    world.viewAs = viewAs;
    try {
      return await draw(who, Page, params);
    } finally {
      world.viewAs = false;
    }
  };

  test("everybody else is sent to My programmes, by the layout and by the page, and nothing is written", async () => {
    const before = everything();
    for (const [who, what] of REFUSED) {
      assert.equal((await draw(who, Layout, AT, { children: "the page" })).to, "/learn", `${who} (${what}): layout`);
      assert.equal((await open(who)).to, "/learn", `${who} (${what}): page`);
    }
    assert.equal(everything(), before);
  });

  test("signed out: to sign in, coming back here; a view-as session: to the member's own course page; a run that is not there: My programmes", async () => {
    assert.equal((await open(null)).to, `/login?next=${encodeURIComponent(editCoursePartPath(SPRING, "details"))}`);
    for (const runId of [SPRING, "no-such-run"]) assert.equal((await open("tess", { runId }, { viewAs: true })).to, `/learn/${runId}`);
    for (const who of ["zach", "tess"]) assert.equal((await open(who, { runId: "no-such-run" })).to, "/learn", who);
  });

  test("the lead once the intake is over is refused; a run of a combined form forwards its admin to its Weeks tab and refuses its lead", async () => {
    assert.equal((await open("zach", { runId: RUN.agi })).to, weeksPath(ROUND, AGI));
    assert.equal((await open("claudia", { runId: RUN.agi })).to, "/learn");
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.closed`]: true });
    assert.equal((await open("tess")).to, "/learn");
    assert.equal((await draw("tess", Layout, AT, { children: "the page" })).to, "/learn");
  });

  test("a run no intake names: the lead of an intake of the same course in another term goes to My programmes, never to that term's Weeks tab", async () => {
    // Tess leads the Spring intake of the AGI course, so the course's gate admits Tess; the Autumn run is named by a combined form's programme.
    assert.equal((await gate("tess"))?.who, "lead");
    const opened = await open("tess", { runId: RUN.agi });
    assert.equal(opened.to, "/learn");
    assert.ok(!opened.to.includes(ROUND), "no address of the other term");
    assert.equal((await open("zach", { runId: RUN.agi })).to, weeksPath(ROUND, AGI), "an admin is still forwarded to it");
  });

  test("a run another per-course term's intake of the same course names: drawn for its own lead and an admin; this term's lead goes to My programmes, never to that term's address", async () => {
    // A later term of the same course, made up, whose one intake Yusuf leads. Tess leads the Spring intake, so the course's gate admits Tess.
    const LATER = "a-made-up-later-term__t3rm0091";
    const LATER_INTAKE = "agi-strategy-made-up-later";
    const LATER_RUN = "agi-strategy-made-up-later__run00091";
    w.reset({
      ...seedWorld(),
      [`admissionRounds/${LATER}`]: termDoc({
        label: "A made-up later term",
        slug: "a-made-up-later-term",
        programmeIds: [LATER_INTAKE],
        programmes: { [LATER_INTAKE]: intakeEntry({ leadUid: "yusuf", reviewerUids: [], runId: LATER_RUN }) },
        questionSetIds: [],
      }),
      [`courseRuns/${LATER_RUN}`]: runDoc({ courseId: COURSE.agi, label: "A made-up later term", status: "draft", startDate: "2027-02-08" }),
    });
    assert.equal((await gate("tess"))?.who, "lead");
    const opened = await open("tess", { runId: LATER_RUN });
    assert.equal(opened.to, "/learn");
    assert.ok(!opened.to.includes(LATER) && !opened.to.includes(LATER_INTAKE), "no id of the other term");
    for (const who of ["zach", "yusuf"]) {
      const drawn = await open(who, { runId: LATER_RUN });
      assert.equal(drawn.to, null, who);
      assert.equal(drawn.element.props.data.weeksHref, weeksPath(LATER, LATER_INTAKE), who);
    }
    // The lead on their own run, as before.
    assert.equal((await open("tess")).element.props.data.weeksHref, weeksPath(TERM, INTAKE));
  });

  test("a course being deleted goes back to the intake's Weeks tab", async () => {
    world.db.poke(COURSE_PATH, { destroying: true });
    assert.equal((await open("tess")).to, weeksPath(TERM, INTAKE));
  });

  test("the lead: the name shown and not a field, with the one line; the other five as fields; the frame's own crumb and line", async () => {
    const before = everything();
    const page = await open("tess");
    assert.equal(page.to, null);
    for (const said of ["Weeks", OWN.title, W.pageName, "Save", W.saveNote, W.name, DETAILS.title, W.nameByAdmin, W.tagline, W.hours, W.crest, W.colour, W.credit, W.creditHint]) {
      assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}`);
    }
    for (const absent of [COURSE_PAGES_WORDS.title, COURSE_PAGE_WORDS.liveAtOnce, W.nameHint, "See it as"]) assert.ok(!page.text.includes(absent), absent);
    assert.ok(!page.html.includes('id="course-details-name"'), "no name field to focus");
    assert.doesNotMatch(page.html, new RegExp(`<input[^>]*value="${DETAILS.title}"`), "the name is in no input");
    for (const id of ["course-details-tagline", "course-details-hours", "course-details-credit"]) assert.ok(page.html.includes(`id="${id}"`), id);
    const data = page.element.props.data;
    assert.deepEqual(Object.keys(data).sort(), ["admin", "courseId", "courseName", "runId", "shownCrest", "stored", "termLabel", "weeksHref"]);
    assert.deepEqual([data.admin, data.courseId, data.weeksHref, data.stored.mark], [false, COURSE.agi, weeksPath(TERM, INTAKE), await markNow()]);
    assert.deepEqual({ ...data.stored, mark: undefined }, { ...DETAILS, mark: undefined });
    assert.equal(everything(), before);
  });

  test("the top bar names and draws the course as the page holds it stored, so after a Save it shows the new name and crest", async () => {
    const page = await open("zach");
    const { data } = page.element.props;
    // The page's stored details are what a Save replaces; the opened name and crest are the frame's until then.
    const drawn = (opened, stored) => renderToStaticMarkup(cloneElement(page.element, { data: { ...data, ...opened, stored: { ...data.stored, ...stored } } }));
    const text = drawn({ courseName: "A made-up name as opened" }, { title: "A made-up name as saved" });
    assert.ok(text.includes(`A made-up name as saved · ${data.termLabel}`), "the stored name in the top bar");
    assert.ok(!text.includes("A made-up name as opened"), "not the name the page was opened with");
    // The top bar is everything before the course's name there; the crest picker's own mark comes after it.
    const topBar = (html) => html.slice(0, html.indexOf(` · ${data.termLabel}`));
    const savedCrest = topBar(drawn({ shownCrest: null }, { crest: "alignment" }));
    assert.equal(savedCrest, topBar(drawn({ shownCrest: "alignment" }, { crest: "alignment" })), "the stored crest in the top bar");
    assert.notEqual(savedCrest, topBar(drawn({ shownCrest: null }, { crest: null })), "not the crest the page was opened with");
  });

  test("an admin: the name as a field, with its hint", async () => {
    const page = await open("zach");
    assert.ok(page.html.includes('id="course-details-name"'));
    assert.ok(page.text.includes(W.nameHint));
    assert.ok(!page.text.includes(W.nameByAdmin));
    assert.equal(page.element.props.data.admin, true);
  });
});

// ---------------------------------------------------------------------------
// 4. The card
// ---------------------------------------------------------------------------

describe("4. the course's own pages card, under the Course pages card on an intake's Weeks tab", () => {
  const TAB = { roundId: TERM, programmeId: INTAKE };
  const escaped = (path) => path.replace(/[/.?#]/g, "\\$&");

  // CHANGED ON PURPOSE: the public page's row was the lead's line "An admin changes this for now." and is Edit into the editor now.
  test("the intake's lead: Course details and the public page with Edit into the editor, and the rest an admin's for now", async () => {
    const before = everything();
    const page = await draw("tess", TabPage, TAB);
    assert.equal(page.to, null);
    for (const said of [OWN.title, OWN.belongToCourse, `${OWN.details} ${OWN.edit}`, `${OWN.publicPage} ${OWN.edit}`, OWN.rubric, OWN.routes, OWN.predictions, OWN.theseByAdmin]) {
      assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}`);
    }
    assert.ok(page.text.indexOf(COURSE_PAGES_WORDS.title) < page.text.indexOf(OWN.title), "under the Course pages card");
    assert.match(page.html, new RegExp(`<a[^>]*href="${escaped(editCoursePartPath(SPRING, "details"))}"[^>]*aria-label="Edit Course details"`));
    assert.match(page.html, new RegExp(`<a[^>]*href="${escaped(editCoursePartPath(SPRING, "public-page"))}"[^>]*aria-label="Edit Public page"`));
    assert.ok(!page.html.includes("/admin/courses/"), "no link to the older course pages for the lead");
    assert.ok(!page.text.includes("Changed"), "the course keeps nobody's name for its details, so none is said");
    assert.equal(everything(), before);
  });

  // CHANGED ON PURPOSE: the public page's row went into the older public page editor and goes into the editor now.
  test("an admin: Edit for each, Course details and the public page into the editor, the three others into the older course pages", async () => {
    const page = await draw("zach", TabPage, TAB);
    for (const [name, href] of [
      ["Course details", editCoursePartPath(SPRING, "details")],
      ["Public page", editCoursePartPath(SPRING, "public-page")],
      ["Rubric for written answers", `/admin/courses/${COURSE.agi}?tab=settings#rubric`],
      ["Routes and deadlines", `/admin/courses/${COURSE.agi}?tab=settings#routes`],
      ["Predictions", `/admin/courses/${COURSE.agi}?tab=settings#predictions`],
    ]) {
      assert.match(page.html, new RegExp(`<a[^>]*href="${escaped(href)}"[^>]*aria-label="Edit ${name}"`), name);
    }
    assert.ok(!page.html.includes(`/admin/courses/${COURSE.agi}/page`), "no link into the older public page editor");
    for (const absent of [OWN.theseByAdmin]) assert.ok(!page.text.includes(absent), absent);
  });

  test("no card for a lead the course's gate refuses, nor on a combined form's tab", async () => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.closed`]: true });
    const closed = await draw("tess", TabPage, TAB);
    assert.ok(!closed.text.includes(OWN.title), "the intake is over");
    for (const who of ["zach", "claudia"]) {
      const autumn = await draw(who, TabPage, { roundId: ROUND, programmeId: AGI });
      assert.ok(!autumn.text.includes(OWN.title), who);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. The guard
// ---------------------------------------------------------------------------

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const OPENER = join(SRC, "features", "courses", "weekEditor", "courseDetails", "open.ts");

/**
 * THE ROUTES OF A COURSE'S OWN PAGES, each with why it is one: every one asks
 * `courseOwnPagesGate`, after the view-as guard and before it reads the body.
 * A route is found three ways (`ownPagesRoutesFound`): by its PATH (under one
 * of `OWN_PAGES_ROUTE_FOLDERS`), by what it IMPORTS (anything of
 * `@/lib/courses/courseOwnPages/`), and by asking the gate. A route found any
 * way and not listed fails, as does a listed route that is not found or that
 * `routeProblems` finds fault with.
 */
const OWN_PAGES_ROUTES = {
  "app/api/courses/[courseId]/details/route.ts": "Course details' Save: the six fields of the course.",
  "app/api/courses/[courseId]/public-page/route.ts": "The public page's Save: every field of the course's public page but the pitch and the cover picture.",
};

/** The folders the course's own pages' routes live in: every route under one is one of them, whatever it imports or asks. */
const OWN_PAGES_ROUTE_FOLDERS = {
  "app/api/courses/[courseId]/details": "Course details' Save, and any route later put under it.",
  "app/api/courses/[courseId]/public-page": "The public page's Save, and any route later put under it.",
};

/**
 * THE OPENERS a page or layout of the course's own pages may await first, in
 * `courseDetails/open.ts`, each held to asking the gate itself or through the
 * other.
 */
const OPENERS = {
  requireCourseOwnPageEditor: "courseOwnPagesGate(",
  openCourseOwnPage: "requireCourseOwnPageEditor(",
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/** Every file under a folder of `src`, as `{ path, source }` with the path relative to `src`. */
const filesUnder = (dir) => walk(dir).map((path) => ({ path: relative(SRC, path), source: readFileSync(path, "utf8") }));

/** A function's body in a module's source, by its name: from its declaration to the next top-level declaration. */
function bodyOf(source, name) {
  const start = source.search(new RegExp(`export async function ${name}\\b`));
  if (start < 0) return null;
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:export )?(?:async )?function /);
  return next < 0 ? rest : rest.slice(0, next);
}

const IMPORTS_OWN_PAGES = /from "@\/lib\/courses\/courseOwnPages\//;
/** Any read of a request's body. */
const BODY_READ = /\b(?:req|request)\.(?:text|json|formData|arrayBuffer|blob)\(|\b(?:req|request)\.body\b/;

/** The routes among these files that are the course's own pages', each with how it was found. */
function ownPagesRoutesFound(files) {
  const found = new Map();
  for (const { path, source } of files) {
    if (!path.endsWith("route.ts")) continue;
    const how = [];
    if (Object.keys(OWN_PAGES_ROUTE_FOLDERS).some((folder) => path.startsWith(`${folder}/`))) how.push("under a folder of the course's own pages");
    if (IMPORTS_OWN_PAGES.test(source)) how.push("imports the course's own pages' modules");
    if (source.includes("courseOwnPagesGate(")) how.push("asks the course's gate");
    if (how.length > 0) found.set(path, how);
  }
  return found;
}

/** What is wrong with one route of the course's own pages: it must ask the gate after the view-as guard and before any read of its body. */
function routeProblems(source) {
  const problems = [];
  const gateAt = source.indexOf("await courseOwnPagesGate(");
  if (gateAt < 0) return ["never awaits courseOwnPagesGate"];
  const viewAsAt = source.indexOf("assertNotImpersonating()");
  if (viewAsAt < 0 || viewAsAt > gateAt) problems.push("the view-as guard is not before the gate");
  const body = source.search(BODY_READ);
  if (body >= 0 && body < gateAt) problems.push("reads the body before the gate");
  return problems;
}

/** The routes found and the routes listed, each way round. */
function routeListMismatch(found) {
  const listed = Object.keys(OWN_PAGES_ROUTES);
  return {
    unlisted: [...found.keys()].filter((path) => !listed.includes(path)).sort(),
    notFound: listed.filter((path) => !found.has(path)).sort(),
  };
}

/** What is wrong with one page or layout of the course's own pages: it must import the opener and await one of them before anything else. */
function pageProblems(source) {
  const problems = [];
  if (!/from "@\/features\/courses\/weekEditor\/courseDetails\/open"/.test(source)) problems.push("does not import the opener");
  const awaited = [...source.matchAll(/await (\w+)\(/g)].map((m) => m[1]).filter((name) => name !== "params");
  if (awaited.length === 0 || !(awaited[0] in OPENERS)) problems.push(`does not await an opener first (found ${awaited[0] ?? "nothing"})`);
  return problems;
}

/** The pages and layouts among these files. */
const pagesAmong = (files) => files.filter(({ path }) => /(?:^|\/)(?:page|layout)\.tsx$/.test(path));

describe("5. the guard: one gate for the course's own pages", () => {
  test("every page and layout under the course's own pages awaits an opener first, and each opener asks the course's gate", () => {
    const opener = readFileSync(OPENER, "utf8");
    for (const [name, asks] of Object.entries(OPENERS)) {
      const fn = bodyOf(opener, name);
      assert.ok(fn, `${name} is in the opener`);
      assert.ok(fn.includes(`await ${asks}`), `${name} awaits ${asks}`);
    }
    const pages = pagesAmong(filesUnder(join(SRC, "app", "(app)", "edit", "[runId]", "course")));
    assert.ok(pages.length >= 2, "the tree has its pages");
    for (const { path, source } of pages) assert.deepEqual(pageProblems(source), [], path);
  });

  test("every route of the course's own pages, found by its folder, by what it imports or by asking the gate, is listed, and asks the gate after the view-as guard and before the body", () => {
    const found = ownPagesRoutesFound(filesUnder(join(SRC, "app", "api")));
    assert.deepEqual(routeListMismatch(found), { unlisted: [], notFound: [] });
    for (const folder of Object.keys(OWN_PAGES_ROUTE_FOLDERS)) assert.ok(statSync(join(SRC, folder)).isDirectory(), `${folder} is a folder`);
    for (const route of Object.keys(OWN_PAGES_ROUTES)) assert.deepEqual(routeProblems(readFileSync(join(SRC, route), "utf8")), [], route);
  });

  test("red cases, through the same functions the walkers use, on made-up files: each is found and fails", () => {
    const listedSource = readFileSync(join(SRC, Object.keys(OWN_PAGES_ROUTES)[0]), "utf8");
    const forgets = 'import { NextResponse } from "next/server";\nexport async function PUT(req) { const sent = await req.json(); return NextResponse.json(sent); }';
    const made = [
      // Under the folder, forgetting the gate: found by its path alone.
      { path: "app/api/courses/[courseId]/details/a-made-up-part/route.ts", source: forgets },
      // Elsewhere, reading the course's own pages' modules without the gate: found by what it imports.
      { path: "app/api/courses/[courseId]/a-made-up-part/route.ts", source: `import { readSentDetails } from "@/lib/courses/courseOwnPages/details";\n${forgets}` },
      // Elsewhere, asking the gate after reading the body as JSON.
      {
        path: "app/api/a-made-up-tree/route.ts",
        source: 'export async function PUT(req) { assertNotImpersonating(); const sent = await req.json(); const access = await courseOwnPagesGate(db, actor, sent.id); }',
      },
    ];
    const listed = Object.keys(OWN_PAGES_ROUTES).map((path) => ({ path, source: readFileSync(join(SRC, path), "utf8") }));
    const found = ownPagesRoutesFound([...listed, ...made]);
    assert.deepEqual(routeListMismatch(found), { unlisted: made.map(({ path }) => path).sort(), notFound: [] }, "each made-up route is found and is not listed");
    assert.deepEqual(found.get(made[0].path), ["under a folder of the course's own pages"]);
    assert.deepEqual(found.get(made[1].path), ["imports the course's own pages' modules"]);
    assert.deepEqual(routeProblems(made[0].source), ["never awaits courseOwnPagesGate"]);
    assert.deepEqual(routeProblems(made[2].source), ["reads the body before the gate"]);
    assert.deepEqual(routeProblems('export async function PUT(req) { const access = await courseOwnPagesGate(db, actor, "c"); assertNotImpersonating(); }'), ["the view-as guard is not before the gate"]);
    assert.deepEqual(routeProblems(listedSource), [], "the real route passes the same function");
    // A listed route that is gone is found missing.
    assert.deepEqual(routeListMismatch(new Map()).notFound, Object.keys(OWN_PAGES_ROUTES).sort());

    const pages = pagesAmong([
      {
        path: "app/(app)/edit/[runId]/course/a-made-up-part/page.tsx",
        source: 'import { openCourseOwnPage } from "@/features/courses/weekEditor/courseDetails/open";\nexport default async function P() { const x = await readSomething(); await openCourseOwnPage("r", "details"); }',
      },
      { path: "app/(app)/edit/[runId]/course/a-made-up-part/layout.tsx", source: "export default async function L({ children }) { await readSomething(); return children; }" },
      { path: "app/(app)/edit/[runId]/course/a-made-up-part/parts.tsx", source: "not a page" },
    ]);
    assert.deepEqual(pages.map(({ path }) => path.split("/").pop()), ["page.tsx", "layout.tsx"], "the walker's own filter picks the pages and layouts");
    assert.deepEqual(pageProblems(pages[0].source), ["does not await an opener first (found readSomething)"]);
    assert.deepEqual(pageProblems(pages[1].source), ["does not import the opener", "does not await an opener first (found readSomething)"]);
  });

  test("the crest and colour checks are their routes' own, shared and never copied", () => {
    const details = readFileSync(join(SRC, "lib", "courses", "courseOwnPages", "details.ts"), "utf8");
    assert.match(details, /import \{ readColourChoice \} from "@\/lib\/courses\/kindAndColour"/);
    assert.match(details, /import \{ readCrestChoice \} from "@\/lib\/crests\/choice"/);
    assert.doesNotMatch(details, /agi-strategy|technical-ai-safety|isCrestKey|isProgrammeColour/, "no list of crests or colours of its own");
    // The kind and colour route's answers are unchanged by the move.
    assert.deepEqual(KC.readKindAndColour({ kind: null, colour: "alignment" }), { ok: true, kind: null, colour: "alignment" });
    assert.deepEqual(KC.readKindAndColour({ kind: "fellowship", colour: "a-made-up-colour" }), { ok: false, error: KC.NOT_A_COLOUR });
    assert.deepEqual(KC.readKindAndColour({ kind: "a-made-up-kind", colour: "a-made-up-colour" }), { ok: false, error: KC.NOT_A_KIND });
    assert.deepEqual(KC.readColourChoice(null), { ok: true, colour: null });
    assert.deepEqual(KC.readColourChoice(""), { ok: false, error: KC.NOT_A_COLOUR });
  });
});
