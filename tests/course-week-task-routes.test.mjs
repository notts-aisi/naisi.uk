/**
 * A person's own Task and Link box, as a participant meets them: the routes
 * that save a task's link and short answer, finish it, and save a link box;
 * the person's own rows read back; done, for a section, a week and This week;
 * and the account deletion that takes the rows.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Driven through the real routes (`tasks/[taskId]`, its `finish`,
 * `link-boxes/[boxId]`, `my-exercises`, the overview) and the real week page,
 * on the week page world (`tests/lib/weekBlocksPageWorld.mjs`): Chloe, Farah
 * and Kofi in Group B, told; Amara in Group A; Una placed and not told; Sam,
 * who left; Omar, taken off; Rahul, who facilitates Group B, and Sofia, who
 * facilitates Groups A and B; Claudia, the programme's lead; Tess, who leads
 * another; Zach, an admin; Nobody, on nothing; a view-as session; and
 * somebody signed out. Week 3 is `sectionedWeekBlocks` (made-up words): a
 * task closed by a link (Google Drive or Docs only) and a short answer of up
 * to 80 words, one by a tick, one by a short answer of up to 30 words, and a
 * link box that takes any site, in its third section.
 *
 *  1. Who may write: the person, their own rows only, each kind of caller.
 *  2. Each way a task closes, and what stops "Finish the task".
 *  3. The link check: https, one address, the store's length, and Google Drive
 *     or Docs only where the task says so, in the words the box says.
 *  4. The course's closing rule for work.
 *  5. Done: a section's, the week's, and the count This week carries.
 *  6. Deletion with an account.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { CASCADE_FIRESTORE_STUB, makeCascadeDb } from "./lib/cascadeStore.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { asAboveSections, asBesideSections, sectionListHtml } from "./lib/sectionListForms.mjs";
import { sectionedWeekBlocks } from "./lib/weekBlocksFixture.mjs";
import { NOW, RUN, makeWeekBlocksPageWorld, textOf } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeekBlocksPageWorld("__weekTaskRoutes");
const routes = {
  task: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  finish: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]", "finish"),
  linkBox: await w.courseRoute("runs", "[runId]", "link-boxes", "[boxId]"),
};
const words = await w.loadTs(join("lib", "courses", "handIns", "words.ts"));
const sectionsLib = await w.loadTs(join("lib", "courses", "weekBlocks", "sections.ts"));
const sectionWords = await w.loadTs(join("lib", "courses", "weekBlocks", "sectionWords.ts"));
const at = (iso) => mock.timers.setTime(new Date(iso).getTime());

const DOC_LINK = "https://docs.google.com/document/d/made-up-notes/edit";
const ANSWER = "I named it the harbour pattern, and a second example would change my mind.";
const rowPath = (uid, id) => `courseExerciseResponses/${RUN.agi}__${uid}__w03__${id}`;

/** Week 3 as a lead loads it: the sectioned week pasted, with `change` applied to its blocks first. */
function seedWeek(change = (blocks) => blocks) {
  w.world.db.seed(`courseRuns/${RUN.agi}/weeks/w03`, w.pastedWeekDoc(3, "A week in sections", change(sectionedWeekBlocks())));
}

beforeEach(() => {
  at(NOW.toISOString());
  w.reset();
  seedWeek();
});

const saveTask = (who, taskId, body, options = {}) =>
  w.call(who, routes.task.PUT, { runId: RUN.agi, taskId }, { course: true, body: { weekId: "w03", ...body }, ...options });
const finish = (who, taskId, options = {}) =>
  w.call(who, routes.finish.POST, { runId: RUN.agi, taskId }, { course: true, body: { weekId: "w03" }, ...options });
const saveLink = (who, boxId, linkUrl, options = {}) =>
  w.call(who, routes.linkBox.PUT, { runId: RUN.agi, boxId }, { course: true, body: { weekId: "w03", linkUrl }, ...options });

