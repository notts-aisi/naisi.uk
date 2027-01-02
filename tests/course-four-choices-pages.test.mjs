/**
 * A PARTICIPANT'S FOUR CHOICES, THE PAGES: "Go to another session this week",
 * "Miss this week" and "Your sessions" on an intake's course, the card's
 * answer that tells somebody asked to accept their group to answer that
 * first, and the guards the pages carry.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Built on the intake hub's world (`tests/lib/intakeHubWorld.mjs`): the
 * Spring run is an intake's course, Mo has a told place in Spring Tuesdays
 * (Fern facilitates it), Spring Thursdays meets two days later (Kai). The
 * pages are drawn as each reader is drawn them, through their own gates; the
 * session cards' own suite is `tests/course-four-choices.test.mjs`.
 *
 * What is held:
 *  1. Mo with a place: the week's other sessions with "Go to this one"; Miss
 *     this week with the outlined "Tell Fern I’ll miss week 1"; Your sessions
 *     with each week and "Can’t make it" on the next. A view-as session draws
 *     them with nothing to press.
 *  2. Mo asked to accept the group and not yet: the card's answer says
 *     "Accept your group first." and offers no four choices; each page draws
 *     that sentence and no press.
 *  3. Nobody without a place is drawn them (a facilitator with no place, the
 *     intake's lead, an admin): sent to the course's home, as the learning
 *     space sends them. A combined form's course has no Miss this week or
 *     Your sessions page.
 *  4. Guards: the pages and their parts import nothing that counts a person
 *     against what a certificate needs and leave that place empty; the miss
 *     page sends the session and the press and nothing else (no reason box);
 *     the card draws today's request to be excused only off an intake.
 */
import { after, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SPRING, TERM, INTAKE, TUESDAYS, THURSDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld, NOW, RUN, textOf } from "./lib/weeksTabWorld.mjs";
import { B, C } from "./lib/hubAttendanceWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";

/** Mon 8 Feb 2027, noon in London: the first day of the Spring run's first week. */
const MONDAY = new Date("2027-02-08T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: MONDAY });

const FIRESTORE =
  FIELD_VALUE_STUB.replace(
    "export class Timestamp {}",
    "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }",
  ) + " export class FieldPath extends String { constructor(...segments) { super(segments.join('.')); } }";

// Drawn as the browser draws a page once it has hydrated, so a press is disabled only for what the page says.
const w = await makeWeeksTabWorld("__fourChoicesPages", [
  ["firebase-admin/firestore", FIRESTORE],
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
]);
const { world, loadTs } = w;
const LEARN = join("app", "(app)", "learn", "[runId]");
const pages = {
  swap: (await loadTs(join(LEARN, "another-session", "page.tsx"))).default,
  miss: (await loadTs(join(LEARN, "miss", "page.tsx"))).default,
  sessions: (await loadTs(join(LEARN, "sessions", "page.tsx"))).default,
  changeGroup: (await loadTs(join(LEARN, "change-group", "page.tsx"))).default,
};
const { nextSessionAnswersFor } = await loadTs(join("lib", "courses", "nextSession", "answers.ts"));
// The card's four older readers, as the card asked them before it read the course's kind: what a combined form's card is answered today.
const older = {
  cantMakeIt: (await loadTs(join("lib", "courses", "cantMakeIt", "seat.ts"))).cantMakeItFor,
  joiningOnline: (await loadTs(join("lib", "courses", "joiningOnline", "seat.ts"))).joiningOnlineFor,
  excused: (await loadTs(join("lib", "courses", "excused", "own.ts"))).excusedFor,
  anotherSession: (await loadTs(join("lib", "courses", "visitRequest", "own.ts"))).anotherSessionFor,
};
const { normalizeCourseRun } = await loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseGroup } = await loadTs(join("lib", "firestore", "courseGroups.ts"));
const { normalizeCourseEnrolment } = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const words = await loadTs(join("lib", "courses", "fourChoices", "pageWords.ts"));
const { ACCEPT_GROUP_FIRST, COURSE_NOT_CHECKED, NO_MORE_REQUESTS } = await loadTs(join("lib", "courses", "fourChoices", "words.ts"));
const LearnHome = (await loadTs(join(LEARN, "page.tsx"))).default;
const RunHomeView = (await loadTs(join("features", "courses", "RunHomeView.tsx"))).default;
const NextSessionCards = (await loadTs(join("features", "courses", "nextSession", "NextSessionCards.tsx"))).default;
const { lastSessionOf } = await loadTs(join("lib", "courses", "excused", "card.ts"));
const { choicesOf } = await loadTs(join("features", "courses", "fourChoices", "FourChoicesSheet.tsx"));
const { MISSED_IT } = await loadTs(join("lib", "courses", "excused", "ownWords.ts"));
const { TOLD_US, CANT_MAKE_IT_REFUSAL } = await loadTs(join("lib", "courses", "cantMakeIt", "words.ts"));
const { postSwap } = await loadTs(join("features", "courses", "nextSession", "ticketWrites.ts"));
const swapPressed = await loadTs(join("features", "courses", "fourChoices", "swapPressed.ts"));
const { visitPersonKey } = await loadTs(join("lib", "courses", "visit", "personCounter.ts"));
const courseDeletion = await loadTs(join("lib", "firestore", "courseDeletion.ts"));
const routes = {
  overview: await w.courseRoute("runs", "[runId]", "overview"),
  nextSession: await w.courseRoute("runs", "[runId]", "next-session"),
  swap: await w.courseRoute("runs", "[runId]", "swap"),
  excused: await w.courseRoute("groups", "[groupId]", "excused"),
  cantMakeIt: await w.courseRoute("groups", "[groupId]", "cant-make-it"),
  joiningOnline: await w.courseRoute("groups", "[groupId]", "joining-online"),
  visitAsk: await w.courseRoute("runs", "[runId]", "requests", "visit"),
  moveAsk: await w.courseRoute("runs", "[runId]", "requests", "move"),
  staffVisit: (await loadTs(join("app", "api", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "people", "[uid]", "visit", "route.ts"))),
};

const placePath = (uid, runId = SPRING) => `courseEnrolments/${runId}__${uid}`;
const home = (runId = SPRING) => `/learn/${encodeURIComponent(runId)}`;
const draw = (who, page, { runId = SPRING, searchParams = {} } = {}) => w.draw(who, page, { runId }, { searchParams });

beforeEach(() => {
  mock.timers.setTime(MONDAY.getTime());
  const seed = intakeHubSeed();
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], status: "applications-open" };
  w.reset(seed);
  world.viewAs = false;
});
after(() => mock.timers.reset());

/** A register its facilitator finished, with these lines. */
const registerPath = (groupId, week) => `courseAttendance/${SPRING}__${groupId}__w0${week}`;
function finished(groupId, week, records, pushedAt) {
  world.db.seed(registerPath(groupId, week), { runId: SPRING, groupId, weekNumber: week, occurrence: 1, records, held: true, markedByUid: "fern", pushedAt, pushedByUid: "fern" });
}
const at = (iso) => mock.timers.setTime(new Date(iso).getTime());

const NOTHING = () => null;
const CARDS = { RunUpdates: NOTHING, ThisWeekCard: NOTHING, YourGroup: NOTHING, FacilitatorGroupPanel: NOTHING };
const TICKS = { isDone: () => false, tick: async () => ({ saved: false }), toggle: async () => false, byItemId: new Map(), canTick: false, loading: false, error: null };

/** The course home as `who` is drawn it: the server page's props, and the view drawn with the overview its client part reads. */
async function courseHome(who, runId = SPRING) {
  const page = await draw(who, LearnHome, { runId });
  assert.equal(page.to, null, page.to);
  const overview = await w.call(who, routes.overview.GET, { runId }, { course: true });
  assert.equal(overview.status, 200, JSON.stringify(overview.body));
  const html = renderToStaticMarkup(createElement(RunHomeView, { ...page.element.props, data: overview.body, ticks: TICKS, readingCards: CARDS }));
  return { props: page.element.props, data: overview.body, html, text: textOf(html) };
}

/** Home's card as `who` is drawn it: the overview and the next-session route's answers, as Home reads both. */
async function homeCard(who, { runId = SPRING, answers = null } = {}) {
  const overview = await w.call(who, routes.overview.GET, { runId }, { course: true });
  assert.equal(overview.status, 200, JSON.stringify(overview.body));
  const read = answers ?? (await w.call(who, routes.nextSession.GET, { runId }, { course: true })).body;
  const html = renderToStaticMarkup(createElement(NextSessionCards, { runId, data: overview.body, answers: read, home: true, locked: read?.viewAs ?? true }));
  return { answers: read, data: overview.body, html, text: textOf(html) };
}

/** The card's answers for Mo, read the way both card pages ask them. */
async function answersFor(uid) {
  const run = normalizeCourseRun(SPRING, world.db.read(`courseRuns/${SPRING}`));
  // Read as the server reads it, so a stored date comes back as one.
  const snap = await world.db.collection("courseEnrolments").doc(`${SPRING}__${uid}`).get();
  const enrolment = normalizeCourseEnrolment(snap.id, snap.data());
  const groups = world.db
    .paths()
    .filter((path) => path.startsWith("courseGroups/") && world.db.read(path)?.runId === SPRING)
    .map((path) => normalizeCourseGroup(path.split("/")[1], world.db.read(path)));
  return nextSessionAnswersFor(world.db, { user: w.sessionFor(uid), run, enrolment, groups, takesPart: true, now: new Date() });
}

