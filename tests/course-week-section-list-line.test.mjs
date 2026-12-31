/**
 * THE LIST OF A WEEK'S SECTIONS, WHERE A SECTION'S TIME, ITS OWN DUE AND
 * DONE AFTER THE SESSION MEET.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Each row of This week's list is a section's title and ONE line: its time,
 * short, and when it is due ("25 min · before your session, Tue 17 Nov").
 * Three things decide that line and the row's mark, each in one place:
 *  - a section's TIME (`sectionTimeWords`): its blocks' minutes added up when
 *    it has them, else the time its author wrote, said the same short way
 *    when it is one simple time of a whole number of minutes, else the
 *    author's words as written. The list, the phone's section button and the
 *    programme page's card all ask it; the section's head on a laptop keeps
 *    the time the section holds, in words;
 *  - WHEN A SECTION IS DUE (`thisWeekRows`, `sectionWhen`): the section's own
 *    Due first, which every written answer in it takes at each save; only a
 *    section with none works its rule out from what it holds;
 *  - what a section NEEDS once the session has happened
 *    (`neededAfterSession`): a talk's ready mark not ticked is no longer
 *    asked for.
 *
 *  0. The short form: the seven kinds of written time a week holds, and the
 *     minutes added up from blocks, which come first.
 *  1. A section's own Due in the list's line, read from This week's one
 *     reader and never from a written answer inside it.
 *  2. A section with its own Due and a ready mark not ticked, after the
 *     session: counted without the mark, due and late by its Due, and
 *     neither rule moving the other.
 *  3. Minutes added up from blocks: one number in the list, on the phone's
 *     button, on the programme page's card and in the section's head once a
 *     save has written it.
 *
 * The world is `tests/lib/packsAndCasesWorld.mjs`: AGI Strategy in week 3,
 * Group B (Chloe, Farah, Kofi; Rahul and Sofia facilitating) meets on
 * Tuesdays at 6pm for two hours, tonight for week 3. The clock is pinned to
 * Tue 17 Nov at noon. Every word in the weeks is made up.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { NOW, RUN, blockWeekDoc, makePacksAndCasesWorld, packsSeed, textOf, weekBlocksFor } from "./lib/packsAndCasesWorld.mjs";
import { asAboveSections, asBesideSections, sectionListHtml } from "./lib/sectionListForms.mjs";

const w = await makePacksAndCasesWorld("__sectionListLine");
const sectionWords = await w.loadTs(join("lib", "courses", "weekBlocks", "sectionWords.ts"));
const sections = await w.loadTs(join("lib", "courses", "weekBlocks", "sections.ts"));
const rowsLib = await w.loadTs(join("lib", "courses", "weekBlocks", "thisWeekRows.ts"));
const progress = await w.loadTs(join("lib", "courses", "weekBlocks", "progress.ts"));
const settle = await w.loadTs(join("lib", "courses", "weekBlocks", "settle.ts"));
const due = await w.loadTs(join("lib", "courses", "weekBlocks", "due.ts"));
const workModel = await w.loadTs(join("lib", "courses", "weekWork", "model.ts"));

before(() => mock.timers.enable({ apis: ["Date"], now: NOW }));
after(() => mock.timers.reset());

/** Tue 17 Nov at 9pm: Group B's week 3 session is over. */
const AFTER = "2026-11-17T21:00:00Z";
/** Group B's week 3 session starts at 6pm London, which is 6pm UTC in November. */
const SESSION_STARTS = new Date("2026-11-17T18:00:00Z");

const full = weekBlocksFor("w3");
const blockOf = (id) => structuredClone(full.find((block) => block.id === `w3-${id}`));
const childOf = (partId, childId) => structuredClone(blockOf(partId).blocks.find((block) => block.id === `w3-${childId}`));

function seedWeek(blocks) {
  w.reset(packsSeed({ [`courseRuns/${RUN.agi}/weeks/w03`]: blockWeekDoc(3, "How sure are you, again?", blocks) }));
}

