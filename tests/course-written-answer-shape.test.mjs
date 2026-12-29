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
 *  2. The paste and the restore ask first: each person who wrote, a draft or
 *     a sent answer, somewhere the answer as saved no longer asks, is counted
 *     once, in the question each already asks; a press without the yes
 *     writes nothing; a group's own copy counts its own people. The save's
 *     record counts what it always counted, so a notice about it says what
 *     it said.
 *  3. The person sees their words: their week page draws what they wrote in
 *     the shape before above the box, before their next save and after it;
 *     somebody who never wrote sees nothing. Their readers read what they
 *     read before (as last sent, before the session; a draft, never), and a
 *     piece of feedback still finds the version it was about.
 *  4. Wherever the words sit: labelled boxes brought back under new ids (one
 *     box, then the original Markdown pasted back), or a labelled box dropped,
 *     each emptied as the person's first act and each with an earlier version
 *     already on the row. The stored words are asserted at every step. Back
 *     in a shape written in before, its kept words show box by box for each
 *     box empty when the page opened, and stay in view while the person writes.
 *  5. The rule itself: a version is owed only where words sit where the
 *     block no longer asks, and at the cap it is the last to give way.
 *  6. The older exercises: switched between a text and a link answer, the
 *     person's next save leaves the other kind on the row. Their own read
 *     sends both as stored, so after a switch there and back their earlier
 *     answer is in the box they type in (the real card, drawn at every
 *     step); staff read only the kind the row's type names.
 *  7. The store these suites run on writes a merged empty map as the field,
 *     as Firestore does.
 *
 * The same on a run a term's intake names is held by
 * `tests/course-written-answer-shape-intake.test.mjs`.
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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { B, BOXES, NOW, ONE_BOX, RUN, makeWrittenAnswersWorld } from "./lib/writtenAnswersWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWrittenAnswersWorld("__writtenAnswerShape");
const { weekToMarkdown } = await w.loadTs("lib/courses/weekBlocks/markdownWrite.ts");
const { RESTORE_WORDS } = await w.loadTs("lib/courses/weekEdit/words.ts");
/** The older exercise's card itself (the week page's world draws a stand-in for it). */
const ExerciseSubmit = (await w.loadTs("features/courses/ExerciseSubmit.tsx")).default;
const { wordsBeforeTheChange } = await w.loadTs("features/courses/weekBlocks/WrittenAnswerCard.tsx");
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
      [{ id: ONE_BOX.id, kind: "answerBox", label: "Who should keep the lamps lit, and why? (in a box it no longer has)", answers: 2 }],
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

  test("labelled boxes to one box: each person who wrote in a box it no longer has is counted once, however many boxes", async () => {
    await save(3, { boxes: BOX_WORDS });
    await save(3, { boxes: { "wb-who": "My neighbour on the quay" } }, "farah");
    const markdown = markdownWith(3, intoOneBox);
    const read = await w.call("zach", R.paste.POST, params(3), { course: true, body: { markdown } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.deepEqual(read.body.removed.map((item) => [item.id, item.kind, item.label, item.answers]), [
      ...BOXES.boxes.map((box) => [box.id, "answerBox", box.label, 0]),
      [BOXES.id, "answerBox", "Your plan for the lighthouse, in three parts. (in a box it no longer has)", 2],
    ]);
    assert.equal(read.body.answers, 2, "Chloe and Farah, once each");
    const before = w.everything();
    const refused = await w.call("zach", R.paste.PUT, params(3), { course: true, body: { markdown } });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "This paste takes out an item with 2 answers. Confirm to save it anyway.");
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
    assert.equal(compared.body.restore.answers, 1, "Chloe, once, for the two boxes she wrote in");
    const before = w.everything();
    const refused = await w.call("zach", R.restore.POST, at, { course: true, body: { base: compared.body.restore.base } });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, RESTORE_WORDS.takesOut(1, 1));
    assert.equal(refused.body.answers, 1);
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
    assert.equal(read.body.answers, 1, "Chloe, once for her three boxes");
    const before = w.everything();
    const refused = await w.call("zach", R.groupPaste.PUT, at, { course: true, body: { markdown } });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, "This paste takes out an item with 1 answer. Confirm to save it anyway.");
    assert.equal(w.everything(), before, "nothing written without the yes");
    const saved = await w.call("zach", R.groupPaste.PUT, at, { course: true, body: { markdown, confirmAnswers: 1 } });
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

// ---------------------------------------------------------------------------
// 3. The person sees their words; staff read what they read before
// ---------------------------------------------------------------------------

/** The line over the words a person wrote in the shape before, on their own week page. */
const BEFORE_THE_CHANGE = "What you wrote before this answer’s boxes changed";

/** In `text`, the line over the old words comes first, then each of `words`, then the answer's own box. */
function shownAbove(text, words, why) {
  const label = text.indexOf(BEFORE_THE_CHANGE);
  const box = text.indexOf("Your answer", label);
  assert.ok(label >= 0, `${why}: the line over the old words is missing\n${text}`);
  assert.ok(box > label, `${why}: the old words are not above the box\n${text}`);
  for (const each of [words].flat()) {
    const at = text.indexOf(each, label);
    assert.ok(at > label && at < box, `${why}: "${each}" is not shown above the box\n${text.slice(label, box + 20)}`);
  }
}

describe("3. the person sees the words they wrote before the boxes changed, and their readers read what they read", () => {
  test("one box to labelled boxes: the words above the new boxes, before the next save and after it, with when they were saved", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: ONE_BOX_WORDS });
    await paste(2, markdownWith(2, intoBoxes));
    const before = await w.weekPage("chloe", 2);
    shownAbove(before.text, ["Saved Sun 8 Nov, 12pm.", ONE_BOX_WORDS], "before the next save");
    assert.ok(before.text.includes("Who keeps them") && before.text.includes("Why them"), "the new boxes are drawn");
    const [first] = answerOf(2).boxes;
    await save(2, { boxes: { [first.id]: "K" } });
    const after = await w.weekPage("chloe", 2);
    shownAbove(after.text, ONE_BOX_WORDS, "after the next save");
    // The row keeps them as an earlier version kept for the change of shape, and nothing else.
    const row = w.world.db.read(w.rowPath("chloe", 2));
    assert.deepEqual(row.earlierVersions.map((version) => [version.text, version.reasons]), [[ONE_BOX_WORDS, ["shape"]]]);
    assert.equal("text" in row, false, "the old field goes once its words are kept");
    // Kofi never wrote in it: nothing is kept for him and nothing is shown.
    assert.equal(w.world.db.read(w.rowPath("kofi", 2)), undefined);
    assert.ok(!(await w.weekPage("kofi", 2)).text.includes(BEFORE_THE_CHANGE));
  });

  test("labelled boxes to one box: every box's words above the one box", async () => {
    await save(3, { boxes: BOX_WORDS });
    await paste(3, markdownWith(3, intoOneBox));
    shownAbove((await w.weekPage("chloe", 3)).text, Object.values(BOX_WORDS), "before the next save");
    await save(3, { text: "K" });
    shownAbove((await w.weekPage("chloe", 3)).text, Object.values(BOX_WORDS), "after the next save");
  });

  test("an answer that keeps its shape shows nothing new", async () => {
    await save(3, { boxes: BOX_WORDS });
    await paste(3, markdownWith(3, (answer) => answer));
    await save(3, { boxes: { ...BOX_WORDS, "wb-next": "Write today" } });
    assert.ok(!(await w.weekPage("chloe", 3)).text.includes(BEFORE_THE_CHANGE));
    assert.equal(w.world.db.read(w.rowPath("chloe", 3)).earlierVersions, undefined, "nothing kept for a change within the same shape");
  });

  test("switched there and back: the newest words in the other shape are shown, and every word ever saved is kept", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: ONE_BOX_WORDS });
    await paste(2, markdownWith(2, intoBoxes));
    const boxes = Object.fromEntries(answerOf(2).boxes.map((box, i) => [box.id, `Box ${i + 1}: a keeper by the shore`]));
    await save(2, { boxes });
    await restore(2, await saveOf(2, "found"));
    assert.equal(answerOf(2).boxes.length, 0, "back to one box");
    shownAbove((await w.weekPage("chloe", 2)).text, Object.values(boxes), "back to one box, before the next save");
    await save(2, { text: "Back in one box" });
    shownAbove((await w.weekPage("chloe", 2)).text, Object.values(boxes), "back to one box, after the next save");
    assertKept(2, [ONE_BOX_WORDS, ...Object.values(boxes), "Back in one box"], "there and back");
  });

  test("a sent answer with feedback: kept once for every line it crosses, shown to its writer, read as last sent by its readers, and the feedback's version found", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: SENDABLE });
    assert.equal((await w.sendAnswer("chloe", 2)).status, 200);
    assert.equal((await w.give("rahul", "chloe", 2, "Say which keeper.")).status, 200, "Rahul gives feedback on what Chloe sent");
    // An hour later the week is pasted, and Chloe writes in a new box.
    w.at("2026-11-08T13:00:00Z");
    await paste(2, markdownWith(2, intoBoxes));
    const [first] = answerOf(2).boxes;
    await save(2, { boxes: { [first.id]: "K" } });
    const row = w.world.db.read(w.rowPath("chloe", 2));
    assert.deepEqual(row.earlierVersions.map((version) => [version.text, [...version.reasons].sort()]), [[SENDABLE, ["reviewed", "sent", "shape"]]]);
    // Chloe: the words above the boxes, and the feedback beside the version it was about.
    const page = await w.weekPage("chloe", 2);
    shownAbove(page.text, SENDABLE, "a sent answer");
    const about = page.text.indexOf("The version this feedback was about");
    assert.ok(about >= 0 && page.text.indexOf(SENDABLE, about) > about, "the feedback names the version it was about");
    // Rahul, before the session: the answer as last sent (the version kept), not the change since.
    const reading = await w.readingPage("rahul", "chloe", { week: "2" });
    assert.ok(reading.text.includes(SENDABLE), "Rahul reads the words as last sent");
  });

  test("a draft never sent, switched before its session, is read by nobody but its writer", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: ONE_BOX_WORDS });
    await paste(2, markdownWith(2, intoBoxes));
    const [first] = answerOf(2).boxes;
    await save(2, { boxes: { [first.id]: "K" } });
    const reading = await w.readingPage("rahul", "chloe", { week: "2" });
    assert.equal(reading.to, null, "Rahul's reading view is drawn");
    assert.ok(reading.text.includes("Written answer Answer started"), "it shows Chloe's answer as started");
    assert.ok(!reading.html.includes("shore should keep"), "Rahul reads no word of a draft before the session");
  });
});

