/**
 * DECIDING AND SENDING ON AN INTAKE: THE WRITERS (run via `npm test`).
 *
 * `src/lib/applications/intakes/decide/` run for real against a small
 * in-memory Firestore holding Spring 2027's AGI Strategy intake with sent
 * applications. Every email door records what it is handed and sends nothing.
 * Held here:
 *
 * 1. A decider decides one application, puts another on hold, declines a
 *    third, and nothing is emailed by any of it.
 * 2. A decision changes and clears until it is sent, and not after.
 * 3. A decision can be made by the intake's lead and an admin, and by nobody
 *    else, and never about the decider's own application.
 * 4. A send writes the decision and the person's `result` together, hands an
 *    accepted person onto the run, and emails once, behind a claimed marker.
 * 5. A send of a kind whose test is not current is refused; after the tests,
 *    the send emails each person once with `result` exactly what was decided.
 * 6. On hold and decline email nobody, counted over every send.
 * 7. A second place is an admin's send, with the admin's own message.
 * 8. An interview, sent at once from its own dialog with a day, a time and a
 *    place, "Met", and a final outcome through a second send. An interview
 *    is never chosen and left waiting the older way.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeDecide");
const { world, reset, lib, call, formRoute } = made;

const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const reverseLib = await lib("applications", "intakes", "decide", "reverse.ts");
const inviteLib = await lib("applications", "intakes", "decide", "invite.ts");
const interviewLib = await lib("applications", "intakes", "decide", "interview.ts");
const readLib = await lib("applications", "intakes", "decide", "read.ts");
const resendLib = await lib("applications", "intakes", "decide", "resend.ts");
const sendAllLib = await lib("applications", "intakes", "decide", "sendAll.ts");
const wordsLib = await lib("applications", "intakes", "decide", "words.ts");
const stageLib = await lib("applications", "intakes", "review", "stage.ts");
const listRoute = await formRoute("programmes", "[programmeId]", "review");

for (const [uid, role, name] of [
  ["cora", "member", "Cora Hale"],
  ["dina", "member", "Dina Ward"],
  ["eli", "member", "Eli Moss"],
]) CAST[uid] = session(uid, role, false, name);

const decisionPath = (uid, intakeId = INTAKE) => `intakeDecisions/${TERM}__${intakeId}__${uid}`;
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss" };
const INTAKE_RUN = RUN.agiSpring;
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } },
  sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});

/** Every kind tested to somebody's own address, as the wording stands. */
function testedSettings(intakeId = INTAKE, kinds = ["accept", "lets-talk", "interview", "another-course", "invitation", "waiting-list", "not-this-time", "reversal", "second-place"]) {
  const emailTests = {};
  for (const kind of kinds) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

function seed({ tested = true, apps = ["bea", "ines", "cora", "dina", "eli"], over = {} } = {}) {
  const base = applySeed();
  for (const uid of apps) base[appPath(uid)] = sentApp(uid);
  if (tested) base[settingsPath(INTAKE)] = testedSettings(INTAKE);
  for (const uid of ["cora", "dina", "eli"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  // The intake's run is running, as it is once a term is under way: a lead's send may hand people onto it.
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  return { ...base, ...over };
}

const as = (uid) => CAST[uid];
const decide = (actor, uid, change, intakeId = INTAKE) => storeLib.changeDecision(world.db, as(actor), TERM, intakeId, uid, change, t(5));
const send = (actor, uid, message = "") => sendLib.sendDecision(world.db, as(actor), TERM, INTAKE, uid, { message }, t(6));
const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const talk = { kind: "decide", outcome: "interview", message: "Come and talk to us.", bookingLink: "https://cal.example.org/slot", suggestedIntakeId: null };
const waitList = { kind: "decide", outcome: "waiting-list", message: "We will know more next week.", suggestedIntakeId: null };
/** An interview a week after the decisions, in person: sent at once from its dialog. */
const meet = (uid, over = {}) => ({ uid, message: "Come and talk to us.", meeting: { at: t(12), mode: "in-person", place: "A room on campus", link: "" }, ...over });
const invite = (actor, uid, over = {}) => interviewLib.inviteToInterview(world.db, as(actor), TERM, INTAKE, meet(uid, over), t(6));
const suggest = { kind: "decide", outcome: "suggest", message: "It is closer to your interests.", bookingLink: "", suggestedIntakeId: INTAKE_TWO };
const notThis = { kind: "decide", outcome: "not-this-time", message: "", bookingLink: "", suggestedIntakeId: null };
const decline = { kind: "decide", outcome: "decline", message: "", bookingLink: "", suggestedIntakeId: null };

async function deliver(actor, uid, sent) {
  return (await sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, uid, sent.value)).emailed;
}

describe("deciding", () => {
  test("a lead and an admin decide, and nothing is emailed or written to the applicant", async () => {
    reset(seed());
    const before = structuredClone(world.db.read(appPath("bea")));
    assert.equal((await decide("tess", "bea", accept)).ok, true);
    assert.equal((await decide("zach", "ines", waitList)).ok, true);
    assert.equal((await decide("tess", "cora", suggest)).ok, true);
    assert.equal((await decide("tess", "dina", notThis)).ok, true);
    assert.equal((await decide("tess", "eli", decline)).ok, true);
    assert.equal(world.mail.length, 0);
    assert.deepEqual(world.db.read(appPath("bea")), before);
    const row = world.db.read(decisionPath("ines"));
    assert.equal(row.outcome, "waiting-list");
    assert.equal(row.message, "We will know more next week.", "the decider's own words to the person are kept");
    assert.equal(row.decidedByUid, "zach");
    assert.equal(row.sentAt, null);
    assert.deepEqual(world.db.read(decisionPath("cora")).suggestedIntake, { termId: TERM, intakeId: INTAKE_TWO });
  });

  test("hold stores a reason and a day, clears any outcome, and emails nobody", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    const held = await decide("tess", "bea", { kind: "hold", reason: "Waiting for a reference", lookAgainOn: "2027-02-01" });
    assert.equal(held.ok, true);
    const row = world.db.read(decisionPath("bea"));
    assert.equal(row.outcome, null);
    assert.deepEqual(row.hold, { reason: "Waiting for a reference", lookAgainOn: "2027-02-01" });
    assert.equal(world.mail.length, 0);
    // Deciding again takes it off hold.
    await decide("tess", "bea", notThis);
    assert.equal(world.db.read(decisionPath("bea")).hold, null);
  });

  test("a decision is changed and cleared until it is sent", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    assert.equal((await decide("tess", "bea", notThis)).ok, true);
    assert.equal(world.db.read(decisionPath("bea")).outcome, "not-this-time");
    assert.equal((await decide("tess", "bea", { kind: "clear" })).ok, true);
    assert.equal(world.db.read(decisionPath("bea")).outcome, null);
    await decide("tess", "bea", accept);
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    for (const change of [notThis, accept, { kind: "clear" }, { kind: "hold", reason: "x", lookAgainOn: null }]) {
      const refused = await decide("tess", "bea", change);
      assert.equal(refused.ok, false);
      assert.equal(refused.status, 409);
    }
  });

  test("suggesting a course that is not on the term, or is this one, is refused", async () => {
    reset(seed());
    assert.equal((await decide("tess", "bea", { ...suggest, suggestedIntakeId: "nothing-here" })).ok, false);
    assert.equal((await decide("tess", "bea", { ...suggest, suggestedIntakeId: INTAKE })).ok, false);
    assert.equal(world.db.read(decisionPath("bea")), undefined);
  });

  test("only a decider of this intake decides, and never their own application", async () => {
    reset(seed({ apps: ["bea", "ines", "cora", "dina", "eli"], over: { [appPath("tess")]: sentApp("tess") } }));
    for (const who of ["lloyd", "nadia", "yusuf", "nobody", "bea"]) {
      const answer = await decide(who, "ines", accept);
      assert.deepEqual([answer.ok, answer.status, answer.error], [false, 404, "Not found"], who);
    }
    // The lead of this intake and an admin, on their own application.
    assert.equal((await decide("tess", "tess", accept)).status, 404);
    assert.equal(world.db.read(decisionPath("ines")), undefined);
  });

  test("an application that was not sent cannot be decided", async () => {
    reset(seed({ over: { [appPath("bea")]: sentApp("bea", INTAKE, { stage: "started", sentAt: null }) } }));
    assert.equal((await decide("tess", "bea", accept)).status, 409);
  });
});

