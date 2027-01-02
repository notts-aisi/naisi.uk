/**
 * WHICH COURSEWORK COUNTS TOWARDS THE CERTIFICATE, AS THE WEEKS STORE IT:
 * `countsForCertificate` on a task, a link box and a written answer
 * (`src/lib/courses/weekBlocks/model.ts`), and the one reader of the pieces
 * switched on (`countingPiecesOf` in `src/lib/courses/weekBlocks/reader.ts`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *
 *  1. A block without the key reads as not counting, and a week stored
 *     before the key existed reads exactly as it did: no key is added.
 *  2. A strict `true` reads as on; anything else reads as off, with no key.
 *  3. The pieces switched on, in page order across a week's sections and in
 *     week order across the weeks; a reflection or a fill-in box never
 *     counts, nor does a week written before blocks.
 *  4. Only a piece with something handed in can count: the one answer to
 *     "can this block count" for every kind of block, and a task closed by a
 *     tick alone left out of the pieces even with the key stored on it.
 *
 * Every title and id here is made up.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const model = await loadTs("lib/courses/weekBlocks/model.ts");
const reader = await loadTs("lib/courses/weekBlocks/reader.ts");

const p = (text) => ({ type: "p", runs: [{ text }] });
const task = (id, title, over = {}) => ({ id, type: "task", title, what: [p("Do it.")], closes: "tick", linkLabel: "", question: "", answerWords: null, driveOnly: false, minutes: null, ...over });
const linkBox = (id, label, over = {}) => ({ id, type: "linkBox", label, hint: "", driveOnly: false, minutes: null, ...over });
const answer = (id, over = {}) => ({ id, type: "writtenAnswer", prompt: [p("Say why.")], boxes: [], guidance: [], words: null, due: "dayBefore", ...over });
const part = (id, blocks) => ({ id, type: "part", title: `Part ${id}`, time: "", framing: [], blocks });

describe("1. a block without the key, and a week stored before it", () => {
  test("a week stored before the key reads exactly as it did", () => {
    const blocks = [part("s1", [answer("wa"), task("tk", "Sketch a bridge"), linkBox("lb", "Your sketch")])];
    const read = model.sanitizeWeekBlocks(JSON.parse(JSON.stringify(blocks)));
    assert.deepEqual(read, blocks);
    for (const block of read[0].blocks) assert.equal("countsForCertificate" in block, false, block.type);
  });
});

describe("2. only a strict true reads as on", () => {
  test("true is kept on each of the three kinds", () => {
    const read = model.sanitizeWeekBlocks([part("s1", [answer("wa", { countsForCertificate: true }), task("tk", "Sketch a bridge", { countsForCertificate: true }), linkBox("lb", "Your sketch", { countsForCertificate: true })])]);
    assert.deepEqual(read[0].blocks.map((block) => block.countsForCertificate), [true, true, true]);
  });

  test("anything else reads as off, with no key", () => {
    for (const value of [false, "true", 1, null, {}, [true]]) {
      const read = model.sanitizeWeekBlocks([part("s1", [answer("wa", { countsForCertificate: value }), task("tk", "Sketch a bridge", { countsForCertificate: value }), linkBox("lb", "Your sketch", { countsForCertificate: value })])]);
      for (const block of read[0].blocks) assert.equal("countsForCertificate" in block, false, `${block.type} with ${JSON.stringify(value)}`);
    }
  });

  test("no other kind of block takes the key", () => {
    const read = model.sanitizeWeekBlocks([part("s1", [{ id: "r1", type: "reflection", prompts: [{ id: "r1-a", text: "What did you notice?" }], countsForCertificate: true }])]);
    assert.equal("countsForCertificate" in read[0].blocks[0], false);
  });
});

describe("3. the pieces switched on", () => {
  const week = (weekNumber, blocks) => ({ id: `w0${weekNumber}`, weekNumber, summary: "", materials: [], exercises: [], checklist: [], blocks });

  test("in page order across the sections, and in week order across the weeks", () => {
    const weeks = [
      week(4, [part("s4", [linkBox("lb4", "Your map", { countsForCertificate: true }), task("tk4", "Not this one")])]),
      week(2, [
        part("s2a", [task("tk2", "Sketch a bridge", { closes: "link", linkLabel: "Link to it", countsForCertificate: true }), { id: "r2", type: "reflection", prompts: [{ id: "r2-a", text: "What did you notice?" }] }]),
        part("s2b", [answer("wa2", { countsForCertificate: true })]),
      ]),
      week(3, [part("s3", [answer("wa3"), linkBox("lb3", "Not this one either")])]),
    ].map((each) => ({ ...each, blocks: model.sanitizeWeekBlocks(each.blocks) }));
    assert.deepEqual(reader.countingPiecesOf(weeks), [
      { weekNumber: 2, weekId: "w02", blockId: "tk2", kind: "task", name: "Sketch a bridge" },
      { weekNumber: 2, weekId: "w02", blockId: "wa2", kind: "answer", name: "" },
      { weekNumber: 4, weekId: "w04", blockId: "lb4", kind: "linkBox", name: "Your map" },
    ]);
  });

  test("none with nothing switched on, and none on a week written before blocks", () => {
    assert.deepEqual(reader.countingPiecesOf([week(1, model.sanitizeWeekBlocks([part("s1", [task("tk", "Sketch a bridge")])]))]), []);
    const legacy = { id: "w01", weekNumber: 1, summary: "", materials: [], exercises: [{ id: "e1", prompt: "Old.", maxLength: null, required: true }], checklist: [] };
    assert.deepEqual(reader.countingPiecesOf([legacy]), []);
    assert.deepEqual(reader.countingPiecesOf([]), []);
  });
});

describe("4. only a piece with something handed in can count", () => {
  const week = (weekNumber, blocks) => ({ id: `w0${weekNumber}`, weekNumber, summary: "", materials: [], exercises: [], checklist: [], blocks });

  test("the one answer, for every kind of block", () => {
    const yes = new Set(["writtenAnswer", "linkBox"]);
    const kinds = ["thisWeek", "text", "outcomes", "contentNote", "part", "source", "reflection", "chooseOne", "table", "writtenAnswer", "cases", "fillIn", "checklist", "inTheSession", "goFurther", "handsOn", "task", "linkBox"];
    assert.deepEqual([...new Set([...model.TOP_LEVEL_TYPES, ...model.PART_CHILD_TYPES])].filter((kind) => !kinds.includes(kind)), [], "every kind of block is asked about");
    for (const kind of kinds.filter((each) => each !== "task")) assert.equal(model.canCountTowardsCertificate({ type: kind }), yes.has(kind), kind);
    assert.deepEqual(
      model.TASK_CLOSES.map((closes) => [closes, model.canCountTowardsCertificate(task("tk", "Sketch a bridge", { closes }))]),
      [["tick", false], ["link", true], ["answer", true], ["link-and-answer", true]],
    );
    assert.equal(model.canCountTowardsCertificate({ type: "task" }), false, "a task that says nothing of how it closes");
    assert.equal(model.canCountTowardsCertificate({ type: "task", closes: "anything" }), false);
  });

  test("a task closed by a tick alone is left out of the pieces, with the key stored on it", () => {
    const blocks = model.sanitizeWeekBlocks([part("s1", [task("tick", "Read the tide chart", { countsForCertificate: true }), task("link", "Post your chart", { closes: "link", linkLabel: "Link to it", countsForCertificate: true })])]);
    assert.equal(blocks[0].blocks[0].countsForCertificate, true, "the key is kept as stored");
    assert.deepEqual(reader.countingPiecesOf([week(2, blocks)]).map((piece) => piece.blockId), ["link"]);
    const changed = model.sanitizeWeekBlocks([part("s1", [task("tick", "Read the tide chart", { closes: "answer", question: "What did the chart show?", countsForCertificate: true })])]);
    assert.deepEqual(reader.countingPiecesOf([week(2, changed)]).map((piece) => piece.blockId), ["tick"], "the same task, closed with an answer, counts");
  });
});
