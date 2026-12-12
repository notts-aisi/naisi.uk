/**
 * THE PANGRAM CHECK AND THE CLAUDE READ ON AN INTAKE'S APPLICATION (run via `npm test`).
 *
 * Both services are faked as the combined form's own suite fakes them: the
 * Claude client records what it was asked and answers a fixed read, and
 * Pangram's `fetch` is faked. Held here:
 *
 * 1. They run ONLY on an admin's press, on one application: nothing is asked
 *    of either service by deciding, sending, listing or opening a page.
 * 2. Only an admin: the intake's lead, a reviewer, the lead of another
 *    intake, committee named on nothing, a member, the applicant, signed out
 *    and a view-as session are refused and nothing reaches either service.
 * 3. The admin-only block is in an admin's panel and absent from a lead's.
 * 4. What goes to either service carries the answers, and no name, address,
 *    account id, review, lean or score.
 * 5. Each says when it was last run and by whom, kept staff-only on the
 *    application's decision record, with a limit on how often.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { INTAKE, OWN_A, TERM, appPath, applySeed, words as lorem } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const CLAUDE_STUB = `
export const CLAUDE_MODEL = "claude-opus-5-5";
export function claudeConfigured() { return globalThis.__claudeKey !== false; }
export async function askClaudeForJson(input) {
  globalThis.__claudeAsked.push(input);
  if (globalThis.__duringCall) await globalThis.__duringCall();
  return globalThis.__claudeAnswer;
}`;

const made = makeWorld("__intakeDecideAssess", [["@/lib/ai/claude", CLAUDE_STUB]]);
const { world, reset, call, formRoute } = made;
const assessRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]", "assess");
const panelRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const decideRoute = panelRoute;
const sendRoute = await formRoute("programmes", "[programmeId]", "decide", "send");
const readyRoute = await formRoute("programmes", "[programmeId]", "decide", "ready");

CAST.bea = session("bea", "member", false, "Bea Lindqvist");
const P = (uid = "bea") => ({ roundId: TERM, programmeId: INTAKE, uid });
const Q = { roundId: TERM, programmeId: INTAKE };

let pangramBodies = [];
const LONG = lorem(80);

function seed() {
  const base = applySeed();
  base[appPath("bea")] = {
    termId: TERM, intakeId: INTAKE, uid: "bea", courseId: null, email: "bea-zq-address@example.com", displayName: "Bea Lindqvist-ZQNAME", via: "form",
    stage: "sent", answers: { [OWN_A]: { explain: `${LONG} zq-answer` } },
    sharedSnapshot: { aboutYou: { fullName: "Bea ZQFULL", preferredName: "Bea", universityEmail: "bea-uni-zq@students.example.com", universityEmailVerified: true, status: "undergraduate", statusOther: "", subject: "Physics", expectedGraduation: "2028-06", motivation: `${lorem(60)} motive`, interests: "" }, answers: { hope: `${lorem(30)} hope-zq` }, availability: null, takenAt: new Date() },
    sentAt: new Date(), afterDeadline: false, createdAt: new Date(), updatedAt: new Date(),
  };
  base[`users/bea`] = userDoc(CAST.bea);
  return base;
}

function fakes() {
  world.mail.length = 0;
  globalThis.__claudeKey = true;
  globalThis.__claudeAsked = [];
  globalThis.__duringCall = null;
  globalThis.__claudeAnswer = {
    ok: true, model: "claude-opus-5-5", usage: { inputTokens: 1, outputTokens: 1 },
    value: {
      summary: "A student who wants to test arguments.", strengths: ["Specific answers."], concerns: [], reviewers: "", toWeigh: [], thinAnswers: [],
      programmes: [{ programme: "AGI Strategy", lean: "strong", leanReason: "The answers engage.", fit: "Suits it." }],
    },
  };
  process.env.PANGRAM_API_KEY = "test-key";
  pangramBodies = [];
  globalThis.fetch = async (url, init = {}) => {
    if (!String(url).startsWith("https://text.external-api.pangram.com/")) throw new Error(`unexpected fetch to ${url}`);
    if (init.method === "POST") {
      pangramBodies.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ task_id: `t${pangramBodies.length}` }), { status: 200 });
    }
    return new Response(JSON.stringify({ stage: "STAGE_SUCCESS", prediction_short: "AI-Assisted", headline: "Moderately AI-assisted", fraction_ai: 0.1, fraction_ai_assisted: 0.6, fraction_human: 0.3 }), { status: 200 });
  };
}

const run = (who, part, extra = {}) => call(who, assessRoute.POST, P(), { body: { part }, ...extra });
const noServiceCalls = () => assert.deepEqual([globalThis.__claudeAsked.length, pangramBodies.length], [0, 0]);

describe("who may press", () => {
  test("only an admin: everybody else is refused and nothing reaches either service", async () => {
    reset(seed());
    fakes();
    for (const who of ["tess", "lloyd", "nadia", "yusuf", "nobody", "bea"]) {
      for (const part of ["claude", "pangram"]) assert.deepEqual([(await run(who, part)).status, (await run(who, part)).body], [404, { error: "Not found" }], who);
    }
    assert.equal((await run(null, "claude")).status, 401);
    assert.equal((await run("zach", "claude", { viewAs: true })).status, 403);
    assert.equal((await call("zach", assessRoute.POST, P(), { body: { part: "other" } })).status, 400);
    noServiceCalls();
    assert.equal(world.db.read(`intakeDecisions/${TERM}__${INTAKE}__bea`), undefined);
  });

  test("nothing else asks either service: deciding, sending, the panel and Ready to send do not", async () => {
    reset(seed());
    fakes();
    await call("tess", decideRoute.PUT, P(), { body: { kind: "decide", outcome: "decline" } });
    await call("tess", sendRoute.POST, Q, { body: { uid: "bea" } });
    await call("tess", panelRoute.GET, P());
    await call("zach", panelRoute.GET, P());
    await call("tess", readyRoute.GET, Q);
    noServiceCalls();
  });
});

describe("the block", () => {
  test("an admin's panel carries it, a lead's panel does not, and the key is absent rather than empty", async () => {
    reset(seed());
    fakes();
    const admin = await call("zach", panelRoute.GET, P());
    assert.equal(admin.status, 200);
    assert.deepEqual([admin.body.panel.assessment.claude, admin.body.panel.assessment.pangram], [null, null]);
    const lead = await call("tess", panelRoute.GET, P());
    assert.equal(lead.status, 200);
    assert.equal("assessment" in lead.body.panel, false);
    assert.ok(!/pangram|claude/i.test(JSON.stringify(lead.body)));
  });
});

describe("a press", () => {
  test("Pangram: asked once with the long answers and nothing that names the person, and says when and by whom", async () => {
    reset(seed());
    fakes();
    const done = await run("zach", "pangram");
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const sent = JSON.stringify(pangramBodies);
    assert.ok(sent.includes("zq-answer") && sent.includes("motive"));
    for (const secret of ["ZQNAME", "ZQFULL", "bea-zq-address", "bea-uni-zq"]) assert.ok(!sent.includes(secret), secret);
    assert.equal(pangramBodies.length, 1);
    assert.equal(done.body.assessment.pangram.byName, "Zach");
    assert.ok(done.body.assessment.pangram.answers.length >= 1);
    assert.equal(world.db.read(`intakeDecisions/${TERM}__${INTAKE}__bea`).assessment.pangram.byUid, "zach", "an account id, never a name");
    assert.equal(globalThis.__claudeAsked.length, 0, "a press on one part asks the other service nothing");
  });

  test("Claude: asked once, blind, with no name, address, review or score, and the read is kept", async () => {
    reset(seed());
    fakes();
    const done = await run("zach", "claude");
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(globalThis.__claudeAsked.length, 1);
    const asked = JSON.stringify(globalThis.__claudeAsked);
    assert.ok(asked.includes("zq-answer"));
    for (const secret of ["ZQNAME", "ZQFULL", "bea-zq-address", "bea-uni-zq", "Reviewer"]) assert.ok(!asked.includes(secret), secret);
    assert.equal(done.body.assessment.claude.lean, "strong");
    assert.equal(done.body.assessment.claude.byName, "Zach");
    assert.equal(done.body.assessment.claude.outOfDate, false);
    assert.equal(pangramBodies.length, 0);
  });

  test("an application deleted while Claude is asked leaves no decision document behind, and the claim is not left", async () => {
    reset(seed());
    fakes();
    const decisionPath = `intakeDecisions/${TERM}__${INTAKE}__bea`;
    globalThis.__duringCall = async () => {
      await world.db.collection("intakeApplications").doc(`${TERM}__${INTAKE}__bea`).delete();
      await world.db.collection("intakeDecisions").doc(`${TERM}__${INTAKE}__bea`).delete();
    };
    const done = await run("zach", "claude");
    assert.notEqual(done.status, 200);
    assert.equal(world.db.read(decisionPath), undefined, "no intakeDecisions document exists afterwards");
    assert.deepEqual(world.db.paths().filter((path) => path.startsWith("intakeDecisions/")), []);
  });

  test("an application deleted while Pangram checks leaves no decision document behind", async () => {
    reset(seed());
    fakes();
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      if (init.method === "POST") {
        await world.db.collection("intakeApplications").doc(`${TERM}__${INTAKE}__bea`).delete();
        await world.db.collection("intakeDecisions").doc(`${TERM}__${INTAKE}__bea`).delete();
      }
      return real(url, init);
    };
    const done = await run("zach", "pangram");
    assert.notEqual(done.status, 200);
    assert.deepEqual(world.db.paths().filter((path) => path.startsWith("intakeDecisions/")), []);
  });

  test("what is stored carries the term, the intake and the account beside the result", async () => {
    reset(seed());
    fakes();
    assert.equal((await run("zach", "claude")).status, 200);
    const stored = world.db.read(`intakeDecisions/${TERM}__${INTAKE}__bea`);
    assert.deepEqual([stored.termId, stored.intakeId, stored.uid], [TERM, INTAKE, "bea"]);
  });

  test("a limit on how often, a part that is not set up, and a claim let go when a call fails", async () => {
    reset(seed());
    fakes();
    assert.equal((await run("zach", "claude")).status, 200);
    const again = await run("zach", "claude");
    assert.equal(again.status, 429);
    assert.equal(globalThis.__claudeAsked.length, 1);
    delete process.env.PANGRAM_API_KEY;
    assert.equal((await run("zach", "pangram")).status, 409);
    fakes();
    reset(seed());
    fakes();
    globalThis.__claudeAnswer = { ok: false, reason: "Claude is down." };
    const failed = await run("zach", "claude");
    assert.deepEqual([failed.status, failed.body.error], [500, "Claude is down."]);
    assert.equal(world.db.read(`intakeDecisions/${TERM}__${INTAKE}__bea`).assessment.claudeClaimedAt, undefined, "the claim is let go");
    globalThis.__claudeAnswer = { ok: true, model: "m", usage: { inputTokens: 1, outputTokens: 1 }, value: { summary: "s", strengths: [], concerns: [], reviewers: "", toWeigh: [], thinAnswers: [], programmes: [{ programme: "AGI Strategy", lean: "weak", leanReason: "r", fit: "f" }] } };
    assert.equal((await run("zach", "claude")).status, 200);
  });

  test("with neither service set up, only an admin is told so: everybody else gets the one 404", async () => {
    reset(seed());
    fakes();
    globalThis.__claudeKey = false;
    delete process.env.PANGRAM_API_KEY;
    for (const who of ["tess", "lloyd", "nadia", "yusuf", "nobody", "bea"]) {
      for (const part of ["claude", "pangram"]) assert.deepEqual([(await run(who, part)).status, (await run(who, part)).body], [404, { error: "Not found" }], `${who} ${part}`);
    }
    for (const part of ["claude", "pangram"]) assert.equal((await run("zach", part)).status, 409, `an admin is told ${part} is not set up`);
    noServiceCalls();
    assert.equal(world.db.read(`intakeDecisions/${TERM}__${INTAKE}__bea`), undefined, "nothing was claimed");
  });

  test("an application that was not sent is refused", async () => {
    const base = seed();
    base[appPath("bea")] = { ...base[appPath("bea")], stage: "started", sentAt: null };
    reset(base);
    fakes();
    assert.equal((await run("zach", "claude")).status, 409);
    noServiceCalls();
  });
});

describe("the route asks the platform for the time the outside services need", () => {
  test("it sets maxDuration, as the combined form's equivalent routes do", () => {
    const routes = ["decide/applications/[uid]/assess", ""];
    const own = readFileSync(join(process.cwd(), "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]", routes[0], "route.ts"), "utf8");
    const theirs = readFileSync(join(process.cwd(), "src/app/api/admissions/forms/[roundId]/applications/[uid]/assessment/route.ts"), "utf8");
    assert.match(own, /export const maxDuration = 290;/);
    assert.equal(/export const maxDuration = (\d+);/.exec(own)[1], /export const maxDuration = (\d+);/.exec(theirs)[1]);
  });
});
