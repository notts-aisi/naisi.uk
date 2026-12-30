/**
 * THE WEEK EDITOR: an intake's lead opens a week from "Edit" on the intake's
 * Weeks tab, retitles a section in place, saves, reads "Saved at", reloads,
 * and finds the new title stored; then types again and presses the browser's
 * Back, is asked first, stays, and finds the typing kept. Then, on a second
 * page, the lead sees the same week as a participant: its list of sections
 * draws one form of each row, the one for the width, with the site's own
 * stylesheet, and a screen reader is given each row's line once. Back on the
 * editor, the lead sets section 1's Due in This week's panel, a reading's
 * minutes and its note (typed through the words slot) in its panel and a
 * second question on the reflection typed in place, saves, and after a reload
 * finds the note drawn again; types a section's opening words, makes one of
 * them bold and a link from the text toolbar, and saves; types a title of its
 * own into section 1, adds a section from the rail, titles it, moves it up
 * with its menu, takes a reading out with its block's menu, and saves; and
 * finds each stored as it was set. Each of those steps
 * stands on what it finds on the page and what it sets up itself, never on a
 * title another step typed. Then, on a week and a page of its own (the week
 * put back as it found it), the lead sets a task's Fewest words and a written
 * answer's Most words in their panels, saves, and sees the week as a
 * participant say each range. Back on the journey's page, the lead presses
 * See it as with nothing typed and goes Back in the browser, which closes the
 * view and stays in the editor; types the week's title, presses See it as
 * again and goes Back, which closes the view and asks nothing, and a second
 * Back asks "Leave without saving?" (Keep editing); reads the typed title in
 * the week drawn as a participant sees it in a modal view that Tab and
 * Shift+Tab never leave for the editor, closes it with Escape and then with
 * Back to editing (the focus back on the press each time), finds the typing
 * still there and nothing saved, and types the title back. On a week and a page of its own (the week put back as it found
 * it), the lead pastes a Google Doc's words holding three headings into a text, reads the line that says what was
 * kept and left out, sees each heading made a text of its own, presses Ctrl or Cmd+Z and finds the week as it was
 * and nothing stored, presses redo and finds none of the paste back, pastes again and takes it back with the
 * line's Undo, pastes a last time and saves, and finds the texts stored as a week's own words. Last, a step that stands alone (a week and a
 * page of its own, the week put back as it found it): Mark as ready off while
 * the week lacks minutes, then, with its minutes written on the stored week
 * and the page read again, the week marked ready, which publishes it.
 *
 * The seeded lead leads the Policy Fellowship's intake, whose run the seed
 * makes with a plan of two weeks and no week written. This spec writes week 1
 * of that run, in two sections, before it opens the tab: no other spec reads
 * that run's weeks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INTAKE, RUN, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { seedDb } from "../../scripts/e2e/emulators/seed.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { PEOPLE, openSiteBrowser, recorderFor, signInAs, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const WAIT = 30_000;
const WEEKS = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.policy}/weeks`;
const EDITOR = `/edit/${RUN.policy}/weeks/w01`;
/**
 * The week's lock, taken by the page once it is live. On a full load the editor's frame draws only its loading
 * line until sign-in has answered, so this is the sign that the page has signed in, drawn its fields and taken
 * the week: typing from then on reaches the page's own store.
 */
const LOCK = `/api/courses/runs/${RUN.policy}/weeks/w01/lock`;
/** The one route that stores Ready, pressed from the top bar. */
const READY = `/api/courses/runs/${RUN.policy}/weeks/w01/ready`;
/** The route See it as asks, in the top bar, with the week as typed: it reads and writes nothing. */
const SEE_AS_TYPED = `/api/courses/runs/${RUN.policy}/weeks/w01/see-as`;
/** A week title typed and never saved, read in See it as. */
const SEEN_TYPED = "A week title typed and seen as a participant";
const WEEK_PATH = `courseRuns/${RUN.policy}/weeks/w01`;
/** The same week as a participant reads it, seen by its lead. */
const SEE_AS_WEEK = `/see-as/${RUN.policy}/participant/weeks/1`;
const SECTIONS_NAV = 'nav[aria-label="This week’s sections"]';
const SECTION = "Two short readings";
const RETITLED = "Two short readings, slowly";
const TYPED_AGAIN = "Two short readings, then a third";
const SECOND_QUESTION = "What would you check first?";
const LINKED = "https://example.org/both";
const ADDED = "A section added on the page";
/** The label of a reading's note in its panel, the one line typed through the words slot. */
const NOTE_FIELD = "A note under it";
const NOTE = "Skim the second half";
/** The title the moves step types into section 1 itself, not saved before its own Save. */
const MOVED_ROUND = "Two short readings, one taken out";
const TASK_TITLE = "A made-up line to write";
const ANSWER_PROMPT = "Say why a made-up check could fail";

