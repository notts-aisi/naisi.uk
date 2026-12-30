/**
 * SAVING A WEEK FROM THE WEEK EDITOR, ON AN INTAKE'S RUN: who may, asked as
 * every kind of reader of a term whose courses each take their own
 * applications, beside Autumn's programme on its combined form.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is the Weeks tab's (`tests/lib/weeksTabWorld.mjs`: Autumn's AGI
 * Strategy programme names its run, Claudia leads it, its week 3 is written
 * as blocks) with Spring 2027 beside it (`termDoc` in
 * `tests/lib/perCourseTermWorld.mjs`): the AGI Strategy intake names the AGI
 * course's Spring run, Tess leads it and Lloyd reviews it, and the term's
 * other intake is Nadia's. On the Spring run there is one group, which Fern
 * facilitates and Mo is placed in, and week 1 is written as blocks and not
 * published yet.
 *
 * Held: the intake's lead and an admin save the intake's week, and the Save
 * lands on the intake's run alone; everybody else is refused before anything
 * of the run is read, and nothing is written; a view-as session is refused
 * first; Autumn's lead saves Autumn's week and nobody else's. Everything else
 * the Save does is held in `tests/course-week-save.test.mjs`.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekSaveIntake");
const { world, call, courseRoute, loadTs } = w;
const { saveMarkOf } = await loadTs("lib/courses/weekEdit/saveWeek.ts");
const R = {
  save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save"),
  editor: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "editor"),
};

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const SPRING_W1 = `courseRuns/${SPRING}/weeks/w01`;
const AUTUMN_W3 = `courseRuns/${RUN.agi}/weeks/w03`;

/** Everybody refused, with what each is on Spring 2027. */
const REFUSED = [
  ["nadia", 403, "the lead of the term's other intake"],
  ["claudia", 403, "the lead of an Autumn programme, on another run of the same course"],
  ["lloyd", 403, "the intake's reviewer"],
  ["fern", 403, "a facilitator of a group on the intake's run"],
  ["mo", 403, "a member placed in that group"],
  ["yusuf", 403, "SU-recognised committee, named on nothing of Spring's"],
  ["nico", 403, "committee the Students' Union does not recognise, named on nothing"],
  ["drew", 403, "a course drafter"],
  ["nobody", 403, "a member on nothing"],
  [null, 401, "somebody signed out"],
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
  seed[SPRING_W1] = syntheticWeekDoc({ weekNumber: 1, published: false });
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(intakeSeed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const ask = (who, handler, params, { body, viewAs = false } = {}) => call(who, handler, params, { body, course: true, viewAs });
const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
/** Every document not under the intake's run: what a Save for the intake must leave alone. */
const beyondSpring = () =>
  JSON.stringify(
    world.db
      .paths()
      .filter((path) => !path.startsWith(`courseRuns/${SPRING}/`) && path !== `courseRuns/${SPRING}`)
      .sort()
      .map((path) => [path, world.db.read(path)]),
  );

/** The Save of a week with a new title, from the week as an admin's editor opened it: the mark of its title, summary and blocks. */
async function retitled(runId, weekId, title) {
  const view = await ask("zach", R.editor.GET, { runId, weekId });
  assert.equal(view.status, 200, JSON.stringify(view.body));
  const summary = world.db.read(`courseRuns/${runId}/weeks/${weekId}`)?.summary ?? "";
  return { mark: saveMarkOf({ title: view.body.title, summary, blocks: view.body.blocks }), title, summary, blocks: view.body.blocks };
}

describe("saving a week of an intake's run from the week editor", () => {
  test("the intake's lead and an admin save the intake's week, live at once, and nothing beyond the intake's run changes", async () => {
    const outside = beyondSpring();
    for (const [who, title] of [
      ["tess", "How sure are you, in Spring?"],
      ["zach", "How sure are you, this Spring?"],
    ]) {
      const saved = await ask(who, R.save.PUT, { runId: SPRING, weekId: "w01" }, { body: await retitled(SPRING, "w01", title) });
      assert.equal(saved.status, 200, `${who}: ${JSON.stringify(saved.body)}`);
      assert.equal(world.db.read(SPRING_W1).title, title, who);
      assert.equal(world.db.read(SPRING_W1).updatedByUid, who);
    }
    const kinds = world.db
      .paths()
      .filter((path) => path.startsWith(`${SPRING_W1}/history/`))
      .sort()
      .map((path) => [world.db.read(path).kind, world.db.read(path).byUid]);
    assert.deepEqual(kinds, [
      ["found", null],
      ["editor", "tess"],
      ["editor", "zach"],
    ]);
    assert.equal(world.db.read(SPRING_W1).published, false, "saving never publishes");
    assert.equal(beyondSpring(), outside);
    assert.equal(world.mail.length, 0, "nobody is emailed");
  });

  for (const [who, status, what] of REFUSED) {
    test(`${what}: refused, told nothing, and nothing is written`, async () => {
      const body = await retitled(SPRING, "w01", "Somebody else's title");
      const before = everything();
      const answer = await ask(who, R.save.PUT, { runId: SPRING, weekId: "w01" }, { body });
      assert.equal(answer.status, status, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body), ["error"]);
      assert.equal(everything(), before);
    });
  }

  test("a view-as session is refused first, the intake's lead's included", async () => {
    const body = await retitled(SPRING, "w01", "A title in a borrowed name");
    const before = everything();
    for (const who of ["zach", "tess"]) {
      const answer = await ask(who, R.save.PUT, { runId: SPRING, weekId: "w01" }, { body, viewAs: true });
      assert.equal(answer.status, 403, who);
    }
    assert.equal(everything(), before);
  });

  test("Autumn's lead saves Autumn's week as before, and the intake's lead is refused there", async () => {
    const body = await retitled(RUN.agi, "w03", "How sure are you, in Autumn?");
    const before = everything();
    const refused = await ask("tess", R.save.PUT, { runId: RUN.agi, weekId: "w03" }, { body });
    assert.equal(refused.status, 403);
    assert.equal(everything(), before);
    const saved = await ask("claudia", R.save.PUT, { runId: RUN.agi, weekId: "w03" }, { body });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(world.db.read(AUTUMN_W3).title, "How sure are you, in Autumn?");
  });
});

describe("what only a course an intake names holds: a word range with one end alone", () => {
  /** The week's one written answer, in the blocks a Save sends. */
  const writtenIn = (blocks) => blocks.flatMap((block) => (block.type === "part" ? block.blocks : [block])).find((block) => block.type === "writtenAnswer");

  test("the intake's Save takes it; Autumn's is refused in the words it always had, and nothing is written", async () => {
    const spring = await retitled(SPRING, "w01", "How sure are you, in Spring?");
    writtenIn(spring.blocks).words = { min: 250, max: null };
    const taken = await ask("tess", R.save.PUT, { runId: SPRING, weekId: "w01" }, { body: spring });
    assert.equal(taken.status, 200, JSON.stringify(taken.body));
    assert.deepEqual(writtenIn(world.db.read(SPRING_W1).blocks).words, { min: 250, max: null });

    const autumn = await retitled(RUN.agi, "w03", "How sure are you, in Autumn?");
    writtenIn(autumn.blocks).words = { min: null, max: 300 };
    const before = everything();
    const refused = await ask("claudia", R.save.PUT, { runId: RUN.agi, weekId: "w03" }, { body: autumn });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /^Part \d+’s written answer: a word range is two whole numbers, at least and at most, or none\.$/);
    assert.equal(everything(), before);
  });
});
