/**
 * EVERYBODY ON ONE COURSE IN A TERM (run via `npm test`).
 *
 *   src/lib/applications/intakes/everybody/model.ts   the list, worked out
 *   src/lib/applications/intakes/everybody/load.ts    who may have it, and the reads
 *
 * There is no route or page for it yet, so the gate is held here where every
 * future screen will meet it: `loadEverybodyOnIntake`, handed the session a
 * request would arrive with. A view-as session IS the member it views as
 * (the session is swapped), so it is asked here as that member's session.
 *
 * Held, for a term of EITHER kind:
 *
 *  1. WHO: an admin and the course's own lead are given the list; a reviewer
 *     is told it is not theirs; everybody else (signed out, a member, somebody
 *     taking the course, a facilitator of one of its groups, the lead of
 *     another course of the term, committee with no role on it, SU-recognised
 *     or not, and a view-as session as a member) is answered as for a course
 *     that is not there. Never an empty list, and nothing is written.
 *  2. EACH PLACE, from records built the way the deciding package and the
 *     person's own reply leave them: a place sent and not answered, "I'm
 *     coming", "I can't make it", an invitation not answered, accepted and
 *     turned down, a second place in the term, placed in a group and told or
 *     not, left, and taken off. For Autumn's combined form, the People tab's
 *     own seed, unchanged, and the People tab's own rows agree with the list.
 *  3. ROLES AND STANDING: the lead, reviewers, facilitators by group, the
 *     run's track lead, a session given today; a lead and a reviewer who no
 *     longer meet the bar are returned lapsed and counted in no filter of
 *     their kind.
 *  4. WHAT IT NEVER HOLDS: no field outside the list below, no application
 *     answer, no reply's reason, no access requirement, no score, no conduct
 *     record, and the account's address only to an admin and the lead.
 *  5. THE NARROW ANSWER the hub reads: for a combined form exactly
 *     `listPlaceHolders`, for an intake the same rule as the list, with each
 *     holder's seat; nothing for anybody the gate refuses.
 *
 * Real: both modules and everything under them, the person's reply
 * (`recordIntakeReply`), the People tab's model and loader. Faked: what the
 * hand-over world fakes (the Admin SDK handle, the session, the mail door).
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, COURSE, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { A as AUTUMN_A, AGI, B as AUTUMN_B, C as AUTUMN_C, ROUND, peopleSeed, ANSWER as AUTUMN_ANSWER, ACCESS as AUTUMN_ACCESS, SAM_SAID } from "./lib/peopleWorld.mjs";

/** Tue 16 Feb 2027, noon in London: week 2 of Spring. Every read here is handed its own clock; this pins the rest. */
const NOW = new Date("2027-02-16T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const made = makeWorld("__intakeEverybody");
const { world, reset, lib, sessionOf } = made;
const load = await lib("applications", "intakes", "everybody", "load.ts");
const model = await lib("applications", "intakes", "everybody", "model.ts");
const replies = await lib("applications", "intakes", "apply", "replyStore.ts");
const repo = await lib("applications", "repo.ts");
const people = await lib("applications", "people", "load.ts");

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const at = (iso) => new Date(iso);

const SPRING_A = "agi-spring-2027-group-a__grp00011";
const SPRING_B = "agi-spring-2027-group-b__grp00012";

/** Words no list may carry, planted where each kind of thing is kept. */
const NEVER = {
  answer: "An answer only the committee reads about strategy.",
  reason: "Lectures clash with every session this term.",
  access: "A step-free room, please, near the lift.",
  score: "A reviewer's note that only deciders read.",
  conduct: "A conduct note only admins may read.",
  appliedAddress: "bea-applied@example.net",
};

const extra = {
  rahul: session("rahul", "member", false, "Rahul Mehta"),
  sofia: session("sofia", "member", false, "Sofia Rossi"),
  kofi: session("kofi", "member", false, "Kofi Asante"),
  sana: session("sana", "member", false, "Sana Malik"),
  hugo: session("hugo", "committee", false, "Hugo Brandt"),
};

const result = (outcome, sentAt = at("2027-01-29T10:00:00Z")) => ({ outcome, sentAt, message: "", bookingLink: null, suggestedIntake: null });

/** A person's own application to an intake, sent, as the send leaves it. */
function sentApp(uid, intakeId, over = {}) {
  return {
    termId: TERM,
    intakeId,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: (extra[uid] ?? CAST[uid]).displayName,
    via: "form",
    stage: "sent",
    answers: { [`${intakeId}-own`]: { why: NEVER.answer } },
    sharedSnapshot: null,
    sentAt: at("2027-01-20T10:00:00Z"),
    afterDeadline: false,
    createdAt: at("2027-01-18T10:00:00Z"),
    updatedAt: at("2027-01-20T10:00:00Z"),
    ...over,
  };
}

/** The row the send writes on the run beside a place. */
const row = (runId, uid, intakeId, status = "accepted") => ({
  runId,
  courseId: runId === RUN_TWO ? "alignment-research__c0urse04" : COURSE.agi,
  uid,
  displayName: uid,
  status,
  fromForm: { roundId: TERM, programmeId: intakeId },
});

/** A learner's seat as allocation and Publish leave one. */
const seat = (runId, uid, groupId, over = {}) => ({
  runId,
  courseId: COURSE.agi,
  uid,
  groupId,
  status: "active",
  role: "learner",
  selfEnrolled: false,
  applicationId: null,
  joinedWeekNumber: 1,
  allocatedEmailAt: at("2027-02-03T18:00:00Z"),
  attendance: {},
  createdAt: at("2027-02-03T18:00:00Z"),
  updatedAt: at("2027-02-03T18:00:00Z"),
  ...over,
});

/** A register whose session was given to somebody. */
const givenRegister = (runId, groupId, weekNumber, byUid, until) => ({
  runId,
  groupId,
  weekNumber,
  occurrence: 1,
  records: {},
  held: true,
  cover: { kind: "given", byUid, at: at("2027-02-15T09:00:00Z"), covering: ["sofia"], grantedByUid: "tess", grantedAt: at("2027-02-15T09:00:00Z"), until },
});

/**
 * SPRING 2027. AGI Strategy (`INTAKE`) takes applications by its form: Tess
 * leads it, Lloyd reviews it, its run has Group A (Rahul) and Group B
 * (Sofia), and Claudia is given Group B's week 2 until midnight. Alignment
 * Research (`INTAKE_TWO`) is joined by invitation, led by Nadia.
 *
 * On AGI Strategy: Amara and Rahul said they are coming and are in Group A,
 * told; Dev said so and is in Group B, not told; Tariq was sent a place and
 * has not answered; Nina said she can't make it; Omar left the run; Ines was
 * taken off it; Bea said she is coming and holds a second place, an
 * invitation an admin made to Alignment Research, which she accepted. Kofi
 * was told not this time and Sana never sent hers.
 *
 * On Alignment Research: Bea (above), Kofi invited and not answered, Sana
 * invited and said no thanks.
 */
async function springWorld() {
  const seed = applySeed();
  const term = seed[`admissionRounds/${TERM}`];
  term.programmes[INTAKE_TWO].joinMode = "invitation";
  seed[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01" });
  seed[`courseRuns/${RUN_TWO}`] = { ...seed[`courseRuns/${RUN_TWO}`], status: "running" };
  for (const [uid, who] of Object.entries(extra)) seed[`users/${uid}`] = userDoc(who);
  seed[`courseGroups/${SPRING_A}`] = groupDoc({ runId: RUN.agiSpring, name: "Group A", facilitatorUids: ["rahul"] });
  seed[`courseGroups/${SPRING_B}`] = groupDoc({
    runId: RUN.agiSpring,
    name: "Group B",
    facilitatorUids: ["sofia"],
    session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 120, location: "Room B8", meetingUrl: null, notes: "" },
  });
  seed["courseGroups/agi-spring-2027-old__grp00013"] = groupDoc({ runId: RUN.agiSpring, name: "Group Z", facilitatorUids: ["yusuf"], archived: true });

  for (const uid of ["amara", "rahul", "dev", "tariq", "nina", "omar", "ines", "bea"]) {
    seed[appPath(uid, INTAKE)] = sentApp(uid, INTAKE, { result: result("accept") });
    seed[`courseApplications/${RUN.agiSpring}__${uid}`] = row(RUN.agiSpring, uid, INTAKE);
  }
  seed[appPath("bea", INTAKE)].email = NEVER.appliedAddress;
  seed[appPath("kofi", INTAKE)] = sentApp("kofi", INTAKE, { result: result("not-this-time") });
  seed[appPath("sana", INTAKE)] = sentApp("sana", INTAKE, { stage: "started", sentAt: null });
  const invitation = (uid, over = {}) =>
    sentApp(uid, INTAKE_TWO, { via: "invitation", stage: "started", sentAt: null, invitedByUid: "nadia", result: result("invitation", at("2027-02-01T10:00:00Z")), reply: null, ...over });
  seed[appPath("bea", INTAKE_TWO)] = invitation("bea", { invitedByUid: "zach", secondPlaceByUid: "zach" });
  seed[appPath("kofi", INTAKE_TWO)] = invitation("kofi");
  seed[appPath("sana", INTAKE_TWO)] = invitation("sana");

  // Where the committee's thoughts and a person's private answers are kept: the list reads none of them.
  seed[`intakeReviews/${TERM}__${INTAKE}__amara__lloyd`] = { termId: TERM, intakeId: INTAKE, applicantUid: "amara", reviewerUid: "lloyd", notes: NEVER.score, scores: { q: 9 } };
  seed[`intakeDecisions/${TERM}__${INTAKE}__amara`] = { termId: TERM, intakeId: INTAKE, uid: "amara", outcome: "accept", message: NEVER.score };
  seed[`admissionApplicationPrivate/${TERM}__amara`] = { roundId: TERM, uid: "amara", accessRequirements: NEVER.access };
  seed["memberConductFlags/amara"] = { uid: "amara", reason: NEVER.conduct, setByUid: "zach", setAt: at("2027-01-01T10:00:00Z") };

  // Claudia is given Group B's week 2, today. Yusuf's week 1 cover ended last week. Tess took week 1 of Group A herself.
  seed[`courseAttendance/${RUN.agiSpring}__${SPRING_B}__w02`] = givenRegister(RUN.agiSpring, SPRING_B, 2, "claudia", at("2027-02-17T00:00:00Z"));
  seed[`courseAttendance/${RUN.agiSpring}__${SPRING_B}__w01`] = givenRegister(RUN.agiSpring, SPRING_B, 1, "yusuf", at("2027-02-10T00:00:00Z"));
  seed[`courseAttendance/${RUN.agiSpring}__${SPRING_A}__w01`] = {
    ...givenRegister(RUN.agiSpring, SPRING_A, 1, "tess", undefined),
    cover: { kind: "self", byUid: "tess", at: at("2027-02-09T18:00:00Z"), covering: ["rahul"] },
  };
  reset(seed, { now: () => at("2027-02-02T10:00:00Z") });

  // Each answer the person's own reply route writes.
  const reply = (uid, intakeId, answer, reason = "") =>
    replies.recordIntakeReply(world.db, { uid, displayName: (extra[uid] ?? CAST[uid]).displayName }, TERM, intakeId, answer, reason, at("2027-02-02T10:00:00Z"));
  for (const uid of ["amara", "rahul", "dev", "omar", "ines", "bea"]) await reply(uid, INTAKE, "coming");
  await reply("nina", INTAKE, "cannot", NEVER.reason);
  await reply("bea", INTAKE_TWO, "accepted");
  await reply("sana", INTAKE_TWO, "declined");

  // Then the groups, as allocation, Publish, leaving and a take-off leave the seats.
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__amara`, seat(RUN.agiSpring, "amara", SPRING_A));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__rahul`, seat(RUN.agiSpring, "rahul", SPRING_A));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__dev`, seat(RUN.agiSpring, "dev", SPRING_B, { allocatedEmailAt: null }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__omar`, seat(RUN.agiSpring, "omar", SPRING_B, { status: "withdrawn", droppedOutAt: at("2027-02-12T10:00:00Z") }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__ines`, seat(RUN.agiSpring, "ines", null, { status: "removed", droppedOutAt: at("2027-02-15T09:00:00Z"), allocatedEmailAt: null }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__sofia`, seat(RUN.agiSpring, "sofia", SPRING_B, { role: "facilitator" }));
}

