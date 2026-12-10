/**
 * A KEPT-BACK APPLICATION WHOSE QUESTIONS CHANGED CAN BE LET THROUGH, AND NOTHING IT SAID IS LOST (run via `npm test`).
 *
 * 1. LETTING THROUGH: the first press is refused with the sentence that says the questions changed and a mark the
 *    screen reads to offer the second step; "anyway" (an admin's alone) lets it through as any other is (the locks,
 *    the one receipt, the mark cleared) and the record says so; the lead is refused; nothing is let through twice.
 * 2. NEVER DROP AN ANSWER: kinds (a) an answer under a question that is gone, in its section or, when its section is
 *    gone, in a last group; (b) an answer that no longer fits its question; (c) a new required question with no
 *    answer; each drawn for a reviewer, a decider and the applicant with the words verbatim, as plain text.
 * 3. AN APPLICATION WHOSE ANSWERS ALL FIT shows no marker anywhere: the sentence is absent from the payload and the page.
 */
import { join } from "node:path";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, OWN_A, SHARED_A, TERM, appPath, applySeed, setPath, settingsPath, words } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeAnswersChanged", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      '  return globalThis["__intakeAnswersChanged"].viewAs ? globalThis["__intakeAnswersChangedNR"].json({ error: "view-as" }, { status: 403 }) : null;\n' +
      "}\n" +
      'export async function getImpersonator() { return globalThis["__intakeAnswersChanged"].viewAs ? { actorUid: "zach", actorName: "Zach" } : null; }\n' +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  // The throttles count as the real ones do, and each test starts them afresh: the suite makes far more presses for
  // one account than a person would in ten minutes.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeAnswersChangedHits ??= new Map());\n" +
      "export function rateLimit(key, max) {\n" +
      "  const n = (hits.get(key) ?? 0) + 1; hits.set(key, n);\n" +
      "  return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 };\n" +
      "}\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, call, formRoute, lib } = made;
const reset = (seeded) => {
  globalThis.__intakeAnswersChangedHits?.clear();
  return made.reset(seeded);
};

const saveRoute = await formRoute("intakes", "[intakeId]", "application");
const sendRoute = await formRoute("intakes", "[intakeId]", "application", "send");
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const throughRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "let-through");
const applyModel = await lib("applications", "intakes", "apply", "model.ts");
const mine = await lib("applications", "intakes", "apply", "mine.ts");
const fitLib = await lib("applications", "intakes", "apply", "answerFit.ts");

