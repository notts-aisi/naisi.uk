/**
 * A PARTICIPANT'S FOUR CHOICES ON AN INTAKE'S COURSE, UNDERNEATH: going to
 * another group's session for a week at once (`POST
 * /api/courses/runs/[runId]/swap`), after an absence too; missing a week with
 * Can't make it, which nobody approves and which stores no reason; joining
 * online only where the course allows it; and the facts the session card is
 * handed (`src/lib/courses/fourChoices/`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: an intake of a per-course term
 * names the Spring run, with two groups (Tuesdays: Fern facilitates, Mo and
 * Gwen told; Thursdays: Kai facilitates, Paula and Lena told), both meeting
 * at 6pm; the Autumn run beside it is named by a combined form. Held as every
 * kind of reader the intake's suites use.
 */
import { after, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { INTAKE, PERSONAS, SPRING, TERM, THURSDAYS, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld, RUN } from "./lib/weeksTabWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";

/** Mon 8 Feb 2027, noon in London: the first day of the Spring run's first week. */
const MONDAY = new Date("2027-02-08T12:00:00Z");
/** Tue 9 Feb 2027, 7:30pm: during Spring Tuesdays' first session. */
const DURING_TUESDAY = new Date("2027-02-09T19:30:00Z");
/** Wed 10 Feb 2027, 10am: after Tuesdays' first session, before Thursdays'. */
const WEDNESDAY = new Date("2027-02-10T10:00:00Z");
/** Thu 11 Feb 2027, 7pm: during Spring Thursdays' first session. */
const DURING_THURSDAY = new Date("2027-02-11T19:00:00Z");

mock.timers.enable({ apis: ["Date"], now: MONDAY });

const FIRESTORE =
  FIELD_VALUE_STUB.replace(
    "export class Timestamp {}",
    "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }",
  ) + " export class FieldPath extends String { constructor(...segments) { super(segments.join('.')); } }";

const w = await makeWeeksTabWorld("__fourChoices", [["firebase-admin/firestore", FIRESTORE]]);
const { world, call, courseRoute, loadTs, sessionOf } = w;

const R = {
  swap: await courseRoute("runs", "[runId]", "swap"),
  cancel: await courseRoute("runs", "[runId]", "visit", "cancel"),
  register: await courseRoute("groups", "[groupId]", "attendance"),
  push: await courseRoute("groups", "[groupId]", "attendance", "push"),
  online: await courseRoute("groups", "[groupId]", "joining-online"),
  cantMakeIt: await courseRoute("groups", "[groupId]", "cant-make-it"),
  column: await courseRoute("groups", "[groupId]", "attendance", "column"),
  staffVisit: await loadTs(join("app", "api", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "people", "[uid]", "visit", "route.ts")),
};
const { SWAP_REFUSAL, ACCEPT_GROUP_FIRST, MEETS_IN_PERSON, FULL_THIS_WEEK, ALREADY_OVER } = await loadTs(join("lib", "courses", "fourChoices", "words.ts"));
const { fourChoicesFor } = await loadTs(join("lib", "courses", "fourChoices", "load.ts"));
const { joiningOnlineFor } = await loadTs(join("lib", "courses", "joiningOnline", "seat.ts"));
const { sessionTag, weekdayOf, cardWeekOf } = await loadTs(join("lib", "courses", "fourChoices", "model.ts"));
const { dueSessionOf } = await loadTs(join("lib", "courses", "dueAt", "rule.ts"));
const { rosterOf } = await loadTs(join("lib", "courses", "dueAt", "roster.ts"));
const { hostReadsWeekOf } = await loadTs(join("lib", "courses", "visit", "reading.ts"));
const { loadGroupPage } = await loadTs(join("lib", "courses", "groupPage", "load.ts"));
const { loadFacilitatorGroup } = await loadTs(join("lib", "courses", "facilitatorGroup.ts"));
const { loadGroupWeek } = await loadTs(join("lib", "courses", "facilitatorWeek", "readers.ts"));
const { normalizeCourseRun } = await loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseGroup } = await loadTs(join("lib", "firestore", "courseGroups.ts"));
const { normalizeCourseEnrolment } = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const { normalizeCourseAttendance, registerIsTaken } = await loadTs(join("lib", "firestore", "courseAttendance.ts"));
const { startedByFacilitator } = await loadTs(join("lib", "courses", "registerCover", "model.ts"));

const at = (when) => mock.timers.setTime(new Date(when).getTime());
async function settle() {
  for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
}
const ask = (who, handler, params, { body, viewAs = false } = {}) => call(who, handler, params, { body, course: true, viewAs });
const everything = () => w.everything();
const read = (path) => world.db.read(path);
const mailed = () => world.mail.map((message) => String(message.to).split("@")[0]);
const placePath = (uid, runId = SPRING) => `courseEnrolments/${runId}__${uid}`;
const registerPath = (groupId, week) => `courseAttendance/${SPRING}__${groupId}__w0${week}`;

/**
 * CHANGED ON PURPOSE: a register on an intake's course is taken one line at a
 * time, and the older save refuses to TAKE one there. A register this suite
 * takes through the older save is one taken that way before the register on
 * an intake's course existed: the suite says so first (`markedByUid`), and
 * the older save then goes on exactly as it always did.
 */
function takenTheOlderWayBefore(path, uid) {
  if (world.db.read(path)) world.db.poke(path, { markedByUid: uid });
  else world.db.seed(path, { markedByUid: uid });
}
/** Every document of one collection, as [id, data]. */
const listed = (collection) =>
  world.db
    .paths()
    .filter((path) => path.startsWith(`${collection}/`) && path.split("/").length === 2)
    .map((path) => [path.split("/")[1], read(path)]);

function seed() {
  const out = intakeHubSeed();
  out[`courseRuns/${SPRING}`] = { ...out[`courseRuns/${SPRING}`], status: "applications-open" };
  return out;
}

