/**
 * A SECOND PLACE, ON A PROGRAMME WHOSE GROUPS HAVE ALREADY MET: the whole
 * path, through the real handlers, on one set of documents.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this records
 *
 * Somebody holds a place on AGI Strategy by their own ranking, is in a group
 * on its run and has been told it. An admin then gives them a second place
 * on Technical AI Safety ("Give a second place", the box beside their
 * application), whose run is in its third week: its groups went out weeks
 * ago and its one group has met twice, with both registers finished. From
 * there the site's own buttons do the rest, each as an admin: the hand-over
 * for Technical AI Safety, a placement on its board, "In the group since
 * week 1" on their page under the programme, Publish, and the register of
 * each week already met. Then they give their first place back, and the
 * second goes with it.
 *
 * Each step asserts what the site does. Run twice: by somebody who ranked
 * Technical AI Safety below AGI Strategy, and by somebody who did not rank it
 * at all.
 *
 * Real: every handler and the libraries behind them, the email templates.
 * Stubbed: what `tests/lib/handoverWorld.mjs` stubs.
 */
import { before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { COURSE, applicationPath, decisionPath, groupDoc, loadJoin, makeWorld, programmeParams } from "./lib/handoverWorld.mjs";
import { A, AGI, B, C, ROUND, RUN, TAIS, leadSeed, slot } from "./lib/leadWorld.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp {" +
    " static now() { return new Date(); }" +
    " static fromDate(date) { return date; }" +
    " static fromMillis(ms) { return new Date(ms); }" +
    " }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__secondPlace", [["firebase-admin/firestore", FIRESTORE]]);
const { world, reset, call, courseRoute, formRoute, loadTs, sessionOf } = made;
const join_ = await loadJoin(made);
const { routes } = join_;
const register = await courseRoute("groups", "[groupId]", "attendance");
const push = await courseRoute("groups", "[groupId]", "attendance", "push");
const overview = await courseRoute("runs", "[runId]", "overview");
const ownApplication = await formRoute("application");
const ownApplications = await loadTs("app/api/admissions/applications/me/route.ts");
const secondPlace = await formRoute("applications", "[uid]", "second-place");
const joinedWeek = await formRoute("programmes", "[programmeId]", "people", "[uid]", "joined-week");
const decisions = await loadTs("lib/applications/decisions.ts");
const holders = await loadTs("lib/applications/handover/holders.ts");
const staffRepo = await loadTs("lib/applications/staffRepo.ts");
const repo = await loadTs("lib/applications/repo.ts");
const normalise = await loadTs("lib/applications/normalise.ts");
const peopleLoad = await loadTs("lib/applications/people/load.ts");
const personPage = await loadTs("lib/courses/personPage/load.ts");

/** Technical AI Safety's one group: Wednesdays at 6pm, Fiona facilitates. */
const T = "tais-autumn-2026-wednesday__grp00009";

/** Tue 27 Oct, 5:38pm: decision day's people are placed and told on both runs. */
const PLACED_ON = new Date("2026-10-27T17:38:00Z");
/** During Group T's week 1 session, Wed 4 Nov 6pm to 8pm (GMT). */
const DURING_W1 = new Date("2026-11-04T18:12:00Z");
/** During week 2's, Wed 11 Nov. */
const DURING_W2 = new Date("2026-11-11T18:12:00Z");
/** Mon 16 Nov, noon: week 3 has started (Thu 12 Nov) and its session has not met. */
const NOW = new Date("2026-11-16T12:00:00Z");
/** During week 3's session, Wed 18 Nov. */
const DURING_W3 = new Date("2026-11-18T18:12:00Z");
mock.timers.enable({ apis: ["Date"], now: PLACED_ON });
const at = (when) => mock.timers.setTime(new Date(when).getTime());

const REASON = "Placed on a second programme by the committee, joining in week 3.";
const MESSAGE = "We would like to offer you a second place, from the committee.";
const CORRECTION = "Caught up on week 1 with the facilitator.";

const formPathOf = () => `admissionRounds/${ROUND}`;
const seatPath = (runId, uid) => `courseEnrolments/${runId}__${uid}`;
const registerPath = (week) => `courseAttendance/${RUN.tais}__${T}__w0${week}`;
const seat = (uid) => world.db.read(seatPath(RUN.tais, uid));

