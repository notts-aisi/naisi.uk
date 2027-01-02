/**
 * CHECK-INS AND THE COURSE'S SURVEYS FOR AN INTAKE OF A PER-COURSE TERM
 * (docs/surveys.md, "Check-ins at the end of a session", "Stages and pairs",
 * "The leaving survey").
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: Autumn's AGI Strategy
 * programme on its combined form, and beside it a per-course term whose AGI
 * Strategy intake names the course's Spring run (its lead and reviewer named
 * on the intake, two groups, each with a facilitator and told members, one
 * placed and not told, one who left, one taken off, one accepted in no
 * group), and the term's other intake, on a run nobody holds a place on.
 * The Kairos report's page is drawn at the address of each.
 *
 * Held:
 *
 *  1. THE WEEKS OF AN INTAKE'S CHECK-INS. Both groups' first sessions have a
 *     check-in opened by their facilitators through the opener, answered by
 *     their own links. The scheduler's `surveys-check-in-weeks` job fixes the
 *     intake's week 1 the first tick after it is whole, keyed by the run, and
 *     never before; the lead's reader, asked with the term's and the intake's
 *     ids, shows nothing until it is fixed, then the week with the floors
 *     (totals from three answers, comments from five), and nothing of
 *     another programme's.
 *  2. MAKING AN INTAKE'S SURVEYS. New survey lists each intake under its
 *     term, with what blocks each stage: the survey before it once somebody
 *     holds a place (by the hub's own answer for an intake), the survey at
 *     the end and the leaving survey once it names its run, the follow-ups
 *     once the before survey was sent. An admin makes each through the
 *     route, keyed by the term's id and the intake's; nobody else can.
 *  3. SENDING ONE. The first send reaches exactly the people the hub says
 *     hold a place, never somebody who left or was taken off, each by a
 *     notice; the number on the button is the number emailed; Remind reaches
 *     the people sent it who have not answered, and the admins' list of
 *     surveys names the intake's card by its term with that same reach.
 *  4. KAIROS NEVER READS AN INTAKE: the Kairos programmes and the report's
 *     loader leave the intake out, and Autumn's programme stays in.
 *  5. EVERY READER OF TERMS UNDER THE SURVEYS, THE SCHEDULER'S JOBS AND
 *     KAIROS SAYS WHICH KIND IT READS: each call of `listForms` (the combined
 *     forms) and `listTermsForHub` (both kinds) is listed with its reason,
 *     both ways.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { AGI, COURSE, INTAKE, INTAKE_TWO, ROUND, RUN, SPRING, TERM, THURSDAYS, TOLD_ON, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { withEveryRequired } from "./lib/surveyAnswers.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Mon 1 Feb 2027, noon in London: a week before the Spring run's first session. */
const EARLY = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: EARLY });
const at = (when) => mock.timers.setTime(new Date(when).getTime());

const w = await makeWeeksTabWorld("__surveysIntakeMade");
const { world, call, courseRoute, loadTs } = w;

const R = {
  register: await courseRoute("groups", "[groupId]", "attendance"),
  checkIn: await courseRoute("groups", "[groupId]", "check-in"),
  create: await loadTs(join("app", "api", "surveys", "route.ts")),
  test: await loadTs(join("app", "api", "surveys", "[surveyId]", "test", "route.ts")),
  send: await loadTs(join("app", "api", "surveys", "[surveyId]", "send", "route.ts")),
  remind: await loadTs(join("app", "api", "surveys", "[surveyId]", "remind", "route.ts")),
  open: await loadTs(join("app", "api", "surveys", "[surveyId]", "open", "route.ts")),
  answer: await loadTs(join("app", "api", "surveys", "answer", "route.ts")),
  addCourse: await loadTs(join("app", "api", "admissions", "forms", "[roundId]", "courses", "route.ts")),
  enrol: await courseRoute("runs", "[runId]", "enrol"),
};
const lib = {
  items: await loadTs(join("lib", "surveys", "items.ts")),
  ids: await loadTs(join("lib", "surveys", "checkIns", "ids.ts")),
  leadView: await loadTs(join("lib", "surveys", "checkIns", "leadView.ts")),
  attendance: await loadTs(join("lib", "courses", "programmeAttendance.ts")),
  create: await loadTs(join("lib", "surveys", "create.ts")),
  intakePlaces: await loadTs(join("lib", "surveys", "intakePlaces.ts")),
  places: await loadTs(join("lib", "applications", "intakes", "everybody", "load.ts")),
  repo: await loadTs(join("lib", "applications", "repo.ts")),
  kairos: await loadTs(join("lib", "kairos", "programmes.ts")),
  kairosWords: await loadTs(join("lib", "kairos", "words.ts")),
  hub: await loadTs(join("lib", "surveys", "hub", "load.ts")),
  words: await loadTs(join("lib", "surveys", "words.ts")),
  answerView: await loadTs(join("lib", "surveys", "answerView.ts")),
  courseLeaving: await loadTs(join("lib", "surveys", "courseLeaving.ts")),
  collections: await loadTs(join("lib", "applications", "intakes", "collections.ts")),
  templates: await loadTs(join("lib", "surveys", "templates.ts")),
  records: await loadTs(join("lib", "firestore", "surveys.ts")),
};
const kairosReportPage = (await loadTs(join("app", "(app)", "admin", "(admin-only)", "surveys", "kairos", "[roundId]", "[programmeId]", "page.tsx"))).default;
const { surveyCheckInWeeksJob } = await loadTs(join("lib", "scheduler", "jobs", "surveyCheckInWeeks.ts"));

beforeEach(() => {
  at(EARLY);
  w.reset(intakeHubSeed());
});

const sessionOf = (uid) => w.sessionFor(uid);
const short = (answer) => [answer.status, answer.body?.error];
const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));

// ---------------------------------------------------------------------------
// 1. The weeks of an intake's check-ins
// ---------------------------------------------------------------------------

