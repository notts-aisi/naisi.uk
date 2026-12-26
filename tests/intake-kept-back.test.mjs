/**
 * AN APPLICATION SENT BY AN ACCOUNT THAT IS NOT CHECKED YET IS KEPT BACK (run via `npm test`).
 *
 * A waiting account (`pending`) whose university email is absent or not confirmed at the moment of the send
 * CAN send. The application is sent and locked like any other, with one more stored fact (`keptBack`), and is
 * kept out of review until an admin lets it through. Run for real against a small in-memory Firestore, as every
 * kind of caller. Held here:
 *
 * 1. THE SEND: both kinds of waiting account send (200) and are marked; an approved member's send is untouched;
 *    neither question lock is stamped, and no receipt email goes.
 * 2. NOT IN REVIEW: in no reviewer's queue, no batch, no count or tile, none of the five email groups, cannot be
 *    opened, reviewed or decided, and never in "Ready to send".
 * 3. THE DECIDERS' BLOCK: "Sent, waiting for a check" is in an admin's and the lead's view, with why and whether
 *    the address was confirmed since, and in no reviewer's payload (the key is absent). Only an admin has the button.
 * 4. LETTING ONE THROUGH: an admin alone; the lead is told so; anybody else is told "Not found"; the locks are
 *    stamped then; the one receipt goes once; it cannot be put back; a changed question holds it.
 * 5. THE MARK READS FAIL-CLOSED, and the stage is one function.
 * 6. SOMEBODY WITH NO PROFILE cannot START an application, and somebody who has one is not locked out.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { INTAKE, INTAKE_TWO, OWN_A, SHARED_A, TERM, appPath, applySeed, setPath, settingsPath, words } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeKeptBack", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      '  return globalThis["__intakeKeptBack"].viewAs ? globalThis["__intakeKeptBackNR"].json({ error: "view-as" }, { status: 403 }) : null;\n' +
      "}\n" +
      'export async function getImpersonator() { return globalThis["__intakeKeptBack"].viewAs ? { actorUid: "zach", actorName: "Zach" } : null; }\n' +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  // The throttles count as the real ones do, and each test starts them afresh: the suite makes far more presses for
  // one account than a person would in ten minutes.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeKeptBackHits ??= new Map());\n" +
      "export function rateLimit(key, max) {\n" +
      "  const n = (hits.get(key) ?? 0) + 1; hits.set(key, n);\n" +
      "  return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 };\n" +
      "}\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, call, everything, formRoute, lib, loadTs } = made;
const reset = (seeded) => {
  globalThis.__intakeKeptBackHits?.clear();
  return made.reset(seeded);
};

const saveRoute = await formRoute("intakes", "[intakeId]", "application");
const sendRoute = await formRoute("intakes", "[intakeId]", "application", "send");
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const mineRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "mine");
const setupRoute = await formRoute("programmes", "[programmeId]", "review", "setup");
const throughRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "let-through");
const stageEmailRoute = await formRoute("programmes", "[programmeId]", "stage-emails");
const readyRoute = await formRoute("programmes", "[programmeId]", "decide", "ready");
const normalise = await lib("applications", "intakes", "apply", "normalise.ts");
const stageLib = await lib("applications", "intakes", "review", "stage.ts");
const groupsLib = await lib("applications", "intakes", "stageEmail", "groups.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const applyStore = await lib("applications", "intakes", "apply", "store.ts");
const applyModel = await lib("applications", "intakes", "apply", "model.ts");
const letThroughLib = await lib("applications", "intakes", "review", "letThrough.ts");

// The view-as guard answers with a real `NextResponse`, as the site's does.
{
  made.world.user = null;
  const probe = await saveRoute.PUT(new Request("https://naisi.invalid/api", { method: "PUT", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeKeptBackNR = probe?.constructor;
}

for (const [uid, role, name, su] of [
  ["rhea", "committee", "Rhea Vance", true],
  ["pia", "pending", "Pia Novak", false],
  ["cora", "member", "Cora Hale", false],
]) {
  CAST[uid] = session(uid, role, su, name);
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = () => new Date();
const user = (uid) => ({ uid, email: CAST[uid].email, role: CAST[uid].role, displayName: CAST[uid].displayName });

function seed({ over = {} } = {}) {
  const base = applySeed({
    term: { reviewerUids: ["tess", "lloyd", "rhea", "nadia"] },
    intake: { reviewerUids: ["lloyd", "rhea"] },
    over: {
      [settingsPath(INTAKE)]: { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null },
      ...over,
    },
  });
  base["users/rhea"] = userDoc(CAST.rhea);
  base["users/pia"] = userDoc(CAST.pia);
  base["users/cora"] = userDoc(CAST.cora);
  // Wen: waiting, university email there and NOT confirmed (the world's own). Pia: waiting, no university email.
  delete base["users/pia"].profile.universityEmail;
  base["users/pia"].profile.uniEmailVerifiedAt = null;
  return base;
}
const fresh = (options) => reset(seed(options));

const P = (intakeId = INTAKE) => ({ roundId: TERM, intakeId });
const Q = (intakeId = INTAKE) => ({ roundId: TERM, programmeId: intakeId });
const put = (who, body, extra = {}) => call(who, saveRoute.PUT, P(), { body, ...extra });
const send = (who, extra = {}) => call(who, sendRoute.POST, P(), extra);
const FULL_WEEK = Array.from({ length: 7 }, () => "f".repeat(12));
const answers = (setId, values) => ({ kind: "answers", setId, answers: values });

async function fillIn(who) {
  assert.equal((await put(who, answers(SHARED_A, { hope: words(10) }))).status, 200);
  assert.equal((await put(who, answers(OWN_A, { explain: words(5) }))).status, 200);
  assert.equal((await put(who, { kind: "week", days: FULL_WEEK })).status, 200);
  // Every application asks the person's main campus, and is not sent without it.
  assert.equal((await put(who, { kind: "campus", campus: "jubilee" })).status, 200);
}
const list = (who, query = "", extra = {}) => call(who, listRoute.GET, Q(), { query, ...extra });
const one = (who, uid, extra = {}) => call(who, oneRoute.GET, { ...Q(), uid }, extra);
const through = (who, uid, extra = {}) => call(who, throughRoute.POST, { ...Q(), uid }, extra);
const text = (response) => JSON.stringify(response.body);

/** Everybody sends: bea (member), wen (waiting, unconfirmed) and pia (waiting, no university email). */
async function everybodySends() {
  fresh();
  for (const who of ["bea", "wen", "pia"]) {
    await fillIn(who);
    const sent = await send(who);
    assert.equal(sent.status, 200, `${who}: ${text(sent)}`);
  }
}

