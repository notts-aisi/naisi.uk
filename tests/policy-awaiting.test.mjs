/**
 * What waits for the next privacy policy version (run with `npm test`: Node's
 * built-in runner, no emulator, no network).
 *
 * The privacy policy is not written step by step. A piece of work that newly
 * stores something about a person, lets somebody new read it, or sends it
 * somewhere adds an entry to a list kept outside this repository, and an entry
 * to `tests/policy-awaiting.registry.mjs` whose id names it. Before anything
 * is promoted to the live site, the next version is written from that list in
 * one pass.
 *
 * This file holds the registry these ways:
 *
 *  1. THE POLICY TEST'S WALKS. Every walk of `tests/privacy-policy.test.mjs`
 *     that holds files to a list hands what it found to
 *     `assertExactlyTheseFiles` or `assertWalkFinds`, which read the registry
 *     by the walk's own description (`tests/lib/policyAwaiting.mjs`): a file
 *     the walk finds on none of its lists passes only when an entry holds it
 *     for that walk. A walk that holds a PROPERTY every file it finds must have
 *     takes no entry, and is on STRICT_WALKS with why. Read both ways from the
 *     test's own source (`tests/lib/policyWalks.mjs`), so a walk written either
 *     way and not listed fails.
 *  2. EVERY COLLECTION the code under `src` names
 *     (`tests/lib/collectionNames.mjs`), 3. EVERY EMAIL KIND AND NOTICE
 *     SURFACE the log can hold (`tests/lib/sendLogUnions.mjs`), and 4. EVERY
 *     OUTSIDE HOST the code writes an address for and every package the site
 *     runs on (`tests/lib/outsideHosts.mjs`): each name is on exactly one
 *     list, the tree this guard starts from, an entry's own list, or a list of
 *     things that hold nothing about a person, with why. Both ways. What a
 *     walk cannot read is listed with a reason, never skipped.
 *  5. PINNED TO THE POLICY VERSION. Each of those trees has a digest pinned to
 *     the current version, and the ids entered while it is current are kept
 *     beside it: adding a name to a tree, dropping an entry or emptying the
 *     registry fails until the next version is written.
 *  6. NOTHING THAT WAITS IS PROMOTED. A pull request into main fails while the
 *     registry holds anything, saying what the promoter does, in order; the
 *     workflow that runs this file runs it on such a pull request with the
 *     variable that says so.
 *  7. THE IDS. Each is `PL-` and three digits, unique, its files, walks and
 *     labels exist, and no token shaped like an id in `tests`, `src` or `docs`
 *     names an id the registry does not have. PINNED's own literal in this
 *     file is the one place left out of that walk: its ids are the record a
 *     promotion keeps after emptying the registry, held by their form, so
 *     only a pointer written anywhere else fails then.
 *
 * What it does NOT hold: a new field on a record that already exists, a new
 * reader that no walk of the policy test looks for, a new path in Storage, and
 * anything outside `src` but the site's packages. Nor do the email and host
 * walks see an email of a kind the log already has or one sent with no kind, a
 * push, new data sent to a service the site already uses, or the host of an
 * address built at run time. Those are held by each step's entry in the list
 * and by review.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AWAITING } from "./policy-awaiting.registry.mjs";
import { collectionNamesUnder, namesOf } from "./lib/collectionNames.mjs";
import { outsideHostsUnder, runtimePackagesOf } from "./lib/outsideHosts.mjs";
import { sendLogUnions } from "./lib/sendLogUnions.mjs";
import {
  DEAD_ENTRY,
  ONE_OR_THE_OTHER,
  bothWaysOut,
  filesOnBoth,
  filesOnNoList,
  heldFor,
  heldNotFound,
  withoutHeld,
} from "./lib/policyAwaiting.mjs";
import { folderImportsOf, repeatedDescriptions, walkCallsOf, walkSitesOf } from "./lib/policyWalks.mjs";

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

/** The walks of the policy test, read from its source: each helper call and the description it passes. */
const POLICY_SOURCE = read(POLICY_TEST);
const POLICY_WALKS = walkCallsOf(POLICY_SOURCE);
const WALK_NAMES = new Set(POLICY_WALKS.calls.map((call) => call.what));

/** Each held file whose walk is no walk of the policy test. */
function heldForNoWalk(awaiting, walkNames) {
  return awaiting.flatMap((entry) =>
    entry.files.filter((held) => !walkNames.has(held.walk)).map((held) => `${entry.id}: ${held.file} (${held.walk})`),
  );
}

/** Each file held twice for one walk, by one entry or two. */
function heldTwice(awaiting) {
  const seen = new Map();
  for (const entry of awaiting) {
    for (const held of entry.files) {
      const key = `${held.file} (${held.walk})`;
      seen.set(key, [...(seen.get(key) ?? []), entry.id]);
    }
  }
  return [...seen].filter(([, ids]) => ids.length > 1).map(([key, ids]) => `${key}: ${ids.join(", ")}`).sort();
}

/**
 * The walks of the policy test that hold no list an entry could add to: each a
 * PROPERTY every file it finds must have (every route that reaches the private
 * answer logs the opening), or a check of the policy's own files. No entry can
 * satisfy one. Keyed as `walkSitesOf` keys a site (the test or describe it is
 * in, and its call with the white space taken out), with how many such calls
 * there are, and why it is a property and not a list. Every other walk of the
 * policy test hands what it found to `assertExactlyTheseFiles` or
 * `assertWalkFinds`, which read the registry.
 */
const STRICT_WALKS = new Map([
  [
    'every version file on disk is listed in POLICIES :: readdirSync(join(SRC,"content/legal",key))',
    { sites: 1, why: "Lists the policy's own version files on disk, to hold them to the site's list of versions: a check of the policy's files, never a reader of anything about a person." },
  ],
  [
    "pointers to a version file :: textFilesUnder(join(REPO_ROOT,root))",
    { sites: 1, why: "Every pointer to a version file in src and docs names a version that exists: a property of every pointer, so a file it finds is never a new reader." },
  ],
  [
    "the applying section exists, is in the table of contents, and every link into the policy names a section it has :: textFilesUnder(SRC)",
    { sites: 1, why: "Every link into the policy from src names a section the current version has: a property of every link, never a list of readers." },
  ],
  [
    "the anonymous form keeps three answers, the programme and the day, reads nothing of the person, moves each day's answers overnight, is read from the next day by the lead and admins, and goes with the run :: sourceFilesNaming(/./)",
    { sites: 1, why: "No file of the anonymous form reaches survey code: a wall every file of the form keeps, which \"never records who answers\" rests on, so no entry may let one through." },
  ],
  [
    "a programme's lead reads its check-ins a whole week at a time, every group's together, totals from three answers and comments from five, never a name, a group or who answered, and cannot download them :: sourceFilesNaming(/\\b(?:readProgrammeCheckIns|leadSurveysOverview)\\(/)",
    { sites: 1, why: "No API route calls the lead's check-ins reader, so neither view reaches a browser: a property of where the reader runs. A new reader is found by the walk \"reading a programme's check-ins for its lead\", which takes an entry." },
  ],
  [
    "the list of changes from v6 is numbered in order, cross-refers to items that are there, and names files that exist :: textFilesUnder(SRC)",
    { sites: 1, why: "Frozen version 7's header names files, and each must exist: a check of a frozen version's words, never a list of readers." },
  ],
  [
    'the access-requirements read log :: routeFilesUnder(join(SRC,"app/api"))',
    { sites: 1, why: "Every route that reaches the access-requirements answer logs the opening, as the policy promises of every reading: a property of every such route, so no entry may excuse one." },
  ],
  [
    "nothing in src quotes the weekly note's sentence as versions 15 to 17 had it, outside the frozen versions themselves :: textFilesUnder(SRC)",
    { sites: 1, why: "No file quotes the weekly note's replaced sentence: a property of the code's words, never a list of readers." },
  ],
]);

/**
 * What the policy test imports that could read a folder, each with why. A new
 * one is a way of walking the tree the walk reader above does not know: teach
 * it (`FOLDER_READS` in tests/lib/policyWalks.mjs), then list it here.
 */
const POLICY_TEST_READERS = new Map([
  ["node:fs: existsSync", "asks whether one path exists; reads no folder"],
  ["node:fs: readFileSync", "reads one file by its path; reads no folder"],
  ["node:fs: readdirSync", "reads a folder: every call of it, and of every function of the file that makes one, is a walk read above"],
  ["./policy-awaiting.registry.mjs", "the registry itself, a list of entries"],
  ["./lib/policyAwaiting.mjs", "the pure functions a walk reads the registry through; none reads a folder"],
  [
    "(an import this reader cannot read: import(awaittranspileToDataUrl(join(SRC,relativePath))))",
    "loadTs: one module of src, named by the caller and transpiled, imported to call its own functions; it reads no folder",
  ],
]);

/** Which keyed sites are on no list, which entries match a different number of sites, and which match none. */
function sortSites(sites, strict) {
  const counts = new Map();
  for (const site of sites.filter((each) => each.routedBy === null)) counts.set(site.key, (counts.get(site.key) ?? 0) + 1);
  return {
    unlisted: [...counts.keys()].filter((key) => !strict.has(key)).sort(),
    miscounted: [...counts].filter(([key, count]) => strict.has(key) && strict.get(key).sites !== count).map(([key, count]) => `${key} (${count})`).sort(),
    stale: [...strict.keys()].filter((key) => !counts.has(key)).sort(),
  };
}

const POLICY_SITES = walkSitesOf(read(POLICY_TEST));

