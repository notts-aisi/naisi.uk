/**
 * A PLACE ON A PER-COURSE TERM APPROVES A WAITING ACCOUNT (run via `npm test`).
 *
 * When a place is SENT on an intake (an accept) and when an invitation is ACCEPTED, an account that is still waiting
 * (`pending`) is approved in the same transaction, recorded where Autumn's form records it (`users/{uid}`:
 * `role`, `approvedAt`, `approvedBy`, and no `rejectedAt` or `rejectedBy`). Held here against a small in-memory
 * Firestore, as every kind of account:
 *
 * 1. A LEAD'S SEND approves it in the lead's name, and an admin's send in the admin's. (Autumn's form keeps
 *    allowing an admin's name alone: its own suite holds that.)
 * 2. AN ACCEPTED INVITATION approves it in the name of whoever sent the invitation, while they may still stand
 *    behind it: an admin, or this course's lead. Anybody else's name, and no name, approve nobody.
 * 3. A REJECTED ACCOUNT, and one already approved, are left exactly as they are; so is a send that is not a place.
 * 4. A RETRY is safe: the account's own role is the marker, so the second look finds nothing waiting.
 * 5. NOBODY IS EMAILED about the approval, and the old rule for the combined form is untouched.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { join as joinPath } from "node:path";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const made = makeWorld("__intakePlaceApproves", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() { return null; }\n" +
      "export async function getImpersonator() { return null; }\n" +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  [
    "@/lib/rateLimit",
    "export function rateLimit() { return { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, call, formRoute, lib } = made;
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const sendAllLib = await lib("applications", "intakes", "decide", "sendAll.ts");
const replyRoute = await formRoute("intakes", "[intakeId]", "application", "reply");

for (const [uid, role, name] of [
  ["pia", "pending", "Pia Novak"],
  ["wen2", "pending", "Wen Two"],
  ["cora", "member", "Cora Hale"],
]) CAST[uid] = session(uid, role, false, name);

const AT = new Date("2027-02-01T10:00:00Z");
const NAMES = { wen: "Wen Zhao", pia: "Pia Novak", rex: "Rex Lamb", bea: "Bea Lindqvist", wen2: "Wen Two" };
const sentApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: AT, afterDeadline: false, createdAt: AT, updatedAt: AT,
});
const tested = () => ({
  termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
  emailTests: Object.fromEntries(["accept", "not-this-time"].map((kind) => [kind, { byUid: "zach", at: new Date(), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }])),
});

function seed(over = {}) {
  const base = applySeed();
  for (const uid of ["wen", "pia", "rex", "bea", "wen2"]) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = tested();
  for (const uid of ["pia", "wen2", "cora"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  // Wen has confirmed her university email (the world's own leaves it unchecked); Wen Two has not.
  base["users/wen"].profile.uniEmailVerifiedAt = AT;
  base["users/wen2"].profile.uniEmailVerifiedAt = null;
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  return { ...base, ...over };
}
const fresh = (over) => reset(seed(over));

const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const notThis = { kind: "decide", outcome: "not-this-time", message: "", bookingLink: "", suggestedIntakeId: null };
const decideAndSend = async (actor, uid, change = accept) => {
  const decided = await storeLib.changeDecision(world.db, CAST[actor], TERM, INTAKE, uid, change, AT);
  assert.equal(decided.ok, true, JSON.stringify(decided));
  return sendLib.sendDecision(world.db, CAST[actor], TERM, INTAKE, uid, { message: "" }, AT);
};
const account = (uid) => world.db.read(`users/${uid}`);

describe("1. a place sent approves a waiting account", () => {
  test("the course's lead sends it, and it is approved in the lead's name, where the Approvals tab records it", async () => {
    fresh();
    assert.equal(account("wen").role, "pending");
    const sent = await decideAndSend("tess", "wen");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    const after = account("wen");
    assert.equal(after.role, "member");
    assert.equal(after.approvedBy, "tess");
    assert.ok(after.approvedAt instanceof Date);
    assert.ok(!("rejectedAt" in after) && !("rejectedBy" in after));
    // Nothing else of the account moved.
    assert.equal(after.displayName, "Wen Zhao");
    assert.equal(after.email, "wen@example.com");
    assert.equal(world.mail.length, 0, "the approval emails nobody; the place's own email is sent after, by the route");
  });

  test("who may approve is asked of the sender's own record in the transaction: a lead who has lost the standing approves nobody, and the place still goes", async () => {
    for (const lost of [{ role: "member" }, { suRecognised: false }]) {
      fresh();
      // The session still says what it said when the request began.
      world.db.poke("users/tess", lost);
      const sent = await decideAndSend("tess", "wen");
      assert.equal(sent.ok, true, JSON.stringify(sent));
      assert.equal(account("wen").role, "pending", JSON.stringify(lost));
      assert.ok(!("approvedBy" in account("wen")));
      assert.equal(world.db.read(appPath("wen")).result.outcome, "accept");
    }
  });

  test("an admin sends it, and it is approved in the admin's name", async () => {
    fresh();
    const sent = await decideAndSend("zach", "pia");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(account("pia").role, "member");
    assert.equal(account("pia").approvedBy, "zach");
  });

  test("a waiting account whose university email is NOT confirmed stays waiting: the place is sent, and the sender is told", async () => {
    fresh();
    assert.equal(account("wen2").role, "pending");
    const sent = await decideAndSend("tess", "wen2");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.accountStillWaiting, true);
    assert.equal(world.db.read(appPath("wen2")).result.outcome, "accept", "the place is sent exactly as before");
    assert.equal(account("wen2").role, "pending");
    assert.ok(!("approvedBy" in account("wen2")) && !("approvedAt" in account("wen2")));
    // A confirmed one carries no such mark.
    fresh();
    assert.equal((await decideAndSend("tess", "wen")).value.accountStillWaiting, undefined);
    assert.equal(account("wen").role, "member");
    // The screen's sentence, from what the route answered.
    const screen = (await import("node:fs")).readFileSync(joinPath(ROOT, "src/features/applications/intakeReview/ReadyToSendScreen.tsx"), "utf8");
    assert.match(screen, /account is still waiting, because their university email isn’t confirmed\. Approve them from Approvals once it is\./);
    const route = (await import("node:fs")).readFileSync(joinPath(ROOT, "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send/route.ts"), "utf8");
    assert.match(route, /accountStillWaiting: true/);
  });

  test("an approved member's account is not touched by a place", async () => {
    fresh();
    const before = JSON.stringify(account("bea"));
    assert.equal((await decideAndSend("tess", "bea")).ok, true);
    assert.equal(JSON.stringify(account("bea")), before);
  });

  test("a rejected account is left exactly as it is, and the place still goes", async () => {
    fresh();
    const before = JSON.stringify(account("rex"));
    assert.equal(account("rex").role, "rejected");
    assert.equal((await decideAndSend("tess", "rex")).ok, true);
    assert.equal(JSON.stringify(account("rex")), before);
  });

  test("a send that is not a place approves nobody", async () => {
    fresh();
    assert.equal((await decideAndSend("tess", "wen2", notThis)).ok, true);
    assert.equal(account("wen2").role, "pending");
    assert.ok(!("approvedBy" in account("wen2")));
  });

  test("a retry is safe: the account's own role is the marker", async () => {
    fresh();
    assert.equal((await decideAndSend("tess", "wen")).ok, true);
    const approvedAt = account("wen").approvedAt;
    // A second press is refused, and an admin sending again changes nothing about who approved it.
    const again = await sendLib.sendDecision(world.db, CAST.zach, TERM, INTAKE, "wen", { message: "" }, AT);
    assert.equal(again.ok, false);
    assert.equal(account("wen").approvedBy, "tess");
    assert.equal(account("wen").approvedAt, approvedAt);
  });
});

describe("1b. \"Send n now\" counts the accounts that stayed waiting", () => {
  test("a batch of a confirmed and an unconfirmed waiting account and an approved member says one stayed waiting", async () => {
    fresh();
    for (const uid of ["wen", "wen2", "bea"]) {
      const decided = await storeLib.changeDecision(world.db, CAST.tess, TERM, INTAKE, uid, accept, AT);
      assert.equal(decided.ok, true, JSON.stringify(decided));
    }
    const done = await sendAllLib.sendAllReady(world.db, CAST.tess, TERM, INTAKE, null, AT);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.value.sent, 3);
    assert.equal(done.value.stayedWaiting, 1);
    assert.equal(account("wen").role, "member");
    assert.equal(account("wen2").role, "pending");
    assert.equal(account("bea").role, "member");
  });

  test("a batch with none waiting carries no such key, and the screen says the sentence the owner chose", async () => {
    fresh();
    for (const uid of ["wen", "bea"]) assert.equal((await storeLib.changeDecision(world.db, CAST.tess, TERM, INTAKE, uid, accept, AT)).ok, true);
    const done = await sendAllLib.sendAllReady(world.db, CAST.tess, TERM, INTAKE, null, AT);
    assert.equal(done.value.sent, 2);
    assert.ok(!("stayedWaiting" in done.value));
    const screen = readFileSync(join(ROOT, "src/features/applications/intakeReview/ReadyToSendScreen.tsx"), "utf8");
    assert.match(screen, /`\$\{done\.stayedWaiting\} stayed waiting, see Approvals\.`/);
  });
});

describe("2. an invitation accepted approves a waiting account, in the sender's name", () => {
  const invitation = { outcome: "invitation", sentAt: AT, message: "", bookingLink: null, suggestedIntake: null };
  const plantInvitation = (uid, invitedByUid) =>
    world.db.seed(appPath(uid, INTAKE_TWO), {
      termId: TERM, intakeId: INTAKE_TWO, courseId: null, uid, email: `${uid}@example.com`, displayName: NAMES[uid], via: "invitation", stage: "started",
      answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false, createdAt: AT, updatedAt: AT, result: invitation, reply: null,
      ...(invitedByUid === undefined ? {} : { invitedByUid }),
    });
  const accept2 = (who) => call(who, replyRoute.POST, { roundId: TERM, intakeId: INTAKE_TWO }, { body: { answer: "accepted", reason: "" } });
  const open = () => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    // A run that has started: a draft run takes nobody.
    world.db.poke(`courseRuns/${RUN_TWO}`, { status: "running" });
  };

  test("accepted by a waiting account whose university email is NOT confirmed: the acceptance stands and the account stays waiting", async () => {
    fresh();
    open();
    world.db.poke("users/wen", { "profile.uniEmailVerifiedAt": null });
    plantInvitation("wen", "nadia");
    const done = await accept2("wen");
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(world.db.read(appPath("wen", INTAKE_TWO)).reply.answer, "accepted");
    assert.equal(account("wen").role, "pending");
    assert.ok(!("approvedBy" in account("wen")));
  });

  test("sent by the course's lead: approved in the lead's name", async () => {
    fresh();
    open();
    plantInvitation("wen", "nadia");
    const done = await accept2("wen");
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(account("wen").role, "member");
    assert.equal(account("wen").approvedBy, "nadia");
    assert.ok(account("wen").approvedAt instanceof Date);
    assert.equal(world.mail.length, 0);
  });

  test("sent by an admin: approved in the admin's name", async () => {
    fresh();
    open();
    plantInvitation("pia", "zach");
    assert.equal((await accept2("pia")).status, 200);
    assert.equal(account("pia").approvedBy, "zach");
  });

  test("sent by somebody who is not this course's lead, or by no recorded sender: nobody is approved, and the acceptance stands", async () => {
    for (const sender of ["tess", "cora", "nobody-such", undefined]) {
      fresh();
      open();
      plantInvitation("wen", sender);
      const done = await accept2("wen");
      assert.equal(done.status, 200, `${sender}: ${JSON.stringify(done.body)}`);
      assert.equal(account("wen").role, "pending", String(sender));
      assert.equal(world.db.read(appPath("wen", INTAKE_TWO)).reply.answer, "accepted");
    }
  });

  test("a rejected account that accepts is left as it is", async () => {
    fresh();
    open();
    plantInvitation("rex", "zach");
    const before = JSON.stringify(account("rex"));
    // A rejected account cannot even apply or reply: the gate turns it away, and nothing of it changes.
    const done = await accept2("rex");
    assert.equal(done.status, 403);
    assert.equal(JSON.stringify(account("rex")), before);
  });

  test("an approved member who accepts is not touched, and answering again changes nothing", async () => {
    fresh();
    open();
    plantInvitation("bea", "zach");
    const before = JSON.stringify(account("bea"));
    assert.equal((await accept2("bea")).status, 200);
    // Final: pressing again is refused, and nothing is approved a second time.
    assert.equal((await accept2("bea")).status, 409);
    assert.equal(JSON.stringify(account("bea")), before);
  });
});

describe("5. the combined form's rule is untouched", () => {
  test("Autumn's approval still names an admin alone, and nothing of it was edited here", () => {
    const source = readFileSync(join(ROOT, "src/lib/applications/accounts/approve.ts"), "utf8");
    assert.match(source, /approverSnap\.data\(\)\?\.role !== "admin"/);
    assert.match(source, /approver-not-admin/);
    const perCourse = readFileSync(join(ROOT, "src/lib/applications/intakes/accountApproval.ts"), "utf8");
    assert.doesNotMatch(perCourse, /from "[^"]*accounts\/approve"/, "the per-course approval does not reuse or change Autumn's");
  });
});
