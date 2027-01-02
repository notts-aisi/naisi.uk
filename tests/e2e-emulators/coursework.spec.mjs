/**
 * THE COURSEWORK GRID OF A COURSE UNDER WAY, as the intake's lead on a
 * laptop-sized window and then as an admin, on the seed's running course
 * (`RUNNING`: week 2 of 3, week 1 over for every group, six week 1 answers
 * sent and none read, one piece of feedback nobody has emailed).
 *
 * The lead opens the Coursework tab and reads a row a group, the reading
 * list's week (week 1) at the top with its counts, and each group's count of
 * work to read; presses a filter and finds the rows it leaves agree with its
 * count, and a group's link leaves that group alone; at phone width finds one
 * week drawn at a time; opens Home and finds "Work to read", whose Start
 * reading opens the reading view at the first person to read; and is offered
 * no press that sends anything, reading instead that an admin sends the
 * feedback emails. Then an admin opens the feedback emails' list, finds its
 * test to yourself first, and closes it again without sending.
 *
 * It changes one thing: opening the reading view at Cass records when Cass's
 * week 1 answer was first read (`firstReadAt` on Cass's week 1 record), as
 * the view does whenever it puts an answer in front of the team. The grid
 * counts the team's read marks, not that, so nothing a journey counts moves.
 * Every press is a link or opens and closes a list. The mailbox is counted at
 * the start and at the end and must not grow.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PEOPLE, RUNNING } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { PHONE_VIEWPORT } from "../../scripts/e2e/lib/browser.mjs";
import { mailbox, newSitePage, openSiteBrowser, recorderFor, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const WAIT = 30_000;
const INTAKE_PATH = `/admin/admissions/forms/${RUNNING.term}/programmes/${RUNNING.intake}`;
const COURSEWORK = `${INTAKE_PATH}/coursework`;
const HOME = `${INTAKE_PATH}/home`;

/** Who sent week 1's answer, by group: each group's row counts its own to read. */
const SENT = {
  Alder: [PEOPLE.runRhys, PEOPLE.runJuno, PEOPLE.runCass],
  Birch: [PEOPLE.runPerrin],
  Cedar: [PEOPLE.runHollis],
  Damson: [PEOPLE.runFenna],
};
const ALL_SENT = Object.values(SENT).flat();
/** "Start reading" opens whoever has waited longest; all six were sent at once, so the first by name. */
const FIRST_TO_READ = [...ALL_SENT].sort((a, b) => a.displayName.localeCompare(b.displayName, "en-GB", { sensitivity: "base" }))[0];

/** The person rows the wide grid draws now. */
const personRows = (page) => page.locator("table tbody tr").filter({ has: page.locator('th[scope="row"]') });

/** A filter's link in the Show bar, and the count it carries. */
async function showCount(page, label) {
  const link = page.getByRole("navigation", { name: "Show", exact: true }).getByRole("link", { name: new RegExp(`^${label} \\d+$`) });
  await link.waitFor({ timeout: WAIT });
  return { link, count: Number((await link.textContent()).trim().split(/\s+/).pop()) };
}

