/**
 * EVERYBODY ON ONE COURSE IN A TERM (run via `npm test`).
 *
 *   src/lib/applications/intakes/everybody/model.ts   the list, worked out
 *   src/lib/applications/intakes/everybody/load.ts    who may have it, and the reads
 *
 * There is no route or page for it yet, so the gate is held here where every
 * future screen will meet it: `loadEverybodyOnIntake` and `hubPlacesOn`,
 * handed the session a request would arrive with. A view-as session is the
 * member it views as, AND carries a live marker: it is refused by the marker,
 * whoever it views, the lead included.
 *
 * Held, for a term of EITHER kind:
 *
 *  1. WHO: an admin and the course's own lead are given the list; a reviewer
 *     is told it is not theirs; everybody else (signed out, a pending account,
 *     a member, somebody taking the course, a facilitator of one of its
 *     groups, the lead of another course of the term, the lead of the same
 *     course on Autumn's form, committee with no role on it, SU-recognised or
 *     not, and any view-as session) is answered as for a course that is not
 *     there. Never an empty list, and nothing is written.
 *  2. EACH PLACE, made by the product's own writers wherever they run in this
 *     store: the decision (`changeDecision`), the send (`sendDecision`), the
 *     invitation (`inviteToIntake`), the person's reply (`recordIntakeReply`),
 *     and on Autumn's form the second place (`giveSecondPlace`). A place sent
 *     and not answered, "I'm coming", "I can't make it", an invitation not
 *     answered, accepted and turned down, a second place, placed in a group
 *     and told or not, left, taken off, put back after a take-off, finished;
 *     and nobody on hold, told not this time, or kept back for a check. For
 *     Autumn's combined form, the People tab's own seed, unchanged, and the
 *     People tab's own rows agree with the list.
 *  3. ROLES AND STANDING: the lead, reviewers, facilitators by group, the
 *     run's track lead, a session given today; a lead or a reviewer who no
 *     longer meets the bar, or whose account is gone, is listed lapsed and
 *     counted nowhere.
 *  4. WHAT IT NEVER HOLDS: no field outside the list below, no application
 *     answer, no reply's reason, no decider's message, no hold's reason, no
 *     access requirement, no score, no conduct record, and the account's
 *     address only to an admin and the lead.
 *  5. THE NARROW ANSWER the hub reads: for a combined form exactly
 *     `listPlaceHolders`, for an intake the same rule as the list, with each
 *     holder's seat; a refusal, never an empty course, for anybody else.
 *  6. A PLACE NO OFFER GAVE, on an intake: a learner's seat on the run, or
 *     the run's accepted row, of somebody no offer and no invitation was sent
 *     (put on the course by hand, or a course whose people were all put on
 *     it by hand). Listed once, with the place their seat gives them, marked
 *     `placeWithoutOffer`, and `noApplication` as well when no application of
 *     theirs is on file; among the hub's holders while it holds, and so
 *     through `holdsPlaceOnIntake`, for each reader as their own list says; a
 *     facilitator with a learner's seat is both, a facilitator's own seat is
 *     no place; a "No thanks" or an "I can't make it" on file still wins
 *     beside an active seat; every state of a seat beside every kind of
 *     record; a combined form's answers do not move.
 *
 * WHAT IS PLANTED, AND WHY: the seats (allocation, Publish, leaving, a
 * take-off and putting somebody back are course routes with their own suites,
 * and none of them is the reply, the invitation or the send; each seat here is
 * stored as `tests/lib/peopleWorld.mjs`'s `seat` stores one), the registers
 * that name a session given to somebody (the cover route's own suite drives
 * it), one review and the private and conduct records (planted only to prove
 * the list never reads them), and the mark of an application kept back for a
 * check (the applicant's own send writes it for a waiting account, which
 * `tests/intake-kept-back.test.mjs` drives; the decision and the send here are
 * real, and both refuse it). In 6, the seats and the run's rows of the people
 * no application placed, as a course's own routes leave them (nothing on the
 * site writes such a place from an intake yet), and an invitation's result
 * cleared as a reversal clears it.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, COURSE, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { COURSE_TWO, RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { A as AUTUMN_A, AGI, B as AUTUMN_B, C as AUTUMN_C, ROUND, TAIS, peopleSeed, ANSWER as AUTUMN_ANSWER, ACCESS as AUTUMN_ACCESS, SAM_SAID } from "./lib/peopleWorld.mjs";

/** Tue 16 Feb 2027, noon in London: week 2 of Spring. Every read here is handed its own clock; this pins the rest. */
const NOW = new Date("2027-02-16T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const made = makeWorld("__intakeEverybody");
const { world, reset, lib, sessionOf } = made;
const load = await lib("applications", "intakes", "everybody", "load.ts");
const model = await lib("applications", "intakes", "everybody", "model.ts");
const replies = await lib("applications", "intakes", "apply", "replyStore.ts");
const decideLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const inviteLib = await lib("applications", "intakes", "decide", "invite.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const formSecondPlace = await lib("applications", "intake", "secondPlace.ts");
const repo = await lib("applications", "repo.ts");
const people = await lib("applications", "people", "load.ts");
const hub = await lib("applications", "people", "hubLoad.ts");

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const at = (iso) => new Date(iso);
/** The decisions, the sends, the invitations, and the replies (the store's own clock stamps a reply). */
const DECIDED_ON = at("2027-01-28T10:00:00Z");
const SENT_ON = at("2027-01-29T10:00:00Z");
const INVITED_ON = at("2027-02-01T10:00:00Z");
const REPLIED_ON = at("2027-02-02T10:00:00Z");

const SPRING_A = "agi-spring-2027-group-a__grp00011";
const SPRING_B = "agi-spring-2027-group-b__grp00012";

/** Words no list may carry, planted where each kind of thing is kept. */
const NEVER = {
  answer: "An answer only the committee reads about strategy.",
  reason: "Lectures clash with every session this term.",
  message: "A message from the deciders that only the person reads.",
  hold: "Waiting to hear about the person's timetable.",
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
  lena: session("lena", "member", false, "Lena Fischer"),
  milo: session("milo", "member", false, "Milo Grant"),
  pia: session("pia", "member", false, "Pia Moreau"),
  hana: session("hana", "member", false, "Hana Novak"),
  keira: session("keira", "member", false, "Keira Doyle"),
};

/** The fixtures' own people, none of whom was sent anything on this term, for section 6. */
const BY_RUN = {
  callum: session("callum", "member", false, "Callum Price"),
  sam: session("sam", "member", false, "Sam Whitfield"),
  ruth: session("ruth", "member", false, "Ruth Adler"),
  drew: session("drew", "member", false, "Drew Ellis"),
  farah: session("farah", "member", false, "Farah Hussain"),
  chloe: session("chloe", "member", false, "Chloe Nguyen"),
  noor: session("noor", "member", false, "Noor Hassan"),
  amelia: session("amelia", "member", false, "Amelia Hart"),
  gwen: session("gwen", "member", false, "Gwen Price"),
  kai: session("kai", "member", false, "Kai Robertson"),
  maya: session("maya", "member", false, "Maya Siddiqui"),
  wren: session("wren", "member", false, "Wren Holt"),
  tomas: session("tomas", "member", false, "Tomas Rey"),
};
const nameOf = (uid) => (extra[uid] ?? BY_RUN[uid] ?? CAST[uid]).displayName;

/** A person's own application to an intake, sent, before anything is decided about it. */
function sentApp(uid, intakeId, over = {}) {
  return {
    termId: TERM,
    intakeId,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: nameOf(uid),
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

/** Every email an intake can send, tested as its wording stands: what a send and an invitation ask first. */
const KINDS = ["accept", "lets-talk", "another-course", "invitation", "not-this-time", "reversal", "second-place"];
function tested(intakeId) {
  const emailTests = {};
  for (const kind of KINDS) emailTests[kind] = { byUid: "zach", at: DECIDED_ON, wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

/** A learner's seat as allocation and Publish leave one (`peopleWorld.mjs`'s `seat`): placed and told, unless said. */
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

/** A register whose session was given to somebody, as the cover route stores one. */
const givenRegister = (runId, groupId, weekNumber, byUid, until) => ({
  runId,
  groupId,
  weekNumber,
  occurrence: 1,
  records: {},
  held: true,
  cover: { kind: "given", byUid, at: at("2027-02-15T09:00:00Z"), covering: ["sofia"], grantedByUid: "tess", grantedAt: at("2027-02-15T09:00:00Z"), until },
});

const must = (answer, what) => {
  assert.equal(answer?.ok, true, `${what}: ${JSON.stringify(answer)}`);
  return answer;
};
const ACCEPT = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const decide = (uid, change, who = "tess") => decideLib.changeDecision(world.db, sessionOf(who), TERM, INTAKE, uid, change, DECIDED_ON);
const send = (uid, who = "tess", message = "") => sendLib.sendDecision(world.db, sessionOf(who), TERM, INTAKE, uid, { message }, SENT_ON);
const invite = (who, uid, message = "") => inviteLib.inviteToIntake(world.db, sessionOf(who), TERM, INTAKE_TWO, uid, INVITED_ON, { message });
const reply = (uid, intakeId, answer, reason = "") =>
  replies.recordIntakeReply(world.db, { uid, displayName: nameOf(uid) }, TERM, intakeId, answer, reason, REPLIED_ON);

/** Everybody AGI Strategy sends a place to, by the lead's decision and send. */
const ACCEPTED = ["amara", "rahul", "dev", "tariq", "nina", "omar", "ines", "bea", "lena", "milo"];

/**
 * SPRING 2027. AGI Strategy (`INTAKE`) takes applications by its form: Tess
 * leads it, Lloyd reviews it, its run has Group A (Rahul) and Group B
 * (Sofia), and Claudia is given Group B's week 2 until midnight. Alignment
 * Research (`INTAKE_TWO`) is joined by invitation, led by Nadia.
 *
 * On AGI Strategy, every place decided and sent by Tess unless said: Amara
 * and Rahul said they are coming and are in Group A, told; Dev said so and is
 * in Group B, not told; Tariq has not answered; Nina said she can't make it;
 * Omar left the run; Ines was taken off it; Lena was taken off and put back,
 * in Group B; Milo finished; Bea said she is coming and is in no group. Pia
 * already held a place on Alignment Research, so hers here is a second place
 * an admin sent. Kofi was told not this time, Hana is on hold, Keira's
 * application is kept back for a check, and Sana never sent hers.
 *
 * On Alignment Research, invited by Nadia unless said: Pia accepted (her
 * first place); Bea accepted an invitation an admin made her second place;
 * Kofi has not answered; Sana said no thanks.
 */
async function springWorld() {
  const seed = applySeed();
  const term = seed[`admissionRounds/${TERM}`];
  term.programmes[INTAKE_TWO].joinMode = "invitation";
  seed[settingsPath(INTAKE)] = tested(INTAKE);
  seed[settingsPath(INTAKE_TWO)] = tested(INTAKE_TWO);
  seed[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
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

  for (const uid of [...ACCEPTED, "pia", "kofi", "hana"]) seed[appPath(uid, INTAKE)] = sentApp(uid, INTAKE);
  seed[appPath("bea", INTAKE)].email = NEVER.appliedAddress;
  // Kept back for a check, as the applicant's own send stores it for a waiting account (planted: see the head).
  seed[appPath("keira", INTAKE)] = sentApp("keira", INTAKE, { keptBack: { reason: "unconfirmed-email", email: "unconfirmed", at: at("2027-01-20T10:00:00Z") } });
  seed[appPath("sana", INTAKE)] = sentApp("sana", INTAKE, { stage: "started", sentAt: null });

  // Where the committee's thoughts and a person's private answers are kept: the list reads none of them.
  seed[`intakeReviews/${TERM}__${INTAKE}__amara__lloyd`] = { termId: TERM, intakeId: INTAKE, applicantUid: "amara", reviewerUid: "lloyd", notes: NEVER.score, scores: { q: 9 } };
  seed[`admissionApplicationPrivate/${TERM}__amara`] = { roundId: TERM, uid: "amara", accessRequirements: NEVER.access };
  seed["memberConductFlags/amara"] = { uid: "amara", reason: NEVER.conduct, setByUid: "zach", setAt: at("2027-01-01T10:00:00Z") };

  // Claudia is given Group B's week 2, today. Yusuf's week 1 cover ended last week. Tess took week 1 of Group A herself.
  seed[`courseAttendance/${RUN.agiSpring}__${SPRING_B}__w02`] = givenRegister(RUN.agiSpring, SPRING_B, 2, "claudia", at("2027-02-17T00:00:00Z"));
  seed[`courseAttendance/${RUN.agiSpring}__${SPRING_B}__w01`] = givenRegister(RUN.agiSpring, SPRING_B, 1, "yusuf", at("2027-02-10T00:00:00Z"));
  seed[`courseAttendance/${RUN.agiSpring}__${SPRING_A}__w01`] = {
    ...givenRegister(RUN.agiSpring, SPRING_A, 1, "tess", undefined),
    cover: { kind: "self", byUid: "tess", at: at("2027-02-09T18:00:00Z"), covering: ["rahul"] },
  };
  reset(seed, { now: () => REPLIED_ON });

  // Pia's first place: Nadia's invitation to Alignment Research, accepted.
  must(await invite("nadia", "pia"), "Nadia invites Pia");
  assert.equal((await reply("pia", INTAKE_TWO, "accepted")).changed, true);

  // AGI Strategy decides, and sends.
  for (const uid of ACCEPTED) must(await decide(uid, uid === "amara" ? { ...ACCEPT, message: NEVER.message } : ACCEPT), `decide ${uid}`);
  must(await decide("pia", ACCEPT), "decide pia");
  must(await decide("kofi", { ...ACCEPT, outcome: "not-this-time" }), "decide kofi");
  must(await decide("hana", { kind: "hold", reason: NEVER.hold, lookAgainOn: null }), "hold hana");
  for (const uid of [...ACCEPTED, "kofi"]) must(await send(uid), `send ${uid}`);
  // Pia holds a place elsewhere, so this one is a second place: the lead may not send it, an admin does, with a message.
  assert.equal((await send("pia")).status, 403, "a lead's send of a second place is refused");
  const second = must(await send("pia", "zach", "A second place, with our thanks."), "an admin sends Pia's second place");
  assert.equal(second.value.secondPlace, true);
  // Keira's application is kept back: no decision is taken on it, so nothing can be sent.
  assert.equal((await decide("keira", ACCEPT)).ok, false, "a kept-back application takes no decision");

  // Alignment Research's invitations: Bea's is an admin's second place, the others Nadia's.
  must(await invite("zach", "bea", "A second place on Alignment Research."), "Zach invites Bea");
  must(await invite("nadia", "kofi"), "Nadia invites Kofi");
  must(await invite("nadia", "sana"), "Nadia invites Sana");

  // Each answer the person's own reply route writes.
  for (const uid of ["amara", "rahul", "dev", "omar", "ines", "bea", "lena", "milo"]) await reply(uid, INTAKE, "coming");
  await reply("nina", INTAKE, "cannot", NEVER.reason);
  await reply("bea", INTAKE_TWO, "accepted");
  await reply("sana", INTAKE_TWO, "declined");

  // Then the seats, as allocation, Publish, leaving, a take-off and putting somebody back leave them (planted: see the head).
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__amara`, seat(RUN.agiSpring, "amara", SPRING_A));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__rahul`, seat(RUN.agiSpring, "rahul", SPRING_A));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__dev`, seat(RUN.agiSpring, "dev", SPRING_B, { allocatedEmailAt: null }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__omar`, seat(RUN.agiSpring, "omar", SPRING_B, { status: "withdrawn", droppedOutAt: at("2027-02-12T10:00:00Z") }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__ines`, seat(RUN.agiSpring, "ines", null, { status: "removed", droppedOutAt: at("2027-02-15T09:00:00Z"), allocatedEmailAt: null }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__lena`, seat(RUN.agiSpring, "lena", SPRING_B, { droppedOutAt: at("2027-02-08T09:00:00Z"), putBackAt: at("2027-02-09T09:00:00Z") }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__milo`, seat(RUN.agiSpring, "milo", SPRING_A, { status: "completed" }));
  world.db.seed(`courseEnrolments/${RUN.agiSpring}__sofia`, seat(RUN.agiSpring, "sofia", SPRING_B, { role: "facilitator" }));
  world.mail.length = 0;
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
  ["wen", "an account waiting for approval", "none"],
  ["nobody", "a member on nothing", "none"],
  ["amara", "somebody taking the course", "none"],
  ["rahul", "a facilitator of one of its groups, taking it too", "none"],
  ["sofia", "a facilitator of one of its groups", "none"],
  ["lloyd", "its reviewer", "not-yours"],
  ["tess", "its lead", "ok"],
  ["nadia", "the lead of another course of the term", "none"],
  ["claudia", "the lead of the same course on Autumn's form, given a session here today", "none"],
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

  test("a view-as session is refused by its marker, even one viewing the lead", async () => {
    await springWorld();
    const form = await repo.loadTermForHub(world.db, TERM);
    // An admin viewing as Tess arrives with Tess's session and a live marker: the session alone would pass the gate.
    world.viewAs = true;
    try {
      assert.deepEqual(await spring("tess"), { status: "none" }, "viewing as the lead");
      assert.deepEqual(await spring("amara"), { status: "none" }, "viewing as a member");
      assert.deepEqual(await load.hubPlacesOn(world.db, sessionOf("tess"), form, INTAKE), { status: "none" }, "the hub's answer too");
    } finally {
      world.viewAs = false;
    }
    assert.equal((await spring("tess")).status, "ok", "the lead's own session is let in");
    assert.equal((await load.hubPlacesOn(world.db, sessionOf("tess"), form, INTAKE)).status, "ok");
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
    assert.equal(status("lena"), "placed", "put back after a take-off");
    assert.equal(status("milo"), "finished");
    assert.equal(status("pia"), "offered", "a second place sent and not answered");
    assert.equal(personOf(view, "kofi"), null, "told not this time: not on the course");
    assert.equal(personOf(view, "hana"), null, "on hold: not on the course");
    assert.equal(personOf(view, "keira"), null, "kept back for a check: not on the course");
    assert.equal(personOf(view, "sana"), null, "never sent: not on the course");
    assert.deepEqual(placeOf(view, "lena").group, { id: SPRING_B, name: "Group B", told: true });
    assert.deepEqual(placeOf(view, "milo").group, { id: SPRING_A, name: "Group A", told: true });
    assert.ok(personOf(view, "lena").filters.includes("participants") && !personOf(view, "lena").filters.includes("left"));
    assert.ok(personOf(view, "milo").filters.includes("participants"));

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
    assert.deepEqual(placeOf(view, "bea").marks, { secondPlace: true, byInvitation: true, byHand: null });
    assert.deepEqual(placeOf(view, "pia").marks, { secondPlace: false, byInvitation: true, byHand: null }, "Pia's first place");
    assert.equal(placeOf(view, "kofi").marks.byInvitation, false, "an invitation not answered has brought no place yet");
    assert.ok(personOf(view, "kofi").filters.includes("offered"));
    assert.ok(personOf(view, "sana").filters.includes("gave-back") && !personOf(view, "sana").filters.includes("everybody"));
  });

  test("a second place is marked on the place that IS the second, by its own record, and on nothing else", async () => {
    await springWorld();
    const marked = (view) => view.people.filter((person) => placeOf(view, person.uid)?.marks.secondPlace).map((person) => person.uid);
    // AGI Strategy: Pia's accept was sent as a second place (the decision's own mark); Bea's place here is her first.
    for (const who of ["tess", "zach"]) {
      const { view } = await spring(who);
      assert.deepEqual(marked(view), ["pia"], who);
      assert.deepEqual(placeOf(view, "bea").marks, { secondPlace: false, byInvitation: false, byHand: null }, `${who}: Bea's first place`);
    }
    // Alignment Research: Bea's invitation was made a second place (its own mark); Pia's place there is her first.
    for (const who of ["nadia", "zach"]) assert.deepEqual(marked((await spring(who, INTAKE_TWO)).view), ["bea"], who);
  });

  test("a place on a course the person has since left makes no other place a second one", async () => {
    await springWorld();
    // Bea leaves Alignment Research's run. Her application there still says she holds a place, as nothing a leave
    // does changes an intake's application, and her place on AGI Strategy was her first all along.
    world.db.seed(`courseEnrolments/${RUN_TWO}__bea`, { ...seat(RUN_TWO, "bea", null), courseId: "alignment-research__c0urse04", status: "withdrawn", droppedOutAt: at("2027-02-14T10:00:00Z") });
    const there = (await spring("nadia", INTAKE_TWO)).view;
    assert.equal(placeOf(there, "bea").status, "left");
    assert.equal(placeOf(there, "bea").marks.secondPlace, false, "a place that no longer holds is no second place");
    const here = (await spring("tess")).view;
    assert.equal(placeOf(here, "bea").marks.secondPlace, false);
  });

  test("the intake's decisions are read only for a decider of THIS intake", async () => {
    await springWorld();
    const read = await lib("applications", "intakes", "decide", "read.ts");
    assert.deepEqual([...(await read.readSecondPlacesSent(world.db, sessionOf("tess"), TERM, INTAKE))], ["pia"]);
    assert.deepEqual([...(await read.readSecondPlacesSent(world.db, sessionOf("zach"), TERM, INTAKE))], ["pia"]);
    for (const uid of ["nadia", "lloyd", "amara", "yusuf"]) {
      assert.deepEqual([...(await read.readSecondPlacesSent(world.db, sessionOf(uid), TERM, INTAKE))], [], uid);
    }
    assert.deepEqual([...(await read.readSecondPlacesSent(world.db, sessionOf("nadia"), TERM, INTAKE_TWO))], [], "Alignment Research sent no accept");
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
    for (const view of [lead, admin]) for (const person of view.people) assert.equal(placeOf(view, person.uid)?.marks.secondPlace ?? false, false, person.uid);

    assert.deepEqual(placeOf(lead, "amara").group, { id: AUTUMN_B, name: "Group B", told: true });
    assert.deepEqual(placeOf(lead, "kofi").group, { id: AUTUMN_B, name: "Group B", told: false });
    assert.deepEqual(placeOf(lead, "kofi").marks, { secondPlace: false, byInvitation: true, byHand: null });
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

  test("an admin's exception marks the second programme's place, and only that one", async () => {
    autumnWorld();
    // Wen holds Technical AI Safety, her first choice. An admin gives her a second place on AGI Strategy, by the
    // second place's own writer (it emails her the admin's message; the mail door records it and sends nothing).
    const given = await formSecondPlace.giveSecondPlace(world.db, sessionOf("zach"), ROUND, "wen", {
      programmeId: AGI,
      reason: "Room in the Tuesday group.",
      message: "We'd like to offer you a second place.",
    });
    assert.equal(given.ok, true, JSON.stringify(given));
    const agi = (await autumn("zach")).view;
    assert.equal(placeOf(agi, "wen").status, "offered");
    assert.deepEqual(placeOf(agi, "wen").marks, { secondPlace: true, byInvitation: false, byHand: null });
    assert.equal(placeOf((await autumn("claudia")).view, "wen").marks.secondPlace, true, "the programme's lead reads the mark too");
    const tais = (await everybody("zach", ROUND, TAIS, AUTUMN_NOW)).view;
    assert.ok(model.placeHolds(placeOf(tais, "wen")), "her first place");
    assert.equal(placeOf(tais, "wen").marks.secondPlace, false, "her first place carries no mark");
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
    // Everybody counts the site admin (Zach, named on nothing here), as the People list's own total does.
    assert.deepEqual(view.counts, {
      everybody: 15,
      participants: 6,
      facilitators: 2,
      reviewers: 1,
      leads: 1,
      admins: 1,
      offered: 2,
      coming: 6,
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
    assert.deepEqual(personOf(view, "tess").filters, [], "listed, marked lapsed, and counted nowhere");
    assert.deepEqual(personOf(view, "lloyd").filters, []);
    assert.equal(view.counts.everybody, 13, "the two whose only tie is a lapsed role are not in Everybody");
  });

  test("a lead and a reviewer whose accounts are gone are listed lapsed, and counted nowhere", async () => {
    await springWorld();
    await world.db.collection("users").doc("tess").delete();
    await world.db.collection("users").doc("lloyd").delete();
    const { view } = await spring("zach");
    assert.deepEqual(roleOf(view, "tess", "lead"), { kind: "lead", from: "term", standing: "lapsed" });
    assert.deepEqual(roleOf(view, "lloyd", "reviewer"), { kind: "reviewer", from: "term", standing: "lapsed" });
    for (const uid of ["tess", "lloyd"]) {
      assert.equal(personOf(view, uid).name, "NAISI member", `${uid}: an account that is gone has no name to show`);
      assert.equal(personOf(view, uid).email, null);
      assert.deepEqual(personOf(view, uid).filters, []);
    }
    assert.deepEqual([view.counts.leads, view.counts.reviewers, view.counts.everybody], [0, 0, 13]);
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
  place: ["applicationKeptBack", "endedOn", "group", "marks", "noApplication", "offeredOn", "placeWithoutOffer", "replyBy", "saidYesOn", "status"],
  day: ["key", "words"],
  groupRef: ["id", "name"],
  placeGroup: ["id", "name", "told"],
  // A place given by hand carries who gave it and the day (`byHand`); every other place carries null.
  marks: ["byHand", "byInvitation", "secondPlace"],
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
      const answer = await load.hubPlacesOn(world.db, asWho(uid), await repo.loadTermForHub(world.db, TERM), INTAKE);
      assert.deepEqual(answer, { status: outcome.status }, `${uid} is refused by the hub's answer as by the list`);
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
      const answer = await load.hubPlacesOn(world.db, sessionOf(uid), form, AGI);
      assert.equal(answer.status, "ok", uid);
      const { places } = answer;
      assert.deepEqual(places.holders, await people.listPlaceHolders(world.db, form, AGI), uid);
      for (const holder of places.holders) assert.deepEqual(Object.keys(holder).sort(), ["name", "uid"]);
      assert.deepEqual(Object.fromEntries(places.seats), {
        amara: { groupId: AUTUMN_B, told: true },
        kofi: { groupId: AUTUMN_B, told: false },
        bea: { groupId: AUTUMN_A, told: true },
        zach: { groupId: AUTUMN_A, told: true },
      });
    }
    for (const [uid, want] of [["lloyd", "not-yours"], ["rahul", "none"], ["tess", "none"], ["amara", "none"], [null, "none"]]) {
      assert.deepEqual(await load.hubPlacesOn(world.db, asWho(uid), form, AGI), { status: want }, String(uid));
    }
  });

  test("an intake: the holders are the list's, by the name on their record, with their seats", async () => {
    await springWorld();
    const form = await repo.loadTermForHub(world.db, TERM);
    const answer = await load.hubPlacesOn(world.db, sessionOf("tess"), form, INTAKE);
    assert.equal(answer.status, "ok");
    const { places } = answer;
    assert.deepEqual(places.holders.map((holder) => holder.uid), ["amara", "bea", "dev", "lena", "milo", "pia", "rahul", "tariq"]);
    assert.deepEqual(places.holders[0], { uid: "amara", name: "Amara Okafor" });
    assert.deepEqual(Object.fromEntries(places.seats), {
      amara: { groupId: SPRING_A, told: true },
      dev: { groupId: SPRING_B, told: false },
      lena: { groupId: SPRING_B, told: true },
      milo: { groupId: SPRING_A, told: true },
      rahul: { groupId: SPRING_A, told: true },
    });
    const { view } = await spring("tess");
    const holding = view.people.filter((person) => { const place = placeOf(view, person.uid); return place && model.placeHolds(place); }).map((person) => person.uid);
    assert.deepEqual(holding.sort(), places.holders.map((holder) => holder.uid).sort(), "the list and the hub agree");
    assert.deepEqual(await load.hubPlacesOn(world.db, sessionOf("lloyd"), form, INTAKE), { status: "not-yours" }, "a reviewer");
    assert.deepEqual(await load.hubPlacesOn(world.db, sessionOf("nadia"), form, INTAKE), { status: "none" }, "another course's lead");
  });
});

// ---------------------------------------------------------------------------
// 6. A place no offer gave
// ---------------------------------------------------------------------------

/** Alignment Research's one group, on its run. */
const TEAM = "alignment-spring-2027-team__grp00021";
/** AGI Strategy's group that no longer meets (`springWorld`). */
const ARCHIVED = "agi-spring-2027-old__grp00013";
const PUT_ON = at("2027-02-05T10:00:00Z");

/** The facts on a place, in each of the ways they come. */
const NOTHING_ON_FILE = { placeWithoutOffer: true, noApplication: true, applicationKeptBack: false };
const APPLIED_NO_OFFER = { placeWithoutOffer: true, noApplication: false, applicationKeptBack: false };
const KEPT_BACK_NO_OFFER = { placeWithoutOffer: true, noApplication: false, applicationKeptBack: true };
const OFFERED = { placeWithoutOffer: false, noApplication: false, applicationKeptBack: false };
/** An invitation's record is no application, whatever became of the invitation. */
const INVITED = { placeWithoutOffer: false, noApplication: true, applicationKeptBack: false };

/** A run's row for somebody, as a course's own list keeps one: accepted, and made by hand (from no form), unless said. */
const runRow = (runId, courseId, uid, over = {}) => ({
  runId,
  courseId,
  uid,
  displayName: nameOf(uid),
  status: "accepted",
  fromForm: null,
  createdAt: PUT_ON,
  updatedAt: PUT_ON,
  ...over,
});
const plantRow = (runId, courseId, uid, over) => world.db.seed(`courseApplications/${runId}__${uid}`, runRow(runId, courseId, uid, over));
const plantSeat = (runId, uid, groupId, over = {}) =>
  world.db.seed(`courseEnrolments/${runId}__${uid}`, seat(runId, uid, groupId, runId === RUN_TWO ? { courseId: COURSE_TWO, ...over } : over));
const plantTeam = () => world.db.seed(`courseGroups/${TEAM}`, groupDoc({ runId: RUN_TWO, courseId: COURSE_TWO, name: "Team", facilitatorUids: [] }));
const addFacilitator = (groupId, uid) => {
  const group = world.db.read(`courseGroups/${groupId}`);
  world.db.seed(`courseGroups/${groupId}`, { ...group, facilitatorUids: [...group.facilitatorUids, uid] });
};
/** What a send writes on an application, planted where the send is not the point: the list never reads these outcomes. */
const resultOf = (outcome, over = {}) => ({ outcome, sentAt: SENT_ON, message: "", bookingLink: null, suggestedIntake: null, ...over });

/** The lead of each intake: who reads its list beside an admin. */
const LEAD_OF = { [INTAKE]: "tess", [INTAKE_TWO]: "nadia" };

/**
 * SPRING 2027 as above, and on AGI Strategy's run the people no offer placed,
 * none with anything on file, each as a course's own routes leave one: Callum
 * has a seat in Group A, told, and an accepted row made by hand; Sam a seat in
 * Group B alone, not told yet; Ruth an accepted row alone, as the intake's own
 * hand-over writes one; Drew facilitates Group B and has a learner's seat in
 * it; Farah a seat in no group yet; Chloe a seat marked completed; Noor left
 * the run (the seat withdrawn, the row closed); Amelia was taken off it (the
 * seat removed with its group cleared, the row closed).
 */
async function byRunWorld() {
  await springWorld();
  for (const who of Object.values(BY_RUN)) world.db.seed(`users/${who.uid}`, userDoc(who));
  addFacilitator(SPRING_B, "drew");
  const agi = RUN.agiSpring;
  plantSeat(agi, "callum", SPRING_A);
  plantRow(agi, COURSE.agi, "callum");
  plantSeat(agi, "sam", SPRING_B, { allocatedEmailAt: null });
  plantRow(agi, COURSE.agi, "ruth", { fromForm: { roundId: TERM, programmeId: INTAKE } });
  plantSeat(agi, "drew", SPRING_B);
  plantSeat(agi, "farah", null, { allocatedEmailAt: null });
  plantSeat(agi, "chloe", SPRING_A, { status: "completed" });
  plantSeat(agi, "noor", SPRING_B, { status: "withdrawn", droppedOutAt: at("2027-02-11T10:00:00Z") });
  plantRow(agi, COURSE.agi, "noor", { status: "withdrawn" });
  plantSeat(agi, "amelia", null, { status: "removed", droppedOutAt: at("2027-02-14T10:00:00Z"), allocatedEmailAt: null });
  plantRow(agi, COURSE.agi, "amelia", { status: "withdrawn" });
}

/**
 * SPRING 2027 with Alignment Research (`INTAKE_TWO`) an incubator joined by
 * invitation, whose people were all put on it by hand: its run running, one
 * group (Team) facilitated by Wren, led by Nadia, and Gwen, Kai and Maya each
 * with a seat in Team and an accepted row, and no application or invitation
 * of anybody's on file.
 */
function secondIntakeByRun() {
  const seed = applySeed();
  const term = seed[`admissionRounds/${TERM}`];
  term.programmes[INTAKE_TWO].joinMode = "invitation";
  term.programmes[INTAKE_TWO].kind = "incubator";
  seed[settingsPath(INTAKE)] = tested(INTAKE);
  seed[settingsPath(INTAKE_TWO)] = tested(INTAKE_TWO);
  seed[`courseRuns/${RUN_TWO}`] = { ...seed[`courseRuns/${RUN_TWO}`], status: "running" };
  for (const who of [...Object.values(extra), ...Object.values(BY_RUN)]) seed[`users/${who.uid}`] = userDoc(who);
  seed[`courseGroups/${TEAM}`] = groupDoc({ runId: RUN_TWO, courseId: COURSE_TWO, name: "Team", facilitatorUids: ["wren"] });
  for (const uid of ["gwen", "kai", "maya"]) {
    seed[`courseEnrolments/${RUN_TWO}__${uid}`] = seat(RUN_TWO, uid, TEAM, { courseId: COURSE_TWO });
    seed[`courseApplications/${RUN_TWO}__${uid}`] = runRow(RUN_TWO, COURSE_TWO, uid);
  }
  reset(seed, { now: () => REPLIED_ON });
}

/** One person in a reader's list, as the cases below read it; null when they are not in it. */
function listed(view, uid) {
  const person = personOf(view, uid);
  if (!person) return null;
  const place = placeOf(view, uid);
  return {
    roles: person.roles.map((role) => role.kind),
    status: place?.status ?? null,
    group: place?.group ? [place.group.name, place.group.told] : null,
    placeWithoutOffer: place?.placeWithoutOffer ?? null,
    noApplication: place?.noApplication ?? null,
    applicationKeptBack: place?.applicationKeptBack ?? null,
    filters: person.filters,
  };
}

/** What the hub answers one reader about one person, and the People pages' own check. */
async function hubSays(who, intakeId, uid) {
  const form = await repo.loadTermForHub(world.db, TERM);
  const answer = await load.hubPlacesOn(world.db, sessionOf(who), form, intakeId);
  assert.equal(answer.status, "ok", who);
  return {
    holder: answer.places.holders.find((holder) => holder.uid === uid)?.name ?? null,
    seat: answer.places.seats.get(uid) ?? null,
    holds: await hub.holdsPlaceOnIntake(world.db, sessionOf(who), form, intakeId, uid),
  };
}

/** Nobody is in a list twice, nor among the hub's holders twice. */
function once(view, holders = []) {
  const uids = view.people.map((person) => person.uid);
  assert.deepEqual(uids, [...new Set(uids)], "somebody is listed twice");
  const held = holders.map((holder) => holder.uid);
  assert.deepEqual(held, [...new Set(held)], "somebody is among the holders twice");
}

/** Each reader's answer about anybody's place is their own list's: a participant holding a place, and nobody else. */
async function answersAsListed(who, intakeId, uids) {
  const { view } = await spring(who, intakeId);
  const form = await repo.loadTermForHub(world.db, TERM);
  for (const uid of uids) {
    const place = placeOf(view, uid);
    assert.equal(await hub.holdsPlaceOnIntake(world.db, sessionOf(who), form, intakeId, uid), place !== null && model.placeHolds(place), `${who} about ${uid}`);
  }
}

const TAKING = ["everybody", "participants", "coming"];
const NO_DAYS = [null, null, null, null];
const NOWHERE = { holder: null, seat: null, holds: false };

/**
 * EVERY OTHER STATE A SEAT OR A ROW MEETS, each from Spring as above with one
 * thing planted, read by an admin and by the intake's lead. `want` null: not
 * on the intake's list. `holds`: the hub's answer and `holdsPlaceOnIntake`.
 */
const STATES = [
  {
    what: "a learner's seat in a group that no longer meets, nothing on file: holding, in no group",
    intake: INTAKE,
    uid: "gwen",
    plant: () => plantSeat(RUN.agiSpring, "gwen", ARCHIVED),
    want: { roles: ["participant"], status: "coming", group: null, ...NOTHING_ON_FILE, holds: true },
  },
  {
    what: "a facilitator's seat and an accepted row, nothing on file, facilitating Group A: both roles, the row's place",
    intake: INTAKE,
    uid: "kai",
    plant: () => {
      addFacilitator(SPRING_A, "kai");
      plantSeat(RUN.agiSpring, "kai", SPRING_A, { role: "facilitator" });
      plantRow(RUN.agiSpring, COURSE.agi, "kai");
    },
    want: { roles: ["facilitator", "participant"], status: "coming", group: null, ...NOTHING_ON_FILE, holds: true },
  },
  {
    what: "a seat and a row on the other course's run: nobody on this course",
    intake: INTAKE,
    uid: "maya",
    plant: () => {
      plantSeat(RUN_TWO, "maya", null);
      plantRow(RUN_TWO, COURSE_TWO, "maya");
    },
    want: null,
  },
  {
    what: "the same, on the course whose run it is",
    intake: INTAKE_TWO,
    uid: "maya",
    plant: () => {
      plantSeat(RUN_TWO, "maya", null);
      plantRow(RUN_TWO, COURSE_TWO, "maya");
    },
    want: { roles: ["participant"], status: "coming", group: null, ...NOTHING_ON_FILE, holds: true },
  },
  {
    what: "an application started and never sent, with a seat",
    intake: INTAKE,
    uid: "sana",
    plant: () => plantSeat(RUN.agiSpring, "sana", SPRING_A),
    want: { roles: ["participant"], status: "placed", group: ["Group A", true], ...APPLIED_NO_OFFER, holds: true },
  },
  {
    what: "an application sent and not decided, with a seat",
    intake: INTAKE,
    uid: "tomas",
    plant: () => {
      world.db.seed(appPath("tomas", INTAKE), sentApp("tomas", INTAKE));
      plantSeat(RUN.agiSpring, "tomas", SPRING_B);
    },
    want: { roles: ["participant"], status: "placed", group: ["Group B", true], ...APPLIED_NO_OFFER, holds: true },
  },
  {
    what: "an application kept back for a check, with a seat",
    intake: INTAKE,
    uid: "keira",
    plant: () => plantSeat(RUN.agiSpring, "keira", SPRING_A),
    want: { roles: ["participant"], status: "placed", group: ["Group A", true], ...KEPT_BACK_NO_OFFER, holds: true },
  },
  {
    what: "an application on hold, with a seat not told yet",
    intake: INTAKE,
    uid: "hana",
    plant: () => plantSeat(RUN.agiSpring, "hana", SPRING_B, { allocatedEmailAt: null }),
    want: { roles: ["participant"], status: "placed", group: ["Group B", false], ...APPLIED_NO_OFFER, holds: true },
  },
  {
    what: "an interview sent, with a seat",
    intake: INTAKE,
    uid: "chloe",
    plant: () => {
      world.db.seed(appPath("chloe", INTAKE), sentApp("chloe", INTAKE, { result: resultOf("interview", { bookingLink: "https://example.com/book" }) }));
      plantSeat(RUN.agiSpring, "chloe", SPRING_A);
    },
    want: { roles: ["participant"], status: "placed", group: ["Group A", true], ...APPLIED_NO_OFFER, holds: true },
  },
  {
    what: "another course suggested, with an accepted row alone",
    intake: INTAKE,
    uid: "farah",
    plant: () => {
      world.db.seed(appPath("farah", INTAKE), sentApp("farah", INTAKE, { result: resultOf("suggest", { suggestedIntake: { termId: TERM, intakeId: INTAKE_TWO } }) }));
      plantRow(RUN.agiSpring, COURSE.agi, "farah");
    },
    want: { roles: ["participant"], status: "coming", group: null, ...APPLIED_NO_OFFER, holds: true },
  },
  {
    what: "a place sent and not answered, with an active seat in a group: placed, from the offer",
    intake: INTAKE,
    uid: "tariq",
    plant: () => plantSeat(RUN.agiSpring, "tariq", SPRING_B),
    want: { roles: ["participant"], status: "placed", group: ["Group B", true], ...OFFERED, holds: true },
  },
  {
    what: "\"I can't make it\", with a completed seat: the seat wins, finished",
    intake: INTAKE,
    uid: "nina",
    plant: () => plantSeat(RUN.agiSpring, "nina", SPRING_A, { status: "completed" }),
    want: { roles: ["participant"], status: "finished", group: ["Group A", true], ...OFFERED, holds: true },
  },
  {
    what: "\"I can't make it\", with a withdrawn seat: the seat wins, left",
    intake: INTAKE,
    uid: "nina",
    plant: () => plantSeat(RUN.agiSpring, "nina", SPRING_A, { status: "withdrawn", droppedOutAt: at("2027-02-10T10:00:00Z") }),
    want: { roles: ["participant"], status: "left", group: ["Group A", true], ...OFFERED, holds: false },
  },
  {
    what: "an invitation not answered, with a seat in a group: still invited, the seat's group shown",
    intake: INTAKE_TWO,
    uid: "kofi",
    plant: () => {
      plantTeam();
      plantSeat(RUN_TWO, "kofi", TEAM);
    },
    want: { roles: ["participant"], status: "invited", group: ["Team", true], ...INVITED, holds: false },
  },
  {
    what: "an invitation declined, with a completed seat: the seat wins, finished",
    intake: INTAKE_TWO,
    uid: "sana",
    plant: () => {
      plantTeam();
      plantSeat(RUN_TWO, "sana", TEAM, { status: "completed" });
    },
    want: { roles: ["participant"], status: "finished", group: ["Team", true], ...INVITED, holds: true },
  },
];

describe("6. a place no offer gave, on an intake", () => {
  test("a seat and the run's row, a seat alone, the row alone: listed and holding, both facts set, for an admin and the lead", async () => {
    await byRunWorld();
    const want = {
      callum: { roles: ["participant"], status: "placed", group: ["Group A", true], ...NOTHING_ON_FILE, filters: TAKING },
      sam: { roles: ["participant"], status: "placed", group: ["Group B", false], ...NOTHING_ON_FILE, filters: TAKING },
      ruth: { roles: ["participant"], status: "coming", group: null, ...NOTHING_ON_FILE, filters: TAKING },
    };
    const seats = { callum: { groupId: SPRING_A, told: true }, sam: { groupId: SPRING_B, told: false }, ruth: null };
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      once(view);
      for (const [uid, expected] of Object.entries(want)) {
        assert.deepEqual(listed(view, uid), expected, `${who}: ${uid}`);
        // Nothing was offered or answered on any record, so no day is known, and the place is no second place.
        const place = placeOf(view, uid);
        assert.deepEqual([place.offeredOn, place.replyBy, place.saidYesOn, place.endedOn], NO_DAYS, `${who}: ${uid}`);
        assert.deepEqual(place.marks, { secondPlace: false, byInvitation: false, byHand: null }, `${who}: ${uid}`);
        assert.deepEqual(await hubSays(who, INTAKE, uid), { holder: BY_RUN[uid].displayName, seat: seats[uid], holds: true }, `${who}: ${uid} on the hub`);
      }
      // Everybody an offer placed carries neither fact.
      for (const uid of ["amara", "bea", "tariq", "nina", "omar", "ines", "pia"]) {
        const place = placeOf(view, uid);
        assert.deepEqual([place.placeWithoutOffer, place.noApplication, place.applicationKeptBack], [false, false, false], `${who}: ${uid}`);
      }
    }
  });

  test("both facts: nothing on file with a seat, nothing on file with a row alone, on hold with a seat, an ordinary offer, and an invitation", async () => {
    await byRunWorld();
    // Hana's application is on hold (sent, decided nothing, sent nothing): a seat in Group A as well.
    plantSeat(RUN.agiSpring, "hana", SPRING_A);
    const facts = (view, uid) => {
      const place = placeOf(view, uid);
      return { placeWithoutOffer: place.placeWithoutOffer, noApplication: place.noApplication, applicationKeptBack: place.applicationKeptBack };
    };
    // Joined by invitation, answered or not: no application on file, and no place without an offer.
    for (const who of ["zach", "nadia"]) {
      const { view } = await spring(who, INTAKE_TWO);
      for (const uid of ["pia", "bea", "kofi", "sana"]) assert.deepEqual(facts(view, uid), INVITED, `${who}: ${uid}, by invitation`);
    }
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      assert.deepEqual(facts(view, "callum"), NOTHING_ON_FILE, `${who}: a seat, nothing on file`);
      assert.deepEqual(facts(view, "ruth"), NOTHING_ON_FILE, `${who}: a row alone, nothing on file`);
      assert.deepEqual(facts(view, "hana"), APPLIED_NO_OFFER, `${who}: on hold, with a seat`);
      assert.deepEqual(facts(view, "amara"), OFFERED, `${who}: an ordinary offer`);
      // On hold with a seat is on the course, with no state of its own: placed in the seat's group, holding.
      assert.deepEqual(listed(view, "hana"), { roles: ["participant"], status: "placed", group: ["Group A", true], ...APPLIED_NO_OFFER, filters: TAKING }, who);
      assert.deepEqual(await hubSays(who, INTAKE, "hana"), { holder: "Hana Novak", seat: { groupId: SPRING_A, told: true }, holds: true }, who);
    }
  });

  test("a facilitator with a learner's seat in their own group is a facilitator and a participant, once", async () => {
    await byRunWorld();
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      once(view);
      assert.deepEqual(
        listed(view, "drew"),
        { roles: ["facilitator", "participant"], status: "placed", group: ["Group B", true], ...NOTHING_ON_FILE, filters: ["everybody", "participants", "facilitators", "coming"] },
        who,
      );
      assert.deepEqual(roleOf(view, "drew", "facilitator").groups, [{ id: SPRING_B, name: "Group B" }], who);
      assert.deepEqual(await hubSays(who, INTAKE, "drew"), { holder: "Drew Ellis", seat: { groupId: SPRING_B, told: true }, holds: true }, who);
    }
  });

  test("a facilitator's own seat, with no application and no row, makes nobody a participant", async () => {
    await byRunWorld();
    // Wren's seat on the run is a facilitator's, in Group A, active and told: read as a learner's, it would be a place there.
    plantSeat(RUN.agiSpring, "wren", SPRING_A, { role: "facilitator" });
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      assert.equal(personOf(view, "wren"), null, `${who}: facilitating no group that meets, Wren is not on the course`);
      assert.equal(roleOf(view, "sofia", "participant"), null, `${who}: nor is Sofia's own seat a place`);
      assert.deepEqual(await hubSays(who, INTAKE, "wren"), NOWHERE, who);
    }
  });

  test("every state a seat gives: in no group yet and finished hold a place; left and taken off are listed with their day and hold none", async () => {
    await byRunWorld();
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      assert.deepEqual(listed(view, "farah"), { roles: ["participant"], status: "coming", group: null, ...NOTHING_ON_FILE, filters: TAKING }, who);
      assert.deepEqual(listed(view, "chloe"), { roles: ["participant"], status: "finished", group: ["Group A", true], ...NOTHING_ON_FILE, filters: TAKING }, who);
      assert.deepEqual(listed(view, "noor"), { roles: ["participant"], status: "left", group: ["Group B", true], ...NOTHING_ON_FILE, filters: ["everybody", "left"] }, who);
      assert.deepEqual(placeOf(view, "noor").endedOn, { key: "2027-02-11", words: "Thu 11 Feb" }, who);
      assert.deepEqual(listed(view, "amelia"), { roles: ["participant"], status: "taken-off", group: null, ...NOTHING_ON_FILE, filters: ["everybody", "left"] }, who);
      assert.deepEqual(placeOf(view, "amelia").endedOn, { key: "2027-02-14", words: "Sun 14 Feb" }, who);
      assert.deepEqual(await hubSays(who, INTAKE, "farah"), { holder: "Farah Hussain", seat: { groupId: null, told: false }, holds: true }, who);
      assert.deepEqual(await hubSays(who, INTAKE, "chloe"), { holder: "Chloe Nguyen", seat: { groupId: SPRING_A, told: true }, holds: true }, who);
      for (const uid of ["noor", "amelia"]) assert.deepEqual(await hubSays(who, INTAKE, uid), NOWHERE, `${who}: ${uid} holds no place`);
    }
  });

  for (const state of STATES) {
    test(`a state: ${state.what}`, async () => {
      await springWorld();
      for (const who of Object.values(BY_RUN)) world.db.seed(`users/${who.uid}`, userDoc(who));
      state.plant();
      for (const who of ["zach", LEAD_OF[state.intake]]) {
        const { view } = await spring(who, state.intake);
        once(view);
        const person = listed(view, state.uid);
        if (state.want === null) {
          assert.equal(person, null, who);
          assert.deepEqual(await hubSays(who, state.intake, state.uid), NOWHERE, who);
          continue;
        }
        const { holds, ...want } = state.want;
        const { filters: _filters, ...got } = person ?? {};
        assert.deepEqual(got, want, who);
        const said = await hubSays(who, state.intake, state.uid);
        assert.equal(said.holds, holds, `${who}: holdsPlaceOnIntake`);
        assert.equal(said.holder !== null, holds, `${who}: among the hub's holders`);
      }
    });
  }

  test("the counts and the hub's holders: each person once, under the status their seat gives them", async () => {
    await byRunWorld();
    const form = await repo.loadTermForHub(world.db, TERM);
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      const answer = await load.hubPlacesOn(world.db, sessionOf(who), form, INTAKE);
      once(view, answer.places.holders);
      // Section 3's world and eight more: six taking the course (Drew a facilitator as well), and two who left.
      assert.deepEqual(
        view.counts,
        { everybody: 23, participants: 12, facilitators: 3, reviewers: 1, leads: 1, admins: 1, offered: 2, coming: 12, left: 4, "gave-back": 1 },
        who,
      );
      assert.deepEqual(
        answer.places.holders.map((holder) => holder.uid),
        ["amara", "bea", "callum", "chloe", "dev", "drew", "farah", "lena", "milo", "pia", "rahul", "ruth", "sam", "tariq"],
        who,
      );
      assert.deepEqual(Object.fromEntries(answer.places.seats), {
        amara: { groupId: SPRING_A, told: true },
        callum: { groupId: SPRING_A, told: true },
        chloe: { groupId: SPRING_A, told: true },
        dev: { groupId: SPRING_B, told: false },
        drew: { groupId: SPRING_B, told: true },
        farah: { groupId: null, told: false },
        lena: { groupId: SPRING_B, told: true },
        milo: { groupId: SPRING_A, told: true },
        rahul: { groupId: SPRING_A, told: true },
        sam: { groupId: SPRING_B, told: false },
      }, who);
      const holding = view.people.filter((person) => { const place = placeOf(view, person.uid); return place && model.placeHolds(place); }).map((person) => person.uid);
      assert.deepEqual(holding.sort(), answer.places.holders.map((holder) => holder.uid).sort(), `${who}: the list and the hub agree`);
    }
  });

  test("a second intake whose people the run alone places, with no record at all: its list, its counts and its holders", async () => {
    secondIntakeByRun();
    const form = await repo.loadTermForHub(world.db, TERM);
    for (const who of ["zach", "nadia"]) {
      const { view } = await spring(who, INTAKE_TWO);
      once(view);
      assert.deepEqual(
        view.people.map((person) => [person.uid, person.roles.map((role) => role.kind)]),
        [["nadia", ["lead"]], ["wren", ["facilitator"]], ["gwen", ["participant"]], ["kai", ["participant"]], ["maya", ["participant"]]],
        who,
      );
      for (const uid of ["gwen", "kai", "maya"]) {
        assert.deepEqual(listed(view, uid), { roles: ["participant"], status: "placed", group: ["Team", true], ...NOTHING_ON_FILE, filters: TAKING }, `${who}: ${uid}`);
      }
      // Everybody: Nadia, Wren, the three taking it, and the site admin.
      assert.deepEqual(view.counts, { everybody: 6, participants: 3, facilitators: 1, reviewers: 0, leads: 1, admins: 1, offered: 0, coming: 3, left: 0, "gave-back": 0 }, who);
      const answer = await load.hubPlacesOn(world.db, sessionOf(who), form, INTAKE_TWO);
      once(view, answer.places.holders);
      assert.deepEqual(answer.places.holders, [{ uid: "gwen", name: "Gwen Price" }, { uid: "kai", name: "Kai Robertson" }, { uid: "maya", name: "Maya Siddiqui" }], who);
      assert.deepEqual(Object.fromEntries(answer.places.seats), { gwen: { groupId: TEAM, told: true }, kai: { groupId: TEAM, told: true }, maya: { groupId: TEAM, told: true } }, who);
      for (const uid of ["gwen", "kai", "maya"]) assert.equal(await hub.holdsPlaceOnIntake(world.db, sessionOf(who), form, INTAKE_TWO, uid), true, `${who}: ${uid}`);
      assert.equal(await hub.holdsPlaceOnIntake(world.db, sessionOf(who), form, INTAKE_TWO, "wren"), false, `${who}: the facilitator holds no place`);
    }
  });

  test("which wins beside an active seat: a \"No thanks\" or an \"I can't make it\" on file; never a withdrawn invitation or a place not given", async () => {
    await springWorld();
    plantTeam();
    // Sana said "No thanks" to Alignment Research's invitation; its run then has an active seat in Team and an accepted row for Sana.
    plantSeat(RUN_TWO, "sana", TEAM);
    plantRow(RUN_TWO, COURSE_TWO, "sana");
    // Nina said "I can't make it" to AGI Strategy's place, which closed the run's row; an active seat in Group A came after.
    assert.equal(world.db.read(`courseApplications/${RUN.agiSpring}__nina`)?.status, "withdrawn", "the answer closed Nina's row");
    plantSeat(RUN.agiSpring, "nina", SPRING_A);
    // Kofi's invitation to Alignment Research was withdrawn (its result cleared, as a reversal clears it); the run seats Kofi in Team.
    world.db.seed(appPath("kofi", INTAKE_TWO), { ...world.db.read(appPath("kofi", INTAKE_TWO)), result: null });
    plantSeat(RUN_TWO, "kofi", TEAM);
    // Kofi was told not this time on AGI Strategy; its run seats Kofi in Group B all the same.
    plantSeat(RUN.agiSpring, "kofi", SPRING_B);

    // Beside an ACTIVE seat the person's own answer wins: it is their word, on the record their own page is drawn
    // from, and every place follows one rule (a seat is laid over what was sent, never put in its place). The seat's
    // group stays on the place, so staff can see the two disagree. Listed once, under gave-back alone, holding
    // nothing. (Beside a completed, withdrawn or removed seat the seat wins: the states above.)
    for (const who of ["zach", "nadia"]) {
      const { view } = await spring(who, INTAKE_TWO);
      once(view);
      assert.deepEqual(listed(view, "sana"), { roles: ["participant"], status: "declined", group: ["Team", true], ...INVITED, filters: ["gave-back"] }, who);
      assert.deepEqual(await hubSays(who, INTAKE_TWO, "sana"), NOWHERE, who);
    }
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      once(view);
      assert.deepEqual(listed(view, "nina"), { roles: ["participant"], status: "gave-back", group: ["Group A", true], ...OFFERED, filters: ["gave-back"] }, who);
      assert.deepEqual(await hubSays(who, INTAKE, "nina"), NOWHERE, who);
    }

    // An application that gave no place is never read by the list's own read, so the run's seat is the place. A
    // withdrawn invitation is no application, so nothing is on file for Kofi there; "not this time" is an application.
    for (const who of ["zach", "nadia"]) {
      const { view } = await spring(who, INTAKE_TWO);
      assert.deepEqual(listed(view, "kofi"), { roles: ["participant"], status: "placed", group: ["Team", true], ...NOTHING_ON_FILE, filters: TAKING }, who);
      assert.deepEqual(await hubSays(who, INTAKE_TWO, "kofi"), { holder: "Kofi Asante", seat: { groupId: TEAM, told: true }, holds: true }, who);
    }
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      assert.deepEqual(listed(view, "kofi"), { roles: ["participant"], status: "placed", group: ["Group B", true], ...APPLIED_NO_OFFER, filters: TAKING }, who);
      assert.deepEqual(await hubSays(who, INTAKE, "kofi"), { holder: "Kofi Asante", seat: { groupId: SPRING_B, told: true }, holds: true }, who);
    }
  });

  test("named by their account, for the reader, never by the run's row; an account that is gone is a NAISI member", async () => {
    await byRunWorld();
    const account = world.db.read("users/callum");
    world.db.seed("users/callum", { ...account, profile: { ...account.profile, fullName: "Callum James Price", preferredName: "Cal" } });
    plantRow(RUN.agiSpring, COURSE.agi, "callum", { displayName: "Name kept on the row", email: "callum-row@example.net" });
    await world.db.collection("users").doc("sam").delete();
    const form = await repo.loadTermForHub(world.db, TERM);
    for (const who of ["zach", "tess"]) {
      const outcome = await spring(who);
      const { view } = outcome;
      assert.equal(personOf(view, "callum").name, "Callum James Price (Cal)", who);
      assert.equal(personOf(view, "callum").email, "callum@example.com", `${who}: the account's own address, to an admin and the lead`);
      assert.equal(personOf(view, "sam").name, "NAISI member", who);
      assert.equal(personOf(view, "sam").email, null, who);
      const text = JSON.stringify(outcome);
      assert.ok(!text.includes("Name kept on the row") && !text.includes("callum-row@example.net"), `${who}: nothing of the run's row`);
      const { holders } = (await load.hubPlacesOn(world.db, sessionOf(who), form, INTAKE)).places;
      assert.deepEqual(holders.find((holder) => holder.uid === "callum"), { uid: "callum", name: "Callum James Price (Cal)" }, who);
      assert.deepEqual(holders.find((holder) => holder.uid === "sam"), { uid: "sam", name: "NAISI member" }, who);
    }
  });

  test("the lead's list, one rule: every learner's seat is listed to both readers, a row with no seat only where it is served, and each reader's answer is their list's", async () => {
    await byRunWorld();
    const agi = RUN.agiSpring;
    const AUTUMN_AGI = { roundId: ROUND, programmeId: AGI };
    // Tomas: an accepted row Autumn's AGI Strategy hand-over wrote on this run, and no seat. Gwen: the same row, and a seat.
    plantRow(agi, COURSE.agi, "tomas", { fromForm: AUTUMN_AGI });
    plantRow(agi, COURSE.agi, "gwen", { fromForm: AUTUMN_AGI });
    plantSeat(agi, "gwen", SPRING_A);
    // Maya: an accepted row made by hand, and no seat.
    plantRow(agi, COURSE.agi, "maya");
    const PEOPLE = ["tomas", "gwen", "maya", "ruth", "callum", "amara", "nina", "kofi"];
    const on = async (who) => (await spring(who)).view;
    const asks = async () => {
      for (const who of ["zach", "tess"]) await answersAsListed(who, INTAKE, PEOPLE);
    };

    // An admin is served every row; the lead not one another programme's hand-over wrote. A seat is listed to both.
    assert.equal(listed(await on("zach"), "tomas")?.status, "coming");
    assert.equal(listed(await on("tess"), "tomas"), null, "a row another programme wrote, with no seat, is the admin's alone");
    for (const who of ["zach", "tess"]) {
      assert.equal(listed(await on(who), "gwen")?.status, "placed", `${who}: a seat is listed whatever the row says`);
      for (const uid of ["maya", "ruth"]) assert.equal(listed(await on(who), uid)?.status, "coming", `${who}: ${uid}`);
    }
    await asks();

    // While a second programme names the run (Autumn's AGI Strategy, re-pointed here), nobody leads it to the run's
    // staffing question: every row a form's hand-over wrote and no seat holds drops for the lead, this intake's own
    // (Ruth's) included. A row made by hand (Maya's) and a seat (Gwen's) do not.
    const autumnTerm = world.db.read(`admissionRounds/${ROUND}`);
    world.db.seed(`admissionRounds/${ROUND}`, { ...autumnTerm, programmes: { ...autumnTerm.programmes, [AGI]: { ...autumnTerm.programmes[AGI], runId: agi } } });
    const admin = await on("zach");
    const lead = await on("tess");
    for (const uid of ["tomas", "ruth", "maya", "gwen"]) assert.ok(listed(admin, uid), `the admin: ${uid}`);
    assert.equal(listed(lead, "ruth"), null, "this intake's own row, with no seat, drops for the lead");
    assert.equal(listed(lead, "tomas"), null);
    assert.equal(listed(lead, "maya")?.status, "coming", "a row made by hand is served to the lead still");
    assert.equal(listed(lead, "gwen")?.status, "placed", "a seat is listed to the lead still");
    await asks();
  });

  test("the facts are in the written list, reach both readers, and the list still fails on a field it does not name", async () => {
    await byRunWorld();
    plantSeat(RUN.agiSpring, "hana", SPRING_A);
    for (const who of ["zach", "tess"]) {
      const { view } = await spring(who);
      checkView(view);
      assert.deepEqual([placeOf(view, "callum").placeWithoutOffer, placeOf(view, "callum").noApplication, placeOf(view, "callum").applicationKeptBack], [true, true, false], who);
      assert.deepEqual([placeOf(view, "hana").placeWithoutOffer, placeOf(view, "hana").noApplication, placeOf(view, "hana").applicationKeptBack], [true, false, false], who);
      const onPlace = structuredClone(view);
      placeOf(onPlace, "callum").addedBy = "zach";
      assert.throws(() => checkView(onPlace), /carries a field the list does not name/, `${who}: a field on the place`);
      const onPerson = structuredClone(view);
      personOf(onPerson, "ruth").source = "run";
      assert.throws(() => checkView(onPerson), /carries a field the list does not name/, `${who}: a field on the person`);
    }
    secondIntakeByRun();
    for (const who of ["zach", "nadia"]) checkView((await spring(who, INTAKE_TWO)).view);
  });

  test("what is on file is read for the list alone, two fields by id, and never for the hub's answer of who holds a place", async () => {
    await byRunWorld();
    plantSeat(RUN.agiSpring, "hana", SPRING_A);
    const form = await repo.loadTermForHub(world.db, TERM);
    // Every batched read by id, as the store is asked it: the documents, and the read's options.
    const asked = [];
    const getAll = world.db.getAll;
    world.db.getAll = (...args) => {
      const last = args[args.length - 1];
      const options = last && typeof last.path !== "string" ? last : null;
      asked.push({ paths: (options ? args.slice(0, -1) : args).map((ref) => ref.path), options });
      return getAll(...args);
    };
    const applicationsRead = () => asked.filter((read) => read.paths.some((path) => path.startsWith("intakeApplications/")));
    try {
      for (const who of ["zach", "tess"]) {
        asked.length = 0;
        assert.equal((await load.hubPlacesOn(world.db, sessionOf(who), form, INTAKE)).status, "ok", who);
        for (const uid of ["callum", "ruth", "hana", "amara"]) await hub.holdsPlaceOnIntake(world.db, sessionOf(who), form, INTAKE, uid);
        assert.deepEqual(applicationsRead(), [], `${who}: the hub's answer and holdsPlaceOnIntake read no application by id`);

        asked.length = 0;
        assert.equal((await spring(who)).status, "ok", who);
        const reads = applicationsRead();
        assert.equal(reads.length, 1, `${who}: the list reads what is on file once`);
        assert.deepEqual(reads[0].options, { fieldMask: ["via", "keptBack"] }, `${who}: two fields of each`);
        // Only the people the run alone places, each at their own id on this intake.
        const placedByRun = ["amelia", "callum", "chloe", "drew", "farah", "hana", "noor", "ruth", "sam"];
        assert.deepEqual(reads[0].paths.sort(), placedByRun.map((uid) => appPath(uid, INTAKE)).sort(), who);
      }
    } finally {
      world.db.getAll = getAll;
    }
  });

  test("who may ask is unchanged: another course's lead, the reviewer, the people placed and a view-as session are refused, and nothing is written", async () => {
    await byRunWorld();
    const form = await repo.loadTermForHub(world.db, TERM);
    const before = everything();
    for (const [uid, want] of [["nadia", "none"], ["lloyd", "not-yours"], ["callum", "none"], ["drew", "none"], ["hugo", "none"]]) {
      assert.deepEqual(await spring(uid), { status: want }, uid);
      assert.deepEqual(await load.hubPlacesOn(world.db, sessionOf(uid), form, INTAKE), { status: want }, uid);
      for (const person of ["callum", "ruth", "drew"]) {
        assert.equal(await hub.holdsPlaceOnIntake(world.db, sessionOf(uid), form, INTAKE, person), false, `${uid} asking about ${person}`);
      }
    }
    world.viewAs = true;
    try {
      assert.deepEqual(await spring("tess"), { status: "none" }, "viewing as the lead");
      assert.equal(await hub.holdsPlaceOnIntake(world.db, sessionOf("tess"), form, INTAKE, "callum"), false, "viewing as the lead");
    } finally {
      world.viewAs = false;
    }
    assert.equal(everything(), before, "asking wrote nothing");
    assert.equal(world.mail.length, 0);
  });

  test("a combined form is unchanged: a seat and a row with no application on its run list nobody new and set neither fact", async () => {
    autumnWorld();
    const form = await repo.loadTermForHub(world.db, ROUND);
    const before = { claudia: (await autumn("claudia")).view, zach: (await autumn("zach")).view };
    world.db.seed("users/gwen", userDoc(BY_RUN.gwen));
    world.db.seed(`courseEnrolments/${RUN.agi}__gwen`, seat(RUN.agi, "gwen", AUTUMN_A));
    world.db.seed(`courseApplications/${RUN.agi}__gwen`, runRow(RUN.agi, COURSE.agi, "gwen"));
    for (const who of ["claudia", "zach"]) {
      const { view } = await autumn(who);
      assert.deepEqual(view, before[who], who);
      for (const person of view.people) {
        const place = placeOf(view, person.uid);
        if (place) assert.deepEqual([place.placeWithoutOffer, place.noApplication, place.applicationKeptBack], [false, false, false], `${who}: ${person.uid}`);
      }
      const answer = await load.hubPlacesOn(world.db, sessionOf(who), form, AGI);
      assert.deepEqual(answer.places.holders, await people.listPlaceHolders(world.db, form, AGI), who);
      assert.ok(!answer.places.holders.some((holder) => holder.uid === "gwen"), who);
    }
  });
});
