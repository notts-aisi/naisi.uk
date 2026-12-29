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
 *    the intake's lead, and every other caller as before. One count for a
 *    group: the count beside the board's sentence is the board's, the people
 *    who hold a place in it (a facilitator with no place not counted), on the
 *    page and in the group line.
 *    On a combined form's run a full group is still refused
 *    (`course-staff-move`).
 * 2. A FACILITATOR: asking somebody to facilitate is refused on an intake
 *    before anything is read, so no ask, and no yes to one, meets a group's
 *    size there. Appointing one by hand is never refused for a group's size.
 *    Naming somebody who holds no place in the group, or one placed there
 *    already, changes no count and asks nothing; only an appointment that
 *    places somebody (a place on the run, in no group) and takes the group
 *    over its size asks the board's sentence (409, nothing written), and the
 *    same press saying it was shown goes through, as an admin and as the
 *    lead; a track lead, who cannot read the board, is asked nothing; on a
 *    combined form's run a full group is refused as before.
 * 3. A HOLD ENDS WITH AN APPOINTMENT: somebody held back and made a
 *    facilitator of a group that still meets comes off the intake's list in
 *    the same transaction; another hold, and another intake's, stay; on a
 *    combined form's run nothing of any intake's holds is written.
 * 4. A MEMBER'S OWN REQUEST TO CHANGE GROUP FOR GOOD: a full group is offered
 *    with its mark and line, can be chosen and asked for; the person's own
 *    card says it waits; an admin's approval is asked the board's sentence
 *    and moves on yes; so is the course's lead's, who finds it on the
 *    Requests page and its counts, reads what an admin reads of it, and
 *    approves, declines, replies and takes it as an admin does; every other
 *    caller is refused as before, the lead of another course included. Full
 *    means what it means on the board, for the member too: the people who
 *    hold a place, a facilitator with no place not counted. On a combined
 *    form's run a full group is still left out and only admins decide
 *    (`course-move-request`).
 * 5. WHAT A MEMBER DOES WITH NOBODY'S APPROVAL never takes a full group:
 *    taking a seat and changing session on a course open to sign-ups refuse
 *    a full group on an intake's run too.
 * 6. A COMBINED FORM'S RUN, EXACTLY AS BEFORE: a press naming the board's
 *    warnings is refused whole there, on the move and on an approval; and
 *    its own count and refusal stand: a facilitator holding no place takes
 *    none of a group's places, and a group at its places is refused.
 * 7. ONE COUNT, READ BY EVERYBODY WHO READS A GROUP'S NUMBER: All groups'
 *    "Full", the run editor's group card, a one-week swap and a seat taken
 *    by a member, each at the edge, by the people who hold a place in the
 *    group, the same number the placing board says. ONE SIZE beside it: on an
 *    intake's run a group with an empty Places has the course's people in a
 *    group, on All groups, the card and the group's page as on the board; a
 *    combined form's run keeps its own number and "No limit". On an
 *    intake's run the group page's header says its Places row's number; on a
 *    combined form's run it counts the fellows and its line says a
 *    co-facilitator who holds a place is "counted with the facilitators",
 *    exactly as before.
 * 8. PUTTING SOMEBODY BACK: on an intake's run a group at its size asks the
 *    board's warning and goes on a yes, never refused for size; a track lead
 *    is asked nothing; a change inside the write is found there; a combined
 *    form's run refuses a full group exactly as before.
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
const { boardSizesOf, appointmentSizeWords } = await loadTs(join("lib", "courses", "staffMove", "size.ts"));
const { loadPlacingBoard } = await loadTs(join("lib", "applications", "intakes", "placing", "load.ts"));
const { loadRequestsPage } = await loadTs(join("lib", "courses", "requests", "load.ts"));
const { requestsWaitingOnRun } = await loadTs(join("lib", "courses", "requests", "home.ts"));
const { asksTheSize } = await loadTs(join("features", "courses", "moveRequest", "api.ts"));
const { default: RequestsList } = await loadTs(join("features", "courses", "requests", "RequestsList.tsx"));
const visitModel = await loadTs(join("lib", "courses", "visitRequest", "model.ts"));
const { default: ChangeGroupForm } = await loadTs(join("features", "courses", "moveRequest", "ChangeGroupForm.tsx"));
const { normalizeCourseRun } = await loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseEnrolment } = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const { groupCountOf, groupPlacesOf } = await loadTs(join("lib", "applications", "intakes", "placing", "size.ts"));
const { intakeGroupSizing } = await loadTs(join("lib", "applications", "intakes", "placing", "intakeRun.ts"));
const { loadGroupPage } = await loadTs(join("lib", "courses", "groupPage", "load.ts"));
const placesWords = await loadTs(join("lib", "courses", "placesAndName", "words.ts"));
const groupPageWords = await loadTs(join("lib", "courses", "groupPage", "words.ts"));
const { normalizeCourseGroup } = await loadTs(join("lib", "firestore", "courseGroups.ts"));
const { default: AdminCourseRunPage } = await loadTs(join("app", "(app)", "admin", "courses", "[courseId]", "runs", "[runId]", "page.tsx"));
const { loadAllGroups } = await loadTs(join("lib", "courses", "allGroups", "load.ts"));
const { anotherSessionPageFor } = await loadTs(join("lib", "courses", "visitRequest", "own.ts"));
const R = {
  move: await formRoute("programmes", "[programmeId]", "people", "[uid]", "move"),
  hold: await formRoute("programmes", "[programmeId]", "placing", "hold"),
  ask: await formRoute("programmes", "[programmeId]", "facilitators", "ask"),
  askTest: await formRoute("programmes", "[programmeId]", "facilitators", "ask", "test"),
  facilitators: await courseRoute("groups", "[groupId]", "facilitators"),
  askToMove: await courseRoute("runs", "[runId]", "requests", "move"),
  approve: await courseRoute("requests", "[requestId]", "move", "approve"),
  decline: await courseRoute("requests", "[requestId]", "move", "decline"),
  reply: await courseRoute("requests", "[requestId]", "move", "reply"),
  take: await courseRoute("requests", "[requestId]", "move", "take"),
  enrol: await courseRoute("runs", "[runId]", "enrol"),
  allocate: await courseRoute("runs", "[runId]", "allocate"),
  reinstate: await courseRoute("runs", "[runId]", "enrolments", "[uid]", "reinstate"),
  places: await formRoute("programmes", "[programmeId]", "groups", "[groupId]", "places"),
};

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = { ada: "Ada Finch", ben: "Ben Holt", eli: "Eli Shaw", fay: "Fay Wren", hal: "Hal Rook" };
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

/** Wed 17 Feb 2027 at noon: Group Mon met on Monday 15 February, its week 1; Group Thu meets on Thursday. */
const AFTER_WEEK_ONE = new Date("2027-02-17T12:00:00Z");
/** Fri 19 Feb 2027 at noon: both groups have met for week 1, so a move from Group Thu to Group Mon is from week 2. */
const AFTER_BOTH_MET = new Date("2027-02-19T12:00:00Z");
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

