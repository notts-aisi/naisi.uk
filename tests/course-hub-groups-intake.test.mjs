/**
 * AN INTAKE'S GROUPS, RUN THROUGH THE COURSE HUB: a programme's own address,
 * All groups with Add a group, the Facilitators view, a group's page, its
 * register and its report, a group's week and one question across it, for an
 * intake of a term whose courses each take their own applications, and the
 * routes those pages send, asked on the run the intake names.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the Weeks tab's (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI
 * Strategy programme names its run, Claudia leads it, after decision day)
 * with Spring 2027 beside it (`termDoc` in `tests/lib/perCourseTermWorld.mjs`):
 * the AGI Strategy intake names the AGI course's Spring run, Tess leads it and
 * Lloyd reviews it, and the term's other intake is Nadia's, on a course and
 * run of its own. On the Spring run there is one group, which Fern
 * facilitates and Mo is placed in, and Ines holds a place on the intake (the
 * row an accepted offer writes on the run) and is in no group yet.
 *
 * Held:
 *
 *  1. The pages open for an admin and the intake's lead, through the hub's
 *     loader for a term of either kind; the intake's reviewer is told the tab
 *     is the lead's; the lead of the term's other intake and the lead of an
 *     Autumn programme are shown there is no programme here; everybody else
 *     is sent away by the admissions pages' gate. A programme's own address
 *     forwards an intake's reviewer to Review.
 *  2. Add a group: drawn on All groups for an intake as soon as its run is
 *     there, Times' own dialog, and served by the route for the intake's lead
 *     and an admin alone. A combined form keeps its rule: the link to Times'
 *     Add a group once decisions have gone out, and none before.
 *  3. What still waits for who is on an intake stays shut: Times, Publish,
 *     asking somebody to facilitate, and a group's day changed from Times.
 *  4. Every route the opened pages send, on the intake's run, as every kind
 *     of reader: exactly the people the same route lets through on an Autumn
 *     programme's run, everybody else refused before anything is written, and
 *     a view-as session refused every write first.
 *  5. End to end: the intake's lead adds a group, places Ines in it from To
 *     place through the run's own route, and the writes land on the intake's
 *     run alone.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE_TWO, INTAKE, INTAKE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { AGI, COURSE, NOW, PROGRAMME_PATH, ROUND, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__groupsIntake");
const { world, draw, tabsPage, call, courseRoute, formRoute, loadTs } = w;

const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const page = async (...parts) => (await loadTs(join(HUB, ...parts))).default;

const AddressPage = await page("page.tsx");
const AllGroupsPage = await tabsPage("groups", "sessions", "page.tsx");
const FacilitatorsPage = await tabsPage("groups", "facilitators", "page.tsx");
const TimesPage = await tabsPage("groups", "times", "page.tsx");
const PublishPage = await tabsPage("groups", "publish", "page.tsx");
const GroupPage = await page("groups", "[groupId]", "page.tsx");
const RegisterPage = await page("groups", "[groupId]", "register", "page.tsx");
const ReportPage = await page("groups", "[groupId]", "report", "page.tsx");
const WeekPage = await page("week", "page.tsx");
const QuestionPage = await page("question", "page.tsx");
const { loadPeopleInGroups } = await loadTs(join("lib", "applications", "handover", "peopleInGroups.ts"));

const H = {
  add: await formRoute("programmes", "[programmeId]", "groups"),
  time: await formRoute("programmes", "[programmeId]", "groups", "[groupId]", "time"),
  room: await formRoute("programmes", "[programmeId]", "groups", "[groupId]", "room"),
  places: await formRoute("programmes", "[programmeId]", "groups", "[groupId]", "places"),
  name: await formRoute("programmes", "[programmeId]", "groups", "[groupId]", "name"),
  campus: await formRoute("programmes", "[programmeId]", "groups", "[groupId]", "campus"),
  goOut: await formRoute("programmes", "[programmeId]", "groups-go-out"),
  ask: await formRoute("programmes", "[programmeId]", "facilitators", "ask"),
  askTest: await formRoute("programmes", "[programmeId]", "facilitators", "ask", "test"),
  remind: await formRoute("programmes", "[programmeId]", "facilitators", "remind"),
  caseDraft: await formRoute("programmes", "[programmeId]", "facilitators", "case", "draft"),
  training: await formRoute("programmes", "[programmeId]", "facilitators", "training"),
};
const C = {
  asking: await courseRoute("runs", "[runId]", "facilitators", "asking"),
  candidates: await courseRoute("runs", "[runId]", "facilitators"),
  facilitators: await courseRoute("groups", "[groupId]", "facilitators"),
  link: await courseRoute("groups", "[groupId]", "meeting-link"),
  regular: await courseRoute("groups", "[groupId]", "session", "regular"),
  archive: await courseRoute("groups", "[groupId]", "archive"),
  attendance: await courseRoute("groups", "[groupId]", "attendance"),
  allocation: await courseRoute("runs", "[runId]", "allocation"),
  allocate: await courseRoute("runs", "[runId]", "allocate"),
};

const SPRING = RUN.agiSpring;
/** The Spring run's one group: Tuesdays at 6pm, Fern facilitating, Mo placed in it. */
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
/** A second Spring group with nobody in it, for the rows that archive one. */
const SPRING_SPARE = "agi-spring-2027-spare__grp00010";
const INTAKE_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;
const HUB_PARAMS = { roundId: TERM, programmeId: INTAKE };
const groupParams = (groupId = SPRING_GROUP) => ({ roundId: TERM, programmeId: INTAKE, groupId });
/** Ines's place on the intake's run, as a sent acceptance writes it. */
const INES_ROW = `courseApplications/${SPRING}__ines`;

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
    capacity: 10,
    memberCount: 1,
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
  seed[`courseApplications/${SPRING}__mo`] = {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "mo",
    displayName: "Mo Lindgren",
    status: "accepted",
    fromForm: { roundId: TERM, programmeId: INTAKE },
    createdAt: NOW,
    updatedAt: NOW,
  };
  seed[INES_ROW] = {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "ines",
    displayName: "Ines Carvalho",
    status: "accepted",
    fromForm: { roundId: TERM, programmeId: INTAKE },
    createdAt: NOW,
    updatedAt: NOW,
  };
  return seed;
}