describe("1. the send", () => {
  test("a waiting account with an unconfirmed university email sends, is locked, and is marked", async () => {
    fresh();
    await fillIn("wen");
    const sent = await send("wen");
    assert.equal(sent.status, 200, text(sent));
    assert.equal(sent.body.keptBack, true);
    const stored = world.db.read(appPath("wen"));
    assert.equal(stored.stage, "sent");
    assert.ok(stored.sentAt instanceof Date);
    assert.equal(stored.keptBack.reason, "unconfirmed-email");
    assert.equal(stored.keptBack.email, "unconfirmed");
    assert.ok(stored.keptBack.at instanceof Date);
    // Sent means locked: nothing changes it now.
    assert.equal((await put("wen", answers(OWN_A, { explain: words(6) }))).status, 409);
    assert.equal((await send("wen")).status, 409);
  });

  test("a waiting account with no university email at all sends the same way", async () => {
    fresh();
    await fillIn("pia");
    const sent = await send("pia");
    assert.equal(sent.status, 200, text(sent));
    assert.equal(world.db.read(appPath("pia")).keptBack.email, "none");
  });

  test("neither question lock is stamped, and no receipt goes, while it is kept back", async () => {
    fresh();
    await fillIn("wen");
    await send("wen");
    assert.equal(world.db.read(settingsPath(INTAKE)).questionsLockedAt, null);
    assert.ok(!world.db.read(`admissionRounds/${TERM}`).sharedLockedAt, "the term's lock is not stamped");
    assert.equal(world.mail.length, 0);
  });

  test("an approved member's send is untouched: no mark, both locks, one receipt", async () => {
    fresh();
    await fillIn("bea");
    const sent = await send("bea");
    assert.equal(sent.status, 200);
    assert.deepEqual(Object.keys(sent.body).sort(), ["href", "ok", "sentLabel"]);
    assert.equal("keptBack" in world.db.read(appPath("bea")), false);
    assert.ok(world.db.read(settingsPath(INTAKE)).questionsLockedAt instanceof Date);
    assert.ok(world.db.read(`admissionRounds/${TERM}`).sharedLockedAt instanceof Date);
    assert.equal(world.mail.length, 1);
  });

  test("a waiting account whose address HAS been confirmed, and any approved role, is never kept back", async () => {
    fresh();
    world.db.poke("users/wen", { "profile.uniEmailVerifiedAt": new Date() });
    await fillIn("wen");
    assert.equal((await send("wen")).status, 200);
    assert.equal("keptBack" in world.db.read(appPath("wen")), false);
    for (const role of ["member", "committee", "admin"]) {
      assert.equal(applyStore.keptBackFor({ role, about: { universityEmail: "", universityEmailVerified: false } }), null, role);
    }
    assert.equal(applyStore.keptBackFor({ role: "pending", about: { universityEmail: "x@nottingham.ac.uk", universityEmailVerified: false } }), "unconfirmed");
    assert.equal(applyStore.keptBackFor({ role: "pending", about: { universityEmail: "  ", universityEmailVerified: true } }), "none");
  });

  test("an account record with no role, or a word that is not an approved one, is judged as a waiting one", async () => {
    for (const role of ["", "rejected", "Member", "owner"]) {
      assert.equal(applyStore.keptBackFor({ role, about: { universityEmail: "", universityEmailVerified: false } }), "none", JSON.stringify(role));
      assert.equal(applyStore.keptBackFor({ role, about: { universityEmail: "x@nottingham.ac.uk", universityEmailVerified: false } }), "unconfirmed", JSON.stringify(role));
      assert.equal(applyStore.keptBackFor({ role, about: { universityEmail: "x@nottingham.ac.uk", universityEmailVerified: true } }), null, JSON.stringify(role));
    }
    // Through the send itself: the record's role is not a string at all, and the session says member.
    fresh();
    world.db.poke("users/wen", { role: null });
    await fillIn("wen");
    world.mail.length = 0;
    await applyStore.sendIntakeApplication(world.db, { ...user("wen"), role: "member" }, TERM, INTAKE, NOW());
    assert.ok(world.db.read(appPath("wen")).keptBack, "a record with no role sent straight into review");
    assert.equal(world.db.read(settingsPath(INTAKE)).questionsLockedAt ?? null, null);
    assert.equal(world.mail.length, 0);
  });

  test("the role is read from the account in the send's transaction, not from the session", async () => {
    fresh();
    await fillIn("wen");
    // The session says member; the account document says waiting: the document decides.
    await applyStore.sendIntakeApplication(world.db, { ...user("wen"), role: "member" }, TERM, INTAKE, NOW());
    assert.ok(world.db.read(appPath("wen")).keptBack);
    // And an account approved since the session was made is not kept back.
    fresh();
    world.db.poke("users/wen", { role: "member" });
    await fillIn("wen");
    await applyStore.sendIntakeApplication(world.db, { ...user("wen"), role: "pending" }, TERM, INTAKE, NOW());
    assert.equal("keptBack" in world.db.read(appPath("wen")), false);
  });
});

