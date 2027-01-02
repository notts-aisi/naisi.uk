/**
 * APPLICATIONS ARE ROLLING: THE APPLY-BY DAY IS NOT A CLOSE (run via `npm test`).
 *
 * A per-course intake switched open takes applications until its apply-by
 * instant, and then keeps taking them (marked late) until its closing time,
 * or, with none set, until it is switched off (`src/lib/applications/intakes/view.ts`,
 * `./apply/window.ts`). Held here, with the clock pinned and moved:
 *
 * 1. THE WORDS. Past its apply-by instant, a course still taking applications
 *    is "Rolling applications" on every staff screen that says where an intake
 *    stands, in open's tone, and never "Applications closed". The two intakes
 *    that read the same status and take nothing keep "Applications closed": a
 *    combined form's programme (its form takes nothing after its close) and a
 *    course joined by invitation. Every screen draws the words through the one
 *    function that knows this, walked for in `src`.
 * 2. "HEAR BACK BY {DAY}" ONLY WHERE IT IS TRUE FOR THE READER. The day is
 *    told while the apply-by instant is still ahead, to anybody, and after it
 *    only to a person whose own application was sent by then, decided in one
 *    function (`hearBackFor`) that is the only caller of the words. After the
 *    instant the course page tells a visitor no day, and a person who sends
 *    late reads no day on the apply page, their own application's page, the
 *    Home line or the receipt.
 * 3. THE ROUTES, WITH THE CLOCK. A NEW person (nothing started before the
 *    apply-by instant) starts, saves and sends through the real routes one
 *    minute after the apply-by instant and one minute before the closing
 *    time, and each is marked late; one minute after the closing time the
 *    start, a save and a send are each refused with the sentence the routes
 *    already say, and nothing is written or emailed; with no closing time set
 *    one is still taken long after the apply-by instant. And what is sent late
 *    IS what reviewers are given: the review queue's reader returns it to a
 *    reviewer of the intake and to its lead, marked late, after the ones sent
 *    on time, and it counts in their numbers; in batches it waits in no batch
 *    until a decider splits again, which deals it to a reviewer.
 * 4. THE ADMIN'S INTAKE TAB SAYS WHAT SETTINGS SAYS. The Applications card
 *    on a course's page (its stat, its sentence, its press and what the press
 *    sends) is read from the same function as the Settings tab, at the same
 *    instant, and held equal to it through both tabs' real loaders in every
 *    state: taking, rolling, closed by its closing time (no Close, and its
 *    reopening clears the day), switched off after that time (one press turns
 *    it on and clears the day), switched off before it (the day is kept), a
 *    draft, one opening on a day ahead, one joined by invitation and a
 *    combined form's programme. Each press goes through the real intake route, and the note
 *    drawn after it is where the intake stands in the route's answer.
 */
import { describe, test, mock } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INTAKE, OWN_A, SHARED_A, TERM, appPath, applySeed, settingsPath, words as wordsOf } from "./lib/intakeApplyWorld.mjs";
import { AGI, ROUND } from "./lib/perCourseTermWorld.mjs";
import { CAST, makeWorld } from "./lib/handoverWorld.mjs";
import { session } from "./lib/applicationsSmallTerm.mjs";
import { stripSource } from "./lib/stripSource.mjs";

// Days of this file's own, nowhere near the real clock: every reading below is at one of them.
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const OPENS = new Date("2027-01-11T08:30:00Z");
const APPLY_BY = new Date("2027-01-22T17:30:00Z");
const CLOSES = new Date("2027-01-29T12:15:00Z");

mock.timers.enable({ apis: ["Date"], now: OPENS.getTime() + DAY });
/** Move the pinned clock to an instant. */
const at = (instant) => mock.timers.setTime(instant.getTime());

// People of this file's own, each asked one thing, so no route's limit on one person is reached.
for (const [uid, name] of [
  ["pell", "Pell Arkwright"],
  ["quon", "Quon Sefton"],
  ["rusk", "Rusk Tallow"],
  ["soma", "Soma Brindle"],
  ["teel", "Teel Harrow"],
  ["ulla", "Ulla Fenwick"],
  ["vane", "Vane Corrie"],
  ["wyck", "Wyck Oddleigh"],
  ["xand", "Xand Pelling"],
  ["yost", "Yost Carrow"],
  ["zane", "Zane Orrick"],
]) {
  CAST[uid] = session(uid, "member", false, name);
}

// The course page's Apply block is drawn to HTML: its stylesheets and Next's link stand in.
globalThis.__intakeRollingH = createElement;
const made = makeWorld("__intakeRolling", [
  ...["./apply.module.css", "./Chip.module.css", "@/features/programmes/programme.module.css"].map((name) => [name, "export default new Proxy({}, { get: (_, key) => String(key) });"]),
  ["next/link", 'export default function Link({ href, children, ...rest }) { return globalThis.__intakeRollingH("a", { href, ...rest }, children); }'],
]);
const { world, reset, call, everything, formRoute, lib, loadTs, sessionOf } = made;

