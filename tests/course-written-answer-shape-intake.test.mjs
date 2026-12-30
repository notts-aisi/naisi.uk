/**
 * A WRITTEN ANSWER WHOSE SHAPE CHANGES UNDER THE WORDS, ON A RUN A TERM'S
 * INTAKE NAMES: the same as on the older combined form's run
 * (`tests/course-written-answer-shape.test.mjs`), so the rule is not a change
 * of one term. Spring 2027 beside the written answers' world: the AGI
 * Strategy intake names the AGI course's Spring run, Mo is told a place in
 * Spring Tuesdays, and the Spring run's week 1 has a written answer of one
 * box. Driven through the real paste, written answer and my-exercises routes.
 *
 * Every word in the weeks and the answers is made up.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { TERM } from "./lib/perCourseTermWorld.mjs";
import { SPRING, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { NOW, ONE_BOX, RUN, makeWrittenAnswersWorld, writtenSeed } from "./lib/writtenAnswersWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWrittenAnswersWorld("__writtenAnswerShapeIntake");
const { weekToMarkdown } = await w.loadTs("lib/courses/weekBlocks/markdownWrite.ts");
const paste = await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks");

/** Tue 2 Feb 2027, noon: Spring Tuesdays told on 1 Feb, its week 1 session on Tue 9 Feb at 6pm. */
const BEFORE_SPRING_WEEK_ONE = "2027-02-02T12:00:00Z";
/** Mo's draft of week 1's one box. */
const ONE_BOX_WORDS = "The keepers who live by the shore should keep them, because they see every lamp each night";
const SPRING_WEEK = `courseRuns/${SPRING}/weeks/w01`;

/** The world, with Spring 2027 beside it. */
function springSeed() {
  const seed = writtenSeed();
  const spring = intakeHubSeed();
  for (const path of [`admissionRounds/${TERM}`, `courseRuns/${SPRING}`, `courseGroups/${TUESDAYS}`, `courseEnrolments/${SPRING}__mo`, "users/mo", "users/fern"]) {
    seed[path] = spring[path];
  }
  // Marked ready: on a course of a per-course term a week opens to people taking part once it is (CHANGED ON PURPOSE).
  seed[SPRING_WEEK] = { ...structuredClone(seed[`courseRuns/${RUN.agi}/weeks/w02`]), weekNumber: 1, published: true, ready: true };
  return seed;
}

/** The written answer of the Spring run's week 1 as stored now. */
function answerOf() {
  for (const block of w.world.db.read(SPRING_WEEK).blocks) {
    if (block.type === "writtenAnswer") return block;
    if (block.type === "part") for (const inner of block.blocks) if (inner.type === "writtenAnswer") return inner;
  }
  throw new Error("week 1 has no written answer");
}

/** Every word a row still holds: its own fields and every version kept on it. */
function storedWords(row) {
  const out = [];
  const add = (version) => {
    if (typeof version?.text === "string") out.push(version.text);
    if (version?.boxes && typeof version.boxes === "object") out.push(...Object.values(version.boxes));
  };
  add(row);
  for (const version of row?.earlierVersions ?? []) add(version);
  return out.join("\n");
}

describe("a run a term's intake names: the same", () => {
  test("the paste asks with the count, Mo's next keystroke keeps the words, and Mo's own rows carry them", async () => {
    w.reset(springSeed());
    w.at(BEFORE_SPRING_WEEK_ONE);
    const at = { runId: SPRING, weekId: "w01" };
    const wrote = await w.call("mo", w.routes.write.PUT, { runId: SPRING, answerId: ONE_BOX.id }, { course: true, body: { weekId: "w01", text: ONE_BOX_WORDS } });
    assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
    const stored = w.world.db.read(SPRING_WEEK);
    const intoBoxes = (answer) => ({ ...answer, words: null, boxes: [{ id: "wb-keeper", label: "Who keeps them", hint: "" }, { id: "wb-reason", label: "Why them", hint: "" }] });
    const swap = (block) => (block.type === "writtenAnswer" ? intoBoxes(block) : block);
    const blocks = stored.blocks.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.map(swap) } : swap(block)));
    const markdown = weekToMarkdown({ weekNumber: 1, title: stored.title, blocks }, { dayBeforeTime: "12:00" });
    const read = await w.call("zach", paste.POST, at, { course: true, body: { markdown } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.answers, 1, "Mo, who wrote in the one box");
    const before = w.everything();
    assert.equal((await w.call("zach", paste.PUT, at, { course: true, body: { markdown } })).status, 409);
    assert.equal(w.everything(), before, "nothing written without the yes");
    assert.equal((await w.call("zach", paste.PUT, at, { course: true, body: { markdown, confirmAnswers: 1 } })).status, 200);
    const [first] = answerOf().boxes;
    const typed = await w.call("mo", w.routes.write.PUT, { runId: SPRING, answerId: ONE_BOX.id }, { course: true, body: { weekId: "w01", boxes: { [first.id]: "K" } } });
    assert.equal(typed.status, 200, JSON.stringify(typed.body));
    const row = w.world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__${ONE_BOX.id}`);
    assert.ok(storedWords(row).includes(ONE_BOX_WORDS), JSON.stringify(row));
    // The write's own answer, and Mo's rows as the week page reads them, carry the words kept.
    assert.deepEqual(typed.body.response.written.keptShapes, [{ text: ONE_BOX_WORDS, boxes: null, savedAt: new Date(BEFORE_SPRING_WEEK_ONE).toISOString() }]);
    w.world.user = w.sessionOf("mo");
    w.world.course = true;
    const own = await w.routes.myExercises.GET(new Request("https://naisi.invalid/api?week=1"), { params: Promise.resolve({ runId: SPRING }) });
    w.world.course = false;
    assert.equal(own.status, 200);
    const mine = own.body.responses.find((each) => each.exerciseId === ONE_BOX.id);
    assert.equal(mine.written.keptShapes[0].text, ONE_BOX_WORDS);
  });
});
