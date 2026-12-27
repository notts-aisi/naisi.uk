/**
 * A SECOND PLACE IN A TERM IS AN ADMIN'S ALONE, WHEREVER THE PLACE IS TAKEN (run via `npm test`).
 *
 * An invitation is a way of giving a place, so a person who already holds a
 * place on one intake of a term is not given another by a lead's invitation,
 * by the suggestion of an invitation-only course, or by their own acceptance.
 * Held here, as a lead who is not an admin and as an admin, in both orders:
 *
 * 1. A PLACE THEN AN INVITATION: the direct invitation and the suggestion
 *    from a send are refused for a lead, need an admin's own message, and
 *    write nothing on a refusal. An admin's carries their account id as its
 *    one mark and goes by the second-place email.
 * 2. AN INVITATION THEN A PLACE: accepting an invitation that was made before
 *    the person held a place is refused and writes nothing; an admin's marked
 *    invitation is accepted and leaves both rows and both counts right.
 * 3. The mark is read fail-closed.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeSecondPlace");
const { world, reset, lib } = made;
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const inviteLib = await lib("applications", "intakes", "decide", "invite.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const replyLib = await lib("applications", "intakes", "apply", "replyStore.ts");
const rulesLib = await lib("applications", "intakes", "apply", "replyRules.ts");
const normaliseLib = await lib("applications", "intakes", "apply", "normalise.ts");

CAST.cora = session("cora", "member", false, "Cora Hale");
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
const as = (uid) => CAST[uid];
const decisionPath = (uid, intakeId = INTAKE) => `intakeDecisions/${TERM}__${intakeId}__${uid}`;
const rowPath = (runId, uid) => `courseApplications/${runId}__${uid}`;
const counts = (runId) => world.db.read(`courseRuns/${runId}`).applicationCounts;
const KINDS = ["accept", "lets-talk", "another-course", "invitation", "not-this-time", "reversal", "second-place"];

function tested(intakeId, kinds = KINDS) {
  const emailTests = {};
  for (const kind of kinds) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}
const sentApp = (uid, intakeId, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}@example.com`, displayName: "Bea Lindqvist", via: "form",
  stage: "sent", answers: {}, sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});
const result = (outcome) => ({ outcome, sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null });

/** INTAKE_TWO takes invitations only; INTAKE holds Bea's accepted place. */
function seed({ over = {}, holds = true } = {}) {
  const base = applySeed();
  base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].joinMode = "invitation";
  base[settingsPath(INTAKE)] = tested(INTAKE);
  base[settingsPath(INTAKE_TWO)] = tested(INTAKE_TWO);
  base[`users/cora`] = userDoc(CAST.cora);
  for (const uid of ["nadia", "tess"]) base[`users/${uid}`] = base[`users/${uid}`] ?? userDoc(CAST[uid]);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  base[`courseRuns/${RUN_TWO}`] = { ...base[`courseRuns/${RUN_TWO}`], status: "running", groupsGoOutOn: GROUPS_OUT };
  if (holds) base[appPath("bea", INTAKE)] = sentApp("bea", INTAKE, { result: result("accept") });
  return { ...base, ...over };
}
const invite = (actor, uid, message) => inviteLib.inviteToIntake(world.db, as(actor), TERM, INTAKE_TWO, uid, t(9), message === undefined ? undefined : { message });
const accept = (uid) => replyLib.recordIntakeReply(world.db, { uid, displayName: "Bea Lindqvist" }, TERM, INTAKE_TWO, "accepted", "", t(10));
const refusal = async (promise) => promise.then(() => null, (err) => err);

