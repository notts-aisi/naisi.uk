/**
 * READING BY QUESTION ON AN INTAKE: the page of one question, on a run an
 * intake of a per-course term names, draws one question of a week with
 * everybody's answer to it in a column, read and rated (or marked read) where
 * it is read. A course of a combined form keeps its own page.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/facilitatorWeekWorld.mjs` (AGI Strategy's run in
 * its third week, the clock on Tue 17 Nov 2026 at noon: Group B meets
 * tonight; Rahul and Sofia facilitate it, Rahul holding a place in it too;
 * Chloe, Farah and Kofi are in it; Tom facilitates Group C; Claudia leads;
 * Tess leads another programme; the world has its admin), with the run named by an
 * intake of a per-course term that Claudia leads and no combined form. Week 3
 * gains a written answer, a task and a link box. Every word is made up.
 *
 * Held:
 *
 *  1. WHO READS THE COLUMN: the group's two facilitators read Chloe's card
 *     (never Rahul's own, never Tom's, never Kofi, asked to accept their
 *     group and not yet), with no rating; the lead and an admin read every
 *     card with the rating; a member, the person whose work it is, a
 *     facilitator of another group and the lead of another course are sent
 *     away. A written answer never sent before the session has no card.
 *  2. WHAT EACH READER IS HANDED: every card's keys are `CARD_FIELDS`'
 *     reader's list, both ways (red case).
 *  3. THE WEEK'S QUESTIONS: the written answer first, then the task, the
 *     link box and the reflections, each with "{r} of {m} read".
 *  4. THE PRESSES, each an input of the one Save and next, through the
 *     routes the page presses: a number saves the rating with its note kept
 *     and marks the answer read; Undo takes the mark off and leaves the
 *     rating; Mark as read and a point-out; a piece with no time on record is
 *     marked; the keys move and send nothing.
 *  5. A combined form's run draws the page of one question as before.
 *  6. Typed addresses: a link handed in is drawn only as an https address
 *     built where it is drawn.
 *  7. Another question opens its column afresh: the router keeps a page's
 *     parts when only the query changes, so the column is keyed by the week
 *     and the question, held by its key and by drawing the frame by hand with
 *     the question changed under it.
 *  8. Undo gives back what was there: offered only for a press that made the
 *     mark, so no press takes away a mark somebody else made; after it the
 *     card says what the server answered and the page is drawn afresh, so it
 *     is drawn as a fresh load draws it though the column was drawn again
 *     between the press and the Undo (held by drawing it again under the
 *     mounted column), and the rating stays.
 *  9. Every lead who stands: with a co-lead who stands and one whose standing
 *     has ended, the co-lead reads and rates as the lead does, the lines
 *     that say who reads name every lead who stands, and the one whose
 *     standing ended is sent away, refused a rating and named nowhere.
 * 10. The keys follow the person: the outlined card is held by the person,
 *     so after the column is drawn again the number keys rate the same
 *     person's card wherever it now stands, and nobody's once it has left
 *     the column (held by pressing the keys on the mounted column).
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGI, B, NOW, ROUND, RUN, facilitatorWeekSeed, makeFacilitatorWeekWorld } from "./lib/facilitatorWeekWorld.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { account, enrolment } from "./lib/hubAttendanceWorld.mjs";
import { COURSE, INTAKE, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const w = await makeFacilitatorWeekWorld("__byQuestionSuite");
const load = await w.loadTs(join("lib", "courses", "coursework", "byQuestionLoad.ts"));
const words = await w.loadTs(join("lib", "courses", "coursework", "byQuestionWords.ts"));
const presses = await w.loadTs(join("features", "courses", "coursework", "byQuestion", "presses.ts"));
const pieceWords = await w.loadTs(join("lib", "courses", "coursework", "pieceStateWords.ts"));
const { saveAndNext } = await w.loadTs(join("features", "courses", "coursework", "saveAndNext.ts"));
const { default: ByQuestionColumn } = await w.loadTs(join("features", "courses", "coursework", "byQuestion", "ByQuestionColumn.tsx"));
const R = {
  read: await w.courseRoute("runs", "[runId]", "work-read"),
  ratings: await w.courseRoute("runs", "[runId]", "work-ratings"),
};

const run = (text) => ({ text });
const p = (...runs) => ({ type: "p", runs });

/** Week 3: week 1's shape, then a written answer, a task and a link box in a fourth part. */
function weekThree() {
  return {
    weekNumber: 3,
    title: "The tide tables",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: true,
    ready: true,
    blocks: [
      ...weekOneBlocks("k3"),
      {
        id: "k3-p4",
        type: "part",
        title: "Your tide table",
        time: "About 20 minutes",
        framing: [],
        blocks: [
          { id: "k3-wa", type: "writtenAnswer", prompt: [p(run("Which harbour would you chart first, and why?"))], boxes: [], guidance: [], words: { min: 1, max: 180 }, due: "dayBefore" },
          { id: "k3-tk", type: "task", title: "Find a tide gauge", what: [p(run("Find an old tide gauge reading and keep a link to it."))], closes: "link", linkLabel: "Link to it", question: "", answerWords: null, driveOnly: false, minutes: null },
          { id: "k3-lb", type: "linkBox", label: "Your chart", hint: "", driveOnly: false, minutes: null },
        ],
      },
    ],
  };
}

const SENT = new Date("2026-11-16T09:00:00Z");
const rowPath = (uid, id) => `courseExerciseResponses/${RUN.agi}__${uid}__w03__${id}`;
const recordPath = (uid) => `courseWeekWork/${RUN.agi}__${uid}__w03`;

/** Each person's written answer, sent unless said: every sentence made up for this suite. */
const ANSWERS = {
  chloe: "The western harbour, since the sandbar moves there every spring.",
  rahul: "The northern harbour, where the ferry runs aground.",
  kofi: "The fishing harbour, because the boats leave before dawn.",
  tom: "The river mouth, where two tides meet.",
};
const DRAFT = "A draft about the eastern harbour, never sent.";

function answer(uid, text, { sent = SENT, saved = SENT } = {}) {
  return {
    runId: RUN.agi,
    uid,
    weekId: "w03",
    weekNumber: 3,
    exerciseId: "k3-wa",
    responseType: "text",
    text,
    words: text.split(/\s+/).length,
    ...(sent ? { submittedAt: sent, firstSentAt: sent, sentAt: sent } : {}),
    updatedAt: saved,
    reviewStatus: "unreviewed",
  };
}

const base = (uid, id, kind, over) => ({ runId: RUN.agi, uid, weekId: "w03", weekNumber: 3, exerciseId: id, kind, submittedAt: null, reviewStatus: "unreviewed", updatedAt: SENT, ...over });

function combinedSeed() {
  const over = {
    [`courseRuns/${RUN.agi}/weeks/w03`]: weekThree(),
    [rowPath("farah", "k3-wa")]: answer("farah", DRAFT, { sent: null, saved: new Date("2026-11-16T20:00:00Z") }),
    [rowPath("chloe", "k3-tk")]: base("chloe", "k3-tk", "task", { responseType: "link", linkUrl: "https://example.com/gauge", text: "", firstSentAt: SENT, sentAt: SENT }),
    [rowPath("chloe", "k3-lb")]: base("chloe", "k3-lb", "linkBox", { responseType: "link", linkUrl: "https://example.com/chart?tide=high" }),
    // Kofi was asked to accept their group and has not yet: named to the lead and admins alone.
    [`courseEnrolments/${RUN.agi}__kofi`]: enrolment("kofi", B, { groupReplyBy: "2026-11-20" }),
    // Tom facilitates Group C, and holds a place in Group B.
    [`courseEnrolments/${RUN.agi}__tom`]: enrolment("tom", B),
  };
  for (const [uid, text] of Object.entries(ANSWERS)) over[rowPath(uid, "k3-wa")] = answer(uid, text);
  return facilitatorWeekSeed(over);
}

