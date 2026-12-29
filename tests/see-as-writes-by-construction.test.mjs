/**
 * "SEE IT AS" CANNOT WRITE, AND READS NOBODY, BY CONSTRUCTION.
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
 * and nothing of a real person may be read for it. Each way that could
 * quietly stop being true is a class, held here as a class, not as the one
 * shape a write had the day this was written:
 *
 *  1. ANYTHING IN THE BROWSER THAT CAN SEND OR READ. Every module a "See it
 *     as" page runs in the browser (each `"use client"` module it reaches,
 *     and everything that one imports, at any depth) is failed on: any import
 *     of the Firebase client (database, storage, sign-in) or of the Admin SDK,
 *     however it is named; the app's own client handle
 *     (`src/lib/firebase/client.ts`); the name `fetch` in any form
 *     (`fetch(`, `fetch.call`, `globalThis["fetch"]`), `XMLHttpRequest`,
 *     `sendBeacon`, `WebSocket` and `EventSource`; and a `<form action=`.
 *     Every module the pages reach, server or browser, is failed on carrying
 *     `"use server"`: a server action is a write any card could call.
 *  2. THE LIVE WRITES. Every write a member's week page makes goes through
 *     one interface (`src/features/courses/memberWrites.tsx`); the functions
 *     behind it live in the modules listed in `WRITE_MODULES`, reached only
 *     through the live provider (`memberWritesLive.tsx`), the one module
 *     allowed to write, which no "See it as" page reaches at any depth.
 *  3. A PERSON'S DATA, ON THE SERVER OR IN THE BROWSER. The "See it as" pages,
 *     `src/features/courses/seeItAs/` and `src/lib/courses/seeItAs/` are
 *     walked together, with everything they import, at any depth, but for the
 *     overview route (whose named pieces are pinned, `OVERVIEW_PIECES`) and
 *     the rules it asks whose other half reads a person (pinned,
 *     `PINNED_RULES`). Every import of a
 *     store listed in `PER_PERSON`, from any module anywhere below, fails,
 *     unless it is one of the `PURE_IMPORTS`: a named limit, id or pure
 *     function taken from a store's module by one named module, each with why
 *     it reads nobody.
 *  4. A SESSION CHANGE: signing in as somebody, a cookie or a view-as marker.
 *     The staff member stays signed in as themselves.
 *
 * Every registry here is checked both ways (a listed module that no longer
 * writes, a pure import or a pinned name nobody takes any more, fails), and a
 * specifier the walk cannot resolve fails rather than passes quietly.
 *
 * ## Its own self-test
 *
 * `RED_CASES` puts each way round a guard back, in memory, over the real tree
 * (`walkEachFrom`'s `overrides`), and holds that the guard finds it: a write
 * from the Firebase client imported under another name, a `"use server"`
 * module reached from a card, `fetch.call`, a live read as the signed-in
 * person, a person's store one import away from the payload and straight in a
 * page, the staff member's own seat read into the payload, and a stream
 * opened from a card.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SRC, isClientModule, repoPath, resolveSpecifier, stripComments, walkEachFrom } from "./lib/clientGraph.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const ROOT = join(SRC, "..");
const abs = (path) => join(ROOT, path);

const LIVE_PROVIDER = "src/features/courses/memberWritesLive.tsx";
const SEAM = "src/features/courses/memberWrites.tsx";
const OVERVIEW_ROUTE = "src/app/api/courses/runs/[runId]/overview/route.ts";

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

/** The app's own handles on the Firebase client: reaching one is reaching the database, storage or sign-in. */
const CLIENT_HANDLES = {
  "src/lib/firebase/client.ts": "the app's Firebase client: its database, its storage and its sign-in, as the signed-in person",
};

/** Packages no module in the browser may import, under any name: the Firebase client (database, storage, sign-in) and the Admin SDK. */
const SENDING_PACKAGES = /^(?:@?firebase|firebase-admin)(?:\/|$)/;

/** Each way a module in the browser can send or read, by what it looks like in code with its strings kept. */
const SENDS = [
  ["a request (the name fetch)", /\bfetch\b/],
  ["a request (XMLHttpRequest)", /\bXMLHttpRequest\b/],
  ["a beacon", /\bsendBeacon\b/],
  ["a socket", /\bWebSocket\b/],
  ["a stream from the server", /\bEventSource\b/],
  ["a form posting to an action", /<form\b[^>]*\baction\s*=/],
];

