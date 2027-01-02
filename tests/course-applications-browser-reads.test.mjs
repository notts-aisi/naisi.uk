/**
 * No browser reads an application row outside the admins' own pages.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule this guards
 *
 * `courseApplications` rows carry, beside what the applicant wrote, what
 * staff write about them (reviewer notes, a suggested group and facilitator,
 * who decided, when and why). A Firestore rule hands over a whole document,
 * so `firestore.rules` gives the browser these rows for an admin alone
 * (`allow read: if isAdmin()`). Everybody else is served by a route that
 * sends what is theirs: the person's own application by
 * `GET /api/courses/runs/[runId]/applications/mine`, a run's queue by the
 * reviewer route. The rules suite holds the rule
 * (`scripts/rules-tests/tests/course-applications-admin-read.test.mjs`); this
 * file holds the other layer: no code that ships to a browser reads the rows
 * where somebody other than an admin could be the one running it, so no page
 * is built on a read the rule refuses.
 *
 * ## How it is held
 *
 * WHAT SHIPS TO A BROWSER is the client graph (`tests/lib/clientGraph.mjs`):
 * every `"use client"` file and every module those reach through value
 * imports. WHICH CALLS NAME THE COLLECTION is the collection walk
 * (`tests/lib/collectionNames.mjs`), which reads the client SDK's
 * `collection`, `doc` and `collectionGroup` under any local name, through
 * constants and across files.
 *
 * A call in a browser module that names `courseApplications` passes only
 * inside an ADMIN TREE, or when every page and layout that reaches its module
 * sits inside one. The admin trees are named in `ADMIN_TREES` with the gate
 * that makes them one, and this file checks that gate: the tree's layout
 * calls it, it refuses every role but `admin`, and the rules' `isAdmin()` is
 * the same role. Today there is one tree, `src/app/(app)/admin/(admin-only)`,
 * behind `requireAdminPage()`. (`/admin/courses` is not one: course drafters
 * and approvers reach it.)
 *
 * WHAT IT CANNOT TELL is reported, never skipped, and fails: a client call
 * whose collection is decided at run time (it could be this one), a module
 * that names the collection and that no page or layout reaches (nobody can
 * say who runs it), and an import the client graph cannot resolve (a module
 * it cannot see might ship). Each is a decision for whoever wrote it.
 *
 * The classifier is run on a made-up tree at the bottom, with the browser
 * read the apply form's hook makes no longer put back, to show it fails on it.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { collectionNamesUnder } from "./lib/collectionNames.mjs";
import { importersOf, repoPath, walkClientGraph } from "./lib/clientGraph.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const COLLECTION = "courseApplications";

/**
 * The trees whose every page is an admin's, with the gate that makes them so.
 * `layout` must call `gate`, and `gate` must refuse every role but `admin`.
 */
const ADMIN_TREES = [
  {
    dir: "src/app/(app)/admin/(admin-only)/",
    layout: "src/app/(app)/admin/(admin-only)/layout.tsx",
    gate: "requireAdminPage",
    gateFile: "src/lib/firebase/pageGates.ts",
  },
];

const inAdminTree = (file) => ADMIN_TREES.some((tree) => file.startsWith(tree.dir));

/** A file the App Router draws: a page, a layout or one of the files beside them. */
const APP_ENTRY = /^src\/app\/.*\/(?:page|layout|template|default|loading|error|not-found|global-error)\.(?:tsx?|jsx?)$/;

/**
 * Sort the calls that name the collection from a browser: `failures` read it
 * where somebody who is not an admin can be running, `cannotTell` are the
 * calls and modules nobody can place. One function of what the walks found,
 * so the made-up tree below runs the very check the tree is held to.
 *
 *  - `sites`: the collection walk's calls (`{ file, line, names }`).
 *  - `unresolved`: the collection walk's calls it could not read (`{ file, key }`).
 *  - `isBrowser(file)`: whether the module ships to a browser.
 *  - `entriesReaching(file)`: the pages and layouts that reach the module.
 */
