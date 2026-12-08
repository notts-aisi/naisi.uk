/**
 * Rules tests for every collection of a term whose courses each take their
 * own applications (src/lib/applications/intakes/collections.ts and
 * staffCollections.ts):
 *
 *   intakeSettings       {termId}__{intakeId}
 *   intakeApplications   {termId}__{intakeId}__{uid}
 *   intakeReviews        {applicationId}__{reviewerUid}
 *   intakeDecisions      {applicationId}
 *   intakeStageEmails    generated
 *   savedAnswers         {uid}
 *   termRankings         {termId}__{uid}
 *   courseTestimonials   generated
 *   availability         {uid}
 *
 * Every one is `allow read, write: if false`. Routes on the Admin SDK are the
 * only readers and writers, so what is pinned is that NO browser reaches any
 * of them, by any verb (get, list, create, update, delete), as every kind of
 * account a rule could tell apart: signed out, a pending account, a member,
 * committee the SU does not recognise, SU-recognised committee named on
 * nothing, the intake's reviewer, the intake's lead and an admin; and, where
 * the document is the caller's own, its owner too. The owner is the sharpest
 * case: an applicant who could read their own application could read
 * whatever a later field put on it, and one who could read the decision at
 * their own application's id would learn their outcome before it is sent.
 *
 * The term is seeded as the writer stores it, with the intake naming its
 * lead and its reviewer, so "the intake's lead" and "the intake's reviewer"
 * are what a rule could read them to be. The ids are the real shapes the
 * routes build, so a rule that leaked would leak to exactly these requests.
 *
 * ## Mutation check
 *
 *  1. `allow read: if isSignedIn() && resource.data.uid == request.auth.uid;`
 *     on `intakeApplications` → the owner's get of their own application, sent
 *     and unsent, goes red, and nothing else does.
 *  2. `allow read: if isAdmin();` on any block → that collection's admin
 *     reads go red and everybody else's stay green.
 *  3. A block deleted → everything stays GREEN, because the collection then
 *     falls to deny-by-default. The blocks are written out for the day a
 *     wildcard is added above them, as every admissions block is.
 *  4. `match /notes/{noteId} { allow read: if isAdmin(); }` nested in any
 *     block → that collection's admin read of a document under it goes red.
 *     Nothing reaches a subcollection today but the default deny, which is
 *     what the case beside the blocks pins.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import {
  asAnon,
  asUser,
  assertFails,
  assertSucceeds,
  cleanup,
  clearData,
  getTestEnv,
  seed,
  seedUser,
} from "../lib/harness.mjs";

before(async () => {
  await getTestEnv("intake-collections");
});
after(cleanup);
afterEach(clearData);

const TERM_ID = "spring-2027__t3rm0001";
const INTAKE_ID = "agi-strategy-fellowship-k2p9";
const INTAKE_TWO = "alignment-research-q7m1";
const COURSE_ID = "agi-strategy__c0urse01";

/** The applicant whose documents these are. */
const OWNER = "applicant1";
const REVIEWER = "reviewer1";
const LEAD = "lead1";

const APPLICATION_ID = `${TERM_ID}__${INTAKE_ID}__${OWNER}`;
/** A second application of the owner's, this one sent. */
const SENT_APPLICATION_ID = `${TERM_ID}__${INTAKE_TWO}__${OWNER}`;
const REVIEW_ID = `${APPLICATION_ID}__${REVIEWER}`;
const AT = new Date("2027-01-12T12:00:00Z");

/** Every signed-in account a rule could tell apart, and what each is. */
const ACCOUNTS = [
  ["pending1", "a pending account"],
  ["member1", "a member"],
  ["committee1", "committee the SU does not recognise"],
  ["sucom", "SU-recognised committee named on nothing"],
  [REVIEWER, "the intake's reviewer"],
  [LEAD, "the intake's lead"],
  ["admin1", "an admin"],
];

async function seedCast() {
  await seedUser("admin1", { role: "admin" });
  await seedUser(LEAD, { role: "committee", suRecognised: true, admissionsReviewer: true });
  await seedUser(REVIEWER, { role: "committee", suRecognised: true, admissionsReviewer: true });
  await seedUser("sucom", { role: "committee", suRecognised: true });
  await seedUser("committee1", { role: "committee" });
  await seedUser("member1", { role: "member" });
  await seedUser("pending1", { role: "pending" });
  await seedUser(OWNER, { role: "member" });
}

