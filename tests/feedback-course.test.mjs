/**
 * THE WHOLE COURSE, the third view of an intake's Feedback tab: who opens
 * it, what each reader is handed, and the Surveys tab's views it takes the
 * place of for an intake.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs` (Spring 2027's AGI Strategy
 * intake, which Tess leads and Lloyd reviews) with the clock on Mon 1 Mar
 * 2027, the run's sessions over. On top of it: the intake's before survey
 * and its survey at the end, paired, each answered by three people; two
 * readings of week 2, one rated by three people and one by two; the
 * course's leaving survey, opened, with one answer; two anonymous entries
 * naming the intake and one naming another course; somebody who gave a place
 * back before the course began.
 *
 * Held:
 *
 *  1. WHO OPENS IT: an admin, the intake's lead and a co-lead who stands;
 *     the reviewer is told the tab is the lead's and admins'; a co-lead whose
 *     standing has ended and the lead of another course see no programme;
 *     everybody else is sent away by the admissions pages' gate; a combined
 *     form's programme has none. Drawing it writes nothing.
 *  2. WHAT EACH CARD SAYS, for the lead and an admin.
 *  3. WHO RECEIVES WHAT: the lead's whole page, drawn and as props, holds
 *     nothing that is an admin's alone (anonymous feedback, a leaving
 *     answer's key or "Whose is this?"), no name or account of anybody who
 *     answered, and no answer's time; a lead with one leaving answer is
 *     handed its words from the first, and nothing else about it.
 *  4. THE BEACON: the view's first child, no key, the same on every draw.
 *  5. THE FORWARDS: an intake's Before, End and Follow-ups lead here; a
 *     combined form's are as before. The switch leads here.
 *  G. THE GUARD: what the loader hands each reader, key by key, both ways,
 *     with a red case.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGI, INTAKE, INTAKE_PATH, PERSONAS, PROGRAMME_PATH, ROUND, SPRING, TERM, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { weekDoc } from "./lib/memberPagesWorld.mjs";
import { withEveryRequired } from "./lib/surveyAnswers.mjs";
import { makeWeeksTabWorld, textOf } from "./lib/weeksTabWorld.mjs";

/** Mon 1 Mar 2027 at noon in London: the Spring run's sessions are over. */
const NOW = new Date("2027-03-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__feedbackCourse");
const { world, draw, tabsPage, loadTs } = w;

const PAGES = {
  course: await tabsPage("feedback", "course", "page.tsx"),
  before: await tabsPage("surveys", "before", "page.tsx"),
  end: await tabsPage("surveys", "end", "page.tsx"),
  followUps: await tabsPage("surveys", "follow-ups", "page.tsx"),
  participants: await tabsPage("feedback", "page.tsx"),
};
const { templateItems, courseLeavingItems } = await loadTs(join("lib", "surveys", "templates.ts"));
const items = await loadTs(join("lib", "surveys", "items.ts"));
const { FEEDBACK_REFUSAL } = await loadTs(join("lib", "surveys", "feedbackTab", "words.ts"));
const { COURSE_WORDS } = await loadTs(join("lib", "surveys", "feedbackTab", "courseWords.ts"));
const { RETRO_ANONYMITY_FLOOR } = await loadTs(join("lib", "firestore", "courseTemplates.ts"));
const { wholeCoursePage } = await loadTs(join("lib", "surveys", "feedbackTab", "course.ts"));
const { openFeedbackTab } = await loadTs(join("lib", "surveys", "feedbackTab", "frame.ts"));

const BEFORE = "agi-sp27-before__srv00101";
const AFTER = "agi-sp27-after__srv00102";
const LEAVING = "agi-sp27-leaving__srv00103";
const SENT_BEFORE = new Date("2027-02-01T10:00:00Z");
const SENT_AFTER = new Date("2027-02-24T10:00:00Z");

/** Words written into the records, each of which a reader is or is not handed. */
const SAID = {
  leaving: ["A quieter room would have helped.", "Fewer readings in the third week.", "Later start times.", "More time between sessions.", "Sessions nearer my halls."],
  anonymous: ["The emails arrived too late to prepare.", "Could the slides go out the day before?"],
  elsewhere: "About another course altogether.",
};
/** Who answered the intake's before and after surveys, and their names. */
const ANSWERED = { mo: "Mo Lindgren", gwen: "Gwen Price", paula: "Paula Grant" };
/** Who answered the leaving survey, in order. */
const LEAVERS = { milo: "Milo Grant", noor: "Noor Hassan", keira: "Keira Doyle", lena: "Lena Fischer", pia: "Pia Lund" };

