/**
 * LEAVING AN INTAKE'S COURSE ENDS THE PLACE (run via `npm test`).
 *
 *   DELETE /api/courses/runs/[runId]/enrol      "Leave the programme", the person's own leave
 *
 * THE WORLD is Spring 2027's AGI Strategy intake (Tess leads it, Lloyd
 * reviews it) and Alignment Research beside it (Nadia leads it), the run a
 * week before week 1, as `tests/intake-add-by-hand.test.mjs` draws it. Amara
 * accepted an offer and sits in Group A; Cora accepted an invitation and sits
 * in Group B; Ines is given a place by hand in Group A. Each has been told
 * their group. Dev holds a place on Alignment Research. Zach is an admin.
 * Every press goes through the real routes and writers; the mail door
 * records what it is handed and sends nothing.
 *
 * Held:
 *
 *  1. The leave ends the place on the person's own application to the intake,
 *     in the transaction that ends the seat, in exactly the shape staff's
 *     "They've left" writes (how "left", the moment, who), with their own
 *     account as who; nothing else on the record, the row on the run's list
 *     or the email changes. A second press writes nothing; a seat with no
 *     record at the intake leaves as before and makes none.
 *  2. Every reader of a place held then reads them right, as the persona that
 *     reads it: the intake's count of places (the one function, Add
 *     somebody's warning, the Offers view, as the lead and an admin); the
 *     second-place checks on the term's other course (its lead and an
 *     admin); their own yes to an invitation there; Add somebody's standing;
 *     their own list and Home line; the apply page, whose seat and record now
 *     agree; and putting them back, which asks the second-place question.
 *  3. Their own page says the words a place ended at their request has. An
 *     accepted offer that has ended, whoever ended it (they left, staff took
 *     them off, staff recorded that they left), is headed by the course and
 *     its term as a place given back is, never "You're in"; one still held
 *     keeps it.
 *  4. Nobody else leaves: signed out, a view-as session, a member of another
 *     course, the course's reviewer, its lead and an admin are refused and
 *     write nothing.
 *  5. THE CLASS: every writer that ends a seat either ends the place on the
 *     intake's record or is listed with the reason it need not, walked over
 *     every file that names the seats or reaches them through a helper, in
 *     both directions, with a self-test that fails a new writer that forgets.
 *
 * The combined form's own leave (its place given back, nothing at an intake)
 * is held by `tests/course-hub-leaving.test.mjs`.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { RUN, RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { makePeopleWorld } from "./lib/peopleWorld.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { walkSource } from "./lib/functionScan.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");

/** Mon 1 Feb 2027, noon in London: a week before week 1, four days before the groups go out. */
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });
process.env.NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://naisi.invalid";