beforeEach(() => {
  at(MONDAY);
  w.reset(seed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
});
after(() => mock.timers.reset());

/** Fern marks Mo on Tuesdays' first register, during the session. */
async function fernMarksMo(status) {
  at(DURING_TUESDAY);
  takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "fern");
  const marked = await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status }] } });
  assert.equal(marked.status, 200, JSON.stringify(marked.body));
}

/** Fern takes Tuesdays' first register during the session with `marks`, and finishes it. */
async function fernFinishes(marks) {
  at(DURING_TUESDAY);
  takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "fern");
  const marked = await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks } });
  assert.equal(marked.status, 200, JSON.stringify(marked.body));
  const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
  assert.equal(finished.status, 200, JSON.stringify(finished.body));
  await settle();
  world.mail.length = 0;
}

/** The card's four choices for `who`, as the loader works them out from what is stored now. */
async function choicesOf(who, runId = SPRING) {
  const run = normalizeCourseRun(runId, read(`courseRuns/${runId}`));
  const groups = listed("courseGroups")
    .filter(([, data]) => data.runId === runId)
    .map(([id, data]) => normalizeCourseGroup(id, data));
  const placeData = read(placePath(who, runId));
  const enrolment = placeData ? normalizeCourseEnrolment(`${runId}__${who}`, placeData) : null;
  return fourChoicesFor(world.courseDb, { user: sessionOf(who), run, enrolment, groups, now: new Date(), online: null });
}

/** Kai facilitates Thursdays and holds a place in it, as Publish leaves a told one. */
function kaiHoldsAPlace() {
  world.db.seed(placePath("kai"), { ...read(placePath("paula")), uid: "kai" });
}

// ---------------------------------------------------------------------------
// 1. The swap, at once
// ---------------------------------------------------------------------------

describe("1. going to another group's session this week happens at once", () => {
  test("as every kind of reader: Mo's press writes the visit on Mo's own place and emails both groups' facilitators, never Mo; everybody else is refused, writing and sending nothing", async () => {
    const body = { weekNumber: 1, groupId: THURSDAYS };
    for (const [who, what] of PERSONAS.filter(([uid]) => uid !== "mo")) {
      const before = everything();
      const answer = await ask(who, R.swap.POST, { runId: SPRING }, { body });
      await settle();
      assert.equal(answer.status, who === null ? 401 : 404, `${what}: ${JSON.stringify(answer.body)}`);
      if (who !== null) assert.equal(answer.body.error, SWAP_REFUSAL.nothing, what);
      assert.equal(everything(), before, `${what}: a refused swap wrote something`);
      assert.deepEqual(world.mail, [], what);
    }
    // A view-as session is refused first, before anything is read.
    assert.equal((await ask("mo", R.swap.POST, { runId: SPRING }, { body, viewAs: true })).status, 403);
    const answer = await ask("mo", R.swap.POST, { runId: SPRING }, { body });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    await settle();
    // CHANGED ON PURPOSE: the answer says whether every email of the swap went, so the page says who was told only when true.
    assert.deepEqual(Object.keys(answer.body).sort(), ["emailed", "ok", "visit"]);
    assert.equal(answer.body.emailed, true);
    assert.deepEqual([answer.body.visit.weekNumber, answer.body.visit.groupId], [1, THURSDAYS]);
    // Until the earlier of the two sessions starts: Mo's own, on Tuesday at 6pm.
    assert.equal(answer.body.visit.until, new Date("2027-02-09T18:00:00Z").toISOString());
    const visits = read(placePath("mo")).visits;
    assert.deepEqual(visits.map((visit) => [visit.weekNumber, visit.groupId, visit.arrangedByUid]), [[1, THURSDAYS, "mo"]]);
    assert.deepEqual(mailed().sort(), ["fern", "kai"], "both groups' facilitators, never the person who pressed");
    // The host's email on an intake's course: listed as visiting, and the home group's facilitators read the work.
    const toHost = JSON.stringify(world.mail.find((message) => String(message.to).startsWith("kai@")));
    assert.match(toHost, /Your register will list Mo as visiting\. Spring Tuesdays’s facilitators read Mo’s work for the week and give the feedback\./);
    assert.doesNotMatch(toHost, /you can read/);
    const toHome = JSON.stringify(world.mail.find((message) => String(message.to).startsWith("fern@")));
    assert.match(toHome, /you still give the feedback on Mo’s work/, "the home group's email is today's");
    // Nobody approved a swap: neither email says a visit was approved, and nothing is said in its place.
    assert.doesNotMatch(toHost, /approved/);
    assert.doesNotMatch(toHome, /approved/);
    assert.doesNotMatch(toHost, /This is an automated email/);
    // Who is due where follows it, through the one rule.
    const place = normalizeCourseEnrolment(`${SPRING}__mo`, read(placePath("mo")));
    assert.deepEqual(dueSessionOf(place, 1), { groupId: THURSDAYS, weekNumber: 1, how: "visiting" });
    const places = listed("courseEnrolments")
      .filter(([, data]) => data.runId === SPRING && data.status === "active")
      .map(([id, data]) => normalizeCourseEnrolment(id, data));
    assert.ok(rosterOf(places, { groupId: THURSDAYS, weekNumber: 1 }).due.some((row) => row.uid === "mo" && row.how === "visiting"));
    // A host's facilitators read nothing of a visitor's work on an intake's course.
    assert.equal(await hostReadsWeekOf(world.courseDb, sessionOf("kai"), SPRING, "mo", 1), false);
    // Going back is the person's own cancel, as for any visit.
    world.mail.length = 0;
    const back = await ask("mo", R.cancel.POST, { runId: SPRING }, { body: { weekNumber: 1 } });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(read(placePath("mo")).visits, undefined);
  });

  test("the body is the week and the group and nothing else: nobody can spell another person", async () => {
    const before = everything();
    for (const body of [null, {}, { weekNumber: 1 }, { groupId: THURSDAYS }, { weekNumber: 0, groupId: THURSDAYS }, { weekNumber: 1, groupId: THURSDAYS, uid: "paula" }]) {
      const answer = await ask("mo", R.swap.POST, { runId: SPRING }, { body });
      assert.equal(answer.status, 400, JSON.stringify(body));
    }
    assert.equal(everything(), before);
    // The route reads the place by the session's uid alone.
    const route = readFileSync(join(import.meta.dirname, "..", "src", "app", "api", "courses", "runs", "[runId]", "swap", "route.ts"), "utf8");
    assert.match(route, /uid: user\.uid, weekNumber: body\.weekNumber, groupId: body\.groupId/);
    assert.doesNotMatch(route, /body\.uid|body\.personUid|body\.subjectUid/);
  });

  test("refused, each in its own sentence: a second visit that week, their own group, a session that has started, a full one", async () => {
    const press = (body, who = "mo") => ask(who, R.swap.POST, { runId: SPRING }, { body });
    assert.deepEqual([(await press({ weekNumber: 1, groupId: TUESDAYS })).body.error], [SWAP_REFUSAL.ownGroup]);
    assert.equal((await press({ weekNumber: 1, groupId: THURSDAYS })).status, 200);
    const again = await press({ weekNumber: 1, groupId: THURSDAYS });
    assert.deepEqual([again.status, again.body.error], [409, SWAP_REFUSAL.alreadyGoing]);
    // Thursdays' session that week has started: Gwen cannot go to it.
    at(DURING_THURSDAY);
    const started = await press({ weekNumber: 1, groupId: THURSDAYS }, "gwen");
    assert.deepEqual([started.status, started.body.error], [409, SWAP_REFUSAL.started]);
    // A full session is refused to the person, where staff are only warned. Mo is due there, so it holds three.
    at(MONDAY);
    world.db.poke(`courseGroups/${THURSDAYS}`, { capacity: 3 });
    const before = everything();
    const full = await press({ weekNumber: 1, groupId: THURSDAYS }, "gwen");
    assert.deepEqual([full.status, full.body.error], [409, SWAP_REFUSAL.full]);
    assert.equal(everything(), before, "a refused swap writes nothing");
  });

  test("full is the size every other page uses: a group with no number of its own has the intake's, and of two people taking the last place at once one is refused", async () => {
    // Thursdays has no number of its own; the intake's people in a group is 3, and Paula and Lena are due: one place left.
    world.db.seed(`intakeSettings/${TERM}__${INTAKE}`, { termId: TERM, intakeId: INTAKE, peoplePerGroup: 3 });
    world.db.poke(`courseGroups/${THURSDAYS}`, { capacity: null });
    const card = (await choicesOf("gwen")).swap.sessions.find((each) => each.groupId === THURSDAYS);
    assert.deepEqual([card.placesLeft, card.tag, card.offered], [1, "1 place", true]);
    // Mo takes the last place between Gwen's press reading the places and writing: the press reads them again and refuses.
    world.db.beforeCommit = () =>
      world.db.poke(placePath("mo"), { visits: [{ weekNumber: 1, groupId: THURSDAYS, arrangedByUid: "mo", arrangedAt: new Date() }] });
    const answer = await ask("gwen", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS } });
    await settle();
    assert.deepEqual([answer.status, answer.body.error], [409, SWAP_REFUSAL.full]);
    assert.equal(read(placePath("gwen")).visits, undefined, "nothing written for Gwen");
    assert.deepEqual(world.mail, []);
    // And the card says so: full this week, nothing to press.
    const after = (await choicesOf("gwen")).swap.sessions.find((each) => each.groupId === THURSDAYS);
    assert.deepEqual([after.full, after.tag, after.offered], [true, FULL_THIS_WEEK, false]);
    // With the intake silent, 15: the group is far from full.
    world.db.poke(`intakeSettings/${TERM}__${INTAKE}`, { peoplePerGroup: null });
    assert.equal((await choicesOf("gwen")).swap.sessions.find((each) => each.groupId === THURSDAYS).placesLeft, 12);
  });

  test("a later week in advance, yes", async () => {
    const answer = await ask("gwen", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 2, groupId: THURSDAYS } });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(read(placePath("gwen")).visits.map((visit) => visit.weekNumber), [2]);
  });
});

