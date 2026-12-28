/**
 * A SECTION'S OWN DUE THROUGH THE ROUTES THAT SAVE A WEEK, AND IN THE SESSION
 * AND GO FURTHER INSIDE A SECTION ON THE MEMBER'S PAGE, driven through the
 * real routes and the real week page of the week-blocks page world
 * (`tests/lib/weekBlocksPageWorld.mjs`): Zach, an admin; Claudia, the
 * programme's lead (the persona who may edit a week); Chloe, taking part in
 * Group B; Rahul, who facilitates it; Sofia, who facilitates Groups A and B.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. The paste ("Save"): a section's Due set or changed before anybody sent
 *     the answer it sets is saved, and the answer takes it; after somebody
 *     sent it, refused with today's sentence, as the lead and as an admin;
 *     a Due that keeps the rule the answer was sent against is saved.
 *  2. The in-place edit: an answer's due where its section sets it is
 *     refused; any other edit to such a week saves; a source's time changed
 *     in a section whose every block carries minutes writes the section's
 *     time again.
 *  3. In the session and Go further inside a section, drawn inside it on the
 *     member's page for somebody taking part, a facilitator and staff, and
 *     counted by nothing.
 *
 * Every word and address here is made up.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { NOW, RUN, makeWeekBlocksPageWorld } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeekBlocksPageWorld("__sectionDueAndPlacement");
const { world, call, courseRoute, loadTs } = w;
const R = {
  paste: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks"),
  block: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "blocks", "[blockId]"),
};
const { EDIT_REFUSAL } = await loadTs(join("lib", "courses", "weekEdit", "words.ts"));
const { blockFingerprint, locateBlock } = await loadTs(join("lib", "courses", "weekEdit", "model.ts"));
const { normalizeCourseWeek } = await loadTs(join("lib", "firestore", "courses.ts"));

const W4 = `courseRuns/${RUN.agi}/weeks/w04`;
const AT = { runId: RUN.agi, weekId: "w04" };
const T_SENT = new Date("2026-11-12T10:00:00Z");

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });

/** Week 4, written in sections: a reading and a stop, the written answer, then In the session and Go further inside a section. */
function sectionedWeek({ due = null, minutes = false } = {}) {
  return [
    {
      id: "pt-d1",
      type: "part",
      title: "Read and stop",
      time: minutes ? "About 25 minutes" : "About 30 minutes",
      framing: [],
      blocks: [
        {
          id: "src-d1",
          type: "source",
          kind: "read",
          lead: "",
          title: "A made-up first piece",
          url: "https://example.com/first",
          by: "Ada Example",
          date: "2025",
          time: minutes ? "About 20 minutes" : "20 minutes",
          compute: "",
          note: [],
          ...(minutes ? { minutes: 20 } : {}),
        },
        { id: "rs-d1", type: "reflection", prompts: [{ id: "rp-d1", text: "What stayed with you?" }], ...(minutes ? { minutes: 5 } : {}) },
      ],
    },
    {
      id: "pt-d2",
      type: "part",
      title: "Write it down",
      time: "",
      framing: [],
      blocks: [
        {
          id: "wa-d1",
          type: "writtenAnswer",
          prompt: [p(run("What would change your mind?"))],
          boxes: [],
          guidance: [],
          words: { min: 100, max: 200 },
          due: due ?? "dayBefore",
        },
      ],
      ...(due ? { due } : {}),
    },
    {
      id: "pt-d3",
      type: "part",
      title: "Get ready for the session",
      time: "",
      framing: [],
      blocks: [
        {
          id: "is-d1",
          type: "inTheSession",
          body: [p(run("You will try the made-up tool together."))],
          beforeYouCome: [p(run("Before you come (about 5 minutes). Read the one-page brief."))],
        },
        {
          id: "gf-d1",
          type: "goFurther",
          heading: "Go further (optional)",
          intro: [p(run("Only if you want more."))],
          items: [{ kind: "read", lead: "", title: "A made-up long read", url: "https://example.org/long", by: "Example Press", date: "", time: "", compute: "", why: [run("The whole story.")] }],
        },
        {
          id: "src-d2",
          type: "source",
          kind: "read",
          lead: "",
          title: "A made-up second piece",
          url: "https://example.org/second",
          by: "",
          date: "",
          time: "",
          compute: "",
          note: [],
        },
      ],
    },
  ];
}

