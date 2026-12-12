/**
 * EMAIL BY STAGE: THE ROUTES, AS EVERY KIND OF CALLER (run via `npm test`).
 *
 * The three staff routes under `/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails`
 * run for real against a small in-memory Firestore, as the intake's lead, an
 * admin, a reviewer, the lead of another intake, SU-recognised committee named
 * on nothing, a member, the applicant, signed out and a view-as session. Every
 * email door is recorded and none sends. Held here:
 *
 * 1. Every route refuses a view-as session first and a signed-out caller, and
 *    writes and sends nothing.
 * 2. A reviewer, the lead of another intake, committee on nothing, a member
 *    and the applicant are told "Not found" on every route.
 * 3. A decider writes to "Started, not sent", tests it on themselves (to
 *    their own address and nobody else's), and sends: each person gets one
 *    email with THEIR name and THEIR link, nobody outside the group gets one,
 *    and a second press sends nobody anything.
 * 4. Editing the subject or the message after the test locks Send.
 * 5. An email to the on-hold group says nothing about a stage or a decision
 *    anywhere: not in the email, not in its receipt.
 * 6. A person who sent between the page being drawn and the send is not
 *    emailed as "started, not sent".
 * 7. Nobody emails their own application; nobody whose account is gone is
 *    emailed.
 * 8. The caps hold, and reaching one says so; a press that sends nobody
 *    claims nothing.
 * 9. Sends that fail are missed, and "the n it missed" sends only those.
 * 10. The payload names the sender and no recipient and no address.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

// The throttle is per account now, so it counts as the real one does and each test starts it afresh: the suite makes
// far more presses for one account than a person would in ten minutes.
const made = makeWorld("__intakeStageEmail", [
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeStageHits ??= new Map());\n" +
      "export function rateLimit(key, max) {\n" +
      "  const n = (hits.get(key) ?? 0) + 1; hits.set(key, n);\n" +
      "  return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 };\n" +
      "}\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, call, formRoute } = made;
const reset = (seeded) => {
  globalThis.__intakeStageHits?.clear();
  return made.reset(seeded);
};
const listRoute = await formRoute("programmes", "[programmeId]", "stage-emails");
const testRoute = await formRoute("programmes", "[programmeId]", "stage-emails", "test");
const sendRoute = await formRoute("programmes", "[programmeId]", "stage-emails", "send");

const P = (extra = {}) => ({ roundId: TERM, programmeId: INTAKE, ...extra });
const NAMES = {
  bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss", fay: "Fay Ortiz", gil: "Gil Reyes", hana: "Hana Sato",
};
for (const [uid, name] of Object.entries(NAMES)) if (!CAST[uid]) CAST[uid] = session(uid, "member", false, name);

const startedApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid] ?? uid, via: "form",
  stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false,
  createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-12T10:00:00Z"),
});
const sentApp = (uid, at = "2027-01-13T10:00:00Z", over = {}) => ({ ...startedApp(uid), stage: "sent", sentAt: new Date(at), ...over });
const acceptedResult = { outcome: "accept", sentAt: new Date("2027-01-20T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null };

/**
 * bea and ines started; cora sent, in review; dina on hold; eli accepted, no reply; fay accepted and replied;
 * gil sent but with no account; hana sent, her answer to an invitation not given.
 */