/**
 * The week page's list of sections (its rail), alone, as words, as drawn ABOVE the sections (a tablet, a
 * phone). CHANGED ON PURPOSE: one markup now carries the list's form beside the sections too (no chip, the
 * state first in a row's line), which `besideRailOf` reads; this reads the list exactly as it was.
 */
function railOf(html) {
  return textOf(asAboveSections(sectionListHtml(html)));
}

/** The same list as drawn BESIDE the sections (a laptop). */
const besideRailOf = (html) => textOf(asBesideSections(sectionListHtml(html)));

/** The words on each section's button, which a phone shows, in page order. */
const captionsOf = (html) => [...html.matchAll(/class="sectionToggleCaption">([^<]*)</g)].map((m) => m[1]);

/** The time in each section's head on a laptop ("Section 1 · About 20 minutes"), in page order. */
const headTimesOf = (html) =>
  [...html.matchAll(/<p class="partEyebrow"><span class="partNumber">[^<]*<\/span>(?:<span class="partSep"[^>]*>[^<]*<\/span><span class="mono">([^<]*)<\/span>)?<\/p>/g)].map((m) => m[1] ?? "");

/** The programme page's This week card, as words. */
function cardOf(text) {
  const from = text.indexOf("This week");
  assert.ok(from >= 0, `no This week card: ${text}`);
  return text.slice(from, text.indexOf("Open week 3", from));
}

/** Chloe's written answer in week 3, sent at `at`, as the answer's route stores one. */
function seedSent(answerId, at) {
  const when = new Date(at);
  w.world.db.seed(`courseExerciseResponses/${RUN.agi}__chloe__w03__${answerId}`, {
    runId: RUN.agi,
    uid: "chloe",
    weekId: "w03",
    weekNumber: 3,
    exerciseId: answerId,
    responseType: "text",
    text: "A made-up answer of a few words.",
    words: 7,
    firstWrittenAt: when,
    updatedAt: when,
    firstSentAt: when,
    submittedAt: when,
    reviewStatus: "pending",
  });
}

/** Group B's sessions, as the group's own calendar resolves them: Tuesdays at 6pm for two hours, from Tue 3 Nov. */
function groupBSessions() {
  return ["2026-11-03", "2026-11-10", "2026-11-17", "2026-11-24", "2026-12-01", "2026-12-08"].map((dateKey, index) => ({
    weekNumber: index + 1,
    weekId: `w0${index + 1}`,
    occurrence: 1,
    sessionKey: `w0${index + 1}`,
    slotStartKey: dateKey,
    dateKey,
    session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "", meetingUrl: null, notes: "" },
    cancelled: false,
  }));
}

// ---------------------------------------------------------------------------
// 0. The short form
// ---------------------------------------------------------------------------