const words = await lib("applications", "intakes", "words.ts");
const model = await lib("applications", "intakes", "model.ts");
const windowLib = await lib("applications", "intakes", "apply", "window.ts");
const viewLib = await lib("applications", "intakes", "view.ts");
const panelLib = await lib("applications", "intakes", "panel.ts");
const adminLoad = await lib("applications", "intakes", "adminLoad.ts");
const formWindow = await lib("applications", "applicant", "window.ts");
const normalise = await lib("applications", "normalise.ts");
const applyState = await loadTs(join("features", "courses", "perCourse", "applyState.ts"));
const ApplyBlock = (await loadTs(join("features", "courses", "perCourse", "ApplyBlock.tsx"))).default;
const applyPage = await lib("applications", "intakes", "apply", "view.ts");
const mine = await lib("applications", "intakes", "apply", "mine.ts");
const setUpModel = await lib("applications", "intakes", "setUp", "model.ts");
const setUpLoad = await lib("applications", "intakes", "setUp", "load.ts");
const confirmation = await lib("applications", "intakes", "confirmationTest.ts");
const intakeRoute = await formRoute("programmes", "[programmeId]", "intake");

const saveRoute = await formRoute("intakes", "[intakeId]", "application");
const sendRoute = await formRoute("intakes", "[intakeId]", "application", "send");
const P = { roundId: TERM, intakeId: INTAKE };
const put = (who, body) => call(who, saveRoute.PUT, P, { body });
const send = (who) => call(who, sendRoute.POST, P);
const FULL_WEEK = Array.from({ length: 7 }, () => "f".repeat(12));

/** A new person starts, answers everything, says their main campus and their week: each press through the real route. */
async function startAndFill(who) {
  const started = await put(who, { kind: "start" });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  assert.equal(started.body.created, true, `${who} had nothing started before`);
  for (const body of [
    { kind: "answers", setId: SHARED_A, answers: { hope: wordsOf(10) } },
    { kind: "answers", setId: OWN_A, answers: { explain: wordsOf(5) } },
    { kind: "week", days: FULL_WEEK },
    { kind: "campus", campus: "jubilee" },
  ]) {
    const saved = await put(who, body);
    assert.equal(saved.status, 200, `${who} saving ${body.kind}: ${JSON.stringify(saved.body)}`);
  }
}

/** The account a page loader is handed, as the session names it. */
const applicant = (uid) => ({ uid, email: CAST[uid].email, role: CAST[uid].role, displayName: CAST[uid].displayName });

const applyModel = await lib("applications", "intakes", "apply", "model.ts");
const reviewRead = await lib("applications", "intakes", "review", "read.ts");
const earlyRound = await lib("applications", "intakes", "review", "earlyRound.ts");
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const setupRoute = await formRoute("programmes", "[programmeId]", "review", "setup");
const STAFF = { roundId: TERM, programmeId: INTAKE };
const list = (who, query = "") => call(who, listRoute.GET, STAFF, { query });
const one = (who, uid) => call(who, oneRoute.GET, { ...STAFF, uid });
const rowsOf = (answer) => answer.body.view.rows.map((row) => row.uid);

