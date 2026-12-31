/**
 * EVERY READER OF A WEEK'S SAVE KIND READS `copied` AS IT READS `editor`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * A week's history keeps one record per save, each with how it came
 * (`WeekSaveKind` in `src/lib/courses/weekEdit/history.ts`). A save of the
 * whole week from the week editor is `editor`; an empty week filled from
 * another term of the course, or from a saved set ("Start from another term"),
 * is `copied`, which every reader reads exactly as it reads `editor`: the week
 * as a whole, saved by somebody, that can be told about and restored. A reader
 * that names one and not the other would treat a filled week as something
 * else (the history's own reader once read every kind it did not know as an
 * in-place edit, whose notice names one block).
 *
 * The guard walks every file under `src/` that names what carries a save's
 * kind (the history's types and readers, the editor's history rows, the one
 * save), and reads with the compiler's own parser every place it asks a kind:
 * a comparison of `kind` (or `something.kind`) with a kind's word, a `case`
 * of a switch on one, a list of two or more kinds, and an object two or more
 * of whose keys are kinds' words (a map read by a kind). Each such file is in
 * `READERS` with what it asks, both ways. A reader that names `editor` and not
 * `copied`, or `copied` and not `editor`, fails. A file it cannot parse fails
 * too, rather than being skipped.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const HISTORY = "src/lib/courses/weekEdit/history.ts";
const rel = (file) => relative(ROOT, file).split(sep).join("/");

/** The files that ask a save's kind, each with what it asks and how it reads `copied`. */
const READERS = {
  "src/lib/courses/weekEdit/history.ts":
    "The history's one reader: the list of kinds it knows (`KINDS`), where a kind it does not know is read as an in-place edit; `copied` is listed beside `editor`, so a filled week's record reads as what it is.",
  "src/lib/courses/weekEdit/save.ts":
    "The one save of a week: only a paste is let write over a stored week its reader would leave items out of; every other kind, `editor` and `copied` alike, is refused there.",
  "src/lib/courses/weekEdit/notice.ts":
    "The notice about a change: only an in-place edit names the block it changed; every other kind, `editor` and `copied` alike, is told as the whole week updated.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/tell/route.ts":
    "Telling people about a save: only the week as found is not a save to tell about; `editor` and `copied` are told alike.",
  "src/features/applications/weeks/edit/HistoryView.tsx":
    "The week's History page: Tell people is offered on the newest save unless it is the week as found; `editor` and `copied` alike.",
};

/** Names that carry a save's kind: a file that names none of them reads no week's save. */
const CARRIERS = /\b(?:WeekSaveKind|WeekSaveDoc|WeekSaveWithBlocks|HistoryRow|readWeekSave\w*|listWeekSaves|historyRows|saveWeekBlocks|SaveInput)\b/;

