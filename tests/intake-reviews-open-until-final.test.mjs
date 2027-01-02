/**
 * REVIEWS OF AN INTAKE'S APPLICATION STAY OPEN UNTIL A FINAL DECISION IS SENT (run via `npm test`).
 *
 * The review routes and the deciding writers run for real against a small in-memory Firestore holding an intake
 * with sent applications (`tests/lib/handoverWorld.mjs`). Every email door records what it is handed and sends
 * nothing. Held here:
 *
 * 1. ONE RULE, `reviewsLocked` (`decide/state.ts`): locked once anything has been sent but an outcome reviews stay
 *    open after (`REVIEWS_STAY_OPEN_AFTER`: the waiting list and an interview), asked through that list alone, so a
 *    FINAL decision locks them and an offer withdrawn keeps them locked. A record that says something was sent and
 *    cannot say what locks. The writer, the loader and the screen ask it and nothing else.
 * 2. ON THE WAITING LIST, and 3. INVITED TO AN INTERVIEW: the intake's reviewer, its lead and an admin each write a
 *    first review and change it, both saved, through the same route and the same checks as before anything was sent.
 * 4. THE FINAL DECISION SENT after either: locked with today's sentence, and the reviews the deciders read are the
 *    reviews as they stood at that send. A final decision with no step before it, and a record nobody can read:
 *    locked as today.
 * 5. Refused exactly as today, on an application that is on the waiting list: a reviewer of another intake, the
 *    lead of another intake, a facilitator, a member, somebody signed out and a view-as session.
 * 6. What a reviewer is shown of the decision is what it was: that something was sent, and nothing of what.
 * 7. THE COUNTS do not ask for anything new: an application something has been sent about is in nobody's queue.
 * 8. The averages and leans the deciders read are the reviews as they are now.
 * 9. A marked person's application on the waiting list: a reviewer adds their review, and nothing else about the
 *    marker moves.
 * 10. The line a decider's page draws above such a review: one sentence for each outcome reviews stay open after.
 * 11. A combined form: its own review route and its lock exactly as today, and the intake's writer answers its
 *     round "Not found".
 *
 * Every person, line and day here is made up for this file.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, setPath, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, ROUND, RUN, makeWorld, runDoc, seedWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

const made = makeWorld("__intakeReviewsOpenUntilFinal");
const { world, reset, call, everything, formRoute, lib } = made;

const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const interviewLib = await lib("applications", "intakes", "decide", "interview.ts");
const stateLib = await lib("applications", "intakes", "decide", "state.ts");
const decideModel = await lib("applications", "intakes", "decide", "model.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const decisionLib = await lib("applications", "intakes", "review", "decision.ts");
const reviewModel = await lib("applications", "intakes", "review", "model.ts");
const readLib = await lib("applications", "intakes", "review", "read.ts");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const mineRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "mine");
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const markerRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "marker");
const decideRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const combinedReviewRoute = await formRoute("applications", "[uid]", "review");

// Tess leads the intake and Lloyd reviews it; Nadia leads the term's other intake, which Sana reviews; Fola
// facilitates a group of the intake's course; Nell is a member with no role anywhere.
for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"], ["eli", "Eli Moss"], ["fola", "Fola Adeyemi"]]) CAST[uid] = session(uid, "member", false, name);
CAST.sana = session("sana", "committee", true, "Sana Idris");

const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss" };
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
const decisionPath = (uid) => `intakeDecisions/${TERM}__${INTAKE}__${uid}`;
const reviewPath = (applicant, reviewer) => `intakeReviews/${TERM}__${INTAKE}__${applicant}__${reviewer}`;
const flagPath = (uid) => `memberConductFlags/${uid}`;

const sentApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: `zq-${uid}-explain` } }, sharedSnapshot: null, sentAt: t(1),
  afterDeadline: false, createdAt: t(0), updatedAt: t(1),
});

const KINDS = ["accept", "lets-talk", "interview", "another-course", "invitation", "waiting-list", "not-this-time", "reversal", "second-place"];
const tested = () => ({
  termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
  emailTests: Object.fromEntries(KINDS.map((kind) => [kind, { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }])),
});

/** Spring with its people; `over` adds documents. */
function seed(over = {}) {
  const base = applySeed();
  for (const uid of Object.keys(NAMES)) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = tested();
  // The reading's first question is the one reviewers score.
  base[setPath(OWN_A)].questions[0].scored = true;
  base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].reviewerUids = ["sana"];
  for (const uid of ["cora", "dina", "eli", "fola", "sana", "nobody"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  base["courseGroups/rvq-group-one"] = { runId: RUN.agiSpring, facilitatorUids: ["fola"], name: "Group one" };
  return { ...base, ...over };
}

const as = (uid) => CAST[uid] ?? made.sessionOf(uid);
const decide = (actor, uid, change, at = t(5)) => storeLib.changeDecision(world.db, as(actor), TERM, INTAKE, uid, change, at);
const send = (actor, uid, at = t(6)) => sendLib.sendDecision(world.db, as(actor), TERM, INTAKE, uid, { message: "" }, at);
const outcome = (name) => ({ kind: "decide", outcome: name, message: "", suggestedIntakeId: null });
const MEETS_AT = new Date("2027-01-26T15:00:00Z");
const invite = (actor, uid, at = t(6)) =>
  interviewLib.inviteToInterview(world.db, as(actor), TERM, INTAKE, { uid, message: "Come and talk to us.", meeting: { at: MEETS_AT, mode: "in-person", place: "A room on campus", link: "" }, seen: null }, at);

/** Put somebody on the waiting list, as a lead does: decided, then sent. */
async function onTheList(uid = "bea", actor = "tess") {
  assert.equal((await decide(actor, uid, outcome("waiting-list"))).ok, true);
  const sent = await send(actor, uid);
  assert.equal(sent.ok, true, JSON.stringify(sent));
}
/** Invite somebody to an interview, as a lead does from its dialog: sent at once. */
async function interviewed(uid = "ines", actor = "tess") {
  const sent = await invite(actor, uid);
  assert.equal(sent.ok, true, JSON.stringify(sent));
}
/** The final decision after either, decided and sent: after an interview, they are marked as met first. */
async function finalSent(uid, name, actor = "tess") {
  if (stateLib.interviewIsOpen(decisionLib.normaliseIntakeDecision(`${TERM}__${INTAKE}__${uid}`, world.db.read(decisionPath(uid))))) {
    assert.equal((await decide(actor, uid, { kind: "met", notes: "" }, t(7))).ok, true);
  }
  assert.equal((await decide(actor, uid, outcome(name), t(7))).ok, true);
  const sent = await send(actor, uid, t(8));
  assert.equal(sent.ok, true, JSON.stringify(sent));
}

const P = { roundId: TERM, programmeId: INTAKE };
const KEY = `${OWN_A}.explain`;
const review = (over = {}) => ({ scores: { [KEY]: 3 }, notes: {}, sectionNotes: {}, candidateNote: "", lean: "accept", flag: null, submit: true, ...over });
const mine = (who, uid, body, extra = {}) => call(who, mineRoute.PUT, { ...P, uid }, { body, ...extra });
const one = (who, uid, extra = {}) => call(who, oneRoute.GET, { ...P, uid }, extra);
const queue = (who) => call(who, listRoute.GET, P);
const all = (who) => call(who, listRoute.GET, P, { query: "?view=all" });
const LOCKED = { error: reviewModel.DECISION_SENT_REVIEW };
const STAFF = ["lloyd", "tess", "zach"];

/** What stands of one decision, read through the one reader every screen uses. */
const decisionOf = (uid) => {
  const raw = world.db.read(decisionPath(uid));
  return raw === undefined ? null : decisionLib.normaliseIntakeDecision(`${TERM}__${INTAKE}__${uid}`, raw);
};

// ---------------------------------------------------------------------------
describe("1. one rule: locked once a FINAL decision has been sent", () => {
  const id = `${TERM}__${INTAKE}__bea`;
  const read = (stored) => decisionLib.normaliseIntakeDecision(id, stored);
  const sentOf = (...outcomes) => ({ termId: TERM, intakeId: INTAKE, uid: "bea", outcome: outcomes.at(-1), sentAt: t(5), sentByUid: "tess", sent: outcomes.map((each, at) => ({ at: t(5 + at), byUid: "tess", outcome: each })) });

  // CHANGED ON PURPOSE: the list reviews stay open after is its own, `REVIEWS_STAY_OPEN_AFTER`: the waiting list and an
  // interview. `NOT_FINAL_OUTCOMES` also holds an offer withdrawn before it was answered, which keeps them locked.
  test("each sent outcome locks exactly when it is not one of REVIEWS_STAY_OPEN_AFTER, the one list; an offer withdrawn locks", () => {
    assert.deepEqual([...stateLib.REVIEWS_STAY_OPEN_AFTER].sort(), ["interview", "waiting-list"]);
    for (const each of stateLib.REVIEWS_STAY_OPEN_AFTER) assert.ok(decideModel.NOT_FINAL_OUTCOMES.includes(each), `${each} is not an outcome a sent decision stays open after`);
    for (const each of decideModel.DECIDE_OUTCOMES) {
      const open = stateLib.REVIEWS_STAY_OPEN_AFTER.includes(each);
      assert.equal(stateLib.reviewsLocked(read(sentOf(each))), !open, each);
      assert.equal(stateLib.openOutcome(read(sentOf(each))), open ? each : null, each);
    }
    for (const outcomes of [["accept", "withdrawn"], ["waiting-list", "accept", "withdrawn"], ["interview", "accept", "withdrawn"]]) {
      assert.equal(stateLib.reviewsLocked(read(sentOf(...outcomes))), true, outcomes.join(", "));
      assert.equal(stateLib.openOutcome(read(sentOf(...outcomes))), null, outcomes.join(", "));
    }
  });

  test("nothing sent is open: no decision, one decided and waiting, one on hold, one reversed", () => {
    assert.equal(stateLib.reviewsLocked(null), false);
    for (const stored of [
      { termId: TERM, intakeId: INTAKE, uid: "bea", outcome: "accept" },
      { termId: TERM, intakeId: INTAKE, uid: "bea", hold: { reason: "wait", lookAgainOn: "2027-02-01" } },
      { termId: TERM, intakeId: INTAKE, uid: "bea", outcome: null, sentAt: null, sentByUid: null, sent: [], reversals: [{ at: t(6), byUid: "zach", reason: "Sent in error.", message: "" }] },
    ]) {
      assert.equal(stateLib.reviewsLocked(read(stored)), false, JSON.stringify(stored));
      assert.equal(stateLib.openOutcome(read(stored)), null);
    }
  });

  test("after the waiting list or an interview, open; a final outcome chosen and not yet sent leaves it open; sent, it locks", () => {
    for (const first of stateLib.REVIEWS_STAY_OPEN_AFTER) {
      assert.equal(stateLib.reviewsLocked(read(sentOf(first))), false, first);
      assert.equal(stateLib.reviewsLocked(read({ ...sentOf(first), outcome: "accept" })), false, `${first}, then a place chosen`);
      for (const last of ["accept", "suggest", "not-this-time"]) assert.equal(stateLib.reviewsLocked(read(sentOf(first, last))), true, `${first} then ${last}`);
    }
    assert.equal(stateLib.reviewsLocked(read(sentOf("waiting-list", "interview"))), false, "an interview after the waiting list");
  });

  test("a record that says something was sent and cannot say what locks: the safe answer", () => {
    for (const stored of [
      "not an object",
      { outcome: "bogus", sentAt: "yesterday" },
      { sent: "x" },
      { sentAt: t(5) },
      { sentByUid: "tess" },
      { ...sentOf("waiting-list"), outcome: "bogus" },
      { ...sentOf("waiting-list"), sent: [{ at: t(5), byUid: "tess", outcome: "something-new" }] },
    ]) {
      assert.equal(stateLib.reviewsLocked(read(stored)), true, JSON.stringify(stored));
      assert.equal(stateLib.openOutcome(read(stored)), null, JSON.stringify(stored));
    }
  });

  test("the writer, the loader and the screen ask that one function, and nothing names an outcome to decide it", () => {
    const src = (path) => readFileSync(join(REPO, "src", path), "utf8");
    const store = src("lib/applications/intakes/review/store.ts");
    assert.match(store, /if \(!decision \|\| reviewsLocked\(decision\)\) return refuse\(409, DECISION_SENT_REVIEW\);/);
    assert.ok(!/\bwasSent\b/.test(store), "the writer reads `wasSent` beside the one function");
    const loader = src("lib/applications/intakes/review/world.ts");
    assert.match(loader, /reviewsLocked: reviewsLocked\(decision\),/);
    assert.match(loader, /openOutcome: openOutcome\(decision\),/);
    const project = src("lib/applications/intakes/review/project.ts");
    assert.match(project, /const locked = fact\.decision\?\.reviewsLocked === true;/);
    assert.match(project, /canChange: app\.stage === "sent" && !locked,/);
    const screen = src("features/applications/intakeReview/OneApplication.tsx");
    assert.match(screen, /const locked = !application\.canChange;/);
    assert.match(screen, /\{application\.decisionSent && locked \? <p className=\{styles\.note\}>\{DECISION_SENT_REVIEW\}<\/p> : null\}/);
    // The rule itself is the list reviews stay open after: openOutcome, which reads REVIEWS_STAY_OPEN_AFTER after
    // openAfterSend, and nothing else (CHANGED ON PURPOSE: it was openAfterSend alone).
    const state = src("lib/applications/intakes/decide/state.ts");
    const rule = state.slice(state.indexOf("export function reviewsLocked"), state.indexOf("}", state.indexOf("export function reviewsLocked")));
    assert.match(rule, /return decision !== null && decision\.wasSent && openOutcome\(decision\) === null;/);
    const outcome = state.slice(state.indexOf("export function openOutcome"), state.indexOf("}", state.indexOf("export function openOutcome")));
    assert.match(outcome, /if \(!openAfterSend\(decision\)\) return null;/);
    assert.match(outcome, /return REVIEWS_STAY_OPEN_AFTER\.find\(\(each\) => each === last\) \?\? null;/);
    for (const [path, code] of [["store.ts", store], ["world.ts", loader], ["reviewsLocked", rule]]) {
      assert.ok(!/"waiting-list"|"interview"/.test(code), `${path} names an outcome`);
    }
  });

  test("every file that says reviews are locked, or asks it, is one of these, each for its reason", () => {
    const WHO_ASKS = new Map([
      ["src/lib/applications/intakes/decide/state.ts", "defines the one rule"],
      ["src/lib/applications/intakes/review/store.ts", "the review's writer, inside its transaction"],
      ["src/lib/applications/intakes/review/world.ts", "the loader every staff screen of the intake reads, which hands its answer on"],
      ["src/lib/applications/intakes/review/project.ts", "carries the loader's answer to the page as `canChange`"],
      ["src/lib/applications/intakes/review/model.ts", "holds the sentence the writer refuses with and the screen draws"],
      ["src/features/applications/intakeReview/OneApplication.tsx", "the application's page, which draws the loader's answer"],
    ]);
    const found = [];
    (function walk(dir) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && /\breviewsLocked\b|\bDECISION_SENT_REVIEW\b/.test(readFileSync(path, "utf8"))) found.push(relative(REPO, path));
      }
    })(join(REPO, "src"));
    assert.deepEqual(found.sort(), [...WHO_ASKS.keys()].sort());
  });
});

