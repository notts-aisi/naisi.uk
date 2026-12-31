/**
 * SEND GROUPS ON AN INTAKE, AND REMOVING AN EMPTY GROUP (run via `npm test`).
 *
 * On a run an intake of a per-course term names, Publish is "Send groups":
 * the same plan, routes, emails, stamps and markers, held to the intake's
 * placing board. Run for real against an in-memory world of Spring 2027's
 * AGI Strategy intake. Held here:
 *
 * 1. WHO SENDS: the test and the press, for an admin and the intake's lead;
 *    the lead of the term's other intake, the run's track lead, a reviewer,
 *    a facilitator, a member, somebody signed out, the intake's lead below
 *    the bar, a lead the intake has replaced and a view-as session are
 *    refused with nothing sent or written. On a combined form's run the
 *    intake's lead is nobody, as before.
 * 2. WHAT STOPS IT, each alone: somebody holding a place in no group and not
 *    held back, a group nobody is in, a group with no room that does not
 *    meet online; one sentence in the board's own clauses, nothing sent or
 *    written. An online group needs no room. 2b: while week 1 is not set,
 *    the foot, the test and the press say so in the words of whoever
 *    presses, never "the run" or "publish".
 * 3. WHAT ONLY WARNS, each alone: a group with no facilitator, somebody who
 *    can make only part of their group's session, a clash, somebody placed
 *    where they said they cannot get to. The press goes.
 * 4. HELD BACK: not waited for, not counted, not emailed; once placed, the
 *    next press tells them and nobody else.
 * 5. PUBLISH'S OWN RULES, UNCHANGED: the test of the wording in force first,
 *    the number on the button as a promise, "You’ve moved" for a move after
 *    the first send; and no note is ever asked for on an intake.
 * 6. THE ONE CHOICE OF EACH PERSON'S EMAIL, asked once for each person.
 *    5b: no note is asked of an intake by construction.
 * 7. EVERY READER OF A PLAN HANDS IT THE INTAKE'S FACTS.
 * 8. to 10. Removing an empty group; the two places a group is deleted, held
 *    by listing every file that names the groups collection and holds any
 *    delete call, each with its reason; the foot's button (people, each
 *    once) and the dialog.
 * 11. A place given by hand with its group's email and a press at the same
 *    moment send one email: the add holds the run's press lock.
 * 12. Somebody seated before they answered their offer (by the allocate
 *    route, or by being made a facilitator) is told nothing and counted
 *    nowhere until they say yes; then the next press tells them once.
 * 13. A group emptied by somebody who gave their place back and kept a seat
 *    has a way out: take them off, then remove (archive) the group.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { resolveImport, walkSource } from "./lib/functionScan.mjs";
import { GROUPS_OUT, INTAKE, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, COURSE, GRID, GROUP, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");

// The one choice of each person's email, counted: today's answer, and who it was asked of.
globalThis.__sendGroupsChosen = [];
const CHOOSE_STUB =
  "export function groupEmailFor(ask) {\n" +
  "  globalThis.__sendGroupsChosen.push(ask.uid);\n" +
  "  return ask.incubator ? 'placed-on-an-incubator' : 'placed-in-a-group';\n" +
  "}";

// The Groups page drawn on the server, as the board suite draws it: every stylesheet a class-name echo.
globalThis.__sendGroupsReact = { h: createElement };
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const STYLESHEETS = new Set();
for (const file of walkSource(SRC)) {
  for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) STYLESHEETS.add(specifier);
}
const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__intakeSendGroups", [
  ["@/lib/courses/sendGroups/choose", CHOOSE_STUB],
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children }) => globalThis.__sendGroupsReact.h('a', { href, className }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, courseRoute } = made;

const R = {
  publish: await courseRoute("runs", "[runId]", "allocation", "publish"),
  test: await courseRoute("runs", "[runId]", "allocation", "publish", "test"),
  preview: await courseRoute("runs", "[runId]", "allocation", "publish", "preview"),
  board: await courseRoute("runs", "[runId]", "allocation"),
  allocate: await courseRoute("runs", "[runId]", "allocate"),
  hold: await formRoute("programmes", "[programmeId]", "placing", "hold"),
  add: await formRoute("programmes", "[programmeId]", "people", "add"),
  facilitators: await courseRoute("groups", "[groupId]", "facilitators"),
};
const loader = await loadTs(join("lib", "applications", "intakes", "placing", "load.ts"));
const sendWords = await loadTs(join("lib", "applications", "intakes", "placing", "sendWords.ts"));
const chooseLib = await loadTs(join("lib", "courses", "sendGroups", "choose.ts"));
const byHandTest = await loadTs(join("lib", "applications", "intakes", "byHand", "emailTest.ts"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = { ola: "Ola Hart", pip: "Pip Rowe", quin: "Quin Lake", remy: "Remy Fox", sian: "Sian Ward" };
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

const NOW = new Date("2027-01-20T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const SPRING = RUN.agiSpring;
const G = {
  mon: "agi-spring-mon__grp00071",
  wed: "agi-spring-wed__grp00072",
  /** Added by a test: Thursdays, nobody in it. */
  thu: "agi-spring-thu__grp00073",
  /** Added by a test: Fridays, online. */
  fri: "agi-spring-fri__grp00074",
};
const PARAMS = { roundId: TERM, programmeId: INTAKE };
const RUN_PARAMS = { runId: SPRING };
const slot = (weekday, startTimeLocal, location) => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });
/** Monday and Wednesday evenings, 5pm to 9pm. */
const EVENINGS = week({ 1: [["17:00", "21:00"]], 3: [["17:00", "21:00"]] });
/** Tuesdays, 9am to 2pm: more than four hours (under four is read "from then on"), and no group's time. */
const TUESDAY_MORNINGS = week({ 2: [["09:00", "14:00"]] });

