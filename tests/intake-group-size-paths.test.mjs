/**
 * A GROUP'S SIZE ON AN INTAKE'S RUN, ON THE PATHS BESIDE THE PLACING BOARD
 * (run via `npm test`).
 *
 * On a run an intake of a per-course term names, a group's places are no
 * wall: the placing board warns at a group's size and never blocks, so
 * groups there go over their size. Run for real against an in-memory Spring
 * 2027 AGI Strategy intake, held here:
 *
 * 1. THE PEOPLE TAB'S MOVE FOR GOOD: a group at or over its size is offered
 *    like any other, ending with the placing board's own sentence for it;
 *    the preview carries the sentence; a press that does not say it was
 *    shown is asked (409, nothing written) and the same press saying so
 *    moves; a warning said that no longer applies moves; two staff into the
 *    last place at once: one moves, the other is asked; as an admin and as
 *    the intake's lead, and every other caller as before. On a combined
 *    form's run a full group is still refused (`course-staff-move`).
 * 2. A FACILITATOR: asking somebody to facilitate is refused on an intake
 *    before anything is read, so no ask, and no yes to one, meets a group's
 *    size there.
 * 3. A HOLD ENDS WITH AN APPOINTMENT: somebody held back and made a
 *    facilitator of a group that still meets comes off the intake's list in
 *    the same transaction; another hold, and another intake's, stay; on a
 *    combined form's run nothing of any intake's holds is written.
 * 4. A MEMBER'S OWN REQUEST TO CHANGE GROUP FOR GOOD: a full group is offered
 *    with its mark and line, can be chosen and asked for; the person's own
 *    card says it waits; an admin's approval is asked the board's sentence
 *    and moves on yes; every other caller refused as before. On a combined
 *    form's run a full group is still left out (`course-move-request`).
 * 5. WHAT A MEMBER DOES WITH NOBODY'S APPROVAL never takes a full group:
 *    taking a seat and changing session on a course open to sign-ups refuse
 *    a full group on an intake's run too.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, GROUP, ROUND, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
globalThis.__groupSizeReact = { h: createElement };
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
const made = makeWorld("__intakeGroupSize", [
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children }) => globalThis.__groupSizeReact.h('a', { href, className }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, courseRoute } = made;

const PERSON = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "people", "[uid]");
const { default: MovePageServer } = await loadTs(join(PERSON, "move", "page.tsx"));
const placingWords = await loadTs(join("lib", "applications", "intakes", "placing", "words.ts"));
const moveWords = await loadTs(join("lib", "courses", "staffMove", "words.ts"));
const requestWords = await loadTs(join("lib", "courses", "moveRequest", "words.ts"));
const askWords = await loadTs(join("lib", "courses", "facilitatorAsks", "words.ts"));
const { changeGroupFor, changeGroupPageFor } = await loadTs(join("lib", "courses", "moveRequest", "own.ts"));
const { loadMoveRequestPage } = await loadTs(join("lib", "courses", "moveRequest", "page.ts"));
const { sizeWordsOf } = await loadTs(join("lib", "courses", "staffMove", "size.ts"));
const { default: ChangeGroupForm } = await loadTs(join("features", "courses", "moveRequest", "ChangeGroupForm.tsx"));
const { normalizeCourseRun } = await loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseEnrolment } = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const R = {
  move: await formRoute("programmes", "[programmeId]", "people", "[uid]", "move"),
  hold: await formRoute("programmes", "[programmeId]", "placing", "hold"),
  ask: await formRoute("programmes", "[programmeId]", "facilitators", "ask"),
  askTest: await formRoute("programmes", "[programmeId]", "facilitators", "ask", "test"),
  facilitators: await courseRoute("groups", "[groupId]", "facilitators"),
  askToMove: await courseRoute("runs", "[runId]", "requests", "move"),
  approve: await courseRoute("requests", "[requestId]", "move", "approve"),
  enrol: await courseRoute("runs", "[runId]", "enrol"),
};

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = { ada: "Ada Finch", ben: "Ben Holt", eli: "Eli Shaw", fay: "Fay Wren", hal: "Hal Rook" };
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

/** Wed 17 Feb 2027 at noon: Group Mon met on Monday 15 February, its week 1; Group Thu meets on Thursday. */
const AFTER_WEEK_ONE = new Date("2027-02-17T12:00:00Z");
const SPRING = RUN.agiSpring;
const G = { mon: "agi-spring-mon__grp00051", thu: "agi-spring-thu__grp00052" };
const slot = (weekday, startTimeLocal, location = "") => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });
const PARAMS = { roundId: TERM, programmeId: INTAKE };
const TOLD = new Date("2027-02-03T10:00:00Z");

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
  sentAt: new Date("2027-01-12T10:00:00Z"),
  afterDeadline: false,
  createdAt: new Date("2027-01-12T10:00:00Z"),
  updatedAt: new Date("2027-01-13T10:00:00Z"),
  result: { outcome: "accept", sentAt: new Date("2027-01-13T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT },
  reply: { answer: "coming", at: new Date("2027-01-14T10:00:00Z"), reason: "" },
});
const seat = (uid, groupId, extra = {}) => ({ runId: SPRING, uid, courseId: "c", groupId, status: "active", role: "learner", allocatedEmailAt: TOLD, ...extra });
const row = (uid) => ({
  runId: SPRING,
  courseId: "c",
  uid,
  displayName: PEOPLE[uid],
  status: "accepted",
  fromForm: { roundId: TERM, programmeId: INTAKE },
  createdAt: new Date("2027-01-12T10:00:00Z"),
  updatedAt: new Date("2027-01-12T10:00:00Z"),
});

