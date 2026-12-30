/**
 * APPLYING TO AN INTAKE, HELD TO THE LIVE CHECK AND TO WHAT IS ASKED NOW (run via `npm test`).
 *
 * Held here, each with the world's real handlers and libraries:
 *
 *  1. THE ORDER OF A PERSON'S COURSES asks the live question over every course it spans: it may change
 *     while at least one of the person's applications on the term is on an intake that still takes
 *     applications, and never on a term that is archived or being destroyed.
 *  2. A LINK ANSWER IS A LINK, on save and on send, by the rule the reader's own screen draws buttons by.
 *  3. THE SEND SENDS WHAT IS ASKED, AS IT IS ASKED NOW: an answer to a question no longer asked is
 *     dropped from the sent record, and one that no longer fits its question as stored refuses the
 *     send, pointing at that question.
 *  4. A DRAFT INTAKE is not named to somebody with no application to it, and a term being destroyed
 *     draws no form.
 *  5. THE TEST EMAIL asks whether the term takes writes before it sends, and its limit is per account.
 *  6. THE LOCK UNDER A RACE: every writer reads through its transaction before its first write (a
 *     guard over the tree, both ways), and a commit that lands between a writer's reads and its own
 *     commit makes it run again and meet the sent application.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CAST, INTAKE, INTAKE_TWO, OWN_A, SHARED_A, TERM, appPath, applySeed, rankingPath, setPath, settingsPath, words } from "./lib/intakeApplyWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const made = makeWorld("__intakeApplySecurity", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      '  return globalThis["__intakeApplySecurity"].viewAs ? globalThis["__intakeSecurityNR"].json({ error: "view-as" }, { status: 403 }) : null;\n' +
      "}\n" +
      'export async function getImpersonator() { return globalThis["__intakeApplySecurity"].viewAs ? { actorUid: "zach", actorName: "Zach" } : null; }\n' +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
]);
const { world, reset, call, formRoute, lib } = made;

const saveRoute = await formRoute("intakes", "[intakeId]", "application");
const sendRoute = await formRoute("intakes", "[intakeId]", "application", "send");
const rankRoute = await formRoute("intakes", "[intakeId]", "application", "ranking");
const testRoute = await formRoute("programmes", "[programmeId]", "intake", "confirmation-test");
{
  world.user = null;
  const probe = await saveRoute.PUT(new Request("https://naisi.invalid/api", { method: "PUT", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeSecurityNR = probe?.constructor;
}

const store = await lib("applications", "intakes", "apply", "store.ts");
const answers = await lib("applications", "intakes", "apply", "answers.ts");
const view = await lib("applications", "intakes", "apply", "view.ts");
const mine = await lib("applications", "intakes", "apply", "mine.ts");

const fresh = (options) => reset(applySeed(options));
const user = (uid) => ({ uid, email: CAST[uid].email, role: CAST[uid].role, displayName: CAST[uid].displayName });
const NOW = () => new Date();
const P = (intakeId = INTAKE) => ({ roundId: TERM, intakeId });
const put = (who, body, intakeId = INTAKE, extra = {}) => call(who, saveRoute.PUT, P(intakeId), { body, ...extra });
const send = (who, intakeId = INTAKE) => call(who, sendRoute.POST, P(intakeId), {});
const rank = (who, order, intakeId = INTAKE) => call(who, rankRoute.PUT, P(intakeId), { body: { order } });
const section = (setId, values) => ({ kind: "answers", setId, answers: values });
const FULL_WEEK = Array.from({ length: 7 }, () => "f".repeat(12));
const programme = (id, over) => world.db.poke(`admissionRounds/${TERM}`, Object.fromEntries(Object.entries(over).map(([k, v]) => [`programmes.${id}.${k}`, v])));

/** Bea has sent to the first intake and started the second. */
async function twoApplications() {
  assert.equal((await put("bea", section(SHARED_A, { hope: words(10) }))).status, 200);
  assert.equal((await put("bea", section(OWN_A, { explain: words(5) }))).status, 200);
  assert.equal((await put("bea", { kind: "week", days: FULL_WEEK })).status, 200);
  assert.equal((await send("bea")).status, 200);
  assert.equal((await put("bea", { kind: "start" }, INTAKE_TWO)).status, 200);
}

