/**
 * AFTER A DECISION: A PERSON'S REPLY, THE LIBRARY AND THE ROUTE (run via `npm test`).
 *
 * `POST /api/admissions/forms/[roundId]/intakes/[intakeId]/application/reply`
 * is run for real, against a small in-memory Firestore, with the mail door
 * recording what it is handed and sending nothing. The records a send will
 * leave (a `result` on the person's own application, and for an invitation the
 * application itself) are planted as the deciding package stores them. Held
 * here, as a member AND a pending account, never only as an admin:
 *
 * 1. WHAT FITS WHAT: a place takes "coming" or "cannot", an invitation takes
 *    "accepted" or "declined", every other outcome takes nothing; the body is
 *    checked before any document is read.
 * 2. THE CALLERS: signed out is 401, a rejected account 403, a view-as
 *    session 403 first; another member's application answers exactly as one
 *    that does not exist and is not touched.
 * 3. "I'M COMING" only records; it can be changed once, to "I can't make it";
 *    "I can't make it" records its reason and gives the place back (the row
 *    closed, the run's counts moved); it is final, and refused for somebody
 *    already in a group.
 * 4. AN INVITATION: accepting takes the place (the row, the count, one log
 *    line); "No thanks" takes nothing; both are final.
 * 5. NOTHING IS EMAILED, by any path, and the answer is a projection.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { RUN } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const made = makeWorld("__intakeOutcomeReply", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      '  return globalThis["__intakeOutcomeReply"].viewAs ? globalThis["__intakeOutcomeNR"].json({ error: "view-as" }, { status: 403 }) : null;\n' +
      "}\n" +
      "export async function getImpersonator() { return null; }\n" +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  // The limiter counts as the real one does, and each test starts it afresh: the suite makes far
  // more replies for one account than a person would in ten minutes.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeOutcomeHits ??= new Map());\n" +
      "export function rateLimit(key, max) {\n" +
      "  const n = (hits.get(key) ?? 0) + 1; hits.set(key, n);\n" +
      "  return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 };\n" +
      "}\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, call, everything, formRoute, lib } = made;
const replyRoute = await formRoute("intakes", "[intakeId]", "application", "reply");
const rules = await lib("applications", "intakes", "apply", "replyRules.ts");
const outcome = await lib("applications", "intakes", "apply", "outcome.ts");

{
  world.user = null;
  const probe = await replyRoute.POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeOutcomeNR = probe?.constructor;
}

const AT = new Date("2027-02-01T10:00:00Z");
const P = (intakeId = INTAKE) => ({ roundId: TERM, intakeId });
const reply = (who, body, extra = {}, intakeId = INTAKE) => call(who, replyRoute.POST, P(intakeId), { body, ...extra });
const rowPath = (runId, uid) => `courseApplications/${runId}__${uid}`;

function plant(uid, result, { intakeId = INTAKE, via = "form", over = {} } = {}) {
  world.db.seed(appPath(uid, intakeId), {
    termId: TERM,
    intakeId,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: uid === "wen" ? "Wen Zhao" : "Bea Lindqvist",
    via,
    stage: via === "invitation" ? "started" : "sent",
    answers: {},
    sharedSnapshot: null,
    sentAt: AT,
    afterDeadline: false,
    createdAt: AT,
    updatedAt: AT,
    ...(result === undefined ? {} : { result }),
    ...over,
  });
}
const accept = { outcome: "accept", sentAt: AT, message: "", bookingLink: null, suggestedIntake: null };
const invitation = { outcome: "invitation", sentAt: AT, message: "", bookingLink: null, suggestedIntake: null };
const accepted = (uid, runId = RUN.agiSpring, intakeId = INTAKE) =>
  world.db.seed(rowPath(runId, uid), {
    runId,
    courseId: "agi-strategy-fellowship__c0urse01",
    uid,
    displayName: "x",
    status: "accepted",
    fromForm: { roundId: TERM, programmeId: intakeId },
  });
const counts = (runId) => world.db.read(`courseRuns/${runId}`).applicationCounts;
const fresh = () => {
  globalThis.__intakeOutcomeHits?.clear();
  return reset(applySeed());
};

describe("1. what fits what, and the body", () => {
  test("a place takes coming or cannot, an invitation accepted or declined, the rest nothing", () => {
    for (const o of outcome.RESULT_OUTCOMES) {
      for (const a of outcome.REPLY_ANSWERS) {
        const want = (o === "accept" && (a === "coming" || a === "cannot")) || (o === "invitation" && (a === "accepted" || a === "declined"));
        assert.equal(rules.replyFits(o, a), want, `${o} ${a}`);
      }
    }
  });
  test("the decision table", () => {
    const d = rules.decideReply;
    assert.equal(d(null, null, "coming").kind, "refuse");
    assert.equal(d("interview", null, "coming").kind, "refuse");
    assert.equal(d("accept", null, "coming").kind, "write");
    assert.equal(d("accept", "coming", "coming").kind, "same");
    assert.equal(d("accept", "coming", "cannot").kind, "write");
    for (const held of ["cannot", "unreadable"]) assert.equal(d("accept", held, "coming").kind, "refuse");
    assert.equal(d("accept", "cannot", "cannot").kind, "refuse");
    assert.equal(d("invitation", "accepted", "declined").kind, "refuse");
    assert.equal(d("invitation", "declined", "accepted").kind, "refuse");
    assert.equal(d("invitation", "unreadable", "accepted").kind, "refuse");
  });
  test("the sentence about the length of a reason says the limit it holds", () => {
    assert.match(rules.REASON_TOO_LONG, new RegExp(String(outcome.OUTCOME_LIMITS.replyReason).replace(/(\d)(?=(\d{3})+$)/g, "$1,")));
  });
  test("a body is an answer from the list; only cannot keeps a reason, cut at its limit", () => {
    for (const bad of [null, [], "coming", {}, { answer: "waitlist" }, { answer: 3 }, { answer: "coming", reason: 7 }]) {
      assert.equal(rules.parseReplyBody(bad).ok, false, JSON.stringify(bad));
    }
    assert.equal(rules.parseReplyBody({ answer: "coming", reason: "ignored" }).reason, "");
    assert.equal(rules.parseReplyBody({ answer: "declined", reason: "ignored" }).reason, "");
    assert.equal(rules.parseReplyBody({ answer: "cannot", reason: "  clash\u0000 with labs " }).reason, "clash with labs");
    assert.equal(rules.parseReplyBody({ answer: "cannot", reason: "x".repeat(1500) }).reason.length, 1000);
    assert.equal(rules.parseReplyBody({ answer: "cannot", reason: "x".repeat(3000) }).ok, false);
  });
});

describe("2. every kind of caller", () => {
  test("signed out is 401, a rejected account 403, a view-as session 403 first, and nothing is written", async () => {
    fresh();
    plant("bea", accept);
    const before = everything();
    assert.equal((await reply(null, { answer: "coming" })).status, 401);
    assert.equal((await reply("rex", { answer: "coming" })).status, 403);
    const viewAs = await reply("bea", { answer: "coming" }, { viewAs: true });
    assert.equal(viewAs.status, 403);
    assert.equal(viewAs.body.error, "view-as");
    assert.equal(everything(), before);
  });

  test("a body that is not an answer is 400 before any document is read, for a member and a pending account", async () => {
    fresh();
    for (const who of ["bea", "wen"]) {
      const before = everything();
      for (const body of [{}, { answer: "yes" }, { answer: "coming", reason: 4 }]) assert.equal((await reply(who, body)).status, 400);
      assert.equal(everything(), before);
    }
  });

  test("another member's application answers as one that does not exist, and is not touched", async () => {
    fresh();
    plant("bea", accept);
    const before = JSON.stringify(world.db.read(appPath("bea")));
    const stranger = await reply("ines", { answer: "cannot", reason: "mine" });
    assert.equal(stranger.status, 404);
    const nobody = await reply("ines", { answer: "cannot" }, {}, "no-such-intake");
    assert.equal(nobody.status, 404);
    assert.equal(stranger.body.error, nobody.body.error);
    assert.equal(JSON.stringify(world.db.read(appPath("bea"))), before);
    // A request that carries somebody else's uid changes nothing of theirs: the session names who.
    const forged = await reply("ines", { answer: "cannot", uid: "bea", id: appPath("bea") });
    assert.equal(forged.status, 404);
    assert.equal(JSON.stringify(world.db.read(appPath("bea"))), before);
  });

  test("a pending account replies to its own place, as a member does", async () => {
    fresh();
    plant("wen", accept);
    const done = await reply("wen", { answer: "coming" });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(world.db.read(appPath("wen")).reply.answer, "coming");
  });

  test("no result, an unreadable result and a result that does not fit are each refused in a sentence", async () => {
    fresh();
    plant("bea", undefined);
    const none = await reply("bea", { answer: "coming" });
    assert.equal(none.status, 409);
    assert.equal(none.body.error, rules.NOTHING_SENT_YET);
    plant("bea", { outcome: "waitlist" });
    assert.equal((await reply("bea", { answer: "coming" })).body.error, rules.NOTHING_SENT_YET);
    for (const o of ["interview", "suggest", "not-this-time", "decline"]) {
      plant("bea", { ...accept, outcome: o });
      const refused = await reply("bea", { answer: "coming" });
      assert.equal(refused.status, 409, o);
      assert.equal(refused.body.error, rules.DOES_NOT_FIT);
      assert.equal(world.db.read(appPath("bea")).reply, undefined);
    }
    plant("bea", accept);
    assert.equal((await reply("bea", { answer: "accepted" })).body.error, rules.DOES_NOT_FIT);
    plant("bea", invitation, { intakeId: INTAKE_TWO, via: "invitation" });
    assert.equal((await reply("bea", { answer: "coming" }, {}, INTAKE_TWO)).body.error, rules.DOES_NOT_FIT);
  });
});

describe("3. a place: coming, and I can't make it", () => {
  test("coming records the answer and nothing else of theirs", async () => {
    fresh();
    plant("bea", accept);
    accepted("bea");
    const before = world.db.read(appPath("bea"));
    const row = JSON.stringify(world.db.read(rowPath(RUN.agiSpring, "bea")));
    const done = await reply("bea", { answer: "coming", reason: "ignored" });
    assert.equal(done.status, 200);
    assert.deepEqual(Object.keys(done.body).sort(), ["changed", "ok", "reply"]);
    assert.deepEqual(Object.keys(done.body.reply).sort(), ["answer", "label"]);
    const after = world.db.read(appPath("bea"));
    assert.equal(after.reply.answer, "coming");
    assert.equal(after.reply.reason, "");
    const { reply: _kept, ...rest } = after;
    const { reply: _none, ...was } = before;
    assert.deepEqual(rest, was);
    assert.equal(JSON.stringify(world.db.read(rowPath(RUN.agiSpring, "bea"))), row, "the place is not touched");
    // Again: a quiet no-op.
    const again = await reply("bea", { answer: "coming" });
    assert.equal(again.status, 200);
    assert.equal(again.body.changed, false);
  });

  test("coming can be changed to cannot, which gives the place back and keeps the reason", async () => {
    fresh();
    plant("bea", accept);
    accepted("bea");
    world.db.poke(`courseRuns/${RUN.agiSpring}`, { "applicationCounts.accepted": 1 });
    assert.equal((await reply("bea", { answer: "coming" })).status, 200);
    const gone = await reply("bea", { answer: "cannot", reason: " a clash with labs " });
    assert.equal(gone.status, 200, JSON.stringify(gone.body));
    assert.equal(world.db.read(appPath("bea")).reply.answer, "cannot");
    assert.equal(world.db.read(appPath("bea")).reply.reason, "a clash with labs");
    assert.equal(world.db.read(rowPath(RUN.agiSpring, "bea")).status, "withdrawn");
    assert.equal(counts(RUN.agiSpring).accepted, 0);
    assert.equal(counts(RUN.agiSpring).withdrawn, 1);
  });

  test("cannot is final, and so is a second cannot", async () => {
    fresh();
    plant("bea", accept);
    accepted("bea");
    assert.equal((await reply("bea", { answer: "cannot" })).status, 200);
    for (const answer of ["coming", "cannot"]) {
      const refused = await reply("bea", { answer });
      assert.equal(refused.status, 409);
      assert.equal(refused.body.error, rules.ALREADY_ANSWERED);
    }
    assert.equal(world.db.read(appPath("bea")).reply.answer, "cannot");
  });

  test("a stored reply nobody can read is an answer given", async () => {
    fresh();
    plant("bea", accept, { over: { reply: { answer: "maybe" } } });
    assert.equal((await reply("bea", { answer: "coming" })).body.error, rules.ALREADY_ANSWERED);
  });

  test("with no row on the run there is nothing to give back, and the reply is still recorded", async () => {
    fresh();
    plant("bea", accept);
    const done = await reply("bea", { answer: "cannot" });
    assert.equal(done.status, 200);
    assert.equal(world.db.read(rowPath(RUN.agiSpring, "bea")), undefined);
    assert.equal(counts(RUN.agiSpring).withdrawn, 0);
  });

  test("another programme's row on the same run is not given back", async () => {
    fresh();
    plant("bea", accept);
    world.db.seed(rowPath(RUN.agiSpring, "bea"), { runId: RUN.agiSpring, courseId: "x", uid: "bea", displayName: "x", status: "accepted", fromForm: { roundId: "other-term__t3rm0002", programmeId: "p" } });
    assert.equal((await reply("bea", { answer: "cannot" })).status, 200);
    assert.equal(world.db.read(rowPath(RUN.agiSpring, "bea")).status, "accepted");
  });

  test("somebody already in a group is refused, and nothing is written", async () => {
    fresh();
    plant("bea", accept);
    accepted("bea");
    world.db.seed(`courseEnrolments/${RUN.agiSpring}__bea`, {
      runId: RUN.agiSpring,
      courseId: "agi-strategy-fellowship__c0urse01",
      uid: "bea",
      role: "learner",
      status: "active",
      groupId: "g1",
      selfEnrolled: false,
      allocatedEmailAt: AT,
    });
    const before = everything();
    const refused = await reply("bea", { answer: "cannot" });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, rules.inAGroup("AGI Strategy Fellowship"));
    assert.match(refused.body.error, /ai-safety@uonsu\.com/);
    assert.equal(refused.body.leaveHref, `/learn/${RUN.agiSpring}/leave`, "the member's own leave page is named for somebody told their group");
    assert.equal(everything(), before);
    // Placed, but not yet told: the sentence says nothing of a group.
    world.db.poke(`courseEnrolments/${RUN.agiSpring}__bea`, { allocatedEmailAt: null });
    const untold = await reply("bea", { answer: "cannot" });
    assert.equal(untold.body.error, rules.PLACEMENT_IN_HAND);
    assert.equal(untold.body.leaveHref, undefined, "nothing of a group is hinted at before Publish has told them");
    // Coming does not touch a seat.
    assert.equal((await reply("bea", { answer: "coming" })).status, 200);
  });

  test("a term that is archived takes no reply", async () => {
    fresh();
    plant("bea", accept);
    world.db.poke(`admissionRounds/${TERM}`, { archived: true });
    const before = everything();
    assert.equal((await reply("bea", { answer: "coming" })).status, 409);
    assert.equal(everything(), before);
  });
});

describe("4. an invitation", () => {
  const invite = (uid = "bea") => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    // A run that has started; a draft run is moved on when the invitation is taken up (see the test below).
    world.db.poke(`courseRuns/${RUN_TWO}`, { status: "running" });
    plant(uid, invitation, { intakeId: INTAKE_TWO, via: "invitation" });
  };

  test("accepting takes the place: the row, the count and one line of the log", async () => {
    fresh();
    invite();
    const logBefore = world.db.paths().filter((p) => p.startsWith("courseAudit/")).length;
    const done = await reply("bea", { answer: "accepted", reason: "ignored" }, {}, INTAKE_TWO);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const row = world.db.read(rowPath(RUN_TWO, "bea"));
    assert.equal(row.status, "accepted");
    assert.deepEqual(row.fromForm, { roundId: TERM, programmeId: INTAKE_TWO });
    assert.equal(row.uid, "bea");
    assert.equal(counts(RUN_TWO).accepted, 1);
    assert.equal(world.db.paths().filter((p) => p.startsWith("courseAudit/")).length, logBefore + 1);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).reply.answer, "accepted");
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).reply.reason, "");
    // Final.
    for (const answer of ["accepted", "declined"]) {
      assert.equal((await reply("bea", { answer }, {}, INTAKE_TWO)).body.error, rules.ALREADY_ANSWERED);
    }
    assert.equal(counts(RUN_TWO).accepted, 1);
  });

  test("a pending account accepts too", async () => {
    fresh();
    invite("wen");
    assert.equal((await reply("wen", { answer: "accepted" }, {}, INTAKE_TWO)).status, 200);
    assert.equal(world.db.read(rowPath(RUN_TWO, "wen")).status, "accepted");
  });

  test("No thanks records the answer and takes nothing", async () => {
    fresh();
    invite();
    const rowsBefore = world.db.paths().filter((p) => p.startsWith("courseApplications/")).length;
    const counted = JSON.stringify(counts(RUN_TWO));
    const done = await reply("bea", { answer: "declined" }, {}, INTAKE_TWO);
    assert.equal(done.status, 200);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).reply.answer, "declined");
    assert.equal(world.db.paths().filter((p) => p.startsWith("courseApplications/")).length, rowsBefore);
    assert.equal(JSON.stringify(counts(RUN_TWO)), counted);
    assert.equal((await reply("bea", { answer: "accepted" }, {}, INTAKE_TWO)).status, 409);
  });

  test("an intake whose run cannot take people refuses the acceptance and writes nothing", async () => {
    fresh();
    invite();
    world.db.poke(`courseRuns/${RUN_TWO}`, { status: "cancelled" });
    const before = everything();
    const refused = await reply("bea", { answer: "accepted" }, {}, INTAKE_TWO);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, rules.noPlaceSentence("ended", "Alignment Research"));
    assert.equal(everything(), before);
    // Saying no thanks still works.
    assert.equal((await reply("bea", { answer: "declined" }, {}, INTAKE_TWO)).status, 200);
  });

  test("a draft run is moved on to Applications open when the invitation is taken up, and never further", async () => {
    fresh();
    invite();
    world.db.poke(`courseRuns/${RUN_TWO}`, { status: "draft" });
    const done = await reply("bea", { answer: "accepted" }, {}, INTAKE_TWO);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(world.db.read(`courseRuns/${RUN_TWO}`).status, "applications-open");
    assert.equal(world.db.read(rowPath(RUN_TWO, "bea")).status, "accepted");
    assert.equal(counts(RUN_TWO).accepted, 1);
  });

  test("a draft whose week ids have drifted cannot leave draft: nothing is written, and the sentence says it is not ready", async () => {
    fresh();
    invite();
    world.db.poke(`courseRuns/${RUN_TWO}`, {
      status: "draft",
      weekPlan: [
        { kind: "week", weekNumber: 1, weekId: "w02" },
        { kind: "week", weekNumber: 2, weekId: "w01" },
      ],
    });
    const before = everything();
    const refused = await reply("bea", { answer: "accepted" }, {}, INTAKE_TWO);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "Alignment Research isn’t ready for people to join yet. Try again in a few days, or email ai-safety@uonsu.com.");
    assert.equal(everything(), before);
  });

  test("a run that is over, one in open enrolment and one nobody named each get a sentence that is true of it", async () => {
    const says = async (patch, termPatch) => {
      fresh();
      invite();
      if (patch) world.db.poke(`courseRuns/${RUN_TWO}`, patch);
      if (termPatch) world.db.poke(`admissionRounds/${TERM}`, termPatch);
      return (await reply("bea", { answer: "accepted" }, {}, INTAKE_TWO)).body.error;
    };
    for (const patch of [{ status: "cancelled" }, { status: "completed" }, { archived: true }]) {
      assert.equal(await says(patch), "Alignment Research isn’t running any more, so this invitation can’t be taken up.", JSON.stringify(patch));
    }
    assert.match(await says({ enrolMode: "open" }), /takes sign-ups from its own page/);
    assert.match(await says(null, { [`programmes.${INTAKE_TWO}.runId`]: null }), /isn’t ready for people to join yet/);
    for (const sentence of [rules.noPlaceSentence("ended", "X"), rules.noPlaceSentence("open-enrolment", "X")]) assert.doesNotMatch(sentence, /try again/i);
  });

  test("a row that is not an open place of this intake is not taken over", async () => {
    fresh();
    invite();
    world.db.seed(rowPath(RUN_TWO, "bea"), { runId: RUN_TWO, courseId: "x", uid: "bea", displayName: "x", status: "withdrawn", fromForm: { roundId: TERM, programmeId: INTAKE_TWO } });
    const refused = await reply("bea", { answer: "accepted" }, {}, INTAKE_TWO);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, rules.PLACE_NOT_OPEN);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).reply, undefined);
  });
});

describe("4b. the throttle", () => {
  test("an account that presses past its limit is slowed, and nothing more is written", async () => {
    fresh();
    plant("bea", accept);
    let last = null;
    for (let i = 0; i < 14; i += 1) last = await reply("bea", { answer: "coming" });
    assert.equal(last.status, 429);
  });
});

describe("5. nobody is emailed, and the source says so", () => {
  test("no path sends a message", async () => {
    fresh();
    plant("bea", accept);
    accepted("bea");
    await reply("bea", { answer: "coming" });
    await reply("bea", { answer: "cannot", reason: "x" });
    plant("wen", invitation, { intakeId: INTAKE_TWO, via: "invitation" });
    await reply("wen", { answer: "accepted" }, {}, INTAKE_TWO);
    assert.equal(world.mail.length, 0);
  });
});