describe("1b. a host group's facilitators see nothing of a visitor's work on an intake's course", () => {
  test("Mo swaps to Thursdays: Kai's page lists Mo as visiting by name alone, with no row of work and no way to Mo's week", async () => {
    // A published week 1 in blocks on the Spring run, ready for the people taking part, so the week's work is there to read.
    world.db.seed(`courseRuns/${SPRING}/weeks/w01`, syntheticWeekDoc({ weekNumber: 1, ready: true }));
    assert.equal((await ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS } })).status, 200);
    const run = normalizeCourseRun(SPRING, read(`courseRuns/${SPRING}`));
    const group = normalizeCourseGroup(THURSDAYS, read(`courseGroups/${THURSDAYS}`));
    // The People card's model, as Kai is shown it: Mo listed as visiting, nothing said of reading Mo's week.
    const model = await loadFacilitatorGroup(world.courseDb, run, group, { isAdmin: false, actor: sessionOf("kai") }, new Date());
    assert.equal(model.visitorWorkShown, false);
    const mo = model.visitors.find((each) => each.uid === "mo");
    assert.ok(mo, "Mo is listed as visiting");
    assert.doesNotMatch(mo.line, /You can read/);
    assert.match(mo.line, /week 1 only\. Fern gives the feedback\.$/);
    // This week's work: no row for Mo.
    const week = await loadGroupWeek(world.courseDb, { run, group, model, viewer: "facilitator", now: new Date() });
    assert.ok(week, "the week's work is there");
    assert.deepEqual(week.rows.map((row) => row.uid).sort(), ["lena", "paula"], "the group's own people have their rows");
    assert.ok(!week.rows.some((row) => row.uid === "mo" || row.visiting), "no visitor's row");
    // The group's own page, as the intake's lead sees it: Mo in the week's people as visiting, never on the week's work.
    const page = await loadGroupPage(world.courseDb, { run, group, viewer: "lead", viewerUid: "tess", now: new Date(), week: 1 });
    assert.equal(page.visitorWorkShown, false);
    const inWeek = page.weeks.find((each) => each.weekNumber === 1).people.find((person) => person.uid === "mo");
    assert.ok(inWeek?.visiting, "Mo is in the week's people as visiting");
    assert.doesNotMatch(inWeek.visiting.line, /You can read/);
    assert.ok(page.work, "the page's week's work is there");
    assert.deepEqual(page.work.rows.map((row) => row.uid).sort(), ["lena", "paula"], "the group's own people have their rows");
    assert.ok(!page.work.rows.some((row) => row.uid === "mo"), "Mo has no row on the week's work");
    // The pages draw the name plain where the work is not the group's to read.
    const facilitatorPage = readFileSync(join(import.meta.dirname, "..", "src", "app", "(app)", "learn", "[runId]", "group", "[groupId]", "page.tsx"), "utf8");
    assert.match(facilitatorPage, /readBase=\{model\.visitorWorkShown \? /);
    const groupPage = readFileSync(join(import.meta.dirname, "..", "src", "features", "courses", "groupPage", "GroupPage.tsx"), "utf8");
    assert.match(groupPage, /links\.coursework && view\.visitorWorkShown \? /);
    // The register still lists Mo at Thursdays' session, as visiting.
    const places = listed("courseEnrolments")
      .filter(([, data]) => data.runId === SPRING && data.status === "active")
      .map(([id, data]) => normalizeCourseEnrolment(id, data));
    assert.ok(rosterOf(places, { groupId: THURSDAYS, weekNumber: 1 }).due.some((row) => row.uid === "mo" && row.how === "visiting"));
  });
});

