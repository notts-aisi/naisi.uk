/**
 * THE SEED'S DIRECTLY WRITTEN DOCUMENTS ARE READ BACK WHOLE BY THE SITE'S OWN
 * NORMALISERS.
 *
 * The emulator browser suite writes its term, its question sets, its intake
 * side documents, its courses, its runs and its people with the Admin SDK, not
 * through the routes that would write them (applications are sent through the
 * routes). A document written by hand can drift from what the site writes and
 * reads, and then every spec built on it proves something about a world the
 * site never makes. So each is passed through the site's own reader for its
 * kind here, and the test fails when a field the seed sets is dropped, read
 * differently, or when the reader says the document is unreadable.
 *
 * Not covered by this (and named in the notes of the package): the creation
 * routes themselves (a term, adding a course to a term, a course's kind and
 * colour, an intake's configuration, a role grant). The suite does not drive
 * them; a writer that changed would not show here.
 */
import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";
import { academicYearAt, addDays, autumnDocuments, londonDay, termDates, termDocuments, userDocument } from "../scripts/e2e/emulators/seed.mjs";
import { AUTUMN, COURSE, INTAKE, PEOPLE, RUN, SETS, TERM } from "../scripts/e2e/emulators/people.mjs";

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const intakes = await loadTs("lib/applications/intakes/normalise.ts");
const forms = await loadTs("lib/applications/intakes/formNormalise.ts");
const courses = await loadTs("lib/firestore/courses.ts");
const users = await loadTs("lib/firestore/users.ts");
const combined = await loadTs("lib/applications/normalise.ts");

const NOW = new Date("2026-12-10T12:00:00Z");
const docs = termDocuments(NOW);
const idOf = (path) => path.split("/").pop();
const under = (prefix) => Object.entries(docs).filter(([path]) => path.startsWith(prefix) && path.split("/").length === prefix.split("/").length);

test("the term reads as a per-course term, with every intake read whole", () => {
  const stored = docs[`admissionRounds/${TERM}`];
  const term = intakes.normalisePerCourseTerm(TERM, stored);
  assert.deepEqual(term.programmeIds, Object.keys(stored.programmes), "the term's intakes are not read back in the stored order");
  assert.deepEqual(term.questionSetIds, stored.questionSetIds);
  assert.equal(term.round.label, stored.label);
  assert.equal(term.startsOn, stored.startsOn);
  assert.equal(term.endsOn, stored.endsOn);
  for (const [id, raw] of Object.entries(stored.programmes)) {
    const read = term.programmes[id];
    assert.ok(read, `${id} is not read back`);
    assert.equal(read.datesUnreadable, false, `${id}: a date is unreadable`);
    for (const key of ["name", "shortName", "kind", "leadUid", "runId", "courseId", "joinMode", "applications", "places", "resultsBy", "week1"]) {
      assert.deepEqual(read[key], raw[key], `${id}.${key} is not read back as it was written`);
    }
    assert.deepEqual(read.reviewerUids, raw.reviewerUids, `${id}.reviewerUids`);
    for (const key of ["opensAt", "applyBy"]) {
      assert.equal(read[key]?.getTime() ?? null, raw[key]?.getTime() ?? null, `${id}.${key}`);
    }
  }
});

test("every question set reads whole, with every question as written", () => {
  const sets = under(`admissionRounds/${TERM}/questionSets/`);
  assert.equal(sets.length, Object.values(SETS).length);
  for (const [path, raw] of sets) {
    const read = forms.normaliseFormSet(idOf(path), TERM, raw);
    assert.ok(read, `${path} is not readable as a question set`);
    assert.equal(read.label, raw.label);
    assert.equal(read.questions.length, raw.questions.length, `${path} lost a question`);
    raw.questions.forEach((question, at) => {
      for (const key of ["id", "text", "type", "required", "scored", "minWords", "maxWords"]) {
        assert.deepEqual(read.questions[at][key], question[key], `${path} question ${question.id}.${key}`);
      }
      assert.deepEqual(read.questions[at].options, question.options, `${path} question ${question.id}.options`);
      assert.equal(read.questions[at].googleOnly === true, question.googleOnly === true, `${path} question ${question.id}.googleOnly`);
    });
  }
  const stored = docs[`admissionRounds/${TERM}`];
  const readIds = sets.map(([path]) => idOf(path)).sort();
  assert.deepEqual([...stored.questionSetIds].sort(), readIds, "the term's order names a set that is not there, or leaves one out");
});

test("every intake's side document reads whole and is not read as unreadable", () => {
  const settings = under("intakeSettings/");
  assert.equal(settings.length, Object.values(INTAKE).length);
  for (const [path, raw] of settings) {
    const read = intakes.normaliseIntakeSettings(idOf(path), raw);
    assert.equal(read.termId, TERM);
    assert.equal(read.reviewModeUnreadable, false, `${path}: the review mode reads as unreadable`);
    assert.equal(read.reviewMode, "everyone");
    assert.equal(read.questionsLockedAt, null);
    assert.equal(read.reviewsNeeded, raw.reviewsNeeded);
  }
});

test("every course and run reads whole", () => {
  for (const [path, raw] of under("courses/")) {
    const read = courses.normalizeCourse(idOf(path), raw);
    assert.equal(read.title, raw.title, path);
    assert.equal(read.status, raw.status, path);
    if (raw.kind) assert.equal(read.kind, raw.kind, `${path}: the kind is not read back`);
    if (raw.colour) assert.equal(read.colour, raw.colour, `${path}: the colour is not read back`);
  }
  const runs = under("courseRuns/");
  assert.equal(runs.length, Object.values(RUN).length - 1, "a run is missing (the Autumn one is in the other document set)");
  for (const [path, raw] of runs) {
    const read = courses.normalizeCourseRun(idOf(path), raw);
    for (const key of ["courseId", "courseTitle", "label", "status", "startDate"]) assert.equal(read[key], raw[key], `${path}.${key}`);
    assert.deepEqual(read.weekPlan.map((w) => w.weekId), raw.weekPlan.map((w) => w.weekId), `${path}.weekPlan`);
  }
  for (const course of Object.values(COURSE)) assert.ok(course.includes("__"), course);
});

