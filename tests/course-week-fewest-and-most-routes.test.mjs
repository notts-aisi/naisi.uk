/**
 * A written answer's and a task's short answer's FEWEST AND MOST WORDS, as
 * the people taking part meet them: the written answer's save, Send and the
 * week's old Submit, a task's save and Finish, the week page's cards (the
 * range said once, the count, Send), a reflection's count, and "See it as".
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Driven through the real routes and the real week page on the week page
 * world (`tests/lib/weekBlocksPageWorld.mjs`): Chloe takes part in Group B,
 * told; Rahul facilitates Group B and writes an answer as a facilitator taking part; Zach
 * is an admin reading the week. Week 3 is `sectionedWeekBlocks` (made-up
 * words): a written answer in its fourth section and a task with a short
 * answer in its third, each set as a test asks.
 *
 * TWO KINDS OF COURSE, ONE RUN. As the world seeds it, the run is named by
 * Autumn's combined form: the rule there always was, unchanged (over the
 * most stops a send, a Submit, a Finish and a change to a sent answer;
 * under the fewest stops nothing). `intakesRun()` hands the same run to an
 * intake of a per-course term instead: under the fewest stops, over the
 * most never does, and typing always saves.
 *
 * The pure half (the rule, the shape, the Markdown, the words) is
 * `tests/course-week-fewest-and-most-words.test.mjs`.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGI, ROUND } from "./lib/handoverWorld.mjs";
import { INTAKE, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks } from "./lib/weekBlocksFixture.mjs";
import { B, NOW, RUN, makeWeekBlocksPageWorld, textOf } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeekBlocksPageWorld("__fewestAndMostRoutes");
const { world, call, loadTs } = w;
const routes = {
  write: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  send: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]", "send"),
  submit: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "submit"),
  task: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  finish: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]", "finish"),
  paste: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks"),
};
const { wordRuleOfRun } = await loadTs(join("lib", "courses", "wordRuleOfRun.ts"));
const { readSeeAsRun } = await loadTs(join("lib", "courses", "seeItAs", "run.ts"));
const { seeAsPayload } = await loadTs(join("lib", "courses", "seeItAs", "payload.ts"));
const memberWrites = await loadTs(join("features", "courses", "memberWrites.tsx"));
const { default: WrittenAnswerCard } = await loadTs(join("features", "courses", "weekBlocks", "WrittenAnswerCard.tsx"));

const ANSWER = "wa-s1";
const TASK = "tk-s3";
const answerPath = (uid) => `courseExerciseResponses/${RUN.agi}__${uid}__w03__${ANSWER}`;
const lamps = (n) => Array.from({ length: n }, () => "lamp").join(" ");

/** Week 3, its answer's range, its section's time and its short-answer task's ends as asked, loaded as a lead loads one. */
function seedWeek({ range = { min: 100, max: 250 }, sectionTime = "About 30 minutes", fewest = 10, most = 30 } = {}) {
  const blocks = sectionedWeekBlocks();
  const answerPart = blocks.find((block) => block.id === "pt-s4");
  answerPart.time = sectionTime;
  answerPart.blocks[0].words = range;
  const task = blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === TASK);
  task.answerWords = most;
  if (fewest !== null) task.answerFewest = fewest;
  // Marked ready (CHANGED ON PURPOSE): on a course of a per-course term (`intakesRun`) a week opens to the people taking
  // part once it is, and this suite writes in week 3 as them; on the combined form it changes nothing.
  world.db.seed(`courseRuns/${RUN.agi}/weeks/w03`, { ...w.pastedWeekDoc(3, "A week in sections", blocks), published: true, ready: true });
}

/** The run becomes an intake's: Autumn's form names it no more, and an intake of a per-course term names it. */
function intakesRun() {
  const form = structuredClone(world.db.read(`admissionRounds/${ROUND}`));
  form.programmes[AGI].runId = null;
  world.db.seed(`admissionRounds/${ROUND}`, form);
  world.db.seed(`admissionRounds/${TERM}`, termDoc({ programmeIds: [INTAKE], programmes: { [INTAKE]: intakeEntry({ runId: RUN.agi }) } }));
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset();
  seedWeek();
});

