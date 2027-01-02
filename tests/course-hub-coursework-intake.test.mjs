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
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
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

/** The grid's rows, by section, in the order drawn (an intake's tab draws the grid, never the table). */
function rowNames(drawn) {
  assert.equal(findProps(drawn.element, "CourseworkTable").length, 0, "an intake's tab drew the combined form's table");
  const grids = findProps(drawn.element, "CourseworkGrid");
  assert.equal(grids.length, 1, `no grid:\n${drawn.text}`);
  return grids[0].view.sections.map((section) => [section.title, section.rows.map((row) => row.uid)]);
}

/** The grid's view, as the page handed it. */
function gridOf(drawn) {
  const grids = findProps(drawn.element, "CourseworkGrid");
  assert.equal(grids.length, 1, `no grid:\n${drawn.text}`);
  return grids[0].view;
}

describe("2. the Coursework tab, for an intake", () => {
  test("an admin: the grid, each group's facilitators first, Mo and Hamza (not told yet) in Spring Tuesdays, everybody else holding a place in no group", async () => {
    reset();
    const before = everything();
    const drawn = await draw(pages.tab, "zach", INTAKE_PARAMS);
    assert.equal(drawn.to, null);
    assert.deepEqual(rowNames(drawn), [
      ["Spring Mondays", ["grace", "rahul", "dev"]],
      ["Spring Tuesdays", ["fern", "hamza", "mo"]],
      ["Not in a group yet", ["freya", "una", "yasmin"]],
    ]);
    const view = gridOf(drawn);
    assert.ok(view.sections[1].rows.find((row) => row.uid === "hamza").marks.includes("Not told yet"), "an admin is told Hamza has not been told");
    assert.deepEqual(view.sections[0].rows.find((row) => row.uid === "rahul").marks, ["Facilitator"]);
    // Each name opens the person's page; a cell opens the reading view only for somebody whose work an admin reads.
    const named = (uid) => new RegExp(`href="${INTAKE_PATH}/(people|coursework)/${uid}"`).test(drawn.html);
    for (const uid of ["dev", "hamza", "mo", "rahul", "fern", "grace"]) assert.ok(named(uid), `no way to ${uid}`);
    const opens = (uid) => drawn.html.includes(`href="${INTAKE_PATH}/coursework/${uid}?week=1"`);
    for (const uid of ["dev", "hamza", "mo", "rahul", "fern", "grace"]) assert.ok(opens(uid), `no way into ${uid}'s week`);
    for (const uid of ["omar", "kofi", "farah", "sam", "chloe"]) assert.ok(!named(uid) && !drawn.html.includes(`/coursework/${uid}?`), uid);
    // No list of what waits under the grid: the reading view keeps that list.
    assert.doesNotMatch(drawn.text, /Waiting for feedback, oldest first/);
    // Under the grid, for an admin alone: Claude's best answers and Pangram, asked of the intake's own routes.
    const panels = findProps(drawn.element, "CourseworkWeekPanels");
    assert.equal(panels.length, 1);
    assert.deepEqual([panels[0].roundId, panels[0].programmeId, panels[0].viewer], [TERM, INTAKE, "admin"]);
    assert.ok(!drawn.html.includes(AUTUMN_PATH), "a link into Autumn's programme");
    assert.equal(everything(), before, "drawing the tab wrote something");
  });

  test("the intake's lead: the same people, Hamza not in a group yet and not read by the lead, and no panel under the grid", async () => {
    reset();
    const drawn = await draw(pages.tab, "tess", INTAKE_PARAMS);
    assert.deepEqual(rowNames(drawn), [
      ["Spring Mondays", ["grace", "rahul", "dev"]],
      ["Spring Tuesdays", ["fern", "mo"]],
      ["Not in a group yet", ["freya", "hamza", "una", "yasmin"]],
    ]);
    assert.ok(!drawn.text.includes("Not told yet"));
    const hamza = gridOf(drawn).sections[2].rows.find((row) => row.uid === "hamza");
    assert.ok(hamza.cells.every((cell) => cell.href === null), "the lead was offered the week of somebody not told their group");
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
    // The term's kind chooses what is drawn: a combined form's programme keeps its table, and is never drawn the grid.
    assert.equal(findProps(autumn.element, "CourseworkTable").length, 1);
    assert.equal(findProps(autumn.element, "CourseworkGrid").length, 0);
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

describe("8. the Attendance tab, for an intake", () => {
  // CHANGED ON PURPOSE (December 2026): an intake's Attendance address forwards its lead and admins to its Sessions tab,
  // which lists the run's people by the one rule of who is due where and draws the Attendance tab's cards under it. The
  // old grid, and the links from its names, are a combined form's alone now.
  test("an admin: Attendance's address forwards to Sessions, which lists the intake's run's people, and the notes' line naming the intake's lead", async () => {
    reset();
    const before = everything();
    assert.equal((await draw(w.pages.attendance, "zach", INTAKE_PARAMS)).to, `${INTAKE_PATH}/sessions`);
    const drawn = await draw(w.pages.sessions, "zach", INTAKE_PARAMS);
    assert.equal(drawn.to, null);
    const [tab] = findProps(drawn.element, "SessionsTab");
    assert.ok(tab, drawn.text);
    assert.equal(tab.base, INTAKE_PATH);
    // Omar left before week 1's session; nobody who left is a row.
    assert.deepEqual(
      tab.model.groups.map((group) => [group.name, tab.model.people.filter((person) => person.groupId === group.id).map((person) => person.uid).sort()]),
      [
        ["Spring Mondays", ["dev", "rahul"]],
        ["Spring Tuesdays", ["hamza", "mo"]],
      ],
    );
    assert.ok(drawn.text.includes(GROUP_NOTE), "the facilitators' note is not drawn");
    assert.ok(drawn.text.includes("Only Spring Tuesdays’s facilitators, Tess and admins see these."), drawn.text);
    assert.ok(!drawn.html.includes(AUTUMN_PATH), "a link into Autumn's programme");
    assert.equal(everything(), before, "drawing the tab wrote something");
  });

  test("the group's week and the written answers card lead into the intake's own two pages, which open for its lead and an admin; Autumn's keep theirs", async () => {
    reset();
    for (const who of ["zach", "tess"]) {
      // CHANGED ON PURPOSE (December 2026): the cards are drawn under the intake's Sessions tab.
      const drawn = await draw(w.pages.sessions, who, INTAKE_PARAMS);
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
    for (const [who, Page] of ["lloyd", "nadia", "claudia"].flatMap((each) => [[each, w.pages.attendance], [each, w.pages.sessions]])) {
      const drawn = await draw(Page, who, INTAKE_PARAMS);
      assert.equal(drawn.to, null, who);
      assert.equal(findProps(drawn.element, "GroupWeeksCard").length + findProps(drawn.element, "LeadWrittenAnswersCard").length, 0, who);
      assert.doesNotMatch(drawn.html, /\/week\?group=|\/question\?group=/, who);
    }
    const autumn = await draw(w.pages.attendance, "claudia", { roundId: ROUND, programmeId: AGI });
    const autumnHrefs = [...findProps(autumn.element, "GroupWeeksCard")[0].groups, ...findProps(autumn.element, "LeadWrittenAnswersCard")[0].groups].map((group) => group.href);
    assert.ok(autumnHrefs.length > 0 && autumnHrefs.every((href) => typeof href === "string" && href.startsWith(AUTUMN_PATH)), JSON.stringify(autumnHrefs));
  });

  // CHANGED ON PURPOSE (December 2026): an intake's lead no longer reaches the grid (Attendance's address forwards them to
  // Sessions, which counts only the people told, held below, and says so in the intake's words); Autumn's grid says
  // Publish as before.
  test("a group whose people have not been told: an intake's lead is sent to Sessions, which says so without naming Publish; Autumn's says Publish as before", async () => {
    reset();
    assert.equal((await draw(w.pages.attendance, "tess", INTAKE_PARAMS)).to, `${INTAKE_PATH}/sessions`);
    // The page's own props, with its first group's people taken out as untold: the words the grid draws then.
    const said = async (who, params) => {
      const [grid] = findProps((await draw(w.pages.attendance, who, params)).element, "ProgrammeAttendance");
      assert.ok(grid, `${who}: no grid`);
      const [first] = grid.model.groups;
      const html = renderToStaticMarkup(createElement(ProgrammeAttendance, { ...grid, model: { ...grid.model, groups: [{ ...first, people: [], notYetTold: true }] } }));
      return { perCourse: grid.perCourse, text: html.replace(/<[^>]+>/g, " ") };
    };
    const autumn = await said("claudia", { roundId: ROUND, programmeId: AGI });
    assert.equal(autumn.perCourse, false);
    assert.ok(autumn.text.includes("so the register is empty until Publish tells them."), autumn.text);
    // On the intake's Sessions tab, with nobody in Spring Tuesdays told yet (Mo's group not sent either): the lead reads
    // the intake's own sentence, which never names Publish.
    world.db.poke(`courseEnrolments/${SPRING}__mo`, { allocatedEmailAt: null });
    const intake = await draw(w.pages.sessions, "tess", INTAKE_PARAMS);
    assert.ok(intake.text.includes("Nobody in this group has been told their group yet, so the register is empty until they are."), intake.text);
    assert.ok(!intake.text.includes("Publish"));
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

  // CHANGED ON PURPOSE (December 2026): drawn on the intake's Sessions tab, whose names are not links.
  test("the intake's lead: the people Publish has told, and the line saying so to them", async () => {
    reset();
    const drawn = await draw(w.pages.sessions, "tess", INTAKE_PARAMS);
    const [tab] = findProps(drawn.element, "SessionsTab");
    assert.ok(tab, drawn.text);
    const people = tab.model.people.map((person) => person.uid);
    assert.ok(people.includes("mo"));
    assert.ok(!people.includes("hamza"), "the lead is shown somebody Publish has not told");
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

// ---------------------------------------------------------------------------
// 10. An intake's Coursework grid and Home's "Work to read"
// ---------------------------------------------------------------------------

const { loadWorkToRead } = await w.loadTs(join("lib", "courses", "coursework", "gridLoad.ts"));
const { default: WorkToRead } = await w.loadTs(join("features", "applications", "intakeHome", "WorkToRead.tsx"));

/** Tue 9 Feb 2027 at 7pm: Spring Mondays met for week 1 last night; Spring Tuesdays is meeting now. */
const TUESDAY_IN_SESSION = "2027-02-09T19:00:00Z";
/** After both of week 1's sessions, before anybody on the team reads anything. */
const READ_AT = new Date("2027-02-10T09:00:00Z");

/** The team's mark of read on a person's week 1 answer, as the read marks' route keeps one. */
function markRead(uid, byUid = "tess") {
  world.db.poke(`courseWeekWork/${SPRING}__${uid}__w01`, { teamRead: { "k1-wa": { at: READ_AT, byUid, version: null } } });
}

/** A piece of feedback on Mo's answer whose email has not gone. */
const FEEDBACK_WORDS = "Fern's thoughts on the harbour board, never drawn on the grid.";
function feedbackOnMo() {
  world.db.seed("courseFeedback/spring-mo-1", {
    runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, on: { kind: "writtenAnswer", itemId: "k1-wa" }, text: FEEDBACK_WORDS,
    aboutSavedAt: SUBMITTED, byUid: "fern", byRole: "facilitator", createdAt: READ_AT, editedAt: null, emailedAt: null,
    emailedByUid: "", emailDelivery: null, emailClaimedAt: null, sendId: "",
  });
}

/**
 * Every key the grid's view holds, at any depth. Not walked: the feedback
 * send's own model (today's card's, as the Overview has always handed it) and
 * `names`, whose keys are account ids.
 */
function keysOf(value, out = new Set(), path = "") {
  if (Array.isArray(value)) {
    for (const each of value) keysOf(each, out, path);
  } else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      out.add(key);
      if ((path === "feedback.send" && key === "model") || (path === "" && key === "names")) continue;
      keysOf(inner, out, path ? `${path}.${key}` : key);
    }
  }
  return out;
}

/**
 * EVERY FIELD THE GRID'S VIEW MAY HAND THE PAGE, each with what it is. None
 * holds anything a person wrote: names, the state words, the counts' words,
 * the staff's own titles (a week's, a group's) and addresses built from ids.
 */
const GRID_FIELDS = {
  roundId: "the term's id, for the panels' routes",
  programmeId: "the intake's id, for the panels' routes",
  viewer: "admin or lead, for what is drawn to whom",
  columns: "the weeks written as blocks",
  weekNumber: "a week's number, from the run's plan",
  label: "a week's, a filter's, a step's or a state word's label, worded by the server",
  title: "a week's title or a group's name, written by staff, or a section's own words",
  head: "the reading list's week and its counts",
  line: "a sentence of counts, worded by the server",
  toRead: "the second line of the head, of counts",
  read: "how many people's weeks are read, a count",
  of: "read and to read together, a count",
  startHref: "the reading view at the first person to read, from ids",
  stillWriting: "the line about a later week still being written, of counts and a weekday",
  feedback: "the feedback emails beside the head",
  send: "an admin's button and the batch it opens",
  model: "the Overview's own batch of feedback whose email has not gone, as today's card draws it",
  runId: "the run, for the batch's routes",
  leadLine: "the lead's line that an admin sends these emails",
  shows: "the filters, one at a time, with their counts",
  show: "a filter's key in the address",
  count: "a filter's count of people",
  href: "an address built from ids",
  on: "whether a filter or a group link is the one shown",
  groupLinks: "the group links beside the filters",
  key: "a section's or a link's key: a group's id, all, or none; or the key's lines",
  sections: "a section a group, and one for people in no group yet",
  when: "a group's weekly time, from its settings",
  open: "whether a group starts open",
  counts: "a group's row, a week a column, worded from counts",
  rows: "the people of a section",
  uid: "a person's account id, for the row's key",
  name: "a person's name, by the names rule for the reader",
  marks: "Facilitator, and to an admin Not told yet",
  cells: "a person's weeks",
  word: "a week's one word, as weekCellOf decides it",
  aria: "a cell's label for a screen reader: name, week and word",
  week: "the one week drawn at phone width",
  previous: "the week before, at phone width",
  next: "the week after, at phone width",
  note: "the line about what a group's row counts",
  names: "every row's name by account, for the admins' panels",
  empty: "what is said in place of the grid",
};

/** Words a person wrote, planted in the world: none may reach the grid or Home's card. */
const PEOPLES_WORDS = [MO_ANSWER, MO_REFLECTION, RAHUL_ANSWER, DEV_ANSWER, MO_PRIVATE_NOTE, RAHUL_NOTE, LEAD_RATING, ADMIN_RATING, FEEDBACK_WORDS, OMAR_ANSWER];

describe("10. an intake's Coursework grid, and Home's work to read", () => {
  test("after week 1's sessions, for an admin: the head, each group's row and each person's word, worked out by the one function", async () => {
    reset();
    const drawn = await draw(pages.tab, "zach", INTAKE_PARAMS);
    const view = gridOf(drawn);
    assert.deepEqual(view.columns.map((column) => column.weekNumber), [1]);
    assert.equal(view.head.line, "Week 1: 0 of 3 read");
    // Mo sent before Spring Tuesdays met; Rahul and Dev after Spring Mondays had.
    assert.equal(view.head.toRead, "3 to read: 1 sent in time and 2 sent late.");
    assert.equal(view.head.startHref, `${INTAKE_PATH}/coursework/dev?week=1`);
    assert.equal(view.stillWriting, null);
    const words = Object.fromEntries(view.sections.flatMap((section) => section.rows.map((row) => [row.uid, row.cells[0].label])));
    assert.deepEqual(words, { grace: "Not started", rahul: "Late", dev: "Late", fern: "Not started", hamza: "Not started", mo: "Sent", freya: "Not started", una: "Not started", yasmin: "Not started" });
    // A group's row counts its participants without the facilitator; nobody's work in no group is the reader's to read.
    assert.deepEqual(view.sections.map((section) => [section.key === "none" ? "none" : section.title, section.counts[0], section.open]), [
      ["Spring Mondays", "1 to read", true],
      ["Spring Tuesdays", "1 to read", true],
      ["none", null, false],
    ]);
    assert.equal(view.note, "A group’s row counts its participants without the facilitator. The totals at the top count all 6.");
    assert.deepEqual(view.shows.map((show) => [show.label, show.count, show.href]), [
      ["Everybody", 9, `${INTAKE_PATH}/coursework`],
      ["To read", 3, `${INTAKE_PATH}/coursework?show=to-read`],
      ["Late", 2, `${INTAKE_PATH}/coursework?show=late`],
      ["Changed", 0, `${INTAKE_PATH}/coursework?show=changed`],
      ["Asked again", 0, `${INTAKE_PATH}/coursework?show=asked-again`],
    ]);
    assert.equal(view.key.length, 8);
    assert.equal(view.key[7], "New version in: sent again after it was asked for again, not read yet");
    for (const words of ["What the words mean", "Start reading", "Week 1: 0 of 3 read"]) assert.ok(drawn.text.includes(words), words);
  });

  test("the team's marks: a week read is Read and counts as read, and a group whose work is all read says so", async () => {
    reset();
    markRead("rahul");
    markRead("dev");
    const view = gridOf(await draw(pages.tab, "tess", INTAKE_PARAMS));
    assert.equal(view.head.line, "Week 1: 2 of 3 read");
    assert.equal(view.head.toRead, "1 to read: 1 sent in time.");
    assert.equal(view.head.startHref, `${INTAKE_PATH}/coursework/mo?week=1`);
    const mondays = view.sections.find((section) => section.title === "Spring Mondays");
    assert.deepEqual(mondays.rows.map((row) => row.cells[0].label), ["Not started", "Read", "Read"]);
    assert.equal(mondays.counts[0], "1 of 1 sent, all read");
    // Nothing to read in it on the reading list's week: it starts closed.
    assert.equal(mondays.open, false);
    // A filter keeps only the people it names, and opens every group it shows.
    const late = gridOf(await draw(pages.tab, "tess", INTAKE_PARAMS, { show: "late" }));
    assert.deepEqual(late.sections.map((section) => [section.title, section.rows.map((row) => row.uid), section.open]), []);
    const toRead = gridOf(await draw(pages.tab, "tess", INTAKE_PARAMS, { show: "to-read", group: SPRING_GROUP }));
    assert.deepEqual(toRead.sections.map((section) => [section.title, section.rows.map((row) => row.uid), section.open]), [["Spring Tuesdays", ["mo"], true]]);
    assert.deepEqual(toRead.shows.map((show) => show.count), [2, 1, 0, 0, 0]);
  });

  test("a week whose last session has not ended is not on the reading list: it is still being written, and any of it opens", async () => {
    reset();
    w.at(TUESDAY_IN_SESSION);
    const view = gridOf(await draw(pages.tab, "zach", INTAKE_PARAMS));
    assert.deepEqual(view.head, { weekNumber: null, line: "Nothing to read yet." });
    assert.equal(view.stillWriting, "Week 1 is still being written: 3 of 6 sent. It joins the reading list after Tuesday’s session, and any of it can be read now.");
    assert.deepEqual(view.sections.slice(0, 2).map((section) => section.counts[0]), ["1 of 1 sent", "1 of 2 sent"]);
    const mo = view.sections[1].rows.find((row) => row.uid === "mo");
    assert.equal(mo.cells[0].href, `${INTAKE_PATH}/coursework/mo?week=1`);
    assert.equal(await loadWorkToRead(world.db, w.sessionOf("zach"), TERM, INTAKE, new Date()), null, "Home draws work to read before a week is on the list");
  });

  test("the feedback emails: an admin's button with its count opens today's list; the lead reads the count and that an admin sends them", async () => {
    reset();
    feedbackOnMo();
    const admin = gridOf(await draw(pages.tab, "zach", INTAKE_PARAMS));
    assert.equal(admin.feedback.line, "1 person has feedback waiting that they haven’t been told about.");
    assert.equal(admin.feedback.send.label, "Send feedback emails to 1 person");
    assert.equal(admin.feedback.send.runId, SPRING);
    // Today's batch, unchanged: the press still waits for a test to yourself.
    assert.equal(admin.feedback.send.model.tested, false);
    assert.equal(admin.feedback.send.model.testFirst, "Send a test to yourself first. A test unlocks this for a day.");
    const lead = gridOf(await draw(pages.tab, "tess", INTAKE_PARAMS));
    assert.equal(lead.feedback.line, "1 person has feedback waiting that they haven’t been told about.");
    assert.equal(lead.feedback.send, null);
    assert.equal(lead.feedback.leadLine, "An admin sends these emails.");
    // Before anybody has saved feedback on the run, no block at all.
    reset();
    assert.equal(gridOf(await draw(pages.tab, "zach", INTAKE_PARAMS)).feedback, null);
  });

  test("Home's work to read: the head's counts and the same way in, for an admin and the lead; nothing for anybody else, or for Autumn", async () => {
    reset();
    markRead("rahul");
    for (const who of ["zach", "tess"]) {
      const card = await loadWorkToRead(world.db, w.sessionOf(who), TERM, INTAKE, new Date());
      assert.deepEqual(card, { toRead: 2, late: 1, changed: 0, line: "Week 1’s work. 1 of 3 already read.", startHref: `${INTAKE_PATH}/coursework/dev?week=1` }, who);
      const html = renderToStaticMarkup(createElement(WorkToRead, { card }));
      for (const words of ["Work to read", "Start reading", "to read", "sent late", "changed", "Week 1’s work. 1 of 3 already read."]) assert.ok(html.includes(words), `${who}: ${words}`);
    }
    for (const [who, what] of PERSONAS) {
      if (who === "zach" || who === "tess" || who === null) continue;
      assert.equal(await loadWorkToRead(world.db, w.sessionOf(who), TERM, INTAKE, new Date()), null, what);
    }
    assert.equal(await loadWorkToRead(world.db, w.sessionOf("claudia"), ROUND, AGI, new Date()), null, "a combined form's programme");
  });

  test("the grid draws nobody's words: every field it hands the page is listed, every one listed is handed, and no planted words are in it", async () => {
    reset();
    markRead("rahul");
    feedbackOnMo();
    const seen = new Set();
    const views = [];
    for (const [who, when, query] of [["zach", WEEK_ONE_MET, {}], ["tess", WEEK_ONE_MET, {}], ["zach", TUESDAY_IN_SESSION, {}], ["zach", WEEK_ONE_MET, { week: "1" }]]) {
      w.at(when);
      const drawn = await draw(pages.tab, who, INTAKE_PARAMS, query);
      const view = gridOf(drawn);
      views.push(view);
      keysOf(view, seen);
      for (const words of PEOPLES_WORDS) {
        assert.ok(!JSON.stringify(view).includes(words), `${who}: the grid's view holds words a person wrote`);
        assert.ok(!drawn.html.includes(words), `${who}: the page holds words a person wrote`);
      }
    }
    assert.deepEqual([...seen].sort(), Object.keys(GRID_FIELDS).sort(), "the grid hands the page a field nobody listed, or a listed one is never handed: list it with what it is");
    for (const [field, what] of Object.entries(GRID_FIELDS)) assert.ok(what.length > 15, `${field}: say what it is`);
    // Red: a view carrying an answer's words is caught by the walk.
    assert.ok(keysOf({ sections: [{ rows: [{ text: "x" }] }] }).has("text"));
    assert.equal(views.length, 4);
  });
});

// ---------------------------------------------------------------------------
// 11. The grid's rules, by themselves
// ---------------------------------------------------------------------------

const grid = await w.loadTs(join("lib", "courses", "coursework", "grid.ts"));
const gridWords = await w.loadTs(join("lib", "courses", "coursework", "gridWords.ts"));

describe("11. the grid's rules", () => {
  const ended = new Date("2031-05-06T19:00:00Z");
  const later = new Date("2031-05-13T19:00:00Z");
  const now = new Date("2031-05-08T12:00:00Z");

  test("the reading list's week is the newest whose last session has ended; a week with no dated session never joins it", () => {
    const ends = new Map([[1, new Date("2031-04-29T19:00:00Z")], [2, ended], [3, later], [4, null]]);
    assert.equal(grid.readingListWeekOf([1, 2, 3, 4], (n) => ends.get(n) ?? null, now), 2);
    assert.equal(grid.readingListWeekOf([3, 4], (n) => ends.get(n) ?? null, now), null);
    // To the millisecond: a session ending now has ended.
    assert.equal(grid.readingListWeekOf([2], () => now, now), 2);
    assert.equal(grid.stillBeingWrittenOf([1, 2, 3, 4], 2, (n) => n <= 3), 3);
    assert.equal(grid.stillBeingWrittenOf([1, 2, 3], 2, () => false), null);
    assert.equal(grid.stillBeingWrittenOf([2, 1], null, (n) => n === 1), 1);
  });

  test("a group's row: asked again counts as read, a new version as to read, and a week still being written says what is sent", () => {
    assert.equal(grid.groupCellWords(["read", "asked-again", "not-started"], { onTheList: true, begun: true }), "2 of 3 sent, all read");
    assert.equal(grid.groupCellWords(["read", "new-version"], { onTheList: true, begun: true }), "1 to read");
    assert.equal(grid.groupCellWords(["sent", "late", null, "started"], { onTheList: false, begun: true }), "2 of 3 sent");
    assert.equal(grid.groupCellWords(["not-started", "started"], { onTheList: true, begun: true }), "0 of 2 sent");
    assert.equal(grid.groupCellWords(["not-started"], { onTheList: false, begun: false }), null);
    assert.equal(grid.groupCellWords([null, null], { onTheList: true, begun: true }), null);
    assert.equal(grid.sentCount(["sent", "read", "asked-again", "started", null]), 3);
  });

  test("each filter keeps its own word; To read keeps a new version and never a piece asked again", () => {
    const keeps = (show) => ["sent", "late", "changed", "read", "asked-again", "new-version", "started", null].filter((word) => grid.showKeeps(show, word));
    assert.deepEqual(keeps("to-read"), ["sent", "late", "changed", "new-version"]);
    assert.deepEqual(keeps("late"), ["late"]);
    assert.deepEqual(keeps("changed"), ["changed"]);
    assert.deepEqual(keeps("asked-again"), ["asked-again"]);
    assert.equal(keeps("everybody").length, 8);
  });

  test("Start reading opens at a new version first, then whoever has waited longest", () => {
    const at = (day) => new Date(`2031-05-0${day}T10:00:00Z`);
    assert.equal(grid.firstToRead([{ uid: "a", name: "Ide", newVersion: false, since: at(1) }, { uid: "b", name: "Bo", newVersion: true, since: at(5) }]), "b");
    assert.equal(grid.firstToRead([{ uid: "a", name: "Ide", newVersion: false, since: at(4) }, { uid: "c", name: "Cy", newVersion: false, since: at(2) }]), "c");
    assert.equal(grid.firstToRead([{ uid: "z", name: "Zed", newVersion: false, since: at(2) }, { uid: "y", name: "Abe", newVersion: false, since: at(2) }]), "y");
    assert.equal(grid.firstToRead([{ uid: "n", name: "Nia", newVersion: false, since: null }, { uid: "m", name: "Ola", newVersion: false, since: at(3) }]), "m");
    assert.equal(grid.firstToRead([]), null);
  });

  test("the filters' addresses: a show, a group and a week, each kept by the others; anything else is everybody", () => {
    const base = "/x/coursework";
    assert.equal(grid.gridHref(base, { group: "all", show: "everybody" }, null), base);
    assert.equal(grid.gridHref(base, { group: "g1", show: "late" }, 2), `${base}?show=late&group=g1&week=2`);
    assert.deepEqual(grid.readGridFilter({ show: "late", group: "g1" }, ["g1"]), { group: "g1", show: "late" });
    assert.deepEqual(grid.readGridFilter({ show: "everyone", group: "elsewhere" }, ["g1"]), { group: "all", show: "everybody" });
    assert.deepEqual(grid.readGridFilter({ show: ["late"], group: "none" }, []), { group: "none", show: "everybody" });
  });

  test("the head's words: a part with nothing in it is left out, a new version has words of its own, and nothing to read says nothing", () => {
    const parts = (over) => ({ toRead: 0, sent: 0, late: 0, changed: 0, newVersion: 0, ...over });
    assert.equal(gridWords.headToReadWords(parts({ toRead: 9, sent: 5, late: 1, changed: 3 })), "9 to read: 5 sent in time, 1 sent late and 3 changed after feedback.");
    assert.equal(gridWords.headToReadWords(parts({ toRead: 4, sent: 3, newVersion: 1 })), "4 to read: 3 sent in time and 1 new version in.");
    assert.equal(gridWords.headToReadWords(parts({ toRead: 2, newVersion: 2 })), "2 to read: 2 new versions in.");
    assert.equal(gridWords.headToReadWords(parts({})), null);
    assert.equal(gridWords.askedAgainWords(0), null);
    assert.equal(gridWords.askedAgainWords(3), "3 asked again.");
    assert.equal(gridWords.feedbackWaitingWords(7), "7 people have feedback waiting that they haven’t been told about.");
    assert.equal(gridWords.sendFeedbackEmailsWords(7), "Send feedback emails to 7 people");
    const all = JSON.stringify(gridWords) + Object.values(gridWords).filter((value) => typeof value === "function").map((fn) => fn(2, 3, 4, "Monday")).join(" ");
    for (const banned of [/\bgrade/i, /\bscore/i, /\bflag/i, /detect/i, /\bAI\b/, /—|–/, /\bmark\b/i]) assert.doesNotMatch(all, banned, String(banned));
  });
});

// ---------------------------------------------------------------------------
// 12. The reading view of one person's week on an intake
// ---------------------------------------------------------------------------

const deskLib = await w.loadTs(join("lib", "courses", "coursework", "deskLoad.ts"));
const { deskKeyOf } = await w.loadTs(join("features", "courses", "coursework", "desk", "DeskPanel.tsx"));
const { default: DeskView } = await w.loadTs(join("features", "courses", "coursework", "desk", "DeskView.tsx"));
const workRead = await w.loadTs(join("app", "api", "courses", "runs", "[runId]", "work-read", "route.ts"));
const askedAgain = await w.loadTs(join("app", "api", "courses", "runs", "[runId]", "asked-again", "route.ts"));
const feedbackTest = await w.loadTs(join("app", "api", "courses", "runs", "[runId]", "feedback", "send", "test", "route.ts"));
const homePage = (await w.loadTs(join(TABS, "home", "page.tsx"))).default;

/** The desk a page drew: exactly one, and never today's reading view beside it. */
function deskOf(drawn) {
  assert.equal(drawn.to, null, `sent to ${drawn.to}`);
  assert.equal(findProps(drawn.element, "ReadingView").length, 0, "an intake's person drew the combined form's reading view");
  const found = findProps(drawn.element, "DeskView");
  assert.equal(found.length, 1, `no desk:\n${drawn.text}`);
  return found[0].desk;
}

/** The list as it reads: each heading's people, with the one word beside each. */
const listOf = (desk) => desk.list.sections.map((section) => [section.key, section.people.map((person) => [person.uid, person.word])]);

const programmeDesk = (who, uid, query = { week: "1" }) => draw(pages.person, who, { ...INTAKE_PARAMS, uid }, query);
const groupDesk = (who, uid, groupId = SPRING_GROUP) => draw(pages.groupPerson, who, { runId: SPRING, groupId, uid }, { week: "1" });

/**
 * WHAT EACH READER'S PANEL IS HANDED (`deskFieldsFor`: every field that is not
 * null or false), held both ways for each reader the pages admit.
 */
const PANEL_FIELDS = {
  admin: ["ask", "checks", "feedback", "notes", "pointOut", "read", "reportTitle", "team"],
  lead: ["ask", "feedback", "notes", "pointOut", "read", "reportTitle", "team"],
  facilitator: ["ask", "feedback", "pointOut", "read", "reportTitle"],
};
/** What the team keeps and a facilitator is never handed: the rating and its note, the facilitators' notes, and the checks. */
const TEAM_KEEPS = ["team", "notes", "checks"];
const keptFrom = (fields) => fields.filter((field) => TEAM_KEEPS.includes(field));
/** Anything of Claude's or Pangram's, as section 5 looks for it. */
const DESK_TOOLS = /Pangram|Draft grade|Claude’s draft grade/;

describe("12. the reading view of one person's week on an intake", () => {
  test("an admin on the programme's side: the desk, everybody left in every group, the full panel and the checks, and no first-read beacon", async () => {
    reset();
    const before = everything();
    const drawn = await programmeDesk("zach", "mo");
    const desk = deskOf(drawn);
    assert.deepEqual(desk.menu.options.map((option) => option.label), ["All groups", "Spring Mondays", "Spring Tuesdays", "Not in a group yet"]);
    assert.equal(desk.menu.chosen, "all");
    // Mo sent in time; Rahul and Dev late: all three to read, nobody read yet, the late ones say so.
    const [toRead] = listOf(desk);
    assert.equal(toRead[0], "to-read");
    assert.deepEqual(new Map(toRead[1]), new Map([["mo", null], ["rahul", "Late"], ["dev", "Late"]]));
    assert.deepEqual(desk.progress, { read: 0, of: 3, line: "0 of 3 read" });
    assert.deepEqual(deskLib.deskFieldsFor(desk), PANEL_FIELDS.admin);
    // Save and next marks every piece drawn in full, at the version drawn: the written answer among them.
    assert.deepEqual(desk.panel.read, desk.pieces.filter((piece) => piece.markable).map((piece) => ({ id: piece.id, version: piece.version })));
    assert.ok(desk.panel.read.some((piece) => piece.id === "k1-wa" && typeof piece.version === "string"));
    for (const said of [MO_ANSWER, MO_REFLECTION, LEAD_RATING, ADMIN_RATING, MO_PRIVATE_NOTE, "Pangram: worth a look", "Checks (admins only)", "Save and next", "Write this as if the person may read it."]) {
      assert.ok(drawn.text.includes(said), `an admin is not served ${JSON.stringify(said)}`);
    }
    // The answer comes first in the middle, before the reflection.
    assert.ok(drawn.html.indexOf(MO_ANSWER.slice(0, 40)) < drawn.html.indexOf(MO_REFLECTION), "the written answer is not first");
    assert.equal(findProps(drawn.element, "MarkFirstRead").length, 0, "the desk mounts the first-read beacon");
    assert.equal(everything(), before, "drawing the desk wrote something");
  });

  test("the intake's lead: the same list, a rating and the team's note, and nothing of Claude's or Pangram's", async () => {
    reset();
    const drawn = await programmeDesk("tess", "mo");
    const desk = deskOf(drawn);
    assert.deepEqual(deskLib.deskFieldsFor(desk), PANEL_FIELDS.lead);
    assert.equal(desk.panel.team.mine.comment, LEAD_RATING);
    assert.doesNotMatch(drawn.html, DESK_TOOLS);
    assert.ok(!drawn.text.includes("Checks (admins only)"));
    // The column beside the person, as today's page draws it for the lead.
    assert.equal(findProps(drawn.element, "PersonBeside").length, 1);
  });

  test("a facilitator of the person's group, and a second facilitator named on another: feedback, a point-out, the ask and Save and next; no rating, note, notes or checks", async () => {
    reset();
    const fern = await groupDesk("fern", "mo");
    const desk = deskOf(fern);
    assert.deepEqual(deskLib.deskFieldsFor(desk), PANEL_FIELDS.facilitator);
    assert.deepEqual(listOf(desk), [["to-read", [["mo", null]]]]);
    assert.equal(desk.menu, null, "a facilitator is offered other groups");
    assert.deepEqual(desk.panel.ask.pieces.map((piece) => [piece.id, piece.line]), [["k1-wa", "The written answer. The rest of the week stays as it is."]]);
    assert.equal(desk.panel.ask.part, "facilitator");
    for (const kept of [LEAD_RATING, ADMIN_RATING, "Note for the team", "Rating for the written answer", "Checks (admins only)"]) assert.ok(!fern.html.includes(kept), `Fern is drawn ${kept}`);
    assert.doesNotMatch(fern.html, DESK_TOOLS);
    const grace = await groupDesk("grace", "dev", MONDAYS);
    assert.deepEqual(deskLib.deskFieldsFor(deskOf(grace)), PANEL_FIELDS.facilitator);
    assert.ok(!grace.html.includes(RAHUL_ANSWER), "Grace's list or page carries Rahul's own work");
    assert.ok(!listOf(deskOf(grace)).flatMap(([, people]) => people.map(([uid]) => uid)).includes("rahul"), "Grace is listed Rahul's own work");
  });

  test("the guard: a facilitator is never handed what the team keeps, and the registry is held both ways", async () => {
    reset();
    for (const [who, uid, side, reader] of [
      ["zach", "mo", "programme", "admin"],
      ["tess", "mo", "programme", "lead"],
      ["fern", "mo", "group", "facilitator"],
      ["grace", "dev", "group", "facilitator"],
    ]) {
      const drawn = side === "programme" ? await programmeDesk(who, uid) : await groupDesk(who, uid, uid === "dev" ? MONDAYS : SPRING_GROUP);
      assert.deepEqual(deskLib.deskFieldsFor(deskOf(drawn)), PANEL_FIELDS[reader], `${who} on ${uid} (${side})`);
    }
    assert.deepEqual(keptFrom(PANEL_FIELDS.facilitator), []);
    // Red: a facilitator's panel handed the rating would be caught.
    assert.deepEqual(keptFrom(deskLib.deskFieldsFor({ panel: { team: { itemId: "k1-wa" }, notes: null, checks: false, read: [] } })), ["team"]);
    // Another's point-out is never the facilitator's: the lead points Mo's answer out, Fern's panel says nothing of it.
    world.db.poke(`courseWeekWork/${SPRING}__mo__w01`, { runId: SPRING, uid: "mo", weekId: "w01", pointOuts: { tess: { "k1-wa": { kind: "standout", role: "lead", at: READ_AT } } }, pointOutByUids: ["tess"] });
    assert.deepEqual(deskOf(await groupDesk("fern", "mo")).panel.pointOut, { pieceId: "k1-wa", value: null });
    assert.deepEqual(deskOf(await programmeDesk("tess", "mo")).panel.pointOut, { pieceId: "k1-wa", value: "standout" });
  });

  test("everybody else is sent away: a facilitator of another group, one who facilitates another and holds a place, the person, a reviewer, the lead of another course, a member", async () => {
    reset();
    const before = everything();
    for (const [who, uid, groupId] of [
      ["fern", "dev", MONDAYS],
      ["fern", "dev", SPRING_GROUP],
      ["rahul", "mo", SPRING_GROUP],
      ["mo", "mo", SPRING_GROUP],
      ["nadia", "mo", SPRING_GROUP],
      ["nobody", "mo", SPRING_GROUP],
    ]) {
      const drawn = await groupDesk(who, uid, groupId);
      assert.notEqual(drawn.to, null, `${who} reads ${uid}'s week through ${groupId}`);
    }
    for (const who of ["lloyd", "nadia", "fern", "nobody"]) {
      const drawn = await programmeDesk(who, "mo");
      assert.equal(drawn.element ? findProps(drawn.element, "DeskView").length : 0, 0, `${who} is drawn the desk`);
      assert.ok(!drawn.html.includes(MO_ANSWER), `${who} is served Mo's answer`);
    }
    assert.equal(everything(), before);
  });

  test("marks: somebody read moves under Read with the reader's own rating, the lead's and the admin's each their own; to a facilitator no rating at all", async () => {
    reset();
    markRead("mo");
    assert.deepEqual(listOf(deskOf(await programmeDesk("zach", "dev"))).find(([key]) => key === "read"), ["read", [["mo", "Rated 6"]]]);
    assert.deepEqual(listOf(deskOf(await programmeDesk("tess", "dev"))).find(([key]) => key === "read"), ["read", [["mo", "Rated 8"]]]);
    assert.deepEqual(listOf(deskOf(await groupDesk("fern", "mo"))), [["read", [["mo", null]]]]);
    // A chosen group narrows the list, and its people's links keep the choice.
    const mondays = deskOf(await programmeDesk("zach", "dev", { week: "1", group: MONDAYS }));
    assert.deepEqual(listOf(mondays).map(([key, people]) => [key, new Set(people.map(([uid]) => uid))]), [["to-read", new Set(["rahul", "dev"])]]);
    assert.ok(mondays.list.sections.flatMap((section) => section.people).every((person) => person.href.includes(`group=${MONDAYS}`)));
  });

  test("a view-as session: the programme's side is closed, the group's side draws as the person viewed would see it, and every press is refused first", async () => {
    reset();
    // An admin viewing as the lead, and as a facilitator: the marker names the admin, so it is live for both.
    world.viewAs = true;
    try {
      const lead = await programmeDesk("tess", "mo");
      assert.equal(lead.element ? findProps(lead.element, "DeskView").length : 0, 0, "a view-as session is drawn an intake's desk on the programme's side");
      assert.ok(!lead.html.includes(MO_ANSWER));
      const fern = deskOf(await groupDesk("fern", "mo"));
      assert.deepEqual(deskLib.deskFieldsFor(fern), PANEL_FIELDS.facilitator);
      const before = everything();
      const piece = fern.pieces.find((each) => each.id === "k1-wa");
      for (const [route, body] of [
        [workRead.POST, { uid: "mo", weekId: "w01", read: [{ id: "k1-wa", version: piece.version }] }],
        [askedAgain.POST, { uid: "mo", weekId: "w01", itemId: "k1-wa", version: piece.version, why: "other", wanted: "More of your own.", wantedBy: "2027-02-20" }],
      ]) {
        const answer = await w.call("fern", route, { runId: SPRING }, { body, viewAs: true });
        assert.equal(answer.status, 403);
      }
      assert.equal(everything(), before);
      assert.equal(world.mail.length, 0);
    } finally {
      world.viewAs = false;
    }
  });

  test("the keys: J and K move only while the focus is not in a box; Ctrl or Cmd with Enter saves from anywhere", () => {
    const press = (key, over = {}) => deskKeyOf({ key, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: { tagName: "BODY" }, ...over });
    assert.equal(press("j"), "next");
    assert.equal(press("K"), "previous");
    assert.equal(press("j", { target: { tagName: "TEXTAREA" } }), null);
    assert.equal(press("k", { target: { tagName: "INPUT", type: "date" } }), null);
    assert.equal(press("j", { target: { tagName: "INPUT", type: "radio" } }), "next");
    assert.equal(press("j", { ctrlKey: true }), null);
    assert.equal(press("Enter", { ctrlKey: true, target: { tagName: "TEXTAREA" } }), "save");
    assert.equal(press("Enter", { metaKey: true }), "save");
    assert.equal(press("Enter"), null);
    assert.equal(press("j", { defaultPrevented: true }), null);
  });

  test("a link somebody handed in is drawn as its host and path, under a scheme the page writes, with the right Open", async () => {
    reset();
    const week = springWeekOne();
    week.blocks[week.blocks.length - 1].blocks.push({ id: "k1-lb", type: "linkBox", label: "Your map", hint: "", driveOnly: false, minutes: null });
    world.db.poke(`courseRuns/${SPRING}/weeks/w01`, week);
    world.db.seed(`courseExerciseResponses/${rowId("mo", "k1-lb")}`, {
      runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, exerciseId: "k1-lb", kind: "linkBox", linkUrl: "http://docs.google.com/document/d/made-up-id/edit", updatedAt: SUBMITTED, createdAt: SUBMITTED,
    });
    const drawn = await programmeDesk("zach", "mo");
    const desk = deskOf(drawn);
    assert.deepEqual(desk.linkBoxes.map((box) => [box.id, box.url]), [["k1-lb", "http://docs.google.com/document/d/made-up-id/edit"]]);
    assert.ok(drawn.html.includes('href="https://docs.google.com/document/d/made-up-id/edit"'), drawn.html);
    assert.ok(drawn.text.includes("docs.google.com/document/d/made-up-id/edit") && drawn.text.includes("Open in Google Docs"));
    assert.equal(await deskLib.deskRunOf(world.db, SPRING), true);
  });

  test("every address the desk draws from a stored link is built in the same file, under the literal scheme", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const dir = join(process.cwd(), "src", "features", "courses", "coursework", "desk");
    /** A source's `href`s that take a value straight from a stored link. */
    const straight = (source) => [...source.matchAll(/href=\{([^}]+)\}/g)].map((match) => match[1].trim()).filter((value) => /\b(?:url|raw|linkUrl|link)\b(?!\.href)/.test(value) && !/^link\.href$/.test(value));
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".tsx"))) {
      const source = readFileSync(join(dir, file), "utf8");
      assert.deepEqual(straight(source), [], `${file} draws a stored link as it is`);
      if (/<a\s/.test(source)) assert.match(source, /href: "https:\/\/" \+ url\.host \+ rest/, `${file} draws an address it did not build`);
    }
    // Red: an anchor handed the stored value is caught.
    assert.deepEqual(straight('<a href={task.link.url}>'), ["task.link.url"]);
    assert.deepEqual(straight('<a href={link.href}>'), []);
  });

  test("a combined form's run keeps today's reading view, on both sides", async () => {
    reset();
    const autumn = await draw(pages.person, "claudia", { roundId: ROUND, programmeId: AGI, uid: "chloe" });
    assert.equal(findProps(autumn.element, "ReadingView").length, 1);
    assert.equal(findProps(autumn.element, "DeskView").length, 0);
    assert.equal(await deskLib.deskRunOf(world.db, RUN.agi), false);
  });

  test("the desk draws what it is handed, with nothing to read for a week with nothing in it", () => {
    const view = {
      door: "group", runId: SPRING, programmeName: "AGI Strategy", viewer: "facilitator", viewerFirstName: "Fern",
      person: { uid: "una", name: "Una Byrne", firstName: "Una", facilitating: false, groupName: null, notToldYet: false },
      self: false, weekNumber: 1, weeksTotal: 1,
      week: { weekNumber: 1, title: "The first lamps", counted: true, parts: [], answer: null, boxes: null, sources: [], ticked: 0, feedback: null },
      answerBoxes: [], ticks: {}, state: null, due: { at: null, by: "undated" }, answerFeedback: null, changed: null, questionHref: null, firstRead: null,
      team: null, answerRange: null, afterDeadline: false, pangram: null, reportLines: null, draftGrade: null, draftGradeWaits: null, prediction: null,
      notesShown: false, askedThen: {}, empty: { ticked: 0, of: 0, lastReminded: null, remind: null },
      nav: { previousPerson: null, nextPerson: null, previousWeek: null, nextWeek: null, back: { label: "Coursework", href: "/x" }, crumb: { label: "Coursework", href: "/x" } },
    };
    const desk = {
      week: view, list: { sections: [], notAnsweredYet: "", groupLabel: "All groups", left: 0 }, menu: null, progress: { read: 0, of: 0, line: "0 of 0 read" },
      head: { groupWith: null, chip: null, late: false, sentLine: "" }, pieces: [], tasks: [], linkBoxes: [], asked: {}, otherWeeks: [], panel: null, nav: { previous: null, next: null },
    };
    const html = renderToStaticMarkup(createElement(DeskView, { desk }));
    assert.ok(html.includes("Nothing to read for Una this week."), html);
    assert.ok(!html.includes("Save and next"), "a desk with no panel draws Save and next");
  });
});

// ---------------------------------------------------------------------------
// 13. What rode with the reading view: the grid's own loose ends
// ---------------------------------------------------------------------------

describe("13. the grid's loose ends", () => {
  test("the feedback email's subject names an intake's course, as a combined form's does", async () => {
    reset();
    feedbackOnMo();
    world.mail.length = 0;
    const answer = await w.call("zach", feedbackTest.POST, { runId: SPRING }, { body: {} });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(world.mail.map((message) => message.subject), ["[TEST] New feedback on your AGI Strategy work"]);
  });

  test("the feedback list, once opened, stays mounted: closing it only hides it, so reopening never shows the list from before a send", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(join(process.cwd(), "src", "features", "courses", "coursework", "grid", "FeedbackEmails.tsx"), "utf8");
    assert.doesNotMatch(source, /\{open && <FeedbackToSend/, "the list is unmounted on close");
    assert.match(source, /\{\(open \|\| opened\) && <FeedbackToSend/);
    assert.match(source, /hidden=\{!open\}/);
  });

  test("a week that asks for nothing to be handed in is never the reading list's week: the head and Home never say nought of nought", async () => {
    reset();
    // Week 2 of reflections alone, its sessions over by the clock.
    const two = springWeekOne();
    two.weekNumber = 2;
    two.blocks = two.blocks.filter((block) => block.id !== "k1-p4").map((block) => JSON.parse(JSON.stringify(block).replaceAll('"k1-', '"k2-')));
    world.db.seed(`courseRuns/${SPRING}/weeks/w02`, two);
    w.at("2027-02-17T10:00:00Z");
    const view = gridOf(await draw(pages.tab, "zach", INTAKE_PARAMS));
    assert.equal(view.head.weekNumber, 1, `the head is on week ${view.head.weekNumber}`);
    assert.doesNotMatch(view.head.line, /0 of 0/);
    const home = await loadWorkToRead(world.db, w.sessionOf("zach"), TERM, INTAKE, new Date());
    assert.ok(home && !/0 of 0/.test(home.line), JSON.stringify(home));
  });

  test("Home's work to read is reached through Home: on the list's week, and absent before it", async () => {
    reset();
    const on = findProps((await draw(homePage, "zach", INTAKE_PARAMS)).element, "WorkToRead");
    assert.equal(on.length, 1, "Home does not draw its work to read");
    assert.equal(on[0].card.startHref, `${INTAKE_PATH}/coursework/dev?week=1`);
    w.at(TUESDAY_IN_SESSION);
    assert.equal(findProps((await draw(homePage, "zach", INTAKE_PARAMS)).element, "WorkToRead").length, 0, "Home draws work to read before a week is on the list");
  });

  test("a view-as session is drawn neither the grid nor Home's card", async () => {
    reset();
    // Viewing as the lead: the marker names the admin who started it, so it is live.
    world.viewAs = true;
    try {
      const drawn = await draw(pages.tab, "tess", INTAKE_PARAMS);
      assert.equal(drawn.element ? findProps(drawn.element, "CourseworkGrid").length : 0, 0);
      assert.equal(await loadWorkToRead(world.db, w.sessionOf("tess"), TERM, INTAKE, new Date()), null);
      assert.equal(findProps((await draw(homePage, "tess", INTAKE_PARAMS)).element ?? null, "WorkToRead").length, 0);
    } finally {
      world.viewAs = false;
    }
  });

  test("the people holding a place in no group open their page, and none of their cells opens a week", async () => {
    reset();
    const drawn = await draw(pages.tab, "zach", INTAKE_PARAMS);
    const noGroup = gridOf(drawn).sections.find((section) => section.key === "none");
    for (const uid of ["freya", "una", "yasmin"]) {
      const row = noGroup.rows.find((each) => each.uid === uid);
      assert.equal(row.href, `${INTAKE_PATH}/people/${uid}`, `no way to ${uid}`);
      assert.ok(row.cells.every((cell) => cell.href === null), `${uid}'s week opens`);
    }
  });
});

// ---------------------------------------------------------------------------
// 14. Another week of the same person opens the desk afresh
// ---------------------------------------------------------------------------

/**
 * THE ROUTER KEEPS A PAGE'S COMPONENTS MOUNTED WHEN ONLY THE QUERY CHANGES, so
 * "{first name}’s other weeks" (the same address, another `?week=`) would draw
 * the week before's panel, with its saved feedback's id, and the next press
 * would change or delete that week's feedback. The desk keys what keeps state
 * by the person and the week. Held here by the key, and by drawing the desk
 * by hand (`tests/lib/handRenderer.mjs`: state kept by place and key, as
 * React keeps it), changing the week under it, and pressing Save and next
 * through the world's own routes. `tests/page-state-follows-the-address.test.mjs`
 * holds the class across every page.
 */
const feedbackRoute = await w.loadTs(join("app", "api", "courses", "runs", "[runId]", "feedback", "route.ts"));
const ratingsRoute = await w.loadTs(join("app", "api", "courses", "runs", "[runId]", "work-ratings", "route.ts"));

const DESK_HAND = "__cwiDeskHand";
globalThis.__cwiDeskRouter = { pushed: [] };
const DESK_SHEETS = new Set();
for (const file of walkSource(join(process.cwd(), "src"))) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) DESK_SHEETS.add(specifier);
const deskHand = createLoader({
  stubs: new Map([
    ["react", stubSource(DESK_HAND)],
    [
      "next/navigation",
      "export function useRouter() { const r = globalThis.__cwiDeskRouter; return { push: (href) => r.pushed.push(href), prefetch() {}, refresh() {} }; }",
    ],
    ["next/link", "export default function Link(p) { return p.children ?? null; }"],
    // The phone's sheet draws into a portal, which a hand drawing has none of; the sheet is not what is held here.
    ["@/components/ui/Drawer", "export default function Drawer() { return null; }"],
    ...[...DESK_SHEETS].map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
  ]),
});
const { default: HandDeskView } = await deskHand.loadTs(join("features", "courses", "coursework", "desk", "DeskView.tsx"));
const { default: HandDeskPanel } = await deskHand.loadTs(join("features", "courses", "coursework", "desk", "DeskPanel.tsx"));

const WEEK_TWO_ANSWER = "The harbour board again, now that the lamp is lit every night.";
const WEEK_TWO_WORDS = "Words of my own about the second week, for the second week.";

/** Mo's week 2, handed in: a copy of week 1's blocks under their own ids, and an answer. */
function moWeekTwo() {
  const two = springWeekOne();
  two.weekNumber = 2;
  two.title = "The second lamps";
  two.blocks = JSON.parse(JSON.stringify(two.blocks).replaceAll('"k1-', '"k2-'));
  world.db.seed(`courseRuns/${SPRING}/weeks/w02`, two);
  const sent = new Date("2027-02-15T12:00:00Z");
  world.db.seed(`courseExerciseResponses/${SPRING}__mo__w02__k2-wa`, {
    runId: SPRING, uid: "mo", weekId: "w02", weekNumber: 2, exerciseId: "k2-wa", responseType: "text",
    text: WEEK_TWO_ANSWER, words: WEEK_TWO_ANSWER.split(/\s+/).length, submittedAt: sent, firstSentAt: sent,
    reviewStatus: "unreviewed", firstWrittenAt: sent, updatedAt: sent,
  });
  world.db.seed(`courseWeekWork/${SPRING}__mo__w02`, { runId: SPRING, uid: "mo", weekId: "w02", weekNumber: 2, submittedAt: sent, firstSubmittedAt: sent, submitCount: 1, updatedAt: sent });
  w.at("2027-02-17T10:00:00Z");
}

const fernOnMo = async (week) => deskOf(await draw(pages.groupPerson, "fern", { runId: SPRING, groupId: SPRING_GROUP, uid: "mo" }, { week }));

/** A page in a test: whatever it is handed, in state, so a test can change it under what is drawn. */
function holder(draw) {
  const live = { set: null };
  function Holder() {
    const [desk, setDesk] = globalThis[DESK_HAND].useState(live.first);
    live.set = setDesk;
    return draw(desk);
  }
  return { live, Holder };
}

/** The document the desk's keys listen on, there only while a test draws it. */
function withDocument() {
  const was = Object.getOwnPropertyDescriptor(globalThis, "document");
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  return () => {
    if (was) Object.defineProperty(globalThis, "document", was);
    else delete globalThis.document;
  };
}

const feedbackBox = (r) => r.elements().find((el) => el.type === "textarea" && String(el.props.id).endsWith("-feedback"));
const saveButton = (r) => r.elements().find((el) => el.type === "button" && el.children.join("") === "Save and next");

describe("14. another week of the same person opens the desk afresh", () => {
  test("the panel, the list and Remind are each keyed by the person and the week", () => {
    const source = readFileSync(join(process.cwd(), "src", "features", "courses", "coursework", "desk", "DeskView.tsx"), "utf8");
    assert.match(source, /function recordOf\(view: DeskModel\["week"\]\): string \{\s*return `\$\{view\.person\.uid\} week \$\{view\.weekNumber\}`;\s*\}/);
    assert.match(source, /const record = recordOf\(view\);/);
    // Side by side in one column, so each names itself as well as the record: one key between two siblings is one child to React.
    for (const [name, own] of [["DeskPeople", "people"], ["DeskPanel", "panel"]]) {
      assert.match(source, new RegExp(`<${name}\\s+key=\\{\`${own} \\$\\{record\\}\`\\}`), `${name} is not keyed by its own name, the person and the week`);
    }
    assert.match(source, /<RemindOne key=\{recordOf\(view\)\}/);
  });

  test("Fern reads Mo's week 1, then week 2: the panel is week 2's, and a save writes week 2's feedback and leaves week 1's as it was", async () => {
    reset();
    feedbackOnMo();
    moWeekTwo();
    const one = await fernOnMo("1");
    const two = await fernOnMo("2");
    assert.equal(one.panel.feedback.own.id, "spring-mo-1");
    assert.equal(two.week.weekNumber, 2);
    assert.equal(two.panel.feedback.own, null, "week 2 holds feedback of Fern's");
    assert.deepEqual(two.panel.feedback.on, { kind: "writtenAnswer", itemId: "k2-wa" });
    const weekOneBefore = JSON.stringify(world.db.read("courseFeedback/spring-mo-1"));

    const sent = [];
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      sent.push({ url, method: init.method, body });
      const route = url.endsWith("/feedback") ? feedbackRoute : url.endsWith("/work-ratings") ? ratingsRoute : workRead;
      const answer = await w.call("fern", route[init.method], { runId: SPRING }, { body });
      return { ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body };
    };
    const { live, Holder } = holder((desk) => createElement(HandDeskView, { desk }));
    live.first = one;
    const restore = withDocument();
    try {
      const r = makeHandRenderer(DESK_HAND);
      await r.mount(createElement(Holder));
      assert.equal(feedbackBox(r).props.value, FEEDBACK_WORDS, "week 1's panel does not hold Fern's feedback");
      // "Mo’s other weeks: Week 2": the same address with another week.
      live.set(two);
      await r.settle();
      assert.equal(feedbackBox(r).props.value, "", "week 2's panel holds week 1's feedback");
      feedbackBox(r).props.onChange({ target: { value: WEEK_TWO_WORDS } });
      await r.settle();
      saveButton(r).props.onClick();
      await r.settle();
    } finally {
      restore();
    }
    assert.deepEqual(
      sent.filter((each) => each.url.endsWith("/feedback")).map((each) => [each.method, each.body.weekId, each.body.itemId, each.body.id ?? null]),
      [["POST", "w02", "k2-wa", null]],
    );
    assert.ok(sent.every((each) => each.body.id !== "spring-mo-1"), "a press reached week 1's feedback");
    assert.equal(JSON.stringify(world.db.read("courseFeedback/spring-mo-1")), weekOneBefore, "week 1's feedback changed");
    const weekTwo = world.db.paths().filter((path) => path.startsWith("courseFeedback/")).map((path) => world.db.read(path)).filter((doc) => doc.weekId === "w02");
    assert.deepEqual(weekTwo.map((doc) => [doc.uid, doc.on, doc.text, doc.byUid]), [["mo", { kind: "writtenAnswer", itemId: "k2-wa" }, WEEK_TWO_WORDS, "fern"]]);
  });

  test("red: the panel drawn with no key keeps week 1's feedback and its id, so the drawing above can see the fault", async () => {
    reset();
    feedbackOnMo();
    moWeekTwo();
    const one = await fernOnMo("1");
    const two = await fernOnMo("2");
    const sent = [];
    globalThis.fetch = async (url, init) => {
      sent.push({ url, method: init.method, body: JSON.parse(init.body) });
      return { ok: false, json: async () => ({ ok: false, error: "Not sent." }) };
    };
    // DeskPanel as DeskView hands it its props, with no key.
    const panelOf = (desk) =>
      createElement(HandDeskPanel, {
        runId: desk.week.runId, uid: desk.week.person.uid, weekId: `w${String(desk.week.weekNumber).padStart(2, "0")}`, weekNumber: desk.week.weekNumber,
        firstName: desk.week.person.firstName, team: desk.panel.team, feedback: desk.panel.feedback, feedbackTitle: "Feedback", pointOut: desk.panel.pointOut,
        ask: desk.panel.ask, read: desk.panel.read, next: desk.nav.next, previous: desk.nav.previous, everybodyRead: desk.list.everybodyRead,
        byQuestionHref: null, teamSaid: null, report: null, checks: null,
      });
    const { live, Holder } = holder(panelOf);
    live.first = one;
    const restore = withDocument();
    try {
      const r = makeHandRenderer(DESK_HAND);
      await r.mount(createElement(Holder));
      live.set(two);
      await r.settle();
      assert.equal(feedbackBox(r).props.value, FEEDBACK_WORDS, "an unkeyed panel started afresh: the drawing cannot see the fault");
      feedbackBox(r).props.onChange({ target: { value: WEEK_TWO_WORDS } });
      await r.settle();
      saveButton(r).props.onClick();
      await r.settle();
    } finally {
      restore();
    }
    assert.deepEqual(sent.map((each) => [each.method, each.body.id ?? null]), [["PATCH", "spring-mo-1"]]);
  });
});

// ---------------------------------------------------------------------------
// 15. A note for the team is never lost without a word
// ---------------------------------------------------------------------------

const NOTE_NEEDS_RATING = "Choose a rating to save the note for the team, or clear the note.";
const noteBox = (r) => r.elements().find((el) => el.type === "textarea" && String(el.props.id).endsWith("-note"));
const ratingButton = (r, n) => r.elements().find((el) => el.type === "button" && "aria-pressed" in el.props && el.children.join("") === String(n));
const alertsOf = (r) => r.elements().filter((el) => el.props?.role === "alert").map((el) => el.children.join(""));

/** The desk drawn by hand, every press recorded and answered as saved. */
async function deskByHand(desk) {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, method: init.method, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ ok: true, read: [], notSaved: [], pointedOut: {} }) };
  };
  const restore = withDocument();
  const r = makeHandRenderer(DESK_HAND);
  await r.mount(createElement(HandDeskView, { desk }));
  const act = async (fn) => {
    fn();
    await r.settle();
  };
  return { r, sent, act, restore };
}