test("every person reads whole, with the role they are seeded in", () => {
  for (const who of Object.values(PEOPLE)) {
    const raw = userDocument(who);
    const read = users.normalizeUser(who.uid, raw);
    assert.equal(read.role, who.role, who.uid);
    assert.equal(read.email, who.email, who.uid);
    assert.equal(read.displayName, who.displayName, who.uid);
    assert.equal(read.suRecognised, who.suRecognised === true, `${who.uid}: the SU flag is not read back`);
    // The policy version is read by the session builder and the consent gate, not by this reader: the smoke spec proves the gate lets a seeded person through.
    assert.equal(typeof raw.policyVersion, "string", who.uid);
    assert.equal(read.profile?.preferredName, raw.profile.preferredName, who.uid);
    assert.equal(Boolean(read.profile?.uniEmailVerifiedAt), Boolean(who.universityEmail) && who.uniConfirmed !== false, `${who.uid}: the university email's state is not read back`);
  }
});

test("Autumn's combined form reads as a combined form, with its programme, its question set and its one sent application", () => {
  const autumn = autumnDocuments(NOW);
  const stored = autumn[`admissionRounds/${AUTUMN.round}`];
  const form = combined.normaliseForm(AUTUMN.round, stored);
  assert.equal(form.formVersion, 2);
  assert.equal(intakes.isPerCourseReading(form), false, "Autumn would be read as a per-course term");
  assert.equal(form.round.label, stored.label);
  assert.deepEqual(form.programmeIds, stored.programmeIds);
  assert.equal(form.programmes[AUTUMN.programme].leadUid, stored.programmes[AUTUMN.programme].leadUid);
  const set = combined.normaliseQuestionSet(AUTUMN.set, autumn[`admissionRounds/${AUTUMN.round}/questionSets/${AUTUMN.set}`]);
  assert.ok(set, "Autumn's question set is not readable");
  assert.equal(set.questions.length, 1);
  const application = combined.normaliseApplication(
    `${AUTUMN.round}__${PEOPLE.autumn.uid}`,
    autumn[`admissionApplications/${AUTUMN.round}__${PEOPLE.autumn.uid}`],
  );
  assert.ok(application, "Autumn's sent application is not readable");
  assert.equal(application.sent?.answers[AUTUMN.set].why, AUTUMN.answer);
  assert.equal(application.sent?.aboutYou.motivation, AUTUMN.motivation);
});

/** Three clocks: today's, one two years ahead, and 31 December just before midnight in London. */
const CLOCKS = {
  today: new Date(),
  "two years ahead": new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000),
  "31 December, 23:50 in London": new Date(`${new Date().getUTCFullYear() + 1}-12-31T23:50:00Z`), // winter: London is UTC
};

for (const [name, now] of Object.entries(CLOCKS)) {
  test(`the seeded term keeps a real term's order when it is built at ${name}`, () => {
    const built = termDocuments(now);
    const term = built[`admissionRounds/${TERM}`];
    const dates = termDates(now);
    assert.equal(term.startsOn, dates.startsOn);
    assert.equal(term.endsOn, dates.endsOn);
    assert.equal(term.academicYear, dates.academicYear);
    assert.ok(term.startsOn < term.endsOn, "the term's first day is not before its last");
    for (const [id, raw] of Object.entries(term.programmes)) {
      assert.ok(raw.week1 < term.endsOn, `${id}: week 1 is not before the term's last day`);
      assert.ok(raw.week1 >= term.startsOn, `${id}: week 1 is before the term's first day`);
      assert.ok(raw.resultsBy < raw.week1, `${id}: the results day is not before week 1`);
      if (raw.applyBy) {
        assert.ok(raw.opensAt.getTime() < raw.applyBy.getTime(), `${id}: opening is not before apply-by`);
        // The "Late" intake's apply-by is past on purpose; every other dated intake closes before its results day.
        if (raw.applyBy.getTime() > now.getTime()) assert.ok(londonDay(raw.applyBy) < raw.resultsBy, `${id}: apply-by is not before the results day`);
      }
      const run = built[`courseRuns/${raw.runId}`];
      assert.equal(run.startDate, raw.week1, `${id}: the run does not start on week 1`);
      assert.equal(run.academicYear, term.academicYear, `${id}: the run's academic year is not the term's`);
    }
    const main = term.programmes[INTAKE.foundations];
    assert.ok(main.opensAt.getTime() < now.getTime(), "the main intake is not open yet");
    assert.ok(main.applyBy.getTime() > now.getTime(), "the main intake has already closed");
    assert.equal(main.resultsBy, addDays(londonDay(main.applyBy), 6));
    assert.equal(main.week1, addDays(londonDay(main.applyBy), 8));
  });
}

test("the seed's academic year is the site's own, read at the same moments", () => {
  const { currentAcademicYear } = users;
  for (const at of ["2026-08-31T22:59:59Z", "2026-08-31T23:00:00Z", "2026-09-01T00:00:00Z", "2027-01-15T12:00:00Z", "2028-07-31T23:30:00Z", "2028-12-31T23:59:00Z"]) {
    assert.equal(academicYearAt(new Date(at)), currentAcademicYear(new Date(at)), at);
  }
  for (const now of Object.values(CLOCKS)) assert.equal(academicYearAt(now), currentAcademicYear(now));
});

test("no date of a real year is written into the seed except the ones listed, each with its reason", () => {
  const source = readFileSync(new URL("../scripts/e2e/emulators/seed.mjs", import.meta.url), "utf8");
  const ALLOWED = [
    [/"Spring 2027"/, "the term's name, which the specs read on screen; a name, not a date anything compares"],
    [/slug: "spring-2027"/, "the term's address word, a name"],
    [/Autumn 2026|autumn-2026/, "the Autumn-style combined form describes a term that is over; its words are asserted on screen"],
    [/decisionsByDate: "2026-10-23"|invitationReplyBy: "2026-10-25"|startDate: "2026-10-26"|academicYear: "2026\/27"/, "Autumn's own dates, in the past for good, shown on screen as 'Fri 23 Oct' and 'w/c 26 Oct'"],
  ];
  const stray = [];
  source.split("\n").forEach((line, at) => {
    if (!/20[0-9][0-9]/.test(line)) return;
    if (ALLOWED.some(([pattern]) => pattern.test(line))) return;
    stray.push(`${at + 1}: ${line.trim()}`);
  });
  assert.deepEqual(stray, [], "a date of a real year is written into the seed; work it out from `now` instead");
  for (const [, reason] of ALLOWED) assert.ok(reason.length > 20);
});

