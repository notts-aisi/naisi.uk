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
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AGI, INTAKE, INTAKE_PATH, PERSONAS, PROGRAMME_PATH, ROUND, RUN, SPRING, TERM, THURSDAYS, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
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

/** Take a document away, as the store's own delete does. */
const remove = async (path) => {
  const [collection, id] = path.split("/");
  await world.db.collection(collection).doc(id).delete();
};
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

// ---------------------------------------------------------------------------
// 2. From participants
// ---------------------------------------------------------------------------

/** Every answerer's account id and name, which nothing drawn for either reader may carry. */
function assertNamesNobody(page, label) {
  const served = `${page.html}\n${JSON.stringify(page.element, (key, value) => (typeof value === "function" ? undefined : value))}`;
  for (const uid of Object.values(ANSWERED).flat()) {
    assert.ok(!served.includes(`"${uid}"`) && !new RegExp(`\\b${uid}\\b`).test(page.text), `${label}: ${uid}'s account id`);
    const name = world.db.read(`users/${uid}`)?.displayName ?? "";
    assert.ok(name.includes(" "), `${label}: no account for ${uid} to scan for`);
    assert.ok(!served.includes(name) && !served.includes(name.split(" ")[0] + " "), `${label}: ${name}`);
  }
}

describe("2. From participants: a fixed week as totals and comments, one set of floors, never a name", () => {
  test("the week's choice questions as bars with numbers and their summary lines, its line and the way to its reports, for the lead and an admin alike", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.participants, at());
      const text = page.text;
      assert.ok(text.includes("6 of the 6 people asked answered the check-in. Whoever runs a session isn’t asked. It closed on Fri 12 Feb."), text);
      for (const line of [
        "How useful was today’s session? 4 of 6 chose 4 or 5 5 · Very 2 4 2 3 1 2 1 1 · Not at all 0",
        "How confident do you feel about this week’s topic now? 3 of 6 chose 4 or 5 5 · Could explain it 1 4 2 3 1 2 1 1 · Lost 1",
        "How much of this week’s reading did you do before the session? 4 of 6 did most or all of it All 2 Most 2 Some 1 None 1",
        "Was anything unclear? People could choose more than one section 1 · Reading the forecasts 2 2 · The case in pairs 2 Something else 1 Nothing was unclear 2",
      ]) {
        assert.ok(text.includes(line), `${who}: ${line}\n${text}`);
      }
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/feedback/facilitators\\?week=1"[^>]*>Read the report<`), who);
      // The comments, every group's together, in the order of their words.
      assert.ok(text.includes("In their words 9"), text);
      for (const said of [...SAID.most, ...SAID.better]) assert.ok(text.includes(`“${said}”`), `${who}: ${said}`);
      assert.ok(text.includes("Totals show from 3 answers and comments from 5. Comments are in alphabetical order, never the order they came in. Only NAISI’s admins can see who said what. Facilitators never see this page."));
      assertNamesNobody(page, who);
      assert.ok(!page.html.includes(SAID.openWeek) && !page.html.includes(SAID.mention), who);
    }
  });

  test("the comments are listed by their words, question by question", async () => {
    const page = await draw("tess", PAGES.participants, at());
    const section = (title) => {
      const at = page.html.indexOf(`>${title}</h4>`);
      assert.ok(at !== -1, title);
      const end = page.html.indexOf("</ul>", at);
      return [...page.html.slice(at, end).matchAll(/“([^”]+)”/g)].map((match) => match[1]);
    };
    assert.deepEqual(section("What could have gone better?"), [...SAID.better].sort((a, b) => a.localeCompare(b, "en-GB")));
    assert.deepEqual(section("What was the most useful thing?"), [...SAID.most, ...SAID.most].sort((a, b) => a.localeCompare(b, "en-GB")));
  });

  test("the comments card is keyed by its week, a key of its own among what the week draws, so a press of another week starts it on All; its filter shows only the new while there are any", async () => {
    const ParticipantsWeek = (await loadTs(join("features", "applications", "feedback", "ParticipantsWeek.tsx"))).default;
    const { participantsPage: weekPage } = await loadTs(join("lib", "surveys", "feedbackTab", "pages.ts"));
    const { openFeedbackTab: open } = await loadTs(join("lib", "surveys", "feedbackTab", "frame.ts"));
    for (const who of ["tess", "zach"]) {
      const user = w.sessionFor(who);
      const { week } = await weekPage(world.db, await open(world.db, user, TERM, INTAKE, NOW), user, 1);
      assert.ok(week?.comments, who);
      for (const weekNumber of [1, 2, 7]) {
        const drawn = ParticipantsWeek({ heading: null, week: { ...week, weekNumber } });
        const siblings = [drawn.props.children].flat(Infinity).filter((child) => child && typeof child === "object" && "type" in child);
        const cards = siblings.filter((child) => child.type?.name === "CommentsCard");
        assert.equal(cards.length, 1, `${who}, week ${weekNumber}`);
        assert.equal(cards[0].key, `week-${weekNumber}`, `${who}, week ${weekNumber}`);
        const keys = siblings.map((child) => child.key).filter((key) => key !== null && key !== undefined);
        assert.equal(new Set(keys).size, keys.length, `${who}, week ${weekNumber}: two of the week's children share a key`);
      }
    }
    // The filter applies only while the card has something new, and its switch is drawn only then.
    const card = readFileSync(join(REPO_ROOT, "src", "features", "applications", "feedback", "CommentsCard.tsx"), "utf8");
    assert.match(card, /const newOnly = onlyNew && fresh > 0;/);
    assert.match(card, /\(newOnly \? question\.comments\.filter\(\(comment\) => comment\.isNew\) : question\.comments\)/);
    assert.match(card, /\{fresh > 0 && \(/);
  });

  test("an admin alone has each group's check-in one press away; the lead never has it", async () => {
    const admin = await draw("zach", PAGES.participants, at());
    assert.ok(admin.text.includes("Each group’s check-in"), admin.text);
    for (const id of [CI.tue1, CI.thu1]) assert.ok(admin.html.includes(`href="/admin/surveys/${id}/results"`), id);
    assert.ok(admin.text.includes("Spring Tuesdays · 3 of 3") && admin.text.includes("Spring Thursdays · 3 of 3"), admin.text);
    // Week 2's open check-in is reached from here too, with nothing of its answers.
    const second = await draw("zach", PAGES.participants, at(), { searchParams: { week: "2" } });
    assert.ok(second.html.includes(`href="/admin/surveys/${CI.tue2}/results"`));
    assert.ok(!/Spring Tuesdays · \d+ of/.test(second.text), second.text);
    const lead = await draw("tess", PAGES.participants, at());
    assert.ok(!lead.text.includes("Each group’s check-in") && !lead.html.includes("/admin/surveys/"), lead.text);
  });

  test("a week not fixed shows nothing of its check-in, for an admin too; below three answers only how many answered; below five no comments", async () => {
    for (const who of ["tess", "zach"]) {
      const second = await draw(who, PAGES.participants, at(), { searchParams: { week: "2" } });
      assert.ok(second.text.includes("No check-in for this week yet."), second.text);
      assert.ok(!second.html.includes(SAID.openWeek) && !second.text.includes("chose 4 or 5"), who);
    }
    // Take week 1 down to four answers: totals, no comments; then to two: the count alone.
    for (const uid of ["lena", "bram"]) await remove(`surveyAnswers/${CI.thu1}__${uid}`);
    for (const who of ["tess", "zach"]) {
      const four = await draw(who, PAGES.participants, at());
      assert.ok(four.text.includes("4 of the 6 people asked answered") && four.text.includes("chose 4 or 5"), four.text);
      assert.ok(!four.text.includes("In their words") && !four.text.includes("“"), four.text);
    }
    for (const uid of ["gwen", "orla"]) await remove(`surveyAnswers/${CI.tue1}__${uid}`);
    for (const who of ["tess", "zach"]) {
      const two = await draw(who, PAGES.participants, at());
      assert.ok(two.text.includes("2 of the 6 people asked answered"), two.text);
      assert.ok(!two.text.includes("chose 4 or 5") && !two.text.includes("In their words"), two.text);
    }
  });

  test("New since you last looked: one rule for the lead and an admin, a week's comments new, all of them, when the week was fixed after the reader's last look; never from when one answer came", async () => {
    // Never looked: the week is new, and so are all nine of its comments, for either reader.
    for (const who of ["zach", "tess"]) {
      const page = await draw(who, PAGES.participants, at());
      assert.match(linksIn(navOf(page.html, "Weeks"))[0].text, /Week 1 9 new/, who);
      assert.ok(page.text.includes("New since you last looked 9"), `${who}: ${page.text}`);
      assert.equal((page.html.match(/>New</g) ?? []).length, 9 * 2, `${who}: each comment marked, on the laptop's list and the phone's`);
    }
    // CHANGED ON PURPOSE (Fri 1 Jan 2027): a look between Tuesday's answers and Thursday's, before the week was fixed.
    // Was: the admin was told "Week 1 3 new" and "New since you last looked 3" (the three comments sent after the
    // look), and the lead "Week 1 New" with no comment marked. Now the week was fixed after that look, so all nine
    // of its comments are new to both, and nothing is counted from when one answer came.
    const between = new Date("2027-02-10T12:00:00Z");
    for (const uid of ["zach", "tess"]) {
      world.db.seed(`courseLookedAt/${SPRING}__${uid}`, { runId: SPRING, uid, feedback: { participants: between }, updatedAt: between });
    }
    for (const who of ["zach", "tess"]) {
      const later = await draw(who, PAGES.participants, at());
      assert.match(linksIn(navOf(later.html, "Weeks"))[0].text, /Week 1 9 new/, who);
      assert.ok(later.text.includes("New since you last looked 9"), `${who}: ${later.text}`);
      assert.equal((later.html.match(/>New</g) ?? []).length, 9 * 2, `${who}: every comment marked, on the laptop's list and the phone's`);
    }
    // Looked after the week was fixed: nothing is new for either, even with one answer's own time moved past the look.
    const after = new Date("2027-02-13T09:00:00Z");
    for (const uid of ["zach", "tess"]) world.db.seed(`courseLookedAt/${SPRING}__${uid}`, { runId: SPRING, uid, feedback: { participants: after }, updatedAt: after });
    world.db.poke(`surveyAnswers/${CI.thu1}__bram`, { sentAt: new Date("2027-02-14T09:00:00Z") });
    for (const who of ["zach", "tess"]) {
      const page = await draw(who, PAGES.participants, at());
      assert.ok(!/\bnew\b|>New</i.test(navOf(page.html, "Weeks")), `${who}: ${navOf(page.html, "Weeks")}`);
      assert.ok(!page.text.includes("New since you last looked") && !/>New</.test(page.html.slice(page.html.indexOf("In their words"))), who);
    }
    // Another reader's record is never read for this one.
    await remove(`courseLookedAt/${SPRING}__zach`);
    assert.match(linksIn(navOf((await draw("zach", PAGES.participants, at())).html, "Weeks"))[0].text, /Week 1 9 new/);
  });
});

