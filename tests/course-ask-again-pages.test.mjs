/**
 * A piece asked for again, as the person's own pages draw it: the real week
 * page (`/learn/[runId]/weeks/[n]`, its server shell and `WeekView` as the
 * browser holds it) and the real course home (`/learn/[runId]`, its server
 * page and `RunHome`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 *  1. THE WEEK PAGE, with one piece in each state: a link box asked for
 *     again, a task whose new version is in and not read, and a written
 *     answer whose new version has been read. The first two are drawn first
 *     of all on the page, before the week's own words; the read one is drawn
 *     above its piece, after the piece before it.
 *  2. A PIECE THAT CANNOT BE CHANGED IS NOT OFFERED FOR CHANGE: once read,
 *     the written answer has no Change my answer and no Send, and a link box
 *     read since is drawn read only; a piece asked for again and not read is
 *     still open to change. A written answer read since while it holds words
 *     typed after its send says nothing about sending it again; once its
 *     session has started it says, as every answer does, that its readers see
 *     the latest words.
 *  2b. WHAT THE READ CARD SAYS WAS READ: its new version is the written
 *     answer as last sent, dated by that send, never words typed since; the
 *     box below still holds the latest words.
 *  3. THE COURSE HOME: the asked and new version cards before the week's
 *     card; the read one is not drawn there.
 *
 * Real: the asking route, the person's write routes, the read marks' route,
 * the week page's shell, the week page, the course home's server page and
 * `RunHome`, and every library under them. Faked: see
 * `tests/lib/writtenAnswersWorld.mjs`. Every word is made up for these
 * tests, and every address is on example.com.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { AGI, NOW, ROUND, RUN, makeWrittenAnswersWorld, textOf, writtenSeed } from "./lib/writtenAnswersWorld.mjs";
import { COURSE, INTAKE, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWrittenAnswersWorld("__askAgainPages");
const R = {
  ask: await w.courseRoute("runs", "[runId]", "asked-again"),
  write: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  send: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]", "send"),
  task: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  finish: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]", "finish"),
  link: await w.courseRoute("runs", "[runId]", "link-boxes", "[boxId]"),
  read: await w.courseRoute("runs", "[runId]", "work-read"),
};
const pieceFacts = await w.loadTs(join("lib", "courses", "coursework", "pieceFacts.ts"));
const weekWords = await w.loadTs(join("lib", "courses", "weekWork", "words.ts"));
const askWords = await w.loadTs(join("lib", "courses", "askAgain", "words.ts"));
const homePage = (await w.loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default;

const run = (text) => ({ text });
const p = (...runs) => ({ type: "p", runs });

/** Week 3 of the world, replaced: one part holding a written answer, a task and a link box. */
function weekThree() {
  return {
    weekNumber: 3,
    title: "The harbour walls",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: true,
    // Marked ready, so it is open to the people taking part on a course of a per-course term.
    ready: true,
    blocks: [
      {
        id: "h3-tw",
        type: "thisWeek",
        rows: [{ type: "task", what: "Part 1 below", time: "About 40 minutes", when: "dayBefore", whenText: "", covers: ["h3-p1"] }],
        total: "About 40 minutes",
        note: [],
      },
      { id: "h3-why", type: "text", role: "why", heading: "Why this week", time: "", body: [p(run("Old walls hold back the tide."))] },
      {
        id: "h3-p1",
        type: "part",
        title: "Your wall survey",
        time: "About 40 minutes",
        framing: [p(run("Walk one stretch of the harbour wall."))],
        blocks: [
          { id: "h3-wa", type: "writtenAnswer", prompt: [p(run("Which stretch of wall would you mend first?"))], boxes: [], guidance: [], words: { min: 1, max: 200 }, due: "dayBefore" },
          { id: "h3-tk", type: "task", title: "Find a tide table", what: [p(run("Find this month's tide table and keep a link to it."))], closes: "link", linkLabel: "Link to it", question: "", answerWords: null, driveOnly: false, minutes: null },
          { id: "h3-lb", type: "linkBox", label: "Your photo of the wall", hint: "", driveOnly: false, minutes: null },
        ],
      },
    ],
  };
}

const SENT = new Date("2026-11-15T19:47:00Z");
const row = (id) => `courseExerciseResponses/${RUN.agi}__chloe__w03__${id}`;
const base = (id, kind, over) => ({ runId: RUN.agi, uid: "chloe", weekId: "w03", weekNumber: 3, exerciseId: id, kind, submittedAt: null, reviewStatus: "unreviewed", updatedAt: SENT, ...over });