/** The world: the lead suites' term, with Technical AI Safety's run under way. */
function secondPlaceSeed() {
  const seed = leadSeed();
  seed["users/fiona"] = userDoc(session("fiona", "member", false, "Fiona Reid"));
  seed["users/hana"] = userDoc(session("hana", "member", false, "Hana Ito"));
  // Hana holds a Technical AI Safety place by her own ranking, as Wen does.
  const wen = seed[applicationPath("wen")];
  seed[applicationPath("hana")] = {
    ...structuredClone(wen),
    uid: "hana",
    email: "hana@example.com",
    displayName: "Hana Ito",
  };
  seed[applicationPath("hana")].sent.rankedProgrammeIds = [TAIS];
  seed[applicationPath("hana")].draft.rankedProgrammeIds = [TAIS];
  seed[decisionPath("hana")] = {
    roundId: ROUND,
    uid: "hana",
    programmes: { [TAIS]: structuredClone(seed[decisionPath("wen")].programmes[TAIS]) },
    pooledOutcome: null,
  };
  seed[`courseRuns/${RUN.tais}`] = { ...seed[`courseRuns/${RUN.tais}`], status: "running", groupCount: 1 };
  seed[`courseGroups/${T}`] = groupDoc({
    runId: RUN.tais,
    courseId: COURSE.tais,
    name: "Group T",
    facilitatorUids: ["fiona"],
    session: slot({ weekday: 3, startTimeLocal: "18:00", location: "Room T1" }),
  });
  for (let n = 1; n <= 6; n += 1) {
    seed[`courseRuns/${RUN.tais}/weeks/w0${n}`] = syntheticWeekDoc({ weekNumber: n, title: `Week ${n} theme`, published: n <= 4 });
  }
  return seed;
}

/** "Send without a note" for everybody Publish waits on, as the page asks. */
async function withoutNotes(runId) {
  const read = await call("zach", routes.publishNotes.GET, { runId }, { course: true });
  if (read.status !== 200) return;
  for (const row of read.body.section.rows) {
    if (row.note.state !== "missing") continue;
    await call("zach", routes.publishNotes.PUT, { runId }, {
      body: { uid: row.uid, groupId: row.groupId, choice: "none" },
      course: true,
    });
  }
}

/** A press of Publish on `runId`, made as the board makes one (`loadJoin`'s `publish`). */
async function publishRun(runId) {
  await withoutNotes(runId);
  const read = async () => (await call("zach", routes.board.GET, { runId }, { course: true })).body?.publish ?? null;
  let summary = await read();
  if (summary && summary.emails > 0 && summary.test?.state !== "fresh") {
    await call("zach", routes.publishTest.POST, { runId }, { course: true });
    summary = await read();
  }
  return call("zach", routes.publish.POST, { runId }, { body: { emails: summary?.emails ?? 0 }, course: true });
}

const placeOn = (runId, placements) =>
  call("zach", routes.allocate.POST, { runId }, { body: { placements }, course: true });
const markT = (week, marks) =>
  call("fiona", register.POST, { groupId: T }, { body: { weekNumber: week, marks }, course: true });
const finishT = (week) => call("fiona", push.POST, { groupId: T }, { body: { weekNumber: week }, course: true });
const readT = (who, week) => call(who, register.GET, { groupId: T }, { course: true, query: `?week=${week}` });
const correctT = (who, week, marks) =>
  call(who, register.PATCH, { groupId: T }, { body: { weekNumber: week, marks, reason: CORRECTION }, course: true });

/** What the product's own readers say about places on the form, now. */
async function readPlaces() {
  const form = await repo.loadForm(world.db, ROUND);
  const applications = await staffRepo.listSentApplications(world.db, form);
  const decided = await staffRepo.listDecisions(world.db, ROUND);
  const applicants = applications
    .filter((application) => decisions.isInTerm(application))
    .map((application) => ({
      uid: application.uid,
      ranked: application.sent.rankedProgrammeIds.filter((id) => form.programmeIds.includes(id)),
      decision: decided.get(application.uid) ?? null,
      application,
    }));
  const tally = decisions.tallyTerm(form, applicants);
  return {
    form,
    holdingOf: (uid) => {
      const applicant = applicants.find((each) => each.uid === uid);
      return applicant ? decisions.holdingOf(applicant, new Set(form.programmeIds)) : null;
    },
    holdersOn: (programmeId) =>
      holders.placeHoldersOn(form, programmeId, applications, decided).map((holder) => holder.uid),
    tally: (programmeId) => tally.programmes[programmeId],
    free: (programmeId) => decisions.freePlaces(form, tally, programmeId),
  };
}

/**
 * The starting state, driven through the real handlers: decision day's people
 * handed over, placed and told on both runs, and Group T's registers for
 * weeks 1 and 2 taken and finished. The clock is then week 3.
 */
