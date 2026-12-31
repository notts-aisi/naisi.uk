/**
 * "SEE IT AS" DRAWS EXACTLY WHAT THE READER IS DRAWN: the payload it builds for
 * a reader who is nobody deep-equals the member's own read of the run (the
 * overview route, `GET /api/courses/runs/[runId]/overview`) for a seeded
 * reader with nothing done, but for a written list of fields that name them
 * or their place, each with its reason.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/weekBlocksPageWorld.mjs` (AGI Strategy's run in week
 * 3: Group B meets tonight, Rahul and Sofia run it, Chloe is in it and told),
 * with week 5 written in sections and published, so the payload holds weeks
 * with their own This week and a week in sections, and a week written before
 * blocks. Compared:
 *
 *  1. A participant: Chloe, who has done nothing, against "See it as" a
 *     participant in Group B.
 *  2. A facilitator: Rahul, who runs Group B alone and has done nothing,
 *     against "See it as" a facilitator of Group B.
 *  3. Somebody with a place before groups go out, on a course whose week 1
 *     opens to them: a holder through week 1's door, against "See it as"
 *     somebody with a place and no group yet.
 *  4. The sealed predictions card, on the week it is sealed in and the week
 *     it opens in, before and after the session it waits on: Chloe's own card
 *     (nothing answered) and Rahul's, against "See it as" a participant and
 *     a facilitator of Group B. The same, field for field.
 *  5. A week in sections whose last section is a case study, before its
 *     session, while it is under way and after it (`tests/lib/packsAndCasesWorld.mjs`):
 *     Chloe's own week page with nothing done, against "See it as" a
 *     participant in Group B. The list of sections (each section's time and
 *     when it is due on one line, the count, each row's mark) and the line in
 *     each section's own head that says what finishes it are the same, word
 *     for word: before the session the case study's ready mark is counted;
 *     once the session has started a mark not ticked counts for nothing, so
 *     the case study's row leaves the count and carries no mark, in both.
 *  6. The course home: what the course home's server page hands its shell,
 *     with the overview the shell reads, for Chloe with nothing done and
 *     nothing said, against what "See it as" a participant in Group B hands
 *     the same view; a co-facilitator's the same as a participant's; Rahul's
 *     against "See it as" a facilitator of Group B; and, on a course of a
 *     per-course term, Pia's (a place and no group yet) against "See it as"
 *     a place with no group, each with the view's own defaults for what the
 *     page leaves out. The time question is compared whole. Not compared: the ticks (each page's own hook or held
 *     in the page) and the cards that read their own routes, which "See it
 *     as" draws from what its server read (the group's people left out on
 *     purpose; see `tests/see-as-home.test.mjs`).
 *
 * A change to what the overview hands a reader, or to how "See it as" builds
 * it, that is not one of the listed fields fails here.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RUN as GROUP_RUN, groupSeed, makeGroupWorld } from "./lib/groupPublishedWorld.mjs";
import { COURSE } from "./lib/hubAttendanceWorld.mjs";
import { blockWeekDoc, makePacksAndCasesWorld, packsSeed, weekBlocksFor, textOf as packsTextOf } from "./lib/packsAndCasesWorld.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { STORED_CARD } from "./lib/sealedPredictionsWorld.mjs";
import { asAboveSections, asBesideSections, sectionListHtml } from "./lib/sectionListForms.mjs";
import { B, NOW, RUN, makeWeekBlocksPageWorld, weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";
import { INTAKE, SPRING, TERM, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const w = await makeWeekBlocksPageWorld("__seeAsAgrees");
const { world, call, loadTs, routes } = w;
const { readSeeAsRun } = await loadTs(join("lib", "courses", "seeItAs", "run.ts"));
const { seeAsPayload } = await loadTs(join("lib", "courses", "seeItAs", "payload.ts"));
const { seeAsPredictions } = await loadTs(join("lib", "courses", "seeItAs", "predictions.ts"));
const { ownPredictionsView } = await loadTs(join("lib", "courses", "predictions", "own.ts"));

/** Week 5, written in sections and published, so the payload carries a week in sections beside the others. */
function seed() {
  w.reset();
  world.db.seed(`courseRuns/${RUN.agi}/weeks/w05`, { ...syntheticWeekDoc({ weekNumber: 5 }), title: "Week five in sections", blocks: sectionedWeekBlocks(), published: true });
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
});

