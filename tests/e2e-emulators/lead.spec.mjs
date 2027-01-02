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
 *
 * Then the lead invites that same member to facilitate, with a line of the
 * lead's own: the first press is refused until the invitation's test has gone
 * to the lead, then one email goes to the member alone and the list shows them
 * invited. The member, signed in, opens the page the email links to, confirms
 * their week, says why and says yes; the lead's list then shows no invitation
 * and lists them as a facilitator with no group, and nobody else is emailed.
 * The step puts back what it changed: the invitation, the standing the yes
 * wrote, the intake's settings (the test's record) and the member's week.
 *
 * Then the lead decides one: a member this spec makes for itself, with an
 * application to facilitate it seeds as sent, and a saved week. The lead opens
 * it from the Facilitators view's list, reads the answer and the week, chooses
 * No, sends themselves the test the press waits for, writes a note, and says
 * no while the person's address is on the suppression list, so the one mail
 * door drops the email: the page says it is decided and, read from the
 * screen after its own refresh and again after a reload, that the email did
 * not go, and the list's row says so. With the address off the list, the lead
 * presses Send the email again: one email reaches the person, with the note,
 * and the line goes. The step puts back what it changed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMessage, hrefUrls, messagesTo, settleMessagesTo, waitForMessagesTo } from "../../scripts/e2e/lib/mailpit.mjs";
import { INTAKE, PEOPLE, RUN, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { addDays, londonDay, seedDb, userDocument } from "../../scripts/e2e/emulators/seed.mjs";
import { sendAsSeededLate } from "../../scripts/e2e/emulators/seedApplications.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import {
  applyWords,
  availabilityCodec,
  availabilityModel,
  decideModel,
  emailDocIds,
  facilitateApplyWords,
  facilitatingWords,
  facilitatorDecideWords,
  freeConfirmWords,
  invitationDays,
  invitationWords,
  offerDaysWords,
  reviewModel,
} from "../../scripts/e2e/emulators/words.mjs";
import { openSiteBrowser, recorderFor, requestAs, signInAs, stubRecaptchaOnLoopback, target, newSitePage } from "../../scripts/e2e/emulators/support.mjs";

const { origin } = target();
const W = await applyWords();
const D = await decideModel();
const O = await offerDaysWords();
const R = await reviewModel();
const F = await facilitatingWords();
const FA = await facilitateApplyWords();
const FREE = await freeConfirmWords();
const IW = await invitationWords();
const { dayLabel } = await invitationDays();
const DW = await facilitatorDecideWords();
const { emailDocId } = await emailDocIds();
const CODEC = await availabilityCodec();
const { AVAILABILITY_GRID } = await availabilityModel();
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
/** Invite somebody to facilitate: its press and its test, on the Foundations intake. */
const INVITE_FACILITATOR = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/invite`;
const INVITE_TEST = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/invite/test`;
/** The page an invitation opens, and the route its answer posts to. */
const INVITED_PAGE = (inviteId) => `/learn/facilitate/invited/${inviteId}`;
const ANSWER_INVITATION = (inviteId) => `/api/courses/facilitating/invitations/${inviteId}`;
/** Who is invited: the seed's member on nothing again, once the step before has put back what it changed. */
const INVITEE = PEOPLE.nobody;
/** The lead's own line in the invitation, and the member's reason for saying yes. */
const INVITATION_LINE = "Your questions in the reading group kept the room talking.";
const INVITEE_WHY = "I would like to help a small group get through the harder readings.";
/** A sentence or a label with every character taken as itself, for a pattern. */
const asWritten = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A sentence or a label as a pattern that matches the whole text and nothing more. */
const exactly = (text) => new RegExp(`^${asWritten(text)}$`);
/** Holds until a field that was pressed has the keyboard, so nothing typed lands before it or anywhere else. */
const keyboardIn = async (page, field) =>
  page.waitForFunction((el) => document.activeElement === el, await field.elementHandle(), { timeout: WAIT });
/**
 * Whose application to facilitate the lead decides: made by the step itself, on nothing, approved, with an address on
 * the reserved domain, so no other spec ever meets them; they never sign in.
 */
