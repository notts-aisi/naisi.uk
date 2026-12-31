/**
 * AN INTAKE'S SURVEYS, THROUGH THE COURSE HUB: the Surveys tab's views for an
 * intake of a term whose courses each take their own applications, what each
 * hands the intake's lead, and every route those views send, asked on the run
 * the intake names as every kind of reader.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs` (Autumn's AGI Strategy
 * programme beside Spring 2027's AGI Strategy intake, which Tess leads, Lloyd
 * reviews and whose run has Spring Tuesdays, Fern's, and Spring Thursdays,
 * Kai's), with the clock at Mon 1 Mar 2027, after the Spring run's last
 * session, and on top of it:
 *
 *  - the intake's before survey, its survey at the end and its follow-up at
 *    6 months, as the store keeps surveys whose audience names the term and
 *    the intake, answered by Mo, Gwen and Paula; and Autumn's survey at the
 *    end, answered once;
 *  - a check-in at the end of Spring Tuesdays' first session, answered;
 *  - Spring's week 2 with three readings, one rated by three people, one by
 *    two;
 *  - Fern's report on Spring Tuesdays' first session;
 *  - the intake's anonymous keep, change and drop form, with an answer from a
 *    day that is over and one from today.
 *
 * WHICH OF THESE THE PRODUCT'S OWN WRITERS MAKE. None, and each is written as
 * its writer writes it: a survey's rows and answers are made by its sends and
 * its form, which this suite does not drive (an intake's surveys are made and
 * sent in `tests/surveys-intake.test.mjs`); the check-in is written as the
 * opener writes one, and section 4 opens one on the intake's run through the
 * opener itself; a reading is rated on the member's own week page, in the
 * browser; a report is sent from the facilitator's own page once its session
 * has met; and the anonymous form is made when the survey at the end is first
 * sent, and its answers move to their day overnight. The four states of
 * section 5 are made by the product's writers where one can make them
 * (`fourMoreStates` in the world says which).
 *
 * Held:
 *
 *  1. Before, End, Follow-ups, one survey's results, the facilitators'
 *     reports, Ratings and the anonymous answers open for an admin and the
 *     intake's lead, through the hub's loader for a term of either kind
 *     (`loadHubProgrammeRun`); the intake's reviewer is told each is the
 *     lead's; the lead of the term's other intake and the lead of an Autumn
 *     programme are shown there is no programme here; everybody else, the
 *     intake's facilitators among them, is sent away by the admissions pages'
 *     gate. The tab's own address sends an intake's lead and admins on to
 *     Before, the first view that opens for one, and the row of views draws
 *     only the four that open; Check-ins stays shut to an intake, an admin
 *     included: its view is not drawn for an intake yet, though the
 *     scheduler's job fixes an intake's weeks as a programme's. A combined
 *     form's Overview and row are as before.
 *  2. What the server hands the intake's lead, page by page: the intake's own
 *     surveys and nobody's name, address, account id or row; comments as an
 *     Autumn lead reads them; never a check-in's answer, another programme's
 *     survey, a source rated by fewer than three, or an anonymous answer from
 *     today. The reports and Ratings name people as they do for an Autumn
 *     lead; Ratings does not say an intake's ratings go to Kairos, which reads
 *     the combined forms alone, and says so for a combined form as before.
 *  3. Every route the opened views send (a rating, from Ratings), as every
 *     kind of reader: who it lets through, refusing everybody else before
 *     anything is written, a view-as session first; it emails nobody.
 *  4. The check-in's presses: opening one on the register, by the group's
 *     facilitator or an admin, opens it on the intake's run as on a
 *     programme's and emails the people marked there, and nobody else reaches
 *     it; reminding the group's facilitators, from the Check-ins view left
 *     shut, emails nobody for the intake's run, whoever presses, and writes
 *     nothing; Close it now, which emails nobody on any run, closes the
 *     intake's check-in for the group's facilitator and an admin and nobody
 *     else.
 *  5. Four more states (a facilitator who also takes part, the facilitator of
 *     an archived group, somebody given a session to cover, a track lead):
 *     what the views hand the lead about each, and what each is handed.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  AGI,
  INTAKE,
  INTAKE_PATH,
  PERSONAS,
  PROGRAMME_PATH,
  ROUND,
  RUN,
  SPRING,
  TERM,
  FRIDAYS,
  THURSDAYS,
  TUESDAYS,
  fourMoreStates,
  intakeHubSeed,
} from "./lib/intakeHubWorld.mjs";
import { weekDoc } from "./lib/memberPagesWorld.mjs";
import { withEveryRequired } from "./lib/surveyAnswers.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

/** Mon 1 Mar 2027 at noon in London: the Spring run's last session is over. */
const LATER = new Date("2027-03-01T12:00:00Z");
/** Tue 9 Feb 2027, 7:30pm in London: during Spring Tuesdays' first session. */
const DURING_WEEK_ONE = new Date("2027-02-09T19:30:00Z");

mock.timers.enable({ apis: ["Date"], now: LATER });

const w = await makeWeeksTabWorld("__surveysIntake");
const { world, draw, tabsPage, call, courseRoute, loadTs } = w;