/** The Google Doc's clipboard, as the paste step pastes it: made by hand, with made-up words. */
const GOOGLE_DOC = readFileSync(new URL("../fixtures/paste/google-docs.html", import.meta.url), "utf8");
/** The heading of the text the paste step pastes into, which names its words. */
const PASTE_INTO = "A text to paste into";
/** The line under the words after that paste. */
const PASTED_LINE = "Pasted from a Google Doc. Kept: 3 headings, each as a text of its own; 2 lists; 4 links. Left out: 2 pictures.";
/** The headings of that Google Doc, each a text of its own after the paste. */
const PASTED_HEADINGS = ["A first heading", "A second heading", "A third heading"];

const run = (text) => ({ text });
const p = (text) => ({ type: "p", runs: [run(text)] });
const source = (id, title, url) => ({ id, type: "source", kind: "read", lead: "", title, url, by: "", date: "", time: "", compute: "", note: [] });

/** Week 1, in sections, as the reader of weeks stores one: made-up words throughout. */
function weekOne() {
  return {
    weekNumber: 1,
    title: "A first made-up week",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: false,
    blocks: [
      { id: "tx-ed1", type: "text", role: "why", heading: "Why this week", time: "", body: [p("A made-up week for the editor's spec.")] },
      {
        id: "pt-ed1",
        type: "part",
        title: SECTION,
        time: "",
        framing: [],
        blocks: [source("src-ed1", "A first made-up piece", "https://example.com/first"), source("src-ed2", "A second made-up piece", "https://example.org/second")],
      },
      {
        id: "pt-ed2",
        type: "part",
        title: "Think it over",
        time: "",
        framing: [],
        blocks: [{ id: "rs-ed1", type: "reflection", prompts: [{ id: "rp-ed1", text: "What would change your mind?" }] }],
      },
    ],
  };
}

/** A week of one section with one reading that takes time, its minutes given or not: the Ready step's own week. */
function readyWeek(minutes) {
  return {
    ...weekOne(),
    title: "A made-up week to mark ready",
    blocks: [
      {
        id: "pt-rd1",
        type: "part",
        title: "One short reading",
        time: "",
        framing: [],
        blocks: [{ ...source("src-rd1", "A made-up piece to read", "https://example.com/ready"), minutes }],
      },
    ],
  };
}

/** A week of one section holding a task with a short answer and a written answer in one box, neither with a range: the word step's own week. */
function wordsWeek() {
  return {
    ...weekOne(),
    title: "A made-up week with words to write",
    blocks: [
      {
        id: "pt-wd1",
        type: "part",
        title: "Write it down",
        time: "",
        framing: [],
        blocks: [
          { id: "tk-wd1", type: "task", title: TASK_TITLE, what: [p("Write one made-up line.")], closes: "answer", linkLabel: "", question: "What did you notice?", answerWords: null, driveOnly: false, minutes: 5 },
          { id: "wa-wd1", type: "writtenAnswer", prompt: [p(ANSWER_PROMPT)], boxes: [], guidance: [], words: null, due: "before" },
        ],
      },
    ],
  };
}

/** A week of a text with a heading and a section after it: the paste step's own week. */
function pasteWeek() {
  return {
    ...weekOne(),
    title: "A made-up week to paste into",
    blocks: [
      { id: "tx-ps1", type: "text", role: "section", heading: PASTE_INTO, time: "", body: [p("Words already here.")] },
      { id: "pt-ps1", type: "part", title: "One short reading", time: "", framing: [], blocks: [source("src-ps1", "A made-up piece to read", "https://example.com/paste")] },
    ],
  };
}

/**
 * Holds until the text editor has taken the words chosen from the keyboard: its own choice, read from the editor
 * its element carries, is exactly those words (it reads the page's choice after each key that moves it). A press
 * on the toolbar before then acts on the choice as it was.
 */
const wordsChosen = async (page, field, words) =>
  page.waitForFunction(
    ([el, want]) => {
      const state = el.editor?.state;
      return Boolean(state && state.doc.textBetween(state.selection.from, state.selection.to) === want);
    },
    [await field.elementHandle(), words],
    { timeout: WAIT },
  );

/**
 * Holds until the text editor has taken the caret put at the end of a field's words through the page (it reads
 * the page's caret after the event that moved it): its own caret, read from the editor its element carries.
 */
const caretTaken = async (page, field) =>
  page.waitForFunction(
    (el) => {
      const state = el.editor?.state;
      return Boolean(state && state.selection.empty && state.selection.from === state.selection.constructor.atEnd(state.doc).from);
    },
    await field.elementHandle(),
    { timeout: WAIT },
  );

/** The caret at the end of a field's words, whatever the platform's keys for it. */
const caretAtEnd = (field) =>
  field.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const chosen = window.getSelection();
    chosen.removeAllRanges();
    chosen.addRange(range);
  });

