/**
 * STEPS FOR BEHAVIOUR THAT IS BEING BUILT IN ANOTHER CHANGE and is not in this
 * build. Written against the words that change will put on screen, kept in a
 * file of their own, and left out of the job's run (the runner skips this file
 * unless it is given `--arriving`). Until that change has merged and these
 * steps have been made to pass against it, every row of
 * tests/e2e-emulators/AUDIT-CHECKS.md that names one of them is marked
 * pending.
 *
 * What each step expects is what the change describes: nothing here has been
 * run against the behaviour, so a step may need its locators adjusted when it
 * is first run against the merged code. The seeded waiting account (`waiting`)
 * is the one the first steps use.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { messagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { newIdentityPage } from "../../scripts/e2e/lib/browser.mjs";
import { INTAKE, PEOPLE, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { sendAsSeeded } from "../../scripts/e2e/emulators/seedApplications.mjs";
import { openSiteBrowser, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const WAIT = 30_000;
const READ = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review`;
const application = (who) => `${READ}/applications/${who.uid}`;

/** Opens a second identity, signed in as `who`, and hands it to `work`. */
async function as(browser, who, work) {
  const { context, page } = await newIdentityPage(browser);
  try {
    await stubRecaptchaOnLoopback(page, origin);
    await signInAs(page, who);
    return await work(page);
  } finally {
    await context.close();
  }
}

test("arriving: behaviour that is not in this build yet", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("arriving", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await step(STEPS.arriving[0], async () => {
      await sendAsSeeded(PEOPLE.waiting, INTAKE.foundations, "Wren writes:");
      await as(browser, PEOPLE.waiting, async (waiting) => {
        await waiting.goto(`${origin}/applications/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await waiting.getByText(/We'll read it once your university email is confirmed and we've checked your account\./i).waitFor({ timeout: WAIT });
      });
      await as(browser, PEOPLE.reviewerOne, async (reviewer) => {
        await reviewer.goto(`${origin}${READ}`, { waitUntil: "domcontentloaded" });
        await reviewer.getByRole("heading", { name: /My queue/ }).waitFor({ timeout: WAIT });
        assert.equal(await reviewer.getByRole("link", { name: PEOPLE.waiting.displayName }).count(), 0, "a kept-back application is in a reviewer's queue");
      });
      await as(browser, PEOPLE.lead, async (lead) => {
        await lead.goto(`${origin}${application(PEOPLE.waiting)}`, { waitUntil: "domcontentloaded" });
        await lead.getByText("Sent, waiting for a check").first().waitFor({ timeout: WAIT });
        assert.equal(await lead.getByRole("button", { name: "Let it into review" }).count(), 0, "a lead can let an application into review");
      });
      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${application(PEOPLE.waiting)}`, { waitUntil: "domcontentloaded" });
        await admin.getByText("Sent, waiting for a check").first().waitFor({ timeout: WAIT });
        await admin.getByRole("button", { name: "Let it into review" }).click();
      });
      await as(browser, PEOPLE.reviewerOne, async (reviewer) => {
        await reviewer.goto(`${origin}${READ}`, { waitUntil: "domcontentloaded" });
        await reviewer.getByRole("link", { name: PEOPLE.waiting.displayName }).waitFor({ timeout: WAIT });
      });
    });

    await step(STEPS.arriving[1], async () => {
      // The receipt comes only once the application is let through: nothing before, one after.
      const mails = await messagesTo(PEOPLE.waiting.email);
      assert.equal(mails.filter((m) => /We have your application/.test(m.Subject)).length, 1, "the receipt was not sent when the application was let through");
    });

    await step(STEPS.arriving[2], async () => {
      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${application(PEOPLE.bea)}`, { waitUntil: "domcontentloaded" });
        await admin.getByText("Access requirements").first().waitFor({ timeout: WAIT });
      });
      for (const who of [PEOPLE.lead, PEOPLE.reviewerOne]) {
        await as(browser, who, async (other) => {
          await other.goto(`${origin}${application(PEOPLE.bea)}`, { waitUntil: "domcontentloaded" });
          await other.getByRole("heading", { name: PEOPLE.bea.displayName }).waitFor({ timeout: WAIT });
          assert.equal(await other.getByText("Access requirements").count(), 0, `${who.displayName} was shown the access requirements marker`);
        });
      }
    });

    await step(STEPS.arriving[3], async () => {
      await as(browser, PEOPLE.carl, async (carl) => {
        const url = `/api/admissions/forms/${TERM}/intakes/${INTAKE.foundations}/application`;
        const plain = await requestAs(carl, "PUT", url, { kind: "answers", setId: "fd-reading", answers: { link: "http://docs.google.com/document/d/x" } });
        assert.ok(plain.status >= 400 && plain.status < 500, `an http link answer answered ${plain.status}`);
        const elsewhere = await requestAs(carl, "PUT", url, { kind: "answers", setId: "fd-reading", answers: { link: "https://example.com/not-drive" } });
        assert.ok(elsewhere.status >= 400 && elsewhere.status < 500, `a link outside Drive and Docs answered ${elsewhere.status}`);
      });
    });

    await step(STEPS.arriving[4], async () => {
      // An account with a sign-in and no profile is sent to finish joining, and brought back after.
      throw new Error("Not written yet: it needs the merged change. Sign in with no profile, open an apply page, finish joining, land on the apply page.");
    });

    await step(STEPS.arriving[5], async () => {
      throw new Error("Not written yet: it needs the merged change. Send an accept to the waiting account and read the approval, with who and when, on its account.");
    });

    await step(STEPS.arriving[6], async () => {
      throw new Error("Not written yet: it needs the merged change. On a test screen, choose the sender or the shared inbox, read the mail in the catcher, and check no other address is offered.");
    });

    await step(STEPS.arriving[7], async () => {
      await as(browser, PEOPLE.waiting, async (waiting) => {
        await waiting.goto(`${origin}/applications/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await waiting.getByRole("button", { name: "Confirm it now" }).waitFor({ timeout: WAIT });
        await waiting.goto(`${origin}/apply/${TERM}/${INTAKE.policy}`, { waitUntil: "domcontentloaded" });
        await waiting.getByRole("button", { name: /Check and send/ }).first().click();
        await waiting.getByRole("button", { name: "Confirm it now" }).waitFor({ timeout: WAIT });
      });
    });

    await step(STEPS.arriving[8], async () => {
      await as(browser, PEOPLE.lead, async (lead) => {
        await lead.goto(`${origin}${READ}`, { waitUntil: "domcontentloaded" });
        await lead.getByText("Email confirmed, ready to let through").first().waitFor({ timeout: WAIT });
        await lead.getByText(/Sent, waiting for a check · \d+ \(\d+ ready to let through\)/).waitFor({ timeout: WAIT });
        await lead.goto(`${origin}${application(PEOPLE.waiting)}`, { waitUntil: "domcontentloaded" });
        assert.equal(await lead.getByRole("button", { name: "Let it into review" }).count(), 0, "a lead can let an application into review");
      });
    });

    await step(STEPS.arriving[9], async () => {
      throw new Error("Not written yet: it needs the merged change and a seed that places the sent date before the apply-by date. Let a kept-back application through after the apply-by date and read that its sent date is the original one and that it is not marked late.");
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