describe("15. a note for the team is never lost without a word", () => {
  test("an admin writes a note about Dev and chooses no rating: Save and next saves nothing and says why where a screen reader hears it, until a number is chosen", async () => {
    reset();
    const desk = deskOf(await programmeDesk("zach", "dev"));
    assert.equal(desk.panel.team.mine, null);
    const { r, sent, act, restore } = await deskByHand(desk);
    try {
      await act(() => noteBox(r).props.onChange({ target: { value: "Strong on the council's side of it." } }));
      await act(() => saveButton(r).props.onClick());
      assert.deepEqual(sent, [], "the press saved something");
      assert.deepEqual(alertsOf(r), [NOTE_NEEDS_RATING]);
      assert.equal(noteBox(r).props.value, "Strong on the council's side of it.");
      await act(() => ratingButton(r, 7).props.onClick());
      assert.deepEqual(alertsOf(r), [], "the sentence stays once a number is chosen");
      await act(() => saveButton(r).props.onClick());
      assert.deepEqual(
        sent.map((each) => [each.method, each.url.split("/").pop(), each.body.rating ?? null, each.body.comment ?? null]),
        [
          ["PUT", "work-ratings", 7, "Strong on the council's side of it."],
          ["POST", "work-read", null, null],
        ],
      );
    } finally {
      restore();
    }
  });

  test("the lead takes their rating off: the note stays in the box and the press refuses; only clearing the note too clears the rating", async () => {
    reset();
    const desk = deskOf(await programmeDesk("tess", "mo"));
    assert.equal(desk.panel.team.mine.rating, 8);
    const { r, sent, act, restore } = await deskByHand(desk);
    try {
      await act(() => ratingButton(r, 8).props.onClick());
      assert.equal(ratingButton(r, 8).props["aria-pressed"], false);
      assert.equal(noteBox(r).props.value, LEAD_RATING, "taking the rating off emptied its note");
      await act(() => saveButton(r).props.onClick());
      assert.deepEqual(sent, [], "the rating and its note were deleted while the note was in the box");
      assert.deepEqual(alertsOf(r), [NOTE_NEEDS_RATING]);
      await act(() => noteBox(r).props.onChange({ target: { value: "" } }));
      assert.deepEqual(alertsOf(r), []);
      await act(() => saveButton(r).props.onClick());
      assert.deepEqual(sent.map((each) => [each.method, each.url.split("/").pop()]), [["DELETE", "work-ratings"], ["POST", "work-read"]]);
    } finally {
      restore();
    }
  });

  test("a rating of words since changed is said so beside the scale, and Save and next saves the same number again, about these words", async () => {
    reset();
    const desk = deskOf(await programmeDesk("tess", "mo"));
    const stale = { ...desk, panel: { ...desk.panel, team: { ...desk.panel.team, mine: { ...desk.panel.team.mine, changedSince: true } } } };
    const { r, sent, act, restore } = await deskByHand(stale);
    try {
      assert.ok(r.text().includes("Mo’s answer has changed since this rating."), r.text());
      await act(() => saveButton(r).props.onClick());
      assert.deepEqual(sent.map((each) => [each.method, each.url.split("/").pop(), each.body.rating ?? null, each.body.comment ?? null])[0], ["PUT", "work-ratings", 8, LEAD_RATING]);
      assert.ok(!r.text().includes("has changed since this rating"), "the line stays once the rating is saved again");
    } finally {
      restore();
    }
    // Words that have not changed: nothing is sent for the rating.
    const fresh = await deskByHand(desk);
    try {
      await fresh.act(() => saveButton(fresh.r).props.onClick());
      assert.deepEqual(fresh.sent.map((each) => each.url.split("/").pop()), ["work-read"]);
    } finally {
      fresh.restore();
    }
  });
});

