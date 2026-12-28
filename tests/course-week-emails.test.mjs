/**
 * THE WEEK'S EMAILS: "Week N is open" 6 days before each of a group's
 * sessions, to everybody holding a place in it, and the reminders 3 days and
 * 1 day before, to everybody due at the session (its day, time and place,
 * and what is left of their week if anything is; somebody who will not be at
 * it is sent only what is left). All three at 9am in London, all three
 * notices, every word fixed in one file.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## Why this file exists
 *
 * It replaces the suite of the weekly nudge, which these emails replaced: an
 * admin-edited template, its renderer, and a run-wide catch-up send keyed on a
 * marker of its own. Each property that suite held is held here of what took
 * its place:
 *
 *  1. WHEN. 9am in London on the civil date 6, 3 or 1 days before the
 *     session, either side of the clocks going back; never for a session that
 *     cannot be dated; the group's first session included.
 *  2. THE WORDS, run (and 2c, the reminder of a session: every place a week
 *     can be, a missing fact dropping only itself, an incubator, the
 *     certificate sentence as handed in, never a link): the email as drawn for a week with three readings, a
 *     reflection and a written answer; each of its facts missing in turn; a
 *     cancelled evening and a session covering two weeks; a reminder at 3 days,
 *     at 1 day and about two weeks. Then EVERY combination of the facts that
 *     can be missing, rendered, with no brace, no "undefined", no gap, no
 *     dangling "in", no dead link, a one-line subject, no mark, grade or score,
 *     and no dash.
 *  3. WHAT IS TYPED STAYS TEXT. A week's title, a room and a reason are
 *     typed by people; rendered, they are text, never markup, and a line break
 *     never reaches a subject.
 *  4. WHAT A WEEK ASKS FOR, and WHAT IS LEFT, in the scope the check before
 *     Submit reads.
 *  5. WHOLE OR NOT AT ALL on the schedule: which facts hold the email.
 *  6. THE PIECES THAT OUTLIVED THE NUDGE: the group's claim, where a session
 *     is (never its video link) and the week's page.
 *  7. THE SEND, read from the source: one claim, taken before the first
 *     message and never for an audience nobody can be sent; a resend recorded
 *     on it; the notice audience and the notice door, with no unsubscribe;
 *     two senders of the template and nobody else.
 *  8. THE NUDGE IS GONE, and so is its template, its editor's tokens and its
 *     page, so nothing is left that could send it.
 *
 * The send itself, against a store, is `tests/course-register-ends.test.mjs`
 * ("Week N is open") and `tests/course-week-reminders.test.mjs` (the
 * reminders).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { createLoader } from "./lib/tsLoader.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const codeOf = (path) => stripSource(readFileSync(join(REPO_ROOT, path), "utf8"), { keepStrings: true });

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const model = await loadTs("lib/courses/weekEmails/model.ts");
const words = await loadTs("lib/courses/weekEmails/words.ts");
const chase = await loadTs("lib/courses/registerChase.ts");
const parts = await loadTs("lib/email/courseNudgeEmail.ts");
const thisWeekRows = await loadTs("lib/courses/weekBlocks/thisWeekRows.ts");
const WeekEmail = (await loadTs("emails/WeekEmail.tsx")).default;
const NoticeMarker = (await loadTs("emails/NoticeMarker.tsx")).default;
const courseEmails = await loadTs("lib/firestore/courseEmails.ts");

/** An email as its reader sees it. */
async function textOf(element) {
  return (await render(element, { plainText: true })).replace(/\s+/g, " ").trim();
}

/** One session as `resolveSessions` gives it, at `time` London on `dateKey`. */
function session(n, dateKey, { time = "18:00", cancelled = false } = {}) {
  return {
    weekNumber: n,
    weekId: `w0${n}`,
    occurrence: 1,
    sessionKey: `w0${n}`,
    slotStartKey: dateKey,
    dateKey,
    session: { weekday: 3, startTimeLocal: time, durationMinutes: 90, location: "Portland A21", meetingUrl: null, notes: "" },
    cancelled,
  };
}

// ===========================================================================
// 1. When
// ===========================================================================

describe("1. when the week's emails go", () => {
  test("9am in London on the civil date 6, 3 and 1 days before, either side of the clocks going back", () => {
    // Wed 18 Nov 2026 is GMT: Thu 12 Nov, Sun 15 Nov and Tue 17 Nov at 9am.
    assert.equal(model.weekEmailSendAt("2026-11-18", 6).toISOString(), "2026-11-12T09:00:00.000Z");
    assert.equal(model.weekEmailSendAt("2026-11-18", 3).toISOString(), "2026-11-15T09:00:00.000Z");
    assert.equal(model.weekEmailSendAt("2026-11-18", 1).toISOString(), "2026-11-17T09:00:00.000Z");
    // Wed 28 Oct is GMT, and six days before it, Thu 22 Oct, is still BST: 8am UTC.
    assert.equal(model.weekEmailSendAt("2026-10-28", 6).toISOString(), "2026-10-22T08:00:00.000Z");
    // The clocks go back on Sun 25 Oct: 9am that day is GMT.
    assert.equal(model.weekEmailSendAt("2026-10-28", 3).toISOString(), "2026-10-25T09:00:00.000Z");
    assert.equal(model.weekEmailSendAt("2026-10-26", 1).toISOString(), "2026-10-25T09:00:00.000Z");
  });

  test("the three are set in one place: 6 days, then 3 and 1, at 9am", () => {
    assert.equal(model.WEEK_OPEN_DAYS_BEFORE, 6);
    assert.deepEqual([...model.WEEK_REMINDER_DAYS], [3, 1]);
    assert.equal(model.WEEK_EMAIL_CLOCK, "09:00");
  });

  test("never for a session that cannot be dated", () => {
    assert.equal(model.weekEmailSendAt("", 6), null);
    assert.equal(model.weekEmailSendAt("2026-13-40", 6), null);
    assert.equal(model.weekEmailSendAt("2026-11-18", -1), null);
    assert.equal(chase.nextWeekEmailSendAt({ dateKey: "2026-11-18", session: { startTimeLocal: "" } }), null);
    const undated = [{ ...session(1, ""), dateKey: "" }];
    assert.deepEqual(chase.nextWeekEmailTiming(undated, 0, new Date("2026-11-12T09:00:00Z")), { state: "undated" });
  });

  test("Week N is open is due from 9am six days before until the session starts, the group's first session included", () => {
    const sessions = [session(1, "2026-11-18", { time: "15:00" }), session(2, "2026-11-25", { time: "15:00" })];
    const sendAt = new Date("2026-11-12T09:00:00Z");
    const startsAt = new Date("2026-11-18T15:00:00Z");
    assert.equal(chase.nextWeekEmailTiming(sessions, 0, new Date(sendAt.getTime() - 1)).state, "waiting");
    assert.deepEqual(chase.nextWeekEmailTiming(sessions, 0, sendAt), { state: "due", sendAt, startsAt });
    assert.equal(chase.nextWeekEmailTiming(sessions, 0, new Date(startsAt.getTime() - 1)).state, "due");
    assert.equal(chase.nextWeekEmailTiming(sessions, 0, startsAt).state, "past");
    // No state says "first session" any more: week 1 is timed like every other.
    assert.equal(chase.nextWeekEmailTiming(sessions, 1, new Date("2026-11-19T09:00:00Z")).state, "due");
  });
});

