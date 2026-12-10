/**
 * AN ADMIN'S JOURNEY through the three things only an admin does: a course's
 * testimonials with a switch for every line, the outside check on one
 * application, and an email to everybody at a stage.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { messagesTo, settleMessagesTo, waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { COURSE, INTAKE, PEOPLE, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { createLoader } from "../../tests/lib/tsLoader.mjs";
import { openSiteBrowser, recorderFor, signInAs, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const { loadTs } = createLoader();
const T = await loadTs("lib/testimonials/words.ts");
const WAIT = 30_000;
const RUN = Date.now().toString(36);
const QUOTE = `The reading groups changed how I read every claim about AI (${RUN}).`;
const SHOWN_NAME = "Pippa Hartley";
const HIDDEN_SCHOOL = "Quillmere Sixth Form";
const COURSE_PAGE = `/courses/${COURSE.foundations}`;

test("admin: testimonials, an outside check, email by stage", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("admin", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await signInAs(page, PEOPLE.admin);

    await step(STEPS.admin[0], async () => {
      await page.goto(`${origin}/admin/courses/${COURSE.foundations}?tab=testimonials`, { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: T.SCREEN.add }).click();
      const editor = page.locator("section[aria-labelledby='testimonial-editor-title']");
      await editor.locator("#t-quote").fill(QUOTE);
      await editor.locator("#t-term").fill("Autumn 2026");
      await editor.locator("#t-name").fill(SHOWN_NAME);
      await editor.locator("#t-school").fill(HIDDEN_SCHOOL);
      await editor.locator("#t-consent-on").fill("2026-11-02");
      await editor.locator("#t-consent-how").fill("by email");
      // Published on; the name switched on; the school left off.
      await editor.locator("label").filter({ hasText: T.SCREEN.published }).first().click();
      await editor.locator("label").filter({ hasText: `${T.FIELD_LABELS.name}:` }).filter({ hasText: T.SCREEN.switchedOff }).click();
      await editor.getByRole("button", { name: T.SCREEN.save, exact: true }).click();
      await page.getByText(QUOTE).first().waitFor({ timeout: WAIT });

      const { context, page: visitor } = await (await import("../../scripts/e2e/lib/browser.mjs")).newIdentityPage(browser);
      try {
        await visitor.goto(`${origin}${COURSE_PAGE}`, { waitUntil: "domcontentloaded" });
        await visitor.getByRole("heading", { name: T.PUBLIC_HEADING }).waitFor({ timeout: WAIT });
        const html = await visitor.content();
        assert.ok(html.includes(QUOTE), "the published quote is not on the public course page");
        assert.ok(html.includes(SHOWN_NAME), "a line switched on is not on the public course page");
        assert.ok(!html.includes(HIDDEN_SCHOOL), "a line switched off is on the public course page");
      } finally {
        await context.close();
      }
    });

    await step(STEPS.admin[1], async () => {
      await page.goto(`${origin}/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${PEOPLE.bea.uid}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: PEOPLE.bea.displayName }).waitFor({ timeout: WAIT });
      const block = page.getByRole("region", { name: /Pangram and Claude, admins only/ });
      await block.waitFor({ timeout: WAIT });
      assert.equal(await block.getByText(/Pangram isn’t set up/).count(), 0);
      await block.getByRole("button", { name: "Run the Pangram check" }).click();
      await block.getByRole("button", { name: "Check again" }).waitFor({ timeout: WAIT });
      // The stand-in's fixed headline, shown under each long answer that was long enough to read.
      await block.getByText("Written by a person (stand-in answer)").first().waitFor({ timeout: WAIT });
      await block.getByText(/Last run .* by Ada/).waitFor({ timeout: WAIT });
    });

    const policy = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.policy}/review`;
    await step(STEPS.admin[2], async () => {
      await page.goto(`${origin}${policy}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("tab", { name: /Email by stage/ }).click().catch(async () => {
        await page.getByText("Email by stage", { exact: true }).first().click();
      });
      await page.getByRole("radio", { name: /Started, not sent/ }).check();
      await page.getByRole("radio", { name: /Started, not sent/ }).locator("..").getByText("2", { exact: true }).waitFor({ timeout: WAIT });
      await page.getByLabel("Subject").fill("A reminder to finish your application");
      await page.getByLabel("Message").fill("You started an application and have not sent it. It is open until the deadline.");
      assert.equal(await page.getByRole("button", { name: /^Send to / }).isDisabled(), true, "send was open before a test");
      const before = (await messagesTo(PEOPLE.admin.email)).length;
      await page.getByRole("button", { name: "Send me a test" }).click();
      await waitForMessagesTo(PEOPLE.admin.email, { count: before + 1, timeoutMs: WAIT });
      await page.getByRole("button", { name: /^Send to 2 people$/ }).click();
      for (const who of [PEOPLE.gus, PEOPLE.hal]) {
        const mail = await waitForMessagesTo(who.email, { count: 1, timeoutMs: WAIT });
        assert.equal(mail.length, 1, `${who.displayName} was sent ${mail.length} emails`);
      }
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.dara, PEOPLE.elio, PEOPLE.finn]) {
        assert.equal((await settleMessagesTo(who.email, { settleMs: 200 })).length, 0, `${who.displayName} was sent an email at the stage`);
      }
    });

    await step(STEPS.admin[3], async () => {
      await page.getByText(/Sent from this tab · 1/).waitFor({ timeout: WAIT });
      assert.equal(await page.getByRole("button", { name: /^Send to 2 people$/ }).isDisabled(), true, "send is open again after sending");
      for (const who of [PEOPLE.gus, PEOPLE.hal]) {
        assert.equal((await settleMessagesTo(who.email, { settleMs: 500 })).length, 1, `${who.displayName} was sent a second email`);
      }
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
