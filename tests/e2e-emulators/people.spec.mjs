/**
 * AN INTAKE'S PEOPLE LIST AND A PERSON'S PANEL, in a real browser against the
 * emulators. The intake's lead opens People, shows its participants, finds
 * one by name and presses it: the panel opens beside the list with the
 * keyboard on its heading, and the list keeps its filter and its search. A
 * note half typed in that panel is gone once another name is pressed: the
 * next panel's box is empty and its Save saves nothing, and nothing typed is
 * stored for anybody. Closing the panel gives the keyboard back to the name.
 * Then an admin makes a reviewer a lead from the reviewer's panel and takes
 * them off again, the pills of the row and the panel following each change
 * and nobody emailed, and asks to take off the one lead left, which says the
 * intake would then have none, and keeps them. Last, on a phone, a name far
 * down the list opens that person's page at its top, with their panel in
 * view.
 *
 * The seeded lead leads the Policy Fellowship's intake, whose reviewers the
 * seed names. This spec gives eight seeded members a seat on that intake's
 * run before it opens the tab, so the list has people with a page and a
 * panel with notes, and it puts the term and the reviewer's account back as
 * it found them after the roles it changes. It runs after the week editor's
 * spec, the only other that reads that run.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PHONE_VIEWPORT } from "../../scripts/e2e/lib/browser.mjs";
import { COURSE, INTAKE, RUN, TERM } from "../../scripts/e2e/emulators/people.mjs";
import { seedDb } from "../../scripts/e2e/emulators/seed.mjs";
import { STEPS } from "../../scripts/e2e/emulators/steps.mjs";
import { mailbox, newSitePage, openSiteBrowser, PEOPLE, recorderFor, signInAs, target } from "../../scripts/e2e/emulators/support.mjs";
import { notesWords, panelWords, peopleListWords, roleActionWords, roleWords } from "../../scripts/e2e/emulators/words.mjs";

const { origin } = target();
const L = await peopleListWords();
const P = await panelWords();
const A = await roleActionWords();
const R = await roleWords();
const { NOTES_WORDS: N } = await notesWords();
const WAIT = 30_000;
const PEOPLE_TAB = `/admin/admissions/forms/${TERM}/programmes/${INTAKE.policy}/people`;
const personPage = (uid) => `${PEOPLE_TAB}/${uid}`;
/** The one route a role change from People sends for a lead. */
const INTAKE_API = `/api/admissions/forms/${TERM}/programmes/${INTAKE.policy}/intake`;

/** Eight seeded members given a seat on the intake's run by this spec: each has a page, and a panel with notes. */
const SEATED = [PEOPLE.carl, PEOPLE.dara, PEOPLE.elio, PEOPLE.finn, PEOPLE.gus, PEOPLE.hal, PEOPLE.ivy, PEOPLE.lateApplicant];
/** The name searched for, the panel the note is typed in, and the name pressed after it. */
const FIRST = PEOPLE.carl;
const NEXT = PEOPLE.dara;
const SEARCHED = FIRST.displayName.split(" ")[1];
/** A note typed and never saved: found in no box and in no stored note once another name is pressed. */
const HALF_TYPED = "A made-up note typed in one panel and never saved";
/** The reviewer the admin makes a lead and takes off again. */
const REVIEWER = PEOPLE.reviewerOne;
const first = (who) => who.displayName.split(" ")[0];

/** Gives each of `SEATED` a seat on the intake's run, as a learner who has not left: a place on the intake. */
async function seatThem() {
  const db = seedDb();
  const at = new Date();
  for (const who of SEATED) {
    await db.doc(`courseEnrolments/${RUN.policy}__${who.uid}`).set({
      runId: RUN.policy,
      courseId: COURSE.policy,
      uid: who.uid,
      role: "learner",
      status: "active",
      groupId: null,
      joinedWeekNumber: 1,
      createdAt: at,
      updatedAt: at,
    });
  }
}

