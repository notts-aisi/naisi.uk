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
 *
 * A change to what the overview hands a reader, or to how "See it as" builds
 * it, that is not one of the listed fields fails here.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { RUN as GROUP_RUN, groupSeed, makeGroupWorld } from "./lib/groupPublishedWorld.mjs";
import { COURSE } from "./lib/hubAttendanceWorld.mjs";
import { blockWeekDoc, makePacksAndCasesWorld, packsSeed, weekBlocksFor, textOf as packsTextOf } from "./lib/packsAndCasesWorld.mjs";
import { renderToStaticMarkup } from "react-dom/server";
import { STORED_CARD } from "./lib/sealedPredictionsWorld.mjs";
import { B, NOW, RUN, makeWeekBlocksPageWorld, weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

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
      const place = await reader.placeBeforeGroups(g.world.courseDb, seeAsRun);
      assert.ok(place, "week 1's door is shut to a place on this course");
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
    const railOf = (html) => {
      const from = html.indexOf('aria-label="This week’s sections"');
      assert.ok(from >= 0, "no list of sections");
      return packsTextOf(html.slice(from, html.indexOf("</nav>", from)));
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
      assert.equal(railOf(drawn), railOf(own), moment);
      assert.deepEqual(headsOf(drawn), headsOf(own), moment);
      assert.ok(headsOf(drawn).length >= 2, `${moment}: no section says what finishes it`);
      rails[moment] = railOf(drawn);
    }
    assert.ok(rails.before.includes("0 of 3 sections done"), rails.before);
    // Before it, counted: nobody's case is given yet, so the row waits on it, as Chloe's does.
    assert.match(rails.before.slice(rails.before.indexOf("Your case study")), /Waiting/);
    for (const moment of ["during", "after"]) {
      assert.ok(rails[moment].includes("0 of 2 sections done"), rails[moment]);
      assert.doesNotMatch(rails[moment].slice(rails[moment].indexOf("Your case study")), /Next|Done|Waiting/, `${moment}: ${rails[moment]}`);
    }
    mock.timers.setTime(NOW.getTime());
  });
});