const save = (who, text) => call(who, routes.write.PUT, { runId: RUN.agi, answerId: ANSWER }, { course: true, body: { weekId: "w03", text } });
const send = (who) => call(who, routes.send.POST, { runId: RUN.agi, answerId: ANSWER }, { course: true, body: { weekId: "w03" } });
const submit = (who) => call(who, routes.submit.POST, { runId: RUN.agi, weekId: "w03" }, { course: true, body: { submit: true } });
const saveTask = (who, text) => call(who, routes.task.PUT, { runId: RUN.agi, taskId: TASK }, { course: true, body: { weekId: "w03", text } });
const finish = (who) => call(who, routes.finish.POST, { runId: RUN.agi, taskId: TASK }, { course: true, body: { weekId: "w03" } });
const stored = (uid) => world.db.read(answerPath(uid));
/** The opening tag of the written answer's Send, as the kit's button draws it (its words in a span); "" with none. */
const sendButtonOf = (html) => /<button[^>]*>(?:(?!<\/button>).)*Send my answer(?:(?!<\/button>).)*<\/button>/s.exec(html)?.[0].match(/^<button[^>]*>/)?.[0] ?? "";
const later = (minutes) => mock.timers.setTime(NOW.getTime() + minutes * 60_000);

/**
 * `run` while every read of the per-course terms fails, as a store that cannot be reached would: the one read
 * the course's word rule asks (`wordRuleOfRun`). Every other read answers as before.
 */
async function withTermsUnread(run) {
  const view = world.courseDb;
  const own = view.collection;
  const failing = (query) =>
    new Proxy(query, {
      get: (target, key) => (key === "get" ? () => Promise.reject(new Error("the terms could not be read")) : Reflect.get(target, key)),
    });
  view.collection = (path) => {
    const collection = own.call(view, path);
    if (path !== "admissionRounds") return collection;
    return new Proxy(collection, {
      get: (target, key) =>
        key === "where"
          ? (field, op, value) => {
              const query = target.where(field, op, value);
              return field === "formVersion" && value === 3 ? failing(query) : query;
            }
          : Reflect.get(target, key),
    });
  };
  try {
    return await run();
  } finally {
    view.collection = own;
  }
}

// ---------------------------------------------------------------------------
// 1. Which rule the run takes
// ---------------------------------------------------------------------------

describe("1. one function says which rule a run takes", () => {
  test("Autumn's combined form's run takes the rule there always was; the same run named by an intake takes the new one", async () => {
    world.course = true;
    try {
      assert.equal(await wordRuleOfRun(world.courseDb, RUN.agi), "combined");
      assert.equal(await wordRuleOfRun(world.courseDb, RUN.other), "combined", "a run no form names");
      intakesRun();
      assert.equal(await wordRuleOfRun(world.courseDb, RUN.agi), "intake");
    } finally {
      world.course = false;
    }
    const overview = await w.overview("chloe");
    assert.equal(overview.status, 200);
    assert.equal(overview.body.wordRule, "intake", "the week page's payload carries it");
  });
});

// ---------------------------------------------------------------------------
// 2. The written answer on an intake's course
// ---------------------------------------------------------------------------

