/**
 * A REVIEWER'S JOURNEY, in a real browser against the emulators: their queue,
 * one application read and reviewed, what another reviewer is shown of it, and
 * a search of everything their browser received for what a reviewer must never
 * be sent (an applicant's email address, anything of the two outside checks).
 *
 * The reviewers are seeded SU-recognised committee, named on the Foundations
 * Fellowship's intake and on nothing else; the applications they read were sent
 * through the site's own routes by the seed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { newIdentityPage } from "../../scripts/e2e/lib/browser.mjs";
import { INTAKE, PEOPLE, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { openSiteBrowser, recordEverythingReceived, recorderFor, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const WAIT = 30_000;
const REVIEW = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review`;
const applicationPage = (uid) => `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${uid}`;

/** What an outside check leaves on a page or in a response. */
const OUTSIDE_CHECK_KEYS = ["pangram", "Pangram", "fraction_ai", "fractionAi", "claudeRead", "ClaudeRead", "assessment"];

test("reviewer: queue, a review submitted, nothing private received", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("reviewer", t, page);
  const received = recordEverythingReceived(page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await signInAs(page, PEOPLE.reviewerOne);

    await step(STEPS.reviewer[0], async () => {
      await page.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: /My queue/ }).waitFor({ timeout: WAIT });
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.dara, PEOPLE.elio, PEOPLE.finn]) {
        await page.getByRole("link", { name: who.displayName }).first().waitFor({ timeout: WAIT });
      }
      assert.equal(await page.getByRole("link", { name: PEOPLE.gus.displayName }).count(), 0, "somebody who never sent is in the queue");
      const text = await page.locator("main").innerText();
      assert.ok(!/@/.test(text), "the queue shows an address");
    });

    await step(STEPS.reviewer[1], async () => {
      await page.getByRole("link", { name: PEOPLE.bea.displayName }).first().click();
      await page.waitForURL((url) => url.pathname === applicationPage(PEOPLE.bea.uid), { timeout: WAIT });
      await page.getByRole("heading", { name: PEOPLE.bea.displayName }).waitFor({ timeout: WAIT });
      assert.ok(!(await page.locator("body").innerText()).includes(PEOPLE.bea.email), "the reviewer was shown an address");
      // Score the first scored question, note it, lean, flag, submit.
      await page.getByRole("group", { name: /Your score for: What do you hope/ }).getByRole("button", { name: "4", exact: true }).click();
      await page.getByLabel(/Note on the answer to: What do you hope/).fill("Clear about what they want.");
      await page.getByLabel("Your overall impression").fill("A thoughtful applicant.");
      await page.getByRole("radio", { name: "Accept" }).check();
      await page.getByRole("button", { name: "+ Standout" }).click();
      await page.getByLabel("Reason for the flag").fill("Wrote about changing their mind.");
      await page.getByRole("button", { name: "Submit my review" }).click();
      await page.getByText("Your review is submitted.").waitFor({ timeout: WAIT });
    });

    await step(STEPS.reviewer[2], async () => {
      await page.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: /My queue · 4 left of 5/ }).waitFor({ timeout: WAIT });
      assert.ok(await page.getByText("Submitted", { exact: true }).first().isVisible());
      const { context, page: other } = await newIdentityPage(browser);
      try {
        await stubRecaptchaOnLoopback(other, origin);
        await signInAs(other, PEOPLE.reviewerTwo);
        await other.goto(`${origin}${applicationPage(PEOPLE.bea.uid)}`, { waitUntil: "domcontentloaded" });
        await other.getByRole("heading", { name: PEOPLE.bea.displayName }).waitFor({ timeout: WAIT });
        assert.equal(await other.getByRole("radio", { name: "Accept" }).isChecked(), false, "another reviewer was shown a lean");
        assert.equal(await other.getByLabel("Your overall impression").inputValue(), "");
        assert.equal(await other.getByRole("button", { name: "4", exact: true }).first().getAttribute("aria-pressed"), "false", "another reviewer was shown a score");
        assert.equal(await other.getByRole("button", { name: "+ Standout" }).getAttribute("aria-pressed"), "false", "another reviewer was shown a flag");
        const text = await other.locator("body").innerText();
        assert.ok(!text.includes("Wrote about changing their mind"), "another reviewer was shown a flag reason");
        assert.ok(!text.includes("A thoughtful applicant"), "another reviewer was shown a note");
      } finally {
        await context.close();
      }
    });

    await step(STEPS.reviewer[3], async () => {
      await page.goto(`${origin}${applicationPage(PEOPLE.finn.uid)}`, { waitUntil: "domcontentloaded" });
      const open = page.getByRole("link", { name: /^Open docs\.google\.com/ });
      await open.waitFor({ timeout: WAIT });
      assert.equal(await open.getAttribute("target"), "_blank");
      assert.match((await open.getAttribute("rel")) ?? "", /noopener/);
      assert.match((await open.textContent()) ?? "", /^Open docs\.google\.com/, "the button does not name the site first");
    });

    await step(STEPS.reviewer[4], async () => {
      // One more page, so the search covers the queue, an application and the reader.
      await page.goto(`${origin}${applicationPage(PEOPLE.carl.uid)}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: PEOPLE.carl.displayName }).waitFor({ timeout: WAIT });
      const everything = await received.all();
      assert.ok(everything.length >= 4, "the recorder saw almost nothing, so the search below would prove nothing");
      const applicants = [PEOPLE.bea, PEOPLE.carl, PEOPLE.dara, PEOPLE.elio, PEOPLE.finn, PEOPLE.gus];
      const addresses = applicants.flatMap((p) => [p.email, p.universityEmail]);
      for (const { url, text } of everything) {
        for (const address of addresses) assert.ok(!text.includes(address), `${url} carried ${address}`);
        for (const key of OUTSIDE_CHECK_KEYS) assert.ok(!text.includes(key), `${url} carried ${JSON.stringify(key)}`);
      }
      const rendered = await page.content();
      for (const address of addresses) assert.ok(!rendered.includes(address), `the page carried ${address}`);
    });
  } finally {
    received.stop();
    recorder.writeMarker();
    await browser.close();
  }
});