/**
 * AUTUMN 2026's combined form, exactly as the People tab's suite seeds it
 * (`peopleSeed`), with one person more (Hugo, committee and not
 * SU-recognised) and Group C's week 3 given to Nadia today.
 */
function autumnWorld() {
  const seed = peopleSeed();
  seed["users/hugo"] = userDoc(extra.hugo);
  seed[`courseAttendance/${RUN.agi}__${AUTUMN_C}__w03`] = givenRegister(RUN.agi, AUTUMN_C, 3, "nadia", at("2026-11-18T00:00:00Z"));
  reset(seed);
}
const AUTUMN_NOW = new Date("2026-11-17T12:00:00Z");

const asWho = (uid) => (uid === null ? null : sessionOf(uid));
const everybody = (uid, termId, intakeId, now) => load.loadEverybodyOnIntake(world.db, asWho(uid), termId, intakeId, now);
const spring = (uid, intakeId = INTAKE) => everybody(uid, TERM, intakeId, NOW);
const autumn = (uid) => everybody(uid, ROUND, AGI, AUTUMN_NOW);

const personOf = (view, uid) => view.people.find((person) => person.uid === uid) ?? null;
const roleOf = (view, uid, kind) => personOf(view, uid)?.roles.find((role) => role.kind === kind) ?? null;
const placeOf = (view, uid) => roleOf(view, uid, "participant")?.place ?? null;
const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));