/** Tue 9 Feb 2027, 7:30pm in London: during Spring Tuesdays' first session. */
const DURING_TUESDAY = new Date("2027-02-09T19:30:00Z");
/** Thu 11 Feb 2027, 7:30pm in London: during Spring Thursdays' first session. */
const DURING_THURSDAY = new Date("2027-02-11T19:30:00Z");
/** Fri 12 Feb 2027, 10pm: Thursdays' check-in is still open until 11pm. */
const BEFORE_WHOLE = new Date("2027-02-12T22:00:00Z");
/** Sat 13 Feb 2027, noon: every check-in of week 1 has closed. */
const WHOLE = new Date("2027-02-13T12:00:00Z");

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

/** A group's facilitator marks its first register and opens its check-in for the people marked there; the check-in's id. */
async function markAndOpen(who, groupId, uids, when) {
  at(when);
  takenTheOlderWayBefore(`courseAttendance/${SPRING}__${groupId}__w01`, who);
  const marked = await call(who, R.register.POST, { groupId }, { body: { weekNumber: 1, marks: uids.map((uid) => ({ uid, status: "present" })) }, course: true });
  assert.equal(marked.status, 200, JSON.stringify(marked.body));
  const opened = await call(who, R.checkIn.POST, { groupId }, { body: { session: "w01", people: uids.length }, course: true });
  assert.equal(opened.status, 200, `${who} opening: ${JSON.stringify(opened.body)}`);
  return lib.ids.checkInSurveyId(SPRING, groupId, "w01");
}

/** One person's answers by their own link: every required question answered plainly, and a comment. */
async function answerByLink(surveyId, uid) {
  const row = world.db.read(`surveyPeople/${surveyId}__${uid}`);
  assert.ok(row?.token, `${uid} has no row on ${surveyId}`);
  const survey = world.db.read(`surveys/${surveyId}`);
  const answers = withEveryRequired(lib.items, survey.items, { q_ci_most: { type: "text", text: `What stuck for ${uid}.` } });
  const answered = await call(null, R.answer.POST, {}, { body: { token: row.token, answers } });
  assert.equal(answered.status, 200, `${uid}: ${JSON.stringify(answered.body)}`);
}

/** One tick of the job at the clock's now, with the course routes' view of the store. It emails nobody. */
async function tick() {
  world.course = true;
  const mail = world.mail.length;
  try {
    return await surveyCheckInWeeksJob.handler({
      now: new Date(),
      budget: { remainingMs: () => 20_000, expired: () => false },
      log: () => {},
      policy: { reclaimAfterMinutes: 20, maxAttempts: 3 },
      maxPerTick: surveyCheckInWeeksJob.maxPerTick,
      maxLateHours: surveyCheckInWeeksJob.maxLateHours,
    });
  } finally {
    world.course = false;
    assert.equal(world.mail.length, mail, "the job sent an email");
  }
}

/** The lead's week 1 of the intake's check-ins, read with the term's and the intake's ids. */
async function intakeWeekOne(roundId = TERM, programmeId = INTAKE) {
  const records = await lib.attendance.readRunRecords(world.courseDb, SPRING);
  const read = await lib.leadView.readProgrammeCheckIns(world.courseDb, {
    roundId,
    programmeId,
    run: records.run,
    groups: records.groups,
    weeks: lib.attendance.weeksOf(records),
    viewer: "lead",
    now: new Date(),
  });
  return read.weeks.find((week) => week.weekNumber === 1) ?? null;
}

describe("1. an intake's weeks of check-ins are fixed by the job and read with the term's and the intake's ids", () => {
  test("opened on both groups, answered by three of four: nothing for the lead until the week is whole and the job has fixed it; then totals and no comments", async () => {
    const tuesdays = await markAndOpen("fern", TUESDAYS, ["mo", "gwen"], DURING_TUESDAY);
    // Keyed by the term and the intake: the check-in is the intake's.
    assert.deepEqual(world.db.read(`surveys/${tuesdays}`).audience, { kind: "checkIn", roundId: TERM, programmeId: INTAKE, groupId: TUESDAYS, sessionKey: "w01", weekNumber: 1 });
    await answerByLink(tuesdays, "mo");
    await answerByLink(tuesdays, "gwen");
    const thursdays = await markAndOpen("kai", THURSDAYS, ["paula", "lena"], DURING_THURSDAY);
    await answerByLink(thursdays, "paula");
    world.mail.length = 0;

    // Thursdays' check-in is still open: the week is not whole, and nothing is fixed or read.
    at(BEFORE_WHOLE);
    await tick();
    assert.equal(world.db.read(`checkInWeeks/${SPRING}__w01`), undefined, "a week fixed while a check-in was open");
    assert.deepEqual(await intakeWeekOne(), { weekNumber: 1, state: "waiting" });

    // Whole now, and not yet fixed: the lead still reads nothing of it.
    at(WHOLE);
    assert.deepEqual(await intakeWeekOne(), { weekNumber: 1, state: "waiting" });
    await tick();
    const record = world.db.read(`checkInWeeks/${SPRING}__w01`);
    assert.ok(record, "the job did not fix the intake's week 1");
    assert.deepEqual([...record.surveyIds].sort(), [thursdays, tuesdays].sort());

    // Three answers of four: totals, and no comments until five.
    const week = await intakeWeekOne();
    assert.equal(week.state, "shown", JSON.stringify(week));
    assert.deepEqual([week.answered, week.of], [3, 4]);
    assert.equal(week.comments, null, "comments shown under five answers");
    // Another programme's keys read nothing of the intake's check-ins.
    const other = await intakeWeekOne(ROUND, AGI);
    assert.notEqual(other?.state, "shown", JSON.stringify(other));

    // A second tick changes nothing.
    const before = everything();
    await tick();
    assert.equal(everything(), before, "a second tick wrote something");
  });

  test("a week with one group's check-in at too few answers is fixed and read as too few", async () => {
    const tuesdays = await markAndOpen("fern", TUESDAYS, ["mo", "gwen"], DURING_TUESDAY);
    await answerByLink(tuesdays, "mo");
    // Thursdays never opens one: its session keeps the week waiting until an admin could no longer open it late.
    at(new Date("2027-02-13T19:00:00Z"));
    await tick();
    assert.equal(world.db.read(`checkInWeeks/${SPRING}__w01`), undefined, "fixed while a late opening was still possible");
    at(new Date("2027-02-14T12:00:00Z"));
    await tick();
    assert.deepEqual(world.db.read(`checkInWeeks/${SPRING}__w01`).surveyIds, [tuesdays]);
    assert.deepEqual(await intakeWeekOne(), { weekNumber: 1, state: "too-few", answered: 1, of: 2 });
  });
});

