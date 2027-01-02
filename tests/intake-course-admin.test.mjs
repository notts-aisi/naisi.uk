/**
 * THE COURSE ADMIN SCREENS' WRITER AND THEIR READS (run via `npm test`).
 *
 * An admin makes a term, says what kind a course is, adds the course to the
 * term and configures the intake that makes, with nothing typed into a
 * database. This suite holds the one writer that did not exist (`updateIntake`
 * and its route, `PUT /api/admissions/forms/[roundId]/programmes/[programmeId]/intake`)
 * and what the screens read.
 *
 * 1. THE WHOLE JOURNEY, as an admin, read back through the intake view.
 * 2. WHO MAY: each write is refused for the intake's lead, a reviewer, the
 *    lead of another programme, a course author, a member, somebody signed
 *    out and a view-as session, and nothing is written.
 * 3. OPENING APPLICATIONS: refused with no current test of the confirmation
 *    email, with a stale one, for an invitation-only intake and with no
 *    apply-by date; allowed with a planted current test; the switch moves
 *    draft to open to closed to open and never back to a draft.
 * 4. THE LEAD is checked against their live account inside the transaction,
 *    and the round's union and the reviewer flag are kept as
 *    `setProgrammeRoles` keeps them.
 * 5. WEEK 1 is the intake's and its run's first day, held by the run's own
 *    refusals.
 * 6. A COMBINED FORM is refused and never written to.
 * 7. THE TIMELINE starts as a copy of the course page's weekly themes and is
 *    saved within its limits.
 * 8. THE COURSE'S TABS, for a course with an Autumn programme and a Spring
 *    intake, and for a reader who is not an admin.
 * 9. THE FORM'S OWN ARITHMETIC: London time in and out, across a clock change.
 *
 * Real: every handler and library loaded. Faked: `server-only`,
 * `next/server`, the Admin SDK's sentinels and handle, the session, the
 * view-as guard and the mail door, which records and sends nothing.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { AGI, COURSE, INTAKE, RUN, ROUND, TERM, WHILE_SPRING_OPEN, intakeEntry, termSeed } from "./lib/perCourseTermWorld.mjs";

CAST.cora = { ...session("cora", "member", false, "Cora Author"), permissions: { ...session("x", "member", false, "x").permissions, draftCourse: true } };

CAST.cory = { ...session("cory", "member", false, "Cory Approver"), permissions: { ...session("x", "member", false, "x").permissions, approveCourse: true } };
CAST.chas = session("chas", "committee", false, "Chas Pike");

const made = makeWorld("__courseAdmin");
const { world, reset, call, everything, formRoute, courseRoute, lib, loadTs } = made;

const write = await lib("applications", "intakes", "write.ts");
const parse = await lib("applications", "intakes", "parse.ts");
const intakeLoad = await lib("applications", "intakes", "load.ts");
const adminLoad = await lib("applications", "intakes", "adminLoad.ts");
const confirmation = await lib("applications", "intakes", "confirmationTest.ts");
const formState = await lib("applications", "intakes", "formState.ts");
const tabs = await lib("courses", "coursePage", "adminTabs.ts");
const panelWords = await lib("applications", "intakes", "words.ts");
const intakeModel = await lib("applications", "intakes", "model.ts");

const termsRoute = await loadTs(join("app", "api", "admissions", "forms", "terms", "route.ts"));
const coursesRoute = await formRoute("courses");
const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");
const kindRoute = await courseRoute("[courseId]", "kind-and-colour");

const NEW_TERM = { label: "Summer 2027", startsOn: "2027-04-26", endsOn: "2027-06-25" };
const WHEN = new Date("2027-04-01T12:00:00Z");

const fresh = (options = {}) =>
  reset(
    termSeed({
      ...options,
      over: {
        "users/cora": userDoc(CAST.cora),
        "users/cory": userDoc(CAST.cory),
        "users/chas": userDoc(CAST.chas),
        // The AGI course's page has two weekly themes the new intake's timeline starts from.
        [`coursePages/${COURSE.tais}`]: {
          weeklyThemes: [
            { weekNumber: 2, title: "Interpretability", blurb: "Looking inside a model." },
            { weekNumber: 1, title: "What is alignment", blurb: "The problem, stated." },
          ],
        },
        ...(options.over ?? {}),
      },
    }),
  );

/** The intake's side document's path. */
const settingsPath = (termId, intakeId) => `intakeSettings/${termId}__${intakeId}`;

/** A confirmation test as the applying package will record one: the fingerprint of the wording as it stands. */
function currentTest(settingsData = {}) {
  const wording = confirmation.confirmationWordingFingerprint({
    outcomeWording: settingsData.outcomeWording ?? {},
  });
  return { byUid: "zach", at: new Date("2027-04-01T10:00:00Z"), wording };
}

/** Make a term and add the TAIS course to it, as an admin. Returns the ids. */
async function termWithIntake(courseId = COURSE.tais) {
  const term = await call("zach", termsRoute.POST, {}, { body: NEW_TERM });
  assert.equal(term.status, 201);
  const added = await call("zach", coursesRoute.POST, { roundId: term.body.id }, { body: { courseId } });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  return { termId: term.body.id, intakeId: added.body.intakeId, runId: added.body.runId };
}

const put = (uid, termId, intakeId, body, extra = {}) =>
  call(uid, intakeRoute.PUT, { roundId: termId, programmeId: intakeId }, { body, ...extra });

const FULL = {
  opensAt: "2027-05-01T08:00:00.000Z",
  applyBy: "2027-05-20T22:59:00.000Z",
  resultsBy: "2027-05-28",
  week1: "2027-06-07",
  places: 30,
  joinMode: "form",
  leadUid: "tess",
};

// ---------------------------------------------------------------------------
// 1. The whole journey
// ---------------------------------------------------------------------------