// ---------------------------------------------------------------------------
// 1. Who
// ---------------------------------------------------------------------------

/** [uid or null, what they are, what they are answered]. */
const SPRING_READERS = [
  [null, "somebody signed out", "none"],
  ["nobody", "a member on nothing", "none"],
  ["amara", "somebody taking the course", "none"],
  ["rahul", "a facilitator of one of its groups, taking it too", "none"],
  ["sofia", "a facilitator of one of its groups", "none"],
  ["lloyd", "its reviewer", "not-yours"],
  ["tess", "its lead", "ok"],
  ["nadia", "the lead of another course of the term", "none"],
  ["hugo", "committee, not SU-recognised, with no role on it", "none"],
  ["yusuf", "SU-recognised committee with no role on it", "none"],
  ["zach", "an admin", "ok"],
];

const AUTUMN_READERS = [
  [null, "somebody signed out", "none"],
  ["nobody", "a member on nothing", "none"],
  ["amara", "somebody taking the course", "none"],
  ["rahul", "a facilitator of one of its groups", "none"],
  ["lloyd", "its reviewer", "not-yours"],
  ["claudia", "its lead", "ok"],
  ["tess", "the lead of another programme of the term", "none"],
  ["hugo", "committee, not SU-recognised, with no role on it", "none"],
  ["yusuf", "the run's track lead, SU-recognised committee", "none"],
  ["zach", "an admin", "ok"],
];