// ---------------------------------------------------------------------------
// 4. Wherever the words sit: boxes the block no longer has
// ---------------------------------------------------------------------------

/** Wed 18 Nov, noon: after Group B's week 3 session (Tue 17 Nov, 6pm), so the first change after it keeps the version at the session. */
const AFTER_WEEK_THREE = "2026-11-18T12:00:00Z";

/** Chloe's row for week 3, its boxes as stored (none when it holds none). */
const rowBoxes = () => w.world.db.read(w.rowPath("chloe", 3))?.boxes ?? null;

/** Week 3's Markdown with the box `id` dropped from its written answer, the rest as stored. */
const dropping = (id) => markdownWith(3, (answer) => ({ ...answer, boxes: answer.boxes.filter((box) => box.id !== id) }));

/** Week 3's own Markdown as it is stored now, box ids and all: what an admin would paste back. */
const asStored = () => markdownWith(3, (answer) => answer);

/** Every box week 3's answer asks for now, emptied: what the page sends when the person empties all they can see. */
const emptiedBoxes = () => Object.fromEntries(answerOf(3).boxes.map((box) => [box.id, ""]));

describe("4. wherever the words sit: boxes the block no longer has are asked about, kept and shown", () => {
  test("labelled boxes, one box, and labelled boxes again from the original Markdown: asked at each paste, every word kept, shown, and kept when the new boxes are emptied", async () => {
    await save(3, { boxes: BOX_WORDS });
    const original = asStored();
    const first = await paste(3, markdownWith(3, intoOneBox));
    assert.equal(first.read.answers, 1, "the first paste asks: Chloe, once");
    assert.deepEqual(rowBoxes(), BOX_WORDS, "after the first paste the words are where they were");
    const second = await paste(3, original);
    assert.equal(second.read.answers, 1, "the second paste asks too: her words sit in boxes it no longer has");
    assert.deepEqual(
      second.read.removed.filter((item) => item.answers > 0).map((item) => [item.id, item.label, item.answers]),
      [[BOXES.id, "Your plan for the lighthouse, in three parts. (in a box it no longer has)", 1]],
    );
    const fresh = answerOf(3).boxes.map((box) => box.id);
    assert.equal(fresh.length, 3);
    assert.ok(fresh.every((id) => !(id in BOX_WORDS)), "the boxes came back under new ids");
    assert.deepEqual(rowBoxes(), BOX_WORDS, "after the second paste the words are still where they were");
    shownAbove((await w.weekPage("chloe", 3)).text, Object.values(BOX_WORDS), "before the next save");
    // Her first act: she empties every box she can see.
    await save(3, { boxes: emptiedBoxes() });
    const row = assertKept(3, Object.values(BOX_WORDS), "the new boxes emptied as the first act");
    assert.equal(row.words, 0);
    assert.deepEqual(row.boxes ?? {}, {}, "the old boxes are taken off once kept");
    assert.deepEqual(row.earlierVersions.map((version) => [version.boxes, version.reasons]), [[BOX_WORDS, ["shape"]]]);
    shownAbove((await w.weekPage("chloe", 3)).text, Object.values(BOX_WORDS), "after emptying");
  });

  test("the same round trip typed in and then emptied: the old boxes are kept at the keystroke, and stay kept when the new box is emptied", async () => {
    await save(3, { boxes: BOX_WORDS });
    const original = asStored();
    await paste(3, markdownWith(3, intoOneBox));
    await paste(3, original);
    const [first] = answerOf(3).boxes;
    await save(3, { boxes: { [first.id]: "Z" } });
    assert.deepEqual(rowBoxes(), { [first.id]: "Z" }, "the old boxes are taken off once kept, the new one written");
    assertKept(3, [...Object.values(BOX_WORDS), "Z"], "the keystroke");
    shownAbove((await w.weekPage("chloe", 3)).text, Object.values(BOX_WORDS), "after the keystroke");
    await save(3, { boxes: emptiedBoxes() });
    assertKept(3, Object.values(BOX_WORDS), "the new box emptied");
    shownAbove((await w.weekPage("chloe", 3)).text, Object.values(BOX_WORDS), "after emptying");
  });

  test("a box dropped from labelled boxes: emptying every box they can see as their first act keeps the row, the dropped box's words, and shows them", async () => {
    await save(3, { boxes: BOX_WORDS });
    const { read } = await paste(3, dropping("wb-next"));
    assert.equal(read.answers, 1, "Chloe, once: her words sit in a box it no longer has");
    assert.deepEqual(rowBoxes(), BOX_WORDS, "after the paste the words are where they were");
    shownAbove((await w.weekPage("chloe", 3)).text, BOX_WORDS["wb-next"], "before the next save");
    await save(3, { boxes: emptiedBoxes() });
    const row = assertKept(3, Object.values(BOX_WORDS), "the boxes she can see emptied as the first act");
    assert.deepEqual(row.boxes ?? {}, {});
    shownAbove((await w.weekPage("chloe", 3)).text, BOX_WORDS["wb-next"], "after emptying");
  });

  test("a box dropped, with an earlier version already on the row: the words saved since are kept when the boxes they can see are emptied", async () => {
    await save(3, { boxes: BOX_WORDS });
    // After the session, a change keeps the version at the session; the box later dropped holds words only the row has.
    w.at(AFTER_WEEK_THREE);
    await save(3, { boxes: { ...BOX_WORDS, "wb-next": "Write to the harbour office today" } });
    assert.equal(w.world.db.read(w.rowPath("chloe", 3)).earlierVersions.length, 1, "the version at the session");
    await paste(3, dropping("wb-next"));
    await save(3, { boxes: emptiedBoxes() });
    const row = assertKept(3, ["Write to the harbour office today", ...Object.values(BOX_WORDS)], "the boxes she can see emptied");
    assert.deepEqual(row.earlierVersions.map((version) => version.reasons), [["session"], ["shape"]]);
  });

  test("labelled boxes, one box and labelled boxes again, with an earlier version already on the row: the words saved since are kept when the new boxes are emptied", async () => {
    await save(3, { boxes: BOX_WORDS });
    w.at(AFTER_WEEK_THREE);
    await save(3, { boxes: { ...BOX_WORDS, "wb-what": "Mending the old lens twice" } });
    const original = asStored();
    await paste(3, markdownWith(3, intoOneBox));
    await paste(3, original);
    await save(3, { boxes: emptiedBoxes() });
    assertKept(3, ["Mending the old lens twice", ...Object.values(BOX_WORDS)], "the new boxes emptied");
  });

  test("labelled boxes to one box, emptied as the first act: the row stays, every box's words are kept and shown", async () => {
    await save(3, { boxes: BOX_WORDS });
    await paste(3, markdownWith(3, intoOneBox));
    await save(3, { text: "" });
    const row = assertKept(3, Object.values(BOX_WORDS), "the one box emptied as the first act");
    assert.equal("boxes" in row, false, "the labelled boxes go once kept");
    assert.equal(row.text, "");
    shownAbove((await w.weekPage("chloe", 3)).text, Object.values(BOX_WORDS), "after emptying");
  });

  test("back in the first shape with its box empty, the words kept from it are drawn above as well", async () => {
    w.at(BEFORE_WEEK_TWO);
    await save(2, { text: ONE_BOX_WORDS });
    await paste(2, markdownWith(2, intoBoxes));
    const boxes = Object.fromEntries(answerOf(2).boxes.map((box, i) => [box.id, `Box ${i + 1}: a keeper by the shore`]));
    await save(2, { boxes });
    await restore(2, await saveOf(2, "found"));
    // The one box is empty: the boxes still on the row, and the one box's words kept from before, both above it.
    shownAbove((await w.weekPage("chloe", 2)).text, [...Object.values(boxes), ONE_BOX_WORDS], "back in one box");
    await save(2, { text: "Back in one box" });
    const page = await w.weekPage("chloe", 2);
    shownAbove(page.text, Object.values(boxes), "with words in the box again");
    const above = page.text.slice(page.text.indexOf(BEFORE_THE_CHANGE), page.text.indexOf("Your answer"));
    assert.ok(!above.includes(ONE_BOX_WORDS), "the one box's earlier words are drawn only while it is empty");
  });

  test("back in labelled boxes, the kept words are drawn box by box: kept in view while the person writes, and after a reload for every box still empty", async () => {
    const ONE = "One box: the harbour master mends the lens";
    await save(3, { boxes: BOX_WORDS });
    await paste(3, markdownWith(3, intoOneBox));
    await save(3, { text: ONE });
    await restore(3, await saveOf(3, "found"));
    shownAbove((await w.weekPage("chloe", 3)).text, [...Object.values(BOX_WORDS), ONE], "back in labelled boxes");
    const ownRow = async () => (await w.ownRowsOf("chloe", 3)).body.responses.find((row) => row.exerciseId === BOXES.id);
    const opened = await ownRow();

    await save(3, { boxes: { "wb-what": "Polish the new lens" } });
    assertKept(3, [...Object.values(BOX_WORDS), ONE], "every word is stored after the keystroke");
    const now = await ownRow();
    const back = (from) => Object.assign({}, ...wordsBeforeTheChange(answerOf(3), now, from).filter((each) => each.labelled).map((each) => each.boxes));
    assert.deepEqual(back(opened), BOX_WORDS, "while they write, every box's kept words stay in view, the one they type in included");
    assert.deepEqual(back(now), { "wb-who": BOX_WORDS["wb-who"], "wb-next": BOX_WORDS["wb-next"] }, "after a reload, every box still empty draws its kept words");

    const page = await w.weekPage("chloe", 3);
    shownAbove(page.text, [BOX_WORDS["wb-who"], BOX_WORDS["wb-next"], ONE], "after a keystroke in one box and a reload");
    const above = page.text.slice(page.text.indexOf(BEFORE_THE_CHANGE), page.text.indexOf("Your answer"));
    assert.ok(!above.includes(BOX_WORDS["wb-what"]), "a box written in again no longer draws its kept words after a reload");
  });
});

