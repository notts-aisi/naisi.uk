/**
 * "SEE IT AS" CANNOT WRITE, BY CONSTRUCTION.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The class this guards
 *
 * "See it as" draws a course's week pages, Start here and the Glossary for a
 * reader who is nobody (a participant, a facilitator, a co-facilitator or
 * somebody with a place and no group yet), for an admin or the course's lead,
 * with the member's own components. Typing, ticking, sending and finishing
 * work there, held in the page: nothing may reach a route or the database,
 * and no person's answers may be read for it. Three ways that could quietly
 * stop being true:
 *
 *  1. A CARD THAT WRITES FOR ITSELF. Every write a member's week page makes
 *     goes through one interface (`src/features/courses/memberWrites.tsx`),
 *     and the functions behind it live in the modules listed below, reached
 *     only through the live provider (`memberWritesLive.tsx`). A card that
 *     sends a request of its own, or a new card the "See it as" pages draw
 *     that does, puts a write in reach of a page that must have none.
 *  2. A "SEE IT AS" PAGE THAT REACHES THE LIVE WRITES, through any import at
 *     any depth: the walk below fails on the live provider and on every
 *     listed write module, wherever it is met, with the chain that met it.
 *  3. A SESSION CHANGE: signing in as somebody, a cookie or a view-as marker.
 *     The staff member stays signed in as themselves.
 *
 * ## What it walks
 *
 * Every module the "See it as" pages reach (`src/app/(app)/see-as/**`, and
 * the client modules they draw), through value imports, at any depth
 * (`tests/lib/clientGraph.mjs`, the walk the client and server boundary guard
 * shares). Of those, every module that runs in the browser (a `"use client"`
 * module and everything it imports) is read for a request or a database
 * write: `fetch(`, `sendBeacon`, `XMLHttpRequest`, a write from
 * `firebase/firestore` (`setDoc`, `updateDoc`, `addDoc`, `deleteDoc`,
 * `writeBatch`, `runTransaction`) or a `<form action=`. The pages and their
 * own modules are read for a server action as well. A specifier the walk
 * cannot resolve fails, never passes quietly.
 *
 * The registry is checked both ways: every listed write module must still
 * write (a listed file that no longer matches fails), and the live provider
 * must draw its writes from exactly the listed modules.
 *
 * No real person's answers: `src/lib/courses/seeItAs/` reads the run, its
 * course, its weeks and its groups, and imports none of the per-person stores
 * listed in `PER_PERSON` below (each with what it holds).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SRC, isClientModule, repoPath, walkEachFrom, walkModulesFrom } from "./lib/clientGraph.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const LIVE_PROVIDER = "src/features/courses/memberWritesLive.tsx";
const SEAM = "src/features/courses/memberWrites.tsx";

/**
 * WHERE A MEMBER'S WEEK PAGE'S WRITES LIVE: each module the live provider
 * draws a write from, with what it writes. None of them is reachable from a
 * "See it as" page.
 */
const WRITE_MODULES = {
  "src/features/courses/weekBlocks/boxWrites.ts":
    "a reflection box, a fill-in box, a task's link and short answer and its Finish, and a link box, each through its route",
  "src/features/courses/weekBlocks/answerWrites.ts": "the written answer, saved as it is typed, and its Send, through their routes",
  "src/features/courses/weekBlocks/predictionsWrites.ts": "the sealed predictions card's answers, and sealing or opening it, through its route",
  "src/features/courses/packsAndCases/picksWrites.ts": "a pack picked or a talk marked ready, through the one route that writes a person's own record",
  "src/features/courses/progressMutations.ts": "the stars and the private note under a reading, the one client write on a person's own row",
  "src/features/courses/weekly/sharedNotesWrites.ts": "a note shared with a group, added or deleted through the shared notes routes",
};

/**
 * THE PER-PERSON STORES `src/lib/courses/seeItAs/` NEVER IMPORTS, by module,
 * each with what it holds. "See it as" reads the run, its course, its weeks
 * and its groups; a reader with no account has none of these.
 */
