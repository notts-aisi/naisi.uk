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
 *    application, as the older form stores it.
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
import { ALL_PEOPLE, AUTUMN, COURSE, INTAKE, PEOPLE, RUN, SETS, TERM, WORDS } from "./people.mjs";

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
  return { words: WORDS };
}

// Runs when started directly by the runner: `node scripts/e2e/emulators/seed.mjs`.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assertEmulatorsOnly();
  console.log(`[seed] ${PROJECT_ID}: firestore ${FIRESTORE_EMULATOR_HOST}, auth ${AUTH_EMULATOR_HOST}`);
  await seedAll();
  console.log("[seed] done.");
}