describe("1. who is given the list", () => {
  test("an intake: the admin and its lead; a reviewer told it is not theirs; nobody else; nothing written", async () => {
    await springWorld();
    const before = everything();
    for (const [uid, who, want] of SPRING_READERS) {
      const outcome = await spring(uid);
      assert.equal(outcome.status, want, `${who} (${uid})`);
      if (want !== "ok") assert.deepEqual(Object.keys(outcome), ["status"], `${who} is told nothing but the refusal`);
    }
    assert.equal((await spring("tess")).view.reader, "lead");
    assert.equal((await spring("zach")).view.reader, "admin");
    assert.equal((await spring("nadia", INTAKE_TWO)).status, "ok", "the other course's lead reads their own course");
    assert.equal(everything(), before, "reading the list wrote nothing");
    assert.equal(world.mail.length, 0);
  });

  test("a view-as session is the member it views as, and is refused as that member", async () => {
    await springWorld();
    // An admin viewing as Amara arrives with Amara's session: the swap is the whole of view-as.
    assert.equal((await spring("amara")).status, "none");
    assert.equal((await spring("tess")).status, "ok", "the same course, read by its lead, is there");
  });

  test("an Autumn programme: the admin and its lead; a reviewer told it is not theirs; nobody else; nothing written", async () => {
    autumnWorld();
    const before = everything();
    for (const [uid, who, want] of AUTUMN_READERS) {
      const outcome = await autumn(uid);
      assert.equal(outcome.status, want, `${who} (${uid})`);
      if (want !== "ok") assert.deepEqual(Object.keys(outcome), ["status"], `${who} is told nothing but the refusal`);
    }
    assert.equal(everything(), before, "reading the list wrote nothing");
  });

  test("a term or a course that is not there is answered as one nobody may read", async () => {
    await springWorld();
    assert.equal((await everybody("zach", TERM, "no-such-intake", NOW)).status, "none");
    assert.equal((await everybody("zach", "no-such-term__t0000000", INTAKE, NOW)).status, "none");
    assert.equal((await everybody("zach", TERM, "__proto__", NOW)).status, "none");
  });

  test("the gate is a pure function of the session and the term", () => {
    const form = { programmeIds: ["p"], programmes: { p: { leadUid: "lead", reviewerUids: ["rev"] } } };
    const as = (uid, role, su) => ({ uid, role, suRecognised: su, email: null, permissions: {} });
    assert.deepEqual(load.everybodyGate(null, form, "p"), { ok: false, status: "none" });
    assert.deepEqual(load.everybodyGate(as("x", "admin", false), form, "p"), { ok: true, reader: "admin" });
    assert.deepEqual(load.everybodyGate(as("lead", "committee", true), form, "p"), { ok: true, reader: "lead" });
    assert.deepEqual(load.everybodyGate(as("lead", "committee", false), form, "p"), { ok: false, status: "none" }, "a lead off the SU's list");
    assert.deepEqual(load.everybodyGate(as("rev", "committee", true), form, "p"), { ok: false, status: "not-yours" });
    assert.deepEqual(load.everybodyGate(as("x", "admin", false), form, "q"), { ok: false, status: "none" }, "no such course");
  });
});

// ---------------------------------------------------------------------------
// 2. Each place
// ---------------------------------------------------------------------------