function fresh(over = {}) {
  mock.timers.setTime(NOW.getTime());
  w.reset({ ...intakeSeed(), ...over });
  // Nadia is named on the term, so the admissions pages' gate admits her as it does the other leads.
  world.db.poke("users/nadia", { admissionsReviewer: true });
}

beforeEach(fresh);

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
/** Every document that is not the intake's run or one of its groups, places or rows: what a write for the intake must leave alone. */
const beyondSpring = () =>
  JSON.stringify(
    world.db
      .paths()
      .filter((path) => {
        if (path === `courseRuns/${SPRING}` || path.startsWith(`courseRuns/${SPRING}/`)) return false;
        if (path.startsWith(`courseEnrolments/${SPRING}__`) || path.startsWith(`courseApplications/${SPRING}__`)) return false;
        if (path.startsWith("courseGroups/")) return world.db.read(path)?.runId !== SPRING;
        // The run's own log and its groups' history, keyed by the run.
        if (path.startsWith("courseAudit/")) return world.db.read(path)?.runId !== SPRING;
        return true;
      })
      .sort()
      .map((path) => [path, world.db.read(path)]),
  );
/** One request to a hub route, as `who`. */
const hub = (who, handler, params, { body, viewAs = false } = {}) => call(who, handler, params, { body, viewAs });
/** One request to a course route, as `who`. */
const course = (who, handler, params, { body, query = "", viewAs = false } = {}) => call(who, handler, params, { body, course: true, query, viewAs });

// ---------------------------------------------------------------------------
// 1. The pages
// ---------------------------------------------------------------------------

