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
 * THE RUNNING COURSE: every kind of record the seed writes for it is read back
 * by the site's own reader for that kind, BOTH WAYS. Each kind's list below
 * names every field the seed writes, with how the reader keeps it; the seed
 * writing a field not on its list fails (the record has drifted from what the
 * reader takes), and a field on a list the seed never writes fails too (the
 * list has gone stale). Then the world is dated at a table of instants through
 * the site's own session dating, so it is proved at hours nobody runs it.
 */
const sessions = await loadTs("lib/courses/sessions.ts");
const groupsStore = await loadTs("lib/firestore/courseGroups.ts");
const registersStore = await loadTs("lib/firestore/courseAttendance.ts");
const placesStore = await loadTs("lib/firestore/courseEnrolments.ts");
const feedbackStore = await loadTs("lib/firestore/courseFeedback.ts");
const answers = await loadTs("lib/courses/writtenAnswers/model.ts");
const weekReady = await loadTs("lib/courses/weekReady.ts");
const pieces = await loadTs("lib/courses/coursework/pieceFacts.ts");
const reportModel = await loadTs("lib/courses/sessionReports/model.ts");
const calendars = await loadTs("lib/courses/groupResolve.ts");
const { RUNNING } = await import("../scripts/e2e/emulators/people.mjs");
const { londonInstant, runningDates, runningDocuments } = await import("../scripts/e2e/emulators/seed.mjs");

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
      held: true,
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
      selfEnrolled: true,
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
};

const KIND_OF = [
  ["courseGroups/", "group"],
  ["courseAttendance/", "register"],
  ["courseEnrolments/", "place"],
  ["courseExerciseResponses/", "answer"],
  ["courseFeedback/", "feedback"],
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
  for (const key of ["courseId", "courseTitle", "label", "status", "startDate", "groupsGoOutOn", "groupCount", "enrolledCount"]) assert.deepEqual(run[key], runRaw[key], `the run's ${key}`);
  assert.equal(run.status, "running");
  assert.equal(run.startDate, raw.week1, "the run does not start on the intake's week 1");
  assert.deepEqual(run.weekPlan.map((w) => w.weekNumber), [1, 2, 3]);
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

test("the running course's places are told, Ottilie's runs from the week under way, and Wynn's visit is to B this week", () => {
  const places = new Map(runningUnder("courseEnrolments/").map(([path, raw]) => [raw.uid, placesStore.normalizeCourseEnrolment(idOf(path), raw)]));
  assert.equal(places.size, 11);
  for (const place of places.values()) assert.equal(placesStore.placementIsTold(place), true, `${place.uid} is not told their group`);
  assert.equal(places.get(PEOPLE.runOttilie.uid).joinedWeekNumber, RUNNING.currentWeek);
  assert.deepEqual(places.get(PEOPLE.runWynn.uid).visits.map((v) => [v.weekNumber, v.groupId]), [[RUNNING.currentWeek, RUNNING.groups.b]]);
  const groups = runningUnder("courseGroups/").map(([path, raw]) => groupsStore.normalizeCourseGroup(idOf(path), raw));
  for (const group of groups) {
    const members = [...places.values()].filter((p) => p.groupId === group.id).length;
    assert.equal(group.memberCount, members, `${group.name}'s count of members is not its places`);
    assert.equal(group.facilitatorUids.some((uid) => places.has(uid)), false, `${group.name}'s facilitator holds a place`);
  }
});

/**
 * THE CLOCK TABLE. The world built at each instant and dated through the site's own resolver: London midnight from
 * both sides in winter and in summer, a Sunday, both days the clocks change and the days after them, a week whose
 * first session is before a change and whose second is after it, and the real clock.
 */
const RUNNING_CLOCKS = {
  "the real clock": new Date(),
  "a minute before London midnight in winter": new Date("2027-01-12T23:59:00Z"),
  "a minute after London midnight in winter": new Date("2027-01-13T00:01:00Z"),
  "a minute before London midnight in summer": new Date("2027-06-15T22:59:00Z"),
  "a minute after London midnight in summer": new Date("2027-06-15T23:01:00Z"),
  "a Sunday": new Date("2027-02-14T12:00:00Z"),
  "the Sunday the clocks go forward": new Date("2027-03-28T12:00:00Z"),
  "the day after the clocks go forward": new Date("2027-03-29T08:00:00Z"),
  "a week after the clocks go forward, week 1 before it and week 2 after": new Date("2027-04-02T12:00:00Z"),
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
    // Ottilie's place runs from the week the site gives somebody placed when she was.
    assert.equal(calendars.joinedWeekFor(run, groupOf("a"), dates.lateJoinerAt), RUNNING.currentWeek, "a place made when Ottilie's was would not run from the week under way");
    // Wynn's swap was made before the earlier of the two sessions, as the swap requires.
    assert.ok(dates.saidAt.getTime() < sessionOf("a", RUNNING.currentWeek).startsAt.getTime());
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