// ===========================================================================
// 2. The words
// ===========================================================================

/** "Week 3 is open", for Priya, as the email is drawn. */
const OPEN = {
  courseTitle: "AGI Strategy",
  weekNumber: 3,
  weekTitle: "Power and incentives",
  sessionAt: new Date("2026-11-18T15:00:00Z"),
  where: "Portland A21",
  first: false,
  cancelled: false,
  change: "",
  asks: [
    { kind: "readings", count: 3 },
    { kind: "reflections", count: 1 },
    { kind: "answers", count: 1 },
  ],
  weekUrl: "https://naisi.uk/learn/agi-strategy-autumn-2026/weeks/3",
  feedbackUrl: "",
  staysOpen: true,
};

describe("2. Week N is open, word for word", () => {
  test("the email as drawn: subject, greeting, the week and the session, what it asks for, the button, and that the work stays open after the session", async () => {
    const email = words.weekOpenEmailWords(OPEN, "Priya");
    assert.equal(email.subject, "Week 3 is open: Power and incentives");
    assert.equal(email.greeting, "Hi Priya,");
    assert.deepEqual(email.paragraphs, [
      "Week 3 of AGI Strategy is open: Power and incentives. Your next session is Wed 18 Nov at 3pm in Portland A21.",
    ]);
    assert.deepEqual(email.lists, [{ lead: "", items: ["3 readings", "A short reflection", "A written answer"] }]);
    assert.equal(email.button, "Open week 3");
    assert.equal(email.link, OPEN.weekUrl);
    assert.deepEqual(email.after, ["Your work saves as you go, and you can keep adding to it after your session: anything you add or change after it shows as late to the people who read your work, with how late."]);
    assert.equal(email.feedback, null, "no weekly form is set");
    assert.equal(email.preheader, email.paragraphs[0]);

    const text = await textOf(WeekEmail({ words: email, notice: NoticeMarker({ surface: "course-week" }) }));
    assert.match(text, /Sent as an important notice You are getting this because you are in this course group, so it reaches you whatever your notification settings say, and it is never marketing\./);
    assert.match(text, /Hi Priya, .*Week 3 of AGI Strategy is open: Power and incentives\. Your next session is Wed 18 Nov at 3pm in Portland A21\. .*3 readings .*A short reflection .*A written answer .*Open week 3 .*Your work saves as you go, and you can keep adding to it after your session: anything you add or change after it shows as late to the people who read your work, with how late\./);
    // Nothing in it says the work locks or is submitted any more.
    assert.doesNotMatch(text, /\block|\bsubmit/i);
    assert.doesNotMatch(text, /unsubscribe/i, "a notice offers no unsubscribe");
  });

  test("the first session, an online one, one with no room, and a weekly form from the second session on", () => {
    const first = words.weekOpenEmailWords({ ...OPEN, weekNumber: 1, first: true, feedbackUrl: "https://forms.example/weekly" }, "Priya");
    assert.match(first.paragraphs[0], /Your first session is Wed 18 Nov at 3pm in Portland A21\.$/);
    assert.equal(first.feedback, null, "nobody is asked about a session before the first");
    const later = words.weekOpenEmailWords({ ...OPEN, feedbackUrl: "https://forms.example/weekly" }, "Priya");
    assert.deepEqual(later.feedback, { words: "Tell us how the last session went", url: "https://forms.example/weekly" });
    assert.match(words.weekOpenEmailWords({ ...OPEN, where: "Online" }, "").paragraphs[0], /Your next session is Wed 18 Nov at 3pm, online\.$/);
    assert.match(words.weekOpenEmailWords({ ...OPEN, where: "" }, "").paragraphs[0], /Your next session is Wed 18 Nov at 3pm\.$/);
  });

  test("a title that ends a sentence of its own ends it once", () => {
    const asked = words.weekOpenEmailWords({ ...OPEN, weekTitle: "How sure are you, again?" }, "");
    assert.equal(asked.subject, "Week 3 is open: How sure are you, again?");
    assert.match(asked.paragraphs[0], /^Week 3 of AGI Strategy is open: How sure are you, again\? Your next session/);
    const said = words.weekOpenEmailWords({ ...OPEN, weekTitle: "Look again.", sessionAt: null }, "");
    assert.deepEqual(said.paragraphs, ["Week 3 of AGI Strategy is open: Look again."]);
  });

  test("a week with no title, a person with no name, and a group with no time say less, never something broken", () => {
    const bare = words.weekOpenEmailWords({ ...OPEN, weekTitle: "", sessionAt: null }, "");
    assert.equal(bare.subject, "Week 3 is open");
    assert.equal(bare.greeting, "", "no name, no greeting: never Hi NAISI");
    assert.deepEqual(bare.paragraphs, ["Week 3 of AGI Strategy is open."]);
  });

  test("a cancelled evening says it is off, why and when they meet next, in place of the session", () => {
    const change = "Wed 18 Nov is cancelled. Rahul and Sofia are both away. Do week 3’s reading anyway. On Wed 25 Nov you’ll talk about weeks 3 and 4 together.";
    const off = words.weekOpenEmailWords({ ...OPEN, cancelled: true, change }, "Priya");
    assert.deepEqual(off.paragraphs, ["Week 3 of AGI Strategy is open: Power and incentives.", change]);
    assert.deepEqual(off.after, ["Your work saves as you go, and you can keep adding to it: anything you add or change after the time this week’s session would have started shows as late to the people who read your work, with how late."]);
    // The session after it covers both weeks, and says so beside the session.
    const covers = words.weekOpenEmailWords({ ...OPEN, weekNumber: 4, change: "On Wed 25 Nov you’ll talk about weeks 3 and 4 together." }, "");
    assert.equal(covers.paragraphs.length, 2);
    assert.match(covers.paragraphs[0], /Your next session is Wed 18 Nov at 3pm in Portland A21\.$/);
  });

  test("a week written before blocks: what it asks for in its own words, and no line about late work it does not have", () => {
    const legacy = words.weekOpenEmailWords(
      { ...OPEN, staysOpen: false, asks: model.legacyWeekAsks({ materials: [{}, {}, { optional: true }], exercises: [{ required: true }, {}] }) },
      "",
    );
    assert.deepEqual(legacy.lists[0].items, ["2 things to read or watch", "An exercise to write up"]);
    assert.deepEqual(legacy.after, []);
  });

  test("every kind of thing a week can ask for has its line", () => {
    const lines = [
      { kind: "readings", count: 1 },
      { kind: "readings", count: 4 },
      { kind: "steps", count: 1 },
      { kind: "steps", count: 2 },
      { kind: "pack", name: "pathway" },
      { kind: "reflections", count: 2 },
      { kind: "boxes", title: "My action plan" },
      { kind: "answers", count: 2 },
      { kind: "talks", count: 1 },
      { kind: "materials", count: 1 },
      { kind: "exercises", count: 3 },
    ].map(words.weekAskWords);
    assert.deepEqual(lines, [
      "A reading",
      "4 readings",
      "A step to tick",
      "2 steps to tick",
      "Your pathway’s reading",
      "2 short reflections",
      "Your action plan",
      "2 written answers",
      "Getting ready for your talk",
      "Something to read or watch",
      "3 exercises to write up",
    ]);
  });
});

