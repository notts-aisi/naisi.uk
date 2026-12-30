/**
 * THE GROUP EMAIL THAT TAKES AN ANSWER, AT THE PRESS (run via `npm test`).
 *
 * On a run an intake names, Send groups writes the group email that takes an
 * answer for somebody whose place came from an offer that named no group and
 * who said yes to it, unless they facilitate the group they sit in; everybody
 * else gets the email they always got. Run for real (no stubbed choice)
 * against an in-memory world of Spring 2027's AGI Strategy intake. Held here:
 *
 * 1. THE SEAT'S THREE FIELDS, read present, absent and malformed, and the two
 *    questions asked of them. 1b: the facts the choice needs, handed on for
 *    each way a place is reached, from reads the placing board already makes.
 * 2. THE CHOICE for every way a place is reached; the email's words exactly,
 *    for a room and its campus, an online group and a room nobody may print;
 *    what stops its writer.
 * 3. THE PEOPLE'S LOOP: the email that asks carries no note and no "Can you
 *    make this time?"; the group's own email keeps both.
 * 4. ONE PRESS, ONE PERSON OF EACH KIND: who gets which email, the stored
 *    seats and the day kept on the intake, the pushes, and the day refused
 *    when missing or gone. 4b: "Who has joined" waits for the yes.
 * 5. THE TEST AND THE PREVIEW: one email of each kind, each from its own
 *    sender, for an admin and for the intake's lead; the preview names both
 *    kinds; the dialog's lines.
 * 6. A RUN NO INTAKE NAMES: pressed with the new code, exactly today's emails,
 *    pushes and seats.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { KEPT_STAND_IN } from "./lib/keptStandIn.mjs";
import { GROUPS_OUT, INTAKE, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, GRID, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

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
const made = makeWorld("__intakeGroupEmail", [
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/navigation", "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });"],
  // The menu's Review N, which the Offers view counts, is a kept read: the minute cache stood in.
  KEPT_STAND_IN,
]);
const { world, reset, loadTs, call, courseRoute, formRoute, everything } = made;

const R = {
  remove: await courseRoute("runs", "[runId]", "enrolments", "[uid]", "remove"),
  allocate: await courseRoute("runs", "[runId]", "allocate"),
  enrol: await courseRoute("runs", "[runId]", "enrol"),
  publish: await courseRoute("runs", "[runId]", "allocation", "publish"),
  test: await courseRoute("runs", "[runId]", "allocation", "publish", "test"),
  preview: await courseRoute("runs", "[runId]", "allocation", "publish", "preview"),
  board: await courseRoute("runs", "[runId]", "allocation"),
  ask: await formRoute("intakes", "[intakeId]", "application", "group", "ask"),
  decide: await formRoute("programmes", "[programmeId]", "decide", "different-group"),
  // ADDED: Remind of a group answer sends this email again (tests/intake-group-chase.test.mjs holds the rest of it).
  remind: await formRoute("programmes", "[programmeId]", "decide", "remind"),
};
const enrolments = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const intakeLib = await loadTs(join("lib", "courses", "sendGroups", "intake.ts"));
const loader = await loadTs(join("lib", "applications", "intakes", "placing", "load.ts"));
const reader = await loadTs(join("lib", "applications", "intakes", "whenFree", "read.ts"));
const choose = await loadTs(join("lib", "courses", "sendGroups", "choose.ts"));
const answer = await loadTs(join("lib", "courses", "sendGroups", "answerEmail.ts"));
const plan = await loadTs(join("lib", "courses", "allocationPublish.ts"));
const sendWords = await loadTs(join("lib", "applications", "intakes", "placing", "sendWords.ts"));
const sendGroups = await loadTs(join("features", "applications", "groups", "SendGroups.tsx"));
const askStore = await loadTs(join("lib", "applications", "intakes", "apply", "groupAskStore.ts"));
const mine = await loadTs(join("lib", "applications", "intakes", "apply", "mine.ts"));
const ASK_PARAMS = { roundId: TERM, intakeId: INTAKE };
const DECIDE_PARAMS = { roundId: TERM, programmeId: INTAKE };
/** "You’ve moved", as the press words it for Ola moved from Group Mon to Group Wed, read as text. */
const MOVED_TEXT =
  "Hi Ola, You’re in Group Wed now. You’ll meet on Wednesdays at 6pm in Room 2, from Wed 17 Feb. Sessions last 2 hours. Claudia and Sian are your facilitators. You’re no longer in Group Mon, so you don’t need to go to its sessions. Your group meets on Jubilee campus. Can you make this time most weeks? Tell us on your programme page. If you’ll miss the odd week, say which and whoever runs your sessions will know. If you can’t make most weeks, say why and which other times would work, and we’ll do our best to move you to another group. You keep your place either way. You can also email ai-safety@uonsu.com . Yes Most weeks, not all No, I need a different time Tess AGI Strategy lead, NAISI";
/** The id of the person's newest ask on the run. */
const askIdOf = (uid) =>
  world.db
    .paths()
    .filter((path) => path.startsWith("courseRequests/") && world.db.read(path).subjectUid === uid)
    .map((path) => path.split("/")[1])
    .sort((a, b) => (world.db.read(`courseRequests/${b}`).askedAt?.getTime?.() ?? 0) - (world.db.read(`courseRequests/${a}`).askedAt?.getTime?.() ?? 0))[0];
/** An ask as its closing write left it: its status, the last line of its history, and who that line names. */
const closedBy = (id) => {
  const stored = world.db.read(`courseRequests/${id}`);
  return [stored.status, stored.history.at(-1).what, stored.history.at(-1).byUid];
};
/** Nothing of an old ask is left: their own page asks about their group with no ask open, no ask waits on the run, and a new one is taken. */
async function noAskLeft(uid) {
  const page = await mine.loadOwnApplicationPage(world.db, { uid, email: `${uid}@example.com`, role: "member", displayName: PEOPLE[uid] }, TERM, INTAKE, new Date());
  assert.deepEqual([page.outcome.group?.state, page.outcome.group?.asking], ["asked", null]);
  assert.equal((await askStore.openGroupAsksOn(world.db, SPRING, [uid])).size, 0);
  assert.equal((await call(uid, R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.wed] } })).status, 200, "a new ask is taken");
}

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = { ola: "Ola Hart", pip: "Pip Rowe", quin: "Quin Lake", sian: "Sian Ward", uma: "Uma Reid" };
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

const NOW = new Date("2027-01-20T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const SPRING = RUN.agiSpring;
const G = { mon: "agi-spring-mon__grp00081", wed: "agi-spring-wed__grp00082" };
const RUN_PARAMS = { runId: SPRING };
const DAY = "2027-02-11";
const PAGE = `/applications/${TERM}/${INTAKE}`;
const slot = (weekday, startTimeLocal, location) => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });
const EVENINGS = week({ 1: [["17:00", "21:00"]], 3: [["17:00", "21:00"]] });
const saved = (usual, main) => ({ grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus: main, weekdayCampuses: [], weekendCampuses: [main] });
const at = (iso) => new Date(iso);