/** The same world, the run named by an intake Claudia leads, and by no combined form. */
function intakeSeed() {
  const seed = combinedSeed();
  seed[`admissionRounds/${ROUND}`] = structuredClone(seed[`admissionRounds/${ROUND}`]);
  seed[`admissionRounds/${ROUND}`].programmes[AGI].runId = "";
  seed[`admissionRounds/${TERM}`] = termDoc({
    programmeIds: [INTAKE],
    programmes: { [INTAKE]: intakeEntry({ leadUid: "claudia", reviewerUids: [], runId: RUN.agi, courseId: COURSE.agi }) },
  });
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(intakeSeed());
});

/** Every element below `element` whose component is called `name`, by its props, through server components. */
function findProps(element, name, out = []) {
  if (!element || typeof element !== "object") return out;
  if (Array.isArray(element)) {
    for (const child of element) findProps(child, name, out);
    return out;
  }
  if (typeof element.type === "function" && element.type.name === name) out.push(element.props);
  if (typeof element.type === "function") {
    try {
      return findProps(element.type(element.props), name, out);
    } catch {
      // A component that needs a hook runs only in a browser: its children are walked as they are.
    }
  }
  const children = element.props?.children;
  if (children !== undefined) findProps(children, name, out);
  return out;
}

const groupPage = (who, query = { week: "3", question: "k3-wa" }) => w.draw(w.pages.groupQuestion, who, { runId: RUN.agi, groupId: B }, query);
const leadPage = (who, query = { week: "3", question: "k3-wa" }) => w.draw(w.pages.leadQuestion, who, { roundId: TERM, programmeId: INTAKE }, query);
/** The view a drawn page handed the column's frame, or null. */
const viewOf = (drawn) => (drawn.element ? (findProps(drawn.element, "ByQuestionView")[0]?.view ?? null) : null);
const everyone = [...new Set(load.CARD_FIELDS.everyone)].sort();
const rater = [...everyone, ...load.CARD_FIELDS.rater].sort();

// ---------------------------------------------------------------------------
// 1. Who reads the column
// ---------------------------------------------------------------------------

