/**
 * THE WEEK EDITOR: an intake's lead opens a week from "Edit" on the intake's
 * Weeks tab, retitles a section in place, saves, reads "Saved at", reloads,
 * and finds the new title stored; then types again and presses the browser's
 * Back, is asked first, stays, and finds the typing kept. Last, on a second
 * page, the lead sees the same week as a participant: its list of sections
 * draws one form of each row, the one for the width, with the site's own
 * stylesheet, and a screen reader is given each row's line once.
 *
 * The seeded lead leads the Policy Fellowship's intake, whose run the seed
 * makes with a plan of two weeks and no week written. This spec writes week 1
 * of that run, in two sections, before it opens the tab: no other spec reads
 * that run's weeks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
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
const WEEK_PATH = `courseRuns/${RUN.policy}/weeks/w01`;
/** The same week as a participant reads it, seen by its lead. */
const SEE_AS_WEEK = `/see-as/${RUN.policy}/participant/weeks/1`;
const SECTIONS_NAV = 'nav[aria-label="This week’s sections"]';
const SECTION = "Two short readings";
const RETITLED = "Two short readings, slowly";
const TYPED_AGAIN = "Two short readings, then a third";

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
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