/** A survey of the course, as the store keeps one once it has gone out (or not, with `sentAt` null). */
function surveyDoc(kind, { name, sentAt, closesAt = null, pairOf = null, audience = { kind: "programme", roundId: TERM, programmeId: INTAKE }, items: surveyItems }) {
  return {
    kind,
    privacy: "confidential",
    name,
    title: name,
    intro: "",
    items: surveyItems ?? templateItems(kind, "fellowship", null),
    minutes: 5,
    audience,
    programmeName: "AGI Strategy",
    programmeKind: "fellowship",
    runId: SPRING,
    pairOf,
    strand: null,
    closesAt,
    closedAt: null,
    namesOffOn: "2029-02-18",
    namesOffAt: null,
    firstSentAt: sentAt,
    presses: sentAt ? [{ id: "press-1", kind: "first", at: sentAt, count: 4, byUid: "zach" }] : [],
    reached: kind === "leaving" ? 6 : 0,
    tests: { survey: null, reminder: null },
    testToken: null,
    createdByUid: "zach",
    createdAt: SENT_BEFORE,
    updatedAt: SENT_BEFORE,
  };
}

/** The first question answered in words. */
const textQuestionOf = (surveyItems) => items.surveyQuestionsOf(items.sanitizeSurveyItems(surveyItems)).find((question) => question.type === "longText" || question.type === "shortText");

/** One person's answers, as the answer route keeps them: every required question, and `text` for the first in words. */
function answered(seed, surveyId, uid, text = null) {
  const survey = seed[`surveys/${surveyId}`];
  const words = textQuestionOf(survey.items);
  const given = text ? { [words.id]: { type: "text", text } } : {};
  seed[`surveyAnswers/${surveyId}__${uid}`] = {
    surveyId,
    roundId: TERM,
    respondent: { kind: "account", uid },
    answers: withEveryRequired(items, survey.items, given),
    fills: [],
    sentAt: new Date(survey.firstSentAt.getTime() + 3600 * 1000),
    via: "link",
    afterFirstSession: false,
  };
}