function seed(over = {}) {
  const base = applySeed();
  base[appPath("bea")] = startedApp("bea");
  base[appPath("ines")] = startedApp("ines");
  base[appPath("cora")] = sentApp("cora", "2027-01-13T10:00:00Z");
  base[appPath("dina")] = sentApp("dina", "2027-01-13T11:00:00Z");
  base[`intakeDecisions/${TERM}__${INTAKE}__dina`] = {
    termId: TERM, intakeId: INTAKE, uid: "dina", outcome: null, hold: { reason: "Waiting for the second reviewer", lookAgainOn: null }, message: "", bookingLink: "",
    suggestedIntake: null, decidedByUid: "tess", decidedAt: new Date("2027-01-15T10:00:00Z"), sentAt: null, sentByUid: null, sent: [], reversals: [],
    interview: { invitedAt: null, metAt: null, notes: "" },
  };
  base[appPath("eli")] = sentApp("eli", "2027-01-13T12:00:00Z", { result: acceptedResult });
  base[appPath("fay")] = sentApp("fay", "2027-01-13T13:00:00Z", { result: acceptedResult, reply: { answer: "accepted", at: new Date("2027-01-21T10:00:00Z"), reason: "" } });
  base[appPath("gil")] = sentApp("gil", "2027-01-13T14:00:00Z");
  for (const uid of ["cora", "dina", "eli", "fay", "hana"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  for (const uid of ["bea", "ines"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base["users/ines"].profile.preferredName = "Inés";
  base[appPath("hana")] = sentApp("hana", "2027-01-13T15:00:00Z");
  // gil's account is gone: the shared cast seeds an account for everybody named in it.
  delete base["users/gil"];
  return { ...base, ...over };
}

const WORDS = { subject: "Three days left, {first name}", body: "Hi {first name},\n\nyour answers are saved. Pick up where you left off: {link to their application}" };
const said = (group, extra = {}) => ({ group, ...WORDS, ...extra });
const testIt = (who, group = "started", extra = {}) => call(who, testRoute.POST, P(), { body: said(group, extra) });
const sendIt = (who, recordId, group = "started", extra = {}) => call(who, sendRoute.POST, P(), { body: said(group, { recordId, ...extra }) });
const NOT_THEM = ["lloyd", "nadia", "yusuf", "nobody", "bea"];
const html = (mail) => renderToStaticMarkup(mail.react);
const recordPaths = () => world.db.paths().filter((path) => path.startsWith("intakeStageEmails/"));
const throttlePaths = () => world.db.paths().filter((path) => path.startsWith("courseNudges/emailrate__intakestage"));
const toList = () => world.mail.map((m) => m.to).sort();

/** A test, then a send: the way the screen does it. */
async function testThenSend(who, group, extra = {}) {
  const tested = await testIt(who, group, extra);
  assert.equal(tested.status, 200, JSON.stringify(tested.body));
  world.mail.length = 0;
  return { tested, sent: await sendIt(who, tested.body.recordId, group, extra) };
}

describe("every route refuses a view-as session and a signed-out caller, and writes nothing", () => {
  test("each one", async () => {
    reset(seed());
    const before = [...world.db.paths()].sort();
    for (const [handler, sentBody] of [
      [listRoute.GET, undefined],
      [testRoute.POST, said("started")],
      [sendRoute.POST, said("started", { recordId: "abc" })],
    ]) {
      assert.equal((await call("tess", handler, P(), { body: sentBody, viewAs: true })).status, 403, handler.name);
      assert.equal((await call(null, handler, P(), { body: sentBody })).status, 401, handler.name);
    }
    assert.deepEqual([...world.db.paths()].sort(), before);
    assert.equal(world.mail.length, 0);
  });
});

describe("who is told what", () => {
  test("a reviewer, another intake's lead, committee on nothing, a member and the applicant are told Not found everywhere", async () => {
    reset(seed());
    const before = [...world.db.paths()].sort();
    for (const who of NOT_THEM) {
      for (const answer of [
        await call(who, listRoute.GET, P()),
        await testIt(who),
        await sendIt(who, "abc"),
      ]) {
        if (answer.status === 404 || answer.status === 400) continue;
        assert.fail(`${who} was answered ${answer.status}`);
      }
      assert.deepEqual((await call(who, listRoute.GET, P())).body, { error: "Not found" }, who);
      assert.deepEqual([(await testIt(who)).status, (await testIt(who)).body], [404, { error: "Not found" }], who);
      assert.deepEqual([(await sendIt(who, "abc")).status, (await sendIt(who, "abc")).body], [404, { error: "Not found" }], who);
    }
    assert.deepEqual([...world.db.paths()].sort(), before);
    assert.equal(world.mail.length, 0);
  });

  test("an admin who leads nothing, and the lead of THIS intake, may; the lead of the other intake may only reach their own", async () => {
    reset(seed());
    assert.equal((await call("tess", listRoute.GET, P())).status, 200);
    assert.equal((await call("zach", listRoute.GET, P())).status, 200);
    assert.equal((await call("nadia", listRoute.GET, P())).status, 404);
    assert.equal((await call("nadia", listRoute.GET, P({ programmeId: INTAKE_TWO }))).status, 200);
  });

  test("a body that cannot be read, or has an unknown fill-in, or nothing in it, is a 400 for every session", async () => {
    reset(seed());
    for (const who of ["tess", "zach", "bea"]) {
      for (const bad of [
        {},
        { group: "started", subject: "", body: "x" },
        { group: "started", subject: "x", body: "" },
        { group: "started", subject: "Hi {surname}", body: "x" },
        { group: "started", subject: "x", body: "Hi {link}" },
        { group: "waitlist", subject: "x", body: "x" },
      ]) {
        assert.equal((await call(who, testRoute.POST, P(), { body: bad })).status, 400, `${who} ${JSON.stringify(bad)}`);
        assert.equal((await call(who, sendRoute.POST, P(), { body: { ...bad, recordId: "abc" } })).status, 400);
      }
    }
    const named = await call("tess", testRoute.POST, P(), { body: { group: "started", subject: "Hi {surname}", body: "x" } });
    assert.match(named.body.error, /“\{surname\}” isn’t something we can fill in/);
    assert.equal(world.mail.length, 0);
    assert.equal(recordPaths().length, 0);
  });
});

describe("what a decider reads", () => {
  test("the five groups with who a send would reach, and no address or recipient in the payload", async () => {
    reset(seed());
    const view = await call("tess", listRoute.GET, P());
    assert.equal(view.status, 200);
    assert.deepEqual(view.body.groups.map((g) => [g.id, g.label, g.count]), [
      ["started", "Started, not sent", 2],
      ["in-review", "Sent, still in review", 2],
      ["on-hold", "On hold", 1],
      ["accepted-no-reply", "Accepted, no reply yet", 1],
      ["everyone", "Everyone who sent one", 5],
    ]);
    assert.match(view.body.groups.find((g) => g.id === "on-hold").note, /They don’t know they’re on hold\./);
    const text = JSON.stringify(view.body);
    for (const name of Object.values(NAMES)) for (const word of name.split(" ")) assert.ok(!text.includes(word), word);
    assert.ok(!text.includes("@"), "no address");
    assert.deepEqual(Object.keys(view.body).sort(), ["courseName", "groups", "replyTo", "sent", "sharedInbox", "termLabel"]);
  });

  test("Started, not sent is empty while the intake takes no applications, and a send to it is refused", async () => {
    for (const closing of [{ joinMode: "invitation" }, { applications: "closed" }, { closed: true }]) {
      reset(seed());
      const tested = await testIt("tess", "started");
      assert.equal(tested.status, 200);
      world.db.poke(`admissionRounds/${TERM}`, Object.fromEntries(Object.entries(closing).map(([key, value]) => [`programmes.${INTAKE}.${key}`, value])));
      const counts = Object.fromEntries((await call("tess", listRoute.GET, P())).body.groups.map((g) => [g.id, g.count]));
      assert.equal(counts.started, 0, JSON.stringify(closing));
      assert.equal(counts.everyone, 5, "the people who sent are still there");
      world.mail.length = 0;
      assert.equal((await sendIt("tess", tested.body.recordId, "started")).status, 409, JSON.stringify(closing));
      assert.equal(world.mail.length, 0);
    }
  });
});

describe("the test to yourself", () => {
  test("goes to the caller's own address only, as the first person of the group, with a marked subject", async () => {
    reset(seed());
    const done = await testIt("tess", "started");
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(world.mail.map((m) => m.to), [CAST.tess.email]);
    assert.equal(world.mail[0].subject, "[Test] Three days left, Bea");
    assert.equal(world.mail[0].kind, "application-test");
    const markup = html(world.mail[0]);
    assert.match(markup, /Hi Bea,/);
    assert.ok(markup.includes("https://naisi.invalid/applications/" + TERM + "/" + INTAKE));
    const [record] = recordPaths();
    assert.equal(world.db.read(record).test.byUid, "tess");
    assert.equal(world.db.read(record).sentAt, null);
    assert.equal(done.body.recordId, record.split("/")[1]);
    assert.equal(done.body.sentTo, CAST.tess.email);
  });

  test("uses their preferred name where they gave one", async () => {
    reset(seed());
    world.db.poke(appPath("bea"), { stage: "sent", sentAt: new Date() });
    await testIt("tess", "started");
    assert.match(world.mail[0].subject, /, Inés$/);
  });

  test("a second test of the same record reuses it, and a sent record is never written over", async () => {
    reset(seed());
    const first = await testIt("tess", "started");
    const again = await testIt("tess", "started", { draftId: first.body.recordId, body: "Different words {first name}" });
    assert.equal(again.body.recordId, first.body.recordId);
    assert.equal(recordPaths().length, 1);
    assert.equal(world.db.read(recordPaths()[0]).body, "Different words {first name}");
    const sentOne = await sendIt("tess", first.body.recordId, "started", { body: "Different words {first name}" });
    assert.equal(sentOne.status, 200);
    const after = await testIt("tess", "started", { draftId: first.body.recordId });
    assert.notEqual(after.body.recordId, first.body.recordId, "a sent record is not reused");
    assert.equal(world.db.read(`intakeStageEmails/${first.body.recordId}`).body, "Different words {first name}");
  });

  test("a group nobody is in has nobody to write the test as", async () => {
    reset(seed());
    world.db.poke(appPath("dina"), { stage: "started" });
    const done = await testIt("tess", "on-hold");
    assert.equal(done.status, 409);
    assert.match(done.body.error, /Nobody is in that group/);
    assert.equal(world.mail.length, 0);
  });

  test("a test that was not delivered records nothing", async () => {
    reset(seed());
    world.mailFate = () => "held";
    const done = await testIt("tess", "started");
    assert.equal(done.status, 409);
    assert.equal(recordPaths().length, 0);
  });
});

describe("a decider writes to Started, not sent, tests it and sends", () => {
  test("each person gets exactly one email with their name and their link, and nobody else gets one", async () => {
    reset(seed());
    const { sent } = await testThenSend("tess", "started");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.deepEqual([sent.body.planned, sent.body.sent, sent.body.failed, sent.body.held], [2, 2, 0, 0]);
    assert.deepEqual(toList(), ["bea-zq@example.com", "ines-zq@example.com"]);
    for (const mail of world.mail) {
      assert.equal(mail.kind, "notice");
      assert.equal(mail.surface, "intake-applicants");
      assert.equal(mail.listUnsubscribe, undefined);
      assert.equal(mail.actorUid, "tess");
      const markup = html(mail);
      const first = mail.to.startsWith("bea") ? "Bea" : "Inés";
      assert.match(markup, new RegExp(`Hi ${first},`));
      assert.ok(!markup.includes(mail.to.startsWith("bea") ? "Inés" : "Bea"), "nobody else's name");
      assert.ok(markup.includes(`https://naisi.invalid/applications/${TERM}/${INTAKE}`));
      assert.match(markup, /Sent as an important notice/);
      assert.equal(mail.subject, `Three days left, ${first}`);
    }
    const record = world.db.read(recordPaths()[0]);
    assert.equal(record.sentByUid, "tess");
    assert.deepEqual([...record.recipientUids].sort(), ["bea", "ines"]);
    assert.equal(record.sentCount, 2);
    assert.ok(!JSON.stringify(record).includes("@"), "no address is stored on the record");
    assert.deepEqual(Object.keys(record.claims).sort(), ["bea", "ines"]);
  });

  test("a second press of Send for the same record is refused, and sends nobody anything", async () => {
    reset(seed());
    const { tested, sent } = await testThenSend("tess", "started");
    assert.equal(sent.body.sent, 2);
    world.mail.length = 0;
    const again = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(again.status, 409);
    assert.match(again.body.error, /has been sent/);
    assert.equal(world.mail.length, 0);
    assert.equal(world.db.read(`intakeStageEmails/${tested.body.recordId}`).sentCount, 2);
    const missed = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.deepEqual([missed.status, missed.body.planned], [200, 0], "and the people it missed are nobody once everybody has it");
    assert.equal(world.mail.length, 0);
  });

  test("two presses at once email each person once", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    const [a, b] = await Promise.all([sendIt("tess", tested.body.recordId, "started"), sendIt("zach", tested.body.recordId, "started")]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.deepEqual(toList(), ["bea-zq@example.com", "ines-zq@example.com"]);
  });

  test("somebody whose account is deleted while the press runs is not emailed, and their id is not written back", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    const recordPath = `intakeStageEmails/${tested.body.recordId}`;
    let first = true;
    world.mailFate = (args) => {
      if (first) {
        first = false;
        // What the account deletion does to the record, between the first person's email and the second's.
        const record = world.db.read(recordPath);
        const keep = record.recipientUids.filter((uid) => uid === args.to.split("-")[0]);
        world.db.poke(recordPath, { recipientUids: keep });
      }
      return "sent";
    };
    const sent = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(world.mail.length, 1, "only the person still on the record is emailed");
    assert.equal(sent.body.skipped, 1);
    const record = world.db.read(recordPath);
    assert.equal(record.recipientUids.length, 1);
    assert.deepEqual(Object.keys(record.claims), record.recipientUids, "the one deleted is not written back as a claim");
  });

  test("an admin sends it too, and the lead of the other intake cannot send this intake's record", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    assert.equal((await call("nadia", sendRoute.POST, P(), { body: said("started", { recordId: tested.body.recordId }) })).status, 404);
    assert.equal((await call("nadia", sendRoute.POST, P({ programmeId: INTAKE_TWO }), { body: said("started", { recordId: tested.body.recordId }) })).status, 404, "a record of another intake");
    assert.equal(world.mail.length, 0);
    assert.equal((await sendIt("zach", tested.body.recordId, "started")).status, 200);
    assert.equal(world.mail.length, 2);
  });
});

describe("Send is locked until the words have been tested", () => {
  test("a record that was never tested cannot be sent, and an edit locks it again", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    const edited = await sendIt("tess", tested.body.recordId, "started", { body: `${WORDS.body} Thanks!` });
    assert.equal(edited.status, 409);
    assert.match(edited.body.error, /test/i);
    const subjectEdit = await sendIt("tess", tested.body.recordId, "started", { subject: "Two days left, {first name}" });
    assert.equal(subjectEdit.status, 409);
    assert.equal(world.mail.length, 0);
    assert.equal((await sendIt("tess", "nosuchrecord1", "started")).status, 404);
    assert.equal((await sendIt("tess", tested.body.recordId, "started")).status, 200);
  });

  test("a test whose fingerprint cannot be read does not unlock Send", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.db.poke(`intakeStageEmails/${tested.body.recordId}`, { test: { byUid: "tess", fingerprint: "nope" } });
    world.mail.length = 0;
    assert.equal((await sendIt("tess", tested.body.recordId, "started")).status, 409);
    assert.equal(world.mail.length, 0);
  });
});

