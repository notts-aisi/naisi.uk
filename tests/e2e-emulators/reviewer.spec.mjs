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
import { FAKE_CLAUDE_WORDS } from "../../scripts/e2e/lib/fakeClaude.mjs";
import { STAND_IN_READING } from "../../scripts/e2e/emulators/standIns.mjs";
import { INTAKE, PEOPLE, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { openSiteBrowser, recordEverythingReceived, recorderFor, signInAs, stubRecaptchaOnLoopback, target, newSitePage } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const WAIT = 30_000;
const REVIEW = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review`;
const applicationPage = (uid) => `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${uid}`;

/**
 * What an outside check leaves on a page or in a response: the names of its fields, and the words of the two
 * stand-ins' answers, which the admin spec has put on Bea's application before this spec runs (the order of the
 * specs is load-bearing here, and the step checks the results are there).
 */
const OUTSIDE_CHECK_KEYS = ["pangram", "Pangram", "fraction_ai", "fractionAi", "claudeRead", "ClaudeRead", "assessment"];
const OUTSIDE_CHECK_WORDS = [STAND_IN_READING.headline, FAKE_CLAUDE_WORDS.readSummary, FAKE_CLAUDE_WORDS.readStrength];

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
      const { context, page: other } = await newSitePage(browser);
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
      // A search that finds nothing proves nothing unless there was something to find: an admin's page for Bea shows
      // both results (the admin spec presses both buttons on her application, and runs before this one).
      const { context: adminContext, page: admin } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(admin, origin);
        await signInAs(admin, PEOPLE.admin);
        await admin.goto(`${origin}${applicationPage(PEOPLE.bea.uid)}`, { waitUntil: "domcontentloaded" });
        await admin.getByText(STAND_IN_READING.headline).first().waitFor({ timeout: WAIT });
        await admin.getByText(FAKE_CLAUDE_WORDS.readSummary).first().waitFor({ timeout: WAIT });
      } finally {
        await adminContext.close();
      }
      // Two more pages, loaded whole (a page loaded by a click arrives as a stream the recorder cannot always read
      // back), so the search covers the queue, the application the results sit on, and another.
      await page.goto(`${origin}${applicationPage(PEOPLE.bea.uid)}`, { waitUntil: "domcontentloaded" });
      await page.getByText("Bea writes:").first().waitFor({ timeout: WAIT });
      await page.goto(`${origin}${applicationPage(PEOPLE.carl.uid)}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: PEOPLE.carl.displayName }).waitFor({ timeout: WAIT });
      const everything = await received.all();
      assert.ok(everything.length >= 4, "the recorder saw almost nothing, so the search below would prove nothing");
      for (const who of [PEOPLE.bea, PEOPLE.carl]) {
        assert.ok(everything.some((r) => r.url.includes(who.uid)), `the search never saw a response about ${who.displayName}'s application`);
      }
      // Where the results would be: a response that carries Bea's answers themselves, which is the application as the reviewer is sent it.
      assert.ok(
        everything.some((r) => r.url.endsWith(PEOPLE.bea.uid) && r.text.includes("Bea writes:")),
        `the search saw no response carrying Bea's answers, where the results would be (${everything.length} responses: ${everything.map((r) => `${r.url} ${r.text.length}`).slice(0, 14).join("; ")})`,
      );
      const applicants = [PEOPLE.bea, PEOPLE.carl, PEOPLE.dara, PEOPLE.elio, PEOPLE.finn, PEOPLE.gus];
      const addresses = applicants.flatMap((p) => [p.email, p.universityEmail]);
      // The site's public privacy policy names the two outside services in its own text, and a browser may fetch that
      // page ahead of a press on a link to it, on some loads and not others. It is the same page for everybody and
      // holds nobody's results, so the search for the services' NAMES leaves it out. Every address and the stand-in
      // results' own words are still searched for there, as everywhere.
      const publicPolicy = (url) => url === "/privacy" || url.startsWith("/privacy/");
      for (const { url, text } of everything) {
        for (const address of addresses) assert.ok(!text.includes(address), `${url} carried ${address}`);
        for (const word of OUTSIDE_CHECK_WORDS) assert.ok(!text.includes(word), `${url} carried ${JSON.stringify(word)}`);
        if (publicPolicy(url)) continue;
        for (const key of OUTSIDE_CHECK_KEYS) assert.ok(!text.includes(key), `${url} carried ${JSON.stringify(key)}`);
      }
      // The names were searched for in something: the application as the reviewer is sent it is not the policy.
      assert.ok(everything.some((r) => !publicPolicy(r.url) && r.url.endsWith(PEOPLE.bea.uid)), "every response about Bea's application was left out of the search for the services' names");
      const rendered = await page.content();
      for (const address of addresses) assert.ok(!rendered.includes(address), `the page carried ${address}`);
      for (const word of OUTSIDE_CHECK_WORDS) assert.ok(!rendered.includes(word), `the page carried ${JSON.stringify(word)}`);
    });
  } finally {
    received.stop();
    recorder.writeMarker();
    await browser.close();
  }
});