async function overviewOf(who) {
  const answer = await call(who, routes.overview.GET, { runId: RUN.agi }, { course: true });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return answer.body;
}

async function seeAs(role, groupId, place = null) {
  world.course = true;
  try {
    const run = await readSeeAsRun(world.courseDb, RUN.agi);
    const group = groupId ? run.groups.find((each) => each.id === groupId) : null;
    return structuredClone(await seeAsPayload(world.courseDb, run, role, group, place, new Date()));
  } finally {
    world.course = false;
  }
}

/** A copy of `payload` with each listed path set to a mark, so only what is not listed is compared. */
function without(payload, paths) {
  const copy = structuredClone(payload);
  for (const path of paths) {
    const parts = path.split(".");
    const visit = (node, at) => {
      if (node === null || node === undefined) return;
      const part = parts[at];
      if (part === "*") {
        for (const each of node) visit(each, at + 1);
        return;
      }
      if (at === parts.length - 1) {
        if (part in node) node[part] = "(set aside)";
        return;
      }
      visit(node[part], at + 1);
    };
    visit(copy, 0);
  }
  return copy;
}

/**
 * WHAT IS LET DIFFER, AND WHY. Every other field of the payload, for every
 * week, is the same.
 */
const PARTICIPANT_DIFFERS = {
  "enrolment.joinedWeekNumber": "the week their own place began, which is theirs: \"See it as\" draws a place from week 1",
  ownAttendance: "their own row out of their group's registers: \"See it as\" reads nobody's attendance",
  "group.meetingUrl": "the group's joining link, which is never handed to \"See it as\"",
  "groups.*.meetingUrl": "the same joining link, on the list of the reader's groups, never handed to \"See it as\"",
  "group.calendar.nextSession.meetingUrl": "the link of the next session, never handed to \"See it as\"",
  "groups.*.calendar.nextSession.meetingUrl": "the next session's link on the list of the reader's groups, never handed over",
};

/**
 * A facilitator's seat is compared whole (its role, status, group and the week it began are the same as "See it
 * as" draws them); what differs is what names them among the group's facilitators.
 */
const FACILITATOR_DIFFERS = {
  ...Object.fromEntries(Object.entries(PARTICIPANT_DIFFERS).filter(([field]) => !field.startsWith("enrolment."))),
  "group.facilitatorNames": "their own name is left out of their own group's facilitators; \"See it as\" is nobody, so it names them all",
  "groups.*.facilitatorNames": "the same names on the list of the reader's groups, their own left out of theirs",
  askToSwap: "who they ask to swap a pack or a case leaves themselves out; \"See it as\" names every facilitator of the group",
};

describe("1. a participant with nothing done, and \"See it as\" a participant in the same group", () => {
  test("the payloads agree but for the listed fields, on every week: in sections, with their own This week, and written before blocks", async () => {
    const real = await overviewOf("chloe");
    const drawn = await seeAs("participant", B);
    const shapes = real.weeks.map((week) => (week.thisWeek ? (week.thisWeek.shape ?? "table") : "none"));
    assert.ok(shapes.includes("sections") && shapes.includes("table") && shapes.includes("none"), `the world has no week of each shape: ${shapes}`);
    assert.ok(real.group?.id === B && real.enrolment?.role === "learner", "Chloe is not a participant placed in Group B");
    // Nothing of Chloe's is done: every row of every week has nothing written, sent, picked or handed in.
    for (const week of real.weeks) for (const row of week.thisWeek?.rows ?? []) if (row.type === "task") assert.deepEqual([row.written, row.sent, row.handedIn], [[], [], []]);
    assert.deepEqual(without(drawn, Object.keys(PARTICIPANT_DIFFERS)), without(real, Object.keys(PARTICIPANT_DIFFERS)));
    // What is let differ is only ever emptier in "See it as".
    assert.equal(drawn.group.meetingUrl, null);
    assert.equal(drawn.ownAttendance, null);
  });

  test("on the day the group meets, and the morning after, they still agree", async () => {
    for (const at of [new Date("2026-11-17T18:30:00Z"), new Date("2026-11-18T09:00:00Z")]) {
      mock.timers.setTime(at.getTime());
      const real = await overviewOf("chloe");
      const drawn = await seeAs("participant", B);
      assert.deepEqual(without(drawn, Object.keys(PARTICIPANT_DIFFERS)), without(real, Object.keys(PARTICIPANT_DIFFERS)), at.toISOString());
    }
  });

  test("every listed field says why it differs", () => {
    for (const [field, why] of Object.entries({ ...PARTICIPANT_DIFFERS, ...FACILITATOR_DIFFERS })) assert.ok(why.length > 30, field);
  });
});

