/**
 * THE WEEK EDITOR: an intake's lead opens a week from "Edit" on the intake's
 * Weeks tab, retitles a section in place, saves, reads "Saved at", reloads,
 * and finds the new title stored; then types again and presses the browser's
 * Back, is asked first, stays, and finds the typing kept.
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

test("editor: the intake's lead opens a week from Edit, retitles a section, saves, and finds it after a reload", async (t) => {
  await seedDb().doc(WEEK_PATH).set(weekOne());
  const { browser, page } = await openSiteBrowser();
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
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
