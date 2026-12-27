/**
 * AN OUTCOME EMAIL IS ONLY SENT FOR A DECISION THAT STILL STANDS (run via `npm test`).
 *
 * The claim on a decision's email marker is made in its own transaction, and
 * is refused there when the decision it was planned for has changed since:
 *
 * 1. THE RACE: a send's email fails and its claim is let go; "Send the email
 *    again" plans; an admin's reversal commits; the delivery then runs. It
 *    sends nothing, says the decision has changed, and the reversal's own
 *    email is the last word.
 * 2. The same window between any send's commit and its own delivery, for a
 *    reversal that is itself reversed by a newer one, and for an invitation.
 * 3. Once an email has gone its claim is never let go: a finish write that
 *    fails twice is logged by account id, the person counts as emailed, and a
 *    later press cannot send it again.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS_OUT, INTAKE, TERM, appPath, applySeed, settingsPath, OWN_A } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeEmailStands");
const { world, reset, lib } = made;
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const resendLib = await lib("applications", "intakes", "decide", "resend.ts");
const reverseLib = await lib("applications", "intakes", "decide", "reverse.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const markerLib = await lib("applications", "intakes", "decide", "emailMarker.ts");

CAST.cora = session("cora", "member", false, "Cora Hale");
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
const as = (uid) => CAST[uid];
const decisionPath = (uid) => `intakeDecisions/${TERM}__${INTAKE}__${uid}`;
const KINDS = ["accept", "lets-talk", "another-course", "invitation", "not-this-time", "reversal", "second-place"];
const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };

function seed() {
  const base = applySeed();
  const emailTests = {};
  for (const kind of KINDS) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  base[settingsPath(INTAKE)] = { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
  base[appPath("bea")] = {
    termId: TERM, intakeId: INTAKE, uid: "bea", courseId: null, email: "bea@example.com", displayName: "Bea Lindqvist", via: "form",
    stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1),
  };
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  return base;
}
const GOOD = { reason: "We told them the wrong thing", message: "Hello Bea, we got that wrong." };
const sendAccept = async () => {
  await storeLib.changeDecision(world.db, as("tess"), TERM, INTAKE, "bea", accept, t(5));
  return sendLib.sendDecision(world.db, as("tess"), TERM, INTAKE, "bea", { message: "" }, t(6));
};
const deliver = (sent, actor = "tess") => sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, "bea", sent.value);

describe("1. the race", () => {
  test("a send-again that planned before a reversal committed sends nothing, and the reversal's email stands", async () => {
    reset(seed());
    const sent = await sendAccept();
    assert.equal(sent.ok, true, JSON.stringify(sent));
    world.mailFate = () => "fail";
    assert.equal((await deliver(sent)).emailed, false, "the first email does not go");
    world.mailFate = null;
    assert.equal(world.mail.length, 0);
    // "Send the email again" plans (the planning transaction is the first half of resend); the reversal commits; the delivery then runs.
    const planned = structuredClone({ ...sent, value: { ...sent.value } });
    const reversed = await reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "bea", GOOD, t(8));
    assert.equal(reversed.ok, true, JSON.stringify(reversed));
    const late = await deliver(planned);
    assert.deepEqual([late.emailed, late.why], [false, sendLib.DECISION_CHANGED_SINCE]);
    assert.equal(world.mail.length, 0, "no place was announced after the reversal");
    assert.equal(world.db.read(decisionPath("bea")).emails.s0_0.claimedAt, undefined, "nothing was claimed");
    assert.equal((await deliver(reversed, "zach")).emailed, true);
    assert.equal(world.mail.length, 1);
    assert.match(JSON.stringify(world.mail[0]), /got that wrong/);
    // The real route through resend refuses too: there is nothing sent to send again.
    assert.equal((await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea")).ok, false);
  });

  test("a send whose delivery runs after its own reversal sends nothing, and a reversal that has been superseded sends nothing", async () => {
    reset(seed());
    const sent = await sendAccept();
    const reversed = await reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "bea", GOOD, t(8));
    assert.equal((await deliver(sent)).why, sendLib.DECISION_CHANGED_SINCE);
    // A new decision, sent and reversed again: the first reversal's marker is no longer the latest.
    await storeLib.changeDecision(world.db, as("tess"), TERM, INTAKE, "bea", accept, t(9));
    const again = await sendLib.sendDecision(world.db, as("tess"), TERM, INTAKE, "bea", { message: "" }, t(10));
    assert.equal(again.ok, true, JSON.stringify(again));
    const second = await reverseLib.reverseDecision(world.db, as("zach"), TERM, INTAKE, "bea", GOOD, t(11));
    assert.equal(second.ok, true, JSON.stringify(second));
    assert.equal((await deliver(reversed, "zach")).why, sendLib.DECISION_CHANGED_SINCE);
    assert.equal((await deliver(second, "zach")).emailed, true);
    assert.equal(world.mail.length, 1);
  });

  test("a send that still stands is claimed and sent once, as before", async () => {
    reset(seed());
    const sent = await sendAccept();
    assert.equal((await deliver(sent)).emailed, true);
    assert.equal((await deliver(sent)).emailed, false);
    assert.equal(world.mail.length, 1);
  });

  test("the claim answers for a decision with no result left, and for a marker it cannot read", async () => {
    reset(seed());
    const sent = await sendAccept();
    world.db.poke(appPath("bea"), { result: null });
    assert.equal((await deliver(sent)).why, sendLib.DECISION_CHANGED_SINCE);
    reset(seed());
    const odd = await sendAccept();
    odd.value.marker = "emails.nonsense";
    assert.equal((await deliver(odd)).why, sendLib.DECISION_CHANGED_SINCE);
    assert.equal(world.mail.length, 0);
  });
});

describe("3. once an email has gone its claim is never let go", () => {
  test("a finish write that fails twice is logged by account id, the person counts as emailed, and the email is never sent again", async () => {
    reset(seed());
    const sent = await sendAccept();
    const ref = world.db.collection("intakeDecisions").doc(`${TERM}__${INTAKE}__bea`);
    const logged = [];
    const originalError = console.error;
    console.error = (...args) => logged.push(args);
    let failing = 0;
    const realCollection = world.db.collection;
    world.db.collection = (name) => {
      const collection = realCollection.call(world.db, name);
      const realDoc = collection.doc.bind(collection);
      collection.doc = (...args) => {
        const doc = realDoc(...args);
        const update = doc.update;
        doc.update = (data, ...rest) => {
          if (data && Object.keys(data).some((key) => key.endsWith(".doneAt"))) {
            failing += 1;
            return Promise.reject(new Error("the write failed"));
          }
          return update(data, ...rest);
        };
        return doc;
      };
      return collection;
    };
    try {
      const done = await deliver(sent);
      assert.deepEqual([done.emailed, done.why], [true, null]);
    } finally {
      world.db.collection = realCollection;
      console.error = originalError;
    }
    assert.equal(failing, 2, "tried twice");
    assert.ok(logged.some((args) => args.some((arg) => arg === "bea")), "logged by account id");
    assert.equal(JSON.stringify(logged).includes("bea@example.com"), false, "never an address");
    const marker = world.db.read(decisionPath("bea")).emails.s0_0;
    assert.equal(marker.outcome, "went");
    assert.ok(marker.claimedAt, "the claim stays");
    // Even after the claim is old enough to be taken over, a marked claim is not.
    const later = await markerLib.claimEmailResult(world.db, ref, "emails.s0_0", new Date(Date.now() + 3_600_000));
    assert.equal(later, "taken");
    assert.equal((await deliver(sent)).emailed, false);
    assert.equal(world.mail.length, 1);
  });
});
