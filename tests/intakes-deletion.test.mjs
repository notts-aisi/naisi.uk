/**
 * DELETING A PER-COURSE TERM, AND AN ACCOUNT THAT APPLIED TO ONE, executed.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * A term whose courses each take their own applications keeps its intakes'
 * documents in collections of their own (`src/lib/applications/intakes/
 * collections.ts`). Two things delete them:
 *
 *  1. THE ROUND DESTROY (`src/lib/admissions/destroy.ts`). Destroying the
 *     term leaves no document of the term's behind: its intakes' side
 *     documents, applications, decisions, reviews, stage emails and the
 *     rankings of its courses, the decision at each application's id in the
 *     same batch as the application. EVERY OTHER DOCUMENT planted beside it
 *     is exactly as it was afterwards: each person's saved answers and week,
 *     a course's testimonials, the intakes' runs, another per-course term
 *     whole, Autumn's combined form with its applications, access-requirements
 *     rows, decisions, reviews and assessments, and an older round with its
 *     applications. A term is held by its intakes, since its own status stays
 *     "draft": an intake taking applications, or any application that has
 *     been sent, refuses the destroy before anything is written.
 *  2. THE ACCOUNT CASCADE (`src/lib/firestore/accountDeletion.ts`). Deleting
 *     an account leaves none of that person's, on either kind of term: their
 *     applications with the decision at each id in the same batch, the
 *     reviews about them and the ones they wrote (deleted, as a combined
 *     form's are), their saved answers, rankings and week. Their name comes
 *     off the intake they lead, the intake they review and both review
 *     batches that name them (as a reader in one, an applicant in the other).
 *     EVERY OTHER DOCUMENT is compared with what was planted, so a cascade
 *     that also took a round, a run, a user or a stage email fails.
 *
 * Real: both cascades, the member-record sync, the audit rows and every
 * normaliser. Faked: `server-only`, the Admin SDK's sentinels and handle
 * (`tests/lib/cascadeStore.mjs`, which records each committed batch), and the
 * Auth handle. Nothing here can reach a Firestore project, and neither
 * cascade sends anything.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CASCADE_FIRESTORE_STUB, CASCADE_STAMP, makeCascadeDb } from "./lib/cascadeStore.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { COURSE, INTAKE, INTAKE_SET, INTAKE_TWO, RUN, RUN_TWO, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["firebase-admin/firestore", CASCADE_FIRESTORE_STUB],
    [
      "next/server",
      "export class NextResponse {\n" +
        "  constructor(body, init) { this.body = body; this.status = (init && init.status) || 200; }\n" +
        "  static json(body, init) { return new NextResponse(body, init); }\n" +
        "}",
    ],
    ["@/lib/firebase/admin", "export function getAdminDb() { throw new Error('not used here'); }\nexport function getAdminStorage() { return null; }"],
    ["@/lib/firebase/session", "export async function getCurrentUser() { return null; }"],
    ["@/lib/firebase/impersonation", "export async function assertNotImpersonating() { return null; }"],
  ]),
});

const destroy = await loadTs(join("lib", "admissions", "destroy.ts"));
const { deleteAccountCascade, batchesWithout } = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const { normalizeAdmissionRound } = await loadTs(join("lib", "firestore", "admissionRounds.ts"));

const ACTOR = { actorUid: "zach", actorName: "Zach Levin" };
const auth = { async deleteUser() {}, async revokeRefreshTokens() {} };
const AT = new Date("2027-01-12T12:00:00Z");
const OTHER_TERM = "summer-2027__s0mmer01";
const OTHER_INTAKE = "agi-strategy-su27";
const COURSE_TWO = "alignment-research__c0urse04";
/** Autumn's combined form, and a round of the older kind. */
const FORM = "autumn-2026__f0rm0001";
const OLDER = "older-intake__r0und001";

const application = (termId, intakeId, uid, more = {}) => ({ termId, intakeId, uid, stage: "started", sentAt: null, ...more });

/**
 * Spring 2027 with its two intakes neither taking applications, two unsent
 * applications and everything about them; beside it what is not the term's,
 * Summer 2027 whole, Autumn's combined form with everything a form keeps, and
 * an older round. Amara applied to Spring, Summer and Autumn; she leads
 * Spring's second intake and reviews Summer's, reads in Summer's batch and is
 * read in Spring's.
 */