// ---------------------------------------------------------------------------
// 3. From facilitators
// ---------------------------------------------------------------------------

describe("3. From facilitators: a card a report, part two alone, then the groups with none in", () => {
  test("the report in two parts: who, which group and when, Wants a hand and New, its three answers; never its notes about people", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.facilitators, at());
      const text = page.text;
      assert.ok(text.includes("1 of 2 reports are in. 1 facilitator wants a hand."), text);
      assert.ok(text.includes("Fern Adler Spring Tuesdays · Sent Tue 9 Feb, 9:30pm Wants a hand New"), text);
      assert.ok(text.includes("How did it go? Well"), text);
      assert.ok(text.includes(`Anything Tess should know? “${SAID.forLead}”`), text);
      assert.ok(text.includes(`Do you want a hand with anything? “${SAID.hand}”`), text);
      // Part one is never drawn here, nor anything of a check-in.
      assert.ok(!page.html.includes(SAID.mention) && !text.includes("Hadn’t done the reading") && !text.includes("Mo Lindgren"), who);
      assert.ok(!page.html.includes(SAID.most[0]), who);
      // The group whose session met with no report in, by its facilitator.
      assert.ok(text.includes("Kai Robertson Spring Thursdays · Met on Thu 11 Feb, 6pm. Not in yet"), text);
      assert.ok(text.includes("Only the lead and admins read these."), text);
      assert.ok(!text.includes("Follow up") && !text.includes("Remind"), "the presses are not on the cards yet");
      assert.match(linksIn(navOf(page.html, "Weeks"))[0].text, /Week 1 1 new/);
    }
  });

  test("the order: wants a hand, new, the rest by group, then not in; an older report of the eight questions draws today's card", async () => {
    // Kai's report on week 1, an older one of the eight questions, sent after the lead last looked; Fern's before it.
    world.db.seed(`courseSessionReports/${SPRING}__${THURSDAYS}__w01__kai`, {
      runId: SPRING,
      groupId: THURSDAYS,
      sessionKey: "w01",
      weekNumber: 1,
      occurrence: 1,
      writerUid: "kai",
      answers: { how: 4, wentWell: "The timeline exercise landed.", didnt: "", unclear: [], engaged: [], notRead: [], needsHand: [], forLead: "" },
      parts: [],
      coveringFor: [],
      sentAt: new Date("2027-02-11T21:00:00Z"),
      updatedAt: new Date("2027-02-11T21:00:00Z"),
    });
    const looked = new Date("2027-02-10T09:00:00Z");
    world.db.seed(`courseLookedAt/${SPRING}__tess`, { runId: SPRING, uid: "tess", feedback: { facilitators: looked }, updatedAt: looked });
    // Fern's no longer wants a hand: Kai's (new) comes first, then Fern's.
    world.db.poke(`courseSessionReports/${SPRING}__${TUESDAYS}__w01__fern`, { answers: { how: null, forLead: SAID.forLead, howWord: "mixed", wantsHand: false, handNote: "", mentions: [] } });
    const page = await draw("tess", PAGES.facilitators, at());
    const text = page.text;
    assert.ok(text.indexOf("Kai Robertson") < text.indexOf("Fern Adler"), text);
    assert.ok(text.includes("The timeline exercise landed."), "today's card for the eight questions");
    assert.ok(text.includes("Do you want a hand with anything? No, all fine."), text);
    assert.ok(text.includes("2 of 2 reports are in.") && !text.includes("Not in yet"), text);
    assert.match(linksIn(navOf(page.html, "Weeks"))[0].text, /Week 1 1 new/);
  });

  test("Not in yet counts from a session's end, and a report answers for its own session: a group that meets twice with one report in still shows its other session, and the week's line counts sessions too", async () => {
    // Tuesday of week 2 runs 6pm to 8pm: while it is under way nothing is said of its report; once it has ended it is not in.
    mock.timers.setTime(new Date("2027-02-16T19:00:00Z").getTime());
    const during = await draw("tess", PAGES.facilitators, at(), { searchParams: { week: "2" } });
    assert.ok(!during.text.includes("Not in yet") && during.text.includes("Nothing from this week yet."), during.text);
    mock.timers.setTime(new Date("2027-02-16T20:00:00Z").getTime());
    const ended = await draw("tess", PAGES.facilitators, at(), { searchParams: { week: "2" } });
    assert.ok(ended.text.includes("Fern Adler Spring Tuesdays · Met on Tue 16 Feb, 6pm. Not in yet"), ended.text);
    mock.timers.setTime(NOW.getTime());
    // A group that meets twice in a week (a second slot, as `resolveSessions` gives it; no stored group holds one
    // yet): Spring Tuesdays also meets on Thursday of week 1, and Fern's one report is on Tuesday's session.
    const { openFeedbackTab: open } = await loadTs(join("lib", "surveys", "feedbackTab", "frame.ts"));
    const { facilitatorsWeekOf, readWeekReports } = await loadTs(join("lib", "surveys", "feedbackTab", "facilitators.ts"));
    const { sessionKey } = await loadTs(join("lib", "firestore", "courses.ts"));
    const FacilitatorsWeek = (await loadTs(join("features", "applications", "feedback", "FacilitatorsWeek.tsx"))).default;
    const user = w.sessionFor("tess");
    const opened = await open(world.db, user, TERM, INTAKE, NOW);
    const week = opened.source.weeks.find((each) => each.weekNumber === 1);
    const second = { groupId: TUESDAYS, groupName: "Spring Tuesdays", sessionKey: sessionKey(1, 2), startsAt: new Date("2027-02-11T18:00:00Z"), endsAt: new Date("2027-02-11T20:00:00Z") };
    week.sessions = [...week.sessions, second].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.groupName.localeCompare(b.groupName));
    const reports = await readWeekReports(world.db, opened.runId, user);
    const view = await facilitatorsWeekOf(world.db, opened.source, week, { roundId: TERM, programmeId: INTAKE, reports, viewer: user, lastLook: null, now: NOW });
    assert.deepEqual(
      view.notIn.map((card) => [card.groupId, card.sessionKey, card.met]),
      // In the week's order: by when each session starts, then by group.
      [
        [THURSDAYS, sessionKey(1, 1), "Spring Thursdays · Met on Thu 11 Feb, 6pm."],
        [TUESDAYS, sessionKey(1, 2), "Spring Tuesdays · Met on Thu 11 Feb, 6pm."],
      ],
    );
    assert.equal(view.cards.length, 1, "Fern's report, on Tuesday's session");
    // The week's line counts the same sessions as Not in yet: three meet, one has its report in (by group it would say 1 of 2).
    assert.deepEqual(view.counts, { in: 1, of: 3 });
    assert.match(view.line, /^1 of 3 reports are in\./);
    // Each card its own key, a group's two sessions apart.
    const drawn = FacilitatorsWeek({ heading: null, week: view });
    const notInKeys = [drawn.props.children].flat(Infinity).filter((child) => child?.type?.name === "NotIn").map((child) => child.key);
    assert.deepEqual(notInKeys, [`${THURSDAYS}__${sessionKey(1, 1)}`, `${TUESDAYS}__${sessionKey(1, 2)}`]);
  });

  test("a week with nothing yet says so; a group that has not met yet is not counted as not in", async () => {
    const page = await draw("tess", PAGES.facilitators, at(), { searchParams: { week: "3" } });
    assert.ok(page.text.includes("Nothing from this week yet."), page.text);
    const second = await draw("tess", PAGES.facilitators, at(), { searchParams: { week: "2" } });
    // Tuesday's session met with no report; Thursday's has not met.
    assert.ok(second.text.includes("Fern Adler Spring Tuesdays · Met on Tue 16 Feb, 6pm. Not in yet") && !second.text.includes("Kai Robertson"), second.text);
  });
});

