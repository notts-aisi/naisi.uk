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