describe("0. a section's time in the list is short wherever it is one number of minutes", () => {
  const row = (time, minutes = null) => ({ time, minutes });

  test("a written time that is one simple time of whole minutes is said short; anything else as its author wrote it", () => {
    const table = [
      ["About 5 minutes", "5 min"],
      ["About 25 minutes", "25 min"],
      ["About 1 hour", "1 hour"],
      ["About 50 minutes", "50 min"],
      // A word range beside the time, a range of minutes and a whole day are not one number: the author's words stand.
      ["200 to 300 words, about 30 minutes", "200 to 300 words, about 30 minutes"],
      ["A full day", "A full day"],
      ["20 to 30 minutes", "20 to 30 minutes"],
      // More of what an author writes: the same rule.
      ["About 1 hour 30 minutes", "1 hour 30 min"],
      ["45 mins", "45 min"],
      ["half an hour", "30 min"],
      ["30 minutes reading, 15 minutes writing", "30 minutes reading, 15 minutes writing"],
      ["An hour or more", "An hour or more"],
      ["About 70 minutes, plus your forecast", "About 70 minutes, plus your forecast"],
      ["Ten minutes", "Ten minutes"],
      ["", ""],
    ];
    for (const [written, said] of table) assert.equal(sectionWords.sectionTimeWords(row(written)), said, written);
  });

  test("minutes added up from a section's blocks come first, whatever its written time says", () => {
    assert.equal(sectionWords.sectionTimeWords(row("About 30 minutes", 25)), "25 min");
    assert.equal(sectionWords.sectionTimeWords(row("200 to 300 words, about 30 minutes", 45)), "45 min");
    assert.equal(sectionWords.sectionTimeWords(row("", 110)), "1 hour 50 min");
    // CHANGED ON PURPOSE: a section adding up to 0 says no time at all, never "0 min" (the minutes still come first).
    assert.equal(sectionWords.sectionTimeWords(row("A full day", 0)), "");
  });

  test("the list, the phone's section button and the programme page's card say one short form; the laptop head keeps the words", async () => {
    // Section 1 written "About 20 minutes", section 2 (the pack) "20 to 30 minutes", section 3 "About 30 minutes".
    seedWeek([blockOf("pt-1"), blockOf("pt-3"), blockOf("pt-4")]);
    const page = await w.weekPage("chloe", 3);
    const rail = railOf(page.html);
    assert.ok(rail.includes("Start with a base rate 20 min · before your session, Tue 17 Nov"), rail);
    assert.ok(rail.includes("Your pack 20 to 30 minutes · before your session, Tue 17 Nov"), rail);
    assert.ok(rail.includes("Your forecast, the week’s written answer 30 min · by the end of Mon 16 Nov"), rail);
    // Beside the sections the same short form, after the state where a row has one (the first, next to do).
    const beside = besideRailOf(page.html);
    assert.ok(beside.includes("Start with a base rate Next · 20 min · before your session, Tue 17 Nov"), beside);
    assert.ok(beside.includes("Your pack 20 to 30 minutes · before your session, Tue 17 Nov"), beside);
    assert.ok(beside.includes("Your forecast, the week’s written answer 30 min · by the end of Mon 16 Nov"), beside);
    assert.deepEqual(captionsOf(page.html), ["20 min", "20 to 30 minutes", "30 min"]);
    assert.deepEqual(headTimesOf(page.html), ["About 20 minutes", "20 to 30 minutes", "About 30 minutes"]);
    const card = cardOf((await w.programmeHome("chloe")).text);
    assert.ok(card.includes("Start with a base rate 20 min · tick both pieces and write a sentence or two"), card);
    assert.ok(card.includes("Your pack 20 to 30 minutes · tick your pick’s reading"), card);
    assert.ok(card.includes("Your forecast, the week’s written answer 30 min · send your answer"), card);
  });
});

// ---------------------------------------------------------------------------
// 1. A section's own Due in the list's line
// ---------------------------------------------------------------------------