describe("2. each place on an intake", () => {
  test("every state, read off the person's own records and their seat", async () => {
    await springWorld();
    const { view } = await spring("tess");
    const status = (uid) => placeOf(view, uid)?.status ?? null;
    assert.equal(status("tariq"), "offered", "a place sent and not answered");
    assert.equal(status("bea"), "coming", "\"I'm coming\", in no group yet");
    assert.equal(status("amara"), "placed");
    assert.equal(status("rahul"), "placed");
    assert.equal(status("dev"), "placed", "placed and not told yet");
    assert.equal(status("nina"), "gave-back", "\"I can't make it\"");
    assert.equal(status("omar"), "left");
    assert.equal(status("ines"), "taken-off");
    assert.equal(personOf(view, "kofi"), null, "told not this time: not on the course");
    assert.equal(personOf(view, "sana"), null, "never sent: not on the course");

    assert.deepEqual(placeOf(view, "amara").group, { id: SPRING_A, name: "Group A", told: true });
    assert.deepEqual(placeOf(view, "dev").group, { id: SPRING_B, name: "Group B", told: false });
    assert.deepEqual(placeOf(view, "tariq").offeredOn, { key: "2027-01-29", words: "Fri 29 Jan" });
    assert.equal(placeOf(view, "tariq").replyBy, null, "an intake stores no day to answer by");
    assert.deepEqual(placeOf(view, "amara").saidYesOn, { key: "2027-02-02", words: "Tue 2 Feb" });
    assert.deepEqual(placeOf(view, "nina").endedOn, { key: "2027-02-02", words: "Tue 2 Feb" });
    assert.deepEqual(placeOf(view, "omar").endedOn, { key: "2027-02-12", words: "Fri 12 Feb" });
    assert.deepEqual(placeOf(view, "ines").endedOn, { key: "2027-02-15", words: "Mon 15 Feb" });
    assert.equal(placeOf(view, "ines").group, null, "a take-off clears the seat's group");
  });

  test("by invitation: not answered, accepted (a second place) and said no", async () => {
    await springWorld();
    const { view } = await spring("nadia", INTAKE_TWO);
    assert.equal(placeOf(view, "kofi").status, "invited");
    assert.deepEqual(placeOf(view, "kofi").offeredOn, { key: "2027-02-01", words: "Mon 1 Feb" });
    assert.equal(placeOf(view, "sana").status, "declined");
    assert.equal(placeOf(view, "bea").status, "coming");
    assert.deepEqual(placeOf(view, "bea").marks, { secondPlace: true, byInvitation: true });
    assert.equal(placeOf(view, "kofi").marks.byInvitation, false, "an invitation not answered has brought no place yet");
    assert.ok(personOf(view, "kofi").filters.includes("offered"));
    assert.ok(personOf(view, "sana").filters.includes("gave-back") && !personOf(view, "sana").filters.includes("everybody"));
  });

  test("the second place is marked on both courses, and on nobody else", async () => {
    await springWorld();
    const { view } = await spring("zach");
    assert.deepEqual(placeOf(view, "bea").marks, { secondPlace: true, byInvitation: false });
    for (const person of view.people) {
      const place = placeOf(view, person.uid);
      if (place && person.uid !== "bea") assert.equal(place.marks.secondPlace, false, person.uid);
    }
  });

  test("an intake's place agrees with holdsAPlace for everybody sent one", async () => {
    await springWorld();
    const rules = await lib("applications", "intakes", "apply", "replyRules.ts");
    const normalise = await lib("applications", "intakes", "apply", "normalise.ts");
    for (const path of world.db.paths().filter((each) => each.startsWith(`intakeApplications/${TERM}__${INTAKE}__`))) {
      const application = normalise.normaliseIntakeApplication(path.split("/")[1], world.db.read(path));
      const sent = model.intakeSentPlace(application);
      if (sent === null) {
        assert.equal(rules.holdsAPlace(application), false, path);
        continue;
      }
      assert.equal(model.placeHolds(model.placeOf(sent, null, new Map(), false)), rules.holdsAPlace(application), path);
    }
  });
});

describe("2. each place on an Autumn programme, from the People tab's own seed", () => {
  test("every state, and the lead reads only whom the People tab shows them", async () => {
    autumnWorld();
    const lead = (await autumn("claudia")).view;
    const admin = (await autumn("zach")).view;
    const status = (view, uid) => placeOf(view, uid)?.status ?? null;
    const want = {
      amara: "placed",
      kofi: "placed",
      bea: "placed",
      zach: "placed",
      dev: "offered",
      tariq: "offered",
      sam: "left",
      callum: "taken-off",
      nina: "gave-back",
      ruth: "invited",
    };
    for (const [uid, expected] of Object.entries(want)) {
      assert.equal(status(lead, uid), expected, `the lead: ${uid}`);
      assert.equal(status(admin, uid), expected, `an admin: ${uid}`);
    }
    // Invited on decision day to a programme they did not rank: the admin's to read alone, as on the People tab.
    assert.equal(status(admin, "ines"), "invited");
    assert.equal(status(admin, "sana"), "declined");
    for (const uid of ["ines", "sana"]) assert.equal(personOf(lead, uid), null, `${uid} is not the lead's to read`);
    for (const uid of ["wen", "omar"]) assert.equal(personOf(admin, uid), null, `${uid} is on nobody's AGI Strategy list`);

    assert.deepEqual(placeOf(lead, "amara").group, { id: AUTUMN_B, name: "Group B", told: true });
    assert.deepEqual(placeOf(lead, "kofi").group, { id: AUTUMN_B, name: "Group B", told: false });
    assert.deepEqual(placeOf(lead, "kofi").marks, { secondPlace: false, byInvitation: true });
    assert.deepEqual(placeOf(lead, "amara").saidYesOn, { key: "2026-10-26", words: "Mon 26 Oct" });
    assert.deepEqual(placeOf(lead, "ruth").replyBy, { key: "2026-10-29", words: "Thu 29 Oct" });
    assert.deepEqual(placeOf(lead, "ruth").offeredOn, { key: "2026-10-27", words: "Tue 27 Oct" });
    assert.deepEqual(placeOf(lead, "sam").endedOn, { key: "2026-11-02", words: "Mon 2 Nov" });
    assert.deepEqual(placeOf(lead, "callum").endedOn, { key: "2026-11-03", words: "Tue 3 Nov" });
    assert.deepEqual(placeOf(lead, "nina").endedOn, { key: "2026-10-23", words: "Fri 23 Oct" });
    assert.ok(personOf(lead, "zach").isAdmin, "an admin who holds a place is on the list, marked an admin");
  });

  test("the list's participants are exactly the People tab's rows, for the lead and for an admin", async () => {
    autumnWorld();
    for (const uid of ["claudia", "zach"]) {
      const tab = await people.loadProgrammePeople(world.db, sessionOf(uid), ROUND, AGI);
      const { view } = await autumn(uid);
      const listed = view.people.filter((person) => person.roles.some((role) => role.kind === "participant")).map((person) => person.uid);
      assert.deepEqual(listed.sort(), tab.view.rows.map((row) => row.uid).sort(), uid);
      for (const row of tab.view.rows) {
        const place = placeOf(view, row.uid);
        const holding = model.placeHolds(place);
        if (row.category === "holding" && row.status.kind !== "left") assert.ok(holding, `${row.uid} holds a place on the tab`);
        if (row.category !== "holding") assert.ok(!holding, `${row.uid} holds no place on the tab`);
      }
    }
  });

  test("before decisions have gone out, nobody is a participant, as on the People tab", async () => {
    autumnWorld();
    const stored = world.db.read(`admissionRounds/${ROUND}`);
    world.db.seed(`admissionRounds/${ROUND}`, { ...stored, decisionsSentAt: null });
    const { view } = await autumn("claudia");
    assert.deepEqual(view.people.filter((person) => person.roles.some((role) => role.kind === "participant")), []);
    assert.equal(view.counts.participants, 0);
    assert.ok(personOf(view, "claudia"), "the people who run it are listed still");
  });
});