/**
 * Spring 2027's AGI Strategy with two groups, each two hours: Mondays 10am
 * (Claudia facilitates) with Eli and Fay, told their group; Thursdays 2pm,
 * one place, with Hal in it. Ada and Ben hold a place and sit in no group.
 */
function seed() {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", trackLeadUids: ["yusuf"], groupsGoOutOn: GROUPS_OUT });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group Mon", session: slot(1, "10:00", "Room 1"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: 4, memberCount: 2 });
  base[`courseGroups/${G.thu}`] = groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "14:00", "Room 2"), campus: "jubilee", facilitatorUids: [], capacity: 1, memberCount: 1 });
  for (const uid of Object.keys(PEOPLE)) {
    base[`users/${uid}`] = userDoc(CAST[uid]);
    base[appPath(uid)] = sentApp(uid);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
  }
  for (const uid of ["tess", "lloyd", "nadia"]) base[`users/${uid}`] = { ...base[`users/${uid}`], admissionsReviewer: true };
  base[`courseEnrolments/${SPRING}__eli`] = seat("eli", G.mon);
  base[`courseEnrolments/${SPRING}__fay`] = seat("fay", G.mon);
  base[`courseEnrolments/${SPRING}__hal`] = seat("hal", G.thu);
  return base;
}

/** Start from the world on Wed 17 Feb 2027. */
function begin(over = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: AFTER_WEEK_ONE });
  reset({ ...seed(), ...over }, { now: () => new Date() });
}

const read = (path) => world.db.read(path);
const seatOf = (uid) => read(`courseEnrolments/${SPRING}__${uid}`);
const groupOf = (id) => read(`courseGroups/${id}`);
const heldOf = (intakeId = INTAKE) => read(settingsPath(intakeId))?.heldBack ?? {};
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();

const about = (uid) => ({ ...PARAMS, uid });
const move = (who, uid, body, options = {}) => call(who, R.move.POST, about(uid), { body, ...options });
const preview = (who, uid, toGroupId) => move(who, uid, { toGroupId, preview: true });
/** A press as the page makes one: the preview's week and count, and whether it showed the board's sentence. */
async function press(who, uid, toGroupId, { seen } = {}) {
  const shown = await preview(who, uid, toGroupId);
  assert.equal(shown.status, 200, JSON.stringify(shown.body));
  const said = seen ?? (shown.body.preview.sizeWarning ? ["size"] : undefined);
  const body = { toGroupId, weekNumber: shown.body.preview.weekNumber, emailCount: shown.body.preview.emails, ...(said ? { warningsSeen: said } : {}) };
  return { shown: shown.body.preview, saved: await move(who, uid, body) };
}
const drawMove = async (who, uid, to) => {
  world.user = who ? made.sessionOf(who) : null;
  const element = await MovePageServer({ params: Promise.resolve(about(uid)), searchParams: Promise.resolve(to ? { to } : {}) });
  return text(renderToStaticMarkup(element));
};
const AT_ITS_SIZE = "Group Thu already has 1, the group size for this course.";

// ---------------------------------------------------------------------------
// 1. The People tab's move for good
// ---------------------------------------------------------------------------