describe("2. the written answer on an intake's course: under the fewest stops a send; over the most never does; typing always saves", () => {
  beforeEach(() => intakesRun());

  for (const who of ["chloe", "rahul"]) {
    test(`${who === "chloe" ? "a participant" : "a facilitator taking part as themselves"}: under the fewest the send is refused, at it and over the most it is sent`, async () => {
      assert.equal((await save(who, lamps(50))).status, 200, "typing under the fewest saves");
      const under = await send(who);
      assert.deepEqual([under.status, under.body.error], [409, "Your written answer is 50 words. Write at least 100 to send it."]);
      assert.equal(stored(who).firstSentAt ?? null, null, "nothing sent");

      later(1);
      assert.equal((await save(who, lamps(100))).status, 200);
      assert.equal((await send(who)).status, 200, "at the fewest it sends");
      const first = stored(who).firstSentAt;
      assert.ok(first, "its first-sent time is set");

      later(2);
      assert.equal((await save(who, lamps(340))).status, 200, "a change over the most to an answer already sent is saved");
      assert.equal(stored(who).words, 340);
      const over = await send(who);
      assert.equal(over.status, 200, "over the most it sends");
      assert.deepEqual(stored(who).firstSentAt, first, "the first-sent time never moves");
      assert.ok(stored(who).sentAt, "sent again");

      later(3);
      assert.equal((await save(who, lamps(60))).status, 200, "a change under the fewest after a send is saved too");
      assert.equal(stored(who).words, 60);
    });
  }

  test("the week's old Submit is refused under the fewest and sends at it and over the most", async () => {
    await save("chloe", lamps(50));
    const under = await submit("chloe");
    assert.deepEqual([under.status, under.body.error], [409, "Your written answer is 50 words. Write at least 100 to send it."]);
    assert.equal(stored("chloe").firstSentAt ?? null, null);
    later(1);
    await save("chloe", lamps(400));
    const over = await submit("chloe");
    assert.equal(over.status, 200, JSON.stringify(over.body));
    assert.deepEqual(over.body.sent.map((each) => each.id), [ANSWER]);
  });

  test("an answer sent before its fewest rose keeps the rule it was sent against; a change to it is a new send, held to the fewest as it is now", async () => {
    await save("chloe", lamps(150));
    assert.equal((await send("chloe")).status, 200, "sent at 150, over a fewest of 100");
    const sent = stored("chloe");
    seedWeek({ range: { min: 200, max: 250 } });

    // Not changed since: the page draws its count alone and offers no Send; Send and Submit refuse nothing about it.
    const page = await w.weekPage("chloe", 3);
    assert.ok(page.text.includes("150 words"), "its count");
    assert.ok(!page.text.includes("of at least"), "never against a fewest it was not sent against");
    assert.ok(!page.text.includes("Write at least"), "no line under a Send");
    assert.equal(sendButtonOf(page.html), "", "nothing to send");
    later(1);
    const again = await send("chloe");
    assert.equal(again.status, 200, JSON.stringify(again.body));
    const submitted = await submit("chloe");
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    assert.deepEqual(submitted.body.sent, [], "Submit sends nothing it already sent");
    assert.deepEqual([stored("chloe").firstSentAt, stored("chloe").sentAt], [sent.firstSentAt, sent.sentAt], "nothing written on the answer");

    // A change is a new send: it saves, it cannot be sent under the fewest, and what was sent stands.
    later(2);
    assert.equal((await save("chloe", lamps(160))).status, 200, "the change saves");
    const changed = await w.weekPage("chloe", 3);
    assert.ok(changed.text.includes("160 of at least 200 words"));
    assert.match(sendButtonOf(changed.html), /disabled/, "Send is off");
    assert.ok(changed.text.includes("Write at least 200 words to send it."));
    const refused = await send("chloe");
    assert.deepEqual([refused.status, refused.body.error], [409, "Your written answer is 160 words. Write at least 200 to send it."]);
    const refusedSubmit = await submit("chloe");
    assert.deepEqual([refusedSubmit.status, refusedSubmit.body.error], [409, "Your written answer is 160 words. Write at least 200 to send it."]);
    assert.deepEqual([stored("chloe").firstSentAt, stored("chloe").sentAt], [sent.firstSentAt, sent.sentAt], "the version sent stands");
  });

  test("Send and the old Submit hold the words where the answer asks now, never a count kept from an older shape", async () => {
    await save("chloe", lamps(50));
    // The row as it stands after staff changed the answer's boxes and before its writer saved again: its stored
    // count is of the shape it was saved in (250 words in a box the answer no longer has); 50 sit where it asks.
    world.db.poke(answerPath("chloe"), { boxes: { "box-gone": lamps(250) }, words: 250 });
    const sent = await send("chloe");
    assert.deepEqual([sent.status, sent.body.error], [409, "Your written answer is 50 words. Write at least 100 to send it."]);
    const submitted = await submit("chloe");
    assert.deepEqual([submitted.status, submitted.body.error], [409, "Your written answer is 50 words. Write at least 100 to send it."]);
    assert.equal(stored("chloe").firstSentAt ?? null, null, "nothing sent");
    // Nothing at all where it asks: nothing to send, whatever the stored count says.
    world.db.poke(answerPath("chloe"), { text: "" });
    assert.equal((await send("chloe")).status, 409);
    assert.equal((await submit("chloe")).body.sent?.length ?? 0, 0);
    assert.equal(stored("chloe").firstSentAt ?? null, null, "still nothing sent");
  });

  test("each end alone, and neither", async () => {
    seedWeek({ range: { min: 100, max: null } });
    await save("chloe", lamps(99));
    assert.equal((await send("chloe")).status, 409, "a fewest alone holds");
    later(1);
    await save("chloe", lamps(900));
    assert.equal((await send("chloe")).status, 200, "and nothing caps it");

    seedWeek({ range: { min: null, max: 250 } });
    later(2);
    await save("farah", lamps(3));
    assert.equal((await send("farah")).status, 200, "a most alone: any answer with words sends");
    later(3);
    await save("farah", lamps(400));
    assert.equal((await send("farah")).status, 200, "over a most alone sends");

    seedWeek({ range: null });
    later(4);
    await save("kofi", lamps(1));
    assert.equal((await send("kofi")).status, 200, "no range: no rule");
  });
});

