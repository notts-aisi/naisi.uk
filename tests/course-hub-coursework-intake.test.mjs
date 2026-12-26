/**
 * AN INTAKE'S COURSEWORK, READ THROUGH THE COURSE HUB: the coursework door,
 * the Coursework tab and one person's coursework, a week's review, its notes
 * and Schedule an explainer, and every route behind them, for an intake of a
 * term whose courses each take their own applications.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/facilitatorWeekWorld.mjs` (Autumn's AGI Strategy
 * programme on its combined form, its run in its third week, untouched) with
 * Spring 2027 beside it (`termDoc` in `tests/lib/perCourseTermWorld.mjs`):
 * the AGI Strategy intake names the AGI course's Spring run, Tess leads it and
 * Lloyd reviews it, and the term's other intake is Nadia's. On the Spring run
 * there are two groups: Spring Mondays (Grace and Rahul facilitating) and
 * Spring Tuesdays (Fern facilitating), whose week 1 sessions were on Mon 8
 * and Tue 9 Feb 2027; the run's week 1 is written as blocks, with a written
 * answer. The places, as the intake's own records say:
 *
 *  - Mo said they are coming and is placed in Spring Tuesdays, told;
 *  - Hamza said they are coming and is placed there, not told yet;
 *  - Rahul said they are coming and is placed in Spring Mondays, the group
 *    they also facilitate;
 *  - Una said they are coming and is in no group yet;
 *  - Freya was sent a place and has not answered;
 *  - Yasmin accepted an invitation;
 *  - Omar said they are coming and then left the run; Kofi was taken off it;
 *  - Farah said they can't make it; Sam was told not this time; Chloe never
 *    sent an application.
 *
 * Dev has a seat in Spring Mondays, told, and nothing on file on the intake
 * (a seat made on the run itself): the seat is Dev's place. Amara's only seat
 * is on Autumn's run, which gives no place on the intake. So the people
 * holding a place are Dev, Freya, Hamza, Mo, Rahul, Una and Yasmin, and
 * nobody else. Each application is stored as the send,
 * the invitation and the reply leave one (planted here:
 * `tests/intake-everybody.test.mjs` drives those writers and holds the same
 * states through the source this door reads).
 *
 * Mo's week 1 holds a reflection, a written answer sent with their week, a
 * private note on a reading, a rating for the team from Tess and one from
 * Zach, Pangram's reading of the answer, Claude's draft grade and a line in
 * Claude's review, and a draft of Mo's end-of-week note. Rahul's week 1 holds
 * a written answer and a private note on a reading; Dev's a written answer;
 * Omar's a written answer sent before Omar left.
 * Una, who holds a place in no group yet, has two notes saved from week 1:
 * one kept for the course's lead and one for admins alone.
 *
 * Claude is a stub that records each request and answers what a test says;
 * Pangram is the real client with `fetch` faked; the mail door records and
 * sends nothing. Every name, address and word is made up.
 *
 * Held:
 *
 *  1. THE DOOR answers an intake for its lead and an admin, with exactly the
 *     people the source says hold a place; a reviewer is told it is not
 *     theirs; everybody else, and a view-as session, as a course that is not
 *     there. Autumn's door answers as before.
 *  2. THE COURSEWORK TAB and 3. ONE PERSON'S COURSEWORK open for the intake's
 *     lead and an admin, with the intake's people; everybody else is answered
 *     as on an Autumn programme. The lead is drawn the column of notes beside
 *     a person, as an Autumn programme's lead is, and its route sends them
 *     the notes kept for leads and never an admins' note.
 *  4. A WEEK'S REVIEW, ITS NOTES AND SCHEDULE AN EXPLAINER open for an admin;
 *     the intake's lead reads the review's "admins only" and the notes kept
 *     for leads, as on Autumn.
 *  5. WHAT MUST NOT WIDEN: as the intake's lead, nothing of Claude's or
 *     Pangram's, no private note and no note kept for admins is in what this
 *     family's pages serve. A facilitator never reaches those pages (the
 *     admissions pages' gate sends them away before anything loads), so the
 *     facilitator half is held where a facilitator does read: their own
 *     group's page and the reading view of somebody in it, under `/learn`.
 *     There: nothing of either tool, no rating, nothing of another group, and
 *     nothing of a co-facilitator's own work, which the lead and admins read.
 *     A group's facilitators read its members' private notes, by the reading
 *     view's own rule, as on Autumn; never a facilitator's own.
 *  6. EVERY ROUTE, as every kind of reader, with the exact status of the
 *     action done for an admin and nothing written or emailed by a refusal;
 *     a view-as session refused every write first.
 *  7. WHAT IS SENT AND WHO IS EMAILED: Claude is sent the intake's people
 *     only, Dev among them and never Omar, who left; a follow-up emails the
 *     person's group's facilitators and nobody else, and is refused for
 *     anybody who holds no place; an explainer emails whoever explains.
 *     Every write lands on the intake's run, and nothing of Autumn's
 *     changes.
 *  8. THE ATTENDANCE TAB opens for the intake's lead and an admin: the
 *     intake's run's register, as the register's own rule shows it to each,
 *     every participant's name opening their page, and the line under the
 *     facilitators' notes naming the intake's lead. The group's week and the
 *     written answers card lead into the intake's own two pages, which open
 *     for its lead and an admin, a group nobody has been told about says so
 *     without naming Publish, and a reviewer is sent to the intake's Review
 *     tab. The week's notes tell an intake's lead they add notes of their
 *     own on a person's page, as an Autumn programme's lead is told.
 *  9. ITS CSV AND THE REGISTER REMINDER'S ROUTE, as every kind of reader:
 *     the CSV logged against the intake's run and, for the lead, without
 *     anybody Publish has not told; the reminder emailing the group's one
 *     facilitator by the count it was sent (its button is on the Overview,
 *     which does not open for an intake); a view-as session refused first.
 *
 * On every page, somebody whose seat on the run is their place and who has
 * nothing on file on the intake (Dev) is on the course like everybody else
 * holding one: a row and a page, their work sent to Claude with everybody's.
 * Somebody who holds no place (Omar, who left) never is, whatever work they
 * left on the run; a facilitator who also holds a place (Rahul) is listed as
 * facilitating, their work read by the lead and admins and never sent to
 * Claude.
 */
import { after, afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account, enrolment, register } from "./lib/hubAttendanceWorld.mjs";
import { makeFacilitatorPagesWorld } from "./lib/facilitatorPagesWorld.mjs";
import { AGI, NOW, ROUND, RUN, facilitatorWeekSeed } from "./lib/facilitatorWeekWorld.mjs";
import { INTAKE, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });
after(() => mock.timers.reset());

const CLAUDE_STUB = `
export const CLAUDE_MODEL = "claude-opus-5-5";
export function claudeConfigured() { return true; }
export async function askClaudeForJson(input) {
  globalThis.__cwiClaude.asked.push(input);
  return globalThis.__cwiClaude.answer;
}`;
const PUSH_STUB = "export async function mirrorTaskEmailToPush(uid, note) { globalThis.__cwiClaude.pushes.push({ uid, ...note }); }";
globalThis.__cwiClaude = { asked: [], answer: { ok: false, reason: "No answer set." }, pushes: [] };

const w = await makeFacilitatorPagesWorld("__cwIntake", [
  ["@/lib/ai/claude", CLAUDE_STUB],
  ["@/lib/push/taskNotifications", PUSH_STUB],
]);
const { world } = w;

