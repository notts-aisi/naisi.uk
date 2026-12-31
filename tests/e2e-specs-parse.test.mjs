/**
 * Every browser spec, and every helper the browser suites load, parses as a
 * module by Node's own parser (run under `npm test`: no browser, no network,
 * no credentials).
 *
 * WHY THIS EXISTS. A spec with a syntax error fails only when a browser run
 * loads it, and it fails the whole file there: not one step, every step in it,
 * after a build and the emulators have been started for it. Nothing before
 * that run reads these files as the runtime does:
 *
 *   - `npm test` never imports a spec (they are `.spec.mjs`, loaded only by
 *     the browser suites' runner), and much of the harness under
 *     `scripts/e2e/` is loaded only by a browser run too (some unit suites
 *     import a few of its modules, which this guard parses all the same);
 *   - the type checker never sees a `.mjs` file;
 *   - and LINT DOES NOT CATCH IT. The lint config spreads the TypeScript
 *     preset, whose base entry names no files, so its parser
 *     (`@typescript-eslint/parser`) reads every file, `.mjs` included. That
 *     parser accepts an `await` inside a function that is not async (it
 *     leaves that error to the type checker, which never reads `.mjs`), so a
 *     spec holding one lints clean and then cannot be loaded at all.
 *
 * So each file is handed to `node --check` as a module, the runtime's own
 * parser, exactly as the browser run will meet it. The red case below proves
 * the check fails on that very shape.
 *
 * WHAT IT CANNOT SEE. Anything past parsing: an import of a name a module
 * does not export, a locator that finds nothing. Those are the browser run's.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { E2E_SCRIPTS_DIR, EMULATOR_SPECS_DIR, SPECS_DIR, rel, walk } from "./lib/e2eFiles.mjs";

/**
 * Whether `source` parses as a module, by Node's own parser: `node --check`
 * reading it as a module from its input. Nothing is run. The answer is null
 * when it parses, else the parser's own message, with its line.
 */
function parseProblem(source) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--check", "--input-type=module"], { stdio: ["pipe", "ignore", "pipe"] });
    let said = "";
    child.stderr.on("data", (chunk) => {
      said += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) return resolve(null);
      // The parser's report: where, the line itself, the caret, then the error. The stack after it is Node's own.
      const lines = said.split("\n");
      const error = lines.find((line) => /^\w*Error\b/.test(line)) ?? `node --check exited ${code}`;
      resolve([lines[0], error].filter(Boolean).join(": ").slice(0, 300));
    });
    child.stdin.end(source);
  });
}

/** Every module a browser run loads that `npm test` does not: both spec folders and the browser harness. */
const FILES = [...walk(SPECS_DIR, [".mjs"]), ...walk(EMULATOR_SPECS_DIR, [".mjs"]), ...walk(E2E_SCRIPTS_DIR, [".mjs"])];

test("the walk finds the specs of both browser suites and their harness", () => {
  // A guard over an empty list passes while proving nothing.
  const names = FILES.map(rel);
  for (const [folder, at] of [["tests/e2e/", 10], ["tests/e2e-emulators/", 5], ["scripts/e2e/", 10]]) {
    const found = names.filter((name) => name.startsWith(folder)).length;
    assert.ok(found >= at, `${folder}: found ${found} modules, expected at least ${at}; the walk is not reading it`);
  }
  assert.ok(names.includes("tests/e2e-emulators/editor.spec.mjs"), "the emulator suite's editor spec is read");
});

test("every browser spec and harness module parses as a module", async () => {
  const problems = [];
  // A few at a time: each check is a short-lived Node process.
  const queue = [...FILES];
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const problem = await parseProblem(readFileSync(file, "utf8"));
      if (problem) problems.push(`${rel(file)}: ${problem}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  assert.deepEqual(
    problems.sort(),
    [],
    `\nThese would fail to load in a browser run (lint passes them; see this file's header):\n${problems.join("\n")}\n`,
  );
});

test("red: the check fails on an await inside a function that is not async, which lint passes", async () => {
  const broken = ["const page = { wait: async () => 1 };", "export const step = () => {", "  const got = [await page.wait()];", "  return got;", "};", ""].join("\n");
  const problem = await parseProblem(broken);
  assert.ok(problem, "an await in a function that is not async must not parse");
  assert.match(problem, /SyntaxError/);
  assert.match(problem, /:3\b/, `the report names the line: ${problem}`);
  // The same lines with the function made async parse, and so does an await at the top of a module.
  assert.equal(await parseProblem(broken.replace("export const step = () =>", "export const step = async () =>")), null);
  assert.equal(await parseProblem("const page = { wait: async () => 1 };\nexport const got = await page.wait();\n"), null);
});

test("red: the check fails on a module that is not a module's syntax at all", async () => {
  assert.match((await parseProblem("export const a = ;\n")) ?? "", /SyntaxError/);
  assert.match((await parseProblem("const twice = 1;\nconst twice = 2;\n")) ?? "", /SyntaxError/);
});