describe("1. who reads the column", () => {
  test("each of the group's two facilitators reads Chloe's card alone, with Mark as read and no rating", async () => {
    for (const who of ["sofia", "rahul"]) {
      const drawn = await groupPage(who);
      const view = viewOf(drawn);
      assert.ok(view, `${who}: no column`);
      assert.deepEqual(view.cards.map((card) => card.uid), ["chloe"], who);
      assert.equal(view.rates, false, who);
      assert.equal(view.rater, false, who);
      assert.ok(view.cards.every((card) => !("rating" in card)), `${who}: handed a rating`);
      assert.ok(drawn.text.includes(words.MARK_AS_READ), `${who}: no Mark as read`);
      assert.ok(!drawn.text.includes(words.PRESS_A_NUMBER_LINE), `${who}: the line about numbers`);
      assert.ok(!drawn.text.includes(words.RATING_FOR_THE_ANSWER), `${who}: a rating scale`);
      for (const uid of ["rahul", "tom", "kofi"]) assert.ok(!drawn.text.includes(ANSWERS[uid]), `${who} reads ${uid}'s answer`);
      assert.equal(drawn.wrote, false, `${who}: drawing wrote something`);
    }
  });

  test("the course's lead and an admin read every card, each handed the rating; numbers instead of Mark as read", async () => {
    for (const [who, draw] of [
      ["claudia", leadPage],
      ["zach", leadPage],
      ["zach", groupPage],
    ]) {
      const drawn = await draw(who);
      const view = viewOf(drawn);
      assert.ok(view, `${who}: no column`);
      assert.deepEqual(view.cards.map((card) => card.uid).sort(), ["chloe", "kofi", "rahul", "tom"], who);
      assert.equal(view.rates, true, who);
      for (const card of view.cards) assert.deepEqual(card.rating, { itemId: "k3-wa", value: null, comment: "", earlier: null }, `${who}: ${card.uid}`);
      assert.ok(drawn.text.includes(words.PRESS_A_NUMBER_LINE), who);
      assert.ok(drawn.html.includes(words.RATING_FOR_THE_ANSWER), who);
      assert.equal(drawn.wrote, false, `${who}: drawing wrote something`);
    }
  });

  test("a member, the person whose work it is, a facilitator of another group and the lead of another course are sent away", async () => {
    for (const who of ["chloe", "farah", "amara", "tom"]) {
      const drawn = await groupPage(who);
      assert.notEqual(drawn.to, null, `${who} was drawn the group's column`);
      assert.equal(viewOf(drawn), null, who);
    }
    for (const who of ["tess", "lloyd", "chloe"]) {
      const drawn = await leadPage(who);
      assert.equal(viewOf(drawn), null, `${who} was drawn the course's column`);
      for (const text of Object.values(ANSWERS)) assert.ok(!drawn.html.includes(text), `${who} was shown an answer`);
    }
  });

  test("a written answer never sent before the session has no card and no words", async () => {
    for (const [who, draw] of [
      ["sofia", groupPage],
      ["claudia", leadPage],
    ]) {
      const drawn = await draw(who, { week: "3", question: "k3-wa", show: "everybody" });
      const view = viewOf(drawn);
      assert.ok(!view.cards.some((card) => card.uid === "farah"), who);
      assert.ok(!drawn.html.includes(DRAFT), `${who} was shown the draft`);
    }
  });

  test("the column opens on To read; a person with nothing to read is not drawn there, and Everybody keeps them", async () => {
    w.world.db.seed(recordPath("chloe"), { runId: RUN.agi, uid: "chloe", weekId: "w03", weekNumber: 3, teamRead: { "k3-wa": { at: NOW, byUid: "zach", version: SENT } } });
    const view = viewOf(await leadPage("claudia"));
    assert.equal(view.show, "to-read");
    const chloe = view.cards.find((card) => card.uid === "chloe");
    assert.equal(chloe.state, "read");
    assert.deepEqual(chloe.shows, ["everybody"]);
    assert.equal(view.shows.find((each) => each.show === "to-read").count, 3);
    assert.equal(view.shows.find((each) => each.show === "everybody").count, 4);
    // To read comes first in the column's order, the read after.
    assert.equal(view.cards.at(-1).uid, "chloe");
  });

  test("To read is in the one order both reading views take: whoever has waited longest on this question first, then by name", async () => {
    const earlier = new Date("2026-11-15T09:00:00Z");
    w.world.db.seed(rowPath("tom", "k3-wa"), answer("tom", ANSWERS.tom, { sent: earlier, saved: earlier }));
    const view = viewOf(await leadPage("claudia"));
    assert.deepEqual(view.cards.map((card) => card.uid), ["tom", "chloe", "kofi", "rahul"]);
    const source = readFileSync(join(SRC, "lib", "courses", "coursework", "byQuestionLoad.ts"), "utf8");
    assert.match(source, /import \{ toReadOrder \} from "\.\/grid";/);
    assert.equal((source.match(/\.sort\(/g) ?? []).length, 0, "the loader sorts by a rule of its own");
  });
});

// ---------------------------------------------------------------------------
// 2. What each reader is handed
// ---------------------------------------------------------------------------

/** Whether a reader's cards hold exactly their fields: the problems, if any. */
function fieldProblems(cards, expected) {
  return cards.flatMap((card) => {
    const keys = Object.keys(card).sort();
    return JSON.stringify(keys) === JSON.stringify(expected) ? [] : [`${card.uid}: ${keys.join(",")}`];
  });
}

describe("2. what each reader is handed", () => {
  test("every card holds exactly its reader's fields, both ways", async () => {
    for (const [who, draw, expected] of [
      ["sofia", groupPage, everyone],
      ["rahul", groupPage, everyone],
      ["claudia", leadPage, rater],
      ["zach", groupPage, rater],
    ]) {
      for (const question of ["k3-wa", "k3-tk", "k3-rp1"]) {
        const view = viewOf(await draw(who, { week: "3", question, show: "everybody" }));
        assert.ok(view.cards.length > 0, `${who} ${question}: no cards`);
        // The rating is the written answer's: a task or a reflection hands nobody one.
        const fields = question === "k3-wa" ? expected : everyone;
        assert.deepEqual(fieldProblems(view.cards, fields), [], `${who} ${question}`);
      }
    }
  });

  test("red: a facilitator's card handed a rating, or missing a field, is caught", () => {
    const card = Object.fromEntries(everyone.map((key) => [key, null]));
    assert.deepEqual(fieldProblems([{ ...card, uid: "x" }], everyone), []);
    assert.equal(fieldProblems([{ ...card, uid: "x", rating: { value: 7 } }], everyone).length, 1);
    const { feedback: _gone, ...short } = card;
    assert.equal(fieldProblems([{ ...short, uid: "x" }], everyone).length, 1);
  });
});

// ---------------------------------------------------------------------------
// 3. The week's questions
// ---------------------------------------------------------------------------

describe("3. the week's questions", () => {
  test("the written answer first, then the task, the link box and the reflections, each with how many are read", async () => {
    const view = viewOf(await leadPage("claudia"));
    assert.deepEqual(
      view.pieces.slice(0, 5).map((piece) => [piece.kind, piece.label]),
      [
        ["answer", "Written answer"],
        ["task", "Task"],
        ["linkBox", "Link box"],
        ["reflection", "Reflection 1"],
        ["reflection", "Reflection 2"],
      ],
    );
    assert.equal(view.pieces[0].count, "0 of 4 read");
    assert.equal(view.pieces[1].count, "0 of 1 read");
    assert.equal(view.piece.head, "Written answer · 1 to 180 words");
    assert.equal(view.piece.text, "Which harbour would you chart first, and why?");
    assert.ok(view.pieces.every((piece) => piece.href.startsWith(`/admin/admissions/forms/${TERM}/programmes/${INTAKE}/question?`)));
  });

  test("a task's link and a link box's are drawn as addresses built where they are drawn", async () => {
    for (const question of ["k3-tk", "k3-lb"]) {
      const drawn = await groupPage("sofia", { week: "3", question, show: "everybody" });
      const [card] = viewOf(drawn).cards;
      assert.equal(card.uid, "chloe");
      assert.ok(card.link?.startsWith("https://example.com/"), question);
      assert.match(drawn.html, /href="https:\/\/example\.com\/(gauge|chart\?tide=high)"/, question);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The presses
// ---------------------------------------------------------------------------

/** The column's requests, answered by the routes in this process as `who`. */
const sendAs = (who) => async (url, init) => {
  const handler = url.endsWith("/work-ratings") ? R.ratings[init.method] : url.endsWith("/work-read") ? R.read.POST : null;
  assert.ok(handler, `an unexpected request: ${init.method} ${url}`);
  const res = await w.call(who, handler, { runId: RUN.agi }, { body: JSON.parse(init.body), course: true });
  return { ok: res.status >= 200 && res.status < 300, json: async () => res.body };
};

/**
 * The frame and the column drawn by hand (`tests/lib/handRenderer.mjs`: state
 * kept by place and key, as React keeps it), every stylesheet, Next's link and
 * navigation, the progress bar and the dialog stood in, so a press is made by
 * the column's own handlers and answered by the routes in this process.
 */
const HAND = "__byQuestionHand";
const SHEETS = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) SHEETS.add(specifier);
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["server-only", "export {};"],
    // A refresh is counted, so a test can see the page asked to be drawn afresh, and hand it the loader's view itself.
    ["next/navigation", "export function useRouter() { return { push() {}, prefetch() {}, refresh() { globalThis.__byQuestionRefreshes = (globalThis.__byQuestionRefreshes ?? 0) + 1; } }; }"],
    ["next/link", "export default function Link(p) { return p.children ?? null; }"],
    ["@/components/ui/ProgressBar", "export default function ProgressBar() { return null; }"],
    ["@/components/ui/Modal", "export default function Modal() { return null; }"],
    ...[...SHEETS].map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
  ]),
});
const { default: HandView } = await hand.loadTs(join("features", "courses", "coursework", "byQuestion", "ByQuestionView.tsx"));
const { default: HandColumn } = await hand.loadTs(join("features", "courses", "coursework", "byQuestion", "ByQuestionColumn.tsx"));

/** A page in a test: whatever it is handed, in state, so a test can change it under what is drawn. */
function holder(draw) {
  const live = { first: null, set: null };
  function Holder() {
    const [view, setView] = globalThis[HAND].useState(live.first);
    live.set = setView;
    return draw(view);
  }
  return { live, Holder };
}

/** Every request the column sends, recorded, and answered by the routes in this process as `who`. */
function fetchAs(who) {
  const sent = [];
  const was = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url, method: init.method, body: JSON.parse(init.body) });
    return sendAs(who)(url, init);
  };
  return { sent, restore: () => (globalThis.fetch = was) };
}

/** The document the keys listen on, there only while a test draws. */
function withDocument() {
  const was = Object.getOwnPropertyDescriptor(globalThis, "document");
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  return () => {
    if (was) Object.defineProperty(globalThis, "document", was);
    else delete globalThis.document;
  };
}

/** The drawn card of `uid`, with its words, its status (the chip, or what a press said) and its buttons. */
function cardOf(r, uid) {
  const li = r.elements().find((el) => el.type === "li" && el.props["aria-labelledby"] === `bq-${uid}-name`);
  assert.ok(li, `no card for ${uid}`);
  const inside = [];
  const walk = (nodes) => {
    for (const node of nodes) {
      if (typeof node !== "object" || node === null) continue;
      inside.push(node);
      walk(node.children);
    }
  };
  walk(li.children);
  const textOf = (nodes) => nodes.map((node) => (typeof node === "object" && node !== null ? textOf(node.children) : String(node))).join("");
  const button = (words) => inside.find((el) => el.type === "button" && textOf(el.children) === words) ?? null;
  const status = inside.find((el) => el.props["aria-live"] === "polite");
  return { text: textOf(li.children), status: status ? textOf(status.children) : null, button };
}

