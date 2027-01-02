/**
 * AN INTAKE'S FIRST WEEK ON TODAY'S PAGES: every choice a person taking part
 * makes about a session, every press a facilitator makes on a register, cover,
 * the requests that reach the intake's lead, and the three register jobs,
 * driven on the run an intake of a per-course term names, each from the
 * person's own press to its end, with every email counted.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: Autumn's AGI Strategy
 * programme names its run and Claudia leads it; the AGI Strategy intake of
 * Spring 2027 names the AGI course's Spring run, Tess leads it and Lloyd
 * reviews it; the term's other intake is Nadia's, on a run of its own. On the
 * Spring run, Spring Tuesdays (Fern facilitates; Mo and Gwen told, Keira
 * placed and not told, Milo left, Noor taken off) and Spring Thursdays (Kai
 * facilitates; Paula and Lena told). The run's first week starts Mon 8 Feb
 * 2027; Spring Tuesdays meets at 6pm on Tue 9 Feb and Spring Thursdays at 6pm
 * on Thu 11 Feb, for two hours each. The run has had its first offer, so it
 * takes applications (`applications-open`), which is where an intake's run
 * stands once people are on it.
 *
 * Held, each as the readers the Autumn suites of that surface use:
 *
 *  1. THE REQUESTS AN INTAKE'S LEAD IS TOLD ARE WAITING ARE ON THEIR LIST: a
 *     facilitator's request to correct a finished register reaches the
 *     intake's lead's Requests page, narrowed to the intake's run or not, and
 *     the number on the intake's home is the number of rows, for every kind
 *     of request the list carries; the lead of the term's other intake and
 *     an Autumn lead see none of them; the lead decides it.
 *  2. A REGISTER, TAKEN AND FINISHED by the group's facilitator.
 *  3. THE CHECK-IN CARD is offered on the intake's register in the
 *     session's last minutes, counting the rows Publish has told, and the
 *     press opens it for the one marked there and emails them; an Autumn
 *     facilitator is offered it as before.
 *  4. A VISIT to another group's session for one week, asked by a member and
 *     approved by an admin.
 *  5. JOINING ONLINE, said by a member.
 *  6. EXCUSED, asked by a member and approved by an admin; "Can't make it" on
 *     the spot, refused to a member and said by a facilitator who holds a
 *     place in the group they facilitate.
 *  7. A CHANGE OF GROUP FOR GOOD, asked by a member and approved by an admin.
 *  8. COVER: the intake's lead gives a session to somebody, who opens and
 *     takes its register and writes its report.
 *  9. THE JOBS: the register reminder, the unmarked registers card and the
 *     next week's email find the intake's run, its lead and its facilitators;
 *     a covered register's reminder chases whoever gave the session.
 * 10. WHO READS WHAT, on the member's and facilitator's own pages: the lines
 *     that say who reads somebody's work name the intake's lead, who reads
 *     it, in the words an Autumn page uses.
 *
 * This suite does not assert on any reason's words for a missed week: it pins
 * that the request and the excusal stand, not what was said.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  INTAKE,
  PERSONAS,
  RUN,
  SPRING,
  TERM,
  THURSDAYS,
  TUESDAYS,
  intakeHubSeed,
} from "./lib/intakeHubWorld.mjs";
import { B, makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";

/** Mon 8 Feb 2027, noon in London: the first day of the Spring run's first week. */
const MONDAY = new Date("2027-02-08T12:00:00Z");
/** Tue 9 Feb 2027, 7:30pm: Spring Tuesdays' first session, half an hour before it ends. */
const DURING_TUESDAY = new Date("2027-02-09T19:30:00Z");
/** Wed 10 Feb 2027, 10am: the morning after Spring Tuesdays' first session. */
const WEDNESDAY = new Date("2027-02-10T10:00:00Z");

mock.timers.enable({ apis: ["Date"], now: MONDAY });

/**
 * The Admin SDK's sentinels, a `Timestamp` that hands back the Date it was
 * given, and the `FieldPath` the scheduler's cursors name, read by the store
 * as the dotted path it names (as `tests/lib/registerWorld.mjs` has it).
 */
const FIRESTORE =
  FIELD_VALUE_STUB.replace(
    "export class Timestamp {}",
    "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }",
  ) + " export class FieldPath extends String { constructor(...segments) { super(segments.join('.')); } }";

const w = await makeWeeksTabWorld("__intakeFirstWeek", [["firebase-admin/firestore", FIRESTORE]]);
const { world, call, courseRoute, loadTs, sessionOf } = w;

const R = {
  register: await courseRoute("groups", "[groupId]", "attendance"),
  push: await courseRoute("groups", "[groupId]", "attendance", "push"),
  correction: await courseRoute("groups", "[groupId]", "attendance", "requests"),
  cover: await courseRoute("groups", "[groupId]", "attendance", "cover"),
  checkIn: await courseRoute("groups", "[groupId]", "check-in"),
  report: await courseRoute("groups", "[groupId]", "session-report"),
  online: await courseRoute("groups", "[groupId]", "joining-online"),
  excused: await courseRoute("groups", "[groupId]", "excused"),
  cantMakeIt: await courseRoute("groups", "[groupId]", "cant-make-it"),
  visit: await courseRoute("runs", "[runId]", "requests", "visit"),
  move: await courseRoute("runs", "[runId]", "requests", "move"),
  approve: await courseRoute("requests", "[requestId]", "approve"),
  take: await courseRoute("requests", "[requestId]", "take"),
  excusedApprove: await courseRoute("requests", "[requestId]", "excused", "approve"),
  visitApprove: await courseRoute("requests", "[requestId]", "visit", "approve"),
  moveApprove: await courseRoute("requests", "[requestId]", "move", "approve"),
};
const requestsLoad = await loadTs(join("lib", "courses", "requests", "load.ts"));
const requestsHome = await loadTs(join("lib", "courses", "requests", "home.ts"));
const { openByKind } = await loadTs(join("lib", "courses", "requests", "kinds.ts"));
const { loadVisitRequestPage } = await loadTs(join("lib", "courses", "visitRequest", "page.ts"));
const { loadMoveRequestPage } = await loadTs(join("lib", "courses", "moveRequest", "page.ts"));
const { loadExcusedRequestPage } = await loadTs(join("lib", "courses", "excused", "page.ts"));
const { NO_MORE_REQUESTS } = await loadTs(join("lib", "courses", "fourChoices", "words.ts"));
const { askForVisit } = await loadTs(join("lib", "courses", "visitRequest", "ask.ts"));
const { parseVisitAsk } = await loadTs(join("lib", "courses", "visitRequest", "model.ts"));
const { askToBeExcused } = await loadTs(join("lib", "courses", "excused", "ask.ts"));
const { readCourse } = await loadTs(join("lib", "courses", "fourChoices", "intake.ts"));
const { parseAsk } = await loadTs(join("lib", "courses", "excused", "model.ts"));

/**
 * A request stored before an intake's course stopped taking new ones (its two
 * routes now answer 409): written by the ask itself, past the route, so what
 * stored requests still do (listed, counted, decided) is held.
 *
 * CHANGED ON PURPOSE: the request to be excused is now refused by the ask
 * itself on an intake's course, at any group's address (a reason is never
 * stored by a form the course does not offer). So the stored one is written
 * by the ask as it wrote it before that refusal: handed the course's own read
 * with its naming, and told the course is not an intake's.
 */
async function storedVisitAsk(who, hostGroupId) {
  const outcome = await askForVisit(world.courseDb, sessionOf(who), SPRING, parseVisitAsk({ hostGroupId }).value, new Date());
  assert.ok(outcome.ok, JSON.stringify(outcome));
  return outcome.request.id;
}
async function storedExcusedAsk(who, groupId, body) {
  const read = await readCourse(world.courseDb, SPRING);
  const outcome = await askToBeExcused(world.courseDb, sessionOf(who), groupId, parseAsk(body).value, new Date(), { runId: SPRING, ...read, kind: null });
  assert.ok(outcome.ok, JSON.stringify(outcome));
  return outcome.request.id;
}

