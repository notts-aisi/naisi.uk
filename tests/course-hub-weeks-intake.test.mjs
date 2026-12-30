/**
 * AN INTAKE'S WEEKS, WRITTEN THROUGH THE COURSE HUB: a week's own page, its
 * history, its preview and Copy weeks from the course, for an intake of a
 * term whose courses each take their own applications, and every route
 * those pages send, asked on the run the intake names.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the Weeks tab's (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI
 * Strategy programme names its run, Claudia leads it, its week 3 is written
 * as blocks) with Spring 2027 beside it (`termDoc` in
 * `tests/lib/perCourseTermWorld.mjs`): the AGI Strategy intake names the AGI
 * course's Spring run, Tess leads it and Lloyd reviews it, and the term's
 * other intake is Nadia's, on a course and run of its own. On the Spring run
 * there is one group, which Fern facilitates and Mo is placed in, and week 1
 * is written as blocks and not published yet; week 2 has no page.
 *
 * Held:
 *
 *  1. The four pages open for an admin and the intake's lead, through the
 *     hub's loader for a term of either kind (`loadHubProgrammeRun`); the
 *     intake's reviewer is told the tab is the lead's; the lead of the term's
 *     other intake and the lead of an Autumn programme are shown there is no
 *     programme here; everybody else is sent away by the admissions pages'
 *     gate. As on an Autumn programme, whose own suites are unchanged.
 *  2. The week's review, its notes and Schedule an explainer open through the
 *     coursework door, which answers an intake for its lead and an admin, and
 *     nobody else (the door and its pages are held in full by
 *     `tests/course-hub-coursework-intake.test.mjs`).
 *  3. Every route the four pages send, on the intake's run, as every kind of
 *     reader: exactly the people the same route lets through on an Autumn
 *     programme's run, everybody else refused before anything is written, and
 *     a view-as session refused every write first.
 *  4. A week pasted, marked ready and given its settings through the hub for
 *     the intake lands on the intake's run, and nothing of Autumn's changes;
 *     a copy of Autumn's weeks lands on the intake's run alone.
 *  5. The older week editor's link for the intake's run is the week's page on
 *     the hub, and it opens.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { PLAN_W3 } from "./lib/facilitatorGuideFixture.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, INTAKE, INTAKE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { syntheticGuideMarkdown, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { AGI, B, COURSE, NOW, PROGRAMME_PATH, ROUND, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weeksIntake");
const { world, draw, tabsPage, call, courseRoute, loadTs } = w;

const WeekPage = await tabsPage("weeks", "[weekId]", "page.tsx");
const HistoryPage = await tabsPage("weeks", "[weekId]", "history", "page.tsx");
const PreviewPage = await tabsPage("weeks", "[weekId]", "preview", "page.tsx");
const CopyPage = await tabsPage("weeks", "copy", "page.tsx");
/** The door the week's review, its notes and its explainers open through. */
const { openCourseworkDoor } = await loadTs(join("lib", "courses", "coursework", "door.ts"));

const R = {
  paste: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks"),
  block: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks", "[blockId]"),
  editor: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "editor"),
  history: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history"),
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]"),
  restore: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]", "restore"),
  lock: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "lock"),
  tell: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "tell"),
  owner: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "owner"),
  mode: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "mode"),
  settings: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "settings"),
  ready: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "ready"),
  published: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "published"),
  clone: await courseRoute("runs", "[runId]", "clone-weeks"),
  applyTemplate: await courseRoute("runs", "[runId]", "apply-template"),
  look: await courseRoute("runs", "[runId]", "retrospective"),
  templates: await courseRoute("[courseId]", "templates"),
  template: await courseRoute("templates", "[templateId]"),
  guide: await courseRoute("[courseId]", "facilitator-guide", "[slot]"),
  materialNotes: await courseRoute("runs", "[runId]", "material-notes"),
  groupWeek: await courseRoute("groups", "[groupId]", "weeks", "[weekId]", "blocks"),
};
const { settingsFingerprint } = await loadTs(join("lib", "courses", "weekSettings", "model.ts"));
const { weeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const { namingProgrammeOf } = await loadTs(join("lib", "courses", "olderEditor", "naming.ts"));

const SPRING = RUN.agiSpring;
/** The Spring run's one group: Tuesdays at 6pm, Fern facilitating, Mo placed in it. */
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const INTAKE_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;
const at = (weekId) => ({ roundId: TERM, programmeId: INTAKE, weekId });
const AT = { runId: SPRING, weekId: "w01" };
const W1 = `courseRuns/${SPRING}/weeks/w01`;
/** A template of the AGI course, saved from Autumn's run. */
const TEMPLATE = "agi-strategy-autumn-2026__tpl00001";
/**
 * The line over an intake's weeks, and over an Autumn programme's, word for word. CHANGED ON PURPOSE: on an intake
 * a week opens to everybody with a place once it is marked ready, group or not, and a week not marked ready is shut
 * to them, so the intake's line says that; Autumn's is unchanged.
 */
const INTAKE_WEEKS_LINE =
  "Each week opens to everybody with a place once it’s marked ready, whether or not their group has gone out. A week not marked ready is shut to them. Have each ready 7 days before its first session.";
/** What Ready means on an intake's week, CHANGED ON PURPOSE with the rule it says. */
const INTAKE_READY_LINE = "Ready: everybody with a place can open week 1.";
const AUTUMN_WEEKS_LINE =
  "Week 1 opens to everyone holding a place once it’s marked ready. Once groups go out, every published week opens to every group. Have each ready 7 days before its first session.";

/** Everybody the suite asks as, with what each is on Spring 2027. */
const PERSONAS = [
  ["zach", "an admin"],
  ["tess", "the intake's lead"],
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "the lead of an Autumn programme, on another run of the same course"],
  ["lloyd", "the intake's reviewer"],
  ["fern", "a facilitator of a group on the intake's run"],
  ["mo", "a member placed in that group"],
  ["yusuf", "SU-recognised committee, named on nothing of Spring's"],
  ["nico", "committee the Students' Union does not recognise, named on nothing"],
  ["drew", "a course drafter"],
  ["nobody", "a member on nothing"],
  [null, "somebody signed out"],
];

