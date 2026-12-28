/**
 * A programme's Coursework tab and one person's page (Zach, Fri 30 Oct), for
 * the programme's lead and admins.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 *  1. WHO OPENS WHAT. The tab and a person's page are the programme's lead's
 *     and admins'. A reviewer is told so, the lead of another programme
 *     finds no programme, everybody else is sent away, and nothing writes.
 *  2. WHO IS A ROW. Everybody holding a place on the programme, in a group or
 *     not yet, anybody else placed in a live group, and every facilitator,
 *     marked as facilitating; nobody who left. Sorted by group, then name,
 *     people in no group last.
 *  3. A PLACEMENT PUBLISH HAS NOT TOLD is shown to admins alone: to the lead
 *     that person is not in a group yet.
 *  4. A CELL says one thing in words, by the one meaning of done every page
 *     uses (submitted where it asks for anything written, and every tick it
 *     counts ticked, the pathway's own reading among them), then the
 *     reader's flags, never a word anybody wrote and no counts drawn; the
 *     whole cell opens the reading view of that week. Somebody in no group is
 *     counted on the run's own week 1, where their week 1 work was written.
 *     (The flags, the filters' counts and the list of what waits for
 *     feedback are held in full by `tests/course-coursework-overview.test.mjs`.)
 *  5. THE FILTERS are plain links, one at a time, "Week not done" among
 *     them: the people with a week that has begun for them and is not done.
 *  6. A PERSON'S PAGE: newest week first, each reflection under its prompt
 *     with when it was written, the written answer and its feedback, the
 *     boxes and the ticks. A PRIVATE NOTE is an admin's alone, never the
 *     lead's; survey answers never.
 *  7. THE MODEL, run on its own.
 *  8. THE TREE: each page gates before it reads.
 *  9. CLAUDE, PANGRAM AND THE NOTES THE TEAM KEEPS (privacy v13, v15). Under
 *     the tab's table, for an admin alone (privacy v15), one week chosen by
 *     links that keep the filters: Claude's best answers and Pangram. Beside
 *     a person's weeks, for an admin: notes about them written from this
 *     run, Claude's draft of one, and Pangram. For the lead: the notes kept
 *     for leads alone, through the programme's route, and nothing of Claude
 *     or Pangram; no word of Claude's answers or of Pangram reaches the
 *     lead's pages.
 *
 * Real: the two pages, the loader and the model, rendered to HTML. Faked:
 * see `tests/lib/facilitatorWeekWorld.mjs`.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stripSource } from "./lib/stripSource.mjs";
import { C, find } from "./lib/facilitatorPagesWorld.mjs";
import { A, AGI, B, NOTED, NOW, ROUND, RUN, SAID, facilitatorWeekSeed, makeFacilitatorWeekWorld, reflection, tick } from "./lib/facilitatorWeekWorld.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const codeOf = (path) => stripSource(readFileSync(join(SRC, path), "utf8"), { keepStrings: true });

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeFacilitatorWeekWorld("__courseworkSuite");
const PROGRAMME = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const pages = {
  tab: (await w.loadTs(join(PROGRAMME, "(tabs)", "coursework", "page.tsx"))).default,
  person: (await w.loadTs(join(PROGRAMME, "coursework", "[uid]", "page.tsx"))).default,
};
const model = await w.loadTs(join("lib", "courses", "coursework", "model.ts"));
const overview = await w.loadTs(join("lib", "courses", "coursework", "overview.ts"));
const words = await w.loadTs(join("lib", "courses", "coursework", "words.ts"));

const PROGRAMME_PATH = `/admin/admissions/forms/${ROUND}/programmes/${AGI}`;

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });

/** Week 3 as the suites about a group's week write it, with a written answer and two boxes in a fourth part. */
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
        title: "Your keeper's plan",
        time: "About 30 minutes",
        framing: [],
        blocks: [
          {
            id: "k3-wa",
            type: "writtenAnswer",
            prompt: [p(run("Who should keep the lamps lit, and why?"))],
            boxes: [],
            guidance: [],
            words: { min: 1, max: 200 },
            due: "dayBefore",
          },
          {
            id: "k3-fi",
            type: "fillIn",
            title: "My keeper's plan",
            groups: [{ heading: "My next step", boxes: [{ id: "k3-fb1", label: "" }, { id: "k3-fb2", label: "And after that" }] }],
          },
        ],
      },
    ],
  };
}

/** Week 1, the run's own, written as blocks: what somebody in no group yet reads. */
function weekOne() {
  return { ...weekThree(), weekNumber: 1, title: "The first lamps", blocks: weekOneBlocks("k1") };
}

/** A written answer as its routes store one. */
function answer(uid, { sent = null, feedback = null, text = `${uid} wrote a plan.` } = {}) {
  return {
    runId: RUN.agi,
    uid,
    weekId: "w03",
    weekNumber: 3,
    exerciseId: "k3-wa",
    responseType: "text",
    text,
    words: text.split(/\s+/).length,
    submittedAt: sent,
    firstSentAt: sent,
    // A sent answer carries the save its send made, as the route stores one.
    ...(sent ? { updatedAt: sent } : {}),
    reviewStatus: "unreviewed",
    ...(feedback ? { feedback } : {}),
  };
}

/** A box as its route stores one. */
function box(uid, boxId, text) {
  return { runId: RUN.agi, uid, weekId: "w03", weekNumber: 3, exerciseId: boxId, kind: "fillIn", responseType: "text", text, submittedAt: null, reviewStatus: "unreviewed" };
}

const SENT = new Date("2026-11-16T09:00:00Z");
const TARIQ_SAID = "Lamps were lit by hand, once.";
const FARAH_FEEDBACK = { levels: [{ row: "Argument", level: "Strong", descriptor: "Names a keeper and a reason." }], comment: "Clear and short.", byUid: "rahul", sentAt: new Date("2026-11-16T20:00:00Z") };

/** The world for this suite: Tariq holds a place in no group, with week 1 work; Group B's answers and boxes. */
function courseworkSeed() {
  const seed = facilitatorWeekSeed({
    // The site began keeping when answers were first read at the start of Fri 13 Nov.
    "config/firstReadTimes": { keptSince: new Date("2026-11-13T00:00:00Z") },
    [`courseRuns/${RUN.agi}/weeks/w03`]: weekThree(),
    [`courseRuns/${RUN.agi}/weeks/w01`]: weekOne(),
    [`courseExerciseResponses/${RUN.agi}__chloe__w03__k3-wa`]: answer("chloe", { sent: SENT }),
    [`courseExerciseResponses/${RUN.agi}__farah__w03__k3-wa`]: answer("farah", { sent: SENT, feedback: FARAH_FEEDBACK }),
    [`courseExerciseResponses/${RUN.agi}__kofi__w03__k3-wa`]: answer("kofi"),
    [`courseExerciseResponses/${RUN.agi}__chloe__w03__k3-fb1`]: box("chloe", "k3-fb1", "Clean the lens on Sundays."),
    [`courseExerciseResponses/${RUN.agi}__tariq__w01__k1-rp1`]: { ...reflection("tariq", "k1-rp1", TARIQ_SAID, 1) },
    [`courseExerciseResponses/${RUN.agi}__tariq__w01__k1-rp2`]: { ...reflection("tariq", "k1-rp2", "The keepers, mostly.", 1) },
    [`courseProgress/${RUN.agi}__tariq__k1-s1`]: tick("tariq", "k1-s1", { weekNumber: 1 }),
  });
  // Tariq holds a place on the form and has no seat on the run yet.
  delete seed[`courseEnrolments/${RUN.agi}__tariq`];
  return seed;
}

const tab = (who, query = {}) => w.draw(pages.tab, who, { roundId: ROUND, programmeId: AGI }, query);
const person = (who, uid, query = {}) => w.draw(pages.person, who, { roundId: ROUND, programmeId: AGI, uid }, query);
const tableOf = (drawn) => find(drawn.element, "CourseworkTable")[0]?.props.view ?? null;
const personOf = (drawn) => find(drawn.element, "ReadingView")[0]?.props.view ?? null;
/** What the reading view draws, one level down: the client components and their props. */
const drawnView = (drawn) => {
  const view = find(drawn.element, "ReadingView")[0];
  return view ? view.type(view.props) : null;
};