function seedWeek(options = {}) {
  world.db.seed(W4, {
    weekNumber: 4,
    title: "Week 4 in sections",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: true,
    blocks: sectionedWeek(options),
  });
}

/** Chloe has sent the written answer. */
function seedSent() {
  world.db.seed(`courseExerciseResponses/${RUN.agi}__chloe__w04__wa-d1`, {
    runId: RUN.agi,
    uid: "chloe",
    weekId: "w04",
    weekNumber: 4,
    exerciseId: "wa-d1",
    responseType: "text",
    text: "A made-up answer of a few words.",
    words: 7,
    firstWrittenAt: T_SENT,
    updatedAt: T_SENT,
    firstSentAt: T_SENT,
    submittedAt: T_SENT,
    reviewStatus: "pending",
  });
}

const stored = () => normalizeCourseWeek("w04", world.db.read(W4)).blocks;
const find = (blocks, id) => blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]).find((block) => block.id === id);

/** The week copied out as `who`, with Part 2's heading given a Due line (or the one it has changed). */
async function markdownWithDue(who, words) {
  const copied = await call(who, R.paste.GET, AT, { course: true });
  assert.equal(copied.status, 200, JSON.stringify(copied.body));
  const withoutDue = copied.body.markdown.replace(/\n\n\*\*Due:\*\* [^\n]*/, "");
  return withoutDue.replace(/(### Part 2: Write it down \{#pt-d2\})/, `$1\n\n**Due:** ${words}`);
}

const save = (who, markdown) => call(who, R.paste.PUT, AT, { course: true, body: { markdown } });

/** One block changed in place as `who`, from its fingerprint as stored. */
function change(who, blockId, type, fields) {
  const located = locateBlock(stored(), blockId);
  return call(who, R.block.PATCH, { ...AT, blockId }, {
    course: true,
    body: { base: blockFingerprint(located.block), fields, ...(type === "source" ? { reading: "same" } : {}) },
  });
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset();
  seedWeek();
});

// ---------------------------------------------------------------------------
// 1. The paste
// ---------------------------------------------------------------------------

describe("1. a section's Due through the paste", () => {
  for (const who of ["claudia", "zach"]) {
    test(`before anybody sent the answer, ${who === "zach" ? "an admin" : "the programme's lead"} sets it, and the answer takes it`, async () => {
      const saved = await save(who, await markdownWithDue(who, "at the session"));
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.equal(find(stored(), "pt-d2").due, "atSession");
      assert.equal(find(stored(), "wa-d1").due, "atSession");
      // And changes it again, still before anybody sent.
      const again = await save(who, await markdownWithDue(who, "before the session"));
      assert.equal(again.status, 200, JSON.stringify(again.body));
      assert.equal(find(stored(), "wa-d1").due, "before");
    });

    test(`after somebody sent the answer, ${who === "zach" ? "an admin" : "the programme's lead"} is refused a Due that changes its rule, and nothing is written`, async () => {
      seedSent();
      const before = JSON.stringify(world.db.read(W4));
      const refused = await save(who, await markdownWithDue(who, "at the session"));
      assert.equal(refused.status, 409);
      assert.equal(refused.body.error, EDIT_REFUSAL.dueAfterSent(1));
      assert.equal(JSON.stringify(world.db.read(W4)), before);
      // A Due that keeps the rule it was sent against is no change to it, and saves.
      const kept = await save(who, await markdownWithDue(who, "by the end of the day before the session"));
      assert.equal(kept.status, 200, JSON.stringify(kept.body));
      assert.equal(find(stored(), "pt-d2").due, "dayBefore");
      // And once it is there, changing it is refused in turn.
      const changed = await save(who, await markdownWithDue(who, "before the session"));
      assert.equal(changed.status, 409);
      assert.equal(changed.body.error, EDIT_REFUSAL.dueAfterSent(1));
      assert.equal(find(stored(), "wa-d1").due, "dayBefore");
    });
  }

  test("a week stored before a Due existed, copied and saved back as it is, is saved unchanged", async () => {
    seedSent();
    const before = stored();
    const copied = await call("claudia", R.paste.GET, AT, { course: true });
    assert.doesNotMatch(copied.body.markdown, /\*\*Due:\*\*/);
    const saved = await save("claudia", copied.body.markdown);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(stored(), before);
  });
});

// ---------------------------------------------------------------------------
// 2. The in-place edit
// ---------------------------------------------------------------------------

describe("2. the in-place edit", () => {
  for (const who of ["claudia", "zach"]) {
    test(`an answer's due where its section sets it is refused, for ${who === "zach" ? "an admin" : "the programme's lead"}; its words still change`, async () => {
      seedWeek({ due: "atSession" });
      const refused = await change(who, "wa-d1", "writtenAnswer", { due: "before" });
      assert.equal(refused.status, 400);
      assert.equal(refused.body.error, EDIT_REFUSAL.dueOnSection);
      assert.equal(find(stored(), "wa-d1").due, "atSession");
      const words = await change(who, "wa-d1", "writtenAnswer", { question: "What would you change?" });
      assert.equal(words.status, 200, JSON.stringify(words.body));
      assert.equal(find(stored(), "wa-d1").due, "atSession");
    });
  }

  test("an answer's own due, in a section with none, changed after a send: refused as it always was", async () => {
    seedSent();
    const refused = await change("claudia", "wa-d1", "writtenAnswer", { due: "before" });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error, EDIT_REFUSAL.dueAfterSent(1));
  });

  test("a source's time changed in a section whose every block carries minutes writes the section's time again", async () => {
    seedWeek({ minutes: true });
    const saved = await change("zach", "src-d1", "source", { time: "About 30 minutes" });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(find(stored(), "src-d1").minutes, 30);
    assert.equal(find(stored(), "pt-d1").time, "About 35 minutes");
  });
});

