/**
 * A COURSE OF A PER-COURSE TERM IS LISTED FOR SOMEBODY WITH A PLACE AND NO
 * GROUP YET exactly when its pages open to them: in the menu (its home, and
 * This week while it is under way), on My programmes (a card that opens its
 * home) and on Home (the programme's own Home, saying when their group will
 * be confirmed).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: the AGI Strategy intake of
 * Spring 2027 names the AGI course's Spring run, which starts Mon 8 Feb 2027;
 * Pia holds the run's accepted row and no group, Keira is placed in Spring
 * Tuesdays and not told, Mo is told their group, Fern facilitates it, Tess
 * leads the intake, Chloe is in a group of Autumn's run on the combined
 * form. Laid on here: the run under way with three taught weeks and its
 * planned day groups go out (Fri 5 Feb), and on the intake Ola, who said yes
 * to an offer, and Uma, offered a place and not answered. The clock is Mon 1
 * Feb 2027, noon.
 *
 * ## What this guards
 *
 *  1. THE LIST (`GET /api/courses/me`): a row of its own for each place the
 *     door opens (`membership: "place"`, no role, no group), the same keys as
 *     anybody's row, asked of the door's own rule (`placesWithNoGroupFor`);
 *     nothing for anybody the door is shut to, and nothing in a view-as
 *     session.
 *  2. THE MENU: the course's home, and This week once the run is under way.
 *  3. MY PROGRAMMES: the card opens the course's home, with no chip.
 *  4. HOME: the programme's own Home for it, with the course's sentence for
 *     when their group will be confirmed, and nothing asked about a session.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { INTAKE, SPRING, TERM, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { makeWeeksTabWorld, textOf } from "./lib/weeksTabWorld.mjs";

/** Mon 1 Feb 2027, noon in London: before the Spring run's first week and before groups go out. */
const NOW = new Date("2027-02-01T12:00:00Z");
/** Tue 16 Feb 2027, noon: the Spring run's week 2. */
const WEEK_TWO = new Date("2027-02-16T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const KEY = "__placeListed";
const H = `globalThis.${KEY}`;
// Home's browser hooks: each hands its component what a test set, and records what it was asked.
const w = await makeWeeksTabWorld(KEY, [
  ["@/features/courses/useMyRuns", `export function useMyRuns() { return ${H}.myRuns; }\nexport default useMyRuns;`],
  [
    "@/features/courses/useRunOverview",
    `export function useRunOverview(runId) { ${H}.asked.push(["overview", runId]); return { data: ${H}.overview, error: null, loading: false, reload() {} }; }\nexport default useRunOverview;`,
  ],
  [
    "@/features/courses/nextSession/useNextSessionAnswers",
    `export function useNextSessionAnswers(runId, enabled) { ${H}.asked.push(["next-session", runId, enabled]); return { answers: null, reload() {} }; }`,
  ],
  ["@/features/courses/useWeek", "export function useWeek() { return { status: 'loading', week: null, forked: false, error: null }; }\nexport default useWeek;"],
  ["@/features/courses/useGroupRoster", "export function useGroupRoster() { return null; }"],
  [
    "@/features/courses/weekly/useMaterialTicks",
    "export function useMaterialTicks() { return { isDone: () => false, canTick: false, loading: false, error: null, toggle: async () => true }; }",
  ],
  ["@/auth/AuthProvider", `export function useAuth() { return { user: { uid: ${H}.user?.uid ?? null }, loading: false }; }`],
  ["./useSyncTasks", "export const SyncTasksTrigger = () => null;\nexport function useSyncTasks() {}"],
  ["@/features/tasks/components/MyWorkSummary", "export default function MyWorkSummary() { return null; }"],
  ["@/features/courses/weekOne/OnItsWay", "export default function OnItsWay() { return null; }"],
  ["@/features/surveys/cards/SurveyCards", "export default function SurveyCards() { return null; }"],
]);
const { world, call, courseRoute, loadTs } = w;

const R = { me: await courseRoute("me"), overview: await courseRoute("runs", "[runId]", "overview") };
const { learningCoursesOf } = await loadTs(join("lib", "courses", "learningMenu.ts"));
const { learningSectionsOf } = await loadTs(join("layout", "appNav.ts"));
const { liveRunsOf } = await loadTs(join("features", "courses", "MyCoursesSummary.tsx"));
const { yourSessionLine } = await loadTs(join("lib", "courses", "placeNoGroup", "words.ts"));
const RunCard = (await loadTs(join("features", "courses", "RunCard.tsx"))).default;
const HomeMember = (await loadTs(join("app", "(app)", "dashboard", "HomeMember.tsx"))).default;

const appPath = (uid) => `intakeApplications/${TERM}__${INTAKE}__${uid}`;
const DAY = 24 * 60 * 60 * 1000;
const offer = { outcome: "accept", sentAt: new Date(NOW.getTime() - 10 * DAY), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: null };
const application = (uid, extra) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}@example.com`,
  displayName: uid,
  via: "form",
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: new Date(NOW.getTime() - 20 * DAY),
  afterDeadline: false,
  createdAt: new Date(NOW.getTime() - 20 * DAY),
  updatedAt: new Date(NOW.getTime() - 8 * DAY),
  ...extra,
});

function seed() {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = {
    ...s[`courseRuns/${SPRING}`],
    status: "running",
    groupsGoOutOn: "2027-02-05",
    weekPlan: [1, 2, 3].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
  };
  for (const n of [1, 2, 3]) s[`courseRuns/${SPRING}/weeks/w0${n}`] = { ...syntheticWeekDoc({ weekNumber: n }), title: `Spring week ${n}`, published: true };
  s["users/ola"] = account("ola", "Ola Berg");
  s["users/uma"] = account("uma", "Uma Reed");
  s[appPath("ola")] = application("ola", { result: offer, reply: { answer: "coming", at: new Date(NOW.getTime() - 8 * DAY), reason: "" } });
  s[appPath("uma")] = application("uma", { result: offer });
  w.reset(s);
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
  world.asked = [];
  world.overview = null;
  world.myRuns = { runs: [], loading: false, error: null };
});

/** The member area's list of runs, as `who`. */
async function runsOf(who, options = {}) {
  const answer = await call(who, R.me.GET, {}, { course: true, ...options });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return answer.body.runs;
}
const springRow = (runs) => runs.find((entry) => entry.runId === SPRING) ?? null;

/** Everybody with an accepted place on the intake and no group told. */
const HOLDERS = [
  ["pia", "the run's accepted row, no offer"],
  ["keira", "placed in Spring Tuesdays, not told"],
  ["ola", "said yes to an offer"],
];

// ---------------------------------------------------------------------------
// 1. The list
// ---------------------------------------------------------------------------

describe("1. the member area's list: a row of its own for each place the door opens", () => {
  test("each holder: the Spring run, as a place with no role and no group, with the keys of anybody's row", async () => {
    const mo = springRow(await runsOf("mo"));
    assert.deepEqual([mo.membership, mo.roles], ["enrolled", ["learner"]], "Mo, told their group");
    for (const [who, what] of HOLDERS) {
      const row = springRow(await runsOf(who));
      assert.ok(row, `${who} (${what}): the course is not listed`);
      assert.deepEqual(
        [row.membership, row.roles, row.groupName, row.pacedByGroup, row.archived],
        ["place", [], null, false, false],
        `${who} (${what})`,
      );
      // Nothing new travels: the same keys as Mo's row, and no group's name for Keira, who is placed and not told.
      assert.deepEqual(Object.keys(row).sort(), Object.keys(mo).sort(), who);
      assert.equal(row.totalWeeks, 3, who);
    }
  });

  test("nobody the door is shut to is listed a place: an offer not answered, told, facilitating, the lead, nobody, and Autumn's", async () => {
    for (const who of ["uma", "mo", "fern", "tess", "nobody", "chloe", "zach"]) {
      const runs = await runsOf(who);
      assert.deepEqual(runs.filter((entry) => entry.membership === "place"), [], who);
    }
  });

  test("in a view-as session no place is listed, as the door opens nothing there: the row reads as it did before", async () => {
    // Pia's accepted row came from no form, so without the place it is the run's own offer, as it always was.
    assert.equal(springRow(await runsOf("pia", { viewAs: true })).membership, "offered");
    assert.equal(springRow(await runsOf("ola", { viewAs: true })), null);
    assert.equal(springRow(await runsOf("pia")).membership, "place");
  });

  test("once Publish tells Keira their group, Keira's row is the run's own: enrolled, a learner, the group", async () => {
    world.db.poke(`courseEnrolments/${SPRING}__keira`, { allocatedEmailAt: new Date(NOW.getTime() - DAY) });
    const row = springRow(await runsOf("keira"));
    assert.deepEqual([row.membership, row.roles, row.groupName], ["enrolled", ["learner"], "Spring Tuesdays"]);
  });

  test("a run archived is listed for none of them", async () => {
    world.db.poke(`courseRuns/${SPRING}`, { archived: true });
    for (const [who] of HOLDERS) assert.notEqual(springRow(await runsOf(who))?.membership, "place", who);
  });
});

// ---------------------------------------------------------------------------
// 2. The menu
// ---------------------------------------------------------------------------

describe("2. the menu: the course's home, and This week while the run is under way", () => {
  test("before the run: a section named after the course with its home alone", async () => {
    const title = world.db.read(`courseRuns/${SPRING}`).courseTitle;
    const courses = learningCoursesOf(await runsOf("pia"));
    assert.deepEqual(courses, [{ runId: SPRING, title, week: null }]);
    const [section] = learningSectionsOf(courses);
    assert.deepEqual(
      section.entries.map((entry) => [entry.label, entry.href]),
      [["Course home", `/learn/${SPRING}`]],
    );
  });

  test("in the run's week 2: This week leads to week 2, by the run's own calendar", async () => {
    mock.timers.setTime(WEEK_TWO.getTime());
    const courses = learningCoursesOf(await runsOf("ola"));
    assert.equal(courses.length, 1);
    assert.equal(courses[0].week, 2);
    const [section] = learningSectionsOf(courses);
    assert.deepEqual(
      section.entries.map((entry) => [entry.label, entry.href]),
      [
        ["Course home", `/learn/${SPRING}`],
        ["This week", `/learn/${SPRING}/weeks/2`],
      ],
    );
  });

  test("nobody else gains a section", async () => {
    for (const who of ["uma", "tess", "nobody"]) assert.deepEqual(learningCoursesOf(await runsOf(who)), [], who);
  });
});

// ---------------------------------------------------------------------------
// 3. My programmes
// ---------------------------------------------------------------------------

describe("3. My programmes: the card opens the course's home, with no chip", () => {
  test("a link to the course's home, naming the course, and no role or offer said", async () => {
    const row = springRow(await runsOf("pia"));
    const html = renderToStaticMarkup(createElement(RunCard, { entry: row }));
    assert.ok(html.includes(`href="/learn/${SPRING}"`), html);
    const text = textOf(html);
    assert.ok(text.includes(row.courseTitle), text);
    for (const word of ["Learner", "Place offered", "Waitlisted", "Facilitator"]) assert.ok(!text.includes(word), `${word}: ${text}`);
  });
});

// ---------------------------------------------------------------------------
// 4. Home
// ---------------------------------------------------------------------------

describe("4. Home: the programme's own Home, saying when their group will be confirmed", () => {
  test("the place is a live course for Home", async () => {
    const runs = await runsOf("pia");
    assert.deepEqual(liveRunsOf(runs).map((entry) => [entry.runId, entry.membership]), [[SPRING, "place"]]);
  });

  test("drawn from the overview's own answer for them: the course's sentence, the way to the course, and no session asked", async () => {
    world.user = w.sessionOf("pia");
    world.myRuns = { runs: await runsOf("pia"), loading: false, error: null };
    const overview = await call("pia", R.overview.GET, { runId: SPRING }, { course: true });
    assert.equal(overview.status, 200);
    world.overview = overview.body;
    const line = yourSessionLine({ sent: null, groupsGoOutOn: "2027-02-05" }, "2027-02-01");
    assert.equal(overview.body.placeNoGroup.sessionLine, line);
    const html = renderToStaticMarkup(
      createElement(HomeMember, {
        given: "Pia",
        invite: null,
        termCard: null,
        comingUpRows: null,
        comingUpCards: null,
        applications: null,
        nothingYet: null,
        holdsNoPlace: false,
        beforeGroups: [],
        surveys: [],
        finishProfile: null,
      }),
    );
    const text = textOf(html);
    assert.ok(text.includes(line), text);
    assert.ok(html.includes(`href="/learn/${SPRING}"`), html);
    assert.ok(!text.includes("You’ll be placed in a group soon"), text);
    // Nothing of a group or a session, and the next session's answers never asked for.
    for (const word of ["Spring Tuesdays", "Spring Thursdays", "Fern", "Kai"]) assert.ok(!text.includes(word), `${word}: ${text}`);
    assert.deepEqual(world.asked.filter(([what]) => what === "next-session").map(([, runId, enabled]) => [runId, enabled]), [[SPRING, false]]);
  });

  test("in the course's last week, Home draws none of the last week's cards for somebody who has had no session", async () => {
    // Wed 24 Feb 2027, noon: week 3 of the run's three.
    mock.timers.setTime(new Date("2027-02-24T12:00:00Z").getTime());
    world.user = w.sessionOf("pia");
    const runs = await runsOf("pia");
    const row = runs.find((entry) => entry.runId === SPRING);
    assert.deepEqual([row?.membership, row?.currentWeek?.weekNumber, row?.totalWeeks], ["place", 3, 3]);
    world.myRuns = { runs, loading: false, error: null };
    world.overview = (await call("pia", R.overview.GET, { runId: SPRING }, { course: true })).body;
    const html = renderToStaticMarkup(
      createElement(HomeMember, {
        given: "Pia",
        invite: null,
        termCard: null,
        comingUpRows: null,
        comingUpCards: null,
        applications: null,
        nothingYet: null,
        holdsNoPlace: false,
        beforeGroups: [],
        surveys: [],
        finishProfile: null,
      }),
    );
    const text = textOf(html);
    assert.ok(text.includes(world.overview.placeNoGroup.sessionLine), text);
    for (const heading of ["After your last session", "After tonight", "After today"]) assert.ok(!text.includes(heading), `${heading}: ${text}`);
  });
});

// ---------------------------------------------------------------------------
// 5. What the list asks of the application system
// ---------------------------------------------------------------------------

describe("5. the list asks only the caller's own applications to an intake", () => {
  /** Every `where` and `doc` one read of the member area asks of `intakeApplications`, as `who`. */
  async function intakeAsksOf(who) {
    const asked = [];
    const collection = world.courseDb.collection;
    world.courseDb.collection = (path) => {
      const ref = collection(path);
      if (path !== "intakeApplications") return ref;
      return new Proxy(ref, {
        get(target, prop) {
          if (prop === "where") return (field, op, value) => (asked.push(["where", field, op, value]), target.where(field, op, value));
          if (prop === "doc") return (id) => (asked.push(["doc", id]), target.doc(id));
          const value = target[prop];
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    };
    try {
      await runsOf(who);
    } finally {
      world.courseDb.collection = collection;
    }
    return asked;
  }

  test("for every holder and for nobody, each ask is by the caller's own uid or of a document keyed on it", async () => {
    for (const who of ["pia", "keira", "ola", "uma", "nobody"]) {
      const asked = await intakeAsksOf(who);
      assert.ok(asked.length > 0, `${who}: nothing was asked`);
      for (const ask of asked) {
        const own =
          (ask[0] === "where" && ask[1] === "uid" && ask[2] === "==" && ask[3] === who) ||
          (ask[0] === "doc" && ask[1] === `${TERM}__${INTAKE}__${who}`);
        assert.ok(own, `${who}: asked ${JSON.stringify(ask)}`);
      }
    }
    // A holder's own application is read by its address, as the door reads it.
    assert.ok((await intakeAsksOf("ola")).some(([kind, id]) => kind === "doc" && id === `${TERM}__${INTAKE}__ola`));
  });

  test("a row that is not accepted holds no place by itself, so it reads no term; an accepted one does", async () => {
    const termsRead = async (who) => {
      let read = 0;
      const collection = world.courseDb.collection;
      world.courseDb.collection = (path) => {
        if (path === "admissionRounds") read += 1;
        return collection(path);
      };
      try {
        await runsOf(who);
      } finally {
        world.courseDb.collection = collection;
      }
      return read;
    };
    // (A waitlisted row is an offer, which the list reads for its own reasons, so it is left out here.)
    for (const status of ["rejected", "pending"]) {
      world.db.seed(`courseApplications/${SPRING}__nobody`, { runId: SPRING, uid: "nobody", status });
      assert.equal(await termsRead("nobody"), 0, status);
    }
    world.db.seed(`courseApplications/${SPRING}__nobody`, { runId: SPRING, uid: "nobody", status: "accepted" });
    assert.ok((await termsRead("nobody")) > 0, "an accepted row asks the door");
  });
});