/** Autumn's world as the Weeks tab's suites have it, and Spring 2027 beside it. */
function intakeSeed() {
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
  seed[W1] = syntheticWeekDoc({ weekNumber: 1, published: false });
  seed[`courseTemplates/${TEMPLATE}`] = {
    courseId: COURSE.agi,
    courseTitle: "AGI Strategy Fellowship",
    label: "AGI Strategy, as taught in Autumn",
    sourceRunId: RUN.agi,
    sourceGroupId: null,
    savedAt: new Date("2026-11-10T10:00:00Z"),
    savedByUid: "zach",
    savedByName: "Zach",
    weekCount: 2,
    retrospective: null,
  };
  for (const n of [1, 2]) {
    seed[`courseTemplates/${TEMPLATE}/weeks/w0${n}`] = {
      weekNumber: n,
      title: `Template week ${n}`,
      summary: `What week ${n} is for.`,
      guideBlocks: [],
      materials: [{ id: `m_tpl_${n}`, type: "reading", title: `Reading ${n}`, url: "https://example.com/reading", minutes: 20, required: true }],
      exercises: [],
      checklist: [],
      questions: [`A question for week ${n}`],
      estimatedMinutes: 40,
      published: true,
    };
  }
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(intakeSeed());
  // Nadia is named on the term, so the admissions pages' gate admits her as it does the other leads.
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
/** Every document that is not under the intake's run, as one string: what a write for the intake must leave alone. */
const beyondSpring = () =>
  JSON.stringify(
    world.db
      .paths()
      .filter((path) => !path.startsWith(`courseRuns/${SPRING}/`) && path !== `courseRuns/${SPRING}`)
      .sort()
      .map((path) => [path, world.db.read(path)]),
  );
/** One request to a course route, as `who`. */
const ask = (who, handler, params, { body, query = "", viewAs = false } = {}) => call(who, handler, params, { body, course: true, query, viewAs });

// ---------------------------------------------------------------------------
// 1. The four pages
// ---------------------------------------------------------------------------

describe("1. a week's page, its history, its preview and Copy weeks, for an intake", () => {
  test("the intake's lead and an admin: the intake's own week, drawn as a programme's is, and nothing written", async () => {
    const before = everything();
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, WeekPage, at("w01"));
      assert.equal(page.to, null, who);
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/weeks/w01"[^>]*aria-current="true"`), `${who}: week 1 is the current week`);
      for (const said of [
        "Week 1 · How sure are you?",
        "Paste the week, then check it",
        "This week’s settings",
        "Owner",
        "Facilitator guide",
        "See it as",
        "Mark ready",
        "Week 1 isn’t published yet: marking it ready publishes it.",
      ]) {
        assert.ok(page.text.includes(said), `${who}: missing ${JSON.stringify(said)}\n${page.text}`);
      }
      assert.match(page.html, new RegExp(`href="/see-as/${SPRING}/participant/weeks/1"`), who);
      // Nothing on the page leads into Autumn's programme.
      assert.ok(!page.html.includes(PROGRAMME_PATH), `${who}: a link into Autumn's programme`);
      // Week 1 of an intake never says it is open early: a per-course term has no decision day.
      assert.ok(!page.text.includes("everybody holding a place"), who);
      // The line over the weeks says what is true of an intake: nothing opens before groups go out.
      assert.ok(page.text.includes(INTAKE_WEEKS_LINE), `${who}: the intake's line over the weeks`);
      assert.ok(!page.text.includes(AUTUMN_WEEKS_LINE), `${who}: Autumn's line over the weeks`);
    }
    assert.equal(everything(), before, "drawing the page writes nothing");
  });

  test("the facilitator guide's paste box is an admin's on an intake; the intake's lead has the link to the guide's week", async () => {
    const lead = await draw("tess", WeekPage, at("w01"));
    assert.ok(lead.text.includes("Facilitator guide"), "the box's label");
    assert.ok(lead.text.includes("Open week 1 of the facilitator guide"), "the read-only link");
    for (const absent of ["Week 1 session plan", "Week 1 notes", "Nothing is loaded here yet."]) {
      assert.ok(!lead.text.includes(absent), `the intake's lead is shown ${JSON.stringify(absent)}`);
    }
    const admin = await draw("zach", WeekPage, at("w01"));
    assert.ok(admin.text.includes("Week 1 session plan"), "an admin loads the guide on an intake's week");
    assert.ok(admin.text.includes("Open week 1 of the facilitator guide"));
    // An Autumn programme's lead, as before.
    const autumn = await draw("claudia", WeekPage, { roundId: ROUND, programmeId: AGI, weekId: "w03" });
    assert.ok(autumn.text.includes("Week 3 session plan"), "an Autumn programme's lead loads the guide as before");
  });

  test("what Ready means is said for the kind of term: true for an intake, Autumn's word for word", async () => {
    const intake = await ask("tess", R.ready.PUT, AT, { body: { ready: true } });
    assert.equal(intake.status, 200, JSON.stringify(intake.body));
    const page = await draw("tess", WeekPage, at("w01"));
    assert.ok(page.text.includes(INTAKE_READY_LINE), page.text);
    assert.ok(!page.text.includes("Ready: everyone holding a place can open week 1."));
    const history = await draw("tess", HistoryPage, at("w01"));
    assert.ok(history.text.includes(INTAKE_WEEKS_LINE) && !history.text.includes(AUTUMN_WEEKS_LINE), "the history's line over the weeks");

    const autumn = await ask("claudia", R.ready.PUT, { runId: RUN.agi, weekId: "w01" }, { body: { ready: true } });
    assert.equal(autumn.status, 200, JSON.stringify(autumn.body));
    const autumnPage = await draw("claudia", WeekPage, { roundId: ROUND, programmeId: AGI, weekId: "w01" });
    assert.ok(autumnPage.text.includes("Ready: everyone holding a place can open week 1."), autumnPage.text);
    assert.ok(autumnPage.text.includes(AUTUMN_WEEKS_LINE));
    assert.ok(!autumnPage.text.includes(INTAKE_READY_LINE) && !autumnPage.text.includes("everybody with a place"));
  });

  test("the owner is chosen from the intake's lead, and a week with no page offers the paste", async () => {
    const page = await draw("tess", WeekPage, at("w01"));
    const select = /<select[^>]*id="week-owner-w01"[^>]*>(.*?)<\/select>/.exec(page.html);
    assert.ok(select, "no owner menu");
    assert.deepEqual([...select[1].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]), [["tess", "Tess Okoro"]]);
    const two = await draw("tess", WeekPage, at("w02"));
    assert.match(two.text, /Week 2 has no page on this run yet: saving its Markdown here makes it\./);
    assert.ok(!two.text.includes("Mark ready"));
  });

  test("an address that is no taught week of the intake's run goes back to the intake's tab", async () => {
    for (const page of [WeekPage, HistoryPage, PreviewPage]) {
      for (const weekId of ["w03", "w00", "x"]) {
        assert.equal((await draw("tess", page, at(weekId))).to, `${INTAKE_PATH}/weeks`, weekId);
      }
    }
  });

  test("the history, the old preview address (See it as) and Copy weeks open for the intake's lead and an admin", async () => {
    for (const who of ["tess", "zach"]) {
      const history = await draw(who, HistoryPage, at("w01"));
      assert.equal(history.to, null, who);
      assert.match(history.html, new RegExp(`href="${INTAKE_PATH}/weeks/w01"`), `${who}: the way back to the week`);
      assert.match(history.text, /Nothing is in week 1’s history yet\./, who);

      // The old preview address opens "See it as" for a participant on the same week of the intake's run.
      assert.equal((await draw(who, PreviewPage, at("w01"))).to, `/see-as/${SPRING}/participant/weeks/1`, who);

      const copy = await draw(who, CopyPage, { roundId: TERM, programmeId: INTAKE });
      assert.equal(copy.to, null, who);
      assert.ok(copy.text.includes("Copy weeks from the course"), who);
      assert.ok(copy.text.includes("Other runs of AGI Strategy Fellowship"), who);
      assert.ok(copy.text.includes("AGI Strategy, as taught in Autumn"), `${who}: the course's saved template is offered`);
      assert.match(copy.html, new RegExp(`href="${INTAKE_PATH}/weeks"`), `${who}: the way back to the tab`);
    }
  });

  test("everybody else is answered as on an Autumn programme, and nothing is written", async () => {
    const before = everything();
    const pages = [
      [WeekPage, at("w01")],
      [HistoryPage, at("w01")],
      [PreviewPage, at("w01")],
      [CopyPage, { roundId: TERM, programmeId: INTAKE }],
    ];
    for (const [Page, params] of pages) {
      for (const [who, what] of PERSONAS) {
        if (who === "zach" || who === "tess") continue;
        const page = await draw(who, Page, params);
        if (who === "lloyd") {
          assert.match(page.text, /Only the programme’s lead and admins can open Weeks/, what);
        } else if (who === "nadia" || who === "claudia") {
          assert.match(page.text, /There is no programme here/, what);
          assert.ok(!page.text.includes("How sure are you?"), `${what}: something of the week was drawn`);
        } else {
          assert.equal(page.to, "/dashboard", what);
        }
      }
    }
    assert.equal(everything(), before);
  });

  test("Autumn's programme is drawn for its own lead as before, and the intake's lead is shown no programme there", async () => {
    const autumn = { roundId: ROUND, programmeId: AGI, weekId: "w03" };
    const claudia = await draw("claudia", WeekPage, autumn);
    assert.equal(claudia.to, null);
    assert.ok(claudia.text.includes("Week 3 · How sure are you?"));
    assert.match((await draw("tess", WeekPage, autumn)).text, /There is no programme here/);
    assert.match((await draw("tess", CopyPage, { roundId: ROUND, programmeId: AGI })).text, /There is no programme here/);
  });
});

