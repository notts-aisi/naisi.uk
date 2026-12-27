/**
 * THE APPLICANT'S JOURNEY, in a real browser against the emulators: making an
 * account through the site's own pages, the first application to a course of
 * the per-course term, leaving and coming back, sending, the lock, and a second
 * application.
 *
 * Nothing about the applicant is seeded: the account is the site's to make, so
 * every leg of joining is driven (the Auth emulator holds the account, and the
 * two confirmation emails are read from the mail catcher). That mail goes to
 * the catcher the runner starts and nowhere else: the server's mail settings
 * are forced to it, the server's outgoing requests are fenced to loopback
 * (scripts/e2e/emulators/preload.cjs), and the first thing the spec does with
 * the one real-domain address it types is prove that a message reached the
 * catcher, as the older suite does.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMessage, hrefUrls, messagesTo, proveSmtpReachesMailpit, waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { pauseTracingFor, waitForRecaptchaWidget } from "../../scripts/e2e/lib/browser.mjs";
import { INTAKE, TERM, WORDS } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { applyModel, applyWords, confirmationWords } from "../../scripts/e2e/emulators/words.mjs";
import { openSiteBrowser, recorderFor, requestAs, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const M = await applyModel();
const C = await confirmationWords();
const WAIT = 30_000;
const RUN = Date.now().toString(36);
const LOGIN_EMAIL = `applicant-${RUN}@example.com`;
// A university address on the reserved domain the site's rule takes in emulator mode only (src/lib/firebase/emulatorWiring.ts);
// the message goes to the local catcher (see the header).
const UNI_EMAIL = `applicant${RUN}@university.example`;
// Never a secret: it opens an account in an emulator that goes with the run.
const PASSWORD = `Emulator-${RUN}-only`;
const FULL_NAME = "Perrin Applewick";
const FIRST = `/apply/${TERM}/${INTAKE.foundations}`;
const SECOND = `/apply/${TERM}/${INTAKE.policy}`;
const READ_FIRST = `/applications/${TERM}/${INTAKE.foundations}`;
const API_FIRST = `/api/admissions/forms/${TERM}/intakes/${INTAKE.foundations}/application`;

function verificationLink(message) {
  const links = [...new Set(hrefUrls(message.HTML).filter((l) => l.startsWith(`${origin}/verify-email/`)))];
  assert.equal(links.length, 1, `expected exactly one ${origin}/verify-email/ link in the email, found ${links.length}`);
  return links[0];
}

/**
 * Waits until the apply screen is live: its main button is disabled in the
 * server's markup and enabled once React has taken over, which is the page's
 * own statement that a press will be heard.
 */
const live = (page) =>
  page
    .locator("button:not([disabled])")
    .filter({ hasText: new RegExp(`${W.SAVE_AND_CONTINUE}|${W.SEND}|${W.SECOND_GO}`) })
    .first()
    .waitFor({ timeout: WAIT });

/** Presses the primary button of the screen that is showing. */
const carryOn = (page) => page.getByRole("button", { name: W.SAVE_AND_CONTINUE }).click();

