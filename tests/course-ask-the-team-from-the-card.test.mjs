/**
 * ASK THE TEAM FROM AN "ASKED AGAIN" CARD: a message sent from the card
 * reaches NAISI's admins AND that course's lead, and nobody else; a message
 * sent from anywhere else reaches whom it reached before, the admins alone.
 *
 *   /ask-the-team?course=<run id>                         the form, opened from the card
 *   POST /api/courses/requests/ask { ..., course }        the send
 *   the Requests page, one request's page, Take it and the reply, as the lead
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 *  1. THE OWNER'S TEST, first: sent from the card, each admin and the
 *     course's standing lead list, read, take and reply to it, and every
 *     other kind of reader is refused (the lead of another course, SU
 *     committee who leads nothing, a reviewer, the run's track lead, the
 *     group's facilitators, a member of the same group, a member of another
 *     group, the sender); a view-as session is refused first. Who is emailed
 *     about it: the admins who switched it on and, since 2 Jan 2027 (the
 *     owner), the course's standing leads who have not switched off the
 *     same switch (on for a lead until they do).
 *     With a co-lead beside the lead, the form names both ("who lead"), and
 *     each admin, the lead and the co-lead read it, and nobody else: a
 *     co-lead named below the bar is refused at every door.
 *  2. Sent from anywhere else: stored exactly as before, no field of its
 *     own, admins alone. A course the sender may not name (no ask, no place,
 *     another course, a course that is not there, a place taken off, a run
 *     being destroyed, a combined form's course) is no course, and the
 *     answer is the same, so nothing says whether a run exists.
 *  3. ACCESS NEEDS never carry a course and never reach a lead, whatever the
 *     body says, and a stored one that named a course by hand still reaches
 *     none.
 *  4. STANDING: a lead who no longer stands is refused from then on; the
 *     course's next lead reads it (the lead when it is READ), and the
 *     person's own page never names the one before. With no lead standing
 *     at the send the message keeps no course, so a lead named later never
 *     reads it. A co-lead reads it while they stand as one; one lead of
 *     several standing at the send keeps the course.
 *  5. What goes with the message: the sender's account deletion takes it
 *     and its course; a lead's reply stays as an admin's does; no reader
 *     keyed by the run finds it.
 *  6. The words, exactly, and 7. guards on the tree.
 *  8. THE LEADS' EMAIL: every standing lead of the course is sent the
 *     admins' own email about a message from the card, under the same
 *     switch (on for a lead until they switch it off, which the Requests
 *     page and its route offer a lead, the second switch alone); a lead who
 *     is also an admin is sent one, and reads the lead's line under the
 *     switch until they store a value; the sender none, a co-lead below the
 *     bar none, a lead the Requests page turns away none; an access ask and
 *     a message from anywhere else reach no lead; a failed send to a lead
 *     fails nothing; the daily cap holds for the leads too.
 *
 * The world is week 3 of AGI Strategy's run written as blocks
 * (`tests/lib/facilitatorWeekWorld.mjs`), named by an intake of a per-course
 * term that Claudia leads, at Tue 17 Nov 2026 noon. Chloe holds a told place
 * in Group B, which Rahul and Sofia facilitate; Rahul asks for Chloe's
 * written answer again through the real route, so Chloe has a card. Sofia
 * facilitates with no place and has been asked for their own written answer
 * again. Farah is in Chloe's group with no ask; Amara is in Group A; Tom
 * facilitates Group C; Tess leads another course; Nadia is SU-recognised
 * committee who leads nothing; Lloyd reviews; Yusuf is the run's track lead;
 * the shared world's admin and Ada, whom this suite adds, are admins; where
 * a test needs a co-lead, it names Nadia one beside Claudia. Every
 * word is made up for these tests, and every address is on example.com.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGI, NOW, ROUND, RUN, facilitatorWeekSeed, makeFacilitatorWeekWorld } from "./lib/facilitatorWeekWorld.mjs";
import { textOf } from "./lib/facilitatorPagesWorld.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { COURSE, INTAKE, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO, "src");

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeFacilitatorWeekWorld("__askTheTeamFromTheCard");
const { world } = w;
const R = {
  askAgain: await w.courseRoute("runs", "[runId]", "asked-again"),
  ask: await w.courseRoute("requests", "ask"),
  take: await w.courseRoute("requests", "[requestId]", "team", "take"),
  reply: await w.courseRoute("requests", "[requestId]", "team", "reply"),
  open: await w.courseRoute("requests", "[requestId]", "team", "open"),
  emails: await w.courseRoute("requests", "emails"),
};
const askPage = (await w.loadTs(join("app", "(app)", "ask-the-team", "page.tsx"))).default;
const requestsPage = (await w.loadTs(join("app", "(app)", "admin", "admissions", "requests", "page.tsx"))).default;
const requestPage = (await w.loadTs(join("app", "(app)", "admin", "admissions", "requests", "[requestId]", "page.tsx"))).default;
const RequestsList = (await w.loadTs(join("features", "courses", "requests", "RequestsList.tsx"))).default;
const { loadTeamMessagePage, loadAccessNeedsPage } = await w.loadTs(join("lib", "courses", "teamAsk", "page.ts"));
const { loadRequestsPage } = await w.loadTs(join("lib", "courses", "requests", "load.ts"));
const home = await w.loadTs(join("lib", "courses", "requests", "home.ts"));
const alert = await w.loadTs(join("lib", "courses", "excused", "alert.ts"));
const course = await w.loadTs(join("lib", "courses", "teamAsk", "course.ts"));
const model = await w.loadTs(join("lib", "courses", "teamAsk", "model.ts"));
const words = await w.loadTs(join("lib", "courses", "teamAsk", "words.ts"));
const pageWords = await w.loadTs(join("lib", "courses", "registerCorrection", "pageWords.ts"));
const { normalizeTeamMessage, normalizeAccessNeeds } = await w.loadTs(join("lib", "firestore", "courseTeamAsks.ts"));
const pieceFacts = await w.loadTs(join("lib", "courses", "coursework", "pieceFacts.ts"));
const own = await w.loadTs(join("lib", "courses", "askAgain", "own.ts"));
const accountDeletion = await w.loadTs(join("lib", "firestore", "accountDeletion.ts"));
const { normalizeCourseRun } = await w.loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCourseGroup } = await w.loadTs(join("lib", "firestore", "courseGroups.ts"));
const { normalizeCourseEnrolment } = await w.loadTs(join("lib", "firestore", "courseEnrolments.ts"));

const run = (text) => ({ text });
const p = (...runs) => ({ type: "p", runs });

/** Week 3: week 1's shape, then a written answer in a fourth part. */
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
    // Marked ready, so it is open to the people taking part on a course of a per-course term.
    ready: true,
    blocks: [
      ...weekOneBlocks("k3"),
      {
        id: "k3-p4",
        type: "part",
        title: "Your tide",
        time: "",
        framing: [],
        blocks: [{ id: "k3-wa", type: "writtenAnswer", prompt: [p(run("Which tide table would you trust at the estuary, and why?"))], boxes: [], guidance: [], words: { min: 1, max: 200 }, due: "dayBefore" }],
      },
    ],
  };
}

const SENT = new Date("2026-11-16T08:35:00Z");
const row = (uid) => `courseExerciseResponses/${RUN.agi}__${uid}__w03__k3-wa`;

/** A written answer as its routes store one, sent. */
function answer(uid, text) {
  return {
    runId: RUN.agi,
    uid,
    weekId: "w03",
    weekNumber: 3,
    exerciseId: "k3-wa",
    responseType: "text",
    text,
    words: text.split(/\s+/).length,
    submittedAt: SENT,
    firstSentAt: SENT,
    sentAt: SENT,
    updatedAt: SENT,
    reviewStatus: "unreviewed",
  };
}

/** The world with the run named by an intake of a per-course term, led by Claudia, and by no combined form. */
function intakeSeed() {
  const seed = facilitatorWeekSeed({
    [`courseRuns/${RUN.agi}/weeks/w03`]: weekThree(),
    [row("chloe")]: answer("chloe", "The harbour master's, since it is checked each spring."),
    [row("farah")]: answer("farah", "The almanac's, which the ferries use."),
    [row("sofia")]: answer("sofia", "Neither, without a gauge of my own."),
  });
  seed[`admissionRounds/${ROUND}`] = structuredClone(seed[`admissionRounds/${ROUND}`]);
  seed[`admissionRounds/${ROUND}`].programmes[AGI].runId = "";
  seed[`admissionRounds/${TERM}`] = termDoc({
    programmeIds: [INTAKE],
    programmes: { [INTAKE]: intakeEntry({ leadUid: "claudia", reviewerUids: [], runId: RUN.agi, courseId: COURSE.agi }) },
  });
  // Sofia has been asked for their own written answer again, by the course's lead (as the asking route stores one).
  seed[`courseWeekWork/${RUN.agi}__sofia__w03`] = {
    runId: RUN.agi,
    uid: "sofia",
    weekId: "w03",
    weekNumber: 3,
    askedAgain: {
      "k3-wa": [
        {
          id: "sofia-ask-1",
          at: new Date("2026-11-17T08:50:00Z"),
          byUid: "claudia",
          byRole: "lead",
          kind: "answer",
          why: "question",
          wanted: "Say which gauge you would use, and where.",
          wantedBy: "2026-11-20",
          aboutSavedAt: SENT,
          version: SENT,
          copy: null,
          remindedAt: null,
        },
      ],
    },
  };
  return seed;
}

/** The version of Chloe's answer a page drawn now would send. */
function drawnVersion(uid) {
  const pieces = pieceFacts.weekPiecesOf(weekThree()).filter((piece) => piece.id === "k3-wa");
  const rows = new Map([["k3-wa", world.db.read(row(uid)) ?? null]]);
  const built = pieceFacts.pieceFactsOf({ pieces, rows, owner: { runId: RUN.agi, uid }, dueAt: null, now: new Date(), boxesRead: true });
  return built[0]?.version ?? null;
}

const CARD = RUN.agi;
const WORDS = "I am not sure which estuary the question means: the upper one or the lower?";
const ADMINS_AND_LEAD = ["zach", "ada", "claudia"];
/** Every other kind of reader the suites of these pages use, each named for what they are. */
const NOBODY_ELSE = {
  tess: "the lead of another course",
  nadia: "SU-recognised committee who leads nothing",
  lloyd: "a reviewer",
  yusuf: "the run's track lead",
  rahul: "a facilitator of the group, who asked for the piece again",
  sofia: "the group's other facilitator",
  tom: "a facilitator of another group",
  farah: "a member of the same group",
  amara: "a member of another group",
  chloe: "the sender",
};

const read = (path) => world.db.read(path);
const mailTo = (uid) => world.mail.filter((message) => String(message.to).startsWith(`${uid}@`));
const ask = (who, body, options = {}) => w.call(who, R.ask.POST, {}, { body, course: true, ...options });
const take = (who, requestId, options = {}) => w.call(who, R.take.POST, { requestId }, { body: {}, course: true, ...options });
const reply = (who, requestId, text, options = {}) => w.call(who, R.reply.POST, { requestId }, { body: { reply: text }, course: true, ...options });
const open = (who, requestId) => w.call(who, R.open.POST, { requestId }, { body: {}, course: true });
const listedFor = async (who) => {
  const loaded = await loadRequestsPage(world.courseDb, w.sessionOf(who), new Date());
  return loaded.status === "ok" ? loaded.view.rows : [];
};
const pageFor = (who, id) => loadTeamMessagePage(world.courseDb, w.sessionOf(who), id);

/**
 * Where any of `uids` stands as a word in a string anywhere inside `value` (a page's props, or a route's answer), as
 * dotted paths. Functions are code, not data, and are passed over.
 */
function idsIn(value, uids, path = "", seen = new WeakSet()) {
  if (typeof value === "string") return uids.some((uid) => new RegExp(`\\b${uid}\\b`).test(value)) ? [path.slice(1)] : [];
  if (value === null || typeof value !== "object" || seen.has(value)) return [];
  seen.add(value);
  return Object.entries(value).flatMap(([key, each]) => idsIn(each, uids, `${path}.${key}`, seen));
}

/** Sends one, as the form opened from the card sends it when it named a lead, and answers its id. */
async function sent(who = "chloe", body = { topic: "else", words: WORDS, course: CARD, namedLead: true }) {
  const answer = await ask(who, body);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.deepEqual(Object.keys(answer.body).sort(), ["ok", "request"]);
  return answer.body.request.id;
}

beforeEach(async () => {
  mock.timers.setTime(NOW.getTime());
  w.reset(intakeSeed());
  world.db.seed("users/ada", {
    ...read("users/zach"),
    uid: "ada",
    email: "ada@example.com",
    displayName: "Ada Lovell",
    profile: { ...(read("users/zach").profile ?? {}), preferredName: "Ada Lovell" },
  });
  // Rahul asks for Chloe's written answer again, through the real route: Chloe now has a card.
  const asked = await w.call(
    "rahul",
    R.askAgain.POST,
    { runId: RUN.agi },
    { body: { uid: "chloe", weekId: "w03", itemId: "k3-wa", version: drawnVersion("chloe"), why: "question", wanted: "Name the estuary you mean.", wantedBy: "2026-11-20" }, course: true },
  );
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  world.mail.length = 0;
});

