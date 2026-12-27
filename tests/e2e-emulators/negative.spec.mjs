/**
 * WHAT THE SITE REFUSES, from the side of somebody it should refuse, in a real
 * browser against the emulators: an admin-only page and request as a reviewer,
 * another person's application, a change after sending, an intake that is
 * closed, never opened or joined by invitation, an Autumn application that
 * must still open, and a signed-out visitor.
 *
 * A request is sent from inside a signed-in page, so it carries that person's
 * own session exactly as the page's requests do.
 *
 * Not covered, because this build has no such thing: an intake that refuses a
 * late application. An intake past its apply-by date that is still switched
 * open takes the application and marks it late, which the late step shows.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTUMN, INTAKE, PEOPLE, TERM, WORDS } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { applyModel, applyWords } from "../../scripts/e2e/emulators/words.mjs";
import { openSiteBrowser, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target, newSitePage } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const M = await applyModel();
const WAIT = 30_000;
const NO_SUCH_ID = "spec-nobody-has-this-id";
const staffPage = (uid) => `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${uid}`;
const staffApi = (uid) => `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${uid}`;
const applyApi = (intake) => `/api/admissions/forms/${TERM}/intakes/${intake}/application`;

/**
 * The words of the page's own content: its one `<main>`, so the site's header and footer, which draw a second copy of
 * the navigation once the page's scripts have run, are not part of what is compared (a whole-page reading taken
 * before that moment and one taken after differ in the header alone: seen once in CI on 10 Dec 2026).
 */
/**
 * A SENT application's own page holds the access-requirements box, which says "Loading what you wrote before…" until its own
 * read answers and then draws a count. A reading taken while that is still going differs from one taken after it for no reason
 * that has to do with what is compared, so a comparison on that page waits for the box's textarea to be enabled first.
 */
const boxReady = (page) => page.locator("main textarea:not([disabled])").first().waitFor({ timeout: WAIT });

async function wordsOf(page) {
  const main = page.locator("main");
  assert.equal(await main.count(), 1, "the page has not exactly one <main>, so what is compared is not its content");
  return (await main.innerText()).replace(/\s+/g, " ").trim();
}