/*
 * THE RUNNING COURSE, held two ways.
 *
 * HELD TO THE WRITER, BOTH WAYS, where the site's writer of a kind of record is
 * a function a fake transaction can drive in a few lines. The test calls that
 * writer with the seeded record's own facts, keeps what it stores, and compares
 * it with the seed's record: a field the writer stores that the seed leaves
 * out fails, a field the seed writes that no writer stores fails (each field
 * written later by another writer is named with that writer), and a field of
 * another shape fails. So a writer that gains or loses a field turns this red.
 * The kinds held so:
 *  - a learner's seat: the first placement (`writeFirstPlacement`), with the
 *    later writes named (Publish's told stamp, Finish's figures, the swap's
 *    visit);
 *  - a facilitator's seat: naming a facilitator (`writeFacilitatorChange`);
 *  - a register holding only what people said before the session: the excuse
 *    in advance (`writeExcusedInAdvance`) and the joining-online write
 *    (`sayingOnlineOn`), with the can't-make-it press's email stamp named;
 *  - a row on the run's list: the hand-over a sent place makes
 *    (`applyHandOver`);
 *  - the week record feedback stamps (`stampReviewed`);
 *  - the swap's two lines of group history (`groupHistoryRow`, called as the
 *    swap calls it, compared value for value).
 *
 * HELD TO THE READERS ONLY, every other kind: each field the seed writes is
 * read back by the site's own normaliser for that kind (`READ_BACK`; a field
 * no reader keeps carries its reason), and the term, its intake, the intake's
 * settings, the course, the run and its weeks are read back on the fields the
 * journeys use. Their writers are not driven here, each for one reason: the
 * group (adding a group is a transaction that reads the run and its groups
 * first), a finished register (the line route and Finish are routes whose
 * transactions read the register, the group's other registers and its
 * members' places), the written answer (its save and send are routes that read
 * the week and its session inside their transactions), the piece of feedback
 * (a route whose transaction reads the person's standing first), Finish's line
 * of group history (written inside Finish's transaction; its sentence is
 * compared with the site's own words), and the term, intake, settings, course,
 * run and weeks (the editors' routes, which the suite does not drive).
 *
 * Then the world is dated at a table of instants through the site's own
 * session dating, so it is proved at hours nobody runs it.
 */
const sessions = await loadTs("lib/courses/sessions.ts");
const groupsStore = await loadTs("lib/firestore/courseGroups.ts");
const registersStore = await loadTs("lib/firestore/courseAttendance.ts");
const placesStore = await loadTs("lib/firestore/courseEnrolments.ts");
const feedbackStore = await loadTs("lib/firestore/courseFeedback.ts");
const runListStore = await loadTs("lib/firestore/courseApplications.ts");
const weekWorkStore = await loadTs("lib/firestore/courseWeekWork.ts");
const historyStore = await loadTs("lib/firestore/courseAudit.ts");
const answers = await loadTs("lib/courses/writtenAnswers/model.ts");
const weekReady = await loadTs("lib/courses/weekReady.ts");
const pieces = await loadTs("lib/courses/coursework/pieceFacts.ts");
const reportModel = await loadTs("lib/courses/sessionReports/model.ts");
const calendars = await loadTs("lib/courses/groupResolve.ts");
const registerWords = await loadTs("lib/courses/registerCover/words.ts");
const registerCounts = await loadTs("lib/courses/registerCover/model.ts");
const { RUNNING } = await import("../scripts/e2e/emulators/people.mjs");
const { londonInstant, runningDates, runningDocuments } = await import("../scripts/e2e/emulators/seed.mjs");

// The writers, loaded with the request's cookies, headers and redirects stubbed: no writer driven here reads them.
const { loadTs: loadWriter } = createLoader({
  stubs: [
    ["server-only", "export {};"],
    ["next/headers", 'export async function cookies() { throw new Error("not read by a writer"); }\nexport async function headers() { throw new Error("not read by a writer"); }'],
    ["next/navigation", 'export function redirect() { throw new Error("not used by a writer"); }\nexport function notFound() { throw new Error("not used by a writer"); }'],
    ["next/server", "export class NextResponse { static json(body, init) { return { body, status: init?.status ?? 200 }; } }"],
  ],
});
const firstPlacement = await loadWriter("lib/courses/firstPlacement.ts");
const facilitatorChange = await loadWriter("lib/courses/groupFacilitators.ts");
const cantMakeIt = await loadWriter("lib/courses/cantMakeIt/seat.ts");
const joiningOnline = await loadWriter("lib/courses/joiningOnline/seat.ts");
const handOver = await loadWriter("lib/applications/intakes/decide/handOver.ts");
const feedbackAccess = await loadWriter("lib/courses/feedback/access.ts");
const groupHistory = await loadWriter("lib/courses/groupChange/facts.ts");
const visitWords = await loadWriter("lib/courses/visit/words.ts");

const running = runningDocuments(NOW);
const runningUnder = (prefix) => Object.entries(running).filter(([path]) => path.startsWith(prefix) && path.split("/").length === prefix.split("/").length);
const asTime = (value) => (value instanceof Date ? value.getTime() : value);
/** A value with its times as numbers and its keys in order, so two records compare whatever order a reader keeps. */
const plain = (value) => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(value).getTime();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, plain(value[key])]));
  return value;
};
const same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));

/**
 * Each kind of record, every field the seed writes on it, and how its reader gives that field back: `true` read back
 * under the same name and equal, a function (stored, read) that holds it, or a reason it is not read back.
 */
