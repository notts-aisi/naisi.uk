/**
 * APPLYING TO AN INTAKE: THE RECORDS AND THE LIBRARY (run via `npm test`).
 *
 * `src/lib/applications/intakes/apply/` is run for real against a small
 * in-memory Firestore (`tests/lib/applicationsStore.mjs`) holding Spring
 * 2027 taking applications (`tests/lib/intakeApplyWorld.mjs`). Held here:
 *
 * 1. THE RECORDS read back fail closed: a stage that cannot be read is not
 *    "sent" for showing and IS sent for refusing a change.
 * 2. ANSWERS are held to their type and, for writing, to the word range, by
 *    the one function the screen and the server both ask.
 * 3. A PERSON starts an application, leaves, comes back to what they wrote
 *    and sends it: the shared answers go through saved answers, the
 *    snapshot is taken at the send, and both locks are stamped.
 * 4. THE START, THE SAVE AND THE SEND each read the intake LIVE: one that
 *    opened since the page was drawn lets them in, one that closed refuses.
 * 5. SEND is refused for a missing required answer, a count outside the
 *    range, a draft, closed or invitation-only intake, an archived term, a
 *    term being destroyed, a second send, and a lock that cannot be read.
 * 6. AFTER SENDING nothing changes the application, and a changed saved
 *    answer leaves it as it was sent.
 * 7. A SECOND APPLICATION starts with the shared sections done, and asks
 *    for the order; the order is one record for both.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { CAST, INTAKE, INTAKE_TWO, TERM, OWN_A, OWN_TWO, OWN_TIME, SHARED_A, SHARED_B, appPath, applySeed, rankingPath, settingsPath, words } from "./lib/intakeApplyWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const made = makeWorld("__intakeApplyLibrary");
const { world, reset, lib } = made;

const store = await lib("applications", "intakes", "apply", "store.ts");
const normalise = await lib("applications", "intakes", "apply", "normalise.ts");
const answers = await lib("applications", "intakes", "apply", "answers.ts");
const progress = await lib("applications", "intakes", "apply", "progress.ts");
const formNormalise = await lib("applications", "intakes", "formNormalise.ts");
const windowLib = await lib("applications", "intakes", "apply", "window.ts");
const viewLib = await lib("applications", "intakes", "view.ts");

const NOW = () => new Date();
const user = (uid) => ({ uid, email: CAST[uid].email, role: CAST[uid].role, displayName: CAST[uid].displayName });
const fresh = (options) => reset(applySeed(options));

const answer = (setId, body, uid = "bea", intakeId = INTAKE) =>
  store.saveIntakeApplication(world.db, user(uid), TERM, intakeId, { kind: "answers", setId, answers: body }, NOW());
const week = (days, uid = "bea") => store.saveIntakeApplication(world.db, user(uid), TERM, INTAKE, { kind: "week", days }, NOW());
const send = (uid = "bea", intakeId = INTAKE) => store.sendIntakeApplication(world.db, user(uid), TERM, intakeId, NOW());
const refused = async (promise, status, pattern) => {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, "ApplyRefusal", String(err?.stack ?? err));
    assert.equal(err.status, status);
    if (pattern) assert.match(err.message, pattern);
    return true;
  });
};

/** Everything a person needs to have answered for a send to go. */
async function fillIn(uid = "bea") {
  await answer(SHARED_A, { hope: words(10) }, uid);
  await answer(OWN_A, { explain: words(5) }, uid);
  await week(Array.from({ length: 7 }, () => "f".repeat(12)), uid);
}