// ---------------------------------------------------------------------------
// 2. After an absence
// ---------------------------------------------------------------------------

describe("2. after an absence a person can still go to a later session that week; never once their own line says they came", () => {
  test("marked absent on Tuesday: on Wednesday Mo goes to Thursdays, and the week follows the later session", async () => {
    await fernMarksMo("absent");
    at(WEDNESDAY);
    const answer = await ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS } });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(answer.body.visit.until, null, "their own session has started, so there is no going back");
    const place = normalizeCourseEnrolment(`${SPRING}__mo`, read(placePath("mo")));
    assert.equal(dueSessionOf(place, 1).groupId, THURSDAYS);
  });

  test("marked in the room on Tuesday: refused, and nothing is written", async () => {
    await fernMarksMo("present");
    at(WEDNESDAY);
    const before = everything();
    const answer = await ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS } });
    assert.deepEqual([answer.status, answer.body.error], [409, SWAP_REFUSAL.came]);
    assert.equal(everything(), before);
  });

  test("the card says so once the register does: Tuesdays' register finished with no line for Mo, their own session missed, and the week's later session offered", async () => {
    await fernFinishes([{ uid: "gwen", status: "present" }]);
    at(WEDNESDAY);
    const view = await choicesOf("mo");
    assert.equal(view.weekNumber, 1);
    assert.deepEqual(view.afterAbsence, { words: "You missed Tuesday’s session." });
    assert.equal(view.miss.offered, false, "nothing to miss once it has started");
    const thursdays = view.swap.sessions.find((each) => each.groupId === THURSDAYS);
    assert.equal(thursdays.offered, true);
    assert.equal(view.swap.offered, true);
  });

  test("a finished register that marks them absent says so too", async () => {
    await fernFinishes([{ uid: "gwen", status: "present" }, { uid: "mo", status: "absent" }]);
    at(WEDNESDAY);
    assert.deepEqual((await choicesOf("mo")).afterAbsence, { words: "You missed Tuesday’s session." });
  });

  test("never before the register is finished: the day after, with no register taken, or one still a draft, the card says nothing of missing it and still offers the later session", async () => {
    at(WEDNESDAY);
    const untaken = await choicesOf("mo");
    assert.equal(untaken.weekNumber, 1);
    assert.equal(untaken.afterAbsence, null, "no register: the site has no absence for them");
    assert.equal(untaken.swap.sessions.find((each) => each.groupId === THURSDAYS).offered, true);
    // A draft: Fern marked Gwen and has not finished it.
    at(DURING_TUESDAY);
    takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "fern");
    assert.equal((await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "gwen", status: "present" }] } })).status, 200);
    at(WEDNESDAY);
    assert.equal((await choicesOf("mo")).afterAbsence, null, "a draft register says nothing yet");
  });

  test("never on a session its facilitators marked as not held, finished or not", async () => {
    const notHeld = { runId: SPRING, groupId: TUESDAYS, weekNumber: 1, occurrence: 1, records: {}, held: false, markedByUid: "fern" };
    world.db.seed(registerPath(TUESDAYS, 1), notHeld);
    at(WEDNESDAY);
    assert.equal((await choicesOf("mo")).afterAbsence, null);
    world.db.seed(registerPath(TUESDAYS, 1), { ...notHeld, pushedAt: new Date("2027-02-09T20:30:00Z"), pushedByUid: "fern" });
    assert.equal((await choicesOf("mo")).afterAbsence, null, "a finished register of a session that did not happen");
  });

  test("never when their line on the finished register says they came: in the room, late or left early, asked of that week", async () => {
    for (const status of ["present", "late", "left-early"]) {
      w.reset(seed());
      await fernFinishes([{ uid: "gwen", status: "present" }, { uid: "mo", status }]);
      at(WEDNESDAY);
      const run = normalizeCourseRun(SPRING, read(`courseRuns/${SPRING}`));
      const groups = listed("courseGroups").filter(([, data]) => data.runId === SPRING).map(([id, data]) => normalizeCourseGroup(id, data));
      const enrolment = normalizeCourseEnrolment(`${SPRING}__mo`, read(placePath("mo")));
      const week1 = await fourChoicesFor(world.courseDb, { user: sessionOf("mo"), run, enrolment, groups, now: new Date(), online: null, weekNumber: 1 });
      assert.equal(week1.weekNumber, 1, status);
      assert.equal(week1.afterAbsence, null, status);
      assert.equal((await choicesOf("mo")).afterAbsence, null, status);
    }
  });

  test("never to somebody who swapped ahead: Mo goes to Thursdays on Monday, and on Wednesday the card is the visit, with no word of a missed session", async () => {
    assert.equal((await ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS } })).status, 200);
    at(WEDNESDAY);
    const view = await choicesOf("mo");
    assert.equal(view.weekNumber, 1);
    assert.equal(view.visiting.groupId, THURSDAYS);
    assert.equal(view.afterAbsence, null, "due at Thursdays' session, not their own");
  });

  test("never while their own session is still running: during Tuesdays' session the card says nothing of missing it", async () => {
    at(DURING_TUESDAY);
    const view = await choicesOf("mo");
    assert.equal(view.weekNumber, 1);
    assert.equal(view.own.started, true);
    assert.equal(view.afterAbsence, null, "the session has not ended");
  });

  test("only when their line does not say they came: marked late on Tuesday, on Wednesday the card is next week's, with no word of a missed session", async () => {
    await fernMarksMo("late");
    at(WEDNESDAY);
    const view = await choicesOf("mo");
    assert.equal(view.weekNumber, 2);
    assert.equal(view.afterAbsence, null);
  });
});

