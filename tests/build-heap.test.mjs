/**
 * EVERY PLACE THAT TYPE-CHECKS OR BUILDS THE TREE ASKS FOR THE MEMORY IT
 * NEEDS, FROM ONE NUMBER.
 *
 * ## The failure this exists for
 *
 * `tsc --noEmit` and the type check inside `next build` each hold the whole
 * tree's types in one Node process. A CI runner gives a Node process about
 * 2 GB of heap unless told otherwise, and in December 2026 the tree reached
 * it: the type check on `dev` ended "JavaScript heap out of memory", and so
 * did a build inside the browser suite, each on a commit whose own pull
 * request had passed. Nothing about either change was wrong, and nothing in
 * the repository said how much memory a type check needs, so the next place
 * to start one would have failed the same way.
 *
 * ## What this holds
 *
 * - The number lives in `scripts/lib/buildHeap.mjs` and nowhere else.
 * - Every workflow step that type-checks or builds sets `NODE_OPTIONS` to
 *   that heap ON THE STEP (a workflow cannot import a module, so the test
 *   holds the written number to the module's).
 * - Every script that starts `next build` passes its environment through
 *   `withBuildHeap()`, and the list of those scripts is checked both ways.
 *
 * ## What it cannot see
 *
 * A build started by something outside this repository (the hosting
 * platform's own build of a pushed commit), and a type check started through
 * a package script this test does not know the name of: `STARTERS` below is
 * the list of words it looks for, and a new way to type-check or build has to
 * be added there.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_HEAP_FLAG, BUILD_HEAP_MB, withBuildHeap } from "../scripts/lib/buildHeap.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS = join(REPO_ROOT, ".github", "workflows");
const SCRIPTS = join(REPO_ROOT, "scripts");

/** What a workflow step's `run:` says when it type-checks or builds the tree. */
const STARTERS = [/\btsc\b/, /\bnext build\b/, /\bnpm run build\b/];

/** The scripts that start `next build`, each with why. Checked both ways. */
const BUILDERS = new Map([
  ["scripts/e2e/run.mjs", "the browser suite's local mode builds the site before it starts the server"],
  ["scripts/run-e2e-emulators.mjs", "the emulator browser suite builds the site against the emulators"],
]);

const repoPath = (file) => relative(REPO_ROOT, file).split(sep).join("/");

function filesUnder(dir, keep, out = []) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) {
      if (name !== "node_modules") filesUnder(file, keep, out);
    } else if (keep(name)) out.push(file);
  }
  return out;
}

/**
 * The steps of a workflow, as blocks of its text. A step starts at a list item
 * whose first key is one a step can open with, and runs until the next line
 * indented no deeper than its dash.
 */
function stepsOf(text) {
  const lines = text.split("\n");
  const steps = [];
  for (let i = 0; i < lines.length; i += 1) {
    const opened = /^(\s*)- (?:name|run|uses|id|if|env|with):/.exec(lines[i]);
    if (!opened) continue;
    const indent = opened[1].length;
    const block = [lines[i]];
    for (let j = i + 1; j < lines.length; j += 1) {
      const line = lines[j];
      if (line.trim() !== "" && /^\s*/.exec(line)[0].length <= indent) break;
      block.push(line);
    }
    steps.push({ at: i + 1, text: block.join("\n") });
  }
  return steps;
}