/** Every page this step opens, with what it draws for the intake's lead and an admin. */
const GROUPS_REFUSAL = /Only the programme’s lead and admins can open Groups/;
const PAGES = [
  {
    name: "All groups",
    Page: AllGroupsPage,
    params: HUB_PARAMS,
    says: () => ["When groups go out", "Add a group", "Spring Tuesdays", "Tuesdays, 6pm to 8pm", "Fern Adler", "1 of 10"],
    refusal: GROUPS_REFUSAL,
  },
  // The view's model is read in the browser, from the run's asking route (section 3 and 4 below).
  { name: "Facilitators", Page: FacilitatorsPage, params: HUB_PARAMS, says: () => ["Reading the groups…"], refusal: GROUPS_REFUSAL },
  {
    name: "a group's page",
    Page: GroupPage,
    params: groupParams(),
    says: () => ["Spring Tuesdays", "Facilitator: Fern Adler", "Take the register", "Week 1 Tue 9 Feb", "Mo Lindgren"],
    refusal: GROUPS_REFUSAL,
  },
  { name: "the group's register", Page: RegisterPage, params: groupParams(), says: () => ["Spring Tuesdays’s register"], refusal: GROUPS_REFUSAL },
  {
    // A report is its writer's: a facilitator of the group, or whoever took a session in a facilitator's
    // place. Tess facilitates the group here, so her report opens; an admin who does neither is told by the
    // report's own gate that the group is not here, past the hub's gate, as on an Autumn programme.
    name: "the group's report",
    Page: ReportPage,
    params: groupParams(),
    search: { session: "w01" },
    prepare: () => world.db.poke(`courseGroups/${SPRING_GROUP}`, { facilitatorUids: ["fern", "tess"] }),
    says: (who) => (who === "tess" ? ["Session report", "Week 1’s report opens when the session starts, Tue 9 Feb at 6pm."] : ["That group isn’t here"]),
    refusal: GROUPS_REFUSAL,
  },
  {
    name: "a group's week",
    Page: WeekPage,
    params: HUB_PARAMS,
    search: { group: SPRING_GROUP },
    says: () => ["Spring Tuesdays’s week"],
    refusal: /Only the programme’s lead and admins can open Attendance/,
  },
  {
    name: "one question across a group",
    Page: QuestionPage,
    params: HUB_PARAMS,
    search: { group: SPRING_GROUP },
    says: () => ["AGI Strategy · Spring Tuesdays", "One question, the whole group"],
    refusal: /Only the programme’s lead and admins can open Coursework/,
  },
];

describe("1. the groups pages, for an intake", () => {
  for (const spec of PAGES) {
    test(`${spec.name}: the intake's lead and an admin are drawn the intake's own, and nothing is written`, async () => {
      spec.prepare?.();
      const before = everything();
      for (const who of ["tess", "zach"]) {
        const drawn = await draw(who, spec.Page, spec.params, { searchParams: spec.search ?? {} });
        assert.equal(drawn.to, null, `${who}: sent to ${drawn.to}`);
        assert.ok(!/There is no programme here/.test(drawn.text), `${who}: said there is no programme here`);
        for (const said of spec.says(who)) assert.ok(drawn.text.includes(said), `${who}: missing ${JSON.stringify(said)}\n${drawn.text}`);
        // Nothing on the page names Autumn's group, and nothing leads into Autumn's programme.
        assert.ok(!drawn.html.includes(PROGRAMME_PATH), `${who}: a link into Autumn's programme`);
      }
      assert.equal(everything(), before, "drawing the page writes nothing");
    });

    test(`${spec.name}: everybody else is answered as on an Autumn programme, and nothing is written`, async () => {
      spec.prepare?.();
      const before = everything();
      for (const [who, what] of PERSONAS) {
        if (who === "zach" || who === "tess") continue;
        const drawn = await draw(who, spec.Page, spec.params, { searchParams: spec.search ?? {} });
        if (who === "lloyd") {
          assert.match(drawn.text, spec.refusal, what);
        } else if (who === "nadia" || who === "claudia") {
          assert.match(drawn.text, /There is no programme here/, what);
          assert.ok(!drawn.text.includes("Spring Tuesdays"), `${what}: something of the intake's group was drawn`);
        } else {
          assert.equal(drawn.to, "/dashboard", what);
        }
      }
      assert.equal(everything(), before);
    });
  }

  test("a programme's own address forwards an intake's admin and lead to Overview and its reviewer to Review; Autumn's as before", async () => {
    for (const who of ["zach", "tess"]) {
      assert.equal((await draw(who, AddressPage, HUB_PARAMS)).to, `${INTAKE_PATH}/overview`, who);
    }
    assert.equal((await draw("lloyd", AddressPage, HUB_PARAMS)).to, `${INTAKE_PATH}/review`, "the intake's reviewer");
    for (const who of ["nadia", "claudia"]) {
      assert.match((await draw(who, AddressPage, HUB_PARAMS)).text, /There is no programme here/, who);
    }
    for (const [who] of PERSONAS.filter(([uid]) => !["zach", "tess", "lloyd", "nadia", "claudia"].includes(uid))) {
      assert.equal((await draw(who, AddressPage, HUB_PARAMS)).to, "/dashboard", String(who));
    }
    // Autumn: the lead to Overview, the reviewer to the applications they read.
    const autumn = { roundId: ROUND, programmeId: AGI };
    assert.equal((await draw("claudia", AddressPage, autumn)).to, `${PROGRAMME_PATH}/overview`);
    assert.equal((await draw("lloyd", AddressPage, autumn)).to, `${PROGRAMME_PATH}/applications`);
    assert.match((await draw("tess", AddressPage, { roundId: ROUND, programmeId: INTAKE })).text, /There is no programme here/);
  });

  test("the lead of the term's other intake opens her own intake's groups, and the intake's lead is shown no programme there", async () => {
    const other = { roundId: TERM, programmeId: INTAKE_TWO };
    const nadia = await draw("nadia", AllGroupsPage, other);
    assert.equal(nadia.to, null);
    assert.match(nadia.html, /<button[^>]*>.*?Add a group<\/button>/s, "Nadia's intake offers Add a group");
    assert.ok(!nadia.text.includes("Spring Tuesdays"), "Tess's group on Nadia's intake");
    assert.match((await draw("tess", AllGroupsPage, other)).text, /There is no programme here/);
    assert.equal((await hub("tess", H.add.POST, other, { body: NEW_GROUP })).status, 404);
  });

  test("a group of another run is not here on the intake's address, and the intake's group is not here on Autumn's", async () => {
    const autumnGroup = world.db.paths().find((path) => path.startsWith("courseGroups/") && world.db.read(path).runId === RUN.agi).split("/")[1];
    for (const Page of [GroupPage, RegisterPage, ReportPage]) {
      const drawn = await draw("tess", Page, groupParams(autumnGroup));
      assert.match(drawn.text, /^That group isn’t here It may have been archived, or it belongs to another programme\./, "Autumn's group on the intake's address");
      const autumn = await draw("claudia", Page, { roundId: ROUND, programmeId: AGI, groupId: SPRING_GROUP });
      assert.match(autumn.text, /^That group isn’t here/, "the intake's group on Autumn's address");
      assert.ok(!autumn.text.includes("Spring Tuesdays"));
    }
  });
});