describe("1. somebody with a place on an intake's course", () => {
  test("the week's other sessions: Thursdays with its places and Go to this one, and the week said", async () => {
    const page = await draw("mo", pages.swap);
    assert.equal(page.to, null, page.to);
    assert.match(page.text, /Go to another session this week/);
    assert.match(page.text, /Every group is on week 1\. It happens at once, both facilitators are told, and you’re back in/);
    assert.match(page.text, /Go to this one/);
    assert.doesNotMatch(page.text, /Send the request|An admin approves it/, "nothing is asked: it happens at once");
  });

  test("Miss this week: the session, another session instead, and the outlined press naming the facilitator", async () => {
    const page = await draw("mo", pages.miss, { searchParams: { week: "1" } });
    assert.equal(page.to, null, page.to);
    assert.match(page.text, /Week 1 · /);
    assert.match(page.text, /Could you make another session instead\?/);
    assert.match(page.text, /If you can’t make any of them/);
    assert.match(page.text, /Tell Fern( \w+)? I’ll miss week 1/);
    assert.match(page.text, /Nobody has to approve it\./);
    assert.doesNotMatch(page.html, /<textarea|<input/, "no reason is asked for");
  });

  test("Your sessions: each week to come, Can’t make it on the next, and nothing counted", async () => {
    const page = await draw("mo", pages.sessions);
    assert.equal(page.to, null, page.to);
    assert.match(page.text, /Your sessions/);
    assert.match(page.text, /Week by week/);
    assert.match(page.text, /To come|Tomorrow/);
    assert.match(page.text, /Can’t make it/);
    assert.doesNotMatch(page.text, /\b\d+ of \d+\b/, "no count against the rule");
  });

  test("in a view-as session each page is drawn, the four choices can be opened to be seen, and nothing else can be pressed", async () => {
    // CHANGED ON PURPOSE: drawn hydrated, so this fails when the view-as session is not what disables a press, and
    // the sheet's openers stay open to be seen (the presses inside are disabled).
    const buttons = (html) => [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({ attrs, text: textOf(inner) }));
    const opener = (button) => /data-four-choices/.test(button.attrs) || button.text === "Can’t make a later week?";
    for (const viewAs of [false, true]) {
      for (const page of [pages.swap, pages.miss, pages.sessions]) {
        world.viewAs = viewAs;
        const drawn = await draw("mo", page);
        assert.equal(drawn.to, null);
        const found = buttons(drawn.html);
        assert.ok(found.length > 0, "nothing to press is drawn");
        for (const button of found) {
          const disabled = /\sdisabled=""/.test(button.attrs);
          assert.equal(disabled, viewAs && !opener(button), `${viewAs ? "view-as" : "Mo"}: ${button.text}`);
        }
      }
    }
    assert.ok(buttons((await draw("mo", pages.sessions)).html).some(opener), "Your sessions draws no opener to hold");
  });
});

describe("2. somebody asked to accept their group who has not", () => {
  beforeEach(() => world.db.poke(placePath("mo"), { groupReplyBy: "2027-02-12" }));

  test("the card's answer says to accept the group first, and offers no four choices", async () => {
    const answers = await answersFor("mo");
    assert.equal(answers.fourChoices, null);
    assert.equal(answers.acceptGroupFirst, ACCEPT_GROUP_FIRST);
  });

  test("each page draws that sentence and nothing to press", async () => {
    for (const page of [pages.swap, pages.miss, pages.sessions]) {
      const drawn = await draw("mo", page);
      assert.equal(drawn.to, null);
      assert.match(drawn.text, /Accept your group first\./);
      assert.doesNotMatch(drawn.text, /Go to this one|Tell Fern|Can’t make it/);
      for (const button of drawn.html.match(/<button[^>]*>/g) ?? []) assert.fail(`a press is offered: ${button}`);
    }
  });

  test("once accepted, the sentence goes", async () => {
    world.db.poke(placePath("mo"), { groupAcceptedAt: new Date("2027-02-05T10:00:00Z"), groupAcceptedGroupId: TUESDAYS });
    const answers = await answersFor("mo");
    assert.equal(answers.acceptGroupFirst, null);
    assert.notEqual(answers.fourChoices, null);
  });
});

describe("3. nobody without a place is drawn them", () => {
  for (const [who, what] of [
    ["fern", "the group's facilitator, with no place"],
    ["tess", "the intake's lead"],
    ["quen", "an admin with no place"],
    ["pia", "accepted onto the intake and in no group"],
  ]) {
    test(`${what} is sent away from each page`, async () => {
      // An admin account of this suite's own, with no place on the run.
      world.db.seed("users/quen", { ...world.db.read("users/fern"), uid: "quen", role: "admin", displayName: "Quen Arvale", email: "quen@example.invalid", profile: { ...world.db.read("users/fern").profile, preferredName: "Quen Arvale" } });
      for (const page of [pages.swap, pages.miss, pages.sessions]) {
        const drawn = await draw(who, page);
        assert.notEqual(drawn.to, null, `${who} was drawn a page`);
      }
    });
  }

  test("a combined form's course has no Miss this week and no Your sessions", async () => {
    for (const page of [pages.miss, pages.sessions]) {
      const drawn = await draw("chloe", page, { runId: RUN.agi });
      assert.equal(drawn.to, home(RUN.agi));
    }
  });

  test("an intake's settings that meet in person: Miss this week offers no joining online", async () => {
    world.db.seed(`intakeSettings/${TERM}__${INTAKE}`, { termId: TERM, intakeId: INTAKE, sessionsMode: "in-person" });
    const page = await draw("mo", pages.miss);
    assert.doesNotMatch(page.text, /Or join .* online/);
  });
});

describe("4. the guards", () => {
  const SRC = join(import.meta.dirname, "..", "src");
  const read = (...parts) => readFileSync(join(SRC, ...parts), "utf8");
  const parts = readdirSync(join(SRC, "features", "courses", "fourChoices")).filter((file) => /\.tsx?$/.test(file));
  const files = [
    ...parts.map((file) => ["features", "courses", "fourChoices", file]),
    ["lib", "courses", "fourChoices", "pageWords.ts"],
    ["lib", "courses", "fourChoices", "yourSessions.ts"],
    ["app", "(app)", "learn", "[runId]", "miss", "page.tsx"],
    ["app", "(app)", "learn", "[runId]", "sessions", "page.tsx"],
  ];

  test("no count against what a certificate needs: nothing that counts a person is imported, and the place for it is empty", () => {
    for (const file of files) {
      const code = read(...file);
      assert.doesNotMatch(code, /from "[^"]*(attendanceRollup|attendanceMirror|finishing\/(?!words)|rollup)[^"]*"/i, file.join("/"));
      assert.doesNotMatch(code, /ownAttendance|\.rollup\b|attendedInFull|sessionsHeld/, file.join("/"));
      for (const [, value] of code.matchAll(/const STANDING(?::[^=]+)? = ([^;]+);/g)) assert.equal(value.trim(), "null", file.join("/"));
    }
    const standing = files.filter((file) => /const STANDING/.test(read(...file))).map((file) => file.at(-1));
    assert.deepEqual(standing.sort(), ["CardStates.tsx", "FourChoicesSheet.tsx", "MissForm.tsx", "YourSessionsList.tsx"]);
  });

  test("Miss this week sends the session and the press, and nothing else: no reason is asked for", () => {
    const code = read("features", "courses", "fourChoices", "MissForm.tsx");
    const calls = [...code.matchAll(/\.cantMakeIt\(\{([^}]*)\}\)/g)].map(([, args]) => args.split(",").map((each) => each.split(":")[0].trim()).sort());
    assert.deepEqual(calls, [["cantMakeIt", "groupId", "sessionKey"]]);
    assert.doesNotMatch(code, /<textarea|<input|CountedTextarea|\breason\s*:/i);
  });

  test("the card draws today's request to be excused only on a course no intake names", () => {
    const code = read("features", "courses", "nextSession", "NextSessionCards.tsx").replace(/\s+/g, " ");
    assert.match(code, /const ownAnswers = intake \? \( intakeAnswers\(\) \) : entry === "ask"/);
    assert.match(code, /const hostSession = entry === "ask" && !intake \?/);
    assert.match(code, /offersAnother && !intake &&/);
    assert.match(code, /change\?\.offer && !intake &&/);
  });

  test("the words say each slot as answered", () => {
    assert.equal(words.cantMakeTitleWords({ tonight: true, day: "Tue 9 Feb" }), "Can’t make tonight?");
    assert.equal(words.cantMakeTitleWords({ tonight: false, day: "Thu 11 Feb" }), "Can’t make Thu 11 Feb?");
    assert.equal(words.haveRoomWords(2), "2 have room. It counts just as yours would.");
    assert.equal(words.haveBeenToldWords(["Bryn", "Odo"]), "Bryn and Odo have been told.");
    assert.equal(words.tellMissWords(["Bryn"], 3), "Tell Bryn I’ll miss week 3");
    assert.equal(words.missedHeadingWords("You missed Tuesday’s session."), "You missed Tuesday’s session");
    assert.equal(words.insteadWords(false), "It’s done at once, and both facilitators are told.");
    assert.equal(words.hoursOf("2027-02-09T18:00:00.000Z", "2027-02-09T20:00:00.000Z"), "6pm to 8pm");
    for (const value of Object.values(words)) {
      if (typeof value === "string") assert.doesNotMatch(value, /[–—]/, value);
    }
  });
});

describe("5. the card chooses by the course's kind, never by whether the four choices came back", () => {
  test("after the course's last session, an absent participant is drawn no request to be excused and no reason box", async () => {
    finished(TUESDAYS, 2, { mo: "absent" }, new Date("2027-02-16T20:40:00Z"));
    // Fri 19 Feb: every session of the course's last week is over.
    at("2027-02-19T13:00:00Z");
    const answers = await answersFor("mo");
    assert.equal(answers.onIntake, true);
    assert.equal(answers.fourChoices, null, "no week of theirs is left to say anything about");
    const home = await courseHome("mo");
    assert.notEqual(lastSessionOf(home.props.excused, null), null, "the older card would be drawn if the card chose by the answer's presence");
    assert.equal(home.props.onIntake, true);
    assert.ok(!home.text.includes(MISSED_IT), home.text);
    assert.doesNotMatch(home.html, /<textarea/);
    assert.doesNotMatch(home.text, /Ask to be excused|Send the request|Change group for good/);
  });

  test("when the four choices could not be read, nothing is offered: no request, no reason box, nothing to press", async () => {
    const read = await answersFor("mo");
    assert.notEqual(read.fourChoices, null);
    const failed = { ...read, fourChoices: null, viewAs: false };
    const card = await homeCard("mo", { answers: failed });
    assert.match(card.text, /Spring Tuesdays/, "the session itself is still drawn");
    assert.doesNotMatch(card.text, /Can’t make it|Ask to be excused|Go to another session this week|Change group for good/);
    assert.doesNotMatch(card.html, /<textarea|<button/);
  });

  test("a combined form's course is drawn today's card: its request to be excused, and the route says it is not an intake's", async () => {
    mock.timers.setTime(NOW.getTime());
    const read = await w.call("chloe", routes.nextSession.GET, { runId: RUN.agi }, { course: true });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.onIntake, false);
    assert.equal(read.body.fourChoices, null);
    const card = await homeCard("chloe", { runId: RUN.agi, answers: read.body });
    assert.match(card.html, /data-testid="excuse-open"/, "today's request to be excused");
    assert.doesNotMatch(card.html, /data-four-choices/);
  });

  test("the kind itself unread: nothing is offered, and the card says in one sentence that the course could not be checked", async () => {
    const { nextSessionAnswersFor: answer, NO_ANSWERS } = await loadTs(join("lib", "courses", "nextSession", "answers.ts"));
    const run = normalizeCourseRun(SPRING, world.db.read(`courseRuns/${SPRING}`));
    const snap = await world.db.collection("courseEnrolments").doc(`${SPRING}__mo`).get();
    const enrolment = normalizeCourseEnrolment(snap.id, snap.data());
    const groups = [TUESDAYS, THURSDAYS].map((id) => normalizeCourseGroup(id, world.db.read(`courseGroups/${id}`)));
    // A store whose terms cannot be read, and everything else as it is.
    const broken = new Proxy(world.db, {
      get(target, key) {
        if (key !== "collection") return Reflect.get(target, key);
        return (name) => {
          if (name === "admissionRounds" || name === "applicationForms") throw new Error("the terms cannot be read");
          return target.collection(name);
        };
      },
    });
    const answers = await answer(broken, { user: w.sessionFor("mo"), run, enrolment, groups, takesPart: true, now: new Date() });
    // CHANGED ON PURPOSE: a press that cannot tell the course's kind is
    // refused and saves nothing (the owner, 2 Jan 2027), so the card offers
    // none of them, the request to be excused and its reason box included,
    // and says why in one sentence.
    assert.deepEqual(answers, { ...NO_ANSWERS, courseNotChecked: COURSE_NOT_CHECKED });
    assert.equal(Object.hasOwn(NO_ANSWERS, "courseNotChecked"), false, "the sentence is there only when the kind is not known");
    const card = await homeCard("mo", { answers: { ...answers, viewAs: false } });
    assert.ok(card.text.includes(COURSE_NOT_CHECKED), card.text);
    assert.doesNotMatch(card.text, /Can’t make it|Ask to be excused|Go to another session this week|Change group for good/);
    assert.doesNotMatch(card.html, /<textarea|<button/);
  });
});