describe("1. who may write: the person, their own rows only", () => {
  test("somebody taking part, and a facilitator as themselves; nobody else, and nobody on anybody's behalf", async () => {
    for (const who of ["chloe", "farah", "kofi", "amara", "rahul", "sofia"]) {
      assert.equal((await saveTask(who, "tk-s1", { linkUrl: DOC_LINK, text: `${who}'s answer.` })).status, 200, who);
      const row = w.world.db.read(rowPath(who, "tk-s1"));
      assert.deepEqual([row.uid, row.kind, row.linkUrl, row.text], [who, "task", DOC_LINK, `${who}'s answer.`]);
      assert.equal((await saveLink(who, "lb-s1", "https://example.org/a-story")).status, 200, who);
      assert.equal((await finish(who, "tk-s2")).status, 200, who);
    }
    const before = w.everything();
    for (const who of ["una", "sam", "omar", "claudia", "tess", "zach", "nobody"]) {
      assert.equal((await saveTask(who, "tk-s1", { linkUrl: DOC_LINK, text: "Not mine." })).status, 403, who);
      assert.equal((await finish(who, "tk-s2")).status, 403, who);
      assert.equal((await saveLink(who, "lb-s1", "https://example.org/a-story")).status, 403, who);
    }
    for (const call of [saveTask(null, "tk-s1", { text: "x" }), finish(null, "tk-s2"), saveLink(null, "lb-s1", "")]) {
      assert.equal((await call).status, 401);
    }
    // A view-as session is refused before anything else, whoever is viewed.
    assert.equal((await saveTask("chloe", "tk-s1", { text: "As Chloe." }, { viewAs: true })).status, 403);
    assert.equal((await finish("chloe", "tk-s3", { viewAs: true })).status, 403);
    assert.equal((await saveLink("chloe", "lb-s1", "https://example.org/x", { viewAs: true })).status, 403);
    assert.equal(w.everything(), before, "a refused write wrote something");
  });

  test("a row is always the caller's own: another participant of the same group cannot reach it", async () => {
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER });
    // Farah's save addresses Farah's own row; Chloe's is untouched.
    await saveTask("farah", "tk-s1", { linkUrl: DOC_LINK, text: "Farah's own." });
    assert.equal(w.world.db.read(rowPath("chloe", "tk-s1")).text, ANSWER);
    assert.equal(w.world.db.read(rowPath("farah", "tk-s1")).text, "Farah's own.");
    // Finishing is the caller's own too: Farah's finish does not finish Chloe's.
    assert.equal((await finish("farah", "tk-s1")).status, 200);
    assert.equal(w.world.db.read(rowPath("chloe", "tk-s1")).firstSentAt, undefined);
  });

  test("only a task or a link box of the week as the person reads it, and never another kind of row", async () => {
    assert.equal((await saveTask("chloe", "rp-s1", { text: "x" })).status, 404, "a reflection prompt's id");
    assert.equal((await saveTask("chloe", "lb-s1", { linkUrl: "https://example.org/x" })).status, 404, "a link box's id");
    assert.equal((await saveLink("chloe", "tk-s1", "https://example.org/x")).status, 404, "a task's id");
    assert.equal((await finish("chloe", "wa-s1")).status, 404, "a written answer's id");
    assert.equal((await saveTask("chloe", "tk-nowhere", { text: "x" })).status, 404);
    assert.equal((await saveTask("chloe", "tk-s1", { weekId: "w04", text: "x" })).status, 404, "a week written before blocks");
    assert.equal((await saveTask("chloe", "tk-s1", { weekId: "3", text: "x" })).status, 400);
    assert.equal((await saveTask("chloe", "tk-s1", { text: 42 })).status, 400);
    // A reflection's row under a task's address is never written over.
    w.world.db.seed(rowPath("chloe", "tk-s1"), { runId: RUN.agi, uid: "chloe", weekId: "w03", weekNumber: 3, exerciseId: "tk-s1", kind: "reflection", text: "A reflection." });
    assert.equal((await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER })).status, 409);
    assert.equal((await finish("chloe", "tk-s1")).status, 409);
    assert.equal(w.world.db.read(rowPath("chloe", "tk-s1")).kind, "reflection");
  });

  test("the person reads their own rows back, marked as what they are, with when the task was finished", async () => {
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER });
    await finish("chloe", "tk-s1");
    await saveLink("chloe", "lb-s1", "https://example.org/a-story");
    const own = await w.ownRowsOf("chloe", 3);
    assert.equal(own.status, 200);
    const task = own.body.responses.find((row) => row.exerciseId === "tk-s1");
    const box = own.body.responses.find((row) => row.exerciseId === "lb-s1");
    assert.deepEqual([task.kind, task.linkUrl, task.text, typeof task.finishedAt], ["task", DOC_LINK, ANSWER, "string"]);
    assert.deepEqual([box.kind, box.linkUrl], ["linkBox", "https://example.org/a-story"]);
    // Farah's read holds none of Chloe's.
    const farah = await w.ownRowsOf("farah", 3);
    assert.ok(!JSON.stringify(farah.body).includes(ANSWER));
  });
});

describe("2. each way a task closes, and what stops Finish the task", () => {
  test("a tick: Finish the task alone finishes it, as a row holding nothing but when", async () => {
    const answer = await finish("chloe", "tk-s2");
    assert.equal(answer.status, 200);
    const row = w.world.db.read(rowPath("chloe", "tk-s2"));
    assert.deepEqual([row.kind, row.uid, row.linkUrl, row.text, row.submittedAt], ["task", "chloe", undefined, undefined, null]);
    assert.ok(row.firstSentAt && row.sentAt);
    // A tick asks for no link and no answer: either is ignored, never refused and never stored (a page
    // drawn before the task's closing changed may still send one).
    const before = w.everything();
    assert.equal((await saveTask("chloe", "tk-s2", { linkUrl: DOC_LINK, text: "Words." })).status, 200);
    assert.equal(w.everything(), before, "a part the task does not ask for was stored");
  });

  test("a short answer: refused until it has words, and over its most words", async () => {
    let answer = await finish("chloe", "tk-s3");
    assert.deepEqual([answer.status, answer.body.error], [409, "Add your short answer first."]);
    assert.equal((await saveTask("chloe", "tk-s3", { text: "word ".repeat(31).trim() })).status, 200, "saved as typed, over its most");
    answer = await finish("chloe", "tk-s3");
    assert.deepEqual([answer.status, answer.body.error], [409, "Your short answer is 31 words. The most is 30."]);
    await saveTask("chloe", "tk-s3", { text: "It was quicker than I thought." });
    assert.equal((await finish("chloe", "tk-s3")).status, 200);
    assert.ok(w.world.db.read(rowPath("chloe", "tk-s3")).firstSentAt);
    // A link is ignored: this task asks for none. The answer beside it saves; no link is stored.
    assert.equal((await saveTask("chloe", "tk-s3", { linkUrl: DOC_LINK, text: "x" })).status, 200);
    assert.deepEqual([w.world.db.read(rowPath("chloe", "tk-s3")).text, w.world.db.read(rowPath("chloe", "tk-s3")).linkUrl], ["x", undefined]);
  });

  test("a link and a short answer: what to add first until both are there; then finished once, and again only after a change", async () => {
    assert.deepEqual((await finish("chloe", "tk-s1")).body.error, "Add your link and your short answer first.");
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: "" });
    assert.deepEqual((await finish("chloe", "tk-s1")).body.error, "Add your short answer first.");
    await saveTask("chloe", "tk-s1", { linkUrl: "", text: ANSWER });
    assert.deepEqual((await finish("chloe", "tk-s1")).body.error, "Add your link first.");
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER });
    const first = await finish("chloe", "tk-s1");
    assert.equal(first.status, 200);
    const row = w.world.db.read(rowPath("chloe", "tk-s1"));
    assert.ok(row.firstSentAt && row.sentAt);
    // Finishing again with no change writes nothing, and says when it was first finished.
    const before = w.everything();
    const again = await finish("chloe", "tk-s1");
    assert.deepEqual([again.status, again.body.finishedAt], [200, first.body.finishedAt]);
    assert.equal(w.everything(), before);
    // It can change later, and stays finished.
    at("2026-11-17T15:00:00Z");
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: `${ANSWER} And one more line.` });
    assert.ok(w.world.db.read(rowPath("chloe", "tk-s1")).firstSentAt, "a change unfinished it");
  });

  test("a link alone: the task finished by the link", async () => {
    seedWeek((blocks) => {
      const task = blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === "tk-s1");
      Object.assign(task, { closes: "link", question: "", answerWords: null });
      return blocks;
    });
    assert.equal((await finish("chloe", "tk-s1")).body.error, "Add your link first.");
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK });
    assert.equal((await finish("chloe", "tk-s1")).status, 200);
  });

  test("an emptied task never finished leaves nothing stored; one finished keeps its row", async () => {
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER });
    await saveTask("chloe", "tk-s1", { linkUrl: "", text: "" });
    assert.equal(w.world.db.read(rowPath("chloe", "tk-s1")), undefined);
    await saveTask("chloe", "tk-s3", { text: "Short and done." });
    await finish("chloe", "tk-s3");
    await saveTask("chloe", "tk-s3", { text: "" });
    assert.ok(w.world.db.read(rowPath("chloe", "tk-s3")).firstSentAt);
  });
});