/** Each person's own application on the intake: how they came to hold their place. */
const APPS = {
  /** An offer that named no group, said yes to: asked to accept their group. */
  offer: () => ({
    via: "form",
    result: { outcome: "accept", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT },
    reply: { answer: "coming", at: at("2026-12-03T10:00:00Z"), reason: "" },
  }),
  /** A place given by hand: it asks for no answer. */
  hand: () => ({
    via: "hand",
    addedByUid: "tess",
    result: { outcome: "accept", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: null },
    reply: null,
  }),
  /** An invitation, accepted. */
  invitation: () => ({
    via: "form",
    result: { outcome: "invitation", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: null },
    reply: { answer: "accepted", at: at("2026-12-03T10:00:00Z"), reason: "" },
  }),
};
const intakeApp = (uid, how) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}@example.com`,
  displayName: PEOPLE[uid],
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: at("2026-12-01T10:00:00Z"),
  afterDeadline: false,
  createdAt: at("2026-12-01T10:00:00Z"),
  updatedAt: at("2026-12-02T10:00:00Z"),
  ...APPS[how](),
});
const seat = (uid, groupId) => ({ runId: SPRING, uid, courseId: "c", groupId, status: "active", role: "learner" });
const row = (uid, runId = SPRING) => ({
  runId,
  courseId: "c",
  uid,
  displayName: PEOPLE[uid],
  status: "accepted",
  fromForm: runId === SPRING ? { roundId: TERM, programmeId: INTAKE } : null,
  createdAt: at("2026-12-02T10:00:00Z"),
  updatedAt: at("2026-12-02T10:00:00Z"),
});

/**
 * Two groups at Jubilee, each two hours with a room, Claudia facilitating
 * both, and Sian also facilitating Wednesdays. Ola (an offer, said yes) and
 * Pip (a place by hand) on Mondays; Quin (an invitation, accepted) and Sian
 * (an offer, said yes, facilitating the group she sits in) on Wednesdays.
 * `people` leaves somebody out of the seed altogether.
 */
function seed({ people = ["ola", "pip", "quin", "sian"], over = {} } = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", groupsGoOutOn: GROUPS_OUT });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group Mon", session: slot(1, "18:00", "Room 1"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null });
  base[`courseGroups/${G.wed}`] = groupDoc({ runId: SPRING, name: "Group Wed", session: slot(3, "18:00", "Room 2"), campus: "jubilee", facilitatorUids: ["claudia", "sian"], capacity: null });
  const how = { ola: "offer", pip: "hand", quin: "invitation", sian: "offer", uma: "offer" };
  const where = { ola: G.mon, pip: G.mon, quin: G.wed, sian: G.wed, uma: G.mon };
  for (const uid of Object.keys(PEOPLE)) base[`users/${uid}`] = userDoc(CAST[uid]);
  for (const uid of people) {
    base[appPath(uid)] = intakeApp(uid, how[uid]);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
    base[`availability/${uid}`] = saved(EVENINGS, "jubilee");
    base[`courseEnrolments/${SPRING}__${uid}`] = seat(uid, where[uid]);
  }
  base["availability/claudia"] = saved(EVENINGS, "jubilee");
  return { ...base, ...over };
}

const pressOf = (who, body) => call(who, R.publish.POST, RUN_PARAMS, { body, course: true });
const testOf = (who, body = {}) => call(who, R.test.POST, RUN_PARAMS, { body, course: true });
const summaryOf = async (who = "tess") => {
  const got = await call(who, R.board.GET, RUN_PARAMS, { course: true });
  assert.equal(got.status, 200, JSON.stringify(got.body).slice(0, 300));
  return got.body.publish;
};
/** The press as the dialog makes it: the numbers the summary said, and the day. */
async function pressAsRead(who = "tess", replyBy = DAY) {
  const summary = await summaryOf(who);
  return pressOf(who, { emails: summary.emails, headcount: summary.headcount, ...(replyBy === undefined ? {} : { replyBy }) });
}
/** Ready to send: a test of the wording in force, both kinds, sent by the lead. */
async function ready(seeded = seed()) {
  reset(seeded, { now: () => new Date() });
  const tested = await testOf("tess", { replyBy: DAY });
  assert.equal(tested.status, 200, JSON.stringify(tested.body));
  world.mail.length = 0;
}
const mailTo = (address) => world.mail.filter((mail) => mail.to === address);
const htmlOf = (mail) => renderToStaticMarkup(mail.react);
const textOf = (html) => html.replace(/<br \/>/g, "\n").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const seatOf = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`);
const COURSE = "AGI Strategy";
/**
 * The intake's own name, as its offer email said it ("You’re in: {course}, {term}"): what the email that asks, and its
 * push, call the course, since it thanks them for accepting that place. Read off the stored term, never typed here.
 */
const offeredAs = () => world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].name;
/** Somebody new on the run since the last press: their application, row, week and seat, written as the seed writes them. */
async function addPeople(people, uids) {
  const more = seed({ people });
  for (const uid of uids) {
    for (const path of [appPath(uid), `courseApplications/${SPRING}__${uid}`, `availability/${uid}`, `courseEnrolments/${SPRING}__${uid}`]) {
      const [collection, id] = path.split("/");
      await world.db.collection(collection).doc(id).set(more[path]);
    }
  }
}

// ---------------------------------------------------------------------------
// 1. The seat's fields
// ---------------------------------------------------------------------------

describe("1. the seat's three fields, and the two questions asked of them", () => {
  const read = (over) => enrolments.normalizeCourseEnrolment(`${SPRING}__ola`, { ...seat("ola", G.mon), allocatedEmailAt: at("2027-01-20T10:00:00Z"), ...over });

  test("present: read back as stored", () => {
    const seen = read({ groupReplyBy: DAY, groupAcceptedAt: at("2027-01-22T09:00:00Z"), groupAcceptedGroupId: G.mon });
    assert.deepEqual([seen.groupReplyBy, seen.groupAcceptedAt?.toISOString(), seen.groupAcceptedGroupId], [DAY, "2027-01-22T09:00:00.000Z", G.mon]);
  });

  test("absent: none of the three is on the seat", () => {
    const seen = read({});
    for (const key of ["groupReplyBy", "groupAcceptedAt", "groupAcceptedGroupId"]) assert.equal(key in seen, false, key);
  });

  test("malformed: a day that is not one, and an answer missing its other half, are read as none", () => {
    for (const bad of ["2027-02-30", "11 Feb", 20270211, "", null]) assert.equal(read({ groupReplyBy: bad }).groupReplyBy, undefined, String(bad));
    assert.equal(read({ groupAcceptedAt: at("2027-01-22T09:00:00Z") }).groupAcceptedAt, undefined, "a time with no group");
    assert.equal(read({ groupAcceptedGroupId: G.mon }).groupAcceptedGroupId, undefined, "a group with no time");
    assert.equal(read({ groupAcceptedAt: at("2027-01-22T09:00:00Z"), groupAcceptedGroupId: "a/b" }).groupAcceptedAt, undefined, "a path is no group");
  });

  test("asked: told, with a day, and no answer; accepted: the group they accepted", () => {
    const asked = read({ groupReplyBy: DAY });
    const accepted = read({ groupReplyBy: DAY, groupAcceptedAt: at("2027-01-22T09:00:00Z"), groupAcceptedGroupId: G.mon });
    const untold = enrolments.normalizeCourseEnrolment(`${SPRING}__ola`, { ...seat("ola", G.mon), groupReplyBy: DAY });
    assert.deepEqual(
      [enrolments.groupAnswerAsked(asked), enrolments.groupAnswerAsked(accepted), enrolments.groupAnswerAsked(untold), enrolments.groupAnswerAsked(read({}))],
      [true, false, false, false],
    );
    assert.deepEqual([enrolments.groupAcceptedIs(accepted, G.mon), enrolments.groupAcceptedIs(accepted, G.wed), enrolments.groupAcceptedIs(asked, G.mon)], [true, false, false]);
  });
});

describe("1b. the facts the choice needs, from what the placing board already reads", () => {
  test("each way a place is reached, read off the person's own application", () => {
    const of = (how) => reader.sendPlaceOf(intakeApp("ola", how));
    assert.deepEqual(of("offer"), { via: "offer", namedGroup: false, saidYes: true });
    assert.deepEqual(of("hand"), { via: "hand", namedGroup: false, saidYes: false });
    assert.deepEqual(of("invitation"), { via: "invitation", namedGroup: false, saidYes: true });
    assert.deepEqual(reader.sendPlaceOf({ ...intakeApp("ola", "offer"), reply: null }), { via: "offer", namedGroup: false, saidYes: false });
    assert.deepEqual(reader.sendPlaceOf(null), { via: "none", namedGroup: false, saidYes: false });
  });

  test("readIntakeSend hands them on by uid, and reads nothing the placing board does not", async () => {
    reset(seed(), { now: () => new Date() });
    const actor = made.sessionOf("tess");
    const intake = await intakeLib.intakeOfRun(world.courseDb, SPRING);
    const before = world.db.stats.reads;
    const board = await loader.loadPlacingBoard(world.courseDb, actor, TERM, INTAKE, "all", NOW);
    assert.equal(board.status, "ok");
    const boardReads = world.db.stats.reads - before;
    const start = world.db.stats.reads;
    const facts = await intakeLib.readIntakeSend(world.courseDb, actor, SPRING, intake, NOW);
    assert.equal(world.db.stats.reads - start, boardReads, "the facts cost no read the board does not make");
    assert.deepEqual(
      Object.fromEntries([...facts.places].sort(([a], [b]) => a.localeCompare(b))),
      {
        ola: { via: "offer", namedGroup: false, saidYes: true },
        pip: { via: "hand", namedGroup: false, saidYes: false },
        quin: { via: "invitation", namedGroup: false, saidYes: true },
        sian: { via: "offer", namedGroup: false, saidYes: true },
      },
    );
  });
});

// ---------------------------------------------------------------------------
// 2. The choice and the writer
// ---------------------------------------------------------------------------

