/**
 * AN INTAKE'S FEEDBACK TAB: who opens it, the line of weeks along its top,
 * and what each view hands the page, as every kind of reader.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs` (Spring 2027's AGI Strategy
 * intake, which Tess leads and Lloyd reviews; its run has Spring Tuesdays,
 * Fern's, and Spring Thursdays, Kai's), with the run's plan at four weeks
 * (the fourth with no session) and the clock on Wed 17 Feb 2027, the second
 * week under way. On top of it:
 *
 *  - week 1's two check-ins, closed and answered by six people, and the
 *    week's record fixed by the scheduler's job;
 *  - week 2's Tuesday check-in, open and answered once: not fixed, so read
 *    for nobody;
 *  - Fern's report on week 1 in two parts; Kai's not in.
 *
 * Held:
 *
 *  1. THE FRAME. Both views open for an admin and the intake's lead; its
 *     reviewer is told it is theirs; the lead of the term's other intake and
 *     an Autumn lead are shown there is no programme here; everybody else
 *     (its facilitators, the people taking part, committee named on
 *     nothing) is sent away by the admissions pages' gate; a programme of a
 *     combined form has no Feedback tab and its Surveys tab is as before; a
 *     view-as session finds the admin area closed. The line of weeks: one
 *     tile a week with a session, each with its counts, "This week" or
 *     "Opens", the chosen week open, each a link to that week; the switch's
 *     three views. Nothing is written by a page.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGI, INTAKE, INTAKE_PATH, PERSONAS, PROGRAMME_PATH, ROUND, SPRING, TERM, THURSDAYS, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

/** Wed 17 Feb 2027, noon in London: week 2's Tuesday session has met, its Thursday one has not. */
const NOW = new Date("2027-02-17T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__feedbackTab");
const { world, draw, tabsPage, loadTs } = w;
const REPO_ROOT = join(import.meta.dirname, "..");

const PAGES = {
  participants: await tabsPage("feedback", "page.tsx"),
  facilitators: await tabsPage("feedback", "facilitators", "page.tsx"),
  surveys: await tabsPage("surveys", "page.tsx"),
};
const { checkInItems } = await loadTs(join("lib", "surveys", "checkIns", "template.ts"));
const { checkInSurveyId } = await loadTs(join("lib", "surveys", "checkIns", "ids.ts"));
const { FEEDBACK_REFUSAL } = await loadTs(join("lib", "surveys", "feedbackTab", "words.ts"));

/** Words written into the records, each of which a reader is or is not handed. */
const SAID = {
  most: ["Arguing both sides out loud.", "Building the timeline on the board.", "Comparing the two forecasts."],
  better: ["Fewer slides at the start.", "More time for questions.", "Starting on time."],
  openWeek: "Said while week two was still open.",
  forLead: "The second half ran over by ten minutes.",
  hand: "A second copy of the case for the pairs.",
  mention: "Asked to read the second piece before next time.",
};
/** Who answered week 1's check-ins: two of them have accounts only for this suite. */
const ANSWERED = { [TUESDAYS]: ["mo", "gwen", "orla"], [THURSDAYS]: ["paula", "lena", "bram"] };
const NAMES = { orla: "Orla Venn", bram: "Bram Hollis" };

const CI = {
  tue1: checkInSurveyId(SPRING, TUESDAYS, "w01"),
  thu1: checkInSurveyId(SPRING, THURSDAYS, "w01"),
  tue2: checkInSurveyId(SPRING, TUESDAYS, "w02"),
};
/** When the scheduler fixed week 1: Fri 12 Feb, 11pm. */
const WEEK_ONE_FIXED = new Date("2027-02-12T23:00:00Z");

const ITEMS = checkInItems({ parts: [{ id: "part-a", title: "Reading the forecasts" }, { id: "part-b", title: "The case in pairs" }], hasReading: true });