// ---------------------------------------------------------------------------
// 4. New since you last looked: the record, its beacon, and what takes it away
// ---------------------------------------------------------------------------

const lookedAt = await w.courseRoute("runs", "[runId]", "looked-at");
const store = await loadTs(join("lib", "firestore", "courseLookedAt.ts"));
const look = (who, body, { viewAs = false, runId = SPRING } = {}) => w.call(who, lookedAt.POST, { runId }, { body, course: true, viewAs });
/** The body a beacon sends: the view, and the moment of the draw it was handed (by default, now). */
const left = (view, drawnAt = Date.now()) => ({ view, drawnAt });
/** The one beacon a drawn page holds: its props. */
function beaconOf(element) {
  const found = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (node.type?.name === "LookedAtBeacon") found.push(node.props);
    visit(node.props?.children);
  };
  visit(element);
  assert.equal(found.length, 1, `beacons: ${JSON.stringify(found)}`);
  return found[0];
}
const { lookedAtWatch: watchOf } = await loadTs(join("features", "applications", "feedback", "lookedAtWatch.ts"));

/** A page the beacon's watch can be driven on: its visibility, its two events and a turn of the timer. */
function fakePage(visible) {
  const handlers = { visibilitychange: new Set(), pagehide: new Set() };
  const timers = new Map();
  let next = 1;
  const page = {
    visible,
    env: {
      visible: () => page.visible,
      on: (event, handler) => handlers[event].add(handler),
      off: (event, handler) => handlers[event].delete(handler),
      later: (task) => {
        timers.set(next, task);
        return next++;
      },
      cancel: (timer) => timers.delete(timer),
    },
    show: () => {
      page.visible = true;
      for (const handler of [...handlers.visibilitychange]) handler();
    },
    hide: () => {
      page.visible = false;
      for (const handler of [...handlers.visibilitychange]) handler();
    },
    pagehide: () => {
      for (const handler of [...handlers.pagehide]) handler();
    },
    turn: () => {
      const due = [...timers.values()];
      timers.clear();
      for (const task of due) task();
    },
    listening: () => handlers.visibilitychange.size + handlers.pagehide.size,
  };
  return page;
}

