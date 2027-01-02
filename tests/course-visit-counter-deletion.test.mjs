/**
 * The person's own counter of changes to their sessions on a run
 * (`courseNudges/emailrate__visitperson__<run>__<uid>`, claimed by their own
 * swap and by staff arranging or calling off a visit:
 * `src/lib/courses/visit/limits.ts`) goes with their account:
 * `deleteAccountCascade` in `src/lib/firestore/accountDeletion.ts`, EXECUTED.
 * The counter holds the run and the uid in its key and no field of either,
 * so the sweep reaches it from the person's places, in the batch that
 * deletes them. The run's destroy taking it with the run is held in
 * `tests/course-four-choices-pages.test.mjs`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 * Faked: `firebase-admin/firestore` (sentinels the cascade store can
 * interpret) and `server-only`. The cascade is the real one.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CASCADE_FIRESTORE_STUB, makeCascadeDb } from "./lib/cascadeStore.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["firebase-admin/firestore", CASCADE_FIRESTORE_STUB],
    ["next/server", "export class NextResponse { static json(body, init) { return { body, status: (init && init.status) || 200 }; } }"],
    ["@/lib/firebase/admin", "export function getAdminDb() { throw new Error('not used here'); }\nexport function getAdminStorage() { return null; }"],
    ["@/lib/firebase/session", "export async function getCurrentUser() { return null; }"],
    ["@/lib/firebase/impersonation", "export async function assertNotImpersonating() { return null; }"],
  ]),
});
const { deleteAccountCascade } = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const { visitPersonKey } = await loadTs(join("lib", "courses", "visit", "personCounter.ts"));
const auth = { async deleteUser() {}, async revokeRefreshTokens() {} };

const AT = new Date("2027-03-17T09:15:00Z");
const counterPath = (runId, uid) => `courseNudges/emailrate__${visitPersonKey(runId, uid)}`;
const counter = (runId, uid) => ({ kind: "staff-email-throttle", key: visitPersonKey(runId, uid), windowStartAt: AT, count: 3, updatedAt: AT });
const place = (runId, uid, status = "active") => ({ runId, uid, role: "learner", status, groupId: null });

function seed() {
  return {
    "users/rin": { uid: "rin", role: "member" },
    // A register on each run, as a run under way has: the sweep clears the person's lines from them before it deletes their places.
    "courseAttendance/run-one__g1__w01__1": { runId: "run-one", groupId: "g1", weekNumber: 1, occurrence: 1, records: { ola: "present" } },
    "courseAttendance/run-two__g2__w01__1": { runId: "run-two", groupId: "g2", weekNumber: 1, occurrence: 1, records: {} },
    // Rin holds a place on two runs, one of them left, and has changed sessions on both.
    "courseEnrolments/run-one__rin": place("run-one", "rin"),
    "courseEnrolments/run-two__rin": place("run-two", "rin", "withdrawn"),
    [counterPath("run-one", "rin")]: counter("run-one", "rin"),
    [counterPath("run-two", "rin")]: counter("run-two", "rin"),
    // Somebody else on the same run, and a staff member's own counter of presses.
    "courseEnrolments/run-one__ola": place("run-one", "ola"),
    [counterPath("run-one", "ola")]: counter("run-one", "ola"),
    "courseNudges/emailrate__visitpresser__rin": { kind: "staff-email-throttle", key: "visitpresser__rin", windowStartAt: AT, count: 1, updatedAt: AT },
  };
}

describe("deleting an account", () => {
  test("deletes the person's own counter on every run they hold a place on, in the batch that deletes their places, and nobody else's", async () => {
    const db = makeCascadeDb(seed());
    db.recursiveDelete = async (ref) => ref.delete();
    const summary = await deleteAccountCascade(auth, db, "rin");
    assert.equal(summary.courseEnrolmentsDeleted, 2);
    assert.equal(db.read(counterPath("run-one", "rin")), undefined);
    assert.equal(db.read(counterPath("run-two", "rin")), undefined);
    assert.ok(db.read(counterPath("run-one", "ola")), "another person's counter on the same run stays");
    assert.ok(db.read("courseNudges/emailrate__visitpresser__rin"), "a counter of somebody's presses as staff is not this one");
    const batch = db.batches.find((paths) => paths.includes("courseEnrolments/run-one__rin"));
    assert.ok(batch, "the places were deleted in a batch");
    for (const path of [counterPath("run-one", "rin"), counterPath("run-two", "rin"), "courseEnrolments/run-two__rin"]) assert.ok(batch.includes(path), path);
  });

  test("a person who never changed a session: the sweep deletes their places and nothing else of the collection", async () => {
    const plain = seed();
    delete plain[counterPath("run-one", "rin")];
    delete plain[counterPath("run-two", "rin")];
    const db = makeCascadeDb(plain);
    db.recursiveDelete = async (ref) => ref.delete();
    const summary = await deleteAccountCascade(auth, db, "rin");
    assert.equal(summary.courseEnrolmentsDeleted, 2);
    assert.ok(db.read(counterPath("run-one", "ola")));
  });
});