/** The world's stores stamp the pinned clock, as a real server stamps its own. */
const fresh = (options) => reset(applySeed(options), { now: () => new Date() });

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------
describe("1. past its apply-by day, a course still taking applications is never called closed", () => {
  test("the one constant says rolling, and every other status keeps its words", () => {
    assert.deepEqual(words.STATUS_WORDS, {
      draft: "Not open yet",
      open: "Applications open",
      "past-deadline": "Rolling applications",
      closed: "Applications closed",
      running: "Running",
      completed: "Finished",
    });
  });

  test("a per-course intake: the words say closed only where the live check lets nobody in", () => {
    const now = new Date();
    for (const status of model.INTAKE_STATUSES) {
      for (const joinMode of ["form", "invitation"]) {
        const view = { status, joinMode, termKind: "per-course", opensAt: null };
        const taking = windowLib.intakeTaking(view, now);
        const said = words.statusWordsOf(view);
        if (taking.ok) assert.doesNotMatch(said, /closed/i, `${status}, ${joinMode}: taking, and said "${said}"`);
        if (status === "past-deadline") {
          assert.equal(said, joinMode === "form" ? "Rolling applications" : "Applications closed", `${status}, ${joinMode}`);
          assert.equal(taking.ok, joinMode === "form", "the words follow the live check exactly");
        } else {
          assert.equal(said, words.STATUS_WORDS[status], `${status}, ${joinMode}: as it always was`);
        }
        assert.equal(words.shownStatusOf(view), status === "past-deadline" && joinMode === "invitation" ? "closed" : status);
      }
    }
  });

  test("a combined form's programme past its form's close takes nothing, and is still called closed", () => {
    at(new Date(APPLY_BY.getTime() + MINUTE));
    const now = new Date();
    const stored = structuredClone(applySeed()[`admissionRounds/${ROUND}`]);
    Object.assign(stored, { status: "open", decisionsSentAt: null, decisionsSentByUid: null, archived: false, opensAt: OPENS, closesAt: APPLY_BY });
    const read = viewLib.readTerm(ROUND, stored);
    assert.equal(read?.kind, "legacy");
    const view = viewLib.intakeViewOf(read, AGI, null, now);
    assert.equal(view.status, "past-deadline", "the programme reads past its deadline while the form is switched open");
    // The form's own window refuses every save and send from here.
    assert.notEqual(formWindow.formWindowRefusal(normalise.normaliseForm(ROUND, stored), now), null);
    assert.equal(words.statusWordsOf(view), "Applications closed");
    const panel = panelLib.intakePanelOf(view, { applications: null, settings: null, leadName: null, termStart: "" });
    assert.equal(panel.statusWords, "Applications closed");
    // Before the close it is open, as it always was.
    at(new Date(APPLY_BY.getTime() - MINUTE));
    assert.equal(panelLib.intakePanelOf(viewLib.intakeViewOf(read, AGI, null, new Date()), { applications: null, settings: null, leadName: null, termStart: "" }).statusWords, "Applications open");
  });

  test("the admin's panel and term page of a per-course intake read past its apply-by say rolling, and closed after its closing time", async () => {
    fresh({ intake: { opensAt: OPENS, applyBy: APPLY_BY, rollingEndsAt: CLOSES } });
    const panelAt = async (instant) => {
      at(instant);
      return adminLoad.loadIntakePanel(world.db, TERM, INTAKE, new Date());
    };
    const before = await panelAt(new Date(APPLY_BY.getTime() - MINUTE));
    assert.deepEqual([before.status, before.statusWords], ["open", "Applications open"]);
    const late = await panelAt(new Date(APPLY_BY.getTime() + MINUTE));
    assert.deepEqual([late.status, late.statusWords], ["past-deadline", "Rolling applications"]);
    const term = await adminLoad.loadTermPage(world.db, TERM, new Date());
    assert.equal(term.intakes.find((intake) => intake.intakeId === INTAKE).statusWords, "Rolling applications");
    const shut = await panelAt(new Date(CLOSES.getTime() + MINUTE));
    assert.deepEqual([shut.status, shut.statusWords], ["closed", "Applications closed"]);
  });

  test("the term page draws a course still taking applications in open's tone, and one that is closed in closed's", () => {
    const page = readFileSync(join(REPO, "src/features/courses/PerCourseTermPage.tsx"), "utf8");
    assert.match(page, /"past-deadline": "accent",/);
    assert.match(page, /open: "accent",/);
    assert.match(page, /closed: "neutral",/);
    assert.match(page, /<Chip tone=\{TONE\[shownStatusOf\(intake\)\]\}>\{intake\.statusWords\}<\/Chip>/);
  });

  test("every screen draws an intake's status words through statusWordsOf, never by indexing the status itself", () => {
    // The intake's words, wherever they are imported under that name. Other features keep a STATUS_WORDS of their own.
    const INTAKE_WORDS = /import\s*\{[^}]*\bSTATUS_WORDS\b[^}]*\}\s*from\s*"(?:@\/lib\/applications\/intakes\/words|\.\/words|\.\.\/words|\.\.\/\.\.\/words)"/;
    /** Files that read the constant itself, each with why. */
    const READS_THE_CONSTANT = {
      "src/lib/applications/intakes/stands.ts":
        "keys the four words by where the applications stand (`applicationsStandOf`), which already reads rolling for a per-course intake past its apply-by day",
    };
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk(join(REPO, "src"));
    const found = files
      .filter((path) => INTAKE_WORDS.test(stripSource(readFileSync(path, "utf8"), { keepStrings: true })))
      .map((path) => relative(REPO, path).split("\\").join("/"))
      .sort();
    assert.ok(files.length > 500, "the walk of src found too few files");
    assert.deepEqual(found, Object.keys(READS_THE_CONSTANT).sort(), "a file reads the intake's STATUS_WORDS itself: draw them through statusWordsOf, or list it with why");
    for (const [path, why] of Object.entries(READS_THE_CONSTANT)) assert.ok(why.length > 30, `${path} needs a reason`);
    // The words module indexes it in one place: statusWordsOf.
    const own = stripSource(readFileSync(join(REPO, "src/lib/applications/intakes/words.ts"), "utf8"), { keepStrings: true });
    assert.equal(own.split("STATUS_WORDS[").length - 1, 1);
  });
});