describe("2b. what finishes a task, or the sites it takes, changed after somebody saved", () => {
  /** Week 3 with one task of section 3 changed, as an editor would leave it. */
  const changeTask = (id, change) =>
    seedWeek((blocks) => {
      Object.assign(blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === id), change);
      return blocks;
    });
  const model = w.loadTs(join("lib", "courses", "handIns", "model.ts"));
  const rowOf = (id) => w.world.db.read(rowPath("chloe", id));

  test("a link and a short answer, then a short answer alone: the answer still saves and finishes; the link saved before stays as it was", async () => {
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER });
    changeTask("tk-s1", { closes: "answer", linkLabel: "" });
    // What the page sends now: the answer alone.
    const body = (await model).taskSaveBody({ closes: "answer", driveOnly: true }, { link: DOC_LINK, text: "A new answer." });
    assert.deepEqual(body, { text: "A new answer." });
    assert.equal((await saveTask("chloe", "tk-s1", body)).status, 200);
    assert.deepEqual([rowOf("tk-s1").text, rowOf("tk-s1").linkUrl], ["A new answer.", DOC_LINK]);
    // A page drawn before the change still sends the link: ignored, never refused, never stored, even a link the box would refuse.
    for (const linkUrl of ["https://docs.google.com/document/d/another/edit", "https://example.com/not-google", ""]) {
      assert.equal((await saveTask("chloe", "tk-s1", { linkUrl, text: "Typed again." })).status, 200, linkUrl);
      assert.deepEqual([rowOf("tk-s1").text, rowOf("tk-s1").linkUrl], ["Typed again.", DOC_LINK], linkUrl);
    }
    // Everything a part it asks for refuses is still refused.
    assert.deepEqual((await saveTask("chloe", "tk-s1", { text: "x".repeat(4001) })).body.error, words.ANSWER_TOO_LONG);
    assert.equal((await finish("chloe", "tk-s1")).status, 200);
  });

  test("a short answer, then a link alone: the link saves and finishes; the answer saved before stays as it was", async () => {
    await saveTask("chloe", "tk-s3", { text: "Quick." });
    changeTask("tk-s3", { closes: "link", question: "", answerWords: null, linkLabel: "Link to your notes" });
    const body = (await model).taskSaveBody({ closes: "link", driveOnly: false }, { link: "https://example.org/notes", text: "Quick, and more." });
    assert.deepEqual(body, { linkUrl: "https://example.org/notes" });
    assert.equal((await saveTask("chloe", "tk-s3", body)).status, 200);
    assert.deepEqual([rowOf("tk-s3").linkUrl, rowOf("tk-s3").text], ["https://example.org/notes", "Quick."]);
    // The answer re-sent by an older page is ignored; a link it asks for is still checked.
    assert.equal((await saveTask("chloe", "tk-s3", { linkUrl: "https://example.org/notes", text: "Changed." })).status, 200);
    assert.equal(rowOf("tk-s3").text, "Quick.");
    assert.deepEqual((await saveTask("chloe", "tk-s3", { linkUrl: "http://example.org/notes" })).body.error, words.NOT_A_LINK);
    assert.equal((await finish("chloe", "tk-s3")).status, 200);
  });

  test("Google Drive or Docs only switched on after another site's link was saved: the answer still saves, and the link can be replaced or cleared", async () => {
    const OTHER_SITE = "https://example.com/my-notes";
    const { taskSaveBody } = await model;
    const task = { closes: "link-and-answer", driveOnly: true };
    /** Chloe's task holding another site's link, saved while the task took any site, then switched to Google's two. */
    const savedThenSwitched = async () => {
      changeTask("tk-s1", { driveOnly: false });
      assert.equal((await saveTask("chloe", "tk-s1", { linkUrl: OTHER_SITE, text: ANSWER })).status, 200);
      changeTask("tk-s1", { driveOnly: true });
    };

    await savedThenSwitched();
    // The box holds the stored link, which the task no longer takes: the page sends the answer alone, and it saves.
    const body = taskSaveBody(task, { link: OTHER_SITE, text: "An answer, changed." });
    assert.deepEqual(body, { text: "An answer, changed." });
    assert.equal((await saveTask("chloe", "tk-s1", body)).status, 200);
    assert.deepEqual([rowOf("tk-s1").text, rowOf("tk-s1").linkUrl], ["An answer, changed.", OTHER_SITE]);
    // The link is a part the task asks for, so the other site is still refused, and Finish waits for a link it takes.
    assert.deepEqual((await saveTask("chloe", "tk-s1", { linkUrl: OTHER_SITE, text: ANSWER })).body.error, "That isn’t a Google Drive or Docs link.");
    assert.equal((await finish("chloe", "tk-s1")).body.error, "That isn’t a Google Drive or Docs link.");
    // Replaced with a Google Docs link: saved, and it finishes.
    assert.deepEqual(taskSaveBody(task, { link: DOC_LINK, text: ANSWER }), { linkUrl: DOC_LINK, text: ANSWER });
    assert.equal((await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER })).status, 200);
    assert.equal(rowOf("tk-s1").linkUrl, DOC_LINK);
    assert.equal((await finish("chloe", "tk-s1")).status, 200);

    // Or cleared: an emptied box sends "", and the link goes.
    w.reset();
    await savedThenSwitched();
    assert.deepEqual(taskSaveBody(task, { link: "", text: ANSWER }), { linkUrl: "", text: ANSWER });
    assert.equal((await saveTask("chloe", "tk-s1", { linkUrl: "", text: ANSWER })).status, 200);
    assert.deepEqual([rowOf("tk-s1").linkUrl, rowOf("tk-s1").text], [undefined, ANSWER]);
    assert.equal((await finish("chloe", "tk-s1")).body.error, "Add your link first.");
  });

  test("a link box switched to Google Drive or Docs only after another site's link was saved: replaced or cleared", async () => {
    await saveLink("chloe", "lb-s1", "https://example.org/a-story");
    seedWeek((blocks) => {
      blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === "lb-s1").driveOnly = true;
      return blocks;
    });
    assert.deepEqual((await saveLink("chloe", "lb-s1", "https://example.org/a-story")).body.error, "That isn’t a Google Drive or Docs link.");
    assert.equal((await saveLink("chloe", "lb-s1", DOC_LINK)).status, 200);
    assert.equal(rowOf("lb-s1").linkUrl, DOC_LINK);
    assert.equal((await saveLink("chloe", "lb-s1", "")).status, 200);
    assert.equal(rowOf("lb-s1"), undefined);
  });
});

