/**
 * THE FORM BUILDER FOR A PER-COURSE TERM (run via `npm test`).
 *
 * The questions an application asks are records, edited through
 * `/api/admissions/forms/[roundId]/course-sets` (a section's own routes) and
 * `/question-preview`. This suite holds:
 *
 * 1. THE STAND-IN "WHO MAY" denies by default: a table of every malformed
 *    argument beside the two allowed cases.
 * 2. AN ADMIN builds the term's shared sections, with a question of every
 *    type, a maths question, a word range, and the one availability grid.
 * 3. A LEAD builds their own intake's sections, with the time-question mark,
 *    and is refused on shared sections and on another intake's.
 * 4. EVERYBODY ELSE is refused, and nothing is written: a reviewer, the lead
 *    of another intake, committee, a member, somebody signed out, a view-as
 *    session.
 * 5. THE LOCKS refuse what the combined form's lock refuses (every write),
 *    each scope on its own field.
 * 6. A TERM BEING DELETED OR ARCHIVED, and a combined form, take no writes.
 * 7. LIMITS: text, options, words, scores, the grid, sections per scope.
 * 8. THE PREVIEW is drawn from server-made segments.
 * 9. A COPY of a course's sections into a new term keeps every new field.
 * 10. THE COMBINED FORM is untouched: its limit, its reader.
 *
 * Real: every handler and library loaded. Faked: `server-only`,
 * `next/server`, the Admin SDK's sentinels and handle, the session, the
 * view-as guard and the mail door.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, ROUND, makeWorld } from "./lib/handoverWorld.mjs";
import { COURSE, INTAKE, INTAKE_SET, INTAKE_TWO, TERM, termSeed } from "./lib/perCourseTermWorld.mjs";

CAST.chas = session("chas", "committee", false, "Chas Pike");

const made = makeWorld("__formBuilder");
const { world, reset, call, everything, formRoute, lib, loadTs } = made;

const load = await lib("applications", "intakes", "formLoad.ts");
const writable = await lib("applications", "intakes", "writable.ts");
const access = await lib("applications", "intakes", "formAccess.ts");
const parse = await lib("applications", "intakes", "formParse.ts");
const model = await lib("applications", "intakes", "formModel.ts");
const normalise = await lib("applications", "intakes", "formNormalise.ts");
const perCourse = await lib("applications", "intakes", "normalise.ts");
const combined = await lib("applications", "normalise.ts");
const combinedModel = await lib("applications", "model.ts");

const setsRoute = await formRoute("course-sets");
const setRoute = await formRoute("course-sets", "[setId]");
const previewRoute = await formRoute("question-preview");
const oldSetsRoute = await formRoute("sets");
const termsRoute = await loadTs(join("app", "api", "admissions", "forms", "terms", "route.ts"));
const coursesRoute = await formRoute("courses");

const settingsPath = (intakeId) => `intakeSettings/${TERM}__${intakeId}`;
/** An intake's side document with its questions open: the field there and null. */
const openSettings = (intakeId) => ({ termId: TERM, intakeId, questionsLockedAt: null });

const fresh = (options = {}) =>
  reset(
    termSeed({
      ...options,
      over: {
        "users/chas": userDoc(CAST.chas),
        [settingsPath(INTAKE)]: openSettings(INTAKE),
        [settingsPath(INTAKE_TWO)]: openSettings(INTAKE_TWO),
        ...(options.over ?? {}),
      },
    }),
  );

const termPath = `admissionRounds/${TERM}`;
const setPath = (id) => `${termPath}/questionSets/${id}`;
const make = (uid, body, extra = {}) => call(uid, setsRoute.POST, { roundId: TERM }, { body, ...extra });
const patch = (uid, setId, body, extra = {}) => call(uid, setRoute.PATCH, { roundId: TERM, setId }, { body, ...extra });
const remove = (uid, setId, extra = {}) => call(uid, setRoute.DELETE, { roundId: TERM, setId }, extra);
const preview = (uid, body, extra = {}) => call(uid, previewRoute.POST, { roundId: TERM }, { body, ...extra });

const q = (text, over = {}) => ({
  text,
  help: "",
  type: "long",
  options: [],
  minWords: 250,
  maxWords: 1000,
  required: true,
  scored: false,
  ...over,
});

const ONE_OF_EACH = [
  q("A short one", { type: "short", minWords: null, maxWords: 50 }),
  q("A long one", { scored: true }),
  q("Pick one", { type: "choice", options: ["Yes", "No"], minWords: null, maxWords: null }),
  q("Tick any", { type: "multi", options: ["A", "B", "C"], minWords: null, maxWords: null }),
  q("A link to your CV", { type: "link", minWords: null, maxWords: null, required: false }),
];

/** The ids of the sections of one scope, in the term's stored order. */
const orderOf = () => world.db.read(termPath).questionSetIds;

// ---------------------------------------------------------------------------
// 1. The stand-in denies by default
// ---------------------------------------------------------------------------

