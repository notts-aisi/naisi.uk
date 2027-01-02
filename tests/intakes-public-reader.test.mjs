/**
 * WHAT A VISITOR MAY BE TOLD ABOUT THE TERMS WHOSE COURSES EACH TAKE THEIR OWN
 * APPLICATIONS, AND HOW THE PAGES DRAW IT.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What is held
 *
 * 1. THE PUBLIC READER PROJECTS FIELD BY FIELD. Every private field of a term
 *    and its intakes (who leads, who reviews, places, group size, email
 *    wording, how it is reviewed) is planted with a value nobody could
 *    guess, and the reader's whole output is searched for each of them. Its
 *    imports are walked: nothing that reads a review, a decision or an
 *    application.
 * 2. WHAT IS SHOWN. A draft intake, an intake of an unpublished course, an
 *    intake taken off its term, an archived term and a term with nothing
 *    shown are invisible; an invitation-only intake is shown only beside an
 *    intake that takes applications; the public term is the one whose first
 *    day is latest; a course's current intake is the one on it, else its most
 *    recent.
 * 3. WHERE AN INTAKE IS follows its switch and its dates, and fails closed.
 * 4. THE APPLY BUTTON draws all six states and the invitation state from
 *    props, and sends nobody to a page that does not exist.
 * 5. THE TIMELINE draws from data for two differently shaped courses, with no
 *    code that knows either, and flipping `timelineStyle` flips the drawing.
 * 6. THE PAGES: a course whose current intake is of such a term is drawn by
 *    the new page and every other course by the old one; `/courses`, the home
 *    page and `/incubator` ask the reader and fall back to what they drew
 *    before; a public client component takes fields, never a document.
 * 7. THE COURSE PAGE RECORD'S NEW WORDS go through its existing route and
 *    normaliser, each optional, capped and refused when over.
 * 8. THE SHORT LINK BACK: the mailing list records which course it was for in
 *    the subscription's existing `source`, in a closed shape.
 *
 * Real: the reader, the view, the words and the arithmetic. Faked: `server-only`,
 * the Admin SDK handle, and (for the markup) the stylesheets, `next/link` and
 * the crest.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";
import {
  COURSE,
  COURSE_TWO,
  INTAKE,
  INTAKE_TWO,
  RUN,
  RUN_TWO,
  TERM,
  WHILE_SPRING_OPEN,
  intakeEntry,
  termDoc,
  termSeed,
} from "./lib/perCourseTermWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = (...parts) => readFileSync(join(REPO_ROOT, ...parts), "utf8");

const made = makeWorld("__publicIntakes");
const { world, reset, lib, loadTs } = made;
const pub = await lib("applications", "intakes", "public.ts");
const apply = await loadTs("features/courses/perCourse/applyState.ts");
const tl = await loadTs("features/courses/perCourse/timelineWords.ts");
const words = await loadTs("features/courses/perCourse/intakeWords.ts");
const attribution = await loadTs("lib/campaign/attribution.ts");
const coursePages = await loadTs("lib/firestore/coursePages.ts");
const route = await loadTs("app/api/courses/[courseId]/page/route.ts");

// ---------------------------------------------------------------------------
// A world with the second intake switched on, and the values nobody may be told
// ---------------------------------------------------------------------------

const PLANTED = {
  lead: "PLANTED-LEAD-UID-7f3a",
  reviewer: "PLANTED-REVIEWER-UID-91c2",
  places: 424242,
  groupSize: "PLANTED-GROUP-SIZE-5d1e",
  groupCount: 919191,
  wording: "PLANTED-EMAIL-WORDING-a8b4",
  outcome: "PLANTED-OUTCOME-WORDING-33e0",
  reviewNeeded: 7373,
  batch: "PLANTED-BATCH-LABEL-2c9d",
  testUid: "PLANTED-EMAIL-TEST-UID-0b6e",
  testWording: "PLANTED-EMAIL-TEST-FINGERPRINT-c41f",
  locked: "2031-07-07",
  author: "PLANTED-TERM-AUTHOR-UID-6aa3",
  decider: "PLANTED-FINAL-DECIDER-UID-d2e8",
  termReviewer: "PLANTED-TERM-REVIEWER-UID-8f10",
  sharedLocked: "2032-08-08",
};

const EIGHT = {
  phases: [
    { id: "readings", name: "Readings and discussion", colour: "programme" },
    { id: "project", name: "Your project", colour: "second" },
  ],
  weeks: [1, 2, 3, 4, 5, 6, 7, 8].map((number) => ({
    number,
    title: `Week ${number} title`,
    phaseId: number <= 6 ? "readings" : "project",
    summary: number === 3 ? "Why the third week matters." : "",
  })),
};

const SIX = {
  phases: [{ id: "sprint", name: "The sprint", colour: "programme" }],
  weeks: [1, 2, 3, 4, 5, 6].map((number) => ({ number, title: "", phaseId: "sprint", summary: "" })),
};

function settingsDoc(termId, intakeId, timeline) {
  return {
    termId,
    intakeId,
    timeline,
    reviewMode: "batches",
    reviewsNeeded: PLANTED.reviewNeeded,
    batches: [{ id: "first", label: PLANTED.batch, sentBy: null }],
    emailTests: { accept: { byUid: PLANTED.testUid, at: new Date("2027-01-05T10:00:00Z"), wording: PLANTED.testWording } },
    outcomeWording: { accept: { subject: PLANTED.outcome, body: PLANTED.outcome } },
    questionsLockedAt: new Date(`${PLANTED.locked}T07:07:07Z`),
  };
}

/** Spring 2027 with both intakes switched on, every private field planted, and two timelines. */
function planted({ term = {}, first = {}, second = {} } = {}) {
  const store = reset(
    termSeed({
      term: {
        programmes: {
          [INTAKE]: intakeEntry({
            leadUid: PLANTED.lead,
            reviewerUids: [PLANTED.reviewer],
            places: PLANTED.places,
            groupSize: PLANTED.groupSize,
            groupCount: PLANTED.groupCount,
            emailWording: { accepted: { subject: PLANTED.wording, body: PLANTED.wording } },
            pitch: "A line of pitch.",
            useScores: false,
            ...first,
          }),
          [INTAKE_TWO]: intakeEntry({
            name: "Alignment Research",
            shortName: "Alignment Research",
            leadUid: PLANTED.lead,
            reviewerUids: [],
            runId: RUN_TWO,
            courseId: COURSE_TWO,
            applications: "open",
            ...second,
          }),
        },
        authorUid: PLANTED.author,
        finalDeciderUid: PLANTED.decider,
        reviewerUids: [PLANTED.termReviewer],
        sharedLockedAt: new Date(`${PLANTED.sharedLocked}T08:08:08Z`),
        ...term,
      },
    }),
  );
  store.seed(`intakeSettings/${TERM}__${INTAKE}`, settingsDoc(TERM, INTAKE, EIGHT));
  store.seed(`intakeSettings/${TERM}__${INTAKE_TWO}`, settingsDoc(TERM, INTAKE_TWO, SIX));
  return store;
}

const read = (now = WHILE_SPRING_OPEN) => pub.readPublicIntakes(world.db, now);
const intakeOf = (found, id) => found.current?.intakes.find((intake) => intake.intakeId === id) ?? null;

// ---------------------------------------------------------------------------
// 1. The projection
// ---------------------------------------------------------------------------