/** The world with week 3 replaced, Chloe's three pieces handed in, and the run named by an intake of a per-course term. */
function seed() {
  const out = writtenSeed({
    [`courseRuns/${RUN.agi}/weeks/w03`]: weekThree(),
    [row("h3-wa")]: { ...base("h3-wa", undefined, {}), responseType: "text", text: "The north end, where the stones have slipped.", words: 8, submittedAt: SENT, firstSentAt: SENT, sentAt: SENT },
    [row("h3-tk")]: base("h3-tk", "task", { responseType: "link", linkUrl: "https://example.com/tides", text: "", firstSentAt: SENT, sentAt: SENT }),
    [row("h3-lb")]: base("h3-lb", "linkBox", { responseType: "link", linkUrl: "https://example.com/wall-photo" }),
  });
  delete out[row("h3-wa")].kind;
  out[`admissionRounds/${ROUND}`] = structuredClone(out[`admissionRounds/${ROUND}`]);
  out[`admissionRounds/${ROUND}`].programmes[AGI].runId = "";
  out[`admissionRounds/${TERM}`] = termDoc({
    programmeIds: [INTAKE],
    programmes: { [INTAKE]: intakeEntry({ leadUid: "claudia", reviewerUids: [], runId: RUN.agi, courseId: COURSE.agi }) },
  });
  return out;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(seed());
});

/** Moves the clock on by minutes. */
const later = (minutes) => mock.timers.setTime(Date.now() + minutes * 60_000);

/** The pieces named, each with its version as a page that drew it now would send it. */
function drawn(ids) {
  const pieces = pieceFacts.weekPiecesOf(weekThree()).filter((piece) => ids.includes(piece.id));
  const rows = new Map(pieces.map((piece) => [piece.id, w.world.db.read(row(piece.id)) ?? null]));
  const built = pieceFacts.pieceFactsOf({ pieces, rows, owner: { runId: RUN.agi, uid: "chloe" }, dueAt: null, now: new Date(), boxesRead: true });
  return ids.map((id) => ({ id, version: built.find((piece) => piece.id === id)?.version ?? null }));
}

const course = (who, handler, params, body) => w.call(who, handler, { runId: RUN.agi, ...params }, { body, course: true });
const ask = (itemId) =>
  course("rahul", R.ask.POST, {}, { uid: "chloe", weekId: "w03", itemId, version: drawn([itemId])[0].version, why: "question", wanted: "Say which stretch, and what you saw there.", wantedBy: "2026-11-21" });

/** Chloe's week with one piece in each state: the link box asked, the task's new version in, the answer's new version read. */
async function oneOfEach() {
  for (const id of ["h3-lb", "h3-tk", "h3-wa"]) {
    const out = await ask(id);
    assert.equal(out.status, 200, `${id}: ${JSON.stringify(out.body)}`);
  }
  later(10);
  assert.equal((await course("chloe", R.task.PUT, { taskId: "h3-tk" }, { weekId: "w03", linkUrl: "https://example.com/tides-november" })).status, 200);
  later(1);
  assert.equal((await course("chloe", R.finish.POST, { taskId: "h3-tk" }, { weekId: "w03" })).status, 200);
  assert.equal((await course("chloe", R.write.PUT, { answerId: "h3-wa" }, { weekId: "w03", text: "The north end, where the stones have slipped and the sea comes through." })).status, 200);
  later(1);
  assert.equal((await course("chloe", R.send.POST, { answerId: "h3-wa" }, { weekId: "w03" })).status, 200);
  later(10);
  const read = await course("rahul", R.read.POST, {}, { uid: "chloe", weekId: "w03", read: drawn(["h3-wa"]) });
  assert.deepEqual([read.status, read.body.notSaved], [200, []]);
  later(10);
}

/** Where `needle` first stands in `haystack`, failing when it is not there. */
function at(haystack, needle) {
  const found = haystack.indexOf(needle);
  assert.ok(found >= 0, `not on the page: ${needle}`);
  return found;
}

/** The markup of one card of the part: from the first mark of it to the next card's opening. */
function cardHtml(html, mark) {
  const from = at(html, mark);
  const next = html.indexOf('<section class="card"', from + mark.length);
  const close = html.indexOf("</section>", from);
  return html.slice(from, next > from ? Math.min(next, close > from ? close : next) : undefined);
}