describe("2. it is not in review", () => {
  test("a reviewer's queue and a reviewer's one-application read carry nothing of it", async () => {
    await everybodySends();
    for (const who of ["lloyd", "rhea"]) {
      const queue = await list(who);
      assert.equal(queue.status, 200);
      assert.deepEqual(queue.body.view.rows.map((row) => row.uid), ["bea"], who);
      assert.equal(queue.body.view.total, 1);
      assert.ok(!/Wen|Pia|wen@|pia@/.test(text(queue)), `${who}'s queue names a kept-back application`);
      for (const uid of ["wen", "pia"]) {
        const opened = await one(who, uid);
        assert.equal(opened.status, 404, `${who} opens ${uid}`);
        assert.deepEqual(opened.body, { error: "Not found" });
      }
    }
  });

  test("a reviewer cannot write a review of it", async () => {
    await everybodySends();
    const body = { scores: {}, notes: {}, sectionNotes: {}, candidateNote: "", lean: "accept", flag: null, submit: true };
    for (const uid of ["wen", "pia"]) {
      const saved = await call("lloyd", mineRoute.PUT, { ...Q(), uid }, { body });
      assert.equal(saved.status, 404, uid);
    }
    assert.equal(world.db.paths().filter((path) => path.startsWith("intakeReviews/") && /wen|pia/.test(path)).length, 0);
  });

  test("it is in no count, tile or row of the deciders' list, and is the block's alone", async () => {
    await everybodySends();
    for (const who of ["zach", "tess"]) {
      const all = await list(who, "?view=all");
      assert.equal(all.status, 200, who);
      const view = all.body.view;
      assert.deepEqual(view.rows.map((row) => row.uid), ["bea"], who);
      assert.equal(view.total, 1);
      assert.equal(view.counts.sent, 1);
      assert.equal(view.counts.started, 0);
      assert.equal(Object.values(view.counts).reduce((a, b) => a + b, 0), view.counts.sent, "counted once, at one stage");
      assert.ok(!("kept-back" in view.counts), "no tile for it");
      assert.equal(view.waiting.count, 2);
      // A filter for any stage never finds it.
      for (const stage of ["sent", "started", "in-review"]) {
        const filtered = await list(who, `?view=all&stage=${stage}`);
        assert.ok(!filtered.body.view.rows.some((row) => row.uid === "wen" || row.uid === "pia"), stage);
      }
      // Nor does a search for its name.
      assert.deepEqual((await list(who, "?view=all&q=Wen")).body.view.rows, []);
    }
  });

  test("it is in none of the five email-by-stage groups", async () => {
    await everybodySends();
    const view = await call("zach", stageEmailRoute.GET, Q());
    assert.equal(view.status, 200);
    const counts = Object.fromEntries(view.body.groups.map((g) => [g.id, g.count]));
    assert.equal(counts.everyone, 1, "only the member's, not the two kept back");
    for (const group of ["started", "in-review", "on-hold", "accepted-no-reply", "everyone"]) {
      for (const fact of [{ stage: "sent", wasSent: true, keptBack: true, resultOutcome: null, resultWasSent: false, invited: false, replyGiven: false, decision: null }]) {
        assert.equal(groupsLib.inGroup(group, { uid: "x", ...fact }, true), false, group);
      }
    }
    // The same fact, not kept back, is in groups: the check is the mark and nothing else.
    assert.equal(groupsLib.inGroup("everyone", { uid: "x", stage: "sent", wasSent: true, resultOutcome: null, resultWasSent: false, invited: false, replyGiven: false, decision: null }, true), true);
  });

  test("a split evenly never assigns it to a batch, and a batch made from a filter cannot name it", async () => {
    await everybodySends();
    const split = await call("tess", setupRoute.PUT, Q(), { body: { kind: "split" } });
    assert.equal(split.status, 200, text(split));
    const batches = world.db.read(settingsPath(INTAKE)).batches;
    const assigned = batches.flatMap((batch) => batch.applicantUids);
    assert.deepEqual(assigned, ["bea"]);
    assert.ok(!assigned.includes("wen") && !assigned.includes("pia"));
    // Named by hand, it is dropped: the writer asks again that each is sent and NOT kept back.
    // Pressed again, there is nothing in no batch to deal: it refuses and moves nothing, and the kept-back ones stay out.
    const again = await call("tess", setupRoute.PUT, Q(), { body: { kind: "split" } });
    assert.equal(again.status, 409);
    assert.deepEqual(world.db.read(settingsPath(INTAKE)).batches.flatMap((batch) => batch.applicantUids), ["bea"]);
  });

  test("it cannot be decided, and Ready to send never lists it", async () => {
    await everybodySends();
    const decided = await storeLib.changeDecision(world.db, CAST.tess, TERM, INTAKE, "wen", { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null }, NOW());
    assert.equal(decided.ok, false);
    assert.equal(decided.status, 409);
    assert.equal(world.db.read(`intakeDecisions/${TERM}__${INTAKE}__wen`), undefined);
    const ready = await call("tess", readyRoute.GET, Q());
    assert.equal(ready.status, 200);
    assert.ok(!/Wen|Pia/.test(text(ready)));
    // Even a decision somebody planted for it is not listed.
    world.db.seed(`intakeDecisions/${TERM}__${INTAKE}__wen`, { termId: TERM, intakeId: INTAKE, uid: "wen", outcome: "accept", decidedByUid: "tess" });
    assert.ok(!/Wen/.test(text(await call("tess", readyRoute.GET, Q()))));
  });
});