describe("3. the link check, and the words that say what is wrong", () => {
  test("Google Drive or Docs only: another site is refused, and so is an address that is not https", async () => {
    for (const [link, error] of [
      ["https://example.com/my-notes", "That isn’t a Google Drive or Docs link."],
      ["http://docs.google.com/document/d/x", words.NOT_A_LINK],
      ["https://docs.google.com:8443/document/d/x", "That isn’t a Google Drive or Docs link."],
      [`${DOC_LINK} https://drive.google.com/file/d/y`, words.NOT_A_LINK],
      ["my notes", words.NOT_A_LINK],
    ]) {
      const answer = await saveTask("chloe", "tk-s1", { linkUrl: link, text: ANSWER });
      assert.deepEqual([answer.status, answer.body.error], [400, error], link);
    }
    assert.equal((await saveTask("chloe", "tk-s1", { linkUrl: "https://drive.google.com/file/d/made-up/view", text: ANSWER })).status, 200);
  });

  test("a link box that takes any site: any https address; never one that is not, nor longer than the store keeps", async () => {
    assert.equal((await saveLink("chloe", "lb-s1", "https://example.org/a-story")).status, 200);
    for (const [link, error] of [
      ["ftp://example.org/x", words.NOT_A_LINK],
      ["http://example.org/x", words.NOT_A_LINK],
      [`https://example.org/${"x".repeat(500)}`, words.LINK_TOO_LONG],
    ]) {
      const answer = await saveLink("chloe", "lb-s1", link);
      assert.deepEqual([answer.status, answer.body.error], [400, error], link.slice(0, 40));
    }
    assert.equal(w.world.db.read(rowPath("chloe", "lb-s1")).linkUrl, "https://example.org/a-story");
    // Emptied, the box holds nothing, and nothing is stored.
    assert.equal((await saveLink("chloe", "lb-s1", "")).status, 200);
    assert.equal(w.world.db.read(rowPath("chloe", "lb-s1")), undefined);
  });

  test("too long an answer is refused, and nothing is written", async () => {
    const answer = await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: "x".repeat(4001) });
    assert.deepEqual([answer.status, answer.body.error], [400, words.ANSWER_TOO_LONG]);
  });

  test("the page's own check says the same, from the same module", async () => {
    const model = await w.loadTs(join("lib", "courses", "handIns", "model.ts"));
    assert.equal(model.handInLinkProblem("https://example.com/my-notes", true), "notGoogle");
    assert.equal(model.handInLinkProblem("https://example.com/my-notes", false), null);
    assert.equal(model.handInLinkProblem("", true), null);
    assert.equal(model.googleLinkKind(DOC_LINK), "docs");
    assert.equal(words.linkProblemWords("notGoogle"), "That isn’t a Google Drive or Docs link.");
    assert.equal(words.HOW_TO_COPY_A_GOOGLE_LINK, "In your document, press Share, then Copy link, and paste it here.");
  });
});

describe("4. the course's closing rule for work", () => {
  test("once the programme closes, every write is refused with when it closed; until then each is taken", async () => {
    at("2026-12-24T00:00:00Z");
    const closed = "The programme closed at the end of Wed 23 Dec, so this week can’t change now.";
    for (const answer of [await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER }), await finish("chloe", "tk-s2"), await saveLink("chloe", "lb-s1", "https://example.org/a")]) {
      assert.deepEqual([answer.status, answer.body.error], [409, closed]);
    }
    at("2026-12-23T23:00:00Z");
    assert.equal((await finish("chloe", "tk-s2")).status, 200);
  });
});