describe("an admin runs the whole journey through the routes", () => {
  test("make a term, set a course's kind, add the course, configure the intake, and read it back through the intake view", async () => {
    fresh();
    // The course says what it is first: nothing guesses a kind.
    const noKind = await call("zach", coursesRoute.POST, { roundId: (await call("zach", termsRoute.POST, {}, { body: NEW_TERM })).body.id }, { body: { courseId: COURSE.other } });
    assert.equal(noKind.status, 409);
    const kind = await call("zach", kindRoute.PUT, { courseId: COURSE.other }, { body: { kind: "incubator", colour: null }, course: true });
    assert.deepEqual([kind.status, kind.body], [200, { kind: "incubator", colour: null }]);

    const termId = world.db.paths().find((path) => path.startsWith("admissionRounds/summer-2027")).split("/")[1];
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.other } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    const { intakeId, runId } = added.body;

    const saved = await put("zach", termId, intakeId, FULL);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.intake.leadName, "Tess Okoro");

    const [view] = await intakeLoad.loadTermIntakes(world.db, termId, WHEN);
    assert.deepEqual(
      [view.leadUid, view.places, view.joinMode, view.resultsBy, view.week1, view.status],
      ["tess", 30, "form", "2027-05-28", "2027-06-07", "draft"],
    );
    assert.equal(view.opensAt.toISOString(), FULL.opensAt);
    assert.equal(view.applyBy.toISOString(), FULL.applyBy);
    // Its run's first day is the intake's week 1, and applications are still closed.
    assert.equal(world.db.read(`courseRuns/${runId}`).startDate, "2027-06-07");
    assert.equal(world.db.read(`admissionRounds/${termId}`).programmes[intakeId].applications, "draft");
    assert.deepEqual(world.mail, []);
  });

  test("the panel an admin's page reads carries the words and the links", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    await put("zach", termId, intakeId, FULL);
    const panel = await adminLoad.loadIntakePanel(world.db, termId, intakeId, WHEN);
    assert.equal(panel.tabName, "Summer 2027 intake");
    assert.equal(panel.statusWords, "Not open yet");
    assert.equal(panel.joinWords, "Application form");
    assert.equal(panel.placesWords, "30 places");
    assert.equal(panel.confirmation, "none");
    assert.equal(panel.links.applications, null);
    // CHANGED ON PURPOSE: an intake's way into the hub is its home; Overview says there is no programme here for one.
    assert.match(panel.links.hub, new RegExp(`/admin/admissions/forms/${termId}/programmes/${intakeId}/home$`));
    // An intake of no term is no panel.
    assert.equal(await adminLoad.loadIntakePanel(world.db, termId, "no-such-intake", WHEN), null);
    assert.equal(await adminLoad.loadIntakePanel(world.db, ROUND, AGI, WHEN), null);
  });

  test("the body is read before any document: an empty or malformed one is the same answer for an admin", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const before = everything();
    for (const [body, error] of [
      [undefined, parse.SAY_WHAT_CHANGES],
      [{}, parse.SAY_WHAT_CHANGES],
      [{ opensAt: "not a time" }, parse.NOT_AN_INSTANT],
      [{ resultsBy: "2027-02-30" }, parse.NOT_A_DAY],
      [{ places: -1 }, parse.NOT_PLACES],
      [{ places: 2.5 }, parse.NOT_PLACES],
      [{ joinMode: "walk-in" }, parse.NOT_A_JOIN_MODE],
      [{ applications: "paused" }, parse.NOT_A_SWITCH],
      [{ leadUid: "" }, parse.NOT_A_LEAD],
      [{ opensAt: "2027-05-20T00:00:00Z", applyBy: "2027-05-01T00:00:00Z" }, "Apply by has to come after applications open."],
    ]) {
      for (const [where, ids] of [["the intake", [termId, intakeId]], ["no such intake", ["no-such-term__n0thing0", "no-such-intake"]]]) {
        const refused = await put("zach", ids[0], ids[1], body);
        assert.deepEqual([refused.status, refused.body], [400, { error }], `${where}: ${JSON.stringify(body)}`);
      }
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 2. Who may
// ---------------------------------------------------------------------------

describe("everybody who is not an admin is refused, and nothing is written", () => {
  // The intake's lead, below, sends FULL, which names a lead and how people join: an admin's alone.
  const PEOPLE = [
    ["tess", "the intake's lead", 403, false],
    ["lloyd", "the intake's reviewer", 403, false],
    ["claudia", "the lead of another programme", 403, false],
    ["nadia", "the lead of the term's other intake", 403, false],
    ["cora", "a course author", 403, false],
    ["cory", "a course approver", 403, false],
    ["chas", "committee who is not SU-recognised", 403, false],
    ["yusuf", "SU-recognised committee named on nothing", 403, false],
    ["nobody", "a member", 403, false],
    [null, "somebody signed out", 401, false],
    ["zach", "an admin in a view-as session", 403, true],
  ];

  test("configuring an intake, before the body is read", async () => {
    for (const [uid, who, status, viewAs] of PEOPLE) {
      fresh();
      const before = everything();
      const refused = await put(uid, TERM, INTAKE, FULL, { viewAs });
      assert.equal(refused.status, status, `${who}: ${JSON.stringify(refused.body)}`);
      assert.equal(everything(), before, who);
      // The same answer with no body at all. CHANGED ON PURPOSE: the intake's lead now configures
      // it, but for who leads, how people join, the switch and taking it off (FULL carries the
      // first two, so the whole change is refused above); with no body the lead meets the body check.
      const empty = await put(uid, TERM, INTAKE, undefined, { viewAs });
      assert.equal(empty.status, uid === "tess" ? 400 : status, `${who} with no body`);
    }
  });

  test("setting a course's kind and colour", async () => {
    for (const [uid, who, status, viewAs] of PEOPLE) {
      fresh();
      const before = everything();
      const refused = await call(uid, kindRoute.PUT, { courseId: COURSE.other }, { body: { kind: "fellowship", colour: null }, viewAs, course: true });
      assert.equal(refused.status, status, who);
      assert.equal(everything(), before, who);
    }
  });

  test("making a term and adding a course to one", async () => {
    for (const [uid, who, status, viewAs] of PEOPLE) {
      fresh();
      const before = everything();
      const made1 = await call(uid, termsRoute.POST, {}, { body: NEW_TERM, viewAs });
      const made2 = await call(uid, coursesRoute.POST, { roundId: TERM }, { body: { courseId: COURSE.tais }, viewAs });
      assert.deepEqual([made1.status, made2.status], [status, status], who);
      assert.equal(everything(), before, who);
    }
  });

  test("the writer asks the session too, whatever a route did before it", async () => {
    fresh();
    const before = everything();
    // CHANGED ON PURPOSE: the intake's lead now changes its places (tests/intake-set-up.test.mjs
    // holds what a lead may and may not change), so the writer's own refusal is asked of the
    // intake's reviewer, who stands as SU-recognised committee and leads nothing here, and of a
    // member, who is refused before anything is read.
    const reviewer = await write.updateIntake(world.db, CAST.lloyd, TERM, INTAKE, { places: 3 });
    assert.deepEqual([reviewer.ok, reviewer.status, reviewer.error], [false, 403, write.ONLY_DECIDERS_CONFIGURE]);
    const member = await write.updateIntake(world.db, CAST.nobody, TERM, INTAKE, { places: 3 });
    assert.deepEqual([member.ok, member.status, member.error], [false, 403, write.ONLY_ADMINS_CONFIGURE]);
    const leadsAdminsField = await write.updateIntake(world.db, CAST.tess, TERM, INTAKE, { joinMode: "invitation" });
    assert.deepEqual([leadsAdminsField.ok, leadsAdminsField.status, leadsAdminsField.error], [false, 403, write.ONLY_ADMINS_FIELDS]);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 3. Opening applications
// ---------------------------------------------------------------------------

describe("opening applications", () => {
  const planted = (settings, over = {}) => ({ ...settings, ...over });
  // CHANGED ON PURPOSE: an opening names everything it still waits for in one refusal (the guided page's words),
  // and a first opening also waits for a reviewer and the questions said to be ready. Each test below that holds
  // one missing thing plants the other two (`readyButFor`), so its refusal names that one thing alone.
  const ONE_STEP = "1 step to do before you can open applications.";
  const NO_TEST = `${ONE_STEP} Emails: test the confirmation email.`;
  const NO_APPLY_BY = `${ONE_STEP} Dates: set the apply-by date.`;
  const READY_QUESTIONS = { questions: { byUid: "zach", at: WHEN } };
  // CHANGED ON PURPOSE: opening waits for the decisions-by date as for the apply-by date, so it is planted here too.
  function readyButFor(termId, intakeId, over = {}) {
    const path = settingsPath(termId, intakeId);
    world.db.seed(path, planted(world.db.read(path), { checked: READY_QUESTIONS, ...over }));
    world.db.poke(`admissionRounds/${termId}`, {
      [`programmes.${intakeId}.reviewerUids`]: ["lloyd"],
      [`programmes.${intakeId}.resultsBy`]: FULL.resultsBy,
    });
  }

  test("is refused with no current test of the confirmation email, and says why in one sentence", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    await put("zach", termId, intakeId, { applyBy: FULL.applyBy });
    readyButFor(termId, intakeId);
    const before = everything();
    const refused = await put("zach", termId, intakeId, { applications: "open" });
    assert.deepEqual([refused.status, refused.body], [409, { error: NO_TEST }]);
    assert.equal(everything(), before);
    assert.equal(world.db.read(`admissionRounds/${termId}`).programmes[intakeId].applications, "draft");
  });

  test("is refused with a test of wording that has changed since", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    await put("zach", termId, intakeId, { applyBy: FULL.applyBy });
    const path = settingsPath(termId, intakeId);
    const settings = world.db.read(path);
    readyButFor(termId, intakeId, { emailTests: { confirmation: currentTest(settings) }, outcomeWording: { confirmation: { subject: "Changed", body: "after the test" } } });
    assert.equal(confirmation.confirmationTestStanding(adminShape(world.db.read(path))).state, "stale");
    const refused = await put("zach", termId, intakeId, { applications: "open" });
    assert.deepEqual([refused.status, refused.body], [409, { error: NO_TEST }]);
  });

  test("is refused for an intake people join by invitation, and without an apply-by date", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const path = settingsPath(termId, intakeId);
    const settings = world.db.read(path);
    readyButFor(termId, intakeId, { emailTests: { confirmation: currentTest(settings) } });
    const noDate = await put("zach", termId, intakeId, { applications: "open" });
    assert.deepEqual([noDate.status, noDate.body], [409, { error: NO_APPLY_BY }]);
    const invitation = await put("zach", termId, intakeId, { applications: "open", applyBy: FULL.applyBy, joinMode: "invitation" });
    assert.deepEqual([invitation.status, invitation.body], [409, { error: write.INVITATION_ONLY }]);
    assert.equal(world.db.read(`admissionRounds/${termId}`).programmes[intakeId].applications, "draft");
  });

  test("is allowed once a current test is planted, then closed, then opened again, and never back to a draft", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const path = settingsPath(termId, intakeId);
    const settings = world.db.read(path);
    // CHANGED ON PURPOSE: a first opening also waits for a reviewer and the questions said to be
    // ready (tests/intake-set-up.test.mjs holds each refusal), so both are planted here beside the test.
    world.db.seed(path, planted(settings, { emailTests: { confirmation: currentTest(settings) }, checked: { questions: { byUid: "zach", at: WHEN } } }));
    world.db.poke(`admissionRounds/${termId}`, { [`programmes.${intakeId}.reviewerUids`]: ["lloyd"] });
    const stored = () => world.db.read(`admissionRounds/${termId}`).programmes[intakeId].applications;

    // CHANGED ON PURPOSE: the first opening waits for the decisions-by date too.
    const opened = await put("zach", termId, intakeId, { applications: "open", applyBy: FULL.applyBy, resultsBy: FULL.resultsBy });
    assert.equal(opened.status, 200, JSON.stringify(opened.body));
    assert.equal(stored(), "open");
    assert.equal(opened.body.intake.confirmation, "fresh");
    assert.equal(opened.body.intake.applications, "open");

    const backToDraft = await put("zach", termId, intakeId, { applications: "draft" });
    assert.deepEqual([backToDraft.status, backToDraft.body], [409, { error: write.BACK_TO_DRAFT }]);

    // An open intake is held to the same two: no clearing its deadline, no going to invitation.
    const noDeadline = await put("zach", termId, intakeId, { applyBy: null });
    assert.deepEqual([noDeadline.status, noDeadline.body], [409, { error: write.NEEDS_APPLY_BY }]);
    const invite = await put("zach", termId, intakeId, { joinMode: "invitation" });
    assert.deepEqual([invite.status, invite.body], [409, { error: write.INVITATION_ONLY }]);

    const closed = await put("zach", termId, intakeId, { applications: "closed" });
    assert.equal(closed.status, 200);
    assert.equal(stored(), "closed");
    const again = await put("zach", termId, intakeId, { applications: "open" });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(stored(), "open");
    assert.deepEqual(world.mail, []);
  });

  test("closed to open again needs a current test too: stale is refused, current is allowed", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const path = settingsPath(termId, intakeId);
    const settings = world.db.read(path);
    // CHANGED ON PURPOSE: the first opening waits for a reviewer and the questions said to be ready too.
    world.db.seed(path, planted(settings, { emailTests: { confirmation: currentTest(settings) }, checked: { questions: { byUid: "zach", at: WHEN } } }));
    world.db.poke(`admissionRounds/${termId}`, { [`programmes.${intakeId}.reviewerUids`]: ["lloyd"] });
    // CHANGED ON PURPOSE: the first opening waits for the decisions-by date too.
    assert.equal((await put("zach", termId, intakeId, { applications: "open", applyBy: FULL.applyBy, resultsBy: FULL.resultsBy })).status, 200);
    assert.equal((await put("zach", termId, intakeId, { applications: "closed" })).status, 200);
    // The wording changes after the test: closed to open is refused.
    world.db.poke(path, { outcomeWording: { confirmation: { subject: "Changed", body: "later" } } });
    const stale = await put("zach", termId, intakeId, { applications: "open" });
    assert.deepEqual([stale.status, stale.body], [409, { error: NO_TEST }]);
    // A test of the wording as it stands now lets it open.
    const now = world.db.read(path);
    world.db.poke(path, { emailTests: { confirmation: currentTest(now) } });
    assert.equal((await put("zach", termId, intakeId, { applications: "open" })).status, 200);
  });

  test("a draft cannot be closed, and a combined form's programme has no switch to move", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const refused = await put("zach", termId, intakeId, { applications: "closed" });
    assert.deepEqual([refused.status, refused.body], [409, { error: write.UNOPENED_CLOSE }]);
  });
});

