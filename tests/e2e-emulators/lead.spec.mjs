/**
 * A COURSE LEAD'S JOURNEY: decisions, Ready to send, the test that has to come
 * before a send, the send, the person put on the waiting list, who is told so
 * in the owner's sentence, and the person on hold, who is told nothing.
 *
 * The lead is seeded SU-recognised committee, named lead of the Foundations
 * Fellowship's intake and not an admin. Five people have sent applications to
 * it (through the site's own routes, by the seed); this spec decides on them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMessage, messagesTo, settleMessagesTo, waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { INTAKE, PEOPLE, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { addDays, londonDay } from "../../scripts/e2e/emulators/seed.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { applyWords, decideModel } from "../../scripts/e2e/emulators/words.mjs";
import { openSiteBrowser, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target, newSitePage } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const D = await decideModel();
const WAIT = 30_000;
const BASE = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}`;
const applicationPage = (who) => `${BASE}/review/applications/${who.uid}`;
const READY = `${BASE}/ready`;
/** The owner's sentence a person put on the waiting list reads, exactly, in the email and on their page. */
const WAITING_LIST = "We can’t offer you a place yet and have put you on the waiting list.";
const CARLS_LINE = "We will know more after the first week.";

/** Opens one application's page and presses the outcome, with the fields it asks. */
async function decide(page, who, outcome, fill) {
  await page.goto(`${origin}${applicationPage(who)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: who.displayName }).waitFor({ timeout: WAIT });
  await page.getByRole("button", { name: outcome, exact: true }).click();
  if (fill) await fill();
}

const addToReady = (page) => page.getByRole("button", { name: "Add to Ready to send" });

test("lead: decisions, the test before a send, the send, and the person on hold", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("lead", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  let lookAgain = "";
  try {
    await signInAs(page, PEOPLE.lead);

    await step(STEPS.lead[0], async () => {
      await page.goto(`${origin}${applicationPage(PEOPLE.carl)}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: PEOPLE.carl.displayName }).waitFor({ timeout: WAIT });
      const text = await page.locator("body").innerText();
      assert.ok(text.includes(PEOPLE.carl.email), "a lead is not shown the applicant's address");
      assert.ok(text.includes("All reviews"), "a lead is not shown the reviews");
      for (const word of ["Pangram", "Check for AI", "Claude's read", "Run Claude", "Run Pangram"]) {
        assert.ok(!text.includes(word), `a lead's page names the outside check ${JSON.stringify(word)}`);
      }
    });

    await step(STEPS.lead[1], async () => {
      const route = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/decide/applications/${PEOPLE.carl.uid}/assess`;
      const real = await requestAs(page, "POST", route, { part: "pangram" });
      const nothing = await requestAs(page, "POST", route.replace(PEOPLE.carl.uid, "spec-nobody-has-this-id"), { part: "pangram" });
      assert.equal(real.status, 404, `a lead's direct request answered ${real.status}`);
      assert.equal(nothing.status, 404);
      assert.deepEqual(real.json, nothing.json, "a lead is told something different for a real application");
      assert.match(JSON.stringify(real.json), /Not found/i);
    });

    await step(STEPS.lead[2], async () => {
      await decide(page, PEOPLE.bea, "Accept");
      await addToReady(page).click();
      await page.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });

      await decide(page, PEOPLE.carl, "Waiting list", async () => {
        await page.getByLabel("A line from you (optional)").fill(CARLS_LINE);
      });
      await addToReady(page).click();
      await page.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });

      await decide(page, PEOPLE.elio, "Suggest another course", async () => {
        await page.locator("select").filter({ has: page.locator("option", { hasText: "Choose a course" }) }).first().selectOption({ label: "Research Incubator (invitation)" });
        await page.getByLabel("A line from you (optional)").fill("This one may suit you better.");
      });
      await addToReady(page).click();
      await page.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });

      await decide(page, PEOPLE.finn, "Not this time");
      await addToReady(page).click();
      await page.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });
    });

    await step(STEPS.lead[3], async () => {
      // An interview is sent at once from its own dialog, which waits for its email's test; the door it sends through
      // refuses a link that is not https before anything is read, whoever asks.
      const route = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/decide/interview`;
      const day = addDays(londonDay(new Date()), 14);
      const refused = await requestAs(page, "POST", route, { uid: PEOPLE.dara.uid, mode: "remote", day, time: "15:00", place: "", link: "http://meet.example.com/plain", message: "A message." });
      assert.equal(refused.status, 400, `a Meet link that is not https answered ${refused.status}`);
      assert.equal(refused.json?.error, D.MEET_LINK_NOT_OPENABLE, "the refusal is not the site's sentence for a Meet link that is not https");
      await page.goto(`${origin}${applicationPage(PEOPLE.dara)}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: PEOPLE.dara.displayName }).waitFor({ timeout: WAIT });
      // Still offered: no interview was taken.
      await page.getByRole("button", { name: "Invite to interview", exact: true }).waitFor({ timeout: WAIT });
    });

    await step(STEPS.lead[4], async () => {
      // A fortnight on from the day the step runs, so it is never a date the seed's own term has passed.
      lookAgain = addDays(londonDay(new Date()), 14);
      await decide(page, PEOPLE.dara, "Put on hold", async () => {
        await page.getByLabel("Why", { exact: true }).fill("Waiting to see how many places are left.");
        await page.getByLabel("Look again on").fill(lookAgain);
      });
      await page.getByRole("button", { name: "Put on hold", exact: true }).last().click();
      await page.getByText(/On hold: Waiting to see/).waitFor({ timeout: WAIT });
    });

    await step(STEPS.lead[5], async () => {
      await page.goto(`${origin}${READY}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: /Ready to send · 4/ }).waitFor({ timeout: WAIT });
      await page.getByRole("heading", { name: /On hold · 1/ }).waitFor({ timeout: WAIT });
      // Before any test: no row can be sent, and the bulk button names none.
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.elio, PEOPLE.finn]) {
        assert.equal(await page.getByRole("button", { name: `Send ${who.displayName}’s decision` }).isDisabled(), true, `${who.displayName} can be sent before a test`);
      }
      const before = (await messagesTo(PEOPLE.lead.email)).length;
      const testButtons = page.getByRole("button", { name: /^Send me the .+ test$/ });
      const wanted = await testButtons.count();
      assert.equal(wanted, 3, `${wanted} kinds of email were offered a test, not the three this lead may send`);
      await page.getByText(/has to be tested on Research Incubator/).waitFor({ timeout: WAIT });
      for (let at = 0; at < wanted; at += 1) {
        await page.getByRole("button", { name: /^Send me the .+ test$/ }).first().click();
        await page.getByText(/test went to/).last().waitFor({ timeout: WAIT });
        await waitForMessagesTo(PEOPLE.lead.email, { count: before + at + 1, timeoutMs: WAIT });
      }
      const sent = await messagesTo(PEOPLE.lead.email);
      assert.ok(sent.slice(0, wanted).every((m) => m.Subject.startsWith("[Test]")), "a test is not marked as one");
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.elio, PEOPLE.finn]) {
        assert.equal((await messagesTo(who.email)).length, 0, `${who.displayName} was sent something by a test`);
      }
      // Elio's row stays shut: its email is another course's invitation, tested on that course's own tab.
      assert.equal(await page.getByRole("button", { name: `Send ${PEOPLE.elio.displayName}’s decision` }).isDisabled(), true);
    });

    await step(STEPS.lead[6], async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: /^Send 3 now$/ }).click();
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.finn]) {
        const [summary] = await waitForMessagesTo(who.email, { count: 1, timeoutMs: WAIT });
        assert.ok(summary, `${who.displayName} was sent nothing`);
      }
      const carl = await getMessage((await messagesTo(PEOPLE.carl.email))[0].ID);
      const carlSaid = carl.Text.replace(/\s+/g, " ");
      assert.ok(carlSaid.includes(WAITING_LIST), "the waiting list's email does not say the owner's sentence");
      assert.ok(carlSaid.includes(CARLS_LINE), "the waiting list's email does not carry the lead's own line");
      assert.ok(!/capacity|places left|chances?/i.test(carlSaid), "the waiting list's email says something about places or chances");
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.finn]) {
        assert.equal((await messagesTo(who.email)).length, 1, `${who.displayName} was sent more than one email`);
      }
      assert.equal((await settleMessagesTo(PEOPLE.elio.email, { settleMs: 500 })).length, 0, "Elio was sent an email whose test is another course's to send");
    });

    await step(STEPS.lead[7], async () => {
      assert.equal((await settleMessagesTo(PEOPLE.dara.email, { settleMs: 3000 })).length, 0, "the person on hold was sent an email");
      const { context, page: dara } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(dara, origin);
        await signInAs(dara, PEOPLE.dara);
        await dara.goto(`${origin}/applications/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await dara.getByText(W.WHILE_WE_READ).first().waitFor({ timeout: WAIT });
        const text = await dara.locator("body").innerText();
        for (const word of ["On hold", "on hold", "Waiting to see how many places", lookAgain]) {
          assert.ok(!text.includes(word), `the page of the person on hold says ${JSON.stringify(word)}`);
        }
      } finally {
        await context.close();
      }
    });

    await step(STEPS.lead[8], async () => {
      const { context, page: carl } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(carl, origin);
        await signInAs(carl, PEOPLE.carl);
        await carl.goto(`${origin}/applications/${TERM}/${INTAKE.foundations}`, { waitUntil: "domcontentloaded" });
        await carl.getByText(WAITING_LIST).first().waitFor({ timeout: WAIT });
        const text = await carl.locator("body").innerText();
        for (const word of ["Standout", "Worrying", "Your lean", "reviewer"]) assert.ok(!text.includes(word), `an applicant's page says ${JSON.stringify(word)}`);
      } finally {
        await context.close();
      }
    });

    // A reopened view shows what the server holds now, and a reviewer is added or removed on its own.
    await step(STEPS.lead[9], async () => {
      const review = `${origin}/admin/admissions/forms/${TERM}/programmes/${INTAKE.draft}/review`;
      const setupApi = `/api/admissions/forms/${TERM}/programmes/${INTAKE.draft}/review/setup`;
      const named = async () => (await requestAs(page, "GET", setupApi)).json.setup.reviewers.map((person) => person.uid);
      // Start from nobody named, whatever an earlier run left (one removal at a time, as the screens do it).
      for (const uid of await named()) assert.equal((await requestAs(page, "PUT", `${setupApi}/reviewers`, { remove: uid })).status, 200);
      assert.deepEqual(await named(), [], "the intake starts with nobody named");
      await page.goto(review, { waitUntil: "domcontentloaded" });
      // The screen names people by their first name.
      const first = (who) => who.displayName.split(" ")[0];
      const add = async (who) => {
        await page.getByRole("button", { name: "Reviewers and batches", exact: true }).click();
        await page.getByRole("button", { name: "+ Add a reviewer to this intake" }).waitFor({ timeout: WAIT });
        if (await page.getByLabel("Add a reviewer").count() === 0) await page.getByRole("button", { name: "+ Add a reviewer to this intake" }).click();
        await page.getByLabel("Add a reviewer").selectOption({ label: first(who) });
        await page.getByRole("button", { name: "Add", exact: true }).click();
        await page.locator("span").filter({ hasText: new RegExp(`^${first(who)}$`) }).first().waitFor({ timeout: WAIT });
      };
      await add(PEOPLE.reviewerOne);
      // Another view, and back: the screen shows who is named on the server now, never the page's first load.
      await page.getByRole("button", { name: "All applications", exact: true }).click();
      await page.getByRole("button", { name: "Reviewers and batches", exact: true }).click();
      await page.locator("span").filter({ hasText: new RegExp(`^${first(PEOPLE.reviewerOne)}$`) }).first().waitFor({ timeout: WAIT });
      await add(PEOPLE.reviewerTwo);
      assert.deepEqual((await named()).sort(), [PEOPLE.reviewerOne.uid, PEOPLE.reviewerTwo.uid].sort(), "an earlier add was lost");
      // A request from a screen that never saw the second add takes back nothing but its own change.
      const removed = await requestAs(page, "PUT", `${setupApi}/reviewers`, { remove: PEOPLE.reviewerOne.uid });
      assert.equal(removed.status, 200);
      assert.deepEqual(await named(), [PEOPLE.reviewerTwo.uid]);
      const whole = await requestAs(page, "PUT", `${setupApi}/reviewers`, { reviewerUids: [PEOPLE.reviewerOne.uid] });
      assert.equal(whole.status, 400, "a whole list is no longer taken");
      assert.deepEqual(await named(), [PEOPLE.reviewerTwo.uid]);
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