test("negative: what the site refuses", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("negative", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await step(STEPS.negative[0], async () => {
      await signInAs(page, PEOPLE.reviewerOne);
      await page.goto(`${origin}/admin/admissions/forms/${TERM}/form`, { waitUntil: "domcontentloaded" });
      await page.getByText(/no application form here/i).first().waitFor({ timeout: WAIT });
      const made = await requestAs(page, "POST", "/api/admissions/forms/terms", {});
      assert.equal(made.status, 403, `making a term as a reviewer answered ${made.status}`);
      const added = await requestAs(page, "POST", `/api/admissions/forms/${TERM}/courses`, {});
      assert.ok(added.status === 403 || added.status === 404, `adding a course as a reviewer answered ${added.status}`);
      const published = await requestAs(page, "POST", `/api/courses/${"foundations-fellowship__bsc0001"}/testimonials`, {});
      assert.ok(published.status === 403 || published.status === 404, `adding a testimonial as a reviewer answered ${published.status}`);
    });

    await step(STEPS.negative[1], async () => {
      const { context, page: bea } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(bea, origin);
        await signInAs(bea, PEOPLE.bea);
        // A member has no business in the staff pages at all: both addresses send them home, the same way.
        await bea.goto(`${origin}${staffPage(PEOPLE.carl.uid)}`, { waitUntil: "domcontentloaded" });
        await bea.waitForURL((url) => !url.pathname.startsWith("/admin"), { timeout: WAIT });
        // The page they land on is their OWN home, whose parts load in the browser after it arrives, so its words
        // at any one moment depend on how far that loading has got (seen once in CI on 10 Dec 2026: one reading
        // still said "Loading…"). What says "the same, whether the application is there or not" is WHERE they are
        // sent, and that nothing of the other person reaches them on either page, read once each page has drawn
        // its own greeting.
        const realAt = new URL(bea.url()).pathname;
        const greeted = () => bea.locator("main").getByText(/^Hi /).first().waitFor({ timeout: WAIT });
        await greeted();
        const real = await wordsOf(bea);
        await bea.goto(`${origin}${staffPage(NO_SUCH_ID)}`, { waitUntil: "domcontentloaded" });
        await bea.waitForURL((url) => !url.pathname.startsWith("/admin"), { timeout: WAIT });
        assert.equal(realAt, new URL(bea.url()).pathname, "another person's application sends a member somewhere else than one that does not exist");
        await greeted();
        const nowhere = await wordsOf(bea);
        for (const [which, words] of [["another person's application", real], ["one that does not exist", nowhere]]) {
          assert.ok(words.includes(`Hi ${PEOPLE.bea.displayName.split(" ")[0]}`), `the page for ${which} is not the member's own home`);
          assert.ok(!words.includes(PEOPLE.carl.displayName), `the page for ${which} names the other person`);
          assert.ok(!words.includes(PEOPLE.carl.uid), `the page for ${which} carries the other person's id`);
        }
        const other = await requestAs(bea, "GET", staffApi(PEOPLE.carl.uid));
        const none = await requestAs(bea, "GET", staffApi(NO_SUCH_ID));
        assert.equal(other.status, none.status);
        assert.equal(other.text, none.text, "another person's application is answered differently from one that does not exist");
        assert.equal(other.status, 404);
      } finally {
        await context.close();
      }
      // Somebody on the staff, but not on this intake: told the same, whether the application is there or not.
      const { context: staffContext, page: staff } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(staff, origin);
        await signInAs(staff, PEOPLE.otherLead);
        await staff.goto(`${origin}${staffPage(PEOPLE.carl.uid)}`, { waitUntil: "domcontentloaded" });
        await staff.getByText(/We can’t find that/).first().waitFor({ timeout: WAIT });
        const card = () => staff.getByText(/We can’t find that/).first().locator("..").innerText();
        const real = await card();
        await staff.goto(`${origin}${staffPage(NO_SUCH_ID)}`, { waitUntil: "domcontentloaded" });
        await staff.getByText(/We can’t find that/).first().waitFor({ timeout: WAIT });
        assert.equal(real, await card());
        assert.ok(!real.includes(PEOPLE.carl.displayName));
        const other = await requestAs(staff, "GET", staffApi(PEOPLE.carl.uid));
        const none = await requestAs(staff, "GET", staffApi(NO_SUCH_ID));
        assert.equal(other.status, none.status);
        assert.equal(other.text, none.text);
      } finally {
        await staffContext.close();
      }
    });

    await step(STEPS.negative[2], async () => {
      // Elio sent an application and has been told nothing, so his page says it is being read. His application is on
      // a course that still takes applications; Ivy's are all on a course that has closed.
      const { context, page: elio } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(elio, origin);
        await signInAs(elio, PEOPLE.elio);
        await elio.goto(`${origin}/apply/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await elio.getByRole("heading", { name: W.SENT_ALREADY }).waitFor({ timeout: WAIT });
        assert.equal(await elio.getByRole("button", { name: W.SEND }).count(), 0);
        const readAt = `${origin}/applications/${TERM}/${INTAKE.foundations}`;
        await elio.goto(readAt, { waitUntil: "domcontentloaded" });
        await elio.getByText(W.WHILE_WE_READ).first().waitFor({ timeout: WAIT });
        await boxReady(elio);
        const before = await wordsOf(elio);
        assert.ok(before.includes("Elio writes:"), "his own answers are not on his page, so the comparison below would prove nothing");

        const url = applyApi(INTAKE.foundations);
        const refused = async (what, method, path, body) => {
          const answer = await requestAs(elio, method, path, body);
          assert.equal(answer.status, 409, `${what} answered ${answer.status}, not the 409 the site gives for a sent application`);
          assert.equal(answer.json?.error, M.ALREADY_SENT, `${what} was not refused in the site's sentence for a sent application`);
        };
        await refused("a save of the course's own answers", "PUT", url, { kind: "answers", setId: "fd-reading", answers: { explain: "Changed after sending." } });
        await refused("a save of a shared section's answers", "PUT", url, { kind: "answers", setId: "sh-about-ai", answers: { hope: "Changed after sending, a shared answer." } });
        await refused("a save of the usual week", "PUT", url, { kind: "week", days: ["", "000000000fff", "", "", "", "", ""] });
        await refused("a start", "PUT", url, { kind: "start" });
        await refused("a second send", "POST", `${url}/send`, {});
        // The access-requirements box stays editable after sending (it is the term's private answer, not the application): the
        // save is taken and the application is untouched. An empty answer is saved so that no later spec finds a marker nobody made.
        const access = await requestAs(elio, "PUT", `${url}/access-requirements`, { accessRequirements: "" });
        assert.equal(access.status, 200, `the access requirements answered ${access.status} for a sent application`);

        // The order may change while one of the person's applications is on a course still taking them: Elio's is.
        const order = await requestAs(elio, "PUT", `${url}/ranking`, { order: [INTAKE.foundations] });
        assert.equal(order.status, 200, `the order of somebody with an application on an open course answered ${order.status}`);

        await elio.goto(readAt, { waitUntil: "domcontentloaded" });
        await elio.getByText(W.WHILE_WE_READ).first().waitFor({ timeout: WAIT });
        await boxReady(elio);
        assert.equal(await wordsOf(elio), before, "the stored application changed after a refused change");
        assert.ok(!(await wordsOf(elio)).includes("Changed after sending"));
      } finally {
        await context.close();
      }
      // ...and may not once none of them is: Ivy's only application is on the intake that has closed.
      const { context: ivyContext, page: ivy } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(ivy, origin);
        await signInAs(ivy, PEOPLE.ivy);
        const order = await requestAs(ivy, "PUT", `${applyApi(INTAKE.closed)}/ranking`, { order: [INTAKE.closed] });
        assert.equal(order.status, 403, `the order of somebody whose every course has closed answered ${order.status}`);
        assert.equal(order.json?.error, M.ORDER_CLOSED);
      } finally {
        await ivyContext.close();
      }
    });

    await step(STEPS.negative[3], async () => {
      const { context, page: nobody } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(nobody, origin);
        await signInAs(nobody, PEOPLE.nobody);
        await nobody.goto(`${origin}/apply/${TERM}/${INTAKE.closed}`, { waitUntil: "domcontentloaded" });
        await nobody.getByRole("heading", { name: W.CLOSED_TITLE }).waitFor({ timeout: WAIT });
        assert.equal(await nobody.getByRole("button", { name: W.SEND }).count(), 0);
        const closed = await requestAs(nobody, "PUT", applyApi(INTAKE.closed), { kind: "start" });
                assert.equal(closed.status, 403);
        assert.equal(closed.json?.error, M.HAVE_CLOSED);

        // A draft and one that was never an intake answer alike, on the page and to a request.
        await nobody.goto(`${origin}/apply/${TERM}/${INTAKE.draft}`, { waitUntil: "domcontentloaded" });
        await nobody.getByRole("heading", { name: W.NOT_HERE_TITLE }).waitFor({ timeout: WAIT });
        const draftWords = await wordsOf(nobody);
        await nobody.goto(`${origin}/apply/${TERM}/no-such-intake-sp27`, { waitUntil: "domcontentloaded" });
        await nobody.getByRole("heading", { name: W.NOT_HERE_TITLE }).waitFor({ timeout: WAIT });
        assert.equal(draftWords, await wordsOf(nobody), "a draft intake is drawn differently from one that is not there");
        const draft = await requestAs(nobody, "PUT", applyApi(INTAKE.draft), { kind: "start" });
        const missing = await requestAs(nobody, "PUT", applyApi("no-such-intake-sp27"), { kind: "start" });
        assert.equal(draft.status, missing.status);
        assert.equal(draft.text, missing.text, "a draft intake answers a request differently from one that is not there");
        const invitation = await requestAs(nobody, "PUT", applyApi(INTAKE.incubator), { kind: "start" });
        assert.equal(invitation.text, missing.text, "an invitation-only intake that was never opened answers differently");
      } finally {
        await context.close();
      }
    });

    await step(STEPS.negative[4], async () => {
      // What the person sees of an Autumn application: its order, the day decisions are promised by and the first week,
      // each fixed by the seed.
      const { context, page: autumn } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(autumn, origin);
        await signInAs(autumn, PEOPLE.autumn);
        await autumn.goto(`${origin}/applications/${AUTUMN.round}`, { waitUntil: "domcontentloaded" });
        await autumn.getByText("Your application").first().waitFor({ timeout: WAIT });
        const text = (await wordsOf(autumn)).toLowerCase();
        for (const expected of ["autumn 2026", "your order", "1 autumn", "hear back", "fri 23 oct", "meet your group", "w/c 26 oct"]) {
          assert.ok(text.includes(expected), `the Autumn application page does not say ${JSON.stringify(expected)}`);
        }
        assert.equal(await autumn.getByRole("button", { name: W.SEND }).count(), 0);
        // The apply address says it has closed and that the application was received.
        await autumn.goto(`${origin}/apply/${AUTUMN.round}`, { waitUntil: "domcontentloaded" });
        await autumn.getByRole("heading", { name: "Applications have closed" }).waitFor({ timeout: WAIT });
        await autumn.getByText("We have your application", { exact: false }).first().waitFor({ timeout: WAIT });
        await autumn.getByText("Everyone hears on Fri 23 Oct.").first().waitFor({ timeout: WAIT });
      } finally {
        await context.close();
      }
      // What the committee sees of it: the stored answer and the stored motivation, word for word.
      const { context: adminContext, page: admin } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(admin, origin);
        await signInAs(admin, PEOPLE.admin);
        await admin.goto(`${origin}/admin/admissions/forms/${AUTUMN.round}/programmes/${AUTUMN.programme}/applications/${PEOPLE.autumn.uid}`, { waitUntil: "domcontentloaded" });
        await admin.getByRole("heading", { name: PEOPLE.autumn.displayName }).first().waitFor({ timeout: WAIT });
        const body = await admin.locator("body").innerText();
        assert.ok(body.includes(AUTUMN.answer), "the stored answer is not on Autumn's application page");
        assert.ok(body.includes(AUTUMN.motivation), "the stored motivation is not on Autumn's application page");
      } finally {
        await adminContext.close();
      }
    });

    await step(STEPS.negative[5], async () => {
      const { context, page: nobody } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(nobody, origin);
        await signInAs(nobody, PEOPLE.nobody);
        await nobody.goto(`${origin}/apply/${TERM}/${INTAKE.late}`, { waitUntil: "domcontentloaded" });
        await nobody.getByText(W.LATE_LINE).first().waitFor({ timeout: WAIT });
        await nobody.getByText(/We read late applications when we can\./).first().waitFor({ timeout: WAIT });
        const carryOn = () => nobody.getByRole("button", { name: W.SAVE_AND_CONTINUE }).click();
        // The boxes keep what is typed before the page is live but do not report it: wait for the main button to be live first.
        await nobody.locator("button:not([disabled])").filter({ hasText: W.SAVE_AND_CONTINUE }).first().waitFor({ timeout: WAIT });
        await nobody.getByRole("heading", { name: "AI and AI safety" }).waitFor({ timeout: WAIT });
        await nobody.getByLabel("What do you hope to get out of this?").fill(WORDS.hope);
        await carryOn();
        await nobody.getByRole("heading", { name: "Your week" }).waitFor({ timeout: WAIT });
        await carryOn();
        await nobody.getByRole("heading", { name: "Late course" }).waitFor({ timeout: WAIT });
        await nobody.getByLabel("Why this course?").fill("Applying after the day, as the page allows.");
        await carryOn();
        await nobody.getByRole("heading", { name: W.STEP_NAMES.time }).waitFor({ timeout: WAIT });
        // The main campus: the send waits for it.
        await nobody.getByRole("group", { name: "Your main campus" }).getByText("University Park", { exact: true }).click();
        await carryOn();
        await nobody.getByRole("heading", { name: W.STEP_NAMES.check }).waitFor({ timeout: WAIT });
        await nobody.getByRole("button", { name: W.SEND }).click();
        await nobody.waitForURL((url) => url.pathname === `/applications/${TERM}/${INTAKE.late}`, { timeout: WAIT });
        await nobody.getByText(W.WHILE_WE_READ).first().waitFor({ timeout: WAIT });
      } finally {
        await context.close();
      }
      // The deciders' list shows it, and only it, under "Only after the deadline".
      const { context: leadContext, page: lead } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(lead, origin);
        await signInAs(lead, PEOPLE.lead);
        await lead.goto(`${origin}/admin/admissions/forms/${TERM}/programmes/${INTAKE.late}/review`, { waitUntil: "domcontentloaded" });
        await lead.getByRole("link", { name: PEOPLE.nobody.displayName }).first().waitFor({ timeout: WAIT });
        await lead.locator("tr").filter({ hasText: PEOPLE.nobody.displayName }).filter({ hasText: "After the deadline" }).first().waitFor({ timeout: WAIT });
        await lead.locator("select").filter({ has: lead.locator("option", { hasText: "Only after the deadline" }) }).first().selectOption({ label: "Only after the deadline" });
        await lead.getByRole("link", { name: PEOPLE.nobody.displayName }).first().waitFor({ timeout: WAIT });
      } finally {
        await leadContext.close();
      }
    });

    await step(STEPS.negative[6], async () => {
      const { context, page: visitor } = await newSitePage(browser);
      try {
        const seen = [];
        visitor.on("response", (response) => {
          if (response.url().startsWith(origin) && ["document", "fetch", "xhr"].includes(response.request().resourceType())) {
            seen.push({ url: response.url(), robots: response.headers()["x-robots-tag"] ?? "" });
          }
        });
        await visitor.goto(`${origin}/apply/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await visitor.getByRole("heading", { name: W.GATE_TITLE }).waitFor({ timeout: WAIT });
        assert.equal(await visitor.getByRole("button", { name: W.SEND }).count(), 0);
        await visitor.goto(`${origin}/courses`, { waitUntil: "domcontentloaded" });
        assert.ok(seen.length >= 2);
        for (const one of seen) assert.match(one.robots, /noindex/, `${one.url} does not ask crawlers to leave it out`);
      } finally {
        await context.close();
      }
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