/** The text a step runs: its `run:` value, on one line or as a block. */
function runOf(step) {
  const lines = step.split("\n");
  const at = lines.findIndex((line) => /^\s*(?:- )?run:/.test(line));
  if (at === -1) return "";
  const indent = /^\s*(?:- )?/.exec(lines[at])[0].length;
  const out = [lines[at].replace(/^\s*(?:- )?run:\s*[|>]?-?\s*/, "")];
  for (let j = at + 1; j < lines.length; j += 1) {
    if (lines[j].trim() !== "" && /^\s*/.exec(lines[j])[0].length <= indent) break;
    out.push(lines[j]);
  }
  // A comment inside a script names things it does not run.
  return out.map((line) => line.replace(/(^|\s)#.*$/, "")).join("\n");
}

/** What is wrong with a workflow's text, one line a finding. */
function workflowFindings(name, text) {
  const findings = [];
  for (const step of stepsOf(text)) {
    const runs = runOf(step.text);
    if (!STARTERS.some((starter) => starter.test(runs))) continue;
    const heap = /^\s*NODE_OPTIONS:\s*["']?([^"'\n#]*)/m.exec(step.text);
    if (!heap) {
      findings.push(`${name}:${step.at} type-checks or builds and sets no NODE_OPTIONS on the step`);
    } else if (!heap[1].trim().split(/\s+/).includes(BUILD_HEAP_FLAG)) {
      findings.push(`${name}:${step.at} sets NODE_OPTIONS to "${heap[1].trim()}", which is not ${BUILD_HEAP_FLAG}`);
    }
  }
  return findings;
}

/** A script's `next build` starts that do not take their environment through the heap. */
function buildStartsWithoutHeap(source) {
  const bare = [];
  const start = /\[\s*["']build["']\s*\]/g;
  for (let found = start.exec(source); found; found = start.exec(source)) {
    // The options object of the same call: from the start to the call's close.
    const rest = source.slice(found.index, found.index + 600);
    const call = rest.slice(0, rest.indexOf(");") === -1 ? rest.length : rest.indexOf(");"));
    if (!/NODE_OPTIONS:\s*withBuildHeap\(/.test(call)) bare.push(source.slice(0, found.index).split("\n").length);
  }
  return bare;
}

test("the heap is one number, and it takes the place of any heap already named", () => {
  assert.equal(BUILD_HEAP_FLAG, `--max-old-space-size=${BUILD_HEAP_MB}`);
  assert.ok(Number.isInteger(BUILD_HEAP_MB) && BUILD_HEAP_MB >= 4096, "a type check of this tree needs more than a runner gives unasked");
  assert.equal(withBuildHeap(undefined), BUILD_HEAP_FLAG);
  assert.equal(withBuildHeap(""), BUILD_HEAP_FLAG);
  assert.equal(withBuildHeap("--require ./preload.cjs"), `--require ./preload.cjs ${BUILD_HEAP_FLAG}`);
  assert.equal(withBuildHeap("--max-old-space-size=512 --require ./preload.cjs"), `--require ./preload.cjs ${BUILD_HEAP_FLAG}`);
});

test("every workflow step that type-checks or builds asks for the heap on the step", () => {
  const findings = [];
  let starters = 0;
  for (const file of filesUnder(WORKFLOWS, (name) => /\.ya?ml$/.test(name))) {
    const text = readFileSync(file, "utf8");
    starters += stepsOf(text).filter((step) => STARTERS.some((starter) => starter.test(runOf(step.text)))).length;
    findings.push(...workflowFindings(repoPath(file), text));
  }
  assert.ok(starters >= 2, "the walk found no step that type-checks or builds, so it is reading the workflows wrongly");
  assert.deepEqual(
    findings,
    [],
    `a type check or a build with no heap fails on a runner once the tree is large enough. Add to the step:\n  env:\n    NODE_OPTIONS: ${BUILD_HEAP_FLAG}`,
  );
});

test("the workflow walk can fail: a step with no heap, a wrong heap, and a build inside a block", () => {
  const bare = "jobs:\n  a:\n    steps:\n      - run: npm ci\n      - run: npx tsc --noEmit\n      - run: npm run lint\n";
  assert.deepEqual(workflowFindings("made-up.yml", bare), ["made-up.yml:5 type-checks or builds and sets no NODE_OPTIONS on the step"]);

  const small = "jobs:\n  a:\n    steps:\n      - name: Build\n        run: npm run build\n        env:\n          NODE_OPTIONS: --max-old-space-size=1024\n";
  assert.equal(workflowFindings("made-up.yml", small).length, 1);

  const block = "jobs:\n  a:\n    steps:\n      - name: Several\n        run: |\n          echo start\n          npx next build\n";
  assert.equal(workflowFindings("made-up.yml", block).length, 1);

  const held = `jobs:\n  a:\n    steps:\n      - name: Build\n        run: npm run build\n        env:\n          NODE_OPTIONS: ${BUILD_HEAP_FLAG}\n      - run: echo done # tsc ran in the step above\n`;
  assert.deepEqual(workflowFindings("made-up.yml", held), []);

  // The heap on the step BEFORE does not cover the step after it.
  const neighbour = `jobs:\n  a:\n    steps:\n      - run: npx tsc --noEmit\n        env:\n          NODE_OPTIONS: ${BUILD_HEAP_FLAG}\n      - run: npm run build\n`;
  assert.deepEqual(workflowFindings("made-up.yml", neighbour), ["made-up.yml:7 type-checks or builds and sets no NODE_OPTIONS on the step"]);
});

test("every script that starts a build passes its environment through the heap, and the list is whole", () => {
  const starting = filesUnder(SCRIPTS, (name) => /\.(?:mjs|cjs|js|ts)$/.test(name))
    .filter((file) => /\[\s*["']build["']\s*\]/.test(readFileSync(file, "utf8")))
    .map(repoPath)
    .sort();
  assert.deepEqual(
    starting.filter((file) => !BUILDERS.has(file)),
    [],
    "these scripts start a build and are not listed. Pass the build's environment through withBuildHeap() and add the script to BUILDERS with why.",
  );
  assert.deepEqual(
    [...BUILDERS.keys()].filter((file) => !starting.includes(file)),
    [],
    "these scripts are listed as starting a build and no longer do. Drop the entry.",
  );
  for (const [file, why] of BUILDERS) {
    assert.ok(why.length > 20, `${file} is listed with no reason a reader can weigh`);
    const source = readFileSync(join(REPO_ROOT, file), "utf8");
    assert.match(source, /import \{[^}]*\bwithBuildHeap\b[^}]*\} from "[^"]*lib\/buildHeap\.mjs";/, `${file} does not import withBuildHeap`);
    assert.deepEqual(buildStartsWithoutHeap(source), [], `${file} starts a build whose environment does not go through withBuildHeap()`);
  }
});

test("the script walk can fail: a build started with the environment as it stands", () => {
  assert.deepEqual(buildStartsWithoutHeap('spawn(NEXT, ["build"], { cwd: ROOT, env: siteEnv(), stdio: "inherit" });'), [1]);
  assert.deepEqual(
    buildStartsWithoutHeap('const e = siteEnv();\nspawn(NEXT, ["build"], { cwd: ROOT, env: { ...e, NODE_OPTIONS: withBuildHeap(e.NODE_OPTIONS) } });'),
    [],
  );
  // One build held does not cover another in the same file.
  assert.deepEqual(
    buildStartsWithoutHeap('run(NEXT, ["build"], { env: { ...e, NODE_OPTIONS: withBuildHeap(e.NODE_OPTIONS) } });\nrun(NEXT, ["build"], { env: e });'),
    [2],
  );
});

test("the number is written once: no other file names a heap for Node", () => {
  const named = [];
  const roots = [SCRIPTS, WORKFLOWS, join(REPO_ROOT, "package.json")];
  const files = roots.flatMap((root) => (statSync(root).isDirectory() ? filesUnder(root, (name) => /\.(?:mjs|cjs|js|ts|json|ya?ml)$/.test(name)) : [root]));
  for (const file of files) {
    const path = repoPath(file);
    if (path === "scripts/lib/buildHeap.mjs") continue;
    for (const found of readFileSync(file, "utf8").matchAll(/--max-old-space-size=(\d+)/g)) {
      if (Number(found[1]) !== BUILD_HEAP_MB) named.push(`${path} names ${found[0]}`);
    }
  }
  assert.deepEqual(named, [], `a heap other than ${BUILD_HEAP_FLAG} is written somewhere. The number is scripts/lib/buildHeap.mjs's.`);
});
