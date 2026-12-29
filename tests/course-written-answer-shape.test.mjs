/**
 * A WRITTEN ANSWER WHOSE SHAPE CHANGES UNDER THE WORDS: a paste of the week
 * (the run's own, or a group's own copy) or a restore of an earlier version
 * can turn an answer of one box into labelled boxes, or labelled boxes into
 * one box, after people have written in it. The person's words sit in the
 * field of the old shape (`text`, or `boxes`), and their next save writes the
 * other one.
 *
 *  1. The words are kept: the person's next keystroke in the new shape, and
 *     emptying the new box, keep the old shape's words as an earlier version
 *     (`shape`) in the same write, whichever way the shape went and whatever
 *     changed it.
 *  2. The paste and the restore ask first: the boxes a change of shape takes
 *     out (labelled boxes, or an answer's one box) are counted, one answer
 *     for each person who wrote in each, a draft or a sent answer, in the
 *     question each already asks; a press without the yes writes nothing; a
 *     group's own copy counts its own people. The save's record counts what
 *     it always counted, so a notice about it says what it said.
 *
 * Driven through the real routes: the paste (Read it, then Save, as the
 * week's page sends them), the history's compare and its restore, and the
 * written answer's own route. Chloe is a fellow of Group B. The clock is
 * before each week's session for Group B, so a draft crosses no other line
 * and keeps no other version.
 *
 * Every word in the weeks and the answers is made up.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { B, BOXES, NOW, ONE_BOX, RUN, makeWrittenAnswersWorld } from "./lib/writtenAnswersWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWrittenAnswersWorld("__writtenAnswerShape");
const { weekToMarkdown } = await w.loadTs("lib/courses/weekBlocks/markdownWrite.ts");
const { RESTORE_WORDS } = await w.loadTs("lib/courses/weekEdit/words.ts");
const R = {
  paste: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks"),
  groupPaste: await w.courseRoute("groups", "[groupId]", "weeks", "[weekId]", "blocks"),
  history: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "history"),
  compare: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]"),
  restore: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "history", "[saveId]", "restore"),
};

/** Sun 8 Nov, noon: before Group B's week 2 session (Tue 10 Nov, 6pm), with week 2 a draft. */
const BEFORE_WEEK_TWO = "2026-11-08T12:00:00Z";

/** Chloe's draft of week 2's one box. */
const ONE_BOX_WORDS = "The keepers who live by the shore should keep them, because they see every lamp each night";
/** Chloe's draft of week 3's labelled boxes. */
const BOX_WORDS = { "wb-what": "Mending the old lens", "wb-who": "The harbour master", "wb-next": "Write to the harbour office" };

beforeEach(() => {
  w.reset();
});

const weekPath = (n) => `courseRuns/${RUN.agi}/weeks/w0${n}`;
const params = (n) => ({ runId: RUN.agi, weekId: `w0${n}` });
/** Group B's own copy of week `n`. */
const copyPath = (n) => `courseGroups/${B}/weeks/w0${n}`;

/** The written answer of week `n` as stored now, in the run's week or at `path`. */
function answerOf(n, path = weekPath(n)) {
  const week = w.world.db.read(path);
  for (const block of week.blocks) {
    if (block.type === "writtenAnswer") return block;
    if (block.type === "part") for (const inner of block.blocks) if (inner.type === "writtenAnswer") return inner;
  }
  throw new Error(`week ${n} has no written answer`);
}

/** Week `n` as Markdown, its written answer changed by `change`: what an admin pastes back. */
function markdownWith(n, change) {
  const week = w.world.db.read(weekPath(n));
  const swap = (block) => (block.type === "writtenAnswer" ? change(structuredClone(block)) : block);
  const blocks = week.blocks.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.map(swap) } : swap(block)));
  return weekToMarkdown({ weekNumber: n, title: week.title, blocks }, { dayBeforeTime: "12:00" });
}

/** One box to labelled boxes: a list of bold headings under the question, and no word range. */
const intoBoxes = (answer) => ({
  ...answer,
  words: null,
  boxes: [
    { id: "wb-keeper", label: "Who keeps them", hint: "" },
    { id: "wb-reason", label: "Why them", hint: "" },
  ],
});
/** Labelled boxes to one box: the list gone, and a word range. */
const intoOneBox = (answer) => ({ ...answer, words: { min: 20, max: 200 }, boxes: [] });