// ---------------------------------------------------------------------------
describe("2. on the waiting list, the reviewer, the lead and an admin each add a review and change it", () => {
  test("a first review written, then changed, both saved, for each of them", async () => {
    reset(seed());
    await onTheList("bea");
    for (const who of STAFF) {
      assert.equal(world.db.read(reviewPath("bea", who)), undefined, `${who} had a review already`);
      const first = await mine(who, "bea", review({ candidateNote: `First from ${who}.`, lean: "interview" }));
      assert.deepEqual([first.status, first.body], [200, { ok: true, submitted: true }], who);
      const changed = await mine(who, "bea", review({ scores: { [KEY]: 5 }, candidateNote: `Changed by ${who}.`, lean: "accept" }));
      assert.deepEqual([changed.status, changed.body], [200, { ok: true, submitted: true }], who);
      const stored = world.db.read(reviewPath("bea", who));
      assert.deepEqual([stored.candidateNote, stored.lean, stored.scores[KEY], stored.reviewerUid], [`Changed by ${who}.`, "accept", 5, who]);
      const page = (await one(who, "bea")).body.application;
      assert.deepEqual([page.canChange, page.decisionSent, page.mine.lean, page.mine.candidateNote], [true, true, "accept", `Changed by ${who}.`], who);
    }
  });

  test("a review saved and not submitted, then submitted, as before anything was sent", async () => {
    reset(seed());
    await onTheList("bea");
    assert.deepEqual((await mine("lloyd", "bea", review({ lean: null, submit: false }))).body, { ok: true, submitted: false });
    assert.equal(world.db.read(reviewPath("bea", "lloyd")).submittedAt, null);
    assert.deepEqual((await mine("lloyd", "bea", review({ lean: null }))).body, { error: reviewModel.NEEDS_A_LEAN }, "the same checks of what a review needs");
    assert.deepEqual((await mine("lloyd", "bea", review())).body, { ok: true, submitted: true });
  });

  test("a deciders' page draws the review open with the waiting list's line; the decision is what it was", async () => {
    reset(seed());
    await onTheList("bea");
    for (const who of ["tess", "zach"]) {
      const page = (await one(who, "bea")).body.application;
      assert.deepEqual([page.canChange, page.decisionSent, page.openOutcome, page.decision.label], [true, true, "waiting-list", "Waiting list"], who);
    }
    assert.deepEqual(decisionOf("bea").sent.map((each) => each.outcome), ["waiting-list"], "writing a review decided nothing");
  });
});