describe("6. a visit staff arranged is said as staff's; only the person's own swap is the swap's card", () => {
  test("Mo's own swap: the swap's card, who was told, and the one press back", async () => {
    const swapped = await w.call("mo", routes.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS }, course: true });
    assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
    const card = await homeCard("mo");
    assert.equal(card.answers.fourChoices.visiting.theirOwn, true);
    assert.match(card.text, /You’ve swapped for this week/);
    assert.match(card.text, /This week you’re with Spring Thursdays/);
    assert.match(card.text, /Changed your mind\?/);
    assert.match(card.text, /Go back to Tuesday’s session/);
    assert.doesNotMatch(card.text, /Arranged by|Cancel this visit/);
  });

  test("a visit the intake's lead arranged: today's card, its Arranged by line and its cancel question, never You’ve swapped", async () => {
    const params = { roundId: TERM, programmeId: INTAKE, uid: "mo" };
    const shown = await w.call("tess", routes.staffVisit.POST, params, { body: { weekNumber: 1, hostGroupId: THURSDAYS, preview: true }, course: true });
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    const arranged = await w.call("tess", routes.staffVisit.POST, params, {
      body: { weekNumber: 1, hostGroupId: THURSDAYS, emailCount: shown.body.preview.emails, overLimit: shown.body.preview.overLimit !== null },
      course: true,
    });
    assert.equal(arranged.status, 200, JSON.stringify(arranged.body));
    const card = await homeCard("mo");
    assert.equal(card.answers.fourChoices.visiting.theirOwn, false);
    assert.match(card.text, /Arranged by Tess/);
    assert.match(card.text, /Cancel this visit/);
    assert.doesNotMatch(card.text, /You’ve swapped for this week|have been told|Changed your mind\?|Go back to/);
  });
});

describe("7. a week held online carries no room, wherever a session of it is drawn", () => {
  const ROOM = /Room S1/;
  // A week switched online, as the mode route stores it: the server-owned map folded onto the week's override.
  const online = (groupId, week) => world.db.poke(`courseGroups/${groupId}`, { sessionModes: { [`w0${week}`]: "virtual" } });
  /** The card after an absence alone, out of Home's drawing (the next week's own card under it has a room of its own). */
  const absenceCard = (html) => html.match(/<section[^>]*aria-label="You missed[^"]*"[\s\S]*?<\/section>/)?.[0] ?? "";

  test("the answer: their own session and one of the week's other sessions held online have no room", async () => {
    online(TUESDAYS, 1);
    online(THURSDAYS, 1);
    const { fourChoices: view } = await answersFor("mo");
    assert.equal(view.own.room, "");
    assert.equal(view.swap.sessions.find((each) => each.groupId === THURSDAYS).room, "");
  });

  test("Go to another session this week and Miss this week: an online session is listed with no room", async () => {
    for (const page of [pages.swap, pages.miss]) assert.match((await draw("mo", page, { searchParams: { week: "1" } })).text, ROOM, "in person, its room");
    online(THURSDAYS, 1);
    for (const page of [pages.swap, pages.miss]) {
      const drawn = await draw("mo", page, { searchParams: { week: "1" } });
      assert.match(drawn.text, /Spring Thursdays/);
      assert.doesNotMatch(drawn.text, ROOM, drawn.text);
    }
  });

  test("the card after an absence: the week's later session held online has no room", async () => {
    finished(TUESDAYS, 1, { mo: "absent" }, new Date("2027-02-09T20:40:00Z"));
    at("2027-02-10T12:00:00Z");
    assert.match(absenceCard((await homeCard("mo")).html), ROOM, "in person, its room");
    online(THURSDAYS, 1);
    const card = absenceCard((await homeCard("mo")).html);
    assert.match(card, /Spring Thursdays/);
    assert.doesNotMatch(card, ROOM, card);
  });

  test("the swap's card: a week at a session held online has no room", async () => {
    const swapped = await w.call("mo", routes.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS }, course: true });
    assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
    assert.match((await homeCard("mo")).text, ROOM, "in person, its room");
    online(THURSDAYS, 1);
    const card = await homeCard("mo");
    assert.match(card.text, /This week you’re with Spring Thursdays/);
    assert.doesNotMatch(card.text, ROOM, card.text);
  });

  test("Your sessions: a past week held online has no room", async () => {
    finished(TUESDAYS, 1, { mo: "present" }, new Date("2027-02-09T20:40:00Z"));
    at("2027-02-10T12:00:00Z");
    assert.match((await draw("mo", pages.sessions)).text, ROOM, "in person, its room");
    online(TUESDAYS, 1);
    const page = await draw("mo", pages.sessions);
    assert.match(page.text, /1 Tue 9 Feb Spring Tuesdays In person/);
    assert.doesNotMatch(page.text, ROOM, page.text);
  });
});

describe("8. the card after an absence, in the course's last week too", () => {
  test("on Home, an intake's course says its own group has no more sessions ABOVE the card listing other groups' sessions; a combined form's Home keeps its order", () => {
    const code = readFileSync(join(import.meta.dirname, "..", "src", "app", "(app)", "dashboard", "HomeProgramme.tsx"), "utf8");
    assert.match(code, /const noMoreFirst = answers\?\.onIntake === true;/);
    const first = code.indexOf("{noMoreFirst && noMore}");
    const cards = code.indexOf("<NextSessionCards");
    const after = code.indexOf("{!noMoreFirst && noMore}");
    assert.ok(first > 0 && first < cards && cards < after, "the line's two places, either side of the session cards");
    assert.match(code, /: "No more sessions are planned for your group\."\}/);
  });

  test("missed Tuesday's session of the last week: the card is drawn on Home and on the course page, with Thursdays still to come", async () => {
    finished(TUESDAYS, 2, { mo: "absent" }, new Date("2027-02-16T20:40:00Z"));
    // Wed 17 Feb: no session of Mo's own group is left; Thursdays' is tomorrow.
    at("2027-02-17T12:00:00Z");
    const card = await homeCard("mo");
    assert.equal(card.data.group.calendar.nextSession, null, "no session of their own is left");
    assert.deepEqual(card.answers.fourChoices.afterAbsence, { words: "You missed Tuesday’s session." });
    for (const drawn of [card, await courseHome("mo")]) {
      assert.match(drawn.text, /You missed Tuesday’s session/);
      assert.match(drawn.text, /You can still come this week/);
      assert.match(drawn.text, /Spring Thursdays/);
      assert.doesNotMatch(drawn.text, /Next week/, "no card of their own is under it");
    }
  });
});

describe("9. Your sessions keeps the weeks spent in a group archived since", () => {
  // A group of the suite's own that met on Wednesdays, closed into Spring Tuesdays after week 1.
  const CLOSED = "agi-spring-2027-wednesdays__grp00012";
  function movedFromAClosedGroup() {
    const tuesdays = world.db.read(`courseGroups/${TUESDAYS}`);
    world.db.seed(`courseGroups/${CLOSED}`, { ...tuesdays, name: "Spring Wednesdays", archived: true, session: { ...tuesdays.session, weekday: 3 } });
    world.db.poke(placePath("mo"), { groupId: TUESDAYS, groupsByWeek: [{ groupId: CLOSED, fromWeek: 1 }, { groupId: TUESDAYS, fromWeek: 2 }] });
  }

  test("a finished register of the closed group: its week is drawn with how it counted", async () => {
    movedFromAClosedGroup();
    world.db.seed(`courseAttendance/${SPRING}__${CLOSED}__w01`, { runId: SPRING, groupId: CLOSED, weekNumber: 1, occurrence: 1, records: { mo: "present" }, held: true, markedByUid: "fern", pushedAt: new Date("2027-02-10T20:40:00Z"), pushedByUid: "fern" });
    at("2027-02-15T12:00:00Z");
    const page = await draw("mo", pages.sessions);
    assert.equal(page.to, null, page.to);
    assert.match(page.text, /1 Wed 10 Feb Spring Wednesdays, Room S1 In person/);
    assert.match(page.text, /2 Tue 16 Feb Spring Tuesdays/);
  });

  test("a register of the closed group never finished says nothing yet, and the week is still drawn", async () => {
    movedFromAClosedGroup();
    world.db.seed(`courseAttendance/${SPRING}__${CLOSED}__w01`, { runId: SPRING, groupId: CLOSED, weekNumber: 1, occurrence: 1, records: { mo: "present" }, held: true, markedByUid: "fern" });
    at("2027-02-15T12:00:00Z");
    const page = await draw("mo", pages.sessions);
    assert.match(page.text, /1 Wed 10 Feb Spring Wednesdays, Room S1/);
    assert.doesNotMatch(page.text, /Spring Wednesdays, Room S1 In person/);
  });
});

