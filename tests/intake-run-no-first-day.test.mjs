/**
 * NO FIRST DAY IS STORED, OR ACTED ON, THAT NOBODY SET (run via `npm test`).
 *
 * An intake's week 1 is set on its own Dates and written onto its course run
 * as the run's first day. The course hub's delivery side reads a run's first
 * day with no knowledge of intakes: Publish dates each person's first
 * session from it, and the register jobs chase registers of the sessions it
 * dates. So:
 *
 * 1. A NEW INTAKE'S RUN IS MADE WITH NO FIRST DAY, never its term's. Every
 *    page of the hub's run side is drawn for it, for an admin and the
 *    intake's lead, and none throws or names a session day; the Weeks tab
 *    says "No session set yet". A week 1 saved on the intake sets the run's
 *    first day, and a week 1 changed moves it, as before.
 * 2. A RUN MADE THE OLD WAY (its term's first day as its own, the intake's
 *    week 1 not set) IS ACTED ON BY NOTHING OUTSIDE STAFF: Publish is refused
 *    in the one sentence that says where week 1 is set, as an admin presses
 *    it and as the lead reads it; the register reminder emails no
 *    facilitator, a member among them, and the unmarked-registers card goes
 *    to no lead. With week 1 then set, each acts as it does today.
 * 3. A PLACE SENT WITH WEEK 1 NOT SET: the email and the person's own page,
 *    each sentence about week 1 left out cleanly and nothing else changed.
 * 4. AUTUMN'S RUN, which no intake names: Publish with its own first day, the
 *    register reminder and the unmarked-registers card, exactly as today.
 *
 * The world is `tests/lib/intakeHubWorld.mjs` (Spring 2027's AGI Strategy
 * intake names the AGI course's Spring run, Tess leads it; Spring Tuesdays
 * meets at 6pm from the run's first day, Fern, a member, facilitates it), on
 * the Weeks tab's world. Real: the pages, the routes, the writers, the jobs
 * and the email's words. Faked: the session, the store, the clock and the
 * mail door.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { groupDoc } from "./lib/handoverWorld.mjs";
import { COURSE, INTAKE, RUN, SPRING, TERM, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

/** Mon 8 Feb 2027, noon in London: the Spring run's first day as the world stores it. */
const MONDAY = new Date("2027-02-08T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: MONDAY });

const FIRESTORE =
  FIELD_VALUE_STUB.replace(
    "export class Timestamp {}",
    "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }",
  ) + " export class FieldPath extends String { constructor(...segments) { super(segments.join('.')); } }";

const w = await makeWeeksTabWorld("__intakeRunNoFirstDay", [["firebase-admin/firestore", FIRESTORE]]);
const { world, call, courseRoute, formRoute, loadTs, draw, tabsPage } = w;

const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const hubPage = async (...parts) => (await loadTs(join(HUB, ...parts))).default;
const RUN_PAGES = {
  weeks: await tabsPage("weeks", "page.tsx"),
  sessions: await tabsPage("groups", "sessions", "page.tsx"),
  attendance: await tabsPage("attendance", "page.tsx"),
  group: await hubPage("groups", "[groupId]", "page.tsx"),
  register: await hubPage("groups", "[groupId]", "register", "page.tsx"),
  week: await hubPage("week", "page.tsx"),
};
const R = {
  intake: await formRoute("programmes", "[programmeId]", "intake"),
  register: await courseRoute("groups", "[groupId]", "attendance"),
  preview: await courseRoute("runs", "[runId]", "allocation", "publish", "preview"),
  publish: await courseRoute("runs", "[runId]", "allocation", "publish"),
};
const write = await loadTs(join("lib", "applications", "intakes", "write.ts"));
const waits = await loadTs(join("lib", "applications", "intakes", "weekOneWait.ts"));
const { WEEK_ONE_NOT_SET } = await loadTs(join("lib", "courses", "placementEmail.ts"));
const { refusalFor } = await loadTs(join("lib", "courses", "publishWords.ts"));
const { registerRemindersJob } = await loadTs(join("lib", "scheduler", "jobs", "registerReminders.ts"));
const { unmarkedRegistersJob } = await loadTs(join("lib", "scheduler", "jobs", "unmarkedRegisters.ts"));
const { outcomeCopy } = await loadTs(join("lib", "email", "intakeOutcome.ts"));
const outcomeWords = await loadTs(join("features", "applications", "applyIntake", "outcomeWords.ts"));

const at = (when) => mock.timers.setTime(new Date(when).getTime());
const read = (path) => world.db.read(path);
async function settle() {
  for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** The term's first day, as the term in this world stores it. */
const TERM_FIRST_DAY = "2027-01-25";
/** A day of a session, as any page or email would write one: "Tue 26 Jan". */
const SESSION_DAY = /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;

/** Spring with its run taking applications, as it stands once a place has been sent; `entry` laid over the intake. */
function springSeed(entry = {}, run = {}) {
  const seed = intakeHubSeed();
  const term = seed[`admissionRounds/${TERM}`];
  term.programmes[INTAKE] = { ...term.programmes[INTAKE], ...entry };
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], status: "applications-open", ...run };
  return seed;
}