describe("an email to the on-hold group says nothing about a stage or a decision", () => {
  test("not in the email, not in its receipt, wherever it is looked for", async () => {
    reset(seed());
    const { sent } = await testThenSend("tess", "on-hold", { subject: "A note about your application, {first name}", body: "Hi {first name}, we are still reading. {link to their application}" });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.deepEqual(toList(), ["dina-zq@example.com"]);
    const mail = world.mail[0];
    const everything = (html(mail) + JSON.stringify({ ...mail, react: undefined })).toLowerCase();
    for (const banned of ["on hold", "on-hold", "hold", "stage", "decision", "decided", "review", "waitlist", "rejected", "pool", "score", "lean", "accepted", "started, not sent", "everyone who sent"]) {
      assert.ok(!everything.includes(banned), `the email or its receipt says "${banned}"`);
    }
    const record = world.db.read(recordPaths()[0]);
    assert.equal(record.group, "on-hold", "the record knows, the person is not told");
  });

  test("the same holds for every group", async () => {
    for (const group of ["started", "in-review", "accepted-no-reply", "everyone"]) {
      reset(seed());
      await testThenSend("zach", group);
      assert.ok(world.mail.length > 0, group);
      for (const mail of world.mail) {
        const everything = (html(mail) + JSON.stringify({ ...mail, react: undefined })).toLowerCase();
        for (const banned of ["on hold", "stage", "decision", "in review", "accepted", "started, not sent", "everyone who sent"]) {
          assert.ok(!everything.includes(banned), `${group}: "${banned}"`);
        }
      }
    }
  });
});