/** Where each beacon sits in a drawn page: every element from the page's root to it, with its key, and each child's place. */
function beaconPlaces(element) {
  const nameOf = (type) => (typeof type === "string" ? type : (type?.name ?? String(type)));
  const places = [];
  const visit = (node, trail) => {
    if (Array.isArray(node)) return node.forEach((child, index) => visit(child, [...trail, `[${index}]`]));
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const here = [...trail, `${nameOf(node.type)}${node.key === null || node.key === undefined ? "" : `#${node.key}`}`];
    if (nameOf(node.type) === "LookedAtBeacon") places.push(here.join(" > "));
    visit(node.props?.children, here);
  };
  visit(element, []);
  return places;
}

describe("4. the record of when a reader last looked, and its beacon", () => {
  test("the beacon writes the caller's own record of the view they looked at, as of the draw it carries, for the intake's lead and an admin alone; everybody else is refused and nothing is written", async () => {
    for (const [who, what] of PERSONAS) {
      const before = everything();
      const answer = await look(who, left("participants", NOW.getTime()));
      if (who === "zach" || who === "tess") {
        assert.equal(answer.status, 200, `${what}: ${JSON.stringify(answer.body)}`);
        assert.deepEqual(answer.body, { ok: true });
        const record = world.db.read(`courseLookedAt/${SPRING}__${who}`);
        assert.equal(record.runId, SPRING);
        assert.equal(record.uid, who);
        assert.equal(new Date(record.feedback.participants).getTime(), NOW.getTime(), what);
        assert.equal(record.feedback.facilitators, undefined, what);
      } else {
        assert.equal(answer.status, who === null ? 401 : 404, `${what}: ${JSON.stringify(answer.body)}`);
        assert.equal(everything(), before, `${what} wrote something`);
      }
    }
    // A second view is kept beside the first; nobody else's record moves.
    mock.timers.setTime(NOW.getTime() + 60 * 60 * 1000);
    assert.equal((await look("tess", left("facilitators"))).status, 200);
    const tess = world.db.read(`courseLookedAt/${SPRING}__tess`);
    assert.equal(new Date(tess.feedback.participants).getTime(), NOW.getTime());
    assert.equal(new Date(tess.feedback.facilitators).getTime(), NOW.getTime() + 60 * 60 * 1000);
    assert.equal(new Date(world.db.read(`courseLookedAt/${SPRING}__zach`).feedback.participants).getTime(), NOW.getTime());
  });

  test("a view-as session is refused first, whoever it views as, and writes nothing", async () => {
    for (const who of ["tess", "zach"]) {
      const before = everything();
      const answer = await look(who, left("participants"), { viewAs: true });
      assert.equal(answer.status, 403, who);
      assert.equal(everything(), before, who);
    }
  });

  test("the body is read before anything else: no view, or a view that is not one of the three, is a 400", async () => {
    for (const body of [{}, { view: "everything" }, { view: 3 }, [], left("everything"), { drawnAt: NOW.getTime() }]) {
      const before = everything();
      assert.equal((await look("tess", body)).status, 400, JSON.stringify(body));
      assert.equal(everything(), before);
    }
  });

  test("a run no intake names, a combined form's run, and the lead of another course: the same 404, nothing written", async () => {
    const before = everything();
    for (const [who, runId] of [["claudia", RUN.agi], ["zach", RUN.agi], ["nadia", SPRING], ["tess", "nothing-here__run00099"], ["tess", "a/b"]]) {
      assert.equal((await look(who, left("participants"), { runId })).status, 404, `${who}, ${runId}`);
    }
    assert.equal(everything(), before);
  });

  test("the route has no GET, and the beacon is drawn on both views once the gate has answered, handed the moment of that draw; a refusal draws none", async () => {
    assert.equal(typeof lookedAt.GET, "undefined");
    for (const [Page, view] of [[PAGES.participants, "participants"], [PAGES.facilitators, "facilitators"]]) {
      const page = await draw("tess", Page, at());
      assert.deepEqual(beaconOf(page.element), { runId: SPRING, view, drawnAt: NOW.getTime() }, view);
      // Each draw makes its own moment: a press of a week an hour on hands the newer one.
      mock.timers.setTime(NOW.getTime() + 60 * 60 * 1000);
      const pressed = await draw("tess", Page, at(), { searchParams: { week: "2" } });
      assert.equal(beaconOf(pressed.element).drawnAt, NOW.getTime() + 60 * 60 * 1000, view);
      mock.timers.setTime(NOW.getTime());
      const refused = await draw("lloyd", Page, at());
      assert.ok(!JSON.stringify(refused.element ?? {}).includes("LookedAtBeacon"), view);
    }
  });

  test("the look is posted when the reader leaves the view, once for each mount, and never for a view that was not in front of its reader", () => {
    const run = (visible, steps) => {
      const page = fakePage(visible);
      const mount = watchOf(page.env);
      let posts = 0;
      let cleanUp = null;
      for (const step of steps) {
        if (step === "mount") cleanUp = mount(() => (posts += 1));
        else if (step === "unmount") cleanUp();
        else page[step]();
      }
      return { posts, listening: page.listening() };
    };
    // Shown, and the reader opens week after week: the beacon stays mounted, so nothing is posted.
    assert.deepEqual(run(true, ["mount", "turn", "turn"]), { posts: 0, listening: 2 });
    // A move to another page or to the tab's other view: posted on the turn after the clean-up, and nothing left listening.
    assert.deepEqual(run(true, ["mount", "unmount"]), { posts: 0, listening: 0 });
    assert.deepEqual(run(true, ["mount", "unmount", "turn"]), { posts: 1, listening: 0 });
    // The browser tab going hidden is not leaving: nothing is posted, however often it is hidden and shown again.
    assert.deepEqual(run(true, ["mount", "hide"]), { posts: 0, listening: 2 });
    assert.deepEqual(run(true, ["mount", "hide", "show", "hide", "show", "turn"]), { posts: 0, listening: 2 });
    // Hidden, shown again, then left: the one post is the leaving's.
    assert.deepEqual(run(true, ["mount", "hide", "show", "unmount", "turn"]), { posts: 1, listening: 0 });
    // Hidden, then the page goes away: posted then, and once for the mount whatever follows.
    assert.deepEqual(run(true, ["mount", "hide", "show", "hide", "pagehide", "unmount", "turn"]), { posts: 1, listening: 0 });
    // The page goes away.
    assert.deepEqual(run(true, ["mount", "pagehide", "unmount", "turn"]), { posts: 1, listening: 0 });
    // A tab opened behind another and closed unseen marks nothing; once it is shown, leaving it does.
    assert.deepEqual(run(false, ["mount", "pagehide", "unmount", "turn"]), { posts: 0, listening: 0 });
    assert.deepEqual(run(false, ["mount", "show", "unmount", "turn"]), { posts: 1, listening: 0 });
    // React's development check (a clean-up and a mount at once) posts nothing; the real leaving posts once.
    assert.deepEqual(run(true, ["mount", "unmount", "mount", "turn"]), { posts: 0, listening: 2 });
    assert.deepEqual(run(true, ["mount", "unmount", "mount", "turn", "unmount", "turn"]), { posts: 1, listening: 0 });
    // Back to the view later: a new mount, and a new look when it is left again.
    assert.deepEqual(run(true, ["mount", "unmount", "turn", "mount", "unmount", "turn"]), { posts: 2, listening: 0 });
    // The beacon posts only through the watch: its one request is the post the watch is handed.
    const beacon = readFileSync(join(REPO_ROOT, "src", "features", "applications", "feedback", "LookedAtBeacon.tsx"), "utf8");
    assert.equal((beacon.match(/\bfetch\(/g) ?? []).length, 1);
    assert.ok(beacon.indexOf("return watch.current(() => {") !== -1 && beacon.indexOf("return watch.current(() => {") < beacon.indexOf("fetch("));
    // It posts the newest draw it was handed, never the moment of leaving, and a new draw's moment never remounts the watch.
    assert.ok(beacon.includes("body: JSON.stringify({ view, drawnAt: newest.current })"), "the body");
    assert.ok(beacon.includes("if (drawnAt > newest.current) newest.current = drawnAt;"), "the newest draw stands");
    assert.ok(beacon.includes("}, [runId, view]);") && !/\}, \[[^\]]*drawnAt[^\]]*\]\);\s*return null;/.test(beacon), "the watch's effect hangs on the run and the view alone");
    assert.ok(!/Date\.now\(|new Date\(/.test(beacon), "the beacon makes no moment of its own");
  });

  test("the beacon stays mounted across a change of week: the same element in the same place on every week, with no key on it or above it, and the week is never a part of the address's path", async () => {
    for (const [Page, view] of [[PAGES.participants, "participants"], [PAGES.facilitators, "facilitators"]]) {
      for (const who of ["tess", "zach"]) {
        const places = [];
        for (const week of [null, "1", "2", "3", "9"]) {
          const page = await draw(who, Page, at(), { searchParams: week === null ? {} : { week } });
          const found = beaconPlaces(page.element);
          assert.equal(found.length, 1, `${who}, ${view}, ?week=${week}: ${found.join(" | ")}`);
          places.push(found[0]);
        }
        assert.deepEqual(new Set(places).size, 1, `${who}, ${view}: ${places.join(" | ")}`);
        assert.equal(places[0], "FeedbackFrame > [0] > LookedAtBeacon", `${who}, ${view}`);
      }
    }
    // The week is a query value, never a folder of its own, so a press of a week is the same page segment.
    const feedbackDir = join(REPO_ROOT, "src", w.TABS, "feedback");
    const segments = (dir) => readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap((entry) => [entry.name, ...segments(join(dir, entry.name))]);
    assert.deepEqual(segments(feedbackDir).filter((name) => name.startsWith("[")), []);
  });

  test("drawing a view moves nothing: what is new on another week is drawn, week after week, until the look is posted, and not after", async () => {
    // From participants: week 1 is new to a reader who never looked, on whichever week the view is opened.
    for (const who of ["tess", "zach"]) {
      for (const week of [null, "2", "3", "1"]) {
        const page = await draw(who, PAGES.participants, at(), { searchParams: week === null ? {} : { week } });
        assert.match(linksIn(navOf(page.html, "Weeks"))[0].text, /Week 1 9 new/, `${who}, ?week=${week}`);
      }
      assert.ok((await draw(who, PAGES.participants, at(), { searchParams: { week: "1" } })).text.includes("New since you last looked 9"), who);
      assert.equal((await look(who, left("participants"))).status, 200);
      const after = await draw(who, PAGES.participants, at(), { searchParams: { week: "1" } });
      assert.ok(!/\bnew\b/i.test(navOf(after.html, "Weeks")) && !after.text.includes("New since you last looked"), `${who}: ${after.text}`);
    }
    // From facilitators: a report on week 2, which is not the week the view opens on.
    world.db.seed(`courseSessionReports/${SPRING}__${TUESDAYS}__w02__fern`, twoPartReport({
      groupId: TUESDAYS,
      writerUid: "fern",
      week: 2,
      sentAt: new Date("2027-02-16T21:00:00Z"),
      howWord: "mixed",
      forLead: SAID.forLead,
      wantsHand: false,
      handNote: "",
    }));
    for (const who of ["tess", "zach"]) {
      const opened = await draw(who, PAGES.facilitators, at());
      assert.match(linksIn(navOf(opened.html, "Weeks"))[1].text, /Week 2 .*1 new/, who);
      const second = await draw(who, PAGES.facilitators, at(), { searchParams: { week: "2" } });
      assert.ok(second.text.includes("Spring Tuesdays · Sent Tue 16 Feb, 9pm New"), `${who}: ${second.text}`);
      assert.match(linksIn(navOf(second.html, "Weeks"))[1].text, /Week 2 .*1 new/, who);
      assert.equal((await look(who, left("facilitators"))).status, 200);
      const after = await draw(who, PAGES.facilitators, at(), { searchParams: { week: "2" } });
      assert.ok(after.text.includes("Spring Tuesdays · Sent Tue 16 Feb, 9pm") && !after.text.includes("Sent Tue 16 Feb, 9pm New"), `${who}: ${after.text}`);
      assert.ok(!/\bnew\b/i.test(navOf(after.html, "Weeks")), `${who}: ${navOf(after.html, "Weeks")}`);
    }
  });

  test("the browser tab hidden and shown again is not leaving: a press of a week afterwards still draws that week's New, on both views; the leaving posts, and after it nothing is new", async () => {
    world.db.seed(`courseSessionReports/${SPRING}__${TUESDAYS}__w02__fern`, twoPartReport({
      groupId: TUESDAYS,
      writerUid: "fern",
      week: 2,
      sentAt: new Date("2027-02-16T21:00:00Z"),
      howWord: "mixed",
      forLead: SAID.forLead,
      wantsHand: false,
      handNote: "",
    }));
    const isNew = {
      participants: (page) => /Week 1 9 new/.test(linksIn(navOf(page.html, "Weeks"))[0].text) && page.text.includes("New since you last looked 9"),
      facilitators: (page) => page.text.includes("Spring Tuesdays · Sent Tue 16 Feb, 9pm New") && /Week 2 .*1 new/.test(linksIn(navOf(page.html, "Weeks"))[1].text),
    };
    for (const who of ["tess", "zach"]) {
      for (const [view, week, other] of [["participants", "1", "2"], ["facilitators", "2", "1"]]) {
        const page = fakePage(true);
        const posts = [];
        // Opened on another week; the beacon posts the moment of the newest draw it was handed.
        let drawnAt = beaconOf((await draw(who, PAGES[view], at(), { searchParams: { week: other } })).element).drawnAt;
        const cleanUp = watchOf(page.env)(() => posts.push(look(who, left(view, drawnAt))));
        page.hide();
        page.turn();
        page.show();
        assert.equal(posts.length, 0, `${who}, ${view}: hidden and shown again posted`);
        const pressed = await draw(who, PAGES[view], at(), { searchParams: { week } });
        drawnAt = beaconOf(pressed.element).drawnAt;
        assert.ok(isNew[view](pressed), `${who}, ${view}: ${pressed.text}`);
        cleanUp();
        page.turn();
        assert.equal(posts.length, 1, `${who}, ${view}: the leaving posts once`);
        assert.equal((await posts[0]).status, 200);
        const next = await draw(who, PAGES[view], at(), { searchParams: { week } });
        assert.ok(!isNew[view](next) && !/\bnew\b/i.test(navOf(next.html, "Weeks")), `${who}, ${view}: ${next.text}`);
      }
    }
  });

  test("the look is the moment of the view's last draw, not of the leaving: a report sent after the draw and before the leaving is new at the next visit", async () => {
    const minutes = (n) => NOW.getTime() + n * 60 * 1000;
    for (const who of ["tess", "zach"]) {
      await remove(`courseSessionReports/${SPRING}__${TUESDAYS}__w02__fern`);
      // Drawn at noon: week 2 has no report yet.
      const opened = await draw(who, PAGES.facilitators, at(), { searchParams: { week: "2" } });
      const { drawnAt } = beaconOf(opened.element);
      assert.equal(drawnAt, NOW.getTime());
      assert.ok(!opened.text.includes("Sent Wed 17 Feb"), opened.text);
      // Ten minutes on, a report arrives while the view stands open; ten more, the reader leaves.
      mock.timers.setTime(minutes(10));
      world.db.seed(`courseSessionReports/${SPRING}__${TUESDAYS}__w02__fern`, twoPartReport({
        groupId: TUESDAYS,
        writerUid: "fern",
        week: 2,
        sentAt: new Date(minutes(10)),
        howWord: "well",
        forLead: SAID.forLead,
        wantsHand: false,
        handNote: "",
      }));
      mock.timers.setTime(minutes(20));
      assert.equal((await look(who, left("facilitators", drawnAt))).status, 200);
      assert.equal(new Date(world.db.read(`courseLookedAt/${SPRING}__${who}`).feedback.facilitators).getTime(), drawnAt, `${who}: the draw's moment, not the leaving's`);
      // The next visit: the report was never drawn, so it is new.
      mock.timers.setTime(minutes(60));
      const next = await draw(who, PAGES.facilitators, at(), { searchParams: { week: "2" } });
      assert.ok(next.text.includes("Spring Tuesdays · Sent Wed 17 Feb, 12:10pm New"), `${who}: ${next.text}`);
      // The red case: a look as of the leaving (the route's own clock then) would have marked it seen.
      assert.equal((await look(who, left("facilitators", minutes(20)))).status, 200);
      const seen = await draw(who, PAGES.facilitators, at(), { searchParams: { week: "2" } });
      assert.ok(seen.text.includes("Spring Tuesdays · Sent Wed 17 Feb, 12:10pm") && !seen.text.includes("12:10pm New"), `${who}: ${seen.text}`);
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("a look never moves back: a post with an older moment than the one stored changes nothing, and a newer one moves it", async () => {
    const dayBefore = WEEK_ONE_FIXED.getTime() - 24 * 60 * 60 * 1000;
    for (const who of ["tess", "zach"]) {
      assert.equal((await look(who, left("participants", NOW.getTime()))).status, 200);
      assert.ok(!/\bnew\b/i.test(navOf((await draw(who, PAGES.participants, at())).html, "Weeks")), who);
      // An older draw's post (a second tab, a copy the router kept): the same answer, nothing written, week 1 still seen.
      const before = everything();
      const older = await look(who, left("participants", dayBefore));
      assert.equal(older.status, 200, who);
      assert.deepEqual(older.body, { ok: true });
      assert.equal(everything(), before, `${who}: an older moment moved the look`);
      assert.equal((await look(who, left("participants", NOW.getTime()))).status, 200);
      assert.equal(everything(), before, `${who}: the same moment again wrote something`);
      assert.ok(!/\bnew\b/i.test(navOf((await draw(who, PAGES.participants, at())).html, "Weeks")), `${who}: week 1 came back new`);
    }
    // The red case: the look moves forward, and on a record that held an older one the week is new until it does.
    world.db.seed(`courseLookedAt/${SPRING}__tess`, { runId: SPRING, uid: "tess", feedback: { participants: new Date(dayBefore), facilitators: NOW }, updatedAt: new Date(dayBefore) });
    assert.match(linksIn(navOf((await draw("tess", PAGES.participants, at())).html, "Weeks"))[0].text, /Week 1 9 new/);
    mock.timers.setTime(NOW.getTime() + 60 * 1000);
    assert.equal((await look("tess", left("participants", NOW.getTime() + 60 * 1000))).status, 200);
    const record = world.db.read(`courseLookedAt/${SPRING}__tess`);
    assert.equal(new Date(record.feedback.participants).getTime(), NOW.getTime() + 60 * 1000);
    assert.equal(new Date(record.feedback.facilitators).getTime(), NOW.getTime(), "the other view is left as it was");
    assert.equal(await store.markLookedAt(world.db, SPRING, "tess", "participants", new Date(dayBefore)), false);
    assert.equal(await store.markLookedAt(world.db, SPRING, "tess", "participants", new Date(NOW.getTime() + 2 * 60 * 1000)), true);
  });

  test("a time in the future, no time, or what is not a time is refused as a bad body and nothing is written; the moment of the clock itself is stored", async () => {
    for (const drawnAt of [NOW.getTime() + 1, NOW.getTime() + 24 * 60 * 60 * 1000]) {
      for (const who of ["tess", "zach"]) {
        const before = everything();
        const answer = await look(who, left("participants", drawnAt));
        assert.equal(answer.status, 400, `${who}, ${drawnAt}`);
        assert.deepEqual(answer.body, { error: "Say which view of Feedback was looked at." });
        assert.equal(everything(), before, `${who}: a time in the future was stored`);
      }
    }
    for (const body of [{ view: "participants" }, { view: "participants", drawnAt: null }, { view: "participants", drawnAt: NOW.toISOString() }, { view: "participants", drawnAt: String(NOW.getTime()) }, left("participants", NOW.getTime() + 0.5), left("participants", -1), left("participants", Number.MAX_SAFE_INTEGER + 2)]) {
      const before = everything();
      assert.equal((await look("tess", body)).status, 400, JSON.stringify(body));
      assert.equal(everything(), before, JSON.stringify(body));
    }
    // The red case: the clock's own moment, and one a little before it, are times no later than now.
    assert.equal((await look("tess", left("participants", NOW.getTime()))).status, 200);
    assert.equal(new Date(world.db.read(`courseLookedAt/${SPRING}__tess`).feedback.participants).getTime(), NOW.getTime());
    assert.equal(store.lookMomentOf(NOW.getTime() - 1, NOW).getTime(), NOW.getTime() - 1);
    assert.equal(store.lookMomentOf(NOW.getTime() + 1, NOW), null);
  });

  test("the record goes with its reader's account, and with the run's destroy; the rules shut it to every browser", async () => {
    for (const uid of ["tess", "zach"]) assert.equal((await look(uid, left("participants"))).status, 200);
    world.db.seed(`courseLookedAt/other-run__tess`, { runId: "other-run", uid: "tess", feedback: { participants: NOW }, updatedAt: NOW });
    assert.equal(await store.deleteCourseLookedAtOf(world.db, "tess"), 2);
    assert.equal(world.db.read(`courseLookedAt/${SPRING}__tess`), undefined);
    assert.equal(world.db.read(`courseLookedAt/other-run__tess`), undefined);
    assert.ok(world.db.read(`courseLookedAt/${SPRING}__zach`), "another reader's record stays");
    // Records that end exactly on a page have drained; a scan the pages run out on says so, and the cascade marks a partial failure.
    for (let i = 0; i < 200; i += 1) world.db.seed(`courseLookedAt/run${String(i).padStart(3, "0")}__lena`, { runId: `run${i}`, uid: "lena", feedback: { participants: NOW }, updatedAt: NOW });
    assert.equal(await store.deleteCourseLookedAtOf(world.db, "lena"), 200);
    assert.equal(world.db.paths().filter((path) => path.startsWith("courseLookedAt/") && path.endsWith("__lena")).length, 0);
    const fullPage = { empty: false, docs: Array.from({ length: 200 }, (_, i) => ({ ref: { id: `r${i}` } })) };
    const neverDrains = { collection: () => ({ where: () => ({ limit: () => ({ get: async () => fullPage }) }) }), batch: () => ({ delete() {}, commit: async () => {} }) };
    await assert.rejects(store.deleteCourseLookedAtOf(neverDrains, "tess"), /courseLookedAt did not drain after 50 pages/);
    const cascade = readFileSync(join(REPO_ROOT, "src", "lib", "firestore", "accountDeletion.ts"), "utf8").replace(/\s+/g, " ");
    assert.match(cascade, /try \{ await deleteCourseLookedAtOf\(db, uid\); \} catch \(err\) \{[^}]*partialFailure = true;/);
    const destroy = readFileSync(join(REPO_ROOT, "src", "lib", "firestore", "courseDeletion.ts"), "utf8");
    assert.match(destroy, /drainQuery\(db, COURSE_LOOKED_AT_COLLECTION, byRunId\(COURSE_LOOKED_AT_COLLECTION\), budget\)/);
    assert.match(readFileSync(join(REPO_ROOT, "firestore.rules"), "utf8"), /match \/courseLookedAt\/\{id\} \{\s*allow read, write: if false;\s*\}/);
  });
});

// ---------------------------------------------------------------------------
// 5. Home's Feedback card
// ---------------------------------------------------------------------------

const HomePage = await tabsPage("home", "page.tsx");

describe("5. Home's Feedback card", () => {
  test("the newest fixed week: its check-in count, its reports, who asked for a hand and one comment, for the lead and an admin; never a name", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, HomePage, at());
      const at0 = page.text.indexOf("Feedback Open feedback");
      assert.ok(at0 !== -1, page.text);
      const card = page.text.slice(at0, at0 + 400);
      assert.ok(card.includes("Week 1 check-in 6 of 6 answered"), card);
      assert.ok(card.includes("Facilitators’ reports 1 of 2 in"), card);
      assert.ok(card.includes("Asked for a hand 1 facilitator"), card);
      const first = [...SAID.most, ...SAID.better].sort((a, b) => a.localeCompare(b, "en-GB"))[0];
      assert.ok(card.includes(`“${first}” One of 9 comments this week. Only NAISI’s admins can see who said what.`), card);
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/feedback\\?week=1"[^>]*>Open feedback<`));
      // The home's People card names everybody on the course; the Feedback card names nobody who answered.
      const section = /<section[^>]*aria-labelledby="home-feedback"[^>]*>.*?<\/section>/s.exec(page.html)?.[0] ?? "";
      assert.ok(section.includes("Open feedback"), "the card's own section");
      for (const uid of Object.values(ANSWERED).flat()) {
        const name = world.db.read(`users/${uid}`)?.displayName ?? uid;
        assert.ok(!section.includes(name) && !section.includes(name.split(" ")[0]), `${who}, home: ${name}`);
      }
    }
  });

  test("below the comments floor the card has no comment; with no fixed week there is no card", async () => {
    for (const uid of ["lena", "bram"]) await remove(`surveyAnswers/${CI.thu1}__${uid}`);
    const four = await draw("tess", HomePage, at());
    assert.ok(four.text.includes("Week 1 check-in 4 of 6 answered") && !four.text.includes("comments this week"), four.text);
    await remove(`checkInWeeks/${SPRING}__w01`);
    const none = await draw("tess", HomePage, at());
    assert.ok(!none.text.includes("Open feedback"), none.text);
  });
});