/** An admin pastes week `n`: Read it, then Save with the count it was shown, as the page does. */
async function paste(n, markdown, who = "zach") {
  const read = await w.call(who, R.paste.POST, params(n), { course: true, body: { markdown } });
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const confirm = read.body.answers > 0 ? { confirmAnswers: read.body.answers } : {};
  const saved = await w.call(who, R.paste.PUT, params(n), { course: true, body: { markdown, ...confirm } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  return { read: read.body, saved: saved.body };
}

/** The id of week `n`'s save of `kind` in its history, the newest of that kind. */
async function saveOf(n, kind) {
  const listed = await w.call("zach", R.history.GET, params(n), { course: true });
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  const found = listed.body.saves.find((save) => save.kind === kind);
  assert.ok(found, `week ${n} has no ${kind} in its history: ${JSON.stringify(listed.body.saves.map((save) => save.kind))}`);
  return found.id;
}

/** An admin restores save `saveId` of week `n` over the week as it is now, saying yes to the count asked about. */
async function restore(n, saveId, who = "zach") {
  const at = { ...params(n), saveId };
  const compared = await w.call(who, R.compare.GET, at, { course: true, query: "?against=now" });
  assert.equal(compared.status, 200, JSON.stringify(compared.body));
  const base = compared.body.restore.base;
  let answer = await w.call(who, R.restore.POST, at, { course: true, body: { base } });
  if (answer.status === 409 && typeof answer.body.answers === "number") {
    answer = await w.call(who, R.restore.POST, at, { course: true, body: { base, confirmAnswers: answer.body.answers } });
  }
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return { compared: compared.body, restored: answer.body };
}

/** Every word a row still holds: its own fields and every version kept on it. */
function storedWords(row) {
  if (!row) return "";
  const out = [];
  const add = (version) => {
    if (typeof version?.text === "string") out.push(version.text);
    if (version?.boxes && typeof version.boxes === "object") out.push(...Object.values(version.boxes));
  };
  add(row);
  for (const version of row.earlierVersions ?? []) add(version);
  return out.join("\n");
}

/** Each of `words` is still stored on `who`'s row for week `n` (Chloe's unless said). */
function assertKept(n, words, why, who = "chloe") {
  const row = w.world.db.read(w.rowPath(who, n));
  assert.ok(row, `${why}: ${who}'s row for week ${n} is gone`);
  for (const each of [words].flat()) {
    assert.ok(storedWords(row).includes(each), `${why}: "${each}" is no longer stored\n${JSON.stringify(row, null, 2)}`);
  }
  return row;
}

/** `who` (Chloe unless said) saves week `n`'s answer as the week page sends it. */
async function save(n, content, who = "chloe") {
  const answer = await w.write(who, n, content);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return answer.body;
}

/** Twenty-odd words for an answer that can be sent inside week 2's range of 20 to 40. */
const SENDABLE = "A keeper should live by the shore and know the lamps by heart, so the town can trust the light on every stormy night of the year";

// ---------------------------------------------------------------------------
// 1. The words are kept
// ---------------------------------------------------------------------------

describe("1. a person's words survive a change of their written answer's shape", () => {
  test("one box to labelled boxes by a paste: the next keystroke in a new box keeps the one box's words", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: ONE_BOX_WORDS });
    await paste(2, markdownWith(2, intoBoxes));
    const [first] = answerOf(2).boxes;
    assert.ok(first, "the paste made the answer labelled boxes");
    await save(2, { boxes: { [first.id]: "K" } });
    assertKept(2, [ONE_BOX_WORDS, "K"], "a keystroke after the paste");
  });

  test("labelled boxes to one box by a paste: the next keystroke in the one box keeps every box's words", async () => {
    await save(3, { boxes: BOX_WORDS });
    await paste(3, markdownWith(3, intoOneBox));
    assert.equal(answerOf(3).boxes.length, 0, "the paste made the answer one box");
    await save(3, { text: "K" });
    assertKept(3, [...Object.values(BOX_WORDS), "K"], "a keystroke after the paste");
  });

  test("emptying the new box after the switch keeps the row and the words", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: ONE_BOX_WORDS });
    await paste(2, markdownWith(2, intoBoxes));
    const boxes = Object.fromEntries(answerOf(2).boxes.map((box) => [box.id, ""]));
    await save(2, { boxes });
    const row = assertKept(2, ONE_BOX_WORDS, "the new boxes emptied");
    assert.equal(row.words, 0, "the answer now holds nothing in its new shape");
  });

  test("one box to labelled boxes by a restore: the next keystroke keeps the one box's words", async () => {
    // Week 3 is labelled boxes. Pasted as one box before anybody wrote, it has a version in boxes to go back to.
    await paste(3, markdownWith(3, intoOneBox));
    await save(3, { text: ONE_BOX_WORDS });
    await restore(3, await saveOf(3, "found"));
    assert.equal(answerOf(3).boxes.length, 3, "the restore brought the labelled boxes back");
    await save(3, { boxes: { "wb-what": "K" } });
    assertKept(3, [ONE_BOX_WORDS, "K"], "a keystroke after the restore");
  });

  test("labelled boxes to one box by a restore: the next keystroke keeps every box's words", async () => {
    w.at(BEFORE_WEEK_TWO);
    // Week 2 is one box. Pasted as labelled boxes before anybody wrote, it has a version of one box to go back to.
    await paste(2, markdownWith(2, intoBoxes));
    const boxes = Object.fromEntries(answerOf(2).boxes.map((box, i) => [box.id, `Box ${i + 1}: a keeper by the shore`]));
    await save(2, { boxes });
    await restore(2, await saveOf(2, "found"));
    assert.equal(answerOf(2).boxes.length, 0, "the restore brought the one box back");
    await save(2, { text: "K" });
    assertKept(2, [...Object.values(boxes), "K"], "a keystroke after the restore");
  });
});

