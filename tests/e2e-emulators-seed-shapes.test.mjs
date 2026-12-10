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
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";
import { autumnDocuments, termDocuments, userDocument } from "../scripts/e2e/emulators/seed.mjs";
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