// ---------------------------------------------------------------------------
// 3. The same answer on a combined form's course: exactly today
// ---------------------------------------------------------------------------

describe("3. the same answer on a combined form's course: exactly the rule there always was, with today's sentences", () => {
  test("under the fewest refuses nothing; over the most refuses a send, a Submit and a change to a sent answer", async () => {
    await save("chloe", lamps(50));
    assert.equal((await send("chloe")).status, 200, "under the fewest it sends");
    later(1);
    const change = await save("chloe", lamps(300));
    assert.deepEqual([change.status, change.body.error], [400, "That’s 300 words, over the limit of 250, so this change isn’t saved. Cut it to 250 or fewer."]);
    assert.equal(stored("chloe").words, 50, "the change is not saved");

    later(2);
    await save("farah", lamps(300));
    const over = await send("farah");
    assert.deepEqual([over.status, over.body.error], [409, "Your written answer is 300 words. The limit is 250."]);
    const submitted = await submit("farah");
    assert.deepEqual([submitted.status, submitted.body.error], [409, "Your written answer is 300 words. The limit is 250."]);
  });

  test("the week's old Submit still holds every answer there, one already sent included, as it always did", async () => {
    await save("chloe", lamps(200));
    assert.equal((await send("chloe")).status, 200);
    seedWeek({ range: { min: 100, max: 150 } });
    later(1);
    const submitted = await submit("chloe");
    assert.deepEqual([submitted.status, submitted.body.error], [409, "Your written answer is 200 words. The limit is 150."]);
  });

  test("a range with a most alone holds over it there too; a fewest alone holds nothing", async () => {
    seedWeek({ range: { min: null, max: 250 } });
    await save("chloe", lamps(300));
    assert.deepEqual((await send("chloe")).body.error, "Your written answer is 300 words. The limit is 250.");
    seedWeek({ range: { min: 100, max: null } });
    later(1);
    await save("farah", lamps(5));
    assert.equal((await send("farah")).status, 200);
  });
});

// ---------------------------------------------------------------------------
// 4. A task's short answer
// ---------------------------------------------------------------------------

