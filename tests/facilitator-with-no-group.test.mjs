/**
 * A FACILITATOR WITH NO GROUP YET (run via `npm test`): what a standing as a
 * facilitator of a course run opens before any group names its holder.
 *
 * THE WORLD is the facilitator guide's (`tests/lib/facilitatorGuideWorld.mjs`:
 * AGI Strategy's run in its third week, its groups, facilitators, lead and
 * people), with the guide loaded. On top of it, the suite writes one standing
 * as the store keeps one (`courseFacilitating/{runId}__standing__{uid}`) for
 * the member who holds no role anywhere, so the standing is the only thing
 * that could open anything to them.
 *
 * Held:
 *
 *  1. THE GATE'S FOURTH DOOR: a standing on a live run of the course, not
 *     ended, the account still standing, admits as "standing" with no groups;
 *     an ended standing, a standing on another course's run, a run being
 *     destroyed, an account that no longer stands, a co-facilitator's role
 *     and a damaged record admit nobody; every other reader is answered as
 *     before, and a facilitator of a group keeps the facilitators' door.
 *  2. NOTHING ABOUT A PARTICIPANT: every page of the guide the door opens,
 *     the short list of guides and the route Home asks, read as them, name no
 *     participant and carry no participant's uid, and no register or group.
 *  3. THE MENU: the answer carries the course under `noGroupYet` for them
 *     alone (everybody else's answer is what it was), and the Facilitating
 *     part draws the guide alone; the short list of guides says "No group
 *     yet".
 *  4. HOME: one card for the course, in both states (Availability needed,
 *     then given), with the run's training while it is set; no card for a
 *     facilitator of a group on the course, nor once the standing has ended.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COURSE, NOW, RUN, makeFacilitatorGuideWorld, textOf } from "./lib/facilitatorGuideWorld.mjs";
import { GRID, week } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeFacilitatorGuideWorld("__facilitatorWithNoGroupSuite");
const { world, reset, seedGuide, index, coursePage, docPage, gate, loadTs, draw, sessionFor } = w;

const menuRead = await loadTs(join("lib", "courses", "facilitatingMenuRead.ts"));
const writers = await loadTs(join("lib", "messages", "writers.ts"));
const nav = await loadTs(join("layout", "appNav.ts"));
const cards = await loadTs(join("lib", "courses", "facilitating", "noGroupCards.ts"));
const words = await loadTs(join("lib", "courses", "facilitating", "words.ts"));
const askWords = await loadTs(join("lib", "courses", "facilitatorAsks", "words.ts"));
const HomeNoGroupYet = (await loadTs(join("app", "(app)", "dashboard", "HomeNoGroupYet.tsx"))).default;
const guidesPage = (await loadTs(join("app", "(app)", "learn", "facilitator-guide", "page.tsx"))).default;

/** The member who holds no role anywhere: the standing is all they have. */
const WAITING = "nobody";
const ADDED = new Date("2026-11-10T10:00:00Z");
const standingPath = (uid, runId = RUN.agi) => `courseFacilitating/${runId}__standing__${uid}`;

/** A standing as `writeStandingIn` writes one. */
function standing(uid, over = {}) {
  return {
    kind: "standing",
    runId: RUN.agi,
    termId: "a-made-up-term__t3rm0099",
    intakeId: "a-made-up-intake",
    uid,
    role: "facilitator",
    how: "by-hand",
    byUid: "claudia",
    at: ADDED,
    availabilityAskedAt: null,
    availabilityAsks: 0,
    endedAt: null,
    endedByUid: "",
    ...over,
  };
}

/** A saved week and campuses, confirmed at `at` (or not). */
function savedWeek(at) {
  const usual = week({ 3: [["16:00", "20:00"]] });
  const base = { grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] };
  return at ? { ...base, usualConfirmedAt: at.toISOString(), usualConfirmedReading: usual.days.join("") } : base;
}

beforeEach(async () => {
  reset();
  await seedGuide();
  if (!world.db.read(`users/${WAITING}`)) world.db.seed(`users/${WAITING}`, account(WAITING, "Nell Carter"));
  world.db.seed(standingPath(WAITING), standing(WAITING));
});

const db = () => world.courseDb;

