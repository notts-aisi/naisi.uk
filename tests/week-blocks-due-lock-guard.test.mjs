/**
 * EVERY WRITER OF A WEEK'S BLOCKS ASKS THE ONE CHECK OF A SENT ANSWER'S DUE
 * (`dueLockedChanges` in `src/lib/courses/weekBlocks/settle.ts`): once
 * anybody has sent a written answer, the rule it is due by, its own due or
 * its section's, stays as it is, whichever save would change it.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The guard walks every file under `src/` with the compiler's own parser and
 * finds each one that WRITES A WEEK'S DOCUMENT: it reaches a week (a run's
 * week or a group's own copy by its reference, `runWeekRef`, `groupWeekRef`,
 * `weekDocRef`, `collection("weeks")`; the one copy of a week's fields,
 * `templateWeekFields` and `weekBlocksField`; or the one save of a run's
 * week, `saveWeekBlocks`) and writes (`set`, `update` or `create` through a
 * transaction or a batch, or with the fields written out, or
 * `saveWeekBlocks`). Each such file either calls `dueLockedChanges` and is
 * listed in ASKS, or is listed in EXEMPT with why nothing sent can have its
 * rule changed by it. Both lists are held both ways: an entry that no longer
 * names such a file, an asking file that is not listed, an exempt file that
 * asks, and a call of the check from a file that writes no week, each fail.
 * A file it cannot parse fails too, rather than being skipped.
 *
 * What each asking route does with the answer is pinned by its own suite
 * (named beside it below).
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
const rel = (file) => relative(ROOT, file).split(sep).join("/");

/** The routes that save a week's blocks from somebody's edit, each asking the check before it writes, and the suite that pins it. */
const ASKS = {
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/blocks/route.ts":
    "The paste of a run's week: Save refuses inside its transaction, Read it says so first. Pinned by tests/course-hub-section-due-and-placement.test.mjs.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/blocks/[blockId]/route.ts":
    "The in-place edit of one block of a run's week. Pinned by tests/course-hub-section-due-and-placement.test.mjs and tests/course-week-edit-routes.test.mjs.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/history/[saveId]/restore/route.ts":
    "A restore of an earlier version of a run's week. Pinned by tests/course-hub-section-due-and-placement.test.mjs.",
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/blocks/route.ts":
    "The paste of a group's own copy of a week, counting the group's own people's sent answers. Pinned by tests/course-hub-section-due-and-placement.test.mjs.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/save/route.ts":
    "The week editor's Save of a whole run's week, asked of the week as it would be stored (settled), before its question; the stored week inside the save must still carry the mark it was asked of. Pinned by tests/course-week-save.test.mjs.",
  "src/lib/courses/weekEdit/startFrom.ts":
    "Start from another term: an empty week it fills has no answer to have been sent, and a week with something in it that it replaces is asked, before its question and refused alone, against the people who sent each answer of that week; the stored week inside the save must still carry the mark it was asked of. Pinned by tests/week-editor-start-from-replace.test.mjs.",
};

/** The files that write a week's document and need not ask, each with why no sent answer's rule can change through it. */
const EXEMPT = {
  "src/lib/courses/weekEdit/save.ts":
    "The one transaction every save of a run's week goes through: it writes what its caller's build returns, and every caller asks before it writes (the run's paste, the in-place edit, the restore and the week editor's Save, in ASKS).",
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/fork/route.ts":
    "Makes a group's own copy of the run's week with its blocks unchanged (`templateWeekFields`), and never over a copy that exists (`create`): every answer's rule is the one it was sent against.",
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/route.ts":
    "Changes a group's own copy's older fields (materials, exercises, checklist, questions, guide), never its blocks.",
  "src/app/api/courses/runs/[runId]/clone-weeks/route.ts":
    "Copies another run's weeks into weeks this run lacks, and replaces a week only while nobody has started the run (`runStarted`, counted in the same transaction): nobody can have sent an answer.",
  "src/app/api/courses/runs/[runId]/apply-template/route.ts":
    "Writes a saved version's weeks into empty weeks (`fillEmptyWeeks`), or replaces them only while no member has recorded any work on the run (counted in the same transaction): nobody can have sent an answer.",
  "src/lib/courses/weeksTab/fill.ts":
    "Writes a saved version's weeks only into weeks that are empty and that no group has its own copy of: an empty week has no written answer to have been sent.",
  "src/app/api/courses/runs/[runId]/normalise-weeks/route.ts":
    "Moves a week to the address its number names with its blocks unchanged (`weekBlocksField`): every answer's rule is the one it was sent against.",
  "src/lib/courses/weekPlanEdit/write.ts":
    "One step of a run's week plan: moves a week's whole document to another address with its blocks unchanged, or removes a page that holds no more than its title and settings.",
  "src/app/api/courses/[courseId]/templates/route.ts":
    "Saves a frozen snapshot of a run's weeks as a course's template (`courseTemplates/{id}/weeks`): nobody answers a template.",
  "src/app/api/courses/[courseId]/page/generate-themes/route.ts": "Reads a run's or a template's weeks to write a course page's themes, never a week.",
  "src/app/api/courses/groups/[groupId]/attendance/route.ts": "Reads a run's and a group's weeks to write a session's register, never a week.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/owner/route.ts": "Writes who owns a week, never its blocks.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/published/route.ts": "Takes a week back from being published, never its blocks.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/ready/route.ts": "Marks a week ready (which publishes it) or not, never its blocks.",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/settings/route.ts":
    "Writes a week's settings, and the blocks as stored only into the week's history; never the week's blocks.",
  "src/lib/firestore/courseDeletion.ts": "Destroys a course's or a run's documents, weeks among them, and writes no week.",
};

