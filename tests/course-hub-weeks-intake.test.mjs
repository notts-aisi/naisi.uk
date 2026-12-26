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
 *  2. The week's review, its notes and Schedule an explainer stay shut to an
 *     intake, an admin included: they open through the coursework door,
 *     which reads who holds a place from the combined form, and nothing yet
 *     says who is on an intake.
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
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, INTAKE, INTAKE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { syntheticGuideMarkdown, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { AGI, COURSE, NOW, PROGRAMME_PATH, ROUND, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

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
  test("the intake's lead and an admin: the intake's own week, drawn as the board draws a programme's, and nothing written", async () => {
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
        "Preview as a fellow",
        "Mark ready",
        "Week 1 isn’t published yet: marking it ready publishes it.",
      ]) {
        assert.ok(page.text.includes(said), `${who}: missing ${JSON.stringify(said)}\n${page.text}`);
      }
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/weeks/w01/preview"`), who);
      // Nothing on the page leads into Autumn's programme.
      assert.ok(!page.html.includes(PROGRAMME_PATH), `${who}: a link into Autumn's programme`);
      // Week 1 of an intake never says it is open early: a per-course term has no decision day.
      assert.ok(!page.text.includes("everybody holding a place"), who);
    }
    assert.equal(everything(), before, "drawing the page writes nothing");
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

  test("the history, the preview and Copy weeks open for the intake's lead and an admin", async () => {
    for (const who of ["tess", "zach"]) {
      const history = await draw(who, HistoryPage, at("w01"));
      assert.equal(history.to, null, who);
      assert.match(history.html, new RegExp(`href="${INTAKE_PATH}/weeks/w01"`), `${who}: the way back to the week`);
      assert.match(history.text, /Nothing is in week 1’s history yet\./, who);

      const preview = await draw(who, PreviewPage, at("w01"));
      assert.equal(preview.to, null, who);
      assert.match(preview.text, /Week 1 as a fellow reads it\. This is a preview: nothing here can be ticked or sent, and nobody’s answers are shown\./, who);
      assert.match(preview.text, /How sure are you\?/, who);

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
  test("open through the coursework door, which still answers an intake as a programme that is not there, an admin included", async () => {
    // Who holds a place is read from the combined form's applications and
    // decisions after decision day; nothing says who is on an intake yet, so
    // these pages stay shut to one rather than draw a review of nobody.
    // `tests/admissions-form-fence.test.mjs` holds that their pages reach no
    // per-course term.
    const before = everything();
    for (const who of ["zach", "tess"]) {
      world.course = true;
      const door = await openCourseworkDoor(world.db, w.sessionFor(who), TERM, INTAKE);
      world.course = false;
      assert.deepEqual([door.ok, door.status], [false, 404], who);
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
 * [label, handler, params, body, query, who gets through]. Who gets through is
 * who the same route lets through on an Autumn programme's run: an admin and
 * the lead of the programme that names the run, and, where the route says so,
 * a course drafter (the look back), a facilitator of one of the run's groups
 * (reading a group's own copy), and the lead of any programme naming a run of
 * the same course (the course's facilitator guide, which every term of the
 * course shares).
 */
const LEAD = ["zach", "tess"];
const ROUTES = [
  ["the paste, copied out", R.paste.GET, AT, undefined, "", LEAD],
  ["the paste, read", R.paste.POST, AT, { markdown: syntheticGuideMarkdown().replace("# Week 3:", "# Week 1:") }, "", LEAD],
  ["the paste, saved", R.paste.PUT, AT, { markdown: syntheticGuideMarkdown().replace("# Week 3:", "# Week 1:") }, "", LEAD],
  ["one block", R.block.PATCH, { ...AT, blockId: "src-1" }, { base: "0123456789abcdef", fields: { title: "x" } }, "", LEAD],
  ["the editor", R.editor.GET, AT, undefined, "", LEAD],
  ["the history", R.history.GET, AT, undefined, "", LEAD],
  ["one save", R.save.GET, { ...AT, saveId: "s000001" }, undefined, "", LEAD],
  ["a restore", R.restore.POST, { ...AT, saveId: "s000001" }, { base: "0123456789abcdef" }, "", LEAD],
  ["the lock, read", R.lock.GET, AT, undefined, "", LEAD],
  ["the lock, taken", R.lock.POST, AT, undefined, "", LEAD],
  ["the lock, kept", R.lock.PUT, AT, undefined, "", LEAD],
  ["the lock, given back", R.lock.DELETE, AT, undefined, "", LEAD],
  ["telling people, the preview", R.tell.GET, AT, undefined, "?save=s000001", LEAD],
  ["telling people, a test", R.tell.POST, AT, { save: "s000001", test: true }, "", LEAD],
  ["the owner", R.owner.PUT, AT, { ownerUid: null }, "", LEAD],
  ["how the week meets", R.mode.PUT, AT, { online: false }, "", LEAD],
  ["the week's settings", R.settings.PUT, AT, { base: "0123456789abcdef", title: "x", summary: "", pitching: false, questions: [] }, "", LEAD],
  ["Mark ready", R.ready.PUT, AT, { ready: true }, "", LEAD],
  ["taking the week back", R.published.PATCH, AT, { published: false }, "", LEAD],
  ["Copy its weeks", R.clone.POST, { runId: SPRING }, { fromRunId: RUN.agi }, "", LEAD],
  ["Copy it in", R.applyTemplate.POST, { runId: SPRING }, { templateId: TEMPLATE, fill: true }, "", LEAD],
  ["How it landed", R.look.GET, { runId: SPRING }, undefined, "", [...LEAD, "drew"]],
  ["Save this term's weeks as a template", R.templates.POST, { courseId: COURSE.agi }, { label: "Spring 2027", sourceRunId: SPRING }, "", ["zach"]],
  ["Delete a template", R.template.DELETE, { templateId: TEMPLATE }, undefined, "", ["zach"]],
  ["the guide box, copied out", R.guide.GET, { courseId: COURSE.agi, slot: "w01-plan" }, undefined, "", [...LEAD, "claudia"]],
  ["the guide box, read", R.guide.POST, { courseId: COURSE.agi, slot: "w01-plan" }, { markdown: "# Session 1" }, "", [...LEAD, "claudia"]],
  ["the guide box, saved", R.guide.PUT, { courseId: COURSE.agi, slot: "w01-plan" }, { markdown: "# Session 1" }, "", [...LEAD, "claudia"]],
  ["a group's own copy, copied out", R.groupWeek.GET, { groupId: SPRING_GROUP, weekId: "w01" }, undefined, "", [...LEAD, "fern"]],
  ["a group's own copy, read", R.groupWeek.POST, { groupId: SPRING_GROUP, weekId: "w01" }, { markdown: syntheticGuideMarkdown() }, "", LEAD],
  ["a group's own copy, saved", R.groupWeek.PUT, { groupId: SPRING_GROUP, weekId: "w01" }, { markdown: syntheticGuideMarkdown() }, "", LEAD],
];

describe("3. every route the pages send, on the intake's run", () => {
  for (const [label, handler, params, body, query, through] of ROUTES) {
    test(`${label} (${handler.name}): through for ${through.join(", ")}; refused for everybody else, who changes nothing`, async () => {
      for (const [who, what] of PERSONAS) {
        w.reset(intakeSeed());
        world.db.poke("users/nadia", { admissionsReviewer: true });
        const sent = label === "the week's settings" && through.includes(who) ? { ...body, base: settingsBase() } : body;
        const before = everything();
        const answer = await ask(who, handler, params, { body: sent, query });
        if (through.includes(who)) {
          assert.ok(![401, 403, 599].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
        } else {
          assert.equal(answer.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
        }
      }
      assert.equal(world.mail.length, 0, "nothing is emailed by asking");
    });
  }

  test("a view-as session is refused every write first, and nothing is written", async () => {
    const before = everything();
    for (const [label, handler, params, body, query] of ROUTES) {
      if (handler.name === "GET") continue;
      const answer = await ask("zach", handler, params, { body, query, viewAs: true });
      assert.equal(answer.status, 403, `${label} (${handler.name})`);
    }
    assert.equal(everything(), before);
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

    // The page says so, for the lead.
    const page = await draw("tess", WeekPage, at("w01"));
    assert.ok(page.text.includes("Week 1 · How sure are you, in Spring?"));
    assert.ok(page.text.includes("Ready: everyone holding a place can open week 1."));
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