describe("2. the choice for every way a place is reached, and the email's words", () => {
  const intake = { termId: TERM, intakeId: INTAKE };
  const ask = (place, over = {}) => ({ uid: "ola", incubator: false, intake, place, facilitatesTheirGroup: false, ...over });
  const CASES = [
    ["an offer that named no group, said yes to", { via: "offer", namedGroup: false, saidYes: true }, {}, "group-to-answer"],
    ["an offer that named their group (told at their own yes, so never owed this)", { via: "offer", namedGroup: true, saidYes: true }, {}, "placed-in-a-group"],
    ["an offer not answered (never owed an email)", { via: "offer", namedGroup: false, saidYes: false }, {}, "placed-in-a-group"],
    ["a place given by hand", { via: "hand", namedGroup: false, saidYes: false }, {}, "placed-in-a-group"],
    ["an invitation, accepted", { via: "invitation", namedGroup: false, saidYes: true }, {}, "placed-in-a-group"],
    ["nothing on file that says", { via: "none", namedGroup: false, saidYes: false }, {}, "placed-in-a-group"],
    ["no facts at all", null, {}, "placed-in-a-group"],
    ["a facilitator in the group they sit in", { via: "offer", namedGroup: false, saidYes: true }, { facilitatesTheirGroup: true }, "placed-in-a-group"],
    ["an incubator's people", { via: "offer", namedGroup: false, saidYes: true }, { incubator: true }, "placed-on-an-incubator"],
    ["a run no intake names", { via: "offer", namedGroup: false, saidYes: true }, { intake: null }, "placed-in-a-group"],
  ];
  for (const [label, place, over, kind] of CASES) {
    test(`${label}: ${kind}`, () => assert.equal(choose.groupEmailFor(ask(place, over)), kind));
  }

  const FACTS = {
    firstName: "Ola",
    courseName: COURSE,
    groupName: "Group Mon",
    session: { weekday: 1, startTimeLocal: "18:00", durationMinutes: 120 },
    where: { kind: "room", room: "Room 1" },
    campus: "jubilee",
    firstSession: "Mon 15 Feb",
    replyBy: "Thu 11 Feb",
    pageUrl: `https://naisi.invalid${PAGE}`,
  };
  const WORDS = (where) => [
    "Hi Ola,",
    "Thank you for accepting your place. This is your group:",
    "Group Mon",
    "Mondays, 6pm to 8pm",
    ...(where ? [where] : []),
    "First session: Mon 15 Feb",
    "Please answer by Thu 11 Feb.",
    // CHANGED ON PURPOSE (the owner, Wed 30 Dec 2026): the first button, and a second sentence in the last line.
    "Accept this group",
    "I’d like a different group",
    "Decline",
    "If you ask for a different group, your place is safe while we sort it out. Declining gives your place back.",
    "NAISI",
  ];
  const linesOf = (composed) => composed.blocks[0].html.split(/<\/p>|<br \/>/).map((part) => textOf(part)).filter(Boolean);

  test("a group with a room and a campus: every word, in order, each choice a plain link to their own page", () => {
    const composed = answer.composeGroupAnswerEmail(FACTS);
    assert.equal(composed.ok, true);
    assert.equal(composed.subject, `Your group for ${COURSE}`);
    assert.deepEqual(linesOf(composed), WORDS("Room 1, Jubilee campus"));
    const links = [...composed.blocks[0].html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(links, [`https://naisi.invalid${PAGE}`, `https://naisi.invalid${PAGE}`, `https://naisi.invalid${PAGE}`]);
    assert.match(composed.blocks[0].html, /<strong>Please answer by Thu 11 Feb\.<\/strong>/);
  });

  test("the fingerprint is taken over every line the email can say, the push and the page they open", () => {
    const said = answer.GROUP_ANSWER_SAMPLES.map((sample) => {
      const composed = answer.composeGroupAnswerEmail(sample);
      assert.equal(composed.ok, true);
      return textOf(composed.blocks[0].html);
    });
    const all = said.join(" ");
    // A greeting with a name and without, a length and none, a room with its campus, either alone, and online.
    assert.match(all, /Hi Sample,/);
    assert.match(all, /Hi there,/);
    assert.match(all, /Tuesdays, 10am to 11:30am/);
    assert.match(all, /Tuesdays, 10am Online/);
    assert.match(all, /Sample room, [^ ]+( [^ ]+)? campus/);
    assert.ok(said.some((text) => / Online First session/.test(text)), "an online line");
    assert.ok(said.some((text) => /campus First session/.test(text) && !/Sample room/.test(text)), "a campus with no room");
    assert.ok(said.some((text) => /Sample room First session/.test(text)), "a room with no campus");
    for (const word of [answer.GROUP_ANSWER_FIRST, answer.GROUP_ANSWER_ACCEPT, answer.GROUP_ANSWER_DIFFERENT, answer.GROUP_ANSWER_DECLINE, answer.GROUP_ANSWER_SAFE, answer.GROUP_ANSWER_SIGN_OFF]) {
      assert.ok(said.every((text) => text.includes(word)), word);
    }
    // The push carries the page's one address, so a change of that address changes the fingerprint.
    assert.equal(answer.GROUP_ANSWER_PUSH_SAMPLE.url, answer.groupAnswerPagePath("sample-term", "sample-course"));
    assert.equal(answer.GROUP_ANSWER_PUSH_SAMPLE.title, answer.GROUP_ANSWER_PUSH_TITLE);
    const fingerprint = plan.groupAnswerFingerprint();
    assert.match(fingerprint, /^[0-9a-f]{64}$/);
    const source = readFileSync(join(SRC, "lib", "courses", "allocationPublish.ts"), "utf8");
    assert.match(source, /GROUP_ANSWER_SAMPLES\.map\(\(sample\) => \{/, "every sample is fingerprinted");
    assert.match(source, /GROUP_ANSWER_PUSH_SAMPLE\.title, GROUP_ANSWER_PUSH_SAMPLE\.body, GROUP_ANSWER_PUSH_SAMPLE\.url/, "and the push with its address");
  });

  test("an online group: \"Online\", and no link but the three to their page", () => {
    const composed = answer.composeGroupAnswerEmail({ ...FACTS, where: { kind: "online", linkOnPage: true }, campus: "online" });
    assert.deepEqual(linesOf(composed), WORDS("Online"));
    assert.equal([...composed.blocks[0].html.matchAll(/href="/g)].length, 3);
  });

  test("a room with something a reader could follow is never printed: the campus alone", () => {
    const composed = answer.composeGroupAnswerEmail({ ...FACTS, where: { kind: "on-page" } });
    assert.deepEqual(linesOf(composed), WORDS("Jubilee campus"));
  });

  test("with or without a facilitator, the email names none: the same words", async () => {
    // The facts it is written from carry no facilitator: who facilitates is on their page once they accept.
    const source = readFileSync(join(SRC, "lib", "courses", "sendGroups", "answerEmail.ts"), "utf8");
    assert.doesNotMatch(source.split("export type GroupAnswerFacts")[1].split("};")[0], /facilitator/i);
    // Pressed for real: Ola's email in a group with Claudia facilitating, and in one with nobody.
    const said = [];
    for (const facilitatorUids of [["claudia"], []]) {
      const seeded = seed({ people: ["ola", "quin"] });
      seeded[`courseGroups/${G.mon}`] = { ...seeded[`courseGroups/${G.mon}`], facilitatorUids };
      await ready(seeded);
      assert.equal((await pressAsRead()).status, 200);
      said.push(textOf(htmlOf(mailTo("ola@example.com")[0])));
    }
    assert.equal(said[0], said[1]);
    assert.doesNotMatch(said[0], /Claudia/);
  });

  test("what stops its writer: no name, no first session, no address of its own; no day is no email and no refusal", () => {
    const kinds = (over) => (answer.composeGroupAnswerEmail({ ...FACTS, ...over }).problems ?? []).map((problem) => problem.kind);
    assert.deepEqual(kinds({ groupName: "  " }), ["no-group-name"]);
    assert.deepEqual(kinds({ firstSession: null }), ["no-first-session"]);
    assert.deepEqual(kinds({ session: { weekday: 1, startTimeLocal: "", durationMinutes: 120 } }), ["no-first-session"]);
    assert.deepEqual(kinds({ pageUrl: "" }), ["no-site-address"]);
    assert.deepEqual(kinds({ replyBy: null }), ["no-reply-by"]);
    assert.deepEqual(answer.groupAnswerRefusal([{ name: "Group Mon", problems: [{ kind: "no-reply-by" }] }]), []);
    assert.deepEqual(
      answer.groupAnswerRefusal([{ name: "Group Mon", problems: [{ kind: "no-first-session" }], noFirstSession: "week-one-not-set" }]),
      ["Week 1 has no day set yet, so nobody can be told when their first session is. Set when week 1 starts, in the intake’s Settings under Dates, then publish again."],
    );
  });

  test("no word an applicant never reads, and no dash", () => {
    const composed = answer.composeGroupAnswerEmail(FACTS);
    const words = `${composed.subject} ${textOf(composed.blocks[0].html)} ${answer.GROUP_ANSWER_PUSH_TITLE} ${answer.groupAnswerPushBody(COURSE, "Group Mon", "Thu 11 Feb")}`;
    assert.doesNotMatch(words, /waitlist|waiting list|rejected|\bpool\b|on hold|\bscore|\blean\b|–|—/i);
  });
});

// ---------------------------------------------------------------------------
// 3, 4. The press
// ---------------------------------------------------------------------------

describe("3. the people's loop: the email that asks carries neither a note nor \"Can you make this time?\"", () => {
  test("Ola's email has its own three choices and nothing else asks; Pip's keeps the time question", async () => {
    await ready();
    const pressed = await pressAsRead();
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    const ola = htmlOf(mailTo("ola@example.com")[0]);
    const pip = htmlOf(mailTo("pip@example.com")[0]);
    assert.doesNotMatch(ola, /Can you make this time|your-group-time/);
    assert.match(pip, /Can you make this time/);
    assert.match(pip, /your-group-time/);
  });
});

describe("4. one press, one person of each kind", () => {
  test("who gets which email, the seats stored, the day kept, and the pushes", async () => {
    await ready();
    const summary = await summaryOf();
    assert.equal(summary.asks, 1, "one person asked");
    const pressed = await pressAsRead();
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    // Ola is asked; Pip (by hand), Quin (an invitation) and Sian (facilitating her own group) get the group's own email.
    // CHANGED ON PURPOSE: the course is named as the offer Ola accepted named it, not by the run's shorter name.
    assert.notEqual(offeredAs(), COURSE, "the world names the intake and the run differently, so this is a real check");
    assert.deepEqual(mailTo("ola@example.com").map((mail) => mail.subject), [`Your group for ${offeredAs()}`]);
    for (const uid of ["pip", "quin", "sian"]) {
      assert.equal(mailTo(`${uid}@example.com`).filter((mail) => /^Your group for /.test(mail.subject)).length, 0, uid);
      assert.ok(mailTo(`${uid}@example.com`).length >= 1, uid);
    }
    assert.equal(mailTo("ola@example.com")[0].fromName, undefined, "the site's own sender");
    // The seats: told, each with the group; Ola's with the day she was asked to answer by.
    for (const uid of ["ola", "pip", "quin", "sian"]) assert.ok(seatOf(uid).allocatedEmailAt, `${uid} told`);
    assert.equal(seatOf("ola").groupReplyBy, DAY);
    for (const uid of ["pip", "quin", "sian"]) assert.equal("groupReplyBy" in seatOf(uid), false, uid);
    for (const uid of ["ola", "pip", "quin", "sian"]) assert.equal("groupAcceptedAt" in seatOf(uid), false, uid);
    // The day kept on the intake for the next press.
    assert.equal(world.db.read(settingsPath(INTAKE)).groupReplyBy, DAY);
    // The pushes.
    const pushOf = (uid) => world.pushes.find((push) => push.uid === uid);
    assert.deepEqual(pushOf("ola"), { uid: "ola", title: "Your group is ready", body: `${offeredAs()}: Group Mon. The details are in your email. Please answer by Thu 11 Feb.`, url: PAGE });
    assert.deepEqual(pushOf("pip"), { uid: "pip", title: "You've got a place", body: `${world.db.read(`courseRuns/${SPRING}`).courseTitle}: you're in Group Mon. The details are in your email.`, url: `/learn/${encodeURIComponent(SPRING)}` });
  });

  test("the button still counts each person once, whichever email", async () => {
    await ready();
    const summary = await summaryOf();
    // Ola, Pip, Quin, Sian and Claudia (who facilitates both groups): five people.
    assert.equal(summary.headcount, 5);
  });

  for (const [label, body, error] of [
    ["no day", { replyBy: undefined }, "Nobody was emailed. Choose the day people answer by, then send groups again."],
    ["a day that is not one", { replyBy: "next week" }, "Nobody was emailed. Choose the day people answer by, then send groups again."],
    ["a day gone", { replyBy: "2027-01-19" }, "Nobody was emailed. Choose a day to answer by that is today or later, then send groups again."],
  ]) {
    test(`${label}: refused, in the words of whoever presses, and nothing sent or written`, async () => {
      for (const who of ["tess", "zach"]) {
        await ready();
        const before = everything();
        const summary = await summaryOf(who);
        const pressed = await pressOf(who, { emails: summary.emails, headcount: summary.headcount, ...body });
        assert.deepEqual([pressed.status, pressed.body.error], [409, error], who);
        assert.deepEqual(world.mail, [], who);
        assert.equal(seatOf("ola").allocatedEmailAt, undefined, who);
        assert.equal(world.db.read(settingsPath(INTAKE))?.groupReplyBy, undefined, who);
        assert.equal(everything(), before, who);
      }
    });
  }

  test("today is a day to answer by", async () => {
    await ready();
    assert.equal((await pressAsRead("tess", "2027-01-20")).status, 200);
    assert.equal(seatOf("ola").groupReplyBy, "2027-01-20");
  });

  // ADDED: a Remind of the group answer sends the SAME email the press sent, drawn from the same facts, with the one
  // approved line above it, and writes nothing on the seat.
  test("a Remind of the group answer is the press's email with the approved line above it, and the seat is not stamped again", async () => {
    await ready();
    assert.equal((await pressAsRead()).status, 200);
    const [pressed] = mailTo("ola@example.com");
    const seatBefore = seatOf("ola");
    const reminded = await call("tess", R.remind.POST, DECIDE_PARAMS, { body: { uid: "ola", about: "group" } });
    assert.deepEqual([reminded.status, reminded.body], [200, { ok: true, emailed: true, why: null, reminders: 1 }]);
    const [, reminder] = mailTo("ola@example.com");
    assert.deepEqual([reminder.subject, reminder.fromName, reminder.kind, pressed.kind], [pressed.subject, undefined, "group-reminder", "course-application"]);
    const from = (html) => html.slice(html.indexOf("Hi Ola,"));
    const line = "<p>A reminder: we haven’t had your answer yet.</p>";
    assert.equal(from(htmlOf(reminder)), from(htmlOf(pressed)), "from the greeting to the end, the same email");
    const head = htmlOf(reminder).slice(0, htmlOf(reminder).indexOf("Hi Ola,"));
    assert.ok(head.includes(line), "the one line, above it");
    assert.equal(textOf(head.slice(head.indexOf(line) + line.length)), "", "and nothing else between it and the greeting");
    assert.equal(htmlOf(pressed).includes(line), false);
    assert.deepEqual(seatOf("ola"), seatBefore, "the told moment, the group and the day stay");
  });

  // ADDED: a Send groups test owes the group email nothing once everybody asked was told, so it must never take away the
  // test the reminder stands on; and the reminder's own dialog can always send one.
  test("once everybody asked was told, a test of \"You’ve moved\" alone keeps the group email's test; with its words changed, Send me a test lets Remind go", async () => {
    await ready();
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    // Pip is moved on the board: the next press owes Pip "You’ve moved" and nobody the group email.
    world.db.poke(`courseEnrolments/${SPRING}__pip`, { groupId: G.wed });
    world.mail.length = 0;
    const tested = await testOf("tess");
    assert.deepEqual([tested.status, tested.body.recorded], [200, true], JSON.stringify(tested.body));
    assert.equal(world.mail.some((mail) => mail.subject.includes("Your group for")), false, "no group email in that test");
    const record = () => world.db.read(`courseNudges/publishtest__${SPRING}`);
    assert.equal(record().answerWording, plan.groupAnswerFingerprint(), "the earlier test of the group email is kept");
    const reminded = await call("tess", R.remind.POST, DECIDE_PARAMS, { body: { uid: "ola", about: "group" } });
    assert.deepEqual([reminded.status, reminded.body.emailed], [200, true], JSON.stringify(reminded.body));
    // The group email's words change with a deploy: Remind waits for a test, which its own dialog sends.
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "the words before this deploy" });
    mock.timers.tick(10 * 60_000);
    const refused = await call("tess", R.remind.POST, DECIDE_PARAMS, { body: { uid: "ola", about: "group" } });
    assert.deepEqual([refused.status, refused.body.error], [409, "Send yourself a test of their reminder first: it is the group email with one line above it."]);
    world.mail.length = 0;
    const own = await call("tess", R.remind.POST, DECIDE_PARAMS, { body: { uid: "ola", about: "group", test: true } });
    assert.deepEqual([own.status, own.body], [200, { ok: true, emailed: true, why: null, reminders: 1 }]);
    assert.deepEqual(world.mail.map((mail) => [mail.to, mail.kind]), [[world.db.read("users/tess").email, "course-test"]]);
    assert.equal(record().answerWording, plan.groupAnswerFingerprint());
    const after = await call("tess", R.remind.POST, DECIDE_PARAMS, { body: { uid: "ola", about: "group" } });
    assert.deepEqual([after.status, after.body.emailed, after.body.reminders], [200, true, 2]);
  });

  test("the day kept on the intake opens the next press's dialog while it is to come, and not once it has gone", async () => {
    reset(seed({ over: { [settingsPath(INTAKE)]: { ...seed()[settingsPath(INTAKE)], groupReplyBy: DAY } } }), { now: () => new Date() });
    world.user = made.sessionOf("tess");
    const kept = await loader.loadPlacingBoard(world.db, world.user, TERM, INTAKE, "all", NOW);
    assert.equal(kept.view.send.groupReplyBy, DAY);
    reset(seed({ over: { [settingsPath(INTAKE)]: { ...seed()[settingsPath(INTAKE)], groupReplyBy: "2027-01-19" } } }), { now: () => new Date() });
    world.user = made.sessionOf("tess");
    const gone = await loader.loadPlacingBoard(world.db, world.user, TERM, INTAKE, "all", NOW);
    assert.equal(gone.view.send.groupReplyBy, null);
  });
});

describe("4b. \"Who has joined\" waits for the yes", () => {
  test("a facilitator already told hears of the person not asked, not of the person asked; after the yes, of the asked one, once", async () => {
    // First press: Pip and Quin only. Claudia is told she facilitates both groups.
    await ready(seed({ people: ["pip", "quin"] }));
    assert.equal((await pressAsRead()).status, 200);
    assert.ok(world.db.read(`courseNudges/facilitating__${SPRING}__${G.mon}__claudia`), "Claudia told about Group Mon");
    // Then Ola and Uma, both asked, join Group Mon: nobody asked is announced.
    await addPeople(["pip", "quin", "ola", "uma"], ["ola", "uma"]);
    world.mail.length = 0;
    const tested = await testOf("tess", { replyBy: DAY });
    assert.equal(tested.status, 200, JSON.stringify(tested.body));
    world.mail.length = 0;
    assert.equal((await pressAsRead()).status, 200);
    const joined = mailTo("claudia@example.com");
    assert.deepEqual(joined, [], "Claudia hears of nobody: both are asked");
    // Uma accepts her group (as her own answer will write it): the next press announces her, once.
    world.db.poke(`courseEnrolments/${SPRING}__uma`, { ...seatOf("uma"), groupAcceptedAt: at("2027-01-21T09:00:00Z"), groupAcceptedGroupId: G.mon });
    world.mail.length = 0;
    const summary = await summaryOf();
    assert.equal(summary.joined, 1);
    assert.equal((await pressAsRead()).status, 200);
    const told = mailTo("claudia@example.com");
    assert.equal(told.length, 1);
    assert.match(textOf(htmlOf(told[0])), /Uma/);
    assert.doesNotMatch(textOf(htmlOf(told[0])), /Ola/);
    world.mail.length = 0;
    const again = await summaryOf();
    assert.equal(again.emails, 0, "announced once");
  });

  test("a move to the group somebody asked for: the next press names them to the new group's facilitators, once, and to nobody else", async () => {
    // One press tells everybody: Ola asked about Group Mon, Claudia and Sian told they facilitate Group Wed.
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    const PARAMS_OF = { roundId: TERM, intakeId: INTAKE };
    const DECIDE_OF = { roundId: TERM, programmeId: INTAKE };
    mock.timers.tick(60_000);
    // Ola asks for Group Wed; the lead tests the two emails and moves her there.
    assert.equal((await call("ola", R.ask.POST, PARAMS_OF, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const askId = world.db.paths().find((path) => path.startsWith("courseRequests/"))?.split("/")[1];
    assert.equal((await call("tess", R.decide.POST, DECIDE_OF, { body: { action: "test" } })).status, 200);
    mock.timers.tick(60_000);
    world.mail.length = 0;
    const moved = await call("tess", R.decide.POST, DECIDE_OF, { body: { action: "move", requestId: askId, groupId: G.wed } });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.deepEqual(world.mail.map((mail) => mail.to), ["ola@example.com"], "one email, to Ola alone");
    // The next press: Group Wed's two facilitators hear Ola joined, once each, and nobody else is written to.
    world.mail.length = 0;
    mock.timers.tick(60_000);
    assert.equal((await summaryOf()).joined, 2, "one email to each of Group Wed's two facilitators");
    assert.equal((await pressAsRead()).status, 200);
    assert.deepEqual(world.mail.map((mail) => mail.to).sort(), ["claudia@example.com", "sian@example.com"]);
    for (const mail of world.mail) assert.match(textOf(htmlOf(mail)), /Ola/);
    world.mail.length = 0;
    assert.equal((await summaryOf()).emails, 0, "announced once");
  });

  test("a move to the group somebody asked for whose email did not go: the next press tells them \"You’ve moved\", and the facilitators of both groups", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const askId = world.db.paths().find((path) => path.startsWith("courseRequests/"))?.split("/")[1];
    assert.equal((await call("tess", R.decide.POST, DECIDE_PARAMS, { body: { action: "test" } })).status, 200);
    mock.timers.tick(60_000);
    world.mail.length = 0;
    const toldBefore = seatOf("ola").allocatedEmailAt.getTime();
    world.mailFate = (args) => (args.to === "ola@example.com" ? "fail" : "sent");
    let moved;
    try {
      moved = await call("tess", R.decide.POST, DECIDE_PARAMS, { body: { action: "move", requestId: askId, groupId: G.wed } });
    } finally {
      world.mailFate = null;
    }
    assert.deepEqual([moved.status, moved.body], [200, { ok: true, emailed: "failed" }]);
    // Not told: still told about Group Mon, so the next press owes them "You’ve moved".
    assert.deepEqual([seatOf("ola").groupId, seatOf("ola").toldGroupId, seatOf("ola").allocatedEmailAt.getTime()], [G.wed, G.mon, toldBefore]);
    assert.equal(enrolments.movedSinceTold(enrolments.normalizeCourseEnrolment(`${SPRING}__ola`, seatOf("ola"))), true);
    mock.timers.tick(60_000);
    world.mail.length = 0;
    const summary = await summaryOf();
    assert.deepEqual(summary.moved.map((each) => each.name), ["Ola"], "one \"You’ve moved\" owed");
    assert.equal((await pressAsRead()).status, 200);
    const theirs = mailTo("ola@example.com");
    assert.deepEqual(theirs.map((mail) => mail.subject), ["You’ve moved to Group Wed: Wednesdays at 6pm"]);
    // Every sentence true of somebody whose group the move settled: where they are now, when, who, that the old group
    // is over, and the time question every "You’ve moved" asks of somebody not asked to accept their group.
    assert.equal(
      textOf(htmlOf(theirs[0])).replace(/^.*?Hi /, "Hi ").replace(/ Nottingham AI Safety Initiative · .*$/, ""),
      MOVED_TEXT,
    );
    // Told now, by the press: the group beside the stamp.
    assert.deepEqual([seatOf("ola").toldGroupId, seatOf("ola").allocatedEmailAt.getTime() > toldBefore], [G.wed, true]);
    // Group Wed's facilitators hear Ola joined. CHANGED ON PURPOSE: Group Mon's are told nothing, since she never
    // accepted Group Mon and its facilitators were never named her (`placementWasNamedIn`).
    const toClaudia = mailTo("claudia@example.com").map((mail) => textOf(htmlOf(mail)));
    assert.ok(toClaudia.some((text) => /Ola has joined Group Wed|Ola .*joined/.test(text)), toClaudia.join(" | "));
    assert.ok(!toClaudia.some((text) => /Ola is no longer in Group Mon/.test(text)), toClaudia.join(" | "));
    assert.ok(mailTo("sian@example.com").some((mail) => /Ola/.test(textOf(htmlOf(mail)))));
    world.mail.length = 0;
    assert.equal((await summaryOf()).emails, 0, "told once");
  });

  test("moved by staff while asked, then accepting the group they are in now: the group they were told about is told nothing of them; accepted first, it is", async () => {
    for (const acceptedFirst of [false, true]) {
      await ready(seed());
      assert.equal((await pressAsRead()).status, 200);
      mock.timers.tick(60_000);
      if (acceptedFirst) world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: new Date(), groupAcceptedGroupId: G.mon });
      // Told about Group Mon and asked; moved to Group Wed on the board: still told about Mon.
      const moved = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.wed }] }, course: true });
      assert.equal(moved.status, 200, JSON.stringify(moved.body));
      assert.deepEqual([seatOf("ola").groupId, seatOf("ola").toldGroupId], [G.wed, G.mon]);
      mock.timers.tick(60_000);
      // Her own yes to the group she is in now, as her answer writes it, before the next press.
      if (!acceptedFirst) world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: new Date(), groupAcceptedGroupId: G.wed });
      mock.timers.tick(60_000);
      world.mail.length = 0;
      assert.equal((await pressAsRead()).status, 200);
      const toClaudia = mailTo("claudia@example.com").map((mail) => textOf(htmlOf(mail)));
      assert.equal(
        toClaudia.some((text) => /Ola is no longer in Group Mon/.test(text)),
        acceptedFirst,
        `${acceptedFirst ? "accepted Group Mon, then moved" : "accepted Group Wed after the move"}: ${toClaudia.join(" | ")}`,
      );
    }
  });

  /** Accepted Group Mon, moved on the board to Group Wed and told by a press, then moved back to Group Mon. */
  async function acceptedMovedToldAndBack() {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: new Date(), groupAcceptedGroupId: G.mon });
    mock.timers.tick(60_000);
    const away = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.wed }] }, course: true });
    assert.equal(away.status, 200, JSON.stringify(away.body));
    mock.timers.tick(60_000);
    assert.equal((await pressAsRead()).status, 200);
    assert.deepEqual([seatOf("ola").groupId, seatOf("ola").toldGroupId], [G.wed, G.wed], "told about Group Wed");
    mock.timers.tick(60_000);
    const back = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.mon }] }, course: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual([seatOf("ola").groupId, seatOf("ola").toldGroupId], [G.mon, G.wed]);
    mock.timers.tick(60_000);
    world.mail.length = 0;
  }
  const leftWed = () => mailTo("sian@example.com").filter((mail) => /Ola is no longer in Group Wed/.test(textOf(htmlOf(mail))));

  test("accepted, moved and told, then moved back before the next press: the group they were told about last is told they left it", async () => {
    await acceptedMovedToldAndBack();
    assert.equal((await pressAsRead()).status, 200);
    // Named in Group Wed (they had accepted before they were told about it), so its facilitators hear they left.
    assert.equal(leftWed().length, 1, mailTo("sian@example.com").map((mail) => textOf(htmlOf(mail))).join(" | "));
  });

  test("a retry of a \"no longer in your group\" email that failed goes on the next press without deciding again", async () => {
    await acceptedMovedToldAndBack();
    world.mailFate = (args) => (args.to === "sian@example.com" ? "fail" : "sent");
    try {
      assert.equal((await pressAsRead()).status, 200);
    } finally {
      world.mailFate = null;
    }
    assert.equal(leftWed().length, 0, "the first try did not go");
    // The press told Ola about Group Mon: the moment they left Group Wed can no longer be read off the seat, so the
    // retry acts on its failed marker alone.
    assert.deepEqual([seatOf("ola").groupId, seatOf("ola").toldGroupId], [G.mon, G.mon]);
    mock.timers.tick(60_000);
    world.mail.length = 0;
    assert.equal((await pressAsRead()).status, 200);
    assert.equal(leftWed().length, 1, "the retry went");
    world.mail.length = 0;
    assert.equal((await summaryOf()).emails, 0, "told once");
  });

  test("asked, moved by staff while still asked, accepting there and moved on before the next press: the group they were told about is told nothing", async () => {
    const FRI = "agi-spring-fri__grp00083";
    const fri = groupDoc({ runId: SPRING, name: "Group Fri", session: slot(5, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: ["sian"], capacity: null });
    // Uma sits in Group Fri, so it is no empty group a press waits on.
    await ready(seed({ people: ["ola", "pip", "quin", "sian", "uma"], over: { [`courseGroups/${FRI}`]: fri, [`courseEnrolments/${SPRING}__uma`]: seat("uma", FRI) } }));
    const first = await pressAsRead();
    assert.equal(first.status, 200, JSON.stringify(first.body));
    mock.timers.tick(60_000);
    // Told about Group Mon and asked; moved to Group Wed on the board, still asked; accepts Group Wed; moved to Group Fri.
    const toWed = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.wed }] }, course: true });
    assert.equal(toWed.status, 200, JSON.stringify(toWed.body));
    mock.timers.tick(60_000);
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: new Date(), groupAcceptedGroupId: G.wed });
    mock.timers.tick(60_000);
    const toFri = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: FRI }] }, course: true });
    assert.equal(toFri.status, 200, JSON.stringify(toFri.body));
    assert.deepEqual([seatOf("ola").groupId, seatOf("ola").toldGroupId], [FRI, G.mon]);
    mock.timers.tick(60_000);
    world.mail.length = 0;
    const pressed = await pressAsRead();
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.deepEqual(mailTo("ola@example.com").map((mail) => mail.subject), ["You’ve moved to Group Fri: Fridays at 6pm"]);
    const toClaudia = mailTo("claudia@example.com").map((mail) => textOf(htmlOf(mail)));
    assert.ok(!toClaudia.some((text) => /Ola is no longer in Group Mon/.test(text)), toClaudia.join(" | "));
  });

  // CHANGED ON PURPOSE (this test and the next): the ask made before was over "with no write", read closed by the told
  // moment of the next telling; the predicate now asks no instant, so the take-off and the leave close it in their own
  // write, withdrawn by whoever pressed, and the rest of each test is as it was.
  test("taken off, put back and sent their group again: the take-off closes the ask, by whoever took them off, and a new one is taken", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const askId = askIdOf("ola");
    mock.timers.tick(60_000);
    // CHANGED ON PURPOSE: one email, to Ola; her group's facilitators were never named her (`placementIsNamedTo`).
    const off = await call("tess", R.remove.POST, { runId: SPRING, uid: "ola" }, { body: { how: "taken-off", reason: "Added by mistake.", survey: false, emails: 1 }, course: true });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.deepEqual(closedBy(askId), ["withdrawn", "withdrawn", "tess"]);
    const back = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.mon }] }, course: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    mock.timers.tick(60_000);
    assert.equal((await testOf("tess", { replyBy: DAY })).status, 200);
    world.mail.length = 0;
    assert.equal((await pressAsRead()).status, 200);
    assert.deepEqual(mailTo("ola@example.com").map((mail) => mail.subject), [`Your group for ${offeredAs()}`], "asked again");
    await noAskLeft("ola");
  });

  test("their own leave, put back and sent their group again: the leave closes the ask, by them, and a new one is taken", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const askId = askIdOf("ola");
    mock.timers.tick(60_000);
    const left = await call("ola", R.enrol.DELETE, RUN_PARAMS, { body: { confirmName: world.db.read(`courseRuns/${SPRING}`).courseTitle, reason: "" }, course: true });
    assert.equal(left.status, 200, JSON.stringify(left.body));
    assert.equal(seatOf("ola").status, "withdrawn");
    assert.deepEqual(closedBy(askId), ["withdrawn", "withdrawn", "ola"]);
    const back = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.mon }] }, course: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    mock.timers.tick(60_000);
    assert.equal((await testOf("tess", { replyBy: DAY })).status, 200);
    world.mail.length = 0;
    assert.equal((await pressAsRead()).status, 200);
    assert.deepEqual(mailTo("ola@example.com").map((mail) => mail.subject), [`Your group for ${offeredAs()}`], "asked again");
    await noAskLeft("ola");
  });

  test("their own leave with an ask open: one write ends the place on their application and closes the ask, by them, and Needs you no longer lists it", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const askId = askIdOf("ola");
    const offers = await loadTs(join("lib", "applications", "intakes", "decide", "offers.ts"));
    const needsYou = async () => {
      const outcome = await offers.loadOffersView(world.db, made.sessionOf("tess"), TERM, INTAKE, new Date());
      assert.equal(outcome.status, "ok");
      return outcome.view.chase.lines.filter((line) => line.kind === "ask").map((line) => line.title);
    };
    assert.deepEqual(await needsYou(), ["Ola Hart asked for a different group"], "listed while it is open");
    mock.timers.tick(60_000);
    const left = await call("ola", R.enrol.DELETE, RUN_PARAMS, { body: { confirmName: world.db.read(`courseRuns/${SPRING}`).courseTitle, reason: "" }, course: true });
    assert.equal(left.status, 200, JSON.stringify(left.body));
    assert.equal(seatOf("ola").status, "withdrawn");
    // The place their application held has ended, as staff's "They've left" ends one: how, and who, their own account.
    const application = world.db.read(appPath("ola"));
    assert.deepEqual([application.placeEnded?.how, application.placeEnded?.byUid], ["left", "ola"]);
    // The ask is closed in the same write, withdrawn, by them: open nowhere, and gone from Needs you.
    assert.deepEqual(closedBy(askId), ["withdrawn", "withdrawn", "ola"]);
    assert.equal((await askStore.openGroupAsksOn(world.db, SPRING, ["ola"])).size, 0);
    assert.deepEqual(await needsYou(), []);
    // Their own page: the ended place alone, nothing about their group or the ask.
    const page = await mine.loadOwnApplicationPage(world.db, { uid: "ola", email: "ola@example.com", role: "member", displayName: PEOPLE.ola }, TERM, INTAKE, new Date());
    assert.match(page.outcome.ended ?? "", /has ended, as you asked\.$/);
  });

  test("\"they’ve left\" recorded by staff closes the ask in the same write, by whoever recorded it", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const askId = askIdOf("ola");
    mock.timers.tick(60_000);
    const left = await call("tess", R.remove.POST, { runId: SPRING, uid: "ola" }, { body: { how: "left", reason: "Moved away for work.", survey: false, emails: 1 }, course: true });
    assert.equal(left.status, 200, JSON.stringify(left.body));
    assert.equal(seatOf("ola").status, "withdrawn");
    assert.deepEqual(closedBy(askId), ["withdrawn", "withdrawn", "tess"]);
    assert.equal((await askStore.openGroupAsksOn(world.db, SPRING, ["ola"])).size, 0);
  });

  test("put back on the board, an ask a seat that ended left waiting is closed by the put back, by whoever put them back", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const askId = askIdOf("ola");
    mock.timers.tick(60_000);
    const left = await call("ola", R.enrol.DELETE, RUN_PARAMS, { body: { confirmName: world.db.read(`courseRuns/${SPRING}`).courseTitle, reason: "" }, course: true });
    assert.equal(left.status, 200, JSON.stringify(left.body));
    // As a seat ended by a writer older than this rule leaves it: still stored as waiting.
    world.db.poke(`courseRequests/${askId}`, { status: "waiting", withdrawnAt: null, history: world.db.read(`courseRequests/${askId}`).history.slice(0, -1) });
    const back = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.mon }] }, course: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual(closedBy(askId), ["withdrawn", "withdrawn", "tess"]);
    mock.timers.tick(60_000);
    assert.equal((await testOf("tess", { replyBy: DAY })).status, 200);
    assert.equal((await pressAsRead()).status, 200);
    await noAskLeft("ola");
  });

  test("moved on the board while asked, then asks, then Send groups sends \"You’ve moved\": the ask is still open", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    mock.timers.tick(60_000);
    // Told about Group Mon and asked; moved to Group Wed on the board before term: still told about Mon, still asked.
    const moved = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.wed }] }, course: true });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.deepEqual([seatOf("ola").groupId, seatOf("ola").toldGroupId, seatOf("ola").groupReplyBy], [G.wed, G.mon, DAY]);
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.mon] } })).status, 200);
    const askId = askIdOf("ola");
    mock.timers.tick(60_000);
    const toldBefore = seatOf("ola").allocatedEmailAt.getTime();
    world.mail.length = 0;
    assert.deepEqual((await summaryOf()).moved.map((each) => each.name), ["Ola"]);
    assert.equal((await pressAsRead()).status, 200);
    assert.deepEqual(mailTo("ola@example.com").map((mail) => mail.subject), ["You’ve moved to Group Wed: Wednesdays at 6pm"]);
    assert.ok(seatOf("ola").allocatedEmailAt.getTime() > toldBefore, "told again by the press");
    // Still open: stored as waiting, read open on the run, under Needs you, and on their own card with its sentence.
    assert.equal(world.db.read(`courseRequests/${askId}`).status, "waiting");
    assert.deepEqual([...(await askStore.openGroupAsksOn(world.db, SPRING, ["ola"])).keys()], ["ola"]);
    const offers = await loadTs(join("lib", "applications", "intakes", "decide", "offers.ts"));
    const outcome = await offers.loadOffersView(world.db, made.sessionOf("tess"), TERM, INTAKE, new Date());
    assert.equal(outcome.status, "ok");
    assert.deepEqual(outcome.view.chase.lines.filter((line) => line.kind === "ask").map((line) => line.title), ["Ola Hart asked for a different group"]);
    const page = await mine.loadOwnApplicationPage(world.db, { uid: "ola", email: "ola@example.com", role: "member", displayName: PEOPLE.ola }, TERM, INTAKE, new Date());
    assert.equal(page.outcome.group?.state, "asked");
    assert.notEqual(page.outcome.group?.asking, null, "the card says they asked");
    assert.equal(page.outcome.group?.replyBy, null, "and no day to answer by while it is open");
    assert.equal((await call("ola", R.ask.POST, ASK_PARAMS, { body: { tickedGroupIds: [G.mon] } })).status, 409, "You’ve already asked.");
  });

  test("a seat told after the facilitator was, accepted with no day to answer by, is announced once", async () => {
    await ready(seed({ people: ["pip", "quin"] }));
    assert.equal((await pressAsRead()).status, 200);
    assert.ok(world.db.read(`courseNudges/facilitating__${SPRING}__${G.mon}__claudia`), "Claudia told about Group Mon");
    mock.timers.tick(60_000);
    // Ola joins Group Mon told after Claudia was, and accepted it with no day ever asked of her.
    await addPeople(["pip", "quin", "ola"], ["ola"]);
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { ...seatOf("ola"), allocatedEmailAt: new Date(), toldGroupId: G.mon, groupAcceptedAt: new Date(), groupAcceptedGroupId: G.mon });
    assert.equal("groupReplyBy" in seatOf("ola"), false);
    mock.timers.tick(60_000);
    world.mail.length = 0;
    assert.equal((await pressAsRead()).status, 200);
    const told = mailTo("claudia@example.com");
    assert.equal(told.length, 1);
    assert.match(textOf(htmlOf(told[0])), /Ola/);
    assert.deepEqual(mailTo("ola@example.com"), [], "nothing to Ola: she is told");
    world.mail.length = 0;
    assert.equal((await summaryOf()).emails, 0, "announced once");
  });

  test("taken off and put back after accepting their group: the day and the answer go with the stamp, and the next press asks again", async () => {
    await ready(seed());
    assert.equal((await pressAsRead()).status, 200);
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { ...seatOf("ola"), groupAcceptedAt: new Date(), groupAcceptedGroupId: G.mon });
    mock.timers.tick(60_000);
    const off = await call("tess", R.remove.POST, { runId: SPRING, uid: "ola" }, { body: { how: "taken-off", reason: "Added by mistake.", survey: false, emails: 2 }, course: true });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    const back = await call("tess", R.allocate.POST, RUN_PARAMS, { body: { placements: [{ uid: "ola", groupId: G.mon }] }, course: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual(
      ["allocatedEmailAt", "toldGroupId", "groupReplyBy", "groupAcceptedAt", "groupAcceptedGroupId"].filter((key) => seatOf("ola")[key] !== undefined && seatOf("ola")[key] !== null),
      [],
      "put back untold, unasked and unanswered",
    );
    mock.timers.tick(60_000);
    assert.equal((await testOf("tess", { replyBy: DAY })).status, 200);
    world.mail.length = 0;
    assert.equal((await pressAsRead()).status, 200);
    assert.deepEqual(mailTo("ola@example.com").map((mail) => mail.subject), [`Your group for ${offeredAs()}`]);
    assert.equal(seatOf("ola").groupReplyBy, DAY);
  });

  test("somebody not asked, joining a group whose facilitator was told, is announced as always", async () => {
    await ready(seed({ people: ["ola", "quin"] }));
    assert.equal((await pressAsRead()).status, 200);
    await addPeople(["ola", "quin", "pip"], ["pip"]);
    world.mail.length = 0;
    assert.equal((await testOf("tess", { replyBy: DAY })).status, 200);
    world.mail.length = 0;
    assert.equal((await pressAsRead()).status, 200);
    const told = mailTo("claudia@example.com");
    assert.equal(told.length, 1);
    assert.match(textOf(htmlOf(told[0])), /Pip/);
  });
});