const WEEK_REFERENCES = new Set(["runWeekRef", "groupWeekRef", "weekDocRef", "templateWeekFields", "weekBlocksField", "saveWeekBlocks"]);
const WRITERS = new Set(["tx", "t", "transaction", "batch", "bulk", "writer"]);
const CHECK = "dueLockedChanges";
const CHECK_HOME = "src/lib/courses/weekBlocks/settle.ts";

/** What a file does, read by the parser: whether it reaches a week, writes a document, and calls the check. */
function scan(file) {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  if (source.parseDiagnostics?.length) throw new Error(`${rel(file)} does not parse: the guard cannot read it.`);
  const found = { reachesWeek: false, writes: false, asks: false };
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee)) {
        if (WEEK_REFERENCES.has(callee.text)) found.reachesWeek = true;
        if (callee.text === "saveWeekBlocks") found.writes = true;
        if (callee.text === CHECK) found.asks = true;
      } else if (ts.isPropertyAccessExpression(callee)) {
        const name = callee.name.text;
        const first = node.arguments[0];
        if (name === "collection" && first && ts.isStringLiteralLike(first) && first.text === "weeks") found.reachesWeek = true;
        if (name === "set" || name === "update" || name === "create") {
          const receiver = callee.expression;
          if ((ts.isIdentifier(receiver) && WRITERS.has(receiver.text)) || (first && ts.isObjectLiteralExpression(first))) found.writes = true;
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const files = [...walkSource(SRC)].map((file) => ({ path: rel(file), ...scan(file) }));
const writers = files.filter((file) => file.reachesWeek && file.writes);
const writerPaths = new Set(writers.map((file) => file.path));

describe("every writer of a week's blocks asks the one check of a sent answer's due", () => {
  test("the walk finds the writers it must: the routes that save from an edit, and the copies", () => {
    for (const path of Object.keys(ASKS)) assert.ok(writerPaths.has(path), `${path}: not found as a writer of a week`);
    assert.ok(writers.length >= Object.keys(ASKS).length + 4, `only ${writers.length} writers found: the walk has gone blind`);
  });

  test("every writer of a week's document asks the check, or is exempt with its reason", () => {
    const unclassified = writers.filter((file) => !file.asks && !(file.path in EXEMPT)).map((file) => file.path);
    assert.deepEqual(
      unclassified,
      [],
      `These write a week's document without asking \`${CHECK}\`: ask it before writing (and list the file in ASKS), or list it in EXEMPT with why no sent answer's rule can change.`,
    );
  });

  test("every file that asks is listed in ASKS, and every entry asks and still writes a week", () => {
    const asking = writers.filter((file) => file.asks).map((file) => file.path).sort();
    assert.deepEqual(asking, Object.keys(ASKS).sort(), "ASKS and the files that ask differ");
    for (const [path, reason] of Object.entries(ASKS)) assert.ok(reason.length > 20, `${path}: say what it is and which suite pins it`);
  });

  test("every exemption still names a writer of a week that does not ask, with a reason", () => {
    for (const [path, reason] of Object.entries(EXEMPT)) {
      assert.ok(writerPaths.has(path), `${path}: no longer writes a week's document (or is gone): take it out of EXEMPT`);
      assert.ok(!writers.find((file) => file.path === path)?.asks, `${path}: asks the check now: move it to ASKS`);
      assert.ok(reason.length > 20, `${path}: say why it need not ask`);
    }
  });

  test("the check is called only where a week is written, and lives in one place", () => {
    const stray = files.filter((file) => file.asks && !writerPaths.has(file.path) && file.path !== CHECK_HOME).map((file) => file.path);
    assert.deepEqual(stray, [], "a call of the check from a file that writes no week counts for nothing");
    const defined = files.filter((file) => readFileSync(join(ROOT, file.path), "utf8").includes(`export function ${CHECK}(`)).map((file) => file.path);
    assert.deepEqual(defined, [CHECK_HOME]);
  });
});