const PAGES = {
  overview: await tabsPage("surveys", "page.tsx"),
  checkIns: await tabsPage("surveys", "check-ins", "page.tsx"),
  before: await tabsPage("surveys", "before", "page.tsx"),
  end: await tabsPage("surveys", "end", "page.tsx"),
  followUps: await tabsPage("surveys", "follow-ups", "page.tsx"),
  results: await tabsPage("surveys", "[surveyId]", "page.tsx"),
  reports: await tabsPage("surveys", "reports", "page.tsx"),
  ratings: await tabsPage("ratings", "page.tsx"),
  anonymous: await tabsPage("anonymous-feedback", "page.tsx"),
};
const R = {
  rating: await courseRoute("groups", "[groupId]", "ratings"),
  checkIn: await courseRoute("groups", "[groupId]", "check-in"),
  checkInClose: await courseRoute("groups", "[groupId]", "check-in", "close"),
  remind: await loadTs(join("app", "api", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "check-ins", "remind", "route.ts")),
};
const { templateItems } = await loadTs(join("lib", "surveys", "templates.ts"));
const items = await loadTs(join("lib", "surveys", "items.ts"));
const { mintSurveyToken } = await loadTs(join("lib", "surveys", "token.ts"));
const { CHECK_IN_REFUSAL } = await loadTs(join("lib", "surveys", "checkIns", "words.ts"));
const { LEAD_RESULTS_WORDS, LEAD_TAB_WORDS } = await loadTs(join("lib", "surveys", "words.ts"));
const { RUN_REPORTS_WORDS } = await loadTs(join("lib", "courses", "sessionReports", "words.ts"));
const { RATINGS_WORDS } = await loadTs(join("lib", "ratings", "words.ts"));
const { checkInSurveyId } = await loadTs(join("lib", "surveys", "checkIns", "ids.ts"));
const { surveysViewsFor } = await loadTs(join("features", "applications", "surveys", "SurveysViews.tsx"));

const BEFORE = "agi-sp27-before__srv00001";
const AFTER = "agi-sp27-after__srv00002";
const AUTUMN_AFTER = "agi-au26-after__srv00003";
const FOLLOW_UP = "agi-sp27-fu6__srv00004";
/** Spring Tuesdays' first check-in, at the id the opener works out from the session. */
const CHECK_IN = checkInSurveyId(SPRING, TUESDAYS, "w01");
const SENT_BEFORE = new Date("2027-02-01T10:00:00Z");
const SENT_AFTER = new Date("2027-02-20T10:00:00Z");

/** Words written into the records, each of which a reader is or is not handed. */
const SAID = {
  spring: "The pairs made the readings stick.",
  autumn: "An Autumn comment for its own lead.",
  checkIn: "The Tuesday room was too warm for a long session.",
  report: "The pairs worked well on the base rates exercise.",
  keep: "Keep the pairs, they were the best part.",
  keepToday: "Sent this morning, not to be shown until tomorrow.",
};
/** Who answered the intake's surveys. */
const ANSWERED = ["mo", "gwen", "paula"];

/** A programme's survey, as the store keeps one once it has gone out. */
function surveyDoc(kind, { roundId, programmeId, runId, name, sentAt, closesAt, pairOf = null }) {
  return {
    kind,
    privacy: "confidential",
    name,
    title: name,
    intro: "",
    items: templateItems(kind, "fellowship", null),
    minutes: 5,
    audience: { kind: "programme", roundId, programmeId },
    programmeName: "AGI Strategy",
    programmeKind: "fellowship",
    runId,
    pairOf,
    strand: null,
    closesAt,
    closedAt: null,
    namesOffOn: "2029-02-18",
    namesOffAt: null,
    firstSentAt: sentAt,
    presses: [{ id: "press-1", kind: "first", at: sentAt, count: 4, byUid: "zach" }],
    reached: 0,
    tests: { survey: null, reminder: null },
    testToken: null,
    createdByUid: "zach",
    createdAt: sentAt,
    updatedAt: sentAt,
  };
}

/** The first question of a survey answered in words. */
const textQuestionOf = (surveyItems) => items.surveyQuestionsOf(items.sanitizeSurveyItems(surveyItems)).find((question) => question.type === "longText" || question.type === "shortText");

/** One person's row and answers on a survey, as the answer route keeps them: every required question, and `text` for the first in words. */
function answered(seed, surveyId, uid, text, roundId) {
  const survey = seed[`surveys/${surveyId}`];
  const words = textQuestionOf(survey.items);
  const given = text ? { [words.id]: { type: "text", text } } : {};
  seed[`surveyPeople/${surveyId}__${uid}`] = {
    surveyId,
    roundId,
    respondent: { kind: "account", uid },
    token: mintSurveyToken(),
    pressId: "press-1",
    sentAt: survey.firstSentAt,
    delivery: "sent",
    remindedAt: null,
    reminders: 0,
    answered: true,
  };
  seed[`surveyAnswers/${surveyId}__${uid}`] = {
    surveyId,
    roundId,
    respondent: { kind: "account", uid },
    answers: withEveryRequired(items, survey.items, given),
    fills: [],
    sentAt: survey.firstSentAt,
    via: "link",
    afterFirstSession: false,
  };
}