const at = (when) => mock.timers.setTime(new Date(when).getTime());
/** Let the work a route left running after its answer (its email) finish. */
async function settle() {
  for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
}
/** One request to a course route, as `who`. */
const ask = (who, handler, params, { body, viewAs = false, query = "" } = {}) => call(who, handler, params, { body, course: true, viewAs, query });
const everything = () => w.everything();
const read = (path) => world.db.read(path);
/** Who was emailed, by uid, in the order sent. */
const mailed = () => world.mail.map((message) => String(message.to).split("@")[0]);
const registerPath = (groupId, week, runId = SPRING) => `courseAttendance/${runId}__${groupId}__w0${week}`;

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

/** Spring's first week, with its run on: the intake's world, the run taking applications, Nadia admitted by the admissions pages' gate. */
function firstWeekSeed() {
  const seed = intakeHubSeed();
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], status: "applications-open" };
  return seed;
}

function start(seed = firstWeekSeed()) {
  at(MONDAY);
  w.reset(seed);
  // Nadia is named on the term, so the admissions pages' gate admits Nadia as it does the other leads.
  world.db.poke("users/nadia", { admissionsReviewer: true });
}

beforeEach(() => start());

/** Spring Tuesdays' first register, marked by Fern during the session: Mo there, Gwen not. */
async function tuesdayTaken() {
  at(DURING_TUESDAY);
  takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "fern");
  const marked = await ask("fern", R.register.POST, { groupId: TUESDAYS }, {
    body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }, { uid: "gwen", status: "absent" }] },
  });
  assert.equal(marked.status, 200, JSON.stringify(marked.body));
}

/** And finished by Fern the next morning. */
async function tuesdayFinished() {
  await tuesdayTaken();
  at(WEDNESDAY);
  const finished = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
  assert.equal(finished.status, 200, JSON.stringify(finished.body));
  await settle();
  world.mail.length = 0;
}

/** Fern asks for Gwen's line to say In the room, and the request's id. */
async function fernAsksToCorrect() {
  const asked = await ask("fern", R.correction.POST, { groupId: TUESDAYS }, {
    body: { weekNumber: 1, uid: "gwen", to: { status: "present" }, reason: "Gwen signed the sheet late." },
  });
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  return asked.body.request.id;
}

// ---------------------------------------------------------------------------
// 1. The requests an intake's lead is told are waiting
// ---------------------------------------------------------------------------

describe("1. a correction request on the intake's run reaches the intake's lead's list, and the count on the intake's home is the list", () => {
  test("the request is written on the intake's run with the intake's ids, and nobody is emailed", async () => {
    await tuesdayFinished();
    const id = await fernAsksToCorrect();
    const doc = read(`courseRequests/${id}`);
    assert.deepEqual([doc.kind, doc.runId, doc.groupId, doc.sessionKey, doc.subjectUid, doc.askedByUid], ["register-correction", SPRING, TUESDAYS, "w01", "gwen", "fern"]);
    assert.deepEqual([doc.roundId, doc.programmeId], [TERM, INTAKE], "the request names the intake that names the run");
    await settle();
    assert.deepEqual(world.mail, [], "a request emails nobody");
  });

  test("the intake's lead lists it, narrowed to the intake's run and not, under the intake's short name; the number on the intake's home is the number of rows", async () => {
    await tuesdayFinished();
    const id = await fernAsksToCorrect();
    for (const runId of [undefined, SPRING]) {
      const listed = await requestsLoad.loadRequestsPage(world.courseDb, sessionOf("tess"), new Date(), { runId });
      assert.equal(listed.status, "ok", `narrowed to ${runId}`);
      assert.equal(listed.view.viewer, "lead");
      assert.deepEqual(listed.view.rows.map((row) => [row.id, row.kind, row.runId, row.state, row.programme.name]), [[id, "register-correction", SPRING, "waiting", "AGI Strategy"]]);
      if (runId) assert.deepEqual(listed.view.filter, { name: "AGI Strategy" });
    }
    // The count beside Requests on the intake's home, and Home's own count, are the list's.
    const onRun = await requestsHome.requestsWaitingOnRun(world.courseDb, sessionOf("tess"), SPRING, { excused: false });
    const listed = await requestsLoad.loadRequestsPage(world.courseDb, sessionOf("tess"), new Date(), { runId: SPRING });
    assert.equal(onRun, listed.view.counts.waiting + listed.view.counts.handling);
    assert.equal(onRun, 1);
    const home = await requestsHome.requestsWaitingFor(world.courseDb, sessionOf("tess"), new Date());
    assert.deepEqual(home, { count: 1, ...openByKind(listed.view.rows) });
    assert.equal(home.corrections, 1);
    // One request's page opens for the lead.
    assert.equal((await requestsLoad.loadRequestPage(world.courseDb, sessionOf("tess"), id)).status, "ok");
  });

  test("for every kind the list carries, an admin's count on the intake's home is the intake's rows, kind by kind", async () => {
    // A request of each kind an admin's list carries, before the first sessions. CHANGED ON PURPOSE: an
    // intake's course takes no new request to be excused or to go to another session, so those two are
    // stored ones (`storedExcusedAsk`, `storedVisitAsk`); the change of group is the person's own press.
    await storedExcusedAsk("paula", THURSDAYS, { sessionKeys: ["w01"], reason: "Away that day.", inPerson: true, ownOnline: true, otherOnline: true });
    await storedVisitAsk("lena", TUESDAYS);
    const move = await ask("gwen", R.move.POST, { runId: SPRING }, { body: { toGroupId: THURSDAYS, reason: "Tuesdays clash with a lab." } });
    assert.equal(move.status, 200, JSON.stringify(move.body));
    await settle();
    /** The admin's rows of the intake's run, kind by kind, and the count on the intake's home, which is the same. */
    const adminSees = async () => {
      const listed = await requestsLoad.loadRequestsPage(world.courseDb, sessionOf("zach"), new Date(), { runId: SPRING });
      const kinds = openByKind(listed.view.rows);
      const onRun = await requestsHome.requestsWaitingOnRun(world.courseDb, sessionOf("zach"), SPRING, { excused: true });
      assert.equal(onRun, listed.view.rows.length, "the count on the intake's home is the list's");
      // Every row names the intake's short name, never the course's title.
      assert.deepEqual([...new Set(listed.view.rows.map((row) => row.programme.name))], ["AGI Strategy"]);
      return [kinds.corrections, kinds.excused, kinds.visits, kinds.moves];
    };
    assert.deepEqual(await adminSees(), [0, 1, 1, 1]);
    // And a correction, once Spring Tuesdays' first register is finished. By
    // then the visit has closed by itself (its session has passed): off the
    // list and out of the count alike.
    await tuesdayFinished();
    await fernAsksToCorrect();
    assert.deepEqual(await adminSees(), [1, 1, 0, 1]);
    // The intake's lead is counted and listed the corrections and the request to change group, which they
    // decide on their own intake's run: the other two kinds are an admin's.
    const asLead = await requestsLoad.loadRequestsPage(world.courseDb, sessionOf("tess"), new Date(), { runId: SPRING });
    assert.deepEqual(asLead.view.rows.map((row) => row.kind), ["register-correction", "move"]);
    assert.equal(await requestsHome.requestsWaitingOnRun(world.courseDb, sessionOf("tess"), SPRING, { excused: false }), asLead.view.rows.length);
  });

  test("the lead of the term's other intake, an Autumn lead and everybody else see none of them, narrowed or not", async () => {
    await tuesdayFinished();
    const id = await fernAsksToCorrect();
    for (const who of ["nadia", "claudia", "lloyd", "yusuf", "nico", "fern", "kai", "mo"]) {
      for (const runId of [undefined, SPRING]) {
        const listed = await requestsLoad.loadRequestsPage(world.courseDb, sessionOf(who), new Date(), { runId });
        const rows = listed.status === "ok" ? listed.view.rows : [];
        assert.deepEqual(rows, [], `${who}, narrowed to ${runId}`);
      }
      assert.equal(await requestsHome.requestsWaitingOnRun(world.courseDb, sessionOf(who), SPRING), 0, who);
      assert.equal((await requestsLoad.loadRequestPage(world.courseDb, sessionOf(who), id)).status, "none", who);
    }
    // Nadia leads her own intake: her list is there and empty, and narrowed to Tess's run it names nothing.
    const nadia = await requestsLoad.loadRequestsPage(world.courseDb, sessionOf("nadia"), new Date(), { runId: SPRING });
    assert.deepEqual([nadia.status, nadia.view.rows, nadia.view.filter], ["ok", [], { name: null }]);
  });

  test("the intake's lead takes it and approves it: the line is corrected, nobody is emailed; nobody else decides it", async () => {
    await tuesdayFinished();
    const id = await fernAsksToCorrect();
    for (const who of ["nadia", "claudia", "lloyd", "yusuf", "fern", "kai", "mo", "nobody"]) {
      const before = everything();
      const answer = await ask(who, R.approve.POST, { requestId: id }, { body: {} });
      assert.ok([403, 404].includes(answer.status), `${who}: ${answer.status} ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${who}'s refused press wrote something`);
    }
    assert.equal((await ask(null, R.approve.POST, { requestId: id }, { body: {} })).status, 401);
    assert.equal((await ask("tess", R.approve.POST, { requestId: id }, { body: {}, viewAs: true })).status, 403);
    assert.equal((await ask("tess", R.take.POST, { requestId: id }, { body: {} })).status, 200);
    const approved = await ask("tess", R.approve.POST, { requestId: id }, { body: {} });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    await settle();
    assert.equal(read(`courseRequests/${id}`).status, "approved");
    assert.equal(read(`courseRequests/${id}`).decidedByUid, "tess");
    assert.equal(read(registerPath(TUESDAYS, 1)).records.gwen, "present");
    assert.deepEqual(world.mail, []);
    // Decided this week: on the lead's list as done, and counted as waiting by nobody.
    const listed = await requestsLoad.loadRequestsPage(world.courseDb, sessionOf("tess"), new Date(), { runId: SPRING });
    assert.deepEqual(listed.view.rows.map((row) => [row.id, row.state]), [[id, "approved"]]);
    assert.equal(await requestsHome.requestsWaitingOnRun(world.courseDb, sessionOf("tess"), SPRING), 0);
  });
});

