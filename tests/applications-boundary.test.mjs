/**
 * Nothing that serves an applicant can reach the reviews or the decisions.
 *
 * Run with `npm test` (Node's built-in runner, no dependencies).
 *
 * ## The rule this guards
 *
 * An applicant's own document changes only when they act, or when decision
 * day publishes. Everything the committee does in between lives somewhere an
 * applicant's request cannot touch: scores and comments in `admissionReviews`,
 * and each lead's decision, each pooled applicant's outcome and each exception
 * in `admissionDecisions`. The routes that read those go through
 * `src/lib/applications/staffRepo.ts`.
 *
 * "Nobody hears anything early" is therefore a property of the import graph,
 * and this file is what holds it there:
 *
 *  1. THE COLLECTION HAS ONE NAME IN ONE PLACE. The string `admissionDecisions`
 *     is written in the files listed below and nowhere else in `src`, each
 *     with the reason it is there. Checked in both directions.
 *  2. NO APPLICANT-FACING FILE REACHES THEM. Every route gated by the
 *     applicant's session (`requireApplicant(`), every page in the public
 *     tree, and the applicant-safe reads in `src/lib/applications/repo.ts` are
 *     walked through their value imports, and none may arrive at the staff
 *     module or at any file that names either collection.
 *
 * The roots are DERIVED, not listed: a new route that serves an applicant is
 * covered the day it calls the applicant's gate, without anybody remembering
 * this file exists. Type-only imports are not followed, because a type carries
 * no data.
 *
 * ## A per-course term's staff collections
 *
 * A term whose courses each take their own applications keeps the same three
 * kinds of thing apart: reviews (`intakeReviews`), decisions
 * (`intakeDecisions`) and the emails sent to a stage (`intakeStageEmails`),
 * named in `src/lib/applications/intakes/staffCollections.ts` and nowhere
 * else. They are held the same two ways, and from more roots: every applicant
 * root above, every file under `src/app` outside the signed-in area and the
 * API (every page and layout anybody can open), and the module that names
 * the term's other collections and builds every id
 * (`src/lib/applications/intakes/collections.ts`), which an applicant's route
 * needs and so must never lead there. A name counts wherever it stands in a
 * string or a template (a path like `intakeDecisions/${id}` included), and a
 * dynamic import is followed whether its path is quoted or a backtick
 * template; one whose path is not a plain literal fails the walk outright,
 * because nobody can say where it goes.
 *
 * AN APPLICANT ROUTE FOR AN INTAKE MUST GATE THROUGH `requireIntakeApplicant`
 * (`src/lib/applications/intakes/applicantGate.ts`), which refuses a view-as
 * session and then applies the applicant lane's own bar. It is the marker
 * this file goes by: every file that calls it is an applicant root, the day it
 * appears, and a route under an applicant's path (`apply`, `application`,
 * `applications/me`) that reads an intake's applications without calling it
 * fails here. The applicant's pages under `src/app/(public)/apply/` and
 * `src/app/(public)/applications/` are roots already, as every page in the
 * public tree is.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");

function sourceFiles(dir = SRC, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(path, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(path);
  }
  return found;
}

/** Source with its comments gone, so a rule written in prose is not a use. */
function codeOf(file) {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

// ---------------------------------------------------------------------------
// 1. One name, in listed places
// ---------------------------------------------------------------------------

/**
 * Every file in `src` whose CODE names the decisions collection, by its
 * string or by the constant that holds it, and why. A file that reads or
 * deletes decisions belongs here with its reason; anything else naming the
 * collection is a second way in.
 */
const NAMES_THE_DECISIONS = new Map([
  [
    "src/lib/applications/staffRepo.ts",
    "declares the collection's name, once, and holds the committee's reads: one decision " +
      "document by id, and every decision on a form",
  ],
  [
    "src/lib/admissions/destroy.ts",
    "the round destroy, which counts and deletes every decision document on the round it " +
      "removes: by the round each names, and at each application's id in that application's " +
      "batch. It reads none of them and returns only counts",
  ],
  [
    "src/lib/firestore/accountDeletion.ts",
    "the account cascade, which deletes the decision document at each of the deleted " +
      "account's application ids in the same batch as the application. It writes the name as " +
      "a literal, as it does every collection it sweeps, and returns only a count",
  ],
]);

// `\b` on the constant: `INTAKE_DECISIONS_COLLECTION` is another collection's
// name, held by section 3 below.
const DECISIONS_NAME = /admissionDecisions|\bDECISIONS_COLLECTION\b/;

test("the decisions collection is named only where this file says it is", () => {
  const found = [];
  for (const file of sourceFiles()) {
    if (DECISIONS_NAME.test(codeOf(file))) found.push(rel(file));
  }
  const listed = [...NAMES_THE_DECISIONS.keys()].sort();
  assert.deepEqual(
    found.sort(),
    listed,
    "the files that name the decisions collection are not the ones listed in " +
      "NAMES_THE_DECISIONS. A new reader or writer is added there with its reason; an entry " +
      "for a file that no longer names the collection is removed.",
  );
  for (const [file, why] of NAMES_THE_DECISIONS) {
    assert.ok(why.length > 30, `${file} needs a written reason for naming the decisions collection.`);
  }
});

// ---------------------------------------------------------------------------
// 2. No applicant-facing file reaches them
// ---------------------------------------------------------------------------

const STAFF_MODULE = "src/lib/applications/staffRepo.ts";

/** A file whose code names either collection is one an applicant's request must not load. */
const NAMES_COMMITTEE_DATA = /["'`]admissionReviews["'`]|admissionDecisions|\bDECISIONS_COLLECTION\b/;

/** `import type …` and `export type …` statements carry no data. */
function valueSpecifiers(code) {
  const out = [];
  const statement = /(?:^|\n)[ \t]*((?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["'])/g;
  for (const match of code.matchAll(statement)) {
    if (/^(?:import|export)\s+type\b/.test(match[1])) continue;
    out.push(match[2]);
  }
  for (const match of code.matchAll(/(?:^|\n)[ \t]*import\s*["']([^"']+)["']/g)) out.push(match[1]);
  // A dynamic import of a plain literal, in quotes or in a backtick template
  // with nothing substituted into it.
  for (const match of code.matchAll(/\bimport\s*\(\s*(?:["']([^"']+)["']|`([^`$]+)`)\s*\)/g)) out.push(match[1] ?? match[2]);
  return out;
}

/**
 * Every dynamic import in `code` whose path is not a plain literal
 * (`import(path)`, `` import(`./${name}`) ``): an edge the walk cannot follow.
 * A file a root reaches may hold none, because a walk that cannot see where an
 * import goes would report nothing there.
 */
function unreadableDynamicImports(code) {
  const out = [];
  for (const match of code.matchAll(/\bimport\s*\(\s*([^)]*?)\s*\)/g)) {
    if (/^(?:"[^"]+"|'[^']+'|`[^`$]+`)$/.test(match[1])) continue;
    out.push(`import(${match[1]})`);
  }
  return out;
}

/** The files a root reaches that hold a dynamic import the walk cannot follow, with the chain. */
function unfollowable(roots) {
  const found = [];
  for (const root of roots) {
    for (const [file, chain] of reachableFrom(root)) {
      for (const call of unreadableDynamicImports(codeOf(file))) {
        found.push(`${chain.map(rel).join(" -> ")}: ${call}`);
      }
    }
  }
  return [...new Set(found)];
}

function resolveLocal(specifier, fromFile) {
  let base;
  if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = join(dirname(fromFile), specifier);
  else return null;
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every `src` file reachable from `root` by value imports, with the chain that got there. */
function reachableFrom(root) {
  const chains = new Map([[root, [root]]]);
  const queue = [root];
  while (queue.length > 0) {
    const file = queue.shift();
    for (const specifier of valueSpecifiers(codeOf(file))) {
      const target = resolveLocal(specifier, file);
      if (!target || chains.has(target)) continue;
      chains.set(target, [...chains.get(file), target]);
      queue.push(target);
    }
  }
  return chains;
}

/** The files that serve an applicant. Derived from the tree, never listed. */
function applicantRoots() {
  const roots = [];
  for (const file of sourceFiles()) {
    const path = rel(file);
    if (path === "src/lib/applications/repo.ts") roots.push(file);
    else if (path.startsWith("src/app/(public)/")) roots.push(file);
    else if (path.startsWith("src/app/api/") && /requireApplicant\(/.test(codeOf(file))) roots.push(file);
    // The marker an applicant route for an intake gates through, wherever it
    // is called, and the gate itself.
    else if (path === INTAKE_APPLICANT_GATE || INTAKE_APPLICANT_MARKER.test(codeOf(file))) roots.push(file);
  }
  return roots;
}

/** The gate an applicant route for an intake calls, and the call that marks it. */
const INTAKE_APPLICANT_GATE = "src/lib/applications/intakes/applicantGate.ts";
const INTAKE_APPLICANT_MARKER = /\brequireIntakeApplicant\s*\(/;

test("no file that serves an applicant can reach the reviews or the decisions", () => {
  const roots = applicantRoots();
  const applicantRoutes = roots.filter((file) => rel(file).startsWith("src/app/api/"));
  assert.ok(
    applicantRoutes.length >= 4,
    `only ${applicantRoutes.length} route(s) gated by requireApplicant( were found. The walk has ` +
      "stopped seeing them, so this guard is asserting about almost nothing.",
  );
  assert.ok(roots.some((file) => rel(file) === "src/lib/applications/repo.ts"));

  const breaches = [];
  for (const root of roots) {
    for (const [file, chain] of reachableFrom(root)) {
      const path = rel(file);
      const reason =
        path === STAFF_MODULE
          ? "the staff module"
          : NAMES_COMMITTEE_DATA.test(codeOf(file))
            ? "a file that names the reviews or the decisions collection"
            : null;
      if (reason) breaches.push(`${chain.map(rel).join("\n      -> ")}\n      (${reason})`);
    }
  }
  assert.deepEqual(
    breaches,
    [],
    "a file that serves an applicant can reach the committee's data. Scores, comments and " +
      "decisions must stay unreachable from an applicant's request until decision day " +
      "publishes them onto the applicant's own document. Move the read into a staff route, " +
      "or import the applicant-safe half (src/lib/applications/repo.ts) instead.",
  );
});

test("the walk follows value imports and leaves type imports alone", () => {
  const sample = [
    'import type { A } from "@/lib/types-only";',
    'import { b } from "@/lib/real";',
    'export { c } from "./also-real";',
    'export type { D } from "./types-again";',
    'import "side-effect";',
    'const lazy = await import("@/lib/lazy");',
    "const later = await import(`@/lib/applications/intakes/staffCollections`);",
  ].join("\n");
  assert.deepEqual(valueSpecifiers(sample), [
    "@/lib/real",
    "./also-real",
    "side-effect",
    "@/lib/lazy",
    "@/lib/applications/intakes/staffCollections",
  ]);
  assert.deepEqual(unreadableDynamicImports(sample), []);
});

test("a dynamic import whose path is not a plain literal is one the walk cannot follow, and is reported", () => {
  const sample = ["const a = await import(path);", "const b = await import(`./${name}`);", 'const c = await import("./fine");'].join("\n");
  assert.deepEqual(unreadableDynamicImports(sample), ["import(path)", "import(`./${name}`)"]);
});

test("nothing an applicant root reaches holds a dynamic import the walk cannot follow", () => {
  assert.deepEqual(
    unfollowable(applicantRoots()),
    [],
    "a file an applicant's request loads imports a module by a path the walk cannot read, so what it loads " +
      "cannot be held to the fence. Import it by a literal path.",
  );
});

test("the staff module exists and is server-only", () => {
  const source = readFileSync(join(REPO_ROOT, STAFF_MODULE), "utf8");
  assert.match(source, /^import "server-only";/m, `${STAFF_MODULE} must stay server-only.`);
});

// ---------------------------------------------------------------------------
// 3. A per-course term's staff collections
// ---------------------------------------------------------------------------

const INTAKE_STAFF_MODULE = "src/lib/applications/intakes/staffCollections.ts";
const INTAKE_NAMES_MODULE = "src/lib/applications/intakes/collections.ts";

/** One of the three names, anywhere in a string: a path, a prefix, a template's text. */
const INTAKE_STAFF_NAME = /intakeReviews|intakeDecisions|intakeStageEmails/;
/** The constants that hold them, in code. */
const INTAKE_STAFF_CONSTANT = /\bINTAKE_(?:REVIEWS|DECISIONS|STAGE_EMAILS)_COLLECTION\b/;

/**
 * Whether a source names the reviews, the decisions or the stage emails of a
 * per-course term: by the constant that holds one, or by its name ANYWHERE in
 * a string or a template (`"intakeReviews/" + id`, `` `intakeDecisions/${id}` ``),
 * read with the shared tokeniser so a comment is never a use and a template's
 * `${...}` is code, not text. A count's key spelled as an identifier
 * (`intakeDecisions: 2`) addresses nothing and is not a name here.
 */
function namesIntakeStaffData(source) {
  const literals = [];
  const code = stripSource(source, { keepStrings: true, literals });
  if (INTAKE_STAFF_CONSTANT.test(code)) return true;
  return literals.some((body) => INTAKE_STAFF_NAME.test(body.replace(/\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, " ")));
}

const sourceOf = (file) => readFileSync(file, "utf8");

/** Every file in `src` whose code names them, and why. Checked both ways. */
const NAMES_THE_INTAKE_STAFF_DATA = new Map([
  [
    "src/lib/courses/sendGroups/remove.ts",
    "removing an empty group: one equality on a decision's chosen group (limit 1), to keep a group a place offered names; " +
      "reads whether one exists, never a decision's contents, and writes nothing there",
  ],
  [
    INTAKE_STAFF_MODULE,
    "declares the three names, once each, beside nothing else; server-only, and reached by no applicant " +
      "root or public page",
  ],
  [
    "src/lib/applications/intakes/review/world.ts",
    "reads an intake's reviews and decisions for a staff screen, after the caller's role on the intake is known; " +
      "server-only, imported by staff routes and pages alone, and it hands out only what `project.ts` chooses for a role",
  ],
  [
    "src/lib/applications/intakes/stageEmail/read.ts",
    "reads an intake's applications and the decision on each, to work out who is in each of the five groups an email by stage is written to; server-only, imported by the stage email's own staff modules alone, and it hands out only an account id, a first name and the address the email goes to, in memory",
  ],
  [
    "src/lib/applications/intakes/stageEmail/view.ts",
    "reads the stage emails sent from an intake's Review tab and the counts of its five groups, for its deciders; server-only, imported by one staff route alone, and it hands out counts and the sender's name",
  ],
  [
    "src/lib/applications/intakes/stageEmail/press.ts",
    "tests an email by stage on its decider and sends it, writing the stage email's own record and claiming each person's email on it; imported by two staff routes alone",
  ],
  [
    "src/lib/applications/intakes/decide/facts.ts",
    "reads one application's decision inside a writer's transaction; server-only, imported by the decide writers alone, and it hands out only the normalised record",
  ],
  [
    "src/lib/applications/intakes/decide/read.ts",
    "reads an intake's decisions for its deciders' Ready to send and decide panel, and which of the intake's places were sent as a second place for the list of everybody on the course, each after the caller's role on the intake is known; server-only, imported by staff routes and pages and by that list's loader, which serves a course's lead and admins alone, and it hands out only what it chooses for a decider (for the list, account ids)",
  ],
  [
    "src/lib/applications/intakes/decide/sendOne.ts",
    "sends one decision: writes the decision's stamp and the person's own result together, and claims the email marker on the decision; imported by staff routes alone",
  ],
  [
    "src/lib/applications/intakes/review/store.ts",
    "writes one reviewer's own review inside a transaction that also reads the decision on the application, so a " +
      "review cannot change once a final decision is sent; imported by one staff route alone",
  ],
  [
    "src/lib/admissions/destroy.ts",
    "the round destroy, which counts and drains a per-course term's reviews, decisions and stage emails " +
      "by the term each names, and the decision at each application's id in that application's batch. " +
      "It reads none of them and returns only counts",
  ],
  [
    "src/lib/firestore/accountDeletion.ts",
    "the account cascade, which deletes the decision at each of the account's intake application ids in " +
      "the application's batch, and the intake reviews written about the account and by it. It returns " +
      "only counts",
  ],
]);

test("a per-course term's reviews, decisions and stage emails are named only where this file says", () => {
  const found = [];
  for (const file of sourceFiles()) {
    if (namesIntakeStaffData(sourceOf(file))) found.push(rel(file));
  }
  assert.deepEqual(
    found.sort(),
    [...NAMES_THE_INTAKE_STAFF_DATA.keys()].sort(),
    "the files that name intakeReviews, intakeDecisions or intakeStageEmails are not the ones listed in " +
      "NAMES_THE_INTAKE_STAFF_DATA. A new reader or writer imports the names from " +
      `${INTAKE_STAFF_MODULE} and is added there with its reason; an entry for a file that no longer ` +
      "names them is removed.",
  );
  for (const [file, why] of NAMES_THE_INTAKE_STAFF_DATA) {
    assert.ok(why.length > 30, `${file} needs a written reason for naming them.`);
  }
  assert.match(
    readFileSync(join(REPO_ROOT, INTAKE_STAFF_MODULE), "utf8"),
    /^import "server-only";/m,
    `${INTAKE_STAFF_MODULE} must stay server-only.`,
  );
  assert.equal(
    namesIntakeStaffData(sourceOf(join(REPO_ROOT, INTAKE_NAMES_MODULE))),
    false,
    `${INTAKE_NAMES_MODULE} names the term's other collections and must never name these three.`,
  );
});

/**
 * Every file under `src/app` that anybody can open: outside the signed-in
 * area and outside the API. Derived from the tree.
 */
function publicRoots() {
  return sourceFiles(join(SRC, "app")).filter((file) => {
    const path = rel(file);
    return !path.startsWith("src/app/(app)/") && !path.startsWith("src/app/api/");
  });
}

test("no applicant root, public page or the applicant-safe names module can reach them", () => {
  const roots = [...new Set([...applicantRoots(), ...publicRoots(), join(REPO_ROOT, INTAKE_NAMES_MODULE)])];
  assert.ok(
    publicRoots().some((file) => rel(file).startsWith("src/app/(public)/")) &&
      publicRoots().some((file) => !rel(file).startsWith("src/app/(public)/")),
    "the walk finds no public page in or out of the public tree, so it is asserting about nothing",
  );
  const breaches = [];
  for (const root of roots) {
    for (const [file, chain] of reachableFrom(root)) {
      const path = rel(file);
      const reason =
        path === INTAKE_STAFF_MODULE
          ? "the per-course term's staff module"
          : namesIntakeStaffData(sourceOf(file))
            ? "a file that names a per-course term's reviews, decisions or stage emails"
            : null;
      if (reason) breaches.push(`${chain.map(rel).join("\n      -> ")}\n      (${reason})`);
    }
  }
  assert.deepEqual(
    breaches,
    [],
    "a file that serves an applicant or a public page can reach what the committee thinks and does about " +
      "applicants to an intake. Read it in a staff route, or import the applicant-safe names " +
      `(${INTAKE_NAMES_MODULE}) instead.`,
  );
});

// ---------------------------------------------------------------------------
// 3b. Places, counted
// ---------------------------------------------------------------------------

/** The one module that counts an intake's places, and the one that words the question a send past them asks. */
const PLACES_MODULE = "src/lib/applications/intakes/decide/places.ts";
const PLACES_WORDS_MODULE = "src/lib/applications/intakes/decide/model.ts";
/** The question and its yes, used in code: a number of places and being over it, in words. */
const PLACES_WORDS = /\b(?:overPlacesQuestion|sendAnywayLabel)\b/;

test("an applicant never reads a number of places: no applicant root or public page reaches the count, or uses its question", () => {
  const roots = [...new Set([...applicantRoots(), ...publicRoots()])];
  const breaches = [];
  for (const root of roots) {
    for (const [file, chain] of reachableFrom(root)) {
      const path = rel(file);
      const reason =
        path === PLACES_MODULE
          ? "the module that counts an intake's places"
          : path !== PLACES_WORDS_MODULE && PLACES_WORDS.test(stripSource(sourceOf(file)))
            ? "a file that words the question a send past the places asks"
            : null;
      if (reason) breaches.push(`${chain.map(rel).join("\n      -> ")}\n      (${reason})`);
    }
  }
  assert.deepEqual(
    breaches,
    [],
    "a file that serves an applicant or a public page can reach the count of an intake's places or the question " +
      "about going past them. Places are staff-only: read them in a staff route.",
  );
  // The negative control: the walk does reach the count from the writer that asks it, and does see the question used.
  const fromSend = reachableFrom(join(SRC, "lib", "applications", "intakes", "decide", "sendOne.ts"));
  assert.ok(fromSend.has(join(REPO_ROOT, PLACES_MODULE)), "the send reads the count, so the walk must reach it from there");
  assert.ok(PLACES_WORDS.test(stripSource(sourceOf(join(SRC, "lib", "applications", "intakes", "decide", "sendOne.ts")))));
});

test("the walk sees the staff module as a breach when a root does reach it", () => {
  // The negative control: the staff module reached from itself is reported,
  // so the walk and the test above cannot both be reading nothing.
  const reached = reachableFrom(join(REPO_ROOT, INTAKE_STAFF_MODULE));
  assert.ok(reached.has(join(REPO_ROOT, INTAKE_STAFF_MODULE)));
  assert.equal(namesIntakeStaffData(sourceOf(join(REPO_ROOT, INTAKE_STAFF_MODULE))), true);
  const viaDestroy = reachableFrom(join(SRC, "lib", "admissions", "destroy.ts"));
  assert.ok(
    viaDestroy.has(join(REPO_ROOT, INTAKE_STAFF_MODULE)),
    "the destroy imports the staff module by value, so a root that imported the destroy would be a breach",
  );
});

test("a name is read wherever it stands in a string or a template, and never in a comment or a key", () => {
  const named = [
    'db.collection("intakeReviews");',
    "db.doc(`intakeDecisions/${id}`);",
    'db.doc("intakeReviews/" + id);',
    "db.collection(`${prefix}intakeStageEmails`);",
    "db.collection(INTAKE_DECISIONS_COLLECTION);",
  ];
  for (const code of named) assert.equal(namesIntakeStaffData(code), true, code);
  const unnamed = [
    '// db.doc("intakeReviews/" + id)',
    "/* `intakeDecisions/${id}` */",
    "const counts = { intakeDecisions: 2, intakeReviews: 1 };",
    "const id = `${intakeDecisionId(applicationId)}`;",
    'console.error("[deleteAccount] intake reviews failed");',
  ];
  for (const code of unnamed) assert.equal(namesIntakeStaffData(code), false, code);
});

/**
 * A route under an applicant's path: a segment `apply` or `application`, or
 * `applications/me`, as every applicant route of the combined form is laid
 * out. A staff route reads `applications/[uid]` and never these.
 */
const APPLICANT_PATH = /\/(?:apply|application)(?:\/|$)|\/applications\/me(?:\/|$)/;

/** Whether a route's code reads an intake's applications: by the constant, by the id builder, or by the name in a string. */
function readsIntakeApplications(source) {
  const literals = [];
  const code = stripSource(source, { keepStrings: true, literals });
  if (/\bINTAKE_APPLICATIONS_COLLECTION\b|\bintakeApplicationId\s*\(/.test(code)) return true;
  return literals.some((body) => /intakeApplications/.test(body.replace(/\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, " ")));
}

/** The routes under an applicant's path that read an intake's applications and do not call the marker. */
function ungatedIntakeApplicantRoutes(files) {
  return files
    .filter(({ path }) => path.startsWith("src/app/api/") && /\/route\.tsx?$/.test(path))
    .filter(({ path }) => APPLICANT_PATH.test(dirname(path)))
    .filter(({ source }) => readsIntakeApplications(source))
    .filter(({ source }) => !INTAKE_APPLICANT_MARKER.test(stripSource(source)))
    .map(({ path }) => path);
}

test("an applicant route that reads an intake's applications gates through the marker", () => {
  const files = sourceFiles(join(SRC, "app", "api")).map((file) => ({ path: rel(file), source: sourceOf(file) }));
  assert.ok(
    files.some(({ path }) => APPLICANT_PATH.test(dirname(path))),
    "the walk finds no route under an applicant's path at all, so it is asserting about nothing",
  );
  assert.deepEqual(
    ungatedIntakeApplicantRoutes(files),
    [],
    "a route under an applicant's path reads an intake's applications without calling requireIntakeApplicant. " +
      "An applicant route for an intake gates through it, so the boundary walk makes it a root.",
  );
});

test("the marker check reads a route the way it should, both ways", () => {
  const route = (path, source) => ({ path, source });
  const reads = 'const ref = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(t, i, user.uid));';
  const gated = `const caller = await requireIntakeApplicant();\n${reads}`;
  assert.deepEqual(
    ungatedIntakeApplicantRoutes([
      route("src/app/api/admissions/terms/[termId]/apply/route.ts", reads),
      route("src/app/api/admissions/terms/[termId]/application/send/route.ts", "db.doc(`intakeApplications/${id}`);"),
      route("src/app/api/admissions/terms/[termId]/apply/route.ts", gated),
      route("src/app/api/admissions/forms/[roundId]/applications/[uid]/route.ts", reads),
      route("src/app/api/admissions/terms/[termId]/apply/route.ts", "// INTAKE_APPLICATIONS_COLLECTION, in prose only"),
    ]),
    ["src/app/api/admissions/terms/[termId]/apply/route.ts", "src/app/api/admissions/terms/[termId]/application/send/route.ts"],
    "an ungated read on an applicant's path is caught; a gated one, a staff path and a comment are not",
  );
  assert.ok(applicantRoots().some((file) => rel(file) === INTAKE_APPLICANT_GATE), "the gate itself is a root");
  assert.ok(INTAKE_APPLICANT_MARKER.test("const caller = await requireIntakeApplicant();"));
});

test("nothing the public pages or the applicant-safe names module reach holds a dynamic import the walk cannot follow", () => {
  assert.deepEqual(unfollowable([...publicRoots(), join(REPO_ROOT, INTAKE_NAMES_MODULE)]), []);
});