// ---------------------------------------------------------------------------
// 1. The owner's test
// ---------------------------------------------------------------------------

describe("1. sent from the card, it reaches each admin and the course's lead, and nobody else", () => {
  test("the card's Ask the team carries the course, and the form opened from it says who it goes to", async () => {
    const runDoc = normalizeCourseRun(RUN.agi, read(`courseRuns/${RUN.agi}`));
    const groups = world.db
      .paths()
      .filter((path) => path.startsWith("courseGroups/"))
      .map((path) => normalizeCourseGroup(path.slice("courseGroups/".length), read(path)))
      .filter((group) => group.runId === RUN.agi);
    const enrolment = normalizeCourseEnrolment(`${RUN.agi}__chloe`, read(`courseEnrolments/${RUN.agi}__chloe`));
    const cards = await own.askedAgainCardsFor(world.courseDb, { user: w.sessionOf("chloe"), run: runDoc, groups, enrolment, weekNumber: 3, now: new Date() });
    assert.equal(cards.length, 1);
    assert.equal(cards[0].asked.notSure.label, "Ask the team");
    assert.equal(cards[0].asked.notSure.href, `/ask-the-team?course=${encodeURIComponent(RUN.agi)}`);

    const title = read(`courseRuns/${RUN.agi}`).courseTitle;
    const fromCard = await w.draw(askPage, "chloe", {}, { course: RUN.agi });
    assert.equal(fromCard.wrote, false);
    assert.ok(fromCard.text.includes(`Goes to NAISI’s admins and Claudia, who leads ${title}. You’ll get a reply here and by email.`), fromCard.text);
    assert.ok(!fromCard.text.includes("Goes to the people running NAISI."));
    // The access form, one press away, still says only admins read it (it carries no course).
    assert.ok(fromCard.text.includes("Access needs Only admins read it."));

    // From anywhere else, exactly as it says today.
    const plain = await w.draw(askPage, "chloe", {}, {});
    assert.ok(plain.text.includes("Goes to the people running NAISI. You’ll get a reply here and by email."), plain.text);
    assert.ok(!plain.text.includes("Claudia"));
  });

  test("stored with its course in a field of its own; each admin and the lead list it, read it, take it and reply; nobody else can", async () => {
    const id = await sent();
    // CHANGED ON PURPOSE (the owner, 2 Jan 2027): the course's lead, who never touched the switch, is sent the admins'
    // email about it (on for a lead until switched off); the admins, who never switched it on, and nobody else are not.
    assert.deepEqual(world.mail.map((each) => each.to.split("@")[0]), ["claudia"]);
    world.mail.length = 0;
    const doc = read(`courseRequests/${id}`);
    assert.equal(doc.kind, "team-message");
    assert.equal(doc.runId, "", "the course went into runId, where every run-keyed reader would find it");
    assert.equal(doc.aboutRunId, CARD);
    assert.equal(normalizeTeamMessage(id, doc).aboutRunId, CARD);

    for (const who of ADMINS_AND_LEAD) {
      assert.ok((await listedFor(who)).some((each) => each.id === id && each.kind === "team-message"), `${who} is not shown its row`);
      const page = await pageFor(who, id);
      assert.equal(page.status, "ok", who);
      assert.equal(page.view.words, WORDS);
      assert.equal(page.view.canTake, true, who);
      assert.equal(page.view.canReply, true, who);
    }
    const before = w.everything();
    for (const [who, what] of Object.entries(NOBODY_ELSE)) {
      assert.ok(!(await listedFor(who)).some((each) => each.id === id), `${what} (${who}) is shown its row`);
      assert.equal((await pageFor(who, id)).status, "none", `${what} (${who}) reads its page`);
      const taken = await take(who, id);
      assert.equal(taken.status, 403, `${what} (${who}) took it: ${JSON.stringify(taken.body)}`);
      const replied = await reply(who, id, "A reply nobody may send.");
      assert.equal(replied.status, 403, `${what} (${who}) replied to it`);
    }
    // Signed out, and a view-as session of the lead, first.
    assert.equal((await take(null, id)).status, 401);
    assert.equal((await reply(null, id, "Thanks")).status, 401);
    assert.equal((await take("claudia", id, { viewAs: true })).status, 403);
    assert.equal((await reply("claudia", id, "Thanks", { viewAs: true })).status, 403);
    assert.equal(w.everything(), before, "a refusal wrote something");
    assert.equal(world.mail.length, 0);

    // The lead takes it, an admin takes it over, the lead takes it back, and the lead replies.
    assert.equal((await take("claudia", id)).status, 200);
    assert.equal(read(`courseRequests/${id}`).handlingUid, "claudia");
    assert.equal((await take("ada", id)).status, 200);
    assert.equal((await take("claudia", id)).status, 200);
    const answered = await reply("claudia", id, "The lower estuary, by the ferry steps.");
    assert.equal(answered.status, 200, JSON.stringify(answered.body));
    assert.equal(answered.body.emailed.person, "sent");
    const replied = read(`courseRequests/${id}`);
    assert.equal(replied.status, "replied");
    assert.equal(replied.decidedByUid, "claudia");
    assert.deepEqual(replied.change.replies.map((each) => each.byUid), ["claudia"]);
    assert.deepEqual(replied.history.map((each) => [each.what, each.byUid]), [["asked", "chloe"], ["taken", "claudia"], ["taken", "ada"], ["taken", "claudia"], ["replied", "claudia"]]);
    assert.equal(replied.aboutRunId, CARD, "the reply lost the course");
    const toChloe = mailTo("chloe");
    assert.equal(toChloe.length, 1);
    assert.equal(toChloe[0].subject, "About your message to the team");
    assert.match(JSON.stringify(toChloe[0]), /Claudia replied to the message you sent the team today\./);
    assert.equal(mailTo("claudia").length, 0);
    // Once answered, it is answered for an admin too.
    assert.equal((await reply("zach", id, "Also this.")).body.error, "It’s already been answered.");

    // And an admin replies to another one from the card, as to any message.
    const second = await sent();
    assert.equal((await reply("zach", second, "Either works.")).status, 200);
  });

  test("with a co-lead beside the lead, it reaches each admin, the lead and the co-lead, and nobody else: a co-lead below the bar is refused at every door", async () => {
    // Nadia (SU-recognised committee) is named the intake's co-lead, and Farah, a member of Chloe's group, one below the bar.
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].coLeadUids = ["nadia", "farah"];
    world.db.seed(`admissionRounds/${TERM}`, term);
    // Each is flagged as somebody named on the intake, as naming them there flags them (`ensureReviewerFlags`).
    for (const uid of ["nadia", "farah"]) world.db.poke(`users/${uid}`, { admissionsReviewer: true });
    // CHANGED ON PURPOSE (the owner, 2 Jan 2027): every standing lead of the course is sent the admins' email about it,
    // under the same switch; Nadia has switched it on, and Farah (below the bar) has too, and is no lead.
    world.db.poke("users/nadia", { requestEmails: { team: true } });
    world.db.poke("users/farah", { requestEmails: { team: true } });

    const title = read(`courseRuns/${RUN.agi}`).courseTitle;
    const form = await w.draw(askPage, "chloe", {}, { course: CARD });
    assert.ok(form.text.includes(`Goes to NAISI’s admins and Claudia and Nadia, who lead ${title}. You’ll get a reply here and by email.`), form.text);
    assert.ok(!form.text.includes("Farah"), "a co-lead below the bar is named on the form");

    const id = await sent();
    assert.equal(read(`courseRequests/${id}`).aboutRunId, CARD);
    assert.deepEqual(mailTo("nadia").map((each) => [each.subject, each.kind]), [["Chloe Nguyen sent the team a message", "course-request"]], "the co-lead who switched it on");
    assert.equal(mailTo("farah").length, 0, "a co-lead below the bar is emailed about it");
    // CHANGED ON PURPOSE (the owner, 2 Jan 2027): the lead, who never touched the switch, is sent it too (on for a lead).
    assert.deepEqual(mailTo("claudia").map((each) => each.subject), ["Chloe Nguyen sent the team a message"], "the lead who never touched it");
    assert.equal(world.mail.length, 2, "somebody else was emailed about it");
    world.mail.length = 0;
    for (const who of [...ADMINS_AND_LEAD, "nadia"]) {
      assert.ok((await listedFor(who)).some((each) => each.id === id && each.kind === "team-message"), `${who} is not shown its row`);
      const page = await pageFor(who, id);
      assert.equal(page.status, "ok", who);
      assert.equal(page.view.words, WORDS);
      assert.equal(page.view.canTake, true, who);
      assert.equal(page.view.canReply, true, who);
    }
    assert.equal((await home.requestsWaitingFor(world.courseDb, w.sessionOf("nadia"), new Date())).messages, 1, "the co-lead's Home does not count it");
    const before = w.everything();
    for (const [who, what] of Object.entries(NOBODY_ELSE)) {
      if (who === "nadia") continue;
      const named = who === "farah" ? `${what}, named a co-lead below the bar` : what;
      assert.ok(!(await listedFor(who)).some((each) => each.id === id), `${named} (${who}) is shown its row`);
      assert.equal((await pageFor(who, id)).status, "none", `${named} (${who}) reads its page`);
      assert.equal((await take(who, id)).status, 403, `${named} (${who}) took it`);
      assert.equal((await reply(who, id, "A reply nobody may send.")).status, 403, `${named} (${who}) replied to it`);
    }
    assert.equal((await home.requestsWaitingFor(world.courseDb, w.sessionOf("farah"), new Date())).messages, 0);
    assert.equal((await take("nadia", id, { viewAs: true })).status, 403);
    assert.equal((await reply("nadia", id, "Thanks", { viewAs: true })).status, 403);
    assert.equal(w.everything(), before, "a refusal wrote something");
    assert.equal(world.mail.length, 0);

    // An access ask from the same person, sent with the course, never reaches the co-lead: its opening stays the admins'.
    const access = await sent("chloe", { topic: "access", words: "Somewhere I can stand up during the session.", tellFacilitator: false, course: CARD, namedLead: true });
    assert.ok(!(await listedFor("nadia")).some((each) => each.id === access));
    assert.equal((await loadAccessNeedsPage(world.courseDb, w.sessionOf("nadia"), access)).status, "none");
    const beforeOpen = w.everything();
    assert.equal((await open("nadia", access)).status, 403);
    assert.equal(w.everything(), beforeOpen, "the co-lead's refused opening wrote something");
    assert.equal(mailTo("nadia").length + mailTo("claudia").length, 0, "an access ask emailed a lead");

    // The co-lead takes it and replies, as the lead does, and the reply is signed with the co-lead's first name.
    assert.equal((await take("nadia", id)).status, 200);
    assert.equal(read(`courseRequests/${id}`).handlingUid, "nadia");
    const answered = await reply("nadia", id, "The upper one, nearer the town.");
    assert.equal(answered.status, 200, JSON.stringify(answered.body));
    const replied = read(`courseRequests/${id}`);
    assert.equal(replied.decidedByUid, "nadia");
    assert.deepEqual(replied.history.map((each) => [each.what, each.byUid]), [["asked", "chloe"], ["taken", "nadia"], ["replied", "nadia"]]);
    assert.match(JSON.stringify(mailTo("chloe")), /Nadia replied to the message you sent the team today\./);
    assert.equal(mailTo("nadia").length + mailTo("claudia").length + mailTo("farah").length, 0);
  });

  test("a lead's id stays on the server: the form's props and the send's answer carry the leads' first names alone", async () => {
    // Nadia is named the intake's co-lead beside Claudia; she is nothing else on the course, so her id could reach the
    // form or the answer only through the read of who leads.
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].coLeadUids = ["nadia"];
    world.db.seed(`admissionRounds/${TERM}`, term);
    world.db.poke("users/nadia", { admissionsReviewer: true });
    const title = read(`courseRuns/${RUN.agi}`).courseTitle;
    const form = await w.draw(askPage, "chloe", {}, { course: CARD });
    assert.ok(form.text.includes(`Goes to NAISI’s admins and Claudia and Nadia, who lead ${title}.`), form.text);
    assert.deepEqual(idsIn(form.element.props, ["claudia", "nadia"]), [], "the form is handed a lead's id");
    const answer = await ask("chloe", { topic: "else", words: WORDS, course: CARD, namedLead: true });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(idsIn(answer.body, ["claudia", "nadia"]), [], "the send answers a lead's id");
    // Drawn again with the message among the person's own, as sent and before anybody takes it.
    assert.deepEqual(idsIn((await w.draw(askPage, "chloe", {}, { course: CARD })).element.props, ["claudia", "nadia"]), []);
    // Red: the walk finds an id wherever it stands.
    assert.deepEqual(idsIn({ a: [{ b: "nadia" }], c: "/x/nadia/y", d: "Nadia" }, ["nadia"]), ["a.0.b", "c"]);
  });

  test("the lead's own pages: the Requests page lists it with their own counts; its page shows the place on their course alone; Home counts it", async () => {
    // Chloe also holds a told place on another course, which the lead must not read.
    world.db.seed("courseGroups/tais-group-one", {
      runId: RUN.tais,
      courseId: read(`courseRuns/${RUN.tais}`)?.courseId ?? "",
      name: "Thursday lunch",
      facilitatorUids: [],
      capacity: 8,
      memberCount: 1,
      archived: false,
      session: { weekday: 4, startTimeLocal: "13:10", durationMinutes: 50 },
    });
    world.db.seed(`courseEnrolments/${RUN.tais}__chloe`, { ...read(`courseEnrolments/${RUN.agi}__chloe`), runId: RUN.tais, groupId: "tais-group-one" });
    const fromCard = await sent();
    // One sent from anywhere else: the admins' alone, so no count of the lead's includes it.
    const plain = await sent("chloe", { topic: "site", words: "The week page took a long time to open." });

    const lead = await loadRequestsPage(world.courseDb, w.sessionOf("claudia"), new Date());
    assert.equal(lead.status, "ok");
    const messages = lead.view.rows.filter((each) => each.kind === "team-message");
    assert.deepEqual(messages.map((each) => each.id), [fromCard]);
    assert.ok(!lead.view.rows.some((each) => each.id === plain));
    assert.equal(lead.view.counts.waiting, lead.view.rows.filter((each) => each.state === "waiting").length);

    const list = await w.draw(requestsPage, "claudia", {}, {});
    // The line under the title says what the lead's list holds, a message from a card among it.
    assert.ok(list.text.includes("Requests for the programmes you lead."), list.text);
    assert.ok(list.text.includes("Something’s wrong, something else"), list.text);
    assert.ok(list.text.includes("Chloe Nguyen · Something else"), list.text);
    assert.ok(!list.text.includes("The week page took a long time"));
    // CHANGED ON PURPOSE (the owner, 2 Jan 2027): a message a card sends about their course emails the lead as it emails
    // an admin, under the same switch, so the lead has that switch; the one about requests to be excused stays an admin's.
    assert.ok(list.text.includes("Email me about messages to the team"), list.text);
    assert.ok(!list.text.includes("Email me about new requests"));
    assert.ok(!list.text.includes("Messages to the team are for admins only"));
    assert.ok(!list.text.includes("Access needs"));
    // Narrowed to the course, as each programme's head links: a message belongs to no run's list.
    const narrowed = await loadRequestsPage(world.courseDb, w.sessionOf("claudia"), new Date(), { runId: RUN.agi });
    assert.ok(!narrowed.view.rows.some((each) => each.kind === "team-message"));

    const page = await w.draw(requestPage, "claudia", { requestId: fromCard }, {});
    assert.ok(page.text.includes(`Chloe Nguyen: something else`), page.text);
    assert.ok(page.text.includes(WORDS), page.text);
    assert.ok(page.text.includes("Reply to Chloe"));
    assert.ok(page.text.includes("Group B"), page.text);
    assert.ok(!page.text.includes("Thursday lunch"), "the lead read the person's place on another course");
    const asAdmin = await pageFor("zach", fromCard);
    assert.ok(asAdmin.view.places.some((each) => each.groupName === "Thursday lunch"), "the admin's page lost a place");
    assert.deepEqual((await pageFor("claudia", fromCard)).view.places.map((each) => each.groupName), ["Group B"]);
    const notHere = await w.draw(requestPage, "claudia", { requestId: plain }, {});
    assert.ok(notHere.text.includes("That request isn’t here"), notHere.text);
    assert.ok(!notHere.text.includes("long time to open"));

    const waiting = await home.requestsWaitingFor(world.courseDb, w.sessionOf("claudia"), new Date());
    assert.equal(waiting.messages, 1);
    assert.equal(waiting.access, 0);
    assert.equal(waiting.corrections + waiting.excused + waiting.visits + waiting.moves + waiting.messages + waiting.access, waiting.count);
    assert.equal(pageWords.requestsWaitingLine({ corrections: waiting.corrections, moves: waiting.moves, messages: waiting.messages }), "Somebody has sent the team a message.");
    const homeCard = readFileSync(join(SRC, "app", "(app)", "dashboard", "page.tsx"), "utf8");
    assert.match(homeCard, /moves=\{requestsWaiting\.moves\} messages=\{requestsWaiting\.messages\}/, "a lead's Home counts a message its line does not name");
    // The lead of another course: nothing.
    const tess = await home.requestsWaitingFor(world.courseDb, w.sessionOf("tess"), new Date());
    assert.equal(tess.messages, 0);
  });

  test("a lead with no name on their account who replies is signed as the person's list signs it, never as an admin", async () => {
    const claudia = read("users/claudia");
    world.db.seed("users/claudia", { ...claudia, displayName: "", profile: { ...(claudia.profile ?? {}), preferredName: "" } });
    const id = await sent();
    assert.equal((await reply("claudia", id, "The lower one.")).status, 200);
    const email = JSON.stringify(mailTo("chloe"));
    assert.match(email, /The team replied to the message you sent the team today\./);
    assert.match(email, /The team says: “The lower one\.”/);
    assert.doesNotMatch(email, /An admin/, "a lead's reply is signed as an admin's");
    const page = await w.draw(askPage, "chloe", {}, {});
    assert.match(page.text, /The team replied Tue 17 Nov: “The lower one\.”/);
    assert.ok(!page.text.includes("An admin"));
  });

  test("an admin with no name on their account who replies is signed as before, on a message with a course and on one without", async () => {
    const ada = read("users/ada");
    world.db.seed("users/ada", { ...ada, displayName: "", profile: { ...(ada.profile ?? {}), preferredName: "" } });
    const fromCard = await sent();
    const plain = await sent("chloe", { topic: "site", words: "The reading list on week 2 is empty." });
    assert.equal(read(`courseRequests/${fromCard}`).aboutRunId, CARD);
    assert.equal("aboutRunId" in read(`courseRequests/${plain}`), false);
    assert.equal((await reply("ada", fromCard, "Either estuary is fine.")).status, 200);
    assert.equal((await reply("ada", plain, "Fixed now.")).status, 200);
    const toChloe = mailTo("chloe");
    assert.equal(toChloe.length, 2);
    for (const [message, text] of [[toChloe[0], "Either estuary is fine."], [toChloe[1], "Fixed now."]]) {
      const all = JSON.stringify(message);
      assert.match(all, /An admin replied to the message you sent the team today\./);
      assert.ok(all.includes(`An admin says: “${text}”`), all);
      assert.doesNotMatch(all, /The team replied|The team says/, "a nameless admin's reply is signed as a lead's");
    }
    // The person's own list signs any nameless replier "The team", as it always has.
    const page = await w.draw(askPage, "chloe", {}, {});
    assert.match(page.text, /The team replied Tue 17 Nov: “Fixed now\.”/);
  });

  // CHANGED ON PURPOSE (the owner, 2 Jan 2027): this said the lead is never emailed. The course's lead is now sent the
  // admins' own email about it, under the same switch.
  test("who is told: the admins who switched it on and the course's lead who switched it on, the same email; never the sender", async () => {
    world.db.poke("users/ada", { requestEmails: { team: true } });
    world.db.poke("users/claudia", { requestEmails: { team: true } });
    await sent();
    const toAdmin = mailTo("ada");
    assert.equal(toAdmin.length, 1);
    assert.equal(toAdmin[0].subject, "Chloe Nguyen sent the team a message");
    assert.match(JSON.stringify(toAdmin[0]), /Chloe Nguyen sent the team a message today at 12pm, about something else\./);
    assert.doesNotMatch(JSON.stringify(toAdmin[0]), /estuary/);
    assert.equal(mailTo("zach").length, 0, "an admin who did not switch it on is emailed");
    const toLead = mailTo("claudia");
    assert.equal(toLead.length, 1, "the lead who switched it on");
    const [lead, admin] = [toLead[0], toAdmin[0]];
    assert.deepEqual([lead.subject, lead.kind, lead.actorUid, lead.referenceId], [admin.subject, admin.kind, admin.actorUid, admin.referenceId], "not the admins' email");
    assert.equal(renderToStaticMarkup(lead.react).replace(/Claudia/g, "{first}"), renderToStaticMarkup(admin.react).replace(/Ada/g, "{first}"), "not the same words");
    assert.doesNotMatch(renderToStaticMarkup(lead.react), /estuary/, "what they wrote is in the lead's email");
    assert.equal(mailTo("chloe").length, 0);
  });
});

