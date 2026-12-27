/**
 * APPLYING TO AN INTAKE: THE ROUTES, AS EVERY KIND OF CALLER (run via `npm test`).
 *
 * The four applicant routes under
 * `/api/admissions/forms/[roundId]/intakes/[intakeId]/application` and the
 * staff route that tests the confirmation email are run for real, against a
 * small in-memory Firestore, with the mail door recording what it is handed
 * and sending nothing. Held here, as a member AND as a pending account (never
 * only as an admin):
 *
 * 1. Every applicant route refuses a signed-out caller, a rejected account
 *    and a view-as session, and writes and reads nothing for any of them.
 * 2. A person starts, leaves, comes back to what they wrote, and sends; the
 *    confirmation email is asked for ONCE, to their session's address, with
 *    the link to their application.
 * 3. A request that carries another person's uid, address or application id
 *    changes nothing of theirs: the session names who.
 * 4. After sending, every route that writes is tried by the owner and
 *    changes nothing, and the application's document is byte for byte what
 *    it was.
 * 5. The test of the confirmation email is sent to the caller's own address
 *    by an admin or the intake's lead, refused for everybody else, goes stale
 *    when the template's words change, and lets an admin open the intake.
 * 6. The main campus on the time step: saved on the person's own record as it
 *    is chosen, only one of the three real campuses, never another person's,
 *    asked before a send, and copied with the week when it goes.
 * 7. Where else they can get to on weekdays and at weekends: saved with the
 *    main campus as ticked, an empty list as said, a body with no lists
 *    leaving them as they were, a new main campus leaving the weekday list,
 *    copied as they stood when the application is sent, and a send that waits
 *    for nothing more than it did.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { INTAKE, INTAKE_TWO, TERM, OWN_A, OWN_TWO, SHARED_A, appPath, accessPath, applySeed, availabilityPath, rankingPath, settingsPath, words } from "./lib/intakeApplyWorld.mjs";
import { renderToStaticMarkup } from "react-dom/server";
import { makeWorld } from "./lib/handoverWorld.mjs";

// The view-as guard answers with a real `NextResponse`, as the site's does, so a gate that
// asks `instanceof NextResponse` of it sees one.
const made = makeWorld("__intakeApplyRoutes", [
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      '  return globalThis["__intakeApplyRoutes"].viewAs ? globalThis["__intakeApplyNR"].json({ error: "view-as" }, { status: 403 }) : null;\n' +
      "}\n" +
      "export async function getImpersonator() { return globalThis[\"__intakeApplyRoutes\"].viewAs ? { actorUid: \"zach\", actorName: \"Zach\" } : null; }\n" +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
]);
const { world, reset, call, everything, formRoute, lib } = made;

const saveRoute = await formRoute("intakes", "[intakeId]", "application");
const sendRoute = await formRoute("intakes", "[intakeId]", "application", "send");
const rankRoute = await formRoute("intakes", "[intakeId]", "application", "ranking");
const accessRoute = await formRoute("intakes", "[intakeId]", "application", "access-requirements");
const testRoute = await formRoute("programmes", "[programmeId]", "intake", "confirmation-test");
const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");
const confirmationTest = await lib("applications", "intakes", "confirmationTest.ts");
const confirmationWords = await lib("applications", "intakes", "confirmationWords.ts");
const normalise = await lib("applications", "intakes", "normalise.ts");
const mine = await lib("applications", "intakes", "apply", "mine.ts");
const progressLib = await lib("applications", "intakes", "apply", "progress.ts");
const applyNormalise = await lib("applications", "intakes", "apply", "normalise.ts");
const campusWords = await lib("courses", "campusWords.ts");

// The class `NextResponse` is, taken from a response a route gives a signed-out caller.
{
  made.world.user = null;
  const probe = await saveRoute.PUT(new Request("https://naisi.invalid/api", { method: "PUT", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeApplyNR = probe?.constructor;
}

const fresh = (options) => reset(applySeed(options));
const P = (intakeId = INTAKE) => ({ roundId: TERM, intakeId });
const put = (who, body, extra = {}, intakeId = INTAKE) => call(who, saveRoute.PUT, P(intakeId), { body, ...extra });
const send = (who, extra = {}, intakeId = INTAKE) => call(who, sendRoute.POST, P(intakeId), extra);
const rank = (who, order, extra = {}, intakeId = INTAKE) => call(who, rankRoute.PUT, P(intakeId), { body: { order }, ...extra });
const access = (who, text, extra = {}) => call(who, accessRoute.PUT, P(), { body: { accessRequirements: text }, ...extra });

const answers = (setId, values) => ({ kind: "answers", setId, answers: values });
const FULL_WEEK = Array.from({ length: 7 }, () => "f".repeat(12));

async function fillIn(who) {
  assert.equal((await put(who, answers(SHARED_A, { hope: words(10) }))).status, 200);
  assert.equal((await put(who, answers(OWN_A, { explain: words(5) }))).status, 200);
  assert.equal((await put(who, { kind: "week", days: FULL_WEEK })).status, 200);
}

describe("every applicant route refuses who it must, and touches nothing", () => {
  const calls = [
    ["save", (who, extra) => put(who, { kind: "start" }, extra)],
    ["save a main campus", (who, extra) => put(who, { kind: "campus", campus: "sutton-bonington" }, extra)],
    ["save the campuses", (who, extra) => put(who, { kind: "campus", campus: "jubilee", weekdayCampuses: ["university-park"], weekendCampuses: [] }, extra)],
    ["send", (who, extra) => send(who, extra)],
    ["ranking", (who, extra) => rank(who, [INTAKE], extra)],
    ["access (write)", (who, extra) => access(who, "step-free rooms", extra)],
    ["access (read)", (who, extra) => call(who, accessRoute.GET, P(), extra)],
  ];

  for (const [name, run] of calls) {
    test(`${name}: signed out is 401`, async () => {
      fresh();
      const before = everything();
      assert.equal((await run(null, {})).status, 401);
      assert.equal(everything(), before);
    });

    test(`${name}: a rejected account is 403`, async () => {
      fresh();
      const before = everything();
      assert.equal((await run("rex", {})).status, 403);
      assert.equal(everything(), before);
    });

    test(`${name}: a view-as session is refused first, even for a member with a started application`, async () => {
      fresh();
      await fillIn("bea");
      const before = everything();
      const refused = await run("bea", { viewAs: true });
      assert.equal(refused.status, 403);
      assert.equal(refused.body.error, "view-as");
      assert.equal(everything(), before);
    });
  }
});

describe("a member starts, leaves, comes back and sends", () => {
  test("through the routes, with the one confirmation email", async () => {
    fresh();
    const first = await put("bea", answers(SHARED_A, { hope: words(10) }));
    assert.equal(first.status, 200);
    assert.deepEqual(Object.keys(first.body).sort(), ["created", "ok", "savedAt"]);
    assert.equal(first.body.created, true);
    assert.equal((await put("bea", answers(OWN_A, { explain: words(5) }))).body.created, false);
    // Coming back is the same state, from the same documents.
    assert.equal(world.db.read(appPath("bea")).answers[OWN_A].explain, words(5));
    // An answer outside its range saves (a draft) and then stops the send.
    assert.equal((await put("bea", answers(OWN_A, { explain: words(40) }))).status, 200);
    await put("bea", { kind: "week", days: FULL_WEEK });
    const stopped = await send("bea");
    assert.equal(stopped.status, 400);
    assert.match(stopped.body.error, /need attention/);
    assert.ok(stopped.body.issues.some((issue) => issue.questionId === "explain"));
    assert.equal(world.mail.length, 0, "a refused send emails nobody");
    await put("bea", answers(OWN_A, { explain: words(6) }));
    const sent = await send("bea");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.deepEqual(Object.keys(sent.body).sort(), ["href", "ok", "sentLabel"]);
    assert.equal(sent.body.href, `/applications/${TERM}/${INTAKE}`);
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, "bea@example.com");
    assert.equal(world.mail[0].kind, "application");
    assert.match(world.mail[0].subject, /We have your application for AGI Strategy Fellowship, Spring 2027/);
    // The receipt carries its link, to the application's own page, whenever the site's address is set.
    const html = renderToStaticMarkup(world.mail[0].react);
    assert.ok(html.includes(`href="https://naisi.invalid/applications/${TERM}/${INTAKE}"`), html);
    // Pressed again, it is refused and emails nobody.
    assert.equal((await send("bea")).status, 409);
    assert.equal(world.mail.length, 1);
  });

  test("a pending account applies, and what it sends is kept back until an admin lets it through (never held at the send)", async () => {
    fresh();
    await fillIn("wen");
    const sent = await send("wen");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.keptBack, true);
    assert.equal(world.db.read(appPath("wen")).stage, "sent");
    assert.equal(world.mail.length, 0, "no receipt goes while it is kept back: the address is unproved");
  });

  test("with no address for the site the receipt is not sent without its link, and the send stands", async () => {
    fresh();
    await fillIn("bea");
    const was = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    try {
      assert.equal((await send("bea")).status, 200);
      assert.equal(world.mail.length, 0, "no receipt without its link");
      assert.equal(world.db.read(appPath("bea")).stage, "sent");
      const test = await call("zach", testRoute.POST, { roundId: TERM, programmeId: INTAKE }, { body: { kind: "confirmation" } });
      assert.equal(test.status, 500, "a test that cannot carry its link says it could not send");
      assert.equal(world.mail.length, 0);
    } finally {
      process.env.NEXT_PUBLIC_APP_URL = was;
    }
  });

  test("a failed email does not undo the send", async () => {
    fresh();
    await fillIn("bea");
    world.mailFate = () => "fail";
    assert.equal((await send("bea")).status, 200);
    assert.equal(world.db.read(appPath("bea")).stage, "sent");
  });

  test("the access-requirements answer is one per person per term, apart from every application", async () => {
    fresh();
    // No application yet: nothing is written, and it says it will be saved again.
    const early = await access("bea", "step-free rooms");
    assert.equal(early.status, 409);
    assert.equal(early.body.retry, true);
    assert.equal(world.db.read(accessPath("bea")), undefined);
    await put("bea", { kind: "start" });
    assert.equal((await access("bea", "  step-free rooms  ")).status, 200);
    // The answer, and the time it last changed (which only an admin's marker reads, `intake-access-requirements.test.mjs`).
    const row = world.db.read(accessPath("bea"));
    assert.deepEqual(Object.keys(row).sort(), ["accessRequirements", "accessRequirementsUpdatedAt"]);
    assert.equal(row.accessRequirements, "step-free rooms");
    assert.ok(row.accessRequirementsUpdatedAt instanceof Date);
    assert.equal((await call("bea", accessRoute.GET, P())).body.accessRequirements, "step-free rooms");
    // The second application reads the same one, and the first holds no copy.
    await put("bea", { kind: "start" }, {}, INTAKE_TWO);
    assert.equal((await call("bea", accessRoute.GET, P(INTAKE_TWO))).body.accessRequirements, "step-free rooms");
    assert.equal(JSON.stringify(world.db.read(appPath("bea"))).includes("step-free"), false);
    assert.equal(JSON.stringify(world.db.read("savedAnswers/bea") ?? {}).includes("step-free"), false);
    assert.equal((await access("bea", "x".repeat(1501))).status, 400);
    assert.equal(world.db.read(accessPath("ines")), undefined);
  });
});

describe("the request never names who", () => {
  test("a uid, an address or an application id in the body or the path changes nothing of anybody else's", async () => {
    fresh();
    await fillIn("ines");
    const ines = JSON.stringify([world.db.read(appPath("ines")), world.db.read("savedAnswers/ines"), world.db.read("availability/ines")]);
    const hostile = { uid: "ines", email: "ines@example.com", applicationId: `${TERM}__${INTAKE}__ines`, displayName: "Ines" };
    assert.equal((await put("bea", { ...answers(SHARED_A, { hope: words(7) }), ...hostile })).status, 200);
    assert.equal((await put("bea", { kind: "week", days: FULL_WEEK, ...hostile })).status, 200);
    assert.equal((await rank("bea", [INTAKE], {}, INTAKE)).status, 200);
    assert.equal((await access("bea", "mine")).status, 200);
    assert.equal(JSON.stringify([world.db.read(appPath("ines")), world.db.read("savedAnswers/ines"), world.db.read("availability/ines")]), ines);
    assert.equal(world.db.read(appPath("bea")).email, "bea@example.com");
    assert.equal(world.db.read(appPath("bea")).uid, "bea");
    assert.equal(world.db.read(accessPath("ines")), undefined);
    assert.equal(world.db.read(rankingPath("ines")), undefined);
  });

  test("an id that is not an id answers as an intake that is not there", async () => {
    fresh();
    for (const [roundId, intakeId] of [[TERM, "__proto__"], ["__proto__", INTAKE], [TERM, "a__b"], [TERM, "nope"], ["autumn-2026__sm4llt3rm", INTAKE]]) {
      const answer = await call("bea", saveRoute.PUT, { roundId, intakeId }, { body: { kind: "start" } });
      assert.equal(answer.status, 404, `${roundId} ${intakeId}`);
      assert.equal(answer.body.error, "There is no application form here.");
    }
    assert.equal(world.db.read(appPath("bea")), undefined);
  });
});

describe("a body that is not a save", () => {
  test("is 400, and writes nothing", async () => {
    fresh();
    const before = everything();
    for (const body of [undefined, null, [], "start", {}, { kind: "answers" }, { kind: "answers", setId: 5, answers: {} }, { kind: "week", days: "x" }, { kind: "campus" }, { kind: "launch" }]) {
      const answer = await call("bea", saveRoute.PUT, P(), { body });
      assert.equal(answer.status, 400, JSON.stringify(body));
    }
    assert.equal((await put("bea", answers("no-such-section", { a: "b" }))).status, 404);
    assert.equal((await put("bea", answers(OWN_TWO, { other: "x" }))).status, 404, "another course's section is not this application's");
    assert.equal((await put("bea", answers(OWN_A, { explain: 5 }))).status, 400);
    assert.equal((await put("bea", { kind: "week", days: ["f", "f"] })).status, 400);
    assert.equal(everything(), before);
  });
});

describe("the main campus on the time step", () => {
  const campusOf = (uid) => world.db.read(availabilityPath(uid))?.mainCampus;
  /** The world's applicants have said theirs; this one has a record that says nothing yet. */
  const notSaid = (uid) => world.db.seed(availabilityPath(uid), {});

  test("a member and a pending account each save their own as they choose it, and the week is left as it is", async () => {
    fresh();
    notSaid("bea");
    const first = await put("bea", { kind: "campus", campus: "university-park" });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.created, true, "choosing a campus starts the application, as any save does");
    assert.equal(campusOf("bea"), "university-park");
    await put("bea", { kind: "week", days: FULL_WEEK });
    assert.equal((await put("bea", { kind: "campus", campus: "sutton-bonington" })).status, 200);
    assert.equal(campusOf("bea"), "sutton-bonington");
    assert.deepEqual(world.db.read(availabilityPath("bea")).usualWeek.days, FULL_WEEK, "the week is as it was painted");
    assert.equal((await put("wen", { kind: "campus", campus: "jubilee" })).status, 200);
    assert.equal(campusOf("wen"), "jubilee");
  });

  test("only one of the three real campuses: Online, a label or anything else is refused, and nothing is written", async () => {
    fresh();
    const before = everything();
    for (const campus of ["online", "Online", "Jubilee", "Sutton Bonington", "kings-meadow", "", null, 3, ["jubilee"]]) {
      const answer = await put("bea", { kind: "campus", campus });
      assert.equal(answer.status, 400, JSON.stringify(campus));
      assert.equal(answer.body.error, campusWords.MAIN_CAMPUS_REFUSED, JSON.stringify(campus));
    }
    assert.equal(everything(), before);
  });

  test("whoever is signed in saves their own, never another person's", async () => {
    fresh();
    const inesBefore = JSON.stringify(world.db.read(availabilityPath("ines")));
    const hostile = { uid: "ines", email: "ines@example.com", applicationId: `${TERM}__${INTAKE}__ines` };
    assert.equal((await put("bea", { kind: "campus", campus: "sutton-bonington", ...hostile })).status, 200);
    assert.equal(campusOf("bea"), "sutton-bonington");
    // The intake's lead and an admin, applying or not, are people like any other here.
    for (const who of ["tess", "zach"]) {
      const answer = await put(who, { kind: "campus", campus: "sutton-bonington", ...hostile });
      assert.ok([200, 409].includes(answer.status), `${who}: ${answer.status}`);
      if (answer.status === 200) assert.equal(campusOf(who), "sutton-bonington");
    }
    assert.equal(JSON.stringify(world.db.read(availabilityPath("ines"))), inesBefore);
  });

  test("a send is refused until it is chosen, in the form's own words, and then goes with the week", async () => {
    fresh();
    notSaid("ines");
    await fillIn("ines");
    const stopped = await send("ines");
    assert.equal(stopped.status, 400);
    const issue = stopped.body.issues.find((each) => each.questionId === progressLib.MAIN_CAMPUS_ID);
    assert.ok(issue, JSON.stringify(stopped.body));
    assert.equal(issue.message, campusWords.MAIN_CAMPUS_NEEDED);
    assert.equal(world.mail.length, 0);
    assert.equal(world.db.read(appPath("ines")).stage, "started");
    assert.equal((await put("ines", { kind: "campus", campus: "sutton-bonington" })).status, 200);
    assert.equal((await send("ines")).status, 200);
    const snapshot = world.db.read(appPath("ines")).sharedSnapshot;
    assert.equal(snapshot.mainCampus, "sutton-bonington");
    assert.deepEqual(snapshot.availability.days, FULL_WEEK);
    // Changed later, the sent copy is as it was sent. (Ines, not Bea: the suite's sends share one throttle a person.)
    assert.equal((await put("ines", { kind: "campus", campus: "jubilee" }, {}, INTAKE_TWO)).status, 200);
    assert.equal(campusOf("ines"), "jubilee");
    assert.equal(world.db.read(appPath("ines")).sharedSnapshot.mainCampus, "sutton-bonington");
  });

  test("a sent application from before the question reads no main campus", () => {
    const id = `${TERM}__${INTAKE}__bea`;
    const raw = { termId: TERM, intakeId: INTAKE, uid: "bea", stage: "sent", sharedSnapshot: { aboutYou: {}, answers: {}, availability: null, takenAt: new Date() } };
    assert.equal(applyNormalise.normaliseIntakeApplication(id, raw).sharedSnapshot.mainCampus, null);
    for (const stored of ["online", "Jubilee", 3]) {
      const read = applyNormalise.normaliseIntakeApplication(id, { ...raw, sharedSnapshot: { ...raw.sharedSnapshot, mainCampus: stored } });
      assert.equal(read.sharedSnapshot.mainCampus, null, String(stored));
    }
    const kept = applyNormalise.normaliseIntakeApplication(id, { ...raw, sharedSnapshot: { ...raw.sharedSnapshot, mainCampus: "jubilee" } });
    assert.equal(kept.sharedSnapshot.mainCampus, "jubilee");
  });
});