/** A check-in, as the opener keeps one. */
function checkInDoc(groupId, groupName, week, startsAt, closesAt, closedAt = null) {
  const sentAt = new Date(startsAt.getTime() + 100 * 60 * 1000);
  return {
    kind: "checkIn",
    privacy: "confidential",
    name: `AGI Strategy, ${groupName}, week ${week}`,
    title: "How did today go?",
    intro: "",
    items: ITEMS,
    minutes: 2,
    audience: { kind: "checkIn", roundId: TERM, programmeId: INTAKE, groupId, sessionKey: `w0${week}`, weekNumber: week },
    checkIn: { groupName, startsAt, endsAt: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000) },
    programmeName: "AGI Strategy",
    programmeKind: "fellowship",
    runId: SPRING,
    pairOf: null,
    strand: null,
    closesAt,
    closedAt,
    namesOffOn: "2029-03-01",
    namesOffAt: null,
    firstSentAt: sentAt,
    presses: [{ id: "press-1", kind: "first", at: sentAt, count: 3, byUid: "fern" }],
    reached: 3,
    tests: { survey: null, reminder: null },
    testToken: null,
    createdByUid: "fern",
    createdAt: sentAt,
    updatedAt: sentAt,
  };
}

/** One person's check-in answers, as the answer route keeps them. */
function answer(seed, surveyId, uid, at, given) {
  seed[`surveyAnswers/${surveyId}__${uid}`] = {
    surveyId,
    roundId: TERM,
    respondent: { kind: "account", uid },
    answers: {
      q_ci_useful: { type: "rating", value: given.useful },
      q_ci_most: { type: "text", text: given.most },
      ...(given.better ? { q_ci_better: { type: "text", text: given.better } } : {}),
      q_ci_unclear: { type: "choices", optionIds: given.unclear },
      q_ci_reading: { type: "choice", optionId: given.reading },
      q_ci_confident: { type: "rating", value: given.confident },
    },
    fills: [],
    sentAt: at,
    via: "link",
    afterFirstSession: true,
  };
}

/** A report in two parts, as the report route keeps one once part two is sent. */
function twoPartReport({ groupId, writerUid, week, sentAt, howWord, forLead, wantsHand, handNote, mentions = [] }) {
  return {
    kind: "two-part",
    runId: SPRING,
    groupId,
    sessionKey: `w0${week}`,
    weekNumber: week,
    occurrence: 1,
    writerUid,
    answers: { how: null, forLead, howWord, wantsHand, handNote, mentions },
    mentionsSavedAt: sentAt,
    aboutUids: mentions.map((mention) => mention.uid).sort(),
    forCommittee: false,
    spokenTo: {},
    committeeSettled: {},
    followUp: null,
    parts: [],
    coveringFor: [],
    sentAt,
    updatedAt: sentAt,
  };
}