describe("the records read back fail closed", () => {
  test("a stage that cannot be read is not sent for showing and is sent for refusing a change", () => {
    const id = `${TERM}__${INTAKE}__bea`;
    for (const stage of ["draft", 7, null, undefined, "SENT"]) {
      const read = normalise.normaliseIntakeApplication(id, { stage, answers: {} });
      assert.equal(read.stage, "started", `stage ${String(stage)} shows as not sent`);
      assert.equal(read.wasSent, stage !== undefined, `stage ${String(stage)}`);
    }
    const sent = normalise.normaliseIntakeApplication(id, { stage: "sent", sentAt: new Date() });
    assert.equal(sent.stage, "sent");
    assert.equal(sent.wasSent, true);
    // `sentAt` alone says sent for refusing, and does not say it for showing.
    const stamped = normalise.normaliseIntakeApplication(id, { stage: "started", sentAt: new Date() });
    assert.equal(stamped.stage, "started");
    assert.equal(stamped.wasSent, true);
    const open = normalise.normaliseIntakeApplication(id, { stage: "started", sentAt: null });
    assert.equal(open.wasSent, false);
  });

  test("a result and a reply are declared and never carried", () => {
    const read = normalise.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, { stage: "sent", sentAt: new Date(), result: { kind: "accepted" }, reply: "x" });
    assert.equal(read.result, null);
    assert.equal(read.reply, null);
  });

  test("an id that is not an application's reads as nothing; a prototype name is never a key", () => {
    assert.equal(normalise.normaliseIntakeApplication("not an id", {}), null);
    const read = normalise.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, {
      answers: { "__proto__": { a: "x" }, set1: { constructor: "y", ok: "z", bad: { nested: 1 } } },
    });
    assert.deepEqual(Object.keys(read.answers), ["set1"]);
    assert.deepEqual(read.answers.set1, { ok: "z" });
    const saved = normalise.normaliseSavedAnswers("bea", { answers: { constructor: { value: "x" }, q1: { value: ["a", "a", 3, "b"] }, q2: { value: 5 } } });
    assert.deepEqual(Object.keys(saved.answers), ["q1"]);
    assert.deepEqual(saved.answers.q1.value, ["a", "b"]);
  });

  test("a ranking keeps whole places from one", () => {
    const ranking = normalise.normaliseTermRanking(`${TERM}__bea`, { order: { a: 1, b: 2.5, c: 0, d: "1", e: 3 } });
    assert.deepEqual(ranking.places, { a: 1, e: 3 });
    assert.equal(normalise.normaliseTermRanking("nope", {}), null);
  });
});

describe("answers are held to their type and range", () => {
  const set = (id) => formNormalise.normaliseFormSet(id, TERM, world.db.read(`admissionRounds/${TERM}/questionSets/${id}`));
  fresh();
  const hope = set(SHARED_A).questions[0];
  const how = set(SHARED_B).questions[1];
  const done = set(SHARED_B).questions[2];
  const link = set(OWN_A).questions[1];

  test("writing is trimmed, blank is no answer, a non-string is refused", () => {
    assert.deepEqual(answers.cleanAnswer(hope, "  some words \r\n here "), { ok: true, value: "some words \n here" });
    assert.deepEqual(answers.cleanAnswer(hope, "   "), { ok: true, value: null });
    assert.equal(answers.cleanAnswer(hope, 5).ok, false);
    assert.equal(answers.cleanAnswer(hope, ["a"]).ok, false);
    assert.equal(answers.cleanAnswer(hope, "x".repeat(12_001)).ok, false);
    assert.equal(answers.cleanAnswer(link, "x".repeat(2001)).ok, false);
  });

  test("a choice is one of the options; several are a list of them, in the question's order", () => {
    assert.deepEqual(answers.cleanAnswer(how, "A little"), { ok: true, value: "A little" });
    assert.equal(answers.cleanAnswer(how, "Everything").ok, false);
    assert.equal(answers.cleanAnswer(how, ["A little"]).ok, false);
    assert.deepEqual(answers.cleanAnswer(done, ["None yet", "Python", "Python"]), { ok: true, value: ["Python", "None yet"] });
    assert.equal(answers.cleanAnswer(done, ["Python", "Rust"]).ok, false);
    assert.equal(answers.cleanAnswer(done, "Python").ok, false);
  });

  test("the grid is never answered as a question", () => {
    const grid = set(SHARED_B).questions[0];
    assert.equal(answers.cleanAnswer(grid, "anything").ok, false);
  });

  test("a word range is held with the same count the meter shows", () => {
    assert.match(answers.questionProblem(hope, words(4)), /at least 5 words\. It has 4/);
    assert.equal(answers.questionProblem(hope, words(5)), null);
    assert.equal(answers.questionProblem(hope, words(40)), null);
    assert.match(answers.questionProblem(hope, words(41)), /at most 40 words\. It has 41/);
    assert.equal(answers.questionProblem(hope, ""), answers.REQUIRED);
    assert.equal(answers.questionProblem(how, undefined), null);
  });
});