// ---------------------------------------------------------------------------
// 2. From anywhere else, and a course the sender may not name
// ---------------------------------------------------------------------------

describe("2. sent from anywhere else, it reaches whom it reached before", () => {
  test("no course: stored exactly as before, with no field of its own, and only admins read it", async () => {
    const id = await sent("chloe", { topic: "site", words: "A link on week 2 goes nowhere." });
    const doc = read(`courseRequests/${id}`);
    assert.equal("aboutRunId" in doc, false);
    assert.deepEqual(
      Object.keys(doc).sort(),
      ["adminsToldOn", "askedAt", "askedByUid", "askedOn", "change", "decidedAt", "decidedByUid", "groupId", "handlingAt", "handlingUid", "history", "kind", "programmeId", "reply", "roundId", "runId", "sessionKey", "status", "subjectUid", "updatedAt", "weekId"],
    );
    for (const who of ["zach", "ada"]) assert.equal((await pageFor(who, id)).status, "ok", who);
    assert.ok(!(await listedFor("claudia")).some((each) => each.id === id));
    assert.equal((await pageFor("claudia", id)).status, "none");
    assert.equal((await take("claudia", id)).status, 403);
    assert.equal((await reply("claudia", id, "Thanks")).status, 403);
    assert.equal((await take("zach", id)).status, 200);
  });

  test("a course the sender may not name is no course, stored and answered exactly as a message with none", async () => {
    const cases = [
      ["farah", CARD, "a member of the group who was never asked for anything again"],
      ["amara", CARD, "a member of another group, never asked again"],
      ["nadia", CARD, "somebody on no course"],
      ["tom", CARD, "a facilitator of another group, never asked again"],
      ["chloe", RUN.tais, "another course, the sender's card being on this one"],
      ["chloe", "no-such-course__run99999", "a course that is not there"],
      ["chloe", "a/b", "something that could name no course"],
    ];
    for (const [who, named, what] of cases) {
      const id = await sent(who, { topic: "else", words: WORDS, course: named, namedLead: true });
      assert.equal("aboutRunId" in read(`courseRequests/${id}`), false, what);
      assert.equal((await pageFor("claudia", id)).status, "none", what);
      if (named !== "a/b") {
        const form = await w.draw(askPage, who, {}, { course: named });
        assert.ok(form.text.includes("Goes to the people running NAISI."), `${what}: ${form.text}`);
        assert.ok(!form.text.includes("Claudia"), what);
      }
    }
    // A course that is not a string is not the form's.
    const before = w.everything();
    const odd = await ask("chloe", { topic: "else", words: WORDS, course: 7 });
    assert.equal(odd.status, 400);
    assert.equal(odd.body.error, "Something about that didn’t look like this form. Reload the page and try again.");
    assert.equal(w.everything(), before);
  });

  test("the sender's own records decide, at every send: a place taken off, a run being destroyed, a combined form's course", async () => {
    const place = `courseEnrolments/${RUN.agi}__chloe`;
    world.db.poke(place, { status: "withdrawn" });
    assert.equal("aboutRunId" in read(`courseRequests/${await sent()}`), false, "somebody who left still reached the lead");
    world.db.poke(place, { status: "active", allocatedEmailAt: null, selfEnrolled: false });
    assert.equal("aboutRunId" in read(`courseRequests/${await sent()}`), false, "a place nobody has told them about reached the lead");
    world.db.poke(place, { allocatedEmailAt: new Date("2026-10-28T17:40:00Z") });
    assert.equal(read(`courseRequests/${await sent()}`).aboutRunId, CARD, "a told place again names the course");

    world.db.poke(`courseRuns/${RUN.agi}`, { destroying: true });
    assert.equal("aboutRunId" in read(`courseRequests/${await sent()}`), false, "a run being destroyed was named");
    world.db.poke(`courseRuns/${RUN.agi}`, { destroying: false });

    // The run named by the combined form again, and by no intake: the same ask on record names nothing.
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].runId = "";
    world.db.seed(`admissionRounds/${TERM}`, term);
    const round = structuredClone(read(`admissionRounds/${ROUND}`));
    round.programmes[AGI].runId = RUN.agi;
    world.db.seed(`admissionRounds/${ROUND}`, round);
    assert.equal("aboutRunId" in read(`courseRequests/${await sent()}`), false, "a combined form's course was named");
    const form = await w.draw(askPage, "chloe", {}, { course: CARD });
    assert.ok(form.text.includes("Goes to the people running NAISI."), form.text);
  });

  test("a facilitator asked again about their own work names the course; one never asked does not", async () => {
    const title = read(`courseRuns/${RUN.agi}`).courseTitle;
    const form = await w.draw(askPage, "sofia", {}, { course: CARD });
    assert.ok(form.text.includes(`Goes to NAISI’s admins and Claudia, who leads ${title}.`), form.text);
    const id = await sent("sofia");
    assert.equal(read(`courseRequests/${id}`).aboutRunId, CARD);
    assert.equal((await pageFor("claudia", id)).status, "ok");
    // The lead's page says nothing untrue of a facilitator: with no learner's place on the course, nothing in its place.
    const leadPage = await w.draw(requestPage, "claudia", { requestId: id }, {});
    assert.ok(leadPage.text.includes(WORDS), leadPage.text);
    assert.ok(!leadPage.text.includes("Not on a programme this term."), "the lead's page says a facilitator of their course is on no programme");
    assert.equal((await pageFor("claudia", id)).view.saysNoPlace, false);
    // An admin's page, which reads every place this term, says it as today.
    const adminPage = await w.draw(requestPage, "zach", { requestId: id }, {});
    assert.ok(adminPage.text.includes("Not on a programme this term."), adminPage.text);
    // Rahul facilitates the same group and was never asked for anything again.
    const rahul = await sent("rahul");
    assert.equal("aboutRunId" in read(`courseRequests/${rahul}`), false);
    assert.equal((await pageFor("claudia", rahul)).status, "none");
  });
});