const PROGRAMME = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const TABS = join(PROGRAMME, "(tabs)");
const GROUP = join("app", "(app)", "learn", "[runId]", "group", "[groupId]");
const pages = {
  // Where a facilitator reads: their group's page, and the reading view of somebody in it.
  group: w.pages.group,
  groupPerson: (await w.loadTs(join(GROUP, "coursework", "[uid]", "page.tsx"))).default,
  tab: (await w.loadTs(join(TABS, "coursework", "page.tsx"))).default,
  person: (await w.loadTs(join(PROGRAMME, "coursework", "[uid]", "page.tsx"))).default,
  review: (await w.loadTs(join(TABS, "weeks", "[weekId]", "review", "page.tsx"))).default,
  explainer: (await w.loadTs(join(TABS, "weeks", "[weekId]", "review", "explainer", "page.tsx"))).default,
  notes: (await w.loadTs(join(TABS, "weeks", "[weekId]", "notes", "page.tsx"))).default,
  // The lead's view of a group's week and the page of one question across a group: where the Attendance tab's cards lead.
  groupWeek: (await w.loadTs(join(PROGRAMME, "week", "page.tsx"))).default,
  question: (await w.loadTs(join(PROGRAMME, "question", "page.tsx"))).default,
};
const R = {
  best: await w.formRoute("programmes", "[programmeId]", "coursework", "best-answers"),
  pangramWeek: await w.formRoute("programmes", "[programmeId]", "coursework", "pangram"),
  pangramPerson: await w.formRoute("programmes", "[programmeId]", "coursework", "[uid]", "pangram"),
  review: await w.formRoute("programmes", "[programmeId]", "weeks", "[weekId]", "review"),
  followUp: await w.formRoute("programmes", "[programmeId]", "weeks", "[weekId]", "review", "follow-up"),
  schedule: await w.formRoute("programmes", "[programmeId]", "weeks", "[weekId]", "explainers"),
  cancel: await w.formRoute("programmes", "[programmeId]", "explainers", "[explainerId]"),
  draft: await w.formRoute("programmes", "[programmeId]", "weeks", "[weekId]", "notes", "draft"),
  save: await w.formRoute("programmes", "[programmeId]", "weeks", "[weekId]", "notes", "[uid]", "save"),
  discard: await w.formRoute("programmes", "[programmeId]", "weeks", "[weekId]", "notes", "[uid]"),
  attendanceCsv: await w.formRoute("programmes", "[programmeId]", "attendance", "export"),
  remind: await w.formRoute("programmes", "[programmeId]", "registers", "remind"),
  notesOf: await w.formRoute("programmes", "[programmeId]", "people", "[uid]", "notes"),
};
const { openCourseworkDoor } = await w.loadTs(join("lib", "courses", "coursework", "door.ts"));
const { hubPlacesOn } = await w.loadTs(join("lib", "applications", "intakes", "everybody", "load.ts"));
const { loadTermForHub } = await w.loadTs(join("lib", "applications", "repo.ts"));
const { listPlaceHolders } = await w.loadTs(join("lib", "applications", "people", "load.ts"));
const { fingerprintOf } = await w.loadTs(join("lib", "courses", "coursework", "input.ts"));
const { REVIEW_WORDS, LEAD_REVIEW_WORDS } = await w.loadTs(join("lib", "courses", "weekReview", "words.ts"));
const { WEEK_NOTES_WORDS } = await w.loadTs(join("lib", "courses", "weekNotes", "words.ts"));
const { default: ProgrammeAttendance } = await w.loadTs(join("features", "applications", "groups", "ProgrammeAttendance.tsx"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
/** Spring Mondays: Grace and Rahul facilitate it; Rahul holds a place in it, and Dev a seat that is Dev's place. */
const MONDAYS = "agi-spring-2027-mondays__grp00010";
const INTAKE_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;
const AUTUMN_PATH = `/admin/admissions/forms/${ROUND}/programmes/${AGI}`;
/** Wed 10 Feb 2027 at 10am: Spring Tuesdays met for week 1 last night, and meets for week 2 next Tuesday. */
const WEEK_ONE_MET = "2027-02-10T10:00:00Z";

const AGREED_13 = new Date("2027-01-05T09:00:00Z");
const AGREED_15 = new Date("2027-01-06T09:00:00Z");
const SENT_ON = new Date("2027-01-29T10:00:00Z");
const REPLIED_ON = new Date("2027-02-01T10:00:00Z");
const TOLD_ON = new Date("2027-02-05T18:00:00Z");
const WRITTEN = new Date("2027-02-08T09:00:00Z");
const SUBMITTED = new Date("2027-02-09T12:00:00Z");

/** Mo's written answer: long enough for Pangram. */
const MO_ANSWER =
  "The keepers should be paid by the harbour board, because the board already collects a fee from every ship that " +
  "docks, and the light is what lets those ships dock safely at night. Asking the town to pay would put the cost on " +
  "people who never sail, while the shipping lines would keep every saving the light gives them. A small rise in the " +
  "docking fee would cover the oil and the wages for a whole year.";
const MO_REFLECTION = "About thirty, though half of them are automatic now.";
/** Rahul's own answer, as somebody holding a place who facilitates their group: read by the lead and admins only. */
const RAHUL_ANSWER = "The board, since it already takes a fee from every ship.";
/** Rahul's private note on a reading: a facilitator's own, an admin's alone. */
const RAHUL_NOTE = "I ran out of time for the second reading.";
/** Dev's answer: Dev's seat on the run is Dev's place, with nothing on file on the intake. */
const DEV_ANSWER = "The town council, because it gains from the harbour trade.";
/** Omar's answer, sent before Omar left the run: somebody who holds no place, whose work stays on the run. */
const OMAR_ANSWER = "The ship owners, since the light saves their cargo.";
/** When Omar wrote and sent it: the evening before leaving. */
const OMAR_WROTE = new Date("2027-02-05T20:00:00Z");
/**
 * Mo's private note on a reading: read by admins and by Mo's own group's
 * facilitators (the reading view's rule, `privateNotesOf`), never the lead.
 */
const MO_PRIVATE_NOTE = "I skimmed the diary and did not finish it.";
/** Words only an admin may ever be served, each planted where its kind is kept. */
const ADMIN_ONLY = {
  hand: "Seems unsure about the base rate and says so twice.",
  draft: "Mo argues for the harbour board clearly and could push further.",
  adminNote: "A note about Una kept for admins alone.",
  bestPick: "The clearest case for the harbour board.",
};
/**
 * A note kept for the course's leads, and the team's two ratings: the lead
 * reads all three, as an Autumn programme's lead does (every rating on an
 * answer is shown to every reader its gate admits, the admin's comment
 * included: `teamRatingsOf`).
 */
const LEAD_NOTE = "Una spoke up well in the first session.";
const LEAD_RATING = "Takes a side and defends it.";
/** A note Spring Tuesdays' facilitator kept for the group's other facilitators, the lead and admins. */
const GROUP_NOTE = "Hamza missed week 1; I have written to them.";
const ADMIN_RATING = "Clear, though it never names a base rate.";

/** The places the intake sent, and what each person answered. `seat` is their seat on the Spring run, if any. */
const PLACES = {
  mo: { name: "Mo Lindgren", result: "accept", reply: "coming", seat: { groupId: SPRING_GROUP, allocatedEmailAt: TOLD_ON } },
  hamza: { name: "Hamza Qureshi", result: "accept", reply: "coming", seat: { groupId: SPRING_GROUP, allocatedEmailAt: null } },
  rahul: { name: "Rahul Mehta", result: "accept", reply: "coming", seat: { groupId: MONDAYS, allocatedEmailAt: TOLD_ON } },
  una: { name: "Una Byrne", result: "accept", reply: "coming" },
  freya: { name: "Freya Thompson", result: "accept" },
  yasmin: { name: "Yasmin Farouk", result: "invitation", reply: "accepted" },
  omar: { name: "Omar Haddad", result: "accept", reply: "coming", seat: { groupId: SPRING_GROUP, status: "withdrawn", droppedOutAt: new Date("2027-02-06T10:00:00Z") } },
  kofi: { name: "Kofi Asante", result: "accept", reply: "coming", seat: { groupId: null, status: "removed", droppedOutAt: new Date("2027-02-07T10:00:00Z"), allocatedEmailAt: null } },
  farah: { name: "Farah Hussain", result: "accept", reply: "cannot" },
  sam: { name: "Sam Whitfield", result: "not-this-time" },
  chloe: { name: "Chloe Nguyen", stage: "started" },
};
/**
 * Who holds a place, by the name on their record (Dev's, with no record, on
 * Dev's account: Dev Patel), as the source sorts them.
 */
const HOLDERS = ["dev", "freya", "hamza", "mo", "rahul", "una", "yasmin"];

const appPath = (uid) => `intakeApplications/${TERM}__${INTAKE}__${uid}`;
const rowId = (uid, itemId) => `${SPRING}__${uid}__w01__${itemId}`;

/** One application to the intake, as the send, the invitation and the reply leave it. */
function application(uid, { name, result = null, reply = null, stage = "sent" }) {
  return {
    termId: TERM,
    intakeId: INTAKE,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: name,
    via: "form",
    stage,
    answers: {},
    sharedSnapshot: null,
    sentAt: stage === "sent" ? new Date("2027-01-20T10:00:00Z") : null,
    afterDeadline: false,
    createdAt: new Date("2027-01-18T10:00:00Z"),
    updatedAt: REPLIED_ON,
    ...(result ? { result: { outcome: result, sentAt: SENT_ON, message: "", bookingLink: null, suggestedIntake: null } } : {}),
    ...(reply ? { reply: { answer: reply, at: REPLIED_ON, reason: "" } } : {}),
  };
}

/** The Spring run's week 1: the fixture week's blocks, and a written answer in a fourth part. */
function springWeekOne() {
  const prompt = [{ type: "p", runs: [{ text: "Who should pay for the lamp oil, and why?" }] }];
  return {
    weekNumber: 1,
    title: "The first lamps",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: true,
    blocks: [
      ...weekOneBlocks("k1"),
      {
        id: "k1-p4",
        type: "part",
        title: "Your keeper's plan",
        time: "About 30 minutes",
        framing: [],
        blocks: [{ id: "k1-wa", type: "writtenAnswer", prompt, boxes: [], guidance: [], words: null, due: "dayBefore" }],
      },
    ],
  };
}

function rating(raterUid, raterRole, value, comment) {
  const at = new Date("2027-02-09T21:00:00Z");
  return { runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, itemId: "k1-wa", rating: value, comment, raterUid, raterRole, programmeLabel: "AGI Strategy Fellowship, Spring 2027", createdAt: at, updatedAt: at };
}

/** A note about Una saved from week 1's notes, as the save route keeps one. */
function memberNote(audience, text) {
  const at = new Date("2027-02-10T08:00:00Z");
  return { uid: "una", text, authorUid: "zach", draftedByClaude: true, runId: SPRING, programmeLabel: "AGI Strategy Fellowship, Spring 2027", audience, suggest: [], kind: "weekly", weekId: "w01", weekNumber: 1, builtFrom: [], createdAt: at, updatedAt: at, editedByUid: "" };
}

/** Autumn's world as the coursework suites have it, and Spring 2027 beside it. */
function intakeSeed() {
  const s = facilitatorWeekSeed();
  s[`admissionRounds/${TERM}`] = termDoc();
  s[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-08" });
  s[`courseRuns/${SPRING}/weeks/w01`] = springWeekOne();
  s[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "Spring Tuesdays",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S1", meetingUrl: null, notes: "" },
  });
  s[`courseGroups/${MONDAYS}`] = groupDoc({
    runId: SPRING,
    name: "Spring Mondays",
    facilitatorUids: ["grace", "rahul"],
    session: { weekday: 1, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S2", meetingUrl: null, notes: "" },
  });
  // Dev's seat was made on the run itself, with nothing on file on the intake: the seat is Dev's place.
  s[`courseEnrolments/${SPRING}__dev`] = enrolment("dev", MONDAYS, { runId: SPRING, allocatedEmailAt: TOLD_ON, createdAt: TOLD_ON, updatedAt: TOLD_ON });
  s["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  s["users/nico"] = account("nico", "Nico Brennan", "committee", false);
  s["users/fern"] = account("fern", "Fern Adler");
  for (const [uid, name] of [["mo", "Mo Lindgren"], ["una", "Una Byrne"]]) {
    s[`users/${uid}`] = { ...account(uid, name), courseworkUseAgreedAt: AGREED_13, policyVersion: "terms.1+privacy.15", policyAgreedAt: AGREED_15 };
  }
  // Rahul, Dev and Omar agreed too, so nothing but who they are keeps their work from Claude.
  for (const uid of ["rahul", "dev", "omar"]) {
    s[`users/${uid}`] = { ...s[`users/${uid}`], courseworkUseAgreedAt: AGREED_13, policyVersion: "terms.1+privacy.15", policyAgreedAt: AGREED_15 };
  }
  for (const [uid, place] of Object.entries(PLACES)) {
    s[appPath(uid)] = application(uid, place);
    if (place.seat) s[`courseEnrolments/${SPRING}__${uid}`] = enrolment(uid, place.seat.groupId, { runId: SPRING, createdAt: TOLD_ON, updatedAt: TOLD_ON, ...place.seat });
  }

  // Mo's week 1, as the week page, its Submit and the team's routes leave it.
  s[`courseExerciseResponses/${rowId("mo", "k1-rp1")}`] = {
    runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, exerciseId: "k1-rp1", kind: "reflection", responseType: "text",
    text: MO_REFLECTION, submittedAt: null, reviewStatus: "unreviewed", firstWrittenAt: WRITTEN, updatedAt: WRITTEN,
  };
  s[`courseExerciseResponses/${rowId("mo", "k1-wa")}`] = {
    runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, exerciseId: "k1-wa", responseType: "text",
    text: MO_ANSWER, words: MO_ANSWER.split(/\s+/).length, submittedAt: SUBMITTED, firstSentAt: SUBMITTED,
    reviewStatus: "unreviewed", firstWrittenAt: WRITTEN, updatedAt: SUBMITTED,
  };
  s[`courseWeekWork/${SPRING}__mo__w01`] = { runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, submittedAt: SUBMITTED, firstSubmittedAt: SUBMITTED, submitCount: 1, updatedAt: SUBMITTED };
  s[`courseProgress/${SPRING}__mo__k1-s1`] = {
    runId: SPRING, uid: "mo", weekNumber: 1, itemKind: "material", itemId: "k1-s1", completed: true, completedAt: WRITTEN,
    hasPublicComment: false, privateNote: MO_PRIVATE_NOTE, updatedAt: WRITTEN,
  };
  // Rahul's and Dev's week 1: each answer sent with its week, and Rahul's own private note on a reading.
  for (const [uid, text] of [["rahul", RAHUL_ANSWER], ["dev", DEV_ANSWER]]) {
    s[`courseExerciseResponses/${rowId(uid, "k1-wa")}`] = {
      runId: SPRING, uid, weekId: "w01", weekNumber: 1, exerciseId: "k1-wa", responseType: "text",
      text, words: text.split(/\s+/).length, submittedAt: SUBMITTED, firstSentAt: SUBMITTED,
      reviewStatus: "unreviewed", firstWrittenAt: WRITTEN, updatedAt: SUBMITTED,
    };
    s[`courseWeekWork/${SPRING}__${uid}__w01`] = { runId: SPRING, uid, weekId: "w01", weekNumber: 1, submittedAt: SUBMITTED, firstSubmittedAt: SUBMITTED, submitCount: 1, updatedAt: SUBMITTED };
  }
  // Omar's week 1: the answer sent the evening before Omar left, still on the run.
  s[`courseExerciseResponses/${rowId("omar", "k1-wa")}`] = {
    runId: SPRING, uid: "omar", weekId: "w01", weekNumber: 1, exerciseId: "k1-wa", responseType: "text",
    text: OMAR_ANSWER, words: OMAR_ANSWER.split(/\s+/).length, submittedAt: OMAR_WROTE, firstSentAt: OMAR_WROTE,
    reviewStatus: "unreviewed", firstWrittenAt: OMAR_WROTE, updatedAt: OMAR_WROTE,
  };
  s[`courseWeekWork/${SPRING}__omar__w01`] = { runId: SPRING, uid: "omar", weekId: "w01", weekNumber: 1, submittedAt: OMAR_WROTE, firstSubmittedAt: OMAR_WROTE, submitCount: 1, updatedAt: OMAR_WROTE };
  s[`courseProgress/${SPRING}__rahul__k1-s1`] = {
    runId: SPRING, uid: "rahul", weekNumber: 1, itemKind: "material", itemId: "k1-s1", completed: true, completedAt: WRITTEN,
    hasPublicComment: false, privateNote: RAHUL_NOTE, updatedAt: WRITTEN,
  };
  s[`courseWorkRatings/${SPRING}__mo__w01__tess`] = rating("tess", "lead", 8, LEAD_RATING);
  s[`courseWorkRatings/${SPRING}__mo__w01__zach`] = rating("zach", "admin", 6, ADMIN_RATING);
  s[`coursePangramChecks/${SPRING}__mo`] = {
    runId: SPRING,
    uid: "mo",
    parts: {
      [rowId("mo", "k1-wa")]: {
        label: "AI-Assisted", headline: "Moderately AI-assisted", fractionAi: 0.1, fractionAiAssisted: 0.6, fractionHuman: 0.3,
        hash: fingerprintOf(MO_ANSWER), worthALook: true, at: "2027-02-09T22:00:00.000Z", weekId: "w01", kind: "written", words: 70,
      },
    },
  };
  const reviewedAt = new Date("2027-02-10T09:00:00Z");
  s[`courseWeekReviews/${SPRING}__w01`] = {
    runId: SPRING,
    weekId: "w01",
    weekNumber: 1,
    grades: { state: "ready", at: reviewedAt, askedByUid: "zach", model: "claude-opus-5-5", fingerprint: "f", sent: 1, items: [{ uid: "mo", rowId: rowId("mo", "k1-wa"), questionKey: "written:k1-wa", grade: 7, hash: fingerprintOf(MO_ANSWER) }] },
    themes: null,
    hands: {
      state: "ready", at: reviewedAt, askedByUid: "zach", model: "claude-opus-5-5", fingerprint: "g",
      sent: { answers: 2, reflections: 0, reports: 0 }, labels: { "Fellow 1": "mo", "Fellow 2": "omar" }, groupLabels: {},
      // Omar left the run: a line about Omar is never drawn.
      list: [{ uid: "mo", why: ADMIN_ONLY.hand, answers: 1, reports: 0 }, { uid: "omar", why: "Omar's line, never drawn.", answers: 1, reports: 0 }],
    },
    uids: ["mo", "omar"],
  };
  s[`courseNoteDrafts/${SPRING}__w01__mo`] = {
    runId: SPRING, weekId: "w01", weekNumber: 1, uid: "mo", text: ADMIN_ONLY.draft, builtFrom: [], raters: {},
    fingerprint: "d", model: "claude-opus-5-5", at: reviewedAt, askedByUid: "zach",
  };
  // Week 1's register, taken and not finished yet: Mo came, Hamza did not.
  s[`courseAttendance/${SPRING}__${SPRING_GROUP}__w01`] = { ...register(SPRING_GROUP, 1, { mo: "present", hamza: "absent" }, { pushed: false }), runId: SPRING, markedByUid: "fern" };
  s["courseGroupNotes/spring-tuesdays-1"] = { runId: SPRING, groupId: SPRING_GROUP, authorUid: "fern", body: GROUP_NOTE, createdAt: new Date("2027-02-09T21:30:00Z") };
  s["memberNotes/spring-leads"] = memberNote("leads", LEAD_NOTE);
  s["memberNotes/spring-admins"] = memberNote("admins", ADMIN_ONLY.adminNote);
  s[`courseBestAnswers/${SPRING}__w01`] = {
    runId: SPRING, weekId: "w01", weekNumber: 1,
    questions: [{ key: "written:k1-wa", kind: "written", text: "Who should pay for the lamp oil, and why?", picks: [{ uid: "mo", reason: ADMIN_ONLY.bestPick }, { uid: "omar", reason: "Omar's pick, never named." }] }],
    hard: "", labels: { "Fellow 1": "mo", "Fellow 2": "omar" }, uids: ["mo", "omar"], fingerprint: "b", sent: 2, leftOut: 0,
    model: "claude-opus-5-5", askedByUid: "zach", at: "2027-02-10T09:00:00.000Z",
  };
  return s;
}

const realFetch = globalThis.fetch;
/** Pangram's own client, its requests answered here. */
function fakePangram() {
  process.env.PANGRAM_API_KEY = "test-key";
  globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    if (!address.startsWith("https://text.external-api.pangram.com/")) throw new Error(`unexpected fetch to ${address}`);
    if (init.method === "POST") return new Response(JSON.stringify({ task_id: "t1" }), { status: 200 });
    return new Response(
      JSON.stringify({ stage: "STAGE_SUCCESS", prediction_short: "Human", headline: "Fully human-written", fraction_ai: 0, fraction_ai_assisted: 0, fraction_human: 1 }),
      { status: 200 },
    );
  };
}

/** Start again from the seed, the clock on the morning after Spring's week 1 session. */
function reset() {
  w.reset(intakeSeed());
  // Nadia is named on the term, so the admissions pages' gate admits Nadia as it does the other leads.
  world.db.poke("users/nadia", { admissionsReviewer: true });
  w.at(WEEK_ONE_MET);
  globalThis.__cwiClaude = { asked: [], answer: { ok: false, reason: "No answer set." }, pushes: [] };
  fakePangram();
}

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.PANGRAM_API_KEY;
});

/** Everybody the suite asks as, with what each is on Spring 2027. */
const PERSONAS = [
  ["zach", "an admin"],
  ["tess", "the intake's lead"],
  ["lloyd", "the intake's reviewer"],
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "the lead of an Autumn programme, on another run of the same course"],
  ["fern", "a facilitator of the intake's group"],
  ["mo", "a participant placed in that group"],
  ["yusuf", "SU-recognised committee, named on nothing of Spring's"],
  ["nico", "committee the Students' Union does not recognise"],
  ["nobody", "a member on nothing"],
  [null, "somebody signed out"],
];