describe("2. a facilitator with nothing done, and \"See it as\" a facilitator of the same group", () => {
  test("the payloads agree but for the listed fields", async () => {
    // Rahul runs Group B; Sofia runs it with him and Group A besides, so Rahul is the facilitator of one group.
    const real = await overviewOf("rahul");
    assert.ok(real.access.isFacilitator && real.groups.length === 1 && real.groups[0].id === B, "Rahul does not run Group B alone");
    const drawn = await seeAs("facilitator", B);
    assert.equal(drawn.enrolment?.role, "facilitator");
    assert.deepEqual(without(drawn, Object.keys(FACILITATOR_DIFFERS)), without(real, Object.keys(FACILITATOR_DIFFERS)));
    // "See it as" names every facilitator of the group; Rahul's own page leaves him out, and names the rest the same.
    assert.equal(drawn.group.facilitatorNames.length, real.group.facilitatorNames.length + 1);
    for (const name of real.group.facilitatorNames) assert.ok(drawn.group.facilitatorNames.includes(name), name);
    assert.equal(drawn.group.meetingUrl, null);
  });
});

describe("3. somebody holding a place before groups go out, and \"See it as\" a place with no group yet", () => {
  test("on a course whose week 1 opens to them: the payloads are the same, field for field", async () => {
    const g = await makeGroupWorld("__seeAsAgreesHolder");
    const BEFORE = new Date("2026-10-24T12:00:00Z");
    mock.timers.setTime(BEFORE.getTime());
    const markdownWrite = await g.loadTs(join("lib", "courses", "weekBlocks", "markdownWrite.ts"));
    const paste = await g.loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
    const run = await g.loadTs(join("lib", "courses", "seeItAs", "run.ts"));
    const payload = await g.loadTs(join("lib", "courses", "seeItAs", "payload.ts"));
    const reader = await g.loadTs(join("lib", "courses", "seeItAs", "reader.ts"));
    const docs = groupSeed();
    for (const path of Object.keys(docs)) if (path.startsWith("courseExerciseResponses/")) delete docs[path];
    const blocks = weekOneBlocks("k1", "Before session 1, if you can");
    const read = paste.readPastedWeek({ markdown: markdownWrite.weekToMarkdown({ weekNumber: 1, title: "Who keeps the lamps", blocks }), weekNumber: 1, stored: blocks, dayBeforeTime: null });
    docs[`courseRuns/${GROUP_RUN.agi}/weeks/w01`] = {
      weekNumber: 1, title: read.title, summary: "", guideBlocks: [], materials: [], exercises: [], checklist: [], questions: [],
      estimatedMinutes: null, published: true, blocks: read.blocks, ready: true, readyAt: BEFORE, readyByUid: "claudia",
    };
    docs[`courseRuns/${GROUP_RUN.agi}`].groupsGoOutOn = "2026-10-28";
    g.reset(docs);
    await g.steps.placed();
    const real = await g.call("amara", (await g.loadTs(join("app", "api", "courses", "runs", "[runId]", "overview", "route.ts"))).GET, { runId: GROUP_RUN.agi });
    assert.equal(real.status, 200, JSON.stringify(real.body));
    assert.ok(real.body.beforeGroups, "Amara is not answered through week 1's door");
    g.world.course = true;
    try {
      const seeAsRun = await run.readSeeAsRun(g.world.courseDb, GROUP_RUN.agi);
      const place = await reader.placeOfNobody(g.world.courseDb, seeAsRun);
      assert.equal(place?.kind, "week-one", "week 1's door is shut to a place on this course");
      const drawn = structuredClone(await payload.seeAsPayload(g.world.courseDb, seeAsRun, "no-group", null, place, new Date()));
      assert.deepEqual(drawn, real.body);
    } finally {
      g.world.course = false;
    }
  });
});