// ---------------------------------------------------------------------------
describe("3. invited to an interview, the same", () => {
  test("a first review written, then changed, both saved, for each of them", async () => {
    reset(seed());
    await interviewed("ines");
    for (const who of STAFF) {
      const first = await mine(who, "ines", review({ candidateNote: `Before the interview, ${who}.`, lean: "interview" }));
      assert.deepEqual([first.status, first.body], [200, { ok: true, submitted: true }], who);
      const changed = await mine(who, "ines", review({ candidateNote: `What the interview showed, ${who}.`, lean: "accept" }));
      assert.equal(changed.status, 200, who);
      assert.equal(world.db.read(reviewPath("ines", who)).candidateNote, `What the interview showed, ${who}.`);
    }
    for (const who of ["tess", "zach"]) assert.equal((await one(who, "ines")).body.application.openOutcome, "interview", who);
  });

  test("marked as met and a final outcome chosen, not yet sent: still open", async () => {
    reset(seed());
    await interviewed("ines");
    assert.equal((await decide("tess", "ines", { kind: "met", notes: "Talked for twenty minutes." }, t(7))).ok, true);
    assert.equal((await decide("tess", "ines", outcome("accept"), t(7))).ok, true);
    assert.equal((await mine("lloyd", "ines", review({ candidateNote: "After meeting them." }))).status, 200);
    assert.equal((await one("tess", "ines")).body.application.canChange, true);
  });
});

