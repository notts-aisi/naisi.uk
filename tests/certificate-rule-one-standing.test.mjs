/**
 * ONE PLACE DECIDES WHERE SOMEBODY STANDS AGAINST AN INTAKE'S CERTIFICATE
 * RULE (`src/lib/courses/certificateRule/`), and nothing decides it again.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held, by walking every file under `src`:
 *
 *  1. THE WORDS OF A STANDING ("On track", "At the limit", "Past the rule",
 *     "Meets the rule") are written in one file, `certificateRule/words.ts`:
 *     a page draws them from there, and never says them over counts of its
 *     own.
 *  2. WHO ASKS THE STANDING: every file that imports the standing's module is
 *     in a registry with a reason, both ways.
 *  3. WHO WORKS OUT THE SESSIONS NEEDED: every caller of `sessionsNeededOf`
 *     and `inPersonNeededOf` outside the model is in a registry with a
 *     reason, both ways; and no file that reads the rule works a share out
 *     again (`.percent` is read in the model alone).
 *  4. The standing asks `readingStateOf` for every piece and decides no
 *     piece's state itself: it names none of the facts a state is worked out
 *     from, and reads no clock.
 *  5. PRESENTING IS DECIDED IN `standingOf` ALONE: "not presented" is
 *     written in the words file alone and asked for (`notPresented`) by the
 *     standing alone; every file that reads the way a person presented
 *     (`.presented`, or `{ presented }` destructured) is in a registry with a
 *     reason, both ways; and the
 *     standing's "Meets the rule" asks it.
 *
 * Each with a red case.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const HOME = "lib/courses/certificateRule/";
const FILES = new Map([...walkSource(SRC)].map((file) => [relative(SRC, file).split(sep).join("/"), readFileSync(file, "utf8")]));

/** Each way a found set and a registry differ, in words. */
function differences(found, registry, what) {
  const problems = [];
  for (const path of found) if (!(path in registry)) problems.push(`${path} ${what} and is not in the registry`);
  for (const path of Object.keys(registry)) if (!found.includes(path)) problems.push(`${path} is in the registry and no longer ${what}`);
  for (const [path, why] of Object.entries(registry)) if (typeof why !== "string" || why.trim().length < 30) problems.push(`${path} has no reason`);
  return problems;
}

// ---------------------------------------------------------------------------
// 1. The words
// ---------------------------------------------------------------------------

const STATE_WORDS = ["On track", "At the limit", "Past the rule", "Meets the rule"];

/** The state words a file writes in a string of its code (never a comment). */
function stateWordsIn(source) {
  const literals = [];
  stripSource(source, { keepStrings: true, literals });
  return STATE_WORDS.filter((word) => literals.some((literal) => literal.includes(word)));
}

const WRITES_STATE_WORDS = {
  "lib/courses/certificateRule/words.ts": "the one home of the words of a standing and of what is short",
};

describe("1. the words of a standing are written in one file", () => {
  test("the tree", () => {
    const writing = [...FILES].filter(([, source]) => stateWordsIn(source).length > 0).map(([path]) => path).sort();
    assert.deepEqual(differences(writing, WRITES_STATE_WORDS, "writes the words of a standing"), []);
  });

  test("red: a page saying a state over counts of its own is found, a comment is not", () => {
    assert.deepEqual(stateWordsIn('const word = came + toCome < needed ? "Past the rule" : "On track";'), ["On track", "Past the rule"]);
    assert.deepEqual(stateWordsIn("const word = `At the limit`;"), ["At the limit"]);
    assert.deepEqual(stateWordsIn("// says At the limit when they need every session left\nconst a = 1;"), []);
  });
});

// ---------------------------------------------------------------------------
// 2 and 3. Who asks the standing, and who works out the sessions needed
// ---------------------------------------------------------------------------