describe("4. a task's short answer: its fewest and most, by the course's rule", () => {
  test("on an intake's course: saved under the fewest, Finish refused there, finished over the most", async () => {
    intakesRun();
    for (const who of ["chloe", "rahul"]) {
      assert.equal((await saveTask(who, lamps(5))).status, 200, who);
      const under = await finish(who);
      assert.deepEqual([under.status, under.body.error], [409, "Your short answer is 5 words. Write at least 10 to finish the task."], who);
      later(1);
      assert.equal((await saveTask(who, lamps(40))).status, 200, `${who}: saved over the most`);
      assert.equal((await finish(who)).status, 200, `${who}: finished over the most`);
    }
  });

  test("on a combined form's course, as always: Finish refused over the most, never under the fewest", async () => {
    await saveTask("chloe", lamps(40));
    const over = await finish("chloe");
    assert.deepEqual([over.status, over.body.error], [409, "Your short answer is 40 words. The most is 30."]);
    later(1);
    await saveTask("farah", lamps(2));
    assert.equal((await finish("farah")).status, 200);
  });

  test("a task asking a short answer with no fewest and no most saves and finishes on either course", async () => {
    seedWeek({ fewest: null, most: null });
    await saveTask("chloe", lamps(400));
    assert.equal((await finish("chloe")).status, 200);
    intakesRun();
    later(1);
    await saveTask("farah", lamps(1));
    assert.equal((await finish("farah")).status, 200);
  });
});

// ---------------------------------------------------------------------------
// 5. The week page
// ---------------------------------------------------------------------------