describe("sending", () => {
  test("a send writes the decision and the result together, hands an accepted person onto the run, and emails once", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    const app = world.db.read(appPath("bea"));
    assert.equal(app.result.outcome, "accept");
    assert.equal(app.result.sentAt instanceof Date, true);
    const row = world.db.read(decisionPath("bea"));
    assert.equal(row.sentByUid, "tess");
    assert.deepEqual(row.sent.map((each) => each.outcome), ["accept"]);
    assert.equal(sent.value.handedOver, true);
    const row2 = world.db.read(`courseApplications/${INTAKE_RUN}__bea`);
    assert.equal(row2.status, "accepted");
    assert.deepEqual(row2.fromForm, { roundId: TERM, programmeId: INTAKE });
    assert.equal(world.mail.length, 0, "nothing is emailed until the delivery");
    assert.equal(await deliver("tess", "bea", sent), true);
    assert.equal(await deliver("tess", "bea", sent), false, "a second delivery finds the marker done");
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, "bea@example.com");
    // A second send of the same decision is refused.
    assert.equal((await send("tess", "bea")).status, 409);
  });

  test("a kind whose test is not current is refused, and a stale one is too", async () => {
    reset(seed({ tested: false }));
    await decide("tess", "bea", accept);
    const refused = await send("tess", "bea");
    assert.equal(refused.ok, false);
    assert.match(refused.error, /Send yourself the Accepted test first/);
    assert.equal(world.db.read(appPath("bea")).result, undefined);
    // A test recorded against other words is stale.
    const stale = testedSettings();
    stale.emailTests.accept.wording = "an older wording";
    reset(seed({ over: { [settingsPath(INTAKE)]: stale } }));
    await decide("tess", "bea", accept);
    assert.equal((await send("tess", "bea")).status, 409);
  });

  test("each person is emailed once, with their own result, and hold and decline email nobody", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await decide("tess", "ines", waitList);
    await decide("tess", "cora", suggest);
    await decide("tess", "dina", notThis);
    await decide("tess", "eli", decline);
    const people = ["bea", "ines", "cora", "dina", "eli"];
    for (const uid of people) {
      const sent = await send("tess", uid);
      assert.equal(sent.ok, true, `${uid}: ${JSON.stringify(sent)}`);
      await deliver("tess", uid, sent);
    }
    assert.deepEqual(world.mail.map((m) => m.to).sort(), ["bea@example.com", "cora@example.com", "dina@example.com", "ines@example.com"]);
    const results = Object.fromEntries(people.map((uid) => [uid, world.db.read(appPath(uid)).result]));
    assert.deepEqual(Object.fromEntries(Object.entries(results).map(([uid, r]) => [uid, r.outcome])), {
      bea: "accept", ines: "waiting-list", cora: "suggest", dina: "not-this-time", eli: "decline",
    });
    assert.equal(results.ines.message, "We will know more next week.");
    assert.equal(results.ines.bookingLink, null);
    assert.deepEqual(results.cora.suggestedIntake, { termId: TERM, intakeId: INTAKE_TWO });
    assert.equal(results.eli.message, "");
  });

  test("a hold, an undecided application and a lead of another intake send nothing", async () => {
    reset(seed());
    await decide("tess", "bea", { kind: "hold", reason: "later", lookAgainOn: null });
    assert.equal((await send("tess", "bea")).status, 409);
    assert.equal((await send("tess", "ines")).status, 409);
    await decide("tess", "ines", accept);
    assert.equal((await send("nadia", "ines")).status, 404);
    assert.equal((await send("lloyd", "ines")).status, 404);
    assert.equal(world.mail.length, 0);
    assert.equal(world.db.read(appPath("ines")).result, undefined);
  });
});