// ---------------------------------------------------------------------------
// 2. A register, taken and finished
// ---------------------------------------------------------------------------

/** Who reaches Spring Tuesdays' register and its Finish: its facilitator, the intake's lead and an admin. */
const TAKES_TUESDAYS = ["zach", "tess", "fern"];

describe("2. Spring Tuesdays' first register, taken during the session and finished", () => {
  test("Finish, as every kind of reader: the group's facilitator, the intake's lead and an admin finish it; everybody else is refused and nothing is written or sent", async () => {
    for (const [who, what] of PERSONAS) {
      start();
      await tuesdayTaken();
      at(WEDNESDAY);
      const before = everything();
      const answer = await ask(who, R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
      await settle();
      if (TAKES_TUESDAYS.includes(who)) {
        assert.equal(answer.status, 200, `${what}: ${JSON.stringify(answer.body)}`);
        const stored = read(registerPath(TUESDAYS, 1));
        assert.ok(stored.pushedAt, what);
        assert.equal(stored.pushedByUid, who, what);
        // The mirrors are rebuilt on the intake's run: Mo there, Gwen not.
        assert.equal(read(`courseEnrolments/${SPRING}__mo`).attendance.attendedInFull, 1, what);
        assert.equal(read(`courseEnrolments/${SPRING}__gwen`).attendance.attendedInFull, 0, what);
      } else {
        assert.equal(answer.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(answer.body)}`);
        assert.equal(everything(), before, `${what}: a refused Finish wrote something`);
      }
      assert.deepEqual(world.mail, [], `${what}: Week 2 is not published, so Finish emails nobody`);
    }
  });

  // CHANGED ON PURPOSE with the weekly email of a course of a per-course term: it goes only for a week marked ready,
  // as "This week: ...". A week published and not ready holds it, by this lane and on its schedule (section 9).
  test("Finish with week 2 published and not marked ready emails nobody, and says why; marked ready, it sends This week to the group's told members and nobody else; a view-as session is refused first", async () => {
    const seed = firstWeekSeed();
    seed[`courseRuns/${SPRING}/weeks/w02`] = { ...seed[`courseRuns/${RUN.agi}/weeks/w02`], published: true, ready: false };
    start(seed);
    await tuesdayTaken();
    at(WEDNESDAY);
    const held = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(held.status, 200, JSON.stringify(held.body));
    await settle();
    assert.deepEqual(world.mail, [], "a week not marked ready emails nobody");
    assert.ok(JSON.stringify(held.body).includes("Week 2 isn’t marked ready yet, so nobody was emailed."), JSON.stringify(held.body));
    start({ ...seed, [`courseRuns/${SPRING}/weeks/w02`]: { ...seed[`courseRuns/${SPRING}/weeks/w02`], ready: true } });
    await tuesdayTaken();
    at(WEDNESDAY);
    const before = everything();
    assert.equal((await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 }, viewAs: true })).status, 403);
    assert.equal(everything(), before, "a view-as Finish wrote something");
    const answer = await ask("fern", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    await settle();
    // Mo and Gwen, told their group: never Keira (not told), Milo (left), Noor (taken off), the facilitator or anybody on Thursdays.
    assert.deepEqual(mailed().sort(), ["gwen", "mo"]);
    // In the per-course term's words, from the one function.
    const title = read(`courseRuns/${SPRING}/weeks/w02`).title;
    for (const message of world.mail) assert.equal(message.subject, title ? `This week: ${title}` : "This week: week 2");
  });
});

// ---------------------------------------------------------------------------
// 3. The check-in card
// ---------------------------------------------------------------------------

// CHANGED ON PURPOSE with check-ins for an intake: the opener opens one on a run an intake names as on a programme's,
// so the card is offered on the intake's register and the press opens it.
describe("3. the check-in card is offered on the intake's register, as Autumn's is", () => {
  test("Spring Tuesdays' facilitator and an admin, in the session's last minutes with the register taken: the card counts the told rows; the press opens it for the one marked there and emails them", async () => {
    await tuesdayTaken();
    for (const who of ["fern", "zach"]) {
      const answer = await ask(who, R.checkIn.GET, { groupId: TUESDAYS }, { query: "?session=w01" });
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      assert.equal(answer.body.card?.state, "ready", `${who}: ${JSON.stringify(answer.body)}`);
      // Mo and Gwen, told their group: never Keira (not told), Milo (left), Noor (taken off) or the facilitator.
      assert.deepEqual(answer.body.card.counted, ["gwen", "mo"], who);
    }
    const pressed = await ask("fern", R.checkIn.POST, { groupId: TUESDAYS }, { body: { session: "w01", people: 1 } });
    assert.deepEqual(pressed.body, { ok: true, people: 1, emailed: 1, failed: 0, noAddress: 0 }, JSON.stringify(pressed.body));
    assert.deepEqual(world.mail.map((message) => [message.to, message.surface]), [["mo@example.com", "course-check-in"]]);
    const card = await ask("fern", R.checkIn.GET, { groupId: TUESDAYS }, { query: "?session=w01" });
    assert.equal(card.body.card?.state, "open", JSON.stringify(card.body));
  });

  // Somebody asked to accept their group who has not accepted it is no row of the register a facilitator reads, so
  // a check-in, which reaches the told rows marked there, neither counts nor emails them, whoever marked them.
  for (const presser of ["fern", "zach"]) {
    test(`a seat asked to accept its group and not yet accepted, marked there by an admin: not counted on the card and not emailed by ${presser === "fern" ? "the facilitator's" : "an admin's"} press`, async () => {
      start();
      world.db.poke(`courseEnrolments/${SPRING}__gwen`, { groupReplyBy: "2027-02-18" });
      at(DURING_TUESDAY);
      takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "fern");
      const marked = await ask("zach", R.register.POST, { groupId: TUESDAYS }, {
        body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }, { uid: "gwen", status: "present" }] },
      });
      assert.equal(marked.status, 200, JSON.stringify(marked.body));
      for (const who of ["fern", "zach"]) {
        const answer = await ask(who, R.checkIn.GET, { groupId: TUESDAYS }, { query: "?session=w01" });
        assert.equal(answer.body.card?.state, "ready", `${who}: ${JSON.stringify(answer.body)}`);
        assert.deepEqual(answer.body.card.counted, ["mo"], `${who}: the asked seat was counted`);
      }
      const pressed = await ask(presser, R.checkIn.POST, { groupId: TUESDAYS }, { body: { session: "w01", people: 1 } });
      assert.deepEqual(pressed.body, { ok: true, people: 1, emailed: 1, failed: 0, noAddress: 0 }, JSON.stringify(pressed.body));
      await settle();
      assert.deepEqual(mailed(), ["mo"], "the asked seat was emailed");
    });
  }

  test("when the terms cannot be read, nobody is offered the card, on the intake's run or Autumn's; the register answers, the failure is logged, and the press opens nothing", async () => {
    await tuesdayTaken();
    at(new Date("2026-11-17T19:30:00Z"));
    assert.equal((await ask("rahul", R.register.POST, { groupId: B }, { body: { weekNumber: 3, marks: [{ uid: "chloe", status: "present" }] } })).status, 200);
    at(DURING_TUESDAY);
    const logged = mock.method(console, "error", () => {});
    const real = world.courseDb.collection;
    world.courseDb.collection = function (name, ...rest) {
      if (name === "admissionRounds") throw new Error("the terms could not be read");
      return real.call(this, name, ...rest);
    };
    try {
      const spring = await ask("fern", R.checkIn.GET, { groupId: TUESDAYS }, { query: "?session=w01" });
      assert.equal(spring.status, 200, JSON.stringify(spring.body));
      assert.equal(spring.body.card, null);
      at(new Date("2026-11-17T19:30:00Z"));
      const autumn = await ask("rahul", R.checkIn.GET, { groupId: B }, { query: "?session=w03" });
      assert.equal(autumn.status, 200, JSON.stringify(autumn.body));
      assert.equal(autumn.body.card, null);
      const said = logged.mock.calls.map((each) => String(each.arguments[0]));
      assert.deepEqual(said.filter((line) => line.startsWith("[check-ins] could not read")).length, 2, JSON.stringify(said));
      at(DURING_TUESDAY);
      const before = everything();
      const pressed = await ask("fern", R.checkIn.POST, { groupId: TUESDAYS }, { body: { session: "w01", people: 1 } });
      assert.notEqual(pressed.status, 200, JSON.stringify(pressed.body));
      assert.equal(everything(), before, "a press wrote something");
      await settle();
      assert.deepEqual(world.mail, []);
    } finally {
      world.courseDb.collection = real;
      logged.mock.restore();
    }
  });

  test("an Autumn facilitator, in their session's last minutes with the register taken, is offered the card exactly as before", async () => {
    at(new Date("2026-11-17T19:30:00Z"));
    const marked = await ask("rahul", R.register.POST, { groupId: B }, { body: { weekNumber: 3, marks: [{ uid: "chloe", status: "present" }] } });
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
    const answer = await ask("rahul", R.checkIn.GET, { groupId: B }, { query: "?session=w03" });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(answer.body.card?.state, "ready", JSON.stringify(answer.body));
    assert.ok(answer.body.card.counted.includes("chloe"));
  });
});

// ---------------------------------------------------------------------------
// 4. A visit to another group's session for one week
// ---------------------------------------------------------------------------

/** Every persona but the one who may, for a sweep of a press nobody else may make. */
const everybodyBut = (...allowed) => PERSONAS.filter(([who]) => !allowed.includes(who));

// CHANGED ON PURPOSE: an intake's course takes no new request to go to another session (the person goes
// from their session card, `POST /api/courses/runs/[runId]/swap`); a request stored before is still decided.
describe("4. Mo asks to go to Spring Thursdays' session in week 1, and an admin approves it", () => {
  test("the ask, as every kind of reader: Mo is told there is no need to ask, and nothing is written or sent; everybody else is refused as before", async () => {
    for (const [who, what] of everybodyBut("mo")) {
      const before = everything();
      const answer = await ask(who, R.visit.POST, { runId: SPRING }, { body: { hostGroupId: THURSDAYS } });
      await settle();
      assert.equal(answer.status, who === null ? 401 : 404, `${what}: ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refused ask wrote something`);
      assert.deepEqual(world.mail, [], what);
    }
    assert.equal((await ask("mo", R.visit.POST, { runId: SPRING }, { body: { hostGroupId: THURSDAYS }, viewAs: true })).status, 403);
    const before = everything();
    const answer = await ask("mo", R.visit.POST, { runId: SPRING }, { body: { hostGroupId: THURSDAYS } });
    await settle();
    assert.deepEqual([answer.status, answer.body.error], [409, NO_MORE_REQUESTS]);
    assert.equal(everything(), before, "nothing is written");
    assert.deepEqual(world.mail, [], "nobody is emailed");
    // A request stored before is the request it always was.
    const id = await storedVisitAsk("mo", THURSDAYS);
    await settle();
    const doc = read(`courseRequests/${id}`);
    assert.deepEqual([doc.kind, doc.runId, doc.groupId, doc.sessionKey, doc.subjectUid, doc.status], ["visit", SPRING, TUESDAYS, "w01", "mo", "waiting"]);
    assert.deepEqual([doc.roundId, doc.programmeId], [TERM, INTAKE]);
    assert.equal(doc.change.hostGroupId, THURSDAYS);
    assert.deepEqual(mailed(), ["zach"], "the admins alone");
  });

  test("approving, as every kind of reader: an admin alone; the visit is arranged on Mo's place, and the emails the page counts go to Mo and Spring Thursdays' facilitator", async () => {
    const id = await storedVisitAsk("mo", THURSDAYS);
    await settle();
    world.mail.length = 0;
    const page = await loadVisitRequestPage(world.courseDb, sessionOf("zach"), id, new Date());
    assert.equal(page.status, "ok");
    assert.equal(page.view.programme.name, "AGI Strategy", "the intake's short name");
    assert.ok(page.view.approving.ok, JSON.stringify(page.view.approving));
    const emails = page.view.approving.preview.emails;
    for (const who of ["tess", "nadia", "claudia", "lloyd", "fern", "kai"]) {
      assert.equal((await loadVisitRequestPage(world.courseDb, sessionOf(who), id, new Date())).status, "none", who);
    }
    for (const [who, what] of everybodyBut("zach")) {
      const before = everything();
      const answer = await ask(who, R.visitApprove.POST, { requestId: id }, { body: { emailCount: emails } });
      assert.ok([401, 403, 404].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refused approval wrote something`);
    }
    assert.equal((await ask("zach", R.visitApprove.POST, { requestId: id }, { body: { emailCount: emails }, viewAs: true })).status, 403);
    const done = await ask("zach", R.visitApprove.POST, { requestId: id }, { body: { emailCount: emails } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    await settle();
    assert.equal(read(`courseRequests/${id}`).status, "approved");
    const visits = read(`courseEnrolments/${SPRING}__mo`).visits;
    assert.deepEqual(visits.map((visit) => [visit.weekNumber, visit.groupId, visit.arrangedByUid]), [[1, THURSDAYS, "zach"]]);
    assert.equal(world.mail.length, emails, "the number the page said");
    // Mo, the host's facilitator and Mo's own group's: never whoever pressed.
    assert.deepEqual(mailed().sort(), ["fern", "kai", "mo"]);
  });
});

// ---------------------------------------------------------------------------
// 5. Joining online
// ---------------------------------------------------------------------------

describe("5. Mo says they will join Spring Tuesdays' first session online", () => {
  test("as every kind of reader: Mo's word is kept on the register and Spring Tuesdays' facilitator alone is emailed; everybody else is refused, writing and sending nothing", async () => {
    for (const [who, what] of everybodyBut("mo")) {
      const before = everything();
      const answer = await ask(who, R.online.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", online: true } });
      await settle();
      assert.ok([401, 403, 404].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refused word wrote something`);
      assert.deepEqual(world.mail, [], what);
    }
    assert.equal((await ask("mo", R.online.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", online: true }, viewAs: true })).status, 403);
    const answer = await ask("mo", R.online.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", online: true } });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    await settle();
    assert.deepEqual(Object.keys(read(registerPath(TUESDAYS, 1)).onlineSaid), ["mo"]);
    assert.deepEqual(mailed(), ["fern"]);
    // The register says so to its facilitator, the intake's lead and an admin.
    for (const who of ["fern", "tess", "zach"]) {
      const register = await ask(who, R.register.GET, { groupId: TUESDAYS });
      assert.equal(register.status, 200, who);
      assert.deepEqual(register.body.onlineSaid, { w01: ["mo"] }, who);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Excused, and "Can't make it"
// ---------------------------------------------------------------------------

/** What the form sends: every confirmation ticked. The reason is never asserted on. */
const EXCUSED_ASK = { sessionKeys: ["w01"], reason: "Away that day.", inPerson: true, ownOnline: true, otherOnline: true };

// CHANGED ON PURPOSE: an intake's course takes no new request to be excused; missing a week is Can't make it,
// open to everybody named in the group, which stores no reason. A request stored before is still decided.
describe("6. Paula asks to be excused from Spring Thursdays' first session and an admin approves it; Can't make it on the spot", () => {
  test("the ask, as every kind of reader: Paula is told there is no need to ask, and nothing is written or sent; everybody else is refused as before", async () => {
    for (const [who, what] of PERSONAS) {
      const before = everything();
      const answer = await ask(who, R.excused.POST, { groupId: THURSDAYS }, { body: EXCUSED_ASK });
      await settle();
      assert.ok([401, 403, 404].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refused ask wrote something`);
      assert.deepEqual(world.mail, [], what);
    }
    assert.equal((await ask("paula", R.excused.POST, { groupId: THURSDAYS }, { body: EXCUSED_ASK, viewAs: true })).status, 403);
    const before = everything();
    const answer = await ask("paula", R.excused.POST, { groupId: THURSDAYS }, { body: EXCUSED_ASK });
    await settle();
    assert.deepEqual([answer.status, answer.body.error], [409, NO_MORE_REQUESTS]);
    assert.equal(everything(), before, "nothing is written");
    assert.deepEqual(world.mail, [], "nobody is emailed");
    // A request stored before is the request it always was.
    const id = await storedExcusedAsk("paula", THURSDAYS, EXCUSED_ASK);
    await settle();
    const doc = read(`courseRequests/${id}`);
    assert.deepEqual([doc.kind, doc.runId, doc.groupId, doc.subjectUid, doc.status], ["excused", SPRING, THURSDAYS, "paula", "waiting"]);
    assert.deepEqual([doc.roundId, doc.programmeId], [TERM, INTAKE]);
    assert.deepEqual(mailed(), ["zach"], "the admins alone");
    assert.equal(read(registerPath(THURSDAYS, 1)), undefined, "asking writes nothing on the register");
  });

  test("approving, as every kind of reader: an admin alone; the register records Paula excused, and Paula and Spring Thursdays' facilitator are emailed", async () => {
    const id = await storedExcusedAsk("paula", THURSDAYS, EXCUSED_ASK);
    await settle();
    world.mail.length = 0;
    const page = await loadExcusedRequestPage(world.courseDb, sessionOf("zach"), id, new Date());
    assert.equal(page.status, "ok");
    assert.equal(page.view.programme.name, "AGI Strategy", "the intake's short name");
    for (const who of ["tess", "nadia", "kai"]) assert.equal((await loadExcusedRequestPage(world.courseDb, sessionOf(who), id, new Date())).status, "none", who);
    for (const [who, what] of everybodyBut("zach")) {
      const before = everything();
      const answer = await ask(who, R.excusedApprove.POST, { requestId: id }, { body: { sessionKey: "w01" } });
      assert.ok([401, 403, 404].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refused approval wrote something`);
    }
    assert.equal((await ask("zach", R.excusedApprove.POST, { requestId: id }, { body: { sessionKey: "w01" }, viewAs: true })).status, 403);
    const done = await ask("zach", R.excusedApprove.POST, { requestId: id }, { body: { sessionKey: "w01" } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    await settle();
    assert.equal(read(registerPath(THURSDAYS, 1)).records.paula, "excused");
    assert.deepEqual(mailed().sort(), ["kai", "paula"]);
  });

  test("Can't make it on the spot: a member is recorded excused on their own word, with no reason, and nobody decides it; a facilitator holding a place in the group they facilitate is recorded excused, and nobody is emailed", async () => {
    // A reason is never taken: the body is refused and nothing is written.
    const before = everything();
    const withReason = await ask("paula", R.cantMakeIt.POST, { groupId: THURSDAYS }, { body: { sessionKey: "w01", cantMakeIt: true, reason: "Away that day." } });
    assert.equal(withReason.status, 400);
    assert.equal(everything(), before);
    const member = await ask("paula", R.cantMakeIt.POST, { groupId: THURSDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } });
    assert.equal(member.status, 200, JSON.stringify(member.body));
    await settle();
    const line = read(registerPath(THURSDAYS, 1));
    assert.equal(line.records.paula, "excused");
    assert.ok(Object.hasOwn(line.excusedInAdvance, "paula"));
    assert.doesNotMatch(JSON.stringify(line), /reason|Away that day/i, "no reason is stored anywhere on the register");
    assert.equal(read(`courseEnrolments/${SPRING}__paula`).visits, undefined);
    assert.deepEqual(mailed(), ["kai"], "Spring Thursdays' facilitator is told, never the person");
    world.mail.length = 0;
    // Kai facilitates Spring Thursdays and holds a place in it, as Publish leaves a told one.
    world.db.seed(`courseEnrolments/${SPRING}__kai`, { ...read(`courseEnrolments/${SPRING}__paula`), uid: "kai" });
    assert.equal((await ask("kai", R.cantMakeIt.POST, { groupId: THURSDAYS }, { body: { sessionKey: "w01", cantMakeIt: true }, viewAs: true })).status, 403);
    const own = await ask("kai", R.cantMakeIt.POST, { groupId: THURSDAYS }, { body: { sessionKey: "w01", cantMakeIt: true } });
    assert.equal(own.status, 200, JSON.stringify(own.body));
    await settle();
    assert.equal(read(registerPath(THURSDAYS, 1)).records.kai, "excused");
    assert.deepEqual(world.mail, []);
  });
});

// ---------------------------------------------------------------------------
// 7. A change of group for good
// ---------------------------------------------------------------------------

describe("7. Gwen asks to change to Spring Thursdays for good, and an admin approves it", () => {
  const MOVE_ASK = { toGroupId: THURSDAYS, reason: "Tuesdays clash with a lab." };

  test("the ask, as every kind of reader: Gwen's writes one request and emails the admins alone; everybody else is refused, writing and sending nothing", async () => {
    // Mo, told in Spring Tuesdays as Gwen is, may ask too: Gwen's ask stands for both.
    for (const [who, what] of everybodyBut("mo")) {
      const before = everything();
      const answer = await ask(who, R.move.POST, { runId: SPRING }, { body: MOVE_ASK });
      await settle();
      assert.ok([401, 403, 404].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refused ask wrote something`);
      assert.deepEqual(world.mail, [], what);
    }
    assert.equal((await ask("gwen", R.move.POST, { runId: SPRING }, { body: MOVE_ASK, viewAs: true })).status, 403);
    const answer = await ask("gwen", R.move.POST, { runId: SPRING }, { body: MOVE_ASK });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    await settle();
    const doc = read(`courseRequests/${answer.body.request.id}`);
    assert.deepEqual([doc.kind, doc.runId, doc.groupId, doc.subjectUid, doc.status], ["move", SPRING, TUESDAYS, "gwen", "waiting"]);
    assert.deepEqual([doc.roundId, doc.programmeId], [TERM, INTAKE]);
    assert.deepEqual(mailed(), ["zach"], "the admins alone");
  });

  test("approving, as every kind of reader: an admin or the intake's lead; Gwen's place moves to Spring Thursdays and the emails the page counts go out", async () => {
    const asked = await ask("gwen", R.move.POST, { runId: SPRING }, { body: MOVE_ASK });
    const id = asked.body.request.id;
    await settle();
    world.mail.length = 0;
    const page = await loadMoveRequestPage(world.courseDb, sessionOf("zach"), id, new Date());
    assert.equal(page.status, "ok");
    assert.equal(page.view.programme.name, "AGI Strategy", "the intake's short name");
    assert.ok(page.view.approving.ok, JSON.stringify(page.view.approving));
    const { emails, weekNumber } = page.view.approving.preview;
    // The intake's lead decides it on their own intake's run, and reads it; nobody else does.
    assert.equal((await loadMoveRequestPage(world.courseDb, sessionOf("tess"), id, new Date())).status, "ok", "tess");
    for (const who of ["nadia", "fern", "kai"]) assert.equal((await loadMoveRequestPage(world.courseDb, sessionOf(who), id, new Date())).status, "none", who);
    for (const [who, what] of everybodyBut("zach", "tess")) {
      const before = everything();
      const answer = await ask(who, R.moveApprove.POST, { requestId: id }, { body: { weekNumber, emailCount: emails } });
      assert.ok([401, 403, 404].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
      assert.equal(everything(), before, `${what}: a refused approval wrote something`);
    }
    assert.equal((await ask("zach", R.moveApprove.POST, { requestId: id }, { body: { weekNumber, emailCount: emails }, viewAs: true })).status, 403);
    const done = await ask("zach", R.moveApprove.POST, { requestId: id }, { body: { weekNumber, emailCount: emails } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    await settle();
    assert.equal(read(`courseRequests/${id}`).status, "approved");
    assert.equal(read(`courseEnrolments/${SPRING}__gwen`).groupId, THURSDAYS);
    assert.equal(world.mail.length, emails, "the number the page said");
    // Gwen, the facilitator of the group she moves to and of the group she leaves.
    assert.deepEqual(mailed().sort(), ["fern", "gwen", "kai"]);
  });
});

// ---------------------------------------------------------------------------
// 8. Cover
// ---------------------------------------------------------------------------

/** Tue 9 Feb 2027, noon: the day of Spring Tuesdays' first session, before it starts. */
const TUESDAY_NOON = new Date("2027-02-09T12:00:00Z");

/** Iris, committee the Students' Union does not recognise, named on nothing of Spring's: who the lead gives a session to. */
function coverSeed() {
  const seed = firstWeekSeed();
  seed["users/iris"] = account("iris", "Iris Walker", "committee", false);
  return seed;
}

const PAGES = {
  register: (await loadTs(join("app", "(app)", "learn", "[runId]", "group", "[groupId]", "register", "page.tsx"))).default,
  runLayout: (await loadTs(join("app", "(app)", "learn", "[runId]", "layout.tsx"))).default,
};

/** A server page or layout called as `who`: the element it hands back, never drawn, or where it sent them. */
async function drawnAs(who, Page, params, searchParams = {}) {
  world.user = w.sessionFor(who);
  world.course = true;
  try {
    return { element: await Page({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams), children: null }), to: null };
  } catch (err) {
    if (err?.message === "NEXT_REDIRECT") return { element: null, to: err.to };
    throw err;
  } finally {
    world.course = false;
  }
}

describe("8. the intake's lead gives Spring Tuesdays' first session to Iris, who takes its register and writes its report", () => {
  test("giving it, as every kind of reader: the intake's lead and an admin give it, Iris alone is emailed; everybody else is refused, writing and sending nothing", async () => {
    for (const [who, what] of PERSONAS) {
      start(coverSeed());
      at(TUESDAY_NOON);
      const before = everything();
      const answer = await ask(who, R.cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "iris" } });
      await settle();
      if (who === "tess" || who === "zach") {
        assert.equal(answer.status, 200, `${what}: ${JSON.stringify(answer.body)}`);
        const { cover } = read(registerPath(TUESDAYS, 1));
        assert.deepEqual([cover.kind, cover.byUid, cover.grantedByUid, cover.covering], ["given", "iris", who, ["fern"]], what);
        assert.deepEqual(mailed(), ["iris"], what);
      } else {
        assert.ok([401, 403].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
        assert.equal(everything(), before, `${what}: a refused press wrote something`);
        assert.deepEqual(world.mail, [], what);
      }
    }
  });

  test("Iris opens and takes that one register during the session, finishes it and writes its report; no other session, and nobody else's report", async () => {
    start(coverSeed());
    at(TUESDAY_NOON);
    const before = everything();
    assert.equal((await ask("tess", R.cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "iris" }, viewAs: true })).status, 403);
    assert.equal(everything(), before, "a view-as press wrote something");
    assert.equal((await ask("tess", R.cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "iris" } })).status, 200);
    world.mail.length = 0;
    at(DURING_TUESDAY);
    // The register's page, at the address the email links to: the run's layout lets Iris through for that one session, and the page draws it.
    const layout = await drawnAs("iris", PAGES.runLayout, { runId: SPRING });
    assert.equal(layout.to, null, "the run's layout sent Iris away");
    assert.equal((await drawnAs("iris", PAGES.register, { runId: SPRING, groupId: TUESDAYS }, { session: "w01" })).to, null, "the register's page sent Iris away");
    for (const session of [undefined, "w02"]) {
      const page = await drawnAs("iris", PAGES.register, { runId: SPRING, groupId: TUESDAYS }, session ? { session } : {});
      assert.equal(page.to, `/learn/${SPRING}`, `${session}: another session's register is not Iris's`);
    }
    const register = await ask("iris", R.register.GET, { groupId: TUESDAYS });
    assert.equal(register.status, 200, JSON.stringify(register.body));
    takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "iris");
    const marked = await ask("iris", R.register.POST, { groupId: TUESDAYS }, {
      body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }, { uid: "gwen", status: "present" }] },
    });
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
    // Week 2 is not hers.
    const other = await ask("iris", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 2, marks: [{ uid: "mo", status: "present" }] } });
    assert.equal(other.status, 403, JSON.stringify(other.body));
    const finished = await ask("iris", R.push.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1 } });
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
    assert.equal(read(registerPath(TUESDAYS, 1)).pushedByUid, "iris");
    // CHANGED ON PURPOSE: an intake's course takes the report in two parts; the press that sends it is part two's.
    const sendIt = (howWord) => ({ sessionKey: "w01", part: "questions", answers: { howWord } });
    assert.equal((await ask("iris", R.report.PUT, { groupId: TUESDAYS }, { body: sendIt("well"), viewAs: true })).status, 403);
    const report = await ask("iris", R.report.PUT, { groupId: TUESDAYS }, { body: sendIt("well") });
    assert.equal(report.status, 200, JSON.stringify(report.body));
    for (const who of ["kai", "nadia", "claudia", "mo"]) {
      const refused = await ask(who, R.report.PUT, { groupId: TUESDAYS }, { body: sendIt("mixed") });
      assert.equal(refused.status, 403, `${who}: ${JSON.stringify(refused.body)}`);
    }
    await settle();
    assert.deepEqual(world.mail, [], "taking a register and writing a report email nobody");
  });
});

