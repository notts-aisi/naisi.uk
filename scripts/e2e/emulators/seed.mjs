/**
 * THE SEED: made-up people, a per-course term, and an Autumn-style combined
 * form, written to the Firebase EMULATORS and to nothing else.
 *
 * Refuses to run unless the project id is a reserved `demo-` one and both
 * emulator hosts are set and loopback. Everything is written through the Admin
 * SDK with no credential at all: there is nothing to authenticate, because
 * nothing here can reach a real project.
 *
 * What it writes:
 *  - one Auth account and one `users` document for each of `PEOPLE`, all with
 *    the same emulator-only password;
 *  - a per-course term (`formVersion: 3`) with six intakes: two fellowships
 *    taking applications (the first with shared sections, its own sections, a
 *    link question and a time question), an invitation-only course, one
 *    switched closed, one never opened and one still open after its apply-by
 *    day, each with its course, run and side document. Every run but the late
 *    intake's carries the day its groups go out, which a place's email
 *    promises and without which none is sent: the late intake has none
 *    (`NO_GROUPS_DAY`), so the lead spec can show a place refused for it;
 *  - an Autumn-style combined form (`formVersion: 2`) with one sent
 *    application, as the older form stores it;
 *  - a second per-course term whose one course is under way, with its groups,
 *    places, registers, weeks, written work and feedback (THE RUNNING COURSE,
 *    below, whose header says which journey may change what).
 *
 * Dates are relative to the clock the seed runs on, because the routes under
 * test read `new Date()`: the opening, the apply-by day, the results day, the
 * day groups go out (some five weeks after the seed runs, in London's
 * calendar), week 1 (which is also every run's start), the term's first and
 * last day and the academic year all come from the one `now` handed to
 * `termDocuments`, in the order a real term has (`termDates`). The only fixed
 * dates left are the Autumn-style form's, which describes a term that is over.
 */
import { pathToFileURL } from "node:url";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { ACCEPTED_POLICY_VERSION } from "../lib/firestore.mjs";
import { AUTH_EMULATOR_HOST, FIRESTORE_EMULATOR_HOST, PROJECT_ID, SEEDED_PASSWORD } from "./config.mjs";
import { ALL_PEOPLE, AUTUMN, COURSE, INTAKE, PEOPLE, RUN, RUNNING, SETS, TERM, WORDS } from "./people.mjs";

const DAY = 24 * 60 * 60 * 1000;
const LONDON_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const LOOPBACK = /^127\.0\.0\.1:\d{4,5}$/;

/** Refuses unless every write can only land in an emulator. Called first. */
export function assertEmulatorsOnly(env = process.env) {
  const problems = [];
  if (!String(env.GCLOUD_PROJECT ?? "").startsWith("demo-")) problems.push("GCLOUD_PROJECT is not a demo- project id");
  if (env.GCLOUD_PROJECT !== PROJECT_ID) problems.push(`GCLOUD_PROJECT is not ${PROJECT_ID}`);
  if (!LOOPBACK.test(env.FIRESTORE_EMULATOR_HOST ?? "")) problems.push("FIRESTORE_EMULATOR_HOST is not a loopback host");
  if (!LOOPBACK.test(env.FIREBASE_AUTH_EMULATOR_HOST ?? "")) problems.push("FIREBASE_AUTH_EMULATOR_HOST is not a loopback host");
  if (env.GOOGLE_APPLICATION_CREDENTIALS) problems.push("GOOGLE_APPLICATION_CREDENTIALS is set");
  if (problems.length) {
    throw new Error(`REFUSING to seed: ${problems.join("; ")}. This seed writes only to the emulators the runner starts.`);
  }
}

/** The London calendar day of an instant, as `YYYY-MM-DD`. */
export const londonDay = (at) => LONDON_DAY.format(at);