describe("5. the week page: the range said once, the count in words, Send by the rule, and a reflection's count", () => {
  const sendButton = (html) => sendButtonOf(html);

  test("on an intake's course, under the fewest: the range line, the count, Send off with its line", async () => {
    intakesRun();
    seedWeek({ sectionTime: "100 to 250 words, about 30 minutes" });
    await save("chloe", lamps(50));
    const { html, text } = await w.weekPage("chloe", 3);
    assert.ok(text.includes("100 to 250 words"), "the range line");
    assert.ok(text.includes("50 of at least 100 words"), "the count");
    assert.match(sendButton(html), /disabled/, "Send is off");
    assert.ok(text.includes("Write at least 100 words to send it."));
    assert.ok(!text.includes("Cut your written answer"));
    // Said once: the section's time leaves the range out, here and in This week's list.
    assert.ok(!text.includes("100 to 250 words, about 30 minutes"), "the section's time no longer says it");
    assert.equal(text.split("100 to 250 words").length - 1, 1, "the range, once");
  });

  test("on an intake's course, over the most: the count turns amber in words, and Send stays on", async () => {
    intakesRun();
    await save("chloe", lamps(300));
    const { html, text } = await w.weekPage("chloe", 3);
    assert.ok(text.includes("300 words, aim for 250 or fewer"));
    assert.match(html, /class="countAmber"[^>]*>300 words, aim for 250 or fewer</);
    assert.doesNotMatch(sendButton(html), /disabled/);
  });

  test("on a combined form's course, exactly as today: no range line, the count against the range, Send off over the most", async () => {
    seedWeek({ sectionTime: "100 to 250 words, about 30 minutes" });
    await save("chloe", lamps(300));
    const { html, text } = await w.weekPage("chloe", 3);
    assert.ok(text.includes("300 words · 100 to 250"));
    assert.match(html, /class="countOver"/);
    assert.match(sendButton(html), /disabled/);
    assert.ok(text.includes("Cut your written answer to its limit to send it."));
    assert.ok(!html.includes('class="range"'), "no range line");
    assert.ok(text.includes("100 to 250 words, about 30 minutes"), "the section's time as stored");
    later(1);
    await save("farah", lamps(50));
    const farah = await w.weekPage("farah", 3);
    assert.ok(farah.text.includes("50 words · 100 to 250"));
    assert.doesNotMatch(sendButton(farah.html), /disabled/, "under the fewest Send stays on, as today");
  });

  test("on an intake's course, one end alone draws its own line and count; no range draws neither line nor rule", async () => {
    intakesRun();
    seedWeek({ range: { min: 100, max: null } });
    await save("chloe", lamps(40));
    const fewest = await w.weekPage("chloe", 3);
    assert.ok(fewest.text.includes("At least 100 words"));
    assert.ok(fewest.text.includes("40 of at least 100 words"));
    assert.match(sendButton(fewest.html), /disabled/);
    seedWeek({ range: { min: null, max: 250 } });
    const most = await w.weekPage("chloe", 3);
    assert.ok(most.text.includes("Up to 250 words"));
    assert.ok(most.text.includes("40 words, up to 250"));
    assert.doesNotMatch(sendButton(most.html), /disabled/);
    seedWeek({ range: null });
    const none = await w.weekPage("chloe", 3);
    assert.ok(!none.html.includes('class="range"'), "no range line");
    assert.ok(none.text.includes("40 words"));
    assert.doesNotMatch(sendButton(none.html), /disabled/);
  });

  test("staff reading an intake's week see the range line and no box", async () => {
    intakesRun();
    const { html, text } = await w.weekPage("zach", 3);
    assert.ok(text.includes("100 to 250 words"));
    assert.equal(sendButton(html), "");
  });

  test("a reflection's count: drawn under the box on an intake's course, never on a combined form's", async () => {
    await w.writeBox("chloe", "rp-s1", "w03", "one two three");
    assert.ok(!(await w.weekPage("chloe", 3)).html.includes('class="boxCount"'));
    intakesRun();
    const { html } = await w.weekPage("chloe", 3);
    assert.match(html, /class="boxCount">3 words</);
  });

  test("a task's short answer on an intake's course says its range when empty and its count by the written answer's patterns", async () => {
    intakesRun();
    const empty = await w.weekPage("chloe", 3);
    assert.ok(empty.text.includes("10 to 30 words. Saves as you type."));
    await saveTask("chloe", lamps(5));
    const under = await w.weekPage("chloe", 3);
    assert.ok(under.text.includes("5 of at least 10 words"));
    assert.ok(under.text.includes("Your short answer is 5 words. Write at least 10 to finish the task."));
  });

  test("a task's range stays in view on an intake's course for the whole time somebody types, with the count beside it", async () => {
    intakesRun();
    /** The task's count row: the range's line and the count, in the order drawn. */
    const countRow = (html) => /<div class="counted">((?:(?!<\/div>).)*)<\/div>/s.exec(html)?.[1] ?? "";
    for (const [lampsTyped, count, amber] of [
      [5, "5 of at least 10 words", false],
      [20, "20 words", false],
      [40, "40 words, aim for 30 or fewer", true],
    ]) {
      later(lampsTyped);
      await saveTask("chloe", lamps(lampsTyped));
      const { html } = await w.weekPage("chloe", 3);
      const row = countRow(html);
      assert.match(row, /^<p class="hint">10 to 30 words<\/p>/, `${lampsTyped}: the range, in the owner's form`);
      assert.ok(row.includes(`>${count}</p>`), `${lampsTyped}: the count beside it`);
      assert.equal(row.includes('class="amber"'), amber, `${lampsTyped}: amber only over the most`);
    }
    // One end alone: that end, in view the same way.
    seedWeek({ fewest: 10, most: null });
    const fewest = countRow((await w.weekPage("chloe", 3)).html);
    assert.match(fewest, /^<p class="hint">At least 10 words<\/p>/);
    seedWeek({ fewest: null, most: 30 });
    const most = countRow((await w.weekPage("chloe", 3)).html);
    assert.match(most, /^<p class="hint">Up to 30 words<\/p>/);
    // A combined form's course draws its task as it always did: no range beside the count.
    w.reset();
    seedWeek();
    later(60);
    await saveTask("chloe", lamps(20));
    const combined = await w.weekPage("chloe", 3);
    assert.equal(countRow(combined.html), "");
    assert.ok(combined.text.includes("20 of 30 words"));
  });

  test("a page that could not read the course's rule blocks nothing and shows no rule's refusal; the route decides at the press", async () => {
    intakesRun();
    // Over the most: never the combined form's "cut your answer" on a course an intake names.
    await save("chloe", lamps(300));
    await saveTask("chloe", lamps(40));
    const over = await withTermsUnread(() => w.weekPage("chloe", 3));
    assert.equal(w.ui.overview.wordRule, "unread", "the payload says it could not read the rule");
    assert.doesNotMatch(sendButtonOf(over.html), /disabled/, "Send is on");
    assert.ok(!over.text.includes("Cut your written answer"));
    assert.ok(!over.html.includes('class="countOver"'), "no count in the colour of a refusal");
    assert.ok(!over.text.includes("The most is"), "nothing stops Finish");
    assert.ok(!/class="error"[^>]*>40 of 30 words/.test(over.html), "the task's count is not drawn as a refusal");
    assert.equal((await send("chloe")).status, 200, "the press: over the most sends on an intake's course");

    // Under the fewest: Send and Finish are on, and the routes, which read the rule for themselves, refuse in their own words.
    later(1);
    await save("chloe", lamps(50));
    await saveTask("chloe", lamps(5));
    const under = await withTermsUnread(() => w.weekPage("chloe", 3));
    assert.doesNotMatch(sendButtonOf(under.html), /disabled/);
    assert.ok(!under.text.includes("Write at least"), "no line under Send, no caption under Finish");
    const refused = await send("chloe");
    assert.deepEqual([refused.status, refused.body.error], [409, "Your written answer is 50 words. Write at least 100 to send it."]);
    const unfinished = await finish("chloe");
    assert.deepEqual([unfinished.status, unfinished.body.error], [409, "Your short answer is 5 words. Write at least 10 to finish the task."]);

    // See it as: the same "unread", from its own read.
    world.course = true;
    try {
      const seeAs = await withTermsUnread(() => readSeeAsRun(world.courseDb, RUN.agi));
      assert.equal(seeAs.wordRule, "unread");
    } finally {
      world.course = false;
    }
  });
});