describe("a second place", () => {
  const holder = { ...sentApp("bea", INTAKE_TWO), result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } };

  test("a lead cannot send one, and an admin can only with a message", async () => {
    reset(seed({ over: { [appPath("bea", INTAKE_TWO)]: holder } }));
    await decide("tess", "bea", accept);
    const byLead = await send("tess", "bea");
    assert.equal(byLead.status, 403);
    assert.match(byLead.error, /second place/);
    const bare = await send("zach", "bea", "   ");
    assert.equal(bare.status, 400);
    assert.equal(world.db.read(appPath("bea")).result, undefined);
    const sent = await send("zach", "bea", "A second place, with our thanks.");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.secondPlace, true);
    assert.equal(sent.value.kind, "second-place");
    assert.equal(world.db.read(appPath("bea")).result.message, "A second place, with our thanks.");
    await deliver("zach", "bea", sent);
    assert.equal(world.mail.length, 1);
  });

  test("a second place needs its own kind's test", async () => {
    const settings = testedSettings(INTAKE, ["accept"]);
    reset(seed({ over: { [appPath("bea", INTAKE_TWO)]: holder, [settingsPath(INTAKE)]: settings } }));
    await decide("zach", "bea", accept);
    const refused = await send("zach", "bea", "Hello");
    assert.equal(refused.status, 409);
    assert.match(refused.error, /Second place test/);
  });
});

describe("an interview", () => {
  test("it is sent at once from its dialog as the first send; Met opens a final outcome, sent as a second entry", async () => {
    reset(seed());
    // The older way, chosen and left waiting with a booking link, is refused at the writer as well as at the door.
    assert.deepEqual([(await decide("tess", "ines", talk)).status, world.db.read(decisionPath("ines"))], [400, undefined]);
    const first = await invite("tess", "ines");
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.value.kind, "interview");
    assert.equal(world.db.read(decisionPath("ines")).interview.invitedAt instanceof Date, true);
    // A final outcome before they have met is refused; nothing else can change.
    assert.equal((await decide("tess", "ines", accept)).status, 409);
    assert.equal((await decide("tess", "ines", { kind: "hold", reason: "x", lookAgainOn: null })).status, 409);
    assert.equal((await send("tess", "ines")).status, 409, "nothing new is waiting");
    assert.equal((await decide("tess", "ines", { kind: "met", notes: "A good talk." })).ok, true);
    assert.equal((await decide("tess", "ines", accept)).ok, true);
    const second = await send("tess", "ines");
    assert.equal(second.ok, true, JSON.stringify(second));
    assert.deepEqual(world.db.read(decisionPath("ines")).sent.map((each) => each.outcome), ["interview", "accept"]);
    assert.equal(world.db.read(appPath("ines")).result.outcome, "accept");
    // Each send has its own marker, so both are delivered.
    await deliver("tess", "ines", first);
    await deliver("tess", "ines", second);
    assert.equal(world.mail.length, 2);
  });
});

describe("a reversal", () => {
  const reverse = (actor, uid, input) => reverseLib.reverseDecision(world.db, as(actor), TERM, INTAKE, uid, input, t(8));
  const GOOD = { reason: "We told them the wrong thing", message: "Hello Bea, we got that wrong." };

  async function accepted() {
    reset(seed());
    await decide("tess", "bea", accept);
    const sent = await send("tess", "bea");
    await deliver("tess", "bea", sent);
    world.mail.length = 0;
    return sent;
  }

  test("only an admin reverses, and a blank reason or message is refused", async () => {
    await accepted();
    for (const who of ["tess", "lloyd", "nadia", "bea"]) assert.equal((await reverse(who, "bea", GOOD)).status, 404, who);
    assert.equal((await reverse("zach", "bea", { ...GOOD, message: "  " })).status, 400);
    assert.equal((await reverse("zach", "bea", { ...GOOD, reason: "" })).status, 400);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
    assert.equal(world.mail.length, 0, "nothing sends by itself");
  });

  test("a reversal clears the result, gives the place back, returns the decision to the list and emails the admin's message once", async () => {
    await accepted();
    const row = `courseApplications/${INTAKE_RUN}__bea`;
    assert.ok(world.db.read(row));
    const done = await reverse("zach", "bea", GOOD);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(world.db.read(appPath("bea")).result, null);
    assert.equal(world.db.read(row), undefined, "the place on the run is given back");
    const decision = world.db.read(decisionPath("bea"));
    assert.deepEqual([decision.outcome, decision.sentAt, decision.sent], [null, null, []]);
    assert.deepEqual([decision.reversals.length, decision.reversals[0].byUid, decision.reversals[0].reason, decision.reversals[0].was], [1, "zach", GOOD.reason, "accept"]);
    assert.equal(await deliver("zach", "bea", done), true);
    assert.equal(await deliver("zach", "bea", done), false);
    assert.equal(world.mail.length, 1);
    assert.match(JSON.stringify(world.mail[0]), /got that wrong/);
    // A new decision goes through Ready to send as any other, and its email is not swallowed by the old marker.
    assert.equal((await decide("tess", "bea", notThis)).ok, true);
    const again = await send("tess", "bea");
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(await deliver("tess", "bea", again), true);
    assert.equal(world.mail.length, 2);
  });

  test("a reversal needs the reversal email tested, and refuses a person already in a group", async () => {
    reset(seed({ over: { [settingsPath(INTAKE)]: testedSettings(INTAKE, ["accept"]) } }));
    await decide("tess", "bea", accept);
    await send("tess", "bea");
    assert.match((await reverse("zach", "bea", GOOD)).error, /Reversal test first/);
    reset(seed({ over: { [`courseEnrolments/${INTAKE_RUN}__bea`]: { runId: INTAKE_RUN, uid: "bea", role: "learner", status: "active" } } }));
    await decide("tess", "bea", accept);
    await send("tess", "bea");
    const refused = await reverse("zach", "bea", GOOD);
    assert.equal(refused.status, 409);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
  });

  test("nothing sent means nothing to reverse", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    assert.equal((await reverse("zach", "bea", GOOD)).status, 409);
  });
});

describe("an invitation", () => {
  const invite = (actor, uid, intakeId = INTAKE) => inviteLib.inviteToIntake(world.db, as(actor), TERM, intakeId, uid, t(9));
  const invitationSeed = (over = {}) => {
    const base = applySeed({ intake: { joinMode: "invitation" } });
    base[settingsPath(INTAKE)] = testedSettings(INTAKE);
    return { ...base, ...over };
  };

  test("a decider creates the person's own record with an invitation on it, and it is emailed once", async () => {
    reset(invitationSeed());
    const done = await invite("tess", "bea");
    assert.equal(done.ok, true, JSON.stringify(done));
    const record = world.db.read(appPath("bea"));
    assert.deepEqual([record.via, record.result.outcome, record.invitedByUid, record.reply], ["invitation", "invitation", "tess", null]);
    assert.equal((await sendLib.deliverSentDecision(world.db, as("tess"), TERM, INTAKE, "bea", done.value)).emailed, true);
    assert.equal((await sendLib.deliverSentDecision(world.db, as("tess"), TERM, INTAKE, "bea", done.value)).emailed, false);
    assert.equal(world.mail.length, 1);
    assert.equal((await invite("tess", "bea")).status, 409, "once");
  });

  test("not by anybody else, not to a form-taking intake, not untested, not to the wrong sort of account", async () => {
    reset(invitationSeed());
    for (const who of ["lloyd", "nadia", "yusuf", "nobody", "bea"]) assert.equal((await invite(who, "ines")).status, 404, who);
    assert.equal((await invite("tess", "tess")).status, 404);
    assert.equal((await invite("tess", "wen")).status, 409, "a pending account");
    reset(invitationSeed({ [settingsPath(INTAKE)]: testedSettings(INTAKE, ["accept"]) }));
    assert.match((await invite("tess", "bea")).error, /Invitation test first/);
    reset(seed());
    assert.equal((await invite("tess", "bea")).status, 409);
    assert.equal(world.mail.length, 0);
  });
});