/** A paste of some HTML into a field, as the browser hands one to the page: a clipboard holding the HTML and its words. */
const pasteHtml = (field, html) =>
  field.evaluate((el, given) => {
    const data = new DataTransfer();
    data.setData("text/html", given);
    data.setData("text/plain", "Words copied from a document");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, html);

const sectionTitle = (page) => page.getByRole("textbox", { name: "Section 1’s title" });

/**
 * Each row of the list of sections as the browser draws it: the computed display of the line drawn above the
 * sections, of the line with the state first drawn beside them, and of the chip (each listed only when the row
 * has a state), and the words of the one line it draws.
 */
const rowsAsDrawn = (view) =>
  view.locator(SECTIONS_NAV).evaluate((nav) =>
    [...nav.querySelectorAll("li > button")].map((row) => {
      const displays = (part) => [...row.querySelectorAll(`[class*="${part}"]`)].map((el) => getComputedStyle(el).display);
      const lines = [...row.querySelectorAll('[class*="taskMeta"]')].filter((el) => getComputedStyle(el).display !== "none");
      return { above: displays("sectionLineAbove"), beside: displays("sectionLineBeside"), chip: displays("sectionChip"), lines: lines.map((el) => el.textContent) };
    }),
  );

/** Each row's name to a screen reader, from the browser's own tree of the list. */
const rowNames = async (view) => [...(await view.locator(SECTIONS_NAV).ariaSnapshot()).matchAll(/button "((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);

test("editor: the intake's lead opens a week from Edit, retitles a section, saves, and finds it after a reload", async (t) => {
  await seedDb().doc(WEEK_PATH).set(weekOne());
  const { browser, context, page } = await openSiteBrowser();
  const recorder = recorderFor("editor", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await signInAs(page, PEOPLE.lead);

    await step(STEPS.editor[0], async () => {
      await page.goto(`${origin}${WEEKS}`, { waitUntil: "domcontentloaded" });
      const taken = page.waitForResponse((res) => new URL(res.url()).pathname === LOCK && res.request().method() === "POST", { timeout: WAIT });
      await page.getByRole("link", { name: "Edit week 1", exact: true }).click();
      await page.waitForURL((url) => url.pathname === EDITOR, { timeout: WAIT });
      assert.equal((await taken).status(), 200, "the page takes the week as it opens");
      await sectionTitle(page).waitFor({ timeout: WAIT });
      assert.equal(await sectionTitle(page).inputValue(), SECTION);
      await page.getByRole("navigation", { name: "What is in week 1" }).waitFor({ timeout: WAIT });
      // A page of its own: no site menu round it.
      assert.equal(await page.getByRole("complementary", { name: "Primary" }).count(), 0);
    });

    await step(STEPS.editor[1], async () => {
      await sectionTitle(page).fill(RETITLED);
      await page.getByText("Not saved yet", { exact: true }).waitFor({ timeout: WAIT });
      const stillStored = (await seedDb().doc(WEEK_PATH).get()).data();
      assert.equal(stillStored.blocks.find((block) => block.id === "pt-ed1").title, SECTION, "nothing typed is stored before Save");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText(/^Saved at \d{1,2}(:\d\d)?(am|pm)$/).waitFor({ timeout: WAIT });
      const stored = (await seedDb().doc(WEEK_PATH).get()).data();
      assert.equal(stored.blocks.find((block) => block.id === "pt-ed1").title, RETITLED);
    });

    await step(STEPS.editor[2], async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await sectionTitle(page).waitFor({ timeout: WAIT });
      assert.equal(await sectionTitle(page).inputValue(), RETITLED);
    });

    await step(STEPS.editor[3], async () => {
      // The field is drawn only once the page has signed in (the step above waited for it), so typing reaches the page's store.
      await sectionTitle(page).fill(TYPED_AGAIN);
      await page.getByText("Not saved yet", { exact: true }).waitFor({ timeout: WAIT });
      await page.goBack();
      // The one dialog on the page, picked out by what it is; its name is read once it is open.
      const asked = page.getByRole("dialog");
      await asked.waitFor({ timeout: WAIT });
      assert.equal(await asked.getAttribute("aria-label"), "Leave without saving?");
      await asked.getByRole("button", { name: "Keep editing", exact: true }).click();
      await asked.waitFor({ state: "hidden", timeout: WAIT });
      assert.equal(new URL(page.url()).pathname, EDITOR, "still on the editor");
      assert.equal(await sectionTitle(page).inputValue(), TYPED_AGAIN, "the typing is kept");
      const stored = (await seedDb().doc(WEEK_PATH).get()).data();
      assert.equal(stored.blocks.find((block) => block.id === "pt-ed1").title, RETITLED, "and nothing typed is stored");
    });

    await step(STEPS.editor[4], async () => {
      // A second page in the same signed-in browser, so the editor's typing (and its question on leaving) is left as it is.
      const view = await context.newPage();
      try {
        for (const [size, beside] of [[{ width: 1440, height: 900 }, true], [{ width: 390, height: 844 }, false]]) {
          await view.setViewportSize(size);
          await view.goto(`${origin}${SEE_AS_WEEK}`, { waitUntil: "domcontentloaded" });
          await view.locator(`${SECTIONS_NAV}:not([aria-busy="true"])`).waitFor({ timeout: WAIT });
          const rows = await rowsAsDrawn(view);
          const where = `${size.width}px: ${JSON.stringify(rows)}`;
          assert.equal(rows.length, 2, where);
          // The first section is the one to do next: it carries both forms, and the width picks one.
          assert.deepEqual([rows[0].above.length, rows[0].beside.length, rows[0].chip.length], [1, 1, 1], where);
          for (const row of rows) {
            for (const display of beside ? [...row.above, ...row.chip] : row.beside) assert.equal(display, "none", where);
            for (const display of beside ? row.beside : [...row.above, ...row.chip]) assert.notEqual(display, "none", where);
            assert.equal(row.lines.length, 1, `one line drawn in each row: ${where}`);
          }
          // A screen reader is given each row's line once, and the next row's state once, in the form on screen.
          const names = await rowNames(view);
          assert.equal(names.length, 2, names.join(" | "));
          names.forEach((name, at) => assert.equal(name.split(rows[at].lines[0]).length - 1, 1, `${size.width}px reads "${rows[at].lines[0]}" other than once: ${name}`));
          assert.equal(names[0].split("Next").length - 1, 1, names[0]);
          assert.equal(rows[0].lines[0].startsWith("Next · "), beside, where);
          assert.equal(names[0].endsWith(" Next"), !beside, names[0]);
        }
      } finally {
        await view.close();
      }
    });

    await step(STEPS.editor[5], async () => {
      const rail = page.getByRole("navigation", { name: "What is in week 1" });
      const panel = page.getByRole("complementary", { name: "Settings" });
      // This week's panel: section 1's Due, named by its number and its title as typed (read off the page here, so
      // the step stands on whatever title it finds).
      const title = await sectionTitle(page).inputValue();
      await rail.getByRole("button", { name: /^This week/ }).click();
      const due = panel.getByRole("radiogroup", { name: `1. ${title}` });
      await due.waitFor({ timeout: WAIT });
      await due.getByRole("radio", { name: "At the session" }).click();
      assert.equal(await due.getByRole("radio", { name: "At the session" }).getAttribute("aria-checked"), "true");
      // A reading's minutes, in its panel.
      await rail.getByRole("button", { name: /A first made-up piece/ }).click();
      const minutes = panel.getByLabel("Minutes", { exact: true });
      await minutes.waitFor({ timeout: WAIT });
      await minutes.fill("20");
      // Its note, one line typed through the words slot itself in the panel.
      const note = panel.getByRole("textbox", { name: NOTE_FIELD, exact: true });
      await note.click();
      await page.keyboard.type(NOTE);
      await note.filter({ hasText: NOTE }).waitFor({ timeout: WAIT });
      // A second question on the reflection, typed where a participant reads it.
      await rail.getByRole("button", { name: /What would change your mind/ }).click();
      await panel.getByRole("radiogroup", { name: "Questions" }).getByRole("radio", { name: "Two" }).click();
      const second = page.getByRole("textbox", { name: "Reflection question 2" });
      await second.waitFor({ timeout: WAIT });
      await second.fill(SECOND_QUESTION);
      const before = (await seedDb().doc(WEEK_PATH).get()).data();
      assert.equal(before.blocks.find((block) => block.id === "pt-ed1").due ?? null, null, "nothing set is stored before Save");
      assert.deepEqual(before.blocks.find((block) => block.id === "pt-ed1").blocks.find((block) => block.id === "src-ed1").note, [], "nor the note");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText(/^Saved at \d{1,2}(:\d\d)?(am|pm)$/).waitFor({ timeout: WAIT });
      const stored = (await seedDb().doc(WEEK_PATH).get()).data();
      const section = stored.blocks.find((block) => block.id === "pt-ed1");
      assert.equal(section.due, "atSession");
      const reading = section.blocks.find((block) => block.id === "src-ed1");
      assert.equal(reading.minutes, 20);
      assert.equal(reading.time, "About 20 minutes", "the time in words the Save writes from the minutes");
      assert.deepEqual(reading.note, [{ text: NOTE }], "the note stored as one line of the week's own words");
      const reflection = stored.blocks.find((block) => block.id === "pt-ed2").blocks.find((block) => block.id === "rs-ed1");
      assert.deepEqual(
        reflection.prompts.map((prompt) => prompt.text),
        ["What would change your mind?", SECOND_QUESTION],
      );
      assert.equal(reflection.prompts[0].id, "rp-ed1", "the first question keeps its id");
      // After a reload the note is drawn under the reading on the page, and read back into its field in the panel.
      await page.reload({ waitUntil: "domcontentloaded" });
      await sectionTitle(page).waitFor({ timeout: WAIT });
      await page.locator("#editor-block-src-ed1").getByText(NOTE, { exact: true }).waitFor({ timeout: WAIT });
      await rail.getByRole("button", { name: /A first made-up piece/ }).click();
      await panel.getByRole("textbox", { name: NOTE_FIELD, exact: true }).filter({ hasText: NOTE }).waitFor({ timeout: WAIT });
    });

    await step(STEPS.editor[6], async () => {
      // Section 1's opening words: nothing written yet, typed where they stand.
      const framing = page.getByRole("textbox", { name: "Section 1’s opening words" });
      await framing.waitFor({ timeout: WAIT });
      await framing.click();
      await page.keyboard.type("Read both");
      for (let i = 0; i < "both".length; i += 1) await page.keyboard.press("Shift+ArrowLeft");
      // The text toolbar over the words being typed: a press keeps the words chosen.
      const toolbar = page.getByRole("toolbar", { name: "Text" });
      await wordsChosen(page, framing, "both");
      await toolbar.getByRole("button", { name: "Bold", exact: true }).click();
      await framing.locator("strong", { hasText: "both" }).waitFor({ timeout: WAIT });
      await toolbar.getByRole("button", { name: "Link", exact: true }).click();
      const link = page.getByRole("dialog", { name: "Link" });
      await link.waitFor({ timeout: WAIT });
      await link.getByRole("textbox", { name: "Link" }).fill(LINKED);
      await page.keyboard.press("Enter");
      // The words carry the link once it is set (the box closes with it).
      await framing.locator(`a[href="${LINKED}"]`).waitFor({ timeout: WAIT });
      const before = (await seedDb().doc(WEEK_PATH).get()).data();
      assert.deepEqual(before.blocks.find((block) => block.id === "pt-ed1").framing, [], "nothing typed is stored before Save");
      const saved = page.waitForResponse((res) => new URL(res.url()).pathname.endsWith("/weeks/w01/save") && res.request().method() === "PUT", { timeout: WAIT });
      await page.getByRole("button", { name: "Save", exact: true }).click();
      assert.equal((await saved).status(), 200);
      const stored = (await seedDb().doc(WEEK_PATH).get()).data();
      assert.deepEqual(stored.blocks.find((block) => block.id === "pt-ed1").framing, [
        { type: "p", runs: [{ text: "Read " }, { text: "both", bold: true, href: LINKED }] },
      ]);
      // After a reload the words read with their marks, as the member's page draws them.
      await page.reload({ waitUntil: "domcontentloaded" });
      const again = page.getByRole("textbox", { name: "Section 1’s opening words" });
      await again.waitFor({ timeout: WAIT });
      await again.locator("strong", { hasText: "both" }).waitFor({ timeout: WAIT });
      assert.equal(await again.locator(`a[href="${LINKED}"]`).count(), 1);
    });

    await step(STEPS.editor[7], async () => {
      // A title of this step's own typed into section 1 and not saved: the Save of the moves below carries it too.
      // The seeded week's two sections and its second reading are what it moves round.
      await sectionTitle(page).fill(MOVED_ROUND);
      await page.getByText("Not saved yet", { exact: true }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: "Add a section", exact: true }).click();
      const added = page.getByRole("textbox", { name: "Section 3’s title" });
      await added.waitFor({ timeout: WAIT });
      await added.fill(ADDED);
      // The new section is chosen, so its menu is the one shown.
      await page.getByRole("button", { name: "More for this section", exact: true }).click();
      await page.getByRole("button", { name: "Move up", exact: true }).click();
      assert.equal(await page.getByRole("textbox", { name: "Section 2’s title" }).inputValue(), ADDED, "moved up among the sections");
      // A reading is chosen from the keyboard, by the press its frame holds (a click on the card could land on its link); its menu takes it out.
      await page.getByRole("button", { name: "Choose Reading: A second made-up piece", exact: true }).press("Enter");
      await page.getByRole("button", { name: "More for this block", exact: true }).click();
      await page.getByRole("button", { name: "Remove", exact: true }).click();
      // Gone from the page, found by its frame's own id (the block's id in it), which no press changes.
      await page.locator("#editor-block-src-ed2").waitFor({ state: "detached", timeout: WAIT });
      const before = (await seedDb().doc(WEEK_PATH).get()).data();
      assert.equal(before.blocks.filter((block) => block.type === "part").length, 2, "nothing is stored before Save");
      assert.notEqual(before.blocks.find((block) => block.id === "pt-ed1").title, MOVED_ROUND, "nor the title typed");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText(/^Saved at \d{1,2}(:\d\d)?(am|pm)$/).waitFor({ timeout: WAIT });
      const stored = (await seedDb().doc(WEEK_PATH).get()).data();
      const parts = stored.blocks.filter((block) => block.type === "part");
      assert.deepEqual(parts.map((part) => part.title), [MOVED_ROUND, ADDED, "Think it over"]);
      assert.deepEqual(parts[0].blocks.map((block) => block.id), ["src-ed1"], "the reading taken out is not in the week");
    });

    await step(STEPS.editor[8], async () => {
      // STANDS ALONE, as the Ready step does: a week and a page of its own, the week put back as it was found.
      const found = (await seedDb().doc(WEEK_PATH).get()).data();
      const own = await page.context().newPage();
      try {
        await seedDb().doc(WEEK_PATH).set(wordsWeek());
        const opened = own.waitForResponse((res) => new URL(res.url()).pathname === LOCK && res.request().method() === "POST", { timeout: WAIT });
        await own.goto(`${origin}${EDITOR}`, { waitUntil: "domcontentloaded" });
        await opened;
        const rail = own.getByRole("navigation", { name: "What is in week 1" });
        const panel = own.getByRole("complementary", { name: "Settings" });
        // The task's fewest, in its panel; the short answer says no most.
        await rail.getByRole("button", { name: new RegExp(TASK_TITLE) }).click();
        const fewest = panel.getByLabel("Fewest words", { exact: true });
        await fewest.waitFor({ timeout: WAIT });
        await fewest.fill("40");
        // The written answer's most, in its panel.
        await rail.getByRole("button", { name: new RegExp(ANSWER_PROMPT) }).click();
        const most = panel.getByLabel("Most words", { exact: true });
        await most.waitFor({ timeout: WAIT });
        await most.fill("300");
        const before = (await seedDb().doc(WEEK_PATH).get()).data();
        assert.equal(before.blocks[0].blocks[1].words, null, "nothing set is stored before Save");
        await own.getByRole("button", { name: "Save", exact: true }).click();
        await own.getByText(/^Saved at \d{1,2}(:\d\d)?(am|pm)$/).waitFor({ timeout: WAIT });
        const stored = (await seedDb().doc(WEEK_PATH).get()).data().blocks[0].blocks;
        const task = stored.find((block) => block.id === "tk-wd1");
        assert.deepEqual([task.answerFewest, task.answerWords], [40, null], "a fewest alone, no most");
        assert.deepEqual(stored.find((block) => block.id === "wa-wd1").words, { min: null, max: 300 }, "a most alone");
        // The week as a participant reads it: each range said by the page, in the member's own words.
        await own.goto(`${origin}${SEE_AS_WEEK}`, { waitUntil: "domcontentloaded" });
        await own.locator(`${SECTIONS_NAV}:not([aria-busy="true"])`).waitFor({ timeout: WAIT });
        await own.getByText("At least 40 words.", { exact: true }).waitFor({ timeout: WAIT });
        await own.getByText("Up to 300 words", { exact: true }).first().waitFor({ timeout: WAIT });
      } finally {
        await own.close();
        await seedDb().doc(WEEK_PATH).set(found);
      }
    });

    await step(STEPS.editor[9], async () => {
      // On the journey's page, which holds the week as it was last saved: a title typed and not saved, seen as a
      // participant through See it as, then typed back so the page is as it was.
      const before = (await seedDb().doc(WEEK_PATH).get()).data();
      const title = page.getByRole("textbox", { name: "The week’s title", exact: true });
      const seeItAs = page.getByRole("button", { name: "See it as", exact: true });
      const pressId = await seeItAs.getAttribute("id");
      assert.ok(pressId, "the press has an id for the focus to come back to");
      const view = page.getByRole("dialog", { name: "Week 1 as you typed it" });
      /** See it as pressed, and the week as the page holds it drawn by its route in the view, under `heading`. */
      const openView = async (heading = SEEN_TYPED) => {
        const drawn = page.waitForResponse((res) => new URL(res.url()).pathname === SEE_AS_TYPED && res.request().method() === "POST", { timeout: WAIT });
        await seeItAs.click();
        assert.equal((await drawn).status(), 200, "drawn by its route");
        await view.getByText("You’re seeing this as a participant. Nothing you type here is saved.", { exact: true }).waitFor({ timeout: WAIT });
        await view.getByRole("heading", { level: 1, name: heading }).waitFor({ timeout: WAIT });
      };
      /** The focus back on the press once the view is closed: it is put there only once the view is off the page. */
      const focusOnThePress = () => page.waitForFunction((id) => document.activeElement?.id === id, pressId, { timeout: WAIT });
      // With nothing typed, the browser's Back closes the view and stays in the editor: the view keeps an entry of
      // its own on top of the history while it is open.
      await openView(before.title);
      await page.goBack();
      await view.waitFor({ state: "detached", timeout: WAIT });
      await focusOnThePress();
      assert.equal(new URL(page.url()).pathname, EDITOR, "Back with nothing typed: still on the editor");
      assert.equal(await page.getByRole("dialog").count(), 0, "and nothing asked");
      await title.fill(SEEN_TYPED);
      await page.getByText("Not saved yet", { exact: true }).waitFor({ timeout: WAIT });
      // With something typed, Back closes the view first and asks nothing from under it; a second Back meets the
      // editor's own question, as it always has.
      await openView();
      await page.goBack();
      await view.waitFor({ state: "detached", timeout: WAIT });
      await focusOnThePress();
      assert.equal(await page.getByRole("dialog").count(), 0, "Back with something typed: the view closed, nothing asked");
      assert.equal(await title.inputValue(), SEEN_TYPED, "the typing is still there after Back");
      await page.goBack();
      const leaving = page.getByRole("dialog");
      await leaving.waitFor({ timeout: WAIT });
      assert.equal(await leaving.getAttribute("aria-label"), "Leave without saving?");
      await leaving.getByRole("button", { name: "Keep editing", exact: true }).click();
      await leaving.waitFor({ state: "hidden", timeout: WAIT });
      assert.equal(new URL(page.url()).pathname, EDITOR, "still on the editor");
      await openView();
      // A modal (opened with showModal): the browser makes the editor underneath inert, so Tab and Shift+Tab from
      // either end of the view never reach the editor's own controls (its Save, Mark as ready, the way back).
      assert.equal(await view.evaluate((dialog) => dialog.matches(":modal")), true, "the view is a modal dialog");
      const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
      for (const [end, key] of [
        ["last", "Tab"],
        ["first", "Shift+Tab"],
      ]) {
        await view.evaluate(
          (dialog, [selector, which]) => {
            const all = [...dialog.querySelectorAll(selector)].filter((el) => el.getClientRects().length > 0);
            (which === "last" ? all[all.length - 1] : all[0]).focus();
          },
          [TABBABLE, end],
        );
        for (let pressed = 0; pressed < 3; pressed += 1) {
          await page.keyboard.press(key);
          const at = await view.evaluate((dialog) => {
            const active = document.activeElement;
            return active === null || active === document.body || dialog.contains(active) ? "the view" : `${active.tagName} ${active.textContent?.trim().slice(0, 40)}`;
          });
          assert.equal(at, "the view", `${key} from the view's ${end} control, ${pressed + 1}: never onto the editor underneath`);
        }
      }
      // Escape closes it: the typing kept, the focus back on the press.
      await view.getByRole("button", { name: "Back to editing", exact: true }).focus();
      await page.keyboard.press("Escape");
      await focusOnThePress();
      assert.equal(await view.count(), 0, "Escape took the view off the page");
      assert.equal(await title.inputValue(), SEEN_TYPED, "the typing is still there after Escape");
      // And Back to editing, the same.
      await openView();
      await view.getByRole("button", { name: "Back to editing", exact: true }).click();
      await view.waitFor({ state: "detached", timeout: WAIT });
      await focusOnThePress();
      assert.equal(await title.inputValue(), SEEN_TYPED, "the typing is still there");
      await page.getByText("Not saved yet", { exact: true }).waitFor({ timeout: WAIT });
      assert.deepEqual((await seedDb().doc(WEEK_PATH).get()).data(), before, "nothing was saved");
      await title.fill(before.title);
      await page.getByText("Not saved yet", { exact: true }).waitFor({ state: "detached", timeout: WAIT });
    });

    await step(STEPS.editor[10], async () => {
      // STANDS ALONE, as the Ready step does: a week and a page of its own, the week put back as it was found.
      const found = (await seedDb().doc(WEEK_PATH).get()).data();
      const own = await page.context().newPage();
      try {
        await seedDb().doc(WEEK_PATH).set(pasteWeek());
        const opened = own.waitForResponse((res) => new URL(res.url()).pathname === LOCK && res.request().method() === "POST", { timeout: WAIT });
        await own.goto(`${origin}${EDITOR}`, { waitUntil: "domcontentloaded" });
        await opened;
        const seeded = (await seedDb().doc(WEEK_PATH).get()).data();
        // The text's words, named by its heading: the cursor on a new line after the words already there.
        const words = own.getByRole("textbox", { name: PASTE_INTO, exact: true });
        await words.waitFor({ timeout: WAIT });
        await words.click();
        await caretAtEnd(words);
        await caretTaken(own, words);
        await own.keyboard.press("Enter");
        const pastedTexts = PASTED_HEADINGS.map((name) => own.getByRole("textbox", { name, exact: true }));
        const firstPasted = own.getByRole("textbox", { name: PASTED_HEADINGS[0], exact: true });
        const said = own.getByRole("status").filter({ hasText: PASTED_LINE });
        /** The Google Doc pasted where the caret is: one calm line under the words with Undo, each heading a text of its own. */
        const pasteTheDoc = async () => {
          await pasteHtml(words, GOOGLE_DOC);
          await said.getByText(PASTED_LINE, { exact: true }).waitFor({ timeout: WAIT });
          for (const text of pastedTexts) await text.waitFor({ timeout: WAIT });
        };
        /** The caret at the end of the text's words again, once the editor has it. */
        const atTheEnd = async () => {
          await words.click();
          await caretAtEnd(words);
          await caretTaken(own, words);
        };
        /** The week as it was before the paste, in the page only: every text it made gone, its words taken back, nothing stored. */
        const asBefore = async (how) => {
          await firstPasted.waitFor({ state: "detached", timeout: WAIT });
          for (const text of pastedTexts) assert.equal(await text.count(), 0, `${how}: every text the paste made is gone`);
          assert.equal((await words.innerText()).trim(), "Words already here.", `${how}: the words pasted into the text are taken back`);
          assert.deepEqual((await seedDb().doc(WEEK_PATH).get()).data(), seeded, `${how}: nothing stored`);
        };
        await pasteTheDoc();
        assert.deepEqual((await seedDb().doc(WEEK_PATH).get()).data(), seeded, "nothing pasted is stored before Save");
        // Ctrl or Cmd+Z straight after it takes the whole paste back, as the line's Undo does; a redo then brings back
        // no half of it (the key is handled as it is pressed, so the page is read straight after it).
        await own.keyboard.press("ControlOrMeta+KeyZ");
        await asBefore("Ctrl or Cmd+Z");
        await own.keyboard.press("ControlOrMeta+Shift+KeyZ");
        assert.equal((await words.innerText()).trim(), "Words already here.", "a redo puts back none of the paste's words");
        assert.equal(await firstPasted.count(), 0, "nor its texts");
        // Pasted again, and taken back with the line's own Undo.
        await atTheEnd();
        await pasteTheDoc();
        await said.getByRole("button", { name: "Undo", exact: true }).click();
        await asBefore("Undo");
        // A last paste makes them again, and Save stores them as a week's own words.
        await atTheEnd();
        await pasteTheDoc();
        await own.getByRole("button", { name: "Save", exact: true }).click();
        await own.getByText(/^Saved at \d{1,2}(:\d\d)?(am|pm)$/).waitFor({ timeout: WAIT });
        const stored = (await seedDb().doc(WEEK_PATH).get()).data().blocks;
        assert.deepEqual(
          stored.map((block) => [block.type, block.type === "text" ? block.heading : block.title]),
          [["text", PASTE_INTO], ...PASTED_HEADINGS.map((heading) => ["text", heading]), ["part", "One short reading"]],
          "each heading stored as a text of its own, straight after the text pasted into",
        );
        assert.deepEqual(stored[0].body, [
          p("Words already here."),
          {
            type: "p",
            runs: [run("Some opening words, with "), { text: "one bold phrase", bold: true }, run(" and "), { text: "a first link", href: "https://example.org/first" }, run(".")],
          },
        ]);
        assert.deepEqual(
          stored.slice(1, 4).map((text) => text.body.map((block) => block.type)),
          [["p", "ul"], ["p"], ["ol"]],
          "the words and the lists under each heading",
        );
        assert.equal(new Set(stored.map((block) => block.id)).size, 5, "each text with an id of its own");
        assert.ok(!JSON.stringify(stored).includes("<"), "nothing pasted is stored as markup");
      } finally {
        await own.close();
        await seedDb().doc(WEEK_PATH).set(found);
      }
    });

    await step(STEPS.editor[11], async () => {
      // STANDS ALONE: it leans on nothing an earlier step left but the lead signed in. It keeps the week as it finds
      // it, writes a week of its own, opens it on a page of its own (whatever is typed on the journey's page is left
      // alone), and puts the week back as it found it at the end, whatever happened.
      const found = (await seedDb().doc(WEEK_PATH).get()).data();
      const own = await page.context().newPage();
      try {
        await seedDb().doc(WEEK_PATH).set(readyWeek(null));
        const mark = own.getByRole("button", { name: "Mark as ready", exact: true });
        const opened = own.waitForResponse((res) => new URL(res.url()).pathname === LOCK && res.request().method() === "POST", { timeout: WAIT });
        await own.goto(`${origin}${EDITOR}`, { waitUntil: "domcontentloaded" });
        await opened;
        await own.getByText("Before it can be ready", { exact: true }).waitFor({ timeout: WAIT });
        await own.getByText("Section 1 has no minutes", { exact: true }).waitFor({ timeout: WAIT });
        assert.equal(await mark.isDisabled(), true, "off while the week lacks anything");
        // The minutes written on the stored week, as the blocks' own panels will write them, and the page read again.
        await seedDb().doc(WEEK_PATH).set(readyWeek(15));
        await own.reload({ waitUntil: "domcontentloaded" });
        // Nothing missing and nothing typed: the press is on.
        await own.getByRole("button", { name: "Mark as ready", exact: true, disabled: false }).waitFor({ timeout: WAIT });
        const marked = own.waitForResponse((res) => new URL(res.url()).pathname === READY && res.request().method() === "PUT", { timeout: WAIT });
        await mark.click();
        assert.equal((await marked).status(), 200, "marked through the route");
        await own.getByRole("button", { name: "Not ready", exact: true }).waitFor({ timeout: WAIT });
        const after = (await seedDb().doc(WEEK_PATH).get()).data();
        assert.equal(after.ready, true);
        assert.equal(after.published, true, "and published with it");
      } finally {
        await own.close();
        await seedDb().doc(WEEK_PATH).set(found);
      }
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