describe("the public reader projects field by field", () => {
  test("nothing planted in any private field of the term or its intakes is in what it returns", async () => {
    planted();
    const found = await read();
    assert.equal(found.current?.intakes.length, 2, "both intakes are shown, so the search has something to search");
    const everything = JSON.stringify(found);
    for (const [what, value] of Object.entries(PLANTED)) {
      assert.ok(!everything.includes(String(value)), `${what} reached a public page's fields`);
    }
    for (const word of ["leadUid", "reviewerUids", "places", "groupSize", "groupCount", "emailWording", "reviewMode", "reviewsNeeded", "batches", "outcomeWording", "authorUid", "applicationCounts", "emailTests", "questionsLockedAt", "useScores", "finalDeciderUid", "sharedLockedAt", "byUid", "wording", "runId", "leadUid"]) {
      assert.ok(!everything.includes(`"${word}"`), `${word} is a key of what it returns`);
    }
  });

  test("each intake has exactly the named fields", async () => {
    planted();
    const found = await read();
    assert.deepEqual(Object.keys(intakeOf(found, INTAKE)).sort(), [
      "applyBy",
      "colour",
      "courseId",
      "crest",
      "facts",
      "intakeId",
      "invitesFrom",
      "joinMode",
      "kind",
      "name",
      "opensAt",
      "pitch",
      "resultsBy",
      "stage",
      "termId",
      "termLabel",
      "termStartsOn",
      "timeline",
      "week1",
      "weeklyHours",
    ]);
    assert.deepEqual(Object.keys(found.current).sort(), ["intakes", "label", "startsOn", "termId"]);
  });

  test("its timeline is the intake's own, and only the timeline of its settings is read", async () => {
    planted();
    const found = await read();
    const eight = intakeOf(found, INTAKE).timeline;
    assert.equal(eight.weeks.length, 8);
    assert.deepEqual(eight.phases.map((phase) => phase.colour), ["programme", "second"]);
    assert.equal(intakeOf(found, INTAKE_TWO).timeline.weeks.length, 6);
    assert.deepEqual(Object.keys(eight.phases[0]).sort(), ["colour", "id", "name"]);
    assert.deepEqual(Object.keys(eight.weeks[0]).sort(), ["number", "phaseId", "summary", "title"]);
  });

  test("it imports nothing that reads a review, a decision, an application or who has a role", () => {
    const text = source("src", "lib", "applications", "intakes", "public.ts");
    const imports = [...text.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);
    assert.ok(imports.length > 5, "the scan found its imports");
    // The one module with "collections" in its name it may import: the term's
    // names module, which reads nothing and builds ids, and from it only the
    // side document's name, its id builder and the id rule it is built by.
    // The staff names (`./staffCollections`) stay refused with everything else.
    const fromNames = [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']\.\/collections["']/g)];
    assert.ok(fromNames.length <= 1, "one import of the names module");
    for (const match of fromNames) {
      const names = match[1].split(",").map((name) => name.trim()).filter(Boolean).sort();
      assert.deepEqual(names, ["INTAKE_SETTINGS_COLLECTION", "intakeSettingsId", "isIdPart"], "what it takes of the names module");
    }
    for (const specifier of imports.filter((each) => each !== "./collections")) {
      assert.doesNotMatch(
        specifier,
        /review|decision|admissions\/(?!formFence)|handover|access|collections|status|programmeLead|session|users/i,
        `imports ${specifier}`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 2. What is shown
// ---------------------------------------------------------------------------

describe("what is shown", () => {
  test("a draft intake is never shown", async () => {
    planted({ second: { applications: "draft" } });
    const found = await read();
    assert.deepEqual(found.current.intakes.map((intake) => intake.intakeId), [INTAKE]);
  });

  test("an intake of a course that is not published is never shown", async () => {
    planted();
    world.db.poke(`courses/${COURSE_TWO}`, { status: "draft" });
    const found = await read();
    assert.deepEqual(found.current.intakes.map((intake) => intake.intakeId), [INTAKE]);
    world.db.poke(`courses/${COURSE.agi}`, { status: "archived" });
    const none = await read();
    assert.equal(none.current, null);
    assert.deepEqual(none.terms, []);
  });

  test("an intake taken off its term, and an archived term, show nothing", async () => {
    planted({ first: { closed: true } });
    assert.deepEqual((await read()).current.intakes.map((intake) => intake.intakeId), [INTAKE_TWO]);
    planted({ term: { archived: true } });
    assert.equal((await read()).current, null);
  });

  test("a term with nothing switched on is invisible", async () => {
    planted({ first: { applications: "draft" }, second: { applications: "draft" } });
    const found = await read();
    assert.equal(found.current, null);
    assert.deepEqual(found.terms, []);
  });

  test("an intake switched on and then closed is still shown, whatever its dates", async () => {
    planted({ first: { applications: "closed", opensAt: null, applyBy: null } });
    const found = await read();
    assert.equal(intakeOf(found, INTAKE).stage, "closed");
  });

  test("an intake by invitation is shown only beside one that takes applications", async () => {
    planted({ second: { joinMode: "invitation", kind: "incubator", applications: "draft" } });
    const beside = await read();
    assert.deepEqual(beside.current.intakes.map((intake) => intake.intakeId), [INTAKE, INTAKE_TWO]);
    assert.equal(intakeOf(beside, INTAKE_TWO).stage, "invitation");
    assert.equal(intakeOf(beside, INTAKE_TWO).joinMode, "invitation");
    // The one it is beside is a draft: nothing takes applications, so it is alone.
    planted({ first: { applications: "draft" }, second: { joinMode: "invitation", kind: "incubator", applications: "draft" } });
    assert.equal((await read()).current, null);
    // An invitation does not hold up another invitation.
    planted({
      first: { joinMode: "invitation", applications: "draft" },
      second: { joinMode: "invitation", applications: "draft" },
    });
    assert.equal((await read()).current, null);
  });

  test("the public term is the one whose first day is latest, and each course's current intake is on it", async () => {
    planted();
    const store = world.db;
    // Last term's per-course term, with the first course only.
    store.seed("admissionRounds/autumn-2026__t3rm0000", {
      ...termDoc({
        label: "Autumn 2026",
        slug: "autumn-2026",
        startsOn: "2026-09-28",
        endsOn: "2026-12-04",
        programmeIds: ["agi-autumn"],
        programmes: { "agi-autumn": intakeEntry({ applications: "closed", name: "AGI Strategy Autumn" }) },
        questionSetIds: [],
      }),
    });
    const found = await read();
    assert.deepEqual(found.terms.map((term) => term.label), ["Spring 2027", "Autumn 2026"]);
    assert.equal(found.current.label, "Spring 2027");
    assert.equal(pub.currentIntakeFor(found, COURSE.agi).termId, TERM);
    assert.equal(pub.currentIntakeFor(found, COURSE_TWO).intakeId, INTAKE_TWO);
    assert.equal(pub.currentIntakeFor(found, "no-such-course"), null);

    // A course with no shown intake on the public term is shown its most recent one.
    planted({ second: { applications: "draft" } });
    world.db.seed("admissionRounds/autumn-2026__t3rm0000", {
      ...termDoc({
        label: "Autumn 2026",
        startsOn: "2026-09-28",
        programmeIds: ["alignment-autumn"],
        programmes: {
          "alignment-autumn": intakeEntry({ applications: "closed", courseId: COURSE_TWO, runId: RUN_TWO, name: "Alignment Research" }),
        },
        questionSetIds: [],
      }),
    });
    const second = await read();
    assert.equal(second.current.label, "Spring 2027");
    assert.equal(pub.currentIntakeFor(second, COURSE_TWO).termLabel, "Autumn 2026");
  });

  test("with no per-course term at all the answer is empty, and so is the world with only Autumn's form", async () => {
    reset(termSeed());
    world.db.poke(`admissionRounds/${TERM}`, { formVersion: 2 });
    const found = await read();
    assert.deepEqual(found, pub.emptyPublicIntakeWorld());
    assert.deepEqual(found, { terms: [], current: null });
  });

  test("/incubator forwards only for exactly one shown invitation-only incubator on the public term", async () => {
    planted({ second: { joinMode: "invitation", kind: "incubator", applications: "draft" } });
    assert.equal(pub.incubatorForward(await read()).courseId, COURSE_TWO);
    // A fellowship by invitation is not an incubator.
    planted({ second: { joinMode: "invitation", kind: "fellowship", applications: "draft" } });
    assert.equal(pub.incubatorForward(await read()), null);
    // An incubator that takes applications is not forwarded either.
    planted({ second: { kind: "incubator" } });
    assert.equal(pub.incubatorForward(await read()), null);
    // Two of them: the page itself.
    planted({ second: { joinMode: "invitation", kind: "incubator", applications: "draft" } });
    world.db.poke(`admissionRounds/${TERM}`, {
      programmeIds: [INTAKE, INTAKE_TWO, "third"],
      programmes: {
        ...world.db.read(`admissionRounds/${TERM}`).programmes,
        third: intakeEntry({ joinMode: "invitation", kind: "incubator", applications: "draft", courseId: COURSE.tais, runId: RUN.tais }),
      },
    });
    assert.equal(pub.incubatorForward(await read()), null);
    assert.equal(pub.incubatorForward(pub.emptyPublicIntakeWorld()), null);
  });
});

describe("a stored value that cannot be read never shows an intake", () => {
  test("a joinMode that is present and not one of the two is not shown, whatever else it says", async () => {
    for (const bad of ["invite", 7, true, ["form"], {}, ""]) {
      planted({ second: { joinMode: bad } });
      const found = await read();
      assert.deepEqual(found.current?.intakes.map((i) => i.intakeId) ?? [], [INTAKE], `joinMode ${JSON.stringify(bad)}`);
    }
    // Absent is the shared reader's own default, form: still shown.
    planted();
    assert.equal((await read()).current.intakes.length, 2);
  });

  test("a closed that is present and not a boolean is not shown", async () => {
    for (const bad of ["false", "yes", 0, 1, [], {}]) {
      planted({ second: { closed: bad } });
      const found = await read();
      assert.deepEqual(found.current?.intakes.map((i) => i.intakeId) ?? [], [INTAKE], `closed ${JSON.stringify(bad)}`);
    }
  });

  test("a term whose archived is present and not a boolean shows nothing", async () => {
    for (const bad of ["false", 0, "no", {}]) {
      planted({ term: { archived: bad } });
      assert.equal((await read()).current, null, `archived ${JSON.stringify(bad)}`);
    }
  });

  test("an invitation intake does not lean on an intake that cannot be read", async () => {
    planted({ first: { joinMode: "nope" }, second: { joinMode: "invitation", applications: "draft" } });
    assert.equal((await read()).current, null);
  });

  test("suspectOf reads the stored values, whatever the shared reader makes of them", () => {
    const suspect = pub.suspectOf({ archived: "x", programmes: { a: { joinMode: "x" }, b: { closed: "no" }, c: { joinMode: "form", closed: false }, d: {} } });
    assert.equal(suspect.term, true);
    assert.deepEqual([...suspect.intakes].sort(), ["a", "b"]);
    assert.deepEqual([...pub.suspectOf(null).intakes], []);
  });

  test("a term or an intake whose id is not id-shaped is not shown at all", async () => {
    planted({ second: { applications: "draft" } });
    const stored = world.db.read(`admissionRounds/${TERM}`);
    world.db.seed("admissionRounds/odd.term", { ...stored, programmes: stored.programmes });
    const odd = await read();
    assert.deepEqual(odd.terms.map((t) => t.termId), [TERM], "a term whose id has a dot");
    planted({ second: { applications: "draft" } });
    const again = world.db.read(`admissionRounds/${TERM}`);
    world.db.seed(`admissionRounds/${TERM}`, {
      ...again,
      programmeIds: [INTAKE, "bad id"],
      programmes: { ...again.programmes, "bad id": intakeEntry({ applications: "open", courseId: COURSE_TWO, runId: RUN_TWO }) },
    });
    assert.deepEqual((await read()).current.intakes.map((i) => i.intakeId), [INTAKE]);
  });
});

describe("what one page view reads", () => {
  /** The documents asked of the database, by collection, while a read runs. */
  async function reads(now) {
    const asked = [];
    const real = world.db.getAll.bind(world.db);
    world.db.getAll = async (...refs) => {
      for (const ref of refs) asked.push(ref.path);
      return real(...refs);
    };
    try {
      await pub.readPublicIntakes(world.db, now ?? WHILE_SPRING_OPEN);
    } finally {
      world.db.getAll = real;
    }
    return asked;
  }

  test("a course, a run and a settings document are read for an intake that could be shown", async () => {
    planted();
    const asked = await reads();
    assert.ok(asked.includes(`courses/${COURSE.agi}`) && asked.includes(`courses/${COURSE_TWO}`));
    assert.ok(asked.includes(`courseRuns/${RUN.agiSpring}`) && asked.includes(`courseRuns/${RUN_TWO}`));
    assert.ok(asked.includes(`intakeSettings/${TERM}__${INTAKE}`) && asked.includes(`intakeSettings/${TERM}__${INTAKE_TWO}`));
  });

  test("a draft, a taken-off intake and an archived term cost no read of a course, a run or settings", async () => {
    planted({ second: { applications: "draft" } });
    let asked = await reads();
    assert.ok(!asked.some((path) => path.includes(COURSE_TWO) || path.includes(RUN_TWO) || path.includes(INTAKE_TWO)), asked.join());
    planted({ first: { closed: true }, second: { applications: "draft" } });
    asked = await reads();
    assert.deepEqual(asked, [], "nothing is shown, so nothing is read");
    planted({ term: { archived: true } });
    assert.deepEqual(await reads(), []);
  });

  test("an intake whose id cannot build its settings' id hides that intake alone, never throws, and reads nothing for it", async () => {
    // `isId` lets each of these through; `isIdPart`, which a settings id is
    // built from, does not. The good intake beside it is shown as before.
    for (const bad of ["split__id", "_leading"]) {
      planted({ second: { applications: "draft" } });
      const stored = world.db.read(`admissionRounds/${TERM}`);
      world.db.seed(`admissionRounds/${TERM}`, {
        ...stored,
        programmeIds: [INTAKE, INTAKE_TWO, bad],
        programmes: { ...stored.programmes, [bad]: intakeEntry({ applications: "open", courseId: COURSE_TWO, runId: RUN_TWO }) },
      });
      const asked = await reads();
      assert.ok(!asked.some((path) => path.includes(bad)), `${bad}: ${asked.join()}`);
      assert.ok(!asked.includes(`courses/${COURSE_TWO}`), `${bad}: its course is not even read`);
      const found = await read();
      assert.deepEqual(found.current.intakes.map((i) => i.intakeId), [INTAKE], bad);
    }
  });

  test("an intake whose course is not published is read for its course and no further", async () => {
    planted();
    world.db.poke(`courses/${COURSE_TWO}`, { status: "draft" });
    const asked = await reads();
    assert.ok(asked.includes(`courses/${COURSE_TWO}`));
    assert.ok(!asked.includes(`courseRuns/${RUN_TWO}`) && !asked.includes(`intakeSettings/${TERM}__${INTAKE_TWO}`));
  });
});

describe("the run an intake names offers no application on the page every other course has", () => {
  test("the check answers yes for the run an intake names, no for any other, and yes when the read fails", async () => {
    planted();
    assert.equal(await pub.runIsNamedByAnIntake(world.db, RUN.agiSpring), true);
    assert.equal(await pub.runIsNamedByAnIntake(world.db, RUN_TWO), true);
    assert.equal(await pub.runIsNamedByAnIntake(world.db, RUN.agi), false);
    const broken = { collection: () => ({ where: () => ({ get: async () => { throw new Error("down"); } }) }) };
    assert.equal(await pub.runIsNamedByAnIntake(broken, RUN.agi), true, "it fails closed");
  });

  test("it answers from stored values, so a document that would not normalise cannot take it down", async () => {
    planted({ first: { joinMode: 99, closed: "x" } });
    assert.equal(await pub.runIsNamedByAnIntake(world.db, RUN.agiSpring), true);
  });

  test("the old course page asks it before it takes the run as the one people apply to, and drops the run when it is named", () => {
    const text = source("src", "app", "(public)", "courses", "[courseId]", "page.tsx");
    assert.match(
      text,
      /const applicationRun =\s*featuredRun && !\(await fetchRunIsNamedByAnIntake\(featuredRun\.run\.id\)\) \? featuredRun : null;/,
    );
    // Everything that draws an Apply button or a link to the run's apply page reads `applicationRun` or `ctaRun`,
    // which are built from it and from nothing else.
    assert.ok(!/runSet\.featuredRun/.test(text.replace(/const featuredRun = runSet\.featuredRun;/, "")), "no other reader of the featured run");
    assert.match(text, /const ctaRun = toCTARun\(applicationRun\);/);
  });
});

// ---------------------------------------------------------------------------
// 3. Where an intake is
// ---------------------------------------------------------------------------

describe("where an intake is, from its switch and its dates", () => {
  const at = (iso) => new Date(iso);
  const stage = async (now, first = {}) => {
    planted({ first });
    return intakeOf(await read(now), INTAKE).stage;
  };

  test("switched on with the opening ahead is not open yet; open before the apply-by date; still open after it; closed once closed", async () => {
    assert.equal(await stage(at("2027-01-02T12:00:00Z")), "not-open");
    assert.equal(await stage(at("2027-01-10T12:00:00Z")), "open");
    assert.equal(await stage(at("2027-02-02T12:00:00Z")), "past-apply-by");
    assert.equal(await stage(at("2027-01-10T12:00:00Z"), { applications: "closed" }), "closed");
  });

  test("a date nobody can read reads as closed", async () => {
    assert.equal(await stage(at("2027-01-10T12:00:00Z"), { applyBy: "not a date" }), "closed");
  });

  test("a run that is running closes nothing: the switch and the dates say where the intake is; a run that has finished closes it", async () => {
    const underWay = async (now, first = {}, status = "running") => {
      planted({ first });
      world.db.poke(`courseRuns/${RUN.agiSpring}`, { status });
      return intakeOf(await read(now), INTAKE).stage;
    };
    assert.equal(await underWay(at("2027-01-10T12:00:00Z")), "open");
    assert.equal(await underWay(at("2027-02-02T12:00:00Z")), "past-apply-by");
    assert.equal(await underWay(at("2027-01-02T12:00:00Z")), "not-open");
    assert.equal(await underWay(at("2027-01-10T12:00:00Z"), { applications: "closed" }), "closed");
    assert.equal(await underWay(at("2027-01-10T12:00:00Z"), {}, "applications-open"), "open");
    assert.equal(await underWay(at("2027-01-10T12:00:00Z"), {}, "completed"), "closed");
  });
});

// ---------------------------------------------------------------------------
// 4. The Apply button
// ---------------------------------------------------------------------------

describe("the Apply button's six states and the invitation", () => {
  const opens = new Date("2027-01-04T09:00:00Z");
  const by = new Date("2027-01-31T23:59:00Z");
  const base = { termId: "spring-2027__t3rm0001", intakeId: "tais-sp27", courseId: "course01", opensAt: opens, applyBy: by, mine: null };
  const view = (over) => apply.applyView({ ...base, ...over });

  test("1 · not open yet", () => {
    const v = view({ stage: "not-open" });
    assert.equal(v.state, 1);
    assert.equal(v.label, "Tell me when it opens");
    assert.equal(v.line, "Opens Mon 4 Jan");
    assert.equal(v.href, "/?course=course01#stay-in-touch");
  });

  test("2 · open, nothing started", () => {
    const v = view({ stage: "open" });
    assert.equal(v.state, 2);
    assert.equal(v.label, "Apply now");
    assert.equal(v.line, "Apply by Sun 31 Jan");
    assert.equal(v.note, "You’ll make an account so your answers save as you go.");
    assert.equal(v.href, "/apply/spring-2027__t3rm0001/tais-sp27");
    assert.equal(v.look, "primary");
  });

  test("3 · started, not sent", () => {
    const v = view({ stage: "open", mine: { stage: "started", sectionsDone: 3, sectionsTotal: 6, sentAt: null } });
    assert.equal(v.state, 3);
    assert.equal(v.label, "Continue your application");
    assert.equal(v.line, "3 of 6 sections done · Apply by Sun 31 Jan");
    assert.equal(v.href, "/apply/spring-2027__t3rm0001/tais-sp27");
  });

  test("4 · sent", () => {
    const v = view({ stage: "open", mine: { stage: "sent", sectionsDone: 6, sectionsTotal: 6, sentAt: "2027-01-12T10:00:00Z" } });
    assert.equal(v.state, 4);
    assert.equal(v.label, "View your application");
    assert.equal(v.line, "Sent Tue 12 Jan");
    assert.equal(v.href, "/applications/spring-2027__t3rm0001/tais-sp27");
    // Sent wins over the intake's own stage, closed or late included.
    assert.equal(view({ stage: "closed", mine: { stage: "sent", sectionsDone: 6, sectionsTotal: 6, sentAt: null } }).state, 4);
    assert.equal(view({ stage: "past-apply-by", mine: { stage: "sent", sectionsDone: 6, sectionsTotal: 6, sentAt: null } }).line, "Sent");
  });

  test("5 · past the apply-by date, still open", () => {
    const v = view({ stage: "past-apply-by" });
    assert.equal(v.state, 5);
    assert.equal(v.label, "Apply now");
    assert.equal(v.line, "Still open · Review not guaranteed");
    assert.equal(v.note, "We read late applications when we can. Applying by Sun 31 Jan was the safe bet.");
    assert.equal(view({ stage: "past-apply-by", mine: { stage: "started", sectionsDone: 1, sectionsTotal: 6, sentAt: null } }).line, "1 of 6 sections done · Still open");
  });

  test("6 · closed", () => {
    const v = view({ stage: "closed" });
    assert.equal(v.state, 6);
    assert.equal(v.label, "Tell me about the next intake");
    assert.equal(v.line, "Applications closed");
    assert.equal(v.href, "/?course=course01#stay-in-touch");
    // Nothing started can be continued once it is closed.
    assert.equal(view({ stage: "closed", mine: { stage: "started", sectionsDone: 2, sectionsTotal: 6, sentAt: null } }).state, 6);
  });

  test("an intake by invitation has no button at all", () => {
    const v = view({ stage: "invitation" });
    assert.deepEqual(v, { kind: "invitation", label: "By invitation only" });
    // The invitation page has no closing band, so there are no closing words to ask for.
  });

  test("an application's own words never use the words an applicant is not shown", () => {
    const seen = [];
    for (const stage of ["not-open", "open", "past-apply-by", "closed", "invitation"]) {
      for (const mine of [null, { stage: "started", sectionsDone: 1, sectionsTotal: 2, sentAt: null }, { stage: "sent", sectionsDone: 2, sectionsTotal: 2, sentAt: null }]) {
        const v = view({ stage, mine });
        seen.push(JSON.stringify(v), JSON.stringify(v.kind === "action" ? apply.closingWords(v) : ""));
      }
    }
    for (const text of seen) assert.doesNotMatch(text, /waitlist|rejected|\bpool\b|on hold|\bscore|\blean\b/i);
  });

  test("the closing band's button reads 'Apply for <course>' where the top one reads 'Apply now', and its own words otherwise", () => {
    assert.equal(apply.footLabel(view({ stage: "open" }), "A course"), "Apply for A course");
    assert.equal(apply.footLabel(view({ stage: "past-apply-by" }), "A course"), "Apply for A course");
    assert.equal(apply.footLabel(view({ stage: "closed" }), "A course"), "Tell me about the next intake");
    assert.equal(apply.footLabel(view({ stage: "not-open" }), "A course"), "Tell me when it opens");
    assert.equal(
      apply.footLabel(view({ stage: "open", mine: { stage: "started", sectionsDone: 1, sectionsTotal: 2, sentAt: null } }), "A course"),
      "Continue your application",
    );
    assert.equal(apply.footLabel(view({ stage: "open" }), "  "), "Apply now");
  });

  test("the closing words follow the state", () => {
    assert.equal(apply.closingWords(view({ stage: "open" })).title, "Ready to apply?");
    assert.equal(apply.closingWords(view({ stage: "closed" })).title, "Applications are closed.");
    assert.equal(apply.closingWords(view({ stage: "not-open" })).title, "Not open yet.");
  });
});

// ---------------------------------------------------------------------------
// 5. The timeline
// ---------------------------------------------------------------------------

globalThis.__h = createElement;
const rendering = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ...["./timeline.module.css", "./apply.module.css", "./intakeCard.module.css", "./factsLine.module.css", "./Chip.module.css", "./Button.module.css", "./programme.module.css", "@/features/programmes/programme.module.css"].map((name) => [
      name,
      "export default new Proxy({}, { get: (_, key) => String(key) });",
    ]),
    // A stub is compiled into a temporary folder that cannot resolve `react`, so they take it from here.
    ["next/link", 'export default function Link({ href, children, ...rest }) { return globalThis.__h("a", { href, ...rest }, children); }'],
    ["@/components/ProgrammeMark", 'export default function ProgrammeMark({ shown }) { return globalThis.__h("i", { "data-crest": shown ?? "emblem" }); }'],
  ]),
});
const parts = {
  Timeline: (await rendering.loadTs("features/courses/perCourse/Timeline.tsx")).default,
  FactsLine: (await rendering.loadTs("features/courses/perCourse/FactsLine.tsx")).default,
  ApplyBlock: (await rendering.loadTs("features/courses/perCourse/ApplyBlock.tsx")).default,
  IntakeCards: (await rendering.loadTs("features/courses/perCourse/IntakeCards.tsx")).default,
};
const html = (type, props) => renderToStaticMarkup(createElement(parts[type], props));