function start(seed = springSeed()) {
  at(MONDAY);
  w.reset(seed);
  world.db.poke("users/nadia", { admissionsReviewer: true });
  world.mail.length = 0;
}

/** One run of a job at `when`, as the tick hands it over. */
async function runJob(job, when) {
  at(when);
  world.course = true;
  try {
    return await job.handler({
      now: new Date(when),
      budget: { remainingMs: () => 20_000, expired: () => false },
      log: () => {},
      policy: { reclaimAfterMinutes: Math.max(job.reclaimAfterMinutes, 5), maxAttempts: 3 },
      maxPerTick: job.maxPerTick,
      maxLateHours: job.maxLateHours,
    });
  } finally {
    world.course = false;
  }
}

/** The tasks a job raised about a run. */
const tasksAbout = (runId) =>
  world.db
    .paths()
    .filter((path) => path.startsWith("tasks/"))
    .map((path) => read(path))
    .filter((task) => JSON.stringify(task).includes(runId));

// ---------------------------------------------------------------------------
// 1. A new intake's run, with no first day
// ---------------------------------------------------------------------------

const SIX_WEEKS = Array.from({ length: 6 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` }));

describe("1. a new intake's run is made with no first day, and every page of the run side says so", () => {
  test("added to the term: the run is stored with an empty first day, never the term's", async () => {
    start();
    world.db.poke(`courses/${COURSE.tais}`, { kind: "fellowship" });
    const added = await write.addCourseToTerm(world.db, w.sessionFor("zach"), TERM, { courseId: COURSE.tais, startFromLastIntake: false });
    assert.equal(added.ok, true, JSON.stringify(added));
    const run = read(`courseRuns/${added.value.runId}`);
    assert.equal(run.startDate, "");
    assert.notEqual(run.startDate, TERM_FIRST_DAY);
    assert.equal(write.NEW_INTAKE_RUN_START, "");
    assert.ok((await waits.readRunsAwaitingWeekOne(world.db)).has(added.value.runId), "it waits for its intake's week 1");
  });

  test("every page of the hub's run side, for an admin and the intake's lead: drawn, no session day named, and the weeks say no session is set", async () => {
    start();
    world.db.poke(`courses/${COURSE.tais}`, { kind: "fellowship" });
    const added = await write.addCourseToTerm(world.db, w.sessionFor("zach"), TERM, { courseId: COURSE.tais, startFromLastIntake: false });
    const { intakeId, runId } = added.value;
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${intakeId}.leadUid`]: "tess" });
    world.db.poke(`courseRuns/${runId}`, { weekPlan: SIX_WEEKS });
    const groupId = "tais-spring-2027-tuesdays__grp00031";
    world.db.seed(`courseGroups/${groupId}`, groupDoc({
      runId,
      name: "TAIS Tuesdays",
      facilitatorUids: ["fern"],
      capacity: 10,
      memberCount: 0,
      session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "Room T2", meetingUrl: null, notes: "" },
    }));
    const params = { roundId: TERM, programmeId: intakeId };
    for (const who of ["zach", "tess"]) {
      for (const [name, Page] of Object.entries(RUN_PAGES)) {
        const drawn = await draw(who, Page, ["group", "register"].includes(name) ? { ...params, groupId } : params);
        assert.equal(drawn.to, null, `${name} as ${who} sent them away`);
        assert.doesNotMatch(drawn.text, SESSION_DAY, `${name} as ${who} names a session day: ${drawn.text.slice(0, 400)}`);
        assert.doesNotMatch(drawn.text, /undefined|Invalid Date|NaN/, `${name} as ${who}`);
      }
      const weeks = await draw(who, RUN_PAGES.weeks, params);
      assert.equal((weeks.text.match(/No session set yet/g) ?? []).length, 6, `${who}: each week says it has no session set`);
      assert.doesNotMatch(weeks.text, /First session/, who);
    }
    // A week 1 saved sets the run's first day, and its weeks are dated from it; a week 1 changed moves it.
    const saved = await call("zach", R.intake.PUT, params, { body: { week1: "2027-02-15" }, course: true });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(read(`courseRuns/${runId}`).startDate, "2027-02-15");
    assert.match((await draw("tess", RUN_PAGES.weeks, params)).text, /First session Tue 16 Feb/);
    assert.equal((await call("zach", R.intake.PUT, params, { body: { week1: "2027-02-22" }, course: true })).status, 200);
    assert.equal(read(`courseRuns/${runId}`).startDate, "2027-02-22");
    assert.ok(!(await waits.readRunsAwaitingWeekOne(world.db)).has(runId), "no longer waits");
  });

  test("the set of runs that wait: an intake with no week 1, or one that is not a date; never a run no intake names", () => {
    const term = (programmes) => ({ programmeIds: Object.keys(programmes), programmes });
    const set = waits.runsAwaitingWeekOneIn([
      term({ a: { runId: "run-a", week1: null }, b: { runId: "run-b", week1: "2027-02-15" }, c: { runId: "run-c", week1: "next week" }, d: { runId: null, week1: null } }),
    ]);
    assert.deepEqual([...set].sort(), ["run-a", "run-c"]);
  });
});

