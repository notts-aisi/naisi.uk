/**
 * APPLYING TO FACILITATE AN INTAKE'S COURSE (run via `npm test`).
 *
 *   src/lib/courses/facilitating/{form,formStore,application,applicationStore}.ts
 *
 * THE WORLD is the per-course term's first intake (its lead, its reviewer, the
 * lead of the term's other intake), the run it names, and the combined form
 * with a set of facilitating questions. Bea and Ines are members with
 * confirmed university emails; Wen's account waits for approval; Rex's was
 * turned down. Nothing is emailed by anything held here.
 *
 * Held:
 *
 *  1. The form's shape: the normaliser (the lock fails closed, the grid and
 *     scores never read), when it is open, what the card may send, and the
 *     copy of a combined form's facilitating questions by text and type.
 *  2. The application's shape: the id, construct-only; the normaliser; a
 *     damaged record is none.
 *  3. The form's writer: the questions and the closing day; the lock refuses
 *     questions and never the day; starting from an earlier term copies once,
 *     never over questions there; the combined form's sets are only read.
 *  4. The application's writer: the draft (created once, then answers only);
 *     every refusal on its own; Send refused without a main campus or a
 *     confirmation since starting; sent once, with the questions as they read,
 *     and the form locked by the first; a closed form keeps the draft.
 *  5. ONE WRITER of `intakeSettings.facilitatorForm` and of the application's
 *     record: a walk of `src/`, both ways, a reason each.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const rel = (file) => relative(ROOT, file).split(sep).join("/");

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__facilitatorApply", [
  ["firebase-admin/firestore", FIRESTORE],
  // The view-as guard as the real one answers: a response of the stubbed class (taken from a route's own answer
  // below), which the applicant gate hands straight back.
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() { const w = globalThis.__facilitatorApply; return w.viewAs ? new globalThis.__facilitatorApplyResponse({ error: 'view-as' }, { status: 403 }) : null; }\n" +
      "export async function getImpersonator() { return globalThis.__facilitatorApply.viewAs ? { actorUid: 'an-admin-viewing-as', actorName: 'An admin' } : null; }\n" +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__facilitatorApplyHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, loadTs, everything, sessionOf, call, formRoute } = made;

const F = await loadTs(join("lib", "courses", "facilitating", "form.ts"));
const A = await loadTs(join("lib", "courses", "facilitating", "application.ts"));
const W = await loadTs(join("lib", "courses", "facilitating", "applyWords.ts"));
const formStore = await loadTs(join("lib", "courses", "facilitating", "formStore.ts"));
const appStore = await loadTs(join("lib", "courses", "facilitating", "applicationStore.ts"));
const pageLib = await loadTs(join("lib", "courses", "facilitating", "applyPage.ts"));
const weekPlan = await loadTs(join("lib", "courses", "weekPlan.ts"));
const writable = await loadTs(join("lib", "applications", "intakes", "writable.ts"));
const deletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const { SaveQueue } = await loadTs(join("features", "applications", "applyIntake", "saveQueue.ts"));
const R = {
  form: await formRoute("programmes", "[programmeId]", "facilitators", "form"),
  start: await formRoute("programmes", "[programmeId]", "facilitators", "form", "start-from"),
  draft: await formRoute("intakes", "[intakeId]", "facilitate"),
  send: await formRoute("intakes", "[intakeId]", "facilitate", "send"),
};

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const dayKey = (offset) => weekPlan.londonDateKey(new Date(Date.now() + offset * DAY));
const SPRING = RUN.agiSpring;
const FAC_SET = "fac-questions-set";
const appPathOf = (uid, runId = SPRING) => `courseFacilitating/${runId}__facapply__${uid}`;
const read = (path) => world.db.read(path);


/** A combined form's question, as that form stores one. */
const combinedQ = (id, text, over = {}) => ({
  id,
  text,
  help: "",
  type: "long",
  options: [],
  optionsFromRanking: false,
  wordLimit: 200,
  required: true,
  scored: false,
  ...over,
});

/** A per-course question, as the card sends one. */
const cardQ = (text, over = {}) => ({
  id: null,
  text,
  help: "",
  type: "long",
  options: [],
  minWords: null,
  maxWords: null,
  required: true,
  scored: false,
  ...over,
});

/** A saved week and campuses, confirmed at `confirmed` (or not). */
function savedWeek(confirmed, over = {}) {
  const usual = week({ 3: [["16:00", "19:00"]] });
  const base = { grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus: "university-park", weekdayCampuses: [], weekendCampuses: [], ...over };
  return confirmed ? { ...base, usualConfirmedAt: confirmed.toISOString(), usualConfirmedReading: usual.days.join("") } : base;
}

function seed({ form } = {}) {
  const base = applySeed();
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring", status: "draft", startDate: "2027-04-05" });
  base[`courseGroups/fac-test-group__grp00091`] = groupDoc({ runId: SPRING, name: "Group one", facilitatorUids: ["claudia"], capacity: null, memberCount: 0 });
  // The combined form asks facilitators three questions, in a set of its own.
  const round = base[`admissionRounds/${ROUND}`];
  base[`admissionRounds/${ROUND}`] = { ...round, questionSetIds: [...(round.questionSetIds ?? []), FAC_SET] };
  base[`admissionRounds/${ROUND}/questionSets/${FAC_SET}`] = {
    roundId: ROUND,
    role: "facilitator",
    scope: { type: "facilitating" },
    label: "Facilitating",
    intro: "",
    applicantLine: "",
    questions: [
      combinedQ("why-lead", "Why would you like to lead a discussion group?"),
      combinedQ("which-evening", "Which evening would you pick?", { type: "choice", options: ["Monday", "Tuesday"], wordLimit: null }),
      combinedQ("how-sure", "How sure are you?", { type: "scale", options: ["Not", "Very"], wordLimit: null, required: false }),
    ],
  };
  if (form) base[settingsPath(INTAKE)] = { ...base[settingsPath(INTAKE)], facilitatorForm: form };
  return base;
}

/** A form that is open: two questions, closing in a week, not locked. */
const openForm = (over = {}) => ({
  questions: [
    { id: "why-you", text: "What draws you to running a group?", help: "", type: "long", options: [], minWords: null, maxWords: 300, required: true, scored: false },
    { id: "before", text: "Have you led a group before?", help: "", type: "choice", options: ["Yes", "No"], minWords: null, maxWords: null, required: false, scored: false },
  ],
  closesOn: dayKey(7),
  startedFrom: null,
  lockedAt: null,
  ...over,
});

function fresh(options) {
  globalThis.__facilitatorApplyHits?.clear();
  reset(seed(options));
}

const as = (uid) => sessionOf(uid);

/** The intake taken off its term, as an admin's "Take it off" stores it. */
function takeOff() {
  const term = read(`admissionRounds/${TERM}`);
  world.db.seed(`admissionRounds/${TERM}`, { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], closed: true } } });
}

/** The term archived. */
function archive() {
  world.db.seed(`admissionRounds/${TERM}`, { ...read(`admissionRounds/${TERM}`), archived: true });
}

// ---------------------------------------------------------------------------
// 1. The form's shape
// ---------------------------------------------------------------------------

