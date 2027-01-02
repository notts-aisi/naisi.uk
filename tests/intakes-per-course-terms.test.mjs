/**
 * A TERM WHOSE COURSES EACH TAKE THEIR OWN APPLICATIONS.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What is held
 *
 * A second kind of term is stored as a `formVersion: 3` document in
 * `admissionRounds`, and each course on it is an intake: a programme entry on
 * the term, in the combined form's shape with fields of its own beside it,
 * and the course run made for it (`src/lib/applications/intakes/`). Autumn's
 * combined form stays as it is and is read as intakes without anything of it
 * being written.
 *
 * 1. THE STORAGE HOLDS. A per-course term with one intake and its run loads
 *    through the course hub's own staff loader, through the Groups tab's and
 *    the Weeks tab's loads, and its lead leads its run
 *    (`src/lib/courses/programmeLead.ts`), each as every kind of reader the
 *    hub's own suites use. Each of those opts in by name, and the combined
 *    form's own loaders still answer nothing for one.
 * 2. NOTHING OF THE COMBINED FORM TREATS ONE AS A FORM. Every route of the
 *    combined form's application side (applying, the applicant's own
 *    application, review, decide, pool, planning the intake, the decision-day
 *    send, freed places, a second place) answers a per-course term exactly as
 *    it answers a round that is not there, writes nothing and mails nobody;
 *    the two reminder jobs leave it alone; and the run an intake names takes
 *    no application of its own. Every older-round route refusing one is held
 *    by `tests/admissions-form-fence.test.mjs`.
 * 3. THE RECORDS. The two predicates, the readers, and one intake shape for
 *    both kinds, side by side.
 * 4. THE TWO WRITERS, through their routes: making a term and adding a course
 *    to one, as an admin, and refused for a member, a reviewer, a lead and a
 *    view-as session; every refusal of the second; and "start from the last
 *    intake's questions".
 *
 * Real: every handler and library loaded, the access predicates, the
 * standing checks. Faked: `server-only`, `next/server`, the Admin SDK's
 * sentinels and handle, the session, the view-as guard and the mail door,
 * which records and sends nothing.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";
import {
  AGI,
  COURSE,
  INTAKE,
  INTAKE_SET,
  INTAKE_TWO,
  RUN_TWO,
  ROUND,
  RUN,
  TERM,
  WHILE_SPRING_OPEN,
  intakeEntry,
  question,
  termDoc,
  termSeed,
} from "./lib/perCourseTermWorld.mjs";

const made = makeWorld("__perCourseTerms");
const { world, reset, call, everything, formRoute, lib, sessionOf, loadTs } = made;

const normalise = await lib("applications", "normalise.ts");
const intakeNormalise = await lib("applications", "intakes", "normalise.ts");
const intakeModel = await lib("applications", "intakes", "model.ts");
const intakeView = await lib("applications", "intakes", "view.ts");
const intakeLoad = await lib("applications", "intakes", "load.ts");
const intakeWrite = await lib("applications", "intakes", "write.ts");
const repo = await lib("applications", "repo.ts");
const editorLoad = await lib("applications", "editor", "load.ts");
const peopleInGroups = await lib("applications", "handover", "peopleInGroups.ts");
const programmeRun = await lib("applications", "handover", "programmeRun.ts");
const handoverRun = await lib("applications", "handover", "run.ts");
const openForm = await lib("applications", "lifecycle", "openForm.ts");
const programmeLead = await lib("courses", "programmeLead.ts");
const weeksTab = await lib("courses", "weeksTab", "load.ts");
const courses = await lib("firestore", "courses.ts");
const statusHub = await lib("admissions", "statusHubData.ts");

/** Everybody a suite asks as, with what they are on Spring 2027. */
const READERS = [
  ["zach", "an admin"],
  ["tess", "the intake's lead"],
  ["lloyd", "the intake's reviewer"],
  ["claudia", "the lead of another programme"],
  ["nadia", "the lead of the term's other intake"],
  ["yusuf", "SU-recognised committee named on nothing"],
  ["nobody", "a member"],
];

/** A fresh world with Spring 2027 in it. Returns the store. */
const fresh = (options) => reset(termSeed(options));

const userOf = (uid) => sessionOf(uid);

// ---------------------------------------------------------------------------
// 1. The storage holds
// ---------------------------------------------------------------------------

describe("the course hub's own staff loader loads a per-course term's intake", () => {
  test("as each reader, with the role each has on it", async () => {
    const expected = { zach: "admin", tess: "lead", lloyd: "reviewer", claudia: null, nadia: null, yusuf: null, nobody: null };
    for (const [uid, who] of READERS) {
      fresh();
      const loaded = await editorLoad.loadHubProgrammeForStaff(world.db, userOf(uid), TERM, INTAKE);
      assert.equal(loaded?.role ?? null, expected[uid], `${who}`);
      if (!loaded) continue;
      assert.equal(loaded.form.round.id, TERM);
      assert.equal(loaded.form.formVersion, 3);
      assert.equal(loaded.programme.id, INTAKE);
      assert.equal(loaded.programme.runId, RUN.agiSpring);
      assert.equal(loaded.programme.courseId, COURSE.agi);
      assert.equal(loaded.programme.leadUid, "tess");
      // An intake has nothing on the combined form's list to count.
      assert.equal(loaded.applications, 0);
      // The intake's own fields stay behind: the hub reads the combined form's shape.
      assert.equal("applyBy" in loaded.programme, false);
      assert.equal(loaded.form.decisionsSentAt, null);
    }
  });

  test("and serves Autumn's programmes exactly as the combined form's own loader does", async () => {
    for (const uid of ["zach", "claudia", "lloyd", "tess", "nobody"]) {
      fresh();
      const hub = await editorLoad.loadHubProgrammeForStaff(world.db, userOf(uid), ROUND, AGI);
      const own = await editorLoad.loadProgrammeForStaff(world.db, userOf(uid), ROUND, AGI);
      assert.equal(hub?.role ?? null, own?.role ?? null, uid);
      assert.deepEqual(hub?.programme ?? null, own?.programme ?? null, uid);
      assert.equal(hub?.applications ?? null, own?.applications ?? null, uid);
    }
  });

  test("the combined form's own loaders still answer nothing for one, an admin included", async () => {
    fresh();
    const admin = userOf("zach");
    assert.equal(await repo.loadForm(world.db, TERM), null);
    assert.equal(await editorLoad.loadFormForStaff(world.db, admin, TERM), null);
    assert.equal(await editorLoad.loadProgrammeForStaff(world.db, admin, TERM, INTAKE), null);
    assert.deepEqual(await programmeRun.loadProgrammeRun(world.db, admin, TERM, INTAKE), { status: "none" });
    assert.equal((await editorLoad.listVisibleForms(world.db, admin)).some((form) => form.round.id === TERM), false);
    assert.equal((await handoverRun.listForms(world.db)).some((form) => form.round.id === TERM), false);
  });

  test("a round of the older kind is no term to the hub either", async () => {
    fresh();
    assert.equal(await repo.loadTermForHub(world.db, "older-round"), null);
    assert.equal(await repo.loadTermForHub(world.db, "no-such-term__x"), null);
  });
});

describe("the lead of the term's other intake", () => {
  test("is let in by the term's own check, and only their role on each intake decides what they read", async () => {
    const access = await lib("applications", "access.ts");
    fresh();
    const nadia = userOf("nadia");
    const hub = await repo.loadTermForHub(world.db, TERM);
    // The one case where the term's own check passes and the intake's role is all that stops the read.
    assert.equal(access.canSeeForm(nadia, hub), true);
    assert.equal(await editorLoad.loadHubProgrammeForStaff(world.db, nadia, TERM, INTAKE), null);
    assert.deepEqual(await peopleInGroups.loadPeopleInGroups(world.db, nadia, TERM, INTAKE), { status: "none" });
    assert.deepEqual(await programmeRun.loadHubProgrammeRun(world.db, nadia, TERM, INTAKE), { status: "none" });
    assert.equal(await programmeLead.programmeLedBy(world.db, nadia, RUN.agiSpring), null);
    // Her own intake opens for her, as Tess's does for Tess, and not the other way round.
    assert.equal((await editorLoad.loadHubProgrammeForStaff(world.db, nadia, TERM, INTAKE_TWO))?.role, "lead");
    const groups = await peopleInGroups.loadPeopleInGroups(world.db, nadia, TERM, INTAKE_TWO);
    assert.equal(groups.status === "ok" && groups.view.run?.id, RUN_TWO);
    const run = await programmeRun.loadHubProgrammeRun(world.db, nadia, TERM, INTAKE_TWO);
    assert.equal(run.status === "ok" && run.view.run?.id, RUN_TWO);
    assert.deepEqual(await programmeLead.programmeLedBy(world.db, nadia, RUN_TWO), { roundId: TERM, programmeId: INTAKE_TWO });
    const tess = userOf("tess");
    assert.equal(await editorLoad.loadHubProgrammeForStaff(world.db, tess, TERM, INTAKE_TWO), null);
    assert.deepEqual(await peopleInGroups.loadPeopleInGroups(world.db, tess, TERM, INTAKE_TWO), { status: "none" });
    assert.deepEqual(await programmeRun.loadHubProgrammeRun(world.db, tess, TERM, INTAKE_TWO), { status: "none" });
  });
});