const nameLink = (page, who) => page.locator(`a[data-person="${who.uid}"]`);
const panelOf = (page, who) => page.locator(`section[aria-labelledby="${P.panelHeadingId(who.uid)}"]`);
const filterButton = (page, words) => page.locator("button[aria-pressed]:not([disabled])").filter({ hasText: new RegExp(`^${words}\\s*\\d+$`) });
const searchBox = (page) => page.getByRole("searchbox", { name: L.LIST_WORDS.find });

/** Opens People and holds until the list is live: its filters are pressable only once the page has come alive. */
async function openPeople(page) {
  await page.goto(`${origin}${PEOPLE_TAB}`, { waitUntil: "domcontentloaded" });
  await filterButton(page, L.FILTER_WORDS.everybody).waitFor({ timeout: WAIT });
}

/** The people the list draws, in its order, by the name each draws. */
const drawnUids = (page) => page.locator("a[data-person]").evaluateAll((links) => links.map((link) => link.getAttribute("data-person")));

/** Holds until the list draws exactly these people, in any order. */
async function holdDrawn(page, uids) {
  await page.waitForFunction(
    (want) => {
      const drawn = [...document.querySelectorAll("a[data-person]")].map((link) => link.getAttribute("data-person")).sort();
      return JSON.stringify(drawn) === JSON.stringify([...want].sort());
    },
    uids,
    { timeout: WAIT },
  );
}

/** Presses into a field and holds until it has the keyboard. */
async function intoField(page, field) {
  await field.waitFor({ timeout: WAIT });
  await field.click();
  const handle = await field.elementHandle();
  await page.waitForFunction((element) => document.activeElement === element, handle, { timeout: WAIT });
}

/** Holds until the address names this person's panel and the keyboard is on its heading. */
async function holdPanelOpen(page, who) {
  await page.waitForURL((url) => url.pathname === PEOPLE_TAB && url.searchParams.get("person") === who.uid, { timeout: WAIT });
  await page.waitForFunction((id) => document.activeElement?.id === id, P.panelHeadingId(who.uid), { timeout: WAIT });
}

/** The role pills of a person's row and of their panel, as each draws them. */
async function pillsOf(page, who) {
  return page.evaluate(
    ({ uid, id }) => {
      const chips = (holder) => (holder ? [...holder.children].map((chip) => chip.textContent.trim()) : null);
      const cell = document.querySelector(`a[data-person="${CSS.escape(uid)}"]`)?.closest("td")?.nextElementSibling;
      const heading = document.getElementById(id);
      return { row: chips(cell?.firstElementChild?.firstElementChild), panel: chips(heading?.nextElementSibling) };
    },
    { uid: who.uid, id: P.panelHeadingId(who.uid) },
  );
}

/** Holds until the row and the panel both draw these pills. */
async function holdPills(page, who, want) {
  await page.waitForFunction(
    ({ uid, id, want }) => {
      const chips = (holder) => (holder ? [...holder.children].map((chip) => chip.textContent.trim()) : null);
      const cell = document.querySelector(`a[data-person="${CSS.escape(uid)}"]`)?.closest("td")?.nextElementSibling;
      const heading = document.getElementById(id);
      const drawn = [chips(cell?.firstElementChild?.firstElementChild), chips(heading?.nextElementSibling)];
      return JSON.stringify(drawn) === JSON.stringify([want, want]);
    },
    { uid: who.uid, id: P.panelHeadingId(who.uid), want },
    { timeout: WAIT },
  );
}

/** Presses a dialog's button and returns the answer of the one request it sends to the intake's route. */
async function pressAndAnswer(page, button) {
  await button.waitFor({ timeout: WAIT });
  const answered = page.waitForResponse((res) => new URL(res.url()).pathname === INTAKE_API && res.request().method() === "PUT", { timeout: WAIT });
  await button.click();
  return answered;
}