// ---------------------------------------------------------------------------
// 6. See it as
// ---------------------------------------------------------------------------

describe("6. See it as: the same rule, from the same payload, in memory", () => {
  test("See it as a participant reads the run's rule as the participant's own page does", async () => {
    intakesRun();
    seedWeek({ sectionTime: "100 to 250 words, about 30 minutes" });
    const own = (await w.overview("chloe")).body;
    world.course = true;
    let drawn;
    try {
      const run = await readSeeAsRun(world.courseDb, RUN.agi);
      drawn = structuredClone(await seeAsPayload(world.courseDb, run, "participant", run.groups.find((group) => group.id === B), null, new Date()));
    } finally {
      world.course = false;
    }
    assert.equal(drawn.wordRule, "intake");
    assert.equal(drawn.wordRule, own.wordRule);
    const row = (payload) => payload.weeks.find((week) => week.weekNumber === 3).thisWeek.rows.find((each) => each.what === "Your written answer");
    assert.deepEqual(row(drawn).section, row(own).section, "the section's time is the same, the range left out");
    assert.equal(row(drawn).section.time, "About 30 minutes");
  });

  test("Send is off under the fewest in See it as, where nothing is kept", () => {
    const block = sectionedWeekBlocks().find((each) => each.id === "pt-s4").blocks[0];
    const at = NOW.toISOString();
    const row = {
      id: answerPath(""),
      weekId: "w03",
      weekNumber: 3,
      exerciseId: ANSWER,
      responseType: "text",
      text: lamps(50),
      linkUrl: null,
      submittedAt: null,
      reviewStatus: "unreviewed",
      reviewerName: null,
      reviewerComment: null,
      reviewedAt: null,
      written: { boxes: null, words: 50, firstSentAt: null, sentAt: null, editedAt: null, savedAt: at, opened: null, reopened: null, feedback: null },
    };
    function SeeAs({ children }) {
      const store = memberWrites.useSeeAsStore(RUN.agi, 3);
      return createElement(memberWrites.MemberWritesProvider, { writes: store.writes }, children);
    }
    const draw = (wordRule) =>
      renderToStaticMarkup(
        createElement(
          SeeAs,
          null,
          createElement(WrittenAnswerCard, {
            block,
            runId: RUN.agi,
            weekId: "w03",
            weekNumber: 3,
            row,
            loaded: true,
            loading: false,
            onRetry: () => {},
            ownBox: true,
            canWrite: true,
            readers: { kind: "facilitators", names: ["Rahul"] },
            leadName: null,
            feedback: null,
            dueDay: null,
            dayBeforeTime: null,
            first: false,
            todayKey: "2026-11-17",
            due: { at: null, by: "no-group" },
            rest: null,
            wordRule,
            onSaved: () => {},
          }),
        ),
      );
    const intake = draw("intake");
    assert.match(sendButtonOf(intake), /disabled/);
    assert.ok(textOf(intake).includes("Write at least 100 words to send it."));
    assert.ok(!textOf(intake).includes("Saved"), "nothing says it was saved");
    const combined = draw("combined");
    assert.doesNotMatch(sendButtonOf(combined), /disabled/, "the combined form's rule: under the fewest sends");
  });
});