describe("4. the sealed predictions card, on its two weeks, and \"See it as\" a participant and a facilitator of the same group", () => {
  const view = async (who, n) => {
    world.course = true;
    try {
      return structuredClone(await ownPredictionsView(world.courseDb, w.sessionOf(who), RUN.agi, n, new Date()));
    } finally {
      world.course = false;
    }
  };
  const drawn = async (role, n) => {
    world.course = true;
    try {
      const run = await readSeeAsRun(world.courseDb, RUN.agi);
      return structuredClone(await seeAsPredictions(world.courseDb, run, role, run.groups.find((each) => each.id === B), n, new Date()));
    } finally {
      world.course = false;
    }
  };

  test("the same card, field for field, sealed in week 5 and opened in week 6, before and after Group B's session", async () => {
    world.db.poke(`courses/${COURSE.agi}`, { predictionCard: { ...structuredClone(STORED_CARD), sealWeek: 5, openWeek: 6 } });
    world.db.poke(`courseRuns/${RUN.agi}/weeks/w06`, { published: true });
    let compared = 0;
    for (const at of [NOW, new Date("2026-12-08T21:00:00Z")]) {
      mock.timers.setTime(at.getTime());
      for (const n of [5, 6]) {
        for (const [who, role] of [["chloe", "participant"], ["rahul", "facilitator"]]) {
          const real = await view(who, n);
          assert.ok(real, `${who} has no card on week ${n}`);
          assert.deepEqual(await drawn(role, n), real, `${role}, week ${n}, ${at.toISOString()}`);
          compared += 1;
        }
      }
    }
    assert.equal(compared, 8);
    // A week that holds neither card holds none in either.
    assert.equal(await view("chloe", 3), null);
    assert.equal(await drawn("participant", 3), null);
  });
});

describe("5. a week's list of sections and its sections' heads, before, during and after the session, and \"See it as\" the same", () => {
  test("word for word: the case study's mark counted before its session, and out of the count once it has started", async () => {
    const p = await makePacksAndCasesWorld("__seeAsAgreesSections");
    const full = weekBlocksFor("w3");
    const blockOf = (id) => structuredClone(full.find((block) => block.id === `w3-${id}`));
    const reading = { ...blockOf("pt-1"), blocks: blockOf("pt-1").blocks.filter((block) => block.type === "source") };
    p.reset(packsSeed({ [`courseRuns/${RUN.agi}/weeks/w03`]: blockWeekDoc(3, "How sure are you, again?", [reading, blockOf("pt-3"), blockOf("cs-1")]) }));
    const SeeAsWeekPage = (await p.loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "weeks", "[n]", "page.tsx"))).default;
    // CHANGED ON PURPOSE: one markup carries the list's two forms, drawn above the sections (a tablet, a phone)
    // and beside them (a laptop); each is read alone, and the two views must agree on both.
    const railOf = (html) => {
      const list = sectionListHtml(html);
      return { above: packsTextOf(asAboveSections(list)), beside: packsTextOf(asBesideSections(list)) };
    };
    const headsOf = (html) => [...html.matchAll(/<p class="partCloses">([^<]*)<\/p>/g)].map((m) => m[1]);
    const seen = async () => {
      p.world.user = p.sessionFor("zach");
      p.world.course = true;
      try {
        return renderToStaticMarkup(await SeeAsWeekPage({ params: Promise.resolve({ runId: RUN.agi, role: "participant", n: "3" }), searchParams: Promise.resolve({ group: B }) }));
      } finally {
        p.world.course = false;
      }
    };
    const rails = {};
    for (const [moment, at] of [["before", "2026-11-17T12:00:00Z"], ["during", "2026-11-17T19:00:00Z"], ["after", "2026-11-17T21:00:00Z"]]) {
      p.at(at);
      const own = (await p.weekPage("chloe", 3)).html;
      const drawn = await seen();
      assert.deepEqual(railOf(drawn), railOf(own), moment);
      assert.deepEqual(headsOf(drawn), headsOf(own), moment);
      assert.ok(headsOf(drawn).length >= 2, `${moment}: no section says what finishes it`);
      rails[moment] = railOf(drawn);
    }
    for (const form of ["above", "beside"]) {
      const before = rails.before[form];
      assert.ok(before.includes("0 of 3 sections done"), before);
      // Before it, counted: nobody's case is given yet, so the row waits on it, as Chloe's does.
      assert.match(before.slice(before.indexOf("Your case study")), /Waiting/);
      for (const moment of ["during", "after"]) {
        const rail = rails[moment][form];
        assert.ok(rail.includes("0 of 2 sections done"), rail);
        assert.doesNotMatch(rail.slice(rail.indexOf("Your case study")), /Next|Done|Waiting/, `${moment}, ${form}: ${rail}`);
      }
    }
    // Where the row's words change: the first section, next to do, says so in a chip above the sections and
    // first in its line beside them, in both views alike.
    assert.match(rails.before.above, /Start with a base rate 20 min · before your session, Tue 17 Nov Next/);
    assert.match(rails.before.beside, /Start with a base rate Next · 20 min · before your session, Tue 17 Nov/);
    mock.timers.setTime(NOW.getTime());
  });
});