/** Who leads and reviews the intake, as stored, and whether the reviewer's account says they review. */
async function rolesStored() {
  const db = seedDb();
  const [term, account] = await Promise.all([db.doc(`admissionRounds/${TERM}`).get(), db.doc(`users/${REVIEWER.uid}`).get()]);
  const entry = term.data().programmes[INTAKE.policy];
  return {
    leadUid: entry.leadUid ?? null,
    coLeadUids: [...(entry.coLeadUids ?? [])].sort(),
    reviewerUids: [...(entry.reviewerUids ?? [])].sort(),
    termReviewers: [...new Set(term.data().reviewerUids ?? [])].sort(),
    flag: account.data().admissionsReviewer === true,
  };
}

test("people: an intake's list, a person's panel, the roles from it, and a name on a phone", async (t) => {
  const { browser, page } = await openSiteBrowser();
  const recorder = recorderFor("people", t, page);
  const step = (name, fn) => recorder.step(name, fn);
  try {
    await seatThem();
    await signInAs(page, PEOPLE.lead);

    await step(STEPS.people[0], async () => {
      await openPeople(page);
      assert.equal(await nameLink(page, REVIEWER).count(), 1, `${REVIEWER.displayName} is not on the list`);
      await filterButton(page, L.FILTER_WORDS.participants).click();
      await page.locator('button[aria-pressed="true"]').filter({ hasText: new RegExp(`^${L.FILTER_WORDS.participants}\\s*\\d+$`) }).waitFor({ timeout: WAIT });
      const participants = await drawnUids(page);
      for (const who of SEATED) assert.ok(participants.includes(who.uid), `${who.displayName} is not shown among the participants`);
      assert.ok(!participants.includes(REVIEWER.uid), "a reviewer with no place is shown among the participants");
      await intoField(page, searchBox(page));
      await page.keyboard.type(SEARCHED);
      await holdDrawn(page, [FIRST.uid]);
    });

    await step(STEPS.people[1], async () => {
      await nameLink(page, FIRST).click();
      await holdPanelOpen(page, FIRST);
      assert.equal(await panelOf(page, FIRST).getByRole("heading", { level: 2, name: FIRST.displayName, exact: true }).count(), 1);
      // The list is as it was before the press: the same filter, the same search and the same row.
      assert.equal(await searchBox(page).inputValue(), SEARCHED, "the search was lost");
      assert.equal(await page.locator('button[aria-pressed="true"]').filter({ hasText: new RegExp(`^${L.FILTER_WORDS.participants}\\s*\\d+$`) }).count(), 1, "the filter was lost");
      assert.deepEqual(await drawnUids(page), [FIRST.uid], "the list's rows changed");
    });

    await step(STEPS.people[2], async () => {
      // The search is emptied so the next name can be pressed; the list holds every participant again.
      await intoField(page, searchBox(page));
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.press("Backspace");
      await nameLink(page, NEXT).waitFor({ timeout: WAIT });
      const panel = panelOf(page, FIRST);
      await panel.getByRole("button", { name: N.add, exact: true }).click();
      const box = page.locator(`textarea#new-note-${FIRST.uid}`);
      await intoField(page, box);
      await page.keyboard.type(HALF_TYPED);
      assert.equal(await box.inputValue(), HALF_TYPED);

      await nameLink(page, NEXT).click();
      await holdPanelOpen(page, NEXT);
      const next = panelOf(page, NEXT);
      // Nothing of the last person's panel is left: not the panel, not the box, not the words typed in it.
      assert.equal(await panelOf(page, FIRST).count(), 0, "the last person's panel is still drawn");
      assert.equal(await page.locator(`textarea#new-note-${FIRST.uid}`).count(), 0, "the last person's box is still drawn");
      assert.equal(await page.locator(`textarea#new-note-${NEXT.uid}`).count(), 0, "the next person's panel opened with a note being written");
      const typedAnywhere = await page.locator("textarea").evaluateAll((boxes, words) => boxes.some((each) => each.value.includes(words)), HALF_TYPED);
      assert.equal(typedAnywhere, false, "the words typed for one person are in a box on another's panel");
      await next.getByRole("button", { name: N.add, exact: true }).click();
      const nextBox = page.locator(`textarea#new-note-${NEXT.uid}`);
      await nextBox.waitFor({ timeout: WAIT });
      assert.equal(await nextBox.inputValue(), "", "the next person's box is not empty");
      assert.equal(await next.getByRole("button", { name: N.save, exact: true }).isDisabled(), true, "an empty box can be saved");
      const notes = await seedDb().collection("memberNotes").get();
      assert.ok(!notes.docs.some((doc) => String(doc.data().text ?? "").includes(HALF_TYPED)), "the half-typed note was stored");
    });

    await step(STEPS.people[3], async () => {
      await page.getByRole("link", { name: `${P.PANEL_WORDS.close}: ${NEXT.displayName}`, exact: true }).click();
      await page.waitForURL((url) => url.pathname === PEOPLE_TAB && !url.searchParams.has("person"), { timeout: WAIT });
      await page.waitForFunction((uid) => document.activeElement?.getAttribute("data-person") === uid, NEXT.uid, { timeout: WAIT });
      assert.equal(await panelOf(page, NEXT).count(), 0, "the panel is still drawn");
      assert.equal(await page.locator('button[aria-pressed="true"]').filter({ hasText: new RegExp(`^${L.FILTER_WORDS.participants}\\s*\\d+$`) }).count(), 1, "the filter was lost");
      for (const who of SEATED) assert.equal(await nameLink(page, who).count(), 1, `${who.displayName} is no longer drawn`);
    });

    // The admin's steps change the intake's leads, through the site's own route, and put both documents back after.
    const db = seedDb();
    const termRef = db.doc(`admissionRounds/${TERM}`);
    const accountRef = db.doc(`users/${REVIEWER.uid}`);
    const [termFound, accountFound] = (await Promise.all([termRef.get(), accountRef.get()])).map((snap) => snap.data());
    const { context, page: admin } = await newSitePage(browser);
    try {
      await signInAs(admin, PEOPLE.admin);

      await step(STEPS.people[4], async () => {
        const before = await rolesStored();
        assert.equal(before.leadUid, PEOPLE.lead.uid);
        assert.ok(before.reviewerUids.includes(REVIEWER.uid), "the seed's reviewer no longer reviews the intake");
        assert.ok(!before.coLeadUids.includes(REVIEWER.uid));
        const mail = (await mailbox()).length;
        await openPeople(admin);
        await nameLink(admin, REVIEWER).click();
        await holdPanelOpen(admin, REVIEWER);
        const now = (await pillsOf(admin, REVIEWER)).panel;
        assert.ok(now && now.length > 0 && !now.includes(L.PILL_WORDS.lead), `the reviewer's pills before: ${JSON.stringify(now)}`);
        const panel = panelOf(admin, REVIEWER);

        await panel.getByRole("button", { name: R.makeALead(first(REVIEWER)), exact: true }).click();
        const asked = admin.getByRole("dialog", { name: R.makeLeadTitle(REVIEWER.displayName) });
        await asked.waitFor({ timeout: WAIT });
        assert.ok((await asked.innerText()).includes(R.nowAndAfter(first(REVIEWER), now)), "the question does not say what they are now and will be");
        const made = await pressAndAnswer(admin, asked.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${R.makeALead(first(REVIEWER))}$`) }));
        assert.equal(made.status(), 200);
        await panel.getByRole("status").filter({ hasText: R.madeALead(first(REVIEWER)) }).waitFor({ timeout: WAIT });
        await holdPills(admin, REVIEWER, [L.PILL_WORDS.lead, ...now]);
        const made2 = await rolesStored();
        assert.deepEqual([made2.leadUid, made2.coLeadUids.includes(REVIEWER.uid)], [PEOPLE.lead.uid, true], "they are not a lead beside the lead");

        await panel.getByRole("button", { name: A.takeOffAsLead(first(REVIEWER)), exact: true }).click();
        const takeOff = admin.getByRole("dialog", { name: A.takeOffLeadTitle(REVIEWER.displayName) });
        await takeOff.waitFor({ timeout: WAIT });
        const said = await takeOff.innerText();
        assert.ok(said.includes(R.NOBODY_EMAILED), said);
        assert.ok(!said.includes(A.onlyLead(first(REVIEWER))), "with the lead still there, it says the intake would have no lead");
        const taken = await pressAndAnswer(admin, takeOff.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${A.takeOff(first(REVIEWER))}$`) }));
        assert.equal(taken.status(), 200);
        await panel.getByRole("status").filter({ hasText: A.noLongerALead(first(REVIEWER)) }).waitFor({ timeout: WAIT });
        await holdPills(admin, REVIEWER, now);
        // The two presses together leave the roles as they were, and nobody was emailed.
        assert.deepEqual(await rolesStored(), before, "the roles are not as they were before the two presses");
        assert.equal((await mailbox()).length, mail, "a role change from People emailed somebody");
      });

      await step(STEPS.people[5], async () => {
        const before = await rolesStored();
        assert.deepEqual([before.leadUid, before.coLeadUids], [PEOPLE.lead.uid, []], "the lead is not the only lead");
        await nameLink(admin, PEOPLE.lead).click();
        await holdPanelOpen(admin, PEOPLE.lead);
        await panelOf(admin, PEOPLE.lead).getByRole("button", { name: A.takeOffAsLead(first(PEOPLE.lead)), exact: true }).click();
        const asked = admin.getByRole("dialog", { name: A.takeOffLeadTitle(PEOPLE.lead.displayName) });
        await asked.waitFor({ timeout: WAIT });
        assert.ok((await asked.innerText()).includes(A.onlyLead(first(PEOPLE.lead))), "taking off the one lead left does not say the intake would have none");
        await asked.locator("button:not([disabled])").filter({ hasText: new RegExp(`^${A.KEEP_AS_LEAD}$`) }).click();
        assert.deepEqual(await rolesStored(), before, "keeping the lead changed the roles");
      });
    } finally {
      await context.close();
      await termRef.set(termFound);
      await accountRef.set(accountFound);
    }

    await step(STEPS.people[6], async () => {
      await page.setViewportSize(PHONE_VIEWPORT);
      await openPeople(page);
      const drawn = await drawnUids(page);
      const target = [...SEATED].reverse().find((who) => drawn.includes(who.uid));
      assert.ok(target, `none of the seated people is drawn: ${JSON.stringify(drawn)}`);
      assert.equal(await nameLink(page, target).getAttribute("href"), personPage(target.uid), "the name does not link to the person's page");
      // Far down: the name in the middle of the screen and the top of the list out of sight above it.
      await nameLink(page, target).evaluate((link) => link.scrollIntoView({ block: "center" }));
      await page.waitForFunction(
        ({ uid, top }) => {
          const name = document.querySelector(`a[data-person="${CSS.escape(uid)}"]`)?.getBoundingClientRect();
          const firstRow = document.querySelector(`a[data-person="${CSS.escape(top)}"]`)?.getBoundingClientRect();
          return Boolean(name && firstRow && name.top >= 0 && name.bottom <= window.innerHeight && firstRow.bottom < 0 && window.scrollY > 0);
        },
        { uid: target.uid, top: drawn[0] },
        { timeout: WAIT },
      );
      await nameLink(page, target).click();
      await page.waitForURL((url) => url.pathname === personPage(target.uid), { timeout: WAIT });
      // The page opens at its top, with the person's panel (its heading first) in view.
      await page.waitForFunction(
        (id) => {
          const heading = document.getElementById(id)?.getBoundingClientRect();
          return Boolean(heading && heading.height > 0 && heading.top >= 0 && heading.bottom <= window.innerHeight && window.scrollY === 0);
        },
        P.panelHeadingId(target.uid),
        { timeout: WAIT },
      );
      assert.equal(await page.getByRole("heading", { level: 1, name: target.displayName, exact: true }).count(), 1);
    });
  } finally {
    recorder.writeMarker();
    await browser.close();
  }
});