// ---------------------------------------------------------------------------
// 5. The rule itself: when a version is owed for a shape, and the cap
// ---------------------------------------------------------------------------

describe("5. a version is owed only where words sit where the block no longer asks, and is the last to give way at the cap", () => {
  test("owed to a written answer whose words sit where its block no longer asks; never to a reflection or a fill-in box, nor with nothing written", async () => {
    const { versionOwed } = await w.loadTs("lib/courses/weekWork/versions.ts");
    const savedAt = new Date("2026-11-08T12:00:00Z");
    const piece = (over) => ({ text: "", boxes: null, words: 0, savedAt, firstSentAt: null, sentAt: null, earlierVersions: [], ...over });
    const owed = (prior, asked) => versionOwed({ prior, dueAt: null, reviewedSavedAt: null, now: new Date("2026-11-08T13:00:00Z"), asked });
    const inOneBox = piece({ text: "Words in one box.", words: 4 });
    const inBoxes = piece({ boxes: { "wb-a": "Words in a box." }, words: 4 });
    assert.deepEqual(owed(inOneBox, ["wb-a"]), ["shape"], "one box, where labelled boxes are asked");
    assert.deepEqual(owed(inBoxes, []), ["shape"], "labelled boxes, where one box is asked");
    assert.deepEqual(owed(inBoxes, ["wb-b"]), ["shape"], "a box the block no longer has");
    assert.deepEqual(owed(inOneBox, []), [], "where it asks, nothing is owed");
    assert.deepEqual(owed(inBoxes, ["wb-a", "wb-b"]), []);
    assert.deepEqual(owed(inOneBox, undefined), [], "a reflection or a fill-in box never says where it asks");
    assert.deepEqual(owed(piece({ boxes: { "wb-a": "  " } }), ["wb-b"]), [], "nothing written is nothing to keep");
    assert.deepEqual(owed(null, ["wb-a"]), []);
  });

  test("at the cap, a version kept for a shape stays and the oldest other version gives way", async () => {
    const { withEarlierVersion, MAX_EARLIER_VERSIONS } = await w.loadTs("lib/courses/weekWork/versions.ts");
    const at = (n) => new Date(Date.UTC(2026, 10, 1, 9, n));
    const version = (n, reasons) => ({ text: `Version ${n}`, boxes: null, words: 2, savedAt: at(n), replacedAt: at(n), sentAt: null, reasons });
    const full = (oldest) => [version(0, oldest), ...Array.from({ length: MAX_EARLIER_VERSIONS - 1 }, (_, i) => version(i + 1, ["sent"]))];
    const kept = withEarlierVersion(full(["shape"]), version(MAX_EARLIER_VERSIONS, ["sent"]));
    assert.equal(kept.length, MAX_EARLIER_VERSIONS);
    assert.equal(kept[0].text, "Version 0", "the version kept for a shape stays");
    assert.ok(!kept.some((each) => each.text === "Version 1"), "the oldest other version gives way");
    // An ordinary oldest version gives way itself, as it always has.
    const plain = withEarlierVersion(full(["sent"]), version(MAX_EARLIER_VERSIONS, ["sent"]));
    assert.equal(plain[0].text, "Version 1");
  });
});