/** Start from the world on Wed 17 Feb 2027, or at `at`. */
function begin(over = {}, at = AFTER_WEEK_ONE) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: at });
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
const boardOf = async (who = "tess") => (await loadPlacingBoard(world.db, made.sessionOf(who), TERM, INTAKE, "all", new Date())).view;
/** Group Mon at a size of 2 as the board counts it: Eli and Fay, who hold places in it; Claudia facilitates it holding none, and is not counted. */
const MON_AT_ITS_SIZE = "Group Mon already has 2, the group size for this course.";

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

  test("one count for a group: beside the board's sentence the page and the group line count as the board does, the people who hold a place and not a facilitator with none", async () => {
    for (const who of ["zach", "tess"]) {
      // A group for 3 with Claudia facilitating, holding no place, and Eli and Fay: 2 of 3, room for Hal, nothing asked.
      begin({}, AFTER_BOTH_MET);
      world.db.poke(`courseGroups/${G.mon}`, { capacity: 3 });
      const roomy = await boardOf();
      assert.deepEqual([roomy.groups[G.mon].count, roomy.groups[G.mon].size, groupOf(G.mon).memberCount], [2, 3, 2], "the board's count is the run's seats: Claudia is not counted");
      assert.ok(roomy.groups[G.mon].members.some((member) => member.uid === "claudia" && member.facilitator), "and is still drawn in its card");
      const withRoom = await drawMove(who, "hal", G.mon);
      assert.ok(withRoom.includes("Group Mon · Mondays, 10am to 12pm · Room 1 · Claudia · 2 people"), `${who}: ${withRoom}`);
      assert.ok(!withRoom.includes("already has"), `${who}: no sentence, the group has room`);
      assert.ok(withRoom.includes("From week 2, Hal is in Group Mon, which then has 3."), `${who}: ${withRoom}`);
      assert.equal("sizeWarning" in (await preview(who, "hal", G.mon)).body.preview, false, who);
      // At a size of 2, as the board counts it: the same count beside the board's sentence.
      world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
      const board = await boardOf();
      assert.deepEqual([board.groups[G.mon].count, board.groups[G.mon].size], [2, 2]);
      const page = await drawMove(who, "hal", G.mon);
      assert.ok(page.includes(`· 2 people · ${MON_AT_ITS_SIZE}`), `${who}: ${page}`);
      assert.ok(!page.includes("· 3 people ·"), `${who}: never a count that takes in Claudia`);
      assert.ok(page.includes("From week 2, Hal is in Group Mon, which then has 3."), `${who}: ${page}`);
      const shown = await preview(who, "hal", G.mon);
      assert.equal(shown.status, 200, JSON.stringify(shown.body));
      assert.equal(shown.body.preview.sizeWarning, MON_AT_ITS_SIZE, who);
      assert.equal(shown.body.preview.lines[0].text, "From week 2, Hal is in Group Mon, which then has 3.", who);
      assert.equal(MON_AT_ITS_SIZE, placingWords.sizeBar("Group Mon", board.groups[G.mon].count, board.groups[G.mon].size).lead);
    }
  });

  test("a facilitator of the group who holds a place in another counts there, not here, on the move page as on the board", async () => {
    begin({}, AFTER_BOTH_MET);
    // Claudia facilitates Group Mon and holds a place in Group Thu, beside Hal.
    world.db.seed(`courseEnrolments/${SPRING}__claudia`, seat("claudia", G.thu));
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 2, memberCount: 2 });
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 3 });
    const board = await boardOf();
    assert.deepEqual([board.groups[G.mon].count, board.groups[G.thu].count], [2, 2], "Eli and Fay in Group Mon; Hal and Claudia in Group Thu");
    const page = await drawMove("tess", "eli", G.thu);
    assert.ok(page.includes("Group Thu · Thursdays, 2pm to 4pm · Room 2 · 2 people · Group Thu already has 2, the group size for this course."), page);
    const back = await drawMove("tess", "hal", G.mon);
    assert.ok(back.includes("· 2 people") && !back.includes("Group Mon already has"), `Group Mon has room by its people: ${back}`);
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

