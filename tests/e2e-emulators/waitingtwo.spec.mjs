/**
 * WAITING ACCOUNTS, THE SECOND ROUND, in a real browser against the emulators: an account that is still waiting
 * adds or corrects its university address from "Confirm it now"; "Send n now" says how many accounts stayed waiting;
 * and an application kept back whose question changed is let through by an admin, with everything it said shown.
 *
 * It runs after every other spec (`SPEC_ORDER`): it sends applications of its own and changes one course's
 * questions, neither of which an earlier spec may meet.
 *
 * The question change is made by the SEED (a write to the emulator's database from this spec), not by the form
 * builder: the builder refuses to edit a course's questions once its application has been let through or sent, and
 * a kept-back one stamps no lock, so the builder could not be pointed at the state this step needs without
 * undoing what it protects. The route and the screens that read the result are the real ones.
 *
 * Each step that says "nothing was sent" counts the WHOLE mailbox before and after, and waits for a message that IS
 * there before it asserts one is not.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMessage, hrefUrls, waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { ADDED_ADDRESS, CONFIRMABLE_ADDRESS, CORRECTED_ADDRESS, INTAKE, MISTYPED_ADDRESS, PEOPLE, SETS, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { sendAsSeeded, sendAsSeededPolicy } from "../../scripts/e2e/emulators/seedApplications.mjs";
import { seedDb } from "../../scripts/e2e/emulators/seed.mjs";
import { addressWords, answerFitWords, applyWords, reviewModel, siteTime } from "../../scripts/e2e/emulators/words.mjs";
import { mailbox, newSitePage, openSiteBrowser, recorderFor, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const A = await addressWords();
const R = await reviewModel();
const F = await answerFitWords();
const S = await siteTime();
const WAIT = 30_000;
const FOUNDATIONS = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}`;
const POLICY = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.policy}`;
const READ = `/applications/${TERM}/${INTAKE.foundations}`;
const READ_POLICY = `/applications/${TERM}/${INTAKE.policy}`;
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

/** The stored account, as the emulator holds it. */
const account = async (who) => (await seedDb().doc(`users/${who.uid}`).get()).data();

/** Opens a confirmation link in a new tab of the person's own session, and waits for the page it lands on to draw. */
async function openLink(context, link) {
  const tab = await context.newPage();
  try {
    await tab.goto(link, { waitUntil: "domcontentloaded" });
    await tab.locator("h1").first().waitFor({ timeout: WAIT });
    return await tab.locator("h1").first().innerText();
  } finally {
    await tab.close();
  }
}

const linkOf = async (summary) => {
  const message = await getMessage(summary.ID);
  assert.equal(message.Subject, "Verify your university email for NAISI");
  const links = [...new Set(hrefUrls(message.HTML).filter((l) => l.startsWith(`${origin}/verify-email/`)))];
  assert.equal(links.length, 1);
  return links[0];
};

/** This person's row in "Sent, waiting for a check", the deciders' block of applications kept back. */
const waitingRow = (page, who) => page.getByRole("region", { name: R.WAITING_TITLE }).locator("li", { hasText: who.displayName });

/**
 * Waits for this person's row to leave "Sent, waiting for a check". The page takes it out only once the let-through
 * has answered and the list has been read again, so this is the page saying the application is in review. Never a
 * wait on the words of the row's button: it reads "Letting it through…" from the press itself, so such a wait ends
 * before the request has reached the server, and closing the page then can cancel it.
 */
const leftWaiting = (page, who) => waitingRow(page, who).waitFor({ state: "detached", timeout: WAIT });

/** Admin: lets this person's kept-back application into review, from their row. */
async function letIn(browser, intakeBase, who) {
  await as(browser, PEOPLE.admin, async (admin) => {
    await admin.goto(`${origin}${intakeBase}/review`, { waitUntil: "domcontentloaded" });
    // Found and pressed through the very row `leftWaiting` waits on, so a page whose markup no longer has it fails here, at the press.
    const row = waitingRow(admin, who).filter({ hasText: R.LET_THROUGH });
    await row.waitFor({ timeout: WAIT });
    await row.getByRole("button", { name: R.LET_THROUGH, exact: true }).click();
    await leftWaiting(admin, who);
  });
}

/** Lead: accepts this person and adds the decision to Ready to send. */
async function acceptAsLead(browser, who) {
  await as(browser, PEOPLE.lead, async (lead) => {
    await lead.goto(`${origin}${FOUNDATIONS}/review/applications/${who.uid}`, { waitUntil: "domcontentloaded" });
    await lead.getByRole("heading", { name: who.displayName }).waitFor({ timeout: WAIT });
    await lead.getByRole("button", { name: "Accept", exact: true }).click();
    await lead.getByRole("button", { name: "Add to Ready to send" }).click();
    await lead.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });
  });
}