describe("3. the deciders' block", () => {
  test("an admin and the lead see the block, with why, when, and whether the address was confirmed since", async () => {
    await everybodySends();
    world.db.poke("users/wen", { "profile.uniEmailVerifiedAt": new Date() });
    for (const who of ["zach", "tess"]) {
      const waiting = (await list(who, "?view=all")).body.view.waiting;
      assert.equal(waiting.count, 2);
      assert.deepEqual(waiting.rows.map((row) => row.uid).sort(), ["pia", "wen"]);
      const wen = waiting.rows.find((row) => row.uid === "wen");
      const pia = waiting.rows.find((row) => row.uid === "pia");
      assert.equal(wen.name, "Wen Zhao");
      assert.equal(wen.why, "Email confirmed, ready to let through", "confirmed since, read live from the account");
      assert.equal(wen.confirmedSince, true);
      assert.equal(waiting.ready, 1);
      assert.equal(waiting.rows[0].uid, "wen", "ready rows are listed first");
      assert.match(wen.sentLine, /^Sent /);
      assert.equal(pia.why, "No university email");
      assert.equal(pia.confirmedSince, false);
    }
  });

  test("only an admin has the button: the lead's block says canLetThrough is false", async () => {
    await everybodySends();
    assert.equal((await list("zach", "?view=all")).body.view.waiting.canLetThrough, true);
    assert.equal((await list("tess", "?view=all")).body.view.waiting.canLetThrough, false);
  });

  test("no reviewer's payload has the block, the count or any key for it", async () => {
    await everybodySends();
    for (const who of ["lloyd", "rhea"]) {
      const queue = await list(who);
      assert.ok(!("waiting" in queue.body.view));
      assert.ok(!/waiting|kept|check/i.test(text(queue)), `${who}: ${text(queue)}`);
      const all = await list(who, "?view=all");
      assert.equal(all.status, 403, "a reviewer has no deciders' list");
      assert.ok(!/waiting/i.test(text(all)));
    }
  });

  test("a lead of another intake, a member and a stranger read nothing of it", async () => {
    await everybodySends();
    for (const who of ["nadia", "cora", "yusuf", "bea"]) {
      for (const response of [await list(who, "?view=all"), await list(who), await one(who, "wen")]) {
        assert.ok(response.status === 404 || response.status === 403, `${who} ${response.status}`);
        assert.ok(!/Wen|Pia|waiting/.test(text(response)), who);
      }
    }
  });
});