describe("1. the list's line says a section's own Due, read from This week's one reader, never from its written answer", () => {
  /** The written answer's section with a Due of its own, its answer stored with another rule ("by the end of the day before"). */
  const ownDue = (when) => ({ ...blockOf("pt-4"), due: when });

  test("a section due before the session whose answer says the day before: the list, This week's rows and the overview say the section's", async () => {
    const blocks = [blockOf("pt-1"), ownDue("before")];
    assert.equal(blocks[1].blocks[0].due, "dayBefore", "the answer inside says another rule than its section");
    seedWeek(blocks);
    const page = await w.weekPage("chloe", 3);
    const rail = railOf(page.html);
    // `dueLineOf` takes the row's rule from `thisWeekRows` (the section's Due first) and its day from the
    // overview's row for it, which the overview works out from the same reader.
    assert.ok(rail.includes("Your forecast, the week’s written answer 30 min · before your session, Tue 17 Nov"), rail);
    assert.doesNotMatch(rail, /Mon 16 Nov/);
    assert.equal(rowsLib.thisWeekRows(blocks).rows[1].when, "before");
    const overview = (await w.overview("chloe")).body;
    const row = overview.weeks.find((week) => week.weekNumber === 3).thisWeek.rows[1];
    assert.equal(row.when, "before");
    assert.equal(row.due.dateKey, "2026-11-17");
  });

  test("with the section's Due taken off, the same answer's rule is the line's: the Due, not the answer, decided it above", async () => {
    seedWeek([blockOf("pt-1"), blockOf("pt-4")]);
    const rail = railOf((await w.weekPage("chloe", 3)).html);
    assert.ok(rail.includes("Your forecast, the week’s written answer 30 min · by the end of Mon 16 Nov"), rail);
  });

  test("once saved, the answer takes its section's Due, so the answer's own line and the list say one rule", async () => {
    const settled = settle.settleWeekBlocks([blockOf("pt-1"), ownDue("before")], null);
    assert.equal(settled[1].blocks[0].due, "before");
    seedWeek(settled);
    const page = await w.weekPage("chloe", 3);
    assert.ok(railOf(page.html).includes("30 min · before your session, Tue 17 Nov"));
    assert.doesNotMatch(page.text, /Due by the end of the day, Mon 16 Nov/);
    assert.match(page.text, /Your answer 0 words · 200 to 300 Due before your session, Tue 17 Nov/);
  });
});

// ---------------------------------------------------------------------------
// 2. Its own Due and a ready mark not ticked, after the session
// ---------------------------------------------------------------------------

describe("2. a section with its own Due and a ready mark not ticked: counted without the mark after the session, due and late by its Due", () => {
  /** A section due by the end of the day before, holding the written answer (stored "before the session") and the 2-minute pitch. */
  function writeAndPitch() {
    return {
      id: "w3-pt-9",
      type: "part",
      title: "Write and pitch",
      time: "About 30 minutes",
      framing: [],
      due: "dayBefore",
      blocks: [{ ...childOf("pt-4", "wa-1"), due: "before" }, childOf("pt-5", "cs-2")],
    };
  }
  const SENT_AT = "2026-11-17T10:00:00Z";

  beforeEach(() => {
    seedWeek(settle.settleWeekBlocks([writeAndPitch()], null));
    seedSent("w3-wa-1", SENT_AT);
  });

  test("what each rule decides, alone: the Due never changes what a section needs, and the rule for after the session takes only the mark", () => {
    const section = writeAndPitch();
    const { due: _taken, ...noDue } = section;
    assert.deepEqual(progress.partNeeds(section), progress.partNeeds(noDue), "a Due adds and takes nothing a section needs");
    const settled = settle.settleWeekBlocks([section], null);
    const [entry] = rowsLib.thisWeekRows(settled).rows;
    assert.equal(entry.when, "dayBefore", "due by its own Due, not at the session as a talk alone would make it");
    const after = progress.neededAfterSession(entry.needs, true, () => false);
    assert.deepEqual(after.talkIds, [], "after the session the mark not ticked is no longer asked for");
    assert.deepEqual(after.answerIds, ["w3-wa-1"], "the answer still is");
    assert.equal(progress.isCounted(after), true);
  });

  test("late by its Due: the answer takes the section's rule at the save, and sent the morning of the session it is after its deadline", () => {
    const [part] = settle.settleWeekBlocks([writeAndPitch()], null);
    const answer = part.blocks[0];
    assert.equal(answer.due, "dayBefore");
    const sentAt = new Date(SENT_AT);
    const deadline = due.dueMoment(groupBSessions(), 3, answer.due);
    assert.equal(deadline.at.toISOString(), "2026-11-17T00:00:00.000Z");
    assert.equal(due.isLate(sentAt, deadline), true);
    assert.equal(workModel.afterItsDeadline(sentAt, deadline.at, { at: SESSION_STARTS, by: "session" }), true);
    // By the rule the answer was stored with before the save, the same send was in time.
    assert.equal(due.isLate(sentAt, due.dueMoment(groupBSessions(), 3, "before")), false);
  });

  test("on the page: before the session the mark is still asked for; after it the row is Done on its answer, due by its Due all along", async () => {
    const beforeRail = railOf((await w.weekPage("chloe", 3)).html);
    assert.ok(beforeRail.includes("0 of 1 section done"), beforeRail);
    assert.ok(beforeRail.includes("Write and pitch 30 min · by the end of Mon 16 Nov"), beforeRail);
    assert.ok(beforeRail.includes("Not ready yet"), beforeRail);
    // Beside the sections: the row is next, said first in its line.
    assert.ok(besideRailOf((await w.weekPage("chloe", 3)).html).includes("Write and pitch Next · 30 min · by the end of Mon 16 Nov"));
    w.at(AFTER);
    const page = await w.weekPage("chloe", 3);
    const rail = railOf(page.html);
    assert.ok(rail.includes("1 of 1 section done"), rail);
    assert.ok(rail.includes("Done: Write and pitch 30 min · by the end of Mon 16 Nov"), rail);
    assert.ok(!rail.includes("Not ready yet"), rail);
    // Beside the sections a done row says so first, and its time, as the section's own button does.
    const beside = besideRailOf(page.html);
    assert.ok(beside.includes("Done: Write and pitch Done · 30 min"), beside);
    assert.ok(!beside.includes("Not ready yet"), beside);
    // The pitch's control is still the person's to press.
    assert.match(page.text, /Ready for my pitch/);
    const row = (await w.overview("chloe")).body.weeks.find((week) => week.weekNumber === 3).thisWeek.rows[0];
    assert.equal(row.when, "dayBefore");
    assert.equal(row.due.dateKey, "2026-11-16");
  });
});