// ---------------------------------------------------------------------------
// 2. A run made the old way
// ---------------------------------------------------------------------------

/** The Spring run as an intake's run was made before: its term's first day is the run's own (Mon 8 Feb here), and the intake's week 1 is not set. */
function oldWaySeed() {
  const seed = springSeed({ week1: null });
  seed[`admissionRounds/${TERM}`].startsOn = "2027-02-08";
  return seed;
}

/** Spring Tuesdays' first register, taken by Fern during the session and not finished. */
async function tuesdayTaken() {
  at("2027-02-09T19:30:00Z");
  const marked = await call("fern", R.register.POST, { groupId: TUESDAYS }, {
    body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }, { uid: "gwen", status: "absent" }] },
    course: true,
  });
  assert.equal(marked.status, 200, JSON.stringify(marked.body));
}

describe("2. a run made the old way, its intake's week 1 not set, is acted on by nothing outside staff", () => {
  test("the run's first day is the term's first day, and the intake has no week 1", () => {
    start(oldWaySeed());
    assert.equal(read(`courseRuns/${SPRING}`).startDate, read(`admissionRounds/${TERM}`).startsOn);
    assert.equal(read(`admissionRounds/${TERM}`).programmes[INTAKE].week1, null);
  });

  test("Publish: refused in the sentence that says where week 1 is set, for an admin as written and for the lead as theirs", async () => {
    const seed = oldWaySeed();
    // Everybody holding a place is placed, so the press reaches the refusals.
    delete seed[`courseApplications/${SPRING}__pia`];
    start(seed);
    for (const who of ["zach", "tess"]) {
      const preview = await call(who, R.preview.GET, { runId: SPRING }, { course: true });
      assert.equal(preview.status, 200, `${who}: ${JSON.stringify(preview.body)}`);
      assert.deepEqual(preview.body.refusals, [WEEK_ONE_NOT_SET], who);
      assert.ok(!JSON.stringify(preview.body).match(SESSION_DAY), `${who}: the preview's emails name a session day`);
    }
    assert.equal(
      WEEK_ONE_NOT_SET,
      "Week 1 has no day set yet, so nobody can be told when their first session is. Set when week 1 starts, in Settings under Dates, then publish again.",
    );
    assert.equal(
      refusalFor(WEEK_ONE_NOT_SET, "lead"),
      "Week 1 has no day set yet, so nobody can be told when their first session is. Set when week 1 starts, in Settings under Dates, then ask an admin to publish.",
    );
    const before = w.everything();
    const pressed = await call("zach", R.publish.POST, { runId: SPRING }, { body: { emails: 0 }, course: true });
    assert.equal(pressed.status, 409, JSON.stringify(pressed.body));
    assert.equal(pressed.body.error, `Nothing was published and nobody was emailed. ${WEEK_ONE_NOT_SET}`);
    assert.equal(w.everything(), before, "a refused press wrote something");
    assert.equal(world.mail.length, 0);
    // With week 1 set on the intake, Publish reads the run as it always did.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.week1`]: "2027-02-08" });
    const after = await call("zach", R.preview.GET, { runId: SPRING }, { course: true });
    assert.deepEqual(after.body.refusals, []);
  });

  test("the register reminder emails no facilitator and the card goes to no lead; with week 1 set, each acts as today", async () => {
    start(oldWaySeed());
    assert.equal(read("users/fern").role, "member", "the facilitator is a member");
    await tuesdayTaken();
    world.mail.length = 0;
    // 36 and 60 hours after the session ended.
    await runJob(registerRemindersJob, new Date("2027-02-11T09:00:00Z"));
    await settle();
    assert.deepEqual(world.mail, [], "a facilitator was chased about a session dated from a day nobody set");
    await runJob(unmarkedRegistersJob, new Date("2027-02-12T09:00:00Z"));
    assert.deepEqual(tasksAbout(SPRING), [], "a lead was given a card about such a session");
    // Week 1 set on the intake (the same day): the reminder and the card, as today.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.week1`]: "2027-02-08" });
    await runJob(registerRemindersJob, new Date("2027-02-11T09:00:00Z"));
    await settle();
    assert.deepEqual(world.mail.map((message) => [message.to, message.kind]), [["fern@example.com", "course-facilitator"]]);
    await runJob(unmarkedRegistersJob, new Date("2027-02-12T09:00:00Z"));
    assert.deepEqual(tasksAbout(SPRING).map((task) => [task.title, task.completerUids]), [["Register not finished: Spring Tuesdays, week 1", ["tess", "zach"]]]);
  });
});

