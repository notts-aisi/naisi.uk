/**
 * ONE READER OF A WEEK'S THIS WEEK. Every count, list, due day and time of a
 * week written as blocks asks `src/lib/courses/weekBlocks/thisWeekRows.ts`,
 * which reads an author's own This week table where a week has one and works
 * This week out from the sections where it has none. A reader that reads the
 * stored table for itself counts a week in sections as nothing, which is the
 * class of fault that one function exists to close: the emails, the
 * reminders, the programme page, Home and every staff count all did that
 * before it.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The guard walks every `.ts` and `.tsx` under `src` for a read of the STORED
 * table: its type names, a test of a block's type against "thisWeek" (`===`,
 * `!==`, or a `case`), and a call of the functions that hand the table or a
 * row's needs out of it (`thisWeekOf`, `weekThisWeek`, `taskNeeds`, the
 * reader's `weekTasks`). A file that matches must be in `READS_THE_TABLE`,
 * with why it may; checked both ways, so an entry whose file no longer reads
 * the table fails too. What the walk cannot resolve it reports rather than
 * passes: one of those functions imported under another name, or a module
 * that hands them on wholesale (`export *`).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** A read of the stored table, in any of the ways one is written. */
const READS = [
  /\b(?:ThisWeekBlock|ThisWeekRow|ThisWeekTask|ThisWeekNone|ThisWeekOptional)\b/,
  /\btype\s*[!=]==\s*["']thisWeek["']/,
  /\bcase\s+["']thisWeek["']/,
  /\b(?:thisWeekOf|weekThisWeek|taskNeeds|weekTasks)\s*\(/,
];

/** What the walk cannot follow: one of the table's functions under another name, or everything handed on at once. */
const UNRESOLVED = [
  /\b(?:thisWeekOf|weekThisWeek|taskNeeds|weekTasks)\s+as\s+\w+/,
  /export\s+\*\s+from\s+["'][^"']*weekBlocks\/(?:model|progress|reader)["']/,
];

/** Every file under `src` that may read the stored table, and why. Paths are relative to `src`. */
const READS_THE_TABLE = new Map([
  ["lib/courses/weekBlocks/thisWeekRows.ts", "the one function: it reads an author's own table and works This week out from the sections where there is none"],
  ["lib/courses/weekBlocks/model.ts", "the definitions of the table's types, and the stored week's reading and checking of the block itself"],
  ["lib/courses/weekBlocks/progress.ts", "the definition of what one row of an author's table needs (`taskNeeds`) and of a row's subject for its short line"],
  ["lib/courses/weekBlocks/sections.ts", "`drawnInSections`, which decides the shape by whether a table exists, and the case study at the top of a week counted as a row covering it"],
  ["lib/courses/weekBlocks/reader.ts", "the definitions of `weekThisWeek` and `weekTasks`, which nothing outside this list calls"],
  ["lib/courses/weekBlocks/markdownRead.ts", "the paste's reader of a This week table out of Markdown"],
  ["lib/courses/weekBlocks/markdownWrite.ts", "Copy as Markdown, which writes an author's own table back out as written"],
  ["lib/courses/weekBlocks/merge.ts", "the paste working out what each row of a pasted table covers, and keeping the block's id"],
  ["lib/courses/weekBlocks/found.ts", "the paste report's line for This week: a table found, worked out from the sections, or not in the Markdown"],
  ["lib/courses/weekEdit/compare.ts", "the history comparison of two versions of a week, which says when an author's table changed"],
  ["lib/courses/weekEdit/model.ts", "the in-place edit, which keeps an author's table as it is and follows a changed answer's range into its line (`followRange`)"],
  [
    "lib/courses/weekEdit/saveWeek.ts",
    "the week editor's Save, which follows an id it gives anew into what an author's own table's rows cover (`followRenamed`), as the paste's merge does; whether a week carries its own table it asks `weekShape`",
  ],
  ["features/applications/weeks/edit/WeekBlockView.tsx", "the lead's read-only view of one block, which draws an author's table as it is stored"],
  ["features/courses/weekBlocks/BlockWeek.tsx", "the week page drawing an author's own table row by row (`ThisWeekBox`); its counts ask the one function"],
  ["lib/applications/intakes/home/load.ts", "a different function of the same name: its own `thisWeekOf` is the staff home's sessions this week, not a week's table"],
  [
    "lib/courses/weekEditor/moves.ts",
    "the week editor's moves, which take what an author's own table's rows cover off a block taken out on the page, and put it back with the block, so the week stays one the model accepts; it reads nothing else of the table",
  ],
  [
    "lib/courses/weekEditor/copy.ts",
    "a block copied to another week: when the copy is an author's own table, what its rows cover is kept only where the other week holds it, so the copy points at nothing of this week; it reads nothing else of the table",
  ],
  [
    "lib/courses/weekEditor/bringInFit.ts",
    "a document brought into a week: a This week table the document made is left out by its kind alone, because the week works its own out from its sections; it reads nothing of the table",
  ],
]);

const relOf = (file) => relative(SRC, file).split(sep).join("/");

test("every file that reads the stored This week table is listed, with why", () => {
  const unlisted = [];
  const matched = new Set();
  for (const file of walkSource(SRC)) {
    const text = readFileSync(file, "utf8");
    if (!READS.some((pattern) => pattern.test(text))) continue;
    const rel = relOf(file);
    matched.add(rel);
    if (!READS_THE_TABLE.has(rel)) unlisted.push(rel);
  }
  assert.deepEqual(
    unlisted,
    [],
    "these read the stored This week for themselves: ask `thisWeekRows`, `weekTaskNeeds` or `weekTimeOf` in " +
      "src/lib/courses/weekBlocks/thisWeekRows.ts instead, or list the file here with why it reads the table itself",
  );
  // Both ways: an entry whose file is gone, or no longer reads the table, is a stale entry.
  for (const rel of READS_THE_TABLE.keys()) {
    assert.ok(existsSync(join(SRC, rel)), `listed and not there: ${rel}`);
    assert.ok(matched.has(rel), `listed and no longer reads the table: ${rel}`);
  }
});

test("nothing hands the table's readers on under another name, or wholesale, where the walk cannot follow", () => {
  const unresolved = [];
  for (const file of walkSource(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const pattern of UNRESOLVED) {
      const found = pattern.exec(text);
      if (found) unresolved.push(`${relOf(file)}: ${found[0]}`);
    }
  }
  assert.deepEqual(unresolved, [], "the walk cannot tell what these read: import the functions by their own names");
});

test("every reason is written, and no table-only list of a week's needs is left for a reader to call", () => {
  for (const [rel, why] of READS_THE_TABLE) assert.ok(why.trim().length > 20, `no reason given for ${rel}`);
  // The one list of a week's needs is the one function's; the table-only one it replaced is gone.
  const definitions = [];
  for (const file of walkSource(SRC)) {
    if (/export function weekTaskNeeds\b/.test(readFileSync(file, "utf8"))) definitions.push(relOf(file));
  }
  assert.deepEqual(definitions, ["lib/courses/weekBlocks/thisWeekRows.ts"]);
});