describe("5. done: a section, the week, and This week's count", () => {
  /** The overview's This week for week 3, as the programme page counts it (none: the week has no stored This week). */
  const sectionRow = (id) => sectionsLib.weekSections(sectionedWeekBlocks()).rows.find((row) => row.id === id);

  test("This week is worked out from the sections: titles, times and what finishes each", () => {
    const { rows, totalMinutes } = sectionsLib.weekSections(sectionedWeekBlocks());
    assert.deepEqual(
      rows.map((row) => [row.number, row.title, sectionWords.sectionLineWords(row), row.counted]),
      // CHANGED ON PURPOSE: a section's time is said short wherever it is one number of minutes, written or
      // added up ("About 40 minutes" is "40 min"), as This week's list and the phone's section button say it.
      [
        [1, "Read: two short pieces", "40 min · tick both pieces", true],
        [2, "Reflect on what you read", "10 min · write a sentence or two", true],
        // CHANGED ON PURPOSE: what finishes a section is said in the order of its blocks (the link box is its
        // second), each kind once.
        [3, "Try the tool", "35 min · leave a link and a short answer, leave a link, finish the task and write a short answer", true],
        [4, "Your written answer", "30 min · send your answer", true],
      ],
    );
    // Not every section carries its minutes as a number, so the week has no total yet.
    assert.equal(totalMinutes, null);
    assert.deepEqual(sectionRow("pt-s3").needs.handInIds, ["tk-s1", "lb-s1", "tk-s2", "tk-s3"]);
    assert.equal(sectionWords.minutesWords(110), "1 hour 50 min");
    assert.equal(sectionWords.sectionsDoneWords(2, 4), "2 of 4 sections done");
  });

  test("what finishes a section is said in the order its blocks come in, each kind once, with how many of it", () => {
    const blocks = sectionedWeekBlocks();
    const tool = blocks.find((block) => block.id === "pt-s3");
    const [task, box, tick] = tool.blocks;
    const reading = blocks.find((block) => block.id === "pt-s1").blocks[0];
    const reflect = blocks.find((block) => block.id === "pt-s2").blocks.find((block) => block.type === "reflection");
    const lineOf = () => sectionWords.sectionClosesWords(sectionsLib.weekSections(blocks).rows.find((row) => row.id === "pt-s3").closes);
    // A link box before a reading and a task: said in that order.
    tool.blocks = [box, { ...reading, id: "src-s8" }, tick];
    assert.equal(lineOf(), "leave a link, tick the piece and finish the task");
    // Two readings with a reflection between them: the readings once, counted, where the first is.
    tool.blocks = [{ ...reading, id: "src-s8" }, reflect, { ...reading, id: "src-s9" }];
    assert.equal(lineOf(), "tick both pieces and write a sentence or two");
    // Two link boxes either side of a task: the links once, where the first is, counted.
    tool.blocks = [box, task, { ...box, id: "lb-s9" }];
    assert.equal(lineOf(), "leave 2 links and leave a link and a short answer");
  });

  test("a section's time: its minutes only when every block that takes time carries them, or the section was written with no time", () => {
    const blocks = sectionedWeekBlocks();
    const tool = blocks.find((block) => block.id === "pt-s3");
    const [task, box] = tool.blocks;
    const reading = { ...blocks.find((block) => block.id === "pt-s1").blocks[0], id: "src-s9" };
    const words = { type: "text", id: "tx-s9", role: "plain", heading: "", time: "", body: [{ type: "p", runs: [{ text: "A paragraph takes no time." }] }] };
    const rowOf = () => sectionsLib.weekSections(blocks).rows.find((row) => row.id === "pt-s3");

    // Written "About 40 minutes", holding a reading with no number and a 20-minute task: the time it was written with.
    // CHANGED ON PURPOSE: said short, since it is one number of minutes ("40 min"), never the 20 of the task.
    tool.time = "About 40 minutes";
    tool.blocks = [reading, { ...task, minutes: 20 }];
    assert.equal(rowOf().minutes, null);
    assert.equal(sectionWords.sectionTimeWords(rowOf()), "40 min");
    assert.equal(sectionWords.sectionLineWords(rowOf()), "40 min · tick the piece and leave a link and a short answer");
    // A task with no number beside one with a number: the written time again.
    tool.blocks = [{ ...task, minutes: 20 }, { ...box, minutes: null }];
    assert.equal(sectionWords.sectionTimeWords(rowOf()), "40 min");
    // Every block that takes time carries a number (words alone take none): their sum.
    tool.blocks = [words, { ...task, minutes: 20 }, { ...box, minutes: 5 }];
    assert.equal(rowOf().minutes, 25);
    assert.equal(sectionWords.sectionTimeWords(rowOf()), "25 min");
    // No time written: the sum of what carries a number, beside a reading with none.
    tool.time = "";
    tool.blocks = [reading, { ...task, minutes: 20 }];
    assert.equal(sectionWords.sectionTimeWords(rowOf()), "20 min");
    // No number anywhere: the written time, or none.
    tool.blocks = [reading];
    assert.equal(sectionWords.sectionTimeWords(rowOf()), "");
  });

  test("a section with a task not done, half done and done; the week done only once every task and link box is", async () => {
    const progress = await w.loadTs(join("lib", "courses", "weekBlocks", "progress.ts"));
    const model = await w.loadTs(join("lib", "courses", "weekWork", "model.ts"));
    const needs = sectionRow("pt-s3").needs;
    const state = (handedIn) => ({ isTicked: () => true, isWritten: () => true, isSent: () => true, isHandedIn: (id) => handedIn.includes(id) });
    assert.equal(progress.taskDone(needs, state([])), false, "nothing handed in");
    assert.equal(progress.taskDone(needs, state(["tk-s1", "lb-s1"])), false, "half handed in");
    assert.equal(progress.taskDone(needs, state(["tk-s1", "lb-s1", "tk-s2", "tk-s3"])), true, "all handed in");
    const asks = model.weekWritingNeeds(sectionedWeekBlocks());
    assert.deepEqual(asks.handInIds, ["tk-s1", "lb-s1", "tk-s2", "tk-s3"]);
    assert.equal(model.weekDone({ tasks: [], state: state(["tk-s1"]), submitted: false, asks }), false);
    assert.equal(model.weekDone({ tasks: [], state: state(["tk-s1", "lb-s1", "tk-s2", "tk-s3"]), submitted: false, asks }), true);
    // What is left names each task not finished and each link box with no link.
    const left = model.weekCheck(sectionedWeekBlocks(), [], { ...state(["tk-s1"]), answerOf: () => ({ words: 10, emptyBoxes: 0 }) });
    const wordsOf = await w.loadTs(join("lib", "courses", "weekWork", "words.ts"));
    assert.deepEqual(left.map(wordsOf.notDoneWords), ["“Somewhere a check went wrong” has no link yet.", "The task “Install the made-up tool” isn’t finished.", "The task “One line on the tool” isn’t finished."]);
  });

  test("a task's link alone on its line is its action: a full-width button at least 44px tall on a phone; a link in words stays a link", async () => {
    const { readFileSync } = await import("node:fs");
    const page = await w.weekPage("chloe", 3);
    assert.match(page.html, /<a href="https:\/\/example\.com\/explorer" class="inlineLink actionLink" target="_blank" rel="noopener noreferrer">Open the explorer<\/a>/);
    // A link inside a sentence is drawn as before.
    assert.doesNotMatch(page.html, /actionLink[^>]*>(?!Open the explorer)/);
    const css = readFileSync(join(process.cwd(), "src", "features", "courses", "weekBlocks", "handIn.module.css"), "utf8");
    const phone = css.slice(css.indexOf("@media (max-width: 36rem)"));
    const rule = phone.slice(phone.indexOf("a.actionLink {"), phone.indexOf("}", phone.indexOf("a.actionLink {")));
    for (const line of ["display: flex;", "width: 100%;", "min-height: 44px;", "justify-content: center;"]) assert.ok(rule.includes(line), line);
    // Beside the page's own links on a laptop: no rule outside the phone's draws it as a button.
    assert.doesNotMatch(css.slice(0, css.indexOf("@media (max-width: 36rem)")), /\.actionLink \{[^}]*min-height/);
  });

  test("See your progress week by week is drawn as the link it is, in the page's link style", async () => {
    const { readFileSync } = await import("node:fs");
    const page = await w.weekPage("chloe", 3);
    assert.match(page.html, /<a href="[^"]*\/progress" class="progressLink">See your progress week by week<\/a>/);
    const css = readFileSync(join(process.cwd(), "src", "features", "courses", "weekBlocks", "blockWeek.module.css"), "utf8");
    const rule = css.slice(css.indexOf(".progressLink {"), css.indexOf("}", css.indexOf(".progressLink {")));
    for (const line of ["color: var(--color-accent-text);", "text-decoration: underline;", "min-height: 44px;"]) assert.ok(rule.includes(line), line);
  });

  test("the week page: This week lists the sections, the first not done is open, and each saves and finishes count", async () => {
    let page = await w.weekPage("chloe", 3);
    assert.match(page.text, /This week 0 of 4 sections done/);
    // CHANGED ON PURPOSE: each section of the rail says its time and when it is due, on one line; what
    // finishes it is said in the section's own head. CHANGED ON PURPOSE again: the time short wherever it is one
    // number of minutes ("About 40 minutes" is "40 min"). CHANGED ON PURPOSE once more: one markup carries the
    // list's two forms, so each is read alone. Above the sections (a tablet, a phone) as before, the state in a
    // chip after the line; beside them (a laptop) no chip, the state first in the line.
    const listsOf = (html) => [textOf(asAboveSections(sectionListHtml(html))), textOf(asBesideSections(sectionListHtml(html)))];
    let [above, beside] = listsOf(page.html);
    for (const row of [
      "Read: two short pieces 40 min · before your session, Tue 17 Nov Next",
      "Reflect on what you read 10 min · before your session, Tue 17 Nov",
    ]) {
      assert.ok(above.includes(row), row);
    }
    for (const row of [
      "Read: two short pieces Next · 40 min · before your session, Tue 17 Nov",
      "Reflect on what you read 10 min · before your session, Tue 17 Nov",
    ]) {
      assert.ok(beside.includes(row), row);
    }
    // The first section is not done, so it is the one open, and the one in the middle on a laptop.
    const frames = [...page.html.matchAll(/data-open="(true|false)" data-selected="(true|false)"/g)].map((m) => `${m[1]} ${m[2]}`);
    assert.deepEqual(frames, ["true true", "false false", "false false", "false false"]);
    // Every word of a section is drawn, closed or open, so nothing typed in one is lost.
    assert.ok(page.text.includes("Name a pattern"));
    assert.ok(page.text.includes("Section 3"));
    assert.ok(!/\bPart \d/.test(page.text), "a section is called a part on the page");

    // Chloe ticks both readings and writes her reflection; section 3 is next and opens.
    await w.writeBox("chloe", "rp-s1", "w03", "Seeing it run.");
    page = await w.weekPage("chloe", 3, ["src-s1", "src-s2"]);
    assert.match(page.text, /This week 2 of 4 sections done/);
    assert.deepEqual([...page.html.matchAll(/data-open="(true|false)"/g)].map((m) => m[1]), ["false", "false", "true", "false"]);
    // CHANGED ON PURPOSE: what finishes it in the order of its blocks.
    // CHANGED ON PURPOSE: and when it is due.
    // CHANGED ON PURPOSE: the row is its time and when it is due on one line; what finishes the section, in
    // the order of its blocks, is said once, in the section's own head.
    // CHANGED ON PURPOSE: read in each form, as above; beside the sections a done row says Done first.
    [above, beside] = listsOf(page.html);
    assert.ok(above.includes("Try the tool 35 min · before your session, Tue 17 Nov Next"), above);
    assert.ok(beside.includes("Try the tool Next · 35 min · before your session, Tue 17 Nov"), beside);
    assert.ok(beside.includes("Done: Read: two short pieces Done · 40 min"), beside);
    assert.ok(page.html.includes('<p class="partCloses">Leave a link and a short answer, leave a link, finish the task and write a short answer</p>'));

    // The task's own card, in its own words.
    for (const phrase of ["Task", "Name a pattern", "Link to your notes", "What did you name it, and why?", "Finish the task", "Add your link and your short answer first."]) {
      assert.ok(page.text.includes(phrase), phrase);
    }
    assert.ok(page.text.includes("Google Drive or Docs only. Set sharing to “Anyone with the link”, so it opens for Rahul, Sofia, Claudia and the admins."));
    assert.ok(page.text.includes("Rahul, Sofia, Claudia and the admins can read this, with your name. Other people in your group can’t. You can change it later."));

    // Everything handed in: section 3 done.
    await saveTask("chloe", "tk-s1", { linkUrl: DOC_LINK, text: ANSWER });
    await finish("chloe", "tk-s1");
    await finish("chloe", "tk-s2");
    await saveTask("chloe", "tk-s3", { text: "Quick." });
    await finish("chloe", "tk-s3");
    await saveLink("chloe", "lb-s1", "https://example.org/a-story");
    page = await w.weekPage("chloe", 3, ["src-s1", "src-s2"]);
    assert.match(page.text, /This week 3 of 4 sections done/);
    assert.ok(page.text.includes("Finished Tue 17 Nov"));
  });

  test("a reader who takes no part sees the tasks and no box, no count and no button", async () => {
    const page = await w.weekPage("zach", 3);
    assert.ok(page.text.includes("Name a pattern"));
    assert.ok(!page.text.includes("Finish the task"));
    assert.ok(!page.text.includes("sections done"));
    assert.ok(!page.html.includes('placeholder="Paste a link"'));
  });
});

