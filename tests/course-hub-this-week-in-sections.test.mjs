/**
 * A WEEK IN SECTIONS, AS THE OVERVIEW CARRIES IT AND THE MEMBER'S PAGES SAY
 * IT: a week with sections and no This week table of its author's own,
 * counted, dated and listed by the one reader of This week
 * (`src/lib/courses/weekBlocks/thisWeekRows.ts`) everywhere a week is.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * On the written answers world (`tests/lib/writtenAnswersWorld.mjs`): Group
 * B meets on Tuesdays at 6pm with Rahul and Sofia, Chloe, Farah and Kofi its
 * fellows, Rahul writing his own work too; Claudia leads; Zach is an admin;
 * the course's day-before time is noon. Weeks 2 and 3 are stored with a This
 * week of their own; each test that needs a week in sections takes that table
 * out (its twin), so the same week is read both ways.
 *
 *  1. THE OVERVIEW: a participant's rows are the sections with their needs,
 *     their own marks and the day each is due; the written answer's due day,
 *     the course's time and who reads it travel as for a table week; a
 *     facilitator who holds a place is read by the lead; another participant
 *     carries nothing of the first; the refused stay refused; a table week's
 *     payload is what it always was, field by field.
 *  2. THE WEEK PAGE: the due line with its day and the course's time; done,
 *     the box above the week and the line under Send ask the readings too.
 *  3. THE PROGRAMME PAGE: its card lists the sections with their lines and
 *     the week page's count; its list of weeks marks a week done only once
 *     every section is; the progress page counts the same.
 *
 * Every word in the weeks is made up.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { asAboveSections, asBesideSections, sectionListHtml } from "./lib/sectionListForms.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { BOXES, COURSE, NOW, ONE_BOX, RUN, makeWrittenAnswersWorld } from "./lib/writtenAnswersWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWrittenAnswersWorld("__thisWeekInSections");
const progress = await w.loadTs(join("lib", "courses", "weekBlocks", "progress.ts"));
const sectionsLib = await w.loadTs(join("lib", "courses", "weekBlocks", "sections.ts"));
const memberWords = await w.loadTs(join("lib", "courses", "memberPageWords.ts"));
const { takesTime } = await w.loadTs(join("lib", "courses", "weekBlocks", "model.ts"));

/** The progress page's module, loaded with only the browser's doors stood in, as its own suite loads it. */
const css = "export default new Proxy({}, { get: (_, name) => String(name) });";
const { progressRows } = await createLoader({
  stubs: [
    ["next/link", "export default function Link() { return null; }"],
    ["firebase/firestore", "export function collection() { return {}; }\nexport async function getDocs() { return { docs: [] }; }"],
    ["@/lib/firebase/client", "export function getClientDb() { return {}; }"],
    ["@/features/courses/useRunOverview", "export default function useRunOverview() { return { data: null, loading: true, error: null, reload() {} }; }"],
    ["@/features/courses/useRunProgress", "export default function useRunProgress() { return { byItemId: new Map(), loading: true, error: null }; }"],
    ["@/components/motion/PageEnter", "export default function PageEnter({ children }) { return children; }"],
    ...["./ProgressBody.module.css", "./Card.module.css", "./Chip.module.css", "./EmptyState.module.css", "./ProgressBar.module.css", "./Skeleton.module.css"].map((name) => [name, css]),
  ],
}).loadTs(join("app", "(app)", "learn", "[runId]", "progress", "ProgressBody.tsx"));

beforeEach(() => {
  w.reset();
});

const weekPath = (n) => `courseRuns/${RUN.agi}/weeks/w0${n}`;
const storedBlocks = (n) => w.world.db.read(weekPath(n)).blocks;

/** Week `n` with its This week taken out: drawn, counted and listed in sections. */
function twin(n) {
  const doc = w.world.db.read(weekPath(n));
  w.world.db.seed(weekPath(n), { ...doc, blocks: doc.blocks.filter((block) => block.type !== "thisWeek") });
}

const overview = (who) => w.call(who, w.routes.overview.GET, { runId: RUN.agi }, { course: true });
const weekOf = (body, n) => body.weeks.find((week) => week.weekNumber === n);
/** Ticks the browser holds for the person, as the progress hook hands them. */
const ticked = (...ids) => new Map(ids.map((id) => [id, { id, itemId: id, itemKind: "material", completed: true, weekNumber: 0 }]));