function world({ intake = {}, intakeTwo = {}, over = {} } = {}) {
  return {
    [`admissionRounds/${TERM}`]: termDoc({
      reviewerUids: ["tess", "lloyd", "amara"],
      programmes: {
        [INTAKE]: intakeEntry({ applications: "closed", ...intake }),
        [INTAKE_TWO]: intakeEntry({
          name: "Alignment Research",
          shortName: "Alignment Research",
          leadUid: "amara",
          reviewerUids: [],
          runId: RUN_TWO,
          courseId: COURSE_TWO,
          applications: "draft",
          ...intakeTwo,
        }),
      },
    }),
    [`admissionRounds/${TERM}/questionSets/${INTAKE_SET}`]: {
      roundId: TERM,
      role: "stream",
      scope: { type: "programme", programmeId: INTAKE },
      label: "AGI Strategy",
      questions: [],
    },
    [`intakeSettings/${TERM}__${INTAKE}`]: {
      termId: TERM,
      intakeId: INTAKE,
      reviewMode: "batches",
      batches: [{ id: "first", label: "First batch", reviewerUids: ["lloyd"], applicantUids: ["amara", "dev"] }],
    },
    // Says nothing about which term it is of: found at the address its intake gives it.
    [`intakeSettings/${TERM}__${INTAKE_TWO}`]: { reviewMode: "everyone", batches: [] },
    [`intakeApplications/${TERM}__${INTAKE}__amara`]: application(TERM, INTAKE, "amara"),
    [`intakeApplications/${TERM}__${INTAKE_TWO}__dev`]: application(TERM, INTAKE_TWO, "dev"),
    [`intakeDecisions/${TERM}__${INTAKE}__amara`]: { termId: TERM, intakeId: INTAKE, uid: "amara", outcome: "accept", reversals: [{ byUid: "zach", reason: "a reason", message: "zq-kept-reversal-message" }] },
    // Names no term: taken at its application's id, in the application's batch.
    [`intakeDecisions/${TERM}__${INTAKE_TWO}__dev`]: { uid: "dev", outcome: "not-this-time" },
    [`intakeReviews/${TERM}__${INTAKE}__amara__lloyd`]: {
      termId: TERM,
      intakeId: INTAKE,
      applicantUid: "amara",
      reviewerUid: "lloyd",
      lean: "accept",
      note: "Clear about why.",
    },
    // Amara reviews Dev's application on the second intake.
    [`intakeReviews/${TERM}__${INTAKE_TWO}__dev__amara`]: {
      termId: TERM,
      intakeId: INTAKE_TWO,
      applicantUid: "dev",
      reviewerUid: "amara",
      lean: "interview",
    },
    "intakeStageEmails/stage1": { termId: TERM, intakeId: INTAKE, subject: "Thank you for applying" },
    [`termRankings/${TERM}__amara`]: { termId: TERM, uid: "amara", order: [INTAKE, INTAKE_TWO] },
    [`termRankings/${TERM}__dev`]: { termId: TERM, uid: "dev", order: [INTAKE_TWO] },
    // What is a person's or a course's, not the term's.
    "savedAnswers/amara": { uid: "amara", answers: { year: "Second year" } },
    "savedAnswers/dev": { uid: "dev", answers: { year: "First year" } },
    // Each with a main campus and where else they can get to, kept with the week: they go with the record, and
    // only the person's.
    // Amara's and Dev's each carry "Yes, this is right" on the usual week, which goes with the record too.
    "availability/amara": {
      uid: "amara",
      usualWeek: { mon: ["18:00"] },
      mainCampus: "sutton-bonington",
      weekdayCampuses: ["university-park"],
      weekendCampuses: [],
      usualConfirmedAt: "2027-01-20T09:30:00.000Z",
      usualConfirmedReading: "zq-amara-reading",
    },
    "availability/dev": {
      uid: "dev",
      usualWeek: { tue: ["18:00"] },
      mainCampus: "jubilee",
      weekdayCampuses: ["university-park"],
      weekendCampuses: ["jubilee"],
      usualConfirmedAt: "2027-01-21T09:30:00.000Z",
      usualConfirmedReading: "zq-dev-reading",
    },
    "courseTestimonials/t1": { courseId: COURSE.agi, quote: "The reading groups were the best part of my week." },
    // The intakes' runs.
    [`courseRuns/${RUN.agiSpring}`]: { courseId: COURSE.agi, label: "Spring 2027", status: "draft" },
    [`courseRuns/${RUN_TWO}`]: { courseId: COURSE_TWO, label: "Spring 2027", status: "draft" },
    // Summer 2027, whole. Amara reviews its intake.
    [`admissionRounds/${OTHER_TERM}`]: termDoc({
      label: "Summer 2027",
      reviewerUids: ["tess", "lloyd", "amara"],
      programmeIds: [OTHER_INTAKE],
      programmes: { [OTHER_INTAKE]: intakeEntry({ applications: "open", runId: null, reviewerUids: ["lloyd", "amara"] }) },
      questionSetIds: [],
    }),
    [`intakeSettings/${OTHER_TERM}__${OTHER_INTAKE}`]: {
      termId: OTHER_TERM,
      intakeId: OTHER_INTAKE,
      reviewMode: "batches",
      batches: [{ id: "only", label: "Only", reviewerUids: ["lloyd", "amara"], applicantUids: ["dev"] }],
    },
    [`intakeApplications/${OTHER_TERM}__${OTHER_INTAKE}__amara`]: application(OTHER_TERM, OTHER_INTAKE, "amara", { stage: "sent", sentAt: AT }),
    [`intakeApplications/${OTHER_TERM}__${OTHER_INTAKE}__dev`]: application(OTHER_TERM, OTHER_INTAKE, "dev", { stage: "sent", sentAt: AT }),
    [`intakeDecisions/${OTHER_TERM}__${OTHER_INTAKE}__dev`]: { termId: OTHER_TERM, intakeId: OTHER_INTAKE, uid: "dev", outcome: "accept" },
    [`intakeReviews/${OTHER_TERM}__${OTHER_INTAKE}__dev__lloyd`]: {
      termId: OTHER_TERM,
      intakeId: OTHER_INTAKE,
      applicantUid: "dev",
      reviewerUid: "lloyd",
    },
    "intakeStageEmails/stage2": { termId: OTHER_TERM, intakeId: OTHER_INTAKE },
    [`termRankings/${OTHER_TERM}__amara`]: { termId: OTHER_TERM, uid: "amara", order: [OTHER_INTAKE] },
    // Autumn's combined form, with everything a form keeps beside it.
    [`admissionRounds/${FORM}`]: {
      kind: "enrolment",
      label: "Autumn 2026",
      status: "settled",
      formVersion: 2,
      reviewerUids: ["tess", "lloyd"],
      finalDeciderUid: null,
      programmeIds: ["agi"],
      programmes: { agi: { kind: "fellowship", name: "AGI Strategy", leadUid: "tess", reviewerUids: ["lloyd"] } },
      questionSetIds: ["qs1"],
    },
    [`admissionRounds/${FORM}/questionSets/qs1`]: { roundId: FORM, label: "Why this", questions: [] },
    [`admissionApplications/${FORM}__amara`]: { roundId: FORM, uid: "amara", formVersion: 2, status: "accepted" },
    [`admissionApplications/${FORM}__dev`]: { roundId: FORM, uid: "dev", formVersion: 2, status: "submitted" },
    [`admissionApplicationPrivate/${FORM}__amara`]: { accessRequirements: "A step-free room." },
    [`admissionApplicationPrivate/${FORM}__dev`]: { accessRequirements: "Captions on videos." },
    [`admissionDecisions/${FORM}__amara`]: { roundId: FORM, uid: "amara", programmes: { agi: { decision: "accept" } } },
    [`admissionDecisions/${FORM}__dev`]: { roundId: FORM, uid: "dev", programmes: { agi: { decision: "pool" } } },
    [`admissionReviews/${FORM}__amara__lloyd`]: { roundId: FORM, applicantUid: "amara", reviewerUid: "lloyd", notes: "Strong." },
    [`admissionReviews/${FORM}__dev__lloyd`]: { roundId: FORM, applicantUid: "dev", reviewerUid: "lloyd", notes: "Promising." },
    [`admissionAssessments/${FORM}__amara`]: { roundId: FORM, uid: "amara", claude: {}, pangram: null },
    [`admissionAssessments/${FORM}__dev`]: { roundId: FORM, uid: "dev", claude: {}, pangram: null },
    // A round of the older kind, with applications.
    [`admissionRounds/${OLDER}`]: { kind: "enrolment", label: "Older intake", status: "closed", reviewerUids: ["lloyd"], finalDeciderUid: null },
    [`admissionApplications/${OLDER}__amara`]: { roundId: OLDER, uid: "amara", status: "submitted" },
    [`admissionApplications/${OLDER}__dev`]: { roundId: OLDER, uid: "dev", status: "submitted" },
    "users/amara": { uid: "amara", role: "member", displayName: "Amara Okafor" },
    "users/dev": { uid: "dev", role: "member", displayName: "Dev Patel" },
    "users/lloyd": { uid: "lloyd", role: "committee", suRecognised: true, displayName: "Lloyd Brandon" },
    ...over,
  };
}

