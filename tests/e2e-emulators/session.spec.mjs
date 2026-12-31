/**
 * A SESSION REPORT IN TWO PARTS, on the seed's running course (`RUNNING`):
 * group A met yesterday for week 2, and its register is finished, taken by
 * its facilitator, Tobin. Rhys, Juno (online) and Ottilie came; Cass said
 * they couldn't make it; Wynn went to group B's session instead.
 *
 * On a phone-sized window, Tobin opens the register for that session and goes
 * on from it to the report. Part one lists only the people the register has
 * down as having come, "Online" beside Juno, and names Cass as not here. Tobin
 * ticks "Hadn’t done the reading" for Rhys, opens a note and types it once the
 * box has the keyboard; "Save and go to the questions" saves part one and puts
 * the focus on the questions' heading; "Back to part 1" finds the note still
 * there; then the three questions are answered and "Send my report" sends it.
 * Then the intake's lead reads on the course's reports page how it went, the
 * hand asked for and the note beside Rhys's name; and Rhys, signed in, finds
 * nothing of the note on any of Rhys's course pages or in anything they send,
 * each page read only once it is the page asked for and has drawn what it
 * loads (the course's title, the week's title, the progress figures).
 *
 * It writes one thing: Tobin's report on A's week 2 session, which the seed's
 * header gives this journey alone. (The coursework journey, which runs before
 * it, writes only the first-read time of Cass's week 1 answer, which nothing
 * here reads.) Nothing here emails anybody: the mailbox is counted at the start
 * and at the end and must not grow.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PEOPLE, RUNNING } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { PHONE_VIEWPORT } from "../../scripts/e2e/lib/browser.mjs";
import { mailbox, newSitePage, openSiteBrowser, recordEverythingReceived, recorderFor, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const WAIT = 30_000;
const GROUP = `/learn/${RUNNING.run}/group/${RUNNING.groups.a}`;
const SESSION = "w02";
const REGISTER = `${GROUP}/register?session=${SESSION}`;
const REPORT = `${GROUP}/report`;
/** The one route both parts of the report are saved through. */
const SAVE = `/api/courses/groups/${RUNNING.groups.a}/session-report`;
const REPORTS = `/admin/admissions/forms/${RUNNING.term}/programmes/${RUNNING.intake}/surveys/reports`;
/** Rhys's course pages, each with something it draws only once its own data has loaded. */
const COURSE_PAGES = [
  { path: `/learn/${RUNNING.run}`, drawn: (page) => page.getByRole("heading", { level: 1, name: RUNNING.title, exact: true }) },
  { path: `/learn/${RUNNING.run}/weeks/1`, drawn: (page) => page.getByRole("heading", { level: 1, name: RUNNING.weekTitle(1), exact: true }) },
  { path: `/learn/${RUNNING.run}/weeks/2`, drawn: (page) => page.getByRole("heading", { level: 1, name: RUNNING.weekTitle(2), exact: true }) },
  { path: `/learn/${RUNNING.run}/progress`, drawn: (page) => page.getByRole("heading", { level: 2, name: "Everything so far", exact: true }) },
];

const NOT_READ = "Hadn’t done the reading";
const NOTE = "Came without the made-up reading and said so at the start.";
const FOR_LEAD = "A made-up line for the lead about a quiet room.";
const HAND = "A made-up ask for a second copy of the handout.";
const firstName = (who) => who.displayName.split(" ")[0];

/** Waits until a saving press of the report has been answered, and says it was a 200. */
async function saved(page, press) {
  const answered = page.waitForResponse((res) => new URL(res.url()).pathname === SAVE && res.request().method() === "PUT", { timeout: WAIT });
  await press();
  const res = await answered;
  assert.equal(res.status(), 200, `the report's save answered ${res.status()}: ${await res.text()}`);
}

/** Focuses a box, holds until it has the keyboard, types, and holds until it holds the words. */
async function typeInto(page, box, words) {
  await box.waitFor({ state: "visible", timeout: WAIT });
  await box.focus();
  await page.waitForFunction((el) => document.activeElement === el, await box.elementHandle(), { timeout: WAIT });
  await page.keyboard.type(words);
  await page.waitForFunction(([el, want]) => el.value === want, [await box.elementHandle(), words], { timeout: WAIT });
}