// ---------------------------------------------------------------------------
// 2. Making an intake's surveys
// ---------------------------------------------------------------------------

const CLOSES_ON = "2027-02-07";
/** An admin's press of New survey's Make for one of the term's intakes. */
const make = (who, programmeId, stage, over = {}) =>
  call(who, R.create.POST, {}, { body: { roundId: TERM, programmeId, stage, closesOn: CLOSES_ON, ...over } });

/** What New survey lists for one stage, for the admin drawing it, keyed by the two ids. */
async function choicesFor(stage) {
  const choices = await lib.create.listProgrammeChoices(world.db, [], stage, lib.intakePlaces.intakePlacesFor(world.db, sessionOf("zach")));
  return new Map(choices.map((choice) => [`${choice.roundId}:${choice.programmeId}`, choice]));
}

/** The term with one intake's entry changed. */
function withIntake(programmeId, over) {
  const term = world.db.read(`admissionRounds/${TERM}`);
  world.db.seed(`admissionRounds/${TERM}`, { ...term, programmes: { ...term.programmes, [programmeId]: { ...term.programmes[programmeId], ...over } } });
}

/** Who holds a place on the intake, by the hub's own answer, for an admin. */
async function holdersNow() {
  const form = await lib.repo.loadTermForHub(world.db, TERM);
  const places = await lib.places.hubPlacesOn(world.db, sessionOf("zach"), form, INTAKE);
  assert.equal(places.status, "ok");
  return places.places.holders.map((holder) => holder.uid).sort();
}

const NOBODY = "Nobody holds a place on this course yet.";
const NO_RECORD = "This course has no course record yet.";

describe("2. New survey lists an intake under its term, and an admin makes its surveys", () => {
  test("each stage's list: the intake beside Autumn's programme, blocked only by what an intake has", async () => {
    const before = await choicesFor("before");
    const spring = before.get(`${TERM}:${INTAKE}`);
    assert.deepEqual(
      { name: spring.name, formName: spring.formName, kind: spring.kind, blocked: spring.blocked },
      { name: "AGI Strategy", formName: "Spring 2027", kind: "fellowship", blocked: "" },
    );
    // The term's other intake names a run nobody holds a place on.
    assert.equal(before.get(`${TERM}:${INTAKE_TWO}`).blocked, NOBODY);
    // Autumn's programme is listed as before, under its own form.
    assert.ok(before.has(`${ROUND}:${AGI}`), "Autumn's programme left out");
    for (const stage of ["after", "leaving"]) {
      const list = await choicesFor(stage);
      assert.equal(list.get(`${TERM}:${INTAKE}`).blocked, "", stage);
      assert.equal(list.get(`${TERM}:${INTAKE_TWO}`).blocked, "", stage);
    }
    for (const stage of ["followUp6", "followUp12"]) {
      assert.equal((await choicesFor(stage)).get(`${TERM}:${INTAKE}`).blocked, "Its before survey asks who may be contacted for follow-ups, and it hasn’t been sent.", stage);
    }
    // An intake that names no run: nothing can be made for it.
    withIntake(INTAKE_TWO, { runId: null });
    for (const stage of ["before", "after", "leaving"]) {
      assert.equal((await choicesFor(stage)).get(`${TERM}:${INTAKE_TWO}`).blocked, NO_RECORD, stage);
    }
  });

  test("an admin makes the before survey, keyed by the term and the intake; nobody else can, a view-as session is refused first, and a blocked stage is refused in its words", async () => {
    const before = everything();
    for (const [who, status] of [["tess", 403], ["lloyd", 403], ["fern", 403], ["mo", 403], ["yusuf", 403], ["nobody", 403], [null, 401]]) {
      assert.equal((await make(who, INTAKE, "before")).status, status, String(who));
    }
    assert.equal((await call("zach", R.create.POST, {}, { body: { roundId: TERM, programmeId: INTAKE, stage: "before", closesOn: CLOSES_ON }, viewAs: true })).status, 403);
    assert.equal(everything(), before, "a refused press wrote something");

    const made = await make("zach", INTAKE, "before");
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const survey = world.db.read(`surveys/${made.body.survey.id}`);
    assert.deepEqual(survey.audience, { kind: "programme", roundId: TERM, programmeId: INTAKE });
    assert.deepEqual([survey.roundId, survey.runId, survey.programmeName, survey.programmeKind, survey.kind], [TERM, SPRING, "AGI Strategy", "fellowship", "before"]);
    assert.match(survey.namesOffOn, /^\d{4}-\d{2}-\d{2}$/, "no day the names come off");
    assert.equal(world.mail.length, 0, "making a survey emailed somebody");

    assert.deepEqual(short(await make("zach", INTAKE, "before")), [409, "It has its before survey already."]);
    assert.deepEqual(short(await make("zach", INTAKE_TWO, "before")), [409, NOBODY]);
    withIntake(INTAKE_TWO, { runId: null });
    assert.deepEqual(short(await make("zach", INTAKE_TWO, "after")), [409, NO_RECORD]);
  });

  test("the survey at the end pairs with the before survey; the leaving survey is made and opened; a follow-up waits for the before survey to be sent", async () => {
    const before = (await make("zach", INTAKE, "before")).body.survey.id;
    const after = await make("zach", INTAKE, "after");
    assert.equal(after.status, 200, JSON.stringify(after.body));
    assert.equal(world.db.read(`surveys/${after.body.survey.id}`).pairOf, before);
    assert.deepEqual(short(await make("zach", INTAKE, "followUp6")), [409, "Its before survey asks who may be contacted for follow-ups, and it hasn’t been sent."]);

    const leaving = await call("zach", R.create.POST, {}, { body: { roundId: TERM, programmeId: INTAKE, stage: "leaving" } });
    assert.equal(leaving.status, 200, JSON.stringify(leaving.body));
    const leavingDoc = world.db.read(`surveys/${leaving.body.survey.id}`);
    assert.deepEqual([leavingDoc.audience, leavingDoc.closesAt, leavingDoc.pairOf], [{ kind: "leaving", roundId: TERM, programmeId: INTAKE }, null, null]);
    const opened = await call("zach", R.open.POST, { surveyId: leaving.body.survey.id }, {});
    assert.equal(opened.status, 200, JSON.stringify(opened.body));
    assert.equal(world.mail.length, 0, "opening the leaving survey emailed somebody");
  });
});