describe("2. the reminders, word for word", () => {
  const SESSION = new Date("2026-11-18T15:00:00Z");
  const reading = { kind: "readings", titles: ["Compute as a lever for governance"] };

  test("the day before, as drawn: what is left, the button, and what stops them", async () => {
    const email = words.weekReminderEmailWords(
      {
        courseTitle: "AGI Strategy",
        daysBefore: 1,
        sessionAt: SESSION,
        where: "Portland A21",
        weeks: [{ weekNumber: 3, left: { items: [reading], notSent: true }, writes: true }],
        weekUrl: "https://naisi.uk/learn/agi/weeks/3",
      },
      "Priya",
    );
    assert.equal(email.subject, "Week 3: your session is tomorrow");
    assert.deepEqual(email.paragraphs, ["Your AGI Strategy session is tomorrow, Wed 18 Nov at 3pm in Portland A21."]);
    assert.deepEqual(email.lists, [
      {
        lead: "Week 3 isn’t finished yet:",
        items: ["One reading isn’t ticked: “Compute as a lever for governance”.", "Your written answer isn’t sent yet."],
      },
    ]);
    assert.equal(email.button, "Finish week 3");
    assert.deepEqual(email.after, [
      "Finishing everything listed above stops these reminders. You can keep adding to your work after the session: anything you add after it shows as late to the people who read your work, with how late.",
    ]);
    const text = await textOf(WeekEmail({ words: email, notice: NoticeMarker({ surface: "course-week-reminder" }) }));
    assert.match(text, /You are getting this because our records show this week’s work isn’t finished, so it reaches you whatever your notification settings say/);
    assert.match(text, /Week 3 isn’t finished yet: .*One reading isn’t ticked: “Compute as a lever for governance”\. .*Your written answer isn’t sent yet\. .*Finish week 3/);
    assert.doesNotMatch(text, /\block|\bsubmit/i, "a reminder still speaks of locking or submitting");
    assert.doesNotMatch(text, /unsubscribe/i);
  });

  test("three days before names the day; a session covering two weeks lists each; a week with nothing to write says what stops them", () => {
    const three = words.weekReminderEmailWords(
      {
        courseTitle: "AGI Strategy",
        daysBefore: 3,
        sessionAt: SESSION,
        where: "",
        weeks: [
          { weekNumber: 3, left: { items: [], notSent: true }, writes: true },
          { weekNumber: 4, left: { items: [{ kind: "reflection", partNumber: 2, empty: true }], notSent: true }, writes: true },
        ],
        weekUrl: "https://naisi.uk/learn/agi/weeks/3",
      },
      "",
    );
    assert.equal(three.subject, "Weeks 3 and 4: your session is on Wed 18 Nov");
    assert.equal(three.greeting, "");
    assert.deepEqual(three.paragraphs, ["Your AGI Strategy session is on Wed 18 Nov at 3pm."]);
    assert.deepEqual(three.lists.map((list) => list.lead), ["Week 3 isn’t finished yet:", "Week 4 isn’t finished yet:"]);
    assert.deepEqual(three.lists[0].items, ["Your written answer isn’t sent yet."]);
    assert.deepEqual(three.lists[1].items, ["Your part 2 reflection is empty.", "Your written answer isn’t sent yet."]);
    assert.equal(three.button, "Finish week 3");
    assert.match(three.after[0], /^Finishing everything listed above stops these reminders\. You can keep adding to your work after the session/);

    const ticks = words.weekReminderEmailWords(
      {
        courseTitle: "AGI Strategy",
        daysBefore: 1,
        sessionAt: SESSION,
        where: "Online",
        weeks: [{ weekNumber: 5, left: { items: [{ kind: "steps", count: 2 }], notSent: false }, writes: false }],
        weekUrl: "",
      },
      "Priya",
    );
    assert.deepEqual(ticks.paragraphs, ["Your AGI Strategy session is tomorrow, Wed 18 Nov at 3pm, online."]);
    assert.deepEqual(ticks.lists[0].items, ["Two steps aren’t ticked."]);
    assert.deepEqual(ticks.after, ["Ticking everything it asks for stops these reminders. You can keep adding to your work after the session: anything you add after it shows as late to the people who read your work, with how late."]);
  });

  test("two weeks are finished each their own way: what stops the reminders never asks a week with nothing to write to send anything", () => {
    const reminder = (writes) =>
      words.weekReminderEmailWords(
        {
          courseTitle: "AGI Strategy",
          daysBefore: 3,
          sessionAt: SESSION,
          where: "",
          weeks: writes.map((write, at) => ({
            weekNumber: 3 + at,
            left: { items: [{ kind: "steps", count: 1 }], notSent: write },
            writes: write,
          })),
          weekUrl: "https://naisi.uk/learn/agi/weeks/3",
        },
        "",
      ).after[0];
    const open = " You can keep adding to your work after the session: anything you add after it shows as late to the people who read your work, with how late.";
    assert.equal(reminder([true, true]), `Finishing everything listed above stops these reminders.${open}`);
    assert.equal(reminder([false, false]), `Ticking everything they ask for stops these reminders.${open}`);
    assert.equal(reminder([true, false]), `Finishing each week stops these reminders.${open}`);
    assert.equal(reminder([false, true]), `Finishing each week stops these reminders.${open}`);
    assert.equal(reminder([true]), `Finishing everything listed above stops these reminders.${open}`);
    assert.equal(reminder([false]), `Ticking everything it asks for stops these reminders.${open}`);
  });
});

