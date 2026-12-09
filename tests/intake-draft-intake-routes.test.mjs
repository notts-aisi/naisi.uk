/**
 * AN INTAKE THAT HAS NOT BEEN OPENED ANSWERS AS ONE THAT IS NOT THERE (run via `npm test`).
 *
 * Every applicant route under `/api/admissions/forms/[roundId]/intakes/[intakeId]/application` gives, for an
 * intake whose switch is still `draft`, exactly the status and body it gives for an id that does not exist, to a
 * caller with no application of their own on it, whether they are a member or a pending account. A person who
 * does have a record there (invited, or started while it was open) is answered as before.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const made = makeWorld("__intakeDraftRoutes", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() { return null; }\n" +
      "export async function getImpersonator() { return null; }\n" +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
]);
const { world, reset, call, formRoute } = made;
const saveRoute = await formRoute("intakes", "[intakeId]", "application");
const sendRoute = await formRoute("intakes", "[intakeId]", "application", "send");
const rankRoute = await formRoute("intakes", "[intakeId]", "application", "ranking");
const accessRoute = await formRoute("intakes", "[intakeId]", "application", "access-requirements");
const replyRoute = await formRoute("intakes", "[intakeId]", "application", "reply");
const P = (intakeId) => ({ roundId: TERM, intakeId });

const ROUTES = [
  ["save", (who, intakeId) => call(who, saveRoute.PUT, P(intakeId), { body: { kind: "start" } })],
  ["send", (who, intakeId) => call(who, sendRoute.POST, P(intakeId), {})],
  ["ranking", (who, intakeId) => call(who, rankRoute.PUT, P(intakeId), { body: { order: [INTAKE] } })],
  ["access (read)", (who, intakeId) => call(who, accessRoute.GET, P(intakeId))],
  ["access (save)", (who, intakeId) => call(who, accessRoute.PUT, P(intakeId), { body: { accessRequirements: "step-free rooms" } })],
  ["reply", (who, intakeId) => call(who, replyRoute.POST, P(intakeId), { body: { answer: "coming" } })],
];

const draftSeed = () => applySeed({ intake: { applications: "draft", opensAt: null, applyBy: null } });

describe("a draft intake is answered as a missing one", () => {
  for (const [label, run] of ROUTES) {
    for (const who of ["bea", "wen"]) {
      test(`${label}, as ${who}`, async () => {
        reset(draftSeed());
        const missing = await run(who, "no-such-intake");
        const draft = await run(who, INTAKE);
        assert.deepEqual([draft.status, draft.body], [missing.status, missing.body]);
        assert.equal(draft.status, 404);
        assert.equal(world.db.read(appPath(who)), undefined, "nothing was written");
      });
    }
  }

  test("a person who has a record there is answered as before, on every route", async () => {
    const planted = {
      termId: TERM, intakeId: INTAKE, uid: "bea", courseId: null, email: "bea@example.com", displayName: "Bea Lindqvist", via: "invitation",
      stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false, createdAt: new Date(), updatedAt: new Date(),
    };
    for (const [label, run] of ROUTES) {
      reset({ ...draftSeed(), [appPath("bea")]: planted });
      const missing = await run("bea", "no-such-intake");
      const answered = await run("bea", INTAKE);
      assert.notDeepEqual([answered.status, answered.body], [missing.status, missing.body], `${label}: a person with a record is not told the intake is missing`);
    }
    reset({ ...draftSeed(), [appPath("bea")]: planted });
    assert.equal((await call("bea", accessRoute.GET, P(INTAKE))).status, 200);
  });
});