describe("4. the presses", () => {
  test("a number saves the rating with its note kept and marks the answer read; Undo takes the mark off and leaves the rating", async () => {
    w.world.db.seed(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`, {
      runId: RUN.agi, uid: "chloe", weekId: "w03", weekNumber: 3, itemId: "k3-wa", rating: 4, comment: "Clear about the sandbar.",
      raterUid: "claudia", raterRole: "lead", programmeLabel: "AGI Strategy", createdAt: SENT, updatedAt: SENT,
    });
    const view = viewOf(await leadPage("claudia"));
    const chloe = view.cards.find((card) => card.uid === "chloe");
    assert.deepEqual(chloe.rating, { itemId: "k3-wa", value: 4, comment: "Clear about the sandbar.", earlier: null });
    const place = { runId: view.runId, weekId: view.weekId, pieceId: view.piece.id };
    const input = presses.numberPress(place, chloe, 8);
    const outcome = await saveAndNext(input, sendAs("claudia"));
    assert.equal(outcome.ok, true, JSON.stringify(outcome));
    assert.notEqual(outcome.saved.rating, null);
    assert.deepEqual(outcome.read, ["k3-wa"]);
    assert.deepEqual(outcome.notSaved, []);
    const rating = w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`);
    assert.equal(rating.rating, 8);
    assert.equal(rating.comment, "Clear about the sandbar.");
    assert.equal(w.world.db.read(recordPath("chloe")).teamRead["k3-wa"].byUid, "claudia");
    const after = viewOf(await leadPage("claudia", { week: "3", question: "k3-wa", show: "everybody" })).cards.find((card) => card.uid === "chloe");
    assert.equal(after.state, "read");
    assert.equal(after.rating.value, 8);

    const undone = await saveAndNext(presses.undoPress(place, chloe), sendAs("claudia"));
    assert.equal(undone.ok, true, JSON.stringify(undone));
    assert.deepEqual(undone.read, []);
    assert.equal(w.world.db.read(recordPath("chloe")).teamRead?.["k3-wa"], undefined, "the mark is still there");
    assert.equal(w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`).rating, 8, "Undo took the rating");
  });

  test("a number on an answer changed since its rating carries no note about the earlier version", async () => {
    // Claudia rated the version Chloe had saved the day before, with a note about it; the answer has changed since.
    w.world.db.seed(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`, {
      runId: RUN.agi, uid: "chloe", weekId: "w03", weekNumber: 3, itemId: "k3-wa", rating: 4, comment: "About the draft before this one.",
      aboutSavedAt: new Date("2026-11-15T09:00:00Z"), raterUid: "claudia", raterRole: "lead", programmeLabel: "AGI Strategy", createdAt: SENT, updatedAt: SENT,
    });
    const view = viewOf(await leadPage("claudia"));
    const chloe = view.cards.find((card) => card.uid === "chloe");
    assert.deepEqual(chloe.rating, { itemId: "k3-wa", value: null, comment: "", earlier: 4 });
    const input = presses.numberPress({ runId: view.runId, weekId: view.weekId, pieceId: view.piece.id }, chloe, 6);
    assert.equal(input.rating.comment, "");
    const outcome = await saveAndNext(input, sendAs("claudia"));
    assert.equal(outcome.ok, true, JSON.stringify(outcome));
    const stored = w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`);
    assert.equal(stored.rating, 6);
    assert.equal(stored.comment, "", "the note about the earlier version was saved with the new number");
  });

  test("Mark as read is the kit's 44px size", () => {
    const source = readFileSync(join(SRC, "features", "courses", "coursework", "byQuestion", "ByQuestionColumn.tsx"), "utf8");
    assert.match(source, /<Button type="button" variant="secondary" size="md"[^>]*onClick=\{\(\) => void markRead\(card\)\}>/);
  });

  test("a number pressed by somebody the ratings' gate refuses saves nothing and marks nothing", async () => {
    const view = viewOf(await leadPage("claudia"));
    const chloe = view.cards.find((card) => card.uid === "chloe");
    const input = presses.numberPress({ runId: view.runId, weekId: view.weekId, pieceId: view.piece.id }, chloe, 6);
    // A facilitator of the group never holds this press; sent anyway, the rating is refused first and no mark follows it.
    const outcome = await saveAndNext(input, sendAs("sofia"));
    assert.equal(outcome.ok, false);
    assert.equal(outcome.step, "rating");
    assert.equal(outcome.saved.rating, null);
    assert.equal(w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__sofia`), undefined);
    assert.equal(w.world.db.read(recordPath("chloe"))?.teamRead?.["k3-wa"], undefined, "a mark followed a refused rating");
  });

  test("a facilitator's Mark as read marks the piece, and a point-out is theirs alone, taken off when pressed again", async () => {
    const view = viewOf(await groupPage("sofia", { week: "3", question: "k3-tk", show: "everybody" }));
    const [chloe] = view.cards;
    assert.equal(chloe.markable, true);
    const place = { runId: view.runId, weekId: view.weekId, pieceId: "k3-tk" };
    assert.equal(presses.numberPress(place, chloe, 5), null, "a card handed no rating is given a number press");
    const marked = await saveAndNext(presses.markReadPress(place, chloe), sendAs("sofia"));
    assert.equal(marked.ok, true, JSON.stringify(marked));
    assert.deepEqual(marked.read, ["k3-tk"]);
    const pointed = await saveAndNext(presses.pointOutPress(place, chloe, "standout"), sendAs("sofia"));
    assert.deepEqual(pointed.pointedOut, { "k3-tk": "standout" });
    // Nothing else was marked by the point-out.
    assert.deepEqual(Object.keys(w.world.db.read(recordPath("chloe")).teamRead), ["k3-tk"]);
    const again = viewOf(await groupPage("sofia", { week: "3", question: "k3-tk", show: "everybody" })).cards[0];
    assert.equal(again.pointedOut, "standout");
    // Rahul, the group's other facilitator, is not shown Sofia's.
    assert.equal(viewOf(await groupPage("rahul", { week: "3", question: "k3-tk", show: "everybody" })).cards[0].pointedOut, null);
    const off = await saveAndNext(presses.pointOutPress(place, chloe, null), sendAs("sofia"));
    assert.deepEqual(off.pointedOut, {});
  });

  test("the column's presses go through the one Save and next, and the column sends nothing of its own", () => {
    const source = readFileSync(join(SRC, "features", "courses", "coursework", "byQuestion", "ByQuestionColumn.tsx"), "utf8");
    assert.match(source, /import \{ saveAndNext \} from "\.\.\/saveAndNext";/);
    assert.doesNotMatch(source, /\bfetch\(/, "the column sends a request of its own");
    for (const file of ["ByQuestionColumn.tsx", "presses.ts"]) {
      assert.doesNotMatch(readFileSync(join(SRC, "features", "courses", "coursework", "byQuestion", file), "utf8"), /pressInOrder|work-ratings|work-read/, `${file} keeps an order of its own`);
    }
  });

  test("Save and next sends marks to take off only when a press names some, so the reading view by person's body is as it was", async () => {
    const bodies = [];
    const record = async (url, init) => {
      bodies.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ ok: true, read: [], notSaved: [], pointedOut: {} }) };
    };
    const input = { runId: RUN.agi, uid: "chloe", weekId: "w03", feedback: null, rating: null, read: [{ id: "k3-wa", version: null }] };
    await saveAndNext(input, record);
    await saveAndNext({ ...input, unread: [] }, record);
    await saveAndNext({ ...input, read: [], unread: ["k3-wa"] }, record);
    assert.deepEqual(bodies, [
      { uid: "chloe", weekId: "w03", read: [{ id: "k3-wa", version: null }] },
      { uid: "chloe", weekId: "w03", read: [{ id: "k3-wa", version: null }] },
      { uid: "chloe", weekId: "w03", read: [], unread: ["k3-wa"] },
    ]);
  });

  test("a reflection with no time on record: Mark as read marks it, and a number's mark is sent with no version too", async () => {
    const { updatedAt: _none, ...timeless } = w.world.db.read(rowPath("chloe", "k3-rp1"));
    w.world.db.seed(rowPath("chloe", "k3-rp1"), timeless);
    const view = viewOf(await groupPage("sofia", { week: "3", question: "k3-rp1" }));
    const drawn = view.cards.find((card) => card.uid === "chloe");
    assert.equal(drawn.version, null, "the piece has a time on record");
    assert.equal(drawn.markable, true);
    const fetched = fetchAs("sofia");
    const restore = withDocument();
    try {
      const r = makeHandRenderer(HAND);
      await r.mount(createElement(HandView, { view }));
      cardOf(r, "chloe").button(words.MARK_AS_READ).props.onClick();
      await r.settle();
      assert.ok(cardOf(r, "chloe").text.includes(words.READ_SAVED_JUST_NOW), "Mark as read did nothing");
    } finally {
      restore();
      fetched.restore();
    }
    assert.deepEqual(fetched.sent.map((each) => each.body.read), [[{ id: "k3-rp1", version: null }]]);
    assert.ok(w.world.db.read(recordPath("chloe")).teamRead["k3-rp1"], "the reflection is not marked read");
    // A number on a written answer with no time on record sends its mark the same way.
    const place = { runId: RUN.agi, weekId: "w03", pieceId: "k3-wa" };
    const input = presses.numberPress(place, { uid: "chloe", version: null, rating: { itemId: "k3-wa", value: null, comment: "", earlier: null } }, 7);
    assert.deepEqual(input.read, [{ id: "k3-wa", version: null }]);
  });

  test("the keys: J and K step, nothing with a modifier, and the key handler sends nothing", () => {
    assert.equal(presses.keyStep({ key: "j" }), 1);
    assert.equal(presses.keyStep({ key: "K" }), -1);
    assert.equal(presses.keyStep({ key: "j", ctrlKey: true }), 0);
    assert.equal(presses.keyStep({ key: "1" }), 0);
    const source = readFileSync(join(SRC, "features", "courses", "coursework", "byQuestion", "ByQuestionColumn.tsx"), "utf8");
    const handler = source.slice(source.indexOf("const onKey"), source.indexOf('document.addEventListener("keydown"'));
    assert.ok(handler.includes("keyStep("), "the handler does not ask keyStep");
    for (const press of ["saveAndNext", "send(", "fetch(", "rate(", "markRead(", "pointOut(", "undo("]) assert.ok(!handler.includes(press), `the key handler calls ${press}`);
  });
});