describe("1. a walk of the policy test reads the registry", () => {
  const listed = new Map([["src/lib/listed.ts", "a reason that is true of the policy as it stands"]]);
  const made = (files) => [{ id: ["PL", "901"].join("-"), files, collections: [], labels: [] }];

  test("a file found on no list fails, and passes once an entry holds it for that walk", () => {
    const found = ["src/lib/listed.ts", "src/lib/new.ts"];
    assert.deepEqual(filesOnNoList(found, listed, new Set()), ["src/lib/new.ts"]);
    const held = heldFor(made([{ file: "src/lib/new.ts", walk: "walk a" }]), "walk a");
    assert.deepEqual(filesOnNoList(found, listed, held), []);
    assert.deepEqual(filesOnNoList(found, listed, new Set(["src/lib/other.ts"])), ["src/lib/new.ts"]);
  });

  test("red: a file held for one walk does not satisfy another", () => {
    const registry = made([{ file: "src/lib/new.ts", walk: "walk a" }]);
    assert.deepEqual(filesOnNoList(["src/lib/new.ts"], new Map(), heldFor(registry, "walk b")), ["src/lib/new.ts"]);
    assert.deepEqual([...heldFor(registry, "walk b")], []);
  });

  test("a file on one walk's list can be held for a second walk that newly finds it", () => {
    const registry = made([{ file: "src/lib/listed.ts", walk: "walk b" }]);
    // Walk a lists it: nothing is held for walk a, so walk a is as it was.
    assert.deepEqual(filesOnBoth(listed, heldFor(registry, "walk a")), []);
    assert.deepEqual(filesOnNoList(["src/lib/listed.ts"], listed, heldFor(registry, "walk a")), []);
    // Walk b does not list it, and the entry holds it for walk b.
    assert.deepEqual(filesOnNoList(["src/lib/listed.ts"], new Map(), heldFor(registry, "walk b")), []);
    assert.deepEqual(heldNotFound(["src/lib/listed.ts"], heldFor(registry, "walk b")), []);
  });

  test("red: a file on a walk's list and held for the same walk fails: one or the other", () => {
    const held = heldFor(made([{ file: "src/lib/listed.ts", walk: "walk a" }]), "walk a");
    assert.deepEqual(filesOnBoth(listed, held), ["src/lib/listed.ts"]);
    assert.deepEqual(filesOnBoth(listed, new Set(["src/lib/new.ts"])), []);
  });

  test("red: a held file its walk does not find fails (a dead entry)", () => {
    const held = heldFor(made([{ file: "src/lib/gone.ts", walk: "walk a" }]), "walk a");
    assert.deepEqual(heldNotFound(["src/lib/listed.ts"], held), ["src/lib/gone.ts"]);
    assert.deepEqual(heldNotFound(["src/lib/gone.ts"], held), []);
  });

  test("red: a held file whose walk names no walk of the policy test fails, and so does a file held twice for one walk", () => {
    const names = new Set(["walk a"]);
    const id = ["PL", "901"].join("-");
    assert.deepEqual(heldForNoWalk(made([{ file: "src/lib/new.ts", walk: "walk c" }]), names), [`${id}: src/lib/new.ts (walk c)`]);
    assert.deepEqual(heldForNoWalk(made([{ file: "src/lib/new.ts", walk: "walk a" }]), names), []);
    const twice = [...made([{ file: "src/lib/new.ts", walk: "walk a" }]), ...made([{ file: "src/lib/new.ts", walk: "walk a" }])];
    assert.deepEqual(heldTwice(twice), [`src/lib/new.ts (walk a): ${id}, ${id}`]);
    assert.deepEqual(heldTwice(made([{ file: "src/lib/new.ts", walk: "walk a" }, { file: "src/lib/new.ts", walk: "walk b" }])), []);
  });

  test("the failures say both ways out, with the walk to name", () => {
    assert.match(bothWaysOut("walk a"), /put it on this list, with a reason that is true of the policy as it stands/);
    assert.match(bothWaysOut("walk a"), /put `\{ file, walk \}` in the `files` of the entry of tests\/policy-awaiting\.registry\.mjs/);
    assert.match(bothWaysOut("walk a"), /with walk: "walk a"\.$/);
    assert.match(ONE_OR_THE_OTHER, /one or the other/);
    assert.match(DEAD_ENTRY, /the walk does not find them/);
  });

  test("every walk of the policy test passes a description that is its own, so an entry can name it", () => {
    assert.ok(POLICY_WALKS.calls.length > 60, `read ${POLICY_WALKS.calls.length} walks`);
    assert.deepEqual(POLICY_WALKS.unreadable, [], "these walks pass a description this guard cannot read, so no entry could name them");
    assert.deepEqual(repeatedDescriptions(POLICY_WALKS.calls), [], "these descriptions are passed by more than one walk");
    assert.deepEqual(repeatedDescriptions([{ what: "a" }, { what: "b" }, { what: "a" }]), ["a"]);
    const { calls, unreadable } = walkCallsOf(
      ['assertExactlyTheseFiles(found, listed, "reading a");', "assertExactlyTheseFiles(found, listed, `reading ${what}`);", "other(found, listed, \"no\");"].join("\n"),
    );
    assert.deepEqual(calls.map((call) => call.what), ["reading a"]);
    assert.deepEqual(unreadable.map((call) => call.text), ["`reading ${what}`"]);
  });

  test("every file an entry holds is held for a walk of the policy test, once", () => {
    assert.deepEqual(heldForNoWalk(AWAITING, WALK_NAMES), [], "these files are held for a walk the policy test has no description of");
    assert.deepEqual(heldTwice(AWAITING), [], "these files are held twice for one walk");
  });

  test("every walk of the policy test is one or the other: routed through a helper that reads the registry, or a property on STRICT_WALKS", () => {
    const routed = POLICY_SITES.sites.filter((site) => site.routedBy !== null);
    assert.ok(routed.length >= POLICY_WALKS.calls.length && POLICY_SITES.sites.length > 90, `read ${POLICY_SITES.sites.length} walks`);
    assert.deepEqual(
      POLICY_SITES.walkers,
      ["callersOf", "routeFilesUnder", "sourceFilesNaming", "textFilesUnder", "walk"],
      `the functions of ${POLICY_TEST} that read a folder are not the five this guard was written against: a walker ` +
        "was added, renamed or taken out. Every call of a new one is a walk: route it through assertExactlyTheseFiles " +
        "or assertWalkFinds, or list it in STRICT_WALKS with why, and then add its name here.",
    );
    const { unlisted, miscounted, stale } = sortSites(POLICY_SITES.sites, STRICT_WALKS);
    assert.deepEqual(
      unlisted,
      [],
      "these walks of the policy test hold what they found to a list directly. Hand it to assertExactlyTheseFiles or " +
        "assertWalkFinds with a description of its own, so an entry can hold a file for it; or, if it is a property " +
        "every file it finds must have, list it in STRICT_WALKS with why.",
    );
    assert.deepEqual(miscounted, [], "these walks of STRICT_WALKS are called a different number of times: list the new call, or route it");
    assert.deepEqual(stale, [], "these entries of STRICT_WALKS match no walk of the policy test any more. Take them off.");
    for (const [key, { why }] of STRICT_WALKS) assert.ok(why.length > 60, `${key} needs a reason a reader can weigh`);
    // A routed walk reaches a description the registry can name.
    for (const site of routed) assert.ok(WALK_NAMES.has(site.routedBy), `line ${site.line} reaches a helper whose description is not a plain string`);
  });

  test("the policy test reads folders only the ways the walk reader knows", () => {
    assert.deepEqual(
      folderImportsOf(read(POLICY_TEST)),
      [...POLICY_TEST_READERS.keys()].sort(),
      `${POLICY_TEST} imports something that could read a folder and is not on POLICY_TEST_READERS, or no longer ` +
        "imports one that is. A new one is a way of walking the tree the walk reader does not know: teach it " +
        "(FOLDER_READS in tests/lib/policyWalks.mjs), then list it in POLICY_TEST_READERS with why; take off one " +
        "that is no longer imported.",
    );
  });

  test("red: a walk written either way that is not listed fails, and a routed one passes", () => {
    const made = [
      'import { readdirSync, globSync } from "node:fs";',
      "function filesUnder(dir) { return readdirSync(dir); }",
      "const ownWalker = (dir) => filesUnder(dir);",
      'test("one", () => {',
      '  assert.deepEqual(sourceFilesNaming(/a/), [], "a direct walk");',
      '  assertWalkFinds(sourceFilesNaming(/b/), [], "walk b");',
      "  const found = ownWalker(SRC).filter(Boolean);",
      '  assertExactlyTheseFiles(found, new Map(), "walk c", "");',
      "  for (const file of globSync(\"src/**\")) assert.ok(file);",
      "  assert.deepEqual(filesUnder(SRC), []);",
      "  assert.deepEqual(filesUnder(SRC), []);",
      "});",
      "function sourceFilesNaming(pattern) { return filesUnder(SRC).filter((file) => pattern.test(file)); }",
    ].join("\n");
    const { walkers, sites } = walkSitesOf(made);
    assert.deepEqual(walkers, ["filesUnder", "ownWalker", "sourceFilesNaming"]);
    assert.deepEqual(sites.filter((site) => site.routedBy !== null).map((site) => site.routedBy).sort(), ["walk b", "walk c"]);
    const keyed = new Map([["one :: filesUnder(SRC)", { sites: 1, why: "w" }]]);
    const { unlisted, miscounted } = sortSites(sites, keyed);
    assert.deepEqual(unlisted, ['one :: globSync("src/**")', "one :: sourceFilesNaming(/a/)"]);
    assert.deepEqual(miscounted, ["one :: filesUnder(SRC) (2)"], "a second call of a listed property's text is counted");
    assert.deepEqual(sortSites([], keyed).stale, ["one :: filesUnder(SRC)"]);
    assert.deepEqual(folderImportsOf(made), ["node:fs: globSync", "node:fs: readdirSync"]);
  });

  test("red, for every walk that reads the registry: a file found on no list and held by no entry fails it, held for it passes, held for another walk fails it", () => {
    const madeUp = "src/zz/madeUpReader.ts";
    const names = [...WALK_NAMES];
    assert.equal(names.length, POLICY_WALKS.calls.length);
    for (const [at, walk] of names.entries()) {
      const other = names[(at + 1) % names.length];
      const unheld = heldFor(AWAITING, walk);
      // assertExactlyTheseFiles's check, and assertWalkFinds's.
      assert.deepEqual(filesOnNoList([madeUp], new Map(), unheld), [madeUp], walk);
      assert.notDeepEqual(withoutHeld([madeUp], unheld), [], walk);
      const registry = [...AWAITING, { id: ["PL", "906"].join("-"), files: [{ file: madeUp, walk }], collections: [], labels: [] }];
      assert.deepEqual(filesOnNoList([madeUp], new Map(), heldFor(registry, walk)), [], walk);
      assert.deepEqual(withoutHeld([madeUp], heldFor(registry, walk)), [], walk);
      assert.deepEqual(filesOnNoList([madeUp], new Map(), heldFor(registry, other)), [madeUp], walk);
      assert.deepEqual(withoutHeld([[madeUp, 1]], heldFor(registry, other)), [[madeUp, 1]], walk);
    }
  });

  test("the policy test's direct walks go through assertWalkFinds, which with nothing held is the comparison they made before", () => {
    const at = POLICY_SOURCE.indexOf("function assertWalkFinds(found, expected, what, message) {");
    assert.ok(at > 0, `${POLICY_TEST} no longer has assertWalkFinds as this guard reads it`);
    const body = POLICY_SOURCE.slice(at, POLICY_SOURCE.indexOf("\n}\n", at));
    assert.match(body, /const held = heldForWalk\(what\);/);
    assert.match(body, /expected\.filter\(\(item\) => held\.has\(fileOf\(item\)\)\),\s*\[\],/);
    assert.match(body, /assert\.deepEqual\(withoutHeld\(found, held\), expected, `\$\{message \?\? `the files \$\{what\} are not the list`\} \$\{bothWaysOut\(what\)\}`\);/);
    assert.match(body, /assert\.deepEqual\(heldNotFound\(found\.map\(fileOf\), held\), \[\], `these files are held for \$\{what\}\. \$\{DEAD_ENTRY\}`\);/);
    assert.equal((body.match(/assert\./g) ?? []).length, 3, "assertWalkFinds asserts something more");
    // With nothing held, what it compares is what the walk found.
    const found = ["src/a.ts", ["src/b.ts", 2]];
    assert.deepEqual(withoutHeld(found, new Set()), found);
  });

  test("the policy test's walk helper asks all three, with the files held for its own walk", () => {
    assert.match(POLICY_SOURCE, /^import \{ AWAITING \} from "\.\/policy-awaiting\.registry\.mjs";$/m);
    assert.match(POLICY_SOURCE, /^const heldForWalk = \(what\) => heldFor\(AWAITING, what\);$/m);
    const at = POLICY_SOURCE.indexOf("function assertExactlyTheseFiles(found, expected, what, ifNew) {");
    assert.ok(at > 0, `${POLICY_TEST} no longer has assertExactlyTheseFiles as this guard reads it`);
    const body = POLICY_SOURCE.slice(at, POLICY_SOURCE.indexOf("\n}\n", at));
    assert.match(body, /const held = heldForWalk\(what\);/);
    assert.match(body, /filesOnBoth\(expected, held\),\s*\[\],/);
    assert.match(body, /filesOnNoList\(found, expected, held\),\s*\[\],/);
    assert.match(body, /\$\{ifNew\} \$\{bothWaysOut\(what\)\}/);
    assert.match(body, /assert\.deepEqual\(heldNotFound\(found, held\), \[\], `these files are held for \$\{what\}\. \$\{DEAD_ENTRY\}`\);/);
    // The helper is declared above every top-level await, so no walk can run before it is set.
    assert.ok(POLICY_SOURCE.indexOf("const heldForWalk") < POLICY_SOURCE.indexOf("await loadTs("));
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
 * A name of the tree above that the code no longer names, with why. The tree
 * above is pinned to the policy version (section 5), so a name the code drops
 * stays in it and comes here, until the next version is written and the tree
 * is pinned again. Empty: the code names every one of them.
 */
const NO_LONGER_NAMED_COLLECTIONS = new Map();

/**
 * The calls whose collection is decided at run time, keyed by file and the
 * call's own text with its white space taken out (no line number, so an edit
 * above it does not move the key), each with how many calls of that text the
 * file makes and where their names come from. Both ways: a new such call with
 * no entry fails, a further call of a listed text fails on its count, and an
 * entry that matches no call fails. Each name such a call is handed is a name the walk reads elsewhere,
 * where the record is written, so the walk sees it there.
 */
const UNRESOLVED_COLLECTION_SITES = new Map([
  [
    "src/lib/applications/intakes/whenFree/read.ts :: db.collection(collection)",
    {
      sites: 1,
      why:
        "byIds(db, collection, ids) reads documents by id in one read; its two callers in the same file pass the " +
        "intake's availability and applications collections by their constants.",
    },
  ],
  [
    "src/lib/courses/sendGroups/remove.ts :: db.collection(check.collection)",
    {
      sites: 3,
      why:
        "removalTraces asks whether anything still names a group before it goes: one read for each entry of " +
        "REMOVAL_CHECKS in the same file, which names every collection it reads.",
    },
  ],
  [
    "src/lib/courses/weekPlanEdit/kept.ts :: db.collection(collection)",
    {
      sites: 1,
      why:
        "countWeekKept counts a run's rows in each collection of WORK_COLLECTIONS and RECORD_COLLECTIONS in the same " +
        "file, and in courseApplications.",
    },
  ],
  [
    "src/lib/firestore/accountDeletion.ts :: db.collection(collection)",
    {
      sites: 2,
      why:
        "The account cascade's two sweeps by collection: deleteOwnedCourseRows (each caller in the file passes a " +
        "collection constant, or the four names of one literal table) and deleteDocAtUid (savedAnswers and " +
        "availability, by their constants).",
    },
  ],
  [
    "src/lib/firestore/courseDeletion.ts :: db.collection(collection)",
    {
      sites: 2,
      why:
        "The run destroy cascade: byRunId(collection) for the stage table beside it, which names every collection " +
        "it drains, and the count over the anonymous form's three collections, by their constants.",
    },
  ],
  [
    'src/lib/firestore/courseDeletion.ts :: runRef.collection("weeks").doc(id).collection(subcollection)',
    {
      sites: 1,
      why:
        "drainWeekSubcollection drains one subcollection under each of a run's weeks; its callers in the same file " +
        "name the subcollection.",
    },
  ],
]);


/**
 * Where each name stands against the lists of one kind of thing (here the
 * collections; the email kinds and surfaces, and the outside hosts and
 * packages, below): on no list, on two or more, listed and no longer in the
 * tree, or said to be no longer named and still named (or never in the tree
 * the guard starts from). One function of the names found and the lists, so
 * the red cases below run the very check the tree is held to.
 */
function sortNames(found, { baseline, awaiting, holdsNothing, noLongerNamed = [] }, nothingName = "HOLDS_NOTHING_ABOUT_A_PERSON") {
  const foundSet = new Set(found);
  const dropped = new Set(noLongerNamed);
  const lists = [
    ["the tree this guard starts from", new Set(baseline.filter((name) => !dropped.has(name)))],
    ["an entry of tests/policy-awaiting.registry.mjs", new Set(awaiting)],
    [nothingName, new Set(holdsNothing)],
  ];
  const all = [...new Set(lists.flatMap(([, names]) => [...names]))];
  return {
    unlisted: [...foundSet].filter((name) => lists.every(([, names]) => !names.has(name))).sort(),
    twice: all.filter((name) => lists.filter(([, names]) => names.has(name)).length > 1).sort(),
    gone: lists.flatMap(([where, names]) => [...names].filter((name) => !foundSet.has(name)).map((name) => `${name} (${where})`)).sort(),
    notGone: [...dropped].filter((name) => foundSet.has(name) || !baseline.includes(name)).sort(),
  };
}
const sortCollections = (found, lists) => sortNames(found, lists);

/** Which calls the walk could not read have no entry, which entries count a different number of calls, and which match none. */
function sortUnresolved(sites, registered) {
  const counts = new Map();
  for (const site of sites) counts.set(site.key, (counts.get(site.key) ?? 0) + 1);
  return {
    unregistered: [...counts.keys()].filter((key) => !registered.has(key)).sort(),
    miscounted: [...counts].filter(([key, count]) => registered.has(key) && registered.get(key).sites !== count).map(([key, count]) => `${key} (${count})`).sort(),
    stale: [...registered.keys()].filter((key) => !counts.has(key)).sort(),
  };
}

const WALK = collectionNamesUnder(REPO_ROOT);
const FOUND = namesOf(WALK);
const AWAITING_COLLECTIONS = AWAITING.flatMap((entry) => entry.collections);
const LISTS = {
  baseline: BASELINE_COLLECTIONS,
  awaiting: AWAITING_COLLECTIONS,
  holdsNothing: [...HOLDS_NOTHING_ABOUT_A_PERSON.keys()],
  noLongerNamed: [...NO_LONGER_NAMED_COLLECTIONS.keys()],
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
    const { unlisted, twice, gone, notGone } = sortCollections(FOUND, LISTS);
    assert.deepEqual(
      unlisted,
      [],
      "these collections are new since the tree this guard starts from, and no list holds them. A collection " +
        "that keeps anything about a person goes in the `collections` of the entry of " +
        "tests/policy-awaiting.registry.mjs whose id names the step's entry in the list kept outside the " +
        "repository; one that keeps nothing about a person goes in HOLDS_NOTHING_ABOUT_A_PERSON, with why.",
    );
    assert.deepEqual(twice, [], `these collections are on two lists: ${ONE_OR_THE_OTHER}`);
    assert.deepEqual(
      gone,
      [],
      "these collections are listed and the code no longer names them. Take each off an entry or " +
        "HOLDS_NOTHING_ABOUT_A_PERSON; one in the tree this guard starts from goes in NO_LONGER_NAMED_COLLECTIONS, " +
        "with why, because that tree is pinned to the policy version.",
    );
    assert.deepEqual(notGone, [], "these are in NO_LONGER_NAMED_COLLECTIONS and the code names them, or the tree this guard starts from never had them.");
    for (const [name, why] of NO_LONGER_NAMED_COLLECTIONS) assert.ok(typeof why === "string" && why.length > 40, `${name} needs a reason of its own`);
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
    const { unregistered, miscounted, stale } = sortUnresolved(WALK.unresolved, UNRESOLVED_COLLECTION_SITES);
    assert.deepEqual(
      unregistered,
      [],
      "the walk cannot read which collection these calls name. Add each to UNRESOLVED_COLLECTION_SITES with " +
        "where its names come from, and make sure each of those names is written somewhere the walk reads.",
    );
    assert.deepEqual(miscounted, [], "these files make a different number of such calls than their entry says: say where the new call's names come from, and count it.");
    assert.deepEqual(stale, [], "these entries match no call any more. Take them off.");
    for (const [key, { sites, why }] of UNRESOLVED_COLLECTION_SITES) {
      assert.ok(Number.isInteger(sites) && sites > 0, `${key} needs its count of calls`);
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

  test("red: a name of the tree this guard starts from that the code drops is said to be gone, and one said to be gone that the code still names fails", () => {
    const tree = FOUND.filter((name) => name !== "users");
    assert.deepEqual(sortCollections(tree, LISTS).gone, ["users (the tree this guard starts from)"]);
    assert.deepEqual(sortCollections(tree, { ...LISTS, noLongerNamed: ["users"] }).gone, []);
    assert.deepEqual(sortCollections(FOUND, { ...LISTS, noLongerNamed: ["users"] }).notGone, ["users"]);
    assert.deepEqual(sortCollections(FOUND, { ...LISTS, noLongerNamed: ["madeUpRecords"] }).notGone, ["madeUpRecords"]);
  });

  test("red: a call the walk cannot read with no entry fails, and so does an entry with no call", () => {
    const sites = [{ key: "src/lib/a.ts :: db.collection(name)" }];
    assert.deepEqual(sortUnresolved(sites, new Map()).unregistered, ["src/lib/a.ts :: db.collection(name)"]);
    assert.deepEqual(sortUnresolved([], new Map([["src/lib/a.ts :: db.collection(name)", { sites: 1, why: "why" }]])).stale, [
      "src/lib/a.ts :: db.collection(name)",
    ]);
    // A further call of the same text in a listed file fails on its count.
    const listed = new Map([["src/lib/a.ts :: db.collection(name)", { sites: 1, why: "why" }]]);
    assert.deepEqual(sortUnresolved([...sites, ...sites], listed).miscounted, ["src/lib/a.ts :: db.collection(name) (2)"]);
    assert.deepEqual(sortUnresolved(sites, listed), { unregistered: [], miscounted: [], stale: [] });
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

// ---------------------------------------------------------------------------
// Every email kind and notice surface the log can hold
// ---------------------------------------------------------------------------

/**
 * Every kind and notice surface the email log could hold in the tree this
 * guard starts from (the commit named above), as `kind:<name>` and
 * `surface:<name>`: read with `sendLogUnions` from that commit's
 * `src/lib/firestore/emailSends.ts`, and by nothing else. The log's writers
 * take a kind of the one union and a surface of the other, so the typecheck
 * holds every send the code makes to one of these names, and a new kind of
 * email is a new name.
 */
const BASELINE_EMAILS = [
  "kind:admin-alert", "kind:admin-test", "kind:admissions", "kind:application", "kind:application-test",
  "kind:broadcast", "kind:course-added-by-hand", "kind:course-application", "kind:course-broadcast",
  "kind:course-certificate", "kind:course-enrolment", "kind:course-facilitator", "kind:course-feedback",
  "kind:course-join-link", "kind:course-joining-online", "kind:course-move", "kind:course-notice",
  "kind:course-nudge", "kind:course-request", "kind:course-taken-off", "kind:course-test", "kind:course-visit",
  "kind:event-announcement", "kind:event-invitation", "kind:message", "kind:message-test", "kind:newsletter",
  "kind:notice", "kind:offer-more-time", "kind:offer-reminder", "kind:offer-withdrawn", "kind:rsvp",
  "kind:subscription-added", "kind:subscription-confirm", "kind:subscription-welcome", "kind:task",
  "kind:team-reply", "kind:unknown", "surface:course-check-in", "surface:course-check-in-reminder",
  "surface:course-follow-up", "surface:course-group", "surface:course-room", "surface:course-run",
  "surface:course-survey", "surface:course-week", "surface:course-week-remind-by-hand",
  "surface:course-week-reminder", "surface:event-broadcast", "surface:event-cancel",
  "surface:event-invitation", "surface:event-survey", "surface:intake-applicants", "surface:messages",
  "surface:survey-blanks",
];

/**
 * A kind or surface added since that tells nobody anything new about a person
 * (a second label for a send the log already had), with why. Empty.
 */
const SENDS_NOTHING_NEW = new Map();

/** A kind or surface of the tree above the log can no longer hold, with why (the tree is pinned). Empty. */
const NO_LONGER_SENT = new Map();

/**
 * Every place the code casts a value to a kind or a surface, which could
 * write a name the unions do not hold, keyed by file and the cast's text, each
 * with why it writes nothing to the log.
 */
const SEND_LOG_CASTS = new Map([
  ["src/lib/messages/sentSenders.ts :: kind as EmailSendKind", "Sent's lookup of how a row already in the log is listed: it reads its table by the row's kind and writes nothing."],
  ["src/lib/messages/sentSenders.ts :: surface as EmailSendSurface", "Sent's lookup of how a row already in the log is listed: it reads its table by the row's surface and writes nothing."],
]);

const EMAIL_SENDS = "src/lib/firestore/emailSends.ts";

/** Every cast to a kind or a surface in the code under a tree's src, as `file :: text`, comments left out. */
function sendLogCastsUnder(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name)) {
        const code = readFileSync(join(root, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
        for (const m of code.matchAll(/([\w.$]+)\s+as\s+(EmailSendKind|EmailSendSurface)\b|<(EmailSendKind|EmailSendSurface)>\s*([\w.$]+)/g)) {
          out.push(m[1] ? `${path} :: ${m[1]} as ${m[2]}` : `${path} :: <${m[3]}>${m[4]}`);
        }
      }
    }
  };
  walk("src");
  return out.sort();
}

const SEND_LOG = sendLogUnions(read(EMAIL_SENDS));
const FOUND_EMAILS = [...SEND_LOG.kinds.map((kind) => `kind:${kind}`), ...SEND_LOG.surfaces.map((surface) => `surface:${surface}`)].sort();
const EMAIL_LISTS = {
  baseline: BASELINE_EMAILS,
  awaiting: AWAITING.flatMap((entry) => entry.emails),
  holdsNothing: [...SENDS_NOTHING_NEW.keys()],
  noLongerNamed: [...NO_LONGER_SENT.keys()],
};

describe("every email kind and notice surface the log can hold is on exactly one list", () => {
  test("the unions were read, whole", () => {
    assert.deepEqual(SEND_LOG.unreadable, [], `a member of a union of ${EMAIL_SENDS} is not a quoted name, so this guard cannot read it`);
    assert.ok(SEND_LOG.kinds.length > 30 && SEND_LOG.surfaces.length > 10, "the unions were not read");
    assert.ok(SEND_LOG.kinds.includes("notice") && SEND_LOG.surfaces.includes("messages"));
  });

  test("every kind and surface is on exactly one list, and every listed one the log can still hold", () => {
    const { unlisted, twice, gone, notGone } = sortNames(FOUND_EMAILS, EMAIL_LISTS, "SENDS_NOTHING_NEW");
    assert.deepEqual(
      unlisted,
      [],
      "these kinds and surfaces are new since the tree this guard starts from, and no list holds them. A new " +
        "kind of email goes in the `emails` of the entry of tests/policy-awaiting.registry.mjs whose id names the " +
        "step's entry in the list kept outside the repository; one that tells nobody anything new goes in " +
        "SENDS_NOTHING_NEW, with why.",
    );
    assert.deepEqual(twice, [], `these are on two lists: ${ONE_OR_THE_OTHER}`);
    assert.deepEqual(
      gone,
      [],
      "these are listed and the log can no longer hold them. One of the tree this guard starts from goes in NO_LONGER_SENT, with why; take any other off its list.",
    );
    assert.deepEqual(notGone, [], "these are in NO_LONGER_SENT and the log can still hold them, or the tree this guard starts from never had them.");
    assert.equal(new Set(EMAIL_LISTS.awaiting).size, EMAIL_LISTS.awaiting.length, "two entries, or one twice, hold the same kind or surface");
    assert.deepEqual([...BASELINE_EMAILS].sort(), BASELINE_EMAILS, "the tree is kept in order");
    for (const [name, why] of [...SENDS_NOTHING_NEW, ...NO_LONGER_SENT]) assert.ok(typeof why === "string" && why.length > 40, `${name} needs a reason of its own`);
  });

  test("every cast to a kind or a surface is on the list with why, and every entry is such a cast", () => {
    const casts = sendLogCastsUnder(REPO_ROOT);
    assert.deepEqual(
      casts.filter((key) => !SEND_LOG_CASTS.has(key)),
      [],
      "these cast a value to a kind or a surface, which this guard cannot read: list each in SEND_LOG_CASTS with why",
    );
    assert.deepEqual([...SEND_LOG_CASTS.keys()].filter((key) => !casts.includes(key)), [], "these entries match no cast any more. Take them off.");
    for (const [key, why] of SEND_LOG_CASTS) assert.ok(why.length > 40, `${key} needs a reason`);
  });

  test("red: a new kind on no list fails, an entry's passes, one the log lost fails, and a member the reader cannot read is reported", () => {
    assert.deepEqual(sortNames([...FOUND_EMAILS, "kind:made-up-kind"], EMAIL_LISTS).unlisted, ["kind:made-up-kind"]);
    const held = { ...EMAIL_LISTS, awaiting: [...EMAIL_LISTS.awaiting, "kind:made-up-kind"] };
    assert.deepEqual(sortNames([...FOUND_EMAILS, "kind:made-up-kind"], held).unlisted, []);
    assert.deepEqual(sortNames(FOUND_EMAILS.filter((name) => name !== "kind:rsvp"), EMAIL_LISTS).gone, ["kind:rsvp (the tree this guard starts from)"]);
    assert.deepEqual(sendLogUnions('export type EmailSendKind =\n  | "a"\n  | OtherKinds;\nexport type EmailSendSurface = "b";').unreadable, ["OtherKinds"]);
    assert.deepEqual(sendLogUnions('export type Other = "a";').unreadable, [
      "EmailSendKind is not declared as this reader reads it",
      "EmailSendSurface is not declared as this reader reads it",
    ]);
    inMadeUpTree({ "src/lib/a.ts": 'const k = value as EmailSendKind; // x as EmailSendSurface\nconst s = <EmailSendSurface>other;' }, (root) => {
      assert.deepEqual(sendLogCastsUnder(root), ["src/lib/a.ts :: <EmailSendSurface>other", "src/lib/a.ts :: value as EmailSendKind"]);
    });
  });
});

// ---------------------------------------------------------------------------
// Every outside host and package
// ---------------------------------------------------------------------------

/**
 * Every outside host the code under src wrote an address for in the tree this
 * guard starts from (`outsideHostsUnder`, as `host:<name>`), and every package
 * the site ran on there (the `dependencies` of its package.json, as
 * `package:<name>`): read from that commit, and by nothing else. A host is an
 * address the code calls, loads or links to; a package is how most outside
 * services are called. The policy test's own "the services we use" holds the
 * services page to the packages it knows, and does not see a new address.
 */
const BASELINE_SERVICES = [
  "host:80000hours.org", "host:accounts.google.com", "host:ai-2027.com", "host:api.anthropic.com",
  "host:calendar.google.com", "host:console.firebase.google.com", "host:course.aisafetyfundamentals.com",
  "host:distill.pub", "host:docs.google.com", "host:drive.google.com", "host:en.wikipedia.org",
  "host:example.ac.uk", "host:example.com", "host:example.org", "host:firebase.google.com",
  "host:firebasestorage.googleapis.com", "host:forms.gle", "host:i.ytimg.com", "host:ico.org.uk",
  "host:instagram.com", "host:internal.invalid", "host:naisi.uk", "host:naisi.web.app",
  "host:nottsaisafety.substack.com", "host:outlook.live.com", "host:outlook.office.com",
  "host:policies.google.com", "host:reportandsupport.nottingham.ac.uk", "host:resend.com", "host:safe.ai",
  "host:situational-awareness.ai", "host:sparai.org", "host:spuk.org.uk", "host:su.nottingham.ac.uk",
  "host:text.external-api.pangram.com", "host:www.aisafetybook.com", "host:www.alignmentforum.org",
  "host:www.anthropic.com", "host:www.arena.education", "host:www.cold-takes.com", "host:www.dwarkesh.com",
  "host:www.google.com", "host:www.incompleteideas.net", "host:www.instagram.com", "host:www.linkedin.com",
  "host:www.loom.com", "host:www.mind.org.uk", "host:www.nottingham.ac.uk",
  "host:www.nottinghamnightline.co.uk", "host:www.nottinghamshirehealthcare.nhs.uk", "host:www.pangram.com",
  "host:www.samaritans.org", "host:www.w3.org", "host:www.youtube-nocookie.com", "host:www.youtube.com",
  "package:@anthropic-ai/sdk", "package:@dnd-kit/core", "package:@dnd-kit/sortable",
  "package:@react-email/components", "package:@react-email/render", "package:@tiptap/extension-link",
  "package:@tiptap/extension-mention", "package:@tiptap/extension-table",
  "package:@tiptap/extension-underline", "package:@tiptap/pm", "package:@tiptap/react",
  "package:@tiptap/starter-kit", "package:@tiptap/suggestion", "package:browser-image-compression",
  "package:firebase", "package:firebase-admin", "package:google-auth-library", "package:katex",
  "package:marked", "package:motion", "package:next", "package:nodemailer", "package:pdfkit", "package:qr",
  "package:react", "package:react-dom", "package:react-image-crop", "package:sanitize-html",
  "package:tippy.js", "package:web-push",
];

/** A host or package added since that is no outside service receiving anything about a person, with why. */
const NOT_AN_OUTSIDE_SERVICE = new Map([
  [
    "package:htmlparser2",
    "An HTML parser the week editor reads pasted text with, inside the site's own process: it calls nobody and sends nothing anywhere.",
  ],
]);

/** A host or package of the tree above the code no longer uses, with why (the tree is pinned). Empty. */
const NO_LONGER_CALLED = new Map();

/**
 * Each address the code takes from its settings rather than writing it, which
 * the host walk cannot read: the setting, with what it holds. Both ways.
 */
const ADDRESSES_FROM_SETTINGS = new Map([
  ["process.env.ANTHROPIC_BASE_URL", "Where Claude is called: Anthropic's own address unless a setting says otherwise (the services page names Anthropic)."],
  ["process.env.NEXT_PUBLIC_APP_URL", "The site's own address, for links in its emails and pages."],
  ["process.env.NEXT_PUBLIC_SITE_URL", "The site's own address, for links in its emails and pages."],
  ["process.env.SITE_URL", "The site's own address, for links in its emails and pages."],
  ["process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "The sign-in address of the site's own Firebase project (the services page names Google)."],
  ["process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET", "The file store of the site's own Firebase project (the services page names Google)."],
  ["process.env.SMTP_HOST", "The mail server the site sends through, set in the hosting's configuration to Resend's (the services page names Resend)."],
  ["process.env.RESEND_WEBHOOK_SECRET", "Not an address: the secret Resend's delivery reports are checked against."],
  [
    "process.env[RECAPTCHA_BYPASS_ENV] in src/lib/recaptcha/bypass.ts",
    "Not an address: a setting the end-to-end runs use to pass the reCAPTCHA check, named by a constant.",
  ],
]);

/**
 * Each address the code writes only a scheme of, its host decided at run time,
 * which the host walk cannot read: keyed by file and the address's own text
 * with the white space taken out, each with where its host comes from. Both
 * ways.
 */
const ADDRESSES_BUILT_AT_RUN_TIME = new Map([
  ["src/components/blocks/linkHref.ts :: `https://${url}`", "A link a person typed into a block, given a scheme when it has none: an address a reader follows, never one the site calls."],
  [
    "src/features/aiSurvey/projectSurvey.ts :: `https://${def.values.newsletterLink}`",
    "The survey's closing link to the site's own mailing list page, whose host is written in the survey's definition under src/content.",
  ],
  [
    "src/features/courses/coursework/desk/DeskView.tsx :: \"https://\"+url.host",
    "A link a person handed in for a task or a link box, built again from its parsed parts to be drawn on the reading view of their week: an address a reader follows, never one the site calls.",
  ],
  ["src/features/courses/weekEditor/kinds/goFurther.tsx :: \"https://\"+url.host", "A reading's link a course's staff typed, built again from its parsed parts to be drawn: an address a reader follows."],
  ["src/features/courses/weekEditor/panels/goFurther.tsx :: \"https://\"+url.host", "A reading's link a course's staff typed, built again from its parsed parts to be drawn: an address a reader follows."],
  ["src/features/tasks/components/CommentToolbar.tsx :: `https://${trimmed}`", "A link a person typed into a task comment, given a scheme when it has none: an address a reader follows."],
  ["src/lib/courses/weekEditor/sectionsAndReadings.ts :: \"https://\"+url.host", "A reading's link a course's staff typed, built again from its parsed parts to be drawn: an address a reader follows."],
  [
    "src/lib/firebase/client.ts :: `http://${emulators.host}:${emulators.authPort}`",
    "The local sign-in emulator a test run points the browser at, only when the emulator settings are on: nothing outside the machine.",
  ],
  [
    "src/features/courses/coursework/byQuestion/ByQuestionColumn.tsx :: \"https://\"+url.host",
    "A link a person handed in for a task or a link box, built again from its parsed parts to be drawn for the staff reading it: an address a reader follows, never one the site calls.",
  ],
]);

const HOSTS = outsideHostsUnder(REPO_ROOT);
const PACKAGES = runtimePackagesOf(read("package.json"));
const FOUND_SERVICES = [...HOSTS.hosts.map((host) => `host:${host}`), ...PACKAGES.map((name) => `package:${name}`)].sort();
const SERVICE_LISTS = {
  baseline: BASELINE_SERVICES,
  awaiting: AWAITING.flatMap((entry) => entry.services),
  holdsNothing: [...NOT_AN_OUTSIDE_SERVICE.keys()],
  noLongerNamed: [...NO_LONGER_CALLED.keys()],
};

describe("every outside host and package the code uses is on exactly one list", () => {
  test("the walk read the tree", () => {
    assert.ok(HOSTS.files > 1000, `read ${HOSTS.files} files`);
    for (const host of ["text.external-api.pangram.com", "www.google.com", "i.ytimg.com"]) assert.ok(HOSTS.hosts.includes(host), `the walk no longer finds ${host}`);
    assert.ok(PACKAGES.includes("firebase-admin") && PACKAGES.includes("@anthropic-ai/sdk"));
  });

  test("every host and package is on exactly one list, and every listed one is still used", () => {
    const { unlisted, twice, gone, notGone } = sortNames(FOUND_SERVICES, SERVICE_LISTS, "NOT_AN_OUTSIDE_SERVICE");
    assert.deepEqual(
      unlisted,
      [],
      "these hosts and packages are new since the tree this guard starts from, and no list holds them. One that " +
        "receives anything about a person goes in the `services` of the entry of tests/policy-awaiting.registry.mjs " +
        "whose id names the step's entry in the list kept outside the repository; one that does not goes in " +
        "NOT_AN_OUTSIDE_SERVICE, with why.",
    );
    assert.deepEqual(twice, [], `these are on two lists: ${ONE_OR_THE_OTHER}`);
    assert.deepEqual(
      gone,
      [],
      "these are listed and the code no longer uses them. One of the tree this guard starts from goes in NO_LONGER_CALLED, with why; take any other off its list.",
    );
    assert.deepEqual(notGone, [], "these are in NO_LONGER_CALLED and the code still uses them, or the tree this guard starts from never had them.");
    assert.equal(new Set(SERVICE_LISTS.awaiting).size, SERVICE_LISTS.awaiting.length, "two entries, or one twice, hold the same host or package");
    assert.deepEqual([...BASELINE_SERVICES].sort(), BASELINE_SERVICES, "the tree is kept in order");
    for (const [name, why] of [...NOT_AN_OUTSIDE_SERVICE, ...NO_LONGER_CALLED]) assert.ok(typeof why === "string" && why.length > 40, `${name} needs a reason of its own`);
  });

  test("every address taken from a setting is on the list with what it holds, and every entry is such a setting", () => {
    assert.deepEqual(
      HOSTS.settings.filter((key) => !ADDRESSES_FROM_SETTINGS.has(key)),
      [],
      "the code takes these addresses from a setting, which this guard cannot read: list each in ADDRESSES_FROM_SETTINGS with what it holds",
    );
    assert.deepEqual([...ADDRESSES_FROM_SETTINGS.keys()].filter((key) => !HOSTS.settings.includes(key)), [], "these entries match no setting the code reads any more. Take them off.");
    for (const [key, why] of ADDRESSES_FROM_SETTINGS) assert.ok(why.length > 30, `${key} needs a reason`);
  });

  test("every address the code writes only a scheme of is on the list with where its host comes from, and every entry is such an address", () => {
    assert.deepEqual(
      HOSTS.schemeOnly.filter((key) => !ADDRESSES_BUILT_AT_RUN_TIME.has(key)),
      [],
      "the code writes only the scheme of these addresses and decides the host at run time, which this guard cannot read: " +
        "list each in ADDRESSES_BUILT_AT_RUN_TIME with where its host comes from. One that sends anything about a person " +
        "to a service is that step's entry too.",
    );
    assert.deepEqual(
      [...ADDRESSES_BUILT_AT_RUN_TIME.keys()].filter((key) => !HOSTS.schemeOnly.includes(key)),
      [],
      "these entries match no address the code writes only a scheme of any more. Take them off.",
    );
    for (const [key, why] of ADDRESSES_BUILT_AT_RUN_TIME) assert.ok(why.length > 40, `${key} needs a reason`);
  });

  test("the walk reads every way the code writes an address, and reports a setting it cannot read", () => {
    const tree = {
      "src/lib/a.ts": [
        "// https://in-a-comment.example.net is not code",
        'const BASE = "https://api.madeup-one.example";',
        "export const call = (id: string) => fetch(`wss://socket.madeup-two.example/${id}`);",
        "const where = process.env.MADEUP_ENDPOINT;",
        "const key = process.env.MADEUP_KEY;",
        "declare const name: string;",
        "const any = process.env[name];",
        "export const built = (host: string, path: string) => [`https://${host}/v1`, `wss://${host}`, \"https://\" + host + path];",
        'export const notAnAddress = (url: string) => url.startsWith("https://") || `${url}, then https://`;',
      ].join("\n"),
      "src/features/b.tsx": 'export const B = () => <a href="https://link.madeup-three.example/x">see http://text.madeup-four.example</a>;',
    };
    inMadeUpTree(tree, (root) => {
      const walk = outsideHostsUnder(root);
      assert.deepEqual(walk.hosts, ["api.madeup-one.example", "link.madeup-three.example", "socket.madeup-two.example", "text.madeup-four.example"]);
      assert.deepEqual(walk.settings, ["process.env.MADEUP_ENDPOINT", "process.env[name] in src/lib/a.ts"]);
      // An address written only as a scheme is reported, by its own text; a scheme checked or said is not an address.
      assert.deepEqual(walk.schemeOnly, ['src/lib/a.ts :: "https://"+host', "src/lib/a.ts :: `https://${host}/v1`", "src/lib/a.ts :: `wss://${host}`"]);
      assert.deepEqual(
        walk.schemeOnly.filter((key) => !ADDRESSES_BUILT_AT_RUN_TIME.has(key)).length,
        3,
        "a made-up address written only as a scheme fails the list",
      );
      assert.equal(sortNames(walk.hosts.map((host) => `host:${host}`), SERVICE_LISTS).unlisted.length, 4);
    });
  });

  test("red: a new host or package on no list fails, an entry's passes, and one the site dropped fails", () => {
    assert.deepEqual(sortNames([...FOUND_SERVICES, "host:hooks.madeup.example"], SERVICE_LISTS).unlisted, ["host:hooks.madeup.example"]);
    const held = { ...SERVICE_LISTS, awaiting: ["package:@madeup/client"] };
    assert.deepEqual(sortNames([...FOUND_SERVICES, "package:@madeup/client"], held).unlisted, []);
    assert.deepEqual(sortNames(FOUND_SERVICES.filter((name) => name !== "package:qr"), SERVICE_LISTS).gone, ["package:qr (the tree this guard starts from)"]);
    const twice = { ...SERVICE_LISTS, holdsNothing: [...SERVICE_LISTS.holdsNothing, "package:firebase"] };
    assert.deepEqual(sortNames(FOUND_SERVICES, twice).twice, ["package:firebase"]);
  });
});

// ---------------------------------------------------------------------------
// Pinned to the policy version
// ---------------------------------------------------------------------------

/**
 * The privacy policy's current version: the highest `vN.tsx` under
 * `src/content/legal/privacy` (the policy test holds that set of files to the
 * site's own list of versions, both ways).
 */
function currentPolicyVersion(root) {
  const versions = readdirSync(join(root, "src", "content", "legal", "privacy"))
    .map((name) => /^v(\d+)\.tsx$/.exec(name))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  return versions.length === 0 ? null : Math.max(...versions);
}

/** What a baseline is pinned by: its names, one a line, through SHA-256. */
const digestOf = (names) => createHash("sha256").update(names.join("\n")).digest("hex");

/**
 * What a promoter does, in order, once the registry holds anything a pull
 * request into main would carry. Said by every failure of a pin, and by the
 * refusal below.
 */
const PROMOTION_STEPS =
  "In this order: (1) write the next privacy policy version from the list the ids name, in one pass; " +
  "(2) resolve each entry against its sentences: each file it holds goes on the list of " +
  "tests/privacy-policy.test.mjs of the walk it is held for, with a reason true of the new version, and each " +
  "name it holds into its tree in tests/policy-awaiting.test.mjs; (3) record the ids as resolved by that version, " +
  "as PINNED[<version>].resolves; (4) start that version's set of entered ids, empty, as PINNED[<version>].entered, " +
  "and empty AWAITING; (5) pin each tree's digest for that version.";

/**
 * Each version of the privacy policy from the one current when this guard was
 * written, and what is pinned to it: the digest of each tree this guard starts
 * from (the names that version was written against), the ids entered in the
 * registry while it is current, and the ids it resolved, which are every id
 * entered while the version before it was current. While a version is
 * current, every id entered under it is still waiting: an entry leaves only
 * when a newer version resolves it, so neither emptying the registry nor
 * adding a name to a tree is an edit of a list.
 *
 * A new entry adds its id to the registry AND to the current version's
 * `entered`. Nothing here changes otherwise until the next version is written.
 */
const PINNED = {
  25: {
    collections: "03384b0174d01e94cc5dafdeb14e67fad31782fee11ec1e914fe72fb2d08748a",
    emails: "c5ac0e75631d89e658a4fb60a2aae7f4cc82b4ec60c86c5f5fdcf511391d8fe8",
    services: "9a874e5f3b464d8451cea5c50bdeefcc8621929f56c60f112119f20c682dada4",
    entered: [
      "PL-001", "PL-002", "PL-003", "PL-004", "PL-005", "PL-006", "PL-007", "PL-008", "PL-009", "PL-010",
      "PL-011", "PL-012", "PL-013", "PL-014", "PL-015", "PL-016", "PL-017", "PL-018", "PL-019", "PL-020",
      "PL-021", "PL-022", "PL-023", "PL-024", "PL-025", "PL-026", "PL-027", "PL-028", "PL-034", "PL-042", "PL-041", "PL-032", "PL-043", "PL-036", "PL-060", "PL-044", "PL-045", "PL-059", "PL-033",
    ],
    resolves: [],
  },
};

/** The trees a version pins, by the key its record names each with. */
const PINNED_TREES = { collections: BASELINE_COLLECTIONS, emails: BASELINE_EMAILS, services: BASELINE_SERVICES };

/**
 * What is wrong with the pins, as sentences; none when every pin holds. One
 * function of the current version, the pins, the registry and the trees, so
 * the red cases below run the very check the tree is held to.
 */
function pinProblems({ current, pinned, awaiting, trees }) {
  if (current === null) return ["no version of the privacy policy was found under src/content/legal/privacy"];
  const record = pinned[current];
  if (!record) return [`version ${current} of the privacy policy is current and nothing is pinned to it. ${PROMOTION_STEPS}`];
  const problems = [];
  const later = Object.keys(pinned).map(Number).filter((version) => version > current);
  if (later.length > 0) problems.push(`versions ${later.join(", ")} are pinned and are newer than the current version, ${current}`);
  for (const [key, names] of Object.entries(trees)) {
    if (record[key] !== digestOf(names)) {
      problems.push(
        `the tree of ${key} this guard starts from is not the one pinned to version ${current}: a name was added to ` +
          "it, or taken out, while that version is current. A new name goes in the entry of the step that adds it, " +
          "or in the list of things that hold nothing about a person, with why; a name the code no longer names stays, " +
          `and goes in the list of names no longer named, with why. The tree changes only with a new version. ${PROMOTION_STEPS}`,
      );
    }
  }
  const ids = awaiting.map((entry) => entry.id);
  const entered = record.entered ?? [];
  const dropped = entered.filter((id) => !ids.includes(id));
  if (dropped.length > 0) {
    problems.push(
      `${dropped.join(", ")} entered the registry while version ${current} is current and are no longer in it. ` +
        `An entry leaves only when a newer version resolves it. ${PROMOTION_STEPS}`,
    );
  }
  const unrecorded = ids.filter((id) => !entered.includes(id));
  if (unrecorded.length > 0) {
    problems.push(`${unrecorded.join(", ")} are in the registry and not in PINNED[${current}].entered: add each id there too.`);
  }
  const earlier = Object.keys(pinned).map(Number).filter((version) => version < current);
  const before = earlier.length > 0 ? Math.max(...earlier) : null;
  const owed = before === null ? [] : pinned[before].entered ?? [];
  const resolves = record.resolves ?? [];
  if (JSON.stringify([...resolves].sort()) !== JSON.stringify([...owed].sort())) {
    problems.push(
      `version ${current} must resolve exactly the ids entered while version ${before ?? "(none pinned)"} was current ` +
        `(${owed.join(", ") || "none"}), and PINNED[${current}].resolves names ${resolves.join(", ") || "none"}.`,
    );
  }
  const everyId = Object.values(pinned).flatMap((pin) => pin.entered ?? []);
  const reused = [...new Set(everyId.filter((id, at) => everyId.indexOf(id) !== at))];
  if (reused.length > 0) problems.push(`${reused.join(", ")} entered under more than one version: a number is never reused`);
  return problems;
}

describe("pinned to the policy version: neither way out is an edit of a list", () => {
  const CURRENT = currentPolicyVersion(REPO_ROOT);
  const now = { current: CURRENT, pinned: PINNED, awaiting: AWAITING, trees: PINNED_TREES };

  test("the pins hold for the version that is current", () => {
    assert.ok(CURRENT >= 25, `read version ${CURRENT} as current`);
    assert.deepEqual(pinProblems(now), []);
  });

  test("red: an entry deleted, or the registry emptied, without a newer version fails", () => {
    assert.equal(pinProblems({ ...now, awaiting: AWAITING.slice(1) }).length, 1);
    assert.match(pinProblems({ ...now, awaiting: AWAITING.slice(1) })[0], new RegExp(`^${AWAITING[0].id} entered the registry while version ${CURRENT} is current`));
    assert.match(pinProblems({ ...now, awaiting: [] })[0], /An entry leaves only when a newer version resolves it\. In this order: \(1\) write the next privacy policy version/);
  });

  test("red: an entry added to the registry alone fails until its id is entered under the current version", () => {
    const added = { id: ["PL", "903"].join("-"), files: [], collections: [], labels: [] };
    assert.match(pinProblems({ ...now, awaiting: [...AWAITING, added] }).join(" "), /are in the registry and not in PINNED\[\d+\]\.entered/);
    const pinned = { ...PINNED, [CURRENT]: { ...PINNED[CURRENT], entered: [...PINNED[CURRENT].entered, added.id] } };
    assert.deepEqual(pinProblems({ ...now, pinned, awaiting: [...AWAITING, added] }), []);
  });

  test("red: a name appended to the tree this guard starts from fails while the same version is current", () => {
    const trees = { collections: [...BASELINE_COLLECTIONS, "zzMadeUpRecords"] };
    const problems = pinProblems({ ...now, trees });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /A new name goes in the entry of the step that adds it, or in the list of things that hold nothing about a person, with why/);
  });

  test("both done properly, with a made-up version: the next version written, every entry resolved, a new set started and the tree pinned again", () => {
    const before = 98;
    const next = 99;
    const ids = [["PL", "904"].join("-"), ["PL", "905"].join("-")];
    const trees = { collections: [...BASELINE_COLLECTIONS, "zzMadeUpRecords"] };
    const pinned = {
      [before]: { collections: digestOf(BASELINE_COLLECTIONS), entered: ids, resolves: [] },
      [next]: { collections: digestOf(trees.collections), entered: [], resolves: ids },
    };
    assert.deepEqual(pinProblems({ current: next, pinned, awaiting: [], trees }), []);
    // And each step left out fails.
    assert.match(pinProblems({ current: next, pinned: { [before]: pinned[before] }, awaiting: [], trees })[0], /nothing is pinned to it/);
    assert.equal(pinProblems({ current: next, pinned: { ...pinned, [next]: { ...pinned[next], resolves: ids.slice(1) } }, awaiting: [], trees }).length, 1);
    assert.equal(pinProblems({ current: next, pinned: { ...pinned, [next]: { ...pinned[next], collections: digestOf(BASELINE_COLLECTIONS) } }, awaiting: [], trees }).length, 1);
    assert.equal(pinProblems({ current: next, pinned: { ...pinned, [next]: { ...pinned[next], entered: [ids[0]] } }, awaiting: [], trees }).length, 2, "an id resolved by this version entered again, and missing from the registry");
    assert.equal(pinProblems({ current: before, pinned, awaiting: ids.map((id) => ({ id })), trees: { collections: BASELINE_COLLECTIONS } }).length, 1, "a pinned version newer than the tree");
  });
});

// ---------------------------------------------------------------------------
// 3. Nothing that waits is promoted
// ---------------------------------------------------------------------------

/**
 * Why a run must fail, or null when it may pass: a pull request into main
 * (GitHub sets `GITHUB_BASE_REF` to the branch a pull request targets, on
 * every step of a run started by one, and to nothing on any other run) while
 * the registry holds anything. One function of the registry and the
 * environment, so both ways are tested below.
 */
function promotionRefusal(awaiting, env) {
  if (env.GITHUB_BASE_REF !== "main" || awaiting.length === 0) return null;
  return (
    `This pull request is into main, and tests/policy-awaiting.registry.mjs holds ${awaiting.length} ` +
    `${awaiting.length === 1 ? "entry" : "entries"} (${awaiting.map((entry) => entry.id).join(", ")}) that wait for ` +
    `the next privacy policy version. Nothing that waits is promoted before that version is. ${PROMOTION_STEPS}`
  );
}

const WORKFLOW_DIR = join(REPO_ROOT, ".github", "workflows");

/** A workflow's lines with comments blanked, so prose never reads as configuration. */
function codeOf(text) {
  return text.split("\n").map((line) => (/^\s*#/.test(line) ? "" : line.replace(/\s+#\s.*$/, "")));
}

const indentOf = (line) => /^ */.exec(line)[0].length;

/** The lines under a key, from the line after it to the first line at its indent or less. */
function blockUnder(lines, at) {
  const out = [];
  const indent = indentOf(lines[at]);
  for (let i = at + 1; i < lines.length; i += 1) {
    if (lines[i].trim() !== "" && indentOf(lines[i]) <= indent) break;
    out.push(lines[i]);
  }
  return out;
}

/** The jobs of a workflow, each with its code lines. */
function jobsOf(lines) {
  const at = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (at < 0) return [];
  const jobs = [];
  for (let i = at + 1; i < lines.length; i += 1) {
    if (/^\S/.test(lines[i])) break;
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(lines[i]);
    if (m) jobs.push({ id: m[1], lines: blockUnder(lines, i) });
  }
  return jobs;
}

/** A job's steps, each with its code lines. */
function stepsOf(jobLines) {
  const at = jobLines.findIndex((line) => /^\s*steps:\s*$/.test(line));
  if (at < 0) return [];
  const body = blockUnder(jobLines, at);
  const steps = [];
  for (const line of body) {
    if (/^\s*- /.test(line) && (steps.length === 0 || indentOf(line) === steps[0].indent)) {
      steps.push({ indent: indentOf(line), lines: [line] });
    } else if (steps.length > 0) {
      steps[steps.length - 1].lines.push(line);
    }
  }
  return steps;
}

/** A step that runs the repository's own unit suite: `npm test` or `npm run test:shard`, at the root. */
const UNIT_SUITE = /\bnpm\s+(?:run\s+)?test(?::shard)?(?![\w:-])/;
const runsUnitSuite = (step) => UNIT_SUITE.test(step.lines.join("\n")) && !/^\s*-?\s*working-directory:/m.test(step.lines.join("\n"));

/** What could stop a pull request's base reaching the unit suite in one workflow, or keep it from failing the run. */
function wiringProblems(text) {
  const lines = codeOf(text);
  const problems = [];
  const units = jobsOf(lines).flatMap((job) => stepsOf(job.lines).filter(runsUnitSuite).map((step) => ({ job, step })));
  if (units.length === 0) return { units, problems };

  // The workflow runs on every pull request into main.
  const on = lines.findIndex((line) => /^on:/.test(line));
  const inline = on >= 0 ? /^on:\s*(.*)$/.exec(lines[on])[1].trim() : "";
  if (on < 0) problems.push("the workflow has no `on:`");
  else if (inline !== "") {
    if (!/(?:^|[\s[,])pull_request(?:[\s\],]|$)/.test(inline)) problems.push("the workflow does not run on a pull request");
  } else {
    const triggers = blockUnder(lines, on);
    const pr = triggers.findIndex((line) => /^\s*pull_request:\s*(?:\{\s*\})?\s*$/.test(line));
    if (pr < 0) problems.push("the workflow does not run on a pull request");
    else {
      const filters = blockUnder(triggers, pr).filter((line) => line.trim() !== "");
      const keys = filters.filter((line) => indentOf(line) === indentOf(filters[0] ?? "")).map((line) => line.trim().split(":")[0]);
      for (const key of keys) {
        if (key !== "branches") problems.push(`its pull_request trigger is narrowed by \`${key}\`, which could leave a pull request into main without the suite`);
      }
      if (keys.includes("branches") && !filters.some((line) => /(?:^|[\s[,'"-])main(?:[\s\],'"]|$)/.test(line))) {
        problems.push("its pull_request trigger names branches and not main");
      }
    }
  }

  for (const { job, step } of units) {
    const jobKeyIndent = Math.min(...job.lines.filter((line) => line.trim() !== "").map(indentOf));
    if (job.lines.some((line) => indentOf(line) === jobKeyIndent && /^\s*if:/.test(line))) {
      problems.push(`job ${job.id} has an \`if:\`, which could skip it on a pull request into main`);
    }
    if (job.lines.some((line) => /^\s*continue-on-error:/.test(line))) {
      problems.push(`job ${job.id} may continue on error, so a failure would not fail the run`);
    }
    if (step.lines.some((line) => /^\s*-?\s*if:/.test(line))) problems.push(`job ${job.id}'s test step has an \`if:\``);
    if (step.lines.some((line) => /\benv\s+-(?:i|u)\b|\bunset\b|--ignore-environment/.test(line))) {
      problems.push(`job ${job.id}'s test step clears or unsets variables before the suite runs`);
    }
  }
  if (lines.some((line) => /GITHUB_BASE_REF/.test(line))) {
    problems.push("the workflow names GITHUB_BASE_REF, which the suite reads as GitHub sets it");
  }
  return { units, problems };
}

describe("3. nothing that waits is promoted", () => {
  const entry = { id: ["PL", "901"].join("-"), files: [], collections: [], labels: [] };

  test("a pull request into main fails while the registry holds anything, and says what to do", () => {
    const refusal = promotionRefusal([entry], { GITHUB_BASE_REF: "main" });
    assert.ok(refusal, "a pull request into main with an entry waiting must fail");
    assert.match(refusal, new RegExp(`holds 1 entry \\(${entry.id}\\)`));
    // What the promoter does, in order.
    const steps = [
      "(1) write the next privacy policy version from the list the ids name, in one pass",
      "(2) resolve each entry against its sentences",
      "(3) record the ids as resolved by that version",
      "(4) start that version's set of entered ids, empty",
      "(5) pin each tree's digest for that version",
    ].map((step) => refusal.indexOf(step));
    assert.ok(steps.every((at) => at > 0), "the refusal no longer says every step");
    assert.deepEqual([...steps].sort((a, b) => a - b), steps, "the refusal says the steps out of order");
  });

  test("it passes into any other branch, on a run that is no pull request, and once the registry is empty", () => {
    assert.equal(promotionRefusal([entry], { GITHUB_BASE_REF: "dev" }), null);
    assert.equal(promotionRefusal([entry], { GITHUB_BASE_REF: "" }), null);
    assert.equal(promotionRefusal([entry], {}), null);
    assert.equal(promotionRefusal([entry], { GITHUB_BASE_REF: "mainline" }), null);
    assert.equal(promotionRefusal([], { GITHUB_BASE_REF: "main" }), null);
  });

  test("this run: nothing that waits goes into main", () => {
    const refusal = promotionRefusal(AWAITING, process.env);
    assert.equal(refusal, null, refusal ?? "");
  });

  const workflows = readdirSync(WORKFLOW_DIR).filter((name) => /\.ya?ml$/.test(name)).sort();

  test("the job that runs this file runs it on every pull request into main, with the variable as GitHub sets it", () => {
    const units = [];
    for (const name of workflows) {
      const { units: found, problems } = wiringProblems(readFileSync(join(WORKFLOW_DIR, name), "utf8"));
      assert.deepEqual(problems, [], `.github/workflows/${name}`);
      units.push(...found.map(({ job }) => `${name}: ${job.id}`));
    }
    assert.deepEqual(units, ["checks.yml: tests"], "the unit suite is run by one job, in checks.yml");
    // The script that job runs is node's test runner over tests/, and clears nothing.
    const { scripts } = JSON.parse(read("package.json"));
    for (const name of ["test", "test:shard"]) {
      assert.match(scripts[name], /^node --test .* tests\/$/, `package.json's ${name} script`);
      assert.doesNotMatch(scripts[name], /\benv\b|GITHUB_BASE_REF|cross-env/, `package.json's ${name} script`);
    }
    // And the required check fails when that job does.
    const checks = codeOf(readFileSync(join(WORKFLOW_DIR, "checks.yml"), "utf8")).join("\n");
    assert.match(checks, /needs: \[static, tests\]/);
    assert.match(checks, /test "\$TESTS" = "success"/);
  });

  test("red: a workflow that would keep the base from the suite is caught", () => {
    const checks = readFileSync(join(WORKFLOW_DIR, "checks.yml"), "utf8");
    const doctored = [
      checks.replace(/\n {2}pull_request:\n/, "\n  pull_request:\n    branches: [dev]\n"),
      checks.replace(/\n {2}pull_request:\n/, "\n  pull_request:\n    paths: [src/**]\n"),
      checks.replace(/\n {2}tests:\n {4}name:/, "\n  tests:\n    if: github.base_ref != 'main'\n    name:"),
      checks.replace(/\n {2}tests:\n {4}name:/, "\n  tests:\n    continue-on-error: true\n    name:"),
      checks.replace("set -o pipefail\n", "set -o pipefail\n          unset GITHUB_BASE_REF\n"),
      checks.replace("          TEST_SHARD:", "          GITHUB_BASE_REF: dev\n          TEST_SHARD:"),
      checks.replace(/\non:\n {2}#[^\n]*\n(?: {2}#[^\n]*\n)*/, "\non:\n").replace(/\n {2}pull_request:\n/, "\n  workflow_dispatch:\n"),
    ];
    for (const text of doctored) {
      assert.notEqual(text, checks, "a doctored copy did not change: its pattern no longer matches checks.yml");
      assert.ok(wiringProblems(text).problems.length > 0, `not caught:\n${text.slice(0, 200)}`);
    }
    assert.deepEqual(wiringProblems(checks).problems, []);
  });

  test("the test runner hands the variable to the file it runs", () => {
    const fixture = [
      'import { test } from "node:test";',
      'import assert from "node:assert/strict";',
      'test("sees the base", () => assert.equal(process.env.GITHUB_BASE_REF, "main"));',
      "",
    ].join("\n");
    inMadeUpTree({ "base-ref.test.mjs": fixture }, (root) => {
      const run = (base) => {
        const env = { ...process.env };
        // A nested runner that inherits this one's context reports in the
        // runner's own format and exits 0 whatever happened.
        delete env.NODE_TEST_CONTEXT;
        delete env.GITHUB_BASE_REF;
        if (base !== null) env.GITHUB_BASE_REF = base;
        return spawnSync(
          process.execPath,
          ["--test", "--import", join(REPO_ROOT, "tests", "lib", "outputGuard.mjs"), join(root, "base-ref.test.mjs")],
          { cwd: REPO_ROOT, encoding: "utf8", env },
        );
      };
      const seen = run("main");
      assert.equal(seen.status, 0, `${seen.stdout}\n${seen.stderr}`);
      assert.notEqual(run(null).status, 0, "the fixture passed with no variable set, so it proves nothing");
    });
  });
});

// ---------------------------------------------------------------------------
// 4. The ids
// ---------------------------------------------------------------------------

const REGISTRY = "tests/policy-awaiting.registry.mjs";
/** Each key of an entry, and what each item of it is: words, or an object with exactly these keys, each words. */
const ENTRY_SHAPE = {
  files: ["file", "walk"],
  collections: "words",
  emails: "words",
  services: "words",
  labels: "words",
};
/** How an item of these lists is written: what it is, a colon, its name. */
const ITEM_FORMS = { emails: /^(?:kind|surface):[a-z0-9-]+$/, services: /^(?:host:[a-z0-9.-]+|package:(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+)$/ };
const ENTRY_KEYS = ["id", ...Object.keys(ENTRY_SHAPE)].sort();

const isWords = (value) => typeof value === "string" && value.trim() === value && value !== "";

/** What is wrong with an entry's shape, as sentences; none when it is whole. */
function entryShapeProblems(entry) {
  const name = typeof entry?.id === "string" ? entry.id : "an entry";
  if (entry === null || typeof entry !== "object") return [`${name} is not an object`];
  const problems = [];
  if (JSON.stringify(Object.keys(entry).sort()) !== JSON.stringify(ENTRY_KEYS)) problems.push(`${name} has keys other than ${ENTRY_KEYS.join(", ")}`);
  if (typeof entry.id !== "string") problems.push(`${name}'s id is not words`);
  for (const [key, shape] of Object.entries(ENTRY_SHAPE)) {
    const items = entry[key];
    if (!Array.isArray(items)) {
      problems.push(`${name}'s ${key} is not a list`);
      continue;
    }
    for (const item of items) {
      const whole =
        shape === "words"
          ? isWords(item)
          : item !== null && typeof item === "object" && JSON.stringify(Object.keys(item).sort()) === JSON.stringify([...shape].sort()) && shape.every((part) => isWords(item[part]));
      if (!whole) problems.push(`${name}'s ${key} holds ${JSON.stringify(item)}, which is not ${shape === "words" ? "words" : `{ ${shape.join(", ")} }`}`);
    }
    for (const item of ITEM_FORMS[key] ? items : []) {
      if (!ITEM_FORMS[key].test(item)) problems.push(`${name}'s ${key} holds ${JSON.stringify(item)}, which is not written as ${ITEM_FORMS[key]}`);
    }
    const keys = items.map((item) => JSON.stringify(item));
    if (new Set(keys).size !== keys.length) problems.push(`${name} holds one of its ${key} twice`);
  }
  return problems;
}

/** An id: `PL-` and three digits, and nothing else (the step an entry came from is said only in the list outside the repository). */
const ID = /^PL-\d{3}$/;
/**
 * A token that starts as an id does, not part of a longer word: `PL-`, then letters, digits and hyphens. A
 * well-formed id and every other form (a word or a step's name after `PL-`) are both found, so a pointer
 * written in any form is read.
 */
const ID_TOKEN = /(?<![A-Za-z0-9-])PL-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g;
/** How the registry writes an id, which is what a reader of the file outside the repository looks for. */
const WRITTEN_ID = /id:\s*"(PL-\d{3})"/g;

const BINARY = /\.(?:png|jpe?g|gif|ico|webp|avif|woff2?|ttf|otf|pdf|mp4|zip)$/i;

/** Every text file under a folder of the repository, as repository paths. */
function textFilesUnder(folder) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") walk(full);
      } else if (!BINARY.test(entry.name)) {
        out.push(full.slice(REPO_ROOT.length + 1).split("\\").join("/"));
      }
    }
  };
  walk(join(REPO_ROOT, folder));
  return out.sort();
}

/** This file, as the id walk reads it. */
const GUARD = "tests/policy-awaiting.test.mjs";

/**
 * Where PINNED's own literal sits in this file's text, from `const PINNED = {`
 * to its closing `};`, or null when it is not written that way.
 */
function pinnedLiteralOf(text) {
  const start = text.indexOf("\nconst PINNED = {\n");
  const end = start < 0 ? -1 : text.indexOf("\n};\n", start);
  return start < 0 || end < 0 ? null : { start: start + 1, end: end + 3 };
}

/**
 * The text the id walk reads of a file. In this file it leaves out PINNED's
 * own literal: the ids there are the record of what each version took in and
 * resolved, which stays when a promotion empties the registry, so they are
 * held by their form (`pinnedIdsOf`) and by `pinProblems`, never as pointers.
 * An id written anywhere else in this file, as in every other file, is a
 * pointer, and fails once the registry no longer holds it.
 */
function idWalkText(file, text) {
  if (file !== GUARD) return text;
  const at = pinnedLiteralOf(text);
  return at === null ? text : text.slice(0, at.start) + text.slice(at.end);
}

/** Every token shaped like an id inside PINNED's literal in this file's text, or null when there is no such literal. */
function pinnedIdsOf(text) {
  const at = pinnedLiteralOf(text);
  return at === null ? null : (text.slice(at.start, at.end).match(ID_TOKEN) ?? []);
}

/** Each token shaped like an id that is not an id of the registry, with the file it is in. */
function danglingIds(texts, ids) {
  const known = new Set(ids);
  const out = [];
  for (const [file, text] of texts) {
    for (const token of text.match(ID_TOKEN) ?? []) if (!known.has(token)) out.push(`${file}: ${token}`);
  }
  return out.sort();
}

/** Every MUST_NAME label and every test's and describe's title in the policy test, as the file writes them. */
function policyLabels(source) {
  const labels = new Set();
  const unescape = (text) => text.replace(/\\(.)/g, "$1");
  const start = source.indexOf("const MUST_NAME = [");
  const end = source.indexOf("\n];", start);
  assert.ok(start > 0 && end > start, `${POLICY_TEST} no longer declares MUST_NAME as this guard reads it`);
  for (const m of source.slice(start, end).matchAll(/^\s*\["((?:[^"\\]|\\.)*)",/gm)) labels.add(unescape(m[1]));
  for (const m of source.matchAll(/\b(?:test|describe)\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`$\\]*)`)/g)) {
    labels.add(unescape(m[1] ?? m[2] ?? m[3]));
  }
  return labels;
}

describe("4. every id is held", () => {
  const ids = AWAITING.map((entry) => entry.id);

  test("every entry is an id and its lists, each item whole, and nothing else", () => {
    assert.deepEqual(AWAITING.flatMap(entryShapeProblems), []);
  });

  test("red: an entry with a key of its own, a file held for no walk, or an item twice is refused", () => {
    const id = ["PL", "902"].join("-");
    const whole = { id, files: [{ file: "src/lib/a.ts", walk: "walk a" }], collections: [], emails: ["kind:a-kind"], services: ["package:@a/b"], labels: [] };
    assert.deepEqual(entryShapeProblems(whole), []);
    assert.equal(entryShapeProblems({ ...whole, notes: [] }).length, 1);
    assert.equal(entryShapeProblems({ ...whole, files: ["src/lib/a.ts"] }).length, 1, "a file held for no walk");
    assert.equal(entryShapeProblems({ ...whole, files: [{ file: "src/lib/a.ts" }] }).length, 1);
    assert.equal(entryShapeProblems({ ...whole, files: [{ file: "src/lib/a.ts", walk: " walk a" }] }).length, 1);
    assert.equal(entryShapeProblems({ ...whole, files: [...whole.files, ...whole.files] }).length, 1);
    assert.equal(entryShapeProblems({ ...whole, labels: ["x", "x"] }).length, 1);
    assert.equal(entryShapeProblems({ ...whole, emails: ["a-kind"] }).length, 1, "a kind not written as one");
    assert.equal(entryShapeProblems({ ...whole, services: ["https://a.example"] }).length, 1, "a host not written as one");
  });

  test("every id is well formed, unique, and written as the file outside the repository reads it", () => {
    for (const id of ids) assert.match(id, ID);
    assert.equal(new Set(ids).size, ids.length, "an id is in the registry twice");
    assert.deepEqual([...read(REGISTRY).matchAll(WRITTEN_ID)].map((m) => m[1]), ids);
  });

  test("red: a malformed id is refused, the form with a word in it among them", () => {
    const bad = [
      ["PL", "1"],
      ["PL", "01"],
      ["PL", "0001"],
      ["pl", "001"],
      ["PL", "00a"],
      ["PL", "old", "1"],
      ["PL", "a1b", "2"],
      ["PL", "001", "1"],
      ["PL", ""],
    ].map((parts) => parts.join("-"));
    for (const id of bad) assert.doesNotMatch(id, ID, id);
    assert.match(["PL", "001"].join("-"), ID);
    // The form with a word in it, written the way the registry writes an id, is not read as one.
    const old = `id: "${["PL", "old", "1"].join("-")}"`;
    assert.deepEqual([...old.matchAll(WRITTEN_ID)], []);
  });

  test("every file an entry holds is a file under src", () => {
    const under = new Set(textFilesUnder("src"));
    for (const entry of AWAITING) {
      for (const { file } of entry.files) assert.ok(file.startsWith("src/") && under.has(file), `${entry.id} holds ${file}, which is no file under src`);
    }
  });

  test("every label an entry names is a MUST_NAME label or a title of the policy test", () => {
    const labels = policyLabels(read(POLICY_TEST));
    assert.ok(labels.has("written answers") && labels.size > 500, "the policy test's labels were not read");
    for (const entry of AWAITING) {
      for (const label of entry.labels) assert.ok(labels.has(label), `${entry.id} names "${label}", which is no label or title of ${POLICY_TEST}`);
    }
    assert.ok(!labels.has("a made-up sentence nobody pins"));
  });

  test("every token shaped like an id in tests, src and docs is an id of the registry", () => {
    const texts = ["tests", "src", "docs"].flatMap(textFilesUnder).map((file) => [file, idWalkText(file, read(file))]);
    assert.ok(texts.length > 3000, `read ${texts.length} files`);
    assert.ok(texts.some(([file]) => file === GUARD), `the walk no longer reads ${GUARD}`);
    assert.deepEqual(danglingIds(texts, ids), [], "these point at an id the registry does not have. Add the entry, or take the pointer out.");
  });

  test("PINNED's own literal, which the id walk leaves out, holds its ids by their form, and nothing but the record", () => {
    const text = read(GUARD);
    const at = pinnedLiteralOf(text);
    assert.ok(at, `${GUARD} no longer writes PINNED as \`const PINNED = {\` to a closing \`};\` of its own, so the id walk cannot leave it out`);
    const literal = text.slice(at.start, at.end);
    assert.deepEqual(
      literal.split("\n").slice(1, -1).filter((line) => line !== "" && !/^\s/.test(line)),
      [],
      "PINNED's literal, as the id walk finds it, runs past its own record: these lines start a declaration of their own",
    );
    const tokens = pinnedIdsOf(text);
    for (const token of tokens) assert.match(token, ID, `PINNED holds ${token}, which is not an id`);
    // Every token in the literal is an id of a record's lists, so the cut hides no pointer written in a comment there.
    const recorded = Object.values(PINNED).flatMap((pin) => [...(pin.entered ?? []), ...(pin.resolves ?? [])]);
    assert.deepEqual([...tokens].sort(), [...recorded].sort(), "PINNED's literal names ids that are in none of its records' lists");
    assert.ok(tokens.length >= ids.length);
  });

  test("red: the promotion's steps, followed on a copy of this file with the registry emptied, leave the id walk green, and a pointer anywhere else still fails", () => {
    const version = Math.max(...Object.keys(PINNED).map(Number));
    const next = version + 1;
    const entered = PINNED[version].entered;
    // (2) each name an entry holds goes into its tree; (3) the ids resolved by the next version; (4) its own set
    // started, empty, and AWAITING emptied; (5) each tree pinned for it.
    const trees = {
      collections: [...BASELINE_COLLECTIONS, ...AWAITING.flatMap((entry) => entry.collections)].sort(),
      emails: [...BASELINE_EMAILS, ...AWAITING.flatMap((entry) => entry.emails)].sort(),
      services: [...BASELINE_SERVICES, ...AWAITING.flatMap((entry) => entry.services)].sort(),
    };
    const record = { collections: digestOf(trees.collections), emails: digestOf(trees.emails), services: digestOf(trees.services), entered: [], resolves: [...entered] };
    assert.deepEqual(pinProblems({ current: next, pinned: { ...PINNED, [next]: record }, awaiting: [], trees }), []);
    // The same record written into a copy of this file's text, as a promoter writes it.
    const text = read(GUARD);
    const at = pinnedLiteralOf(text);
    const written =
      `  ${next}: {\n` +
      Object.entries(record)
        .map(([key, value]) => `    ${key}: ${JSON.stringify(value)},\n`)
        .join("") +
      "  },\n";
    const promoted = `${text.slice(0, at.end - 2)}${written}${text.slice(at.end - 2)}`;
    const registry = "export const AWAITING = [];\n";
    // Read whole, as before, every id of the record dangles once the registry is empty: entered and resolved, each twice.
    assert.equal(danglingIds([[GUARD, promoted]], []).length, entered.length * 2);
    // As the id walk reads it, nothing does; and the record's ids are still each an id.
    assert.deepEqual(danglingIds([[GUARD, idWalkText(GUARD, promoted)], [REGISTRY, registry]], []), []);
    assert.deepEqual([...pinnedIdsOf(promoted)].sort(), [...entered, ...entered].sort());
    for (const token of pinnedIdsOf(promoted)) assert.match(token, ID);
    // A pointer anywhere else (a code pin changed on purpose, naming its id) still fails once the registry lacks it,
    // in another file or in this one outside the record.
    const pointer = `// CHANGED ON PURPOSE: the pin below waits for ${entered[0]}.\n`;
    assert.deepEqual(danglingIds([[GUARD, idWalkText(GUARD, promoted)], ["tests/privacy-policy.test.mjs", pointer]], []), [`tests/privacy-policy.test.mjs: ${entered[0]}`]);
    assert.deepEqual(danglingIds([[GUARD, idWalkText(GUARD, `${promoted}${pointer}`)]], []), [`${GUARD}: ${entered[0]}`]);
    // A malformed token written into the record is not an id, so the form check refuses it.
    const malformed = promoted.replace(`"${entered[0]}"`, `"${["PL", "old", "1"].join("-")}"`);
    assert.ok(pinnedIdsOf(malformed).some((token) => !ID.test(token)));
  });

  test("red: a token for an id the registry lacks is found, and one inside a longer word is not", () => {
    const madeUp = ["PL", "907"].join("-");
    const texts = [
      ["docs/a.md", `see ${madeUp}, and ${madeUp}.`],
      ["src/b.ts", `const x = "X${madeUp}"; const y = "${madeUp}0";`],
    ];
    assert.deepEqual(danglingIds(texts, []), [`docs/a.md: ${madeUp}`, `docs/a.md: ${madeUp}`, `src/b.ts: ${madeUp}0`]);
    assert.deepEqual(danglingIds(texts, [madeUp]), [`src/b.ts: ${madeUp}0`]);
  });

  test("red: a pointer in the form with a word in it fails, whatever the registry holds", () => {
    const old = ["PL", "old", "1"].join("-");
    const texts = [["tests/a.test.mjs", `// waits for ${old}`]];
    assert.deepEqual(danglingIds(texts, []), [`tests/a.test.mjs: ${old}`]);
    assert.deepEqual(danglingIds(texts, AWAITING.map((entry) => entry.id)), [`tests/a.test.mjs: ${old}`]);
  });

  test("the registry's header says where its ids come from, and names no path to it", () => {
    const source = read(REGISTRY);
    const header = /^\/\*\*([\s\S]*?)\*\//.exec(source);
    assert.ok(header, `${REGISTRY} opens with a comment`);
    const words = header[1].replace(/\s*\*\s?/g, " ");
    assert.match(words, /names an entry in a list kept outside this repository/);
    assert.match(words, /tests\/policy-awaiting\.test\.mjs/);
    assert.doesNotMatch(words, /(?:^|[\s(`'"])(?:~|\/)[\w.-]*\/|\.claude|\.md\b/, "the header names a path outside the repository");
  });
});