/** The settings as the standing function reads them. */
function adminShape(data) {
  return { emailTests: data.emailTests ?? {}, outcomeWording: data.outcomeWording ?? {} };
}

describe("the confirmation test's standing", () => {
  test("none, stale and fresh, compared where it is used", () => {
    const base = { outcomeWording: {}, emailTests: {} };
    assert.deepEqual(confirmation.confirmationTestStanding(base), { state: "none" });
    const test = currentTest();
    const fresh1 = { ...base, emailTests: { confirmation: test } };
    assert.equal(confirmation.confirmationTestStanding(fresh1).state, "fresh");
    assert.equal(confirmation.confirmationTestIsCurrent(fresh1), true);
    const stale = { ...fresh1, outcomeWording: { confirmation: { subject: "New", body: "" } } };
    assert.equal(confirmation.confirmationTestStanding(stale).state, "stale");
    assert.equal(confirmation.confirmationTestIsCurrent(stale), false);
    // Put back to what was tested, it counts again.
    assert.equal(confirmation.confirmationTestIsCurrent({ ...stale, outcomeWording: {} }), true);
  });

  test("the settings reader keeps a confirmation test and wording beside the outcomes'", async () => {
    const normalise = await lib("applications", "intakes", "normalise.ts");
    const settings = normalise.normaliseIntakeSettings("x", {
      emailTests: { confirmation: { byUid: "zach", wording: "abc" }, toString: { byUid: "x", wording: "y" } },
      outcomeWording: { confirmation: { subject: "Got it", body: "Thanks" } },
    });
    assert.deepEqual(Object.keys(settings.emailTests), ["confirmation"]);
    assert.deepEqual(Object.keys(settings.outcomeWording), ["confirmation"]);
  });
});