/** The kinds, as the history's own type lists them. */
function saveKinds() {
  const text = readFileSync(join(ROOT, HISTORY), "utf8");
  const source = ts.createSourceFile(HISTORY, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let kinds = null;
  const visit = (node) => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === "WeekSaveKind" && ts.isUnionTypeNode(node.type)) {
      kinds = node.type.types.filter((each) => ts.isLiteralTypeNode(each) && ts.isStringLiteral(each.literal)).map((each) => each.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return kinds;
}

const KINDS = saveKinds();

/** Whether an expression is `kind` or `something.kind`. */
const isKind = (node) => (ts.isIdentifier(node) && node.text === "kind") || (ts.isPropertyAccessExpression(node) && node.name.text === "kind");
const kindWord = (node) => (ts.isStringLiteralLike(node) && KINDS.includes(node.text) ? node.text : null);
/** A property's key, written bare or quoted, when it is a kind's word. */
const keyWord = (name) => ((ts.isIdentifier(name) || ts.isStringLiteral(name)) && KINDS.includes(name.text) ? name.text : null);

/** Every kind a source asks, by the parser: comparisons, cases and lists. Null when it names none. */
export function kindsAsked(text, name = "file.ts") {
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  if (source.parseDiagnostics?.length) throw new Error(`${name} does not parse: the guard cannot read it.`);
  const named = new Set();
  const visit = (node) => {
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      const compares = [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(op);
      if (compares) {
        const word = (isKind(node.left) && kindWord(node.right)) || (isKind(node.right) && kindWord(node.left));
        if (word) named.add(word);
      }
    }
    if (ts.isSwitchStatement(node) && isKind(node.expression)) {
      for (const clause of node.caseBlock.clauses) {
        if (ts.isCaseClause(clause) && kindWord(clause.expression)) named.add(kindWord(clause.expression));
      }
    }
    if (ts.isArrayLiteralExpression(node)) {
      const words = node.elements.map(kindWord);
      if (words.length >= 2 && words.every(Boolean)) for (const word of words) named.add(word);
    }
    // An object keyed by kinds (`{ editor: "…", paste: "…" }[save.kind]`): two or more of its keys a kind's word.
    if (ts.isObjectLiteralExpression(node)) {
      const words = node.properties.map((property) => (property.name ? keyWord(property.name) : null)).filter(Boolean);
      if (words.length >= 2) for (const word of words) named.add(word);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return named.size > 0 ? named : null;
}

/** A reader that names one of the two and not the other. */
const unpaired = (named) => named.has("editor") !== named.has("copied");

const readers = new Map();
for (const file of walkSource(SRC)) {
  const text = readFileSync(file, "utf8");
  if (!CARRIERS.test(text)) continue;
  const named = kindsAsked(text, file);
  if (named) readers.set(rel(file), named);
}

describe("every reader of a week's save kind reads `copied` as it reads `editor`", () => {
  test("the history lists both kinds, and the walk finds the readers it must", () => {
    assert.ok(Array.isArray(KINDS) && KINDS.includes("editor") && KINDS.includes("copied"), `the kinds read from ${HISTORY}: ${JSON.stringify(KINDS)}`);
    for (const path of Object.keys(READERS)) assert.ok(readers.has(path), `${path}: not found asking a save's kind (or gone): take it off READERS`);
    assert.ok(readers.size >= 5, `only ${readers.size} readers found: the walk has gone blind`);
  });

  test("every file that asks a save's kind is listed, with what it asks", () => {
    assert.deepEqual([...readers.keys()].sort(), Object.keys(READERS).sort(), "READERS and the files that ask a save's kind differ: list a new reader with how it reads `copied`");
    for (const [path, why] of Object.entries(READERS)) assert.ok(why.length > 40, `${path}: say what it asks and how it reads \`copied\``);
  });

  test("no reader names `editor` without `copied`, or `copied` without `editor`", () => {
    const wrong = [...readers].filter(([, named]) => unpaired(named)).map(([path, named]) => `${path}: names ${[...named].join(", ")}`);
    assert.deepEqual(wrong, [], "a reader that tells `editor` apart must tell `copied` the same way");
  });

  test("red case: a comparison, a case or a list that names `editor` and not `copied` is found", () => {
    for (const source of [
      'export function letter(save: WeekSaveDoc) { if (save.kind === "editor") return "a"; return "b"; }',
      'export function letter(kind: string) { switch (kind) { case "editor": return "a"; case "paste": return "b"; } return "c"; }',
      'export const WHOLE = ["paste", "restore", "editor"];',
      'export const own = (row: HistoryRow) => "copied" !== row.kind;',
      'export const letter = (save: WeekSaveDoc) => ({ editor: "the whole week", paste: "a paste" })[save.kind];',
      'export const LINES: Record<WeekSaveKind, string> = { "found": "a", "edit": "b", "copied": "c" };',
    ]) {
      const named = kindsAsked(source);
      assert.ok(named && unpaired(named), source);
    }
    // And one that names both, or neither, passes.
    assert.equal(unpaired(kindsAsked('export const WHOLE = ["editor", "copied"];')), false);
    assert.equal(unpaired(kindsAsked('export const LINES = { editor: "a", copied: "a", paste: "b" };')), false);
    assert.equal(kindsAsked('export const kind = "editor";'), null, "a write of a kind asks nothing");
    assert.equal(kindsAsked('export const one = { editor: true, other: 1 };'), null, "one key a kind's word is not an object keyed by kinds");
  });
});