describe("who is in the group is worked out again at the send", () => {
  test("a person who sent between the page being drawn and the send is not emailed as started", async () => {
    reset(seed());
    const view = await call("tess", listRoute.GET, P());
    assert.equal(view.body.groups.find((g) => g.id === "started").count, 2);
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    world.db.poke(appPath("ines"), { stage: "sent", sentAt: new Date("2027-01-14T10:00:00Z") });
    const sent = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(sent.status, 200);
    assert.deepEqual(toList(), ["bea-zq@example.com"]);
    assert.equal(sent.body.planned, 1);
  });

  test("nobody is left in the group when everybody sent first, and nothing is claimed", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    world.db.poke(appPath("ines"), { stage: "sent", sentAt: new Date() });
    world.db.poke(appPath("bea"), { stage: "sent", sentAt: new Date() });
    const sent = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(sent.status, 409);
    assert.equal(world.mail.length, 0);
    assert.equal(throttlePaths().length, 0, "no slot was spent");
    assert.equal(world.db.read(`intakeStageEmails/${tested.body.recordId}`).sentAt, null);
  });

  test("an application that reads as sent in any way is never emailed as started", async () => {
    reset(seed());
    world.db.poke(appPath("ines"), { stage: "started", sentAt: new Date("2027-01-14T10:00:00Z") });
    const { sent } = await testThenSend("tess", "started");
    assert.equal(sent.status, 200);
    assert.deepEqual(toList(), ["bea-zq@example.com"]);
  });

  test("a person with a reply is out of Accepted, no reply yet, and one told something is out of still in review", async () => {
    reset(seed());
    const view = await call("tess", listRoute.GET, P());
    const counts = Object.fromEntries(view.body.groups.map((g) => [g.id, g.count]));
    assert.equal(counts["accepted-no-reply"], 1);
    world.db.poke(appPath("cora"), { result: { outcome: "not-this-time", sentAt: new Date() } });
    const after = await call("tess", listRoute.GET, P());
    assert.equal(Object.fromEntries(after.body.groups.map((g) => [g.id, g.count]))["in-review"], 1);
  });
});

