/**
 * Rules tests for `intakeSettings/{termId}__{intakeId}`: what the course hub
 * never reads about one intake of a term whose courses each take their own
 * applications (src/lib/applications/intakes/model.ts). Its timeline, how its
 * applications are reviewed, its email tests and the wording of its outcome
 * emails.
 *
 * It is `allow read, write: if false`. Routes on the Admin SDK are the only
 * readers and writers, so what is pinned is that NO browser reaches it, as
 * every hat a rule could tell apart, the admin and the intake's own lead
 * included: an admin who could write it from a browser could skip the
 * route's checks, and a lead who could read it would read wording and tests
 * an admin keeps.
 *
 * The ids are the real shape the writer mints (`${termId}__${intakeId}`), so
 * a rule that leaked would leak to exactly these requests.
 *
 * ## Mutation check
 *
 *  1. `allow read: if isAdmin();` on the block → the read test goes red for
 *     the admin and stays green for everybody else.
 *  2. The block deleted → everything stays GREEN, because the collection then
 *     falls to deny-by-default. The block is written out for the day a
 *     wildcard is added above it, as the admissions blocks are.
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
  await getTestEnv("intake-settings");
});
after(cleanup);
afterEach(clearData);

const TERM_ID = "spring-2027__t3rm0001";
const INTAKE_ID = "agi-strategy-fellowship-k2p9";
const SETTINGS_ID = `${TERM_ID}__${INTAKE_ID}`;

async function seedCast() {
  await seedUser("admin1", { role: "admin" });
  // SU-recognised committee: the bar an intake's lead and reviewers stand behind.
  await seedUser("lead", { role: "committee", suRecognised: true, admissionsReviewer: true });
  await seedUser("committee1", { role: "committee" });
  await seedUser("approver", { role: "member", permissions: { approveCourse: true } });
  await seedUser("member1", { role: "member" });
  await seedUser("pending1", { role: "pending" });
}

const HATS = ["admin1", "lead", "committee1", "approver", "member1", "pending1"];

const SETTINGS = {
  termId: TERM_ID,
  intakeId: INTAKE_ID,
  timeline: { phases: [{ id: "reading", name: "Reading groups", colour: "programme" }], weeks: [] },
  reviewMode: "everyone",
  reviewsNeeded: 2,
  batches: [],
  emailTests: {},
  outcomeWording: { accept: { subject: "A place on the fellowship", body: "We would like to offer you a place." } },
  questionsLockedAt: null,
  createdAt: new Date("2026-12-01T12:00:00Z"),
  updatedAt: new Date("2026-12-01T12:00:00Z"),
};

async function seedSettings() {
  await seed(async (db) => {
    await db.collection("intakeSettings").doc(SETTINGS_ID).set(SETTINGS);
  });
}

describe("intakeSettings: shut to every browser", () => {
  it("nobody reads one or lists them: an admin and the intake's lead included", async () => {
    await seedCast();
    await seedSettings();
    // The control: the document is there, and an admin's session is served a
    // read an admin may make, so the refusals below are this block's.
    await seed(async (unruled) => {
      assert.equal((await unruled.collection("intakeSettings").doc(SETTINGS_ID).get()).exists, true);
    });
    await assertSucceeds((await asUser("admin1")).collection("users").doc("member1").get());
    for (const uid of HATS) {
      const db = await asUser(uid);
      await assertFails(db.collection("intakeSettings").doc(SETTINGS_ID).get());
      await assertFails(db.collection("intakeSettings").where("termId", "==", TERM_ID).get());
      await assertFails(db.collection("intakeSettings").get());
    }
    await assertFails((await asAnon()).collection("intakeSettings").doc(SETTINGS_ID).get());
  });

  it("nobody writes one: not a new one, not an edit, not a delete, an admin included", async () => {
    await seedCast();
    await seedSettings();
    for (const uid of HATS) {
      const db = await asUser(uid);
      await assertFails(db.collection("intakeSettings").doc(`${TERM_ID}__new-${uid}`).set(SETTINGS));
      await assertFails(db.collection("intakeSettings").doc(SETTINGS_ID).update({ reviewsNeeded: 1 }));
      await assertFails(db.collection("intakeSettings").doc(SETTINGS_ID).set({ ...SETTINGS, reviewMode: "batches" }));
      await assertFails(db.collection("intakeSettings").doc(SETTINGS_ID).delete());
    }
    await assertFails((await asAnon()).collection("intakeSettings").doc(SETTINGS_ID).set(SETTINGS));
  });
});