// ---------------------------------------------------------------------------
// 5. The test, the preview and the dialog
// ---------------------------------------------------------------------------

describe("5. the test to yourself, the preview and the dialog", () => {
  for (const who of ["zach", "tess"]) {
    test(`${who === "zach" ? "an admin" : "the intake's lead"}: two people's emails when both kinds go, each from its own sender, and it counts for the press`, async () => {
      reset(seed(), { now: () => new Date() });
      const tested = await testOf(who, { replyBy: DAY });
      assert.equal(tested.status, 200, JSON.stringify(tested.body));
      const subjects = world.mail.map((mail) => mail.subject);
      assert.ok(subjects.includes(`[TEST] Your group for ${offeredAs()}`), JSON.stringify(subjects));
      assert.equal(subjects.filter((subject) => /^\[TEST\] Your group for /.test(subject)).length, 1);
      assert.equal(new Set(world.mail.map((mail) => mail.to)).size, 1, "to their own address alone");
      const asks = world.mail.find((mail) => mail.subject === `[TEST] Your group for ${offeredAs()}`);
      assert.equal(asks.fromName, undefined);
      const record = world.db.read(`courseNudges/publishtest__${SPRING}`);
      assert.equal(typeof record.answerWording, "string");
      assert.equal((await summaryOf(who)).test.state, "fresh");
    });
  }

  test("one kind alone: one people's email, and a test of it does not count once the other kind goes", async () => {
    reset(seed({ people: ["pip", "quin"] }), { now: () => new Date() });
    const tested = await testOf("tess");
    assert.equal(tested.status, 200, JSON.stringify(tested.body));
    assert.equal(world.mail.filter((mail) => /Your group for/.test(mail.subject)).length, 0);
    assert.equal((await summaryOf()).test.state, "fresh");
    await addPeople(["pip", "quin", "ola"], ["ola"]);
    assert.equal((await summaryOf()).test.state, "none", "the email that asks was never tested");
    const pressed = await pressAsRead();
    assert.equal(pressed.status, 409);
    assert.deepEqual(world.mail.filter((mail) => !/^\[TEST\]/.test(mail.subject)), []);
  });

  test("the test is refused without a day while the email that asks would go", async () => {
    reset(seed(), { now: () => new Date() });
    const tested = await testOf("tess");
    assert.deepEqual([tested.status, tested.body.error], [409, "No test was sent. Choose the day people answer by, then send groups again."]);
    assert.deepEqual(world.mail, []);
  });

  test("the preview names both kinds, the email that asks drawn with the day handed over", async () => {
    reset(seed(), { now: () => new Date() });
    const withDay = await call("tess", R.preview.GET, RUN_PARAMS, { course: true, query: `?replyBy=${DAY}` });
    assert.equal(withDay.status, 200, JSON.stringify(withDay.body).slice(0, 300));
    assert.deepEqual(withDay.body.kinds.map((each) => each.kind), ["group-to-answer", "placed-in-a-group"]);
    assert.deepEqual(withDay.body.kinds[0].names.map((each) => each.uid), ["ola"]);
    assert.match(withDay.body.kinds[0].email.html, /Please answer by Thu 11 Feb\./);
    const noDay = await call("tess", R.preview.GET, RUN_PARAMS, { course: true });
    assert.equal(noDay.body.kinds[0].email, null, "not drawn without a day");
    const lines = sendGroups.exampleLines(withDay.body);
    assert.deepEqual(
      lines.map((each) => each.line),
      [sendWords.askedKindWords(withDay.body.kinds[0].email.to), sendWords.othersKindWords(withDay.body.kinds[1].email.to)],
    );
    assert.equal(sendGroups.exampleLines({ kinds: [withDay.body.kinds[1]] }), null, "one kind alone keeps the one line");
  });

  test("before a day is chosen, the dialog says to choose one and draws no email as the people's; with one, the examples", async () => {
    reset(seed(), { now: () => new Date() });
    const noDay = (await call("tess", R.preview.GET, RUN_PARAMS, { course: true })).body;
    const withDay = (await call("tess", R.preview.GET, RUN_PARAMS, { course: true, query: `?replyBy=${DAY}` })).body;
    assert.deepEqual(sendGroups.peopleEmailShown(noDay, true, null), [{ key: "choose-day", line: sendWords.CHOOSE_DAY_TO_SEE, email: null }]);
    assert.equal(sendWords.CHOOSE_DAY_TO_SEE, "Choose the day to answer by to see the email that asks people to accept their group.");
    const shown = sendGroups.peopleEmailShown(withDay, true, DAY);
    assert.deepEqual(shown.map((each) => each.key), ["group-to-answer", "placed-in-a-group"]);
    assert.ok(shown.every((each) => each.email !== null));
    // The asking kind alone, with no day: never another email ("You’ve moved") in its place.
    const alone = { ...noDay, kinds: [noDay.kinds[0]], people: { ...noDay.people, email: null }, moved: { ...noDay.moved, email: withDay.kinds[1].email } };
    assert.deepEqual(sendGroups.peopleEmailShown(alone, true, null).map((each) => each.email), [null]);
    // A press that asks nobody: the one email, as before.
    const ordinary = { ...withDay, kinds: [withDay.kinds[1]], people: { ...withDay.people, email: withDay.kinds[1].email } };
    assert.deepEqual(sendGroups.peopleEmailShown(ordinary, false, null).map((each) => each.key), ["one"]);
    const source = readFileSync(join(SRC, "features", "applications", "groups", "SendGroups.tsx"), "utf8");
    assert.match(source, /const shown = preview && preview !== "failed" \? peopleEmailShown\(preview, asks, replyBy\) : \[\];/, "the dialog draws through it");
  });

  test("a change of the site's own words is said as one, never as a change in Email designs", async () => {
    // Pure: the same wording and another fingerprint of the email that asks.
    assert.equal(plan.testStandingOf({ wording: "w", answerWording: "older" }, "w", "newer").state, "site-stale");
    assert.equal(plan.testStandingOf({ wording: "v", answerWording: "older" }, "w", "newer").state, "stale");
    assert.equal(plan.testStandingOf({ wording: "w", answerWording: "newer" }, "w", "newer").state, "fresh");
    assert.equal(
      plan.publishTestBlocker("site-stale"),
      // CHANGED ON PURPOSE: said only on Send groups, so in Send groups' words.
      "The site’s own words in the email that asks people to accept their group changed after the last test. Send yourself a test again before you send groups.",
    );
    const words = await loadTs(join("lib", "courses", "publishWords.ts"));
    assert.equal(
      words.testLine({ state: "site-stale", when: "5:38pm", who: null }),
      "Test sent to you at 5:38pm. The site’s own words in the email that asks people to accept their group changed since, so send yourself another before you send groups.",
    );
    assert.equal(
      words.testLine({ state: "site-stale", when: "5:38pm", who: "Zoe" }, "lead"),
      "Test sent to Zoe at 5:38pm. The site’s own words in the email that asks people to accept their group changed since, so an admin sends another before groups are sent.",
    );
    // Through the routes: a test of an older version of the email, and the press refused in those words, nobody emailed.
    await ready();
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "an older version of the site" });
    assert.equal((await summaryOf()).test.state, "site-stale");
    const pressed = await pressAsRead();
    assert.equal(pressed.status, 409);
    assert.match(JSON.stringify(pressed.body), /The site’s own words in the email that asks people to accept their group changed after the last test\./);
    assert.doesNotMatch(JSON.stringify(pressed.body), /Email designs/);
    assert.deepEqual(world.mail, []);
  });

  test("the dialog's words", () => {
    assert.equal(sendWords.ANSWER_BY, "Answer by");
    assert.equal(sendWords.ANSWER_BY_HINT, "Everybody this press asks to accept their group answers by this day.");
    // CHANGED ON PURPOSE: said of everybody whose accepted offer named no group, which is who gets it, whenever they accepted.
    assert.equal(sendWords.askedKindWords("Ola Hart"), "People who accepted an offer that named no group get this one. Ola Hart’s says:");
    assert.equal(sendWords.othersKindWords("Pip Rowe"), "Everybody else placed gets this one. Pip Rowe’s says:");
    const source = readFileSync(join(SRC, "features", "applications", "groups", "SendGroups.tsx"), "utf8");
    assert.match(source, /<Field id=\{`\$\{ids\}-day`\} label=\{ANSWER_BY\} hint=\{ANSWER_BY_HINT\}>/);
    assert.match(source, /useState\(send\.groupReplyBy \?\? ""\)/, "opens with the day kept on the intake");
  });
});

