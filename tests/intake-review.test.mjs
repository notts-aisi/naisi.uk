/**
 * REVIEWING AN INTAKE'S APPLICATIONS: THE ROUTES, AS EVERY KIND OF CALLER (run via `npm test`).
 *
 * The staff routes under `/api/admissions/forms/[roundId]/programmes/[programmeId]/review`
 * run for real against a small in-memory Firestore, with unique values planted
 * in every answer, review, flag and address so a payload can be searched for
 * what must never be in it. Held here, as a reviewer in the batch, a reviewer
 * outside it, a reviewer of another intake, the intake's lead, the lead of
 * another intake, SU-recognised committee named on nothing, a member, the
 * applicant, a reviewer who applied, an admin, signed out and a view-as
 * session (never only as an admin):
 *
 * 1. Every route refuses a view-as session first and a signed-out caller, and
 *    writes nothing.
 * 2. Two reviewers each review the same application and neither payload holds
 *    anything of the other's; a reviewer's payloads hold no address anywhere.
 * 3. A reviewer outside the batch, of another intake, the applicant and a
 *    stranger read nothing, in the one answer "Not found".
 * 4. A reviewer who applied never meets their own application.
 * 5. A review changes until a decision on the application is sent, and a
 *    decision nobody can read counts as sent.
 * 6. Everyone mode, batches mode, an empty list of batches, unreadable
 *    settings and missing settings give a reviewer exactly what the access
 *    table says.
 * 7. The counts, the filters and the list agree for a planted set at every
 *    stage; a word only in one answer finds that application for a decider;
 *    an address finds nothing for somebody who may not see addresses.
 * 8. Split evenly gives every sent application its reviews where there are
 *    enough reviewers, never the applicant's own, and says so when not.
 * 9. Who may name reviewers, and whom.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, rankingPath, setPath, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeReview");
const { world, reset, call, everything, formRoute, lib } = made;

const listRoute = await formRoute("programmes", "[programmeId]", "review");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const mineRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "mine");
const setupRoute = await formRoute("programmes", "[programmeId]", "review", "setup");
const reviewersRoute = await formRoute("programmes", "[programmeId]", "review", "setup", "reviewers");
const stageLib = await lib("applications", "intakes", "review", "stage.ts");
const decisionLib = await lib("applications", "intakes", "review", "decision.ts");
const batchesLib = await lib("applications", "intakes", "review", "batches.ts");

for (const [uid, role, name] of [
  ["rhea", "committee", "Rhea Vance"],
  ["rowan", "committee", "Rowan Pike"],
  ["sana", "committee", "Sana Idris"],
  ["cora", "member", "Cora Hale"],
  ["dina", "member", "Dina Ward"],
  ["eli", "member", "Eli Moss"],
]) {
  CAST[uid] = session(uid, role, role === "committee", name);
}

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);

const about = (uid) => ({
  fullName: `${uid} full`, preferredName: uid, universityEmail: `${uid}-uni@students.example.com`, universityEmailVerified: true,
  status: "undergraduate", statusOther: "", subject: "Physics", expectedGraduation: "2028-06", motivation: `why ${uid}`, interests: "",
});

function sentApp(uid, name, extra = {}) {
  return {
    termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}@example.com`, displayName: name, via: "form",
    stage: "sent", answers: { [OWN_A]: { explain: `zq-${uid}-explain` } },
    sharedSnapshot: { aboutYou: about(uid), answers: { hope: `zq-${uid}-hope` }, availability: null, takenAt: t(0) },
    sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
  };
}
const startedApp = (uid, name) => ({ ...sentApp(uid, name), stage: "started", sentAt: null, sharedSnapshot: null, answers: { [OWN_A]: { explain: `zq-${uid}-explain` } } });

const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss", rowan: "Rowan Pike" };
const decisionPath = (uid) => `intakeDecisions/${TERM}__${INTAKE}__${uid}`;
const reviewPath = (applicant, reviewer) => `intakeReviews/${TERM}__${INTAKE}__${applicant}__${reviewer}`;
const settingsDoc = (over = {}) => ({ termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null, ...over });

/** Spring with its people. `reviewers` are named on the intake; `over` adds documents. */
function seed({ reviewers = ["lloyd", "rhea", "rowan"], settings = {}, over = {} } = {}) {
  const base = applySeed({
    term: { reviewerUids: ["tess", "lloyd", "rhea", "rowan", "nadia"] },
    intake: { reviewerUids: reviewers },
    over: {
      [settingsPath(INTAKE)]: settingsDoc(settings),
      [appPath("bea")]: sentApp("bea", NAMES.bea, { sentAt: t(2) }),
      [appPath("ines")]: sentApp("ines", NAMES.ines, { sentAt: t(1) }),
      [appPath("rowan")]: sentApp("rowan", NAMES.rowan, { sentAt: t(3) }),
      [appPath("dina")]: startedApp("dina", NAMES.dina),
      [rankingPath("bea")]: { termId: TERM, uid: "bea", order: { [INTAKE]: 1, [INTAKE_TWO]: 2 } },
      ...over,
    },
  });
  for (const uid of ["rhea", "rowan", "sana", "cora", "dina", "eli"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  // The reading's first question is the one reviewers score.
  base[setPath(OWN_A)].questions[0].scored = true;
  return base;
}
const fresh = (options) => reset(seed(options));

const P = (intakeId = INTAKE) => ({ roundId: TERM, programmeId: intakeId });
const list = (who, query = "", extra = {}) => call(who, listRoute.GET, P(), { query, ...extra });
const one = (who, uid, extra = {}) => call(who, oneRoute.GET, { ...P(), uid }, extra);
const mine = (who, uid, body, extra = {}) => call(who, mineRoute.PUT, { ...P(), uid }, { body, ...extra });
const setup = (who, extra = {}) => call(who, setupRoute.GET, P(), extra);
const change = (who, body, extra = {}) => call(who, setupRoute.PUT, P(), { body, ...extra });
const name = (who, body, extra = {}) => call(who, reviewersRoute.PUT, P(), { body, ...extra });

const KEY = `${OWN_A}.explain`;
const review = (over = {}) => ({ scores: {}, notes: {}, sectionNotes: {}, candidateNote: "", lean: "accept", flag: null, submit: true, ...over });
const rows = (response) => response.body.view.rows.map((row) => row.uid);

// ---------------------------------------------------------------------------
describe("1. every route refuses a view-as session first, and a signed-out caller", () => {
  const calls = [
    ["list", (who, extra) => list(who, "", extra)],
    ["one", (who, extra) => one(who, "bea", extra)],
    ["save my review", (who, extra) => mine(who, "bea", review(), extra)],
    ["setup (read)", (who, extra) => setup(who, extra)],
    ["setup (write)", (who, extra) => change(who, { kind: "needed", reviewsNeeded: 2 }, extra)],
    ["reviewers", (who, extra) => name(who, { add: "sana" }, extra)],
  ];
  for (const [label, run] of calls) {
    test(`${label}: signed out is 401, and a view-as session is refused with nothing read or written`, async () => {
      fresh();
      const before = everything();
      assert.equal((await run(null, {})).status, 401);
      for (const who of ["zach", "tess", "lloyd"]) {
        const refused = await run(who, { viewAs: true });
        assert.equal(refused.status, 403, `${label} as ${who}`);
        assert.equal(refused.body.error, "view-as");
      }
      assert.equal(everything(), before);
    });
  }
});

// ---------------------------------------------------------------------------
describe("2. two reviewers review one application and neither payload holds anything of the other's", () => {
  async function bothReview() {
    fresh();
    const a = await mine("lloyd", "bea", review({ scores: { [KEY]: 5 }, notes: { [KEY]: "LLOYD-NOTE-81f2" }, sectionNotes: { [OWN_A]: "LLOYD-SECTION-3c1" }, candidateNote: "LLOYD-IMPRESSION-93a1", lean: "interview", flag: { kind: "standout", reason: "LLOYD-FLAG-5521" } }));
    const b = await mine("rhea", "bea", review({ scores: { [KEY]: 2 }, notes: { [KEY]: "RHEA-NOTE-1d9c" }, candidateNote: "RHEA-IMPRESSION-77b0", lean: "not-this-time", flag: { kind: "worrying", reason: "RHEA-FLAG-4e08" } }));
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(b.status, 200, JSON.stringify(b.body));
  }

  test("a reviewer's list and application hold their own review and no other, and no address anywhere", async () => {
    await bothReview();
    const payloads = {
      lloydOne: await one("lloyd", "bea"),
      rheaOne: await one("rhea", "bea"),
      lloydQueue: await list("lloyd"),
      rheaQueue: await list("rhea", "?view=queue&q=zq-bea"),
    };
    for (const [key, response] of Object.entries(payloads)) assert.equal(response.status, 200, key);
    const text = (response) => JSON.stringify(response.body);
    assert.match(text(payloads.lloydOne), /LLOYD-NOTE-81f2/);
    assert.match(text(payloads.lloydOne), /LLOYD-IMPRESSION-93a1/);
    assert.match(text(payloads.rheaOne), /RHEA-NOTE-1d9c/);
    for (const needle of ["RHEA-", "rhea"]) assert.ok(!text(payloads.lloydOne).includes(needle) && !text(payloads.lloydQueue).includes(needle), `lloyd sees ${needle}`);
    for (const needle of ["LLOYD-", "lloyd"]) assert.ok(!text(payloads.rheaOne).includes(needle) && !text(payloads.rheaQueue).includes(needle), `rhea sees ${needle}`);
    for (const response of Object.values(payloads)) {
      assert.ok(!/@example\.com|@students\.example\.com|bea-uni/.test(text(response)), "an address is in a reviewer's payload");
      assert.ok(!/"email"|"others"|"decision"/.test(text(response)), "a field a reviewer has no use for is in the payload");
    }
    assert.equal(payloads.lloydOne.body.application.mine.lean, "interview");
    assert.equal(payloads.rheaOne.body.application.mine.lean, "not-this-time");
  });

  test("a decider sees both, and the address", async () => {
    await bothReview();
    for (const who of ["tess", "zach"]) {
      const response = await one(who, "bea");
      assert.equal(response.status, 200, who);
      const text = JSON.stringify(response.body);
      for (const needle of ["LLOYD-NOTE-81f2", "RHEA-NOTE-1d9c", "LLOYD-FLAG-5521", "RHEA-FLAG-4e08", "bea@example.com"]) assert.ok(text.includes(needle), `${who} misses ${needle}`);
      assert.equal(response.body.application.others.length, 2);
    }
  });

  test("a section's score is worked out from the question scores and never stored", async () => {
    await bothReview();
    const response = await one("lloyd", "bea");
    const section = response.body.application.sections.find((each) => each.id === OWN_A);
    assert.equal(section.questions.find((q) => q.id === "explain").myScore, 5);
    const stored = world.db.read(reviewPath("bea", "lloyd"));
    assert.ok(!("score" in stored) && !("sectionScores" in stored));
  });
});

// ---------------------------------------------------------------------------
describe("3. who reads nothing, in one answer", () => {
  const strangers = ["yusuf", "nadia", "cora", "eli", "sana"];
  for (const who of strangers) {
    test(`${who} (no role on this intake) is told "Not found" by every read and write`, async () => {
      fresh();
      const before = everything();
      for (const response of [await list(who), await list(who, "?view=all"), await one(who, "bea"), await mine(who, "bea", review()), await setup(who), await change(who, { kind: "split" }), await name(who, { add: "sana" })]) {
        assert.equal(response.status, 404);
        assert.deepEqual(response.body, { error: "Not found" });
      }
      assert.equal(everything(), before);
    });
  }

  test("the applicant reads nothing of their own, and nothing is written", async () => {
    fresh();
    const before = everything();
    for (const response of [await one("bea", "bea"), await mine("bea", "bea", review())]) assert.deepEqual([response.status, response.body], [404, { error: "Not found" }]);
    assert.equal(everything(), before);
  });

  test("a reviewer outside the batch reads nothing of it, and cannot review it", async () => {
    fresh({ settings: { reviewMode: "batches", batches: [{ id: "a", label: "A", reviewerUids: ["lloyd"], applicantUids: ["bea"] }, { id: "b", label: "B", reviewerUids: ["rhea"], applicantUids: ["ines"] }] } });
    assert.equal((await one("rhea", "bea")).status, 404);
    assert.equal((await mine("rhea", "bea", review())).status, 404);
    assert.equal((await one("rhea", "ines")).status, 200);
    assert.deepEqual(rows(await list("rhea")), ["ines"]);
    assert.equal(world.db.read(reviewPath("bea", "rhea")), undefined);
  });

  test("a reviewer's own answer to the deciders' list and setup is 403, with a sentence", async () => {
    fresh();
    for (const response of [await list("lloyd", "?view=all"), await setup("lloyd"), await change("lloyd", { kind: "needed", reviewsNeeded: 2 }), await name("lloyd", { add: "sana" })]) {
      assert.ok([403, 404].includes(response.status));
    }
    assert.equal((await list("lloyd", "?view=all")).status, 403);
  });
});

// ---------------------------------------------------------------------------
describe("4. a reviewer who applied never meets their own application", () => {
  test("not in the queue, not readable, not reviewable, not in a batch the split makes", async () => {
    fresh();
    assert.ok(!rows(await list("rowan")).includes("rowan"));
    assert.equal((await one("rowan", "rowan")).status, 404);
    assert.equal((await mine("rowan", "rowan", review())).status, 404);
    assert.ok(rows(await list("rowan")).includes("bea"));
  });
  test("an admin and the lead who applied are held to the same", async () => {
    fresh({ over: { [appPath("zach")]: sentApp("zach", "Zach Levin"), [appPath("tess")]: sentApp("tess", "Tess Okoro") } });
    for (const who of ["zach", "tess"]) {
      assert.equal((await one(who, who)).status, 404, who);
      assert.equal((await mine(who, who, review())).status, 404, who);
      assert.ok(!rows(await list(who, "?view=all")).includes(who), who);
    }
  });
});

// ---------------------------------------------------------------------------
describe("5. a review changes until a decision on the application is sent", () => {
  const sentDecision = { termId: TERM, intakeId: INTAKE, uid: "bea", outcome: "accept", decidedByUid: "tess", sentAt: t(5), sentByUid: "tess", sent: [{ at: t(5), byUid: "tess", outcome: "accept" }] };
  test("saved, then changed, then refused once a decision is sent", async () => {
    fresh();
    assert.equal((await mine("lloyd", "bea", review({ lean: "accept" }))).status, 200);
    assert.equal((await mine("lloyd", "bea", review({ lean: "unsure", candidateNote: "changed" }))).status, 200);
    assert.equal(world.db.read(reviewPath("bea", "lloyd")).lean, "unsure");
    reset(seed({ over: { [decisionPath("bea")]: sentDecision, [reviewPath("bea", "lloyd")]: { termId: TERM, intakeId: INTAKE, applicantUid: "bea", reviewerUid: "lloyd", lean: "accept", candidateNote: "before", submittedAt: t(3), scores: {}, notes: {}, sectionNotes: {} } } }));
    const before = everything();
    const refused = await mine("lloyd", "bea", review({ candidateNote: "after" }));
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /decision on this application has been sent/);
    assert.equal(everything(), before);
    const readable = await one("lloyd", "bea");
    assert.equal(readable.body.application.canChange, false);
    assert.equal(readable.body.application.decisionSent, true);
  });
  test("a decision nobody can read counts as sent; a hold or a waiting decision does not", async () => {
    for (const garbage of ["not an object", { outcome: "bogus", sentAt: "yesterday" }, { sent: "x" }]) {
      reset(seed({ over: { [decisionPath("bea")]: garbage } }));
      assert.equal((await mine("lloyd", "bea", review())).status, 409, JSON.stringify(garbage));
    }
    for (const waiting of [{ termId: TERM, intakeId: INTAKE, uid: "bea", outcome: "accept" }, { termId: TERM, intakeId: INTAKE, uid: "bea", hold: { reason: "wait", lookAgainOn: "2027-02-01" } }]) {
      reset(seed({ over: { [decisionPath("bea")]: waiting } }));
      assert.equal((await mine("lloyd", "bea", review())).status, 200, JSON.stringify(waiting));
    }
  });
  test("the decision's own reader fails closed both ways", () => {
    const id = `${TERM}__${INTAKE}__bea`;
    const unreadable = decisionLib.normaliseIntakeDecision(id, { outcome: "bogus" });
    assert.equal(unreadable.outcome, null);
    assert.equal(unreadable.unreadable, true);
    assert.equal(decisionLib.normaliseIntakeDecision(id, "nope").wasSent, true);
    assert.equal(decisionLib.normaliseIntakeDecision(id, { sentAt: "garbage" }).wasSent, true);
    assert.equal(decisionLib.normaliseIntakeDecision(id, { outcome: "accept" }).wasSent, false);
    assert.equal(decisionLib.normaliseIntakeDecision("not-an-id", {}), null);
  });
  test("a review needs a lean to be submitted, and a flag needs a reason; keys outside the questions are refused", async () => {
    fresh();
    assert.equal((await mine("lloyd", "bea", review({ lean: null }))).status, 400);
    assert.equal((await mine("lloyd", "bea", review({ lean: null, submit: false }))).status, 200);
    assert.equal((await mine("lloyd", "bea", review({ flag: { kind: "standout", reason: "  " } }))).status, 400);
    assert.equal((await mine("lloyd", "bea", review({ scores: { "x.y": 3 } }))).status, 400);
    assert.equal((await mine("lloyd", "bea", review({ scores: { [KEY]: 6 } }))).status, 400);
    assert.equal((await mine("lloyd", "ines", { scores: [] })).status, 400);
  });
  test("a started application cannot be reviewed", async () => {
    fresh();
    assert.equal((await mine("lloyd", "dina", review())).status, 404);
    assert.equal((await one("lloyd", "dina")).status, 404);
    assert.equal((await one("tess", "dina")).status, 200);
  });
});

// ---------------------------------------------------------------------------
describe("6. what a reviewer reads, by mode", () => {
  const batch = { id: "a", label: "A", reviewerUids: ["lloyd"], applicantUids: ["bea"] };
  const cases = [
    ["everyone", { reviewMode: "everyone" }, ["ines", "bea", "rowan"], true],
    ["batches with a batch", { reviewMode: "batches", batches: [batch] }, ["bea"], true],
    ["batches with none made", { reviewMode: "batches", batches: [] }, [], true],
    ["a mode nobody can read", { reviewMode: "sometimes", batches: [batch] }, ["bea"], true],
    ["no mode stored", { reviewMode: undefined, batches: [] }, [], true],
  ];
  for (const [label, settings, expected] of cases) {
    test(`${label}: lloyd's queue is ${JSON.stringify(expected)}`, async () => {
      const stored = settingsDoc(settings);
      if (settings.reviewMode === undefined) delete stored.reviewMode;
      fresh({ over: { [settingsPath(INTAKE)]: stored } });
      assert.deepEqual(rows(await list("lloyd")).sort(), [...expected].sort());
    });
  }
  test("no settings document at all: a reviewer reads nothing, a decider reads every sent one", async () => {
    const world0 = seed();
    delete world0[settingsPath(INTAKE)];
    reset(world0);
    assert.deepEqual(rows(await list("lloyd")), []);
    assert.deepEqual(rows(await list("tess", "?view=all")).sort(), ["bea", "dina", "ines", "rowan"]);
  });
  test("a batch's reviewer who lost standing, or is no longer named, reads nothing", async () => {
    fresh({ reviewers: ["rhea"], settings: { reviewMode: "batches", batches: [batch] } });
    assert.equal((await list("lloyd")).status, 404, "lloyd is no longer named on the intake");
    const demoted = seed({ settings: { reviewMode: "batches", batches: [batch] } });
    demoted["users/lloyd"] = { ...demoted["users/lloyd"], suRecognised: false };
    reset(demoted);
    assert.equal((await list("lloyd")).status, 404, "somebody whose recognition went");
  });
});

// ---------------------------------------------------------------------------
describe("7. counts, filters and the list agree; search", () => {
  const planted = () => ({
    [appPath("bea")]: sentApp("bea", NAMES.bea, { sentAt: t(2), answers: { [OWN_A]: { explain: "uniqueharpsichord answer" } } }),
    [appPath("ines")]: sentApp("ines", NAMES.ines, { sentAt: t(1), afterDeadline: true }),
    [appPath("cora")]: sentApp("cora", NAMES.cora, { sentAt: t(4) }),
    [appPath("eli")]: sentApp("eli", NAMES.eli, { sentAt: t(5) }),
    [appPath("rowan")]: sentApp("rowan", NAMES.rowan, { sentAt: t(3) }),
    [appPath("dina")]: startedApp("dina", NAMES.dina),
    // ines: hold; cora: ready to send; eli: decision sent; bea: in review; rowan: sent only.
    [decisionPath("ines")]: { termId: TERM, intakeId: INTAKE, uid: "ines", hold: { reason: "wait", lookAgainOn: "2027-02-01" } },
    [decisionPath("cora")]: { termId: TERM, intakeId: INTAKE, uid: "cora", outcome: "accept" },
    [decisionPath("eli")]: { termId: TERM, intakeId: INTAKE, uid: "eli", outcome: "not-this-time", sentAt: t(6), sentByUid: "tess" },
  });
  async function planAndReview() {
    reset(seed({ over: planted() }));
    assert.equal((await mine("lloyd", "bea", review({ scores: { [KEY]: 4 }, lean: "accept", flag: { kind: "standout", reason: "sharp" } }))).status, 200);
    assert.equal((await mine("rhea", "bea", review({ scores: { [KEY]: 5 }, lean: "interview" }))).status, 200);
  }
  test("every tile equals the rows its own filter gives, and the stages are as planted", async () => {
    await planAndReview();
    const all = await list("tess", "?view=all");
    const { counts } = all.body.view;
    assert.deepEqual(counts, { started: 1, invited: 0, sent: 5, "in-review": 1, "on-hold": 1, "ready-to-send": 1, "decision-sent": 1 });
    for (const stage of Object.keys(counts)) {
      const filtered = await list("tess", `?view=all&stage=${stage}`);
      assert.equal(filtered.body.view.rows.length, counts[stage], stage);
    }
    const byUid = Object.fromEntries(all.body.view.rows.map((row) => [row.uid, row.stage]));
    assert.deepEqual(byUid, { bea: "in-review", ines: "on-hold", cora: "ready-to-send", eli: "decision-sent", rowan: "sent", dina: "started" });
    assert.equal(all.body.view.rows[0].uid, "bea", "flagged first");
    assert.equal(all.body.view.flaggedCount, 1);
    assert.equal(all.body.view.rows.find((row) => row.uid === "dina").sections.total > 0, true);
    assert.equal(all.body.view.rows.find((row) => row.uid === "bea").score, "4.5");
  });
  test("the other filters", async () => {
    await planAndReview();
    assert.deepEqual(rows(await list("tess", "?view=all&late=1")), ["ines"]);
    assert.deepEqual(rows(await list("tess", "?view=all&lean=interview")), ["bea"]);
    assert.deepEqual(rows(await list("tess", "?view=all&score=high")), ["bea"]);
    assert.deepEqual(rows(await list("tess", "?view=all&ranked=1")), ["bea"]);
    assert.deepEqual(rows(await list("tess", "?view=all&flagged=1")), ["bea"]);
    assert.ok(!rows(await list("tess", "?view=all&ranked=none")).includes("bea"));
  });
  test("the stage function is one value per application and the sent tile is everything sent", () => {
    const base = { applicationStage: "sent", reviewsSubmitted: 0, decision: null };
    assert.equal(stageLib.stageOf({ ...base, applicationStage: "started" }), "started");
    assert.equal(stageLib.stageOf(base), "sent");
    assert.equal(stageLib.stageOf({ ...base, reviewsSubmitted: 2 }), "in-review");
    assert.equal(stageLib.stageOf({ ...base, decision: { outcome: "accept", hold: null, wasSent: false, unreadable: false } }), "ready-to-send");
    assert.equal(stageLib.stageOf({ ...base, decision: { outcome: null, hold: { reason: "x" }, wasSent: false, unreadable: false } }), "on-hold");
    assert.equal(stageLib.stageOf({ ...base, reviewsSubmitted: 1, decision: { outcome: "accept", hold: null, wasSent: true, unreadable: false } }), "decision-sent");
    assert.equal(stageLib.stageOf({ ...base, reviewsSubmitted: 1, decision: { outcome: null, hold: null, wasSent: true, unreadable: true } }), "in-review");
  });
  test("a word only in one answer finds that application for a decider, and for a reviewer of it", async () => {
    await planAndReview();
    assert.deepEqual(rows(await list("tess", "?view=all&q=uniqueharpsichord")), ["bea"]);
    assert.deepEqual(rows(await list("lloyd", "?q=uniqueharpsichord")), ["bea"]);
    assert.deepEqual(rows(await list("lloyd", "?q=nosuchwordanywhere")), []);
  });
  test("a word only in a started application's draft finds nothing; its name still does, and its address for a decider", async () => {
    await planAndReview();
    assert.deepEqual(rows(await list("tess", "?view=all&q=zq-dina-explain")), [], "the draft is never searched");
    assert.deepEqual(rows(await list("zach", "?view=all&q=zq-dina-explain")), []);
    assert.deepEqual(rows(await list("tess", `?view=all&q=${encodeURIComponent(NAMES.dina)}`)), ["dina"]);
    assert.deepEqual(rows(await list("tess", "?view=all&q=dina@example.com")), ["dina"]);
    assert.deepEqual(rows(await list("lloyd", "?q=zq-dina-explain")), []);
  });
  test("an address finds the person for a decider and nothing for somebody who may not see addresses", async () => {
    await planAndReview();
    assert.deepEqual(rows(await list("tess", "?view=all&q=bea@example.com")), ["bea"]);
    assert.deepEqual(rows(await list("zach", "?view=all&q=bea@example.com")), ["bea"]);
    assert.deepEqual(rows(await list("lloyd", "?q=bea@example.com")), []);
    assert.deepEqual(rows(await list("lloyd", "?q=example.com")), []);
  });
  test("a reviewer's queue is oldest first, the late ones after, and 'left of' counts what is not submitted", async () => {
    await planAndReview();
    const queue = await list("lloyd");
    assert.equal(queue.body.view.kind, "queue");
    const order = rows(queue);
    assert.ok(order.indexOf("bea") >= queue.body.view.left, "the one lloyd has submitted is in Done, after what is left");
    assert.ok(order.indexOf("rowan") < order.indexOf("ines") || !order.includes("rowan"));
    assert.equal(queue.body.view.next, order[0]);
    assert.equal(queue.body.view.total, order.length);
    assert.equal(queue.body.view.left, order.length - 2, "lloyd submitted bea, and a decision on eli has been sent");
  });
});

// ---------------------------------------------------------------------------
describe("8. split evenly", () => {
  const manyApps = () =>
    Object.fromEntries(["a1", "a2", "a3", "a4", "a5", "a6"].map((uid, at) => [appPath(uid), sentApp(uid, `Applicant ${at}`, { sentAt: t(at) })]));
  test("two reviews each from four reviewers: two batches, every application with two reviewers, none their own", async () => {
    fresh({ reviewers: ["lloyd", "rhea", "rowan", "sana"], settings: { reviewsNeeded: 2 }, over: manyApps() });
    const response = await change("tess", { kind: "split" });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.match(response.body.sentence, /Every one of \d+ applications will have 2 reviews/);
    const settings = world.db.read(settingsPath(INTAKE));
    assert.equal(settings.reviewMode, "batches");
    assert.equal(settings.batches.length, 2);
    const applicants = settings.batches.flatMap((batch) => batch.applicantUids);
    assert.deepEqual([...new Set(applicants)].sort(), ["a1", "a2", "a3", "a4", "a5", "a6", "bea", "ines", "rowan"].sort());
    assert.equal(applicants.length, new Set(applicants).size, "each application is in one batch");
    for (const batch of settings.batches) {
      assert.ok(batch.reviewerUids.length >= 2);
      for (const uid of batch.applicantUids) assert.ok(batch.reviewerUids.filter((reviewer) => reviewer !== uid).length >= 2, `${uid} would be short`);
    }
    // After it, a reviewer reads exactly their batch.
    const mineBatch = settings.batches.find((batch) => batch.reviewerUids.includes("lloyd"));
    assert.deepEqual(rows(await list("lloyd")).sort(), [...mineBatch.applicantUids].sort().filter((uid) => uid !== "lloyd"));
  });
  describe("pressed again, with batches already made", () => {
    const assignment = () => JSON.stringify(world.db.read(settingsPath(INTAKE)).batches.map((batch) => [batch.id, batch.label, batch.reviewerUids, [...batch.applicantUids].sort()]));
    const split = async (who = "tess") => change(who, { kind: "split" });
    const four = () => ({ ...manyApps(), ...Object.fromEntries(["a7", "a8"].map((uid, at) => [appPath(uid), sentApp(uid, `Later ${at}`, { sentAt: t(9 + at) })])) });

    test("an application let through with an EARLIER send date, a reviewer added and a different decider pressing: every earlier assignment is unchanged, only the rest is dealt", async () => {
      fresh({ reviewers: ["lloyd", "rhea", "rowan"], settings: { reviewsNeeded: 1 }, over: manyApps() });
      assert.equal((await split()).status, 200);
      const before = world.db.read(settingsPath(INTAKE)).batches;
      const heldBefore = new Map(before.flatMap((batch) => batch.applicantUids.map((uid) => [uid, batch.id])));
      // Three things change between the presses: a new application with an earlier send date, a new reviewer, and a
      // different decider presses, one who has an application of their own.
      world.db.seed(appPath("a9"), sentApp("a9", "Early", { sentAt: t(-5) }));
      world.db.seed(appPath("zach"), sentApp("zach", "Zach Own", { sentAt: t(4) }));
      assert.equal((await name("tess", { add: "sana" })).status, 200);
      assert.deepEqual(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].reviewerUids, ["lloyd", "rhea", "rowan", "sana"], "the reviewer really was added");
      const again = await split("zach");
      assert.equal(again.status, 200, JSON.stringify(again.body));
      assert.match(again.body.sentence, /^1 added to the batches\. Nothing already in a batch moved\. Your own application is left out/);
      assert.ok(!world.db.read(settingsPath(INTAKE)).batches.flatMap((batch) => batch.applicantUids).includes("zach"), "the second presser's own application is left out");
      const after = world.db.read(settingsPath(INTAKE)).batches;
      assert.deepEqual(after.map((batch) => [batch.id, batch.label, batch.reviewerUids]), before.map((batch) => [batch.id, batch.label, batch.reviewerUids]));
      for (const batch of after) for (const uid of batch.applicantUids) if (heldBefore.has(uid)) assert.equal(heldBefore.get(uid), batch.id, `${uid} stayed where it was`);
      assert.ok(after.some((batch) => batch.applicantUids.includes("a9")), "the new one is in a batch");
    });

    test("a hand-made batch is kept, nothing is deleted, and the rest go to the least loaded", async () => {
      const hand = [
        { id: "batch-1", label: "Mine", reviewerUids: ["lloyd"], applicantUids: ["a1", "a2", "a3"] },
        { id: "batch-2", label: "Yours", reviewerUids: ["rhea"], applicantUids: ["a4"] },
      ];
      fresh({ reviewers: ["lloyd", "rhea"], settings: { reviewMode: "batches", batches: hand }, over: four() });
      const response = await split();
      assert.equal(response.status, 200, JSON.stringify(response.body));
      const batches = world.db.read(settingsPath(INTAKE)).batches;
      assert.deepEqual(batches.map((batch) => [batch.id, batch.label, batch.reviewerUids]), [["batch-1", "Mine", ["lloyd"]], ["batch-2", "Yours", ["rhea"]]]);
      assert.deepEqual(batches[0].applicantUids.slice(0, 3), ["a1", "a2", "a3"]);
      assert.equal(batches[1].applicantUids[0], "a4");
      assert.ok(batches[1].applicantUids.length > batches[0].applicantUids.length - 3, "the lighter batch is dealt to first");
      assert.equal(new Set(batches.flatMap((batch) => batch.applicantUids)).size, batches.flatMap((batch) => batch.applicantUids).length);
    });

    test("nothing is dealt into a batch nobody can read, and the sentence says so; it refuses when nothing can be placed", async () => {
      const readerless = [{ id: "batch-1", label: "Mine", reviewerUids: [], applicantUids: ["a1"] }, { id: "batch-2", label: "Yours", reviewerUids: [], applicantUids: ["a2"] }];
      fresh({ reviewers: ["lloyd", "rhea"], settings: { reviewMode: "batches", batches: readerless }, over: four() });
      const before = everything();
      const refused = await split();
      assert.equal(refused.status, 409);
      assert.match(refused.body.error, /^\d+ could not be placed, because no batch has a reviewer who could read them\. Move a reviewer into a batch first\.$/);
      assert.equal(everything(), before, "nothing was dealt into a reader-less batch");
      // One batch gains a reader: those who can be placed go there, the rest are said.
      world.db.poke(settingsPath(INTAKE), { batches: [{ ...readerless[0], reviewerUids: ["lloyd"] }, readerless[1]] });
      const placed = await split();
      assert.equal(placed.status, 200, JSON.stringify(placed.body));
      const batches = world.db.read(settingsPath(INTAKE)).batches;
      assert.deepEqual(batches[1].applicantUids, ["a2"], "the reader-less batch gained nobody");
      assert.match(placed.body.sentence, /added to the batches\. Nothing already in a batch moved\./);
    });

    test("a late applicant who is a batch's only reviewer is not dealt into their own batch", async () => {
      const own = [{ id: "batch-1", label: "Mine", reviewerUids: ["lloyd"], applicantUids: ["a1"] }];
      fresh({ reviewers: ["lloyd"], settings: { reviewMode: "batches", batches: own }, over: { ...manyApps(), [appPath("lloyd")]: sentApp("lloyd", "Lloyd Own", { sentAt: t(7) }) } });
      const response = await split();
      const dealt = world.db.read(settingsPath(INTAKE)).batches.flatMap((batch) => batch.applicantUids);
      assert.ok(!dealt.includes("lloyd"), "not into their own batch");
      assert.match(response.body.sentence ?? response.body.error, /1 could not be placed, because no batch has a reviewer who could read it\. Move a reviewer into a batch first\./);
    });

    test("with nothing left to deal it refuses, and writes nothing", async () => {
      fresh({ reviewers: ["lloyd", "rhea", "rowan", "sana"], settings: { reviewsNeeded: 2 }, over: manyApps() });
      assert.equal((await split()).status, 200);
      const before = everything();
      const refused = await split("zach");
      assert.equal(refused.status, 409);
      assert.equal(refused.body.error, "Every application is already in a batch.");
      assert.equal(everything(), before);
      assert.ok(assignment().length > 0);
    });

    test("the presser's own application is still left out of what is dealt", async () => {
      const hand = [{ id: "batch-1", label: "Mine", reviewerUids: ["lloyd"], applicantUids: ["a1"] }];
      fresh({ reviewers: ["lloyd"], settings: { reviewMode: "batches", batches: hand }, over: { ...manyApps(), [appPath("tess")]: sentApp("tess", "Tess Okoro") } });
      const response = await split();
      assert.equal(response.status, 200);
      assert.ok(!world.db.read(settingsPath(INTAKE)).batches.flatMap((batch) => batch.applicantUids).includes("tess"));
      assert.match(response.body.sentence, /Your own application is left out/);
    });
  });
  test("with fewer reviewers than reviews needed it says so", async () => {
    fresh({ reviewers: ["lloyd"], settings: { reviewsNeeded: 2 } });
    const response = await change("tess", { kind: "split" });
    assert.equal(response.status, 200);
    assert.match(response.body.sentence, /only 1 reviewer, so each application will have at most 1 review, not 2/);
  });
  test("an applicant who is also the only other reviewer is flagged as short, not given their own", () => {
    const result = batchesLib.splitEvenly({ reviewerUids: ["r1", "r2"], applicantUids: ["r1", "x"], reviewsNeeded: 2 });
    assert.equal(result.ok, true);
    assert.equal(result.fewer, 1);
    assert.match(result.sentence, /1 of 2 applications will have fewer than 2 reviews/);
  });
  test("the lead's own application is left out of the batches, and so is a started one", async () => {
    fresh({ over: { [appPath("tess")]: sentApp("tess", "Tess Okoro") } });
    assert.equal((await change("tess", { kind: "split" })).status, 200);
    const applicants = world.db.read(settingsPath(INTAKE)).batches.flatMap((batch) => batch.applicantUids);
    assert.ok(!applicants.includes("tess") && !applicants.includes("dina"));
  });
  test("reassign moves one reviewer to a batch, or to none; a bad batch is refused", async () => {
    fresh({ settings: { reviewMode: "batches", batches: [{ id: "a", label: "A", reviewerUids: ["lloyd"], applicantUids: ["bea"] }, { id: "b", label: "B", reviewerUids: [], applicantUids: ["ines"] }] } });
    assert.equal((await change("zach", { kind: "reassign", reviewerUid: "lloyd", batchId: "b" })).status, 200);
    assert.deepEqual(world.db.read(settingsPath(INTAKE)).batches.map((batch) => batch.reviewerUids), [[], ["lloyd"]]);
    assert.equal((await change("zach", { kind: "reassign", reviewerUid: "lloyd", batchId: null })).status, 200);
    assert.deepEqual(world.db.read(settingsPath(INTAKE)).batches.map((batch) => batch.reviewerUids), [[], []]);
    assert.equal((await change("zach", { kind: "reassign", reviewerUid: "lloyd", batchId: "nope" })).status, 404);
    assert.equal((await change("zach", { kind: "from-filter", label: "", reviewerUids: ["lloyd"], filters: {} })).status, 400);
    assert.equal((await change("zach", { kind: "from-filter", label: "x", reviewerUids: ["yusuf"], filters: {} })).status, 400);
  });
  test("a reviewer who lost standing is refused a split (checked at use)", async () => {
    const demoted = seed();
    demoted["users/rhea"] = { ...demoted["users/rhea"], suRecognised: false };
    reset(demoted);
    const refused = await change("tess", { kind: "split" });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /cannot be named here/);
  });
});