// ---------------------------------------------------------------------------
describe("2. Hear back by a day is told only where it is true for the reader", () => {
  const DECIDE_BY = "2027-02-09";
  const HEAR = "Hear back by Tue 9 Feb";
  const MINUTE_BEFORE = new Date(APPLY_BY.getTime() - MINUTE);
  const MINUTE_AFTER = new Date(APPLY_BY.getTime() + MINUTE);

  test("the one function: ahead of the apply-by instant to anybody; after it only to a person who sent by then", () => {
    const told = (now, sentAt, applyBy = APPLY_BY) => applyState.hearBackFor(DECIDE_BY, { applyBy, now, sentAt });
    // Ahead of it, and at the very instant (a send then is on time, as the send marks it).
    for (const sentAt of [null, MINUTE_BEFORE]) {
      assert.equal(told(MINUTE_BEFORE, sentAt), HEAR);
      assert.equal(told(APPLY_BY, sentAt), HEAR);
    }
    // After it: nobody's application, a draft (no sent time), or sent late: no day.
    assert.equal(told(MINUTE_AFTER, null), null, "a visitor, somebody with nothing started, or a draft");
    assert.equal(told(MINUTE_AFTER, MINUTE_AFTER), null, "sent after the instant");
    assert.equal(told(new Date(CLOSES.getTime() + DAY), new Date(APPLY_BY.getTime() + 1)), null, "sent a millisecond late");
    // After it, to somebody who sent by then.
    assert.equal(told(MINUTE_AFTER, MINUTE_BEFORE), HEAR);
    assert.equal(told(MINUTE_AFTER, APPLY_BY), HEAR, "sent at the very instant");
    // No apply-by instant set: as it always was.
    assert.equal(told(MINUTE_AFTER, null, null), HEAR);
    // Nothing to say, or no clock to say it by.
    assert.equal(applyState.hearBackFor(null, { applyBy: APPLY_BY, now: MINUTE_BEFORE, sentAt: null }), null);
    assert.equal(applyState.hearBackFor("2027-02-30", { applyBy: APPLY_BY, now: MINUTE_BEFORE, sentAt: null }), null);
    assert.equal(applyState.hearBackFor(DECIDE_BY, { applyBy: APPLY_BY, now: new Date(Number.NaN), sentAt: null }), null);
    assert.equal(applyState.hearBackFor(DECIDE_BY, { applyBy: APPLY_BY, now: undefined, sentAt: null }), null);
    assert.equal(applyState.hearBackFor(DECIDE_BY, { applyBy: new Date(Number.NaN), now: MINUTE_BEFORE, sentAt: null }), null);
  });

  test("the course page's Apply block: the day before the apply-by instant, none after it, and the six states keep their words", () => {
    const base = { termId: TERM, intakeId: INTAKE, courseId: "a-course", opensAt: OPENS, applyBy: APPLY_BY, resultsBy: DECIDE_BY, mine: null };
    const view = (over) => applyState.applyView({ ...base, ...over });
    const started = { stage: "started", sectionsDone: 2, sectionsTotal: 5, sentAt: null };
    const sent = (when) => ({ stage: "sent", sectionsDone: 5, sectionsTotal: 5, sentAt: when.toISOString() });
    const before = {
      1: view({ stage: "not-open", now: OPENS }),
      2: view({ stage: "open", now: MINUTE_BEFORE }),
      3: view({ stage: "open", mine: started, now: MINUTE_BEFORE }),
    };
    for (const [state, drawn] of Object.entries(before)) {
      assert.equal(drawn.state, Number(state));
      assert.equal(drawn.hearBack, HEAR, `state ${state} before the apply-by instant`);
    }
    const after = {
      3: view({ stage: "past-apply-by", mine: started, now: MINUTE_AFTER }),
      5: view({ stage: "past-apply-by", now: MINUTE_AFTER }),
      4: view({ stage: "past-apply-by", mine: sent(MINUTE_BEFORE), now: MINUTE_AFTER }),
      6: view({ stage: "closed", now: new Date(CLOSES.getTime() + MINUTE) }),
    };
    for (const [state, drawn] of Object.entries(after)) {
      assert.equal(drawn.state, Number(state));
      assert.equal(drawn.hearBack, null, `state ${state} after the apply-by instant`);
    }
    // State 5's own words are as they were.
    assert.equal(after[5].label, "Apply now");
    assert.equal(after[5].line, "Still open · Review not guaranteed");
    assert.equal(after[5].note, "We read late applications when we can. Applying by Fri 22 Jan was the safe bet.");
    assert.equal(after[3].line, "2 of 5 sections done · Still open");
    // State 4 never drew the day, before the instant or after it.
    assert.equal(view({ stage: "open", mine: sent(MINUTE_BEFORE), now: MINUTE_BEFORE }).hearBack, null);
    // Drawn: the top and the foot carry the day before the instant, and neither does after it.
    for (const placement of ["hero", "foot"]) {
      assert.ok(renderToStaticMarkup(createElement(ApplyBlock, { view: before[2], placement, courseName: "A course" })).includes(HEAR), placement);
      assert.ok(!renderToStaticMarkup(createElement(ApplyBlock, { view: after[5], placement, courseName: "A course" })).includes("Hear back"), placement);
    }
  });

  test("the page hands the block the moment it is drawn, and the words are said by the one function alone", () => {
    const page = readFileSync(join(REPO, "src/features/courses/perCourse/PerCoursePage.tsx"), "utf8");
    assert.match(page, /applyView\(\{[^}]*\bnow,\s*\}\)/);
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk(join(REPO, "src"));
    const calls = [];
    for (const path of files) {
      const code = stripSource(readFileSync(path, "utf8"), { keepStrings: true });
      const rel = relative(REPO, path).split("\\").join("/");
      for (const found of code.matchAll(/\bhearBackWords\(|Hear back by/g)) calls.push(`${rel}: ${found[0]}`);
    }
    assert.deepEqual(calls.sort(), [
      "src/features/courses/perCourse/applyState.ts: Hear back by",
      "src/features/courses/perCourse/applyState.ts: hearBackWords(",
      "src/features/courses/perCourse/applyState.ts: hearBackWords(",
    ], "the day is worded by `hearBackWords` and asked for through `hearBackFor` alone");
    const state = stripSource(readFileSync(join(REPO, "src/features/courses/perCourse/applyState.ts"), "utf8"), { keepStrings: true });
    assert.equal(state.split("hearBackFor(").length - 1, 2, "defined once, and asked by applyView once");
  });

  test("a person who sends after the apply-by instant reads no day on the apply page, their own page, the Home line or the receipt", async () => {
    fresh({ intake: { opensAt: OPENS, applyBy: APPLY_BY, rollingEndsAt: CLOSES, resultsBy: DECIDE_BY } });
    at(MINUTE_AFTER);
    const dayWords = /Hear back|Tue 9 Feb|9 Feb|2027-02-09/;
    const page = await applyPage.loadApplyPage(world.db, applicant("pell"), TERM, INTAKE, new Date());
    assert.equal(page.state, "form");
    assert.equal(page.props.late, true, "the apply page says it is late");
    assert.doesNotMatch(JSON.stringify(page.props), dayWords, "the apply page and its header tell no day");
    await startAndFill("pell");
    const sent = await send("pell");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const own = await mine.loadOwnApplicationPage(world.db, applicant("pell"), TERM, INTAKE, new Date());
    assert.equal(own.state, "sent");
    assert.doesNotMatch(JSON.stringify(own), dayWords, "their own application's page tells no day");
    const lines = await mine.listOwnIntakeApplications(world.db, "pell", new Date());
    assert.equal(lines.length, 1);
    assert.doesNotMatch(JSON.stringify(lines), dayWords, "the Home line tells no day");
    assert.equal(world.mail.length, 1, "one receipt");
    const receipt = renderToStaticMarkup(world.mail[0].react);
    assert.doesNotMatch(`${world.mail[0].subject} ${receipt}`, dayWords, "the receipt tells no day");
  });
});