describe("a person starts, leaves, comes back and sends", () => {
  test("every step of it, as a member", async () => {
    fresh();
    // Nothing exists until the first save.
    assert.equal(world.db.read(appPath("bea")), undefined);
    await answer(SHARED_A, { hope: words(10), note: "hello" });
    const started = world.db.read(appPath("bea"));
    assert.equal(started.stage, "started");
    assert.equal(started.sentAt, null);
    assert.equal(started.email, "bea@example.com", "the address is the session's");
    assert.equal(started.courseId, world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].courseId);
    assert.deepEqual(started.answers, {}, "shared answers are not in the application");
    assert.equal(world.db.read("savedAnswers/bea").answers.hope.value, words(10));
    assert.equal("result" in started, false);
    assert.equal("reply" in started, false);

    await answer(OWN_A, { explain: words(4), link: "https://example.org/work" });
    assert.deepEqual(world.db.read(appPath("bea")).answers[OWN_A], { explain: words(4), link: "https://example.org/work" });

    // Leaving and coming back: the same state is read.
    const context = await (await lib("applications", "intakes", "apply", "context.ts")).loadApplyContext(world.db, (await lib("applications", "intakes", "apply", "context.ts")).readerOf(world.db), TERM, INTAKE, NOW());
    assert.equal(context.ok, true);
    const state = await store.readOwnState(world.db, (await lib("applications", "intakes", "apply", "context.ts")).readerOf(world.db), context.context, "bea");
    assert.equal(state.application.answers[OWN_A].link, "https://example.org/work");
    assert.equal(state.saved.answers.hope.value, words(10));

    // The explain answer is four words and the range wants three to thirty: fine. Make it fail the range, then fix it.
    await answer(OWN_A, { explain: words(31) });
    await week(Array.from({ length: 7 }, () => "f".repeat(12)));
    await refused(send(), 400, /need attention/);
    await answer(OWN_A, { explain: words(6) });

    const sent = await send();
    assert.equal(sent.to, "bea@example.com");
    assert.equal(sent.course, "AGI Strategy Fellowship");
    assert.equal(sent.term, "Spring 2027");
    const stored = world.db.read(appPath("bea"));
    assert.equal(stored.stage, "sent");
    assert.ok(stored.sentAt instanceof Date);
    assert.equal(stored.afterDeadline, false);
    assert.equal(stored.sharedSnapshot.answers.hope, words(10));
    assert.equal(stored.sharedSnapshot.answers.note, "hello");
    assert.equal(stored.sharedSnapshot.aboutYou.fullName, "Bea Lindqvist", "the account name stands in for a full name, as About you does");
    assert.equal(stored.sharedSnapshot.aboutYou.preferredName, "Bea");
    assert.equal(stored.sharedSnapshot.aboutYou.universityEmailVerified, true);
    assert.equal(stored.sharedSnapshot.availability.days.length, 7);
    assert.ok(stored.sharedSnapshot.takenAt instanceof Date);
    // Both locks are stamped, and nothing else of either document moved.
    assert.ok(world.db.read(settingsPath(INTAKE)).questionsLockedAt instanceof Date);
    assert.equal(world.db.read(settingsPath(INTAKE_TWO)).questionsLockedAt, null);
    assert.ok(world.db.read(`admissionRounds/${TERM}`).sharedLockedAt instanceof Date);
  });

  test("a pending account applies, and its send goes through, kept back until its address is checked and an admin lets it through", async () => {
    fresh();
    await fillIn("wen");
    const sent = await send("wen");
    assert.equal(sent.keptBack, true);
    assert.equal(world.db.read(appPath("wen")).stage, "sent");
    assert.equal(world.db.read(appPath("wen")).keptBack.reason, "unconfirmed-email");
    assert.equal(world.db.read(settingsPath(INTAKE)).questionsLockedAt, null, "the intake's question lock is not stamped by a send that is kept back");
  });

  test("an account that never joined cannot start an application, and one that had started cannot send it", async () => {
    const seed = applySeed();
    delete seed["users/bea"];
    reset(seed);
    await refused(answer(OWN_A, { explain: words(5) }), 409, /Finish setting up your account/);
    assert.equal(world.db.read(appPath("bea")), undefined, "nothing is created");
    // One that had started before (so it has an application) is not locked out of it, and still cannot send.
    seed[appPath("bea")] = { termId: TERM, intakeId: INTAKE, uid: "bea", courseId: null, email: "bea@example.com", displayName: "Bea Lindqvist", via: "form", stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false };
    reset(seed);
    await fillIn();
    await refused(send(), 409, /join request first/);
  });

  test("a send after the apply-by instant is kept and marked", async () => {
    fresh({ intake: { applyBy: new Date(Date.now() - 60_000), opensAt: new Date(Date.now() - 86_400_000) } });
    await fillIn();
    await send();
    assert.equal(world.db.read(appPath("bea")).afterDeadline, true);
  });
});

