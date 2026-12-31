/**
 * The rich text cleaner reaches a browser only where an editor or a signed-in
 * reader draws rich text there, and never through a page anybody can open
 * signed out.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * `src/lib/html/cleanRichText.ts` reads HTML with `sanitize-html`, which brings
 * `htmlparser2` and the parse half of `postcss` with it. On a page drawn on the
 * server (the public event page, the public course and week pages) the cleaner
 * runs there and the browser is sent what it drew. A client component is
 * different: the browser is sent the component and every module it imports by
 * value, so a client component that imports the cleaner, or a module that
 * imports it, sends the parsers to every visitor of every page that draws it.
 * The line staff see in place of a part too long to draw (`PartTooLongNote`)
 * is such a component, on exactly those public pages, so its sentence lives in
 * a module of words that imports nothing (`src/lib/html/partTooLongWords.ts`).
 *
 *  1. EVERY CLIENT MODULE THAT BRINGS THE CLEANER IS LISTED. The walk in
 *     `tests/lib/clientGraph.mjs` (the one the client/server boundary guard
 *     uses) reads every `"use client"` module under `src` and follows its
 *     value imports, stopping at another client module, which is read as an
 *     entry of its own. A module whose walk reaches the cleaner or its library
 *     is in `BRINGS_THE_CLEANER`, with what it is and where it is drawn; the
 *     list is checked both ways, so an entry that no longer reaches it comes
 *     off.
 *  2. NO PAGE ANYBODY CAN OPEN SIGNED OUT SENDS IT. Every page, layout and
 *     page-level file under `src/app` outside the signed-in group `(app)` (and
 *     the root layout, which wraps every page) is walked through its server
 *     modules to the client modules it draws, and none of those reaches the
 *     cleaner or its library by any route, other client modules included.
 *
 * Type-only imports are skipped, as everywhere the walk is used: they carry
 * nothing into a bundle. That a production build's public pages hold none of
 * the library was also seen once, by searching their client chunks.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { REPO_ROOT, SRC, isClientModule, repoPath, walkClientGraph, walkEachFrom } from "./lib/clientGraph.mjs";

const CLEANER = join(SRC, "lib", "html", "cleanRichText.ts");
/** The cleaner's library, and the two parsers it brings, as a specifier names them. */
const LIBRARY = /^(?:sanitize-html|htmlparser2|postcss)(?:\/|$)/;

/**
 * Every client module whose own imports (other client modules aside) reach the
 * cleaner, with what it is and where it is drawn. Each is on a page behind
 * the signed-in area.
 */
const BRINGS_THE_CLEANER = {
  // ---- editors that ask, before a save, whether each rich text part can be drawn ----
  "src/features/events/EventEditor.tsx": "the event editor, on the events tool's page for one event",
  "src/features/events/eventMutations.ts": "the events tool's writes, which ask of an event's description before saving it",
  "src/features/newsletter/draftMutations.ts": "the newsletter tool's writes, which ask of a newsletter's blocks before saving them",
  "src/features/admin/emailDesigns/EmailDesignEditor.tsx": "the application email design editor, in the admin area",
  "src/features/admin/emailDesigns/CourseEmailDesignEditor.tsx": "the course email design editor, in the admin area",
  "src/features/courses/CourseEditor.tsx": "the course editor, in the admin area, which asks of a course's Introduction",
  "src/features/courses/CoursePageEditor.tsx": "the course page editor, in the admin area, which asks of the pitch",
  "src/features/courses/WeekEditor.tsx": "the week editor, in the admin area, which asks of a week's guide",
  "src/features/courses/courseMutations.ts": "the course tools' writes, which ask of an Introduction, a guide and a run's start-here blocks",
  "src/features/worksheets/worksheetMutations.ts": "the worksheet library's writes, which ask of each question's and section's body",
  "src/features/worksheets/circulation/CopyEditor.tsx": "the editor of a circulation's own copy of a worksheet, on its circulation page",
  // ---- the parser alone, never the cleaner: a paste's HTML read into a week's words ----
  "src/features/courses/weekEditor/ProseSlot.tsx":
    "the week editor's words, which read a paste from a document with the cleaner's parser (`htmlparser2`, through " +
    "`src/lib/courses/weekEditor/pasteDoc.ts`) into a week's words, never HTML; on the week editor's page, behind sign-in",
  "src/features/courses/weekEditor/coursePage/StartHereWords.tsx":
    "Start here's words in the editor, which read a paste from a document with the cleaner's parser (`htmlparser2`, through " +
    "`src/lib/courses/weekEditor/pasteDoc.ts`) into a week's words, never HTML; on the editor's course page, behind sign-in",
  // ---- the course page editor's read of the stored page ----
  "src/features/courses/useCoursePage.ts":
    "the course page editor's read of the stored page, which shapes the pitch as the public page does (`sanitizeCoursePageBlocks`)",
  "src/features/courses/weekEditor/publicPage/PublicPageEditor.tsx":
    "a course's public page in the editor, which reads the page's limits and the list sanitisers its Save stores through from the course " +
    "page's module (`src/lib/firestore/coursePages.ts`, which imports the cleaner for the pitch); it draws no rich text; behind sign-in",
  // ---- signed-in readers that draw stored rich text in the browser, through `BlockView` ----
  "src/features/courses/WeekView.tsx": "a member's week page, under the signed-in `/learn` area",
  "src/features/worksheets/respond/RespondPage.tsx": "the page a recipient answers a worksheet on, under the signed-in area",
};