/** A civil day key moved by whole days (calendar arithmetic, so a clock change cannot move it). */
export function addDays(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The academic year at `at`, as the site writes it (two years, the second cut to two digits): it starts on
 * 1 August, London time. The same rule as `currentAcademicYear` in
 * `src/lib/firestore/users.ts`, which a test holds this to (this file is plain
 * JavaScript run by node and cannot import that one).
 */
export function academicYearAt(at) {
  const [year, month] = londonDay(at).split("-").map(Number);
  const start = month >= 8 ? year : year - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

/**
 * Every date of the seeded per-course term, from one `now`, in a real term's
 * order: opening < apply-by < results day < the day groups go out < week 1 =
 * run start < term's last day, with the term's first day a fortnight before
 * week 1.
 */
export function termDates(now = new Date()) {
  const opened = new Date(now.getTime() - DAY);
  const applyBy = new Date(now.getTime() + 30 * DAY);
  const applyByDay = londonDay(applyBy);
  const week1 = addDays(applyByDay, 8);
  return {
    opened,
    applyBy,
    resultsBy: addDays(applyByDay, 6),
    // The day the groups go out, between the results and week 1: a place's email promises it, and none is sent without it.
    groupsGoOut: addDays(applyByDay, 7),
    week1,
    startsOn: addDays(week1, -14),
    endsOn: addDays(week1, 46),
    academicYear: academicYearAt(new Date(`${week1}T12:00:00Z`)),
    graduation: `${Number(londonDay(now).slice(0, 4)) + 2}-07`,
  };
}

/**
 * The intakes whose course has NO day for its groups to go out. A place's email promises that day, so no place is
 * sent on these: the late intake is the one, and the lead spec shows a place on it refused in the site's sentence.
 * Every other run, the Foundations Fellowship's among them (the one whose places the specs send), has the day.
 */
export const NO_GROUPS_DAY = [INTAKE.late];

function app() {
  assertEmulatorsOnly();
  return getApps().find((a) => a.name === "browser-spec") ?? initializeApp({ projectId: PROJECT_ID }, "browser-spec");
}

export const seedDb = () => getFirestore(app());
export const seedAuth = () => getAuth(app());

const q = (id, text, over = {}) => ({
  id,
  text,
  help: "",
  type: "long",
  options: [],
  minWords: null,
  maxWords: null,
  required: true,
  scored: false,
  ...over,
});

const setDoc = (roundId, scope, label, questions, over = {}) => ({
  roundId,
  role: scope.type === "everybody" ? "everybody" : "stream",
  scope,
  label,
  intro: "",
  applicantLine: "",
  timeQuestion: false,
  questions,
  ...over,
});

const GRID = { version: 1, startMinute: 540, endMinute: 1260, slotMinutes: 15 };

export const userDocument = (who, now = new Date()) => ({
  uid: who.uid,
  email: who.email,
  displayName: who.displayName,
  role: who.role,
  suRecognised: who.suRecognised,
  ...(who.role === "committee" ? { admissionsReviewer: true } : {}),
  showOnMembers: false,
  policyVersion: ACCEPTED_POLICY_VERSION,
  policyAgreedAt: new Date(),
  createdAt: new Date(Date.now() - 60 * DAY),
  profile: {
    preferredName: who.displayName.split(" ")[0],
    ...(who.universityEmail ? { universityEmail: who.universityEmail, ...(who.uniConfirmed === false ? {} : { uniEmailVerifiedAt: new Date(Date.now() - 50 * DAY) }) } : {}),
    status: "undergraduate",
    subject: "BA Philosophy",
    expectedGraduation: termDates(now).graduation,
    motivation: "I want to know which arguments hold up.",
  },
});

function intakeEntry(dates, over) {
  return {
    kind: "fellowship",
    pitch: "",
    facts: "",
    starts: "",
    places: 12,
    groupCount: null,
    groupSize: "",
    reviewerUids: [],
    useScores: true,
    closed: false,
    crest: null,
    emailWording: {},
    resultsBy: dates.resultsBy,
    week1: dates.week1,
    joinMode: "form",
    applications: "open",
    ...over,
  };
}

const runDoc = (courseId, courseTitle, runLabel, over) => ({
  courseId,
  courseTitle,
  label: runLabel,
  status: "draft",
  enrolMode: "admissions",
  weekPlan: [
    { kind: "week", weekNumber: 1, weekId: "w01" },
    { kind: "week", weekNumber: 2, weekId: "w02" },
  ],
  applicationForm: [],
  applicationsOpenAt: null,
  applicationsCloseAt: null,
  applicationCap: null,
  admissionsReviewerUids: [],
  runFacilitatorUids: [],
  trackLeadUids: [],
  applicationCounts: { pending: 0, accepted: 0, rejected: 0, waitlisted: 0, withdrawn: 0 },
  groupCount: 0,
  enrolledCount: 0,
  archived: false,
  authorUid: PEOPLE.admin.uid,
  ...over,
});

/** The documents of the per-course term, by path. */
export function termDocuments(now = new Date()) {
  const dates = termDates(now);
  const { opened, applyBy } = dates;
  const entry = (over) => intakeEntry(dates, over);
  const docs = {};
  const lead = PEOPLE.lead.uid;
  const reviewers = [PEOPLE.reviewerOne.uid, PEOPLE.reviewerTwo.uid];
  const intakes = {
    [INTAKE.foundations]: entry({
      name: "Foundations Fellowship",
      shortName: "Foundations",
      leadUid: lead,
      reviewerUids: reviewers,
      runId: RUN.foundations,
      courseId: COURSE.foundations,
      opensAt: opened,
      applyBy,
    }),
    [INTAKE.policy]: entry({
      name: "Policy Fellowship",
      shortName: "Policy",
      leadUid: lead,
      reviewerUids: reviewers,
      runId: RUN.policy,
      courseId: COURSE.policy,
      opensAt: opened,
      applyBy,
    }),
    [INTAKE.incubator]: entry({
      kind: "incubator",
      name: "Research Incubator",
      shortName: "Incubator",
      leadUid: PEOPLE.otherLead.uid,
      runId: RUN.incubator,
      courseId: COURSE.incubator,
      joinMode: "invitation",
      applications: "draft",
      opensAt: null,
      applyBy: null,
    }),
    // Open while the seeded applications are sent, and switched closed after them (`closeTheClosedIntake`):
    // somebody who sent to it then holds applications on no course that still takes one.
    [INTAKE.closed]: entry({
      name: "Closed Fellowship",
      shortName: "Closed",
      leadUid: lead,
      runId: RUN.closed,
      courseId: COURSE.closed,
      applications: "open",
      opensAt: new Date(now.getTime() - 20 * DAY),
      applyBy: new Date(now.getTime() + 5 * DAY),
    }),
    // Switched open, and its apply-by day has passed: it takes an application and marks it late.
    [INTAKE.late]: entry({
      name: "Late Fellowship",
      shortName: "Late",
      leadUid: lead,
      reviewerUids: reviewers,
      runId: RUN.late,
      courseId: COURSE.late,
      applications: "open",
      opensAt: new Date(now.getTime() - 20 * DAY),
      applyBy: new Date(now.getTime() - 2 * DAY),
    }),
    [INTAKE.draft]: entry({
      name: "Draft Fellowship",
      shortName: "Draft",
      leadUid: lead,
      runId: RUN.draft,
      courseId: COURSE.draft,
      applications: "draft",
      opensAt: null,
      applyBy: null,
    }),
  };
  const programmeIds = Object.keys(intakes);
  const setIds = Object.values(SETS);
  docs[`admissionRounds/${TERM}`] = {
    kind: "enrolment",
    label: "Spring 2027",
    slug: "spring-2027",
    blurb: "",
    academicYear: dates.academicYear,
    status: "draft",
    opensAt: null,
    closesAt: null,
    decisionsByDate: null,
    stageIds: [],
    availabilityGrid: GRID,
    applicationCounts: { draft: 0, submitted: 0 },
    reviewerUids: [lead, PEOPLE.otherLead.uid, ...reviewers],
    finalDeciderUid: null,
    reminderOffsets: [],
    outcomeRunIds: [],
    archived: false,
    authorUid: PEOPLE.admin.uid,
    createdAt: new Date(now.getTime() - 30 * DAY),
    formVersion: 3,
    startsOn: dates.startsOn,
    endsOn: dates.endsOn,
    sharedLockedAt: null,
    programmeIds,
    programmes: intakes,
    questionSetIds: setIds,
  };
  const set = (id, scope, label, questions, over) => {
    docs[`admissionRounds/${TERM}/questionSets/${id}`] = setDoc(TERM, scope, label, questions, over);
  };
  set(SETS.sharedAbout, { type: "everybody" }, "AI and AI safety", [
    q("hope", "What do you hope to get out of this?", { minWords: 5, maxWords: 80, scored: true }),
    q("note", "Anything else you would like us to know?", { type: "short", required: false }),
  ]);
  set(SETS.sharedWeek, { type: "everybody" }, "Your week", [
    q("weekgrid", "When are you free?", { type: "grid", required: false }),
    q("how", "How much have you looked into AI safety?", { type: "choice", options: ["Not at all", "A little", "A lot"], required: false }),
  ]);
  set(SETS.foundationsOwn, { type: "programme", programmeId: INTAKE.foundations }, "The reading", [
    q("explain", "Explain what the first reading argues.", { minWords: 3, maxWords: 80, scored: true }),
    q("link", "A link to something you have written.", { type: "link", required: false }),
    q("cv", "A link to your CV, on Google Drive or Google Docs.", { type: "link", required: false, googleOnly: true }),
  ]);
  set(
    SETS.foundationsTime,
    { type: "programme", programmeId: INTAKE.foundations },
    "Your times",
    [q("which", "Which evenings suit you best?", { type: "short", required: false })],
    { timeQuestion: true },
  );
  set(SETS.policyOwn, { type: "programme", programmeId: INTAKE.policy }, "Why policy", [q("why", "Why this course?", { type: "short" })]);
  set(SETS.incubatorOwn, { type: "programme", programmeId: INTAKE.incubator }, "Your project", [q("idea", "What would you work on?", { type: "short" })]);
  set(SETS.closedOwn, { type: "programme", programmeId: INTAKE.closed }, "Closed course", [q("why", "Why this course?", { type: "short" })]);
  set(SETS.lateOwn, { type: "programme", programmeId: INTAKE.late }, "Late course", [q("why", "Why this course?", { type: "short" })]);
  set(SETS.draftOwn, { type: "programme", programmeId: INTAKE.draft }, "Draft course", [q("why", "Why this course?", { type: "short" })]);

  const meta = [
    // Applications open is the status the first offer moves a draft run to; the drafts below move there with their first offer.
    [INTAKE.foundations, COURSE.foundations, RUN.foundations, "Foundations Fellowship", "fellowship", "agi-strategy", "applications-open"],
    [INTAKE.policy, COURSE.policy, RUN.policy, "Policy Fellowship", "fellowship", "technical-ai-safety", "draft"],
    [INTAKE.incubator, COURSE.incubator, RUN.incubator, "Research Incubator", "incubator", "alignment", "draft"],
    [INTAKE.closed, COURSE.closed, RUN.closed, "Closed Fellowship", "fellowship", "agi-strategy", "draft"],
    [INTAKE.late, COURSE.late, RUN.late, "Late Fellowship", "fellowship", "agi-strategy", "applications-open"],
    [INTAKE.draft, COURSE.draft, RUN.draft, "Draft Fellowship", "fellowship", "agi-strategy", "draft"],
  ];
  for (const [intakeId, courseId, runId, title, kind, colour, status] of meta) {
    docs[`courses/${courseId}`] = { title, status: "published", kind, colour };
    docs[`courseRuns/${runId}`] = runDoc(courseId, title, "Spring 2027", {
      status,
      academicYear: dates.academicYear,
      startDate: dates.week1,
      // Stored as the run's own Groups go out writer stores it: a London day, or null when it is not set.
      groupsGoOutOn: NO_GROUPS_DAY.includes(intakeId) ? null : dates.groupsGoOut,
    });
    docs[`intakeSettings/${TERM}__${intakeId}`] = {
      termId: TERM,
      intakeId,
      reviewMode: "everyone",
      reviewsNeeded: 1,
      batches: [],
      emailTests: {},
      outcomeWording: {},
      questionsLockedAt: null,
    };
  }
  return docs;
}

/** Switches the closed intake closed, after the applications to it have been sent. */
export async function closeTheClosedIntake() {
  const past = new Date(Date.now() - 2 * DAY);
  await seedDb()
    .doc(`admissionRounds/${TERM}`)
    .update({
      [`programmes.${INTAKE.closed}.applications`]: "closed",
      [`programmes.${INTAKE.closed}.applyBy`]: past,
    });
}

/** The Autumn-style combined form with one sent application, as the older form stores it. */
export function autumnDocuments(now = new Date()) {
  const docs = {};
  const sentAt = new Date(now.getTime() - 60 * DAY);
  docs[`admissionRounds/${AUTUMN.round}`] = {
    formVersion: 2,
    kind: "enrolment",
    label: "Autumn 2026",
    slug: "autumn-2026",
    status: "deciding",
    archived: false,
    opensAt: new Date(now.getTime() - 90 * DAY),
    closesAt: new Date(now.getTime() - 70 * DAY),
    decisionsByDate: "2026-10-23",
    availabilityGrid: GRID,
    applicationCounts: { draft: 0, submitted: 1 },
    reviewerUids: [PEOPLE.lead.uid],
    programmeIds: [AUTUMN.programme],
    programmes: {
      [AUTUMN.programme]: {
        kind: "fellowship",
        name: "Autumn Fellowship",
        shortName: "Autumn",
        pitch: "",
        facts: "6 WEEKS",
        starts: "w/c 26 Oct",
        groupSize: "Up to 8",
        groupCount: 2,
        places: 4,
        leadUid: PEOPLE.lead.uid,
        reviewerUids: [],
        useScores: true,
        closed: false,
        runId: RUN.autumn,
        courseId: COURSE.autumn,
        emailWording: {},
      },
    },
    questionSetIds: [AUTUMN.set],
    asksFacilitating: false,
    invitationReplyBy: "2026-10-25",
    revealOtherReviews: false,
    noOfferWording: null,
    decisionsSentAt: null,
    decisionsSentByUid: null,
  };
  docs[`admissionRounds/${AUTUMN.round}/questionSets/${AUTUMN.set}`] = {
    roundId: AUTUMN.round,
    intro: "",
    role: "general",
    scope: { type: "kind", kind: "fellowship" },
    label: "Fellowships",
    questions: [{ ...q("why", "Why this term?"), optionsFromRanking: false, wordLimit: null }],
  };
  docs[`courses/${COURSE.autumn}`] = { title: "Autumn Fellowship", status: "published" };
  docs[`courseRuns/${RUN.autumn}`] = runDoc(COURSE.autumn, "Autumn Fellowship", "Autumn 2026", {
    status: "applications-open",
    academicYear: "2026/27",
    startDate: "2026-10-26",
  });
  const who = PEOPLE.autumn;
  const content = {
    aboutYou: {
      fullName: who.displayName,
      preferredName: who.displayName.split(" ")[0],
      universityEmail: who.universityEmail,
      universityEmailVerified: true,
      status: "undergraduate",
      statusOther: "",
      subject: "BA Philosophy",
      expectedGraduation: termDates(now).graduation,
      motivation: AUTUMN.motivation,
      interests: "Governance",
    },
    rankedProgrammeIds: [AUTUMN.programme],
    wantsToFacilitate: null,
    answers: { [AUTUMN.set]: { why: AUTUMN.answer } },
    availability: { ...GRID, days: ["", "000000000fff", "", "", "", "", ""] },
    suMembership: "yes",
  };
  docs[`admissionApplications/${AUTUMN.round}__${who.uid}`] = {
    formVersion: 2,
    roundId: AUTUMN.round,
    uid: who.uid,
    email: who.email,
    displayName: who.displayName,
    draft: content,
    sent: content,
    status: "submitted",
    submittedAt: sentAt,
    sentAt,
    withdrawnAt: null,
    result: null,
    invitation: null,
    attendance: null,
    createdAt: sentAt,
    updatedAt: sentAt,
  };
  return docs;
}

/*
 * ─── THE RUNNING COURSE ─────────────────────────────────────────────────────
 *
 * A second per-course term (`RUNNING.term`), apart from `TERM` so neither
 * moves the other, with one intake whose run is UNDER WAY: week 2 of 3, the
 * week the seed's own clock is in. Weeks 1 and 2 are marked ready; week 3 is
 * written and NOT ready, so a register of this week finished by a journey
 * emails nobody (the group's email about its next session goes only for a week
 * marked ready). The intake's lead is the suite's lead, and its admin the
 * suite's admin.
 *
 * Every date comes from the seed's clock (`runningDates`), never a written
 * one. The run starts eight days before today in London, so week 2's seven
 * days began YESTERDAY, and each group's session is dated as the site dates
 * one (`src/lib/courses/sessions.ts`: the week's first day plus the days to the
 * group's weekday, at its London time):
 *
 *   group  facilitator   meets (week 2)               people
 *   A      Tobin         yesterday, 6pm to 8pm        Rhys, Juno, Cass, Wynn, Ottilie
 *   B      Greer         tomorrow, 6pm to 8pm         Perrin, Sloane (and Wynn this week)
 *   C      Ansel         the day after, 6pm to 8pm    Hollis (at D this week)
 *   D      Delphine      yesterday, 2pm to 4pm        Fenna, Lowen, Bram (and Hollis this week)
 *
 * Week 1's four sessions are a week earlier, and every week 1 register is
 * finished, taken by its group's facilitator. Week 1 is therefore over for
 * every group: it is the coursework's reading list's week, with answers sent
 * by Rhys, Juno, Cass, Perrin, Hollis and Fenna, none of them read yet, and one
 * piece of feedback on Rhys's that nobody has emailed.
 *
 * A this week: Juno said "joining online" and Cass "can't make it", the
 * day before, as their own presses write them on the session's register; Wynn
 * goes to B's session instead, as the one-week swap stores it (on the place,
 * and a line of history on each group);
 * Ottilie was placed yesterday morning, so Ottilie's place runs from week 2. A's
 * week 2 register is FINISHED by Tobin: Rhys, Juno (online) and Ottilie came,
 * Cass is excused on Cass's own word.
 *
 * D this week: Fenna said "joining online" and Lowen "can't make it",
 * the day before; Hollis, of C, goes to D's session instead of C's, arranged
 * the day before as the one-week swap stores it (the visit on the place and a
 * line of history on each group), so D's register has a visitor's line; the
 * register itself is NOT taken. C keeps its own room for the four choices'
 * swap: its one person is away this week.
 *
 * WHO MAY CHANGE WHAT. A Finish cannot be undone, so each journey that
 * finishes something has a session nobody else finishes:
 *
 *   journey                        may change                                  may only read
 *   the session report             Tobin's report on A's week 2 session,       every register, place and
 *   (session.spec.mjs)             its note about Rhys                         piece of work
 *   the coursework grid            the first-read time of Cass's week 1        everything else
 *   (coursework.spec.mjs)          answer (the reading view stamps it); it
 *                                  opens and closes the feedback emails' list
 *                                  and sends nothing
 *   the register (to come)        D's week 2 register (Delphine, Fenna, Lowen,  A's, B's and C's registers;
 *                                  Bram, and Hollis visiting): its lines and   nothing of A's week 2 report
 *                                  its Finish
 *   the four choices (to come)     Perrin's and Sloane's word for B's week 2   everything else
 *                                  session (tomorrow), and a swap into C's
 *                                  week 2 session
 *
 * Mail: nothing here is sent. The journeys above it that press a writer of a
 * person's word (the four choices) email the group's facilitators as those
 * writers do; the two built so far email nobody.
 *
 * FOR WHOEVER WRITES THE NEXT JOURNEY ON THIS WORLD:
 *  - The world is dated when the seed runs, before the build and before the
 *    specs. A run that crosses London midnight between the seed and a spec
 *    reads a world a day older: "yesterday" is two days ago and B's
 *    "tomorrow" is today. So NO JOURNEY ASSERTS A DAY'S NAME, A DATE AS
 *    DRAWN, OR "tomorrow": assert what the site says about the session, not
 *    which day it falls on.
 *  - A change to a finished register is a facilitator's request for a
 *    correction (`POST /api/courses/groups/[groupId]/attendance/requests`),
 *    decided on the Requests page by an admin or the programme's lead, never
 *    by the person who asked. Asking emails nobody, and neither does
 *    approving it.
 *  - Neither journey built on this world can be repeated in one world: they
 *    have no reset (`SPEC_RESETS` in the runner), so `--repeat` refuses them,
 *    and each repeat is a whole run (fresh emulators, a fresh seed). A reset
 *    for the session report would have to delete Tobin's report on A's week
 *    2 session (`courseSessionReports`, `sessionReportId` of the run, A,
 *    "w02" and Tobin); one for the coursework grid would have to take the
 *    first-read time off Cass's week 1 record, and rewrite
 *    `runningDocuments()` whole for both.
 */

const WEEKDAY = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();
const LONDON_WALL = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const wallOf = (at) => {
  const parts = Object.fromEntries(LONDON_WALL.formatToParts(at).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
};

/**
 * The instant a London wall clock names (`key` a London day, `time` "HH:MM"): London is an hour ahead of UTC in
 * summer and level with it in winter, so of the two candidates the one that reads back as that wall clock is it. The
 * seed only names whole hours from 9am to 8pm, so the hour the clocks skip or repeat never comes up.
 */
export function londonInstant(key, time) {
  const [y, m, d] = key.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const utc = Date.UTC(y, m - 1, d, hour, minute);
  for (const offsetMinutes of [0, 60]) {
    const at = new Date(utc - offsetMinutes * 60_000);
    if (wallOf(at) === `${key} ${time}`) return at;
  }
  throw new Error(`no instant reads as ${key} ${time} in London`);
}

/** Each group's weekly session, as a group stores it: its weekday (0 is Sunday) from the seed's clock. */
const RUNNING_SESSIONS = {
  a: { start: "18:00", minutes: 120, room: "Room 101" },
  b: { start: "18:00", minutes: 120, room: "Room 102" },
  c: { start: "18:00", minutes: 120, room: "Room 103" },
  d: { start: "14:00", minutes: 120, room: "Room 104" },
};

/**
 * EVERY DATE OF THE RUNNING COURSE, from one `now`. The run starts eight days before today in London, so week 2's
 * slot began yesterday: A and D meet on yesterday's weekday, B on tomorrow's and C on the day after's. Every session
 * is dated as the site dates one: the day its week's slot starts (the run's start plus seven days a week), moved on
 * to the group's weekday, at the group's London time.
 */
export function runningDates(now = new Date()) {
  const today = londonDay(now);
  const yesterday = addDays(today, -1);
  const startDate = addDays(yesterday, -7);
  const weekdays = { a: WEEKDAY(yesterday), b: WEEKDAY(addDays(today, 1)), c: WEEKDAY(addDays(today, 2)), d: WEEKDAY(yesterday) };
  /** The London day a group's session of a week falls on, as the site's resolver works it out. */
  const sessionDay = (group, weekNumber) => {
    const slot = addDays(startDate, (weekNumber - 1) * 7);
    return addDays(slot, (weekdays[group] - WEEKDAY(slot) + 7) % 7);
  };
  const session = (group, weekNumber) => {
    const startsAt = londonInstant(sessionDay(group, weekNumber), RUNNING_SESSIONS[group].start);
    return { startsAt, endsAt: new Date(startsAt.getTime() + RUNNING_SESSIONS[group].minutes * 60_000) };
  };
  const at = (dayOffsetFromStart, time) => londonInstant(addDays(startDate, dayOffsetFromStart), time);
  return {
    today,
    yesterday,
    startDate,
    weekdays,
    sessionDay,
    session,
    opensAt: at(-50, "09:00"),
    applyBy: at(-30, "12:00"),
    resultsBy: addDays(startDate, -12),
    groupsGoOut: addDays(startDate, -6),
    /** When the four groups were made, and when each was given its facilitator. */
    groupsMadeAt: at(-20, "10:00"),
    facilitatorsNamedAt: at(-19, "10:00"),
    /** When each place was sent, which put the person on the run's list. */
    handedOverAt: at(-12, "10:00"),
    /** When Publish told everybody placed before the course began. */
    toldAt: at(-6, "18:00"),
    /** When weeks 1 and 2 were marked ready, and week 3 written. */
    weeksReadyAt: at(-8, "10:00"),
    /** When the six week 1 answers were sent: after the groups went out, before any of week 1's sessions. */
    answersSentAt: at(-2, "12:00"),
    /** When Ottilie was placed and told: week 2's first morning, so that place runs from week 2. */
    lateJoinerAt: londonInstant(yesterday, "09:00"),
    /** When Juno, Cass, Wynn, Hollis, Fenna and Lowen said what they would do this week: the day before. */
    saidAt: londonInstant(addDays(yesterday, -1), "12:00"),
    /** When Tobin wrote feedback on Rhys's week 1 answer: the morning after A's week 1 session. */
    feedbackAt: at(1, "10:00"),
    startsOn: addDays(startDate, -14),
    endsOn: addDays(startDate, 35),
    academicYear: academicYearAt(new Date(`${startDate}T12:00:00Z`)),
  };
}

const RUNNING_TITLE = RUNNING.title;
const RUNNING_LABEL = "Running term";

/**
 * Who is in which group, and how their place stands. Facilitators hold no place: each has the seat on the run that
 * naming them writes (`role: "facilitator"`, in no group), which is not a place.
 */
const RUNNING_PLACES = {
  runRhys: { group: "a" },
  runJuno: { group: "a" },
  runCass: { group: "a" },
  runWynn: { group: "a", visitsThisWeek: "b" },
  runOttilie: { group: "a", late: true },
  runPerrin: { group: "b" },
  runSloane: { group: "b" },
  runHollis: { group: "c", visitsThisWeek: "d" },
  runFenna: { group: "d" },
  runLowen: { group: "d" },
  runBram: { group: "d" },
};
const RUNNING_FACILITATORS = { a: "runFacA", b: "runFacB", c: "runFacC", d: "runFacD" };
const RUNNING_GROUP_NAMES = { a: "Alder", b: "Birch", c: "Cedar", d: "Damson" };
/** Who sent week 1's written answer. */
const SENT_WEEK_ONE = ["runRhys", "runJuno", "runCass", "runPerrin", "runHollis", "runFenna"];

/** A week of the running course: one part with a reading and a written answer, as the week editor stores blocks. */
function runningWeek(weekNumber, ready, at) {
  const k = `rt${weekNumber}`;
  const text = (words) => [{ type: "p", runs: [{ text: words }] }];
  return {
    weekNumber,
    title: RUNNING.weekTitle(weekNumber),
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: ready,
    ready,
    ...(ready ? { readyAt: at, readyByUid: PEOPLE.lead.uid } : {}),
    blocks: [
      {
        id: `${k}-p1`,
        type: "part",
        title: `A made-up part of week ${weekNumber}`,
        time: "About 30 minutes",
        framing: [],
        blocks: [
          {
            id: `${k}-s1`,
            type: "source",
            kind: "read",
            lead: "",
            title: `A made-up reading for week ${weekNumber}`,
            url: "https://example.com/running-reading",
            by: "A made-up writer",
            date: "",
            time: "20 minutes",
            compute: "",
            note: [],
          },
          {
            id: RUNNING.answer(weekNumber),
            type: "writtenAnswer",
            prompt: text(`Write a few made-up lines about week ${weekNumber}.`),
            boxes: [],
            guidance: [],
            words: null,
            due: "dayBefore",
          },
        ],
      },
    ],
  };
}

/** A finished register, as marking it and pressing Finish leave it: `lines` is uid to mark, `online` the uids who came online. */
function finishedRegister({ group, weekNumber, lines, online = [], excusedOnTheirWord = {}, onlineSaid = {}, dates }) {
  const facilitator = PEOPLE[RUNNING_FACILITATORS[group]].uid;
  const { startsAt, endsAt } = dates.session(group, weekNumber);
  const markedAt = new Date(endsAt.getTime() - 30 * 60_000);
  const pushedAt = new Date(endsAt.getTime() + 5 * 60_000);
  const records = {};
  const setBy = {};
  const where = {};
  for (const [uid, mark] of Object.entries(lines)) {
    records[uid] = mark;
    if (excusedOnTheirWord[uid]) {
      setBy[uid] = { byUid: uid, at: excusedOnTheirWord[uid], how: "self" };
      continue;
    }
    setBy[uid] = { byUid: facilitator, at: markedAt, how: "facilitator" };
    where[uid] = online.includes(uid);
  }
  const said = Object.keys(excusedOnTheirWord);
  return {
    runId: RUNNING.run,
    groupId: RUNNING.groups[group],
    weekNumber,
    occurrence: 1,
    records,
    online: where,
    setBy,
    ...(said.length ? { excusedInAdvance: Object.fromEntries(said.map((uid) => [uid, excusedOnTheirWord[uid]])), missedEmailed: Object.fromEntries(said.map((uid) => [uid, excusedOnTheirWord[uid]])) } : {}),
    ...(Object.keys(onlineSaid).length ? { onlineSaid, onlineEmailed: onlineSaid } : {}),
    facilitatorRecord: { [facilitator]: { state: "there", byUid: facilitator, at: pushedAt, how: "finish" } },
    markedByUid: facilitator,
    shape: 2,
    sessionAt: startsAt,
    updatedAt: pushedAt,
    pushedAt,
    pushedByUid: facilitator,
  };
}

/** A person's attendance figures as Finish rebuilds them, from the finished registers that hold a line of theirs. */
function rollupFrom(uid, registers) {
  const rollup = { sessionsHeld: 0, attendedInFull: 0, late: 0, leftEarly: 0, absent: 0, excused: 0, online: 0, lastPushedSessionKey: null, lastComputedAt: null };
  for (const register of registers) {
    const mark = register.records[uid];
    if (!mark || !register.pushedAt) continue;
    rollup.sessionsHeld += 1;
    if (mark === "present") rollup.attendedInFull += 1;
    if (mark === "late") rollup.late += 1;
    if (mark === "left-early") rollup.leftEarly += 1;
    if (mark === "absent") rollup.absent += 1;
    if (mark === "excused") rollup.excused += 1;
    if (register.online[uid] === true) rollup.online += 1;
    rollup.lastPushedSessionKey = `w${String(register.weekNumber).padStart(2, "0")}`;
    rollup.lastComputedAt = register.pushedAt;
  }
  return rollup;
}

/** The documents of the running course, by path. */
export function runningDocuments(now = new Date()) {
  const dates = runningDates(now);
  const docs = {};
  const uidOf = (key) => PEOPLE[key].uid;
  const intake = intakeEntry(dates, {
    name: RUNNING_TITLE,
    shortName: "Running",
    leadUid: PEOPLE.lead.uid,
    runId: RUNNING.run,
    courseId: RUNNING.course,
    applications: "closed",
    opensAt: dates.opensAt,
    applyBy: dates.applyBy,
    resultsBy: dates.resultsBy,
    week1: dates.startDate,
  });
  docs[`admissionRounds/${RUNNING.term}`] = {
    kind: "enrolment",
    label: RUNNING_LABEL,
    slug: "running-term",
    blurb: "",
    academicYear: dates.academicYear,
    status: "draft",
    opensAt: null,
    closesAt: null,
    decisionsByDate: null,
    stageIds: [],
    availabilityGrid: GRID,
    applicationCounts: { draft: 0, submitted: 0 },
    reviewerUids: [PEOPLE.lead.uid],
    finalDeciderUid: null,
    reminderOffsets: [],
    outcomeRunIds: [],
    archived: false,
    authorUid: PEOPLE.admin.uid,
    createdAt: new Date(dates.opensAt.getTime() - 10 * DAY),
    formVersion: 3,
    startsOn: dates.startsOn,
    endsOn: dates.endsOn,
    sharedLockedAt: null,
    programmeIds: [RUNNING.intake],
    programmes: { [RUNNING.intake]: intake },
    questionSetIds: [],
  };
  docs[`intakeSettings/${RUNNING.term}__${RUNNING.intake}`] = {
    termId: RUNNING.term,
    intakeId: RUNNING.intake,
    reviewMode: "everyone",
    reviewsNeeded: 1,
    batches: [],
    emailTests: {},
    outcomeWording: {},
    questionsLockedAt: null,
  };
  docs[`courses/${RUNNING.course}`] = { title: RUNNING_TITLE, status: "published", kind: "fellowship", colour: "agi-strategy" };
  docs[`courseRuns/${RUNNING.run}`] = runDoc(RUNNING.course, RUNNING_TITLE, RUNNING_LABEL, {
    status: "running",
    academicYear: dates.academicYear,
    startDate: dates.startDate,
    groupsGoOutOn: dates.groupsGoOut,
    weekPlan: [1, 2, 3].map((weekNumber) => ({ kind: "week", weekNumber, weekId: `w0${weekNumber}` })),
    groupCount: Object.keys(RUNNING.groups).length,
    // Every place was sent and handed over to the run's list (accepted), and the run's `enrolledCount` counts only
    // people who signed themselves up, which nobody here did.
    applicationCounts: { pending: 0, accepted: Object.keys(RUNNING_PLACES).length, rejected: 0, waitlisted: 0, withdrawn: 0 },
    enrolledCount: 0,
  });
  for (const weekNumber of [1, 2, 3]) {
    docs[`courseRuns/${RUNNING.run}/weeks/w0${weekNumber}`] = runningWeek(weekNumber, weekNumber < 3, dates.weeksReadyAt);
  }
  // The groups, as adding a group writes one, then each given its facilitator and its people (the last of those
  // writes is the group's `updatedAt`); each facilitator's seat on the run, as naming them writes it.
  for (const [group, groupId] of Object.entries(RUNNING.groups)) {
    const session = RUNNING_SESSIONS[group];
    const places = Object.values(RUNNING_PLACES).filter((place) => place.group === group);
    docs[`courseGroups/${groupId}`] = {
      runId: RUNNING.run,
      courseId: RUNNING.course,
      name: RUNNING_GROUP_NAMES[group],
      facilitatorUids: [uidOf(RUNNING_FACILITATORS[group])],
      capacity: 8,
      memberCount: places.length,
      session: { weekday: dates.weekdays[group], startTimeLocal: session.start, durationMinutes: session.minutes, location: session.room, meetingUrl: null, notes: "" },
      sessionOverrides: {},
      archived: false,
      createdAt: dates.groupsMadeAt,
      updatedAt: places.some((place) => place.late) ? dates.lateJoinerAt : dates.toldAt,
    };
    const facilitator = uidOf(RUNNING_FACILITATORS[group]);
    docs[`courseEnrolments/${RUNNING.run}__${facilitator}`] = {
      runId: RUNNING.run,
      courseId: RUNNING.course,
      uid: facilitator,
      groupId: null,
      status: "active",
      role: "facilitator",
      applicationId: null,
      joinedWeekNumber: 1,
      createdAt: dates.facilitatorsNamedAt,
      updatedAt: dates.facilitatorsNamedAt,
    };
  }

  // The registers: every week 1 register finished, A's week 2 finished, D's week 2 holding only what two people said.
  const ofGroup = (group, without = []) =>
    Object.entries(RUNNING_PLACES)
      .filter(([key, place]) => place.group === group && !place.late && !without.includes(key))
      .map(([key]) => uidOf(key));
  const present = (uids) => Object.fromEntries(uids.map((uid) => [uid, "present"]));
  const registers = [];
  for (const group of Object.keys(RUNNING.groups)) {
    registers.push(finishedRegister({ group, weekNumber: 1, lines: present(ofGroup(group)), dates }));
  }
  const juno = uidOf("runJuno");
  const cass = uidOf("runCass");
  registers.push(
    finishedRegister({
      group: "a",
      weekNumber: 2,
      lines: { ...present([uidOf("runRhys"), juno, uidOf("runOttilie")]), [cass]: "excused" },
      online: [juno],
      excusedOnTheirWord: { [cass]: dates.saidAt },
      onlineSaid: { [juno]: dates.saidAt },
      dates,
    }),
  );
  for (const register of registers) {
    docs[`courseAttendance/${RUNNING.run}__${register.groupId}__w0${register.weekNumber}`] = register;
  }
  const fenna = uidOf("runFenna");
  const lowen = uidOf("runLowen");
  // As the "joining online" and "can't make it" presses leave a register nobody has marked: their words, and nothing else.
  docs[`courseAttendance/${RUNNING.run}__${RUNNING.groups.d}__w02`] = {
    runId: RUNNING.run,
    groupId: RUNNING.groups.d,
    weekNumber: 2,
    occurrence: 1,
    onlineSaid: { [fenna]: dates.saidAt },
    onlineEmailed: { [fenna]: dates.saidAt },
    records: { [lowen]: "excused" },
    excusedInAdvance: { [lowen]: dates.saidAt },
    missedEmailed: { [lowen]: dates.saidAt },
    setBy: { [fenna]: { byUid: fenna, at: dates.saidAt, how: "self" }, [lowen]: { byUid: lowen, at: dates.saidAt, how: "self" } },
    sessionAt: dates.session("d", 2).startsAt,
  };

  // The places: each person on the run's list as the sending of a place hands them over, then placed (the first
  // placement's seat, pointing at that row) and told their group; Ottilie placed late, from week 2; Wynn's visit to B
  // and Hollis's to D this week, each with the two lines of group history the one-week swap writes beside it.
  for (const [key, place] of Object.entries(RUNNING_PLACES)) {
    const uid = uidOf(key);
    const toldAt = place.late ? dates.lateJoinerAt : dates.toldAt;
    const handedOverAt = place.late ? dates.lateJoinerAt : dates.handedOverAt;
    docs[`courseApplications/${RUNNING.run}__${uid}`] = {
      runId: RUNNING.run,
      courseId: RUNNING.course,
      uid,
      displayName: PEOPLE[key].displayName,
      status: "accepted",
      fromForm: { roundId: RUNNING.term, programmeId: RUNNING.intake },
      createdAt: handedOverAt,
      updatedAt: handedOverAt,
    };
    docs[`courseEnrolments/${RUNNING.run}__${uid}`] = {
      runId: RUNNING.run,
      courseId: RUNNING.course,
      uid,
      groupId: RUNNING.groups[place.group],
      status: "active",
      role: "learner",
      applicationId: `${RUNNING.run}__${uid}`,
      joinedWeekNumber: place.late ? RUNNING.currentWeek : 1,
      allocatedEmailAt: toldAt,
      allocatedEmailDelivery: "sent",
      toldGroupId: RUNNING.groups[place.group],
      attendance: rollupFrom(uid, registers),
      ...(place.visitsThisWeek
        ? { visits: [{ weekNumber: RUNNING.currentWeek, groupId: RUNNING.groups[place.visitsThisWeek], arrangedByUid: uid, arrangedAt: dates.saidAt }] }
        : {}),
      createdAt: toldAt,
      updatedAt: place.visitsThisWeek ? dates.saidAt : toldAt,
    };
    if (place.visitsThisWeek) {
      const home = { id: RUNNING.groups[place.group], name: RUNNING_GROUP_NAMES[place.group] };
      const host = { id: RUNNING.groups[place.visitsThisWeek], name: RUNNING_GROUP_NAMES[place.visitsThisWeek] };
      const name = PEOPLE[key].displayName;
      const line = (group, detail, side) => ({
        kind: "member-visits",
        runId: RUNNING.run,
        groupId: group.id,
        subjectUid: uid,
        actorUid: uid,
        actorName: name,
        targetLabel: group.name,
        detail,
        weekId: `w0${RUNNING.currentWeek}`,
        ...side,
        // Both groups' facilitators were emailed: one each.
        emailed: 2,
        at: dates.saidAt,
      });
      docs[`courseAudit/${RUNNING.run}__visit__${uid}__home`] = line(home, `${name} visits ${host.name} for week ${RUNNING.currentWeek}.`, { after: { groupId: host.id, group: host.name } });
      docs[`courseAudit/${RUNNING.run}__visit__${uid}__host`] = line(host, `${name} is at ${host.name} for week ${RUNNING.currentWeek}.`, { before: { groupId: home.id, group: home.name } });
    }
  }

  // Each finished register's one line of group history, as Finish writes it: what the register said.
  const counted = (register) => {
    const counts = { room: 0, online: 0, absent: 0, excused: 0 };
    for (const [uid, mark] of Object.entries(register.records)) {
      if (mark === "present" || mark === "late" || mark === "left-early") counts[register.online[uid] === true ? "online" : "room"] += 1;
      else if (mark === "absent" || mark === "excused") counts[mark] += 1;
    }
    const said = [["room", "in the room"], ["online", "online"], ["absent", "absent"], ["excused", "excused"]].filter(([k]) => counts[k] > 0).map(([k, words]) => `${counts[k]} ${words}`).join(", ");
    return `Finished week ${register.weekNumber}’s register.${said ? ` ${said[0].toUpperCase()}${said.slice(1)}.` : ""}`;
  };
  for (const register of registers) {
    const key = `w0${register.weekNumber}`;
    docs[`courseAudit/${RUNNING.run}__finish__${register.groupId}__${key}`] = {
      kind: "attendance-push",
      runId: RUNNING.run,
      groupId: register.groupId,
      subjectUid: null,
      actorUid: register.pushedByUid,
      actorName: Object.values(PEOPLE).find((who) => who.uid === register.pushedByUid).displayName,
      targetLabel: `${key} register`,
      detail: counted(register),
      weekId: key,
      at: register.pushedAt,
    };
  }

  // Week 1's written answers, as its own Send leaves one, and the one piece of feedback nobody has emailed.
  for (const key of SENT_WEEK_ONE) {
    const uid = uidOf(key);
    const text = `A made-up answer to week 1, sent by ${PEOPLE[key].displayName.split(" ")[0]}, in a few short words.`;
    const sentAt = dates.answersSentAt;
    docs[`courseExerciseResponses/${RUNNING.run}__${uid}__w01__${RUNNING.answer(1)}`] = {
      runId: RUNNING.run,
      uid,
      weekId: "w01",
      weekNumber: 1,
      exerciseId: RUNNING.answer(1),
      responseType: "text",
      text,
      words: text.split(/\s+/).length,
      firstSentAt: sentAt,
      submittedAt: sentAt,
      sentAt,
      reviewStatus: "unreviewed",
      firstWrittenAt: new Date(sentAt.getTime() - 60 * 60_000),
      updatedAt: sentAt,
    };
  }
  docs[`courseFeedback/${RUNNING.feedback}`] = {
    runId: RUNNING.run,
    uid: uidOf("runRhys"),
    weekId: "w01",
    weekNumber: 1,
    on: { kind: "writtenAnswer", itemId: RUNNING.answer(1) },
    text: "A made-up line of feedback on a made-up answer.",
    aboutSavedAt: dates.answersSentAt,
    byUid: uidOf("runFacA"),
    byRole: "facilitator",
    createdAt: dates.feedbackAt,
    editedAt: null,
    emailedAt: null,
    emailedByUid: "",
    emailDelivery: null,
    emailClaimedAt: null,
    sendId: "",
  };
  // Saved in the same write as that feedback: on Rhys's week 1 record, the version of the answer it was about.
  docs[`courseWeekWork/${RUNNING.run}__${uidOf("runRhys")}__w01`] = {
    runId: RUNNING.run,
    uid: uidOf("runRhys"),
    weekId: "w01",
    weekNumber: 1,
    reviewedVersions: { [RUNNING.answer(1)]: dates.answersSentAt },
  };
  return docs;
}

/** Writes a map of path to document. */
export async function writeDocuments(docs) {
  const db = seedDb();
  for (const [path, data] of Object.entries(docs)) await db.doc(path).set(data);
}

/** Creates every person's Auth account (with the one emulator-only password) and `users` document. */
export async function seedPeople() {
  const auth = seedAuth();
  const db = seedDb();
  for (const who of ALL_PEOPLE) {
    await auth.createUser({
      uid: who.uid,
      email: who.email,
      password: SEEDED_PASSWORD,
      displayName: who.displayName,
      emailVerified: true,
    });
    await db.doc(`users/${who.uid}`).set(userDocument(who));
  }
}

/** The whole seed. */
export async function seedAll() {
  assertEmulatorsOnly();
  await seedPeople();
  await writeDocuments(termDocuments());
  await writeDocuments(autumnDocuments());
  await writeDocuments(runningDocuments());
  return { words: WORDS };
}

// Runs when started directly by the runner: `node scripts/e2e/emulators/seed.mjs`.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assertEmulatorsOnly();
  console.log(`[seed] ${PROJECT_ID}: firestore ${FIRESTORE_EMULATOR_HOST}, auth ${AUTH_EMULATOR_HOST}`);
  await seedAll();
  console.log("[seed] done.");
}