// ---------------------------------------------------------------------------
// 3. Roles, standing and the counts
// ---------------------------------------------------------------------------

describe("3. roles and standing", () => {
  test("an intake: lead, reviewer, facilitators by group, a session given today; admins apart", async () => {
    await springWorld();
    const { view } = await spring("tess");
    assert.deepEqual(roleOf(view, "tess", "lead"), { kind: "lead", from: "term", standing: "holds" });
    assert.deepEqual(roleOf(view, "lloyd", "reviewer"), { kind: "reviewer", from: "term", standing: "holds" });
    assert.deepEqual(roleOf(view, "rahul", "facilitator"), { kind: "facilitator", from: "groups", groups: [{ id: SPRING_A, name: "Group A" }], standing: "holds" });
    assert.deepEqual(personOf(view, "rahul").roles.map((role) => role.kind), ["facilitator", "participant"]);
    assert.deepEqual(roleOf(view, "sofia", "facilitator").groups, [{ id: SPRING_B, name: "Group B" }]);
    assert.equal(roleOf(view, "sofia", "participant"), null, "a facilitator's own seat is not a place");
    assert.equal(personOf(view, "yusuf"), null, "an archived group's facilitator, and a cover that has ended, name nobody");
    assert.deepEqual(roleOf(view, "claudia", "cover"), {
      kind: "cover",
      from: "registers",
      sessions: [{ groupId: SPRING_B, groupName: "Group B", weekNumber: 2, occurrence: 1, until: "2027-02-17T00:00:00.000Z" }],
      standing: "holds",
    });
    assert.deepEqual(personOf(view, "tess").roles.map((role) => role.kind), ["lead"], "a lead covering a register themselves is the lead");
    assert.deepEqual(view.admins.map((admin) => admin.uid), ["zach"]);
    assert.equal(personOf(view, "zach"), null, "an admin with no role on the course is in admins alone");
    assert.deepEqual(view.counts, {
      everybody: 12,
      participants: 4,
      facilitators: 2,
      reviewers: 1,
      leads: 1,
      admins: 1,
      offered: 1,
      coming: 4,
      left: 2,
      "gave-back": 1,
    });
  });

  test("an Autumn programme: its lead, reviewer, the run's track lead, facilitators and a session given today", async () => {
    autumnWorld();
    const { view } = await autumn("claudia");
    assert.equal(roleOf(view, "claudia", "lead").standing, "holds");
    assert.equal(roleOf(view, "lloyd", "reviewer").standing, "holds");
    assert.deepEqual(roleOf(view, "yusuf", "track-lead"), { kind: "track-lead", from: "run", standing: "holds" });
    assert.deepEqual(roleOf(view, "sofia", "facilitator").groups.map((group) => group.id).sort(), [AUTUMN_A, AUTUMN_B].sort());
    assert.deepEqual(roleOf(view, "nadia", "cover").sessions.map((each) => [each.groupId, each.weekNumber]), [[AUTUMN_C, 3]]);
    assert.equal(view.termKind, "combined");
    assert.equal(view.courseName, "AGI Strategy");
    assert.equal(view.counts.admins, 1);
    assert.equal(view.counts.participants, 4, "Amara, Kofi, Bea and Zach are placed");
  });

  test("a lead and a reviewer who no longer meet the bar are lapsed, and counted as neither", async () => {
    await springWorld();
    world.db.seed("users/tess", { ...world.db.read("users/tess"), suRecognised: false });
    world.db.seed("users/lloyd", { ...world.db.read("users/lloyd"), role: "member", suRecognised: false });
    assert.equal((await spring("tess")).status, "none", "a lapsed lead is given nothing");
    const { view } = await spring("zach");
    assert.deepEqual(roleOf(view, "tess", "lead"), { kind: "lead", from: "term", standing: "lapsed" });
    assert.deepEqual(roleOf(view, "lloyd", "reviewer"), { kind: "reviewer", from: "term", standing: "lapsed" });
    assert.equal(view.counts.leads, 0);
    assert.equal(view.counts.reviewers, 0);
    assert.ok(personOf(view, "tess").filters.includes("everybody") && !personOf(view, "tess").filters.includes("leads"));
  });

  test("the same on Autumn, and an account that is gone stands for nothing", async () => {
    autumnWorld();
    world.db.seed("users/claudia", { ...world.db.read("users/claudia"), role: "member" });
    world.db.seed("users/lloyd", { ...world.db.read("users/lloyd"), suRecognised: false });
    await world.db.collection("users").doc("yusuf").delete();
    const { view } = await autumn("zach");
    assert.equal(roleOf(view, "claudia", "lead").standing, "lapsed");
    assert.equal(roleOf(view, "lloyd", "reviewer").standing, "lapsed");
    assert.equal(roleOf(view, "yusuf", "track-lead").standing, "lapsed", "the run's track lead, whose account is gone");
    assert.equal(view.counts.leads, 0);
    assert.equal(view.counts.reviewers, 0);
  });

  test("a session given to somebody who runs nothing on the course any more is lapsed", async () => {
    await springWorld();
    world.db.seed("users/claudia", { ...world.db.read("users/claudia"), role: "member", suRecognised: false });
    const { view } = await spring("zach");
    assert.equal(roleOf(view, "claudia", "cover").standing, "lapsed");
  });
});