// ---------------------------------------------------------------------------
// 3. Access needs
// ---------------------------------------------------------------------------

describe("3. access needs never carry a course and never reach a lead", () => {
  const MARKER = "Rk4-access-marker: a seat near the door, please";

  test("an access ask sent with a course is stored and read exactly as one without", async () => {
    const parsed = model.parseAsk({ topic: "access", words: MARKER, tellFacilitator: true, course: CARD, namedLead: true });
    assert.equal(parsed.ok, true);
    assert.equal("cardRunId" in parsed.value, false, "the parse kept a course on an access ask");
    assert.equal("cardNamedLead" in parsed.value, false, "the parse kept the form's yes or no on an access ask");
    assert.equal(model.parseAsk({ topic: "else", words: WORDS, course: CARD }).value.cardRunId, CARD, "a message's parse lost the course");

    const id = await sent("chloe", { topic: "access", words: MARKER, tellFacilitator: true, course: CARD, namedLead: true });
    const doc = read(`courseRequests/${id}`);
    assert.equal(doc.kind, "access-needs");
    assert.equal(doc.runId, "");
    assert.equal("aboutRunId" in doc, false);
    assert.ok(!JSON.stringify(doc).includes(CARD));

    assert.equal((await loadAccessNeedsPage(world.courseDb, w.sessionOf("zach"), id)).status, "ok");
    assert.ok(!(await listedFor("claudia")).some((each) => each.id === id));
    assert.equal((await loadAccessNeedsPage(world.courseDb, w.sessionOf("claudia"), id)).status, "none");
    assert.equal((await pageFor("claudia", id)).status, "none");
    const before = w.everything();
    assert.equal((await take("claudia", id)).status, 403);
    assert.equal((await reply("claudia", id, "Thanks")).status, 403);
    assert.equal((await open("claudia", id)).status, 403);
    assert.equal(w.everything(), before, "the lead's refused press wrote something, an opening's record among them");
    // An admin's opening is as it was, with its record.
    const opened = await open("zach", id);
    assert.equal(opened.status, 200);
    assert.equal(opened.body.words, MARKER);
  });

  test("a stored access ask that names a course (no writer writes one) still reaches no lead", async () => {
    world.db.seed("courseRequests/handmade", {
      kind: "access-needs",
      runId: "",
      groupId: "",
      roundId: null,
      programmeId: null,
      sessionKey: "",
      weekId: "",
      aboutRunId: CARD,
      subjectUid: "chloe",
      askedByUid: "chloe",
      askedAt: NOW,
      askedOn: "2026-11-17",
      change: { words: MARKER, tellFacilitator: false, replies: [] },
      status: "waiting",
      handlingUid: null,
      handlingAt: null,
      decidedByUid: null,
      decidedAt: null,
      reply: "",
      history: [{ what: "asked", byUid: "chloe", at: NOW }],
      updatedAt: NOW,
    });
    const ask = normalizeAccessNeeds("handmade", read("courseRequests/handmade"));
    assert.equal("aboutRunId" in ask, false);
    assert.equal(await course.leadReadsTeamMessage(world.courseDb, w.sessionOf("claudia"), ask), false);
    assert.ok(!(await listedFor("claudia")).some((each) => each.id === "handmade"));
    assert.equal((await loadAccessNeedsPage(world.courseDb, w.sessionOf("claudia"), "handmade")).status, "none");
    assert.equal((await take("claudia", "handmade")).status, 403);
    assert.equal((await reply("claudia", "handmade", "Thanks")).status, 403);
    assert.equal((await open("claudia", "handmade")).status, 403);
  });
});

// ---------------------------------------------------------------------------
// 4. Standing
// ---------------------------------------------------------------------------

describe("4. standing: asked at every press, of the message's own course", () => {
  test("a lead who no longer stands is refused from then on; after a change of lead the next lead reads it, and the person's own page never names the one before", async () => {
    const id = await sent();
    assert.equal((await pageFor("claudia", id)).status, "ok");
    world.db.poke("users/claudia", { suRecognised: false });
    assert.ok(!(await listedFor("claudia")).some((each) => each.id === id));
    assert.equal((await pageFor("claudia", id)).status, "none");
    assert.equal((await take("claudia", id)).status, 403);
    assert.equal((await reply("claudia", id, "Thanks")).status, 403);
    world.db.poke("users/claudia", { suRecognised: true });
    assert.equal((await pageFor("claudia", id)).status, "ok");

    // The course's lead changes: the next lead reads it, and the one before does not.
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].leadUid = "nadia";
    world.db.seed(`admissionRounds/${TERM}`, term);
    assert.equal((await pageFor("claudia", id)).status, "none");
    assert.equal((await take("claudia", id)).status, 403);
    assert.equal((await pageFor("nadia", id)).status, "ok");
    assert.ok((await listedFor("nadia")).some((each) => each.id === id));
    assert.equal((await take("nadia", id)).status, 200);
    // The person's own page of what they sent names no lead while it waits, so never the one before.
    const waiting = await w.draw(askPage, "chloe", {}, {});
    assert.ok(waiting.text.includes("Sent Tue 17 Nov"), waiting.text);
    assert.ok(!waiting.text.includes("Claudia"), "the person's own page names the lead before");
    // Once the next lead replies, it names the replier alone, as the email does.
    assert.equal((await reply("nadia", id, "The lower one, by the ferry steps.")).status, 200);
    const answered = await w.draw(askPage, "chloe", {}, {});
    assert.match(answered.text, /Nadia replied Tue 17 Nov: “The lower one, by the ferry steps\.”/);
    assert.ok(!answered.text.includes("Claudia"));
    assert.match(JSON.stringify(mailTo("chloe")), /Nadia replied to the message you sent the team today\./);
    assert.doesNotMatch(JSON.stringify(mailTo("chloe")), /Claudia/);
  });

  test("with no lead standing the form says it goes to the admins alone, and admins alone read it, then and always", async () => {
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].leadUid = "";
    world.db.seed(`admissionRounds/${TERM}`, term);
    const form = await w.draw(askPage, "chloe", {}, { course: CARD });
    assert.ok(form.text.includes("Goes to NAISI’s admins. You’ll get a reply here and by email."), form.text);
    const id = await sent();
    // The form said admins alone, so the message keeps no course: stored exactly as one sent from anywhere else.
    assert.equal("aboutRunId" in read(`courseRequests/${id}`), false, "a message the form said goes to admins alone kept its course");
    assert.equal((await pageFor("zach", id)).status, "ok");
    for (const who of Object.keys(NOBODY_ELSE)) assert.equal((await pageFor(who, id)).status, "none", who);
    assert.equal((await pageFor("claudia", id)).status, "none");

    // A lead named afterwards never lists, reads, takes or replies to it.
    term.programmes[INTAKE].leadUid = "claudia";
    world.db.seed(`admissionRounds/${TERM}`, term);
    assert.ok((await w.draw(askPage, "chloe", {}, { course: CARD })).text.includes("Goes to NAISI’s admins and Claudia, who leads"), "the lead named again is not on the form");
    const before = w.everything();
    assert.ok(!(await listedFor("claudia")).some((each) => each.id === id), "a lead named after the send lists it");
    assert.equal((await pageFor("claudia", id)).status, "none", "a lead named after the send reads it");
    assert.equal((await take("claudia", id)).status, 403);
    assert.equal((await reply("claudia", id, "Thanks")).status, 403);
    assert.equal(w.everything(), before);
    assert.equal((await home.requestsWaitingFor(world.courseDb, w.sessionOf("claudia"), new Date())).messages, 0);
    // Admins read it as any message, and the lead's next message from the card keeps its course again.
    assert.ok((await listedFor("ada")).some((each) => each.id === id));
    assert.equal(read(`courseRequests/${await sent()}`).aboutRunId, CARD);
  });

  test("the form's one yes or no: a course is kept only when the form named a lead AND one stands at the send", async () => {
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    // The form loads while no lead stands: it names nobody, and says so.
    term.programmes[INTAKE].leadUid = "";
    world.db.seed(`admissionRounds/${TERM}`, term);
    const loaded = await course.courseOfTheForm(world.courseDb, w.sessionOf("chloe"), CARD);
    assert.deepEqual(loaded, { runId: CARD, goesTo: "Goes to NAISI’s admins.", namesLead: false });
    // A lead is named before Send: the press says the form named nobody, so no course is kept.
    term.programmes[INTAKE].leadUid = "claudia";
    world.db.seed(`admissionRounds/${TERM}`, term);
    const named = await course.courseOfTheForm(world.courseDb, w.sessionOf("chloe"), CARD);
    assert.equal(named.namesLead, true);
    assert.ok(named.goesTo.startsWith("Goes to NAISI’s admins and Claudia, who leads "), named.goesTo);
    const unnamed = await sent("chloe", { topic: "else", words: WORDS, course: CARD, namedLead: false });
    assert.equal("aboutRunId" in read(`courseRequests/${unnamed}`), false, "a message whose form named nobody kept its course");
    assert.ok(!(await listedFor("claudia")).some((each) => each.id === unnamed), "a lead named before Send lists it");
    assert.equal((await pageFor("claudia", unnamed)).status, "none", "a lead named before Send reads it");
    assert.equal((await take("claudia", unnamed)).status, 403);
    assert.equal((await pageFor("zach", unnamed)).status, "ok");

    // The form named a lead and one still stands: kept, as today.
    const kept = await sent("chloe", { topic: "else", words: WORDS, course: CARD, namedLead: true });
    assert.equal(read(`courseRequests/${kept}`).aboutRunId, CARD);
    assert.equal((await pageFor("claudia", kept)).status, "ok");

    // The value missing (an older tab): no course kept.
    const missing = await sent("chloe", { topic: "else", words: WORDS, course: CARD });
    assert.equal("aboutRunId" in read(`courseRequests/${missing}`), false, "a press with no yes or no kept its course");
    assert.equal((await pageFor("claudia", missing)).status, "none");

    // True, with no lead standing at the send: no course kept.
    term.programmes[INTAKE].leadUid = "";
    world.db.seed(`admissionRounds/${TERM}`, term);
    const noLead = await sent("chloe", { topic: "else", words: WORDS, course: CARD, namedLead: true });
    assert.equal("aboutRunId" in read(`courseRequests/${noLead}`), false, "a true kept a course with no lead standing");
    term.programmes[INTAKE].leadUid = "claudia";
    world.db.seed(`admissionRounds/${TERM}`, term);
    assert.equal((await pageFor("claudia", noLead)).status, "none");

    // On the parse: only a true is a yes; anything but a yes or no (or none) is the form's shape refusal.
    assert.equal(model.parseAsk({ topic: "else", words: WORDS, course: CARD, namedLead: "yes" }).error, "Something about that didn’t look like this form. Reload the page and try again.");
    assert.equal(model.parseAsk({ topic: "else", words: WORDS, course: CARD, namedLead: null }).value.cardNamedLead, false);
    assert.equal(model.parseAsk({ topic: "else", words: WORDS, course: CARD, namedLead: true }).value.cardNamedLead, true);
    assert.equal(model.parseAsk({ topic: "else", words: WORDS, course: CARD }).value.cardNamedLead, false);
  });

  test("a press whose yes or no is not a yes or no is refused before anything is read or written", async () => {
    const before = w.everything();
    const odd = await ask("chloe", { topic: "else", words: WORDS, course: CARD, namedLead: 1 });
    assert.equal(odd.status, 400);
    assert.equal(odd.body.error, "Something about that didn’t look like this form. Reload the page and try again.");
    assert.equal(w.everything(), before);
  });

  test("a course being destroyed, then gone, has no lead who reads its messages; admins read them as today", async () => {
    const id = await sent();
    assert.equal((await pageFor("claudia", id)).status, "ok");
    const stages = [
      ["being destroyed", () => world.db.poke(`courseRuns/${RUN.agi}`, { destroying: true, destroyAuditId: "audit-for-this-test" })],
      ["gone", () => world.courseDb.collection("courseRuns").doc(RUN.agi).delete()],
    ];
    for (const [stage, change] of stages) {
      await change();
      // The intake still names the run, so the lead still stands on it: the course itself is what refuses.
      assert.notEqual(read(`admissionRounds/${TERM}`).programmes[INTAKE].runId, "");
      const before = w.everything();
      assert.ok(!(await listedFor("claudia")).some((each) => each.id === id), `the lead lists it with the course ${stage}`);
      assert.equal((await pageFor("claudia", id)).status, "none", `the lead reads it with the course ${stage}`);
      assert.equal((await take("claudia", id)).status, 403, stage);
      assert.equal((await reply("claudia", id, "Thanks")).status, 403, stage);
      assert.equal(w.everything(), before, `a refusal wrote something with the course ${stage}`);
      assert.equal((await home.requestsWaitingFor(world.courseDb, w.sessionOf("claudia"), new Date())).messages, 0, stage);
      assert.equal(await course.leadReadsTeamMessage(world.courseDb, w.sessionOf("claudia"), normalizeTeamMessage(id, read(`courseRequests/${id}`))), false, stage);
      // Admins read it as any message.
      assert.ok((await listedFor("zach")).some((each) => each.id === id), `an admin lost it with the course ${stage}`);
      assert.equal((await pageFor("ada", id)).status, "ok", stage);
    }
    assert.equal((await take("zach", id)).status, 200);
    assert.equal((await reply("ada", id, "Thanks for asking.")).status, 200);
  });

  test("a lead who does not stand at the send is no lead: the message keeps no course, and standing again later reads nothing of it", async () => {
    world.db.poke("users/claudia", { suRecognised: false });
    const form = await w.draw(askPage, "chloe", {}, { course: CARD });
    assert.ok(form.text.includes("Goes to NAISI’s admins. You’ll get a reply here and by email."), form.text);
    const id = await sent();
    assert.equal("aboutRunId" in read(`courseRequests/${id}`), false);
    world.db.poke("users/claudia", { suRecognised: true });
    assert.ok(!(await listedFor("claudia")).some((each) => each.id === id));
    assert.equal((await pageFor("claudia", id)).status, "none");
    assert.equal((await take("claudia", id)).status, 403);
    assert.equal((await reply("claudia", id, "Thanks")).status, 403);
    assert.equal((await pageFor("zach", id)).status, "ok");
  });

  test("a co-lead reads it while they stand as one; one lead of several standing at the send keeps the course, and whoever stands when it is read reads it", async () => {
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].coLeadUids = ["nadia"];
    world.db.seed(`admissionRounds/${TERM}`, term);
    world.db.poke("users/nadia", { admissionsReviewer: true });
    const title = read(`courseRuns/${RUN.agi}`).courseTitle;
    const id = await sent();
    assert.equal((await pageFor("nadia", id)).status, "ok");

    // The co-lead's standing ends: refused at every door from then on, with nothing written.
    world.db.poke("users/nadia", { suRecognised: false });
    const before = w.everything();
    assert.ok(!(await listedFor("nadia")).some((each) => each.id === id));
    assert.equal((await pageFor("nadia", id)).status, "none");
    assert.equal((await take("nadia", id)).status, 403);
    assert.equal((await reply("nadia", id, "Thanks")).status, 403);
    assert.equal((await home.requestsWaitingFor(world.courseDb, w.sessionOf("nadia"), new Date())).messages, 0);
    assert.equal(w.everything(), before);
    // With one lead left standing, the form reads word for word as with one lead.
    const oneLead = await w.draw(askPage, "chloe", {}, { course: CARD });
    assert.ok(oneLead.text.includes(`Goes to NAISI’s admins and Claudia, who leads ${title}. You’ll get a reply here and by email.`), oneLead.text);
    world.db.poke("users/nadia", { suRecognised: true });
    assert.equal((await pageFor("nadia", id)).status, "ok");
    // Taken off the intake: refused; the lead still reads it.
    term.programmes[INTAKE].coLeadUids = [];
    world.db.seed(`admissionRounds/${TERM}`, term);
    assert.equal((await pageFor("nadia", id)).status, "none");
    assert.equal((await take("nadia", id)).status, 403);
    assert.equal((await pageFor("claudia", id)).status, "ok");

    // The lead does not stand and the co-lead does: the form names the co-lead alone, and the course is kept.
    term.programmes[INTAKE].coLeadUids = ["nadia"];
    world.db.seed(`admissionRounds/${TERM}`, term);
    world.db.poke("users/claudia", { suRecognised: false });
    const coLeadOnly = await w.draw(askPage, "chloe", {}, { course: CARD });
    assert.ok(coLeadOnly.text.includes(`Goes to NAISI’s admins and Nadia, who leads ${title}.`), coLeadOnly.text);
    const second = await sent();
    assert.equal(read(`courseRequests/${second}`).aboutRunId, CARD, "one standing lead of several did not keep the course");
    assert.equal((await pageFor("nadia", second)).status, "ok");
    assert.equal((await pageFor("claudia", second)).status, "none");
    // Read when it is read: the lead who stands again reads it too.
    world.db.poke("users/claudia", { suRecognised: true });
    assert.equal((await pageFor("claudia", second)).status, "ok");
    assert.ok((await listedFor("claudia")).some((each) => each.id === second));
  });
});