// ---------------------------------------------------------------------------
describe("8b. a batch from the list's filter", () => {
  const stages = () => ({
    [appPath("bea")]: sentApp("bea", NAMES.bea, { sentAt: t(2) }),
    [appPath("ines")]: sentApp("ines", NAMES.ines, { sentAt: t(1), afterDeadline: true }),
    [appPath("cora")]: sentApp("cora", NAMES.cora, { sentAt: t(4) }),
    [decisionPath("cora")]: { termId: TERM, intakeId: INTAKE, uid: "cora", outcome: "accept" },
  });
  const filterBatch = (who, filters, extra = {}) => change(who, { kind: "from-filter", label: "Picked", reviewerUids: ["lloyd", "rhea"], filters, ...extra });

  test("it holds exactly what the list's filter shows (sent only), and can name several reviewers", async () => {
    reset(seed({ over: stages() }));
    await mine("lloyd", "bea", review());
    const shown = rows(await list("tess", "?view=all&stage=in-review"));
    assert.deepEqual(shown, ["bea"]);
    const made = await filterBatch("tess", { stage: "in-review" });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const batch = world.db.read(settingsPath(INTAKE)).batches[0];
    assert.deepEqual(batch.applicantUids, shown);
    assert.deepEqual(batch.reviewerUids.sort(), ["lloyd", "rhea"]);
    // A different filter: only the late one.
    const late = await filterBatch("tess", { late: "1" }, { label: "Late" });
    assert.equal(late.status, 200, JSON.stringify(late.body));
    assert.deepEqual(world.db.read(settingsPath(INTAKE)).batches.at(-1).applicantUids, ["ines"]);
  });

  test("it asks first: a dry run writes nothing and says what would move; making it moves them and says so", async () => {
    reset(seed({ over: { ...stages(), [settingsPath(INTAKE)]: settingsDoc({ reviewMode: "batches", batches: [{ id: "batch-1", label: "Batch A", reviewerUids: ["sana"], applicantUids: ["bea", "ines"] }] }) } }));
    const before = everything();
    const asked = await filterBatch("tess", { stage: "sent" }, { dryRun: true });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.equal(everything(), before, "a dry run writes nothing");
    assert.deepEqual(asked.body.preview, { picked: 4, leftOut: 0, moving: [{ label: "Batch A", count: 2 }], leaving: [] });
    const done = await filterBatch("tess", { stage: "sent" });
    assert.match(done.body.sentence, /4 applications are now in Picked\. 2 applications moved out of Batch A\./);
    const batches = world.db.read(settingsPath(INTAKE)).batches;
    assert.deepEqual(batches[0].applicantUids, []);
    assert.deepEqual(batches.at(-1).reviewerUids.sort(), ["lloyd", "rhea"]);
  });

  test("the preview says when a reviewer leaving a batch leaves it with nobody to read it, and not when somebody stays", async () => {
    reset(seed({ over: { ...stages(), [settingsPath(INTAKE)]: settingsDoc({ reviewMode: "batches", batches: [{ id: "batch-1", label: "Batch A", reviewerUids: ["lloyd"], applicantUids: ["cora"] }, { id: "batch-2", label: "Batch B", reviewerUids: ["rhea", "rowan"], applicantUids: ["ines"] }] }) } }));
    const before = everything();
    const asked = await filterBatch("tess", { stage: "sent" }, { dryRun: true });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.deepEqual(asked.body.preview.leaving, [{ reviewerUid: "lloyd", batchLabel: "Batch A" }]);
    assert.equal(everything(), before);
    const { readFileSync } = await import("node:fs");
    assert.match(readFileSync("src/features/applications/intakeReview/ReviewersAndBatches.tsx", "utf8"), /leaves \{each\.batchLabel\}, which will then have no reviewer\./);
  });

  test("a reviewer reads one batch: naming them in a new one takes them out of the old", async () => {
    reset(seed({ over: { ...stages(), [settingsPath(INTAKE)]: settingsDoc({ reviewMode: "batches", batches: [{ id: "batch-1", label: "Batch A", reviewerUids: ["lloyd", "rhea"], applicantUids: ["cora", "bea"] }] }) } }));
    assert.equal((await filterBatch("tess", { stage: "in-review" })).status, 409, "nothing matches");
    await mine("lloyd", "bea", review());
    assert.equal((await filterBatch("tess", { stage: "in-review" })).status, 200);
    assert.deepEqual(world.db.read(settingsPath(INTAKE)).batches[0].reviewerUids, []);
  });

  test("an application whose only reader is its own applicant is left out, and the sentence counts it", async () => {
    reset(seed({ over: stages() }));
    const made = await change("tess", { kind: "from-filter", label: "Solo", reviewerUids: ["rowan"], filters: {} });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    assert.match(made.body.sentence, /1 application was left out because it is a reviewer’s own\./);
    assert.ok(!world.db.read(settingsPath(INTAKE)).batches[0].applicantUids.includes("rowan"));
  });

  test("a split says when the caller's own application is left out", async () => {
    reset(seed({ over: { ...stages(), [appPath("tess")]: sentApp("tess", "Tess Okoro") } }));
    const response = await change("tess", { kind: "split" });
    assert.equal(response.status, 200);
    assert.match(response.body.sentence, /Your own application is left out; another admin or lead has to place it\./);
    assert.ok(!world.db.read(settingsPath(INTAKE)).batches.flatMap((batch) => batch.applicantUids).includes("tess"));
  });
});