// ===========================================================================
// 2b. Every combination
// ===========================================================================

describe("2c. the reminder of a session, word for word", () => {
  // Thursday 26 November 2026, 6pm to 8pm in London (GMT).
  const AT = new Date("2026-11-26T18:00:00Z");
  const ENDS = new Date("2026-11-26T20:00:00Z");
  const ROOM = { kind: "room", room: "Portland A21", campus: "University Park" };
  const reading = { kind: "readings", titles: ["Compute as a lever for governance"] };
  const CERT = "To get your certificate you need to come to at least 5 of your group’s 6 sessions. A session you’re excused from doesn’t count as coming.";
  const facts = (over = {}) => ({
    daysBefore: 3,
    sessionAt: AT,
    endsAt: ENDS,
    incubator: false,
    groupName: "Group C",
    weekNumber: 5,
    place: ROOM,
    facilitatorFirstNames: ["Rahul"],
    certificate: null,
    weeks: [5],
    left: [],
    programmeUrl: "https://naisi.uk/learn/agi",
    sessionOnTheirPage: true,
    ...over,
  });
  const lead = (over) => words.sessionReminderLead(facts(over));

  test("the session's sentence, in each of its approved forms", () => {
    assert.equal(lead(), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21 (University Park), with Rahul.");
    assert.equal(
      lead({ place: { kind: "to-be-confirmed" } }),
      "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, with Rahul. The room is still to be confirmed: it will be on your programme page as soon as it’s booked.",
    );
    assert.equal(lead({ place: { kind: "online", link: true } }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, online, with Rahul. The link is on your programme page.");
    // No link set for the week: the missing fact drops only itself.
    assert.equal(lead({ place: { kind: "online", link: false } }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, online, with Rahul.");
  });

  test("a missing fact drops only itself: no campus, no facilitator, several facilitators, no length", () => {
    assert.equal(lead({ place: { ...ROOM, campus: "" } }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21, with Rahul.");
    assert.equal(lead({ facilitatorFirstNames: [] }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21 (University Park).");
    assert.equal(lead({ facilitatorFirstNames: ["Rahul", "Sofia"] }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21 (University Park), with Rahul and Sofia.");
    assert.equal(lead({ facilitatorFirstNames: ["Rahul", "Sofia", "Tom"] }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21 (University Park), with Rahul, Sofia and Tom.");
    assert.equal(lead({ endsAt: null }), "Group C’s week 5 session is on Thu 26 Nov, 6pm, in Portland A21 (University Park), with Rahul.");
    assert.equal(
      lead({ facilitatorFirstNames: [], place: { kind: "to-be-confirmed" } }),
      "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm. The room is still to be confirmed: it will be on your programme page as soon as it’s booked.",
    );
    assert.equal(lead({ facilitatorFirstNames: [], place: { kind: "online", link: true } }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, online. The link is on your programme page.");
    assert.equal(lead({ facilitatorFirstNames: [], place: { kind: "online", link: false } }), "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, online.");
  });

  test("a session their programme page shows no card for: no Can't make it, no link sentence, and nothing said instead", () => {
    const away = (place) => words.sessionReminderEmailWords(facts({ place, sessionOnTheirPage: false, certificate: CERT }), "Priya");
    const online = away({ kind: "online", link: true });
    assert.deepEqual(online.paragraphs, ["Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, online, with Rahul.", CERT]);
    const room = away(ROOM);
    assert.deepEqual(room.paragraphs, ["Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21 (University Park), with Rahul.", CERT]);
    assert.equal(room.button, "Open your programme page");
    assert.equal(room.subject, words.sessionReminderEmailWords(facts({ place: ROOM }), "Priya").subject);
    assert.equal(
      away({ kind: "to-be-confirmed" }).paragraphs[0],
      "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, with Rahul. The room is still to be confirmed: it will be on your programme page as soon as it’s booked.",
    );
  });

  test("an incubator's people are told of no group and no facilitator", () => {
    assert.equal(lead({ incubator: true, facilitatorFirstNames: ["Rahul", "Sofia"] }), "Your week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21 (University Park).");
  });

  test("the email in order: the session, Can't make it, the certificate, what is left under the reminder's lead-in, Open your programme page; nothing under it", () => {
    const email = words.sessionReminderEmailWords(
      facts({ certificate: CERT, left: [{ weekNumber: 5, left: { items: [reading], notSent: true }, writes: true }] }),
      "Priya",
    );
    assert.equal(email.subject, "Week 5: your session is on Thu 26 Nov");
    assert.equal(email.greeting, "Hi Priya,");
    assert.deepEqual(email.paragraphs, [
      "Group C’s week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21 (University Park), with Rahul.",
      "Can’t make it? Tell us on your programme page as early as you can: press Can’t make it on this session’s card.",
      CERT,
    ]);
    assert.deepEqual(email.lists, [
      { lead: "Week 5 isn’t finished yet:", items: ["One reading isn’t ticked: “Compute as a lever for governance”.", "Your written answer isn’t sent yet."] },
    ]);
    assert.equal(email.button, "Open your programme page");
    assert.equal(email.link, "https://naisi.uk/learn/agi");
    assert.deepEqual(email.after, []);
    assert.equal(email.feedback, null);
    assert.equal(words.sessionReminderEmailWords(facts({ daysBefore: 1 }), "Priya").subject, "Week 5: your session is tomorrow");
  });

  test("done: no list, and the same button; no rule: no certificate; two weeks: each listed, both in the subject", () => {
    const done = words.sessionReminderEmailWords(facts(), "");
    assert.deepEqual(done.lists, []);
    assert.equal(done.button, "Open your programme page");
    assert.equal(done.link, "https://naisi.uk/learn/agi");
    assert.equal(done.paragraphs.length, 2);
    assert.equal(done.greeting, "");
    const two = words.sessionReminderEmailWords(
      facts({
        weeks: [4, 5],
        left: [
          { weekNumber: 4, left: { items: [reading], notSent: false }, writes: false },
          { weekNumber: 5, left: { items: [], notSent: true }, writes: true },
        ],
      }),
      "Priya",
    );
    assert.equal(two.subject, "Weeks 4 and 5: your session is on Thu 26 Nov");
    assert.deepEqual(two.lists.map((list) => list.lead), ["Week 4 isn’t finished yet:", "Week 5 isn’t finished yet:"]);
    assert.equal(two.button, "Open your programme page");
  });

  test("rendered, with its own notice line: never a meeting link, never a dash, and what was typed is text", async () => {
    for (const place of [ROOM, { kind: "online", link: true }, { kind: "online", link: false }, { kind: "to-be-confirmed" }, { kind: "room", room: "<b>Hall</b>", campus: "" }]) {
      for (const incubator of [false, true]) {
        const email = words.sessionReminderEmailWords(facts({ place, incubator, certificate: CERT, left: [{ weekNumber: 5, left: { items: [reading], notSent: false }, writes: false }] }), "Priya");
        const text = await textOf(WeekEmail({ words: email, notice: NoticeMarker({ surface: "course-week-reminder", sessionProgramme: "AGI Strategy" }) }));
        assert.ok(text.includes("You are getting this because you have a session coming up on AGI Strategy, so it reaches you whatever your notification settings say, and it is never marketing."));
        assert.doesNotMatch(text, /https?:\/\/(?!naisi\.uk\/learn\/agi(?:[\s\]]|$))/, "a link other than the programme page");
        assert.doesNotMatch(text, /[\u2013\u2014]|undefined|null|\{|\}/);
        assert.doesNotMatch(text, /\b(mark|grade|score)\b|unsubscribe/i);
        assert.ok(text.includes("Can’t make it? Tell us on your programme page"));
      }
    }
  });

  test("where a session is, as the reminder says it: that week's room and campus, online only when it is held online, and to be confirmed with no room", () => {
    const group = (over = {}) => ({
      campus: null,
      sessionOverrides: {},
      session: { weekday: 4, startTimeLocal: "18:00", durationMinutes: 120, location: "Room C20", meetingUrl: "https://meet.example.com/x", notes: "" },
      ...over,
    });
    const at = (location, occurrence = 1) => ({ weekId: "w05", occurrence, session: { location } });
    assert.deepEqual(model.reminderPlaceOf(group(), at("Room C20"), true), { kind: "room", room: "Room C20", campus: "" });
    assert.deepEqual(model.reminderPlaceOf(group({ campus: "university-park" }), at("Room C20"), true), { kind: "room", room: "Room C20", campus: "University Park" });
    // The week's own campus wins over the group's.
    assert.deepEqual(model.reminderPlaceOf(group({ campus: "university-park", sessionOverrides: { w05: { campus: "jubilee" } } }), at("Portland A21"), true), { kind: "room", room: "Portland A21", campus: "Jubilee" });
    // A week whose room was cleared, on a group with a usual room: the resolver hands an empty room.
    assert.deepEqual(model.reminderPlaceOf(group({ campus: "university-park" }), at(""), true), { kind: "to-be-confirmed" });
    // A standing link with no room, on no campus or a campus that is a place: a room still to book.
    assert.deepEqual(model.reminderPlaceOf(group(), at(""), true), { kind: "to-be-confirmed" });
    // Held online: the week's own mode, or the Online campus.
    assert.deepEqual(model.reminderPlaceOf(group({ sessionOverrides: { w05: { mode: "virtual" } } }), at("Room C20"), true), { kind: "online", link: true });
    assert.deepEqual(model.reminderPlaceOf(group({ campus: "online" }), at(""), true), { kind: "online", link: true });
    assert.deepEqual(model.reminderPlaceOf(group({ sessionOverrides: { w05: { campus: "online" } } }), at("Room C20"), false), { kind: "online", link: false });
    // A room that holds a link is never printed.
    assert.deepEqual(model.reminderPlaceOf(group(), at("https://meet.example.com/abc"), true), { kind: "to-be-confirmed" });
    // A week's second session: the group's own campus, and no week's mode.
    assert.deepEqual(model.reminderPlaceOf(group({ campus: "jubilee", sessionOverrides: { w05: { mode: "virtual" } } }), at("Room C20", 2), true), { kind: "room", room: "Room C20", campus: "Jubilee" });
  });
});

describe("2b. no combination of missing facts sends a broken email", () => {
  const FLAGS = ["title", "time", "room", "online", "cancelled", "change", "asks", "feedback", "first", "name", "link", "staysOpen", "roomToBeConfirmed", "earlier"];

  function factsFor(mask) {
    const on = (flag) => (mask & (1 << FLAGS.indexOf(flag))) !== 0;
    return {
      facts: {
        ...OPEN,
        weekTitle: on("title") ? OPEN.weekTitle : "",
        sessionAt: on("time") ? OPEN.sessionAt : null,
        where: on("online") ? "Online" : on("room") ? OPEN.where : "",
        cancelled: on("cancelled"),
        change: on("change") ? "Wed 18 Nov is cancelled. Do week 3’s reading anyway." : "",
        asks: on("asks") ? OPEN.asks : [],
        feedbackUrl: on("feedback") ? "https://forms.example/weekly" : "",
        first: on("first"),
        weekUrl: on("link") ? OPEN.weekUrl : "",
        staysOpen: on("staysOpen"),
        roomToBeConfirmed: on("roomToBeConfirmed"),
      },
      name: on("name") ? "Priya" : "",
      earlier: on("earlier") ? [1, 2] : [],
    };
  }

  test(`all ${2 ** FLAGS.length} of them read whole`, async () => {
    for (let mask = 0; mask < 2 ** FLAGS.length; mask += 1) {
      const { facts, name, earlier } = factsFor(mask);
      const email = words.weekOpenEmailWords(facts, name, { earlierNotDone: earlier });
      const label = `combination ${mask.toString(2).padStart(FLAGS.length, "0")}`;
      assert.ok(email.subject.length > 0 && !/[\r\n]/.test(email.subject), `${label}: subject`);
      const all = [email.subject, email.greeting, ...email.paragraphs, ...email.lists.flatMap((l) => [l.lead, ...l.items]), email.button, ...email.after];
      for (const line of all) {
        assert.doesNotMatch(line, /undefined|null|NaN|[{}]|\s[,.]|\s{2}|\bin\s*\.|\bin\s*$|,\s*\.|\.\.|[?!]\./, `${label}: "${line}"`);
        assert.doesNotMatch(line, /\b(mark|marks|grade|graded|score|scored)\b/i, `${label}: "${line}"`);
        assert.doesNotMatch(line, /[–—]/, `${label}: a dash in "${line}"`);
      }
      for (const list of email.lists) for (const item of list.items) assert.ok(item.trim().length > 0, `${label}: an empty line in a list`);
      if (!facts.weekUrl) assert.equal(email.link, "", `${label}: a button with nowhere to go`);
      // Rendered only one in 256, to keep the suite quick: the template is one shape.
      if (mask % 256 === 0) {
        const html = await render(WeekEmail({ words: email, notice: null }));
        assert.doesNotMatch(html, /href=""/, `${label}: a dead link`);
        if (!facts.weekUrl) assert.doesNotMatch(html, new RegExp(`Open week ${facts.weekNumber}`), `${label}: a button with no link`);
      }
    }
  });
});

// ===========================================================================
// 3. What is typed stays text
// ===========================================================================

describe("3. what people type reaches an inbox as text", () => {
  test("a week's title, a room and a reason are text in the email, never markup", async () => {
    const email = words.weekOpenEmailWords(
      {
        ...OPEN,
        weekTitle: "Power & <b>incentives</b>",
        where: `Room "B" <script>alert(1)</script>`,
        change: "Off because <i>reasons</i> & more.",
      },
      "Priya",
    );
    const html = await render(WeekEmail({ words: email, notice: null }));
    assert.ok(!html.includes("<b>incentives</b>") && !html.includes("<script>") && !html.includes("<i>reasons</i>"));
    assert.ok(html.includes("&lt;b&gt;incentives&lt;/b&gt;"));
    assert.ok(html.includes("&lt;script&gt;"));
  });

  test("a line break typed into a title, a course or a room never reaches a subject or a sentence", () => {
    const email = words.weekOpenEmailWords(
      { ...OPEN, weekTitle: "Power\nand  incentives", courseTitle: "AGI\r\nStrategy", where: "Portland\nA21" },
      "Pri\nya",
    );
    assert.equal(email.subject, "Week 3 is open: Power and incentives");
    assert.equal(email.paragraphs[0], "Week 3 of AGI Strategy is open: Power and incentives. Your next session is Wed 18 Nov at 3pm in Portland A21.");
    assert.equal(email.greeting, "Hi Pri ya,");
  });
});

// ===========================================================================
// 4. What a week asks for, and what is left
// ===========================================================================

/** A week written as blocks: two readings and a reflection in part 1, a written answer in part 2, a pathway in part 3. */
function blockWeek() {
  const source = (id, title) => ({ id, type: "source", kind: "read", lead: "", title, url: "https://example.com", by: "", date: "", time: "", compute: "", note: [] });
  return [
    {
      id: "tw",
      type: "thisWeek",
      rows: [
        { type: "task", what: "Part 1", time: "", when: "before", whenText: "", covers: ["p1"] },
        { type: "task", what: "Part 2", time: "", when: "dayBefore", whenText: "", covers: ["p2"] },
        { type: "optional", what: "Hands-on", time: "", note: "" },
      ],
      total: "",
      note: [],
    },
    {
      id: "p1",
      type: "part",
      title: "One",
      time: "",
      framing: [],
      blocks: [
        source("s1", "Compute as a lever for governance"),
        source("s2", "A second reading"),
        { id: "c1", type: "checklist", items: [{ id: "i1", text: "Note one claim" }, { id: "i2", text: "Note another" }] },
        { id: "r1", type: "reflection", prompts: [{ id: "q1", text: "What changed?" }] },
      ],
    },
    {
      id: "p2",
      type: "part",
      title: "Two",
      time: "",
      framing: [],
      blocks: [{ id: "wa", type: "writtenAnswer", prompt: [], boxes: [], guidance: [], words: { min: 10, max: 40 }, due: "dayBefore" }],
    },
    // A part no task covers: its reading is not on the path, so it is neither asked for nor left.
    { id: "p3", type: "part", title: "Further", time: "", framing: [], blocks: [source("s3", "Only if you have time")] },
  ];
}

describe("4. what a week asks for, and what is left of one person's", () => {
  test("in the check's scope: the readings and steps the tasks count, and every reflection and written answer", () => {
    const blocks = blockWeek();
    const asks = model.blockWeekAsks(blocks, thisWeekRows.weekTaskNeeds(blocks));
    assert.deepEqual(asks, [
      { kind: "readings", count: 2 },
      { kind: "steps", count: 2 },
      { kind: "reflections", count: 1 },
      { kind: "answers", count: 1 },
    ]);
    assert.deepEqual(model.blockWeekAsks([], []), [], "a week that asks for nothing lists nothing");
  });

  test("what is left: the check's lines, and that a written answer with words in it is not sent yet", () => {
    const blocks = blockWeek();
    const tasks = thisWeekRows.weekTaskNeeds(blocks);
    const state = {
      isTicked: (id) => id === "s2" || id === "i1" || id === "i2",
      isWritten: () => false,
      isSent: () => false,
      packOf: () => null,
      isReady: () => false,
      answerOf: () => ({ words: 12, emptyBoxes: 0 }),
    };
    const left = model.weekLeft({ blocks, tasks, state });
    assert.deepEqual(words.weekLeftWords(left), [
      "One reading isn’t ticked: “Compute as a lever for governance”.",
      "Your part 1 reflection is empty.",
      "Your written answer isn’t sent yet.",
    ]);
    // Sent (by its own Send, or the old Submit): nothing more to say of it.
    assert.equal(model.weekLeft({ blocks, tasks, state: { ...state, isSent: () => true } }).notSent, false);
    // Empty: the check already says so, and nothing is said twice.
    const empty = model.weekLeft({ blocks, tasks, state: { ...state, answerOf: () => ({ words: 0, emptyBoxes: 1 }) } });
    assert.equal(empty.notSent, false);
    assert.ok(words.weekLeftWords(empty).includes("Your written answer is empty."));
  });
});

// ===========================================================================
// 5. Whole or not at all
// ===========================================================================

describe("5. on the schedule, a fact the email carries that is empty holds it whole", () => {
  test("a whole week holds for nothing, a weekly form or a name it may go without", () => {
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, feedbackUrl: "" }), []);
  });

  test("the group's day and time, the week's title and what the week asks for each hold it", () => {
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, sessionAt: null }), ["sessionWhen"]);
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, weekTitle: "" }), ["weekTitle"]);
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, asks: [] }), ["weekAsks"]);
    assert.deepEqual(
      words.missingWeekOpenWords(["sessionWhen", "weekTitle", "weekAsks"], 4),
      ["the group’s day and time", "week 4’s title", "what week 4 asks for"],
    );
  });

  test("a room not booked yet holds nothing: the email goes, saying Room to be confirmed", () => {
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, where: " " }), []);
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, where: "", roomToBeConfirmed: true }), []);
    const email = words.weekOpenEmailWords({ ...OPEN, where: "", roomToBeConfirmed: true }, "Priya");
    assert.deepEqual(email.paragraphs, [
      "Week 3 of AGI Strategy is open: Power and incentives. Your next session is Wed 18 Nov at 3pm.",
      "Room to be confirmed: it’ll be on your programme page as soon as it’s booked.",
    ]);
  });

  test("a cancelled evening goes without its day and room, which it says are off", () => {
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, cancelled: true, sessionAt: null, where: "" }), []);
  });

  test("an online week says Online, which is a place", () => {
    assert.deepEqual(words.missingWeekOpenValues({ ...OPEN, where: "Online" }), []);
  });
});