// ---------------------------------------------------------------------------
// 2. The paste and the restore ask first
// ---------------------------------------------------------------------------

describe("2. a paste or a restore that changes the shape of an answer people have written in asks first, with the count", () => {
  test("one box to labelled boxes: the one box is taken out with an answer from each person who wrote in it, a draft and a sent answer alike", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: ONE_BOX_WORDS });
    await save(2, { text: SENDABLE }, "farah");
    assert.equal((await w.sendAnswer("farah", 2)).status, 200, "Farah sent hers");
    // Kofi never wrote: nothing of his is counted.
    const markdown = markdownWith(2, intoBoxes);
    const read = await w.call("zach", R.paste.POST, params(2), { course: true, body: { markdown } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.answers, 2);
    assert.deepEqual(
      read.body.removed.filter((item) => item.answers > 0),
      [{ id: ONE_BOX.id, kind: "answerBox", label: "Who should keep the lamps lit, and why? (its one box)", answers: 2 }],
    );

    // A press without the yes writes nothing, and says what it asks.
    const before = w.everything();
    const refused = await w.call("zach", R.paste.PUT, params(2), { course: true, body: { markdown } });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "This paste takes out an item with 2 answers. Confirm to save it anyway.");
    assert.equal(w.everything(), before, "nothing written without the yes");
    const wrongCount = await w.call("zach", R.paste.PUT, params(2), { course: true, body: { markdown, confirmAnswers: 1 } });
    assert.equal(wrongCount.status, 409, "a yes to another count is no yes");
    assert.equal(w.everything(), before);

    const saved = await w.call("zach", R.paste.PUT, params(2), { course: true, body: { markdown, confirmAnswers: 2 } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.answers, 2);
    // The save's record counts what it has always counted, so a notice about it says what it said.
    const record = w.world.db.read(`${weekPath(2)}/history/${saved.body.saveId}`);
    assert.equal(record.work.takenOut, 0);
    assert.equal(record.work.answers, 2, "the answer stays on the week, with both people's rows");
    // Both people's words are where they were until each next saves.
    assertKept(2, ONE_BOX_WORDS, "after the paste");
    assertKept(2, SENDABLE, "after the paste", "farah");
  });

  test("labelled boxes to one box: each box taken out counts the people who wrote in it", async () => {
    await save(3, { boxes: BOX_WORDS });
    await save(3, { boxes: { "wb-who": "My neighbour on the quay" } }, "farah");
    const markdown = markdownWith(3, intoOneBox);
    const read = await w.call("zach", R.paste.POST, params(3), { course: true, body: { markdown } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.deepEqual(
      read.body.removed.map((item) => [item.id, item.kind, item.label, item.answers]),
      BOXES.boxes.map((box) => [box.id, "answerBox", box.label, box.id === "wb-who" ? 2 : 1]),
    );
    assert.equal(read.body.answers, 4);
    const before = w.everything();
    const refused = await w.call("zach", R.paste.PUT, params(3), { course: true, body: { markdown } });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "This paste takes out items with 4 answers. Confirm to save it anyway.");
    assert.equal(w.everything(), before, "nothing written without the yes");
    await paste(3, markdown);
    assert.equal(answerOf(3).boxes.length, 0);
  });

  test("a paste that keeps the shape asks nothing new, and a week nobody wrote in asks nothing", async () => {
    // Nobody has written: the switch is asked about by nobody.
    const quiet = await w.call("zach", R.paste.POST, params(3), { course: true, body: { markdown: markdownWith(3, intoOneBox) } });
    assert.equal(quiet.body.answers, 0);
    // Written in, and pasted back as it is: nothing is taken out.
    await save(3, { boxes: BOX_WORDS });
    const same = await w.call("zach", R.paste.POST, params(3), { course: true, body: { markdown: markdownWith(3, (answer) => answer) } });
    assert.equal(same.status, 200, JSON.stringify(same.body));
    assert.equal(same.body.answers, 0);
  });

  test("a restore that changes the shape asks first, in its own words, and writes nothing without the yes", async () => {
    w.at(BEFORE_WEEK_TWO);
    await paste(2, markdownWith(2, intoBoxes));
    const boxes = Object.fromEntries(answerOf(2).boxes.map((box, i) => [box.id, `Box ${i + 1}: a keeper by the shore`]));
    await save(2, { boxes });
    const found = await saveOf(2, "found");
    const at = { ...params(2), saveId: found };
    const compared = await w.call("zach", R.compare.GET, at, { course: true, query: "?against=now" });
    assert.equal(compared.status, 200, JSON.stringify(compared.body));
    assert.equal(compared.body.restore.answers, 2, "both boxes Chloe wrote in");
    const before = w.everything();
    const refused = await w.call("zach", R.restore.POST, at, { course: true, body: { base: compared.body.restore.base } });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, RESTORE_WORDS.takesOut(2, 2));
    assert.equal(refused.body.answers, 2);
    assert.equal(w.everything(), before, "nothing written without the yes");
    await restore(2, found);
    assert.equal(answerOf(2).boxes.length, 0);
    // The restore's record counts what it has always counted.
    const listed = await w.call("zach", R.history.GET, params(2), { course: true });
    const newest = listed.body.saves.find((each) => each.kind === "restore");
    assert.deepEqual(w.world.db.read(`${weekPath(2)}/history/${newest.id}`).work.takenOut, 0);

    // And back to labelled boxes by restoring the paste: the one box Chloe has written in since is asked about.
    await save(2, { text: "K" });
    const paste1 = (await w.call("zach", R.history.GET, params(2), { course: true })).body.saves.find((each) => each.kind === "paste").id;
    const again = await w.call("zach", R.compare.GET, { ...params(2), saveId: paste1 }, { course: true, query: "?against=now" });
    assert.deepEqual(
      again.body.restore.takesOut.filter((item) => item.answers > 0).map((item) => [item.id, item.kind, item.answers]),
      [[ONE_BOX.id, "answerBox", 1]],
    );
  });

  test("a group's own copy: the paste counts the group's people alone, and keeps a member's words", async () => {
    await save(3, { boxes: BOX_WORDS });
    // Amara is in Group A, which reads the run's week: hers is not the copy's to count.
    await save(3, { boxes: { "wb-what": "Lamps for the north pier" } }, "amara");
    const markdown = markdownWith(3, intoOneBox);
    const at = { groupId: B, weekId: "w03" };
    const read = await w.call("zach", R.groupPaste.POST, at, { course: true, body: { markdown } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.answers, 3, "Chloe's three boxes");
    const before = w.everything();
    const refused = await w.call("zach", R.groupPaste.PUT, at, { course: true, body: { markdown } });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "This paste takes out items with 3 answers. Confirm to save it anyway.");
    assert.equal(w.everything(), before, "nothing written without the yes");
    const saved = await w.call("zach", R.groupPaste.PUT, at, { course: true, body: { markdown, confirmAnswers: 3 } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(answerOf(3, copyPath(3)).boxes.length, 0, "Group B's copy is one box");
    assert.equal(answerOf(3).boxes.length, 3, "the run's week keeps its boxes");
    // Chloe writes in her group's copy: her boxes are kept. Amara's row is untouched.
    const amara = structuredClone(w.world.db.read(w.rowPath("amara", 3)));
    await save(3, { text: "K" });
    assertKept(3, [...Object.values(BOX_WORDS), "K"], "a keystroke in the group's copy");
    assert.deepEqual(w.world.db.read(w.rowPath("amara", 3)), amara);
  });
});