/** The written answer's card, the task's, and the link box's, as the part draws them. */
function piecesOf(html) {
  return {
    answer: cardHtml(html, 'aria-label="Written answer"'),
    task: cardHtml(html, ">Find a tide table</h4>"),
    box: cardHtml(html, ">Your photo of the wall</label>"),
  };
}

const CHANGE_LATER = "You can change it later.";

describe("1. the week page: one card in each state, where each is drawn", () => {
  test("asked and new version first of all, before the week's own words; read above its piece", async () => {
    await oneOfEach();
    const { html, text } = await w.weekPage("chloe", 3);
    assert.ok(html.length > 0, "the week page drew nothing");
    const asked = at(text, "Asked again");
    const waiting = at(text, "New version sent, waiting to be read");
    const read = at(text, "Read: thank you");
    const why = at(text, "Old walls hold back the tide.");
    const part = at(text, "Walk one stretch of the harbour wall.");
    assert.ok(asked < why && waiting < why, "the asked and new version cards are not first on the week's page");
    // Above the piece once read: after the part's own opening, before the written answer's question.
    assert.ok(part < read && read < at(text, "Which stretch of wall would you mend first?"), "the read card is not above its piece");
    assert.ok(text.indexOf("Read: thank you", read + 1) === -1, "the read card is drawn twice");
  });
});

describe("2. a piece that cannot be changed is not offered for change", () => {
  test("the written answer read since: its box read only, no Change my answer and no Send; the task and link box not read stay open", async () => {
    await oneOfEach();
    const { answer, task, box } = piecesOf((await w.weekPage("chloe", 3)).html);
    assert.match(answer, /<textarea [^>]*readOnly=""/);
    for (const offer of ["Change my answer", "Send my answer"]) assert.ok(!answer.includes(offer), `the written answer read since offers ${offer}`);
    // The task's new version, not read yet, and the link box asked and not read: still theirs to change.
    for (const [name, card] of [["task", task], ["link box", box]]) {
      assert.match(card, /<input /, `${name}: no box drawn`);
      assert.doesNotMatch(card, /<input [^>]*readOnly=""/, `${name}: drawn read only before it is read`);
      assert.ok(card.includes(CHANGE_LATER), `${name}: no longer says it can be changed`);
    }
  });

  test("a link box read since: drawn read only under its card, and nothing says it can be changed", async () => {
    assert.equal((await ask("h3-lb")).status, 200);
    later(10);
    assert.equal((await course("chloe", R.link.PUT, { boxId: "h3-lb" }, { weekId: "w03", linkUrl: "https://example.com/wall-photo-again" })).status, 200);
    later(10);
    assert.equal((await course("rahul", R.read.POST, {}, { uid: "chloe", weekId: "w03", read: drawn(["h3-lb"]) })).status, 200);
    later(10);
    const { html, text } = await w.weekPage("chloe", 3);
    // Above its piece: after the task before it, before the box's own label.
    const read = at(text, "Read: thank you");
    assert.ok(at(text, "Find a tide table") < read && read < text.lastIndexOf("Your photo of the wall"), "the read card is not above the link box");
    const { box, task } = piecesOf(html);
    assert.match(box, /<input [^>]*readOnly=""/, "the link box read since is offered for change");
    assert.ok(!box.includes(CHANGE_LATER), "the link box read since says it can be changed");
    // Who reads it is still said, in the same words up to there.
    assert.match(textOf(box), /Rahul, Sofia, Claudia and the admins can read this, with your name\. Other people in your group can’t\.$/);
    // The task, never asked for again, is as it always was.
    assert.doesNotMatch(task, /<input [^>]*readOnly=""/);
    assert.ok(task.includes(CHANGE_LATER));
  });

  test("a written answer read since while it holds words typed after its send: before the session no line under it says it can be sent again; after its start, only the line that is true", async () => {
    const lines = [weekWords.changedSinceSentWords(false), weekWords.changedSinceSentWords(true)];
    const answerText = async () => textOf(piecesOf((await w.weekPage("chloe", 3)).html).answer);
    assert.equal((await ask("h3-wa")).status, 200);
    later(10);
    assert.equal((await course("chloe", R.write.PUT, { answerId: "h3-wa" }, { weekId: "w03", text: "The north end, where the tide undercuts the stones." })).status, 200);
    later(1);
    assert.equal((await course("chloe", R.send.POST, { answerId: "h3-wa" }, { weekId: "w03" })).status, 200);
    later(10);
    assert.equal((await course("chloe", R.write.PUT, { answerId: "h3-wa" }, { weekId: "w03", text: "Typed after the send, and never sent." })).status, 200);
    later(1);
    // Not read yet: the line says the version sent is what they read until it is sent again, as it always has.
    assert.ok((await answerText()).includes(lines[0]), "the line is not drawn under an answer changed since it was sent");
    later(10);
    const read = await course("rahul", R.read.POST, {}, { uid: "chloe", weekId: "w03", read: drawn(["h3-wa"]) });
    assert.deepEqual([read.status, read.body.notSaved], [200, []]);
    // Read since: before the session, and an hour after it has started (the shared world's session for her group, this evening).
    for (const [when, clock] of [["before the session", null], ["after the session has started", new Date("2026-11-17T19:00:00Z")]]) {
      if (clock) mock.timers.setTime(clock.getTime());
      const { html, text } = await w.weekPage("chloe", 3);
      assert.ok(text.includes("Read: thank you"), `${when}: the card is not in the read state`);
      const { answer } = piecesOf(html);
      assert.match(answer, /<textarea [^>]*readOnly=""/, `${when}: the answer is offered for change`);
      // Before the session, neither line; once it has started, the line that its readers see the latest words, as for every answer.
      assert.ok(!textOf(answer).includes(lines[0]), `${when}: ${lines[0]}`);
      assert.equal(textOf(answer).includes(lines[1]), clock !== null, `${when}: ${lines[1]}`);
    }
  });
});

