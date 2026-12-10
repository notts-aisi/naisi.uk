/**
 * AN ADMIN'S JOURNEY through the three things only an admin does: a course's
 * testimonials with a switch for every line, the outside check on one
 * application, and an email to everybody at a stage.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FAKE_CLAUDE_WORDS } from "../../scripts/e2e/lib/fakeClaude.mjs";
import { waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { STAND_IN_READING } from "../../scripts/e2e/emulators/standIns.mjs";
import { COURSE, INTAKE, PEOPLE, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { createLoader } from "../../tests/lib/tsLoader.mjs";
import { mailbox, newSitePage, openSiteBrowser, recorderFor, requestAs, signInAs, target, waitForMailboxCount } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const { loadTs } = createLoader();
const T = await loadTs("lib/testimonials/words.ts");
const WAIT = 30_000;
const RUN = Date.now().toString(36);
const PUBLISHED = { quote: `The reading groups changed how I read every claim about AI (${RUN}).`, name: "Pippa Hartley", school: "Quillmere Sixth Form" };
const UNPUBLISHED = { quote: `This one was written down and never published (${RUN}).`, name: "Quentin Aldersey", school: "Marlowe Academy" };
const COURSE_PAGE = `/courses/${COURSE.foundations}`;
const STAGE_API = `/api/admissions/forms/${TERM}/programmes/${INTAKE.policy}/stage-emails`;

/** Adds one testimonial through the editor: the name's switch on, the school's left off, published or not. */
async function addTestimonial(page, { quote, name, school }, published) {
  await page.getByRole("button", { name: T.SCREEN.add }).click();
  const editor = page.locator("section[aria-labelledby='testimonial-editor-title']");
  await editor.locator("#t-quote").fill(quote);
  await editor.locator("#t-term").fill("Autumn 2026");
  await editor.locator("#t-name").fill(name);
  await editor.locator("#t-school").fill(school);
  await editor.locator("#t-consent-on").fill("2026-11-02");
  await editor.locator("#t-consent-how").fill("by email");
  if (published) await editor.locator("label").filter({ hasText: T.SCREEN.published }).first().click();
  await editor.locator("label").filter({ hasText: `${T.FIELD_LABELS.name}:` }).filter({ hasText: T.SCREEN.switchedOff }).click();
  await editor.getByRole("button", { name: T.SCREEN.save, exact: true }).click();
  await page.getByText(quote).first().waitFor({ timeout: WAIT });
  // The editor stays on what was just saved: close it, so the next add starts a new one.
  await editor.getByRole("button", { name: T.SCREEN.close, exact: true }).click();
}

