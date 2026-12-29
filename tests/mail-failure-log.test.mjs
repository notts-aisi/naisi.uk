/**
 * A MAIL FAILURE IS LOGGED BY ITS CODE (run via `npm test`).
 *
 * A transport's error object and message can quote the address it refused. The three places that log a failed
 * applicant email (the confirmation on a send, an outcome email, an email by stage) log the error's code and
 * response code and the ids of what the email was about, and never the error or its message.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GROUPS_OUT, INTAKE, TERM, appPath, applySeed, settingsPath, OWN_A } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld, RUN, runDoc } from "./lib/handoverWorld.mjs";

const made = makeWorld("__mailFailureLog");
const { world, reset, lib } = made;
const failureLog = await lib("logging", "mailFailureCodes.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");

const ADDRESS = "someone-quoted@example.org";
const refusal = () => Object.assign(new Error(`550 5.1.1 <${ADDRESS}>: Recipient address rejected`), { code: "EENVELOPE", responseCode: 550, response: `550 ${ADDRESS}` });

function captured(run) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args);
  return run().finally(() => { console.error = original; }).then(() => lines);
}

describe("the helper", () => {
  test("keeps a code and a response code, and drops everything else", () => {
    assert.deepEqual(failureLog.mailFailureCodes(refusal()), { code: "EENVELOPE", responseCode: 550 });
    assert.deepEqual(failureLog.mailFailureCodes(new Error(`quotes ${ADDRESS}`)), { code: null, responseCode: null });
    assert.deepEqual(failureLog.mailFailureCodes({ code: `has ${ADDRESS} in it`, responseCode: "550" }), { code: null, responseCode: null });
    for (const code of ["ECONNECTION", "EAUTH", "ETIMEDOUT", "EENVELOPE", "ESOCKET"]) assert.equal(failureLog.mailFailureCodes({ code }).code, code);
    // Never something shaped like a domain, an address or a word: only an upper-case transport code.
    for (const odd of ["example.org", "mail.example.org", "a-b.example", "someone@example.org", "eauth", "Eauth", "E", "1ABC", "X".repeat(41), "EAUTH.COM", "E AUTH"]) {
      assert.equal(failureLog.mailFailureCodes({ code: odd }).code, null, odd);
    }
    for (const odd of [null, undefined, 7, "text", []]) assert.deepEqual(failureLog.mailFailureCodes(odd), { code: null, responseCode: null });
  });
});

describe("the places", () => {
  test("an outcome email that did not go is logged by code, with the ids", async () => {
    const base = applySeed();
    const emailTests = { accept: { byUid: "zach", at: new Date(), wording: testLib.outcomeWordingFingerprint("accept", { outcomeWording: {} }) } };
    base[settingsPath(INTAKE)] = { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
    base[appPath("bea")] = {
      termId: TERM, intakeId: INTAKE, uid: "bea", courseId: null, email: ADDRESS, displayName: "Bea Lindqvist", via: "form", stage: "sent",
      answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: new Date(), afterDeadline: false, createdAt: new Date(), updatedAt: new Date(),
    };
    base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
    reset(base);
    await storeLib.changeDecision(world.db, CAST.tess, TERM, INTAKE, "bea", { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null }, new Date());
    const sent = await sendLib.sendDecision(world.db, CAST.tess, TERM, INTAKE, "bea", { message: "" }, new Date());
    assert.equal(sent.ok, true, JSON.stringify(sent));
    world.mailError = refusal();
    const lines = await captured(() => sendLib.deliverSentDecision(world.db, CAST.tess, TERM, INTAKE, "bea", sent.value));
    world.mailError = null;
    const text = JSON.stringify(lines);
    assert.ok(lines.length > 0 && text.includes("EENVELOPE") && text.includes("550") && text.includes("bea"));
    assert.ok(!text.includes(ADDRESS) && !text.includes("rejected"), text);
  });

  test("each of the eight log calls passes the codes and never the error", () => {
    const ROOT = process.cwd();
    for (const [file, marker] of [
      ["src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/send/route.ts", "the confirmation email did not go"],
      ["src/lib/applications/intakes/decide/sendOne.ts", "the outcome email did not go"],
      ["src/lib/applications/intakes/stageEmail/press.ts", "an email did not go"],
      ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/test/route.ts", "the outcome test did not go"],
      ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/test/route.ts", "the test did not go"],
      ["src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/confirmation-test/route.ts", "the confirmation test did not go"],
      // A place given by hand: its email to the person, and the link to join sent to an address with no account.
      ["src/lib/applications/intakes/byHand/email.ts", "the email did not go"],
      ["src/lib/applications/intakes/byHand/email.ts", "the link to join did not go"],
    ]) {
      const source = readFileSync(join(ROOT, file), "utf8");
      const at = source.indexOf(marker);
      assert.ok(at > 0, `${file} has no such log line`);
      const line = source.slice(source.lastIndexOf("console.error(", at), source.indexOf(");", at) + 2);
      assert.match(line, /mailFailureCodes\(err\)/, file);
      assert.doesNotMatch(line.replace(/mailFailureCodes\(err\)/, ""), /\berr\b/, `${file} logs the error itself`);
    }
  });
});