// ---------------------------------------------------------------------------
// 3. Missing a week
// ---------------------------------------------------------------------------

describe("3. missing a week needs nobody, and stores no reason", () => {
  test("Gwen says she can't make it and takes it back; the register keeps only that she said so and when", async () => {
    const said = await ask("gwen", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } });
    assert.equal(said.status, 200, JSON.stringify(said.body));
    const line = read(registerPath(TUESDAYS, 1));
    assert.equal(line.records.gwen, "excused");
    assert.ok(Object.hasOwn(line.excusedInAdvance, "gwen"));
    assert.deepEqual(Object.keys(line).filter((key) => /reason/i.test(key)), [], "no reason field on the register");
    // The group's facilitators are told, never Gwen, and never a reason.
    await settle();
    assert.deepEqual(mailed(), ["fern"]);
    const told = world.mail[0];
    assert.equal(told.subject, "Gwen Price can’t make week 1’s session");
    assert.equal(told.kind, "course-missed-week");
    assert.match(JSON.stringify(told), /Gwen Price has told us they can’t make your week 1 session on Tue 9 Feb\./);
    assert.match(JSON.stringify(told), /You don’t need to do anything\. If they come after all, mark them as you would anybody\./);
    // Saying it again, and taking it back, email nobody.
    world.mail.length = 0;
    assert.equal((await ask("gwen", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } })).status, 200);
    const back = await ask("gwen", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: false } });
    assert.equal(back.status, 200);
    await settle();
    assert.deepEqual(world.mail, []);
    assert.equal(read(registerPath(TUESDAYS, 1)).records.gwen, undefined);
    // Saying it again after taking it back emails nobody either: once for a person and a session.
    assert.ok(Object.hasOwn(read(registerPath(TUESDAYS, 1)).missedEmailed, "gwen"), "the stamp outlives taking it back");
    assert.equal((await ask("gwen", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } })).status, 200);
    await settle();
    assert.deepEqual(world.mail, [], "say, take back, say: one email in all");
    assert.equal(read(registerPath(TUESDAYS, 1)).records.gwen, "excused", "the line is written again");
    // Another session is another first time: week 2 emails the facilitator.
    assert.equal((await ask("gwen", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w02", cantMakeIt: true } })).status, 200);
    await settle();
    assert.deepEqual(mailed(), ["fern"]);
  });

  test("a reason in the body is refused and nothing is written", async () => {
    const before = everything();
    const answer = await ask("gwen", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: true, reason: "A clash." } });
    assert.equal(answer.status, 400);
    assert.equal(everything(), before);
    const parser = readFileSync(join(import.meta.dirname, "..", "src", "lib", "courses", "cantMakeIt", "model.ts"), "utf8");
    assert.match(parser, /key !== "sessionKey" && key !== "cantMakeIt"/, "the parser takes the session and the press alone");
  });

  test("a facilitator holding a place in the group they facilitate has the same choices: Kai misses a week and goes to Tuesdays", async () => {
    kaiHoldsAPlace();
    assert.equal((await ask("kai", R.cantMakeIt.POST, { groupId: THURSDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } })).status, 200);
    await settle();
    assert.deepEqual(world.mail, [], "Kai runs the group alone: there is nobody else to tell");
    const swapped = await ask("kai", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 2, groupId: TUESDAYS } });
    assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
    // And takes it back with the person's own cancel, as anybody in the group does.
    assert.equal((await ask("kai", R.cancel.POST, { runId: SPRING }, { body: { weekNumber: 2 } })).status, 200);
  });

  test("at the limit, counted with the changes staff make for them, the press is refused in words true whoever made them; their own cancel is never counted or refused", async () => {
    assert.equal(SWAP_REFUSAL.limit, "Your sessions have been changed too many times today. Try again tomorrow.");
    const press = (weekNumber) => ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber, groupId: THURSDAYS } });
    const cancel = (weekNumber) => ask("mo", R.cancel.POST, { runId: SPRING }, { body: { weekNumber } });
    // The intake's lead arranges Mo's week 1 at Thursdays from the intake's People page: one change, on the same count.
    const shown = await call("tess", R.staffVisit.POST, { roundId: TERM, programmeId: INTAKE, uid: "mo" }, { body: { weekNumber: 1, hostGroupId: THURSDAYS, preview: true }, course: true });
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    const arranged = await call(
      "tess",
      R.staffVisit.POST,
      { roundId: TERM, programmeId: INTAKE, uid: "mo" },
      { body: { weekNumber: 1, hostGroupId: THURSDAYS, emailCount: shown.body.preview.emails, overLimit: shown.body.preview.overLimit !== null }, course: true },
    );
    assert.equal(arranged.status, 200, JSON.stringify(arranged.body));
    // Mo goes back, which is never counted, then swaps and goes back eight more times: nine changes in all.
    assert.equal((await cancel(1)).status, 200);
    for (let n = 0; n < 8; n += 1) {
      assert.equal((await press(1)).status, 200, `swap ${n + 1}`);
      assert.equal((await cancel(1)).status, 200, `cancel ${n + 1}`);
    }
    // The tenth stands; the eleventh is refused, writing and sending nothing.
    assert.equal((await press(1)).status, 200, "the tenth change");
    await settle();
    world.mail.length = 0;
    const before = everything();
    const refused = await press(2);
    await settle();
    assert.deepEqual([refused.status, refused.body.error], [429, SWAP_REFUSAL.limit]);
    assert.equal(everything(), before, "a refused press writes nothing");
    assert.deepEqual(world.mail, []);
    // Their own cancel at the limit: never refused.
    const back = await cancel(1);
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(read(placePath("mo")).visits, undefined);
    // Tomorrow, as the sentence says, the press works again.
    at("2027-02-09T12:01:00Z");
    assert.equal((await press(2)).status, 200, "a day later");
  });

  test("the stamp that the facilitators were emailed is no part of the register's own state, and every writer of the register leaves it where it was said", async () => {
    // Gwen says she can't make week 1: the press makes Tuesdays' register to hold her line and the stamp.
    assert.equal((await ask("gwen", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } })).status, 200);
    await settle();
    const made = read(registerPath(TUESDAYS, 1));
    const stamp = made.missedEmailed;
    assert.ok(Object.hasOwn(stamp, "gwen"));
    // Never the register's shape, its finish, who marked it or whether it was held.
    for (const key of ["shape", "pushedAt", "pushedByUid", "markedByUid", "held", "cover"]) assert.equal(Object.hasOwn(made, key), false, key);
    // A register the press made reads as not taken and not started.
    assert.equal(registerIsTaken(made), false);
    assert.equal(startedByFacilitator(normalizeCourseAttendance("w01", made), ["fern"]), false);
    const stillThere = (what) => assert.deepEqual(read(registerPath(TUESDAYS, 1)).missedEmailed, stamp, what);
    // A line saved, during the session; and the register's page never carries the stamp.
    at(DURING_TUESDAY);
    takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "fern");
    const saved = await ask("fern", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    stillThere("a line saved");
    const page = await ask("fern", R.register.GET, { groupId: TUESDAYS });
    assert.equal(page.status, 200);
    assert.doesNotMatch(JSON.stringify(page.body), /missedEmailed/);
    // Finish.
    const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    stillThere("Finish");
    // A correction of a line of the finished register, by the intake's lead.
    at(WEDNESDAY);
    const corrected = await ask("tess", R.register.PATCH, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "late" }], reason: "Mo came in after the start." } });
    assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
    stillThere("a correction");
    // The whole column moved to week 2's session, which met and nobody took: the stamp stays with the session it was said for.
    at("2027-02-17T10:00:00Z");
    const moved = await ask("tess", R.column.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, kind: "move", to: { weekNumber: 2 }, reason: "These were week 2's lines." } });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    stillThere("a move");
    assert.equal(Object.hasOwn(read(registerPath(TUESDAYS, 2)) ?? {}, "missedEmailed"), false, "never carried to the session the lines went to");
  });

  test("the Autumn course keeps today's: Can't make it is a facilitator's only, and the swap is not there", async () => {
    const autumn = listed("courseEnrolments").find(([, data]) => data.runId === RUN.agi && data.status === "active" && data.role === "learner" && data.groupId);
    assert.ok(autumn, "an Autumn place");
    const [, data] = autumn;
    const answer = await ask(data.uid, R.swap.POST, { runId: RUN.agi }, { body: { weekNumber: 3, groupId: data.groupId } });
    assert.deepEqual([answer.status, answer.body.error], [404, SWAP_REFUSAL.nothing]);
    assert.equal(await choicesOf(data.uid, RUN.agi), null);
  });
});