const sentApp = (uid) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}@example.com`,
  displayName: PEOPLE[uid],
  via: "form",
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: new Date("2026-12-01T10:00:00Z"),
  afterDeadline: false,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  updatedAt: new Date("2026-12-02T10:00:00Z"),
  result: { outcome: "accept", sentAt: new Date("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT },
  reply: { answer: "coming", at: new Date("2026-12-03T10:00:00Z"), reason: "" },
});
const saved = (usual, main, weekday = []) => ({ grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus: main, weekdayCampuses: weekday, weekendCampuses: [main] });
const seat = (uid, groupId) => ({ runId: SPRING, uid, courseId: "c", groupId, status: "active", role: "learner" });
const row = (uid) => ({
  runId: SPRING,
  courseId: "c",
  uid,
  displayName: PEOPLE[uid],
  status: "accepted",
  fromForm: { roundId: TERM, programmeId: INTAKE },
  createdAt: new Date("2026-12-02T10:00:00Z"),
  updatedAt: new Date("2026-12-02T10:00:00Z"),
});

/**
 * Spring 2027's AGI Strategy, two groups at Jubilee, each two hours with a
 * room and Claudia facilitating: Mondays 6pm (Ola and Pip) and Wednesdays
 * 6pm (Quin and Sian). Everybody is free Monday and Wednesday evenings and
 * their main campus is Jubilee. Remy holds a place and is in no group.
 */
function seed(over = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", trackLeadUids: ["yusuf"], groupsGoOutOn: GROUPS_OUT });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group Mon", session: slot(1, "18:00", "Room 1"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null, memberCount: 2 });
  base[`courseGroups/${G.wed}`] = groupDoc({ runId: SPRING, name: "Group Wed", session: slot(3, "18:00", "Room 2"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null, memberCount: 2 });
  for (const uid of Object.keys(PEOPLE)) {
    base[`users/${uid}`] = userDoc(CAST[uid]);
    base[appPath(uid)] = sentApp(uid);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
    base[`availability/${uid}`] = saved(EVENINGS, "jubilee");
  }
  for (const uid of ["tess", "lloyd", "nadia"]) base[`users/${uid}`] = { ...base[`users/${uid}`], admissionsReviewer: true };
  base["availability/claudia"] = saved(EVENINGS, "jubilee");
  base[`courseEnrolments/${SPRING}__ola`] = seat("ola", G.mon);
  base[`courseEnrolments/${SPRING}__pip`] = seat("pip", G.mon);
  base[`courseEnrolments/${SPRING}__quin`] = seat("quin", G.wed);
  base[`courseEnrolments/${SPRING}__sian`] = seat("sian", G.wed);
  return { ...base, ...over };
}

const hold = (who, uid, held = true) => call(who, R.hold.POST, PARAMS, { body: { uid, held } });
const testOf = (who, o = {}) => call(who, R.test.POST, RUN_PARAMS, { course: true, ...o });
const pressOf = (who, emails, o = {}) => call(who, R.publish.POST, RUN_PARAMS, { body: { emails }, course: true, ...o });
const summaryOf = async (who) => {
  const answer = await call(who, R.board.GET, RUN_PARAMS, { course: true });
  assert.equal(answer.status, 200, JSON.stringify(answer.body).slice(0, 300));
  return answer.body.publish;
};
const viewOf = async (who = "tess") => {
  world.user = made.sessionOf(who);
  const outcome = await loader.loadPlacingBoard(world.db, world.user, TERM, INTAKE, "all", NOW);
  assert.equal(outcome.status, "ok", JSON.stringify(outcome));
  return outcome.view;
};
/** Ready to send: Remy held back (unless said otherwise), a test of the wording in force sent by the lead. */
async function ready(seeded = seed(), { holdRemy = true } = {}) {
  reset(seeded, { now: () => new Date() });
  if (holdRemy) assert.equal((await hold("tess", "remy")).status, 200);
  const tested = await testOf("tess");
  assert.equal(tested.status, 200, JSON.stringify(tested.body));
  world.mail.length = 0;
}
/** Who a press emailed, by address, and with what subjects. */
const mailTo = () => world.mail.map((mail) => mail.to).sort();
const subjectsTo = (address) => world.mail.filter((mail) => mail.to === address).map((mail) => mail.subject);

/** Everybody asked, with what each is on Spring 2027. */
const REFUSED = [
  ["nadia", "the lead of the term's other intake", 403, "Forbidden"],
  ["yusuf", "the run's track lead", 403, "Only an admin publishes. Ask an admin when the groups are ready."],
  ["lloyd", "a reviewer", 403, "Forbidden"],
  ["claudia", "a facilitator of the run's groups", 403, "Forbidden"],
  ["ola", "a member placed on the run", 403, "Forbidden"],
  ["nobody", "a member on nothing", 403, "Forbidden"],
  [null, "somebody signed out", 401, "Not signed in"],
];

// ---------------------------------------------------------------------------
// 1. Who sends
// ---------------------------------------------------------------------------

describe("1. who sends an intake's groups, and its test", () => {
  for (const [who, label] of [["zach", "an admin"], ["tess", "the intake's lead"]]) {
    test(`${label}: the test goes to their own address, and the press sends`, async () => {
      reset(seed(), { now: () => new Date() });
      assert.equal((await hold(who, "remy")).status, 200);
      const tested = await testOf(who);
      assert.equal(tested.status, 200, JSON.stringify(tested.body));
      assert.deepEqual([...new Set(world.mail.map((mail) => mail.to))], [`${who}@example.com`]);
      world.mail.length = 0;
      const summary = await summaryOf(who);
      assert.equal(summary.test.state, "fresh");
      const pressed = await pressOf(who, summary.emails);
      assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
      assert.ok(world.db.read(`courseRuns/${SPRING}`).allocationPublishedAt, "the run is stamped");
      assert.deepEqual(mailTo(), ["claudia@example.com", "claudia@example.com", "ola@example.com", "pip@example.com", "quin@example.com", "sian@example.com"]);
    });
  }

  for (const [who, label, status, error] of REFUSED) {
    test(`${label}: the test and the press are refused, and nothing is sent or written`, async () => {
      await ready();
      const before = everything();
      const tested = await testOf(who);
      const pressed = await pressOf(who, 6);
      assert.deepEqual([tested.status, pressed.status], [status, status], JSON.stringify([tested.body, pressed.body]));
      assert.deepEqual([tested.body.error, pressed.body.error], [error, error]);
      assert.deepEqual(world.mail, [], `${label}: an email went`);
      assert.equal(everything(), before, `${label}: something was written`);
    });
  }

  // The intake's lead who no longer meets the bar a lead stands behind, and a lead the intake has replaced.
  for (const [label, change] of [
    ["the intake's lead below the bar", (seeded) => ({ ...seeded, "users/tess": { ...seeded["users/tess"], role: "member", suRecognised: false } })],
    ["a lead the intake has replaced", (seeded) => {
      seeded[`admissionRounds/${TERM}`].programmes[INTAKE].leadUid = "lloyd";
      return seeded;
    }],
  ]) {
    test(`${label}: the test and the press are refused, and nothing is sent or written`, async () => {
      reset(change(seed()), { now: () => new Date() });
      assert.equal((await hold("zach", "remy")).status, 200);
      assert.equal((await testOf("zach")).status, 200);
      world.mail.length = 0;
      const before = everything();
      const tested = await testOf("tess");
      const pressed = await pressOf("tess", 6);
      assert.deepEqual([tested.status, pressed.status], [403, 403], JSON.stringify([tested.body, pressed.body]));
      assert.deepEqual([tested.body.error, pressed.body.error], ["Forbidden", "Forbidden"]);
      assert.deepEqual(world.mail, [], `${label}: an email went`);
      assert.equal(everything(), before, `${label}: something was written`);
    });
  }

  test("a view-as session as the intake's lead: refused first, nothing sent or written", async () => {
    await ready();
    const before = everything();
    assert.equal((await testOf("tess", { viewAs: true })).status, 403);
    assert.equal((await pressOf("tess", 6, { viewAs: true })).status, 403);
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
  });

  test("on a combined form's run the intake's lead is nobody, and its own lead is told only an admin publishes, as before", async () => {
    await ready();
    const before = everything();
    const autumn = { runId: RUN.agi };
    assert.deepEqual([(await call("tess", R.publish.POST, autumn, { body: { emails: 0 }, course: true })).status], [403]);
    const lead = await call("claudia", R.publish.POST, autumn, { body: { emails: 0 }, course: true });
    assert.deepEqual([lead.status, lead.body.error], [403, "Only an admin publishes. Ask an admin when the groups are ready."]);
    assert.equal((await call("claudia", R.test.POST, autumn, { course: true })).status, 403);
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
  });

  test("a view-as session reads no plan of an intake's run: the preview says only who may see its people", async () => {
    await ready();
    const asLead = await call("tess", R.preview.GET, RUN_PARAMS, { course: true });
    assert.equal(asLead.status, 200, JSON.stringify(asLead.body));
    const viewing = await call("tess", R.preview.GET, RUN_PARAMS, { course: true, viewAs: true });
    assert.equal(viewing.status, 403);
    assert.ok(!JSON.stringify(viewing.body).includes("Ola"), "nobody named");
  });
});

// ---------------------------------------------------------------------------
// 2. What stops it
// ---------------------------------------------------------------------------

describe("2. what stops an intake's groups being sent, each alone, and nothing is sent or written", () => {
  test("somebody holding a place in no group and not held back: named, in the board's own words", async () => {
    await ready();
    assert.equal((await hold("tess", "remy", false)).status, 200);
    const before = everything();
    const pressed = await pressOf("tess", 6);
    assert.equal(pressed.status, 409);
    assert.equal(pressed.body.error, "Nobody was emailed. To send groups, place or hold back the 1.");
    assert.deepEqual(pressed.body.unplaced, ["Remy Fox"]);
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
    // The foot says the same.
    const view = await viewOf();
    assert.equal(view.foot.sentence, "This counts every campus. To send groups, place or hold back the 1.");
  });

  test("a group nobody is in: fill or remove it", async () => {
    await ready(seed({ [`courseGroups/${G.thu}`]: groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null }) }));
    const before = everything();
    const summary = await summaryOf("tess");
    const pressed = await pressOf("tess", summary.emails);
    assert.equal(pressed.status, 409);
    assert.equal(pressed.body.error, "Nobody was emailed. To send groups, fill or remove Group Thu.");
    assert.deepEqual(pressed.body.unplaced, []);
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
    assert.deepEqual((await viewOf()).send.empty, [{ id: G.thu, name: "Group Thu" }]);
  });

  test("a facilitator who holds no place does not fill a group", async () => {
    await ready(seed({ [`courseGroups/${G.thu}`]: groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null }) }));
    const view = await viewOf();
    assert.deepEqual(
      view.groups[G.thu].members.filter((member) => member.facilitator).map((member) => member.uid),
      ["claudia"],
      "the column lists its facilitator",
    );
    assert.equal(view.groups[G.thu].count, 0, "and does not count them");
    assert.deepEqual(view.send.empty.map((group) => group.name), ["Group Thu"]);
  });

  test("a group with no room that does not meet online: give it a room", async () => {
    const seeded = seed();
    seeded[`courseGroups/${G.wed}`].session.location = "";
    await ready(seeded);
    const before = everything();
    const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
    assert.equal(pressed.status, 409);
    assert.equal(pressed.body.error, "Nobody was emailed. To send groups, give Group Wed a room.");
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
  });

  test("a group that meets online needs no room, on the foot and at the press", async () => {
    const seeded = seed();
    seeded[`courseGroups/${G.wed}`].session.location = "";
    seeded[`courseGroups/${G.wed}`].campus = "online";
    await ready(seeded);
    const view = await viewOf();
    assert.deepEqual(view.send.noRoom, []);
    assert.ok(!view.foot.pills.some((pill) => pill.text.includes("has no room")), JSON.stringify(view.foot.pills));
    const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
  });

  test("all three at once: one sentence, the clauses joined as the foot joins them", async () => {
    const seeded = seed({ [`courseGroups/${G.thu}`]: groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: [], capacity: null }) });
    seeded[`courseGroups/${G.wed}`].session.location = "";
    await ready(seeded);
    assert.equal((await hold("tess", "remy", false)).status, 200);
    const pressed = await pressOf("tess", 6);
    assert.equal(pressed.body.error, "Nobody was emailed. To send groups, place or hold back the 1, give Group Wed a room, and fill or remove Group Thu.");
    assert.equal(sendWords.sendStoppedWords({ notPlaced: 0, noRoom: [], empty: [] }), null);
  });

  test("an offer nobody has answered is not waited for, as the board says", async () => {
    const seeded = seed();
    seeded[appPath("remy")] = { ...sentApp("remy"), reply: null };
    // Nobody to hold back: an offer nobody has answered holds no place for placing.
    await ready(seeded, { holdRemy: false });
    const view = await viewOf();
    assert.deepEqual(view.send.notPlaced, []);
    assert.ok(view.offers?.includes("Remy Fox"), view.offers);
    const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.ok(!mailTo().includes("remy@example.com"));
  });
});

describe("2b. while the intake's week 1 is not set, nothing is sent, in the words of whoever presses", () => {
  const WEEK_ONE = "Week 1 has no day set yet, so nobody can be told when their first session is. Set when week 1 starts, in Settings under Dates, then send groups again.";
  test("the foot, the test and the press, for an admin and for the intake's lead: never the run, never publish", async () => {
    const seeded = seed();
    seeded[`admissionRounds/${TERM}`].programmes[INTAKE].week1 = null;
    reset(seeded, { now: () => new Date() });
    assert.equal((await hold("tess", "remy")).status, 200);
    world.mail.length = 0;
    const before = everything();
    for (const [who, admin] of [["tess", false], ["zach", true]]) {
      const summary = await summaryOf(who);
      const foot = sendGroups.sendButtonOf((await viewOf(who)).send, summary, admin);
      assert.deepEqual([foot.pressable, foot.lines], [false, [WEEK_ONE]], who);
      const tested = await testOf(who);
      assert.deepEqual([tested.status, tested.body.error], [409, `No test was sent. ${WEEK_ONE}`], who);
      const pressed = await pressOf(who, summary.emails);
      assert.deepEqual([pressed.status, pressed.body.error], [409, `Nobody was emailed. ${WEEK_ONE}`], who);
      for (const said of [...foot.lines, tested.body.error, pressed.body.error]) assert.doesNotMatch(said, /publish|the run\b/i, `${who}: ${said}`);
    }
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 3. What only warns
// ---------------------------------------------------------------------------

describe("3. what only warns, each alone: the press still sends", () => {
  /** Ready, with one change to the world; the press goes, and the board's facts say the one warning. */
  async function warnsOnly(change) {
    const seeded = seed();
    change(seeded);
    await ready(seeded);
    const view = await viewOf();
    const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    return sendWords.sendWarnings(view.send);
  }

  test("a group with no facilitator", async () => {
    const warnings = await warnsOnly((seeded) => {
      seeded[`courseGroups/${G.wed}`].facilitatorUids = [];
    });
    assert.deepEqual(warnings, ["Group Wed has no facilitator yet. You can still send."]);
  });

  test("somebody who can make only part of their group's session", async () => {
    const warnings = await warnsOnly((seeded) => {
      // Monday mornings and Wednesdays from 7pm: more than four hours marked, so read as marked, and one hour of the 6pm session.
      seeded["availability/quin"] = saved(week({ 1: [["09:00", "13:00"]], 3: [["19:00", "21:00"]] }), "jubilee");
    });
    assert.deepEqual(warnings, ["Quin Lake can only make 1 hour of their group’s session. You can still send."]);
  });

  test("a clash: none of the group's session is in their time", async () => {
    const warnings = await warnsOnly((seeded) => {
      seeded["availability/sian"] = saved(TUESDAY_MORNINGS, "jubilee");
    });
    assert.deepEqual(warnings, ["None of Group Wed’s session falls in Sian Ward’s time. You can still send."]);
  });

  test("somebody placed where they said they cannot get to", async () => {
    const warnings = await warnsOnly((seeded) => {
      seeded["availability/pip"] = saved(EVENINGS, "sutton-bonington");
    });
    assert.deepEqual(warnings, ["Pip Rowe said they can’t get to their group’s campus. You can still send."]);
  });

  test("nothing to warn about says nothing", async () => {
    assert.deepEqual(await warnsOnly(() => {}), []);
  });
});

// ---------------------------------------------------------------------------
// 4. Held back
// ---------------------------------------------------------------------------

describe("4. somebody held back is not waited for, not counted and not emailed; placed, the next press tells them", () => {
  test("held back: the count and the emails leave them out; placed later, the next press emails them and the facilitator told", async () => {
    await ready();
    const summary = await summaryOf("tess");
    assert.equal(summary.emails, 6, "four people and the facilitator's two groups");
    assert.equal(summary.headcount, 5, "five people: the facilitator of both groups once");
    assert.equal(summary.people, 4);
    const view = await viewOf();
    assert.equal(view.send.holding, 4, "everybody holding a place, less anybody held back");
    assert.deepEqual(view.send.heldBack.map((person) => person.name), ["Remy Fox"]);
    assert.equal((await pressOf("tess", summary.emails)).status, 200);
    assert.ok(!mailTo().includes("remy@example.com"));

    // Placed in Group Mon: the hold ends with the seat, and the next press tells Remy alone, and tells Claudia who has joined.
    world.mail.length = 0;
    const placed = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "remy", groupId: G.mon }] }, course: true });
    assert.equal(placed.status, 200, JSON.stringify(placed.body));
    assert.equal(world.db.read(settingsPath(INTAKE)).heldBack?.remy, undefined, "the hold ended with the seat");
    // Before the press's own count is read, the button names the one person not told yet, not the whole intake.
    assert.equal((await viewOf()).send.holding, 1);
    const again = await summaryOf("tess");
    assert.equal(again.people, 1);
    const pressed = await pressOf("tess", again.emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.deepEqual(mailTo(), ["claudia@example.com", "remy@example.com"]);
    assert.ok(world.db.read(`courseEnrolments/${SPRING}__remy`).allocatedEmailAt, "Remy is stamped told");
  });

  // CHANGED ON PURPOSE: "No group fits when they’re free." was decided by time and campus together; it is decided by
  // time alone, and a group that fits their time at a campus they cannot get to is said apart.
  test("whether nobody fits them when they are free, or every group that does is where they cannot get to, is said of somebody held back", async () => {
    const seeded = seed();
    seeded["availability/remy"] = saved(TUESDAY_MORNINGS, "jubilee");
    await ready(seeded);
    assert.deepEqual((await viewOf()).send.heldBack, [{ uid: "remy", name: "Remy Fox", noTimes: false, noGroupFits: true, noneTheyCanGetTo: false }]);
    // Free when both groups meet, and cannot get to their campus.
    const far = seed();
    far["availability/remy"] = saved(EVENINGS, "sutton-bonington");
    await ready(far);
    assert.deepEqual((await viewOf()).send.heldBack, [{ uid: "remy", name: "Remy Fox", noTimes: false, noGroupFits: false, noneTheyCanGetTo: true }]);
    reset(seed(), { now: () => new Date() });
    assert.equal((await hold("tess", "remy")).status, 200);
    assert.deepEqual((await viewOf()).send.heldBack, [{ uid: "remy", name: "Remy Fox", noTimes: false, noGroupFits: false, noneTheyCanGetTo: false }]);
    // No times on file: nothing is said of fitting, and the tree's words for no times are.
    const none = seed();
    delete none["availability/remy"];
    await ready(none);
    assert.deepEqual((await viewOf()).send.heldBack, [{ uid: "remy", name: "Remy Fox", noTimes: true, noGroupFits: false, noneTheyCanGetTo: false }]);
  });
});

// ---------------------------------------------------------------------------
// 5. Publish's own rules
// ---------------------------------------------------------------------------

describe("5. Publish's own rules hold on an intake's run", () => {
  test("the test of the wording in force comes first", async () => {
    reset(seed(), { now: () => new Date() });
    assert.equal((await hold("tess", "remy")).status, 200);
    const before = everything();
    const pressed = await pressOf("tess", 6);
    assert.equal(pressed.status, 409);
    assert.match(pressed.body.error, /^Nothing was published\. /);
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
  });

  // CHANGED ON PURPOSE: a stale page on an intake's run was refused in Publish's words and in emails, and the people
  // the button named were not checked. It is refused in Send groups' own words when either number has changed.
  test("the number on the button is a promise: its emails and its people, refused in Send groups' own words", async () => {
    await ready();
    const before = everything();
    const changed = "Nobody was emailed. Since this page loaded, what sending groups would send has changed. Reload the page and check again.";
    const summary = await summaryOf("tess");
    assert.deepEqual([summary.emails, summary.headcount], [6, 5]);
    for (const body of [{ emails: 5, headcount: 5 }, { emails: 6, headcount: 6 }, { emails: 5 }]) {
      const pressed = await call("tess", R.publish.POST, RUN_PARAMS, { body, course: true });
      assert.deepEqual([pressed.status, pressed.body.error], [409, changed], JSON.stringify(body));
    }
    assert.deepEqual(world.mail, []);
    assert.equal(everything(), before);
    // Both as the page read them: it goes.
    assert.equal((await call("tess", R.publish.POST, RUN_PARAMS, { body: { emails: 6, headcount: 5 }, course: true })).status, 200);
  });

  test("one moved after the first send is sent “You’ve moved”, and nobody else is emailed again", async () => {
    await ready();
    assert.equal((await pressOf("tess", (await summaryOf("tess")).emails)).status, 200);
    world.mail.length = 0;
    const moved = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.wed }] }, course: true });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const summary = await summaryOf("tess");
    assert.deepEqual(summary.moved?.map((each) => [each.to, each.from]), [["Group Wed", "Group Mon"]]);
    assert.equal((await pressOf("tess", summary.emails)).status, 200);
    assert.ok(subjectsTo("ola@example.com").some((subject) => /moved/i.test(subject)), JSON.stringify(subjectsTo("ola@example.com")));
    assert.ok(!mailTo().includes("pip@example.com") && !mailTo().includes("quin@example.com"));
  });

  test("no note is asked for on an intake: its people are not read off the combined form, so nobody is placed outside the times they gave", async () => {
    const seeded = seed();
    // Free on no evening at all: on a combined form this would wait for a note.
    seeded["availability/sian"] = saved(TUESDAY_MORNINGS, "jubilee");
    await ready(seeded);
    const summary = await summaryOf("tess");
    assert.equal(summary.notesNeeded, undefined);
    const pressed = await pressOf("tess", summary.emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.ok(mailTo().includes("sian@example.com"));
  });
});

describe("5b. no note is asked of an intake by construction, whatever the plan is handed", () => {
  test("handed a place on the form that is free for none of the groups, the plan of an intake's run asks no note; of a run no intake names, it does", async () => {
    await ready();
    const planLib = await loadTs(join("lib", "courses", "allocationPublish.ts"));
    const intakeLib = await loadTs(join("lib", "courses", "sendGroups", "intake.ts"));
    const courses = await loadTs(join("lib", "firestore", "courses.ts"));
    const applications = await loadTs(join("lib", "firestore", "courseApplications.ts"));
    const db = world.courseDb;
    const run = courses.normalizeCourseRun(SPRING, world.db.read(`courseRuns/${SPRING}`));
    const accepted = ["ola", "pip", "quin", "sian"].map((uid) => applications.normalizeCourseApplication(`${SPRING}__${uid}`, world.db.read(`courseApplications/${SPRING}__${uid}`)));
    const formPlaces = new Map([["sian", { holdsPlace: true, availability: "given", canMakeGroupIds: [] }]]);
    const intake = await intakeLib.readIntakeSend(db, made.sessionOf("tess"), SPRING);
    assert.ok(intake && intake !== "unreadable", "the intake's facts were read");
    const onTheIntake = await planLib.loadPublishPlan(db, run, { accepted, adminOnly: false, formPlaces, intake });
    assert.deepEqual([onTheIntake.notesNeeded, onTheIntake.outside], [[], []]);
    const elsewhere = await planLib.loadPublishPlan(db, run, { accepted, adminOnly: false, formPlaces, intake: null });
    assert.deepEqual(elsewhere.notesNeeded, ["Sian"], "the same facts ask a note on a run no intake names");
  });
});

// ---------------------------------------------------------------------------
// 6. The one choice of each person's email
// ---------------------------------------------------------------------------

describe("6. each person's email is chosen in one place, asked once for each of them", () => {
  test("the press asks the choice once for every person it tells, and for nobody else", async () => {
    await ready();
    const summary = await summaryOf("tess");
    globalThis.__sendGroupsChosen.length = 0;
    assert.equal((await pressOf("tess", summary.emails)).status, 200);
    assert.deepEqual([...globalThis.__sendGroupsChosen].sort(), ["ola", "pip", "quin", "sian"]);
  });

  // CHANGED ON PURPOSE: the choice has a third answer, the group email that takes an answer, for somebody on an
  // intake's run whose place came from an offer that named no group and who said yes to it, unless they facilitate
  // the group they sit in. Every way a place is reached is asked in tests/intake-group-email.test.mjs.
  test("the answers: the group's email, the incubator's first, and the group email that takes an answer on an intake alone", () => {
    const intake = { termId: TERM, intakeId: INTAKE };
    const offer = { via: "offer", namedGroup: false, saidYes: true };
    const ask = (over) => ({ uid: "ola", incubator: false, intake, place: null, facilitatesTheirGroup: false, ...over });
    assert.equal(chooseLib.groupEmailFor(ask({})), "placed-in-a-group");
    assert.equal(chooseLib.groupEmailFor(ask({ incubator: true, place: offer })), "placed-on-an-incubator");
    assert.equal(chooseLib.groupEmailFor(ask({ intake: null, place: offer })), "placed-in-a-group");
    assert.equal(chooseLib.groupEmailFor(ask({ place: offer })), "group-to-answer");
  });

  test("the plan writes the email the choice names, and nothing after the loop asks which it was", () => {
    const plan = readFileSync(join(SRC, "lib", "courses", "allocationPublish.ts"), "utf8");
    assert.equal(plan.match(/\bgroupEmailFor\(/g)?.length, 1, "asked in one place");
    // CHANGED ON PURPOSE: the choice is asked with how the place was reached and whether they facilitate their group.
    assert.match(
      plan,
      /const chosen = groupEmailFor\(\{\s*uid: row\.uid,\s*incubator,\s*intake: askedOf,\s*place: intake\?\.places\?\.get\(row\.uid\) \?\? null,\s*facilitatesTheirGroup: group\.facilitatorUids\.includes\(row\.uid\),\s*\}\);\n\s*const writer = writeChosen\(chosen, group, name, row\.uid\);/,
    );
    const route = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "allocation", "publish", "route.ts"), "utf8");
    assert.ok(!/\.chosen\b/.test(route), "the press does not ask which email it was");
    assert.match(route, /letter\.kind === "allocated" \? letter\.who\.fromName : fromName\[letter\.kind\]/);
  });
});

// ---------------------------------------------------------------------------
// 7. Every reader of a plan hands it the intake's facts
// ---------------------------------------------------------------------------

describe("7. every file that reads a plan hands it the intake's facts", () => {
  test("each reads them through readIntakeSend and hands them on as `intake`", () => {
    const readers = [...walkSource(SRC)]
      .filter((file) => /\bloadPublishPlan\s*\(/.test(readFileSync(file, "utf8")))
      .map(inSrc)
      .filter((file) => file !== "lib/courses/allocationPublish.ts")
      .sort();
    assert.ok(readers.length >= 5, readers.join(", "));
    for (const file of readers) {
      const code = readFileSync(join(SRC, file), "utf8");
      assert.match(code, /\breadIntakeSend\(db, actor, /, `${file} reads no intake facts`);
      const plan = /loadPublishPlan\(db, run, \{([^}]*)\}\)/.exec(code);
      assert.ok(plan, `${file} reads a plan some other way`);
      assert.match(plan[1], /\bintake\b/, `${file} hands its plan no intake facts`);
    }
  });
});

// ---------------------------------------------------------------------------
// 8. Removing an empty group
// ---------------------------------------------------------------------------

const removeRoute = await courseRoute("groups", "[groupId]", "remove");
const archiveRoute = await courseRoute("groups", "[groupId]", "archive");
const removeLib = await loadTs(join("lib", "courses", "sendGroups", "remove.ts"));
const EMPTY = { groupId: G.thu };
/** Thursdays 6pm at Jubilee, with a room: nobody holding a place is in it, and Claudia facilitates nothing there. */
const emptyGroup = (over = {}) => groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: [], capacity: null, ...over });
const withEmpty = (more = {}) => seed({ [`courseGroups/${G.thu}`]: emptyGroup(), ...more });
const askRemove = (who, o = {}) => call(who, removeRoute.GET, EMPTY, { course: true, ...o });
const remove = (who, o = {}) => call(who, removeRoute.DELETE, EMPTY, { course: true, ...o });

/**
 * One trace each: a record that names the group, by the field its own kind of
 * record names a group with. Every entry of `REMOVAL_CHECKS` has one here.
 */
const TRACES = {
  "a seat": () => ({ [`courseEnrolments/${SPRING}__remy`]: seat("remy", G.thu) }),
  "a register": () => ({ [`courseAttendance/${SPRING}__${G.thu}__w1__1`]: { runId: SPRING, groupId: G.thu, weekNumber: 1, occurrence: 1 } }),
  "somebody told": () => ({ [`courseNudges/facilitating__${SPRING}__${G.thu}__claudia`]: { kind: "group-facilitating", runId: SPRING, groupId: G.thu, uid: "claudia", state: "sent" } }),
  "a history row": () => ({ "courseAudit/row-1": { kind: "member-moved", runId: SPRING, groupId: G.thu, subjectUid: "ola", detail: "" } }),
  "its own week": () => ({ [`courseGroups/${G.thu}/weeks/w01`]: { weekNumber: 1 } }),
  "a request": () => ({ "courseRequests/req-1": { kind: "visit", status: "waiting", runId: SPRING, subjectUid: "ola", groupId: G.mon, change: { weekNumber: 1, hostGroupId: G.thu } } }),
  "a note": () => ({ "courseGroupNotes/n-1": { runId: SPRING, groupId: G.thu } }),
  "a shared note": () => ({ "courseGroupSharedNotes/n-1": { runId: SPRING, groupId: G.thu } }),
  "a session report": () => ({ "courseSessionReports/r-1": { runId: SPRING, groupId: G.thu } }),
  "a placement note": () => ({ "coursePlacementNotes/p-1": { runId: SPRING, groupId: G.thu, uid: "remy" } }),
  "an update": () => ({ "courseUpdates/u-1": { runId: SPRING, to: "group", groupId: G.thu } }),
  "an explainer": () => ({ "courseExplainers/e-1": { runId: SPRING, groupId: G.thu } }),
  "a team": () => ({ "courseTeams/t-1": { runId: SPRING, groupId: G.thu } }),
  "a team entry": () => ({ "courseTeamEntries/t-1": { runId: SPRING, groupId: G.thu } }),
  "a pitch": () => ({ "coursePitches/p-1": { runId: SPRING, groupId: G.thu } }),
  "a pair": () => ({ "coursePairs/p-1": { runId: SPRING, groupId: G.thu } }),
  "a facilitator ask": () => ({ "courseFacilitating/f-1": { runId: SPRING, groupId: G.thu, uid: "claudia" } }),
  "a rating": () => ({ "programmeRatings/r-1": { runId: SPRING, groupId: G.thu } }),
  "a reminder marker": () => ({ [`schedulerMarkers/unmarked__${G.thu}__s1`]: { groupId: G.thu } }),
  "an email": () => ({ "emailSends/e-1": { referenceId: G.thu, kind: "course-facilitator" } }),
  "a download": () => ({ "dataExports/d-1": { scope: { groupId: G.thu } } }),
  "a freed place": () => ({ "admissionApplications/a-1": { freedPlace: { groupId: G.thu } } }),
  "a reviewer's group": () => ({ [`courseApplications/${SPRING}__remy`]: { ...row("remy"), reviewerPreferredGroupId: G.thu } }),
  "a week review": () => ({ "courseWeekReviews/w-1": { runId: SPRING, groupIds: [G.thu] } }),
  "a task": () => ({ "tasks/t-1": { source: "register-follow-up", sourceRef: { cohortId: SPRING, groupId: G.thu } } }),
  // A place offered that names the group, not answered: the person's own result, and the decision that chose it.
  "an offer": () => ({ "intakeApplications/offer-1": { result: { outcome: "accept", group: { id: G.thu, name: "Thursday group" } } } }),
  "a decision": () => ({ "intakeDecisions/decision-1": { outcome: "accept", groupId: G.thu } }),
};

describe("8. removing an empty group: deleted only when nothing names it, by an admin; otherwise archived; nobody emailed", () => {
  test("an admin: asked first, then the group's own document is deleted and nothing else is touched", async () => {
    reset(withEmpty(), { now: () => new Date() });
    const asked = await askRemove("zach");
    assert.deepEqual([asked.status, asked.body], [200, { deletes: true }]);
    const before = JSON.parse(everything()).filter(([path]) => path !== `courseGroups/${G.thu}`);
    const removed = await remove("zach");
    assert.deepEqual([removed.status, removed.body], [200, { ok: true, deleted: true }]);
    assert.equal(world.db.read(`courseGroups/${G.thu}`), undefined, "the group is gone");
    assert.deepEqual(JSON.parse(everything()), before, "nothing else changed");
    assert.deepEqual(world.mail, [], "nobody is emailed");
    // And the board no longer has an empty group to stop the press.
    assert.deepEqual((await viewOf()).send.empty, []);
  });

  test("a history row about the group's own settings, or who facilitates it, does not keep it", async () => {
    reset(withEmpty({ "courseAudit/row-1": { kind: "group-renamed", runId: SPRING, groupId: G.thu }, "courseAudit/row-2": { kind: "facilitator-appointed", runId: SPRING, groupId: G.thu, subjectUid: "claudia" } }), { now: () => new Date() });
    assert.deepEqual((await askRemove("zach")).body, { deletes: true });
    assert.equal((await remove("zach")).status, 200);
  });

  test("every check has a trace here, and every trace a check", () => {
    assert.deepEqual(Object.keys(TRACES).sort(), removeLib.REMOVAL_CHECKS.map((check) => check.trace).sort());
  });

  for (const [trace, records] of Object.entries(TRACES)) {
    test(`${trace} names it: kept, not deleted, nothing written; the admin is offered the archive instead`, async () => {
      reset(withEmpty(records()), { now: () => new Date() });
      assert.deepEqual((await askRemove("zach")).body, { deletes: false });
      const before = everything();
      const removed = await remove("zach");
      assert.equal(removed.status, 409, JSON.stringify(removed.body));
      assert.equal(removed.body.error, "Group Thu can’t go for good: it has changed since you looked. Reload the board to see where it stands.");
      assert.equal(everything(), before);
      assert.deepEqual(world.mail, []);
    });
  }

  test("a seat once in it (a week's group, a visit, the group a person was told about, a place that left) keeps it", async () => {
    for (const once of [
      { ...seat("ola", G.mon), groupsByWeek: [{ groupId: G.thu, fromWeek: 1 }, { groupId: G.mon, fromWeek: 2 }] },
      { ...seat("ola", G.mon), visits: [{ weekNumber: 1, groupId: G.thu, arrangedByUid: "tess", arrangedAt: null }] },
      { ...seat("ola", G.mon), toldGroupId: G.thu, allocatedEmailAt: new Date("2027-01-10T10:00:00Z") },
      { ...seat("ola", G.thu), status: "removed" },
    ]) {
      reset(withEmpty({ [`courseEnrolments/${SPRING}__ola`]: once }), { now: () => new Date() });
      assert.deepEqual((await askRemove("zach")).body, { deletes: false }, JSON.stringify(once));
      assert.equal((await remove("zach")).status, 409);
      assert.ok(world.db.read(`courseGroups/${G.thu}`), "kept");
    }
  });

  test("a request is read through its kind: a visit or a move to it keeps it, one of no known kind keeps it, one about other groups does not", async () => {
    const request = (over) => ({ "courseRequests/req-1": { status: "waiting", runId: SPRING, subjectUid: "ola", groupId: G.mon, ...over } });
    for (const [label, records, deletes] of [
      ["a move to it", request({ kind: "move", change: { toGroupId: G.thu } }), false],
      ["a visit to it", request({ kind: "visit", change: { weekNumber: 2, hostGroupId: G.thu } }), false],
      ["a request of no kind a run holds", request({ kind: "something-else" }), false],
      ["a visit to another group", request({ kind: "visit", change: { weekNumber: 2, hostGroupId: G.wed } }), true],
      ["a move to another group", request({ kind: "move", change: { toGroupId: G.wed } }), true],
    ]) {
      reset(withEmpty(records), { now: () => new Date() });
      assert.deepEqual((await askRemove("zach")).body, { deletes }, label);
    }
  });

  test("an archived group, and one that is not there, are never deleted", async () => {
    reset(withEmpty({ [`courseGroups/${G.thu}`]: emptyGroup({ archived: true }) }), { now: () => new Date() });
    assert.equal((await remove("zach")).status, 409);
    assert.ok(world.db.read(`courseGroups/${G.thu}`));
    reset(seed(), { now: () => new Date() });
    assert.equal((await remove("zach")).status, 404);
  });

  test("the intake's lead is always offered the archive, and the archive route closes and keeps it", async () => {
    reset(withEmpty(), { now: () => new Date() });
    assert.deepEqual((await askRemove("tess")).body, { deletes: false });
    const before = everything();
    assert.equal((await remove("tess")).status, 403);
    assert.equal(everything(), before);
    const archived = await call("tess", archiveRoute.PATCH, EMPTY, { body: { archived: true }, course: true });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    assert.equal(world.db.read(`courseGroups/${G.thu}`).archived, true, "closed and kept");
    assert.deepEqual(world.mail, []);
  });

  for (const [who, label, status] of [
    ["nadia", "the lead of the term's other intake", 403],
    ["yusuf", "the run's track lead", 403],
    ["lloyd", "a reviewer", 403],
    ["claudia", "a facilitator", 403],
    ["ola", "a member", 403],
    ["nobody", "a member on nothing", 403],
    [null, "somebody signed out", 401],
  ]) {
    test(`${label}: refused, asking and removing, and nothing is written`, async () => {
      reset(withEmpty(), { now: () => new Date() });
      const before = everything();
      assert.equal((await askRemove(who)).status, status);
      assert.equal((await remove(who)).status, status);
      assert.equal(everything(), before);
      assert.deepEqual(world.mail, []);
    });
  }

  test("a view-as session is refused first, and nothing is written", async () => {
    reset(withEmpty(), { now: () => new Date() });
    const before = everything();
    assert.equal((await remove("zach", { viewAs: true })).status, 403);
    assert.equal(everything(), before);
  });

  test("a group of a run no intake names is not removed here", async () => {
    reset(seed({ "courseGroups/autumn-empty__grp00079": groupDoc({ runId: RUN.agi, name: "Group Spare", facilitatorUids: [] }) }), { now: () => new Date() });
    const before = everything();
    const removed = await call("zach", removeRoute.DELETE, { groupId: "autumn-empty__grp00079" }, { course: true });
    assert.equal(removed.status, 404);
    assert.equal(everything(), before);
  });

  test("the words: the button, the question, and the archive's own words for every other group", () => {
    assert.equal(sendWords.removeGroupWords("Group Thu"), "Remove Group Thu");
    assert.equal(`${sendWords.removeQuestionTitle("Group Thu")} ${sendWords.REMOVE_QUESTION_BODY} Nobody is emailed.`, "Remove Group Thu? Nobody is in it and it has never met, so it goes for good. Nobody is emailed.");
    const board = readFileSync(join(SRC, "features", "applications", "groups", "RemoveGroup.tsx"), "utf8");
    assert.match(board, /<ArchivePanel groupId=\{groupId\} groupName=\{groupName\} links=\{links\}/, "the archive's own panel and words");
    assert.match(board, /if \(!admin\) return setAsking\("archive"\);/, "the lead always archives");
  });
});

// ---------------------------------------------------------------------------
// 9. The one delete of a group outside the run's destroy
// ---------------------------------------------------------------------------

/** The groups collection's name. */
const GROUPS = "courseGroups";
/** A call that deletes, by the name it is called by: `.delete()`, `deleteDoc`, `deleteField`, `recursiveDelete`, `drainQuery`, and any helper named for deleting, draining, purging, destroying or wiping. */
const DELETE_CALL = /delete|drain|purge|destroy|wipe/i;
/** An import of something that is not a module of code: a stylesheet, data, an image. */
const ASSET = /\.(css|json|svg|png|jpe?g|webp|ico|txt|md)$/;

/** A string, or a template's fixed parts, that names the collection or a path into it. */
const namesGroupsIn = (node) =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
    ? node.text.includes(GROUPS)
    : ts.isTemplateExpression(node)
      ? [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].some((text) => text.includes(GROUPS))
      : false;

/** A file's imports of code: each local name, the name it was exported as (or a whole module's), and the file it came from (null when it cannot be read). */
function importsIn(source, file) {
  const out = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause || statement.importClause.isTypeOnly) continue;
    const specifier = statement.moduleSpecifier.text;
    if (!(specifier.startsWith("@/") || specifier.startsWith("."))) continue;
    if (ASSET.test(specifier)) continue;
    const from = file ? resolveImport(file, specifier, SRC) ?? (/\.m?js$/.test(specifier) && existsSync(join(file, "..", specifier)) ? "plain-js" : null) : null;
    const bindings = statement.importClause.namedBindings;
    if (statement.importClause.name) out.push({ local: statement.importClause.name.text, name: "default", from, specifier });
    if (bindings && ts.isNamespaceImport(bindings)) out.push({ local: bindings.name.text, name: "*", from, specifier });
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) if (!element.isTypeOnly) out.push({ local: element.name.text, name: (element.propertyName ?? element.name).text, from, specifier });
    }
  }
  return out;
}

/**
 * THE NAMES THAT CARRY THE COLLECTION, file by file: a top-level constant
 * whose value names it (a string, a path, an object of names) or names
 * another such name, and a function whose RETURNED expression does (a helper
 * that makes a group's reference or query, as `groupRef` does). Read to a
 * fixed point across `src`, so a carrier of a carrier carries it too.
 */
function carriersOf(parsed, importsBy) {
  const carriers = new Map([...parsed.keys()].map((file) => [file, new Set()]));
  const carries = (entry) => entry.from && carriers.get(entry.from) && (entry.name === "*" ? carriers.get(entry.from).size > 0 : carriers.get(entry.from).has(entry.name));
  let changed = true;
  while (changed) {
    changed = false;
    for (const [file, source] of parsed) {
      const imported = new Set(importsBy.get(file).filter(carries).map((entry) => entry.local));
      const local = new Set();
      const declarations = [];
      for (const statement of source.statements) {
        const exported = (statement.modifiers ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
        if (ts.isVariableStatement(statement)) {
          for (const declaration of statement.declarationList.declarations) if (ts.isIdentifier(declaration.name)) declarations.push({ name: declaration.name.text, node: declaration, exported });
        } else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) {
          declarations.push({ name: statement.name.text, node: statement, exported });
        }
      }
      const mentions = (root) => {
        let hit = false;
        const visit = (node) => {
          if (hit) return;
          if (namesGroupsIn(node) || (ts.isIdentifier(node) && (local.has(node.text) || imported.has(node.text)))) hit = true;
          else if (!(ts.isFunctionLike(node) && node !== root)) ts.forEachChild(node, visit);
        };
        visit(root);
        return hit;
      };
      const returned = (fn) => {
        const out = fn.body && !ts.isBlock(fn.body) ? [fn.body] : [];
        const visit = (node) => {
          if (ts.isFunctionLike(node) && node !== fn) return;
          if (ts.isReturnStatement(node) && node.expression) out.push(node.expression);
          ts.forEachChild(node, visit);
        };
        if (fn.body) visit(fn.body);
        return out;
      };
      let more = true;
      while (more) {
        more = false;
        for (const declaration of declarations) {
          if (local.has(declaration.name)) continue;
          const value = ts.isVariableDeclaration(declaration.node) ? declaration.node.initializer : null;
          const fn = value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) ? value : ts.isFunctionDeclaration(declaration.node) ? declaration.node : null;
          if (fn ? returned(fn).some(mentions) : value ? mentions(value) : false) {
            local.add(declaration.name);
            more = true;
          }
        }
      }
      for (const declaration of declarations) {
        if (declaration.exported && local.has(declaration.name) && !carriers.get(file).has(declaration.name)) {
          carriers.get(file).add(declaration.name);
          changed = true;
        }
      }
    }
  }
  return carriers;
}

/**
 * What one file holds, for the rule below: whether it names the groups
 * collection (a string or template naming it or a path into it, or an
 * import of a name that carries it, or of a whole module that exports one),
 * each delete call in it by line and name, and what it cannot read (an
 * import inside `src` that resolves to no file).
 */
function deleteFactsOf(source, imports, carriers) {
  const carried = imports.filter((entry) => entry.from && carriers.get(entry.from) && (entry.name === "*" ? carriers.get(entry.from).size > 0 : carriers.get(entry.from).has(entry.name)));
  let names = carried.length > 0;
  const deletes = [];
  const visit = (node) => {
    if (namesGroupsIn(node)) names = true;
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const called = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
      if (DELETE_CALL.test(called)) deletes.push(`line ${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${called}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { names, deletes, carried: carried.map((entry) => entry.local), unreadable: imports.filter((entry) => entry.from === null).map((entry) => entry.specifier) };
}