// ---------------------------------------------------------------------------
// 6. Every standing lead of the intake
// ---------------------------------------------------------------------------

/** Name the intake's co-leads on the term's form, as the form's own writes keep them: each named account's console flag on (`ensureReviewerFlags`). */
const coLeads = (...uids) => {
  world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: uids });
  for (const uid of uids) world.db.poke(`users/${uid}`, { admissionsReviewer: true });
};
/** Home's Feedback card as drawn, or "" when there is none. */
const homeCard = (page) => /<section[^>]*aria-labelledby="home-feedback"[^>]*>.*?<\/section>/s.exec(page.html)?.[0] ?? "";

describe("6. every standing lead of the intake", () => {
  test("a co-lead who stands opens both views, Home's card and the beacon exactly as the lead does; once their standing has ended, and for the lead of another course, nothing opens and nothing is written", async () => {
    coLeads("yusuf");
    for (const [view, label] of [["participants", "From participants"], ["facilitators", "From facilitators"]]) {
      const lead = await draw("tess", PAGES[view], at());
      const co = await draw("yusuf", PAGES[view], at());
      assert.equal(co.to, null, view);
      assert.ok(co.text.includes(label) && co.text.includes("Week 1"), `${view}: ${co.text}`);
      assert.equal(co.text, lead.text, `${view}: the co-lead's page is the lead's`);
    }
    const leadHome = homeCard(await draw("tess", HomePage, at()));
    assert.ok(leadHome.includes("Open feedback"), "the lead's card");
    assert.equal(homeCard(await draw("yusuf", HomePage, at())), leadHome, "the co-lead's card is the lead's");
    assert.equal((await look("yusuf", left("participants"))).status, 200);
    assert.equal(world.db.read(`courseLookedAt/${SPRING}__yusuf`)?.uid, "yusuf");

    // Their recognition gone, the co-lead stands no more: no view, no card, and the beacon is refused as anybody's.
    world.db.poke("users/yusuf", { suRecognised: false });
    for (const who of ["yusuf", "nadia"]) {
      const before = everything();
      for (const view of ["participants", "facilitators"]) {
        const page = await draw(who, PAGES[view], at());
        assert.ok(!page.text.includes("Week 1") && !page.text.includes("In their words") && !page.text.includes("should know?"), `${who}, ${view}: ${page.text}`);
      }
      const home = await draw(who, HomePage, at());
      assert.ok(!homeCard(home).includes("Open feedback") && !home.text.includes("Open feedback"), `${who}: Home's card`);
      assert.equal((await look(who, left("facilitators"))).status, 404, who);
      assert.equal(everything(), before, `${who} wrote something`);
    }
  });

  test("the report's third answer names every standing lead: one as built, two as English does, and the admins where none stands", async () => {
    const knowLine = async (who) => /Anything [^?]* should know\?/.exec((await draw(who, PAGES.facilitators, at())).text)?.[0];
    assert.equal(await knowLine("zach"), "Anything Tess should know?");
    coLeads("yusuf");
    for (const who of ["zach", "tess", "yusuf"]) assert.equal(await knowLine(who), "Anything Tess and Yusuf should know?", who);
    // A co-lead below the bar is not named; with nobody standing, the admins.
    world.db.poke("users/yusuf", { suRecognised: false });
    assert.equal(await knowLine("zach"), "Anything Tess should know?");
    world.db.poke("users/tess", { suRecognised: false });
    assert.equal(await knowLine("zach"), "Anything the admins should know?");
  });
});