const everything = () => w.everything();
const at = (weekId = "w01") => ({ roundId: TERM, programmeId: INTAKE, weekId });
const INTAKE_PARAMS = { roundId: TERM, programmeId: INTAKE };
const draw = (Page, who, params, searchParams = {}) => w.draw(Page, who, params, searchParams);

/** Every element below `element` whose component is called `name`, by its props, through server components. */
function findProps(element, name, out = []) {
  if (!element || typeof element !== "object") return out;
  if (Array.isArray(element)) {
    for (const child of element) findProps(child, name, out);
    return out;
  }
  if (typeof element.type === "function" && element.type.name === name) out.push(element.props);
  if (typeof element.type === "function") {
    try {
      // What it draws, its children among them: they are not walked a second time.
      return findProps(element.type(element.props), name, out);
    } catch {
      // A component that needs a hook runs only in a browser: its children are walked as they are.
    }
  }
  const children = element.props?.children;
  if (children !== undefined) findProps(children, name, out);
  return out;
}

/** The door as `who`, as a route hands it the session. */
async function door(who, roundId = TERM, programmeId = INTAKE, options = {}) {
  world.user = w.sessionOf(who);
  return openCourseworkDoor(world.db, w.sessionOf(who), roundId, programmeId, options);
}

// ---------------------------------------------------------------------------
// 1. The door
// ---------------------------------------------------------------------------