// ---------------------------------------------------------------------------
// 3. Sending one
// ---------------------------------------------------------------------------

describe("3. an intake's survey is sent to the people the hub says hold a place, and reminded", () => {
  test("the first send reaches exactly the hub's holders, by a notice each; a stale number sends nothing; Remind reaches those who have not answered", async () => {
    const id = (await make("zach", INTAKE, "before")).body.survey.id;
    const holders = await holdersNow();
    // Somebody who left the run and somebody taken off it hold no place.
    for (const gone of ["milo", "noor"]) assert.ok(!holders.includes(gone), `${gone} holds a place`);
    assert.ok(holders.includes("mo") && holders.includes("paula"), JSON.stringify(holders));

    assert.equal((await call("zach", R.test.POST, { surveyId: id }, { body: { email: "survey" } })).status, 200);
    world.mail.length = 0;
    const stale = await call("zach", R.send.POST, { surveyId: id }, { body: { to: "everyone", emails: holders.length + 1 } });
    assert.equal(stale.status, 409, JSON.stringify(stale.body));
    assert.equal(stale.body.emails, holders.length);
    assert.equal(world.mail.length, 0, "a stale press emailed somebody");

    const sent = await call("zach", R.send.POST, { surveyId: id }, { body: { to: "everyone", emails: holders.length } });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.sent, holders.length);
    assert.deepEqual(
      world.mail.map((message) => [message.to, message.kind, message.surface]).sort(),
      holders.map((uid) => [`${uid}@example.com`, "notice", "course-survey"]).sort(),
    );

    // Mo answers by their own link; Remind reaches everybody else it was sent to.
    const row = world.db.read(`surveyPeople/${id}__mo`);
    const survey = world.db.read(`surveys/${id}`);
    assert.equal((await call(null, R.answer.POST, {}, { body: { token: row.token, answers: withEveryRequired(lib.items, survey.items, {}) } })).status, 200);
    assert.equal((await call("zach", R.test.POST, { surveyId: id }, { body: { email: "reminder" } })).status, 200);
    world.mail.length = 0;
    const reminded = await call("zach", R.remind.POST, { surveyId: id }, { body: { emails: holders.length - 1 } });
    assert.equal(reminded.status, 200, JSON.stringify(reminded.body));
    assert.deepEqual(world.mail.map((message) => message.to).sort(), holders.filter((uid) => uid !== "mo").map((uid) => `${uid}@example.com`).sort());

    // Run NAISI's surveys list the intake's survey on a card named by its term, Remind's reach the Send tab's.
    const view = await lib.hub.loadSurveyHub(world.db, sessionOf("zach"), "programmes", new Date());
    const card = view.cards.find((each) => each.key === `${TERM}:${INTAKE}`);
    assert.ok(card, JSON.stringify(view.cards.map((each) => each.key)));
    assert.deepEqual([card.term, card.title.includes("AGI Strategy")], ["Spring 2027", true], JSON.stringify(card));
    assert.equal(card.rows.find((row) => row.key === id)?.remind?.note, lib.words.notAnsweredWords(holders.length - 1), JSON.stringify(card.rows));
  });
});

// ---------------------------------------------------------------------------
// 4. Kairos never reads an intake
// ---------------------------------------------------------------------------

describe("4. Kairos reads the combined forms alone", () => {
  test("the Kairos programmes and the report's loader leave the intake out; Autumn's programme stays in", async () => {
    const listed = await lib.kairos.listKairosProgrammes(world.db);
    assert.ok(listed.some((each) => each.roundId === ROUND && each.programmeId === AGI), "Autumn's programme left out");
    assert.ok(!listed.some((each) => each.roundId === TERM), "an intake reached the Kairos programmes");
    assert.equal(await lib.kairos.loadKairosProgramme(world.db, TERM, INTAKE), null);
    assert.equal(await lib.kairos.loadKairosProgramme(world.db, TERM, INTAKE_TWO), null);
    // The report's page, at an intake's address, says there is no programme here; at Autumn's, it draws the report.
    const { KAIROS_REPORT_WORDS } = lib.kairosWords;
    const spring = await w.draw("zach", kairosReportPage, { roundId: TERM, programmeId: INTAKE });
    assert.ok(spring.text.includes(KAIROS_REPORT_WORDS.missingTitle), spring.text);
    const autumn = await w.draw("zach", kairosReportPage, { roundId: ROUND, programmeId: AGI });
    assert.ok(!autumn.text.includes(KAIROS_REPORT_WORDS.missingTitle), autumn.text);
  });
});

// ---------------------------------------------------------------------------
// 6. No Kairos box on any survey
// ---------------------------------------------------------------------------