describe("an offer never starts a run, and any decider sends one", () => {
  const draftRun = () => ({ [`courseRuns/${RUN.agiSpring}`]: runDoc({ label: "Spring 2027", status: "draft", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT }) });

  test("a lead's first acceptance to a draft run is sent, and moves the run on to Applications open, never Running", async () => {
    reset(seed({ over: draftRun() }));
    await decide("tess", "bea", accept);
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(world.db.read(`courseRuns/${RUN.agiSpring}`).status, "applications-open");
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
    assert.equal(world.db.read(`courseApplications/${INTAKE_RUN}__bea`).status, "accepted");
    assert.equal(world.db.read(`courseRuns/${RUN.agiSpring}`).applicationCounts.accepted, 1);
  });

  test("an admin's is the same: the run moves on to Applications open with the person handed over, and no further", async () => {
    reset(seed({ over: draftRun() }));
    await decide("tess", "bea", accept);
    const sent = await send("zach", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(world.db.read(`courseRuns/${RUN.agiSpring}`).status, "applications-open");
    assert.equal(world.db.read(`courseApplications/${INTAKE_RUN}__bea`).status, "accepted");
    assert.equal(world.db.read(`courseRuns/${RUN.agiSpring}`).applicationCounts.accepted, 1);
  });

  test("Ready to send says nothing about starting a run, to an admin or a lead", async () => {
    reset(seed({ over: draftRun() }));
    await decide("tess", "bea", accept);
    for (const who of ["zach", "tess"]) {
      const row = (await readLib.readReadyToSend(world.db, as(who), TERM, INTAKE)).value.ready[0];
      assert.equal("startsRun" in row, false, who);
    }
  });

  test("a person who already has a record on the run that is not an accepted place is refused", async () => {
    reset(seed({ over: { [`courseApplications/${INTAKE_RUN}__bea`]: { runId: INTAKE_RUN, uid: "bea", status: "pending" } } }));
    await decide("tess", "bea", accept);
    const refused = await send("tess", "bea");
    assert.equal(refused.status, 409);
    assert.match(refused.error, /not an accepted place/);
    assert.equal(world.db.read(appPath("bea")).result, undefined);
  });
});

describe("an email that did not go is never reported as sent", () => {
  test("a suppressed address, then a refusing mail service: told why, the claim let go, and listed to be sent again", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    const sent = await send("tess", "bea");
    world.mailFate = () => "suppressed";
    const first = await sendLib.deliverSentDecision(world.db, as("tess"), TERM, INTAKE, "bea", sent.value);
    assert.deepEqual([first.emailed, first.why], [false, "that address is suppressed"]);
    assert.equal(world.db.read(decisionPath("bea")).emails["s0_0"].doneAt, undefined);
    const listed = await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE);
    assert.deepEqual(listed.value.emailNotSent.map((row) => [row.uid, row.kindLabel]), [["bea", "Accepted"]]);
    world.mailFate = () => "fail";
    const second = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.deepEqual([second.value.emailed, second.value.why], [false, "the mail service refused it"]);
    // The same press, once the mail goes, sends it, once, through the same claim.
    world.mailFate = null;
    const third = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.equal(third.value.emailed, true);
    assert.equal((await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea")).status, 409, "it went: nothing to send again");
    assert.equal(world.mail.filter((m) => m.to === "bea@example.com").length >= 1, true);
    assert.deepEqual((await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent, []);
  });

  test("only a decider of the intake sends it again, and an email that went is not sent twice", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    const sent = await send("tess", "bea");
    await deliver("tess", "bea", sent);
    world.mail.length = 0;
    for (const who of ["lloyd", "nadia", "yusuf", "nobody", "bea"]) assert.equal((await resendLib.resendDecisionEmail(world.db, as(who), TERM, INTAKE, "bea")).status, 404, who);
    assert.equal((await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea")).status, 409);
    assert.equal(world.mail.length, 0);
  });
});

describe("a reversal gives a place back once, clears the reply, and says nothing to a declined person", () => {
  const GOOD = { reason: "Wrong person", message: "We got that wrong." };
  const reverse = (actor, uid, input) => reverseLib.reverseDecision(world.db, as(actor), TERM, INTAKE, uid, input, t(8));

  test("a row the person was taken off the run with is not taken down twice", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await deliver("tess", "bea", await send("tess", "bea"));
    const rowPath = `courseApplications/${INTAKE_RUN}__bea`;
    await world.db.collection("courseApplications").doc(`${INTAKE_RUN}__bea`).update({ status: "withdrawn" });
    const before = JSON.stringify(world.db.read(`courseRuns/${RUN.agiSpring}`).applicationCounts);
    const done = await reverse("zach", "bea", GOOD);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.placeGivenBack, false);
    assert.equal(world.db.read(rowPath).status, "withdrawn", "left as it was");
    assert.equal(JSON.stringify(world.db.read(`courseRuns/${RUN.agiSpring}`).applicationCounts), before, "no count moved");
  });

  test("a place that is still an accepted place comes down with its count, once", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await send("tess", "bea");
    const done = await reverse("zach", "bea", GOOD);
    assert.equal(done.value.placeGivenBack, true);
    assert.equal(world.db.read(`courseRuns/${RUN.agiSpring}`).applicationCounts.accepted, 0);
  });

  test("their reply goes with their result, in the same write", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await send("tess", "bea");
    await world.db.collection("intakeApplications").doc(`${TERM}__${INTAKE}__bea`).update({ reply: { answer: "coming", at: t(7), reason: "" } });
    await reverse("zach", "bea", GOOD);
    const app = world.db.read(appPath("bea"));
    assert.deepEqual([app.result, app.reply], [null, null]);
  });

  test("a reversal whose email did not go is listed as Reversal, sent again once, and a second press sends none", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await deliver("tess", "bea", await send("tess", "bea"));
    world.mail.length = 0;
    const done = await reverse("zach", "bea", GOOD);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(world.db.read(decisionPath("bea")).reversals[0].message, GOOD.message, "the admin's message is kept on the reversal's own entry");
    world.mailFate = () => "suppressed";
    const first = await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE, "bea", done.value);
    assert.deepEqual([first.emailed, first.why], [false, "that address is suppressed"]);
    world.mail.length = 0; // the suppressed attempt reached the door but not the person
    const listed = await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE);
    assert.deepEqual(listed.value.emailNotSent.map((row) => [row.uid, row.kindLabel]), [["bea", "Reversal"]]);
    world.mailFate = "fail";
    const refused = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.deepEqual([refused.value.emailed, refused.value.why], [false, "the mail service refused it"]);
    world.mailFate = null;
    const again = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.equal(again.value.emailed, true);
    assert.equal(world.mail.length, 1);
    assert.match(JSON.stringify(world.mail[0]), /got that wrong/);
    const second = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.equal(second.status, 409);
    assert.equal(world.mail.length, 1, "a second press sends none");
    assert.deepEqual((await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent, []);
  });

  test("a reversal email is not sent once something newer has been sent", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await deliver("tess", "bea", await send("tess", "bea"));
    const done = await reverse("zach", "bea", GOOD);
    assert.equal(done.ok, true, JSON.stringify(done));
    world.mail.length = 0;
    // The plan for a reversal email, made before anything newer was sent.
    const plan = done.value;
    await decide("tess", "bea", accept);
    const sentNew = await send("tess", "bea");
    assert.equal(sentNew.ok, true, JSON.stringify(sentNew));
    const late = await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE, "bea", plan);
    assert.deepEqual([late.emailed, late.why], [false, "the decision has changed since"]);
    assert.equal(world.mail.length, 0, "the reversal email went after the newer outcome");
  });

  test("a reversal whose email went is never listed, and only a decider may send it again", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await deliver("tess", "bea", await send("tess", "bea"));
    const done = await reverse("zach", "bea", GOOD);
    for (const who of ["lloyd", "nadia", "yusuf", "bea"]) assert.equal((await resendLib.resendDecisionEmail(world.db, as(who), TERM, INTAKE, "bea")).status, 404, who);
    assert.equal(await deliver("zach", "bea", done), true);
    assert.deepEqual((await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent, []);
    assert.equal((await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea")).status, 409);
  });

  test("a reversal of a decline is never listed and has no email to send again", async () => {
    reset(seed({ over: { [settingsPath(INTAKE)]: testedSettings(INTAKE, ["accept"]) } }));
    await decide("tess", "bea", decline);
    await send("tess", "bea");
    assert.equal((await reverse("zach", "bea", { reason: "Spam, but not", message: "" })).ok, true);
    assert.equal(world.db.read(decisionPath("bea")).reversals[0].message, "");
    assert.deepEqual((await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.emailNotSent, []);
    assert.equal((await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea")).status, 409);
    assert.equal(world.mail.length, 0);
  });

  test("reversing a decline takes a reason only and emails nobody", async () => {
    reset(seed({ over: { [settingsPath(INTAKE)]: testedSettings(INTAKE, ["accept"]) } }));
    await decide("tess", "bea", decline);
    await send("tess", "bea");
    assert.equal((await reverse("zach", "bea", { reason: "", message: "" })).status, 400);
    const done = await reverse("zach", "bea", { reason: "Spam, but not", message: "" });
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.kind, null);
    assert.equal(world.db.read(appPath("bea")).result, null);
    assert.deepEqual((await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE, "bea", done.value)).emailed, false);
    assert.equal(world.mail.length, 0);
  });
});

describe("an invitation is its own stage, and a suggestion of an invitation-only course is an invitation", () => {
  test("invited is worked out by the one stage function, and is not 'sent' or 'started'", () => {
    assert.equal(stageLib.stageOf({ applicationStage: "started", invited: true, reviewsSubmitted: 0, decision: null }), "invited");
    assert.equal(stageLib.stageOf({ applicationStage: "started", reviewsSubmitted: 0, decision: null }), "started");
    assert.equal(stageLib.stageMatches("sent", "invited"), false);
    assert.equal(stageLib.stageMatches("invited", "invited"), true);
  });

  test("the deciders' list reads an invitation record as Invited", async () => {
    const invitationSeed = applySeed({ intake: { joinMode: "invitation" } });
    invitationSeed[settingsPath(INTAKE)] = testedSettings(INTAKE);
    reset(invitationSeed);
    assert.equal((await inviteLib.inviteToIntake(world.db, as("tess"), TERM, INTAKE, "bea", t(9))).ok, true);
    const list = await call("tess", listRoute.GET, { roundId: TERM, programmeId: INTAKE }, { query: "?view=all" });
    const row = list.body.view.rows.find((each) => each.uid === "bea");
    assert.deepEqual([row.stage, row.stageLabel], ["invited", "Invited"]);
    assert.match(row.sentLine, /^Invited /);
    assert.equal(list.body.view.counts.started, 0);
    assert.equal(list.body.view.counts.invited, 1);
  });

  const twoByInvitation = (kinds) => {
    const base = seed();
    base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].joinMode = "invitation";
    base[settingsPath(INTAKE_TWO)] = testedSettings(INTAKE_TWO, kinds);
    return base;
  };

  test("sending it creates the person's invitation at that course and their one email is the Invitation", async () => {
    reset(twoByInvitation(["invitation"]));
    await decide("tess", "bea", suggest);
    const lead = await send("tess", "bea");
    assert.equal(lead.status, 403, "a lead of this course cannot invite to another's");
    assert.match(lead.error, /only an admin or its own lead can invite/);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)), undefined);
    const sent = await send("zach", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(world.db.read(appPath("bea")).result.outcome, "suggest");
    const invited = world.db.read(appPath("bea", INTAKE_TWO));
    assert.deepEqual([invited.via, invited.result.outcome, invited.invitedByUid], ["invitation", "invitation", "zach"]);
    assert.equal(sent.value.kind, "invitation");
    assert.equal((await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE, "bea", sent.value)).emailed, true);
    assert.equal(world.mail.length, 1, "one email, not two");
    assert.match(JSON.stringify(world.mail[0]), /Alignment Research/);
    assert.match(JSON.stringify(world.mail[0].react), new RegExp(`/applications/${encodeURIComponent(TERM)}/${encodeURIComponent(INTAKE_TWO)}`));
  });

  test("the course's own Invitation test is the gate, and a person who has a record there already is refused", async () => {
    reset(twoByInvitation([]));
    await decide("zach", "bea", suggest);
    assert.match((await send("zach", "bea")).error, /Invitation test first/);
    const gated = await readLib.readReadyToSend(world.db, as("zach"), TERM, INTAKE);
    assert.deepEqual([gated.value.ready[0].kind, gated.value.ready[0].tested, gated.value.ready[0].needsTestOn], ["invitation", false, "Alignment Research"]);
    reset({ ...twoByInvitation(["invitation"]), [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO) });
    await decide("zach", "bea", suggest);
    assert.match((await send("zach", "bea")).error, /already has a record/);
    assert.equal(world.db.read(appPath("bea")).result, undefined);
  });
});