describe("the intake is read live at the start, the save and the send", () => {
  test("one that closed since the page was drawn refuses a start, a save and a send", async () => {
    fresh({ intake: { applications: "closed" } });
    await refused(answer(OWN_A, { explain: words(5) }), 403, /have closed/);
    assert.equal(world.db.read(appPath("bea")), undefined, "a refused start leaves nothing behind");
    fresh();
    await fillIn();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "closed" });
    await refused(answer(OWN_A, { explain: words(5) }), 403, /have closed/);
    await refused(send(), 403, /have closed/);
    assert.equal(world.db.read(appPath("bea")).stage, "started");
  });

  test("one that opened since the page was drawn lets them in", async () => {
    fresh({ intake: { applications: "draft" } });
    await refused(answer(OWN_A, { explain: words(5) }), 404, /no application form here/);
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "open" });
    await answer(OWN_A, { explain: words(5) });
    assert.ok(world.db.read(appPath("bea")));
  });

  test("an intake whose opening day is still ahead says so", async () => {
    fresh({ intake: { applications: "open", opensAt: new Date(Date.now() + 86_400_000) } });
    await refused(answer(OWN_A, { explain: words(5) }), 403, /haven’t opened yet/);
  });

  test("an invitation-only intake takes none", async () => {
    fresh({ intake: { joinMode: "invitation" } });
    await refused(answer(OWN_A, { explain: words(5) }), 403, /invitation/);
  });

  test("a term that is archived or being destroyed takes nothing", async () => {
    fresh({ term: { archived: true } });
    await refused(answer(OWN_A, { explain: words(5) }), 409, /archived/);
    fresh({ term: { destroying: true } });
    await refused(answer(OWN_A, { explain: words(5) }), 409, /being destroyed/);
    fresh();
    await fillIn();
    world.db.poke(`admissionRounds/${TERM}`, { destroying: true });
    await refused(send(), 409, /being destroyed/);
  });

  test("a combined form, an unknown intake and a prototype name all read the same", async () => {
    fresh();
    for (const [term, intake] of [["autumn-2026__sm4llt3rm", INTAKE], [TERM, "no-such-intake"], [TERM, "__proto__"], ["__proto__", INTAKE], [TERM, "a__b"]]) {
      await assert.rejects(
        store.saveIntakeApplication(world.db, user("bea"), term, intake, { kind: "start" }, NOW()),
        (err) => err.status === 404 && /no application form here/.test(err.message),
        `${term} ${intake}`,
      );
    }
  });
});

describe("send is refused, in a sentence each", () => {
  test("nothing started", async () => {
    fresh();
    await refused(send(), 409, /haven’t started/);
  });

  test("a required answer missing, and an answer outside its range", async () => {
    fresh();
    await answer(OWN_A, { explain: words(5) });
    await refused(send(), 400, /need attention/);
    await answer(SHARED_A, { hope: words(2) });
    try {
      await send();
      assert.fail("a send with an answer under its range went through");
    } catch (err) {
      assert.equal(err.status, 400);
      assert.ok(err.extra.issues.some((issue) => issue.questionId === "hope" && /at least 5 words/.test(issue.message)));
    }
    assert.equal(world.db.read(appPath("bea")).stage, "started");
  });

  test("a second send", async () => {
    fresh();
    await fillIn();
    await send();
    await refused(send(), 409, /already sent/);
  });

  test("a lock that cannot be read refuses, and a send never creates the document", async () => {
    fresh();
    await fillIn();
    world.db.poke(settingsPath(INTAKE), { questionsLockedAt: "tomorrow" });
    await refused(send(), 409, /settings could not be read/);
    fresh();
    await fillIn();
    world.db.seed(settingsPath(INTAKE), undefined);
    const before = world.db.paths().length;
    await assert.rejects(send());
    fresh();
    await fillIn();
    world.db.poke(`admissionRounds/${TERM}`, { sharedLockedAt: 12 });
    await refused(send(), 409, /term’s settings could not be read/);
    assert.ok(before > 0);
  });

  test("a locked document is stamped only when it reads open", async () => {
    fresh();
    const earlier = new Date("2027-01-02T10:00:00Z");
    world.db.poke(settingsPath(INTAKE), { questionsLockedAt: earlier });
    world.db.poke(`admissionRounds/${TERM}`, { sharedLockedAt: earlier });
    await fillIn();
    await send();
    assert.equal(world.db.read(settingsPath(INTAKE)).questionsLockedAt.getTime(), earlier.getTime());
    assert.equal(world.db.read(`admissionRounds/${TERM}`).sharedLockedAt.getTime(), earlier.getTime());
  });
});

