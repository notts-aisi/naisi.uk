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
 *  3. The person sees their words: their week page draws what they wrote in
 *     the shape before above the box, before their next save and after it;
 *     somebody who never wrote sees nothing. Their readers read what they
 *     read before (as last sent, before the session; a draft, never), and a
 *     piece of feedback still finds the version it was about.
 *  4. The same on a run a term's intake names: not a change of one term.
 *  5. The rule itself: a version is owed for a shape only where the words
 *     are in the other one, and at the cap it is the last to give way.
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
import { TERM } from "./lib/perCourseTermWorld.mjs";
import { SPRING, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { B, BOXES, NOW, ONE_BOX, RUN, makeWrittenAnswersWorld, writtenSeed } from "./lib/writtenAnswersWorld.mjs";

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
    assert.ok(!reading.html.includes("shore should keep"), "Rahul reads no word of a draft before the session");
  });
});

// ---------------------------------------------------------------------------
// 4. The same on a run a term's intake names
// ---------------------------------------------------------------------------

/** Tue 2 Feb 2027, noon: Spring Tuesdays told on 1 Feb, its week 1 session on Tue 9 Feb at 6pm. */
const BEFORE_SPRING_WEEK_ONE = "2027-02-02T12:00:00Z";

/** The world, with Spring 2027 beside it: the AGI Strategy intake names the Spring run, Mo is told a place in Spring Tuesdays, and week 1 has a written answer of one box. */
function springSeed() {
  const seed = writtenSeed();
  const spring = intakeHubSeed();
  for (const path of [`admissionRounds/${TERM}`, `courseRuns/${SPRING}`, `courseGroups/${TUESDAYS}`, `courseEnrolments/${SPRING}__mo`, "users/mo", "users/fern"]) {
    seed[path] = spring[path];
  }
  seed[`courseRuns/${SPRING}/weeks/w01`] = { ...structuredClone(seed[weekPath(2)]), weekNumber: 1 };
  return seed;
}

describe("4. a run a term's intake names: the same", () => {
  test("the paste asks with the count, Mo's next keystroke keeps the words, and Mo's own rows carry them", async () => {
    w.reset(springSeed());
    w.at(BEFORE_SPRING_WEEK_ONE);
    const at = { runId: SPRING, weekId: "w01" };
    const wrote = await w.call("mo", w.routes.write.PUT, { runId: SPRING, answerId: ONE_BOX.id }, { course: true, body: { weekId: "w01", text: ONE_BOX_WORDS } });
    assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
    const stored = w.world.db.read(`courseRuns/${SPRING}/weeks/w01`);
    const swap = (block) => (block.type === "writtenAnswer" ? intoBoxes(block) : block);
    const blocks = stored.blocks.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.map(swap) } : swap(block)));
    const markdown = weekToMarkdown({ weekNumber: 1, title: stored.title, blocks }, { dayBeforeTime: "12:00" });
    const read = await w.call("zach", R.paste.POST, at, { course: true, body: { markdown } });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.answers, 1, "Mo, who wrote in the one box");
    const before = w.everything();
    assert.equal((await w.call("zach", R.paste.PUT, at, { course: true, body: { markdown } })).status, 409);
    assert.equal(w.everything(), before, "nothing written without the yes");
    assert.equal((await w.call("zach", R.paste.PUT, at, { course: true, body: { markdown, confirmAnswers: 1 } })).status, 200);
    const [first] = answerOf(1, `courseRuns/${SPRING}/weeks/w01`).boxes;
    const typed = await w.call("mo", w.routes.write.PUT, { runId: SPRING, answerId: ONE_BOX.id }, { course: true, body: { weekId: "w01", boxes: { [first.id]: "K" } } });
    assert.equal(typed.status, 200, JSON.stringify(typed.body));
    const row = w.world.db.read(`courseExerciseResponses/${SPRING}__mo__w01__${ONE_BOX.id}`);
    assert.ok(storedWords(row).includes(ONE_BOX_WORDS), JSON.stringify(row));
    // The write's own answer, and Mo's rows as the week page reads them, carry the words kept.
    assert.deepEqual(typed.body.response.written.keptShape, { text: ONE_BOX_WORDS, boxes: null, savedAt: new Date(BEFORE_SPRING_WEEK_ONE).toISOString() });
    w.world.user = w.sessionOf("mo");
    w.world.course = true;
    const own = await w.routes.myExercises.GET(new Request("https://naisi.invalid/api?week=1"), { params: Promise.resolve({ runId: SPRING }) });
    w.world.course = false;
    assert.equal(own.status, 200);
    const mine = own.body.responses.find((each) => each.exerciseId === ONE_BOX.id);
    assert.equal(mine.written.keptShape.text, ONE_BOX_WORDS);
  });
});

// ---------------------------------------------------------------------------
// 5. The rule itself: when a version is owed for a shape, and the cap
// ---------------------------------------------------------------------------

describe("5. a version is owed for a shape only where the words are in the other one, and is the last to give way at the cap", () => {
  test("owed to a written answer whose words are in the other shape; never to a reflection or a fill-in box, nor with nothing written", async () => {
    const { versionOwed } = await w.loadTs("lib/courses/weekWork/versions.ts");
    const savedAt = new Date("2026-11-08T12:00:00Z");
    const piece = (over) => ({ text: "", boxes: null, words: 0, savedAt, firstSentAt: null, sentAt: null, earlierVersions: [], ...over });
    const owed = (prior, asked) => versionOwed({ prior, dueAt: null, reviewedSavedAt: null, now: new Date("2026-11-08T13:00:00Z"), asked });
    const inOneBox = piece({ text: "Words in one box.", words: 4 });
    const inBoxes = piece({ boxes: { "wb-a": "Words in a box." }, words: 4 });
    assert.deepEqual(owed(inOneBox, "boxes"), ["shape"]);
    assert.deepEqual(owed(inBoxes, "oneBox"), ["shape"]);
    assert.deepEqual(owed(inOneBox, "oneBox"), [], "the same shape owes nothing");
    assert.deepEqual(owed(inBoxes, "boxes"), []);
    assert.deepEqual(owed(inOneBox, undefined), [], "a reflection or a fill-in box never says what it asks for");
    assert.deepEqual(owed(piece({ boxes: {} }), "oneBox"), [], "nothing written is nothing to keep");
    assert.deepEqual(owed(null, "boxes"), []);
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