describe("6. deletion with an account", () => {
  test("the account's tasks and link boxes go with its other rows; nobody else's", async () => {
    const { loadTs } = createLoader({
      stubs: new Map([
        ["server-only", "export {};"],
        ["firebase-admin/firestore", CASCADE_FIRESTORE_STUB],
        ["next/server", "export class NextResponse { static json(body, init) { return { body, status: (init && init.status) || 200 }; } }"],
        ["@/lib/firebase/admin", "export function getAdminDb() { throw new Error('not used here'); }\nexport function getAdminStorage() { return null; }"],
        ["@/lib/firebase/session", "export async function getCurrentUser() { return null; }"],
        ["@/lib/firebase/impersonation", "export async function assertNotImpersonating() { return null; }"],
      ]),
    });
    const { deleteAccountCascade } = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
    const row = (uid, id, kind, more) => ({ runId: "run-x", uid, weekId: "w03", weekNumber: 3, exerciseId: id, kind, ...more });
    const seed = {
      "users/leo": { uid: "leo", email: "leo@example.com" },
      "courseExerciseResponses/run-x__leo__w03__tk-1": row("leo", "tk-1", "task", { linkUrl: DOC_LINK, text: ANSWER, firstSentAt: NOW }),
      "courseExerciseResponses/run-x__leo__w03__lb-1": row("leo", "lb-1", "linkBox", { linkUrl: "https://example.org/a" }),
      "courseExerciseResponses/run-x__ada__w03__tk-1": row("ada", "tk-1", "task", { linkUrl: DOC_LINK, text: "Ada's." }),
    };
    const db = makeCascadeDb(seed);
    db.recursiveDelete = async (ref) => ref.delete();
    const summary = await deleteAccountCascade({ async deleteUser() {}, async revokeRefreshTokens() {} }, db, "leo");
    assert.equal(summary.courseExerciseResponsesDeleted, 2);
    assert.equal(db.read("courseExerciseResponses/run-x__leo__w03__tk-1"), undefined);
    assert.equal(db.read("courseExerciseResponses/run-x__leo__w03__lb-1"), undefined);
    assert.equal(db.read("courseExerciseResponses/run-x__ada__w03__tk-1").text, "Ada's.");
  });
});