/** The world as this suite starts every test. */
function feedbackSeed() {
  const seed = intakeHubSeed();
  seed[`courseRuns/${SPRING}`] = {
    ...seed[`courseRuns/${SPRING}`],
    status: "running",
    weekPlan: [
      { kind: "week", weekNumber: 1, weekId: "w01" },
      { kind: "week", weekNumber: 2, weekId: "w02" },
      { kind: "week", weekNumber: 3, weekId: "w03" },
      { kind: "week", weekNumber: 4, weekId: "w04", sessions: "none" },
    ],
  };
  for (const [n, title] of [[1, "Forecasts and their makers"], [2, "Reading a case"], [3, "Writing it up"]]) {
    seed[`courseRuns/${SPRING}/weeks/w0${n}`] = { weekNumber: n, title, summary: "", guideBlocks: [], materials: [], exercises: [], checklist: [] };
  }
  for (const [uid, name] of Object.entries(NAMES)) seed[`users/${uid}`] = account(uid, name);
  // Week 1: both check-ins closed on the night after their session, six answers between them.
  seed[`surveys/${CI.tue1}`] = checkInDoc(TUESDAYS, "Spring Tuesdays", 1, new Date("2027-02-09T18:00:00Z"), new Date("2027-02-10T23:00:00Z"));
  seed[`surveys/${CI.thu1}`] = checkInDoc(THURSDAYS, "Spring Thursdays", 1, new Date("2027-02-11T18:00:00Z"), new Date("2027-02-12T23:00:00Z"));
  let at = new Date("2027-02-09T20:05:00Z").getTime();
  let i = 0;
  for (const [surveyId, groupId] of [[CI.tue1, TUESDAYS], [CI.thu1, THURSDAYS]]) {
    for (const uid of ANSWERED[groupId]) {
      answer(seed, surveyId, uid, new Date(at), {
        useful: [5, 4, 4, 3, 5, 2][i],
        confident: [4, 3, 5, 2, 4, 1][i],
        most: SAID.most[i % 3],
        better: i < 3 ? SAID.better[i] : "",
        unclear: [["part-a"], ["o_ci_nothing"], ["part-a", "part-b"], ["o_ci_else"], ["o_ci_nothing"], ["part-b"]][i],
        reading: ["o_ci_read_all", "o_ci_read_most", "o_ci_read_some", "o_ci_read_most", "o_ci_read_none", "o_ci_read_all"][i],
      });
      at += 60 * 60 * 1000;
      i += 1;
    }
    if (groupId === TUESDAYS) at = new Date("2027-02-11T20:05:00Z").getTime();
  }
  seed[`checkInWeeks/${SPRING}__w01`] = { runId: SPRING, weekNumber: 1, surveyIds: [CI.tue1, CI.thu1].sort(), frozenAt: WEEK_ONE_FIXED };
  // Week 2: Tuesday's check-in is open, answered once.
  seed[`surveys/${CI.tue2}`] = checkInDoc(TUESDAYS, "Spring Tuesdays", 2, new Date("2027-02-16T18:00:00Z"), new Date("2027-02-17T23:00:00Z"));
  answer(seed, CI.tue2, "mo", new Date("2027-02-16T20:10:00Z"), { useful: 5, confident: 5, most: SAID.openWeek, better: SAID.openWeek, unclear: ["o_ci_nothing"], reading: "o_ci_read_all" });
  // Fern's report on week 1, in two parts, wanting a hand; Kai's not in.
  seed[`courseSessionReports/${SPRING}__${TUESDAYS}__w01__fern`] = twoPartReport({
    groupId: TUESDAYS,
    writerUid: "fern",
    week: 1,
    sentAt: new Date("2027-02-09T21:30:00Z"),
    howWord: "well",
    forLead: SAID.forLead,
    wantsHand: true,
    handNote: SAID.hand,
    mentions: [{ uid: "mo", notRead: true, stoodOut: false, committee: false, note: SAID.mention }],
  });
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(feedbackSeed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const at = (over = {}) => ({ roundId: TERM, programmeId: INTAKE, ...over });
/** The text of the element with `aria-label` or the tag given, from a drawn page. */
const navOf = (html, label) => {
  const nav = new RegExp(`<nav[^>]*aria-label="${label}"[^>]*>(.*?)</nav>`, "s").exec(html);
  assert.ok(nav, `no ${label}`);
  return nav[1];
};
const linksIn = (html) => [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map((match) => ({ href: match[1].replaceAll("&amp;", "&"), html: match[0], text: match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() }));

// ---------------------------------------------------------------------------
// 1. The frame
// ---------------------------------------------------------------------------

describe("1. the frame: who opens the tab, its three views and its line of weeks", () => {
  for (const [view, label] of [["participants", "From participants"], ["facilitators", "From facilitators"]]) {
    test(`${label}: open for the intake's lead and an admin, its reviewer told it is theirs, everybody else as on any intake page`, async () => {
      const before = everything();
      for (const [who, what] of PERSONAS) {
        const page = await draw(who, PAGES[view], at());
        if (who === "zach" || who === "tess") {
          assert.equal(page.to, null, what);
          assert.ok(page.text.includes(label) && page.text.includes("Week 1"), `${what}: ${page.text}`);
          assert.ok(!page.text.includes("There is no programme here"), what);
        } else if (who === "lloyd") {
          assert.ok(page.text.includes(FEEDBACK_REFUSAL.title), `${what}: ${page.text}`);
          assert.ok(!page.text.includes("Week 1"), what);
        } else if (who === "nadia" || who === "claudia") {
          assert.match(page.text, /There is no programme here/, what);
        } else {
          // The intake's facilitators, its people and everybody named on nothing: sent away before anything is read.
          assert.equal(page.to, "/dashboard", what);
        }
      }
      assert.equal(everything(), before, "drawing the view wrote something");
    });
  }

  test("a programme of a combined form has no Feedback tab, for its lead and an admin, and its Surveys tab opens its Overview as before", async () => {
    for (const who of ["claudia", "zach"]) {
      for (const Page of [PAGES.participants, PAGES.facilitators]) {
        const page = await draw(who, Page, { roundId: ROUND, programmeId: AGI });
        assert.match(page.text, /There is no programme here/, who);
      }
      const surveys = await draw(who, PAGES.surveys, { roundId: ROUND, programmeId: AGI });
      assert.equal(surveys.to, null, who);
      assert.ok(!surveys.text.includes("There is no programme here"), who);
    }
  });

  test("a view-as session finds the admin area closed: the tab's pages are under the admin tree, whose layout draws a notice in their place", () => {
    const layout = readFileSync(join(REPO_ROOT, "src", "app", "(app)", "admin", "layout.tsx"), "utf8");
    const closedAt = layout.indexOf("if (viewingAs) {");
    assert.ok(closedAt !== -1 && closedAt < layout.lastIndexOf("{children}"));
    assert.ok(w.TABS.startsWith(join("app", "(app)", "admin")));
  });

  test("the line of weeks: a tile a week with a session, each a link to its week, its counts, This week and Opens; the newest fixed week open", async () => {
    for (const who of ["tess", "zach"]) {
      for (const [view, path] of [["participants", `${INTAKE_PATH}/feedback`], ["facilitators", `${INTAKE_PATH}/feedback/facilitators`]]) {
        const page = await draw(who, PAGES[view], at());
        const tiles = linksIn(navOf(page.html, "Weeks"));
        assert.deepEqual(tiles.map((tile) => tile.href), [1, 2, 3].map((n) => `${path}?week=${n}`), `${who}, ${view}`);
        // Week 1 is fixed: six of the six people asked answered, and one of its two groups' reports is in.
        assert.match(tiles[0].text, /Week 1 .*6 of 6 answered .*1 of 2 reports in/, tiles[0].text);
        // Week 2 is under way: nothing of its check-in is read, not even how many have answered.
        assert.match(tiles[1].text, /Week 2 .*This week/, tiles[1].text);
        assert.match(tiles[1].text, /0 of 2 reports in/, tiles[1].text);
        assert.ok(!/answered/.test(tiles[1].text), tiles[1].text);
        // Week 3 has not begun: the day of its first session.
        assert.match(tiles[2].text, /Week 3 Opens Tue 23 Feb$/, tiles[2].text);
        // Week 4 has no session, so no tile; the newest fixed week is open.
        assert.ok(!page.text.includes("Week 4"), `${who}, ${view}`);
        assert.ok(tiles[0].html.includes('aria-current="page"') && !tiles[1].html.includes("aria-current"), `${who}, ${view}`);
        assert.ok(page.text.includes("Week 1 · Forecasts and their makers"), page.text);
        // The answer to week 2's open check-in is never handed over.
        assert.ok(!page.html.includes(SAID.openWeek), `${who}, ${view}`);
        // The switch: each view its own address, the chosen week carried across; The whole course leads to Before for now.
        assert.deepEqual(
          linksIn(navOf(page.html, "Feedback views")).map((link) => link.href),
          [`${INTAKE_PATH}/feedback?week=1`, `${INTAKE_PATH}/feedback/facilitators?week=1`, `${INTAKE_PATH}/surveys/before`],
        );
        // A week asked for by its number is opened; one that has no tile is not.
        const second = await draw(who, PAGES[view], at(), { searchParams: { week: "2" } });
        assert.ok(linksIn(navOf(second.html, "Weeks"))[1].html.includes('aria-current="page"'), `${who}, ${view}: week 2`);
        assert.ok(second.text.includes("Week 2 · Reading a case"), second.text);
        for (const asked of ["4", "9", "0", "two"]) {
          const other = await draw(who, PAGES[view], at(), { searchParams: { week: asked } });
          assert.ok(linksIn(navOf(other.html, "Weeks"))[0].html.includes('aria-current="page"'), `${who}, ${view}: ?week=${asked}`);
        }
      }
    }
  });

  test("an intake's Surveys address forwards to Feedback, whose tab takes Surveys' place on the bar", async () => {
    for (const who of ["tess", "zach"]) assert.equal((await draw(who, PAGES.surveys, at())).to, `${INTAKE_PATH}/feedback`, who);
    const tabs = await loadTs(join("features", "applications", "editor", "programmeTabList.ts"));
    const bar = tabs.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: true, groups: 2, weeks: 3 });
    assert.ok(bar.some((tab) => tab.segment === "feedback" && tab.label === "Feedback"));
    assert.ok(!bar.some((tab) => tab.segment === "surveys"));
    assert.equal(PROGRAMME_PATH.includes(INTAKE), false);
  });
});
