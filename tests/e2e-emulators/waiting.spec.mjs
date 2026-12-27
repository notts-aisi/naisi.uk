/**
 * ACCOUNTS THAT ARE STILL WAITING FOR APPROVAL, in a real browser against the
 * emulators: an application sent by an account whose university email is not
 * confirmed (or that has none) is KEPT BACK until an admin lets it through,
 * and a place sent to a waiting account approves it only when its university
 * email is confirmed.
 *
 * Three seeded people: `unconfirmed` (an address, not confirmed: offered
 * "Confirm it now"), `waiting` (no address at all: no button) and
 * `confirmedWaiting` (an address, confirmed: not kept back).
 *
 * Each step that says "nobody sees it" looks at the WHOLE of what is true
 * before it says so: the lists have loaded (a name that is there is waited
 * for), the counts are read before and after, and the whole mailbox is
 * counted for the person's addresses.
 *
 * What is NOT here and is held by a unit test the same change added: a
 * letting through after the apply-by day keeps the ORIGINAL sent date and is
 * not late (`tests/intake-kept-back.test.mjs`), because the seed cannot put an
 * apply-by day between a send and a letting through.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMessage, hrefUrls, waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { INTAKE, PEOPLE, TERM, WORDS } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { sendAsSeeded } from "../../scripts/e2e/emulators/seedApplications.mjs";
import { seedDb } from "../../scripts/e2e/emulators/seed.mjs";
import { addressWords, applyModel, applyWords, confirmationWords, siteTime } from "../../scripts/e2e/emulators/words.mjs";
import { mailbox, newSitePage, openSiteBrowser, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const A = await addressWords();
const M = await applyModel();
const C = await confirmationWords();
const S = await siteTime();
const WAIT = 30_000;
const BASE = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}`;
const REVIEW = `${BASE}/review`;
const READ = `/applications/${TERM}/${INTAKE.foundations}`;
const APPLY = `/apply/${TERM}/${INTAKE.foundations}`;
const BLOCK_HEADING = /Sent, waiting for a check · (\d+) \((\d+) ready to let through\)/;
/**
 * The day, in London, the SERVER stored for somebody's sent application: read inside the step, never once at load, so a run that crosses
 * midnight in London compares the page with the day the site wrote and not with the day the file was read.
 */
async function sentDay(who, intake) {
  const stored = (await seedDb().doc(`intakeApplications/${TERM}__${intake}__${who.uid}`).get()).data();
  assert.ok(stored?.sentAt, `${who.displayName}'s application to ${intake} has no stored sent time`);
  return S.formatSiteDate(stored.sentAt.toDate(), { day: "numeric", month: "short", year: "numeric" });
}

/** Presses the named button once it is ENABLED: the page's buttons are disabled until React has taken the page over, and a press before that reaches nothing. */
async function pressEnabled(page, name) {
  const button = page.locator("button:not([disabled])").filter({ hasText: name }).first();
  await button.waitFor({ timeout: WAIT });
  await button.click();
}

/** Signs `who` in as a second identity and hands the page to `work`. */
async function as(browser, who, work) {
  const { context, page } = await newSitePage(browser);
  try {
    await stubRecaptchaOnLoopback(page, origin);
    await signInAs(page, who);
    return await work(page, context);
  } finally {
    await context.close();
  }
}

/** The "Sent" tile's number on the Review tab. */
async function sentTile(page) {
  await page.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: PEOPLE.bea.displayName }).first().waitFor({ timeout: WAIT });
  const found = /(\d+)\s*\n\s*Sent\s*\n/.exec(await page.locator("body").innerText());
  assert.ok(found, "the Sent count is not on the Review tab");
  return Number(found[1]);
}

/** Everything in the mailbox addressed to any of these. */
const mailFor = async (...addresses) => (await mailbox()).filter((m) => m.to.some((to) => addresses.includes(to)));

