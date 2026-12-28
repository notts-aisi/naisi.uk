/**
 * A WEEK IN SECTIONS, AS STAFF READ A GROUP'S WORK: the group page's This
 * week's work and Remind, the facilitators' columns and the count of each
 * person's week, on a week with sections and no This week of its author's
 * own. Each asks the one reader of This week
 * (`src/lib/courses/weekBlocks/thisWeekRows.ts`), so the week is done for
 * staff exactly when it is done on its writer's page: every section, its
 * readings among them.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * On the Remind world (`tests/lib/remindWorld.mjs`): Group B with Rahul and
 * Sofia, Amara, Ines, Omar (whose address is on the do-not-email list) and
 * Dev (not told); Rahul holds a place in the group he facilitates; Claudia
 * leads; Zach is an admin. Week 3 (`remindWeek`, two sections: two readings
 * and a reflection, then the written answer) has its This week taken out.
 * Ines has written her reflection and sent her answer, and ticked nothing.
 */
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { B, BEFORE_WEEK3, RUN, answerRow, makeRemindWorld, remindSeed, tickRow } from "./lib/remindWorld.mjs";

const w = await makeRemindWorld("__thisWeekStaffReaders");
const { world, preview, page } = w;
const coursesLib = await w.loadTs("lib/firestore/courses.ts");
const groupsLib = await w.loadTs("lib/firestore/courseGroups.ts");
const workColumns = await w.loadTs("lib/courses/facilitatorWeek/workColumns.ts");
const packs = await w.loadTs("lib/courses/packsAndCases/readers.ts");
const readers = await w.loadTs("lib/courses/weekWork/readers.ts");

const W03 = `courseRuns/${RUN.agi}/weeks/w03`;

/** The Remind world with week 3 in sections, or with its own table when `table`, and Ines's writing done, nothing ticked. */
function seed({ table = false } = {}) {
  const docs = remindSeed();
  if (!table) docs[W03] = { ...docs[W03], blocks: docs[W03].blocks.filter((block) => block.type !== "thisWeek") };
  const reflection = [
    `courseExerciseResponses/${RUN.agi}__ines__w03__r3-rp1`,
    { runId: RUN.agi, uid: "ines", weekId: "w03", weekNumber: 3, exerciseId: "r3-rp1", kind: "reflection", responseType: "text", text: "Ines thought about it.", firstWrittenAt: BEFORE_WEEK3, updatedAt: BEFORE_WEEK3 },
  ];
  return { ...docs, ...Object.fromEntries([reflection, answerRow("ines", 3, "r3-wa", 20, BEFORE_WEEK3, BEFORE_WEEK3)]) };
}

beforeEach(() => w.reset(seed()));

const peopleOf = (response) => (response.body?.preview?.people ?? []).map((person) => person.uid);
const textOf = (row) => row.week.text;
const tickInes = () => {
  for (const id of ["r3-s1", "r3-s2"]) world.db.seed(...tickRow("ines", 3, id, BEFORE_WEEK3));
};

describe("the group's This week's work and Remind, as the group's facilitator, the lead and an admin", () => {
  test("a week whose writing is done and whose readings are not is not done, and Remind reaches its person; ticked, it is done", async () => {
    for (const [viewer, who] of [["facilitator", "rahul"], ["lead", "claudia"], ["admin", "zach"]]) {
      w.reset(seed());
      let view = await page(viewer, who, 3);
      const ines = view.work.rows.find((row) => row.uid === "ines");
      assert.notEqual(textOf(ines), "Done on time", `${who}: Ines's week is done with nothing ticked`);
      assert.equal(ines.remindable, true, who);
      assert.equal(textOf(view.work.rows.find((row) => row.uid === "amara")), "Done on time", who);
      assert.deepEqual(peopleOf(await preview(who, 3)), ["ines"], who);
      tickInes();
      view = await page(viewer, who, 3);
      assert.equal(textOf(view.work.rows.find((row) => row.uid === "ines")), "Done on time", who);
      assert.deepEqual(peopleOf(await preview(who, 3)), [], `${who}: Remind reaches somebody done`);
    }
  });

  test("the same as on the week with its own table, which covers both sections", async () => {
    const said = async () => {
      const view = await page("admin", "zach", 3);
      return { rows: view.work.rows.map((row) => [row.uid, row.week.text, row.remindable]), remind: view.work.remind.count, preview: peopleOf(await preview("rahul", 3)) };
    };
    const inSections = await said();
    w.reset(seed({ table: true }));
    assert.deepEqual(await said(), inSections);
  });
});

describe("the facilitators' columns, and the count of each person's week", () => {
  async function columnsFor(who, viewer) {
    const run = coursesLib.normalizeCourseRun(RUN.agi, world.db.read(`courseRuns/${RUN.agi}`));
    const group = groupsLib.normalizeCourseGroup(B, world.db.read(`courseGroups/${B}`));
    const people = await packs.readDrawPeople(world.courseDb, RUN.agi, group, { isAdmin: viewer.isAdmin }, new Date());
    const columns = await workColumns.loadWorkColumns(world.courseDb, {
      run,
      group,
      actor: w.sessionOf(who),
      viewer,
      weekNumber: 3,
      people,
      reviewHref: (uid, n) => `review?week=${n}&person=${uid}`,
      now: new Date(),
    });
    return columns.find((column) => column.key === "week");
  }

  test("a facilitator, the lead and an admin read the week's cell as done only once every section is", async () => {
    for (const [who, viewer] of [
      ["rahul", { isAdmin: false, leadOf: null }],
      ["claudia", { isAdmin: false, leadOf: "lead" }],
      ["zach", { isAdmin: true, leadOf: null }],
    ]) {
      w.reset(seed());
      const before = await columnsFor(who, viewer);
      assert.ok(before.cells.ines, `${who} has no cell of Ines's`);
      assert.notEqual(before.cells.ines.text, "Done on time", who);
      tickInes();
      assert.equal((await columnsFor(who, viewer)).cells.ines.text, "Done on time", who);
    }
  });

  test("a co-facilitator never reads the facilitator's own week there, as on a table week", async () => {
    const asSofia = await columnsFor("sofia", { isAdmin: false, leadOf: null });
    assert.equal(asSofia.cells.rahul ?? null, null);
  });

  test("each person's week counts its sections: one of two done with the readings unticked, two of two ticked", async () => {
    const blocks = coursesLib.normalizeCourseWeek("w03", world.db.read(W03)).blocks;
    const count = async () => {
      const found = await readers.loadPeopleWeekProgress(world.courseDb, { runId: RUN.agi, weekNumber: 3, blocks, uids: ["ines"], submittedAt: () => null });
      const ines = found.get("ines");
      return [ines.done, ines.of, ines.weekDone];
    };
    assert.deepEqual(await count(), [1, 2, false]);
    tickInes();
    assert.deepEqual(await count(), [2, 2, true]);
  });
});