// ---------------------------------------------------------------------------
// 6. A run no intake names
// ---------------------------------------------------------------------------

describe("6. a run no intake names: exactly today's emails, pushes and seats", () => {
  test("an admin's press tells each their group in the group's own email, today's push, and no day on any seat", async () => {
    const OTHER = "another-course-autumn__run00009";
    const base = seed({ people: [] });
    base[`courseRuns/${OTHER}`] = runDoc({ label: "Autumn 2026", status: "running", startDate: "2027-02-15", courseTitle: "Another course" });
    base[`courseGroups/${G.mon}x`] = groupDoc({ runId: OTHER, name: "Group A", session: slot(1, "18:00", "Room 1"), campus: "jubilee", facilitatorUids: [], capacity: null });
    for (const uid of ["ola", "pip"]) {
      base[`courseApplications/${OTHER}__${uid}`] = row(uid, OTHER);
      base[`courseEnrolments/${OTHER}__${uid}`] = { ...seat(uid, `${G.mon}x`), runId: OTHER };
      // The same people's own applications on the intake say they accepted an offer: not read on this run.
      base[appPath(uid)] = intakeApp(uid, "offer");
    }
    reset(base, { now: () => new Date() });
    const params = { runId: OTHER };
    assert.equal((await call("zach", R.test.POST, params, { body: {}, course: true })).status, 200);
    world.mail.length = 0;
    const summary = (await call("zach", R.board.GET, params, { course: true })).body.publish;
    assert.equal("asks" in summary, false);
    assert.equal("headcount" in summary, false);
    const pressed = await call("zach", R.publish.POST, params, { body: { emails: summary.emails }, course: true });
    assert.equal(pressed.status, 200, JSON.stringify(pressed.body));
    assert.equal(world.mail.filter((mail) => /Your group for/.test(mail.subject)).length, 0);
    for (const uid of ["ola", "pip"]) {
      const stored = world.db.read(`courseEnrolments/${OTHER}__${uid}`);
      assert.deepEqual(Object.keys(stored).filter((key) => /^(group|allocated|told)/.test(key)).sort(), ["allocatedEmailAt", "allocatedEmailDelivery", "groupId", "toldGroupId"]);
      assert.deepEqual(world.pushes.find((push) => push.uid === uid), {
        uid,
        title: "You've got a place",
        body: "Another course: you're in Group A. The details are in your email.",
        url: `/learn/${encodeURIComponent(OTHER)}`,
      });
    }
    assert.equal(world.db.read(`courseNudges/publishtest__${OTHER}`).answerWording, undefined);
    assert.deepEqual(plan.testStandingOf({ wording: "w" }, "w"), plan.testStandingOf({ wording: "w" }, "w", null));
  });
});