describe("nobody emails themselves, and nobody whose account is gone is emailed", () => {
  test("the sender's own application, as an admin and as the lead, is left out of every group", async () => {
    reset(seed({ [appPath("zach")]: startedApp("zach"), [appPath("tess")]: sentApp("tess"), "users/zach": userDoc(CAST.zach), "users/tess": userDoc(CAST.tess) }));
    const asAdmin = await call("zach", listRoute.GET, P());
    const asLead = await call("tess", listRoute.GET, P());
    assert.equal(asAdmin.body.groups.find((g) => g.id === "started").count, 2, "zach's own is not counted for zach");
    assert.equal(asLead.body.groups.find((g) => g.id === "started").count, 3, "but it is for the lead");
    assert.equal(asLead.body.groups.find((g) => g.id === "everyone").count, 5, "the lead's own sent one is not counted for them");
    await testThenSend("zach", "started");
    assert.ok(!toList().includes("zach-zq@example.com"));
    assert.deepEqual(toList(), ["bea-zq@example.com", "ines-zq@example.com", ].filter((a) => toList().includes(a)).concat([]).sort());
  });

  test("a person whose account is gone, or whose application has no address, is nobody", async () => {
    reset(seed());
    world.db.poke(appPath("cora"), { email: "" });
    world.db.poke("users/cora", { email: "" });
    const view = await call("tess", listRoute.GET, P());
    const counts = Object.fromEntries(view.body.groups.map((g) => [g.id, g.count]));
    assert.equal(counts.everyone, 4, "gil has no account, and cora has no address");
    await testThenSend("tess", "everyone");
    assert.ok(!toList().some((address) => address.startsWith("gil") || address.startsWith("cora")));
  });
});

describe("the caps", () => {
  test("a send claims one slot of each window, and a press that sends nobody claims none", async () => {
    reset(seed());
    const { tested } = await testThenSend("tess", "started");
    const slots = throttlePaths();
    assert.equal(slots.length, 2);
    for (const path of slots) assert.equal(world.db.read(path).count, 1);
    await sendIt("tess", tested.body.recordId, "started");
    for (const path of slots) assert.equal(world.db.read(path).count, 1, "a second press spent nothing");
  });

  test("the fourth in an hour is refused, says so, sends nothing and leaves the record unsent", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    const key = `courseNudges/emailrate__intakestage__${TERM}__${INTAKE}__started__tess`;
    world.db.seed(key, { windowStartAt: new Date(), count: 3 });
    world.mail.length = 0;
    const refused = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(refused.status, 429);
    assert.match(refused.body.error, /three emails in the last hour/);
    assert.equal(world.mail.length, 0);
    assert.equal(world.db.read(`intakeStageEmails/${tested.body.recordId}`).sentAt, null);
    assert.equal(world.db.read(key).count, 3);
  });

  test("the eleventh in a day for one group is refused for everybody, an admin included", async () => {
    reset(seed());
    const tested = await testIt("zach", "started");
    world.db.seed(`courseNudges/emailrate__intakestageday__${TERM}__${INTAKE}__started`, { windowStartAt: new Date(), count: 10 });
    world.mail.length = 0;
    const refused = await sendIt("zach", tested.body.recordId, "started");
    assert.equal(refused.status, 429);
    assert.match(refused.body.error, /ten emails today/);
    assert.equal(world.mail.length, 0);
  });

  test("a window that has rolled over lets it through", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.db.seed(`courseNudges/emailrate__intakestage__${TERM}__${INTAKE}__started__tess`, { windowStartAt: new Date(Date.now() - 2 * 60 * 60 * 1000), count: 3 });
    world.mail.length = 0;
    assert.equal((await sendIt("tess", tested.body.recordId, "started")).status, 200);
  });

  test("a group over three hundred people is refused whole, not cut", async () => {
    const big = seed();
    for (let at = 0; at < 301; at += 1) {
      const uid = `many${at}`;
      big[appPath(uid)] = { ...startedApp(uid), displayName: `Many ${at}` };
      big[`users/${uid}`] = userDoc(session(uid, "member", false, `Many ${at}`));
    }
    reset(big);
    const tested = await testIt("tess", "started");
    assert.equal(tested.status, 200, JSON.stringify(tested.body));
    world.mail.length = 0;
    const refused = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /303 people, over the 300-person limit/);
    assert.equal(world.mail.length, 0);
    assert.equal(throttlePaths().length, 0);
  });
});