describe("who may edit questions denies by default", () => {
  fresh();
  const termDoc = world.db.read(termPath);
  const term = perCourse.normalisePerCourseTerm(TERM, termDoc);
  const lead = { ...CAST.tess };
  const admin = { ...CAST.zach };

  test("the two allowed cases", () => {
    assert.equal(access.canEditSharedSections(admin), true);
    assert.equal(access.canEditIntakeSections(admin, TERM, term, INTAKE), true);
    assert.equal(access.canEditIntakeSections(lead, TERM, term, INTAKE), true);
  });

  const badSessions = [
    ["no session", null],
    ["undefined", undefined],
    ["not an object", "zach"],
    ["no uid", { ...admin, uid: undefined }],
    ["an empty uid", { ...admin, uid: "" }],
    ["no role", { ...admin, role: undefined }],
    ["an empty role", { ...admin, role: "" }],
    ["a role it does not recognise", { ...admin, role: "owner" }],
    ["a pending account", { ...admin, role: "pending" }],
    ["a rejected account", { ...lead, role: "rejected" }],
    ["a member", CAST.nobody],
    ["committee who is not SU-recognised", CAST.chas],
    ["the lead of another intake", CAST.nadia],
    ["a reviewer", CAST.lloyd],
  ];
  for (const [why, user] of badSessions) {
    test(`refuses shared sections: ${why}`, () => {
      assert.equal(access.canEditSharedSections(user), user === admin);
    });
    test(`refuses an intake's sections: ${why}`, () => {
      assert.equal(access.canEditIntakeSections(user, TERM, term, INTAKE), false);
    });
  }

  const badTerms = [
    ["no term", undefined],
    ["a null term", null],
    ["a string", "spring"],
    ["no intake list", { programmes: term.programmes }],
    ["no programmes", { programmeIds: term.programmeIds }],
    ["programmes of the wrong type", { programmeIds: term.programmeIds, programmes: "x" }],
    ["an intake list of the wrong type", { programmeIds: "x", programmes: term.programmes }],
    ["an intake list that does not name it", { programmeIds: [], programmes: term.programmes }],
  ];
  for (const [why, held] of badTerms) {
    test(`refuses an admin and a lead: ${why}`, () => {
      assert.equal(access.canEditIntakeSections(admin, TERM, held, INTAKE), false);
      assert.equal(access.canEditIntakeSections(lead, TERM, held, INTAKE), false);
    });
  }

  for (const [why, intake] of [
    ["no intake id", undefined],
    ["a null id", null],
    ["an empty id", ""],
    ["a number", 3],
    ["an id every object carries", "constructor"],
    ["an id the term does not hold", "no-such-intake"],
    ["another intake, for its lead's rival", INTAKE_TWO],
  ]) {
    test(`refuses the lead of the intake: ${why}`, () => {
      if (intake === INTAKE_TWO) return assert.equal(access.canEditIntakeSections(lead, TERM, term, intake), false);
      assert.equal(access.canEditIntakeSections(lead, TERM, term, intake), false);
      assert.equal(access.canEditIntakeSections(admin, TERM, term, intake), false);
    });
  }

  test("a lead that is null, empty or not a string is no lead", () => {
    for (const leadUid of [null, "", undefined, 7, ["tess"]]) {
      const held = { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], leadUid } } };
      assert.equal(access.canEditIntakeSections(lead, TERM, held, INTAKE), false, JSON.stringify(leadUid));
    }
  });

  test("a lead who has lost their standing is refused", () => {
    assert.equal(access.canEditIntakeSections({ ...lead, role: "member", suRecognised: false }, TERM, term, INTAKE), false);
    assert.equal(access.canEditIntakeSections({ ...lead, suRecognised: false, role: "committee" }, TERM, term, INTAKE), false);
  });

  test("anything that throws is a refusal", () => {
    const hostile = new Proxy({}, { get() { throw new Error("boom"); } });
    assert.equal(access.canEditSharedSections(hostile), false);
    assert.equal(access.canEditIntakeSections(admin, TERM, hostile, INTAKE), false);
    assert.equal(access.canEditIntakeSections(hostile, TERM, term, INTAKE), false);
    assert.equal(access.mayEditOnTerm(admin, TERM, hostile), false);
    assert.equal(access.mayEditSomeQuestions(hostile), false);
  });

  test("a term that is being destroyed or archived refuses writes, failing closed, with the shared sentences", () => {
    const { termRefusesWrites, TERM_BEING_DESTROYED, TERM_ARCHIVED } = writable;
    assert.equal(termRefusesWrites({ destroying: true }), TERM_BEING_DESTROYED);
    assert.equal(termRefusesWrites({ archived: true }), TERM_ARCHIVED);
    assert.equal(termRefusesWrites({ destroying: "yes" }), TERM_BEING_DESTROYED);
    assert.equal(termRefusesWrites({ archived: 1 }), TERM_ARCHIVED);
    assert.equal(termRefusesWrites({ archived: false }), null);
  });

  test("the preview and the cheap question are no wider", () => {
    assert.equal(access.mayEditOnTerm(null, TERM, term), false);
    assert.equal(access.mayEditOnTerm(admin, TERM, null), false);
    assert.equal(access.mayEditOnTerm(CAST.nobody, TERM, term), false);
    assert.equal(access.mayEditOnTerm(CAST.lloyd, TERM, term), false);
    assert.equal(access.mayEditOnTerm(lead, TERM, term), true);
    assert.equal(access.mayEditOnTerm(admin, TERM, term), true);
    assert.equal(access.mayEditSomeQuestions(CAST.nobody), false);
    assert.equal(access.mayEditSomeQuestions(CAST.chas), false);
    assert.equal(access.mayEditSomeQuestions(null), false);
    assert.equal(access.mayEditSomeQuestions(lead), true);
  });
});

// ---------------------------------------------------------------------------
// 2. An admin builds the shared sections
// ---------------------------------------------------------------------------