// ===========================================================================
// 6. What outlived the nudge
// ===========================================================================

describe("6. the group's claim, where a session is, and the week's page", () => {
  test("the claim is byte for byte the nudge's for a week's first session, so a group mailed is never mailed again", () => {
    assert.equal(parts.groupNudgeMarkerId("run1", "g1", "2026-11-12"), "gnudge__run1__g1__2026-11-12");
    assert.equal(parts.groupNudgeMarkerId("run1", "g1", "2026-11-12", 1), "gnudge__run1__g1__2026-11-12");
    assert.equal(parts.groupNudgeMarkerId("run1", "g1", "2026-11-12", 2), "gnudge__run1__g1__2026-11-12-2");
    assert.equal(parts.groupNudgeMarkerId("run1", "g1", "2026-11-12", 1.5), "gnudge__run1__g1__2026-11-12");
    // Clear of the send throttle in the same collection.
    assert.ok(!parts.groupNudgeMarkerId("run1", "g1", "k").startsWith("emailrate__"));
  });

  test("where a session is: the room, Online, or nothing, and never the group's video link", () => {
    const slot = { weekday: 3, startTimeLocal: "15:00", durationMinutes: 90, location: "Portland A21", meetingUrl: "https://meet.example.com/abc", notes: "" };
    for (const campus of [null, "university-park", "jubilee", "online"]) {
      assert.equal(parts.courseNudgeSessionWhere(slot, null, campus), "Portland A21");
      assert.equal(parts.courseNudgeSessionWhere(slot, "virtual", campus), "Online");
      assert.equal(parts.courseNudgeSessionWhere({ ...slot, location: "" }, "in-person", campus), "");
      assert.equal(parts.courseNudgeSessionWhere({ ...slot, location: "https://zoom.example.com/j/1" }, null, campus), "");
      assert.equal(parts.courseNudgeSessionWhere({ ...slot, location: "", meetingUrl: null }, null, campus), "");
    }
    // A blank room with a link is online only on the Online campus or none, as the ticket asks it.
    assert.equal(parts.courseNudgeSessionWhere({ ...slot, location: "" }, null, null), "Online");
    assert.equal(parts.courseNudgeSessionWhere({ ...slot, location: "" }, null, "online"), "Online");
    assert.equal(parts.courseNudgeSessionWhere({ ...slot, location: "" }, null, "university-park"), "");
    assert.equal(parts.courseNudgeSessionWhere({ ...slot, location: "" }, null, "jubilee"), "");
    for (const mode of [null, "virtual", "in-person"]) {
      assert.doesNotMatch(parts.courseNudgeSessionWhere(slot, mode, null), /meet\.example/);
    }
  });

  test("the week's page, and no half-formed link", () => {
    assert.equal(parts.courseWeekUrl("https://naisi.uk/", "run 1", 3), "https://naisi.uk/learn/run%201/weeks/3");
    assert.equal(parts.courseWeekUrl("", "run1", 3), "");
    assert.equal(parts.courseWeekUrl("https://naisi.uk", "", 3), "");
    assert.equal(parts.courseWeekUrl("https://naisi.uk", "run1", 0), "");
  });
});