export function browserReadsOutsideAdminTrees({ sites, unresolved, isBrowser, entriesReaching }) {
  const failures = [];
  const cannotTell = [];
  for (const site of sites) {
    if (!site.names.includes(COLLECTION) || !isBrowser(site.file)) continue;
    if (inAdminTree(site.file)) continue;
    const entries = entriesReaching(site.file);
    if (entries.length === 0) {
      cannotTell.push(`${site.file}:${site.line} names ${COLLECTION}, and no page or layout reaches it`);
      continue;
    }
    const outside = entries.filter((entry) => !inAdminTree(entry)).sort();
    if (outside.length > 0) failures.push(`${site.file}:${site.line}, reached by ${outside.join(", ")}`);
  }
  for (const call of unresolved) {
    if (isBrowser(call.file)) cannotTell.push(`${call.key} (which collection it names is decided at run time)`);
  }
  return { failures: failures.sort(), cannotTell: cannotTell.sort() };
}

const WALK = collectionNamesUnder(REPO_ROOT);
const GRAPH = walkClientGraph();
const BROWSER = new Set([...GRAPH.reached.keys()].map(repoPath));

function entriesReaching(file) {
  const { reached } = importersOf([join(REPO_ROOT, file)]);
  return [...reached.keys()].map(repoPath).filter((path) => APP_ENTRY.test(path));
}

