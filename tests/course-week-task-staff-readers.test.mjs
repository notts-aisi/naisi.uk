/**
 * The staff pages that read people's work leave a task's link and short
 * answer, and a link box's link, OUT: nothing of what a person hands in
 * reaches an admin, the programme's lead or a facilitator through them,
 * until a reading page adds it on purpose. Their counts DO include the two
 * kinds, by the one meaning of done.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Real: the group's page with This week's work, the reading view from the
 * group's side and the programme's, the person's page from both sides, the
 * Coursework tab, one question across the group and the lead's view of a
 * group's week, each drawn as its server page hands it to the browser, as
 * Zach (an admin), Claudia (the lead), Rahul and Sofia (Group B's
 * facilitators). Faked: see `tests/lib/facilitatorWeekWorld.mjs`.
 *
 * Week 3 is week 1's shape with a fourth section made up here: a task closed
 * by a link and a short answer, and a link box. Chloe finished the task and
 * left a link in the box; Rahul (who facilitates Group B and holds a place
 * in it) did the same. Every word and every address is made up.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { AGI, B, NOW, ROUND, RUN, SAID, facilitatorWeekSeed, makeFacilitatorWeekWorld } from "./lib/facilitatorWeekWorld.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeFacilitatorWeekWorld("__weekTaskStaffReaders");
const GROUP = join("app", "(app)", "learn", "[runId]", "group", "[groupId]");
const PROGRAMME = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const pages = {
  groupReading: (await w.loadTs(join(GROUP, "coursework", "[uid]", "page.tsx"))).default,
  programmeReading: (await w.loadTs(join(PROGRAMME, "coursework", "[uid]", "page.tsx"))).default,
  groupPerson: (await w.loadTs(join(GROUP, "people", "[uid]", "page.tsx"))).default,
  programmePerson: (await w.loadTs(join(PROGRAMME, "people", "[uid]", "page.tsx"))).default,
  courseworkTab: (await w.loadTs(join(PROGRAMME, "(tabs)", "coursework", "page.tsx"))).default,
};

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });

/** What each person handed in: words and addresses no page may show anybody but them. */
const HANDED = {
  chloe: { link: "https://docs.google.com/document/d/chloe-made-up/edit", answer: "Chloe named it the harbour lamp pattern.", box: "https://example.org/chloe-story" },
  rahul: { link: "https://docs.google.com/document/d/rahul-made-up/edit", answer: "Rahul named it the fog bell pattern.", box: "https://example.org/rahul-story" },
};

function weekThree() {
  return {
    weekNumber: 3,
    title: "The lamp makers",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: true,
    blocks: [
      ...weekOneBlocks("k3"),
      {
        id: "k3-p4",
        type: "part",
        title: "Try the lamp tool",
        time: "",
        framing: [],
        blocks: [
          {
            id: "k3-tk",
            type: "task",
            title: "Name a pattern",
            what: [p(run("Pick one pattern and name it."))],
            closes: "link-and-answer",
            linkLabel: "Link to your notes",
            question: "What did you name it?",
            answerWords: 80,
            driveOnly: true,
            minutes: 20,
          },
          { id: "k3-lb", type: "linkBox", label: "A story where a lamp failed", hint: "", driveOnly: false, minutes: 5 },
        ],
      },
    ],
  };
}

const row = (uid, id, kind, more) => ({ runId: RUN.agi, uid, weekId: "w03", weekNumber: 3, exerciseId: id, kind, submittedAt: null, reviewStatus: "unreviewed", updatedAt: NOW, firstWrittenAt: NOW, ...more });

function seed() {
  const out = facilitatorWeekSeed({ [`courseRuns/${RUN.agi}/weeks/w03`]: weekThree() });
  for (const [uid, handed] of Object.entries(HANDED)) {
    out[`courseExerciseResponses/${RUN.agi}__${uid}__w03__k3-tk`] = row(uid, "k3-tk", "task", { responseType: "link", linkUrl: handed.link, text: handed.answer, firstSentAt: NOW, sentAt: NOW });
    out[`courseExerciseResponses/${RUN.agi}__${uid}__w03__k3-lb`] = row(uid, "k3-lb", "linkBox", { responseType: "link", linkUrl: handed.box });
  }
  return out;
}

beforeEach(() => w.reset(seed()));

/** Everything a drawn server page sends: its HTML, and every prop its elements hand the browser. */
function sent(drawn) {
  const seen = new WeakSet();
  const props = JSON.stringify(drawn.element, (key, value) => {
    if (key === "_owner" || key === "_store") return undefined;
    if (typeof value === "function") return undefined;
    if (value && typeof value === "object") {
      if (seen.has(value)) return undefined;
      seen.add(value);
    }
    return value;
  });
  return `${drawn.html}\n${props ?? ""}`;
}

/** Nothing anybody handed in is in what the page sends. */
function holdsNothingHandedIn(drawn, where) {
  const out = sent(drawn);
  for (const [uid, handed] of Object.entries(HANDED)) {
    for (const [what, value] of Object.entries(handed)) {
      assert.ok(!out.includes(value), `${where} sends ${uid}'s ${what}`);
    }
  }
}