/** What PerCoursePage hands the circles, built the way it builds them, from a stored timeline. */
function circlesOf(timeline) {
  const weeks = tl.orderedWeeks(timeline.weeks);
  return {
    weeks: weeks.map((week) => ({
      number: week.number,
      title: week.title,
      summary: week.summary,
      phaseName: timeline.phases.find((phase) => phase.id === week.phaseId)?.name ?? null,
      colour: tl.colourOfWeek(week, timeline.phases),
    })),
    legend: tl.legendOf(timeline.phases, weeks),
  };
}

describe("the timeline draws from data, and knows neither course", () => {
  test("eight weeks in two phases: a legend naming each phase and its weeks, in the words of the site", () => {
    const legend = tl.legendOf(EIGHT.phases, EIGHT.weeks).map((row) => row.label);
    assert.deepEqual(legend, ["Weeks 1 to 6: Readings and discussion", "Weeks 7 to 8: Your project"]);
    const markup = html("Timeline", { drawing: "circles", ...circlesOf(EIGHT), currentWeek: null });
    assert.equal((markup.match(/role="tab"/g) ?? []).length, 8);
    assert.match(markup, /Weeks 1 to 6: Readings and discussion/);
    assert.match(markup, /data-colour="second"/);
    assert.doesNotMatch(markup, /–|—/, "no en or em dash");
  });

  test("six weeks in one phase with no summaries: six circles, one legend row, 'Curriculum in progress' for the picked week", () => {
    const legend = tl.legendOf(SIX.phases, SIX.weeks).map((row) => row.label);
    assert.deepEqual(legend, ["Weeks 1 to 6: The sprint"]);
    const markup = html("Timeline", { drawing: "circles", ...circlesOf(SIX), currentWeek: null });
    assert.equal((markup.match(/role="tab"/g) ?? []).length, 6);
    assert.match(markup, /Curriculum in progress/);
    assert.doesNotMatch(markup, /data-colour="second"/);
    // No title: the panel names the week.
    assert.match(markup, /<h3 class="panelTitle">Week 1<\/h3>/);
  });

  test("a picked week shows its title, phase and summary; the week that is happening is marked 'This week' and picked first", () => {
    const markup = html("Timeline", { drawing: "circles", ...circlesOf(EIGHT), currentWeek: 3 });
    assert.match(markup, /aria-selected="true"[^>]*tabindex="0"|tabindex="0"[^>]*aria-selected="true"/);
    assert.match(markup, /Why the third week matters\./);
    assert.match(markup, /This week/);
    assert.match(markup, /Week 3 title/);
  });

  test("the tabs are a roving set: one in the tab order", () => {
    const markup = html("Timeline", { drawing: "circles", ...circlesOf(EIGHT), currentWeek: null });
    assert.equal((markup.match(/tabindex="0"/g) ?? []).length, 2, "the picked tab and the panel");
    assert.equal((markup.match(/tabindex="-1"/g) ?? []).length, 7);
  });

  test("a legend sorts a split phase's weeks into runs", () => {
    const split = [1, 2, 3, 5].map((number) => ({ number, title: "", phaseId: "p", summary: "" }));
    assert.equal(tl.weeksInWords(tl.runsOf(split, "p")), "Weeks 1 to 3 and 5");
    assert.equal(tl.weeksInWords([[7]]), "Week 7");
    assert.equal(tl.weeksInWords([]), "");
  });

  test("the rows: the same tabs and panel as the circles, two columns of 'Week N' and its phase", () => {
    const markup = html("Timeline", { drawing: "list", ...circlesOf(EIGHT), currentWeek: 7 });
    assert.equal((markup.match(/role="tab"/g) ?? []).length, 8);
    assert.match(markup, /role="tabpanel"/);
    assert.match(markup, /class="listRow"/);
    assert.doesNotMatch(markup, /class="track"|class="legend"|class="pulse"/, "no line, legend or travelling dot in the rows");
    assert.match(markup, /Readings and discussion/);
    assert.match(markup, /This week/);
    const six = html("Timeline", { drawing: "list", ...circlesOf(SIX), currentWeek: null });
    assert.equal((six.match(/role="tab"/g) ?? []).length, 6);
    assert.match(six, /Curriculum in progress/);
  });

  test("the panel is a live region with the week's marks beside its words, and only the left and right keys, Home and End move the circles", () => {
    const markup = html("Timeline", { drawing: "circles", ...circlesOf(EIGHT), currentWeek: 3 });
    assert.match(markup, /role="tabpanel"[^>]*aria-live="polite"|aria-live="polite"[^>]*role="tabpanel"/);
    assert.match(markup, /class="panelMain"/);
    assert.match(markup, /class="panelAside"/);
    const code = source("src", "features", "courses", "perCourse", "Timeline.tsx");
    assert.doesNotMatch(code, /ArrowUp|ArrowDown/);
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) assert.match(code, new RegExp(`"${key}"`));
  });

  test("the week that is happening comes from week 1's date and nothing is marked outside the run", () => {
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-07"), null);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-08"), 1);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-14"), 1);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-15"), 2);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-04-04"), 8);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-04-05"), null);
    assert.equal(tl.currentWeekOf(null, 8, "2027-02-10"), null);
  });

  test("a timeline that starts at week 0 has a week before week 1's date, drawn and counted like any other", () => {
    // Week 1 is Monday 8 February: week 0 is the seven days up to it.
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-01-31", 0), null);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-01", 0), 0);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-07", 0), 0);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-08", 0), 1);
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-04-05", 0), null);
    // A timeline that starts at week 1 marks nothing in that week, as before.
    assert.equal(tl.currentWeekOf("2027-02-08", 8, "2027-02-01", 1), null);

    const timeline = {
      phases: [
        { id: "start", name: "Crash course", colour: "second" },
        { id: "read", name: "Readings", colour: "programme" },
      ],
      weeks: [
        { number: 1, title: "State of play", phaseId: "read", summary: "" },
        { number: 0, title: "Crash course", phaseId: "start", summary: "Everyone, before week 1." },
        { number: 2, title: "Power", phaseId: "read", summary: "" },
      ],
    };
    const { weeks, legend } = circlesOf(timeline);
    assert.deepEqual(weeks.map((week) => week.number), [0, 1, 2]);
    const markup = html("Timeline", { drawing: "circles", weeks, legend, currentWeek: 0 });
    assert.match(markup, />Week 0</);
    assert.match(markup, /Crash course/);
    // The facts line counts the weeks there are: a week 0 is one of them.
    assert.deepEqual(words.factsOf({ timeline, weeklyHours: null, facts: "" }), ["3 weeks"]);
  });

  test("flipping `timelineStyle` flips the drawing, and an unknown value is circles", () => {
    assert.equal(coursePages.asTimelineStyle("list"), "list");
    assert.equal(coursePages.asTimelineStyle("circles"), "circles");
    assert.equal(coursePages.asTimelineStyle("spiral"), "circles");
    assert.equal(coursePages.asTimelineStyle(undefined), "circles");
    const page = source("src", "features", "courses", "perCourse", "PerCoursePage.tsx");
    assert.match(page, /<Timeline\s+drawing=\{page\.timelineStyle\}/);
  });

  test("no course's own name, week count, phase name or address is in the code that draws it", () => {
    for (const file of ["PerCoursePage.tsx", "Timeline.tsx", "timelineWords.ts", "applyState.ts", "intakeWords.ts", "IntakeCard.tsx", "ApplyBlock.tsx"]) {
      const text = source("src", "features", "courses", "perCourse", file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      assert.doesNotMatch(text, /Technical AI|Alignment|AGI Strategy|Governance|Autumn|Spring|Fellowship Week|ai-safety@/i, file);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. The pages
// ---------------------------------------------------------------------------

describe("the cards on /courses and the home page", () => {
  test("one link to the course's page for each card, with the cue and the state line, invitation-only last", async () => {
    planted({ first: { joinMode: "invitation", kind: "incubator", applications: "draft" }, second: { applications: "open" } });
    // The first is by invitation and the second takes applications, so both are shown.
    const found = await read();
    const markup = html("IntakeCards", { intakes: found.current.intakes });
    assert.equal((markup.match(/<a /g) ?? []).length, 2, "one link a card");
    assert.ok(markup.indexOf("Alignment Research") < markup.indexOf("AGI Strategy Fellowship"), "the invitation-only card is last");
    assert.match(markup, /Read more and apply/);
    assert.match(markup, /By invitation only/);
    assert.match(markup, new RegExp(`href="/courses/${COURSE_TWO}"`));
    assert.match(markup, /Open · apply by Sun 31 Jan/);
    assert.match(markup, /aria-labelledby="intake-[^"]+-name intake-[^"]+-cue"/);
  });

  test("the words say Opens, Applications closed, Still open", async () => {
    const s = words.stateLineOf;
    assert.equal(s({ stage: "not-open", opensAt: new Date("2027-01-04T09:00:00Z"), applyBy: null }).label, "Opens Mon 4 Jan");
    assert.equal(s({ stage: "closed", opensAt: null, applyBy: null }).label, "Applications closed");
    assert.equal(s({ stage: "past-apply-by", opensAt: null, applyBy: null }).label, "Still open");
    assert.equal(words.cueOf("closed"), "Read more");
    assert.equal(words.cueOf("not-open"), "Read more");
    assert.equal(words.cueOf("open"), "Read more and apply");
  });

  test("the chips are the weeks on the timeline, the weekly hours and the page's format line", () => {
    const intake = { timeline: { weeks: EIGHT.weeks }, weeklyHours: 5, facts: "" };
    assert.deepEqual(words.factsOf(intake, " Small groups on campus "), ["8 weeks", "~5 hrs a week", "Small groups on campus"]);
    assert.deepEqual(words.factsOf({ timeline: { weeks: [] }, weeklyHours: null, facts: "6 WEEKS" }), ["6 WEEKS"]);
    assert.deepEqual(words.factsOf({ timeline: { weeks: [] }, weeklyHours: null, facts: "" }), []);
  });
});

describe("the Apply block draws each state from props", () => {
  const draw = (view, placement = "hero") => html("ApplyBlock", { view, placement, courseName: "A course" });
  const view = (over) => apply.applyView({ stage: "open", termId: "t", intakeId: "i", courseId: "c", opensAt: null, applyBy: new Date("2027-01-31T23:59:00Z"), mine: null, ...over });

  test("a link, its line and its note", () => {
    const markup = draw(view({}));
    assert.match(markup, /href="\/apply\/t\/i"/);
    assert.match(markup, />Apply now</);
    assert.match(markup, /Apply by Sun 31 Jan/);
    assert.match(markup, /make an account/);
  });

  test("an intake by invitation draws 'By invitation only' and no link, in the bar nothing", () => {
    const invited = view({ stage: "invitation" });
    assert.doesNotMatch(draw(invited), /<a /);
    assert.match(draw(invited), /By invitation only/);
    assert.equal(draw(invited, "bar"), "");
  });

  test("the phone's bar carries the name, the line and a short button", () => {
    const markup = draw(view({}), "bar");
    assert.match(markup, />A course</);
    assert.match(markup, />Apply</);
  });
});

describe("the pages ask the reader and fall back to what they drew before", () => {
  test("the course page hands the new page its own intake and keeps every other course's page", () => {
    const text = source("src", "app", "(public)", "courses", "[courseId]", "page.tsx");
    assert.match(text, /const intake = currentIntakeFor\(intakes, found\.course\.id\);\s*if \(intake\) \{\s*return \(\s*<PerCoursePage/);
    assert.match(text, /if \(!found\) notFound\(\);/, "a course that is not there answers as it always did");
    assert.ok(text.indexOf("if (!found) notFound();") < text.indexOf("currentIntakeFor("));
    assert.match(text, /mine=\{null\}/, "nothing of the person's own application is read by a public page yet");
  });

  test("/courses, the home page and /incubator each fall back when there is no per-course term", () => {
    const courses = source("src", "app", "(public)", "courses", "page.tsx");
    assert.match(courses, /if \(intakes\.current\) \{[\s\S]*<CoursesListPage term=\{intakes\.current\} \/>[\s\S]*\.filter\(\(entry\) => !onTheTerm\.has\(entry\.course\.id\)\)|if \(intakes\.current\) \{[\s\S]*onTheTerm[\s\S]*<CoursesListPage term=\{intakes\.current\} \/>/);
    assert.match(courses, /<ProgrammeCard key=\{entry\.course\.id\} \{\.\.\.courseCard\(entry\)\} \/>/, "the other published courses are drawn by the page's own card, as before");
    const home = source("src", "app", "(public)", "page.tsx");
    assert.match(home, /if \(intakes\.current\) \{/);
    assert.match(home, /actions=\{perCourseHeroActions\(\)\}/);
    const incubator = source("src", "app", "(public)", "incubator", "page.tsx");
    assert.match(incubator, /const forward = incubatorForward\(await fetchPublicIntakes\(\)\);\s*if \(forward\) redirect\(coursePath\(forward\.courseId\)\);/);
  });

  test("the home page's two buttons, and the stage's own buttons for a combined form, are unchanged", async () => {
    const homeWords = await loadTs("app/(public)/homeWords.ts");
    assert.deepEqual(homeWords.perCourseHeroActions(), {
      primary: { kind: "link", label: "Explore our courses", href: "/courses" },
      secondary: { kind: "link", label: "Get the emails", href: "#stay-in-touch" },
    });
    assert.equal(homeWords.heroActions({ stage: "open", closesAt: null, nextLabel: null }).primary.kind, "apply");
    const hero = source("src", "app", "(public)", "HomeHero.tsx");
    assert.match(hero, /actions \?\? heroActions\(\{ stage, closesAt, nextLabel \}\)/);
  });

  // The row itself (heading, quote, nothing with none, hidden values, the kept read) is held by
  // `tests/past-fellows-row.test.mjs`.
  test("the testimonials row is mounted on the page, after the cards", () => {
    assert.match(source("src", "features", "courses", "perCourse", "PerCoursePage.tsx"), /<PastFellows courseId=\{intake\.courseId\} \/>/);
  });

  test("the circles are the only client component, and take fields, never a document", () => {
    const page = source("src", "features", "courses", "perCourse", "PerCoursePage.tsx");
    assert.match(page, /<Timeline\s+drawing=\{page\.timelineStyle\}\s+weeks=\{circles\}\s+legend=\{legend\}\s+currentWeek=\{currentWeek\}\s+\/>/);
    assert.doesNotMatch(page, /<Timeline [^>]*(?:intake|page)=/);
    assert.match(source("src", "features", "courses", "perCourse", "Timeline.tsx"), /^"use client";/);
  });
});

// ---------------------------------------------------------------------------
// 7. The course page record's new words
// ---------------------------------------------------------------------------

describe("the course page record carries how the weeks are drawn and three short paragraphs", () => {
  const save = (who, body, courseId = COURSE.agi) => made.call(who, route.PUT, { courseId }, { body, course: true });

  test("an empty page has circles, and nothing in the new words", () => {
    const page = coursePages.emptyCoursePage("c");
    assert.equal(page.timelineStyle, "circles");
    assert.deepEqual([page.howItWorks, page.whatYouLeaveWith, page.timelineIntro], ["", "", ""]);
  });

  test("an admin saves them and reads them back, normalised", async () => {
    reset(termSeed());
    const saved = await save("zach", { timelineStyle: "list", howItWorks: "Readings, then a talk.", whatYouLeaveWith: "A piece of your own.", timelineIntro: "Two phases." });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.page.timelineStyle, "list");
    const stored = world.db.read(`coursePages/${COURSE.agi}`);
    assert.equal(stored.timelineStyle, "list");
    assert.equal(stored.howItWorks, "Readings, then a talk.");
    assert.equal(stored.whatYouLeaveWith, "A piece of your own.");
    assert.equal(stored.timelineIntro, "Two phases.");
    // A save that does not send them clears them, as a full replace does for every other field.
    const cleared = await save("zach", {});
    assert.equal(cleared.status, 200);
    const after = coursePages.normalizeCoursePage(COURSE.agi, world.db.read(`coursePages/${COURSE.agi}`));
    assert.equal(after.timelineStyle, "circles");
    assert.equal(after.howItWorks, "");
  });

  test("a style that is neither drawing, or a paragraph over its cap, is refused and writes nothing", async () => {
    reset(termSeed());
    const before = made.everything();
    assert.equal((await save("zach", { timelineStyle: "spiral" })).status, 400);
    assert.equal((await save("zach", { howItWorks: "x".repeat(coursePages.COURSE_PAGE_LIMITS.howItWorks + 1) })).status, 400);
    assert.equal((await save("zach", { whatYouLeaveWith: "x".repeat(coursePages.COURSE_PAGE_LIMITS.whatYouLeaveWith + 1) })).status, 400);
    assert.equal((await save("zach", { timelineIntro: "x".repeat(coursePages.COURSE_PAGE_LIMITS.timelineIntro + 1) })).status, 400);
    assert.equal(made.everything(), before);
  });

  test("a member who is not on the course cannot write them, and nobody signed in either", async () => {
    reset(termSeed());
    const before = made.everything();
    assert.equal((await save("nobody", { timelineStyle: "list" })).status, 403);
    assert.equal((await save(null, { timelineStyle: "list" })).status, 401);
    assert.equal(made.everything(), before);
  });

  test("a view-as session cannot write them", async () => {
    reset(termSeed());
    const before = made.everything();
    const refused = await made.call("zach", route.PUT, { courseId: COURSE.agi }, { body: { timelineStyle: "list" }, course: true, viewAs: true });
    assert.equal(refused.status, 403);
    assert.equal(made.everything(), before);
  });

  test("the editor sends all of them, always", () => {
    const editor = source("src", "features", "courses", "CoursePageEditor.tsx");
    for (const field of ["timelineStyle", "howItWorks", "whatYouLeaveWith", "timelineIntro"]) {
      assert.match(editor, new RegExp(`${field}: page\\.${field},`), `${field} is in the payload`);
    }
  });
});

// ---------------------------------------------------------------------------
// 7b. The follow-ups after the pages were seen drawn
// ---------------------------------------------------------------------------

const css = (name) => source("src", "features", "courses", "perCourse", name);
const ruleOf = (text, selector) => {
  const at = text.indexOf(`${selector} {`);
  assert.ok(at >= 0, `${selector} is not in the stylesheet`);
  return text.slice(at, text.indexOf("}", at));
};

describe("the head draws one crest", () => {
  test("the small one is in its own box, which is what is hidden, and shown only on a phone", () => {
    const page = source("src", "features", "courses", "perCourse", "PerCoursePage.tsx");
    assert.match(page, /<div className=\{styles\.crestSmall\}>\s*<ProgrammeMark shown=\{shownCrest\} size=\{64\} \/>\s*<\/div>/);
    assert.doesNotMatch(page, /<ProgrammeMark[^>]*crestSmall/, "a mark has its own inline display, which a class cannot beat");
    const sheet = css("perCourse.module.css");
    assert.match(ruleOf(sheet, ".crestSmall"), /display: none/);
    assert.match(sheet.slice(sheet.lastIndexOf("@media (max-width: 36rem)")), /\.crestSmall \{\s*display: block;/);
    assert.match(sheet.slice(sheet.lastIndexOf("@media (max-width: 36rem)")), /\.crestBig \{\s*display: none;/);
  });
});

describe("the closing band's button and the travelling dot", () => {
  test("the button may wrap and is never wider than its column", () => {
    const rule = ruleOf(css("apply.module.css"), ".apply .button");
    assert.match(rule, /white-space: normal/);
    assert.match(rule, /max-width: 100%/);
    assert.match(rule, /min-width: 0/);
  });

  test("the dot takes the course's colour, as the line does, and not the second one", () => {
    const rule = ruleOf(css("timeline.module.css"), ".pulse");
    assert.match(rule, /background: var\(--course-colour, var\(--color-accent\)\)/);
    assert.match(rule, /box-shadow: 0 0 12px var\(--course-colour, var\(--color-accent\)\)/);
    assert.doesNotMatch(rule, /color-live/);
  });
});

describe("a line of facts never starts with its separator", () => {
  test("every fact is an item that draws its own separator to its left, and the box clips the first of each line", () => {
    const markup = html("FactsLine", { facts: ["8 weeks", "~5 hrs a week", "In person"], className: "x" });
    assert.equal((markup.match(/<li /g) ?? []).length, 3);
    assert.doesNotMatch(markup, /·/, "the separator is drawn by the stylesheet, not typed into the words");
    const sheet = css("factsLine.module.css");
    assert.match(ruleOf(sheet, ".clip"), /overflow: hidden/);
    assert.match(ruleOf(sheet, ".list"), /margin: 0 0 0 calc\(-1 \* var\(--sep\)\)/);
    assert.match(ruleOf(sheet, ".fact"), /padding-left: var\(--sep\)/);
    assert.match(ruleOf(sheet, ".fact::before"), /position: absolute;[\s\S]*left: 0/);
    assert.doesNotMatch(sheet, /\.fact \+ \.fact/, "no separator is tied to a sibling, which would start a wrapped line");
    assert.equal(html("FactsLine", { facts: [] }), "");
  });

  test("the course page's line and a card's line are both drawn by it", () => {
    assert.match(css("PerCoursePage.tsx"), /<FactsLine facts=\{facts\}/);
    assert.match(css("IntakeCard.tsx"), /<FactsLine facts=\{facts\}/);
    assert.doesNotMatch(css("IntakeCard.tsx"), /facts\.join/);
  });
});

describe("a space before the arrow", () => {
  test("the arrow is its own hidden span and the link keeps a gap between it and the words", () => {
    const page = css("PerCoursePage.tsx");
    assert.match(page, /Read about the course first <span aria-hidden="true">↓<\/span>/);
    assert.match(ruleOf(css("perCourse.module.css"), ".readFirst"), /gap: 0\.25em/);
  });
});

describe("a course's own words about who it invites from", () => {
  const FROM = COURSE.other;
  async function invitation(fromPage = { invitesFromCourseId: FROM }, secondOver = {}) {
    planted({ second: { joinMode: "invitation", kind: "incubator", applications: "draft", ...secondOver } });
    world.db.poke(`courses/${FROM}`, { tagline: "PLANTED-INVITED-TAGLINE-77", estimatedWeeklyHours: 31, status: "published" });
    world.db.seed(`coursePages/${COURSE_TWO}`, { headline: "h", howSelectionWorks: "words", ...fromPage });
    return intakeOf(await read(), INTAKE_TWO);
  }

  test("the reader projects that course's id and name and nothing else of it", async () => {
    const found = await invitation();
    assert.deepEqual(found.invitesFrom, { id: FROM, name: "Pre-course", kind: world.db.read(`courses/${FROM}`).kind ?? null, label: "" });
    assert.deepEqual(Object.keys(found.invitesFrom).sort(), ["id", "kind", "label", "name"]);
    const everything = JSON.stringify(await read());
    assert.ok(!everything.includes("PLANTED-INVITED-TAGLINE-77"));
    assert.ok(!everything.includes("howSelectionWorks"));
    assert.equal(intakeOf(await read(), INTAKE).invitesFrom, null, "an intake joined by application has none");
  });

  test("none set, an unpublished course, itself, a course that is not there, and a malformed id all read as none", async () => {
    assert.equal((await invitation({})).invitesFrom, null);
    assert.equal((await invitation({ invitesFromCourseId: null })).invitesFrom, null);
    assert.equal((await invitation({ invitesFromCourseId: COURSE_TWO })).invitesFrom, null);
    assert.equal((await invitation({ invitesFromCourseId: "no-such-course" })).invitesFrom, null);
    assert.equal((await invitation({ invitesFromCourseId: "a b/c" })).invitesFrom, null);
    await invitation();
    world.db.poke(`courses/${FROM}`, { status: "draft" });
    assert.equal(intakeOf(await read(), INTAKE_TWO).invitesFrom, null);
  });

  test("a course that is already one of the term's is named too, and a course page is read only for invitation intakes", async () => {
    const found = await invitation({ invitesFromCourseId: COURSE.agi });
    assert.deepEqual(found.invitesFrom, {
      id: COURSE.agi,
      name: world.db.read(`courses/${COURSE.agi}`).title,
      kind: world.db.read(`courses/${COURSE.agi}`).kind ?? null,
      label: "",
    });
    planted();
    const asked = [];
    const real = world.db.getAll.bind(world.db);
    world.db.getAll = async (...refs) => {
      asked.push(...refs.map((ref) => ref.path));
      return real(...refs);
    };
    await read();
    world.db.getAll = real;
    assert.ok(!asked.some((path) => path.startsWith("coursePages/")), asked.join());
  });

  test("the words are the board's, with the names and the kind from the records", () => {
    const w = words.invitationWords("Incubator X", "Pre-course");
    assert.equal(
      w.body,
      "There’s no application for the Incubator X. The workload is much heavier than a fellowship, so we invite people from the Pre-course, based on their application and how they get on in sessions.",
    );
    assert.equal(w.button, "Start with the Pre-course", "no kind, no word");
    assert.equal(words.invitationWords("X", "Pre-course", null).button, "Start with the Pre-course");
    assert.equal(words.invitationWords("X", "Technical AI Safety", "fellowship").button, "Start with the Technical AI Safety fellowship");
    assert.equal(words.invitationWords("X", "Applied Research", "incubator").button, "Start with the Applied Research incubator");
    assert.ok(
      words.invitationWords("X", "Technical AI Safety", "fellowship").body.includes(" invite people from the Technical AI Safety fellowship, based on"),
    );
    // A title that already ends with the word does not get it twice, in any letter case.
    assert.equal(words.invitationWords("X", "Governance Fellowship", "fellowship").button, "Start with the Governance Fellowship");
    assert.equal(words.invitationWords("X", "Applied INCUBATOR", "incubator").button, "Start with the Applied INCUBATOR");
    assert.equal(words.invitationWords("X", "Governance Fellowship", "incubator").button, "Start with the Governance Fellowship incubator");
    // "the" comes from the code and each name from the record: a planted name shows in both places, once each.
    const planted = words.invitationWords("Zzz Planted Incubator", "Qqq Planted", "fellowship");
    assert.ok(planted.body.startsWith("There’s no application for the Zzz Planted Incubator. "));
    assert.ok(planted.body.includes(" invite people from the Qqq Planted fellowship, based on"));
    assert.equal(planted.button, "Start with the Qqq Planted fellowship");
    assert.equal(planted.body.split("Qqq Planted").length - 1, 1);
    assert.equal(planted.button.split("Qqq Planted").length - 1, 1);
    assert.match(css("PerCoursePage.tsx"), /invitationBox\(title, intake\.invitesFrom, page\)/);
    const page = css("PerCoursePage.tsx");
    assert.match(page, /href=\{coursePath\(intake\.invitesFrom\.id\)\}/);
    assert.match(page, /title: "Who gets invited"/);
    assert.match(page, /title: "What you do"/);
  });

  test("a course page's own label travels with the course it invites from, trimmed and cut, and its other words do not", async () => {
    const own = { invitesFromCourseId: FROM, invitationBody: "PLANTED-OWN-BODY-41", invitationButton: "PLANTED-OWN-BUTTON-41" };
    assert.equal((await invitation({ ...own, invitationLabel: "  Apply through the fellowship  " })).invitesFrom.label, "Apply through the fellowship");
    assert.equal((await invitation({ ...own, invitationLabel: "x".repeat(90) })).invitesFrom.label, "x".repeat(coursePages.COURSE_PAGE_LIMITS.invitationLabel));
    for (const not of [undefined, null, 7, ["a"], { a: 1 }, "   "]) {
      assert.equal((await invitation({ ...own, invitationLabel: not })).invitesFrom.label, "", JSON.stringify(not));
    }
    // A card needs the label and nothing else: the sentence and the button's words stay on the page record.
    const everything = JSON.stringify(await read());
    assert.ok(!everything.includes("PLANTED-OWN-BODY-41") && !everything.includes("PLANTED-OWN-BUTTON-41"));
    // With no course to invite from, the label is not read at all.
    assert.equal((await invitation({ invitationLabel: "Apply through the fellowship" })).invitesFrom, null);
  });

  test("the label, the sentence and the button are the page's own where it has them, and the usual words where it has none", () => {
    const from = { id: "c", name: "Pre-course", kind: "fellowship", label: "" };
    const usual = words.invitationWords("Incubator X", "Pre-course", "fellowship");
    assert.deepEqual(words.invitationBox("Incubator X", from, { invitationBody: "", invitationButton: "" }), usual);
    assert.deepEqual(words.invitationBox("Incubator X", from, { invitationBody: "   ", invitationButton: " \n " }), usual);
    assert.deepEqual(words.invitationBox("Incubator X", from, { invitationBody: " You apply on its form. ", invitationButton: " Apply there " }), {
      body: "You apply on its form.",
      button: "Apply there",
    });
    // One without the other: each falls back by itself.
    assert.deepEqual(words.invitationBox("Incubator X", from, { invitationBody: "You apply on its form.", invitationButton: "" }), {
      body: "You apply on its form.",
      button: usual.button,
    });
    assert.equal(words.INVITATION_LABEL, "By invitation only");
    assert.equal(words.invitationLabelOf({ invitesFrom: null }), "By invitation only");
    assert.equal(words.invitationLabelOf({ invitesFrom: from }), "By invitation only");
    assert.equal(words.invitationLabelOf({ invitesFrom: { ...from, label: " Apply through the fellowship " } }), "Apply through the fellowship");
    const line = (invitesFrom) => words.stateLineOf({ stage: "invitation", opensAt: null, applyBy: null, invitesFrom });
    assert.deepEqual(line(null), { tone: "neutral", dot: false, label: "By invitation only" });
    assert.equal(line({ ...from, label: "Apply through the fellowship" }).label, "Apply through the fellowship");
    const view = (invitationLabel) => apply.applyView({ stage: "invitation", termId: "t", intakeId: "i", courseId: "c", opensAt: null, applyBy: null, mine: null, invitationLabel });
    assert.deepEqual(view("Apply through the fellowship"), { kind: "invitation", label: "Apply through the fellowship" });
    assert.deepEqual(view("  "), { kind: "invitation", label: "By invitation only" });
    assert.deepEqual(view(undefined), { kind: "invitation", label: "By invitation only" });
    // The label is still only a label: no link is drawn for it, and the phone's bar stays empty.
    const drawn = html("ApplyBlock", { view: view("Apply through the fellowship"), placement: "hero", courseName: "A course" });
    assert.match(drawn, /Apply through the fellowship/);
    assert.doesNotMatch(drawn, /<a |By invitation only/);
    assert.equal(html("ApplyBlock", { view: view("Apply through the fellowship"), placement: "bar", courseName: "A course" }), "");
    // The page hands the hero the same label the card draws, and the button's address is never the page's to write.
    const page = css("PerCoursePage.tsx");
    assert.match(page, /invitationLabel: invitationLabelOf\(intake\),/);
    assert.match(page, /href=\{coursePath\(intake\.invitesFrom\.id\)\}/);
  });

  test("a card draws the course page's own label", async () => {
    planted({ first: { applications: "open" }, second: { joinMode: "invitation", kind: "incubator", applications: "draft" } });
    world.db.poke(`courses/${FROM}`, { status: "published" });
    world.db.seed(`coursePages/${COURSE_TWO}`, { headline: "h", invitesFromCourseId: FROM, invitationLabel: "Apply through the fellowship" });
    const markup = html("IntakeCards", { intakes: (await read()).current.intakes });
    assert.match(markup, /Apply through the fellowship/);
    assert.doesNotMatch(markup, /By invitation only/);
  });

  test("the invited-from course's kind is the course's own, and null when it says none", async () => {
    const kindOf = async (kind) => {
      planted({ second: { joinMode: "invitation", kind: "incubator", applications: "draft" } });
      world.db.poke(`courses/${FROM}`, { status: "published", kind });
      world.db.seed(`coursePages/${COURSE_TWO}`, { headline: "h", invitesFromCourseId: FROM });
      return intakeOf(await read(), INTAKE_TWO).invitesFrom.kind;
    };
    assert.equal(await kindOf("fellowship"), "fellowship");
    assert.equal(await kindOf("incubator"), "incubator");
    assert.equal(await kindOf(null), null);
    assert.equal(await kindOf("something else"), null);
  });

  test("the fellowship page keeps its own headings", () => {
    const page = css("PerCoursePage.tsx");
    assert.match(page, /\{ key: "who", title: "Who it’s for"/);
    assert.match(page, /\{ key: "how", title: "How it works"/);
  });

  test("the page record saves it through the route, and refuses what is not a published other course", async () => {
    reset(termSeed());
    const save = (body, who = "zach") => made.call(who, route.PUT, { courseId: COURSE.agi }, { body, course: true });
    assert.equal((await save({ invitesFromCourseId: COURSE.tais })).status, 200);
    assert.equal(world.db.read(`coursePages/${COURSE.agi}`).invitesFromCourseId, COURSE.tais);
    assert.equal(coursePages.normalizeCoursePage(COURSE.agi, world.db.read(`coursePages/${COURSE.agi}`)).invitesFromCourseId, COURSE.tais);
    assert.equal((await save({ invitesFromCourseId: COURSE.agi })).status, 400, "itself");
    assert.equal((await save({ invitesFromCourseId: "no-such-course" })).status, 400, "not there");
    assert.equal((await save({ invitesFromCourseId: "a b" })).status, 400, "not an id");
    world.db.poke(`courses/${COURSE.tais}`, { status: "draft" });
    assert.equal((await save({ invitesFromCourseId: COURSE.tais })).status, 400, "not published");
    assert.equal((await save({ invitesFromCourseId: "" })).status, 200);
    assert.equal(world.db.read(`coursePages/${COURSE.agi}`).invitesFromCourseId, null, "empty clears it");
    assert.equal((await save({ invitesFromCourseId: COURSE.tais }, "nobody")).status, 403);
    assert.equal(coursePages.emptyCoursePage("c").invitesFromCourseId, null);
  });

  test("the page record saves the three wordings as plain text within their limits, and a save without them clears them", async () => {
    reset(termSeed());
    const L = coursePages.COURSE_PAGE_LIMITS;
    assert.deepEqual([L.invitationLabel, L.invitationBody, L.invitationButton], [40, 400, 60]);
    const save = (body, who = "zach") => made.call(who, route.PUT, { courseId: COURSE.agi }, { body, course: true });
    const stored = () => world.db.read(`coursePages/${COURSE.agi}`);
    const own = { invitationLabel: "Apply through the fellowship", invitationBody: "You apply on its form.", invitationButton: "Apply there" };
    const saved = await save({ invitesFromCourseId: COURSE.tais, ...own });
    assert.equal(saved.status, 200);
    for (const [key, value] of Object.entries(own)) {
      assert.equal(stored()[key], value, key);
      assert.equal(saved.body.page[key], value, `${key} in the answer`);
      assert.equal(coursePages.normalizeCoursePage(COURSE.agi, stored())[key], value, `${key} read back`);
    }
    // They are kept with no course chosen (the page ignores them), so choosing one again brings them back.
    assert.equal((await save({ ...own })).status, 200);
    assert.equal(stored().invitationBody, own.invitationBody);
    for (const key of Object.keys(own)) {
      assert.equal((await save({ ...own, [key]: "x".repeat(L[key] + 1) })).status, 400, `${key} too long`);
      assert.equal((await save({ ...own, [key]: 7 })).status, 400, `${key} not text`);
      assert.equal((await save({ ...own, [key]: "x".repeat(L[key]) })).status, 200, `${key} at its limit`);
    }
    assert.equal((await save({ ...own }, "nobody")).status, 403);
    // The route replaces the whole record: what a save leaves out is empty afterwards.
    assert.equal((await save({})).status, 200);
    for (const key of Object.keys(own)) assert.equal(stored()[key], "", key);
    const empty = coursePages.emptyCoursePage("c");
    assert.deepEqual([empty.invitationLabel, empty.invitationBody, empty.invitationButton], ["", "", ""]);
    const read = coursePages.normalizeCoursePage("c", { invitationLabel: "x".repeat(90), invitationBody: 7, invitationButton: null });
    assert.deepEqual([read.invitationLabel.length, read.invitationBody, read.invitationButton], [40, "", ""]);
  });

  test("the editor chooses it from the published courses with the site's select, and always sends it", () => {
    const editor = source("src", "features", "courses", "CoursePageEditor.tsx");
    assert.match(editor, /c\.status === "published" && c\.id !== courseId/);
    assert.match(editor, /invitesFromCourseId: page\.invitesFromCourseId \|\| null,/);
    assert.match(editor, /<ResponsiveSelect[^>]*value=\{page\.invitesFromCourseId\}/);
    assert.doesNotMatch(editor, /<select/);
  });

  test("the editor offers the three wordings once a course is chosen, shows the usual words beside each, and always sends them", () => {
    const editor = source("src", "features", "courses", "CoursePageEditor.tsx");
    for (const key of ["invitationLabel", "invitationBody", "invitationButton"]) {
      assert.match(editor, new RegExp(`${key}: page\\.${key},`), `${key} is sent`);
      assert.match(editor, new RegExp(`${key}: page\\?\\.${key} \\?\\? "",`), `${key} is read`);
      assert.match(editor, new RegExp(`(maxLength|max)=\\{COURSE_PAGE_LIMITS\\.${key}\\}`), `${key} is capped`);
    }
    assert.match(editor, /\{usualInvitation \? \(/);
    assert.match(editor, /Left empty, it says: \$\{INVITATION_LABEL\}\./);
    assert.match(editor, /Left empty, it says: \$\{usualInvitation\.body\}/);
    assert.match(editor, /Left empty, it says: \$\{usualInvitation\.button\}\./);
    assert.match(editor, /Always goes to the course chosen above\./);
  });
});

// ---------------------------------------------------------------------------
// 8. The mailing list records the course
// ---------------------------------------------------------------------------

describe("the mailing list records which course it was for", () => {
  test("a course in the address bar rides along in the source, in a closed shape", () => {
    const f = attribution.attributedSource;
    assert.equal(f({ source: "homepage", search: "?course=abc123" }), "homepage:course:abc123");
    assert.equal(f({ source: "homepage", search: "?q=flyer&course=abc123" }), "qr:flyer:course:abc123");
    assert.equal(f({ source: "links", search: "?course=abc123", interest: "fellowship" }), "links:course:abc123:fellowship");
    for (const search of ["?course=", "?course=a b", "?course=a:b", "?course=<script>", `?course=${"x".repeat(51)}`, "?course=a/b"]) {
      assert.equal(f({ source: "homepage", search }), "homepage", search);
    }
    assert.equal(f({ source: "homepage", search: "" }), "homepage");
  });

  test("the longest it can be fits the 80 characters the route allows", () => {
    const longest = attribution.attributedSource({ source: "homepage", search: `?q=${"a".repeat(16)}&course=${"x".repeat(50)}`, interest: "incubator" });
    assert.ok(longest.length <= 80, `${longest.length} characters`);
  });

  test("the course's id is read as it is typed: ids are case-sensitive", () => {
    assert.equal(attribution.courseFromSearch("?course=AbC_1-2"), "AbC_1-2");
  });
});

before(() => {
  void world;
});

describe("when applicants hear back", () => {
  test("the intake's civil date reaches the page, and anything that is not a real date does not", async () => {
    planted({ first: { resultsBy: "2027-01-25" } });
    assert.equal(intakeOf(await read(), INTAKE).resultsBy, "2027-01-25");
    planted({ first: { resultsBy: null } });
    assert.equal(intakeOf(await read(), INTAKE).resultsBy, null);
    planted({ first: { resultsBy: "2027-02-30" } });
    assert.equal(intakeOf(await read(), INTAKE).resultsBy, null);
    planted({ first: { resultsBy: "25 January" } });
    assert.equal(intakeOf(await read(), INTAKE).resultsBy, null);
  });

  test("the words come from the civil date alone, at both ends of a clock change and on 31 December", () => {
    const w = apply.hearBackWords;
    assert.equal(w("2027-01-25"), "Hear back by Mon 25 Jan");
    assert.equal(w("2027-03-28"), "Hear back by Sun 28 Mar", "the day the clocks go forward");
    assert.equal(w("2027-03-27"), "Hear back by Sat 27 Mar");
    assert.equal(w("2026-10-25"), "Hear back by Sun 25 Oct", "the day the clocks go back");
    assert.equal(w("2026-10-26"), "Hear back by Mon 26 Oct");
    assert.equal(w("2026-12-31"), "Hear back by Thu 31 Dec");
    assert.equal(w(null), null);
    assert.equal(w("2027-02-30"), null);
    assert.equal(w("tomorrow"), null);
    assert.equal(w(""), null);
  });

  // CHANGED ON PURPOSE: past the apply-by instant the day is true only for somebody who sent by then, and the
  // course page knows nobody's application, so it says no day (`hearBackFor`).
  test("it is drawn with the apply-by line before it opens and while open, never past apply-by, and never when there is nothing to say", () => {
    const base = { termId: "t", intakeId: "i", courseId: "c", opensAt: null, applyBy: new Date("2027-01-31T23:59:00Z"), resultsBy: "2027-02-08", mine: null, now: new Date("2027-01-20T12:00:00Z") };
    const line = (over) => apply.applyView({ ...base, ...over }).hearBack;
    assert.equal(line({ stage: "not-open" }), "Hear back by Mon 8 Feb");
    assert.equal(line({ stage: "open" }), "Hear back by Mon 8 Feb");
    assert.equal(line({ stage: "past-apply-by", now: new Date("2027-02-01T09:00:00Z") }), null);
    assert.equal(line({ stage: "open", resultsBy: null }), null);
    assert.equal(line({ stage: "open", resultsBy: "nonsense" }), null);
    assert.equal(line({ stage: "open", resultsBy: undefined }), null);
    assert.equal(line({ stage: "closed" }), null);
    assert.equal(apply.applyView({ ...base, stage: "invitation" }).hearBack, undefined, "an intake joined by invitation draws none");
  });

  test("the block draws it under the line, on the course's own page only", () => {
    assert.match(css("ApplyBlock.tsx"), /\{view\.hearBack \? <p className=\{styles\.line\}>\{view\.hearBack\}<\/p> : null\}/);
    assert.match(css("PerCoursePage.tsx"), /resultsBy: intake\.resultsBy,/);
    for (const file of ["IntakeCard.tsx", "IntakeCards.tsx", "CoursesListPage.tsx"]) {
      assert.doesNotMatch(css(file), /resultsBy|hearBack/, `${file} draws no hear-back line`);
    }
  });
});
