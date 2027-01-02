/**
 * Rules tests for `courseLookedAt` (one document per member of staff per
 * course run: when they last looked at each view of the course's Feedback
 * tab). Shut to every browser, an admin's and the course's lead's included:
 * it is written only by the beacon route on the Admin SDK, deleted only with
 * the account or the run's destroy, and read only on the server by the tab's
 * pages, for the reader's own record. A browser able to write one could
 * change what the tab marks as new for somebody else.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { asAnon, asUser, assertFails, assertSucceeds, cleanup, clearData, getTestEnv, seed, seedUser } from "../lib/harness.mjs";

before(async () => {
  await getTestEnv("course-looked-at");
});
after(cleanup);
afterEach(clearData);

async function seedCast() {
  await seedUser("admin1", { role: "admin" });
  await seedUser("lead", { role: "committee", suRecognised: true });
  await seedUser("committee1", { role: "committee", suRecognised: false });
  await seedUser("facilitator", { role: "member" });
  await seedUser("member1", { role: "member" });
  await seedUser("pending1", { role: "pending" });
}

const EVERYONE = ["admin1", "lead", "committee1", "facilitator", "member1", "pending1"];

const RUN = "tech-safety-spring-2027__run00004";
const at = new Date("2027-02-17T12:00:00Z");
const recordOf = (uid) => ({ runId: RUN, uid, feedback: { participants: at, facilitators: at }, updatedAt: at });

async function seedRecords() {
  await seed(async (db) => {
    for (const uid of ["admin1", "lead"]) await db.collection("courseLookedAt").doc(`${RUN}__${uid}`).set(recordOf(uid));
  });
}

describe("courseLookedAt: shut to every browser", () => {
  it("nobody reads one or lists them, its own reader, an admin and the lead included, nor anybody signed out", async () => {
    await seedCast();
    await seedRecords();
    // The control: the document is there, and an admin's session is served a
    // read only an admin may make, so the refusals below are this block's.
    await seed(async (unruled) => {
      assert.equal((await unruled.collection("courseLookedAt").doc(`${RUN}__lead`).get()).exists, true);
    });
    await assertSucceeds((await asUser("admin1")).collection("users").doc("member1").get());
    for (const uid of EVERYONE) {
      const db = await asUser(uid);
      await assertFails(db.collection("courseLookedAt").doc(`${RUN}__${uid}`).get());
      await assertFails(db.collection("courseLookedAt").doc(`${RUN}__lead`).get());
      await assertFails(db.collection("courseLookedAt").get());
      await assertFails(db.collection("courseLookedAt").where("uid", "==", uid).get());
      await assertFails(db.collection("courseLookedAt").where("runId", "==", RUN).get());
    }
    const anon = await asAnon();
    await assertFails(anon.collection("courseLookedAt").doc(`${RUN}__lead`).get());
    await assertFails(anon.collection("courseLookedAt").where("runId", "==", RUN).get());
  });

  it("nobody writes one: not their own, not another's, not a change to a look, not a delete", async () => {
    await seedCast();
    await seedRecords();
    for (const uid of EVERYONE) {
      const db = await asUser(uid);
      await assertFails(db.collection("courseLookedAt").doc(`${RUN}__${uid}`).set(recordOf(uid)));
      await assertFails(db.collection("courseLookedAt").doc(`${RUN}__lead`).update({ "feedback.participants": new Date("2030-01-01T00:00:00Z") }));
      await assertFails(db.collection("courseLookedAt").doc(`${RUN}__admin1`).delete());
    }
    const anon = await asAnon();
    await assertFails(anon.collection("courseLookedAt").doc(`${RUN}__anon`).set(recordOf("anon")));
    await assertFails(anon.collection("courseLookedAt").doc(`${RUN}__lead`).delete());
  });
});