describe("1. the form's shape", () => {
  test("absent, or not a map, reads as the empty form", () => {
    for (const raw of [undefined, null, "a", 3, []]) {
      assert.deepEqual(F.normaliseFacilitatorForm(raw), { questions: [], closesOn: null, startedFrom: null, lockedAt: null });
    }
  });

  test("a question is never scored and never the grid; a damaged one, a repeat and one past the cap are dropped", () => {
    const many = Array.from({ length: 14 }, (_, at) => ({ id: `q-${at}`, text: `Question ${at}`, type: "short" }));
    const form = F.normaliseFacilitatorForm({
      questions: [
        { id: "a-grid", text: "When?", type: "grid" },
        { id: "scored-one", text: "Say why.", type: "long", scored: true },
        { id: "scored-one", text: "Again.", type: "long" },
        { text: "No id" },
        ...many,
      ],
    });
    assert.equal(form.questions.length, F.FACILITATOR_FORM_LIMITS.maxQuestions);
    assert.equal(form.questions[0].id, "scored-one");
    assert.equal(form.questions[0].scored, false);
    assert.ok(form.questions.every((q) => q.type !== "grid"));
  });

  test("the closing day is a civil date or none", () => {
    assert.equal(F.normaliseFacilitatorForm({ closesOn: "2027-03-01" }).closesOn, "2027-03-01");
    for (const bad of ["2027-02-30", "1 March", 20270301, null]) assert.equal(F.normaliseFacilitatorForm({ closesOn: bad }).closesOn, null);
  });

  test("THE LOCK FAILS CLOSED: absent and null are open, a time is locked, anything else is locked", () => {
    assert.equal(F.normaliseFacilitatorForm({}).lockedAt, null);
    assert.equal(F.normaliseFacilitatorForm({ lockedAt: null }).lockedAt, null);
    const at = new Date("2027-01-30T12:00:00Z");
    assert.equal(F.normaliseFacilitatorForm({ lockedAt: at }).lockedAt.getTime(), at.getTime());
    assert.equal(F.normaliseFacilitatorForm({ lockedAt: { toDate: () => at } }).lockedAt.getTime(), at.getTime());
    for (const odd of ["yesterday", 5, true, {}]) assert.ok(F.facilitatorFormLocked(F.normaliseFacilitatorForm({ lockedAt: odd })), String(odd));
  });

  test("open: a closing day set, today on or before it, and at least one question", () => {
    const q = [{ id: "x", text: "Why?", help: "", type: "long", options: [], minWords: null, maxWords: null, required: true, scored: false }];
    assert.equal(F.facilitatorFormIsOpen({ closesOn: null, questions: q }, "2027-03-01"), false);
    assert.equal(F.facilitatorFormIsOpen({ closesOn: "2027-03-01", questions: [] }, "2027-03-01"), false);
    assert.equal(F.facilitatorFormIsOpen({ closesOn: "2027-03-01", questions: q }, "2027-03-01"), true);
    assert.equal(F.facilitatorFormIsOpen({ closesOn: "2027-03-01", questions: q }, "2027-02-27"), true);
    assert.equal(F.facilitatorFormIsOpen({ closesOn: "2027-03-01", questions: q }, "2027-03-02"), false);
  });

  test("what the card sends: each question read by the per-course reader, the grid and a bad day refused, a score never kept", () => {
    const ok = F.parseFacilitatorFormChange({ questions: [cardQ("Why?", { scored: true })], closesOn: "2027-03-01" });
    assert.equal(ok.ok, true);
    assert.equal(ok.value.questions[0].scored, false);
    assert.equal(ok.value.closesOn, "2027-03-01");
    assert.deepEqual(F.parseFacilitatorFormChange({ closesOn: "" }), { ok: true, value: { closesOn: null } });
    assert.equal(F.parseFacilitatorFormChange({ closesOn: "soon" }).error, F.NOT_A_DAY);
    assert.equal(F.parseFacilitatorFormChange({ questions: [cardQ("When?", { type: "grid" })] }).error, F.GRID_NOT_HERE);
    assert.equal(F.parseFacilitatorFormChange({ questions: Array.from({ length: 13 }, () => cardQ("Why?")) }).error, F.tooManyQuestions());
    assert.equal(F.parseFacilitatorFormChange({ questions: [cardQ("x".repeat(601))] }).ok, false, "a limit passed is refused, not cut");
    assert.equal(F.parseFacilitatorFormChange({}).error, F.NOTHING_TO_CHANGE);
  });

  test("a combined form's facilitating questions are copied by text and type", () => {
    const { questions, cut } = F.questionsFromCombined([
      combinedQ("a", "  Say why.  ", { wordLimit: 150 }),
      combinedQ("b", "Short one.", { type: "short", wordLimit: 20 }),
      combinedQ("c", "Pick one.", { type: "choice", options: ["Yes", "No"] }),
      combinedQ("d", "Pick some.", { type: "multi", options: ["Oak", "Ash", "Elm"] }),
      combinedQ("e", "From your ranking.", { type: "choice", optionsFromRanking: true, options: [] }),
      combinedQ("f", "How sure?", { type: "scale", options: ["Not", "Very"] }),
      combinedQ("g", "Order these.", { type: "rank", options: ["One", "Two"] }),
      combinedQ("h", "One option only.", { type: "choice", options: ["Only"] }),
      combinedQ("i", ""),
    ]);
    assert.equal(cut, false);
    assert.deepEqual(
      questions.map((q) => [q.text, q.type, q.options, q.maxWords, q.id, q.scored]),
      [
        ["Say why.", "long", [], 150, null, false],
        ["Short one.", "short", [], 20, null, false],
        ["Pick one.", "choice", ["Yes", "No"], null, null, false],
        ["Pick some.", "multi", ["Oak", "Ash", "Elm"], null, null, false],
        ["From your ranking.", "long", [], null, null, false],
        ["How sure?", "long", [], null, null, false],
        ["Order these.", "long", [], null, null, false],
        ["One option only.", "long", [], null, null, false],
      ],
    );
  });

  test("the card draws what a question carries, read only: its help text and its word bounds, as the applicant is held to them", () => {
    assert.deepEqual(W.carriedLines({ help: "  Say what you would do first.  ", minWords: null, maxWords: 180 }), [
      "Shown under the question: Say what you would do first.",
      "Answers take at most 180 words.",
    ]);
    assert.deepEqual(W.carriedLines({ help: "", minWords: 40, maxWords: 180 }), ["Answers take at least 40, at most 180 words."]);
    assert.deepEqual(W.carriedLines({ help: "   ", minWords: null, maxWords: null }), [], "nothing carried, nothing drawn");
    // A question copied from a combined form keeps its word limit, and the card is handed it.
    const [copied] = F.questionsFromCombined([combinedQ("a", "Say why.", { wordLimit: 150, help: "In your own words." })]).questions;
    assert.deepEqual(W.carriedLines(copied), ["Shown under the question: In your own words.", "Answers take at most 150 words."]);
    const card = stripSource(readFileSync(join(SRC, "features", "applications", "intakeSetUp", "FacilitatorFormCard.tsx"), "utf8"), { keepStrings: true });
    assert.match(card, /W\.carriedLines\(q\)\.map\(/, "the card draws the lines under each question");
  });

  test("text over 600 characters is kept whole up to the limit, and the copy says so", () => {
    const long = `${"a".repeat(599)}bc`;
    const { questions, cut } = F.questionsFromCombined([combinedQ("a", long)]);
    assert.equal(cut, true);
    assert.equal(questions[0].text, long.slice(0, 600));
    assert.equal(W.CUT_TO_FIT, "A question over 600 characters was cut to fit.");
  });
});

// ---------------------------------------------------------------------------
// 2. The application's shape
// ---------------------------------------------------------------------------

describe("2. the application's shape", () => {
  const stored = (over = {}) => ({
    kind: "application",
    runId: SPRING,
    termId: TERM,
    intakeId: INTAKE,
    uid: "bea",
    startedAt: new Date("2027-01-20T10:00:00Z"),
    answers: { "why-you": "Because.", before: "Yes" },
    questions: [],
    sentAt: null,
    decision: null,
    byUid: "",
    decidedAt: null,
    toldAt: null,
    message: "",
    ...over,
  });

  test("the id is the run, the word and the person; the page's address is built from ids", () => {
    assert.equal(A.facilitatorApplicationId(SPRING, "bea"), `${SPRING}__facapply__bea`);
    assert.equal(A.facilitatePath("t 1", "i/2"), "/applications/t%201/i%2F2/facilitate");
  });

  test("every field read; a decision that is not one of the three is none; answers that are not text are dropped", () => {
    const read = A.normaliseFacilitatorApplication(stored({ decision: "maybe", answers: { ok: "Yes", list: ["a", "b"], bad: 3, "not an id!": "x" } }));
    assert.equal(read.decision, null);
    assert.deepEqual(read.answers, { ok: "Yes", list: ["a", "b"] });
    assert.equal(A.normaliseFacilitatorApplication(stored({ decision: "co-facilitator" })).decision, "co-facilitator");
    assert.deepEqual(A.FACILITATOR_DECISIONS, ["facilitator", "co-facilitator", "no"]);
  });

  test("A DAMAGED RECORD IS NONE: another kind, no run or no person", () => {
    assert.equal(A.normaliseFacilitatorApplication(stored({ kind: "standing" })), null);
    assert.equal(A.normaliseFacilitatorApplication(stored({ runId: "" })), null);
    assert.equal(A.normaliseFacilitatorApplication(stored({ uid: 5 })), null);
    assert.equal(A.normaliseFacilitatorApplication(null), null);
    assert.equal(A.facilitatorApplicationFor(stored(), SPRING, "ines"), null, "a record whose fields name another person is none");
  });
});

// ---------------------------------------------------------------------------
// 3. The form's writer
// ---------------------------------------------------------------------------

describe("3. the form's writer", () => {
  test("an admin and the intake's lead save the questions and the day, by field path, beside every other setting", async () => {
    for (const who of ["zach", "tess"]) {
      fresh();
      const before = read(settingsPath(INTAKE));
      const closing = dayKey(5);
      const saved = await formStore.saveFacilitatorForm(world.db, as(who), TERM, INTAKE, { questions: [cardQ("Why facilitate?")], closesOn: closing }, new Date());
      assert.equal(saved.ok, true, who);
      const after = read(settingsPath(INTAKE));
      for (const key of Object.keys(before)) if (key !== "updatedAt") assert.deepEqual(after[key], before[key], `${key} is untouched`);
      assert.equal(after.facilitatorForm.closesOn, closing);
      assert.equal(after.facilitatorForm.questions.length, 1);
      assert.match(after.facilitatorForm.questions[0].id, /^why-facilitate/);
      assert.equal(saved.value.open, true);
      assert.equal(saved.value.path, `/applications/${TERM}/${INTAKE}/facilitate`);
    }
  });

  test("a question keeps its id when the form has it, and a new one is minted whatever it claimed", async () => {
    fresh({ form: openForm() });
    const saved = await formStore.saveFacilitatorForm(world.db, as("tess"), TERM, INTAKE, { questions: [cardQ("Changed.", { id: "why-you" }), cardQ("New.", { id: "made-up" })] }, new Date());
    const ids = saved.value.questions.map((q) => q.id);
    assert.equal(ids[0], "why-you");
    assert.notEqual(ids[1], "made-up");
  });

  test("everybody else is told Not found and nothing is written: a reviewer, another intake's lead, a facilitator, a member", async () => {
    for (const who of ["lloyd", "nadia", "claudia", "bea"]) {
      fresh();
      const before = everything();
      const saved = await formStore.saveFacilitatorForm(world.db, as(who), TERM, INTAKE, { closesOn: dayKey(5) }, new Date());
      assert.deepEqual([saved.ok, saved.status, saved.error], [false, 404, W.NOT_FOUND], who);
      assert.equal(everything(), before, who);
    }
  });

  test("a combined form's programme has no such form: Not found, and nothing written", async () => {
    fresh();
    const before = everything();
    const saved = await formStore.saveFacilitatorForm(world.db, as("zach"), ROUND, "agi-strategy", { closesOn: dayKey(5) }, new Date());
    assert.deepEqual([saved.ok, saved.status], [false, 404]);
    assert.equal(everything(), before);
  });

  test("LOCKED: the questions are refused, and the closing day still changes", async () => {
    fresh({ form: openForm({ lockedAt: new Date(Date.now() - DAY) }) });
    const refused = await formStore.saveFacilitatorForm(world.db, as("tess"), TERM, INTAKE, { questions: [cardQ("New.")] }, new Date());
    assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, W.LOCKED]);
    const later = dayKey(20);
    const day = await formStore.saveFacilitatorForm(world.db, as("tess"), TERM, INTAKE, { closesOn: later }, new Date());
    assert.equal(day.ok, true);
    assert.equal(read(settingsPath(INTAKE)).facilitatorForm.closesOn, later);
    assert.equal(read(settingsPath(INTAKE)).facilitatorForm.questions.length, 2);
  });

  test("an archived term takes no writes", async () => {
    fresh();
    archive();
    const saved = await formStore.saveFacilitatorForm(world.db, as("zach"), TERM, INTAKE, { closesOn: dayKey(5) }, new Date());
    assert.deepEqual([saved.ok, saved.status], [false, 409]);
  });

  test("A COURSE TAKEN OFF ITS TERM: its form does not change, by the sentence every other Settings write answers, for an admin and the lead", async () => {
    const write = readFileSync(join(SRC, "lib", "applications", "intakes", "write.ts"), "utf8");
    assert.equal(W.TAKEN_OFF, /export const TAKEN_OFF = "([^"]+)";/.exec(write)?.[1], "the same words as the intake's own writer");
    for (const who of ["zach", "tess"]) {
      fresh();
      takeOff();
      const before = everything();
      const questions = await formStore.saveFacilitatorForm(world.db, as(who), TERM, INTAKE, { questions: [cardQ("Why facilitate?")] }, new Date());
      assert.deepEqual([questions.ok, questions.status, questions.error], [false, 409, W.TAKEN_OFF], `${who}: questions`);
      const day = await formStore.saveFacilitatorForm(world.db, as(who), TERM, INTAKE, { closesOn: dayKey(5) }, new Date());
      assert.deepEqual([day.ok, day.status, day.error], [false, 409, W.TAKEN_OFF], `${who}: the day`);
      const started = await formStore.startFacilitatorFormFrom(world.db, as(who), TERM, INTAKE, ROUND, new Date());
      assert.deepEqual([started.ok, started.status, started.error], [false, 409, W.TAKEN_OFF], `${who}: start from`);
      assert.equal(everything(), before, who);
    }
  });

  test("the card is drawn read only, saying why, while the course is taken off or the term archived: never open, nothing to start from", async () => {
    const closing = dayKey(7);
    for (const [what, close, why] of [
      ["taken off", takeOff, () => W.TAKEN_OFF],
      ["archived", archive, () => writable.TERM_ARCHIVED],
    ]) {
      fresh({ form: openForm({ closesOn: closing }) });
      const open = await formStore.loadFacilitatorFormCard(world.db, as("tess"), TERM, INTAKE, new Date());
      assert.deepEqual([open.fixed, open.open], [null, true], what);
      close();
      const card = await formStore.loadFacilitatorFormCard(world.db, as("tess"), TERM, INTAKE, new Date());
      assert.deepEqual([card.fixed, card.open, card.closesOn, card.questions.length], [why(), false, closing, 2], what);
      fresh();
      close();
      assert.deepEqual((await formStore.loadFacilitatorFormCard(world.db, as("zach"), TERM, INTAKE, new Date())).earlier, [], `${what}: nothing offered to start from`);
    }
  });

  test("the card lists the combined form that asks facilitators questions, and starting from it copies them by text and type", async () => {
    fresh();
    const card = await formStore.loadFacilitatorFormCard(world.db, as("tess"), TERM, INTAKE, new Date());
    assert.deepEqual(card.earlier.map((term) => term.termId), [ROUND]);
    assert.equal(card.open, false);
    const setBefore = JSON.stringify(read(`admissionRounds/${ROUND}/questionSets/${FAC_SET}`));
    const started = await formStore.startFacilitatorFormFrom(world.db, as("tess"), TERM, INTAKE, ROUND, new Date());
    assert.equal(started.ok, true);
    assert.equal(started.value.cut, false);
    assert.deepEqual(
      started.value.view.questions.map((q) => [q.text, q.type, q.options]),
      [
        ["Why would you like to lead a discussion group?", "long", []],
        ["Which evening would you pick?", "choice", ["Monday", "Tuesday"]],
        ["How sure are you?", "long", []],
      ],
    );
    const stored = read(settingsPath(INTAKE)).facilitatorForm;
    assert.equal(stored.startedFrom.termId, ROUND);
    assert.equal(stored.startedFrom.byUid, "tess");
    assert.equal(JSON.stringify(read(`admissionRounds/${ROUND}/questionSets/${FAC_SET}`)), setBefore, "the combined form's set is only read");
    assert.deepEqual(started.value.view.earlier, [], "a form with questions offers nothing to start from");
  });

  test("START FROM COPIES ONLY WHAT IT OFFERED: a later combined form, a per-course term and an id naming nothing are refused, nothing written", async () => {
    fresh();
    const LATER = "summer-2027__l4t3rf0rm";
    world.db.seed(`admissionRounds/${TERM}`, { ...read(`admissionRounds/${TERM}`), startsOn: "2027-01-11" });
    world.db.seed(`admissionRounds/${LATER}`, { ...read(`admissionRounds/${ROUND}`), id: LATER, label: "A later term", opensAt: new Date("2027-06-01T09:00:00Z") });
    world.db.seed(`admissionRounds/${LATER}/questionSets/${FAC_SET}`, { ...read(`admissionRounds/${ROUND}/questionSets/${FAC_SET}`), roundId: LATER });
    const card = await formStore.loadFacilitatorFormCard(world.db, as("tess"), TERM, INTAKE, new Date());
    assert.deepEqual(card.earlier.map((term) => term.termId), [ROUND], "the later form is not offered");
    for (const fromTermId of [LATER, TERM, "nothing-here__n0n3x1st"]) {
      const before = everything();
      const refused = await formStore.startFacilitatorFormFrom(world.db, as("tess"), TERM, INTAKE, fromTermId, new Date());
      assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, W.NOTHING_TO_START_FROM], fromTermId);
      assert.equal(everything(), before, fromTermId);
    }
    const store = stripSource(readFileSync(join(SRC, "lib", "courses", "facilitating", "formStore.ts"), "utf8"), { keepStrings: true });
    assert.doesNotMatch(store, /formRef\(db, fromTermId\)|facilitatingQuestionsOf\(db, fromTermId/, "nothing is read from the named term itself: only the offered list");
    assert.equal((await formStore.startFacilitatorFormFrom(world.db, as("tess"), TERM, INTAKE, ROUND, new Date())).ok, true, "the offered one copies");
    // The later form is a whole combined form with questions: offered to a term that begins after it.
    fresh();
    world.db.seed(`admissionRounds/${TERM}`, { ...read(`admissionRounds/${TERM}`), startsOn: "2027-09-06" });
    world.db.seed(`admissionRounds/${LATER}`, { ...read(`admissionRounds/${ROUND}`), id: LATER, label: "A later term", opensAt: new Date("2027-06-01T09:00:00Z") });
    world.db.seed(`admissionRounds/${LATER}/questionSets/${FAC_SET}`, { ...read(`admissionRounds/${ROUND}/questionSets/${FAC_SET}`), roundId: LATER });
    const after = await formStore.loadFacilitatorFormCard(world.db, as("tess"), TERM, INTAKE, new Date());
    assert.deepEqual(after.earlier.map((term) => term.termId), [LATER, ROUND]);
  });

  test("never copied over questions already there, and nothing to start from when no earlier term asks any", async () => {
    fresh({ form: openForm() });
    const before = everything();
    const again = await formStore.startFacilitatorFormFrom(world.db, as("zach"), TERM, INTAKE, ROUND, new Date());
    assert.deepEqual([again.ok, again.status, again.error], [false, 409, W.QUESTIONS_THERE]);
    assert.equal(everything(), before);

    fresh();
    world.db.seed(`admissionRounds/${ROUND}/questionSets/${FAC_SET}`, { ...read(`admissionRounds/${ROUND}/questionSets/${FAC_SET}`), questions: [] });
    const card = await formStore.loadFacilitatorFormCard(world.db, as("zach"), TERM, INTAKE, new Date());
    assert.deepEqual(card.earlier, []);
    const none = await formStore.startFacilitatorFormFrom(world.db, as("zach"), TERM, INTAKE, ROUND, new Date());
    assert.deepEqual([none.ok, none.status, none.error], [false, 409, W.NOTHING_TO_START_FROM]);
  });
});