async function startingState({ notOnAgi = null } = {}) {
  at(PLACED_ON);
  reset(secondPlaceSeed(), { now: () => new Date() });
  assert.equal((await join_.press("zach", AGI)).status, 200);
  if (notOnAgi === null) {
    const agi = await placeOn(RUN.agi, [
      { uid: "amara", groupId: B },
      { uid: "dev", groupId: C },
      { uid: "bea", groupId: A },
      { uid: "tariq", groupId: C },
    ]);
    assert.deepEqual(agi.body, { ok: true, placed: 4, rejected: [] });
    const agiPublished = await publishRun(RUN.agi);
    assert.equal(agiPublished.status, 200, JSON.stringify(agiPublished.body));
  }

  const tais = await join_.press("zach", TAIS);
  assert.deepEqual(tais.body.receipt, { handedOver: 2, alreadyThere: 0 });
  const placed = await placeOn(RUN.tais, [
    { uid: "wen", groupId: T },
    { uid: "hana", groupId: T },
  ]);
  assert.deepEqual(placed.body, { ok: true, placed: 2, rejected: [] });
  const taisPublished = await publishRun(RUN.tais);
  assert.equal(taisPublished.status, 200, JSON.stringify(taisPublished.body));

  for (const [week, when] of [[1, DURING_W1], [2, DURING_W2]]) {
    at(when);
    const marked = await markT(week, [
      { uid: "wen", status: "present" },
      { uid: "hana", status: "present" },
    ]);
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
    const finished = await finishT(week);
    assert.equal(finished.status, 200, JSON.stringify(finished.body));
  }
  at(NOW);
  world.mail.length = 0;
  world.pushes.length = 0;
}

/** What X's own run page is drawn from: their weeks, their work and their attendance. */
async function ownView(uid) {
  const own = await call(uid, overview.GET, { runId: RUN.tais }, { course: true });
  if (own.status !== 200) return own;
  return {
    currentWeek: own.body.currentWeek,
    weeks: own.body.weeks.map((week) => ({ n: week.weekNumber, published: week.published, thisWeek: week.thisWeek, work: week.work })),
    sessions: own.body.ownAttendance?.sessions,
    rollup: own.body.ownAttendance?.rollup,
    enrolment: own.body.enrolment,
  };
}

const mailNow = () => world.mail.map((message) => [message.to, message.subject]);