// ---------------------------------------------------------------------------
// 3. Minutes added up from blocks
// ---------------------------------------------------------------------------

describe("3. minutes added up from a section's blocks: one number in the list, on the button, on the card and in the head", () => {
  /** Section 1 with every block that takes time numbered: 15 + 5 + 5 = 25 minutes, written "About 20 minutes" before. */
  function numbered() {
    const part = blockOf("pt-1");
    const minutes = { "w3-src-1": 15, "w3-src-7": 5, "w3-rs-1": 5 };
    return { ...part, blocks: part.blocks.map((block) => ({ ...block, minutes: minutes[block.id] })) };
  }

  test("a save that sets the minutes writes the section's words from their sum, and every place says 25", async () => {
    const stored = [blockOf("pt-1")];
    const settled = settle.settleWeekBlocks([numbered()], stored);
    assert.equal(sections.minutesOf(settled[0]), 25);
    assert.equal(settled[0].time, "About 25 minutes");
    seedWeek(settled);
    const page = await w.weekPage("chloe", 3);
    assert.ok(railOf(page.html).includes("Start with a base rate 25 min · before your session, Tue 17 Nov"));
    assert.ok(besideRailOf(page.html).includes("Start with a base rate Next · 25 min · before your session, Tue 17 Nov"));
    assert.deepEqual(captionsOf(page.html), ["25 min"]);
    assert.deepEqual(headTimesOf(page.html), ["About 25 minutes"]);
    const card = cardOf((await w.programmeHome("chloe")).text);
    assert.ok(card.includes("Start with a base rate 25 min · tick both pieces and write a sentence or two"), card);
  });

  test("the sum, not the written time, is the list's: before any save has written it the list already says 25", async () => {
    seedWeek([numbered()]);
    const page = await w.weekPage("chloe", 3);
    assert.ok(railOf(page.html).includes("Start with a base rate 25 min · before your session, Tue 17 Nov"));
    assert.ok(besideRailOf(page.html).includes("Start with a base rate Next · 25 min · before your session, Tue 17 Nov"));
    assert.deepEqual(captionsOf(page.html), ["25 min"]);
  });
});