// ---------------------------------------------------------------------------
// 9. The register jobs
// ---------------------------------------------------------------------------

const { registerRemindersJob } = await loadTs(join("lib", "scheduler", "jobs", "registerReminders.ts"));
const { unmarkedRegistersJob } = await loadTs(join("lib", "scheduler", "jobs", "unmarkedRegisters.ts"));
const { nextWeekEmailJob } = await loadTs(join("lib", "scheduler", "jobs", "nextWeekEmail.ts"));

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

/** The tasks a job raised about the intake's run. */
const tasksAbout = (runId = SPRING) =>
  world.db
    .paths()
    .filter((path) => path.startsWith("tasks/"))
    .map((path) => ({ id: path.split("/")[1], ...read(path) }))
    .filter((task) => JSON.stringify(task).includes(runId));

describe("9. the register reminder, the unmarked registers card and the next week's email find the intake's run, its lead and its facilitators", () => {
  test("Spring Tuesdays' first register left unfinished: the reminder emails its facilitator; the card goes to the intake's lead and the admins", async () => {
    await tuesdayTaken();
    world.mail.length = 0;
    // 36 hours after the session ended: Thu 11 Feb, 9am.
    await runJob(registerRemindersJob, new Date("2027-02-11T09:00:00Z"));
    await settle();
    // Its facilitator, once; Spring Thursdays' session is still to come.
    assert.deepEqual(world.mail.map((message) => [message.to, message.kind]), [["fern@example.com", "course-facilitator"]]);
    // 60 hours after: Fri 12 Feb, 9am. One card, for the intake's lead and the admins: never the lead of another intake or programme.
    await runJob(unmarkedRegistersJob, new Date("2027-02-12T09:00:00Z"));
    const tasks = tasksAbout();
    assert.deepEqual(tasks.map((task) => [task.title, task.completerUids, task.source]), [["Register not finished: Spring Tuesdays, week 1", ["tess", "zach"], "course-register"]]);
  });

  test("covered: the reminder chases the intake's lead, who gave the session away, as an Autumn run chases its giver, and never the facilitator covered", async () => {
    start(coverSeed());
    at(TUESDAY_NOON);
    assert.equal((await ask("tess", R.cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "iris" } })).status, 200);
    at(DURING_TUESDAY);
    takenTheOlderWayBefore(registerPath(TUESDAYS, 1), "iris");
    assert.equal((await ask("iris", R.register.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, marks: [{ uid: "mo", status: "present" }] } })).status, 200);
    world.mail.length = 0;
    await runJob(registerRemindersJob, new Date("2027-02-11T09:00:00Z"));
    await settle();
    // Given by the intake's lead: the chase is the giver's, as on an Autumn run, and never Fern's.
    assert.deepEqual(world.mail.map((message) => message.to), ["tess@example.com"]);
  });

  // CHANGED ON PURPOSE: on a course of a per-course term the email goes only for a week marked ready.
  test("next week's email, on its schedule, goes to the told members of each group whose week is marked ready, and waits for a week published and not ready", async () => {
    const seed = firstWeekSeed();
    seed[`courseRuns/${SPRING}/weeks/w02`] = { ...seed[`courseRuns/${RUN.agi}/weeks/w02`], published: true, ready: false };
    start(seed);
    await runJob(nextWeekEmailJob, new Date("2027-02-10T09:15:00Z"));
    await settle();
    assert.deepEqual(world.mail, [], "a week not marked ready waits");
    world.db.poke(`courseRuns/${SPRING}/weeks/w02`, { ready: true });
    await runJob(nextWeekEmailJob, new Date("2027-02-10T09:15:00Z"));
    await settle();
    // Six days before Spring Tuesdays' second session at 9am: its told members, as a notice.
    assert.deepEqual(world.mail.map((message) => [message.to, message.kind]).sort(), [["gwen@example.com", "notice"], ["mo@example.com", "notice"]]);
    world.mail.length = 0;
    // Spring Thursdays' room holds a link: the email goes saying the room is to be confirmed, and a card asks the intake's lead and the admins to put a room there.
    world.db.poke(`courseGroups/${THURSDAYS}`, { session: { ...read(`courseGroups/${THURSDAYS}`).session, location: "https://meet.example.com/thursdays" } });
    await runJob(nextWeekEmailJob, new Date("2027-02-12T09:15:00Z"));
    await settle();
    assert.deepEqual(world.mail.map((message) => [message.to, message.kind]).sort(), [["lena@example.com", "notice"], ["paula@example.com", "notice"]]);
    assert.deepEqual(tasksAbout().map((task) => [task.title, task.completerUids]), [["Week 2’s room holds a link: Spring Thursdays", ["tess", "zach"]]]);
  });
});