/** Holds until the element with this id has the focus. */
const focusOn = (page, id) => page.waitForFunction((want) => document.activeElement?.id === want, id, { timeout: WAIT });

test("session: a report in two parts from a finished register, read by the lead and by nobody it names", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("session", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  const mailBefore = (await mailbox()).length;
  /** Part one, the form that lists the people who came; part two's questions are fieldsets too. */
  const partOne = page.locator('form[aria-labelledby="report-people-title"]');
  const person = (name) => partOne.locator("fieldset").filter({ has: page.locator("legend", { hasText: name }) });
  const noteBox = page.getByLabel("A note, if it helps");
  try {
    await page.setViewportSize(PHONE_VIEWPORT);
    await signInAs(page, PEOPLE.runFacA);

    await step(STEPS.session[0], async () => {
      await page.goto(`${origin}${REGISTER}`, { waitUntil: "domcontentloaded" });
      const next = page.getByRole("link", { name: "Next: two minutes on how it went." });
      await next.waitFor({ state: "visible", timeout: WAIT });
      await next.click();
      await page.waitForURL((url) => url.pathname === REPORT && url.searchParams.get("session") === SESSION, { timeout: WAIT });
      await page.getByRole("heading", { name: "Anybody to mention?" }).waitFor({ timeout: WAIT });
      const legends = (await partOne.locator("fieldset legend").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());
      assert.equal(legends.length, 3, `part one lists ${legends.length} people, not the three who came: ${JSON.stringify(legends)}`);
      for (const who of [PEOPLE.runRhys, PEOPLE.runJuno, PEOPLE.runOttilie]) {
        assert.ok(legends.some((legend) => legend.startsWith(firstName(who))), `${who.displayName}, who came, is not listed`);
      }
      for (const who of [PEOPLE.runCass, PEOPLE.runWynn]) {
        assert.ok(!legends.some((legend) => legend.includes(firstName(who))), `${who.displayName}, who did not come, is listed`);
      }
      const besides = Object.fromEntries(legends.map((legend) => [legend.split(" ")[0], legend]));
      assert.match(besides[firstName(PEOPLE.runJuno)], /Online$/, "Online is not beside the person who joined online");
      assert.doesNotMatch(besides[firstName(PEOPLE.runRhys)], /Online/, "Online is beside somebody who was in the room");
      await page.getByText(new RegExp(`^Only people who came are listed\\. ${firstName(PEOPLE.runCass)}[^.]* wasn’t here\\.$`)).waitFor({ timeout: WAIT });
    });

    await step(STEPS.session[1], async () => {
      const rhys = person(firstName(PEOPLE.runRhys));
      const choice = rhys.getByText(NOT_READ, { exact: true });
      await choice.waitFor({ state: "visible", timeout: WAIT });
      await choice.click();
      await rhys.locator('input[type="checkbox"]:checked').waitFor({ state: "attached", timeout: WAIT });
      const add = page.getByRole("button", { name: "Add a note" });
      await add.waitFor({ state: "visible", timeout: WAIT });
      await add.click();
      await typeInto(page, noteBox, NOTE);
      await page.getByText("Write this as if the person may read it.", { exact: true }).waitFor({ state: "visible", timeout: WAIT });
      // Nobody else is ticked.
      assert.equal(await partOne.locator('input[type="checkbox"]:checked').count(), 1, "a choice was ticked for somebody else");
    });

    await step(STEPS.session[2], async () => {
      const go = page.getByRole("button", { name: "Save and go to the questions" });
      await go.waitFor({ state: "visible", timeout: WAIT });
      await saved(page, () => go.click());
      await focusOn(page, "report-questions-part");
      assert.match(await page.locator("#report-questions-part").innerText(), /^Part 2 of 2 · About two minutes$/);
      const back = page.getByRole("button", { name: "Back to part 1" });
      await back.waitFor({ state: "visible", timeout: WAIT });
      await back.click();
      await focusOn(page, "report-people-title");
      await noteBox.waitFor({ state: "visible", timeout: WAIT });
      assert.equal(await noteBox.inputValue(), NOTE, "the note is not there after going back to part 1");
      assert.equal(await person(firstName(PEOPLE.runRhys)).locator('input[type="checkbox"]:checked').count(), 1, "the choice is not there after going back");
    });

    await step(STEPS.session[3], async () => {
      const go = page.getByRole("button", { name: "Save and go to the questions" });
      await go.waitFor({ state: "visible", timeout: WAIT });
      await saved(page, () => go.click());
      await focusOn(page, "report-questions-part");
      const well = page.getByText("Well", { exact: true });
      await well.waitFor({ state: "visible", timeout: WAIT });
      await well.click();
      await page.locator('input[name="howWord"][value="well"]:checked').waitFor({ state: "attached", timeout: WAIT });
      await typeInto(page, page.getByLabel(`Anything ${firstName(PEOPLE.lead)} should know?`), FOR_LEAD);
      const yes = page.getByText("Yes, please", { exact: true });
      await yes.waitFor({ state: "visible", timeout: WAIT });
      await yes.click();
      await page.locator('input[name="wantsHand"][value="yes"]:checked').waitFor({ state: "attached", timeout: WAIT });
      await typeInto(page, page.getByLabel("What would help?"), HAND);
      const send = page.getByRole("button", { name: "Send my report" });
      await send.waitFor({ state: "visible", timeout: WAIT });
      await saved(page, () => send.click());
      await page.getByRole("status").filter({ hasText: `All done for week ${RUNNING.currentWeek}` }).waitFor({ timeout: WAIT });
    });

    await step(STEPS.session[4], async () => {
      const { context, page: lead } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(lead, origin);
        await signInAs(lead, PEOPLE.lead);
        await lead.goto(`${origin}${REPORTS}`, { waitUntil: "domcontentloaded" });
        const report = lead.locator("article").filter({ hasText: "Notes about people" });
        await report.waitFor({ timeout: WAIT });
        const answer = (name) => report.locator("dt", { hasText: new RegExp(`^${name}$`) }).locator("xpath=following-sibling::dd[1]");
        assert.equal((await answer("How it went").innerText()).trim(), "Well", "the lead is not told how it went");
        assert.equal((await answer("Asked for a hand").innerText()).trim(), HAND, "the lead is not told the hand asked for");
        const line = (await answer("Notes about people").innerText()).replace(/\s+/g, " ").trim();
        assert.match(line, new RegExp(`^${firstName(PEOPLE.runRhys)}[^:]*: ${NOT_READ} ${NOTE.replace(/[.]/g, "\\.")}$`), `the note is not beside the person's name: ${JSON.stringify(line)}`);
        assert.ok((await report.innerText()).includes(FOR_LEAD), "the line for the lead is not on the report");
      } finally {
        await context.close();
      }
    });

    await step(STEPS.session[5], async () => {
      const { context, page: own } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(own, origin);
        const received = recordEverythingReceived(own);
        await signInAs(own, PEOPLE.runRhys);
        for (const { path, drawn } of COURSE_PAGES) {
          await own.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
          // The page asked for, drawn with its own data, before anything is read: not a redirect, not a page still loading.
          await drawn(own).waitFor({ state: "visible", timeout: WAIT });
          assert.equal(new URL(own.url()).pathname, path, `${path} sent the person somewhere else`);
          assert.equal(await own.getByText("Something went wrong").count(), 0, `${path} draws the error page`);
          const text = await own.locator("body").innerText();
          for (const words of [NOTE, NOT_READ, FOR_LEAD, HAND]) assert.ok(!text.includes(words), `${path} shows the report's words to the person noted`);
        }
        received.stop();
        for (const { url, text } of await received.all()) {
          for (const words of [NOTE, FOR_LEAD, HAND, "done the reading"]) {
            assert.ok(!text.includes(words), `${url} sent the person noted the report's words`);
          }
        }
      } finally {
        await context.close();
      }
      assert.equal((await mailbox()).length, mailBefore, "the mailbox grew during the session report's journey");
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