describe("what Ready to send lists is what the one stage function says", () => {
  test("on hold, ready to send and an interview waiting for its final outcome agree with the list's stages", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await decide("tess", "ines", { kind: "hold", reason: "later", lookAgainOn: null });
    assert.equal((await invite("tess", "cora")).ok, true);
    assert.equal((await decide("tess", "cora", { kind: "met", notes: "ok" })).ok, true);
    assert.equal((await decide("tess", "cora", accept)).ok, true);
    await decide("tess", "dina", notThis);
    await send("tess", "dina");
    const list = await call("zach", listRoute.GET, { roundId: TERM, programmeId: INTAKE }, { query: "?view=all" });
    const stages = Object.fromEntries(list.body.view.rows.map((row) => [row.uid, row.stage]));
    const ready = (await readLib.readReadyToSend(world.db, as("zach"), TERM, INTAKE)).value;
    assert.deepEqual(ready.ready.map((row) => row.uid).sort(), Object.keys(stages).filter((uid) => stages[uid] === "ready-to-send").sort());
    assert.deepEqual(ready.onHold.map((row) => row.uid).sort(), Object.keys(stages).filter((uid) => stages[uid] === "on-hold").sort());
    assert.deepEqual([stages.bea, stages.ines, stages.cora, stages.dina], ["ready-to-send", "on-hold", "ready-to-send", "decision-sent"]);
  });

  test("an application with an assessment record and no decision can be decided and sent", async () => {
    reset(seed({ over: { [decisionPath("bea")]: { termId: TERM, intakeId: INTAKE, uid: "bea", assessment: { claude: { byUid: "zach", at: new Date().toISOString() } } } } }));
    assert.equal((await decide("tess", "bea", notThis)).ok, true);
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.ok(world.db.read(decisionPath("bea")).assessment, "the record is kept");
  });
});

