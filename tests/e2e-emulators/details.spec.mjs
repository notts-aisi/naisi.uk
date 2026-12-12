/**
 * THE DETAILS THAT ARE EASY TO LEAVE OUT: what is written in the
 * access-requirements box and who may open it, which links an answer may be,
 * and where a test email may go.
 *
 * Every "nobody else is shown it" looks at what was RECEIVED: the responses a
 * lead's and a reviewer's browser got while they read the application are
 * recorded, and searched for the seeded sentence after checking the set is
 * not empty and that it holds the application itself.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, PEOPLE, SETS, TERM, WORDS } from "../../scripts/e2e/emulators/people.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { seedDb } from "../../scripts/e2e/emulators/seed.mjs";
import { applyAnswers, siteTime, testDestination } from "../../scripts/e2e/emulators/words.mjs";
import { mailbox, newSitePage, openSiteBrowser, recordEverythingReceived, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target, waitForMailboxCount } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const A = await applyAnswers();
const S = await siteTime();
const D = await testDestination();
const WAIT = 30_000;
const BASE = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}`;
const REVIEW = `${BASE}/review`;
const apiOf = (intake) => `/api/admissions/forms/${TERM}/intakes/${intake}/application`;
const NO_SUCH_ID = "spec-nobody-has-this-id";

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

/**
 * The day, in London, the SERVER stored for the last change to somebody's access requirements: read inside the step, never once at load,
 * so a run that crosses midnight in London compares the page with the day the site wrote.
 */
async function changedDay(uid) {
  const stored = (await seedDb().doc(`admissionApplicationPrivate/${TERM}__${uid}`).get()).data();
  assert.ok(stored?.accessRequirementsUpdatedAt, `no stored change time for ${uid}`);
  return S.formatSiteDate(stored.accessRequirementsUpdatedAt.toDate(), { day: "numeric", month: "short", year: "numeric" });
}

/** How many times the log says an admin opened somebody's access requirements. */
async function openingsOf(subjectUid) {
  const snap = await seedDb().collection("courseAudit").where("kind", "==", "access-requirements-read").where("subjectUid", "==", subjectUid).get();
  return snap.size;
}