describe("16. the feedback already given is drawn in the panel, as today's reading view draws it", () => {
  test("Fern reads Mo's week after the lead's feedback was emailed: the lead's card is drawn above Fern's box, from the view the page already reads", async () => {
    reset();
    const LEADS_WORDS = "Emailed thoughts from the lead on the lamp oil.";
    world.db.seed("courseFeedback/spring-mo-lead", {
      runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, on: { kind: "writtenAnswer", itemId: "k1-wa" }, text: LEADS_WORDS,
      aboutSavedAt: SUBMITTED, byUid: "tess", byRole: "lead", createdAt: READ_AT, editedAt: null, emailedAt: READ_AT,
      emailedByUid: "zach", emailDelivery: null, emailClaimedAt: null, sendId: "",
    });
    const drawn = await groupDesk("fern", "mo");
    const desk = deskOf(drawn);
    assert.deepEqual(desk.week.answerFeedback.cards.map((card) => card.id), ["spring-mo-lead"]);
    const at = drawn.html.indexOf(LEADS_WORDS);
    assert.ok(at > 0, "the lead's feedback is not drawn");
    assert.ok(at < drawn.html.indexOf("-feedback\">Feedback to Mo</label>"), "the card is not above the box");
    // The cards are the reading view's own, keyed with the panel by the person and the week.
    const source = readFileSync(join(process.cwd(), "src", "features", "courses", "coursework", "desk", "DeskView.tsx"), "utf8");
    assert.match(source, /<StaffFeedbackCards\s+key=\{record\}/);
  });
});