// ---------------------------------------------------------------------------
// 5. What goes with the message
// ---------------------------------------------------------------------------

describe("5. what goes with the message", () => {
  test("the sender's account deletion takes it with its course; a lead's reply stays, as an admin's does", async () => {
    const id = await sent();
    assert.equal((await reply("claudia", id, "The lower one.")).status, 200);
    // The lead's own deletion takes nothing of it: they sent it no more than an admin who replied did.
    assert.equal(await accountDeletion.deleteCourseRequestsOf(world.courseDb, "claudia"), 0);
    assert.equal(read(`courseRequests/${id}`).decidedByUid, "claudia");
    assert.equal(await accountDeletion.deleteCourseRequestsOf(world.courseDb, "chloe"), 1);
    assert.equal(read(`courseRequests/${id}`) ?? null, null);
  });

  test("no reader keyed by the run finds it: the run's counts and lists are unchanged, and no run-keyed read holds it", async () => {
    const adminBefore = await home.requestsWaitingOnRun(world.courseDb, w.sessionOf("zach"), RUN.agi, { excused: true });
    const leadBefore = await home.requestsWaitingOnRun(world.courseDb, w.sessionOf("claudia"), RUN.agi);
    const id = await sent();
    assert.equal(await home.requestsWaitingOnRun(world.courseDb, w.sessionOf("zach"), RUN.agi, { excused: true }), adminBefore);
    assert.equal(await home.requestsWaitingOnRun(world.courseDb, w.sessionOf("claudia"), RUN.agi), leadBefore);
    const byRun = await world.courseDb.collection("courseRequests").where("runId", "==", RUN.agi).get();
    assert.ok(!byRun.docs.some((doc) => doc.id === id));
    const narrowed = await loadRequestsPage(world.courseDb, w.sessionOf("zach"), new Date(), { runId: RUN.agi });
    assert.ok(!narrowed.view.rows.some((each) => each.id === id));
  });
});

// ---------------------------------------------------------------------------
// 6. The words
// ---------------------------------------------------------------------------

describe("6. the words, exactly", () => {
  test("who it goes to, the form's intro, and the staff page's line", () => {
    assert.equal(words.goesToWords({ leadFirstNames: ["Ines"], courseName: "Tide Tables" }), "Goes to NAISI’s admins and Ines, who leads Tide Tables.");
    assert.equal(words.goesToWords({ leadFirstNames: [], courseName: "Tide Tables" }), "Goes to NAISI’s admins.");
    assert.equal(words.goesToWords({ leadFirstNames: [""], courseName: "Tide Tables" }), "Goes to NAISI’s admins and the lead of Tide Tables.");
    assert.equal(words.goesToWords({ leadFirstNames: ["Ines"], courseName: " " }), "Goes to NAISI’s admins and Ines, who leads the course.");
    // Several leads, once a course can have them: every first name, and "lead".
    assert.equal(words.goesToWords({ leadFirstNames: ["Ines", "Ola"], courseName: "Tide Tables" }), "Goes to NAISI’s admins and Ines and Ola, who lead Tide Tables.");
    assert.equal(words.goesToWords({ leadFirstNames: ["Ines", "Ola", "Bo"], courseName: "Tide Tables" }), "Goes to NAISI’s admins and Ines, Ola and Bo, who lead Tide Tables.");
    assert.equal(words.cardIntroWords("Goes to NAISI’s admins."), "Goes to NAISI’s admins. You’ll get a reply here and by email.");
    assert.equal(words.PAGE_WORDS.intro, "Goes to the people running NAISI. You’ll get a reply here and by email.");
    assert.equal(words.PAGE_WORDS.sent, "Sent. You’ll get a reply here and by email.");
    assert.equal(
      words.MESSAGES_WHO_SEES,
      "Messages to the team are for admins only, access needs among them. One exception: a message sent from an “asked again” card also reaches that course’s lead. No facilitator sees any. A new one emails an admin only if they switch it on above. Replying emails the person and closes the message.",
    );
    assert.equal(words.askTheTeamAboutHref("a run/with odd bits"), "/ask-the-team?course=a%20run%2Fwith%20odd%20bits");
    // A replier with no name is signed as the person's list signs them, in the email as on the list.
    const nameless = words.replyEmailWords({ replierFirstName: " ", byAdmin: false, reply: "Done.", askedAt: NOW, now: NOW });
    assert.deepEqual(nameless.before, ["The team replied to the message you sent the team today."]);
    assert.equal(nameless.quote, "The team says: “Done.”");
    // An admin with no name is signed exactly as before.
    const namelessAdmin = words.replyEmailWords({ replierFirstName: "", byAdmin: true, reply: "Done.", askedAt: NOW, now: NOW });
    assert.deepEqual(namelessAdmin.before, ["An admin replied to the message you sent the team today."]);
    assert.equal(namelessAdmin.quote, "An admin says: “Done.”");
    assert.match(words.ownRepliedWords("", NOW, "Done."), /^The team replied /);
    const built = [
      words.goesToWords({ leadFirstNames: ["Ines"], courseName: "C" }),
      words.goesToWords({ leadFirstNames: [], courseName: "C" }),
      words.goesToWords({ leadFirstNames: [""], courseName: "C" }),
      words.MESSAGES_WHO_SEES,
    ].join(" ");
    for (const banned of [/—|–/, /\brun\b/i, /\bround\b/i, /\bprogramme\b/i, /\bform\b/i]) assert.doesNotMatch(built, banned, String(banned));
  });

  test("the staff page draws the line for an admin, and the lead's list draws none of the admins' own", async () => {
    await sent();
    const admin = await loadRequestsPage(world.courseDb, w.sessionOf("zach"), new Date());
    const adminText = textOf(renderToStaticMarkup(createElement(RequestsList, { view: admin.view, emailMe: true, emailMeTeam: false })));
    assert.ok(adminText.includes(words.MESSAGES_WHO_SEES), adminText);
    const lead = await loadRequestsPage(world.courseDb, w.sessionOf("claudia"), new Date());
    const leadText = textOf(renderToStaticMarkup(createElement(RequestsList, { view: lead.view, emailMe: null, emailMeTeam: null })));
    assert.ok(leadText.includes("Something’s wrong, something else"));
    assert.ok(!leadText.includes(words.MESSAGES_WHO_SEES));
    assert.ok(!leadText.includes("Email me"));
  });
});

// ---------------------------------------------------------------------------
// 7. Guards on the tree
// ---------------------------------------------------------------------------

/**
 * EVERY FILE THAT NAMES THE COURSE A MESSAGE IS ABOUT, with what it does with
 * it. Held both ways: a new reader or writer of the field is a widening of who
 * reads a message, and is listed here with why, or fails.
 */
const ABOUT_RUN_ID = {
  "src/lib/firestore/courseTeamAsks.ts": "the normaliser: reads it onto a message, and never onto an access ask",
  "src/lib/courses/teamAsk/ask.ts": "the one writer: the send keeps it only when the sender may name the course",
  "src/lib/courses/teamAsk/course.ts": "the one predicate: a standing lead of that course reads the message",
  "src/lib/courses/teamAsk/decide.ts": "Take it and the reply: the message in the transaction still names the course it was admitted on",
  "src/lib/courses/teamAsk/page.ts": "the rows and the page: a lead's rows are those of the courses they lead, and the page shows the place on that course alone",
  "src/lib/courses/requests/load.ts": "the lead's list: one equality a led run, through the message's own normaliser",
};

function sourceFiles(dir = SRC, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(path, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(path);
  }
  return found;
}