test("applicant: joins through the site, applies, is locked after sending, and makes a second application", async (t) => {
  const { browser, context, page } = await openSiteBrowser();
  const recorder = recorderFor("applicant", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await step(STEPS.applicant[0], async () => {
      await page.goto(`${origin}${FIRST}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: W.GATE_TITLE }).waitFor({ timeout: WAIT });
      assert.equal(await page.getByRole("button", { name: W.SEND }).count(), 0, "the gate drew the form for a signed-out visitor");
      await page.getByRole("link", { name: W.GATE_SIGN_IN }).click();
      await page.waitForURL((url) => url.pathname === "/login", { timeout: WAIT });
      assert.equal(new URL(page.url()).searchParams.get("next"), FIRST, "the gate did not carry the apply page as the return address");
    });

    await step(STEPS.applicant[1], async () => {
      await page.getByTestId("auth-mode-toggle").getByRole("radio", { name: "Create account" }).click();
      await page.locator("#auth-email").fill(LOGIN_EMAIL);
      await waitForRecaptchaWidget(page, { timeout: WAIT });
      await page.getByTestId("auth-submit").click();
      await page.getByRole("heading", { name: "Check your inbox" }).waitFor({ timeout: WAIT });
      const [summary] = await waitForMessagesTo(LOGIN_EMAIL, { count: 1, timeoutMs: WAIT });
      const message = await getMessage(summary.ID);
      assert.equal(message.Subject, "Confirm your email to finish joining NAISI");
    });

    await step(STEPS.applicant[2], async () => {
      const [summary] = await messagesTo(LOGIN_EMAIL);
      const message = await getMessage(summary.ID);
      await page.evaluate(() => {
        document.cookie = "__auth_next=; path=/; max-age=0; samesite=lax";
      });
      await page.goto(verificationLink(message), { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: "Set your password" }).waitFor({ timeout: WAIT });
      await pauseTracingFor(page.context(), async () => {
        await page.locator("#set-password").fill(PASSWORD);
        await page.getByRole("button", { name: "Set password & continue" }).click();
        await page.waitForURL((url) => url.pathname === "/register", { timeout: WAIT });
      });
      assert.equal(new URL(page.url()).searchParams.get("next"), FIRST, "the return address did not ride the verification link");
      await page.locator("#preferredName").waitFor({ timeout: WAIT });
    });

    await step(STEPS.applicant[3], async () => {
      // Signed in, with an account and no profile yet: the apply page asks them to finish joining first, and a direct
      // request to start is refused in the site's sentence and creates nothing.
      await page.goto(`${origin}${FIRST}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: W.NO_PROFILE_TITLE }).waitFor({ timeout: WAIT });
      assert.equal(await page.getByRole("button", { name: W.SEND }).count(), 0, "the form is drawn for somebody with no profile");
      const refused = await requestAs(page, "PUT", API_FIRST, { kind: "start" });
      assert.equal(refused.status, 409, refused.text);
      assert.equal(refused.json?.error, M.FINISH_JOINING_FIRST);
      await page.getByRole("link", { name: W.NO_PROFILE_GO }).click();
      await page.waitForURL((url) => url.pathname === "/register" && url.searchParams.get("next") === FIRST, { timeout: WAIT });
      await page.locator("#preferredName").waitFor({ timeout: WAIT });
    });

    await step(STEPS.applicant[4], async () => {
      const smtpSkip = await proveSmtpReachesMailpit(LOGIN_EMAIL, async () => {});
      assert.equal(smtpSkip, null, `refusing to address ${UNI_EMAIL}: ${smtpSkip}`);
      await page.locator("#fullName").fill(FULL_NAME);
      await page.locator("#preferredName").fill("Perrin");
      await page.locator("#universityEmail").fill(UNI_EMAIL);
      await page.getByTestId("register-uni-send").click();
      const [summary] = await waitForMessagesTo(UNI_EMAIL, { count: 1, timeoutMs: WAIT });
      const message = await getMessage(summary.ID);
      assert.equal(message.Subject, "Verify your university email for NAISI");
      const inbox = await context.newPage();
      try {
        await inbox.goto(verificationLink(message), { waitUntil: "domcontentloaded" });
        await inbox.getByRole("heading", { name: "University email verified" }).waitFor({ timeout: WAIT });
      } finally {
        await inbox.close();
      }
      await page.getByTestId("register-uni-verified").waitFor({ timeout: WAIT });
      await page.locator("select[aria-label='Status']").selectOption("undergraduate");
      await page.locator("select[aria-label='Month']").selectOption("06");
      await page.locator("select[aria-label='Year']").selectOption(String(new Date().getFullYear() + 2));
      await page.locator("#subject").fill("BSc Mathematics");
      await page.locator("#motivation").fill("Written by an automated run against the emulators.");
      await page.locator("#member-consent").check();
      await page.getByTestId("register-submit").click();
      await page.waitForURL((url) => url.pathname === FIRST, { timeout: WAIT });
    });

    await step(STEPS.applicant[5], async () => {
      await page.getByRole("heading", { name: "AI and AI safety" }).waitFor({ timeout: WAIT });
      assert.ok(await page.getByText(W.applyingFor("Foundations Fellowship", "Spring 2027")).first().isVisible());
      assert.equal(await page.getByRole("heading", { name: W.GATE_TITLE }).count(), 0);
    });

    await step(STEPS.applicant[6], async () => {
      // The first shared section: a required answer held to a word range.
      const hope = page.getByLabel("What do you hope to get out of this?");
      await hope.fill("Too few words.");
      await carryOn(page);
      await page.getByRole("heading", { name: "Your week" }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: W.BACK, exact: true }).first().click();
      await page.getByLabel("What do you hope to get out of this?").fill(WORDS.hope);
      await carryOn(page);
      // Your week: one choice, and the grid belongs to the time step.
      await page.getByRole("heading", { name: "Your week" }).waitFor({ timeout: WAIT });
      await page.getByText("A little", { exact: true }).click();
      await carryOn(page);
      // The course's own section.
      await page.getByRole("heading", { name: "The reading" }).waitFor({ timeout: WAIT });
      await page.getByLabel("Explain what the first reading argues.").fill(WORDS.explain);
      await carryOn(page);
      // The time step: the main campus (the send waits for it), the week by typing, then the course's time question.
      await page.getByRole("heading", { name: W.STEP_NAMES.time }).waitFor({ timeout: WAIT });
      await page.getByRole("group", { name: "Your main campus" }).getByText("Jubilee", { exact: true }).click();
      assert.ok(await page.getByRole("radio", { name: "Jubilee" }).isChecked(), "the main campus is chosen");
      // Under it: where else on weekdays (the other two, none ticked) and at weekends (all three, the main one ticked).
      const weekdays = page.getByRole("group", { name: "On weekdays, I can also get to" });
      const weekends = page.getByRole("group", { name: "At weekends, I can get to" });
      assert.equal(await weekdays.getByRole("checkbox").count(), 2, "the weekday question never offers the main campus");
      assert.ok(!(await weekdays.getByRole("checkbox", { name: "University Park" }).isChecked()), "none ticked to start");
      assert.ok(await weekends.getByRole("checkbox", { name: "Jubilee" }).isChecked(), "the main campus ticked for weekends to start");
      await weekdays.getByText("University Park", { exact: true }).click();
      assert.ok(await weekdays.getByRole("checkbox", { name: "University Park" }).isChecked());
      await page.getByRole("button", { name: "Add times by typing instead" }).click();
      await page.getByLabel("From", { exact: true }).fill("6pm");
      await page.getByLabel("To", { exact: true }).fill("9pm");
      await page.getByRole("button", { name: "Add time", exact: true }).click();
      await page.getByRole("list", { name: "Your times" }).waitFor({ timeout: WAIT });
      await page.getByLabel("Which evenings suit you best?").fill("Tuesday and Thursday");
      await carryOn(page);
      await page.getByRole("heading", { name: W.STEP_NAMES.check }).waitFor({ timeout: WAIT });
      // The screen moves on at once and saves behind it (the answer, the week, the campuses): the step is
      // answered when the screen itself says so. It has said "Saving…" since the first change on this step.
      await page.getByText(/^Saved (just now|\d+ seconds ago)/).first().waitFor({ timeout: WAIT });
    });

    await step(STEPS.applicant[7], async () => {
      await page.goto(`${origin}/profile`, { waitUntil: "domcontentloaded" });
      await page.goto(`${origin}${FIRST}`, { waitUntil: "domcontentloaded" });
      await live(page);
      await page.getByRole("button", { name: "The reading", exact: false }).first().click();
      assert.equal(await page.getByLabel("Explain what the first reading argues.").inputValue(), WORDS.explain);
      await page.getByRole("button", { name: "AI and AI safety", exact: false }).first().click();
      assert.equal(await page.getByLabel("What do you hope to get out of this?").inputValue(), WORDS.hope);
      await page.getByRole("button", { name: W.STEP_NAMES.time, exact: false }).first().click();
      assert.equal(await page.getByLabel("Which evenings suit you best?").inputValue(), "Tuesday and Thursday");
    });

    await step(STEPS.applicant[8], async () => {
      await page.getByRole("button", { name: W.STEP_NAMES.check, exact: false }).first().click();
      await live(page);
      await page.getByRole("button", { name: W.SEND }).click();
      await page.waitForURL((url) => url.pathname === READ_FIRST, { timeout: WAIT });
      await page.getByText(W.WHILE_WE_READ).first().waitFor({ timeout: WAIT });
      const [summary] = await waitForMessagesTo(LOGIN_EMAIL, { count: 2, timeoutMs: WAIT }).then((all) => all.filter((m) => /We have your application/.test(m.Subject)));
      const message = await getMessage(summary.ID);
      const lines = C.confirmationLines({ course: "Foundations Fellowship", term: "Spring 2027", applicationUrl: `${origin}${READ_FIRST}` });
      assert.equal(message.Subject, lines.subject);
      assert.ok(message.Text.includes(lines.received));
      assert.ok(message.Text.includes(lines.reading));
    });

    await step(STEPS.applicant[9], async () => {
      await page.goto(`${origin}${FIRST}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: W.SENT_ALREADY }).waitFor({ timeout: WAIT });
      assert.equal(await page.getByRole("button", { name: W.SEND }).count(), 0);
      const refused = async (what, method, path, body) => {
        const answer = await requestAs(page, method, path, body);
        assert.equal(answer.status, 409, `${what} answered ${answer.status}, not the 409 the site gives for a sent application`);
        assert.equal(answer.json?.error, M.ALREADY_SENT, `${what} was not refused in the site's sentence for a sent application`);
      };
      await refused("a save of the course's own answers", "PUT", API_FIRST, { kind: "answers", setId: "fd-reading", answers: { explain: "Changed after sending, as a direct request." } });
      await refused("a save of a shared section's answers", "PUT", API_FIRST, { kind: "answers", setId: "sh-about-ai", answers: { hope: "Changed after sending, a shared answer, as a direct request." } });
      await refused("a save of the usual week", "PUT", API_FIRST, { kind: "week", days: ["", "", "", "", "", "", ""] });
      await refused("a second send", "POST", `${API_FIRST}/send`, {});
      await page.goto(`${origin}${READ_FIRST}`, { waitUntil: "domcontentloaded" });
      await page.getByText(WORDS.explain).first().waitFor({ timeout: WAIT });
      assert.equal(await page.getByText("Changed after sending").count(), 0, "a refused change is on the page");
      assert.ok((await page.locator("body").innerText()).includes(WORDS.hope), "the shared answer is not on the page as it was sent");
    });

    await step(STEPS.applicant[10], async () => {
      await page.goto(`${origin}${SECOND}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: W.secondTitle(2) }).waitFor({ timeout: WAIT });
      await live(page);
      await page.getByRole("button", { name: W.SECOND_GO }).click();
      await page.getByRole("heading", { name: "Why policy" }).waitFor({ timeout: WAIT });
      await page.getByLabel("Why this course?").fill(WORDS.policyOther);
      await carryOn(page);
      await page.getByRole("heading", { name: W.STEP_NAMES.time }).waitFor({ timeout: WAIT });
      await carryOn(page);
      await page.getByRole("heading", { name: W.RANK_TITLE }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: "Move Policy up" }).click();
      await page.getByText(W.RANK_KEPT).waitFor({ timeout: WAIT });
      await carryOn(page);
      await page.getByRole("heading", { name: W.STEP_NAMES.check }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: W.SEND }).click();
      await page.waitForURL((url) => url.pathname === `/applications/${TERM}/${INTAKE.policy}`, { timeout: WAIT });
    });
  } finally {
    recorder.writeMarker();
    await context.close();
    await browser.close();
  }
});