// ---------------------------------------------------------------------------
// 4. What it never holds
// ---------------------------------------------------------------------------

/**
 * EVERY FIELD THE LIST MAY CARRY, by where it sits. A field added to the
 * model and not here fails; one listed here and gone fails too. Who may read
 * each: everything below goes to an admin and the course's lead alone, the
 * only readers given the list, and `email` is their account's address.
 */
const FIELDS = {
  view: ["admins", "counts", "courseName", "intakeId", "people", "reader", "runId", "termId", "termKind"],
  person: ["email", "filters", "isAdmin", "name", "roles", "uid"],
  admin: ["email", "name", "uid"],
  lead: ["from", "kind", "standing"],
  reviewer: ["from", "kind", "standing"],
  "track-lead": ["from", "kind", "standing"],
  facilitator: ["from", "groups", "kind", "standing"],
  cover: ["from", "kind", "sessions", "standing"],
  participant: ["from", "kind", "place"],
  place: ["endedOn", "group", "marks", "offeredOn", "replyBy", "saidYesOn", "status"],
  day: ["key", "words"],
  groupRef: ["id", "name"],
  placeGroup: ["id", "name", "told"],
  marks: ["byInvitation", "secondPlace"],
  session: ["groupId", "groupName", "occurrence", "until", "weekNumber"],
  counts: ["admins", "coming", "everybody", "facilitators", "gave-back", "leads", "left", "offered", "participants", "reviewers"],
};

function keysAre(value, kind, where) {
  assert.ok(value && typeof value === "object" && !Array.isArray(value), `${where} is an object`);
  assert.deepEqual(Object.keys(value).sort(), FIELDS[kind], `${where} carries a field the list does not name`);
  for (const [key, inner] of Object.entries(value)) {
    assert.ok(!(inner instanceof Date), `${where}.${key} is a Date, not text`);
  }
}

function checkView(view) {
  const seen = new Set();
  keysAre(view, "view", "the view");
  keysAre(view.counts, "counts", "counts");
  for (const admin of view.admins) keysAre(admin, "admin", `admin ${admin.uid}`);
  for (const person of view.people) {
    keysAre(person, "person", person.uid);
    for (const role of person.roles) {
      seen.add(role.kind);
      keysAre(role, role.kind, `${person.uid}'s ${role.kind}`);
      for (const group of role.groups ?? []) keysAre(group, "groupRef", `${person.uid}'s group`);
      for (const session of role.sessions ?? []) keysAre(session, "session", `${person.uid}'s session`);
      if (role.place) {
        const { place } = role;
        keysAre(place, "place", `${person.uid}'s place`);
        keysAre(place.marks, "marks", `${person.uid}'s marks`);
        if (place.group) keysAre(place.group, "placeGroup", `${person.uid}'s group`);
        for (const day of ["offeredOn", "replyBy", "saidYesOn", "endedOn"]) if (place[day]) keysAre(place[day], "day", `${person.uid}'s ${day}`);
      }
    }
  }
  return seen;
}

