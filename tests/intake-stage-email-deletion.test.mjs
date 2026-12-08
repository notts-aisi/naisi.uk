/**
 * EMAIL BY STAGE: A DELETED ACCOUNT AND A DESTROYED TERM, executed (run via `npm test`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * A stage email's record names people by account id: who it was sent to
 * (`recipientUids` and a claim under `claims.<uid>`) and who sent and tested
 * it. Held here:
 *
 * 1. Deleting an account takes its name off every record that names it, as a
 *    recipient and as the sender, and leaves the words, the counts and every
 *    other person's claim exactly as they were; every other document planted
 *    is compared with what was planted.
 * 2. The count of those goes into the summary, and is held back from what a
 *    person deleting their own account is sent (`account-self-deletion-answer`).
 * 3. Destroying a term deletes every stage email of it, and counts them, and
 *    leaves another term's exactly as it was.
 * 4. An account id that a claim could not be filed under changes nothing.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CASCADE_FIRESTORE_STUB, makeCascadeDb } from "./lib/cascadeStore.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { INTAKE, INTAKE_TWO, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";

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
const deletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const { normalizeAdmissionRound } = await loadTs(join("lib", "firestore", "admissionRounds.ts"));

const auth = { async deleteUser() {}, async revokeRefreshTokens() {} };
const OTHER_TERM = "summer-2027__s0mmer01";
const WORDS = { subject: "Three days left", body: "Hi {first name}, pick up where you left off." };
const FP = "a".repeat(64);
const claim = (done = true) => ({ claimedAt: new Date("2027-01-14T10:00:00Z"), ...(done ? { doneAt: new Date("2027-01-14T10:00:05Z") } : {}) });

const record = (over = {}) => ({
  termId: TERM, intakeId: INTAKE, group: "started", ...WORDS,
  test: { byUid: "tess", at: new Date("2027-01-14T09:00:00Z"), fingerprint: FP },
  sentByUid: "tess", sentAt: new Date("2027-01-14T10:00:00Z"), sentCount: 2,
  recipientUids: ["amara", "dev"], claims: { amara: claim(), dev: claim() }, ...over,
});

function world(over = {}) {
  return {
    [`admissionRounds/${TERM}`]: termDoc({ programmes: { [INTAKE]: intakeEntry({ applications: "closed" }), [INTAKE_TWO]: intakeEntry({ applications: "draft" }) } }),
    // Amara is a person it was sent to.
    "intakeStageEmails/to-amara": record(),
    // Amara is the person who tested and sent it.
    "intakeStageEmails/by-amara": record({ test: { byUid: "amara", at: new Date(), fingerprint: FP }, sentByUid: "amara", recipientUids: ["dev"], claims: { dev: claim() } }),
    // Amara only tested it: nothing was sent.
    "intakeStageEmails/tested-by-amara": record({ test: { byUid: "amara", at: new Date(), fingerprint: FP }, sentByUid: null, sentAt: null, sentCount: 0, recipientUids: [], claims: {} }),
    // Nobody of hers.
    "intakeStageEmails/others": record({ recipientUids: ["dev"], claims: { dev: claim() } }),
    // Another term's, to her as well.
    [`intakeStageEmails/summer`]: record({ termId: OTHER_TERM, intakeId: "agi" }),
    "users/amara": { uid: "amara", role: "member", displayName: "Amara Okafor" },
    "users/dev": { uid: "dev", role: "member", displayName: "Dev Patel" },
    ...over,
  };
}

describe("deleting an account that an email by stage names", () => {
  test("takes the name off every record that has it, and every other document is as planted", async () => {
    const seeded = world();
    const db = makeCascadeDb(seeded);
    db.recursiveDelete = async (ref) => ref.delete();
    const summary = await deletion.deleteAccountCascade(auth, db, "amara");
    assert.equal(summary.warning, undefined, "a clean teardown carries no warning");
    assert.equal(summary.intakeStageEmailNamesCleared, 4, "to-amara, by-amara, tested-by-amara and the summer one");

    const toAmara = db.read("intakeStageEmails/to-amara");
    assert.deepEqual(toAmara.recipientUids, ["dev"]);
    assert.deepEqual(Object.keys(toAmara.claims), ["dev"], "her claim is gone and dev's is not");
    assert.deepEqual([toAmara.subject, toAmara.body, toAmara.sentCount, toAmara.sentByUid], [WORDS.subject, WORDS.body, 2, "tess"], "the words and the sender are as they were");

    const byAmara = db.read("intakeStageEmails/by-amara");
    assert.equal(byAmara.sentByUid, null);
    assert.equal(byAmara.test.byUid, null);
    assert.deepEqual(byAmara.recipientUids, ["dev"]);
    assert.equal(byAmara.subject, WORDS.subject);

    assert.equal(db.read("intakeStageEmails/tested-by-amara").test.byUid, null);
    assert.deepEqual(db.read("intakeStageEmails/summer").recipientUids, ["dev"], "on every term");
    assert.deepEqual(db.read("intakeStageEmails/others"), seeded["intakeStageEmails/others"], "a record that names her is the only kind touched");
    assert.deepEqual(db.read("users/dev"), seeded["users/dev"]);
    assert.equal(db.has("users/amara"), false);
    assert.equal(db.has(`admissionRounds/${TERM}`), true);
  });

  test("an account named on nothing changes nothing, measured against a world that has some", async () => {
    const seeded = world({ "users/yusuf": { uid: "yusuf", role: "committee" } });
    const db = makeCascadeDb(seeded);
    db.recursiveDelete = async (ref) => ref.delete();
    const summary = await deletion.deleteAccountCascade(auth, db, "yusuf");
    assert.equal(summary.intakeStageEmailNamesCleared, 0);
    for (const path of Object.keys(seeded).filter((each) => each.startsWith("intakeStageEmails/"))) assert.deepEqual(db.read(path), seeded[path], path);
  });

  test("an account id that is not an id a claim can be filed under is not looked for, and changes nothing", async () => {
    const seeded = world();
    const db = makeCascadeDb(seeded);
    assert.equal(await deletion.clearIntakeStageEmailNames(db, "a.b"), 0);
    assert.equal(await deletion.clearIntakeStageEmailNames(db, ""), 0);
    assert.deepEqual(db.read("intakeStageEmails/to-amara"), seeded["intakeStageEmails/to-amara"]);
  });

  test("the count is its own field of the summary", async () => {
    const db = makeCascadeDb(world());
    assert.equal(await deletion.clearIntakeStageEmailNames(db, "amara"), 4);
    assert.equal(await deletion.clearIntakeStageEmailNames(db, "amara"), 0, "a second sweep finds nothing more to take off");
  });
});

describe("destroying a term that has emails by stage", () => {
  test("deletes each of the term's and counts them, and another term's is as it was", async () => {
    const seeded = world();
    const db = makeCascadeDb(seeded);
    const round = normalizeAdmissionRound(TERM, db.read(`admissionRounds/${TERM}`));
    const counts = await destroy.countRoundDestroyTargets(db, round);
    assert.equal(counts.intakeStageEmails, 4);
    let result = null;
    for (let pass = 0; pass < 10 && !result?.complete; pass += 1) {
      result = await destroy.destroyRoundCascade(db, TERM, round, { actorUid: "zach", actorName: "Zach Levin" });
    }
    assert.equal(result.complete, true);
    assert.equal(result.deleted.intakeStageEmails, 4);
    for (const path of ["to-amara", "by-amara", "tested-by-amara", "others"]) assert.equal(db.has(`intakeStageEmails/${path}`), false, path);
    assert.deepEqual(db.read("intakeStageEmails/summer"), seeded["intakeStageEmails/summer"]);
  });
});