describe("1. the order of a person's courses is held to the live check", () => {
  test("changes while some course of the term takes applications, from either course's page", async () => {
    fresh();
    await twoApplications();
    assert.equal((await rank("bea", [INTAKE_TWO, INTAKE], INTAKE_TWO)).status, 200);
    // The first course closes: the second still takes applications, so the order may change, from either path.
    programme(INTAKE, { applications: "closed" });
    assert.equal((await rank("bea", [INTAKE, INTAKE_TWO], INTAKE)).status, 200);
    assert.deepEqual(world.db.read(rankingPath("bea")).order, { [INTAKE]: 1, [INTAKE_TWO]: 2 });
  });

  for (const [name, over] of [
    ["closed", { applications: "closed" }],
    ["a draft", { applications: "draft" }],
    ["joined by invitation", { joinMode: "invitation" }],
  ]) {
    test(`is refused, and the stored order is exactly as it was, when every course is ${name}`, async () => {
      fresh();
      await twoApplications();
      assert.equal((await rank("bea", [INTAKE_TWO, INTAKE], INTAKE_TWO)).status, 200);
      const before = JSON.stringify(world.db.read(rankingPath("bea")));
      programme(INTAKE, over);
      programme(INTAKE_TWO, over);
      for (const path of [INTAKE, INTAKE_TWO]) {
        const refused = await rank("bea", [INTAKE, INTAKE_TWO], path);
        assert.equal(refused.status, 403, path);
        assert.match(refused.body.error, /None of the courses you applied to this term is taking applications now/);
      }
      assert.equal(JSON.stringify(world.db.read(rankingPath("bea"))), before);
    });
  }

  test("is refused on a term that is archived or being destroyed, whatever the courses say", async () => {
    for (const over of [{ archived: true }, { destroying: true }]) {
      fresh();
      await twoApplications();
      world.db.poke(`admissionRounds/${TERM}`, over);
      const refused = await rank("bea", [INTAKE, INTAKE_TWO]);
      assert.equal(refused.status, 409);
      assert.equal(world.db.read(rankingPath("bea")), undefined);
    }
  });
});

describe("2. a link answer is a link", () => {
  test("the rule is the one the reader's screen draws an Open button by", () => {
    for (const ok of ["https://example.org/work", "https://a.example.org https://b.example.org", "http://example.org/x"]) {
      assert.equal(answers.isLinkAnswer(ok), true, ok);
    }
    for (const bad of ["n/a", "javascript:alert(1)", "no I won't, javascript:alert(1)", "example.org", "https://localhost/x", "https://a.example.org n/a", "https:// spaced"]) {
      assert.equal(answers.isLinkAnswer(bad), false, bad);
    }
  });

  test("a save refuses what is not a link in one sentence, and an empty answer to an optional link question is fine", async () => {
    fresh();
    const refused = await put("bea", section(OWN_A, { link: "no I won't, javascript:alert(1)" }));
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, answers.NOT_A_LINK);
    assert.equal(refused.body.questionId, "link");
    assert.equal(world.db.read(appPath("bea")), undefined, "nothing was written");
    assert.equal((await put("bea", section(OWN_A, { link: "https://example.org/work" }))).status, 200);
    assert.equal((await put("bea", section(OWN_A, { link: "" }))).status, 200);
    assert.equal(world.db.read(appPath("bea")).answers[OWN_A].link, undefined);
  });

  test("a send refuses a required link that is not one, from what is stored", async () => {
    const seed = applySeed();
    seed[setPath(OWN_A)].questions[1].required = true;
    reset(seed);
    await put("bea", section(SHARED_A, { hope: words(10) }));
    await put("bea", section(OWN_A, { explain: words(5), link: "https://example.org/work" }));
    await put("bea", { kind: "week", days: FULL_WEEK });
    world.db.poke(appPath("bea"), { [`answers.${OWN_A}.link`]: "n/a" });
    const refused = await send("bea");
    assert.equal(refused.status, 400);
    assert.ok(refused.body.issues.some((issue) => issue.questionId === "link" && issue.message === answers.NOT_A_LINK));
    assert.equal(world.db.read(appPath("bea")).stage, "started");
  });
});