// ---------------------------------------------------------------------------
// 5. A combined form's run
// ---------------------------------------------------------------------------

describe("5. a course of a combined form keeps the page of one question", () => {
  test("an intake's two reading views draw the one By person / By question switch; a combined form's two keep theirs", async () => {
    const drawn = await leadPage("claudia");
    const [props] = findProps(drawn.element, "ReadingSwitch");
    assert.deepEqual(props, { current: "question", personHref: viewOf(drawn).personHref, questionHref: null });
    assert.match(drawn.html, /<nav[^>]*aria-label="By person, By question"/);
    assert.equal(findProps(drawn.element, "ViewSwitch").length, 0);
    const dir = join(SRC, "features", "courses", "coursework");
    for (const file of [join("desk", "DeskView.tsx"), join("byQuestion", "ByQuestionView.tsx")]) {
      const source = readFileSync(join(dir, file), "utf8");
      assert.match(source, /import ReadingSwitch from "\.{1,2}\/(desk\/)?ReadingSwitch";/, `${file} draws a switch of its own`);
      assert.doesNotMatch(source, /styles\.switch\b|DESK_WORDS\.byPerson|DESK_WORDS\.byQuestion/, `${file} draws a switch of its own`);
    }
    for (const file of ["QuestionView.tsx", "ReadingView.tsx"]) assert.match(readFileSync(join(dir, file), "utf8"), /import ViewSwitch from "\.\/ViewSwitch";/, file);
  });

  test("both doors draw today's page, and never the column", async () => {
    w.reset(combinedSeed());
    const group = await groupPage("sofia");
    assert.equal(findProps(group.element, "ByQuestionView").length, 0);
    assert.equal(findProps(group.element, "QuestionView").length, 1);
    const lead = await w.draw(w.pages.leadQuestion, "claudia", { roundId: ROUND, programmeId: AGI }, { group: B, week: "3" });
    assert.equal(findProps(lead.element, "ByQuestionView").length, 0);
    assert.equal(findProps(lead.element, "QuestionView").length, 1);
  });
});

// ---------------------------------------------------------------------------
// 6. Typed addresses
// ---------------------------------------------------------------------------

