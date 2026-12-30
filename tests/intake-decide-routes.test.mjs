/**
 * DECIDING AND SENDING: THE ROUTES, AS EVERY KIND OF CALLER (run via `npm test`).
 *
 * The staff routes under `/api/admissions/forms/[roundId]/programmes/[programmeId]/decide`
 * run for real against a small in-memory Firestore, as the intake's lead, an
 * admin, a reviewer, the lead of another intake, SU-recognised committee
 * named on nothing, a member, the applicant, signed out and a view-as
 * session. Held here:
 *
 * 1. Every route refuses a view-as session first and a signed-out caller,
 *    and writes and sends nothing.
 * 2. A reviewer, the lead of another intake, committee named on nothing, a
 *    member and the applicant are told "Not found" on every route, and an
 *    admin-only block is not in a lead's payload.
 * 3. A lead and an admin decide and read Ready to send, and the preview holds
 *    no address and no word an applicant never sees.
 * 4. "Send n now" sends exactly the tested kinds, once each, and leaves the
 *    rest; a second press sends nothing more.
 * 5. The test-to-self route answers a body first, sends only to the caller's
 *    own address, and makes the kind current.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeDecideRoutes");
const { world, reset, call, formRoute, lib } = made;
const decideRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const sendRoute = await formRoute("programmes", "[programmeId]", "decide", "send");
const sendAllRoute = await formRoute("programmes", "[programmeId]", "decide", "send-all");
const readyRoute = await formRoute("programmes", "[programmeId]", "decide", "ready");
const previewRoute = await formRoute("programmes", "[programmeId]", "decide", "preview");
const testRoute = await formRoute("programmes", "[programmeId]", "decide", "test");
const reverseRoute = await formRoute("programmes", "[programmeId]", "decide", "reverse");
const inviteRoute = await formRoute("programmes", "[programmeId]", "decide", "invite");
const resendRoute = await formRoute("programmes", "[programmeId]", "decide", "resend");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");

for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"], ["eli", "Eli Moss"]]) CAST[uid] = session(uid, "member", false, name);

const P = (extra = {}) => ({ roundId: TERM, programmeId: INTAKE, ...extra });
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss" };
const sentApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: new Date("2027-01-13T10:00:00Z"),
  afterDeadline: false, createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-13T10:00:00Z"),
});
const tested = (kinds) => ({
  termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
  emailTests: Object.fromEntries(kinds.map((kind) => [kind, { byUid: "zach", at: new Date(), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }])),
});
const seed = (kinds = ["accept", "not-this-time", "lets-talk"]) => {
  const base = applySeed();
  for (const uid of Object.keys(NAMES)) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = tested(kinds);
  for (const uid of ["cora", "dina", "eli"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  return base;
};
const accept = { kind: "decide", outcome: "accept" };
const decide = (who, uid, body, extra = {}) => call(who, decideRoute.PUT, P({ uid }), { body, ...extra });
const ready = (who, extra = {}) => call(who, readyRoute.GET, P(), extra);
const send = (who, body, extra = {}) => call(who, sendRoute.POST, P(), { body, ...extra });
const NOT_THEM = ["lloyd", "nadia", "yusuf", "nobody", "bea"];
const reverse = (who, body, extra = {}) => call(who, reverseRoute.POST, P(), { body, ...extra });

describe("every route refuses a view-as session and a signed-out caller, and writes nothing", () => {
  test("each one", async () => {
    reset(seed());
    const before = [...world.db.paths()].sort();
    for (const [handler, params, body] of [
      [decideRoute.PUT, P({ uid: "bea" }), accept],
      [sendRoute.POST, P(), { uid: "bea" }],
      [sendAllRoute.POST, P(), {}],
      [readyRoute.GET, P(), undefined],
      [previewRoute.GET, P(), undefined],
      [testRoute.POST, P(), { kind: "accept" }],
      [reverseRoute.POST, P(), { uid: "bea", reason: "r", message: "m" }],
      [inviteRoute.POST, P(), { uid: "bea" }],
      [resendRoute.POST, P(), { uid: "bea" }],
    ]) {
      assert.equal((await call("tess", handler, params, { body, viewAs: true })).status, 403, handler.name);
      assert.equal((await call(null, handler, params, { body })).status, 401, handler.name);
    }
    assert.deepEqual([...world.db.paths()].sort(), before);
    assert.equal(world.mail.length, 0);
  });
});

describe("who is told what", () => {
  test("a reviewer, another intake's lead, committee on nothing, a member and the applicant are told Not found everywhere", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    for (const who of NOT_THEM) {
      for (const answer of [
        await decide(who, "ines", accept),
        await send(who, { uid: "bea" }),
        await call(who, sendAllRoute.POST, P(), { body: { uids: ["bea"] } }),
        await ready(who),
        await call(who, previewRoute.GET, P(), { query: "?uid=bea" }),
      ]) {
        assert.deepEqual([answer.status, answer.body], [404, { error: "Not found" }], who);
      }
    }
    assert.equal(world.db.read(appPath("bea")).result, undefined);
    assert.equal(world.mail.length, 0);
  });

  test("the test route is a decider's alone", async () => {
    reset(seed());
    // ONE answer for no role, a missing intake and a missing term, so an id cannot be told from one that exists.
    const answers = [];
    for (const who of NOT_THEM) answers.push(await call(who, testRoute.POST, P(), { body: { kind: "accept" } }));
    for (const who of ["lloyd", "nadia"]) answers.push(await call(who, testRoute.POST, { roundId: TERM, programmeId: "no-such-intake" }, { body: { kind: "accept" } }));
    answers.push(await call("tess", testRoute.POST, { roundId: "no-such-term", programmeId: INTAKE }, { body: { kind: "accept" } }));
    for (const answer of answers) assert.deepEqual([answer.status, answer.body], [404, { error: "Not found" }]);
    assert.equal((await call("tess", testRoute.POST, { roundId: "bad id!", programmeId: INTAKE }, { body: { kind: "accept" } })).status, 404, "ids are checked like the neighbours");
    assert.equal((await call("tess", testRoute.POST, P(), { body: { kind: "nonsense" } })).status, 400);
    assert.equal(world.mail.length, 0);
  });

  test("a body that cannot be read is a 400 for every session", async () => {
    reset(seed());
    for (const who of ["tess", "zach", "bea"]) {
      assert.equal((await decide(who, "bea", { kind: "decide", outcome: "waitlist" })).status, 400);
      assert.equal((await send(who, {})).status, 400);
    }
  });
});

describe("a lead and an admin decide, read and send", () => {
  test("decide, read Ready to send, preview, send all: only tested kinds go, each once", async () => {
    reset(seed());
    assert.equal((await decide("tess", "bea", accept)).status, 200);
    assert.equal((await decide("zach", "ines", { kind: "decide", outcome: "not-this-time" })).status, 200);
    assert.equal((await decide("tess", "cora", { kind: "decide", outcome: "suggest", suggestedIntakeId: INTAKE_TWO })).status, 200);
    assert.equal((await decide("tess", "dina", { kind: "hold", reason: "Waiting", lookAgainOn: "2027-02-02" })).status, 200);
    assert.equal((await decide("tess", "eli", { kind: "decide", outcome: "decline" })).status, 200);
    assert.equal(world.mail.length, 0);

    const view = await ready("tess");
    assert.equal(view.status, 200);
    assert.deepEqual(view.body.ready.map((r) => r.uid).sort(), ["bea", "cora", "eli", "ines"]);
    assert.deepEqual(view.body.onHold.map((r) => [r.uid, r.reason]), [["dina", "Waiting"]]);
    assert.equal(view.body.ready.find((r) => r.uid === "cora").tested, false);
    assert.equal(view.body.sendable, 3);
    assert.equal(view.body.tests.find((t) => t.kind === "another-course").state, "none");

    const preview = await call("tess", previewRoute.GET, P(), { query: "?uid=bea" });
    assert.equal(preview.status, 200);
    const text = JSON.stringify(preview.body);
    assert.ok(!text.includes("@example.com"));
    // A place's email names the course and term, and promises the day the intake's groups go out.
    assert.equal(preview.body.subject, "You’re in: AGI Strategy Fellowship, Spring 2027");
    assert.equal(preview.body.offer.promise.day, "Wed 28 Jan");
    assert.deepEqual(preview.body.offer.choices, ["Accept my place", "Decline"]);

    const everyone = ["bea", "ines", "eli", "cora", "dina"];
    const all = await call("tess", sendAllRoute.POST, P(), { body: { uids: everyone } });
    assert.equal(all.status, 200);
    assert.deepEqual([all.body.sent, all.body.emailed, all.body.untested], [3, 2, 1]);
    assert.deepEqual(world.mail.map((m) => m.to).sort(), ["bea-zq@example.com", "ines-zq@example.com"]);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
    assert.equal(world.db.read(appPath("eli")).result.outcome, "decline");
    assert.equal(world.db.read(appPath("cora")).result, undefined);
    assert.equal(world.db.read(appPath("dina")).result, undefined);

    const again = await call("tess", sendAllRoute.POST, P(), { body: { uids: everyone } });
    assert.deepEqual([again.body.sent, again.body.emailed], [0, 0]);
    assert.equal(world.mail.length, 2);
  });

  test("a single send answers 409 for an untested kind and sends once for a tested one", async () => {
    reset(seed());
    await decide("tess", "cora", { kind: "decide", outcome: "suggest", suggestedIntakeId: INTAKE_TWO });
    assert.equal((await send("tess", { uid: "cora" })).status, 409);
    await decide("tess", "bea", accept);
    const done = await send("tess", { uid: "bea" });
    assert.deepEqual([done.status, done.body.emailed], [200, true]);
    assert.equal((await send("tess", { uid: "bea" })).status, 409);
    assert.equal(world.mail.length, 1);
  });

  test("a lead's Ready to send holds no admin-only block", async () => {
    reset(seed());
    const view = await ready("tess");
    const text = JSON.stringify(view.body);
    for (const key of ["assessment", "pangram", "claude"]) assert.ok(!text.toLowerCase().includes(key), key);
  });
});

describe("the test to yourself", () => {
  test("goes to the caller's own address only and makes the kind current", async () => {
    reset(seed([]));
    const done = await call("tess", testRoute.POST, P(), { body: { kind: "accept" } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    // CHANGED ON PURPOSE: the Accepted kind has two forms (before the groups are made; naming a group), and its test
    // sends both, each to the caller's own address.
    assert.deepEqual(world.mail.map((m) => m.to), [CAST.tess.email, CAST.tess.email]);
    for (const mail of world.mail) assert.match(mail.subject, /^\[Test\] /);
    assert.equal(world.db.read(settingsPath(INTAKE)).emailTests.accept.byUid, "tess");
    await decide("tess", "bea", accept);
    assert.equal((await send("tess", { uid: "bea" })).status, 200);
  });
});

describe("a reversal and an invitation", () => {
  test("a reversal is an admin's alone: the lead is told Not found, and the admin's own press sends the message", async () => {
    reset(seed(["accept", "not-this-time", "lets-talk", "reversal"]));
    await decide("tess", "bea", accept);
    assert.equal((await send("tess", { uid: "bea" })).status, 200);
    world.mail.length = 0;
    const body = { uid: "bea", reason: "Wrong person", message: "We got that wrong, Bea." };
    for (const who of [...NOT_THEM, "tess"]) assert.deepEqual([(await reverse(who, body)).status], [404], who);
    assert.equal((await reverse("zach", { ...body, message: " " })).status, 400);
    assert.equal(world.mail.length, 0);
    const done = await reverse("zach", body);
    assert.deepEqual([done.status, done.body.emailed], [200, true]);
    assert.equal(world.db.read(appPath("bea")).result, null);
    assert.equal(world.mail.length, 1);
    assert.equal((await reverse("zach", body)).status, 409);
  });

  test("an invitation is a decider's: others are told Not found", async () => {
    reset({ ...applySeed({ intake: { joinMode: "invitation" } }), [settingsPath(INTAKE)]: tested(["invitation"]) });
    for (const who of NOT_THEM) assert.equal((await call(who, inviteRoute.POST, P(), { body: { uid: "ines" } })).status, 404, who);
    const done = await call("tess", inviteRoute.POST, P(), { body: { uid: "ines" } });
    assert.deepEqual([done.status, done.body.emailed], [200, true]);
    assert.equal(world.mail.length, 1);
    assert.equal((await call("tess", inviteRoute.POST, P(), { body: {} })).status, 400);
  });
});

describe("the ticked rows, and an email sent again", () => {
  test("Send n now sends only the ticked rows, and says what it left and why", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await decide("tess", "ines", { kind: "decide", outcome: "not-this-time" });
    await decide("tess", "cora", { kind: "decide", outcome: "suggest", suggestedIntakeId: INTAKE_TWO });
    const some = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["ines", "cora"] } });
    assert.deepEqual([some.body.sent, some.body.emailed, some.body.untested], [1, 1, 1]);
    assert.equal(world.db.read(appPath("bea")).result, undefined, "an unticked row stays where it was");
    assert.equal((await call("tess", sendAllRoute.POST, P(), { body: { uids: "everybody" } })).status, 400);
    const rest = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["bea", "ines", "cora"] } });
    assert.deepEqual([rest.body.sent, rest.body.notEmailed], [1, 0]);
  });

  test("a body that is absent, cannot be read, or names no list is a 400, never every row, and nothing is sent", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    const before = JSON.stringify(world.db.read(appPath("bea")));
    for (const body of [undefined, {}, { uids: null }, { uids: "bea" }, { uids: [3] }]) {
      const refused = await call("tess", sendAllRoute.POST, P(), body === undefined ? {} : { body });
      assert.equal(refused.status, 400, JSON.stringify(body));
    }
    // What the route reads an unreadable or absent body as is null: refused, not "every row".
    const parse = await made.lib("applications", "intakes", "decide", "parse.ts");
    for (const body of [null, undefined, "x", [], {}]) assert.equal(parse.parseSendAll(body).ok, false, String(body));
    // The yes to going past the places is false unless it is a strict true; anything else that is not a boolean is refused.
    assert.deepEqual(parse.parseSendAll({ uids: ["bea", "bea"] }), { ok: true, value: { uids: ["bea"], confirmOverPlaces: false } });
    assert.deepEqual(parse.parseSendAll({ uids: ["bea"], confirmOverPlaces: true }), { ok: true, value: { uids: ["bea"], confirmOverPlaces: true } });
    for (const yes of ["true", 1, null, {}]) assert.equal(parse.parseSendAll({ uids: ["bea"], confirmOverPlaces: yes }).ok, false, JSON.stringify(yes));
    assert.equal(JSON.stringify(world.db.read(appPath("bea"))), before);
    assert.equal(world.mail.length, 0);
  });

  test("the Ready to send route answers every field the page's first draw has, so a field added later cannot be dropped", async () => {
    reset(seed());
    const lib = await made.lib("applications", "intakes", "decide", "read.ts");
    const page = await lib.readReadyToSend(world.db, { ...CAST.tess }, TERM, INTAKE);
    const route = await ready("tess");
    assert.equal(route.status, 200);
    assert.deepEqual(Object.keys(route.body).sort(), Object.keys(page.value).sort());
    assert.ok("sharedInbox" in route.body);
  });

  test("an email that did not go is not counted as emailed, and a decider sends it again once", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    world.mailFate = () => "suppressed";
    const sent = await send("tess", { uid: "bea" });
    assert.deepEqual([sent.status, sent.body.emailed, sent.body.why], [200, false, "that address is suppressed"]);
    const view = await ready("tess");
    assert.deepEqual(view.body.emailNotSent.map((row) => row.uid), ["bea"]);
    for (const who of NOT_THEM) assert.deepEqual([(await call(who, resendRoute.POST, P(), { body: { uid: "bea" } })).status], [404], who);
    world.mailFate = null;
    const again = await call("tess", resendRoute.POST, P(), { body: { uid: "bea" } });
    assert.deepEqual([again.status, again.body.emailed], [200, true]);
    assert.equal((await call("tess", resendRoute.POST, P(), { body: { uid: "bea" } })).status, 409);
    assert.deepEqual((await ready("tess")).body.emailNotSent, []);
  });
});