describe("17. every lead who stands reads and rates on the desk as the lead does", () => {
  test("a co-lead who stands is handed the lead's panel and rates; one named below the bar is drawn no desk and refused the rating; the group's side treats both as the lead", async () => {
    reset();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: ["yusuf", "nico"] });
    // Named on the term, so the admissions pages' gate admits both, as it does Nadia (`reset`).
    for (const uid of ["yusuf", "nico"]) world.db.poke(`users/${uid}`, { admissionsReviewer: true });
    const lead = deskOf(await programmeDesk("tess", "mo"));
    const coLead = deskOf(await programmeDesk("yusuf", "mo"));
    assert.deepEqual(deskLib.deskFieldsFor(coLead), PANEL_FIELDS.lead);
    assert.equal(coLead.panel.team.mine, null, "the co-lead is handed another's rating as their own");
    assert.deepEqual(new Set(coLead.panel.team.said.map((row) => row.raterUid)), new Set(lead.panel.team.said.map((row) => row.raterUid)));
    assert.deepEqual(coLead.panel.notes, lead.panel.notes);
    const below = await programmeDesk("nico", "mo");
    assert.equal(below.element ? findProps(below.element, "DeskView").length : 0, 0, "a co-lead below the bar is drawn the desk");
    const before = everything();
    const rate = (who) => w.call(who, ratingsRoute.PUT, { runId: SPRING }, { body: { uid: "mo", weekId: "w01", itemId: "k1-wa", rating: 5, comment: "" } });
    assert.notEqual((await rate("nico")).status, 200);
    assert.equal(everything(), before, "a co-lead below the bar saved a rating");
    assert.equal((await rate("yusuf")).status, 200);
    assert.equal(world.db.read(`courseWorkRatings/${SPRING}__mo__w01__yusuf`).raterRole, "lead");
    // The group's side: the lead is sent to the course's own pages unless the run admits them otherwise, and so is a co-lead.
    assert.equal((await groupDesk("yusuf", "mo")).to !== null, (await groupDesk("tess", "mo")).to !== null);
  });
});