/** A server action, as its directive. */
const USE_SERVER = /["']use server["']/;

/**
 * THE PER-PERSON STORES, by module, each with what it holds. "See it as"
 * reads the run, its course, its weeks and its groups; a reader with no
 * account has none of these, and nothing of a real person is read for it.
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

/**
 * THE NAMES A MODULE TAKES FROM A STORE'S MODULE THAT READ NOBODY: a length
 * limit, the id a row would have, or a pure function of what it is handed,
 * by importer and store, each with why.
 * Any other import of a listed store, from any module the walk reaches,
 * fails; and every entry here must still be imported, with exactly these
 * names, or it is stale.
 */
const PURE_IMPORTS = {
  "src/features/courses/weekBlocks/ReflectStop.tsx -> src/lib/firestore/courseExercises.ts": {
    names: ["REFLECTION_MAX_CHARS"],
    why: "the most characters a reflection box takes, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/weekBlocks/FillInCard.tsx -> src/lib/firestore/courseExercises.ts": {
    names: ["FILL_IN_MAX_CHARS"],
    why: "the most characters a fill-in box takes, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/weekBlocks/TaskCard.tsx -> src/lib/firestore/courseExercises.ts": {
    names: ["TASK_ANSWER_MAX_CHARS"],
    why: "the most characters a task's short answer takes, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/weekBlocks/SourceCard.tsx -> src/lib/firestore/courseProgress.ts": {
    names: ["PROGRESS_LIMITS"],
    why: "the longest private note under a reading, a number the box counts down from; it reads nobody",
  },
  "src/features/courses/memberWrites.tsx -> src/lib/firestore/courseProgress.ts": {
    names: ["courseProgressId"],
    why: "the id a person's row of ticks would have, worked out from the run and the uid, so the page's own store lays a note over the tick it is under; it reads nobody",
  },
  "src/features/courses/weekly/GroupSharedNotes.tsx -> src/lib/firestore/courseGroupSharedNotes.ts": {
    names: ["COURSE_GROUP_SHARED_NOTE_LIMITS"],
    why: "the longest note shared with a group, a number the box counts down from; \"See it as\" never draws the notes",
  },
  "src/components/ui/StarRating.tsx -> src/lib/firestore/courseProgress.ts": {
    names: ["RATING_MAX", "RATING_MIN"],
    why: "the fewest and the most stars a reading takes, two numbers the stars are drawn from; they read nobody",
  },
  "src/lib/courses/handIns/model.ts -> src/lib/firestore/courseExercises.ts": {
    names: ["EXERCISE_LIMITS", "TASK_ANSWER_MAX_CHARS"],
    why: "the longest answer a box and a task take, numbers a hand-in's own limits are built from; they read nobody",
  },
  "src/lib/courses/weekCopy.ts -> src/lib/firestore/courseEnrolments.ts": {
    names: ["ownGroupForWeek"],
    why: "which group's copy of a week a seat reads, worked out from a seat handed to it; it reads no seat itself, and \"See it as\" hands it none",
  },
};

/**
 * THE RULES "SEE IT AS" ASKS THAT LIVE BESIDE A PERSON'S READS: modules whose
 * other half reads a person's seat or register row for the member pages,
 * of which "See it as" takes only the named functions, each of which reads
 * nobody but the signed-in staff member. The walk records each and does not
 * enter it; its importers in the walk, and the names each takes, are exactly
 * these, both ways.
 */
const PINNED_RULES = {
  "src/features/courses/runAccess.ts": {
    importers: {
      "src/features/courses/seeItAs/open.ts": ["getRunAccess", "getSessionUser"],
      "src/lib/courses/seeItAs/reader.ts": ["canLearnWith"],
    },
    why: "the member pages' gate: the signed-in staff member's own access, read only to choose where Back to my view goes and never drawn, and its pure rule of who may learn, asked of a reader who is nobody",
  },
  "src/lib/courses/weekOne/door.ts": {
    importers: { "src/lib/courses/seeItAs/reader.ts": ["weekOneDoorForAPlace"] },
    why: "week 1's door, asked for a place with every personal step skipped: it reads the run, its forms and its week 1, and nobody's seat or application",
  },
  "src/lib/applications/handover/run.ts": {
    importers: {
      "src/lib/courses/programmeLead.ts": ["listTermsForHub"],
      "src/lib/applications/handover/runProgramme.ts": ["listForms"],
      "src/lib/crests/runs.ts": ["listForms"],
    },
    why: "the application forms and the programmes on them, which say who leads the programme or intake naming a run, its name and its crest; its reader of one person's seat is not called",
  },
  "src/lib/courses/predictions/taker.ts": {
    importers: { "src/lib/courses/predictions/view.ts": ["cardOpenTo", "weekPublishedTo"] },
    why: "the sealed predictions card's own clock, asked of a taker handed in: it reads the run's week and the group's sessions; its other half, who has a card, reads the caller's own seat and is not called",
  },
  "src/lib/courses/registerAccess.ts": {
    importers: { "src/features/courses/guide/door.ts": ["displayNameOf"] },
    why: "a person's name as their user document gives it, a pure function the guide's door takes to name a group's facilitators; the module's readers of a seat and a register row are not called",
  },
};

/** The overview route's pieces "See it as" builds its page from: each pure, none reads anybody. */
const OVERVIEW_PIECES = new Set([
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

/** A module's code with comments gone and its strings kept: what a send or a directive is looked for in. */
const codeOf = (source) => stripComments(source);
/** A module's code with comments and string bodies gone. */
const bareCodeOf = (source) => stripSource(source, { keepStrings: false });

function sendsIn(source) {
  const code = codeOf(source);
  return SENDS.filter(([, pattern]) => pattern.test(code)).map(([kind]) => kind);
}

/** What the live provider's write modules do, read as before: a request, or a write from the Firebase client. */
function writesIn(source) {
  const code = bareCodeOf(source);
  const found = sendsIn(source);
  if (/\b(?:setDoc|updateDoc|addDoc|deleteDoc|writeBatch|runTransaction)\s*\(/.test(code)) found.push("a database write");
  return found;
}

/**
 * Every value import of a module: its specifier and the names it takes
 * ("default", "*" for a namespace, a re-export of everything, a dynamic or a
 * bare import). Type-only imports carry nothing and are left out, as the walk
 * leaves them out.
 */
function importsOf(source) {
  const clean = stripComments(source);
  const out = [];
  for (const [, statement, specifier] of clean.matchAll(/(?:^|\n)[ \t]*((?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["'])/g)) {
    if (/^(?:import|export)\s+type\b/.test(statement)) continue;
    const names = [];
    const open = statement.indexOf("{");
    const close = statement.lastIndexOf("}");
    const head = (open === -1 ? statement.slice(0, statement.lastIndexOf("from")) : statement.slice(0, open)).replace(/^(?:import|export)\s*/, "");
    if (/\*/.test(head)) names.push("*");
    else if (/^[A-Za-z_$][\w$]*/.test(head.trim())) names.push("default");
    if (open !== -1 && close > open) {
      for (const part of statement.slice(open + 1, close).split(",")) {
        const name = part.trim();
        if (!name || /^type\s/.test(name)) continue;
        names.push(name.split(/\s+as\s+/)[0].trim());
      }
    }
    if (names.length === 0) continue; // `import {} from`, or every name a type: erased
    out.push({ specifier, names });
  }
  for (const [, specifier] of clean.matchAll(/(?:^|\n)[ \t]*import\s*["']([^"']+)["']/g)) out.push({ specifier, names: ["*"] });
  for (const [, specifier] of clean.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push({ specifier, names: ["*"] });
  return out;
}

const merged = (walks) => {
  const reached = new Map();
  const packages = new Map();
  for (const { reached: one, packages: theirs } of walks.values()) {
    for (const [file, chain] of one) if (!reached.has(file)) reached.set(file, chain);
    for (const [specifier, chain] of theirs) if (!packages.has(specifier)) packages.set(specifier, chain);
  }
  return { reached, packages };
};

const chainWords = (chain) => chain.map(repoPath).join(" > ");

/** The entries the pages' graph starts from: the pages, their own modules, the seam and the member's week page. */
const PAGE_ENTRIES = () => [
  ...filesUnder(SEE_AS_TREE),
  ...filesUnder(SEE_AS_FEATURE),
  abs(SEAM),
  join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"),
];

/** Everything the pages reach, and of that what runs in the browser, with the packages each part imports. */
function pagesGraph(overrides = new Map()) {
  const entries = PAGE_ENTRIES();
  const all = walkEachFrom(entries, { overrides });
  const { reached, packages } = merged(all.walks);
  const clientEntries = [...reached.keys()].filter((file) => isClientModule(all.sources.get(file) ?? ""));
  const browser = walkEachFrom(clientEntries, { overrides });
  const client = merged(browser.walks);
  return {
    entries,
    sources: all.sources,
    unresolved: [...all.unresolved, ...browser.unresolved],
    reached,
    packages,
    client: client.reached,
    clientPackages: client.packages,
  };
}

/** What the browser half of the pages could send or read, each with the chain that reaches it. */
function browserFindings(graph) {
  const found = [];
  for (const [specifier, chain] of graph.clientPackages) {
    if (SENDING_PACKAGES.test(specifier)) found.push(`${specifier}, imported by ${chainWords(chain)}`);
  }
  for (const [file, chain] of graph.client) {
    const path = repoPath(file);
    if (CLIENT_HANDLES[path]) found.push(`${path} (${CLIENT_HANDLES[path]}), reached by ${chainWords(chain)}`);
    const kinds = sendsIn(graph.sources.get(file) ?? "");
    if (kinds.length > 0) found.push(`${path} (${kinds.join(", ")}), reached by ${chainWords(chain)}`);
  }
  return found;
}

/** Any module the pages reach, server or browser, that carries a server action. */
function serverActionFindings(graph) {
  const found = [];
  for (const [file, chain] of new Map([...graph.reached, ...graph.client])) {
    if (USE_SERVER.test(codeOf(graph.sources.get(file) ?? ""))) found.push(`${repoPath(file)} carries "use server", reached by ${chainWords(chain)}`);
  }
  return found;
}

/** The live provider and its write modules, wherever the pages meet them. */
function liveWriteFindings(graph) {
  const forbidden = new Set([LIVE_PROVIDER, ...Object.keys(WRITE_MODULES)]);
  const found = [];
  for (const [file, chain] of new Map([...graph.reached, ...graph.client])) {
    if (forbidden.has(repoPath(file))) found.push(`${repoPath(file)}, reached by ${chainWords(chain)}`);
  }
  return found;
}

/**
 * The pages, the feature and the reader walked together with everything they
 * import, the overview route and the pinned rules recorded and not
 * entered (their imports are pinned instead); then every import edge out of
 * every module reached, read for the names it takes.
 */
function personGraph(overrides = new Map()) {
  const entries = [...filesUnder(SEE_AS_TREE), ...filesUnder(SEE_AS_FEATURE), ...filesUnder(SEE_AS_LIB)];
  const stops = new Set([abs(OVERVIEW_ROUTE), ...Object.keys(PINNED_RULES).map(abs)]);
  const walked = walkEachFrom(entries, { overrides, stopAt: (file) => stops.has(file) });
  const { reached } = merged(walked.walks);
  const edges = [];
  const unresolved = [...walked.unresolved];
  for (const [file, chain] of reached) {
    if (stops.has(file)) continue;
    for (const { specifier, names } of importsOf(walked.sources.get(file) ?? "")) {
      if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
      if (/\.(css|scss|json|png|svg|md)$/i.test(specifier)) continue;
      const target = resolveSpecifier(specifier, file);
      if (!target) {
        unresolved.push(`${repoPath(file)} -> ${specifier}`);
        continue;
      }
      edges.push({ from: repoPath(file), to: repoPath(target), names, chain });
    }
  }
  return { entries, reached, edges, unresolved };
}

/** Every import of a person's store, of the overview route or of a pinned rule that is not pinned. */
function personFindings(graph) {
  const found = [];
  for (const edge of graph.edges) {
    const at = `${edge.from} takes ${edge.names.join(", ")} from ${edge.to}, reached by ${chainWords(edge.chain)}`;
    if (PER_PERSON[edge.to]) {
      const pure = PURE_IMPORTS[`${edge.from} -> ${edge.to}`];
      if (!pure || edge.names.some((name) => !pure.names.includes(name))) found.push(`${at} (${PER_PERSON[edge.to]})`);
    }
    if (PINNED_RULES[edge.to]) {
      const allowed = PINNED_RULES[edge.to].importers[edge.from];
      if (!allowed || edge.names.some((name) => !allowed.includes(name))) found.push(`${at} (a rule whose other half reads a person's seat or register: pinned)`);
    }
    if (edge.to === OVERVIEW_ROUTE && edge.names.some((name) => !OVERVIEW_PIECES.has(name))) found.push(`${at} (the overview route's own reads)`);
  }
  return found;
}

// ---------------------------------------------------------------------------
// The real tree
// ---------------------------------------------------------------------------

describe("a \"See it as\" page reaches nothing that sends or reads", () => {
  const graph = pagesGraph();

  test("the walk is reading: it starts from the pages and the seam, and reaches the member's week page", () => {
    assert.ok(graph.entries.length >= 1, "nothing to walk from");
    assert.ok(
      [...graph.client.keys()].map(repoPath).includes("src/features/courses/weekBlocks/BlockWeek.tsx"),
      "the walk does not reach the member's week page, which every \"See it as\" week page draws",
    );
    assert.ok(graph.client.size > 40, `only ${graph.client.size} modules reached in the browser: the walk is not reading`);
    assert.ok(graph.clientPackages.has("react"), "the browser half imports no package at all: the walk is not reading its packages");
    assert.deepEqual(graph.unresolved, [], "a specifier the walk cannot resolve is a module it cannot read");
  });

  test("nothing in the browser imports the Firebase client or the Admin SDK, reaches the app's client handle, or sends", () => {
    assert.deepEqual(
      browserFindings(graph),
      [],
      "a \"See it as\" page reaches something that can send or read. Put a write behind MemberWrites, in a module only the live provider imports.",
    );
  });

  test("no module the pages reach, server or browser, carries a server action", () => {
    assert.deepEqual(serverActionFindings(graph), []);
  });

  test("neither the live provider nor any module it writes through is reached, at any depth", () => {
    assert.deepEqual(liveWriteFindings(graph), []);
  });
});

describe("the writes live in one place, both ways", () => {
  const read = (path) => readFileSync(abs(path), "utf8");

  test("every listed module still writes, and says what", () => {
    for (const [file, why] of Object.entries(WRITE_MODULES)) {
      assert.ok(existsSync(abs(file)), `${file} is listed and does not exist`);
      const imports = importsOf(read(file)).map((each) => each.specifier);
      const writes = writesIn(read(file)).length > 0 || imports.some((specifier) => SENDING_PACKAGES.test(specifier) || specifier === "@/lib/firebase/client");
      assert.ok(writes, `${file} is listed as where a write lives and no longer writes: take it off the list`);
      assert.ok(why.length > 40, `${file} needs its reason`);
    }
  });

  test("every listed client handle exists, and the package rule names the Firebase client and the Admin SDK", () => {
    for (const [file, why] of Object.entries(CLIENT_HANDLES)) {
      assert.ok(existsSync(abs(file)), `${file} is listed and does not exist`);
      assert.ok(importsOf(read(file)).some((each) => SENDING_PACKAGES.test(each.specifier)), `${file} no longer imports the Firebase client`);
      assert.ok(why.length > 30, file);
    }
    for (const specifier of ["firebase/firestore", "firebase/storage", "firebase/auth", "firebase/app", "@firebase/firestore", "firebase-admin/firestore"]) {
      assert.match(specifier, SENDING_PACKAGES, specifier);
    }
    for (const specifier of ["react", "next/link", "marked"]) assert.doesNotMatch(specifier, SENDING_PACKAGES, specifier);
  });

  test("the live provider draws its writes from exactly the listed modules", () => {
    const code = stripSource(read(LIVE_PROVIDER), { keepStrings: true });
    const local = [...code.matchAll(/\bfrom\s*"(\.[^"]+)"/g)]
      .map(([, specifier]) => specifier)
      .filter((specifier) => specifier !== "./memberWrites")
      .map((specifier) => join("src/features/courses", specifier).split("\\").join("/"));
    const resolved = local.map((path) => [`${path}.ts`, `${path}.tsx`].find((candidate) => existsSync(abs(candidate))) ?? path).sort();
    assert.deepEqual(resolved, Object.keys(WRITE_MODULES).sort());
    assert.match(code, /keeps: true,/, "the live provider keeps what is written");
  });

  test("the seam itself imports no write, and \"See it as\" keeps nothing", () => {
    const code = stripSource(read(SEAM), { keepStrings: true });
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
      const code = stripSource(readFileSync(file, "utf8"), { keepStrings: true });
      assert.doesNotMatch(
        code,
        /createCustomToken|signInWith|\bcookies\(\)\.set|cookies\(\)\.delete|__impersonator|setImpersonator|clearSessionCookie/,
        `${repoPath(file)} touches the session`,
      );
    }
  });
});

describe("nothing of a real person: the pages, the feature and the reader import no person's store, at any depth", () => {
  const graph = personGraph();

  test("the walk is reading: it enters the pages, the member's week page and the reader, and resolves every import", () => {
    const paths = new Set([...graph.reached.keys()].map(repoPath));
    for (const path of ["src/features/courses/weekBlocks/BlockWeek.tsx", "src/lib/courses/seeItAs/payload.ts", OVERVIEW_ROUTE, ...Object.keys(PINNED_RULES)]) {
      assert.ok(paths.has(path), `the walk does not reach ${path}`);
    }
    assert.ok(graph.edges.length > 300, `only ${graph.edges.length} imports read: the walk is not reading`);
    assert.deepEqual(graph.unresolved, []);
  });

  test("every listed store exists and says what it holds", () => {
    for (const [file, why] of Object.entries(PER_PERSON)) {
      assert.ok(existsSync(abs(file)), `${file} is listed and does not exist: list the module that holds it now`);
      assert.ok(why.length > 20, `${file} needs its reason`);
    }
  });

  test("no module anywhere below imports a person's store, but for the listed pure names; the overview route and the pinned rules only as pinned", () => {
    assert.deepEqual(personFindings(graph), []);
  });

  test("every pure import, and every pinned name of a rule, is still taken, exactly: none is stale", () => {
    for (const [key, { names, why }] of Object.entries(PURE_IMPORTS)) {
      const [from, to] = key.split(" -> ");
      assert.ok(PER_PERSON[to], `${key}: ${to} is not a listed store`);
      assert.ok(why.length > 40, `${key} needs its reason`);
      const taken = graph.edges.filter((edge) => edge.from === from && edge.to === to).flatMap((edge) => edge.names);
      assert.deepEqual([...new Set(taken)].sort(), [...names].sort(), `${key}: the walk no longer takes exactly these names; mend or delete the entry`);
    }
    for (const [module, { importers, why }] of Object.entries(PINNED_RULES)) {
      assert.ok(why.length > 40, `${module} needs its reason`);
      for (const [from, names] of Object.entries(importers)) {
        const taken = graph.edges.filter((edge) => edge.from === from && edge.to === module).flatMap((edge) => edge.names);
        assert.deepEqual([...new Set(taken)].sort(), [...names].sort(), `${from}: no longer takes exactly these names from ${module}`);
      }
    }
    const pieces = graph.edges.filter((edge) => edge.to === OVERVIEW_ROUTE).flatMap((edge) => edge.names);
    assert.deepEqual([...new Set(pieces)].sort(), [...OVERVIEW_PIECES].sort(), "a pinned piece of the overview route is no longer taken");
  });
});

// ---------------------------------------------------------------------------
// The guards' own self-test: each way round them, put back in memory
// ---------------------------------------------------------------------------

const SOURCE_CARD = "src/features/courses/weekBlocks/SourceCard.tsx";
const withTop = (path, top) => readFileSync(abs(path), "utf8").replace(/^("use client";\n)?/, (directive) => `${directive}${top}\n`);
const withEnd = (path, top, end) => `${withTop(path, top)}\n${end}\n`;

/**
 * Each way round a guard, as the change that would bring it, and the guard
 * that must find it. Every case changes files that exist, in memory only.
 */
const RED_CASES = [
  {
    name: "a write from the Firebase client, imported under another name, in a card every week page draws",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, 'import { setDoc as keep } from "firebase/firestore";', "export const keepIt = (ref: never) => keep(ref, {});") },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /firebase\/firestore, imported by .*SourceCard\.tsx/,
  },
  {
    name: "a module carrying \"use server\", writing with the Admin SDK, reached from a card",
    files: {
      "src/lib/courses/weekWork/words.ts": `"use server";\nimport { getAdminDb } from "@/lib/firebase/admin";\nexport async function keepIt() { await getAdminDb()?.collection("courseProgress").doc("x").set({}); }\n${readFileSync(abs("src/lib/courses/weekWork/words.ts"), "utf8")}`,
    },
    finds: (overrides) => serverActionFindings(pagesGraph(overrides)),
    expect: /src\/lib\/courses\/weekWork\/words\.ts carries "use server"/,
  },
  {
    name: "fetch.call, the name fetch in another form, from a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const sendIt = () => globalThis.fetch.call(globalThis, "/api/courses/x", { method: "POST" });') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(a request \(the name fetch\)\)/,
  },
  {
    name: "a live read as the signed-in person: onSnapshot on the app's client database, from a card",
    files: {
      [SOURCE_CARD]: withEnd(
        SOURCE_CARD,
        'import { doc, onSnapshot } from "firebase/firestore";\nimport { getClientDb } from "@/lib/firebase/client";',
        'export const watchIt = () => onSnapshot(doc(getClientDb(), "courseProgress/x"), () => {});',
      ),
    },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /src\/lib\/firebase\/client\.ts \(the app's Firebase client/,
  },
  {
    name: "a person's store one import away: the payload taking who finished, which reads everybody's boxes",
    files: {
      "src/lib/courses/seeItAs/payload.ts": withEnd("src/lib/courses/seeItAs/payload.ts", 'import { whoFinished } from "@/lib/courses/finishing/whoFinished";', "export const finishedIt = whoFinished;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/finishing\/whoFinished\.ts takes .* from src\/lib\/firestore\/courseExercises\.ts/,
  },
  {
    name: "a person's store straight in a \"See it as\" page",
    files: {
      "src/app/(app)/see-as/[runId]/[role]/weeks/[n]/page.tsx": withEnd(
        "src/app/(app)/see-as/[runId]/[role]/weeks/[n]/page.tsx",
        'import { normalizeExerciseResponse } from "@/lib/firestore/courseExercises";',
        "export const readIt = normalizeExerciseResponse;",
      ),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /see-as\/\[runId\]\/\[role\]\/weeks\/\[n\]\/page\.tsx takes normalizeExerciseResponse from src\/lib\/firestore\/courseExercises\.ts/,
  },
  {
    name: "the staff member's own seat read into the payload, through the member pages' gate",
    files: {
      "src/lib/courses/seeItAs/payload.ts": withEnd("src/lib/courses/seeItAs/payload.ts", 'import { getRunAccess } from "@/features/courses/runAccess";', "export const ownSeat = getRunAccess;"),
    },
    finds: (overrides) => personFindings(personGraph(overrides)),
    expect: /src\/lib\/courses\/seeItAs\/payload\.ts takes getRunAccess from src\/features\/courses\/runAccess\.ts/,
  },
  {
    name: "a stream from the server opened from a card",
    files: { [SOURCE_CARD]: withEnd(SOURCE_CARD, "", 'export const listen = () => new EventSource("/api/courses/x");') },
    finds: (overrides) => browserFindings(pagesGraph(overrides)),
    expect: /SourceCard\.tsx \(a stream from the server\)/,
  },
];

describe("the guards' self-test: each way round them, put back in memory, is found", () => {
  for (const red of RED_CASES) {
    test(red.name, () => {
      const overrides = new Map(Object.entries(red.files).map(([path, text]) => [abs(path), text]));
      for (const path of overrides.keys()) assert.ok(existsSync(path), `${repoPath(path)}: a red case changes a file that exists`);
      const found = red.finds(overrides);
      assert.ok(
        found.some((line) => red.expect.test(line)),
        `the guard passed what it exists to fail:\n${found.join("\n") || "(nothing found)"}`,
      );
    });
  }

  test("with nothing put back, every guard the cases use finds nothing", () => {
    const pages = pagesGraph();
    assert.deepEqual([...browserFindings(pages), ...serverActionFindings(pages), ...liveWriteFindings(pages), ...personFindings(personGraph())], []);
  });
});
