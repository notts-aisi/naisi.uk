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
 *     same batch as the application. It leaves what is not the term's: each
 *     person's saved answers and week, a course's testimonials, the intakes'
 *     runs, and every document of another term. A term is held by its
 *     intakes, since its own status stays "draft": an intake taking
 *     applications, or any application that has been sent, refuses the
 *     destroy before anything is written.
 *  2. THE ACCOUNT CASCADE (`src/lib/firestore/accountDeletion.ts`). Deleting
 *     an account leaves none of that person's: their applications with the
 *     decision at each id in the same batch, the reviews about them and the
 *     reviews they wrote (deleted, as a combined form's are), their saved
 *     answers, their rankings and their week, and their name comes off every
 *     intake's review batches. Nobody else's is touched.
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
import { CASCADE_FIRESTORE_STUB, makeCascadeDb } from "./lib/cascadeStore.mjs";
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

const application = (termId, intakeId, uid, more = {}) => ({ termId, intakeId, uid, stage: "started", sentAt: null, ...more });

/**
 * Spring 2027 with its two intakes neither taking applications, two unsent
 * applications and everything about them; and beside it what is not the
 * term's, and Summer 2027 whole.
 */
function world({ intake = {}, intakeTwo = {}, over = {} } = {}) {
  return {
    [`admissionRounds/${TERM}`]: termDoc({
      programmes: {
        [INTAKE]: intakeEntry({ applications: "closed", ...intake }),
        [INTAKE_TWO]: intakeEntry({
          name: "Alignment Research",
          shortName: "Alignment Research",
          leadUid: "nadia",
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
      batches: [{ id: "first", label: "First batch", reviewerUids: ["lloyd", "amara"], applicantUids: ["amara", "dev"] }],
    },
    // Says nothing about which term it is of: found at the address its intake gives it.
    [`intakeSettings/${TERM}__${INTAKE_TWO}`]: { reviewMode: "everyone", batches: [] },
    [`intakeApplications/${TERM}__${INTAKE}__amara`]: application(TERM, INTAKE, "amara"),
    [`intakeApplications/${TERM}__${INTAKE_TWO}__dev`]: application(TERM, INTAKE_TWO, "dev"),
    [`intakeDecisions/${TERM}__${INTAKE}__amara`]: { termId: TERM, intakeId: INTAKE, uid: "amara", outcome: "accept" },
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
    "availability/amara": { uid: "amara", usualWeek: { mon: ["18:00"] } },
    "availability/dev": { uid: "dev", usualWeek: { tue: ["18:00"] } },
    "courseTestimonials/t1": { courseId: COURSE.agi, quote: "The reading groups were the best part of my week." },
    // The intakes' runs.
    [`courseRuns/${RUN.agiSpring}`]: { courseId: COURSE.agi, label: "Spring 2027", status: "draft" },
    [`courseRuns/${RUN_TWO}`]: { courseId: COURSE_TWO, label: "Spring 2027", status: "draft" },
    // Summer 2027, whole.
    [`admissionRounds/${OTHER_TERM}`]: termDoc({
      label: "Summer 2027",
      programmeIds: [OTHER_INTAKE],
      programmes: { [OTHER_INTAKE]: intakeEntry({ applications: "open", runId: null }) },
      questionSetIds: [],
    }),
    [`intakeSettings/${OTHER_TERM}__${OTHER_INTAKE}`]: {
      termId: OTHER_TERM,
      intakeId: OTHER_INTAKE,
      reviewMode: "batches",
      batches: [{ id: "only", label: "Only", reviewerUids: ["lloyd"], applicantUids: ["amara"] }],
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
    "users/amara": { uid: "amara", role: "member", displayName: "Amara Okafor" },
    "users/dev": { uid: "dev", role: "member", displayName: "Dev Patel" },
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

const isTermsOwn = (path) => TERMS_OWN.includes(path);

async function destroyToCompletion(db) {
  const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
  let result = null;
  for (let pass = 0; pass < 10 && !result?.complete; pass += 1) {
    result = await destroy.destroyRoundCascade(db, TERM, round, ACTOR);
  }
  return result;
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

  test("leaves no document of the term's behind, and nothing that is not the term's goes", async () => {
    const seeded = world();
    const db = makeCascadeDb(seeded);
    const result = await destroyToCompletion(db);
    assert.equal(result.complete, true);

    const left = TERMS_OWN.filter((path) => db.has(path));
    assert.deepEqual(left, [], "the destroy left documents of the term's behind");
    for (const [path, data] of Object.entries(seeded)) {
      if (isTermsOwn(path)) continue;
      assert.deepEqual(db.read(path), data, `${path} is not the term's and must be exactly as it was`);
    }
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
  });

  test("each application goes in the same batch as the decision at its id", async () => {
    const db = makeCascadeDb(world());
    await destroyToCompletion(db);
    for (const uidPath of [`${TERM}__${INTAKE}__amara`, `${TERM}__${INTAKE_TWO}__dev`]) {
      const batch = db.batches.find((paths) => paths.includes(`intakeApplications/${uidPath}`));
      assert.ok(batch, `intakeApplications/${uidPath} went in a batch`);
      // The one that names the term went with the decisions stage first; the
      // one that names none could only go here.
      if (uidPath.endsWith("__dev")) {
        assert.ok(batch.includes(`intakeDecisions/${uidPath}`), "the decision naming no term went with its application");
      }
    }
  });

  test("an intake taking applications holds the destroy, past its deadline too, before anything is written", async () => {
    for (const intake of [{ applications: "open" }, { applications: "open", applyBy: new Date("2026-01-01T00:00:00Z") }]) {
      const seeded = world({ intake });
      const db = makeCascadeDb(seeded);
      const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
      await assert.rejects(
        destroy.destroyRoundCascade(db, TERM, round, ACTOR),
        (err) => {
          assert.equal(err.name, "RoundDestroyBlockedError");
          assert.equal(err.blockers.length, 1);
          assert.match(err.blockers[0], /^Applications are open on AGI Strategy Fellowship\. Close it first/);
          return true;
        },
      );
      assert.deepEqual(db.paths("destroyAudits/"), [], "no audit row is opened for a destroy that never began");
      for (const path of TERMS_OWN) assert.ok(db.has(path), `${path} is still there`);
    }
  });

  test("a sent application holds the destroy, the way an open combined form does", async () => {
    const sent = { [`intakeApplications/${TERM}__${INTAKE}__amara`]: application(TERM, INTAKE, "amara", { stage: "sent", sentAt: AT }) };
    const db = makeCascadeDb(world({ over: sent }));
    const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
    assert.deepEqual(await destroy.destroyBlockersFor(db, round), [
      "An application to this term has been sent. A term holding what people sent is kept, so it cannot be destroyed here.",
    ]);
    await assert.rejects(destroy.destroyRoundCascade(db, TERM, round, ACTOR), /has been sent/);
    assert.deepEqual(db.paths("destroyAudits/"), []);
    for (const path of TERMS_OWN) assert.ok(db.has(path), `${path} is still there`);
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
  });

  test("another term's documents are found by nobody's term but their own", async () => {
    const db = makeCascadeDb(world());
    await destroyToCompletion(db);
    for (const path of [
      `admissionRounds/${OTHER_TERM}`,
      `intakeSettings/${OTHER_TERM}__${OTHER_INTAKE}`,
      `intakeApplications/${OTHER_TERM}__${OTHER_INTAKE}__amara`,
      `intakeDecisions/${OTHER_TERM}__${OTHER_INTAKE}__dev`,
      `intakeReviews/${OTHER_TERM}__${OTHER_INTAKE}__dev__lloyd`,
      "intakeStageEmails/stage2",
      `termRankings/${OTHER_TERM}__amara`,
    ]) {
      assert.ok(db.has(path), `${path} is another term's`);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Deleting an account
// ---------------------------------------------------------------------------

/** Every path of Amara's own, which deleting her account leaves none of. */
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
];

async function deleteAmara(seeded) {
  const db = makeCascadeDb(seeded);
  db.recursiveDelete = async (ref) => ref.delete();
  const summary = await deleteAccountCascade(auth, db, "amara");
  return { db, summary };
}

describe("deleting an account that applied to intakes", () => {
  test("leaves none of the person's, and says how many of each went", async () => {
    const { db, summary } = await deleteAmara(world());
    assert.deepEqual(AMARAS_OWN.filter((path) => db.has(path)), [], "the cascade left the person's documents behind");
    assert.equal(summary.intakeApplicationsDeleted, 2, "a sent one and an unsent one");
    assert.equal(summary.intakeDecisionsDeleted, 1);
    assert.equal(summary.intakeReviewsDeleted, 1, "the review about her");
    assert.equal(summary.intakeReviewsAuthoredDeleted, 1, "the review she wrote, deleted as a combined form's is");
    assert.equal(summary.savedAnswersDeleted, true);
    assert.equal(summary.availabilityDeleted, true);
    assert.equal(summary.termRankingsDeleted, 2);
    assert.equal(summary.intakeBatchNamesCleared, 2);
    assert.equal(summary.warning, undefined, "a clean teardown carries no warning");
  });

  test("each application goes in the same batch as the decision at its id", async () => {
    const { db } = await deleteAmara(world());
    const batch = db.batches.find((paths) => paths.includes(`intakeApplications/${TERM}__${INTAKE}__amara`));
    assert.ok(batch);
    assert.ok(batch.includes(`intakeDecisions/${TERM}__${INTAKE}__amara`), "the decision did not go with its application");
  });

  test("her name comes off every batch, as a reader and as an applicant, and the rest of each batch is as it was", async () => {
    const { db } = await deleteAmara(world());
    assert.deepEqual(db.read(`intakeSettings/${TERM}__${INTAKE}`).batches, [
      { id: "first", label: "First batch", reviewerUids: ["lloyd"], applicantUids: ["dev"] },
    ]);
    assert.deepEqual(db.read(`intakeSettings/${OTHER_TERM}__${OTHER_INTAKE}`).batches, [
      { id: "only", label: "Only", reviewerUids: ["lloyd"], applicantUids: [] },
    ]);
  });

  test("nobody else's is touched", async () => {
    const seeded = world();
    const { db } = await deleteAmara(seeded);
    for (const path of [
      `intakeApplications/${TERM}__${INTAKE_TWO}__dev`,
      `intakeApplications/${OTHER_TERM}__${OTHER_INTAKE}__dev`,
      `intakeDecisions/${TERM}__${INTAKE_TWO}__dev`,
      `intakeDecisions/${OTHER_TERM}__${OTHER_INTAKE}__dev`,
      `intakeReviews/${OTHER_TERM}__${OTHER_INTAKE}__dev__lloyd`,
      "savedAnswers/dev",
      "availability/dev",
      `termRankings/${TERM}__dev`,
      "intakeStageEmails/stage1",
      "courseTestimonials/t1",
      `intakeSettings/${TERM}__${INTAKE_TWO}`,
    ]) {
      assert.deepEqual(db.read(path), seeded[path], `${path} is somebody else's`);
    }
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
    for (const path of AMARAS_OWN) assert.ok(db.has(path), `${path} is Amara's`);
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