describe("a lead or reviewer who no longer meets the bar", () => {
  test("reads nothing through the three hub loaders, as they read nothing through the run's lead", async () => {
    const fallen = {
      "users/tess": userDoc(session("tess", "committee", false, "Tess Okoro")),
      "users/lloyd": userDoc(session("lloyd", "member", false, "Lloyd Brandon")),
    };
    for (const uid of ["tess", "lloyd"]) {
      fresh({ over: fallen });
      const who = userOf(uid);
      assert.equal(await editorLoad.loadHubProgrammeForStaff(world.db, who, TERM, INTAKE), null, uid);
      assert.deepEqual(await peopleInGroups.loadPeopleInGroups(world.db, who, TERM, INTAKE), { status: "none" }, uid);
      assert.deepEqual(await programmeRun.loadHubProgrammeRun(world.db, who, TERM, INTAKE), { status: "none" }, uid);
    }
    // And while they stand, they read what their role gives them.
    fresh();
    assert.equal((await editorLoad.loadHubProgrammeForStaff(world.db, userOf("tess"), TERM, INTAKE))?.role, "lead");
    assert.equal((await editorLoad.loadHubProgrammeForStaff(world.db, userOf("lloyd"), TERM, INTAKE))?.role, "reviewer");
  });
});

describe("the Groups tab's load serves a per-course term's intake", () => {
  test("as each reader", async () => {
    const expected = { zach: "ok", tess: "ok", lloyd: "not-yours", claudia: "none", nadia: "none", yusuf: "none", nobody: "none" };
    for (const [uid, who] of READERS) {
      fresh();
      const outcome = await peopleInGroups.loadPeopleInGroups(world.db, userOf(uid), TERM, INTAKE);
      assert.equal(outcome.status, expected[uid], who);
      if (outcome.status !== "ok") continue;
      assert.equal(outcome.view.roundId, TERM);
      assert.equal(outcome.view.programmeId, INTAKE);
      assert.deepEqual(outcome.view.run, { id: RUN.agiSpring, courseId: COURSE.agi });
      assert.equal(outcome.view.blank, null);
      assert.equal(outcome.view.viewer, uid === "zach" ? "admin" : "lead");
      // A per-course term has no decision day: nobody is named from the combined form's records.
      assert.equal(outcome.view.sent, false);
      assert.deepEqual(outcome.view.holders, []);
    }
  });

  test("an intake whose run has gone says so, and one with none says it has none", async () => {
    fresh({ term: { programmes: { [INTAKE]: intakeEntry({ runId: "gone__run00009" }) } } });
    const gone = await peopleInGroups.loadPeopleInGroups(world.db, userOf("tess"), TERM, INTAKE);
    assert.equal(gone.status === "ok" && gone.view.blank, "run-gone");
    fresh({ term: { programmes: { [INTAKE]: intakeEntry({ runId: null }) } } });
    const none = await peopleInGroups.loadPeopleInGroups(world.db, userOf("tess"), TERM, INTAKE);
    assert.equal(none.status === "ok" && none.view.blank, "no-run");
  });
});

describe("the Weeks tab's load serves a per-course term's intake", () => {
  test("as each reader, and the run's weeks are read by the run as before", async () => {
    const expected = { zach: "ok", tess: "ok", lloyd: "not-yours", claudia: "none", nadia: "none", yusuf: "none", nobody: "none" };
    for (const [uid, who] of READERS) {
      fresh();
      const outcome = await programmeRun.loadHubProgrammeRun(world.db, userOf(uid), TERM, INTAKE);
      assert.equal(outcome.status, expected[uid], who);
      if (outcome.status !== "ok") continue;
      assert.deepEqual(outcome.view.run, { id: RUN.agiSpring, courseId: COURSE.agi });
      assert.equal(outcome.view.programmeName, "AGI Strategy");
      assert.equal(outcome.view.decisionsSent, false);
      const tab = await weeksTab.loadWeeksTab(world.db, RUN.agiSpring, outcome.view.programmeName, userOf(uid));
      assert.ok(tab, `${who}: the run's weeks could not be read`);
      assert.equal(tab.runId, RUN.agiSpring);
      assert.deepEqual(
        tab.weeks.map((week) => week.weekNumber),
        [1, 2],
      );
    }
  });

  test("and Autumn's programme loads through it exactly as through the combined form's own", async () => {
    for (const uid of ["zach", "claudia", "lloyd", "tess"]) {
      fresh();
      const hub = await programmeRun.loadHubProgrammeRun(world.db, userOf(uid), ROUND, AGI);
      const own = await programmeRun.loadProgrammeRun(world.db, userOf(uid), ROUND, AGI);
      assert.deepEqual(hub.status === "ok" ? hub.view : hub, own.status === "ok" ? own.view : own, uid);
    }
  });
});

describe("the intake's lead leads its run", () => {
  test("the programme that names the run is the intake, on either kind of term", async () => {
    fresh();
    const spring = await programmeLead.readNamingProgramme(world.db, RUN.agiSpring);
    assert.deepEqual(spring, { roundId: TERM, programmeId: INTAKE, leadUid: "tess", shortName: "AGI Strategy", kind: "fellowship" });
    const autumn = await programmeLead.readNamingProgramme(world.db, RUN.agi);
    assert.equal(autumn?.roundId, ROUND);
    assert.equal(autumn?.programmeId, AGI);
    assert.equal(autumn?.leadUid, "claudia");
  });

  test("as each reader, and nobody but the intake's lead", async () => {
    for (const [uid, who] of READERS) {
      fresh();
      const led = await programmeLead.programmeLedBy(world.db, userOf(uid), RUN.agiSpring);
      assert.deepEqual(led, uid === "tess" ? { roundId: TERM, programmeId: INTAKE } : null, who);
    }
    fresh();
    // Autumn's run is still Claudia's, and only hers.
    assert.deepEqual(await programmeLead.programmeLedBy(world.db, userOf("claudia"), RUN.agi), { roundId: ROUND, programmeId: AGI });
    assert.equal(await programmeLead.programmeLedBy(world.db, userOf("tess"), RUN.agi), null);
  });

  test("the lead a sender names, held to the bar", async () => {
    fresh();
    const lead = await programmeLead.readRunLead(world.db, RUN.agiSpring);
    assert.equal(lead?.uid, "tess");
    // A lead who no longer meets the bar leads nothing.
    fresh({ over: { "users/tess": userDoc(session("tess", "committee", false, "Tess Okoro")) } });
    assert.equal(await programmeLead.readRunLead(world.db, RUN.agiSpring), null);
    assert.equal(await programmeLead.programmeLedBy(world.db, userOf("tess"), RUN.agiSpring), null);
  });

  test("the run's own routes take the intake's lead as its lead: the allocation board opens for them", async () => {
    const board = await made.courseRoute("runs", "[runId]", "allocation");
    const expected = { zach: 200, tess: 200, lloyd: 403, claudia: 403, nadia: 403, yusuf: 403, nobody: 403 };
    for (const [uid, who] of READERS) {
      fresh();
      const response = await call(uid, board.GET, { runId: RUN.agiSpring }, { course: true });
      assert.equal(response.status, expected[uid], `${who}: ${JSON.stringify(response.body).slice(0, 200)}`);
      if (response.status === 200) assert.equal(response.body.run.id, RUN.agiSpring);
    }
  });

  test("one programme or nobody: a run named on both kinds of term is led through neither", async () => {
    fresh({ term: { programmes: { [INTAKE]: intakeEntry({ runId: RUN.agi }) } } });
    assert.equal(await programmeLead.readNamingProgramme(world.db, RUN.agi), null);
    assert.equal(await programmeLead.programmeLedBy(world.db, userOf("claudia"), RUN.agi), null);
  });
});