/** Whether a file imports the standing's module. */
function importsStanding(path, source) {
  const code = stripSource(source, { keepStrings: true });
  if (path.startsWith(HOME)) return /from\s+["']\.\/standing["']/.test(code);
  return /from\s+["'][^"']*certificateRule\/standing["']/.test(code);
}

/** Whether a file's code calls one of the two numbers of the rule. */
function callsNeeded(source) {
  return /\b(?:sessionsNeededOf|inPersonNeededOf)\(/.test(stripSource(source));
}

/** Whether a file that reads the rule reads a share's percent itself. */
function worksShareOut(path, source) {
  const code = stripSource(source, { keepStrings: true });
  const readsRule = path.startsWith(HOME) || /from\s+["'][^"']*certificateRule\//.test(code);
  return readsRule && /\.percent\b/.test(stripSource(source));
}

const ASKS_STANDING = {
  "lib/courses/certificateRule/read.ts": "the one reader of where people stand: reads the run's records once and asks the standing for each person",
};

const WORKS_OUT_NEEDED = {
  "lib/courses/certificateRule/standing.ts": "where somebody stands: the sessions needed and in person, of the taught sessions the rule said",
  "lib/courses/certificateRule/write.ts": "the one writer: the sentence is built over the sessions needed as a number, at the save",
};

describe("2. who asks the standing", () => {
  test("the tree", () => {
    const asking = [...FILES].filter(([path, source]) => path !== `${HOME}standing.ts` && importsStanding(path, source)).map(([path]) => path).sort();
    assert.deepEqual(differences(asking, ASKS_STANDING, "asks the standing"), []);
  });

  test("red: a page importing the standing unregistered, and a registered file that stopped, are found", () => {
    assert.equal(importsStanding("features/somewhere/Stray.tsx", 'import { standingOf } from "@/lib/courses/certificateRule/standing";'), true);
    assert.equal(importsStanding("lib/courses/certificateRule/other.ts", 'import { standingOf } from "./standing";'), true);
    assert.equal(importsStanding("lib/applications/status/x.ts", 'import { standingOf } from "./standing";'), false, "another module of the same name is not this one");
    assert.deepEqual(differences(["features/somewhere/Stray.tsx"], {}, "asks the standing"), ["features/somewhere/Stray.tsx asks the standing and is not in the registry"]);
    assert.deepEqual(differences([], ASKS_STANDING, "asks the standing"), [`${Object.keys(ASKS_STANDING)[0]} is in the registry and no longer asks the standing`]);
  });
});

describe("3. who works out the sessions needed, and the share worked out once", () => {
  test("the tree: the callers", () => {
    const calling = [...FILES].filter(([path, source]) => path !== `${HOME}model.ts` && callsNeeded(source)).map(([path]) => path).sort();
    assert.deepEqual(differences(calling, WORKS_OUT_NEEDED, "works out the sessions needed"), []);
  });

  test("the tree: nothing that reads the rule works a share out again", () => {
    const again = [...FILES].filter(([path, source]) => path !== `${HOME}model.ts` && worksShareOut(path, source)).map(([path]) => path);
    assert.deepEqual(again, []);
  });

  test("red: a second caller, and a share worked out again, are found", () => {
    assert.equal(callsNeeded("const n = sessionsNeededOf(rule, taught);"), true);
    assert.equal(callsNeeded("// sessionsNeededOf(rule, taught) says it\nconst n = 1;"), false);
    assert.equal(worksShareOut("features/somewhere/Card.tsx", 'import type { IntakeRule } from "@/lib/courses/certificateRule/model";\nconst n = Math.ceil(rule.sessions.percent * t / 100);'), true);
    assert.equal(worksShareOut("features/progress/Bar.tsx", "const width = progress.percent;"), false, "a file that reads no rule may have a percent of its own");
  });
});

// ---------------------------------------------------------------------------
// 4. The standing asks the piece's state
// ---------------------------------------------------------------------------

/** What is wrong with the standing's own code, as sentences. */
function standingProblems(source) {
  const code = stripSource(source);
  const problems = [];
  if (!/\breadingStateOf\(/.test(code)) problems.push("it does not ask readingStateOf");
  for (const fact of ["handedInAt", "firstHandedInAt", "savedAt", "askedAt", "dueAt"]) {
    if (new RegExp(`\\b${fact}\\b`).test(code)) problems.push(`it reads ${fact} itself`);
  }
  if (/\.mark\b/.test(code)) problems.push("it reads the team's mark itself");
  if (/new Date\(|Date\.now\(/.test(code)) problems.push("it reads a clock");
  return problems;
}

describe("4. the standing asks readingStateOf and decides no piece's state itself", () => {
  test("the standing's own code", () => {
    assert.deepEqual(standingProblems(FILES.get(`${HOME}standing.ts`)), []);
  });

  test("red: a standing deciding a piece from its facts, or reading the clock, is found", () => {
    assert.deepEqual(standingProblems("const counts = facts.piece.handedInAt !== null && !facts.piece.mark;"), [
      "it does not ask readingStateOf",
      "it reads handedInAt itself",
      "it reads the team's mark itself",
    ]);
    assert.deepEqual(standingProblems("const state = readingStateOf(p, a); const now = new Date();"), ["it reads a clock"]);
  });
});

// ---------------------------------------------------------------------------
// 5. Presenting is decided in standingOf alone
// ---------------------------------------------------------------------------

/** Whether a file writes "not presented" in a string of its code. */
function saysNotPresented(source) {
  const literals = [];
  stripSource(source, { keepStrings: true, literals });
  return literals.some((literal) => /not presented/i.test(literal));
}

/** Whether a file's code asks for "not presented" (hands `notPresented` to the words). */
const asksNotPresented = (source) => /\bnotPresented\b/.test(stripSource(source));

/** Whether a file destructures the way somebody presented (`const { presented } = standing.presenting`, a parameter `{ presented }`). Only a file that says it at all is parsed. */
function destructuresPresented(source, path = "module.ts") {
  if (!/\bpresented\b/.test(source)) return false;
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) && (node.propertyName ?? node.name).getText(tree) === "presented") found = true;
    else ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

/** Whether a file's code reads the way somebody presented: `.presented`, or destructured. */
const readsPresented = (source, path) => /\.presented\b/.test(stripSource(source)) || destructuresPresented(source, path);

const ASKS_NOT_PRESENTED = {
  "lib/courses/certificateRule/standing.ts": "where somebody stands: at the end, with presenting on and nothing recorded, they are short, not presented",
};

const READS_PRESENTED = {
  "lib/courses/certificateRule/presenting.ts": "the record's normaliser and the lead's body: what is stored and what a lead sends, read as one of the four ways",
  "lib/courses/certificateRule/presentingWrite.ts": "the writers answer the way recorded beside the way chosen, never a line of why, and decide no standing",
  "lib/courses/certificateRule/read.ts": "the readers hand the standing the way chosen and the way recorded from each record, and decide nothing from them",
  "lib/courses/certificateRule/standing.ts": "the one place presenting is decided: met at the end only with a way recorded",
};

describe("5. presenting is decided in standingOf alone", () => {
  test("the tree: not presented is written in the words file alone and asked for by the standing alone", () => {
    assert.deepEqual([...FILES].filter(([, source]) => saysNotPresented(source)).map(([path]) => path), [`${HOME}words.ts`]);
    const asking = [...FILES].filter(([path, source]) => path !== `${HOME}words.ts` && asksNotPresented(source)).map(([path]) => path).sort();
    assert.deepEqual(differences(asking, ASKS_NOT_PRESENTED, "asks for not presented"), []);
  });

  test("the tree: every reader of the way somebody presented is registered, both ways", () => {
    const reading = [...FILES].filter(([path, source]) => readsPresented(source, path)).map(([path]) => path).sort();
    assert.deepEqual(differences(reading, READS_PRESENTED, "reads the way somebody presented"), []);
  });

  test("the standing's Meets the rule asks for a record that they presented", () => {
    const code = stripSource(FILES.get(`${HOME}standing.ts`));
    assert.match(code, /const notPresented = presenting !== null && presenting\.presented === null;/);
    assert.match(code, /const met = [^;]*&& !notPresented;/);
  });

  test("red: a page saying not presented, or deciding it, and a new reader of the way, are found", () => {
    assert.equal(saysNotPresented('const part = record.presented ? "" : "Not presented";'), true);
    assert.equal(saysNotPresented("// not presented, in a comment\nconst a = 1;"), false);
    assert.equal(asksNotPresented("shortWords({ ...facts, notPresented: true });"), true);
    assert.equal(readsPresented("const met = standing.presenting.presented !== null;"), true);
    assert.equal(readsPresented("const { presented } = standing.presenting ?? {}; const met = presented !== null;"), true, "destructured");
    assert.equal(readsPresented("export function Row({ presenting: { presented } }) { return presented ? 1 : 0; }", "features/somewhere/Row.tsx"), true, "destructured in a parameter");
    assert.equal(readsPresented("const { presented: way } = record;"), true, "destructured under another name");
    assert.equal(readsPresented('const part = { presented: "recorded" };'), false, "a way written, not read");
    assert.deepEqual(differences(["features/somewhere/Row.tsx"], READS_PRESENTED, "reads the way somebody presented").slice(0, 1), ["features/somewhere/Row.tsx reads the way somebody presented and is not in the registry"]);
  });
});