function courseSeed() {
  const seed = intakeHubSeed();
  seed[`surveys/${BEFORE}`] = surveyDoc("before", { name: "AGI Strategy, Spring 2027: before", sentAt: SENT_BEFORE, closesAt: new Date("2027-02-08T23:59:00Z") });
  seed[`surveys/${AFTER}`] = surveyDoc("after", { name: "AGI Strategy, Spring 2027: at the end", sentAt: SENT_AFTER, closesAt: new Date("2027-03-05T23:59:00Z"), pairOf: BEFORE });
  for (const uid of Object.keys(ANSWERED)) {
    answered(seed, BEFORE, uid);
    answered(seed, AFTER, uid);
  }
  seed[`surveys/${LEAVING}`] = surveyDoc("leaving", {
    name: "AGI Strategy, Spring 2027: leaving",
    sentAt: SENT_BEFORE,
    audience: { kind: "leaving", roundId: TERM, programmeId: INTAKE },
    items: courseLeavingItems(),
  });
  answered(seed, LEAVING, "milo", SAID.leaving[0]);
  // Week 2's first reading rated by three people, its second by two.
  seed[`courseRuns/${SPRING}/weeks/w02`] = weekDoc(2, true);
  for (const [uid, itemId, rating] of [["mo", "w2r1", 5], ["gwen", "w2r1", 4], ["paula", "w2r1", 5], ["mo", "w2r2", 1], ["gwen", "w2r2", 2]]) {
    seed[`courseProgress/${SPRING}__${uid}__${itemId}`] = { runId: SPRING, uid, weekNumber: 2, itemKind: "material", itemId, completed: true, rating, privateNote: "", hasPublicComment: false };
  }
  // Anonymous feedback from the foot of a page: two entries naming the intake, one naming another course.
  const entry = (words, programme) => ({ words, day: "2027-02-20", roundId: programme.roundId, programmeId: programme.programmeId, programmeName: "AGI Strategy", week: 2, about: "" });
  seed["societyFeedback/kept00a1"] = entry(SAID.anonymous[0], { roundId: TERM, programmeId: INTAKE });
  seed["societyFeedback/kept00a2"] = entry(SAID.anonymous[1], { roundId: TERM, programmeId: INTAKE });
  seed["societyFeedback/kept00a3"] = entry(SAID.elsewhere, { roundId: ROUND, programmeId: AGI });
  // Somebody sent a place who gave it back before the first session.
  seed["users/ruth"] = { uid: "ruth", email: "ruth@example.com", displayName: "Ruth Calder", role: "member", profile: { preferredName: "Ruth" } };
  seed[`intakeApplications/${TERM}__${INTAKE}__ruth`] = {
    termId: TERM,
    intakeId: INTAKE,
    uid: "ruth",
    courseId: null,
    email: "ruth@example.com",
    displayName: "Ruth Calder",
    via: "form",
    stage: "sent",
    answers: {},
    sharedSnapshot: null,
    sentAt: new Date("2027-01-20T10:00:00Z"),
    afterDeadline: false,
    createdAt: new Date("2027-01-18T10:00:00Z"),
    updatedAt: new Date("2027-01-31T10:00:00Z"),
    result: { outcome: "accept", sentAt: new Date("2027-01-29T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null },
    reply: { answer: "cannot", at: new Date("2027-01-31T10:00:00Z"), reason: "" },
  };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(courseSeed());
  world.db.poke("users/nadia", { admissionsReviewer: true });
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const at = (over = {}) => ({ roundId: TERM, programmeId: INTAKE, ...over });
const linksIn = (html) => [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map((match) => ({ href: match[1].replaceAll("&amp;", "&"), text: match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() }));
const coLeads = (...uids) => {
  world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: uids });
  for (const uid of uids) world.db.poke(`users/${uid}`, { admissionsReviewer: true });
};
/** Everything a drawn page hands its reader's browser: its HTML and every prop of what the page returned. */
const handed = (page) => `${page.html}\n${JSON.stringify(page.element, (key, value) => (typeof value === "function" ? `[${value.name}]` : value))}`;
/**
 * Four more answers to the leaving survey, five in all. Each is sent earlier
 * the later its words come in their order (the first answer, seeded above,
 * is the last sent), so an order by time and an order by words differ.
 */
const fiveLeavers = () => {
  const seed = { [`surveys/${LEAVING}`]: world.db.read(`surveys/${LEAVING}`) };
  Object.keys(LEAVERS).slice(1).forEach((uid, index) => {
    answered(seed, LEAVING, uid, SAID.leaving[index + 1]);
    seed[`surveyAnswers/${LEAVING}__${uid}`].sentAt = new Date(SENT_BEFORE.getTime() + (40 - index * 10) * 60 * 1000);
  });
  for (const [path, doc] of Object.entries(seed)) if (path.startsWith("surveyAnswers/")) world.db.seed(path, doc);
};
/** One card's words, by the id of its heading. */
const cardText = (html, id) => textOf(new RegExp(`<section[^>]*aria-labelledby="${id}"[^>]*>(.*?)</section>`, "s").exec(html)?.[1] ?? "");
/** The loader's answer for one reader, as the page asks it. */
async function loaded(who) {
  const user = w.sessionFor(who);
  const opening = await openFeedbackTab(world.db, user, TERM, INTAKE, new Date());
  assert.equal(opening.status, "ok", who);
  return wholeCoursePage(world.db, opening, user);
}

// ---------------------------------------------------------------------------
// 1. Who opens it
// ---------------------------------------------------------------------------

describe("1. who opens The whole course", () => {
  test("an admin and the intake's lead open it; its reviewer is told it is theirs; everybody else as on any intake page; nothing is written", async () => {
    const before = everything();
    for (const [who, what] of PERSONAS) {
      const page = await draw(who, PAGES.course, at());
      if (who === "zach" || who === "tess") {
        assert.equal(page.to, null, what);
        assert.ok(page.text.includes(COURSE_WORDS.before) && page.text.includes(COURSE_WORDS.after), `${what}: ${page.text}`);
      } else if (who === "lloyd") {
        assert.ok(page.text.includes(FEEDBACK_REFUSAL.title), `${what}: ${page.text}`);
        assert.ok(!page.text.includes(COURSE_WORDS.before), what);
      } else if (who === "nadia" || who === "claudia") {
        assert.match(page.text, /There is no programme here/, what);
      } else {
        assert.equal(page.to, "/dashboard", what);
      }
    }
    assert.equal(everything(), before, "drawing the view wrote something");
  });

  test("a co-lead who stands reads the lead's very page; once their standing has ended, and for the lead of another course, nothing of it", async () => {
    coLeads("yusuf");
    const lead = await draw("tess", PAGES.course, at());
    const co = await draw("yusuf", PAGES.course, at());
    assert.equal(co.to, null);
    assert.equal(co.text, lead.text, "the co-lead's page is the lead's");
    world.db.poke("users/yusuf", { suRecognised: false });
    for (const who of ["yusuf", "nadia"]) {
      const page = await draw(who, PAGES.course, at());
      assert.ok(!page.text.includes(COURSE_WORDS.before) && !page.html.includes(SAID.leaving[0]), `${who}: ${page.text}`);
    }
  });

  test("a programme of a combined form has no such view, for its lead and an admin", async () => {
    for (const who of ["claudia", "zach"]) {
      const page = await draw(who, PAGES.course, { roundId: ROUND, programmeId: AGI });
      assert.match(page.text, /There is no programme here/, who);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. What each card says
// ---------------------------------------------------------------------------

describe("2. the cards", () => {
  test("Before the course: how many answered, the way to every question, and the questions asked again at the end as totals", async () => {
    const mine = items.surveyQuestionsOf(items.sanitizeSurveyItems(templateItems("before", "fellowship", null)));
    const again = new Set(items.surveyQuestionsOf(items.sanitizeSurveyItems(templateItems("after", "fellowship", null))).map((question) => question.id));
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.course, at());
      assert.ok(page.text.includes("Before the course 3 of 4 answered"), page.text);
      assert.ok(linksIn(page.html).some((link) => link.href === `${INTAKE_PATH}/surveys/${BEFORE}` && link.text === COURSE_WORDS.readEvery), who);
      for (const question of mine) {
        const drawn = page.html.includes(`>${question.title.replaceAll("’", "’")}</summary>`);
        const shouldBe = again.has(question.id) && question.type !== "longText" && question.type !== "shortText";
        assert.equal(drawn, shouldBe, `${who}: ${question.id} ${question.title}`);
      }
      // A bar's words: how many chose it of how many answered the question.
      assert.match(page.text, /\b[0-3] of 3\b/);
    }
  });

  test("After the course: each question asked both times beside the answers from before, once somebody has answered; before that, what will show", async () => {
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.course, at());
      assert.ok(page.text.includes("After the course 3 of 4 answered"), page.text);
      assert.ok(page.text.includes("Of the 3 who answered it both times"), page.text);
      assert.ok(!page.text.includes(COURSE_WORDS.changedTitle), who);
      assert.ok(linksIn(page.html).some((link) => link.href === `${INTAKE_PATH}/surveys/${AFTER}`), who);
    }
    // Sent, nobody has answered: what will show, and the form's line only once the course has its anonymous form.
    for (const uid of Object.keys(ANSWERED)) await world.db.collection("surveyAnswers").doc(`${AFTER}__${uid}`).delete();
    let page = await draw("tess", PAGES.course, at());
    assert.ok(page.text.includes(`${COURSE_WORDS.changedTitle} ${COURSE_WORDS.changedAsks}`), page.text);
    assert.ok(!page.text.includes(COURSE_WORDS.changedForm), page.text);
    world.db.seed(`anonymousFeedbackForms/${AFTER}`, { roundId: TERM, programmeId: INTAKE, runId: SPRING, programmeName: "AGI Strategy", programmeKind: "fellowship", token: "b".repeat(43), opensAt: SENT_AFTER, closesAt: new Date("2027-03-06T23:59:00Z"), closedAt: null });
    page = await draw("tess", PAGES.course, at());
    assert.ok(page.text.includes(`${COURSE_WORDS.changedAsks} ${COURSE_WORDS.changedForm}`), page.text);
    // Made and not sent: "Not sent yet"; an admin has the way to its questions, the lead none.
    world.db.poke(`surveys/${AFTER}`, { firstSentAt: null, presses: [] });
    const lead = await draw("tess", PAGES.course, at());
    const admin = await draw("zach", PAGES.course, at());
    assert.ok(lead.text.includes(`After the course ${COURSE_WORDS.notSent}`), lead.text);
    assert.ok(!linksIn(lead.html).some((link) => link.text === COURSE_WORDS.seeQuestions), "the lead has no page of a survey's questions");
    assert.ok(linksIn(admin.html).some((link) => link.href === `/admin/surveys/${AFTER}/questions` && link.text === COURSE_WORDS.seeQuestions));
    // Not made: said so.
    await world.db.collection("surveys").doc(AFTER).delete();
    assert.ok((await draw("tess", PAGES.course, at())).text.includes(`After the course ${COURSE_WORDS.notMade}`));
  });

  test("with two surveys at the end, the one that went out and one made after it, the form's line and the way to its questions are the one that went out", async () => {
    const LATER = "agi-sp27-after__srv00104";
    for (const uid of Object.keys(ANSWERED)) await world.db.collection("surveyAnswers").doc(`${AFTER}__${uid}`).delete();
    world.db.seed(`anonymousFeedbackForms/${AFTER}`, { roundId: TERM, programmeId: INTAKE, runId: SPRING, programmeName: "AGI Strategy", programmeKind: "fellowship", token: "c".repeat(43), opensAt: SENT_AFTER, closesAt: new Date("2027-03-06T23:59:00Z"), closedAt: null });
    const made = new Date("2027-02-26T10:00:00Z");
    world.db.seed(`surveys/${LATER}`, { ...surveyDoc("after", { name: "AGI Strategy, Spring 2027: at the end, a copy", sentAt: null, pairOf: BEFORE }), createdAt: made, updatedAt: made });
    const admin = await draw("zach", PAGES.course, at());
    assert.ok(linksIn(admin.html).some((link) => link.href === `/admin/surveys/${AFTER}/questions` && link.text === COURSE_WORDS.seeQuestions), admin.html);
    assert.ok(!admin.html.includes(LATER), "nothing of the one made after it");
    for (const page of [admin, await draw("tess", PAGES.course, at())]) {
      assert.ok(page.text.includes(`${COURSE_WORDS.changedAsks} ${COURSE_WORDS.changedForm}`), page.text);
    }
  });

  test("How each reading landed: by week, an average from three ratings, else how many so far", async () => {
    assert.equal(RETRO_ANONYMITY_FLOOR, 3, "the words say 3");
    const titles = weekDoc(2, true).materials;
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.course, at());
      assert.ok(page.text.includes(`${titles[0].title} 2 Rated 4.7 of 5 by 3`), page.text);
      assert.ok(page.text.includes(`${titles[2].title} 2 ${COURSE_WORDS.showsFrom} 2 answers so far`), page.text);
      assert.ok(!page.text.includes(titles[1].title), "a source nobody rated is left out");
    }
  });

  test("anonymous feedback naming the course, for an admin alone; the lead's page has no such card", async () => {
    const admin = await draw("zach", PAGES.course, at());
    assert.ok(admin.text.includes(`${COURSE_WORDS.anonymous} 2 ${COURSE_WORDS.onlyAdmins} ${COURSE_WORDS.anonymousLine}`), admin.text);
    for (const words of SAID.anonymous) assert.ok(admin.text.includes(`“${words}”`), words);
    assert.ok(!admin.html.includes(SAID.elsewhere), "another course's entry");
    const lead = await draw("tess", PAGES.course, at());
    assert.ok(!lead.text.includes(COURSE_WORDS.anonymous) && !lead.text.includes(COURSE_WORDS.onlyAdmins), lead.text);
  });

  test("why people gave a place back or left: an admin reads the words from the first, with Whose is this?; the lead reads them from the first too, without a way to a name; both in the order of their words", async () => {
    const admin = await draw("zach", PAGES.course, at());
    assert.ok(admin.text.includes(`${COURSE_WORDS.leaving} 1 From the leaving survey. Only NAISI’s admins can see who said what. Tess, who leads the course, sees the same answers without names. The survey says so. Each opening is recorded.`), admin.text);
    assert.ok(admin.text.includes(`“${SAID.leaving[0]}”`) && admin.text.includes("Whose is this?"), admin.text);
    assert.ok(admin.text.includes("1 person gave a place back before the course began. What they said is on their page under People."), admin.text);
    const lead = await draw("tess", PAGES.course, at());
    assert.ok(lead.text.includes(`${COURSE_WORDS.leaving} 1 ${COURSE_WORDS.leadLeavingLine}`), lead.text);
    assert.ok(lead.text.includes(`“${SAID.leaving[0]}”`), "the lead reads the first answer's words");
    assert.ok(lead.text.includes("1 person gave a place back before the course began."), lead.text);
    assert.ok(!lead.text.includes("Whose is this?") && !lead.text.includes("Their words show from"), lead.text);
    fiveLeavers();
    for (const who of ["tess", "zach"]) {
      const page = await draw(who, PAGES.course, at());
      const places = SAID.leaving.map((words) => page.text.indexOf(`“${words}”`));
      assert.ok(places.every((place) => place >= 0), `${who}: ${page.text}`);
      assert.deepEqual([...places].sort((a, b) => a - b), places, `${who}: in the order of their words, never of when they came`);
      assert.equal(page.text.includes("Whose is this?"), who === "zach", who);
    }
  });

  test("anonymous feedback counts every kept entry naming THIS course, never only what the admins' own page's window of the current term holds", async () => {
    // Kept on a day long before the term the admins' own page shows (it reads from that term's opening day).
    world.db.seed("societyFeedback/kept00a4", { words: "Kept from long before this term.", day: "2025-06-02", roundId: TERM, programmeId: INTAKE, programmeName: "AGI Strategy", week: null, about: "" });
    const admin = await draw("zach", PAGES.course, at());
    assert.ok(admin.text.includes(`${COURSE_WORDS.anonymous} 3 ${COURSE_WORDS.onlyAdmins}`), admin.text);
    for (const words of [...SAID.anonymous, "Kept from long before this term."]) assert.ok(admin.text.includes(`“${words}”`), words);
    assert.ok(!admin.html.includes(SAID.elsewhere), "another course's entry");
    assert.ok(!(await draw("tess", PAGES.course, at())).html.includes("Kept from long before"), "nothing of it for the lead");
  });

  test("every lead who stands is named in the admin's line, the verbs agreeing; none, and the sentence is left out", async () => {
    coLeads("yusuf");
    assert.ok((await draw("zach", PAGES.course, at())).text.includes("Tess and Yusuf, who lead the course, see the same answers without names."));
    world.db.poke("users/yusuf", { suRecognised: false });
    assert.ok((await draw("zach", PAGES.course, at())).text.includes("Tess, who leads the course, sees the same answers without names."));
    world.db.poke("users/tess", { suRecognised: false, role: "member" });
    const none = await draw("zach", PAGES.course, at());
    assert.ok(none.text.includes("From the leaving survey. Only NAISI’s admins can see who said what. The survey says so. Each opening is recorded."), none.text);
  });
});

// ---------------------------------------------------------------------------
// 3. Who receives what
// ---------------------------------------------------------------------------

describe("3. who receives what", () => {
  test("the lead's whole page, drawn and as props, holds nothing that is an admin's alone, no name or account of anybody who answered, and no answer's time", async () => {
    for (const five of [false, true]) {
      if (five) fiveLeavers();
      for (const who of ["tess", "yusuf"]) {
        if (who === "yusuf") coLeads("yusuf");
        const all = handed(await draw(who, PAGES.course, at()));
        for (const words of [...SAID.anonymous, SAID.elsewhere, COURSE_WORDS.onlyAdmins, "Whose is this?", "SeeWho", "Tess, who leads the course, sees", "Each opening is recorded.", "The survey says so."]) assert.ok(!all.includes(words), `${who}: ${words}`);
        assert.ok(all.includes(SAID.leaving[0]), `${who}: the first leaving answer's words`);
        assert.ok(!all.includes(LEAVING), `${who}: the leaving survey's id`);
        for (const [uid, name] of Object.entries({ ...ANSWERED, ...LEAVERS, ruth: "Ruth Calder" })) {
          assert.ok(!new RegExp(`\\b${uid}\\b`).test(all), `${who}: ${uid}'s account`);
          assert.ok(!all.includes(name) && !new RegExp(`\\b${name.split(" ")[0]}\\b`).test(all), `${who}: ${name}`);
        }
        for (const id of world.db.paths().filter((path) => path.startsWith("surveyAnswers/") || path.startsWith("societyFeedback/")).map((path) => path.split("/")[1])) {
          assert.ok(!all.includes(id), `${who}: the id ${id}`);
        }
        assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(all), `${who}: a time`);
      }
    }
  });

  test("a lead with ONE leaving answer is handed its words and nothing else about it: no name, account, answer's id, survey id, week, group, time, or count of who has not answered", async () => {
    // A time of this test's own for the one answer, so any form of it would show.
    const SENT = new Date("2027-02-17T15:42:00Z");
    world.db.poke(`surveyAnswers/${LEAVING}__milo`, { sentAt: SENT });
    const question = textQuestionOf(courseLeavingItems());
    for (const who of ["tess", "yusuf"]) {
      if (who === "yusuf") coLeads("yusuf");
      const page = await draw(who, PAGES.course, at());
      // The card, word for word: its heading and count, the lead's line, the question, the one answer's words, the count who gave a place back.
      assert.equal(
        cardText(page.html, "whole-course-leaving"),
        `${COURSE_WORDS.leaving} 1 ${COURSE_WORDS.leadLeavingLine} ${question.title} “${SAID.leaving[0]}” 1 person gave a place back before the course began. What they said is on their page under People.`,
        who,
      );
      const all = handed(page);
      for (const what of ["milo", "Milo", `${LEAVING}__milo`, LEAVING, "Whose is this?", "SeeWho", SENT.toISOString(), String(SENT.getTime()), "17 Feb", "3:42", "3.42", "15:42", "Left in week", "of 6"]) {
        assert.ok(!all.includes(what), `${who}: ${what}`);
      }
    }
  });

  test("an admin's browser receives each leaving answer's key only beside it, for Whose is this?, and no name until that press is recorded", async () => {
    const page = await draw("zach", PAGES.course, at());
    const all = handed(page);
    assert.ok(all.includes(SAID.leaving[0]) && all.includes(SAID.anonymous[0]));
    assert.ok(!all.includes("Milo") && !all.includes("Ruth"), "no name of anybody who answered or gave a place back");
    assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(all), "no answer's time");
    // What Whose is this? opened stays beside its own answer: its item is keyed by the answer's id, never its place.
    const source = readFileSync(join(import.meta.dirname, "..", "src", "features", "applications", "feedback", "course", "WholeCourse.tsx"), "utf8");
    assert.match(source, /key=\{whose && entry\.key \? `whose-\$\{entry\.key\}` : `quote-\$\{at\}`\}/);
    assert.equal((source.match(/<SeeWho\b/g) ?? []).length, 1, "one Whose is this?, inside the keyed item");
  });
});