describe("the run an intake names", () => {
  test("takes no application of its own, as a run a combined form names does not", async () => {
    fresh();
    assert.equal(await openForm.runTakesPeopleFromForm(world.db, RUN.agiSpring), true);
    assert.equal(await openForm.runTakesPeopleFromForm(world.db, RUN.agi), true);
    assert.equal(await openForm.runTakesPeopleFromForm(world.db, RUN.other), false);
  });

  test("cannot be named by a programme on the combined form as well", async () => {
    fresh();
    const before = everything();
    const named = await handoverRun.setProgrammeRun(world.db, userOf("zach"), ROUND, AGI, RUN.agiSpring);
    assert.deepEqual(named, { ok: false, status: 409, error: handoverRun.RUN_TAKEN });
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 2. Nothing of the combined form treats one as a form
// ---------------------------------------------------------------------------

/**
 * Every route of the combined form's application side, with a body that is
 * well formed where the route reads one first. Each is asked of Spring 2027
 * and of an id that addresses nothing, as `who`, and has to give the same
 * answer to both.
 */
const APPLICATION_SIDE = [
  ["applying: read the form", ["application"], "GET", "nobody"],
  ["applying: save the draft", ["application"], "PUT", "nobody", { draft: {} }],
  ["applying: send", ["application", "send"], "POST", "nobody", {}],
  ["applying: the painted week", ["application", "availability"], "PUT", "nobody", { days: ["", "", "", "", "", "", ""] }],
  ["applying: access needs, read", ["application", "access-requirements"], "GET", "nobody"],
  ["applying: access needs, saved", ["application", "access-requirements"], "PUT", "nobody", { accessRequirements: "Step-free access, please." }],
  ["the applicant's reply", ["application", "reply"], "POST", "nobody", { reply: "coming" }],
  ["review: one application", ["applications", "[uid]"], "GET", "zach", undefined, { uid: "amara" }],
  ["review: scores and comments", ["applications", "[uid]", "review"], "PUT", "zach", { scores: {}, comments: [], overallComment: "" }, { uid: "amara" }],
  ["decide", ["applications", "[uid]", "decision"], "PUT", "zach", { programmeId: INTAKE, decision: "accept" }, { uid: "amara" }],
  ["decide, taken back", ["applications", "[uid]", "decision"], "DELETE", "zach", { programmeId: INTAKE, reason: "Decided in error." }, { uid: "amara" }],
  ["a second place, read", ["applications", "[uid]", "second-place"], "GET", "zach", undefined, { uid: "amara" }],
  ["a second place, given", ["applications", "[uid]", "second-place"], "PUT", "zach", { programmeId: INTAKE, reason: "Room on the course.", message: "A second place, from the committee." }, { uid: "amara" }],
  ["a second place, taken back", ["applications", "[uid]", "second-place"], "DELETE", "zach", { programmeId: INTAKE, reason: "Given in error." }, { uid: "amara" }],
  ["placement, read", ["applications", "[uid]", "placement"], "GET", "zach", undefined, { uid: "amara" }],
  ["pool: read", ["pool"], "GET", "zach"],
  ["pool: an outcome", ["pool"], "PUT", "zach", { uid: "amara", outcome: { kind: "no-offer" } }],
  ["pool: a note", ["pool", "note"], "PUT", "zach", { uid: "amara", note: "A good fit." }],
  ["plan the intake", ["intake"], "POST", "zach", { askClaude: false }],
  ["plan the intake: fill", ["intake", "fill"], "POST", "zach", { people: [{ uid: "amara", programmeId: INTAKE }] }],
  ["plan the intake: clear", ["intake", "clear"], "POST", "zach", { confirm: true }],
  ["decision day: read", ["send"], "GET", "zach"],
  ["decision day: send", ["send"], "POST", "zach", { emails: 0 }],
  ["decision day: the test", ["send", "test"], "POST", "zach", { kind: "accepted" }],
  [
    "freed places: offer",
    ["programmes", "[programmeId]", "freed-places"],
    "POST",
    "zach",
    { picks: [{ uid: "amara", groupId: "a-group" }], replyBy: "2099-01-01", invitations: 1 },
    { programmeId: INTAKE },
  ],
  [
    "freed places: the test",
    ["programmes", "[programmeId]", "freed-places", "test"],
    "POST",
    "zach",
    { uid: "amara", groupId: "a-group", replyBy: "2099-01-01" },
    { programmeId: INTAKE },
  ],
  ["a programme's applications", ["programmes", "[programmeId]", "applications"], "GET", "zach", undefined, { programmeId: INTAKE }],
  ["the form's status", ["status"], "POST", "zach", { status: "open" }],
];

describe("the combined form's application side answers a per-course term as a round that is not there", () => {
  for (const [what, parts, method, who, body, params = {}] of APPLICATION_SIDE) {
    test(`${what} (${method})`, async () => {
      const route = await formRoute(...parts);
      assert.equal(typeof route[method], "function", `${parts.join("/")} exports no ${method}`);
      fresh();
      const before = everything();
      const onTerm = await call(who, route[method], { roundId: TERM, ...params }, { body });
      assert.equal(everything(), before, "a request about a per-course term wrote something");
      assert.deepEqual(world.mail, [], "a request about a per-course term sent mail");
      // Each body is well formed, so the answer is the route's own "not here", never a check of the body.
      assert.equal(onTerm.status, 404, `answered ${onTerm.status}: ${JSON.stringify(onTerm.body)}`);
      fresh();
      const onNothing = await call(who, route[method], { roundId: "no-such-term__n0thing0", ...params }, { body });
      assert.deepEqual(
        [onTerm.status, onTerm.body],
        [onNothing.status, onNothing.body],
        "a per-course term is answered otherwise than a round that is not there",
      );
    });
  }

  test("the page that reads one application back finds no round there", async () => {
    fresh();
    assert.deepEqual(await statusHub.loadStatusRowForRound(world.db, "nobody", TERM, WHILE_SPRING_OPEN), { roundMissing: true });
    assert.deepEqual(await statusHub.loadStatusRows(world.db, "nobody", WHILE_SPRING_OPEN), []);
  });
});

describe("the public pages, when the only term is a per-course one", () => {
  /** Spring 2027 alone: Autumn's form has gone. */
  const springAlone = () => {
    const seed = termSeed();
    for (const path of Object.keys(seed)) if (path.startsWith(`admissionRounds/${ROUND}`)) delete seed[path];
    return reset(seed);
  };

  test("the home page is told of no term, and so draws itself without one and offers no way to apply", async () => {
    const publicTerm = await lib("applications", "lifecycle", "publicTerm.ts");
    springAlone();
    const told = await publicTerm.findPublicTerm(world.db, WHILE_SPRING_OPEN);
    assert.equal(told.stage, "none");
    assert.equal(told.applyPath, null);
    assert.deepEqual(told.programmes, []);
  });

  test("a course's page and the catalogue are told of no form, and the open form is none", async () => {
    springAlone();
    assert.deepEqual([...(await openForm.findFormsByCourse(world.db, WHILE_SPRING_OPEN)).keys()], []);
    assert.equal(await openForm.findOpenForm(world.db, WHILE_SPRING_OPEN), null);
  });
});

describe("the two reminder jobs leave a per-course term alone", () => {
  const context = (now) => ({ now, maxLateHours: 8, maxPerTick: 100, budget: { expired: () => false }, log: () => {} });

  for (const [name, file, exported] of [
    ["the invitation reminders", "applicationInvitationReminders.ts", "applicationInvitationRemindersJob"],
    ["the place confirmations", "applicationPlaceConfirmations.ts", "applicationPlaceConfirmationsJob"],
  ]) {
    test(`${name} read no per-course term and send nothing about one`, async () => {
      const job = (await lib("scheduler", "jobs", file))[exported];
      // Autumn has gone, so a run that reached for anything would reach for Spring.
      const seed = termSeed();
      for (const path of Object.keys(seed)) if (path.startsWith(`admissionRounds/${ROUND}`)) delete seed[path];
      reset(seed);
      const before = everything();
      await job.handler(context(new Date("2027-01-12T10:10:00Z")));
      assert.equal(everything(), before, `${name} wrote something`);
      assert.deepEqual(world.mail, []);
    });
  }
});

// ---------------------------------------------------------------------------
// 3. The records
// ---------------------------------------------------------------------------

describe("the two predicates", () => {
  test("each kind is one and not the other, and nothing else is either", () => {
    assert.equal(normalise.isApplicationForm({ formVersion: 2 }), true);
    assert.equal(normalise.isPerCourseTerm({ formVersion: 2 }), false);
    assert.equal(normalise.isApplicationForm({ formVersion: 3 }), false);
    assert.equal(normalise.isPerCourseTerm({ formVersion: 3 }), true);
    for (const data of [{}, null, undefined, "3", [], { formVersion: 1 }, { formVersion: "3" }, { formVersion: 4 }]) {
      assert.equal(normalise.isApplicationForm(data), false, JSON.stringify(data));
      assert.equal(normalise.isPerCourseTerm(data), false, JSON.stringify(data));
    }
  });
});

describe("reading a per-course term", () => {
  test("the term, its intakes in order, and only intakes it holds as its own", () => {
    const stored = termDoc({
      programmeIds: [INTAKE, "constructor", "no-entry"],
      startsOn: "2027-02-30",
      sharedLockedAt: new Date("2027-01-20T10:00:00Z"),
    });
    const term = intakeNormalise.normalisePerCourseTerm(TERM, stored);
    assert.equal(term.formVersion, 3);
    assert.equal(term.round.id, TERM);
    assert.equal(term.round.label, "Spring 2027");
    assert.deepEqual(term.programmeIds, [INTAKE]);
    // Not a real day.
    assert.equal(term.startsOn, null);
    assert.equal(term.endsOn, "2027-03-26");
    assert.equal(term.sharedLockedAt?.toISOString(), "2027-01-20T10:00:00.000Z");
    assert.deepEqual(term.questionSetIds, [INTAKE_SET]);
  });

  test("an intake reads the combined form's fields as the combined form does, and its own beside them", () => {
    const entry = intakeNormalise.normaliseIntakeEntry(INTAKE, intakeEntry());
    assert.equal(entry.applications, "open");
    assert.equal(entry.joinMode, "form");
    assert.equal(entry.resultsBy, "2027-02-06");
    assert.equal(entry.week1, "2027-02-08");
    assert.equal(entry.applyBy?.toISOString(), "2027-01-31T23:59:00.000Z");
    const bare = intakeNormalise.normaliseIntakeEntry(INTAKE, { name: "AGI Strategy Fellowship" });
    assert.equal(bare.applications, "draft", "an intake with no switch stored is a draft");
    assert.equal(bare.joinMode, "form");
    assert.equal(bare.opensAt, null);
    const odd = intakeNormalise.normaliseIntakeEntry(INTAKE, { joinMode: "carrier pigeon", applications: "maybe", week1: "next week" });
    assert.equal(odd.joinMode, "form");
    assert.equal(odd.applications, "draft");
    assert.equal(odd.week1, null);
  });

  test("the side document, with what it has to be and nothing else", () => {
    const settings = intakeNormalise.normaliseIntakeSettings(`${TERM}__${INTAKE}`, {
      termId: TERM,
      intakeId: INTAKE,
      timeline: {
        phases: [
          { id: "reading", name: "Reading groups", colour: "programme" },
          { id: "project", name: "Project", colour: "violet" },
        ],
        weeks: [
          { number: 2, title: "Governance", phaseId: "reading", summary: "" },
          { number: 1, title: "Foundations", phaseId: "gone", summary: "Where we start." },
          { number: 1, title: "A second week one", phaseId: null, summary: "" },
        ],
      },
      reviewMode: "batches",
      reviewsNeeded: 40,
      batches: [{ id: "first", label: "First batch", sentBy: new Date("2027-01-15T12:00:00Z") }],
      emailTests: { accept: { byUid: "zach", at: new Date("2027-01-02T09:00:00Z"), wording: "abc" }, "": { byUid: "x", wording: "y" } },
      outcomeWording: { "lets-talk": { subject: "Let's talk", body: "We would like to meet you." }, toString: { subject: "x" } },
      questionsLockedAt: null,
    });
    assert.deepEqual(settings.timeline.phases.map((phase) => [phase.id, phase.colour]), [["reading", "programme"], ["project", "programme"]]);
    assert.deepEqual(settings.timeline.weeks.map((week) => [week.number, week.phaseId]), [[1, null], [2, "reading"]]);
    assert.equal(settings.reviewMode, "batches");
    assert.equal(settings.reviewsNeeded, 1, "a number past the cap is no number");
    assert.equal(settings.batches.length, 1);
    assert.deepEqual(Object.keys(settings.emailTests), ["accept"]);
    assert.deepEqual(Object.keys(settings.outcomeWording), ["lets-talk"]);
    const empty = intakeNormalise.normaliseIntakeSettings("x", undefined);
    assert.equal(empty.reviewMode, "everyone");
    assert.equal(empty.reviewsNeeded, 1);
    assert.deepEqual(empty.timeline, { phases: [], weeks: [] });
  });

  test("a course says its kind and colour, and one that says nothing is read as saying nothing", () => {
    assert.equal(courses.normalizeCourse("c", { title: "A" }).kind, null);
    assert.equal(courses.normalizeCourse("c", { title: "A" }).colour, null);
    assert.equal(courses.normalizeCourse("c", { kind: "workshop", colour: "#ffffff" }).kind, null);
    assert.equal(courses.normalizeCourse("c", { kind: "workshop", colour: "#ffffff" }).colour, null);
    const course = courses.normalizeCourse("c", { kind: "incubator", colour: "alignment" });
    assert.equal(course.kind, "incubator");
    assert.equal(course.colour, "alignment");
  });

  test("the hub's reading of a term is the combined form's shape, with nothing only a combined form has", () => {
    const hub = intakeNormalise.hubTermOf(TERM, termDoc());
    assert.equal(hub.formVersion, 3);
    assert.deepEqual(hub.programmeIds, [INTAKE, INTAKE_TWO]);
    assert.deepEqual(
      Object.keys(hub.programmes[INTAKE]).sort(),
      Object.keys(normalise.normaliseProgramme(INTAKE, {})).sort(),
    );
    assert.equal(hub.decisionsSentAt, null);
    assert.deepEqual(hub.questionSetIds, []);
    assert.equal(intakeNormalise.hubTermOf("older", { kind: "enrolment" }), null);
  });
});

describe("one intake shape for both kinds of term", () => {
  const autumnRead = () => intakeView.readTerm(ROUND, world.db.read(`admissionRounds/${ROUND}`));
  const springRead = () => intakeView.readTerm(TERM, world.db.read(`admissionRounds/${TERM}`));
  const run = (id, status, startDate = "2026-10-26") => ({ id, status, startDate });

  test("Autumn's programme and Spring's intake, side by side", () => {
    fresh();
    const autumn = intakeView.intakeViewOf(autumnRead(), AGI, run(RUN.agi, "applications-open"), WHILE_SPRING_OPEN, { crest: "agi-strategy" });
    const spring = intakeView.intakeViewOf(springRead(), INTAKE, run(RUN.agiSpring, "draft", "2027-02-08"), WHILE_SPRING_OPEN, { crest: "agi-strategy" });
    assert.deepEqual(Object.keys(autumn).sort(), Object.keys(spring).sort());
    assert.deepEqual(
      [autumn.termKind, autumn.termId, autumn.intakeId, autumn.courseId, autumn.runId, autumn.kind, autumn.leadUid, autumn.joinMode],
      ["legacy", ROUND, AGI, COURSE.agi, RUN.agi, "fellowship", "claudia", "form"],
    );
    assert.deepEqual(
      [spring.termKind, spring.termId, spring.intakeId, spring.courseId, spring.runId, spring.kind, spring.leadUid, spring.joinMode],
      ["per-course", TERM, INTAKE, COURSE.agi, RUN.agiSpring, "fellowship", "tess", "form"],
    );
    // The legacy window is the form's own; its week 1 is its run's start.
    const form = world.db.read(`admissionRounds/${ROUND}`);
    assert.equal(autumn.opensAt?.getTime(), new Date(form.opensAt).getTime());
    assert.equal(autumn.applyBy?.getTime(), new Date(form.closesAt).getTime());
    assert.equal(autumn.resultsBy, form.decisionsByDate);
    assert.equal(autumn.week1, "2026-10-26");
    assert.equal(spring.resultsBy, "2027-02-06");
    assert.equal(spring.week1, "2027-02-08");
    assert.equal(autumn.crest, "agi-strategy");
    assert.equal(spring.crest, "agi-strategy");
    assert.equal(spring.status, "open");
    assert.equal(autumn.status, "closed", "Autumn is deciding, so its applications are closed");
  });

  test("nothing of Autumn's is written to read it", async () => {
    fresh();
    const before = everything();
    await intakeLoad.loadTermIntakes(world.db, ROUND, WHILE_SPRING_OPEN);
    await intakeLoad.listCourseIntakes(world.db, COURSE.agi, WHILE_SPRING_OPEN);
    assert.equal(everything(), before);
  });

  test("the status is worked out from the switch, the deadline and the run, never stored", () => {
    fresh();
    const at = (over, runStatus = "draft", now = WHILE_SPRING_OPEN) =>
      intakeView.intakeViewOf(
        intakeView.readTerm(TERM, termDoc({ programmes: { [INTAKE]: intakeEntry(over) } })),
        INTAKE,
        runStatus ? run(RUN.agiSpring, runStatus) : null,
        now,
      ).status;
    assert.equal(at({ applications: "draft" }), "draft");
    assert.equal(at({ applications: "open" }), "open");
    assert.equal(at({ applications: "open" }, "draft", new Date("2027-02-01T00:00:00Z")), "past-deadline");
    assert.equal(at({ applications: "closed" }), "closed");
    assert.equal(at({ applications: "open", closed: true }), "closed");
    assert.equal(at({ applications: "closed" }, "running"), "running");
    assert.equal(at({ applications: "closed" }, "completed"), "completed");
    // A run the intake does not name says nothing about it.
    assert.equal(
      intakeView.intakeViewOf(intakeView.readTerm(TERM, termDoc()), INTAKE, run("another__run", "running"), WHILE_SPRING_OPEN).status,
      "open",
    );
    assert.equal(intakeView.intakeViewOf(intakeView.readTerm(TERM, termDoc()), "constructor", null, WHILE_SPRING_OPEN), null);
  });

  test("it fails closed: a stored date nobody can read, or a clock reading that is not a time, is never open", () => {
    const statusOf = (over, now = WHILE_SPRING_OPEN) =>
      intakeView.intakeViewOf(
        intakeView.readTerm(TERM, termDoc({ programmes: { [INTAKE]: intakeEntry({ applications: "open", ...over }) } })),
        INTAKE,
        null,
        now,
      ).status;
    // The same intake, readable, is open: each case below differs from it by one thing.
    assert.equal(statusOf({}), "open");
    for (const [what, over] of [
      ["a deadline stored as words", { applyBy: "the end of January" }],
      ["a deadline stored as an empty string", { applyBy: "" }],
      ["a deadline stored as a Date that is not one", { applyBy: new Date("not a day") }],
      ["a deadline stored as a number", { applyBy: 1738367940 }],
      ["an opening stored as an object with no date in it", { opensAt: { seconds: 1 } }],
      ["an opening stored as words", { opensAt: "soon" }],
    ]) {
      assert.equal(statusOf(over), "closed", what);
      assert.equal(intakeNormalise.normaliseIntakeEntry(INTAKE, intakeEntry(over)).datesUnreadable, true, what);
    }
    // A date that is not stored at all, or stored as null, is no date: open from the switch, with no deadline.
    for (const over of [{ opensAt: null, applyBy: null }, { opensAt: undefined, applyBy: undefined }]) {
      assert.equal(statusOf(over), "open");
      assert.equal(statusOf(over, new Date("2099-01-01T00:00:00Z")), "open");
      assert.equal(intakeNormalise.normaliseIntakeEntry(INTAKE, intakeEntry(over)).datesUnreadable, false);
    }
    // A clock reading that is not a time.
    assert.equal(statusOf({}, new Date("not a time")), "closed");
    assert.equal(statusOf({ opensAt: null, applyBy: null }, new Date(Number.NaN)), "closed");
  });

  test("an intake switched to open is a draft until its opening, and open from it", () => {
    const at = (now, over = {}) =>
      intakeView.intakeViewOf(
        intakeView.readTerm(TERM, termDoc({ programmes: { [INTAKE]: intakeEntry({ applications: "open", ...over }) } })),
        INTAKE,
        null,
        now,
      ).status;
    assert.equal(at(new Date("2027-01-04T08:59:59Z")), "draft", "a second before it opens");
    assert.equal(at(new Date("2027-01-04T09:00:00Z")), "open", "the moment it opens");
    assert.equal(at(new Date("2027-01-31T23:59:00Z")), "open", "the moment of the deadline");
    assert.equal(at(new Date("2027-01-31T23:59:01Z")), "past-deadline", "a second after it");
    assert.equal(at(new Date("2026-12-01T00:00:00Z"), { opensAt: null }), "open", "with no opening, open once switched");
    // A draft stays a draft, and a closed intake stays closed, whatever the dates say.
    assert.equal(at(new Date("2027-01-10T00:00:00Z"), { applications: "draft" }), "draft");
    assert.equal(at(new Date("2027-01-10T00:00:00Z"), { applications: "closed" }), "closed");
  });

  test("the legacy reading fails closed the same way where it costs nothing, and Autumn still reads as it does", () => {
    fresh();
    const stored = world.db.read(`admissionRounds/${ROUND}`);
    const legacy = (over, now) =>
      intakeView.intakeViewOf(intakeView.readTerm(ROUND, { ...stored, ...over }), AGI, null, now).status;
    // Autumn as it is stored: deciding, so closed, at any readable time.
    assert.equal(legacy({}, WHILE_SPRING_OPEN), "closed");
    assert.equal(legacy({}, new Date("2026-10-10T12:00:00Z")), "closed");
    const open = { status: "open", opensAt: new Date("2026-10-06T09:00:00Z"), closesAt: new Date("2026-10-18T23:59:00Z") };
    assert.equal(legacy(open, new Date("2026-10-10T12:00:00Z")), "open");
    assert.equal(legacy(open, new Date("2026-10-05T12:00:00Z")), "draft", "an open form whose opening is ahead");
    assert.equal(legacy(open, new Date("2026-10-19T12:00:00Z")), "past-deadline");
    assert.equal(legacy(open, new Date("not a time")), "closed");
    assert.equal(legacy({ ...open, closesAt: new Date("not a day") }, new Date("2026-10-10T12:00:00Z")), "closed");
    assert.equal(legacy({ ...open, opensAt: new Date("not a day") }, new Date("2026-10-10T12:00:00Z")), "closed");
  });

  test("a term's intakes, and a course's intakes across both kinds of term, newest first", async () => {
    fresh();
    const spring = await intakeLoad.loadTermIntakes(world.db, TERM, WHILE_SPRING_OPEN);
    assert.deepEqual(spring.map((view) => [view.intakeId, view.status]), [[INTAKE, "open"], [INTAKE_TWO, "draft"]]);
    const autumn = await intakeLoad.loadTermIntakes(world.db, ROUND, WHILE_SPRING_OPEN);
    assert.deepEqual(autumn.map((view) => view.termKind), ["legacy", "legacy", "legacy"]);
    assert.equal(await intakeLoad.loadTermIntakes(world.db, "older-round", WHILE_SPRING_OPEN), null);
    const agi = await intakeLoad.listCourseIntakes(world.db, COURSE.agi, WHILE_SPRING_OPEN);
    assert.deepEqual(agi.map((view) => [view.termId, view.intakeId]), [[TERM, INTAKE], [ROUND, AGI]]);
    assert.deepEqual(await intakeLoad.listCourseIntakes(world.db, COURSE.other, WHILE_SPRING_OPEN), []);
  });
});

// ---------------------------------------------------------------------------
// 4. The two writers
// ---------------------------------------------------------------------------

const termsRoute = await loadTs(join("app", "api", "admissions", "forms", "terms", "route.ts"));
const coursesRoute = await formRoute("courses");
const NEW_TERM = { label: "Summer 2027", startsOn: "2027-04-26", endsOn: "2027-06-25" };

/** The course route that sets a course's kind and colour, loaded once. */
function loadKindRoute() {
  return made.courseRoute("[courseId]", "kind-and-colour");
}

const roundPaths = () => world.db.paths().filter((path) => path.startsWith("admissionRounds/")).sort();

describe("making a term", () => {
  test("an admin makes an empty per-course term", async () => {
    fresh();
    const made = await call("zach", termsRoute.POST, {}, { body: NEW_TERM });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const stored = world.db.read(`admissionRounds/${made.body.id}`);
    assert.equal(stored.formVersion, 3);
    assert.equal(stored.label, "Summer 2027");
    assert.equal(stored.status, "draft");
    assert.equal(stored.startsOn, "2027-04-26");
    assert.equal(stored.endsOn, "2027-06-25");
    assert.equal(stored.academicYear, "2026/27");
    assert.deepEqual([stored.programmeIds, stored.programmes, stored.questionSetIds], [[], {}, []]);
    assert.equal(stored.availabilityGrid.slotMinutes, 15);
    // No shared sections yet, and nothing of the combined form's.
    assert.deepEqual(world.db.paths().filter((path) => path.startsWith(`admissionRounds/${made.body.id}/`)), []);
    assert.equal("decisionsSentAt" in stored, false);
    assert.deepEqual(world.mail, []);
    assert.equal(await repo.loadForm(world.db, made.body.id), null);
  });

  test("everybody else is refused before the body is read, and nothing is written", async () => {
    for (const [uid, who, status] of [
      ["tess", "a lead", 403],
      ["lloyd", "a reviewer", 403],
      ["claudia", "the lead of another programme", 403],
      ["nobody", "a member", 403],
      [null, "somebody signed out", 401],
    ]) {
      fresh();
      const before = roundPaths();
      const refused = await call(uid, termsRoute.POST, {}, { body: NEW_TERM });
      assert.equal(refused.status, status, `${who}: ${JSON.stringify(refused.body)}`);
      assert.deepEqual(roundPaths(), before, who);
    }
  });

  test("a view-as session is refused, an admin's included", async () => {
    fresh();
    const before = roundPaths();
    const refused = await call("zach", termsRoute.POST, {}, { body: NEW_TERM, viewAs: true });
    assert.equal(refused.status, 403);
    assert.deepEqual(roundPaths(), before);
  });

  test("the body: a name, and two real days in order", async () => {
    for (const [body, error] of [
      [{}, "Give the term a name, like Spring 2027."],
      [{ ...NEW_TERM, startsOn: "2027-02-30" }, "Give the term its first and last day as real calendar dates."],
      [{ ...NEW_TERM, endsOn: NEW_TERM.startsOn }, "The term's last day has to come after its first."],
    ]) {
      fresh();
      const refused = await call("zach", termsRoute.POST, {}, { body });
      assert.deepEqual([refused.status, refused.body], [400, { error }]);
    }
  });
});

describe("adding a course to a term", () => {
  /** A term made through the route, empty. */
  async function madeTerm(over = NEW_TERM) {
    const made = await call("zach", termsRoute.POST, {}, { body: over });
    assert.equal(made.status, 201);
    return made.body.id;
  }

  test("an admin adds a course: the intake, its draft run and its side document, read back through the intake view", async () => {
    fresh();
    const termId = await madeTerm();
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.tais } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    const { intakeId, runId, copiedSets, copiedFrom } = added.body;
    assert.deepEqual([copiedSets, copiedFrom], [0, null]);

    const term = world.db.read(`admissionRounds/${termId}`);
    assert.deepEqual(term.programmeIds, [intakeId]);
    const entry = term.programmes[intakeId];
    assert.deepEqual(
      [entry.kind, entry.name, entry.courseId, entry.runId, entry.leadUid, entry.applications, entry.joinMode],
      ["fellowship", "Technical AI Safety Fellowship", COURSE.tais, runId, null, "draft", "form"],
    );

    const run = world.db.read(`courseRuns/${runId}`);
    // CHANGED ON PURPOSE: the run is made with no first day ("" where it held the term's first day, 2027-04-26):
    // its first day is the intake's week 1, written onto it when that is saved, and nothing may count from a day
    // nobody set.
    assert.deepEqual(
      [run.courseId, run.label, run.status, run.startDate, run.academicYear, run.enrolMode, run.authorUid, run.channel],
      [COURSE.tais, "Summer 2027", "draft", "", "2026/27", "admissions", "zach", `cohort:${runId}`],
    );

    const settings = world.db.read(`intakeSettings/${termId}__${intakeId}`);
    assert.deepEqual([settings.termId, settings.intakeId, settings.reviewMode, settings.reviewsNeeded], [termId, intakeId, "everyone", 1]);

    const [view] = await intakeLoad.loadTermIntakes(world.db, termId, new Date("2027-04-01T12:00:00Z"));
    assert.deepEqual(
      [view.termKind, view.intakeId, view.courseId, view.runId, view.kind, view.status, view.joinMode, view.leadUid],
      ["per-course", intakeId, COURSE.tais, runId, "fellowship", "draft", "form", null],
    );
    // The hub reads it, its run takes no application of its own, and nobody leads it yet.
    assert.equal((await editorLoad.loadHubProgrammeForStaff(world.db, userOf("zach"), termId, intakeId))?.programme.runId, runId);
    assert.equal(await openForm.runTakesPeopleFromForm(world.db, runId), true);
    assert.equal(await programmeLead.readNamingProgramme(world.db, runId).then((naming) => naming?.leadUid ?? null), null);
    assert.deepEqual(world.mail, []);
  });

  test("everybody but an admin is refused, and nothing is written", async () => {
    for (const [uid, who, status, viewAs] of [
      ["tess", "the intake's lead", 403, false],
      ["lloyd", "a reviewer", 403, false],
      ["claudia", "the lead of another programme", 403, false],
      ["nobody", "a member", 403, false],
      [null, "somebody signed out", 401, false],
      ["zach", "a view-as session", 403, true],
    ]) {
      fresh();
      const before = everything();
      const refused = await call(uid, coursesRoute.POST, { roundId: TERM }, { body: { courseId: COURSE.tais }, viewAs });
      assert.equal(refused.status, status, `${who}: ${JSON.stringify(refused.body)}`);
      assert.equal(everything(), before, who);
    }
  });

  test("each refusal, in the writer's own words, with nothing written", async () => {
    const W = intakeWrite;
    const cases = [
      ["no such term", "no-such-term__n0thing0", { courseId: COURSE.tais }, {}, [404, W.NO_TERM]],
      ["a round of the older kind", "older-round", { courseId: COURSE.tais }, {}, [404, W.NO_TERM]],
      ["Autumn's combined form", ROUND, { courseId: COURSE.tais }, {}, [409, W.COMBINED_FORM]],
      ["a course already on the term", TERM, { courseId: COURSE.agi }, {}, [409, W.COURSE_ON_TERM]],
      ["no such course", TERM, { courseId: "no-such-course__c0urse99" }, {}, [404, W.NO_COURSE]],
      ["a course with no kind", TERM, { courseId: COURSE.other }, {}, [409, W.COURSE_HAS_NO_KIND]],
      [
        "an archived course",
        TERM,
        { courseId: COURSE.tais },
        { over: { [`courses/${COURSE.tais}`]: { title: "Technical AI Safety Fellowship", status: "archived", kind: "fellowship" } } },
        [409, W.COURSE_ARCHIVED],
      ],
      [
        "a run of the course already named for the term",
        TERM,
        { courseId: COURSE.tais },
        { over: { "courseRuns/tais-spring__run00010": { courseId: COURSE.tais, label: "spring  2027", status: "draft" } } },
        [409, W.runLabelTaken("Spring 2027")],
      ],
      [
        "a term holding its limit",
        TERM,
        { courseId: COURSE.tais },
        {
          term: {
            programmeIds: Array.from({ length: 8 }, (_, i) => `intake-${i}`),
            programmes: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`intake-${i}`, intakeEntry({ courseId: `course-${i}`, runId: null })])),
          },
        },
        [409, W.termFull()],
      ],
    ];
    for (const [what, termId, body, options, [status, error]] of cases) {
      fresh(options);
      const before = everything();
      const refused = await call("zach", coursesRoute.POST, { roundId: termId }, { body });
      assert.deepEqual([refused.status, refused.body], [status, { error }], what);
      assert.equal(everything(), before, `${what}: something was written`);
    }
  });

  test("a body with no course is answered before anything is read", async () => {
    fresh();
    const refused = await call("zach", coursesRoute.POST, { roundId: TERM }, { body: {} });
    assert.deepEqual([refused.status, refused.body], [400, { error: "Choose the course to add." }]);
  });

  test("starting from the last intake's questions copies its sets with new set ids and the same question ids", async () => {
    fresh();
    const termId = await madeTerm();
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    // Spring began after Autumn, so Spring's intake is the last one.
    assert.deepEqual(added.body.copiedFrom, { termId: TERM, intakeId: INTAKE });
    assert.equal(added.body.copiedSets, 1);
    const term = world.db.read(`admissionRounds/${termId}`);
    assert.equal(term.questionSetIds.length, 1);
    const [setId] = term.questionSetIds;
    assert.notEqual(setId, INTAKE_SET);
    const copied = world.db.read(`admissionRounds/${termId}/questionSets/${setId}`);
    const source = world.db.read(`admissionRounds/${TERM}/questionSets/${INTAKE_SET}`);
    assert.deepEqual(copied.scope, { type: "programme", programmeId: added.body.intakeId });
    assert.equal(copied.roundId, termId);
    assert.deepEqual(copied.questions.map((question) => question.id), ["scenario", "policy"]);
    // A copy keeps what the per-course reader reads of each question and nothing else: the fields the
    // combined form's shape carried that a per-course question does not (a ranking's options, a single word
    // limit) do not travel, and the range it does carry starts empty.
    assert.deepEqual(
      copied.questions,
      source.questions.map((question) => {
        const kept = { ...question, minWords: null, maxWords: null };
        delete kept.optionsFromRanking;
        delete kept.wordLimit;
        return kept;
      }),
    );
    assert.equal(copied.applicantLine, source.applicantLine);
    // The source is untouched.
    assert.deepEqual(world.db.read(`admissionRounds/${TERM}/questionSets/${INTAKE_SET}`), source);
  });

  test("with Spring gone, the last intake is Autumn's programme, and its stream set is copied", async () => {
    const seed = termSeed();
    for (const path of Object.keys(seed)) if (path.startsWith(`admissionRounds/${TERM}`)) delete seed[path];
    reset(seed);
    const termId = await madeTerm();
    const before = JSON.stringify(world.db.paths().filter((path) => path.startsWith(`admissionRounds/${ROUND}`)).map((path) => world.db.read(path)));
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.deepEqual(added.body.copiedFrom, { termId: ROUND, intakeId: AGI });
    assert.equal(added.body.copiedSets, 1);
    const [setId] = world.db.read(`admissionRounds/${termId}`).questionSetIds;
    const copied = world.db.read(`admissionRounds/${termId}/questionSets/${setId}`);
    assert.deepEqual(copied.questions.map((question) => question.id), ["event"]);
    // Nothing of Autumn's was written.
    assert.equal(
      JSON.stringify(world.db.paths().filter((path) => path.startsWith(`admissionRounds/${ROUND}`)).map((path) => world.db.read(path))),
      before,
    );
  });

  test("an Autumn section's scale becomes a choice, a ranking is left out, and the result says how many and why", async () => {
    const seed = termSeed();
    for (const path of Object.keys(seed)) if (path.startsWith(`admissionRounds/${TERM}`)) delete seed[path];
    const set = seed[`admissionRounds/${ROUND}/questionSets/${AGI}`];
    const q = (id, type, options = []) => ({ id, text: `Question ${id}`, help: "", type, options, optionsFromRanking: false, wordLimit: null, required: false, scored: false });
    set.questions = [...set.questions, q("how-sure", "scale", ["Not at all", "Somewhat", "Very"]), q("order-these", "rank", ["One", "Two", "Three"]), q("order-those", "rank", ["Four", "Five"])];
    reset(seed);
    const termId = await madeTerm();
    const before = JSON.stringify(world.db.read(`admissionRounds/${ROUND}/questionSets/${AGI}`));
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.deepEqual(added.body.notCopied, ["2 questions could not be copied because this form has no ranking question."]);
    const [setId] = world.db.read(`admissionRounds/${termId}`).questionSetIds;
    const copied = world.db.read(`admissionRounds/${termId}/questionSets/${setId}`);
    assert.deepEqual(copied.questions.map((question) => [question.id, question.type]), [...set.questions.filter((each) => each.type !== "rank" && each.type !== "scale").map((each) => [each.id, each.type]), ["how-sure", "choice"]]);
    assert.deepEqual(copied.questions.find((question) => question.id === "how-sure").options, ["Not at all", "Somewhat", "Very"]);
    assert.equal(JSON.stringify(world.db.read(`admissionRounds/${ROUND}/questionSets/${AGI}`)), before, "Autumn's section is untouched");
  });

  test("a choice that lists the courses a person ranked is left out and counted with its own sentence", async () => {
    const seed = termSeed();
    for (const path of Object.keys(seed)) if (path.startsWith(`admissionRounds/${TERM}`)) delete seed[path];
    const set = seed[`admissionRounds/${ROUND}/questionSets/${AGI}`];
    const q = (id, over) => ({ id, text: `Question ${id}`, help: "", type: "choice", options: [], optionsFromRanking: false, wordLimit: null, required: false, scored: false, ...over });
    set.questions = [...set.questions, q("which", { optionsFromRanking: true }), q("which-too", { optionsFromRanking: true }), q("plain", { options: ["A", "B"] })];
    reset(seed);
    const termId = await madeTerm();
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.deepEqual(added.body.notCopied, ["2 questions could not be copied because this form has no question that lists the courses a person ranked."]);
    const [setId] = world.db.read(`admissionRounds/${termId}`).questionSetIds;
    const ids = world.db.read(`admissionRounds/${termId}/questionSets/${setId}`).questions.map((question) => question.id);
    assert.ok(ids.includes("plain") && !ids.includes("which") && !ids.includes("which-too"));
  });

  test("nothing is said when nothing was left out, and one question is said in the singular", async () => {
    const seed = termSeed();
    for (const path of Object.keys(seed)) if (path.startsWith(`admissionRounds/${TERM}`)) delete seed[path];
    reset(seed);
    const termId = await madeTerm();
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
    assert.deepEqual(added.body.notCopied, []);
    const words = await made.lib("applications", "intakes", "write.ts");
    assert.equal(words.notCopiedSentence(1, "ranking"), "1 question could not be copied because this form has no ranking question.");
  });

  test("a course that has run on no other term copies nothing, and says so", async () => {
    fresh({ over: { [`courses/${COURSE.other}`]: { title: "Pre-course", status: "published", kind: "incubator" } } });
    const termId = await madeTerm();
    const added = await call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.other, startFromLastIntake: true } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.deepEqual([added.body.copiedSets, added.body.copiedFrom], [0, null]);
    assert.equal(world.db.read(`admissionRounds/${termId}`).programmes[added.body.intakeId].kind, "incubator");
  });

  describe("a term's question sets have limits of their own, and no id is ever dropped from the stored order", () => {
    const FULL_TERM = "summer-2027__t3rm0002";
    const L = intakeModel.INTAKE_LIMITS;

    test("the limits: 8 shared sets, 6 for each intake, and an order of 8 + 8 x 6", () => {
      assert.equal(L.maxSharedSets, 8);
      assert.equal(L.maxSetsPerIntake, 6);
      assert.equal(L.maxQuestionSets, 8 + 8 * 6);
    });

    /**
     * A term at its limits but one: 8 shared sets and 7 intakes of 6 sets each,
     * so 50 ids in its order, one of them an id a reader would drop, kept in its
     * stored place. Spring's AGI intake asks `sourceSets` sets, for a copy to
     * start from.
     */
    function fullSeed(sourceSets) {
      const shared = Array.from({ length: 8 }, (_, i) => `shared-${i}`);
      const intakes = Array.from({ length: 7 }, (_, i) => `intake-${i}`);
      const own = intakes.flatMap((intake) => Array.from({ length: 6 }, (_, j) => `${intake}-set-${j}`));
      const order = [...shared, "not.an.id", ...own].slice(0, 50);
      const sourceIds = Array.from({ length: sourceSets }, (_, i) => `agi-set-${i}`);
      const over = {
        [`admissionRounds/${FULL_TERM}`]: termDoc({
          label: "Summer 2027",
          slug: "summer-2027",
          startsOn: "2027-04-26",
          endsOn: "2027-06-25",
          programmeIds: intakes,
          programmes: Object.fromEntries(
            intakes.map((intake, i) => [intake, intakeEntry({ courseId: `course-${i}`, runId: null, name: `Course ${i}` })]),
          ),
          questionSetIds: order,
        }),
        [`admissionRounds/${TERM}`]: termDoc({ questionSetIds: sourceIds }),
      };
      for (const id of sourceIds) {
        over[`admissionRounds/${TERM}/questionSets/${id}`] = {
          roundId: TERM,
          role: "stream",
          scope: { type: "programme", programmeId: INTAKE },
          label: `Set ${id}`,
          intro: "",
          applicantLine: "",
          questions: [question(`q-${id}`, "A question.")],
        };
      }
      return { over, order };
    }

    /** The world with `over` laid on it, and Spring's own one set gone, so the source asks exactly what `fullSeed` gave it. */
    function seedFull(over) {
      const seed = termSeed({ over });
      delete seed[`admissionRounds/${TERM}/questionSets/${INTAKE_SET}`];
      return reset(seed);
    }

    test("filled to the order's cap, every stored id is kept, in place, and the reader reads all of them", async () => {
      const { over, order } = fullSeed(6);
      seedFull(over);
      const added = await call("zach", coursesRoute.POST, { roundId: FULL_TERM }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
      assert.equal(added.status, 201, JSON.stringify(added.body));
      assert.equal(added.body.copiedSets, 6);
      const stored = world.db.read(`admissionRounds/${FULL_TERM}`);
      assert.equal(stored.questionSetIds.length, 56);
      assert.deepEqual(stored.questionSetIds.slice(0, 50), order, "an id was dropped or moved from the stored order");
      assert.ok(stored.questionSetIds.includes("not.an.id"), "the order was rebuilt from a reader's list");
      assert.deepEqual(stored.programmeIds, [...over[`admissionRounds/${FULL_TERM}`].programmeIds, added.body.intakeId]);
      // The reader reads the whole order, the term's cap and not the combined form's 12.
      const term = intakeNormalise.normalisePerCourseTerm(FULL_TERM, stored);
      assert.equal(term.questionSetIds.length, 55, "every id but the one that is no id");
      assert.equal(term.programmeIds.length, 8);
    });

    test("a copy that would give the intake more than 6 sets is refused, and nothing is written", async () => {
      const { over } = fullSeed(7);
      seedFull(over);
      const before = everything();
      const refused = await call("zach", coursesRoute.POST, { roundId: FULL_TERM }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
      assert.deepEqual([refused.status, refused.body], [409, { error: intakeWrite.tooManySetsToCopy(7) }]);
      assert.equal(everything(), before);
    });

    test("a copy that would take the order past its cap is refused, and nothing is written", async () => {
      const { over, order } = fullSeed(6);
      over[`admissionRounds/${FULL_TERM}`].questionSetIds = [...order, "extra-0", "extra-1"];
      seedFull(over);
      const before = everything();
      const refused = await call("zach", coursesRoute.POST, { roundId: FULL_TERM }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
      assert.deepEqual([refused.status, refused.body], [409, { error: intakeWrite.termOrderFull() }]);
      assert.equal(everything(), before);
    });

    test("the order of intakes is added to as it is stored: an id a reader drops is kept", async () => {
      fresh({ term: { programmeIds: [INTAKE, "dangling-intake"] } });
      const added = await call("zach", coursesRoute.POST, { roundId: TERM }, { body: { courseId: COURSE.tais } });
      assert.equal(added.status, 201, JSON.stringify(added.body));
      assert.deepEqual(world.db.read(`admissionRounds/${TERM}`).programmeIds, [INTAKE, "dangling-intake", added.body.intakeId]);
      // With nothing copied the order of question sets is not touched at all.
      assert.deepEqual(world.db.read(`admissionRounds/${TERM}`).questionSetIds, [INTAKE_SET]);
    });

    test("a term whose stored order of intakes is at its limit is full, whatever a reader makes of it", async () => {
      const { over } = fullSeed(0);
      over[`admissionRounds/${FULL_TERM}`].programmeIds = [...over[`admissionRounds/${FULL_TERM}`].programmeIds, "another-dangling"];
      seedFull(over);
      const before = everything();
      const refused = await call("zach", coursesRoute.POST, { roundId: FULL_TERM }, { body: { courseId: COURSE.agi } });
      assert.deepEqual([refused.status, refused.body], [409, { error: intakeWrite.termFull() }]);
      assert.equal(everything(), before);
    });
  });

  test("two presses at once make one intake", async () => {
    fresh();
    const termId = await madeTerm();
    const [first, second] = await Promise.all([
      call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.tais } }),
      call("zach", coursesRoute.POST, { roundId: termId }, { body: { courseId: COURSE.tais } }),
    ]);
    assert.deepEqual([first.status, second.status].sort(), [201, 409]);
    assert.equal(world.db.read(`admissionRounds/${termId}`).programmeIds.length, 1);
  });
});