/** One person's answer screen on a survey, by their own link, as the survey's page asks it. */
async function screenOf(surveyId, uid) {
  const survey = lib.records.normalizeSurvey(surveyId, world.db.read(`surveys/${surveyId}`));
  const row = world.db.read(`surveyPeople/${surveyId}__${uid}`);
  return lib.answerView.answerScreenFor(world.db, survey, {
    uid,
    answered: false,
    answeredAt: null,
    submit: { kind: "link", token: row.token },
    now: new Date(),
    person: lib.records.normalizeSurveyPerson(`${surveyId}__${uid}`, row),
  });
}

/** Make a survey for one programme or intake, test it and send it to everybody it reaches; its id. */
async function sentTo(roundId, programmeId) {
  const made = await call("zach", R.create.POST, {}, { body: { roundId, programmeId, stage: "before", closesOn: CLOSES_ON } });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const id = made.body.survey.id;
  assert.equal((await call("zach", R.test.POST, { surveyId: id }, { body: { email: "survey" } })).status, 200);
  const count = (await call("zach", R.send.POST, { surveyId: id }, { body: { to: "everyone", emails: 0 } })).body.emails;
  assert.equal((await call("zach", R.send.POST, { surveyId: id }, { body: { to: "everyone", emails: count } })).status, 200);
  return id;
}

/**
 * What one answer by the person's own link wrote, in a fresh world, with
 * `extra` in its body: every record it changed, as the text each now holds,
 * with the new answer's id, the survey's id and the row's secret and press
 * set aside (each world draws them afresh). `prepare` makes and sends the
 * survey and names who answers. The person's Kairos choice is as it was.
 */
async function writesOfAnswer(prepare, extra) {
  at(EARLY);
  w.reset(intakeHubSeed());
  const { id, uid } = await prepare();
  const row = world.db.read(`surveyPeople/${id}__${uid}`);
  const answers = withEveryRequired(lib.items, world.db.read(`surveys/${id}`).items, {});
  const choice = JSON.stringify(world.db.read(`kairosChoices/${uid}`) ?? null);
  const before = new Map(world.db.paths().map((path) => [path, JSON.stringify(world.db.read(path))]));
  const sent = await call(null, R.answer.POST, {}, { body: { token: row.token, answers, ...extra } });
  const wrote = world.db
    .paths()
    .filter((path) => before.get(path) !== JSON.stringify(world.db.read(path)))
    .map((path) => {
      const { token: _token, pressId: _pressId, ...rest } = world.db.read(path);
      return [path.startsWith("surveyAnswers/") ? "surveyAnswers/(new)" : path, path.startsWith("surveyPeople/") ? rest : world.db.read(path)];
    });
  assert.equal(JSON.stringify(world.db.read(`kairosChoices/${uid}`) ?? null), choice, "an answer changed the Kairos choice");
  return { status: sent.status, body: sent.body, wrote: JSON.stringify(wrote).replaceAll(id, "(survey)") };
}

/**
 * A crafted yes or no (what a form drawn while surveys still asked about
 * Kairos sends) is dropped: the answer is kept, and it writes exactly what
 * the same answer without it writes, nothing of the choice among it.
 */
async function assertChoiceDropped(prepare, what) {
  const plain = await writesOfAnswer(prepare, {});
  assert.deepEqual([plain.status, plain.body], [200, { ok: true }], `${what}: a plain answer`);
  assert.ok(plain.wrote.includes("surveyAnswers/(new)") && !plain.wrote.includes("kairosChoices/"), `${what}: ${plain.wrote.slice(0, 300)}`);
  for (const kairos of [false, true]) {
    const crafted = await writesOfAnswer(prepare, { kairos });
    assert.deepEqual([crafted.status, crafted.body], [200, { ok: true }], `${what}: ${kairos}`);
    assert.equal(crafted.wrote, plain.wrote, `${what}: an answer carrying ${kairos} stored other than the same answer without it`);
  }
}

describe("6. no survey draws a Kairos box, and an answer to one never sets a Kairos choice", () => {
  test("the intake's survey: no box on its page, a crafted choice dropped and the answer kept as a plain one, no choice kept", async () => {
    const id = await sentTo(TERM, INTAKE);
    const screen = await screenOf(id, "mo");
    assert.equal(screen.state, "open", JSON.stringify(screen));
    assert.ok(!("kairos" in screen.survey), "a course's own survey drew the Kairos box");
    await assertChoiceDropped(async () => ({ id: await sentTo(TERM, INTAKE), uid: "mo" }), "the intake's survey");
    assert.equal(world.db.read("kairosChoices/mo"), undefined, "an answer to a course's own survey set the Kairos choice");
  });

  const firstOf = (id) => world.db.paths().filter((path) => path.startsWith(`surveyPeople/${id}__`)).map((path) => world.db.read(path).respondent.uid).sort()[0];

  test("a combined form's survey: no box either, a crafted choice dropped and the answer kept as a plain one, no choice kept", async () => {
    const id = await sentTo(ROUND, AGI);
    const uid = firstOf(id);
    assert.ok(uid, "Autumn's survey reached nobody");
    const screen = await screenOf(id, uid);
    assert.equal(screen.state, "open", JSON.stringify(screen));
    assert.ok(!("kairos" in screen.survey), "a combined form's survey drew the Kairos box");
    await assertChoiceDropped(async () => {
      const made = await sentTo(ROUND, AGI);
      return { id: made, uid: firstOf(made) };
    }, "a combined form's survey");
    assert.equal(world.db.read(`kairosChoices/${uid}`), undefined, "an answer to a combined form's survey set the Kairos choice");
  });

  // A survey left open after its term is destroyed, of either kind, draws no box and takes no choice either.
  for (const [kind, roundId, programmeId, first] of [
    ["a per-course term", TERM, INTAKE, () => "mo"],
    ["a combined form", ROUND, AGI, firstOf],
  ]) {
    test(`a survey of ${kind} since destroyed: no box on its page, a crafted choice dropped and the answer kept as a plain one, no choice changed`, async () => {
      /** The survey made and sent, then its term destroyed; who answers it. */
      const destroyed = async () => {
        const id = await sentTo(roundId, programmeId);
        const uid = first(id);
        assert.ok(uid, "the survey reached nobody");
        await world.db.collection("admissionRounds").doc(roundId).delete();
        assert.equal(world.db.read(`admissionRounds/${roundId}`), undefined, "the term is still there");
        return { id, uid };
      };
      const { id, uid } = await destroyed();
      const screen = await screenOf(id, uid);
      assert.equal(screen.state, "open", JSON.stringify(screen));
      assert.ok(!("kairos" in screen.survey), "a survey whose term is gone drew the Kairos box");
      await assertChoiceDropped(destroyed, `a survey of ${kind} since destroyed`);
    });
  }
});