describe("1. a place, then an invitation", () => {
  test("a lead's direct invitation is refused, writes nothing and emails nobody", async () => {
    reset(seed());
    const refused = await invite("nadia", "bea", "Hello");
    assert.deepEqual([refused.ok, refused.status], [false, 403]);
    assert.match(refused.error, /second place/);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)), undefined);
    assert.equal(world.mail.length, 0);
  });

  test("an admin must give their own message, and the invitation then carries their account id", async () => {
    reset(seed());
    const bare = await invite("zach", "bea", "   ");
    assert.deepEqual([bare.ok, bare.status], [false, 400], JSON.stringify(bare));
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)), undefined);
    const done = await invite("zach", "bea", "A second place, with our thanks.");
    assert.equal(done.ok, true, JSON.stringify(done));
    const record = world.db.read(appPath("bea", INTAKE_TWO));
    assert.deepEqual([record.secondPlaceByUid, record.invitedByUid, record.result.outcome], ["zach", "zach", "invitation"]);
    assert.equal(done.value.kind, "second-place");
    assert.equal(done.value.message, "A second place, with our thanks.");
    const delivery = await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE_TWO, "bea", done.value);
    assert.equal(delivery.emailed, true);
    assert.match(JSON.stringify(world.mail[0]), /second place, with our thanks/);
  });

  test("a person who holds no place is invited as before, with no mark", async () => {
    reset(seed({ holds: false }));
    const done = await invite("nadia", "bea");
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.kind, "invitation");
    assert.equal("secondPlaceByUid" in world.db.read(appPath("bea", INTAKE_TWO)), false);
  });

  test("the suggestion of an invitation-only course is the same: a lead is refused, an admin needs the message, nothing is written on a refusal", async () => {
    // INTAKE takes applications; INTAKE_TWO is by invitation. Cora holds a place on INTAKE_TWO and has a sent application to INTAKE, where
    // a suggestion of INTAKE_TWO is an invitation. Bea is the person the lead suggests: she holds her place on INTAKE (seed), so she is
    // sent to INTAKE_TWO by an admin's suggestion from a third record. Here the source is Bea's own other application: INTAKE.
    const storeLib = await lib("applications", "intakes", "decide", "store.ts");
    const suggest = { kind: "decide", outcome: "suggest", message: "It is closer to your interests.", bookingLink: "", suggestedIntakeId: INTAKE_TWO };
    reset(seed({ holds: false, over: { [appPath("bea", INTAKE)]: sentApp("bea", INTAKE) } }));
    // Bea holds a place by an ACCEPTED invitation to a course that is not either of the two here: use the intake's own run as the place.
    world.db.poke(`admissionRounds/${TERM}`, { "programmes.holder": { ...world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE], name: "Holder", shortName: "Holder", leadUid: "tess" } });
    world.db.seed(appPath("bea", "holder"), sentApp("bea", "holder", { result: result("accept") }));
    assert.equal((await storeLib.changeDecision(world.db, as("tess"), TERM, INTAKE, "bea", suggest, t(5))).ok, true);
    const before = JSON.stringify([world.db.read(appPath("bea", INTAKE)), world.db.read(decisionPath("bea"))]);
    const byLead = await sendLib.sendDecision(world.db, as("tess"), TERM, INTAKE, "bea", { message: "x" }, t(6));
    assert.deepEqual([byLead.ok, byLead.status], [false, 403], JSON.stringify(byLead));
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)), undefined);
    assert.equal(JSON.stringify([world.db.read(appPath("bea", INTAKE)), world.db.read(decisionPath("bea"))]), before, "nothing was written");
    const bare = await sendLib.sendDecision(world.db, as("zach"), TERM, INTAKE, "bea", { message: " " }, t(6));
    assert.deepEqual([bare.ok, bare.status], [false, 400]);
    const sent = await sendLib.sendDecision(world.db, as("zach"), TERM, INTAKE, "bea", { message: "A second place." }, t(6));
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.kind, "second-place");
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).secondPlaceByUid, "zach");
    assert.equal((await sendLib.deliverSentDecision(world.db, as("zach"), TERM, INTAKE, "bea", sent.value)).emailed, true);
    assert.equal(world.mail.length, 1, "one email");
    assert.match(JSON.stringify(world.mail[0]), /A second place\./);
    assert.match(JSON.stringify(world.mail[0].react), new RegExp(`/applications/${encodeURIComponent(TERM)}/${encodeURIComponent(INTAKE_TWO)}`));
  });
});

