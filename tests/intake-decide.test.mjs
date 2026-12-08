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
 * 8. An interview, "Met", and a final outcome through a second send.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeDecide");
const { world, reset, lib } = made;

const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");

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
function testedSettings(intakeId = INTAKE, kinds = ["accept", "lets-talk", "another-course", "invitation", "not-this-time", "reversal", "second-place"]) {
  const emailTests = {};
  for (const kind of kinds) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

function seed({ tested = true, apps = ["bea", "ines", "cora", "dina", "eli"], over = {} } = {}) {
  const base = applySeed();
  for (const uid of apps) base[appPath(uid)] = sentApp(uid);
  if (tested) base[settingsPath(INTAKE)] = testedSettings(INTAKE);
  for (const uid of ["cora", "dina", "eli"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  return { ...base, ...over };
}

const as = (uid) => CAST[uid];
const decide = (actor, uid, change, intakeId = INTAKE) => storeLib.changeDecision(world.db, as(actor), TERM, intakeId, uid, change, t(5));
const send = (actor, uid, message = "") => sendLib.sendDecision(world.db, as(actor), TERM, INTAKE, uid, { message }, t(6));
const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const talk = { kind: "decide", outcome: "interview", message: "Come and talk to us.", bookingLink: "https://cal.example.org/slot", suggestedIntakeId: null };
const suggest = { kind: "decide", outcome: "suggest", message: "It is closer to your interests.", bookingLink: "", suggestedIntakeId: INTAKE_TWO };
const notThis = { kind: "decide", outcome: "not-this-time", message: "", bookingLink: "", suggestedIntakeId: null };
const decline = { kind: "decide", outcome: "decline", message: "", bookingLink: "", suggestedIntakeId: null };

async function deliver(actor, uid, sent) {
  return sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, uid, sent.value);
}

describe("deciding", () => {
  test("a lead and an admin decide, and nothing is emailed or written to the applicant", async () => {
    reset(seed());
    const before = structuredClone(world.db.read(appPath("bea")));
    assert.equal((await decide("tess", "bea", accept)).ok, true);
    assert.equal((await decide("zach", "ines", talk)).ok, true);
    assert.equal((await decide("tess", "cora", suggest)).ok, true);
    assert.equal((await decide("tess", "dina", notThis)).ok, true);
    assert.equal((await decide("tess", "eli", decline)).ok, true);
    assert.equal(world.mail.length, 0);
    assert.deepEqual(world.db.read(appPath("bea")), before);
    const row = world.db.read(decisionPath("ines"));
    assert.equal(row.outcome, "interview");
    assert.equal(row.bookingLink, "https://cal.example.org/slot");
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
    await decide("tess", "ines", talk);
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
      bea: "accept", ines: "interview", cora: "suggest", dina: "not-this-time", eli: "decline",
    });
    assert.equal(results.ines.bookingLink, "https://cal.example.org/slot");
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
  test("the Let’s talk email is the first send; Met opens a final outcome, sent as a second entry", async () => {
    reset(seed());
    await decide("tess", "ines", talk);
    const first = await send("tess", "ines");
    assert.equal(first.ok, true, JSON.stringify(first));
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