describe("1b. sentences that were false for an intake", () => {
  test("the day groups go out: an intake's hint leaves out who says it and changing when free, Autumn's is word for word", async () => {
    const HINT_INTAKE = "The day everyone holding a place gets the email with their group, day and room. Leave it empty until you know.";
    const HINT_AUTUMN =
      "The day everyone holding a place gets the email with their group, day and room. Home, week 1 and their application say it. Until then they can change when they’re free. Leave it empty until you know.";
    const intake = await draw("tess", AllGroupsPage, HUB_PARAMS);
    assert.ok(intake.text.includes(HINT_INTAKE), intake.text);
    assert.ok(!intake.text.includes("Home, week 1 and their application say it"));
    const autumn = await draw("claudia", AllGroupsPage, { roundId: ROUND, programmeId: AGI });
    assert.ok(autumn.text.includes(HINT_AUTUMN), autumn.text);
  });

  test("one question across a group names the intake's lead as a reader of a facilitator's own work, as on a programme", async () => {
    fresh({
      [`courseRuns/${SPRING}/weeks/w01`]: syntheticWeekDoc({ weekNumber: 1, published: true }),
      [`courseExerciseResponses/${SPRING}__fern__w01__rp-1`]: {
        runId: SPRING,
        uid: "fern",
        weekId: "w01",
        weekNumber: 1,
        exerciseId: "rp-1",
        kind: "reflection",
        responseType: "text",
        text: "A base rate I had not looked up.",
        submittedAt: null,
        reviewStatus: "unreviewed",
        updatedAt: NOW,
      },
    });
    const at = { searchParams: { group: SPRING_GROUP, week: "1", first: "reflection" } };
    const admin = await draw("zach", QuestionPage, HUB_PARAMS, at);
    assert.ok(admin.text.includes("A base rate I had not looked up."), admin.text);
    assert.ok(admin.text.includes("Only Tess and admins read these. They’re never read out."), admin.text);
    assert.ok(!admin.text.includes("Only admins read these."), "an admin was told only admins read a facilitator's own work on an intake");
    const lead = await draw("tess", QuestionPage, HUB_PARAMS, at);
    assert.ok(lead.text.includes("Only you and admins read these. They’re never read out."), lead.text);
  });
});