beforeEach(() => w.reset(courseworkSeed()));

const EVERYBODY = ["rahul", "sofia", "zach", "claudia", "tess", "lloyd", "yusuf", "tom", "chloe", "amara", "isaac", "nobody", null];

/** What a page drew for `who`: drawn, a refusal by its words, or where it sent them. */
function outcomeOf(drawn, drawnBy) {
  if (drawn.to) return drawn.to;
  if (drawnBy(drawn)) return "drawn";
  if (/Only the programme’s lead and admins can open Coursework/.test(drawn.text)) return "not yours";
  if (/There is no programme here/.test(drawn.text)) return "no programme";
  if (/There’s no coursework to show here/.test(drawn.text)) return "not here";
  return drawn.text.slice(0, 80);
}

/** Every row of the tab, as section title, name and marks. */
const rowsOf = (view) => view.sections.flatMap((section) => section.rows.map((row) => [section.title, row.name, row.facilitating ? "facilitating" : row.notToldYet ? "not told" : ""]));
/** One row's cell for a week. */
const cellOf = (view, name, weekNumber) => view.sections.flatMap((section) => section.rows).find((row) => row.name === name)?.cells.find((cell) => cell.weekNumber === weekNumber);

const ALL_WORDS = [...Object.values(SAID).flatMap((said) => Object.values(said)), ...Object.values(NOTED).map(([, text]) => text), TARIQ_SAID, "Clean the lens on Sundays.", "chloe wrote a plan."];

describe("1. who opens what", () => {
  test("the tab: the programme's lead and an admin; a reviewer is told whose it is; another lead finds no programme; nothing writes", async () => {
    const seen = {};
    for (const who of EVERYBODY) {
      const drawn = await tab(who);
      seen[who ?? "signed out"] = outcomeOf(drawn, tableOf);
      assert.equal(drawn.wrote, false, `${who}'s tab wrote something`);
    }
    assert.deepEqual(seen, {
      rahul: "/dashboard",
      sofia: "/dashboard",
      zach: "drawn",
      claudia: "drawn",
      tess: "no programme",
      lloyd: "not yours",
      yusuf: "/dashboard",
      tom: "/dashboard",
      chloe: "/dashboard",
      amara: "/dashboard",
      isaac: "/dashboard",
      nobody: "/dashboard",
      "signed out": "/dashboard",
    });
  });

  test("a person's page: the same people; somebody with no place and no group is a calm not-here; nothing writes", async () => {
    const seen = {};
    for (const who of EVERYBODY) {
      const drawn = await person(who, "chloe");
      seen[who ?? "signed out"] = outcomeOf(drawn, personOf);
      assert.equal(drawn.wrote, false, `${who}'s page wrote something`);
    }
    assert.deepEqual(seen, {
      rahul: "/dashboard",
      sofia: "/dashboard",
      zach: "drawn",
      claudia: "drawn",
      tess: "no programme",
      lloyd: "not yours",
      yusuf: "/dashboard",
      tom: "/dashboard",
      chloe: "/dashboard",
      amara: "/dashboard",
      isaac: "/dashboard",
      nobody: "/dashboard",
      "signed out": "/dashboard",
    });
    // Isaac left, Omar was taken off, Nell applied to nothing, and an id that is nobody's: none of them is a row.
    for (const uid of ["isaac", "omar", "nobody", "no-such-person", "nina"]) {
      for (const who of ["claudia", "zach"]) assert.equal(outcomeOf(await person(who, uid), personOf), "not here", `${who} opens ${uid}'s page`);
    }
  });

  test("the tab sits in the programme's row after Attendance, a link for the lead and an admin, and not drawn for a reviewer", async () => {
    const ProgrammeTabs = (await w.loadTs(join("features", "applications", "editor", "ProgrammeTabs.tsx"))).default;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const html = (open) => renderToStaticMarkup(createElement(ProgrammeTabs, { base: PROGRAMME_PATH, applications: 3, groups: 4, canEdit: open, groupsOpen: open }));
    assert.match(html(true), new RegExp(`>Attendance</a><a href="${PROGRAMME_PATH}/coursework" class="tab ">Coursework</a><a href="${PROGRAMME_PATH}/messages"`));
    // A reviewer is drawn Applications alone, as a link: no Coursework, and no
    // tab that is not a link.
    assert.doesNotMatch(html(false), /Coursework/);
    assert.deepEqual([...html(false).matchAll(/<(a|span)\b[^>]*class="tab[ "]/g)].map((m) => m[1]), ["a"]);
    assert.match(html(false), new RegExp(`<a href="${PROGRAMME_PATH}/applications"[^>]*>Applications<`));
  });
});

describe("2. who is a row, and 3. a placement nobody has told", () => {
  test("an admin: every group in the run's order, then nobody's; facilitators marked; Una placed and not told; nobody who left", async () => {
    const view = tableOf(await tab("zach"));
    assert.deepEqual(rowsOf(view), [
      ["Group D", "Freya Thompson", ""],
      ["Group D", "Grace Okoye", "facilitating"],
      ["Group D", "Yasmin Farouk", ""],
      ["Group B", "Chloe Nguyen", ""],
      ["Group B", "Farah Hussain", ""],
      ["Group B", "Kofi Asante", ""],
      // Everybody by the names rule for an admin (`nameForViewer`): each
      // account's full name, here the account's own name, which begins with
      // the name each goes by, so nothing follows it in brackets.
      ["Group B", "Rahul Mehta", "facilitating"],
      ["Group B", "Sofia Rossi", "facilitating"],
      ["Group C", "Hamza Qureshi", ""],
      ["Group C", "Tom Fletcher", "facilitating"],
      ["Group C", "Una Byrne", "not told"],
      ["Group A", "Amara Okafor", ""],
      ["Group A", "Bea Lindqvist", ""],
      ["Group A", "Dev Patel", ""],
      ["Not in a group yet", "Tariq Mensah", ""],
    ]);
    assert.deepEqual(view.counts, { holding: 11, facilitating: 4, waiting: 1 });
    assert.deepEqual(view.columns.map((column) => [column.weekNumber, column.title]), [[1, "The first lamps"], [3, "The lamp makers"]]);
  });

  test("the lead: the same people, and Una, whom Publish has not told, is not in a group yet", async () => {
    const drawn = await tab("claudia");
    const view = tableOf(drawn);
    const rows = rowsOf(view);
    assert.deepEqual(rows.filter(([, name]) => name === "Una Byrne"), [["Not in a group yet", "Una Byrne", ""]]);
    // The lead is on the committee, so is shown each full name as an admin is.
    assert.deepEqual(rows.filter(([section]) => section === "Group C").map(([, name]) => name), ["Hamza Qureshi", "Tom Fletcher"]);
    assert.doesNotMatch(drawn.text, /Not told yet/);
    assert.match(drawn.text, /Only you and admins can open Coursework\./);
    // Una's page says the same to the lead, and her group to an admin.
    assert.equal(personOf(await person("claudia", "una")).person.groupName, null);
    assert.match((await person("claudia", "una")).text, /AGI Strategy · Not in a group yet/);
    const asAdmin = personOf(await person("zach", "una"));
    assert.deepEqual([asAdmin.person.groupName, asAdmin.person.notToldYet], ["Group C", true]);
  });
});