describe("where else they can get to, on the time step", () => {
  const listsOf = (uid) => {
    const record = world.db.read(availabilityPath(uid)) ?? {};
    return { mainCampus: record.mainCampus, weekdayCampuses: record.weekdayCampuses, weekendCampuses: record.weekendCampuses };
  };
  const campuses = (campus, weekdayCampuses, weekendCampuses) => ({ kind: "campus", campus, weekdayCampuses, weekendCampuses });

  test("saved with the main campus as ticked, an empty list as said, on the person's own record only", async () => {
    fresh();
    const inesBefore = JSON.stringify(world.db.read(availabilityPath("ines")));
    assert.equal((await put("bea", { ...campuses("jubilee", ["university-park"], ["jubilee", "sutton-bonington"]), uid: "ines" })).status, 200);
    assert.deepEqual(listsOf("bea"), { mainCampus: "jubilee", weekdayCampuses: ["university-park"], weekendCampuses: ["jubilee", "sutton-bonington"] });
    assert.equal((await put("bea", campuses("jubilee", [], []))).status, 200);
    assert.deepEqual(listsOf("bea"), { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }, "nowhere else, and nowhere at weekends, said");
    assert.equal(JSON.stringify(world.db.read(availabilityPath("ines"))), inesBefore);
  });

  test("a body that carries no lists leaves them as they were: not said stays not said", async () => {
    fresh();
    world.db.seed(availabilityPath("bea"), {});
    assert.equal((await put("bea", { kind: "campus", campus: "jubilee" })).status, 200);
    assert.equal(listsOf("bea").weekdayCampuses, null);
    assert.equal(listsOf("bea").weekendCampuses, null);
    assert.equal((await put("bea", campuses("jubilee", ["sutton-bonington"], []))).status, 200);
    assert.equal((await put("bea", { kind: "campus", campus: "jubilee", weekdayCampuses: "nope" })).status, 200);
    assert.deepEqual(listsOf("bea").weekdayCampuses, ["sutton-bonington"]);
    assert.deepEqual(listsOf("bea").weekendCampuses, []);
  });

  test("unknown values are dropped; Online is never one; a new main campus leaves the weekday list and not the weekend one", async () => {
    fresh();
    assert.equal((await put("bea", campuses("jubilee", ["online", "University Park", "sutton-bonington", "jubilee"], ["online", "jubilee"]))).status, 200);
    assert.deepEqual(listsOf("bea"), { mainCampus: "jubilee", weekdayCampuses: ["sutton-bonington"], weekendCampuses: ["jubilee"] });
    // A page that sends only the new main campus: the stored weekday list loses it.
    assert.equal((await put("bea", { kind: "campus", campus: "sutton-bonington" })).status, 200);
    assert.deepEqual(listsOf("bea"), { mainCampus: "sutton-bonington", weekdayCampuses: [], weekendCampuses: ["jubilee"] });
    // The week is left as it was painted.
    await put("bea", { kind: "week", days: FULL_WEEK });
    assert.equal((await put("bea", campuses("university-park", ["jubilee"], ["university-park"]))).status, 200);
    assert.deepEqual(world.db.read(availabilityPath("bea")).usualWeek.days, FULL_WEEK);
  });

  test("a send waits for the main campus and nothing more, and copies both lists as they stood", async () => {
    fresh();
    // Lists not said: the send goes, and the copy says not said.
    world.db.seed(availabilityPath("ines"), { mainCampus: "jubilee" });
    await fillIn("ines");
    assert.equal((await send("ines")).status, 200);
    const notSaid = world.db.read(appPath("ines")).sharedSnapshot;
    assert.equal(notSaid.mainCampus, "jubilee");
    assert.equal(notSaid.weekdayCampuses, null);
    assert.equal(notSaid.weekendCampuses, null);
    // Said, the empty one included: copied as said, and a later change leaves the copy as it was sent. (Wen, a
    // waiting account, not Bea: the suite's sends share one throttle a person.)
    fresh();
    await fillIn("wen");
    assert.equal((await put("wen", campuses("university-park", [], ["university-park", "jubilee"]))).status, 200);
    assert.equal((await send("wen")).status, 200);
    const said = world.db.read(appPath("wen")).sharedSnapshot;
    assert.deepEqual(said.weekdayCampuses, []);
    assert.deepEqual(said.weekendCampuses, ["jubilee", "university-park"]);
    assert.equal((await put("wen", campuses("university-park", ["jubilee"], []), {}, INTAKE_TWO)).status, 200);
    assert.deepEqual(world.db.read(appPath("wen")).sharedSnapshot.weekendCampuses, ["jubilee", "university-park"]);
  });

  test("lists said do not stand in for a main campus: the send is refused for the main campus alone", async () => {
    fresh();
    world.db.seed(availabilityPath("omar"), { weekdayCampuses: ["jubilee"], weekendCampuses: [] });
    await fillIn("omar");
    const stopped = await send("omar");
    assert.equal(stopped.status, 400);
    assert.deepEqual(stopped.body.issues.map((issue) => issue.message), [campusWords.MAIN_CAMPUS_NEEDED]);
    assert.equal(world.db.read(appPath("omar")).stage, "started");
  });

  test("a sent copy from before the questions reads both lists not said; unknown values are dropped", () => {
    const id = `${TERM}__${INTAKE}__bea`;
    const raw = { termId: TERM, intakeId: INTAKE, uid: "bea", stage: "sent", sharedSnapshot: { aboutYou: {}, answers: {}, availability: null, mainCampus: "jubilee", takenAt: new Date() } };
    const before = applyNormalise.normaliseIntakeApplication(id, raw).sharedSnapshot;
    assert.equal(before.weekdayCampuses, null);
    assert.equal(before.weekendCampuses, null);
    const read = applyNormalise.normaliseIntakeApplication(id, {
      ...raw,
      sharedSnapshot: { ...raw.sharedSnapshot, weekdayCampuses: ["jubilee", "online", "sutton-bonington"], weekendCampuses: [] },
    }).sharedSnapshot;
    assert.deepEqual(read.weekdayCampuses, ["sutton-bonington"], "the main campus and anything not a campus are dropped");
    assert.deepEqual(read.weekendCampuses, []);
  });
});