test("waiting, the second round: a form for an address, a count of those still waiting, and nothing lost when a question changes", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("waitingtwo", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await step(STEPS.waitingtwo[0], async () => {
      const addie = PEOPLE.adder;
      await sendAsSeeded(addie, INTAKE.foundations, "Addie writes:");
      assert.equal((await account(addie)).profile.universityEmail ?? null, null, "the account already has an address");
      await as(browser, addie, async (own, context) => {
        await own.goto(`${origin}${READ}`, { waitUntil: "domcontentloaded" });
        // An account with no address is not told it needs one: the sentence is the short one, and a form sits under it.
        await own.getByText(W.keptBackSent(await sentDay(addie, INTAKE.foundations), true)).first().waitFor({ timeout: WAIT });
        await own.getByText(A.ADD_ADDRESS_LINE).waitFor({ timeout: WAIT });
        assert.equal(await own.getByText("your university email is confirmed").count(), 0, "an account with no address is told to confirm one");
        assert.equal(await own.getByText(A.USE_DIFFERENT_ADDRESS).count(), 0, "no address, yet a different one is offered");
        const before = (await mailbox()).length;
        assert.ok(before > 0, "the mailbox is empty, so counting it proves nothing");
        await own.getByLabel(A.ADDRESS_LABEL, { exact: true }).fill(ADDED_ADDRESS);
        await pressEnabled(own, W.CONFIRM_NOW);
        const [summary] = await waitForMessagesTo(ADDED_ADDRESS, { count: 1, timeoutMs: WAIT });
        assert.equal((await mailbox()).length, before + 1, "pressing the button sent something other than one email");
        const stored = await account(addie);
        assert.equal(stored.profile.universityEmail, ADDED_ADDRESS);
        assert.ok(!stored.profile.uniEmailVerifiedAt, "the address was stored as confirmed");
        await own.getByText(W.confirmEmailed(ADDED_ADDRESS, true)).waitFor({ timeout: WAIT });
        const link = await linkOf(summary);
        assert.equal(await openLink(context, link), "University email verified");
      });
      assert.ok((await account(addie)).profile.uniEmailVerifiedAt, "its link did not confirm the address");
      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${FOUNDATIONS}/review`, { waitUntil: "domcontentloaded" });
        const row = admin.locator("li", { hasText: addie.displayName }).first();
        await row.waitFor({ timeout: WAIT });
        await row.getByText("Email confirmed, ready to let through").waitFor({ timeout: WAIT });
      });
    });

    await step(STEPS.waitingtwo[1], async () => {
      const tamsin = PEOPLE.typo;
      await sendAsSeeded(tamsin, INTAKE.foundations, "Tamsin writes:");
      await as(browser, tamsin, async (own, context) => {
        await own.goto(`${origin}${READ}`, { waitUntil: "domcontentloaded" });
        await own.getByText(W.keptBackSent(await sentDay(tamsin, INTAKE.foundations))).first().waitFor({ timeout: WAIT });
        // The mistyped address is the one pressed first, as the plain button does.
        await pressEnabled(own, W.CONFIRM_NOW);
        const [wrong] = await waitForMessagesTo(MISTYPED_ADDRESS, { count: 1, timeoutMs: WAIT });
        const oldLink = await linkOf(wrong);
        await own.getByText(W.confirmEmailed(MISTYPED_ADDRESS, true)).waitFor({ timeout: WAIT });
        // A different address: the field opens filled with what is stored, and the correction is stored and emailed.
        await pressEnabled(own, A.USE_DIFFERENT_ADDRESS);
        const field = own.getByLabel(A.ADDRESS_LABEL, { exact: true });
        assert.equal(await field.inputValue(), MISTYPED_ADDRESS);
        const beforeCorrection = (await mailbox()).length;
        await field.fill(CORRECTED_ADDRESS);
        await pressEnabled(own, W.CONFIRM_NOW);
        const [right] = await waitForMessagesTo(CORRECTED_ADDRESS, { count: 1, timeoutMs: WAIT });
        assert.equal((await mailbox()).length, beforeCorrection + 1, "the correction sent something other than one email");
        assert.equal((await account(tamsin)).profile.universityEmail, CORRECTED_ADDRESS);
        // An address another account has confirmed is answered exactly as a free one (the same sentence on the screen), is
        // stored the same way (unconfirmed), and only that address's inbox is told, by the email the send route has always sent for such an address.
        await own.getByText(W.confirmEmailed(CORRECTED_ADDRESS, true)).waitFor({ timeout: WAIT });
        await pressEnabled(own, A.USE_DIFFERENT_ADDRESS);
        const beforeTaken = (await mailbox()).length;
        await own.getByLabel(A.ADDRESS_LABEL, { exact: true }).fill(CONFIRMABLE_ADDRESS);
        await pressEnabled(own, W.CONFIRM_NOW);
        await own.getByText(W.confirmEmailed(CONFIRMABLE_ADDRESS, true)).waitFor({ timeout: WAIT });
        const heldBy = await waitForMessagesTo(CONFIRMABLE_ADDRESS, { count: 2, timeoutMs: WAIT });
        assert.equal(heldBy.filter((m) => m.Subject === "You already have a NAISI account").length, 1, "that address's inbox was not told it already has an account");
        assert.equal((await mailbox()).length, beforeTaken + 1, "a taken address was sent more than the one email the send route sends for it");
        const takenStored = await account(tamsin);
        assert.equal(takenStored.profile.universityEmail, CONFIRMABLE_ADDRESS, "a taken address was not stored as a free one is");
        assert.ok(!takenStored.profile.uniEmailVerifiedAt, "a taken address was stored as confirmed");
        // The account goes back to the corrected address, whose link is then the newest again.
        await pressEnabled(own, A.USE_DIFFERENT_ADDRESS);
        await own.getByLabel(A.ADDRESS_LABEL, { exact: true }).fill(CORRECTED_ADDRESS);
        await pressEnabled(own, W.CONFIRM_NOW);
        // A link for this address went a moment ago, so the page may say it is on its way or that one was just sent.
        await own.getByText(W.confirmEmailed(CORRECTED_ADDRESS, true)).or(own.getByText(W.confirmEmailed(CORRECTED_ADDRESS, false))).first().waitFor({ timeout: WAIT });
        assert.equal((await account(tamsin)).profile.universityEmail, CORRECTED_ADDRESS);
        // The old link is for the old address: it confirms nothing, is not marked used, and the page says so.
        assert.equal(await openLink(context, oldLink), "This link is out of date");
        assert.ok(!(await account(tamsin)).profile.uniEmailVerifiedAt, "the link for the mistyped address confirmed the corrected one");
        const oldToken = oldLink.split("/verify-email/")[1].split("?")[0];
        assert.ok(!(await seedDb().doc(`emailVerifications/${oldToken}`).get()).data().verifiedAt, "the old link was marked used");
        const newLink = await linkOf(right);
        assert.equal(await openLink(context, newLink), "University email verified");
      });
      const stored = await account(tamsin);
      assert.equal(stored.profile.universityEmail, CORRECTED_ADDRESS);
      assert.ok(stored.profile.uniEmailVerifiedAt, "the new link did not confirm the corrected address");
      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${FOUNDATIONS}/review`, { waitUntil: "domcontentloaded" });
        const row = admin.locator("li", { hasText: tamsin.displayName }).first();
        await row.waitFor({ timeout: WAIT });
        await row.getByText("Email confirmed, ready to let through").waitFor({ timeout: WAIT });
      });
    });

    await step(STEPS.waitingtwo[2], async () => {
      const bryn = PEOPLE.batchWaiting;
      const mira = PEOPLE.batchMember;
      await sendAsSeeded(bryn, INTAKE.foundations, "Bryn writes:");
      await sendAsSeeded(mira, INTAKE.foundations, "Mira writes:");
      await letIn(browser, FOUNDATIONS, bryn);
      await acceptAsLead(browser, bryn);
      await acceptAsLead(browser, mira);
      await as(browser, PEOPLE.lead, async (lead) => {
        await lead.goto(`${origin}${FOUNDATIONS}/ready`, { waitUntil: "domcontentloaded" });
        await lead.getByRole("button", { name: `Send ${bryn.displayName}’s decision` }).waitFor({ timeout: WAIT });
        await lead.getByRole("button", { name: `Send ${mira.displayName}’s decision` }).waitFor({ timeout: WAIT });
        // Wait for the page to be live first (the button is disabled until then), so what is read next is what a person reads.
        const batch = lead.locator("button:not([disabled])").filter({ hasText: /^Send \d+ now$/ });
        await batch.waitFor({ timeout: WAIT });
        assert.equal(await batch.innerText(), "Send 2 now", "the batch is not the two decisions this step made");
        const before = (await mailbox()).length;
        assert.equal(await lead.getByText(/stayed waiting/).count(), 0, "the sentence is there before anything was sent");
        await batch.click();
        await lead.getByText("1 stayed waiting, see Approvals.").waitFor({ timeout: WAIT });
        assert.equal(await lead.getByText("2 stayed waiting, see Approvals.").count(), 0);
        await lead.getByText(/2 sent, 2 emailed\./).waitFor({ timeout: WAIT });
        assert.equal((await mailbox()).length, before + 2, "the batch did not send exactly one email to each");
      });
      assert.equal((await account(bryn)).role, "pending", "the account with an unconfirmed address was approved");
      assert.equal((await account(mira)).role, "member");
    });

    await step(STEPS.waitingtwo[3], async () => {
      const dale = PEOPLE.drift;
      const WRITTEN = "Dale writes: I want to see how rules get made.";
      const GONE = "An answer to a question that was later removed.";
      await sendAsSeededPolicy(dale, WRITTEN);
      const db = seedDb();
      const appRef = db.doc(`intakeApplications/${TERM}__${INTAKE.policy}__${dale.uid}`);
      const stored = (await appRef.get()).data();
      assert.ok(stored.keptBack, "the application was not kept back");
      // The course's questions change after it was sent: its one question becomes a choice the written answer is not one of,
      // a new required question is added, and an answer is left under a question that is gone.
      const setRef = db.doc(`admissionRounds/${TERM}/questionSets/${SETS.policyOwn}`);
      const set = (await setRef.get()).data();
      await setRef.update({
        questions: [
          ...set.questions.map((q) => (q.id === "why" ? { ...q, type: "choice", options: ["For the policy", "For the research"], minWords: null, maxWords: null } : q)),
          { id: "extra", text: "Anything you would add?", help: "", type: "short", options: [], minWords: null, maxWords: null, required: true, scored: false },
        ],
      });
      await appRef.update({ answers: { ...stored.answers, [SETS.policyOwn]: { ...stored.answers[SETS.policyOwn], removedq: GONE } } });
      const mailBefore = (await mailbox()).length;
      assert.ok(mailBefore > 0);

      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${POLICY}/review`, { waitUntil: "domcontentloaded" });
        const row = admin.locator("li", { hasText: dale.displayName }).filter({ hasText: "Let it into review" }).first();
        await row.waitFor({ timeout: WAIT });
        await row.getByRole("button", { name: R.LET_THROUGH, exact: true }).click();
        // Refused in the site's words, and the second step is offered.
        await admin.getByText("The questions changed after this was sent, so its answers no longer fit them. It stays waiting for a check.").waitFor({ timeout: WAIT });
        await admin.getByText(R.LET_THROUGH_ANYWAY_NOTE).waitFor({ timeout: WAIT });
        assert.equal((await mailbox()).length, mailBefore, "a refused let-through sent something");
      });
      // The lead sees neither button.
      await as(browser, PEOPLE.lead, async (lead) => {
        await lead.goto(`${origin}${POLICY}/review`, { waitUntil: "domcontentloaded" });
        await lead.getByText(dale.displayName).first().waitFor({ timeout: WAIT });
        assert.equal(await lead.getByRole("button", { name: R.LET_THROUGH, exact: true }).count(), 0);
        assert.equal(await lead.getByRole("button", { name: R.LET_THROUGH_ANYWAY }).count(), 0);
      });
      await as(browser, PEOPLE.admin, async (admin) => {
        await admin.goto(`${origin}${POLICY}/review`, { waitUntil: "domcontentloaded" });
        // Both presses go through the very row `leftWaiting` waits on, as in `letIn`.
        const row = waitingRow(admin, dale).filter({ hasText: R.LET_THROUGH });
        await row.waitFor({ timeout: WAIT });
        await row.getByRole("button", { name: R.LET_THROUGH, exact: true }).click();
        await row.getByRole("button", { name: R.LET_THROUGH_ANYWAY }).click();
        await leftWaiting(admin, dale);
      });
      const after = (await appRef.get()).data();
      assert.ok(!after.keptBack, "it is still kept back");
      assert.equal(after.letThrough.withAnswersThatDidNotFit, true, "the record does not say it was let through with answers that did not fit");
      const [receipt] = await waitForMessagesTo(dale.email, { count: 1, timeoutMs: WAIT });
      assert.ok(receipt, "no receipt arrived");

      // A reviewer reads all three kinds, marked and as plain text; the applicant reads the same.
      const reads = async (who, path) =>
        as(browser, who, async (reader) => {
          await reader.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
          await reader.getByText(WRITTEN, { exact: false }).first().waitFor({ timeout: WAIT });
          await reader.getByText(GONE).waitFor({ timeout: WAIT });
          // (a) the removed question's answer, (b) the question that is now a choice, (c) the new required question.
          assert.equal(await reader.getByText(F.CHANGED_AFTER_SENDING, { exact: true }).count(), 3, `${who.displayName}: not all three kinds are marked`);
          return reader.locator("body").innerText();
        });
      const reviewerPage = await reads(PEOPLE.reviewerOne, `${POLICY}/review/applications/${dale.uid}`);
      assert.match(reviewerPage, /No answer\./);
      const applicantPage = await reads(dale, READ_POLICY);
      assert.match(applicantPage, /No answer/);
      // The written words are found as text (a search for text never matches a control's value), and the question's new
      // options are not drawn at all: nothing implies the answer is one of them.
      for (const text of [reviewerPage, applicantPage]) {
        assert.ok(!text.includes("For the research"), "the question's new options are drawn beside an answer that is not one of them");
      }
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