// ===========================================================================
// 7. The send, read from the source
// ===========================================================================

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.tsx?$/.test(entry)) yield full;
  }
}

describe("7. the send", () => {
  const send = codeOf("src/lib/courses/nextWeekEmail.ts");
  const job = codeOf("src/lib/scheduler/jobs/weekReminders.ts");

  test("the group's claim is created before the first message, and never for an audience nobody can be sent", () => {
    const claim = send.indexOf("await markerRef.create({");
    const dispatch = send.indexOf("await dispatchSends(recipients,");
    assert.ok(claim > 0 && dispatch > claim, "the claim is taken after the send starts");
    const nobody = send.indexOf('heldOutcome(\n        "nobody"');
    const prepared = send.indexOf("return { ready: true, markerId, reading, plan, skipped");
    assert.ok(nobody > 0 && prepared > nobody, "an empty audience is decided after the claim could be taken");
    // Nobody this send reaches (all had it from another group's send, or work
    // in a copy not open yet) is decided before the claim too.
    const nobodyLeft = send.indexOf("if (plan.recipients.length === 0) {");
    assert.ok(nobodyLeft > nobody && prepared > nobodyLeft, "an audience this send reaches nobody of is decided after the claim could be taken");
    // Each person's own claim on the week is taken before their message goes.
    const personClaim = send.indexOf("theirs = await claimPersonWeek(");
    const message = send.indexOf("await sendNotice({");
    assert.ok(personClaim > dispatch && message > personClaim, "a person's claim on the week is taken after their message goes");
    assert.ok(send.indexOf("async function prepareNextWeekEmail") < claim, "the decision is made before the claim");
  });

  test("a resend goes over the claim and records itself on it, and only a person may force one", () => {
    assert.match(send, /if \(!args\.force \|\| args\.by\.kind !== "push"\) \{/);
    assert.match(send, /forceCount: FieldValue\.increment\(1\),/);
    assert.match(send, /lastForcedByUid: args\.by\.uid,/);
  });

  test("both emails are read off the places, through the notice door, with no unsubscribe anywhere", () => {
    // The week's email: the group's people for the session's week, and the
    // register's preview the same, once a week asked about.
    assert.match(send, /resolveNoticeAudience\(db, run\.id, LANE, \{ groupId: group\.id, weekNumber: session\.weekNumber, belongingToo: true \}\)/);
    assert.match(send, /resolveNoticeAudience\(db, run\.id, LANE, \{ groupId: group\.id, weekNumber, belongingToo: true \}\)/);
    assert.match(send, /surface: "course-week",/);
    // The reminders: the group's people for the session's week.
    assert.match(job, /resolveNoticeAudience\(db, runState\.run\.id, LANE, \{ groupId: group\.id, weekNumber \}\)/);
    assert.match(job, /surface: "course-week-reminder",/);
    for (const [name, code] of [["the week's email", send], ["the reminders", job]]) {
      assert.doesNotMatch(code, /resolveCohortAudience|listUnsubscribe|unsubscribe|signToken/, `${name} reads the cohort list or offers to unsubscribe`);
      assert.doesNotMatch(code, /sendEmail\(|sendNoticePush\(/, `${name} sends some other way than the notice door, or pushes`);
    }
  });

  test("the template has four senders, and nothing else in src renders it", () => {
    const senders = [];
    for (const file of walk(SRC)) {
      const path = relative(REPO_ROOT, file).split(sep).join("/");
      // The template's own declaration is not a sender.
      if (path === "src/emails/WeekEmail.tsx") continue;
      const code = stripSource(readFileSync(file, "utf8"));
      if (/\bWeekEmail\(/.test(code)) senders.push(path);
    }
    // Remind by hand is built on the reminders: their template, their words of what is left. A group's rooms
    // for the rest of term is laid out the same way, its words its own (src/lib/courses/termRoomsEmail/words.ts).
    assert.deepEqual(senders.sort(), [
      "src/lib/courses/groupWeekWork/remind.ts",
      "src/lib/courses/nextWeekEmail.ts",
      "src/lib/courses/termRoomsEmail/send.ts",
      "src/lib/scheduler/jobs/weekReminders.ts",
    ]);
  });

  test("every word of both emails is written in one file", () => {
    for (const code of [send, job, codeOf("src/emails/WeekEmail.tsx")]) {
      assert.doesNotMatch(code, /isn’t finished yet|is open:|Your next session|stops these reminders/, "a word of the week's emails written outside words.ts");
    }
  });
});

// ===========================================================================
// 8. The nudge is gone
// ===========================================================================

describe("8. the weekly nudge, its template and its page are gone", () => {
  test("no route, page or panel is left that could send it", () => {
    for (const path of [
      "src/app/api/courses/runs/[runId]/nudge/route.ts",
      "src/app/(app)/learn/[runId]/nudge/page.tsx",
      "src/features/courses/NudgePanel.tsx",
      "src/emails/CourseNudgeEmail.tsx",
    ]) {
      assert.ok(!existsSync(join(REPO_ROOT, path)), `${path} is back`);
    }
    for (const file of walk(SRC)) {
      assert.doesNotMatch(readFileSync(file, "utf8"), /\/nudge[`"']/, `${relative(REPO_ROOT, file)} links to the nudge`);
    }
  });

  test("the Weekly reminder is no template an admin can edit, preview or test", () => {
    assert.ok(!courseEmails.COURSE_TEMPLATE_IDS.includes("course-week-nudge"));
    assert.equal(courseEmails.courseTemplateDefaults["course-week-nudge"], undefined);
    for (const path of [
      "src/features/admin/emailDesigns/CourseEmailDesignEditor.tsx",
      "src/features/admin/emailDesigns/courseEmailSamples.ts",
      "src/app/api/admin/course-emails/preview/route.ts",
      "src/app/api/admin/course-emails/[templateId]/send-test/route.ts",
    ]) {
      assert.doesNotMatch(codeOf(path), /course-week-nudge|renderCourseNudge|WEEK_TOKENS|WeekTokens|COURSE_NUDGE/, `${path} still offers the weekly reminder`);
    }
  });

  test("its last line said nobody was keeping score, which privacy v15 took back, and no week's email says it", () => {
    assert.doesNotMatch(codeOf("src/lib/courses/weekEmails/words.ts"), /keeping score/i);
  });
});

describe("every email that says where a session is asks the week's campus", () => {
  test("each call of courseNudgeSessionWhere hands it the campus of the same week as its mode", async () => {
    const { walkSource } = await import("./lib/functionScan.mjs");
    const { readFileSync: read } = await import("node:fs");
    const { join: joinPath, relative: rel, dirname: dir } = await import("node:path");
    const { fileURLToPath: toPath } = await import("node:url");
    const src = joinPath(dir(toPath(import.meta.url)), "..", "src");
    const calls = [];
    for (const file of walkSource(src)) {
      const code = read(file, "utf8");
      for (const match of code.matchAll(/courseNudgeSessionWhere\(([^;]*?)\)(?=[,;)\s]*$|,\s*$|\)\s*:|;)/gm)) calls.push([rel(src, file), match[0]]);
    }
    const outside = calls.filter(([file]) => file !== "lib/email/courseNudgeEmail.ts");
    // The six readers that print a session's place: the reminders, Week N is open, the register's end, the programme
    // overview, the explainers, and an intake's home's This week (each asks the same week's campus as its mode).
    assert.deepEqual(outside.map(([file]) => file).sort(), [
      "lib/applications/intakes/home/load.ts",
      "lib/courses/explainers/schedule.ts",
      "lib/courses/nextWeekEmail.ts",
      "lib/courses/programmeOverview.ts",
      "lib/courses/registerEnding.ts",
      "lib/scheduler/jobs/weekReminders.ts",
    ]);
    for (const [file, call] of outside) {
      const mode = /sessionModeForWeek\(([^,]+), ([^)]+)\)/.exec(call);
      const campus = /campusForWeek\(([^,]+), ([^)]+)\)/.exec(call);
      assert.ok(mode && campus, `${file}: ${call}`);
      assert.deepEqual([campus[1], campus[2]], [mode[1], mode[2]], `${file} asks another week's campus`);
    }
    // Inside the module, the Week N is open place hands its own campus on.
    const own = read(joinPath(src, "lib", "email", "courseNudgeEmail.ts"), "utf8");
    assert.match(own, /const where = courseNudgeSessionWhere\(session, mode, campus\);/);
  });
});