// ---------------------------------------------------------------------------
// 4. The lead
// ---------------------------------------------------------------------------

describe("the lead is named against a live account, inside the transaction", () => {
  test("a member, somebody with no account and committee who are not SU-recognised are refused, and nothing is written", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const before = everything();
    for (const uid of ["nobody", "ghost-with-no-account", "chas"]) {
      const refused = await put("zach", termId, intakeId, { leadUid: uid, places: 5 });
      assert.equal(refused.status, 400, uid);
      assert.match(refused.body.error, /no longer has an account|cannot be named here/, uid);
    }
    assert.equal(everything(), before);
  });

  test("somebody whose standing falls while the save runs makes it run again and meet the refusal", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const before = JSON.stringify(world.db.read(`admissionRounds/${termId}`));
    world.db.beforeCommit = () => world.db.poke("users/tess", { suRecognised: false });
    const refused = await put("zach", termId, intakeId, { leadUid: "tess", places: 5 });
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
    assert.match(refused.body.error, /cannot be named here/);
    assert.equal(JSON.stringify(world.db.read(`admissionRounds/${termId}`)), before);
  });

  test("naming and replacing a lead keeps the round's union and the reviewer flag, as the roles writer does", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const named = await put("zach", termId, intakeId, { leadUid: "tess" });
    assert.equal(named.status, 200, JSON.stringify(named.body));
    assert.ok(world.db.read(`admissionRounds/${termId}`).reviewerUids.includes("tess"));
    assert.equal(world.db.read("users/tess").admissionsReviewer, true);
    const replaced = await put("zach", termId, intakeId, { leadUid: "yusuf" });
    assert.equal(replaced.status, 200);
    const round = world.db.read(`admissionRounds/${termId}`);
    assert.deepEqual(round.reviewerUids, ["yusuf"]);
    // Tess still leads Autumn's programmes on another round, so she keeps her flag; Yusuf gains one.
    assert.equal(world.db.read("users/tess").admissionsReviewer, true);
    assert.equal(world.db.read("users/yusuf").admissionsReviewer, true);
    const cleared = await put("zach", termId, intakeId, { leadUid: null });
    assert.equal(cleared.status, 200);
    assert.deepEqual(world.db.read(`admissionRounds/${termId}`).reviewerUids, []);
    assert.equal(world.db.read("users/yusuf").admissionsReviewer, false);
  });

  test("a lead who has since lost standing does not stop the intake's dates being saved", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    await put("zach", termId, intakeId, { leadUid: "tess" });
    world.db.poke("users/tess", { suRecognised: false });
    const saved = await put("zach", termId, intakeId, { leadUid: "tess", places: 12 });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(world.db.read(`admissionRounds/${termId}`).programmes[intakeId].places, 12);
  });
});

// ---------------------------------------------------------------------------
// 5. Week 1 and the run
// ---------------------------------------------------------------------------

describe("week 1 is the intake's and its run's first day", () => {
  test("it is written to the run, and the same day again is no change", async () => {
    fresh();
    const { termId, intakeId, runId } = await termWithIntake();
    assert.equal((await put("zach", termId, intakeId, { week1: "2027-06-07" })).status, 200);
    assert.equal(world.db.read(`courseRuns/${runId}`).startDate, "2027-06-07");
    assert.equal((await put("zach", termId, intakeId, { week1: "2027-06-07" })).status, 200);
  });

  test("it is refused once the run's groups have gone out, with the run's own sentence, and nothing is written", async () => {
    fresh();
    const { termId, intakeId, runId } = await termWithIntake();
    world.db.poke(`courseRuns/${runId}`, { allocationPublishedAt: new Date("2027-05-01T10:00:00Z") });
    const before = everything();
    const refused = await put("zach", termId, intakeId, { week1: "2027-06-14", places: 9 });
    assert.equal(refused.status, 409);
    const groups = await lib("courses", "groupPage", "words.ts");
    assert.equal(refused.body.error, groups.START_DATE_READ_ONLY);
    assert.equal(everything(), before);
  });

  test("it is refused while a publish is under way, and when the run is being destroyed", async () => {
    fresh();
    const { termId, intakeId, runId } = await termWithIntake();
    const lock = await lib("courses", "publishLock.ts");
    world.db.seed(`courseNudges/${lock.pressLockId(runId)}`, { claimedAtMs: Date.now() });
    const publishing = await put("zach", termId, intakeId, { week1: "2027-06-14" });
    assert.deepEqual([publishing.status, publishing.body.error], [409, (await lib("courses", "runStands", "saveDetails.ts")).BEING_PUBLISHED]);

    fresh();
    const second = await termWithIntake();
    world.db.poke(`courseRuns/${second.runId}`, { destroying: true });
    assert.deepEqual((await put("zach", second.termId, second.intakeId, { week1: "2027-06-14" })).body, { error: write.RUN_BEING_DESTROYED });

  });
});