const parseSource = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const SOURCES = new Map([...walkSource(SRC)].map((file) => [file, parseSource(file, readFileSync(file, "utf8"))]));
const IMPORTS = new Map([...SOURCES].map(([file, source]) => [file, importsIn(source, file)]));
const CARRIERS = carriersOf(SOURCES, IMPORTS);

/** One file's facts as the rule reads them, for a source the self-test writes: `known` is the carriers of the modules it imports, by specifier. */
function factsOfText(text, known = {}) {
  const source = parseSource("scan.ts", text);
  const imports = importsIn(source, null).map((entry) => ({ ...entry, from: entry.specifier in known ? entry.specifier : null }));
  const carriers = new Map(Object.entries(known).map(([specifier, names]) => [specifier, new Set(names)]));
  const facts = deleteFactsOf(source, imports, carriers);
  return { ...facts, flagged: facts.names && facts.deletes.length > 0 };
}

/**
 * EVERY FILE IN `src` THAT NAMES THE GROUPS COLLECTION AND HOLDS ANY DELETE
 * CALL AT ALL, each with why none of its deletes is of a group's document,
 * or (`deletesAGroup`) that it is one of the two that delete one. Strict on
 * purpose: a file is listed for what it holds, not for what a reading of
 * its deletes concludes, so a delete of a group cannot hide behind a helper,
 * a conditional, an array, a callback or a name assembled from parts of the
 * file. What this cannot see: a file that names the collection nowhere and
 * deletes a group reference it is handed from another file; a helper in
 * another file whose name says nothing of deleting, handed such a reference;
 * and the name built at run time from pieces that do not spell it. Nor, of
 * the carriers `carriersOf` follows across files: a helper that builds the
 * reference in a variable and returns the variable (only a returned
 * expression that names the collection itself, or a carrier, is followed); a
 * name taken through a re-export (`export { groupRef } from …` or
 * `export * from …`), since only a module's own declarations are read as its
 * exports; a helper that returns a query's documents rather than the query;
 * a dynamic `import()`; and a delete called by a computed name
 * (`ref["delete"]()`), which the delete scan does not read as a call by name.
 */