describe("7. weeks stored today that are not all sections", () => {
  test("a week stored with its own This week is drawn as it always was: every row its author wrote, counted as they counted, its sections down the page", async () => {
    // CHANGED ON PURPOSE: week 2 holds sections and a This week its author wrote row by row. A This week
    // worked out from the sections put words in place of the author's and counted other rows than it
    // showed, so such a week is drawn as it always was.
    at("2026-11-08T12:00:00Z");
    const { text, html } = await w.weekPage("chloe", 2);
    const order = [
      "This week",
      "0 of 3 done",
      "Parts 1 to 3 below: two shared readings, then your pack",
      "Part 4: your forecast, the week’s written answer (200 to 300 words)",
      "About 30 minutes",
      "Your case study: a 3-minute talk on a case from your pack",
      "About 30 minutes",
      "Why this week",
      "Content note",
      "Before the session",
      // Each part headed as its author wrote it and This week's rows say it, "Part N", as before sections.
      "Part 1",
      "Part 5",
      "Your case study",
      "In the session",
      "Go further (optional)",
      "Hands-on route (optional, for coders)",
    ];
    let from = 0;
    for (const phrase of order) {
      const found = text.indexOf(phrase, from);
      assert.ok(found >= 0, `missing, or out of order: ${phrase}`);
      from = found + phrase.length;
    }
    // Nothing opens and closes, and no word count stands where a time goes.
    assert.doesNotMatch(html, /This week’s sections|class="sectionFrame"/);
    assert.match(html, /aria-label="On this page"/);
    assert.doesNotMatch(text, /200 to 300 words · send your answer/);
  });

  test("the same week with no This week of its own is drawn in sections: blocks outside them keep their place, and the case study is a row of This week", async () => {
    at("2026-11-08T12:00:00Z");
    const stored = w.world.db.read(`courseRuns/${RUN.agi}/weeks/w02`);
    w.world.db.seed(`courseRuns/${RUN.agi}/weeks/w02`, { ...stored, blocks: stored.blocks.filter((block) => block.type !== "thisWeek") });
    const { text, html } = await w.weekPage("chloe", 2);
    // Why this week, the content note and Before the session sit above the sections; In the session, Go further
    // and the hands-on route below them; nothing of them is in a section that opens and closes.
    const order = ["Why this week", "Content note", "Before the session", "Section 1", "Section 5", "Your case study", "In the session", "Go further (optional)", "Hands-on route (optional, for coders)"];
    let from = 0;
    for (const phrase of order) {
      const found = text.indexOf(phrase, from);
      assert.ok(found >= 0, `missing, or out of order: ${phrase}`);
      from = found + phrase.length;
    }
    assert.equal([...html.matchAll(/class="sectionFrame"/g)].length, 5);
    const nav = html.slice(html.indexOf('aria-label="This week’s sections"'), html.indexOf("</nav>", html.indexOf('aria-label="This week’s sections"')));
    assert.ok(nav.includes("Your case study"), "the case study at the top of the week is a row of This week");
    w.world.db.seed(`courseRuns/${RUN.agi}/weeks/w02`, stored);
  });

  test("a week with a This week of its own is never drawn in sections, wherever the block sits, so the sections page is never handed one", async () => {
    // The page reads its This week and asks `drawnInSections` of the same list of blocks, so a This week of the
    // week's own and the sections page can never meet: the page keeps no way of drawing one there.
    const ownThisWeek = { id: "tw-own", type: "thisWeek", rows: [{ type: "none", what: "Nothing to hand in", time: "None this week", note: "" }], total: "", note: [] };
    const weeks = [sectionedWeekBlocks(), ...[1, 2].map((n) => w.world.db.read(`courseRuns/${RUN.agi}/weeks/w0${n}`).blocks)];
    for (const blocks of weeks) {
      const without = blocks.filter((block) => block.type !== "thisWeek");
      assert.equal(sectionsLib.drawnInSections(without), true, "a week of sections with no This week is drawn in sections");
      for (let place = 0; place <= without.length; place += 1) {
        const withOwn = [...without.slice(0, place), ownThisWeek, ...without.slice(place)];
        assert.equal(sectionsLib.drawnInSections(withOwn), false, `a This week of its own at ${place}`);
      }
    }
    // On the page: week 2, stored with its own, draws its This week as written and no This week of sections.
    at("2026-11-08T12:00:00Z");
    const stored = await w.weekPage("chloe", 2);
    assert.doesNotMatch(stored.html, /id="block-this-week"/);
    assert.match(stored.html, /In all:/);
    // Week 3, with none, draws the This week of sections, with nothing of a stored one under it.
    const sectioned = await w.weekPage("chloe", 3);
    const box = sectioned.html.slice(sectioned.html.indexOf('id="block-this-week"'), sectioned.html.indexOf("</section>", sectioned.html.indexOf('id="block-this-week"')));
    assert.ok(box.length > 0);
    assert.doesNotMatch(box, /In all:|Nothing to do this week:/);
  });

  test("an older week, written before blocks, is drawn exactly as before: no sections", async () => {
    at("2026-11-18T09:00:00Z");
    const { text, html } = await w.weekPage("chloe", 4);
    assert.match(text, /0 of 2 done/);
    assert.doesNotMatch(html, /This week’s sections|sectionFrame/);
  });

  test("a week of blocks with no section keeps This week as written, and its page as it was", async () => {
    const blocks = [
      { id: "tw-n1", type: "thisWeek", rows: [{ type: "none", what: "Nothing to hand in", time: "None this week", note: "Come to the session" }], total: "", note: [] },
      { id: "tx-n1", type: "text", role: "why", heading: "Why this week", time: "", body: [{ type: "p", runs: [{ text: "A week of words alone." }] }] },
      { id: "is-n1", type: "inTheSession", body: [{ type: "p", runs: [{ text: "We talk it through." }] }], beforeYouCome: [] },
    ];
    w.world.db.seed(`courseRuns/${RUN.agi}/weeks/w03`, w.pastedWeekDoc(3, "Words alone", blocks));
    const { text, html } = await w.weekPage("chloe", 3);
    assert.ok(text.includes("This week Nothing to do this week: Nothing to hand in None this week Come to the session"), "This week as written");
    assert.doesNotMatch(html, /This week’s sections|sectionFrame/);
    assert.match(html, /aria-label="On this page"/);
  });

  test("a week read with no session to be due at: the sections are drawn with no due day", async () => {
    // Zach takes no part: no session, no count, the first section open.
    const { html } = await w.weekPage("zach", 3);
    assert.deepEqual([...html.matchAll(/data-open="(true|false)"/g)].map((m) => m[1]), ["true", "false", "false", "false"]);
    assert.doesNotMatch(html, /class="sectionWhen"/);
  });
});