/** Each phrase appears, and in this order. */
function inOrder(text, phrases) {
  let from = 0;
  for (const phrase of phrases) {
    const at = text.indexOf(phrase, from);
    assert.ok(at >= 0, `missing, or out of order: "${phrase}" in ${text.slice(from, from + 400)}`);
    from = at + phrase.length;
  }
}

/** Sun 8 Nov at 10am, before Group B's week 2 due moment (noon, Mon 9 Nov). */
const BEFORE_DUE_2 = "2026-11-08T10:00:00Z";
const words = (n) => Array.from({ length: n }, () => "lamp").join(" ");

describe("1. the overview carries This week for a week in sections", () => {
  test("a participant: the sections, their needs, their own marks and due days; the answer's due day, the course's time, who reads it", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    await w.write("chloe", 2, { text: words(25) });
    const body = (await overview("chloe")).body;
    const week = weekOf(body, 2).thisWeek;
    const [diary, answer] = sectionsLib.weekSections(storedBlocks(2)).rows;
    assert.equal(week.shape, "sections");
    assert.equal(week.total, "", "no section carries its minutes and there is no Before the session");
    assert.equal(week.dayBeforeTime, "12:00");
    assert.equal(week.answersReadBy, "facilitators");
    assert.deepEqual(week.answers, [{ id: ONE_BOX.id, due: { dateKey: "2026-11-09", moved: false } }]);
    assert.deepEqual(week.rows, [
      {
        type: "task",
        what: diary.title,
        // CHANGED ON PURPOSE: a row's time is the section's time as the list says it, short wherever its
        // written time is one number of minutes (`sectionTimeWords`); the section's own words travel as written.
        time: "20 min",
        when: "before",
        whenText: "",
        label: diary.title,
        needs: diary.needs,
        written: [],
        sent: [],
        answer: null,
        packs: {},
        ready: [],
        handedIn: [],
        talk: null,
        due: { dateKey: "2026-11-10", moved: false },
        section: { number: 1, minutes: null, time: "About 20 minutes", closes: [{ kind: "readings", count: 1 }] },
      },
      {
        type: "task",
        what: answer.title,
        time: "20 to 40 words",
        when: "dayBefore",
        whenText: "",
        label: answer.title,
        needs: answer.needs,
        written: [],
        sent: [],
        answer: { words: 25, sentOn: null, feedbackFrom: null },
        packs: {},
        ready: [],
        handedIn: [],
        talk: null,
        due: { dateKey: "2026-11-09", moved: false },
        section: { number: 2, minutes: null, time: "20 to 40 words", closes: [{ kind: "answer" }] },
      },
    ]);
    // The same days the table it replaced gave its rows: before the session, and the day before.
    w.reset();
    w.at(BEFORE_DUE_2);
    const table = weekOf((await overview("chloe")).body, 2).thisWeek;
    assert.deepEqual(table.rows.map((row) => row.due), week.rows.map((row) => row.due));
    assert.deepEqual(table.answers, week.answers);
  });

  test("a facilitator who holds a place: their own answer is read by the lead, as on a table week", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    const week = weekOf((await overview("rahul")).body, 2).thisWeek;
    assert.equal(week.shape, "sections");
    assert.equal(week.answersReadBy, "lead");
    assert.deepEqual(week.answers, [{ id: ONE_BOX.id, due: { dateKey: "2026-11-09", moved: false } }]);
  });

  test("another participant's overview carries nothing of the first one's", async () => {
    twin(3);
    await w.write("chloe", 3, { boxes: { "wb-what": "Chloe's own plan for the north lamp." } }, { send: true });
    const chloe = weekOf((await overview("chloe")).body, 3).thisWeek;
    assert.deepEqual(chloe.rows[1].sent, [BOXES.id]);
    const farah = (await overview("farah")).body;
    const week = weekOf(farah, 3).thisWeek;
    assert.equal(week.shape, "sections");
    for (const row of week.rows) {
      assert.deepEqual([row.written, row.sent, row.answer, row.handedIn], [[], [], null, []]);
    }
    assert.ok(!JSON.stringify(farah).includes("north lamp"), "Farah's overview carries Chloe's words");
  });

  test("signed out, and a member not on the course: refused exactly as on a table week", async () => {
    const asTable = [(await overview(null)).status, (await overview("nobody")).status];
    twin(2);
    twin(3);
    const asSections = [(await overview(null)).status, (await overview("nobody")).status];
    assert.deepEqual(asSections, asTable);
    assert.ok(asSections.every((status) => status === 401 || status === 403), JSON.stringify(asSections));
  });

  test("a week with its own This week: the payload as it always was, field by field, every row", async () => {
    w.at(BEFORE_DUE_2);
    await w.write("chloe", 2, { text: words(25) });
    for (const who of ["chloe", "rahul", "zach"]) {
      const body = (await overview(who)).body;
      for (const n of [2, 3]) {
        const week = weekOf(body, n).thisWeek;
        const blocks = storedBlocks(n);
        const table = blocks.find((block) => block.type === "thisWeek");
        assert.deepEqual(Object.keys(week), ["total", "dayBeforeTime", "answersReadBy", "answers", "rows"], `${who}, week ${n}`);
        assert.equal(week.total, table.total);
        assert.equal(week.rows.length, table.rows.length);
        table.rows.forEach((row, index) => {
          const sent = week.rows[index];
          assert.equal(sent.type, row.type);
          if (row.type !== "task") return;
          assert.deepEqual(
            Object.keys(sent),
            ["type", "what", "time", "when", "whenText", "label", "needs", "written", "sent", "answer", "packs", "ready", "handedIn", "talk", "due"],
            `${who}, week ${n}, row ${index}: a field that was not there before`,
          );
          assert.deepEqual([sent.what, sent.time, sent.when, sent.whenText], [row.what, row.time, row.when, row.whenText]);
          assert.equal(sent.label, memberWords.taskLabelWords(progress.taskSubject(blocks, row), row.what));
          assert.deepEqual(sent.needs, progress.taskNeeds(blocks, row));
        });
      }
    }
  });
});