const READ_BACK = {
  group: {
    read: (path, raw) => groupsStore.normalizeCourseGroup(idOf(path), raw),
    fields: {
      runId: true,
      courseId: true,
      name: true,
      facilitatorUids: true,
      capacity: true,
      memberCount: true,
      archived: true,
      session: (raw, read) => same(read.session, raw.session),
      sessionOverrides: (raw, read) => same(read.sessionOverrides, raw.sessionOverrides),
      createdAt: "stamped by adding the group; the group's reader does not keep it",
      updatedAt: "stamped by each change to the group; the group's reader does not keep it",
    },
  },
  register: {
    read: (path, raw) => registersStore.normalizeCourseAttendance(idOf(path), raw),
    fields: {
      runId: true,
      groupId: true,
      weekNumber: true,
      occurrence: true,
      records: true,
      online: true,
      setBy: (raw, read) => same(read.setBy, raw.setBy),
      excusedInAdvance: (raw, read) => same(read.excusedInAdvance, raw.excusedInAdvance),
      missedEmailed: "read by the can't-make-it press alone, from the stored map, to email the facilitators once",
      onlineSaid: (raw, read) => same(read.onlineSaid, raw.onlineSaid),
      onlineEmailed: (raw, read) => same(read.onlineEmailed, raw.onlineEmailed),
      facilitatorRecord: (raw, read) => same(read.facilitatorRecord, raw.facilitatorRecord),
      markedByUid: true,
      shape: true,
      sessionAt: (raw, read) => asTime(read.sessionAt) === asTime(raw.sessionAt),
      updatedAt: (raw, read) => asTime(read.updatedAt) === asTime(raw.updatedAt),
      pushedAt: (raw, read) => asTime(read.pushedAt) === asTime(raw.pushedAt),
      pushedByUid: true,
    },
  },
  place: {
    read: (path, raw) => placesStore.normalizeCourseEnrolment(idOf(path), raw),
    fields: {
      runId: true,
      courseId: true,
      uid: true,
      groupId: true,
      status: true,
      role: true,
      applicationId: true,
      joinedWeekNumber: true,
      allocatedEmailAt: (raw, read) => asTime(read.allocatedEmailAt) === asTime(raw.allocatedEmailAt),
      allocatedEmailDelivery: true,
      toldGroupId: true,
      attendance: (raw, read) => same(read.attendance, raw.attendance),
      visits: (raw, read) => same(read.visits, raw.visits),
      createdAt: (raw, read) => asTime(read.createdAt) === asTime(raw.createdAt),
      updatedAt: (raw, read) => asTime(read.updatedAt) === asTime(raw.updatedAt),
    },
  },
  runList: {
    read: (path, raw) => runListStore.normalizeCourseApplication(idOf(path), raw),
    fields: {
      runId: true,
      courseId: true,
      uid: true,
      displayName: true,
      status: true,
      fromForm: (raw, read) => same(read.fromForm, raw.fromForm),
      createdAt: (raw, read) => asTime(read.createdAt) === asTime(raw.createdAt),
      updatedAt: (raw, read) => asTime(read.updatedAt) === asTime(raw.updatedAt),
    },
  },
  answer: {
    read: (path, raw) => answers.readWrittenAnswer(raw),
    fields: {
      runId: "the row's address part, read by the queries that find it",
      uid: "the row's owner, read by the queries that find it and by `ownRow`",
      weekId: "the row's address part, read by the queries that find it",
      weekNumber: "the row's week, read by the queries that find it",
      exerciseId: "the answer's block id, read by the queries that find it",
      responseType: "the older review page's kind of answer: text",
      text: true,
      words: true,
      firstSentAt: (raw, read) => asTime(read.firstSentAt) === asTime(raw.firstSentAt),
      submittedAt: "stamped with the first send, as every older reader of a sent answer reads it",
      sentAt: (raw, read) => asTime(read.sentAt) === asTime(raw.sentAt),
      reviewStatus: "the older review page's state, unreviewed",
      firstWrittenAt: "when the first words were written, read by the week page alone",
      updatedAt: (raw, read) => asTime(read.savedAt) === asTime(raw.updatedAt),
    },
  },
  feedback: {
    read: (path, raw) => feedbackStore.normalizeCourseFeedback(idOf(path), raw),
    fields: Object.fromEntries(
      ["runId", "uid", "weekId", "weekNumber", "on", "text", "aboutSavedAt", "byUid", "byRole", "createdAt", "editedAt", "emailedAt", "emailedByUid", "emailDelivery", "emailClaimedAt", "sendId"].map((key) => [
        key,
        (raw, read) => same(read[key], raw[key]),
      ]),
    ),
  },
  weekWork: {
    read: (path, raw) => weekWorkStore.normalizeCourseWeekWork(idOf(path), raw),
    fields: {
      runId: true,
      uid: true,
      weekId: true,
      weekNumber: true,
      reviewedVersions: (raw, read) => same(read.reviewedVersions, raw.reviewedVersions),
    },
  },
  history: {
    read: (path, raw) => historyStore.normalizeCourseAudit(idOf(path), raw),
    fields: {
      kind: (raw, read) => read.kind === raw.kind && read.kindKnown === true,
      runId: true,
      groupId: true,
      subjectUid: true,
      actorUid: true,
      actorName: true,
      targetLabel: true,
      detail: true,
      weekId: true,
      before: (raw, read) => same(read.before, raw.before),
      after: (raw, read) => same(read.after, raw.after),
      emailed: true,
      at: (raw, read) => asTime(read.at) === asTime(raw.at),
    },
  },
};

const KIND_OF = [
  ["courseGroups/", "group"],
  ["courseAttendance/", "register"],
  ["courseEnrolments/", "place"],
  ["courseApplications/", "runList"],
  ["courseExerciseResponses/", "answer"],
  ["courseFeedback/", "feedback"],
  ["courseWeekWork/", "weekWork"],
  ["courseAudit/", "history"],
];

test("every record of the running course is read back whole by the site's reader for its kind, and every field it writes is on that kind's list", () => {
  const written = new Map(Object.keys(READ_BACK).map((kind) => [kind, new Set()]));
  for (const [prefix, kind] of KIND_OF) {
    const records = runningUnder(prefix);
    assert.ok(records.length > 0, `the running course writes no ${kind}`);
    const { read, fields } = READ_BACK[kind];
    for (const [path, raw] of records) {
      const back = read(path, raw);
      for (const [key, value] of Object.entries(raw)) {
        written.get(kind).add(key);
        const how = fields[key];
        assert.ok(how !== undefined, `${path}: the seed writes ${key}, which is not on the ${kind}'s list: add it with how its reader keeps it, or stop writing it`);
        if (how === true) assert.ok(same(back[key], value), `${path}.${key} is not read back as it was written`);
        else if (typeof how === "function") assert.ok(how(raw, back), `${path}.${key} is not read back as it was written`);
        else assert.ok(typeof how === "string" && how.length > 20, `${path}.${key} has no reason`);
      }
    }
  }
  for (const [kind, { fields }] of Object.entries(READ_BACK)) {
    for (const key of Object.keys(fields)) assert.ok(written.get(kind).has(key), `the ${kind}'s list names ${key}, which no seeded ${kind} writes: take it off the list`);
  }
  // Nothing outside the kinds above is written for the running course, so nothing escapes both checks.
  const known = (path) => KIND_OF.some(([prefix]) => path.startsWith(prefix) && path.split("/").length === 2);
  const others = Object.keys(running).filter((path) => !known(path) && !/^(admissionRounds|intakeSettings|courses|courseRuns)\/[^/]+$/.test(path) && !/^courseRuns\/[^/]+\/weeks\/[^/]+$/.test(path));
  assert.deepEqual(others, [], "the running course writes a record of a kind this test does not hold");
});