describe("2b. appointing a facilitator by hand on an intake's run: asked the board's size warning only when it places somebody, never refused for it", () => {
  const appoint = (who, groupId, uids, extra = {}, options = {}) => call(who, R.facilitators.POST, { groupId }, { body: { uids, ...extra }, course: true, ...options });
  const facilitatorsOf = (groupId) => groupOf(groupId).facilitatorUids;

  test("one who holds no place, named to a group at its size: nothing asked, nothing refused, and the count is as it was", async () => {
    for (const who of ["zach", "tess"]) {
      begin();
      const board = await boardOf();
      assert.deepEqual([board.groups[G.thu].count, board.groups[G.thu].size], [1, 1], "Group Thu is at its size");
      const saved = await appoint(who, G.thu, ["claudia"]);
      assert.equal(saved.status, 200, `${who}: ${JSON.stringify(saved.body)}`);
      assert.equal("placed" in saved.body, false, `${who}: nobody placed`);
      assert.deepEqual(facilitatorsOf(G.thu), ["claudia"], who);
      assert.equal(groupOf(G.thu).memberCount, 1, `${who}: no place made`);
      const after = await boardOf();
      assert.deepEqual([after.groups[G.thu].count, after.groups[G.thu].countLine], [1, "1 of 1"], `${who}: Claudia is drawn and not counted`);
      assert.deepEqual(after.groups[G.thu].members.map((member) => [member.uid, member.facilitator]), [["claudia", true], ["hal", false]], `${who}: drawn once each, facilitators first`);
      assert.equal(world.mail.length, 0, `${who}: an appointment by hand emails nobody`);
    }
  });

  test("one placed in the group already, named its facilitator at its size: nothing asked, counted once, drawn once", async () => {
    begin();
    const saved = await appoint("tess", G.thu, ["hal"]);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal("placed" in saved.body, false, "nobody placed: Hal sits there already");
    const board = await boardOf();
    assert.deepEqual([board.groups[G.thu].count, board.groups[G.thu].countLine], [1, "1 of 1"]);
    assert.deepEqual(board.groups[G.thu].members.map((member) => [member.uid, member.facilitator]), [["hal", true]], "a co-facilitator who holds a place, drawn once, as a facilitator");
  });

  test("one who holds a place and sits in no group: asked, then placed in it over its places, never told the group is full", async () => {
    for (const who of ["zach", "tess"]) {
      begin();
      const before = everything();
      const asked = await appoint(who, G.thu, ["ada"]);
      assert.deepEqual([asked.status, asked.body], [409, { error: AT_ITS_SIZE, warnings: ["size"] }], who);
      assert.equal(everything(), before, who);
      const yes = await appoint(who, G.thu, ["ada"], { warningsSeen: ["size"] });
      assert.equal(yes.status, 200, `${who}: ${JSON.stringify(yes.body)}`);
      assert.deepEqual(yes.body.placed, ["Ada Finch"], who);
      assert.equal(seatOf("ada").groupId, G.thu, who);
      assert.equal(groupOf(G.thu).memberCount, 2, `${who}: over its places, as the board warns and never blocks`);
      for (const answer of [asked, yes]) assert.ok(!JSON.stringify(answer.body).includes("People in groups"), `${who}: a tab an intake does not have is never named`);
    }
  });

  test("with room, or a warning said that no longer applies, nothing is asked of one the appointment places; a swap that adds nobody to the count asks nothing", async () => {
    // Ada holds a place and sits in no group: the appointment places her in Group Thu, which has room.
    for (const extra of [{}, { warningsSeen: ["size"] }]) {
      begin();
      world.db.poke(`courseGroups/${G.thu}`, { capacity: 5 });
      const saved = await appoint("tess", G.thu, ["ada"], extra);
      assert.equal(saved.status, 200, `${JSON.stringify(extra)}: ${JSON.stringify(saved.body)}`);
      assert.deepEqual(saved.body.placed, ["Ada Finch"], JSON.stringify(extra));
      assert.equal(seatOf("ada").groupId, G.thu, JSON.stringify(extra));
      assert.equal(groupOf(G.thu).memberCount, 2, JSON.stringify(extra));
    }
    // Group Mon at its size (Eli and Fay in its two places): putting Nadia in Claudia's place places nobody, so asks nothing.
    begin();
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    const swap = await appoint("tess", G.mon, ["nadia"]);
    assert.equal(swap.status, 200, JSON.stringify(swap.body));
    assert.deepEqual(facilitatorsOf(G.mon), ["nadia"]);
  });

  test("the sentence is the board's own for the group as the appointment's placements leave it", async () => {
    begin();
    const board = await boardOf();
    const thu = board.groups[G.thu];
    assert.equal(appointmentSizeWords(thu, 1), thu.sizeBar.lead, "one placed in a group at its size: the column's own bar");
    assert.equal(appointmentSizeWords(thu, 2), "Group Thu already has 2, over its size of 1.", "the last of two");
    assert.equal(appointmentSizeWords({ ...thu, size: 3 }, 2), null, "within its size");
    assert.equal(appointmentSizeWords(thu, 0), null, "naming facilitators places nobody, so asks nothing");
  });

  test("a change inside the appointment's own transaction is found there and asked about, nothing written", async () => {
    begin();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 2 });
    // Ben holds a place and sits in no group: the appointment places Ben in Group Thu, which has room as the board is read.
    // Somebody seats Ada in Group Thu's last place just as Ben is appointed.
    world.db.beforeCommit = () => {
      world.db.seed(`courseEnrolments/${SPRING}__ada`, seat("ada", G.thu));
      world.db.poke(`courseGroups/${G.thu}`, { memberCount: 2 });
    };
    const asked = await appoint("tess", G.thu, ["ben"]);
    assert.deepEqual([asked.status, asked.body], [409, { error: "Group Thu already has 2, the group size for this course.", warnings: ["size"] }]);
    assert.deepEqual(facilitatorsOf(G.thu), [], "nothing written");
    assert.equal(seatOf("ben"), undefined, "Ben is not placed");
  });

  test("a run's track lead, who cannot read the board, is asked nothing and refused nothing for size, placing somebody over it", async () => {
    begin();
    // Ben holds a learner's place in no group, and no row on the run's list the form wrote, so the track lead may appoint him.
    world.db.seed(`courseEnrolments/${SPRING}__ben`, seat("ben", ""));
    const batch = world.db.batch();
    batch.delete(world.db.collection("courseApplications").doc(`${SPRING}__ben`));
    await batch.commit();
    assert.deepEqual([groupOf(G.thu).memberCount, groupOf(G.thu).capacity], [1, 1], "Group Thu is at its size");
    const saved = await appoint("yusuf", G.thu, ["ben"]);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.placed, ["Ben Holt"]);
    assert.deepEqual(facilitatorsOf(G.thu), ["ben"]);
    assert.equal(seatOf("ben").groupId, G.thu);
    assert.equal(groupOf(G.thu).memberCount, 2, "over its places, with no question");
  });

  test("a list that is not one is refused before anything is written; everybody refused before is refused the same", async () => {
    begin();
    const before = everything();
    const bad = await appoint("tess", G.thu, ["claudia"], { warningsSeen: "size" });
    assert.equal(bad.status, 400, JSON.stringify(bad.body));
    for (const who of ["lloyd", "nadia", "claudia", "ada"]) assert.equal((await appoint(who, G.thu, ["claudia"], { warningsSeen: ["size"] })).status, 403, who);
    assert.equal((await appoint(null, G.thu, ["claudia"])).status, 401);
    assert.equal((await appoint("tess", G.thu, ["claudia"], { warningsSeen: ["size"] }, { viewAs: true })).status, 403, "a view-as session");
    assert.equal(everything(), before);
  });

  test("on a combined form's run a full group is refused as before, a warning said or not", async () => {
    begin();
    world.db.seed(`courseApplications/${RUN.agi}__ada`, { ...row("ada"), runId: RUN.agi, fromForm: { roundId: ROUND, programmeId: AGI } });
    // Group Monday with one place, taken.
    world.db.poke(`courseGroups/${GROUP.monday}`, { capacity: 1, memberCount: 1 });
    const monday = groupOf(GROUP.monday);
    const before = everything();
    const refusal = askWords.byHandFullWords("Ada Finch", monday.name.trim());
    for (const extra of [{}, { warningsSeen: ["size"] }, { warningsSeen: "anything" }]) {
      const refused = await appoint("zach", GROUP.monday, [...monday.facilitatorUids, "ada"], extra);
      assert.deepEqual([refused.status, refused.body], [409, { error: refusal }], JSON.stringify(extra));
    }
    assert.equal(everything(), before);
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
  const press = (action) => (who, requestId, body, options = {}) => call(who, R[action].POST, { requestId }, { body, course: true, ...options });
  const approve = press("approve");
  const requestIds = () => world.db.paths().filter((path) => path.startsWith("courseRequests/")).map((path) => path.slice("courseRequests/".length));
  const LEAD_DECIDES = "Your course’s lead or an admin decides.";
  /** A request to change group on Autumn's combined form, from somebody seated there. */
  const AUTUMN_REQUEST = "autumn-move-request";
  const seedAutumnRequest = () =>
    world.db.seed(`courseRequests/${AUTUMN_REQUEST}`, {
      kind: "move",
      status: "waiting",
      runId: RUN.agi,
      groupId: GROUP.monday,
      roundId: ROUND,
      programmeId: AGI,
      subjectUid: "amara",
      askedByUid: "amara",
      askedAt: new Date("2027-02-16T10:00:00Z"),
      reason: "Thursdays suit me better.",
      change: { toGroupId: GROUP.thursday },
      history: [],
    });

  test("a full group is offered with the warning pill Full and the line under it, chosen, and asked for; the form and the card say the lead decides too", async () => {
    begin();
    const page = await pageFor("eli");
    assert.equal(page.form.legend, requestWords.MOVE_TO, "no list of groups with a place, once a full one is in it");
    assert.equal(page.form.intro, `From the next week whose session hasn’t happened. ${LEAD_DECIDES} Your work, its feedback and your attendance come with you.`);
    assert.deepEqual(page.form.choices.map((choice) => [choice.groupId, choice.full === true, choice.detail]), [[G.thu, true, "Jubilee · Room 2"]]);
    const markup = renderToStaticMarkup(createElement(ChangeGroupForm, { runId: SPRING, form: page.form }));
    const html = text(markup);
    assert.ok(html.includes("Group Thu · Thursdays, 2pm to 4pm Full Jubilee · Room 2 Tick it and we’ll ask"), html);
    assert.match(markup, /<span class="chip sm warning"[^>]*>(?:<[^>]+>)*Full</, "the kit's own warning pill");
    assert.equal(requestWords.TICK_IT_AND_WE_ASK, "Tick it and we’ll ask");
    assert.equal(requestWords.FULL, "Full");
    assert.equal(requestWords.whoDecidesWords(true), LEAD_DECIDES);
    assert.equal(requestWords.whoDecidesWords(false), "An admin decides.");
    assert.equal(requestWords.CHANGE_GROUP_INTRO, "From the next week whose session hasn’t happened. An admin decides. Your work, its feedback and your attendance come with you.");
    const asked = await ask("eli", G.thu);
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.equal(requestIds().length, 1);
    const card = await changeGroupFor(world.db, { user: made.sessionOf("eli"), run: runOf(), enrolment: placeOf("eli"), now: new Date() });
    assert.equal(card.waiting.line, `You asked to move to Group Thu for good. ${LEAD_DECIDES}`);
  });

  test("with room in every group, the list and its words are as they always were", async () => {
    begin();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 3 });
    const page = await pageFor("eli");
    assert.equal(page.form.legend, requestWords.GROUPS_WITH_A_PLACE);
    assert.deepEqual(page.form.choices.map((choice) => [choice.groupId, "full" in choice, choice.detail]), [[G.thu, false, "Jubilee · Room 2 · 2 places left"]]);
  });

  test("full means what it means on the board: the people who hold a place, a facilitator with no place not counted", async () => {
    begin();
    const board = await boardOf();
    assert.deepEqual([board.groups[G.mon].count, board.groups[G.mon].size], [2, 4], "Eli and Fay, of 4; Claudia facilitates it holding no place");
    const roomy = await pageFor("hal");
    assert.deepEqual(roomy.form.choices.map((choice) => [choice.groupId, "full" in choice, choice.detail]), [[G.mon, false, "Jubilee · Room 1 · Claudia · 2 places left"]], "the board's places left");
    // A group for 3 with a facilitator who holds no place and two people: one place left, not full.
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 3 });
    const one = await pageFor("hal");
    assert.deepEqual(one.form.choices.map((choice) => [choice.groupId, "full" in choice, choice.detail]), [[G.mon, false, "Jubilee · Room 1 · Claudia · 1 place left"]]);
    assert.equal(one.form.legend, requestWords.GROUPS_WITH_A_PLACE);
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    const full = await pageFor("hal");
    assert.deepEqual(full.form.choices.map((choice) => [choice.groupId, choice.full === true, choice.detail]), [[G.mon, true, "Jubilee · Room 1 · Claudia"]]);
    assert.equal(full.form.legend, requestWords.MOVE_TO);
    const drawn = text(renderToStaticMarkup(createElement(ChangeGroupForm, { runId: SPRING, form: full.form })));
    assert.ok(drawn.includes("Full") && drawn.includes("Tick it and we’ll ask"), drawn);
  });

  test("a facilitator of a group who holds a place in another counts there for the member too, never here", async () => {
    begin();
    // Claudia facilitates Group Mon and holds a place in Group Thu, beside Hal.
    world.db.seed(`courseEnrolments/${SPRING}__claudia`, seat("claudia", G.thu));
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 2, memberCount: 2 });
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 3 });
    const board = await boardOf();
    assert.deepEqual([board.groups[G.mon].count, board.groups[G.thu].count], [2, 2]);
    const fromMon = await pageFor("eli");
    assert.deepEqual(fromMon.form.choices.map((choice) => [choice.groupId, choice.full === true]), [[G.thu, true]], "Group Thu full with Hal and Claudia");
  });

  test("the admin's approval is asked the board's sentence, writes nothing, and moves on yes", async () => {
    begin();
    assert.equal((await ask("eli", G.thu)).status, 200);
    world.mail.length = 0;
    const [id] = requestIds();
    const page = await loadMoveRequestPage(world.db, made.sessionOf("zach"), id, new Date(), boardSizesOf);
    assert.equal(page.view.approving.ok, true, JSON.stringify(page.view.approving));
    assert.equal(page.view.approving.preview.sizeWarning, AT_ITS_SIZE);
    assert.ok(page.view.asksFor.detail.endsWith("Full"), page.view.asksFor.detail);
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

  test("the request's page counts the group as the board does, beside the board's sentence", async () => {
    begin({}, AFTER_BOTH_MET);
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    assert.equal((await ask("hal", G.mon)).status, 200);
    const [id] = requestIds();
    const page = await loadMoveRequestPage(world.db, made.sessionOf("tess"), id, new Date(), boardSizesOf);
    assert.equal(page.view.approving.preview.sizeWarning, MON_AT_ITS_SIZE);
    assert.equal(page.view.approving.preview.lines[0].text, "From week 2, Hal is in Group Mon, which then has 3.");
    assert.ok(page.view.asksFor.detail.endsWith("Full"), `no place left by the board's count: ${page.view.asksFor.detail}`);
  });

  test("the course's lead finds it where they work, reads exactly what an admin reads, and approves it on a yes", async () => {
    begin();
    assert.equal((await ask("eli", G.thu)).status, 200);
    world.mail.length = 0;
    const [id] = requestIds();
    // Found: the Requests page (Home's count is its count) and the count on the intake's head and home.
    const list = await loadRequestsPage(world.db, made.sessionOf("tess"), new Date());
    assert.equal(list.status, "ok");
    assert.deepEqual(list.view.rows.filter((row) => row.kind === "move").map((row) => [row.id, row.subject.uid, row.state]), [[id, "eli", "waiting"]]);
    assert.equal(await requestsWaitingOnRun(world.db, made.sessionOf("tess"), SPRING), 1);
    const drawn = text(renderToStaticMarkup(createElement(RequestsList, { view: list.view, emailMe: null, emailMeTeam: null })));
    assert.ok(drawn.includes("Moves and visits") && drawn.includes("Change group for good"), drawn);
    // Read: what an admin is handed for this request, and nothing more.
    const theirs = await loadMoveRequestPage(world.db, made.sessionOf("tess"), id, new Date(), boardSizesOf);
    const admins = await loadMoveRequestPage(world.db, made.sessionOf("zach"), id, new Date(), boardSizesOf);
    assert.equal(theirs.status, "ok");
    assert.deepEqual(theirs.view, admins.view);
    assert.equal(theirs.view.canDecide, true);
    // Decided: asked the board's sentence, then moved on the yes, emailing what an admin's approval emails.
    const { weekNumber, emails } = theirs.view.approving.preview;
    const asked = await approve("tess", id, { weekNumber, emailCount: emails });
    assert.deepEqual([asked.status, asked.body], [409, { error: AT_ITS_SIZE, warnings: ["size"] }]);
    const yes = await approve("tess", id, { weekNumber, emailCount: emails, warningsSeen: ["size"] });
    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.equal(seatOf("eli").groupId, G.thu);
    assert.deepEqual([read(`courseRequests/${id}`).status, read(`courseRequests/${id}`).decidedByUid], ["approved", "tess"]);
    assert.equal(world.mail.length, emails, "the move's own emails, as an admin's approval sends");
  });

  test("the course's lead takes it, replies to it and declines it as an admin does", async () => {
    begin();
    assert.equal((await ask("eli", G.thu)).status, 200);
    world.mail.length = 0;
    const [id] = requestIds();
    const taken = await press("take")("tess", id, {});
    assert.deepEqual([taken.status, taken.body.handlingUid], [200, "tess"], JSON.stringify(taken.body));
    assert.equal(world.mail.length, 0, "taking it emails nobody");
    const replied = await press("reply")("tess", id, { reply: "Is Thursday the only day you can do?" });
    assert.equal(replied.status, 200, JSON.stringify(replied.body));
    assert.equal(world.mail.length, 1, "the person, as an admin's reply emails");
    const declined = await press("decline")("tess", id, { reply: "Group Thu is too big already." });
    assert.equal(declined.status, 200, JSON.stringify(declined.body));
    assert.deepEqual([read(`courseRequests/${id}`).status, read(`courseRequests/${id}`).decidedByUid], ["declined", "tess"]);
    assert.equal(world.mail.length, 2, "the person, as an admin's decline emails");
  });

  test("every other caller is refused as before: another course's lead, a reviewer, a facilitator, the track lead, the person, another member, nobody, a view-as session", async () => {
    begin();
    assert.equal((await ask("eli", G.thu)).status, 200);
    const [id] = requestIds();
    world.mail.length = 0;
    const before = everything();
    const bodies = { approve: { weekNumber: 2, emailCount: 2, warningsSeen: ["size"] }, decline: { reply: "No." }, reply: { reply: "Why?" }, take: {} };
    for (const [action, body] of Object.entries(bodies)) {
      for (const who of ["nadia", "lloyd", "claudia", "yusuf", "eli", "fay", "nobody"]) assert.equal((await press(action)(who, id, body)).status, 403, `${action}: ${who}`);
      assert.equal((await press(action)(null, id, body)).status, 401, `${action}: signed out`);
      assert.equal((await press(action)("tess", id, body, { viewAs: true })).status, 403, `${action}: a view-as session`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    for (const who of ["nadia", "lloyd", "claudia", "yusuf", "eli", "fay"]) {
      assert.equal((await loadMoveRequestPage(world.db, made.sessionOf(who), id, new Date())).status, "none", who);
      assert.equal(await requestsWaitingOnRun(world.db, made.sessionOf(who), SPRING), 0, who);
      const list = await loadRequestsPage(world.db, made.sessionOf(who), new Date());
      if (list.status === "ok") assert.equal(list.view.rows.filter((row) => row.kind === "move").length, 0, who);
    }
  });

  test("the lead of this course decides nothing on another course: a request on Autumn's combined form is refused, unlisted and uncounted", async () => {
    begin();
    seedAutumnRequest();
    const before = everything();
    for (const [action, body] of Object.entries({ approve: { weekNumber: 2, emailCount: 2 }, decline: { reply: "No." }, reply: { reply: "Why?" }, take: {} })) {
      assert.equal((await press(action)("tess", AUTUMN_REQUEST, body)).status, 403, action);
    }
    assert.equal(everything(), before);
    assert.equal((await loadMoveRequestPage(world.db, made.sessionOf("tess"), AUTUMN_REQUEST, new Date())).status, "none");
    assert.equal(await requestsWaitingOnRun(world.db, made.sessionOf("tess"), RUN.agi), 0);
    const list = await loadRequestsPage(world.db, made.sessionOf("tess"), new Date());
    assert.equal(list.view.rows.filter((row) => row.kind === "move").length, 0);
    assert.equal((await loadMoveRequestPage(world.db, made.sessionOf("zach"), AUTUMN_REQUEST, new Date())).status, "ok", "an admin reads it, as ever");
  });

  test("after a 409 that asks the size, the request's page says the sentence once, over the button", () => {
    assert.equal(asksTheSize({ ok: false, status: 409, body: { error: AT_ITS_SIZE, warnings: ["size"] }, error: AT_ITS_SIZE }), true);
    assert.equal(asksTheSize({ ok: false, status: 409, body: { error: "Something changed." }, error: "Something changed." }), false);
    assert.equal(asksTheSize({ ok: true, status: 200, body: { ok: true }, error: null }), false);
    const source = readFileSync(join(SRC, "features", "courses", "requests", "MoveRequestPage.tsx"), "utf8");
    assert.match(source, /setProblem\(sizeAskedNow \? null : answer\.error\)/, "the problem line is empty when the size was asked");
  });
});

// ---------------------------------------------------------------------------
// 6. A combined form's run, exactly as before
// ---------------------------------------------------------------------------

describe("6. a combined form's run answers exactly as before, the board's warnings named or not", () => {
  test("a press of the move naming warningsSeen under a term that is not per-course is refused whole, before anything else", async () => {
    begin();
    const before = everything();
    const body = { toGroupId: GROUP.thursday, weekNumber: 2, emailCount: 1, warningsSeen: ["size"] };
    for (const roundId of [ROUND, "no-such-term"]) {
      for (const who of ["zach", "fay"]) {
        const refused = await call(who, R.move.POST, { roundId, programmeId: AGI, uid: "amara" }, { body });
        assert.deepEqual([refused.status, refused.body.error], [400, moveWords.MOVE_REFUSAL.body], `${roundId}: ${who}`);
      }
      const junk = await call("zach", R.move.POST, { roundId, programmeId: AGI, uid: "amara" }, { body: { ...body, toGroupId: "", warningsSeen: "size" } });
      assert.deepEqual([junk.status, junk.body.error], [400, moveWords.MOVE_REFUSAL.body], `${roundId}: refused whole, as any field it does not know`);
    }
    // Under a per-course term the field is read, and the body's other checks speak.
    const intake = await call("tess", R.move.POST, about("eli"), { body: { ...body, toGroupId: G.thu, weekNumber: 0 } });
    assert.equal(intake.status, 400);
    assert.notEqual(intake.body.error, moveWords.MOVE_REFUSAL.body);
    assert.equal(everything(), before);
  });

  test("an approval naming warningsSeen on a combined form's run is refused whole, after the gate, as before", async () => {
    begin();
    world.db.seed("courseRequests/autumn-move-request", {
      kind: "move",
      status: "waiting",
      runId: RUN.agi,
      groupId: GROUP.monday,
      roundId: ROUND,
      programmeId: AGI,
      subjectUid: "amara",
      askedByUid: "amara",
      askedAt: new Date("2027-02-16T10:00:00Z"),
      reason: "Thursdays suit me better.",
      change: { toGroupId: GROUP.thursday },
      history: [],
    });
    const before = everything();
    for (const warningsSeen of [["size"], [], "size"]) {
      const refused = await call("zach", R.approve.POST, { requestId: "autumn-move-request" }, { body: { weekNumber: 2, emailCount: 1, warningsSeen }, course: true });
      assert.deepEqual([refused.status, refused.body.error], [400, visitModel.REPLY_REFUSAL.body], JSON.stringify(warningsSeen));
    }
    // Anybody who does not decide it is refused by the gate first, as ever.
    assert.equal((await call("tess", R.approve.POST, { requestId: "autumn-move-request" }, { body: { weekNumber: 2, emailCount: 1, warningsSeen: ["size"] }, course: true })).status, 403);
    assert.equal(everything(), before);
    const plain = await call("zach", R.approve.POST, { requestId: "autumn-move-request" }, { body: { weekNumber: 2, emailCount: 1 }, course: true });
    assert.notEqual(plain.body.error, visitModel.REPLY_REFUSAL.body, "without the field the body is read as ever");
  });
});

describe("6b. a combined form's run keeps its own count and its own refusal", () => {
  const onAutumn = (uid) => world.db.seed(`courseApplications/${RUN.agi}__${uid}`, { ...row(uid), runId: RUN.agi, fromForm: { roundId: ROUND, programmeId: AGI } });
  const allocateOn = (placements) => call("zach", R.allocate.POST, { runId: RUN.agi }, { body: { placements }, course: true });

  test("Claudia facilitates Group Monday holding no place: its one place goes to the first person, and the second is refused as full, as before", async () => {
    begin();
    onAutumn("ada");
    onAutumn("ben");
    world.db.poke(`courseGroups/${GROUP.monday}`, { capacity: 1, memberCount: 0 });
    assert.deepEqual(groupOf(GROUP.monday).facilitatorUids, ["claudia"]);
    const first = await allocateOn([{ uid: "ada", groupId: GROUP.monday }]);
    assert.deepEqual([first.status, first.body.placed, first.body.rejected], [200, 1, []], JSON.stringify(first.body));
    const second = await allocateOn([{ uid: "ben", groupId: GROUP.monday }]);
    assert.deepEqual([second.status, second.body.placed, second.body.rejected], [200, 0, [{ uid: "ben", reason: "group-full" }]], JSON.stringify(second.body));
    assert.equal(groupOf(GROUP.monday).memberCount, 1);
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

// ---------------------------------------------------------------------------
// 7. One count, read by everybody who reads a group's number
// ---------------------------------------------------------------------------

describe("7. one count for a group: the people who hold a place in it, wherever its number is read", () => {
  const runOf = () => normalizeCourseRun(SPRING, read(`courseRuns/${SPRING}`));
  const allGroupsRow = async (who, groupId) => (await loadAllGroups(world.db, { run: runOf(), viewer: made.sessionOf(who), now: new Date() })).rows.find((row) => row.id === groupId);

  test("All groups: a group for 3 with a facilitator holding no place and two people is not Full; a third makes it Full; the board says the same number", async () => {
    for (const who of ["zach", "tess"]) {
      begin();
      world.db.poke(`courseGroups/${G.mon}`, { capacity: 3 });
      const before = await allGroupsRow(who, G.mon);
      assert.equal(before.people, "2 of 3", `${who}: Claudia facilitates it holding no place`);
      assert.equal(before.facilitators, "Claudia Reyes", `${who}: and is named on the row`);
      assert.equal((await boardOf()).groups[G.mon].count, 2, who);
      world.db.seed(`courseEnrolments/${SPRING}__ada`, seat("ada", G.mon));
      world.db.poke(`courseGroups/${G.mon}`, { memberCount: 3 });
      const after = await allGroupsRow(who, G.mon);
      assert.equal(after.people, "3 of 3 · Full", who);
      assert.deepEqual([(await boardOf()).groups[G.mon].count, (await boardOf()).groups[G.mon].countLine], [3, "3 of 3"], who);
    }
  });

  test("the run editor's group card says the board's number: the people who hold a place, never a facilitator with none", async () => {
    begin();
    const card = readFileSync(join(SRC, "features", "courses", "GroupEditor.tsx"), "utf8");
    assert.match(card, /const placed = groupCountOf\(\{ memberCount: group\.memberCount \}\);/, "the card asks the one count");
    assert.match(card, /\{placed\}\s*\{size !== null \? `\/\$\{size\}` : ""\} placed/, "and prints it as \"N/M placed\", M the group's size (section 7b)");
    const equal = async (label) => {
      const board = await boardOf();
      for (const id of [G.mon, G.thu]) assert.equal(groupCountOf({ memberCount: groupOf(id).memberCount }), board.groups[id].count, `${label}: ${id}`);
    };
    await equal("as seeded: Claudia facilitates Group Mon holding no place");
    // Claudia named on Group Thu too, still holding no place: neither number moves.
    world.db.poke(`courseGroups/${G.thu}`, { facilitatorUids: ["claudia"] });
    await equal("a facilitator of both groups with no place");
    // Ada placed in Group Mon through the board's own route; Claudia, who holds a place in neither, named on both.
    const placed = await call("tess", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "ada", groupId: G.mon }] }, course: true });
    assert.deepEqual([placed.status, placed.body.placed], [200, 1], JSON.stringify(placed.body));
    await equal("a third person placed");
    // Hal, who sits in Group Thu, named its facilitator: counted once.
    world.db.poke(`courseGroups/${G.thu}`, { facilitatorUids: ["claudia", "hal"] });
    await equal("a co-facilitator who holds a place");
  });

  test("a one-week swap, which needs nobody's approval, offers a group for 3 with a facilitator holding no place and two people, and not one at 2", async () => {
    begin({}, AFTER_BOTH_MET);
    const formOf = async () =>
      anotherSessionPageFor(world.db, { user: made.sessionOf("hal"), run: runOf(), enrolment: normalizeCourseEnrolment(`${SPRING}__hal`, seatOf("hal")), now: new Date(), viewingAs: true });
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 3 });
    const roomy = await formOf();
    assert.ok(roomy?.form, JSON.stringify(roomy));
    const mon = roomy.form.choices.find((choice) => choice.groupId === G.mon);
    assert.equal(mon.full, false, JSON.stringify(mon));
    assert.ok(mon.detail.includes("1 place left"), mon.detail);
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    const full = (await formOf()).form.choices.find((choice) => choice.groupId === G.mon);
    assert.equal(full.full, true, "full by the people who hold a place, and not choosable");
  });

  test("taking a seat by oneself: a facilitator with no place takes none of a group's places", async () => {
    begin();
    world.db.poke(`courseRuns/${SPRING}`, { enrolMode: "open", applicationsOpenAt: null, applicationsCloseAt: null });
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 3 });
    const taken = await call("ada", R.enrol.POST, { runId: SPRING }, { body: { groupId: G.mon }, course: true });
    assert.equal(taken.status, 200, JSON.stringify(taken.body));
    assert.equal(seatOf("ada").groupId, G.mon);
    assert.equal(groupOf(G.mon).memberCount, 3);
    assert.equal((await boardOf()).groups[G.mon].count, 3, "the board's number is the same");
    const refused = await call("ben", R.enrol.POST, { runId: SPRING }, { body: { groupId: G.mon }, course: true });
    assert.deepEqual([refused.status, refused.body.error], [409, "Group Mon is full. Pick another session, or email the team and we'll let you know if a place opens up."]);
  });
});

