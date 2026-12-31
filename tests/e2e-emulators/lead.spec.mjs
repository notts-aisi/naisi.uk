/**
 * A COURSE LEAD'S JOURNEY: decisions, Ready to send, the test that has to come
 * before a send, the send, the person put on the waiting list, who is told so
 * in its one sentence, and the person on hold, who is told nothing.
 *
 * The lead is seeded SU-recognised committee, named lead of the Foundations
 * Fellowship's intake and not an admin. Five people have sent applications to
 * it (through the site's own routes, by the seed); this spec decides on them.
 *
 * Two rules of a send are shown here as well. A place promises the day its
 * course's groups go out, so it is refused on the one intake the seed leaves
 * without that day (the late intake, to which this spec has one more person
 * apply). And an invitation to the invitation-only course is sent only
 * by an admin or that course's own lead, once its own course's test is sent:
 * this lead's row for it says so, and an admin's waits for that test.
 *
 * Then the review of the person on the waiting list is still open on the
 * lead's page, with one line saying so, and the review of the person offered
 * a place is shut, in the site's sentence.
 *
 * Last, the lead adds a facilitator to the course by hand, with the email
 * unticked: a member this spec makes for itself, on nothing. They are listed
 * as having no group yet and needing their availability, nobody is emailed,
 * and naming them on a new group is refused in the site's sentence, with no
 * group made.
 *
 * And a member on nothing, approved with a confirmed university email (the
 * seed's own), applies to facilitate the course on its own page: the step puts
 * a form for facilitators on the intake, the member answers, confirms their
 * week, sends, and reads the sent page after a reload; nobody is emailed. The
 * step puts back everything it changed: the intake's settings, the member's
 * week, and the application.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMessage, messagesTo, settleMessagesTo, waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { INTAKE, PEOPLE, RUN, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { addDays, londonDay, seedDb, userDocument } from "../../scripts/e2e/emulators/seed.mjs";
import { sendAsSeededLate } from "../../scripts/e2e/emulators/seedApplications.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { applyWords, decideModel, facilitateApplyWords, facilitatingWords, freeConfirmWords, offerDaysWords, reviewModel } from "../../scripts/e2e/emulators/words.mjs";
import { openSiteBrowser, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target, newSitePage } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const D = await decideModel();
const O = await offerDaysWords();
const R = await reviewModel();
const F = await facilitatingWords();
const FA = await facilitateApplyWords();
const FREE = await freeConfirmWords();
const WAIT = 30_000;
const BASE = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.foundations}`;
const applicationPage = (who) => `${BASE}/review/applications/${who.uid}`;
const READY = `${BASE}/ready`;
/** The intake the seed leaves with no day for its groups to go out. */
const LATE = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.late}`;
/** The invitation-only course, whose own Ready to send tab tests its Invitation email. */
const INCUBATOR = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.incubator}`;
/** The sentence a person put on the waiting list reads, exactly, in the email and on their page. */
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
const sendButton = (page, who) => page.getByRole("button", { name: `Send ${who.displayName}’s decision` });
/** A row's Send once the page is live (it is disabled until then) and the row can go. */
const liveSend = (page, who) => page.locator(`button:not([disabled])[aria-label="Send ${who.displayName}’s decision"]`);
/** One row of Ready to send: the row that holds this person's Open link. */
const readyRow = (page, who) => page.getByRole("link", { name: `Open ${who.displayName}’s application` }).first().locator("..");
/** The review's own lean "Accept", inside "Your lean", which takes input only while the review can change. */
const lean = (page) => page.getByRole("group", { name: "Your lean" }).getByRole("radio", { name: "Accept", exact: true });
/**
 * What a row of another course's invitation says while that course's own test is not sent. The screen writes this
 * sentence itself (no words file holds it), so it is read by the same part of it this step has always read.
 */