// ---------------------------------------------------------------------------
// 3. In the session and Go further inside a section, on the member's page
// ---------------------------------------------------------------------------

/** Each phrase appears, and in this order. */
function inOrder(text, phrases) {
  let from = 0;
  for (const phrase of phrases) {
    const at = text.indexOf(phrase, from);
    assert.ok(at >= 0, `missing, or out of order: "${phrase}"`);
    from = at + phrase.length;
  }
}

describe("3. In the session and Go further drawn inside their section", () => {
  for (const [who, what] of [
    ["chloe", "somebody taking part"],
    ["rahul", "the group's facilitator"],
    ["sofia", "a facilitator of two groups"],
    ["zach", "an admin"],
  ]) {
    test(`for ${what}: inside section 3, as at the top of a week, and counted by nothing`, async () => {
      const { text, html } = await w.weekPage(who, 4);
      assert.ok(html.length > 0, `${who} reaches the page`);
      inOrder(text, [
        "Get ready for the session",
        "In the session",
        "You will try the made-up tool together.",
        "Before you come (about 5 minutes). Read the one-page brief.",
        "Go further (optional)",
        "Only if you want more.",
        "A made-up long read",
        "A made-up second piece",
      ]);
      // Neither is a row of This week: the week has three sections, each counted by what it asks.
      if (who === "chloe") assert.ok(text.includes("0 of 3 sections done"), text.slice(0, 600));
    });
  }
});