test("admin: testimonials, the two outside checks, email by stage", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("admin", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await signInAs(page, PEOPLE.admin);

    await step(STEPS.admin[0], async () => {
      await page.goto(`${origin}/admin/courses/${COURSE.foundations}?tab=testimonials`, { waitUntil: "domcontentloaded" });
      await addTestimonial(page, PUBLISHED, true);
      await addTestimonial(page, UNPUBLISHED, false);

      const { context, page: visitor } = await newSitePage(browser);
      try {
        await visitor.goto(`${origin}${COURSE_PAGE}`, { waitUntil: "domcontentloaded" });
        await visitor.getByRole("heading", { name: T.PUBLIC_HEADING }).waitFor({ timeout: WAIT });
        const html = await visitor.content();
        assert.ok(html.includes(PUBLISHED.quote), "the published quote is not on the public course page");
        assert.ok(html.includes(PUBLISHED.name), "a line switched on is not on the public course page");
        assert.ok(!html.includes(PUBLISHED.school), "a line switched off is on the public course page");
        assert.ok(!html.includes(UNPUBLISHED.quote), "an unpublished testimonial's quote is on the public course page");
        assert.ok(!html.includes(UNPUBLISHED.name), "an unpublished testimonial's name is on the public course page");
        assert.ok(!html.includes(UNPUBLISHED.school));
      } finally {
        await context.close();
      }
    });

    await step(STEPS.admin[1], async () => {
      await page.goto(`${origin}/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${PEOPLE.bea.uid}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: PEOPLE.bea.displayName }).waitFor({ timeout: WAIT });
      const block = page.getByRole("region", { name: /Pangram and Claude, admins only/ });
      await block.waitFor({ timeout: WAIT });
      assert.equal(await block.getByText(/Pangram isn’t set up|Claude isn’t set up/).count(), 0);
      assert.equal(await block.getByText(STAND_IN_READING.headline).count(), 0, "a result is on the page before the button was pressed");
      await block.getByRole("button", { name: "Run the Pangram check" }).click();
      await block.getByRole("button", { name: "Check again" }).waitFor({ timeout: WAIT });
      // The stand-in's fixed headline, shown under each long answer that was long enough to read.
      await block.getByText(STAND_IN_READING.headline).first().waitFor({ timeout: WAIT });
      await block.getByText(/Last run .* by Ada/).first().waitFor({ timeout: WAIT });
      assert.equal(await block.getByText(FAKE_CLAUDE_WORDS.readSummary).count(), 0, "Claude's read is on the page before its button was pressed");
      await block.getByRole("button", { name: "Ask Claude for a read" }).click();
      await block.getByRole("button", { name: "Read again" }).waitFor({ timeout: WAIT });
      await block.getByText(FAKE_CLAUDE_WORDS.readSummary).first().waitFor({ timeout: WAIT });
    });

    // The stage email's own state, shared by the two steps below.
    let recordId = null;
    let group = null;
    const subject = "A reminder to finish your application";
    const message = "You started an application and have not sent it. It is open until the deadline.";
    const everyoneBefore = await mailbox();
    let afterTest = null;

    await step(STEPS.admin[2], async () => {
      await page.goto(`${origin}/admin/admissions/forms/${TERM}/programmes/${INTAKE.policy}/review`, { waitUntil: "domcontentloaded" });
      await page.getByText("Email by stage", { exact: true }).first().click();
      const radio = page.getByRole("radio", { name: /Started, not sent/ });
      await radio.check();
      await radio.locator("..").getByText("2", { exact: true }).waitFor({ timeout: WAIT });
      const view = await requestAs(page, "GET", STAGE_API);
      group = view.json.groups.find((each) => /Started, not sent/.test(each.label))?.id;
      assert.ok(group, "the group of people who started and did not send was not found");
      await page.getByLabel("Subject").fill(subject);
      await page.getByLabel("Message").fill(message);
      assert.equal(await page.getByRole("button", { name: /^Send to / }).isDisabled(), true, "send was open before a test");
      const tested = page.waitForResponse((res) => res.url().endsWith("/stage-emails/test") && res.request().method() === "POST");
      await page.getByRole("button", { name: "Send me a test" }).click();
      recordId = (await (await tested).json()).recordId;
      assert.ok(recordId, "the test did not name its record");
      afterTest = await waitForMailboxCount(everyoneBefore.length + 1);
      assert.deepEqual(afterTest.slice(everyoneBefore.length).flatMap((m) => m.to), [PEOPLE.admin.email], "the test went to somebody other than the admin");
      const sent = page.waitForResponse((res) => res.url().endsWith("/stage-emails/send") && res.request().method() === "POST");
      await page.getByRole("button", { name: /^Send to 2 people$/ }).click();
      assert.equal((await sent).status(), 200);
      // The whole mailbox: the test, and exactly one for each of the two, and nobody else.
      const all = await waitForMailboxCount(everyoneBefore.length + 3);
      assert.deepEqual(
        all.slice(everyoneBefore.length).flatMap((m) => m.to).sort(),
        [PEOPLE.admin.email, PEOPLE.gus.email, PEOPLE.hal.email].sort(),
        "the mailbox grew by something other than the test and the two who started",
      );
      for (const who of [PEOPLE.gus, PEOPLE.hal]) await waitForMessagesTo(who.email, { count: 1, timeoutMs: WAIT });
    });

    await step(STEPS.admin[3], async () => {
      const total = everyoneBefore.length + 3;
      assert.equal((await mailbox()).length, total);
      await page.getByText(/Sent from this tab · 1/).waitFor({ timeout: WAIT });
      // The button, which cannot be pressed (Playwright refuses a click on a disabled button, so this asserts it)...
      const again = page.getByRole("button", { name: /^Send to 2 people$/ });
      assert.equal(await again.isDisabled(), true, "send is open again after sending");
      // ...and the same request again, which the site refuses, or sends to nobody.
      const second = await requestAs(page, "POST", `${STAGE_API}/send`, { recordId, group, subject, body: message });
      const sentToNobody = second.status === 200 && Number(second.json?.sent ?? 0) === 0;
      assert.ok(second.status >= 400 || sentToNobody, `a second send answered ${second.status} ${second.text.slice(0, 200)}`);
      assert.equal((await mailbox()).length, total, "a second send put mail in the mailbox");
      for (const who of [PEOPLE.gus, PEOPLE.hal]) assert.equal((await mailbox()).filter((m) => m.to.includes(who.email)).length, 1, `${who.displayName} was sent a second email`);
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
