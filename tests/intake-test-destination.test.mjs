/**
 * A TEST EMAIL MAY GO TO THE SOCIETY'S SHARED INBOX (run via `npm test`).
 *
 * The confirmation test, an outcome email's test and a stage email's test go to their sender, or, when the request
 * says `shared`, to the society's shared inbox. Held here, with the real routes and libraries, as every kind of
 * caller:
 *
 * 1. THE REQUEST NAMES A WORD, never an address: absent is `me`, `me` and `shared` are read, and anything else (an
 *    address included) is a 400 before anything is read or sent.
 * 2. THE SERVER READS THE ADDRESS where the site's default reply-to is configured; unset, `shared` is refused in a
 *    sentence and nothing is sent.
 * 3. IT COUNTS AS A TEST EXACTLY AS ONE TO YOURSELF DOES: the same fingerprint, the same unlocking, and the record
 *    says where it went, as a word.
 * 4. A COPY OF THE SITE THAT HOLDS MAIL records nothing for a test to the shared inbox, and says so truthfully.
 * 5. WHO MAY is as it was: a decider, and nobody else.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, TERM, appPath, applySeed, OWN_A } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeTestDestination", [
  [
    "@/lib/rateLimit",
    "export function rateLimit() { return { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, call, formRoute, lib } = made;
const confirmationRoute = await formRoute("programmes", "[programmeId]", "intake", "confirmation-test");
const outcomeRoute = await formRoute("programmes", "[programmeId]", "decide", "test");
const stageRoute = await formRoute("programmes", "[programmeId]", "stage-emails", "test");
const destination = await lib("applications", "intakes", "testDestination.ts");
const confirmationLib = await lib("applications", "intakes", "confirmationTest.ts");
const outcomeLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const normalise = await lib("applications", "intakes", "normalise.ts");

CAST.cora = session("cora", "member", false, "Cora Hale");
const SHARED = "ai-safety@society.example.org";
const P = () => ({ roundId: TERM, programmeId: INTAKE });

function fresh() {
  const base = applySeed();
  base[appPath("cora")] = {
    termId: TERM, intakeId: INTAKE, uid: "cora", courseId: null, email: "cora@example.com", displayName: "Cora Hale", via: "form", stage: "started",
    answers: { [OWN_A]: { explain: "x" } }, sharedSnapshot: null, sentAt: null, afterDeadline: false, createdAt: new Date(), updatedAt: new Date(),
  };
  base["users/cora"] = userDoc(CAST.cora);
  reset(base);
  process.env.EMAIL_DEFAULT_REPLY_TO = SHARED;
}
const settings = () => normalise.normaliseIntakeSettings(`${TERM}__${INTAKE}`, world.db.read(`intakeSettings/${TERM}__${INTAKE}`));
const WORDS = { group: "started", subject: "Three days left, {first name}", body: "Hi {first name}, pick up where you left off: {link to their application}" };

const calls = {
  confirmation: (who, to, extra = {}) => call(who, confirmationRoute.POST, P(), { body: { kind: "confirmation", ...(to === undefined ? {} : { to }) }, ...extra }),
  outcome: (who, to, extra = {}) => call(who, outcomeRoute.POST, P(), { body: { kind: "accept", ...(to === undefined ? {} : { to }) }, ...extra }),
  stage: (who, to, extra = {}) => call(who, stageRoute.POST, P(), { body: { ...WORDS, ...(to === undefined ? {} : { to }) }, ...extra }),
};

describe("1. the request names a word", () => {
  test("the parser: absent is me; me and shared are read; anything else, an address included, is refused", () => {
    assert.deepEqual(destination.parseTestTo(undefined), { ok: true, value: "me" });
    assert.deepEqual(destination.parseTestTo("me"), { ok: true, value: "me" });
    assert.deepEqual(destination.parseTestTo("shared"), { ok: true, value: "shared" });
    for (const bad of ["zach@example.com", "ME", "Shared", "", null, 1, true, ["shared"], { to: "shared" }, "shared ", "me\u0040x.example.org"]) {
      assert.equal(destination.parseTestTo(bad).ok, false, JSON.stringify(bad));
    }
  });

  for (const [name, run] of Object.entries(calls)) {
    test(`${name}: an address in the request is a 400 before anything is read, and nothing is sent`, async () => {
      fresh();
      const before = JSON.stringify(world.db.paths().sort());
      for (const to of ["cora@example.com", "tess@example.com", SHARED, 7, {}]) {
        const refused = await run("tess", to);
        assert.equal(refused.status, 400, `${name} ${JSON.stringify(to)}: ${JSON.stringify(refused.body)}`);
        assert.equal(refused.body.error, destination.TEST_TO_REFUSED);
      }
      assert.equal(world.mail.length, 0);
      assert.equal(JSON.stringify(world.db.paths().sort()), before);
    });
  }
});

describe("2 and 3. it goes to the shared address the server reads, and counts as a test", () => {
  test("the confirmation test: me goes to the sender, shared to the inbox, and both unlock the same", async () => {
    fresh();
    const mine = await calls.confirmation("tess");
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    assert.equal(world.mail.at(-1).to, CAST.tess.email);
    assert.equal(mine.body.sentTo, CAST.tess.email);
    const fingerprintMe = settings().emailTests.confirmation.wording;
    assert.equal(settings().emailTests.confirmation.to, "me");

    fresh();
    const shared = await calls.confirmation("tess", "shared");
    assert.equal(shared.status, 200, JSON.stringify(shared.body));
    assert.equal(world.mail.at(-1).to, SHARED);
    assert.equal(shared.body.sentTo, SHARED);
    assert.equal(shared.body.to, "shared");
    assert.equal(world.mail.at(-1).kind, "application-test");
    assert.match(world.mail.at(-1).subject, /^\[Test\] /);
    assert.equal(settings().emailTests.confirmation.to, "shared");
    assert.equal(settings().emailTests.confirmation.wording, fingerprintMe, "the same fingerprint");
    assert.equal(confirmationLib.confirmationTestIsCurrent(settings()), true, "the same unlocking");
  });

  test("an outcome test the same way", async () => {
    fresh();
    const shared = await calls.outcome("zach", "shared");
    assert.equal(shared.status, 200, JSON.stringify(shared.body));
    assert.equal(world.mail.at(-1).to, SHARED);
    assert.equal(settings().emailTests.accept.to, "shared");
    assert.equal(outcomeLib.outcomeTestIsCurrent("accept", settings()), true);
    const mine = await calls.outcome("zach", "me");
    assert.equal(world.mail.at(-1).to, CAST.zach.email);
    assert.equal(mine.body.sentTo, CAST.zach.email);
    assert.equal(settings().emailTests.accept.to, "me");
  });

  test("a stage email test the same way, and its send is unlocked by it", async () => {
    fresh();
    const shared = await calls.stage("tess", "shared");
    assert.equal(shared.status, 200, JSON.stringify(shared.body));
    assert.equal(world.mail.at(-1).to, SHARED);
    assert.equal(shared.body.sentTo, SHARED);
    const record = world.db.paths().filter((path) => path.startsWith("intakeStageEmails/")).map((path) => world.db.read(path))[0];
    assert.equal(record.test.to, "shared");
    assert.match(record.test.fingerprint, /^[0-9a-f]{64}$/);
    const sendRoute = await formRoute("programmes", "[programmeId]", "stage-emails", "send");
    world.mail.length = 0;
    const sent = await call("tess", sendRoute.POST, P(), { body: { ...WORDS, recordId: shared.body.recordId } });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
  });

  test("a stage test to the shared inbox names nobody: a made-up first name, and the subject says so; to me it is unchanged", async () => {
    fresh();
    world.db.seed("users/cora", { ...world.db.read("users/cora"), profile: { ...world.db.read("users/cora").profile, preferredName: "Corazon" } });
    const words = { ...WORDS, subject: "Hello {first name}", body: "Hi {first name}, pick up: {link to their application}" };
    const shared = await call("tess", stageRoute.POST, P(), { body: { ...words, to: "shared" } });
    assert.equal(shared.status, 200, JSON.stringify(shared.body));
    const mail = world.mail.at(-1);
    assert.equal(mail.to, SHARED);
    assert.match(mail.subject, /^\[Test, made-up first name\] Hello Alex$/);
    assert.ok(!mail.subject.includes("Cora") && !JSON.stringify(mail.react).includes("Cora"));
    fresh();
    world.db.seed("users/cora", { ...world.db.read("users/cora") });
    const mine = await call("tess", stageRoute.POST, P(), { body: { ...words, to: "me" } });
    assert.equal(mine.status, 200);
    assert.match(world.mail.at(-1).subject, /^\[Test\] Hello /);
    assert.ok(!world.mail.at(-1).subject.includes("Alex"));
  });

  test("the address comes from where the default reply-to is configured, and nowhere else", async () => {
    fresh();
    process.env.EMAIL_DEFAULT_REPLY_TO = "  desk@society.example.org  ";
    assert.equal((await calls.confirmation("tess", "shared")).status, 200);
    assert.equal(world.mail.at(-1).to, "desk@society.example.org");
    assert.equal(destination.sharedInboxAddress({ EMAIL_DEFAULT_REPLY_TO: "not an address" }), null);
    assert.equal(destination.sharedInboxAddress({}), null);
  });

  test("unset, shared is refused in a sentence and nothing is sent or recorded", async () => {
    for (const [name, run] of Object.entries(calls)) {
      fresh();
      delete process.env.EMAIL_DEFAULT_REPLY_TO;
      const before = JSON.stringify(world.db.paths().sort());
      const refused = await run("tess", "shared");
      assert.equal(refused.status, 409, name);
      assert.equal(refused.body.error, destination.NO_SHARED_INBOX);
      assert.equal(world.mail.length, 0);
      assert.equal(JSON.stringify(world.db.paths().sort()), before);
      // And a test to oneself still goes.
      assert.equal((await run("tess", "me")).status, 200, name);
    }
  });
});

describe("4. a copy of the site that holds mail", () => {
  test("a test to the shared inbox records nothing, and says so truthfully", async () => {
    for (const [name, run] of Object.entries(calls)) {
      fresh();
      world.mailFate = (args) => (args.to === SHARED ? "held" : "sent");
      const held = await run("tess", "shared");
      assert.equal(held.status, 409, name);
      assert.equal(held.body.error, destination.NOT_DELIVERED_SHARED);
      assert.match(held.body.error, /only emails its own testers/);
      assert.equal(world.db.read(`intakeSettings/${TERM}__${INTAKE}`).emailTests?.confirmation, undefined);
      assert.equal(world.db.paths().filter((path) => path.startsWith("intakeStageEmails/")).length, 0);
      // A test to oneself is still delivered on such a copy.
      assert.equal((await run("tess", "me")).status, 200, name);
      world.mailFate = null;
    }
  });
});

describe("5. who may is as it was", () => {
  test("only a decider tests, to either word", async () => {
    fresh();
    for (const [name, run] of Object.entries(calls)) {
      for (const who of ["lloyd", "nadia", "yusuf", "cora"]) {
        for (const to of [undefined, "me", "shared"]) {
          const refused = await run(who, to);
          assert.ok([403, 404].includes(refused.status), `${name} ${who} ${to}: ${refused.status}`);
        }
      }
    }
    assert.equal(world.mail.length, 0);
  });
});