// ---------------------------------------------------------------------------
// 2. Add a group
// ---------------------------------------------------------------------------

const NEW_GROUP = { name: "Spring Thursdays", weekday: 4, start: "18:00", minutes: 120, places: 10 };

describe("2. Add a group", () => {
  test("is drawn on All groups for an intake as soon as its run is there: Times' own button, not a link to Times", async () => {
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(who, AllGroupsPage, HUB_PARAMS);
      assert.match(drawn.html, /<button[^>]*>.*?Add a group<\/button>/s, `${who}: no Add a group button`);
      assert.ok(!drawn.html.includes(`${INTAKE_PATH}/groups/times?add=1`), `${who}: a link to Times, which does not open for an intake`);
      // The status line Times' dialog says its outcome on, empty until a press.
      assert.match(drawn.html, /role="status"/, who);
    }
    // A draft run, before anybody is accepted, is the run's own and is enough.
    world.db.poke(`courseRuns/${SPRING}`, { status: "draft" });
    assert.match((await draw("tess", AllGroupsPage, HUB_PARAMS)).html, /<button[^>]*>.*?Add a group<\/button>/s, "a draft run");
  });

  test("is served for the intake's lead and an admin: the group lands on the intake's run, emails nobody, and nothing of Autumn's changes", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      const autumn = beyondSpring();
      const answer = await hub(who, H.add.POST, HUB_PARAMS, { body: NEW_GROUP });
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      assert.equal(answer.body.message, "Spring Thursdays is added. It meets on Thursdays at 6pm.");
      const added = world.db.read(`courseGroups/${answer.body.groupId}`);
      assert.equal(added.runId, SPRING, who);
      assert.equal(added.courseId, COURSE.agi, who);
      assert.deepEqual([added.name, added.capacity, added.memberCount, added.facilitatorUids], ["Spring Thursdays", 10, 0, []]);
      assert.equal(beyondSpring(), autumn, `${who}: something outside the intake's run changed`);
      assert.equal(world.mail.length, 0, `${who}: adding a group emailed somebody`);
      // All groups lists it.
      assert.ok((await draw(who, AllGroupsPage, HUB_PARAMS)).text.includes("Spring Thursdays"), who);
    }
  });

  test("the dialog starts on what the run's own groups share: its next length and places", async () => {
    const drawn = await draw("tess", AllGroupsPage, HUB_PARAMS);
    const setup = findSetup(drawn.element);
    assert.ok(setup, "no setup handed to Add a group");
    assert.deepEqual(
      [setup.roundId, setup.programmeId, setup.counts, setup.groups, setup.counted, setup.places],
      [TERM, INTAKE, null, [], 120, 10],
    );
    assert.ok(setup.lengths.includes(120));
  });

  test("a combined form keeps its rule: the link to Times' Add a group once decisions have gone out, and none before", async () => {
    const autumn = { roundId: ROUND, programmeId: AGI };
    const sent = await draw("claudia", AllGroupsPage, autumn);
    assert.ok(sent.html.includes(`href="${PROGRAMME_PATH}/groups/times?add=1"`), "Autumn after decision day: the link to Times");
    assert.ok(!/<button[^>]*>.*?Add a group<\/button>/s.test(sent.html), "Autumn draws Times' dialog on All groups");
    assert.equal(findSetup(sent.element), null);
    const form = world.db.read(`admissionRounds/${ROUND}`);
    world.db.poke(`admissionRounds/${ROUND}`, { ...form, decisionsSentAt: null });
    const before = await draw("claudia", AllGroupsPage, autumn);
    assert.ok(!before.text.includes("Add a group"), "Autumn before decision day offers Add a group");
  });

  test("is refused for everybody else, who changes nothing, and a view-as session first", async () => {
    for (const [who, what] of PERSONAS) {
      if (who === "zach" || who === "tess") continue;
      fresh();
      const before = everything();
      const answer = await hub(who, H.add.POST, HUB_PARAMS, { body: NEW_GROUP });
      const expected = who === null ? 401 : who === "lloyd" ? 403 : 404;
      assert.equal(answer.status, expected, `${what}: ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refusal wrote something`);
    }
    const before = everything();
    assert.equal((await hub("zach", H.add.POST, HUB_PARAMS, { body: NEW_GROUP, viewAs: true })).status, 403);
    assert.equal(everything(), before);
    // Autumn's lead adds no group to the intake, nor the intake's lead to Autumn.
    assert.equal((await hub("claudia", H.add.POST, HUB_PARAMS, { body: NEW_GROUP })).status, 404);
    assert.equal((await hub("tess", H.add.POST, { roundId: ROUND, programmeId: AGI }, { body: NEW_GROUP })).status, 404);
    assert.equal(everything(), before);
  });

  test("the board's view says which kind of term it is, so an intake's empty board points to All groups", async () => {
    const intake = await loadPeopleInGroups(world.db, w.sessionFor("tess"), TERM, INTAKE);
    assert.equal(intake.status, "ok");
    assert.equal(intake.view.perCourse, true);
    const autumn = await loadPeopleInGroups(world.db, w.sessionFor("claudia"), ROUND, AGI);
    assert.equal(autumn.view.perCourse, false);
    const words = await loadTs(join("features", "applications", "groups", "peopleInGroupsWords.ts"));
    assert.equal(words.NO_GROUPS_INTAKE, "This run has no groups yet. Add them on All groups.");
    assert.equal(words.NO_GROUPS, "This run has no groups yet. Add them on the Times view.", "Autumn's words, unchanged");
  });
});