describe("a send that fails, and the people it missed", () => {
  test("is counted as missed, and Send to the n it missed reaches only them", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    world.mailFate = (mail) => (mail.to.startsWith("ines") ? "fail" : "sent");
    const first = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(first.status, 200);
    assert.deepEqual([first.body.sent, first.body.failed, first.body.totalSent, first.body.totalMissed], [1, 1, 1, 1]);
    assert.deepEqual(toList(), ["bea-zq@example.com"]);
    const view = await call("tess", listRoute.GET, P());
    assert.deepEqual(view.body.sent.map((row) => [row.reached, row.missed, row.held]), [[1, 1, 0]]);

    world.mailFate = null;
    world.mail.length = 0;
    const retried = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.equal(retried.status, 200);
    assert.deepEqual(toList(), ["ines-zq@example.com"]);
    assert.deepEqual([retried.body.sent, retried.body.totalSent, retried.body.totalMissed], [1, 2, 0]);
    world.mail.length = 0;
    assert.equal((await sendIt("tess", tested.body.recordId, "started", { only: "missed" })).body.planned, 0);
    assert.equal(world.mail.length, 0);
  });

  test("an address on the do-not-email list is held, counted as held, and not tried again as missed", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    world.mailFate = (mail) => (mail.to.startsWith("bea") ? "suppressed" : "sent");
    const first = await sendIt("tess", tested.body.recordId, "started");
    assert.deepEqual([first.body.sent, first.body.held, first.body.failed], [1, 1, 0]);
    world.mailFate = null;
    world.mail.length = 0;
    assert.equal((await sendIt("tess", tested.body.recordId, "started", { only: "missed" })).body.planned, 0);
    assert.equal(world.mail.length, 0);
  });

  test("a claim another press holds is not sent from here", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.db.poke(`intakeStageEmails/${tested.body.recordId}`, { recipientUids: ["bea", "ines"], sentAt: new Date(), sentByUid: "tess", "claims.bea.claimedAt": new Date() });
    world.mail.length = 0;
    const sent = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.deepEqual([sent.body.planned, sent.body.sent, sent.body.skipped], [2, 1, 1]);
    assert.deepEqual(toList(), ["ines-zq@example.com"]);
  });
});

describe("what a record keeps, and what the list shows", () => {
  test("the list names the sender, shows the words and the counts, and holds no address", async () => {
    reset(seed());
    const { sent } = await testThenSend("zach", "everyone");
    assert.equal(sent.status, 200);
    const view = await call("tess", listRoute.GET, P());
    assert.equal(view.body.sent.length, 1);
    const [row] = view.body.sent;
    assert.deepEqual([row.groupLabel, row.sentBy, row.subject, row.reached], ["Everyone who sent one", "Zach", WORDS.subject, 5]);
    assert.match(row.sentOn, /\d{4}/);
    const text = JSON.stringify(view.body);
    assert.ok(!text.includes("@"));
    assert.ok(!text.includes('"zach"'), "the sender is a name, not an account id");
    assert.deepEqual(Object.keys(row).sort(), ["body", "group", "groupLabel", "held", "id", "missed", "reached", "sentBy", "sentOn", "subject"]);
  });

  test("a sender whose account is gone is shown as a former member", async () => {
    reset(seed());
    await testThenSend("zach", "started");
    world.db.poke(recordPaths()[0], { sentByUid: "someonegone" });
    const view = await call("tess", listRoute.GET, P());
    assert.equal(view.body.sent[0].sentBy, "A former member");
  });

  test("a record of another intake is not listed here", async () => {
    reset(seed());
    await testThenSend("zach", "started");
    world.db.poke(recordPaths()[0], { intakeId: INTAKE_TWO });
    assert.equal((await call("tess", listRoute.GET, P())).body.sent.length, 0);
  });
});