const emailWords = await loadTs(join("lib", "courses", "weekEmails", "words.ts"));

describe("9b. the weekly email's words on a course of a per-course term, from one function", () => {
  const facts = {
    courseTitle: "AGI Strategy",
    weekNumber: 3,
    weekTitle: "Power and incentives",
    sessionAt: new Date("2027-02-23T18:00:00Z"),
    where: "Room S1",
    first: false,
    cancelled: false,
    change: "",
    asks: [],
    weekUrl: "https://naisi.invalid/learn/run/weeks/3",
    feedbackUrl: "",
    staysOpen: true,
  };

  test("the subject and the first sentence are its own, with a title and without", () => {
    const words = emailWords.thisWeekEmailWords(facts, "Mo");
    assert.equal(words.subject, "This week: Power and incentives");
    assert.ok(words.paragraphs[0].startsWith("This week is week 3 of AGI Strategy: Power and incentives. "), words.paragraphs[0]);
    const untitled = emailWords.thisWeekEmailWords({ ...facts, weekTitle: "" }, "Mo");
    assert.equal(untitled.subject, "This week: week 3");
    assert.ok(untitled.paragraphs[0].startsWith("This week is week 3 of AGI Strategy. "), untitled.paragraphs[0]);
  });

  test("everything after the first sentence is Week N is open's, word for word", () => {
    for (const each of [facts, { ...facts, weekTitle: "" }, { ...facts, first: true }, { ...facts, cancelled: true, change: "This session is off." }]) {
      const ours = emailWords.thisWeekEmailWords(each, "Mo", { earlierNotDone: [1] });
      const today = emailWords.weekOpenEmailWords(each, "Mo", { earlierNotDone: [1] });
      const afterFirst = (text) => text.replace(/^[^.]*\./, "");
      assert.equal(afterFirst(ours.paragraphs[0]), afterFirst(today.paragraphs[0]));
      assert.deepEqual(ours.paragraphs.slice(1), today.paragraphs.slice(1));
      assert.deepEqual(
        [ours.greeting, ours.lists, ours.button, ours.link, ours.after, ours.feedback],
        [today.greeting, today.lists, today.button, today.link, today.after, today.feedback],
      );
      // A combined form's email is as before.
      assert.ok(today.subject.startsWith("Week 3 is open"), today.subject);
    }
  });
});

