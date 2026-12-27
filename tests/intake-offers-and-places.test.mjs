/**
 * AN OFFER NEVER CLOSES AN INTAKE, ANY DECIDER SENDS ONE, AND PLACES ARE
 * COUNTED (run via `npm test`).
 *
 * The intake's libraries and routes run for real against a small in-memory
 * Firestore holding Spring 2027's AGI Strategy intake (`tests/lib/intakeApplyWorld.mjs`),
 * with the mail door recording what it is handed and sending nothing. Held
 * here, as the intake's lead AND an admin, and for applicants as a member and
 * a pending account:
 *
 * 1. A RUN UNDER WAY CLOSES NOTHING. With the intake's run running, the apply
 *    routes start, save and send an application, and the apply page draws the
 *    form, while the switch and the dates say so; an opening day ahead still
 *    reads as not open yet. A completed run and an archived term still close it.
 * 2. AN OFFER NEVER STARTS A RUN. A lead's first acceptance to a draft run is
 *    sent; the run moves on to Applications open in the same transaction, with
 *    the move on the course log's line; a run past draft is left where it is;
 *    a draft whose week ids have drifted refuses in the check's own words. A
 *    sent invitation does the same to its intake's run, and accepting it then
 *    takes the place. Nothing under the intake's code writes a run running.
 * 3. PLACES, COUNTED: held is every sent acceptance not given back and every
 *    accepted invitation, a second place included; coming is those who said
 *    so; another intake's, a reversed one and an unanswered invitation are
 *    not counted. No number set, no check.
 * 4. THE QUESTION: one send, or "Send n now", that would go past the number
 *    set sends nothing and answers the question with its two numbers, to a
 *    lead and to an admin, through the routes too; the same send with the yes
 *    goes. A place given back frees one; a send that is not an acceptance is
 *    never asked.
 * 5. TWO SENDS RACING FOR THE LAST PLACE: one goes, the other is asked,
 *    because each reads the count inside its own transaction.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, SHARED_A, TERM, appPath, applySeed, settingsPath, words } from "./lib/intakeApplyWorld.mjs";
import { CAST, COURSE, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { COURSE_TWO, RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const made = makeWorld("__intakeOffersPlaces");
const { world, reset, call, formRoute, lib } = made;

const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const sendAllLib = await lib("applications", "intakes", "decide", "sendAll.ts");
const inviteLib = await lib("applications", "intakes", "decide", "invite.ts");
const placesLib = await lib("applications", "intakes", "decide", "places.ts");
const modelLib = await lib("applications", "intakes", "decide", "model.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const replyLib = await lib("applications", "intakes", "apply", "replyStore.ts");
const readLib = await lib("applications", "intakes", "decide", "read.ts");
const publicLib = await lib("applications", "intakes", "public.ts");
const catalogue = await made.loadTs(join("features", "courses", "fetchCourses.ts"));
const applyView = await lib("applications", "intakes", "apply", "view.ts");
const saveRoute = await formRoute("intakes", "[intakeId]", "application");
const applySendRoute = await formRoute("intakes", "[intakeId]", "application", "send");
const sendRoute = await formRoute("programmes", "[programmeId]", "decide", "send");
const sendAllRoute = await formRoute("programmes", "[programmeId]", "decide", "send-all");

for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"]]) CAST[uid] = session(uid, "member", false, name);

const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward" };
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
const runPath = (runId = RUN.agiSpring) => `courseRuns/${runId}`;
const rowPath = (uid, runId = RUN.agiSpring) => `courseApplications/${runId}__${uid}`;
const as = (uid) => CAST[uid];

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } },
  sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});
const result = (outcome) => ({ outcome, sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null });
const said = (answer) => ({ answer, at: t(3), reason: "" });

/** Every kind tested to somebody's own address, as the wording stands. */
function tested(intakeId = INTAKE) {
  const emailTests = {};
  for (const kind of ["accept", "lets-talk", "another-course", "invitation", "not-this-time", "reversal", "second-place"]) {
    emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  }
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

/**
 * Spring 2027 with four sent applications (but those named in `without`), every email tested, the run at `status`,
 * and `places` on the intake.
 */
function seed({ status = "draft", places = 24, over = {}, intake = {}, without = [] } = {}) {
  const base = applySeed({ intake: { places, ...intake } });
  for (const uid of Object.keys(NAMES)) if (!without.includes(uid)) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = tested(INTAKE);
  for (const uid of ["cora", "dina"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[runPath()] = runDoc({ label: "Spring 2027", status, startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  return { ...base, ...over };
}

const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const notThis = { kind: "decide", outcome: "not-this-time", message: "", bookingLink: "", suggestedIntakeId: null };
const decide = (actor, uid, change = accept, intakeId = INTAKE) => storeLib.changeDecision(world.db, as(actor), TERM, intakeId, uid, change, t(5));
const send = (actor, uid, input = {}) => sendLib.sendDecision(world.db, as(actor), TERM, INTAKE, uid, { message: "", ...input }, t(6));
const sendAll = (actor, uids, yes = false) => sendAllLib.sendAllReady(world.db, as(actor), TERM, INTAKE, uids, t(6), () => 0, yes);
const auditLines = () => world.db.paths().filter((path) => path.startsWith("courseAudit/")).map((path) => world.db.read(path));

// ---------------------------------------------------------------------------
// 1. A run under way closes nothing
// ---------------------------------------------------------------------------

describe("1. a run under way closes nothing: the switch and the dates decide", () => {
  const P = { roundId: TERM, intakeId: INTAKE };
  const put = (who, body) => call(who, saveRoute.PUT, P, { body });
  const FULL_WEEK = Array.from({ length: 7 }, () => "f".repeat(12));
  const applicant = (uid) => ({ uid, email: CAST[uid].email, role: CAST[uid].role, displayName: CAST[uid].displayName });
  const underWay = (status = "running", options = {}) => {
    reset(applySeed(options));
    world.db.poke(runPath(), { status });
  };

  for (const status of ["running", "applications-open"]) {
    test(`with the run ${status}, the apply routes start, save and send an application, as a member and as a pending account`, async () => {
      underWay(status);
      assert.equal((await put("bea", { kind: "answers", setId: SHARED_A, answers: { hope: words(10) } })).status, 200);
      assert.equal((await put("bea", { kind: "answers", setId: OWN_A, answers: { explain: words(5) } })).status, 200);
      assert.equal((await put("bea", { kind: "week", days: FULL_WEEK })).status, 200);
      const sent = await call("bea", applySendRoute.POST, P, {});
      assert.equal(sent.status, 200, JSON.stringify(sent.body));
      assert.equal(world.db.read(appPath("bea")).stage, "sent");
      assert.equal((await put("wen", { kind: "start" })).status, 200, "a pending account starts one too");
      assert.ok(world.db.read(appPath("wen")));
      assert.equal(world.db.read(runPath()).status, status, "applying moves no run");
    });
  }

  test("with the run running, the apply page draws the form for a member", async () => {
    underWay("running");
    const page = await applyView.loadApplyPage(world.db, applicant("bea"), TERM, INTAKE, new Date());
    assert.equal(page.state, "form", JSON.stringify(page.state === "unavailable" ? page : page.state));
  });

  test("an opening day still ahead reads as not open yet, whatever the run", async () => {
    underWay("running", { intake: { opensAt: new Date(Date.now() + DAY) } });
    const page = await applyView.loadApplyPage(world.db, applicant("bea"), TERM, INTAKE, new Date());
    assert.deepEqual([page.state, page.why], ["unavailable", "not-yet"]);
    const refused = await put("bea", { kind: "start" });
    assert.equal(refused.status, 403);
    assert.match(refused.body.error, /haven’t opened yet/);
  });

  test("a completed run, a switch turned to closed and an archived term still close it, on the page and the routes", async () => {
    underWay("completed");
    let page = await applyView.loadApplyPage(world.db, applicant("bea"), TERM, INTAKE, new Date());
    assert.deepEqual([page.state, page.why], ["unavailable", "closed"]);
    let refused = await put("bea", { kind: "start" });
    assert.equal(refused.status, 403);
    assert.match(refused.body.error, /have closed/);
    assert.equal(world.db.read(appPath("bea")), undefined);

    underWay("running", { intake: { applications: "closed" } });
    refused = await put("bea", { kind: "start" });
    assert.equal(refused.status, 403);
    assert.match(refused.body.error, /have closed/);

    underWay("running", { term: { archived: true } });
    page = await applyView.loadApplyPage(world.db, applicant("bea"), TERM, INTAKE, new Date());
    assert.equal(page.state, "unavailable");
    refused = await put("bea", { kind: "start" });
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /archived/);
    assert.equal(world.db.read(appPath("bea")), undefined);
  });

  test("an application started before the run went on is still sent once it is running", async () => {
    reset(applySeed());
    assert.equal((await put("bea", { kind: "answers", setId: SHARED_A, answers: { hope: words(10) } })).status, 200);
    assert.equal((await put("bea", { kind: "answers", setId: OWN_A, answers: { explain: words(5) } })).status, 200);
    assert.equal((await put("bea", { kind: "week", days: FULL_WEEK })).status, 200);
    world.db.poke(runPath(), { status: "running" });
    assert.equal((await call("bea", applySendRoute.POST, P, {})).status, 200);
  });
});

// ---------------------------------------------------------------------------
// 2. An offer never starts a run
// ---------------------------------------------------------------------------

describe("2. an offer never starts a run, and any decider sends one", () => {
  test("a lead's first acceptance to a draft run is sent, through the route, and moves it on to Applications open, saying so on the course log", async () => {
    reset(seed());
    await decide("tess", "bea");
    const sent = await call("tess", sendRoute.POST, { roundId: TERM, programmeId: INTAKE }, { body: { uid: "bea" } });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(world.db.read(runPath()).status, "applications-open");
    assert.equal(world.db.read(rowPath("bea")).status, "accepted");
    const line = auditLines().find((each) => each.kind === "run-hand-over" && each.subjectUid === "bea");
    assert.deepEqual([line.before, line.after], [{ status: "draft" }, { status: "applications-open" }]);
  });

  test("a second acceptance, an admin's, leaves the run where the first put it; a run already running stays running", async () => {
    reset(seed());
    await decide("tess", "bea");
    await decide("tess", "ines");
    assert.equal((await send("tess", "bea")).ok, true);
    assert.equal((await send("zach", "ines")).ok, true);
    assert.equal(world.db.read(runPath()).status, "applications-open");
    const moves = auditLines().filter((each) => each.kind === "run-hand-over" && each.runId === RUN.agiSpring && each.after);
    assert.equal(moves.length, 1, "the move is recorded once, on the first");
    reset(seed({ status: "running" }));
    await decide("tess", "bea");
    assert.equal((await send("tess", "bea")).ok, true);
    assert.equal(world.db.read(runPath()).status, "running");
  });

  test("a draft whose week ids have drifted refuses the send in the check's own words, and writes nothing", async () => {
    const drifted = [
      { kind: "week", weekNumber: 1, weekId: "w02" },
      { kind: "week", weekNumber: 2, weekId: "w01" },
    ];
    reset(seed({ over: { [runPath()]: runDoc({ label: "Spring 2027", status: "draft", startDate: "2027-02-01", weekPlan: drifted, groupsGoOutOn: GROUPS_OUT }) } }));
    await decide("tess", "bea");
    const refused = await send("tess", "bea");
    assert.equal(refused.status, 409);
    assert.match(refused.error, /Match the plan to the pages/);
    assert.equal(world.db.read(appPath("bea")).result, undefined);
    assert.equal(world.db.read(rowPath("bea")), undefined);
    assert.equal(world.db.read(runPath()).status, "draft");
  });

  test("an invitation sent to a draft run, by the lead or an admin, moves it on, and accepting it then takes the place", async () => {
    for (const [inviter, uid] of [["tess", "bea"], ["zach", "ines"]]) {
      reset(seed({ intake: { joinMode: "invitation" }, without: ["bea", "ines"] }));
      const invited = await inviteLib.inviteToIntake(world.db, as(inviter), TERM, INTAKE, uid, t(6));
      assert.equal(invited.ok, true, JSON.stringify(invited));
      assert.equal(world.db.read(runPath()).status, "applications-open", inviter);
      const reply = await replyLib.recordIntakeReply(world.db, { uid, email: CAST[uid].email, role: CAST[uid].role, displayName: CAST[uid].displayName }, TERM, INTAKE, "accepted", "", t(7));
      assert.equal(reply.changed, true);
      assert.equal(world.db.read(rowPath(uid)).status, "accepted");
      assert.equal(world.db.read(runPath()).status, "applications-open", "accepting moves no run");
    }
  });

  test("a suggestion that makes an invitation moves the invited course's draft run on, and leaves this one alone", async () => {
    const base = seed({ status: "running" });
    base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].joinMode = "invitation";
    base[settingsPath(INTAKE_TWO)] = tested(INTAKE_TWO);
    reset(base);
    await decide("zach", "bea", { kind: "decide", outcome: "suggest", message: "It is closer to your interests.", bookingLink: "", suggestedIntakeId: INTAKE_TWO });
    const sent = await send("zach", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(world.db.read(runPath(RUN_TWO)).status, "applications-open");
    assert.equal(world.db.read(runPath()).status, "running");
  });

  test("an invitation to a run that does not stand is sent as before, and the run is left as it is", async () => {
    reset(seed({ status: "cancelled", intake: { joinMode: "invitation" }, without: ["bea"] }));
    assert.equal((await inviteLib.inviteToIntake(world.db, as("tess"), TERM, INTAKE, "bea", t(6))).ok, true);
    assert.equal(world.db.read(runPath()).status, "cancelled");
  });

  test("nothing under the intake's code, its screens or its routes writes a run running", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const dirs = ["src/lib/applications/intakes", "src/features/applications/intakeReview", "src/features/applications/applyIntake", "src/app/api/admissions/forms"];
    const found = [];
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && /status:\s*["']running["']/.test(stripSource(readFileSync(path, "utf8"), { keepStrings: true }))) {
          found.push(relative(root, path));
        }
      }
    };
    for (const dir of dirs) walk(join(root, dir));
    assert.deepEqual(found, [], "an offer, an invitation or an applicant's press must never set a run running");
    // The scan sees such a write when there is one: the combined form's own press, which does start a run.
    assert.match(stripSource(readFileSync(join(root, "src/lib/applications/handover/handOver.ts"), "utf8"), { keepStrings: true }), /status:\s*["']running["']/);
  });
});

// ---------------------------------------------------------------------------
// 3. Places, counted
// ---------------------------------------------------------------------------

describe("3. places, counted", () => {
  const where = { termId: TERM, intakeId: INTAKE };
  const app = (uid, outcome, answer = null, intakeId = INTAKE) => ({
    termId: TERM, intakeId, uid, result: outcome ? result(outcome) : null, reply: answer ? said(answer) : null,
  });

  test("held is a sent acceptance not given back and an accepted invitation; coming is those who said so", () => {
    const apps = [
      app("a1", "accept"), // held, no reply yet
      app("a2", "accept", "coming"), // held, coming
      app("a3", "accept", "cannot"), // given back
      app("i1", "invitation", "accepted"), // held, coming
      app("i2", "invitation"), // not answered: not held
      app("i3", "invitation", "declined"),
      app("n1", "not-this-time"),
      app("s1", "suggest"),
      app("x1", null),
      app("o1", "accept", "coming", INTAKE_TWO), // another intake's
    ];
    assert.deepEqual(placesLib.countPlaces(12, apps, where), { places: 12, held: 3, coming: 2 });
    assert.deepEqual(placesLib.countPlaces(null, apps, where), { places: null, held: 3, coming: 2 });
    assert.deepEqual(placesLib.countPlaces(12, apps, { ...where, exceptUid: "a2" }), { places: 12, held: 2, coming: 1 });
  });

  test("past the number set is the two numbers; at it, with nothing added, or with no number set, nothing", () => {
    assert.deepEqual(placesLib.overPlaces({ places: 12, held: 12 }, 1), { offers: 13, places: 12 });
    assert.deepEqual(placesLib.overPlaces({ places: 12, held: 9 }, 7), { offers: 16, places: 12 });
    assert.equal(placesLib.overPlaces({ places: 12, held: 11 }, 1), null);
    assert.equal(placesLib.overPlaces({ places: 12, held: 15 }, 0), null);
    assert.equal(placesLib.overPlaces({ places: null, held: 300 }, 1), null);
    assert.deepEqual(placesLib.overPlaces({ places: 0, held: 0 }, 1), { offers: 1, places: 0 });
  });

  test("the question and its yes, in words, singular and plural", () => {
    assert.equal(modelLib.overPlacesQuestion({ offers: 13, places: 12 }), "That’s 13 offers for 12 places. Send anyway?");
    assert.equal(modelLib.overPlacesQuestion({ offers: 2, places: 1 }), "That’s 2 offers for 1 place. Send anyway?");
    assert.equal(modelLib.overPlacesQuestion({ offers: 1, places: 0 }), "That’s 1 offer for 0 places. Send anyway?");
    assert.equal(modelLib.sendAnywayLabel({ name: "Bea Lindqvist" }), "Send anyway and email Bea Lindqvist");
    assert.equal(modelLib.sendAnywayLabel({ count: 7 }), "Send anyway and email 7 people");
    assert.equal(modelLib.sendAnywayLabel({ count: 1 }), "Send anyway and email 1 person");
  });

  test("the server function reads one intake: a second place, a place given back and a reversal, as stored", async () => {
    reset(
      seed({
        places: 3,
        over: {
          [appPath("bea")]: sentApp("bea", INTAKE, { result: result("accept"), reply: said("coming") }),
          [appPath("ines")]: sentApp("ines", INTAKE, { result: result("accept"), reply: said("cannot") }),
          [appPath("cora")]: sentApp("cora", INTAKE, { result: result("accept") }),
          // Cora holds a place on the other course too, so hers here is a second place: it counts here like any other.
          [appPath("cora", INTAKE_TWO)]: sentApp("cora", INTAKE_TWO, { result: result("accept") }),
          // A reversal cleared Dina's result.
          [appPath("dina")]: sentApp("dina", INTAKE, { result: null }),
        },
      }),
    );
    assert.deepEqual(await placesLib.readIntakePlaces(world.db, TERM, INTAKE), { places: 3, held: 2, coming: 1 });
    assert.deepEqual(await placesLib.readIntakePlaces(world.db, TERM, INTAKE_TWO), { places: 24, held: 1, coming: 0 });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.places`]: null });
    assert.equal((await placesLib.readIntakePlaces(world.db, TERM, INTAKE)).places, null);
    assert.equal(await placesLib.readIntakePlaces(world.db, TERM, "not-an-intake"), null);
  });

  test("the read a send holds is only the applications that can hold a place, so an application still being written never waits on it", async () => {
    reset(
      seed({
        over: {
          [appPath("bea")]: sentApp("bea", INTAKE, { result: result("accept"), reply: said("cannot") }),
          [appPath("ines")]: sentApp("ines", INTAKE, { result: result("not-this-time") }),
          [appPath("cora")]: { ...sentApp("cora", INTAKE), stage: "started", sentAt: null },
          [appPath("dina", INTAKE)]: sentApp("dina", INTAKE, { result: result("invitation") }),
        },
      }),
    );
    const read = await placesLib.readPlaceHolders(world.db, TERM, INTAKE);
    assert.deepEqual(read.map((app) => app.uid).sort(), ["bea", "dina"]);
  });
});

// ---------------------------------------------------------------------------
// 4. The question past the places
// ---------------------------------------------------------------------------

describe("4. a send past the places asks first, whoever sends it", () => {
  for (const sender of ["tess", "zach"]) {
    test(`one send (${sender === "tess" ? "the lead" : "an admin"}): asked, nothing written or emailed, then sent on the yes`, async () => {
      reset(seed({ places: 1 }));
      await decide("tess", "bea");
      await decide("tess", "ines");
      assert.equal((await send(sender, "bea")).ok, true, "the first place fits");
      const mail = world.mail.length;
      const asked = await send(sender, "ines");
      assert.deepEqual([asked.ok, asked.status, asked.error, asked.overPlaces], [false, 409, "That’s 2 offers for 1 place. Send anyway?", { offers: 2, places: 1 }]);
      assert.equal(world.db.read(appPath("ines")).result, undefined);
      assert.equal(world.db.read(rowPath("ines")), undefined);
      assert.equal(world.mail.length, mail);
      const yes = await send(sender, "ines", { confirmOverPlaces: true });
      assert.equal(yes.ok, true, JSON.stringify(yes));
      assert.equal(world.db.read(rowPath("ines")).status, "accepted");
    });

    test(`"Send n now" (${sender === "tess" ? "the lead" : "an admin"}): asked before anything goes, with the two numbers, then all sent on the yes`, async () => {
      reset(seed({ places: 1 }));
      for (const uid of ["bea", "ines"]) await decide("tess", uid);
      await decide("tess", "cora", notThis);
      const asked = await sendAll(sender, ["bea", "ines", "cora"]);
      assert.deepEqual([asked.ok, asked.status, asked.error, asked.overPlaces], [false, 409, "That’s 2 offers for 1 place. Send anyway?", { offers: 2, places: 1 }]);
      for (const uid of ["bea", "ines", "cora"]) assert.equal(world.db.read(appPath(uid)).result, undefined, uid);
      assert.equal(world.mail.length, 0);
      const yes = await sendAll(sender, ["bea", "ines", "cora"], true);
      assert.equal(yes.ok, true, JSON.stringify(yes));
      assert.equal(yes.value.sent, 3);
      assert.equal(world.db.read(rowPath("ines")).status, "accepted");
    });
  }

  test("through the routes: a 409 carrying the question and the numbers, then the yes", async () => {
    reset(seed({ places: 0 }));
    await decide("tess", "bea");
    await decide("tess", "ines");
    const P = { roundId: TERM, programmeId: INTAKE };
    const one = await call("tess", sendRoute.POST, P, { body: { uid: "bea" } });
    assert.deepEqual([one.status, one.body.error, one.body.overPlaces], [409, "That’s 1 offer for 0 places. Send anyway?", { offers: 1, places: 0 }]);
    assert.equal((await call("tess", sendRoute.POST, P, { body: { uid: "bea", confirmOverPlaces: "yes" } })).status, 400, "only a strict yes");
    assert.equal((await call("tess", sendRoute.POST, P, { body: { uid: "bea", confirmOverPlaces: true } })).status, 200);
    const all = await call("zach", sendAllRoute.POST, P, { body: { uids: ["ines"] } });
    assert.deepEqual([all.status, all.body.overPlaces], [409, { offers: 2, places: 0 }]);
    const yes = await call("zach", sendAllRoute.POST, P, { body: { uids: ["ines"], confirmOverPlaces: true } });
    assert.deepEqual([yes.status, yes.body.sent], [200, 1]);
  });

  test("a place given back frees one; a send that is not an acceptance is never asked; no number set, never asked", async () => {
    reset(seed({ places: 1 }));
    await decide("tess", "bea");
    await decide("tess", "ines");
    await decide("tess", "cora", notThis);
    assert.equal((await send("tess", "bea")).ok, true);
    assert.equal((await send("tess", "cora")).ok, true, "a Not this time is never asked");
    assert.equal((await send("tess", "ines")).status, 409);
    await replyLib.recordIntakeReply(world.db, { uid: "bea", email: CAST.bea.email, role: CAST.bea.role, displayName: CAST.bea.displayName }, TERM, INTAKE, "cannot", "", t(7));
    assert.equal((await send("tess", "ines")).ok, true, "Bea's place went back, so Ines's fits");

    reset(seed({ places: null }));
    for (const uid of ["bea", "ines", "cora", "dina"]) await decide("tess", uid);
    const done = await sendAll("tess", ["bea", "ines", "cora", "dina"]);
    assert.deepEqual([done.ok, done.value.sent], [true, 4]);
  });

  test("a second place counts and is asked about too, and then goes as a second place on the admin's yes", async () => {
    reset(seed({ places: 0, over: { [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO, { result: result("accept") }) } }));
    await decide("tess", "bea");
    const asked = await send("zach", "bea", { message: "Hello Bea, a second place." });
    assert.deepEqual([asked.status, asked.overPlaces], [409, { offers: 1, places: 0 }]);
    const yes = await send("zach", "bea", { message: "Hello Bea, a second place.", confirmOverPlaces: true });
    assert.equal(yes.ok, true, JSON.stringify(yes));
    assert.equal(yes.value.kind, "second-place");
  });
});

// ---------------------------------------------------------------------------
// 5. Two sends racing for the last place
// ---------------------------------------------------------------------------

describe("5. two sends racing for the last place", () => {
  test("a place that comes to be held while a send's transaction is open makes that send read again, and it is asked", async () => {
    // Bea gave her place back, so it is free. Between Ines's send reading the count and committing, Bea's place is
    // sent to her again from elsewhere (a reversal and a new acceptance): Ines's send has to read again, and is asked.
    reset(seed({ places: 1, over: { [appPath("bea")]: sentApp("bea", INTAKE, { result: result("accept"), reply: said("cannot") }) } }));
    await decide("tess", "ines");
    world.db.beforeCommit = () => world.db.poke(appPath("bea"), { result: result("accept"), reply: null });
    const asked = await send("tess", "ines");
    assert.deepEqual([asked.status, asked.overPlaces], [409, { offers: 2, places: 1 }]);
    assert.equal(world.db.read(appPath("ines")).result, undefined);
    assert.equal(world.db.read(rowPath("ines")), undefined);
  });
});

// ---------------------------------------------------------------------------
// 6. A batch that somebody else's send stops part-way
// ---------------------------------------------------------------------------

describe("6. a \"Send n now\" stopped part-way says what went and asks again for the rest", () => {
  test("what fitted is sent, the one past the places is left ready to send, and the receipt carries the question with the numbers as they stand", async () => {
    reset(seed({ places: 3 }));
    for (const uid of ["bea", "ines", "cora"]) await decide("tess", uid);
    // While the press runs, Dina's place lands from elsewhere: it fitted when the press began, and no longer does.
    world.db.beforeCommit = () => world.db.poke(appPath("dina"), { result: result("accept") });
    const done = await sendAll("tess", ["bea", "ines", "cora"]);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.deepEqual([done.value.sent, done.value.skipped, done.value.pastPlaces, done.value.pastPlacesUids, done.value.overPlaces], [2, 0, 1, ["cora"], { offers: 4, places: 3 }]);
    assert.equal(done.value.firstRefusal, null, "the places are not given as a refusal");
    assert.equal(world.db.read(appPath("cora")).result, undefined);
    const ready = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.ready.map((row) => row.uid);
    assert.deepEqual(ready, ["cora"], "the one left is still ready to send");
    const yes = await sendAll("tess", ["cora"], true);
    assert.deepEqual([yes.ok, yes.value.sent], [true, 1]);
  });

  test("the rows stopped for the places are named, and a row of the same press left for another reason is not one of them", async () => {
    // Three places, and Eli's application is sent and not yet decided.
    reset(seed({ places: 3, over: { [appPath("eli")]: sentApp("eli") } }));
    for (const uid of ["bea", "cora", "dina"]) await decide("tess", uid);
    // While Bea's send is open, two places land from elsewhere (Ines's and Eli's): Cora no longer fits.
    world.db.beforeCommit = () => {
      world.db.poke(appPath("ines"), { result: result("accept") });
      world.db.poke(appPath("eli"), { result: result("accept") });
    };
    // The press runs out of time before Dina's row: Dina is left for that reason, not for the places.
    let calls = 0;
    const clock = () => (++calls <= 3 ? 0 : 10 * 60 * 1000);
    const done = await sendAllLib.sendAllReady(world.db, as("tess"), TERM, INTAKE, ["bea", "cora", "dina"], t(6), clock);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.deepEqual([done.value.sent, done.value.left, done.value.pastPlaces, done.value.pastPlacesUids], [1, 1, 1, ["cora"]]);
    // The question is about Cora alone: 3 held and her one place make 4 for 3.
    assert.deepEqual(done.value.overPlaces, { offers: 4, places: 3 });
    const ready = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.ready.map((row) => row.uid).sort();
    assert.deepEqual(ready, ["cora", "dina"], "both are still ready to send; only one of them is asked about");
  });
});

// ---------------------------------------------------------------------------
// 7. The older catalogue leaves an intake's run to the intake
// ---------------------------------------------------------------------------

describe("7. the older catalogue never draws a run an intake names", () => {
  const ALL = ["draft", "applications-open", "applications-closed", "running", "completed", "cancelled"];
  const featured = async (courseId) => (await catalogue.listPublishedCourses()).find((entry) => entry.course.id === courseId)?.featuredRun ?? null;

  test("an intake's run, in every status, is never the card's run", async () => {
    for (const status of ALL) {
      reset(applySeed());
      world.db.poke(runPath(RUN_TWO), { status });
      assert.equal(await featured(COURSE_TWO), null, status);
    }
  });

  test("the same run named by no intake is ranked as before; a combined form's run and a run nobody names are listed as before", async () => {
    reset(applySeed());
    world.db.poke(runPath(RUN_TWO), { status: "applications-open" });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.runId`]: null });
    const two = await featured(COURSE_TWO);
    assert.deepEqual([two?.run.id, two?.window.state], [RUN_TWO, "open"]);
    // Autumn's AGI programme names RUN.agi; the pre-course's run is named by nothing.
    world.db.poke(runPath(), { status: "applications-open" });
    assert.equal((await featured(COURSE.agi))?.run.id, RUN.agi);
    assert.equal((await featured(COURSE.other))?.run.id, RUN.other);
  });

  test("the check reads the per-course terms once for every run, and fails closed", async () => {
    reset(applySeed());
    const named = await publicLib.runsNamedByAnIntake(world.db, [RUN.agiSpring, RUN_TWO, RUN.agi, RUN.other]);
    assert.deepEqual([...named].sort(), [RUN.agiSpring, RUN_TWO].sort());
    const broken = { collection: () => ({ where: () => ({ get: async () => { throw new Error("down"); } }) }) };
    assert.deepEqual([...(await publicLib.runsNamedByAnIntake(broken, [RUN.agi]))], [RUN.agi]);
    assert.deepEqual([...(await publicLib.runsNamedByAnIntake(broken, []))], []);
  });
});