describe("2. the week page says what every other reader says", () => {
  test("the written answer's due line: the day and the course's time; with no time set, the end of the day", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    let page = await w.weekPage("chloe", 2);
    inOrder(page.text, ["This week", "0 of 2 sections done", "Section 2", "Due by noon, Mon 9 Nov. Rahul and Sofia read it before your session and may give feedback on it."]);
    w.world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: null });
    page = await w.weekPage("chloe", 2);
    assert.ok(page.text.includes("Due by the end of the day, Mon 9 Nov. Rahul and Sofia read it before your session and may give feedback on it."), page.text);
  });

  test("a facilitator who holds a place is told the lead reads their answer, with its day", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    const page = await w.weekPage("rahul", 2);
    inOrder(page.text, ["Due by noon, Mon 9 Nov. Claudia and admins read it and may give feedback on it.", "Once you send it, or once your session has started, Claudia and admins can read your written answer."]);
  });

  test("done asks the reading too: the answer sent with the reading unticked is not done, and the line under Send names what is left", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    await w.write("chloe", 2, { text: words(25) });
    w.ui.progress = ticked();
    let page = await w.weekPage("chloe", 2);
    // Sending it would not finish the week: the reading is left.
    assert.ok(page.text.includes("Send my answer"));
    assert.ok(!page.text.includes("Week 2 is done once it’s sent."), "the line under Send says the answer alone finishes the week");
    assert.ok(page.text.includes("Week 2 is done once it’s sent and everything else it asks for is done."), page.text);
    await w.sendAnswer("chloe", 2);
    page = await w.weekPage("chloe", 2);
    assert.ok(page.text.includes("1 of 2 sections done"), page.text);
    // Ticked, every section is done, and so is the week.
    w.ui.progress = ticked(...sectionsLib.weekSections(storedBlocks(2)).rows[0].needs.tickIds);
    page = await w.weekPage("chloe", 2);
    assert.ok(page.text.includes("2 of 2 sections done"), page.text);
  });
});