describe("10. what a page says is true of what happened", () => {
  const NOTHING = "Nothing to swap to this week: every other session is full or over.";

  test("Nothing to swap is said when every other session is full, and the full one is drawn with no button", async () => {
    world.db.poke(`courseGroups/${THURSDAYS}`, { capacity: 1 });
    const { fourChoices: view } = await answersFor("mo");
    const thursdays = view.swap.sessions.find((each) => each.groupId === THURSDAYS);
    assert.deepEqual([thursdays.full, thursdays.offered], [true, false], JSON.stringify(thursdays));
    const page = await draw("mo", pages.swap);
    assert.ok(page.text.includes(NOTHING), page.text);
    assert.match(page.text, /Full this week/);
    assert.doesNotMatch(page.text, /Go to this one/);
  });

  test("after a swap of their own, the week's page offers nothing and says nothing of why", async () => {
    const swapped = await w.call("mo", routes.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS }, course: true });
    assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
    const { fourChoices: view } = await answersFor("mo");
    assert.equal(view.swap.offered, false);
    const page = await draw("mo", pages.swap, { searchParams: { week: "1" } });
    assert.equal(page.to, null, page.to);
    assert.ok(!page.text.includes(NOTHING), page.text);
  });

  test("the rule the two pages ask: other sessions, and every one full or over", () => {
    assert.equal(words.everySessionFullOrOver([]), false, "no other session is not why");
    assert.equal(words.everySessionFullOrOver([{ full: true, over: false }, { full: false, over: true }]), true);
    assert.equal(words.everySessionFullOrOver([{ full: false, over: false }]), false);
  });
});

describe("11. the terms unread: no page offers the request on a guess", () => {
  /** The course's store, as the pages read it, with every term unreadable. */
  function termsUnreadable() {
    const store = world.courseDb ?? world.db;
    const real = store.collection.bind(store);
    store.collection = (name) => {
      if (name === "admissionRounds") throw new Error("the terms cannot be read");
      return real(name);
    };
  }

  test("Go to another session this week: its title, the one sentence and nothing to press, never the request form", async () => {
    termsUnreadable();
    const page = await draw("mo", pages.swap);
    assert.equal(page.to, null, page.to);
    assert.match(page.text, /Another session this week/);
    assert.ok(page.text.includes(COURSE_NOT_CHECKED), page.text);
    assert.doesNotMatch(page.text, /Send the request|An admin approves it|Anything to add/);
    assert.doesNotMatch(page.html, /<button|<textarea|<input/);
  });

  test("Miss this week and Your sessions send them to the course's home", async () => {
    termsUnreadable();
    for (const page of [pages.miss, pages.sessions]) assert.equal((await draw("mo", page)).to, home());
  });
});

describe("12. the sheet's rows: only what the answer offers, each with its line", () => {
  const rows = (view) => choicesOf(view).map((each) => [each.value, each.label, each.detail]);

  test("Mo with nothing said: another session, joining online, missing the week and moving for good", async () => {
    const { fourChoices: view } = await answersFor("mo");
    assert.deepEqual(rows(view), [
      ["swap", "Go to another session this week", "1 has room. It counts just as yours would."],
      ["online", "Join online", "Counts as coming, but not as in person."],
      ["miss", "Miss this week", view.miss.words],
      ["move", "Move to another group for good", view.move.words],
    ]);
    assert.match(view.miss.words, /^Fern( \w+)? is told\. Nobody has to approve it\.$/);
  });

  test("a course that meets in person: no joining online", async () => {
    world.db.seed(`intakeSettings/${TERM}__${INTAKE}`, { termId: TERM, intakeId: INTAKE, sessionsMode: "in-person" });
    assert.deepEqual(rows((await answersFor("mo")).fourChoices).map(([value]) => value), ["swap", "miss", "move"]);
  });

  test("the only other session full: no row to go to another session", async () => {
    world.db.poke(`courseGroups/${THURSDAYS}`, { capacity: 1 });
    assert.deepEqual(rows((await answersFor("mo")).fourChoices).map(([value]) => value), ["online", "miss", "move"]);
  });

  test("a week they swapped: no other session, no joining online their own group's way and nothing to miss", async () => {
    const swapped = await w.call("mo", routes.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS }, course: true });
    assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
    const { fourChoices: view } = await answersFor("mo");
    assert.equal(view.visiting.groupId, THURSDAYS);
    assert.deepEqual(rows(view).map(([value]) => value), ["move"]);
  });
});

/**
 * While `run` runs, the per-course terms cannot be read (`all`: nor the
 * combined forms), in both handles the code is given. Restored after.
 */