/** Every path of the term's own, which a destroy of it leaves none of. */
const TERMS_OWN = [
  `admissionRounds/${TERM}`,
  `admissionRounds/${TERM}/questionSets/${INTAKE_SET}`,
  `intakeSettings/${TERM}__${INTAKE}`,
  `intakeSettings/${TERM}__${INTAKE_TWO}`,
  `intakeApplications/${TERM}__${INTAKE}__amara`,
  `intakeApplications/${TERM}__${INTAKE_TWO}__dev`,
  `intakeDecisions/${TERM}__${INTAKE}__amara`,
  `intakeDecisions/${TERM}__${INTAKE_TWO}__dev`,
  `intakeReviews/${TERM}__${INTAKE}__amara__lloyd`,
  `intakeReviews/${TERM}__${INTAKE_TWO}__dev__amara`,
  "intakeStageEmails/stage1",
  `termRankings/${TERM}__amara`,
  `termRankings/${TERM}__dev`,
];

async function destroyToCompletion(db) {
  const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
  let result = null;
  for (let pass = 0; pass < 10 && !result?.complete; pass += 1) {
    result = await destroy.destroyRoundCascade(db, TERM, round, ACTOR);
  }
  return result;
}

/**
 * The store after a cascade, against what was planted: every path in `gone`
 * is gone, every path in `changed` holds exactly what it says, every other
 * planted path is exactly as planted, and no planted path outside `gone` is
 * missing. Paths the cascade writes of its own (`ownWrites`, an audit row)
 * are the only ones allowed beyond the planted ones.
 */