const TO_DECIDE = { ...PEOPLE.nobody, uid: "spec-facilitate-applicant", displayName: "Corin Haverstock", email: "spec-facilitate-applicant@example.com", universityEmail: "spec-facilitate-applicant@students.example.com" };
/** One application to facilitate, for its staff; the decision on it; and the test of the decision's email. */
const FACILITATOR_APPLICATION = (who) => `${BASE}/people/facilitate/${who.uid}`;
const READ_FACILITATOR_APPLICATION = (who) => `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/applications/${who.uid}`;
const DECIDE_FACILITATOR_APPLICATION = (who) => `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/applications/${who.uid}/decide`;
const DECISION_TEST = `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/applications/test`;
const SEND_AGAIN = (who) => `/api/admissions/forms/${TERM}/programmes/${INTAKE.foundations}/facilitators/applications/${who.uid}/resend`;
const DECIDE_ANSWER = "I have run a reading circle at my hall for a year and would like to try a course.";
const DECIDE_NOTE = "Thank you for the care in your answer; we hope you will take part this term.";

/** A saved week as the site stores one: Mondays 6pm to 9pm, at Jubilee. */
function mondayEvenings() {
  const grid = { ...AVAILABILITY_GRID };
  const slots = CODEC.slotCountFor(grid);
  const monday = Array.from({ length: slots }, (_, at) => {
    const minute = grid.startMinute + at * grid.slotMinutes;
    return minute >= 18 * 60 && minute < 21 * 60;
  });
  const days = Array.from({ length: 7 }, (_, day) => (day === 1 ? monday : new Array(slots).fill(false)));
  return { grid, usualWeek: { ...grid, days: CODEC.encodeMask(days, grid) }, weeks: {}, mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] };
}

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
          // Held first on a control that is live only once the page has hydrated, so the campus press is never dropped.
          const typing = applier.locator("button:not([disabled])").filter({ hasText: "Add times by typing instead" });
          await typing.waitFor({ timeout: WAIT });
          const mainCampus = applier.getByRole("group", { name: "Your main campus" });
          await mainCampus.getByText("Jubilee", { exact: true }).waitFor({ timeout: WAIT });
          await mainCampus.getByText("Jubilee", { exact: true }).click();
          assert.ok(await applier.getByRole("radio", { name: "Jubilee" }).isChecked(), "the main campus is not chosen");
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

    // The lead invites a member on nothing to facilitate; the member says yes on their own page; nothing else is made.
    await step(STEPS.lead[14], async () => {
      const first = INVITEE.displayName.split(" ")[0];
      const course = "Foundations Fellowship";
      const today = londonDay(new Date());
      const replyBy = addDays(today, 7);
      const settings = seedDb().doc(`intakeSettings/${TERM}__${INTAKE.foundations}`);
      const standing = seedDb().doc(`courseFacilitating/${RUN.foundations}__standing__${INVITEE.uid}`);
      const week = seedDb().doc(`availability/${INVITEE.uid}`);
      const theirInvitations = async () =>
        (await seedDb().collection("courseFacilitating").where("uid", "==", INVITEE.uid).get()).docs.filter(
          (doc) => doc.data().kind === "invitation" && doc.data().runId === RUN.foundations,
        );
      const settingsBefore = await settings.get();
      const weekBefore = await week.get();
      assert.ok(settingsBefore.exists, "the intake has no settings to record the test on");
      assert.equal(settingsBefore.data()?.emailTests?.["facilitator-invitation"], undefined, "the invitation's test was sent before this step");
      assert.equal((await standing.get()).exists, false, "the member is a facilitator here already");
      assert.deepEqual(await theirInvitations(), [], "the member has an invitation here already");
      const leadMailBefore = (await messagesTo(PEOPLE.lead.email)).length;
      const mailBefore = (await messagesTo(INVITEE.email)).length;
      try {
        await page.goto(`${origin}${FACILITATORS}`, { waitUntil: "domcontentloaded" });
        await page.getByRole("heading", { name: F.WITH_NO_GROUP_YET }).waitFor({ timeout: WAIT });
        // Live first: the button is enabled only once the page is.
        const opens = page.locator("button:not([disabled])").filter({ hasText: exactly(IW.INVITE_TO_FACILITATE) });
        await opens.waitFor({ timeout: WAIT });
        await opens.click();
        const dialog = page.getByRole("dialog", { name: IW.INVITE_SOMEBODY });
        const search = dialog.getByRole("searchbox", { name: F.NAME_OR_EMAIL });
        await search.waitFor({ timeout: WAIT });
        await search.click();
        await keyboardIn(page, search);

        // Found by their exact address, so nobody else's card can be the one pressed.
        const found = page.waitForResponse((res) => new URL(res.url()).pathname === FIND_FACILITATOR && res.request().method() === "GET", { timeout: WAIT });
        await search.fill(INVITEE.email);
        assert.equal((await found).status(), 200, "the finder did not answer");
        const card = dialog.getByRole("button", { name: new RegExp(INVITEE.displayName) });
        await card.getByText(F.FOUND_FREE).waitFor({ timeout: WAIT });
        await dialog.locator("button:not([disabled])").filter({ hasText: INVITEE.displayName }).waitFor({ timeout: WAIT });
        await card.click();
        await dialog.getByText(IW.answersComeTo(first)).waitFor({ timeout: WAIT });

        // A line of the lead's own; a week to answer, filled in by the page, never before tomorrow; the three questions.
        const line = dialog.getByRole("textbox", { name: new RegExp(`^${asWritten(IW.lineTo(first))}`) });
        await line.waitFor({ timeout: WAIT });
        await line.click();
        await keyboardIn(page, line);
        await line.fill(INVITATION_LINE);
        const answerBy = dialog.getByLabel(IW.ANSWER_BY, { exact: true });
        assert.equal(await answerBy.inputValue(), replyBy, "the day to answer by is not a week ahead");
        assert.equal(await answerBy.getAttribute("min"), addDays(today, 1), "the day to answer by may be before tomorrow");
        for (const question of IW.THE_THREE_QUESTIONS) await dialog.getByText(question, { exact: true }).waitFor({ timeout: WAIT });

        // The first press is refused until the invitation's test has gone to the lead.
        const press = dialog.locator("button:not([disabled])").filter({ hasText: exactly(IW.inviteButton(first)) });
        await press.waitFor({ timeout: WAIT });
        const refused = page.waitForResponse((res) => new URL(res.url()).pathname === INVITE_FACILITATOR && res.request().method() === "POST", { timeout: WAIT });
        await press.click();
        const before = await refused;
        assert.equal(before.status(), 409, `an invitation before its test answered ${before.status()}`);
        assert.equal((await before.json()).error, IW.TEST_FIRST);
        await dialog.getByText(IW.TEST_FIRST).waitFor({ timeout: WAIT });
        assert.deepEqual(await theirInvitations(), [], "an invitation was made before its test");
        const testButton = dialog.locator("button:not([disabled])").filter({ hasText: exactly(IW.SEND_ME_THE_TEST) });
        await testButton.waitFor({ timeout: WAIT });
        const testSent = page.waitForResponse((res) => new URL(res.url()).pathname === INVITE_TEST && res.request().method() === "POST", { timeout: WAIT });
        await testButton.click();
        assert.equal((await testSent).status(), 200, "the invitation's test was not sent");
        await dialog.getByText(/test went to/).waitFor({ timeout: WAIT });
        const leadMail = await waitForMessagesTo(PEOPLE.lead.email, { count: leadMailBefore + 1, timeoutMs: WAIT });
        assert.ok(leadMail[0].Subject.startsWith("[Test]") && leadMail[0].Subject.includes(IW.invitationSubject(course)), "the lead's newest message is not the invitation's test");

        // Then the invitation: one email to that one person, its button opening their own page.
        await press.waitFor({ timeout: WAIT });
        const invited = page.waitForResponse((res) => new URL(res.url()).pathname === INVITE_FACILITATOR && res.request().method() === "POST", { timeout: WAIT });
        await press.click();
        const made = await invited;
        assert.equal(made.status(), 200, "the invitation was refused");
        const body = await made.json();
        const inviteId = body.inviteId;
        assert.deepEqual(body, { ok: true, inviteId, emailed: true, said: IW.invitedWords(first) });
        await page.getByText(IW.invitedWords(first)).waitFor({ timeout: WAIT });
        const [email] = await waitForMessagesTo(INVITEE.email, { count: mailBefore + 1, timeoutMs: WAIT });
        assert.equal((await messagesTo(INVITEE.email)).length, mailBefore + 1, "the member was sent more than one email");
        assert.equal(email.Subject, IW.invitationSubject(course));
        const message = await getMessage(email.ID);
        assert.ok(message.Text.replace(/\s+/g, " ").includes(INVITATION_LINE), "the email does not carry the lead's line");
        assert.ok(hrefUrls(message.HTML).some((href) => /^https?:\/\//.test(href) && new URL(href).pathname === INVITED_PAGE(inviteId)), "the email's button does not open the member's own page");
        const stored = (await seedDb().doc(`courseFacilitating/${inviteId}`).get()).data();
        assert.deepEqual(
          [stored?.kind, stored?.runId, stored?.uid, stored?.byUid, stored?.line, stored?.replyBy, stored?.answer, stored?.delivery],
          ["invitation", RUN.foundations, INVITEE.uid, PEOPLE.lead.uid, INVITATION_LINE, replyBy, null, "sent"],
          "the invitation is not stored as the press made it",
        );

        // Listed as invited, by their name: the rows with no group say "No group yet" too.
        const row = page.getByRole("listitem").filter({ hasText: INVITEE.displayName }).filter({ hasText: IW.invitedOn(dayLabel(today)) });
        await row.getByText(IW.INVITED, { exact: true }).waitFor({ timeout: WAIT });
        await row.getByText(IW.replyByOn(dayLabel(replyBy))).waitFor({ timeout: WAIT });
        await row.getByText(F.NO_GROUP_YET).waitFor({ timeout: WAIT });
        await row.getByRole("button", { name: IW.remindName(first), exact: true }).waitFor({ timeout: WAIT });

        // The member, signed in, opens the page, confirms their week, says why and says yes.
        if (weekBefore.exists) await week.delete();
        const { context, page: member } = await newSitePage(browser);
        try {
          await stubRecaptchaOnLoopback(member, origin);
          await signInAs(member, INVITEE);
          await member.goto(`${origin}${INVITED_PAGE(inviteId)}`, { waitUntil: "domcontentloaded" });
          await member.getByRole("heading", { name: IW.PAGE_HEADING }).waitFor({ timeout: WAIT });
          await member.getByText(`“${INVITATION_LINE}”`).waitFor({ timeout: WAIT });
          await member.getByText(IW.readsYourAnswers(PEOPLE.lead.displayName.split(" ")[0])).waitFor({ timeout: WAIT });

          // Held first on a control that is live only once the page has hydrated, so the campus press is never dropped.
          const typing = member.locator("button:not([disabled])").filter({ hasText: "Add times by typing instead" });
          await typing.waitFor({ timeout: WAIT });
          const mainCampus = member.getByRole("group", { name: "Your main campus" });
          await mainCampus.getByText("Jubilee", { exact: true }).waitFor({ timeout: WAIT });
          await mainCampus.getByText("Jubilee", { exact: true }).click();
          assert.ok(await member.getByRole("radio", { name: "Jubilee" }).isChecked(), "the main campus is not chosen");
          await typing.click();
          const from = member.getByLabel("From", { exact: true });
          await from.waitFor({ timeout: WAIT });
          await from.fill("6pm");
          const to = member.getByLabel("To", { exact: true });
          await to.waitFor({ timeout: WAIT });
          await to.fill("9pm");
          const add = member.locator("button:not([disabled])").filter({ hasText: /^Add time$/ });
          await add.waitFor({ timeout: WAIT });
          await add.click();
          await member.getByRole("list", { name: "Your times" }).waitFor({ timeout: WAIT });
          const right = member.locator("button:not([disabled])").filter({ hasText: exactly(FREE.YES_THIS_IS_RIGHT) });
          await right.waitFor({ timeout: WAIT });
          const confirmed = member.waitForResponse((res) => new URL(res.url()).pathname === USUAL_RIGHT && res.request().method() === "POST", { timeout: WAIT });
          await right.click();
          assert.equal((await confirmed).status(), 200, "the week was not confirmed");
          await member.getByText(/^You confirmed this on /).waitFor({ timeout: WAIT });

          const why = member.getByRole("textbox", { name: IW.WHY_FACILITATE });
          await why.waitFor({ timeout: WAIT });
          await why.click();
          await keyboardIn(member, why);
          await why.fill(INVITEE_WHY);
          const yes = member.locator("button:not([disabled])").filter({ hasText: exactly(IW.SEND) });
          await yes.waitFor({ timeout: WAIT });
          const answered = member.waitForResponse((res) => new URL(res.url()).pathname === ANSWER_INVITATION(inviteId) && res.request().method() === "POST", { timeout: WAIT });
          await yes.click();
          const said = await answered;
          assert.equal(said.status(), 200, "the yes was refused");
          assert.deepEqual(await said.json(), { ok: true, answer: "yes" });
          await member.getByRole("heading", { name: IW.facilitatingHeading(course) }).waitFor({ timeout: WAIT });
          await member.getByText(IW.GROUP_LATER).waitFor({ timeout: WAIT });
        } finally {
          await context.close();
        }

        // Stored: the answer and the person's reason on the invitation, and the standing; nobody emailed for it.
        const answer = (await seedDb().doc(`courseFacilitating/${inviteId}`).get()).data();
        assert.deepEqual([answer?.answer, answer?.answers?.why], ["yes", INVITEE_WHY]);
        const facilitating = (await standing.get()).data();
        assert.deepEqual(
          [facilitating?.kind, facilitating?.role, facilitating?.how, facilitating?.byUid, facilitating?.endedAt ?? null],
          ["standing", "facilitator", "invitation", PEOPLE.lead.uid, null],
          "the yes did not make them a facilitator of the course",
        );
        assert.equal((await messagesTo(INVITEE.email)).length, mailBefore + 1, "the member was emailed for their yes");
        assert.equal((await messagesTo(PEOPLE.lead.email)).length, leadMailBefore + 1, "the lead was emailed for the yes");

        // The lead's list: no invitation, and the member as a facilitator with no group, said yes today.
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.getByRole("heading", { name: F.WITH_NO_GROUP_YET }).waitFor({ timeout: WAIT });
        const facilitator = page.getByRole("listitem").filter({ hasText: INVITEE.displayName });
        await facilitator.getByText(IW.saidYesOn(dayLabel(today))).waitFor({ timeout: WAIT });
        await facilitator.getByText(F.NO_GROUP_YET).waitFor({ timeout: WAIT });
        assert.equal(await page.getByRole("heading", { name: IW.INVITED_TO_FACILITATE }).count(), 0, "the list still shows somebody invited");
        assert.equal(await page.getByRole("button", { name: IW.remindName(first), exact: true }).count(), 0, "the member can still be reminded");
        assert.equal(await facilitator.count(), 1, "the member is listed twice");
      } finally {
        // Put back what the step changed: the invitation, the standing the yes wrote, the test's record and the week.
        for (const doc of await theirInvitations()) await doc.ref.delete();
        await standing.delete();
        await settings.set(settingsBefore.data());
        if (weekBefore.exists) await week.set(weekBefore.data());
        else await week.delete();
      }
    });

    // The lead reads an application to facilitate, tests the No email, says no with a note while its email cannot go, is
    // told so by the page, and sends it again once it can.
    await step(STEPS.lead[15], async () => {
      const first = TO_DECIDE.displayName.split(" ")[0];
      const suppressed = seedDb().doc(`suppressedEmails/${emailDocId(TO_DECIDE.email)}`);
      const settings = seedDb().doc(`intakeSettings/${TERM}__${INTAKE.foundations}`);
      const record = seedDb().doc(`courseFacilitating/${RUN.foundations}__facapply__${TO_DECIDE.uid}`);
      const standing = seedDb().doc(`courseFacilitating/${RUN.foundations}__standing__${TO_DECIDE.uid}`);
      const account = seedDb().doc(`users/${TO_DECIDE.uid}`);
      const week = seedDb().doc(`availability/${TO_DECIDE.uid}`);
      const settingsBefore = await settings.get();
      assert.ok(settingsBefore.exists, "the intake has no settings to put a form on");
      assert.equal((await record.get()).exists, false, "the person the step makes has an application to facilitate already");
      assert.equal((await suppressed.get()).exists, false, "the person the step makes is on the suppression list already");
      const leadMailBefore = (await messagesTo(PEOPLE.lead.email)).length;
      try {
        // What the step needs: the person, their week, the form (locked, as a send locks it) and their sent application.
        const sentAt = new Date(Date.now() - 60 * 60 * 1000);
        await account.set(userDocument(TO_DECIDE));
        await week.set(mondayEvenings());
        await settings.update({
          facilitatorForm: { questions: [FACILITATE_QUESTION], closesOn: addDays(londonDay(new Date()), 14), startedFrom: null, lockedAt: sentAt },
        });
        await record.set({
          kind: "application",
          runId: RUN.foundations,
          termId: TERM,
          intakeId: INTAKE.foundations,
          uid: TO_DECIDE.uid,
          startedAt: new Date(sentAt.getTime() - 60 * 1000),
          answers: { [FACILITATE_QUESTION.id]: DECIDE_ANSWER },
          questions: [FACILITATE_QUESTION],
          sentAt,
          decision: null,
          byUid: "",
          decidedAt: null,
          toldAt: null,
          message: "",
        });

        // The Facilitators view lists it, to decide, with the way to read it.
        await page.goto(`${origin}${FACILITATORS}`, { waitUntil: "domcontentloaded" });
        const list = page.getByRole("region", { name: DW.APPLICATIONS_TO_FACILITATE });
        await list.waitFor({ timeout: WAIT });
        const row = list.getByRole("listitem").filter({ hasText: TO_DECIDE.displayName });
        await row.getByText(DW.TO_DECIDE, { exact: true }).waitFor({ timeout: WAIT });
        const read = row.getByRole("link", { name: DW.READ_THEIR_APPLICATION });
        await read.waitFor({ timeout: WAIT });
        await read.click();
        await page.waitForURL((url) => url.pathname === FACILITATOR_APPLICATION(TO_DECIDE), { timeout: WAIT });

        // The page: their answer, their week in words, and no address.
        await page.getByRole("heading", { name: TO_DECIDE.displayName }).waitFor({ timeout: WAIT });
        await page.getByText(DECIDE_ANSWER).waitFor({ timeout: WAIT });
        await page.getByText("Mon, 6pm to 9pm").waitFor({ timeout: WAIT });
        const text = await page.locator("main").innerText();
        assert.ok(text.includes(DW.ABOUT_THEM) && text.includes(DW.WHEN_THEYRE_FREE), "the page does not say about them");
        assert.ok(!text.includes(TO_DECIDE.email), "the page shows the person's address");
        const facts = await requestAs(page, "GET", READ_FACILITATOR_APPLICATION(TO_DECIDE));
        assert.equal(facts.status, 200, `the page's facts answered ${facts.status}`);
        assert.deepEqual(facts.json?.application?.decide?.tested, { yes: false, no: false }, "an email was tested already");

        // No: chosen once the page is live; the press stays shut until its email's test is sent.
        const no = page.locator("input[type=radio]:not([disabled])").and(page.getByRole("radio", { name: new RegExp(`^${DW.NO}\\b`) }));
        await no.waitFor({ timeout: WAIT });
        await no.check();
        const press = page.getByRole("button", { name: DW.sayNo(first), exact: true });
        await press.waitFor({ timeout: WAIT });
        assert.equal(await press.isDisabled(), true, "the press is open before the email's test");
        const sendTest = page.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${DW.SEND_A_TEST}$`) });
        await sendTest.waitFor({ timeout: WAIT });
        const tested = page.waitForResponse((res) => new URL(res.url()).pathname === DECISION_TEST && res.request().method() === "POST", { timeout: WAIT });
        await sendTest.click();
        assert.equal((await tested).status(), 200, "the test did not go");
        await page.getByText(DW.testWent("no", PEOPLE.lead.email)).waitFor({ timeout: WAIT });
        const leadMail = await waitForMessagesTo(PEOPLE.lead.email, { count: leadMailBefore + 1, timeoutMs: WAIT });
        assert.ok(
          leadMail.some((m) => m.Subject.startsWith("[Test]") && m.Subject.includes("Your application to facilitate Foundations Fellowship")),
          "the test did not reach the lead, marked as one",
        );

        // The note to the person, then the press.
        const note = page.getByLabel(DW.noteLabel(first));
        await note.waitFor({ timeout: WAIT });
        await note.fill(DECIDE_NOTE);
        assert.equal(await note.inputValue(), DECIDE_NOTE);
        const live = page.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${DW.sayNo(first)}$`) });
        await live.waitFor({ timeout: WAIT });
        await page.getByText(DW.EMAILS_ONE).waitFor({ timeout: WAIT });
        const decided = page.waitForResponse(
          (res) => new URL(res.url()).pathname === DECIDE_FACILITATOR_APPLICATION(TO_DECIDE) && res.request().method() === "POST",
          { timeout: WAIT },
        );
        // Their address on the suppression list, as a bounce puts it there: the one mail door drops the email.
        await suppressed.set({ email: TO_DECIDE.email, reason: "bounce", source: "manual", addedAt: new Date() });
        await live.click();
        const answer = await decided;
        assert.equal(answer.status(), 200, "the decision was not made");
        assert.equal((await answer.json()).said, DW.decidedNotEmailed(first));
        await page.getByText(/^Decided: No, by /).waitFor({ timeout: WAIT });

        // Read from the screen after the page's own refresh, then after a reload: the email did not go, with the press.
        const line = page.getByText(DW.emailDidntGo(first), { exact: true });
        await line.waitFor({ timeout: WAIT });
        await page.reload({ waitUntil: "domcontentloaded" });
        await line.waitFor({ timeout: WAIT });
        const kept = (await record.get()).data();
        assert.deepEqual([kept?.decision, kept?.toldAt ?? null, kept?.sending ?? null], ["no", null, null], "the record does not say the email did not go");
        assert.equal((await messagesTo(TO_DECIDE.email)).length, 0, "the person was emailed while their address was suppressed");
        await page.goto(`${origin}${FACILITATORS}`, { waitUntil: "domcontentloaded" });
        const decidedRow = page.getByRole("region", { name: DW.APPLICATIONS_TO_FACILITATE }).getByRole("listitem").filter({ hasText: TO_DECIDE.displayName });
        await decidedRow.getByText(DW.EMAIL_DIDNT_GO, { exact: true }).waitFor({ timeout: WAIT });
        await page.goto(`${origin}${FACILITATOR_APPLICATION(TO_DECIDE)}`, { waitUntil: "domcontentloaded" });
        await line.waitFor({ timeout: WAIT });

        // Off the list again, the lead sends it again, once: the line goes.
        await suppressed.delete();
        const again = page.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${DW.SEND_THE_EMAIL_AGAIN}$`) });
        await again.waitFor({ timeout: WAIT });
        const resent = page.waitForResponse((res) => new URL(res.url()).pathname === SEND_AGAIN(TO_DECIDE) && res.request().method() === "POST", { timeout: WAIT });
        await again.click();
        const resentAnswer = await resent;
        assert.equal(resentAnswer.status(), 200, "the email was not sent again");
        assert.equal((await resentAnswer.json()).emailed, true, "the email did not go the second time");
        await line.waitFor({ state: "detached", timeout: WAIT });

        // One email to the person, with the owner's words and the note; the record says so; nothing else is made.
        const toThem = await waitForMessagesTo(TO_DECIDE.email, { count: 1, timeoutMs: WAIT });
        assert.equal(toThem.length, 1, "the person was emailed more than once");
        assert.equal(toThem[0].Subject, "Your application to facilitate Foundations Fellowship");
        const said = (await getMessage(toThem[0].ID)).Text.replace(/\s+/g, " ");
        assert.ok(said.includes("We won't be asking you to run a group this term."), "the email is not the owner's words");
        assert.ok(said.includes(DECIDE_NOTE), "the email does not carry the note");
        const stored = (await record.get()).data();
        assert.deepEqual([stored?.decision, stored?.byUid, stored?.message], ["no", PEOPLE.lead.uid, DECIDE_NOTE]);
        assert.ok(stored?.toldAt, "the record does not say they were told");
        assert.equal(stored?.sending ?? null, null, "the claim on the email was left standing");
        assert.equal((await standing.get()).exists, false, "No made them a facilitator");
      } finally {
        // Put back what the step changed: the application, the intake's settings, the person, their week and the list.
        await suppressed.delete();
        await record.delete();
        await standing.delete();
        await settings.set(settingsBefore.data());
        await week.delete();
        await account.delete();
      }
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