describe("an admin builds a term's shared sections", () => {
  test("a section of every kind of question, a maths question, a word range and the one grid", async () => {
    fresh();
    const background = await make("zach", { label: "Your background", intakeId: null });
    assert.equal(background.status, 201, JSON.stringify(background.body));
    const id = background.body.id;
    assert.deepEqual(world.db.read(setPath(id)).scope, { type: "everybody" });
    assert.equal(world.db.read(setPath(id)).role, "general");
    assert.ok(orderOf().includes(id));
    assert.deepEqual(background.body.sections.map((s) => s.id), [id]);

    const maths = q("Explain $\\lambda$ in your own words, then think about $10^7$ tokens.", { help: "Bullet points are welcome.", scored: true });
    const saved = await patch("zach", id, {
      label: "Your background",
      intro: "Read [the article](https://example.org/article), then answer.",
      questions: [...ONE_OF_EACH, maths],
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const stored = world.db.read(setPath(id));
    assert.deepEqual(stored.questions.map((x) => x.type), ["short", "long", "choice", "multi", "link", "long"]);
    assert.equal(stored.applicantLine, "Read [the article](https://example.org/article), then answer.");
    assert.deepEqual([stored.questions[1].minWords, stored.questions[1].maxWords, stored.questions[1].scored], [250, 1000, true]);
    assert.deepEqual(stored.questions[2].options, ["Yes", "No"]);
    // The read of it carries server-made segments for the maths.
    const view = saved.body.sections[0].questions[5];
    assert.deepEqual(view.segments.map((s) => s.kind), ["text", "maths", "text", "maths", "text"]);
    assert.match(view.segments[1].html, /math/);
    assert.deepEqual(world.mail, []);
  });

  test("a term holds one availability grid, and a second is refused wherever it is", async () => {
    fresh();
    const a = (await make("zach", { label: "Time and availability", intakeId: null })).body.id;
    const b = (await make("zach", { label: "Check and send", intakeId: null })).body.id;
    const grid = q("When are you free?", { type: "grid", minWords: null, maxWords: null, required: true });
    assert.equal((await patch("zach", a, { questions: [grid] })).status, 200);
    const twice = await patch("zach", b, { questions: [grid] });
    assert.deepEqual([twice.status, twice.body.error], [409, model.ONE_GRID]);
    const sameSection = await patch("zach", a, { questions: [grid, { ...grid, text: "Again?" }] });
    assert.deepEqual([sameSection.status, sameSection.body.error], [409, model.ONE_GRID]);
    // The grid may be replaced in its own section.
    assert.equal((await patch("zach", a, { questions: [q("Back to a long one")] })).status, 200);
    assert.equal((await patch("zach", b, { questions: [grid] })).status, 200);
  });

  test("shared sections can be scored, and a choice, a link and the grid never are", async () => {
    fresh();
    const id = (await make("zach", { label: "Background", intakeId: null })).body.id;
    assert.equal((await patch("zach", id, { questions: [q("Scored", { scored: true })] })).status, 200);
    for (const type of ["choice", "multi", "link", "grid"]) {
      const refused = await patch("zach", id, {
        questions: [q("Never", { type, options: type === "choice" || type === "multi" ? ["A", "B"] : [], minWords: null, maxWords: null, scored: true })],
      });
      assert.deepEqual([refused.status, refused.body.error], [400, model.NEVER_SCORED], type);
    }
  });

  test("a question keeps its id once saved, a new one is minted, and a removed one is gone", async () => {
    fresh();
    const id = (await make("zach", { label: "Background", intakeId: null })).body.id;
    await patch("zach", id, { questions: [q("First"), q("Second")] });
    const [first, second] = world.db.read(setPath(id)).questions.map((x) => x.id);
    await patch("zach", id, { questions: [{ ...q("Second, reworded"), id: second }, { ...q("A new one"), id: "made-up-id" }, { ...q("First"), id: first }] });
    const after = world.db.read(setPath(id)).questions;
    assert.deepEqual([after[0].id, after[2].id], [second, first]);
    assert.ok(!["made-up-id", first, second].includes(after[1].id));
    await patch("zach", id, { questions: [{ ...q("Only"), id: second }] });
    assert.deepEqual(world.db.read(setPath(id)).questions.map((x) => x.id), [second]);
  });

  test("sections move up and down within their scope, and the stored order is only ever swapped", async () => {
    fresh();
    const a = (await make("zach", { label: "A", intakeId: null })).body.id;
    const b = (await make("zach", { label: "B", intakeId: null })).body.id;
    const c = (await make("zach", { label: "C", intakeId: null })).body.id;
    const own = (await make("zach", { label: "Course", intakeId: INTAKE })).body.id;
    // A stored entry the readers cut is carried through untouched.
    world.db.seed(termPath, { ...world.db.read(termPath), questionSetIds: [...orderOf(), "legacy??"] });
    const before = orderOf();
    assert.equal((await patch("zach", b, { move: "up" })).status, 200);
    const after = orderOf();
    assert.equal(after.length, before.length);
    assert.ok(after.includes("legacy??"));
    const sharedOrder = after.filter((id) => [a, b, c].includes(id));
    assert.deepEqual(sharedOrder, [b, a, c]);
    // The first cannot move further up; nothing breaks.
    assert.equal((await patch("zach", b, { move: "up" })).status, 200);
    assert.deepEqual(orderOf().filter((id) => [a, b, c].includes(id)), [b, a, c]);
    assert.ok(orderOf().includes(own));
  });

  test("deleting a section takes it off the term and leaves the rest of the order alone", async () => {
    fresh();
    const a = (await make("zach", { label: "A", intakeId: null })).body.id;
    const before = orderOf();
    const gone = await remove("zach", a);
    assert.equal(gone.status, 200);
    assert.equal(world.db.read(setPath(a)), undefined);
    assert.deepEqual(orderOf(), before.filter((id) => id !== a));
    assert.deepEqual((await remove("zach", a)).status, 404);
  });
});

// ---------------------------------------------------------------------------
// 3. A lead builds their own intake's sections
// ---------------------------------------------------------------------------

describe("a lead builds their own intake's sections", () => {
  test("a section of every question type, maths, a word range and the time-question mark", async () => {
    fresh();
    const made1 = await make("tess", { label: "Technical questions", intakeId: INTAKE });
    assert.equal(made1.status, 201, JSON.stringify(made1.body));
    const id = made1.body.id;
    assert.deepEqual(world.db.read(setPath(id)).scope, { type: "programme", programmeId: INTAKE });
    const saved = await patch("tess", id, {
      intro: "Read https://example.org/reading first.",
      questions: [...ONE_OF_EACH, q("What does $10^7$ tokens do to $\\lambda$?", { scored: true, minWords: 250, maxWords: 1000 })],
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const time = await make("tess", { label: "Time", intakeId: INTAKE });
    const timeSaved = await patch("tess", time.body.id, {
      timeQuestion: true,
      questions: [q("How sure are you that you can do that most weeks?", { type: "choice", options: ["Yes", "Probably", "Not sure"], minWords: null, maxWords: null })],
    });
    assert.equal(timeSaved.status, 200, JSON.stringify(timeSaved.body));
    assert.equal(world.db.read(setPath(time.body.id)).timeQuestion, true);
    assert.deepEqual(timeSaved.body.sections.map((s) => [s.label, s.timeQuestion]), [["AGI Strategy", false], ["Technical questions", false], ["Time", true]]);
    assert.deepEqual(world.mail, []);
  });

  test("a course has one time question", async () => {
    fresh();
    const a = (await make("tess", { label: "Time", intakeId: INTAKE })).body.id;
    const b = (await make("tess", { label: "Other", intakeId: INTAKE })).body.id;
    assert.equal((await patch("tess", a, { timeQuestion: true })).status, 200);
    const second = await patch("tess", b, { timeQuestion: true });
    assert.deepEqual([second.status, second.body.error], [409, model.ONE_TIME_QUESTION]);
    // Another course's is its own.
    const other = (await make("zach", { label: "Time", intakeId: INTAKE_TWO })).body.id;
    assert.equal((await patch("nadia", other, { timeQuestion: true })).status, 200);
    // And it can be unmarked.
    assert.equal((await patch("tess", a, { timeQuestion: false })).status, 200);
    assert.equal((await patch("tess", b, { timeQuestion: true })).status, 200);
  });

  test("a shared section cannot be the time question", async () => {
    fresh();
    const shared = (await make("zach", { label: "Shared", intakeId: null })).body.id;
    const refused = await patch("zach", shared, { timeQuestion: true });
    assert.deepEqual([refused.status, refused.body.error], [400, model.TIME_QUESTION_IS_COURSES]);
  });

  test("an admin edits any intake's sections", async () => {
    fresh();
    assert.equal((await make("zach", { label: "Admin made", intakeId: INTAKE_TWO })).status, 201);
    assert.equal((await patch("zach", INTAKE_SET, { label: "Renamed" })).status, 200);
    assert.equal(world.db.read(setPath(INTAKE_SET)).label, "Renamed");
  });

  test("an admin asking after a course that is not on the term is told so", async () => {
    fresh();
    const refused = await make("zach", { label: "X", intakeId: "no-such-intake" });
    assert.deepEqual([refused.status, refused.body.error], [404, model.NO_INTAKE_HERE]);
  });
});

// ---------------------------------------------------------------------------
// 4. Everybody else is refused
// ---------------------------------------------------------------------------

describe("everybody else is refused, and nothing is written", () => {
  const SHARED_PEOPLE = [
    ["tess", "the lead of an intake on the term", 403],
    ["nadia", "the lead of another intake", 403],
    ["lloyd", "a reviewer", 403],
    ["chas", "committee who is not SU-recognised", 403],
    ["yusuf", "SU-recognised committee named on nothing", 403],
    ["nobody", "a member", 403],
    [null, "somebody signed out", 401],
    ["zach", "an admin in a view-as session", 403, true],
  ];

  test("shared sections: made, changed, deleted", async () => {
    for (const [uid, who, status, viewAs] of SHARED_PEOPLE) {
      fresh();
      const shared = "shared-seed-qs01";
      world.db.seed(setPath(shared), { roundId: TERM, role: "general", scope: { type: "everybody" }, label: "Shared", intro: "", applicantLine: "", questions: [] });
      world.db.seed(termPath, { ...world.db.read(termPath), questionSetIds: [...orderOf(), shared] });
      const before = everything();
      const results = [
        await make(uid, { label: "New", intakeId: null }, { viewAs }),
        await patch(uid, shared, { label: "Changed" }, { viewAs }),
        await patch(uid, shared, { move: "up" }, { viewAs }),
        await remove(uid, shared, { viewAs }),
      ];
      for (const result of results) assert.equal(result.status, status, `${who}: ${JSON.stringify(result.body)}`);
      assert.equal(everything(), before, who);
    }
  });

  test("a course's sections: made, changed, deleted, by everybody who does not lead it", async () => {
    const people = [
      ["nadia", "the lead of another intake", 403],
      ["lloyd", "the intake's reviewer", 403],
      ["chas", "committee who is not SU-recognised", 403],
      ["yusuf", "SU-recognised committee named on nothing", 403],
      ["nobody", "a member", 403],
      [null, "somebody signed out", 401],
      ["tess", "the intake's lead in a view-as session", 403, true],
    ];
    for (const [uid, who, status, viewAs] of people) {
      fresh();
      const before = everything();
      const results = [
        await make(uid, { label: "New", intakeId: INTAKE }, { viewAs }),
        await patch(uid, INTAKE_SET, { label: "Changed" }, { viewAs }),
        await remove(uid, INTAKE_SET, { viewAs }),
      ];
      for (const result of results) assert.equal(result.status, status, `${who}: ${JSON.stringify(result.body)}`);
      assert.equal(everything(), before, who);
    }
  });

  test("the lead is refused on a shared section and on another intake's, with the words that say so", async () => {
    fresh();
    const shared = (await make("zach", { label: "Shared", intakeId: null })).body.id;
    const theirs = (await make("zach", { label: "Theirs", intakeId: INTAKE_TWO })).body.id;
    const before = everything();
    const onShared = await patch("tess", shared, { label: "Mine now" });
    assert.deepEqual([onShared.status, onShared.body.error], [403, model.ONLY_ADMINS_EDIT_SHARED]);
    const onOther = await patch("tess", theirs, { label: "Mine now" });
    assert.deepEqual([onOther.status, onOther.body.error], [403, model.NOT_YOUR_COURSE]);
    const makeOther = await make("tess", { label: "Mine now", intakeId: INTAKE_TWO });
    assert.deepEqual([makeOther.status, makeOther.body.error], [403, model.NOT_YOUR_COURSE]);
    const makeShared = await make("tess", { label: "Mine now", intakeId: null });
    assert.deepEqual([makeShared.status, makeShared.body.error], [403, model.ONLY_ADMINS_EDIT_SHARED]);
    assert.equal(everything(), before);
  });

  test("a lead who has lost their standing is refused at the door, before anything is read", async () => {
    fresh();
    world.db.seed("users/tess", { ...world.db.read("users/tess"), role: "member", suRecognised: false });
    const before = everything();
    const refused = await patch("tess", INTAKE_SET, { label: "Still mine?" });
    assert.ok([403].includes(refused.status), JSON.stringify(refused));
    assert.equal(everything(), before);
  });

  test("the writers ask who may too, whatever a route did before them", async () => {
    fresh();
    const write = await lib("applications", "intakes", "formWrite.ts");
    const before = everything();
    const refused = await write.createFormSet(world.db, CAST.nobody, TERM, { label: "X", intakeId: null });
    assert.deepEqual([refused.ok, refused.status], [false, 403]);
    const shared = await write.createFormSet(world.db, CAST.tess, TERM, { label: "X", intakeId: null });
    assert.deepEqual([shared.ok, shared.status, shared.error], [false, 403, model.ONLY_ADMINS_EDIT_SHARED]);
    assert.equal(everything(), before);
  });

  test("the body is read before any document, for somebody who may edit questions", async () => {
    fresh();
    const before = everything();
    for (const [body, error] of [
      [undefined, "Nothing to save."],
      [{ label: "", intakeId: null }, "The section’s name cannot be empty."],
      [{ label: "X" }, "Say whether the section is shared or a course’s own."],
      [{ label: "X", intakeId: "constructor" }, "That is not a course on this term."],
    ]) {
      const refused = await make("tess", body);
      assert.deepEqual([refused.status, refused.body.error], [400, error]);
      const admin = await make("zach", body);
      assert.deepEqual([admin.status, admin.body.error], [400, error]);
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 5. The locks
// ---------------------------------------------------------------------------

describe("a locked scope refuses every write, and the other scope goes on", () => {
  test("the shared lock refuses make, change, move and delete for an admin, and a course's own sections still edit", async () => {
    fresh();
    const shared = (await make("zach", { label: "Shared", intakeId: null })).body.id;
    world.db.seed(termPath, { ...world.db.read(termPath), sharedLockedAt: new Date("2027-01-12T10:00:00Z") });
    const before = everything();
    for (const result of [
      await make("zach", { label: "More", intakeId: null }),
      await patch("zach", shared, { label: "Changed" }),
      await patch("zach", shared, { move: "down" }),
      await patch("zach", shared, { questions: [q("New")] }),
      await remove("zach", shared),
    ]) {
      assert.deepEqual([result.status, result.body.error], [409, model.SHARED_LOCKED]);
    }
    assert.equal(everything(), before);
    // The course's own sections are not locked by it.
    assert.equal((await patch("tess", INTAKE_SET, { label: "Still open" })).status, 200);
    assert.equal((await make("tess", { label: "More", intakeId: INTAKE })).status, 201);
  });

  test("the intake's lock refuses its lead and an admin, and the shared sections still edit", async () => {
    fresh();
    const settings = `intakeSettings/${TERM}__${INTAKE}`;
    const existing = world.db.read(settings) ?? { termId: TERM, intakeId: INTAKE };
    world.db.seed(settings, { ...existing, questionsLockedAt: new Date("2027-01-12T10:00:00Z") });
    const before = everything();
    for (const uid of ["tess", "zach"]) {
      for (const result of [
        await make(uid, { label: "More", intakeId: INTAKE }),
        await patch(uid, INTAKE_SET, { label: "Changed" }),
        await patch(uid, INTAKE_SET, { timeQuestion: true }),
        await remove(uid, INTAKE_SET),
      ]) {
        assert.deepEqual([result.status, result.body.error], [409, model.INTAKE_LOCKED], uid);
      }
    }
    assert.equal(everything(), before);
    assert.equal((await make("zach", { label: "Shared", intakeId: null })).status, 201);
    // Another course's sections are not locked by it.
    assert.equal((await make("nadia", { label: "Hers", intakeId: INTAKE_TWO })).status, 201);
  });

  test("a lock field holding anything at all counts as locked", async () => {
    fresh();
    world.db.seed(termPath, { ...world.db.read(termPath), sharedLockedAt: "yesterday" });
    const refused = await make("zach", { label: "More", intakeId: null });
    assert.equal(refused.status, 409);
  });

  test("the lock is the combined form's own rule: once sent, every write to a section is refused", async () => {
    const lock = await lib("applications", "editor", "lock.ts");
    assert.equal(lock.questionsLocked({ draft: 2 }), false);
    assert.equal(lock.questionsLocked({ draft: 2, submitted: 1 }), true);
    assert.match(model.INTAKE_LOCKED, /locked\.$/);
    assert.match(model.SHARED_LOCKED, /locked\.$/);
  });
});

// ---------------------------------------------------------------------------
// 6. A term that takes no writes
// ---------------------------------------------------------------------------

describe("a term being deleted or archived, and a combined form, take no writes", () => {
  for (const [why, over, sentence] of [
    ["being deleted", { destroying: true }, writable.TERM_BEING_DESTROYED],
    ["archived", { archived: true }, writable.TERM_ARCHIVED],
  ]) {
    test(`a term ${why}`, async () => {
      fresh();
      world.db.seed(termPath, { ...world.db.read(termPath), ...over });
      const before = everything();
      for (const uid of ["zach", "tess"]) {
        const results = [
          await make(uid, { label: "More", intakeId: INTAKE }),
          await patch(uid, INTAKE_SET, { label: "Changed" }),
          await remove(uid, INTAKE_SET),
        ];
        for (const result of results) assert.deepEqual([result.status, result.body.error], [409, sentence]);
      }
      assert.equal(everything(), before);
    });
  }

  test("Autumn's combined form is refused and never written to, on every route", async () => {
    fresh();
    const before = everything();
    const body = { label: "New", intakeId: null };
    const round = ROUND;
    const r = await call("zach", setsRoute.POST, { roundId: round }, { body });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    const set = world.db.paths().find((path) => path.startsWith(`admissionRounds/${round}/questionSets/`))?.split("/")[3];
    if (set) {
      assert.equal((await call("zach", setRoute.PATCH, { roundId: round, setId: set }, { body: { label: "X" } })).status, 409);
      assert.equal((await call("zach", setRoute.DELETE, { roundId: round, setId: set })).status, 409);
    }
    assert.equal(everything(), before);
  });

  test("the combined form's own set routes go on refusing a per-course term", async () => {
    fresh();
    const before = everything();
    const listed = await call("zach", oldSetsRoute.GET, { roundId: TERM });
    const added = await call("zach", oldSetsRoute.POST, { roundId: TERM }, { body: { label: "X", scope: { type: "everybody" } } });
    assert.deepEqual([listed.status, added.status], [404, 404]);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 7. Limits
// ---------------------------------------------------------------------------

describe("limits are held on the server", () => {
  const withQuestion = async (over) => {
    fresh();
    const id = (await make("zach", { label: "Limits", intakeId: null })).body.id;
    return patch("zach", id, { questions: [q("Fine", over)] });
  };

  test("a question's text may be 600 characters and not 601; the combined form's stays 300", async () => {
    fresh();
    const id = (await make("zach", { label: "Limits", intakeId: null })).body.id;
    assert.equal((await patch("zach", id, { questions: [q("x".repeat(600))] })).status, 200);
    const over = await patch("zach", id, { questions: [q("x".repeat(601))] });
    assert.deepEqual([over.status, over.body.error], [400, "Question 1’s text is 1 character over its limit of 600."]);
    assert.equal(combinedModel.APPLICATION_LIMITS.questionText, 300);
    assert.equal(combined.normaliseQuestion({ id: "a", text: "y".repeat(500), type: "long" }).text.length, 300);
    // And the combined form's reader still reads a link as a long answer, never as one.
    assert.equal(combined.normaliseQuestion({ id: "a", text: "t", type: "link" }).type, "long");
  });

  test("help, options, words and counts", async () => {
    assert.equal((await withQuestion({ help: "h".repeat(301) })).status, 400);
    assert.equal((await withQuestion({ type: "choice", options: ["only one"], minWords: null, maxWords: null })).status, 400);
    assert.equal((await withQuestion({ type: "choice", options: ["a", "a"], minWords: null, maxWords: null })).status, 400);
    assert.equal((await withQuestion({ type: "multi", options: Array.from({ length: 13 }, (_, i) => `o${i}`), minWords: null, maxWords: null })).status, 400);
    assert.equal((await withQuestion({ type: "choice", options: ["a", "b"], minWords: null, maxWords: null })).status, 200);
    assert.equal((await withQuestion({ minWords: 300, maxWords: 200 })).status, 400);
    assert.equal((await withQuestion({ maxWords: 1001 })).status, 400);
    assert.equal((await withQuestion({ minWords: -1 })).status, 400);
    assert.equal((await withQuestion({ minWords: 2.5 })).status, 400);
    assert.equal((await withQuestion({ type: "nonsense" })).status, 400);
    assert.equal((await withQuestion({ minWords: 10, maxWords: 10 })).status, 200);
    fresh();
    const id = (await make("zach", { label: "Many", intakeId: null })).body.id;
    const many = Array.from({ length: 13 }, (_, i) => q(`Q${i}`));
    assert.equal((await patch("zach", id, { questions: many })).status, 400);
    assert.equal((await patch("zach", id, { questions: many.slice(0, 12) })).status, 200);
    assert.equal((await patch("zach", id, { label: "l".repeat(61) })).status, 400);
    assert.equal((await patch("zach", id, { intro: "i".repeat(301) })).status, 400);
    assert.equal((await patch("zach", id, { scope: { type: "everybody" } })).status, 400);
    assert.equal((await patch("zach", id, {})).status, 400);
  });

  test("at most 8 shared sections on a term and 6 for one intake, in one sentence each", async () => {
    fresh();
    for (let i = 0; i < 8; i += 1) assert.equal((await make("zach", { label: `Shared ${i}`, intakeId: null })).status, 201);
    const full = await make("zach", { label: "Ninth", intakeId: null });
    assert.deepEqual([full.status, full.body.error], [409, model.sharedFull()]);
    // INTAKE_SET already holds one of the intake's six.
    for (let i = 0; i < 5; i += 1) assert.equal((await make("tess", { label: `Own ${i}`, intakeId: INTAKE })).status, 201);
    const own = await make("tess", { label: "Seventh", intakeId: INTAKE });
    assert.deepEqual([own.status, own.body.error], [409, model.intakeFull()]);
    // Another course's six are its own.
    assert.equal((await make("nadia", { label: "Hers", intakeId: INTAKE_TWO })).status, 201);
  });

  test("the term's stored order is never longer than its cap", async () => {
    fresh();
    const full = Array.from({ length: 56 }, (_, i) => `padding-${i}`);
    world.db.seed(termPath, { ...world.db.read(termPath), questionSetIds: full });
    const refused = await make("zach", { label: "One too many", intakeId: null });
    assert.deepEqual([refused.status, refused.body.error], [409, model.termOrderFull()]);
  });

  test("a stored question reads back within the same limits", () => {
    const read = normalise.normaliseFormQuestion({ id: "a", text: "t".repeat(900), type: "link", minWords: 5, scored: true });
    assert.equal(read.text.length, 600);
    assert.deepEqual([read.type, read.minWords, read.scored], ["link", null, false]);
    assert.equal(parse.parsePreview({ text: "t".repeat(601) }).ok, false);
  });
});

// ---------------------------------------------------------------------------
// 8. The preview
// ---------------------------------------------------------------------------

describe("a question's preview is drawn from segments the server made", () => {
  test("$\\lambda$ and $10^7$ come back as maths segments for a decider", async () => {
    fresh();
    for (const uid of ["zach", "tess", "nadia"]) {
      const made1 = await preview(uid, { text: "Take $\\lambda$ to $10^7$ tokens." });
      assert.equal(made1.status, 200, `${uid}: ${JSON.stringify(made1.body)}`);
      assert.deepEqual(made1.body.segments.map((s) => s.kind), ["text", "maths", "text", "maths", "text"]);
      assert.deepEqual(made1.body.segments.filter((s) => s.kind === "maths").map((s) => s.source), ["\\lambda", "10^7"]);
      assert.match(made1.body.segments[1].html, /<math/);
    }
  });

  test("it is refused for everybody who is not a decider on a term, and writes nothing", async () => {
    fresh();
    const before = everything();
    for (const [uid, status, viewAs] of [["lloyd", 403], ["chas", 403], ["yusuf", 403], ["nobody", 403], [null, 401], ["zach", 403, true]]) {
      const refused = await preview(uid, { text: "$x$" }, { viewAs });
      assert.equal(refused.status, status, String(uid));
    }
    assert.equal(everything(), before);
    // A term that is not there, and a combined form, answer nobody.
    assert.equal((await call("zach", previewRoute.POST, { roundId: "no-such-term" }, { body: { text: "x" } })).status, 403);
    assert.equal((await preview("zach", {})).status, 400);
    assert.equal((await preview("zach", { text: "t".repeat(601) })).status, 400);
  });
});

// ---------------------------------------------------------------------------
// 9. A copy keeps the new fields
// ---------------------------------------------------------------------------

describe("adding a course to a term, starting from its last intake's questions", () => {
  test("a copy of a course's sections keeps every field of every question and the time-question mark", async () => {
    fresh();
    const id = (await make("zach", { label: "Technical questions", intakeId: INTAKE })).body.id;
    await patch("zach", id, { timeQuestion: true, intro: "See https://example.org/read.", questions: [...ONE_OF_EACH, q("Swarms at $10^7$", { scored: true })] });
    const summer = await call("zach", termsRoute.POST, {}, { body: { label: "Summer 2027", startsOn: "2027-04-26", endsOn: "2027-06-25" } });
    assert.equal(summer.status, 201);
    const added = await call("zach", coursesRoute.POST, { roundId: summer.body.id }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.deepEqual(added.body.copiedFrom, { termId: TERM, intakeId: INTAKE });
    const termDoc = world.db.read(`admissionRounds/${summer.body.id}`);
    const copies = termDoc.questionSetIds.map((setId) => world.db.read(`admissionRounds/${summer.body.id}/questionSets/${setId}`));
    const copy = copies.find((set) => set.label === "Technical questions");
    const source = world.db.read(setPath(id));
    assert.deepEqual(copy.questions, source.questions);
    assert.equal(copy.timeQuestion, true);
    assert.equal(copy.applicantLine, source.applicantLine);
    assert.deepEqual(copy.scope, { type: "programme", programmeId: added.body.intakeId });
    assert.deepEqual(copy.questions.map((x) => x.type), ["short", "long", "choice", "multi", "link", "long"]);
    // Read back by the builder's reader, the copy is a section of the new intake with its range.
    const read = normalise.normaliseFormSet("c", summer.body.id, copy);
    assert.deepEqual([read.scope, read.timeQuestion, read.questions[1].minWords], [{ kind: "intake", intakeId: added.body.intakeId }, true, 250]);
  });
});

// ---------------------------------------------------------------------------
// 10. The combined form is untouched
// ---------------------------------------------------------------------------

describe("the combined form reads exactly as before", () => {
  test("its question reader cuts at 300, reads an unknown type as a long answer, and ignores the new fields", () => {
    const read = combined.normaliseQuestionSet("s", {
      scope: { type: "everybody" },
      label: "L",
      timeQuestion: true,
      questions: [{ id: "a", text: "t".repeat(400), type: "grid", minWords: 3, wordLimit: 40 }],
    });
    assert.equal(read.questions[0].text.length, 300);
    assert.equal(read.questions[0].type, "long");
    assert.equal(read.questions[0].wordLimit, 40);
    assert.equal("minWords" in read.questions[0], false);
    assert.equal("timeQuestion" in read, false);
  });
});

// ---------------------------------------------------------------------------
// 11. What the two screens read
// ---------------------------------------------------------------------------

describe("what the screens are drawn from", () => {
  test("the term's page is an admin's alone", async () => {
    fresh();
    for (const uid of ["tess", "nadia", "lloyd", "chas", "yusuf", "nobody"]) {
      assert.equal(await load.loadFormScreen(world.db, CAST[uid], TERM, null), null, uid);
    }
    const screen = await load.loadFormScreen(world.db, CAST.zach, TERM, null);
    assert.deepEqual([screen.canEditShared, screen.intakeId, screen.own], [true, null, []]);
  });

  test("an intake's tab is its lead's and an admin's, and shows the shared sections first, read-only", async () => {
    fresh();
    const shared = (await make("zach", { label: "Your background", intakeId: null })).body.id;
    for (const uid of ["lloyd", "nadia", "chas", "yusuf", "nobody"]) {
      assert.equal(await load.loadFormScreen(world.db, CAST[uid], TERM, INTAKE), null, uid);
    }
    for (const uid of ["tess", "zach"]) {
      const screen = await load.loadFormScreen(world.db, CAST[uid], TERM, INTAKE);
      assert.deepEqual(screen.shared.map((section) => section.id), [shared], uid);
      assert.deepEqual(screen.own.map((section) => section.id), [INTAKE_SET], uid);
      assert.deepEqual([screen.canEditOwn, screen.canEditShared], [true, uid === "zach"], uid);
    }
    // Another intake, a combined form and an intake that is not there are no screen.
    assert.equal(await load.loadFormScreen(world.db, CAST.tess, TERM, INTAKE_TWO), null);
    assert.equal(await load.loadFormScreen(world.db, CAST.zach, ROUND, INTAKE), null);
    assert.equal(await load.loadFormScreen(world.db, CAST.zach, TERM, "no-such-intake"), null);
  });

  test("the screen says when a scope is locked and when the grid is already placed", async () => {
    fresh();
    const a = (await make("zach", { label: "Time", intakeId: null })).body.id;
    await patch("zach", a, { questions: [q("When?", { type: "grid", minWords: null, maxWords: null })] });
    world.db.seed(termPath, { ...world.db.read(termPath), sharedLockedAt: new Date("2027-01-12T10:00:00Z") });
    const screen = await load.loadFormScreen(world.db, CAST.tess, TERM, INTAKE);
    assert.deepEqual([screen.sharedLockWhy, screen.intakeLockWhy, screen.hasGrid], [model.SHARED_LOCKED, null, true]);
  });
});

// ---------------------------------------------------------------------------
// 12. Round one's findings
// ---------------------------------------------------------------------------

describe("the grid belongs in a shared section", () => {
  const grid = q("When are you free?", { type: "grid", minWords: null, maxWords: null });

  test("a course's section never holds it, for an admin or a lead, and nothing is written", async () => {
    fresh();
    const before = everything();
    for (const uid of ["zach", "tess"]) {
      const refused = await patch(uid, INTAKE_SET, { questions: [grid] });
      assert.deepEqual([refused.status, refused.body.error], [400, model.GRID_BELONGS_IN_SHARED], uid);
    }
    assert.equal(everything(), before);
    // A shared section still takes it.
    const shared = (await make("zach", { label: "Time", intakeId: null })).body.id;
    assert.equal((await patch("zach", shared, { questions: [grid] })).status, 200);
  });

  test("a copy never brings a second grid: a stored older course section that holds one is copied without it", async () => {
    fresh();
    const shared = (await make("zach", { label: "Time", intakeId: null })).body.id;
    await patch("zach", shared, { questions: [grid] });
    world.db.seed(setPath(INTAKE_SET), {
      ...world.db.read(setPath(INTAKE_SET)),
      questions: [{ ...grid, id: "old-grid", options: [], scored: false, required: true, help: "" }, ...world.db.read(setPath(INTAKE_SET)).questions],
    });
    const summer = await call("zach", termsRoute.POST, {}, { body: { label: "Summer 2027", startsOn: "2027-04-26", endsOn: "2027-06-25" } });
    const added = await call("zach", coursesRoute.POST, { roundId: summer.body.id }, { body: { courseId: COURSE.agi, startFromLastIntake: true } });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    const termDoc = world.db.read(`admissionRounds/${summer.body.id}`);
    const copy = world.db.read(`admissionRounds/${summer.body.id}/questionSets/${termDoc.questionSetIds[0]}`);
    assert.deepEqual(copy.questions.map((x) => x.id), ["scenario", "policy"]);
  });
});

describe("a copy keeps only what is read", () => {
  test("a stray key and text over a limit do not travel", () => {
    const copy = normalise.copyOfFormSetData("t", {
      scope: { type: "programme", programmeId: "a-course" },
      label: "L",
      applicantLine: "i",
      secret: "x",
      questions: [{ id: "q1", text: "t".repeat(700), type: "long", stray: "x", __proto__: { z: 1 }, minWords: 5, maxWords: 9, options: ["no"], required: true }],
    }, "new-intake");
    assert.equal(copy.secret, undefined);
    assert.deepEqual(Object.keys(copy.questions[0]).sort(), ["help", "id", "maxWords", "minWords", "options", "required", "scored", "text", "type"]);
    assert.equal(copy.questions[0].text.length, 600);
    assert.deepEqual(copy.questions[0].options, []);
  });
});

describe("somebody with no role is told one thing", () => {
  const SAME = [403, model.NOT_YOUR_COURSE];

  test("whatever the term or the section is, SU-recognised committee named on nothing get the one sentence", async () => {
    fresh();
    world.db.seed("admissionRounds/archived-term__t3rm0009", { ...world.db.read(termPath), archived: true });
    const before = everything();
    const cases = [
      ["a term that is not there", "no-such-term", INTAKE_SET],
      ["Autumn's combined form", ROUND, "whatever"],
      ["a term that is archived", "archived-term__t3rm0009", INTAKE_SET],
      ["a section that is not there", TERM, "no-such-section"],
      ["a real section", TERM, INTAKE_SET],
    ];
    for (const [why, roundId, setId] of cases) {
      for (const [verb, result] of [
        ["make", await call("yusuf", setsRoute.POST, { roundId }, { body: { label: "X", intakeId: INTAKE } })],
        ["change", await call("yusuf", setRoute.PATCH, { roundId, setId }, { body: { label: "X" } })],
        ["delete", await call("yusuf", setRoute.DELETE, { roundId, setId })],
      ]) {
        assert.deepEqual([result.status, result.body.error], SAME, `${verb}: ${why}`);
      }
    }
    assert.equal(everything(), before);
  });

  test("an admin is told what each of those is", async () => {
    fresh();
    world.db.seed("admissionRounds/archived-term__t3rm0009", { ...world.db.read(termPath), archived: true });
    assert.equal((await call("zach", setRoute.PATCH, { roundId: "no-such-term", setId: INTAKE_SET }, { body: { label: "X" } })).status, 404);
    assert.equal((await call("zach", setRoute.PATCH, { roundId: ROUND, setId: INTAKE_SET }, { body: { label: "X" } })).status, 409);
    assert.equal((await call("zach", setRoute.PATCH, { roundId: "archived-term__t3rm0009", setId: INTAKE_SET }, { body: { label: "X" } })).status, 409);
    assert.equal((await patch("zach", "no-such-section", { label: "X" })).status, 404);
  });

  test("a lead of one intake is told the same about a term they lead nothing on", async () => {
    fresh();
    const other = "other-term__t3rm0002";
    world.db.seed(`admissionRounds/${other}`, { ...world.db.read(termPath), programmes: { ...world.db.read(termPath).programmes, [INTAKE]: { ...world.db.read(termPath).programmes[INTAKE], leadUid: "nadia" } }, questionSetIds: [] });
    const before = everything();
    const refused = await call("tess", setsRoute.POST, { roundId: other }, { body: { label: "X", intakeId: INTAKE } });
    assert.deepEqual([refused.status, refused.body.error], SAME);
    assert.equal(everything(), before);
  });

  test("the preview is refused for the lead of an intake on ANOTHER term", async () => {
    fresh();
    const other = "other-term__t3rm0002";
    world.db.seed(`admissionRounds/${other}`, { ...world.db.read(termPath), programmes: { ...world.db.read(termPath).programmes, [INTAKE]: { ...world.db.read(termPath).programmes[INTAKE], leadUid: "nadia" } } });
    assert.equal((await call("tess", previewRoute.POST, { roundId: other }, { body: { text: "$x$" } })).status, 403);
    assert.equal((await call("nadia", previewRoute.POST, { roundId: other }, { body: { text: "$x$" } })).status, 200);
  });

  test("a lead replaced after the request began is refused inside the transaction", async () => {
    fresh();
    // tess still passes the door (SU-recognised committee), but the intake names somebody else now.
    const stored = world.db.read(termPath);
    world.db.seed(termPath, { ...stored, programmes: { ...stored.programmes, [INTAKE]: { ...stored.programmes[INTAKE], leadUid: "nadia" } } });
    const before = everything();
    const refused = await patch("tess", INTAKE_SET, { label: "Still mine?" });
    assert.deepEqual([refused.status, refused.body.error], SAME);
    assert.equal(everything(), before);
  });
});

describe("a lock that cannot be read is a lock", () => {
  const UNREADABLE = [409, model.INTAKE_SETTINGS_UNREADABLE];

  test("an intake's side document that is missing, lacks the field, or holds something that is not a time", async () => {
    for (const [why, seed] of [
      ["no document", null],
      ["no field", { termId: TERM, intakeId: INTAKE }],
      ["a string", { termId: TERM, intakeId: INTAKE, questionsLockedAt: "never" }],
      ["a number", { termId: TERM, intakeId: INTAKE, questionsLockedAt: 0 }],
      ["false", { termId: TERM, intakeId: INTAKE, questionsLockedAt: false }],
      ["an object that is not a time", { termId: TERM, intakeId: INTAKE, questionsLockedAt: { seconds: 1 } }],
    ]) {
      fresh({ over: { [settingsPath(INTAKE)]: seed ?? undefined } });
      if (seed === null) {
        await world.db.collection("intakeSettings").doc(`${TERM}__${INTAKE}`).delete();
        assert.equal(world.db.read(settingsPath(INTAKE)), undefined, "the side document is gone");
      }
      const before = everything();
      for (const uid of ["tess", "zach"]) {
        const results = [
          await make(uid, { label: "More", intakeId: INTAKE }),
          await patch(uid, INTAKE_SET, { label: "Changed" }),
          await remove(uid, INTAKE_SET),
        ];
        for (const result of results) assert.deepEqual([result.status, result.body.error], UNREADABLE, `${why}: ${uid}`);
      }
      assert.equal(everything(), before, why);
    }
  });

  test("the term's shared lock that lacks the field or holds something that is not a time refuses the shared sections only", async () => {
    for (const [why, value] of [["missing", undefined], ["a string", "never"], ["a number", 0]]) {
      fresh();
      const stored = { ...world.db.read(termPath) };
      if (value === undefined) delete stored.sharedLockedAt;
      else stored.sharedLockedAt = value;
      world.db.seed(termPath, stored);
      const refused = await make("zach", { label: "More", intakeId: null });
      assert.deepEqual([refused.status, refused.body.error], [409, model.TERM_SETTINGS_UNREADABLE], why);
      assert.equal((await make("tess", { label: "Own", intakeId: INTAKE })).status, 201, why);
    }
  });

  test("present and null is open, and a time is locked", async () => {
    fresh();
    assert.equal((await make("tess", { label: "Own", intakeId: INTAKE })).status, 201);
    world.db.seed(settingsPath(INTAKE), { ...openSettings(INTAKE), questionsLockedAt: new Date("2027-01-12T10:00:00Z") });
    assert.deepEqual((await make("tess", { label: "More", intakeId: INTAKE })).body.error, model.INTAKE_LOCKED);
    assert.equal(normalise.lockStateOf({ f: null }, "f"), "open");
    assert.equal(normalise.lockStateOf({ f: new Date() }, "f"), "locked");
    assert.equal(normalise.lockStateOf({ f: { toDate: () => new Date() } }, "f"), "locked");
    for (const bad of [undefined, null, "x", [], 3]) assert.equal(normalise.lockStateOf(bad, "f"), "unreadable");
  });

  test("the intake lock refuses a move and a whole list of questions too", async () => {
    fresh();
    const a = (await make("tess", { label: "A", intakeId: INTAKE })).body.id;
    world.db.seed(settingsPath(INTAKE), { ...openSettings(INTAKE), questionsLockedAt: new Date("2027-01-12T10:00:00Z") });
    const before = everything();
    for (const uid of ["tess", "zach"]) {
      for (const change of [{ move: "up" }, { move: "down" }, { questions: [q("New")] }]) {
        const refused = await patch(uid, a, change);
        assert.deepEqual([refused.status, refused.body.error], [409, model.INTAKE_LOCKED], `${uid} ${JSON.stringify(change)}`);
      }
    }
    assert.equal(everything(), before);
  });
});