for (const [label, X, rankedTais] of [
  ["by somebody who ranked Technical AI Safety below AGI Strategy", "amara", true],
  ["by somebody who did not rank Technical AI Safety", "dev", false],
]) {
  describe(`a second place, ${label}`, () => {
    const name = () => world.db.read(`users/${X}`).displayName;
    const firstName = () => name().split(" ")[0];
    const agiGroup = X === "amara" ? "Group B" : "Group C";

    before(async () => {
      await startingState();
    });

    test("the starting state: a place on AGI Strategy only, in a group and told; Group T has met twice", async () => {
      assert.equal(world.db.read(applicationPath(X)).sent.rankedProgrammeIds.includes(TAIS), rankedTais);
      const places = await readPlaces();
      assert.deepEqual(places.holdingOf(X).places, [AGI]);
      assert.deepEqual(places.holdersOn(TAIS), ["hana", "wen"]);
      assert.deepEqual([places.tally(TAIS).placed, places.tally(TAIS).accepted, places.free(TAIS)], [2, 2, 0]);
      assert.ok(world.db.read(seatPath(RUN.agi, X)).allocatedEmailAt instanceof Date);
      assert.ok(world.db.read(`courseRuns/${RUN.tais}`).allocationPublishedAt instanceof Date);
      for (const week of [1, 2]) assert.ok(world.db.read(registerPath(week)).pushedAt instanceof Date);
      assert.equal(seat(X), undefined);
    });

    test("1. Give a second place: the readers say AGI Strategy and Technical AI Safety, and the person is emailed the admin's message and nobody else", async () => {
      const agiBefore = structuredClone(world.db.read(decisionPath(X)).programmes[AGI]);
      const application = JSON.stringify(world.db.read(applicationPath(X)));
      const read = await call("zach", secondPlace.GET, { roundId: ROUND, uid: X });
      assert.equal(read.status, 200, JSON.stringify(read.body));
      assert.deepEqual(read.body.secondPlace.holds, { programmeId: AGI, shortName: world.db.read(formPathOf()).programmes[AGI].shortName });
      assert.deepEqual(read.body.secondPlace.given, []);
      assert.ok(read.body.secondPlace.choices.some((choice) => choice.programmeId === TAIS));
      const given = await call("zach", secondPlace.PUT, { roundId: ROUND, uid: X }, { body: { programmeId: TAIS, reason: REASON, message: MESSAGE } });
      assert.equal(given.status, 200, JSON.stringify(given.body));
      assert.deepEqual(
        given.body.secondPlace.given.map((place) => [place.programmeId, place.reason, place.seated]),
        [[TAIS, REASON, false]],
      );
      const stored = normalise.normaliseDecision(`${ROUND}__${X}`, world.db.read(decisionPath(X)));
      assert.deepEqual([stored.exception.programmeIds, stored.exception.reason, stored.exception.setByUid], [[TAIS], REASON, "zach"]);
      assert.deepEqual(
        [stored.programmes[TAIS].decision, stored.programmes[TAIS].poolReason, stored.programmes[TAIS].couldSuitProgrammeId, stored.programmes[TAIS].decidedByUid],
        ["accept", null, null, "zach"],
      );
      assert.deepEqual(world.db.read(decisionPath(X)).programmes[AGI], agiBefore, "AGI Strategy's entry is untouched");
      // The person's own application is never written.
      assert.equal(JSON.stringify(world.db.read(applicationPath(X))), application);
      // One line in the log, about them by id, naming nobody.
      const lines = world.db
        .paths()
        .filter((path) => path.startsWith("courseAudit/"))
        .map((path) => world.db.read(path))
        .filter((row) => row.kind === "application-exception");
      assert.equal(lines.length, 1);
      assert.deepEqual([lines[0].subjectUid, lines[0].roundId, lines[0].runId, lines[0].programmeId, lines[0].reason], [X, ROUND, "", TAIS, REASON]);
      assert.ok(!JSON.stringify(lines[0]).includes(name()), "the line does not name them");
      // The admin's own message goes to them at that moment, and to nobody else.
      assert.equal(mailNow().length, 1);
      assert.ok(JSON.stringify(world.mail[0]).includes(MESSAGE));
      world.mail.length = 0;
      assert.deepEqual(world.pushes, []);

      const places = await readPlaces();
      assert.deepEqual(places.holdingOf(X).places, [AGI, TAIS]);
      assert.ok(places.holdersOn(AGI).includes(X));
      assert.deepEqual(places.holdersOn(TAIS), [X, "hana", "wen"].sort());
      assert.equal(places.tally(TAIS).placed, 3);
      // `accepted` counts only the programmes a person ranked, so somebody who
      // did not rank it holds a place there without being counted accepted.
      assert.equal(places.tally(TAIS).accepted, rankedTais ? 3 : 2);
      // Two places, three held: free places never go below zero, so this reads
      // 0 free, exactly as it did before the exception.
      assert.equal(places.free(TAIS), 0);

      const panel = (await call("zach", routes.run.GET, programmeParams(TAIS))).body.panel;
      assert.deepEqual([panel.holders, panel.onTheList, panel.toHandOver.map((who) => who.uid)], [3, 2, [X]]);
      assert.equal(panel.blocked, null);
    });

    test("2. the hand-over for Technical AI Safety makes X's row alone and emails nobody", async () => {
      const others = () => ["wen", "hana"].map((uid) => JSON.stringify(world.db.read(`courseApplications/${RUN.tais}__${uid}`)));
      const before = others();
      const pressed = await join_.press("zach", TAIS);
      assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
      assert.deepEqual(pressed.body.receipt, { handedOver: 1, alreadyThere: 2 });
      const row = world.db.read(`courseApplications/${RUN.tais}__${X}`);
      assert.deepEqual(
        [row.runId, row.courseId, row.uid, row.displayName, row.status, row.fromForm],
        [RUN.tais, COURSE.tais, X, name(), "accepted", { roundId: ROUND, programmeId: TAIS }],
      );
      assert.deepEqual(others(), before);
      assert.equal(world.db.read(`courseRuns/${RUN.tais}`).applicationCounts.accepted, 3);
      assert.equal(world.db.read(`courseRuns/${RUN.tais}`).status, "running");
      assert.deepEqual(mailNow(), []);
      assert.deepEqual(world.pushes, []);
    });

    test("3. placed in Group T on the board: the seat joins at the group's week 3", async () => {
      assert.equal(world.db.read(`courseGroups/${T}`).memberCount, 2);
      const placed = await placeOn(RUN.tais, [{ uid: X, groupId: T }]);
      assert.deepEqual(placed.body, { ok: true, placed: 1, rejected: [] });
      assert.deepEqual(seat(X), {
        runId: RUN.tais,
        courseId: COURSE.tais,
        uid: X,
        groupId: T,
        status: "active",
        role: "learner",
        applicationId: `${RUN.tais}__${X}`,
        joinedWeekNumber: 3,
        createdAt: NOW,
        updatedAt: NOW,
      });
      // The seat the board makes carries no `attendance` figures until a
      // register of the group is finished or corrected.
      assert.equal(world.db.read(`courseGroups/${T}`).memberCount, 3);
      assert.deepEqual(mailNow(), []);
    });

    test("6, before step 4: X is a row of week 1 with no mark, and a correction is refused", async () => {
      const read = await readT("zach", 1);
      assert.equal(read.status, 200, JSON.stringify(read.body));
      assert.deepEqual(read.body.members.find((member) => member.uid === X).joinedWeekNumber, 3);
      assert.equal(read.body.records.w01[X], undefined);
      const register = JSON.stringify(world.db.read(registerPath(1)));
      const refused = await correctT("zach", 1, [{ uid: X, status: "present" }]);
      assert.deepEqual([refused.status, refused.body.error], [400, `${name()} hadn't joined the group in week 1.`]);
      assert.equal(JSON.stringify(world.db.read(registerPath(1))), register);
    });

    test("4. \"In the group since week 1\" on their page under the programme: the seat and one History row, nobody emailed", async () => {
      const params = { roundId: ROUND, programmeId: TAIS, uid: X };
      const page = await personPage.loadTeamPersonPage(world.db, sessionOf("zach"), ROUND, TAIS, X);
      assert.equal(page.status, "ok");
      assert.deepEqual([page.view.joinedWeek.weekNumber, page.view.joinedWeek.reached], [3, 3]);
      // The group's clock is in week 3: a later week is refused, with nothing written.
      const later = await call("zach", joinedWeek.POST, params, { body: { weekNumber: 4, reason: CORRECTION }, course: true });
      assert.deepEqual([later.status, later.body.error], [409, "Group T is in week 3, so choose a week from 1 to 3."]);
      assert.equal(seat(X).joinedWeekNumber, 3);
      const set = await call("zach", joinedWeek.POST, params, { body: { weekNumber: 1, reason: CORRECTION }, course: true });
      assert.equal(set.status, 200, JSON.stringify(set.body));
      assert.equal(seat(X).joinedWeekNumber, 1);
      const rows = world.db
        .paths()
        .filter((path) => path.startsWith("courseAudit/"))
        .map((path) => world.db.read(path))
        .filter((row) => row.kind === "member-joined-week");
      assert.equal(rows.length, 1);
      assert.deepEqual(
        [rows[0].runId, rows[0].groupId, rows[0].subjectUid, rows[0].before, rows[0].after, rows[0].reason, rows[0].emailed],
        [RUN.tais, T, X, { joinedWeekNumber: 3 }, { joinedWeekNumber: 1 }, CORRECTION, 0],
      );
      assert.deepEqual(mailNow(), []);
    });

    test("5. Publish emails X their group and Group T's facilitator who has joined, and nobody else", async () => {
      const others = () => ["wen", "hana"].map((uid) => JSON.stringify(seat(uid)));
      const before = others();
      const published = await publishRun(RUN.tais);
      assert.equal(published.status, 200, JSON.stringify(published.body));
      assert.deepEqual(published.body.report.people, { sent: 1, held: 0, suppressed: 0 });
      assert.deepEqual(published.body.report.joined, { sent: 1, held: 0, suppressed: 0 });
      assert.deepEqual(published.body.report.facilitators, { sent: 0, held: 0, suppressed: 0 });
      // No "[TEST]": the wording was tested on this run's first press.
      assert.deepEqual(mailNow(), [
        [`${X}@example.com`, "Your Technical AI Safety group: Wednesdays at 6pm"],
        ["fiona@example.com", `${firstName()} has joined Group T`],
      ]);
      assert.deepEqual(world.pushes, [
        {
          uid: X,
          title: "You've got a place",
          body: "Technical AI Safety Fellowship: you're in Group T. The details are in your email.",
          url: `/learn/${RUN.tais}`,
        },
      ]);
      const told = seat(X);
      assert.deepEqual(
        [told.joinedWeekNumber, told.allocatedEmailAt, told.allocatedEmailDelivery, told.toldGroupId],
        [1, NOW, "sent", T],
      );
      assert.deepEqual(others(), before);
      world.mail.length = 0;
      world.pushes.length = 0;
    });

    test("6. after Publish: week 1's register lists X with no mark; X's own page says Not marked", async () => {
      const read = await readT("zach", 1);
      assert.equal(read.status, 200);
      assert.deepEqual(read.body.members.map((member) => [member.uid, member.joinedWeekNumber]), [
        [X, 1],
        ["hana", 1],
        ["wen", 1],
      ].sort());
      assert.deepEqual(Object.keys(read.body.records.w01).sort(), ["hana", "wen"]);
      assert.equal(seat(X).attendance, undefined);

      const own = await ownView(X);
      assert.equal(own.currentWeek.weekNumber, 3);
      assert.deepEqual(own.sessions.map((line) => [line.weekNumber, line.status]), [[1, null], [2, null]]);
      assert.deepEqual([own.rollup.sessionsHeld, own.rollup.absent], [0, 0]);
      // 7. The work of weeks 1 and 2 reads as joined late, with no day it was
      // due; week 3's is due at its session.
      for (const week of [1, 2]) {
        const work = own.weeks.find((each) => each.n === week).work;
        assert.deepEqual([work.dueBy, work.dueAt, work.state], ["joined-late", null, "open"]);
      }
      assert.deepEqual(own.weeks.find((each) => each.n === 3).work.dueBy, "session");
      assert.deepEqual(own.weeks.filter((each) => each.published).map((each) => each.n), [1, 2, 3, 4]);
    });

    test("8. a later push counts weeks 1 and 2 as absences in X's stored figures", async () => {
      at(DURING_W3);
      const marked = await markT(3, [
        { uid: "wen", status: "present" },
        { uid: "hana", status: "present" },
        { uid: X, status: "present" },
      ]);
      assert.equal(marked.status, 200, JSON.stringify(marked.body));
      assert.equal((await finishT(3)).status, 200);
      // Finishing week 3 rebuilds X's figures from week 1, and the two weeks
      // before X was placed count as absent: 1 of 3 attended.
      const figures = seat(X).attendance;
      assert.deepEqual(
        [figures.sessionsHeld, figures.attendedInFull, figures.absent, figures.lastPushedSessionKey],
        [3, 1, 2, "w03"],
      );
      // Finishing week 3 sends "Week 4 is open" to the group, X included.
      assert.deepEqual(mailNow().sort(), [
        [`${X}@example.com`, "Week 4 is open: Week 4 theme"],
        ["hana@example.com", "Week 4 is open: Week 4 theme"],
        ["wen@example.com", "Week 4 is open: Week 4 theme"],
      ].sort());
      world.mail.length = 0;
      // X's own page and the team's person page still read weeks 1 and 2 as
      // Not marked, beside stored figures that count them absent.
      const own = await ownView(X);
      assert.deepEqual(own.sessions.map((line) => [line.weekNumber, line.status]), [[1, null], [2, null], [3, "present"]]);
      assert.deepEqual([own.rollup.sessionsHeld, own.rollup.absent], [3, 2]);
      const page = await personPage.loadTeamPersonPage(world.db, sessionOf("zach"), ROUND, TAIS, X);
      assert.equal(page.status, "ok");
      assert.deepEqual(page.view.attendance.lines.slice(0, 3).map((line) => line.said), ["Not marked", "Not marked", "In the room"]);
      assert.deepEqual([page.view.joinedWeek.weekNumber, page.view.joinedWeek.reached], [1, 3]);
      at("2026-11-19T10:00:00Z");
    });

    test("6 and 8. correcting weeks 1 and 2 marks X present, emails nobody, and the figures follow", async () => {
      const w1 = await correctT("zach", 1, [{ uid: X, status: "present" }]);
      assert.equal(w1.status, 200, JSON.stringify(w1.body));
      assert.deepEqual([w1.body.marked, w1.body.logged], [1, 1]);
      assert.equal(world.db.read(registerPath(1)).records[X], "present");
      assert.deepEqual([seat(X).attendance.attendedInFull, seat(X).attendance.absent], [2, 1]);
      const w2 = await correctT("zach", 2, [{ uid: X, status: "present" }]);
      assert.equal(w2.status, 200, JSON.stringify(w2.body));
      assert.deepEqual([seat(X).attendance.sessionsHeld, seat(X).attendance.attendedInFull, seat(X).attendance.absent], [3, 3, 0]);
      assert.deepEqual(mailNow(), []);
      const own = await ownView(X);
      assert.deepEqual(own.sessions.map((line) => [line.weekNumber, line.status, line.correctedOn]), [
        [1, "present", "2026-11-19"],
        [2, "present", "2026-11-19"],
        [3, "present", null],
      ]);
    });

    test("7. X's member area lists both runs; the application page and list say AGI Strategy only", async () => {
      const runs = await join_.me(X);
      assert.deepEqual(runs.map((run) => [run.runId ?? run.id, run.groupName ?? run.group]), [
        [RUN.tais, "Group T"],
        [RUN.agi, agiGroup],
      ]);
      const application = await call(X, ownApplication.GET, { roundId: ROUND });
      assert.equal(application.status, 200);
      // The application page tells X about AGI Strategy alone: the result
      // names one programme, and nothing on it says Technical AI Safety.
      assert.deepEqual(application.body.application.result, {
        kind: "accepted",
        programmeId: AGI,
        publishedAt: "2026-10-23T08:00:00.000Z",
      });
      const list = await call(X, ownApplications.GET, {});
      assert.equal(list.status, 200);
      assert.equal(list.body.rows.length, 1);
      assert.equal(list.body.rows[0].application.status, "accepted");
      assert.ok(!JSON.stringify(list.body).includes(TAIS));
    });

    test("9. Technical AI Safety's lead, who is not an admin: the People tab and X's person page", async () => {
      const asLead = await peopleLoad.loadProgrammePeople(world.db, sessionOf("tess"), ROUND, TAIS);
      assert.equal(asLead.status, "ok");
      const asAdmin = await peopleLoad.loadProgrammePeople(world.db, sessionOf("zach"), ROUND, TAIS);
      assert.deepEqual(asAdmin.view.rows.map((row) => [row.uid, row.category, row.group]), [
        [X, "holding", "Group T"],
        ["hana", "holding", "Group T"],
        ["wen", "holding", "Group T"],
      ].sort());
      const page = await personPage.loadTeamPersonPage(world.db, sessionOf("tess"), ROUND, TAIS, X);
      if (rankedTais) {
        assert.deepEqual(asLead.view.rows.map((row) => row.uid), [X, "hana", "wen"].sort());
        assert.equal(page.status, "ok");
        // "In the group since week N" is an admin's alone.
        assert.equal(page.view.joinedWeek, undefined);
      } else {
        // A lead reads only the applications that ranked their programme, so
        // the lead does not see X on the People tab, and X's person page
        // answers "not here", although X is in Group T and on its registers.
        assert.deepEqual(asLead.view.rows.map((row) => row.uid), ["hana", "wen"]);
        assert.equal(page.status, "not-here");
      }
    });

    test("9. X says they can't make it: they leave AGI Strategy's run, and their seat in Group T goes with it", async () => {
      const memberCount = world.db.read(`courseGroups/${T}`).memberCount;
      const replied = await join_.reply(X, { reply: "cant-make-it", reason: { kind: "times" } });
      assert.equal(replied.status, 200, JSON.stringify(replied.body));
      assert.equal(replied.body.application.status, "withdrawn");
      assert.equal(world.db.read(seatPath(RUN.agi, X)).status, "withdrawn");
      // The reply takes X out of the term, so X holds no place anywhere, and
      // the seat in Group T is left by the same leave, with the same email.
      assert.deepEqual(mailNow().sort(), [
        [`${X}@example.com`, "You've left AGI Strategy Fellowship"],
        [`${X}@example.com`, "You've left Technical AI Safety Fellowship"],
      ]);
      const places = await readPlaces();
      assert.equal(places.holdingOf(X), null);
      assert.deepEqual(places.holdersOn(TAIS), ["hana", "wen"]);
      assert.deepEqual([places.tally(TAIS).placed, places.free(TAIS)], [2, 0]);
      assert.deepEqual([seat(X).status, seat(X).groupId], ["withdrawn", T]);
      assert.ok(seat(X).droppedOutAt instanceof Date);
      assert.equal(world.db.read(`courseGroups/${T}`).memberCount, memberCount - 1);
      const asAdmin = await peopleLoad.loadProgrammePeople(world.db, sessionOf("zach"), ROUND, TAIS);
      assert.deepEqual(asAdmin.view.rows.map((row) => row.uid), ["hana", "wen"]);
      // A second press of the same reply leaves nothing more and emails nobody.
      world.mail.length = 0;
      const again = await join_.reply(X, { reply: "cant-make-it", reason: { kind: "times" } });
      assert.ok(again.status < 500, JSON.stringify(again.body));
      assert.deepEqual(mailNow(), []);
    });
  });
}

