/**
 * Asking for a piece of somebody's work again: the store and its words
 * (`src/lib/courses/askAgain/`), the one route that asks
 * (`POST /api/courses/runs/[runId]/asked-again`), the versions it keeps, the
 * lock it puts on a new version once read, the person's card, the one
 * reminder and what takes them away.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 *  1. THE STORE AND ITS WORDS, pure: an ask read never throws; the body is
 *     checked; the day wanted is from tomorrow to four weeks ahead; every
 *     sentence the person reads, and never a word the person must not read.
 *  2. THE ROUTE AS EVERY READER: a member, the person, a facilitator of
 *     another group, somebody who facilitates another group and holds a place
 *     in this one, a participant of the group, the lead of another course:
 *     the same 404. A facilitator named on the group (either of them), the
 *     course's lead and an admin ask. A facilitator's own work: the lead's and
 *     admins'. Somebody asked to accept their group and not yet: the lead's
 *     and admins'. A view-as session is refused first.
 *  3. WHAT CAN BE ASKED FOR: handed in and readable; one open ask at a time;
 *     three asks at most; the day's limit; a combined form's run 409.
 *  4. THE VERSIONS KEPT, the lock, the card, the reminder, account deletion,
 *     and the guards on the tree.
 *
 * Real: the route, the gates, the person's routes, the card's reader, the
 * job. Faked: see `tests/lib/facilitatorWeekWorld.mjs`. Every word is made up
 * for these tests, and every address is on example.com.
 */
import { after as afterAll, before as beforeAll, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { walkEachFrom } from "./lib/clientGraph.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { walkRoutes } from "./lib/routeScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { AGI, B, NOW, ROUND, RUN, facilitatorWeekSeed, makeFacilitatorWeekWorld } from "./lib/facilitatorWeekWorld.mjs";
import { enrolment } from "./lib/hubAttendanceWorld.mjs";
import { COURSE, INTAKE, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeFacilitatorWeekWorld("__askAgainSuite");
const route = await w.courseRoute("runs", "[runId]", "asked-again");
const model = await w.loadTs(join("lib", "courses", "askAgain", "model.ts"));
const words = await w.loadTs(join("lib", "courses", "askAgain", "words.ts"));
const person = await w.loadTs(join("lib", "courses", "askAgain", "person.ts"));
const versions = await w.loadTs(join("lib", "courses", "weekWork", "versions.ts"));
const pieceFacts = await w.loadTs(join("lib", "courses", "coursework", "pieceFacts.ts"));
const WRITTEN_ANSWER_MAX = (await w.loadTs(join("lib", "courses", "writtenAnswers", "model.ts"))).WRITTEN_ANSWER_LIMITS.maxChars;
const R = {
  write: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  send: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]", "send"),
  task: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  finish: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]", "finish"),
  link: await w.courseRoute("runs", "[runId]", "link-boxes", "[boxId]"),
  read: await w.courseRoute("runs", "[runId]", "work-read"),
  submit: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "submit"),
};

const run = (text) => ({ text });
const p = (...runs) => ({ type: "p", runs });

/** Week 3: week 1's shape, then a written answer, a task and a link box in a fourth part. */
function weekThree() {
  return {
    weekNumber: 3,
    title: "The canal locks",
    summary: "",
    guideBlocks: [],
    materials: [],
    exercises: [],
    checklist: [],
    questions: [],
    estimatedMinutes: null,
    published: true,
    // Marked ready, so it is open to the people taking part on a course of a per-course term.
    ready: true,
    blocks: [
      ...weekOneBlocks("k3"),
      {
        id: "k3-p4",
        type: "part",
        title: "Your lock",
        time: "About 35 minutes",
        framing: [],
        blocks: [
          { id: "k3-wa", type: "writtenAnswer", prompt: [p(run("Which lock would you rebuild first, and why?"))], boxes: [], guidance: [], words: { min: 1, max: 200 }, due: "dayBefore" },
          { id: "k3-tk", type: "task", title: "Find a lock keeper", what: [p(run("Find an old lock keeper's log and keep a link to it."))], closes: "link", linkLabel: "Link to it", question: "", answerWords: null, driveOnly: false, minutes: null },
          { id: "k3-lb", type: "linkBox", label: "Your sketch", hint: "", driveOnly: false, minutes: null },
        ],
      },
    ],
  };
}

const SENT = new Date("2026-11-16T09:00:00Z");
const row = (uid, id) => `courseExerciseResponses/${RUN.agi}__${uid}__w03__${id}`;
const recordPath = (uid) => `courseWeekWork/${RUN.agi}__${uid}__w03`;
const record = (uid) => w.world.db.read(recordPath(uid)) ?? null;

/** A written answer as its routes store one: sent unless `sent` is null. */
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

/** The world on a combined form, as the rest of the suites have it. */
function combinedSeed() {
  return facilitatorWeekSeed({
    [`courseRuns/${RUN.agi}/weeks/w03`]: weekThree(),
    [row("chloe", "k3-wa")]: answer("chloe", "The top lock, since the boats queue there."),
    [row("farah", "k3-wa")]: answer("farah", "A draft that is not sent yet.", { sent: null, saved: new Date("2026-11-16T20:00:00Z") }),
    [row("rahul", "k3-wa")]: answer("rahul", "The middle lock, which leaks."),
    [row("kofi", "k3-wa")]: answer("kofi", "None of them: they all still turn."),
    [row("tom", "k3-wa")]: answer("tom", "The lowest lock, by the mill."),
    [row("chloe", "k3-tk")]: base("chloe", "k3-tk", "task", { responseType: "link", linkUrl: "https://example.com/log", text: "", firstSentAt: SENT, sentAt: SENT }),
    [row("farah", "k3-tk")]: base("farah", "k3-tk", "task", { responseType: "link", linkUrl: "https://example.com/draft", text: "" }),
    [row("chloe", "k3-lb")]: base("chloe", "k3-lb", "linkBox", { responseType: "link", linkUrl: "https://example.com/sketch" }),
    // Kofi was asked to accept his group and has not yet: named to the lead and admins alone.
    [`courseEnrolments/${RUN.agi}__kofi`]: enrolment("kofi", B, { groupReplyBy: "2026-11-20" }),
    // Tom facilitates Group C, and holds a place in Group B.
    [`courseEnrolments/${RUN.agi}__tom`]: enrolment("tom", B),
  });
}

/** The same world with the run named by an intake of a per-course term, led by Claudia, and by no combined form. */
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

/** Moves the clock on by minutes. */
const later = (minutes) => mock.timers.setTime(Date.now() + minutes * 60_000);

/** Three days on from the clock, in London. */
const WANTED_BY = "2026-11-20";
const askBody = (uid, itemId = "k3-wa", over = {}) => ({ uid, weekId: "w03", itemId, why: "readings", wanted: "Name the lock you mean, and what the readings say about it.", wantedBy: WANTED_BY, ...over });
/** The body as a page drawn now would send it: the piece's version as it stands, unless the body names one. */
function asDrawn(body) {
  if (!body || typeof body !== "object" || "version" in body || typeof body.uid !== "string" || typeof body.itemId !== "string") return body;
  return { ...body, version: drawn(body.uid, [body.itemId])[0].version };
}
/** The course's lead's first name, as the person's card and email name them. */
const leadFirst = () => {
  const data = w.world.db.read("users/claudia");
  return (data.profile?.preferredName || data.displayName || "").trim().split(/\s+/)[0];
};
const askAs = (who, body, options = {}) => w.call(who, route.POST, { runId: RUN.agi }, { body: asDrawn(body), course: true, ...options });
/** Anybody's first name, as the card and the email name a lead. */
const firstOf = (uid) => {
  const data = w.world.db.read(`users/${uid}`);
  return (data.profile?.preferredName || data.displayName || "").trim().split(/\s+/)[0];
};
/** The intake's co-leads beside Claudia, as an admin would have named them. */
const coLeads = (...uids) => w.world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: uids });

// ---------------------------------------------------------------------------
// 1. The store and its words
// ---------------------------------------------------------------------------

describe("1. the store and its words, pure", () => {
  test("an ask read never throws, and leaves out what is not of the shape", () => {
    const at = new Date("2026-11-17T10:00:00Z");
    const good = { id: "a1", at, byUid: "rahul", byRole: "facilitator", kind: "answer", why: "question", wanted: "More", wantedBy: "2026-11-20", aboutSavedAt: SENT, version: SENT, copy: null, remindedAt: null };
    const asks = model.readAsks({ askedAgain: { "k3-wa": [good, { ...good, id: "" }, { ...good, why: "tool" }, "nonsense"], "k3-tk": "nonsense" } });
    assert.deepEqual([...asks.keys()], ["k3-wa"]);
    assert.equal(asks.get("k3-wa").length, 1);
    assert.deepEqual(model.latestAskFacts({ askedAgain: { "k3-wa": [good] } }, "k3-wa"), { askedAt: at, wantedBy: "2026-11-20" });
    assert.equal(model.latestAskFacts(null, "k3-wa"), null);
    assert.equal(model.readAsks(undefined).size, 0);
  });

  test("the day wanted is from tomorrow to four weeks ahead, in London", () => {
    assert.equal(model.wantedByIsOpen("2026-11-17", NOW), false);
    assert.equal(model.wantedByIsOpen("2026-11-18", NOW), true);
    assert.equal(model.wantedByIsOpen("2026-12-15", NOW), true);
    assert.equal(model.wantedByIsOpen("2026-12-16", NOW), false);
    assert.equal(model.wantedByIsOpen("tomorrow", NOW), false);
    assert.equal(model.remindOnOf("2026-11-20"), "2026-11-19");
  });

  test("the body: whose work, which week and piece, the version drawn, a reason, what is wanted and the day", () => {
    const drawnAt = SENT.toISOString();
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: drawnAt }, NOW), { ok: true, body: { ...askBody("chloe"), version: drawnAt } });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: null }, NOW), { ok: true, body: { ...askBody("chloe"), version: null } });
    // The version drawn is required, and is an instant as the facts write one.
    assert.deepEqual(model.parseAskBody(askBody("chloe"), NOW), { ok: false, problem: "shape" });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: "yesterday" }, NOW), { ok: false, problem: "shape" });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: SENT.getTime() }, NOW), { ok: false, problem: "shape" });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: drawnAt, wanted: "   " }, NOW), { ok: false, problem: "wanted" });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: drawnAt, wanted: "x".repeat(1001) }, NOW), { ok: false, problem: "wanted" });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: drawnAt, wantedBy: "2026-11-17" }, NOW), { ok: false, problem: "day" });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: drawnAt, why: "tool" }, NOW), { ok: false, problem: "shape" });
    assert.deepEqual(model.parseAskBody({ ...askBody("chloe"), version: drawnAt, weekId: "3" }, NOW), { ok: false, problem: "shape" });
    assert.deepEqual(model.parseAskBody(null, NOW), { ok: false, problem: "shape" });
  });

  test("the person's sentences, exactly", () => {
    const ask = { askerName: "Odile", askerFirstName: "Odile", part: "lead", at: new Date("2026-11-18T10:00:00Z"), why: "readings" };
    assert.equal(words.askedLineWords(ask), "Odile, who leads the course, asked you on Wed 18 Nov to write this again, because it doesn’t show you’ve done the readings.");
    assert.equal(words.askedLineWords({ ...ask, part: "facilitator", why: "question" }), "Odile, your group’s facilitator, asked you on Wed 18 Nov to write this again, because it doesn’t answer the question.");
    assert.equal(words.askedLineWords({ ...ask, part: "admin", why: "own-work" }), "Odile, from NAISI’s team, asked you on Wed 18 Nov to write this again, because it doesn’t read as your own work.");
    assert.equal(words.askedLineWords({ ...ask, why: "other" }), "Odile, who leads the course, asked you on Wed 18 Nov to write this again.");
    assert.equal(words.askedLineWords({ ...ask, askerName: null }), "Somebody on the team asked you on Wed 18 Nov to write this again, because it doesn’t show you’ve done the readings.");
    assert.equal(words.wantedHeadingWords("Odile"), "What Odile would like to see");
    assert.equal(words.newVersionByWords("2026-11-29"), "New version by Sun 29 Nov");
    assert.equal(words.sentAndKeptWords(new Date("2026-11-13T10:05:00Z")), "Sent Fri 13 Nov, 10:05am. It’s kept.");
    assert.equal(words.sentAtWords(new Date("2026-11-21T15:52:00Z")), "Sent Sat 21 Nov, 3:52pm.");
    assert.equal(words.whoCanSeeWords("Odile"), "Only you, your group’s facilitators, Odile and NAISI’s admins can see this.");
    // A facilitator's own work names only those who read it: the lead and the admins.
    assert.equal(words.whoCanSeeWords("Odile", { ownWork: true }), "Only you, Odile and NAISI’s admins can see this.");
    assert.equal(words.whoCanSeeWords(null, { ownWork: true }), "Only you and NAISI’s admins can see this.");
    assert.equal(words.whoCanSeeWords(null), "Only you, your group’s facilitators and NAISI’s admins can see this.");
    assert.equal(words.readByWords("Odile", "Mon 23 Nov"), "Odile read your new version on Mon 23 Nov, and there’s nothing more to do.");
    assert.equal(words.readByWords(null, "Mon 23 Nov"), "Somebody on the team read your new version on Mon 23 Nov, and there’s nothing more to do.");
    assert.deepEqual(
      [words.pieceTitleWords("answer", ""), words.pieceTitleWords("task", "Find a lock keeper"), words.pieceTitleWords("linkBox", "Your sketch")],
      ["Your written answer", "Your task: Find a lock keeper", "Your link: Your sketch"],
    );
    assert.equal(words.READ_SINCE_LOCKED, "This has been read since you sent your new version, so it can’t be changed now.");
    assert.equal(words.REMINDED_ONCE, "We’ll remind you once, the day before.");
  });

  test("the staff's refusals, exactly", () => {
    assert.equal(words.askedThreeTimesWords("Chloe"), "This has been asked for again three times. Talk to Chloe instead.");
    assert.equal(words.NOT_HANDED_IN, "It isn’t handed in yet, so there’s nothing to ask for again.");
    assert.equal(words.ALREADY_ASKED, "It’s already been asked for again, and nothing new is in yet.");
    assert.equal(words.CHOOSE_A_DAY, "Choose a day from tomorrow, up to four weeks ahead.");
    assert.equal(words.SAY_WHATS_WANTED, "Say what you’d like to see.");
    assert.equal(words.askedTooManyTodayWords(30), "You’ve asked for 30 pieces again today. Try again tomorrow.");
    assert.equal(words.ASK_AGAIN_INTAKE_ONLY, "Asking for a piece again is kept on a course’s new pages only.");
  });

  test("the two emails, exactly", () => {
    const ask = person.askForThePerson(
      { id: "a1", at: new Date("2026-11-18T10:00:00Z"), byUid: "claudia", byRole: "lead", kind: "answer", why: "readings", wanted: "The lock by the mill, and why.", wantedBy: "2026-11-22", aboutSavedAt: SENT, version: SENT, copy: null, remindedAt: null },
      { name: "Odile Brandt", firstName: "Odile" },
    );
    assert.deepEqual(words.askEmailWords(ask, { title: "", weekNumber: 3 }), {
      subject: "Week 3: please write your written answer again",
      lead: "Odile Brandt, who leads the course, has asked you to write your written answer for week 3 again, because it doesn’t show you’ve done the readings.",
      wantedHeading: "What Odile would like to see:",
      wanted: "The lock by the mill, and why.",
      byDay: "Please send a new version by Sun 22 Nov.",
      buttonLabel: "Open week 3",
      kept: "Your earlier version is kept. Only you, the people running your group and NAISI’s admins can see this.",
    });
    assert.deepEqual(words.reminderEmailWords(ask, { title: "", weekNumber: 3 }), {
      subject: "Tomorrow: your new version of week 3’s written answer",
      lead: "Odile Brandt asked you on Wed 18 Nov to write your written answer for week 3 again, and would like the new version by tomorrow, Sun 22 Nov.",
      buttonLabel: "Open week 3",
    });
    assert.equal(words.askEmailWords({ ...ask, kind: "task" }, { title: "Find a lock keeper", weekNumber: 3 }).subject, "Week 3: please write your task “Find a lock keeper” again");
    // A participant's email is as approved whoever leads; a facilitator's own work names the lead and the admins alone.
    assert.equal(words.askEmailWords(ask, { title: "", weekNumber: 3 }, { ownWork: false, leadName: "Odile" }).kept, "Your earlier version is kept. Only you, the people running your group and NAISI’s admins can see this.");
    assert.equal(words.askEmailWords(ask, { title: "", weekNumber: 3 }, { ownWork: true, leadName: "Odile" }).kept, "Your earlier version is kept. Only you, Odile and NAISI’s admins can see this.");
    assert.equal(words.askEmailWords(ask, { title: "", weekNumber: 3 }, { ownWork: true, leadName: null }).kept, "Your earlier version is kept. Only you and NAISI’s admins can see this.");
  });

  test("never a word the person must not read, and never a tool finding anything", () => {
    const ask = person.askForThePerson(
      { id: "a1", at: NOW, byUid: "claudia", byRole: "facilitator", kind: "task", why: "own-work", wanted: "w", wantedBy: "2026-11-22", aboutSavedAt: null, version: null, copy: { text: "", linkUrl: "", handedInAt: SENT }, remindedAt: null },
      { name: "Odile", firstName: "Odile" },
    );
    const built = [
      ...Object.values(words).filter((value) => typeof value === "string"),
      ...Object.values(words.ASK_REASON_CLAUSE),
      ...["question", "own-work", "readings", "other"].map((why) => words.askedLineWords({ ...ask, why })),
      JSON.stringify(words.askEmailWords(ask, { title: "T", weekNumber: 3 })),
      JSON.stringify(words.reminderEmailWords(ask, { title: "T", weekNumber: 3 })),
      words.askedThreeTimesWords("C"),
      words.askedTooManyTodayWords(30),
      words.readByWords(null, "Mon 23 Nov"),
    ].join(" \n ");
    for (const banned of [/\bflag/i, /detect/i, /\bAI\b/, /\btool/i, /\breturned\b/i, /\brejected\b/i, /\bgrade/i, /\bscore/i, /\bmark\b/i, /—|–/]) {
      assert.doesNotMatch(built, banned, String(banned));
    }
  });

  test("the one whitelist: what the person may be told of an ask, and nothing else", () => {
    const stored = { id: "a1", at: NOW, byUid: "claudia", byRole: "lead", kind: "answer", why: "other", wanted: "w", wantedBy: "2026-11-22", aboutSavedAt: SENT, version: SENT, copy: null, remindedAt: null };
    const told = person.askForThePerson(stored, { name: "Odile", firstName: "Odile" });
    assert.deepEqual(Object.keys(told), [...person.PERSON_ASK_FIELDS]);
    for (const field of person.PERSON_ASK_FIELDS) assert.ok(!/uid|version|rating|note|read|point|claude|pangram|score/i.test(field), `${field} may not reach the person`);
    assert.ok(!JSON.stringify(told).includes("claudia"), "the asker's uid reached the person");
    // Red: a rating added to the whitelist is caught.
    assert.ok(/rating/i.test("teamRating") && [...person.PERSON_ASK_FIELDS, "teamRating"].some((field) => /uid|version|rating|note|read|point|claude|pangram|score/i.test(field)));
  });
});