describe("a booking link is https, and is refused when a decider saves anything else", () => {
  test("an interview chosen with a booking link is refused at the door and by the writer, and a Meet link must be https", async () => {
    const parse = await lib("applications", "intakes", "decide", "parse.ts");
    // An interview is no longer chosen with a booking link at all: the door and the writer both refuse it.
    const talkWith = (bookingLink) => ({ kind: "decide", outcome: "interview", message: "Come and talk.", bookingLink });
    assert.equal(parse.parseDecideChange(talkWith("http://cal.example.org/slot")).ok, false);
    assert.equal(parse.parseDecideChange(talkWith("https://cal.example.org/slot")).ok, false);
    // A remote interview's link is held to the same rule: https, and opened by the site's link rule.
    const remote = (link) => ({ uid: "bea", mode: "remote", day: "2027-02-04", time: "14:00", link, message: "Come and talk." });
    assert.equal(parse.parseInterviewInvite(remote("http://meet.example.org/abc")).ok, false);
    assert.equal(parse.parseInterviewInvite(remote("https://meet.example.org/abc")).ok, true);
    reset(seed());
    const writer = await decide("tess", "bea", { ...talk, bookingLink: "http://cal.example.org/slot" });
    assert.deepEqual([writer.ok, writer.status], [false, 400]);
    assert.equal(world.db.read(decisionPath("bea")), undefined);
  });
});

describe("a new acceptance after a reversal reopens the person's own closed row from this intake", () => {
  const rowPath = `courseApplications/${INTAKE_RUN}__bea`;
  const runCounts = () => world.db.read(`courseRuns/${INTAKE_RUN}`).applicationCounts;
  const GOOD = { reason: "We told them the wrong thing", message: "Hello Bea, we got that wrong." };

  async function acceptedThenCannot() {
    reset(seed());
    await decide("tess", "bea", accept);
    assert.equal((await send("tess", "bea")).ok, true);
    const reply = await lib("applications", "intakes", "apply", "replyStore.ts");
    await reply.recordIntakeReply(world.db, { uid: "bea", displayName: "Bea Lindqvist" }, TERM, INTAKE, "cannot", "a clash", t(7));
    assert.equal(world.db.read(rowPath).status, "withdrawn");
    assert.equal((await reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "bea", GOOD, t(8))).ok, true);
  }

  test("the row is made a place again and the run's two counts move together", async () => {
    await acceptedThenCannot();
    const before = JSON.stringify(runCounts());
    assert.equal((await decide("tess", "bea", accept)).ok, true);
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.handedOver, true);
    assert.equal(world.db.read(rowPath).status, "accepted");
    const after = runCounts();
    assert.equal(after.accepted - JSON.parse(before).accepted, 1);
    assert.equal(after.withdrawn - JSON.parse(before).withdrawn, -1);
  });

  test("a closed row that is not this intake's own, or is closed another way, still refuses", async () => {
    await acceptedThenCannot();
    world.db.poke(rowPath, { fromForm: { roundId: TERM, programmeId: INTAKE_TWO } });
    await decide("tess", "bea", accept);
    assert.match((await send("tess", "bea")).error, /not an accepted place/);
    world.db.poke(rowPath, { fromForm: { roundId: TERM, programmeId: INTAKE }, status: "removed" });
    assert.match((await send("tess", "bea")).error, /not an accepted place/);
    world.db.poke(rowPath, { status: "withdrawn", uid: "somebody-else" });
    assert.match((await send("tess", "bea")).error, /not an accepted place/);
  });
});