/*
 * THE WRITERS, DRIVEN. A database whose references are only addresses, and a
 * transaction (or batch) that keeps what each write stores, merged as
 * Firestore merges a `set` with `merge` or an `update`.
 */
const fakeDb = { collection: (name) => ({ doc: (id = "(a new id)") => ({ id, path: `${name}/${id}` }) }) };
const isMap = (value) => value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
const mergeInto = (into, data) => {
  const out = { ...into };
  for (const [key, value] of Object.entries(data)) out[key] = isMap(value) && isMap(out[key]) ? mergeInto(out[key], value) : value;
  return out;
};
/** Runs `drive` with a transaction that keeps every write, and answers each address's document as written. */
function stored(drive) {
  const docs = new Map();
  const put = (ref, data, merge) => docs.set(ref.path, merge ? mergeInto(docs.get(ref.path) ?? {}, data) : { ...data });
  drive({
    create: (ref, data) => put(ref, data, false),
    set: (ref, data, options) => put(ref, data, options?.merge === true),
    update: (ref, data) => put(ref, data, true),
  });
  return docs;
}
/** A value's shape: a map's keys, each with its own shape; anything else (a time, a server stamp, a list, a word) is one leaf. */
const shapeOf = (value) => (isMap(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, shapeOf(value[key])])) : "leaf");

/**
 * Every way a seeded record differs from what its writer stores (`written`): a field the writer stores that the seed
 * leaves out, a field of another shape, and a field the seed writes that the writer does not store and `later` does
 * not name. Empty when they agree.
 */
function differences(seeded, written, later) {
  const out = [];
  if (!written) return ["the writer stores nothing at this address"];
  for (const key of Object.keys(written)) {
    if (!Object.hasOwn(seeded, key)) out.push(`the writer stores ${key}, which the seed leaves out`);
    else if (JSON.stringify(shapeOf(written[key])) !== JSON.stringify(shapeOf(seeded[key]))) out.push(`${key} is not the shape the writer stores`);
  }
  for (const key of Object.keys(seeded)) {
    if (!Object.hasOwn(written, key) && !Object.hasOwn(later, key)) out.push(`the seed writes ${key}, which its writer does not store and no later write is named for`);
  }
  return out;
}

const runRead = courses.normalizeCourseRun(RUNNING.run, running[`courseRuns/${RUNNING.run}`]);
const groupRead = (groupId) => groupsStore.normalizeCourseGroup(groupId, running[`courseGroups/${groupId}`]);
const nameOf = (uid) => Object.values(PEOPLE).find((who) => who.uid === uid).displayName;
const learnerSeats = () => runningUnder("courseEnrolments/").filter(([, raw]) => raw.role === "learner");

/**
 * Each kind held to its writer: the seeded records of that kind, what the writer stores for each when it is called
 * with that record's own facts, and the fields other writes add to it later, each with that writer and why it is not
 * driven.
 */
const WRITTEN = {
  "a learner's seat": {
    records: learnerSeats,
    write: (path, raw) => stored((tx) => firstPlacement.writeFirstPlacement(tx, fakeDb.collection("courseEnrolments").doc(idOf(path)), runRead, raw.uid, groupRead(raw.groupId))).get(path),
    later: {
      allocatedEmailAt: "Publish's told stamp, written by the publish route after its email",
      allocatedEmailDelivery: "Publish's told stamp, written by the publish route after its email",
      toldGroupId: "Publish's told stamp, written by the publish route after its email",
      attendance: "the figures Finish rebuilds in its transaction, which reads every register of the group",
      visits: "the one-week swap's visit, written by its transaction, which reads the place, the week's registers and the run's places",
    },
  },
  "a facilitator's seat": {
    records: () => runningUnder("courseEnrolments/").filter(([, raw]) => raw.role === "facilitator"),
    write: (path, raw) => {
      const groupId = Object.values(RUNNING.groups).find((id) => running[`courseGroups/${id}`].facilitatorUids.includes(raw.uid));
      const groupRef = fakeDb.collection("courseGroups").doc(groupId);
      const writes = stored((tx) =>
        facilitatorChange.writeFacilitatorChange(tx, fakeDb, { groupRef, runId: RUNNING.run, courseId: RUNNING.course, current: [], next: [raw.uid], enrolments: new Map(), recorded: new Set() }),
      );
      assert.deepEqual(writes.get(groupRef.path)?.facilitatorUids, running[groupRef.path].facilitatorUids, `${groupId}: naming its facilitator stores another list`);
      return writes.get(path);
    },
    later: {},
  },
  "a register holding only what people said before the session": {
    records: () => runningUnder("courseAttendance/").filter(([, raw]) => !raw.pushedAt),
    write: (path, raw) => {
      const group = groupRead(raw.groupId);
      const session = sessions.resolveSessions(runRead, group).find((s) => s.weekNumber === raw.weekNumber && s.occurrence === raw.occurrence);
      const ref = fakeDb.collection("courseAttendance").doc(idOf(path));
      return stored((tx) => {
        for (const [uid, told] of Object.entries(raw.excusedInAdvance ?? {})) {
          cantMakeIt.writeExcusedInAdvance(tx, { ref, session, data: undefined, state: { kind: "open" } }, { run: runRead, group, uid, told });
        }
        for (const [uid, at] of Object.entries(raw.onlineSaid ?? {})) {
          const saying = joiningOnline.sayingOnlineOn({ group, session, data: undefined, registerId: idOf(path), uid, now: at });
          assert.ok(saying.ok && saying.write, `${path}: ${uid} could not have said they were joining online when the seed says`);
          saying.write(tx, ref, RUNNING.run);
        }
      }).get(path);
    },
    later: { missedEmailed: "the can't-make-it press's own stamp once its email to the facilitators has gone, written inside the press" },
  },
  "a row on the run's list": {
    records: () => runningUnder("courseApplications/"),
    write: (path, raw) => {
      const plan = { ok: true, runId: RUNNING.run, read: { run: runRead }, rowRef: fakeDb.collection("courseApplications").doc(idOf(path)), rowExists: false, reopen: false, opensRun: false };
      const input = { termId: RUNNING.term, intakeId: RUNNING.intake, term: "a term", shortName: "a course", uid: raw.uid, displayName: raw.displayName, actorUid: PEOPLE.lead.uid, actorName: "a lead" };
      return stored((tx) => handOver.applyHandOver(tx, fakeDb, plan, input)).get(path);
    },
    later: {},
  },
  "the week record feedback stamps": {
    records: () => runningUnder("courseWeekWork/"),
    write: (path, raw) =>
      stored((tx) => {
        for (const [itemId, savedAt] of Object.entries(raw.reviewedVersions)) {
          feedbackAccess.stampReviewed(tx, fakeDb, { runId: raw.runId, uid: raw.uid, weekId: raw.weekId, weekNumber: raw.weekNumber, itemId, read: { savedAt } });
        }
      }).get(path),
    later: {},
  },
  "a line of group history a one-week swap writes": {
    records: () => runningUnder("courseAudit/").filter(([, raw]) => raw.kind === "member-visits"),
    write: (path, raw) => {
      // As the swap writes them, from the visitor's place: one line on their own group, one on the group they go to.
      const place = running[`courseEnrolments/${RUNNING.run}__${raw.subjectUid}`];
      const visit = place.visits.find((each) => `w0${each.weekNumber}` === raw.weekId);
      const home = groupRead(place.groupId);
      const host = groupRead(visit.groupId);
      const name = nameOf(raw.subjectUid);
      const shared = { run: { id: RUNNING.run }, actor: { uid: raw.subjectUid, displayName: name }, weekId: `w0${visit.weekNumber}`, reason: null, emailed: home.facilitatorUids.length + host.facilitatorUids.length, subjectUid: raw.subjectUid };
      const row =
        raw.groupId === home.id
          ? groupHistory.groupHistoryRow({ ...shared, kind: "member-visits", group: home, detail: visitWords.visitsDetail(name, host.name, visit.weekNumber, ""), after: { groupId: host.id, group: host.name.trim() } })
          : groupHistory.groupHistoryRow({ ...shared, kind: "member-visits", group: host, detail: visitWords.visitingDetail(name, host.name, visit.weekNumber, ""), before: { groupId: home.id, group: home.name.trim() } });
      // Every word of it as the swap would write it, the time apart.
      const { at: _atWritten, ...words } = row;
      const { at: _atSeeded, ...seededWords } = raw;
      assert.ok(same(words, seededWords), `${path} does not say what the swap writes: ${JSON.stringify(words)}`);
      return row;
    },
    later: {},
  },
};