// ---------------------------------------------------------------------------
// 4. Somebody asked to accept their group, and a course that meets in person
// ---------------------------------------------------------------------------

describe("4. somebody asked to accept their group has none of the four; a course that meets in person has no joining online", () => {
  test("Mo, asked and not yet accepted: the swap and Can't make it say to accept first, and the card offers nothing", async () => {
    world.db.poke(placePath("mo"), { groupReplyBy: "2027-02-12" });
    const before = everything();
    const swap = await ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS } });
    assert.deepEqual([swap.status, swap.body.error], [403, ACCEPT_GROUP_FIRST]);
    const miss = await ask("mo", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } });
    assert.deepEqual([miss.status, miss.body.error], [403, ACCEPT_GROUP_FIRST]);
    assert.equal(everything(), before);
    assert.deepEqual(world.mail, []);
    assert.equal(await choicesOf("mo"), null);
  });

  test("in person: the press is refused in one sentence and the card is told the choice is not there", async () => {
    world.db.seed(`intakeSettings/${TERM}__${INTAKE}`, { termId: TERM, intakeId: INTAKE, sessionsMode: "in-person" });
    const before = everything();
    const answer = await ask("mo", R.online.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", online: true } });
    assert.deepEqual([answer.status, answer.body.error], [409, MEETS_IN_PERSON]);
    assert.equal(everything(), before);
    const view = await choicesOf("mo");
    // CHANGED ON PURPOSE: the answer also names the session joining online is said on, where the page's Join online writes (none here).
    assert.deepEqual(view.online, { offered: false, said: false, refusal: MEETS_IN_PERSON, at: null });
    // Either: the press is as today's.
    world.db.poke(`intakeSettings/${TERM}__${INTAKE}`, { sessionsMode: "either" });
    assert.equal((await ask("mo", R.online.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", online: true } })).status, 200);
  });
});

// ---------------------------------------------------------------------------
// 5. What the card is handed
// ---------------------------------------------------------------------------

describe("5. the facts the card draws", () => {
  test("Mo on Monday: Thursdays' session with its day, time, room, facilitator and places; who is told of a miss; who decides a move", async () => {
    world.db.poke(`courseGroups/${THURSDAYS}`, { capacity: 4 });
    const view = await choicesOf("mo");
    assert.equal(view.weekNumber, 1);
    // Their own session: the group, the day and times as instants with the end, the room, and its facilitators by the names rule for Mo.
    assert.deepEqual(view.own, {
      groupId: TUESDAYS,
      groupName: "Spring Tuesdays",
      sessionKey: "w01",
      dateKey: "2027-02-09",
      startsAt: "2027-02-09T18:00:00.000Z",
      endsAt: "2027-02-09T20:00:00.000Z",
      day: "Tue 9 Feb",
      started: false,
      time: "6pm",
      room: "Room S1",
      facilitators: ["Fern Adler"],
      covering: null,
    });
    assert.equal(view.afterAbsence, null);
    assert.equal(view.visiting, null);
    assert.deepEqual(
      view.swap.sessions.map((each) => [each.groupId, each.dateKey, each.startsAt, each.endsAt, each.day, each.time, each.room, each.facilitators, each.covering, each.placesLeft, each.tag, each.offered]),
      [[THURSDAYS, "2027-02-11", "2027-02-11T18:00:00.000Z", "2027-02-11T20:00:00.000Z", "Thu 11 Feb", "6pm", "Room S1", ["Kai Robertson"], null, 2, "2 places", true]],
    );
    assert.equal(view.swap.sessions[0].told, "Kai and Fern are told. Nobody has to approve it.");
    assert.deepEqual(view.miss, { offered: true, told: false, words: "Fern is told. Nobody has to approve it.", facilitators: ["Fern Adler"] });
    assert.equal(view.move.offered, true);
    assert.equal(view.move.words, "You ask, and Tess decides.");
    // Full: shown as full, with nothing to press.
    world.db.poke(`courseGroups/${THURSDAYS}`, { capacity: 2 });
    const full = (await choicesOf("mo")).swap.sessions[0];
    assert.deepEqual([full.full, full.tag, full.offered, full.told], [true, FULL_THIS_WEEK, false, ""]);
    // Once Mo has said they will miss it, the card says so.
    await ask("mo", R.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } });
    assert.deepEqual((await choicesOf("mo")).miss, { offered: true, told: true, words: "Fern is told. Nobody has to approve it.", facilitators: ["Fern Adler"] });
  });

  test("after a swap: who was told, on the press's answer and on the card; and no \"Arranged by\" their own name on the visit card", async () => {
    const answer = await ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS } });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body.visit.told, ["Kai Robertson", "Fern Adler"]);
    const view = await choicesOf("mo");
    // CHANGED ON PURPOSE: the answer says the visit is the person's own press, so the card is the swap's.
    assert.deepEqual(view.visiting, { groupId: THURSDAYS, until: new Date("2027-02-09T18:00:00Z").toISOString(), told: ["Kai Robertson", "Fern Adler"], theirOwn: true });
    const card = readFileSync(join(import.meta.dirname, "..", "src", "lib", "courses", "visit", "card.ts"), "utf8");
    assert.match(card, /arrangedByUid && arrangedByUid !== place\.uid \?/, "a swap of their own names nobody as its arranger");
  });

  test("a session GIVEN to somebody names them while it is theirs; an admin or the lead who took the register themselves is never named", async () => {
    const coverOn = (groupId, cover) =>
      world.db.seed(registerPath(groupId, 1), { runId: SPRING, groupId, weekNumber: 1, occurrence: 1, records: {}, cover });
    world.db.seed("users/quill", { ...read("users/fern"), uid: "quill", displayName: "Quill Marrowby", email: "quill@example.invalid", profile: { ...read("users/fern").profile, preferredName: "Quill Marrowby" } });
    // Quill is given Tuesdays' and Thursdays' first sessions, until the end of each one's day.
    const given = (until) => ({ kind: "given", byUid: "quill", at: MONDAY, covering: ["fern"], grantedByUid: "tess", grantedAt: MONDAY, until });
    coverOn(TUESDAYS, given(new Date("2027-02-10T00:00:00Z")));
    coverOn(THURSDAYS, { ...given(new Date("2027-02-12T00:00:00Z")), covering: ["kai"] });
    const view = await choicesOf("mo");
    assert.equal(view.own.covering, "Quill Marrowby");
    assert.equal(view.swap.sessions.find((each) => each.groupId === THURSDAYS).covering, "Quill Marrowby");
    // A given session that is over is no longer theirs.
    coverOn(TUESDAYS, given(new Date("2027-02-08T11:00:00Z")));
    assert.equal((await choicesOf("mo")).own.covering, null, "a given cover that has ended");
    // An admin, and the course's lead, who took a register themselves: never named.
    world.db.seed("users/hale", { ...read("users/fern"), uid: "hale", role: "admin", displayName: "Hale Ondrik", email: "hale@example.invalid", profile: { ...read("users/fern").profile, preferredName: "Hale Ondrik" } });
    for (const byUid of ["hale", "tess"]) {
      coverOn(TUESDAYS, { kind: "self", byUid, at: MONDAY, covering: ["fern"] });
      coverOn(THURSDAYS, { kind: "self", byUid, at: MONDAY, covering: ["kai"] });
      const selfView = await choicesOf("mo");
      assert.equal(selfView.own.covering, null, byUid);
      assert.equal(selfView.swap.sessions.find((each) => each.groupId === THURSDAYS).covering, null, byUid);
    }
  });

  test("a week asked about gives that week's choices", async () => {
    // "Your sessions" asks for week 2: that week's own session and the week's other sessions.
    const run = normalizeCourseRun(SPRING, read(`courseRuns/${SPRING}`));
    const groups = listed("courseGroups").filter(([, data]) => data.runId === SPRING).map(([id, data]) => normalizeCourseGroup(id, data));
    const enrolment = normalizeCourseEnrolment(`${SPRING}__mo`, read(placePath("mo")));
    const week2 = await fourChoicesFor(world.courseDb, { user: sessionOf("mo"), run, enrolment, groups, now: new Date(), online: null, weekNumber: 2 });
    assert.equal(week2.weekNumber, 2);
    assert.deepEqual([week2.own.sessionKey, week2.own.dateKey, week2.own.covering], ["w02", "2027-02-16", null]);
    assert.deepEqual(week2.swap.sessions.map((each) => [each.groupId, each.dateKey, each.offered]), [[THURSDAYS, "2027-02-18", true]]);
    assert.equal(week2.miss.offered, true);
    // A week that is not one of theirs says nothing.
    assert.equal(await fourChoicesFor(world.courseDb, { user: sessionOf("mo"), run, enrolment, groups, now: new Date(), online: null, weekNumber: 0 }), null);
    // The route takes the week: one that is not a week is refused before anything is read.
    const nextSession = await courseRoute("runs", "[runId]", "next-session");
    const bad = await call("mo", nextSession.GET, { runId: SPRING }, { course: true, query: "?week=soon" });
    assert.deepEqual([bad.status, bad.body.error], [400, SWAP_REFUSAL.week]);
    assert.equal((await call(null, nextSession.GET, { runId: SPRING }, { course: true, query: "?week=soon" })).status, 401);
  });

  test("a week asked by number answers for the session they are due at: Mo swaps week 2 to Thursdays, and joining online is offered at Thursdays' session where it allows it, never at Tuesdays'", async () => {
    assert.equal((await ask("mo", R.swap.POST, { runId: SPRING }, { body: { weekNumber: 2, groupId: THURSDAYS } })).status, 200);
    const run = normalizeCourseRun(SPRING, read(`courseRuns/${SPRING}`));
    const groupsNow = () => listed("courseGroups").filter(([, data]) => data.runId === SPRING).map(([id, data]) => normalizeCourseGroup(id, data));
    const enrolment = normalizeCourseEnrolment(`${SPRING}__mo`, read(placePath("mo")));
    const asked = { user: sessionOf("mo"), run, enrolment, groups: groupsNow(), now: new Date() };
    // "Joining online" for week 2 is about the host's session, the one the card pairs the week with.
    const online = await joiningOnlineFor(world.courseDb, { ...asked, weekNumber: 2 });
    assert.deepEqual([online.groupId, online.sessionKey], [THURSDAYS, "w02"]);
    const week2 = await fourChoicesFor(world.courseDb, { ...asked, online, weekNumber: 2 });
    assert.equal(week2.visiting.groupId, THURSDAYS);
    // CHANGED ON PURPOSE: the answer also names the session joining online is said on: the host's that week.
    assert.deepEqual(week2.online, { offered: true, said: false, refusal: null, at: { groupId: THURSDAYS, sessionKey: "w02" } });
    // The route says the same for ?week=2 as the card's own path says for that week.
    const nextSession = await courseRoute("runs", "[runId]", "next-session");
    const byNumber = await call("mo", nextSession.GET, { runId: SPRING }, { course: true, query: "?week=2" });
    assert.equal(byNumber.status, 200, JSON.stringify(byNumber.body));
    assert.equal(byNumber.body.fourChoices.weekNumber, 2);
    assert.equal(byNumber.body.fourChoices.online.offered, true);
    // An answer about their own group's session that week is never offered on the card.
    const atHome = await fourChoicesFor(world.courseDb, { ...asked, online: { ...online, groupId: TUESDAYS }, weekNumber: 2 });
    assert.equal(atHome.online.offered, false);
    assert.equal(atHome.online.at, null, "and names no session to say it on");
    // Thursdays meets online for everybody in week 2: nothing to say there, so nothing is offered, and never Tuesdays' instead.
    world.db.poke(`courseGroups/${THURSDAYS}`, { sessionModes: { w02: "virtual" } });
    const virtual = { ...asked, groups: groupsNow() };
    assert.equal(await joiningOnlineFor(world.courseDb, { ...virtual, weekNumber: 2 }), null);
    assert.equal((await fourChoicesFor(world.courseDb, { ...virtual, online: null, weekNumber: 2 })).online.offered, false);
  });

  test("a visit staff arranged keeps its footnote; only the person's own swap drops it", async () => {
    const { hostEmailWords, homeEmailWords } = await loadTs(join("lib", "courses", "visit", "words.ts"));
    const facts = {
      personName: "Ada Quill",
      personFirstName: "Ada",
      weekNumber: 4,
      hostName: "Group North",
      homeName: "Group South",
      host: { dateKey: "2027-03-03", startTimeLocal: "17:00", durationMinutes: 90, room: "", campus: "" },
      hostFacilitatorFirstNames: [],
      backDateKey: null,
      cancelUntil: null,
      onIntake: true,
    };
    assert.match(hostEmailWords(facts).footnote, /was approved/);
    assert.match(homeEmailWords(facts).footnote, /was approved/);
    assert.equal(hostEmailWords({ ...facts, ownPress: true }).footnote, "");
    assert.equal(homeEmailWords({ ...facts, ownPress: true }).footnote, "");
  });

  test("the pure parts: the tag beside a session, the day of the week, which week the card is about", () => {
    assert.equal(sessionTag({ placesLeft: null, over: false }), "");
    assert.equal(sessionTag({ placesLeft: 1, over: false }), "1 place");
    assert.equal(sessionTag({ placesLeft: 0, over: false }), FULL_THIS_WEEK);
    assert.equal(sessionTag({ placesLeft: 5, over: true }), ALREADY_OVER);
    assert.equal(weekdayOf("2027-03-02"), "Tuesday");
    assert.equal(weekdayOf(""), "");
    assert.equal(cardWeekOf({ next: 2, absence: 1 }, () => false), 1);
    assert.equal(cardWeekOf({ next: 2, absence: 1 }, () => true), 2, "they came: the next week");
    assert.equal(cardWeekOf({ next: null, absence: null }, () => false), null);
  });
});