describe("the order and range of an intake's dates", () => {
  test("week 1 is refused once the run is running, completed or cancelled", async () => {
    for (const status of ["running", "completed", "cancelled"]) {
      fresh();
      const { termId, intakeId, runId } = await termWithIntake();
      // CHANGED ON PURPOSE: a new intake's run has no first day, and week 1 can always be set the first time
      // (`tests/intake-run-no-first-day.test.mjs`, section 5). A run that holds a first day keeps it once started.
      world.db.poke(`courseRuns/${runId}`, { status, startDate: "2027-06-01" });
      const before = everything();
      const refused = await put("zach", termId, intakeId, { week1: "2027-06-14", places: 4 });
      assert.deepEqual([refused.status, refused.body], [409, { error: write.RUN_STARTED }], status);
      assert.equal(everything(), before, status);
    }
  });

  test("a run that is no longer on the site refuses a new week 1", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    world.db.poke(`admissionRounds/${termId}`, { [`programmes.${intakeId}.runId`]: "gone-run__run99999" });
    const refused = await put("zach", termId, intakeId, { week1: "2027-06-14" });
    assert.deepEqual([refused.status, refused.body], [409, { error: write.NO_RUN_FOR_START }]);
  });

  test("a first day, once set, cannot be cleared", async () => {
    fresh();
    const { termId, intakeId, runId } = await termWithIntake();
    assert.equal((await put("zach", termId, intakeId, { week1: "2027-06-07" })).status, 200);
    const before = everything();
    const refused = await put("zach", termId, intakeId, { week1: null });
    assert.deepEqual([refused.status, refused.body], [400, { error: write.WEEK1_CANNOT_CLEAR }]);
    assert.equal(everything(), before);
    assert.equal(world.db.read(`courseRuns/${runId}`).startDate, "2027-06-07");
    // Clearing a first day that was never set is no change.
    fresh();
    const second = await termWithIntake();
    assert.equal((await put("zach", second.termId, second.intakeId, { week1: null })).status, 200);
  });

  test("results by and week 1 are not before the apply-by day, compared as London days", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const before = everything();
    // Apply by 23:59 London on 20 May is 22:59 UTC the same day; a result on the 20th is fine, the 19th is not.
    const early = await put("zach", termId, intakeId, { applyBy: FULL.applyBy, resultsBy: "2027-05-19" });
    assert.deepEqual([early.status, early.body], [400, { error: write.RESULTS_BEFORE_DEADLINE }]);
    const first = await put("zach", termId, intakeId, { applyBy: FULL.applyBy, week1: "2027-05-19" });
    assert.deepEqual([first.status, first.body], [400, { error: write.WEEK1_BEFORE_DEADLINE }]);
    assert.equal(everything(), before);
    const fine = await put("zach", termId, intakeId, { applyBy: FULL.applyBy, resultsBy: "2027-05-20", week1: "2027-05-20" });
    assert.equal(fine.status, 200, JSON.stringify(fine.body));
    // Moving the deadline past an earlier results day is refused too.
    const later = await put("zach", termId, intakeId, { applyBy: "2027-06-30T10:00:00.000Z" });
    assert.deepEqual([later.status, later.body], [400, { error: write.RESULTS_BEFORE_DEADLINE }]);
  });

  test("an instant outside any real term and a lead that is not an id are answered 400, not 500", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const before = everything();
    for (const [body, error] of [
      [{ opensAt: "1970-01-01T00:00:00.000Z" }, parse.INSTANT_RANGE],
      [{ applyBy: "+275760-09-13T00:00:00.000Z" }, parse.INSTANT_RANGE],
      [{ leadUid: "a/b" }, parse.NOT_A_LEAD],
      [{ leadUid: "x".repeat(200) }, parse.NOT_A_LEAD],
      [{ leadUid: "__proto__" }, parse.NOT_A_LEAD],
    ]) {
      const refused = await put("zach", termId, intakeId, body);
      assert.deepEqual([refused.status, refused.body], [400, { error }], JSON.stringify(body));
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 6. A combined form
// ---------------------------------------------------------------------------

describe("a combined form is refused and never written to", () => {
  test("Autumn's form and its programme, as an admin", async () => {
    fresh();
    const before = everything();
    const refused = await put("zach", ROUND, AGI, FULL);
    assert.deepEqual([refused.status, refused.body], [409, { error: write.COMBINED_FORM }]);
    assert.equal(everything(), before);
    const gone = await put("zach", "older-round", AGI, FULL);
    assert.equal(gone.status, 404);
    // A round of the older kind that DOES hold an entry under that id is still no term.
    world.db.poke("admissionRounds/older-round", { programmeIds: [AGI], programmes: { [AGI]: intakeEntry() } });
    const beforeOlder = everything();
    const older = await put("zach", "older-round", AGI, FULL);
    assert.deepEqual([older.status, older.body], [404, { error: write.NO_TERM }]);
    assert.equal(everything(), beforeOlder);
  });

  test("a programme the term does not hold is no intake", async () => {
    fresh();
    const before = everything();
    const refused = await put("zach", TERM, "constructor", FULL);
    assert.equal(refused.status, 404);
    assert.equal((await put("zach", TERM, "no-such-intake", FULL)).body.error, write.NO_INTAKE);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 7. The timeline
// ---------------------------------------------------------------------------

describe("the timeline", () => {
  test("a new intake starts as a copy of the course page's weekly themes, in one phase named for the course", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const settings = world.db.read(settingsPath(termId, intakeId));
    assert.equal(settings.timeline.phases.length, 1);
    assert.deepEqual([settings.timeline.phases[0].name, settings.timeline.phases[0].colour], ["Technical AI Safety Fellowship", "programme"]);
    assert.deepEqual(
      settings.timeline.weeks.map((week) => [week.number, week.title, week.summary, week.phaseId]),
      [
        [1, "What is alignment", "The problem, stated.", settings.timeline.phases[0].id],
        [2, "Interpretability", "Looking inside a model.", settings.timeline.phases[0].id],
      ],
    );
  });

  test("a course page with no themes starts an empty timeline", async () => {
    fresh({ over: { [`coursePages/${COURSE.tais}`]: { weeklyThemes: [] } } });
    const { termId, intakeId } = await termWithIntake();
    assert.deepEqual(world.db.read(settingsPath(termId, intakeId)).timeline, { phases: [], weeks: [] });
  });

  test("it is saved through its limits and read back", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const timeline = {
      phases: [
        { id: "reading", name: "Reading groups", colour: "programme" },
        { id: "project", name: "Project", colour: "second" },
      ],
      weeks: [
        { number: 2, title: "Build", phaseId: "project", summary: "Make a thing." },
        { number: 1, title: "Read", phaseId: "reading", summary: "Read the papers." },
        { number: 3, title: "Show", phaseId: null, summary: "" },
      ],
    };
    const saved = await put("zach", termId, intakeId, { timeline });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.intake.timeline.weeks.map((week) => week.number), [1, 2, 3]);
    assert.deepEqual(saved.body.intake.timeline.phases.map((phase) => phase.colour), ["programme", "second"]);
  });

  test("a week before week 1 is numbered 0, kept first, and nothing lower is taken", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const timeline = {
      phases: [{ id: "start", name: "Getting up to speed", colour: "second" }],
      weeks: [
        { number: 1, title: "State of play", phaseId: null, summary: "" },
        { number: 0, title: "Crash course", phaseId: "start", summary: "Everyone, before week 1." },
      ],
    };
    const saved = await put("zach", termId, intakeId, { timeline });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.intake.timeline.weeks.map((week) => [week.number, week.title]), [[0, "Crash course"], [1, "State of play"]]);
    // Stored as sent, and read back the same by the normaliser.
    assert.deepEqual(world.db.read(settingsPath(termId, intakeId)).timeline.weeks.map((week) => week.number).sort(), [0, 1]);

    const before = everything();
    for (const number of [-1, 0.5, 21]) {
      const refused = await put("zach", termId, intakeId, { timeline: { phases: [], weeks: [{ number, title: "", phaseId: null, summary: "" }] } });
      assert.equal(refused.status, 400, String(number));
      assert.match(refused.body.error, /A week's number is from 0 to 20\./);
    }
    const twice = await put("zach", termId, intakeId, { timeline: { phases: [], weeks: [{ number: 0, title: "", phaseId: null, summary: "" }, { number: 0, title: "", phaseId: null, summary: "" }] } });
    assert.match(twice.body.error, /Week 0 is on the timeline twice/);
    assert.equal(everything(), before);
  });

  test("a timeline over a limit is refused and never cut", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const before = everything();
    const phases = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Phase ${i}`, colour: "programme" }));
    const weeks = (n) => Array.from({ length: n }, (_, i) => ({ number: i + 1, title: "", phaseId: null, summary: "" }));
    for (const [timeline, pattern] of [
      [{ phases: phases(7), weeks: [] }, /at most 6 phases/],
      [{ phases: [], weeks: weeks(21) }, /at most 20 weeks/],
      [{ phases: [{ id: "a", name: "", colour: "programme" }], weeks: [] }, /name/],
      [{ phases: [{ id: "a", name: "A", colour: "pink" }], weeks: [] }, /colour/],
      [{ phases: [], weeks: [{ number: 1, title: "x", phaseId: "gone", summary: "" }] }, /phase that is not on the timeline/],
      [{ phases: [], weeks: [{ number: 1, title: "x".repeat(81), phaseId: null, summary: "" }] }, /title is at most 80/],
      [{ phases: [], weeks: [{ number: 1, title: "", phaseId: null, summary: "" }, { number: 1, title: "", phaseId: null, summary: "" }] }, /twice/],
    ]) {
      const refused = await put("zach", termId, intakeId, { timeline });
      assert.equal(refused.status, 400, JSON.stringify(timeline).slice(0, 80));
      assert.match(refused.body.error, pattern);
    }
    assert.equal(everything(), before);
  });

  test("a change that writes the week plan holds the course to between 1 and the most weeks, in one sentence, and writes nothing outside it", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const before = everything();
    const phases = [{ id: "taught", name: "Taught weeks", colour: "programme" }];
    const weeks = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ number: from + i, title: "", phaseId: "taught", summary: "" }));
    const sentence = `A course runs for between 1 and ${intakeModel.INTAKE_LIMITS.maxTimelineWeeks} weeks.`;
    assert.equal(intakeModel.WEEKS_RANGE, sentence);
    for (const timeline of [
      { phases, weeks: weeks(intakeModel.INTAKE_LIMITS.maxTimelineWeeks + 1) },
      { phases, weeks: weeks(99) },
      { phases, weeks: [] },
      // A week before week 1 is no taught week.
      { phases, weeks: weeks(1, 0) },
    ]) {
      const refused = await put("zach", termId, intakeId, { timeline, writeWeekPlan: true });
      assert.deepEqual([refused.status, refused.body], [400, { error: sentence }], `${timeline.weeks.length} weeks`);
    }
    assert.equal(everything(), before, "nothing cut, nothing written");
    // A timeline sent alone is read as before, by its own limits.
    const alone = await put("zach", termId, intakeId, { timeline: { phases, weeks: weeks(21) } });
    assert.match(alone.body.error, /at most 20 weeks/);
  });
});

// ---------------------------------------------------------------------------
// 8. The course's tabs
// ---------------------------------------------------------------------------

describe("a new intake's short name, from its course's title", () => {
  test("is the whole title when it fits, and otherwise cut at the last whole word, never inside one or on a joining word", () => {
    const cut = (title) => write.shortNameFrom(title, 40);
    assert.equal(cut("Technical AI Safety"), "Technical AI Safety");
    assert.equal(cut("Governance and Macrostrategy Research Incubator"), "Governance and Macrostrategy Research");
    assert.equal(cut("Scalable Oversight and the Study of Deceptive Agents"), "Scalable Oversight and the Study");
    assert.equal(cut("Evaluations of Frontier Language Models, and of Agents"), "Evaluations of Frontier Language Models");
    assert.equal(cut("Interpretability Fellowship and Self-directed Study"), "Interpretability Fellowship");
    assert.equal(cut("Robustness Research Methods for Policy - Spring"), "Robustness Research Methods for Policy");
    for (const title of [
      "Governance and Macrostrategy Research Incubator",
      "Scalable Oversight and the Study of Deceptive Agents",
      "A Very Long Course Title That Goes On Past The Limit Of Forty",
    ]) {
      const name = cut(title);
      assert.ok(name.length <= 40, name);
      assert.ok(title.startsWith(name), `${name} is the title's own start`);
      assert.ok([" ", undefined].includes(title[name.length]), `${name} ends on a whole word`);
      assert.doesNotMatch(name, /(?:\band|\bof|\bthe|-)$/i, name);
    }
    // One word longer than the limit has no whole word to keep: the stored limit would cut it anyway.
    assert.equal(cut("A".repeat(50)), "A".repeat(40));
  });

  test("adding a course with a long title stores the whole-word name, and a stored name is never changed", async () => {
    fresh();
    world.db.poke(`courses/${COURSE.tais}`, { title: "Governance and Macrostrategy Research Incubator" });
    const { termId, intakeId } = await termWithIntake();
    const entry = world.db.read(`admissionRounds/${termId}`).programmes[intakeId];
    assert.equal(entry.name, "Governance and Macrostrategy Research Incubator");
    assert.equal(entry.shortName, "Governance and Macrostrategy Research");
    // Spring's stored intake keeps the short name it was given.
    const stored = world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].shortName;
    await put("zach", termId, intakeId, { places: 12 });
    assert.equal(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].shortName, stored);
  });
});