describe("after sending nothing changes the application", () => {
  test("every writer is tried by the owner, and the application is byte for byte what it was", async () => {
    fresh();
    await fillIn();
    await send();
    const before = JSON.stringify(world.db.read(appPath("bea")));
    const tries = [
      () => answer(OWN_A, { explain: "changed words here now" }),
      () => answer(SHARED_A, { hope: "changed words here now please" }),
      () => week(Array.from({ length: 7 }, () => "0".repeat(12))),
      () => store.saveIntakeApplication(world.db, user("bea"), TERM, INTAKE, { kind: "start" }, NOW()),
      () => send(),
    ];
    for (const attempt of tries) await refused(attempt(), 409, /already sent/);
    assert.equal(JSON.stringify(world.db.read(appPath("bea"))), before);
  });

  test("a stage that cannot be read refuses every change", async () => {
    fresh();
    await fillIn();
    world.db.poke(appPath("bea"), { stage: "weird" });
    await refused(answer(OWN_A, { explain: words(6) }), 409, /already sent/);
    await refused(send(), 409, /already sent/);
  });

  test("a saved answer changed later leaves the sent application as it was sent", async () => {
    fresh();
    await fillIn();
    await send();
    const snapshot = JSON.stringify(world.db.read(appPath("bea")).sharedSnapshot);
    // The person starts another application and changes a saved answer there.
    await store.saveIntakeApplication(world.db, user("bea"), TERM, INTAKE_TWO, { kind: "answers", setId: SHARED_A, answers: { hope: `${words(9)} more` } }, NOW());
    assert.equal(world.db.read("savedAnswers/bea").answers.hope.value, `${words(9)} more`);
    assert.equal(JSON.stringify(world.db.read(appPath("bea")).sharedSnapshot), snapshot);
  });
});