describe("3. the programme page, Home's count and the progress page count the sections", () => {
  test("the card lists every section with its line and the week page's count", async () => {
    twin(3);
    w.ui.progress = ticked();
    const home = await w.programmeHome("chloe");
    const [diary, answer] = sectionsLib.weekSections(storedBlocks(3)).rows;
    // CHANGED ON PURPOSE: the card says a section's time as the list does, short ("20 min" for "About 20 minutes").
    inOrder(home.text, ["This week", "0 of 2 sections done", diary.title, "20 min · tick the piece", answer.title, "send your answer"]);
    // A section not done carries its number in its mark, as the week page's This week does.
    assert.match(home.html, /<span class="taskMarkOpen taskMarkNumber" aria-hidden="true">1<\/span>/);
    const page = await w.weekPage("chloe", 3);
    assert.ok(page.text.includes("0 of 2 sections done"));
    // Sent: the answer's own line under its section, and the same count on both pages.
    await w.write("chloe", 3, { boxes: { "wb-what": words(5) } }, { send: true });
    const sent = await w.programmeHome("chloe");
    inOrder(sent.text, ["1 of 2 sections done", answer.title, "send your answer", "Sent Tue 17 Nov"]);
    assert.ok((await w.weekPage("chloe", 3)).text.includes("1 of 2 sections done"));
    assert.match(sent.html, /<span class="taskMarkDone" aria-hidden="true"><svg/);
  });

  test("after its session the list of weeks marks the week done only once every section is, beside the section count", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    await w.write("chloe", 2, { text: words(25) });
    await w.sendAnswer("chloe", 2);
    w.at(NOW);
    w.ui.progress = ticked();
    let home = await w.programmeHome("chloe");
    const week2 = (text) => text.slice(text.indexOf("Week 2"), text.indexOf("Week 2") + 200);
    assert.match(week2(home.text), /Not done/, `the week reads done with its reading unticked: ${week2(home.text)}`);
    assert.match(week2(home.text), /1 of 2/);
    w.ui.progress = ticked(...sectionsLib.weekSections(storedBlocks(2)).rows[0].needs.tickIds);
    home = await w.programmeHome("chloe");
    assert.match(week2(home.text), /Done/);
    assert.doesNotMatch(week2(home.text), /Not done/);
    assert.match(week2(home.text), /2 of 2/);
  });

  test("the progress page counts the sections, as the week page does", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    await w.write("chloe", 2, { text: words(25) });
    await w.sendAnswer("chloe", 2);
    w.at(NOW);
    const body = (await overview("chloe")).body;
    const reading = sectionsLib.weekSections(storedBlocks(2)).rows[0].needs.tickIds[0];
    const rows = (byItemId) => progressRows({ weeks: body.weeks, currentWeekNumber: 3, byWeek: new Map(), byItemId, joinedWeek: 1 });
    assert.deepEqual(
      [rows(new Map()).find((row) => row.weekNumber === 2)].map((row) => [row.completed, row.total]),
      [[1, 2]],
    );
    assert.deepEqual(
      [rows(new Map([[reading, { completed: true }]])).find((row) => row.weekNumber === 2)].map((row) => [row.completed, row.total]),
      [[2, 2]],
    );
  });
});

const wordsOf = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The words of the week page's rail of sections (This week's list), alone, as drawn ABOVE the sections (a
 * tablet, a phone). CHANGED ON PURPOSE: one markup now carries the rail's form beside the sections too (no
 * chip, the state first in a row's line), which `besideRailOf` reads; this reads the rail exactly as it was.
 */
function railOf(html) {
  return wordsOf(asAboveSections(sectionListHtml(html)));
}

/** The same rail as drawn BESIDE the sections (a laptop). */
const besideRailOf = (html) => wordsOf(asBesideSections(sectionListHtml(html)));

