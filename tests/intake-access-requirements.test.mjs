/**
 * ACCESS REQUIREMENTS ON A PER-COURSE TERM: WHO CAN OPEN THEM, AND WHERE THERE IS SOMETHING TO OPEN (run via `npm test`).
 *
 * Run for real against a small in-memory Firestore, as every kind of caller. Held here:
 *
 * 1. THE READER is an admin's alone: the intake's lead, a reviewer, the lead of another intake, a member, a
 *    stranger, signed out and a view-as session are refused and read and record nothing. An admin's opening
 *    writes the same log line Autumn's reader writes (same kind, same fields) in the transaction that reads,
 *    for an empty box as for a full one, and the line never holds the answer or a name.
 * 2. THE MARKER is an admin's alone and says nothing of the content: blank, and only spaces, is none; a change
 *    after the person's earliest send changes its words; and it is the person's, so it shows on each of their
 *    applications of the term. For a lead and a reviewer there is no key in any payload.
 * 3. THE ANSWER NEVER TRAVELS with a list or an application: only the opening carries it.
 * 4. THE SAVE keeps the time the answer last CHANGED on the person's one row, and a save that changes nothing
 *    keeps the time it had.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, INTAKE_TWO, OWN_A, TERM, accessPath, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeAccess", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      '  return globalThis["__intakeAccess"].viewAs ? globalThis["__intakeAccessNR"].json({ error: "view-as" }, { status: 403 }) : null;\n' +
      "}\n" +
      'export async function getImpersonator() { return globalThis["__intakeAccess"].viewAs ? { actorUid: "zach", actorName: "Zach" } : null; }\n' +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeAccessHits ??= new Map());\n" +
      "export function rateLimit(key, max) {\n" +
      "  const n = (hits.get(key) ?? 0) + 1; hits.set(key, n);\n" +
      "  return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 };\n" +
      "}\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, call, everything, formRoute } = made;
const reset = (seeded) => {
  globalThis.__intakeAccessHits?.clear();
  return made.reset(seeded);
};

const markersRoute = await formRoute("programmes", "[programmeId]", "review", "access-markers");
const openRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "access-requirements");
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const ownAccessRoute = await formRoute("intakes", "[intakeId]", "application", "access-requirements");
const saveRoute = await formRoute("intakes", "[intakeId]", "application");

{
  made.world.user = null;
  const probe = await saveRoute.PUT(new Request("https://naisi.invalid/api", { method: "PUT", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeAccessNR = probe?.constructor;
}

for (const [uid, role, name, su] of [
  ["rhea", "committee", "Rhea Vance", true],
  ["cora", "member", "Cora Hale", false],
]) CAST[uid] = session(uid, role, su, name);

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", wen: "Wen Zhao" };
const ANSWER = "ZQ-ACCESS-9d31 a step-free room please";

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});

function seed(over = {}) {
  const base = applySeed({
    term: { reviewerUids: ["tess", "lloyd", "rhea", "nadia"] },
    intake: { reviewerUids: ["lloyd", "rhea"] },
    over: {
      [settingsPath(INTAKE)]: { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null },
      [appPath("bea")]: sentApp("bea"),
      [appPath("ines")]: sentApp("ines"),
      [appPath("cora")]: sentApp("cora"),
      [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO, { sentAt: t(3) }),
      [appPath("wen")]: sentApp("wen", INTAKE, { keptBack: { reason: "unconfirmed-email", email: "unconfirmed", at: t(1) } }),
      // Bea changed her answer two days AFTER she sent; Ines wrote only spaces; Cora wrote it before she sent.
      [accessPath("bea")]: { accessRequirements: ANSWER, accessRequirementsUpdatedAt: t(5) },
      [accessPath("ines")]: { accessRequirements: "    " },
      [accessPath("cora")]: { accessRequirements: `${ANSWER} (cora)`, accessRequirementsUpdatedAt: t(0) },
      [accessPath("wen")]: { accessRequirements: `${ANSWER} (wen)` },
      ...over,
    },
  });
  for (const uid of ["rhea", "cora"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  return base;
}
const fresh = (over) => reset(seed(over));

const Q = (intakeId = INTAKE) => ({ roundId: TERM, programmeId: intakeId });
const markers = (who, extra = {}) => call(who, markersRoute.GET, Q(), extra);
const open = (who, uid, extra = {}) => call(who, openRoute.POST, { ...Q(), uid }, extra);
const text = (response) => JSON.stringify(response.body);
const audit = () => world.db.paths().filter((path) => path.startsWith("courseAudit/")).map((path) => world.db.read(path));

describe("1. the reader is an admin's alone", () => {
  test("an admin opens one answer, and the opening is logged with the same fields as Autumn's", async () => {
    fresh();
    const opened = await open("zach", "bea");
    assert.equal(opened.status, 200, text(opened));
    assert.deepEqual(opened.body, { accessRequirements: ANSWER });
    const lines = audit();
    assert.equal(lines.length, 1);
    const [line] = lines;
    assert.equal(line.kind, "access-requirements-read");
    assert.equal(line.roundId, TERM);
    assert.equal(line.runId, "");
    assert.equal(line.groupId, null);
    assert.equal(line.subjectUid, "bea");
    assert.equal(line.actorUid, "zach");
    assert.equal(line.targetLabel, "Spring 2027");
    assert.match(line.detail, /opened an applicant’s access requirements\.$/);
    assert.ok(!JSON.stringify(line).includes("ZQ-ACCESS"), "the log never holds the answer");
    assert.ok(!/Bea|Lindqvist/.test(JSON.stringify(line)), "the log never holds the applicant's name");
    // Each opening is its own line.
    assert.equal((await open("zach", "bea")).status, 200);
    assert.equal(audit().length, 2);
  });

  test("an empty box is opened and recorded like any other", async () => {
    fresh();
    const opened = await open("zach", "ines");
    assert.equal(opened.status, 200);
    assert.equal(opened.body.accessRequirements.trim(), "");
    assert.equal(audit().length, 1);
    const none = await open("zach", "cora");
    assert.equal(none.status, 200);
  });

  test("the lead, a reviewer, another intake's lead, a member and a stranger are refused, and nothing is read or recorded", async () => {
    fresh();
    const before = everything();
    for (const who of ["tess", "lloyd", "rhea", "nadia", "cora", "yusuf", "bea"]) {
      const refused = await open(who, "bea");
      assert.equal(refused.status, 403, who);
      assert.ok(!text(refused).includes("ZQ-ACCESS"), who);
      assert.deepEqual(Object.keys(refused.body), ["error"]);
    }
    assert.equal((await open(null, "bea")).status, 401);
    for (const who of ["zach", "tess"]) {
      const refused = await open(who, "bea", { viewAs: true });
      assert.equal(refused.status, 403);
      assert.equal(refused.body.error, "view-as");
    }
    assert.equal(everything(), before);
  });

  test("the same refusal is given whatever was asked about, and an admin is told 'Not found' for what is not there", async () => {
    fresh();
    const a = await open("tess", "bea");
    const b = await open("tess", "nobody-here");
    assert.deepEqual(a.body, b.body);
    for (const uid of ["nobody-here", "wen", "zach"]) {
      const answered = await open("zach", uid);
      assert.equal(answered.status, 404, uid);
      assert.deepEqual(answered.body, { error: "Not found" });
    }
    assert.equal(audit().length, 0, "nothing opened, nothing recorded");
    // An application that was never sent, and an application of another intake.
    world.db.seed(appPath("dina"), { ...sentApp("cora"), uid: "dina", displayName: "Dina Ward", stage: "started", sentAt: null });
    assert.equal((await open("zach", "dina")).status, 404);
    const other = await call("zach", openRoute.POST, { ...Q(INTAKE_TWO), uid: "cora" });
    assert.equal(other.status, 404);
  });

  test("an admin never opens their own", async () => {
    fresh({ [appPath("zach")]: sentApp("cora", INTAKE, { uid: "zach", email: "zach@example.com", displayName: "Zach" }), [accessPath("zach")]: { accessRequirements: "mine" } });
    assert.equal((await open("zach", "zach")).status, 404);
    assert.equal(audit().length, 0);
  });
});

describe("2. the marker", () => {
  test("an admin is told where something was written, and nothing of what", async () => {
    fresh();
    const found = await markers("zach");
    assert.equal(found.status, 200, text(found));
    const keys = Object.keys(found.body.markers).sort();
    assert.deepEqual(keys, ["bea", "cora"], "ines wrote only spaces, and wen is kept back");
    assert.ok(!text(found).includes("ZQ-ACCESS"));
    assert.match(found.body.markers.bea.label, /^Access requirements · updated after sending, \d{1,2} \w{3} 2027$/);
    assert.equal(found.body.markers.cora.label, "Access requirements");
    assert.deepEqual(Object.keys(found.body.markers.bea), ["label"]);
  });

  test("blank, and only spaces, is no marker; an answer changed after the earliest send changes the words", async () => {
    fresh({ [accessPath("ines")]: { accessRequirements: "" }, [accessPath("cora")]: { accessRequirements: "x", accessRequirementsUpdatedAt: t(2) } });
    let found = (await markers("zach")).body.markers;
    assert.ok(!("ines" in found));
    assert.match(found.cora.label, /updated after sending/, "a change after the send, the day after it");
    // A row from before the time was kept makes no claim about when.
    fresh({ [accessPath("cora")]: { accessRequirements: "x" } });
    found = (await markers("zach")).body.markers;
    assert.equal(found.cora.label, "Access requirements");
  });

  test("it is the person's: it shows on each application of theirs in the term, against their EARLIEST send", async () => {
    fresh();
    // Bea sent two applications; her answer was changed on day 5, after the first (day 1) and the second (day 3).
    const first = (await markers("zach")).body.markers.bea.label;
    assert.match(first, /updated after sending/);
    const second = (await call("zach", markersRoute.GET, Q(INTAKE_TWO))).body.markers;
    assert.match(second.bea.label, /updated after sending/);
    // Changed on day 2: after her first send (day 1), before the second (day 3): still "after sending".
    fresh({ [accessPath("bea")]: { accessRequirements: ANSWER, accessRequirementsUpdatedAt: t(2) } });
    assert.match((await markers("zach")).body.markers.bea.label, /updated after sending/);
    // Changed on day 1 or before the first send: not.
    fresh({ [accessPath("bea")]: { accessRequirements: ANSWER, accessRequirementsUpdatedAt: t(0) } });
    assert.equal((await markers("zach")).body.markers.bea.label, "Access requirements");
  });

  test("the lead, a reviewer, another intake's lead, a member and signed out get no marker: there is no key", async () => {
    fresh();
    for (const who of ["tess", "lloyd", "rhea", "nadia", "cora", "yusuf"]) {
      const refused = await markers(who);
      assert.equal(refused.status, 403, who);
      assert.ok(!("markers" in refused.body), who);
    }
    assert.equal((await markers(null)).status, 401);
    assert.equal((await markers("zach", { viewAs: true })).status, 403);
  });
});

describe("2b. a change made through the sent application's own box", () => {
  const putAccess = (who, value) => call(who, ownAccessRoute.PUT, { roundId: TERM, intakeId: INTAKE }, { body: { accessRequirements: value } });
  const longAgo = new Date("2026-01-05T10:00:00Z");

  test("the admin's marker reads 'updated after sending', and the application did not move", async () => {
    fresh({
      [appPath("cora")]: sentApp("cora", INTAKE, { sentAt: longAgo }),
      [accessPath("cora")]: { accessRequirements: "before sending", accessRequirementsUpdatedAt: longAgo },
    });
    assert.equal((await markers("zach")).body.markers.cora.label, "Access requirements");
    const application = JSON.stringify(world.db.read(appPath("cora")));
    assert.equal((await putAccess("cora", "changed after sending")).status, 200);
    assert.equal(JSON.stringify(world.db.read(appPath("cora"))), application);
    assert.match((await markers("zach")).body.markers.cora.label, /^Access requirements · updated after sending, \d{1,2} \w{3} \d{4}$/);
  });
});

describe("3. nothing of it travels with a list or an application", () => {
  test("no payload of the lead or a reviewer carries a marker, a field for the answer or the answer", async () => {
    fresh();
    for (const who of ["tess", "lloyd", "rhea"]) {
      for (const response of [await call(who, listRoute.GET, Q(), { query: "?view=queue" }), await call(who, oneRoute.GET, { ...Q(), uid: "bea" })]) {
        assert.equal(response.status, 200, who);
        assert.ok(!/access/i.test(text(response)), `${who}: ${text(response).slice(0, 200)}`);
      }
    }
    const lead = await call("tess", listRoute.GET, Q(), { query: "?view=all" });
    assert.ok(!/access/i.test(text(lead)));
  });

  test("an admin's list and application carry no answer either: only the opening does", async () => {
    fresh();
    for (const response of [await call("zach", listRoute.GET, Q(), { query: "?view=all" }), await call("zach", oneRoute.GET, { ...Q(), uid: "bea" })]) {
      assert.equal(response.status, 200);
      assert.ok(!text(response).includes("ZQ-ACCESS"));
      assert.ok(!/accessRequirements/.test(text(response)));
    }
  });
});

describe("4. the save keeps when the answer last changed", () => {
  const putAccess = (who, value) => call(who, ownAccessRoute.PUT, { roundId: TERM, intakeId: INTAKE }, { body: { accessRequirements: value } });
  const startedApp = (uid) => ({ ...sentApp(uid), stage: "started", sentAt: null, sharedSnapshot: null });

  test("the first write and a changed write set the time; a write that changes nothing keeps it", async () => {
    reset(seed({ [appPath("dina")]: { ...startedApp("cora"), uid: "dina", displayName: "Dina Ward" }, "users/dina": userDoc(session("dina", "member", false, "Dina Ward")) }));
    CAST.dina = session("dina", "member", false, "Dina Ward");
    world.db.seed("users/dina", userDoc(CAST.dina));
    assert.equal((await putAccess("dina", "a ramp")).status, 200);
    const first = world.db.read(accessPath("dina"));
    assert.equal(first.accessRequirements, "a ramp");
    assert.ok(first.accessRequirementsUpdatedAt instanceof Date);
    world.db.poke(accessPath("dina"), { accessRequirementsUpdatedAt: new Date("2020-01-01T00:00:00Z") });
    assert.equal((await putAccess("dina", "a ramp")).status, 200);
    assert.equal(world.db.read(accessPath("dina")).accessRequirementsUpdatedAt.toISOString(), "2020-01-01T00:00:00.000Z", "no change keeps the time it had");
    assert.equal((await putAccess("dina", "a ramp and a quiet room")).status, 200);
    assert.ok(world.db.read(accessPath("dina")).accessRequirementsUpdatedAt.getFullYear() > 2020, "a change sets it again");
  });
});