describe("application rows are read in the browser on the admins' own pages alone", () => {
  test("the walks are reading: the collection's calls, the browser's modules", () => {
    assert.ok(WALK.files > 1000, `the collection walk read ${WALK.files} files`);
    const naming = WALK.sites.filter((site) => site.names.includes(COLLECTION));
    // The server's readers: the apply, reviewer, decide and notes routes, the
    // hand-over, the person's own route and the rest.
    assert.ok(naming.length >= 20, `only ${naming.length} calls name ${COLLECTION}: the walk has stopped reading it`);
    assert.ok(
      naming.some((site) => site.file === "src/app/api/courses/runs/[runId]/applications/mine/route.ts"),
      "the person's own route names the collection and the walk did not see it",
    );
    assert.ok(BROWSER.size > 500, `the client graph reached ${BROWSER.size} modules`);
    assert.ok(BROWSER.has("src/features/courses/ApplyForm.tsx"));
    assert.ok(BROWSER.has("src/features/courses/useMyApplication.ts"));
  });

  test("the client graph resolved every import, so what ships is known", () => {
    assert.deepEqual(
      GRAPH.unresolved,
      [],
      "These imports resolve to nothing, so this guard cannot tell whether what they name ships to a browser.",
    );
  });

  test("no browser module reads the rows outside an admin tree, and nothing is left that cannot be told", () => {
    const { failures, cannotTell } = browserReadsOutsideAdminTrees({
      sites: WALK.sites,
      unresolved: WALK.unresolved,
      isBrowser: (file) => BROWSER.has(file),
      entriesReaching,
    });
    assert.deepEqual(
      failures,
      [],
      "These read application rows from a browser where somebody who is not an admin can be running. The rule " +
        "refuses every such read (firestore.rules gives the rows to isAdmin() alone). Ask a route that sends what " +
        "that reader may see: the person's own application is GET /api/courses/runs/[runId]/applications/mine.",
    );
    assert.deepEqual(
      cannotTell,
      [],
      "This guard cannot tell whether these read application rows from a browser. Name the collection where the " +
        "walk can read it, or move the read to a route.",
    );
  });

  test("each admin tree is one: its layout calls its gate, the gate refuses every role but admin, and so does the rule", () => {
    for (const tree of ADMIN_TREES) {
      const layout = stripSource(readFileSync(join(REPO_ROOT, tree.layout), "utf8"), { keepStrings: true });
      assert.match(layout, new RegExp(`await ${tree.gate}\\(\\)`), `${tree.layout} does not call ${tree.gate}()`);
      const gates = stripSource(readFileSync(join(REPO_ROOT, tree.gateFile), "utf8"), { keepStrings: true });
      const at = gates.indexOf(`export async function ${tree.gate}(`);
      assert.ok(at >= 0, `${tree.gate} is not in ${tree.gateFile}`);
      const body = gates.slice(at, gates.indexOf("\n}\n", at));
      assert.match(body, /if \(!user \|\| user\.role !== "admin"\) redirect\(/, `${tree.gate} admits a role other than admin`);
    }
    const rules = readFileSync(join(REPO_ROOT, "firestore.rules"), "utf8");
    assert.match(rules, /function isAdmin\(\)\s*\{\s*return hasRole\(\['admin'\]\);\s*\}/);
    assert.match(
      rules,
      /match \/courseApplications\/\{docId\} \{\s*allow read: if isAdmin\(\);\s*allow write: if false;\s*\}/,
      "the rule for application rows is not isAdmin() alone",
    );
  });
});

// ---------------------------------------------------------------------------
// The classifier, on a made-up tree
// ---------------------------------------------------------------------------

function inMadeUpTree(files, fn) {
  const root = mkdtempSync(join(tmpdir(), "course-applications-browser-reads-"));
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

describe("the classifier fails on a browser read of the rows, and only outside an admin tree", () => {
  test("every way of naming the collection from a browser is found, and each outside an admin tree fails", () => {
    const client = '"use client";\nimport { collection, collectionGroup, doc, getDoc, getDocs, query, where } from "firebase/firestore";\n';
    const tree = {
      // The read the apply form's hook makes no longer, put back.
      "src/features/courses/ownRow.ts":
        client +
        "declare const db: any;\n" +
        "export const own = (runId: string, uid: string) => getDoc(doc(db, \"courseApplications\", `${runId}__${uid}`));\n",
      "src/features/courses/byUid.ts":
        client +
        "declare const db: any;\n" +
        'export const mine = (uid: string) => getDocs(query(collection(db, "courseApplications"), where("uid", "==", uid)));\n',
      "src/features/courses/byConstant.ts":
        client +
        'import { NAME } from "./names";\ndeclare const db: any;\nexport const all = () => getDocs(collectionGroup(db, NAME));\n',
      "src/features/courses/names.ts": 'export const NAME = "courseApplications";\n',
      "src/features/courses/atRunTime.ts":
        client + "declare const db: any;\nexport const any = (name: string) => getDocs(collection(db, name));\n",
      "src/app/(app)/admin/(admin-only)/queue/Queue.tsx":
        client + 'declare const db: any;\nexport const list = () => getDocs(collection(db, "courseApplications"));\n',
      "src/features/admin/adminOnlyReader.ts":
        client + 'declare const db: any;\nexport const list = () => getDocs(collection(db, "courseApplications"));\n',
      "src/features/courses/orphan.ts":
        client + 'declare const db: any;\nexport const list = () => getDocs(collection(db, "courseApplications"));\n',
      // Server code naming it is none of this guard's business.
      "src/app/api/thing/route.ts": 'declare const db: any;\nexport const read = () => db.collection("courseApplications").get();\n',
    };
    const PAGES = {
      "src/features/courses/ownRow.ts": ["src/app/(public)/courses/[courseId]/apply/page.tsx"],
      "src/features/courses/byUid.ts": ["src/app/(app)/learn/page.tsx", "src/app/(app)/admin/(admin-only)/people/page.tsx"],
      "src/features/courses/byConstant.ts": ["src/app/(app)/admin/courses/page.tsx"],
      "src/app/(app)/admin/(admin-only)/queue/Queue.tsx": [],
      "src/features/admin/adminOnlyReader.ts": ["src/app/(app)/admin/(admin-only)/queue/page.tsx"],
      "src/features/courses/orphan.ts": [],
    };
    inMadeUpTree(tree, (root) => {
      const walk = collectionNamesUnder(root);
      const sorted = browserReadsOutsideAdminTrees({
        sites: walk.sites,
        unresolved: walk.unresolved,
        isBrowser: (file) => file !== "src/app/api/thing/route.ts",
        entriesReaching: (file) => PAGES[file] ?? [],
      });
      assert.deepEqual(sorted.failures, [
        "src/features/courses/byConstant.ts:5, reached by src/app/(app)/admin/courses/page.tsx",
        "src/features/courses/byUid.ts:4, reached by src/app/(app)/learn/page.tsx",
        "src/features/courses/ownRow.ts:4, reached by src/app/(public)/courses/[courseId]/apply/page.tsx",
      ]);
      assert.deepEqual(sorted.cannotTell, [
        "src/features/courses/atRunTime.ts :: collection(db,name) (which collection it names is decided at run time)",
        `src/features/courses/orphan.ts:4 names ${COLLECTION}, and no page or layout reaches it`,
      ]);
    });
  });
});