/** The page-level files Next draws for a route. */
const PAGE_FILES = /^(?:page|layout|template|not-found|error|global-error|loading|default)\.tsx?$/;

function pageFilesUnder(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      // The signed-in area, role-gated in its own layout, and the routes, which draw nothing.
      if (dir === join(SRC, "app") && (entry.name === "(app)" || entry.name === "api")) continue;
      pageFilesUnder(full, out);
    } else if (PAGE_FILES.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The walks
// ---------------------------------------------------------------------------

const { clientFiles, sources } = walkClientGraph();

/** What a walk reached of the cleaner: the chain to it, or to the module importing its library. */
function cleanerIn({ reached, packages }) {
  if (reached.has(CLEANER)) return reached.get(CLEANER);
  for (const [specifier, chain] of packages) if (LIBRARY.test(specifier)) return [...chain, specifier];
  return null;
}

/** Each client module on its own, other client modules read as their own entries. */
const ownWalks = walkEachFrom(clientFiles, { stopAt: (_file, source) => isClientModule(source) });
/** Each client module with everything it reaches, other client modules included: what the browser is sent. */
const fullWalks = walkEachFrom(clientFiles);

const brings = new Map();
for (const [entry, walk] of ownWalks.walks) {
  const chain = cleanerIn(walk);
  if (chain) brings.set(repoPath(entry), chain);
}

const signedOutPages = pageFilesUnder(join(SRC, "app"));
const pageWalks = walkEachFrom(signedOutPages, { stopAt: (_file, source) => isClientModule(source) });

/**
 * The listed modules that bring the cleaner's parser alone and never the cleaner: each must reach `htmlparser2`
 * and nothing else of the cleaner's (not the cleaner, not `sanitize-html`, not `postcss`), in everything it sends
 * the browser.
 */
const PARSER_ONLY = ["src/features/courses/weekEditor/ProseSlot.tsx", "src/features/courses/weekEditor/coursePage/StartHereWords.tsx"];

/** What would make a walk not the parser alone (none when it is). */
function parserOnlyProblems({ reached, packages }) {
  const problems = [];
  if (reached.has(CLEANER)) problems.push(`reaches the cleaner: ${reached.get(CLEANER).map((step) => (step.startsWith(REPO_ROOT) ? repoPath(step) : step)).join(" -> ")}`);
  const named = [...packages.keys()].filter((specifier) => LIBRARY.test(specifier));
  for (const specifier of named) if (!/^htmlparser2(?:\/|$)/.test(specifier)) problems.push(`reaches ${specifier}`);
  if (!named.some((specifier) => /^htmlparser2(?:\/|$)/.test(specifier))) problems.push("does not reach the parser at all");
  return problems;
}

const chainWords = (chain) => chain.map((step) => (typeof step === "string" && step.startsWith(REPO_ROOT) ? repoPath(step) : step)).join(" -> ");

describe("the rich text cleaner in the browser", () => {
  test("the walks are not vacuous", () => {
    assert.ok(clientFiles.length > 300, `only ${clientFiles.length} client modules found`);
    assert.ok(signedOutPages.length > 40, `only ${signedOutPages.length} pages outside the signed-in area found`);
    assert.ok(signedOutPages.includes(join(SRC, "app", "layout.tsx")), "the root layout is walked");
    assert.ok(signedOutPages.includes(join(SRC, "app", "(public)", "events", "[id]", "page.tsx")), "the public event page is walked");
    assert.ok(sources.has(CLEANER), "the cleaner is where this guard looks for it");
    assert.deepEqual([...ownWalks.unresolved, ...pageWalks.unresolved], []);
  });

  test("every client module that brings the cleaner is listed, and every listed one still does", () => {
    const listed = Object.keys(BRINGS_THE_CLEANER).sort();
    const found = [...brings.keys()].sort();
    const unlisted = found.filter((file) => !listed.includes(file)).map((file) => `${file}\n    ${chainWords(brings.get(file))}`);
    assert.deepEqual(
      unlisted,
      [],
      "these client modules send the rich text cleaner and its parsers to the browser. A component that only " +
        "needs words or a type from beside the cleaner takes them from a module that imports nothing (as " +
        "`PartTooLongNote` takes its sentence from `partTooLongWords.ts`); an editor that asks before a save " +
        "is listed in BRINGS_THE_CLEANER with where it is drawn",
    );
    assert.deepEqual(
      listed.filter((file) => !found.includes(file)),
      [],
      "these listed modules no longer bring the cleaner: take them off BRINGS_THE_CLEANER",
    );
    for (const [file, why] of Object.entries(BRINGS_THE_CLEANER)) assert.ok(why.length > 30, `${file}: say what it is and where it is drawn`);
  });

  test("a module listed as bringing the parser alone sends the browser the parser and nothing else of the cleaner's", () => {
    for (const file of PARSER_ONLY) {
      assert.ok(file in BRINGS_THE_CLEANER, `${file} is listed`);
      assert.deepEqual(parserOnlyProblems(fullWalks.walks.get(join(REPO_ROOT, ...file.split("/")))), [], file);
    }
  });

  test("no page anybody can open signed out draws a client module that reaches the cleaner", () => {
    const sent = [];
    for (const [page, { reached }] of pageWalks.walks) {
      for (const [file, chain] of reached) {
        if (file === page || !isClientModule(sources.get(file) ?? "")) continue;
        const inBrowser = cleanerIn(fullWalks.walks.get(file));
        if (inBrowser) sent.push(`${chainWords(chain)}\n    ${chainWords(inBrowser)}`);
      }
    }
    assert.deepEqual(sent, [], "these pages, which anybody can open signed out, send the rich text cleaner to the browser");
  });

  test("the staff note and the email renderer take the sentence from the module of words, which imports nothing", () => {
    const words = sources.get(join(SRC, "lib", "html", "partTooLongWords.ts"));
    assert.doesNotMatch(words, /^\s*(?:import|export\s[^;]*\bfrom)\b/m);
    for (const file of ["components/blocks/PartTooLongNote.tsx", "emails/blocks/BlockRenderer.tsx"]) {
      assert.match(sources.get(join(SRC, ...file.split("/"))), /import \{ PART_TOO_LONG_TO_SHOW \} from "@\/lib\/html\/partTooLongWords";/, file);
    }
    assert.match(sources.get(join(SRC, "lib", "html", "richTextSave.ts")), /export \{ PART_TOO_LONG_TO_SHOW \} from "\.\/partTooLongWords";/);
  });
});

test("the guard's reading, on the shapes it is for", () => {
  // A client module that imports the save module for its sentence brings the cleaner with it.
  const note = join(SRC, "components", "blocks", "PartTooLongNote.tsx");
  assert.equal(brings.has(repoPath(note)), false, "the staff note brings nothing of the cleaner");
  const save = ownWalks.walks.get(join(SRC, "features", "events", "eventMutations.ts"));
  assert.deepEqual(cleanerIn(save).map((step) => repoPath(step)), [
    "src/features/events/eventMutations.ts",
    "src/lib/html/richTextSave.ts",
    "src/lib/html/cleanRichText.ts",
  ]);
  // The library is found by name as well as through the module.
  assert.deepEqual(cleanerIn({ reached: new Map(), packages: new Map([["sanitize-html", [CLEANER]]]) }), [CLEANER, "sanitize-html"]);
  assert.deepEqual(cleanerIn({ reached: new Map(), packages: new Map([["postcss/lib/parse", [CLEANER]]]) }), [CLEANER, "postcss/lib/parse"]);
  assert.equal(cleanerIn({ reached: new Map(), packages: new Map([["react", [CLEANER]]]) }), null);
  // The parser alone: the cleaner, its library or its other parser reached is found, and so is no parser at all.
  const at = join(SRC, "made.tsx");
  assert.deepEqual(parserOnlyProblems({ reached: new Map(), packages: new Map([["htmlparser2", [at]]]) }), []);
  assert.match(parserOnlyProblems({ reached: new Map([[CLEANER, [at, CLEANER]]]), packages: new Map([["htmlparser2", [at]]]) }).join(" "), /reaches the cleaner/);
  assert.match(parserOnlyProblems({ reached: new Map(), packages: new Map([["htmlparser2", [at]], ["sanitize-html", [at]]]) }).join(" "), /reaches sanitize-html/);
  assert.match(parserOnlyProblems({ reached: new Map(), packages: new Map([["postcss/lib/parse", [at]]]) }).join(" "), /reaches postcss/);
  assert.match(parserOnlyProblems({ reached: new Map(), packages: new Map([["react", [at]]]) }).join(" "), /does not reach the parser/);
  // A page in the signed-in area is not walked; the public ones and the root layout are.
  assert.equal(signedOutPages.some((file) => file.split(sep).includes("(app)")), false);
  assert.ok(signedOutPages.includes(join(SRC, "app", "events", "[id]", "calendar", "page.tsx")));
});