describe("4. a cell", () => {
  test("counts and states from the week the person reads, never a word anybody wrote", async () => {
    for (const who of ["claudia", "zach"]) {
      const drawn = await tab(who);
      const view = tableOf(drawn);
      const written = (name) => `${PROGRAMME_PATH}/written?group=${B}&week=3&person=${name}`;
      const writtenInHtml = (name) => written(name).replace(/[?]/g, "\\?").replace(/&/g, "&amp;");
      assert.deepEqual(cellOf(view, "Chloe Nguyen", 3), {
        weekNumber: 3,
        counted: true,
        // Nobody pressed the old Submit for week 3, and it has begun (the run is in week 3). Its This week counts
        // nothing, so done asks for everything it asks to be written, and two of Chloe's reflections are empty.
        done: false,
        doneAt: null,
        doneLateMs: null,
        // The session Chloe was due at, which "Done on time" and "Done late" are told against.
        due: { at: "2026-11-17T18:00:00.000Z", by: "session" },
        reached: true,
        // The first day of week 3's slot on Group B's calendar: the day it began for her.
        opensOn: "2026-11-12",
        // She has done something in it: a reflection, a tick, a box, the answer sent.
        started: true,
        // The counts stay for the panels under the table, and are not drawn.
        reflections: { written: 1, of: 3 },
        ticks: { ticked: 1, of: 2 },
        answer: { state: "waiting" },
        boxes: { filled: 1, of: 2 },
        // Her reflections, saved since read times were kept, are opened by nobody; her answer, sent, has no feedback.
        flags: { unread: true, noFeedback: true, changed: false },
        waiting: { kind: "none", at: SENT.toISOString(), notSent: false, late: false, unread: true },
        // The reading view of Chloe's week 3.
        href: `${PROGRAMME_PATH}/coursework/chloe?week=3`,
      });
      assert.deepEqual(
        [cellOf(view, "Farah Hussain", 3).reflections, cellOf(view, "Farah Hussain", 3).answer.state, cellOf(view, "Farah Hussain", 3).flags.noFeedback],
        [{ written: 2, of: 3 }, "feedback", false],
      );
      assert.equal(cellOf(view, "Kofi Asante", 3).answer.state, "started");
      // A facilitator's own work, counted on the group they facilitate, and the lead's and an admin's to read: flagged.
      assert.deepEqual([cellOf(view, "Rahul Mehta", 3).reflections, cellOf(view, "Rahul Mehta", 3).flags], [{ written: 1, of: 3 }, { unread: true, noFeedback: false, changed: false }]);
      // Tariq is in no group: his week 1 work, on the run's own week 1, is counted, and nobody may review his work, so no flag.
      assert.deepEqual(cellOf(view, "Tariq Mensah", 1).reflections, { written: 1, of: 3 });
      assert.deepEqual(cellOf(view, "Tariq Mensah", 1).ticks, { ticked: 1, of: 2 });
      assert.deepEqual([cellOf(view, "Tariq Mensah", 1).flags, cellOf(view, "Tariq Mensah", 1).waiting], [{ unread: false, noFeedback: false, changed: false }, null]);
      // Never a word.
      const handed = JSON.stringify(view);
      for (const text of ALL_WORDS) assert.ok(!handed.includes(text) && !drawn.html.includes(text), `${who}'s tab holds "${text}"`);
      // The whole cell opens Chloe's week 3 in the reading view, and says its state and flags in words, to a screen reader too.
      assert.match(
        drawn.html,
        new RegExp(
          `<a href="${PROGRAMME_PATH}/coursework/chloe\\?week=3" class="cellLink" aria-label="Chloe Nguyen, week 3: Started, Not read yet, No feedback yet"><span class="startedChip">Started</span><span class="unreadChip">Not read yet</span><span class="waitingChip">No feedback yet</span></a>`,
        ),
      );
      // Her answer waits on the list under the table, and Read opens the reading view at it; its review page is a link there.
      assert.match(
        drawn.html,
        new RegExp(`<a href="${PROGRAMME_PATH}/coursework/chloe\\?week=3#reading-answer" class="readLink" aria-label="Read Chloe Nguyen’s week 3 written answer">Read</a>`),
      );
      assert.doesNotMatch(drawn.html, new RegExp(writtenInHtml("chloe")), "a cell still opens the review page");
      // No count is drawn in a cell.
      assert.doesNotMatch(drawn.text, /Reflections \d+ of \d+|Sources \d+ of \d+|Boxes \d+ of \d+/);
    }
  });
});