test("waiting: kept back, confirmed, let through, and a place that approves", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("waiting", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  const una = PEOPLE.unconfirmed;
  const addressesOfUna = [una.email, una.universityEmail];
  let tilesBefore = null;
  try {
    await signInAs(page, una);

    await step(STEPS.waiting[0], async () => {
      tilesBefore = {
        lead: await as(browser, PEOPLE.lead, sentTile),
        admin: await as(browser, PEOPLE.admin, sentTile),
      };
      await page.goto(`${origin}${APPLY}`, { waitUntil: "domcontentloaded" });
      const live = page.locator("button:not([disabled])").filter({ hasText: W.SAVE_AND_CONTINUE }).first();
      await live.waitFor({ timeout: WAIT });
      await page.getByLabel("What do you hope to get out of this?").fill(WORDS.hope);
      await page.getByRole("button", { name: W.SAVE_AND_CONTINUE }).click();
      await page.getByRole("heading", { name: "Your week" }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: W.SAVE_AND_CONTINUE }).click();
      await page.getByRole("heading", { name: "The reading" }).waitFor({ timeout: WAIT });
      await page.getByLabel("Explain what the first reading argues.").fill(WORDS.explain);
      await page.getByRole("button", { name: W.SAVE_AND_CONTINUE }).click();
      await page.getByRole("heading", { name: W.STEP_NAMES.time }).waitFor({ timeout: WAIT });
      // The main campus: the send waits for it.
      await page.getByRole("group", { name: "Your main campus" }).getByText("Sutton Bonington", { exact: true }).click();
      await page.getByRole("button", { name: W.SAVE_AND_CONTINUE }).click();
      await page.getByRole("heading", { name: W.STEP_NAMES.check }).waitFor({ timeout: WAIT });
      await page.getByText(W.KEPT_BACK_BEFORE_SENDING).first().waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: W.CONFIRM_NOW }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: W.SEND }).click();
      await page.waitForURL((url) => url.pathname === READ, { timeout: WAIT });
    });

    await step(STEPS.waiting[1], async () => {
      await page.getByText(W.keptBackSent(await sentDay(una, INTAKE.foundations))).first().waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: W.CONFIRM_NOW }).waitFor({ timeout: WAIT });
      assert.equal(await page.getByText(W.WHILE_WE_READ).count(), 0, "the usual line is shown beside the kept-back one");
      assert.deepEqual(await mailFor(...addressesOfUna), [], "an email went to somebody whose application is kept back");
      const everyoneNow = await mailbox();
      assert.ok(everyoneNow.length > 0, "the mailbox is empty, so a search of it proves nothing");
    });

    await step(STEPS.waiting[2], async () => {
      await as(browser, PEOPLE.reviewerOne, async (reviewer) => {
        await reviewer.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
        await reviewer.getByRole("link", { name: PEOPLE.bea.displayName }).first().waitFor({ timeout: WAIT });
        assert.equal(await reviewer.getByRole("link", { name: una.displayName }).count(), 0, "a reviewer's list has the kept-back application");
        const api = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications`;
        const real = await requestAs(reviewer, "GET", `${api}/${una.uid}`);
        const none = await requestAs(reviewer, "GET", `${api}/spec-nobody-has-this-id`);
        assert.equal(real.status, 404);
        assert.equal(real.status, none.status);
        assert.equal(real.text, none.text, "a reviewer is told something different for a kept-back application");
      });
      for (const [who, key] of [[PEOPLE.lead, "lead"], [PEOPLE.admin, "admin"]]) {
        await as(browser, who, async (staff) => {
          assert.equal(await sentTile(staff), tilesBefore[key], `${key}'s Sent count moved when a kept-back application was sent`);
          const heading = staff.getByText(BLOCK_HEADING);
          await heading.waitFor({ timeout: WAIT });
          assert.match(await heading.innerText(), /· 1 \(0 ready to let through\)/);
          await staff.getByText(una.displayName).first().waitFor({ timeout: WAIT });
          await staff.getByText("University email not confirmed").first().waitFor({ timeout: WAIT });
          if (key === "lead") {
            await staff.getByText("An admin lets these through.").first().waitFor({ timeout: WAIT });
            assert.equal(await staff.getByRole("button", { name: "Let it into review" }).count(), 0, "a lead has the button");
            const pressed = await requestAs(staff, "POST", `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${una.uid}/let-through`, {});
            assert.equal(pressed.status, 403);
            assert.equal(pressed.json?.error, M.KEPT_BACK_ONLY_ADMINS);
          } else {
            await staff.getByRole("button", { name: "Let it into review" }).waitFor({ timeout: WAIT });
          }
        });
      }
    });

    await step(STEPS.waiting[3], async () => {
      // The address is a made-up one on a university subdomain, the one thing in the seed that is not on a reserved
      // domain: before it is used, the mailbox must already hold what this run's server has sent, which only the
      // catcher on this machine could have been handed (the server's mail settings and its blocker say the same).
      const before = (await mailbox()).length;
      assert.ok(before > 0, "the mail catcher holds nothing this run sent, so there is no proof the server's mail goes to it");
      await page.goto(`${origin}${READ}`, { waitUntil: "domcontentloaded" });
      await pressEnabled(page, W.CONFIRM_NOW);
      const [summary] = await waitForMessagesTo(una.universityEmail, { count: 1, timeoutMs: WAIT });
      assert.equal((await mailbox()).length, before + 1, "pressing the button sent something other than one email");
      const message = await getMessage(summary.ID);
      assert.equal(message.Subject, "Verify your university email for NAISI");
      const links = [...new Set(hrefUrls(message.HTML).filter((l) => l.startsWith(`${origin}/verify-email/`)))];
      assert.equal(links.length, 1);
      const tab = await page.context().newPage();
      try {
        await tab.goto(links[0], { waitUntil: "domcontentloaded" });
        await tab.getByRole("heading", { name: "University email verified" }).waitFor({ timeout: WAIT });
        await tab.getByRole("link", { name: "Back to where you were" }).click();
        await tab.waitForURL((url) => url.pathname === READ, { timeout: WAIT });
      } finally {
        await tab.close();
      }
      for (const who of [PEOPLE.lead, PEOPLE.admin]) {
        await as(browser, who, async (staff) => {
          await staff.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
          await staff.getByText("Email confirmed, ready to let through").first().waitFor({ timeout: WAIT });
          await staff.getByText(BLOCK_HEADING).filter({ hasText: "(1 ready to let through)" }).waitFor({ timeout: WAIT });
          if (who === PEOPLE.lead) assert.equal(await staff.getByRole("button", { name: "Let it into review" }).count(), 0, "confirming gave the lead a button");
        });
      }
      assert.deepEqual(
        (await mailFor(una.email)).map((m) => m.subject),
        [],
        "confirming the address sent the application's receipt: only an admin's letting it through may",
      );
    });

    await step(STEPS.waiting[4], async () => {
      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
        await admin.getByRole("button", { name: "Let it into review" }).click();
        await admin.getByText(BLOCK_HEADING).waitFor({ state: "detached", timeout: WAIT });
        assert.equal(await sentTile(admin), tilesBefore.admin + 1, "the Sent count did not take it in");
      });
      await as(browser, PEOPLE.reviewerOne, async (reviewer) => {
        await reviewer.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
        await reviewer.getByRole("link", { name: una.displayName }).first().waitFor({ timeout: WAIT });
      });
      const receipts = await waitForMessagesTo(una.email, { count: 1, timeoutMs: WAIT });
      assert.equal(receipts.length, 1);
      const lines = C.confirmationLines({ course: "Foundations Fellowship", term: "Spring 2027", applicationUrl: `${origin}${READ}` });
      assert.equal(receipts[0].Subject, lines.subject);
      assert.equal((await mailFor(una.email)).length, 1, "more than one receipt arrived");
    });

    await step(STEPS.waiting[5], async () => {
      const wren = PEOPLE.waiting;
      await sendAsSeeded(wren, INTAKE.foundations, "Wren writes:");
      await as(browser, wren, async (own) => {
        await own.goto(`${origin}${READ}`, { waitUntil: "domcontentloaded" });
        await own.getByText(W.keptBackSent(await sentDay(wren, INTAKE.foundations), true)).first().waitFor({ timeout: WAIT });
        // A form to add an address sits under the sentence (the second waiting spec drives it): not a button for an address there is none of.
        await own.getByText(A.ADD_ADDRESS_LINE).waitFor({ timeout: WAIT });
        assert.equal(await own.getByText(A.USE_DIFFERENT_ADDRESS).count(), 0, "an account with no address is offered a different one");
        assert.equal(await own.getByText("your university email is confirmed").count(), 0, "an account with no address is told to confirm one");
      });
      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
        await admin.getByText("No university email").first().waitFor({ timeout: WAIT });
        await admin.getByRole("button", { name: "Let it into review" }).click();
        await admin.getByText(BLOCK_HEADING).waitFor({ state: "detached", timeout: WAIT });
      });
      await as(browser, PEOPLE.lead, async (lead) => {
        await lead.goto(`${origin}${REVIEW}/applications/${wren.uid}`, { waitUntil: "domcontentloaded" });
        await lead.getByRole("heading", { name: wren.displayName }).waitFor({ timeout: WAIT });
        await lead.getByRole("button", { name: "Accept", exact: true }).click();
        await lead.getByRole("button", { name: "Add to Ready to send" }).click();
        await lead.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });
        await lead.goto(`${origin}${BASE}/ready`, { waitUntil: "domcontentloaded" });
        await lead.getByRole("button", { name: `Send ${wren.displayName}’s decision` }).click();
        await lead.getByText(`${wren.displayName}’s account is still waiting, because their university email isn’t confirmed. Approve them from Approvals once it is.`).waitFor({ timeout: WAIT });
      });
      await as(browser, wren, async (own) => {
        await own.goto(`${origin}/learn`, { waitUntil: "domcontentloaded" });
        await own.waitForURL((url) => url.pathname === "/pending-approval", { timeout: WAIT });
      });
      assert.equal((await seedDb().doc(`users/${wren.uid}`).get()).data().role, "pending", "the account was approved though its university email is not confirmed");
    });

    await step(STEPS.waiting[6], async () => {
      const corin = PEOPLE.confirmedWaiting;
      await sendAsSeeded(corin, INTAKE.foundations, "Corin writes:");
      const before = (await seedDb().doc(`users/${corin.uid}`).get()).data();
      assert.equal(before.role, "pending");
      assert.ok(!before.approvedAt, "the account was already approved");
      await as(browser, PEOPLE.lead, async (lead) => {
        await lead.goto(`${origin}${REVIEW}/applications/${corin.uid}`, { waitUntil: "domcontentloaded" });
        await lead.getByRole("heading", { name: corin.displayName }).waitFor({ timeout: WAIT });
        await lead.getByRole("button", { name: "Accept", exact: true }).click();
        await lead.getByRole("button", { name: "Add to Ready to send" }).click();
        await lead.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });
        await lead.goto(`${origin}${BASE}/ready`, { waitUntil: "domcontentloaded" });
        const sent = lead.waitForResponse((res) => /\/decide\/send$/.test(new URL(res.url()).pathname) && res.request().method() === "POST");
        await lead.getByRole("button", { name: `Send ${corin.displayName}’s decision` }).click();
        assert.equal((await sent).status(), 200);
      });
      const after = (await seedDb().doc(`users/${corin.uid}`).get()).data();
      assert.equal(after.role, "member", "a place did not approve a waiting account whose university email is confirmed");
      assert.equal(after.approvedBy, PEOPLE.lead.uid, "the approval does not record who sent the place");
      assert.ok(after.approvedAt && Math.abs(after.approvedAt.toDate().getTime() - Date.now()) < 5 * 60 * 1000, "the approval does not record when");
      await as(browser, corin, async (own) => {
        await own.goto(`${origin}/learn`, { waitUntil: "domcontentloaded" });
        assert.equal(new URL(own.url()).pathname === "/pending-approval", false, "an approved person still lands on the waiting page");
        await own.getByRole("heading").first().waitFor({ timeout: WAIT });
      });
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