describe("1. the coursework door, for an intake", () => {
  test("the intake's lead and an admin: exactly the people the source says hold a place, the run's facilitator, its week", async () => {
    reset();
    const before = everything();
    const form = await loadTermForHub(world.db, TERM);
    for (const who of ["zach", "tess"]) {
      const opened = await door(who);
      assert.equal(opened.ok, true, `${who}: ${JSON.stringify(opened)}`);
      assert.equal(opened.viewer, who === "zach" ? "admin" : "lead");
      assert.equal(opened.runId, SPRING);
      assert.equal(opened.programmeName, "AGI Strategy");
      assert.deepEqual(opened.holders.map((holder) => holder.uid), HOLDERS, who);
      assert.deepEqual(opened.holders, (await hubPlacesOn(world.db, w.sessionOf(who), form, INTAKE)).places.holders, `${who}: the door and the source disagree`);
      assert.deepEqual([...opened.people.facilitators].sort(), ["fern", "grace", "rahul"]);
      assert.equal(opened.people.groupOf.get("mo"), SPRING_GROUP);
      assert.deepEqual(opened.weeks.map((week) => week.weekId), ["w01"]);
    }
    assert.equal(everything(), before, "opening the door wrote something");
  });

  test("each state: offered, coming in no group, placed and told, placed and not told, placed in the group they facilitate, an invitation accepted, and a seat on the run with nothing sent hold one; left, taken off, gave back, not this time, never sent and a seat on another run do not", async () => {
    reset();
    const BY_SEAT_ALONE = {
      dev: { stage: "a seat on the run, nothing on file on the intake" },
      amara: { stage: "a seat on Autumn's run alone, nothing on the intake" },
    };
    // Amara's one seat is on Autumn's run of the same course, so this check could fail only by reading another run.
    assert.equal(world.db.read(`courseEnrolments/${RUN.agi}__amara`)?.runId, RUN.agi, "Amara has no seat on Autumn's run");
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__amara`), undefined, "Amara has a seat on the intake's run");
    for (const who of ["tess", "zach"]) {
      const opened = await door(who);
      const holding = new Set(opened.holders.map((holder) => holder.uid));
      for (const [uid, holds] of [
        ["freya", true],
        ["rahul", true],
        ["dev", true],
        ["una", true],
        ["mo", true],
        ["hamza", true],
        ["yasmin", true],
        ["omar", false],
        ["kofi", false],
        ["farah", false],
        ["sam", false],
        ["chloe", false],
        ["amara", false],
      ]) {
        const place = PLACES[uid] ?? BY_SEAT_ALONE[uid];
        assert.equal(holding.has(uid), holds, `${who}: ${uid} (${place.result ?? place.stage}${place.reply ? `, ${place.reply}` : ""})`);
      }
    }
    const opened = await door("tess");
    // By the name on their record, as a combined form's holders are; with no record, by the name on their account.
    assert.deepEqual(opened.holders.find((holder) => holder.uid === "yasmin"), { uid: "yasmin", name: "Yasmin Farouk" });
    assert.deepEqual(opened.holders.find((holder) => holder.uid === "dev"), { uid: "dev", name: "Dev Patel" });
  });

  test("everybody else: a reviewer is told it is not theirs, the rest as a course that is not there; Pangram's admins-only is said to the lead", async () => {
    reset();
    for (const [who, what] of PERSONAS) {
      if (who === null || who === "zach" || who === "tess") continue;
      const opened = await door(who);
      assert.deepEqual([opened.ok, opened.status], [false, who === "lloyd" ? 403 : 404], what);
    }
    const leadOnly = await door("tess", TERM, INTAKE, { adminOnly: "Admins only." });
    assert.deepEqual([leadOnly.ok, leadOnly.status, leadOnly.error], [false, 403, "Admins only."]);
  });

  test("a view-as session is refused by its marker, even one viewing the lead, before anybody is read", async () => {
    reset();
    world.viewAs = true;
    try {
      const opened = await door("tess");
      assert.deepEqual([opened.ok, opened.status], [false, 404]);
    } finally {
      world.viewAs = false;
    }
    assert.equal((await door("tess")).ok, true);
  });

  test("Autumn's door answers as before: the form's own holders, for its lead and an admin, and nobody of Spring's", async () => {
    reset();
    const form = await loadTermForHub(world.db, ROUND);
    for (const who of ["claudia", "zach"]) {
      const opened = await door(who, ROUND, AGI);
      assert.equal(opened.ok, true, who);
      assert.equal(opened.runId, RUN.agi);
      assert.deepEqual(opened.holders, await listPlaceHolders(world.db, form, AGI), who);
      assert.ok(!opened.holders.some((holder) => ["mo", "freya", "yasmin"].includes(holder.uid)));
    }
    // The intake's lead leads nothing on Autumn's form.
    assert.deepEqual([(await door("tess", ROUND, AGI)).ok, (await door("tess", ROUND, AGI)).status], [false, 404]);
  });
});

// ---------------------------------------------------------------------------
// 2. The Coursework tab
// ---------------------------------------------------------------------------

/** The rows' names on the tab, in the order drawn. */
function rowNames(drawn) {
  const tables = findProps(drawn.element, "CourseworkTable");
  assert.equal(tables.length, 1, `no table:\n${drawn.text}`);
  return tables[0].view.sections.map((section) => [section.title, section.rows.map((row) => row.uid)]);
}

describe("2. the Coursework tab, for an intake", () => {
  test("an admin: the run's group with its facilitator, Mo and Hamza (not told yet) in it, everybody else holding a place in no group", async () => {
    reset();
    const before = everything();
    const drawn = await draw(pages.tab, "zach", INTAKE_PARAMS);
    assert.equal(drawn.to, null);
    // Rows by name within each group: Grace and Rahul facilitating, Dev holding a place by the seat alone.
    assert.deepEqual(rowNames(drawn), [
      ["Spring Mondays", ["dev", "grace", "rahul"]],
      ["Spring Tuesdays", ["fern", "hamza", "mo"]],
      ["Not in a group yet", ["freya", "una", "yasmin"]],
    ]);
    assert.ok(drawn.text.includes("6 holding a place · 3 facilitating"), drawn.text);
    assert.ok(drawn.text.includes("Not told yet"), "an admin is told Hamza has not been told");
    // Who opens the tab, as it is true of an intake: its own lead by name.
    assert.ok(drawn.text.includes("Only Tess and admins can open Coursework."), drawn.text);
    assert.ok(!drawn.text.includes("Only admins can open Coursework."));
    // Each row opens the person's week on the intake; nobody who left, was taken off, gave a place back or never had one.
    const opens = (uid) => new RegExp(`href="${INTAKE_PATH}/coursework/${uid}[?"]`).test(drawn.html);
    for (const uid of [...HOLDERS, "fern", "grace"]) assert.ok(opens(uid), `no way into ${uid}'s week`);
    for (const uid of ["omar", "kofi", "farah", "sam", "chloe"]) assert.ok(!opens(uid), uid);
    // Under the table, for an admin alone: Claude's best answers and Pangram, asked of the intake's own routes.
    const panels = findProps(drawn.element, "CourseworkWeekPanels");
    assert.equal(panels.length, 1);
    assert.deepEqual([panels[0].roundId, panels[0].programmeId, panels[0].viewer], [TERM, INTAKE, "admin"]);
    assert.ok(!drawn.html.includes(AUTUMN_PATH), "a link into Autumn's programme");
    assert.equal(everything(), before, "drawing the tab wrote something");
  });

  test("the intake's lead: the same people, Hamza not in a group yet, and no panel under the table", async () => {
    reset();
    const drawn = await draw(pages.tab, "tess", INTAKE_PARAMS);
    assert.deepEqual(rowNames(drawn), [
      ["Spring Mondays", ["dev", "grace", "rahul"]],
      ["Spring Tuesdays", ["fern", "mo"]],
      ["Not in a group yet", ["freya", "hamza", "una", "yasmin"]],
    ]);
    assert.ok(drawn.text.includes("Only you and admins can open Coursework."));
    assert.ok(!drawn.text.includes("Not told yet"));
    assert.equal(findProps(drawn.element, "CourseworkWeekPanels").length, 0);
    assert.doesNotMatch(drawn.html, /Pangram|Best answers/);
  });

  test("everybody else is answered as on an Autumn programme, and nothing is written", async () => {
    reset();
    const before = everything();
    for (const [who, what] of PERSONAS) {
      if (who === "zach" || who === "tess") continue;
      const drawn = await draw(pages.tab, who, INTAKE_PARAMS);
      if (who === "lloyd") assert.match(drawn.text, /Only the programme’s lead and admins can open Coursework/, what);
      else if (who === "nadia" || who === "claudia") assert.match(drawn.text, /There is no programme here/, what);
      else assert.equal(drawn.to, "/dashboard", what);
      assert.ok(!drawn.text.includes("Mo Lindgren"), `${what}: somebody on the intake was named`);
    }
    assert.equal(everything(), before);
  });

  test("Autumn's tab is drawn for its own lead as before, and the intake's lead is shown no programme there", async () => {
    reset();
    const autumn = await draw(pages.tab, "claudia", { roundId: ROUND, programmeId: AGI });
    assert.equal(findProps(autumn.element, "CourseworkTable").length, 1);
    assert.ok(autumn.text.includes("Only you and admins can open Coursework."));
    assert.ok(!autumn.text.includes("Mo Lindgren"));
    assert.match((await draw(pages.tab, "tess", { roundId: ROUND, programmeId: AGI })).text, /There is no programme here/);
  });
});

// ---------------------------------------------------------------------------
// 3. One person's coursework
// ---------------------------------------------------------------------------

const person = (who, uid, week = "1") => draw(pages.person, who, { ...INTAKE_PARAMS, uid }, { week });