// ---------------------------------------------------------------------------
// 6. The older exercises: switched between a text and a link answer
// ---------------------------------------------------------------------------

/** Chloe's answer to week 1's older exercise, `x1` (seeded as text, sent and not yet given a verdict). */
const X1 = `courseExerciseResponses/${RUN.agi}__chloe__w01__x1`;

/** An author switches week 1's exercise `x1` to `type`, as the older week editor does. */
function switchExercise(type) {
  const week = w.world.db.read(weekPath(1));
  w.world.db.seed(weekPath(1), { ...week, exercises: week.exercises.map((exercise) => (exercise.id === "x1" ? { ...exercise, responseType: type } : exercise)) });
}

/** Chloe saves `x1` as she types, as the week page sends it. */
async function saveExercise(body) {
  const answer = await w.call("chloe", w.routes.submit.POST, { runId: RUN.agi, exerciseId: "x1" }, { course: true, body: { weekId: "w01", ...body } });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return answer.body.response;
}

/** What staff read of `x1`: Chloe's group's queue, then the review's answer (a verdict, which freezes the row, so last). */
async function staffReadsOfX1() {
  const queue = await w.call("rahul", w.routes.queue.GET, { groupId: B }, { course: true, query: "?week=1" });
  assert.equal(queue.status, 200, JSON.stringify(queue.body));
  const queued = queue.body.rows.flatMap((person) => person.responses).find((row) => row.id === X1.split("/")[1]);
  const verdict = await w.call("rahul", w.routes.verdict.POST, { responseId: X1.split("/")[1] }, { course: true, body: { reviewStatus: "seen" } });
  assert.equal(verdict.status, 200, JSON.stringify(verdict.body));
  return [queued, verdict.body.response].map((row) => ({ text: row.text, linkUrl: row.linkUrl }));
}