describe("2b. what the read card says was read", () => {
  test("read before the session with words typed after the send: the card's new version is the version sent, with its send's day; the box holds the latest words", async () => {
    const sentWords = "The north end, where the tide undercuts the stones.";
    const unsent = "Typed after the send, and never sent.";
    assert.equal((await ask("h3-wa")).status, 200);
    later(10);
    assert.equal((await course("chloe", R.write.PUT, { answerId: "h3-wa" }, { weekId: "w03", text: sentWords })).status, 200);
    later(1);
    assert.equal((await course("chloe", R.send.POST, { answerId: "h3-wa" }, { weekId: "w03" })).status, 200);
    const sentAt = w.world.db.read(row("h3-wa")).sentAt;
    later(10);
    assert.equal((await course("chloe", R.write.PUT, { answerId: "h3-wa" }, { weekId: "w03", text: unsent })).status, 200);
    later(10);
    const read = await course("rahul", R.read.POST, {}, { uid: "chloe", weekId: "w03", read: drawn(["h3-wa"]) });
    assert.deepEqual([read.status, read.body.notSaved], [200, []]);
    const { html } = await w.weekPage("chloe", 3);
    // The read card, above the piece: "Your new version" is the words sent, dated by that send; never the words typed since.
    const card = textOf(html.slice(at(html, "Read: thank you"), at(html, 'aria-label="Written answer"')));
    assert.ok(card.includes("Your new version"), card);
    assert.ok(card.includes(sentWords), "the card's new version is not the version sent");
    assert.ok(card.includes(askWords.sentAtWords(sentAt)), "the card's new version is not dated by its send");
    assert.ok(!card.includes(unsent), "the card shows words never sent as the new version");
    // The person's own box, read only, still holds the latest words.
    assert.ok(piecesOf(html).answer.includes(unsent), "the box does not hold the latest words");
  });
});

describe("3. the course home", () => {
  test("the asked and new version cards before the week's card; the read one is not drawn there", async () => {
    await oneOfEach();
    await w.programmeHome("chloe");
    const { text } = await w.draw(homePage, "chloe", { runId: RUN.agi });
    const weekCard = at(text, "The harbour walls");
    assert.ok(at(text, "Asked again") < weekCard, "the asked card is not before the week's card");
    assert.ok(at(text, "New version sent, waiting to be read") < weekCard, "the new version card is not before the week's card");
    assert.ok(!text.includes("Read: thank you"), "the read card is drawn on the course home");
    // Somebody in the same group with nothing asked of them: no card.
    await w.programmeHome("farah");
    const theirs = await w.draw(homePage, "farah", { runId: RUN.agi });
    assert.ok(theirs.text.includes("The harbour walls"));
    for (const word of ["Asked again", "New version sent", "Read: thank you"]) assert.ok(!theirs.text.includes(word), `${word} on a page with no ask`);
  });
});