describe("a term that takes no writes", () => {
  test("an archived term refuses a test and a send, and sends nothing", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.db.poke(`admissionRounds/${TERM}`, { archived: true });
    world.mail.length = 0;
    const before = JSON.stringify(world.db.read(recordPaths()[0]));
    // The term is asked BEFORE the test goes, so the decider is not sent a test that is then refused.
    assert.equal((await testIt("tess", "everyone", { subject: "Another {first name}" })).status, 409);
    assert.equal(world.mail.length, 0);
    assert.equal(JSON.stringify(world.db.read(recordPaths()[0])), before, "the record is as it was");
    world.mail.length = 0;
    assert.equal((await sendIt("tess", tested.body.recordId, "started")).status, 409);
    assert.equal(world.mail.length, 0);
  });

  test("a lead taken off the intake after the test is refused at the send", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.leadUid`]: "nadia" });
    world.mail.length = 0;
    assert.equal((await sendIt("tess", tested.body.recordId, "started")).status, 404);
    assert.equal(world.mail.length, 0);
  });
});

describe("a sent record only ever goes to its own people", () => {
  test("somebody who starts an application after the first press is not emailed by a later one, and one who left is not either", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    world.mailFate = (mail) => (mail.to.startsWith("ines") ? "fail" : "sent");
    const first = await sendIt("tess", tested.body.recordId, "started");
    assert.deepEqual([first.body.sent, first.body.failed], [1, 1]);
    world.mailFate = null;
    world.mail.length = 0;
    // A newcomer starts; ines (whom the first press missed) sends her application and so leaves the group.
    world.db.seed(appPath("hana2"), { ...startedApp("bea"), uid: "hana2", email: "hana2-zq@example.com", displayName: "Hana Two" });
    world.db.seed("users/hana2", userDoc(session("hana2", "member", false, "Hana Two")));
    world.db.poke(appPath("ines"), { stage: "sent", sentAt: new Date() });
    const retry = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.planned, 0);
    assert.equal(world.mail.length, 0, "neither the newcomer nor the one who left");
  });

  test("a newcomer is not emailed when the people it missed are still there", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    world.mailFate = (mail) => (mail.to.startsWith("ines") ? "fail" : "sent");
    await sendIt("tess", tested.body.recordId, "started");
    world.mailFate = null;
    world.mail.length = 0;
    world.db.seed(appPath("hana2"), { ...startedApp("bea"), uid: "hana2", email: "hana2-zq@example.com", displayName: "Hana Two" });
    world.db.seed("users/hana2", userDoc(session("hana2", "member", false, "Hana Two")));
    const retry = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.deepEqual(toList(), ["ines-zq@example.com"]);
    assert.equal(retry.body.planned, 1);
  });
});

describe("the test is of one group, held on the server", () => {
  test("a test as one group never unlocks a send to another, with a direct request", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    const wrong = await sendIt("tess", tested.body.recordId, "everyone");
    assert.equal(wrong.status, 409);
    assert.match(wrong.body.error, /different group/);
    assert.equal(world.mail.length, 0);
    assert.equal(world.db.read(`intakeStageEmails/${tested.body.recordId}`).sentAt, null);
    assert.equal(throttlePaths().length, 0);
    // The fingerprint itself is of the group: a record whose group was changed under it is still not unlocked.
    world.db.poke(`intakeStageEmails/${tested.body.recordId}`, { group: "everyone" });
    assert.equal((await sendIt("tess", tested.body.recordId, "everyone")).status, 409);
    assert.equal(world.mail.length, 0);
  });
});

describe("hostile words reach an email as text", () => {
  test("HTML, a script and a header-like subject are shown as written, one line, and nothing is injected", async () => {
    reset(seed());
    const hostile = { subject: "Hello\nBcc: x@example.com\r\nX-Evil: 1", body: "<b>bold</b><script>alert(1)</script>\n\n<img src=x onerror=alert(1)> {first name}" };
    const tested = await call("tess", testRoute.POST, P(), { body: said("started", hostile) });
    assert.equal(tested.status, 200);
    assert.equal(world.mail[0].subject, "[Test] Hello Bcc: x@example.com X-Evil: 1");
    world.mail.length = 0;
    const sent = await sendIt("tess", tested.body.recordId, "started", hostile);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    for (const mail of world.mail) {
      assert.ok(!/[\r\n]/.test(mail.subject), "one line");
      const markup = html(mail);
      assert.ok(!markup.includes("<script>"), "no script");
      assert.ok(!markup.includes("<b>bold</b>"), "no markup from the decider");
      assert.ok(!markup.includes("<img src=x"), "no image from the decider");
      assert.ok(markup.includes("&lt;b&gt;bold&lt;/b&gt;"), "shown as text");
    }
    assert.equal(world.db.read(recordPaths()[0]).subject, "Hello Bcc: x@example.com X-Evil: 1");
  });

  test("a person with no name is greeted as there, and a name that looks like a fill-in is not filled in again", async () => {
    reset(seed());
    world.db.poke("users/bea", { displayName: "", profile: { preferredName: "" } });
    world.db.poke("users/ines", { displayName: "", profile: { preferredName: "{link to their application}" } });
    const { sent } = await testThenSend("tess", "started");
    assert.equal(sent.status, 200);
    const byAddress = Object.fromEntries(world.mail.map((mail) => [mail.to, mail]));
    assert.equal(byAddress["bea-zq@example.com"].subject, "Three days left, there");
    assert.match(html(byAddress["bea-zq@example.com"]), /Hi there,/);
    assert.equal(byAddress["ines-zq@example.com"].subject, "Three days left, {link to their application}");
    assert.ok(!html(byAddress["ines-zq@example.com"]).includes("https://naisi.invalid/applications/" + TERM + "/" + INTAKE + "{"), "not filled in a second time");
  });
});

describe("an invitation record is in none of the groups", () => {
  test("a person invited to an invitation-only course is counted nowhere and emailed by nothing", async () => {
    reset(seed());
    world.db.seed(appPath("hana2"), {
      ...startedApp("bea"), uid: "hana2", email: "hana2-zq@example.com", displayName: "Hana Two", via: "invitation",
      result: { outcome: "invitation", sentAt: new Date("2027-01-14T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null },
    });
    world.db.seed("users/hana2", userDoc(session("hana2", "member", false, "Hana Two")));
    const counts = Object.fromEntries((await call("tess", listRoute.GET, P())).body.groups.map((g) => [g.id, g.count]));
    assert.deepEqual(counts, { started: 2, "in-review": 2, "on-hold": 1, "accepted-no-reply": 1, everyone: 5 });
    for (const group of ["started", "everyone"]) {
      await testThenSend("zach", group);
      assert.ok(!toList().includes("hana2-zq@example.com"), group);
    }
  });
});

describe("a press that cannot finish in the request", () => {
  test("stops at its time budget, says how many are left, and the rest stay missed and can be sent", async () => {
    reset(seed());
    const press = await made.lib("applications", "intakes", "stageEmail", "press.ts");
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    let ticks = 0;
    // The clock moves 150 seconds with each look at it: the budget is 200.
    const clock = () => (ticks++) * 150_000;
    const done = await press.pressStageSend(world.db, CAST.tess, TERM, INTAKE, { recordId: tested.body.recordId, group: "started", words: WORDS, only: "all" }, new Date(), clock);
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.deepEqual([done.value.sent, done.value.left, done.value.totalSent, done.value.totalMissed], [1, 1, 1, 1]);
    assert.equal(world.mail.length, 1);
    const view = await call("tess", listRoute.GET, P());
    assert.deepEqual(view.body.sent.map((row) => [row.reached, row.missed]), [[1, 1]]);
    world.mail.length = 0;
    const rest = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.deepEqual([rest.body.sent, rest.body.totalSent, rest.body.totalMissed], [1, 2, 0]);
    assert.equal(world.mail.length, 1);
  });

  test("the send route sets its own longer limit", async () => {
    assert.ok(typeof sendRoute.maxDuration === "number" && sendRoute.maxDuration > 60 && sendRoute.maxDuration < 300);
  });
});

describe("a finish write that fails after a good send", () => {
  test("the claim stays, the person is counted as sent and is never emailed twice", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    // Every write of a doneAt fails, both tries.
    let fails = 0;
    world.db.collection = ((collection) => (name) => {
      const made = collection(name);
      if (name !== "intakeStageEmails") return made;
      return {
        ...made,
        doc: (id) => {
          const ref = made.doc(id);
          return { ...ref, update: async (data) => { if (Object.keys(data).some((key) => key.endsWith(".doneAt"))) { fails += 1; throw new Error("the write failed"); } return ref.update(data); } };
        },
      };
    })(world.db.collection.bind(world.db));
    const sent = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.sent, 2);
    assert.equal(sent.body.failed, 0, "an email that went is not a failure");
    assert.equal(fails, 4, "each person's finish was tried twice");
    assert.equal(world.mail.length, 2);
    const claims = world.db.read(`intakeStageEmails/${tested.body.recordId}`).claims;
    for (const uid of ["bea", "ines"]) {
      assert.ok(claims[uid].claimedAt, "the claim stays");
      assert.equal(claims[uid].failedAt, undefined, "and is not released");
    }
  });
});

describe("an email that went is never sent again, and a missed press claims none of the caps", () => {
  test("a person marked as gone, whose finish write failed, is not missed and not taken over once the claim is old", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    const first = await sendIt("tess", tested.body.recordId, "started");
    assert.equal(first.status, 200);
    // The email to bea went, and its finish write did not land: the claim keeps its start and its mark, and no finish.
    const path = `intakeStageEmails/${tested.body.recordId}`;
    world.db.poke(path, { "claims.bea.doneAt": { __sentinel: "delete" }, "claims.bea.claimedAt": new Date(Date.now() - 3_600_000), "claims.bea.outcome": "went" });
    world.mail.length = 0;
    const view = await call("tess", listRoute.GET, P());
    assert.deepEqual(view.body.sent.map((row) => [row.reached, row.missed]), [[2, 0]], "counted as reached, not missed");
    const again = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.deepEqual([again.body.planned, world.mail.length], [0, 0], "nobody is emailed twice");
  });

  test("the first press writes the caps; Send to the n it missed writes none and cannot be refused by them", async () => {
    reset(seed());
    const tested = await testIt("tess", "started");
    world.mail.length = 0;
    world.mailFate = (mail) => (mail.to.startsWith("ines") ? "fail" : "sent");
    assert.equal((await sendIt("tess", tested.body.recordId, "started")).status, 200);
    const afterFirst = JSON.stringify(throttlePaths().map((p) => [p, world.db.read(p)]));
    assert.ok(throttlePaths().length > 0, "the first press claims the caps");
    world.mailFate = null;
    const retried = await sendIt("tess", tested.body.recordId, "started", { only: "missed" });
    assert.equal(retried.status, 200);
    assert.equal(retried.body.sent, 1);
    assert.equal(JSON.stringify(throttlePaths().map((p) => [p, world.db.read(p)])), afterFirst, "no cap moved");
  });
});

describe("the throttles are keyed by account alone", () => {
  test("the test and send routes count one account's presses together, whatever the address, and another account has its own", async () => {
    reset(seed());
    let last = 0;
    for (let at = 0; at < 21 && last !== 429; at += 1) last = (await call("tess", testRoute.POST, P(), { body: said("started") })).status;
    assert.equal(last, 429);
    assert.equal((await call("zach", testRoute.POST, P(), { body: said("started") })).status, 200, "another account has its own");
    reset(seed());
    last = 0;
    for (let at = 0; at < 21 && last !== 429; at += 1) last = (await sendIt("tess", "nosuchrecord", "started")).status;
    assert.equal(last, 429);
  });
});