// ---------------------------------------------------------------------------
// 4. The application's writer
// ---------------------------------------------------------------------------

async function refusal(promise) {
  try {
    await promise;
  } catch (err) {
    const body = appStore.refusalBody(err);
    if (body) return [body.status, body.body.error];
    throw err;
  }
  return null;
}

describe("4. the application's writer", () => {
  test("the first save creates the record exactly; a later one writes the answers only", async () => {
    fresh({ form: openForm() });
    const now = new Date();
    const first = await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "  I like reading.  " } }, now);
    assert.deepEqual(first, { created: true });
    const record = read(appPathOf("bea"));
    assert.deepEqual(record, {
      kind: "application",
      runId: SPRING,
      termId: TERM,
      intakeId: INTAKE,
      uid: "bea",
      startedAt: now,
      answers: { "why-you": "I like reading." },
      questions: [],
      sentAt: null,
      decision: null,
      byUid: "",
      decidedAt: null,
      toldAt: null,
      message: "",
    });
    const second = await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { before: "No", "why-you": "" } }, new Date(now.getTime() + 1000));
    assert.deepEqual(second, { created: false });
    const after = read(appPathOf("bea"));
    assert.deepEqual(after.answers, { before: "No" }, "an emptied answer is removed");
    assert.equal(after.startedAt.getTime(), now.getTime(), "startedAt is the first save's");
  });

  test("each refusal on its own, nothing written", async () => {
    const cases = [
      ["a waiting account", { form: openForm() }, "wen", 403, () => W.APPROVED_FIRST],
      ["no confirmed university email", { form: openForm() }, "ines", 403, () => W.CONFIRM_UNI_EMAIL_FIRST],
      ["no closing day", { form: openForm({ closesOn: null }) }, "bea", 409, W.notOpen],
      ["no questions", { form: openForm({ questions: [] }) }, "bea", 409, W.notOpen],
      ["after the closing day", { form: openForm({ closesOn: dayKey(-1) }) }, "bea", 409, W.notOpen],
    ];
    for (const [what, options, who, status, error] of cases) {
      fresh(options);
      if (who === "ines") world.db.seed("users/ines", { ...read("users/ines"), profile: { ...read("users/ines").profile, uniEmailVerifiedAt: null } });
      const before = everything();
      const said = await refusal(appStore.saveFacilitatorDraft(world.db, as(who), TERM, INTAKE, { kind: "start" }, new Date()));
      const name = read(`admissionRounds/${TERM}`).programmes[INTAKE].name;
      assert.deepEqual(said, [status, error(name)], what);
      assert.equal(everything(), before, what);
    }
  });

  test("an answer to a question not on the form, or not of its kind, is refused with its id", async () => {
    fresh({ form: openForm() });
    assert.deepEqual(await refusal(appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { elsewhere: "x" } }, new Date())), [400, W.NOT_A_QUESTION]);
    let caught = null;
    try {
      await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { before: "Perhaps" } }, new Date());
    } catch (err) {
      caught = appStore.refusalBody(err);
    }
    assert.equal(caught.status, 400);
    assert.equal(caught.body.questionId, "before");
    assert.equal(read(appPathOf("bea")), undefined);
  });

  test("Send: refused with nothing started, with an answer missing, without a main campus, and without a confirmation SINCE starting", async () => {
    fresh({ form: openForm() });
    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())), [409, W.NOTHING_YET]);

    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "start" }, started);
    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())), [400, W.ANSWERS_NEED_WORK]);

    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "I would like to." } }, new Date());
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1000), { mainCampus: null }));
    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())), [409, W.CONFIRM_WEEK_FIRST]);

    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() - 1000)));
    const before = everything();
    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())), [409, W.CONFIRM_WEEK_FIRST], "a confirmation before starting never counts");
    assert.equal(everything(), before);
  });

  test("Send once: the questions as they read, the answers kept to them, and the form LOCKED by the first; a second is told it is sent", async () => {
    fresh({ form: openForm() });
    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "I would like to.", before: "Yes" } }, started);
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1000)));
    const now = new Date();
    const sent = await appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, now);
    assert.equal(sent.sentAt.getTime(), now.getTime());
    const record = read(appPathOf("bea"));
    assert.equal(record.sentAt.getTime(), now.getTime());
    assert.deepEqual(record.questions.map((q) => q.id), ["why-you", "before"]);
    assert.deepEqual(record.answers, { "why-you": "I would like to.", before: "Yes" });
    assert.equal(record.decision, null);
    const form = read(settingsPath(INTAKE)).facilitatorForm;
    assert.equal(form.lockedAt.getTime(), now.getTime());

    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())), [409, W.SENT_ALREADY]);
    assert.deepEqual(await refusal(appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { before: "No" } }, new Date())), [409, W.SENT_ALREADY]);

    const refused = await formStore.saveFacilitatorForm(world.db, as("zach"), TERM, INTAKE, { questions: [cardQ("Another.")] }, new Date());
    assert.deepEqual([refused.ok, refused.error], [false, W.LOCKED], "the questions lock at the first application sent");
    const day = await formStore.saveFacilitatorForm(world.db, as("zach"), TERM, INTAKE, { closesOn: dayKey(9) }, new Date());
    assert.equal(day.ok, true, "the closing day still changes");
  });

  test("a second person's send leaves the lock where the first put it", async () => {
    const locked = new Date(Date.now() - DAY);
    fresh({ form: openForm({ lockedAt: locked }) });
    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Yes please." } }, started);
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1000)));
    await appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date());
    assert.equal(read(settingsPath(INTAKE)).facilitatorForm.lockedAt.getTime(), locked.getTime());
  });

  test("A COURSE TAKEN OFF ITS TERM takes no application to facilitate: a draft and a send are told it is not open, and the draft is kept", async () => {
    fresh({ form: openForm() });
    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Kept." } }, started);
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1000)));
    takeOff();
    const name = read(`admissionRounds/${TERM}`).programmes[INTAKE].name;
    const before = everything();
    assert.deepEqual(await refusal(appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Changed." } }, new Date())), [409, W.notOpen(name)]);
    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())), [409, W.notOpen(name)]);
    assert.deepEqual(await refusal(appStore.saveFacilitatorDraft(world.db, as("ines"), TERM, INTAKE, { kind: "start" }, new Date())), [409, W.notOpen(name)], "nobody starts one");
    assert.equal(everything(), before, "nothing written, the form not locked");
    assert.equal(read(settingsPath(INTAKE)).facilitatorForm.lockedAt, null);
  });

  test("a closed form keeps the draft: nothing is thrown away, and nothing can be sent", async () => {
    fresh({ form: openForm() });
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Kept." } }, new Date());
    world.db.seed(settingsPath(INTAKE), { ...read(settingsPath(INTAKE)), facilitatorForm: openForm({ closesOn: dayKey(-1) }) });
    const name = read(`admissionRounds/${TERM}`).programmes[INTAKE].name;
    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())), [409, W.notOpen(name)]);
    assert.deepEqual(read(appPathOf("bea")).answers, { "why-you": "Kept." });
  });

  test("the records of a run are read by one equality, other kinds and misplaced ids dropped; THE EASY READER RETURNS SENT ONES ONLY", async () => {
    fresh({ form: openForm() });
    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "start" }, started);
    await appStore.saveFacilitatorDraft(world.db, as("ines"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Sent." } }, started);
    world.db.seed("availability/ines", savedWeek(new Date(started.getTime() + 1000)));
    await appStore.sendFacilitatorApplication(world.db, as("ines"), TERM, INTAKE, new Date());
    world.db.seed(`courseFacilitating/${SPRING}__standing__claudia`, { kind: "standing", runId: SPRING, uid: "claudia", role: "facilitator", how: "by-hand" });
    world.db.seed(`courseFacilitating/stray-id`, { ...read(appPathOf("bea")), uid: "wen" });
    const sent = await appStore.readFacilitatorApplicationsOfRun(world.db, SPRING);
    assert.deepEqual(sent.map((each) => each.uid), ["ines"], "a draft is never in the run's easy read");
    const all = await appStore.readFacilitatorApplicationsOfRunWithDrafts(world.db, SPRING);
    assert.deepEqual(all.map((each) => each.uid).sort(), ["bea", "ines"], "the reader that says drafts returns them");
    assert.equal((await appStore.readFacilitatorApplication(world.db, SPRING, "bea")).uid, "bea");
  });
});