const PER_PERSON = {
  "src/lib/firestore/courseExercises.ts": "a person's reflections, fill-in boxes, tasks, link boxes and written answers",
  "src/lib/firestore/courseProgress.ts": "a person's ticks, ratings and private notes",
  "src/features/courses/progressMutations.ts": "the writer of a person's own ratings and notes",
  "src/lib/firestore/courseGroupSharedNotes.ts": "the notes a group's people share",
  "src/lib/courses/sharedNotes/readers.ts": "the reader of a group's shared notes, for a person",
  "src/lib/firestore/courseGroupNotes.ts": "a group's facilitators' notes about the people in it",
  "src/lib/firestore/courseAttendance.ts": "a group's registers: everybody's marks and the facilitators' notes",
  "src/lib/courses/ownAttendance.ts": "a person's own row out of their group's registers",
  "src/lib/firestore/coursePacksAndCases.ts": "a person's packs, cases and ready marks",
  "src/lib/courses/packsAndCases/readers.ts": "the reader of a person's own packs, cases and ready marks",
  "src/lib/firestore/coursePredictions.ts": "a person's sealed predictions",
  "src/lib/courses/predictions/own.ts": "the reader of a person's own predictions card",
  "src/lib/firestore/coursePairs.ts": "who a group's people are paired with",
  "src/lib/courses/pairs/readers.ts": "the reader of a person's own pairs",
  "src/lib/firestore/courseRequests.ts": "a person's requests: a visit to another group, a move",
  "src/lib/firestore/courseExcusedRequests.ts": "a person's word that they will miss a week",
  "src/lib/courses/certificates/record.ts": "a person's certificate",
  "src/lib/firestore/courseUpdates.ts": "the messages a run's people are sent",
  "src/lib/firestore/courseFeedback.ts": "the feedback on a person's work",
  "src/lib/courses/feedback/readers.ts": "the reader of the feedback on a person's own work",
  "src/lib/firestore/courseWeekWork.ts": "a person's stored weeks: when they pressed Submit",
  "src/lib/courses/weekWork/readers.ts": "the reader of a person's own stored weeks and everybody's counts",
  "src/lib/firestore/courseEnrolments.ts": "a person's seat on a run",
  "src/lib/surveys/waiting.ts": "the survey card waiting for a person, the before survey's among them",
  "src/lib/surveys/answer.ts": "a person's survey answers",
};

/** The overview route's pieces "See it as" builds its page from: each pure, none reads anybody. */
const OVERVIEW_PIECES_ALLOWED = new Set([
  "NO_OWN_WORK",
  "beforeGroupsPayloadOf",
  "displayNameOf",
  "groupCardsFor",
  "groupWithNoFacts",
  "thisWeekCourseOf",
  "weekEntryFacts",
  "weekIndexOf",
  "weekScheduleOf",
]);

const SEE_AS_TREE = join(SRC, "app", "(app)", "see-as");
const SEE_AS_FEATURE = join(SRC, "features", "courses", "seeItAs");
const SEE_AS_LIB = join(SRC, "lib", "courses", "seeItAs");

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full));
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out.sort();
}

/** A module's code with comments and string bodies gone: what a write is looked for in. */
const codeOf = (source) => stripSource(source, { keepStrings: false });
/** A module's code with its strings kept, for the imports it names. */
const importsOf = (source) => stripSource(source, { keepStrings: true });