describe("a second application", () => {
  test("starts with the shared sections done, and asks for the order", async () => {
    fresh();
    await fillIn();
    await send();
    const reader = (await lib("applications", "intakes", "apply", "context.ts")).readerOf(world.db);
    const contexts = await lib("applications", "intakes", "apply", "context.ts");
    const loaded = await contexts.loadApplyContext(world.db, reader, TERM, INTAKE_TWO, NOW());
    const state = await store.readOwnState(world.db, reader, loaded.context, "bea");
    const walked = store.progressOf(loaded.context, state);
    const byId = Object.fromEntries(walked.steps.map((step) => [step.id, step]));
    assert.equal(byId[`set:${SHARED_A}`].done, true, "the shared writing is filled in from saved answers");
    assert.equal(byId[`set:${SHARED_B}`].optional, true, "a section of optional questions nobody has answered in is neither done nor owed");
    assert.equal(byId[`set:${SHARED_B}`].done, false);
    assert.equal(byId[`set:${OWN_TWO}`].done, false, "the course's own is new");
    assert.equal(store.needsRanking(state), true);
    assert.ok(walked.blockers.some((blocker) => /rather do/.test(blocker.message)), "the order is owed");

    // Start it, answer its own, paint nothing new (the week is carried).
    await store.saveIntakeApplication(world.db, user("bea"), TERM, INTAKE_TWO, { kind: "answers", setId: OWN_TWO, answers: { other: "Because." } }, NOW());
    await refused(send("bea", INTAKE_TWO), 400, /rather do/);
    // The order: both courses, once each.
    await refused(store.saveRanking(world.db, user("bea"), TERM, INTAKE_TWO, [INTAKE], NOW()), 400, /every course/);
    await refused(store.saveRanking(world.db, user("bea"), TERM, INTAKE_TWO, [INTAKE, INTAKE], NOW()), 400, /every course/);
    await refused(store.saveRanking(world.db, user("bea"), TERM, INTAKE_TWO, [INTAKE, "other", INTAKE_TWO], NOW()), 400, /every course/);
    await store.saveRanking(world.db, user("bea"), TERM, INTAKE_TWO, [INTAKE_TWO, INTAKE], NOW());
    assert.deepEqual(world.db.read(rankingPath("bea")).order, { [INTAKE_TWO]: 1, [INTAKE]: 2 });
    await send("bea", INTAKE_TWO);
    assert.equal(world.db.read(appPath("bea", INTAKE_TWO)).stage, "sent");
  });

  test("the order is one record: changed from either application, it changes for both, and no application moves", async () => {
    fresh();
    await fillIn();
    await send();
    await store.saveIntakeApplication(world.db, user("bea"), TERM, INTAKE_TWO, { kind: "start" }, NOW());
    const sentBefore = JSON.stringify(world.db.read(appPath("bea")));
    await store.saveRanking(world.db, user("bea"), TERM, INTAKE_TWO, [INTAKE, INTAKE_TWO], NOW());
    await store.saveRanking(world.db, user("bea"), TERM, INTAKE, [INTAKE_TWO, INTAKE], NOW());
    assert.deepEqual(world.db.read(rankingPath("bea")).order, { [INTAKE_TWO]: 1, [INTAKE]: 2 });
    assert.equal(JSON.stringify(world.db.read(appPath("bea"))), sentBefore, "the sent application is untouched by a new order");
  });

  test("an order needs an application to stand beside, and takes no other person's", async () => {
    fresh();
    await refused(store.saveRanking(world.db, user("bea"), TERM, INTAKE, [INTAKE], NOW()), 409, /haven’t started/);
    await fillIn("ines");
    await store.saveIntakeApplication(world.db, user("ines"), TERM, INTAKE_TWO, { kind: "start" }, NOW());
    await store.saveRanking(world.db, user("ines"), TERM, INTAKE, [INTAKE, INTAKE_TWO], NOW());
    assert.equal(world.db.read(rankingPath("bea")), undefined);
    assert.ok(world.db.read(rankingPath("ines")));
  });
});