// ---------------------------------------------------------------------------
// 5. One writer
// ---------------------------------------------------------------------------

/** Every source file under `src/` as `{ path, code }`, comments stripped and strings kept. */
const SOURCES = [...walkSource(SRC)]
  .filter((file) => /\.(ts|tsx)$/.test(file))
  .map((file) => ({ path: rel(file), code: stripSource(readFileSync(file, "utf8"), { keepStrings: true }) }));

/** The paths of `sources` whose code matches `pattern`, sorted. */
const pathsMatching = (sources, pattern) => sources.filter(({ code }) => pattern.test(code)).map(({ path }) => path).sort();

/** Every file under `src/` whose code (comments stripped) matches `pattern`. */
const filesMatching = (pattern) => pathsMatching(SOURCES, pattern);

const FORM_FIELD_NAMED = /\bfacilitatorForm\b|\bFACILITATOR_FORM_FIELD\b/;
const APPLICATION_ID_NAMED = /\bfacilitatorApplicationId\b|__facapply__/;
const APPLICATION_STORE = "src/lib/courses/facilitating/applicationStore.ts";

/**
 * What a file does with an application to facilitate's record, as the reasons
 * it is a writer of it: a write AT the record's ref or id (outside a
 * transaction or in one), a file that takes the ref and writes anything (the
 * ref held in a name and written later, which no pattern over one call can
 * see), and data carrying the record's kind. Empty for a file that only reads.
 */
