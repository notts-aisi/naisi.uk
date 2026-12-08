/**
 * THE STARTER-QUESTIONS SCRIPT (run via `npm test`).
 *
 * `scripts/seed-intake-questions.mjs` enters one term's shared sections and
 * one intake's course sections through the form builder's own writers. This
 * suite runs its plan and its driver against the in-memory store the other
 * per-course suites use, with the real writers behind it:
 *
 * 1. the data file is entered, and every word of it lands;
 * 2. it can be run twice and leaves one copy;
 * 3. it replaces nothing that has locked, and leaves a closing term alone;
 * 4. a dry run writes nothing;
 * 5. the production project is refused by name, and the script's source
 *    names no way to send mail.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_SET, TERM, termSeed } from "./lib/perCourseTermWorld.mjs";
import { applyStarter, checkProject, planStarter } from "../scripts/lib/starterQuestions.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(ROOT, "scripts", "data", "intake-starter-questions.json"), "utf8"));

const made = makeWorld("__starterQuestions");
const { world, reset, everything, lib } = made;
const parse = await lib("applications", "intakes", "formParse.ts");
const modules = { write: await lib("applications", "intakes", "formWrite.ts"), normalise: await lib("applications", "intakes", "formNormalise.ts"), parse };
const model = await lib("applications", "intakes", "formModel.ts");

/** The side document of an intake with its questions open: the field there, and null. */
const OPEN = { [`intakeSettings/${TERM}__${INTAKE}`]: { termId: TERM, intakeId: INTAKE, questionsLockedAt: null } };
const seed = (options = {}) => termSeed({ ...options, over: { ...OPEN, ...(options.over ?? {}) } });

const termPath = `admissionRounds/${TERM}`;
const run = (write = true) => applyStarter({ db: world.db, lib: modules, termId: TERM, intakeId: INTAKE, data, write });
const setsOf = () =>
  world.db
    .paths()
    .filter((path) => path.startsWith(`${termPath}/questionSets/`))
    .map((path) => ({ path, ...world.db.read(path) }));