describe("a course's tabs", () => {
  test("a course with an Autumn programme and a Spring intake: one tab each, newest first, then Course page and Settings", async () => {
    fresh();
    const { intakes, lastTerm, terms } = await adminLoad.loadCoursePanels(world.db, COURSE.agi, WHEN);
    assert.deepEqual(intakes.map((intake) => [intake.termLabel, intake.termKind, intake.tabName]), [
      ["Spring 2027", "per-course", "Spring 2027 intake"],
      ["Autumn 2026", "legacy", "Autumn 2026"],
    ]);
    const list = tabs.buildCourseTabs(intakes.map((intake) => ({ termId: intake.termId, intakeId: intake.intakeId, tabName: intake.tabName })), true);
    assert.deepEqual(list.map((tab) => tab.label), ["Spring 2027 intake", "Autumn 2026", "Course page", "Testimonials", "Settings"]);
    assert.deepEqual(lastTerm, { termId: TERM, label: "Spring 2027" });
    // The course is on Spring already, so Spring is no choice for it.
    assert.deepEqual(terms.map((term) => [term.label, term.unavailable]), [["Spring 2027", "This course is on it already."]]);
  });

  test("the Autumn tab links to its hub and its Applications tab, and is nothing editable", async () => {
    fresh();
    const { intakes } = await adminLoad.loadCoursePanels(world.db, COURSE.agi, WHEN);
    const autumn = intakes.find((intake) => intake.termKind === "legacy");
    assert.equal(autumn.links.hub, `/admin/admissions/forms/${ROUND}/programmes/${AGI}/overview`);
    assert.equal(autumn.links.applications, `/admin/admissions/forms/${ROUND}/programmes/${AGI}/applications`);
    assert.equal(autumn.applications, null);
    assert.equal(autumn.timeline, null);
    assert.equal(autumn.confirmation, null);
    const spring = intakes.find((intake) => intake.termKind === "per-course");
    assert.equal(spring.links.applications, null);
    assert.equal(spring.applications, "open");
  });

  test("reading the course's panels writes nothing", async () => {
    fresh();
    const before = everything();
    await adminLoad.loadCoursePanels(world.db, COURSE.agi, WHEN);
    await adminLoad.loadTermPage(world.db, TERM, WHEN);
    await adminLoad.listPerCourseTerms(world.db);
    await adminLoad.listLeadChoices(world.db);
    assert.equal(everything(), before);
  });

  test("a reader who is not an admin is handed no tabs, and asking for one gives the newest intake, else Settings", () => {
    assert.deepEqual(tabs.buildCourseTabs([{ termId: "t", intakeId: "i", tabName: "Spring 2027 intake" }], false), []);
    assert.equal(tabs.activeCourseTab([], "settings"), null);
    const list = tabs.buildCourseTabs([{ termId: "t", intakeId: "i", tabName: "Spring 2027 intake" }], true);
    assert.equal(tabs.activeCourseTab(list, null).kind, "intake");
    assert.equal(tabs.activeCourseTab(list, "page").kind, "page");
    assert.equal(tabs.activeCourseTab(list, "nonsense").kind, "intake");
    const none = tabs.buildCourseTabs([], true);
    assert.deepEqual(none.map((tab) => tab.label), ["Course page", "Testimonials", "Settings"]);
    assert.equal(tabs.activeCourseTab(none, null).kind, "settings");
    assert.equal(tabs.intakeTabId("t", "i"), "intake~t~i");
  });

  test("a term's page lists its intakes with where each stands, and the terms list holds the per-course terms", async () => {
    fresh();
    const page = await adminLoad.loadTermPage(world.db, TERM, WHILE_SPRING_OPEN);
    assert.equal(page.label, "Spring 2027");
    assert.deepEqual(page.intakes.map((intake) => [intake.name, intake.statusWords, intake.leadName]), [
      ["AGI Strategy Fellowship", "Applications open", "Tess Okoro"],
      ["Alignment Research", "Not open yet", "Nadia Hassan"],
    ]);
    assert.equal(await adminLoad.loadTermPage(world.db, ROUND, WHEN), null);
    assert.equal(await adminLoad.loadTermPage(world.db, "older-round", WHEN), null);
    assert.deepEqual((await adminLoad.listPerCourseTerms(world.db)).map((term) => [term.label, term.intakeCount]), [["Spring 2027", 2]]);
    const leads = await adminLoad.listLeadChoices(world.db);
    assert.ok(leads.some((lead) => lead.uid === "zach") && leads.some((lead) => lead.uid === "tess"));
    assert.equal(leads.some((lead) => lead.uid === "nobody"), false);
  });

  test("words: where an intake stands, and how people join, never the applicant's words", () => {
    assert.deepEqual(
      ["draft", "open", "past-deadline", "closed", "running", "completed"].map((status) => panelWords.STATUS_WORDS[status]),
      // CHANGED ON PURPOSE: past its apply-by day a course still switched open takes applications, so it rolls.
      ["Not open yet", "Applications open", "Rolling applications", "Applications closed", "Running", "Finished"],
    );
    assert.equal(panelWords.intakeTabName("Spring 2027", "per-course"), "Spring 2027 intake");
    assert.equal(panelWords.intakeTabName("Autumn 2026", "legacy"), "Autumn 2026");
    assert.equal(panelWords.placesWords(null), "No limit set");
    assert.equal(panelWords.placesWords(1), "1 place");
    for (const word of Object.values(panelWords.STATUS_WORDS)) assert.doesNotMatch(word, /waitlist|rejected|pool|on hold|score|lean/i);
  });
});