function writesAtTheApplication(code) {
  const out = [];
  if (/\bfacilitatorApplicationRef\s*\(/.test(code) || /\bfacilitatorApplicationId\s*\(/.test(code)) {
    if (/(?:facilitatorApplicationRef\([^)]*\)|doc\(\s*facilitatorApplicationId\([^)]*\)\s*\))\s*\.\s*(?:set|update|create|delete)\s*\(/.test(code)) out.push("writes at the record's ref");
    if (/\b(?:tx|txn|transaction|batch)\.(?:set|update|create|delete)\s*\([^;]*?\b(?:facilitatorApplicationRef|facilitatorApplicationId)\s*\(/.test(code)) {
      out.push("writes at the record's ref in a transaction");
    }
    if (WRITES.test(code)) out.push("takes the record's ref and writes");
  }
  // The record's shape names its kind as it reads one (`application.ts`); only a file that also writes is writing one.
  if (/kind:\s*FACILITATOR_APPLICATION_KIND\b/.test(code) && WRITES.test(code)) out.push("data with the record's kind");
  return out;
}

/** A write of a document, by any handle. */
const WRITES = /\.(?:set|update|create|delete)\s*\(/;

/**
 * THE FILES BESIDE THE STORE THAT TAKE THE RECORD'S REF AND WRITE, with why
 * each may: the decision's writer, which writes the decision's fields and
 * nothing else.
 */
const WRITES_BESIDE_THE_RECORD = {
  "src/lib/courses/facilitating/applicationDecide.ts":
    "the one writer of a decision on a sent application: decision, byUid, decidedAt, toldAt, message and the claim on its email (sending), in the transaction that reads the record and refuses one decided already; with an offer to co-facilitate, its day to answer by (answerBy), no answer yet and whether it is an admin's second place in the term (offeredAsSecondPlace); then toldAt once its email went and the claim cleared; Send the email again claims and settles the same field; nothing of the person's own",
  "src/lib/courses/facilitating/coFacilitatorAnswer.ts":
    "the person's own answer to an offer to co-facilitate on their sent application: answer and answeredAt, once, in the transaction that reads the record and refuses one answered already or not an offer; nothing else of the record",
};

/** THE FILES THAT NAME THE FORM'S FIELD, with why each may. */
const NAMES_THE_FORM_FIELD = {
  "src/lib/courses/facilitating/form.ts": "the field's name and its shape, written down once; no reads or writes in it",
  "src/lib/courses/facilitating/formStore.ts": "THE ONE WRITER of intakeSettings.facilitatorForm, by field path only, and its readers for the Settings card",
  "src/lib/courses/facilitating/applicationStore.ts": "reads the form inside the transaction of a draft or a send, and locks it through the writer's own lockFacilitatorFormIn",
  "src/lib/firestore/accountDeletion.ts":
    "an account's deletion clears who started the form from another term (facilitatorForm.startedFrom.byUid), by that one field path, beside the intake's own startedFrom.byUid; nothing else of the form is written",
};

/** THE FILES THAT ADDRESS AN APPLICATION TO FACILITATE BY ITS ID, with why each may. */
const NAMES_THE_APPLICATION_ID = {
  "src/lib/courses/facilitating/application.ts": "the id's one builder, construct-only, beside the record's shape",
  "src/lib/courses/facilitating/applicationStore.ts": "THE ONE WRITER of the record and its readers: the person's draft and their send",
};

describe("5. one writer", () => {
  test("only these files name `facilitatorForm` or its constant", () => {
    const found = filesMatching(FORM_FIELD_NAMED);
    assert.deepEqual(found, Object.keys(NAMES_THE_FORM_FIELD).sort(), "a file names the facilitator form's field and is not in the registry, or an entry no longer does");
    for (const [file, why] of Object.entries(NAMES_THE_FORM_FIELD)) assert.ok(why.length > 40, `${file}: a reason, not a placeholder`);
  });

  test("only the writer writes the field: by field path or its constant, never through the intake's own writer", () => {
    const store = stripSource(readFileSync(join(SRC, "lib", "courses", "facilitating", "formStore.ts"), "utf8"), { keepStrings: true });
    assert.doesNotMatch(store, /updateIntake\b/);
    for (const file of Object.keys(NAMES_THE_FORM_FIELD)) {
      if (file.endsWith("formStore.ts")) continue;
      const code = stripSource(readFileSync(join(ROOT, file), "utf8"), { keepStrings: true });
      assert.doesNotMatch(code, /tx\.(update|set)\([^)]*facilitatorForm/, `${file} writes the field itself`);
    }
  });

  test("only these files build an application to facilitate's id or name its marker", () => {
    const found = filesMatching(APPLICATION_ID_NAMED);
    const expected = [...Object.keys(NAMES_THE_APPLICATION_ID), "src/lib/courses/facilitating/application.ts"];
    assert.deepEqual(found, [...new Set(expected)].sort(), "a file addresses an application to facilitate and is not in the registry");
    for (const [file, why] of Object.entries(NAMES_THE_APPLICATION_ID)) assert.ok(why.length > 40, `${file}: a reason, not a placeholder`);
  });

  test("no file but the store writes at the record's ref or id, or with its kind, unless it is listed with why: both ways", () => {
    const writers = {};
    for (const { path, code } of SOURCES) {
      if (path === APPLICATION_STORE) continue;
      const reasons = writesAtTheApplication(code);
      if (reasons.length > 0) writers[path] = reasons;
    }
    assert.deepEqual(Object.keys(writers).sort(), Object.keys(WRITES_BESIDE_THE_RECORD).sort(), `a file writes an application to facilitate and is not listed: ${JSON.stringify(writers)}`);
    for (const [file, why] of Object.entries(WRITES_BESIDE_THE_RECORD)) assert.ok(why.length > 60, `${file}: a reason, not a placeholder`);
    const store = SOURCES.find(({ path }) => path === APPLICATION_STORE).code;
    assert.ok(writesAtTheApplication(store).length > 0, "the walk sees the store's own writes");
    assert.match(store, /tx\.create\(held\.ref, \{\s*kind: FACILITATOR_APPLICATION_KIND/);
  });

  test("RED CASES: each walk above finds a stray file, so a pattern that stopped matching fails", () => {
    const stray = (code) => [...SOURCES.filter(({ path }) => path !== "src/stray.ts"), { path: "src/stray.ts", code }];
    for (const code of ['tx.update(ref, { "facilitatorForm.closesOn": null })', "const field = FACILITATOR_FORM_FIELD;"]) {
      assert.ok(pathsMatching(stray(code), FORM_FIELD_NAMED).includes("src/stray.ts"), code);
    }
    assert.ok(!pathsMatching(stray("facilitatorFormIsOpen(form, today)"), FORM_FIELD_NAMED).includes("src/stray.ts"), "a function named after the field is not the field");
    for (const code of ["db.doc(`courseFacilitating/${runId}__facapply__${uid}`)", "facilitatorApplicationId(runId, uid)"]) {
      assert.ok(pathsMatching(stray(code), APPLICATION_ID_NAMED).includes("src/stray.ts"), code);
    }
    for (const [code, reason] of [
      ["await facilitatorApplicationRef(db, r, u).update({ decision: \"no\" })", "writes at the record's ref"],
      ["tx.set(facilitatorApplicationRef(db, r, u), {})", "writes at the record's ref in a transaction"],
      ["batch.delete(db.collection(C).doc(facilitatorApplicationId(r, u)))", "writes at the record's ref in a transaction"],
      ["const ref = facilitatorApplicationRef(db, r, u); tx.update(ref, { byUid: x });", "takes the record's ref and writes"],
      ["const data = { kind: FACILITATOR_APPLICATION_KIND }; await other.set(data);", "data with the record's kind"],
    ]) {
      assert.ok(writesAtTheApplication(code).includes(reason), `${code}: ${reason}`);
    }
    assert.deepEqual(writesAtTheApplication("const snap = await facilitatorApplicationRef(db, r, u).get();"), [], "a read is not a write");
  });

  test("AN ACCOUNT'S DELETION, run over the world: the form's presser is no longer named, a draft and a sent application go with their person, and a decider is cleared from what they decided", async () => {
    fresh();
    assert.equal((await formStore.startFacilitatorFormFrom(world.db, as("tess"), TERM, INTAKE, ROUND, new Date())).ok, true);
    assert.equal((await formStore.saveFacilitatorForm(world.db, as("tess"), TERM, INTAKE, { closesOn: dayKey(6) }, new Date())).ok, true);
    const started = new Date(Date.now() - 60_000);
    const question = read(settingsPath(INTAKE)).facilitatorForm.questions[0].id;
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { [question]: "A draft." } }, started);
    const form = read(settingsPath(INTAKE)).facilitatorForm;
    const answers = Object.fromEntries(form.questions.filter((q) => q.required).map((q) => [q.id, q.options.length > 0 ? q.options[0] : "Sent words."]));
    await appStore.saveFacilitatorDraft(world.db, as("ines"), TERM, INTAKE, { kind: "answers", answers }, started);
    world.db.seed("availability/ines", savedWeek(new Date(started.getTime() + 1000)));
    await appStore.sendFacilitatorApplication(world.db, as("ines"), TERM, INTAKE, new Date());
    // Decided by the intake's lead, as the decision's writer will store it.
    world.db.seed(appPathOf("ines"), { ...read(appPathOf("ines")), decision: "facilitator", byUid: "tess", decidedAt: new Date() });

    const settingsBefore = read(settingsPath(INTAKE));
    assert.equal(await deletion.clearIntakeSetUpNames(world.db, "tess"), 1);
    const settingsAfter = read(settingsPath(INTAKE));
    assert.equal(settingsAfter.facilitatorForm.startedFrom.byUid, null, "the presser is no longer named");
    assert.equal(settingsAfter.facilitatorForm.startedFrom.termId, ROUND, "where it was started from is kept");
    assert.deepEqual(settingsAfter.facilitatorForm.questions, settingsBefore.facilitatorForm.questions, "nothing else of the form is written");
    assert.equal(settingsAfter.facilitatorForm.lockedAt.getTime(), settingsBefore.facilitatorForm.lockedAt.getTime());
    assert.equal(formStore.facilitatorFormOf(settingsAfter).startedFrom.byUid, "", "and it reads as nobody");
    assert.equal(await deletion.clearIntakeSetUpNames(world.db, "tess"), 0, "nothing left to clear");

    await deletion.clearFacilitatorAsks(world.db, "tess");
    const decided = read(appPathOf("ines"));
    assert.deepEqual([decided.byUid, decided.decision, Boolean(decided.sentAt)], ["", "facilitator", true], "the decision is kept, its decider cleared");
    await deletion.clearFacilitatorAsks(world.db, "bea");
    assert.equal(read(appPathOf("bea")), undefined, "a draft goes with its person");
    await deletion.clearFacilitatorAsks(world.db, "ines");
    assert.equal(read(appPathOf("ines")), undefined, "a sent application goes with its person");
  });

  test("the account's deletion asks the database for every field it then reads of a settings document", () => {
    // The suite's store hands back whole documents whatever a query selects, so the run above cannot see a field
    // dropped from the select: real Firestore would hand the step no form, and it would clear nothing.
    const source = stripSource(readFileSync(join(SRC, "lib", "firestore", "accountDeletion.ts"), "utf8"), { keepStrings: true });
    const body = /export async function clearIntakeSetUpNames\([\s\S]*?\n\}\n/.exec(source)?.[0] ?? "";
    const selected = /\.collection\(INTAKE_SETTINGS_COLLECTION\)\.select\(([^)]*)\)/.exec(body)?.[1] ?? "";
    const asked = [...selected.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    const read = [...new Set([...body.matchAll(/\(doc\.data\(\) \?\? \{\}\)\.(\w+)/g)].map((match) => match[1]))];
    assert.ok(read.includes("facilitatorForm"), "the step no longer reads the form: has it moved?");
    for (const field of read) assert.ok(asked.includes(field), `the step reads ${field} and does not select it`);
  });

  test("what the comments and the docs say of the refusals is what the code does", () => {
    // Start from: a combined form with no opening day passes the offered list's test and is copied; nothing claims otherwise.
    const formStoreSource = readFileSync(join(SRC, "lib", "courses", "facilitating", "formStore.ts"), "utf8");
    assert.doesNotMatch(formStoreSource, /a draft's included, is refused/);
    // An archived or destroying term refuses a draft and a send with its own sentence, not as "not open".
    const docs = readFileSync(join(ROOT, "docs", "applications.md"), "utf8").replace(/\s+/g, " ");
    assert.ok(!docs.includes("a draft and a send are refused as not open"), "the docs say an archived term's refusal is the form not being open");
    assert.ok(docs.includes("a draft and a send are refused (a course taken off as not open, a term with its own sentence;"));
  });

  test("the card's two entries in the coverage map say what blocks a browser step, or that nothing does", () => {
    const map = readFileSync(join(ROOT, "tests", "e2e-coverage-map.test.mjs"), "utf8");
    const entryOf = (key) => {
      const from = map.indexOf(`"${key}": {`);
      return from === -1 ? "" : map.slice(from, map.indexOf("\n  },", from));
    };
    const form = entryOf("/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form");
    const start = entryOf("/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form/start-from");
    assert.match(form, /Nothing blocks a browser step/, "the form's route is uncovered only because no step opens the tab yet");
    assert.match(start, /The emulator seed's combined form asks facilitators no questions/, "Start from is blocked by the seed, and says so");
  });

  test("the run's destroy takes the record, by the step that drains every document of the run", () => {
    const destroy = stripSource(readFileSync(join(SRC, "lib", "firestore", "courseDeletion.ts"), "utf8"), { keepStrings: true });
    assert.match(destroy, /drainQuery\(db, FACILITATING_COLLECTION, byRunId\(FACILITATING_COLLECTION\)/);
  });
});

// ---------------------------------------------------------------------------
// 6. The routes, as every kind of caller
// ---------------------------------------------------------------------------

const P = { roundId: TERM, programmeId: INTAKE };
reset(seed());
globalThis.__facilitatorApplyResponse = (await R.form.GET(new Request("https://naisi.invalid/api"), { params: Promise.resolve(P) })).constructor;
const OTHER = { roundId: TERM, programmeId: INTAKE_TWO };
const COMBINED = { roundId: ROUND, programmeId: "agi-strategy" };
const I = { roundId: TERM, intakeId: INTAKE };
const short = (response) => [response.status, response.body?.error ?? null];

describe("6. the card's routes", () => {
  test("an admin and the intake's lead read the card: its questions, day, state, address and the earlier term to start from", async () => {
    for (const who of ["zach", "tess"]) {
      fresh();
      const got = await call(who, R.form.GET, P);
      assert.equal(got.status, 200, who);
      assert.deepEqual(Object.keys(got.body.form).sort(), ["closesOn", "earlier", "fixed", "locked", "open", "path", "questions"]);
      assert.equal(got.body.form.fixed, null);
      assert.deepEqual(got.body.form.earlier.map((term) => term.termId), [ROUND]);
      assert.equal(got.body.form.path, `/applications/${TERM}/${INTAKE}/facilitate`);
    }
  });

  test("everybody else: a reviewer, the other intake's lead, a facilitator, a member, a waiting account, a turned-down account, all Not found; signed out 401; a view-as session refused first", async () => {
    for (const who of ["lloyd", "nadia", "claudia", "bea", "wen", "rex"]) {
      fresh();
      const before = everything();
      assert.deepEqual(short(await call(who, R.form.GET, P)), [404, W.NOT_FOUND], `${who} reads`);
      assert.deepEqual(short(await call(who, R.form.PUT, P, { body: { closesOn: dayKey(3) } })), [404, W.NOT_FOUND], `${who} saves`);
      assert.deepEqual(short(await call(who, R.start.POST, P, { body: { fromTermId: ROUND } })), [404, W.NOT_FOUND], `${who} starts`);
      assert.equal(everything(), before, who);
    }
    fresh();
    assert.equal((await call(null, R.form.GET, P)).status, 401);
    assert.equal((await call(null, R.form.PUT, P, { body: {} })).status, 401);
    assert.equal((await call(null, R.start.POST, P, { body: {} })).status, 401);
    for (const [handler, body] of [[R.form.GET], [R.form.PUT, { closesOn: dayKey(3) }], [R.start.POST, { fromTermId: ROUND }]]) {
      assert.equal((await call("zach", handler, P, { body, viewAs: true })).status, 403);
    }
  });

  test("the other intake's lead leads their own: the card answers there", async () => {
    fresh();
    assert.equal((await call("nadia", R.form.GET, OTHER)).status, 200);
  });

  test("a combined form's programme: Not found to an admin, and nothing written", async () => {
    fresh();
    const before = everything();
    assert.deepEqual(short(await call("zach", R.form.GET, COMBINED)), [404, W.NOT_FOUND]);
    assert.deepEqual(short(await call("zach", R.form.PUT, COMBINED, { body: { closesOn: dayKey(3) } })), [404, W.NOT_FOUND]);
    assert.deepEqual(short(await call("zach", R.start.POST, COMBINED, { body: { fromTermId: ROUND } })), [404, W.NOT_FOUND]);
    assert.equal(everything(), before);
  });

  test("the body is read after who may: a bad one is 400 to the lead, nothing written", async () => {
    fresh();
    const before = everything();
    assert.deepEqual(short(await call("tess", R.form.PUT, P, { body: { closesOn: "next week" } })), [400, F.NOT_A_DAY]);
    assert.deepEqual(short(await call("tess", R.start.POST, P, { body: {} })), [400, W.SAY_WHICH_TERM]);
    assert.equal(everything(), before);
  });

  test("the lead saves, starts from the earlier term, and is refused copying again; the answers carry the form", async () => {
    fresh();
    const started = await call("tess", R.start.POST, P, { body: { fromTermId: ROUND } });
    assert.equal(started.status, 200);
    assert.deepEqual(Object.keys(started.body).sort(), ["cut", "form", "ok"]);
    assert.equal(started.body.form.questions.length, 3);
    assert.deepEqual(short(await call("tess", R.start.POST, P, { body: { fromTermId: ROUND } })), [409, W.QUESTIONS_THERE]);
    const saved = await call("tess", R.form.PUT, P, { body: { closesOn: dayKey(4) } });
    assert.equal(saved.status, 200);
    assert.deepEqual(Object.keys(saved.body).sort(), ["form", "ok"]);
    assert.equal(saved.body.form.open, true);
  });
});

describe("6. the person's routes", () => {
  function ready() {
    fresh({ form: openForm() });
  }

  test("an approved member: the draft saves (created once), Send is refused without a confirmation since starting, then sends once", async () => {
    ready();
    const first = await call("bea", R.draft.PUT, I, { body: { kind: "answers", setId: "ignored", answers: { "why-you": "Because I enjoy it." } } });
    assert.equal(first.status, 200);
    assert.deepEqual(Object.keys(first.body).sort(), ["created", "ok", "savedAt"]);
    assert.equal(first.body.created, true);
    assert.equal((await call("bea", R.draft.PUT, I, { body: { kind: "start" } })).body.created, false);

    assert.deepEqual(short(await call("bea", R.send.POST, I)), [409, W.CONFIRM_WEEK_FIRST], "no confirmation since starting");
    world.db.seed("availability/bea", savedWeek(new Date(Date.now() + 1000)));
    const sent = await call("bea", R.send.POST, I);
    assert.equal(sent.status, 200);
    assert.deepEqual(Object.keys(sent.body).sort(), ["ok", "sentAt"]);
    assert.ok(read(appPathOf("bea")).sentAt);
    assert.deepEqual(short(await call("bea", R.send.POST, I)), [409, W.SENT_ALREADY]);
    assert.deepEqual(short(await call("bea", R.draft.PUT, I, { body: { kind: "start" } })), [409, W.SENT_ALREADY]);
  });

  test("an admin and the course's lead apply as anybody approved does: their own record, keyed on their own session", async () => {
    for (const who of ["zach", "tess"]) {
      ready();
      const first = await call(who, R.draft.PUT, I, { body: { kind: "answers", answers: { "why-you": "My own answer." } } });
      assert.equal(first.status, 200, who);
      world.db.seed(`availability/${who}`, savedWeek(new Date(Date.now() + 1000)));
      assert.equal((await call(who, R.send.POST, I)).status, 200, who);
      assert.ok(read(appPathOf(who)).sentAt, who);
      assert.deepEqual(await appStore.readFacilitatorApplicationsOfRun(world.db, SPRING).then((all) => all.map((each) => each.uid)), [who], "nobody else's record was made");
    }
  });

  test("an answer refused says which question", async () => {
    ready();
    const got = await call("bea", R.draft.PUT, I, { body: { kind: "answers", answers: { before: "Maybe" } } });
    assert.equal(got.status, 400);
    assert.equal(got.body.questionId, "before");
  });

  test("Send with an answer to fix answers each problem by question", async () => {
    ready();
    await call("bea", R.draft.PUT, I, { body: { kind: "start" } });
    const got = await call("bea", R.send.POST, I);
    assert.equal(got.status, 400);
    assert.deepEqual(got.body.issues.map((issue) => issue.questionId), ["why-you"]);
  });

  test("a waiting account is told its line; a turned-down one is refused by the gate; signed out 401; a view-as session refused first", async () => {
    ready();
    const before = everything();
    assert.deepEqual(short(await call("wen", R.draft.PUT, I, { body: { kind: "start" } })), [403, W.APPROVED_FIRST]);
    assert.deepEqual(short(await call("wen", R.send.POST, I)), [403, W.APPROVED_FIRST]);
    assert.equal((await call("rex", R.draft.PUT, I, { body: { kind: "start" } })).status, 403);
    assert.equal((await call(null, R.draft.PUT, I, { body: { kind: "start" } })).status, 401);
    assert.equal((await call(null, R.send.POST, I)).status, 401);
    assert.equal((await call("bea", R.draft.PUT, I, { body: { kind: "start" }, viewAs: true })).status, 403);
    assert.equal((await call("bea", R.send.POST, I, { viewAs: true })).status, 403);
    assert.equal(everything(), before);
  });

  test("after the closing day: refused, and the draft is kept", async () => {
    ready();
    await call("bea", R.draft.PUT, I, { body: { kind: "answers", answers: { "why-you": "Kept as written." } } });
    world.db.seed(settingsPath(INTAKE), { ...read(settingsPath(INTAKE)), facilitatorForm: openForm({ closesOn: dayKey(-2) }) });
    const name = read(`admissionRounds/${TERM}`).programmes[INTAKE].name;
    assert.deepEqual(short(await call("bea", R.draft.PUT, I, { body: { kind: "start" } })), [409, W.notOpen(name)]);
    assert.deepEqual(short(await call("bea", R.send.POST, I)), [409, W.notOpen(name)]);
    assert.deepEqual(read(appPathOf("bea")).answers, { "why-you": "Kept as written." });
  });

  test("somebody else's record is unreachable: every route keys on the session's uid", async () => {
    ready();
    await call("bea", R.draft.PUT, I, { body: { kind: "answers", answers: { "why-you": "Mine." } } });
    const theirs = JSON.stringify(read(appPathOf("bea")));
    await call("tess", R.draft.PUT, I, { body: { kind: "answers", uid: "bea", answers: { "why-you": "Not yours." } } });
    await call("tess", R.send.POST, { ...I, uid: "bea" });
    assert.equal(JSON.stringify(read(appPathOf("bea"))), theirs);
    assert.deepEqual(read(appPathOf("tess")).answers, { "why-you": "Not yours." }, "the lead's press made the lead's own record");
  });

  test("a combined form's programme and an id that names nothing are Not found, the same to everybody", async () => {
    ready();
    for (const who of ["bea", "wen", "zach"]) {
      assert.deepEqual(short(await call(who, R.send.POST, { roundId: ROUND, intakeId: "agi-strategy" })), [404, W.NOT_HERE], who);
      assert.deepEqual(short(await call(who, R.send.POST, { roundId: TERM, intakeId: "nothing-here" })), [404, W.NOT_HERE], who);
      assert.deepEqual(short(await call(who, R.draft.PUT, { roundId: TERM, intakeId: "nothing-here" }, { body: { kind: "start" } })), [404, W.NOT_HERE], who);
    }
  });

  test("a fault at our end: a failed save says it was not SAVED, in the saver's own words, and a failed send that it was not sent", async () => {
    ready();
    // A document at the person's id that is not their application is never written over.
    world.db.seed(appPathOf("bea"), { kind: "application", runId: SPRING, uid: "ines" });
    const before = everything();
    assert.deepEqual(short(await call("bea", R.draft.PUT, I, { body: { kind: "answers", answers: { "why-you": "Kept on screen." } } })), [500, W.COULD_NOT_SAVE]);
    assert.deepEqual(short(await call("bea", R.send.POST, I)), [500, W.COULD_NOT_SEND]);
    assert.equal(everything(), before);
    assert.equal(W.COULD_NOT_SAVE, "We could not save that. Try again in a moment.");
    const draftRoute = stripSource(readFileSync(join(SRC, "app", "api", "admissions", "forms", "[roundId]", "intakes", "[intakeId]", "facilitate", "route.ts"), "utf8"), { keepStrings: true });
    assert.doesNotMatch(draftRoute, /COULD_NOT_SEND/, "the draft's route never says something was not sent");
    const page = stripSource(readFileSync(join(SRC, "features", "applications", "facilitate", "FacilitateApply.tsx"), "utf8"), { keepStrings: true });
    assert.match(page, /parsed\.error : W\.COULD_NOT_SAVE,/, "the saver's own fallback is the save's words");
  });

  test("A COLLABORATOR'S SESSION is told the account cannot apply, never to wait for approval; a waiting member still is", async () => {
    ready();
    world.db.seed("collaborators/kit-hollowmere", { uid: "kit-collab", status: "approved", fullName: "Kit Hollowmere" });
    const collaborator = { uid: "kit-collab", email: "kit-collab@example.com", role: "pending", displayName: "Kit Hollowmere" };
    const before = everything();
    assert.deepEqual(await refusal(appStore.saveFacilitatorDraft(world.db, collaborator, TERM, INTAKE, { kind: "start" }, new Date())), [403, W.CANNOT_APPLY]);
    assert.deepEqual(await refusal(appStore.sendFacilitatorApplication(world.db, collaborator, TERM, INTAKE, new Date())), [403, W.CANNOT_APPLY]);
    assert.equal(everything(), before);
    assert.equal((await pageLib.loadFacilitatePage(world.db, collaborator, TERM, INTAKE, new Date())).state, "cannot-apply");
    assert.deepEqual(short(await call("wen", R.draft.PUT, I, { body: { kind: "start" } })), [403, W.APPROVED_FIRST]);
    assert.equal(await appStore.isCollaboratorSession(world.db, "wen"), false);
  });

  test("AUTUMN: the combined form's question sets are read, never written, by anything here", async () => {
    ready();
    const sets = () => JSON.stringify(world.db.paths().filter((path) => path.startsWith(`admissionRounds/${ROUND}`)).sort().map((path) => [path, read(path)]));
    const before = sets();
    await call("tess", R.form.GET, P);
    await call("bea", R.draft.PUT, I, { body: { kind: "start" } });
    fresh();
    await call("tess", R.start.POST, P, { body: { fromTermId: ROUND } });
    assert.equal(sets(), before);
  });
});

// ---------------------------------------------------------------------------
// 7. The page's loader
// ---------------------------------------------------------------------------

describe("7. the page a person applies on", () => {
  const load = (who, at = I) => pageLib.loadFacilitatePage(world.db, as(who), at.roundId, at.intakeId, new Date());

  test("open, for an approved member: the questions as fields (no score, no committee field), their draft, their week and campuses", async () => {
    fresh({ form: openForm() });
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { before: "No" } }, new Date(Date.now() - 60_000));
    const page = await load("bea");
    assert.equal(page.state, "open");
    assert.deepEqual(Object.keys(page).sort(), ["answers", "campuses", "closesOn", "confirmedOn", "courseName", "questions", "shownCrest", "started", "state", "term", "usual"]);
    assert.deepEqual(page.questions.map((q) => q.id), ["why-you", "before"]);
    assert.ok(page.questions.every((q) => !("scored" in q) && !("text" in q)), "a question goes as fields: its text as segments, never a score");
    assert.deepEqual(page.answers, { before: "No" });
    assert.equal(page.started, true);
    assert.equal(page.confirmedOn, null, "no confirmation since starting");
    assert.equal(page.campuses.mainCampus, "jubilee");
  });

  test("each other state: waiting, no confirmed email, closed, a combined form, a turned-down account", async () => {
    fresh({ form: openForm() });
    assert.equal((await load("wen")).state, "waiting");
    assert.equal((await load("rex")).state, "missing");
    assert.equal((await load("bea", { roundId: ROUND, intakeId: "agi-strategy" })).state, "missing");
    world.db.seed("users/ines", { ...read("users/ines"), profile: { ...read("users/ines").profile, uniEmailVerifiedAt: null } });
    assert.equal((await load("ines")).state, "confirm-email");
    fresh({ form: openForm({ closesOn: dayKey(-1) }) });
    assert.equal((await load("bea")).state, "closed");
    fresh();
    assert.equal((await load("bea")).state, "closed", "no form set up yet");
  });

  test("the page's cards: a missing course's button says what its words say, and a collaborator reads the house's card for an account that cannot apply", () => {
    const page = stripSource(readFileSync(join(SRC, "app", "(public)", "applications", "[roundId]", "[intakeId]", "facilitate", "page.tsx"), "utf8"), { keepStrings: true });
    assert.match(page, /\{A\.NOT_HERE_BODY\}<\/p>\s*<Link href="\/courses" className=\{styles\.button\}>\{A\.SEE_COURSES\}<\/Link>/, "Have a look at what’s running, over See what’s running");
    assert.match(page, /page\.state === "cannot-apply"[\s\S]*?\{A\.REJECTED_TITLE\}[\s\S]*?\{A\.REJECTED_BODY\}/);
  });

  test("the card's Copy link is a button of the card's own row, lifted on a phone, and a refused copy is said", () => {
    const card = stripSource(readFileSync(join(SRC, "features", "applications", "intakeSetUp", "FacilitatorFormCard.tsx"), "utf8"), { keepStrings: true });
    assert.match(card, /<div className=\{styles\.buttons\}>\s*<HydratedUiButton[^>]*onClick=\{\(\) => void copyLink\(address\)\}>\s*\{W\.COPY_LINK\}/);
    assert.match(card, /catch \{[\s\S]*?setCopied\("refused"\)/);
    assert.match(card, /copied === "refused" \? W\.LINK_NOT_COPIED/);
    const css = readFileSync(join(SRC, "features", "applications", "intakeSetUp", "facilitatorFormCard.module.css"), "utf8");
    assert.match(css, /@media \(max-width: 36rem\) \{[\s\S]*?\.buttons > \* \{\s*min-height: 44px;/);
  });

  test("closed while the course is taken off its term or the term archived, though the form itself is open; a sent one still reads back", async () => {
    for (const close of [takeOff, archive]) {
      fresh({ form: openForm() });
      assert.equal((await load("bea")).state, "open");
      close();
      assert.equal((await load("bea")).state, "closed", close.name);
    }
    fresh({ form: openForm() });
    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Sent before." } }, started);
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1000)));
    await appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date());
    takeOff();
    assert.equal((await load("bea")).state, "sent");
  });

  test("an intake never switched on whose form has no closing day is not there to a caller with no record: the page and both routes; once shared, or to somebody with a record, it is", async () => {
    const neverOn = () => {
      const term = read(`admissionRounds/${TERM}`);
      world.db.seed(`admissionRounds/${TERM}`, { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], applications: "draft" } } });
    };
    fresh({ form: openForm({ closesOn: null }) });
    neverOn();
    const before = everything();
    for (const who of ["bea", "wen"]) assert.equal((await load(who)).state, "missing", `${who}: not named`);
    assert.deepEqual(short(await call("bea", R.draft.PUT, I, { body: { kind: "start" } })), [404, W.NOT_HERE]);
    assert.deepEqual(short(await call("wen", R.draft.PUT, I, { body: { kind: "start" } })), [404, W.NOT_HERE], "a waiting account is told nothing of it either");
    assert.deepEqual(short(await call("bea", R.send.POST, I)), [404, W.NOT_HERE]);
    assert.equal(everything(), before, "nothing written");
    // Shared: the form has a closing day, so the intake's switch says nothing about it.
    fresh({ form: openForm() });
    neverOn();
    assert.equal((await load("bea")).state, "open");
    // Somebody with a record still reads theirs once the day is cleared; somebody without one is told nothing.
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "start" }, new Date());
    world.db.poke(settingsPath(INTAKE), { "facilitatorForm.closesOn": null });
    assert.equal((await load("bea")).state, "closed");
    assert.equal((await load("ines")).state, "missing");
  });

  test("sent: the answers read back as they were asked, with the lead's first name for the line", async () => {
    fresh({ form: openForm() });
    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Sent words.", before: "Yes" } }, started);
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1000)));
    await appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date());
    const page = await load("bea");
    assert.equal(page.state, "sent");
    assert.deepEqual(page.answers.map((q) => [q.id, q.value]), [["why-you", "Sent words."], ["before", "Yes"]]);
    const leadName = read("users/tess").profile?.preferredName ?? read("users/tess").displayName;
    assert.equal(page.leadFirstName, String(leadName).split(/\s+/)[0]);
    assert.match(W.sentLine("A course", page.leadFirstName), new RegExp(`^We’ve got your application to facilitate A course\\. ${page.leadFirstName}, the course’s reviewers and NAISI’s admins read it, and we’ll email you when it’s decided\\.$`));
    assert.equal(W.sentLine("A course", null), "We’ve got your application to facilitate A course. The course’s reviewers and NAISI’s admins read it, and we’ll email you when it’s decided.");
  });

  test("ADDED BY HAND, THEN APPLIED: nothing stops somebody who already facilitates the run applying, and their sent page promises no email", async () => {
    fresh({ form: openForm() });
    world.db.seed(`courseFacilitating/${SPRING}__standing__bea`, {
      kind: "standing", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "bea", role: "facilitator", how: "by-hand", byUid: "tess",
      at: new Date(Date.now() - DAY), availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "",
    });
    const started = new Date(Date.now() - 60_000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "Sent words.", before: "Yes" } }, started);
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1000)));
    await appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date());
    const page = await load("bea");
    assert.deepEqual([page.state, page.waiting], ["sent", false], "the received line alone, as once decided");
    world.db.poke(`courseFacilitating/${SPRING}__standing__bea`, { endedAt: new Date() });
    assert.equal((await load("bea")).waiting, true, "a standing that has ended promises it again");
  });
});