// ---------------------------------------------------------------------------
// G. The guards: no name on this tab, and the floors are leadWeekOf's alone
// ---------------------------------------------------------------------------

const { openFeedbackTab } = await loadTs(join("lib", "surveys", "feedbackTab", "frame.ts"));
const { participantsPage, facilitatorsPage } = await loadTs(join("lib", "surveys", "feedbackTab", "pages.ts"));

/**
 * EVERY KEY THE PARTICIPANTS' VIEW HANDS ITS PAGE (the frame and the week),
 * with why it is nobody's. Held both ways: a key handed over that is not here
 * fails, and so does a key here that no reader is handed in this world.
 */
const PARTICIPANT_KEYS = {
  frame: "the switch and the line of weeks",
  week: "the week open below the line",
  runId: "the course run's id: the beacon's address",
  reader: "admin or lead, as the tab's gate answered: nothing of what is new depends on it",
  view: "which of the three views is on screen",
  views: "the switch's three views",
  key: "a view's name",
  label: "a view's, a tile's or a bar's words",
  short: "a view's shorter words on a phone",
  href: "an address on this site: a view, a week, a report or a check-in's results",
  tiles: "the line of weeks",
  weekNumber: "a week's number",
  open: "whether the tile is the week open below",
  marks: "a tile's pills",
  tone: "a pill's colour, repeating its words",
  words: "a pill's or a press's words, or a folded bar's numbers in words",
  opens: "the day a week's first session is, for a week not begun",
  answered: "how many answered of how many were asked: a count for the week, or for one group's check-in (an admin's)",
  reports: "the way to the week's reports, while it has any",
  chosen: "the week open below the line",
  heading: "the week's heading",
  state: "where the week's check-in stands: not fixed, none, too few, shown",
  line: "how many answered, and the day the week's check-ins closed",
  phoneLine: "the same, shorter",
  questions: "the week's choice questions, or its written questions' comments",
  id: "a question's fixed id",
  title: "a question's own words",
  summary: "a question's summary line",
  folded: "a question's line on a phone, folded",
  foldedBar: "a question's one bar on a phone, folded",
  count: "how many chose one option, or how many in a folded bar",
  of: "how many answered the question",
  share: "a bar's length",
  bars: "a question's bars",
  comments: "the comments, every group's together, in the order of their words",
  total: "how many comments",
  fresh: "how many comments are new to the reader: all of the week's when the week is new, else 0",
  text: "a comment's words",
  isNew: "whether the comment's week is new to the reader: the same for every comment of the week",
  groups: "an admin's way to each group's check-in",
  groupName: "a group's name",
};

