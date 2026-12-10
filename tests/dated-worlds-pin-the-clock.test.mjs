/**
 * A SUITE BUILT ON A DATED WORLD PINS THE CLOCK (run via `npm test`).
 *
 * `tests/lib/hubAttendanceWorld.mjs` describes one course run on fixed days:
 * its third week is Tue 17 Nov 2026 and its last session is Tue 8 Dec 2026.
 * A good many other test worlds are built on it. The pages and routes those
 * worlds drive ask the time themselves, so a suite that does not pin the
 * clock is asking about whatever day it happens to run on. It passes while
 * the real date sits inside the run and fails, with nothing changed, the day
 * after the run's last session: that happened on 10 Dec 2026 to the one
 * suite that had no pin.
 *
 * So: every test file that imports that world, or any module under
 * `tests/lib` built on it, must have `Date` mocked (`mock.timers.enable` with
 * `apis: ["Date"]`), in the file itself or in a `tests/lib` module it imports.
 * A suite that takes only a helper from such a module and draws nothing dated
 * is listed below with its reason, and the list is checked both ways.
 *
 * The check reads the files; it does not run them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = dirname(fileURLToPath(import.meta.url));
const LIB = join(TESTS, "lib");

/** The world whose days are fixed. Everything built on it inherits them. */
const ROOT = "hubAttendanceWorld.mjs";

/** Suites on a dated world that need no pin, each with why. */
const NEEDS_NO_PIN = {
  "course-facilitator-guide-markdown.test.mjs":
    "takes only the guide's module loader from its world; it renders Markdown, draws no run and asks no route the time",
};

const PIN = /mock\.timers\.enable\(\s*\{[^}]*apis:\s*\[[^\]]*"Date"/;
const libFiles = readdirSync(LIB).filter((name) => name.endsWith(".mjs"));
const libSource = Object.fromEntries(libFiles.map((name) => [name, readFileSync(join(LIB, name), "utf8")]));
const importsOf = (source, prefix) => [...source.matchAll(new RegExp(`from\\s+"${prefix}([A-Za-z0-9_.-]+\\.mjs)"`, "g"))].map((m) => m[1]);

/** Every module under tests/lib built, directly or through another, on the dated world. */
function datedModules() {
  const dated = new Set([ROOT]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const name of libFiles) {
      if (!dated.has(name) && importsOf(libSource[name], "\\./").some((dep) => dated.has(dep))) {
        dated.add(name);
        grew = true;
      }
    }
  }
  return dated;
}

/** Whether a tests/lib module, or one it imports, mocks Date itself. */
function libPins(name, seen = new Set()) {
  if (seen.has(name) || !(name in libSource)) return false;
  seen.add(name);
  return PIN.test(libSource[name]) || importsOf(libSource[name], "\\./").some((dep) => libPins(dep, seen));
}

const dated = datedModules();
const suites = readdirSync(TESTS).filter((name) => name.endsWith(".test.mjs"));
const onADatedWorld = suites.filter((name) => importsOf(readFileSync(join(TESTS, name), "utf8"), "\\./lib/").some((dep) => dated.has(dep)));
const pinned = (name) => {
  const source = readFileSync(join(TESTS, name), "utf8");
  return PIN.test(source) || importsOf(source, "\\./lib/").some((dep) => libPins(dep));
};

test("the dated world still fixes its days, and the worlds built on it are found", () => {
  assert.match(libSource[ROOT] ?? "", /export const NOW = new Date\("/, `tests/lib/${ROOT} no longer exports a fixed NOW`);
  assert.ok(dated.size >= 10, `only ${dated.size} modules were found on the dated world: the import pattern has stopped matching`);
  assert.ok(onADatedWorld.length >= 100, `only ${onADatedWorld.length} suites were found on the dated worlds: the import pattern has stopped matching`);
});

test("every suite built on a dated world has the clock pinned", () => {
  const unpinned = onADatedWorld.filter((name) => !pinned(name) && !(name in NEEDS_NO_PIN));
  assert.deepEqual(
    unpinned,
    [],
    `these suites draw a dated world on today's date: ${unpinned.join(", ")}. Add mock.timers.enable({ apis: ["Date"], now: NOW }) before the world is made.`,
  );
});

test("the list of suites that need no pin is true both ways", () => {
  for (const [name, why] of Object.entries(NEEDS_NO_PIN)) {
    assert.ok(why.trim().length > 20, `${name} needs a written reason`);
    assert.ok(onADatedWorld.includes(name), `${name} is listed as needing no pin and is not on a dated world any more: take it off the list`);
    assert.ok(!pinned(name), `${name} is listed as needing no pin and now has one: take it off the list`);
  }
});