describe("reversing a suggestion that made an invitation, and reversing too often", () => {
  const GOOD = { reason: "We told them the wrong thing", message: "Hello Bea, we got that wrong." };
  const reverse = (uid = "bea") => reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, uid, GOOD, t(8));
  const suggestedWorld = () => {
    const base = seed();
    base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].joinMode = "invitation";
    base[settingsPath(INTAKE_TWO)] = testedSettings(INTAKE_TWO, ["invitation"]);
    reset(base);
  };
  async function suggestedAndSent() {
    suggestedWorld();
    await decide("zach", "bea", suggest);
    const sent = await send("zach", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    return sent;
  }

  test("an invitation nobody has answered is withdrawn with the reversal, and the admin is told", async () => {
    await suggestedAndSent();
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).result.outcome, "invitation");
    const done = await reverse();
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.deepEqual(done.value.invitation, { state: "withdrawn", course: "Alignment Research", person: "Bea Lindqvist" });
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).result, null, "their page no longer shows it");
    assert.equal(world.db.read(appPath("bea")).result, null);
  });

  test("an invitation that was accepted is left alone, with its place, and the admin is told so", async () => {
    await suggestedAndSent();
    world.db.poke(appPath("bea", INTAKE_TWO), { reply: { answer: "accepted", at: t(7), reason: "" } });
    const before = JSON.stringify(world.db.read(appPath("bea", INTAKE_TWO)));
    const done = await reverse();
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.deepEqual(done.value.invitation, { state: "accepted", course: "Alignment Research", person: "Bea Lindqvist" });
    assert.equal(JSON.stringify(world.db.read(appPath("bea", INTAKE_TWO))), before);
  });

  test("an invitation an admin made directly, at another time, is not touched by a reversal of a suggestion", async () => {
    await suggestedAndSent();
    world.db.poke(appPath("bea", INTAKE_TWO), { invitedByUid: "somebody-else" });
    const done = await reverse();
    assert.equal(done.ok, true);
    assert.equal(done.value.invitation, undefined);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).result.outcome, "invitation");
  });

  test("a thirteenth reversal is refused in a sentence, and nothing is written", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    assert.equal((await send("tess", "bea")).ok, true);
    const twelve = Array.from({ length: 12 }, (_, at) => ({ byUid: "zach", at: t(at), reason: "r", was: "accept" }));
    world.db.poke(decisionPath("bea"), { reversals: twelve });
    const before = JSON.stringify([world.db.read(decisionPath("bea")), world.db.read(appPath("bea"))]);
    const refused = await reverse();
    assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, "This decision has been reversed twelve times. Ask an admin to look at the record."]);
    assert.equal(JSON.stringify([world.db.read(decisionPath("bea")), world.db.read(appPath("bea"))]), before);
  });
});

describe("send the email again with no marker, and an invitation made again after it was withdrawn", () => {
  const GOOD = { reason: "We told them the wrong thing", message: "Hello Bea, we got that wrong." };
  const reverse = () => reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "bea", GOOD, t(8));
  const twoByInvitation = (over = {}) => {
    const base = seed();
    base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].joinMode = "invitation";
    base[settingsPath(INTAKE_TWO)] = testedSettings(INTAKE_TWO, ["invitation", "second-place"]);
    reset({ ...base, ...over });
  };
  const suggestAndSend = async () => {
    await decide("zach", "bea", suggest);
    const sent = await send("zach", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    return sent;
  };

  test("a send whose email never claimed a marker can be sent again, and does not throw", async () => {
    reset(seed({ over: { [appPath("bea")]: sentApp("bea", INTAKE, { email: "" }) } }));
    await decide("tess", "bea", accept);
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal((await deliver("tess", "bea", sent)), false, "no address, no claim");
    assert.equal(world.db.read(decisionPath("bea")).emails, undefined, "no marker was ever written");
    const still = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.equal(still.ok, true, JSON.stringify(still));
    assert.equal(still.value.emailed, false);
    world.db.poke(appPath("bea"), { email: "bea@example.com" });
    const again = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea");
    assert.deepEqual([again.ok, again.value.emailed], [true, true]);
    assert.equal(world.mail.length, 1);
  });

  test("a suggestion reversed and made again is sent as a fresh invitation, and the mail goes", async () => {
    twoByInvitation();
    await suggestAndSend();
    assert.equal((await reverse()).ok, true);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).result, null);
    const sent = await suggestAndSend();
    const invited = world.db.read(appPath("bea", INTAKE_TWO));
    assert.deepEqual([invited.result.outcome, invited.invitedByUid, invited.reply], ["invitation", "zach", null]);
    assert.equal((await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE, "bea", sent.value)).emailed, true);
  });

  test("the direct invite does the same, and an old second-place mark does not carry into a plain invitation", async () => {
    twoByInvitation({ [appPath("bea", INTAKE_TWO)]: { ...sentApp("bea", INTAKE_TWO), via: "invitation", stage: "started", sentAt: null, result: null, reply: null, secondPlaceByUid: "zach", invitedByUid: "zach" } });
    const done = await inviteLib.inviteToIntake(world.db, as("zach"), TERM, INTAKE_TWO, "bea", t(9));
    assert.equal(done.ok, true, JSON.stringify(done));
    const record = world.db.read(appPath("bea", INTAKE_TWO));
    assert.equal("secondPlaceByUid" in record, false, "nothing of the old record survives");
    assert.deepEqual([record.result.outcome, record.invitedByUid], ["invitation", "zach"]);
  });

  test("a record that was answered, or whose reply cannot be read, is not overwritten, and a reversal leaves it alone", async () => {
    twoByInvitation();
    await suggestAndSend();
    world.db.poke(appPath("bea", INTAKE_TWO), { reply: "not a reply at all" });
    const done = await reverse();
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.invitation, undefined, "an answer nobody can read is still an answer");
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).result.outcome, "invitation");
    const before = JSON.stringify(world.db.read(appPath("bea", INTAKE_TWO)));
    world.db.poke(appPath("bea", INTAKE_TWO), { result: null });
    const refused = await inviteLib.inviteToIntake(world.db, as("zach"), TERM, INTAKE_TWO, "bea", t(9));
    assert.deepEqual([refused.ok, refused.status], [false, 409]);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).reply, "not a reply at all");
    assert.ok(before.length > 0);
  });

  test("Ready to send shows a suggestion of an invitation-only course to somebody who holds a place elsewhere as a second place, admin-only", async () => {
    const holder = { ...sentApp("bea", "holder"), via: "form", result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } };
    twoByInvitation({ [appPath("bea", "holder")]: holder });
    await decide("tess", "bea", { ...suggest, suggestedIntakeId: INTAKE_TWO });
    const asLead = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.ready[0];
    assert.deepEqual([asLead.secondPlace, asLead.mayPress, asLead.kind], [true, false, "second-place"]);
    const asAdmin = (await readLib.readReadyToSend(world.db, as("zach"), TERM, INTAKE)).value.ready[0];
    assert.deepEqual([asAdmin.secondPlace, asAdmin.mayPress, asAdmin.kind], [true, true, "second-place"]);
    // The box is filled with the course the email is about: the one invited to, never the one steered away from.
    const view = (await readLib.readReadyToSend(world.db, as("zach"), TERM, INTAKE)).value;
    const target = world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE_TWO].name;
    assert.notEqual(target, view.course);
    const filled = wordsLib.secondPlaceBoxTemplate({ firstName: asAdmin.firstName, course: asAdmin.secondPlaceCourse, term: view.term, invitation: asAdmin.secondPlaceInvitation }).split("\n\n");
    assert.deepEqual(filled, [
      "Hello Bea,",
      `We’d like to invite you to ${target}, ${view.term}. This would be a second place this term, beside the one you already hold. To take it, accept the invitation on your application on the site.`,
    ]);
    assert.ok(!filled.join(" ").includes(view.course));
  });

  test("a second place by accept is pre-filled with this course, in the second-place words", async () => {
    const held = { ...sentApp("bea", INTAKE_TWO), result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } };
    reset(seed({ over: { [appPath("bea", INTAKE_TWO)]: held } }));
    await decide("tess", "bea", accept);
    const view = (await readLib.readReadyToSend(world.db, as("zach"), TERM, INTAKE)).value;
    const row = view.ready[0];
    assert.deepEqual([row.secondPlace, row.secondPlaceInvitation, row.secondPlaceCourse], [true, false, view.course]);
    assert.deepEqual(wordsLib.secondPlaceBoxTemplate({ firstName: row.firstName, course: row.secondPlaceCourse, term: view.term, invitation: row.secondPlaceInvitation }).split("\n\n"), [
      "Hello Bea,",
      `We’d like to offer you a place on ${view.course}, ${view.term}. This is a second place this term, beside the one you already hold.`,
      "Your application on the site has the details.",
    ]);
  });
});