async function termsUnread(run, { all = false } = {}) {
  const stores = [...new Set([world.db, world.courseDb].filter(Boolean))];
  const real = stores.map((store) => store.collection);
  stores.forEach((store, index) => {
    store.collection = function (name, ...rest) {
      const collection = real[index].call(this, name, ...rest);
      if (name !== "admissionRounds") return collection;
      return new Proxy(collection, {
        get(target, key) {
          if (key === "where") {
            return (field, op, value) =>
              field === "formVersion" && (all || value === 3)
                ? { get: async () => Promise.reject(new Error("the terms could not be read")), limit: () => ({ get: async () => Promise.reject(new Error("the terms could not be read")) }) }
                : target.where(field, op, value);
          }
          const value = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    };
  });
  const logged = mock.method(console, "error", () => {});
  try {
    return await run();
  } finally {
    stores.forEach((store, index) => (store.collection = real[index]));
    logged.mock.restore();
  }
}

describe("13. the terms unread: a combined form's course is drawn today's, read from the combined forms alone", () => {
  const CONFIRMED = { inPerson: true, ownOnline: true, otherOnline: true };
  const nextAs = async (who, runId) => (await w.call(who, routes.nextSession.GET, { runId }, { course: true })).body;

  /** What the card's four older readers answer `uid` on `runId` right now, each failed read nothing: the card's answers before it read the course's kind. */
  async function todays(uid, runId) {
    const db = world.courseDb;
    const run = normalizeCourseRun(runId, world.db.read(`courseRuns/${runId}`));
    const snap = await db.collection("courseEnrolments").doc(`${runId}__${uid}`).get();
    const enrolment = normalizeCourseEnrolment(snap.id, snap.data());
    const groups = world.db
      .paths()
      .filter((path) => path.startsWith("courseGroups/") && world.db.read(path)?.runId === runId)
      .map((path) => normalizeCourseGroup(path.split("/")[1], world.db.read(path)));
    const asked = { user: w.sessionFor(uid), run, enrolment, groups, now: new Date() };
    const out = {};
    for (const [key, reader] of Object.entries(older)) out[key] = await reader(db, asked).catch(() => null);
    return JSON.parse(JSON.stringify(out));
  }
  const fourOf = (answers) => JSON.parse(JSON.stringify(Object.fromEntries(Object.keys(older).map((key) => [key, answers[key]]))));

  test("Home: Chloe's card is answered exactly what the card's own readers answer today, and keeps today's request to be excused", async () => {
    mock.timers.setTime(NOW.getTime());
    const { today, unread } = await termsUnread(async () => ({ today: await todays("chloe", RUN.agi), unread: await nextAs("chloe", RUN.agi) }));
    assert.deepEqual(fourOf(unread), today);
    assert.notEqual(unread.excused, null, "her sessions and requests are read: they ask no term");
    assert.equal(unread.onIntake, false);
    assert.equal(unread.fourChoices, null);
    assert.equal(unread.acceptGroupFirst, null);
    const card = await termsUnread(() => homeCard("chloe", { runId: RUN.agi, answers: unread }));
    assert.match(card.html, /data-testid="excuse-open"/, "today's request to be excused");
    assert.doesNotMatch(card.html, /data-four-choices/);
  });

  test("the course page: the same answers, handed as a combined form's, and today's request to be excused", async () => {
    mock.timers.setTime(NOW.getTime());
    const { today, unread } = await termsUnread(async () => ({ today: await todays("chloe", RUN.agi), unread: await courseHome("chloe", RUN.agi) }));
    assert.deepEqual(fourOf(unread.props), today);
    assert.equal(unread.props.onIntake, undefined);
    assert.equal(unread.props.fourChoices, undefined);
    assert.match(unread.html, /data-testid="excuse-open"/);
    assert.doesNotMatch(unread.html, /data-four-choices/);
  });

  test("Go to another session this week: today's page, with her requests under it", async () => {
    mock.timers.setTime(NOW.getTime());
    const asked = await w.call("chloe", routes.excused.POST, { groupId: B }, { body: { ...CONFIRMED, sessionKeys: ["w04"], reason: "A clash I can't move." }, course: true });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const page = await termsUnread(() => draw("chloe", pages.swap, { runId: RUN.agi }));
    assert.equal(page.to, null, page.to);
    assert.match(page.text, /Another session this week/);
    assert.match(page.html, /<form/, "today's form to ask");
    assert.match(page.text, /Send the request/);
    assert.match(page.text, /Your requests Excused for week 4/, "today's list of her requests");
    assert.doesNotMatch(page.html, /data-session=/, "no swap list of an intake's course");
  });

  test("Go to another session this week: with the per-course terms unread the page is drawn exactly as with every read working, its form and a request waiting with its Withdraw", async () => {
    mock.timers.setTime(NOW.getTime());
    const working = await draw("chloe", pages.swap, { runId: RUN.agi });
    assert.match(working.html, /<form/, "the form to ask");
    const unread = await termsUnread(() => draw("chloe", pages.swap, { runId: RUN.agi }));
    assert.equal(unread.html, working.html);
    // A request of hers waiting: the page says so, with its Withdraw, the same way.
    const asked = await w.call("chloe", routes.visitAsk.POST, { runId: RUN.agi }, { body: { hostGroupId: C }, course: true });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const waiting = await draw("chloe", pages.swap, { runId: RUN.agi });
    assert.match(waiting.text, /Withdraw/, waiting.text);
    assert.doesNotMatch(waiting.html, /<form/);
    const waitingUnread = await termsUnread(() => draw("chloe", pages.swap, { runId: RUN.agi }));
    assert.equal(waitingUnread.html, waiting.html);
    // The kind not known: the one sentence, and nothing to press.
    const neither = await termsUnread(() => draw("chloe", pages.swap, { runId: RUN.agi }), { all: true });
    assert.ok(neither.text.includes(COURSE_NOT_CHECKED), neither.text);
    assert.doesNotMatch(neither.html, /<form|<button|<textarea|<input/);
  });

  test("Mo on an intake's course: no combined form names it, so nothing is offered on a guess", async () => {
    const answers = await termsUnread(() => nextAs("mo", SPRING));
    for (const key of ["cantMakeIt", "joiningOnline", "excused", "anotherSession", "fourChoices", "acceptGroupFirst"]) assert.equal(answers[key], null, key);
    assert.equal(answers.onIntake, false);
    assert.equal(answers.courseNotChecked, COURSE_NOT_CHECKED);
    const page = await termsUnread(() => draw("mo", pages.swap));
    assert.match(page.text, /Another session this week/);
    assert.ok(page.text.includes(COURSE_NOT_CHECKED), page.text);
    assert.doesNotMatch(page.html, /<button|<textarea|<input/);
    for (const each of [pages.miss, pages.sessions]) assert.equal((await termsUnread(() => draw("mo", each))).to, home());
  });

  test("both unread: nothing is offered to Chloe, and the card and the page say the one sentence", async () => {
    mock.timers.setTime(NOW.getTime());
    const answers = await termsUnread(() => nextAs("chloe", RUN.agi), { all: true });
    // CHANGED ON PURPOSE: the kind cannot be known, so every press would be
    // refused (the owner, 2 Jan 2027): the card offers nothing, the request to
    // be excused included, and says so in one sentence.
    for (const key of ["cantMakeIt", "joiningOnline", "excused", "anotherSession", "fourChoices", "acceptGroupFirst"]) assert.equal(answers[key], null, key);
    assert.equal(answers.onIntake, false);
    assert.equal(answers.courseNotChecked, COURSE_NOT_CHECKED);
    // The course's overview cannot be read either then (its week rule throws), so the card is drawn from one read before.
    const card = await homeCard("chloe", { runId: RUN.agi, answers });
    assert.ok(card.text.includes(COURSE_NOT_CHECKED), card.text);
    assert.doesNotMatch(card.html, /data-testid="excuse-open"|data-four-choices|<textarea|<button/);
    const page = await termsUnread(() => draw("chloe", pages.swap, { runId: RUN.agi }), { all: true });
    assert.match(page.text, /Another session this week/);
    assert.ok(page.text.includes(COURSE_NOT_CHECKED), page.text);
    assert.doesNotMatch(page.html, /<button|<textarea|<input/);
  });
});

describe("14. who was told is said only when it is true", () => {
  const swapBody = { weekNumber: 1, groupId: THURSDAYS };
  const swap = () => w.call("mo", routes.swap.POST, { runId: SPRING }, { body: swapBody, course: true });
  const miss = (cantMakeIt = true) => w.call("mo", routes.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt }, course: true });
  const NO_TELLING = /been told|is told|are told|couldn’t be emailed/;
  const read = (...parts) => readFileSync(join(import.meta.dirname, "..", "src", ...parts), "utf8");

  /** Mo's swap pressed as the page presses it (`pressSwap` through the live writes), the route answering in the browser's place. */
  async function pressedAsThePageDoes() {
    const real = globalThis.fetch;
    let answered = null;
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), `/api/courses/runs/${encodeURIComponent(SPRING)}/swap`);
      answered = await w.call("mo", routes.swap.POST, { runId: SPRING }, { body: JSON.parse(init.body), course: true });
      return { ok: answered.status < 300, status: answered.status, json: async () => JSON.parse(JSON.stringify(answered.body)) };
    };
    try {
      const pressed = await swapPressed.pressSwap({ swap: postSwap }, { runId: SPRING, ...swapBody });
      assert.equal(pressed.ok, true, JSON.stringify(answered?.body));
      return answered.body;
    } finally {
      globalThis.fetch = real;
    }
  }

  test("(a) the swap answers whether every email went: yes when each went, no when one failed or was held back", async () => {
    const sent = await swap();
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.ok(sent.body.visit.told.length >= 2, "both groups' facilitators are named");
    assert.equal(sent.body.emailed, true);
    for (const fate of ["fail", "suppressed"]) {
      w.reset(Object.assign(intakeHubSeed(), { [`courseRuns/${SPRING}`]: { ...intakeHubSeed()[`courseRuns/${SPRING}`], status: "applications-open" } }));
      world.mailFate = () => fate;
      const answer = await swap();
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(answer.body.emailed, false, fate);
      assert.ok(answer.body.visit.told.length >= 2, "they are still named, so the page can say who could not be emailed");
      // The swap itself stands: it is on the place, which both groups' registers are drawn from.
      assert.equal(world.db.read(placePath("mo")).visits?.[0]?.groupId, THURSDAYS);
    }
  });

  test("(a) a missed week answers whether this press's emails went: yes when each went, no when the send failed, and nothing when it emailed nobody", async () => {
    world.mailFate = () => "fail";
    const failed = await miss();
    assert.equal(failed.status, 200, JSON.stringify(failed.body));
    assert.deepEqual([failed.body.told, failed.body.emailed], [true, false]);
    assert.ok(world.db.read(registerPath(TUESDAYS, 1))?.records?.mo, "the line is on the group's register all the same");
    world.mailFate = null;
    const back = await miss(false);
    assert.deepEqual([back.body.told, "emailed" in back.body], [false, false], "taking it back emails nobody, and says nothing of it");
    const mail = world.mail.length;
    const again = await miss();
    assert.deepEqual([again.body.told, "emailed" in again.body], [true, false], "said again after taking it back: emails nobody, and says nothing of it");
    assert.equal(world.mail.length, mail);

    w.reset(Object.assign(intakeHubSeed(), { [`courseRuns/${SPRING}`]: { ...intakeHubSeed()[`courseRuns/${SPRING}`], status: "applications-open" } }));
    const first = await miss();
    assert.deepEqual([first.body.told, first.body.emailed], [true, true]);
    assert.ok(world.mail.length > 0);
  });

  test("(b) straight after the press, the swap's card says who was told only when every email went, else that they couldn’t be emailed", async () => {
    try {
      world.mailFate = () => "fail";
      const failed = await pressedAsThePageDoes();
      assert.equal(failed.emailed, false);
      let card = await homeCard("mo", { answers: { ...(await w.call("mo", routes.nextSession.GET, { runId: SPRING }, { course: true })).body, viewAs: false } });
      assert.match(card.text, /You’ve swapped for this week/);
      assert.ok(card.text.includes(words.couldntBeEmailedWords(failed.visit.told)), card.text);
      assert.match(card.text, /couldn’t be emailed just now, but it shows on their register\./);
      assert.doesNotMatch(card.text, /been told/);

      // Gone back and swapped again with every email going: the card says they have been told.
      swapPressed.forgetSwap(SPRING, 1);
      w.reset(Object.assign(intakeHubSeed(), { [`courseRuns/${SPRING}`]: { ...intakeHubSeed()[`courseRuns/${SPRING}`], status: "applications-open" } }));
      const sent = await pressedAsThePageDoes();
      assert.equal(sent.emailed, true);
      card = await homeCard("mo", { answers: { ...(await w.call("mo", routes.nextSession.GET, { runId: SPRING }, { course: true })).body, viewAs: false } });
      assert.ok(card.text.includes(words.haveBeenToldWords(sent.visit.told)), card.text);
      assert.doesNotMatch(card.text, /couldn’t be emailed/);
    } finally {
      swapPressed.forgetSwap(SPRING, 1);
    }
  });

  test("(c) read again later (a reload, another device), the swap's card shows the swap and the way back and nothing about telling", async () => {
    world.mailFate = () => "fail";
    assert.equal((await swap()).status, 200);
    const card = await homeCard("mo", { answers: { ...(await w.call("mo", routes.nextSession.GET, { runId: SPRING }, { course: true })).body, viewAs: false } });
    assert.match(card.text, /You’ve swapped for this week/);
    assert.match(card.text, /Changed your mind\?/);
    assert.match(card.text, /Go back to Tuesday’s session/);
    assert.doesNotMatch(card.text, NO_TELLING);
  });

  test("(b) and (c) a missed week: the card after the press names nobody as told, whether or not the email went", async () => {
    world.mailFate = () => "fail";
    assert.equal((await miss()).body.emailed, false);
    const card = await homeCard("mo", { answers: { ...(await w.call("mo", routes.nextSession.GET, { runId: SPRING }, { course: true })).body, viewAs: false } });
    assert.ok(card.text.includes(TOLD_US), card.text);
    assert.doesNotMatch(card.text, NO_TELLING);
  });

  test("the press goes through the one place that keeps its answer, and the card reads it from there alone", () => {
    const choice = read("features", "courses", "fourChoices", "SessionChoice.tsx");
    assert.match(choice, /await pressSwap\(writes, \{ runId, weekNumber, groupId: session\.groupId \}\)/);
    assert.doesNotMatch(choice, /writes\.swap\(/);
    const card = read("features", "courses", "fourChoices", "CardStates.tsx");
    assert.match(card, /hydrated \? pressToldWords\(swapPressedFor\(runId, view\.weekNumber, visiting\.groupId\)\) : ""/);
    assert.doesNotMatch(card, /haveBeenToldWords|visiting\.told/);
    const kept = read("features", "courses", "fourChoices", "swapPressed.ts");
    assert.doesNotMatch(kept, /localStorage|sessionStorage|indexedDB|document\.cookie|fetch\(/, "kept in the page's memory alone");
  });
});