/** The answer fields of `x1` as stored on Chloe's row, and its type. */
function storedX1() {
  const row = w.world.db.read(X1);
  return { responseType: row.responseType, text: row.text ?? null, linkUrl: row.linkUrl ?? null };
}

/**
 * Chloe's card for `x1` as Chloe's week page draws it: the real card, handed the
 * exercise as the stored week names it now and Chloe's own read's row. Answers
 * what that read sent, and what the box Chloe types in is seeded with.
 */
async function cardOfX1() {
  const week = w.lib.courses.normalizeCourseWeek("w01", w.world.db.read(weekPath(1)));
  const exercise = week.exercises.find((each) => each.id === "x1");
  const read = await w.ownRowsOf("chloe", 1);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const own = read.body.responses.find((row) => row.exerciseId === "x1") ?? null;
  const html = renderToStaticMarkup(createElement(ExerciseSubmit, { runId: RUN.agi, weekId: "w01", weekNumber: 1, exercise, response: own, onSaved() {} }));
  const box =
    exercise.responseType === "link" ? html.match(/<input[^>]*type="url"[^>]*value="([^"]*)"/) : html.match(/<textarea[^>]*>([^<]*)<\/textarea>/);
  assert.ok(box, `the card draws no ${exercise.responseType} box:\n${html}`);
  return { asks: exercise.responseType, seeded: box[1], own: { text: own?.text ?? null, linkUrl: own?.linkUrl ?? null } };
}