test("each kind the seed writes whose writer can be driven is what that writer stores, both ways", () => {
  for (const [kind, { records, write, later }] of Object.entries(WRITTEN)) {
    const found = records();
    assert.ok(found.length > 0, `the running course writes no ${kind}`);
    const laterSeen = new Set();
    for (const [path, raw] of found) {
      assert.deepEqual(differences(raw, write(path, raw), later), [], `${path} (${kind})`);
      for (const key of Object.keys(later)) if (Object.hasOwn(raw, key)) laterSeen.add(key);
    }
    for (const [key, why] of Object.entries(later)) {
      assert.ok(laterSeen.has(key), `${kind}: a later write of ${key} is named, which no seeded ${kind} carries: take it off`);
      assert.ok(why.length > 20, `${kind}: ${key} has no reason`);
    }
  }
});

test("a seeded record with a field its writer does not store, or without one it does, fails the comparison with the writer", () => {
  for (const [kind, { records, write, later }] of Object.entries(WRITTEN)) {
    const [path, raw] = records()[0];
    const written = write(path, raw);
    assert.deepEqual(differences(raw, written, later), [], `${kind}: the record the red cases start from already differs`);
    assert.notDeepEqual(differences({ ...raw, aMadeUpField: true }, written, later), [], `${kind}: a made-up extra field passes`);
    const missing = Object.keys(written)[0];
    const { [missing]: _left, ...without } = raw;
    assert.notDeepEqual(differences(without, written, later), [], `${kind}: the seed leaving out ${missing} passes`);
  }
});

test("Finish's line of group history says what each finished register says, in the site's own words", () => {
  const finished = runningUnder("courseAttendance/").filter(([, raw]) => raw.pushedAt);
  const lines = runningUnder("courseAudit/").filter(([, raw]) => raw.kind === "attendance-push");
  assert.equal(lines.length, finished.length, "a finished register has no line of history, or a line has no register");
  for (const [path, register] of finished) {
    const key = `w0${register.weekNumber}`;
    const found = lines.find(([, raw]) => raw.groupId === register.groupId && raw.weekId === key);
    assert.ok(found, `${path} has no line of history`);
    const [, line] = found;
    assert.equal(line.detail, registerWords.finishedDetail(register.weekNumber, registerCounts.finishCounts(register.records, register.online), []), `${path}: the line does not say what Finish says`);
    assert.equal(line.targetLabel, `${key} register`);
    assert.equal(line.actorUid, register.pushedByUid);
    assert.equal(line.actorName, nameOf(register.pushedByUid));
    assert.equal(asTime(line.at), asTime(register.pushedAt));
  }
});

test("the feedback and the week record it stamps name the same version of Rhys's answer", () => {
  const [[, piece]] = runningUnder("courseFeedback/");
  const record = running[`courseWeekWork/${RUNNING.run}__${piece.uid}__${piece.weekId}`];
  assert.ok(record, "the feedback's week record is not seeded");
  const answer = running[`courseExerciseResponses/${RUNNING.run}__${piece.uid}__${piece.weekId}__${piece.on.itemId}`];
  assert.equal(asTime(record.reviewedVersions[piece.on.itemId]), asTime(piece.aboutSavedAt));
  assert.equal(asTime(piece.aboutSavedAt), asTime(answer.updatedAt), "the feedback is not about the answer as saved");
});