describe("3. the send sends what is asked, as it is asked now", () => {
  const edit = (setId, change) => {
    const doc = world.db.read(setPath(setId));
    world.db.poke(setPath(setId), { questions: change(structuredClone(doc.questions)) });
  };
  const ready = async () => {
    assert.equal((await put("bea", section(SHARED_A, { hope: words(10) }))).status, 200);
    assert.equal((await put("bea", { kind: "week", days: FULL_WEEK })).status, 200);
  };

  test("a question changed from long to short, with an answer too long for a short one, refuses the send at that question", async () => {
    const seed = applySeed();
    seed[setPath(OWN_A)].questions[0] = { ...seed[setPath(OWN_A)].questions[0], minWords: null, maxWords: null };
    reset(seed);
    await ready();
    assert.equal((await put("bea", section(OWN_A, { explain: "word ".repeat(2000) }))).status, 200);
    edit(OWN_A, (questions) => questions.map((q) => (q.id === "explain" ? { ...q, type: "short" } : q)));
    const refused = await send("bea");
    assert.equal(refused.status, 400);
    const issue = refused.body.issues.find((each) => each.questionId === "explain");
    assert.ok(issue, JSON.stringify(refused.body));
    assert.match(issue.message, /no longer fits the question as it is asked now/);
    assert.equal(world.db.read(appPath("bea")).stage, "started");
    assert.equal(world.mail.length, 0);
  });

  test("a deleted question's answer is not in the sent record, in the application or in the snapshot", async () => {
    fresh();
    await ready();
    assert.equal((await put("bea", section(SHARED_A, { hope: words(10), note: "kept for now" }))).status, 200);
    assert.equal((await put("bea", section(OWN_A, { explain: words(5), link: "https://example.org/work" }))).status, 200);
    edit(OWN_A, (questions) => questions.filter((q) => q.id !== "link"));
    edit(SHARED_A, (questions) => questions.filter((q) => q.id !== "note"));
    assert.equal((await send("bea")).status, 200);
    const sent = world.db.read(appPath("bea"));
    assert.deepEqual(Object.keys(sent.answers[OWN_A]), ["explain"]);
    assert.deepEqual(Object.keys(sent.sharedSnapshot.answers), ["hope"]);
  });

  test("an answer to a section that is gone is dropped too, and what is kept is exactly what was asked", async () => {
    fresh();
    await ready();
    assert.equal((await put("bea", section(OWN_A, { explain: words(5) }))).status, 200);
    world.db.poke(appPath("bea"), { "answers.a-section-that-went": { old: "answer" } });
    assert.equal((await send("bea")).status, 200);
    assert.deepEqual(Object.keys(world.db.read(appPath("bea")).answers), [OWN_A]);
  });
});

describe("4. what the pages name, and what a term being destroyed draws", () => {
  test("a draft intake is missing to somebody with no application to it, and to nobody who has one", async () => {
    fresh();
    programme(INTAKE, { applications: "draft" });
    assert.equal((await view.loadApplyPage(world.db, user("bea"), TERM, INTAKE, NOW())).state, "missing");
    assert.equal((await mine.loadOwnApplicationPage(world.db, user("bea"), TERM, INTAKE, NOW())).state, "missing");
    // One that was open, was started, and is a draft again: its owner is still shown where they are.
    fresh();
    assert.equal((await put("bea", { kind: "start" })).status, 200);
    programme(INTAKE, { applications: "draft" });
    assert.equal((await view.loadApplyPage(world.db, user("bea"), TERM, INTAKE, NOW())).state, "unavailable");
    assert.equal((await mine.loadOwnApplicationPage(world.db, user("bea"), TERM, INTAKE, NOW())).state, "started");
  });

  test("a term being destroyed draws no form, as one that is archived does", async () => {
    for (const over of [{ archived: true }, { destroying: true }]) {
      fresh({ term: over });
      const page = await view.loadApplyPage(world.db, user("bea"), TERM, INTAKE, NOW());
      assert.equal(page.state, "unavailable", JSON.stringify(over));
    }
  });
});