describe("7. guards on the tree", () => {
  test("every reader and writer of the course a message is about is listed, both ways, and none of them is keyed by `runId`", () => {
    const naming = sourceFiles()
      .filter((file) => /\baboutRunId\b/.test(stripSource(readFileSync(file, "utf8"), { keepStrings: true })))
      .map((file) => relative(REPO, file).split("\\").join("/"))
      .sort();
    assert.deepEqual(naming, Object.keys(ABOUT_RUN_ID).sort(), "a file names the course a message is about: list it with why");
    for (const [file, why] of Object.entries(ABOUT_RUN_ID)) assert.ok(why.length > 20, `${file}: say why`);
    // The writer never puts it in `runId`, which every run-keyed reader asks.
    const askCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "ask.ts"), "utf8"), { keepStrings: true });
    assert.match(askCode, /runId: "",/);
    assert.match(askCode, /\.\.\.\(aboutRunId !== null \? \{ aboutRunId \} : \{\}\),/);
    // The one read by the field is the lead's, one equality a led run.
    const loadCode = stripSource(readFileSync(join(SRC, "lib", "courses", "requests", "load.ts"), "utf8"), { keepStrings: true });
    assert.equal((loadCode.match(/where\("aboutRunId", "==", runId\)/g) ?? []).length, 1);
  });

  test("every staff-side door to a message asks the one predicate for anybody but an admin, and access needs stay the admins' alone", () => {
    const pageCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "page.ts"), "utf8"), { keepStrings: true });
    const decideCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "decide.ts"), "utf8"), { keepStrings: true });
    const courseCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "course.ts"), "utf8"), { keepStrings: true });
    assert.match(pageCode, /if \(!isAdmin && !\(await leadReadsTeamMessage\(db, actor, message\)\)\) return \{ status: "none" \};/);
    assert.match(decideCode, /if \(!isAdmin && \(!message \|\| !\(await leadReadsTeamMessage\(db, actor, message\)\)\)\) return fail\(403, "Forbidden"\);/);
    assert.match(courseCode, /if \(message\.kind !== TEAM_MESSAGE_KIND \|\| message\.aboutRunId === ""\) return false;/);
    // CHANGED ON PURPOSE: the predicate also asks that the course is there and not being destroyed, and the list asks the same.
    assert.match(courseCode, /if \(\(await programmeLedBy\(db, actor, message\.aboutRunId\)\) === null\) return false;\n\s+(?:\/\/[^\n]*\n\s+)?return \(await coursesTheirLeadReads\(db, \[message\.aboutRunId\]\)\)\.length === 1;/);
    assert.match(courseCode, /snaps\.filter\(\(snap\) => snap\.exists && snap\.data\(\)\?\.destroying !== true\)/);
    const listCode = stripSource(readFileSync(join(SRC, "lib", "courses", "requests", "load.ts"), "utf8"), { keepStrings: true });
    assert.match(listCode, /cardRunIds = await coursesTheirLeadReads\(db, led\.runIds\);/);
    assert.match(listCode, /cardRunIds\.map\(\(runId\) => db\.collection\(COURSE_REQUESTS_COLLECTION\)\.where\("aboutRunId", "==", runId\)/);
    // Access needs: the rows, the page and the opening are an admin's, before anything else.
    assert.match(pageCode, /export async function accessNeedsRows\([^)]*\): Promise<AccessNeedsRow\[\]> \{\n\s+if \(viewer\.role !== "admin" \|\| asks\.length === 0\) return \[\];/);
    assert.match(pageCode, /export async function loadAccessNeedsPage\([^)]*\): Promise<Loaded<AccessNeedsPageView>> \{\n\s+if \(actor\.role !== "admin"\) return \{ status: "none" \};/);
    const openCode = stripSource(readFileSync(join(SRC, "app", "api", "courses", "requests", "[requestId]", "team", "open", "route.ts"), "utf8"), { keepStrings: true });
    assert.match(openCode, /if \(actor\.role !== "admin"\) return NextResponse\.json\(\{ error: "Forbidden" \}, \{ status: 403 \}\);/);
    // The access parse never reads a course.
    const modelCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "model.ts"), "utf8"), { keepStrings: true });
    const accessParse = modelCode.slice(modelCode.indexOf("function parseAccessAsk"), modelCode.indexOf("export function parseAsk"));
    assert.doesNotMatch(accessParse, /\bcourse\b/, "the access form's parse reads a course");
  });

  test("the course's leads are named to the person in one place, the form among them, and the send keeps the course from the same read", () => {
    const courseCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "course.ts"), "utf8"), { keepStrings: true });
    // CHANGED ON PURPOSE: the form and the send share one read (`cardCourseOf`), so the form's sentence and what is stored agree.
    assert.equal((courseCode.match(/courseLeadsForThePerson\(/g) ?? []).length, 1, "who leads is read twice in the module, so the form and the send could differ");
    assert.match(courseCode, /return \{ run, leads: await courseLeadsForThePerson\(db, run\.id\) \};/);
    assert.match(courseCode, /const card = await cardCourseOf\(db, user\.uid, runId\);/);
    // CHANGED ON PURPOSE: the send also asks whether the form named a lead, first, before any read.
    assert.match(courseCode, /if \(!formNamedLead\) return null;\n\s+const card = await cardCourseOf\(db, uid, runId\);\n\s+return card && card\.leads\.length > 0 \? card\.run\.id : null;/);
    assert.match(courseCode, /namesLead: card\.leads\.length > 0,/, "the form's yes or no is not exactly whether its sentence names a lead");
    const askCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "ask.ts"), "utf8"), { keepStrings: true });
    assert.match(askCode, /await courseTheMessageKeeps\(db, user\.uid, press\.cardRunId, press\.cardNamedLead\)/);
    // The form sends back what it drew, and only with the course.
    const formCode = stripSource(readFileSync(join(SRC, "features", "teamAsk", "AskTheTeam.tsx"), "utf8"), { keepStrings: true });
    assert.match(formCode, /sendTeamMessage\(topic, words, about\?\.runId \?\? null, about\?\.namesLead === true\)/);
    const apiCode = stripSource(readFileSync(join(SRC, "features", "teamAsk", "api.ts"), "utf8"), { keepStrings: true });
    assert.match(apiCode, /course \? \{ topic, words, course, namedLead \} : \{ topic, words \}/);
    const pageCode = stripSource(readFileSync(join(SRC, "app", "(app)", "ask-the-team", "page.tsx"), "utf8"), { keepStrings: true });
    assert.match(pageCode, /namesLead: about\.namesLead/);
    assert.doesNotMatch(askCode, /\bcourseTheSenderMayName\b/, "the send keeps a course without asking who leads it");
    assert.doesNotMatch(courseCode, /\b(?:readRunLeads?|readNamingProgramme)\b/, "the form reads who leads itself");
    // CHANGED ON PURPOSE, with more than one lead: the one line reads EVERY lead who stands (`readRunLeads`), and the
    // card and the email take their names from the same function, so the form, the card and the email name the same leads.
    const lead = stripSource(readFileSync(join(SRC, "lib", "courses", "askAgain", "lead.ts"), "utf8"), { keepStrings: true });
    assert.equal((lead.match(/readRunLeads\(db, runId\)/g) ?? []).length, 1, "who leads is read in more than one line");
    assert.doesNotMatch(lead, /\breadRunLead\(/, "lead.ts names one lead of several");
    assert.match(lead, /const leads = await courseLeadsForThePerson\(db, runId\)\.catch\(/, "the card and the email read who leads some other way");
    // Every lead's name goes into the form's sentence through the one words helper, with the verb agreeing.
    const wordsCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "words.ts"), "utf8"), { keepStrings: true });
    assert.match(wordsCode, /import \{ leadsInWords, leadsVerb \} from "@\/lib\/courses\/leadNames";/);
    assert.match(wordsCode, /\$\{leadsInWords\(leads\)\}, who \$\{leadsVerb\(leads, "leads", "lead"\)\} \$\{course\}\./);
  });
});

// ---------------------------------------------------------------------------
// 8. The leads' email
// ---------------------------------------------------------------------------