// ---------------------------------------------------------------------------
// 6. The course home
// ---------------------------------------------------------------------------

const HomePage = (await loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default;
const { seeAsHome, NO_MARKS_YET } = await loadTs(join("lib", "courses", "seeItAs", "home.ts"));

/** What the course home's view is handed for `who`: the server page's props to its shell, and the overview the shell reads. */
async function realHomeView(who) {
  world.user = w.sessionOf(who);
  world.course = true;
  let props;
  try {
    const element = await HomePage({ params: Promise.resolve({ runId: RUN.agi }) });
    assert.equal(element?.type?.name, "RunHome", `${who}: the course home did not draw its shell`);
    props = structuredClone(element.props);
  } finally {
    world.course = false;
  }
  return { ...props, data: await overviewOf(who) };
}

/** What "See it as" hands the same view for `role` in `groupId`. */
async function seeAsHomeView(role, groupId) {
  world.course = true;
  try {
    const run = await readSeeAsRun(world.courseDb, RUN.agi);
    const home = await seeAsHome(world.courseDb, run, role, run.groups.find((each) => each.id === groupId) ?? null, null, new Date());
    assert.ok(home, `${role}: See it as drew no course home`);
    return structuredClone(home.view);
  } finally {
    world.course = false;
  }
}

/** The overview's own list, under the view's `data`. */
const underData = (differs) => Object.fromEntries(Object.entries(differs).map(([field, why]) => [`data.${field}`, why]));

/**
 * WHAT IS LET DIFFER ON THE COURSE HOME, AND WHY. Every other prop, and every other field of the overview it
 * draws, is the same.
 */
const HOME_PARTICIPANT_DIFFERS = {
  uid: "the session's own uid, which marks them \"(you)\" and keys their ticks: \"See it as\" is nobody, and hands none",
  canLeave:
    "whether their own place came through the course's own door, which only their own row on the run's list says (Chloe's here came another way): \"See it as\" draws a place given through it, and held below for a seat that did",
  // CHANGED ON PURPOSE: the session card's five answers are compared, field for field, but for these two.
  "excused.sessions.*.register":
    "their own line on each finished register of their group (Chloe came to weeks 1 and 2): \"See it as\" reads no register, so no past session has a line",
  "excused.sessions.*.ask":
    "whether a session can still be asked about, which their own line on a finished register decides (Chloe's says she came): held equal below for every session not yet over",
  ...underData(PARTICIPANT_DIFFERS),
};

/** A facilitator's: the session's own uid, and what names them among the group's facilitators. */
const HOME_FACILITATOR_DIFFERS = {
  uid: HOME_PARTICIPANT_DIFFERS.uid,
  ...underData(FACILITATOR_DIFFERS),
};

describe("6. the course home: Chloe's and Rahul's, and \"See it as\" a participant, a co-facilitator and a facilitator of Group B", () => {
  test("a participant: the view is handed the same but for the listed fields, the time question and the session card's answers whole", async () => {
    const real = await realHomeView("chloe");
    const drawn = await seeAsHomeView("participant", B);
    // Compared, not passed over: Chloe is asked the time question, with sessions still to come, and has said nothing.
    assert.ok(real.timeQuestion && real.timeQuestion.answer === null && real.timeQuestion.sessions.length > 0, JSON.stringify(real.timeQuestion));
    assert.deepEqual(drawn.timeQuestion, real.timeQuestion);
    assert.deepEqual(without(drawn, Object.keys(HOME_PARTICIPANT_DIFFERS)), without(real, Object.keys(HOME_PARTICIPANT_DIFFERS)));
    // The card's answers are there to compare, as a participant who has said nothing is offered them.
    for (const field of ["cantMakeIt", "joiningOnline", "excused", "anotherSession", "changeGroup"]) assert.ok(real[field], `Chloe's home is handed no ${field}, so it is not compared`);
    assert.ok(real.anotherSession.offer && real.changeGroup.offer, "Chloe is offered neither another session nor a change of group");
    // Every session not yet over is asked about the same; a past one reads, with no line, as not finished.
    const now = Date.now();
    for (const [at, session] of real.excused.sessions.entries()) {
      const seen = drawn.excused.sessions[at];
      if (session.endsAt && Date.parse(session.endsAt) <= now) assert.deepEqual([seen.register, seen.ask], [null, { open: false, why: "not-finished" }], session.sessionKey);
      else assert.deepEqual([seen.register, seen.ask], [session.register, session.ask], session.sessionKey);
    }
    // What is let differ is only ever emptier in "See it as", but the way out, which follows the course's own door.
    assert.equal(drawn.uid, "");
    assert.deepEqual(drawn.data.ownAttendance, NO_MARKS_YET);
  });

  test("a participant whose place came through the course's own door: the way out agrees too", async () => {
    world.db.seed(`courseApplications/${RUN.agi}__chloe`, {
      uid: "chloe",
      runId: RUN.agi,
      status: "accepted",
      fromForm: { roundId: "autumn-2026__sm4llt3rm", programmeId: "agi-strategy" },
    });
    const real = await realHomeView("chloe");
    const drawn = await seeAsHomeView("participant", B);
    assert.equal(real.canLeave, true, "Chloe's place through the form gives her no way out here");
    assert.equal(drawn.canLeave, real.canLeave);
    // Once the course's last session is over, neither has a way out.
    mock.timers.setTime(new Date("2026-12-24T12:00:00Z").getTime());
    assert.equal((await seeAsHomeView("participant", B)).canLeave, false);
    assert.equal((await realHomeView("chloe")).canLeave, false);
  });

  test("a co-facilitator is handed a participant's home, prop for prop", async () => {
    assert.deepEqual(await seeAsHomeView("co-facilitator", B), await seeAsHomeView("participant", B));
  });

  test("a facilitator: the same but for the listed fields, the facilitators' guide among what is compared", async () => {
    const real = await realHomeView("rahul");
    const drawn = await seeAsHomeView("facilitator", B);
    assert.ok(real.facilitatorGuide, "Rahul's home is handed no facilitators' guide, so it is not compared");
    assert.deepEqual(without(drawn, Object.keys(HOME_FACILITATOR_DIFFERS)), without(real, Object.keys(HOME_FACILITATOR_DIFFERS)));
    assert.equal(drawn.uid, "");
  });

  test("somebody with a place and no group yet, on a course of a per-course term: the page's props, with the view's defaults, are See it as's but for the uid", async () => {
    const p = await makeWeeksTabWorld("__seeAsAgreesPlace");
    p.reset(intakeHubSeed());
    mock.timers.setTime(new Date("2027-02-01T12:00:00Z").getTime());
    const page = (await p.loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default;
    const overview = await p.courseRoute("runs", "[runId]", "overview");
    const placeRun = await p.loadTs(join("lib", "courses", "seeItAs", "run.ts"));
    const placeReader = await p.loadTs(join("lib", "courses", "seeItAs", "reader.ts"));
    const placeHome = await p.loadTs(join("lib", "courses", "seeItAs", "home.ts"));
    const defaults = runHomeViewDefaults();

    // Pia's own: the server page's props to its shell, the view's defaults under them, and the overview it reads.
    p.world.user = p.sessionOf("pia");
    p.world.course = true;
    let props;
    try {
      const element = await page({ params: Promise.resolve({ runId: SPRING }) });
      assert.equal(element?.type?.name, "RunHome", "Pia's course home did not draw its shell");
      props = structuredClone(element.props);
    } finally {
      p.world.course = false;
    }
    const data = await p.call("pia", overview.GET, { runId: SPRING }, { course: true });
    assert.equal(data.status, 200, JSON.stringify(data.body));
    assert.ok(data.body.placeNoGroup, "Pia is not answered through the door for a place with no group");
    const real = { ...defaults, ...props, data: data.body };

    // "See it as" a place with no group, on the same run.
    p.world.course = true;
    let drawn;
    try {
      const run = await placeRun.readSeeAsRun(p.world.courseDb, SPRING);
      const place = await placeReader.placeOfNobody(p.world.courseDb, run);
      assert.equal(place?.kind, "no-group");
      const home = await placeHome.seeAsHome(p.world.courseDb, run, "no-group", null, place, new Date());
      assert.ok(home, "See it as drew no course home for a place with no group");
      drawn = { ...defaults, ...structuredClone(home.view) };
    } finally {
      p.world.course = false;
    }
    assert.deepEqual(without(drawn, ["uid"]), without(real, ["uid"]));
    assert.deepEqual([drawn.uid, real.uid], ["", "pia"]);
  });

  test("a participant on an intake's course: See it as is handed the four choices for nobody, the same week and rows, and draws that card, never the older requests", async () => {
    const p = await makeWeeksTabWorld("__seeAsAgreesIntake");
    p.reset(intakeHubSeed());
    p.world.db.poke(`courseRuns/${SPRING}`, { status: "applications-open" });
    // Mon 8 Feb 2027: Spring Tuesdays' first session is tomorrow; Mo has a told place in it.
    mock.timers.setTime(new Date("2027-02-08T12:00:00Z").getTime());
    const page = (await p.loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default;
    const overview = await p.courseRoute("runs", "[runId]", "overview");
    const placeRun = await p.loadTs(join("lib", "courses", "seeItAs", "run.ts"));
    const placeHome = await p.loadTs(join("lib", "courses", "seeItAs", "home.ts"));
    const { choicesOf } = await p.loadTs(join("features", "courses", "fourChoices", "FourChoicesSheet.tsx"));
    const View = (await p.loadTs(join("features", "courses", "RunHomeView.tsx"))).default;

    p.world.user = p.sessionOf("mo");
    p.world.course = true;
    let real;
    try {
      const element = await page({ params: Promise.resolve({ runId: SPRING }) });
      assert.equal(element?.type?.name, "RunHome", "Mo's course home did not draw its shell");
      real = structuredClone(element.props);
    } finally {
      p.world.course = false;
    }
    const data = await p.call("mo", overview.GET, { runId: SPRING }, { course: true });
    assert.equal(data.status, 200, JSON.stringify(data.body));

    p.world.course = true;
    let drawn;
    try {
      const run = await placeRun.readSeeAsRun(p.world.courseDb, SPRING);
      const group = run.groups.find((each) => each.id === data.body.group.id);
      const home = await placeHome.seeAsHome(p.world.courseDb, run, "participant", group, null, new Date());
      assert.ok(home, "See it as drew no course home for a participant");
      drawn = structuredClone(home.view);
    } finally {
      p.world.course = false;
    }

    assert.deepEqual([real.onIntake, drawn.onIntake], [true, true]);
    assert.ok(real.fourChoices && drawn.fourChoices, "both are handed the four choices");
    const same = (view) => ({
      weekNumber: view.weekNumber,
      own: { groupId: view.own.groupId, sessionKey: view.own.sessionKey, day: view.own.day, time: view.own.time, room: view.own.room, startsAt: view.own.startsAt, endsAt: view.own.endsAt },
      sessions: view.swap.sessions.map((each) => [each.groupId, each.day, each.time, each.room, each.startsAt, each.over]),
      rows: choicesOf(view).map((each) => each.value),
    });
    assert.deepEqual(same(drawn.fourChoices), same(real.fourChoices));
    // Nobody in particular: nothing of a person, no cover named, no place read.
    assert.deepEqual([drawn.fourChoices.afterAbsence, drawn.fourChoices.visiting, drawn.fourChoices.own.covering], [null, null, null]);

    // Drawn, locked: the four choices' one button, and none of the older requests.
    const NOTHING = () => null;
    const cards = { RunUpdates: NOTHING, ThisWeekCard: NOTHING, YourGroup: NOTHING, FacilitatorGroupPanel: NOTHING };
    const ticks = { isDone: () => false, tick: async () => ({ saved: false }), toggle: async () => false, byItemId: new Map(), canTick: false, loading: false, error: null };
    const html = renderToStaticMarkup(createElement(View, { ...drawn, ticks, readingCards: cards, sessionCardsLocked: true }));
    assert.match(html, /data-four-choices/);
    assert.doesNotMatch(html, /data-testid="excuse-open"/);
    assert.doesNotMatch(packsTextOf(html), /Go to another session this week|Change group for good|Ask to be excused/);
  });

  test("with a co-lead beside the lead, See it as says every lead decides a move for good, as the participant's own card does", async () => {
    const p = await makeWeeksTabWorld("__seeAsAgreesCoLead");
    const seed = intakeHubSeed();
    // Yusuf (SU-recognised committee, so a co-lead who stands) beside the intake's lead.
    seed[`admissionRounds/${TERM}`].programmes[INTAKE].coLeadUids = ["yusuf"];
    p.reset(seed);
    p.world.db.poke(`courseRuns/${SPRING}`, { status: "applications-open" });
    mock.timers.setTime(new Date("2027-02-08T12:00:00Z").getTime());
    const page = (await p.loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default;
    const overview = await p.courseRoute("runs", "[runId]", "overview");
    const placeRun = await p.loadTs(join("lib", "courses", "seeItAs", "run.ts"));
    const placeHome = await p.loadTs(join("lib", "courses", "seeItAs", "home.ts"));

    p.world.user = p.sessionOf("mo");
    p.world.course = true;
    let real;
    try {
      real = structuredClone((await page({ params: Promise.resolve({ runId: SPRING }) })).props);
    } finally {
      p.world.course = false;
    }
    const data = await p.call("mo", overview.GET, { runId: SPRING }, { course: true });
    assert.equal(data.status, 200, JSON.stringify(data.body));

    p.world.course = true;
    let drawn;
    try {
      const run = await placeRun.readSeeAsRun(p.world.courseDb, SPRING);
      const group = run.groups.find((each) => each.id === data.body.group.id);
      drawn = structuredClone((await placeHome.seeAsHome(p.world.courseDb, run, "participant", group, null, new Date())).view);
    } finally {
      p.world.course = false;
    }

    assert.equal(real.fourChoices?.move?.offered, true, "Mo is offered a move for good");
    assert.match(real.fourChoices.move.words, /^You ask, and \S+ and \S+ decide\.$/, "the participant's own card names both leads");
    assert.equal(drawn.fourChoices?.move?.words, real.fourChoices.move.words, "See it as names the same leads in the same words");
  });

  test("every listed field says why it differs", () => {
    for (const [field, why] of Object.entries({ ...HOME_PARTICIPANT_DIFFERS, ...HOME_FACILITATOR_DIFFERS })) assert.ok(why.length > 30, field);
  });
});

/**
 * The course home's view's own defaults, read from its source: what it draws for a prop the page leaves out. A page
 * that hands fewer props than "See it as" agrees with it only through these, so they are compared, not assumed.
 */
function runHomeViewDefaults() {
  const source = readFileSync(join(SRC, "features", "courses", "RunHomeView.tsx"), "utf8");
  const noMessages = /const NO_MESSAGES: MessagesEntries = (\{[^;]*\});/.exec(source)?.[1];
  const head = /export default function RunHomeView\(\{([\s\S]*?)\}: ViewProps\)/.exec(source)?.[1];
  assert.ok(noMessages && head, "RunHomeView's defaults could not be read");
  const defaults = {};
  for (const [, name, value] of head.matchAll(/^\s*(\w+) = ([^,\n]+),?$/gm)) {
    defaults[name] = new Function("NO_MESSAGES", `return (${value});`)(new Function(`return (${noMessages});`)());
  }
  assert.ok(Object.keys(defaults).length > 10, JSON.stringify(defaults));
  return defaults;
}