describe("5. the filters", () => {
  test("a group, everybody in no group, and the waiting ones alone, as links", async () => {
    const names = async (query) => rowsOf(tableOf(await tab("zach", query))).map(([, name]) => name);
    assert.deepEqual(await names({ waiting: "1" }), ["Chloe Nguyen"]);
    assert.deepEqual(await names({ group: "none" }), ["Tariq Mensah"]);
    assert.deepEqual(await names({ group: A }), ["Amara Okafor", "Bea Lindqvist", "Dev Patel"]);
    assert.deepEqual(await names({ group: "no-such-group" }), (await names({})));
    assert.deepEqual(await names({ group: C, waiting: "1" }), []);
    assert.match((await tab("zach", { group: C, waiting: "1" })).text, /Nobody here matches that\./);
    const html = (await tab("claudia", { group: B })).html;
    assert.match(html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework\\?group=${B}" class="filter filterOn" aria-current="page">Group B</a>`));
    // Each filter a link that keeps the group, with its count of the group's people.
    assert.match(html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework\\?group=${B}&amp;waiting=1" class="show">No feedback yet <span class="count">1</span></a>`));
    assert.match(html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework" class="filter">All groups</a>`));
  });
});

describe("6. a person's page: the reading view of one week", () => {
  test("one week, the newest with work: readings with when, reflections under their questions with when, the answer and the feedback beside it, boxes", async () => {
    const drawn = await person("claudia", "farah");
    const view = personOf(drawn);
    // Farah wrote in week 3 alone, so it opens on week 3, with the way to week 1.
    assert.equal(view.weekNumber, 3);
    assert.deepEqual(view.person, { uid: "farah", name: "Farah Hussain", firstName: "Farah", facilitating: false, groupName: "Group B", notToldYet: false });
    // The week's title under the name, as the page it replaced headed each week.
    assert.match(drawn.text, /AGI Strategy · Group B · week 3 of \d+ Farah Hussain Week 3 · The lamp makers/);
    assert.equal(view.nav.previousWeek.href, `${PROGRAMME_PATH}/coursework/farah?week=1`);
    assert.equal(view.nav.nextWeek, null);
    assert.match(drawn.text, new RegExp(`How many lighthouses are still lit, do you think\\? Saved Sun 15 Nov, 4:12pm ${SAID.farah["k3-rp1"]}`));
    assert.match(drawn.text, /Readings 2 of 2 A keeper's diary Ticked Sun 15 Nov, 4:12pm Lamps at night Ticked Sun 15 Nov, 4:12pm/);
    // Where the answer stands and how long it is, at a glance, then when it was sent.
    // The question with its range of words, as the review page asked it.
    assert.match(drawn.text, /Written answer Feedback given 4 words Sent Mon 16 Nov, 9am The question · 1 to 200 words Who should keep the lamps lit, and why\? farah wrote a plan\./);
    // No way to a review page: what it showed beside the answer is here (Pangram for an admin, the session reports' lines).
    assert.doesNotMatch(drawn.html, /\/written\?|written answers page/);
    assert.match(drawn.text, /Farah can change it until the programme closes\. Before the session you read it as last sent; from the session, as it stands\./);
    // Feedback given before pieces existed sits beside the answer it was on: a signed card, already emailed, its
    // comment shown; with no comment it reads as its levels, one plain line each.
    assert.match(drawn.text, /R Feedback from Rahul Farah’s facilitator · Mon 16 Nov Clear and short\. Emailed to Farah on Mon 16 Nov/);
    // Signed with the name Rahul goes by, as Farah reads it: his chip's initial is that name's, not his full name's.
    assert.doesNotMatch(drawn.text, /\bRM\b|Mehta/);
    // The lead writes feedback on the answer beside it, and on the week as a whole once its readers may read it.
    const writers = find(drawnView(drawn), "FeedbackWriter");
    assert.deepEqual(
      writers.map((writer) => [writer.props.on, writer.props.mayWrite]),
      [
        [{ kind: "writtenAnswer", itemId: "k3-wa" }, true],
        [{ kind: "week" }, true],
      ],
    );
    assert.match(drawn.text, /Feedback on the week Your feedback For the week as a whole, not one answer\. It’s signed with your name and shows on their week page as soon as you save it\. Comment/);
    w.world.db.poke(`courseExerciseResponses/${RUN.agi}__farah__w03__k3-wa`, { "feedback.comment": "" });
    assert.match((await person("claudia", "farah")).text, /Feedback from Rahul Farah’s facilitator · Mon 16 Nov Argument: Strong Emailed to Farah on Mon 16 Nov/);
    const chloe = await person("claudia", "chloe");
    // The box's row holds no time it was written (as its route stored it), so none is said.
    assert.match(chloe.text, /Boxes The question My next step Clean the lens on Sundays\. The question My next step: And after that Not filled in yet\./);
    // Tariq, in no group: his week 1 reflections, and nobody to give feedback to him through.
    const tariq = await person("claudia", "tariq");
    assert.equal(personOf(tariq).weekNumber, 1);
    assert.match(tariq.text, new RegExp(`AGI Strategy · Not in a group yet · week 1 of \\d+ Tariq Mensah Week 1 · The first lamps .*Reflections Part 1: Start with what you think The question How many lighthouses are still lit, do you think\\? Saved Sun 15 Nov, 4:12pm ${TARIQ_SAID}`));
    assert.equal(find(drawnView(tariq), "FeedbackWriter").length, 0);
    // And no page of one question to switch to: he is in no group this reader may see.
    assert.equal(personOf(tariq).questionHref, null, "somebody in no group has a group's page of one question to open");
  });

  test("the week the address names, when it is one of the run's weeks written as blocks; any other is the week it would open on", async () => {
    assert.equal(personOf(await person("claudia", "farah", { week: "1" })).weekNumber, 1);
    assert.equal(personOf(await person("claudia", "farah", { week: "9" })).weekNumber, 3);
    assert.equal(personOf(await person("claudia", "farah", { week: ["1"] })).weekNumber, 3);
    // Farah wrote nothing in week 1: the page says so, and nothing written is shown from week 3.
    const one = await person("claudia", "farah", { week: "1" });
    assert.match(one.text, /Nothing to read yet Farah hasn’t started week 1\./);
    for (const text of Object.values(SAID.farah)) assert.ok(!one.html.includes(text), `week 1 shows Farah's week 3 words: ${text}`);
  });

  test("previous and next: the people of the same section of the tab, by name, on the same week", async () => {
    const view = personOf(await person("zach", "kofi", { week: "3" }));
    assert.deepEqual(
      [view.nav.previousPerson, view.nav.nextPerson],
      [
        { label: "Farah Hussain", href: `${PROGRAMME_PATH}/coursework/farah?week=3` },
        { label: "Rahul Mehta", href: `${PROGRAMME_PATH}/coursework/rahul?week=3` },
      ],
    );
    assert.deepEqual(view.nav.back, { label: "Group B", href: `${PROGRAMME_PATH}/groups/${B}` });
    // Tariq is the only one in no group: nobody either side, and back to the tab.
    const tariq = personOf(await person("zach", "tariq"));
    assert.deepEqual([tariq.nav.previousPerson, tariq.nav.nextPerson], [null, null]);
    assert.deepEqual(tariq.nav.back, { label: "Coursework", href: `${PROGRAMME_PATH}/coursework` });
  });

  test("a private note: an admin reads it, the lead never; a facilitator's own note an admin's alone", async () => {
    const [chloeNote, rahulNote] = [NOTED.chloe[1], NOTED.rahul[1]];
    const asLead = await person("claudia", "chloe");
    assert.ok(!asLead.html.includes(chloeNote) && !JSON.stringify(asLead.element).includes(chloeNote), "the lead reads Chloe's private note");
    assert.equal(personOf(asLead).notesShown, false);
    assert.doesNotMatch(asLead.text, /Private note/);
    const asAdmin = await person("zach", "chloe");
    assert.match(asAdmin.text, new RegExp(`Private notes on the material Private notes are shown here to admins only\\. The programme’s lead never sees them\\. A keeper's diary Private note ${chloeNote}`));
    // Rahul facilitates: his own note is an admin's alone.
    assert.ok(!(await person("claudia", "rahul")).html.includes(rahulNote), "the lead reads a facilitator's own private note");
    assert.ok((await person("zach", "rahul")).html.includes(rahulNote), "an admin is not shown a facilitator's own private note");
    // Nobody else's note on anybody's page.
    for (const [uid, [, text]] of Object.entries(NOTED)) if (uid !== "chloe") assert.ok(!asAdmin.html.includes(text), `Chloe's page shows ${uid}'s note`);
  });

  test("a facilitator's own page is marked, and the column for notes about a person is drawn only when handed something", async () => {
    const drawn = await person("claudia", "rahul");
    assert.deepEqual([personOf(drawn).person.facilitating, personOf(drawn).person.groupName], [true, "Group B"]);
    assert.match(drawn.text, /AGI Strategy · Group B · week 3 of \d+ Rahul Mehta Week 3 · The lamp makers Facilitator/);
    // The lead is handed the column with the notes kept for leads (section 9), so it is drawn;
    // handed nothing, the same page draws no column at all.
    const page = find(drawn.element, "ReadingView")[0];
    assert.equal(page.props.beside.props.viewer, "lead");
    assert.match(drawn.html, /<aside/);
    assert.doesNotMatch(renderToStaticMarkup(createElement(page.type, { ...page.props, beside: null })), /<aside/);
  });
});

describe("7. the model", () => {
  test("an answer's state as a cell says it, the filter as the address reads it, and a cell of a week with nothing to count", () => {
    assert.deepEqual(["not-started", "draft", "sent", "opened", "feedback"].map(model.cellAnswerState), ["not-started", "started", "waiting", "waiting", "feedback"]);
    // Today's addresses keep opening what they opened: `?waiting=1` is No feedback yet, `?notdone=1` Week not done.
    assert.deepEqual(model.readFilter({ group: "g1", waiting: "1" }, ["g1"]), { group: "g1", show: "noFeedback" });
    assert.deepEqual(model.readFilter({ group: "nope" }, ["g1"]), { group: "all", show: "everyone" });
    assert.deepEqual(model.readFilter({ group: "none" }, []), { group: "none", show: "everyone" });
    assert.deepEqual(model.readFilter({ notdone: "1" }, []), { group: "all", show: "notDone" });
    assert.deepEqual(model.readFilter({ notdone: ["1"] }, []), { group: "all", show: "everyone" });
    // One at a time: of two asked for, the first in the filters' own order.
    assert.deepEqual(model.readFilter({ waiting: "1", notdone: "1" }, []), { group: "all", show: "notDone" });
    assert.equal(model.filterHref("/c", { group: "all", show: "everyone" }), "/c");
    assert.equal(model.filterHref("/c", { group: "none", show: "noFeedback" }), "/c?group=none&waiting=1");
    assert.equal(model.filterHref("/c", { group: "g1", show: "notDone" }, 3), "/c?group=g1&notdone=1&week=3");
    assert.deepEqual(model.cellOf(null, 2, model.NO_WORK, { person: "/p" }), {
      weekNumber: 2,
      counted: false,
      done: null,
      doneAt: null,
      doneLateMs: null,
      due: { at: null, by: "no-group" },
      reached: false,
      opensOn: null,
      started: false,
      reflections: null,
      ticks: null,
      answer: null,
      boxes: null,
      flags: { unread: false, noFeedback: false, changed: false },
      waiting: null,
      href: "/p?week=2",
    });
  });

  test("sections: groups in the order given, people by name, nobody's last, empty sections left out, the filter applied", () => {
    const people = [
      { uid: "z", name: "Zed", facilitating: false, groupId: "g2", readsGroupId: "g2", notToldYet: false },
      { uid: "a", name: "Ana", facilitating: false, groupId: "g2", readsGroupId: "g2", notToldYet: false },
      { uid: "n", name: "Nia", facilitating: false, groupId: null, readsGroupId: null, notToldYet: false },
      { uid: "f", name: "Fay", facilitating: true, groupId: "g1", readsGroupId: "g1", notToldYet: false },
    ];
    // One task: the written answer, sent.
    const sendIt = { tickIds: [], promptIds: [], answerIds: ["wa"], chooseOneIds: [], talkIds: [], fillInIds: [], unseenIds: [] };
    const week = { weekNumber: 1, title: "", parts: [], sources: [], answer: { id: "wa", prompt: "", boxes: [] }, boxes: [], tasks: [sendIt], writes: true };
    // Ana's answer may be read and has no feedback; nobody else wrote one.
    const anaAnswer = { readable: true, savedAt: null, readableSince: null, firstSentAt: null, sentLateMs: null, sessionStart: null, pieces: 0, changed: false };
    const sections = (filter) =>
      overview
        .courseworkSections({
          columns: [{ weekNumber: 1 }],
          groups: [{ id: "g1", name: "One" }, { id: "g2", name: "Two" }, { id: "g3", name: "Three" }],
          people,
          workOf: (uid) =>
            uid === "a" ? { ...model.NO_WORK, answers: new Map([["1 wa", "sent"]]), answerFacts: new Map([["1 wa", anaAnswer]]) } : model.NO_WORK,
          weekOf: () => week,
          personHref: (uid) => `/p/${uid}`,
          // Fay and Zed pressed the old Submit for week 1 (Ana's answer waits, never sent); it has begun for everybody but Nia.
          standingOf: (uid) => ({ submittedAt: uid === "f" || uid === "z" ? new Date("2026-11-02T20:00:00Z") : null, due: { at: null, by: "undated" } }),
          reachedOf: (person) => (person.uid === "n" ? 0 : 1),
          readingOf: () => ({ boxes: true }),
          keptFrom: null,
          filter,
          notInAGroupTitle: "Nobody's",
        })
        .map((section) => [section.title, section.rows.map((row) => row.name)]);
    assert.deepEqual(sections({ group: "all", show: "everyone" }), [["One", ["Fay"]], ["Two", ["Ana", "Zed"]], ["Nobody's", ["Nia"]]]);
    assert.deepEqual(sections({ group: "all", show: "noFeedback" }), [["Two", ["Ana"]]]);
    assert.deepEqual(sections({ group: "none", show: "everyone" }), [["Nobody's", ["Nia"]]]);
    // Not done: Ana's week has begun and is not done (nothing sent, the old Submit not pressed); Nia's has not begun, so is nobody's to chase yet.
    assert.deepEqual(sections({ group: "all", show: "notDone" }), [["Two", ["Ana"]]]);
    assert.deepEqual(sections({ group: "g1", show: "notDone" }), []);
    // One filter at a time, with the group: the group's people the filter keeps.
    assert.deepEqual(sections({ group: "g2", show: "noFeedback" }), [["Two", ["Ana"]]]);
    assert.deepEqual(sections({ group: "g1", show: "noFeedback" }), []);
  });

  test("the words", () => {
    assert.equal(words.courseworkSummaryWords(28, 4, 3), "28 holding a place · 4 facilitating · 3 with no feedback yet");
    assert.equal(words.courseworkSummaryWords(5, 0, 0), "5 holding a place · 0 with no feedback yet");
    // A cell, to a screen reader: the person, the week, the state, then its flags.
    assert.equal(words.cellLabelWords("Chloe Nguyen", 3, ["Started", "Not read yet", "No feedback yet"]), "Chloe Nguyen, week 3: Started, Not read yet, No feedback yet");
    assert.equal(words.readAnswerLabelWords("Chloe Nguyen", 3), "Read Chloe Nguyen’s week 3 written answer");
    assert.equal(words.courseworkWhoLine({ firstName: "Claudia", isReader: false }), "Only Claudia and admins can open Coursework. Open a name to read everything that person wrote.");
  });
});

describe("9. Claude, Pangram and the notes the team keeps", () => {
  const COURSEWORK_PATH = `${PROGRAMME_PATH}/coursework`;
  const panelsOf = (drawn) => find(drawn.element, "CourseworkWeekPanels")[0] ?? null;
  /** What the panels under the table draw, one level down: the client panels and their props. */
  const insideOf = (panels) => panels.type(panels.props);

  test("the tab: under the table, the latest week written in, or the one the address asks for; best answers and Pangram for an admin alone, and the lead is drawn neither", async () => {
    // Privacy v15: what Claude returns is seen by admins only, so the lead
    // reads the table and is handed no panel under it, on any week.
    for (const query of [{}, { week: "1" }, { group: B, week: "3" }]) {
      const asLead = await tab("claudia", query);
      assert.equal(find(asLead.element, "CourseworkTable").length, 1, "the lead lost the table");
      assert.equal(panelsOf(asLead), null, `the lead is handed the panels under the table (${JSON.stringify(query)})`);
      assert.equal(find(asLead.element, "BestAnswersPanel").length, 0, "the lead is handed Claude's best answers");
      assert.doesNotMatch(asLead.text, /Best answers/, "the lead's tab shows Claude's best answers");
      assert.doesNotMatch(asLead.html, /Pangram/, "the lead's tab names Pangram");
    }

    const asAdmin = await tab("zach", { group: B, week: "1" });
    const adminPanels = panelsOf(asAdmin);
    assert.deepEqual(adminPanels.props.week, { weekNumber: 1, asked: true });
    // The panels draw nothing for anybody but an admin, whoever hands them one.
    assert.equal(adminPanels.type({ ...adminPanels.props, viewer: "lead" }), null, "the panels draw for a lead");
    const adminInside = insideOf(adminPanels);
    assert.deepEqual(find(adminInside, "BestAnswersPanel").map((panel) => panel.props.weekId), ["w01"]);
    const pangram = find(adminInside, "PangramWeek");
    assert.deepEqual(pangram.map((panel) => [panel.props.weekId, panel.props.personBase]), [["w01", COURSEWORK_PATH]]);
    // Every row's name, whatever the filter: Tariq is in no group and still named.
    assert.equal(pangram[0].props.names.tariq, "Tariq Mensah");
    assert.equal(pangram[0].props.names.chloe, "Chloe Nguyen");
    assert.match(asAdmin.text, /Pangram/);
    // A filter keeps the week the address chose, and a week keeps the filter.
    assert.match(asAdmin.html, new RegExp(`<a href="${COURSEWORK_PATH}\\?group=${B}&amp;week=1" class="filter filterOn" aria-current="page">Group B</a>`));
    assert.match(asAdmin.html, new RegExp(`<a href="${COURSEWORK_PATH}\\?group=${B}&amp;week=3" class="filter">Week 3</a>`));
    assert.match(asAdmin.html, new RegExp(`<a href="${COURSEWORK_PATH}\\?group=${B}&amp;week=1" class="filter filterOn" aria-current="page">Week 1</a>`));
    // A week the tab has no column for is the latest written in, and the filters carry no week.
    const unknown = await tab("zach", { week: "9" });
    assert.deepEqual(panelsOf(unknown).props.week, { weekNumber: 3, asked: false });
    assert.match(unknown.html, new RegExp(`<a href="${COURSEWORK_PATH}\\?waiting=1" class="show">No feedback yet <span class="count">\\d+</span></a>`));
  });

  test("a person's page: beside the weeks an admin has notes from this run, Claude's draft and Pangram; the lead has the notes kept for leads alone", async () => {
    for (const uid of ["chloe", "tariq", "rahul"]) {
      const asLead = await person("claudia", uid);
      const beside = find(asLead.element, "ReadingView")[0].props.beside;
      assert.equal(beside.type.name, "PersonBeside", `the lead's column beside ${uid}'s weeks`);
      assert.equal(beside.props.viewer, "lead");
      const inside = beside.type(beside.props);
      // The notes, through the programme's own route, with no Claude: never the admins' route or its draft.
      assert.deepEqual(
        find(inside, "PersonNotes").map((notes) => [notes.props.uid, notes.props.place, notes.props.lead, notes.props.draft]),
        [[uid, { run: RUN.agi }, { roundId: ROUND, programmeId: AGI }, undefined]],
      );
      assert.equal(find(inside, "PangramPanel").length, 0, `the lead is handed Pangram beside ${uid}'s weeks`);
      assert.match(asLead.html, /<aside/);
      assert.match(asLead.text, /Notes about /);
      assert.doesNotMatch(asLead.html, /Draft a note|Pangram|\/api\/admin\/members/, `the lead's page for ${uid}`);
    }
    const asAdmin = await person("zach", "chloe");
    const beside = find(asAdmin.element, "ReadingView")[0].props.beside;
    assert.equal(beside.type.name, "PersonBeside");
    assert.deepEqual(beside.props, { roundId: ROUND, programmeId: AGI, runId: RUN.agi, uid: "chloe", name: "Chloe Nguyen", viewer: "admin", self: false });
    const inside = beside.type(beside.props);
    assert.deepEqual(
      find(inside, "PersonNotes").map((notes) => [notes.props.uid, notes.props.place, notes.props.draft, notes.props.lead]),
      [["chloe", { run: RUN.agi }, "run", undefined]],
    );
    assert.deepEqual(find(inside, "PangramPanel").map((panel) => [panel.props.roundId, panel.props.programmeId, panel.props.uid]), [[ROUND, AGI, "chloe"]]);
    assert.match(asAdmin.html, /<aside/);
    assert.match(asAdmin.text, /Notes about Chloe Nguyen/);
    assert.match(asAdmin.text, /Pangram/);
    // An admin's own page carries no notes about them, as their profile does not.
    const own = beside.type({ ...beside.props, self: true });
    assert.equal(find(own, "PersonNotes").length, 0);
    assert.equal(find(own, "PangramPanel").length, 1);
    // Nor does a lead's: nothing at all is drawn beside a lead's own weeks.
    assert.equal(beside.type({ ...beside.props, viewer: "lead", self: true }), null);
  });

  test("the model: a week from the address only when it is a column, else the latest written in, else the first", () => {
    const columns = [{ weekNumber: 1 }, { weekNumber: 2 }, { weekNumber: 4 }];
    const cell = (weekNumber, marks = {}) => ({ weekNumber, counted: true, reflections: null, ticks: null, answer: null, boxes: null, href: "", ...marks });
    const sections = (cells) => [{ key: "g", title: "G", rows: [{ uid: "a", name: "A", cells }] }];
    assert.deepEqual(model.chosenWeek({ week: "2" }, columns, []), { weekNumber: 2, asked: true });
    assert.deepEqual(model.chosenWeek({ week: "3" }, columns, []), { weekNumber: 1, asked: false });
    assert.deepEqual(model.chosenWeek({ week: ["2"] }, columns, []), { weekNumber: 1, asked: false });
    assert.deepEqual(model.chosenWeek({}, columns, sections([cell(2, { reflections: { written: 1, of: 3 } }), cell(4, { ticks: { ticked: 2, of: 2 } })])), { weekNumber: 2, asked: false });
    assert.deepEqual(model.chosenWeek({}, columns, sections([cell(1, { boxes: { filled: 1, of: 2 } }), cell(4, { answer: { state: "started", href: null } })])), { weekNumber: 4, asked: false });
    assert.deepEqual(model.chosenWeek({}, columns, sections([cell(4, { answer: { state: "not-started", href: null } })])), { weekNumber: 1, asked: false });
    assert.equal(model.chosenWeek({ week: "1" }, [], []), null);
    assert.equal(model.filterHref("/c", { group: "g1", show: "noFeedback" }, 3), "/c?group=g1&waiting=1&week=3");
    assert.equal(model.filterHref("/c", { group: "all", show: "everyone" }, 2), "/c?week=2");
  });
});

describe("8. the tree", () => {
  test("each page gates before it reads, and every read waits for the programme's own gate", () => {
    for (const [page, loader] of [
      [`app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/coursework/page.tsx`, "loadCourseworkTab("],
      [`app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]/page.tsx`, "loadPersonCoursework("],
    ]) {
      const code = codeOf(page);
      assert.match(code, /requireAdmissionsPage\(\)/, page);
      assert.ok(code.includes(loader), `${page} does not call ${loader}`);
      assert.doesNotMatch(code, /\.collection\(/, `${page} reads the store itself`);
    }
    const load = codeOf("lib/courses/coursework/load.ts");
    // The tab is read by its own loader, behind the same gate the person's page asks.
    const tabLoad = codeOf("lib/courses/coursework/tabLoad.ts");
    for (const [code, name] of [
      [tabLoad, "loadCourseworkTab"],
      [load, "loadPersonCoursework"],
    ]) {
      const body = code.slice(code.indexOf(`export async function ${name}(`));
      const gate = body.indexOf("const gate = await openCoursework(db, actor, roundId, programmeId);");
      const refused = body.indexOf('if (gate.status !== "ok") return gate;');
      const firstRead = Math.min(
        ...["listPlaceHolders(", "readRunCoursework(", ".collection(", "readRunWeekRecords(", "readFirstReadsKeptFrom(", "reviewerFactsOf("]
          .map((needle) => body.indexOf(needle))
          .filter((at) => at !== -1),
      );
      assert.ok(gate !== -1 && refused > gate && firstRead > refused, `${name} reads before its gate`);
    }
    // The gate reads the term of either kind, and who holds a place only once it has let the caller in.
    assert.match(load, /const outcome = await loadHubProgrammeRun\(db, actor, roundId, programmeId\);/);
    const opened = load.slice(load.indexOf("export async function openCoursework("));
    const refusedFirst = opened.indexOf('if (outcome.status !== "ok") return outcome;');
    assert.ok(refusedFirst !== -1 && refusedFirst < opened.indexOf("placesOn(db, actor, form, view.programmeId)"), "who holds a place is read before the gate");
    assert.equal((tabLoad.match(/listPlaceHolders\(|hubPlacesOn\(/g) ?? []).length, 0, "the tab reads who holds a place outside its gate");
    // Never a survey, never a note on the tab, and no word leaves for the tab.
    assert.doesNotMatch(load, /survey/i);
    assert.doesNotMatch(tabLoad, /survey/i);
    assert.match(tabLoad, /readRunCoursework\(db, \{ run, liveGroups: groups, now, enrolments, weekRecords: weekRecords\.records \}, null\)/);
    // Private notes are read on one person's week alone, by the reading view's loader, and never for the tab.
    assert.equal((load.match(/readPersonPrivateNotes\(/g) ?? []).length, 0, "the tab's loader reads private notes");
    assert.equal((tabLoad.match(/readPersonPrivateNotes\(|readPrivateNotes\(/g) ?? []).length, 0, "the tab's loader reads private notes");
    const reading = codeOf("lib/courses/coursework/readingLoad.ts");
    assert.equal((reading.match(/readPersonPrivateNotes\(/g) ?? []).length, 1, "private notes are read anywhere but one person's week");
    // The programme's door hands the reading view the person only after its own gate.
    const door = load.slice(load.indexOf("export async function loadPersonCoursework("));
    assert.ok(door.indexOf('if (gate.status !== "ok") return gate;') < door.indexOf("readPersonWeek("), "the programme's door reads a week before its gate");
  });

  test("no dash of either kind, and no word the house does not use, in any file of this piece", () => {
    for (const file of [
      "lib/courses/coursework/model.ts",
      "lib/courses/coursework/words.ts",
      "lib/courses/coursework/load.ts",
      "lib/courses/coursework/tabLoad.ts",
      "lib/courses/coursework/overview.ts",
      "features/courses/coursework/CourseworkTable.tsx",
      "features/courses/coursework/ReadingView.tsx",
      "features/courses/coursework/RemindOne.tsx",
      "features/courses/coursework/SealedPredictionRow.tsx",
      "features/courses/coursework/reading.module.css",
      "lib/courses/coursework/reading.ts",
      "lib/courses/coursework/readingLoad.ts",
      "lib/courses/coursework/reads.ts",
      "app/(app)/learn/[runId]/group/[groupId]/coursework/[uid]/page.tsx",
      "features/courses/coursework/coursework.module.css",
      "features/courses/courseworkClaude/CourseworkWeekPanels.tsx",
      "features/courses/courseworkClaude/PersonBeside.tsx",
      "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/coursework/page.tsx",
      "app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]/page.tsx",
    ]) {
      const source = readFileSync(join(SRC, file), "utf8");
      assert.doesNotMatch(source, /[\u2013\u2014]/, `${file} carries a dash`);
      assert.doesNotMatch(source, /\bcollate\b|\bwaitlist\b|\brejected\b|dropped out/i, file);
    }
    assert.match(readFileSync(join(SRC, "features/courses/coursework/coursework.module.css"), "utf8"), /@media \(max-width: 48rem\) \{[^]*\}\s*$/);
    assert.match(readFileSync(join(SRC, "features/courses/coursework/reading.module.css"), "utf8"), /@media \(max-width: 36rem\) \{[^]*\}\s*$/);
  });
});

describe("10. done, by the one meaning every page uses, and the Not done filter", () => {
  /** Week 4, written as blocks: a reading and a pathway to pick and read, its one task covering both, and a reflection. */
  function weekFour() {
    const read = (title, href) => [run("Example Press, "), run(`“${title}”`, { href })];
    return {
      weekNumber: 4,
      title: "The keepers' choice",
      summary: "",
      guideBlocks: [],
      materials: [],
      exercises: [],
      checklist: [],
      questions: [],
      estimatedMinutes: null,
      published: false,
      blocks: [
        {
          id: "k4-tw",
          type: "thisWeek",
          rows: [{ type: "task", what: "Part 1 below", time: "About 40 minutes", when: "before", whenText: "", covers: ["k4-p1"] }],
          total: "About 40 minutes",
          note: [],
        },
        {
          id: "k4-p1",
          type: "part",
          title: "Choose a keeper",
          time: "About 40 minutes",
          framing: [],
          blocks: [
            { id: "k4-s1", type: "source", kind: "read", lead: "", title: "The keepers' guild", url: "https://example.com/guild", by: "Ada Example", date: "2024", time: "20 minutes", compute: "", note: [] },
            {
              id: "k4-c1",
              type: "chooseOne",
              form: "table",
              title: "Pathway",
              givenBy: "fellow",
              kind: "read",
              time: "",
              noteHeading: "",
              questions: [],
              packs: [
                { id: "k4-pk1", name: "Coast", time: "20 minutes", note: [], read: read("Coast lights", "https://example.com/coast") },
                { id: "k4-pk2", name: "Harbour", time: "20 minutes", note: [], read: read("Harbour lights", "https://example.com/harbour") },
              ],
            },
            { id: "k4-rs", type: "reflection", prompts: [{ id: "k4-rp1", text: "Which keeper would you be?" }] },
          ],
        },
      ],
    };
  }

  /** A week as Submit stores it. */
  const submitted = (uid, weekNumber, at) => ({
    runId: RUN.agi,
    uid,
    weekId: `w0${weekNumber}`,
    weekNumber,
    submittedAt: at,
    firstSubmittedAt: at,
    submitCount: 1,
    updatedAt: at,
  });
  /** A pack picked, as the pick's route stores it. */
  const picked = (uid, packId) => ({ runId: RUN.agi, uid, weekId: "w04", weekNumber: 4, blockId: "k4-c1", kind: "pack", packId, caseId: null, ready: false, readyAt: null, givenAt: new Date("2026-11-19T10:00:00Z"), updatedAt: new Date("2026-11-19T10:00:00Z") });

  /** The world: Chloe submitted weeks 1 and 3; week 4 has a pathway, and the run is in week 3. */
  function doneSeed() {
    const seed = courseworkSeed();
    // This week's task covers part 1 of weeks 1 and 3 (its two reflection boxes), as a pasted week works out from its words.
    for (const n of [1, 3]) {
      const week = seed[`courseRuns/${RUN.agi}/weeks/w0${n}`];
      seed[`courseRuns/${RUN.agi}/weeks/w0${n}`] = {
        ...week,
        blocks: week.blocks.map((block) =>
          block.type === "thisWeek"
            ? { ...block, rows: block.rows.map((row, index) => (row.type === "task" && index === 0 ? { ...row, covers: [`k${n}-p1`] } : row)) }
            : block,
        ),
      };
    }
    seed[`courseRuns/${RUN.agi}/weeks/w04`] = weekFour();
    seed[`courseWeekWork/${RUN.agi}__chloe__w01`] = submitted("chloe", 1, new Date("2026-11-02T20:00:00Z"));
    seed[`courseWeekWork/${RUN.agi}__chloe__w03`] = submitted("chloe", 3, new Date("2026-11-16T21:31:00Z"));
    return seed;
  }
  const rows = (view) => view.sections.flatMap((section) => section.rows);
  const names = async (query) => rowsOf(tableOf(await tab("zach", query))).map(([, name]) => name);

  test("a cell leads with Done or Not done: every tick it counts ticked, the pathway's own reading among them, and the old Submit pressed or everything written it counts written", () => {
    const four = model.courseworkWeekOf({ ...weekFour(), id: "w04" });
    assert.deepEqual(model.chooseOneIdsOf(four), ["k4-c1"]);
    assert.equal(four.writes, true);
    const standing = (submittedNow) => ({ submittedAt: submittedNow ? new Date("2026-11-20T09:00:00Z") : null, due: { at: null, by: "undated" }, reached: true });
    const cell = (work, submittedNow) => model.cellOf(four, 4, { ...model.NO_WORK, ...work }, { person: "/p", written: null }, standing(submittedNow)).done;
    const all = { ticked: new Set(["k4-s1", "k4-pk1"]), packs: new Map([["k4-c1", "k4-pk1"]]) };
    assert.equal(cell(all, false), false, "not submitted, and the reflection empty");
    // The week stays open: its reflection written, it is done with no Submit at all.
    assert.equal(cell({ ...all, reflections: new Set(["4 k4-rp1"]) }, false), true);
    assert.equal(cell({ ticked: new Set(["k4-s1"]), packs: all.packs, reflections: new Set(["4 k4-rp1"]) }, false), false, "the pathway's reading still counts");
    assert.equal(cell(all, true), true);
    assert.equal(cell({ ...all, ticked: new Set(["k4-s1"]) }, true), false, "the pathway's reading is not ticked");
    assert.equal(cell({ ...all, ticked: new Set(["k4-s1", "k4-pk2"]) }, true), false, "another pack's reading ticked is not theirs");
    assert.equal(cell({ ...all, packs: new Map() }, true), false, "no pack yet");
    assert.equal(cell({ ...all, ticked: new Set(["k4-pk1"]) }, true), false, "the week's reading is not ticked");
    // Submit anyway: the reflection left empty does not stop a week being done.
    assert.equal(cell({ ...all, reflections: new Set() }, true), true);
    // A week with only things to tick is done once they are ticked, and a week with nothing to count is never not done.
    const ticksOnly = { ...four, writes: false, tasks: four.tasks.map((needs) => ({ ...needs, promptIds: [], answerIds: [], fillInIds: [] })) };
    assert.equal(model.cellOf(ticksOnly, 4, { ...model.NO_WORK, ...all }, { person: "/p", written: null }, standing(false)).done, true);
    const nothing = { ...four, writes: false, tasks: [], asks: model.courseworkWeekOf({ ...weekFour(), id: "w04", blocks: [] }).asks };
    assert.equal(model.cellOf(nothing, 4, model.NO_WORK, { person: "/p", written: null }, standing(false)).done, true);
    // When it became done, told against the session: done late, with how late.
    const late = model.cellOf(
      four,
      4,
      {
        ...model.NO_WORK,
        ...all,
        reflections: new Set(["4 k4-rp1"]),
        tickedAt: new Map([["k4-s1", new Date("2026-11-18T10:00:00Z")], ["k4-pk1", new Date("2026-11-18T11:00:00Z")]]),
        writtenAt: new Map([["4 k4-rp1", new Date("2026-11-19T20:00:00Z")]]),
      },
      { person: "/p", written: null },
      { submittedAt: null, due: { at: new Date("2026-11-19T18:00:00Z"), by: "session" }, reached: true },
    );
    assert.deepEqual([late.done, late.doneAt, late.doneLateMs], [true, "2026-11-19T20:00:00.000Z", 2 * 60 * 60 * 1000]);
    assert.deepEqual(late.due, { at: "2026-11-19T18:00:00.000Z", by: "session" });
  });

  test("the tab: each cell's first line, a week still to come said quietly, and Not done keeps the people behind on a week that has begun", async () => {
    w.reset(doneSeed());
    const drawn = await tab("zach");
    const view = tableOf(drawn);
    assert.deepEqual(view.columns.map((column) => column.weekNumber), [1, 3, 4]);
    const chloe = rows(view).find((row) => row.name === "Chloe Nguyen");
    assert.deepEqual(chloe.cells.map((cell) => [cell.weekNumber, cell.done, cell.reached]), [[1, true, true], [3, true, true], [4, false, false]]);
    assert.equal(chloe.notDone, false, "week 4 has not begun");
    // Farah's week 3 is done too now, with no Submit: both boxes its task counts are written. Kofi wrote neither.
    assert.deepEqual(cellOf(view, "Farah Hussain", 3).done, true);
    assert.deepEqual(cellOf(view, "Kofi Asante", 3).done, false);
    // Drawn: what each cell says first, in its own words and tone, and said to a screen reader with its flags.
    assert.match(drawn.html, /aria-label="Chloe Nguyen, week 3: Done, Not read yet, No feedback yet"><span class="doneChip">Done<\/span>/);
    // A week still to come says, quietly, the day it opens on her group's calendar.
    assert.match(drawn.html, /aria-label="Chloe Nguyen, week 4: Opens Thu 19 Nov"><span class="quiet">Opens Thu 19 Nov<\/span><\/a>/);
    assert.deepEqual(cellOf(view, "Chloe Nguyen", 4).opensOn, "2026-11-19");
    // Begun and not done: Kofi has started his answer.
    assert.match(drawn.html, /aria-label="Kofi Asante, week 3: Started"><span class="startedChip">Started<\/span>/);
    // Not done: everybody behind on week 1 or week 3, facilitators' own weeks and Tariq's included; never Chloe.
    const behind = await names({ notdone: "1" });
    assert.deepEqual(behind, (await names({})).filter((name) => name !== "Chloe Nguyen"));
    // Facilitators by the names rule for the lead, who is on the committee, as everywhere on the tab.
    assert.deepEqual(await names({ group: B, notdone: "1" }), ["Farah Hussain", "Kofi Asante", "Rahul Mehta", "Sofia Rossi"]);
    // Chloe waits for feedback and is done: kept by No feedback yet, never by Week not done.
    assert.ok((await names({ group: B, waiting: "1" })).includes("Chloe Nguyen"), "Chloe does not wait for feedback");
    assert.ok(!(await names({ group: B, notdone: "1" })).includes("Chloe Nguyen"), "Chloe is not done");
    // The filter is a plain link with its count; on, it says so; the others keep the group, one at a time.
    assert.match(drawn.html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework\\?notdone=1" class="show">Week not done <span class="count">${behind.length}</span></a>`));
    const on = await tab("claudia", { group: B, notdone: "1" });
    assert.match(on.html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework\\?group=${B}&amp;notdone=1" class="show showOn" aria-current="page">Week not done <span class="count">4</span></a>`));
    assert.match(on.html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework\\?group=${B}&amp;waiting=1" class="show">No feedback yet <span class="count">1</span></a>`));
    assert.match(on.html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework\\?group=${B}" class="show">Everyone <span class="count">5</span></a>`));
    assert.match(on.html, new RegExp(`<a href="${PROGRAMME_PATH}/coursework\\?notdone=1" class="filter">All groups</a>`));
    // Who is behind is never a word anybody wrote.
    for (const text of ALL_WORDS) assert.ok(!JSON.stringify(view).includes(text) && !drawn.html.includes(text), `the tab holds "${text}"`);
  });

  test("once week 4 begins Chloe is behind on it, until she picks her pathway, ticks both readings and submits", async () => {
    w.reset(doneSeed());
    w.at("2026-11-20T10:00:00Z");
    const after = await tab("claudia");
    let chloe = rows(tableOf(after)).find((row) => row.name === "Chloe Nguyen");
    assert.deepEqual(chloe.cells.map((cell) => [cell.weekNumber, cell.done, cell.reached]), [[1, true, true], [3, true, true], [4, false, true]]);
    // Once the session she was due at has passed, done says whether it was on time.
    assert.match(after.html, /aria-label="Chloe Nguyen, week 3: Done on time[^"]*"><span class="doneChip">Done on time<\/span>/);
    assert.ok((await names({ notdone: "1" })).includes("Chloe Nguyen"));
    // Submitted with the week's reading ticked, but no pathway yet: still not done.
    w.world.db.seed(`courseProgress/${RUN.agi}__chloe__k4-s1`, tick("chloe", "k4-s1", { weekNumber: 4 }));
    w.world.db.seed(`courseWeekWork/${RUN.agi}__chloe__w04`, submitted("chloe", 4, new Date("2026-11-20T09:00:00Z")));
    chloe = rows(tableOf(await tab("claudia"))).find((row) => row.name === "Chloe Nguyen");
    assert.equal(chloe.cells.find((cell) => cell.weekNumber === 4).done, false);
    // Her pathway picked and its reading ticked: done, and off the filter.
    w.world.db.seed(`coursePacksAndCases/${RUN.agi}__chloe__k4-c1`, picked("chloe", "k4-pk1"));
    w.world.db.seed(`courseProgress/${RUN.agi}__chloe__k4-pk1`, tick("chloe", "k4-pk1", { weekNumber: 4 }));
    chloe = rows(tableOf(await tab("claudia"))).find((row) => row.name === "Chloe Nguyen");
    assert.deepEqual([chloe.cells.find((cell) => cell.weekNumber === 4).done, chloe.notDone], [true, false]);
    assert.ok(!(await names({ notdone: "1" })).includes("Chloe Nguyen"));
    // A stored reopen from when weeks locked changes nothing: she stays done, and off the filter.
    w.world.db.poke(`courseWeekWork/${RUN.agi}__chloe__w04`, { submittedAt: null, reopenedAt: new Date("2026-11-20T11:00:00Z"), reopenedByUid: "rahul" });
    assert.ok(!(await names({ notdone: "1" })).includes("Chloe Nguyen"));
  });

  test("a week in sections, with no This week of its own: done asks every section, its readings among them, for the lead and an admin", async () => {
    // Week 3 with its This week taken out: counted, everywhere, by its four sections.
    const seed = doneSeed();
    const week = seed[`courseRuns/${RUN.agi}/weeks/w03`];
    seed[`courseRuns/${RUN.agi}/weeks/w03`] = { ...week, blocks: week.blocks.filter((block) => block.type !== "thisWeek") };
    w.reset(seed);
    for (const who of ["claudia", "zach"]) {
      const view = tableOf(await tab(who));
      // Farah wrote the two boxes the table counted, and nothing else: not done by the sections.
      assert.equal(cellOf(view, "Farah Hussain", 3).done, false, who);
      // Chloe pressed the old Submit, which stands for everything written, and has not ticked the readings.
      assert.equal(cellOf(view, "Chloe Nguyen", 3).done, false, who);
    }
    for (const id of ["k3-s1", "k3-s2"]) w.world.db.seed(`courseProgress/${RUN.agi}__chloe__${id}`, tick("chloe", id));
    for (const who of ["claudia", "zach"]) assert.equal(cellOf(tableOf(await tab(who)), "Chloe Nguyen", 3).done, true, who);
  });

  test("the words: Done, Started and Not started, sentence case, and never a mark, a grade or a score", () => {
    assert.deepEqual([words.DONE, words.STARTED, words.NOT_STARTED, words.WEEK_NOT_DONE], ["Done", "Started", "Not started", "Week not done"]);
    assert.equal(words.cellLabelWords("Chloe Nguyen", 3, ["Not started"]), "Chloe Nguyen, week 3: Not started");
    for (const value of Object.values(words).filter((entry) => typeof entry === "string")) {
      assert.doesNotMatch(value, /\b(?:marks?|marked|grades?|scores?)\b/i, value);
    }
  });
});
