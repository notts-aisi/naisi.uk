/**
 * EMAIL BY STAGE: THE LIBRARY (run via `npm test`).
 *
 * The five groups as one function, the message's parser and its two fill-ins,
 * and the record as it is read back. Held here:
 *
 * 1. Each person is in the groups their application and its decision say, and
 *    nobody is told "still in review" or "on hold" when anything says they
 *    were told something, or the decision cannot be read.
 * 2. "Started, not sent" is only while the intake takes applications.
 * 3. The message's parser: an unknown `{...}` is refused in a sentence that
 *    names it, two fill-ins are allowed, a body with no link is allowed, an
 *    empty subject or message is refused, limits are held.
 * 4. A fill-in is replaced once and what is put there is never read again.
 * 5. The record is read fail closed, and its test goes stale when a word does.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

const loader = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const groups = await loader.loadTs("lib/applications/intakes/stageEmail/groups.ts");
const message = await loader.loadTs("lib/applications/intakes/stageEmail/message.ts");
const model = await loader.loadTs("lib/applications/intakes/stageEmail/model.ts");
const record = await loader.loadTs("lib/applications/intakes/stageEmail/record.ts");
const request = await loader.loadTs("lib/applications/intakes/stageEmail/request.ts");

const fact = (over = {}) => ({
  uid: "bea",
  invited: false,
  stage: "sent",
  wasSent: true,
  resultOutcome: null,
  resultWasSent: false,
  replyGiven: false,
  decision: null,
  ...over,
});
const decision = (over = {}) => ({ outcome: null, hold: null, wasSent: false, unreadable: false, pendingSend: false, ...over });
const inWhich = (f, taking = true) => groups.groupsOf(f, taking);

describe("the five groups, from one function", () => {
  test("a started application is in Started, not sent, and in nothing else", () => {
    assert.deepEqual(inWhich(fact({ stage: "started", wasSent: false })), ["started"]);
  });

  test("Started, not sent is only while the intake takes applications", () => {
    assert.deepEqual(inWhich(fact({ stage: "started", wasSent: false }), false), []);
  });

  test("a sent application nobody has decided is in review, and in Everyone who sent one", () => {
    assert.deepEqual(inWhich(fact()), ["in-review", "everyone"]);
  });

  test("a decision waiting to be sent is still in review to the person", () => {
    assert.deepEqual(inWhich(fact({ decision: decision({ outcome: "accept" }) })), ["in-review", "everyone"]);
  });

  test("on hold is its own group, and not in review", () => {
    assert.deepEqual(inWhich(fact({ decision: decision({ hold: { reason: "r", lookAgainOn: null } }) })), ["on-hold", "everyone"]);
  });

  test("an accept sent with no reply is in Accepted, no reply yet, and not in review", () => {
    const accepted = fact({ resultOutcome: "accept", resultWasSent: true, decision: decision({ outcome: "accept", wasSent: true }) });
    assert.deepEqual(inWhich(accepted), ["accepted-no-reply", "everyone"]);
    assert.deepEqual(inWhich({ ...accepted, replyGiven: true }), ["everyone"]);
  });

  test("a decision that cannot be read puts nobody in review or on hold", () => {
    assert.deepEqual(inWhich(fact({ decision: decision({ unreadable: true, wasSent: true }) })), ["everyone"]);
  });

  test("anybody the person's own record says was told something is not in review or on hold", () => {
    assert.deepEqual(inWhich(fact({ resultWasSent: true, decision: decision({ hold: { reason: "r", lookAgainOn: null } }) })), ["everyone"]);
    assert.deepEqual(inWhich(fact({ resultWasSent: true })), ["everyone"]);
  });

  test("a decision already sent is not in review", () => {
    assert.deepEqual(inWhich(fact({ decision: decision({ outcome: "not-this-time", wasSent: true }) })), ["everyone"]);
  });

  test("a document that reads as sent in any way is never Started, not sent", () => {
    assert.deepEqual(inWhich(fact({ stage: "started", wasSent: true })), []);
  });

  test("an accept that cannot be read is not Accepted, no reply yet", () => {
    assert.ok(!inWhich(fact({ resultOutcome: null, resultWasSent: true })).includes("accepted-no-reply"));
  });
});

describe("the message's parser", () => {
  const ok = (body) => message.parseWords(body);

  test("both fill-ins are allowed, in any case and spacing", () => {
    const parsed = ok({ subject: "Hello {First  Name}", body: "Hi {first name}, here: {link to their application}" });
    assert.equal(parsed.ok, true);
  });

  test("a body with no link is allowed", () => {
    assert.equal(ok({ subject: "Hello", body: "Just a note." }).ok, true);
  });

  test("an unknown fill-in is refused in a sentence that names it, in the subject or the message", () => {
    for (const body of [
      { subject: "Hi {surname}", body: "Fine." },
      { subject: "Hi", body: "Hello {link}" },
      { subject: "Hi", body: "Dear {{first name}}" },
    ]) {
      const refused = ok(body);
      assert.equal(refused.ok, false);
      assert.match(refused.error, /isn’t something we can fill in/);
    }
    assert.match(ok({ subject: "Hi", body: "Hello {link}" }).error, /“\{link\}”/);
  });

  test("an empty subject or message is refused, and so is one of only spaces", () => {
    assert.equal(ok({ subject: "", body: "x" }).error, model.NEEDS_A_SUBJECT);
    assert.equal(ok({ subject: "x", body: "   \n " }).error, model.NEEDS_A_MESSAGE);
    assert.equal(ok({ subject: "x" }).error, model.BODY_NOT_READ, "no message at all is not read, never an empty one");
  });

  test("a value that is not text is not read", () => {
    assert.equal(ok(null).error, model.BODY_NOT_READ);
    assert.equal(ok({ subject: 3, body: "x" }).error, model.BODY_NOT_READ);
  });

  test("the limits are held, and nothing is cut to fit", () => {
    assert.equal(ok({ subject: "s".repeat(model.STAGE_EMAIL_LIMITS.subject + 1), body: "x" }).error, model.SUBJECT_TOO_LONG);
    assert.equal(ok({ subject: "s", body: "b".repeat(model.STAGE_EMAIL_LIMITS.body + 1) }).error, model.MESSAGE_TOO_LONG);
    assert.equal(ok({ subject: "s".repeat(model.STAGE_EMAIL_LIMITS.subject), body: "b".repeat(model.STAGE_EMAIL_LIMITS.body) }).ok, true);
  });

  test("control characters are dropped and line breaks are kept", () => {
    const parsed = ok({ subject: "a\u0007b", body: "one\r\ntwo\u0000" });
    assert.deepEqual(parsed.value, { subject: "ab", body: "one\ntwo" });
  });
});

describe("a subject is one line", () => {
  test("runs of white space, line breaks included, become one space before the limit and the store", () => {
    const parsed = message.parseWords({ subject: "Hi\nBcc: x\r\n\t  there", body: "x" });
    assert.equal(parsed.value.subject, "Hi Bcc: x there");
    const long = message.parseWords({ subject: `${"s".repeat(model.STAGE_EMAIL_LIMITS.subject)}${" ".repeat(500)}`, body: "x" });
    assert.equal(long.ok, true, "spaces that collapse do not count against the limit");
    assert.equal(message.parseWords({ subject: `a${" ".repeat(400)}b`, body: "x" }).value.subject, "a b", "nothing after a long run is cut away");
    assert.equal(message.parseWords({ subject: "a   b", body: "x" }).value.subject, message.parseWords({ subject: "a b", body: "x" }).value.subject);
  });
});

describe("an invitation is in none of the groups", () => {
  test("a person invited to an invitation-only course, who has applied for nothing, is nobody to write to", () => {
    const invited = fact({ stage: "started", wasSent: true, invited: true, resultOutcome: "invitation", resultWasSent: true });
    assert.deepEqual(inWhich(invited), []);
    assert.deepEqual(inWhich({ ...invited, wasSent: false, resultWasSent: false }), [], "even with its result unread");
  });
});

describe("a fill-in is put in once", () => {
  test("a name that looks like a fill-in is not filled in again", () => {
    const text = message.fillIn("Hi {first name}, {link to their application}", { firstName: "{link to their application}", link: "https://x.example/a" });
    assert.equal(text, "Hi {link to their application}, https://x.example/a");
  });

  test("a dollar sign in a name is a dollar sign", () => {
    assert.equal(message.fillIn("Hi {first name}", { firstName: "$&", link: "" }), "Hi $&");
  });
});

describe("the request a browser sends", () => {
  test("a test names a group the code knows, and a send names a record", () => {
    assert.equal(request.parseTestRequest({ group: "waitlist", subject: "s", body: "b" }).ok, false);
    assert.equal(request.parseTestRequest({ group: "on-hold", subject: "s", body: "b" }).ok, true);
    assert.equal(request.parseSendRequest({ group: "on-hold", subject: "s", body: "b" }).ok, false, "no record");
    const sent = request.parseSendRequest({ recordId: "abc", group: "started", subject: "s", body: "b", only: "missed" });
    assert.equal(sent.value.only, "missed");
    assert.equal(request.parseSendRequest({ recordId: "abc", group: "started", subject: "s", body: "b", only: "everyone" }).ok, false);
    assert.equal(request.parseSendRequest({ recordId: "a.b", group: "started", subject: "s", body: "b" }).ok, false);
  });
});

describe("the record, read back", () => {
  const stored = (over = {}) => ({
    termId: "t", intakeId: "i", group: "started", subject: "s", body: "b",
    test: { byUid: "tess", at: new Date(), fingerprint: record.wordsFingerprint({ subject: "s", body: "b" }, "started") },
    sentByUid: null, sentAt: null, sentCount: 0, recipientUids: [], claims: {}, ...over,
  });

  test("an unsent record with a test is current for its own words only", () => {
    const read = record.normaliseStageEmail("r1", stored());
    assert.equal(read.wasSent, false);
    assert.equal(record.testIsCurrent(read, { subject: "s", body: "b" }, "started"), true);
    assert.equal(record.testIsCurrent(read, { subject: "s", body: "b " }, "started"), false);
    assert.equal(record.testIsCurrent(read, { subject: "s2", body: "b" }, "started"), false);
  });

  test("a test is of one group: the same words for another group are not tested", () => {
    const read = record.normaliseStageEmail("r1", stored());
    for (const group of ["in-review", "on-hold", "accepted-no-reply", "everyone"]) {
      assert.equal(record.testIsCurrent(read, { subject: "s", body: "b" }, group), false, group);
    }
  });

  test("a test that cannot be read is no test", () => {
    for (const test of [null, "yes", {}, { fingerprint: "nope" }, { fingerprint: 5 }]) {
      assert.equal(record.testIsCurrent(record.normaliseStageEmail("r1", stored({ test })), { subject: "s", body: "b" }, "started"), false);
    }
  });

  test("anything that says it was sent makes it sent", () => {
    for (const over of [{ sentAt: new Date() }, { sentByUid: "tess" }, { recipientUids: ["bea"] }, { claims: { bea: {} } }]) {
      assert.equal(record.normaliseStageEmail("r1", stored(over)).wasSent, true, JSON.stringify(Object.keys(over)));
    }
  });

  test("a group that cannot be read is no group", () => {
    assert.equal(record.normaliseStageEmail("r1", stored({ group: "nonsense" })).group, null);
  });

  test("an id that is not a document's is not read, and a claim named for an inherited name is dropped", () => {
    assert.equal(record.normaliseStageEmail("a/b", stored()), null);
    const read = record.normaliseStageEmail("r1", stored({ claims: { constructor: { doneAt: new Date() }, bea: { doneAt: new Date() } } }));
    assert.deepEqual(Object.keys(read.claims), ["bea"]);
  });

  test("the tally counts who it reached, who was held back and who it missed", () => {
    const read = record.normaliseStageEmail("r1", stored({
      recipientUids: ["a", "b", "c", "d"],
      claims: { a: { doneAt: new Date() }, b: { doneAt: new Date(), outcome: "held" }, c: { claimedAt: new Date(), failedAt: new Date() } },
    }));
    assert.deepEqual(record.tallyOf(read), { sent: 1, held: 1, missed: 2 });
  });
});

describe("a name filled into a subject is cleaned as the subject is", () => {
  test("line breaks and control characters never reach the subject through a name", () => {
    assert.equal(message.subjectSafeName("Bea\r\nBcc: x@example.com"), "Bea Bcc: x@example.com");
    assert.equal(message.subjectSafeName("Be\u0000a\u0007"), "Bea");
    assert.equal(message.subjectSafeName("   "), "there");
    assert.equal(message.subjectSafeName("x".repeat(200)).length, 60);
    const filled = message.fillIn("Three days left, {first name}", { firstName: message.subjectSafeName("Bea\nLindqvist"), link: "https://naisi.invalid/a" });
    assert.doesNotMatch(filled, /[\r\n]/);
  });
});