const w = await makePeopleWorld("__leaveEndsThePlace", [
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
  // Each test starts the limiter afresh: the suite presses far more than one person would.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__leaveEndsThePlaceHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world } = w;

const OwnPage = (await w.loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "page.tsx"))).default;
const ListPage = (await w.loadTs(join("app", "(public)", "applications", "page.tsx"))).default;
const R = {
  add: await w.formRoute("programmes", "[programmeId]", "people", "add"),
  find: await w.formRoute("programmes", "[programmeId]", "people", "find"),
  reply: await w.formRoute("intakes", "[intakeId]", "application", "reply"),
  remove: await w.courseRoute("runs", "[runId]", "enrolments", "[uid]", "remove"),
  enrol: await w.courseRoute("runs", "[runId]", "enrol"),
  allocate: await w.courseRoute("runs", "[runId]", "allocate"),
  invite: await w.formRoute("programmes", "[programmeId]", "decide", "invite"),
};
const words = await w.lib("applications", "intakes", "byHand", "words.ts");
const normalise = await w.lib("applications", "intakes", "apply", "normalise.ts");
const places = await w.lib("applications", "intakes", "decide", "places.ts");
const offersLib = await w.lib("applications", "intakes", "decide", "offers.ts");
const mine = await w.lib("applications", "intakes", "apply", "mine.ts");
const replyRules = await w.lib("applications", "intakes", "apply", "replyRules.ts");
const placeCard = await w.lib("applications", "intakes", "apply", "placeCard.ts");
const applyView = await w.lib("applications", "intakes", "apply", "view.ts");
const ownOutcome = await w.lib("applications", "intakes", "apply", "ownOutcome.ts");
const decideModel = await w.lib("applications", "intakes", "decide", "model.ts");
const outcomeTest = await w.lib("applications", "intakes", "decide", "outcomeTest.ts");
const outcomeWords = await w.loadTs(join("features", "applications", "applyIntake", "outcomeWords.ts"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const SPRING = RUN.agiSpring;
const GROUP_A = "agi-spring-2027-group-a__grp00011";
const GROUP_B = "agi-spring-2027-group-b__grp00012";
const GROUPS_DAY = "2027-02-05";
const TITLE = "AGI Strategy Fellowship";
const at = (iso) => new Date(iso);
const TOLD = at("2027-01-31T18:00:00Z");

for (const [uid, role, name] of [
  ["rahul", "member", "Rahul Mehta"],
  ["sofia", "member", "Sofia Rossi"],
  ["cora", "member", "Cora Hale"],
  ["quinn", "member", "Quinn Ashby"],
]) {
  CAST[uid] = CAST[uid] ?? session(uid, role, false, name);
}
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}@example.com`, displayName: CAST[uid].displayName, via: "form",
  stage: "sent", answers: {}, sharedSnapshot: null, sentAt: at("2027-01-20T10:00:00Z"), afterDeadline: false,
  createdAt: at("2027-01-18T10:00:00Z"), updatedAt: at("2027-01-20T10:00:00Z"), ...extra,
});
const PLACE = { outcome: "accept", sentAt: at("2027-01-29T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, groupsBy: GROUPS_DAY };
const INVITATION = { outcome: "invitation", sentAt: at("2027-01-29T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null };
const heldPlace = (uid, intakeId = INTAKE) => sentApp(uid, intakeId, { result: PLACE, reply: { answer: "coming", at: at("2027-01-30T10:00:00Z"), reason: "" } });
const seatPath = (uid, runId = SPRING) => `courseEnrolments/${runId}__${uid}`;
const rowPath = (uid, runId = SPRING) => `courseApplications/${runId}__${uid}`;
const formRow = (uid, name) => ({ runId: SPRING, courseId: "agi-strategy__c0urse01", uid, displayName: name, status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE } });
const seat = (uid, groupId, over = {}) => ({
  runId: SPRING, courseId: "agi-strategy__c0urse01", uid, groupId, status: "active", role: "learner",
  selfEnrolled: false, applicationId: null, joinedWeekNumber: 1, allocatedEmailAt: TOLD, attendance: {},
  createdAt: TOLD, updatedAt: TOLD, ...over,
});

function seed() {
  const base = applySeed({ intake: { places: 24, week1: "2027-02-08" } });
  base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].week1 = "2027-02-08";
  base[`courseRuns/${SPRING}`] = runDoc({
    label: "Spring 2027", status: "applications-open", startDate: "2027-02-08", groupsGoOutOn: GROUPS_DAY,
    weekPlan: Array.from({ length: 8 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` })),
  });
  base[`courseRuns/${RUN_TWO}`] = { ...base[`courseRuns/${RUN_TWO}`], status: "applications-open", groupsGoOutOn: GROUPS_DAY };
  base[`courseGroups/${GROUP_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["rahul"], capacity: 12, memberCount: 1 });
  base[`courseGroups/${GROUP_B}`] = groupDoc({
    runId: SPRING, name: "Group B", facilitatorUids: ["sofia"], capacity: 12, memberCount: 1, campus: "jubilee",
    session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 120, location: "Room B12", meetingUrl: null, notes: "" },
  });
  for (const uid of ["rahul", "sofia", "cora", "quinn", "nadia", "amara", "dev", "omar"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  // Amara: an accepted offer, in Group A, told.
  base[appPath("amara")] = heldPlace("amara");
  base[rowPath("amara")] = formRow("amara", "Amara Okafor");
  base[seatPath("amara")] = seat("amara", GROUP_A);
  // Cora: an accepted invitation, in Group B, told.
  base[appPath("cora")] = sentApp("cora", INTAKE, { via: "invitation", stage: "started", sentAt: null, result: INVITATION, reply: { answer: "accepted", at: at("2027-01-30T10:00:00Z"), reason: "" } });
  base[rowPath("cora")] = formRow("cora", "Cora Hale");
  base[seatPath("cora")] = seat("cora", GROUP_B);
  base[appPath("bea")] = sentApp("bea");
  base[appPath("dev", INTAKE_TWO)] = heldPlace("dev", INTAKE_TWO);
  return base;
}

function fresh() {
  globalThis.__leaveEndsThePlaceHits?.clear();
  w.reset(seed());
  w.at(NOW);
  world.mail.length = 0;
}

const read = (path) => world.db.read(path);
const everything = () => w.everything();
const as = (uid) => w.sessionOf(uid);
const P = (intakeId = INTAKE) => ({ roundId: TERM, programmeId: intakeId });
const press = (who, body, intakeId = INTAKE) => w.call(who, R.add.POST, P(intakeId), { body });
const later = (uid, extra = {}) => ({ uid, groupId: null, email: false, ...extra });
const recordOf = (uid, intakeId = INTAKE) => normalise.normaliseIntakeApplication(appPath(uid, intakeId).split("/")[1], read(appPath(uid, intakeId)));
const applicantOf = (uid) => ({ uid, email: `${uid}@example.com`, role: "member", displayName: CAST[uid].displayName });
const settle = async () => {
  for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

/** Ines, given a place by hand in Group A by the lead, and told it, as Publish tells a seat. */
async function inesGivenAPlaceByHand() {
  const done = await press("tess", { uid: "ines", groupId: GROUP_A, email: false });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  world.db.poke(seatPath("ines"), { allocatedEmailAt: TOLD });
}

/** "Leave the programme" on their programme page, through its route, as its owner. */
async function leaves(uid, options = {}) {
  const left = await w.call(uid, R.enrol.DELETE, { runId: SPRING }, { body: { confirmName: TITLE, reason: options.reason ?? null }, course: true, viewAs: options.viewAs ?? false });
  await settle();
  return left;
}
async function leavesTheCourse(uid) {
  const left = await leaves(uid);
  assert.equal(left.status, 200, `${uid}: ${JSON.stringify(left.body)}`);
  assert.equal(read(seatPath(uid)).status, "withdrawn", `${uid} has left`);
}

/** The place pill of one person's row on the Offers view, as `who` reads it. */
async function placePillOf(who, uid) {
  const out = await offersLib.loadOffersView(world.db, as(who), TERM, INTAKE, NOW);
  assert.equal(out.status, "ok", who);
  return out.view.rows.find((row) => row.uid === uid).pills.place;
}

// ---------------------------------------------------------------------------
// 1. The write
// ---------------------------------------------------------------------------

describe("1. the leave ends the place on their own application, in the write that ends the seat", () => {
  test("however the place was reached: how \"left\", the moment and their own account, and nothing else of the record", async () => {
    fresh();
    await inesGivenAPlaceByHand();
    for (const who of ["amara", "cora", "ines"]) {
      const record = JSON.stringify(read(appPath(who)));
      const row = JSON.stringify(read(rowPath(who)));
      const counts = JSON.stringify(read(`courseRuns/${SPRING}`).applicationCounts);
      assert.equal(replyRules.holdsAPlace(recordOf(who)), true, `${who} holds the place`);
      await leavesTheCourse(who);
      const after = read(appPath(who));
      assert.deepEqual(Object.keys(after.placeEnded).sort(), ["at", "byUid", "how"], who);
      assert.deepEqual([after.placeEnded.how, after.placeEnded.byUid], ["left", who], who);
      assert.equal(after.placeEnded.at.getTime(), NOW.getTime(), `${who}: the moment they left`);
      // Nothing else of the record moves: what was sent, what they answered, how it was given.
      const { placeEnded, ...rest } = after;
      assert.deepEqual(JSON.parse(JSON.stringify(rest)), JSON.parse(record), `${who}: the rest of the record`);
      assert.ok(placeEnded, who);
      // The row on the run's list, and the run's counts, stay as they were, as when staff record that somebody left.
      assert.equal(JSON.stringify(read(rowPath(who))), row, `${who}: the row on the run's list`);
      assert.equal(JSON.stringify(read(`courseRuns/${SPRING}`).applicationCounts), counts, `${who}: the run's counts`);
      assert.equal(replyRules.holdsAPlace(recordOf(who)), false, `${who} holds no place`);
    }
    // One email to each, "You've left", and nobody else.
    assert.deepEqual(world.mail.map((sent) => [sent.to, sent.subject]), [
      ["amara@example.com", `You've left ${TITLE}`],
      ["cora@example.com", `You've left ${TITLE}`],
      ["ines@example.com", `You've left ${TITLE}`],
    ]);
  });

  test("the same shape staff's \"They've left\" writes, but for who recorded it", async () => {
    fresh();
    // Omar holds a place and sits in Group B; the lead records that he left.
    world.db.seed("users/omar", userDoc(CAST.omar));
    world.db.seed(appPath("omar"), heldPlace("omar"));
    world.db.seed(rowPath("omar"), formRow("omar", "Omar Haddad"));
    world.db.seed(seatPath("omar"), seat("omar", GROUP_B));
    const asked = await w.call("tess", R.remove.POST, { runId: SPRING, uid: "omar" }, { body: { preview: true }, course: true });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const recorded = await w.call("tess", R.remove.POST, { runId: SPRING, uid: "omar" }, {
      body: { emails: asked.body.preview.emails, how: "left", reason: "Told the lead after week 1 that the term is too full.", survey: false },
      course: true,
    });
    assert.equal(recorded.status, 200, JSON.stringify(recorded.body));
    await leavesTheCourse("amara");
    const staffs = read(appPath("omar")).placeEnded;
    const own = read(appPath("amara")).placeEnded;
    assert.deepEqual(Object.keys(own).sort(), Object.keys(staffs).sort());
    assert.deepEqual([own.how, staffs.how], ["left", "left"]);
    assert.deepEqual([own.byUid, staffs.byUid], ["amara", "tess"]);
    assert.ok(own.at instanceof Date && staffs.at instanceof Date);
    // Both readers of the stored mark read the two alike.
    assert.deepEqual(normalise.readPlaceEnded(own), { how: "left", at: NOW, byUid: "amara" });
  });

  test("a second press writes nothing and emails nobody", async () => {
    fresh();
    await leavesTheCourse("amara");
    const before = everything();
    world.mail.length = 0;
    const again = await leaves("amara");
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a seat with no record at the intake leaves as before, and makes none", async () => {
    fresh();
    // Quinn's row on the run's list names the intake, with a seat in Group A, and no application there.
    world.db.seed(rowPath("quinn"), formRow("quinn", "Quinn Ashby"));
    world.db.seed(seatPath("quinn"), seat("quinn", GROUP_A));
    await leavesTheCourse("quinn");
    assert.equal(read(appPath("quinn")), undefined);
    assert.ok(!world.db.paths().some((path) => path.startsWith("intakeApplications/") && path.endsWith("__quinn")));
  });

  test("a record that holds no place is left as it is: an invitation they said no thanks to, beside a seat", async () => {
    fresh();
    // Stored by hand: the record says no to the invitation while a seat on the run is theirs. Nothing is held, so nothing ends.
    world.db.poke(appPath("cora"), { reply: { answer: "declined", at: at("2027-01-30T10:00:00Z"), reason: "" } });
    const before = JSON.stringify(read(appPath("cora")));
    await leavesTheCourse("cora");
    assert.equal(JSON.stringify(read(appPath("cora"))), before);
  });
});