function assertOnly(db, seeded, { gone, changed = {}, ownWrites = [] }) {
  for (const path of gone) assert.equal(db.has(path), false, `${path} must be gone`);
  for (const [path, data] of Object.entries(seeded)) {
    if (gone.includes(path)) continue;
    assert.ok(db.has(path), `${path} was taken, and is nobody's to take`);
    assert.deepEqual(db.read(path), path in changed ? changed[path] : data, `${path} is not as it should be`);
  }
  const extra = db.paths().filter((path) => !(path in seeded) && !ownWrites.some((prefix) => path.startsWith(prefix)));
  assert.deepEqual(extra, [], "the cascade wrote documents it has no business writing");
}

// ---------------------------------------------------------------------------
// 1. Destroying the term
// ---------------------------------------------------------------------------

describe("destroying a per-course term", () => {
  test("the manifest counts the term's own collections, the way the cascade removes them", async () => {
    const db = makeCascadeDb(world());
    const counts = await destroy.countRoundDestroyTargets(db, normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`)));
    assert.deepEqual(
      {
        intakeApplications: counts.intakeApplications,
        intakeDecisions: counts.intakeDecisions,
        intakeReviews: counts.intakeReviews,
        intakeStageEmails: counts.intakeStageEmails,
        termRankings: counts.termRankings,
        intakeSettings: counts.intakeSettings,
      },
      {
        intakeApplications: 2,
        // One names the term, one only sits at its application's id: two, counted once each.
        intakeDecisions: 2,
        intakeReviews: 2,
        intakeStageEmails: 1,
        termRankings: 2,
        // One names the term, one only sits at its intake's address.
        intakeSettings: 2,
      },
    );
    assert.equal(counts.questionSets, 1);
    assert.equal(counts.applications, 0, "nothing of the combined form's is on a per-course term");
  });

  test("leaves no document of the term's behind, and every other document planted is exactly as it was", async () => {
    const seeded = world();
    const db = makeCascadeDb(seeded);
    const result = await destroyToCompletion(db);
    assert.equal(result.complete, true);
    // Autumn's form, the older round, Summer, the runs, the people's own and
    // the course's testimonial are all among what is compared.
    assertOnly(db, seeded, { gone: TERMS_OWN, ownWrites: ["destroyAudits/"] });
    assert.deepEqual(
      Object.fromEntries(
        ["intakeApplications", "intakeDecisions", "intakeReviews", "intakeStageEmails", "termRankings", "intakeSettings", "questionSets", "round"].map(
          (key) => [key, result.deleted[key]],
        ),
      ),
      {
        intakeApplications: 2,
        intakeDecisions: 2,
        intakeReviews: 2,
        intakeStageEmails: 1,
        termRankings: 2,
        intakeSettings: 2,
        questionSets: 1,
        round: 1,
      },
      "the receipt counts what went",
    );
    for (const key of ["applications", "applicationPrivateRows", "reviews", "decisions", "assessments"]) {
      assert.ok(!result.deleted[key], `the receipt claims ${key}, and nothing of a form's went`);
    }
  });

  test("each application goes in the same batch as the decision at its id", async () => {
    const db = makeCascadeDb(world());
    await destroyToCompletion(db);
    // The decision naming no term could only go with its application.
    const path = `${TERM}__${INTAKE_TWO}__dev`;
    const batch = db.batches.find((paths) => paths.includes(`intakeApplications/${path}`));
    assert.ok(batch, `intakeApplications/${path} went in a batch`);
    assert.ok(batch.includes(`intakeDecisions/${path}`), "the decision naming no term went with its application");
  });

  test("the access-requirements answer of the term goes with the applications it sits beside, and no other term's", async () => {
    const answer = { accessRequirements: "step-free rooms" };
    const seeded = world({
      over: {
        [`admissionApplicationPrivate/${TERM}__amara`]: answer,
        [`admissionApplicationPrivate/${TERM}__dev`]: answer,
        [`admissionApplicationPrivate/${OTHER_TERM}__amara`]: answer,
      },
    });
    const db = makeCascadeDb(seeded);
    const result = await destroyToCompletion(db);
    assert.equal(result.complete, true);
    assert.equal(db.read(`admissionApplicationPrivate/${TERM}__amara`), undefined);
    assert.equal(db.read(`admissionApplicationPrivate/${TERM}__dev`), undefined);
    assert.deepEqual(db.read(`admissionApplicationPrivate/${OTHER_TERM}__amara`), answer, "another term's answer is exactly as it was");
  });

  test("an intake taking applications holds the destroy, past its deadline too, before anything is written", async () => {
    for (const intake of [{ applications: "open" }, { applications: "open", applyBy: new Date("2026-01-01T00:00:00Z") }]) {
      const seeded = world({ intake });
      const db = makeCascadeDb(seeded);
      const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
      await assert.rejects(destroy.destroyRoundCascade(db, TERM, round, ACTOR), (err) => {
        assert.equal(err.name, "RoundDestroyBlockedError");
        assert.equal(err.blockers.length, 1);
        assert.match(err.blockers[0], /^Applications are open on AGI Strategy Fellowship\. Close it first/);
        return true;
      });
      assertOnly(db, seeded, { gone: [] });
    }
  });

  test("a term whose only records are invitations is held the same way, accepted ones included", async () => {
    const invitation = { via: "invitation", stage: "started", sentAt: null, result: { outcome: "invitation", sentAt: AT, message: "", bookingLink: null, suggestedIntake: null } };
    for (const reply of [null, { answer: "accepted", at: AT, reason: "" }]) {
      const seeded = world({ over: { [`intakeApplications/${TERM}__${INTAKE}__amara`]: application(TERM, INTAKE, "amara", { ...invitation, reply }) } });
      const db = makeCascadeDb(seeded);
      const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
      assert.deepEqual(await destroy.destroyBlockersFor(db, round), [
        "An application to this term has been sent. A term holding what people sent is kept, so it cannot be destroyed here.",
      ]);
      await assert.rejects(destroy.destroyRoundCascade(db, TERM, round, ACTOR), /has been sent/);
    }
  });

  test("a sent application holds the destroy, the way an open combined form does", async () => {
    const sent = { [`intakeApplications/${TERM}__${INTAKE}__amara`]: application(TERM, INTAKE, "amara", { stage: "sent", sentAt: AT }) };
    const seeded = world({ over: sent });
    const db = makeCascadeDb(seeded);
    const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
    assert.deepEqual(await destroy.destroyBlockersFor(db, round), [
      "An application to this term has been sent. A term holding what people sent is kept, so it cannot be destroyed here.",
    ]);
    await assert.rejects(destroy.destroyRoundCascade(db, TERM, round, ACTOR), /has been sent/);
    assertOnly(db, seeded, { gone: [] });
  });

  test("the blockers, word by word, and nothing for a term with neither", async () => {
    assert.deepEqual(destroy.perCourseTermBlockers({ openIntakes: [], sentApplications: 0 }), []);
    assert.deepEqual(destroy.perCourseTermBlockers({ openIntakes: ["AGI Strategy", "Alignment"], sentApplications: 3 }), [
      "Applications are open on AGI Strategy, Alignment. Close them first: destroying a term somebody can still apply to would take an application away from them mid-sentence.",
      "3 applications to this term have been sent. A term holding what people sent is kept, so it cannot be destroyed here.",
    ]);
    const db = makeCascadeDb(world());
    assert.deepEqual(await destroy.destroyBlockersFor(db, normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`))), []);
    // Its status says draft whatever the intakes do, and the status alone holds nothing.
    assert.deepEqual(destroy.roundDestroyBlockers({ status: "draft" }), []);
    // A combined form and an older round are held by their status alone, as before.
    assert.deepEqual(await destroy.destroyBlockersFor(db, normalizeAdmissionRound(FORM, db.read(`admissionRounds/${FORM}`))), []);
    assert.deepEqual(await destroy.destroyBlockersFor(db, { id: OLDER, status: "open" }), destroy.roundDestroyBlockers({ status: "open" }));
  });
});

// ---------------------------------------------------------------------------
// 2. Deleting an account
// ---------------------------------------------------------------------------

/** Every path of Amara's own, on either kind of term and the older round, and her account. */
const AMARAS_OWN = [
  `intakeApplications/${TERM}__${INTAKE}__amara`,
  `intakeApplications/${OTHER_TERM}__${OTHER_INTAKE}__amara`,
  `intakeDecisions/${TERM}__${INTAKE}__amara`,
  `intakeReviews/${TERM}__${INTAKE}__amara__lloyd`,
  `intakeReviews/${TERM}__${INTAKE_TWO}__dev__amara`,
  "savedAnswers/amara",
  "availability/amara",
  `termRankings/${TERM}__amara`,
  `termRankings/${OTHER_TERM}__amara`,
  `admissionApplications/${FORM}__amara`,
  `admissionApplicationPrivate/${FORM}__amara`,
  `admissionDecisions/${FORM}__amara`,
  `admissionReviews/${FORM}__amara__lloyd`,
  `admissionAssessments/${FORM}__amara`,
  `admissionApplications/${OLDER}__amara`,
  "users/amara",
];

/** What deleting Amara leaves on the documents that NAME her, as each should read afterwards. */
function namesCleared(seeded) {
  const copy = (path) => structuredClone(seeded[path]);
  const spring = copy(`admissionRounds/${TERM}`);
  spring.programmes[INTAKE_TWO].leadUid = null;
  spring.reviewerUids = ["tess", "lloyd"];
  spring.updatedAt = CASCADE_STAMP;
  const summer = copy(`admissionRounds/${OTHER_TERM}`);
  summer.programmes[OTHER_INTAKE].reviewerUids = ["lloyd"];
  summer.reviewerUids = ["tess", "lloyd"];
  summer.updatedAt = CASCADE_STAMP;
  const springBatches = copy(`intakeSettings/${TERM}__${INTAKE}`);
  springBatches.batches = [{ id: "first", label: "First batch", reviewerUids: ["lloyd"], applicantUids: ["dev"] }];
  springBatches.updatedAt = CASCADE_STAMP;
  const summerBatches = copy(`intakeSettings/${OTHER_TERM}__${OTHER_INTAKE}`);
  summerBatches.batches = [{ id: "only", label: "Only", reviewerUids: ["lloyd"], applicantUids: ["dev"] }];
  summerBatches.updatedAt = CASCADE_STAMP;
  return {
    [`admissionRounds/${TERM}`]: spring,
    [`admissionRounds/${OTHER_TERM}`]: summer,
    [`intakeSettings/${TERM}__${INTAKE}`]: springBatches,
    [`intakeSettings/${OTHER_TERM}__${OTHER_INTAKE}`]: summerBatches,
  };
}

async function deleteAmara(seeded) {
  const db = makeCascadeDb(seeded);
  db.recursiveDelete = async (ref) => ref.delete();
  const summary = await deleteAccountCascade(auth, db, "amara");
  return { db, summary };
}

describe("deleting an account that applied to intakes, leads one and reviews another", () => {
  test("leaves none of the person's, takes their name off what names them, and every other document is as planted", async () => {
    const seeded = world();
    const { db, summary } = await deleteAmara(seeded);
    assertOnly(db, seeded, { gone: AMARAS_OWN, changed: namesCleared(seeded) });
    assert.equal(summary.warning, undefined, "a clean teardown carries no warning");
    assert.ok(!JSON.stringify(db.paths().map((path) => db.read(path))).includes("sutton-bonington"), "Amara's main campus went with the record");
    assert.equal(db.read("availability/dev")?.mainCampus, "jubilee", "and nobody else's");
    assert.deepEqual(db.read("availability/dev")?.weekdayCampuses, ["university-park"], "nor anybody else's lists");
    assert.equal(db.read("availability/amara"), undefined, "Amara's lists went with the record");
    assert.ok(!JSON.stringify(db.paths().map((path) => db.read(path))).includes("zq-amara-reading"), "Amara's mark that the week is right went with the record");
    assert.equal(db.read("availability/dev")?.usualConfirmedReading, "zq-dev-reading", "and nobody else's mark");
    assert.ok(!JSON.stringify(db.paths().map((path) => db.read(path))).includes("zq-kept-reversal-message"), "the message kept on a reversal goes with the decision document");
  });

  test("and says how many of each went", async () => {
    const { summary } = await deleteAmara(world());
    assert.equal(summary.intakeApplicationsDeleted, 2, "a sent one and an unsent one");
    assert.equal(summary.intakeDecisionsDeleted, 1);
    assert.equal(summary.intakeReviewsDeleted, 1, "the review about her");
    assert.equal(summary.intakeReviewsAuthoredDeleted, 1, "the review she wrote, deleted as a combined form's is");
    assert.equal(summary.savedAnswersDeleted, true);
    assert.equal(summary.availabilityDeleted, true);
    assert.equal(summary.termRankingsDeleted, 2);
    assert.equal(summary.intakeBatchNamesCleared, 2, "the batch she reads in, and the one she is read in");
    assert.equal(summary.admissionRoundRolesCleared, 2, "the intake she leads, and the intake she reviews");
    assert.equal(summary.admissionApplicationsDeleted, 2, "her application to Autumn's form and to the older round");
  });

  test("her access-requirements answer for each term she applied to goes, and nobody else's", async () => {
    const answer = { accessRequirements: "step-free rooms" };
    const seeded = world({
      over: {
        [`admissionApplicationPrivate/${TERM}__amara`]: answer,
        [`admissionApplicationPrivate/${OTHER_TERM}__amara`]: answer,
        [`admissionApplicationPrivate/${TERM}__dev`]: answer,
      },
    });
    const { db, summary } = await deleteAmara(seeded);
    assert.equal(db.read(`admissionApplicationPrivate/${TERM}__amara`), undefined);
    assert.equal(db.read(`admissionApplicationPrivate/${OTHER_TERM}__amara`), undefined);
    assert.deepEqual(db.read(`admissionApplicationPrivate/${TERM}__dev`), answer, "another person's answer is exactly as it was");
    assert.ok(summary.admissionApplicationPrivateDeleted >= 2);
  });

  test("her uid is taken off an intake's email test, which then reads as not current, and nobody else's test is touched", async () => {
    const test = (byUid) => ({ byUid, at: new Date("2026-12-01T10:00:00Z"), wording: "a-fingerprint" });
    const seeded = world({
      over: {
        [`intakeSettings/${TERM}__${INTAKE}`]: { reviewMode: "everyone", batches: [], emailTests: { confirmation: test("amara") }, outcomeWording: {} },
        [`intakeSettings/${TERM}__${INTAKE_TWO}`]: { reviewMode: "everyone", batches: [], emailTests: { confirmation: test("tess") }, outcomeWording: {} },
      },
    });
    const { db, summary } = await deleteAmara(seeded);
    assert.equal(db.read(`intakeSettings/${TERM}__${INTAKE}`).emailTests.confirmation.byUid, null);
    assert.equal(db.read(`intakeSettings/${TERM}__${INTAKE}`).emailTests.confirmation.wording, "a-fingerprint", "the rest of the record is as it was");
    assert.equal(db.read(`intakeSettings/${TERM}__${INTAKE_TWO}`).emailTests.confirmation.byUid, "tess");
    assert.equal(summary.intakeEmailTestsCleared, 1);
    // A test with no sender is no test: the intake reads as untested, so it has to be tested again.
    const { normaliseIntakeSettings } = await loadTs(join("lib", "applications", "intakes", "normalise.ts"));
    const read = normaliseIntakeSettings("x", db.read(`intakeSettings/${TERM}__${INTAKE}`));
    assert.equal(read.emailTests.confirmation, undefined);
  });

  test("her uid is taken off the steps she said were right and the intake she started from another term; the marks still count, and nobody else's is touched", async () => {
    const mark = (byUid) => ({ byUid, at: new Date("2026-12-02T10:00:00Z") });
    const seeded = world({
      over: {
        [`intakeSettings/${TERM}__${INTAKE}`]: {
          reviewMode: "everyone",
          batches: [],
          emailTests: {},
          outcomeWording: {},
          checked: { dates: mark("amara"), questions: mark("tess") },
          startedFrom: { termId: "autumn-2026__f0rm0001", intakeId: "agi", at: new Date("2026-12-01T10:00:00Z"), byUid: "amara" },
        },
        [`intakeSettings/${TERM}__${INTAKE_TWO}`]: {
          reviewMode: "everyone",
          batches: [],
          emailTests: {},
          outcomeWording: {},
          checked: { dates: mark("tess") },
        },
      },
    });
    const { db, summary } = await deleteAmara(seeded);
    const mine = db.read(`intakeSettings/${TERM}__${INTAKE}`);
    assert.equal(mine.checked.dates.byUid, null);
    assert.equal(mine.checked.questions.byUid, "tess");
    assert.equal(mine.startedFrom.byUid, null);
    assert.equal(mine.startedFrom.termId, "autumn-2026__f0rm0001", "the note still says where it was started from");
    assert.equal(db.read(`intakeSettings/${TERM}__${INTAKE_TWO}`).checked.dates.byUid, "tess");
    assert.equal(summary.intakeSetUpNamesCleared, 1);
    // A mark with nobody named still says the step is right.
    const { normaliseIntakeSettings } = await loadTs(join("lib", "applications", "intakes", "normalise.ts"));
    const read = normaliseIntakeSettings("x", mine);
    assert.deepEqual(read.checked.dates, { byUid: null, at: new Date("2026-12-02T10:00:00Z") });
    assert.equal(read.startedFrom.byUid, null);
  });

  test("each application goes in the same batch as the decision at its id", async () => {
    const { db } = await deleteAmara(world());
    const batch = db.batches.find((paths) => paths.includes(`intakeApplications/${TERM}__${INTAKE}__amara`));
    assert.ok(batch);
    assert.ok(batch.includes(`intakeDecisions/${TERM}__${INTAKE}__amara`), "the decision did not go with its application");
  });

  test("Amara's uid is taken off the asks Amara pressed for somebody else, of both kinds; each stays with the person asked, and nothing else in the collection is touched", async () => {
    const ask = (kind, uid, claimedByUid, byUid) => ({ kind, runId: RUN, termId: TERM, intakeId: INTAKE, uid, count: 1, day: "2027-01-10", dayCount: 1, claimedByUid, byUid });
    const seeded = world({
      over: {
        [`courseNudges/freeconfirm__${RUN}__dev`]: ask("free-confirm-reminder", "dev", "amara", "amara"),
        [`courseNudges/freeelsewhere__${RUN}__dev`]: ask("campus-elsewhere-ask", "dev", "amara", "tess"),
        [`courseNudges/freeelsewhere__${RUN}__wen`]: ask("campus-elsewhere-ask", "wen", "tess", "tess"),
        [`courseNudges/handremind__${RUN}__dev__w01`]: { kind: "week-remind-by-hand", runId: RUN, uid: "dev", weekId: "w01", byUid: "amara", claimedByUid: "amara", count: 1 },
      },
    });
    const { db, summary } = await deleteAmara(seeded);
    const read = (path) => db.read(path);
    assert.deepEqual([read(`courseNudges/freeconfirm__${RUN}__dev`).claimedByUid, read(`courseNudges/freeconfirm__${RUN}__dev`).byUid], [null, null]);
    assert.deepEqual([read(`courseNudges/freeelsewhere__${RUN}__dev`).claimedByUid, read(`courseNudges/freeelsewhere__${RUN}__dev`).byUid], [null, "tess"]);
    assert.equal(read(`courseNudges/freeconfirm__${RUN}__dev`).count, 1, "the record stays with Dev, and still holds the caps");
    assert.deepEqual(read(`courseNudges/freeelsewhere__${RUN}__wen`), seeded[`courseNudges/freeelsewhere__${RUN}__wen`], "an ask somebody else pressed is as it was");
    assert.deepEqual(read(`courseNudges/handremind__${RUN}__dev__w01`), seeded[`courseNudges/handremind__${RUN}__dev__w01`], "another kind's record is not this sweep's");
    assert.equal(summary.intakeAsksUnnamed, 2);
    assert.equal(summary.warning, undefined);
  });

  // ADDED (December 2026): the chase of an offer nobody answered names who pressed in four places, and the person's
  // application who gave them more time last.
  test("Amara's uid is taken off the chase of an offer Amara reminded or gave more time on, and off the application she gave more time on; the record and the withdrawal stay", async () => {
    const at = new Date("2027-01-21T10:00:00Z");
    const chase = (uid, over) => ({ kind: "offer-remind-by-hand", termId: TERM, intakeId: INTAKE, runId: RUN.agiSpring, uid, send: "s0_0", count: 2, at, byUid: "tess", ...over });
    const wenChase = `courseNudges/offerremind__${RUN.agiSpring}__wen__s0_0`;
    const inesChase = `courseNudges/offerremind__${RUN.agiSpring}__ines__s0_0`;
    const seeded = world({
      over: {
        [wenChase]: chase("wen", {
          claimedAt: at,
          claimedByUid: "amara",
          reminders: [{ at, byUid: "amara" }, { at, byUid: "tess" }],
          moreTime: [{ at, byUid: "amara", replyBy: "2027-03-12" }],
          claims: { t1: { outcome: "went", doneAt: at } },
        }),
        [inesChase]: chase("ines", { claimedByUid: "tess", reminders: [{ at, byUid: "tess" }], moreTime: [] }),
        [`intakeApplications/${TERM}__${INTAKE}__wen`]: application(TERM, INTAKE, "wen", { stage: "sent", moreTimeByUid: "amara", moreTimeAt: at }),
        [`intakeDecisions/${TERM}__${INTAKE}__wen`]: {
          termId: TERM,
          intakeId: INTAKE,
          uid: "wen",
          outcome: "withdrawn",
          sent: [{ at, byUid: "tess", outcome: "accept" }, { at, byUid: "amara", outcome: "withdrawn", reason: "No answer.", message: "Hi Wen" }],
        },
      },
    });
    const { db, summary } = await deleteAmara(seeded);
    const wen = db.read(wenChase);
    assert.deepEqual([wen.claimedByUid, wen.byUid, wen.count], [null, "tess", 2], "the claim's presser is taken off; the latest, Tess's, stays");
    assert.deepEqual(wen.reminders.map((each) => each.byUid), [null, "tess"]);
    assert.deepEqual(wen.moreTime.map((each) => [each.byUid, each.replyBy]), [[null, "2027-03-12"]], "the day given stays, with nobody named");
    assert.deepEqual(db.read(inesChase), seeded[inesChase], "a chase Amara never pressed is as it was");
    const wenApplication = db.read(`intakeApplications/${TERM}__${INTAKE}__wen`);
    assert.deepEqual([wenApplication.moreTimeByUid, wenApplication.moreTimeAt?.getTime?.() ?? wenApplication.moreTimeAt], [null, at.getTime()]);
    // The withdrawal is a decision: it keeps who withdrew it, as every decision keeps who decided and sent it.
    assert.deepEqual(db.read(`intakeDecisions/${TERM}__${INTAKE}__wen`), seeded[`intakeDecisions/${TERM}__${INTAKE}__wen`]);
    assert.equal(summary.intakeAsksUnnamed, 2);
  });

  test("an account with none of it deletes none of it, measured against a world that has some", async () => {
    const seeded = world({ over: { "users/yusuf": { uid: "yusuf", role: "committee" } } });
    const db = makeCascadeDb(seeded);
    db.recursiveDelete = async (ref) => ref.delete();
    const summary = await deleteAccountCascade(auth, db, "yusuf");
    assert.equal(summary.intakeApplicationsDeleted, 0);
    assert.equal(summary.intakeDecisionsDeleted, 0);
    assert.equal(summary.intakeReviewsDeleted + summary.intakeReviewsAuthoredDeleted, 0);
    assert.equal(summary.savedAnswersDeleted, false);
    assert.equal(summary.availabilityDeleted, false);
    assert.equal(summary.termRankingsDeleted, 0);
    assert.equal(summary.intakeBatchNamesCleared, 0);
    assertOnly(db, seeded, { gone: ["users/yusuf"] });
  });

  test("taking a name off batches carries everything else through as stored", () => {
    const stored = [
      { id: "a", label: "A", reviewerUids: ["x", "gone"], applicantUids: ["gone", "y"], extra: { kept: true } },
      "not a batch",
      { id: "b", label: "B", reviewerUids: "not a list" },
    ];
    assert.deepEqual(batchesWithout(stored, "gone"), [
      { id: "a", label: "A", reviewerUids: ["x"], applicantUids: ["y"], extra: { kept: true } },
      "not a batch",
      { id: "b", label: "B", reviewerUids: "not a list" },
    ]);
    assert.equal(batchesWithout(stored, "nobody"), null, "nothing to change is no write");
    assert.equal(batchesWithout(undefined, "gone"), null);
  });
});