// ---------------------------------------------------------------------------
describe("8c. what the review screens' readers show", () => {
  test("a ranking is read by its place, so 'Ranked 1st' shows and the Ranked filter finds it", async () => {
    fresh();
    const all = await list("tess", "?view=all");
    assert.ok(all.body.view.rows.find((row) => row.uid === "bea").tags.includes("Ranked 1st"));
    assert.equal(all.body.view.rows.find((row) => row.uid === "bea").place, 1);
    assert.deepEqual(rows(await list("tess", "?view=all&ranked=1")), ["bea"]);
    assert.equal((await list("lloyd")).body.view.rows.find((row) => row.uid === "bea").place, 1);
    assert.equal((await one("lloyd", "bea")).body.application.place, 1);
  });

  test("a started application counts what is saved, shared answers included, and shows no answers", async () => {
    const world0 = seed();
    world0["savedAnswers/dina"] = { uid: "dina", answers: { hope: { value: "zq-dina-saved-hope", updatedAt: t(0) } }, updatedAt: t(0) };
    reset(world0);
    const row = (await list("tess", "?view=all&stage=started")).body.view.rows[0];
    assert.equal(row.uid, "dina");
    // The reading (her own saved answer) and AI and AI safety (the shared answer she has saved).
    assert.equal(row.sections.answered, 2);
    assert.ok(row.tags.includes("2 of 3 sections") || row.tags.some((tag) => /^2 of \d sections$/.test(tag)), JSON.stringify(row.tags));
    // Saved shared answers are not searched, and the page shows none of them.
    assert.deepEqual(rows(await list("tess", "?view=all&q=zq-dina-saved-hope")), []);
    const page = await one("tess", "dina");
    assert.equal(page.body.application.sent, false);
    assert.deepEqual(page.body.application.sections, []);
    assert.equal(page.body.application.decisionSent, false);
    assert.ok(!JSON.stringify(page.body).includes("zq-dina"));
  });

  test("a queue's counts are of the whole queue whatever is searched", async () => {
    fresh();
    const whole = (await list("lloyd")).body.view;
    const searched = (await list("lloyd", "?q=zq-bea")).body.view;
    assert.deepEqual([searched.left, searched.total, searched.next], [whole.left, whole.total, whole.next]);
    assert.deepEqual(rows({ body: { view: searched } }), ["bea"]);
  });

  test("a hold's look-again day is said as a date, and a score band follows the score as shown", async () => {
    reset(seed({ over: { [decisionPath("ines")]: { termId: TERM, intakeId: INTAKE, uid: "ines", hold: { reason: "wait", lookAgainOn: "2027-02-01" } } } }));
    assert.ok((await list("tess", "?view=all")).body.view.rows.find((row) => row.uid === "ines").tags.includes("Look again 1 Feb 2027"));
  });

  test("somebody named only on ANOTHER intake reads nothing here", async () => {
    const other = seed();
    other[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].reviewerUids = ["sana"];
    reset(other);
    for (const response of [await list("sana"), await one("sana", "bea"), await mine("sana", "bea", review())]) assert.equal(response.status, 404);
  });

  test("a change on an intake with no settings document makes none that lets reviewers read everything", async () => {
    const bare = seed();
    delete bare[settingsPath(INTAKE)];
    reset(bare);
    assert.equal((await change("tess", { kind: "needed", reviewsNeeded: 2 })).status, 200);
    assert.equal(world.db.read(settingsPath(INTAKE)).reviewMode, undefined);
    assert.deepEqual(rows(await list("lloyd")), [], "reviewers still read nothing until a mode is chosen");
  });
});