// The view-as guard answers with a real `NextResponse`, as the site's does.
{
  made.world.user = null;
  const probe = await saveRoute.PUT(new Request("https://naisi.invalid/api", { method: "PUT", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeAnswersChangedNR = probe?.constructor;
}

const MARK = "Question changed after sending";
for (const [uid, role, name, su] of [
  ["rhea", "committee", "Rhea Vance", true],
  ["cora", "member", "Cora Hale", false],
]) CAST[uid] = session(uid, role, su, name);

const NOW = () => new Date();
const user = (uid) => ({ uid, email: CAST[uid].email, role: CAST[uid].role, displayName: CAST[uid].displayName });
function seed() {
  const base = applySeed({
    term: { reviewerUids: ["tess", "lloyd", "rhea", "nadia"] },
    intake: { reviewerUids: ["lloyd", "rhea"] },
    over: { [settingsPath(INTAKE)]: { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null } },
  });
  base["users/rhea"] = userDoc(CAST.rhea);
  base["users/cora"] = userDoc(CAST.cora);
  return base;
}
const fresh = () => reset(seed());
const P = () => ({ roundId: TERM, intakeId: INTAKE });
const Q = () => ({ roundId: TERM, programmeId: INTAKE });
const FULL_WEEK = Array.from({ length: 7 }, () => "f".repeat(12));
const put = (who, body) => call(who, saveRoute.PUT, P(), { body });
const answers = (setId, values) => ({ kind: "answers", setId, answers: values });
async function sendAs(who) {
  assert.equal((await put(who, answers(SHARED_A, { hope: words(10) }))).status, 200);
  assert.equal((await put(who, answers(OWN_A, { explain: words(5) }))).status, 200);
  assert.equal((await put(who, { kind: "week", days: FULL_WEEK })).status, 200);
  const sent = await call(who, sendRoute.POST, P());
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
}
const through = (who, uid, body) => call(who, throughRoute.POST, { ...Q(), uid }, body === undefined ? {} : { body });
const one = (who, uid) => call(who, oneRoute.GET, { ...Q(), uid });
const text = (response) => JSON.stringify(response.body);
const page = (uid) => mine.loadOwnApplicationPage(world.db, user(uid), TERM, INTAKE, NOW());

const GONE = "An answer to a question that was removed";
const STRAY = "An answer whose whole section was removed";

/** Wen (waiting, kept back) sends; then the form changes in all three ways, and a section goes. */
async function changedAfterSending() {
  fresh();
  await sendAs("wen");
  const stored = world.db.read(appPath("wen"));
  world.db.poke(appPath("wen"), { answers: { ...stored.answers, [OWN_A]: { ...stored.answers[OWN_A], oldq: GONE }, "section-gone": { x: STRAY } } });
  // (b) a shared question becomes a choice the written answer is not one of; (c) a new required question; (a) `oldq` was never there now.
  const shared = world.db.read(setPath(SHARED_A));
  world.db.poke(setPath(SHARED_A), { questions: shared.questions.map((each) => (each.id === "hope" ? { ...each, type: "choice", options: ["Yes", "No"], minWords: null, maxWords: null } : each)) });
  const own = world.db.read(setPath(OWN_A));
  world.db.poke(setPath(OWN_A), { questions: [...own.questions, { id: "newq", text: "A brand new question?", help: "", type: "short", options: [], minWords: null, maxWords: null, required: true, scored: false }] });
  world.db.poke(settingsPath(INTAKE), { questionsLockedAt: null });
  world.mail.length = 0;
}

const questionOf = (view, sectionId, id) => view.sections.find((section) => section.id === sectionId).questions.find((each) => each.id === id);

test("the marker is the owner's words, as a label", () => {
  assert.equal(fitLib.CHANGED_AFTER_SENDING, MARK);
});

describe("1. letting it through when the questions changed", () => {
  test("the first press says so and offers the second step; the lead is refused; the admin's second press lets it through and the record says so", async () => {
    await changedAfterSending();
    const first = await through("zach", "wen");
    assert.equal(first.status, 409);
    assert.equal(first.body.error, applyModel.KEPT_BACK_NO_LONGER_FITS);
    assert.equal(first.body.noLongerFits, true);
    assert.ok(world.db.read(appPath("wen")).keptBack, "still waiting");
    assert.equal(world.mail.length, 0);
    // A bare `anyway: false`, or a non-true value, is the first press.
    assert.equal((await through("zach", "wen", { anyway: "true" })).status, 409);
    // The lead sees neither: refused, and the application stays where it is.
    const lead = await through("tess", "wen", { anyway: true });
    assert.equal(lead.status, 403);
    assert.equal(lead.body.error, applyModel.KEPT_BACK_ONLY_ADMINS);
    for (const who of ["lloyd", "cora", "nadia", "bea", null]) assert.ok([401, 403, 404].includes((await through(who, "wen", { anyway: true })).status), String(who));
    assert.ok(world.db.read(appPath("wen")).keptBack);

    const done = await through("zach", "wen", { anyway: true });
    assert.equal(done.status, 200, text(done));
    const stored = world.db.read(appPath("wen"));
    assert.equal("keptBack" in stored, false);
    assert.equal(stored.letThrough.byUid, "zach");
    assert.equal(stored.letThrough.withAnswersThatDidNotFit, true);
    assert.ok(world.db.read(settingsPath(INTAKE)).questionsLockedAt, "the locks are stamped as any let-through stamps them");
    assert.equal(world.mail.length, 1, "the one receipt");
    // Once: a third press finds nothing waiting.
    assert.equal((await through("zach", "wen", { anyway: true })).status, 409);
    assert.equal(world.mail.length, 1);
  });

  test("an ordinary let-through records nothing of the kind, and the second step is no way round the other checks", async () => {
    fresh();
    await sendAs("wen");
    assert.equal((await through("zach", "wen")).status, 200);
    assert.equal("withAnswersThatDidNotFit" in world.db.read(appPath("wen")).letThrough, false);
    // `anyway` on one that is not waiting, or on a refused account, is refused as before.
    assert.equal((await through("zach", "wen", { anyway: true })).status, 409);
    fresh();
    await sendAs("wen");
    world.db.poke("users/wen", { role: "rejected" });
    assert.equal((await through("zach", "wen", { anyway: true })).status, 409);
  });
});

describe("2. nothing it said is lost", () => {
  async function letIn() {
    await changedAfterSending();
    assert.equal((await through("zach", "wen", { anyway: true })).status, 200);
  }

  test("the reviewer and the decider read (a), (b) and (c), the words verbatim, as plain text", async () => {
    await letIn();
    for (const who of ["lloyd", "tess", "zach"]) {
      const read = await one(who, "wen");
      assert.equal(read.status, 200, `${who}: ${text(read)}`);
      const view = read.body.application;
      // (b) the shared question that is now a choice: marked, the written answer as text.
      const hope = questionOf(view, SHARED_A, "hope");
      assert.equal(hope.changed, true);
      assert.equal(hope.answer, words(10));
      // (c) the new required question: marked, nothing written.
      const newq = questionOf(view, OWN_A, "newq");
      assert.equal(newq.changed, true);
      assert.equal(newq.answer, null);
      // A question that still fits is as it always was.
      const explain = questionOf(view, OWN_A, "explain");
      assert.equal("changed" in explain, false);
      assert.equal(explain.answer, words(5));
      // (a) under a question that is gone, in its section; and a section that is gone, in a last group.
      assert.deepEqual(view.sections.find((section) => section.id === OWN_A).unmatched, [GONE]);
      assert.deepEqual(view.strayAnswers, [STRAY]);
      // No score control for an answer with no question: only the questions carry `scored`, and these two are not any.
      assert.ok(!JSON.stringify(view.sections.map((section) => section.questions.map((each) => each.id))).includes("oldq"));
    }
  });

  test("a reviewer's search and score keys are as they were: an unmatched answer is not searched for them", async () => {
    await letIn();
    const list = await call("lloyd", listRoute.GET, Q(), { query: `?view=queue&q=${encodeURIComponent("removed")}` });
    assert.equal(list.status, 200, text(list));
    assert.ok(!text(list).includes(GONE));
  });

  test("the applicant reads the same, on their own page, before and after it is let through", async () => {
    await changedAfterSending();
    for (let round = 0; round < 2; round += 1) {
      const own = await page("wen");
      assert.equal(own.state, "sent");
      const hope = own.sections.find((section) => section.id === SHARED_A).questions.find((each) => each.id === "hope");
      assert.equal(hope.changed, true);
      assert.equal(hope.value, words(10));
      const newq = own.sections.find((section) => section.id === OWN_A).questions.find((each) => each.id === "newq");
      assert.equal(newq.changed, true);
      assert.equal(newq.value, null);
      assert.equal("changed" in own.sections.find((section) => section.id === OWN_A).questions.find((each) => each.id === "explain"), false);
      assert.deepEqual(own.sections.find((section) => section.id === OWN_A).unmatched, [GONE]);
      assert.deepEqual(own.strayAnswers, [STRAY]);
      if (round === 0) assert.equal((await through("zach", "wen", { anyway: true })).status, 200);
    }
  });

  test("a link answer that no longer fits is text with no Open button, and several choices read as one list of words", async () => {
    fresh();
    await sendAs("wen");
    world.db.poke(appPath("wen"), { answers: { [OWN_A]: { explain: words(5), link: "https://drive.google.com/a" } } });
    const set = world.db.read(setPath(OWN_A));
    world.db.poke(setPath(OWN_A), { questions: set.questions.map((each) => (each.id === "link" ? { ...each, type: "multi", options: ["A", "B"] } : each)) });
    const own = await page("wen");
    const link = own.sections.find((section) => section.id === OWN_A).questions.find((each) => each.id === "link");
    assert.equal(link.changed, true);
    assert.equal(link.value, "https://drive.google.com/a", "plain text: the page draws it with no Open button");
    const screen = (await import("node:fs")).readFileSync(join(process.cwd(), "src/features/applications/applyIntake/ReadOnlyAnswers.tsx"), "utf8");
    assert.match(screen, /question\.changed \?/);
    const reviewer = (await import("node:fs")).readFileSync(join(process.cwd(), "src/features/applications/intakeReview/OneApplication.tsx"), "utf8");
    assert.match(reviewer, /if \(question\.changed\)/);
  });
});

describe("3. an application whose answers all fit shows no marker anywhere", () => {
  test("not in the reviewer's, the decider's or the applicant's payload, and not on the page's code path", async () => {
    fresh();
    await sendAs("bea");
    for (const who of ["lloyd", "tess", "zach"]) {
      const read = await one(who, "bea");
      assert.equal(read.status, 200, text(read));
      assert.ok(!/changed|unmatched|strayAnswers|Question changed/.test(text(read)), `${who}: ${text(read)}`);
    }
    assert.ok(!/changed|unmatched|strayAnswers|Question changed/.test(JSON.stringify(await page("bea"))));
    // The same for a kept-back one let through in the ordinary way.
    fresh();
    await sendAs("wen");
    assert.equal((await through("zach", "wen")).status, 200);
    assert.ok(!/changed|unmatched|strayAnswers|Question changed/.test(text(await one("lloyd", "wen"))));
  });
});