describe("18. the sent line and the list's end say only what is so", () => {
  /** Before Spring Tuesdays meets for week 1: Tue 9 Feb 2027 at noon. */
  const TUESDAY_BEFORE = "2027-02-09T12:00:00Z";

  test("'{group} met on {day} at {time}.' is said of a session that has started, never of one still to come or one cancelled", async () => {
    reset();
    const met = deskOf(await groupDesk("fern", "mo"));
    assert.equal(met.week.due.by, "session");
    assert.match(met.head.sentLine, /Spring Tuesdays met on Tue 9 Feb at 6pm\./);
    // The same morning, before it meets: nothing said of a meeting.
    w.at(TUESDAY_BEFORE);
    const ahead = deskOf(await groupDesk("fern", "mo"));
    assert.equal(ahead.week.due.by, "session");
    assert.ok(ahead.week.due.at.getTime() > new Date(TUESDAY_BEFORE).getTime(), "the session is not still to come");
    assert.doesNotMatch(ahead.head.sentLine, /met on/);
    // That evening called off: the week's session is cancelled, and nothing says the group met.
    reset();
    world.db.poke(`courseGroups/${SPRING_GROUP}`, { sessionChanges: { w01: { kind: "cancelled", reason: "Room closed.", dateKey: "2027-02-09", byUid: "tess", at: new Date(TUESDAY_BEFORE) } } });
    const off = deskOf(await groupDesk("fern", "mo"));
    assert.equal(off.week.due.by, "cancelled");
    assert.doesNotMatch(off.head.sentLine, /met on/);
  });

  test("the list's end is said only of one group, and only when nobody else in it is left to read", async () => {
    reset();
    const end = "That’s everybody in Spring Tuesdays for week 1.";
    // Fern's list is Spring Tuesdays, Mo alone to read.
    assert.equal(deskOf(await groupDesk("fern", "mo")).list.everybodyRead, end);
    // Grace's is Spring Mondays, Dev alone (Rahul's own work is never Grace's to read).
    assert.equal(deskOf(await groupDesk("grace", "dev", MONDAYS)).list.everybodyRead, "That’s everybody in Spring Mondays for week 1.");
    // All groups: never said, whoever is drawn.
    for (const uid of ["mo", "rahul", "dev"]) assert.equal(deskOf(await programmeDesk("zach", uid)).list.everybodyRead, null, `said on All groups, at ${uid}`);
    // The menu the group is chosen by is named for what it chooses, as the grid's is, never by its first choice.
    const menu = /<select\b[^>]*>/.exec((await programmeDesk("zach", "mo", { week: "1", group: MONDAYS })).html)?.[0] ?? "";
    assert.match(menu, /aria-label="Group"/, `the group menu is named ${menu}`);
    // One group chosen with somebody else still to read: Rahul and Dev are both to read in Spring Mondays.
    assert.equal(deskOf(await programmeDesk("zach", "rahul", { week: "1", group: MONDAYS })).list.everybodyRead, null);
    assert.equal(deskOf(await programmeDesk("zach", "mo", { week: "1", group: SPRING_GROUP })).list.everybodyRead, end);
  });

  test("a link handed in that is not a web address is drawn as nothing, and one that is, as its parsed host under the page's scheme", async () => {
    /** Mo's link box holding `stored`, drawn for an admin: the desk's new-tab links, as [href, words]. */
    const drawnWith = async (stored) => {
      reset();
      const week = springWeekOne();
      week.blocks[week.blocks.length - 1].blocks.push({ id: "k1-lb", type: "linkBox", label: "Your map", hint: "", driveOnly: false, minutes: null });
      world.db.poke(`courseRuns/${SPRING}/weeks/w01`, week);
      world.db.seed(`courseExerciseResponses/${rowId("mo", "k1-lb")}`, {
        runId: SPRING, uid: "mo", weekId: "w01", weekNumber: 1, exerciseId: "k1-lb", kind: "linkBox", linkUrl: stored, updatedAt: SUBMITTED, createdAt: SUBMITTED,
      });
      const drawn = await programmeDesk("zach", "mo");
      assert.deepEqual(deskOf(drawn).linkBoxes.map((box) => box.url), [stored], "the box is not handed what was stored");
      return { drawn, links: [...drawn.html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*target="_blank"[^>]*>([^<]*)<\/a>/g)].map((match) => [match[1], match[2]]) };
    };
    for (const stored of ["javascript:alert(1)", "data:text/html,made-up", "mailto:someone@example.org", "not an address at all"]) {
      const { drawn, links } = await drawnWith(stored);
      assert.deepEqual(links, [], `${stored} is drawn as a link`);
      assert.ok(!drawn.html.includes(stored.split(":")[0] + ":") || stored === "not an address at all", `${stored} reaches the page`);
    }
    // Somebody's name before an @ is dropped: the host drawn and opened is the one after it.
    const userinfo = await drawnWith("https://docs.google.com@made-up-host.example/notes");
    assert.deepEqual(userinfo.links, [["https://made-up-host.example/notes", "Open"]]);
    assert.ok(!userinfo.drawn.html.includes("docs.google.com@"), "the part before the @ is drawn");
    // A host that only looks like Google's is opened as itself, never as Google Docs.
    assert.deepEqual((await drawnWith("https://docs.google.com.made-up-host.example/d/1")).links, [["https://docs.google.com.made-up-host.example/d/1", "Open"]]);
    // A host in another script is drawn in the parser's own ASCII form, so it never reads as the host it imitates.
    const mixed = await drawnWith("https://d\u043Ecs.google.com/d/1");
    assert.equal(mixed.links.length, 1);
    assert.match(mixed.links[0][0], /^https:\/\/xn--/);
    assert.equal(mixed.links[0][1], "Open");
    assert.ok(!mixed.drawn.html.includes("\u043E"), "the host is drawn in the script it imitates");
  });

  test("a participant is sent away from another participant's week in their own group, before anything of it is read", async () => {
    reset();
    const before = everything();
    // Dev holds a place in Spring Mondays, as Rahul does; Dev is no facilitator there.
    const drawn = await groupDesk("dev", "rahul", MONDAYS);
    assert.notEqual(drawn.to, null, "Dev reads Rahul's week");
    assert.ok(!drawn.html.includes(RAHUL_ANSWER), "Dev is served Rahul's answer");
    assert.equal(everything(), before, "the refusal wrote something");
  });

  test("the last press of the list draws the line it is handed, and nothing when it is handed none", async () => {
    const pressLast = async (desk) => {
      globalThis.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        const route = url.endsWith("/feedback") ? feedbackRoute : url.endsWith("/work-ratings") ? ratingsRoute : workRead;
        const answer = await w.call("fern", route[init.method], { runId: SPRING }, { body });
        return { ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body };
      };
      const restore = withDocument();
      try {
        const r = makeHandRenderer(DESK_HAND);
        await r.mount(createElement(HandDeskView, { desk }));
        saveButton(r).props.onClick();
        await r.settle();
        return r.elements().filter((el) => el.props.role === "status").map((el) => el.children.join(""));
      } finally {
        restore();
      }
    };
    reset();
    const desk = deskOf(await groupDesk("fern", "mo"));
    assert.equal(desk.nav.next, null, "Mo is not the last of Fern's list");
    assert.ok((await pressLast(desk)).includes("That’s everybody in Spring Tuesdays for week 1."), "the last press says nothing of the list's end");
    reset();
    const silent = deskOf(await groupDesk("fern", "mo"));
    const said = await pressLast({ ...silent, list: { ...silent.list, everybodyRead: null } });
    assert.ok(!said.some((line) => line.startsWith("That’s everybody")), `the last press says ${JSON.stringify(said)}`);
  });

  test("Save and next on the last person still to read opens nobody and says the list's end, though a Read name follows in the list", async () => {
    reset();
    // Ines, placed in Spring Tuesdays and told, with week 1's answer sent and read: under Read, after Mo in Fern's list.
    const INES_ANSWER = "The lamp oil should come from the harbour dues, paid by the ships it guides.";
    world.db.seed("users/ines", account("ines", "Ines Marlow"));
    world.db.seed(`courseEnrolments/${SPRING}__ines`, enrolment("ines", SPRING_GROUP, { runId: SPRING, allocatedEmailAt: TOLD_ON, createdAt: TOLD_ON, updatedAt: TOLD_ON }));
    world.db.seed(`courseExerciseResponses/${rowId("ines", "k1-wa")}`, {
      runId: SPRING, uid: "ines", weekId: "w01", weekNumber: 1, exerciseId: "k1-wa", responseType: "text",
      text: INES_ANSWER, words: INES_ANSWER.split(/\s+/).length, submittedAt: SUBMITTED, firstSentAt: SUBMITTED,
      reviewStatus: "unreviewed", firstWrittenAt: WRITTEN, updatedAt: SUBMITTED,
    });
    world.db.seed(`courseWeekWork/${SPRING}__ines__w01`, { runId: SPRING, uid: "ines", weekId: "w01", weekNumber: 1, submittedAt: SUBMITTED, firstSubmittedAt: SUBMITTED, submitCount: 1, updatedAt: SUBMITTED });
    markRead("ines", "fern");
    const desk = deskOf(await groupDesk("fern", "mo"));
    assert.deepEqual(desk.list.sections.map((section) => [section.key, section.people.map((person) => person.uid)]), [["to-read", ["mo"]], ["read", ["ines"]]]);
    const ines = desk.list.sections[1].people[0];
    // J still moves on to Ines, and their name still opens their week; Save and next does not.
    assert.equal(desk.nav.next, ines.href);
    assert.equal(desk.nav.afterSave, null);
    assert.equal(desk.list.everybodyRead, "That’s everybody in Spring Tuesdays for week 1.");

    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      const route = url.endsWith("/feedback") ? feedbackRoute : url.endsWith("/work-ratings") ? ratingsRoute : workRead;
      const answer = await w.call("fern", route[init.method], { runId: SPRING }, { body });
      return { ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body };
    };
    globalThis.__cwiDeskRouter.pushed = [];
    const restore = withDocument();
    let said;
    try {
      const r = makeHandRenderer(DESK_HAND);
      await r.mount(createElement(HandDeskView, { desk }));
      saveButton(r).props.onClick();
      await r.settle();
      said = r.elements().filter((el) => el.props.role === "status").map((el) => el.children.join(""));
    } finally {
      restore();
    }
    assert.deepEqual(globalThis.__cwiDeskRouter.pushed, [], "Save and next opened somebody already read");
    assert.ok(said.includes("That’s everybody in Spring Tuesdays for week 1."), `the press says ${JSON.stringify(said)}`);
    assert.ok(world.db.read(`courseWeekWork/${SPRING}__mo__w01`).teamRead["k1-wa"], "Mo's answer is not marked read");

    // All groups, for an admin: with somebody else still to read, Save and next opens the next in the list, as
    // before; once everybody else is read, it opens nobody on the last, and with All groups nothing is said.
    reset();
    const all = deskOf(await programmeDesk("zach", "mo"));
    const toRead = all.list.sections.find((section) => section.key === "to-read").people.map((person) => person.uid);
    assert.ok(toRead.length > 1 && toRead.at(-1) !== "mo", `the admin's To read is ${toRead.join(", ")}`);
    assert.notEqual(all.nav.next, null);
    assert.equal(all.nav.afterSave, all.nav.next);
    for (const uid of toRead.slice(0, -1)) markRead(uid);
    const last = deskOf(await programmeDesk("zach", toRead.at(-1)));
    assert.deepEqual(last.list.sections.find((section) => section.key === "to-read").people.map((person) => person.uid), [toRead.at(-1)]);
    assert.notEqual(last.nav.next, null, "nobody is listed after the last to read");
    assert.equal(last.nav.afterSave, null);
    assert.equal(last.list.everybodyRead, null);

  });

  /**
   * A made-up person placed in Spring Tuesdays and told, with week 1's answer
   * sent: `read` marks it read (Fern's mark), `asked` asks for it again after
   * that, and `again` sends a new version after the ask.
   */
  function placed(uid, name, { read = false, asked = null, again = null } = {}) {
    const text = `${name.split(" ")[0]} would have the harbour pay for the lamp, made up for this suite.`;
    world.db.seed(`users/${uid}`, account(uid, name));
    world.db.seed(`courseEnrolments/${SPRING}__${uid}`, enrolment(uid, SPRING_GROUP, { runId: SPRING, allocatedEmailAt: TOLD_ON, createdAt: TOLD_ON, updatedAt: TOLD_ON }));
    world.db.seed(`courseExerciseResponses/${rowId(uid, "k1-wa")}`, {
      runId: SPRING, uid, weekId: "w01", weekNumber: 1, exerciseId: "k1-wa", responseType: "text",
      text, words: text.split(/\s+/).length, submittedAt: SUBMITTED, firstSentAt: SUBMITTED,
      reviewStatus: "unreviewed", firstWrittenAt: WRITTEN, updatedAt: SUBMITTED,
      ...(again ? { text: `${text} And the ships' owners too.`, words: text.split(/\s+/).length + 5, sentAt: again, updatedAt: again } : {}),
    });
    world.db.seed(`courseWeekWork/${SPRING}__${uid}__w01`, { runId: SPRING, uid, weekId: "w01", weekNumber: 1, submittedAt: SUBMITTED, firstSubmittedAt: SUBMITTED, submitCount: 1, updatedAt: SUBMITTED });
    if (read) markRead(uid, "fern");
    if (asked) {
      const ask = { id: `ask-${uid}`, at: asked, byUid: "fern", byRole: "facilitator", kind: "answer", why: "other", wanted: "A sentence on who gains most.", wantedBy: "2027-02-20" };
      world.db.poke(`courseWeekWork/${SPRING}__${uid}__w01`, { askedAgain: { "k1-wa": [ask] } });
    }
  }

  /** Save and next pressed on `desk` as Fern, the routes answering: who it opened, and what it said. */
  async function saveAndNextAsFern(desk) {
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      const route = url.endsWith("/feedback") ? feedbackRoute : url.endsWith("/work-ratings") ? ratingsRoute : workRead;
      const answer = await w.call("fern", route[init.method], { runId: SPRING }, { body });
      return { ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body };
    };
    globalThis.__cwiDeskRouter.pushed = [];
    const restore = withDocument();
    try {
      const r = makeHandRenderer(DESK_HAND);
      await r.mount(createElement(HandDeskView, { desk }));
      saveButton(r).props.onClick();
      await r.settle();
      return { pushed: [...globalThis.__cwiDeskRouter.pushed], said: r.elements().filter((el) => el.props.role === "status").map((el) => el.children.join("")) };
    } finally {
      restore();
    }
  }

  const sectionsOf = (desk) => desk.list.sections.map((section) => [section.key, section.people.map((person) => person.uid)]);
  const hrefOf = (desk, uid) => desk.list.sections.flatMap((section) => section.people).find((person) => person.uid === uid).href;
  const END = "That’s everybody in Spring Tuesdays for week 1.";
  // Made up for this suite, in the morning after the session: Fern's mark, then an ask, then a new version sent after the ask.
  const ASKED = new Date("2027-02-10T09:30:00Z");
  const SENT_AGAIN = new Date("2027-02-10T09:45:00Z");

  test("Save and next on the last to read passes somebody asked again who has sent nothing new: it opens nobody and says the list's end", async () => {
    reset();
    placed("ottilie", "Ottilie Crane", { read: true, asked: ASKED });
    const desk = deskOf(await groupDesk("fern", "mo"));
    assert.deepEqual(sectionsOf(desk), [["to-read", ["mo"]], ["asked-again", ["ottilie"]]]);
    // The list's own count says one is left to read, and the press agrees with it.
    assert.equal(desk.list.left, 1);
    assert.equal(desk.nav.next, hrefOf(desk, "ottilie"), "J no longer moves on to Ottilie");
    assert.equal(desk.nav.afterSave, null);
    assert.equal(desk.list.everybodyRead, END);
    const pressed = await saveAndNextAsFern(desk);
    assert.deepEqual(pressed.pushed, [], "Save and next opened somebody asked again with nothing new");
    assert.ok(pressed.said.includes(END), `the press says ${JSON.stringify(pressed.said)}`);
    assert.ok(world.db.read(`courseWeekWork/${SPRING}__mo__w01`).teamRead["k1-wa"], "Mo's answer is not marked read");
  });

  test("Save and next on the last to read opens somebody skipped above, never the Read name after it", async () => {
    reset();
    placed("aled", "Aled Pryce");
    placed("osric", "Osric Pell", { read: true });
    const desk = deskOf(await groupDesk("fern", "mo"));
    assert.deepEqual(sectionsOf(desk), [["to-read", ["aled", "mo"]], ["read", ["osric"]]]);
    assert.equal(desk.list.left, 2);
    assert.equal(desk.nav.next, hrefOf(desk, "osric"));
    assert.equal(desk.nav.afterSave, hrefOf(desk, "aled"), "Save and next does not go back up to Aled");
    assert.equal(desk.list.everybodyRead, null);
    const pressed = await saveAndNextAsFern(desk);
    assert.deepEqual(pressed.pushed, [hrefOf(desk, "aled")]);
    assert.ok(!pressed.said.includes(END), "the list's end is said with Aled still to read");
  });

  test("Save and next on the last to read opens somebody asked again who has since sent something new", async () => {
    reset();
    placed("ottilie", "Ottilie Crane", { read: true, asked: new Date("2027-02-10T09:15:00Z"), again: SENT_AGAIN });
    const desk = deskOf(await groupDesk("fern", "mo"));
    // A new version first, as To read is ordered; Mo, drawn here, is the last of it.
    assert.deepEqual(sectionsOf(desk), [["to-read", ["ottilie", "mo"]]]);
    assert.equal(desk.list.left, 2);
    assert.equal(desk.nav.next, null);
    assert.equal(desk.nav.afterSave, hrefOf(desk, "ottilie"));
    assert.equal(desk.list.everybodyRead, null);
    const pressed = await saveAndNextAsFern(desk);
    assert.deepEqual(pressed.pushed, [hrefOf(desk, "ottilie")]);
  });

  test("Save and next with nobody else left to read opens nobody and says the list's end, whoever is listed after", async () => {
    reset();
    placed("osric", "Osric Pell", { read: true });
    placed("ottilie", "Ottilie Crane", { read: true, asked: ASKED });
    const desk = deskOf(await groupDesk("fern", "mo"));
    assert.deepEqual(sectionsOf(desk), [["to-read", ["mo"]], ["asked-again", ["ottilie"]], ["read", ["osric"]]]);
    assert.equal(desk.list.left, 1);
    assert.equal(desk.nav.afterSave, null);
    const pressed = await saveAndNextAsFern(desk);
    assert.deepEqual(pressed.pushed, []);
    assert.ok(pressed.said.includes(END), `the press says ${JSON.stringify(pressed.said)}`);
  });

  test("one rule says who has something to read: the list's count, its end line and Save and next all ask it", () => {
    for (const word of ["sent", "late", "changed", "new-version"]) assert.equal(deskLib.hasSomethingToRead(word), true, word);
    for (const word of ["read", "asked-again", "started", "not-started", null]) assert.equal(deskLib.hasSomethingToRead(word), false, String(word));
    const source = readFileSync(join(process.cwd(), "src", "lib", "courses", "coursework", "deskLoad.ts"), "utf8");
    assert.match(source, /const left = counts\.filter\(hasSomethingToRead\)\.length;/);
    assert.match(source, /const othersLeft = listed\.filter\(\(person\) => person\.uid !== uid && hasSomethingToRead\(wordOf\(person\.uid\)\)\)\.length;/);
    assert.match(source, /const waiting = \(person: DeskListLine\) => person\.uid !== uid && hasSomethingToRead\(wordOf\(person\.uid\)\);/);
    // No second rule beside it.
    assert.equal(source.match(/=== "to-read"/g)?.length, 1, "deskLoad.ts decides \"to read\" somewhere else too");
    assert.doesNotMatch(source, /=== "asked-again"/);
  });
});