// ---------------------------------------------------------------------------
// 7. What only a course an intake names holds
// ---------------------------------------------------------------------------

describe("7. a task's fewest is set only on a course an intake names: the paste refuses it on any other", () => {
  const W3 = { runId: RUN.agi, weekId: "w03" };
  const NO_FEWEST = /^Part \d+’s task “[^”]+”: only a course that takes its own applications holds a short answer’s fewest words, so leave them out here\.$/;
  const pasteWithFewest = async () => {
    const copied = await call("zach", routes.paste.GET, W3, { course: true });
    assert.equal(copied.status, 200, JSON.stringify(copied.body));
    const markdown = copied.body.markdown.replace("a short answer of up to 30 words", "a short answer of 10 to 30 words");
    assert.notEqual(markdown, copied.body.markdown);
    return markdown;
  };
  const taskStored = () => world.db.read(`courseRuns/${RUN.agi}/weeks/w03`).blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === TASK);

  test("Autumn's combined form's course: the check says it, the save refuses it, and nothing is written", async () => {
    seedWeek({ fewest: null });
    const markdown = await pasteWithFewest();
    const check = await call("zach", routes.paste.POST, W3, { course: true, body: { markdown } });
    assert.equal(check.status, 200, JSON.stringify(check.body));
    assert.ok(check.body.problems.some((problem) => NO_FEWEST.test(problem)), JSON.stringify(check.body.problems));
    const before = JSON.stringify(world.db.read(`courseRuns/${RUN.agi}/weeks/w03`));
    const refused = await call("zach", routes.paste.PUT, W3, { course: true, body: { markdown, confirmAnswers: check.body.answers } });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, NO_FEWEST);
    assert.equal(JSON.stringify(world.db.read(`courseRuns/${RUN.agi}/weeks/w03`)), before);
    assert.equal("answerFewest" in taskStored(), false);
  });

  test("an intake's course: taken, and held by Finish", async () => {
    intakesRun();
    seedWeek({ fewest: null });
    const markdown = await pasteWithFewest();
    const check = await call("zach", routes.paste.POST, W3, { course: true, body: { markdown } });
    assert.ok(!check.body.problems.some((problem) => NO_FEWEST.test(problem)));
    const saved = await call("zach", routes.paste.PUT, W3, { course: true, body: { markdown, confirmAnswers: check.body.answers } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(taskStored().answerFewest, 10);
    await saveTask("chloe", lamps(5));
    assert.equal((await finish("chloe")).status, 409);
  });
});