test("details: access requirements, links and where a test goes", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("details", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  const accessApi = (uid) => `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/applications/${uid}/access-requirements`;
  try {
    await signInAs(page, PEOPLE.admin);

    await step(STEPS.details[0], async () => {
      await page.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
      const bea = page.locator("tr").filter({ hasText: PEOPLE.bea.displayName });
      await bea.getByText("Access requirements", { exact: true }).waitFor({ timeout: WAIT });
      const carl = page.locator("tr").filter({ hasText: PEOPLE.carl.displayName });
      await carl.first().waitFor({ timeout: WAIT });
      assert.equal(await carl.getByText(/Access requirements/).count(), 0, "a marker where the box is empty");
      assert.equal(await page.getByText(/updated after sending/).count(), 0, "a change is marked that nobody made");

      const beaBefore = await openingsOf(PEOPLE.bea.uid);
      await page.goto(`${origin}${REVIEW}/applications/${PEOPLE.bea.uid}`, { waitUntil: "domcontentloaded" });
      assert.equal(await page.getByText(WORDS.access).count(), 0, "the text is on the page before it was opened");
      await page.locator("button:not([disabled])").filter({ hasText: `Show what ${PEOPLE.bea.displayName.split(" ")[0]} wrote` }).click();
      await page.getByText(WORDS.access).first().waitFor({ timeout: WAIT });
      assert.equal(await openingsOf(PEOPLE.bea.uid), beaBefore + 1, "the opening was not recorded");

      const carlBefore = await openingsOf(PEOPLE.carl.uid);
      await page.goto(`${origin}${REVIEW}/applications/${PEOPLE.carl.uid}`, { waitUntil: "domcontentloaded" });
      await page.locator("button:not([disabled])").filter({ hasText: `Show what ${PEOPLE.carl.displayName.split(" ")[0]} wrote` }).click();
      await page.getByText(`${PEOPLE.carl.displayName.split(" ")[0]} left this box empty.`).waitFor({ timeout: WAIT });
      assert.equal(await openingsOf(PEOPLE.carl.uid), carlBefore + 1, "the opening of an empty box was not recorded");
    });

    await step(STEPS.details[1], async () => {
      // One box for the term: Bea starts her second application and changes it there, after her first was sent.
      await as(browser, PEOPLE.bea, async (bea) => {
        const started = await requestAs(bea, "PUT", apiOf(INTAKE.policy), { kind: "start" });
        assert.equal(started.status, 200, started.text);
        const changed = await requestAs(bea, "PUT", `${apiOf(INTAKE.policy)}/access-requirements`, { accessRequirements: `${WORDS.access} (a later change)` });
        assert.equal(changed.status, 200, changed.text);
      });
      await page.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
      const bea = page.locator("tr").filter({ hasText: PEOPLE.bea.displayName });
      await bea.getByText(`Access requirements · updated after sending, ${await changedDay(PEOPLE.bea.uid)}`).waitFor({ timeout: WAIT });
      const carl = page.locator("tr").filter({ hasText: PEOPLE.carl.displayName });
      assert.equal(await carl.getByText(/updated after sending/).count(), 0);
    });

    await step(STEPS.details[2], async () => {
      for (const who of [PEOPLE.lead, PEOPLE.reviewerOne]) {
        const { context, page: staff } = await newSitePage(browser);
        const received = recordEverythingReceived(staff);
        try {
          await stubRecaptchaOnLoopback(staff, origin);
          await signInAs(staff, who);
          await staff.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
          await staff.getByRole("link", { name: PEOPLE.bea.displayName }).first().waitFor({ timeout: WAIT });
          await staff.goto(`${origin}${REVIEW}/applications/${PEOPLE.bea.uid}`, { waitUntil: "domcontentloaded" });
          await staff.getByText("Bea writes:").first().waitFor({ timeout: WAIT });
          const text = await staff.locator("body").innerText();
          assert.ok(!text.includes(WORDS.access), `${who.displayName} was shown the text`);
          assert.ok(!/Access requirements/.test(text), `${who.displayName} was shown the block or the marker`);
          const everything = await received.all();
          assert.ok(everything.length >= 3, "the recorder saw almost nothing");
          assert.ok(everything.some((r) => r.url.endsWith(PEOPLE.bea.uid) && r.text.includes("Bea writes:")), "the search never saw the application itself");
          for (const { url, text: body } of everything) {
            assert.ok(!body.includes(WORDS.access), `${url} carried the access-requirements text for ${who.displayName}`);
            assert.ok(!/accessRequirements|access-markers/.test(body.replace(/\/access-requirements/g, "")), `${url} carried an access-requirements key for ${who.displayName}`);
          }
          // The reader's route and the marker's route answer as for something that is not there.
          const real = await requestAs(staff, "POST", accessApi(PEOPLE.bea.uid), {});
          const none = await requestAs(staff, "POST", accessApi(NO_SUCH_ID), {});
          assert.equal(real.status, none.status);
          assert.equal(real.text, none.text, `${who.displayName} is told something different for a real person`);
          assert.ok([403, 404].includes(real.status), `the reader answered ${real.status}`);
          assert.ok(!real.text.includes(WORDS.access));
          const markers = await requestAs(staff, "GET", `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/review/access-markers`);
          assert.ok([403, 404].includes(markers.status), `the markers' route answered ${markers.status}`);
          assert.ok(!markers.text.includes(PEOPLE.bea.uid));
        } finally {
          received.stop();
          await context.close();
        }
      }
    });

    await step(STEPS.details[3], async () => {
      await as(browser, PEOPLE.nobody, async (member) => {
        const url = apiOf(INTAKE.foundations);
        const started = await requestAs(member, "PUT", url, { kind: "start" });
        assert.equal(started.status, 200, started.text);
        const save = (question, value) => requestAs(member, "PUT", url, { kind: "answers", setId: SETS.foundationsOwn, answers: { [question]: value } });
        const refusedAs = async (question, value, sentence) => {
          const answer = await save(question, value);
          assert.ok(answer.status >= 400 && answer.status < 500, `${value} on ${question} answered ${answer.status}`);
          assert.equal(answer.json?.error, sentence, `${value} on ${question} was not refused in the site's sentence`);
        };
        // The Google-only question: every look-alike is refused in the Google sentence.
        for (const value of [
          "http://drive.google.com/file/d/abc/view",
          "https://docs.google.com.example.com/document/d/abc",
          "https://docs.google.com@example.com/document/d/abc",
          "https://docs.google.com:8443/document/d/abc",
          "https://example.com/cv.pdf",
        ]) await refusedAs("cv", value, A.NOT_A_GOOGLE_LINK);
        for (const value of ["https://drive.google.com/file/d/abc123/view", "https://docs.google.com/document/d/abc123/edit"]) {
          const taken = await save("cv", value);
          assert.equal(taken.status, 200, `${value} was refused: ${taken.text}`);
        }
        // An ordinary link question takes any https address and refuses http.
        const taken = await save("link", "https://example.com/anything");
        assert.equal(taken.status, 200, taken.text);
        await refusedAs("link", "http://example.com/anything", A.NOT_A_LINK);
      });
    });

    await step(STEPS.details[4], async () => {
      const shared = "browser-spec-reply@example.com";
      const stage = `/api/admissions/forms/${TERM}/programmes/${INTAKE.policy}/stage-emails`;
      await page.goto(`${origin}/admin/admissions/forms/${TERM}/programmes/${INTAKE.policy}/review`, { waitUntil: "domcontentloaded" });
      await page.getByText("Email by stage", { exact: true }).first().click();
      await page.getByRole("radio", { name: /Started, not sent/ }).check();
      await page.getByLabel("Subject").fill("A test of where a test goes");
      await page.getByLabel("Message").fill("Hello {first name}. This is only a test of where a test goes.");
      const send = page.getByRole("button", { name: "Send me a test" });
      // To the sender.
      let before = (await mailbox()).length;
      await send.click();
      let after = await waitForMailboxCount(before + 1);
      assert.deepEqual(after.slice(before).flatMap((m) => m.to), [PEOPLE.admin.email], "a test to me went elsewhere");
      // To the shared inbox: the made-up name, and none of an applicant's details.
      await page.getByLabel("Send the test to:").selectOption("shared");
      before = after.length;
      await send.click();
      after = await waitForMailboxCount(before + 1);
      const arrived = after.slice(before);
      assert.deepEqual(arrived.flatMap((m) => m.to), [shared]);
      assert.ok(arrived[0].subject.includes("[Test, made-up first name]"), `the subject is ${arrived[0].subject}`);
      const body = await (await fetch(`${process.env.MAILPIT_URL}/api/v1/message/${arrived[0].id}`)).json();
      assert.ok(body.Text.includes("Hello Alex."), "the made-up first name is not where {first name} was written");
      for (const who of [PEOPLE.gus, PEOPLE.hal, PEOPLE.bea, PEOPLE.carl]) {
        assert.ok(!body.Text.includes(who.displayName), `${who.displayName}'s name is in the test`);
        assert.ok(!body.Text.includes(`Hello ${who.displayName.split(" ")[0]}`), `${who.displayName}'s first name stands in the test`);
        assert.ok(!body.Text.includes(who.email) && !body.Text.includes(who.universityEmail), `${who.displayName}'s address is in the test`);
      }
      // Any other destination, on each of the three test routes, is refused and sends nothing.
      const view = await requestAs(page, "GET", stage);
      const group = view.json.groups.find((g) => /Started, not sent/.test(g.label)).id;
      const routes = [
        [`${stage}/test`, { group, subject: "x", body: "y", draftId: null }],
        [`/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/decide/test`, { kind: "accept" }],
        [`/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/intake/confirmation-test`, { kind: "confirmation" }],
      ];
      const fixed = after.length;
      for (const [path, base] of routes) {
        for (const to of ["someone.else@example.com", "third", "", 7]) {
          const answer = await requestAs(page, "POST", path, { ...base, to });
          assert.equal(answer.status, 400, `${path} with to ${JSON.stringify(to)} answered ${answer.status} ${answer.text.slice(0, 120)}`);
          assert.equal(answer.json?.error, D.TEST_TO_REFUSED);
        }
      }
      assert.equal((await mailbox()).length, fixed, "a refused destination sent something");
    });

    await step(STEPS.details[5], async () => {
      // One person, one application, already sent: the box is on its own page and still changes what the term holds.
      const ownPage = `/applications/${TERM}/${INTAKE.foundations}`;
      const typed = "browser-spec: a quiet room, please (written after sending)";
      await as(browser, PEOPLE.carl, async (carl) => {
        await carl.goto(`${origin}${ownPage}`, { waitUntil: "domcontentloaded" });
        const box = carl.getByLabel(/Access requirements/);
        await box.waitFor({ timeout: WAIT });
        await carl.getByText("You can still change this after sending.").waitFor({ timeout: WAIT });
        await carl.waitForFunction(() => !document.querySelector("textarea[disabled]"), null, { timeout: WAIT });
        await box.fill(typed);
        await box.blur();
        await carl.getByText("Saved", { exact: true }).waitFor({ timeout: WAIT });
        // Back again: what was written is in the box.
        await carl.reload({ waitUntil: "domcontentloaded" });
        const again = carl.getByLabel(/Access requirements/);
        await again.waitFor({ timeout: WAIT });
        await carl.waitForFunction((words) => document.querySelector("textarea")?.value === words, typed, { timeout: WAIT });
      });
      await page.goto(`${origin}${REVIEW}`, { waitUntil: "domcontentloaded" });
      const carlRow = page.locator("tr").filter({ hasText: PEOPLE.carl.displayName });
      await carlRow.getByText(`Access requirements · updated after sending, ${await changedDay(PEOPLE.carl.uid)}`).waitFor({ timeout: WAIT });
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