// ---------------------------------------------------------------------------
// 10. Who reads what, on a member's and a facilitator's own pages
// ---------------------------------------------------------------------------

const P = {
  week: (await loadTs(join("app", "(app)", "learn", "[runId]", "weeks", "[n]", "page.tsx"))).default,
  group: (await loadTs(join("app", "(app)", "learn", "[runId]", "group", "[groupId]", "page.tsx"))).default,
  question: (await loadTs(join("app", "(app)", "learn", "[runId]", "group", "[groupId]", "question", "page.tsx"))).default,
};
const { syntheticWeekDoc } = await import("./lib/weekBlocksFixture.mjs");
const READ_ROUTES = {
  overview: await courseRoute("runs", "[runId]", "overview"),
};
const { openGuidePage } = await loadTs(join("features", "courses", "guide", "pageGate.ts"));
const { findElements } = await import("./lib/intakeHubWorld.mjs");

/** A server page called as `who`, and the element it hands back, never drawn: what the page's own code decided. */
async function pageAs(who, Page, params, searchParams = {}) {
  world.user = w.sessionFor(who);
  world.course = true;
  try {
    return await Page({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) });
  } finally {
    world.course = false;
  }
}

/**
 * Spring's first week, with week 1 published and marked ready on the run, its weeks as Autumn's first weeks.
 * CHANGED ON PURPOSE: on a course of a per-course term a week opens to the people taking part once it is marked ready.
 */