describe("the starter questions", () => {
  test("every question in the data file passes the parser the routes use", () => {
    for (const section of [...data.shared, ...data.course]) {
      section.questions.forEach((question, at) => {
        const parsed = parse.parseFormQuestion(question, at + 1);
        assert.equal(parsed.ok, true, `${section.label} question ${at + 1}: ${parsed.error}`);
      });
      assert.ok(section.label.length <= model.FORM_LIMITS.setLabel);
    }
    assert.equal(data.shared.length <= 8 && data.course.length <= 6, true);
    assert.equal(data.course.filter((section) => section.timeQuestion).length, 1);
    assert.equal([...data.shared, ...data.course].flatMap((s) => s.questions).filter((q) => q.type === "grid").length, 1);
    // Every long answer is scored, 250 to 1,000 words, with the same help line.
    for (const q of [...data.shared, ...data.course].flatMap((s) => s.questions).filter((q) => q.type === "long")) {
      assert.deepEqual([q.scored, q.minWords, q.maxWords, q.help], [true, 250, 1000, "Bullet points are welcome."]);
    }
  });

  test("a run enters every section, and a second run leaves one copy", async () => {
    reset(seed());
    const sectionsBefore = setsOf().length;
    const first = await run();
    assert.equal(first.ok, true, first.lines.join("\n"));
    assert.ok(!first.lines.some((line) => line.includes("refused")), first.lines.join("\n"));
    const after = setsOf();
    assert.equal(after.length, sectionsBefore + 7);
    const reading = after.find((set) => set.label === "The reading");
    assert.deepEqual(reading.scope, { type: "programme", programmeId: INTAKE });
    assert.match(reading.applicantLine, /\(https:\/\/www\.lesswrong\.com\//);
    assert.equal(reading.questions[1].text.includes("$\\lambda$"), true);
    assert.equal(after.find((set) => set.label === "Time").timeQuestion, true);
    assert.deepEqual(after.find((set) => set.label === "Time and availability").scope, { type: "everybody" });
    const ids = (set) => set.questions.map((question) => question.id);
    const readingIds = ids(reading);

    const second = await run();
    assert.equal(second.ok, true);
    const again = setsOf();
    assert.equal(again.length, after.length);
    assert.deepEqual(ids(again.find((set) => set.label === "The reading")), readingIds);
    assert.equal(world.db.read(termPath).questionSetIds.length, 1 + 7);
    assert.deepEqual(world.mail, []);
  });

  test("a dry run says what it would do and writes nothing", async () => {
    reset(seed());
    const before = everything();
    const result = await run(false);
    assert.equal(result.ok, true);
    assert.equal(result.lines.filter((line) => line.startsWith("create")).length, 7);
    assert.equal(everything(), before);
  });

  test("a scope whose questions have locked is left alone, and the other is entered", async () => {
    reset(seed({ term: { sharedLockedAt: new Date("2027-01-12T10:00:00Z") } }));
    const result = await run();
    assert.equal(result.lines.filter((line) => line.startsWith("skip")).length, 4);
    assert.ok(result.lines.some((line) => /its questions have locked/.test(line)));
    const labels = setsOf().map((set) => set.label);
    assert.ok(labels.includes("The reading"));
    assert.ok(!labels.includes("Your background"));
    // Replaced nothing that was locked: a locked section that already holds a question keeps it.
    reset(seed({ over: { [`intakeSettings/${TERM}__${INTAKE}`]: { termId: TERM, intakeId: INTAKE, questionsLockedAt: new Date("2027-01-12T10:00:00Z") } } }));
    const before = world.db.read(`${termPath}/questionSets/${INTAKE_SET}`);
    await run();
    assert.deepEqual(world.db.read(`${termPath}/questionSets/${INTAKE_SET}`), before);
    assert.ok(!setsOf().some((set) => set.label === "The reading"));
  });

  test("a term being deleted or archived is left alone", async () => {
    for (const over of [{ destroying: true }, { archived: true }]) {
      reset(seed({ term: over }));
      const before = everything();
      const result = await run();
      assert.ok(result.lines.every((line) => line.startsWith("skip")), result.lines.join("\n"));
      assert.equal(everything(), before);
    }
  });

  test("it refuses a term that is not there, one of the older kind, and an intake that is not on it", async () => {
    reset(seed());
    const args = { db: world.db, lib: modules, data };
    assert.match((await applyStarter({ ...args, termId: "nope", intakeId: INTAKE })).lines[0], /no term/);
    assert.match((await applyStarter({ ...args, termId: TERM, intakeId: "nope" })).lines[0], /no intake/);
    const autumn = world.db.paths().find((path) => /^admissionRounds\/[^/]+$/.test(path) && world.db.read(path).formVersion === 2).split("/")[1];
    assert.match((await applyStarter({ ...args, termId: autumn, intakeId: INTAKE })).lines[0], /not a term/);
    assert.equal((await planStarter({ ...args, normalise: modules.normalise, termId: TERM, intakeId: INTAKE })).error, null);
  });

  test("a settings document that cannot be read leaves the course sections alone, and the shared ones are entered", async () => {
    reset(termSeed());
    const result = await run();
    assert.ok(result.lines.some((line) => /its settings could not be read/.test(line)), result.lines.join("\n"));
    assert.equal(result.lines.filter((line) => line.startsWith("skip")).length, 3);
    assert.ok(setsOf().some((set) => set.label === "Your background"));
    assert.ok(!setsOf().some((set) => set.label === "The reading"));
  });

  test("what it sends goes through the routes' parsers first, and a refusal stops the run", async () => {
    reset(seed());
    const bad = structuredClone(data);
    bad.shared[1].questions[0].text = "x".repeat(601);
    const before = everything();
    const result = await applyStarter({ db: world.db, lib: modules, termId: TERM, intakeId: INTAKE, data: bad, write: true });
    assert.equal(result.ok, false);
    assert.ok(result.lines.some((line) => /stopped: the routes would refuse this/.test(line)), result.lines.join("\n"));
    // The first section went in before the refusal; nothing after it did.
    assert.ok(!setsOf().some((set) => set.label === "AI and AI safety"));
    assert.notEqual(everything(), before);
  });

  test("the production project is refused by name, and the script can send nothing", () => {
    for (const project of ["naisi-uk", "NAISI-UK", " naisi-uk ", "naisi-website", "", null, undefined]) {
      assert.notEqual(checkProject(project), null, String(project));
    }
    assert.equal(checkProject("naisi-uk-dev"), null);
    // It writes to the projects it is told it MAY, and no other.
    for (const other of ["some-other-project", "naisi-uk-dev-2", "naisi-uk-staging"]) assert.match(checkProject(other), /not a project this may write to/);
    assert.match(checkProject("naisi-uk"), /production project/);
    const source = readFileSync(join(ROOT, "scripts", "seed-intake-questions.mjs"), "utf8") + readFileSync(join(ROOT, "scripts", "lib", "starterQuestions.mjs"), "utf8");
    assert.doesNotMatch(source, /sendEmail|nodemailer|resend|email\/send/i);
    assert.ok(CAST.zach);
  });
});