/** The term, as the writer stores one, its intake naming its lead and reviewer. */
const TERM = {
  kind: "enrolment",
  label: "Spring 2027",
  status: "draft",
  formVersion: 3,
  startsOn: "2027-01-25",
  endsOn: "2027-03-26",
  reviewerUids: [LEAD, REVIEWER],
  finalDeciderUid: null,
  programmeIds: [INTAKE_ID, INTAKE_TWO],
  programmes: {
    [INTAKE_ID]: { kind: "fellowship", name: "AGI Strategy", leadUid: LEAD, reviewerUids: [REVIEWER], courseId: COURSE_ID, applications: "open" },
    [INTAKE_TWO]: { kind: "incubator", name: "Alignment Research", leadUid: LEAD, reviewerUids: [REVIEWER], courseId: "alignment__c0urse02", applications: "open" },
  },
  questionSetIds: [],
};

/**
 * One document of each collection, at the id a route builds, with the
 * fields the cascades find it by. `owner` names the account whose own
 * document it is, where it is somebody's.
 */
const DOCS = [
  {
    name: "intakeSettings",
    id: `${TERM_ID}__${INTAKE_ID}`,
    data: { termId: TERM_ID, intakeId: INTAKE_ID, reviewMode: "batches", reviewsNeeded: 2, batches: [{ id: "first", label: "First batch", reviewerUids: [REVIEWER], applicantUids: [OWNER] }] },
    owner: null,
    ownerField: null,
  },
  {
    name: "intakeApplications",
    label: "an application not yet sent",
    id: APPLICATION_ID,
    data: { termId: TERM_ID, intakeId: INTAKE_ID, uid: OWNER, stage: "started", sentAt: null, answers: { why: "Because of the reading group." } },
    owner: OWNER,
    ownerField: "uid",
  },
  {
    name: "intakeApplications",
    label: "an application that has been sent",
    id: SENT_APPLICATION_ID,
    data: { termId: TERM_ID, intakeId: INTAKE_TWO, uid: OWNER, stage: "sent", sentAt: AT, answers: { why: "To build something." } },
    owner: OWNER,
    ownerField: "uid",
  },
  {
    name: "intakeReviews",
    id: REVIEW_ID,
    data: { termId: TERM_ID, intakeId: INTAKE_ID, applicantUid: OWNER, reviewerUid: REVIEWER, scores: { why: 4 }, lean: "interview", flag: null, note: "Clear about why." },
    owner: null,
    ownerField: "applicantUid",
  },
  {
    name: "intakeDecisions",
    label: "the decision at the applicant's own application's id",
    id: APPLICATION_ID,
    data: { termId: TERM_ID, intakeId: INTAKE_ID, uid: OWNER, outcome: "accept", sentAt: null },
    owner: OWNER,
    ownerField: "uid",
  },
  {
    name: "intakeStageEmails",
    id: "stageemail0001",
    data: { termId: TERM_ID, intakeId: INTAKE_ID, stage: "sent", subject: "Thank you for applying", sentByUid: LEAD, sentAt: AT },
    owner: null,
    ownerField: "termId",
  },
  {
    name: "savedAnswers",
    id: OWNER,
    data: { uid: OWNER, answers: { year: "Second year" }, updatedAt: AT },
    owner: OWNER,
    ownerField: "uid",
  },
  {
    name: "termRankings",
    id: `${TERM_ID}__${OWNER}`,
    data: { termId: TERM_ID, uid: OWNER, order: [INTAKE_ID, INTAKE_TWO], updatedAt: AT },
    owner: OWNER,
    ownerField: "uid",
  },
  {
    name: "courseTestimonials",
    id: "testimonial0001",
    data: { courseId: COURSE_ID, quote: "The reading groups were the best part of my week.", published: true, order: 1 },
    owner: null,
    ownerField: "courseId",
  },
  {
    name: "availability",
    id: OWNER,
    data: { uid: OWNER, usualWeek: { mon: ["18:00"] }, changes: {}, updatedAt: AT },
    owner: OWNER,
    ownerField: "uid",
  },
];

const label = (doc) => `${doc.name} (${doc.label ?? doc.id})`;

async function seedWorld() {
  await seedCast();
  await seed(async (db) => {
    await db.collection("admissionRounds").doc(TERM_ID).set(TERM);
    for (const doc of DOCS) await db.collection(doc.name).doc(doc.id).set(doc.data);
  });
}