// ---------------------------------------------------------------------------
describe("4. the final decision sent: locked with today's sentence, the reviews as they stood", () => {
  for (const [label, first, uid, last] of [
    ["an offer after the waiting list", onTheList, "bea", "accept"],
    ["a no after the waiting list", onTheList, "bea", "not-this-time"],
    ["a no after an interview", interviewed, "ines", "not-this-time"],
    ["an offer after an interview", interviewed, "ines", "accept"],
  ]) {
    test(label, async () => {
      reset(seed());
      await first(uid);
      for (const who of ["lloyd", "tess"]) assert.equal((await mine(who, uid, review({ candidateNote: `Written by ${who} before the end.` }))).status, 200);
      await finalSent(uid, last);
      const atTheSend = { others: (await one("tess", uid)).body.application.others, row: (await all("tess")).body.view.rows.find((row) => row.uid === uid) };
      const before = everything();
      for (const who of STAFF) {
        const refused = await mine(who, uid, review({ candidateNote: `Too late, ${who}.` }));
        assert.deepEqual([refused.status, refused.body], [409, LOCKED], who);
        const page = (await one(who, uid)).body.application;
        assert.deepEqual([page.canChange, page.decisionSent], [false, true], who);
        if (who !== "lloyd") assert.equal(page.openOutcome, null, who);
      }
      assert.equal(everything(), before, "a refused review wrote something");
      assert.deepEqual((await one("tess", uid)).body.application.others, atTheSend.others, "the reviews a decider reads moved after the send");
      const row = (await all("tess")).body.view.rows.find((each) => each.uid === uid);
      assert.deepEqual([row.score, row.leans, row.reviews], [atTheSend.row.score, atTheSend.row.leans, atTheSend.row.reviews]);
      assert.deepEqual(atTheSend.others.map((each) => each.candidateNote).sort(), ["Written by lloyd before the end.", "Written by tess before the end."]);
    });
  }

  test("a final decision sent with no step before it: locked as today", async () => {
    reset(seed());
    await finalSent("cora", "not-this-time");
    for (const who of STAFF) assert.deepEqual([(await mine(who, "cora", review())).status, (await mine(who, "cora", review())).body], [409, LOCKED], who);
  });

  test("a decision nobody can read: locked, with the same sentence", async () => {
    const keyed = { termId: TERM, intakeId: INTAKE, uid: "bea" };
    for (const garbage of [
      "not an object",
      { ...keyed, outcome: "bogus", sentAt: "yesterday" },
      { ...keyed, sent: "x" },
      { ...keyed, outcome: "bogus", sent: [{ at: t(5), byUid: "tess", outcome: "waiting-list" }], sentAt: t(5) },
    ]) {
      reset(seed({ [decisionPath("bea")]: garbage }));
      const before = everything();
      for (const who of STAFF) assert.deepEqual([(await mine(who, "bea", review())).status, (await mine(who, "bea", review())).body], [409, LOCKED], `${who} ${JSON.stringify(garbage)}`);
      assert.equal(everything(), before);
      // The page's loader finds a decision by the intake it names, so one that names none is not in its reading at all.
      if (typeof garbage === "object") {
        for (const who of STAFF) assert.deepEqual([(await one(who, "bea")).body.application.canChange, (await one(who, "bea")).body.application.decisionSent], [false, true], `${who} ${JSON.stringify(garbage)}`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
describe("5. refused exactly as today, on an application that is on the waiting list", () => {
  test("a reviewer of another intake, the lead of another intake, a facilitator and a member: Not found, and nothing written", async () => {
    reset(seed());
    await onTheList("bea");
    const before = everything();
    for (const who of ["sana", "nadia", "fola", "nobody", "cora"]) {
      for (const response of [await mine(who, "bea", review()), await one(who, "bea")]) {
        assert.deepEqual([response.status, response.body], [404, { error: "Not found" }], who);
      }
    }
    assert.equal(everything(), before);
  });

  test("the applicant reads nothing of their own, signed out is 401, and a view-as session is refused first", async () => {
    reset(seed());
    await onTheList("bea");
    const before = everything();
    assert.deepEqual([(await mine("bea", "bea", review())).status, (await mine("bea", "bea", review())).body], [404, { error: "Not found" }]);
    assert.equal((await mine(null, "bea", review())).status, 401);
    for (const who of STAFF) {
      const refused = await mine(who, "bea", review(), { viewAs: true });
      assert.deepEqual([refused.status, refused.body], [403, { error: "view-as" }], who);
    }
    assert.equal(everything(), before);
  });

  test("each of those answers is the one given on an application nothing has been sent about", async () => {
    const answers = async () => {
      const said = [];
      for (const who of ["sana", "nadia", "fola", "nobody", "bea", null]) said.push([who, (await mine(who, "bea", review())).status, (await mine(who, "bea", review())).body]);
      for (const who of STAFF) said.push([who, (await mine(who, "bea", review(), { viewAs: true })).body]);
      return said;
    };
    reset(seed());
    const untouched = await answers();
    reset(seed());
    await onTheList("bea");
    assert.deepEqual(await answers(), untouched);
  });
});

// ---------------------------------------------------------------------------
describe("6. what a reviewer is shown of the decision is what it was", () => {
  test("open, with nothing of what was sent: no outcome, no line, no other review", async () => {
    reset(seed());
    await onTheList("bea");
    await interviewed("ines");
    await mine("tess", "bea", review({ candidateNote: "TESS-ONLY-NOTE" }));
    for (const uid of ["bea", "ines"]) {
      const page = (await one("lloyd", uid)).body.application;
      assert.deepEqual([page.canChange, page.decisionSent], [true, true], uid);
      for (const key of ["openOutcome", "others", "decision", "stage"]) assert.ok(!(key in page), `${uid}: a reviewer's page carries ${key}`);
      const text = JSON.stringify(page);
      for (const hidden of ["waiting-list", "aiting list", "TESS-ONLY-NOTE", "invited", "Come and talk to us."]) assert.ok(!text.includes(hidden), `${uid}: ${hidden}`);
    }
  });
});

// ---------------------------------------------------------------------------
describe("7. the counts do not ask for anything new", () => {
  test("To review, a reviewer's queue, the menu's number and the home's: an application something was sent about is in nobody's queue", async () => {
    reset(seed());
    const counts = async () => ({
      lloyd: await readLib.readIntakeWaiting(world.db, as("lloyd"), TERM, INTAKE),
      tess: await readLib.readIntakeWaiting(world.db, as("tess"), TERM, INTAKE),
      zach: await readLib.readIntakeWaiting(world.db, as("zach"), TERM, INTAKE),
      queue: (await queue("lloyd")).body.view,
      tessQueue: (await queue("tess")).body.view,
    });
    const at = await counts();
    assert.deepEqual([at.lloyd, at.tess, at.zach, at.queue.left, at.tessQueue.left], [5, 5, 5, 5, 5]);
    await onTheList("bea");
    await interviewed("ines");
    const sent = await counts();
    assert.deepEqual([sent.lloyd, sent.tess, sent.zach, sent.queue.left, sent.queue.total, sent.tessQueue.left], [3, 3, 3, 3, 5, 3], "the waiting list and the interview leave every queue");
    for (const uid of ["bea", "ines"]) {
      const row = sent.queue.rows.find((each) => each.uid === uid);
      assert.deepEqual([row.mine, row.decisionSent], ["none", true], uid);
      assert.notEqual(sent.queue.next, uid);
    }
    // A review written on each after the send puts neither back in anybody's queue, and takes nothing out.
    for (const who of ["lloyd", "tess"]) for (const uid of ["bea", "ines"]) assert.equal((await mine(who, uid, review())).status, 200);
    const after = await counts();
    assert.deepEqual([after.lloyd, after.tess, after.zach, after.queue.left, after.queue.total, after.tessQueue.left], [3, 3, 3, 3, 5, 3]);
    // The deciders' list keeps them at "decision sent", worded by their outcome.
    const view = (await all("tess")).body.view;
    assert.equal(view.counts["decision-sent"], 2);
    assert.deepEqual(["bea", "ines"].map((uid) => view.rows.find((row) => row.uid === uid).stageLabel), ["Waiting list", "Interview"]);
  });
});

// ---------------------------------------------------------------------------
describe("8. the averages and leans the deciders read are the reviews as they are now", () => {
  test("a review added after an interview is in the list's score and leans and on the application's page", async () => {
    reset(seed());
    await mine("lloyd", "ines", review({ scores: { [KEY]: 2 }, lean: "unsure" }));
    await interviewed("ines");
    const row = async () => (await all("tess")).body.view.rows.find((each) => each.uid === "ines");
    const before = await row();
    assert.deepEqual([before.score, before.leans.map((each) => [each.lean, each.count])], ["2.0", [["unsure", 1]]]);
    assert.equal((await mine("tess", "ines", review({ scores: { [KEY]: 4 }, lean: "accept", candidateNote: "The interview went well." }))).status, 200);
    const after = await row();
    assert.deepEqual([after.score, after.leans.map((each) => [each.lean, each.count]), after.reviews.done], ["3.0", [["accept", 1], ["unsure", 1]], 2]);
    const page = (await one("zach", "ines")).body.application;
    assert.ok(page.others.some((each) => each.candidateNote === "The interview went well."));
  });
});

// ---------------------------------------------------------------------------
describe("9. a marked person's application on the waiting list", () => {
  const PLANTED = "Planted words zq5521.";
  const marked = () => ({
    uid: "bea",
    entries: [{ id: "plantflag001", kind: "deprioritise", about: { kind: "other", label: "Planted course zq0042" }, reason: PLANTED, setByUid: "quill", setByName: "Quill Marsh", setAt: t(-30), reasonByUid: "quill", reasonByName: "Quill Marsh", reasonAt: t(-30), changedByUid: null, changedByName: null, changedAt: null, lookAgainOn: null }],
    updatedAt: t(-30),
  });
  const showings = () => world.db.paths().filter((path) => path.startsWith("recordOpenings/")).map((path) => world.db.read(path)).filter((row) => row.kind === "conduct-flag-marker").map((row) => [row.actorUid, row.subjectUids, row.where]);

  // CHANGED ON PURPOSE: the reviewer was shown the marker, with a showing recorded. The marker is now the intake's
  // standing leads' alone: the reviewer is answered as for nobody flagged, and the lead is shown it as before.
  test("a reviewer adds their review, told nothing of the marker; the lead's marker, its record and refusal are as they were", async () => {
    reset(seed({ [flagPath("bea")]: marked() }));
    // An admin decides a marked person's application alone.
    await onTheList("bea", "zach");
    const asked = await call("lloyd", markerRoute.POST, { ...P, uid: "bea" });
    assert.deepEqual([asked.status, asked.body], [200, { marker: null }]);
    assert.deepEqual(showings(), [], "a showing was recorded for a reviewer");
    const saved = await mine("lloyd", "bea", review({ candidateNote: "Read and reviewed." }));
    assert.deepEqual([saved.status, saved.body], [200, { ok: true, submitted: true }]);
    assert.deepEqual(showings(), [], "a review recorded a showing");
    const shown = await call("tess", markerRoute.POST, { ...P, uid: "bea" });
    assert.deepEqual([shown.status, shown.body], [200, { marker: { admins: ["Zach Levin"] } }]);
    assert.deepEqual(showings(), [["tess", ["bea"], "application"]]);
    const refused = await call("tess", decideRoute.PUT, { ...P, uid: "bea" }, { body: { kind: "decide", outcome: "accept" } });
    assert.deepEqual([refused.status, refused.body], [403, { error: "An admin decides this one. To talk about it, ask Zach Levin.", marker: { admins: ["Zach Levin"] } }]);
    assert.ok(!JSON.stringify((await one("lloyd", "bea")).body).includes(PLANTED));
  });
});

// ---------------------------------------------------------------------------
describe("10. the line above a review that stays open: one sentence for each outcome reviews stay open after", () => {
  const SECOND = "You can still add to your review or change it.";
  // CHANGED ON PURPOSE: asked of every outcome reviews stay open after (`REVIEWS_STAY_OPEN_AFTER`), not of every
  // not-final one: an offer withdrawn keeps the reviews locked, so it has no line.
  test("each outcome in REVIEWS_STAY_OPEN_AFTER has its sentence, with a first name and without; no other outcome has one", () => {
    for (const each of stateLib.REVIEWS_STAY_OPEN_AFTER) {
      for (const name of ["Bea", "", "   "]) {
        const line = reviewModel.stillOpenReviewLine(each, name);
        assert.equal(typeof line, "string", `${each} has no sentence`);
        assert.ok(line.endsWith(` ${SECOND}`), line);
        assert.ok(name.trim() ? line.startsWith("Bea ") : line.startsWith("They "), line);
      }
    }
    for (const each of [...decideModel.DECIDE_OUTCOMES.filter((one) => !stateLib.REVIEWS_STAY_OPEN_AFTER.includes(one)), "withdrawn", null]) {
      assert.equal(reviewModel.stillOpenReviewLine(each, "Bea"), null, String(each));
    }
  });

  test("the words, exactly", () => {
    assert.equal(reviewModel.stillOpenReviewLine("waiting-list", "Bea"), `Bea is on the waiting list. ${SECOND}`);
    assert.equal(reviewModel.stillOpenReviewLine("interview", "Bea"), `Bea has been invited to an interview. ${SECOND}`);
    assert.equal(reviewModel.stillOpenReviewLine("waiting-list", ""), `They are on the waiting list. ${SECOND}`);
    assert.equal(reviewModel.stillOpenReviewLine("interview", ""), `They have been invited to an interview. ${SECOND}`);
  });
});

// ---------------------------------------------------------------------------
describe("11. a combined form: its own review route and lock, exactly as today", () => {
  test("its reviewer saves a comment after decision day, as today; an archived form refuses it with today's sentence", async () => {
    reset(seedWorld());
    const saved = await call("lloyd", combinedReviewRoute.PUT, { roundId: ROUND, uid: "bea" }, { body: { overallComment: "Read after decision day.", programmeId: AGI } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    reset(seedWorld({ round: { archived: true } }));
    const before = everything();
    const refused = await call("lloyd", combinedReviewRoute.PUT, { roundId: ROUND, uid: "bea" }, { body: { overallComment: "Read after it was archived.", programmeId: AGI } });
    assert.deepEqual([refused.status, refused.body], [409, { error: "This application form has been archived." }]);
    assert.equal(everything(), before);
  });

  test("the intake's review writer answers a combined form's round Not found, for everybody, and writes nothing", async () => {
    reset(seedWorld());
    const before = everything();
    for (const who of ["lloyd", "tess", "zach"]) {
      const answer = await call(who, mineRoute.PUT, { roundId: ROUND, programmeId: AGI, uid: "bea" }, { body: review() });
      assert.deepEqual([answer.status, answer.body], [404, { error: "Not found" }], who);
    }
    assert.equal(everything(), before);
  });

  test("the combined form's writer asks nothing of the intake's rule", () => {
    const code = readFileSync(join(REPO, "src", "lib", "applications", "review", "saveReview.ts"), "utf8");
    assert.ok(!/intakes\/decide|reviewsLocked|NOT_FINAL_OUTCOMES/.test(code));
  });
});