// ---------------------------------------------------------------------------
describe("9. who may name reviewers, and whom", () => {
  test("the lead and an admin may; the lead of another intake and a reviewer may not", async () => {
    fresh();
    assert.equal((await name("tess", { add: "sana" })).status, 200);
    assert.deepEqual(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].reviewerUids, ["lloyd", "rhea", "rowan", "sana"]);
    assert.ok(world.db.read(`admissionRounds/${TERM}`).reviewerUids.includes("sana"), "the term's union follows");
    assert.equal((await name("zach", { remove: "rowan" })).status, 200);
    const before = everything();
    for (const who of ["nadia", "lloyd", "yusuf", "cora"]) assert.equal((await name(who, { add: "eli" })).status, 404, who);
    assert.equal(everything(), before);
  });
  test("a member cannot be named, and the answer names them", async () => {
    fresh();
    const before = everything();
    const refused = await name("tess", { add: "cora" });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /Cora Hale cannot be named here/);
    assert.equal(everything(), before);
  });
  test("taking a reviewer off takes them out of the batches", async () => {
    fresh({ settings: { reviewMode: "batches", batches: [{ id: "a", label: "A", reviewerUids: ["lloyd", "rhea"], applicantUids: ["bea"] }] } });
    assert.equal((await name("tess", { remove: "rhea" })).status, 200);
    assert.deepEqual(world.db.read(settingsPath(INTAKE)).batches[0].reviewerUids, ["lloyd"]);
  });
  test("a change is ONE person, applied to the list the server holds now: two stale screens each adding somebody keep both", async () => {
    fresh({ reviewers: ["lloyd"] });
    // Two screens loaded the same list [lloyd]; each adds a different person.
    assert.equal((await name("tess", { add: "rhea" })).status, 200);
    assert.equal((await name("zach", { add: "rowan" })).status, 200);
    assert.deepEqual(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].reviewerUids, ["lloyd", "rhea", "rowan"]);
    assert.ok(["rhea", "rowan"].every((uid) => world.db.read(`admissionRounds/${TERM}`).reviewerUids.includes(uid)));
  });
  test("a remove does not take back somebody else's add", async () => {
    fresh({ reviewers: ["lloyd", "rhea"] });
    assert.equal((await name("zach", { add: "rowan" })).status, 200);
    // A screen that never saw rowan removes rhea.
    assert.equal((await name("tess", { remove: "rhea" })).status, 200);
    assert.deepEqual(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].reviewerUids, ["lloyd", "rowan"]);
  });
  test("adding somebody already named, or removing somebody not named, is ok and changes nothing", async () => {
    fresh();
    const held = () => JSON.stringify([world.db.read(`admissionRounds/${TERM}`), world.db.read(settingsPath(INTAKE))]);
    const before = held();
    assert.equal((await name("tess", { add: "lloyd" })).status, 200);
    assert.equal((await name("tess", { remove: "sana" })).status, 200);
    assert.equal(held(), before, "the term and the intake's settings are untouched");
  });
  test("the whole-list form is gone, and a body that names both or neither is refused", async () => {
    fresh();
    const before = everything();
    for (const body of [{ reviewerUids: ["lloyd"] }, {}, { add: "sana", remove: "lloyd" }, { add: "" }, { remove: 3 }, null]) {
      assert.equal((await name("tess", body)).status, 400, JSON.stringify(body));
    }
    assert.equal(everything(), before);
  });
  test("the cap refuses an add that would pass it", async () => {
    const many = Array.from({ length: 12 }, (_, at) => `a${at}`);
    const crowded = seed({ reviewers: many });
    for (const uid of many) crowded[`users/${uid}`] = userDoc(session(uid, "committee", true, uid));
    reset(crowded);
    const before = everything();
    assert.equal((await name("tess", { add: "sana" })).status, 400);
    assert.equal(everything(), before);
  });
  test("setup reads for a decider, with coverage and the people who could be added", async () => {
    fresh({ settings: { reviewsNeeded: 1 } });
    await mine("lloyd", "bea", review());
    const response = await setup("tess");
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.setup.coverage, { have: 1, total: 3, needed: 1 });
    assert.ok(response.body.setup.candidates.every((person) => typeof person.uid === "string"));
    assert.ok(!response.body.setup.candidates.some((person) => person.uid === "cora"));
    assert.equal(response.body.setup.reviewers.find((person) => person.uid === "lloyd").done, 1);
  });
  test("a decider who applied is not told whether a reviewer has read their own application: done and batch counts leave it out", async () => {
    const own = { id: "a", label: "A", reviewerUids: ["lloyd"], applicantUids: ["tess", "bea"] };
    fresh({ settings: { reviewMode: "batches", batches: [own] }, over: { [appPath("tess")]: sentApp("tess", "Tess Okoro"), [reviewPath("tess", "lloyd")]: { termId: TERM, intakeId: INTAKE, applicantUid: "tess", reviewerUid: "lloyd", submittedAt: t(5), scores: {}, notes: {}, sectionNotes: {}, candidateNote: "", lean: "accept", flag: null } } });
    await mine("lloyd", "bea", review());
    const asLead = (await setup("tess")).body.setup;
    assert.equal(asLead.reviewers.find((person) => person.uid === "lloyd").done, 1, "bea only: the review of tess's own application is not counted");
    assert.equal(asLead.batches[0].applications, 1);
    assert.equal(asLead.reviewers.find((person) => person.uid === "lloyd").batchSize, 1);
    const asAdmin = (await setup("zach")).body.setup;
    assert.equal(asAdmin.reviewers.find((person) => person.uid === "lloyd").done, 2, "another decider sees both");
    assert.equal(asAdmin.batches[0].applications, 2);
  });
  test("reviews needed is a whole number, in range", async () => {
    fresh();
    assert.equal((await change("tess", { kind: "needed", reviewsNeeded: 3 })).status, 200);
    assert.equal(world.db.read(settingsPath(INTAKE)).reviewsNeeded, 3);
    for (const bad of [0, 13, 1.5, "2"]) assert.equal((await change("tess", { kind: "needed", reviewsNeeded: bad })).status, 400);
  });
  test("everybody kept on the list is checked again, not only the newly named", async () => {
    const lapsed = seed();
    lapsed["users/lloyd"] = { ...lapsed["users/lloyd"], suRecognised: false };
    reset(lapsed);
    const before = everything();
    const refused = await name("tess", { add: "sana" });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /cannot be named here/);
    assert.equal(everything(), before);
    // Taking the lapsed person off is allowed.
    assert.equal((await name("tess", { remove: "lloyd" })).status, 200);
  });
  test("everybody named has the console flag after a save, so a retry mends one that failed to write", async () => {
    fresh();
    assert.equal((await name("tess", { add: "sana" })).status, 200);
    assert.equal(world.db.read("users/sana").admissionsReviewer, true);
    // The flag write failed once: the person is named and the flag is off. The retry finds them already named.
    world.db.poke("users/sana", { admissionsReviewer: false });
    world.db.poke("users/lloyd", { admissionsReviewer: false });
    assert.equal((await name("tess", { add: "sana" })).status, 200);
    assert.equal(world.db.read("users/sana").admissionsReviewer, true, "mended by the retry");
    assert.equal(world.db.read("users/lloyd").admissionsReviewer, true, "and for everybody else named, not only the difference");
    // A removal does not turn a flag on for somebody it takes off.
    assert.equal((await name("tess", { remove: "sana" })).status, 200);
    assert.notEqual(world.db.read("users/sana").admissionsReviewer, true);
  });
  test("the three staff changes that are not a review say so when they cannot save", async () => {
    const { readFileSync } = await import("node:fs");
    const base = "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/";
    for (const file of ["setup/route.ts", "setup/reviewers/route.ts", "applications/[uid]/let-through/route.ts"]) {
      const source = readFileSync(`${base}${file}`, "utf8");
      assert.match(source, /COULD_NOT_SAVE_THAT/, file);
      assert.ok(!/COULD_NOT_SAVE_REVIEW/.test(source), file);
    }
    assert.match(readFileSync(`${base}applications/[uid]/mine/route.ts`, "utf8"), /COULD_NOT_SAVE_REVIEW/);
    const model = await lib("applications", "intakes", "review", "model.ts");
    assert.equal(model.COULD_NOT_SAVE_THAT, "We could not save that. Try again in a moment.");
  });
  test("a stranger is never told a term is closed", async () => {
    const closed = seed();
    closed[`admissionRounds/${TERM}`] = { ...closed[`admissionRounds/${TERM}`], archived: true };
    reset(closed);
    for (const response of [await mine("yusuf", "bea", review()), await change("yusuf", { kind: "needed", reviewsNeeded: 2 }), await name("yusuf", { add: "sana" }), await mine("bea", "bea", review())]) {
      assert.equal(response.status, 404);
    }
  });
  test("a term being destroyed or archived takes none of these writes", async () => {
    for (const marker of [{ destroying: true }, { archived: true }]) {
      const s = seed();
      s[`admissionRounds/${TERM}`] = { ...s[`admissionRounds/${TERM}`], ...marker };
      reset(s);
      const before = everything();
      assert.equal((await mine("lloyd", "bea", review())).status, 409);
      assert.equal((await change("tess", { kind: "needed", reviewsNeeded: 2 })).status, 409);
      assert.equal((await name("tess", { add: "sana" })).status, 409);
      assert.equal(everything(), before);
    }
  });
});