// ---------------------------------------------------------------------------
describe("two presses at the same moment email a person once", () => {
  // The in-memory store runs a transaction again when a document it read has moved, as Firestore does, so two
  // calls started together meet each other in the same way: the second reads what the first committed.
  const sendAndDeliver = async (actor, uid = "bea") => {
    const sent = await send(actor, uid);
    if (!sent.ok) return { sent, emailed: null };
    return { sent, emailed: (await sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, uid, sent.value)).emailed };
  };
  const wentMarks = (uid = "bea") => Object.values(world.db.read(decisionPath(uid)).emails ?? {}).filter((mark) => mark.outcome === "went" || mark.doneAt);

  test("send: two presses, one send, one email, one went", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    const [a, b] = await Promise.all([sendAndDeliver("tess"), sendAndDeliver("zach")]);
    assert.deepEqual([a.sent.ok, b.sent.ok].sort(), [false, true]);
    assert.equal(world.mail.filter((mail) => mail.to === "bea@example.com").length, 1, "exactly one email");
    assert.equal(wentMarks().length, 1, "exactly one went");
    assert.equal(world.db.read(decisionPath("bea")).sent.length, 1);
  });

  test("send all: two presses over the same rows email each person once", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await decide("tess", "ines", { kind: "decide", outcome: "not-this-time" });
    const both = ["bea", "ines"];
    const [a, b] = await Promise.all([
      sendAllLib.sendAllReady(world.db, as("tess"), TERM, INTAKE, both),
      sendAllLib.sendAllReady(world.db, as("zach"), TERM, INTAKE, both),
    ]);
    assert.equal(a.ok && b.ok, true);
    assert.equal(a.value.sent + b.value.sent, 2, "each decision is sent by one press only");
    assert.equal(world.mail.filter((mail) => mail.to === "bea@example.com").length, 1);
    assert.equal(world.mail.filter((mail) => mail.to === "ines@example.com").length, 1);
    assert.equal(wentMarks("bea").length + wentMarks("ines").length, 2);
  });

  test("send again: two presses on an email that did not go send it once", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    world.mailFate = () => "suppressed";
    const sent = await send("tess", "bea");
    await sendLib.deliverSentDecision(world.db, as("tess"), TERM, INTAKE, "bea", sent.value);
    world.mailFate = null;
    world.mail.length = 0;
    const [a, b] = await Promise.all([resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea"), resendLib.resendDecisionEmail(world.db, as("zach"), TERM, INTAKE, "bea")]);
    const emailed = [a, b].filter((each) => each.ok && each.value.emailed);
    assert.equal(emailed.length, 1, "one press sent it");
    assert.equal(world.mail.length, 1, "exactly one email");
    assert.equal(wentMarks().length, 1, "exactly one went");
  });

  test("reverse: two presses, one reversal, one email, one went", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await deliver("tess", "bea", await send("tess", "bea"));
    world.mail.length = 0;
    const GOOD = { reason: "We told them the wrong thing", message: "Hello Bea, we got that wrong." };
    const press = async () => {
      const done = await reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "bea", GOOD, t(8));
      if (!done.ok) return { done, emailed: null };
      return { done, emailed: (await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE, "bea", done.value)).emailed };
    };
    const [a, b] = await Promise.all([press(), press()]);
    assert.deepEqual([a.done.ok, b.done.ok].sort(), [false, true]);
    assert.equal(world.db.read(decisionPath("bea")).reversals.length, 1);
    assert.equal(world.mail.length, 1, "exactly one email");
    assert.equal(wentMarks().filter((mark) => mark).length >= 1, true);
    assert.equal(Object.entries(world.db.read(decisionPath("bea")).emails).filter(([key, mark]) => key.startsWith("r") && (mark.outcome === "went" || mark.doneAt)).length, 1, "exactly one reversal went");
  });
});