// ---------------------------------------------------------------------------
// 8. The page's client part: the record is started by a change, and a confirmation waits for it
// ---------------------------------------------------------------------------

describe("8. when the record starts", () => {
  const client = (file) => stripSource(readFileSync(join(SRC, "features", "applications", ...file), "utf8"), { keepStrings: true });

  test("NEVER BY FOCUS OR A TOUCH: the page has no handler that saves on focus, a press or a scroll; the first change saves through the queue", () => {
    const page = client(["facilitate", "FacilitateApply.tsx"]);
    assert.doesNotMatch(page, /on(?:Focus|Blur|PointerDown|PointerUp|MouseDown|TouchStart|Scroll|KeyDown)(?:Capture)?=/, "nothing starts on focus or a touch");
    assert.match(page, /function change\([^)]*\) \{[\s\S]*?queue\.current\?\.changed\(SET, questionId, value\)/, "a change goes to the queue, whose first save creates the record");
  });

  test("\"Yes, this is right\" awaits the start before it posts, on this page only", () => {
    const page = client(["facilitate", "FacilitateApply.tsx"]);
    assert.match(page, /beforeConfirm=\{startBeforeConfirm\}/);
    assert.match(page, /const startBeforeConfirm = useCallback\(async \(\)[^{]*\{\s*const saved = \(await queue\.current\?\.flush\(false, true\)\)/, "it saves what waits and starts the record first");
    const confirm = client(["applyIntake", "ConfirmFree.tsx"]);
    const body = /async function confirm\(\) \{([\s\S]*?)\n  \}\n/.exec(confirm)?.[1] ?? "";
    const awaited = body.indexOf("await beforeConfirm()");
    const posted = body.indexOf("fetch(USUAL_RIGHT_PATH");
    assert.ok(awaited > 0 && posted > awaited, "the start is awaited before the confirmation is posted");
    assert.match(body, /if \(refused\) \{\s*setLine\(refused\);\s*return;/, "a refused start posts nothing");
    for (const file of [["applyIntake", "ConfirmFree.tsx"]]) assert.match(client(file), /beforeConfirm\?: \(\) => Promise<string \| null>/, "optional: the free page passes none and is unchanged");
  });

  test("the queue's start: with nothing typed, the flush sends the start and answers only once the server has", async () => {
    const sent = [];
    let land;
    const queue = new SaveQueue({
      termId: TERM,
      intakeId: INTAKE,
      started: false,
      onState: () => {},
      send: (body) => {
        sent.push(body);
        return new Promise((resolve) => {
          land = () => resolve({ ok: true, body: { created: true } });
        });
      },
    });
    let done = false;
    const flushed = queue.flush(false, true).then((ok) => {
      done = ok;
      return ok;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(sent, [{ kind: "start" }]);
    assert.equal(done, false, "not answered before the start has landed");
    land();
    assert.equal(await flushed, true);
    assert.equal(await queue.flush(false, true), true, "once started, nothing more is sent");
    assert.equal(sent.length, 1);
    await queue.dispose();
  });

  test("a refused answer does not stop the week being confirmed once the record has started; a start that failed does", async () => {
    const refusal = { ok: false, status: 400, error: "That question isn’t on this form any more. Reload the page.", questionId: "gone" };
    const queue = new SaveQueue({ termId: TERM, intakeId: INTAKE, started: true, onState: () => {}, send: async () => refusal });
    queue.changed("facilitate", "gone", "an answer");
    assert.equal(await queue.flush(false, true), false, "the refused answer is not saved");
    assert.equal(await queue.flush(false, true), false, "and it still stands refused");
    assert.equal(queue.started, true, "but the record has started, so the confirmation may go");
    const never = new SaveQueue({ termId: TERM, intakeId: INTAKE, started: false, onState: () => {}, send: async () => refusal });
    assert.equal(await never.flush(false, true), false);
    assert.equal(never.started, false, "a start the server refused has not started anything");
    await queue.dispose();
    await never.dispose();
    const page = client(["facilitate", "FacilitateApply.tsx"]);
    assert.match(page, /if \(saved \|\| queue\.current\?\.started\) return null;/, "a started record lets the confirmation go");
  });

  test("the confirmation then counts: a week confirmed right after the start is since it", async () => {
    fresh({ form: openForm() });
    const started = new Date(Date.now() - 2000);
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "start" }, started);
    world.db.seed("availability/bea", savedWeek(new Date(started.getTime() + 1)));
    await appStore.saveFacilitatorDraft(world.db, as("bea"), TERM, INTAKE, { kind: "answers", answers: { "why-you": "After confirming." } }, new Date());
    assert.ok((await appStore.sendFacilitatorApplication(world.db, as("bea"), TERM, INTAKE, new Date())).sentAt);
  });
});

void INTAKE_TWO;