function weekOneSeed() {
  const seed = firstWeekSeed();
  seed[`courseRuns/${SPRING}/weeks/w01`] = { ...seed[`courseRuns/${RUN.agi}/weeks/w01`], published: true, ready: true };
  return seed;
}

describe("10. the lines saying who reads somebody's work name the intake's lead, who reads it, as an Autumn page names its programme's lead", () => {
  test("a member's week page: the notes their group shares are seen by everyone in it, their facilitators, Tess and admins", async () => {
    start(weekOneSeed());
    const element = await pageAs("mo", P.week, { runId: SPRING, n: "1" });
    const sections = element?.props?.sharedNotes?.sections ?? [];
    assert.deepEqual(
      sections.map((section) => [section.heading, section.whoLine]),
      [["Notes shared with your group", "Everyone in Spring Tuesdays, your facilitators, Tess and admins can see these."]],
    );
  });

  test("the facilitator's group page: the group's notes are seen by its facilitators, Tess and admins", async () => {
    at(DURING_TUESDAY);
    const element = await pageAs("fern", P.group, { runId: SPRING, groupId: TUESDAYS });
    const [card] = findElements(element, "GroupNotesCard");
    assert.ok(card, "no notes card on the group page");
    assert.equal(card.props.whoLine, "Only Spring Tuesdays’s facilitators, Tess and admins see these.");
  });

  test("the facilitator's page of one question across the group: reflections with names are read by its facilitators, Tess and admins", async () => {
    const seed = firstWeekSeed();
    seed[`courseRuns/${SPRING}/weeks/w01`] = { ...syntheticWeekDoc(), weekNumber: 1 };
    start(seed);
    at(DURING_TUESDAY);
    const element = await pageAs("fern", P.question, { runId: SPRING, groupId: TUESDAYS }, { week: "1", first: "reflection" });
    assert.equal(element?.props?.view?.readOut?.line?.startsWith("Spring Tuesdays’s facilitators, Tess and admins read reflections with names."), true, JSON.stringify(element?.props?.view?.readOut ?? null));
  });

  test("the week page's own lines read the lead from the overview: Tess on the intake's run, Claudia on Autumn's, as before", async () => {
    start(weekOneSeed());
    const spring = await ask("mo", READ_ROUTES.overview.GET, { runId: SPRING });
    assert.equal(spring.status, 200, JSON.stringify(spring.body));
    assert.deepEqual([spring.body.programme, spring.body.leadFirstName], [null, "Tess"]);
    at(new Date("2026-11-17T12:00:00Z"));
    const autumn = await ask("chloe", READ_ROUTES.overview.GET, { runId: RUN.agi });
    assert.equal(autumn.status, 200, JSON.stringify(autumn.body));
    assert.deepEqual([autumn.body.programme?.leadFirstName, autumn.body.leadFirstName], ["Claudia", "Claudia"]);
  });

  test("Start here: who reads somebody's reflections names Tess", async () => {
    start(weekOneSeed());
    world.user = w.sessionFor("mo");
    world.course = true;
    try {
      const page = await openGuidePage(SPRING, "start-here");
      assert.equal(page.leadFirstName, "Tess");
    } finally {
      world.course = false;
    }
  });
});