describe("4. what the list never holds", () => {
  test("no field outside the written list, for either kind of term and either reader", async () => {
    await springWorld();
    const kinds = new Set();
    for (const [uid, intakeId] of [["tess", INTAKE], ["zach", INTAKE], ["nadia", INTAKE_TWO]]) {
      for (const kind of checkView((await spring(uid, intakeId)).view)) kinds.add(kind);
    }
    autumnWorld();
    for (const uid of ["claudia", "zach"]) for (const kind of checkView((await autumn(uid)).view)) kinds.add(kind);
    assert.deepEqual([...kinds].sort(), ["cover", "facilitator", "lead", "participant", "reviewer", "track-lead"], "every kind of role was walked");
  });

  test("no answer, reason, access requirement, score, conduct record or application address", async () => {
    await springWorld();
    for (const [uid, intakeId] of [["tess", INTAKE], ["zach", INTAKE], ["nadia", INTAKE_TWO], ["zach", INTAKE_TWO]]) {
      const text = JSON.stringify(await spring(uid, intakeId));
      for (const [what, words] of Object.entries(NEVER)) assert.ok(!text.includes(words), `${uid} on ${intakeId}: the ${what}`);
    }
    autumnWorld();
    for (const uid of ["claudia", "zach"]) {
      const text = JSON.stringify(await autumn(uid));
      for (const words of [AUTUMN_ANSWER, AUTUMN_ACCESS, SAM_SAID]) assert.ok(!text.includes(words), `${uid}: ${words}`);
      assert.ok(!/@students\.example\.com/.test(text), `${uid}: a university address`);
    }
  });

  test("an address reaches only an admin and the lead, and only an account's own", async () => {
    await springWorld();
    for (const uid of ["tess", "zach"]) {
      const { view } = await spring(uid);
      assert.equal(personOf(view, "amara").email, "amara@example.com", uid);
      assert.equal(view.admins[0].email, "zach@example.com", uid);
    }
    for (const [uid] of SPRING_READERS.filter(([, , want]) => want !== "ok")) {
      const outcome = await spring(uid);
      assert.ok(!JSON.stringify(outcome).includes("@"), `${uid} is handed no address`);
      const places = await load.hubPlacesOn(world.db, asWho(uid), await repo.loadTermForHub(world.db, TERM), INTAKE);
      assert.deepEqual([places.holders, [...places.seats]], [[], []], `${uid} is handed no holder`);
    }
    assert.deepEqual(model.ADDRESSES_SHOWN_TO, ["admin", "lead"]);
  });

  test("the names follow the rule for the reader, and a gone account is named by its record", async () => {
    await springWorld();
    world.db.seed("users/amara", { ...world.db.read("users/amara"), profile: { ...world.db.read("users/amara").profile, fullName: "Amara Grace Okafor", preferredName: "Mara" } });
    await world.db.collection("users").doc("tariq").delete();
    const { view } = await spring("tess");
    assert.equal(personOf(view, "amara").name, "Amara Grace Okafor (Mara)", "the committee sees the full name, and the name they go by");
    assert.equal(personOf(view, "tariq").name, "Tariq Mensah", "the name the application carries");
    assert.equal(personOf(view, "tariq").email, null);
  });
});

// ---------------------------------------------------------------------------
// 5. The narrow answer the hub reads
// ---------------------------------------------------------------------------

describe("5. who holds a place, and where each sits", () => {
  test("a combined form is answered by exactly the call the hub makes today", async () => {
    autumnWorld();
    const form = await repo.loadTermForHub(world.db, ROUND);
    for (const uid of ["claudia", "zach"]) {
      const places = await load.hubPlacesOn(world.db, sessionOf(uid), form, AGI);
      assert.deepEqual(places.holders, await people.listPlaceHolders(world.db, form, AGI), uid);
      for (const holder of places.holders) assert.deepEqual(Object.keys(holder).sort(), ["name", "uid"]);
      assert.deepEqual(Object.fromEntries(places.seats), {
        amara: { groupId: AUTUMN_B, told: true },
        kofi: { groupId: AUTUMN_B, told: false },
        bea: { groupId: AUTUMN_A, told: true },
        zach: { groupId: AUTUMN_A, told: true },
      });
    }
    for (const uid of ["lloyd", "rahul", "tess", "amara", null]) {
      const places = await load.hubPlacesOn(world.db, asWho(uid), form, AGI);
      assert.deepEqual(places.holders, [], String(uid));
    }
  });

  test("an intake: the holders are the list's, by the name on their record, with their seats", async () => {
    await springWorld();
    const form = await repo.loadTermForHub(world.db, TERM);
    const places = await load.hubPlacesOn(world.db, sessionOf("tess"), form, INTAKE);
    assert.deepEqual(places.holders.map((holder) => holder.uid), ["amara", "bea", "dev", "rahul", "tariq"]);
    assert.deepEqual(places.holders[0], { uid: "amara", name: "Amara Okafor" });
    assert.deepEqual(Object.fromEntries(places.seats), {
      amara: { groupId: SPRING_A, told: true },
      dev: { groupId: SPRING_B, told: false },
      rahul: { groupId: SPRING_A, told: true },
    });
    const { view } = await spring("tess");
    const holding = view.people.filter((person) => { const place = placeOf(view, person.uid); return place && model.placeHolds(place); }).map((person) => person.uid);
    assert.deepEqual(holding.sort(), places.holders.map((holder) => holder.uid).sort(), "the list and the hub agree");
    assert.deepEqual((await load.hubPlacesOn(world.db, sessionOf("lloyd"), form, INTAKE)).holders, [], "a reviewer");
    assert.deepEqual((await load.hubPlacesOn(world.db, sessionOf("nadia"), form, INTAKE)).holders, [], "another course's lead");
  });
});