/** The intake's world with its surveys, its check-in, its ratings, its report and its anonymous form. */
function surveysSeed() {
  const seed = intakeHubSeed();
  const spring = { roundId: TERM, programmeId: INTAKE, runId: SPRING };
  seed[`surveys/${BEFORE}`] = surveyDoc("before", { ...spring, name: "AGI Strategy, Spring 2027: before", sentAt: SENT_BEFORE, closesAt: new Date("2027-02-08T23:59:00Z") });
  seed[`surveys/${AFTER}`] = surveyDoc("after", { ...spring, name: "AGI Strategy, Spring 2027: at the end", sentAt: SENT_AFTER, closesAt: new Date("2027-02-27T23:59:00Z"), pairOf: BEFORE });
  for (const uid of ANSWERED) {
    answered(seed, BEFORE, uid, null, TERM);
    answered(seed, AFTER, uid, uid === "mo" ? SAID.spring : null, TERM);
  }
  // Autumn's survey at the end, answered once: never the intake's to read.
  seed[`surveys/${AUTUMN_AFTER}`] = surveyDoc("after", { roundId: ROUND, programmeId: AGI, runId: RUN.agi, name: "AGI Strategy, Autumn 2026: at the end", sentAt: SENT_AFTER, closesAt: new Date("2027-02-27T23:59:00Z") });
  answered(seed, AUTUMN_AFTER, "chloe", SAID.autumn, ROUND);
  // The intake's follow-up at 6 months, to the people who said yes at the end, answered by Mo and Gwen.
  seed[`surveys/${FOLLOW_UP}`] = {
    ...surveyDoc("followUp6", { ...spring, name: "AGI Strategy, Spring 2027: 6 months on", sentAt: LATER, closesAt: new Date("2027-03-15T23:59:00Z"), pairOf: AFTER }),
    audience: { kind: "followUps", roundId: TERM, programmeId: INTAKE, consentFrom: AFTER },
  };
  for (const uid of ["mo", "gwen"]) answered(seed, FOLLOW_UP, uid, null, TERM);
  // A check-in at the end of Spring Tuesdays' first session, as the store keeps one, with a comment.
  seed[`surveys/${CHECK_IN}`] = {
    ...surveyDoc("checkIn", { ...spring, name: "AGI Strategy, Spring Tuesdays, week 1", sentAt: new Date("2027-02-09T19:50:00Z"), closesAt: new Date("2027-02-10T23:00:00Z") }),
    kind: "checkIn",
    items: seed[`surveys/${AFTER}`].items,
    audience: { kind: "checkIn", roundId: TERM, programmeId: INTAKE, groupId: TUESDAYS, sessionKey: "w01", weekNumber: 1 },
    checkIn: { groupName: "Spring Tuesdays", startsAt: new Date("2027-02-09T18:00:00Z"), endsAt: new Date("2027-02-09T20:00:00Z") },
  };
  answered(seed, CHECK_IN, "gwen", SAID.checkIn, TERM);
  // Spring's week 2: its first reading rated by three people, its second by two.
  seed[`courseRuns/${SPRING}/weeks/w02`] = weekDoc(2, true);
  for (const [uid, itemId, rating] of [
    ["mo", "w2r1", 5],
    ["gwen", "w2r1", 4],
    ["paula", "w2r1", 5],
    ["mo", "w2r2", 1],
    ["gwen", "w2r2", 2],
  ]) {
    seed[`courseProgress/${SPRING}__${uid}__${itemId}`] = { runId: SPRING, uid, weekNumber: 2, itemKind: "material", itemId, completed: true, rating, privateNote: "", hasPublicComment: false };
  }
  // Fern's report on Spring Tuesdays' first session.
  seed[`courseSessionReports/${SPRING}__${TUESDAYS}__w01__fern`] = {
    runId: SPRING,
    groupId: TUESDAYS,
    sessionKey: "w01",
    weekNumber: 1,
    occurrence: 1,
    writerUid: "fern",
    answers: { how: 4, wentWell: SAID.report, didnt: "", unclear: [], engaged: [{ uid: "mo", note: "" }], notRead: [], needsHand: [], forLead: "" },
    parts: [],
    coveringFor: [],
    sentAt: new Date("2027-02-09T21:00:00Z"),
    updatedAt: new Date("2027-02-09T21:00:00Z"),
  };
  // The intake's anonymous form, with an answer from a day that is over and one from today.
  seed["anonymousFeedbackForms/agi-sp27-form"] = {
    roundId: TERM,
    programmeId: INTAKE,
    runId: SPRING,
    programmeName: "AGI Strategy",
    programmeKind: "fellowship",
    token: "a".repeat(43),
    opensAt: SENT_AFTER,
    closesAt: new Date("2027-03-06T23:59:00Z"),
    closedAt: null,
  };
  seed["anonymousFeedback/agi-sp27-a1"] = { roundId: TERM, programmeId: INTAKE, runId: SPRING, keep: SAID.keep, change: "", drop: "", day: "2027-02-26" };
  seed["anonymousFeedbackWaiting/agi-sp27-w1"] = { roundId: TERM, programmeId: INTAKE, runId: SPRING, keep: SAID.keepToday, change: "", drop: "", day: "2027-03-01" };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(LATER.getTime());
  w.reset(surveysSeed());
  // Nadia is named on the term, so the admissions pages' gate admits Nadia as it does the other leads.
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
/** One request to a course route, as `who`. */
const ask = (who, handler, params, { body, query = "", viewAs = false } = {}) => call(who, handler, params, { body, course: true, query, viewAs });
const at = (over = {}) => ({ roundId: TERM, programmeId: INTAKE, ...over });

/** Every view that opens to an intake, with its address and what its reviewer is told. */
const OPENED = [
  ["Before", PAGES.before, at(), LEAD_TAB_WORDS.refusalTitle],
  ["End", PAGES.end, at(), LEAD_TAB_WORDS.refusalTitle],
  ["Follow-ups", PAGES.followUps, at(), LEAD_TAB_WORDS.refusalTitle],
  ["one survey's results", PAGES.results, at({ surveyId: AFTER }), LEAD_RESULTS_WORDS.notYours],
  ["Ratings", PAGES.ratings, at(), "Only the programme’s lead and admins can open Ratings"],
  ["the anonymous answers", PAGES.anonymous, at(), "Only the programme’s lead and admins can read the anonymous answers"],
];

/**
 * What the server hands the browser for a drawn page: its HTML, and every
 * prop handed to every component under it (a client component's props travel
 * whole, drawn or not).
 */
const served = (page) => `${page.html}\n${JSON.stringify(page.element, (key, value) => (typeof value === "function" ? undefined : value))}`;

/** The names and addresses of everybody who answered, and the words nobody but an admin may tie to them. */
function assertNamesNobody(html, label, also = []) {
  for (const uid of [...ANSWERED, "lena", "keira", "chloe", ...also]) {
    assert.ok(!html.includes(`${uid}@example.com`), `${label}: ${uid}'s address`);
    // The account id, as a prop's value or as a word on the page.
    assert.ok(!html.includes(`"${uid}"`) && !new RegExp(`\\b${uid}\\b`).test(html), `${label}: ${uid}'s account id`);
    const name = world.db.read(`users/${uid}`)?.displayName ?? "";
    assert.ok(name.includes(" "), `${label}: no account for ${uid} to scan for`);
    assert.ok(!html.includes(name), `${label}: ${name}'s name`);
    assert.ok(!new RegExp(`\\b${name.split(" ")[0]}\\b`).test(html), `${label}: ${name}'s first name`);
  }
}

/** The addresses the row of views links to, in its order, from a drawn page. */
function rowOf(html) {
  const nav = /<nav[^>]*aria-label="Surveys views"[^>]*>(.*?)<\/nav>/s.exec(html);
  assert.ok(nav, "no row of views");
  return [...nav[1].matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
}
const rowFor = (base, segments) => segments.map((segment) => `${base}/surveys${segment}`);

// ---------------------------------------------------------------------------
// 1. Which views open, and for whom
// ---------------------------------------------------------------------------

describe("1. the Surveys tab's views, for an intake", () => {
  for (const [label, Page, params, refusal] of OPENED) {
    test(`${label}: open for the intake's lead and an admin, the reviewer told it is theirs, everybody else as on an Autumn programme`, async () => {
      const before = everything();
      for (const [who, what] of PERSONAS) {
        const page = await draw(who, Page, params);
        if (who === "zach" || who === "tess") {
          assert.equal(page.to, null, what);
          assert.ok(!page.text.includes("There is no programme here"), `${what}: ${page.text}`);
          assert.ok(!page.html.includes(PROGRAMME_PATH), `${what}: a link into Autumn's programme`);
        } else if (who === "lloyd") {
          assert.ok(page.text.includes(refusal), `${what}: ${page.text}`);
          assert.ok(!page.text.includes(SAID.spring) && !page.text.includes(SAID.report) && !page.text.includes(SAID.keep), what);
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

  // CHANGED ON PURPOSE (Thu 31 Dec 2026): an intake's Feedback tab is in its Surveys tab's place, so the tab's own
  // address forwards to Feedback (From participants) and the reports' address to From facilitators. What those
  // views hand each reader is held by tests/feedback-tab.test.mjs.
  test("the tab's own address and the reports' forward an intake's lead and admins to Feedback, reading nothing; its reviewer is refused; everybody else as before", async () => {
    const before = everything();
    for (const [who, what] of PERSONAS) {
      for (const [Page, to, refusal] of [
        [PAGES.overview, `${INTAKE_PATH}/feedback`, LEAD_TAB_WORDS.refusalTitle],
        [PAGES.reports, `${INTAKE_PATH}/feedback/facilitators`, RUN_REPORTS_WORDS.refusalTitle],
      ]) {
        const page = await draw(who, Page, at());
        if (who === "zach" || who === "tess") {
          assert.equal(page.to, to, what);
        } else if (who === "lloyd") {
          assert.ok(page.text.includes(refusal), `${what}: ${page.text}`);
          assert.ok(!page.text.includes(SAID.report), what);
        } else if (who === "nadia" || who === "claudia") {
          assert.match(page.text, /There is no programme here/, what);
        } else {
          assert.equal(page.to, "/dashboard", what);
        }
      }
    }
    assert.equal(everything(), before);
    // A combined form's reports page draws its own reports as before.
    for (const who of ["claudia", "zach"]) {
      const autumn = await draw(who, PAGES.reports, { roundId: ROUND, programmeId: AGI });
      assert.equal(autumn.to, null, who);
      assert.ok(!autumn.text.includes("There is no programme here"), autumn.text);
    }
  });

  test("the tab's own address: its reviewer is refused; everybody else as before", async () => {
    const before = everything();
    for (const [who, what] of PERSONAS) {
      const page = await draw(who, PAGES.overview, at());
      if (who === "zach" || who === "tess") {
        assert.equal(page.to, `${INTAKE_PATH}/feedback`, what);
      } else if (who === "lloyd") {
        assert.ok(page.text.includes(LEAD_TAB_WORDS.refusalTitle), `${what}: ${page.text}`);
      } else if (who === "nadia" || who === "claudia") {
        assert.match(page.text, /There is no programme here/, what);
      } else {
        assert.equal(page.to, "/dashboard", what);
      }
    }
    assert.equal(everything(), before);
    // A combined form's tab opens on its Overview, for its lead and an admin, as before.
    for (const who of ["claudia", "zach"]) {
      const autumn = await draw(who, PAGES.overview, { roundId: ROUND, programmeId: AGI });
      assert.equal(autumn.to, null, who);
      assert.ok(!autumn.text.includes("There is no programme here"), autumn.text);
      assert.deepEqual(rowOf(autumn.html), rowFor(PROGRAMME_PATH, ["", "/before", "/check-ins", "/reports", "/end", "/follow-ups"]), who);
    }
  });

  test("Check-ins stays shut to an intake, an admin and its lead included, and Autumn's opens as before", async () => {
    for (const who of ["zach", "tess", "lloyd", "nadia", "claudia"]) {
      const page = await draw(who, PAGES.checkIns, at());
      assert.match(page.text, /There is no programme here/, who);
      assert.ok(!page.text.includes(SAID.checkIn), who);
    }
    const autumn = await draw("claudia", PAGES.checkIns, { roundId: ROUND, programmeId: AGI });
    assert.equal(autumn.to, null);
    assert.ok(!autumn.text.includes("There is no programme here"), autumn.text);
  });

  test("on every view that opens to an intake, the row of views draws the four that open, for its lead and an admin; a combined form's draws all six", async () => {
    assert.deepEqual(surveysViewsFor(true), ["before", "reports", "end", "follow-ups"]);
    assert.deepEqual(surveysViewsFor(false), ["overview", "before", "check-ins", "reports", "end", "follow-ups"]);
    const intakeRow = rowFor(INTAKE_PATH, ["/before", "/reports", "/end", "/follow-ups"]);
    for (const who of ["tess", "zach"]) {
      for (const [label, Page, params] of [
        ["Before", PAGES.before, at()],
        ["End", PAGES.end, at()],
        ["Follow-ups", PAGES.followUps, at()],
        ["one survey's results", PAGES.results, at({ surveyId: AFTER })],
        ["a survey that is not the intake's", PAGES.results, at({ surveyId: AUTUMN_AFTER })],
      ]) {
        const page = await draw(who, Page, params);
        assert.deepEqual(rowOf(page.html), intakeRow, `${who}, ${label}`);
        // Nothing on the page leads to the Overview or Check-ins, which are shut to an intake.
        assert.ok(!page.html.includes(`href="${INTAKE_PATH}/surveys"`) && !page.html.includes(`href="${INTAKE_PATH}/surveys/check-ins"`), `${who}, ${label}`);
      }
    }
    for (const who of ["claudia", "zach"]) {
      const autumn = await draw(who, PAGES.end, { roundId: ROUND, programmeId: AGI });
      assert.deepEqual(rowOf(autumn.html), rowFor(PROGRAMME_PATH, ["", "/before", "/check-ins", "/reports", "/end", "/follow-ups"]), who);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. What the server hands the intake's lead
// ---------------------------------------------------------------------------

describe("2. what each opened view hands the intake's lead", () => {
  test("Before: the intake's before survey with how many answered, and nobody's name, address or row", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.before, at());
      assert.ok(page.text.includes("AGI Strategy, Spring 2027: before"), page.text);
      assert.ok(page.text.includes("3 of 4 answered"), page.text);
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/surveys/${BEFORE}"`), "the way to its results");
      assert.ok(!page.text.includes("Autumn 2026"), "Autumn's survey on the intake's view");
      assertNamesNobody(served(page), `${who}, Before`);
    }
  });

  test("one survey's results: totals and comments as an Autumn lead reads them, never a name; another programme's survey or a check-in is not here", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.results, at({ surveyId: AFTER }));
      assert.ok(page.text.includes("AGI Strategy, Spring 2027: at the end"), page.text);
      assert.ok(page.text.includes(LEAD_RESULTS_WORDS.line), page.text);
      // Programme surveys show from the first answer, for an intake's lead exactly as for an Autumn lead.
      assert.ok(page.text.includes(SAID.spring), `${who}: the comment`);
      assert.ok(!page.text.includes(SAID.autumn) && !page.text.includes(SAID.checkIn), who);
      // The props handed to the results' components are read too, not only what they draw.
      assert.ok(served(page).includes(`"surveyId":"${AFTER}"`), "the components' props were not read");
      assertNamesNobody(served(page), `${who}, results`);
      for (const surveyId of [AUTUMN_AFTER, CHECK_IN]) {
        const other = await draw(who, PAGES.results, at({ surveyId }));
        assert.ok(other.text.includes(LEAD_RESULTS_WORDS.notHere), `${who}: ${surveyId}`);
        assert.ok(!other.text.includes(SAID.autumn) && !other.text.includes(SAID.checkIn), `${who}: ${surveyId}`);
      }
    }
    // And Autumn's lead reads Autumn's, never the intake's under Autumn's address.
    const autumn = await draw("claudia", PAGES.results, { roundId: ROUND, programmeId: AGI, surveyId: AUTUMN_AFTER });
    assert.ok(autumn.text.includes(SAID.autumn));
    const crossed = await draw("claudia", PAGES.results, { roundId: ROUND, programmeId: AGI, surveyId: AFTER });
    assert.ok(crossed.text.includes(LEAD_RESULTS_WORDS.notHere) && !crossed.text.includes(SAID.spring));
  });

  test("End: the intake's surveys, its comments, and the sources rated by three or more on its run, never one rated by fewer", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.end, at());
      assert.ok(page.text.includes("AGI Strategy, Spring 2027: at the end"), page.text);
      assert.ok(page.text.includes(SAID.spring), `${who}: the comment`);
      assert.ok(page.text.includes("Week 2 reading one"), `${who}: the source three rated`);
      assert.ok(!page.text.includes("Week 2 reading two"), `${who}: a source two rated`);
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/ratings"`), "the way to Ratings");
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/anonymous-feedback"`), "the way to the anonymous answers");
      assert.ok(!page.text.includes(SAID.autumn) && !page.text.includes(SAID.checkIn), who);
      assertNamesNobody(served(page), `${who}, End`);
    }
  });

  test("Follow-ups: the intake's follow-up with how many answered, and nobody's name, address or account id", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.followUps, at());
      assert.ok(page.text.includes("AGI Strategy, Spring 2027: 6 months on"), page.text);
      assert.ok(page.text.includes("2 of 4 answered"), page.text);
      assert.match(page.html, new RegExp(`href="${INTAKE_PATH}/surveys/${FOLLOW_UP}"`), "the way to its results");
      assertNamesNobody(served(page), `${who}, Follow-ups`);
      // Its results, from the first answer, name nobody either.
      const results = await draw(who, PAGES.results, at({ surveyId: FOLLOW_UP }));
      assert.ok(results.text.includes("AGI Strategy, Spring 2027: 6 months on"), results.text);
      assertNamesNobody(served(results), `${who}, the follow-up's results`);
    }
  });

  // CHANGED ON PURPOSE (Thu 31 Dec 2026): an intake's reports are read on its Feedback tab (tests/feedback-tab.test.mjs);
  // their old address forwards there and reads no report.
  test("the facilitators' reports: the intake's address forwards to Feedback and hands over nothing of a report or a survey", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.reports, at());
      assert.equal(page.to, `${INTAKE_PATH}/feedback/facilitators`, who);
      assert.ok(!page.html.includes(SAID.report) && !page.html.includes(SAID.checkIn), who);
    }
    // Autumn's reports page lists none of the intake's.
    const autumn = await draw("claudia", PAGES.reports, { roundId: ROUND, programmeId: AGI });
    assert.ok(!autumn.text.includes(SAID.report));
  });

  test("Ratings: the intake's groups and their people, and who rated whom, as an Autumn lead reads it", async () => {
    const rated = await ask("fern", R.rating.POST, { groupId: TUESDAYS }, { body: { uid: "mo", answers: { f2: 4, f3: 5 } } });
    assert.equal(rated.status, 200, JSON.stringify(rated.body));
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.ratings, at());
      for (const said of ["Spring Tuesdays", "Spring Thursdays", "Mo Lindgren", "Paula Grant", "Fern Adler"]) {
        assert.ok(page.text.includes(said), `${who}: ${said}\n${page.text}`);
      }
      // Nobody who left, was taken off or is in no group is a fellow to rate.
      for (const absent of ["Milo Grant", "Noor Hassan", "Pia Lund"]) {
        assert.ok(!page.text.includes(absent), `${who}: ${absent}`);
      }
      // Somebody placed and not told their group yet is shown to an admin alone, as on an Autumn run.
      assert.equal(page.text.includes("Keira Doyle"), who === "zach", `${who}: Keira`);
      assert.ok(!page.text.includes(SAID.spring) && !page.text.includes(SAID.checkIn), who);
    }
  });

  test("Ratings never tells an intake's lead or admins that its ratings go to Kairos, and a combined form's says so as before", async () => {
    const kairos = /Kairos/;
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.ratings, at());
      assert.doesNotMatch(page.html, kairos, `${who}: Kairos on an intake's Ratings`);
      // The line's other two sentences stand, and nothing is said in the Kairos sentence's place.
      assert.ok(page.text.includes(RATINGS_WORDS.readerIntroFor(false)), page.text);
      assert.ok(!page.text.includes(RATINGS_WORDS.readerIntro), who);
    }
    for (const who of ["claudia", "zach"]) {
      const autumn = await draw(who, PAGES.ratings, { roundId: ROUND, programmeId: AGI });
      assert.ok(autumn.text.includes(RATINGS_WORDS.readerIntro), `${who}: ${autumn.text}`);
      assert.match(
        autumn.text,
        /What each group’s facilitators said about their fellows, and your own ratings of the facilitators\. Unless the person rated has said no, their ratings go to Kairos, one of our funders, with their name and never the rater’s\. Nobody is ever shown what was said about them\./,
        who,
      );
    }
    assert.equal(RATINGS_WORDS.readerIntroFor(true), RATINGS_WORDS.readerIntro);
  });

  test("the anonymous answers: the intake's, from a day that is over, and nothing from today", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.anonymous, at());
      assert.ok(page.text.includes(SAID.keep), page.text);
      assert.ok(!page.text.includes(SAID.keepToday), `${who}: an answer from today`);
      assert.ok(page.text.includes("1 answer"), page.text);
    }
    const autumn = await draw("claudia", PAGES.anonymous, { roundId: ROUND, programmeId: AGI });
    assert.ok(!autumn.text.includes(SAID.keep), "the intake's answer on Autumn's page");
  });
});