// ---------------------------------------------------------------------------
// 7. A course's own leaving survey, made and opened with the course
// ---------------------------------------------------------------------------

/** A course's own leaving survey's questions, in the words the owner approved for it. */
const COURSE_LEAVING = [
  ["q_leave_why", "multipleChoice", "What got in the way?", ""],
  ["q_leave_stay", "longText", "What would have helped?", "Anything we could change, however small."],
  ["q_leave_again", "singleChoice", "Would you take part in a NAISI programme again?", ""],
];
const questionsOf = (items) => lib.items.surveyQuestionsOf(items).map((question) => [question.id, question.type, question.title, question.hint ?? ""]);
const ensure = (intakeId = INTAKE) => lib.courseLeaving.ensureCourseLeavingSurvey(world.db, { termId: TERM, intakeId }, new Date());
const settle = async () => {
  for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

describe("7. a course's own leaving survey: the approved words, made and opened with the course, emailing nobody", () => {
  test("its questions: the first two reworded, the third and every option the programme's; a combined form's keeps its own", () => {
    const course = lib.templates.courseLeavingItems();
    assert.deepEqual(questionsOf(course), COURSE_LEAVING);
    const programme = lib.templates.templateItems("leaving", "fellowship", null);
    assert.deepEqual(questionsOf(programme).map((question) => question[2]), ["What made you leave?", "What would have helped you stay?", "Would you take part in a NAISI programme again?"]);
    const [why, , again] = lib.items.surveyQuestionsOf(course);
    const [programmeWhy, , programmeAgain] = lib.items.surveyQuestionsOf(programme);
    assert.deepEqual(why.options, programmeWhy.options);
    assert.deepEqual(why.options.map((option) => option.label), [
      "I didn’t have enough time",
      "The session times stopped working for me",
      "It wasn’t what I expected",
      "The reading or the pace was too much",
      "My group didn’t work for me",
      "Something outside the programme",
      "Something else",
    ]);
    assert.deepEqual(again, programmeAgain);
    assert.deepEqual(lib.items.missingRequired(course, {}), lib.items.missingRequired(programme, {}), "the two ask for answers differently");
  });

  test("made with the course: adding a course to the term makes its leaving survey, as the site, waiting while the course cannot be dated; a second call makes nothing; nobody is emailed", async () => {
    world.db.poke(`courses/${COURSE.tais}`, { kind: "fellowship" });
    const added = await call("zach", R.addCourse.POST, { roundId: TERM }, { body: { courseId: COURSE.tais, startFromLastIntake: false } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    const { intakeId, runId } = added.body;
    const survey = world.db.read(`surveys/${lib.courseLeaving.courseLeavingSurveyId(TERM, intakeId)}`);
    assert.ok(survey, "adding the course made no leaving survey");
    assert.deepEqual(
      [survey.kind, survey.audience, survey.roundId, survey.runId, survey.createdByUid, survey.firstSentAt, survey.namesOffOn, survey.closesAt],
      ["leaving", { kind: "leaving", roundId: TERM, programmeId: intakeId }, TERM, runId, "", null, null, null],
    );
    assert.deepEqual(questionsOf(survey.items), COURSE_LEAVING);
    assert.equal(world.mail.length, 0, "making the course's leaving survey emailed somebody");
    const before = everything();
    assert.equal(await ensure(intakeId), "waiting");
    assert.equal(everything(), before, "a second call wrote something");
  });

  test("by its first leaving: a course whose record was made before has its leaving survey made and opened as the first person leaves, and that person is reached by it", async () => {
    world.db.seed(`courseApplications/${SPRING}__mo`, { runId: SPRING, courseId: COURSE.agi, uid: "mo", displayName: "Mo Lindgren", status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE } });
    const id = lib.courseLeaving.courseLeavingSurveyId(TERM, INTAKE);
    assert.equal(world.db.read(`surveys/${id}`), undefined, "the course had a leaving survey already");
    const left = await call("mo", R.enrol.DELETE, { runId: SPRING }, { body: { confirmName: world.db.read(`courseRuns/${SPRING}`).courseTitle, reason: null }, course: true });
    assert.equal(left.status, 200, JSON.stringify(left.body));
    await settle();
    const survey = world.db.read(`surveys/${id}`);
    assert.ok(survey?.firstSentAt, "the first leaving did not open the course's leaving survey");
    assert.match(survey.namesOffOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual([survey.createdByUid, survey.reached, questionsOf(survey.items)], ["", 1, COURSE_LEAVING]);
    assert.equal(world.db.read(`surveyPeople/${id}__mo`)?.respondent?.uid, "mo", "the person leaving was not reached by it");
    // Only the leaving email, to the person who left: making and opening the survey emailed nobody.
    assert.deepEqual([...new Set(world.mail.map((message) => message.to))], ["mo@example.com"]);
    const before = everything();
    assert.equal(await ensure(), "open");
    assert.equal(everything(), before, "a second call wrote something");

    // At its top, the approved line: the admins with the name, the course's lead without it.
    const screen = await screenOf(id, "mo");
    assert.equal(screen.state, "open", JSON.stringify(screen));
    assert.equal(
      screen.survey.box.points[0],
      "NAISI’s admins read your answers with your name. Tess, who leads AGI Strategy, reads them without it; on a small course they may be able to tell whose they are.",
    );
    const box = screen.survey.box.points.join(" ");
    for (const older of ["Only NAISI’s admins can see who said what.", "sees totals and comments, never names."]) assert.ok(!box.includes(older), older);
    assert.ok(!("kairos" in screen.survey));
  });

  test("an admin's New survey makes it at the same id, from the same words; the next leaving opens it; a second making is refused", async () => {
    const made = await call("zach", R.create.POST, {}, { body: { roundId: TERM, programmeId: INTAKE, stage: "leaving" } });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const id = lib.courseLeaving.courseLeavingSurveyId(TERM, INTAKE);
    assert.equal(made.body.survey.id, id);
    assert.deepEqual([questionsOf(world.db.read(`surveys/${id}`).items), world.db.read(`surveys/${id}`).firstSentAt], [COURSE_LEAVING, null]);
    assert.equal(await ensure(), "opened");
    assert.ok(world.db.read(`surveys/${id}`).firstSentAt, "not opened");
    assert.deepEqual(short(await call("zach", R.create.POST, {}, { body: { roundId: TERM, programmeId: INTAKE, stage: "leaving" } })), [409, "It has its leaving survey already."]);
    assert.equal(world.mail.length, 0, "making or opening it emailed somebody");
  });
});

// ---------------------------------------------------------------------------
// 8. A course's own survey's card, on each of the person's own pages
// ---------------------------------------------------------------------------

// Home's page is not drawn here: its module graph is too large for this world's loader. Home hands the answer of
// `surveysWaitingFor` straight to its cards, as My programmes does (held in
// tests/applications-place-in-the-member-area.test.mjs), so Home is asked through that one reader.
const waiting = await loadTs(join("lib", "surveys", "waiting.ts"));
const PAGES = {
  learn: (await loadTs(join("app", "(app)", "learn", "page.tsx"))).default,
  week: (await loadTs(join("app", "(app)", "learn", "[runId]", "weeks", "[n]", "page.tsx"))).default,
  run: (await loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default,
};

/**
 * A server page called as `who`, and the element it hands back, never drawn: what the page's own code decided. A
 * page that sends them elsewhere (somebody who left is sent off the course's pages) hands back nothing.
 */
async function pageAs(who, Page, params = {}) {
  world.user = w.sessionFor(who);
  world.course = true;
  try {
    return await Page({ params: Promise.resolve(params), searchParams: Promise.resolve({}) });
  } catch (err) {
    if (err?.message === "NEXT_REDIRECT") return { redirectedTo: err.to ?? "" };
    throw err;
  } finally {
    world.course = false;
  }
}

/** The survey cards each of the person's own pages hands its component: Home (by its reader), My programmes, week 1 and the course's own page. */
const cardsOn = {
  home: async (uid) => (await waiting.surveysWaitingFor(world.db, { uid }, new Date())).map((card) => card.surveyId),
  learn: async (uid) => ((await pageAs(uid, PAGES.learn))?.props?.surveys ?? []).map((card) => card.surveyId),
  week: async (uid) => [(await pageAs(uid, PAGES.week, { runId: SPRING, n: "1" }))?.props?.survey?.surveyId].filter(Boolean),
  end: async (uid) => {
    const end = (await pageAs(uid, PAGES.run, { runId: SPRING }))?.props?.endSurvey ?? null;
    return end?.state === "open" ? [end.card.surveyId] : [];
  },
};

/** After a survey was sent: Gwen left, Lena was taken off, and Paula said she can't make it on her own record. */
function placesEndedSinceTheSend() {
  world.db.poke(`courseEnrolments/${SPRING}__gwen`, { status: "withdrawn" });
  world.db.poke(`courseEnrolments/${SPRING}__lena`, { status: "removed" });
  world.db.seed(`intakeApplications/${lib.collections.intakeApplicationId(TERM, INTAKE, "paula")}`, {
    via: "form",
    result: { outcome: "accept", sentAt: TOLD_ON },
    reply: { answer: "cannot", at: TOLD_ON },
  });
}

describe("8. a course's own survey's card, for the person whose place it is, on each of their own pages", () => {
  test("the survey before it: Home, My programmes and week 1's page draw its card for somebody holding a place, and for nobody who left, was taken off or gave the place back", async () => {
    world.db.seed(`courseRuns/${SPRING}/weeks/w01`, { ...world.db.read(`courseRuns/${RUN.agi}/weeks/w01`), weekNumber: 1, published: true, ready: true });
    const id = await sentTo(TERM, INTAKE);
    for (const uid of ["mo", "gwen", "lena", "paula"]) assert.ok(world.db.read(`surveyPeople/${id}__${uid}`), `${uid} was not sent it`);
    placesEndedSinceTheSend();
    for (const page of ["home", "learn", "week"]) {
      assert.deepEqual(await cardsOn[page]("mo"), [id], `${page}: no card for somebody holding a place`);
      for (const uid of ["gwen", "lena", "paula"]) assert.deepEqual(await cardsOn[page](uid), [], `${page}: a card for ${uid}`);
    }
    // Their own application holding the place, and their seat live: the card again.
    world.db.seed(`intakeApplications/${lib.collections.intakeApplicationId(TERM, INTAKE, "mo")}`, { via: "form", result: { outcome: "accept", sentAt: TOLD_ON }, reply: { answer: "coming", at: TOLD_ON } });
    assert.deepEqual(await cardsOn.home("mo"), [id]);
  });

  test("the survey at the end: the course's own page, once it is over, draws its card for somebody holding a place, and for nobody who left, was taken off or gave the place back", async () => {
    const before = (await make("zach", INTAKE, "before")).body.survey.id;
    const lastDay = world.db.read(`surveys/${before}`).namesOffOn.replace(/^(\d{4})/, (year) => String(Number(year) - 2));
    // The day after the course's last session, at noon in London.
    const after = new Date(`${lastDay}T12:00:00Z`);
    after.setUTCDate(after.getUTCDate() + 1);
    at(after);
    const closesOn = new Date(after.getTime() + 7 * 86400000).toISOString().slice(0, 10);
    const made = await call("zach", R.create.POST, {}, { body: { roundId: TERM, programmeId: INTAKE, stage: "after", closesOn } });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const id = made.body.survey.id;
    assert.equal((await call("zach", R.test.POST, { surveyId: id }, { body: { email: "survey" } })).status, 200);
    const count = (await call("zach", R.send.POST, { surveyId: id }, { body: { to: "everyone", emails: 0 } })).body.emails;
    assert.equal((await call("zach", R.send.POST, { surveyId: id }, { body: { to: "everyone", emails: count } })).status, 200);
    for (const uid of ["mo", "gwen", "lena", "paula"]) assert.ok(world.db.read(`surveyPeople/${id}__${uid}`), `${uid} was not sent it`);
    placesEndedSinceTheSend();
    assert.deepEqual(await cardsOn.end("mo"), [id], "no card for somebody holding a place");
    assert.deepEqual(await cardsOn.home("mo"), [id], "Home: no card for somebody holding a place");
    for (const uid of ["gwen", "lena", "paula"]) {
      assert.deepEqual(await cardsOn.end(uid), [], `a card for ${uid}`);
      assert.deepEqual(await cardsOn.home(uid), [], `Home: a card for ${uid}`);
    }
  });

  test("Home in the course's last week: somebody holding a place with no group yet keeps the end survey's card at the top, since the course's own cards never draw it for them", async () => {
    const { endSurveyOnHome, lastWeekOnHome } = await loadTs(join("lib", "courses", "programmeEnd.ts"));
    const end = { surveyId: "end-survey", runId: SPRING, kind: "after" };
    const lastWeek = { phase: "running", weekNumber: 8 };
    const place = { runId: SPRING, membership: "place", currentWeek: lastWeek, totalWeeks: 8 };
    const learner = { ...place, membership: "enrolled" };
    // A place with no group: the card stays at the top, and the programme's own cards are not in their last week.
    assert.deepEqual(endSurveyOnHome([end], place), { top: [end], programme: null });
    assert.equal(lastWeekOnHome(place), false);
    // Somebody in a group, as before: it moves to the programme's cards, which are in their last week and draw it.
    assert.deepEqual(endSurveyOnHome([end], learner), { top: [], programme: end });
    assert.equal(lastWeekOnHome(learner), true);
    // Both halves of Home ask the one question.
    const home = readFileSync(join(REPO_ROOT, "src", "app", "(app)", "dashboard", "HomeProgramme.tsx"), "utf8");
    assert.match(home, /const lastWeek = lastWeekOnHome\(entry\);/);
  });
});

// ---------------------------------------------------------------------------
// 5. Every reader of terms says which kind it reads
// ---------------------------------------------------------------------------

/**
 * EVERY CALL OF `listForms` (the combined forms alone) AND `listTermsForHub`
 * (both kinds of term) under the surveys, the scheduler's jobs and Kairos,
 * by file and name, with why it reads that kind. A new survey reader is a
 * conversation: it fails here until it says which kind it reads.
 */
const TERM_READERS = new Map([
  ["src/lib/surveys/create.ts listTermsForHub", "New survey lists every programme and every intake, and an intake's surveys are made as a programme's"],
  ["src/lib/surveys/hub/load.ts listTermsForHub", "Run NAISI's surveys name each card by its term, an intake's among them; the term the tab opens on is chosen from the combined forms alone"],
  ["src/lib/scheduler/jobs/surveyCheckInWeeks.ts listTermsForHub", "an intake's weeks of check-ins are fixed as a programme's, so the job reads the runs both kinds name"],
  ["src/lib/surveys/publicNumbersLoad.ts listForms", "public numbers are made for a combined form's programmes alone: nobody has asked for an intake's"],
  ["src/lib/surveys/term/load.ts listForms", "This term in numbers is drawn for a combined form alone: nobody has asked for a per-course term's"],
  ["src/lib/kairos/programmes.ts listForms", "nothing goes to Kairos automatically for a course of a per-course term, so the report lists the combined forms alone"],
  ["src/lib/scheduler/jobs/applicationInvitationReminders.ts listForms", "the job's own function of that name: invitations are a combined form's, and it reads the combined forms alone"],
  ["src/lib/scheduler/jobs/applicationPlaceConfirmations.ts listForms", "the job's own function of that name: asking people to confirm a place is a combined form's, and it reads the combined forms alone"],
]);

const SCANNED = ["src/lib/surveys", "src/lib/scheduler/jobs", "src/lib/kairos"];

describe("5. every reader of terms under the surveys, the jobs and Kairos says which kind it reads", () => {
  test("each call of listForms and listTermsForHub is listed with its reason, and each entry is a call that is there", () => {
    const found = new Set();
    for (const root of SCANNED) {
      for (const file of walkSource(join(REPO_ROOT, root))) {
        const code = stripSource(readFileSync(file, "utf8"));
        const path = relative(REPO_ROOT, file).split("\\").join("/");
        for (const name of ["listForms", "listTermsForHub"]) {
          if (new RegExp(`\\b${name}\\s*\\(`).test(code)) found.add(`${path} ${name}`);
        }
      }
    }
    for (const key of found) assert.ok(TERM_READERS.has(key), `${key} reads terms and does not say which kind, or why`);
    for (const [key, why] of TERM_READERS) {
      assert.ok(found.has(key), `${key} is listed but makes no such call`);
      assert.ok(why.length > 20, `${key} gives no reason`);
    }
  });
});