describe("5. the test of the confirmation email", () => {
  const press = (who, programmeId = INTAKE) => call(who, testRoute.POST, { roundId: TERM, programmeId }, { body: { kind: "confirmation" } });

  test("an archived or destroying term is refused before anything is sent", async () => {
    for (const over of [{ archived: true }, { destroying: true }]) {
      fresh();
      world.db.poke(`admissionRounds/${TERM}`, over);
      const refused = await press("zach");
      assert.equal(refused.status, 409, JSON.stringify(over));
      assert.equal(world.mail.length, 0, "nothing was emailed");
    }
  });

  test("the limit is per account: the eleventh press in ten minutes is refused, from whatever address", async () => {
    fresh();
    for (let at = 0; at < 10; at += 1) assert.equal((await press("tess")).status, 200, `press ${at + 1}`);
    assert.equal((await press("tess")).status, 429);
    assert.equal((await press("zach")).status, 200, "another account has its own");
    const source = readFileSync(join(ROOT, "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/confirmation-test/route.ts"), "utf8");
    assert.match(source, /rateLimit\(`intake-confirmation-test:\$\{user\.uid\}`/);
  });
});

describe("6. the lock under a race", () => {
  const APPLY_DIR = "src/lib/applications/intakes/apply";
  const WRITERS = {
    [`${APPLY_DIR}/store.ts#saveIntakeApplication`]: { reads: [/openContext\(/, /reader\.doc\(refs\.application\)/] },
    [`${APPLY_DIR}/store.ts#saveRanking`]: { reads: [/openContext\(/, /readOwnState\(/] },
    [`${APPLY_DIR}/store.ts#sendIntakeApplication`]: {
      reads: [/openContext\(/, /readOwnState\(/, /reader\.doc\(settingsRef\)/],
    },
    [`${APPLY_DIR}/replyStore.ts#recordIntakeReply`]: { reads: [/openContext\(/, /reader\.doc\(appRef\)/, /reader\.query\(/, /reader\.docs\(\[rowRef/] },
    // Accepting the group a person was asked to accept: their application, their own seat and the group shown.
    [`${APPLY_DIR}/groupAnswerStore.ts#recordGroupAnswer`]: { reads: [/openContext\(/, /reader\.doc\(appRef\)/, /reader\.doc\(seatRef\)/] },
    // Asking for a different group: their application and seat, the run's groups and their own requests, then one request.
    [`${APPLY_DIR}/groupAskStore.ts#recordGroupAsk`]: { reads: [/openContext\(/, /readOwn\(/, /liveGroups\(/, /ownAsks\(/] },
    [`${APPLY_DIR}/accessRequirements.ts#saveOwnTermAccessRequirements`]: { reads: [/openContext\(/, /reader\.doc\(appRef\)/] },
    ["src/lib/applications/intakes/confirmationRecord.ts#recordConfirmationTest"]: { reads: [/read\(db, tx, /] },
  };

  /** The body of every exported function under the apply folder, and the test-record writer, that runs a transaction. */
  function transactionWriters() {
    const files = [
      ...readdirSync(join(ROOT, APPLY_DIR)).filter((name) => name.endsWith(".ts")).map((name) => `${APPLY_DIR}/${name}`),
      "src/lib/applications/intakes/confirmationRecord.ts",
    ];
    const found = new Map();
    for (const file of files) {
      const source = readFileSync(join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^[ \t]*\/\/.*$/gm, " ");
      for (const match of source.matchAll(/export async function (\w+)\s*\(/g)) {
        const rest = source.slice(match.index);
        const end = rest.search(/\n}\n/);
        const body = rest.slice(0, end === -1 ? rest.length : end);
        if (/\.runTransaction\s*\(/.test(body)) found.set(`${file}#${match[1]}`, body);
      }
    }
    return found;
  }

  test("every writer that runs a transaction is listed, and every listed one still does (both ways)", () => {
    assert.deepEqual([...transactionWriters().keys()].sort(), Object.keys(WRITERS).sort());
  });

  test("each reads through its transaction before its first write, and reads nothing outside it", () => {
    const found = transactionWriters();
    for (const [key, { reads }] of Object.entries(WRITERS)) {
      const body = found.get(key);
      const inside = body.slice(body.search(/\.runTransaction\s*\(/));
      const firstWrite = inside.search(/\btx\.(?:set|update|create|delete)\s*\(|\bsaveUsualWeek\(|\bsaveCampuses\(/);
      assert.ok(firstWrite !== -1, `${key} writes nothing: it is no writer`);
      for (const pattern of reads) {
        const at = inside.search(pattern);
        assert.ok(at !== -1 && at < firstWrite, `${key} does not read ${pattern} before its first write`);
      }
      assert.match(inside, /readerOf\(db, tx\)|read\(db, tx, /, `${key} reads through the database and not its transaction`);
      assert.doesNotMatch(inside, /(?<!tx)\.get\(\)/, `${key} reads a document outside its transaction`);
    }
  });

  /** A commit that lands between the writer's reads and its own commit: what Firestore sees as a conflict. */
  const interleave = (fn) => {
    world.db.beforeCommit = fn;
  };
  const sent = (uid) => world.db.poke(appPath(uid), { stage: "sent", sentAt: new Date() });

  test("a save that loses a race to a send runs again, meets the sent application and changes nothing", async () => {
    fresh();
    assert.equal((await put("bea", section(OWN_A, { explain: words(5) }))).status, 200);
    interleave(() => sent("bea"));
    await assert.rejects(
      store.saveIntakeApplication(world.db, user("bea"), TERM, INTAKE, section(OWN_A, { explain: "a late change to the answer" }), NOW()),
      (err) => err.status === 409 && /already sent/.test(err.message),
    );
    const after = world.db.read(appPath("bea"));
    assert.equal(after.answers[OWN_A].explain, words(5), "the late change did not land");
    assert.equal(after.stage, "sent");
  });

  test("two sends: the one that loses runs again and is refused, so one application is sent and one receipt owed", async () => {
    fresh();
    assert.equal((await put("bea", section(SHARED_A, { hope: words(10) }))).status, 200);
    assert.equal((await put("bea", section(OWN_A, { explain: words(5) }))).status, 200);
    assert.equal((await put("bea", { kind: "week", days: FULL_WEEK })).status, 200);
    interleave(() => sent("bea"));
    await assert.rejects(store.sendIntakeApplication(world.db, user("bea"), TERM, INTAKE, NOW()), (err) => err.status === 409 && /already sent/.test(err.message));
    // The lock was not stamped by the loser, so the winner's stamp (made in its own transaction) is the only one.
    assert.equal(world.db.read(settingsPath(INTAKE)).questionsLockedAt, null);
  });

  test("a week saved against a send is refused, and the person's week is not written", async () => {
    fresh();
    assert.equal((await put("bea", section(OWN_A, { explain: words(5) }))).status, 200);
    interleave(() => sent("bea"));
    await assert.rejects(
      store.saveIntakeApplication(world.db, user("bea"), TERM, INTAKE, { kind: "week", days: FULL_WEEK }, NOW()),
      (err) => err.status === 409,
    );
    // Bea's record holds the main campus Bea gave and no week: the refused save wrote nothing to it.
    assert.deepEqual(world.db.read("availability/bea"), { mainCampus: "jubilee" });
  });
});
