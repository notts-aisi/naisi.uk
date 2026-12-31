/**
 * THE NOTE ON A LINE OF AN INTAKE'S REGISTER HAS ONE SET OF READERS, held by
 * the tree.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * A note on a line (`courseAttendance.lineNotes`) is about a named person and
 * is written by the people taking the register. It is read by the group's
 * facilitators, the person given THAT session (for its register alone), the
 * course's lead and admins (`readsLineNotesAt`, asked of the register's gate
 * for one session), and by nobody else: never the person it is about, their
 * group or a run's track lead by that alone. So
 * every file in `src` that names the map is listed here with why it may, and
 * a listed file that no longer names it fails too. The one door that hands
 * the notes to a reader is the register's GET, through the line module's
 * extras, which send the key to a reader of them alone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** Every file that may name the notes on lines, and why. */
const NAMING = new Map([
  ["lib/firestore/courseAttendance.ts", "the register document's own shape and reader"],
  ["lib/firestore/accountDeletion.ts", "takes a deleted person's notes out of every register, key by key"],
  ["lib/courses/registerAccess.ts", "the register's gate module, whose one predicate says who reads them for one session (readsLineNotesAt), in a comment naming the field"],
  ["lib/courses/registerLine/view.ts", "the register GET's extras: the notes on the rows, sent to a reader of them alone"],
  ["app/api/courses/groups/[groupId]/attendance/line/route.ts", "the one writer: a note on one line, by a reader of them alone"],
  ["features/courses/sessionRegister/model.ts", "the register's page: the notes the GET sent this reader, drawn on each line and sent back with an answer only from a note box"],
  ["lib/courses/registerCorrection/column.ts", "the column correction's move: the note on each moved line goes with it to the session it belongs to, and is sent to nobody"],
]);

function filesNaming(pattern) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name) && pattern.test(readFileSync(path, "utf8"))) out.push(relative(SRC, path).split("\\").join("/"));
    }
  };
  walk(SRC);
  return out.sort();
}

const read = (path) => readFileSync(join(SRC, path), "utf8");

test("every file that names the notes on lines is listed with why, and every listed file still does", () => {
  const naming = filesNaming(/\blineNotes\b|\bLINE_NOTES\b/);
  assert.deepEqual(naming.filter((path) => !NAMING.has(path)), [], "a new file names the notes on lines: say why it may, or read them through the register's GET");
  assert.deepEqual([...NAMING.keys()].filter((path) => !naming.includes(path)).sort(), [], "a listed file no longer names them");
  for (const [path, why] of NAMING) assert.ok(why.length > 20, `${path} has no reason`);
});

test("the notes go to their readers alone: the gate's one predicate, for one session, the GET hands it on, the extras send the key only to a reader, the writer asks it", () => {
  const gate = read("lib/courses/registerAccess.ts");
  // ONE predicate decides, per session: a role added later that must not
  // read or write these notes answers false here, and every door follows.
  assert.match(gate, /return standing\.isAdmin \|\| standing\.facilitates \|\| standing\.leadsProgramme \|\| standing\.givenSessions\.includes\(sessionKey\);/);
  assert.doesNotMatch(gate, /readsLineNotes:/, "no answer for every session at once on the gate");
  assert.match(read("app/api/courses/groups/[groupId]/attendance/route.ts"), /readsLineNotesAt: \(sessionKey\) => readsLineNotesAt\(gated, sessionKey\)/);
  const view = read("lib/courses/registerLine/view.ts");
  assert.match(view, /if \(input\.columns\.some\(\(column\) => input\.readsLineNotesAt\(column\.sessionKey\)\)\) \{\n {4}out\.lineNotes = \{\};/);
  assert.match(view, /const readsHere = input\.readsLineNotesAt\(key\);/);
  assert.match(view, /if \(out\.lineNotes && readsHere\) \{/, "each session's notes only to a reader of that session's");
  const writer = read("app/api/courses/groups/[groupId]/attendance/line/route.ts");
  assert.match(writer, /const writesNote = wanted\.kind === "lineNote" \|\| \(wanted\.kind === "line" && wanted\.note !== null\);/, "a note saved with an answer is a note written");
  assert.match(writer, /if \(writesNote && !readsLineNotesAt\(gated, session\.sessionKey\)\) \{/);
});

test("the one caller of the GET's extras, which hand the notes on, is the register's GET", () => {
  const callers = filesNaming(/\bregisterLineExtras\(/).filter((path) => path !== "lib/courses/registerLine/view.ts");
  assert.deepEqual(callers, ["app/api/courses/groups/[groupId]/attendance/route.ts"], "a second door to the notes on lines: route it through the GET");
  assert.equal([...read("app/api/courses/groups/[groupId]/attendance/route.ts").matchAll(/\bregisterLineExtras\(/g)].length, 1);
});

test("the older notes about named people keep their own readers, unchanged", () => {
  // `readsNotes` is the older notes' predicate, and the notes on lines never borrow it.
  const gate = read("lib/courses/registerAccess.ts");
  assert.equal([...gate.matchAll(/^ {4}readsNotes: isAdmin \|\| facilitates,$/gm)].length, 2);
  for (const path of ["lib/courses/registerLine/view.ts", "app/api/courses/groups/[groupId]/attendance/line/route.ts"]) {
    assert.doesNotMatch(read(path), /readsNotes\b/, `${path} reads the older notes' predicate`);
  }
});