/** The words of the This week box of the same week with its own table, alone. */
function tableBoxOf(html) {
  const from = html.indexOf('class="thisWeek"');
  const to = html.indexOf("</section>", from);
  return html
    .slice(from, to)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

describe("4. the rail of sections says when each is due, in the words a table says it", () => {
  test("a participant: each section's rule with the day for their group, the day before by the course's time", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    const rail = railOf((await w.weekPage("chloe", 2)).html);
    // CHANGED ON PURPOSE: each row is its title and one line, the time and when it is due, the due line in lower
    // case after the " · "; what finishes a section is said in the section's own head instead. CHANGED ON PURPOSE
    // again: the time is short wherever it is one number of minutes ("About 20 minutes" is "20 min"); a word
    // count stays as written.
    assert.ok(rail.includes("A keeper's diary 20 min · before your session, Tue 10 Nov"), rail);
    assert.ok(rail.includes("Your lamp plan, the week’s written answer 20 to 40 words · by noon on Mon 9 Nov"), rail);
    assert.doesNotMatch(rail, /tick the piece|send your answer/);
    // Beside the sections the same lines, the first row's state first in it.
    const beside = besideRailOf((await w.weekPage("chloe", 2)).html);
    assert.ok(beside.includes("A keeper's diary Next · 20 min · before your session, Tue 10 Nov"), beside);
    assert.ok(beside.includes("Your lamp plan, the week’s written answer 20 to 40 words · by noon on Mon 9 Nov"), beside);
    // On the day itself, and with no time set on the course.
    w.at("2026-11-09T08:00:00Z");
    assert.ok(railOf((await w.weekPage("chloe", 2)).html).includes("20 to 40 words · by noon today, Mon 9 Nov"));
    w.world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: null });
    assert.ok(railOf((await w.weekPage("chloe", 2)).html).includes("20 to 40 words · by the end of today, Mon 9 Nov"));
    w.at(BEFORE_DUE_2);
    assert.ok(railOf((await w.weekPage("chloe", 2)).html).includes("20 to 40 words · by the end of Mon 9 Nov"));
    // A course's own time that is not noon, as the house says a time.
    w.world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: "17:30" });
    assert.ok(railOf((await w.weekPage("chloe", 2)).html).includes("20 to 40 words · by 5:30pm on Mon 9 Nov"));
  });

  test("the same lines as the same week's own table said them, where it covered every section", async () => {
    w.at(BEFORE_DUE_2);
    const box = tableBoxOf((await w.weekPage("chloe", 2)).html);
    for (const line of ["Before your session, Tue 10 Nov", "By noon on Mon 9 Nov"]) assert.ok(box.includes(line), `the table says: ${box}`);
    twin(2);
    const rail = railOf((await w.weekPage("chloe", 2)).html);
    // CHANGED ON PURPOSE: the same words, after the row's time and a " · ", with a lower-case first letter.
    for (const line of ["before your session, Tue 10 Nov", "by noon on Mon 9 Nov"]) assert.ok(rail.includes(line), `the rail says: ${rail}`);
  });

  test("a reader with no place and no group reads each rule with no day, never a blank", async () => {
    twin(2);
    w.at(BEFORE_DUE_2);
    const rail = railOf((await w.weekPage("zach", 2)).html);
    // CHANGED ON PURPOSE: one line, the time and the rule; what finishes each section is in its own head. And the
    // time short wherever it is one number of minutes.
    assert.ok(rail.includes("20 min · before your session"), rail);
    assert.ok(rail.includes("20 to 40 words · by noon the day before your session"), rail);
    assert.doesNotMatch(rail, /Nov/);
    // Somebody who takes no part has no state in a row: the rail beside the sections reads the same.
    assert.equal(besideRailOf((await w.weekPage("zach", 2)).html), rail);
  });
});

describe("5. This week's total on the week page, drawn", () => {
  /** Week 2 with every block that takes time given `minutes`, and no time of its own written on any section. */
  const timed = (minutes) => {
    twin(2);
    const doc = w.world.db.read(weekPath(2));
    const give = (block) => (takesTime(block) ? { ...block, minutes } : block);
    w.world.db.seed(weekPath(2), { ...doc, blocks: doc.blocks.map((block) => (block.type === "part" ? { ...block, time: "", blocks: block.blocks.map(give) } : give(block))) });
  };
  /** The head of This week, as drawn: its title, its count and its total. */
  const headOf = (html) => {
    const from = html.indexOf('class="twHead"');
    assert.ok(from >= 0, "This week is drawn");
    return html.slice(from, html.indexOf("</div>", from));
  };

  test("every section at 0 minutes: the total draws no time at all, never “0 min”", async () => {
    timed(0);
    assert.equal(sectionsLib.weekSections(storedBlocks(2)).totalMinutes, 0, "the week's minutes add up to 0");
    const head = headOf((await w.weekPage("chloe", 2)).html);
    assert.doesNotMatch(head, /twTotal/, head);
    assert.doesNotMatch(head, /\b0 ?min/, head);
  });

  test("the same week with minutes: the total is drawn, so the draw above is the one that says it", async () => {
    timed(5);
    const head = headOf((await w.weekPage("chloe", 2)).html);
    assert.match(head, /class="twTotal"[^>]*>\d+ min</, head);
  });
});