describe("progress counts the sections the same way for everybody", () => {
  test("the time question's section is drawn under the grid and not as a step of its own", async () => {
    fresh();
    const reader = (await lib("applications", "intakes", "apply", "context.ts")).readerOf(world.db);
    const loaded = await (await lib("applications", "intakes", "apply", "context.ts")).loadApplyContext(world.db, reader, TERM, INTAKE, NOW());
    const sections = progress.applySections(loaded.context.sets, INTAKE);
    assert.deepEqual(sections.shared.map((set) => set.id), [SHARED_A, SHARED_B]);
    assert.deepEqual(sections.own.map((set) => set.id), [OWN_A]);
    assert.equal(sections.timeSet.id, OWN_TIME);
    assert.equal(sections.grid.question.id, "weekgrid");
    const walked = store.progressOf(loaded.context, await store.readOwnState(world.db, reader, loaded.context, "bea"));
    assert.deepEqual(walked.steps.map((step) => step.id), ["about", `set:${SHARED_A}`, `set:${SHARED_B}`, `set:${OWN_A}`, "time", "check"]);
  });

  test("the intake's own switch and dates decide whether it takes applications", () => {
    const base = { joinMode: "form", opensAt: null };
    assert.deepEqual(windowLib.intakeTaking({ ...base, status: "open" }, NOW()), { ok: true, late: false });
    assert.deepEqual(windowLib.intakeTaking({ ...base, status: "past-deadline" }, NOW()), { ok: true, late: true });
    // "running" is an intake's status only where its switch and dates take no applications anyway (`view.ts`).
    for (const status of ["draft", "closed", "running", "completed"]) assert.equal(windowLib.intakeTaking({ ...base, status }, NOW()).ok, false, status);
    assert.equal(windowLib.intakeTaking({ joinMode: "invitation", opensAt: null, status: "open" }, NOW()).ok, false);
  });

  test("a run under way closes nothing: the switch and the dates still decide, and a finished run closes it", () => {
    // The term as the seed stores it, read by the one reader, with this intake's entry and the term's flag laid on top.
    const term = (entry = {}, archived = false) => {
      const doc = structuredClone(applySeed()[`admissionRounds/${TERM}`]);
      Object.assign(doc.programmes[INTAKE], entry);
      return viewLib.readTerm(TERM, { ...doc, archived });
    };
    const run = (status) => ({ id: applySeed()[`admissionRounds/${TERM}`].programmes[INTAKE].runId, status, startDate: "2027-02-01" });
    const at = (entry, status, archived = false) => viewLib.intakeViewOf(term(entry, archived), INTAKE, run(status), NOW()).status;
    const DAY = 86_400_000;
    for (const status of ["draft", "applications-open", "applications-closed", "running"]) {
      assert.equal(at({}, status), "open", status);
      assert.equal(at({ applyBy: new Date(Date.now() - DAY) }, status), "past-deadline", status);
      assert.equal(at({ opensAt: new Date(Date.now() + DAY) }, status), "draft", status);
    }
    // Where the switch takes none, a run under way shows as Running, and takes none either.
    assert.equal(at({ applications: "closed" }, "running"), "running");
    assert.equal(at({ applications: "draft" }, "running"), "running");
    assert.equal(at({}, "running", true), "running", "an archived term");
    assert.equal(at({ applications: "closed" }, "applications-open"), "closed");
    assert.equal(at({}, "completed"), "completed");
    for (const [entry, status, archived] of [[{ applications: "closed" }, "running"], [{}, "completed"], [{}, "running", true], [{}, "completed", true]]) {
      const view = viewLib.intakeViewOf(term(entry, archived), INTAKE, run(status), NOW());
      assert.equal(windowLib.intakeTaking(view, NOW()).ok, false, `${status} ${JSON.stringify(entry)} ${archived}`);
    }
    for (const status of ["running", "applications-open"]) {
      assert.equal(windowLib.intakeTaking(viewLib.intakeViewOf(term(), INTAKE, run(status), NOW()), NOW()).ok, true, status);
    }
  });

  test("Autumn's combined form is read as it always was: its run running wins", () => {
    const stored = Object.entries(applySeed()).find(([path, doc]) => path.startsWith("admissionRounds/") && path !== `admissionRounds/${TERM}` && doc.formVersion !== 3);
    assert.ok(stored, "the combined form is in the world");
    const legacy = viewLib.readTerm(stored[0].split("/")[1], structuredClone(stored[1]));
    assert.ok(legacy && legacy.kind === "legacy", "the combined form reads as one");
    const programmeId = legacy.form.programmeIds[0];
    const runId = legacy.form.programmes[programmeId].runId;
    const view = viewLib.intakeViewOf(legacy, programmeId, { id: runId, status: "running", startDate: "2026-10-26" }, NOW());
    assert.equal(view.status, "running");
  });
});