// ---------------------------------------------------------------------------
describe("3. a new person can start, save and send after the apply-by day, up to the closing time and not after, and reviewers get it", () => {
  const rolling = { intake: { opensAt: OPENS, applyBy: APPLY_BY, rollingEndsAt: CLOSES } };

  /** Start, save and send as a new person at this instant, and what was stored. */
  async function applyAt(instant, who) {
    at(instant);
    assert.equal(world.db.read(appPath(who)), undefined, `${who} has nothing started`);
    await startAndFill(who);
    const mailBefore = world.mail.length;
    const sent = await send(who);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const stored = world.db.read(appPath(who));
    assert.equal(stored.stage, "sent");
    assert.equal(new Date(stored.sentAt).getTime(), instant.getTime(), "sent at the pinned instant");
    assert.equal(world.mail.length, mailBefore + 1, "one receipt");
    assert.equal(world.mail.at(-1).to, CAST[who].email);
    return stored;
  }

  test("one minute after the apply-by instant: started, saved and sent, marked late", async () => {
    fresh(rolling);
    const stored = await applyAt(new Date(APPLY_BY.getTime() + MINUTE), "quon");
    assert.equal(stored.afterDeadline, true);
  });

  test("one minute before the closing time: started, saved and sent, marked late", async () => {
    fresh(rolling);
    const stored = await applyAt(new Date(CLOSES.getTime() - MINUTE), "rusk");
    assert.equal(stored.afterDeadline, true);
  });

  test("one minute after the closing time: the start, a save and a send are each refused, and nothing is written or emailed", async () => {
    fresh(rolling);
    // Somebody who started late and had not sent by the close.
    at(new Date(CLOSES.getTime() - 2 * MINUTE));
    await startAndFill("teel");
    at(new Date(CLOSES.getTime() + MINUTE));
    const before = everything();
    const mailBefore = world.mail.length;
    const tries = [
      ["a new person starts", () => put("soma", { kind: "start" })],
      ["a new person saves an answer", () => put("soma", { kind: "answers", setId: OWN_A, answers: { explain: wordsOf(4) } })],
      ["a draft is saved", () => put("teel", { kind: "answers", setId: OWN_A, answers: { explain: wordsOf(7) } })],
      ["a draft is sent", () => send("teel")],
    ];
    for (const [what, attempt] of tries) {
      const refused = await attempt();
      assert.equal(refused.status, 403, `${what}: ${JSON.stringify(refused.body)}`);
      assert.equal(refused.body.error, applyModel.HAVE_CLOSED, what);
      assert.equal(refused.body.error, "Applications for this course have closed.");
    }
    assert.equal(everything(), before, "nothing was written");
    assert.equal(world.mail.length, mailBefore, "nobody was emailed");
    assert.equal(world.db.read(appPath("soma")), undefined);
    assert.equal(world.db.read(appPath("teel")).stage, "started");
  });

  test("with no closing time set, one is still taken long after the apply-by instant", async () => {
    fresh({ intake: { opensAt: OPENS, applyBy: APPLY_BY, rollingEndsAt: null } });
    const stored = await applyAt(new Date(APPLY_BY.getTime() + 40 * DAY), "ulla");
    assert.equal(stored.afterDeadline, true);
  });

  /** One sent on time and one sent late, both new people, through the routes. */
  async function onTimeAndLate(options = rolling) {
    fresh(options);
    const onTime = await applyAt(new Date(APPLY_BY.getTime() - MINUTE), "vane");
    assert.equal(onTime.afterDeadline, false, "sent before the apply-by instant");
    const late = await applyAt(new Date(APPLY_BY.getTime() + MINUTE), "wyck");
    assert.equal(late.afterDeadline, true);
    at(new Date(APPLY_BY.getTime() + 2 * MINUTE));
  }

  test("what is sent late is in the reviewer's queue and the lead's list, marked late, after the ones sent on time", async () => {
    await onTimeAndLate();
    // The intake's reviewer.
    const queue = await list("lloyd");
    assert.equal(queue.status, 200, JSON.stringify(queue.body));
    assert.equal(queue.body.role, "reviewer");
    assert.equal(queue.body.view.kind, "queue");
    assert.deepEqual(rowsOf(queue), ["vane", "wyck"], "on time first, then after the deadline");
    const byUid = Object.fromEntries(queue.body.view.rows.map((row) => [row.uid, row]));
    assert.equal(byUid.wyck.afterDeadline, true);
    assert.equal(byUid.vane.afterDeadline, false);
    assert.deepEqual([queue.body.view.left, queue.body.view.total, queue.body.view.next], [2, 2, "vane"]);
    const opened = await one("lloyd", "wyck");
    assert.equal(opened.status, 200, JSON.stringify(opened.body));
    assert.equal(opened.body.application.afterDeadline, true);
    assert.equal(opened.body.application.sentLine, "Sent 22 Jan 2027 · after the deadline");
    assert.equal((await one("lloyd", "vane")).body.application.sentLine, "Sent 22 Jan 2027");
    // The intake's lead, and an admin, on the deciders' list.
    for (const who of ["tess", "zach"]) {
      const all = await list(who, "?view=all");
      assert.equal(all.status, 200, `${who}: ${JSON.stringify(all.body)}`);
      const rows = Object.fromEntries(all.body.view.rows.map((row) => [row.uid, row]));
      assert.ok(rows.wyck && rows.vane, `${who} lists both`);
      assert.ok(rows.wyck.tags.includes("After the deadline"), who);
      assert.ok(!rows.vane.tags.includes("After the deadline"), who);
      assert.equal(rows.wyck.sentLine, "Sent 22 Jan 2027 · after the deadline", who);
      assert.deepEqual(rowsOf(await list(who, "?view=all&late=1")), ["wyck"], `${who}: Only after the deadline`);
    }
    // Nobody else is given it: the lead of another intake and a member on nothing read "Not found".
    for (const who of ["nadia", "nobody"]) assert.equal((await one(who, "wyck")).status, 404, who);
  });

  test("it counts in the numbers: Review N for the reviewer and the lead, and the early round's line says it came since", async () => {
    await onTimeAndLate();
    const now = new Date();
    assert.equal(await reviewRead.readIntakeWaiting(world.db, sessionOf("lloyd"), TERM, INTAKE), 2);
    assert.equal(await reviewRead.readIntakeWaiting(world.db, sessionOf("tess"), TERM, INTAKE), 2);
    assert.deepEqual(await earlyRound.readEarlyRound(world.db, sessionOf("tess"), TERM, INTAKE, now), {
      early: "Early round: 1 sent by Fri 22 Jan. Decisions by Sat 6 Feb.",
      rolling: "Rolling: 1 since.",
    });
  });

  test("in batches, what is sent late waits in no batch, the lead reads it, and Split deals it to a reviewer", async () => {
    const batched = structuredClone(rolling);
    await onTimeAndLate(batched);
    world.db.poke(settingsPath(INTAKE), { reviewMode: "batches", batches: [{ id: "batch-a", label: "Batch A", reviewerUids: ["lloyd"], applicantUids: ["vane"] }] });
    assert.deepEqual(rowsOf(await list("lloyd")), ["vane"], "a reviewer reads only their batch");
    assert.equal((await one("lloyd", "wyck")).status, 404);
    assert.deepEqual(rowsOf(await list("tess", "?view=all")).sort(), ["vane", "wyck"], "the lead reads it at once");
    const split = await call("tess", setupRoute.PUT, STAFF, { body: { kind: "split" } });
    assert.equal(split.status, 200, JSON.stringify(split.body));
    assert.deepEqual(world.db.read(settingsPath(INTAKE)).batches[0].applicantUids, ["vane", "wyck"], "dealt into the batch there is, moving nothing");
    assert.deepEqual(rowsOf(await list("lloyd")), ["vane", "wyck"]);
    assert.equal((await one("lloyd", "wyck")).body.application.afterDeadline, true);
  });
});

