/**
 * THE OUTCOME A PERSON IS SENT (run via `npm test`).
 *
 * `src/lib/applications/intakes/apply/outcome.ts` holds the types, limits and
 * fail-closed readers of `result` (what a send wrote on a person's own
 * application) and `reply` (what the person answered). Held here:
 *
 * 1. A result that reads cleanly is shown; one that cannot be read shows
 *    NOTHING, and still counts as sent for refusing a change.
 * 2. A booking link is shown only when the site's link rule would open it.
 * 3. A suggestion is kept for a "suggest" outcome only, and only well-formed.
 * 4. A reply is read the same way, in both directions.
 * 5. The application's normaliser uses both, and an invitation's `via`.
 * 6. The file is applicant-safe: it imports nothing server-only or staff-only.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const { lib } = makeWorld("__intakeOutcomeRecords");
const outcome = await lib("applications", "intakes", "apply", "outcome.ts");
const normalise = await lib("applications", "intakes", "apply", "normalise.ts");

const AT = new Date("2027-01-20T10:00:00Z");
const ID = "spring-2027__k3f9a2b1__agi__bea";

describe("a result", () => {
  test("reads cleanly", () => {
    const r = outcome.readResult({ outcome: "interview", sentAt: AT, message: "Come and talk.", bookingLink: "https://cal.example.org/slot", suggestedIntake: null });
    assert.equal(r.outcome, "interview");
    assert.equal(r.message, "Come and talk.");
    assert.equal(r.bookingLink, "https://cal.example.org/slot");
    assert.equal(r.sentAt.getTime(), AT.getTime());
  });
  test("an outcome this build does not know shows nothing, and counts as sent", () => {
    for (const bad of [{ outcome: "waitlist" }, { outcome: 4 }, {}, "accept", [], 7, true]) {
      assert.equal(outcome.readResult(bad), null);
      assert.equal(outcome.storedResultSaysSent(bad), true);
    }
    for (const none of [null, undefined]) {
      assert.equal(outcome.readResult(none), null);
      assert.equal(outcome.storedResultSaysSent(none), false);
    }
  });
  test("every outcome there is reads back", () => {
    for (const name of outcome.RESULT_OUTCOMES) assert.equal(outcome.readResult({ outcome: name }).outcome, name);
  });
  test("a message is plain text cut at its limit", () => {
    const r = outcome.readResult({ outcome: "interview", message: `a\u0000b${"x".repeat(5000)}` });
    assert.ok(!r.message.includes("\u0000"));
    assert.equal(r.message.length, outcome.OUTCOME_LIMITS.message);
    assert.equal(outcome.readResult({ outcome: "interview", message: 12 }).message, "");
  });
  test("a booking link the site would not open is dropped", () => {
    for (const link of ["javascript:alert(1)", "http://localhost/x", "cal.example.org", "https://a.example.org/ b", 7, "", `https://a.example.org/${"x".repeat(600)}`]) {
      assert.equal(outcome.readResult({ outcome: "interview", bookingLink: link }).bookingLink, null, String(link));
    }
  });
  test("a suggestion is kept for a suggest outcome only, and only when well formed", () => {
    const good = { termId: "spring-2027__k3f9a2b1", intakeId: "gov-ab12" };
    assert.deepEqual(outcome.readResult({ outcome: "suggest", suggestedIntake: good }).suggestedIntake, good);
    assert.equal(outcome.readResult({ outcome: "accept", suggestedIntake: good }).suggestedIntake, null);
    for (const bad of [{ termId: "x" }, { termId: "__proto__", intakeId: "a" }, { termId: "t", intakeId: "a__b" }, "x", null]) {
      assert.equal(outcome.readResult({ outcome: "suggest", suggestedIntake: bad }).suggestedIntake, null);
    }
  });
});

describe("a reply", () => {
  test("reads cleanly, and an unknown answer is no reply that counts as an answer", () => {
    const r = outcome.readReply({ answer: "coming", at: AT, reason: "See you there" });
    assert.deepEqual([r.answer, r.reason], ["coming", "See you there"]);
    for (const bad of [{ answer: "maybe" }, {}, "coming", 3]) {
      assert.equal(outcome.readReply(bad), null);
      assert.equal(outcome.storedReplySaysAnswered(bad), true);
    }
    assert.equal(outcome.storedReplySaysAnswered(null), false);
  });
  test("a reason is cut at its limit", () => {
    assert.equal(outcome.readReply({ answer: "cannot", reason: "y".repeat(3000) }).reason.length, outcome.OUTCOME_LIMITS.replyReason);
  });
});

describe("the application's normaliser", () => {
  test("carries a result and a reply, and a result that cannot be read still refuses a change", () => {
    const base = { stage: "sent", sentAt: AT };
    const ok = normalise.normaliseIntakeApplication(ID, { ...base, result: { outcome: "accept", sentAt: AT }, reply: { answer: "accepted", at: AT } });
    assert.equal(ok.result.outcome, "accept");
    assert.equal(ok.reply.answer, "accepted");
    assert.equal(ok.resultWasSent, true);
    const broken = normalise.normaliseIntakeApplication(ID, { stage: "started", result: { outcome: "zzz" } });
    assert.equal(broken.result, null);
    assert.equal(broken.wasSent, true);
    const none = normalise.normaliseIntakeApplication(ID, { stage: "started", sentAt: null });
    assert.deepEqual([none.result, none.reply, none.resultWasSent, none.wasSent], [null, null, false, false]);
  });
  test("an invitation is read as one, anything else as the form", () => {
    assert.equal(normalise.normaliseIntakeApplication(ID, { via: "invitation" }).via, "invitation");
    assert.equal(normalise.normaliseIntakeApplication(ID, { via: "other" }).via, "form");
  });
});

test("the file imports nothing server-only or staff-only", () => {
  const text = readFileSync(new URL("../src/lib/applications/intakes/apply/outcome.ts", import.meta.url), "utf8");
  const imports = [...text.matchAll(/^import[^;]*from\s+"([^"]+)"/gm)].map((m) => m[1]);
  for (const from of imports) assert.ok(!/server-only|staff|review|decision|firebase/i.test(from), from);
  assert.ok(!text.includes('"server-only"'));
});