describe("a course's kind and colour, set by an admin's route", () => {
  const route = loadKindRoute();

  test("an admin sets both and clears both, and nothing else on the course moves", async () => {
    const { PUT } = await route;
    fresh();
    const before = world.db.read(`courses/${COURSE.other}`);
    const set = await call("zach", PUT, { courseId: COURSE.other }, { body: { kind: "incubator", colour: "alignment" } });
    assert.deepEqual([set.status, set.body], [200, { kind: "incubator", colour: "alignment" }]);
    const after = world.db.read(`courses/${COURSE.other}`);
    assert.deepEqual([after.kind, after.colour], ["incubator", "alignment"]);
    assert.equal(after.title, before.title);
    const cleared = await call("zach", PUT, { courseId: COURSE.other }, { body: { kind: null, colour: null } });
    assert.deepEqual([cleared.status, cleared.body], [200, { kind: null, colour: null }]);
    assert.deepEqual(world.mail, []);
  });

  test("everybody else is refused before the body is read, a view-as session included, and nothing is written", async () => {
    const { PUT } = await route;
    for (const [uid, who, status, viewAs] of [
      ["tess", "an intake's lead", 403, false],
      ["lloyd", "a reviewer", 403, false],
      ["claudia", "the lead of another programme", 403, false],
      ["nobody", "a member", 403, false],
      [null, "somebody signed out", 401, false],
      ["zach", "a view-as session", 403, true],
    ]) {
      fresh();
      const before = everything();
      const refused = await call(uid, PUT, { courseId: COURSE.other }, { body: { kind: "fellowship", colour: null }, viewAs });
      assert.equal(refused.status, status, who);
      assert.equal(everything(), before, who);
    }
  });

  test("the body: either key or both, each one of its list or null, read before the course", async () => {
    const { PUT } = await route;
    const kc = await lib("courses", "kindAndColour.ts");
    // CHANGED ON PURPOSE: a kind sent alone was refused as a half-sent body; it is now taken alone (the test
    // below), so a page that sends only what its reader changed never puts back a colour saved elsewhere. Each
    // key sent alone is still checked exactly as when both are sent, and a body with neither is refused as before.
    for (const [body, error] of [
      [{}, kc.SAY_KIND_AND_COLOUR],
      [{ other: "fellowship" }, kc.SAY_KIND_AND_COLOUR],
      [{ kind: "workshop", colour: null }, kc.NOT_A_KIND],
      [{ kind: null, colour: "#ffc530" }, kc.NOT_A_COLOUR],
      [{ kind: null, colour: "violet" }, kc.NOT_A_COLOUR],
      [{ kind: "workshop" }, kc.NOT_A_KIND],
      [{ colour: "violet" }, kc.NOT_A_COLOUR],
      [{ colour: "" }, kc.NOT_A_COLOUR],
    ]) {
      fresh();
      const before = everything();
      // A course that is not there is answered the same: the body comes first.
      for (const courseId of [COURSE.other, "no-such-course__c0urse99"]) {
        const refused = await call("zach", PUT, { courseId }, { body });
        assert.deepEqual([refused.status, refused.body], [400, { error }], JSON.stringify(body));
      }
      assert.equal(everything(), before);
    }
    fresh();
    const missing = await call("zach", PUT, { courseId: "no-such-course__c0urse99" }, { body: { kind: null, colour: null } });
    assert.equal(missing.status, 404);
    fresh({ over: { [`courses/${COURSE.other}`]: { title: "Pre-course", status: "published", destroying: true } } });
    const going = await call("zach", PUT, { courseId: COURSE.other }, { body: { kind: "fellowship", colour: null } });
    assert.equal(going.status, 409);
  });

  test("either sent alone is written alone, the other left as the course has it; both together as before", async () => {
    const { PUT } = await route;
    fresh({ over: { [`courses/${COURSE.other}`]: { title: "Pre-course", status: "published", kind: "fellowship", colour: "alignment" } } });
    const kindAlone = await call("zach", PUT, { courseId: COURSE.other }, { body: { kind: "incubator" } });
    assert.deepEqual([kindAlone.status, kindAlone.body], [200, { kind: "incubator" }]);
    let after = world.db.read(`courses/${COURSE.other}`);
    assert.deepEqual([after.kind, after.colour, after.title], ["incubator", "alignment", "Pre-course"], "the colour is kept");
    const colourAlone = await call("zach", PUT, { courseId: COURSE.other }, { body: { colour: null } });
    assert.deepEqual([colourAlone.status, colourAlone.body], [200, { colour: null }]);
    after = world.db.read(`courses/${COURSE.other}`);
    assert.deepEqual([after.kind, after.colour], ["incubator", null], "the kind is kept");
    const both = await call("zach", PUT, { courseId: COURSE.other }, { body: { kind: "fellowship", colour: "agi-strategy" } });
    assert.deepEqual([both.status, both.body], [200, { kind: "fellowship", colour: "agi-strategy" }]);
    after = world.db.read(`courses/${COURSE.other}`);
    assert.deepEqual([after.kind, after.colour], ["fellowship", "agi-strategy"]);
    assert.deepEqual(world.mail, []);
  });

  test("a course given its kind here can then be added to a term", async () => {
    const { PUT } = await route;
    fresh();
    const refused = await call("zach", coursesRoute.POST, { roundId: TERM }, { body: { courseId: COURSE.other } });
    assert.deepEqual([refused.status, refused.body], [409, { error: intakeWrite.COURSE_HAS_NO_KIND }]);
    assert.equal((await call("zach", PUT, { courseId: COURSE.other }, { body: { kind: "fellowship", colour: null } })).status, 200);
    const added = await call("zach", coursesRoute.POST, { roundId: TERM }, { body: { courseId: COURSE.other } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
  });
});

after(() => {
  delete globalThis.__perCourseTerms;
});

before(() => {
  // Every suite above starts from its own seed.
  fresh();
});