describe("optional sections and the time step", () => {
  const walk = async (uid = "bea", intakeId = INTAKE) => {
    const contexts = await lib("applications", "intakes", "apply", "context.ts");
    const reader = contexts.readerOf(world.db);
    const loaded = await contexts.loadApplyContext(world.db, reader, TERM, intakeId, NOW());
    return store.progressOf(loaded.context, await store.readOwnState(world.db, reader, loaded.context, uid));
  };

  test("a section of optional questions reads optional until something in it is answered, and is left out of the count", async () => {
    fresh();
    const before = await walk();
    const optional = before.steps.find((step) => step.id === `set:${SHARED_B}`);
    assert.equal(optional.optional, true);
    assert.equal(optional.done, false);
    // About you, the shared writing, the course's reading and the time step: the optional section is not counted.
    assert.equal(before.totalCount, 4);
    await answer(SHARED_B, { how: "A little" });
    const after = await walk();
    const answered = after.steps.find((step) => step.id === `set:${SHARED_B}`);
    assert.equal(answered.optional, false);
    assert.equal(answered.done, true);
    assert.equal(after.totalCount, 5);
  });

  test("the time step never blocks on the week, and is done, where the term's grid is not required", async () => {
    fresh();
    const walked = await walk();
    const time = walked.steps.find((step) => step.id === "time");
    assert.equal(time.done, true, "nothing painted, a main campus given, and nothing owed");
    assert.deepEqual(time.problems, []);
  });

  test("the main campus is asked on every application: without it the time step is not done and the send is owed it", async () => {
    const campusWords = await lib("courses", "campusWords.ts");
    // Whatever the term's grid asks: not required (the world's), required, and none at all.
    for (const grid of ["optional", "required", "none"]) {
      const seed = applySeed();
      const sharedB = seed[`admissionRounds/${TERM}/questionSets/${SHARED_B}`];
      if (grid === "required") sharedB.questions[0].required = true;
      if (grid === "none") sharedB.questions = sharedB.questions.filter((question) => question.type !== "grid");
      seed["availability/bea"] = { grid: { version: 1, startMinute: 540, endMinute: 1260, slotMinutes: 15 }, usualWeek: { version: 1, startMinute: 540, endMinute: 1260, slotMinutes: 15, days: Array.from({ length: 7 }, () => "f".repeat(12)) }, weeks: {} };
      reset(seed);
      const walked = await walk();
      const time = walked.steps.find((step) => step.id === "time");
      assert.equal(time.done, false, grid);
      assert.deepEqual(time.problems.map((problem) => [problem.questionId, problem.message]), [[progress.MAIN_CAMPUS_ID, campusWords.MAIN_CAMPUS_NEEDED]], grid);
      // Never read as the order's problem, which names no set and no question (the send tells the two apart so).
      assert.ok(walked.blockers.some((problem) => problem.questionId === progress.MAIN_CAMPUS_ID), grid);
      await store.saveIntakeApplication(world.db, user("bea"), TERM, INTAKE, { kind: "campus", campus: "jubilee" }, NOW());
      assert.equal((await walk()).steps.find((step) => step.id === "time").done, true, grid);
    }
  });

  test("where the grid is required, nothing painted is a problem until time is", async () => {
    const seed = applySeed();
    seed[`admissionRounds/${TERM}/questionSets/${SHARED_B}`].questions[0].required = true;
    reset(seed);
    const before = await walk();
    const time = before.steps.find((step) => step.id === "time");
    assert.equal(time.done, false);
    assert.equal(time.problems.length, 1);
    await week(Array.from({ length: 7 }, () => "f".repeat(12)));
    assert.equal((await walk()).steps.find((step) => step.id === "time").done, true);
  });
});

describe("what the apply page says was filled in", () => {
  test("a first application never tells somebody their own typing was filled in; a second one does", async () => {
    fresh();
    const view = await lib("applications", "intakes", "apply", "view.ts");
    await answer(SHARED_A, { hope: words(10) });
    const first = await view.loadApplyPage(world.db, user("bea"), TERM, INTAKE, NOW());
    assert.equal(first.state, "form");
    assert.deepEqual(first.props.filledShared, [], "typed in this application, minutes ago");
    // The same answer, saved well before an application is started, is filled in for it.
    world.db.poke("savedAnswers/bea", { "answers.hope.updatedAt": new Date(Date.now() - 86_400_000) });
    const second = await view.loadApplyPage(world.db, user("bea"), TERM, INTAKE_TWO, NOW());
    assert.equal(second.state, "form");
    assert.deepEqual(second.props.filledShared, [SHARED_A]);
  });

  test("with no application started, an answer saved before is filled in", async () => {
    fresh();
    world.db.seed("savedAnswers/ines", { uid: "ines", answers: { hope: { value: words(10), updatedAt: new Date("2026-11-01T10:00:00Z") } } });
    const view = await lib("applications", "intakes", "apply", "view.ts");
    const page = await view.loadApplyPage(world.db, user("ines"), TERM, INTAKE, NOW());
    assert.deepEqual(page.props.filledShared, [SHARED_A]);
    assert.equal(page.props.keptAnswers.hope, words(10));
  });
});

describe("what to show beneath a box", () => {
  const hope = () => formNormalise.normaliseFormSet(SHARED_A, TERM, world.db.read(`admissionRounds/${TERM}/questionSets/${SHARED_A}`)).questions[0];
  test("a short answer says nothing red while somebody is on the way, and too many words says so at once", () => {
    fresh();
    const question = hope();
    assert.equal(answers.problemToShow(question, words(2), false), null);
    assert.equal(answers.problemToShow(question, "", false), null);
    assert.match(answers.problemToShow(question, words(41), false), /at most 40 words/);
    assert.match(answers.problemToShow(question, words(2), true), /at least 5 words/);
    assert.equal(answers.problemToShow(question, "", true), answers.REQUIRED);
    assert.equal(answers.problemToShow(question, words(10), true), null);
  });
});