describe("1. the People tab's move: a group at or over its size is offered, warned and never refused", () => {
  test("the page offers it like any other group, ending with the board's own sentence, and the preview carries it", async () => {
    for (const who of ["zach", "tess"]) {
      begin();
      const page = await drawMove(who, "eli", G.thu);
      assert.ok(page.includes(`Group Thu · Thursdays, 2pm to 4pm · Room 2 · 1 person · ${AT_ITS_SIZE}`), `${who}: ${page}`);
      assert.ok(!page.includes("· Full"), `${who}: no group is listed as full`);
      assert.ok(!page.includes("is full:"), `${who}: and none is refused for it`);
      assert.ok(page.includes(`From week 2, Eli is in Group Thu, which then has 2.`), `${who}: the group line names no limit`);
      const shown = await preview(who, "eli", G.thu);
      assert.equal(shown.status, 200, JSON.stringify(shown.body));
      assert.equal(shown.body.preview.sizeWarning, AT_ITS_SIZE, who);
      assert.equal(AT_ITS_SIZE, placingWords.sizeBar("Group Thu", 1, 1).lead, "the placing board's own words");
      // A group with room: no sentence at all.
      world.db.poke(`courseGroups/${G.thu}`, { capacity: 5 });
      const roomy = await preview(who, "eli", G.thu);
      assert.equal("sizeWarning" in roomy.body.preview, false, who);
    }
  });

  test("over its size, the board's sentence for over it", async () => {
    begin();
    world.db.seed(`courseEnrolments/${SPRING}__ada`, seat("ada", G.thu));
    world.db.poke(`courseGroups/${G.thu}`, { memberCount: 2 });
    const shown = await preview("tess", "eli", G.thu);
    assert.equal(shown.body.preview.sizeWarning, "Group Thu already has 2, over its size of 1.");
    assert.equal(moveWords.groupChoiceWords({ name: "Group Thu", session: slot(4, "14:00", "Room 2"), facilitatorFirstNames: [] }, 2, false, shown.body.preview.sizeWarning), "Group Thu · Thursdays, 2pm to 4pm · Room 2 · 2 people · Group Thu already has 2, over its size of 1.");
  });

  test("a press that does not say it was shown is asked, writing nothing; the same press saying so moves, as the admin and as the lead", async () => {
    for (const who of ["zach", "tess"]) {
      begin();
      const shown = await preview(who, "eli", G.thu);
      const before = everything();
      const asked = await move(who, "eli", { toGroupId: G.thu, weekNumber: shown.body.preview.weekNumber, emailCount: shown.body.preview.emails });
      assert.deepEqual([asked.status, asked.body], [409, { error: AT_ITS_SIZE, warnings: ["size"] }], who);
      assert.equal(everything(), before, `${who}: nothing written`);
      assert.equal(world.mail.length, 0, `${who}: nobody emailed`);
      const yes = await move(who, "eli", { toGroupId: G.thu, weekNumber: shown.body.preview.weekNumber, emailCount: shown.body.preview.emails, warningsSeen: ["size"] });
      assert.equal(yes.status, 200, `${who}: ${JSON.stringify(yes.body)}`);
      assert.equal(seatOf("eli").groupId, G.thu, who);
      assert.deepEqual(seatOf("eli").groupsByWeek, [{ groupId: G.mon, fromWeek: 1 }, { groupId: G.thu, fromWeek: 2 }], who);
      assert.deepEqual([groupOf(G.mon).memberCount, groupOf(G.thu).memberCount], [1, 2], `${who}: over its places, as the board warns and never blocks`);
      assert.equal(world.mail.length, shown.body.preview.emails, `${who}: the move's own emails, as on any run`);
    }
  });

  test("a warning said that no longer applies moves; a list that is not one is refused before anything is read", async () => {
    begin();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 6 });
    const { saved } = await press("tess", "eli", G.thu, { seen: ["size"] });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(seatOf("eli").groupId, G.thu);
    begin();
    const before = everything();
    for (const body of [
      { toGroupId: G.thu, weekNumber: 2, emailCount: 2, warningsSeen: "size" },
      { toGroupId: G.thu, weekNumber: 2, emailCount: 2, warningsSeen: ["nope"] },
      { toGroupId: G.thu, preview: true, warningsSeen: [] },
    ]) {
      const refused = await move("tess", "eli", body);
      assert.deepEqual([refused.status, refused.body.error], [400, moveWords.MOVE_REFUSAL.body], JSON.stringify(body));
    }
    assert.equal(everything(), before);
  });

  test("two staff moving two people into the last place at once: one moves, the other is asked, then moves on yes", async () => {
    begin();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 2 });
    const [eli, fay] = await Promise.all([press("tess", "eli", G.thu), press("zach", "fay", G.thu)]);
    assert.equal(eli.shown.sizeWarning, undefined, "neither page showed a warning");
    assert.equal(fay.shown.sizeWarning, undefined);
    const answers = [eli.saved, fay.saved];
    assert.deepEqual(answers.map((each) => each.status).sort(), [200, 409], JSON.stringify(answers.map((each) => each.body)));
    const asked = eli.saved.status === 409 ? { who: "tess", uid: "eli", answer: eli.saved } : { who: "zach", uid: "fay", answer: fay.saved };
    assert.deepEqual(asked.answer.body, { error: "Group Thu already has 2, the group size for this course.", warnings: ["size"] });
    assert.equal(seatOf(asked.uid).groupId, G.mon, "nothing written for the one asked");
    assert.equal(groupOf(G.thu).memberCount, 2);
    const yes = await press(asked.who, asked.uid, G.thu);
    assert.equal(yes.shown.sizeWarning, "Group Thu already has 2, the group size for this course.");
    assert.equal(yes.saved.status, 200, JSON.stringify(yes.saved.body));
    assert.equal(groupOf(G.thu).memberCount, 3);
  });

  test("a change inside the move's own transaction is found there and asked about", async () => {
    begin();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 2 });
    const shown = await preview("tess", "eli", G.thu);
    assert.equal(shown.body.preview.sizeWarning, undefined);
    // Somebody seats Ada in Group Thu's last place just as Eli's move is written.
    world.db.beforeCommit = () => {
      world.db.seed(`courseEnrolments/${SPRING}__ada`, seat("ada", G.thu));
      world.db.poke(`courseGroups/${G.thu}`, { memberCount: 2 });
    };
    const asked = await move("tess", "eli", { toGroupId: G.thu, weekNumber: shown.body.preview.weekNumber, emailCount: shown.body.preview.emails });
    assert.deepEqual([asked.status, asked.body.warnings], [409, ["size"]], JSON.stringify(asked.body));
    assert.equal(seatOf("eli").groupId, G.mon, "nothing written");
    assert.equal(world.mail.length, 0);
  });

  test("every other caller and refusal is as it was: a reviewer, the other intake's lead, a facilitator, the track lead, a member, nobody, a view-as session", async () => {
    begin();
    const before = everything();
    const body = { toGroupId: G.thu, weekNumber: 2, emailCount: 2, warningsSeen: ["size"] };
    assert.equal((await move("lloyd", "eli", body)).status, 403, "the intake's reviewer");
    for (const who of ["nadia", "claudia", "yusuf", "ada", "nobody"]) assert.equal((await move(who, "eli", body)).status, 404, who);
    assert.equal((await move(null, "eli", body)).status, 401, "signed out");
    assert.equal((await move("tess", "eli", body, { viewAs: true })).status, 403, "a view-as session");
    // Theirs already, a place not told: refused as on any run, a warning said or not.
    assert.equal((await move("tess", "eli", { ...body, toGroupId: G.mon })).body.error, moveWords.alreadyInWords("Eli", "Group Mon"));
    world.db.poke(`courseEnrolments/${SPRING}__fay`, { allocatedEmailAt: null });
    assert.equal((await move("tess", "fay", body)).body.error, moveWords.notToldWords("Fay"));
    world.db.poke(`courseEnrolments/${SPRING}__fay`, { allocatedEmailAt: TOLD });
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 2. A facilitator
// ---------------------------------------------------------------------------

describe("2. asking somebody to facilitate never reaches a group's size on an intake", () => {
  test("the ask and its test are refused on an intake before anything is read, for an admin and the lead", async () => {
    begin();
    const before = everything();
    for (const who of ["zach", "tess"]) {
      for (const route of [R.ask, R.askTest]) {
        const answer = await call(who, route.POST, PARAMS, { body: { uid: "ada", groupId: G.thu, replyBy: { dateKey: "2027-02-19", time: "12:00" }, emails: 1 } });
        assert.deepEqual([answer.status, answer.body.error], [404, askWords.NO_PROGRAMME], `${who}: ${JSON.stringify(answer.body)}`);
      }
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 3. A hold ends with an appointment
// ---------------------------------------------------------------------------

describe("3. a hold ends when the person is made a facilitator of a group that still meets", () => {
  const hold = (who, uid) => call(who, R.hold.POST, PARAMS, { body: { uid, held: true } });
  const appoint = (who, groupId, uids) => call(who, R.facilitators.POST, { groupId }, { body: { uids }, course: true });

  test("in the appointment's own transaction, as the admin and as the lead; another hold and another intake's stay", async () => {
    for (const who of ["zach", "tess"]) {
      begin({
        [settingsPath(INTAKE_TWO)]: {
          ...seed()[settingsPath(INTAKE_TWO)],
          heldBack: { ada: { byUid: "nadia", at: new Date("2027-02-10T10:00:00Z") } },
        },
      });
      world.db.poke(`courseGroups/${G.thu}`, { capacity: 5 });
      assert.equal((await hold("tess", "ada")).status, 200);
      assert.equal((await hold("tess", "ben")).status, 200);
      const otherIntake = JSON.stringify(read(settingsPath(INTAKE_TWO)));
      world.db.beforeCommit = () => assert.ok(heldOf().ada, "not before the appointment's own write");
      const saved = await appoint(who, G.thu, ["ada"]);
      assert.equal(saved.status, 200, `${who}: ${JSON.stringify(saved.body)}`);
      assert.deepEqual(saved.body.placed, ["Ada Finch"], who);
      assert.deepEqual(Object.keys(heldOf()), ["ben"], `${who}: Ada's hold has gone, Ben's stays`);
      assert.equal(JSON.stringify(read(settingsPath(INTAKE_TWO))), otherIntake, `${who}: another intake's holds untouched`);
      assert.equal(seatOf("ada").groupId, G.thu, who);
      // So it never comes back: no longer named, Ada is not held back.
      assert.equal((await appoint(who, G.thu, [])).status, 200);
      assert.deepEqual(Object.keys(heldOf()), ["ben"], who);
    }
  });

  test("on a combined form's run nothing of any intake's holds is read into a write", async () => {
    begin();
    assert.equal((await hold("tess", "ada")).status, 200);
    world.db.seed(`courseApplications/${RUN.agi}__ada`, { ...row("ada"), runId: RUN.agi, fromForm: { roundId: ROUND, programmeId: AGI } });
    const holds = JSON.stringify(read(settingsPath(INTAKE)));
    const saved = await appoint("zach", GROUP.monday, ["claudia", "ada"]);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(JSON.stringify(read(settingsPath(INTAKE))), holds, "the intake's holds untouched");
    assert.equal(read(`intakeSettings/${ROUND}__${AGI}`), undefined, "no settings written for a combined form's programme");
  });
});

// ---------------------------------------------------------------------------
// 4. A member's own request to change group for good
// ---------------------------------------------------------------------------

describe("4. a member's own request to change group for good, on an intake's run", () => {
  const runOf = () => normalizeCourseRun(SPRING, read(`courseRuns/${SPRING}`));
  const placeOf = (uid) => normalizeCourseEnrolment(`${SPRING}__${uid}`, seatOf(uid));
  const pageFor = (uid) => changeGroupPageFor(world.db, { user: made.sessionOf(uid), run: runOf(), enrolment: placeOf(uid), now: new Date(), viewingAs: false });
  const ask = (who, toGroupId) => call(who, R.askToMove.POST, { runId: SPRING }, { body: { toGroupId, reason: "My Monday lab runs all term." }, course: true });
  const approve = (who, requestId, body, options = {}) => call(who, R.approve.POST, { requestId }, { body, course: true, ...options });
  const requestIds = () => world.db.paths().filter((path) => path.startsWith("courseRequests/")).map((path) => path.slice("courseRequests/".length));

  test("a full group is offered with the mark Full and the line under it, chosen, and asked for; the card says it waits", async () => {
    begin();
    const page = await pageFor("eli");
    assert.equal(page.form.legend, requestWords.MOVE_TO, "no list of groups with a place, once a full one is in it");
    assert.deepEqual(page.form.choices.map((choice) => [choice.groupId, choice.full === true, choice.detail]), [[G.thu, true, "Jubilee · Room 2"]]);
    const html = text(renderToStaticMarkup(createElement(ChangeGroupForm, { runId: SPRING, form: page.form })));
    assert.ok(html.includes("Group Thu · Thursdays, 2pm to 4pm Full Jubilee · Room 2 Tick it and we’ll ask"), html);
    assert.equal(requestWords.TICK_IT_AND_WE_ASK, "Tick it and we’ll ask");
    assert.equal(requestWords.FULL, "Full");
    const asked = await ask("eli", G.thu);
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.equal(requestIds().length, 1);
    const card = await changeGroupFor(world.db, { user: made.sessionOf("eli"), run: runOf(), enrolment: placeOf("eli"), now: new Date() });
    assert.equal(card.waiting.line, "You asked to move to Group Thu for good. An admin decides.");
  });

  test("with room in every group, the list and its words are as they always were", async () => {
    begin();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 3 });
    const page = await pageFor("eli");
    assert.equal(page.form.legend, requestWords.GROUPS_WITH_A_PLACE);
    assert.deepEqual(page.form.choices.map((choice) => [choice.groupId, "full" in choice, choice.detail]), [[G.thu, false, "Jubilee · Room 2 · 2 places left"]]);
  });

  test("the admin's approval is asked the board's sentence, writes nothing, and moves on yes", async () => {
    begin();
    assert.equal((await ask("eli", G.thu)).status, 200);
    world.mail.length = 0;
    const [id] = requestIds();
    const page = await loadMoveRequestPage(world.db, made.sessionOf("zach"), id, new Date(), sizeWordsOf);
    assert.equal(page.view.approving.ok, true, JSON.stringify(page.view.approving));
    assert.equal(page.view.approving.preview.sizeWarning, AT_ITS_SIZE);
    const { weekNumber, emails } = page.view.approving.preview;
    const before = everything();
    const asked = await approve("zach", id, { weekNumber, emailCount: emails });
    assert.deepEqual([asked.status, asked.body], [409, { error: AT_ITS_SIZE, warnings: ["size"] }]);
    assert.equal(everything(), before, "nothing written");
    assert.equal(world.mail.length, 0);
    const yes = await approve("zach", id, { weekNumber, emailCount: emails, warningsSeen: ["size"] });
    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.equal(seatOf("eli").groupId, G.thu);
    assert.equal(read(`courseRequests/${id}`).status, "approved");
    assert.equal(groupOf(G.thu).memberCount, 2, "over its places, as the board warns and never blocks");
  });

  test("every other caller is refused as before: the lead, the person, another member, somebody signed out", async () => {
    begin();
    assert.equal((await ask("eli", G.thu)).status, 200);
    const [id] = requestIds();
    const before = everything();
    const body = { weekNumber: 2, emailCount: 2, warningsSeen: ["size"] };
    for (const who of ["tess", "eli", "fay", "nobody"]) assert.equal((await approve(who, id, body)).status, 403, who);
    assert.equal((await approve(null, id, body)).status, 401);
    assert.equal((await approve("zach", id, body, { viewAs: true })).status, 403, "a view-as session");
    assert.equal(everything(), before);
    assert.equal((await loadMoveRequestPage(world.db, made.sessionOf("tess"), id, new Date())).status, "none", "the lead reads no request");
  });
});

// ---------------------------------------------------------------------------
// 5. With nobody's approval, never a full group
// ---------------------------------------------------------------------------

describe("5. what a member does with nobody's approval never takes a full group, on an intake's run too", () => {
  const open = { enrolMode: "open", applicationsOpenAt: null, applicationsCloseAt: null };

  test("taking a seat in a full session is refused, and nothing is written", async () => {
    begin();
    world.db.poke(`courseRuns/${SPRING}`, open);
    const before = everything();
    const taken = await call("ada", R.enrol.POST, { runId: SPRING }, { body: { groupId: G.thu }, course: true });
    assert.deepEqual([taken.status, taken.body.error], [409, "Group Thu is full. Pick another session, or email the team and we'll let you know if a place opens up."]);
    assert.equal(everything(), before);
  });

  test("changing session into a full one is refused, and nothing is written", async () => {
    begin();
    world.db.poke(`courseRuns/${SPRING}`, open);
    world.db.poke(`courseEnrolments/${SPRING}__eli`, { selfEnrolled: true });
    const before = everything();
    const changed = await call("eli", R.enrol.PATCH, { runId: SPRING }, { body: { groupId: G.thu }, course: true });
    assert.deepEqual([changed.status, changed.body.error], [409, "Group Thu is full. Pick another session, or email the team and we'll let you know if a place opens up."]);
    assert.equal(everything(), before);
  });
});