describe("after sending, every route that writes changes nothing", () => {
  test("the owner tries each, and the application is byte for byte what it was", async () => {
    fresh();
    await fillIn("bea");
    await put("bea", answers(OWN_A, { explain: words(6) }));
    assert.equal((await send("bea")).status, 200);
    const application = JSON.stringify(world.db.read(appPath("bea")));
    const everythingBefore = everything();
    const mailBefore = world.mail.length;
    const tries = [
      () => put("bea", answers(OWN_A, { explain: "a changed answer for the reading" })),
      () => put("bea", answers(SHARED_A, { hope: words(12) })),
      () => put("bea", { kind: "week", days: Array.from({ length: 7 }, () => "0".repeat(12)) }),
      () => put("bea", { kind: "campus", campus: "university-park" }),
      () => put("bea", { kind: "start" }),
      () => send("bea"),
    ];
    for (const attempt of tries) assert.equal((await attempt()).status, 409);
    assert.equal(JSON.stringify(world.db.read(appPath("bea"))), application);
    assert.equal(everything(), everythingBefore, "no record of any kind moved");
    assert.equal(world.mail.length, mailBefore);
  });

  test("the access-requirements box stays editable: a save through the sent application writes the row and nothing else", async () => {
    fresh();
    await fillIn("ines");
    assert.equal((await access("ines", "step-free rooms")).status, 200);
    assert.equal((await send("ines")).status, 200);
    const application = JSON.stringify(world.db.read(appPath("ines")));
    const otherApplications = JSON.stringify(world.db.paths().filter((path) => path !== accessPath("ines") && path !== appPath("ines")).map((path) => [path, world.db.read(path)]));
    const mailBefore = world.mail.length;
    assert.equal((await access("ines", "step-free rooms and a quiet room")).status, 200);
    assert.equal(world.db.read(accessPath("ines")).accessRequirements, "step-free rooms and a quiet room");
    assert.ok(world.db.read(accessPath("ines")).accessRequirementsUpdatedAt instanceof Date);
    assert.equal(JSON.stringify(world.db.read(appPath("ines"))), application, "the application is byte for byte what it was");
    assert.equal(JSON.stringify(world.db.paths().filter((path) => path !== accessPath("ines") && path !== appPath("ines")).map((path) => [path, world.db.read(path)])), otherApplications, "no other record moved");
    assert.equal(world.mail.length, mailBefore);
    assert.equal((await call("ines", accessRoute.GET, P())).body.accessRequirements, "step-free rooms and a quiet room");
  });

  test("a sent application's save needs no open intake, but still a term that takes writes, an intake that is shown and an application of the caller's own", async () => {
    fresh();
    await fillIn("ines");
    await send("ines");
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "closed" });
    assert.equal((await access("ines", "still tell us")).status, 200, "a closed intake's applicant can still tell us");
    // Somebody with no application on the intake is not let in by anybody else's.
    assert.equal((await access("bea", "no application here")).status, 409);
    assert.equal(world.db.read(accessPath("bea")), undefined);
    // A started application on a closed intake still needs it taking.
    fresh();
    await put("ines", { kind: "start" });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "closed" });
    assert.equal((await access("ines", "too late")).status, 403);
    assert.equal(world.db.read(accessPath("ines")), undefined);
    // An intake that does not exist, and an id that is not one.
    fresh();
    await fillIn("bea");
    await send("bea");
    assert.equal((await call("bea", accessRoute.PUT, P("nope"), { body: { accessRequirements: "x" } })).status, 404);
    assert.equal((await access("bea", "x".repeat(1501))).status, 400);
    // A term that no longer takes writes refuses it.
    world.db.poke(`admissionRounds/${TERM}`, { archived: true });
    const archived = await access("bea", "after archiving");
    assert.equal(archived.status, 409, JSON.stringify(archived.body));
    assert.notEqual(world.db.read(accessPath("bea"))?.accessRequirements, "after archiving");
  });

  test("a changed saved answer, made from a second application, leaves the sent one as sent", async () => {
    fresh();
    await fillIn("bea");
    await send("bea");
    const snapshot = JSON.stringify(world.db.read(appPath("bea")).sharedSnapshot);
    assert.equal((await put("bea", answers(SHARED_A, { hope: `${words(9)} more` }), {}, INTAKE_TWO)).status, 200);
    assert.equal(world.db.read("savedAnswers/bea").answers.hope.value, `${words(9)} more`);
    assert.equal(JSON.stringify(world.db.read(appPath("bea")).sharedSnapshot), snapshot);
  });
});