describe("2. an invitation, then a place", () => {
  const plantInvitation = (uid, extra = {}) =>
    world.db.seed(appPath(uid, INTAKE_TWO), {
      termId: TERM, intakeId: INTAKE_TWO, courseId: null, uid, email: `${uid}@example.com`, displayName: "Bea Lindqvist", via: "invitation",
      stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false, invitedByUid: "nadia",
      result: result("invitation"), reply: null, createdAt: t(0), updatedAt: t(0), ...extra,
    });

  test("an unmarked invitation cannot be accepted by somebody who holds a place on another intake, and nothing is written", async () => {
    reset(seed());
    plantInvitation("bea");
    const before = counts(RUN_TWO);
    const err = await refusal(accept("bea"));
    assert.ok(err, "refused");
    assert.equal(err.status, 409);
    assert.match(err.message, /You already have a place on .* this term, so this invitation can’t be accepted from this page\. Email ai-safety@uonsu\.com and we’ll sort it out\./);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).reply, null);
    assert.equal(world.db.read(rowPath(RUN_TWO, "bea")), undefined);
    assert.deepEqual(counts(RUN_TWO), before);
  });

  test("the same person, holding a place by an ACCEPTED invitation on the other intake, is refused too", async () => {
    reset(seed({ holds: false, over: { [appPath("bea", INTAKE)]: sentApp("bea", INTAKE, { via: "invitation", stage: "started", result: result("invitation"), reply: { answer: "accepted", at: t(3), reason: "" } }) } }));
    plantInvitation("bea");
    const err = await refusal(accept("bea"));
    assert.equal(err?.status, 409);
  });

  test("a person who holds no place accepts as before", async () => {
    reset(seed({ holds: false }));
    plantInvitation("bea");
    assert.equal((await accept("bea")).changed, true);
    assert.equal(world.db.read(rowPath(RUN_TWO, "bea")).status, "accepted");
  });

  test("an admin's marked invitation is accepted, and leaves both rows and both counts right", async () => {
    reset(seed());
    world.db.seed(rowPath(RUN.agiSpring, "bea"), { runId: RUN.agiSpring, courseId: "agi-strategy-fellowship__c0urse01", uid: "bea", displayName: "x", status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE } });
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { applicationCounts: { accepted: 1 } });
    const done = await invite("zach", "bea", "A second place.");
    assert.equal(done.ok, true, JSON.stringify(done));
    const taken = await accept("bea");
    assert.equal(taken.changed, true);
    assert.equal(world.db.read(rowPath(RUN_TWO, "bea")).status, "accepted");
    assert.equal(world.db.read(rowPath(RUN.agiSpring, "bea")).status, "accepted");
    assert.equal(counts(RUN_TWO).accepted, 1);
    assert.equal(counts(RUN.agiSpring).accepted, 1);
  });

  test("the order the other way: an unmarked invitation, then a lead's accept, then the acceptance, is refused", async () => {
    reset(seed({ holds: false, over: { [appPath("bea", INTAKE)]: sentApp("bea", INTAKE) } }));
    plantInvitation("bea");
    const storeLib = await lib("applications", "intakes", "decide", "store.ts");
    await storeLib.changeDecision(world.db, as("tess"), TERM, INTAKE, "bea", { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null }, t(5));
    const sent = await sendLib.sendDecision(world.db, as("tess"), TERM, INTAKE, "bea", { message: "" }, t(6));
    assert.equal(sent.ok, true, JSON.stringify(sent));
    const err = await refusal(accept("bea"));
    assert.equal(err?.status, 409);
    assert.equal(world.db.read(rowPath(RUN_TWO, "bea")), undefined);
  });
});

describe("3. the mark is read fail-closed", () => {
  test("anything that is not an account id is no mark", () => {
    const raw = (v) => normaliseLib.normaliseIntakeApplication(`${TERM}__${INTAKE_TWO}__bea`, { secondPlaceByUid: v });
    assert.equal(raw("zach").secondPlaceByUid, "zach");
    for (const bad of [undefined, null, 7, true, {}, [], "", "a__b", "x".repeat(400)]) assert.equal(raw(bad).secondPlaceByUid, null, JSON.stringify(bad));
  });
  test("the sentence names the course and the society's address", () => {
    assert.match(rulesLib.alreadyHoldsAPlace("AGI Strategy"), /^You already have a place on AGI Strategy this term/);
  });
});

describe("4. somebody who said they cannot make it holds no place", () => {
  const gaveBack = () =>
    world.db.poke(appPath("bea", INTAKE), { reply: { answer: "cannot", at: t(3), reason: "a clash" } });

  test("they can accept an invitation elsewhere, and a lead's invitation is a first place", async () => {
    reset(seed());
    gaveBack();
    const done = await invite("nadia", "bea");
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.kind, "invitation");
    assert.equal((await accept("bea")).changed, true);
  });

  test("a lead can send them a first place on another intake, with no second-place message", async () => {
    reset(seed({ holds: false, over: { [appPath("bea", INTAKE)]: sentApp("bea", INTAKE, { result: result("accept"), reply: { answer: "cannot", at: t(3), reason: "" } }), [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO) } }));
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "form" });
    const storeLib = await lib("applications", "intakes", "decide", "store.ts");
    await storeLib.changeDecision(world.db, as("nadia"), TERM, INTAKE_TWO, "bea", { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null }, t(5));
    const sent = await sendLib.sendDecision(world.db, as("nadia"), TERM, INTAKE_TWO, "bea", { message: "" }, t(6));
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.secondPlace, false);
  });

  test("a sent accept they have not answered, or answered 'coming' to, still holds a place", () => {
    for (const reply of [null, { answer: "coming" }]) assert.equal(rulesLib.holdsAPlace({ result: result("accept"), reply }), true);
    assert.equal(rulesLib.holdsAPlace({ result: result("accept"), reply: { answer: "cannot" } }), false);
    assert.equal(rulesLib.holdsAPlace({ result: result("invitation"), reply: { answer: "accepted" } }), true);
    assert.equal(rulesLib.holdsAPlace({ result: result("invitation"), reply: null }), false);
  });
});