describe("4. letting one through", () => {
  test("an admin lets one through: the mark clears, who and when are kept, the locks are stamped, one receipt goes", async () => {
    await everybodySends();
    world.mail.length = 0;
    const response = await through("zach", "wen");
    assert.equal(response.status, 200, text(response));
    const stored = world.db.read(appPath("wen"));
    assert.equal("keptBack" in stored, false);
    assert.equal(stored.letThrough.byUid, "zach");
    assert.ok(stored.letThrough.at instanceof Date);
    assert.equal(stored.stage, "sent");
    assert.ok(world.db.read(settingsPath(INTAKE)).questionsLockedAt instanceof Date);
    assert.ok(world.db.read(`admissionRounds/${TERM}`).sharedLockedAt instanceof Date);
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, "wen@example.com");
    assert.equal(world.mail[0].kind, "application");
    // From now on it is an ordinary sent application: in the queue and the counts, and out of the block.
    assert.deepEqual((await list("lloyd")).body.view.rows.map((row) => row.uid).sort(), ["bea", "wen"]);
    const view = (await list("zach", "?view=all")).body.view;
    assert.equal(view.counts.sent, 2);
    assert.deepEqual(view.waiting.rows.map((row) => row.uid), ["pia"]);
    assert.equal((await one("lloyd", "wen")).status, 200);
  });

  test("it cannot be put back, and a second press emails nobody", async () => {
    await everybodySends();
    world.mail.length = 0;
    assert.equal((await through("zach", "wen")).status, 200);
    const again = await through("zach", "wen");
    assert.equal(again.status, 409);
    assert.equal(again.body.error, applyModel.KEPT_BACK_ALREADY_THROUGH);
    assert.equal(world.mail.length, 1);
  });

  test("an account turned down in Approvals since it sent is in nobody's block and cannot be let through, confirmed address or not", async () => {
    await everybodySends();
    world.db.poke("users/wen", { role: "rejected", "profile.uniEmailVerifiedAt": new Date() });
    for (const who of ["zach", "tess"]) {
      const waiting = (await list(who, "?view=all")).body.view.waiting;
      assert.deepEqual(waiting.rows.map((row) => row.uid), ["pia"], who);
      assert.equal(waiting.count, 1);
      assert.equal(waiting.ready, 0);
    }
    const before = everything();
    world.mail.length = 0;
    const refused = await through("zach", "wen");
    assert.equal(refused.status, 409, text(refused));
    assert.equal(refused.body.error, applyModel.KEPT_BACK_ACCOUNT_REFUSED);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    assert.deepEqual((await list("lloyd")).body.view.rows.map((row) => row.uid), ["bea"]);
    // Taken back in Approvals, it is in the block again and can be let through.
    world.db.poke("users/wen", { role: "pending" });
    assert.deepEqual((await list("zach", "?view=all")).body.view.waiting.rows.map((row) => row.uid).sort(), ["pia", "wen"]);
    assert.equal((await through("zach", "wen")).status, 200);
  });

  test("an admin whose own record is no longer an admin's lets nothing through, whatever their session says", async () => {
    await everybodySends();
    // The session was made while Zach was an admin; the record has changed since. The writer is called as the route
    // calls it, with that session.
    const session = user("zach");
    assert.equal(session.role, "admin");
    world.db.poke("users/zach", { role: "committee" });
    const before = everything();
    const refused = await letThroughLib.letKeptBackThrough(world.db, session, TERM, INTAKE, "wen", NOW());
    assert.deepEqual({ ok: refused.ok, status: refused.status, error: refused.error }, { ok: false, status: 403, error: applyModel.KEPT_BACK_ONLY_ADMINS });
    assert.equal(everything(), before);
    // The same press with the record an admin's goes through, so it is the record that refused.
    world.db.poke("users/zach", { role: "admin" });
    assert.equal((await letThroughLib.letKeptBackThrough(world.db, session, TERM, INTAKE, "wen", NOW())).ok, true);
  });

  test("the lead is told it is an admin's, and nothing changes", async () => {
    await everybodySends();
    const before = everything();
    const refused = await through("tess", "wen");
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error, applyModel.KEPT_BACK_ONLY_ADMINS);
    assert.equal(everything(), before);
  });

  test("a reviewer, another intake's lead, a member, a stranger, the applicant, signed out and a view-as session are refused and nothing changes", async () => {
    await everybodySends();
    const before = everything();
    for (const who of ["lloyd", "rhea", "nadia", "cora", "yusuf", "wen", "bea"]) {
      assert.equal((await through(who, "wen")).status, 404, who);
    }
    assert.equal((await through(null, "wen")).status, 401);
    for (const who of ["zach", "tess"]) {
      const refused = await through(who, "wen", { viewAs: true });
      assert.equal(refused.status, 403);
      assert.equal(refused.body.error, "view-as");
    }
    assert.equal(everything(), before);
  });

  test("an admin cannot let through their own application, and an application that is not kept back is refused", async () => {
    fresh();
    world.db.seed(appPath("zach"), { ...world.db.read(appPath("wen") ?? "") ?? {}, termId: TERM, intakeId: INTAKE, uid: "zach", stage: "sent", sentAt: new Date(), keptBack: { reason: "unconfirmed-email", email: "none", at: new Date() }, answers: {}, email: "zach@example.com", displayName: "Zach" });
    assert.equal((await through("zach", "zach")).status, 404);
    world.db.seed(appPath("bea"), { termId: TERM, intakeId: INTAKE, uid: "bea", stage: "sent", sentAt: new Date(), answers: {}, email: "bea@example.com", displayName: "Bea" });
    assert.equal((await through("zach", "bea")).status, 409);
    assert.equal((await through("zach", "nobody-here")).status, 409);
  });

  test("a term that is archived takes no let-through", async () => {
    await everybodySends();
    world.db.poke(`admissionRounds/${TERM}`, { archived: true });
    const refused = await through("zach", "wen");
    assert.equal(refused.status, 409);
    assert.ok(world.db.read(appPath("wen")).keptBack);
  });

  test("when the questions changed so that the stored answers no longer fit, it stays waiting and says so", async () => {
    await everybodySends();
    // A required question was added to the course's own section after the send (the locks were not stamped).
    const set = world.db.read(setPath(OWN_A));
    world.db.poke(setPath(OWN_A), {
      questions: [...set.questions, { id: "newq", text: "A new question?", help: "", type: "short", options: [], minWords: null, maxWords: null, required: true, scored: false }],
    });
    world.db.poke(settingsPath(INTAKE), { questionsLockedAt: null });
    world.mail.length = 0;
    const refused = await through("zach", "wen");
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, applyModel.KEPT_BACK_NO_LONGER_FITS);
    assert.ok(world.db.read(appPath("wen")).keptBack, "it stays kept back");
    assert.equal(world.db.read(settingsPath(INTAKE)).questionsLockedAt ?? null, null, "and the lock is not stamped");
    assert.equal(world.mail.length, 0);
  });

  test("the mark cleared, a sent application is an ordinary one for every writer", async () => {
    await everybodySends();
    assert.equal((await through("zach", "pia")).status, 200);
    const body = { scores: {}, notes: {}, sectionNotes: {}, candidateNote: "", lean: "accept", flag: null, submit: true };
    assert.equal((await call("lloyd", mineRoute.PUT, { ...Q(), uid: "pia" }, { body })).status, 200);
  });
});

describe("5. the mark reads fail-closed, and the stage is one function", () => {
  const id = `${TERM}__${INTAKE}__wen`;
  test("absent and null are not kept back; anything else that is there is", () => {
    for (const absent of [undefined, null]) assert.equal(normalise.readKeptBack(absent), null);
    const base = { stage: "sent", sentAt: new Date() };
    assert.equal(normalise.normaliseIntakeApplication(id, base).keptBack, null);
    assert.equal(normalise.normaliseIntakeApplication(id, { ...base, keptBack: null }).keptBack, null);
    for (const unreadable of [true, "yes", 7, [], {}, { reason: "something else" }, { reason: 5 }]) {
      const read = normalise.normaliseIntakeApplication(id, { ...base, keptBack: unreadable }).keptBack;
      assert.equal(read?.reason, "unreadable", JSON.stringify(unreadable));
    }
    const good = normalise.readKeptBack({ reason: "unconfirmed-email", email: "none", at: new Date(0) });
    assert.deepEqual([good.reason, good.email], ["unconfirmed-email", "none"]);
  });

  test("an unreadable mark keeps an application out of the queue, and counts as nothing else", async () => {
    fresh({ over: { [appPath("bea")]: { termId: TERM, intakeId: INTAKE, uid: "bea", stage: "sent", sentAt: new Date(), answers: {}, email: "bea@example.com", displayName: "Bea Lindqvist", keptBack: "??" } } });
    assert.deepEqual((await list("lloyd")).body.view.rows, []);
    const view = (await list("zach", "?view=all")).body.view;
    assert.equal(view.total, 0);
    assert.equal(view.waiting.count, 1);
    // Bea's account has a confirmed address, so the unreadable mark reads as ready for an admin to look at.
    assert.equal(view.waiting.rows[0].why, "Email confirmed, ready to let through");
  });

  test("the stage function gives kept-back first, and no filter, tile or count matches it", () => {
    const input = { applicationStage: "sent", keptBack: true, reviewsSubmitted: 3, decision: { outcome: "accept", hold: null, wasSent: false, unreadable: false } };
    assert.equal(stageLib.stageOf(input), "kept-back");
    assert.equal(stageLib.stageOf({ ...input, keptBack: false }), "ready-to-send");
    assert.equal(stageLib.stageOf({ ...input, keptBack: undefined }), "ready-to-send");
    assert.equal(stageLib.stageMatches("sent", "kept-back"), false);
    const counts = stageLib.stageCounts(["kept-back", "sent", "kept-back"]);
    assert.equal(counts.sent, 1);
    assert.ok(!("kept-back" in counts));
    assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 1);
  });
});