// ---------------------------------------------------------------------------
// 4. The beacon
// ---------------------------------------------------------------------------

/** Where each beacon sits in what the page returned, with each element's key. */
function beaconPlaces(element) {
  const nameOf = (type) => (typeof type === "string" ? type : (type?.name ?? String(type)));
  const places = [];
  const visit = (node, trail) => {
    if (Array.isArray(node)) return node.forEach((child, index) => visit(child, [...trail, `[${index}]`]));
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const here = [...trail, `${nameOf(node.type)}${node.key === null || node.key === undefined ? "" : `#${node.key}`}`];
    if (nameOf(node.type) === "LookedAtBeacon") places.push({ at: here.join(" > "), props: node.props });
    visit(node.props?.children, here);
  };
  visit(element, []);
  return places;
}

describe("4. the beacon", () => {
  test("the view's first child, with no key on it or above it, naming the course view and handed the draw's moment; a change of the address's query does not move or re-make it; a refusal draws none", async () => {
    for (const who of ["tess", "zach"]) {
      const places = [];
      for (const query of [{}, { week: "2" }, { week: "9" }, { view: "x" }]) {
        const found = beaconPlaces((await draw(who, PAGES.course, at(), { searchParams: query })).element);
        assert.equal(found.length, 1, `${who}: ${JSON.stringify(query)}`);
        places.push(found[0].at);
        assert.deepEqual(found[0].props, { runId: SPRING, view: "course", drawnAt: NOW.getTime() });
      }
      assert.deepEqual([...new Set(places)], ["div > [0] > LookedAtBeacon"], who);
    }
    assert.deepEqual(beaconPlaces((await draw("lloyd", PAGES.course, at())).element), []);
  });
});

// ---------------------------------------------------------------------------
// 5. The forwards
// ---------------------------------------------------------------------------

describe("5. the forwards", () => {
  test("an intake's Before, End and Follow-ups lead its lead and admins here; its reviewer is refused as before; a combined form's views open as before", async () => {
    for (const Page of [PAGES.before, PAGES.end, PAGES.followUps]) {
      for (const who of ["tess", "zach"]) assert.equal((await draw(who, Page, at())).to, `${INTAKE_PATH}/feedback/course`, who);
      const reviewer = await draw("lloyd", Page, at());
      assert.equal(reviewer.to, null);
      assert.ok(!reviewer.html.includes("feedback/course"));
      const autumn = await draw("claudia", Page, { roundId: ROUND, programmeId: AGI });
      assert.equal(autumn.to, null);
      assert.ok(autumn.html.includes(`${PROGRAMME_PATH}/surveys/before`), "a combined form's row of views");
    }
  });

  test("the switch's third view leads here, from every view of the tab", async () => {
    for (const Page of [PAGES.participants, PAGES.course]) {
      const page = await draw("tess", Page, at());
      const nav = /<nav[^>]*aria-label="Feedback views"[^>]*>(.*?)<\/nav>/s.exec(page.html)?.[1] ?? "";
      assert.equal(linksIn(nav)[2].href, `${INTAKE_PATH}/feedback/course`);
    }
  });
});

// ---------------------------------------------------------------------------
// G. The guard: what the loader hands each reader
// ---------------------------------------------------------------------------

/**
 * Every key the loader may hand, with who may be handed it. "both" is the
 * lead and an admin; "admin" an admin alone (present, not null, for an admin;
 * null or absent for the lead).
 */
const KEYS = {
  runId: ["both", "the run's id, for the beacon's address"],
  reader: ["both", "admin or lead: who the page is drawn for"],
  views: ["both", "the switch's three views"],
  "views.key": ["both", "a view's name"],
  "views.label": ["both", "the switch's words"],
  "views.short": ["both", "the switch's words on a phone"],
  "views.href": ["both", "a view's address on this site"],
  before: ["both", "Before the course"],
  "before.state": ["both", "made, sent or not"],
  "before.answered": ["both", "how many answered of how many"],
  "before.href": ["both", "the survey's results page under the tab"],
  "before.questions": ["both", "the questions asked again at the end"],
  "before.questions.id": ["both", "a question's fixed id"],
  "before.questions.title": ["both", "a question's words"],
  "before.questions.groups": ["both", "a grid's lines, else one"],
  "before.questions.groups.heading": ["both", "a line's words"],
  "before.questions.groups.bars": ["both", "the totals"],
  "before.questions.groups.bars.label": ["both", "an answer's words"],
  "before.questions.groups.bars.count": ["both", "how many chose it"],
  "before.questions.groups.bars.share": ["both", "its share of the people who answered"],
  "before.questions.groups.bars.words": ["both", "how many chose it, of how many answered"],
  after: ["both", "After the course"],
  "after.state": ["both", "made, sent or not"],
  "after.answered": ["both", "how many answered of how many"],
  "after.questionsHref": ["admin", "the admins' page of its questions"],
  "after.resultsHref": ["both", "the survey's results page under the tab"],
  "after.changes": ["both", "each question asked both times"],
  "after.changes.id": ["both", "a question's fixed id"],
  "after.changes.title": ["both", "a question's words"],
  "after.changes.lines": ["both", "the Results' words for how it changed"],
  "after.changes.rows": ["both", "a grid's lines"],
  "after.changes.rows.label": ["both", "a line's words"],
  "after.changes.rows.words": ["both", "how the line changed"],
  "after.changes.table": ["both", "a choice's counts then and now"],
  "after.changes.table.label": ["both", "an answer's words"],
  "after.changes.table.before": ["both", "a count"],
  "after.changes.table.after": ["both", "a count"],
  "after.namesOff": ["both", "whether answers still pair"],
  "after.form": ["both", "whether the course has its anonymous form"],
  readings: ["both", "How each reading landed"],
  "readings.weekNumber": ["both", "the reading's week"],
  "readings.title": ["both", "the reading's title"],
  "readings.rated": ["both", "its average and how many rated it, from three"],
  "readings.soFar": ["both", "how many have rated it, below three"],
  anonymous: ["admin", "anonymous feedback naming the course"],
  "anonymous.count": ["admin", "how many entries"],
  "anonymous.entries": ["admin", "each entry's words"],
  leaving: ["both", "why people gave a place back or left"],
  "leaving.count": ["both", "how many answered the leaving survey"],
  "leaving.line": ["both", "who reads what, in the reader's own words"],
  "leaving.surveyId": ["admin", "for Whose is this?"],
  "leaving.comments": ["both", "the written answers, from the first, for the lead as for an admin"],
  "leaving.comments.questionId": ["both", "the question's fixed id"],
  "leaving.comments.title": ["both", "the question's words"],
  "leaving.comments.items": ["both", "the answers"],
  "leaving.comments.items.text": ["both", "an answer's words"],
  "leaving.comments.items.key": ["admin", "the answer's id, for Whose is this?"],
  "leaving.gaveBack": ["both", "how many gave a place back"],
  foot: ["both", "the foot's words"],
};

/** Every key path in a value, arrays walked through, with whether any value at it is present (not null). */
function keysOf(value, path = "", out = new Map()) {
  if (Array.isArray(value)) {
    for (const each of value) keysOf(each, path, out);
    return out;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const [key, inner] of Object.entries(value)) {
      const here = path ? `${path}.${key}` : key;
      out.set(here, (out.get(here) ?? false) || (inner !== null && inner !== undefined));
      keysOf(inner, here, out);
    }
  }
  return out;
}