const NOTES = "https://example.com/lamp-notes";
const FIRST_NOTES = "https://example.com/first-notes";

/** Chloe's row for `x1` as a link answer, the text gone: as the base left a row once it was switched and saved. */
function seedAsLink(linkUrl) {
  const asLink = { ...w.world.db.read(X1), responseType: "link", linkUrl };
  delete asLink.text;
  w.world.db.seed(X1, asLink);
}

describe("6. an older exercise switched between a text and a link answer keeps the other kind: its writer finds it again, staff read only the kind asked", () => {
  test("an older exercise switched from a text to a link answer: the next save keeps the text on the row, its writer's own read sends both as stored, and staff read only the link", async () => {
    assert.equal(w.world.db.read(X1).text, "chloe wrote this.");
    switchExercise("link");
    const echo = await saveExercise({ linkUrl: NOTES });
    assert.deepEqual([echo.text, echo.linkUrl], [null, NOTES]);
    assert.deepEqual(storedX1(), { responseType: "link", text: "chloe wrote this.", linkUrl: NOTES }, "Chloe's written answer stays on the row");
    assert.deepEqual(await cardOfX1(), { asks: "link", seeded: NOTES, own: { text: "chloe wrote this.", linkUrl: NOTES } });
    for (const read of await staffReadsOfX1()) assert.deepEqual(read, { text: null, linkUrl: NOTES });
  });

  test("an older exercise switched from a link to a text answer: the next save keeps the link on the row, its writer's own read sends both as stored, and staff read only the text", async () => {
    switchExercise("link");
    seedAsLink(FIRST_NOTES);
    switchExercise("text");
    const echo = await saveExercise({ text: "Lamps need keepers who stay." });
    assert.deepEqual([echo.text, echo.linkUrl], ["Lamps need keepers who stay.", null]);
    assert.deepEqual(storedX1(), { responseType: "text", text: "Lamps need keepers who stay.", linkUrl: FIRST_NOTES }, "Chloe's link stays on the row");
    assert.deepEqual(await cardOfX1(), { asks: "text", seeded: "Lamps need keepers who stay.", own: { text: "Lamps need keepers who stay.", linkUrl: FIRST_NOTES } });
    for (const read of await staffReadsOfX1()) assert.deepEqual(read, { text: "Lamps need keepers who stay.", linkUrl: null });
  });

  test("text, a link saved, and text again: the text is in the box they type in, and their first keystroke edits it rather than replacing it", async () => {
    const before = { responseType: "text", text: "chloe wrote this.", linkUrl: null };
    assert.deepEqual(storedX1(), before);
    assert.deepEqual((await cardOfX1()).seeded, "chloe wrote this.");

    switchExercise("link");
    assert.deepEqual(storedX1(), before, "a switch writes nothing to Chloe's row");
    assert.deepEqual(await cardOfX1(), { asks: "link", seeded: "", own: { text: "chloe wrote this.", linkUrl: null } });

    await saveExercise({ linkUrl: NOTES });
    assert.deepEqual(storedX1(), { responseType: "link", text: "chloe wrote this.", linkUrl: NOTES });
    assert.deepEqual(await cardOfX1(), { asks: "link", seeded: NOTES, own: { text: "chloe wrote this.", linkUrl: NOTES } });

    switchExercise("text");
    assert.deepEqual(storedX1(), { responseType: "link", text: "chloe wrote this.", linkUrl: NOTES }, "a switch back writes nothing to Chloe's row");
    const back = await cardOfX1();
    assert.deepEqual(back, { asks: "text", seeded: "chloe wrote this.", own: { text: "chloe wrote this.", linkUrl: NOTES } }, "Chloe's text is in the box Chloe types in");

    const typed = `${back.seeded} Lamps need keepers.`;
    await saveExercise({ text: typed });
    assert.deepEqual(storedX1(), { responseType: "text", text: "chloe wrote this. Lamps need keepers.", linkUrl: NOTES }, "Chloe's words are edited, not lost, and the link stays");
    assert.deepEqual((await cardOfX1()).seeded, "chloe wrote this. Lamps need keepers.");
    for (const read of await staffReadsOfX1()) assert.deepEqual(read, { text: "chloe wrote this. Lamps need keepers.", linkUrl: null });
  });

  test("a link, text saved, and a link again: the link is in the box they type in, and their first keystroke edits it rather than replacing it", async () => {
    switchExercise("link");
    seedAsLink(FIRST_NOTES);
    const before = { responseType: "link", text: null, linkUrl: FIRST_NOTES };
    assert.deepEqual(storedX1(), before);
    assert.deepEqual((await cardOfX1()).seeded, FIRST_NOTES);

    switchExercise("text");
    assert.deepEqual(storedX1(), before, "a switch writes nothing to Chloe's row");
    assert.deepEqual(await cardOfX1(), { asks: "text", seeded: "", own: { text: null, linkUrl: FIRST_NOTES } });

    await saveExercise({ text: "Lamps need keepers who stay." });
    assert.deepEqual(storedX1(), { responseType: "text", text: "Lamps need keepers who stay.", linkUrl: FIRST_NOTES });
    assert.deepEqual(await cardOfX1(), { asks: "text", seeded: "Lamps need keepers who stay.", own: { text: "Lamps need keepers who stay.", linkUrl: FIRST_NOTES } });

    switchExercise("link");
    assert.deepEqual(storedX1(), { responseType: "text", text: "Lamps need keepers who stay.", linkUrl: FIRST_NOTES }, "a switch back writes nothing to Chloe's row");
    const back = await cardOfX1();
    assert.deepEqual(back, { asks: "link", seeded: FIRST_NOTES, own: { text: "Lamps need keepers who stay.", linkUrl: FIRST_NOTES } }, "Chloe's link is in the box Chloe types in");

    const typed = `${back.seeded}-2`;
    await saveExercise({ linkUrl: typed });
    assert.deepEqual(storedX1(), { responseType: "link", text: "Lamps need keepers who stay.", linkUrl: `${FIRST_NOTES}-2` }, "Chloe's link is edited, not lost, and the text stays");
    assert.deepEqual((await cardOfX1()).seeded, `${FIRST_NOTES}-2`);
    for (const read of await staffReadsOfX1()) assert.deepEqual(read, { text: null, linkUrl: `${FIRST_NOTES}-2` });
  });
});

// ---------------------------------------------------------------------------
// 7. The store these suites run on
// ---------------------------------------------------------------------------

describe("7. the store these suites run on writes a merged empty map as Firestore does", () => {
  test("a merged empty map replaces the field; a merged map with keys goes into it key by key", async () => {
    w.world.db.seed("probe/one", { boxes: { a: "One", b: "Two" }, kept: "Untouched" });
    await w.world.db.collection("probe").doc("one").set({ boxes: { c: "Three" } }, { merge: true });
    assert.deepEqual(w.world.db.read("probe/one"), { boxes: { a: "One", b: "Two", c: "Three" }, kept: "Untouched" });
    await w.world.db.collection("probe").doc("one").set({ boxes: {} }, { merge: true });
    assert.deepEqual(w.world.db.read("probe/one"), { boxes: {}, kept: "Untouched" }, "an empty map overwrites every key under it");
  });
});