/** The keys of the switch and the line of weeks, as both weekly views hand them over. */
const FRAME_KEYS = Object.fromEntries(
  ["frame", "runId", "reader", "view", "views", "key", "label", "short", "href", "tiles", "weekNumber", "open", "marks", "tone", "words", "opens", "answered", "reports", "chosen", "heading"].map((key) => [key, PARTICIPANT_KEYS[key]]),
);

/**
 * EVERY KEY FROM FACILITATORS HANDS ITS PAGE (the frame and the week), with
 * why it is nobody's who answered a check-in: the reports are the
 * facilitators' own words, by their names. Held both ways, as the
 * participants' list is.
 */
const FACILITATOR_KEYS = {
  ...FRAME_KEYS,
  week: "the week open below the line",
  line: "how many reports are in, of how many sessions, and how many facilitators want a hand",
  counts: "the same, as numbers",
  in: "how many of the week's sessions have a report in",
  of: "how many of the week's sessions meet",
  cards: "the week's reports, a card each",
  kind: "which kind of report a card is: in two parts, or of the eight questions",
  id: "the report's own id",
  anchorId: "where a link to this one report lands on the page",
  writerName: "the facilitator who wrote it, by the names rule for the reader",
  groupName: "a group's name",
  sent: "the group, and the day and time the report was sent: a report's, never a check-in answer's",
  isNew: "whether the report was sent after the reader last looked at this view",
  wantsHand: "whether the facilitator wants a hand",
  how: "how it went, in its word",
  knowLabel: "the third answer's heading, naming every lead who stands",
  forLead: "what the facilitator wrote for the leads",
  hand: "whether a hand was asked for, and what would help",
  wanted: "the same, yes or no",
  note: "what would help, in the facilitator's words",
  followUpSlot: "the named place for the card's next press, empty",
  report: "an older report of the eight questions, whole, as the reports page draws it to the same readers",
  notIn: "each session of the week that has ended with no report on it",
  groupId: "the group's id",
  sessionKey: "which of the group's sessions that week",
  title: "the group's facilitators by the names rule for the reader, else the group's name",
  met: "the group, and the day and time its session met",
  remindSlot: "the named place for the card's reminder, empty",
};

/** EVERY KEY HOME'S FEEDBACK CARD IS HANDED, with why it is nobody's. Held both ways. */
const HOME_KEYS = {
  href: "the way to the week on From participants",
  checkIn: "the week's check-in line",
  label: "its words: which week",
  value: "how many answered of how many were asked",
  reports: "how many of the week's sessions have a report in",
  hand: "how many facilitators asked for a hand, in words",
  comment: "one comment and the line under it, where the comments floor is met",
  text: "the comment's words",
  line: "how many comments the week has, and who can see who said what",
};