// ---------------------------------------------------------------------------
// 9. The form's own arithmetic
// ---------------------------------------------------------------------------

describe("the form reads and writes London time, whatever the browser's zone is", () => {
  test("a day and time become an instant and back, in summer and in winter", () => {
    const summer = formState.bodyOfForm({ ...formState.EMPTY_INTAKE_FORM, applyByDay: "2027-05-20", applyByTime: "23:59" }, null);
    assert.equal(summer.body.applyBy, "2027-05-20T22:59:00.000Z");
    const winter = formState.bodyOfForm({ ...formState.EMPTY_INTAKE_FORM, opensDay: "2027-01-04", opensTime: "09:00" }, null);
    assert.equal(winter.body.opensAt, "2027-01-04T09:00:00.000Z");
    const back = formState.formStateOf({ leadUid: null, opensAt: summer.body.applyBy, applyBy: null, resultsBy: null, week1: null, places: null, joinMode: "form" });
    assert.deepEqual([back.opensDay, back.opensTime], ["2027-05-20", "23:59"]);
  });

  test("a save sends only what changed, and a cleared field is null; a new intake sends only what is filled in", () => {
    const from = formState.formStateOf({ leadUid: "tess", opensAt: null, applyBy: "2027-05-20T22:59:00.000Z", resultsBy: "2027-05-28", week1: null, places: 30, joinMode: "form" });
    assert.deepEqual(formState.bodyOfForm(from, from), { ok: true, body: {} });
    const changed = formState.bodyOfForm({ ...from, places: "", resultsBy: "", leadUid: "" }, from);
    // CHANGED ON PURPOSE: a change of the lead carries the lead the form showed, so the writer refuses a stale form.
    assert.deepEqual(changed.body, { places: null, resultsBy: null, leadUid: null, wasLead: "tess" });
    assert.deepEqual(formState.bodyOfForm(formState.EMPTY_INTAKE_FORM, null), { ok: true, body: { joinMode: "form" } });
    assert.equal(formState.bodyOfForm({ ...from, places: "many" }, from).ok, false);
  });
});

// ---------------------------------------------------------------------------
// The intake route's answer
// ---------------------------------------------------------------------------

describe("the intake route answers with the intake as the page shows it", () => {
  test("including the unchanged parts, and nothing of a person but a name", async () => {
    fresh();
    const { termId, intakeId } = await termWithIntake();
    const saved = await put("zach", termId, intakeId, { leadUid: "tess", places: 8 });
    assert.equal(saved.status, 200);
    const text = JSON.stringify(saved.body);
    assert.doesNotMatch(text, /@example\.com/);
    assert.deepEqual([saved.body.intake.leadUid, saved.body.intake.leadName, saved.body.intake.places], ["tess", "Tess Okoro", 8]);
    assert.equal(saved.body.intake.runId, world.db.read(`admissionRounds/${termId}`).programmes[intakeId].runId);
    assert.ok(RUN.tais);
  });
});