describe("3. one person's coursework, for an intake", () => {
  test("an admin reads Mo's week 1: Mo's words, the team's ratings, Mo's private note, Claude's draft grade line, Pangram, and the column beside", async () => {
    reset();
    const before = everything();
    const drawn = await person("zach", "mo");
    assert.equal(drawn.to, null);
    for (const said of [MO_ANSWER, MO_REFLECTION, LEAD_RATING, ADMIN_RATING, MO_PRIVATE_NOTE, "Pangram: worth a look"]) {
      assert.ok(drawn.text.includes(said), `an admin is not served ${JSON.stringify(said)}\n${drawn.text}`);
    }
    // Claude's draft grade, or the line saying it shows once the admin's own rating is saved.
    assert.ok(drawn.text.includes(REVIEW_WORDS.gradeOf(7)) || drawn.text.includes(REVIEW_WORDS.gradeAfterYourRating), "the draft grade is not drawn for an admin");
    const beside = findProps(drawn.element, "PersonBeside");
    assert.deepEqual(beside.map((props) => [props.roundId, props.programmeId, props.runId, props.viewer]), [[TERM, INTAKE, SPRING, "admin"]]);
    assert.equal(everything(), before);
  });

  test("the intake's lead reads Mo's words and the ratings, and is drawn the column of notes beside, as an Autumn programme's lead is", async () => {
    reset();
    const drawn = await person("tess", "mo");
    assert.equal(drawn.to, null);
    assert.ok(drawn.text.includes(MO_ANSWER));
    for (const said of [LEAD_RATING, ADMIN_RATING]) assert.ok(drawn.text.includes(said), `the lead is not served the team's rating ${JSON.stringify(said)}`);
    // The lead's column: the notes through the intake's own route, and no Claude or Pangram.
    assert.deepEqual(
      findProps(drawn.element, "PersonBeside").map((props) => [props.roundId, props.programmeId, props.runId, props.uid, props.viewer, props.self]),
      [[TERM, INTAKE, SPRING, "mo", "lead", false]],
    );
    assert.deepEqual(findProps(drawn.element, "PersonNotes").map((props) => props.lead), [{ roundId: TERM, programmeId: INTAKE }]);
    assert.equal(findProps(drawn.element, "PangramPanel").length, 0, "the lead is drawn Pangram");
    // Autumn's lead has it, as before.
    const autumn = await draw(pages.person, "claudia", { roundId: ROUND, programmeId: AGI, uid: "chloe" });
    assert.equal(findProps(autumn.element, "PersonBeside").length, 1);
  });

  test("the column's route sends the intake's lead the notes kept for leads and never an admins' note; an admin both; nobody else either", async () => {
    reset();
    const before = everything();
    const texts = (answer) => (answer.body?.notes ?? []).map((note) => note.text);
    // Una has two notes saved from week 1: one kept for the course's lead, one for admins alone.
    const lead = await w.call("tess", R.notesOf.GET, { ...INTAKE_PARAMS, uid: "una" });
    assert.equal(lead.status, 200, JSON.stringify(lead.body));
    assert.deepEqual(texts(lead), [LEAD_NOTE]);
    assert.ok(!JSON.stringify(lead.body).includes(ADMIN_ONLY.adminNote), "an admins' note reached the lead");
    const admin = await w.call("zach", R.notesOf.GET, { ...INTAKE_PARAMS, uid: "una" });
    assert.equal(admin.status, 200, JSON.stringify(admin.body));
    assert.deepEqual(texts(admin).sort(), [ADMIN_ONLY.adminNote, LEAD_NOTE].sort());
    // Nobody else is sent a note: the reviewer is told the notes are the lead's and admins', everybody else as no programme.
    const refused = [
      ["lloyd", 403, "Notes about the people on a programme are for its lead and admins."],
      ["nadia", 404, "There’s no programme here."],
      ["claudia", 404, "There’s no programme here."],
      ["fern", 404, "There’s no programme here."],
      ["mo", 404, "There’s no programme here."],
      [null, 401, "Not signed in"],
    ];
    for (const [who, status, error] of refused) {
      const answer = await w.call(who, R.notesOf.GET, { ...INTAKE_PARAMS, uid: "una" });
      assert.deepEqual([answer.status, answer.body], [status, { error }], String(who));
    }
    assert.equal(everything(), before, "reading the notes wrote something");
  });

  test("everybody holding a place opens; somebody who left, was taken off, gave a place back or never had one is a calm not-here", async () => {
    reset();
    for (const uid of [...HOLDERS, "fern"]) {
      const drawn = await person("tess", uid);
      assert.equal(drawn.to, null, uid);
      assert.ok(!drawn.text.includes("There’s no coursework to show here"), `${uid} is not here`);
    }
    for (const uid of ["omar", "kofi", "farah", "sam", "chloe", "amara"]) {
      const drawn = await person("tess", uid);
      assert.ok(drawn.text.includes("There’s no coursework to show here"), `${uid}:\n${drawn.text}`);
      assert.ok(drawn.text.includes("This person doesn’t hold a place on AGI Strategy or facilitate one of its groups."));
    }
  });

  test("everybody else is answered as on an Autumn programme, and nothing is written", async () => {
    reset();
    const before = everything();
    for (const [who, what] of PERSONAS) {
      if (who === "zach" || who === "tess") continue;
      const drawn = await person(who, "mo");
      if (who === "lloyd") assert.match(drawn.text, /Only the programme’s lead and admins can open Coursework/, what);
      else if (who === "nadia" || who === "claudia") assert.match(drawn.text, /There is no programme here/, what);
      else assert.equal(drawn.to, "/dashboard", what);
      assert.ok(!drawn.text.includes(MO_ANSWER), `${what} was served Mo's words`);
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 4. A week's review, its notes and Schedule an explainer
// ---------------------------------------------------------------------------

describe("4. a week's review, its notes and Schedule an explainer, for an intake", () => {
  test("the review: an admin's, with Claude's line about Mo and none about Omar, who left; the follow-up names the group's facilitator", async () => {
    reset();
    const before = everything();
    const drawn = await draw(pages.review, "zach", at());
    assert.equal(drawn.to, null);
    assert.ok(drawn.text.includes("Week 1 review"), drawn.text);
    assert.ok(drawn.text.includes(ADMIN_ONLY.hand), "Claude's line about Mo is not drawn");
    assert.ok(!drawn.text.includes("Omar's line"), "a line about somebody who left the run is drawn");
    assert.ok(drawn.text.includes("Ask Fern to have a word with Mo"), drawn.text);
    assert.equal(findProps(drawn.element, "ReviewPress").length > 0, true, "no press on the page");
    assert.equal(everything(), before);
  });

  test("the review: the intake's lead is told it is for admins, and nothing of it is drawn", async () => {
    reset();
    const drawn = await draw(pages.review, "tess", at());
    assert.ok(drawn.text.includes(LEAD_REVIEW_WORDS.title));
    assert.ok(!drawn.text.includes(ADMIN_ONLY.hand));
    assert.ok(!drawn.text.includes("Mo Lindgren"));
  });

  test("the notes: an admin is drawn Claude's draft about Mo; the intake's lead the note kept for leads, and neither the draft nor the admins' note", async () => {
    reset();
    const admin = await draw(pages.notes, "zach", at());
    assert.equal(admin.to, null);
    assert.ok(admin.text.includes(ADMIN_ONLY.draft), `an admin is not drawn the draft:\n${admin.text}`);
    const lead = await draw(pages.notes, "tess", at());
    assert.equal(lead.to, null);
    assert.ok(lead.text.includes(LEAD_NOTE), `the lead is not drawn the note kept for leads:\n${lead.text}`);
    for (const never of [ADMIN_ONLY.draft, ADMIN_ONLY.adminNote]) assert.ok(!lead.text.includes(never), `the lead is drawn ${JSON.stringify(never)}`);
  });

  test("the notes tell an intake's lead they add notes of their own on a person's page, which both person pages now give them; Autumn's words are as before", async () => {
    reset();
    const lead = await draw(pages.notes, "tess", at());
    assert.ok(lead.text.includes(WEEK_NOTES_WORDS.leadLineCourse), lead.text);
    assert.ok(lead.text.includes("Admins choose which of these notes the course’s lead reads. You can add notes of your own on a person’s page."), lead.text);
    assert.ok(lead.text.includes(WEEK_NOTES_WORDS.footCourse(1)), lead.text);
    assert.ok(lead.text.includes("Admins read it, and the course’s lead reads the notes kept for leads and can add notes of their own."), lead.text);
    // The column those words point to is drawn for the lead beside a person's coursework.
    assert.equal(findProps((await person("tess", "una")).element, "PersonBeside").length, 1);
    const admin = await draw(pages.notes, "zach", at());
    assert.ok(admin.text.includes(WEEK_NOTES_WORDS.footCourse(1)));
    // An Autumn programme's lead, word for word as before.
    const autumn = await draw(pages.notes, "claudia", { roundId: ROUND, programmeId: AGI, weekId: "w03" });
    assert.equal(autumn.to, null);
    assert.ok(autumn.text.includes(WEEK_NOTES_WORDS.leadLine), autumn.text);
    assert.ok(autumn.text.includes(WEEK_NOTES_WORDS.foot(3)), autumn.text);
  });

  test("Schedule an explainer: an admin is offered the intake's group's next session; the lead is told the review is for admins", async () => {
    reset();
    const drawn = await draw(pages.explainer, "zach", at());
    assert.equal(drawn.to, null);
    const forms = findProps(drawn.element, "ExplainerForm");
    assert.equal(forms.length, 1, drawn.text);
    assert.deepEqual(forms[0].choices.map((choice) => [choice.groupId, choice.sessionKey]), [[MONDAYS, "w02"], [SPRING_GROUP, "w02"]]);
    assert.deepEqual([forms[0].roundId, forms[0].programmeId], [TERM, INTAKE]);
    const lead = await draw(pages.explainer, "tess", at());
    assert.ok(lead.text.includes(LEAD_REVIEW_WORDS.title));
    assert.equal(findProps(lead.element, "ExplainerForm").length, 0);
  });

  test("everybody else is answered on all three as on an Autumn programme, and nothing is written", async () => {
    reset();
    const before = everything();
    for (const Page of [pages.review, pages.notes, pages.explainer]) {
      for (const [who, what] of PERSONAS) {
        if (who === "zach" || who === "tess") continue;
        const drawn = await draw(Page, who, at());
        if (who === "lloyd") assert.match(drawn.text, /Only the programme’s lead and admins can open Weeks/, what);
        else if (who === "nadia" || who === "claudia") assert.match(drawn.text, /There is no programme here/, what);
        else assert.equal(drawn.to, "/dashboard", what);
      }
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 5. What must not widen
// ---------------------------------------------------------------------------

describe("5. as the intake's lead and as a facilitator, nothing of Claude's or Pangram's, no private note but where the rule allows, and no admins' note", () => {
  const FAMILY = [
    ["the tab", pages.tab, INTAKE_PARAMS, {}],
    ["Mo's week", pages.person, { ...INTAKE_PARAMS, uid: "mo" }, { week: "1" }],
    ["Rahul's week", pages.person, { ...INTAKE_PARAMS, uid: "rahul" }, { week: "1" }],
    ["the review", pages.review, at(), {}],
    ["the notes", pages.notes, at(), {}],
    ["Schedule an explainer", pages.explainer, at(), {}],
  ];
  const TOOLS = /Pangram|Draft grade|Claude’s draft grade/;

  test("on every page of this family, drawn as Tess: nothing of either tool, no private note and no admins' note", async () => {
    reset();
    for (const [label, Page, params, searchParams] of FAMILY) {
      const page = await draw(Page, "tess", params, searchParams);
      assert.equal(page.to, null, label);
      for (const [kind, words] of Object.entries(ADMIN_ONLY)) assert.ok(!page.html.includes(words), `the lead is served the ${kind} on ${label}`);
      for (const note of [MO_PRIVATE_NOTE, RAHUL_NOTE]) assert.ok(!page.html.includes(note), `the lead is served a private note on ${label}`);
      assert.doesNotMatch(page.html, TOOLS, label);
    }
    // The lead does read Rahul's own work, as on Autumn: a facilitator holding a place is read by the lead and admins.
    assert.ok((await draw(pages.person, "tess", { ...INTAKE_PARAMS, uid: "rahul" }, { week: "1" })).text.includes(RAHUL_ANSWER));
  });

  test("a facilitator is sent away from every page of this family before anything of it loads", async () => {
    reset();
    for (const who of ["fern", "grace"]) {
      for (const [label, Page, params, searchParams] of FAMILY) {
        assert.equal((await draw(Page, who, params, searchParams)).to, "/dashboard", `${who} on ${label}`);
      }
    }
  });

  test("where Fern does read, their own group's page and Mo's week: nothing of either tool, no rating, nothing of another group", async () => {
    reset();
    const groupPage = await draw(pages.group, "fern", { runId: SPRING, groupId: SPRING_GROUP });
    assert.equal(groupPage.to, null);
    assert.ok(groupPage.text.includes("Spring Tuesdays"), groupPage.text);
    const moWeek = await draw(pages.groupPerson, "fern", { runId: SPRING, groupId: SPRING_GROUP, uid: "mo" }, { week: "1" });
    assert.equal(moWeek.to, null);
    assert.ok(moWeek.text.includes(MO_ANSWER), `Fern is not served Mo's answer, so this check could not fail:\n${moWeek.text}`);
    // A group's facilitators read its members' private notes, by the reading view's own rule, as on Autumn.
    assert.ok(moWeek.text.includes(MO_PRIVATE_NOTE), "Fern is not served the private note of somebody in their group");
    for (const [label, page] of [["the group's page", groupPage], ["Mo's week", moWeek]]) {
      for (const [kind, words] of Object.entries(ADMIN_ONLY)) assert.ok(!page.html.includes(words), `Fern is served the ${kind} on ${label}`);
      for (const rating of [LEAD_RATING, ADMIN_RATING]) assert.ok(!page.html.includes(rating), `Fern is served a rating on ${label}`);
      for (const other of [DEV_ANSWER, RAHUL_ANSWER, RAHUL_NOTE]) assert.ok(!page.html.includes(other), `Fern is served Spring Mondays' work on ${label}`);
      assert.doesNotMatch(page.html, TOOLS, label);
    }
    // Somebody in another group is not Fern's to read, by either group's address.
    for (const groupId of [SPRING_GROUP, MONDAYS]) {
      const devWeek = await draw(pages.groupPerson, "fern", { runId: SPRING, groupId, uid: "dev" }, { week: "1" });
      assert.ok(!devWeek.html.includes(DEV_ANSWER), `Fern reads Dev's week through ${groupId}`);
    }
  });

  test("Grace, who runs Spring Mondays with Rahul, reads Dev's week and never Rahul's own work or private note", async () => {
    reset();
    const devWeek = await draw(pages.groupPerson, "grace", { runId: SPRING, groupId: MONDAYS, uid: "dev" }, { week: "1" });
    assert.ok(devWeek.text.includes(DEV_ANSWER), `Grace is not served Dev's answer, so this check could not fail:\n${devWeek.text}`);
    const rahulWeek = await draw(pages.groupPerson, "grace", { runId: SPRING, groupId: MONDAYS, uid: "rahul" }, { week: "1" });
    for (const own of [RAHUL_ANSWER, RAHUL_NOTE]) assert.ok(!rahulWeek.html.includes(own), "Grace is served their co-facilitator's own work");
    for (const page of [devWeek, rahulWeek]) {
      assert.doesNotMatch(page.html, TOOLS);
      for (const [kind, words] of Object.entries(ADMIN_ONLY)) assert.ok(!page.html.includes(words), `Grace is served the ${kind}`);
    }
    // The lead and an admin read Rahul's work; only an admin Rahul's own private note.
    const admin = await draw(pages.person, "zach", { ...INTAKE_PARAMS, uid: "rahul" }, { week: "1" });
    assert.ok(admin.text.includes(RAHUL_ANSWER) && admin.text.includes(RAHUL_NOTE), admin.text);
  });

  test("an admin is served each of them, so the check above can fail", async () => {
    reset();
    const served = [
      (await person("zach", "mo")).text,
      (await draw(pages.review, "zach", at())).text,
      (await draw(pages.notes, "zach", at())).text,
    ].join("\n");
    for (const kind of ["hand", "draft"]) assert.ok(served.includes(ADMIN_ONLY[kind]), kind);
    assert.ok(served.includes(MO_PRIVATE_NOTE), "an admin is not served Mo's private note");
    // The note kept for admins is on the notes page's admin view only when it was saved from the week, as it was.
    const notes = (await draw(pages.notes, "zach", at())).text;
    assert.ok(notes.includes(ADMIN_ONLY.adminNote) || notes.includes(LEAD_NOTE), "no saved note is drawn for an admin");
    const best = await w.call("zach", R.best.GET, INTAKE_PARAMS, { query: "?week=w01" });
    assert.ok(JSON.stringify(best.body).includes(ADMIN_ONLY.bestPick));
  });

  test("no email address of anybody on the intake is on any page of this family, for an admin or the lead", async () => {
    reset();
    for (const who of ["zach", "tess"]) {
      for (const page of [
        await draw(pages.tab, who, INTAKE_PARAMS),
        await person(who, "mo"),
        await draw(pages.review, who, at()),
        await draw(pages.notes, who, at()),
        await draw(pages.explainer, who, at()),
      ]) {
        assert.doesNotMatch(page.html, /@example\.com/, who);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Every route
// ---------------------------------------------------------------------------

const BEST_ANSWER = {
  ok: true,
  value: { questions: [{ question: "Q1", picks: [{ fellow: "Fellow 1", reason: "Fellow 1 counts the lamps still lit." }] }], hard: "Nothing stood out as hard." },
  model: "claude-opus-5-5",
  usage: { inputTokens: 1, outputTokens: 1 },
};
const NOTE_ANSWER = { ok: true, value: { note: "The fellow makes a clear case for the harbour board." }, model: "claude-opus-5-5", usage: { inputTokens: 1, outputTokens: 1 } };
/** Claude refusing a review: the press still reaches Claude, and keeps each part as failed. */
const NO_REVIEW = { ok: false, reason: "Claude is busy." };

/** The hash the admin's review page hands the press. */
async function seenNow() {
  const drawn = await draw(pages.review, "zach", at());
  const presses = findProps(drawn.element, "ReviewPress");
  assert.ok(presses.length > 0, `no press on the page:\n${drawn.text}`);
  return presses[0].seen;
}

const EXPLAINER = { topic: "Base rates, again", explainerUid: "nadia", minutes: 10, sessions: [{ groupId: SPRING_GROUP, sessionKey: "w02" }] };

/**
 * Every route the five pages send, on the intake. Each is an admin's alone
 * (`canRunTerm`, asked first): `ok` is what an admin is answered with the
 * action done, each row seeded to reach it (`needs`: the review's hash, or an
 * explainer already scheduled), and `claude` what Claude answers. `mails` is
 * who an admin's press emails.
 */
const ROUTES = [
  { label: "Claude's best answers, read", handler: R.best.GET, params: INTAKE_PARAMS, query: "?week=w01", ok: 200 },
  { label: "Claude's best answers, asked", handler: R.best.POST, params: INTAKE_PARAMS, body: () => ({ weekId: "w01" }), claude: BEST_ANSWER, ok: 200, asks: 1 },
  { label: "who a week's Pangram check would send", handler: R.pangramWeek.GET, params: INTAKE_PARAMS, query: "?week=w01", ok: 200 },
  { label: "Pangram on Mo, read", handler: R.pangramPerson.GET, params: { ...INTAKE_PARAMS, uid: "mo" }, ok: 200 },
  { label: "Pangram on Mo, checked", handler: R.pangramPerson.POST, params: { ...INTAKE_PARAMS, uid: "mo" }, body: () => ({ weekId: "w01" }), ok: 200 },
  { label: "Review with Claude", handler: R.review.POST, params: at(), needs: "seen", body: (ctx) => ({ seen: ctx.seen }), claude: NO_REVIEW, ok: 200, asks: 3 },
  { label: "Ask Fern to have a word with Mo", handler: R.followUp.POST, params: at(), body: () => ({ uid: "mo" }), ok: 200, mails: ["fern@example.com"] },
  { label: "Schedule an explainer", handler: R.schedule.POST, params: at(), body: () => EXPLAINER, ok: 200, mails: ["nadia@example.com"] },
  { label: "Cancel an explainer", handler: R.cancel.DELETE, params: INTAKE_PARAMS, needs: "explainer", ok: 200 },
  { label: "Draft Mo's note again", handler: R.draft.POST, params: at(), body: () => ({ uid: "mo", again: true }), claude: NOTE_ANSWER, ok: 200, asks: 1 },
  { label: "Save Mo's note", handler: R.save.POST, params: { ...at(), uid: "mo" }, body: () => ({ text: "Mo makes a clear case.", audience: "leads" }), ok: 200 },
  { label: "Discard Mo's draft", handler: R.discard.DELETE, params: { ...at(), uid: "mo" }, ok: 200 },
];

/** A fresh world for one request, with what the row needs made first. */
async function prepared(row) {
  reset();
  const ctx = {};
  if (row.needs === "seen") ctx.seen = await seenNow();
  if (row.needs === "explainer") {
    const scheduled = await w.call("zach", R.schedule.POST, at(), { body: EXPLAINER });
    assert.equal(scheduled.status, 200, JSON.stringify(scheduled.body));
    ctx.explainerId = scheduled.body.explainerId;
  }
  world.mail.length = 0;
  globalThis.__cwiClaude.asked = [];
  if (row.claude) globalThis.__cwiClaude.answer = row.claude;
  const params = row.needs === "explainer" ? { ...row.params, explainerId: ctx.explainerId } : row.params;
  return { params, body: row.body ? row.body(ctx) : undefined, query: row.query ?? "" };
}

describe("6. every route the pages send, on the intake", () => {
  for (const row of ROUTES) {
    test(`${row.label} (${row.handler.name}): done for an admin; refused for everybody else, who changes and sends nothing`, async () => {
      for (const [who, what] of PERSONAS) {
        const { params, body, query } = await prepared(row);
        const before = everything();
        const answer = await w.call(who, row.handler, params, { body, query });
        if (who === "zach") {
          assert.equal(answer.status, row.ok, `${what}: ${JSON.stringify(answer.body)}`);
          assert.deepEqual(world.mail.map((message) => message.to), row.mails ?? [], `${what}: who was emailed`);
          assert.equal(globalThis.__cwiClaude.asked.length, row.asks ?? 0, `${what}: how often Claude was asked`);
        } else {
          assert.equal(answer.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
          assert.equal(world.mail.length, 0, `${what}: a refusal emailed somebody`);
          assert.equal(globalThis.__cwiClaude.asked.length, 0, `${what}: a refusal asked Claude`);
        }
      }
    });
  }

  test("a view-as session is refused every write first, and nothing is written, sent or asked", async () => {
    for (const row of ROUTES) {
      if (row.handler.name === "GET") continue;
      const { params, body, query } = await prepared(row);
      const before = everything();
      const answer = await w.call("zach", row.handler, params, { body, query, viewAs: true });
      assert.equal(answer.status, 403, `${row.label} (${row.handler.name})`);
      assert.equal(everything(), before, row.label);
      assert.equal(world.mail.length, 0, row.label);
      assert.equal(globalThis.__cwiClaude.asked.length, 0, row.label);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. What is sent, who is emailed, and where it lands
// ---------------------------------------------------------------------------

/** The paths that differ between two readings of the store. */
function changed(before, after) {
  const read = (text) => new Map(JSON.parse(text));
  const was = read(before);
  const now = read(after);
  return [...new Set([...was.keys(), ...now.keys()])].filter((path) => JSON.stringify(was.get(path)) !== JSON.stringify(now.get(path))).sort();
}

describe("7. what is sent, who is emailed, and where each write lands", () => {
  test("Claude is sent the intake's people's work alone: Mo's and Dev's, never Rahul's, who facilitates, nor Omar's, who left, nor a name", async () => {
    reset();
    // Claude picks both fellows on every question: by uid, Dev is Fellow 1 and Mo Fellow 2. A pick is kept only
    // where that fellow answered, so Dev is picked back on the written answer alone.
    const bothOnEvery = Array.from({ length: 9 }, (_, index) => ({
      question: `Q${index + 1}`,
      picks: [{ fellow: "Fellow 1", reason: "Fellow 1 names who gains." }, { fellow: "Fellow 2", reason: "Fellow 2 counts the cost." }],
    }));
    globalThis.__cwiClaude.answer = { ...BEST_ANSWER, value: { questions: bothOnEvery, hard: "Nothing stood out as hard." } };
    const asked = await w.call("zach", R.best.POST, INTAKE_PARAMS, { body: { weekId: "w01" } });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const [{ message }] = globalThis.__cwiClaude.asked;
    assert.ok(message.includes(MO_REFLECTION), "Mo's reflection was not sent");
    assert.ok(message.includes(MO_ANSWER), "Mo's written answer was not sent, so the checks below could not fail");
    // Dev's seat is Dev's place, and Dev facilitates nothing: Dev's work goes with everybody's.
    assert.ok(message.includes(DEV_ANSWER), "Dev holds a place on the intake and agreed, and Dev's answer was not sent");
    // Rahul facilitates the group they hold a place in, and Omar left the run: neither's work goes, though both agreed
    // and both answers are on the run.
    for (const never of [RAHUL_ANSWER, OMAR_ANSWER]) assert.ok(!message.includes(never), `Claude was sent ${JSON.stringify(never)}`);
    assert.doesNotMatch(message, /Mo Lindgren|Lindgren|Dev Patel|Patel|Omar|Haddad|Rahul|@example\.com/);
    // The answer names back the two whose work went, each holding a place, and nobody else: both on the written answer.
    const questions = asked.body.result.questions;
    const written = questions.find((question) => question.text === "Who should pay for the lamp oil, and why?");
    assert.ok(written, JSON.stringify(questions));
    assert.deepEqual(written.picks.map((pick) => [pick.uid, pick.name]), [
      ["dev", "Dev Patel"],
      ["mo", "Mo Lindgren"],
    ]);
    assert.deepEqual([...new Set(questions.flatMap((question) => question.picks.map((pick) => pick.uid)))].sort(), ["dev", "mo"]);
  });

  test("a stored pick for somebody who left is never named, and Pangram's week counts the intake's people", async () => {
    reset();
    const best = await w.call("zach", R.best.GET, INTAKE_PARAMS, { query: "?week=w01" });
    assert.deepEqual(best.body.result.questions[0].picks.map((pick) => [pick.uid, pick.name]), [["mo", "Mo Lindgren"]]);
    const plan = await w.call("zach", R.pangramWeek.GET, INTAKE_PARAMS, { query: "?week=w01" });
    assert.deepEqual(plan.body.people, [{ uid: "mo", answers: 1 }]);
    // Pangram on somebody who left the run is a person not on it.
    assert.equal((await w.call("zach", R.pangramPerson.GET, { ...INTAKE_PARAMS, uid: "omar" })).status, 404);
  });

  test("the follow-up emails Mo's group's one facilitator, and says so; none for somebody who holds no place", async () => {
    reset();
    const before = everything();
    const asked = await w.call("zach", R.followUp.POST, at(), { body: { uid: "mo" } });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.equal(asked.body.emailed, 1);
    assert.deepEqual(world.mail.map((message) => message.to), ["fern@example.com"]);
    const paths = changed(before, everything());
    assert.deepEqual(paths.map((path) => path.split("/")[0]), ["tasks"]);
    const task = world.db.read(paths[0]);
    assert.equal(task.sourceRef.cohortId, SPRING);
    assert.deepEqual(task.completerUids, ["fern"]);
    // Omar left the run, so nobody is asked to have a word with them, though Omar's seat still names Spring Tuesdays.
    world.mail.length = 0;
    const refused = everything();
    assert.equal((await w.call("zach", R.followUp.POST, at(), { body: { uid: "omar" } })).status, 404);
    // Nor about Rahul, who facilitates the group, nor anybody else who holds no place: taken off, gave a place back,
    // told not this time, never sent an application, or a seat on Autumn's run alone.
    for (const uid of ["rahul", "kofi", "farah", "sam", "chloe", "amara"]) {
      assert.equal((await w.call("zach", R.followUp.POST, at(), { body: { uid } })).status, 404, uid);
    }
    assert.equal(world.mail.length, 0);
    assert.equal(everything(), refused, "a refused follow-up wrote something");
  });

  test("a follow-up about Dev, whose seat is Dev's place, emails Spring Mondays' facilitators and nobody else", async () => {
    reset();
    const before = everything();
    const asked = await w.call("zach", R.followUp.POST, at(), { body: { uid: "dev" } });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    // The group Dev sits in, read on the server: Grace and Rahul run it. Never Fern, whose group is another, nor Dev.
    assert.deepEqual(world.mail.map((message) => message.to).sort(), ["grace@example.com", "rahul@example.com"]);
    assert.equal(asked.body.emailed, 2);
    const paths = changed(before, everything());
    assert.deepEqual(paths.map((path) => path.split("/")[0]), ["tasks"]);
    const task = world.db.read(paths[0]);
    assert.equal(task.sourceRef.cohortId, SPRING);
    assert.deepEqual([...task.completerUids].sort(), ["grace", "rahul"]);
  });

  test("an explainer emails whoever explains and nobody in the group; cancelling it emails nobody; both on the intake's run", async () => {
    reset();
    const before = everything();
    const scheduled = await w.call("zach", R.schedule.POST, at(), { body: EXPLAINER });
    assert.equal(scheduled.status, 200, JSON.stringify(scheduled.body));
    assert.deepEqual([scheduled.body.tasks, scheduled.body.emailed], [1, 1]);
    assert.deepEqual(world.mail.map((message) => message.to), ["nadia@example.com"]);
    const explainer = world.db.read(`courseExplainers/${scheduled.body.explainerId}`);
    assert.equal(explainer.runId, SPRING);
    assert.ok(changed(before, everything()).every((path) => path.startsWith("courseExplainers/") || path.startsWith("tasks/")));
    world.mail.length = 0;
    const cancelled = await w.call("zach", R.cancel.DELETE, { ...INTAKE_PARAMS, explainerId: scheduled.body.explainerId });
    assert.equal(cancelled.status, 200);
    assert.equal(world.mail.length, 0);
    // Autumn's programme cannot cancel the intake's explainer, nor reach it as its own.
    assert.equal((await w.call("zach", R.cancel.DELETE, { roundId: ROUND, programmeId: AGI, explainerId: scheduled.body.explainerId })).status, 404);
  });

  test("a note saved from the week is kept from the intake's run, about Mo, and the draft goes", async () => {
    reset();
    const before = everything();
    const saved = await w.call("zach", R.save.POST, { ...at(), uid: "mo" }, { body: { text: "Mo makes a clear case.", audience: "leads" } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const note = world.db.read(`memberNotes/${saved.body.id}`);
    assert.deepEqual([note.uid, note.runId, note.weekId, note.audience], ["mo", SPRING, "w01", "leads"]);
    assert.equal(world.db.read(`courseNoteDrafts/${SPRING}__w01__mo`), undefined);
    assert.deepEqual(changed(before, everything()), [`courseNoteDrafts/${SPRING}__w01__mo`, `memberNotes/${saved.body.id}`].sort());
    // Somebody who left the run has no note to save, and nothing is written.
    const left = everything();
    assert.equal((await w.call("zach", R.save.POST, { ...at(), uid: "omar" }, { body: { text: "Omar.", audience: "leads" } })).status, 404);
    assert.equal(everything(), left);
  });

  test("every write for the intake leaves everything of Autumn's as it was", async () => {
    const autumnOf = () =>
      JSON.stringify(
        world.db
          .paths()
          .filter((path) => !path.includes(SPRING) && !path.startsWith("tasks/") && !path.startsWith("memberNotes/") && !path.startsWith("courseExplainers/"))
          .sort()
          .map((path) => [path, world.db.read(path)]),
      );
    for (const row of ROUTES) {
      if (row.handler.name === "GET") continue;
      const { params, body, query } = await prepared(row);
      const before = autumnOf();
      const answer = await w.call("zach", row.handler, params, { body, query });
      assert.equal(answer.status, row.ok, `${row.label}: ${JSON.stringify(answer.body)}`);
      assert.equal(autumnOf(), before, `${row.label} changed something of Autumn's`);
    }
  });
});

// ---------------------------------------------------------------------------
// 8. The Attendance tab
// ---------------------------------------------------------------------------

/**
 * Who has a People row on the intake: everybody it sent a place or an
 * invitation, whatever became of it, and Dev, whose seat on its run is the
 * place. Never Sam or Chloe, who hold none and have no seat on it, nor a
 * facilitator holding no place.
 */
const PARTICIPANTS = ["dev", "farah", "freya", "hamza", "kofi", "mo", "omar", "rahul", "una", "yasmin"];

describe("8. the Attendance tab, for an intake", () => {
  test("an admin: the intake's run's register, every participant's name opening their page, and the notes' line naming the intake's lead", async () => {
    reset();
    const before = everything();
    const drawn = await draw(w.pages.attendance, "zach", INTAKE_PARAMS);
    assert.equal(drawn.to, null);
    const [grid] = findProps(drawn.element, "ProgrammeAttendance");
    assert.ok(grid, drawn.text);
    assert.deepEqual([grid.roundId, grid.programmeId], [TERM, INTAKE]);
    // Omar left before week 1's session, so no register holds them.
    assert.deepEqual(grid.model.groups.map((group) => [group.name, group.people.map((person) => person.uid).sort()]), [
      ["Spring Mondays", ["dev", "rahul"]],
      ["Spring Tuesdays", ["hamza", "mo"]],
    ]);
    assert.deepEqual(Object.keys(grid.personHrefs).sort(), PARTICIPANTS);
    assert.equal(grid.personHrefs.mo, `${INTAKE_PATH}/people/mo`);
    assert.ok(drawn.text.includes(GROUP_NOTE), "the facilitators' note is not drawn");
    assert.ok(drawn.text.includes("Only Spring Tuesdays’s facilitators, Tess and admins see these."), drawn.text);
    assert.ok(!drawn.html.includes(AUTUMN_PATH), "a link into Autumn's programme");
    assert.equal(everything(), before, "drawing the tab wrote something");
  });

  test("the group's week and the written answers card lead into the intake's own two pages, which open for its lead and an admin; Autumn's keep theirs", async () => {
    reset();
    for (const who of ["zach", "tess"]) {
      const drawn = await draw(w.pages.attendance, who, INTAKE_PARAMS);
      const weeks = findProps(drawn.element, "GroupWeeksCard");
      const written = findProps(drawn.element, "LeadWrittenAnswersCard");
      assert.equal(weeks.length, 1, `${who}: the group's week card is not drawn`);
      assert.equal(written.length, 1, `${who}: the written answers card is not drawn`);
      // A group's week, for each of the run's groups, as the cards draw them on a programme.
      assert.deepEqual(
        weeks[0].groups.map((group) => group.href).sort(),
        [MONDAYS, SPRING_GROUP].map((id) => `${INTAKE_PATH}/week?group=${encodeURIComponent(id)}`).sort(),
        who,
      );
      const questionHrefs = written[0].groups.map((group) => group.href);
      assert.ok(questionHrefs.length === 2 && questionHrefs.every((href) => href.startsWith(`${INTAKE_PATH}/question?group=`)), `${who}: ${JSON.stringify(questionHrefs)}`);
      // Each leads to a page that opens for the reader, on the intake's own run.
      for (const href of [...weeks[0].groups.map((group) => group.href), ...questionHrefs]) {
        const [path, query] = href.slice(INTAKE_PATH.length + 1).split("?");
        const page = await draw(path === "week" ? pages.groupWeek : pages.question, who, INTAKE_PARAMS, Object.fromEntries(new URLSearchParams(query)));
        assert.equal(page.to, null, `${who}: ${href}`);
        assert.ok(!page.text.includes("There is no programme here"), `${who}: ${href} says there is no programme here`);
        assert.ok(!page.text.includes("Only the programme’s lead and admins"), `${who}: ${href} refuses them`);
      }
    }
    // Nobody the Attendance tab refuses is drawn either card: the reviewer is sent to Review, the lead of another course is shown no programme.
    for (const who of ["lloyd", "nadia", "claudia"]) {
      const drawn = await draw(w.pages.attendance, who, INTAKE_PARAMS);
      assert.equal(findProps(drawn.element, "GroupWeeksCard").length + findProps(drawn.element, "LeadWrittenAnswersCard").length, 0, who);
      assert.doesNotMatch(drawn.html, /\/week\?group=|\/question\?group=/, who);
    }
    const autumn = await draw(w.pages.attendance, "claudia", { roundId: ROUND, programmeId: AGI });
    const autumnHrefs = [...findProps(autumn.element, "GroupWeeksCard")[0].groups, ...findProps(autumn.element, "LeadWrittenAnswersCard")[0].groups].map((group) => group.href);
    assert.ok(autumnHrefs.length > 0 && autumnHrefs.every((href) => typeof href === "string" && href.startsWith(AUTUMN_PATH)), JSON.stringify(autumnHrefs));
  });

  test("a group whose people have not been told says so without naming Publish on an intake; Autumn's says Publish as before", async () => {
    reset();
    // The page's own props, with its first group's people taken out as untold: the words the grid draws then.
    const said = async (who, params) => {
      const [grid] = findProps((await draw(w.pages.attendance, who, params)).element, "ProgrammeAttendance");
      assert.ok(grid, `${who}: no grid`);
      const [first] = grid.model.groups;
      const html = renderToStaticMarkup(createElement(ProgrammeAttendance, { ...grid, model: { ...grid.model, groups: [{ ...first, people: [], notYetTold: true }] } }));
      return { perCourse: grid.perCourse, text: html.replace(/<[^>]+>/g, " ") };
    };
    const intake = await said("tess", INTAKE_PARAMS);
    assert.equal(intake.perCourse, true);
    assert.ok(intake.text.includes("Nobody in this group has been told their group yet, so the register is empty until they are."), intake.text);
    assert.ok(!intake.text.includes("Publish"));
    const autumn = await said("claudia", { roundId: ROUND, programmeId: AGI });
    assert.equal(autumn.perCourse, false);
    assert.ok(autumn.text.includes("so the register is empty until Publish tells them."), autumn.text);
  });

  test("a reviewer is sent back to the intake's Review tab, and on Autumn to its applications as before", async () => {
    reset();
    for (const [Page, params] of [
      [w.pages.attendance, INTAKE_PARAMS],
      [pages.tab, INTAKE_PARAMS],
      [pages.person, { ...INTAKE_PARAMS, uid: "mo" }],
    ]) {
      const drawn = await draw(Page, "lloyd", params);
      assert.match(drawn.html, new RegExp(`href="${INTAKE_PATH}/review"`), drawn.html);
      assert.ok(drawn.text.includes("Go to Review"));
      assert.ok(!drawn.html.includes(`${INTAKE_PATH}/applications`));
    }
    const autumn = await draw(w.pages.attendance, "lloyd", { roundId: ROUND, programmeId: AGI });
    assert.match(autumn.html, new RegExp(`href="${AUTUMN_PATH}/applications"`));
    assert.ok(autumn.text.includes("Go to applications"));
  });

  test("the intake's lead: the people Publish has told, the same names opening their page, and the line saying so to them", async () => {
    reset();
    const drawn = await draw(w.pages.attendance, "tess", INTAKE_PARAMS);
    const [grid] = findProps(drawn.element, "ProgrammeAttendance");
    assert.ok(grid, drawn.text);
    const people = grid.model.groups.flatMap((group) => group.people.map((person) => person.uid));
    assert.ok(people.includes("mo"));
    assert.ok(!people.includes("hamza"), "the lead is shown somebody Publish has not told");
    assert.deepEqual(Object.keys(grid.personHrefs).sort(), PARTICIPANTS);
    assert.ok(drawn.text.includes("Only Spring Tuesdays’s facilitators, you and admins see these."), drawn.text);
    assert.doesNotMatch(drawn.html, /@example\.com/);
  });

  test("everybody else is answered as on an Autumn programme, and nothing is written", async () => {
    reset();
    const before = everything();
    for (const [who, what] of PERSONAS) {
      if (who === "zach" || who === "tess") continue;
      const drawn = await draw(w.pages.attendance, who, INTAKE_PARAMS);
      if (who === "lloyd") assert.match(drawn.text, /Only the programme’s lead and admins can open Attendance/, what);
      else if (who === "nadia" || who === "claudia") assert.match(drawn.text, /There is no programme here/, what);
      else assert.equal(drawn.to, "/dashboard", what);
      assert.ok(!drawn.text.includes(GROUP_NOTE), `${what} was served the facilitators' note`);
    }
    assert.equal(everything(), before);
  });

  test("Autumn's tab is drawn for its own lead as before: its own register and its People rows, nobody of Spring's", async () => {
    reset();
    const drawn = await draw(w.pages.attendance, "claudia", { roundId: ROUND, programmeId: AGI });
    const [grid] = findProps(drawn.element, "ProgrammeAttendance");
    assert.ok(grid.model.groups.length > 1);
    assert.ok(Object.keys(grid.personHrefs).includes("amara"));
    assert.ok(!Object.keys(grid.personHrefs).some((uid) => ["mo", "freya", "yasmin"].includes(uid)));
    assert.match((await draw(w.pages.attendance, "tess", { roundId: ROUND, programmeId: AGI })).text, /There is no programme here/);
  });
});

// ---------------------------------------------------------------------------
// 9. The Attendance tab's routes
// ---------------------------------------------------------------------------

const REMIND_FERN = { groupId: SPRING_GROUP, sessionKey: "w01", emails: 1 };

/**
 * One press of "Download CSV" as `who`: the file as text, or the refusal. A
 * file is a real Response, read as the Attendance suite reads one.
 */
async function download(who, params = INTAKE_PARAMS, { viewAs = false } = {}) {
  world.user = w.sessionOf(who);
  world.viewAs = viewAs;
  try {
    const res = await R.attendanceCsv.POST(new Request("https://naisi.invalid/api", { method: "POST" }), { params: Promise.resolve(params) });
    if (res instanceof Response) return { status: res.status, body: await res.text() };
    return { status: res.status, body: structuredClone(res.body) };
  } finally {
    world.user = null;
    world.viewAs = false;
  }
}

/** The routes the Attendance tab and the Overview send, on the intake: the lead's and an admin's, each reaching its action. */
const ATTENDANCE_ROUTES = [
  { label: "Download CSV", handler: R.attendanceCsv.POST, press: (who, options) => download(who, INTAKE_PARAMS, options), ok: 200 },
  {
    label: "Remind Fern",
    handler: R.remind.POST,
    press: (who, options = {}) => w.call(who, R.remind.POST, INTAKE_PARAMS, { body: REMIND_FERN, ...options }),
    ok: 200,
    mails: ["fern@example.com"],
  },
];

describe("9. the Attendance tab's routes, on the intake", () => {
  for (const row of ATTENDANCE_ROUTES) {
    test(`${row.label} (${row.handler.name}): done for the intake's lead and an admin; refused for everybody else, who changes and sends nothing`, async () => {
      for (const [who, what] of PERSONAS) {
        reset();
        const before = everything();
        const answer = await row.press(who);
        if (who === "zach" || who === "tess") {
          assert.equal(answer.status, row.ok, `${what}: ${JSON.stringify(answer.body)}`);
          assert.deepEqual(world.mail.map((message) => message.to), row.mails ?? [], `${what}: who was emailed`);
        } else {
          assert.equal(answer.status, who === null ? 401 : who === "lloyd" ? 403 : 404, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
          assert.equal(world.mail.length, 0, `${what}: a refusal emailed somebody`);
        }
      }
    });
  }

  test("a view-as session is refused both first, and nothing is written or sent", async () => {
    for (const row of ATTENDANCE_ROUTES) {
      reset();
      const before = everything();
      const answer = await row.press("zach", { viewAs: true });
      assert.equal(answer.status, 403, row.label);
      assert.equal(everything(), before, row.label);
      assert.equal(world.mail.length, 0, row.label);
    }
  });

  test("the CSV is the intake's run's register, logged against that run, and holds no address", async () => {
    reset();
    const before = everything();
    const answer = await download("tess");
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const csv = answer.body;
    assert.ok(csv.includes("Mo Lindgren"), csv);
    assert.doesNotMatch(csv, /@example\.com|Amara/);
    // The lead's file leaves out Hamza, placed and not told yet.
    assert.ok(!csv.includes("Hamza"), "the lead's file holds somebody Publish has not told");
    const logged = changed(before, everything());
    assert.equal(logged.length, 1);
    assert.ok(logged[0].startsWith("dataExports/"), logged[0]);
    assert.equal(world.db.read(logged[0]).scope.runId, SPRING);
    // An admin's file has Hamza: everybody placed.
    assert.ok((await download("zach")).body.includes("Hamza Qureshi"), "an admin's file leaves out somebody placed");
  });

  test("the reminder emails the group's one facilitator and nobody else, by the count the button showed; a wrong count sends nothing", async () => {
    reset();
    const before = everything();
    const stale = await w.call("tess", R.remind.POST, INTAKE_PARAMS, { body: { ...REMIND_FERN, emails: 2 } });
    assert.equal(stale.status, 409, JSON.stringify(stale.body));
    assert.equal(world.mail.length, 0);
    assert.equal(everything(), before);
    const sent = await w.call("tess", R.remind.POST, INTAKE_PARAMS, { body: REMIND_FERN });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.deepEqual(world.mail.map((message) => message.to), ["fern@example.com"]);
    // A group of Autumn's run is not the intake's, and Autumn's programme cannot reach the intake's group.
    assert.equal((await w.call("zach", R.remind.POST, INTAKE_PARAMS, { body: { groupId: "agi-autumn-2026-mondays__grp00004", sessionKey: "w03", emails: 1 } })).status, 404);
    assert.equal((await w.call("claudia", R.remind.POST, { roundId: ROUND, programmeId: AGI }, { body: REMIND_FERN })).status, 404);
  });
});