// ---------------------------------------------------------------------------
// 3. A place sent with week 1 not set
// ---------------------------------------------------------------------------

describe("3. a place sent with week 1 not set: each sentence about week 1 is left out, and nothing else", () => {
  const args = (week1) => ({
    kind: "accept",
    to: "",
    termId: TERM,
    intakeId: INTAKE,
    course: "A course",
    term: "A term",
    message: "",
    bookingLink: "",
    otherCourse: "",
    wording: null,
    firstName: "Sam",
    offer: { week1, groupsBy: "Wed 3 Feb", replyBy: "Fri 29 Jan" },
  });

  test("the email: the week 1 sentence goes, and every other line is the same", async () => {
    process.env.NEXT_PUBLIC_APP_URL ??= "https://naisi.invalid";
    const set = await outcomeCopy(args("Mon 8 Feb"));
    const none = await outcomeCopy(args(""));
    assert.ok(set && none);
    assert.ok(set.text.includes("We’d love you to join us. Week 1 starts on Mon 8 Feb."), set.text);
    assert.ok(none.text.includes("We’d love you to join us."), none.text);
    assert.doesNotMatch(none.text, /Week 1|week of|starts on/);
    assert.equal(none.text, set.text.replace(" Week 1 starts on Mon 8 Feb.", ""), "only the week 1 sentence differs");
    assert.equal(none.subject, set.subject);
    for (const said of [
      "Your group’s day, time and campus will be confirmed by Wed 3 Feb. If you can’t make it, you can ask for a different one then.",
      "Please answer by Fri 29 Jan.",
    ]) {
      assert.ok(none.text.includes(said), `${said}\n${none.text}`);
    }
  });

  test("the person's own page: the lead sentence alone, then the promise and the steps as before", () => {
    assert.equal(outcomeWords.offerLead(null), "We’d love you to join us.");
    assert.equal(outcomeWords.offerLead("Mon 8 Feb"), "We’d love you to join us. The course starts in the week of Mon 8 Feb.");
    assert.equal(outcomeWords.groupPromise("Wed 3 Feb"), "Your group’s day, time and campus will be confirmed by Wed 3 Feb");
    assert.deepEqual([...outcomeWords.OFFER_STEPS], ["Accept, then check when you’re free.", "We’ll email your group. You can accept it or ask for a different one."]);
  });
});

// ---------------------------------------------------------------------------
// 4. Autumn's run, which no intake names
// ---------------------------------------------------------------------------

describe("4. Autumn's run, which no intake names, is acted on exactly as today", () => {
  test("it never waits for a week 1", async () => {
    start();
    const waiting = await waits.readRunsAwaitingWeekOne(world.db);
    assert.ok(!waiting.has(RUN.agi));
  });

  test("Publish reads it with its own first day: no week 1 sentence, no refusal", async () => {
    start();
    const preview = await call("zach", R.preview.GET, { runId: RUN.agi }, { course: true });
    assert.equal(preview.status, 200);
    assert.deepEqual(preview.body.refusals, []);
    assert.ok(read(`courseRuns/${RUN.agi}`).startDate, "a first day of its own");
  });

  test("the register reminder emails Group D's facilitator, and the card names Group D's week 3", async () => {
    start();
    await runJob(registerRemindersJob, new Date("2026-11-18T09:00:00Z"));
    await settle();
    assert.deepEqual(world.mail.map((message) => message.to), ["grace@example.com"]);
    await runJob(unmarkedRegistersJob, new Date("2026-11-19T09:00:00Z"));
    assert.deepEqual(tasksAbout(RUN.agi).map((task) => task.title), ["Register not finished: Group D, week 3"]);
  });
});
