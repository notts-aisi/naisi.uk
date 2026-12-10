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
 * open takes the application and marks it late.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTUMN, INTAKE, PEOPLE, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { applyWords } from "../../scripts/e2e/emulators/words.mjs";
import { newIdentityPage } from "../../scripts/e2e/lib/browser.mjs";
import { openSiteBrowser, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const WAIT = 30_000;
const NO_SUCH_ID = "spec-nobody-has-this-id";
const staffPage = (uid) => `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${uid}`;
const staffApi = (uid) => `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${uid}`;
const applyApi = (intake) => `/api/admissions/forms/${TERM}/intakes/${intake}/application`;

/** The words a page shows, with the browser's own navigation left out. */
async function wordsOf(page) {
  return (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();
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
      const { context, page: bea } = await newIdentityPage(browser);
      try {
        await stubRecaptchaOnLoopback(bea, origin);
        await signInAs(bea, PEOPLE.bea);
        // A member has no business in the staff pages at all: both addresses send them home, the same way.
        await bea.goto(`${origin}${staffPage(PEOPLE.carl.uid)}`, { waitUntil: "domcontentloaded" });
        await bea.waitForURL((url) => !url.pathname.startsWith("/admin"), { timeout: WAIT });
        const realAt = new URL(bea.url()).pathname;
        const real = await wordsOf(bea);
        await bea.goto(`${origin}${staffPage(NO_SUCH_ID)}`, { waitUntil: "domcontentloaded" });
        await bea.waitForURL((url) => !url.pathname.startsWith("/admin"), { timeout: WAIT });
        assert.equal(realAt, new URL(bea.url()).pathname);
        assert.equal(real, await wordsOf(bea), "another person's application is drawn differently from one that does not exist");
        assert.ok(!real.includes(PEOPLE.carl.displayName), "the page names the other person");
        const other = await requestAs(bea, "GET", staffApi(PEOPLE.carl.uid));
        const none = await requestAs(bea, "GET", staffApi(NO_SUCH_ID));
        assert.equal(other.status, none.status);
        assert.equal(other.text, none.text, "another person's application is answered differently from one that does not exist");
        assert.equal(other.status, 404);
      } finally {
        await context.close();
      }
      // Somebody on the staff, but not on this intake: told the same, whether the application is there or not.
      const { context: staffContext, page: staff } = await newIdentityPage(browser);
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
      // Elio sent an application and has been told nothing, so his page says it is being read.
      const { context, page: bea } = await newIdentityPage(browser);
      try {
        await stubRecaptchaOnLoopback(bea, origin);
        await signInAs(bea, PEOPLE.elio);
        await bea.goto(`${origin}/apply/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await bea.getByRole("heading", { name: W.SENT_ALREADY }).waitFor({ timeout: WAIT });
        assert.equal(await bea.getByRole("button", { name: W.SEND }).count(), 0);
        const save = await requestAs(bea, "PUT", applyApi(INTAKE.foundations), { kind: "answers", setId: "fd-reading", answers: { explain: "Changed after sending." } });
        assert.ok(save.status >= 400 && save.status < 500, `a save after sending answered ${save.status}`);
        const send = await requestAs(bea, "POST", `${applyApi(INTAKE.foundations)}/send`, {});
        assert.ok(send.status >= 400 && send.status < 500, `a second send answered ${send.status}`);
        await bea.goto(`${origin}/applications/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await bea.getByText(W.WHILE_WE_READ).first().waitFor({ timeout: WAIT });
        assert.equal(await bea.getByText("Changed after sending.").count(), 0);
      } finally {
        await context.close();
      }
    });

    await step(STEPS.negative[3], async () => {
      const { context, page: nobody } = await newIdentityPage(browser);
      try {
        await stubRecaptchaOnLoopback(nobody, origin);
        await signInAs(nobody, PEOPLE.nobody);
        await nobody.goto(`${origin}/apply/${TERM}/${INTAKE.closed}`, { waitUntil: "domcontentloaded" });
        await nobody.getByRole("heading", { name: W.CLOSED_TITLE }).waitFor({ timeout: WAIT });
        assert.equal(await nobody.getByRole("button", { name: W.SEND }).count(), 0);
        const closed = await requestAs(nobody, "PUT", applyApi(INTAKE.closed), { kind: "start" });
        assert.ok(closed.status >= 400 && closed.status < 500, `starting on a closed intake answered ${closed.status}`);
        assert.match(closed.text, /have closed/);

        // A draft and one that was never an intake answer alike, on the page and to a request.
        await nobody.goto(`${origin}/apply/${TERM}/${INTAKE.draft}`, { waitUntil: "domcontentloaded" });
        await nobody.getByRole("heading", { name: W.NOT_HERE_TITLE }).waitFor({ timeout: WAIT });
        const draftWords = await wordsOf(nobody);
        await nobody.goto(`${origin}/apply/${TERM}/no-such-intake-sp27`, { waitUntil: "domcontentloaded" });
        await nobody.getByRole("heading", { name: W.NOT_HERE_TITLE }).waitFor({ timeout: WAIT });
        assert.equal(draftWords.replace(/Foundations|Draft/g, ""), (await wordsOf(nobody)).replace(/Foundations|Draft/g, ""), "a draft intake is drawn differently from one that is not there");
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
      const { context, page: autumn } = await newIdentityPage(browser);
      try {
        await stubRecaptchaOnLoopback(autumn, origin);
        await signInAs(autumn, PEOPLE.autumn);
        await autumn.goto(`${origin}/applications/${AUTUMN.round}`, { waitUntil: "domcontentloaded" });
        await autumn.getByText("Your application").first().waitFor({ timeout: WAIT });
        const text = (await wordsOf(autumn)).toLowerCase();
        // Fixed from the seed: the form's label, the programme's name, the day decisions are promised by and the first week.
        for (const expected of ["autumn 2026", "your order", "autumn", "hear back", "fri 23 oct", "meet your group", "w/c 26 oct", "sent"]) {
          assert.ok(text.includes(expected), `the Autumn application page does not say ${JSON.stringify(expected)}`);
        }
        assert.equal(await autumn.getByRole("button", { name: W.SEND }).count(), 0);
      } finally {
        await context.close();
      }
    });

    await step(STEPS.negative[5], async () => {
      const { context, page: visitor } = await newIdentityPage(browser);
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