// ---------------------------------------------------------------------------
// 2. The route as every reader
// ---------------------------------------------------------------------------

describe("2. the route as every reader", () => {
  test("a facilitator named on the group asks: the ask, the read mark and the reminder's record", async () => {
    const out = await askAs("rahul", askBody("chloe"));
    assert.equal(out.status, 200, JSON.stringify(out.body));
    assert.deepEqual(Object.keys(out.body).sort(), ["ask", "emailed", "ok"]);
    assert.deepEqual(Object.keys(out.body.ask).sort(), ["at", "id", "wantedBy"]);
    assert.equal(out.body.ask.wantedBy, WANTED_BY);
    const stored = record("chloe");
    const asks = stored.askedAgain["k3-wa"];
    assert.equal(asks.length, 1);
    assert.equal(asks[0].byUid, "rahul");
    assert.equal(asks[0].byRole, "facilitator");
    assert.equal(asks[0].kind, "answer");
    assert.equal(asks[0].aboutSavedAt.getTime(), SENT.getTime());
    assert.equal(asks[0].copy, null);
    // Asking is reading: the team's mark, at the version asked about.
    assert.equal(stored.teamRead["k3-wa"].byUid, "rahul");
    assert.equal(stored.teamRead["k3-wa"].version.getTime(), SENT.getTime());
    const reminder = w.world.db.read(`courseNudges/askagain__${RUN.agi}__chloe__${asks[0].id}`);
    assert.equal(reminder.kind, "ask-again-reminder");
    assert.equal(reminder.remindOn, "2026-11-19");
    // A second facilitator named on the same group asks too, once something new is in.
    w.world.db.poke(row("chloe", "k3-tk"), { sentAt: new Date("2026-11-17T11:00:00Z") });
    assert.equal((await askAs("sofia", askBody("chloe", "k3-tk"))).status, 200);
  });

  test("the course's lead and an admin ask", async () => {
    const lead = await askAs("claudia", askBody("chloe"));
    assert.equal(lead.status, 200, JSON.stringify(lead.body));
    assert.equal(record("chloe").askedAgain["k3-wa"][0].byRole, "lead");
    const admin = await askAs("zach", askBody("chloe", "k3-lb"));
    assert.equal(admin.status, 200, JSON.stringify(admin.body));
    assert.equal(record("chloe").askedAgain["k3-lb"][0].byRole, "admin");
  });

  test("everybody else is told the same 404, and nothing is written", async () => {
    const before = w.everything();
    for (const who of [
      "chloe", // the person whose work it is
      "farah", // a member in the same group: the stand-in for a co-facilitator
      "amara", // a member in another group
      "tom", // facilitates another group, and holds a place in this one
      "grace", // facilitates another group
      "tess", // leads another course
      "lloyd", // reviews applications
      "yusuf", // the run's track lead, no other role
    ]) {
      const out = await askAs(who, askBody("chloe"));
      assert.deepEqual([who, out.status, out.body], [who, 404, { error: "Not found" }]);
    }
    assert.equal(w.everything(), before);
  });

  test("signed out is 401, a view-as session is refused first, and the body before anything", async () => {
    const before = w.everything();
    assert.equal((await askAs(null, askBody("chloe"))).status, 401);
    assert.equal((await askAs("zach", askBody("chloe"), { viewAs: true })).status, 403);
    assert.deepEqual((await askAs("amara", { ...askBody("chloe"), wanted: "" })).body, { error: words.SAY_WHATS_WANTED });
    assert.deepEqual((await askAs("amara", { ...askBody("chloe"), wantedBy: "2026-11-17" })).body, { error: words.CHOOSE_A_DAY });
    assert.equal((await askAs("amara", {})).status, 400);
    assert.equal(w.everything(), before);
  });

  test("a facilitator's own work is the lead's and admins', never a facilitator's", async () => {
    assert.equal((await askAs("sofia", askBody("rahul"))).status, 404);
    assert.equal((await askAs("rahul", askBody("rahul"))).status, 404);
    assert.equal((await askAs("rahul", askBody("tom"))).status, 404);
    assert.equal((await askAs("claudia", askBody("rahul"))).status, 200);
    assert.equal((await askAs("zach", askBody("tom"))).status, 200);
    assert.equal(record("tom").askedAgain["k3-wa"][0].byRole, "admin");
  });

  test("somebody asked to accept their group and not yet: the lead's and admins' alone", async () => {
    assert.equal((await askAs("rahul", askBody("kofi"))).status, 404);
    assert.equal((await askAs("sofia", askBody("kofi"))).status, 404);
    assert.equal((await askAs("claudia", askBody("kofi"))).status, 200);
  });

  test("a co-lead of the intake who stands asks as the lead does, signed as the lead; named without the lead's bar, the same 404", async () => {
    coLeads("tess", "farah");
    const co = await askAs("tess", askBody("chloe"));
    assert.equal(co.status, 200, JSON.stringify(co.body));
    assert.equal(record("chloe").askedAgain["k3-wa"][0].byRole, "lead");
    assert.equal((await askAs("tess", askBody("rahul"))).status, 200, "a facilitator's own work, as the lead's");
    const before = w.everything();
    // Farah takes part in the same group and is named a co-lead below the lead's bar: she holds nothing.
    assert.deepEqual((await askAs("farah", askBody("chloe", "k3-lb"))).status, 404);
    assert.equal(w.everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 3. What can be asked for
// ---------------------------------------------------------------------------

describe("3. what can be asked for", () => {
  test("a piece not handed in, or not a piece that is handed in, is refused", async () => {
    const before = w.everything();
    assert.deepEqual((await askAs("rahul", askBody("farah"))).body, { error: words.NOT_HANDED_IN });
    assert.deepEqual((await askAs("rahul", askBody("farah", "k3-tk"))).body, { error: words.NOT_HANDED_IN });
    assert.equal((await askAs("rahul", askBody("chloe", "k3-rp1"))).status, 404, "a reflection is never asked for again");
    assert.equal((await askAs("rahul", askBody("chloe", "k3-nope"))).status, 404);
    assert.equal(w.everything(), before);
  });

  test("one open ask at a time; a fourth ask is refused with the person's name", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    assert.deepEqual((await askAs("claudia", askBody("chloe"))).body, { error: words.ALREADY_ASKED });
    for (const [n, at] of [[2, "2026-11-17T13:00:00Z"], [3, "2026-11-17T13:30:00Z"]]) {
      w.world.db.poke(row("chloe", "k3-wa"), { sentAt: new Date(at), updatedAt: new Date(at) });
      const out = await askAs("rahul", askBody("chloe"));
      assert.equal(out.status, 200, `ask ${n}: ${JSON.stringify(out.body)}`);
    }
    w.world.db.poke(row("chloe", "k3-wa"), { sentAt: new Date("2026-11-17T13:45:00Z"), updatedAt: new Date("2026-11-17T13:45:00Z") });
    const fourth = await askAs("rahul", askBody("chloe"));
    assert.equal(fourth.status, 409);
    assert.equal(fourth.body.error, words.askedThreeTimesWords(w.world.db.read("users/chloe").profile.preferredName.split(/\s+/)[0]));
    assert.equal(record("chloe").askedAgain["k3-wa"].length, 3);
  });

  test("a day wanted of tomorrow keeps no reminder", async () => {
    assert.equal((await askAs("rahul", askBody("chloe", "k3-wa", { wantedBy: "2026-11-18" }))).status, 200);
    const id = record("chloe").askedAgain["k3-wa"][0].id;
    assert.equal(w.world.db.read(`courseNudges/askagain__${RUN.agi}__chloe__${id}`) ?? null, null);
  });

  test("a task's copy is what was handed in, kept through a later change", async () => {
    assert.equal((await askAs("rahul", askBody("chloe", "k3-tk"))).status, 200);
    w.world.db.poke(row("chloe", "k3-tk"), { linkUrl: "https://example.com/new-log" });
    const copy = record("chloe").askedAgain["k3-tk"][0].copy;
    assert.equal(copy.linkUrl, "https://example.com/log");
    assert.equal(copy.handedInAt.getTime(), SENT.getTime());
  });

  test("a piece changed while the asker had it open is not asked about: no ask, no mark of read, no email, nothing counted", async () => {
    w.world.mail.length = 0;
    const page = asDrawn(askBody("chloe"));
    // Chloe saves and sends new words while Rahul reads the version his page drew.
    later(5);
    assert.equal((await save("chloe", "The top lock, changed while somebody was reading it.")).status, 200);
    later(1);
    assert.equal((await send("chloe")).status, 200);
    later(5);
    assert.notEqual(asDrawn(askBody("chloe")).version, page.version, "the send made a new version");
    const before = w.everything();
    const out = await askAs("rahul", page);
    assert.deepEqual([out.status, out.body], [409, { error: "The written answer changed while you were reading it. Open it again to read the latest." }]);
    assert.equal(w.everything(), before);
    assert.equal(w.world.mail.length, 0);
    assert.equal(w.world.db.read("courseNudges/emailrate__askagain__rahul") ?? null, null, "a refused press counted against the day's limit");
    // A task changed while it was open, named as the read marks name it.
    const task = asDrawn(askBody("chloe", "k3-tk"));
    w.world.db.poke(row("chloe", "k3-tk"), { linkUrl: "https://example.com/changed-log", updatedAt: new Date(Date.now() - 60_000), sentAt: new Date(Date.now() - 60_000) });
    const poked = w.everything();
    const taskOut = await askAs("rahul", task);
    assert.deepEqual([taskOut.status, taskOut.body], [409, { error: "The task “Find a lock keeper” changed while you were reading it. Open it again to read the latest." }]);
    assert.equal(w.everything(), poked);
    // Opened again: the latest is asked about, and the mark is at it.
    const again = await askAs("rahul", askBody("chloe"));
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(record("chloe").teamRead["k3-wa"].version.toISOString(), drawn("chloe", ["k3-wa"])[0].version);
    assert.equal(w.world.mail.length, 1);
  });

  test("the day's limit is the presser's, durable, and claims nothing on a refusal", async () => {
    w.world.db.seed("courseNudges/emailrate__askagain__rahul", { kind: "staff-email-throttle", key: "askagain__rahul", windowStartAt: new Date(NOW.getTime() - 60_000), count: 30, updatedAt: NOW });
    const before = w.everything();
    const out = await askAs("rahul", askBody("chloe"));
    assert.equal(out.status, 429);
    assert.equal(out.body.error, words.askedTooManyTodayWords(30));
    assert.equal(w.everything(), before);
    // Somebody else on the team is not held by it.
    assert.equal((await askAs("sofia", askBody("chloe"))).status, 200);
  });

  test("a course of a combined form: the gate first, then 409 for those it admits; nothing written", async () => {
    w.reset(combinedSeed());
    const before = w.everything();
    assert.equal((await askAs("amara", askBody("chloe"))).status, 404);
    const out = await askAs("rahul", askBody("chloe"));
    assert.deepEqual([out.status, out.body], [409, { error: words.ASK_AGAIN_INTAKE_ONLY }]);
    assert.equal((await askAs("zach", askBody("chloe"))).status, 409);
    assert.equal(w.everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 4. The versions kept, and the lock once a new version is read
// ---------------------------------------------------------------------------

/** The pieces named, each with its version as a page that drew it now would send it. */
function drawn(uid, ids) {
  const pieces = pieceFacts.weekPiecesOf(weekThree()).filter((piece) => ids.includes(piece.id));
  const rows = new Map(pieces.map((piece) => [piece.id, w.world.db.read(row(uid, piece.id)) ?? null]));
  const built = pieceFacts.pieceFactsOf({ pieces, rows, owner: { runId: RUN.agi, uid }, dueAt: null, now: new Date(), boxesRead: true });
  return ids.map((id) => ({ id, version: built.find((piece) => piece.id === id)?.version ?? null }));
}
const markRead = (who, uid, ids) => w.call(who, R.read.POST, { runId: RUN.agi }, { body: { uid, weekId: "w03", read: drawn(uid, ids) }, course: true });
const save = (who, text) => w.call(who, R.write.PUT, { runId: RUN.agi, answerId: "k3-wa" }, { body: { weekId: "w03", text }, course: true });
const send = (who) => w.call(who, R.send.POST, { runId: RUN.agi, answerId: "k3-wa" }, { body: { weekId: "w03" }, course: true });
const submit = (who) => w.call(who, R.submit.POST, { runId: RUN.agi, weekId: "w03" }, { body: { submit: true }, course: true });

describe("4. the versions kept, and the lock once a new version is read", () => {
  test("the first change after an ask keeps the version asked about; a new version can be changed until it is read, then not", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    later(10);
    const changed = await save("chloe", "The top lock, because the readings say queues cost the most.");
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    const kept = w.world.db.read(row("chloe", "k3-wa")).earlierVersions;
    assert.equal(kept.at(-1).savedAt.getTime(), SENT.getTime());
    assert.ok(kept.at(-1).reasons.includes("asked-again"), JSON.stringify(kept.at(-1).reasons));
    later(10);
    assert.equal((await send("chloe")).status, 200);
    // A new version sent and not read yet: it can still be changed, and sent again.
    later(10);
    assert.equal((await save("chloe", "The top lock, because the readings say queues cost the most, and boats wait.")).status, 200);
    later(1);
    assert.equal((await send("chloe")).status, 200);
    // Read since it was sent: every change is refused, in one sentence, and nothing is written.
    later(10);
    assert.equal((await markRead("rahul", "chloe", ["k3-wa"])).status, 200);
    later(10);
    const before = w.everything();
    const refused = await save("chloe", "Something else entirely now.");
    assert.deepEqual([refused.status, refused.body], [409, { error: words.READ_SINCE_LOCKED }]);
    // Send with nothing changed since it was sent writes nothing, as it always has.
    assert.equal((await send("chloe")).status, 200);
    assert.equal(w.everything(), before);
    // Words that reached the row after the read some other way are not sent: Send is refused too.
    w.world.db.poke(row("chloe", "k3-wa"), { text: "Words that reached the row some other way.", updatedAt: new Date(Date.now() - 5 * 60_000) });
    const unsent = await send("chloe");
    assert.deepEqual([unsent.status, unsent.body], [409, { error: words.READ_SINCE_LOCKED }]);
    // The earlier answer asked about is kept beside the new one.
    assert.ok(w.world.db.read(row("chloe", "k3-wa")).earlierVersions.some((version) => version.savedAt.getTime() === SENT.getTime()));
  });

  test("the week's older Submit sends a new version until it is read, then is refused for words saved after the Send and before the read", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    later(10);
    assert.equal((await save("chloe", "The top lock, because the boats wait longest there.")).status, 200);
    later(1);
    assert.equal((await send("chloe")).status, 200);
    // Saved after the Send, not yet read: the older Submit sends it, as the answer's own Send would.
    later(10);
    assert.equal((await save("chloe", "The top lock, because the boats wait longest there, at dusk.")).status, 200);
    later(1);
    const open = await submit("chloe");
    assert.equal(open.status, 200, JSON.stringify(open.body));
    assert.deepEqual(open.body.sent.map((one) => one.id), ["k3-wa"]);
    // Saved again after that send and before the read; then read.
    later(10);
    assert.equal((await save("chloe", "Words saved after the send and before anybody read them.")).status, 200);
    later(10);
    assert.equal((await markRead("rahul", "chloe", ["k3-wa"])).status, 200);
    later(10);
    const before = w.everything();
    const refused = await submit("chloe");
    assert.deepEqual([refused.status, refused.body], [409, { error: words.READ_SINCE_LOCKED }]);
    // Nothing of the press is written: no send stamped, no submit stamped, nothing logged.
    assert.equal(w.everything(), before);
  });

  test("a task and a link box: changed until read, then refused; finishing again too", async () => {
    assert.equal((await askAs("rahul", askBody("chloe", "k3-tk"))).status, 200);
    assert.equal((await askAs("rahul", askBody("chloe", "k3-lb"))).status, 200);
    later(10);
    const task = (linkUrl) => w.call("chloe", R.task.PUT, { runId: RUN.agi, taskId: "k3-tk" }, { body: { weekId: "w03", linkUrl }, course: true });
    const finish = () => w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: "k3-tk" }, { body: { weekId: "w03" }, course: true });
    const link = (linkUrl) => w.call("chloe", R.link.PUT, { runId: RUN.agi, boxId: "k3-lb" }, { body: { weekId: "w03", linkUrl }, course: true });
    assert.equal((await task("https://example.com/second-log")).status, 200);
    later(1);
    assert.equal((await finish()).status, 200);
    assert.equal((await link("https://example.com/second-sketch")).status, 200);
    later(10);
    // Words that reached the task's row after the Finish and before the read: changed, so Finish would write.
    w.world.db.poke(row("chloe", "k3-tk"), { text: "A note that reached the row some other way.", updatedAt: new Date(Date.now() - 60_000) });
    assert.equal((await markRead("rahul", "chloe", ["k3-tk", "k3-lb"])).status, 200);
    later(10);
    const before = w.everything();
    for (const out of [await task("https://example.com/third-log"), await finish(), await link("https://example.com/third-sketch"), await link("")]) {
      assert.deepEqual([out.status, out.body], [409, { error: words.READ_SINCE_LOCKED }]);
    }
    assert.equal(w.everything(), before);
  });

  test("every other piece stays open as it was: a piece never asked for again, read, is changed freely", async () => {
    assert.equal((await markRead("rahul", "chloe", ["k3-wa"])).status, 200);
    later(10);
    assert.equal((await save("chloe", "Still mine to change, read or not.")).status, 200);
    later(1);
    assert.equal((await send("chloe")).status, 200);
  });

  test("the cap: three versions asked about stay through twelve later changes", () => {
    const at = (minutes) => new Date(NOW.getTime() + minutes * 60_000);
    let prior = { text: "first", boxes: null, words: 1, savedAt: at(0), firstSentAt: at(0), sentAt: at(0), earlierVersions: [] };
    const askedAbout = [];
    const due = { due: { at: null }, record: null };
    let minute = 1;
    // Three asks, each about the words standing then, each followed by a change and a send.
    for (let round = 0; round < 3; round += 1) {
      askedAbout.push(prior.savedAt);
      const kept = versionsToKeepOf(prior, due, at(minute), askedAbout);
      assert.ok(kept.reasons.includes("asked-again"));
      prior = { ...prior, text: `asked ${round}`, savedAt: at(minute), sentAt: at(minute + 1), earlierVersions: kept.list };
      minute += 2;
    }
    // Twelve more changes, each after a send.
    for (let change = 0; change < 12; change += 1) {
      const kept = versionsToKeepOf(prior, due, at(minute), askedAbout);
      prior = { ...prior, text: `later ${change}`, savedAt: at(minute), sentAt: at(minute + 1), earlierVersions: kept.list };
      minute += 2;
    }
    assert.ok(prior.earlierVersions.length <= versions.MAX_EARLIER_VERSIONS);
    for (const mark of askedAbout) assert.ok(prior.earlierVersions.some((version) => version.savedAt.getTime() === mark.getTime()), `the version asked about at ${mark.toISOString()} gave way`);
    // Without the asks, the same changes drop the earliest.
    let plain = { text: "first", boxes: null, words: 1, savedAt: at(0), firstSentAt: at(0), sentAt: at(0), earlierVersions: [] };
    for (let change = 0; change < 15; change += 1) {
      const kept = versionsToKeepOf(plain, due, at(1 + change * 2), []);
      plain = { ...plain, text: `plain ${change}`, savedAt: at(1 + change * 2), sentAt: at(2 + change * 2), earlierVersions: kept.list };
    }
    assert.ok(!plain.earlierVersions.some((version) => version.savedAt.getTime() === at(0).getTime()), "the cap no longer drops the oldest version nobody asked about");
  });
});

describe("4b. the versions asked about are kept at the cap, whatever their length", () => {
  test("three long versions asked about stay through many long changes, each after a send; the rest give way", () => {
    const at = (minutes) => new Date(NOW.getTime() + minutes * 60_000);
    // As long as one answer may be, and each its own words.
    const long = (word) => `${word} `.repeat(Math.floor(WRITTEN_ANSWER_MAX / (word.length + 1)));
    assert.ok(long("tide").length <= WRITTEN_ANSWER_MAX && long("tide").length > WRITTEN_ANSWER_MAX - 10);
    const due = { due: { at: null } };
    let prior = { text: long("before"), boxes: null, words: 1, savedAt: at(0), firstSentAt: at(0), sentAt: at(0), earlierVersions: [] };
    let minute = 1;
    const askedAbout = [];
    // Three asks, each about the long words standing then, each followed by a long change and a send.
    for (const word of ["first", "second", "third"]) {
      askedAbout.push(prior.savedAt);
      const kept = versionsToKeepOf(prior, due, at(minute), askedAbout);
      assert.ok(kept.reasons.includes("asked-again"));
      prior = { ...prior, text: long(word), savedAt: at(minute), sentAt: at(minute + 1), earlierVersions: kept.list };
      minute += 2;
    }
    // Fourteen more long changes, each after a send, so each keeps the version it replaces.
    for (let change = 0; change < 14; change += 1) {
      const kept = versionsToKeepOf(prior, due, at(minute), askedAbout);
      assert.ok(kept.reasons.includes("sent"));
      prior = { ...prior, text: long(`later${change}`), savedAt: at(minute), sentAt: at(minute + 1), earlierVersions: kept.list };
      minute += 2;
    }
    for (const mark of askedAbout) assert.ok(prior.earlierVersions.some((version) => version.savedAt.getTime() === mark.getTime()), `the version asked about at ${mark.toISOString()} gave way`);
    assert.ok(prior.earlierVersions.length <= versions.MAX_EARLIER_VERSIONS);
    // The rest gave way: beside the three asked about, only the version just replaced is left.
    const rest = prior.earlierVersions.filter((version) => !askedAbout.some((mark) => mark.getTime() === version.savedAt.getTime()));
    assert.deepEqual(rest.map((version) => version.text.split(" ")[0]), ["later12"]);
    // Over the bound by at most that one version, so the row stays far inside a document's size.
    const chars = prior.earlierVersions.reduce((sum, version) => sum + version.text.length, 0);
    assert.ok(chars > versions.MAX_EARLIER_VERSION_CHARS && chars <= 4 * WRITTEN_ANSWER_MAX, `${chars} characters kept`);
  });

  test("a version asked about is never dropped by the count either", () => {
    const at = (minutes) => new Date(NOW.getTime() + minutes * 60_000);
    const version = (n, reasons) => ({ text: `Version ${n}`, boxes: null, words: 2, savedAt: at(n), replacedAt: at(n), sentAt: null, reasons });
    // Twelve kept, the oldest asked about; one more.
    const full = [version(0, ["sent", "asked-again"]), ...Array.from({ length: versions.MAX_EARLIER_VERSIONS - 1 }, (_, i) => version(i + 1, ["session"]))];
    const kept = versions.withEarlierVersion(full, version(versions.MAX_EARLIER_VERSIONS, ["sent"]));
    assert.equal(kept.length, versions.MAX_EARLIER_VERSIONS);
    assert.equal(kept[0].text, "Version 0", "the version asked about gave way to the count");
    assert.ok(!kept.some((each) => each.text === "Version 1"), "the oldest of the rest gives way");
    // Named by an ask's mark alone, the same.
    const marked = versions.withEarlierVersion([version(0, ["sent"]), ...full.slice(1)], version(versions.MAX_EARLIER_VERSIONS, ["sent"]), [at(0)]);
    assert.equal(marked[0].text, "Version 0");
  });
});

/** What a change at `now` keeps, by the rules the save routes ask (`versionOwed`, `withEarlierVersion`). */
function versionsToKeepOf(prior, standing, now, askedAbout) {
  const latest = askedAbout.reduce((top, mark) => (top === null || mark > top ? mark : top), null);
  const reasons = versions.versionOwed({ prior, dueAt: standing.due.at, reviewedSavedAt: null, now, askedSavedAt: latest });
  if (reasons.length === 0) return { list: prior.earlierVersions, reasons };
  return { list: versions.withEarlierVersion(prior.earlierVersions, versions.earlierVersionOf(prior, reasons, now), askedAbout), reasons };
}

// ---------------------------------------------------------------------------
// 5. The guards on the tree
// ---------------------------------------------------------------------------

const ASK_DIR = join(SRC, "lib", "courses", "askAgain");
const ROUTE_FILE = join(SRC, "app", "api", "courses", "runs", "[runId]", "asked-again", "route.ts");
const ACCESS_FILE = join(ASK_DIR, "access.ts");

/** Every module a file imports, by its specifier, values and types alike. */
function importsOf(source) {
  return [...source.matchAll(/(?:\bfrom|^import)\s+"([^"]+)"/gm)].map((match) => match[1]).sort();
}

/** What the one rule of who may ask may read, each with why. */
const ACCESS_IMPORTS = {
  "server-only": "the rule is the server's alone",
  "@/lib/firebase/eligibility": "isNamedWithStanding: a facilitator named on the person's group, asked again with their standing",
  "@/lib/firebase/session": "the session's shape, for the caller",
  "@/lib/firestore/courseGroups": "a group's shape, for its facilitatorUids",
  "../writtenAnswers/access": "facilitatesOnRun and readsFacilitatorsOwnWork (a facilitator's own work is the lead's and admins'), and the gate's facts: the lead's and admins' and the person's seat",
  "./model": "the three parts an ask is signed as",
};

/** What the team keeps that the person's card may never be built from. */
const TEAM_ONLY = [
  /^lib\/courses\/coursework\/readMarks\.ts$/,
  /\/workRatings\//,
  /claude/i,
  /pangram/i,
  /conduct/i,
  /participantNotes|privateNotes|sessionReport/i,
];

describe("5. the guards on the tree", () => {
  test("the right to ask is checked on the server, by one rule that reads only what it may", () => {
    const source = readFileSync(ACCESS_FILE, "utf8");
    assert.deepEqual(importsOf(source), Object.keys(ACCESS_IMPORTS).sort(), "the rule of who may ask reads something new: say why here, and that it is not a co-facilitator's standing or a reading switch");
    for (const [from, why] of Object.entries(ACCESS_IMPORTS)) assert.ok(why.length > 20, `${from}: say why`);
    const code = stripSource(source, { keepStrings: true });
    assert.match(code, /isNamedWithStanding\(actor, "courseGroups\.facilitatorUids", group\.facilitatorUids\)/);
    for (const widening of [/cofacilitat/i, /coFacilitat/, /readsGroupWork|canRead|readSwitch|groupReaders/]) assert.doesNotMatch(code, widening, String(widening));
    // The route asks the one gate and then the rule, before anything is said about the run.
    const route = stripSource(readFileSync(ROUTE_FILE, "utf8"), { keepStrings: true });
    const gate = route.indexOf("feedbackGate(db, actor, runId, asked.uid)");
    const rule = route.indexOf("mayAskAgain(actor, gate.facts, gate.owner, gate.liveGroups)");
    const kind = route.indexOf("runNamedByIntake(db, runId)");
    assert.ok(gate > 0 && rule > gate && kind > rule, "the route asks the gate, then who may ask, then what kind of course it is");
    // Red: an import of a reading switch is caught.
    assert.notDeepEqual(importsOf(`${source}\nimport { groupReaders } from "../groupReaders/access";\n`), Object.keys(ACCESS_IMPORTS).sort());
  });

  test("nothing the team keeps reaches the person: the card's reader reaches the marks through the one door alone, and no rating, note or reading of anybody's writing", () => {
    const door = join(SRC, "lib", "courses", "coursework", "newVersionRead.ts");
    const entries = [join(ASK_DIR, "own.ts"), join(ASK_DIR, "card.ts"), join(ASK_DIR, "email.ts"), join(SRC, "features", "courses", "askAgain", "AskedAgainCard.tsx")];
    const problems = (overrides = new Map()) => {
      const walked = walkEachFrom(entries, { stopAt: (file) => file === door, overrides });
      assert.deepEqual([...walked.unresolved], [], "the walk could not place an import");
      return entries.flatMap((entry) =>
        [...walked.walks.get(entry).reached.keys()].map((file) => file.slice(SRC.length + 1)).filter((file) => TEAM_ONLY.some((pattern) => pattern.test(file))),
      );
    };
    assert.deepEqual(problems(), [], "a module the person's card is built from reaches something of the team's alone");
    // Red: the store of marks, or the ratings, imported into the card's reader, is caught.
    const own = join(ASK_DIR, "own.ts");
    const source = readFileSync(own, "utf8");
    assert.ok(problems(new Map([[own, `${source}\nimport { markOf } from "../coursework/readMarks";\n`]])).includes("lib/courses/coursework/readMarks.ts"));
    assert.ok(problems(new Map([[own, `${source}\nimport * as ratings from "../workRatings/access";\n`]])).length > 0);
  });

  test("every route that sends a person's piece asks the lock before it stamps the send", () => {
    // Each route that stamps `sentAt` on a person's answer row, with why it sends. A new one is a decision: it asks
    // `ownAskIn` before its first such write, and is listed here.
    const SENDS = {
      "app/api/courses/runs/[runId]/written-answers/[answerId]/send/route.ts": "a written answer's own Send",
      "app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts": "the week's older Submit, which sends every written answer changed since it was sent",
      "app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts": "a task's Finish, which hands the task in",
    };
    const stamps = /\bsentAt:\s*(?:at|now|FieldValue)\b/;
    const problemsOf = (source) => {
      const code = stripSource(source, { keepStrings: true });
      if (!/courseExerciseResponses|exerciseResponseId\(/.test(code) || !stamps.test(code)) return null;
      const lock = code.indexOf("ownAskIn(tx, db,");
      return lock > 0 && lock < code.search(stamps) ? [] : ["stamps a send on an answer row without asking ownAskIn first"];
    };
    const found = new Map();
    for (const file of walkRoutes(join(SRC, "app", "api"))) {
      const problems = problemsOf(readFileSync(file, "utf8"));
      if (problems !== null) found.set(file.slice(SRC.length + 1), problems);
    }
    assert.deepEqual([...found.keys()].sort(), Object.keys(SENDS).sort(), "a route that sends a person's piece is new, or one listed sends no longer: list it here with why");
    for (const [file, problems] of found) assert.deepEqual(problems, [], file);
    for (const [file, why] of Object.entries(SENDS)) assert.ok(why.length > 15, `${file}: say why`);
    // Red: the older Submit without its ask of the lock is caught.
    const submit = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", "submit", "route.ts"), "utf8");
    assert.deepEqual(problemsOf(submit.replace(/ownAskIn\(tx, db,/g, "ownAskOut(tx, db,")), ["stamps a send on an answer row without asking ownAskIn first"]);
  });

  test("every route that writes a person's answer rows asks the lock before its first write, or says why it never writes a piece that can be asked for again", () => {
    // Every `route.ts` that names the answer store and holds a write call. ASKS: it saves, sends, finishes or clears
    // a written answer, a task or a link box, and asks `ownAskIn` before its first write. NEVER: it writes no such
    // row, with why. A new one is a decision, listed here.
    const ASKS = {
      "app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts": "a written answer's save, and emptying it",
      "app/api/courses/runs/[runId]/written-answers/[answerId]/send/route.ts": "a written answer's own Send",
      "app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts": "the week's older Submit, which sends every written answer changed since it was sent",
      "app/api/courses/runs/[runId]/tasks/[taskId]/route.ts": "a task's save of its words or link, and emptying it",
      "app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts": "a task's Finish, which hands the task in",
      "app/api/courses/runs/[runId]/link-boxes/[boxId]/route.ts": "a link box's save, which hands it in, and its clearing",
    };
    const NEVER = {
      "app/api/courses/runs/[runId]/reflections/[promptId]/route.ts": "a reflection's own save: a typed piece, never asked for again",
      "app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts": "a fill-in box's own save: a typed piece, never asked for again",
      "app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route.ts": "the older exercises' submit: finds its exercise in the week's exercises, never a block, so never a piece asked for again",
      "app/api/courses/exercise-responses/[responseId]/review/route.ts": "a staff verdict on an older exercise's answer: a written answer, a task, a link box or a typed box reads there as no row and is refused, and it writes the review's own fields",
      "app/api/courses/runs/[runId]/asked-again/route.ts": "the ask itself: writes the person's week record and the reminder's record, and reads the answer row only",
      "app/api/courses/runs/[runId]/work-read/route.ts": "the read marks: writes the person's week record only, and reads the answer rows",
      "app/api/courses/runs/[runId]/apply-template/route.ts": "a run's weeks from a template: writes week documents and the run, never a person's row",
      "app/api/courses/runs/[runId]/normalise-weeks/route.ts": "renumbering a run's weeks: writes week documents and the run's plan, never a person's row",
      "app/api/courses/groups/[groupId]/weeks/[weekId]/route.ts": "a group's own copy of a week: writes the copy, never a person's row",
      "app/api/courses/groups/[groupId]/exercises/route.ts": "the group's answers read for its facilitators: its only write calls are on maps in memory",
      "app/api/courses/runs/[runId]/my-exercises/route.ts": "the person's own answers read: its only write calls are on maps in memory",
      "app/api/courses/runs/[runId]/overview/route.ts": "the run's overview read: its only write calls are on maps in memory",
    };
    const WRITES = /\.\s*(?:set|update|create|delete)\s*\(/;
    const problemsOf = (source, listedAsAsking) => {
      const code = stripSource(source, { keepStrings: true });
      if (!/courseExerciseResponses|exerciseResponseId\(/.test(code) || !WRITES.test(code)) return null;
      if (!listedAsAsking) return [];
      const lock = code.indexOf("ownAskIn(tx, db,");
      return lock > 0 && lock < code.search(WRITES) ? [] : ["writes before asking ownAskIn, or never asks it"];
    };
    const found = new Map();
    for (const file of walkRoutes(join(SRC, "app", "api"))) {
      const rel = file.slice(SRC.length + 1);
      const problems = problemsOf(readFileSync(file, "utf8"), rel in ASKS);
      if (problems !== null) found.set(rel, problems);
    }
    assert.deepEqual([...found.keys()].sort(), [...Object.keys(ASKS), ...Object.keys(NEVER)].sort(), "a route that writes a person's answer rows is new, or one listed writes them no longer: list it here with why");
    for (const [file, problems] of found) assert.deepEqual(problems, [], file);
    for (const [file, why] of [...Object.entries(ASKS), ...Object.entries(NEVER)]) assert.ok(why.length > 15, `${file}: say why`);
    // Red: the task's save and the link box's save without their ask of the lock are caught.
    for (const parts of [["tasks", "[taskId]"], ["link-boxes", "[boxId]"], ["written-answers", "[answerId]"]]) {
      const source = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", ...parts, "route.ts"), "utf8");
      assert.deepEqual(problemsOf(source.replace(/ownAskIn\(tx, db,/g, "ownAskOut(tx, db,"), true), ["writes before asking ownAskIn, or never asks it"], parts.join("/"));
    }
    // Red: a new route that saves a person's row is found, and is not on either list.
    assert.deepEqual(problemsOf('const ref = db.collection("courseExerciseResponses").doc(id);\nawait ref.set({ linkUrl });\n', false), []);
  });

  test("the course's lead is named to the person in one place, for the card and the email alike", () => {
    // `lead.ts` is the one reader of who leads, so a course with several leads is named in one place: every lead who stands.
    const lead = stripSource(readFileSync(join(ASK_DIR, "lead.ts"), "utf8"), { keepStrings: true });
    assert.match(lead, /readRunLeads\(db, runId\)/);
    assert.doesNotMatch(lead, /\breadRunLead\(/, "lead.ts names one lead");
    for (const name of ["own.ts", "email.ts", "card.ts", "words.ts"]) {
      const code = stripSource(readFileSync(join(ASK_DIR, name), "utf8"), { keepStrings: true });
      assert.doesNotMatch(code, /\b(?:readRunLeads?|programmeLedBy|readNamingProgramme)\b/, `${name} reads who leads itself`);
    }
    for (const name of ["own.ts", "email.ts"]) assert.match(readFileSync(join(ASK_DIR, name), "utf8"), /import \{ leadNameForThePerson \} from "\.\/lead";/, `${name} names the lead some other way`);
  });

  test("it is not a task: nothing that asks, reminds or draws an ask reaches the site's task system", () => {
    const entries = [
      ROUTE_FILE,
      ...readdirSync(ASK_DIR).filter((name) => name.endsWith(".ts")).map((name) => join(ASK_DIR, name)),
    ];
    const walked = walkEachFrom(entries);
    assert.deepEqual([...walked.unresolved], [], "the walk could not place an import");
    const tasks = join(SRC, "lib", "firestore", "tasks.ts");
    for (const entry of entries) {
      assert.ok(!walked.walks.get(entry).reached.has(tasks), `${entry} reaches the site's task system`);
      assert.doesNotMatch(readFileSync(entry, "utf8"), /firestore\/tasks|"tasks"\)/, `${entry} names the task system`);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. The person's card
// ---------------------------------------------------------------------------

const PAGES = {
  week: (await w.loadTs(join("app", "(app)", "learn", "[runId]", "weeks", "[n]", "page.tsx"))).default,
  home: (await w.loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default,
};
const cardModule = await w.loadTs(join("features", "courses", "askAgain", "AskedAgainCard.tsx"));
const runs = await w.loadTs(join("lib", "firestore", "schedulerRuns.ts"));
const reminder = await w.loadTs(join("lib", "courses", "askAgain", "reminder.ts"));

/** The cards the week's page and the course home hand the person, and the cards as HTML. */
async function cardsOf(who, { home = false } = {}) {
  const out = home ? await w.draw(PAGES.home, who, { runId: RUN.agi }) : await w.draw(PAGES.week, who, { runId: RUN.agi, n: "3" });
  const cards = out.element?.props.askedAgain ?? [];
  const html = renderToStaticMarkup(createElement(cardModule.default, { cards }));
  return { cards, html, text: html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ") };
}

/**
 * Where any of `uids` stands as a word in a string anywhere inside `value` (a page's props, elements and their props
 * included, or a route's answer), as dotted paths. Functions are code, not data, and are passed over.
 */
function idsIn(value, uids, path = "", seen = new WeakSet()) {
  if (typeof value === "string") return uids.some((uid) => new RegExp(`\\b${uid}\\b`).test(value)) ? [path.slice(1)] : [];
  if (value === null || typeof value !== "object" || seen.has(value)) return [];
  seen.add(value);
  return Object.entries(value).flatMap(([key, each]) => idsIn(each, uids, `${path}.${key}`, seen));
}

/** The reminders' job, as having run in the scheduler's last tick. */
function remindersRan() {
  const id = runs.tickReceiptId(runs.tickBucketKey(new Date()), 0);
  w.world.db.seed(`schedulerRuns/${id}`, { bucket: runs.tickBucketKey(new Date()), depth: 0, trigger: "scheduler", jobs: [{ id: reminder.ASKED_AGAIN_REMINDERS_JOB_ID, processed: 0, hasMore: false, durationMs: 1, error: null, skipped: null }] });
}

describe("6. the person's card, first on the week's page and the course home", () => {
  test("asked: who asked and as what, why, what is wanted, the day, and the earlier answer; nothing of the team's", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    const { cards, text, html } = await cardsOf("chloe");
    assert.equal(cards.length, 1);
    const [card] = cards;
    assert.equal(card.state, "asked");
    assert.equal(card.title, "Your written answer");
    assert.equal(card.badge, "Asked again");
    const rahul = w.world.db.read("users/rahul").profile.preferredName;
    assert.equal(card.asked.line, `${rahul}, your group’s facilitator, asked you on Tue 17 Nov to write this again, because it doesn’t show you’ve done the readings.`);
    assert.equal(card.asked.wanted, askBody("chloe").wanted);
    assert.equal(card.asked.byDay, "New version by Fri 20 Nov");
    assert.equal(card.asked.earlier.text, "The top lock, since the boats queue there.");
    assert.equal(card.asked.earlier.when, "Sent Mon 16 Nov, 9am. It’s kept.");
    assert.equal(card.asked.certificateLine, null);
    assert.equal(card.asked.reminder, null, "the reminder line is drawn while the job is switched off");
    assert.equal(card.asked.notSure.label, "Ask the team");
    assert.match(card.asked.write.href, /^\/learn\/[^/]+\/weeks\/3#block-k3-p4$/);
    assert.equal(card.asked.whoCanSee, `Only you, your group’s facilitators, ${leadFirst()} and NAISI’s admins can see this.`);
    assert.ok(text.includes(card.asked.whoCanSee));
    for (const key of ["version", "byUid", "teamRead", "aboutSavedAt", "pointOuts"]) assert.ok(!JSON.stringify(cards).includes(`"${key}":`), `the card carries ${key}`);
    for (const secret of ["rahul", "teamRead", "byUid", "pointOut"]) assert.ok(!JSON.stringify(cards).includes(`"${secret}"`) && !html.includes(secret), `the card names ${secret}`);
    // The course home has it first among the week's work too.
    assert.equal((await cardsOf("chloe", { home: true })).cards[0].state, "asked");
    // Nobody else's pages carry it.
    assert.deepEqual((await cardsOf("farah")).cards, []);
  });

  test("a facilitator's own work: the card names only the lead and the admins as its readers", async () => {
    // Tom facilitates another group and holds a place in this one; Rahul facilitates this one. Both are the lead's and admins'.
    assert.equal((await askAs("claudia", askBody("tom"))).status, 200);
    assert.equal((await askAs("zach", askBody("rahul"))).status, 200);
    for (const who of ["tom", "rahul"]) {
      const [card] = (await cardsOf(who)).cards;
      assert.equal(card.asked.whoCanSee, `Only you, ${leadFirst()} and NAISI’s admins can see this.`, who);
    }
    // A participant's card in the same world is as approved.
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    assert.equal((await cardsOf("chloe")).cards[0].asked.whoCanSee, `Only you, your group’s facilitators, ${leadFirst()} and NAISI’s admins can see this.`);
  });

  test("with a co-lead who stands, the card names every lead, the lead first; one below the lead's bar is not named", async () => {
    coLeads("tess", "farah");
    assert.equal((await askAs("claudia", askBody("tom"))).status, 200);
    assert.equal((await cardsOf("tom")).cards[0].asked.whoCanSee, `Only you, ${leadFirst()}, ${firstOf("tess")} and NAISI’s admins can see this.`);
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    assert.equal((await cardsOf("chloe")).cards[0].asked.whoCanSee, `Only you, your group’s facilitators, ${leadFirst()}, ${firstOf("tess")} and NAISI’s admins can see this.`);
  });

  test("a co-lead who facilitates, asked for their own work, reads you and not their own name, on the card and in the email", async () => {
    // Two leads: Claudia, and Rahul, who facilitates this group and is named a co-lead with the lead's standing.
    w.world.db.poke("users/rahul", { role: "committee", suRecognised: true });
    coLeads("rahul");
    w.world.mail.length = 0;
    assert.equal((await askAs("claudia", askBody("rahul"))).status, 200);
    const line = `Only you, ${leadFirst()} and NAISI’s admins can see this.`;
    assert.equal((await cardsOf("rahul")).cards[0].asked.whoCanSee, line, "the card names the other lead after you, never the reader again");
    assert.equal(w.world.mail.length, 1);
    const html = renderToStaticMarkup(w.world.mail[0].react);
    assert.ok(html.includes(`Your earlier version is kept. ${line}`), html);
    // Somebody who is not one of the leads still reads both.
    assert.equal((await askAs("claudia", askBody("tom"))).status, 200);
    assert.equal((await cardsOf("tom")).cards[0].asked.whoCanSee, `Only you, ${leadFirst()}, ${firstOf("rahul")} and NAISI’s admins can see this.`);
  });

  test("a lead's id stays on the server: the pages hand the card first names alone, and the ask route's answer names no lead", async () => {
    // Three leads: Claudia; Rahul, who facilitates this group; and Tess, who leads another course and is nothing else on
    // this one, so her id could reach a page or an answer only through the read of who leads.
    w.world.db.poke("users/rahul", { role: "committee", suRecognised: true });
    coLeads("rahul", "tess");
    const asked = [
      ["claudia", "rahul"],
      ["claudia", "tom"],
      ["rahul", "chloe"],
    ];
    for (const [asker, who] of asked) {
      const answer = await askAs(asker, askBody(who));
      assert.equal(answer.status, 200, who);
      assert.deepEqual(idsIn(answer.body, ["tess"]), [], `the answer to ${asker} carries a lead's id`);
    }
    const drawn = [
      ["rahul", false],
      ["tom", false],
      ["chloe", false],
      ["chloe", true],
    ];
    for (const [who, home] of drawn) {
      const out = home ? await w.draw(PAGES.home, who, { runId: RUN.agi }) : await w.draw(PAGES.week, who, { runId: RUN.agi, n: "3" });
      const cards = out.element?.props.askedAgain ?? [];
      assert.equal(cards.length, 1, who);
      assert.ok(cards[0].asked.whoCanSee.includes(firstOf("tess")), `${who}'s card is not told of every lead`);
      assert.deepEqual(idsIn(out.element.props, ["tess"]), [], `${who}'s page hands a client component a lead's id`);
      // The card itself carries no lead's id at all, the reader's own aside (a co-lead reads their own card).
      assert.deepEqual(idsIn(cards, ["claudia", "rahul", "tess"].filter((uid) => uid !== who)), [], `${who}'s card carries a lead's id`);
    }
    // Red: the walk finds an id wherever it stands.
    assert.deepEqual(idsIn({ a: [{ b: "tess" }], c: "/x/tess/y", d: "Tess" }, ["tess"]), ["a.0.b", "c"]);
  });

  test("the reminder line is drawn only while the reminders' job runs, and a reminder is still to come", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    remindersRan();
    assert.equal((await cardsOf("chloe")).cards[0].asked.reminder, "We’ll remind you once, the day before.");
    assert.equal((await askAs("rahul", askBody("chloe", "k3-tk", { wantedBy: "2026-11-18" }))).status, 200);
    const task = (await cardsOf("chloe")).cards.find((card) => card.pieceId === "k3-tk");
    assert.equal(task.asked.reminder, null, "wanted by tomorrow: no reminder will come");
    // A link handed in is drawn as words, never as a link.
    assert.equal(task.title, "Your task: Find a lock keeper");
    assert.equal(task.asked.earlier.link, "https://example.com/log");
    assert.ok(!(await cardsOf("chloe")).html.includes('href="https://example.com/log"'));
  });

  test("a new version in, then read: the week's page says who read it and when; the course home drops it", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    later(10);
    assert.equal((await save("chloe", "The top lock, because the readings say queues cost the most.")).status, 200);
    later(1);
    assert.equal((await send("chloe")).status, 200);
    const sentOn = new Date();
    const waiting = (await cardsOf("chloe")).cards[0];
    assert.equal(waiting.state, "new-version");
    assert.equal(waiting.newVersion.heading, "New version sent, waiting to be read");
    assert.equal(waiting.newVersion.change, "You can change it until somebody reads it.");
    assert.ok(waiting.newVersion.sent.startsWith("Sent Tue 17 Nov,"), waiting.newVersion.sent);
    assert.ok(sentOn);
    later(30);
    assert.equal((await markRead("sofia", "chloe", ["k3-wa"])).status, 200);
    const read = (await cardsOf("chloe")).cards[0];
    assert.equal(read.state, "read");
    assert.equal(read.read.heading, "Read: thank you");
    assert.equal(read.read.line, `${w.world.db.read("users/sofia").profile.preferredName} read your new version on Tue 17 Nov, and there’s nothing more to do.`);
    assert.equal(read.read.both.earlier.text, "The top lock, since the boats queue there.");
    assert.equal(read.read.both.latest.text, "The top lock, because the readings say queues cost the most.");
    assert.deepEqual((await cardsOf("chloe", { home: true })).cards, [], "a piece read is gone from the course home");
  });

  test("an asker whose account is gone is named as somebody on the team", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    w.world.db.seed("users/rahul", {});
    const card = (await cardsOf("chloe")).cards[0];
    assert.ok(card.asked.line.startsWith("Somebody on the team asked you on Tue 17 Nov"), card.asked.line);
    assert.equal(card.asked.wantedHeading, "What the team would like to see");
  });

  test("a course of a combined form: no card, and its pages are handed nothing new", async () => {
    w.reset(combinedSeed());
    const week = await w.draw(PAGES.week, "chloe", { runId: RUN.agi, n: "3" });
    assert.ok(!("askedAgain" in (week.element?.props ?? {})));
    const home = await w.draw(PAGES.home, "chloe", { runId: RUN.agi });
    assert.ok(!("askedAgain" in (home.element?.props ?? {})));
  });
});

// ---------------------------------------------------------------------------
// 6b. Read before the session: the session's start lifts nothing
// ---------------------------------------------------------------------------

const readMarks = await w.loadTs(join("lib", "courses", "coursework", "readMarks.ts"));
const pieceState = await w.loadTs(join("lib", "courses", "coursework", "pieceState.ts"));
const ownWeek = await w.loadTs(join("lib", "courses", "weekWork", "own.ts"));
const sessionDue = await w.loadTs(join("lib", "courses", "weekWork", "sessionDue.ts"));
const groupStore = await w.loadTs(join("lib", "firestore", "courseGroups.ts"));
const seatStore = await w.loadTs(join("lib", "firestore", "courseEnrolments.ts"));

/** When somebody's session for week 3 starts, worked out as their own routes work it out (`ownSessionSource`, `weekDueOf`). */
async function sessionStartOf(uid) {
  const db = w.world.courseDb;
  const runDoc = await ownWeek.readRunForWork(db, RUN.agi);
  const groups = (await db.collection("courseGroups").where("runId", "==", RUN.agi).get()).docs
    .map((doc) => groupStore.normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => !group.archived);
  const seat = await db.collection("courseEnrolments").doc(`${RUN.agi}__${uid}`).get();
  const place = seat.exists ? seatStore.normalizeCourseEnrolment(seat.id, seat.data() ?? {}) : null;
  return sessionDue.weekDueOf(ownWeek.ownSessionSource(runDoc, groups, uid, place), 3).at;
}

/** Where each piece stands for the team reading it, by the one builder, with the team's marks and (unless told not to) the asks. */
function teamStates(uid, ids, dueAt, { asks = true } = {}) {
  const stored = record(uid);
  const pieces = pieceFacts.weekPiecesOf(weekThree()).filter((piece) => ids.includes(piece.id));
  const rows = new Map(pieces.map((piece) => [piece.id, w.world.db.read(row(uid, piece.id)) ?? null]));
  const built = pieceFacts.pieceFactsOf({
    pieces,
    rows,
    owner: { runId: RUN.agi, uid },
    dueAt,
    now: new Date(),
    marks: readMarks.pieceMarksOf(readMarks.readMarksOf(stored)),
    ...(asks ? { asks: model.asksFactsOf(model.readAsks(stored)) } : {}),
    boxesRead: true,
  });
  return Object.fromEntries(built.map((piece) => [piece.id, pieceState.readingStateOf(piece.piece, piece.ask)]));
}

describe("6b. read before the session, with words typed after the send and never sent", () => {
  test("the session's start lifts no lock, turns no card back and reads as no change; the words stay on the person's own row, unsent", async () => {
    const pieces = ["k3-wa", "k3-tk", "k3-lb"];
    for (const itemId of pieces) assert.equal((await askAs("rahul", askBody("chloe", itemId))).status, 200, itemId);
    const task = (linkUrl) => w.call("chloe", R.task.PUT, { runId: RUN.agi, taskId: "k3-tk" }, { body: { weekId: "w03", linkUrl }, course: true });
    const finish = () => w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: "k3-tk" }, { body: { weekId: "w03" }, course: true });
    const link = (linkUrl) => w.call("chloe", R.link.PUT, { runId: RUN.agi, boxId: "k3-lb" }, { body: { weekId: "w03", linkUrl }, course: true });
    later(10);
    const sentWords = "The top lock, for the queue the readings measure.";
    assert.equal((await save("chloe", sentWords)).status, 200);
    later(1);
    assert.equal((await send("chloe")).status, 200);
    assert.equal((await task("https://example.com/keeper-log")).status, 200);
    later(1);
    assert.equal((await finish()).status, 200);
    assert.equal((await link("https://example.com/new-sketch")).status, 200);
    // Typed after the Send and never sent, as the box invites until somebody reads it.
    later(10);
    const unsent = "Words typed after the send that nobody was sent.";
    assert.equal((await save("chloe", unsent)).status, 200);
    // A note that reached the task's row after its Finish, so a Finish would write (a Finish of nothing new writes nothing).
    w.world.db.poke(row("chloe", "k3-tk"), { text: "A note for the keeper's log.", updatedAt: new Date(Date.now() - 60_000) });
    later(10);
    const due = await sessionStartOf("chloe");
    assert.ok(due && Date.now() < due.getTime(), "read before the session");
    const read = await markRead("rahul", "chloe", pieces);
    assert.deepEqual([read.status, read.body.notSaved], [200, []]);
    assert.deepEqual(teamStates("chloe", pieces, due), { "k3-wa": "read", "k3-tk": "read", "k3-lb": "read" });

    // The clock moves past the session's start.
    mock.timers.setTime(due.getTime() + 30 * 60_000);
    // Without the asks, the words never sent would be what the team reads now, and the answer would read as changed.
    assert.equal(teamStates("chloe", ["k3-wa"], due, { asks: false })["k3-wa"], "changed", "the clock is not past the session's start");
    // The team's reading does not go back to changed.
    assert.deepEqual(teamStates("chloe", pieces, due), { "k3-wa": "read", "k3-tk": "read", "k3-lb": "read" });

    // Still locked on all five routes and on the week's older Submit, and nothing is written.
    const before = w.everything();
    for (const [name, out] of [
      ["save", await save("chloe", "Something else again.")],
      ["send", await send("chloe")],
      ["submit", await submit("chloe")],
      ["task", await task("https://example.com/another-log")],
      ["finish", await finish()],
      ["link", await link("https://example.com/another-sketch")],
      ["clear", await link("")],
    ]) {
      assert.deepEqual([out.status, out.body], [409, { error: words.READ_SINCE_LOCKED }], name);
    }
    assert.equal(w.everything(), before);

    // The card says read, for each piece, and never "New version sent, waiting to be read".
    const { cards, text } = await cardsOf("chloe");
    assert.deepEqual(cards.map((card) => [card.pieceId, card.state]).sort(), [["k3-lb", "read"], ["k3-tk", "read"], ["k3-wa", "read"]]);
    assert.ok(!text.includes("New version sent, waiting to be read"));
    // Its new version is the words sent, never the words typed since.
    assert.equal(cards.find((card) => card.pieceId === "k3-wa").read.both.latest.text, sentWords);

    // The words never sent stay on the person's own row, where their own box draws them; nothing sent them.
    const stored = w.world.db.read(row("chloe", "k3-wa"));
    assert.equal(stored.text, unsent);
    assert.ok(stored.sentAt.getTime() < stored.updatedAt.getTime(), "the words were sent");

    // The team's routes read the version that was read: marking it again at that version is no change,
    const again = await markRead("rahul", "chloe", ["k3-wa"]);
    assert.deepEqual([again.status, again.body.notSaved], [200, []]);
    // and a further ask is about the version that was read, never the words not sent.
    later(1);
    assert.equal((await askAs("rahul", askBody("chloe", "k3-wa", { why: "other" }))).status, 200);
    const asked = model.readAsks(record("chloe")).get("k3-wa").at(-1);
    const sentVersion = stored.earlierVersions.find((version) => version.sentAt && version.sentAt.getTime() === stored.sentAt.getTime());
    assert.ok(sentVersion, "the version sent is kept");
    assert.equal(asked.aboutSavedAt.getTime(), sentVersion.savedAt.getTime());
    const answerCard = (await cardsOf("chloe")).cards.find((card) => card.pieceId === "k3-wa");
    assert.equal(answerCard.state, "asked");
    assert.equal(answerCard.asked.earlier.text, sentWords);
  });
});

describe("6c. Undo of the mark of read on a piece asked for again", () => {
  test("only the reader who marked it last may undo; their Undo lifts the lock everywhere and turns the card back, and the asks and the kept version stay", async () => {
    // A DECISION, not an accident: one mark is kept a piece, so the latest marker's Undo reopens a piece an earlier reader also read.
    const pieces = ["k3-wa", "k3-tk", "k3-lb"];
    for (const itemId of pieces) assert.equal((await askAs("rahul", askBody("chloe", itemId))).status, 200, itemId);
    const task = (linkUrl) => w.call("chloe", R.task.PUT, { runId: RUN.agi, taskId: "k3-tk" }, { body: { weekId: "w03", linkUrl }, course: true });
    const finish = () => w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: "k3-tk" }, { body: { weekId: "w03" }, course: true });
    const link = (linkUrl) => w.call("chloe", R.link.PUT, { runId: RUN.agi, boxId: "k3-lb" }, { body: { weekId: "w03", linkUrl }, course: true });
    const undo = (who, ids) => w.call(who, R.read.POST, { runId: RUN.agi }, { body: { uid: "chloe", weekId: "w03", unread: ids }, course: true });
    later(10);
    assert.equal((await save("chloe", "The top lock, where the queue is longest at dusk.")).status, 200);
    later(1);
    assert.equal((await send("chloe")).status, 200);
    assert.equal((await task("https://example.com/keeper-diary")).status, 200);
    later(1);
    assert.equal((await finish()).status, 200);
    assert.equal((await link("https://example.com/lock-drawing")).status, 200);
    // Read by one facilitator, then by the other: the team keeps one mark a piece, the latest.
    later(10);
    assert.equal((await markRead("sofia", "chloe", pieces)).status, 200);
    later(5);
    assert.equal((await markRead("rahul", "chloe", pieces)).status, 200);
    for (const id of pieces) assert.equal(record("chloe").teamRead[id].byUid, "rahul", id);
    assert.deepEqual([(await save("chloe", "Not yet.")).status], [409]);
    const asksBefore = JSON.stringify(Object.fromEntries([...model.readAsks(record("chloe"))].map(([id, list]) => [id, list.map((ask) => ask.id)])));

    // The earlier reader's Undo takes off nothing: their mark is no longer the one kept.
    later(1);
    const before = w.everything();
    assert.equal((await undo("sofia", pieces)).status, 200);
    assert.equal(w.everything(), before);
    assert.equal((await save("chloe", "Still not yet.")).status, 409);

    // The latest reader's Undo takes the mark off, and with it the lock.
    later(1);
    assert.equal((await undo("rahul", pieces)).status, 200);
    for (const id of pieces) assert.ok(!(id in (record("chloe").teamRead ?? {})), id);
    // The card goes back to waiting to be read, on the week's page and the course home.
    const { cards } = await cardsOf("chloe");
    assert.deepEqual(cards.map((card) => [card.pieceId, card.state]).sort(), [["k3-lb", "new-version"], ["k3-tk", "new-version"], ["k3-wa", "new-version"]]);
    for (const card of cards) assert.equal(card.newVersion.heading, "New version sent, waiting to be read");
    assert.equal((await cardsOf("chloe", { home: true })).cards.length, 3);
    // The asks and the version kept because it was asked about stay.
    assert.equal(JSON.stringify(Object.fromEntries([...model.readAsks(record("chloe"))].map(([id, list]) => [id, list.map((ask) => ask.id)]))), asksBefore);
    assert.ok(w.world.db.read(row("chloe", "k3-wa")).earlierVersions.some((version) => version.savedAt.getTime() === SENT.getTime() && version.reasons.includes("asked-again")));

    // The lock is lifted on all five routes and the week's older Submit.
    later(1);
    for (const [name, out] of [
      ["save", await save("chloe", "The top lock, where the queue is longest at dusk, and in rain.")],
      ["submit", await submit("chloe")],
      ["save again", await save("chloe", "The top lock, where boats queue at dusk.")],
      ["send", await send("chloe")],
      ["task", await task("https://example.com/keeper-diary-two")],
      ["finish", await finish()],
      ["link", await link("https://example.com/lock-drawing-two")],
      ["clear", await link("")],
    ]) {
      assert.equal(out.status, 200, `${name}: ${JSON.stringify(out.body)}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 6d. A task asked for again is finished again from its own card
// ---------------------------------------------------------------------------

/** Week 3 with a task of each way a task is closed in its fourth part: a tick alone, a link (the week's own), a short answer. */
function weekThreeWithTasks() {
  const week = weekThree();
  const part = week.blocks.find((block) => block.id === "k3-p4");
  part.blocks.push(
    { id: "k3-tt", type: "task", title: "Walk the towpath", what: [p(run("Walk from one lock to the next, then finish this."))], closes: "tick", linkLabel: "", question: "", answerWords: null, driveOnly: false, minutes: null },
    { id: "k3-ta", type: "task", title: "Ask a boater", what: [p(run("Ask somebody on a boat which lock they like least."))], closes: "answer", linkLabel: "", question: "What did they say?", answerWords: null, driveOnly: false, minutes: null },
  );
  return week;
}

/** Chloe's three tasks, each finished once on Monday as its own card finishes one. */
function withTasks(seed) {
  seed[`courseRuns/${RUN.agi}/weeks/w03`] = weekThreeWithTasks();
  seed[row("chloe", "k3-tt")] = base("chloe", "k3-tt", "task", { responseType: "text", firstSentAt: SENT, sentAt: SENT });
  seed[row("chloe", "k3-ta")] = base("chloe", "k3-ta", "task", { responseType: "text", text: "The one by the mill, because it sticks.", linkUrl: "", firstSentAt: SENT, sentAt: SENT });
  return seed;
}

const TASKS = [
  ["k3-tt", "a task closed by a tick alone"],
  ["k3-tk", "a task closed by a link"],
  ["k3-ta", "a task closed by a short answer"],
];

/** Each piece's version as a staff page drawn now would send it, from the week with every task. */
function taskVersion(uid, id) {
  const pieces = pieceFacts.weekPiecesOf(weekThreeWithTasks()).filter((piece) => piece.id === id);
  const built = pieceFacts.pieceFactsOf({ pieces, rows: new Map([[id, w.world.db.read(row(uid, id)) ?? null]]), owner: { runId: RUN.agi, uid }, dueAt: null, now: new Date(), boxesRead: true });
  return built[0].version;
}

/** Where the piece stands for the team, by the one builder the staff pages ask, with their marks and the asks. */
function taskState(uid, id) {
  const stored = record(uid);
  const pieces = pieceFacts.weekPiecesOf(weekThreeWithTasks()).filter((piece) => piece.id === id);
  const [built] = pieceFacts.pieceFactsOf({
    pieces,
    rows: new Map([[id, w.world.db.read(row(uid, id)) ?? null]]),
    owner: { runId: RUN.agi, uid },
    dueAt: null,
    now: new Date(),
    marks: readMarks.pieceMarksOf(readMarks.readMarksOf(stored)),
    asks: model.asksFactsOf(model.readAsks(stored)),
    boxesRead: true,
  });
  return pieceState.readingStateOf(built.piece, built.ask);
}

/** The task's own card, drawn as the person's week page draws it, and pressed by the handlers it attaches. */
const TASK_HAND = "__askAgainTaskHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const SHEETS = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) SHEETS.add(specifier);
const taskHand = createLoader({ stubs: new Map([["react", stubSource(TASK_HAND)], ...[...SHEETS].map((specifier) => [specifier, CLASS_NAMES])]) });
const Hand = {
  TaskCard: (await taskHand.loadTs(join("features", "courses", "weekBlocks", "TaskCard.tsx"))).default,
  writes: await taskHand.loadTs(join("features", "courses", "memberWrites.tsx")),
  box: await taskHand.loadTs(join("features", "courses", "weekBlocks", "boxWrites.ts")),
};
const handInWords = await w.loadTs(join("lib", "courses", "handIns", "words.ts"));
const handInModel = await w.loadTs(join("lib", "courses", "handIns", "model.ts"));
const londonLabels = await w.loadTs(join("lib", "courses", "londonLabels.ts"));
const myExercises = await w.courseRoute("runs", "[runId]", "my-exercises");

/** What the person's own week page hands the task's card: their row, and what their own reader of their asks says of the task. */
async function pageFactsFor(who, id) {
  const { cards } = await cardsOf(who);
  const mine = await w.call(who, myExercises.GET, { runId: RUN.agi }, { course: true, query: "?week=3" });
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  const view = cards.find((card) => card.pieceId === id) ?? null;
  return {
    row: mine.body.responses.find((response) => response.exerciseId === id) ?? null,
    asked: view?.task ?? null,
    readOnly: view?.state === "read",
  };
}

/** The props the week page draws a task's card with, for somebody taking part whose week takes work. */
function cardProps(id, facts) {
  const block = weekThreeWithTasks().blocks.flatMap((block) => (block.type === "part" ? block.blocks : [block])).find((block) => block.id === id);
  return {
    block,
    runId: RUN.agi,
    weekId: "w03",
    row: facts.row,
    loaded: true,
    ownBox: true,
    canWrite: !facts.readOnly,
    openFor: [],
    readers: "",
    due: { at: null, by: "no-group" },
    now: new Date(),
    onSaved() {},
    wordRule: "intake",
    asked: facts.asked,
  };
}

/** The task's card drawn by hand inside the person's live writes; `held.props` is what the page hands it, drawn again on `settle()`. */
async function drawTaskCard(who, id) {
  const held = { props: cardProps(id, await pageFactsFor(who, id)) };
  const writes = { keeps: true, putTask: Hand.box.putTask, finishTask: Hand.box.finishTask };
  const Page = () => createElement(Hand.writes.MemberWritesProvider, { writes }, createElement(Hand.TaskCard, held.props));
  const r = makeHandRenderer(TASK_HAND);
  await r.mount(createElement(Page));
  /** The page drawn again with what it hands the card now (its row and its asks, read again). */
  const redraw = async () => {
    held.props = cardProps(id, await pageFactsFor(who, id));
    await r.settle();
  };
  return { r, redraw };
}

const wordsIn = (node) => (typeof node === "string" ? node : (node.children ?? []).map(wordsIn).join(" "));
const finishButtons = (r) => r.elements().filter((el) => el.type === "button" && wordsIn(el).trim() === handInWords.FINISH_THE_TASK);
const finishedOn = (at) => handInWords.finishedOnWords(londonLabels.londonDayLabel(at));
/** Presses the button by the handler it attaches, and lets the page take what its request answered. */
async function press(r, button) {
  button.props.onClick({ stopPropagation() {}, preventDefault() {} });
  await Promise.all([...inFlight]);
  await r.settle();
}
const inFlight = new Set();
/** Every body a card's Finish sent, in order. */
const finishBodies = [];

/**
 * THE WEEK'S OWN PAGE, drawn with no browser: the server page's props handed
 * to the real `WeekView`, whose reads go to the real routes as the person
 * (the fetch stand-in below) and whose copy of the week is read from the
 * world. So the ask reaches the task's card through the page's own tree:
 * `WeekView`, `BlockWeek` and the card, every prop on the way.
 */
const PAGE_BROWSER = "__askAgainPageBrowser";
globalThis[PAGE_BROWSER] = { h: createElement, read: (path) => w.world.db.read(path) ?? null, uid: "chloe" };
const FIRESTORE_WRITES = ["setDoc", "updateDoc", "addDoc", "deleteDoc", "writeBatch", "runTransaction", "getDocs", "getDocFromServer", "arrayUnion", "arrayRemove", "increment", "deleteField", "documentId", "orderBy", "limit", "startAfter", "endBefore", "getCountFromServer"];
const pageHand = createLoader({
  stubs: new Map([
    ["react", stubSource(TASK_HAND)],
    ["next/link", `export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.${PAGE_BROWSER}.h("a", { href, ...rest }, children); }`],
    [
      "next/navigation",
      "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} }; }\n" +
        "export function usePathname() { return '/learn'; }\nexport function useSearchParams() { return new URLSearchParams(); }",
    ],
    ["@/components/motion/PageEnter", `export default function PageEnter({ className, children }) { return globalThis.${PAGE_BROWSER}.h("div", { className }, children); }`],
    ["@/lib/firebase/client", "export function getClientDb() { return {}; }"],
    [
      "firebase/firestore",
      [
        "export function doc(_db, ...segments) { return { path: segments.join('/'), id: segments[segments.length - 1] }; }",
        `export async function getDoc(ref) { const data = globalThis.${PAGE_BROWSER}.read(ref.path); return { id: ref.id, exists: () => data !== null, data: () => data ?? undefined }; }`,
        "export function collection() { return {}; }",
        "export function query() { return {}; }",
        "export function where() { return {}; }",
        // The person's ticks: none, at once; the tests here read no tick.
        "export function onSnapshot(_query, next) { next({ docs: [] }); return () => {}; }",
        "export function serverTimestamp() { return null; }",
        "export class Timestamp {}",
        ...FIRESTORE_WRITES.map((name) => `export function ${name}() { throw new Error("the week's page called ${name}"); }`),
      ].join("\n"),
    ],
    ["@/auth/AuthProvider", `export function useAuth() { return { user: { uid: globalThis.${PAGE_BROWSER}.uid }, loading: false }; }\nexport function AuthProvider({ children }) { return children; }`],
    ...[...SHEETS].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const WeekViewHand = (await pageHand.loadTs(join("features", "courses", "WeekView.tsx"))).default;
/** The reads the week's page makes, answered by the real routes as the person. */
const PAGE_ROUTES = {
  overview: await w.courseRoute("runs", "[runId]", "overview"),
  "my-exercises": myExercises,
  comments: await w.courseRoute("runs", "[runId]", "comments"),
  "sync-tasks": await w.courseRoute("runs", "[runId]", "sync-tasks"),
};
/** What the overview answers, as the page reads it; a test may hand the page the answer of a state the world cannot reach by itself. */
const pageAnswers = { overview: (body) => body };

/** Lets every request the page made answer, and the page draw again, until nothing is waiting. */
async function settled(r) {
  for (let round = 0; round < 10; round += 1) {
    await r.settle();
    if (inFlight.size === 0) return;
    await Promise.all([...inFlight]);
  }
  throw new Error("the week's page kept asking");
}

/** The person's week 3, drawn as their own week's page draws it: the server page's props, then the page itself. */
async function drawWeekPage(who) {
  const out = await w.draw(PAGES.week, who, { runId: RUN.agi, n: "3" });
  assert.ok(out.element?.props?.askedAgain, `the week's page drew no week: ${JSON.stringify(out.element?.props ?? null)}`);
  const r = makeHandRenderer(TASK_HAND);
  await r.mount(createElement(WeekViewHand, out.element.props));
  await settled(r);
  return { r, props: out.element.props };
}

/** Every element under one drawn element, depth first. */
const under = (node) => (typeof node === "string" ? [] : [node, ...(node.children ?? []).flatMap(under)]);
/** The task's own card on the drawn page, by its title: its Finish buttons and its words. */
function taskCardOn(r, title) {
  const cards = r.elements().filter((el) => el.type === "section" && under(el).some((child) => child.type === "h4" && wordsIn(child).trim() === title));
  const card = cards[cards.length - 1];
  assert.ok(card, `no card for ${title}`);
  return { buttons: under(card).filter((el) => el.type === "button" && wordsIn(el).trim() === handInWords.FINISH_THE_TASK), text: wordsIn(card).replace(/\s+/g, " ") };
}
const TITLES = { "k3-tt": "Walk the towpath", "k3-tk": "Find a lock keeper", "k3-ta": "Ask a boater" };

const workLog = (uid, itemId) =>
  w.world.db
    .paths()
    .filter((path) => path.startsWith("courseWorkLog/"))
    .map((path) => w.world.db.read(path))
    .filter((entry) => entry.uid === uid && entry.itemId === itemId);

describe("6d. a task asked for again is finished again from its own card, whatever finishes it", () => {
  const kept = {};
  beforeAll(() => {
    for (const name of ["window", "document", "fetch"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    const none = () => {};
    const storage = { getItem: () => null, setItem: none, removeItem: none };
    Object.defineProperty(globalThis, "window", {
      value: { addEventListener: none, removeEventListener: none, setTimeout, clearTimeout, sessionStorage: storage, localStorage: storage, requestAnimationFrame: (fn) => setTimeout(fn, 0), cancelAnimationFrame: clearTimeout },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "document", { value: { visibilityState: "visible", addEventListener: none, removeEventListener: none, getElementById: () => null }, configurable: true, writable: true });
    // The card's requests, and the week's page's reads, reach the real routes, as the person.
    globalThis.fetch = (url, init = {}) => {
      const [path, search = ""] = String(url).split("?");
      const method = init.method ?? "GET";
      const finish = /^\/api\/courses\/runs\/([^/]+)\/tasks\/([^/]+)\/finish$/.exec(path);
      const save = /^\/api\/courses\/runs\/([^/]+)\/tasks\/([^/]+)$/.exec(path);
      const read = /^\/api\/courses\/runs\/([^/]+)\/(overview|my-exercises|comments|sync-tasks)$/.exec(path);
      const [handler, params] =
        finish && method === "POST"
          ? [R.finish.POST, { runId: decodeURIComponent(finish[1]), taskId: decodeURIComponent(finish[2]) }]
          : save && method === "PUT"
            ? [R.task.PUT, { runId: decodeURIComponent(save[1]), taskId: decodeURIComponent(save[2]) }]
            : read && PAGE_ROUTES[read[2]][method]
              ? [PAGE_ROUTES[read[2]][method], { runId: decodeURIComponent(read[1]) }]
              : [null, null];
      if (!handler) throw new Error(`the page asked for ${method} ${path}`);
      const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
      if (finish) finishBodies.push(body);
      const answered = w
        .call("chloe", handler, params, { ...(body !== undefined ? { body } : {}), course: true, ...(search ? { query: `?${search}` } : {}) })
        .then((answer) => {
          const out = read?.[2] === "overview" && answer.status === 200 ? pageAnswers.overview(answer.body) : answer.body;
          return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, json: async () => out };
        });
      inFlight.add(answered);
      void answered.finally(() => inFlight.delete(answered));
      return answered;
    };
  });
  afterAll(() => {
    for (const name of ["window", "document", "fetch"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  });
  beforeEach(() => {
    w.reset(withTasks(intakeSeed()));
    finishBodies.length = 0;
    pageAnswers.overview = (body) => body;
  });

  // CHANGED ON PURPOSE (the owner, 2 Jan 2027): a task closed by a short answer alone is handed in again only once
  // its answer has changed, so it has a test of its own below; the tick and the link are exactly as they were.
  for (const [id, kind] of TASKS.filter(([each]) => each !== "k3-ta")) {
    test(`${kind}: asked for again, its card offers Finish as before a first finish; the press hands it in again, with no edit, and it reads asked again no longer`, async () => {
      // Finished once: the card says when, and offers no Finish.
      const first = await drawTaskCard("chloe", id);
      assert.deepEqual(finishButtons(first.r), []);
      assert.ok(first.r.text().includes(finishedOn(SENT)), first.r.text());

      // Asked for again by a facilitator of the group.
      const asked = await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) });
      assert.equal(asked.status, 200, JSON.stringify(asked.body));
      assert.equal(taskState("chloe", id), "asked-again");
      later(30);

      // The person opens the week: the card offers the same Finish it offered before the first finish, and says no finish.
      const card = await drawTaskCard("chloe", id);
      const buttons = finishButtons(card.r);
      assert.equal(buttons.length, 1, `the card offers no Finish: ${card.r.text()}`);
      assert.equal(buttons[0].props.disabled, false, "Finish is there and cannot be pressed");
      assert.ok(!card.r.text().includes(handInWords.TASK_FINISHED), `the card still reads finished: ${card.r.text()}`);

      // They press it, changing nothing first: the press names the ask the card drew.
      const before = w.world.db.read(row("chloe", id));
      await press(card.r, buttons[0]);
      assert.deepEqual(finishBodies, [{ weekId: "w03", askedAt: record("chloe").askedAgain[id][0].at.toISOString() }]);
      const after = w.world.db.read(row("chloe", id));
      assert.ok(after.sentAt instanceof Date && after.sentAt.getTime() > SENT.getTime(), "the hand-in did not move");
      assert.equal(after.firstSentAt.getTime(), SENT.getTime(), "the first finish moved");
      assert.equal(after.linkUrl ?? null, before.linkUrl ?? null);
      assert.equal(after.text ?? null, before.text ?? null);
      assert.deepEqual(workLog("chloe", id).map((entry) => entry.kind), ["send-again"]);

      // Staff read a new version in; the person's card for the ask says so, on the week's page and the course home.
      assert.equal(taskState("chloe", id), "new-version");
      assert.equal((await cardsOf("chloe")).cards.find((each) => each.pieceId === id).state, "new-version");
      assert.equal((await cardsOf("chloe", { home: true })).cards.find((each) => each.pieceId === id).state, "new-version");

      // The card reads as a finished task does, with the new day: at once, and drawn again from what the page reads.
      assert.deepEqual(finishButtons(card.r), []);
      assert.ok(card.r.text().includes(finishedOn(after.sentAt)), card.r.text());
      await card.redraw();
      assert.deepEqual(finishButtons(card.r), []);
      assert.ok(card.r.text().includes(finishedOn(after.sentAt)), card.r.text());
      const fresh = await drawTaskCard("chloe", id);
      assert.deepEqual(finishButtons(fresh.r), []);
      assert.ok(fresh.r.text().includes(finishedOn(after.sentAt)), fresh.r.text());
    });
  }

  test("a task closed by a short answer alone, asked for again: unchanged, the card offers no press that hands it in and the route refuses it; changed, it is handed in; changed back, it is not", async () => {
    const id = "k3-ta";
    const asked = w.world.db.read(row("chloe", id)).text;
    assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200);
    assert.equal(record("chloe").askedAgain[id][0].copy.text, asked, "the ask kept no copy of the answer");
    later(30);
    const askedAt = record("chloe").askedAgain[id][0].at.toISOString();

    // The card, unchanged: Finish is there but cannot be pressed, and the line where the press's line would be says why.
    const card = await drawTaskCard("chloe", id);
    const buttons = finishButtons(card.r);
    assert.equal(buttons.length, 1, card.r.text());
    assert.equal(buttons[0].props.disabled, true, "an unchanged answer can be handed in again");
    assert.ok(card.r.text().includes(handInWords.CHANGE_YOUR_ANSWER_FIRST), card.r.text());
    assert.equal(handInWords.CHANGE_YOUR_ANSWER_FIRST, "Change your answer, then finish the task to hand it in again.");

    // The press the card would send, and one from an old page or a second tab that names no ask: nothing is written.
    const refused = [409, { error: handInWords.CHANGE_YOUR_ANSWER_FIRST }];
    const finishAs = (body) => w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body, course: true });
    const refusedWith = async (label, unnamed) => {
      const before = w.everything();
      const named = await finishAs({ weekId: "w03", askedAt });
      assert.deepEqual([named.status, named.body], refused, `${label}: the press naming the ask`);
      const other = await finishAs({ weekId: "w03" });
      assert.deepEqual([other.status, other.body], unnamed, `${label}: a press naming no ask`);
      assert.equal(w.everything(), before, `${label}: a refused finish wrote something`);
      // Staff still read the ask as open.
      assert.equal(taskState("chloe", id), "asked-again", label);
    };
    // Nothing saved since the finish: a press naming no ask finds nothing to write and answers the finish, as before.
    await refusedWith("unchanged", [200, { ok: true, finishedAt: SENT.toISOString() }]);
    assert.deepEqual(finishBodies, []);

    // Changed, then changed back to the words asked about (ends apart): still unchanged, whichever page presses.
    later(5);
    assert.equal((await w.call("chloe", R.task.PUT, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03", text: "Somebody by the weir, who would not say." }, course: true })).status, 200);
    later(5);
    assert.equal((await w.call("chloe", R.task.PUT, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03", text: `  ${asked}\n` }, course: true })).status, 200);
    assert.equal(w.world.db.read(row("chloe", id)).text, asked);
    later(5);
    // Saved since the finish, so a press naming no ask would write: refused in the same sentence.
    await refusedWith("changed back", refused);

    // The card drawn again: typing a change offers Finish; typing the asked words back takes it away again.
    const again = await drawTaskCard("chloe", id);
    const box = () => again.r.elements().find((el) => el.type === "textarea");
    const type = async (value) => {
      box().props.onChange({ currentTarget: { value } });
      await Promise.all([...inFlight]);
      await again.r.settle();
    };
    assert.equal(finishButtons(again.r)[0].props.disabled, true);
    await type("The lock keeper, who likes none of them.");
    assert.equal(finishButtons(again.r)[0].props.disabled, false, "a changed answer cannot be handed in");
    assert.ok(!again.r.text().includes(handInWords.CHANGE_YOUR_ANSWER_FIRST), again.r.text());
    await type(`${asked} `);
    assert.equal(finishButtons(again.r)[0].props.disabled, true, "an answer changed back can be handed in");
    assert.ok(again.r.text().includes(handInWords.CHANGE_YOUR_ANSWER_FIRST), again.r.text());

    // Changed, and pressed: it is handed in again, and staff read a new version in.
    const changed = "The lock keeper, who likes none of them.";
    await type(changed);
    later(1);
    await press(again.r, finishButtons(again.r)[0]);
    await Promise.all([...inFlight]);
    assert.deepEqual(finishBodies, [{ weekId: "w03", askedAt }]);
    const after = w.world.db.read(row("chloe", id));
    assert.equal(after.text, changed);
    assert.ok(after.sentAt instanceof Date && after.sentAt.getTime() > SENT.getTime(), "the hand-in did not move");
    assert.equal(after.firstSentAt.getTime(), SENT.getTime(), "the first finish moved");
    assert.ok(workLog("chloe", id).some((entry) => entry.kind === "send-again"), JSON.stringify(workLog("chloe", id)));
    assert.equal(taskState("chloe", id), "new-version");
    assert.deepEqual(finishButtons(again.r), []);
    assert.ok(again.r.text().includes(finishedOn(after.sentAt)), again.r.text());
  });

  test("the one comparison: the card and the finish route both ask answerUnchangedSinceAsk, for a task closed by a short answer alone", () => {
    const ask = (closes) => ({ closes });
    assert.equal(handInModel.answerUnchangedSinceAsk(ask("answer"), "Same words.", "Same words."), true);
    assert.equal(handInModel.answerUnchangedSinceAsk(ask("answer"), "  Same words.\n", "Same words."), true, "ends apart");
    assert.equal(handInModel.answerUnchangedSinceAsk(ask("answer"), "Same  words.", "Same words."), false, "words inside changed");
    assert.equal(handInModel.answerUnchangedSinceAsk(ask("answer"), "Other words.", "Same words."), false);
    assert.equal(handInModel.answerUnchangedSinceAsk(ask("answer"), "Same words.", null), false, "an ask that kept no copy");
    for (const closes of ["tick", "link", "link-and-answer"]) assert.equal(handInModel.answerUnchangedSinceAsk(ask(closes), "Same words.", "Same words."), false, closes);
    const route = stripSource(readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "tasks", "[taskId]", "finish", "route.ts"), "utf8"), { keepStrings: true });
    assert.match(route, /answerUnchangedSinceAsk\(task, text, own\.latest\.copy\?\.text \?\? null\)/, "the route compares some other way");
    assert.match(route, /new FinishRefusal\(CHANGE_YOUR_ANSWER_FIRST, 409\)/);
    const card = stripSource(readFileSync(join(SRC, "features", "courses", "weekBlocks", "TaskCard.tsx"), "utf8"), { keepStrings: true });
    assert.match(card, /answerUnchangedSinceAsk\(block, text, asked\.askedAnswer\)/, "the card compares some other way");
    // Nothing else compares a task's answer with the ask's copy of it.
    for (const file of walkSource(SRC)) {
      if (file.endsWith(join("handIns", "model.ts"))) continue;
      const code = stripSource(readFileSync(file, "utf8"), { keepStrings: true });
      assert.doesNotMatch(code, /copy\??\.text\s*(?:\.trim\(\)\s*)?[!=]==|[!=]==\s*[\w.?]*copy\??\.text/, `${relative(SRC, file)} compares an answer with the ask's copy itself`);
    }
  });

  test("asked for again a second time, the same card drawn again offers Finish again: what it kept for the first ask is not this one's", async () => {
    const id = "k3-tt";
    assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200);
    later(30);
    const card = await drawTaskCard("chloe", id);
    await press(card.r, finishButtons(card.r)[0]);
    assert.equal(taskState("chloe", id), "new-version");
    // Read, then asked for again.
    later(30);
    assert.equal((await w.call("sofia", R.read.POST, { runId: RUN.agi }, { body: { uid: "chloe", weekId: "w03", read: [{ id, version: taskVersion("chloe", id) }] }, course: true })).status, 200);
    later(30);
    assert.equal((await askAs("claudia", { ...askBody("chloe", id, { why: "other" }), version: taskVersion("chloe", id) })).status, 200);
    assert.equal(taskState("chloe", id), "asked-again");
    later(30);
    await card.redraw();
    assert.equal(finishButtons(card.r).length, 1, card.r.text());
    const handedIn = w.world.db.read(row("chloe", id)).sentAt;
    await press(card.r, finishButtons(card.r)[0]);
    assert.ok(w.world.db.read(row("chloe", id)).sentAt.getTime() > handedIn.getTime());
    assert.equal(taskState("chloe", id), "new-version");
    assert.deepEqual(workLog("chloe", id).map((entry) => entry.kind), ["send-again", "send-again"]);
  });

  test("two presses at once write one finish", async () => {
    const id = "k3-tt";
    assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200);
    later(30);
    // As the card sends them: naming the ask it drew Finish again for.
    const askedAt = record("chloe").askedAgain[id][0].at.toISOString();
    const finish = () => w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03", askedAt }, course: true });
    const both = await Promise.all([finish(), finish()]);
    assert.deepEqual(both.map((out) => out.status), [200, 200], JSON.stringify(both.map((out) => out.body)));
    assert.deepEqual(workLog("chloe", id).map((entry) => entry.kind), ["send-again"]);
    assert.equal(taskState("chloe", id), "new-version");
  });

  test("a page drawn before a later ask: its press hands nothing in for that ask, which stays open and keeps its reminder; drawn again, it offers Finish for the later ask", async () => {
    const id = "k3-tt";
    const reminders = await w.loadTs(join("lib", "scheduler", "jobs", "askedAgainReminders.ts"));
    assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200);
    later(30);
    // Two tabs of the same week, both offering Finish for the first ask.
    const stale = await drawTaskCard("chloe", id);
    assert.equal(finishButtons(stale.r).length, 1, stale.r.text());
    // Finished in the other tab (its press, as its card sends it), read, and asked for again.
    const firstAskAt = record("chloe").askedAgain[id][0].at.toISOString();
    assert.equal((await w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03", askedAt: firstAskAt }, course: true })).status, 200);
    const handedIn = w.world.db.read(row("chloe", id)).sentAt;
    assert.ok(handedIn.getTime() > SENT.getTime());
    later(30);
    assert.equal((await w.call("sofia", R.read.POST, { runId: RUN.agi }, { body: { uid: "chloe", weekId: "w03", read: [{ id, version: taskVersion("chloe", id) }] }, course: true })).status, 200);
    later(30);
    assert.equal((await askAs("claudia", { ...askBody("chloe", id, { why: "other" }), version: taskVersion("chloe", id) })).status, 200);
    assert.equal(taskState("chloe", id), "asked-again");
    const secondAsk = record("chloe").askedAgain[id][1];
    later(30);

    // The first tab's press, with nothing changed: it names the first ask, and nothing is written.
    const before = w.everything();
    await press(stale.r, finishButtons(stale.r)[0]);
    assert.deepEqual(finishBodies, [{ weekId: "w03", askedAt: firstAskAt }]);
    assert.equal(w.everything(), before, "a press for an ask already answered wrote something");
    assert.equal(taskState("chloe", id), "asked-again");
    // That card says when the task was last finished (in the other tab), and offers no Finish.
    assert.deepEqual(finishButtons(stale.r), []);
    assert.ok(stale.r.text().includes(finishedOn(handedIn)), stale.r.text());
    // Drawn again, the page offers Finish for the later ask.
    const fresh = await drawTaskCard("chloe", id);
    assert.equal(finishButtons(fresh.r).length, 1, fresh.r.text());
    // The later ask's reminder still goes, on the day before the day wanted.
    w.world.mail.length = 0;
    mock.timers.setTime(new Date("2026-11-19T10:00:00Z").getTime());
    const ticked = await reminders.runAskedAgainReminders(w.world.courseDb, { now: new Date(), budget: { remainingMs: () => 60_000, expired: () => false }, maxPerTick: 100 });
    assert.equal(ticked.processed, 1, JSON.stringify(ticked));
    assert.ok(w.world.db.read(`courseNudges/askagain__${RUN.agi}__chloe__${secondAsk.id}`).sentAt, "the later ask's reminder was skipped");
    assert.equal(w.world.mail.length, 1);
  });

  test("a press from a page that names no ask: nothing is handed in, and the ask stays open", async () => {
    for (const [id, kind] of TASKS) {
      assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200, kind);
      later(30);
      const before = w.everything();
      const out = await w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03" }, course: true });
      assert.equal(JSON.stringify([out.status, out.body]), JSON.stringify([200, { ok: true, finishedAt: SENT.toISOString() }]), kind);
      assert.equal(w.everything(), before, kind);
      assert.equal(taskState("chloe", id), "asked-again", kind);
      // Nor an ask named by a moment that is no ask, or by anything but a moment.
      for (const askedAt of ["2026-11-17T11:59:59.000Z", "not a moment", 17, null]) {
        const named = await w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03", askedAt }, course: true });
        assert.equal(named.status, 200, `${kind}: ${JSON.stringify(askedAt)}`);
        assert.equal(w.everything(), before, `${kind}: ${JSON.stringify(askedAt)}`);
      }
    }
  });

  test("drawn through the week's own page, the task asked for again offers Finish for its open ask, and the press hands it in; a task nobody asked for again does not", async () => {
    const id = "k3-tt";
    assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200);
    later(30);
    const page = await drawWeekPage("chloe");
    // The page handed the ask down to the task's card, and only to it.
    const asked = taskCardOn(page.r, TITLES[id]);
    assert.equal(asked.buttons.length, 1, `the page's card offers no Finish: ${asked.text}`);
    assert.equal(asked.buttons[0].props.disabled, false);
    for (const other of ["k3-tk", "k3-ta"]) {
      const card = taskCardOn(page.r, TITLES[other]);
      assert.deepEqual(card.buttons, [], other);
      assert.ok(card.text.includes(finishedOn(SENT)), card.text);
    }
    await press(page.r, asked.buttons[0]);
    await settled(page.r);
    assert.deepEqual(finishBodies, [{ weekId: "w03", askedAt: record("chloe").askedAgain[id][0].at.toISOString() }]);
    assert.equal(taskState("chloe", id), "new-version");
    const after = taskCardOn(page.r, TITLES[id]);
    assert.deepEqual(after.buttons, []);
    assert.ok(after.text.includes(finishedOn(w.world.db.read(row("chloe", id)).sentAt)), after.text);
  });

  // Where the person can no longer write, an open ask changes nothing on the card: when it was last finished, no button.
  const CANNOT_WRITE = [
    ["the course has ended for them (their seat finished)", () => w.world.db.poke(`courseEnrolments/${RUN.agi}__chloe`, { status: "completed" })],
    // A week on a course of a per-course term never closes by the clock, so the world cannot close it by itself: the page is handed what the overview answers once a programme has closed.
    [
      "the programme has closed",
      () => {
        pageAnswers.overview = (body) => ({ ...body, weeks: body.weeks.map((week) => (week.work ? { ...week, work: { ...week.work, closed: true, closesAt: SENT.toISOString(), staysOpen: undefined } } : week)) });
      },
    ],
    // The overview refuses a seat that left, so the page is handed what it would draw for one.
    ["their seat is no longer active", () => (pageAnswers.overview = (body) => ({ ...body, enrolment: { ...body.enrolment, status: "withdrawn" } }))],
  ];
  for (const [state, arrange] of CANNOT_WRITE) {
    test(`with an ask open and ${state}: the card says when it was last finished, and offers no Finish`, async () => {
      const id = "k3-tt";
      assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200);
      later(30);
      arrange();
      const page = await drawWeekPage("chloe");
      // The page did hand the card an open ask.
      assert.equal(page.props.askedAgain.find((card) => card.pieceId === id)?.task?.open, true);
      const card = taskCardOn(page.r, TITLES[id]);
      assert.deepEqual(card.buttons, [], card.text);
      assert.ok(card.text.includes(finishedOn(SENT)), card.text);
    });
  }

  test("a task closed by a tick alone, finished again: its card for the ask says nothing about changing it and offers no versions to open; a link or an answer reads as it always has", async () => {
    for (const [id, kind] of TASKS) {
      assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 200, kind);
      later(30);
      // CHANGED ON PURPOSE (the owner, 2 Jan 2027): a short answer is handed in again only once it has changed.
      if (id === "k3-ta") assert.equal((await w.call("chloe", R.task.PUT, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03", text: "The one by the lane, because it creaks." }, course: true })).status, 200);
      const card = await drawTaskCard("chloe", id);
      await press(card.r, finishButtons(card.r)[0]);
      const sentAt = w.world.db.read(row("chloe", id)).sentAt;
      const tickAlone = id === "k3-tt";
      // Waiting to be read.
      for (const home of [false, true]) {
        const { cards, text } = await cardsOf("chloe", { home });
        const view = cards.find((each) => each.pieceId === id);
        assert.equal(view.state, "new-version", kind);
        assert.equal(view.newVersion.change, tickAlone ? null : words.CHANGE_UNTIL_READ, kind);
        assert.ok(text.includes(words.NEW_VERSION_SENT) && text.includes(words.sentAtWords(sentAt)) && text.includes(words.OPEN_YOUR_NEW_VERSION), `${kind}: ${text}`);
        assert.equal(text.includes(words.CHANGE_UNTIL_READ), !tickAlone, `${kind}: ${text}`);
      }
      // Read.
      later(30);
      assert.equal((await w.call("sofia", R.read.POST, { runId: RUN.agi }, { body: { uid: "chloe", weekId: "w03", read: [{ id, version: taskVersion("chloe", id) }] }, course: true })).status, 200, kind);
      const { cards, text } = await cardsOf("chloe");
      const view = cards.find((each) => each.pieceId === id);
      assert.equal(view.state, "read", kind);
      assert.ok(text.includes(words.READ_THANK_YOU) && text.includes(view.read.line), `${kind}: ${text}`);
      assert.equal(text.includes(words.OPEN_BOTH_VERSIONS), !tickAlone, `${kind}: ${text}`);
      assert.equal(view.read.both.earlier === null && view.read.both.latest === null, tickAlone, kind);
    }
  });

  test("a finished task nobody asked for again: its card offers no Finish, and Finish answers as it always has, writing nothing", async () => {
    for (const [id, kind] of TASKS) {
      const card = await drawTaskCard("chloe", id);
      assert.deepEqual(finishButtons(card.r), [], kind);
      assert.ok(card.r.text().includes(finishedOn(SENT)), kind);
      later(30);
      const before = w.everything();
      const out = await w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03" }, course: true });
      assert.equal(JSON.stringify([out.status, out.body]), JSON.stringify([200, { ok: true, finishedAt: SENT.toISOString() }]), kind);
      assert.equal(w.everything(), before, kind);
    }
    // Changed, then finished again: it hands the change in and answers the first finish, as it always has.
    for (const [id, edit] of [["k3-tk", { linkUrl: "https://example.com/another-log" }], ["k3-ta", { text: "The one by the bridge, because it leaks." }]]) {
      later(30);
      assert.equal((await w.call("chloe", R.task.PUT, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03", ...edit }, course: true })).status, 200, id);
      later(1);
      const out = await w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03" }, course: true });
      assert.equal(JSON.stringify([out.status, out.body]), JSON.stringify([200, { ok: true, finishedAt: SENT.toISOString() }]), id);
      assert.equal(w.world.db.read(row("chloe", id)).sentAt.getTime(), Date.now(), id);
      assert.deepEqual(workLog("chloe", id).map((entry) => entry.kind), ["save", "send-again"], id);
    }
  });

  test("a course of a combined form: nothing can be asked for again there, and its tasks' cards and Finish are as they always were", async () => {
    w.reset(withTasks(combinedSeed()));
    for (const [id, kind] of TASKS) {
      assert.equal((await askAs("rahul", { ...askBody("chloe", id), version: taskVersion("chloe", id) })).status, 409, kind);
      const card = await drawTaskCard("chloe", id);
      assert.deepEqual(finishButtons(card.r), [], kind);
      assert.ok(card.r.text().includes(finishedOn(SENT)), kind);
      const before = w.everything();
      const out = await w.call("chloe", R.finish.POST, { runId: RUN.agi, taskId: id }, { body: { weekId: "w03" }, course: true });
      assert.equal(JSON.stringify([out.status, out.body]), JSON.stringify([200, { ok: true, finishedAt: SENT.toISOString() }]), kind);
      assert.equal(w.everything(), before, kind);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. The one reminder, and what takes it away
// ---------------------------------------------------------------------------

const job = await w.loadTs(join("lib", "scheduler", "jobs", "askedAgainReminders.ts"));
const accountDeletion = await w.loadTs(join("lib", "firestore", "accountDeletion.ts"));
const tick = () => job.runAskedAgainReminders(w.world.courseDb, { now: new Date(), budget: { remainingMs: () => 60_000, expired: () => false }, maxPerTick: 100 });
const reminderPath = (uid, _itemId, askId) => `courseNudges/askagain__${RUN.agi}__${uid}__${askId}`;

describe("7. the one reminder, the day before the day wanted", () => {
  test("it ships switched off, and the scheduler lists it", () => {
    assert.equal(job.askedAgainRemindersJob.enabledByDefault, false);
    assert.equal(job.askedAgainRemindersJob.id, "courses-asked-again-reminders");
    const registry = stripSource(readFileSync(join(SRC, "lib", "scheduler", "registry.ts"), "utf8"), { keepStrings: true });
    assert.match(registry, /"courses-asked-again-reminders",/);
    assert.match(registry, /applicationPlaceConfirmationsJob,\s*askedAgainRemindersJob,\s*excusedReasonsOffJob,/);
    // The card's line is drawn behind the one question of whether the job runs.
    assert.match(stripSource(readFileSync(join(ASK_DIR, "own.ts"), "utf8"), { keepStrings: true }), /jobRunsNow\(db, ASKED_AGAIN_REMINDERS_JOB_ID, now\)/);
  });

  test("sent once, to the person alone, as a notice, from 9am on the day before; never outside the hours", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    const askId = record("chloe").askedAgain["k3-wa"][0].id;
    w.world.mail.length = 0;
    // Thu 19 Nov, 8am in London: too early.
    mock.timers.setTime(new Date("2026-11-19T08:00:00Z").getTime());
    assert.equal((await tick()).processed, 0);
    mock.timers.setTime(new Date("2026-11-19T10:00:00Z").getTime());
    const first = await tick();
    assert.equal(first.processed, 1, JSON.stringify(first));
    assert.equal(w.world.mail.length, 1);
    const [mail] = w.world.mail;
    assert.equal(mail.to, w.world.db.read("users/chloe").email);
    assert.equal(mail.kind, "notice");
    assert.equal(mail.surface, "course-asked-again-reminder");
    assert.equal(mail.subject, "Tomorrow: your new version of week 3’s written answer");
    assert.ok(w.world.db.read(reminderPath("chloe", "k3-wa", askId)).sentAt);
    assert.ok(record("chloe").askedAgain["k3-wa"][0].remindedAt instanceof Date);
    assert.equal((await tick()).processed, 0, "a second tick sends it again");
    assert.equal(w.world.mail.length, 1);
  });

  test("nothing goes once something is handed in after the ask, or for a seat that left", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    later(60);
    // A new version sent after the ask.
    w.world.db.poke(row("chloe", "k3-wa"), { sentAt: new Date(), updatedAt: new Date() });
    w.world.mail.length = 0;
    mock.timers.setTime(new Date("2026-11-19T10:00:00Z").getTime());
    const out = await tick();
    assert.equal(out.processed, 0);
    assert.equal(w.world.mail.length, 0);
    const answerAsk = record("chloe").askedAgain["k3-wa"][0].id;
    assert.equal(w.world.db.read(reminderPath("chloe", "k3-wa", answerAsk)).skipped, "handed-in");
    // A seat that left: the task's reminder is skipped too.
    w.reset(intakeSeed());
    mock.timers.setTime(NOW.getTime());
    assert.equal((await askAs("rahul", askBody("chloe", "k3-tk"))).status, 200);
    w.world.mail.length = 0;
    const taskAsk = record("chloe").askedAgain["k3-tk"][0].id;
    w.world.db.poke(`courseEnrolments/${RUN.agi}__chloe`, { status: "withdrawn" });
    mock.timers.setTime(new Date("2026-11-19T10:00:00Z").getTime());
    assert.equal((await tick()).processed, 0);
    assert.equal(w.world.db.read(reminderPath("chloe", "k3-tk", taskAsk)).skipped, "no-seat");
    assert.equal(w.world.mail.length, 0);
  });

  test("an ask no longer the latest is skipped, and says so", async () => {
    // The first ask, then a new version and a second ask: on the first's day, it is no longer the latest.
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    const firstAsk = record("chloe").askedAgain["k3-wa"][0].id;
    later(30);
    w.world.db.poke(row("chloe", "k3-wa"), { sentAt: new Date(), updatedAt: new Date() });
    later(1);
    assert.equal((await askAs("rahul", askBody("chloe", "k3-wa", { wantedBy: "2026-11-21" }))).status, 200);
    w.world.mail.length = 0;
    mock.timers.setTime(new Date("2026-11-19T10:00:00Z").getTime());
    assert.equal((await tick()).processed, 0);
    assert.equal(w.world.db.read(reminderPath("chloe", "k3-wa", firstAsk)).skipped, "not-latest");
    assert.equal(w.world.mail.length, 0);
  });

  test("a course that is over, or being destroyed, sends no reminder, and says so", async () => {
    for (const over of [{ status: "completed" }, { destroying: true }]) {
      w.reset(intakeSeed());
      mock.timers.setTime(NOW.getTime());
      assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
      const askId = record("chloe").askedAgain["k3-wa"][0].id;
      w.world.db.poke(`courseRuns/${RUN.agi}`, over);
      w.world.mail.length = 0;
      mock.timers.setTime(new Date("2026-11-19T10:00:00Z").getTime());
      assert.equal((await tick()).processed, 0, JSON.stringify(over));
      assert.equal(w.world.db.read(reminderPath("chloe", "k3-wa", askId)).skipped, "run-over", JSON.stringify(over));
      assert.equal(w.world.mail.length, 0);
    }
  });

  test("a day with more reminders than one tick takes is finished by the ticks after it; nothing claimed is read again", async () => {
    // Five reminders for one day: Chloe's three pieces, Tom's and Rahul's written answers.
    for (const [who, uid, itemId] of [["rahul", "chloe", "k3-wa"], ["rahul", "chloe", "k3-tk"], ["rahul", "chloe", "k3-lb"], ["claudia", "tom", "k3-wa"], ["claudia", "rahul", "k3-wa"]]) {
      const out = await askAs(who, askBody(uid, itemId));
      assert.equal(out.status, 200, `${uid} ${itemId}: ${JSON.stringify(out.body)}`);
    }
    // Chloe hands a new task in, so its reminder is skipped and claimed, never read again.
    later(30);
    w.world.db.poke(row("chloe", "k3-tk"), { sentAt: new Date(), updatedAt: new Date() });
    w.world.mail.length = 0;
    mock.timers.setTime(new Date("2026-11-19T10:00:00Z").getTime());
    // One a tick, so a page of two: four sends and one skip need more ticks than one.
    const small = () => job.runAskedAgainReminders(w.world.courseDb, { now: new Date(), budget: { remainingMs: () => 60_000, expired: () => false }, maxPerTick: 1 });
    const results = [];
    for (let n = 0; n < 12; n += 1) {
      const out = await small();
      results.push(out);
      if (!out.hasMore && out.processed === 0) break;
    }
    assert.equal(results[0].hasMore, true, "the first tick says nothing of what is left");
    assert.equal(results.reduce((sum, out) => sum + out.processed, 0), 4, JSON.stringify(results));
    assert.equal(w.world.mail.length, 4);
    assert.deepEqual(w.world.mail.map((mail) => mail.to).sort(), [w.world.db.read("users/chloe").email, w.world.db.read("users/chloe").email, w.world.db.read("users/rahul").email, w.world.db.read("users/tom").email].sort());
    const records = w.world.db.paths().filter((path) => path.startsWith("courseNudges/askagain__"));
    assert.equal(records.length, 5);
    for (const path of records) assert.ok(w.world.db.read(path).claimedAt, `${path} never claimed`);
    assert.deepEqual(records.map((path) => w.world.db.read(path).skipped).filter(Boolean), ["handed-in"]);
    // Once all are claimed, a tick reads none and says nothing is left.
    const last = await small();
    assert.deepEqual([last.processed, last.hasMore], [0, false]);
  });

  test("account deletion takes the person's waiting reminders; the asks go with their week records", async () => {
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    const askId = record("chloe").askedAgain["k3-wa"][0].id;
    assert.equal(await accountDeletion.deleteAskAgainReminders(w.world.courseDb, "chloe"), 1);
    assert.equal(w.world.db.read(reminderPath("chloe", "k3-wa", askId)) ?? null, null);
    assert.equal(await accountDeletion.deleteAskAgainReminders(w.world.courseDb, "chloe"), 0);
    // The cascade asks the step, counted apart and held back from the person's own answer.
    const code = stripSource(readFileSync(join(SRC, "lib", "firestore", "accountDeletion.ts"), "utf8"));
    assert.match(code, /try \{\s*summary\.courseAskAgainRemindersDeleted = await deleteAskAgainReminders\(db, uid\);\s*\} catch \(err\) \{[^}]*partialFailure = true;/);
    assert.ok(!accountDeletion.SELF_DELETION_ANSWER_FIELDS.includes("courseAskAgainRemindersDeleted"));
    // The person's own week records go whole, the asks on them included.
    await accountDeletion.deleteCourseWeekWork(w.world.courseDb, "chloe");
    assert.equal(record("chloe"), null);
  });
});

// ---------------------------------------------------------------------------
// 8. The ask's email
// ---------------------------------------------------------------------------

describe("8. the ask's email: to the person alone, transactional, and never failing the press", () => {
  test("a facilitator's ask emails the person alone, in the approved words", async () => {
    w.world.mail.length = 0;
    const out = await askAs("rahul", askBody("chloe"));
    assert.equal(out.status, 200);
    assert.equal(out.body.emailed, true);
    assert.equal(w.world.mail.length, 1);
    const [mail] = w.world.mail;
    assert.equal(mail.to, w.world.db.read("users/chloe").email);
    assert.equal(mail.kind, "course-asked-again");
    assert.equal(mail.surface, undefined, "the ask is transactional: no notice surface");
    assert.equal(mail.subject, "Week 3: please write your written answer again");
    const html = renderToStaticMarkup(mail.react);
    const rahul = w.world.db.read("users/rahul").profile.preferredName;
    assert.ok(html.includes(`${rahul}, your group’s facilitator, has asked you to write your written answer for week 3 again, because it doesn’t show you’ve done the readings.`.replace(/’/g, "’")), html);
    assert.ok(html.includes("Please send a new version by Fri 20 Nov."));
    assert.ok(html.includes("Your earlier version is kept. Only you, the people running your group and NAISI’s admins can see this."));
    assert.ok(!html.includes("Sent as an important notice"));
  });

  test("a facilitator's own work: the email's line of who can see it names only the lead and the admins", async () => {
    w.world.mail.length = 0;
    assert.equal((await askAs("claudia", askBody("tom"))).status, 200);
    assert.equal(w.world.mail.length, 1);
    const [mail] = w.world.mail;
    assert.equal(mail.to, w.world.db.read("users/tom").email);
    const html = renderToStaticMarkup(mail.react);
    assert.ok(html.includes(`Your earlier version is kept. Only you, ${leadFirst()} and NAISI’s admins can see this.`), html);
    assert.ok(!html.includes("the people running your group"));
  });

  test("with a co-lead who stands, the email's line of who can see it names every lead, the lead first", async () => {
    coLeads("tess");
    w.world.mail.length = 0;
    assert.equal((await askAs("tess", askBody("tom"))).status, 200);
    assert.equal(w.world.mail.length, 1);
    const html = renderToStaticMarkup(w.world.mail[0].react);
    assert.ok(html.includes(`Your earlier version is kept. Only you, ${leadFirst()}, ${firstOf("tess")} and NAISI’s admins can see this.`), html);
  });

  test("one email a press: a second press sends nothing, and two presses at once send one", async () => {
    w.world.mail.length = 0;
    assert.equal((await askAs("rahul", askBody("chloe"))).status, 200);
    const again = await askAs("sofia", askBody("chloe"));
    assert.deepEqual([again.status, again.body], [409, { error: words.ALREADY_ASKED }]);
    assert.equal(w.world.mail.length, 1, "a second press sent another email");
    // Two presses at once on another piece: one is the ask, the other is told it is asked already.
    w.world.mail.length = 0;
    const both = await Promise.all([askAs("rahul", askBody("chloe", "k3-tk")), askAs("claudia", askBody("chloe", "k3-tk"))]);
    assert.deepEqual(both.map((out) => out.status).sort(), [200, 409], JSON.stringify(both.map((out) => out.body)));
    assert.equal(w.world.mail.length, 1, "two presses at once sent two emails");
    assert.equal(record("chloe").askedAgain["k3-tk"].length, 1);
  });

  test("a failed send never fails the press, and says so", async () => {
    w.world.mail.length = 0;
    w.world.mailFate = () => "fail";
    try {
      const out = await askAs("rahul", askBody("chloe"));
      assert.equal(out.status, 200);
      assert.equal(out.body.emailed, false);
      assert.equal(record("chloe").askedAgain["k3-wa"].length, 1);
    } finally {
      w.world.mailFate = null;
    }
  });
});