const NEEDS_ITS_OWN_TEST = /has to be tested on Research Incubator/;
/** The Foundations intake's Facilitators view, and the two routes its Add a facilitator dialog asks. */
const FACILITATORS = `${BASE}/groups/facilitators`;
const FIND_FACILITATOR = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/find`;
const ADD_FACILITATOR = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/add`;
/** The placing board's Start the group, asked directly here only to be refused. */
const START_GROUP = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/placing/start`;
/**
 * The member the last step adds as a facilitator: made by the step itself, on nothing, approved, with an address on
 * the reserved domain, so no other spec ever meets them.
 */
const BY_HAND = { ...PEOPLE.nobody, uid: "spec-by-hand-facilitator", displayName: "Ottilie Brambleford", email: "spec-by-hand-facilitator@example.com", universityEmail: "spec-by-hand-facilitator@students.example.com" };
/** The page a person applies to facilitate the Foundations course on, and its two routes: the draft and the send. */
const FACILITATE = `/applications/${TERM}/${INTAKE.foundations}/facilitate`;
const FACILITATE_API = `/api/admissions/forms/${TERM}/intakes/${INTAKE.foundations}/facilitate`;
const FACILITATE_SEND = `/api/admissions/forms/${TERM}/intakes/${INTAKE.foundations}/facilitate/send`;
/** The free page's own route, which "Yes, this is right" posts to. */
const USUAL_RIGHT = "/api/availability/usual/right";
/** Who applies to facilitate: the seed's member on nothing, approved, with a confirmed university email. */
const APPLIER = PEOPLE.nobody;
/** The one question the step's form asks, and the answer typed to it. */
const FACILITATE_QUESTION = {
  id: "spec-which-reading",
  text: "Which reading would you most like to talk a group through, and why?",
  help: "",
  type: "long",
  options: [],
  minWords: null,
  maxWords: 150,
  required: true,
  scored: false,
};
const FACILITATE_ANSWER = "The second reading, because its argument rewards a slow read in company.";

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
      // The late intake's course has no day for its groups to go out (the seed leaves it unset), and a place's email
      // promises that day. Lark applies to it now, through the site's own routes, so the step needs no earlier spec.
      const lark = PEOPLE.lateApplicant;
      await sendAsSeededLate(lark, "Lark writes:");
      const stored = async () => (await seedDb().doc(`intakeApplications/${TERM}__${INTAKE.late}__${lark.uid}`).get()).data();
      const before = await stored();
      assert.ok(before?.sentAt, "the application to the late intake was not sent");
      // Its receipt is there before anything is counted, so a count taken now is the whole of what Lark was sent.
      const mailBefore = (await waitForMessagesTo(lark.email, { count: 1, timeoutMs: WAIT })).length;
      // On the decision itself: the site's sentence, and no way to send the place now.
      await page.goto(`${origin}${LATE}/review/applications/${lark.uid}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: lark.displayName }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: "Accept", exact: true }).click();
      await page.getByText(O.SET_GROUPS_DAY_FIRST).waitFor({ timeout: WAIT });
      assert.equal(await page.getByRole("button", { name: D.OFFER_PLACE.sendNow }).isDisabled(), true, "a place can be sent now with no day for the groups");
      await addToReady(page).click();
      await page.getByText(/Waiting in Ready to send/).waitFor({ timeout: WAIT });
      // On Ready to send: the list says the same sentence, and once the place's email is tested the day alone holds it.
      await page.goto(`${origin}${LATE}/ready`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: /Ready to send · 1/ }).waitFor({ timeout: WAIT });
      await page.getByText(O.SET_GROUPS_DAY_FIRST).waitFor({ timeout: WAIT });
      // Live first: the buttons are disabled until then. The kinds nothing waits for sit in a closed list and are not counted.
      await page.locator("button:not([disabled])").filter({ hasText: /^Send me the .+ test$/ }).first().waitFor({ timeout: WAIT });
      const tests = page.getByRole("button", { name: /^Send me the .+ test$/ });
      assert.equal(await tests.count(), 1, "the late intake offers a test of something other than the one place waiting");
      const leadBefore = (await messagesTo(PEOPLE.lead.email)).length;
      await tests.click();
      await page.getByText(/test went to/).waitFor({ timeout: WAIT });
      await waitForMessagesTo(PEOPLE.lead.email, { count: leadBefore + 1, timeoutMs: WAIT });
      await page.getByText(/Tested: /).waitFor({ timeout: WAIT });
      assert.equal(await page.getByRole("button", { name: /^Send me the .+ test$/ }).count(), 0, "the place's email is still untested");
      await page.getByText(O.SET_GROUPS_DAY_FIRST).waitFor({ timeout: WAIT });
      assert.equal(await sendButton(page, lark).isDisabled(), true, "a place with no day for the groups can be sent from its row");
      assert.equal(await page.getByRole("checkbox", { name: `Send ${lark.displayName} now` }).isDisabled(), true, "a place with no day for the groups is ticked for Send n now");
      // A direct request is refused in the same words. The route answers after its own send, so nothing can follow a refusal.
      const refused = await requestAs(page, "POST", `/api/admissions/forms/${TERM}/programmes/${INTAKE.late}/decide/send`, { uid: lark.uid, message: "" });
      assert.equal(refused.status, 409, `a place with no day for the groups answered ${refused.status}`);
      assert.equal(refused.json?.error, O.SET_GROUPS_DAY_FIRST, "the refusal is not the site's sentence for a course with no day for its groups");
      assert.equal(before.result ?? null, null);
      assert.equal((await stored()).result ?? null, null, "a refused place wrote a result");
      assert.equal((await messagesTo(lark.email)).length, mailBefore, "a refused place was emailed");
    });

    await step(STEPS.lead[6], async () => {
      await page.goto(`${origin}${READY}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: /Ready to send · 4/ }).waitFor({ timeout: WAIT });
      await page.getByRole("heading", { name: /On hold · 1/ }).waitFor({ timeout: WAIT });
      const testButtons = page.getByRole("button", { name: /^Send me the .+ test$/ });
      // Live first (the buttons are disabled until then), so a shut row is shut by the rule and not by the page loading.
      await page.locator("button:not([disabled])").filter({ hasText: /^Send me the .+ test$/ }).first().waitFor({ timeout: WAIT });
      // Before any test: no row this lead may send can be sent, and the bulk button names none.
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.finn]) {
        assert.equal(await sendButton(page, who).isDisabled(), true, `${who.displayName} can be sent before a test`);
      }
      // Elio's decision is an invitation to the invitation-only course, which only an admin or that course's own lead
      // may send: this lead's row has no Send at all, and says why beside the test it waits for.
      const elioRow = readyRow(page, PEOPLE.elio);
      await elioRow.getByText(D.ONLY_THE_INVITED_COURSES_DECIDERS).waitFor({ timeout: WAIT });
      await elioRow.getByText(NEEDS_ITS_OWN_TEST).waitFor({ timeout: WAIT });
      assert.equal(await sendButton(page, PEOPLE.elio).count(), 0, "the lead of the first course has a Send for another course's invitation");
      assert.equal(await page.getByRole("checkbox", { name: `Send ${PEOPLE.elio.displayName} now` }).isDisabled(), true, "another course's invitation is ticked for this lead's Send n now");
      const before = (await messagesTo(PEOPLE.lead.email)).length;
      const wanted = await testButtons.count();
      assert.equal(wanted, 3, `${wanted} kinds of email were offered a test, not the three this lead may send`);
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
      // Tested: the three this lead may send open, and Elio's row still has no Send and still says why.
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.finn]) await liveSend(page, who).waitFor({ timeout: WAIT });
      assert.equal(await sendButton(page, PEOPLE.elio).count(), 0, "a test of this course's emails gave the lead a Send for another course's invitation");
      await elioRow.getByText(D.ONLY_THE_INVITED_COURSES_DECIDERS).waitFor({ timeout: WAIT });

      // An admin may send it, and it waits for its own course's test: shut while every kind of this course is tested,
      // open once the Invitation is tested on the invited course's own Ready to send tab. Nobody presses it here.
      const { context, page: admin } = await newSitePage(browser);
      try {
        await stubRecaptchaOnLoopback(admin, origin);
        await signInAs(admin, PEOPLE.admin);
        await admin.goto(`${origin}${READY}`, { waitUntil: "domcontentloaded" });
        await liveSend(admin, PEOPLE.bea).waitFor({ timeout: WAIT });
        const elioForAdmin = readyRow(admin, PEOPLE.elio);
        await elioForAdmin.getByText(NEEDS_ITS_OWN_TEST).waitFor({ timeout: WAIT });
        assert.equal(await elioForAdmin.getByText(D.ONLY_THE_INVITED_COURSES_DECIDERS).count(), 0, "an admin is told only the invited course's deciders may send it");
        assert.equal(await sendButton(admin, PEOPLE.elio).isDisabled(), true, "an invitation can be sent before its own course's test");
        await admin.goto(`${origin}${INCUBATOR}/ready`, { waitUntil: "domcontentloaded" });
        // Nothing waits on the invited course's own tab, so its Invitation test sits in the closed list of other emails:
        // opened once the page is live (the button is enabled only then).
        const invitationTest = admin.locator("button:not([disabled])").filter({ hasText: /^Send me the Invitation test$/ });
        await invitationTest.waitFor({ state: "attached", timeout: WAIT });
        await admin.getByText("Other emails to test").click();
        await invitationTest.waitFor({ timeout: WAIT });
        const adminBefore = (await messagesTo(PEOPLE.admin.email)).length;
        await invitationTest.click();
        await admin.getByText(/test went to/).waitFor({ timeout: WAIT });
        const [invitation] = await waitForMessagesTo(PEOPLE.admin.email, { count: adminBefore + 1, timeoutMs: WAIT });
        assert.ok(invitation.Subject.startsWith("[Test]"), "the Invitation test is not marked as one");
        await admin.goto(`${origin}${READY}`, { waitUntil: "domcontentloaded" });
        await liveSend(admin, PEOPLE.elio).waitFor({ timeout: WAIT });
        assert.equal(await readyRow(admin, PEOPLE.elio).getByText(NEEDS_ITS_OWN_TEST).count(), 0, "the row still asks for its own course's test");
      } finally {
        await context.close();
      }
      assert.equal((await messagesTo(PEOPLE.elio.email)).length, 0, "Elio was sent something while nobody pressed Send");
    });

    await step(STEPS.lead[7], async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: /^Send 3 now$/ }).click();
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.finn]) {
        const [summary] = await waitForMessagesTo(who.email, { count: 1, timeoutMs: WAIT });
        assert.ok(summary, `${who.displayName} was sent nothing`);
      }
      const carl = await getMessage((await messagesTo(PEOPLE.carl.email))[0].ID);
      const carlSaid = carl.Text.replace(/\s+/g, " ");
      assert.ok(carlSaid.includes(WAITING_LIST), "the waiting list's email does not say its sentence");
      assert.ok(carlSaid.includes(CARLS_LINE), "the waiting list's email does not carry the lead's own line");
      assert.ok(!/capacity|places left|chances?/i.test(carlSaid), "the waiting list's email says something about places or chances");
      for (const who of [PEOPLE.bea, PEOPLE.carl, PEOPLE.finn]) {
        assert.equal((await messagesTo(who.email)).length, 1, `${who.displayName} was sent more than one email`);
      }
      assert.equal((await settleMessagesTo(PEOPLE.elio.email, { settleMs: 500 })).length, 0, "Elio was sent another course's invitation, which this lead may not send");
    });

    await step(STEPS.lead[8], async () => {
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

    await step(STEPS.lead[9], async () => {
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
    await step(STEPS.lead[10], async () => {
      const review = `${origin}/admin/admissions/forms/${TERM}/programmes/${INTAKE.draft}/review`;
      const setupApi = `/api/admissions/forms/${TERM}/programmes/${INTAKE.draft}/review/setup`;
      const named = async () => (await requestAs(page, "GET", setupApi)).json.setup.reviewers.map((person) => person.uid);
      // Start from nobody named, whatever an earlier run left (one removal at a time, as the screens do it).
      for (const uid of await named()) assert.equal((await requestAs(page, "PUT", `${setupApi}/reviewers`, { remove: uid })).status, 200);
      assert.deepEqual(await named(), [], "the intake starts with nobody named");
      await page.goto(review, { waitUntil: "domcontentloaded" });
      // The screen names people by their first name.
      const first = (who) => who.displayName.split(" ")[0];
      // Each view is an address: Reviewers and batches is a link at the head of All applications, and All applications
      // a link in the row of views.
      const toBatches = async () => {
        await page.getByRole("link", { name: "Reviewers and batches", exact: true }).click();
        await page.waitForURL(/[?&]view=batches/, { timeout: WAIT });
      };
      const add = async (who) => {
        if (!/[?&]view=batches/.test(page.url())) await toBatches();
        await page.getByRole("button", { name: "+ Add a reviewer to this intake" }).waitFor({ timeout: WAIT });
        if (await page.getByLabel("Add a reviewer").count() === 0) await page.getByRole("button", { name: "+ Add a reviewer to this intake" }).click();
        await page.getByLabel("Add a reviewer").selectOption({ label: first(who) });
        await page.getByRole("button", { name: "Add", exact: true }).click();
        await page.locator("span").filter({ hasText: new RegExp(`^${first(who)}$`) }).first().waitFor({ timeout: WAIT });
      };
      await add(PEOPLE.reviewerOne);
      // Another view, and back: the screen shows who is named on the server now, never the page's first load.
      await page.getByRole("navigation", { name: "Views" }).getByRole("link", { name: "All applications", exact: true }).click();
      await page.waitForURL(/[?&]view=all/, { timeout: WAIT });
      await toBatches();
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

    // Reviews stay open while somebody is on the waiting list, and lock once a final decision is sent.
    await step(STEPS.lead[11], async () => {
      await page.goto(`${origin}${applicationPage(PEOPLE.carl)}`, { waitUntil: "domcontentloaded" });
      await page.getByText(R.stillOpenReviewLine("waiting-list", PEOPLE.carl.displayName.split(" ")[0])).waitFor({ timeout: WAIT });
      assert.equal(await lean(page).isDisabled(), false, "the review of the person on the waiting list is shut");
      assert.equal(await page.getByText(R.DECISION_SENT_REVIEW).count(), 0, "the page says the review of the person on the waiting list can no longer change");
      await page.goto(`${origin}${applicationPage(PEOPLE.bea)}`, { waitUntil: "domcontentloaded" });
      await page.getByText(R.DECISION_SENT_REVIEW).waitFor({ timeout: WAIT });
      assert.equal(await lean(page).isDisabled(), true, "the review of the person offered a place is open");
      assert.equal(await page.getByText(/You can still add to your review or change it\./).count(), 0, "the page of the person offered a place says the review is still open");
    });

    // A facilitator added by hand is one at once, with no group, and cannot be given a group until they say when they are free.
    await step(STEPS.lead[12], async () => {
      const first = BY_HAND.displayName.split(" ")[0];
      await seedDb().doc(`users/${BY_HAND.uid}`).set(userDocument(BY_HAND));
      const standing = seedDb().doc(`courseFacilitating/${RUN.foundations}__standing__${BY_HAND.uid}`);
      assert.equal((await standing.get()).exists, false, "the member the step adds is already a facilitator here");

      await page.goto(`${origin}${FACILITATORS}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: F.WITH_NO_GROUP_YET }).waitFor({ timeout: WAIT });
      // Live first: the button is enabled only once the page is.
      await page.locator("button:not([disabled])").filter({ hasText: F.ADD_A_FACILITATOR }).waitFor({ timeout: WAIT });
      await page.getByRole("button", { name: F.ADD_A_FACILITATOR, exact: true }).click();
      const dialog = page.getByRole("dialog", { name: F.ADD_A_FACILITATOR });
      const search = dialog.getByRole("searchbox", { name: F.NAME_OR_EMAIL });
      await search.waitFor({ timeout: WAIT });

      // The dialog finds them as the lead types, through its own route, with the card's line.
      const found = page.waitForResponse((res) => new URL(res.url()).pathname === FIND_FACILITATOR && res.request().method() === "GET", { timeout: WAIT });
      await search.fill(BY_HAND.displayName);
      assert.equal((await found).status(), 200, "the finder did not answer");
      const card = dialog.getByRole("button", { name: new RegExp(BY_HAND.displayName) });
      await card.getByText(F.FOUND_FREE).waitFor({ timeout: WAIT });
      await dialog.locator("button:not([disabled])").filter({ hasText: BY_HAND.displayName }).waitFor({ timeout: WAIT });
      await card.click();
      await dialog.getByText(F.atOnce(first)).waitFor({ timeout: WAIT });

      // Unticked, the button says it emails nobody.
      const tick = dialog.getByRole("checkbox", { name: F.EMAIL_THEM_A_LINK });
      assert.equal(await tick.isChecked(), true, "the email is not ticked to begin with");
      await tick.uncheck();
      assert.equal(await tick.isChecked(), false);
      const press = dialog.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${F.addButton(first, false)}$`) });
      await press.waitFor({ timeout: WAIT });
      const added = page.waitForResponse((res) => new URL(res.url()).pathname === ADD_FACILITATOR && res.request().method() === "POST", { timeout: WAIT });
      await press.click();
      const answer = await added;
      assert.equal(answer.status(), 200, "the add was refused");
      assert.deepEqual(await answer.json(), { ok: true, emailed: false, said: F.added(first, false) });
      await page.getByText(F.added(first, false)).waitFor({ timeout: WAIT });

      // Listed with no group yet, as needing their availability, with the way to ask for it.
      const row = page.getByRole("listitem").filter({ hasText: BY_HAND.displayName });
      await row.getByText(F.AVAILABILITY_NEEDED).waitFor({ timeout: WAIT });
      await row.getByText(F.NO_GROUP_YET).waitFor({ timeout: WAIT });
      await row.getByText(F.NEEDS_AVAILABILITY_FIRST).waitFor({ timeout: WAIT });
      await row.getByText(/^Added by hand/).waitFor({ timeout: WAIT });
      await row.getByRole("button", { name: F.ASK_FOR_THEIR_AVAILABILITY }).waitFor({ timeout: WAIT });

      // Stored as one standing, by hand, by the lead, and never asked: nothing was claimed, so nothing went.
      const stored = (await standing.get()).data();
      assert.deepEqual(
        [stored?.how, stored?.byUid, stored?.availabilityAsks, stored?.availabilityAskedAt ?? null],
        ["by-hand", PEOPLE.lead.uid, 0, null],
        "the standing is not the one the add writes",
      );
      assert.equal((await messagesTo(BY_HAND.email)).length, 0, "the person added with the email unticked was emailed");

      // Naming them on a new group is refused in the site's sentence, before anything is made.
      const groups = seedDb().collection("courseGroups").where("runId", "==", RUN.foundations);
      const before = (await groups.get()).size;
      const refused = await requestAs(page, "POST", START_GROUP, {
        name: "Wednesday trial group",
        weekday: 3,
        start: "18:00",
        minutes: 90,
        places: 10,
        campus: "jubilee",
        room: "",
        facilitatorUid: BY_HAND.uid,
        place: [],
      });
      assert.equal(refused.status, 409, `naming them on a new group answered ${refused.status}`);
      assert.equal(refused.json?.error, F.cantBeGivenAGroupYet(BY_HAND.displayName), "the refusal is not the site's sentence");
      assert.equal((await groups.get()).size, before, "a group was made");
    });

    // A member on nothing applies to facilitate the course: answers, confirms their week, sends, and reads it back.
    await step(STEPS.lead[13], async () => {
      const settings = seedDb().doc(`intakeSettings/${TERM}__${INTAKE.foundations}`);
      const record = seedDb().doc(`courseFacilitating/${RUN.foundations}__facapply__${APPLIER.uid}`);
      const week = seedDb().doc(`availability/${APPLIER.uid}`);
      const settingsBefore = await settings.get();
      const weekBefore = await week.get();
      assert.ok(settingsBefore.exists, "the intake has no settings to put a form on");
      assert.equal(settingsBefore.data()?.facilitatorForm, undefined, "the intake has a form for facilitators already");
      assert.equal((await record.get()).exists, false, "the member has an application to facilitate already");
      const mailBefore = (await messagesTo(APPLIER.email)).length;
      try {
        // What the step needs: an open form (one question, closing in a fortnight), and the member's week not yet said.
        await settings.update({ facilitatorForm: { questions: [FACILITATE_QUESTION], closesOn: addDays(londonDay(new Date()), 14), startedFrom: null, lockedAt: null } });
        if (weekBefore.exists) await week.delete();

        const { context, page: applier } = await newSitePage(browser);
        try {
          await stubRecaptchaOnLoopback(applier, origin);
          await signInAs(applier, APPLIER);
          await applier.goto(`${origin}${FACILITATE}`, { waitUntil: "domcontentloaded" });
          await applier.getByRole("heading", { name: FA.applyTitle("Foundations Fellowship") }).waitFor({ timeout: WAIT });
          await applier.getByText(/^Applications to facilitate close on /).waitFor({ timeout: WAIT });
          // Live first: Send is enabled only once the page is.
          const send = applier.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${FA.SEND}$`) });
          await send.waitFor({ timeout: WAIT });
          assert.equal((await record.get()).exists, false, "opening the page started an application");

          // The answer: the first change starts the record, through the page's own route.
          const answer = applier.getByLabel(FACILITATE_QUESTION.text);
          await answer.waitFor({ timeout: WAIT });
          const saved = applier.waitForResponse((res) => new URL(res.url()).pathname === FACILITATE_API && res.request().method() === "PUT", { timeout: WAIT });
          await answer.fill(FACILITATE_ANSWER);
          assert.equal(await answer.inputValue(), FACILITATE_ANSWER);
          const draft = await saved;
          assert.equal(draft.status(), 200, "the draft was not saved");
          assert.equal((await draft.json()).created, true, "the first save did not start the application");
          const started = (await record.get()).data();
          assert.deepEqual([started?.kind, started?.sentAt ?? null, started?.answers?.[FACILITATE_QUESTION.id]], ["application", null, FACILITATE_ANSWER]);

          // Their week: the main campus, an evening typed in, then Yes, this is right.
          const mainCampus = applier.getByRole("group", { name: "Your main campus" });
          await mainCampus.getByText("Jubilee", { exact: true }).waitFor({ timeout: WAIT });
          await mainCampus.getByText("Jubilee", { exact: true }).click();
          assert.ok(await applier.getByRole("radio", { name: "Jubilee" }).isChecked(), "the main campus is not chosen");
          const typing = applier.locator("button:not([disabled])").filter({ hasText: "Add times by typing instead" });
          await typing.waitFor({ timeout: WAIT });
          await typing.click();
          const from = applier.getByLabel("From", { exact: true });
          await from.waitFor({ timeout: WAIT });
          await from.fill("6pm");
          const to = applier.getByLabel("To", { exact: true });
          await to.waitFor({ timeout: WAIT });
          await to.fill("9pm");
          const add = applier.locator("button:not([disabled])").filter({ hasText: /^Add time$/ });
          await add.waitFor({ timeout: WAIT });
          await add.click();
          await applier.getByRole("list", { name: "Your times" }).waitFor({ timeout: WAIT });
          const right = applier.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${FREE.YES_THIS_IS_RIGHT}$`) });
          await right.waitFor({ timeout: WAIT });
          const confirmed = applier.waitForResponse((res) => new URL(res.url()).pathname === USUAL_RIGHT && res.request().method() === "POST", { timeout: WAIT });
          await right.click();
          assert.equal((await confirmed).status(), 200, "the week was not confirmed");
          await applier.getByText(/^You confirmed this on /).waitFor({ timeout: WAIT });

          // Send: the page reloads into the sent page, the line saying who reads it.
          const sentLine = FA.sentLine("Foundations Fellowship", PEOPLE.lead.displayName.split(" ")[0]);
          await send.waitFor({ timeout: WAIT });
          const sent = applier.waitForResponse((res) => new URL(res.url()).pathname === FACILITATE_SEND && res.request().method() === "POST", { timeout: WAIT });
          await send.click();
          assert.equal((await sent).status(), 200, "the application was not sent");
          await applier.getByText(sentLine).waitFor({ timeout: WAIT });

          // After a reload: still the sent page, the answer read back, nothing to press.
          await applier.reload({ waitUntil: "domcontentloaded" });
          await applier.getByText(sentLine).waitFor({ timeout: WAIT });
          await applier.getByText(FACILITATE_ANSWER).first().waitFor({ timeout: WAIT });
          assert.equal(await applier.getByRole("button", { name: FA.SEND, exact: true }).count(), 0, "the sent page still offers Send");
        } finally {
          await context.close();
        }

        // Stored once, with the question as it read, the form locked by it; and nobody emailed.
        const stored = (await record.get()).data();
        assert.ok(stored?.sentAt, "the application is not stored as sent");
        assert.deepEqual(stored?.questions?.map((q) => q.id), [FACILITATE_QUESTION.id]);
        assert.equal(stored?.decision ?? null, null);
        assert.ok((await settings.get()).data()?.facilitatorForm?.lockedAt, "the form's questions were not locked by the send");
        assert.equal((await messagesTo(APPLIER.email)).length, mailBefore, "somebody applying to facilitate was emailed");
      } finally {
        // Put back what the step changed: the application, the intake's settings and the member's week.
        await record.delete();
        await settings.set(settingsBefore.data());
        if (weekBefore.exists) await week.set(weekBefore.data());
        else await week.delete();
      }
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