describe("8. every standing lead of the course is sent the admins' email about a message from the card, under the same switch", () => {
  const switchTo = (who, body, options = {}) => w.call(who, R.emails.POST, {}, { body, course: true, ...options });

  // CHANGED ON PURPOSE (the owner, 2 Jan 2027): for a standing lead of a course a card can carry the switch is ON
  // until they switch it off; an admin's stays off until switched on. Nothing is written to anybody's record for it.
  test("a lead who never touched it is sent it and drawn it on; one who switched it off is not; one who switched it on is, once, and once when also an admin", async () => {
    const before = read("users/claudia").requestEmails;
    assert.equal(before, undefined, "the world stored a switch for the lead");
    await sent();
    assert.equal(mailTo("claudia").length, 1, "on until switched off, for a lead");
    assert.equal(read("users/claudia").requestEmails, undefined, "the send wrote the lead's switch");
    const drawn = await w.draw(requestsPage, "claudia", {}, {});
    assert.equal(drawn.element.props.emailMeTeam, true, "the page draws a lead's untouched switch off");
    assert.equal(drawn.wrote, false, "the page wrote something");
    assert.equal(read("users/claudia").requestEmails, undefined, "the page wrote the lead's switch");
    world.db.poke("users/claudia", { requestEmails: { team: false } });
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("claudia").length, 0, "switched off");
    assert.equal((await w.draw(requestsPage, "claudia", {}, {})).element.props.emailMeTeam, false, "the page draws a switched-off lead on");
    world.db.poke("users/claudia", { requestEmails: { team: true } });
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("claudia").length, 1);
    // The next London day, so the daily cap (three a person a day) does not decide the rest.
    mock.timers.setTime(new Date("2026-11-18T09:00:00Z").getTime());
    // The switch for requests to be excused does not let it through, as for an admin.
    world.db.poke("users/claudia", { requestEmails: { team: false, excused: true } });
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("claudia").length, 0);
    // The lead made an admin: the admins' loop sends it, and the leads' does not send it again.
    world.db.poke("users/claudia", { role: "admin", requestEmails: { team: true } });
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("claudia").length, 1, "a lead who is also an admin");
  });

  test("an admin with nothing stored is not sent it and is drawn it off; an admin who is also the course's lead, with nothing stored, is sent exactly one", async () => {
    // The shared world's admin and Ada have stored nothing for the switch.
    for (const uid of ["zach", "ada"]) assert.equal(read(`users/${uid}`).requestEmails, undefined, uid);
    await sent();
    assert.deepEqual([mailTo("zach").length, mailTo("ada").length], [0, 0], "an admin who never switched it on");
    for (const uid of ["zach", "ada"]) assert.equal((await w.draw(requestsPage, uid, {}, {})).element.props.emailMeTeam, false, `${uid}: drawn on`);
    // Ada named the intake's co-lead: an admin who stands as the course's lead, with nothing stored.
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].coLeadUids = ["ada"];
    world.db.seed(`admissionRounds/${TERM}`, term);
    world.db.poke("users/ada", { admissionsReviewer: true });
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("ada").length, 1, "an admin who is also the course's lead is sent one, and only one");
    assert.equal(mailTo("zach").length, 0, "an admin who leads nothing");
    assert.equal(mailTo("claudia").length, 1);
    assert.equal(read("users/ada").requestEmails, undefined, "the send wrote the admin's switch");
    const adminLead = await w.draw(requestsPage, "ada", {}, {});
    assert.deepEqual([adminLead.element.props.emailMe, adminLead.element.props.emailMeTeam], [true, true], "the admin who leads the course");
    assert.equal((await w.draw(requestsPage, "zach", {}, {})).element.props.emailMeTeam, false, "the admin who leads nothing");
    // What the admin who leads stored governs them: switched off, they are sent none.
    world.db.poke("users/ada", { requestEmails: { team: false } });
    world.mail.length = 0;
    await sent();
    assert.deepEqual([mailTo("ada").length, mailTo("claudia").length], [0, 1], "an admin who leads, switched off");
    assert.equal((await w.draw(requestsPage, "ada", {}, {})).element.props.emailMeTeam, false);
    // A message from anywhere else reaches no lead, so an admin who leads, with nothing stored, reads the admins' default for it.
    world.db.poke("users/ada", { requestEmails: {} });
    world.mail.length = 0;
    await sent("chloe", { topic: "site", words: "The week page took a long time to open." });
    assert.deepEqual([mailTo("ada").length, mailTo("claudia").length], [0, 0], "a message from anywhere else");
  });

  /**
   * THE REQUESTS LIST DRAWN BY HAND, with no browser: React's hooks drawn by `tests/lib/handRenderer.mjs`,
   * `next/link` and every stylesheet stood in, and the list's own request when its switch is pressed reaching the
   * real switch route as `who`, so a press is the press a person makes and what the list draws after it is what they
   * read. Handed the props the page drew it with.
   */
  const LIST_HAND = "__askTheTeamFromTheCardListHand";
  let HandList = null;
  async function handList(who, props) {
    if (HandList === null) {
      const sheets = new Set();
      for (const file of sourceFiles()) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
      const loader = createLoader({
        stubs: new Map([
          ["react", stubSource(LIST_HAND)],
          ["next/link", "export default function Link({ href, children }) { return { $$typeof: Symbol.for('react.transitional.element'), type: 'a', key: null, ref: null, props: { href, children } }; }"],
          ...[...sheets].map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
        ]),
      });
      HandList = (await loader.loadTs(join("features", "courses", "requests", "RequestsList.tsx"))).default;
    }
    const r = makeHandRenderer(LIST_HAND);
    await r.mount(createElement(HandList, props));
    const within = (node, found = []) => {
      for (const child of node.children ?? []) {
        if (typeof child === "string") continue;
        found.push(child);
        within(child, found);
      }
      return found;
    };
    /** Presses the second switch, as `who`, and lets the list take what the route answered. */
    const pressTeamSwitch = async () => {
      const section = r.elements().find((el) => el.type === "section" && el.props["aria-label"] === words.EMAIL_ME_ABOUT_MESSAGES);
      assert.ok(section, `the list draws no second switch: ${r.text()}`);
      const input = within(section).find((el) => el.type === "input" && el.props.type === "checkbox");
      assert.equal(input.props.disabled, false, "the switch cannot be pressed");
      const kept = Object.getOwnPropertyDescriptor(globalThis, "fetch");
      const asked = [];
      const answers = [];
      globalThis.fetch = (url, init = {}) => {
        asked.push([String(url), init.method]);
        const answered = switchTo(who, JSON.parse(init.body)).then((answer) => ({ status: answer.status, ok: answer.status >= 200 && answer.status < 300, json: async () => answer.body }));
        answers.push(answered);
        return answered;
      };
      try {
        input.props.onChange({ target: { checked: !input.props.checked } });
        await Promise.all(answers);
        await r.settle();
      } finally {
        if (kept) Object.defineProperty(globalThis, "fetch", kept);
        else delete globalThis.fetch;
      }
      assert.deepEqual(asked, [["/api/courses/requests/emails", "POST"]]);
    };
    return { r, pressTeamSwitch };
  }

  // The owner's answer of 2 Jan 2027, carried to the line under the switch: an admin who leads reads what they get.
  test("an admin who also leads, with nothing stored, reads the lead's line and is emailed as a lead alone; switched on, the admins' line and every message", async () => {
    const LEAD_LINE = words.EMAIL_ME_ABOUT_MESSAGES_LEAD_LINE;
    const ADMIN_LINE = words.EMAIL_ME_ABOUT_MESSAGES_LINE;
    // Ada is named the intake's co-lead: an admin who stands as the course's lead, with nothing stored.
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].coLeadUids = ["ada"];
    world.db.seed(`admissionRounds/${TERM}`, term);
    world.db.poke("users/ada", { admissionsReviewer: true });
    assert.equal(read("users/ada").requestEmails, undefined);

    const untouched = await w.draw(requestsPage, "ada", {}, {});
    assert.equal(untouched.element.props.emailMeTeam, true, "the admin who leads is drawn it off");
    assert.deepEqual(untouched.element.props.emailMeTeamLeadsLine, { now: true, onceSwitched: false });
    assert.ok(untouched.text.includes(LEAD_LINE), untouched.text);
    assert.ok(!untouched.text.includes(ADMIN_LINE), "an admin who is emailed as a lead alone reads the admins' line");
    assert.equal(untouched.wrote, false);
    // What the line says is what they get: a card's message about the course they lead, and no other.
    await sent();
    assert.equal(mailTo("ada").length, 1, "a card's message about the course they lead");
    world.mail.length = 0;
    await sent("chloe", { topic: "site", words: "The week page took a long time to open." });
    assert.equal(mailTo("ada").length, 0, "a message with no card");
    assert.equal(read("users/ada").requestEmails, undefined, "the send wrote the admin's switch");

    // Pressed on the page itself: off, then on again. From the first press a value is stored, and the admins' line is drawn.
    const list = await handList("ada", untouched.element.props);
    assert.ok(list.r.text().includes(LEAD_LINE), list.r.text());
    await list.pressTeamSwitch();
    assert.deepEqual(read("users/ada").requestEmails, { team: false });
    assert.ok(list.r.text().includes(ADMIN_LINE), list.r.text());
    assert.ok(!list.r.text().includes(LEAD_LINE), "switched off, the admin still reads the lead's line");
    await list.pressTeamSwitch();
    assert.deepEqual(read("users/ada").requestEmails, { team: true });
    assert.ok(list.r.text().includes(ADMIN_LINE), list.r.text());
    assert.ok(!list.r.text().includes(LEAD_LINE), "switched on, the admin reads the lead's line");
    // And the page drawn again from what is stored says the same.
    const switchedOn = await w.draw(requestsPage, "ada", {}, {});
    assert.equal(switchedOn.element.props.emailMeTeam, true);
    assert.deepEqual(switchedOn.element.props.emailMeTeamLeadsLine, { now: false, onceSwitched: false });
    assert.ok(switchedOn.text.includes(ADMIN_LINE) && !switchedOn.text.includes(LEAD_LINE), switchedOn.text);
    // Switched on, they get both kinds, once each.
    mock.timers.setTime(new Date("2026-11-18T09:00:00Z").getTime());
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("ada").length, 1, "switched on: a card's message");
    world.mail.length = 0;
    await sent("chloe", { topic: "site", words: "The week page took a long time to open." });
    assert.equal(mailTo("ada").length, 1, "switched on: a message with no card");

    // A plain admin and a plain lead, as before.
    const plainAdmin = await w.draw(requestsPage, "zach", {}, {});
    assert.equal(plainAdmin.element.props.emailMeTeam, false);
    assert.deepEqual(plainAdmin.element.props.emailMeTeamLeadsLine, { now: false, onceSwitched: false });
    assert.ok(plainAdmin.text.includes(ADMIN_LINE) && !plainAdmin.text.includes(LEAD_LINE), plainAdmin.text);
    const plainLead = await w.draw(requestsPage, "claudia", {}, {});
    assert.equal(plainLead.element.props.emailMeTeam, true);
    assert.deepEqual(plainLead.element.props.emailMeTeamLeadsLine, { now: true, onceSwitched: true });
    assert.ok(plainLead.text.includes(LEAD_LINE) && !plainLead.text.includes(ADMIN_LINE), plainLead.text);
    // A lead who presses keeps the lead's line, pressed off and on.
    const leadList = await handList("claudia", plainLead.element.props);
    await leadList.pressTeamSwitch();
    assert.deepEqual(read("users/claudia").requestEmails, { team: false });
    assert.ok(leadList.r.text().includes(LEAD_LINE) && !leadList.r.text().includes(ADMIN_LINE), leadList.r.text());
    // A list handed no reading draws the viewer's own line, as it did before the page handed one.
    const bare = await handList("zach", { view: plainAdmin.element.props.view, emailMe: true, emailMeTeam: false });
    assert.ok(bare.r.text().includes(ADMIN_LINE), bare.r.text());
  });

  test("the reading, in the one place: which line is true of a switch, for an admin and a lead, untouched and stored", () => {
    const reading = (data, asLead) => alert.requestEmailReading(data, "team", asLead === undefined ? {} : { asLead });
    // An admin: untouched and leading, the lead's default and line until a value is stored; then the admins' line.
    assert.deepEqual(reading({ role: "admin" }, true), { on: true, leadsLine: true, leadsLineOnceSwitched: false });
    assert.deepEqual(reading({ role: "admin" }, false), { on: false, leadsLine: false, leadsLineOnceSwitched: false });
    assert.deepEqual(reading({ role: "admin" }), { on: false, leadsLine: false, leadsLineOnceSwitched: false });
    assert.deepEqual(reading({ role: "admin", requestEmails: { team: true } }, true), { on: true, leadsLine: false, leadsLineOnceSwitched: false });
    assert.deepEqual(reading({ role: "admin", requestEmails: { team: false } }, true), { on: false, leadsLine: false, leadsLineOnceSwitched: false });
    // Somebody who is not an admin is only ever sent it as a lead: always the lead's line.
    assert.deepEqual(reading({ role: "committee" }, true), { on: true, leadsLine: true, leadsLineOnceSwitched: true });
    assert.deepEqual(reading({ role: "committee", requestEmails: { team: false } }, true), { on: false, leadsLine: true, leadsLineOnceSwitched: true });
    assert.deepEqual(reading({ role: "committee", requestEmails: { team: true } }, true), { on: true, leadsLine: true, leadsLineOnceSwitched: true });
    // What the send asks is the reading's `on`, for every shape.
    for (const data of [{ role: "admin" }, { role: "committee" }, { role: "admin", requestEmails: { team: true } }, { role: "committee", requestEmails: { team: false } }]) {
      for (const asLead of [true, false]) assert.equal(alert.wantsRequestEmails(data, "team", { asLead }), reading(data, asLead).on, JSON.stringify([data, asLead]));
    }
    // The list takes the line from the reading the page hands it, and no rule of its own but for a list handed none.
    const list = stripSource(readFileSync(join(SRC, "features", "courses", "requests", "RequestsList.tsx"), "utf8"), { keepStrings: true });
    assert.match(list, /const teamLeadsLine = emailMeTeamLeadsLine \? \(teamSwitched \? emailMeTeamLeadsLine\.onceSwitched : emailMeTeamLeadsLine\.now\) : view\.viewer !== "admin";/);
    assert.match(list, /description=\{teamLeadsLine \? T\.EMAIL_ME_ABOUT_MESSAGES_LEAD_LINE : T\.EMAIL_ME_ABOUT_MESSAGES_LINE\}/);
    assert.equal((list.match(/EMAIL_ME_ABOUT_MESSAGES_LEAD_LINE/g) ?? []).length, 1, "the lead's line is chosen somewhere else too");
  });

  test("whoever is emailed can reach the switch: a standing lead the Requests page turns away is sent nothing until it opens for them", async () => {
    // Claudia stands as the course's lead, but the console flag the roles writer keeps was never written for her.
    world.db.poke("users/claudia", { admissionsReviewer: false });
    const turnedAway = await w.draw(requestsPage, "claudia", {}, {});
    assert.equal(turnedAway.to, "/dashboard", "the Requests page opened for a lead with no flag");
    const id = await sent();
    assert.equal(read(`courseRequests/${id}`).aboutRunId, CARD, "the message lost its course");
    assert.equal(mailTo("claudia").length, 0, "a lead who cannot reach the switch was emailed");
    // Switched on by hand before the flag went, the same: the page that would switch it off does not open.
    world.db.poke("users/claudia", { requestEmails: { team: true } });
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("claudia").length, 0, "a lead who stored true and cannot reach the switch was emailed");
    // A co-lead who stands with the flag is sent it beside them, as before.
    const term = structuredClone(read(`admissionRounds/${TERM}`));
    term.programmes[INTAKE].coLeadUids = ["nadia"];
    world.db.seed(`admissionRounds/${TERM}`, term);
    world.db.poke("users/nadia", { admissionsReviewer: true });
    world.mail.length = 0;
    await sent();
    assert.deepEqual([mailTo("claudia").length, mailTo("nadia").length], [0, 1]);
    // The flag written, as the next save that names her writes it (`ensureReviewerFlags`): the page opens, and the email comes.
    world.db.poke("users/claudia", { admissionsReviewer: true, requestEmails: {} });
    const opened = await w.draw(requestsPage, "claudia", {}, {});
    assert.equal(opened.to, null);
    assert.equal(opened.element.props.emailMeTeam, true);
    mock.timers.setTime(new Date("2026-11-18T09:00:00Z").getTime());
    world.mail.length = 0;
    await sent();
    assert.equal(mailTo("claudia").length, 1, "a lead the page opens for");
    // The send asks the tree's gate in its words, as Home's Requests line and search do.
    const gate = stripSource(readFileSync(join(SRC, "lib", "firebase", "pageGates.ts"), "utf8"), { keepStrings: true });
    assert.match(gate, /const namedReviewer =\s+user\?\.admissionsReviewer === true &&\s+holdsStanding\(user, "admissionRounds\.reviewerUids"\);/, "the tree's gate changed: the send's predicate must follow it");
    // The WHOLE condition, so a clause added to the gate (wider or narrower) fails here until the send follows it.
    assert.match(gate, /if \(!user \|\| !\(canAuthorAdmissionRound\(user\) \|\| namedReviewer\)\) \{/, "the tree's gate changed: the send's predicate must follow it");
    const send = stripSource(readFileSync(join(SRC, "lib", "courses", "excused", "alert.ts"), "utf8"), { keepStrings: true });
    assert.match(send, /const user = \{ \.\.\.standingUserOf\(uid, data\), admissionsReviewer: data\.admissionsReviewer === true \};\s+return canAuthorAdmissionRound\(user\) \|\| \(user\.admissionsReviewer === true && holdsStanding\(user, "admissionRounds\.reviewerUids"\)\);/);
    assert.match(send, /if \(data === null \|\| !opensTheRequestsPage\(snap\.id, data\)\) \{/, "the leads' loop sends to a lead without asking");
  });

  test("the one place the switch is read: the page and the send both ask wantsRequestEmails, a lead's default on, an admin's off", () => {
    assert.deepEqual(alert.REQUEST_EMAIL_SWITCHES.team, { on: false, onForALead: true });
    assert.deepEqual(alert.REQUEST_EMAIL_SWITCHES.excused, { on: true }, "the first switch changed");
    assert.equal(alert.wantsRequestEmails({}, "team"), false);
    assert.equal(alert.wantsRequestEmails({}, "team", { asLead: true }), true);
    assert.equal(alert.wantsRequestEmails({ requestEmails: { team: false } }, "team", { asLead: true }), false);
    assert.equal(alert.wantsRequestEmails({ requestEmails: { team: true } }, "team"), true);
    assert.equal(alert.wantsRequestEmails({}, "excused", { asLead: true }), true, "the first switch's default");
    assert.equal(alert.wantsRequestEmails({ requestEmails: { excused: false } }, "excused", { asLead: true }), false);
    // CHANGED ON PURPOSE: the page asks the same function for the reading whole (what it draws, and the line under
    // it), `requestEmailReading`, whose `on` is what `wantsRequestEmails` answers the send.
    const page = stripSource(readFileSync(join(SRC, "app", "(app)", "admin", "admissions", "requests", "page.tsx"), "utf8"), { keepStrings: true });
    assert.match(page, /requestEmailReading\(own, "team", \{ asLead \}\)/, "the page reads the switch some other way");
    assert.match(page, /emailMeTeam=\{team \? team\.on : null\}/);
    assert.match(page, /emailMeTeamLeadsLine=\{team \? \{ now: team\.leadsLine, onceSwitched: team\.leadsLineOnceSwitched \} : null\}/);
    assert.doesNotMatch(page, /wantsRequestEmails\(own, "team"/, "the page reads the second switch beside the reading");
    assert.match(page, /const asLead = db \? await leadsACourseACardCarries\(db, user\) : false;/);
    const send = stripSource(readFileSync(join(SRC, "lib", "courses", "excused", "alert.ts"), "utf8"), { keepStrings: true });
    assert.match(send, /wantsRequestEmails\(data, which, \{ asLead: leadSet\.has\(uid\) \}\)/, "the send reads the switch some other way");
    assert.equal((send.match(/requestEmails/g) ?? []).length, 1, "the switch's field is read in more than one place");
  });

  test("an access ask carrying the course and a message from anywhere else reach the admins who switched it on and no lead", async () => {
    world.db.poke("users/ada", { requestEmails: { team: true } });
    world.db.poke("users/claudia", { requestEmails: { team: true } });
    const access = await ask("chloe", { topic: "access", words: "A seat near the door, please.", tellFacilitator: false, course: CARD, namedLead: true });
    assert.equal(access.status, 200, JSON.stringify(access.body));
    assert.deepEqual([mailTo("ada").length, mailTo("claudia").length], [1, 0], "an access ask");
    world.mail.length = 0;
    await sent("chloe", { topic: "site", words: "The week page took a long time to open." });
    assert.deepEqual([mailTo("ada").length, mailTo("claudia").length], [1, 0], "a message from anywhere else");
    world.mail.length = 0;
    // A card's message the form named no lead for keeps no course, so reaches no lead.
    await sent("chloe", { topic: "else", words: WORDS, course: CARD, namedLead: false });
    assert.deepEqual([mailTo("ada").length, mailTo("claudia").length], [1, 0], "a form that named no lead");
  });

  test("a failed send to the lead fails nothing: the message is written and answered, and the admins are still emailed", async () => {
    world.db.poke("users/ada", { requestEmails: { team: true } });
    world.db.poke("users/claudia", { requestEmails: { team: true } });
    world.mailFate = (args) => (String(args.to).startsWith("claudia@") ? "fail" : "sent");
    try {
      const id = await sent();
      assert.equal(read(`courseRequests/${id}`).aboutRunId, CARD);
      assert.deepEqual([mailTo("ada").length, mailTo("claudia").length], [1, 0]);
    } finally {
      world.mailFate = null;
    }
  });

  test("the first three a day by one person reach the lead, as they reach the admins; later ones wait on the Requests page", async () => {
    world.db.poke("users/claudia", { requestEmails: { team: true } });
    for (let i = 1; i <= 4; i += 1) await sent("chloe", { topic: "else", words: `${WORDS} (${i})`, course: CARD, namedLead: true });
    assert.equal(mailTo("claudia").length, alert.ADMIN_EMAILS_A_DAY);
  });

  test("the send: never the person asking, never twice to an admin, nobody it was not handed, and its counts hold the leads", async () => {
    world.db.poke("users/ada", { requestEmails: { team: true } });
    for (const uid of ["claudia", "nadia"]) world.db.poke(`users/${uid}`, { requestEmails: { team: true } });
    // CHANGED ON PURPOSE: a lead is sent it only while the Requests page opens for them, so Nadia, handed in as one,
    // carries the console flag naming her on a form gives her (`ensureReviewerFlags`).
    world.db.poke("users/nadia", { admissionsReviewer: true });
    const words = { subject: "A made-up alert", before: ["Somebody sent the team a message."], quote: null, after: [], button: "Open the request", footnote: null };
    const done = await alert.emailAdminsWords(world.courseDb, { runId: "", askerUid: "claudia", words, link: "", which: "team", leadUids: ["claudia", "nadia", "ada", "nobody-here"] });
    assert.deepEqual(world.mail.map((each) => each.to.split("@")[0]).sort(), ["ada", "nadia"]);
    assert.deepEqual(done, { sent: 2, failed: 0, skipped: 3 }, "the admin who is off, the asker and an account that is not there");
    world.mail.length = 0;
    assert.deepEqual(await alert.emailAdminsWords(world.courseDb, { runId: "", askerUid: "chloe", words, link: "", which: "team" }), { sent: 1, failed: 0, skipped: 1 });
    assert.deepEqual(world.mail.map((each) => each.to.split("@")[0]), ["ada"], "with no leads handed, the admins alone");
  });

  test("the second switch is a lead's too, on their own account alone; the first stays an admin's; nobody else has either", async () => {
    const before = w.everything();
    for (const body of [{}, { on: true }, { on: true, which: "excused" }, { on: "yes", which: "team" }, { on: true, which: "team", uid: "ada" }]) {
      assert.equal((await switchTo("claudia", body)).status, 403, `the lead: ${JSON.stringify(body)}`);
    }
    for (const who of ["nadia", "lloyd", "rahul", "chloe"]) assert.equal((await switchTo(who, { on: true, which: "team" })).status, 403, `${who}, who leads nothing`);
    assert.equal((await switchTo("claudia", { on: true, which: "team" }, { viewAs: true })).status, 403, "a view-as session");
    assert.equal((await switchTo(null, { on: true, which: "team" })).status, 401);
    assert.equal(w.everything(), before, "a refusal wrote something");
    const on = await switchTo("claudia", { on: true, which: "team" });
    assert.deepEqual([on.status, on.body], [200, { ok: true, on: true }]);
    assert.deepEqual(read("users/claudia").requestEmails, { team: true });
    const list = await w.draw(requestsPage, "claudia", {}, {});
    assert.match(list.html, /aria-checked="true"|checked=""/, "the switch is not drawn on");
    assert.equal((await switchTo("claudia", { on: false, which: "team" })).status, 200);
    assert.deepEqual(read("users/claudia").requestEmails, { team: false });
    // An admin's two switches, as before.
    assert.equal((await switchTo("ada", { on: false })).status, 200);
    assert.equal((await switchTo("ada", {})).status, 400);
    assert.deepEqual(read("users/ada").requestEmails, { excused: false });
    assert.equal(world.mail.length, 0);
  });

  /**
   * What a lead was drawn and answered at the commit before a lead could have
   * this switch: the page handed `RequestsList` neither switch (it read the
   * viewer's account for an admin alone), and the route answered every
   * non-admin, whatever the body, 403 "Forbidden", writing nothing.
   */
  async function drawnAndAnsweredAsBefore(who, label) {
    const before = w.everything();
    const loaded = await loadRequestsPage(world.courseDb, w.sessionOf(who), new Date());
    assert.equal(loaded.status, "ok", `${label}: reaches the Requests page as a lead`);
    assert.equal(loaded.view.viewer, "lead", label);
    const drawn = await w.draw(requestsPage, who, {}, {});
    assert.deepEqual([drawn.element.props.emailMe, drawn.element.props.emailMeTeam], [null, null], `${label}: handed a switch`);
    assert.equal(drawn.html, renderToStaticMarkup(createElement(RequestsList, { view: loaded.view, emailMe: null, emailMeTeam: null })), `${label}: not the page as before`);
    assert.ok(!drawn.text.includes("Email me"), label);
    for (const body of [{ on: true, which: "team" }, { on: false, which: "team" }, { on: true }, { on: true, which: "excused" }, {}]) {
      const answer = await switchTo(who, body);
      assert.deepEqual([answer.status, answer.body], [403, { error: "Forbidden" }], `${label}: ${JSON.stringify(body)}`);
    }
    assert.equal(w.everything(), before, `${label}: wrote something`);
  }

  test("a lead of a combined form's course alone, or of a run being destroyed alone, is drawn and answered exactly as before: no switch, and 403", async () => {
    // Tess leads a course of the combined form alone (the shared world's other programme, which names its own run).
    const term = read(`admissionRounds/${TERM}`);
    assert.ok(!JSON.stringify(term.programmes).includes('"tess"'), "Tess leads something on the per-course term");
    await drawnAndAnsweredAsBefore("tess", "the lead of a combined form's course");
    // Whatever their own account holds, no message could email them, so it is not offered.
    world.db.poke("users/tess", { requestEmails: { team: true } });
    await drawnAndAnsweredAsBefore("tess", "the lead of a combined form's course, with the field stored");
    // Claudia's only course is being destroyed: the card can carry it no more.
    world.db.poke(`courseRuns/${RUN.agi}`, { destroying: true });
    await drawnAndAnsweredAsBefore("claudia", "the lead of a run being destroyed");
    world.db.poke(`courseRuns/${RUN.agi}`, { destroying: false });
    // And back: the lead of a course an intake names has it, on until they switch it off (CHANGED ON PURPOSE, the
    // owner, 2 Jan 2027: it was drawn off).
    const drawn = await w.draw(requestsPage, "claudia", {}, {});
    assert.equal(drawn.element.props.emailMe, null);
    assert.equal(drawn.element.props.emailMeTeam, true);
  });

  test("the line under the switch: an admin's word for word as it was, and a lead's own", async () => {
    const LEAD_LINE = "When somebody on a course you lead sends the team a message from a card asking for their work again: who, what it’s about and when, never what they wrote.";
    const ADMIN_LINE = "When somebody sends the team a message: who, what it’s about and when, never what they wrote.";
    assert.equal(words.EMAIL_ME_ABOUT_MESSAGES_LEAD_LINE, LEAD_LINE);
    assert.equal(words.EMAIL_ME_ABOUT_MESSAGES_LINE, ADMIN_LINE);
    for (const banned of [/—|–/, /\brun\b/i, /\bround\b/i, /\bprogramme\b/i, /\bform\b/i]) assert.doesNotMatch(LEAD_LINE, banned, String(banned));
    const admin = await w.draw(requestsPage, "ada", {}, {});
    assert.ok(admin.text.includes(`Email me about messages to the team ${ADMIN_LINE}`) || (admin.text.includes("Email me about messages to the team") && admin.text.includes(ADMIN_LINE)), admin.text);
    assert.ok(!admin.text.includes(LEAD_LINE), "an admin reads the lead's line");
    assert.ok(admin.text.includes("Email me about new requests"), "an admin lost the first switch");
    const lead = await w.draw(requestsPage, "claudia", {}, {});
    assert.ok(lead.text.includes("Email me about messages to the team"), lead.text);
    assert.ok(lead.text.includes(LEAD_LINE), lead.text);
    assert.ok(!lead.text.includes(ADMIN_LINE), "a lead reads the admins' line");
  });

  test("anybody below the lead's bar is refused before anything is read, whatever the body", async () => {
    const asked = [];
    const [collection, getAll] = [world.db.collection, world.db.getAll];
    world.db.collection = (name) => {
      asked.push(name);
      return collection.call(world.db, name);
    };
    world.db.getAll = (...refs) => {
      asked.push("getAll");
      return getAll.apply(world.db, refs);
    };
    try {
      for (const who of ["rahul", "farah", "chloe"]) {
        assert.equal(w.sessionOf(who).role, "member", who);
        for (const body of [{ on: true, which: "team" }, {}]) {
          asked.length = 0;
          const answer = await switchTo(who, body);
          assert.deepEqual([answer.status, answer.body], [403, { error: "Forbidden" }], who);
          assert.deepEqual(asked, [], `${who}: read ${asked.join(", ")}`);
        }
      }
      // Against that: a lead who meets the bar is read for.
      asked.length = 0;
      assert.equal((await switchTo("claudia", { on: true, which: "team" })).status, 200);
      assert.ok(asked.length > 0, "the watch sees no read at all");
    } finally {
      world.db.collection = collection;
      world.db.getAll = getAll;
    }
  });

  test("the leads are read through the one reader of a run's leads, after the commit, a failed read telling no lead", () => {
    const askCode = stripSource(readFileSync(join(SRC, "lib", "courses", "teamAsk", "ask.ts"), "utf8"), { keepStrings: true });
    assert.match(askCode, /press\.topic !== ACCESS_TOPIC && aboutRunId !== null\s*\?\s*\(await readRunLeads\(db, aboutRunId\)\.catch\(\(\): RunLead\[\] => \[\]\)\)\.map\(\(lead\) => lead\.uid\)/);
    assert.ok(askCode.indexOf("readRunLeads(db, aboutRunId)") > askCode.indexOf("db.runTransaction("), "the leads are read before the message is written");
    assert.equal((askCode.match(/\bleadUids\b/g) ?? []).length, 2, "the leads are handed anywhere but the admins' send");
    const alertCode = stripSource(readFileSync(join(SRC, "lib", "courses", "excused", "alert.ts"), "utf8"), { keepStrings: true });
    assert.match(alertCode, /filter\(\(uid\) => isAddressableId\(uid\) && !considered\.has\(uid\)\)/);
  });
});