/** Everybody taking part in the run: their uids and the names they are known by. */
function participants() {
  const out = [];
  for (const path of world.db.paths()) {
    if (!path.startsWith("courseEnrolments/")) continue;
    const seat = world.db.read(path);
    if (seat?.runId !== RUN.agi || seat.role !== "learner") continue;
    const user = world.db.read(`users/${seat.uid}`) ?? {};
    out.push({ uid: seat.uid, names: [user.displayName, user.profile?.preferredName, user.profile?.fullName].filter(Boolean) });
  }
  return out;
}

/** Fails on any participant's uid or name in what was drawn. */
function holdsNobody(drawn, where) {
  const people = participants();
  assert.ok(people.length >= 3, "the world has people taking part");
  for (const person of people) {
    assert.ok(!drawn.includes(person.uid), `${where}: carries ${person.uid}`);
    for (const name of person.names) assert.ok(!drawn.includes(name), `${where}: names ${name}`);
  }
}

// ---------------------------------------------------------------------------
// 1. The gate's fourth door
// ---------------------------------------------------------------------------

describe("1. the gate's fourth door", () => {
  test("a standing with no group admits as a standing, with no groups", async () => {
    assert.equal(await gate(WAITING), "standing");
    const reader = await w.guide.access.facilitatorGuideReader(db(), sessionFor(WAITING), COURSE.agi);
    assert.equal(reader.as, "standing");
    assert.equal(reader.groups, undefined);
    assert.equal(await gate(WAITING, COURSE.tais), null, "a standing on one course's run opens no other course");
  });

  test("ended, another course's run, a run being destroyed, an account that no longer stands, a co-facilitator, a damaged record: nobody", async () => {
    const asked = async (over, poke) => {
      world.db.seed(standingPath(WAITING), standing(WAITING, over));
      poke?.();
      const said = await gate(WAITING);
      reset();
      await seedGuide();
      if (!world.db.read(`users/${WAITING}`)) world.db.seed(`users/${WAITING}`, account(WAITING, "Nell Carter"));
      return said;
    };
    assert.equal(await asked({ endedAt: new Date("2026-11-12T10:00:00Z"), endedByUid: "claudia" }), null, "ended");
    assert.equal(await asked({ role: "co-facilitator" }), null, "a co-facilitator's role is not this door");
    assert.equal(await asked({ kind: "ask" }), null, "another kind of document");
    assert.equal(await asked({ uid: "somebody-else" }), null, "a record whose own fields name another person");
    assert.equal(await asked({}, () => world.db.poke(`courseRuns/${RUN.agi}`, { destroying: true })), null, "a run being destroyed");
    assert.equal(await asked({}, () => world.db.poke(`users/${WAITING}`, { role: "pending" })), null, "an account that no longer stands");
    // A standing on Technical AI Safety's run opens that course, never this one.
    world.db.seed(standingPath(WAITING), standing(WAITING, { endedAt: new Date("2026-11-12T10:00:00Z") }));
    world.db.seed(standingPath(WAITING, RUN.tais), standing(WAITING, { runId: RUN.tais }));
    assert.equal(await gate(WAITING), null);
    assert.equal(await gate(WAITING, COURSE.tais), "standing");
  });

  test("everybody else is answered as before, and a standing never narrows a door", async () => {
    for (const who of ["tess", "ola", "lloyd", "yusuf", "amara", "chloe", "una", null]) assert.equal(await gate(who), null, String(who));
    assert.equal(await gate("zach"), "admin");
    assert.equal(await gate("claudia"), "lead");
    // A facilitator of a live group who also holds a standing keeps the facilitators' door, with their groups.
    world.db.seed(standingPath("rahul"), standing("rahul"));
    const rahul = await w.guide.access.facilitatorGuideReader(db(), sessionFor("rahul"), COURSE.agi);
    assert.equal(rahul.as, "facilitator");
    assert.ok(rahul.groups.length > 0);
    // The lead with a standing too is still the lead.
    world.db.seed(standingPath("claudia"), standing("claudia"));
    assert.equal(await gate("claudia"), "lead");
  });

  test("a standing made by an invitation or an application opens the same door", async () => {
    for (const how of ["invitation", "application"]) {
      world.db.seed(standingPath(WAITING), standing(WAITING, { how }));
      assert.equal(await gate(WAITING), "standing", how);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Nothing about a participant
// ---------------------------------------------------------------------------

describe("2. nothing about a participant through the door", () => {
  test("the course page, every page it links to, the list of guides and Home's route", async () => {
    const course = await coursePage(WAITING);
    assert.ok(course.text.length > 0 && !course.text.includes("Only a course’s facilitators"), "the course page is drawn");
    holdsNobody(course.html, "the course page");
    assert.doesNotMatch(course.html, /\/register|\/group\//, "the course page leads to a register or a group");
    const prefix = `/learn/facilitator-guide/${COURSE.agi}/`;
    const docs = [...new Set([...course.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]).filter((href) => href.startsWith(prefix)))];
    assert.ok(docs.length >= 3, `the course page links its documents: ${docs.join(", ")}`);
    for (const href of docs) {
      const page = await docPage(WAITING, decodeURIComponent(href.slice(prefix.length)));
      assert.ok(page.text.length > 0, href);
      holdsNobody(page.html, href);
      assert.doesNotMatch(page.html, /\/register|\/group\//, `${href} leads to a register or a group`);
    }
    const list = await draw(guidesPage, WAITING, {});
    holdsNobody(list.html, "the list of guides");
    const route = await index(WAITING);
    assert.equal(route.status, 200);
    holdsNobody(JSON.stringify(route.body), "the guide's route");
  });
});

// ---------------------------------------------------------------------------
// 3. The menu and the list of guides
// ---------------------------------------------------------------------------

describe("3. the menu's Facilitator guide and the list of guides", () => {
  const title = () => world.db.read(`courseRuns/${RUN.agi}`).courseTitle;

  test("the answer carries the course for them alone, and the part draws the guide alone", async () => {
    const answer = await writers.menuAnswerOf(db(), sessionFor(WAITING), NOW);
    assert.deepEqual(answer, { writes: false, facilitating: [], noGroupYet: [{ courseId: COURSE.agi, courseTitle: title() }] });
    // Everybody else is answered exactly as before: no new key.
    for (const who of ["rahul", "claudia", "zach", "amara", "lloyd"]) {
      const theirs = await writers.menuAnswerOf(db(), sessionFor(who), NOW);
      assert.deepEqual(Object.keys(theirs).sort(), ["facilitating", "writes"], who);
    }
    // A facilitator of a group on the course who holds a standing there too: the group lists the course already.
    world.db.seed(standingPath("rahul"), standing("rahul"));
    assert.equal((await writers.menuAnswerOf(db(), sessionFor("rahul"), NOW)).noGroupYet, undefined);

    const part = nav.facilitatingPartOf([], answer.noGroupYet);
    assert.deepEqual(
      part.entries.map((entry) => [entry.label, entry.href, entry.rule, entry.detail]),
      [["Facilitator guide", `/learn/facilitator-guide/${encodeURIComponent(COURSE.agi)}`, "facilitating", title()]],
    );
    assert.deepEqual(nav.bottomBarFor(part.entries, part).map((word) => word.label), ["Guide"]);
    assert.equal(nav.facilitatingPartOf([], []), null);
    assert.equal(nav.menuFor([], [], [], []), nav.APP_NAV, "nobody with nothing is drawn anything new");
    // With a group on another course too: the guide's entry counts both and opens the list.
    const row = { groupId: "g-x", runId: RUN.tais, name: "Group X", slot: "", room: "", courseId: COURSE.tais, courseTitle: "Another course" };
    const both = nav.facilitatingPartOf([row], answer.noGroupYet).entries;
    assert.deepEqual(both.map((entry) => entry.label), ["Group X", "Facilitator guide"]);
    assert.equal(both[1].href, "/learn/facilitator-guide");
  });

  test("the course is left out on a run that does not count for the menu, and once the standing has ended", async () => {
    world.db.poke(`courseRuns/${RUN.agi}`, { status: "completed" });
    assert.deepEqual(await menuRead.coursesWithNoGroupYet(db(), sessionFor(WAITING), []), []);
    reset();
    await seedGuide();
    if (!world.db.read(`users/${WAITING}`)) world.db.seed(`users/${WAITING}`, account(WAITING, "Nell Carter"));
    world.db.seed(standingPath(WAITING), standing(WAITING, { endedAt: new Date("2026-11-12T10:00:00Z") }));
    assert.deepEqual(await menuRead.coursesWithNoGroupYet(db(), sessionFor(WAITING), []), []);
  });

  test("the list of guides: the course, with “No group yet” under it", async () => {
    const list = await draw(guidesPage, WAITING, {});
    assert.ok(list.text.includes(title()), list.text);
    assert.ok(list.text.includes(words.NO_GROUP_YET), list.text);
    assert.equal(words.NO_GROUP_YET, "No group yet");
    // A facilitator of a group is drawn as before.
    const rahul = await draw(guidesPage, "rahul", {});
    assert.ok(!rahul.text.includes(words.NO_GROUP_YET));
  });
});

// ---------------------------------------------------------------------------
// 4. Home
// ---------------------------------------------------------------------------

describe("4. a card on Home for each course they facilitate with no group", () => {
  const drawCards = (list) => textOf(renderToStaticMarkup(createElement(HomeNoGroupYet, { cards: list })));

  test("while Availability needed: the sentence, the way to their own free page, the guide", async () => {
    const [card, ...more] = await cards.noGroupYetCardsFor(db(), sessionFor(WAITING));
    assert.equal(more.length, 0);
    assert.deepEqual(card, {
      courseId: COURSE.agi,
      courseName: world.db.read(`courseRuns/${RUN.agi}`).courseTitle,
      needed: true,
      freeHref: "/applications/a-made-up-term__t3rm0099/a-made-up-intake/free",
      guideHref: `/learn/facilitator-guide/${encodeURIComponent(COURSE.agi)}`,
      training: null,
    });
    const html = renderToStaticMarkup(createElement(HomeNoGroupYet, { cards: [card] }));
    const text = textOf(html);
    assert.ok(text.includes("Tell us when you’re free and which campuses you can get to, so we can give you a group."), text);
    assert.ok(text.includes("Tell us when you’re free"), text);
    assert.ok(text.includes(askWords.OPEN_THE_GUIDE), text);
    assert.ok(html.includes(`href="${card.freeHref}"`));
    assert.ok(!text.includes(words.GROUP_ONCE_WE_HAVE_TIMES));
    holdsNobody(html, "the Home card");
  });

  test("once given: the other sentence and no button; with the run's training set, the training as the ask page says it", async () => {
    world.db.seed(`availability/${WAITING}`, savedWeek(new Date("2026-11-11T10:00:00Z")));
    world.db.seed(`courseFacilitating/${RUN.agi}__training`, {
      kind: "training",
      runId: RUN.agi,
      dateKey: "2026-11-24",
      time: "17:30",
      room: "A made-up room",
      setByUid: "claudia",
      setAt: ADDED,
    });
    const [card] = await cards.noGroupYetCardsFor(db(), sessionFor(WAITING));
    assert.equal(card.needed, false);
    assert.ok(card.training, "the training is drawn while it is set");
    assert.equal(card.training.text, askWords.trainingText("Claudia"));
    const text = drawCards([card]);
    assert.ok(text.includes("We’ll give you a group once we have the groups’ times, and tell you its day, time and campus then."), text);
    assert.ok(!text.includes(words.TELL_US_FOR_A_GROUP));
    assert.ok(text.includes(askWords.TRAINING) && text.includes(card.training.line) && text.includes("A made-up room"), text);
    // A confirmation made before they were added never counts for a by-hand standing.
    world.db.seed(`availability/${WAITING}`, savedWeek(new Date("2026-11-01T10:00:00Z")));
    assert.equal((await cards.noGroupYetCardsFor(db(), sessionFor(WAITING)))[0].needed, true);
    // An invitation's or an application's standing never reads it.
    world.db.seed(standingPath(WAITING), standing(WAITING, { how: "invitation" }));
    assert.equal((await cards.noGroupYetCardsFor(db(), sessionFor(WAITING)))[0].needed, false);
  });

  test("no card for a facilitator of a group on the course, once the standing has ended, or for anybody without one", async () => {
    world.db.seed(standingPath("rahul"), standing("rahul"));
    assert.deepEqual(await cards.noGroupYetCardsFor(db(), sessionFor("rahul")), []);
    for (const who of ["amara", "claudia", "lloyd", "tess"]) assert.deepEqual(await cards.noGroupYetCardsFor(db(), sessionFor(who)), [], who);
    world.db.seed(standingPath(WAITING), standing(WAITING, { endedAt: new Date("2026-11-12T10:00:00Z"), endedByUid: "claudia" }));
    assert.deepEqual(await cards.noGroupYetCardsFor(db(), sessionFor(WAITING)), []);
    assert.equal(drawCards([]), "");
  });
});