// ---------------------------------------------------------------------------
// 7b. One size beside the one count
// ---------------------------------------------------------------------------

describe("7b. a group's size beside its count: on an intake's run an empty Places is the course's people in a group, everywhere the number is read", () => {
  const runOf = (runId = SPRING) => normalizeCourseRun(runId, read(`courseRuns/${runId}`));
  const allGroupsRow = async (groupId, runId = SPRING) =>
    (await loadAllGroups(world.db, { run: runOf(runId), viewer: made.sessionOf("zach"), now: new Date() })).rows.find((row) => row.id === groupId);
  const pageOf = (groupId, viewer = "admin", viewerUid = "zach", runId = SPRING) =>
    loadGroupPage(world.db, { run: runOf(runId), group: normalizeCourseGroup(groupId, groupOf(groupId)), viewer, viewerUid, now: new Date() });
  /** Group Mon with no number of its own, on a course whose people in a group is 3. */
  const emptyPlaces = (peoplePerGroup = 3) => {
    begin();
    world.db.poke(settingsPath(INTAKE), { peoplePerGroup });
    world.db.poke(`courseGroups/${G.mon}`, { capacity: null });
  };

  test("All groups: 2 of 3, then 3 of 3 · Full, the board's own numbers; with the course's people in a group unset, 15", async () => {
    emptyPlaces();
    assert.equal((await allGroupsRow(G.mon)).people, "2 of 3", "Claudia facilitates it holding no place");
    assert.equal((await boardOf()).groups[G.mon].countLine, "2 of 3");
    world.db.seed(`courseEnrolments/${SPRING}__ada`, seat("ada", G.mon));
    world.db.poke(`courseGroups/${G.mon}`, { memberCount: 3 });
    assert.equal((await allGroupsRow(G.mon)).people, "3 of 3 · Full");
    const board = await boardOf();
    assert.deepEqual([board.groups[G.mon].countLine, board.groups[G.mon].left], ["3 of 3", "0 places left"]);
    world.db.poke(settingsPath(INTAKE), { peoplePerGroup: null });
    assert.equal((await allGroupsRow(G.mon)).people, "3 of 15");
    assert.equal((await boardOf()).groups[G.mon].countLine, "3 of 15");
  });

  test("a combined form's run: All groups as today, a facilitator holding no place not counted, and a group with no number of its own reads its count alone", async () => {
    begin();
    // Group Monday on Autumn's run: Claudia facilitates it holding no place; 8 places.
    assert.equal((await allGroupsRow(GROUP.monday, RUN.agi)).people, "0 of 8");
    world.db.seed(`courseEnrolments/${RUN.agi}__ada`, { ...seat("ada", GROUP.monday), runId: RUN.agi });
    world.db.poke(`courseGroups/${GROUP.monday}`, { memberCount: 1 });
    assert.equal((await allGroupsRow(GROUP.monday, RUN.agi)).people, "1 of 8");
    world.db.poke(`courseGroups/${GROUP.monday}`, { capacity: null });
    assert.equal((await allGroupsRow(GROUP.monday, RUN.agi)).people, "1", "no limit there, as before");
    assert.equal(await intakeGroupSizing(world.db, RUN.agi), null, "no intake names Autumn's run");
  });

  test("the run editor's card: its page hands the intake's people in a group to the card, so N/M placed is the board's; nothing on a combined form's run", async () => {
    emptyPlaces();
    world.user = made.sessionOf("zach");
    const element = await AdminCourseRunPage({ params: Promise.resolve({ courseId: "c", runId: SPRING }) });
    assert.deepEqual(element.props.groupSizing, { peoplePerGroup: 3 });
    const board = await boardOf();
    for (const id of [G.mon, G.thu]) {
      const group = normalizeCourseGroup(id, groupOf(id));
      assert.deepEqual(
        [groupCountOf({ memberCount: group.memberCount }), groupPlacesOf(group, element.props.groupSizing)],
        [board.groups[id].count, board.groups[id].size],
        `${id}: the card's N/M is the board's`,
      );
    }
    const autumn = await AdminCourseRunPage({ params: Promise.resolve({ courseId: "c", runId: RUN.agi }) });
    assert.equal(autumn.props.groupSizing, null);
    const card = readFileSync(join(SRC, "features", "courses", "GroupEditor.tsx"), "utf8");
    assert.match(card, /const size = groupPlacesOf\(group, groupSizing\);/);
    assert.match(card, /\{placed\}\s*\{size !== null \? `\/\$\{size\}` : ""\} placed/, "N/M placed, M the board's size");
    assert.match(card, /placesWords\(group\.capacity, courseGroupSizeOf\(groupSizing\)\)/, "its Places in words never says no limit on an intake's run");
  });

  test("the group's page: an empty Places reads the course's size, never no limit, and its header says its Places row's number", async () => {
    emptyPlaces();
    const page = await pageOf(G.mon);
    assert.deepEqual([page.places.capacity, page.places.courseSize, page.places.inGroup, page.peopleInGroup], [null, 3, 2, 2]);
    assert.equal(placesWords.placesRowWords(page.places.capacity, page.places.inGroup, page.places.courseSize), "3 places, the group size for this course · 2 in the group");
    assert.equal(
      placesWords.placesHint("Group Mon", page.places, page.places.noLimitAllowed, page.places.courseSize),
      "Leave it empty for the group size for this course, 3. Group Mon has 2 people in it, so it can’t be fewer than 2.",
    );
    assert.equal(placesWords.placesWords(4, 3), "4 places", "a number of its own is said as it is");
    // Hal, who sits in Group Thu, named its facilitator: counted in the header as on its Places row, listed with the facilitators.
    world.db.poke(`courseGroups/${G.thu}`, { facilitatorUids: ["hal"] });
    const thu = await pageOf(G.thu);
    assert.deepEqual([thu.countsEveryPlace, thu.peopleInGroup, thu.places.inGroup, thu.peopleCount], [true, 1, 1, 0], "the header and the Places row say 1; the week's table lists nobody but its facilitator");
    assert.deepEqual([thu.facilitatorNames, thu.facilitatorsWithPlaces], [["Hal Rook"], ["Hal"]], "listed in the header, and named as the page names people");
    assert.equal(groupPageWords.facilitatorsApartLine(thu.facilitatorsWithPlaces, thu.countsEveryPlace), "Hal holds a place too, and is listed with the facilitators.");
    assert.equal(groupPageWords.groupPeopleWords(thu.peopleInGroup), "1 person");
    // Hal's account no longer approved: the header still counts the place, lists no facilitator, and the line names nobody it does not list.
    world.db.poke("users/hal", { role: "rejected" });
    const lapsed = await pageOf(G.thu);
    assert.deepEqual([lapsed.peopleInGroup, lapsed.facilitatorNames, lapsed.facilitatorsWithPlaces], [1, [], []]);
  });

  test("a combined form's group page reads exactly as before: a co-facilitator who holds a place is left out of the header's count and counted with the facilitators", async () => {
    begin();
    // Group Monday on Autumn's run: Claudia facilitates it holding no place; Ada and Eli placed in it, and Hal placed in it and named its facilitator too.
    for (const uid of ["ada", "eli", "hal"]) world.db.seed(`courseEnrolments/${RUN.agi}__${uid}`, { ...seat(uid, GROUP.monday), runId: RUN.agi });
    world.db.poke(`courseGroups/${GROUP.monday}`, { facilitatorUids: ["claudia", "hal"], memberCount: 3 });
    const page = await pageOf(GROUP.monday, "admin", "zach", RUN.agi);
    assert.deepEqual(
      [page.countsEveryPlace, page.places.courseSize, page.places.inGroup, page.peopleCount, page.peopleInGroup],
      [false, null, 3, 2, 2],
      "its Places row counts Hal's place, and its header the fellows, as before",
    );
    assert.equal(groupPageWords.groupPeopleWords(page.peopleInGroup), "2 people");
    assert.deepEqual(page.facilitatorsWithPlaces, ["Hal"]);
    assert.equal(groupPageWords.facilitatorsApartLine(page.facilitatorsWithPlaces, page.countsEveryPlace), "Hal holds a place too, and is counted with the facilitators.");
    assert.equal(groupPageWords.facilitatorsApartLine(["Claudia", "Hal"], false), "Claudia and Hal hold places too, and are counted with the facilitators.");
    // Hal's account no longer approved: named in the line there all the same, as before.
    world.db.poke("users/hal", { role: "rejected" });
    assert.deepEqual((await pageOf(GROUP.monday, "admin", "zach", RUN.agi)).facilitatorsWithPlaces, ["Hal"]);
  });

  test("emptying a group's Places on an intake's run says it takes the course's size, in the sentence and in History; a combined form's says no limit, as before", async () => {
    emptyPlaces();
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 4 });
    const emptied = await call("tess", R.places.PUT, { roundId: TERM, programmeId: INTAKE, groupId: G.mon }, { body: { places: null } });
    assert.equal(emptied.status, 200, JSON.stringify(emptied.body));
    assert.equal(emptied.body.message, "Group Mon now takes the group size for this course. Nobody was emailed.");
    assert.equal(groupOf(G.mon).capacity, null);
    const history = world.db.paths().filter((path) => path.startsWith("courseAudit/")).map((path) => JSON.stringify(read(path)));
    assert.ok(history.some((row) => row.includes("Changed the places from 4 to the group size for this course.")), history.join("\n"));
    assert.equal(placesWords.placesSavedWords("Group B", null), "Group B now has no limit. Nobody was emailed.");
    assert.equal(placesWords.placesHistoryWords(8, null), "Changed the places from 8 to no limit.");
    assert.equal(placesWords.placesHint("Group B", { inGroup: 0, heldSeats: 0 }), "Leave it empty for no limit.");
    assert.equal(placesWords.placesWords(null), "No limit");
  });
});