// ---------------------------------------------------------------------------
// 2. Every reader, as the persona that reads it
// ---------------------------------------------------------------------------

describe("2. every reader of a place held reads somebody who left as holding none", () => {
  test("the intake's count of places: the one function, and the Offers view, as the lead and an admin", async () => {
    fresh();
    await inesGivenAPlaceByHand();
    const count = async () => {
      const read = await places.readIntakePlaces(world.db, TERM, INTAKE);
      return [read.held, read.coming];
    };
    assert.deepEqual(await count(), [3, 3]);
    for (const who of ["tess", "zach"]) assert.equal((await placePillOf(who, "amara")).label, "Accepted", who);
    await leavesTheCourse("amara");
    assert.deepEqual(await count(), [2, 2], "Amara counts no longer");
    await leavesTheCourse("ines");
    await leavesTheCourse("cora");
    assert.deepEqual(await count(), [0, 0]);
    for (const who of ["tess", "zach"]) {
      // The Offers view lists applications read and places given by hand; an invitation is neither.
      for (const uid of ["amara", "ines"]) {
        const pill = await placePillOf(who, uid);
        assert.equal(pill.label, "Left", `${who}: ${uid}`);
        assert.match(pill.line ?? "", /^Recorded by .+ on Mon 1 Feb$/, `${who}: ${uid}`);
      }
    }
  });

  test("Add somebody's warning past the places, as the lead: asked while Amara holds hers, not once she has left", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.places`]: 2 });
    const asked = await press("tess", later("quinn"));
    assert.deepEqual([asked.status, asked.body.warnings], [409, [{ kind: "places", words: "That’s 3 people with a place, for 2 places." }]]);
    await leavesTheCourse("amara");
    const added = await press("tess", later("quinn"));
    assert.equal(added.status, 200, JSON.stringify(added.body));
  });

  test("the term's other course: its lead may give a place by hand once she has left, and an admin's is no second place", async () => {
    fresh();
    const before = everything();
    const refused = await press("nadia", later("amara"), INTAKE_TWO);
    assert.deepEqual([refused.status, refused.body.error], [403, words.SECOND_PLACE_BY_HAND], "while she holds a place on AGI Strategy");
    assert.equal(everything(), before);
    await leavesTheCourse("amara");
    const leads = await press("nadia", later("amara"), INTAKE_TWO);
    assert.equal(leads.status, 200, JSON.stringify(leads.body));
    assert.equal(read(appPath("amara", INTAKE_TWO)).secondPlaceByUid, undefined, "no mark: an ordinary place");
    // An admin's, for Cora once she has left: an ordinary place too.
    await leavesTheCourse("cora");
    const admins = await press("zach", later("cora"), INTAKE_TWO);
    assert.equal(admins.status, 200, JSON.stringify(admins.body));
    assert.equal(read(appPath("cora", INTAKE_TWO)).secondPlaceByUid, undefined, "no mark: an ordinary place");
  });

  test("an invitation to the term's other course, from its lead and from an admin: a second place while she holds hers, an ordinary one once she has left", async () => {
    fresh();
    // Alignment Research is joined by invitation, and its invitation email has been tested as worded.
    const path = `admissionRounds/${TERM}`;
    const term = read(path);
    world.db.seed(path, { ...term, programmes: { ...term.programmes, [INTAKE_TWO]: { ...term.programmes[INTAKE_TWO], joinMode: "invitation" } } });
    world.db.poke(settingsPath(INTAKE_TWO), {
      emailTests: { invitation: { byUid: "zach", at: NOW, wording: outcomeTest.outcomeWordingFingerprint("invitation", { outcomeWording: {} }) } },
    });
    const invite = (who, uid) => w.call(who, R.invite.POST, P(INTAKE_TWO), { body: { uid } });
    for (const [who, refusal] of [["nadia", [403, decideModel.SECOND_PLACE_ADMIN_ONLY]], ["zach", [400, decideModel.NEEDS_THE_MESSAGE]]]) {
      const before = everything();
      const refused = await invite(who, "amara");
      assert.deepEqual([refused.status, refused.body.error], refusal, `${who}, while she holds a place on AGI Strategy`);
      assert.equal(everything(), before, who);
    }
    await leavesTheCourse("amara");
    const leads = await invite("nadia", "amara");
    assert.equal(leads.status, 200, JSON.stringify(leads.body));
    assert.equal(read(appPath("amara", INTAKE_TWO)).secondPlaceByUid, undefined, "an ordinary invitation");
    await leavesTheCourse("cora");
    const admins = await invite("zach", "cora");
    assert.equal(admins.status, 200, JSON.stringify(admins.body));
    assert.equal(read(appPath("cora", INTAKE_TWO)).secondPlaceByUid, undefined, "an ordinary invitation, with no message asked");
  });

  test("their own yes to an invitation on the term's other course: refused while they hold the place, taken once they have left", async () => {
    fresh();
    world.db.seed(appPath("amara", INTAKE_TWO), sentApp("amara", INTAKE_TWO, { via: "invitation", stage: "started", sentAt: null, result: INVITATION, reply: null, invitedByUid: "nadia" }));
    const accept = () => w.call("amara", R.reply.POST, { roundId: TERM, intakeId: INTAKE_TWO }, { body: { answer: "accepted" } });
    const before = everything();
    const refused = await accept();
    assert.deepEqual([refused.status, refused.body.error], [409, replyRules.alreadyHoldsAPlace("AGI Strategy Fellowship")]);
    assert.equal(everything(), before);
    await leavesTheCourse("amara");
    const taken = await accept();
    assert.equal(taken.status, 200, JSON.stringify(taken.body));
    assert.equal(read(appPath("amara", INTAKE_TWO)).reply.answer, "accepted");
  });

  test("Add somebody's standing, as the lead and an admin: their place has ended, on the card and in the add's refusal", async () => {
    fresh();
    const find = async (who) => (await w.call(who, R.find.GET, P(), { query: "?q=amara" })).body.found.map((each) => [each.uid, each.line]);
    for (const who of ["tess", "zach"]) assert.deepEqual(await find(who), [["amara", words.FOUND_LINE.here]], who);
    await leavesTheCourse("amara");
    for (const who of ["tess", "zach"]) {
      assert.deepEqual(await find(who), [["amara", words.FOUND_LINE.ended]], who);
      const before = everything();
      const refused = await press(who, later("amara"));
      assert.deepEqual([refused.status, refused.body.error], [409, words.placeEndedHere("Amara")], who);
      assert.equal(everything(), before, who);
    }
  });

  test("their own list and Home line: a place given by hand is no longer said once they have left", async () => {
    fresh();
    await inesGivenAPlaceByHand();
    const PLACE_LINE = "You have a place on AGI Strategy Fellowship, Spring 2027.";
    const lineOf = async () => (await mine.listOwnIntakeApplications(world.db, "ines", NOW)).map((line) => [line.state, line.news, line.placeLine]);
    assert.deepEqual(await lineOf(), [["added", false, PLACE_LINE]]);
    await leavesTheCourse("ines");
    assert.deepEqual(await lineOf(), [["added", false, null]]);
    const list = await w.draw(ListPage, "ines", {});
    assert.ok(!list.text.includes(PLACE_LINE), list.text);
    assert.ok(!list.text.includes("News on your application"));
  });

  test("the apply page: the seat and the record now agree, and the page shows no place", async () => {
    fresh();
    await inesGivenAPlaceByHand();
    for (const who of ["amara", "cora", "ines"]) await leavesTheCourse(who);
    for (const who of ["amara", "cora", "ines"]) {
      const onRun = { status: read(seatPath(who)).status, groupId: read(seatPath(who)).groupId };
      assert.equal(placeCard.placeReachedOf(recordOf(who)), null, `${who}: the record alone`);
      assert.equal(placeCard.placeReachedOf(recordOf(who), onRun), null, `${who}: with the seat`);
      assert.equal(placeCard.placeGoneOf(recordOf(who)), placeCard.placeGoneOf(recordOf(who), onRun), `${who}: the record and the seat say the same`);
      const view = await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
      assert.notEqual(view.state, "place", who);
    }
  });

  test("putting them back asks the second-place question: a lead is refused once they hold a place elsewhere; an admin's put-back marks it", async () => {
    fresh();
    await leavesTheCourse("amara");
    // Given a place on the term's other course by its lead, an ordinary one now.
    assert.equal((await press("nadia", later("amara"), INTAKE_TWO)).status, 200);
    const before = everything();
    const leads = await w.call("tess", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "amara", groupId: GROUP_A }] }, course: true });
    assert.equal(leads.body.placed ?? 0, 0, JSON.stringify(leads.body));
    assert.ok(JSON.stringify(leads.body).includes(decideModel.SECOND_PLACE_ADMIN_ONLY), JSON.stringify(leads.body));
    assert.equal(read(seatPath("amara")).status, "withdrawn");
    assert.equal(read(appPath("amara")).placeEnded.how, "left");
    assert.equal(everything(), before, "nothing written");
    const admins = await w.call("zach", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "amara", groupId: GROUP_A }] }, course: true });
    assert.equal(admins.body.placed, 1, JSON.stringify(admins.body));
    assert.equal(read(seatPath("amara")).status, "active");
    assert.equal("placeEnded" in read(appPath("amara")), false, "the mark goes with the put-back");
    assert.equal(read(appPath("amara")).secondPlaceByUid, "zach");
  });
});

// ---------------------------------------------------------------------------
// 3. Their own page
// ---------------------------------------------------------------------------

describe("3. their own page says their place ended as they asked, and nothing else of it", () => {
  test("an accepted offer, an accepted invitation and a place given by hand", async () => {
    fresh();
    await inesGivenAPlaceByHand();
    for (const who of ["amara", "cora", "ines"]) await leavesTheCourse(who);
    const ENDED = "Your place on AGI Strategy has ended, as you asked.";
    assert.equal(ownOutcome.placeEndedWords({ placeEnded: { how: "left", at: NOW, byUid: "amara" } }, "AGI Strategy"), ENDED);
    for (const who of ["amara", "cora", "ines"]) {
      const page = await mine.loadOwnApplicationPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
      assert.equal(page.outcome.ended, ENDED, who);
      const drawn = await w.draw(OwnPage, who, { roundId: TERM, intakeId: INTAKE });
      assert.equal(drawn.wrote, false, `${who}: opening the page writes nothing`);
      assert.ok(drawn.text.includes(ENDED), `${who}: ${drawn.text}`);
      for (const line of [
        outcomeWords.CANNOT,
        outcomeWords.DECLINE_THE_PLACE,
        outcomeWords.offerLead(null),
        outcomeWords.offerTitle(CAST[who].displayName.split(" ")[0]),
        outcomeWords.OFFER_CONFIRMED_BY_EMAIL,
        outcomeWords.groupPromise("Fri 5 Feb"),
        ...outcomeWords.OFFER_STEPS,
        "You have a place",
      ]) {
        assert.ok(!drawn.text.includes(line), `${who}: ${line}`);
      }
    }
    // Their answer is refused now, as for any place that has ended.
    const before = everything();
    const answer = await w.call("amara", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } });
    assert.deepEqual([answer.status, answer.body.error], [409, replyRules.PLACE_NOT_OPEN]);
    assert.equal(everything(), before);
  });

  test("an accepted offer that has ended takes the page of a place given back: no \"You’re in\", whoever ended it; one still held keeps it", async () => {
    fresh();
    // Omar and Quinn each accepted an offer and sit in Group B, as Amara does in Group A.
    for (const [uid, name] of [["omar", "Omar Haddad"], ["quinn", "Quinn Ashby"]]) {
      world.db.seed(appPath(uid), heldPlace(uid));
      world.db.seed(rowPath(uid), formRow(uid, name));
      world.db.seed(seatPath(uid), seat(uid, GROUP_B));
    }
    const TITLE_LINE = "AGI Strategy Fellowship, Spring 2027";
    const headingOf = (who) => outcomeWords.offerTitle(CAST[who].displayName.split(" ")[0]);
    for (const who of ["amara", "omar", "quinn"]) {
      const drawn = await w.draw(OwnPage, who, { roundId: TERM, intakeId: INTAKE });
      assert.ok(drawn.text.includes(headingOf(who)), `${who}, holding the place: ${drawn.text}`);
    }
    // Amara leaves by herself; the lead takes Omar off; an admin records that Quinn left.
    await leavesTheCourse("amara");
    for (const [who, by, how] of [["omar", "tess", "taken-off"], ["quinn", "zach", "left"]]) {
      const asked = await w.call(by, R.remove.POST, { runId: SPRING, uid: who }, { body: { preview: true }, course: true });
      assert.equal(asked.status, 200, JSON.stringify(asked.body));
      const off = await w.call(by, R.remove.POST, { runId: SPRING, uid: who }, {
        body: { emails: asked.body.preview.emails, how, reason: "Agreed with them in week 1 that another term suits better.", survey: false },
        course: true,
      });
      assert.equal(off.status, 200, JSON.stringify(off.body));
      assert.deepEqual([read(appPath(who)).placeEnded.how, read(appPath(who)).placeEnded.byUid], [how, by], who);
    }
    for (const [who, ended] of [
      ["amara", "Your place on AGI Strategy has ended, as you asked."],
      ["omar", "Your place on AGI Strategy has ended."],
      ["quinn", "Your place on AGI Strategy has ended, as you asked."],
    ]) {
      const drawn = await w.draw(OwnPage, who, { roundId: TERM, intakeId: INTAKE });
      assert.ok(drawn.text.startsWith(`${TITLE_LINE} ${ended}`), `${who}: ${drawn.text}`);
      assert.ok(!drawn.text.includes(headingOf(who)), `${who}: ${headingOf(who)}`);
      assert.ok(!drawn.text.includes("You’re in"), who);
      for (const line of [outcomeWords.DECLINE_THE_PLACE, outcomeWords.offerLead(null)]) assert.ok(!drawn.text.includes(line), `${who}: ${line}`);
    }
    // Somebody whose place still holds keeps the heading: Bea is offered a place and accepts it, as Amara did.
    world.db.seed(appPath("bea"), heldPlace("bea"));
    const held = await w.draw(OwnPage, "bea", { roundId: TERM, intakeId: INTAKE });
    assert.ok(held.text.includes(headingOf("bea")), held.text);
  });
});

// ---------------------------------------------------------------------------
// 4. Nobody else leaves
// ---------------------------------------------------------------------------

describe("4. nobody else leaves, and nothing is written", () => {
  test("signed out, a view-as session, a member of another course, the course's reviewer, its lead and an admin", async () => {
    fresh();
    for (const [who, label, viewAs, status] of [
      [null, "signed out", false, 401],
      ["amara", "an admin viewing as Amara", true, 403],
      ["dev", "a member of another course", false, 409],
      ["lloyd", "the course's reviewer", false, 409],
      ["tess", "the course's lead", false, 409],
      ["zach", "an admin", false, 409],
    ]) {
      const before = everything();
      const refused = await leaves(who, { viewAs });
      assert.equal(refused.status, status, `${label}: ${JSON.stringify(refused.body)}`);
      assert.equal(everything(), before, `${label}: nothing written`);
      assert.equal(world.mail.length, 0, `${label}: nobody emailed`);
    }
    assert.equal(replyRules.holdsAPlace(recordOf("amara")), true, "Amara still holds her place");
  });
});

// ---------------------------------------------------------------------------
// 5. The class: a seat ended while the intake's record still holds the place
// ---------------------------------------------------------------------------

/**
 * EVERY WRITER THAT ENDS A SEAT, and what it does about the place an intake's record holds.
 *
 * A seat (`courseEnrolments`) ends when its status becomes one of the seat's ending statuses (read from the seat's own
 * module: every status but "active") or when the document is deleted. On a run an intake names, the person's own
 * application to the intake holds the place the seat held, and every count of places, every second-place check and
 * their own pages read that record. So a writer that ends a seat either ENDS THE PLACE on the record in the same
 * transaction (`endPlace`, from `src/lib/courses/takeOff/placeEnded.ts`), or is listed here with why it need not.
 *
 * THE WALK: every file under `src` that names the seats collection (`"courseEnrolments"` as a string), or imports a
 * SEAT HELPER (a function exported from such a file, typed to return a reference or query, whose body names the
 * seats: `enrolmentRef` and `enrolmentRefsFor` today), and in it any of
 *  - an ending status written as a literal (`status: "withdrawn"`, `x.status = "removed"`);
 *  - a document deleted (`tx.delete(`, `batch.delete(`, `recursiveDelete(`, `drainQuery(`, `ref.delete()`);
 *  - a `status:` in a write's own object (`tx.update(…, { status: X })`) whose value is not a literal: it cannot be
 *    read without running it, so the entry has to say what each such name holds.
 * What it cannot follow is reported, never skipped: an exported binding of the collection's name, and a seat helper
 * exported again from another module (the importers of either could not be seen).
 * Each entry is checked in both directions: every file the walk finds is listed, and every entry is a file it finds.
 */
const SEAT_ENDERS = {
  "lib/courses/leaveRun.ts": {
    ends: true,
    why: "the person's own leave (\"Leave the programme\", and \"I can't make it\" from somebody in a group on a combined form): on an intake's course it ends the place on their own application in the transaction that ends the seat",
  },
  "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": {
    ends: true,
    unresolved: { ROW_CLOSED: "the status of the row on the run's own list that Course run's take-off closes (\"withdrawn\"), never a seat's" },
    why: "taking somebody off, and recording that they left: on an intake's course it ends the place on their own application in the transaction that ends the seat",
  },
  "lib/applications/intakes/apply/replyStore.ts": {
    ends: false,
    proof: [
      'if (seat.uid === user.uid && seat.runId === runId && seat.role === "learner" && seat.status === "active") {',
      'tx.update(rowRef, { status: "withdrawn", updatedAt: FieldValue.serverTimestamp() });',
      "tx.update(ending.seatRef, {",
    ],
    unresolved: { OFFER_MOVES_DRAFT_TO: "the run's own status, moved on from a draft when an invitation is accepted" },
    why: "the person's own answer: a decline of the group Send groups asked them to accept ends their seat, and in the same transaction writes their reply \"cannot\" on their own application, which ends the place wherever a place is counted (holdsAPlace false, sentOf gave-back, the Place pill Declined); every other active seat refuses it. It is not marked as an ended place (placeEnded), the mark of a place held and then left or taken off, whose words (\"Your place … has ended\", the pill \"Left\") would be untrue of a place given back before it started.",
  },
  "lib/applications/intakes/decide/withdraw.ts": {
    ends: false,
    proof: ['if (seat.exists && (seat.data() ?? {}).status !== "withdrawn") return refuse(409, SEATED_NO_WITHDRAW);', 'tx.update(rowRef, { status: "withdrawn", updatedAt: FieldValue.serverTimestamp() });'],
    why: "withdrawing an offer nobody answered refuses anybody with a seat still on the run, and closes only the row on the run's list; the withdrawn result holds no place",
  },
  "lib/applications/intakes/decide/reverse.ts": {
    ends: false,
    proof: ['seated = seat.exists && seatStatus !== "withdrawn";', "tx.delete(rowRef);"],
    why: "a reversal refuses anybody with a seat still on the run, deletes only the row on the run's list, and clears the result and the reply with any mark of an ended place, so nothing is left holding",
  },
  "lib/courses/groupFacilitators.ts": {
    ends: false,
    proof: ['if (existing.role === "facilitator") {', 'writer.update(ref, { status: "removed", updatedAt: FieldValue.serverTimestamp() });'],
    why: "standing somebody down as a group's facilitator retires a facilitator's own seat only, which holds no place on any intake",
  },
  "lib/courses/moveRequest/decide.ts": {
    ends: false,
    proof: ["tx.update(db.collection(COURSE_REQUESTS_COLLECTION).doc(fresh.id), {", 'status: "withdrawn",'],
    why: "withdrawing a request to move group is the request's own status; the seat is only read, and stays as it was",
  },
  "lib/courses/visitRequest/decide.ts": {
    ends: false,
    proof: ["tx.update(db.collection(COURSE_REQUESTS_COLLECTION).doc(fresh.id), {", 'status: "withdrawn",'],
    why: "withdrawing a request to visit another group's session is the request's own status; the seat is only read, and stays as it was",
  },
  "lib/courses/excused/decide.ts": {
    ends: false,
    proof: ['{ ...week, status: "withdrawn" as const, withdrawnAt: now }'],
    why: "withdrawing a week from a request to miss it is that week's own status on the request; the seat holds its place throughout",
  },
  "app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts": {
    ends: false,
    proof: ['const ref = db.collection("courseExerciseResponses").doc(id);', "tx.delete(ref);"],
    why: "an answer emptied of its words is deleted from the answers; the seat is read to say who may write, and stays as it was",
  },
  "app/api/courses/runs/[runId]/reflections/[promptId]/route.ts": {
    ends: false,
    proof: ['const ref = db.collection("courseExerciseResponses").doc(id);', "tx.delete(ref);"],
    why: "a reflection emptied of its words is deleted from the answers; the seat is read to say who may write, and stays as it was",
  },
  "app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts": {
    ends: false,
    proof: ['const ref = db.collection("courseExerciseResponses").doc(id);', "tx.delete(ref);"],
    why: "a written answer emptied of its words is deleted from the answers; the seat is read to say who may write, and stays as it was",
  },
  "lib/courses/allocationPublish.ts": {
    ends: false,
    proof: ["const ref = db.collection(NUDGES).doc(facilitator.markerId);", "await ref.delete();", 'export { PRESS_STALE_MS, pressLockId, releasePressLock, takePressLock, type PressLock } from "./publishLock";'],
    why: "Publish deletes its own markers (a facilitator's email that failed, a moved person's markers once their email has gone), and its press's lock is taken and released in ./publishLock.ts; the seats it tells, and asks to accept their group, are written as told, never ended",
  },
  "lib/applications/intakes/apply/groupAskStore.ts": {
    ends: false,
    proof: ["tx.update(db.collection(COURSE_REQUESTS_COLLECTION).doc(ask.id), {", 'status: "withdrawn",', "if (seatSnap.exists) return null;"],
    why: "an ask for a different group: closing one writes the ask's own status (withdrawn), a request's and never a seat's; the only seat it writes is a first seat for somebody who sends their ask from an offer, made only when they have none, so no seat ends",
  },
  "lib/courses/sendGroups/remove.ts": {
    ends: false,
    proof: ['{ collection: "courseEnrolments", by: "run", field: "runId", trace: "a seat" },', 'tx.delete(db.collection("courseGroups").doc(group.id));'],
    why: "removing a group for good deletes the group's own document, and only when nothing names it: a seat of the run that names the group is one of the traces that keeps it, read and never written, so no seat ends",
  },
  "lib/courses/feedback/send.ts": {
    ends: false,
    proof: ["const ref = db.collection(COURSE_FEEDBACK_SENDS_COLLECTION).doc(feedbackPressId(runId));"],
    why: "sending the feedback form deletes its own press lock; the seats are read for who to send it to, never ended",
  },
  "lib/courses/getReady/remind.ts": {
    ends: false,
    proof: ["const ref = db.collection(NUDGES).doc(freeReminderMarkerId(input.runId, person.uid, dateKey));"],
    why: "the reminder to say when they are free deletes its own marker when a send fails; the seats are read, never ended",
  },
  "lib/courses/moveFromWeek.ts": {
    ends: false,
    proof: ['tx.delete(db.collection("courseNudges").doc(joinedMarkerId(runId, from.id, facilitatorUid, uid)));'],
    why: "moving somebody's group from a week deletes the facilitators' joined and left markers; the seat moves group and stays on the run",
  },
  // Reaches the seats through a helper (`enrolmentRefsFor`), to read one.
  "lib/courses/facilitatorAsks/act.ts": {
    ends: false,
    proof: ["const [row] = await db.getAll(...enrolmentRefsFor(db, context.run.id, [person.uid]));", "const ref = db.collection(FACILITATING_COLLECTION).doc(trainingId(context.run.id));"],
    why: "asking somebody to facilitate reads their seat through the helper and deletes only its own ask when its email fails, or the training session when it is cleared; no seat is ended",
  },
  "lib/memberNotes/store.ts": {
    ends: false,
    proof: ["const { ref, note } = await noteAbout(db, subjectUid, noteId);", "await ref.delete();"],
    why: "an admin deletes a note about a member; seats are read for which courses the note may be read on, never ended",
  },
  "lib/firestore/accountDeletion.ts": {
    ends: false,
    proof: ['db.collection("courseEnrolments").where("uid", "==", uid)', "async function deleteIntakeApplications(", "await deleteIntakeApplications(db, uid)"],
    why: "deleting an account deletes its seats and, in the same sweep, every application of theirs to an intake, so no record is left to hold a place",
  },
  "lib/firestore/courseDeletion.ts": {
    ends: false,
    proof: ['drainQuery(db, "courseEnrolments", byRunId("courseEnrolments"), budget)', '.where("formVersion", "==", PER_COURSE_FORM_VERSION)'],
    why: "destroying a run deletes its seats, and is refused while any intake of a per-course term names the run, so no intake's record is left holding a place on it",
  },
};

/** The seat's statuses, from its own module, and those that end one. */
const SEAT_MODULE = readFileSync(join(SRC, "lib", "firestore", "courseEnrolments.ts"), "utf8");
const STATUSES = [...(/export const ENROLMENT_STATUSES: CourseEnrolmentStatus\[\] = \[([^\]]*)\]/.exec(SEAT_MODULE)?.[1] ?? "").matchAll(/"([a-z-]+)"/g)].map((m) => m[1]);
const ENDING = STATUSES.filter((status) => status !== "active");

const NAMES_SEATS = /["'`]courseEnrolments["'`]/;
const EXPORTED_NAME = /export\s+const\s+\w+\s*(?::\s*[^=]+)?=\s*["'`]courseEnrolments["'`]/;
const DELETES = /\b(?:tx|transaction|batch|writer|\w+Batch)\.delete\(|\brecursiveDelete\(|\bdrainQuery\(|\b\w*[Rr]ef\.delete\(\)/g;
const WRITE = /\b(?:tx|transaction|batch|writer|\w*[Rr]ef)\.(?:update|set|create)\(/g;

/** The text of a call's arguments, from its opening bracket. */
function argumentsAt(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    const c = code[i];
    if (c === "(" || c === "{" || c === "[") depth += 1;
    else if (c === ")" || c === "}" || c === "]") {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, i);
    }
  }
  return code.slice(open + 1);
}

const REFERENCE_TYPE = /\b(?:DocumentReference|CollectionReference|Query)\b/;

/**
 * The SEAT HELPERS a file exports: functions typed to return a reference or a query whose body names the seats (the
 * collection's name, or a local binding of it). A file importing one reaches the seats without naming them.
 */
function seatHelpersIn(code) {
  if (!NAMES_SEATS.test(code)) return [];
  const locals = [...code.matchAll(/\bconst\s+(\w+)\s*(?::\s*[^=]+)?=\s*["'`]courseEnrolments["'`]/g)].map((m) => m[1]);
  const seats = new RegExp([NAMES_SEATS.source, ...locals.map((name) => `\\b${name}\\b`)].join("|"));
  const out = [];
  for (const m of code.matchAll(/\bexport\s+(?:async\s+)?function\s+(\w+)\s*(?:<[^>]*>)?\s*\(|\bexport\s+const\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?\(/g)) {
    const open = m.index + m[0].length - 1;
    const after = code.slice(open + argumentsAt(code, open).length + 2);
    const declared = /^\s*:\s*([^{=]+?)\s*(?:\{|=>)/.exec(after);
    if (!declared || !REFERENCE_TYPE.test(declared[1])) continue;
    // The body: the braces after the return type, or an arrow's expression to the end of its statement.
    const rest = after.slice(declared[0].length - 1);
    const body = rest.startsWith("{") ? argumentsAt(rest, 0) : rest.slice(0, rest.search(/;\s*(?:\n|$)/) + 1 || rest.length);
    if (seats.test(body)) out.push(m[1] ?? m[2]);
  }
  return out;
}

/** The file an import's specifier names, as a path under src without its extension, or null for a package. */
function importedPath(fromFile, specifier) {
  if (specifier.startsWith("@/")) return specifier.slice(2);
  if (!specifier.startsWith(".")) return null;
  const parts = fromFile.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** Every name a file imports, by the path it comes from, and every name it exports again from another module. */
function importsOf(file, code) {
  const imported = [];
  for (const m of code.matchAll(/\bimport\s*(?:type\s+)?\{([^}]*)\}\s*from\s*["'`]([^"'`]+)["'`]/g)) {
    const from = importedPath(file, m[2]);
    if (!from) continue;
    for (const part of m[1].split(",")) {
      const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
      if (name) imported.push({ name, from });
    }
  }
  const again = [];
  for (const m of code.matchAll(/\bexport\s*(?:type\s+)?(\{[^}]*\}|\*)\s*from\s*["'`]([^"'`]+)["'`]/g)) {
    const from = importedPath(file, m[2]);
    if (!from) continue;
    const names = m[1] === "*" ? ["*"] : m[1].slice(1, -1).split(",").map((part) => part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim());
    for (const name of names) if (name) again.push({ name, from });
  }
  return { imported, again };
}

/** What one file does to a seat, from its code (comments removed, strings kept). Null when it reaches no seat. */
function seatEndingIn(code, throughHelper = false) {
  if (!NAMES_SEATS.test(code) && !throughHelper) return null;
  const literal = new RegExp(`\\bstatus\\s*:\\s*["'\`](${ENDING.join("|")})["'\`]|\\.status\\s*=\\s*["'\`](${ENDING.join("|")})["'\`]`, "g");
  const statuses = [...new Set([...code.matchAll(literal)].map((m) => m[1] ?? m[2]))].sort();
  const deletes = [...code.matchAll(DELETES)].length;
  const unresolved = new Set();
  for (const m of code.matchAll(WRITE)) {
    for (const s of argumentsAt(code, m.index + m[0].length - 1).matchAll(/\bstatus\s*:\s*([^,}\s]+)/g)) {
      if (!/^["'`]/.test(s[1])) unresolved.add(s[1]);
    }
  }
  return { statuses, deletes, unresolved: [...unresolved].sort(), exportsTheName: EXPORTED_NAME.test(code) };
}

/** The body of every `runTransaction(` callback in the code. */
function transactionBodies(code) {
  return [...code.matchAll(/\brunTransaction\(/g)].map((m) => argumentsAt(code, m.index + m[0].length - 1));
}

/**
 * The walk, over `files` ([path under src, code]), against `registry`: what is found, and every way it disagrees.
 * Pure, so the self-test below can hand it a tree with a writer that forgets.
 */
function walk(files, registry) {
  const found = new Map();
  const problems = [];
  // The seat helpers, by the path of the module that exports them (without its extension).
  const helpers = new Map();
  for (const [file, code] of files) {
    const names = seatHelpersIn(code);
    if (names.length > 0) helpers.set(file.replace(/\.(?:ts|tsx|mjs|js)$/, "").replace(/\/index$/, ""), names);
  }
  const isHelper = ({ name, from }) => (helpers.get(from) ?? []).includes(name) || (name === "*" && helpers.has(from));
  for (const [file, code] of files) {
    const { imported, again } = importsOf(file, code);
    for (const each of again.filter(isHelper)) problems.push(`${file}: exports a seat helper again (${each.name}), so a file that imports it from here is not walked`);
    const read = seatEndingIn(code, imported.some(isHelper));
    if (!read) continue;
    if (read.exportsTheName) problems.push(`${file}: exports the seats collection's name, so a file that imports it is not walked`);
    if (read.statuses.length === 0 && read.deletes === 0 && read.unresolved.length === 0) continue;
    found.set(file, read);
  }
  for (const file of found.keys()) if (!Object.hasOwn(registry, file)) problems.push(`${file}: ends a seat and is not listed`);
  for (const file of Object.keys(registry)) if (!found.has(file)) problems.push(`${file}: listed, and the walk does not find it ending a seat`);
  const codeOf = new Map(files);
  for (const [file, entry] of Object.entries(registry)) {
    const read = found.get(file);
    const code = codeOf.get(file);
    if (!read || code === undefined) continue;
    if (typeof entry.why !== "string" || entry.why.length < 40) problems.push(`${file}: a reason is missing or too short to be one`);
    const said = Object.keys(entry.unresolved ?? {}).sort();
    if (JSON.stringify(said) !== JSON.stringify(read.unresolved)) problems.push(`${file}: writes a status it cannot be read without running (${read.unresolved.join(", ") || "none"}), and its entry says ${said.join(", ") || "none"}`);
    const callsEnd = /\bendPlace\(\s*tx\b/.test(code) && /import\s*\{[^}]*\bendPlace\b[^}]*\}\s*from\s*"@\/lib\/courses\/takeOff\/placeEnded"/.test(code);
    if (entry.ends) {
      if (!callsEnd) problems.push(`${file}: listed as ending the place, and does not call endPlace from the one module`);
      // In the transaction that ends the seat: one callback holds both the ending status and the mark.
      const together = transactionBodies(code).some((body) => /\bendPlace\(\s*tx\b/.test(body) && read.statuses.some((status) => body.includes(`"${status}"`)));
      if (!together) problems.push(`${file}: does not end the place in the transaction that ends the seat`);
    } else {
      if (callsEnd) problems.push(`${file}: ends the place, and its entry says it need not`);
      if (!Array.isArray(entry.proof) || entry.proof.length === 0) problems.push(`${file}: names nothing its reason rests on`);
      for (const literal of entry.proof ?? []) if (!code.includes(literal)) problems.push(`${file}: its reason rests on \`${literal}\`, which the file no longer contains`);
    }
  }
  return { found: [...found.keys()].sort(), helpers: [...helpers].flatMap(([from, names]) => names.map((name) => `${from}#${name}`)).sort(), problems };
}

const TREE = [...walkSource(SRC)].map((file) => [relative(SRC, file).split(sep).join("/"), stripSource(readFileSync(file, "utf8"), { keepStrings: true })]);

describe("5. every writer that ends a seat ends the place on the intake's record, or says why it need not", () => {
  test("the seat's ending statuses are read from its own module", () => {
    assert.deepEqual(STATUSES, ["active", "withdrawn", "removed", "completed"]);
    assert.deepEqual(ENDING, ["withdrawn", "removed", "completed"]);
  });

  test("the walk is reading: it finds the writers this file knows by name, and the seat helpers", () => {
    const { found, helpers } = walk(TREE, SEAT_ENDERS);
    for (const known of ["lib/applications/freedPlaces/groups#enrolmentRef", "lib/courses/groupFacilitators#enrolmentRefsFor"]) {
      assert.ok(helpers.includes(known), `${known} hands back a seat's reference and the walk did not see it`);
    }
    for (const known of ["lib/courses/leaveRun.ts", "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts", "lib/firestore/accountDeletion.ts", "lib/courses/groupFacilitators.ts"]) {
      assert.ok(found.includes(known), `${known} ends a seat and the walk did not see it`);
    }
  });

  test("each is listed, every entry is a writer the walk finds, and each does what its entry says", () => {
    assert.deepEqual(
      walk(TREE, SEAT_ENDERS).problems,
      [],
      "A writer that ends a seat on a run an intake names leaves the person's application saying they hold the place: " +
        "every count of places, every second-place check and their own pages go on reading it. End the place with " +
        "endPlace in the same transaction, or list the file with why it need not.",
    );
  });

  test("self-test: a new writer that forgets, a writer that stops ending it, a status nobody can read, and a hidden name are each reported", () => {
    const forgets = [
      "lib/courses/newDoor.ts",
      'const ref = db.collection("courseEnrolments").doc(id);\nawait db.runTransaction(async (tx) => { tx.update(ref, { status: "withdrawn" satisfies CourseEnrolmentStatus }); });',
    ];
    const deletes = ["lib/courses/sweep.ts", 'const snap = await db.collection("courseEnrolments").where("runId", "==", runId).get();\nfor (const d of snap.docs) batch.delete(d.ref);'];
    const unreadable = ["lib/courses/other.ts", 'const ref = db.collection("courseEnrolments").doc(id);\ntx.update(ref, { status: LEFT });'];
    const hidden = ["lib/courses/names.ts", 'export const SEATS = "courseEnrolments";'];
    const unrelated = ["lib/courses/unrelated.ts", 'tx.update(ref, { status: "withdrawn" });'];
    const { problems } = walk([forgets, deletes, unreadable, hidden, unrelated], {});
    assert.deepEqual(problems, [
      "lib/courses/names.ts: exports the seats collection's name, so a file that imports it is not walked",
      "lib/courses/newDoor.ts: ends a seat and is not listed",
      "lib/courses/sweep.ts: ends a seat and is not listed",
      "lib/courses/other.ts: ends a seat and is not listed",
    ]);
    // Listed, and still wrong: ending it outside the transaction, a reason with no proof, an unread status unsaid.
    const outside = [
      "lib/courses/newDoor.ts",
      'import { endPlace } from "@/lib/courses/takeOff/placeEnded";\nconst ref = db.collection("courseEnrolments").doc(id);\nawait db.runTransaction(async (tx) => { tx.update(ref, { status: "withdrawn" }); });\nendPlace(tx, other, "left", uid);',
    ];
    const listed = walk([outside, unreadable], {
      "lib/courses/newDoor.ts": { ends: true, why: "a door that ends the place, but not in the transaction that ends the seat" },
      "lib/courses/other.ts": { ends: false, proof: [], why: "a writer whose status nobody can read without running it, and no proof" },
    }).problems;
    assert.deepEqual(listed, [
      "lib/courses/newDoor.ts: does not end the place in the transaction that ends the seat",
      "lib/courses/other.ts: writes a status it cannot be read without running (LEFT), and its entry says none",
      "lib/courses/other.ts: names nothing its reason rests on",
    ]);
    // The real leave, with its mark taken out, is reported.
    const leave = TREE.find(([file]) => file === "lib/courses/leaveRun.ts");
    const forgot = [leave[0], leave[1].replace(/if \(placeToEnd\) endPlace\(tx, placeToEnd, "left", user\.uid\);/, "")];
    assert.notEqual(forgot[1], leave[1], "the leave's mark is where this test looks for it");
    assert.deepEqual(walk([forgot], { [leave[0]]: SEAT_ENDERS[leave[0]] }).problems, [
      "lib/courses/leaveRun.ts: listed as ending the place, and does not call endPlace from the one module",
      "lib/courses/leaveRun.ts: does not end the place in the transaction that ends the seat",
    ]);
    // A seat reached through a helper another module exports, by either kind of address, and a helper exported again.
    const helper = [
      "lib/courses/seats.ts",
      'const SEATS = "courseEnrolments";\nexport function seatRef(db: Firestore, runId: string, uid: string): DocumentReference {\n  return db.collection(SEATS).doc(`${runId}__${uid}`);\n}\nexport const seatsOf = (db: Firestore, runId: string): Query => db.collection(SEATS).where("runId", "==", runId);',
    ];
    const throughRelative = ["lib/courses/door/leave.ts", 'import { seatRef } from "../seats";\nawait db.runTransaction(async (tx) => { tx.update(seatRef(db, runId, uid), { status: "removed" }); });'];
    const throughAlias = ["lib/other/sweep.ts", 'import { seatsOf as all } from "@/lib/courses/seats";\nfor (const d of (await all(db, runId).get()).docs) batch.delete(d.ref);'];
    const readsOnly = ["lib/other/read.ts", 'import { seatRef } from "@/lib/courses/seats";\nconst snap = await seatRef(db, runId, uid).get();'];
    const again = ["lib/other/index.ts", 'export { seatRef } from "@/lib/courses/seats";'];
    const throughHelpers = walk([helper, throughRelative, throughAlias, readsOnly, again], {});
    assert.deepEqual(throughHelpers.helpers, ["lib/courses/seats#seatRef", "lib/courses/seats#seatsOf"]);
    assert.deepEqual(throughHelpers.problems, [
      "lib/other/index.ts: exports a seat helper again (seatRef), so a file that imports it from here is not walked",
      "lib/courses/door/leave.ts: ends a seat and is not listed",
      "lib/other/sweep.ts: ends a seat and is not listed",
    ]);
    // And an entry for a file that no longer ends a seat is stale.
    assert.deepEqual(walk([], { "lib/courses/gone.ts": { ends: false, proof: ["x"], why: "a writer that has since stopped ending any seat at all" } }).problems, [
      "lib/courses/gone.ts: listed, and the walk does not find it ending a seat",
    ]);
  });
});