// ---------------------------------------------------------------------------
// The pages ask who is looking before they read an intake
// ---------------------------------------------------------------------------

describe("the pages hand an intake to an admin and to nobody else", () => {
  const source = (...parts) => readFileSync(join(import.meta.dirname, "..", "src", "app", "(app)", "admin", ...parts), "utf8");

  test("a course's page reads its intakes, its leads and its terms only after the admin check", () => {
    const page = source("courses", "[courseId]", "page.tsx");
    const guard = page.indexOf("!canRunTerm(user)");
    assert.ok(guard > 0, "the page asks canRunTerm");
    for (const read of ["loadCoursePanels(", "listLeadChoices("]) {
      assert.ok(page.indexOf(read) > guard, `${read} comes after the admin check`);
    }
    assert.match(page, /if \(!db \|\| !canRunTerm\(user\)\) return <CourseEditor courseId=\{courseId\} programmes=\{programmes\} \/>;/);
  });

  test("a term's page and the Programmes page read per-course terms only for an admin", () => {
    const term = source("admissions", "forms", "[roundId]", "page.tsx");
    assert.match(term, /db && canRunTerm\(user\) \? await loadTermPage\(db, roundId\) : null/);
    const programmes = source("admissions", "programmes", "page.tsx");
    assert.match(programmes, /db && admin \? await listPerCourseTerms\(db\) : \[\]/);
    assert.match(programmes, /\{admin && \(\s*<div className=\{shared\.headActions\}>\s*<MakeTermButton \/>/);
  });
});

// ---------------------------------------------------------------------------
// The screens' own rules, held where they can be
// ---------------------------------------------------------------------------

describe("the screens", () => {
  const src = (...parts) => readFileSync(join(import.meta.dirname, "..", "src", "features", "courses", ...parts), "utf8");

  test("a timeline's rows are keyed by an id made when the row is added, never by its number", () => {
    const editor = src("TimelineEditor.tsx");
    assert.match(editor, /<div key=\{week\.key\} className=\{styles\.timelineRow\}>/);
    assert.doesNotMatch(editor, /key=\{week\.number\}/);
    assert.match(editor, /numberText/);
  });

  test("the editor's own check takes a week 0, as the server does", () => {
    const editor = src("TimelineEditor.tsx");
    assert.match(editor, /n < FIRST_TIMELINE_WEEK \|\| n > INTAKE_LIMITS\.maxTimelineWeeks/);
    assert.match(editor, /a whole number from \$\{FIRST_TIMELINE_WEEK\} to/);
  });

  test("an intake tab offers Open the programme only for a combined form's programme", () => {
    assert.match(src("IntakeTab.tsx"), /\{!perCourse && \(\s*<Link href=\{links\.hub\}/);
  });

  test("the stylesheet holds no hex colour, and the error colour has no fallback", () => {
    const css = src("courseAdmin.module.css");
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
    assert.match(css, /color: var\(--color-danger-text\);/);
  });

  test("the kind and colour card is keyed by the course alone, so its saved state survives a save", () => {
    assert.match(src("CourseEditor.tsx"), /key=\{`kind-\$\{course\.id\}`\}/);
  });

  test("a refusal is placed beside the field its sentence is about", () => {
    assert.equal(formState.fieldOfError("Set the apply-by date before opening applications."), "applyBy");
    assert.equal(formState.fieldOfError("Results by cannot be before the apply-by day."), "results");
    // The route says "Decisions by", the intake's own pages' label, and the course page's field still takes it.
    assert.equal(formState.fieldOfError(write.RESULTS_BEFORE_DEADLINE), "results");
    assert.equal(formState.fieldOfError(write.WEEK1_CANNOT_CLEAR), "week1");
    assert.equal(formState.fieldOfError(write.CLOSE_AFTER_OPEN), "applyBy");
    assert.equal(formState.fieldOfError("Week 1 cannot start before the apply-by day."), "week1");
    assert.equal(formState.fieldOfError("Tess cannot be named here. Leads and reviewers have to be admins"), "lead");
    assert.equal(formState.fieldOfError("Places is a whole number, or empty for no limit."), "places");
    assert.equal(formState.fieldOfError("That did not save. Try again."), null);
  });

  test("a refusal of the route that opens with a field's name names it as the page it is shown on does: Decisions by there, Results by here", () => {
    /** Every label a file gives a field, "Results by (shown on the page)" read as "Results by". */
    const labelsIn = (...parts) => {
      const source = readFileSync(join(import.meta.dirname, "..", "src", "features", ...parts), "utf8");
      const out = new Set();
      for (const m of source.matchAll(/\blabel=(?:"([^"]+)"|\{([^}]*)\})/g)) {
        for (const text of m[1] ? [m[1]] : [...m[2].matchAll(/"([^"]+)"/g)].map((q) => q[1])) out.add(text.replace(/ \(shown on the page\)$/, ""));
      }
      return out;
    };
    const intakePages = new Set([...labelsIn("applications", "intakeSetUp", "DatesFields.tsx"), ...labelsIn("applications", "intakeSetUp", "PlacesFields.tsx")]);
    const thisTab = labelsIn("courses", "IntakeFields.tsx");
    assert.ok(intakePages.has("Decisions by") && thisTab.has("Results by"), "the two labels of one field");
    const opening = (sentence, labels) => [...labels].find((label) => sentence.startsWith(`${label} `)) ?? null;
    const either = new Set([...intakePages, ...thisTab]);
    let checked = 0;
    // Every sentence the route refuses with that opens with a field's name, and is about a field this tab has.
    for (const sentence of [...Object.values(write), ...Object.values(parse)].filter((value) => typeof value === "string")) {
      if (!opening(sentence, either) || formState.fieldOfError(sentence) === null) continue;
      checked += 1;
      assert.ok(opening(sentence, intakePages), `the intake's own pages have no field called as "${sentence}" says`);
      const here = formState.inTheseFieldsWords(sentence);
      assert.ok(opening(here, thisTab), `this tab has no field called as "${here}" says`);
    }
    assert.ok(checked >= 2, `${checked} sentences checked`);
    assert.equal(formState.inTheseFieldsWords(write.RESULTS_BEFORE_DEADLINE), "Results by cannot be before the apply-by day.");
    assert.equal(formState.fieldOfError(formState.inTheseFieldsWords(write.RESULTS_BEFORE_DEADLINE)), "results");
    assert.equal(formState.inTheseFieldsWords(write.CLOSE_AFTER_OPEN), write.CLOSE_AFTER_OPEN);
    // The tab shows every sentence the route answers with, and the one the add flow left for it, in its own labels.
    const tab = src("IntakeTab.tsx");
    assert.match(tab, /text: err instanceof Error \? inTheseFieldsWords\(err\.message\)/);
    assert.match(tab, /return reason === null \? null : inTheseFieldsWords\(reason\);/);
  });
});