const NAMES_GROUPS_AND_DELETES = {
  "lib/firestore/courseDeletion.ts": { deletesAGroup: true, why: "The run's destroy: every group of the run goes with it (`drainQuery` of the collection by run), an admin's typed confirmation first." },
  "lib/courses/sendGroups/remove.ts": { deletesAGroup: true, why: "Removing an empty group nobody is in, that has never met and that nothing names now: its own document alone, in one transaction." },
  "app/api/courses/groups/[groupId]/remove/route.ts": { why: "The route of removing an empty group: it calls the removal's `deleteEmptyGroup`, listed above, and deletes nothing itself." },
  "lib/firestore/accountDeletion.ts": { why: "Deleting an account deletes that person's own records across many collections; a group is only read and updated there (its facilitator list), never deleted." },
  "lib/courses/allocationPublish.ts": { why: "Publish deletes a facilitator's marker whose send failed and the markers of a move once told, all in the nudges collection; it reads groups and never deletes one." },
  "lib/courses/moveFromWeek.ts": { why: "A move from a week deletes the joined and left markers of the move (the nudges collection) and takes a field off the seat; groups are read, never deleted." },
  "lib/courses/leaveRun.ts": { why: "Leaving a run deletes the person's own mirrored tasks (the tasks collection, recursively); a group is read for its facilitators, never deleted." },
  "lib/courses/registerCorrection/chase.ts": { why: "A register's correction deletes its chase markers (the scheduler markers collection); the group is read, never deleted." },
  "lib/courses/certificates/send.ts": { why: "Sending certificates deletes its own send lock when it gives the run back (the nudges collection); groups are read, never deleted." },
  "lib/courses/feedback/send.ts": { why: "Sending the feedback survey deletes its own send lock when it gives the run back; groups are read, never deleted." },
  "lib/surveys/checkIns/facilitatorReminder.ts": { why: "A facilitator's check-in reminder deletes its own claim marker when the send fails (the nudges collection); the group is read, never deleted." },
  "lib/surveys/namesOff.ts": { why: "Taking names off a survey deletes the survey's people rows; groups are read for who facilitates them, never deleted." },
  "lib/memberNotes/programme.ts": { why: "A note about a member on a programme deletes that note (the member notes collection); groups are read to decide who may, never deleted." },
  "lib/memberNotes/store.ts": { why: "The member notes store deletes a note and takes a field off one; groups are read to decide who may, never deleted." },
  "app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts": { why: "Clearing a fill-in box deletes the person's own exercise response; the group is read to decide who may, never deleted." },
  "app/api/courses/runs/[runId]/reflections/[promptId]/route.ts": { why: "Clearing a reflection deletes the person's own exercise response; the group is read to decide who may, never deleted." },
  "app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts": { why: "Clearing a written answer deletes the person's own exercise response and takes fields off one; the group is read, never deleted." },
  "app/api/courses/runs/[runId]/material-notes/route.ts": { why: "Clearing a note on a course's material deletes the person's own note; the group is read to decide who may, never deleted." },
  "app/api/courses/runs/[runId]/normalise-weeks/route.ts": { why: "Putting a run's weeks in order deletes a week document of the run's own weeks that moved; no group is deleted." },
  "features/courses/RunEditor.tsx": { why: "The run editor deletes a run template (`deleteTemplate`) and sets what a delete dialog is about; it reads groups and never deletes one." },
  "features/courses/courseMutations.ts": { why: "The course editors' writes take a field off a document (`deleteField`); no group's document is deleted." },
  "features/applications/groups/GroupFacilitators.tsx": { why: "Takes a person out of a set in memory (`Set.delete`); no document is deleted." },
  "lib/applications/intakes/placing/slotLoad.ts": { why: "Takes a token out of a set in memory (`Set.delete`); no document is deleted." },
  "lib/applications/intakes/decide/groupRemind.ts": { why: "A group answer's reminder gives its claim back by taking one field off its own record (`FieldValue.delete`); it reads a group and deletes no document." },
  // CHANGED ON PURPOSE: remind.ts and resend.ts no longer read a group themselves; the chase's read of the group an
  // offer names (`chaseGroupNow`) lives in decide/offerGroup.ts, which holds no delete, so neither file is listed.
  "app/api/courses/groups/[groupId]/attendance/route.ts": { why: "Saving a register takes fields off a register and people out of sets in memory; no document is deleted." },
  "app/api/courses/groups/[groupId]/attendance/line/route.ts": { why: "Saving one line of an intake's register takes fields off the register (a mark, where they were, how late, its stamp, a note); it reads a group for where somebody is going that week, and deletes no document." },
  "app/api/courses/runs/[runId]/allocate/route.ts": { why: "Placing takes fields off a seat and people out of a set in memory; no document is deleted." },
  "lib/courses/registerCorrection/line.ts": { why: "Correcting a register line takes a field off the register and a person out of a set in memory; no document is deleted." },
  "app/api/courses/exercise-responses/[responseId]/review/route.ts": { why: "Reviewing an exercise response takes the reviewer's comment field off it; no document is deleted." },
  "app/api/courses/groups/[groupId]/attendance/cover/route.ts": { why: "Cover for a session takes a field off its register; no document is deleted." },
  "app/api/courses/groups/[groupId]/facilitators/route.ts": { why: "Staffing a group takes a hold off the intake's settings (a field); no document is deleted." },
  "app/api/courses/groups/[groupId]/session/change/route.ts": { why: "A week's session change takes fields off the group (its week's mode and room); the group's document stays." },
  "app/api/courses/groups/[groupId]/session/route.ts": { why: "Saving a group's session takes a field off the group; the group's document stays." },
  "app/api/courses/runs/[runId]/applications/[uid]/notes/route.ts": { why: "A reviewer's notes on a row take the notes field off it; no document is deleted." },
  "app/api/courses/runs/[runId]/enrol/route.ts": { why: "Enrolling takes the told fields off a seat; no document is deleted." },
  "app/api/courses/runs/[runId]/enrolments/[uid]/reinstate/route.ts": { why: "Putting somebody back takes the told fields off their seat; no document is deleted." },
  "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": { why: "Taking somebody off takes the told fields off their seat; no document is deleted." },
  "app/api/courses/runs/[runId]/weeks/[weekId]/mode/route.ts": { why: "A week's mode takes that week's field off the run or a group; no document is deleted." },
  "lib/courses/cantMakeIt/seat.ts": { why: "A missed week takes a person's record field off the seat; no document is deleted." },
  "lib/courses/excused/tidy.ts": { why: "Tidying an excused week takes its reason field off; no document is deleted." },
  "lib/courses/joiningOnline/gone.ts": { why: "Joining online takes the person's field off the week's record; no document is deleted." },
  "lib/courses/joiningOnline/seat.ts": { why: "Joining online takes the person's fields off the week's record; no document is deleted." },
  "lib/courses/meetingLink/save.ts": { why: "Saving a meeting link takes the link's fields off a group; the group's document stays." },
  "lib/courses/registerCorrection/column.ts": { why: "Correcting a register takes the kept excusal field off it; no document is deleted." },
  "lib/courses/sessionChange/didNotHappen.ts": { why: "A session that did not happen takes people's records off its register (fields); no document is deleted." },
  "lib/courses/sessionChange/roomWrite.ts": { why: "A week's room takes that week's override field off a group; the group's document stays." },
  "lib/courses/visit/hostOff.ts": { why: "A visit taken off its host takes a field off a seat; no document is deleted." },
  "lib/courses/visit/save.ts": { why: "Saving a visit takes the visits field off a seat when none are left; no document is deleted." },
};