test("the running term reads as a per-course term, its one intake whole, its course and run, and its weeks with the ready marks", () => {
  const stored = running[`admissionRounds/${RUNNING.term}`];
  const term = intakes.normalisePerCourseTerm(RUNNING.term, stored);
  assert.deepEqual(term.programmeIds, [RUNNING.intake]);
  assert.equal(term.startsOn, stored.startsOn);
  assert.equal(term.endsOn, stored.endsOn);
  const raw = stored.programmes[RUNNING.intake];
  const read = term.programmes[RUNNING.intake];
  assert.equal(read.datesUnreadable, false);
  for (const key of ["name", "shortName", "kind", "leadUid", "runId", "courseId", "joinMode", "applications", "places", "resultsBy", "week1"]) {
    assert.deepEqual(read[key], raw[key], `${RUNNING.intake}.${key}`);
  }
  const settings = intakes.normaliseIntakeSettings(`${RUNNING.term}__${RUNNING.intake}`, running[`intakeSettings/${RUNNING.term}__${RUNNING.intake}`]);
  assert.equal(settings.termId, RUNNING.term);
  assert.equal(settings.reviewModeUnreadable, false);
  const course = courses.normalizeCourse(RUNNING.course, running[`courses/${RUNNING.course}`]);
  assert.equal(course.kind, "fellowship");
  const runRaw = running[`courseRuns/${RUNNING.run}`];
  const run = courses.normalizeCourseRun(RUNNING.run, runRaw);
  for (const key of ["courseId", "courseTitle", "label", "status", "startDate", "groupsGoOutOn", "groupCount", "enrolledCount", "applicationCounts"]) assert.deepEqual(run[key], runRaw[key], `the run's ${key}`);
  assert.equal(run.status, "running");
  assert.equal(run.startDate, raw.week1, "the run does not start on the intake's week 1");
  assert.deepEqual(run.weekPlan.map((w) => w.weekNumber), [1, 2, 3]);
  // The run's counts are what its writers keep: one accepted row a place handed over, and nobody who signed themselves up.
  assert.equal(run.applicationCounts.accepted, runningUnder("courseApplications/").length);
  assert.equal(run.enrolledCount, 0);
  const weeks = runningUnder(`courseRuns/${RUNNING.run}/weeks/`);
  assert.equal(weeks.length, 3);
  for (const [path, weekRaw] of weeks) {
    const week = courses.normalizeCourseWeek(idOf(path), weekRaw);
    assert.equal(week.weekNumber, weekRaw.weekNumber, path);
    assert.equal(week.title, weekRaw.title, path);
    // Weeks 1 and 2 ready; the week after the current one is not, so a register of this week emails nobody when finished.
    assert.equal(weekReady.weekIsReady(weekRaw), weekRaw.weekNumber < 3, `${path}: ready is not as the world says`);
    const found = pieces.weekPiecesOf(weekRaw);
    assert.deepEqual(found.filter((p) => p.kind === "answer").map((p) => p.id), [RUNNING.answer(weekRaw.weekNumber)], `${path}: its written answer is not found as a piece`);
  }
});

test("the running course's places are told and on the run's list, Ottilie's runs from the week under way, Wynn visits B and Hollis D this week, and each facilitator's seat is no place", () => {
  const places = new Map(learnerSeats().map(([path, raw]) => [raw.uid, placesStore.normalizeCourseEnrolment(idOf(path), raw)]));
  assert.equal(places.size, 11);
  for (const place of places.values()) {
    assert.equal(placesStore.placementIsTold(place), true, `${place.uid} is not told their group`);
    const row = running[`courseApplications/${place.applicationId}`];
    assert.ok(row && row.uid === place.uid && row.status === "accepted", `${place.uid}'s seat points at no accepted row on the run's list`);
  }
  assert.equal(places.get(PEOPLE.runOttilie.uid).joinedWeekNumber, RUNNING.currentWeek);
  assert.deepEqual(places.get(PEOPLE.runWynn.uid).visits.map((v) => [v.weekNumber, v.groupId]), [[RUNNING.currentWeek, RUNNING.groups.b]]);
  assert.deepEqual(places.get(PEOPLE.runHollis.uid).visits.map((v) => [v.weekNumber, v.groupId]), [[RUNNING.currentWeek, RUNNING.groups.d]]);
  const groups = runningUnder("courseGroups/").map(([path, raw]) => groupsStore.normalizeCourseGroup(idOf(path), raw));
  for (const group of groups) {
    const members = [...places.values()].filter((p) => p.groupId === group.id).length;
    assert.equal(group.memberCount, members, `${group.name}'s count of members is not its places`);
    assert.equal(group.facilitatorUids.some((uid) => places.has(uid)), false, `${group.name}'s facilitator holds a place`);
    for (const uid of group.facilitatorUids) {
      const seat = placesStore.normalizeCourseEnrolment(`${RUNNING.run}__${uid}`, running[`courseEnrolments/${RUNNING.run}__${uid}`]);
      assert.equal(seat.role, "facilitator", `${group.name}'s facilitator has no facilitator's seat`);
      assert.equal(seat.groupId, null, `${group.name}'s facilitator's seat sits in a group`);
    }
  }
});

/**
 * THE CLOCK TABLE. The world built at each instant and dated through the site's own resolver: London midnight from
 * both sides in winter and in summer, a Sunday, both days the clocks change and the days after them, a week whose
 * first session is before a change and whose second is after it, and the real clock.
 */
const RUNNING_CLOCKS = {
  "the real clock": new Date(),
  "a minute before London midnight in winter": new Date("2027-12-12T23:59:00Z"),
  "a minute after London midnight in winter": new Date("2027-12-13T00:01:00Z"),
  "a minute before London midnight in summer": new Date("2027-06-15T22:59:00Z"),
  "a minute after London midnight in summer": new Date("2027-06-15T23:01:00Z"),
  "a Sunday": new Date("2027-02-14T12:00:00Z"),
  "the Sunday the clocks go forward": new Date("2027-03-28T12:00:00Z"),
  // Forced by the calendar: the clocks go forward on Sunday 28 March 2027, so the day after is the 29th.
  "the day after the clocks go forward": new Date("2027-03-29T08:00:00Z"),
  "a week after the clocks go forward, week 1 before it and week 2 after": new Date("2027-03-31T12:00:00Z"),
  "the Sunday the clocks go back": new Date("2027-10-31T12:00:00Z"),
  "the day after the clocks go back": new Date("2027-11-01T08:00:00Z"),
  "a week after the clocks go back, week 1 before it and week 2 after": new Date("2027-11-05T12:00:00Z"),
};

const wall = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const timeOf = (at) => wall.format(at);