/**
 * The second place, given and Published on Group T as the steps above do it,
 * from the starting state: X then holds a seat in Group T they have been told
 * about.
 */
async function inGroupT(X) {
  const given = await call("zach", secondPlace.PUT, { roundId: ROUND, uid: X }, { body: { programmeId: TAIS, reason: REASON, message: MESSAGE } });
  assert.equal(given.status, 200, JSON.stringify(given.body));
  assert.equal((await join_.press("zach", TAIS)).status, 200);
  assert.deepEqual((await placeOn(RUN.tais, [{ uid: X, groupId: T }])).body, { ok: true, placed: 1, rejected: [] });
  const published = await publishRun(RUN.tais);
  assert.equal(published.status, 200, JSON.stringify(published.body));
  assert.ok(seat(X).allocatedEmailAt instanceof Date);
  world.mail.length = 0;
  world.pushes.length = 0;
}

/**
 * The store's transactions, failing while `failing` is true for any that
 * reads a seat on Technical AI Safety's run: the leave of the second place,
 * and nothing the reply or the first leave reads.
 */
function failTaisSeats() {
  const original = world.db.runTransaction.bind(world.db);
  const state = { failing: true };
  world.db.runTransaction = (fn, ...rest) =>
    original(
      (tx) =>
        fn(
          new Proxy(tx, {
            get(target, key) {
              const value = target[key];
              if (key !== "get" || !state.failing) return typeof value === "function" ? value.bind(target) : value;
              return (ref, ...args) => {
                if (String(ref?.path ?? "").startsWith(`courseEnrolments/${RUN.tais}__`)) throw new Error("the store is unavailable");
                return target.get(ref, ...args);
              };
            },
          }),
        ),
      ...rest,
    );
  return state;
}