// ---------------------------------------------------------------------------
// 8. Putting somebody back
// ---------------------------------------------------------------------------

describe("8. putting somebody back in the group they left: on an intake's run asked the board's size warning, never refused for it", () => {
  const putBack = (who, uid, body, runId = SPRING) => call(who, R.reinstate.POST, { runId, uid }, { body, course: true });
  /** Ada signed up by herself into Group Thu and gave it up; Group Thu holds Hal, at its size of 1. */
  const leftThu = () => {
    begin();
    world.db.seed(`courseEnrolments/${SPRING}__ada`, seat("ada", G.thu, { status: "withdrawn", selfEnrolled: true }));
  };

  test("at its size, asked the board's sentence, nothing written; the same press saying it was shown puts her back over its places, as the admin and as the lead", async () => {
    for (const who of ["zach", "tess"]) {
      leftThu();
      const before = everything();
      const asked = await putBack(who, "ada");
      assert.deepEqual([asked.status, asked.body], [409, { error: AT_ITS_SIZE, warnings: ["size"] }], who);
      assert.equal(everything(), before, `${who}: nothing written`);
      const yes = await putBack(who, "ada", { warningsSeen: ["size"] });
      assert.equal(yes.status, 200, `${who}: ${JSON.stringify(yes.body)}`);
      assert.deepEqual([seatOf("ada").status, seatOf("ada").groupId, groupOf(G.thu).memberCount], ["active", G.thu, 2], who);
      assert.equal(world.mail.length, 0, `${who}: putting somebody back emails nobody`);
    }
  });

  test("with room nothing is asked; a list that is not one is refused before anything is written", async () => {
    leftThu();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 3 });
    const before = everything();
    const bad = await putBack("tess", "ada", { warningsSeen: "size" });
    assert.equal(bad.status, 400, JSON.stringify(bad.body));
    assert.equal(everything(), before);
    const saved = await putBack("tess", "ada");
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(seatOf("ada").status, "active");
  });

  test("a run's track lead, who cannot read the board, is asked nothing and refused nothing for size", async () => {
    begin();
    // Ben signed up by himself (no row on the run's list) into Group Thu and gave it up.
    world.db.seed(`courseEnrolments/${SPRING}__ben`, seat("ben", G.thu, { status: "withdrawn", selfEnrolled: true }));
    const batch = world.db.batch();
    batch.delete(world.db.collection("courseApplications").doc(`${SPRING}__ben`));
    await batch.commit();
    const saved = await putBack("yusuf", "ben");
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual([seatOf("ben").status, groupOf(G.thu).memberCount], ["active", 2], "over its places, with no question");
  });

  test("a change inside the write is found there and asked about, nothing written", async () => {
    leftThu();
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 2 });
    // Somebody seats Ben in Group Thu's last place just as Ada is put back.
    world.db.beforeCommit = () => {
      world.db.seed(`courseEnrolments/${SPRING}__ben`, seat("ben", G.thu));
      world.db.poke(`courseGroups/${G.thu}`, { memberCount: 2 });
    };
    const asked = await putBack("tess", "ada");
    assert.deepEqual([asked.status, asked.body], [409, { error: "Group Thu already has 2, the group size for this course.", warnings: ["size"] }]);
    assert.equal(seatOf("ada").status, "withdrawn", "nothing written");
  });

  test("a combined form's run refuses a full group exactly as before, a warning said or not", async () => {
    begin();
    world.db.seed(`courseEnrolments/${RUN.agi}__ada`, { ...seat("ada", GROUP.monday, { status: "withdrawn", selfEnrolled: true }), runId: RUN.agi });
    world.db.poke(`courseGroups/${GROUP.monday}`, { capacity: 1, memberCount: 1 });
    const before = everything();
    for (const body of [undefined, { warningsSeen: ["size"] }, { warningsSeen: "anything" }]) {
      const refused = await putBack("zach", "ada", body, RUN.agi);
      assert.deepEqual(
        [refused.status, refused.body.error],
        [409, "Monday evening is full. Pick another session, or email the team and we'll let you know if a place opens up."],
        JSON.stringify(body),
      );
    }
    assert.equal(everything(), before);
  });

  test("the terms that say which intake names the run cannot be read: the route's own sentence, nothing written, on either kind of run", async (t) => {
    t.mock.method(console, "error", () => {});
    for (const runId of [SPRING, RUN.agi]) {
      leftThu();
      world.db.seed(`courseEnrolments/${RUN.agi}__ada`, { ...seat("ada", GROUP.monday, { status: "withdrawn", selfEnrolled: true }), runId: RUN.agi });
      const before = everything();
      const collection = world.db.collection.bind(world.db);
      const broken = t.mock.method(world.db, "collection", (path) => {
        if (path === "admissionRounds") throw new Error("the terms could not be read");
        return collection(path);
      });
      const failed = await putBack("zach", "ada", { warningsSeen: ["size"] }, runId);
      broken.mock.restore();
      assert.deepEqual([failed.status, failed.body], [500, { error: "Couldn't put them back on the course." }], runId);
      assert.equal(everything(), before, `${runId}: nothing written`);
    }
  });
});