describe("9. a group's document is deleted in two places and no third", () => {
  const read = [...SOURCES].map(([file, source]) => [inSrc(file), deleteFactsOf(source, IMPORTS.get(file), CARRIERS)]);

  test("every file that names the groups collection and holds a delete call is listed, with its reason, and every listed file still does", () => {
    const holding = read.filter(([, facts]) => facts.names && facts.deletes.length > 0).map(([file]) => file).sort();
    assert.deepEqual(holding, Object.keys(NAMES_GROUPS_AND_DELETES).sort(), "a file names the groups collection and deletes something: say why none of its deletes is of a group, or move the delete");
    for (const [file, entry] of Object.entries(NAMES_GROUPS_AND_DELETES)) assert.ok(entry.why.length > 40, file);
    assert.deepEqual(
      Object.entries(NAMES_GROUPS_AND_DELETES).filter(([, entry]) => entry.deletesAGroup).map(([file]) => file).sort(),
      ["lib/courses/sendGroups/remove.ts", "lib/firestore/courseDeletion.ts"],
      "only the destroy and the removal delete a group",
    );
  });

  test("it reads every file: no import inside src that resolves to nothing, and the helper the tree makes a group's reference with carries the name", () => {
    assert.deepEqual(read.flatMap(([file, facts]) => facts.unreadable.map((specifier) => `${file}: ${specifier}`)), []);
    assert.ok(CARRIERS.get(join(SRC, "lib", "applications", "freedPlaces", "groups.ts"))?.has("groupRef"), "groupRef makes a group's reference");
  });

  test("the rule flags every shape of a delete of a group, and nothing that does not both name the collection and delete", () => {
    const flagged = [
      'await db.collection("courseGroups").doc(id).delete();',
      'tx.delete(db.collection("courseGroups").doc(id));',
      'await drainQuery(db, "courseGroups", byRun, budget);',
      'await db.recursiveDelete(db.collection("courseGroups").doc(id));',
      'const snap = await db.collection("courseGroups").where("runId", "==", runId).get();\nfor (const doc of snap.docs) batch.delete(doc.ref);',
      "await db.doc(`courseGroups/${id}`).delete();",
      'const groups = db.collection("courseGroups");\nawait groups.doc(id).delete();',
      'const COURSE_GROUPS = "courseGroups";\nawait db.collection(COURSE_GROUPS).doc(id).delete();',
      // The shapes a reading of each delete's receiver missed: the tree's own helper, a conditional, a reference assigned
      // after its declaration, an array, a reference handed to a function of the file, an object of names, a whole
      // module's import, a callback of a promise.
      'import { groupRef } from "@/lib/applications/freedPlaces/groups";\nawait groupRef(db, id).delete();',
      'import { groupRef } from "@/lib/applications/freedPlaces/groups";\ntx.delete(groupRef(db, id));',
      'const ref = ok ? db.collection("courseGroups").doc(id) : null;\nif (ref) await ref.delete();',
      'let ref;\nref = db.collection("courseGroups").doc(id);\nawait ref.delete();',
      'for (const r of [db.collection("courseGroups").doc(a), db.collection("courseGroups").doc(b)]) batch.delete(r);',
      'async function gone(r) { await r.delete(); }\nawait gone(db.collection("courseGroups").doc(id));',
      'const NAMES = { groups: "courseGroups" };\nawait db.collection(NAMES.groups).doc(id).delete();',
      'import * as N from "./names";\nawait db.collection(N.GROUPS_NAME).doc(id).delete();',
      'db.collection("courseGroups").where("runId", "==", runId).get().then((snap) => snap.docs.forEach((each) => each.ref.delete()));',
      'await deleteDoc(doc(db, "courseGroups", id));',
    ];
    const known = { "@/lib/applications/freedPlaces/groups": ["groupRef"], "./names": ["GROUPS_NAME"] };
    for (const shape of flagged) assert.ok(factsOfText(shape, known).flagged, shape);
    for (const quiet of [
      'const snap = await db.collection("courseGroups").doc(id).get();',
      '// db.collection("courseGroups").doc(id).delete();\nawait db.collection("courseNudges").doc(id).delete();',
      'await db.collection("courseNudges").doc(id).delete();',
      'import type { Names } from "./names";\nawait db.collection("courseNudges").doc(id).delete();',
    ]) {
      assert.equal(factsOfText(quiet, known).flagged, false, quiet);
    }
    // A module the rule cannot resolve is said, never passed over.
    assert.deepEqual(factsOfText('import { x } from "@/no/such/module";\nx();').unreadable, ["@/no/such/module"]);
  });

  test("the removal deletes the group's own document and nothing else", () => {
    const code = readFileSync(join(SRC, "lib", "courses", "sendGroups", "remove.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ");
    assert.deepEqual([...code.matchAll(/\.delete\(/g)].length, 1, "one delete");
    assert.match(code, /tx\.delete\(db\.collection\("courseGroups"\)\.doc\(group\.id\)\);/);
    assert.ok(!/recursiveDelete|drainQuery|destroyRun|courseDeletion/.test(code), "not the destroy's functions, not recursive");
  });

  test("every kind of record the run's destroy counts is checked, or said to name no group, and nothing else is listed", () => {
    const deletion = readFileSync(join(SRC, "lib", "firestore", "courseDeletion.ts"), "utf8");
    const body = /export async function countRunDestroyTargets\([\s\S]*?\n\}\n/.exec(deletion)?.[0] ?? "";
    assert.ok(body.length > 1000, "the manifest's counter was found");
    // Each collection the counter reads, by literal or by its constant's value.
    const constants = new Map();
    for (const file of walkSource(SRC)) {
      for (const [, name, value] of readFileSync(file, "utf8").matchAll(/export const ([A-Z_]+_COLLECTION) = "([^"]+)"/g)) constants.set(name, value);
    }
    const counted = new Set();
    for (const [, arg] of body.matchAll(/\.collection\(\s*([A-Z_]+|"[^"]+")\s*\)/g)) {
      counted.add(arg.startsWith('"') ? arg.slice(1, -1) : constants.get(arg));
    }
    // And every collection constant it names otherwise (a list it counts each of, in turn).
    for (const [name] of body.matchAll(/\b[A-Z_]+_COLLECTION\b/g)) counted.add(constants.get(name));
    // The run's weeks are a subcollection of the run.
    if (/collection\("courseRuns"\)\.doc\(runId\)\.collection\("weeks"\)/.test(body)) {
      counted.delete("courseRuns");
      counted.delete("weeks");
      counted.add("courseRuns/weeks");
    }
    for (const helper of ["runGroupIds", "countCertificates", "countWeekRecords"]) assert.ok(body.includes(helper), helper);
    counted.add("courseGroups");
    counted.add(constants.get("CERTIFICATES_COLLECTION"));
    assert.ok(![...counted].includes(undefined), [...counted].join(", "));
    const checked = new Set(removeLib.REMOVAL_CHECKS.map((check) => check.collection));
    const said = new Set(Object.keys(removeLib.NOT_KEYED_BY_A_GROUP));
    const unclassified = [...counted].filter((name) => !checked.has(name) && !said.has(name)).sort();
    assert.deepEqual(unclassified, [], "a kind of record the destroy counts that removing a group neither checks nor says names no group");
    // Both ways: nothing said to name no group is also checked, and each check beyond the manifest says why.
    assert.deepEqual([...said].filter((name) => checked.has(name)), []);
    assert.deepEqual([...said].filter((name) => !counted.has(name)).sort(), [], "a reason for a kind of record the destroy does not count");
    const beyond = [...checked].filter((name) => !counted.has(name)).sort();
    assert.deepEqual(
      beyond,
      ["courseGroups/weeks", "courseNudges", "intakeApplications", "intakeDecisions"],
      "checked beyond the manifest: the group's own weeks, the course emails' markers, and a place offered that names the group (the person's result, the decision)",
    );
    for (const why of Object.values(removeLib.NOT_KEYED_BY_A_GROUP)) assert.ok(why.length > 30, why);
  });
});

// ---------------------------------------------------------------------------
// 10. The foot's button and the dialog, drawn
// ---------------------------------------------------------------------------

const TABS = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)");
const { default: GroupsPage } = await loadTs(join(TABS, "groups", "page.tsx"));
const sendGroups = await loadTs(join("features", "applications", "groups", "SendGroups.tsx"));
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();
const draw = async (who) => {
  world.user = made.sessionOf(who);
  const html = renderToStaticMarkup(await GroupsPage({ params: Promise.resolve(PARAMS), searchParams: Promise.resolve({}) }));
  return { html, text: text(html) };
};

describe("10. the foot's button and the dialog", () => {
  test("drawn: the foot names everybody holding a place while something stops it, and an empty group offers its removal", async () => {
    reset(withEmpty(), { now: () => new Date() });
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(who);
      assert.ok(drawn.text.includes("Send groups to 5 people"), drawn.text.slice(-600));
      assert.ok(drawn.text.includes("To send groups, place or hold back the 1 and fill or remove Group Thu."), drawn.text.slice(-600));
      assert.ok(drawn.text.includes("Remove Group Thu"), "the empty group's own way out");
      assert.equal(drawn.text.split("Remove Group").length - 1, 1, "only the empty group offers it");
    }
  });

  // CHANGED ON PURPOSE: the button counted emails (6 for five people, the facilitator of both groups twice) once the
  // summary was read, and everybody holding a place while anything stopped the press. It counts people, each once:
  // everybody holding a place until the summary is read, then the press's own people, whether or not anything stops it.
  test("the button's number: everybody holding a place and not held back until the summary is read; then the people the press emails, each once", async () => {
    await ready();
    const view = await viewOf();
    const summary = await summaryOf("tess");
    assert.deepEqual([summary.emails, summary.headcount], [6, 5]);
    assert.deepEqual(sendGroups.sendButtonOf(view.send, summary, false), { n: 5, pressable: true, lines: [], warn: false });
    assert.deepEqual(sendGroups.sendButtonOf(view.send, null, false), { n: 4, pressable: false, lines: [], warn: false }, "not read yet");
    assert.equal(sendGroups.sendButtonOf(view.send, "failed", false).pressable, false);
    assert.deepEqual(sendGroups.sendButtonOf(view.send, { ...summary, emails: 0, headcount: 0 }, false).lines, [sendWords.NOBODY_TO_EMAIL]);
    // Nobody to email, but somebody owed one has no address: never "everybody has had theirs".
    assert.deepEqual(sendGroups.sendButtonOf(view.send, { ...summary, emails: 0, headcount: 0, noAddress: ["Remy Fox"] }, false).lines, [
      "Remy Fox has no email address on file, so is not emailed.",
    ]);
    // A summary that says nothing about who is on the run: the button cannot be pressed, and says why, to the intake's
    // lead in Send groups' own words (CHANGED ON PURPOSE: Publish's named a programme's lead, who is this reader).
    assert.deepEqual(sendGroups.sendButtonOf(view.send, { ...summary, adminOnly: true }, false), {
      n: 4,
      pressable: false,
      lines: ["Only an admin can send these groups: this course holds people you can’t see here."],
      warn: true,
    });
    assert.deepEqual(sendGroups.sendButtonOf(view.send, { ...summary, adminOnly: true }, true).lines, [
      "This run’s people came from the application form, so only an admin or its programme’s lead sees who they are.",
    ]);
    // CHANGED ON PURPOSE: the foot drew a refusal in an admin's Publish words for whoever looked. It draws it in the
    // words of whoever presses here, each ending "then send groups again."; the lead asks an admin for an admin's fix.
    const sentence = "Group Mon has no day or time. Set its day and time, then publish again.";
    for (const admin of [true, false]) {
      const refused = sendGroups.sendButtonOf(view.send, { ...summary, refusals: [sentence] }, admin);
      assert.deepEqual([refused.pressable, refused.warn, refused.lines], [false, true, ["Group Mon has no day or time. Set its day and time, then send groups again."]]);
    }
    const designs = "The “Your group” email uses {shoeSize}, which this email cannot fill. Correct its wording in Email designs, then publish again.";
    assert.deepEqual(sendGroups.sendButtonOf(view.send, { ...summary, refusals: [designs] }, false).lines, [
      "The “Your group” email uses {shoeSize}, which this email cannot fill. Ask an admin to change the email’s wording, then send groups again.",
    ]);
    assert.deepEqual(sendGroups.sendButtonOf(view.send, { ...summary, refusals: [designs] }, true).lines, [
      "The “Your group” email uses {shoeSize}, which this email cannot fill. Correct its wording in Email designs, then send groups again.",
    ]);
    // Something stops it: the number is still the summary's people, and the button cannot be pressed.
    assert.equal((await hold("tess", "remy", false)).status, 200);
    const stopped = await viewOf();
    assert.equal(stopped.send.holding, 5);
    assert.deepEqual(sendGroups.sendButtonOf(stopped.send, { ...summary, headcount: 3 }, false), { n: 3, pressable: false, lines: [], warn: false });
    assert.deepEqual(sendGroups.sendButtonOf(stopped.send, null, false).n, 5, "everybody holding a place until it is read");
    assert.equal(sendWords.sendGroupsWords(1), "Send groups to 1 person");
    assert.equal(sendWords.sendGroupsQuestion(6), "Send groups to 6 people?");
  });

  test("people, each once: a facilitator who holds a place in a group they facilitate, and facilitates another, is one person sent three emails", async () => {
    const plan = await loadTs(join("lib", "courses", "allocationPublish.ts"));
    const quin = { uid: "quin", name: "Quin Lake", to: "quin@example.com", groupId: G.wed, groupName: "Group Wed", email: { subject: "s", blocks: [] } };
    const batch = plan.pressBatch({ people: [quin], facilitators: [{ ...quin, markerId: "m" }, { ...quin, groupId: G.mon, markerId: "n" }] });
    assert.deepEqual([batch.emails, batch.headcount], [3, 1]);
    // The button, the question, the modal's label and the dialog's button all say people; only the press carries the emails.
    const source = readFileSync(join(SRC, "features", "applications", "groups", "SendGroups.tsx"), "utf8");
    assert.doesNotMatch(source, /sendGroups(Words|Question)\([^)]*emails/);
    // CHANGED ON PURPOSE: the press also carries the day to answer by, while it would ask anybody to accept their group.
    assert.match(source, /call\(`\$\{base\}\/publish`, "POST", \{ emails: summary\.emails, headcount: people, \.\.\.withDay \}\)/);
  });

  test("the dialog's checks, as the board read them: placed or held back, rooms and facilitators, each warning, each person held back", async () => {
    const seeded = seed();
    seeded[`courseGroups/${G.wed}`].facilitatorUids = [];
    seeded["availability/quin"] = saved(week({ 1: [["09:00", "13:00"]], 3: [["19:00", "21:00"]] }), "jubilee");
    seeded["availability/remy"] = saved(TUESDAY_MORNINGS, "jubilee");
    await ready(seeded);
    const drawn = text(renderToStaticMarkup(createElement(sendGroups.SendGroupsChecks, { send: (await viewOf()).send })));
    assert.equal(
      drawn,
      "Checked just now " +
        "Everybody is placed or held back: 4 placed, 1 held back. " +
        "Both groups have a room. " +
        "⚠ Group Wed has no facilitator yet. You can still send. " +
        "⚠ Quin Lake can only make 1 hour of their group’s session. You can still send. " +
        "Remy Fox is held back and gets nothing. No group fits when they’re free. They stay in Not placed, and get their own email once you place them.",
    );
  });

  test("somebody held back whom a group fits in time, but only where they cannot get to, is told apart from nobody fitting", () => {
    const send = { placed: 4, unanswered: [], heldBack: [{ uid: "remy", name: "Remy Fox", noTimes: false, noGroupFits: false, noneTheyCanGetTo: true }], groups: 2, online: false, noFacilitator: [], partFit: [], clashes: [], cannotGetThere: [] };
    assert.equal(
      text(renderToStaticMarkup(createElement(sendGroups.SendGroupsChecks, { send }))),
      "Checked just now " +
        "Everybody is placed or held back: 4 placed, 1 held back. " +
        "Both groups have a room and a facilitator. " +
        "Remy Fox is held back and gets nothing. Every group that fits when they’re free is at a campus they said they can’t get to. They stay in Not placed, and get their own email once you place them.",
    );
  });

  test("over the email: each person's own group, or on an incubator the weekly session", () => {
    assert.equal(sendWords.eachPersonWords("Ola Hart"), "Each person gets one email with their own group. Ola Hart’s says:");
    assert.equal(sendWords.eachPersonWords("Ola Hart", true), "Each person gets one email with the weekly session. Ola Hart’s says:");
    const source = readFileSync(join(SRC, "features", "applications", "groups", "SendGroups.tsx"), "utf8");
    // CHANGED ON PURPOSE: the one email's line is chosen with the rest of the people's email, in `peopleEmailShown`.
    assert.match(source, /return first \? \[\{ key: "one", line: eachPersonWords\(first\.to, preview\.incubator\), email: first \}\] : \[\];/);
  });

  test("the rooms line, every way it is said", () => {
    const none = [];
    assert.equal(sendWords.roomsLineWords({ groups: 4, online: false, noFacilitator: none }), "All four groups have a room and a facilitator.");
    assert.equal(sendWords.roomsLineWords({ groups: 1, online: false, noFacilitator: none }), "The group has a room and a facilitator.");
    assert.equal(sendWords.roomsLineWords({ groups: 2, online: false, noFacilitator: none }), "Both groups have a room and a facilitator.");
    assert.equal(sendWords.roomsLineWords({ groups: 3, online: true, noFacilitator: none }), "Every group has a room, or meets online, and a facilitator.");
    assert.equal(sendWords.roomsLineWords({ groups: 3, online: true, noFacilitator: [{ id: "g", name: "Group Thu" }] }), "Every group has a room, or meets online.");
    assert.equal(sendWords.everybodyPlacedWords(12, 0), "Everybody is placed: 12 placed.");
  });

  // CHANGED ON PURPOSE: each line counted emails; it counts people, each once (the preview's names).
  test("what else goes is said in Publish's own words, and only what goes, counting each person once", () => {
    const kind = (emails, people = emails) => ({ emails, names: Array.from({ length: people }, (_, at) => ({ uid: `u${at}`, name: `N${at}` })), email: null });
    assert.deepEqual(sendGroups.alsoSentLines({ facilitators: kind(3), joined: kind(0), moved: kind(1), left: kind(0) }), [
      "“You’re facilitating” to 3 facilitators",
      "“You’ve moved” to 1 person moved since they were told",
    ]);
    // One facilitator of two groups: two emails, one facilitator.
    assert.deepEqual(sendGroups.alsoSentLines({ facilitators: kind(2, 1), joined: kind(0), moved: kind(0), left: kind(0) }), ["“You’re facilitating” to 1 facilitator"]);
    assert.deepEqual(sendGroups.alsoSentLines({ facilitators: kind(0), joined: kind(2), moved: kind(0), left: kind(1) }), [
      "“Who has joined” to 2 facilitators already told about their group",
      "“No longer in their group” to 1 facilitator",
    ]);
  });
});

// ---------------------------------------------------------------------------
// 11. A place given by hand and a press at the same moment
// ---------------------------------------------------------------------------

describe("11. a place given by hand with its group's email, and a press at the same moment, send one email", () => {
  CAST.vic ??= session("vic", "member", false, "Vic Moss");
  /** Groups out already; Vic has an account and no record; the place's email tested for this intake, as worded now. */
  async function groupsOut() {
    const seeded = seed();
    seeded["users/vic"] = userDoc(CAST.vic);
    seeded["availability/vic"] = saved(EVENINGS, "jubilee");
    const settings = seeded[settingsPath(INTAKE)] ?? {};
    seeded[settingsPath(INTAKE)] = {
      ...settings,
      emailTests: { ...(settings.emailTests ?? {}), "added-by-hand": { byUid: "zach", at: new Date("2027-01-10T10:00:00Z"), wording: byHandTest.byHandFingerprint("added"), to: "me" } },
    };
    await ready(seeded);
    assert.equal((await pressOf("tess", (await summaryOf("tess")).emails)).status, 200, "the groups go out");
    world.mail.length = 0;
  }
  const addVic = (who = "zach") =>
    call(who, R.add.POST, PARAMS, { body: { uid: "vic", groupId: G.mon, email: true, warningsSeen: ["places", "size", "two-groups"] } });
  const toVic = () => world.mail.filter((mail) => mail.to === "vic@example.com");

  test("the press comes while the place's email is on its way: it is refused, and Vic is emailed once, by the add", async () => {
    await groupsOut();
    let during = null;
    world.mailWait = async (args) => {
      if (args.kind !== "course-added-by-hand") return;
      world.mailWait = null;
      during = await pressOf("tess", (await summaryOf("tess")).emails);
    };
    const added = await addVic();
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal(added.body.emailed, true);
    assert.equal(during?.status, 409, JSON.stringify(during?.body));
    assert.deepEqual(toVic().map((mail) => mail.kind), ["course-added-by-hand"]);
    assert.ok(world.db.read(`courseEnrolments/${SPRING}__vic`).allocatedEmailAt, "the seat is stamped told by the add");
    // The next press tells the facilitator who has joined, and never Vic again.
    const again = await pressOf("tess", (await summaryOf("tess")).emails);
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(toVic().length, 1);
    assert.equal(world.db.read(`courseNudges/publishing__${SPRING}`), undefined, "the run is given back");
  });

  test("the add comes while a press is sending: it is refused with nothing written; added after, Vic is emailed once", async () => {
    await groupsOut();
    // One more person to tell, so the press has an email on its way.
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { allocatedEmailAt: null, allocatedEmailDelivery: null, toldGroupId: null });
    let during = null;
    let before = null;
    world.mailWait = async () => {
      world.mailWait = null;
      before = everything();
      during = await addVic();
    };
    const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.deepEqual([during?.status, during?.body.error], [409, "Groups are being sent or somebody else is being added. Try again in a minute."]);
    assert.ok(before !== null);
    assert.equal(world.db.read(appPath("vic")), undefined, "nothing written for Vic");
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__vic`), undefined);
    assert.deepEqual(toVic(), []);
    const added = await addVic();
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal((await pressOf("tess", (await summaryOf("tess")).emails)).status, 200);
    assert.deepEqual(toVic().map((mail) => mail.kind), ["course-added-by-hand"]);
  });

  test("another such add holding the run: the second is refused in words true of either, with nothing written", async () => {
    await groupsOut();
    CAST.wyn ??= session("wyn", "member", false, "Wyn Hale");
    world.db.seed("users/wyn", userDoc(CAST.wyn));
    let during = null;
    world.mailWait = async (args) => {
      if (args.kind !== "course-added-by-hand") return;
      world.mailWait = null;
      during = await call("zach", R.add.POST, PARAMS, { body: { uid: "wyn", groupId: G.wed, email: true, warningsSeen: ["places", "size", "two-groups"] } });
    };
    assert.equal((await addVic()).status, 200);
    assert.deepEqual([during?.status, during?.body.error], [409, "Groups are being sent or somebody else is being added. Try again in a minute."]);
    assert.equal(world.db.read(appPath("wyn")), undefined, "nothing written for Wyn");
    assert.equal(world.mail.filter((mail) => mail.to === "wyn@example.com").length, 0);
  });

  test("a press while an add holds the run: refused in Send groups' own words, true of either hold, nobody emailed", async () => {
    await groupsOut();
    let during = null;
    world.mailWait = async (args) => {
      if (args.kind !== "course-added-by-hand") return;
      world.mailWait = null;
      during = await pressOf("tess", (await summaryOf("tess")).emails);
    };
    assert.equal((await addVic()).status, 200);
    assert.deepEqual(
      [during?.status, during?.body.error],
      [409, "Nobody was emailed. Groups are being sent or somebody is being added. Wait a minute, then reload the page."],
    );
    assert.deepEqual(world.mail.filter((mail) => mail.to !== "vic@example.com"), [], "the press sent nothing");
    // A run no intake names keeps Publish's own sentence.
    const route = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "allocation", "publish", "route.ts"), "utf8");
    assert.match(route, /error: intake \? SEND_GROUPS_HELD : "Another press of Publish for this run is still sending\. Wait a minute, then reload the page\.",/);
  });

  test("a hold that cannot be taken is refused as an add that could not be made, with nothing written", async () => {
    await groupsOut();
    const before = everything();
    world.db.beforeCommit = () => {
      throw new Error("the store did not answer");
    };
    const refused = await addVic();
    world.db.beforeCommit = null;
    assert.deepEqual([refused.status, refused.body.error], [500, "We could not add them. Try again in a moment."]);
    assert.equal(everything(), before);
    assert.deepEqual(toVic(), []);
  });

  test("an add with no group, or with no email, does not take the run", async () => {
    await groupsOut();
    world.db.seed(`courseNudges/publishing__${SPRING}`, { kind: "allocation-press", runId: SPRING, byUid: "tess", token: "t", claimedAtMs: Date.now() });
    const later = await call("zach", R.add.POST, PARAMS, { body: { uid: "vic", groupId: G.mon, email: false, warningsSeen: ["places", "size", "two-groups"] } });
    assert.equal(later.status, 200, JSON.stringify(later.body));
    assert.equal(world.db.read(`courseNudges/publishing__${SPRING}`).token, "t", "the press's hold is untouched");
  });
});

// ---------------------------------------------------------------------------
// 12. Seated before they answered their offer
// ---------------------------------------------------------------------------

describe("12. somebody seated before they answered their offer is told nothing, and counted nowhere, until they say yes", () => {
  /** Ready, with Remy's offer unanswered (nobody to hold back: an unanswered offer holds no place for placing). */
  async function remyUnanswered() {
    const seeded = seed();
    seeded[appPath("remy")] = { ...sentApp("remy"), reply: null };
    await ready(seeded, { holdRemy: false });
  }
  /** Remy says yes, as their reply writes it on their record. */
  const remySaysYes = () => world.db.poke(appPath("remy"), { reply: { answer: "coming", at: new Date("2027-01-21T10:00:00Z"), reason: "" } });
  const toRemy = () => world.mail.filter((mail) => mail.to === "remy@example.com");

  test("seated through the allocate route: not counted, not emailed; after their yes, the next press tells them once", async () => {
    await remyUnanswered();
    const placed = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "remy", groupId: G.mon }] }, course: true });
    assert.equal(placed.status, 200, JSON.stringify(placed.body));
    const view = await viewOf();
    assert.deepEqual(view.send.unanswered, [{ uid: "remy", name: "Remy Fox" }]);
    assert.equal(view.send.holding, 4, "the board's placed people, less Remy");
    // The dialog says they get nothing now, and that their yes needs another press.
    assert.ok(
      text(renderToStaticMarkup(createElement(sendGroups.SendGroupsChecks, { send: view.send }))).endsWith(
        "Remy Fox hasn’t answered their offer yet, so gets nothing now. Send groups again once they say yes.",
      ),
    );
    const summary = await summaryOf("tess");
    assert.deepEqual([summary.emails, summary.headcount, summary.people], [6, 5, 4], "Remy is not counted");
    const pressed = await pressOf("tess", summary.emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.deepEqual(toRemy(), []);
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__remy`).allocatedEmailAt ?? null, null, "Remy is not stamped told");

    remySaysYes();
    world.mail.length = 0;
    const after = await summaryOf("tess");
    assert.deepEqual([after.people, after.headcount], [1, 2], "Remy, and Claudia told who has joined");
    assert.equal((await pressOf("tess", after.emails)).status, 200);
    assert.equal(toRemy().length, 1);
    world.mail.length = 0;
    assert.equal((await pressOf("tess", (await summaryOf("tess")).emails)).status, 200);
    assert.deepEqual(toRemy(), [], "told once");
  });

  test("seated by being made a facilitator of a group: not counted, not emailed; after their yes, the next press tells them", async () => {
    const seeded = seed();
    seeded[appPath("remy")] = { ...sentApp("remy"), reply: null };
    seeded[`courseGroups/${G.thu}`] = groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: [], capacity: null });
    await ready(seeded, { holdRemy: false });
    const appointed = await call("tess", R.facilitators.POST, { groupId: G.thu }, { body: { uids: ["remy"], warningsSeen: ["size"] }, course: true });
    assert.equal(appointed.status, 200, JSON.stringify(appointed.body));
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__remy`).groupId, G.thu, "appointing seats them");
    assert.deepEqual((await viewOf()).send.unanswered, [{ uid: "remy", name: "Remy Fox" }]);
    const summary = await summaryOf("tess");
    assert.deepEqual([summary.emails, summary.headcount], [6, 5], "Remy is not counted, as a person or as Group Thu's facilitator");
    assert.equal((await pressOf("tess", summary.emails)).status, 200);
    assert.deepEqual(toRemy(), []);

    remySaysYes();
    world.mail.length = 0;
    const after = await summaryOf("tess");
    assert.deepEqual([after.people, after.headcount], [1, 1]);
    assert.equal((await pressOf("tess", after.emails)).status, 200);
    assert.equal(toRemy().length, 2, "their group's email, and that they facilitate it");
    world.mail.length = 0;
    assert.equal((await pressOf("tess", (await summaryOf("tess")).emails)).status, 200);
    assert.deepEqual(toRemy(), [], "told once");
  });
});

// ---------------------------------------------------------------------------
// 13. A group left empty by somebody who gave their place back and kept a seat
// ---------------------------------------------------------------------------

describe("13. a group emptied by somebody who gave their place back but kept a seat has a way out", () => {
  test("it stops the press and is archived, not deleted, once they are taken off on the People tab", async () => {
    const seeded = withEmpty({ [`courseEnrolments/${SPRING}__remy`]: seat("remy", G.thu) });
    // "I can't make it": the record says so and the row on the run is withdrawn; the seat stays.
    seeded[appPath("remy")] = { ...sentApp("remy"), reply: { answer: "cannot", at: new Date("2026-12-04T10:00:00Z"), reason: "" } };
    seeded[`courseApplications/${SPRING}__remy`] = { ...row("remy"), status: "withdrawn" };
    reset(seeded, { now: () => new Date() });
    assert.deepEqual((await viewOf()).send.empty, [{ id: G.thu, name: "Group Thu" }], "nobody holding a place is in it");
    assert.equal((await testOf("zach")).status, 200);
    const pressed = await pressOf("zach", (await summaryOf("zach")).emails);
    assert.deepEqual([pressed.status, pressed.body.error], [409, "Nobody was emailed. To send groups, fill or remove Group Thu."]);
    // "Remove Group Thu": the seat names it, so it is not deleted, and the archive refuses while the seat is active.
    assert.deepEqual((await askRemove("zach")).body, { deletes: false });
    const refused = await call("zach", archiveRoute.PATCH, EMPTY, { body: { archived: true }, course: true });
    assert.deepEqual([refused.status, refused.body.error], [409, "Group Thu still has 1 person in it. Move them to another group first, then archive it."]);
    // The way out: take them off the course (they said they cannot make it), then remove the group, which archives it.
    const takeOff = await courseRoute("runs", "[runId]", "enrolments", "[uid]", "remove");
    const off = await call("zach", takeOff.POST, { runId: SPRING, uid: "remy" }, { body: { how: "left", reason: "Said they cannot make it.", survey: false, emails: 1 }, course: true });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    const archived = await call("zach", archiveRoute.PATCH, EMPTY, { body: { archived: true }, course: true });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    assert.equal(world.db.read(`courseGroups/${G.thu}`).archived, true, "closed and kept");
    assert.deepEqual((await viewOf()).send.empty, []);
  });
});

// ---------------------------------------------------------------------------
// 14. A seat's first week, placed or told after its group's session met
// ---------------------------------------------------------------------------

describe("14. a seat's first week is the first whose session in its group had not started when it was placed or told", () => {
  /** Mon 15 Feb 2027, 9pm: Group Mon's first session (6pm to 8pm) is over; Group Wed's is on Wednesday. */
  const AFTER_MONDAY = new Date("2027-02-15T21:00:00Z");
  /** Thu 18 Feb 2027, noon: both groups' first sessions are over. */
  const THURSDAY = new Date("2027-02-18T12:00:00Z");
  const seatAt = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`);
  const place = (uid, groupId) => call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid, groupId }] }, course: true });
  /** The four seats as Publish finds them, each from week 1. */
  const fromWeekOne = (seeded) => {
    for (const uid of ["ola", "pip", "quin", "sian"]) seeded[`courseEnrolments/${SPRING}__${uid}`] = { ...seeded[`courseEnrolments/${SPRING}__${uid}`], joinedWeekNumber: 1 };
    return seeded;
  };

  test("placed on the board: before the term, week 1; after the group's week 1 session, week 2; into a group whose session is still to come, week 1", async () => {
    try {
      reset(seed(), { now: () => new Date() });
      assert.equal((await place("remy", G.mon)).status, 200);
      assert.equal(seatAt("remy").joinedWeekNumber, 1, "before the term");
      mock.timers.setTime(AFTER_MONDAY.getTime());
      reset(seed(), { now: () => new Date() });
      const placed = await place("remy", G.mon);
      assert.equal(placed.status, 200, JSON.stringify(placed.body));
      assert.equal(seatAt("remy").joinedWeekNumber, 2, "never counted absent for the session that met before they were in the group");
      reset(seed(), { now: () => new Date() });
      assert.equal((await place("remy", G.wed)).status, 200);
      assert.equal(seatAt("remy").joinedWeekNumber, 1, "Group Wed's week 1 is still to come");
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("first told by Send groups after their group's week 1 session: week 2, in the stamp's own write; an admin's week and a register that counts them as having come stand", async () => {
    try {
      mock.timers.setTime(THURSDAY.getTime());
      const seeded = fromWeekOne(seed());
      // Pip: an admin set "In the group since week 1" before the groups went out.
      seeded["courseAudit/joined-week-pip"] = { kind: "member-joined-week", runId: SPRING, groupId: G.mon, subjectUid: "pip", before: { joinedWeekNumber: 1 }, after: { joinedWeekNumber: 1 } };
      // Sian: a finished register already counts her as having come.
      seeded[`courseEnrolments/${SPRING}__sian`].attendance = { sessionsHeld: 1, attendedInFull: 1, late: 0, leftEarly: 0, absent: 0, excused: 0, online: 0, lastPushedSessionKey: "w01", lastComputedAt: null };
      await ready(seeded);
      const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
      assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
      const seats = Object.fromEntries(["ola", "pip", "quin", "sian"].map((uid) => [uid, [Boolean(seatAt(uid).allocatedEmailAt), seatAt(uid).joinedWeekNumber]]));
      assert.deepEqual(seats, { ola: [true, 2], pip: [true, 1], quin: [true, 2], sian: [true, 1] });
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("told before the term: every seat keeps week 1", async () => {
    await ready(fromWeekOne(seed()));
    assert.equal((await pressOf("tess", (await summaryOf("tess")).emails)).status, 200);
    assert.deepEqual(["ola", "pip", "quin", "sian"].map((uid) => seatAt(uid).joinedWeekNumber), [1, 1, 1, 1]);
  });
});

// ---------------------------------------------------------------------------
// 14b. A told seat the board places, and a facilitator given a seat, after a
// session of that week met
// ---------------------------------------------------------------------------

const dueRoster = await loadTs(join("lib", "courses", "dueAt", "roster.ts"));
const dueLine = await loadTs(join("lib", "courses", "dueAt", "line.ts"));
const seatShape = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));

describe("14b. a told seat the board places in a group that met this week starts at the next week", () => {
  /** Tue 16 Feb 2027, noon: Group Mon's week 1 session met last night; Group Wed's is tomorrow. */
  const TUESDAY = new Date("2027-02-16T12:00:00Z");
  const seatPath = (uid, runId = SPRING) => `courseEnrolments/${runId}__${uid}`;
  const seatAt = (uid, runId = SPRING) => world.db.read(seatPath(uid, runId));
  const place = (uid, groupId) => call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid, groupId }] }, course: true });
  /** A register of week 1 not yet finished, with these marks. */
  const draftRegister = (groupId, records) => ({ runId: SPRING, groupId, weekNumber: 1, occurrence: 1, records, held: true, pushedAt: null, markedByUid: "zach" });
  /** Everybody placed is told their group before the term, from week 1; then `before` (still before the term), and the clock at Tuesday of week 1. */
  async function toldThenTuesday({ seeded = seed(), before = async () => {} } = {}) {
    for (const uid of ["ola", "pip", "quin", "sian"]) seeded[seatPath(uid)].joinedWeekNumber = 1;
    await ready(seeded);
    const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    await before();
    mock.timers.setTime(TUESDAY.getTime());
  }
  /** Who the register of that group and week has due, by the rule every register reads. */
  const dueAt = (uid, groupId, weekNumber) =>
    dueRoster.rosterOf([seatShape.normalizeCourseEnrolment(`${SPRING}__${uid}`, seatAt(uid))], { groupId, weekNumber }).due.map((each) => each.uid);
  /** The line a finished register of that week, with no mark for them, holds for them. */
  const unmarkedLine = (uid, weekNumber) =>
    dueLine.lineOfRegister({ sessionKey: `w0${weekNumber}`, weekNumber, occurrence: 1, held: true, pushedAt: TUESDAY, status: null }, seatAt(uid).joinedWeekNumber).kind;

  test("told, their own group not yet met, moved into a group that met this week: not due there this week, and not counted absent", async () => {
    try {
      await toldThenTuesday();
      const moved = await place("quin", G.mon);
      assert.equal(moved.status, 200, JSON.stringify(moved.body));
      const quin = seatAt("quin");
      assert.deepEqual([quin.groupId, quin.joinedWeekNumber, quin.allocatedEmailAt instanceof Date], [G.mon, 2, true], "told, in Group Mon, from week 2");
      assert.deepEqual(dueAt("quin", G.mon, 1), [], "due at a session that met before they were in the group");
      assert.deepEqual(dueAt("quin", G.mon, 2), ["quin"]);
      assert.equal(unmarkedLine("quin", 1), "before-joined", "a finished week 1 register would count them absent");
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("told and taken out of their group before the term, placed in a group that met this week: week 2", async () => {
    try {
      await toldThenTuesday({ before: async () => assert.equal((await place("quin", null)).status, 200) });
      assert.equal(seatAt("quin").groupId, null);
      assert.equal((await place("quin", G.mon)).status, 200);
      assert.deepEqual([seatAt("quin").groupId, seatAt("quin").joinedWeekNumber], [G.mon, 2]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("what keeps the week: a register that marks them as having come, finished or not, an admin's week, a later week, a group still to meet", async () => {
    const register = `courseAttendance/${SPRING}__${G.mon}__w01`;
    /** Each a change made after the press, before the clock moves on: whole documents seeded, a seat's fields poked. */
    const cases = [
      ["a finished register counts them as having come", (db) => {
        db.poke(seatPath("quin"), { attendance: { sessionsHeld: 1, attendedInFull: 1, late: 0, leftEarly: 0, absent: 0, excused: 0, online: 0, lastPushedSessionKey: "w01", lastComputedAt: null } });
      }, G.mon, 1],
      ["a register of the group not yet finished marks them as having come", (db) => db.seed(register, draftRegister(G.mon, { ola: "present", quin: "late" })), G.mon, 1],
      ["a register of the group not yet finished marks them excused", (db) => db.seed(register, draftRegister(G.mon, { quin: "excused" })), G.mon, 1],
      ["an admin has set the week they have been in the group since", (db) => {
        db.seed("courseAudit/joined-week-quin", { kind: "member-joined-week", runId: SPRING, groupId: G.wed, subjectUid: "quin", before: { joinedWeekNumber: 1 }, after: { joinedWeekNumber: 1 } });
      }, G.mon, 1],
      ["the seat already starts later, and is never moved back", (db) => db.poke(seatPath("quin"), { joinedWeekNumber: 3 }), G.mon, 3],
      ["the group's session this week is still to come", (db) => {
        db.seed(`courseGroups/${G.thu}`, groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null }));
      }, G.thu, 1],
      ["an absence marked on a register not yet finished does not keep it: they were not told they were due there", (db) => db.seed(register, draftRegister(G.mon, { quin: "absent" })), G.mon, 2],
    ];
    for (const [label, change, to, week] of cases) {
      try {
        await toldThenTuesday({ before: async () => change(world.db) });
        const moved = await place("quin", to);
        assert.equal(moved.status, 200, `${label}: ${JSON.stringify(moved.body)}`);
        assert.deepEqual([seatAt("quin").groupId, seatAt("quin").joinedWeekNumber], [to, week], label);
      } finally {
        mock.timers.setTime(NOW.getTime());
      }
    }
  });

  test("on a combined form's run the same move keeps the week it had, exactly as before", async () => {
    /** Tue 27 Oct 2026, noon: the Monday group's week 1 session met last night; the Thursday group's is on Thursday. */
    const AUTUMN_TUESDAY = new Date("2026-10-27T12:00:00Z");
    try {
      const seeded = seed();
      seeded[`courseApplications/${RUN.agi}__quin`] = { ...row("quin"), runId: RUN.agi, courseId: COURSE.agi, fromForm: null };
      seeded[seatPath("quin", RUN.agi)] = {
        runId: RUN.agi,
        uid: "quin",
        courseId: COURSE.agi,
        groupId: GROUP.thursday,
        status: "active",
        role: "learner",
        joinedWeekNumber: 1,
        allocatedEmailAt: new Date("2026-10-20T10:00:00Z"),
        toldGroupId: GROUP.thursday,
      };
      reset(seeded, { now: () => new Date() });
      mock.timers.setTime(AUTUMN_TUESDAY.getTime());
      const moved = await call("zach", R.allocate.POST, { runId: RUN.agi }, { body: { placements: [{ uid: "quin", groupId: GROUP.monday }] }, course: true });
      assert.equal(moved.status, 200, JSON.stringify(moved.body));
      assert.deepEqual([seatAt("quin", RUN.agi).groupId, seatAt("quin", RUN.agi).joinedWeekNumber], [GROUP.monday, 1]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });
});

// ---------------------------------------------------------------------------
// 14c. A facilitator who holds a place, given their seat after a session of
// that week met
// ---------------------------------------------------------------------------

const askAnswerRoute = await courseRoute("facilitator-asks", "[askId]", "answer");

describe("14c. a facilitator who holds a place, given their seat in the group they facilitate after its session met, starts at the next week", () => {
  /** Tue 16 Feb 2027, noon: Group Mon's week 1 session met last night; Group Wed's is tomorrow. */
  const TUESDAY = new Date("2027-02-16T12:00:00Z");
  const remy = () => world.db.read(`courseEnrolments/${SPRING}__remy`);
  /** Remy holds a place and sits in no group; the clock at Tuesday of week 1. */
  function atTuesday(seeded = seed()) {
    reset(seeded, { now: () => new Date() });
    mock.timers.setTime(TUESDAY.getTime());
  }

  test("made a facilitator of the group on the Facilitators view: week 2 in a group that met this week, week 1 in one still to meet", async () => {
    for (const [groupId, uids, week] of [[G.mon, ["claudia", "remy"], 2], [G.wed, ["claudia", "remy"], 1]]) {
      try {
        atTuesday();
        const appointed = await call("tess", R.facilitators.POST, { groupId }, { body: { uids, warningsSeen: ["size"] }, course: true });
        assert.equal(appointed.status, 200, JSON.stringify(appointed.body));
        assert.deepEqual([remy().groupId, remy().role, remy().joinedWeekNumber], [groupId, "learner", week], groupId);
      } finally {
        mock.timers.setTime(NOW.getTime());
      }
    }
  });

  test("a yes to an ask to facilitate the group that met this week: week 2", async () => {
    try {
      const seeded = seed();
      seeded["courseFacilitating/ask-for-remy"] = {
        kind: "ask",
        runId: SPRING,
        roundId: TERM,
        programmeId: INTAKE,
        groupId: G.mon,
        uid: "remy",
        seat: "second-seat",
        askedByUid: "tess",
        askedAt: new Date("2027-02-10T10:00:00Z"),
        replyBy: { dateKey: "2027-02-19", time: "17:00" },
        answer: null,
        answeredAt: null,
        delivery: "sent",
        email: { subject: "A question of our own", greeting: "Hello,", paragraphs: ["A line of our own."], button: { label: "Answer", href: "/courses" }, signOff: { name: "The course's lead", role: "Lead" } },
        toName: PEOPLE.remy,
        firstName: "Remy",
        leadName: "The course's lead",
      };
      atTuesday(seeded);
      const said = await call("remy", askAnswerRoute.POST, { askId: "ask-for-remy" }, { body: { answer: "yes" }, course: true });
      assert.equal(said.status, 200, JSON.stringify(said.body));
      assert.ok(world.db.read(`courseGroups/${G.mon}`).facilitatorUids.includes("remy"));
      assert.deepEqual([remy().groupId, remy().role, remy().joinedWeekNumber], [G.mon, "learner", 2]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });
});

// ---------------------------------------------------------------------------
// 14d. "In the group since week N" for a seat that starts ahead of the clock
// ---------------------------------------------------------------------------

const joinedWeekRoute = await formRoute("programmes", "[programmeId]", "people", "[uid]", "joined-week");
const joinedWeekWords = await loadTs(join("lib", "courses", "joinedWeekWords.ts"));

describe("14d. an admin saves the week a seat already starts at, though it is ahead of the group's clock", () => {
  /** Mon 15 Feb 2027, 9pm: Group Mon's first session is over, and the group's clock is still in week 1. */
  const AFTER_MONDAY = new Date("2027-02-15T21:00:00Z");
  const set = (weekNumber) =>
    call("zach", joinedWeekRoute.POST, { ...PARAMS, uid: "remy" }, { body: { weekNumber, reason: "Checking the week they start at." }, course: true });

  test("placed after the session, from week 2: saving week 2 writes nothing, week 3 is refused, week 1 is saved", async () => {
    try {
      mock.timers.setTime(AFTER_MONDAY.getTime());
      reset(seed(), { now: () => new Date() });
      assert.equal((await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "remy", groupId: G.mon }] }, course: true })).status, 200);
      assert.equal(world.db.read(`courseEnrolments/${SPRING}__remy`).joinedWeekNumber, 2);
      const before = everything();
      const same = await set(2);
      assert.equal(same.status, 200, JSON.stringify(same.body));
      assert.equal(same.body.changed, false);
      assert.equal(everything(), before, "saving the week it already says wrote something");
      const ahead = await set(3);
      assert.deepEqual([ahead.status, ahead.body.error], [409, joinedWeekWords.notReachedWords("Group Mon", 1)]);
      assert.equal(everything(), before);
      const lower = await set(1);
      assert.equal(lower.status, 200, JSON.stringify(lower.body));
      assert.equal(lower.body.changed, true);
      assert.equal(world.db.read(`courseEnrolments/${SPRING}__remy`).joinedWeekNumber, 1);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });
});

// ---------------------------------------------------------------------------
// 14e. The facilitator's row the board turns into a place, and a place given
// by hand, after a session of that week met
// ---------------------------------------------------------------------------

describe("14e. a facilitator's row the board turns into a place, and a place given by hand, after the group's session met: week 2", () => {
  /** Tue 16 Feb 2027, noon: Group Mon's week 1 session met last night; Group Wed's is tomorrow. */
  const TUESDAY = new Date("2027-02-16T12:00:00Z");
  CAST.vic ??= session("vic", "member", false, "Vic Moss");
  const seatOf = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`);

  test("the board places a facilitator who holds a place, from their facilitator's row, into the group they facilitate", async () => {
    try {
      const seeded = seed();
      seeded[`courseGroups/${G.mon}`].facilitatorUids = ["claudia", "remy"];
      seeded[`courseEnrolments/${SPRING}__remy`] = { runId: SPRING, uid: "remy", courseId: "c", groupId: null, status: "active", role: "facilitator", applicationId: null, joinedWeekNumber: 1 };
      reset(seeded, { now: () => new Date() });
      mock.timers.setTime(TUESDAY.getTime());
      const placed = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "remy", groupId: G.mon }] }, course: true });
      assert.equal(placed.status, 200, JSON.stringify(placed.body));
      assert.deepEqual([seatOf("remy").role, seatOf("remy").groupId, seatOf("remy").joinedWeekNumber], ["learner", G.mon, 2]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("a place given by hand with a group: week 2 in the group that met this week, week 1 in one still to meet", async () => {
    for (const [groupId, week] of [[G.mon, 2], [G.wed, 1]]) {
      try {
        const seeded = seed();
        seeded["users/vic"] = userDoc(CAST.vic);
        seeded["availability/vic"] = saved(EVENINGS, "jubilee");
        await ready(seeded);
        assert.equal((await pressOf("tess", (await summaryOf("tess")).emails)).status, 200, "the groups go out");
        mock.timers.setTime(TUESDAY.getTime());
        const added = await call("zach", R.add.POST, PARAMS, { body: { uid: "vic", groupId, email: false, warningsSeen: ["places", "size", "two-groups"] } });
        assert.equal(added.status, 200, JSON.stringify(added.body));
        assert.deepEqual([seatOf("vic").groupId, seatOf("vic").joinedWeekNumber], [groupId, week], groupId);
      } finally {
        mock.timers.setTime(NOW.getTime());
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 14f. Send groups' first telling and a register not yet finished
// ---------------------------------------------------------------------------

describe("14f. Send groups' first telling keeps the week of somebody a register not yet finished marks as having come or excused", () => {
  /** Thu 18 Feb 2027, noon: both groups' week 1 sessions are over. */
  const THURSDAY = new Date("2027-02-18T12:00:00Z");
  const seatAt = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`);

  test("an admin's marks on Group Mon's week 1 register, not yet finished: came and excused keep week 1, an absence does not", async () => {
    try {
      mock.timers.setTime(THURSDAY.getTime());
      const seeded = seed();
      for (const uid of ["ola", "pip", "quin", "sian"]) seeded[`courseEnrolments/${SPRING}__${uid}`].joinedWeekNumber = 1;
      // Nobody is told yet, so only an admin's register lists them: Ola marked as having come, Pip absent; Group Wed's
      // register, not yet finished, has Sian excused.
      seeded[`courseAttendance/${SPRING}__${G.mon}__w01`] = { runId: SPRING, groupId: G.mon, weekNumber: 1, occurrence: 1, records: { ola: "present", pip: "absent" }, held: true, pushedAt: null, markedByUid: "zach" };
      seeded[`courseAttendance/${SPRING}__${G.wed}__w01`] = { runId: SPRING, groupId: G.wed, weekNumber: 1, occurrence: 1, records: { sian: "excused" }, held: true, pushedAt: null, markedByUid: "zach" };
      await ready(seeded);
      const pressed = await pressOf("tess", (await summaryOf("tess")).emails);
      assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
      const seats = Object.fromEntries(["ola", "pip", "quin", "sian"].map((uid) => [uid, [Boolean(seatAt(uid).allocatedEmailAt), seatAt(uid).joinedWeekNumber]]));
      assert.deepEqual(seats, { ola: [true, 1], pip: [true, 2], quin: [true, 2], sian: [true, 1] });
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });
});