describe("15. the run's destroy takes each person's own counter of changes to their sessions with it", () => {
  /** The store, with `count()` on every query answered by counting what it returns. */
  function counting(target) {
    return new Proxy(target, {
      get(object, property) {
        const value = object[property];
        if (property === "count" && object.isQuery) {
          return () => ({
            get: async () => {
              const snap = await object.get();
              return { data: () => ({ count: snap.docs.length }) };
            },
          });
        }
        if (typeof value === "function" && ["collection", "doc", "where", "limit", "select"].includes(property)) {
          return (...args) => counting(value.apply(object, args));
        }
        return typeof value === "function" ? value.bind(object) : value;
      },
    });
  }
  const counterPath = (runId, uid) => `courseNudges/emailrate__${visitPersonKey(runId, uid)}`;

  test("Mo's counter, claimed by Mo's own swap, and another person's go; a run whose id begins with this one's keeps its own", async () => {
    assert.equal((await w.call("mo", routes.swap.POST, { runId: SPRING }, { body: { weekNumber: 1, groupId: THURSDAYS }, course: true })).status, 200);
    assert.ok(world.db.read(counterPath(SPRING, "mo")), "the swap claims the person's own counter");
    const at = new Date();
    world.db.seed(counterPath(SPRING, "pia"), { kind: "staff-email-throttle", key: visitPersonKey(SPRING, "pia"), windowStartAt: at, count: 2, updatedAt: at });
    const alike = `${SPRING}__later`;
    world.db.seed(counterPath(alike, "mo"), { kind: "staff-email-throttle", key: visitPersonKey(alike, "mo"), windowStartAt: at, count: 1, updatedAt: at });
    // A run with people on it has to be settled before it can be destroyed, and no course may still lead to it.
    world.db.poke(`courseRuns/${SPRING}`, { status: "completed" });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.runId`]: null });
    const result = await courseDeletion.destroyRunCascade(counting(world.courseDb), null, SPRING, { actorUid: "an-admin", actorName: "An admin" });
    assert.equal(world.db.read(counterPath(SPRING, "mo")), undefined);
    assert.equal(world.db.read(counterPath(SPRING, "pia")), undefined);
    assert.ok(world.db.read(counterPath(alike, "mo")), "another run's counter stays");
    assert.ok(result.deleted.nudgeMarkers >= 2, JSON.stringify(result.deleted));
    assert.equal(world.db.read(`courseRuns/${SPRING}`), undefined, "the run itself is gone");
  });
});

describe("16. the course's kind is read once for a page and its card, and See it as offers nothing on a guess", () => {
  /** While `run` runs, every read of the per-course terms after the first `allowed` fails, in both handles the code is given. */
  async function laterReadsFail(run, allowed = 1) {
    const stores = [...new Set([world.db, world.courseDb].filter(Boolean))];
    const real = stores.map((store) => store.collection);
    let reads = 0;
    stores.forEach((store, index) => {
      store.collection = function (name, ...rest) {
        const collection = real[index].call(this, name, ...rest);
        if (name !== "admissionRounds") return collection;
        return new Proxy(collection, {
          get(target, key) {
            if (key === "where") {
              return (field, op, value) => {
                const query = target.where(field, op, value);
                if (field !== "formVersion" || value !== 3) return query;
                return { get: async () => ((reads += 1) <= allowed ? query.get() : Promise.reject(new Error("the terms could not be read"))) };
              };
            }
            const value = Reflect.get(target, key);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      };
    });
    const logged = mock.method(console, "error", () => {});
    try {
      return await run();
    } finally {
      stores.forEach((store, index) => (store.collection = real[index]));
      logged.mock.restore();
    }
  }

  test("asked to accept the group: with every read of the terms after the page's own failing, the page's answers still say to accept it first", async () => {
    world.db.poke(placePath("mo"), { groupReplyBy: "2027-02-12" });
    const { intakePageData } = await loadTs(join("features", "courses", "fourChoices", "pageData.ts"));
    const run = normalizeCourseRun(SPRING, world.db.read(`courseRuns/${SPRING}`));
    const snap = await world.db.collection("courseEnrolments").doc(`${SPRING}__mo`).get();
    const enrolment = normalizeCourseEnrolment(snap.id, snap.data());
    const groups = [TUESDAYS, THURSDAYS].map((id) => normalizeCourseGroup(id, world.db.read(`courseGroups/${id}`)));
    const access = { isEnrolled: true, user: w.sessionFor("mo"), run, enrolment, groups };
    const page = await laterReadsFail(() => intakePageData(world.db, access));
    assert.ok(page && typeof page === "object", String(page));
    assert.equal(page.answers.acceptGroupFirst, ACCEPT_GROUP_FIRST, "the card's answers go by the page's one read");
    assert.equal(page.answers.onIntake, true);
    assert.equal(page.answers.fourChoices, null);
  });

  test("the pages hand the kind they read to the card's answers", () => {
    const pageData = readFileSync(join(import.meta.dirname, "..", "src", "features", "courses", "fourChoices", "pageData.ts"), "utf8");
    assert.match(pageData, /const intake = await readCourseKind\(db, access\.run\.id\);/);
    assert.match(pageData, /kind: intake,/);
    const another = readFileSync(join(import.meta.dirname, "..", "src", "app", "(app)", "learn", "[runId]", "another-session", "page.tsx"), "utf8");
    assert.match(another, /nextSessionAnswersFor\(db, \{ \.\.\.asked, takesPart: access\.isEnrolled, kind: null \}\)/);
  });

  /** See it as's course home for a participant of `runId`'s first group, drawn locked as See it as draws it. */
  async function seeAsParticipant(runId) {
    const placeRun = await loadTs(join("lib", "courses", "seeItAs", "run.ts"));
    const placeHome = await loadTs(join("lib", "courses", "seeItAs", "home.ts"));
    const run = await placeRun.readSeeAsRun(world.courseDb, runId);
    const home = await placeHome.seeAsHome(world.courseDb, run, "participant", run.groups[0], null, new Date());
    assert.ok(home, "See it as drew no course home for a participant");
    const html = renderToStaticMarkup(createElement(RunHomeView, { ...home.view, ticks: TICKS, readingCards: CARDS, sessionCardsLocked: true }));
    return { view: home.view, html, text: textOf(html) };
  }

  test("See it as on an intake's course whose read of the terms failed: nothing to press, never the older requests", async () => {
    const shown = await laterReadsFail(() => seeAsParticipant(SPRING), 0);
    for (const key of ["cantMakeIt", "joiningOnline", "excused", "anotherSession", "changeGroup"]) assert.equal(shown.view[key], null, key);
    assert.equal(shown.view.onIntake, undefined);
    assert.doesNotMatch(shown.html, /data-testid="excuse-open"|data-four-choices/);
    assert.doesNotMatch(shown.text, /Go to another session this week|Change group for good|Ask to be excused/);
  });

  test("See it as on a combined form's course with the terms unread: today's card, its request to be excused", async () => {
    mock.timers.setTime(NOW.getTime());
    const shown = await laterReadsFail(() => seeAsParticipant(RUN.agi), 0);
    assert.notEqual(shown.view.excused, null);
    assert.match(shown.html, /data-testid="excuse-open"/);
  });
});


describe("17. the terms unread: Can’t make it is never refused for it, and a combined form's is answered as with every read working", () => {
  /** A fresh world at `time`, as each test of this file starts. */
  function fresh(time) {
    mock.timers.setTime(time.getTime());
    const seed = intakeHubSeed();
    seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], status: "applications-open" };
    w.reset(seed);
    world.viewAs = false;
  }
  /** Everything stored, but the email log, which `world.mail` says. */
  const stored = () => JSON.stringify(world.db.paths().filter((path) => !path.startsWith("emailSends/")).sort().map((path) => [path, world.db.read(path)]));
  /**
   * `press` in a fresh world at `time` with every read working, then in another
   * with the per-course terms unread (the combined forms read): each answer,
   * what each left stored, and what each emailed.
   */
  async function bothWays(time, setUp, press) {
    const once = async (unread) => {
      fresh(time);
      setUp();
      const answer = JSON.parse(JSON.stringify(unread ? await termsUnread(press) : await press()));
      return { answer, text: JSON.stringify(answer.body), stored: stored(), mail: JSON.stringify(world.mail) };
    };
    return { working: await once(false), unread: await once(true) };
  }
  const chloeFacilitates = () => world.db.poke(`courseGroups/${B}`, { facilitatorUids: [...world.db.read(`courseGroups/${B}`).facilitatorUids, "chloe"] });
  const chloeCantMakeIt = () => w.call("chloe", routes.cantMakeIt.POST, { groupId: B }, { body: { sessionKey: "w04", cantMakeIt: true }, course: true });
  const moMisses = (cantMakeIt = true) => w.call("mo", routes.cantMakeIt.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", cantMakeIt }, course: true });

  test("a combined form's facilitator holding a place in the group: Can’t make it answered and stored exactly as with every read working, nobody emailed", async () => {
    const { working, unread } = await bothWays(NOW, chloeFacilitates, chloeCantMakeIt);
    assert.deepEqual(working.answer, { status: 200, body: { ok: true, told: true, message: TOLD_US } });
    assert.equal(unread.answer.status, working.answer.status);
    assert.equal(unread.text, working.text, "the answer, key for key and in the same order");
    assert.equal(unread.stored, working.stored, "what is stored");
    assert.match(working.stored, /"chloe":"excused"/, "her line is on the register");
    assert.doesNotMatch(working.stored, /missedEmailed/);
    assert.deepEqual([working.mail, unread.mail], ["[]", "[]"], "nobody is emailed");
  });

  test("a combined form's learner pressing it anyway is refused 403, asked to be excused instead, as with every read working, and nothing is written", async () => {
    const { working, unread } = await bothWays(NOW, () => {}, chloeCantMakeIt);
    assert.deepEqual(working.answer, { status: 403, body: { error: CANT_MAKE_IT_REFUSAL.askInstead } });
    assert.deepEqual(unread.answer, working.answer);
    assert.equal(unread.stored, working.stored);
    assert.doesNotMatch(unread.stored, /"chloe":"excused"/);
  });

  test("an intake's course whose kind cannot be known: the press is taken, the line written, nobody emailed, and the answer says the email did not go", async () => {
    // The per-course terms unread (no combined form names the run), then both reads failing.
    for (const all of [false, true]) {
      fresh(MONDAY);
      const answer = await termsUnread(() => moMisses(), { all });
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(answer.body, { ok: true, told: true, emailed: false, message: TOLD_US }, `all: ${all}`);
      const line = world.db.read(registerPath(TUESDAYS, 1));
      assert.equal(line?.records?.mo, "excused", "the line is written");
      assert.equal(line?.missedEmailed?.mo, undefined, "nothing says the facilitators were emailed");
      assert.deepEqual(world.mail, [], "nobody is emailed");
    }
    // The terms read again: taken back and said again, the facilitators are told as the first press would have told them.
    assert.equal((await moMisses(false)).status, 200);
    const again = await moMisses();
    assert.deepEqual([again.body.told, again.body.emailed], [true, true]);
    assert.ok(world.mail.length > 0, "the group's facilitators are emailed");
  });

  test("an intake's course with every read working: the press tells the group's facilitators as before", async () => {
    fresh(MONDAY);
    const answer = await moMisses();
    assert.deepEqual(answer.body, { ok: true, told: true, emailed: true, message: TOLD_US });
    assert.ok(world.db.read(registerPath(TUESDAYS, 1))?.missedEmailed?.mo, "the register says they were emailed");
    assert.ok(world.mail.length > 0);
  });

  test("nothing Can’t make it takes with every read working is refused with the terms unread: saying it and taking it back, on either kind of course", async () => {
    const chloeTakesItBack = async () => {
      assert.equal((await chloeCantMakeIt()).status, 200);
      return w.call("chloe", routes.cantMakeIt.POST, { groupId: B }, { body: { sessionKey: "w04", cantMakeIt: false }, course: true });
    };
    const moTakesItBack = async () => {
      assert.equal((await moMisses()).status, 200);
      return moMisses(false);
    };
    const each = [
      ["a combined form's facilitator says it", NOW, chloeFacilitates, chloeCantMakeIt],
      ["a combined form's facilitator takes it back", NOW, chloeFacilitates, chloeTakesItBack],
      ["an intake's participant says it", MONDAY, () => {}, () => moMisses()],
      ["an intake's participant takes it back", MONDAY, () => {}, moTakesItBack],
    ];
    for (const [name, time, setUp, press] of each) {
      const { working, unread } = await bothWays(time, setUp, press);
      assert.equal(working.answer.status, 200, `${name}: ${working.text}`);
      assert.equal(unread.answer.status, 200, `${name}, the terms unread: ${unread.text}`);
      assert.equal(JSON.parse(unread.text).told, JSON.parse(working.text).told, name);
    }
  });
});

describe("18. the terms unread: each of a combined form's four choices is answered as with every read working, and when the kind cannot be known each request and joining online is refused with nothing written", () => {
  /** A fresh world at `NOW`, as each test of this file starts. */
  function fresh() {
    mock.timers.setTime(NOW.getTime());
    const seed = intakeHubSeed();
    seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], status: "applications-open" };
    w.reset(seed);
    world.viewAs = false;
  }
  /** Everything stored, but the email log, which `world.mail` says. */
  const stored = () => JSON.stringify(world.db.paths().filter((path) => !path.startsWith("emailSends/")).sort().map((path) => [path, world.db.read(path)]));
  /** `run` with every read working, with the per-course terms unread, or with the combined forms unread too. */
  const readingAs = (how, run) => (how === "working" ? run() : termsUnread(run, { all: how === "neither" }));
  /** `press` in a fresh world for each way of reading: its answer, what it left stored and what it emailed. */
  async function threeWays(setUp, press) {
    const out = {};
    for (const how of ["working", "unread", "neither"]) {
      fresh();
      setUp();
      const answer = JSON.parse(JSON.stringify(await readingAs(how, press)));
      out[how] = { answer, text: JSON.stringify(answer.body), stored: stored(), mail: JSON.stringify(world.mail) };
    }
    return out;
  }
  const chloeFacilitates = () => world.db.poke(`courseGroups/${B}`, { facilitatorUids: [...world.db.read(`courseGroups/${B}`).facilitatorUids, "chloe"] });
  const nothing = () => {};
  const requestsOf = (uid) =>
    world.db
      .paths()
      .filter((path) => path.startsWith("courseRequests/") && world.db.read(path)?.subjectUid === uid)
      .map((path) => world.db.read(path));
  const register = (week) => world.db.read(`courseAttendance/${RUN.agi}__${B}__w0${week}`) ?? {};
  /** Each of the four, as Chloe presses it on her combined form's course, with what her press leaves written. */
  const CHOICES = [
    {
      name: "Can’t make it, by a facilitator holding a place",
      setUp: chloeFacilitates,
      press: () => w.call("chloe", routes.cantMakeIt.POST, { groupId: B }, { body: { sessionKey: "w04", cantMakeIt: true }, course: true }),
      written: () => register(4).records?.chloe === "excused",
    },
    {
      name: "asking to be excused",
      setUp: nothing,
      press: () => w.call("chloe", routes.excused.POST, { groupId: B }, { body: { inPerson: true, ownOnline: true, otherOnline: true, sessionKeys: ["w04"], reason: "A lab I can't move." }, course: true }),
      written: () => requestsOf("chloe").some((each) => each.kind === "excused" && each.status === "waiting"),
    },
    {
      name: "asking for another session",
      setUp: nothing,
      press: () => w.call("chloe", routes.visitAsk.POST, { runId: RUN.agi }, { body: { hostGroupId: C }, course: true }),
      written: () => requestsOf("chloe").some((each) => each.kind === "visit" && each.status === "waiting"),
    },
    {
      name: "joining online",
      setUp: nothing,
      press: () => w.call("chloe", routes.joiningOnline.POST, { groupId: B }, { body: { sessionKey: "w04", online: true }, course: true }),
      written: () => Object.hasOwn(register(4).onlineSaid ?? {}, "chloe"),
    },
    {
      name: "asking to move for good",
      setUp: nothing,
      press: () => w.call("chloe", routes.moveAsk.POST, { runId: RUN.agi }, { body: { toGroupId: C, reason: "My lab moved to that afternoon." }, course: true }),
      written: () => requestsOf("chloe").some((each) => each.kind === "move" && each.status === "waiting"),
    },
  ];

  test("with the per-course terms unread, each is answered, stored and emailed exactly as with every read working", async () => {
    for (const choice of CHOICES) {
      const { working, unread } = await threeWays(choice.setUp, choice.press);
      assert.equal(working.answer.status, 200, `${choice.name}: ${working.text}`);
      // A control: each but a combined form's "Can’t make it" emails somebody with every read working, so the comparison below compares an email.
      if (choice !== CHOICES[0]) assert.notEqual(working.mail, "[]", `${choice.name}: with every read working somebody is emailed`);
      else assert.equal(working.mail, "[]", `${choice.name}: a combined form's facilitator's press emails nobody`);
      assert.equal(unread.answer.status, working.answer.status, `${choice.name}, the terms unread: ${unread.text}`);
      assert.equal(unread.text, working.text, `${choice.name}: the answer, key for key and in the same order`);
      assert.equal(unread.stored, working.stored, `${choice.name}: what is stored`);
      assert.equal(unread.mail, working.mail, `${choice.name}: who is emailed`);
    }
  });

  // CHANGED ON PURPOSE: a press that cannot tell the course's kind is refused and saves nothing (the owner, 2 Jan 2027).
  // "Can’t make it" keeps what it was decided to do before: taken, and nobody emailed.
  test("with the combined forms unread too, so the kind cannot be known, each request and joining online is refused and nothing at all is written; Can’t make it is taken and emails nobody", async () => {
    for (const choice of CHOICES) {
      fresh();
      choice.setUp();
      const before = stored();
      const answer = await readingAs("neither", choice.press);
      assert.deepEqual(world.mail, [], `${choice.name}: nobody is emailed`);
      if (choice === CHOICES[0]) {
        assert.equal(answer.status, 200, `${choice.name}: ${JSON.stringify(answer.body)}`);
        assert.ok(choice.written(), `${choice.name}: what it writes is written`);
        assert.equal(Object.hasOwn(register(4).missedEmailed ?? {}, "chloe"), false, `${choice.name}: nothing says the facilitators were told`);
        continue;
      }
      assert.deepEqual({ status: answer.status, body: answer.body }, { status: 500, body: { error: COURSE_NOT_CHECKED } }, choice.name);
      assert.equal(stored(), before, `${choice.name}: nothing at all is written`);
      assert.equal(choice.written(), false, choice.name);
    }
  });

  test("the kind not known: Can’t make it answers the shape it always had and says its email did not go; each of the others answers the one sentence and nothing else", async () => {
    const shapes = [];
    for (const choice of CHOICES) {
      const { working, neither } = await threeWays(choice.setUp, choice.press);
      shapes.push([neither.answer.status, Object.keys(neither.answer.body)]);
      if (choice.press === CHOICES[0].press) assert.deepEqual(neither.answer.body, { ...working.answer.body, emailed: false });
      else assert.deepEqual(neither.answer.body, { error: COURSE_NOT_CHECKED }, choice.name);
    }
    assert.deepEqual(shapes, [[200, ["ok", "told", "emailed", "message"]], [500, ["error"]], [500, ["error"]], [500, ["error"]], [500, ["error"]]]);
  });

  test("the page to move for good: with the per-course terms unread it is drawn as with every read working, and with the kind not known it draws the one sentence and no form", async () => {
    fresh();
    const working = await draw("chloe", pages.changeGroup, { runId: RUN.agi });
    assert.equal(working.to, null, working.to);
    assert.match(working.html, /<form/, "the form to ask");
    const unread = await readingAs("unread", () => draw("chloe", pages.changeGroup, { runId: RUN.agi }));
    assert.equal(unread.html, working.html);
    // CHANGED ON PURPOSE: the ask would be refused then (the owner, 2 Jan 2027), so the page offers nothing to press.
    const neither = await readingAs("neither", () => draw("chloe", pages.changeGroup, { runId: RUN.agi }));
    assert.equal(neither.to, null, neither.to);
    assert.match(neither.text, /Change group for good/);
    assert.ok(neither.text.includes(COURSE_NOT_CHECKED), neither.text);
    assert.doesNotMatch(neither.html, /<form|<button|<textarea|<input/);
  });

  const nextAs = (who) => w.call(who, routes.nextSession.GET, { runId: RUN.agi }, { course: true });

  test("with the per-course terms unread, Home's card is answered what it is with every read working: joining online, another session, being excused and Can’t make it", async () => {
    for (const setUp of [nothing, chloeFacilitates]) {
      fresh();
      setUp();
      const working = await nextAs("chloe");
      const unread = await readingAs("unread", () => nextAs("chloe"));
      assert.equal(unread.status, 200, JSON.stringify(unread.body));
      assert.deepEqual(JSON.parse(JSON.stringify(unread.body)), JSON.parse(JSON.stringify(working.body)));
    }
    fresh();
    const offered = (await readingAs("unread", () => nextAs("chloe"))).body;
    for (const key of ["joiningOnline", "excused", "anotherSession"]) assert.notEqual(offered[key], null, key);
    chloeFacilitates();
    assert.notEqual((await readingAs("unread", () => nextAs("chloe"))).body.cantMakeIt, null, "cantMakeIt");
  });

  // CHANGED ON PURPOSE: every press the card offers would be refused then (the owner, 2 Jan 2027).
  test("the kind not known: Home's card offers nothing and says the one sentence, to a learner and to a facilitator holding a place", async () => {
    const { NO_ANSWERS } = await loadTs(join("lib", "courses", "nextSession", "answers.ts"));
    for (const setUp of [nothing, chloeFacilitates]) {
      fresh();
      setUp();
      const neither = await readingAs("neither", () => nextAs("chloe"));
      assert.equal(neither.status, 200, JSON.stringify(neither.body));
      assert.deepEqual(JSON.parse(JSON.stringify(neither.body)), { ...NO_ANSWERS, courseNotChecked: COURSE_NOT_CHECKED, viewAs: false });
    }
    fresh();
    const answers = (await readingAs("neither", () => nextAs("chloe"))).body;
    // The course's overview is read with every read working, as the card on Home was drawn from one read before.
    const card = await homeCard("chloe", { runId: RUN.agi, answers });
    assert.ok(card.text.includes(COURSE_NOT_CHECKED), card.text);
    assert.doesNotMatch(card.html, /data-testid="excuse-open"|data-four-choices|<textarea|<button/);
  });

  test("the kind not known: the course page hands the one sentence to its card, which draws it and offers nothing", async () => {
    fresh();
    const page = await readingAs("neither", () => draw("chloe", LearnHome, { runId: RUN.agi }));
    assert.equal(page.to, null, page.to);
    assert.equal(page.element.props.courseNotChecked, COURSE_NOT_CHECKED);
    assert.equal(page.element.props.changeGroup, null, "no change of group is offered");
    for (const key of ["cantMakeIt", "joiningOnline", "excused", "anotherSession"]) assert.equal(page.element.props[key], null, key);
    const overview = await w.call("chloe", routes.overview.GET, { runId: RUN.agi }, { course: true });
    const html = renderToStaticMarkup(createElement(RunHomeView, { ...page.element.props, data: overview.body, ticks: TICKS, readingCards: CARDS }));
    assert.ok(textOf(html).includes(COURSE_NOT_CHECKED));
    assert.doesNotMatch(html, /data-testid="excuse-open"|<textarea/);
    assert.doesNotMatch(textOf(html), /Ask to be excused|Go to another session this week|Change group for good|I’m joining online/);
    // With every read working the same page hands no such sentence.
    fresh();
    const working = await draw("chloe", LearnHome, { runId: RUN.agi });
    assert.equal(Object.hasOwn(working.element.props, "courseNotChecked"), false);
  });
});

describe("19. a press that cannot tell the course's kind saves nothing, on either kind of course, however it arrives", () => {
  /** A fresh world at `time`, as each test of this file starts. */
  function fresh(time) {
    mock.timers.setTime(time.getTime());
    const seed = intakeHubSeed();
    seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], status: "applications-open" };
    w.reset(seed);
    world.viewAs = false;
  }
  /** Everything stored, but the email log, which `world.mail` says. */
  const stored = () => JSON.stringify(world.db.paths().filter((path) => !path.startsWith("emailSends/")).sort().map((path) => [path, world.db.read(path)]));
  /** Every request to be excused stored with a reason in it. */
  const reasonsStored = () =>
    world.db
      .paths()
      .filter((path) => path.startsWith("courseRequests/"))
      .map((path) => world.db.read(path))
      .filter((request) => request?.kind === "excused" && typeof request.reason === "string" && request.reason !== "");

  /**
   * While `run` runs, the first read of a group's own document fails and
   * every later read works: the press's own read of the course before its
   * transaction cannot be made, though everything after it reads.
   */
  async function groupReadFailsOnce(run) {
    const stores = [...new Set([world.db, world.courseDb].filter(Boolean))];
    const real = stores.map((store) => store.collection);
    let failed = false;
    const bound = (target, key) => {
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    };
    stores.forEach((store, index) => {
      store.collection = function (name, ...rest) {
        const collection = real[index].call(this, name, ...rest);
        if (name !== "courseGroups") return collection;
        return new Proxy(collection, {
          get(target, key) {
            if (key !== "doc") return bound(target, key);
            return (...args) =>
              new Proxy(target.doc(...args), {
                get(ref, refKey) {
                  if (refKey === "get" && !failed) {
                    return async () => {
                      failed = true;
                      throw new Error("the group could not be read");
                    };
                  }
                  return bound(ref, refKey);
                },
              });
          },
        });
      };
    });
    const logged = mock.method(console, "error", () => {});
    try {
      return await run();
    } finally {
      stores.forEach((store, index) => (store.collection = real[index]));
      logged.mock.restore();
    }
  }

  const WAYS = {
    "only the per-course terms failing": (run) => termsUnread(run),
    "both reads failing": (run) => termsUnread(run, { all: true }),
  };
  const REFUSED = { status: 500, body: { error: COURSE_NOT_CHECKED } };
  const answerOf = (answer) => ({ status: answer.status, body: JSON.parse(JSON.stringify(answer.body)) });

  /** Mo's four presses on the intake's course, each as a crafted body sent straight at its route (the card offers the two requests nowhere there). */
  const INTAKE = [
    {
      name: "asking to be excused",
      byGroup: true,
      press: () => w.call("mo", routes.excused.POST, { groupId: TUESDAYS }, { body: { inPerson: true, ownOnline: true, otherOnline: true, sessionKeys: ["w01"], reason: "A hospital appointment I cannot move." }, course: true }),
    },
    { name: "asking for another session", byGroup: false, press: () => w.call("mo", routes.visitAsk.POST, { runId: SPRING }, { body: { hostGroupId: THURSDAYS }, course: true }) },
    { name: "joining online", byGroup: true, press: () => w.call("mo", routes.joiningOnline.POST, { groupId: TUESDAYS }, { body: { sessionKey: "w01", online: true }, course: true }) },
    { name: "asking to move for good", byGroup: false, press: () => w.call("mo", routes.moveAsk.POST, { runId: SPRING }, { body: { toGroupId: THURSDAYS, reason: "My shifts moved to Tuesdays." }, course: true }) },
  ];
  /** Chloe's four presses on her combined form's course. */
  const COMBINED = [
    {
      name: "asking to be excused",
      byGroup: true,
      press: () => w.call("chloe", routes.excused.POST, { groupId: B }, { body: { inPerson: true, ownOnline: true, otherOnline: true, sessionKeys: ["w04"], reason: "A field trip I cannot miss." }, course: true }),
    },
    { name: "asking for another session", byGroup: false, press: () => w.call("chloe", routes.visitAsk.POST, { runId: RUN.agi }, { body: { hostGroupId: C }, course: true }) },
    { name: "joining online", byGroup: true, press: () => w.call("chloe", routes.joiningOnline.POST, { groupId: B }, { body: { sessionKey: "w04", online: true }, course: true }) },
    { name: "asking to move for good", byGroup: false, press: () => w.call("chloe", routes.moveAsk.POST, { runId: RUN.agi }, { body: { toGroupId: C, reason: "My lab moved to that afternoon." }, course: true }) },
  ];

  test("an intake's course, with only the per-course terms failing and with both failing: each press is refused with the one sentence and nothing at all is written, no reason included", async () => {
    for (const choice of INTAKE) {
      for (const [way, reading] of Object.entries(WAYS)) {
        fresh(MONDAY);
        const before = stored();
        const answer = answerOf(await reading(choice.press));
        assert.deepEqual(answer, REFUSED, `${choice.name}, ${way}`);
        assert.equal(stored(), before, `${choice.name}, ${way}: nothing at all is written`);
        assert.deepEqual(world.mail, [], `${choice.name}, ${way}: nobody is emailed`);
        assert.deepEqual(reasonsStored(), [], `${choice.name}, ${way}: no reason is stored`);
      }
    }
  });

  test("an intake's course with every read working: the crafted requests are refused as before and store no reason, and joining online and the move are answered as before", async () => {
    const answers = [];
    for (const choice of INTAKE) {
      fresh(MONDAY);
      const answer = answerOf(await choice.press());
      answers.push([choice.name, answer.status]);
      assert.deepEqual(reasonsStored(), [], `${choice.name}: no reason is stored`);
    }
    assert.deepEqual(answers, [["asking to be excused", 409], ["asking for another session", 409], ["joining online", 200], ["asking to move for good", 200]]);
    fresh(MONDAY);
    assert.deepEqual(answerOf(await INTAKE[0].press()), { status: 409, body: { error: NO_MORE_REQUESTS } });
  });

  test("a combined form's course: with the kind known each press stores what it stores with every read working, a reason to be excused included; with both reads failing it is refused and nothing at all is written", async () => {
    for (const choice of COMBINED) {
      fresh(NOW);
      const working = answerOf(await choice.press());
      const workingStored = stored();
      const workingMail = JSON.stringify(world.mail);
      assert.equal(working.status, 200, `${choice.name}: ${JSON.stringify(working.body)}`);
      assert.notEqual(workingMail, "[]", `${choice.name}: with every read working somebody is emailed`);
      fresh(NOW);
      const unread = answerOf(await WAYS["only the per-course terms failing"](choice.press));
      assert.deepEqual(unread, working, `${choice.name}: the kind known from the combined forms alone`);
      assert.equal(stored(), workingStored, `${choice.name}: what is stored`);
      assert.equal(JSON.stringify(world.mail), workingMail, `${choice.name}: who is emailed`);
      fresh(NOW);
      const before = stored();
      const neither = answerOf(await WAYS["both reads failing"](choice.press));
      assert.deepEqual(neither, REFUSED, `${choice.name}, both reads failing`);
      assert.equal(stored(), before, `${choice.name}, both reads failing: nothing at all is written`);
      assert.deepEqual(world.mail, [], `${choice.name}, both reads failing: nobody is emailed`);
    }
    // The kind known: the request to be excused keeps its reason and the programme's ids, as it always has.
    fresh(NOW);
    await WAYS["only the per-course terms failing"](COMBINED[0].press);
    const [kept] = reasonsStored();
    assert.equal(kept?.reason, "A field trip I cannot miss.");
    assert.equal(kept?.status, "waiting");
    assert.ok(kept?.roundId && kept?.programmeId, "the programme's ids, read from the combined forms alone");
  });

  test("the press's own read of the group failing a moment before (asking to be excused, joining online): refused with the one sentence and nothing written, on either kind of course", async () => {
    const each = [
      ...INTAKE.filter((choice) => choice.byGroup).map((choice) => ({ ...choice, time: MONDAY, course: "an intake's" })),
      ...COMBINED.filter((choice) => choice.byGroup).map((choice) => ({ ...choice, time: NOW, course: "a combined form's" })),
    ];
    assert.equal(each.length, 4);
    for (const choice of each) {
      fresh(choice.time);
      const before = stored();
      const answer = answerOf(await groupReadFailsOnce(choice.press));
      assert.deepEqual(answer, REFUSED, `${choice.name} on ${choice.course} course`);
      assert.equal(stored(), before, `${choice.name} on ${choice.course} course: nothing at all is written`);
      assert.deepEqual(world.mail, [], `${choice.name} on ${choice.course} course: nobody is emailed`);
      assert.deepEqual(reasonsStored(), [], `${choice.name} on ${choice.course} course: no reason is stored`);
    }
  });
});