describe("staff readers send nothing of a task's or a link box's contents", () => {
  for (const who of ["zach", "claudia", "rahul", "sofia"]) {
    test(`${who}: the reading view, from the group's side and the programme's, sends neither link nor answer`, async () => {
      // The page is drawn, and what it sends carries what a person wrote that it does read: the check sees the words.
      const drawn = await w.draw(pages.groupReading, who, { runId: RUN.agi, groupId: B, uid: "chloe" }, { week: "3" });
      assert.equal(drawn.to, null, `${who} is sent away from Chloe's week`);
      assert.ok(sent(drawn).includes(SAID.chloe["k3-rp1"]), `${who}'s reading view does not carry Chloe's reflection, so the check sees nothing`);
      for (const uid of ["chloe", "rahul"]) {
        const group = await w.draw(pages.groupReading, who, { runId: RUN.agi, groupId: B, uid }, { week: "3" });
        holdsNothingHandedIn(group, `${who} reading ${uid} (group)`);
        if (who === "zach" || who === "claudia") {
          const programme = await w.draw(pages.programmeReading, who, { roundId: ROUND, programmeId: AGI, uid }, { week: "3" });
          holdsNothingHandedIn(programme, `${who} reading ${uid} (programme)`);
        }
      }
    });

    test(`${who}: the group's page, one question across it and the person's page send none of it`, async () => {
      const groupPage = await w.groupPage(who);
      assert.equal(groupPage.to, null, `${who} is sent away from the group's page`);
      holdsNothingHandedIn(groupPage, `${who}'s group page`);
      holdsNothingHandedIn(await w.groupQuestionPage(who, { week: 3 }), `${who}'s question page`);
      holdsNothingHandedIn(await w.draw(pages.groupPerson, who, { runId: RUN.agi, groupId: B, uid: "chloe" }), `${who}'s person page (group)`);
      if (who === "zach" || who === "claudia") {
        holdsNothingHandedIn(await w.leadWeekPage(who), `${who}'s lead week page`);
        holdsNothingHandedIn(await w.draw(pages.programmePerson, who, { roundId: ROUND, programmeId: AGI, uid: "chloe" }), `${who}'s person page (programme)`);
        holdsNothingHandedIn(await w.draw(pages.courseworkTab, who, { roundId: ROUND, programmeId: AGI }), `${who}'s Coursework tab`);
      }
    });
  }
});

describe("the staff counts include the two kinds, by the one meaning of done", () => {
  test("a group's week counts each person's tasks and links, never what they hold", async () => {
    const readers = await w.loadTs(join("lib", "courses", "weekWork", "readers.ts"));
    const facts = await readers.loadPeopleWeekFacts(w.world.db, { runId: RUN.agi, weekNumber: 3, blocks: weekThree().blocks, uids: ["chloe", "farah", "rahul"] });
    assert.equal(facts.get("chloe").state.isHandedIn("k3-tk"), true);
    assert.equal(facts.get("chloe").state.isHandedIn("k3-lb"), true);
    assert.equal(facts.get("farah").state.isHandedIn("k3-tk"), false);
    // Half done: a task typed in and not finished is not handed in.
    w.world.db.poke(`courseExerciseResponses/${RUN.agi}__rahul__w03__k3-tk`, { firstSentAt: null, sentAt: null });
    const again = await readers.loadPeopleWeekFacts(w.world.db, { runId: RUN.agi, weekNumber: 3, blocks: weekThree().blocks, uids: ["rahul"] });
    assert.equal(again.get("rahul").state.isHandedIn("k3-tk"), false);
    assert.equal(again.get("rahul").state.isHandedIn("k3-lb"), true);
    assert.equal(again.get("rahul").touched, true);
    // The group's pieces of the week: "Tasks and links", a count and never a word.
    const model = await w.loadTs(join("lib", "courses", "groupWeekWork", "model.ts"));
    const words = await w.loadTs(join("lib", "courses", "groupWeekWork", "words.ts"));
    const thisWeekRows = await w.loadTs(join("lib", "courses", "weekBlocks", "thisWeekRows.ts"));
    const weekWork = await w.loadTs(join("lib", "courses", "weekWork", "model.ts"));
    const blocks = weekThree().blocks;
    const tasks = thisWeekRows.weekTaskNeeds(blocks);
    const pieces = model.weekPiecesOf(blocks, tasks, weekWork.weekWritingNeeds(blocks));
    const handIns = pieces.find((piece) => piece.key === "handIns");
    assert.deepEqual(handIns?.ids, ["k3-tk", "k3-lb"]);
    assert.equal(words.pieceLabel("handIns"), "Tasks and links");
    const due = { at: null, by: "no-group" };
    const chloe = model.pieceStateOf(handIns, { ...facts.get("chloe"), savedAt: () => null }, due);
    const rahul = model.pieceStateOf(handIns, { ...again.get("rahul"), savedAt: () => null }, due);
    const farah = model.pieceStateOf(handIns, { ...facts.get("farah"), savedAt: () => null }, due);
    assert.deepEqual([words.pieceCellWords(chloe), words.pieceCellWords(rahul), words.pieceCellWords(farah)], ["2 of 2", "1 of 2", "0 of 2"]);
  });
});