/**
 * An older report of the eight questions is drawn whole, as the reports page
 * draws it to the same readers, with the people it names: the walk takes its
 * `report` as one value and does not look inside it.
 */
function wholeCardsAsOne(handed) {
  const copy = structuredClone(handed);
  for (const card of copy?.week?.cards ?? []) if (card.kind === "eight") card.report = "an older report of the eight questions, whole";
  return copy;
}

/** Every key and value under `value`, with the path to it. */
function walk(value, path = "", out = []) {
  if (Array.isArray(value)) value.forEach((each) => walk(each, `${path}[]`, out));
  else if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const [key, each] of Object.entries(value)) {
      out.push({ key, path: `${path}.${key}`, value: each });
      walk(each, `${path}.${key}`, out);
    }
  }
  return out;
}

/** Why what is handed over is not allowed, or [] when it is. */
function namesSomebody(handed, keys) {
  const problems = [];
  const people = Object.values(ANSWERED).flat();
  const names = people.map((uid) => world.db.read(`users/${uid}`)?.displayName ?? uid);
  for (const { key, path, value } of walk(handed)) {
    if (keys && !(key in keys)) problems.push(`${path}: a key nobody said is nobody's`);
    if (value instanceof Date) problems.push(`${path}: a time`);
    if (typeof value === "string" && (people.includes(value) || names.some((name) => value.includes(name)))) problems.push(`${path}: somebody who answered`);
  }
  return problems;
}

describe("G. the guards", () => {
  test("what the participants' view hands its page: only the keys listed, no time, no account and no name of anybody who answered, for the lead and an admin", async () => {
    const seen = new Set();
    for (const who of ["tess", "zach"]) {
      const user = w.sessionFor(who);
      const opened = await openFeedbackTab(world.db, user, TERM, INTAKE, NOW);
      assert.equal(opened.status, "ok", who);
      for (const asked of [1, 2, 3]) {
        const page = await participantsPage(world.db, opened, user, asked);
        const handed = { frame: page.frame, week: page.week };
        assert.deepEqual(namesSomebody(handed, PARTICIPANT_KEYS), [], `${who}, week ${asked}`);
        for (const { key } of walk(handed)) seen.add(key);
        // The reports' rows under it, and From facilitators, name their writers, never anybody who answered a check-in.
        assert.deepEqual(namesSomebody(page.reports, null).filter((problem) => !problem.endsWith(": a time")), [], `${who}, week ${asked}, the rows`);
        const facilitators = await facilitatorsPage(world.db, opened, user, asked);
        assert.ok(!JSON.stringify(facilitators).includes(SAID.mention), `${who}: part one`);
      }
    }
    assert.deepEqual(Object.keys(PARTICIPANT_KEYS).filter((key) => !seen.has(key)), [], "listed and never handed over in this world");
  });

  test("the guard's own red case: a planted account, name, time or unlisted key is caught", () => {
    const caught = namesSomebody({ week: { comments: { questions: [{ comments: [{ text: "x", isNew: false, respondent: "mo" }] }] } }, at: new Date(), who: "Orla Venn" }, PARTICIPANT_KEYS);
    assert.ok(caught.some((problem) => problem.includes("respondent: a key")), caught.join("\n"));
    assert.ok(caught.some((problem) => problem.includes("respondent: somebody")), caught.join("\n"));
    assert.ok(caught.some((problem) => problem.endsWith("at: a time")), caught.join("\n"));
    assert.ok(caught.some((problem) => problem.startsWith(".who: somebody")), caught.join("\n"));
  });

  test("what From facilitators and Home's card hand their pages: only the keys listed, no time, no account and no name of anybody who answered a check-in, for the lead and an admin", async () => {
    // An older report of the eight questions on week 1, beside Fern's in two parts, so both kinds of card are walked.
    world.db.seed(`courseSessionReports/${SPRING}__${THURSDAYS}__w01__kai`, {
      runId: SPRING,
      groupId: THURSDAYS,
      sessionKey: "w01",
      weekNumber: 1,
      occurrence: 1,
      writerUid: "kai",
      answers: { how: 4, wentWell: "The timeline exercise landed.", didnt: "", unclear: [], engaged: [], notRead: [], needsHand: [], forLead: "" },
      parts: [],
      coveringFor: [],
      sentAt: new Date("2027-02-11T21:00:00Z"),
      updatedAt: new Date("2027-02-11T21:00:00Z"),
    });
    const { loadHomeFeedback } = await loadTs(join("lib", "surveys", "feedbackTab", "home.ts"));
    const seen = { facilitators: new Set(), home: new Set() };
    for (const who of ["tess", "zach"]) {
      const user = w.sessionFor(who);
      const opened = await openFeedbackTab(world.db, user, TERM, INTAKE, NOW);
      for (const asked of [1, 2, 3]) {
        const handed = wholeCardsAsOne(await facilitatorsPage(world.db, opened, user, asked));
        assert.deepEqual(namesSomebody(handed, FACILITATOR_KEYS), [], `${who}, week ${asked}`);
        for (const { key } of walk(handed)) seen.facilitators.add(key);
      }
      const home = await loadHomeFeedback(world.db, user, { termId: TERM, intakeId: INTAKE, runId: SPRING, now: NOW });
      assert.ok(home, who);
      assert.deepEqual(namesSomebody(home, HOME_KEYS), [], `${who}, Home`);
      for (const { key } of walk(home)) seen.home.add(key);
    }
    assert.deepEqual(Object.keys(FACILITATOR_KEYS).filter((key) => !seen.facilitators.has(key)), [], "listed for From facilitators and never handed over in this world");
    assert.deepEqual(Object.keys(HOME_KEYS).filter((key) => !seen.home.has(key)), [], "listed for Home's card and never handed over in this world");
  });

  test("the two walks' own red cases: a planted account, name, time or unlisted key is caught on From facilitators and on Home's card", () => {
    const facilitators = namesSomebody(
      { week: { cards: [{ kind: "two-part", mentions: [{ uid: "mo", note: "x" }] }], notIn: [{ title: "Orla Venn", metAt: new Date() }] } },
      FACILITATOR_KEYS,
    );
    for (const problem of ["mentions: a key", "uid: a key", "uid: somebody", "notIn[].title: somebody", "metAt: a time"]) {
      assert.ok(facilitators.some((each) => each.includes(problem)), `${problem}\n${facilitators.join("\n")}`);
    }
    const home = namesSomebody({ comment: { text: "x", line: "y", from: "bram" }, at: new Date(), hand: "Bram Hollis" }, HOME_KEYS);
    for (const problem of ["from: a key", "from: somebody", ".at: a time", ".hand: somebody"]) {
      assert.ok(home.some((each) => each.includes(problem)), `${problem}\n${home.join("\n")}`);
    }
    // An older report's card is walked as one value: what it names is the reports page's, to the same readers.
    const whole = wholeCardsAsOne({ week: { cards: [{ kind: "eight", report: { engaged: [{ uid: "mo" }] } }] } });
    assert.equal(whole.week.cards[0].report, "an older report of the eight questions, whole");
  });

  test("the floors are asked of leadWeekOf alone: nothing under feedbackTab/ names a floor or compares a count with one", () => {
    const dir = join(REPO_ROOT, "src", "lib", "surveys", "feedbackTab");
    const sources = ["source.ts", "participants.ts", "facilitators.ts", "frame.ts", "tiles.ts", "pages.ts", "home.ts"].map((file) => readFileSync(join(dir, file), "utf8"));
    for (const code of sources) {
      assert.doesNotMatch(code, /\b(TOTALS_FROM|COMMENTS_FROM)\b/);
      assert.doesNotMatch(code.replace(/\/\*[\s*][\s\S]*?\*\//g, ""), /[<>]=?\s*[35]\b/);
    }
    assert.match(sources[0], /\bleadWeekOf\(/, "the source asks leadWeekOf for each week");
  });
});