/** Every verb, as `db` (a client), on one document. */
async function everyVerbFails(db, doc, who) {
  const coll = db.collection(doc.name);
  const value = doc.ownerField ? doc.data[doc.ownerField] : null;
  const attempts = [
    ["get", () => coll.doc(doc.id).get()],
    ["list", () => coll.get()],
    ...(doc.ownerField ? [["list by its own field", () => coll.where(doc.ownerField, "==", value).get()]] : []),
    ["create", () => coll.doc(`${doc.id}-new`).set(doc.data)],
    ["update", () => coll.doc(doc.id).update({ updatedAt: AT })],
    ["overwrite", () => coll.doc(doc.id).set({ ...doc.data, updatedAt: AT })],
    ["delete", () => coll.doc(doc.id).delete()],
  ];
  for (const [verb, attempt] of attempts) {
    try {
      await assertFails(attempt());
    } catch (err) {
      assert.fail(`${who} was let ${verb} ${label(doc)}: ${err.message}`);
    }
  }
}

describe("a per-course term's collections: shut to every browser", () => {
  it("the documents are there, and an admin is served a read an admin may make, so each refusal is its block's", async () => {
    await seedWorld();
    await seed(async (unruled) => {
      for (const doc of DOCS) {
        assert.equal((await unruled.collection(doc.name).doc(doc.id).get()).exists, true, label(doc));
      }
    });
    await assertSucceeds((await asUser("admin1")).collection("users").doc("member1").get());
    await assertSucceeds((await asUser(OWNER)).collection("users").doc(OWNER).get());
  });

  it("signed out: nothing, by any verb", async () => {
    await seedWorld();
    const db = await asAnon();
    for (const doc of DOCS) await everyVerbFails(db, doc, "a signed-out visitor");
  });

  for (const [uid, who] of ACCOUNTS) {
    it(`${who}: nothing, by any verb, on any collection`, async () => {
      await seedWorld();
      const db = await asUser(uid);
      for (const doc of DOCS) await everyVerbFails(db, doc, who);
    });
  }

  it("the owner: nothing of their own either, their application sent or not, their decision, answers, ranking and week", async () => {
    await seedWorld();
    const owned = DOCS.filter((doc) => doc.owner === OWNER);
    assert.deepEqual(
      [...new Set(owned.map((doc) => doc.name))].sort(),
      ["availability", "intakeApplications", "intakeDecisions", "savedAnswers", "termRankings"],
    );
    assert.ok(owned.some((doc) => doc.name === "intakeApplications" && doc.data.sentAt !== null), "a sent application is among them");
    const db = await asUser(OWNER);
    for (const doc of owned) await everyVerbFails(db, doc, "the person it belongs to");
    // A new one of their own, at the id a route would build for them.
    await assertFails(db.collection("intakeApplications").doc(`${TERM_ID}__${INTAKE_ID}-x__${OWNER}`).set({ termId: TERM_ID, intakeId: INTAKE_ID, uid: OWNER, sentAt: null }));
    await assertFails(db.collection("termRankings").doc(`${TERM_ID}x__${OWNER}`).set({ termId: TERM_ID, uid: OWNER, order: [] }));
  });

  it("the owner, and everybody else, on the rest: the same refusals", async () => {
    await seedWorld();
    const db = await asUser(OWNER);
    for (const doc of DOCS.filter((each) => each.owner !== OWNER)) await everyVerbFails(db, doc, "the applicant");
  });

  it("a document under any of them is refused too, to the owner and to an admin: no block reaches down", async () => {
    await seedWorld();
    // One document in a subcollection under each, so a refusal is the rules'
    // and not an empty read.
    await seed(async (db) => {
      for (const doc of DOCS) {
        await db.collection(doc.name).doc(doc.id).collection("notes").doc("n1").set({ text: "A note under it." });
      }
    });
    for (const uid of [OWNER, "admin1"]) {
      const db = await asUser(uid);
      for (const doc of DOCS) {
        const under = db.collection(doc.name).doc(doc.id).collection("notes");
        const who = `${uid} under ${label(doc)}`;
        for (const [verb, attempt] of [
          ["get", () => under.doc("n1").get()],
          ["list", () => under.get()],
          ["create", () => under.doc("n2").set({ text: "Another." })],
          ["update", () => under.doc("n1").update({ text: "Changed." })],
          ["delete", () => under.doc("n1").delete()],
        ]) {
          try {
            await assertFails(attempt());
          } catch (err) {
            assert.fail(`${who} was let ${verb}: ${err.message}`);
          }
        }
      }
    }
  });

  it("every collection is here, once each", () => {
    assert.deepEqual(
      [...new Set(DOCS.map((doc) => doc.name))].sort(),
      [
        "availability",
        "courseTestimonials",
        "intakeApplications",
        "intakeDecisions",
        "intakeReviews",
        "intakeSettings",
        "intakeStageEmails",
        "savedAnswers",
        "termRankings",
      ],
    );
  });
});
