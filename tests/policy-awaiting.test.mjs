/**
 * What waits for the next privacy policy version (run with `npm test`: Node's
 * built-in runner, no emulator, no network).
 *
 * The privacy policy is not written step by step. A piece of work that newly
 * stores something about a person, lets somebody new read it, or sends it
 * somewhere adds an entry to a list kept outside this repository, and an entry
 * to `tests/policy-awaiting.registry.mjs` whose id names it. Before anything
 * is promoted to the live site, the next version is written from that list in
 * one pass and the registry is emptied.
 *
 * This file holds the registry four ways:
 *
 *  1. THE POLICY TEST'S WALKS. A file a walk of `tests/privacy-policy.test.mjs`
 *     finds on none of its lists passes only when an entry holds it, and a
 *     file on a list and in an entry fails (`tests/lib/policyAwaiting.mjs`,
 *     run here over made-up lists, and held to the one helper every walk
 *     calls).
 *  2. EVERY COLLECTION. Every Firestore collection and subcollection the code
 *     under `src` names (`tests/lib/collectionNames.mjs`) is on exactly one
 *     list: the tree this guard starts from, an entry's `collections`, or
 *     `HOLDS_NOTHING_ABOUT_A_PERSON` with why. Both ways. A call whose name is
 *     decided at run time is on a list of its own, with a reason.
 *  3. NOTHING THAT WAITS IS PROMOTED. A pull request into main fails while the
 *     registry holds anything, and the workflow that runs this file runs it on
 *     such a pull request with the variable that says so.
 *  4. THE IDS. Each is well formed and unique, its files and labels exist, and
 *     no token shaped like an id in `tests`, `src` or `docs` names an id the
 *     registry does not have.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AWAITING } from "./policy-awaiting.registry.mjs";
import { collectionNamesUnder, namesOf } from "./lib/collectionNames.mjs";
import {
  BOTH_WAYS_OUT,
  ONE_OR_THE_OTHER,
  awaitingFilesOf,
  filesOnBoth,
  filesOnNoList,
} from "./lib/policyAwaiting.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const POLICY_TEST = "tests/privacy-policy.test.mjs";
const read = (path) => readFileSync(join(REPO_ROOT, path), "utf8");

/** A made-up tree under the system's temporary folder, removed after `fn`. */
function inMadeUpTree(files, fn) {
  const root = mkdtempSync(join(tmpdir(), "policy-awaiting-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// 1. The policy test's walks
// ---------------------------------------------------------------------------

describe("1. a walk of the policy test reads the registry", () => {
  const listed = new Map([["src/lib/listed.ts", "a reason that is true of the policy as it stands"]]);

  test("a file found on no list fails, and passes once an entry holds it", () => {
    const found = ["src/lib/listed.ts", "src/lib/new.ts"];
    assert.deepEqual(filesOnNoList(found, listed, new Set()), ["src/lib/new.ts"]);
    assert.deepEqual(filesOnNoList(found, listed, new Set(["src/lib/new.ts"])), []);
    assert.deepEqual(filesOnNoList(found, listed, new Set(["src/lib/other.ts"])), ["src/lib/new.ts"]);
  });

  test("a file on the list that an entry also holds fails: one or the other", () => {
    assert.deepEqual(filesOnBoth(listed, new Set(["src/lib/listed.ts"])), ["src/lib/listed.ts"]);
    assert.deepEqual(filesOnBoth(listed, new Set(["src/lib/new.ts"])), []);
  });

  test("the files the walks accept are every entry's, and nothing else", () => {
    const files = awaitingFilesOf([
      { files: ["src/lib/one.ts"] },
      { files: ["src/lib/two.ts", "src/lib/one.ts"] },
      { files: [] },
    ]);
    assert.deepEqual([...files].sort(), ["src/lib/one.ts", "src/lib/two.ts"]);
    assert.deepEqual([...awaitingFilesOf([])], []);
  });

  test("the failures say both ways out", () => {
    assert.match(BOTH_WAYS_OUT, /put it on this list, with a reason that is true of the policy as it stands/);
    assert.match(BOTH_WAYS_OUT, /when the policy does not say it yet, put it in the `files` of the entry of tests\/policy-awaiting\.registry\.mjs/);
    assert.match(ONE_OR_THE_OTHER, /one or the other/);
  });

  test("the policy test's one walk helper asks both, with the registry, and no walk goes round it", () => {
    const source = read(POLICY_TEST);
    assert.match(source, /^import \{ AWAITING \} from "\.\/policy-awaiting\.registry\.mjs";$/m);
    assert.match(source, /^const AWAITING_FILES = awaitingFilesOf\(AWAITING\);$/m);
    const at = source.indexOf("function assertExactlyTheseFiles(found, expected, what, ifNew) {");
    assert.ok(at > 0, `${POLICY_TEST} no longer has assertExactlyTheseFiles as this guard reads it`);
    const body = source.slice(at, source.indexOf("\n}\n", at));
    assert.match(body, /filesOnBoth\(expected, AWAITING_FILES\),\s*\[\],/);
    assert.match(body, /filesOnNoList\(found, expected, AWAITING_FILES\),\s*\[\],/);
    assert.match(body, /\$\{ifNew\} \$\{BOTH_WAYS_OUT\}/);
    // The helper is declared above every top-level await, so no walk can run before it is set.
    assert.ok(source.indexOf("const AWAITING_FILES") < source.indexOf("await loadTs("));
    // Every walk goes through the helper: no other line decides a found file on its own.
    assert.doesNotMatch(source.replace(body, ""), /!expected\.has\(/);
  });
});

// ---------------------------------------------------------------------------
// 2. Every collection
// ---------------------------------------------------------------------------

/**
 * Every collection and subcollection name the code under `src` named in the
 * tree this guard starts from: the commit the privacy policy's current version
 * was written against (ae6905737325b7e6635164d9e9a3b092d18423cd). Made by
 * running `collectionNamesUnder` over that commit's `src` (read with
 * `git archive`), and by nothing else. One reason serves the whole set.
 *
 * When the next version is written, the names an entry held move here with
 * it, and the set stands for the tree that version was written against.
 */
const BASELINE_REASON = "Named by the code under src in the tree this guard starts from.";
const BASELINE_COLLECTIONS = [
  "activity", "adminLocks", "admissionApplicationPrivate", "admissionApplications", "admissionAssessments",
  "admissionDecisions", "admissionReviews", "admissionRounds", "aiSurveyAnswers", "aiSurveyCodeLimits",
  "aiSurveyCodes", "aiSurveyState", "aiSurveyUsedEmails", "anonymousFeedback", "anonymousFeedbackForms",
  "anonymousFeedbackWaiting", "applicationEmailTemplates", "applications", "attachments", "availability",
  "calendarLinks", "checkInWeeks", "circulations", "collaborators", "comments", "config", "courseApplications",
  "courseAttendance", "courseAudit", "courseBestAnswers", "courseCertificates", "courseDeletions",
  "courseEmailTemplates", "courseEnrolments", "courseExerciseResponses", "courseExplainers", "courseFacilitating",
  "courseFacilitatorGuide", "courseFeedback", "courseFeedbackSends", "courseFinishing", "courseGroupNotes",
  "courseGroupSharedNotes", "courseGroups", "courseMaterialNotes", "courseNoteDrafts", "courseNudges",
  "coursePacksAndCases", "coursePages", "coursePairs", "coursePangramChecks", "coursePitches", "coursePlacementNotes",
  "coursePredictions", "courseProgress", "courseRequests", "courseRuns", "courseSessionReports", "courseTeamEntries",
  "courseTeams", "courseTemplates", "courseTestimonials", "courseUpdates", "courseWeekReviews", "courseWeekWork",
  "courseWorkLog", "courseWorkRatings", "courses", "dataExports", "destroyAudits", "editLock", "emailSends",
  "emailVerifications", "eventAudiences", "eventCheckIns", "eventInvitations", "eventRsvps", "events", "history",
  "impersonations", "intakeApplications", "intakeDecisions", "intakeReviews", "intakeSettings", "intakeStageEmails",
  "kairosChoices", "linkScanDays", "linksPage", "maintenanceLog", "memberConductFlags", "memberNotes",
  "memberRecords", "membershipImports", "membershipPeriods", "memberships", "messageSends", "messages", "news",
  "newsletterDrafts", "programmeRatings", "projects", "publicConfig", "publicNumbers", "pushSubscriptions",
  "questionSets", "recordOpenings", "registrations", "responses", "reviews", "rows", "savedAnswers",
  "schedulerMarkers", "schedulerRuns", "signupMetrics", "societyFeedback", "societyFeedbackDeletions",
  "societyFeedbackWaiting", "sourceSheets", "stages", "subscriptionEvents", "subscriptions", "suppressedEmails",
  "surveyAnswers", "surveyPeople", "surveyQuestionSets", "surveys", "taskTemplates", "tasks", "termRankings",
  "trackedLinks", "users", "weeks", "worksheetFolders", "worksheets",
];

/**
 * A collection added since the tree above that holds nothing about a person
 * (course material, a counter, a setting), with why: it then needs no entry
 * and no policy line. Empty: nothing has been added since.
 */
const HOLDS_NOTHING_ABOUT_A_PERSON = new Map();

/**
 * The calls whose collection is decided at run time, keyed by file and the
 * call's own text with its white space taken out (no line number, so an edit
 * above it does not move the key), each with where its names come from. Both
 * ways: a new such call with no entry fails, and an entry that matches no call
 * fails. Each name such a call is handed is a name the walk reads elsewhere,
 * where the record is written, so the walk sees it there.
 */
const UNRESOLVED_COLLECTION_SITES = new Map([
  [
    "src/lib/applications/intakes/whenFree/read.ts :: db.collection(collection)",
    "byIds(db, collection, ids) reads documents by id in one read; its two callers in the same file pass the " +
      "intake's availability and applications collections by their constants.",
  ],
  [
    "src/lib/courses/sendGroups/remove.ts :: db.collection(check.collection)",
    "removalTraces asks whether anything still names a group before it goes: one read for each entry of " +
      "REMOVAL_CHECKS in the same file, which names every collection it reads.",
  ],
  [
    "src/lib/courses/weekPlanEdit/kept.ts :: db.collection(collection)",
    "countWeekKept counts a run's rows in each collection of WORK_COLLECTIONS and RECORD_COLLECTIONS in the same " +
      "file, and in courseApplications.",
  ],
  [
    "src/lib/firestore/accountDeletion.ts :: db.collection(collection)",
    "The account cascade's two sweeps by collection: deleteOwnedCourseRows (each caller in the file passes a " +
      "collection constant, or the four names of one literal table) and deleteDocAtUid (savedAnswers and " +
      "availability, by their constants).",
  ],
  [
    "src/lib/firestore/courseDeletion.ts :: db.collection(collection)",
    "The run destroy cascade: byRunId(collection) for the stage table beside it, which names every collection " +
      "it drains, and the count over the anonymous form's three collections, by their constants.",
  ],
  [
    'src/lib/firestore/courseDeletion.ts :: runRef.collection("weeks").doc(id).collection(subcollection)',
    "drainWeekSubcollection drains one subcollection under each of a run's weeks; its callers in the same file " +
      "name the subcollection.",
  ],
]);

/**
 * Where each name stands: on no list, on two or more, or listed and no longer
 * in the tree. One function of the names found and the three lists, so the
 * red cases below run the very check the tree is held to.
 */
function sortCollections(found, { baseline, awaiting, holdsNothing }) {
  const lists = [
    ["the tree this guard starts from", new Set(baseline)],
    ["an entry of tests/policy-awaiting.registry.mjs", new Set(awaiting)],
    ["HOLDS_NOTHING_ABOUT_A_PERSON", new Set(holdsNothing)],
  ];
  const foundSet = new Set(found);
  const all = [...new Set(lists.flatMap(([, names]) => [...names]))];
  return {
    unlisted: [...foundSet].filter((name) => lists.every(([, names]) => !names.has(name))).sort(),
    twice: all.filter((name) => lists.filter(([, names]) => names.has(name)).length > 1).sort(),
    gone: lists.flatMap(([where, names]) => [...names].filter((name) => !foundSet.has(name)).map((name) => `${name} (${where})`)).sort(),
  };
}

/** Which calls the walk could not read have no entry, and which entries match no call. */
function sortUnresolved(sites, registered) {
  const keys = new Set(sites.map((site) => site.key));
  return {
    unregistered: [...keys].filter((key) => !registered.has(key)).sort(),
    stale: [...registered.keys()].filter((key) => !keys.has(key)).sort(),
  };
}

const WALK = collectionNamesUnder(REPO_ROOT);
const FOUND = namesOf(WALK);
const AWAITING_COLLECTIONS = AWAITING.flatMap((entry) => entry.collections);
const LISTS = {
  baseline: BASELINE_COLLECTIONS,
  awaiting: AWAITING_COLLECTIONS,
  holdsNothing: [...HOLDS_NOTHING_ABOUT_A_PERSON.keys()],
};

describe("2. every collection the code names is on exactly one list", () => {
  test("the walk read the tree", () => {
    assert.ok(WALK.files > 1000, `the walk read ${WALK.files} files under src`);
    assert.ok(WALK.sites.length > 1000, `the walk found ${WALK.sites.length} calls that name a collection`);
    // One name from each way of naming a collection: the Admin SDK, a
    // subcollection, a document's path, and the client SDK.
    for (const name of ["users", "courseRuns", "weeks", "linksPage", "emailVerifications"]) {
      assert.ok(FOUND.includes(name), `the walk no longer finds ${name}`);
    }
  });

  test("every name is on exactly one list, and every listed name is still in the tree", () => {
    const { unlisted, twice, gone } = sortCollections(FOUND, LISTS);
    assert.deepEqual(
      unlisted,
      [],
      "these collections are new since the tree this guard starts from, and no list holds them. A collection " +
        "that keeps anything about a person goes in the `collections` of the entry of " +
        "tests/policy-awaiting.registry.mjs whose id names the step's entry in the list kept outside the " +
        "repository; one that keeps nothing about a person goes in HOLDS_NOTHING_ABOUT_A_PERSON, with why.",
    );
    assert.deepEqual(twice, [], `these collections are on two lists: ${ONE_OR_THE_OTHER}`);
    assert.deepEqual(gone, [], "these collections are listed and the code no longer names them. Take each off its list.");
  });

  test("each list holds a name once, and a new collection is one entry's", () => {
    assert.equal(new Set(BASELINE_COLLECTIONS).size, BASELINE_COLLECTIONS.length, "a name is in the baseline twice");
    assert.deepEqual([...BASELINE_COLLECTIONS].sort(), BASELINE_COLLECTIONS, "the baseline is kept in order");
    assert.equal(new Set(AWAITING_COLLECTIONS).size, AWAITING_COLLECTIONS.length, "two entries, or one twice, hold the same collection");
    assert.ok(BASELINE_REASON.length > 30);
    for (const [name, why] of HOLDS_NOTHING_ABOUT_A_PERSON) {
      assert.ok(typeof why === "string" && why.length > 40 && why !== BASELINE_REASON, `${name} needs a reason of its own a reader can weigh`);
    }
  });

  test("every call whose name is decided at run time is on the list with a reason, and every entry is such a call", () => {
    const { unregistered, stale } = sortUnresolved(WALK.unresolved, UNRESOLVED_COLLECTION_SITES);
    assert.deepEqual(
      unregistered,
      [],
      "the walk cannot read which collection these calls name. Add each to UNRESOLVED_COLLECTION_SITES with " +
        "where its names come from, and make sure each of those names is written somewhere the walk reads.",
    );
    assert.deepEqual(stale, [], "these entries match no call any more. Take them off.");
    for (const [key, why] of UNRESOLVED_COLLECTION_SITES) {
      assert.ok(why.length > 60, `${key} needs a reason a reader can weigh`);
    }
  });

  test("red: a new collection on no list fails", () => {
    const { unlisted } = sortCollections([...FOUND, "madeUpRecords"], LISTS);
    assert.deepEqual(unlisted, ["madeUpRecords"]);
  });

  test("red: a listed name the tree no longer has fails, on whichever list holds it", () => {
    assert.deepEqual(sortCollections(FOUND, { ...LISTS, baseline: [...BASELINE_COLLECTIONS, "madeUpRecords"] }).gone, [
      "madeUpRecords (the tree this guard starts from)",
    ]);
    assert.deepEqual(sortCollections(FOUND, { ...LISTS, awaiting: ["madeUpRecords"] }).gone, [
      "madeUpRecords (an entry of tests/policy-awaiting.registry.mjs)",
    ]);
    assert.deepEqual(sortCollections(FOUND, { ...LISTS, holdsNothing: ["madeUpRecords"] }).gone, [
      "madeUpRecords (HOLDS_NOTHING_ABOUT_A_PERSON)",
    ]);
  });

  test("red: a name on two lists fails", () => {
    assert.deepEqual(sortCollections(FOUND, { ...LISTS, awaiting: ["users"] }).twice, ["users"]);
  });

  test("red: a call the walk cannot read with no entry fails, and so does an entry with no call", () => {
    const sites = [{ key: "src/lib/a.ts :: db.collection(name)" }];
    assert.deepEqual(sortUnresolved(sites, new Map()).unregistered, ["src/lib/a.ts :: db.collection(name)"]);
    assert.deepEqual(sortUnresolved([], new Map([["src/lib/a.ts :: db.collection(name)", "why"]])).stale, [
      "src/lib/a.ts :: db.collection(name)",
    ]);
  });

  test("the walk reads every way the code names a collection, and reports what it cannot read", () => {
    const tree = {
      "src/lib/names.ts": [
        'export const ALPHA_COLLECTION = "alpha";',
        'export const BETA_PATH = { collection: "beta", doc: "main" } as const;',
        'const LOCAL = "gamma";',
        "export { LOCAL as GAMMA_COLLECTION };",
      ].join("\n"),
      "src/lib/again.ts": ['export { ALPHA_COLLECTION as RENAMED_ALPHA } from "./names";', 'export * from "./names";'].join("\n"),
      "src/lib/admin.ts": [
        'import { RENAMED_ALPHA, BETA_PATH, GAMMA_COLLECTION } from "@/lib/again";',
        'import * as names from "./names";',
        "declare const db: any;",
        "declare const id: string;",
        "declare const flag: boolean;",
        'const PAGE = "delta/main";',
        "export function reads(name: string) {",
        '  db.collection(RENAMED_ALPHA).doc(id).collection("epsilon");',
        "  db.collection(BETA_PATH.collection).doc(BETA_PATH.doc);",
        "  db.collection(names.ALPHA_COLLECTION);",
        "  db.collection(GAMMA_COLLECTION);",
        '  db.collection(flag ? "zeta" : `et${"a"}`);',
        "  db.doc(PAGE);",
        '  db.collectionGroup("theta");',
        "  db.collection(name);",
        "}",
        'const SHADOWED = "iota";',
        "export function shadow(SHADOWED: string) {",
        "  return db.collection(SHADOWED);",
        "}",
      ].join("\n"),
      "src/features/client.tsx": [
        'import { collection as col, doc, collectionGroup } from "firebase/firestore";',
        "declare const db: any;",
        "declare const ref: any;",
        "declare const id: string;",
        "export function client() {",
        '  doc(db, "kappa", id, "lambda", id);',
        '  col(doc(db, "mu", id), "nu");',
        "  doc(col(db, \"xi\"), id);",
        '  collectionGroup(db, "omicron");',
        '  doc(ref, "pi");',
        "}",
      ].join("\n"),
      "src/lib/notClient.ts": ["function doc(a: unknown, b: string) { return [a, b]; }", 'doc(null, "rho");'].join("\n"),
    };
    inMadeUpTree(tree, (root) => {
      const walk = collectionNamesUnder(root);
      assert.deepEqual(namesOf(walk), [
        "alpha", "beta", "delta", "epsilon", "eta", "gamma", "kappa", "lambda", "mu", "nu", "omicron", "theta", "xi", "zeta",
      ]);
      assert.deepEqual(walk.unresolved.map((site) => site.key).sort(), [
        'src/features/client.tsx :: doc(ref,"pi")',
        "src/lib/admin.ts :: db.collection(SHADOWED)",
        "src/lib/admin.ts :: db.collection(name)",
      ]);
      // And a tree that names collections nobody listed fails the check above.
      assert.deepEqual(sortCollections(namesOf(walk), LISTS).unlisted, namesOf(walk));
    });
  });
});