/** What is wrong with a reader's view against the list: an unlisted key, an admin's key present for the lead, a time. */
function problemsOf(view, reader) {
  const problems = [];
  for (const [key, present] of keysOf(view)) {
    const listed = KEYS[key];
    if (!listed) problems.push(`unlisted ${key}`);
    else if (reader === "lead" && listed[0] === "admin" && present) problems.push(`the lead is handed ${key}`);
  }
  const walk = (value) => {
    if (value instanceof Date) problems.push("a time");
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
    else if (typeof value === "string" && (/\d{4}-\d{2}-\d{2}T/.test(value) || Object.keys({ ...ANSWERED, ...LEAVERS }).includes(value))) problems.push(`the value ${value}`);
  };
  walk(view);
  return problems;
}

describe("G. the guard", () => {
  test("the loader hands each reader only the keys listed, the lead none of an admin's, no time and no account; every listed key is handed to somebody", async () => {
    fiveLeavers();
    const seen = new Map();
    for (const who of ["tess", "zach"]) {
      const view = await loaded(who);
      assert.deepEqual(problemsOf(view, who === "zach" ? "admin" : "lead"), [], who);
      for (const [key, present] of keysOf(view)) if (present) seen.set(key, [...(seen.get(key) ?? []), who]);
    }
    // Both ways: every key on the list is handed in this world, an admin's to the admin alone.
    world.db.poke(`surveys/${AFTER}`, { firstSentAt: null, presses: [] });
    for (const [key, present] of keysOf(await loaded("zach"))) if (present) seen.set(key, [...(seen.get(key) ?? []), "zach"]);
    for (const [key, [who]] of Object.entries(KEYS)) {
      assert.ok(seen.has(key), `nobody is handed ${key}`);
      if (who === "admin") assert.ok(!seen.get(key).includes("tess"), `the lead is handed ${key}`);
    }
  });

  test("the guard's own red case: a planted key, an admin's key for the lead, a time and an account are caught", async () => {
    const view = await loaded("tess");
    assert.deepEqual(problemsOf({ ...view, writerUid: "x" }, "lead"), ["unlisted writerUid"]);
    assert.deepEqual(problemsOf({ ...view, anonymous: { count: 1, entries: ["x"] } }, "lead"), ["the lead is handed anonymous", "the lead is handed anonymous.count", "the lead is handed anonymous.entries"]);
    assert.deepEqual(problemsOf({ ...view, foot: new Date() }, "lead"), ["a time"]);
    assert.deepEqual(problemsOf({ ...view, foot: "milo" }, "lead"), ["the value milo"]);
  });
});