describe("giving the first place back, when leaving the second place's group fails", () => {
  const X = "dev";
  before(async () => {
    await startingState();
    await inGroupT(X);
  });

  test("the answer is the reply's own, the first place is given back, and the second seat stays until the next press", async () => {
    const state = failTaisSeats();
    const errors = mock.method(console, "error", () => {});
    const replied = await join_.reply(X, { reply: "cant-make-it", reason: { kind: "times" } });
    errors.mock.restore();
    assert.equal(replied.status, 200, JSON.stringify(replied.body));
    assert.equal(replied.body.application.status, "withdrawn");
    assert.equal(world.db.read(seatPath(RUN.agi, X)).status, "withdrawn");
    assert.equal(seat(X).status, "active");
    assert.ok(errors.mock.calls.some((call) => String(call.arguments[0]).includes("second place")));
    assert.deepEqual(mailNow(), [[`${X}@example.com`, "You've left AGI Strategy Fellowship"]]);

    // The same reply again, with the store back: it finishes the leave the failure left, and nothing else.
    state.failing = false;
    world.mail.length = 0;
    const again = await join_.reply(X, { reply: "cant-make-it", reason: { kind: "times" } });
    assert.ok(again.status < 500, JSON.stringify(again.body));
    assert.equal(seat(X).status, "withdrawn");
    assert.equal(world.db.read(seatPath(RUN.agi, X)).status, "withdrawn");
    assert.deepEqual(mailNow(), [[`${X}@example.com`, "You've left Technical AI Safety Fellowship"]]);

    // And a third press leaves nothing more.
    world.mail.length = 0;
    await join_.reply(X, { reply: "cant-make-it", reason: { kind: "times" } });
    assert.deepEqual(mailNow(), []);
  });
});

describe("giving the first place back before its group went out, with the second place in a told group", () => {
  const X = "dev";
  before(async () => {
    // AGI Strategy's people are handed over and nobody is placed or told there.
    await startingState({ notOnAgi: X });
    await inGroupT(X);
  });

  test("the reply gives the place back on the form, and the seat in Group T is left the same way", async () => {
    assert.equal(world.db.read(seatPath(RUN.agi, X)), undefined);
    const replied = await join_.reply(X, { reply: "cant-make-it", reason: { kind: "times" } });
    assert.equal(replied.status, 200, JSON.stringify(replied.body));
    assert.equal(replied.body.application.status, "withdrawn");
    assert.deepEqual([seat(X).status, seat(X).groupId], ["withdrawn", T]);
    assert.ok(seat(X).droppedOutAt instanceof Date);
    assert.deepEqual(mailNow(), [[`${X}@example.com`, "You've left Technical AI Safety Fellowship"]]);
    const places = await readPlaces();
    assert.equal(places.holdingOf(X), null);
    assert.ok(!places.holdersOn(TAIS).includes(X));
  });
});