/** Each kind of write, by what it looks like in code. */
const WRITES = [
  ["a request (fetch)", /\bfetch\s*\(/],
  ["a beacon", /\bsendBeacon\b/],
  ["a request (XMLHttpRequest)", /\bXMLHttpRequest\b/],
  ["a database write", /\b(?:setDoc|updateDoc|addDoc|deleteDoc|writeBatch|runTransaction)\s*\(/],
  ["a form posting to an action", /<form\b[^>]*\baction\s*=/],
];

function writesIn(source) {
  const code = codeOf(source);
  return WRITES.filter(([, pattern]) => pattern.test(code)).map(([kind]) => kind);
}

/**
 * The entries of the walk: the "See it as" pages and the modules of their own, the seam (whose store "See it
 * as" draws from), and the member's week page, which every "See it as" week page draws.
 */
const entries = [
  ...filesUnder(SEE_AS_TREE),
  ...filesUnder(SEE_AS_FEATURE),
  join(SRC, "features", "courses", "memberWrites.tsx"),
  join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"),
];

/** Everything the entries reach, and of that what runs in the browser. */
function seeAsGraph() {
  const { sources, unresolved, walks } = walkEachFrom(entries);
  const reached = new Map();
  for (const { reached: one } of walks.values()) for (const [file, chain] of one) if (!reached.has(file)) reached.set(file, chain);
  // In the browser: every client module reached, and everything it reaches in turn.
  const clientEntries = [...reached.keys()].filter((file) => isClientModule(sources.get(file) ?? ""));
  const client = walkModulesFrom(clientEntries);
  return { sources, unresolved: [...unresolved, ...client.unresolved], reached, client: client.reached };
}

describe("a \"See it as\" page reaches no write", () => {
  const graph = seeAsGraph();

  test("the walk is reading: it starts from the pages and the seam, and reaches the member's week page", () => {
    assert.ok(entries.length >= 1, "nothing to walk from");
    assert.ok(
      [...graph.client.keys()].map(repoPath).includes("src/features/courses/weekBlocks/BlockWeek.tsx"),
      "the walk does not reach the member's week page, which every \"See it as\" week page draws",
    );
    assert.ok(graph.client.size > 40, `only ${graph.client.size} modules reached: the walk is not reading`);
    assert.deepEqual(graph.unresolved, [], "a specifier the walk cannot resolve is a module it cannot read");
  });

  test("no module that runs in the browser makes a request or a database write", () => {
    const found = [];
    for (const [file, chain] of graph.client) {
      const kinds = writesIn(graph.sources.get(file) ?? "");
      if (kinds.length > 0) found.push(`${repoPath(file)} (${kinds.join(", ")}), reached by ${chain.map(repoPath).join(" > ")}`);
    }
    assert.deepEqual(found, [], "a \"See it as\" page reaches a write. Put it behind MemberWrites, in a module only the live provider imports.");
  });

  test("neither the live provider nor any module it writes through is reached, at any depth", () => {
    const forbidden = new Set([LIVE_PROVIDER, ...Object.keys(WRITE_MODULES)]);
    const met = [];
    for (const [file, chain] of [...graph.reached, ...graph.client]) {
      if (forbidden.has(repoPath(file))) met.push(`${repoPath(file)}, reached by ${chain.map(repoPath).join(" > ")}`);
    }
    assert.deepEqual([...new Set(met)], []);
  });

  test("the pages and their own modules define no server action", () => {
    for (const file of entries) {
      assert.doesNotMatch(importsOf(readFileSync(file, "utf8")), /["']use server["']/, `${repoPath(file)} defines a server action`);
    }
  });
});

describe("the writes live in one place, both ways", () => {
  const read = (path) => readFileSync(join(SRC, "..", path), "utf8");

  test("every listed module still writes, and says what", () => {
    for (const [file, why] of Object.entries(WRITE_MODULES)) {
      assert.ok(existsSync(join(SRC, "..", file)), `${file} is listed and does not exist`);
      assert.ok(writesIn(read(file)).length > 0, `${file} is listed as where a write lives and no longer writes: take it off the list`);
      assert.ok(why.length > 40, `${file} needs its reason`);
    }
  });

  test("the live provider draws its writes from exactly the listed modules", () => {
    const code = importsOf(read(LIVE_PROVIDER));
    const local = [...code.matchAll(/\bfrom\s*"(\.[^"]+)"/g)]
      .map(([, specifier]) => specifier)
      .filter((specifier) => specifier !== "./memberWrites")
      .map((specifier) => join("src/features/courses", specifier).split("\\").join("/"));
    const resolved = local.map((path) => [`${path}.ts`, `${path}.tsx`].find((candidate) => existsSync(join(SRC, "..", candidate))) ?? path).sort();
    assert.deepEqual(resolved, Object.keys(WRITE_MODULES).sort());
    assert.match(code, /keeps: true,/, "the live provider keeps what is written");
  });

  test("the seam itself imports no write, and \"See it as\" keeps nothing", () => {
    const code = importsOf(read(SEAM));
    assert.deepEqual(writesIn(read(SEAM)), []);
    for (const file of Object.keys(WRITE_MODULES)) {
      const name = file.split("/").pop().replace(/\.tsx?$/, "");
      // A type alone is erased; anything else would put the write in the page.
      for (const [, statement] of code.matchAll(new RegExp(`(import[^;]*from\\s*"[^"]*/${name}")`, "g"))) {
        assert.match(statement, /^import type\b/, `the seam takes a value from ${file}`);
      }
    }
    assert.match(code, /keeps: false,/, "\"See it as\" says it keeps nothing");
  });

  test("no session changes: nothing in \"See it as\" signs in, sets a cookie or marks a view-as session", () => {
    for (const file of [...filesUnder(SEE_AS_TREE), ...filesUnder(SEE_AS_FEATURE), ...filesUnder(SEE_AS_LIB)]) {
      const code = importsOf(readFileSync(file, "utf8"));
      assert.doesNotMatch(
        code,
        /createCustomToken|signInWithCustomToken|signInWith|\bcookies\(\)\.set|cookies\(\)\.delete|__impersonator|setImpersonator|clearSessionCookie/,
        `${repoPath(file)} touches the session`,
      );
    }
  });
});

describe("no real person's answers: the see-as reader imports none of the per-person stores", () => {
  const files = filesUnder(SEE_AS_LIB);

  test("every listed store exists and says what it holds", () => {
    for (const [file, why] of Object.entries(PER_PERSON)) {
      assert.ok(existsSync(join(SRC, "..", file)), `${file} is listed and does not exist: list the module that holds it now`);
      assert.ok(why.length > 20, `${file} needs its reason`);
    }
  });

  test("no module of the see-as reader imports one, directly or through a module of its own", () => {
    const { walks, unresolved } = walkEachFrom(files, {
      // The reader's own modules are walked; any other module it imports is checked by name and not entered.
      stopAt: (file) => !file.startsWith(SEE_AS_LIB),
    });
    assert.deepEqual(unresolved, []);
    const met = [];
    for (const { reached } of walks.values()) {
      for (const [file, chain] of reached) if (PER_PERSON[repoPath(file)]) met.push(`${repoPath(file)} (${PER_PERSON[repoPath(file)]}), by ${chain.map(repoPath).join(" > ")}`);
    }
    assert.deepEqual([...new Set(met)], []);
  });

  test("what it takes from the overview route is its pure pieces, and never the route's own reads", () => {
    for (const file of files) {
      const code = importsOf(readFileSync(file, "utf8"));
      for (const [statement] of code.matchAll(/import\s+(?!type\b)\{[^}]*\}\s*from\s*"@\/app\/api\/courses\/runs\/\[runId\]\/overview\/route"/g)) {
        const names = statement
          .slice(statement.indexOf("{") + 1, statement.indexOf("}"))
          .split(",")
          .map((name) => name.trim())
          .filter((name) => name && !name.startsWith("type "));
        for (const name of names) assert.ok(OVERVIEW_PIECES_ALLOWED.has(name), `${repoPath(file)} takes ${name} from the overview route`);
      }
      assert.doesNotMatch(code, /\bGET\b\s*\(/, `${repoPath(file)} calls a route's handler`);
    }
  });
});