// ---------------------------------------------------------------------------
// 2. What still waits for who is on an intake
// ---------------------------------------------------------------------------

describe("2. the week's review, its notes and Schedule an explainer", () => {
  test("open through the coursework door, which now opens to an intake for its lead and an admin, and to nobody else", async () => {
    // Who holds a place on an intake is the hub's one answer for either kind
    // of term (`hubPlacesOn`): no place has been sent on Spring, so it is Mo
    // alone, whose learner's seat on the intake's own run is Mo's place. A
    // learner's seat on the other intake's run (Isla's) is a place there and
    // none here. The door, its pages and its routes, and every kind of
    // reader, are held by `tests/course-hub-coursework-intake.test.mjs`.
    world.db.seed("users/isla", account("isla", "Isla Moreno"));
    world.db.seed(`courseEnrolments/${RUN_TWO}__isla`, { ...world.db.read(`courseEnrolments/${SPRING}__mo`), runId: RUN_TWO, courseId: COURSE_TWO, uid: "isla", groupId: null });
    assert.equal(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].runId, SPRING, "the intake names another run, so this check could not fail");
    const before = everything();
    for (const who of ["zach", "tess"]) {
      world.course = true;
      const door = await openCourseworkDoor(world.db, w.sessionFor(who), TERM, INTAKE);
      world.course = false;
      assert.equal(door.ok, true, `${who}: ${JSON.stringify(door)}`);
      assert.deepEqual([door.runId, door.holders], [SPRING, [{ uid: "mo", name: "Mo Lindgren" }]], who);
    }
    // The other intake's door, for an admin and its own lead: Isla, by the seat on its own run, and never Mo.
    for (const who of ["zach", "nadia"]) {
      world.course = true;
      const door = await openCourseworkDoor(world.db, w.sessionFor(who), TERM, INTAKE_TWO);
      world.course = false;
      assert.equal(door.ok, true, `${who}: ${JSON.stringify(door)}`);
      assert.deepEqual([door.runId, door.holders], [RUN_TWO, [{ uid: "isla", name: "Isla Moreno" }]], who);
    }
    for (const [who, status] of [["lloyd", 403], ["nadia", 404], ["claudia", 404], ["fern", 404]]) {
      world.course = true;
      const door = await openCourseworkDoor(world.db, w.sessionFor(who), TERM, INTAKE);
      world.course = false;
      assert.deepEqual([door.ok, door.status], [false, status], who);
    }
    // Autumn's programme opens through it for its lead, as before.
    const autumn = await openCourseworkDoor(world.db, w.sessionFor("claudia"), ROUND, AGI);
    assert.equal(autumn.ok, true);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 3. Every route the four pages send, on the intake's run
// ---------------------------------------------------------------------------

/** The settings' base as the page hands it: the week's stored title, summary, pitching tick and questions. */
const settingsBase = () => {
  const week = world.db.read(W1);
  return settingsFingerprint({ title: week.title, summary: week.summary ?? "", pitching: week.pitching === true, questions: week.questions ?? [] });
};

/**
 * A save of week 1 to act on, for the rows that act on one: the week is
 * published and marked ready, and an admin changes one source in place, which keeps the week as
 * it was found (`s000001`) and the change. Answers the change's save, the
 * source's fingerprint now, and the base a restore of the first save is sent
 * with, each as the page would hand them on.
 */
async function savedWeek() {
  // Marked ready as well (CHANGED ON PURPOSE): on the intake's run a week not marked ready is open to nobody taking
  // part, so Tell refuses a notice and a test about it; the rows here are about who the routes let through.
  world.db.poke(W1, { published: true, ready: true });
  const opened = await ask("zach", R.editor.GET, AT);
  assert.equal(opened.status, 200, JSON.stringify(opened.body));
  const source = opened.body.items.find((item) => item.blockId === "src-1");
  const changed = await ask("zach", R.block.PATCH, { ...AT, blockId: "src-1" }, {
    body: { base: source.fingerprint, fields: { title: "A field guide to base rates, for Spring" } },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const now = await ask("zach", R.editor.GET, AT);
  const first = await ask("zach", R.save.GET, { ...AT, saveId: "s000001" });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  return {
    saveId: changed.body.saveId,
    blockBase: now.body.items.find((item) => item.blockId === "src-1").fingerprint,
    restoreBase: first.body.restore.base,
  };
}

/**
 * Every route the four pages send. `through` is who the same route lets
 * through on an Autumn programme's run: an admin and the lead of the
 * programme that names the run, and, where the route says so, a course
 * drafter (the look back), a facilitator of one of the run's groups (reading
 * a group's own copy, and a note on how a reading landed), and the lead of
 * any programme naming a run of the same course (the course's facilitator
 * guide: its route is as it was, and still admits an intake's lead by a
 * request typed by hand, which the week page no longer offers them).
 *
 * `ok` is what each of them is answered, the action done: every row is seeded
 * so that it reaches its action (`needs`: a save made first, the week
 * published, or the hold taken by the caller). One row is answered other than
 * 200 on purpose, and says why. The guide rows record the route as it is, not
 * as intended: it closes to an intake's lead when each term has its own copy.
 */
const LEAD = ["zach", "tess"];
const WEEK_ONE = syntheticGuideMarkdown().replace("# Week 3:", "# Week 1:");
const ROUTES = [
  { label: "the paste, copied out", handler: R.paste.GET, params: AT, through: LEAD, ok: 200 },
  { label: "the paste, read", handler: R.paste.POST, params: AT, body: () => ({ markdown: WEEK_ONE }), through: LEAD, ok: 200 },
  { label: "the paste, saved", handler: R.paste.PUT, params: AT, body: () => ({ markdown: WEEK_ONE }), through: LEAD, ok: 200 },
  {
    label: "one block",
    handler: R.block.PATCH,
    params: { ...AT, blockId: "src-1" },
    needs: "save",
    body: (ctx) => ({ base: ctx.blockBase, fields: { title: "A field guide to base rates, revised" } }),
    through: LEAD,
    ok: 200,
  },
  { label: "the editor", handler: R.editor.GET, params: AT, through: LEAD, ok: 200 },
  { label: "the history", handler: R.history.GET, params: AT, needs: "save", through: LEAD, ok: 200 },
  { label: "one save", handler: R.save.GET, params: { ...AT, saveId: "s000001" }, needs: "save", through: LEAD, ok: 200 },
  {
    label: "a restore",
    handler: R.restore.POST,
    params: { ...AT, saveId: "s000001" },
    needs: "save",
    body: (ctx) => ({ base: ctx.restoreBase }),
    through: LEAD,
    ok: 200,
  },
  { label: "the lock, read", handler: R.lock.GET, params: AT, through: LEAD, ok: 200 },
  { label: "the lock, taken", handler: R.lock.POST, params: AT, through: LEAD, ok: 200 },
  { label: "the lock, kept", handler: R.lock.PUT, params: AT, needs: "hold", through: LEAD, ok: 200 },
  { label: "the lock, given back", handler: R.lock.DELETE, params: AT, through: LEAD, ok: 200 },
  { label: "telling people, the preview", handler: R.tell.GET, params: AT, needs: "save", query: (ctx) => `?save=${ctx.saveId}`, through: LEAD, ok: 200 },
  {
    label: "telling people, a test",
    handler: R.tell.POST,
    params: AT,
    needs: "save",
    body: (ctx) => ({ save: ctx.saveId, test: true }),
    through: LEAD,
    ok: 200,
    // A test reaches the presser alone.
    mails: (who) => [`${who}@example.com`],
  },
  { label: "the owner", handler: R.owner.PUT, params: AT, body: () => ({ ownerUid: null }), through: LEAD, ok: 200 },
  { label: "how the week meets", handler: R.mode.PUT, params: AT, body: () => ({ online: false }), through: LEAD, ok: 200 },
  {
    label: "the week's settings",
    handler: R.settings.PUT,
    params: AT,
    body: () => ({ base: settingsBase(), title: "How sure are you, again?", summary: "", pitching: false, questions: [] }),
    through: LEAD,
    ok: 200,
  },
  { label: "Mark ready", handler: R.ready.PUT, params: AT, body: () => ({ ready: true }), through: LEAD, ok: 200 },
  { label: "taking the week back", handler: R.published.PATCH, params: AT, needs: "save", body: () => ({ published: false }), through: LEAD, ok: 200 },
  { label: "Copy its weeks", handler: R.clone.POST, params: { runId: SPRING }, body: () => ({ fromRunId: RUN.agi }), through: LEAD, ok: 200 },
  { label: "Copy it in", handler: R.applyTemplate.POST, params: { runId: SPRING }, body: () => ({ templateId: TEMPLATE, fill: true }), through: LEAD, ok: 200 },
  { label: "How it landed", handler: R.look.GET, params: { runId: SPRING }, through: [...LEAD, "drew"], ok: 200 },
  {
    label: "a note on how a reading landed",
    handler: R.materialNotes.POST,
    params: { runId: SPRING },
    body: () => ({ itemId: "src-1", weekNumber: 1, note: "Most of the group had read it twice." }),
    through: [...LEAD, "fern"],
    ok: 200,
  },
  {
    label: "Save this term's weeks as a template",
    handler: R.templates.POST,
    params: { courseId: COURSE.agi },
    body: () => ({ label: "Spring 2027", sourceRunId: SPRING }),
    through: ["zach"],
    ok: 200,
  },
  { label: "Delete a template", handler: R.template.DELETE, params: { templateId: TEMPLATE }, through: ["zach"], ok: 200 },
  // Nothing is loaded in week 1's plan in this world, so the copy is answered
  // "nothing to copy": the gate let them through and the slot was read.
  { label: "the guide box, copied out", handler: R.guide.GET, params: { courseId: COURSE.agi, slot: "w03-plan" }, through: [...LEAD, "claudia"], ok: 404 },
  {
    label: "the guide box, read",
    handler: R.guide.POST,
    params: { courseId: COURSE.agi, slot: "w03-plan" },
    body: () => ({ markdown: PLAN_W3 }),
    through: [...LEAD, "claudia"],
    ok: 200,
  },
  {
    label: "the guide box, saved",
    handler: R.guide.PUT,
    params: { courseId: COURSE.agi, slot: "w03-plan" },
    body: () => ({ markdown: PLAN_W3 }),
    through: [...LEAD, "claudia"],
    ok: 200,
  },
  { label: "a group's own copy, copied out", handler: R.groupWeek.GET, params: { groupId: SPRING_GROUP, weekId: "w01" }, through: [...LEAD, "fern"], ok: 200 },
  {
    label: "a group's own copy, read",
    handler: R.groupWeek.POST,
    params: { groupId: SPRING_GROUP, weekId: "w01" },
    body: () => ({ markdown: WEEK_ONE }),
    through: LEAD,
    ok: 200,
  },
  {
    label: "a group's own copy, saved",
    handler: R.groupWeek.PUT,
    params: { groupId: SPRING_GROUP, weekId: "w01" },
    needs: "published",
    body: () => ({ markdown: WEEK_ONE }),
    through: LEAD,
    ok: 200,
  },
];

/**
 * A fresh world for one request by `who`, with what the row needs made first:
 * a save of the week, the week published, or the hold on the week taken by
 * `who` (only somebody let through can take it).
 */
async function prepared(row, who) {
  w.reset(intakeSeed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
  const ctx = row.needs === "save" ? await savedWeek() : {};
  if (row.needs === "published") world.db.poke(W1, { published: true });
  if (row.needs === "hold" && row.through.includes(who)) assert.equal((await ask(who, R.lock.POST, AT)).status, 200);
  world.mail.length = 0;
  return { ctx, body: row.body ? row.body(ctx) : undefined, query: row.query ? row.query(ctx) : "" };
}

describe("3. every route the pages send, on the intake's run", () => {
  for (const row of ROUTES) {
    test(`${row.label} (${row.handler.name}): done for ${row.through.join(", ")}; refused for everybody else, who changes nothing`, async () => {
      for (const [who, what] of PERSONAS) {
        const { body, query } = await prepared(row, who);
        const before = everything();
        const answer = await ask(who, row.handler, row.params, { body, query });
        if (row.through.includes(who)) {
          assert.equal(answer.status, row.ok, `${what}: ${JSON.stringify(answer.body)}`);
          const to = row.mails ? row.mails(who) : [];
          assert.deepEqual(world.mail.map((message) => message.to), to, `${what}: who was emailed`);
        } else {
          assert.equal(answer.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
          assert.equal(world.mail.length, 0, `${what}: a refusal emailed somebody`);
        }
      }
    });
  }

  test("a view-as session is refused every write first, and nothing is written", async () => {
    for (const row of ROUTES) {
      if (row.handler.name === "GET") continue;
      const { body, query } = await prepared(row, "zach");
      const before = everything();
      const answer = await ask("zach", row.handler, row.params, { body, query, viewAs: true });
      assert.equal(answer.status, 403, `${row.label} (${row.handler.name})`);
      assert.equal(everything(), before, row.label);
      assert.equal(world.mail.length, 0, row.label);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. A week written for the intake lands on the intake's run
// ---------------------------------------------------------------------------

describe("4. what the intake's lead writes lands on the intake's run, and nothing of Autumn's changes", () => {
  test("a paste, Mark ready and the week's settings, through the routes the page sends", async () => {
    const autumn = beyondSpring();
    const markdown = syntheticGuideMarkdown().replace("# Week 3:", "# Week 1:");
    const read = await ask("tess", R.paste.POST, AT, { body: { markdown } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    const saved = await ask("tess", R.paste.PUT, AT, { body: { markdown, confirmAnswers: read.body.answers } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const marked = await ask("tess", R.ready.PUT, AT, { body: { ready: true } });
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
    const settings = await ask("tess", R.settings.PUT, AT, {
      body: { base: settingsBase(), title: "How sure are you, in Spring?", summary: "", pitching: false, questions: [] },
    });
    assert.equal(settings.status, 200, JSON.stringify(settings.body));

    const week = world.db.read(W1);
    assert.equal(week.updatedByUid, "tess");
    assert.equal(week.published, true, "marking it ready published it");
    assert.equal(week.ready, true);
    assert.equal(week.title, "How sure are you, in Spring?");
    assert.ok(Array.isArray(week.blocks) && week.blocks.length > 0);
    assert.ok(world.db.paths().some((path) => path.startsWith(`${W1}/history/`)), "the save is in the week's history");
    assert.equal(beyondSpring(), autumn, "something outside the intake's run changed");
    assert.equal(world.mail.length, 0);

    // The page says so, for the lead, in words true of an intake: a ready week opens to everybody with a place.
    const page = await draw("tess", WeekPage, at("w01"));
    assert.ok(page.text.includes("Week 1 · How sure are you, in Spring?"));
    assert.ok(page.text.includes(INTAKE_READY_LINE));
    assert.ok(!page.text.includes("Ready: everyone holding a place can open week 1."));
  });

  test("Copy its weeks and Copy it in fill the intake's run alone", async () => {
    await world.db.collection(`courseRuns/${SPRING}/weeks`).doc("w01").delete();
    const autumn = beyondSpring();
    const copied = await ask("tess", R.clone.POST, { runId: SPRING }, { body: { fromRunId: RUN.agi } });
    assert.equal(copied.status, 200, JSON.stringify(copied.body));
    assert.equal(world.db.read(W1)?.title, world.db.read(`courseRuns/${RUN.agi}/weeks/w01`).title, "Autumn's week 1 is copied in");
    assert.equal(beyondSpring(), autumn, "the copy changed something outside the intake's run");

    w.reset(intakeSeed());
    const before = beyondSpring();
    const filled = await ask("tess", R.applyTemplate.POST, { runId: SPRING }, { body: { templateId: TEMPLATE, fill: true } });
    assert.equal(filled.status, 200, JSON.stringify(filled.body));
    assert.equal(world.db.read(`courseRuns/${SPRING}/weeks/w02`)?.title, "Template week 2", "the empty week is filled");
    assert.equal(world.db.read(W1)?.title, "How sure are you?", "a week with something in it is left as it is");
    assert.equal(beyondSpring(), before, "the template changed something outside the intake's run");
  });

  test("the lead of an Autumn programme cannot write the intake's week, nor the intake's lead Autumn's", async () => {
    const before = everything();
    const markdown = syntheticGuideMarkdown().replace("# Week 3:", "# Week 1:");
    assert.equal((await ask("claudia", R.paste.PUT, AT, { body: { markdown } })).status, 403);
    assert.equal((await ask("tess", R.paste.PUT, { runId: RUN.agi, weekId: "w03" }, { body: { markdown: syntheticGuideMarkdown() } })).status, 403);
    assert.equal((await ask("nadia", R.ready.PUT, AT, { body: { ready: true } })).status, 403);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 5. The older week editor's link
// ---------------------------------------------------------------------------

describe("5. the older week editor's link for the intake's run", () => {
  test("names the intake, so it is the week's page on the hub, which opens for an admin", async () => {
    world.course = true;
    const naming = await namingProgrammeOf(SPRING);
    world.course = false;
    assert.deepEqual([naming?.roundId, naming?.programmeId], [TERM, INTAKE]);
    const href = weeksPath(naming.roundId, naming.programmeId, "w01");
    assert.equal(href, `${INTAKE_PATH}/weeks/w01`);
    const page = await draw("zach", WeekPage, at("w01"));
    assert.equal(page.to, null);
    assert.ok(page.text.includes("Paste the week, then check it"));
  });

  test("and the other intake's run names Nadia's intake, never Tess's", async () => {
    world.course = true;
    const naming = await namingProgrammeOf(RUN_TWO);
    world.course = false;
    assert.deepEqual([naming?.roundId, naming?.programmeId, naming?.leadUid], [TERM, INTAKE_TWO, "nadia"]);
  });
});

// ---------------------------------------------------------------------------
// 6. What only a course that takes its own applications holds
// ---------------------------------------------------------------------------

describe("6. one end of a word range: a group's own copy and a copy of whole weeks take it onto the intake's run, and refuse it on Autumn's", () => {
  const ONE_END = /^Part \d+’s written answer: a word range is two whole numbers, at least and at most, or none\.$/;
  const ONE_END_OF_WEEK_1 = /^Part \d+’s written answer of week 1: a word range is two whole numbers, at least and at most, or none\.$/;
  const atLeast = (markdown) => markdown.replace("written answer (200 to 300 words)", "written answer (at least 200 words)");
  /** A week's blocks with its written answer asking for at least 200 words, and no most. */
  const withOneEnd = (blocks) =>
    structuredClone(blocks).map((block) =>
      block.type === "part" ? { ...block, blocks: block.blocks.map((child) => (child.type === "writtenAnswer" ? { ...child, words: { min: 200, max: null } } : child)) } : block,
    );
  const answerWordsIn = (path) =>
    world.db
      .read(path)
      .blocks.flatMap((block) => (block.type === "part" ? block.blocks : [block]))
      .find((block) => block.type === "writtenAnswer").words;
  /** The template's week 1, written as blocks with one end alone. */
  const templateWithOneEnd = () => world.db.seed(`courseTemplates/${TEMPLATE}/weeks/w01`, { ...syntheticWeekDoc({ weekNumber: 1 }), blocks: withOneEnd(syntheticWeekDoc({ weekNumber: 1 }).blocks) });

  test("a group's own copy: taken on the intake's run; on Autumn's the check lists it and the save refuses it, writing nothing", async () => {
    world.db.poke(W1, { published: true });
    const spring = { groupId: SPRING_GROUP, weekId: "w01" };
    const springCheck = await ask("tess", R.groupWeek.POST, spring, { body: { markdown: atLeast(WEEK_ONE) } });
    assert.equal(springCheck.status, 200, JSON.stringify(springCheck.body));
    assert.ok(!springCheck.body.problems.some((problem) => ONE_END.test(problem)));
    const springSaved = await ask("tess", R.groupWeek.PUT, spring, { body: { markdown: atLeast(WEEK_ONE) } });
    assert.equal(springSaved.status, 200, JSON.stringify(springSaved.body));
    assert.deepEqual(answerWordsIn(`courseGroups/${SPRING_GROUP}/weeks/w01`), { min: 200, max: null });

    const autumn = { groupId: B, weekId: "w03" };
    const markdown = atLeast(syntheticGuideMarkdown());
    const check = await ask("claudia", R.groupWeek.POST, autumn, { body: { markdown } });
    assert.equal(check.status, 200, JSON.stringify(check.body));
    assert.ok(check.body.problems.some((problem) => ONE_END.test(problem)), JSON.stringify(check.body.problems));
    const before = everything();
    const refused = await ask("claudia", R.groupWeek.PUT, autumn, { body: { markdown } });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, ONE_END);
    assert.equal(everything(), before, "nothing written");
  });

  test("copying another run's weeks: the intake's week with one end is refused onto Autumn's run, naming the week and the part", async () => {
    world.db.poke(W1, { blocks: withOneEnd(world.db.read(W1).blocks) });
    const before = everything();
    const refused = await ask("zach", R.clone.POST, { runId: RUN.agi }, { body: { fromRunId: SPRING, overwrite: true } });
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
    assert.match(refused.body.error, ONE_END_OF_WEEK_1);
    assert.equal(everything(), before, "nothing written");
  });

  test("a template carrying one end: filling and replacing Autumn's weeks are refused; filling the intake's empty week takes it", async () => {
    templateWithOneEnd();
    const replaced = await ask("zach", R.applyTemplate.POST, { runId: RUN.agi }, { body: { templateId: TEMPLATE } });
    assert.equal(replaced.status, 400, JSON.stringify(replaced.body));
    assert.match(replaced.body.error, ONE_END_OF_WEEK_1);

    await world.db.collection(`courseRuns/${RUN.agi}/weeks`).doc("w01").delete();
    const before = everything();
    const filled = await ask("zach", R.applyTemplate.POST, { runId: RUN.agi }, { body: { templateId: TEMPLATE, fill: true } });
    assert.equal(filled.status, 400, JSON.stringify(filled.body));
    assert.match(filled.body.error, ONE_END_OF_WEEK_1);
    assert.equal(everything(), before, "nothing written");

    await world.db.collection(`courseRuns/${SPRING}/weeks`).doc("w01").delete();
    const taken = await ask("tess", R.applyTemplate.POST, { runId: SPRING }, { body: { templateId: TEMPLATE, fill: true } });
    assert.equal(taken.status, 200, JSON.stringify(taken.body));
    assert.deepEqual(answerWordsIn(W1), { min: 200, max: null });
  });
});