test("coursework: the grid of a course under way, for its lead and an admin, sends nothing", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("coursework", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  const mailBefore = (await mailbox()).length;
  try {
    await signInAs(page, PEOPLE.lead);

    await step(STEPS.coursework[0], async () => {
      await page.goto(`${origin}${COURSEWORK}`, { waitUntil: "domcontentloaded" });
      const head = page.locator("#grid-head");
      await head.waitFor({ timeout: WAIT });
      const line = (await head.textContent()).trim();
      // Its "of" is what has been read and what is to read: the six who sent, nothing read, and nobody not started.
      assert.equal(line, `Week 1: 0 of ${ALL_SENT.length} read`, "the head does not name week 1 as the reading list's week, with the six sent and nothing read");
      await page.getByText(`${ALL_SENT.length} to read: ${ALL_SENT.length} sent in time.`, { exact: true }).waitFor({ timeout: WAIT });
      await page.getByRole("link", { name: "Start reading" }).first().waitFor({ timeout: WAIT });
      // A row a group, each with its count of week 1's work to read in the week 1 column.
      const table = page.locator("table");
      await table.waitFor({ timeout: WAIT });
      // Read as written, not as drawn: the column heads are set in capitals by the stylesheet.
      const weekColumn = (await table.locator("thead th").allTextContents()).findIndex((text) => /^Week 1(?!\d)/.test(text.trim()));
      assert.ok(weekColumn > 0, "the grid has no week 1 column");
      for (const [group, sent] of Object.entries(SENT)) {
        const row = table.locator("tbody tr").filter({ has: page.getByRole("button", { name: new RegExp(`^${group}`) }) });
        await row.waitFor({ timeout: WAIT });
        const cells = await row.locator("th, td").allTextContents();
        assert.equal(cells[weekColumn].trim(), `${sent.length} to read`, `${group}'s row does not count its week 1 work to read`);
      }
      // Every group with something to read is drawn open, so everybody who sent is a row.
      for (const who of ALL_SENT) await table.getByRole("link", { name: who.displayName, exact: true }).waitFor({ timeout: WAIT });
    });

    await step(STEPS.coursework[1], async () => {
      const { link, count } = await showCount(page, "To read");
      assert.equal(count, ALL_SENT.length, "the To read filter does not count the six to read");
      await link.click();
      await page.waitForURL((url) => url.pathname === COURSEWORK && url.searchParams.get("show") === "to-read", { timeout: WAIT });
      await page.getByRole("navigation", { name: "Show", exact: true }).locator('a[aria-current="page"]').filter({ hasText: /^To read/ }).waitFor({ timeout: WAIT });
      await personRows(page).first().waitFor({ timeout: WAIT });
      const names = (await personRows(page).locator('th[scope="row"] a').allTextContents()).map((name) => name.trim()).sort();
      assert.deepEqual(names, ALL_SENT.map((who) => who.displayName).sort(), "the rows To read leaves are not the people it counts");
      // A group's link leaves that group alone, and the filter's count is that group's.
      const alder = page.getByRole("navigation", { name: "Group", exact: true }).getByRole("link", { name: "Alder", exact: true });
      await alder.waitFor({ timeout: WAIT });
      await alder.click();
      await page.waitForURL((url) => url.searchParams.get("group") === RUNNING.groups.a && url.searchParams.get("show") === "to-read", { timeout: WAIT });
      await page.getByRole("navigation", { name: "Group", exact: true }).locator('a[aria-current="page"]').filter({ hasText: /^Alder$/ }).waitFor({ timeout: WAIT });
      const inAlder = await showCount(page, "To read");
      assert.equal(inAlder.count, SENT.Alder.length);
      const alderNames = (await personRows(page).locator('th[scope="row"] a').allTextContents()).map((name) => name.trim()).sort();
      assert.deepEqual(alderNames, SENT.Alder.map((who) => who.displayName).sort(), "a group's link leaves people of another group");
    });

    await step(STEPS.coursework[2], async () => {
      await page.setViewportSize(PHONE_VIEWPORT);
      await page.goto(`${origin}${COURSEWORK}`, { waitUntil: "domcontentloaded" });
      const week = page.locator("#grid-week");
      await week.waitFor({ state: "visible", timeout: WAIT });
      assert.equal((await week.textContent()).trim(), "Week 1", "the one-week view is not the reading list's week");
      assert.equal(await page.locator("table").isVisible(), false, "the wide grid is drawn at phone width");
      const oneWeek = page.locator('section[aria-labelledby="grid-week"]');
      for (const group of Object.keys(SENT)) {
        await oneWeek.locator("h3").filter({ hasText: new RegExp(`^${group}`) }).waitFor({ state: "visible", timeout: WAIT });
      }
      for (const who of ALL_SENT) await oneWeek.getByRole("link", { name: new RegExp(who.displayName) }).waitFor({ state: "visible", timeout: WAIT });
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(width <= PHONE_VIEWPORT.width, `the page scrolls sideways at phone width (${width}px)`);
    });

    await step(STEPS.coursework[3], async () => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${origin}${HOME}`, { waitUntil: "domcontentloaded" });
      const card = page.locator('section[aria-labelledby="work-to-read"]');
      await card.getByRole("heading", { name: "Work to read" }).waitFor({ timeout: WAIT });
      await card.getByText(`Week 1’s work. 0 of`, { exact: false }).waitFor({ timeout: WAIT });
      const numbers = (await card.locator("li").allTextContents()).map((text) => text.replace(/\s+/g, " ").trim());
      assert.ok(numbers.includes(`${ALL_SENT.length} to read`), `Home's card does not say ${ALL_SENT.length} to read: ${JSON.stringify(numbers)}`);
      const start = card.getByRole("link", { name: "Start reading" });
      await start.waitFor({ timeout: WAIT });
      await start.click();
      await page.waitForURL((url) => url.pathname === `${COURSEWORK}/${FIRST_TO_READ.uid}` && url.searchParams.get("week") === "1", { timeout: WAIT });
      // The reading view by person heads the page with the week and names the
      // person in a second-level heading; "exact" because the page also has a
      // heading that begins "Notes about".
      await page.getByRole("heading", { level: 2, name: FIRST_TO_READ.displayName, exact: true }).waitFor({ timeout: WAIT });
      assert.equal(await page.getByText("Something went wrong").count(), 0, "the reading view draws the error page");
    });

    await step(STEPS.coursework[4], async () => {
      await page.goto(`${origin}${COURSEWORK}`, { waitUntil: "domcontentloaded" });
      const block = page.locator('section[aria-labelledby="grid-feedback-emails"]');
      await block.getByRole("heading", { name: "Feedback emails" }).waitFor({ timeout: WAIT });
      await block.getByText("1 person has feedback waiting that they haven’t been told about.", { exact: true }).waitFor({ timeout: WAIT });
      await block.getByText("An admin sends these emails.", { exact: true }).waitFor({ timeout: WAIT });
      assert.equal(await block.getByRole("button").count(), 0, "the lead is offered a press in the feedback emails");
      // The site's presses that send say "Send ..." or "... and email N people": the lead's page holds none.
      assert.equal(await page.locator("main").getByRole("button", { name: /^Send|and email/ }).count(), 0, "the lead is offered a press that sends");
    });

    await step(STEPS.coursework[5], async () => {
      const { context, page: admin } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(admin, origin);
        await signInAs(admin, PEOPLE.admin);
        await admin.goto(`${origin}${COURSEWORK}`, { waitUntil: "domcontentloaded" });
        await admin.locator("#grid-head").getByText(/^Week 1: 0 of \d+ read$/).waitFor({ timeout: WAIT });
        const block = admin.locator('section[aria-labelledby="grid-feedback-emails"]');
        const open = block.getByRole("button", { name: "Send feedback emails to 1 person" });
        await open.waitFor({ timeout: WAIT });
        assert.equal(await open.getAttribute("aria-expanded"), "false");
        await open.click();
        await block.locator('button[aria-expanded="true"]').filter({ hasText: "Send feedback emails to 1 person" }).waitFor({ timeout: WAIT });
        const list = admin.locator("#grid-feedback-send");
        await list.locator("#overview-feedback-to-send").waitFor({ timeout: WAIT });
        await list.getByText("Send a test to yourself first. A test unlocks this for a day.", { exact: true }).waitFor({ timeout: WAIT });
        await list.getByText(PEOPLE.runRhys.displayName, { exact: false }).first().waitFor({ timeout: WAIT });
        // Closed again with the same press, and nothing sent.
        await open.click();
        await block.locator('button[aria-expanded="false"]').filter({ hasText: "Send feedback emails to 1 person" }).waitFor({ timeout: WAIT });
        assert.equal(await admin.locator("#grid-feedback-send").getAttribute("hidden"), "", "the list did not close");
      } finally {
        await context.close();
      }
      assert.equal((await mailbox()).length, mailBefore, "the mailbox grew during the coursework journey");
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