/** The setup handed to Times' controls on All groups, or null when none is. */
function findSetup(element) {
  let found = null;
  const walk = (node) => {
    if (found || !node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node.props?.links && "addHere" in node.props.links) {
      found = node.props.links.addHere ?? null;
      return;
    }
    walk(node.props?.children);
  };
  walk(element);
  return found;
}

// ---------------------------------------------------------------------------
// 3. What still waits for who is on an intake
// ---------------------------------------------------------------------------

describe("3. what needs who holds a place on an intake stays shut", () => {
  test("Times and Publish still say there is no programme here, an admin included", async () => {
    for (const who of ["zach", "tess"]) {
      for (const Page of [TimesPage, PublishPage]) {
        assert.match((await draw(who, Page, HUB_PARAMS)).text, /There is no programme here/, who);
      }
    }
  });

  test("asking somebody to facilitate, its test, a reminder, a case, the training and Times' day change answer as for no programme", async () => {
    const replyBy = { dateKey: "2027-01-20", time: "12:00" };
    const rows = [
      [H.ask.POST, HUB_PARAMS, { uid: "ines", groupId: SPRING_GROUP, seat: null, replyBy, emails: 1, case: null }],
      [H.askTest.POST, HUB_PARAMS, { uid: "ines", groupId: SPRING_GROUP, replyBy, case: null }],
      [H.remind.POST, HUB_PARAMS, { askId: "x", emails: 1 }],
      [H.caseDraft.POST, HUB_PARAMS, { uid: "ines" }],
      [H.training.PUT, HUB_PARAMS, { day: "2027-02-01", time: "18:00", room: "Room S1" }],
      [H.time.PUT, groupParams(), { weekday: 3, start: "18:00", from: { weekday: 2, start: "18:00" } }],
    ];
    const before = everything();
    for (const [handler, params, body] of rows) {
      for (const who of ["zach", "tess"]) {
        const answer = await hub(who, handler, params, { body });
        assert.ok([400, 404].includes(answer.status), `${handler.name} as ${who}: ${answer.status} ${JSON.stringify(answer.body)}`);
        assert.notEqual(answer.status, 200);
      }
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("the Facilitators view's model lists nobody to ask on an intake, and reads no case list for an admin", async () => {
    for (const who of ["tess", "zach"]) {
      const answer = await course(who, C.asking.GET, { runId: SPRING });
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      const model = answer.body;
      assert.deepEqual([model.roundId, model.programmeId, model.runId], [TERM, INTAKE, SPRING]);
      assert.deepEqual(model.groups.map((group) => [group.name, group.facilitators.map((each) => each.name)]), [["Spring Tuesdays", ["Fern Adler"]]]);
      assert.deepEqual([model.people, model.notOffered, model.columns, model.asksFacilitating, model.decisionsSent], [[], [], [], false, false]);
      assert.equal(model.viewer, who === "zach" ? "admin" : "lead");
      assert.ok(!JSON.stringify(model).includes("@"), "an address in the model");
    }
    // Autumn's lead and an admin read Autumn's as before.
    const autumn = await course("claudia", C.asking.GET, { runId: RUN.agi });
    assert.equal(autumn.status, 200);
    assert.equal(autumn.body.programmeId, AGI);
  });
});

// ---------------------------------------------------------------------------
// 4. Every route the opened pages send, on the intake's run
// ---------------------------------------------------------------------------

const LEAD = ["zach", "tess"];
/**
 * `through` is who the same route lets through on an Autumn programme's run:
 * an admin and the lead of the programme that names the run, and, where the
 * route says so, a facilitator of the group (its register and its link). `ok`
 * is what each of them is answered, the action done, every row seeded to reach
 * it (`needs`: a spare group with nobody in it, for archiving one).
 * `refused` is what everybody else is answered, where it is not 401 and 403.
 */
const ROUTES = [
  { label: "Add a group", handler: H.add.POST, params: HUB_PARAMS, body: () => NEW_GROUP, through: LEAD, ok: 200, refused: { lloyd: 403, default: 404 } },
  { label: "the group's room", handler: H.room.PUT, params: groupParams(), body: () => ({ room: "Room S2" }), through: LEAD, ok: 200, refused: { lloyd: 403, default: 404 } },
  { label: "the group's places", handler: H.places.PUT, params: groupParams(), body: () => ({ places: 12 }), through: LEAD, ok: 200, refused: { lloyd: 403, default: 404 } },
  { label: "the group's name", handler: H.name.PUT, params: groupParams(), body: () => ({ name: "Spring Tuesday evenings" }), through: LEAD, ok: 200, refused: { lloyd: 403, default: 404 } },
  { label: "the group's campus", handler: H.campus.PUT, params: groupParams(), body: () => ({ campus: "jubilee" }), through: LEAD, ok: 200, refused: { lloyd: 403, default: 404 } },
  { label: "when groups go out", handler: H.goOut.PUT, params: HUB_PARAMS, body: () => ({ on: "2027-02-01" }), through: LEAD, ok: 200, refused: { lloyd: 403, default: 404 } },
  { label: "the Facilitators view", handler: C.asking.GET, params: { runId: SPRING }, course: true, through: LEAD, ok: 200, refused: { lloyd: 403, default: 404 } },
  { label: "who could facilitate", handler: C.candidates.GET, params: { runId: SPRING }, course: true, through: LEAD, ok: 200 },
  { label: "a group's facilitators, by hand", handler: C.facilitators.POST, params: { groupId: SPRING_GROUP }, course: true, body: () => ({ uids: ["fern", "nico"] }), through: LEAD, ok: 200 },
  {
    label: "the group's link",
    handler: C.link.POST,
    params: { groupId: SPRING_GROUP },
    course: true,
    body: () => ({ sessionKey: "w01", url: "https://meet.example/spring-tuesdays", everyWeek: true }),
    through: [...LEAD, "fern"],
    ok: 200,
  },
  {
    label: "a new regular time, previewed",
    handler: C.regular.POST,
    params: { groupId: SPRING_GROUP },
    course: true,
    body: () => ({ fromWeek: 2, weekday: 3, time: "18:00", length: 120, room: "Room S1", preview: true }),
    through: LEAD,
    ok: 200,
  },
  { label: "the archive question", handler: C.archive.GET, params: { groupId: SPRING_GROUP }, course: true, through: LEAD, ok: 200 },
  { label: "archiving an empty group", handler: C.archive.PATCH, params: { groupId: SPRING_SPARE }, course: true, needs: "spare", body: () => ({ archived: true }), through: LEAD, ok: 200 },
  { label: "the group's attendance", handler: C.attendance.GET, params: { groupId: SPRING_GROUP }, course: true, through: [...LEAD, "fern"], ok: 200 },
  { label: "the run's board", handler: C.allocation.GET, params: { runId: SPRING }, course: true, through: LEAD, ok: 200 },
  {
    label: "placing somebody in a group",
    handler: C.allocate.POST,
    params: { runId: SPRING },
    course: true,
    body: () => ({ placements: [{ uid: "ines", groupId: SPRING_GROUP }] }),
    through: LEAD,
    ok: 200,
  },
];

/** A second Spring group with nobody in it. */
const spareGroup = () =>
  groupDoc({
    runId: SPRING,
    name: "Spring spare",
    facilitatorUids: [],
    capacity: 10,
    memberCount: 0,
    session: { weekday: 4, startTimeLocal: "18:00", durationMinutes: 120, location: "", meetingUrl: null, notes: "" },
  });

function prepared(row) {
  fresh(row.needs === "spare" ? { [`courseGroups/${SPRING_SPARE}`]: spareGroup() } : {});
  world.mail.length = 0;
  return row.body ? row.body() : undefined;
}

const ask = (row, who, options = {}) =>
  row.course ? course(who, row.handler, row.params, { body: options.body, viewAs: options.viewAs }) : hub(who, row.handler, row.params, { body: options.body, viewAs: options.viewAs });

describe("4. every route the pages send, on the intake's run", () => {
  for (const row of ROUTES) {
    test(`${row.label} (${row.handler.name}): done for ${row.through.join(", ")}; refused for everybody else, who changes nothing`, async () => {
      for (const [who, what] of PERSONAS) {
        const body = prepared(row);
        const before = everything();
        const answer = await ask(row, who, { body });
        if (row.through.includes(who)) {
          assert.equal(answer.status, row.ok, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(world.mail.length, 0, `${what}: emailed somebody`);
        } else {
          const expected = who === null ? 401 : (row.refused?.[who] ?? row.refused?.default ?? 403);
          assert.equal(answer.status, expected, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
          assert.equal(world.mail.length, 0, `${what}: a refusal emailed somebody`);
        }
      }
    });
  }

  test("a view-as session is refused every write first, and nothing is written", async () => {
    for (const row of ROUTES) {
      if (row.handler.name === "GET") continue;
      const body = prepared(row);
      const before = everything();
      const answer = await ask(row, "zach", { body, viewAs: true });
      assert.equal(answer.status, 403, `${row.label} (${row.handler.name})`);
      assert.equal(everything(), before, row.label);
      assert.equal(world.mail.length, 0, row.label);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. End to end
// ---------------------------------------------------------------------------

describe("5. the intake's lead adds a group and places somebody in it", () => {
  test("Ines goes from To place into the new group through the run's own route, and only the intake's run changes", async () => {
    const autumn = beyondSpring();
    const added = await hub("tess", H.add.POST, HUB_PARAMS, { body: NEW_GROUP });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    const groupId = added.body.groupId;

    // Before: Ines holds a place on the run and sits in no group.
    const board = await course("tess", C.allocation.GET, { runId: SPRING });
    assert.equal(board.status, 200, JSON.stringify(board.body));
    assert.match(JSON.stringify(board.body), /"uid":"ines"/, "Ines is not on the board");
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__ines`)?.groupId ?? null, null);

    const placed = await course("tess", C.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "ines", groupId }] } });
    assert.equal(placed.status, 200, JSON.stringify(placed.body));
    assert.equal(placed.body.placed, 1, JSON.stringify(placed.body));

    const seat = world.db.read(`courseEnrolments/${SPRING}__ines`);
    assert.equal(seat.runId, SPRING);
    assert.equal(seat.groupId, groupId);
    assert.equal(seat.status, "active");
    assert.equal(world.db.read(`courseGroups/${groupId}`).memberCount, 1);
    assert.equal(beyondSpring(), autumn, "something outside the intake's run changed");
    assert.equal(world.mail.length, 0, "placing somebody emailed them: only Publish tells people their group");

    // The new group's page names Ines among its people.
    const drawn = await draw("tess", GroupPage, groupParams(groupId));
    assert.ok(drawn.text.includes("Spring Thursdays"));
    assert.ok(drawn.text.includes("Spring Thursdays’s people for week 1 Person This session Ines Coming"), drawn.text);
  });

  test("an admin places Ines as well, and Autumn's lead cannot", async () => {
    assert.equal((await course("claudia", C.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "ines", groupId: SPRING_GROUP }] } })).status, 403);
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__ines`) ?? null, null);
    const placed = await course("zach", C.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "ines", groupId: SPRING_GROUP }] } });
    assert.equal(placed.status, 200, JSON.stringify(placed.body));
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__ines`).groupId, SPRING_GROUP);
  });
});