// ---------------------------------------------------------------------------
// 3. The route the opened views send: a rating, from Ratings
// ---------------------------------------------------------------------------

/** Every route the opened views send, on the intake's run, with who it lets through and the status they are answered. */
const ROUTES = [
  {
    label: "a rating of a fellow of Spring Tuesdays",
    handler: R.rating.POST,
    params: { groupId: TUESDAYS },
    body: { uid: "gwen", answers: { f2: 3 } },
    through: ["zach", "tess", "fern"],
    ok: 200,
  },
  {
    label: "a rating of a fellow of Spring Thursdays",
    handler: R.rating.POST,
    params: { groupId: THURSDAYS },
    body: { uid: "paula", answers: { f2: 4 } },
    through: ["zach", "tess", "kai"],
    ok: 200,
  },
];

describe("3. the route the opened views send, on the intake's run", () => {
  for (const row of ROUTES) {
    test(`${row.label}: done for ${row.through.join(", ")}; refused for everybody else, who changes nothing; nobody is emailed`, async () => {
      for (const [who, what] of PERSONAS) {
        w.reset(surveysSeed());
        world.db.poke("users/nadia", { admissionsReviewer: true });
        world.mail.length = 0;
        const before = everything();
        const answer = await ask(who, row.handler, row.params, { body: row.body });
        if (row.through.includes(who)) {
          assert.equal(answer.status, row.ok, `${what}: ${JSON.stringify(answer.body)}`);
          const written = world.db.paths().filter((path) => path.startsWith("programmeRatings/"));
          assert.ok(written.length > 0 && written.every((path) => path.includes(SPRING)), `${what}: ${written.join(", ")}`);
        } else {
          assert.equal(answer.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
        }
        assert.equal(world.mail.length, 0, `${what}: somebody was emailed`);
      }
    });
  }

  test("a view-as session is refused every write first, and nothing is written", async () => {
    for (const row of ROUTES) {
      const before = everything();
      const answer = await ask("zach", row.handler, row.params, { body: row.body, viewAs: true });
      assert.equal(answer.status, 403, row.label);
      assert.equal(everything(), before, row.label);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The routes of the views left shut that email
// ---------------------------------------------------------------------------

/** Who reaches Close it now on the intake's run: the register's gate (the group's facilitator and an admin, never the lead as such, as on an Autumn run). */
const CLOSES_IT = ["zach", "fern"];

describe("4. a check-in's presses on an intake's run: opened by its facilitator and an admin, reminded about by nobody, closed by its facilitator and an admin", () => {
  /** Spring Tuesdays' first register, taken: Mo and Gwen there. */
  const taken = () => {
    mock.timers.setTime(DURING_WEEK_ONE.getTime());
    world.db.seed(`courseAttendance/${SPRING}__${TUESDAYS}__w01`, {
      runId: SPRING,
      groupId: TUESDAYS,
      weekNumber: 1,
      occurrence: 1,
      records: { mo: "present", gwen: "present" },
      held: true,
      pushedAt: null,
      pushedByUid: "",
      participantNotes: {},
      notes: "",
      markedByUid: "fern",
      updatedAt: DURING_WEEK_ONE,
    });
  };

  test("Open it for the 2 here, pressed on the register: the group's facilitator and an admin open it on the intake's run and email the two marked there; everybody else is refused at the register's gate, nothing written and nobody emailed", async () => {
    const statuses = {};
    for (const [who] of PERSONAS) {
      w.reset(surveysSeed());
      world.db.poke("users/nadia", { admissionsReviewer: true });
      taken();
      // Only a check-in that is not there yet can be opened: the one in the store is cleared.
      await world.db.collection("surveys").doc(CHECK_IN).delete();
      const before = everything();
      const answer = await ask(who, R.checkIn.POST, { groupId: TUESDAYS }, { body: { session: "w01", people: 2, late: false } });
      statuses[who ?? "signed out"] = answer.status;
      if (CLOSES_IT.includes(who)) {
        assert.deepEqual(answer.body, { ok: true, people: 2, emailed: 2, failed: 0, noAddress: 0 }, who);
        const opened = world.db.read(`surveys/${CHECK_IN}`);
        // Keyed by the term and the intake, under the intake's own course name.
        assert.deepEqual(opened.audience, { kind: "checkIn", roundId: TERM, programmeId: INTAKE, groupId: TUESDAYS, sessionKey: "w01", weekNumber: 1 }, who);
        assert.equal(opened.programmeName, "AGI Strategy", who);
        assert.equal(opened.runId, SPRING, who);
        assert.deepEqual(world.mail.map((message) => [message.to, message.kind, message.surface]).sort(), [
          ["gwen@example.com", "notice", "course-check-in"],
          ["mo@example.com", "notice", "course-check-in"],
        ], who);
      } else {
        assert.equal(everything(), before, `${who}: a refused press wrote something`);
        assert.equal(world.mail.length, 0, `${who}: a refused press emailed somebody`);
      }
    }
    // The group's facilitator and an admin open it; everybody else is refused at the register's gate, as on an Autumn run.
    assert.deepEqual(statuses, {
      zach: 200,
      tess: 403,
      nadia: 403,
      claudia: 403,
      lloyd: 403,
      fern: 200,
      kai: 403,
      mo: 403,
      keira: 403,
      milo: 403,
      noor: 403,
      pia: 403,
      yusuf: 403,
      nico: 403,
      drew: 403,
      nobody: 403,
      "signed out": 401,
    });
  });

  test("Remind the facilitators, which emails them on a programme: through the combined form's own loader, no programme here for anybody, nobody emailed", async () => {
    taken();
    const before = everything();
    for (const [who, what] of PERSONAS) {
      const reminded = await call(who, R.remind.POST, at(), { body: { groupId: TUESDAYS, sessionKey: "w01", emails: 1 } });
      assert.equal(reminded.status, who === null ? 401 : 404, `${what}: remind ${JSON.stringify(reminded.body)}`);
    }
    assert.equal(world.mail.length, 0, "somebody was emailed");
    assert.equal(everything(), before, "something was written");
  });

  test("Close it now, which emails nobody on any run: the group's facilitator and an admin close the intake's check-in, everybody else is refused at the register's gate and changes nothing", async () => {
    // The check-in in the store is written as the opener writes one (the
    // press above opens one through the opener itself).
    for (const [who, what] of PERSONAS) {
      w.reset(surveysSeed());
      world.db.poke("users/nadia", { admissionsReviewer: true });
      taken();
      const before = everything();
      const closed = await ask(who, R.checkInClose.POST, { groupId: TUESDAYS }, { body: { session: "w01" } });
      if (CLOSES_IT.includes(who)) {
        assert.equal(closed.status, 200, `${what}: ${JSON.stringify(closed.body)}`);
        const check = world.db.read(`surveys/${CHECK_IN}`);
        assert.ok(check.closedAt instanceof Date, `${what}: the check-in was not closed`);
        // The check-in's close is the only thing written.
        const changed = world.db.paths().filter((path) => !before.includes(JSON.stringify([path, world.db.read(path)])));
        assert.deepEqual(changed, [`surveys/${CHECK_IN}`], what);
        // Once closed, it is not open to close again.
        const again = await ask(who, R.checkInClose.POST, { groupId: TUESDAYS }, { body: { session: "w01" } });
        assert.deepEqual([again.status, again.body.error], [409, CHECK_IN_REFUSAL.notOpen], what);
      } else {
        assert.equal(closed.status, who === null ? 401 : 403, `${what}: ${JSON.stringify(closed.body)}`);
        assert.equal(everything(), before, `${what}: a refusal wrote something`);
      }
      assert.equal(world.mail.length, 0, `${what}: somebody was emailed`);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. Four more states of somebody on the intake's run
// ---------------------------------------------------------------------------

describe("5. a facilitator who also takes part, the facilitator of an archived group, a session's cover and a track lead", () => {
  /**
   * The four states laid on the world (`fourMoreStates`), Kai's answer to the
   * survey at the end beside the others' (written as the others are, for the
   * reason in this file's header), and the clock back after the run.
   */
  async function withFourStates() {
    await fourMoreStates(w, (ms) => mock.timers.setTime(ms));
    const rows = { [`surveys/${AFTER}`]: world.db.read(`surveys/${AFTER}`) };
    answered(rows, AFTER, "kai", null, TERM);
    for (const [path, doc] of Object.entries(rows)) if (path !== `surveys/${AFTER}`) world.db.seed(path, doc);
    mock.timers.setTime(LATER.getTime());
  }

  test("what the opened views hand the lead and an admin: none of the four named on a survey's views; Ratings lists the facilitator who takes part among that group's fellows, and nothing of the archived group, the cover or the track lead", async () => {
    await withFourStates();
    for (const who of ["tess", "zach"]) {
      for (const [label, Page, params] of [
        ["Before", PAGES.before, at()],
        ["End", PAGES.end, at()],
        ["Follow-ups", PAGES.followUps, at()],
        ["the results at the end", PAGES.results, at({ surveyId: AFTER })],
      ]) {
        const page = await draw(who, Page, params);
        assertNamesNobody(served(page), `${who}, ${label}`, ["kai", "tomas", "iris", "rhea"]);
      }
      // The survey at the end counts Kai's answer with the others', and names nobody.
      assert.ok((await draw(who, PAGES.end, at())).text.includes("4 of 4 answered"), who);
      const ratings = await draw(who, PAGES.ratings, at());
      assert.ok(ratings.text.includes("Kai Robertson"), `${who}: Kai, a fellow of Spring Tuesdays`);
      for (const absent of ["Spring Fridays", "Tomas Rey", "Iris Walker", "Rhea Vance"]) {
        assert.ok(!ratings.text.includes(absent), `${who}: ${absent}`);
      }
      const reports = await draw(who, PAGES.reports, at());
      for (const absent of ["Spring Fridays", "Tomas Rey", "Iris Walker", "Rhea Vance"]) {
        assert.ok(!reports.text.includes(absent), `${who}: ${absent} on the reports`);
      }
    }
  });

  test("what each of the four is handed: no view of the intake's surveys, sent away by the admissions pages' gate", async () => {
    await withFourStates();
    for (const who of ["kai", "tomas", "iris", "rhea"]) {
      for (const [label, Page, params] of [...OPENED.map(([name, Page, params]) => [name, Page, params]), ["the tab", PAGES.overview, at()], ["Check-ins", PAGES.checkIns, at()]]) {
        assert.equal((await draw(who, Page, params)).to, "/dashboard", `${who}: ${label}`);
      }
    }
  });

  test("a rating: the lead rates the facilitator who takes part; the archived group's facilitator, the cover and the track lead rate nobody; nobody is emailed", async () => {
    await withFourStates();
    const rated = await ask("tess", R.rating.POST, { groupId: TUESDAYS }, { body: { uid: "kai", answers: { f2: 4 } } });
    assert.equal(rated.status, 200, JSON.stringify(rated.body));
    const before = everything();
    for (const [who, groupId, uid] of [
      ["tomas", FRIDAYS, "mo"],
      ["iris", TUESDAYS, "mo"],
      ["rhea", TUESDAYS, "mo"],
      // Kai facilitates Spring Thursdays, and only takes part in Tuesdays.
      ["kai", TUESDAYS, "mo"],
    ]) {
      const answer = await ask(who, R.rating.POST, { groupId }, { body: { uid, answers: { f2: 3 } } });
      assert.equal(answer.status, 403, `${who}: ${JSON.stringify(answer.body)}`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});