describe("an invitation that was declined or withdrawn is no application in the order or the lists", () => {
  const invitationDoc = (uid, extra) => ({
    termId: TERM, intakeId: INTAKE_TWO, courseId: null, uid, email: `${uid}@example.com`, displayName: "Ines", via: "invitation",
    stage: "started", answers: {}, sharedSnapshot: null, sentAt: new Date("2027-01-10T10:00:00Z"), afterDeadline: false,
    createdAt: new Date("2027-01-10T10:00:00Z"), updatedAt: new Date("2027-01-10T10:00:00Z"), ...extra,
  });
  const live = { outcome: "invitation", sentAt: new Date("2027-01-10T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null };
  const lineIds = async () => (await mine.listOwnIntakeApplications(world.db, "ines", new Date())).map((line) => line.intakeId);

  test("a declined one and a withdrawn one are left out, and a live or accepted one stays", async () => {
    for (const [name, extra, stays] of [
      ["declined", { result: live, reply: { answer: "declined", at: new Date(), reason: "" } }, false],
      ["withdrawn (no result)", {}, false],
      ["unanswered", { result: live }, true],
      ["accepted", { result: live, reply: { answer: "accepted", at: new Date(), reason: "" } }, true],
    ]) {
      fresh();
      await fillIn("ines");
      world.db.seed(appPath("ines", INTAKE_TWO), invitationDoc("ines", extra));
      const before = await lineIds();
      assert.equal(before.includes(INTAKE_TWO), stays, `${name}: the list`);
      // The order a person must put their courses in: only a live record counts as another application.
      const answer = await send("ines");
      if (stays) assert.equal(answer.status, 400, `${name}: an order is owed beside a live invitation`);
      else assert.equal(answer.status, 200, `${name}: ${JSON.stringify(answer.body)}`);
    }
  });
});

describe("the access box and the states an application can be in", () => {
  test("a dead invitation cannot write the term's access row, and a live or accepted one keeps today's behaviour", async () => {
    const doc = (extra) => ({
      termId: TERM, intakeId: INTAKE_TWO, courseId: null, uid: "ines", email: "ines@example.com", displayName: "Ines", via: "invitation",
      stage: "started", answers: {}, sharedSnapshot: null, sentAt: new Date("2027-01-10T10:00:00Z"), afterDeadline: false,
      createdAt: new Date("2027-01-10T10:00:00Z"), updatedAt: new Date("2027-01-10T10:00:00Z"), ...extra,
    });
    const live = { outcome: "invitation", sentAt: new Date("2027-01-10T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null };
    const saveTwo = () => call("ines", accessRoute.PUT, P(INTAKE_TWO), { body: { accessRequirements: "a ramp" } });
    for (const [name, extra, status] of [
      ["declined", { result: live, reply: { answer: "declined", at: new Date(), reason: "" } }, 409],
      ["withdrawn", {}, 409],
      ["unanswered", { result: live }, 200],
      ["accepted", { result: live, reply: { answer: "accepted", at: new Date(), reason: "" } }, 200],
    ]) {
      fresh();
      world.db.seed(appPath("ines", INTAKE_TWO), doc(extra));
      const answer = await saveTwo();
      assert.equal(answer.status, status, `${name}: ${JSON.stringify(answer.body)}`);
      if (status === 200) assert.equal(world.db.read(accessPath("ines")).accessRequirements, "a ramp", name);
      else assert.equal(world.db.read(accessPath("ines")), undefined, `${name}: a dead invitation wrote the row`);
    }
    // The declined one answers exactly as a person with no application does.
    fresh();
    world.db.seed(appPath("ines", INTAKE_TWO), doc({ result: live, reply: { answer: "declined", at: new Date(), reason: "" } }));
    const dead = await saveTwo();
    const none = await call("bea", accessRoute.PUT, P(INTAKE_TWO), { body: { accessRequirements: "a ramp" } });
    assert.deepEqual([dead.status, dead.body], [none.status, none.body]);
  });

  test("the sent page is told whether the term takes writes, and an archived or destroying term draws no box", async () => {
    fresh();
    await fillIn("ines");
    await send("ines");
    const read = () => mine.loadOwnApplicationPage(world.db, { uid: "ines", email: "ines@example.com", role: "member", displayName: "Ines" }, TERM, INTAKE, new Date());
    assert.equal((await read()).acceptsAccess, true);
    world.db.poke(`admissionRounds/${TERM}`, { archived: true });
    assert.equal((await read()).acceptsAccess, false);
    const { readFileSync } = await import("node:fs");
    const page = readFileSync(join(process.cwd(), "src/app/(public)/applications/[roundId]/[intakeId]/page.tsx"), "utf8");
    assert.match(page, /page\.acceptsAccess \? \(\s*<Card[^>]*>\s*<SentAccessRequirements/);
  });
});

describe("the access-requirements read costs little and is throttled per person", () => {
  test("it reads no question set, and a person who loops it is slowed after the allowance", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(join(process.cwd(), "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/access-requirements/route.ts"), "utf8");
    assert.match(source, /loadApplyContext\(db, readerOf\(db\), roundId, intakeId, new Date\(\), \{ withSets: false \}\)/);
    fresh();
    const limit = 300;
    let last = 0;
    for (let at = 0; at < limit + 1; at += 1) last = (await call("ines", accessRoute.GET, P())).status;
    assert.equal(last, 429, "the 301st read in the window is refused");
    assert.equal((await call("bea", accessRoute.GET, P())).status, 200, "another person is not slowed by it");
  });
});

describe("the second application and the order", () => {
  test("the order is asked for, saved from either course, and one record for both", async () => {
    fresh();
    await fillIn("bea");
    await send("bea");
    assert.equal((await put("bea", answers(OWN_TWO, { other: "Because." }), {}, INTAKE_TWO)).status, 200);
    const owed = await send("bea", {}, INTAKE_TWO);
    assert.equal(owed.status, 400);
    assert.match(owed.body.error, /rather do/);
    assert.equal((await rank("bea", [INTAKE], {}, INTAKE_TWO)).status, 400);
    assert.equal((await rank("bea", [INTAKE_TWO, INTAKE], {}, INTAKE_TWO)).status, 200);
    assert.equal((await rank("bea", [INTAKE, INTAKE_TWO], {}, INTAKE)).status, 200);
    assert.deepEqual(world.db.read(rankingPath("bea")).order, { [INTAKE]: 1, [INTAKE_TWO]: 2 });
    assert.equal((await send("bea", {}, INTAKE_TWO)).status, 200);
    assert.equal(world.mail.length, 2);
  });
});

// ---------------------------------------------------------------------------
// The test of the confirmation email
// ---------------------------------------------------------------------------

describe("the test of the confirmation email", () => {
  const press = (who, extra = {}, programmeId = INTAKE) =>
    call(who, testRoute.POST, { roundId: TERM, programmeId }, { body: { kind: "confirmation" }, ...extra });
  const recorded = (intakeId = INTAKE) => normalise.normaliseIntakeSettings("x", world.db.read(settingsPath(intakeId))).emailTests.confirmation ?? null;

  test("an admin and the intake's lead each send it to their own address and nowhere else", async () => {
    fresh();
    const admin = await press("zach");
    assert.equal(admin.status, 200, JSON.stringify(admin.body));
    assert.equal(admin.body.sentTo, "zach@example.com");
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, "zach@example.com");
    assert.equal(world.mail[0].kind, "application-test");
    assert.match(world.mail[0].subject, /^\[Test\] We have your application/);
    assert.equal(recorded().byUid, "zach");
    const lead = await press("tess");
    assert.equal(lead.status, 200);
    assert.equal(world.mail[1].to, "tess@example.com");
    assert.equal(recorded().byUid, "tess");
    // Only that intake's record moved.
    assert.equal(recorded(INTAKE_TWO), null);
    // The switch itself did not move.
    assert.equal(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].applications, "open");
  });

  for (const [name, who, extra, status] of [
    ["a reviewer of the intake", "lloyd", {}, 403],
    ["the lead of another intake", "nadia", {}, 403],
    ["a member", "bea", {}, 403],
    ["committee named on nothing", "yusuf", {}, 403],
    ["somebody signed out", null, {}, 401],
    ["a view-as session of the lead", "tess", { viewAs: true }, 403],
  ]) {
    test(`${name} is refused, and nothing is sent or recorded`, async () => {
      fresh();
      const before = everything();
      assert.equal((await press(who, extra)).status, status);
      assert.equal(world.mail.length, 0);
      assert.equal(everything(), before);
    });
  }

  test("the lead of another intake cannot test this one even asked through that intake's path", async () => {
    fresh();
    assert.equal((await press("nadia", {}, INTAKE_TWO)).status, 200, "she may test her own");
    assert.equal(world.mail[0].to, "nadia@example.com");
    assert.equal((await press("nadia", {}, INTAKE)).status, 403);
    assert.equal(world.mail.length, 1);
  });

  test("an unknown intake or a combined form is not there", async () => {
    fresh();
    assert.equal((await press("zach", {}, "nope")).status, 404);
    assert.equal((await call("zach", testRoute.POST, { roundId: "autumn-2026__sm4llt3rm", programmeId: INTAKE }, { body: { kind: "confirmation" } })).status, 404);
    assert.equal((await call("zach", testRoute.POST, { roundId: TERM, programmeId: INTAKE }, { body: {} })).status, 400, "a request that names no email sends none");
    assert.equal(world.mail.length, 0);
  });

  test("an address that is not delivered to records nothing", async () => {
    fresh();
    world.mailFate = () => "suppressed";
    const answer = await press("zach");
    assert.equal(answer.status, 409);
    assert.equal(recorded(), null);
  });

  test("a recorded test is current, and goes stale when the template's words change", async () => {
    fresh();
    await press("zach");
    const settings = () => normalise.normaliseIntakeSettings("x", world.db.read(settingsPath(INTAKE)));
    assert.equal(confirmationTest.confirmationTestIsCurrent(settings()), true);
    // The same settings, with one sentence of the template edited.
    const lines = confirmationWords.confirmationLines(confirmationWords.CONFIRMATION_SAMPLE, null);
    const edited = { ...lines, reading: `${lines.reading} Soon.` };
    assert.notEqual(confirmationTest.confirmationWordingFingerprint(settings(), edited), confirmationTest.confirmationWordingFingerprint(settings()));
    const stale = { ...settings(), emailTests: { confirmation: { ...settings().emailTests.confirmation, wording: confirmationTest.confirmationWordingFingerprint(settings(), lines) } } };
    assert.equal(confirmationTest.confirmationTestIsCurrent(stale), true);
    assert.equal(confirmationTest.confirmationWordingFingerprint(stale, edited) === stale.emailTests.confirmation.wording, false);
    // The intake's own wording changing makes it stale too.
    world.db.poke(settingsPath(INTAKE), { outcomeWording: { confirmation: { subject: "Got it", body: "" } } });
    assert.equal(confirmationTest.confirmationTestIsCurrent(settings()), false);
  });

  test("with it current an admin can open the intake, and without it cannot", async () => {
    fresh({ intake: { applications: "draft" } });
    // CHANGED ON PURPOSE: a first opening also waits for the questions said to be ready (the intake has
    // its reviewer already); tests/intake-set-up.test.mjs holds that refusal.
    world.db.poke(settingsPath(INTAKE), { "checked.questions": { byUid: "zach", at: new Date() } });
    const open = () => call("zach", intakeRoute.PUT, { roundId: TERM, programmeId: INTAKE }, { body: { applications: "open" } });
    const refused = await open();
    assert.equal(refused.status, 409);
    // CHANGED ON PURPOSE: an opening names everything it still waits for in one refusal, in the guided page's words.
    assert.equal(refused.body.error, "1 step to do before you can open applications. Emails: test the confirmation email.");
    await press("zach");
    assert.equal((await open()).status, 200);
    assert.equal(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].applications, "open");
    // Edit the intake's wording, and it cannot be opened again until it is tested again.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "closed" });
    world.db.poke(settingsPath(INTAKE), { outcomeWording: { confirmation: { subject: "Got it", body: "" } } });
    assert.equal((await open()).status, 409);
  });
});

describe("the day rolling applications end closes the intake to every applicant route", () => {
  // Relative to the real clock, as this world's dates are: the routes read `new Date()`.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const ago = (days) => new Date(Date.now() - days * DAY_MS);
  const ahead = (days) => new Date(Date.now() + days * DAY_MS);

  test("before it, an application after the apply-by date is still taken, marked late; past it, nothing is started, saved or sent", async () => {
    // People this file asks nothing else of, so the routes' limits on each person are not reached.
    fresh({ intake: { opensAt: ago(10), applyBy: ago(5), rollingEndsAt: ahead(1) } });
    assert.equal((await put("omar", { kind: "start" })).status, 200);
    await fillIn("omar");
    assert.equal((await put("tariq", { kind: "start" })).status, 200);
    await fillIn("tariq");
    // A send waits for a main campus, and Tariq is none of the world's three who have one.
    assert.equal((await put("tariq", { kind: "campus", campus: "jubilee" })).status, 200);
    assert.equal((await send("tariq")).status, 200);
    assert.equal(world.db.read(appPath("tariq")).afterDeadline, true, "sent after the apply-by date, before the day it ends");

    // The day passes.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.rollingEndsAt`]: ago(1 / 24) });
    const before = everything();
    const mailBefore = world.mail.length;
    const tries = [
      () => put("nobody", { kind: "start" }),
      () => put("omar", answers(OWN_A, { explain: words(7) })),
      () => send("omar"),
    ];
    for (const attempt of tries) {
      const refused = await attempt();
      assert.notEqual(refused.status, 200, JSON.stringify(refused.body));
      assert.equal(refused.body.error, (await lib("applications", "intakes", "apply", "model.ts")).HAVE_CLOSED);
    }
    assert.equal(everything(), before, "nothing was written");
    assert.equal(world.mail.length, mailBefore, "nobody was emailed");
  });
});
