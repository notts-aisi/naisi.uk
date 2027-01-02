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
 */
import { describe, test, mock } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { INTAKE, TERM, applySeed } from "./lib/intakeApplyWorld.mjs";
import { AGI, ROUND } from "./lib/perCourseTermWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";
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

const made = makeWorld("__intakeRolling");
const { world, reset, lib } = made;

const words = await lib("applications", "intakes", "words.ts");
const model = await lib("applications", "intakes", "model.ts");
const windowLib = await lib("applications", "intakes", "apply", "window.ts");
const viewLib = await lib("applications", "intakes", "view.ts");
const panelLib = await lib("applications", "intakes", "panel.ts");
const adminLoad = await lib("applications", "intakes", "adminLoad.ts");
const formWindow = await lib("applications", "applicant", "window.ts");
const normalise = await lib("applications", "normalise.ts");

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
