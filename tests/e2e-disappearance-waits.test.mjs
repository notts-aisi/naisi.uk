/**
 * A browser spec waits for a row to GO by who or what the row is, never by
 * the words on it.
 *
 * WHY. Words on a row change with its state, and one change comes from the
 * press itself: a button reads "Letting it through…" the moment it is pressed,
 * before its request has reached the server. A wait for "the row that says
 * Let it into review" to go therefore ends at the press. The second waiting
 * spec waited that way and closed the admin's page straight after, so now and
 * then the close cancelled the let-through before the server took it, and the
 * lead was told the application was not there. A wait for the row itself to
 * go (the row naming the person, inside the block it sits in) ends only when
 * the page has heard the answer and read the list again.
 *
 * WHAT IT FORBIDS, with comments stripped first: in a statement that ends in
 * `.waitFor({ state: "detached" })` or `"hidden"`, a `hasText` that narrows by
 * fixed words (a string, a template, a regular expression or a words
 * constant). A `hasText` naming a person or a thing by its identity (a path
 * ending in `displayName`, `email`, `uid` or `name`) is how such a row is
 * found, and is allowed.
 *
 * WHAT IT CANNOT SEE: a locator built elsewhere and waited on through a
 * variable or a helper. A helper that narrows by words is the same mistake;
 * write it to narrow by identity.
 *
 * An exception needs an ALLOWED entry with a reason, and an entry that no
 * longer matches fails, because its reason has gone stale with it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC_DIRS = ["tests/e2e", "tests/e2e-emulators"];

/** `file` is repo-relative; `count` is how many offences the reason covers. */
const ALLOWED = [];

/** A wait for something to go: detached from the page, or hidden. */
const GONE = /\.waitFor\(\s*\{\s*state:\s*"(?:detached|hidden)"/g;
/** A `hasText` and the value it narrows by, up to the end of that option. */
const HAS_TEXT = /\bhasText:\s*([^,}]+)/g;
/** A value that names a row by who or what it is. */
const BY_IDENTITY = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\.(?:displayName|email|uid|name)$|^(?:displayName|email|uid|name)$/;

/** The code without its comments, its lines where they were, so a line number points at the file. */
function codeOf(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ""))
    .replace(/^[ \t]*\/\/.*$/gm, "")
    .replace(/(^|[^:\\])\/\/[^\n]*$/gm, "$1");
}

/** The statement a wait ends: its own line, and the lines above it that the chain continues from. */
function statementBefore(code, at) {
  const lines = code.slice(0, at).split("\n");
  const kept = [lines.pop()];
  // A line that starts with a dot (or is only the indent before `.waitFor`) continues the line above.
  while (lines.length > 0 && /^\s*(?:\.|$)/.test(kept[0])) kept.unshift(lines.pop());
  return kept.join("\n");
}

/** Every disappearance wait in `code`, with the fixed words any of them is narrowed by. */
function disappearanceWaits(code) {
  const found = [];
  for (const match of code.matchAll(GONE)) {
    const statement = statementBefore(code, match.index);
    const byWords = [...statement.matchAll(HAS_TEXT)].map((m) => m[1].trim()).filter((value) => !BY_IDENTITY.test(value));
    found.push({ line: code.slice(0, match.index).split("\n").length, byWords });
  }
  return found;
}

const specs = SPEC_DIRS.flatMap((dir) =>
  readdirSync(join(ROOT, dir))
    .filter((name) => name.endsWith(".spec.mjs"))
    .map((name) => `${dir}/${name}`),
);

test("the scanner finds a wait narrowed by a button's words, and passes one narrowed by who the row is", () => {
  const before = `await admin.locator("li", { hasText: who.displayName }).filter({ hasText: "Let it into review" }).waitFor({ state: "detached", timeout: WAIT });`;
  const after = `await page.getByRole("region", { name: R.WAITING_TITLE }).locator("li", { hasText: who.displayName }).waitFor({ state: "detached", timeout: WAIT });`;
  assert.deepEqual(disappearanceWaits(before), [{ line: 1, byWords: ['"Let it into review"'] }]);
  assert.deepEqual(disappearanceWaits(after), [{ line: 1, byWords: [] }]);
  assert.deepEqual(disappearanceWaits(`await rows.filter({ hasText: R.LET_THROUGH })\n  .first()\n  .waitFor({ state: "hidden" });`), [{ line: 3, byWords: ["R.LET_THROUGH"] }]);
  assert.deepEqual(disappearanceWaits(`await cardFor(page, who).waitFor({ state: "detached" });`), [{ line: 1, byWords: [] }]);
  assert.deepEqual(disappearanceWaits(`await row.filter({ hasText: /Waiting/ }).waitFor({ timeout: WAIT });`), [], "a wait for something to appear was read as one for it to go");
});

test("no browser spec waits for a row to go by the words on it", () => {
  assert.ok(specs.length > 10, "the specs were not found");
  let waits = 0;
  const seen = new Map();
  const offences = [];
  for (const file of specs) {
    for (const wait of disappearanceWaits(codeOf(readFileSync(join(ROOT, file), "utf8")))) {
      waits += 1;
      if (wait.byWords.length === 0) continue;
      seen.set(file, (seen.get(file) ?? 0) + 1);
      if (!ALLOWED.some((entry) => entry.file === file)) offences.push(`${file}:${wait.line} waits for a row to go by ${wait.byWords.join(" and ")}`);
    }
  }
  // Read as a count so the scan cannot pass by finding nothing.
  assert.ok(waits >= 20, `only ${waits} waits for something to go were found: the pattern has stopped matching`);
  assert.deepEqual(
    offences,
    [],
    "A wait for a row to go is narrowed by words the press itself can change. Narrow it by who or what the row is (a " +
      "name, an address, an id), inside the block it sits in, so it ends when the page has heard the answer and read again.",
  );
  for (const entry of ALLOWED) {
    assert.equal(seen.get(entry.file) ?? 0, entry.count, `ALLOWED covers ${entry.count} in ${entry.file}, which has ${seen.get(entry.file) ?? 0}`);
    assert.ok(typeof entry.reason === "string" && entry.reason.length > 40, `ALLOWED entry for ${entry.file} needs a reason a reader can check`);
  }
});
