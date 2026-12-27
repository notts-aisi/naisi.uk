/**
 * "SEND n NOW" STOPS IN TIME (run via `npm test`).
 *
 * As email by stage does, the press has a time budget inside the request (the same constant's value, a clock
 * passed in so a test can move it), the route sets `maxDuration` as its neighbours do, and the answer says how
 * many were sent and how many are left. Applications it did not reach stay ready to send, and the next press
 * sends them. An ordinary batch is unchanged: no `left` key at all.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS_OUT, INTAKE, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const made = makeWorld("__intakeSendAllBudget");
const { world, reset, lib, formRoute } = made;
const sendAllLib = await lib("applications", "intakes", "decide", "sendAll.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const stageModel = await lib("applications", "intakes", "stageEmail", "model.ts");
const sendAllRoute = await formRoute("programmes", "[programmeId]", "decide", "send-all");

const UIDS = ["cora", "dina", "eli", "fay", "gus"];
const NAMES = { cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss", fay: "Fay Lund", gus: "Gus Rowe" };
for (const uid of UIDS) CAST[uid] = session(uid, "member", false, NAMES[uid]);

const sentApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: new Date("2027-01-13T10:00:00Z"),
  afterDeadline: false, createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-13T10:00:00Z"),
});

function fresh() {
  const base = applySeed();
  for (const uid of UIDS) {
    base[appPath(uid)] = sentApp(uid);
    base[`users/${uid}`] = userDoc(CAST[uid]);
  }
  base[settingsPath(INTAKE)] = {
    termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
    emailTests: { accept: { byUid: "zach", at: new Date(), wording: testLib.outcomeWordingFingerprint("accept", { outcomeWording: {} }) } },
  };
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  reset(base);
}

const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
async function decideAll() {
  for (const uid of UIDS) assert.equal((await storeLib.changeDecision(world.db, CAST.tess, TERM, INTAKE, uid, accept, new Date())).ok, true, uid);
}

/** A clock that moves by `step` milliseconds each time it is read. */
const movingClock = (step) => {
  let now = 0;
  return () => {
    const read = now;
    now += step;
    return read;
  };
};

describe("send n now stops in time", () => {
  test("the budget is the one email by stage uses", () => {
    assert.equal(stageModel.STAGE_SEND_BUDGET_MS, 200_000);
    const source = readFileSync(join(ROOT, "src/lib/applications/intakes/decide/sendAll.ts"), "utf8");
    assert.match(source, /STAGE_SEND_BUDGET_MS/);
  });

  test("a press that runs out of time sends what it reached, says how many are left, and the next press sends them", async () => {
    fresh();
    await decideAll();
    // Each read of the clock is 90 seconds later: the first row goes (0), the second (90s), the third is past the 200s budget.
    const first = await sendAllLib.sendAllReady(world.db, CAST.tess, TERM, INTAKE, null, new Date(), movingClock(90_000));
    assert.equal(first.ok, true);
    assert.equal(first.value.sent, 2);
    assert.equal(first.value.left, 3);
    assert.equal(world.mail.length, 2);
    const sentCount = UIDS.filter((uid) => world.db.read(appPath(uid)).result?.outcome === "accept").length;
    assert.equal(sentCount, 2);
    // Nothing is sent twice: the next press, on a clock that does not run out, sends the rest and nobody again.
    const second = await sendAllLib.sendAllReady(world.db, CAST.tess, TERM, INTAKE, null, new Date(), () => 0);
    assert.equal(second.value.sent, 3);
    assert.ok(!("left" in second.value), "an ordinary batch has no left");
    assert.equal(world.mail.length, 5);
    assert.equal(new Set(world.mail.map((m) => m.to)).size, 5);
  });

  test("an ordinary batch is unchanged: its answer has no `left` key", async () => {
    fresh();
    await decideAll();
    const done = await sendAllLib.sendAllReady(world.db, CAST.tess, TERM, INTAKE, null, new Date());
    assert.equal(done.value.sent, 5);
    assert.deepEqual(Object.keys(done.value).sort(), ["emailed", "firstRefusal", "notEmailed", "sent", "skipped", "untested"]);
  });

  test("the ones that were never going to go are not counted as left", async () => {
    fresh();
    await decideAll();
    // Two decided kinds that are not tested stay where they were whatever the time.
    await storeLib.changeDecision(world.db, CAST.tess, TERM, INTAKE, "gus", { kind: "decide", outcome: "not-this-time", message: "", bookingLink: "", suggestedIntakeId: null }, new Date());
    const first = await sendAllLib.sendAllReady(world.db, CAST.tess, TERM, INTAKE, null, new Date(), movingClock(150_000));
    assert.equal(first.value.sent, 1);
    // Four are tested and one is not: what was sent and what is left are exactly the four, so the untested one is neither.
    assert.equal(first.value.sent + first.value.left, 4);
    assert.equal(world.db.read(appPath("gus")).result, undefined);
  });

  test("the route sets maxDuration as its neighbours do", () => {
    assert.equal(sendAllRoute.maxDuration, 290);
    const stage = readFileSync(join(ROOT, "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/send/route.ts"), "utf8");
    assert.equal(/export const maxDuration = (\d+);/.exec(stage)[1], "290");
  });

  test("the screen says it as the owner asked", () => {
    const screen = readFileSync(join(ROOT, "src/features/applications/intakeReview/ReadyToSendScreen.tsx"), "utf8");
    assert.match(screen, /`Sent \$\{done\.sent\}\. \$\{done\.left\} are left: press Send again\.`/);
  });
});