// ---------------------------------------------------------------------------
describe("4. the admin's intake tab says about applications what the Settings tab says, and does what it does", () => {
  const rolling = { intake: { opensAt: OPENS, applyBy: APPLY_BY, rollingEndsAt: CLOSES } };
  const configure = (body) => call("zach", intakeRoute.PUT, STAFF, { body });
  const OPEN_CARD = {
    stat: "Open",
    sentence: "Open, so people can apply. Closing them takes the Apply button away. Nobody is emailed.",
    button: { label: "Close applications", body: { applications: "closed" } },
  };
  const CLOSED_BY_THE_DAY = {
    stat: "Closed on Fri 29 Jan",
    sentence: "Closed on Fri 29 Jan, so nobody new can apply. Opening them again puts the Apply button back. Nobody is emailed.",
    button: { label: "Open applications again", body: { applications: "open", rollingEndsAt: null } },
  };

  /**
   * The intake tab's card as the course's page reads it (the panel, and the function the tab draws it from), held to
   * be exactly what the Settings tab says and sends, read at the same instant through its own loader.
   */
  async function bothTabs() {
    const now = new Date();
    const panel = await adminLoad.loadIntakePanel(world.db, TERM, INTAKE, now);
    const setUp = await setUpLoad.loadIntakeSetUp(world.db, sessionOf("zach"), TERM, INTAKE, now);
    assert.equal(setUp.status, "ok");
    const settings = { stat: setUpModel.byApplicationWords(setUp.view, now), ...setUpModel.applicationsRow(setUp.view, now) };
    const card = setUpModel.applicationsCardOf(panel, now);
    assert.deepEqual(card, settings, "the intake tab says and sends what Settings says and sends");
    return { panel, card };
  }

  /** A new person starts an application through the real route: the course is taking. */
  async function takes(who) {
    const started = await put(who, { kind: "start" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.created, true);
  }

  /** The confirmation email's test, current for the wording as it stands: reopening a switch turned off asks for one. */
  function plantCurrentTest() {
    const stored = world.db.read(settingsPath(INTAKE));
    const wording = confirmation.confirmationWordingFingerprint({ outcomeWording: stored.outcomeWording ?? {} });
    world.db.poke(settingsPath(INTAKE), { emailTests: { confirmation: { byUid: "zach", at: OPENS, wording } } });
  }

  test("the panel carries the closing time, and nothing else new", async () => {
    fresh(rolling);
    at(new Date(APPLY_BY.getTime() + MINUTE));
    const panel = await adminLoad.loadIntakePanel(world.db, TERM, INTAKE, new Date());
    assert.equal(panel.rollingEndsAt, CLOSES.toISOString());
    fresh({ intake: { opensAt: OPENS, applyBy: APPLY_BY, rollingEndsAt: null } });
    assert.equal((await adminLoad.loadIntakePanel(world.db, TERM, INTAKE, new Date())).rollingEndsAt, null);
  });

  test("switched on and taking, then past the apply-by instant and before the closing time: open, with Close offered", async () => {
    fresh(rolling);
    at(new Date(APPLY_BY.getTime() - MINUTE));
    const before = await bothTabs();
    assert.deepEqual(before.card, OPEN_CARD);
    assert.equal(before.panel.statusWords, "Applications open");
    at(new Date(APPLY_BY.getTime() + MINUTE));
    const rollingNow = await bothTabs();
    assert.deepEqual(rollingNow.card, OPEN_CARD, "rolling is open");
    assert.equal(rollingNow.panel.statusWords, "Rolling applications");
    at(new Date(CLOSES.getTime() - MINUTE));
    assert.deepEqual((await bothTabs()).card, OPEN_CARD, "a minute before the closing time");
  });

  test("the closing time passed with the switch on: closed on its day, no Close, and its reopening clears the day and takes again", async () => {
    fresh(rolling);
    at(new Date(CLOSES.getTime() + MINUTE));
    const shut = await bothTabs();
    assert.deepEqual(shut.card, CLOSED_BY_THE_DAY);
    assert.equal(shut.panel.statusWords, "Applications closed", "Where it stands says the same");
    // The press the card offers, through the real route, as an admin.
    const saved = await configure(shut.card.button.body);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].rollingEndsAt, null, "the passed day is cleared");
    // The note drawn after the press is where the intake stands in the route's answer: taking, late.
    assert.deepEqual([saved.body.intake.status, saved.body.intake.statusWords], ["past-deadline", "Rolling applications"]);
    assert.deepEqual(setUpModel.applicationsCardOf(saved.body.intake, new Date()), OPEN_CARD);
    assert.deepEqual((await bothTabs()).card, OPEN_CARD);
    await takes("xand");
    assert.deepEqual(world.mail, [], "nobody is emailed by the press");
  });

  test("the switch off with the closing time passed: one press turns it on and clears the day, on both tabs, and a new person starts, saves and sends", async () => {
    fresh({ intake: { ...rolling.intake, applications: "closed" } });
    plantCurrentTest();
    at(new Date(CLOSES.getTime() + MINUTE));
    const off = await bothTabs();
    assert.deepEqual(off.card, {
      stat: "Closed",
      sentence: "Closed, so nobody new can apply. Opening them again puts the Apply button back. Nobody is emailed.",
      button: { label: "Open applications again", body: { applications: "open", rollingEndsAt: null } },
    });
    assert.equal(off.panel.statusWords, "Applications closed");
    const saved = await configure(off.card.button.body);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const stored = world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE];
    assert.deepEqual([stored.applications, stored.rollingEndsAt], ["open", null], "the switch is on and the passed day is cleared, in one press");
    // The note drawn after the press is the route's own words for what was saved: taking, late.
    assert.deepEqual([saved.body.intake.status, saved.body.intake.statusWords], ["past-deadline", "Rolling applications"]);
    assert.deepEqual((await bothTabs()).card, OPEN_CARD);
    // Taking: a new person starts, saves and sends through the real routes, with the clock pinned.
    assert.equal(world.db.read(appPath("yost")), undefined, "yost has nothing started");
    await startAndFill("yost");
    const sent = await send("yost");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.deepEqual([world.db.read(appPath("yost")).stage, world.db.read(appPath("yost")).afterDeadline], ["sent", true]);
    assert.deepEqual(world.mail.map((mail) => mail.to), [CAST.yost.email], "only the receipt to the new person: nobody is emailed by the press");
  });

  test("the switch off with the closing time still ahead: the press turns it on and keeps the day", async () => {
    fresh({ intake: { ...rolling.intake, applications: "closed" } });
    plantCurrentTest();
    at(new Date(APPLY_BY.getTime() + MINUTE));
    const off = await bothTabs();
    assert.deepEqual(off.card, {
      stat: "Closed",
      sentence: "Closed, so nobody new can apply. Opening them again puts the Apply button back. Nobody is emailed.",
      button: { label: "Open applications again", body: { applications: "open" } },
    });
    const saved = await configure(off.card.button.body);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const stored = world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE];
    assert.equal(stored.applications, "open");
    assert.equal(new Date(stored.rollingEndsAt).getTime(), CLOSES.getTime(), "a closing day still ahead is kept");
    assert.deepEqual([saved.body.intake.status, saved.body.intake.statusWords, saved.body.intake.rollingEndsAt], ["past-deadline", "Rolling applications", CLOSES.toISOString()]);
    assert.deepEqual((await bothTabs()).card, OPEN_CARD);
    await takes("zane");
  });

  test("a draft, a course opening on a day ahead, one joined by invitation and a combined form's programme, each as Settings says", async () => {
    fresh({ intake: { ...rolling.intake, applications: "draft" } });
    at(new Date(OPENS.getTime() + DAY));
    const draft = await bothTabs();
    assert.deepEqual(draft.card, {
      stat: "Not open yet",
      sentence: "Not open yet. Opening them puts the Apply button on the course’s page. Nobody is emailed.",
      button: { label: "Open applications", body: { applications: "open" } },
    });
    assert.equal(draft.panel.statusWords, "Not open yet", "Where it stands as before");
    fresh(rolling);
    at(new Date(OPENS.getTime() - DAY));
    assert.deepEqual((await bothTabs()).card, { stat: "Not open yet", sentence: "Not open yet. They open on Mon 11 Jan, 8:30am.", button: null });
    // Joined by invitation: no press to offer, and Where it stands is as it was.
    fresh({ intake: { ...rolling.intake, applications: "draft", joinMode: "invitation" } });
    at(new Date(APPLY_BY.getTime() + MINUTE));
    const invitation = await bothTabs();
    assert.deepEqual(invitation.card, { stat: "Off", sentence: "This course is joined by invitation, so it has no applications to open.", button: null });
    assert.equal(invitation.panel.statusWords, "Not open yet");
    // A combined form's programme has no switch and no card; Where it stands is as it was.
    const stored = structuredClone(applySeed()[`admissionRounds/${ROUND}`]);
    Object.assign(stored, { status: "open", decisionsSentAt: null, decisionsSentByUid: null, archived: false, opensAt: OPENS, closesAt: APPLY_BY });
    const legacy = panelLib.intakePanelOf(viewLib.intakeViewOf(viewLib.readTerm(ROUND, stored), AGI, null, new Date()), {
      applications: null,
      settings: null,
      leadName: null,
      termStart: "",
    });
    assert.equal(legacy.rollingEndsAt, null);
    assert.equal(setUpModel.applicationsCardOf(legacy, new Date()), null);
    assert.equal(legacy.statusWords, "Applications closed");
  });

  test("the tab draws its card, its stat and its press from that one function, at the page's clock, and notes the route's answer", () => {
    const tab = stripSource(readFileSync(join(REPO, "src/features/courses/IntakeTab.tsx"), "utf8"), { keepStrings: true });
    assert.match(tab, /const card = perCourse \? applicationsCardOf\(current, new Date\(now\)\) : null;/);
    assert.match(tab, /<Stat label="Applications">\{card\.stat\}<\/Stat>/);
    assert.match(tab, /<p className=\{styles\.quietNote\}>\{card\.sentence\}<\/p>/);
    assert.match(tab, /onClick=\{\(\) => save\("switch", press\.body, \(saved\) => saved\.statusWords\)\}/);
    assert.match(tab, /\{press\.label\}/);
    assert.doesNotMatch(tab, /switchState === "(?:open|closed)" \?/, "nothing on the card is decided from the switch alone");
    assert.doesNotMatch(tab, /"Applications (?:open|closed)"/, "the note after a press is the route's answer, never a word of the tab's own");
    const page = readFileSync(join(REPO, "src/app/(app)/admin/courses/[courseId]/page.tsx"), "utf8");
    assert.match(page, /loadCoursePanels\(db, courseId, now\)/);
    assert.match(page, /now=\{now\.toISOString\(\)\}/);
  });

  test("the card's presses are worded in one place, and the tab's old sentences are nowhere", () => {
    /** Files whose code says one of the two presses, each with why. */
    const SAYS_THE_PRESSES = {
      "src/lib/applications/intakes/setUp/model.ts": "`applicationsRow`, the one place an intake's card and Settings read the presses from",
      "src/lib/applications/lifecycle/view.ts": "a combined form's own close, confirmed in its own dialog: a form's switch, never an intake's",
    };
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk(join(REPO, "src"));
    assert.ok(files.length > 500, "the walk of src found too few files");
    const found = new Set();
    for (const path of files) {
      const code = stripSource(readFileSync(path, "utf8"), { keepStrings: true });
      const rel = relative(REPO, path).split("\\").join("/");
      if (/Open applications again|Close applications\b/.test(code)) found.add(rel);
      assert.doesNotMatch(code, /Applications are open\. Closing them|Applications are closed\. You can open them again|They open when you press the button/, rel);
    }
    assert.deepEqual([...found].sort(), Object.keys(SAYS_THE_PRESSES).sort(), "a file words an Applications press itself: draw it from applicationsCardOf, or list it with why");
    assert.equal(words.SWITCH_WORDS, undefined, "the switch's own words are gone: the stat is Settings' word");
  });
});
