/**
 * EVERY STAFF READ ASKS THE ROLE BEFORE IT LOADS THE INTAKE (run via `npm test`).
 *
 * A signed-in account with no role on an intake (a member, committee named on
 * nothing, the lead of ANOTHER intake) is told the one 404 on every staff read
 * of the review and deciding screens, and the store is asked for the term and
 * nothing else: no application, review, decision, ranking or saved answer of
 * the intake is read. Counted against a full intake, on each route, and for
 * the writers that read the intake's applicants before their own role check.
 * A caller who has a role still reads what they should, and the staff GETs are
 * throttled by account.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, TERM, appPath, applySeed, OWN_A } from "./lib/intakeApplyWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const made = makeWorld("__intakeRoleFirst");
const { world, reset, call, formRoute, lib } = made;
const ROUTES = {
  list: await formRoute("programmes", "[programmeId]", "review"),
  one: await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]"),
  setup: await formRoute("programmes", "[programmeId]", "review", "setup"),
  panel: await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]"),
  ready: await formRoute("programmes", "[programmeId]", "decide", "ready"),
  preview: await formRoute("programmes", "[programmeId]", "decide", "preview"),
  sendAll: await formRoute("programmes", "[programmeId]", "decide", "send-all"),
  stage: await formRoute("programmes", "[programmeId]", "stage-emails"),
};
CAST.outsider = session("outsider", "member", false, "Olive Outsider");
const P = (extra = {}) => ({ roundId: TERM, programmeId: INTAKE, ...extra });
const NAMES = Array.from({ length: 40 }, (_, at) => `app${at}`);

function seed() {
  const base = applySeed();
  for (const uid of NAMES) {
    CAST[uid] ??= session(uid, "member", false, uid);
    base[`users/${uid}`] = userDoc(CAST[uid]);
    base[appPath(uid)] = {
      termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}@example.com`, displayName: uid, via: "form", stage: "sent",
      answers: { [OWN_A]: { explain: "something" } }, sharedSnapshot: null, sentAt: new Date("2027-01-13T10:00:00Z"), afterDeadline: false,
      createdAt: new Date("2027-01-12T10:00:00Z"), updatedAt: new Date("2027-01-13T10:00:00Z"),
    };
    base[`intakeReviews/${TERM}__${INTAKE}__${uid}__lloyd`] = { termId: TERM, intakeId: INTAKE, applicantUid: uid, reviewerUid: "lloyd" };
  }
  base["users/outsider"] = userDoc(CAST.outsider);
  return base;
}

const READS = [
  ["review list", ROUTES.list.GET, P(), ""],
  ["review list, all", ROUTES.list.GET, P(), "?view=all"],
  ["one application", ROUTES.one.GET, P({ uid: "app1" }), ""],
  ["review setup", ROUTES.setup.GET, P(), ""],
  ["decide panel", ROUTES.panel.GET, P({ uid: "app1" }), ""],
  ["ready to send", ROUTES.ready.GET, P(), ""],
  ["preview", ROUTES.preview.GET, P(), "?uid=app1"],
];

describe("a caller with no role makes the store read the term and nothing else", () => {
  for (const [label, handler, params, query] of READS) {
    for (const who of ["outsider", "nadia"]) {
      test(`${label}, as ${who}`, async () => {
        reset(seed());
        const before = world.db.stats.reads;
        const answer = await call(who, handler, params, { query });
        assert.deepEqual([answer.status, answer.body], [404, { error: "Not found" }]);
        assert.equal(world.db.stats.reads - before, 1, "the term, and nothing else");
      });
    }
  }

  test("the writers that read the applicants first are the same: no role, one read", async () => {
    reset(seed());
    const before = world.db.stats.reads;
    const send = await call("outsider", ROUTES.sendAll.POST, P(), { body: { uids: ["app1"] } });
    assert.equal(send.status, 404);
    const split = await call("outsider", ROUTES.setup.PUT, P(), { body: { kind: "split" } });
    assert.equal(split.status, 404, JSON.stringify(split));
    assert.ok(world.db.stats.reads - before <= 4, `the term for each press, and nothing of the intake: ${world.db.stats.reads - before}`);
  });

  test("a lead still reads the intake in full", async () => {
    reset(seed());
    const answer = await call("tess", ROUTES.list.GET, P(), { query: "?view=all" });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(answer.body.view.rows.length, 40);
  });
});

describe("the staff reads are throttled by account", () => {
  test("the limit is per account, whatever the address", async () => {
    reset(seed());
    let last = 200;
    for (let at = 0; at < 601 && last !== 429; at += 1) last = (await call("outsider", ROUTES.ready.GET, P())).status;
    assert.equal(last, 429);
    assert.equal((await call("tess", ROUTES.ready.GET, P())).status, 200, "another account has its own");
  });

  test("every staff GET of the review and deciding trees throttles before it reads", () => {
    const base = join(process.cwd(), "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]");
    for (const file of ["review/route.ts", "review/setup/route.ts", "review/applications/[uid]/route.ts", "decide/applications/[uid]/route.ts", "decide/ready/route.ts", "decide/preview/route.ts", "stage-emails/route.ts"]) {
      const source = readFileSync(join(base, file), "utf8");
      const get = source.slice(source.indexOf("export async function GET"));
      const handler = get.slice(0, get.search(/\nexport async function |\n}\n$/) > 0 ? get.search(/\nexport async function |\n}\n/) : undefined);
      assert.match(handler, /throttleStaffRead\(user\.uid\)/, file);
      assert.ok(handler.indexOf("throttleStaffRead") > handler.indexOf("idsOk"), `${file} throttles after the ids are checked`);
    }
  });
});

describe("every staff write here reads its body through the capped reader", () => {
  test("a body over the cap is a 400 before anything is read, and every route names the reader", async () => {
    const base = join(process.cwd(), "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]");
    for (const file of [
      "decide/send-all", "decide/reverse", "decide/invite", "decide/applications/[uid]", "decide/applications/[uid]/assess", "decide/send",
      "decide/resend", "decide/test", "stage-emails/test", "stage-emails/send", "review/setup", "review/setup/reviewers", "review/applications/[uid]/mine",
    ]) {
      const source = readFileSync(join(base, file, "route.ts"), "utf8");
      assert.match(source, /readJsonBody\(req\)/, file);
      assert.doesNotMatch(source, /req\.json\(\)/, `${file} reads its body uncapped`);
    }
    reset(seed());
    const huge = { reason: "x".repeat(300_000), message: "y", uid: "app1" };
    const reverse = await formRoute("programmes", "[programmeId]", "decide", "reverse");
    const answer = await call("zach", reverse.POST, P(), { body: huge });
    assert.equal(answer.status, 400);
  });
});

describe("the places the first pass missed ask the role from the term alone", () => {
  test("a batch change's applicant list and the Review tab's role read one document for somebody who may not", async () => {
    const reads = await lib("applications", "intakes", "review", "read.ts");
    reset(seed());
    for (const who of ["outsider", "nadia", "lloyd"]) {
      const before = world.db.stats.reads;
      assert.deepEqual(await reads.readApplicantUids(world.db, CAST[who], TERM, INTAKE, null), [], who);
      assert.equal(world.db.stats.reads - before, 1, `${who}: the term, and nothing of the intake`);
    }
    for (const who of ["outsider", "nadia"]) {
      const before = world.db.stats.reads;
      assert.equal(await reads.intakeRoleFor(world.db, CAST[who], TERM, INTAKE), null);
      assert.equal(world.db.stats.reads - before, 1);
    }
    assert.equal(await reads.intakeRoleFor(world.db, CAST.tess, TERM, INTAKE), "lead");
    assert.equal((await reads.readApplicantUids(world.db, CAST.tess, TERM, INTAKE, null)).length, 40, "a decider still reads them");
  });

  test("the setup route's refused split answers as before, and reads one document", async () => {
    reset(seed());
    const before = world.db.stats.reads;
    const refused = await call("lloyd", ROUTES.setup.PUT, P(), { body: { kind: "split" } });
    assert.equal(refused.status, 404);
    assert.ok(world.db.stats.reads - before <= 3, `reads: ${world.db.stats.reads - before}`);
  });
});