// ---------------------------------------------------------------------------
// 9. The register's pages, as every kind of reader
// ---------------------------------------------------------------------------

const STAFF_REGISTER = (await loadTs(join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "groups", "[groupId]", "register", "page.tsx"))).default;

/** Every element of a drawn tree, the body the page hands back opened once (it is a server component of its own). */
async function registerDrawn(element) {
  const body = typeof element?.type === "function" && element.type.name === "RegisterPageBody" ? await element.type(element.props) : element;
  const found = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    if (typeof node.type === "function") found.push(node);
    walk(node.props?.children);
    for (const value of Object.values(node.props ?? {})) if (value && typeof value === "object" && value !== node.props?.children && value.$$typeof) walk(value);
  };
  walk(body);
  const named = (name) => found.find((each) => each.type.name === name) ?? null;
  return { register: named("SessionRegister"), grid: named("AttendanceGrid") };
}

describe("9. the register's pages, as every kind of reader", () => {
  test("a facilitator of the group and the person given the session are drawn the register on an intake's course, each as themselves", async () => {
    start(coverSeed());
    at(TUESDAY_NOON);
    assert.equal((await ask("tess", R.cover.POST, { groupId: TUESDAYS }, { body: { weekNumber: 1, person: "iris" } })).status, 200);
    at(DURING_TUESDAY);
    for (const [who, query] of [["fern", {}], ["iris", { session: "w01" }]]) {
      const page = await drawnAs(who, PAGES.register, { runId: SPRING, groupId: TUESDAYS }, query);
      assert.equal(page.to, null, `${who} is not sent away`);
      const { register, grid } = await registerDrawn(page.element);
      assert.ok(register, `${who} is drawn the register of an intake's course`);
      assert.equal(register.props.viewerUid, who);
      assert.equal(register.props.groupId, TUESDAYS);
      assert.equal(register.props.checkInHref, null, "no check-in is made on an intake's course");
      assert.equal(register.props.reportHref, `/learn/${SPRING}/group/${TUESDAYS}/report`);
      assert.equal(register.props.olderWay?.type?.name, "AttendanceGrid", `${who}: the grid is handed in, for a session taken the older way alone`);
      assert.equal(grid, register.props.olderWay, `${who}: and drawn nowhere else on the page`);
    }
  });

  test("a facilitator of another group, the lead of another course and a member are refused, as today", async () => {
    at(DURING_TUESDAY);
    for (const who of ["kai", "nadia", "mo", "nobody"]) {
      const page = await drawnAs(who, PAGES.register, { runId: SPRING, groupId: TUESDAYS });
      assert.notEqual(page.to, null, `${who} is sent away from the facilitator's register`);
    }
    // The staff page sends a member away, and answers staff who are not the intake's with its own page: no register either way.
    for (const who of ["kai", "nadia", "mo", "fern"]) {
      const page = await drawnAs(who, STAFF_REGISTER, { roundId: TERM, programmeId: INTAKE, groupId: TUESDAYS });
      const { register, grid } = page.to === null ? await registerDrawn(page.element) : { register: null, grid: null };
      assert.deepEqual([register, grid], [null, null], `${who} is drawn no register on the staff page`);
    }
  });

  test("the course's lead and an admin are drawn it on the staff page, as themselves", async () => {
    at(DURING_TUESDAY);
    for (const who of ["tess", "zach"]) {
      const page = await drawnAs(who, STAFF_REGISTER, { roundId: TERM, programmeId: INTAKE, groupId: TUESDAYS }, { session: "w01" });
      assert.equal(page.to, null, `${who} is not sent away`);
      const { register } = await registerDrawn(page.element);
      assert.ok(register, `${who} is drawn the register of an intake's course`);
      assert.equal(register.props.viewerUid, who);
      assert.equal(register.props.session, "w01");
    }
  });

  test("a combined form's session, as its facilitator: today's grid, and not the register of an intake's course", async () => {
    at(new Date("2026-11-17T19:30:00Z"));
    const runId = read(`courseGroups/${B}`).runId;
    const page = await drawnAs("rahul", PAGES.register, { runId, groupId: B });
    assert.equal(page.to, null);
    const { register, grid } = await registerDrawn(page.element);
    assert.equal(register, null);
    assert.ok(grid, "the grid, as it always was");
    assert.equal(grid.props.groupId, B);
  });
});