/** A request from a signed-in account that has NO `users` document: a session the site gives such an account, and nothing stored. */
async function callAsNobodyStored(handler, params, body) {
  world.user = { uid: "nia", email: "nia@example.com", displayName: "Nia Fox", role: "pending", suRecognised: false, admissionsReviewer: false, permissions: {} };
  world.viewAs = false;
  world.course = false;
  const response = await handler(
    new Request("https://naisi.invalid/api", { method: handler.name, headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.9.9" }, body: body === undefined ? undefined : JSON.stringify(body) }),
    { params: Promise.resolve(params) },
  );
  return { status: response.status, body: structuredClone(response.body) };
}

describe("3b. confirming the email, and what letting through keeps", () => {
  test("a ready row is first, the heading counts them, and confirming lets nothing through by itself", async () => {
    await everybodySends();
    // Pia sent first; Wen later: before confirming, the oldest is first.
    world.db.poke(appPath("pia"), { sentAt: new Date("2027-01-02T10:00:00Z") });
    world.db.poke(appPath("wen"), { sentAt: new Date("2027-01-05T10:00:00Z") });
    let waiting = (await list("zach", "?view=all")).body.view.waiting;
    assert.deepEqual(waiting.rows.map((row) => row.uid), ["pia", "wen"]);
    assert.equal(waiting.ready, 0);
    world.db.poke("users/wen", { "profile.uniEmailVerifiedAt": new Date() });
    waiting = (await list("zach", "?view=all")).body.view.waiting;
    assert.deepEqual(waiting.rows.map((row) => row.uid), ["wen", "pia"]);
    assert.equal(waiting.ready, 1);
    const model = await lib("applications", "intakes", "review", "model.ts");
    assert.equal(model.waitingHeading(waiting.count, waiting.ready), "Sent, waiting for a check · 2 (1 ready to let through)");
    assert.equal(model.READY_TO_LET_THROUGH, "Email confirmed, ready to let through");
    assert.ok(world.db.read(appPath("wen")).keptBack, "confirming does not let it through");
    assert.deepEqual((await list("lloyd")).body.view.rows.map((row) => row.uid), ["bea"]);
  });

  test("letting through keeps the ORIGINAL send: sent before the apply-by date and let through after it is not late", async () => {
    fresh();
    await fillIn("wen");
    await send("wen");
    const sentAt = world.db.read(appPath("wen")).sentAt;
    assert.equal(world.db.read(appPath("wen")).afterDeadline, false);
    // Time passes: the apply-by date goes by before an admin lets it through.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applyBy`]: new Date(Date.now() - 86_400_000) });
    assert.equal((await through("zach", "wen")).status, 200);
    const after = world.db.read(appPath("wen"));
    assert.equal(after.afterDeadline, false);
    assert.equal(after.sentAt.getTime(), sentAt.getTime());
    assert.equal(after.letThrough.byUid, "zach");
    assert.ok(after.letThrough.at instanceof Date);
    const row = (await list("zach", "?view=all")).body.view.rows.find((each) => each.uid === "wen");
    assert.equal(row.afterDeadline, false);
    assert.ok(!/after the deadline/.test(row.sentLine));
    const mine = await lib("applications", "intakes", "apply", "mine.ts");
    const page = await mine.loadOwnApplicationPage(world.db, user("wen"), TERM, INTAKE, new Date(Date.now() - 3_600_000));
    assert.ok(page.sentLabel);
  });

  test("the Confirm it now button: starts the existing flow for an address, with a way back on this site only; none for no address", async () => {
    const target = await lib("applications", "intakes", "apply", "confirmTarget.ts");
    const about = (over) => ({ universityEmail: "wen@students.example.com", universityEmailVerified: false, preferredName: "Wen", ...over });
    const back = `/applications/${TERM}/${INTAKE}`;
    assert.deepEqual(target.confirmTargetOf(about({}), back), { address: "wen@students.example.com", preferredName: "Wen", back });
    assert.equal(target.confirmTargetOf(about({ universityEmailVerified: true }), back), null);
    // No address: nothing to confirm, so the target has no address and the button draws nothing.
    assert.equal(target.confirmTargetOf(about({ universityEmail: "  " }), back).address, null);
    // A way back that is not a path of this site's allowed list is dropped, not carried.
    for (const bad of ["https://evil.example/x", "//evil.example", "/admin", "/applications/../admin", "/%2Fevil.example", "/\\evil"]) {
      assert.equal(target.confirmTargetOf(about({}), bad).back, null, bad);
    }
    const W = await loadTs(join("features", "applications", "applyIntake", "words.ts"));
    assert.equal(W.CONFIRM_NOW, "Confirm it now");
    const button = (await import("node:fs")).readFileSync(join(process.cwd(), "src/features/applications/applyIntake/ConfirmEmailButton.tsx"), "utf8");
    assert.match(button, /sendConfirmationLink/);
    const client = (await import("node:fs")).readFileSync(join(process.cwd(), "src/features/applications/applyIntake/confirmClient.ts"), "utf8");
    assert.match(client, /\/api\/verify-email\/send/);
    // No address: the button draws the small form that adds one (tests/intake-waiting-address.test.mjs), not a button for nothing.
    assert.match(button, /if \(!address \|\| editing\)/);
  });

  test("an account with no university address reads only what is true of it, and has no address to send a link to", async () => {
    const W = await loadTs(join("features", "applications", "applyIntake", "words.ts"));
    assert.equal(W.KEPT_BACK_BEFORE_SENDING_NO_ADDRESS, "You can send this now. We’ll read it once we’ve checked your account.");
    assert.equal(W.keptBackSent("5 Feb 2027", true), "Sent 5 Feb 2027. We’ll read it once we’ve checked your account.");
    assert.equal(W.sentOn("5 Feb 2027", true, true), "Sent 5 Feb 2027. We’ll read it once we’ve checked your account.");
    assert.equal(W.keptBackSent("5 Feb 2027"), "Sent 5 Feb 2027. We’ll read it once your university email is confirmed and we’ve checked your account.");
    const mine = await lib("applications", "intakes", "apply", "mine.ts");
    fresh();
    await fillIn("pia");
    await send("pia");
    const lines = await mine.listOwnIntakeApplications(world.db, "pia", NOW());
    assert.equal(lines[0].confirm.address, null, "the page draws the no-address sentences and no button");
    assert.ok(!/link to the joining page|\/register/.test(JSON.stringify(lines[0])));
  });

  test("the way back: the send route carries a held return path inside the signed link, and the landing page offers it", async () => {
    const authReturn = await lib("authReturn.ts");
    const back = `/applications/${TERM}/${INTAKE}`;
    assert.equal(authReturn.safeFunnelReturn(back), back);
    for (const bad of ["https://evil.example/applications/x", "//evil.example/applications/x", "/%2Fevil.example", "/applications/%2e%2e/../x\u0000", "applications/x", "/applications/..\\x", "/applications/../admin"]) {
      assert.equal(authReturn.safeFunnelReturn(bad), null, bad);
    }
    assert.deepEqual([...authReturn.FUNNEL_RETURN_PREFIXES], ["/courses/", "/apply/", "/applications/"]);
    const { readFileSync } = await import("node:fs");
    const sendSrc = readFileSync(join(process.cwd(), "src/app/api/verify-email/send/route.ts"), "utf8");
    assert.match(sendSrc, /safeFunnelReturn\(body\.next\)/);
    assert.match(sendSrc, /signToken\(\{ s: "verify-uni-email", v: tokenId, \.\.\.\(back \? \{ n: back \} : \{\}\) \}/);
    const confirmSrc = readFileSync(join(process.cwd(), "src/lib/email/confirmUniEmailVerification.ts"), "utf8");
    assert.match(confirmSrc, /safeFunnelReturn\(payload\.n\)/);
    const pageSrc = readFileSync(join(process.cwd(), "src/app/verify-email/[tokenId]/page.tsx"), "utf8");
    assert.match(pageSrc, /result\.next \?/);
  });

  test("the list and the page carry the button's target while kept back, and none once the address is confirmed", async () => {
    const mine = await lib("applications", "intakes", "apply", "mine.ts");
    fresh();
    await fillIn("wen");
    await send("wen");
    let lines = await mine.listOwnIntakeApplications(world.db, "wen", NOW());
    assert.equal(lines[0].confirm.address, "wen@students.example.com");
    assert.equal((await mine.loadOwnApplicationPage(world.db, user("wen"), TERM, INTAKE, NOW())).confirm.address, "wen@students.example.com");
    world.db.poke("users/wen", { "profile.uniEmailVerifiedAt": new Date() });
    lines = await mine.listOwnIntakeApplications(world.db, "wen", NOW());
    assert.equal(lines[0].confirm, null);
    assert.equal(lines[0].keptBack, true, "still waiting for a check: confirming lets nothing through");
  });
});

describe("7. what the person reads", () => {
  test("the three sentences, as the owner wrote them, and none of the words an applicant never sees", async () => {
    const W = await loadTs(join("features", "applications", "applyIntake", "words.ts"));
    assert.equal(W.KEPT_BACK_BEFORE_SENDING, "You can send this now. We’ll read it once your university email is confirmed and we’ve checked your account.");
    assert.equal(W.keptBackSent("5 Feb 2027"), "Sent 5 Feb 2027. We’ll read it once your university email is confirmed and we’ve checked your account.");
    assert.equal(W.sentOn("5 Feb 2027", true), W.keptBackSent("5 Feb 2027"));
    assert.match(W.sentOn("5 Feb 2027"), /We’re reading applications as they come in/);
    for (const sentence of [W.KEPT_BACK_BEFORE_SENDING, W.keptBackSent("5 Feb 2027"), W.CONFIRM_NOW]) {
      assert.ok(!/\b(?:held|on hold|flagged|review queue|waitlist|rejected|pool|scores?|leans?)\b/i.test(sentence), sentence);
    }
  });

  test("once the address is confirmed and the account still waits, the page and the list stop saying it waits for the email", async () => {
    const W = await loadTs(join("features", "applications", "applyIntake", "words.ts"));
    const mine = await lib("applications", "intakes", "apply", "mine.ts");
    fresh();
    await fillIn("wen");
    await send("wen");
    const read = async () => ({
      line: (await mine.listOwnIntakeApplications(world.db, "wen", NOW()))[0],
      page: await mine.loadOwnApplicationPage(world.db, user("wen"), TERM, INTAKE, NOW()),
    });
    // An address still to confirm: the sentence waits for the email.
    let { line, page } = await read();
    for (const [confirm, keptBack] of [[line.confirm, line.keptBack], [page.confirm, page.keptBack]]) {
      assert.equal(W.onlyTheCheckLeft(confirm), false);
      assert.match(W.keptBackSent("5 Feb 2027", W.onlyTheCheckLeft(confirm)), /once your university email is confirmed and we’ve checked your account/);
      assert.equal(keptBack, true);
    }
    // The address is confirmed and the account still waits: only the check is left, said once, for both the page and the list.
    world.db.poke("users/wen", { "profile.uniEmailVerifiedAt": new Date() });
    ({ line, page } = await read());
    assert.equal(line.keptBack, true);
    assert.equal(page.keptBack, true);
    for (const confirm of [line.confirm, page.confirm]) {
      assert.equal(W.onlyTheCheckLeft(confirm), true);
      assert.equal(W.keptBackSent("5 Feb 2027", W.onlyTheCheckLeft(confirm)), "Sent 5 Feb 2027. We’ll read it once we’ve checked your account.");
      assert.equal(W.sentOn("5 Feb 2027", true, W.onlyTheCheckLeft(confirm)), "Sent 5 Feb 2027. We’ll read it once we’ve checked your account.");
    }
    // The three screens ask the one helper.
    const { readFileSync } = await import("node:fs");
    for (const file of ["src/app/(public)/applications/[roundId]/[intakeId]/page.tsx", "src/app/(public)/apply/[roundId]/[intakeId]/page.tsx", "src/app/(public)/applications/page.tsx"]) {
      assert.match(readFileSync(join(process.cwd(), file), "utf8"), /W\.onlyTheCheckLeft\(/, file);
    }
  });

  test("the pending account's line promises a place approves it only when its university email is confirmed", async () => {
    const W = await loadTs(join("features", "applications", "applyIntake", "words.ts"));
    assert.match(W.ABOUT_PENDING, /If you get a place and your university email is confirmed, that approves your account\.$/);
    assert.doesNotMatch(W.ABOUT_PENDING, /If you get a place, that approves/);
  });

  test("the person's own page and list say it in place of the usual line, and say nothing of why", async () => {
    const mine = await lib("applications", "intakes", "apply", "mine.ts");
    fresh();
    await fillIn("wen");
    await send("wen");
    const lines = await mine.listOwnIntakeApplications(world.db, "wen", NOW());
    assert.equal(lines.length, 1);
    assert.equal(lines[0].keptBack, true);
    assert.equal(lines[0].state, "sent");
    const page = await mine.loadOwnApplicationPage(world.db, user("wen"), TERM, INTAKE, NOW());
    assert.equal(page.state, "sent");
    assert.equal(page.keptBack, true);
    assert.equal(page.outcome, null);
    assert.ok(!/kept|waiting for a check|unconfirmed/i.test(JSON.stringify({ ...lines[0], page: { ...page, sections: undefined } }).replace(/keptBack/g, "")));
    // An approved member's own page is the usual one.
    await fillIn("bea");
    await send("bea");
    assert.equal((await mine.loadOwnApplicationPage(world.db, user("bea"), TERM, INTAKE, NOW())).keptBack, false);
  });
});

describe("6. somebody who has not finished joining cannot start an application", () => {
  test("the first save, the first answer and the first week are each refused, and nothing is created", async () => {
    fresh();
    const before = everything();
    for (const body of [{ kind: "start" }, answers(SHARED_A, { hope: words(10) }), answers(OWN_A, { explain: words(5) }), { kind: "week", days: FULL_WEEK }]) {
      const refused = await callAsNobodyStored(saveRoute.PUT, P(), body);
      assert.equal(refused.status, 409, text(refused));
      assert.equal(refused.body.error, applyModel.FINISH_JOINING_FIRST);
    }
    assert.equal(world.db.read(appPath("nia")), undefined);
    assert.equal(everything(), before);
  });

  test("somebody who already has an application is not locked out of it", async () => {
    const seedAll = seed();
    seedAll[appPath("nia")] = { termId: TERM, intakeId: INTAKE, uid: "nia", courseId: null, email: "nia@example.com", displayName: "Nia Fox", via: "form", stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false };
    reset(seedAll);
    const saved = await callAsNobodyStored(saveRoute.PUT, P(), answers(OWN_A, { explain: words(6) }));
    assert.equal(saved.status, 200, text(saved));
    assert.equal(world.db.read(appPath("nia")).answers[OWN_A].explain, words(6));
    // But it cannot be SENT: it has not joined.
    const stopped = await callAsNobodyStored(sendRoute.POST, P());
    assert.equal(stopped.status, 409);
    assert.match(stopped.body.error, /join request first/);
  });

  test("somebody with an application of their own and no profile sees their application, not the finish-joining card", async () => {
    const view = await lib("applications", "intakes", "apply", "view.ts");
    const seedAll = seed();
    seedAll[appPath("nia")] = { termId: TERM, intakeId: INTAKE, uid: "nia", courseId: null, email: "nia@example.com", displayName: "Nia Fox", via: "form", stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false };
    reset(seedAll);
    const page = await view.loadApplyPage(world.db, { uid: "nia", email: "nia@example.com", role: "pending", displayName: "Nia Fox" }, TERM, INTAKE, NOW());
    assert.equal(page.state, "form");
    fresh();
    assert.equal((await view.loadApplyPage(world.db, { uid: "nia", email: "nia@example.com", role: "pending", displayName: "Nia Fox" }, TERM, INTAKE, NOW())).state, "no-profile");
  });

  test("the apply page sends them to finish joining, with a way back this site accepts", async () => {
    const view = await lib("applications", "intakes", "apply", "view.ts");
    fresh();
    const page = await view.loadApplyPage(world.db, { uid: "nia", email: "nia@example.com", role: "pending", displayName: "Nia Fox" }, TERM, INTAKE, NOW());
    assert.equal(page.state, "no-profile");
    const authReturn = await lib("authReturn.ts");
    const back = `/apply/${encodeURIComponent(TERM)}/${encodeURIComponent(INTAKE)}`;
    assert.equal(authReturn.safeFunnelReturn(back), back);
    for (const bad of ["https://evil.example/", "//evil.example", "/\\evil", "/apply/../admin", "javascript:alert(1)"]) assert.equal(authReturn.safeFunnelReturn(bad), null, bad);
  });
});

void INTAKE_TWO;
void DAY;