for (const [name, now] of Object.entries(RUNNING_CLOCKS)) {
  test(`the running course is the same world when it is built at ${name}`, () => {
    const built = runningDocuments(now);
    const dates = runningDates(now);
    const today = londonDay(now);
    const run = courses.normalizeCourseRun(RUNNING.run, built[`courseRuns/${RUNNING.run}`]);
    const groupOf = (key) => groupsStore.normalizeCourseGroup(RUNNING.groups[key], built[`courseGroups/${RUNNING.groups[key]}`]);
    const sessionOf = (key, weekNumber) => {
      const found = sessions.resolveSessions(run, groupOf(key)).find((s) => s.weekNumber === weekNumber);
      assert.ok(found, `${key} has no week ${weekNumber} session`);
      return { ...found, ...sessions.sessionInstants(found) };
    };
    // The week under way, by the site's own calendar, for every group.
    for (const key of Object.keys(RUNNING.groups)) {
      const current = calendars.memberCurrentWeek(run, groupOf(key), now);
      assert.equal(current.phase, "running", `${key}: the run is not under way`);
      assert.equal(current.weekNumber, RUNNING.currentWeek, `${key}: the week under way is not week ${RUNNING.currentWeek}`);
    }
    // A met yesterday, 6pm to 8pm; D yesterday 2pm to 4pm; B meets tomorrow and C the day after, at 6pm.
    const expected = { a: [addDays(today, -1), "18:00", "20:00"], d: [addDays(today, -1), "14:00", "16:00"], b: [addDays(today, 1), "18:00", "20:00"], c: [addDays(today, 2), "18:00", "20:00"] };
    for (const [key, [day, starts, ends]] of Object.entries(expected)) {
      const s = sessionOf(key, RUNNING.currentWeek);
      assert.equal(s.dateKey, day, `${key}'s week ${RUNNING.currentWeek} session is not on ${day}`);
      assert.equal(londonDay(s.startsAt), day);
      assert.equal(timeOf(s.startsAt), starts, `${key} does not start at ${starts} in London`);
      assert.equal(timeOf(s.endsAt), ends, `${key} does not end at ${ends} in London`);
      assert.equal(s.startsAt.getTime(), dates.session(key, RUNNING.currentWeek).startsAt.getTime(), `the seed dates ${key}'s session apart from the site`);
      if (key === "a" || key === "d") assert.ok(s.endsAt.getTime() < now.getTime(), `${key}'s session has not ended`);
      else assert.ok(s.startsAt.getTime() > now.getTime(), `${key}'s session has started`);
      // Week 1 is over for every group, so it is the reading list's week.
      const first = sessionOf(key, 1);
      assert.ok(first.endsAt.getTime() < now.getTime(), `${key}'s week 1 session has not ended`);
      assert.equal(first.startsAt.getTime(), dates.session(key, 1).startsAt.getTime());
    }
    // Every finished register is finished after its session ended and before now, and keeps the site's start.
    for (const [path, raw] of Object.entries(built).filter(([p]) => p.startsWith("courseAttendance/"))) {
      const register = registersStore.normalizeCourseAttendance(idOf(path), raw);
      const key = Object.keys(RUNNING.groups).find((k) => RUNNING.groups[k] === register.groupId);
      const s = sessionOf(key, register.weekNumber);
      assert.equal(raw.sessionAt.getTime(), s.startsAt.getTime(), `${path} keeps a start the site does not give it`);
      if (register.pushedAt) assert.ok(s.endsAt.getTime() < register.pushedAt.getTime() && register.pushedAt.getTime() < now.getTime(), `${path} is finished outside its session's end and now`);
      for (const at of Object.values(register.onlineSaid)) assert.ok(at.getTime() < s.startsAt.getTime(), `${path}: a word was said after the session started`);
      for (const at of Object.values(register.excusedInAdvance)) assert.ok(at.getTime() < s.startsAt.getTime(), `${path}: a word was said after the session started`);
    }
    // A's week 2 report is open now, as the report page decides it, and stays open until A's week 3 session.
    const windowOfA = reportModel.reportWindowOf(sessions.resolveSessions(run, groupOf("a")), "w02");
    assert.equal(reportModel.windowStateAt(windowOfA, now), "open", "A's week 2 report is not open");
    // Ottilie's place runs from the week the site gives somebody placed at the moment Ottilie was.
    assert.equal(calendars.joinedWeekFor(run, groupOf("a"), dates.lateJoinerAt), RUNNING.currentWeek, "a place made when Ottilie's was would not run from the week under way");
    // Wynn's swap was made before the earlier of the two sessions, as the swap requires, and Hollis's before D's.
    assert.ok(dates.saidAt.getTime() < sessionOf("a", RUNNING.currentWeek).startsAt.getTime());
    assert.ok(dates.saidAt.getTime() < Math.min(sessionOf("d", RUNNING.currentWeek).startsAt.getTime(), sessionOf("c", RUNNING.currentWeek).startsAt.getTime()));
    // The answers were sent after the groups went out and the weeks were ready, before week 1's first session.
    assert.ok(dates.toldAt.getTime() < dates.answersSentAt.getTime() && dates.weeksReadyAt.getTime() < dates.answersSentAt.getTime());
    assert.ok(dates.answersSentAt.getTime() < Math.min(...Object.keys(RUNNING.groups).map((k) => sessionOf(k, 1).startsAt.getTime())));
    // The term's days hold the run, and its academic year is the site's.
    const term = built[`admissionRounds/${RUNNING.term}`];
    assert.ok(term.startsOn <= run.startDate && run.startDate < term.endsOn);
    assert.equal(term.academicYear, users.currentAcademicYear(new Date(`${run.startDate}T12:00:00Z`)));
  });
}

test("the seed's London wall clock is the site's own, on both sides of both clock changes", async () => {
  const weekPlan = await loadTs("lib/courses/weekPlan.ts");
  for (const [key, time] of [["2027-03-27", "18:00"], ["2027-03-28", "09:00"], ["2027-03-29", "14:00"], ["2027-10-30", "20:00"], ["2027-10-31", "09:00"], ["2027-11-01", "18:00"], ["2027-01-15", "12:00"], ["2027-07-15", "12:00"]]) {
    assert.equal(londonInstant(key, time).getTime(), weekPlan.londonWallClockToInstant(key, time).getTime(), `${key} ${time}`);
  }
});
