/**
 * Rules tests for APPLICATION ROWS: `courseApplications` is read in the
 * browser by admins alone.
 *
 * A row carries, beside what the applicant wrote, what staff write about
 * them: reviewer notes, a suggested group and facilitator, who decided, when,
 * and the reason. A rule reads a whole document, so a browser read of the row
 * would hand over every one of those fields. The person's own application
 * reaches them through `GET /api/courses/runs/[runId]/applications/mine`,
 * which sends what is theirs (`projectCourseApplicationForOwner`, held by
 * `tests/course-own-application.test.mjs`), and reviewers read through the
 * reviewer route. So the rule is `isAdmin()` and nothing else.
 *
 * EVERY ROW HERE IS SEEDED WITH EVERY STAFF FIELD, and each account asks for
 * ITS OWN: a pending account, a refused one, a member, committee the SU does
 * not recognise, SU-recognised committee, an appointed admissions reviewer,
 * and a member holding each of the eight permission keys. Each is refused the
 * document by `get`, and every list that names their own uid, with or without
 * the run. An admin reads any row and the run's list. Signed out is refused.
 *
 * An admin's read branch is resource-independent, so testing as an admin
 * alone would pass whatever the owner's half of the rule said: every case but
 * the admin's runs as the owner of the row.
 *
 * ## Mutation check (restore byte for byte afterwards)
 *
 *  1. Put back `|| (isSignedIn() && resource.data.uid == request.auth.uid)`
 *     on the read -> every owner's `get` and own-uid list goes red.
 *  2. Replace `isAdmin()` with `isSignedIn()` -> the same, and the other
 *     person's row too.
 *  3. Replace `isAdmin()` with `false` -> the admin's two reads go red.
 *
 * Namespace: `course-applications-admin-read` (see `getTestEnv`: one project
 * id per file).
 */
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
  await getTestEnv("course-applications-admin-read");
});
after(cleanup);
afterEach(clearData);

const RUN = "run-admin-read";

const PERMISSION_KEYS = [
  "draftNewsletter",
  "approveNewsletter",
  "draftEvent",
  "approveEvent",
  "draftCourse",
  "approveCourse",
  "manageMembership",
  "circulateWorksheet",
];

/** Every account that is not an admin, each with the user document that makes it one. */
const OWNERS = [
  ["pending", { role: "pending" }],
  ["rejected", { role: "rejected" }],
  ["member", { role: "member" }],
  ["committee", { role: "committee", suRecognised: false }],
  ["sucommittee", { role: "committee", suRecognised: true }],
  ["reviewer", { role: "member", admissionsReviewer: true }],
  ...PERMISSION_KEYS.map((key) => [`holds-${key}`, { role: "member", permissions: { [key]: true } }]),
];

/** A row in the shape the routes write it, with every field staff write about the applicant. */
function rowFor(uid) {
  return {
    runId: RUN,
    courseId: "course-admin-read",
    uid,
    email: `${uid}@example.com`,
    displayName: `Applicant ${uid}`,
    answers: { q_why: "Because it matters to me." },
    facilitatorPreferenceUids: [],
    availability: "Tuesdays 18:00",
    status: "rejected",
    paidMembershipAtApply: false,
    createdAt: new Date("2026-11-02T12:00:00Z"),
    updatedAt: new Date("2026-11-09T12:00:00Z"),
    reviewerNotes: "A note a reviewer wrote about this applicant.",
    reviewerPreferredGroupId: "group-admin-read",
    reviewerPreferredFacilitatorUid: "facilitator-admin-read",
    decidedByUid: "admin1",
    decidedAt: new Date("2026-11-09T12:00:00Z"),
    decidedReason: "The reason written when it was decided.",
  };
}

async function seedCast() {
  await seedUser("admin1", { role: "admin" });
  for (const [uid, data] of OWNERS) await seedUser(uid, data);
  await seed(async (db) => {
    for (const uid of ["admin1", ...OWNERS.map(([uid]) => uid)]) {
      await db.collection("courseApplications").doc(`${RUN}__${uid}`).set(rowFor(uid));
    }
  });
}

describe("courseApplications: read in the browser by admins alone", () => {
  it("each owner is refused their own row, by get and by every list on their own uid", async () => {
    await seedCast();
    for (const [uid] of OWNERS) {
      const db = await asUser(uid);
      const rows = db.collection("courseApplications");
      await assertFails(rows.doc(`${RUN}__${uid}`).get());
      await assertFails(rows.where("uid", "==", uid).get());
      await assertFails(rows.where("runId", "==", RUN).where("uid", "==", uid).get());
      // And nobody else's.
      await assertFails(rows.doc(`${RUN}__admin1`).get());
      await assertFails(rows.where("runId", "==", RUN).get());
    }
  });

  it("an admin reads any row and the run's list", async () => {
    await seedCast();
    const db = await asUser("admin1");
    await assertSucceeds(db.collection("courseApplications").doc(`${RUN}__member`).get());
    await assertSucceeds(db.collection("courseApplications").doc(`${RUN}__admin1`).get());
    await assertSucceeds(db.collection("courseApplications").where("runId", "==", RUN).get());
  });

  it("signed out is refused, and nobody writes a row from a browser, an admin included", async () => {
    await seedCast();
    const anon = await asAnon();
    await assertFails(anon.collection("courseApplications").doc(`${RUN}__member`).get());
    await assertFails(anon.collection("courseApplications").where("uid", "==", "member").get());
    for (const uid of ["member", "admin1"]) {
      const db = await asUser(uid);
      const own = db.collection("courseApplications").doc(`${RUN}__${uid}`);
      await assertFails(own.update({ reviewerNotes: "" }));
      await assertFails(own.set(rowFor(uid)));
      await assertFails(own.delete());
    }
  });
});