// ---------------------------------------------------------------------------
// 7. The Group pill on the Offers view
// ---------------------------------------------------------------------------

const stands = await loadTs(join("lib", "applications", "intakes", "decide", "offerStands.ts"));
const offersLib = await loadTs(join("lib", "applications", "intakes", "decide", "offers.ts"));

describe("7. the Group pill: told and asked, told and accepted, not told", () => {
  const MON = { name: "Group Mon", weekday: 1, startTimeLocal: "18:00", campus: "jubilee" };
  const held = { state: "accepted", tone: "green", on: null };

  test("each state, worked out from the place and the seat", () => {
    assert.deepEqual(stands.groupStandsOf({ place: held, promisedBy: GROUPS_OUT, told: { asked: true, group: MON } }), { state: "emailed", tone: "amber", group: MON });
    assert.deepEqual(stands.groupStandsOf({ place: held, promisedBy: GROUPS_OUT, told: { asked: false, group: MON } }), { state: "accepted", tone: "green", group: MON });
    assert.deepEqual(stands.groupStandsOf({ place: held, promisedBy: GROUPS_OUT, told: null }), { state: "not-told", tone: "grey", promisedBy: GROUPS_OUT });
    // A place given back is no group told, whatever the seat says.
    const gave = { state: "declined", tone: "red", on: null };
    assert.equal(stands.groupStandsOf({ place: gave, promisedBy: GROUPS_OUT, told: { asked: true, group: MON } }).state, "not-told");
    assert.deepEqual([stands.GROUP_PILL.emailed, stands.GROUP_PILL.accepted], ["Emailed, no answer", "Accepted"]);
  });

  test("on the Offers view after a press: Ola amber with her group and its campus, Pip and Sian green; after Ola's yes, green", async () => {
    await ready();
    assert.equal((await pressAsRead()).status, 200);
    const pillOf = async (uid) => {
      const outcome = await offersLib.loadOffersView(world.db, made.sessionOf("tess"), TERM, INTAKE, NOW);
      assert.equal(outcome.status, "ok", JSON.stringify(outcome).slice(0, 200));
      const found = outcome.view.rows.find((each) => each.uid === uid);
      return found ? found.pills.group : null;
    };
    assert.deepEqual(await pillOf("ola"), { state: "emailed", label: "Emailed, no answer", tone: "warning", line: "Group Mon, Mondays 6pm", strong: false, sub: "Jubilee" });
    assert.deepEqual(await pillOf("pip"), { state: "accepted", label: "Accepted", tone: "success", line: "Group Mon, Mondays 6pm", strong: false, sub: "Jubilee" });
    assert.equal((await pillOf("sian"))?.state, "accepted", "a facilitator in their own group is asked nothing");
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: at("2027-01-21T09:00:00Z"), groupAcceptedGroupId: G.mon });
    assert.equal((await pillOf("ola")).state, "accepted");
    const filters = (await offersLib.loadOffersView(world.db, made.sessionOf("tess"), TERM, INTAKE, NOW)).view.filters;
    assert.deepEqual(filters.find((filter) => filter.key === "group").options.map((option) => option.value), ["not-told", "emailed", "accepted", "asking"]);
  });

  test("before any press, the pill is today's: not emailed, with the day the place promised", async () => {
    reset(seed(), { now: () => new Date() });
    const outcome = await offersLib.loadOffersView(world.db, made.sessionOf("tess"), TERM, INTAKE, NOW);
    const ola = outcome.view.rows.find((each) => each.uid === "ola");
    assert.equal(ola.pills.group.state, "not-told");
    assert.equal("sub" in ola.pills.group, false);
  });
});