describe("6. a link handed in is drawn only as an address built where it is drawn", () => {
  test("every file of the column that draws a link builds its https address itself", () => {
    const dir = join(SRC, "features", "courses", "coursework", "byQuestion");
    for (const name of readdirSync(dir).filter((file) => file.endsWith(".tsx"))) {
      const source = readFileSync(join(dir, name), "utf8");
      if (!/<a\s[^>]*href=\{/.test(source)) continue;
      assert.match(source, /"https:\/\/" \+ url\.host/, `${name} draws an address it did not build`);
    }
  });

  test("anything but an https address is drawn as words, never as a link", () => {
    const card = (link) => ({
      uid: "chloe", name: "Chloe", firstName: "Chloe", facilitating: false, groupName: "Group B", line: "Group B", state: "sent", stateLabel: null,
      toRead: true, shows: ["to-read", "everybody"], version: SENT.toISOString(), markable: true, words: null, link, askedAgain: false,
      changed: null, pointedOut: null, feedback: null, weekHref: "/x",
    });
    for (const link of ["javascript:alert(1)", "http://example.com/a", "https://user:pw@example.com/a", "not a link"]) {
      const html = renderToStaticMarkup(createElement(ByQuestionColumn, { runId: RUN.agi, weekId: "w03", weekNumber: 3, viewerFirstName: "Sofia", piece: { id: "k3-lb" }, show: "to-read", cards: [card(link)] }));
      assert.doesNotMatch(html, /<a [^>]*href="(?!\/)/, link);
    }
    const html = renderToStaticMarkup(createElement(ByQuestionColumn, { runId: RUN.agi, weekId: "w03", weekNumber: 3, viewerFirstName: "Sofia", piece: { id: "k3-lb" }, show: "to-read", cards: [card("https://example.com/a b")] }));
    assert.match(html, /href="https:\/\/example\.com\/a%20b"/);
  });
});

// ---------------------------------------------------------------------------
// 7. Another question opens its column afresh
// ---------------------------------------------------------------------------

describe("7. another question opens its column afresh", () => {
  test("the column is keyed by its own name, the week and the question", () => {
    const source = readFileSync(join(SRC, "features", "courses", "coursework", "byQuestion", "ByQuestionView.tsx"), "utf8");
    assert.match(source, /<ByQuestionColumn\s+key=\{`column \$\{view\.weekId\} \$\{piece\.id\}`\}/);
  });

  test("the lead rates Chloe's written answer, then opens the task: Chloe's card there is the loader's, and Mark as read writes the task", async () => {
    const answerView = viewOf(await leadPage("claudia"));
    const taskView = viewOf(await leadPage("claudia", { week: "3", question: "k3-tk" }));
    assert.equal(taskView.cards.find((card) => card.uid === "chloe").state, "sent");
    const { sent, restore: unfetch } = fetchAs("claudia");
    const { live, Holder } = holder((view) => createElement(HandView, { view }));
    live.first = answerView;
    const restore = withDocument();
    try {
      const r = makeHandRenderer(HAND);
      await r.mount(createElement(Holder));
      cardOf(r, "chloe").button("8").props.onClick();
      await r.settle();
      assert.ok(cardOf(r, "chloe").text.includes(words.READ_SAVED_JUST_NOW), "the press on the answer did not say so");
      // The next question in the list: the same page, another `?question=`.
      live.set(taskView);
      await r.settle();
      const chloe = cardOf(r, "chloe");
      assert.ok(!chloe.text.includes(words.READ_SAVED_JUST_NOW), "the task says the answer's press");
      assert.ok(!chloe.button(words.UNDO), "the task offers the answer's Undo");
      assert.ok(chloe.button(words.MARK_AS_READ), "the task's Mark as read is hidden");
      chloe.button(words.MARK_AS_READ).props.onClick();
      await r.settle();
    } finally {
      restore();
      unfetch();
    }
    assert.deepEqual(
      sent.map((each) => [each.method, each.url.split("/").at(-1), each.body.itemId ?? null, (each.body.read ?? []).map((read) => read.id)]),
      [
        ["PUT", "work-ratings", "k3-wa", []],
        ["POST", "work-read", null, ["k3-wa"]],
        ["POST", "work-read", null, ["k3-tk"]],
      ],
    );
    const marks = w.world.db.read(recordPath("chloe")).teamRead;
    assert.deepEqual(Object.keys(marks).sort(), ["k3-tk", "k3-wa"]);
  });

  test("red: the column drawn with no key keeps the answer's press on the task, so the drawing above can see the fault", async () => {
    const answerView = viewOf(await leadPage("claudia"));
    const taskView = viewOf(await leadPage("claudia", { week: "3", question: "k3-tk" }));
    const { restore: unfetch } = fetchAs("claudia");
    // The column as the frame hands it its props, with no key.
    const columnOf = (view) =>
      createElement(HandColumn, { runId: view.runId, weekId: view.weekId, weekNumber: view.weekNumber, viewerFirstName: view.viewerFirstName, piece: { id: view.piece.id }, show: view.show, cards: view.cards });
    const { live, Holder } = holder(columnOf);
    live.first = answerView;
    const restore = withDocument();
    try {
      const r = makeHandRenderer(HAND);
      await r.mount(createElement(Holder));
      cardOf(r, "chloe").button("8").props.onClick();
      await r.settle();
      live.set(taskView);
      await r.settle();
      assert.ok(cardOf(r, "chloe").text.includes(words.READ_SAVED_JUST_NOW), "an unkeyed column started afresh: the drawing cannot see the fault");
    } finally {
      restore();
      unfetch();
    }
  });
});

// ---------------------------------------------------------------------------
// 8. Undo gives back what was there
// ---------------------------------------------------------------------------

/** The lead's written answer column drawn by hand, pressed as Claudia; `act` presses and lets it settle. */
async function leadColumnByHand(query) {
  const view = viewOf(await leadPage("claudia", query));
  const fetched = fetchAs("claudia");
  const restore = withDocument();
  const r = makeHandRenderer(HAND);
  await r.mount(createElement(HandView, { view }));
  const act = async (uid, words) => {
    const button = cardOf(r, uid).button(words);
    assert.ok(button, `no ${words} on ${uid}'s card`);
    button.props.onClick();
    await r.settle();
  };
  return { view, r, act, sent: fetched.sent, done: () => (restore(), fetched.restore()) };
}

describe("8. Undo gives back what was there, and never takes away a mark it did not make", () => {
  test("Sofia has marked Chloe's answer read; whatever Claudia presses, the mark stays, the card says Read as drawn, and no Undo is offered", async () => {
    w.world.db.seed(recordPath("chloe"), { runId: RUN.agi, uid: "chloe", weekId: "w03", weekNumber: 3, teamRead: { "k3-wa": { at: SENT, byUid: "sofia", version: SENT } } });
    const page = await leadColumnByHand({ week: "3", question: "k3-wa", show: "everybody" });
    try {
      assert.equal(page.view.cards.find((card) => card.uid === "chloe").state, "read");
      const standout = pieceWords.POINT_OUT_WORDS.standout;
      for (const press of ["6", standout, standout, "9"]) {
        await page.act("chloe", press);
        const chloe = cardOf(page.r, "chloe");
        assert.ok(!chloe.button(words.UNDO), `Undo offered after ${press}`);
        assert.ok(!chloe.text.includes(words.READ_SAVED_JUST_NOW), `"${words.READ_SAVED_JUST_NOW}" after ${press}`);
        assert.ok(chloe.text.includes("Read"), `the card no longer says Read after ${press}`);
      }
    } finally {
      page.done();
    }
    assert.ok(w.world.db.read(recordPath("chloe")).teamRead["k3-wa"], "the mark is gone");
    assert.ok(page.sent.every((each) => !("unread" in each.body)), "a press asked for a mark to be taken off");
    assert.equal(w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`).rating, 9);
  });

  test("Kofi's answer came in late and is to read: a number marks it, Undo takes that mark off, the card is To read again with its chip, and the rating stays", async () => {
    // Sent after the session it was due at (Group B met at 6pm), read the next day.
    const late = new Date("2026-11-17T20:30:00Z");
    mock.timers.setTime(new Date("2026-11-18T12:00:00Z").getTime());
    w.world.db.seed(rowPath("kofi", "k3-wa"), answer("kofi", ANSWERS.kofi, { sent: late, saved: late }));
    const page = await leadColumnByHand({ week: "3", question: "k3-wa" });
    try {
      const drawn = page.view.cards.find((card) => card.uid === "kofi");
      assert.equal(drawn.state, "late");
      assert.ok(drawn.stateLabel, "a late card drawn with no chip");
      assert.ok(cardOf(page.r, "kofi").text.includes(drawn.stateLabel));
      await page.act("kofi", "7");
      assert.ok(cardOf(page.r, "kofi").text.includes(words.READ_SAVED_JUST_NOW));
      assert.ok(w.world.db.read(recordPath("kofi")).teamRead["k3-wa"]);
      await page.act("kofi", words.UNDO);
      const kofi = cardOf(page.r, "kofi");
      assert.ok(!kofi.text.includes(words.READ_SAVED_JUST_NOW), "still says it was read");
      assert.ok(!kofi.button(words.UNDO), "Undo offered twice");
      assert.ok(kofi.text.includes(drawn.stateLabel), "the card is not drawn with its chip again");
    } finally {
      page.done();
    }
    assert.equal(w.world.db.read(recordPath("kofi")).teamRead?.["k3-wa"], undefined, "the mark is still there");
    assert.equal(w.world.db.read(`courseWorkRatings/${RUN.agi}__kofi__w03__claudia`).rating, 7, "Undo took the rating");
    const mine = viewOf(await leadPage("claudia")).cards.find((card) => card.uid === "kofi");
    assert.equal(mine.state, "late", "the loader does not draw Kofi's card To read again");
  });

  test("a press makes the mark only on a card drawn with none", () => {
    for (const state of ["sent", "late", "written"]) assert.equal(presses.madeTheMark(state), true, state);
    for (const state of ["read", "changed", "new-version", "asked-again", "started", "not-started"]) assert.equal(presses.madeTheMark(state), false, state);
  });

  /**
   * One reader presses on `uid`'s late answer, the column is drawn again under
   * Everybody (the same question, so the same column, handed the loader's cards
   * afresh, the card now read), then Undo. Returns the card as drawn after the
   * Undo, after the page is drawn afresh, and as a fresh load of that page draws it.
   */
  async function undoAfterRedraw({ who, uid, page, press }) {
    const late = new Date("2026-11-17T20:30:00Z");
    mock.timers.setTime(new Date("2026-11-18T12:00:00Z").getTime());
    w.world.db.seed(rowPath(uid, "k3-wa"), answer(uid, ANSWERS[uid], { sent: late, saved: late }));
    const query = { week: "3", question: "k3-wa" };
    const everybody = { ...query, show: "everybody" };
    const first = viewOf(await page(who, query));
    const drawn = first.cards.find((card) => card.uid === uid);
    assert.equal(drawn.state, "late");
    assert.ok(drawn.stateLabel, "a late card drawn with no chip");
    const { live, Holder } = holder((view) => createElement(HandView, { view }));
    live.first = first;
    const fetched = fetchAs(who);
    const restore = withDocument();
    globalThis.__byQuestionRefreshes = 0;
    let afterUndo, refreshes, afterRefresh, fresh;
    try {
      const r = makeHandRenderer(HAND);
      await r.mount(createElement(Holder));
      cardOf(r, uid).button(press).props.onClick();
      await r.settle();
      const redrawn = viewOf(await page(who, everybody));
      assert.equal(redrawn.cards.find((card) => card.uid === uid).state, "read", "the loader does not draw the card read after the press");
      live.set(redrawn);
      await r.settle();
      assert.ok(cardOf(r, uid).text.includes(words.READ_SAVED_JUST_NOW), "the press was forgotten when the column was drawn again");
      cardOf(r, uid).button(words.UNDO).props.onClick();
      await r.settle();
      afterUndo = cardOf(r, uid);
      refreshes = globalThis.__byQuestionRefreshes;
      // The router draws the page afresh: the loader's view as it is now, under the same address.
      fresh = viewOf(await page(who, everybody));
      live.set(fresh);
      await r.settle();
      afterRefresh = cardOf(r, uid);
    } finally {
      restore();
      fetched.restore();
    }
    assert.equal(w.world.db.read(recordPath(uid)).teamRead?.["k3-wa"], undefined, "Undo left the mark");
    // A fresh load of the page, drawn from nothing (after the drawing above is done with: the two share the hooks).
    const restoreAgain = withDocument();
    try {
      const loaded = makeHandRenderer(HAND);
      await loaded.mount(createElement(HandView, { view: fresh }));
      return { drawn, afterUndo, refreshes, afterRefresh, freshCard: fresh.cards.find((card) => card.uid === uid), loaded: cardOf(loaded, uid) };
    } finally {
      restoreAgain();
    }
  }

  test("a facilitator marks Chloe's late answer, the column is drawn again, then Undo: the card is drawn as a fresh load draws it, with Mark as read", async () => {
    const seen = await undoAfterRedraw({ who: "sofia", uid: "chloe", page: groupPage, press: words.MARK_AS_READ });
    // Before the page is drawn afresh: what the server answered, so no Read, and Mark as read offered again.
    assert.equal(seen.afterUndo.status, "", `the card says ${JSON.stringify(seen.afterUndo.status)} after Undo`);
    assert.ok(seen.afterUndo.button(words.MARK_AS_READ), "Mark as read is not offered after Undo");
    assert.ok(!seen.afterUndo.button(words.UNDO), "Undo offered twice");
    assert.equal(seen.refreshes, 1, "the page was not asked to be drawn afresh after Undo");
    // Drawn afresh: exactly as a fresh load draws it, its late chip back.
    assert.equal(seen.freshCard.state, "late");
    assert.equal(seen.afterRefresh.status, seen.drawn.stateLabel);
    assert.ok(seen.afterRefresh.button(words.MARK_AS_READ), "Mark as read is not offered once the page is drawn afresh");
    assert.equal(seen.afterRefresh.text, seen.loaded.text);
    assert.equal(seen.afterRefresh.status, seen.loaded.status);
  });

  test("the lead's number on Kofi's late answer, the column drawn again, then Undo: the card is drawn as a fresh load draws it, and the rating stays", async () => {
    const seen = await undoAfterRedraw({ who: "claudia", uid: "kofi", page: leadPage, press: "7" });
    assert.equal(seen.afterUndo.status, "", `the card says ${JSON.stringify(seen.afterUndo.status)} after Undo`);
    assert.equal(seen.refreshes, 1, "the page was not asked to be drawn afresh after Undo");
    assert.equal(seen.freshCard.state, "late");
    assert.equal(seen.freshCard.rating.value, 7, "Undo took the rating");
    assert.equal(seen.afterRefresh.status, seen.drawn.stateLabel);
    assert.equal(seen.afterRefresh.text, seen.loaded.text);
  });

  test("what a card says of its reading follows the server's answer to an Undo only where the card handed disagrees with it", () => {
    const card = (state, stateLabel) => ({ state, stateLabel });
    // No Undo answered: as handed.
    assert.deepEqual(presses.readingDrawn(card("read", "Read"), null), { read: true, label: "Read" });
    assert.deepEqual(presses.readingDrawn(card("late", "Late by 6 days"), null), { read: false, label: "Late by 6 days" });
    // The mark gone, the card handed before the Undo still read: not read, and its chip waits for the fresh drawing.
    assert.deepEqual(presses.readingDrawn(card("read", "Read"), { read: false }), { read: false, label: null });
    assert.deepEqual(presses.readingDrawn(card("changed", "Changed"), { read: false }), { read: false, label: null });
    // The mark gone, the card handed with none: as handed.
    assert.deepEqual(presses.readingDrawn(card("late", "Late by 6 days"), { read: false }), { read: false, label: "Late by 6 days" });
    // A mark still there (somebody else's by then): read, whatever the card was handed with.
    assert.deepEqual(presses.readingDrawn(card("read", "Read"), { read: true }), { read: true, label: "Read" });
    assert.deepEqual(presses.readingDrawn(card("sent", null), { read: true }), { read: true, label: null });
    // A press after such an answer makes the mark only where the answer says none is left.
    assert.equal(presses.drawnWithNoMark(card("read", "Read"), { read: false }), true);
    assert.equal(presses.drawnWithNoMark(card("late", "Late by 6 days"), { read: true }), false);
    assert.equal(presses.drawnWithNoMark(card("read", "Read"), null), false);
    assert.equal(presses.drawnWithNoMark(card("sent", null), null), true);
  });
});

// ---------------------------------------------------------------------------
// 9. Every lead who stands
// ---------------------------------------------------------------------------

/** The intake led by Claudia with two co-leads: Tess, who stands, and Yusuf, whose standing has ended. */
function coLeadSeed() {
  const seed = intakeSeed();
  seed[`admissionRounds/${TERM}`].programmes[INTAKE].coLeadUids = ["tess", "yusuf"];
  seed["users/yusuf"] = { ...(seed["users/yusuf"] ?? account("yusuf", "Yusuf Demir")), role: "member", suRecognised: false };
  return seed;
}

describe("9. every lead who stands reads and rates as the lead does; a co-lead whose standing ended does not", () => {
  test("Tess reads every card with their own rating, and a number Tess presses is saved as a lead's", async () => {
    w.reset(coLeadSeed());
    const view = viewOf(await leadPage("tess"));
    assert.ok(view, "Tess has no column");
    assert.equal(view.rater, true);
    assert.deepEqual(view.cards.map((card) => card.uid).sort(), ["chloe", "kofi", "rahul", "tom"]);
    for (const card of view.cards) assert.deepEqual(card.rating, { itemId: "k3-wa", value: null, comment: "", earlier: null }, card.uid);
    const chloe = view.cards.find((card) => card.uid === "chloe");
    const outcome = await saveAndNext(presses.numberPress({ runId: view.runId, weekId: view.weekId, pieceId: view.piece.id }, chloe, 7), sendAs("tess"));
    assert.equal(outcome.ok, true, JSON.stringify(outcome));
    const stored = w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__tess`);
    assert.equal(stored.rating, 7);
    assert.equal(stored.raterRole, "lead");
  });

  test("Yusuf, named a co-lead and no longer standing, is drawn no column and refused a rating, with nothing written", async () => {
    w.reset(coLeadSeed());
    const drawn = await leadPage("yusuf");
    assert.equal(viewOf(drawn), null, "Yusuf was drawn the course's column");
    for (const text of Object.values(ANSWERS)) assert.ok(!drawn.html.includes(text), "Yusuf was shown an answer");
    const before = w.everything();
    const res = await w.call("yusuf", R.ratings.PUT, { runId: RUN.agi }, { body: { uid: "chloe", weekId: "w03", itemId: "k3-wa", rating: 5, comment: "" }, course: true });
    assert.ok(res.status >= 400, `Yusuf's rating was answered ${res.status}`);
    assert.equal(w.everything(), before, "the refusal wrote something");
  });

  test("the lines that say who reads name every lead who stands, said to a lead as 'you' and the others, and never Yusuf", async () => {
    w.reset(coLeadSeed());
    // A facilitator's own work (Rahul's, Tom's) is in the column: who reads it, said to each reader.
    assert.equal(viewOf(await leadPage("tess")).ownLine, "Only you, Claudia and admins read these. They’re never read out.");
    assert.equal(viewOf(await leadPage("claudia")).ownLine, "Only you, Tess and admins read these. They’re never read out.");
    assert.equal(viewOf(await leadPage("zach")).ownLine, "Only Claudia, Tess and admins read these. They’re never read out.");
    // With one lead, as before.
    w.reset(intakeSeed());
    assert.equal(viewOf(await leadPage("claudia")).ownLine, "Only you and admins read these. They’re never read out.");
    assert.equal(viewOf(await leadPage("zach")).ownLine, "Only Claudia and admins read these. They’re never read out.");
    // Reflections with names, on the group's side.
    w.reset(coLeadSeed());
    const line = viewOf(await groupPage("sofia", { week: "3", question: "k3-rp1" })).readOut.line;
    assert.match(line, /^Group B’s facilitators, Claudia, Tess and admins read reflections with names\./);
    assert.doesNotMatch(line, /Yusuf/);
  });
});

// ---------------------------------------------------------------------------
// 10. The keys follow the person, never the place
// ---------------------------------------------------------------------------

/** The document the keys listen on, its listeners kept, so a test presses a key as a person would with the focus on a button. */
function withKeys() {
  const was = Object.getOwnPropertyDescriptor(globalThis, "document");
  const listeners = new Set();
  globalThis.document = {
    addEventListener: (type, listener) => void (type === "keydown" && listeners.add(listener)),
    removeEventListener: (type, listener) => void listeners.delete(listener),
  };
  return {
    press(key) {
      const event = {
        key,
        target: { tagName: "BUTTON" },
        defaultPrevented: false,
        preventDefault() {
          event.defaultPrevented = true;
        },
      };
      for (const listener of [...listeners]) listener(event);
    },
    restore() {
      if (was) Object.defineProperty(globalThis, "document", was);
      else delete globalThis.document;
    },
  };
}

/** The people whose cards are drawn, in the order drawn, and whose card is outlined. */
function drawnCards(r) {
  const cards = r.elements().filter((el) => el.type === "li" && /^bq-.+-name$/.test(el.props["aria-labelledby"] ?? ""));
  const uidOf = (el) => el.props["aria-labelledby"].replace(/^bq-/, "").replace(/-name$/, "");
  return { order: cards.map(uidOf), outlined: cards.filter((el) => el.props["aria-current"] === "true").map(uidOf) };
}

describe("10. the keys follow the person, never the place", () => {
  test("after the column is drawn again, the keys rate the same person's card wherever it stands, and nobody's once it has left", async () => {
    const first = viewOf(await leadPage("claudia"));
    const everyone = first.cards.map((card) => card.uid);
    assert.ok(everyone.length > 2 && everyone[0] === "chloe", `the lead's To read is ${everyone.join(", ")}`);
    const { live, Holder } = holder((view) => createElement(HandView, { view }));
    live.first = first;
    const fetched = fetchAs("claudia");
    const keys = withKeys();
    try {
      const r = makeHandRenderer(HAND);
      await r.mount(createElement(Holder));
      assert.deepEqual(drawnCards(r).outlined, ["chloe"]);
      keys.press("8");
      await r.settle();
      // The column drawn again (the same filter, as a saved feedback's refresh draws it): Chloe is read now, kept, and last.
      live.set(viewOf(await leadPage("claudia")));
      await r.settle();
      const { order, outlined } = drawnCards(r);
      assert.notEqual(order[0], "chloe", "the drawing cannot see the fault: Chloe still stands first");
      assert.equal(order.at(-1), "chloe");
      assert.deepEqual(outlined, ["chloe"], `the outline moved to ${outlined.join(", ")}, who now stands in Chloe's place`);
      keys.press("9");
      await r.settle();
      // K outlines the card before Chloe's, somebody nobody pressed on; Late leaves that card out, and the keys then rate nobody.
      keys.press("k");
      await r.settle();
      const before = order.at(-2);
      assert.deepEqual(drawnCards(r).outlined, [before]);
      live.set(viewOf(await leadPage("claudia", { week: "3", question: "k3-wa", show: "late" })));
      await r.settle();
      assert.ok(!drawnCards(r).order.includes(before), `${before} is still drawn under Late`);
      assert.deepEqual(drawnCards(r).outlined, [], "a card is outlined that the outline was never on");
      keys.press("5");
      await r.settle();
    } finally {
      keys.restore();
      fetched.restore();
    }
    assert.deepEqual(
      fetched.sent.map((each) => [each.method, each.body.uid, each.body.rating ?? null]),
      [
        ["PUT", "chloe", 8],
        ["POST", "chloe", null],
        ["PUT", "chloe", 9],
        ["POST", "chloe", null],
      ],
    );
    assert.equal(w.world.db.read(`courseWorkRatings/${RUN.agi}__chloe__w03__claudia`).rating, 9);
    for (const uid of everyone.filter((each) => each !== "chloe")) {
      assert.equal(w.world.db.read(`courseWorkRatings/${RUN.agi}__${uid}__w03__claudia`), undefined, `${uid} was rated`);
      assert.equal(w.world.db.read(recordPath(uid))?.teamRead?.["k3-wa"], undefined, `${uid}'s answer was marked read`);
    }
  });
});
