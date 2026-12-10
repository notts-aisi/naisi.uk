/**
 * The hardening list for the GitHub Actions workflows, held by reading every
 * file under `.github/workflows` (no dependencies, no network). It adds to
 * tests/actions-pinned.test.mjs (every action pinned, every token scoped) and
 * does not repeat it.
 *
 * 1. THE DEFAULT TOKEN IS READ-ONLY. Every workflow has a top-level
 *    `permissions:` that grants `contents: read` and nothing else. A job that
 *    needs more raises its own, and says why in a comment.
 * 2. NO `pull_request_target`, and no job that can hold a secret or a cloud
 *    identity is startable from a fork. A job that reads `secrets.*` or asks
 *    for `id-token: write` in a workflow that runs on `pull_request` has to
 *    refuse a fork (or a pull request altogether) in its own `if:`.
 * 3. A NEWER PUSH CANCELS THE OLDER RUN where cancelling is safe. The
 *    exceptions are listed below with the reason each is one.
 * 4. THE BROWSER INSTALL is cached on the pinned version, bounded and retried.
 * 5. EVERY `npm ci` job caches npm through setup-node.
 * 6. DEPENDABOT covers every lockfile and the workflows' actions.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOW_DIR = join(REPO_ROOT, ".github", "workflows");

const files = readdirSync(WORKFLOW_DIR)
  .filter((n) => /\.ya?ml$/.test(n))
  .sort();

/** A file's lines with whole-line comments blanked, so prose never reads as configuration. */
function code(text) {
  return text.split("\n").map((l) => (/^\s*#/.test(l) ? "" : l));
}

/** The jobs of a workflow: id, the raw lines of the block, and the same with comments blanked. */
function jobsOf(text) {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  assert.ok(at >= 0, "no top-level jobs: key");
  const jobs = [];
  for (let i = at + 1; i < lines.length; i++) {
    if (/^\S/.test(lines[i])) break;
    const m = lines[i].match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
    if (m) jobs.push({ id: m[1], raw: [] });
    if (jobs.length) jobs[jobs.length - 1].raw.push(lines[i]);
  }
  return jobs.map((j) => ({ id: j.id, raw: j.raw, code: code(j.raw.join("\n")).join("\n") }));
}

/** The top-level `on:` block, comments out. */
function triggersOf(text) {
  const lines = code(text);
  const at = lines.findIndex((l) => /^on:\s*$/.test(l));
  assert.ok(at >= 0, "no top-level on: key");
  const out = [];
  for (let i = at + 1; i < lines.length; i++) {
    if (/^\S/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join("\n");
}

test("the workflow list is the whole directory", () => {
  assert.deepEqual(files, ["browser-spec.yml", "checks.yml", "codeql.yml", "config-drift.yml", "e2e.yml"]);
});

test("every workflow's default token reads contents and nothing else", () => {
  const problems = [];
  for (const name of files) {
    const lines = code(readFileSync(join(WORKFLOW_DIR, name), "utf8"));
    const at = lines.findIndex((l) => /^permissions:/.test(l));
    if (at < 0) {
      problems.push(`${name}: no top-level permissions: block`);
      continue;
    }
    const grants = [];
    for (let i = at + 1; i < lines.length; i++) {
      if (/^\S/.test(lines[i])) break;
      if (lines[i].trim()) grants.push(lines[i].trim());
    }
    if (grants.length !== 1 || grants[0] !== "contents: read") {
      problems.push(`${name}: top-level permissions are [${grants.join(", ")}], not just "contents: read"`);
    }
  }
  assert.deepEqual(problems, []);
});

test("a job that raises its token says why, in a comment inside or just above the block", () => {
  const problems = [];
  let raised = 0;
  for (const name of files) {
    for (const job of jobsOf(readFileSync(join(WORKFLOW_DIR, name), "utf8"))) {
      const at = job.raw.findIndex((l) => /^ {4}permissions:\s*$/.test(l));
      if (at < 0) continue;
      let end = at + 1;
      while (end < job.raw.length && /^ {6}\S|^\s*#|^\s*$/.test(job.raw[end]) && !/^ {4}\S/.test(job.raw[end])) end++;
      const block = job.raw.slice(at, end);
      const grants = block.filter((l) => /^ {6}[a-z-]+: (write|read)/.test(l));
      const elevated = grants.filter((l) => /: write/.test(l));
      if (elevated.length === 0) continue;
      raised += 1;
      const above = job.raw.slice(Math.max(0, at - 6), at).some((l) => /^\s*#/.test(l));
      const inside = block.some((l) => /^\s*#/.test(l));
      if (!above && !inside) problems.push(`${name}: job "${job.id}" raises its token (${elevated.map((l) => l.trim()).join(", ")}) with no comment saying what for`);
    }
  }
  assert.ok(raised > 0, "found no job that raises its token: the reader reads nothing");
  assert.deepEqual(problems, []);
});

test("no workflow runs on pull_request_target", () => {
  const problems = [];
  for (const name of files) {
    code(readFileSync(join(WORKFLOW_DIR, name), "utf8")).forEach((l, i) => {
      if (/pull_request_target/.test(l)) problems.push(`${name}:${i + 1}: ${l.trim()}`);
    });
  }
  assert.deepEqual(problems, []);
});

test("a job that can hold a secret or a cloud identity cannot be started by a fork's pull request", () => {
  const problems = [];
  let guarded = 0;
  for (const name of files) {
    const text = readFileSync(join(WORKFLOW_DIR, name), "utf8");
    const onPullRequest = /^\s{2}pull_request:/m.test(triggersOf(text));
    for (const job of jobsOf(text)) {
      // `github.token` is the run's own scoped token, read-only for a fork; it is not a secret here.
      const sensitive = /secrets\.(?!GITHUB_TOKEN)\w+|id-token:\s*write|google-github-actions\/auth/.test(job.code);
      if (!sensitive) continue;
      guarded += 1;
      if (!onPullRequest) continue;
      const cond = job.code.match(/\n {4}if:\s*(>-?\n(?: {6}.*\n?)+|.*)/);
      const condition = cond ? cond[1].replace(/\s+/g, " ") : "";
      const refusesFork = /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/.test(condition);
      const refusesPullRequests = /github\.event_name != 'pull_request'/.test(condition);
      if (!refusesFork && !refusesPullRequests) {
        problems.push(`${name}: job "${job.id}" uses a secret or a cloud identity and a fork's pull request can start it`);
      }
    }
  }
  assert.ok(guarded > 0, "found no job that uses a secret or a cloud identity: the reader reads nothing");
  assert.deepEqual(problems, []);
});

/**
 * A job that is NOT cancelled by a newer run, each with the reason. Everything
 * else must sit in a group that is.
 */
const NEVER_CANCELLED = new Map([
  [
    "e2e.yml",
    "its `local` and `dev` jobs drive the shared dev project, and a run killed part way leaves its rows behind (see the header of the file)",
  ],
  ["config-drift.yml", "a run may be half way through opening or closing an alert issue"],
]);

test("a newer push cancels the older run, except where cancelling leaves something behind", () => {
  const problems = [];
  for (const name of files) {
    const text = code(readFileSync(join(WORKFLOW_DIR, name), "utf8")).join("\n");
    const topLevel = text.match(/\nconcurrency:\n((?: {2}.*\n)+)/);
    if (NEVER_CANCELLED.has(name)) {
      assert.ok(!topLevel || /cancel-in-progress: false/.test(topLevel[1]), `${name} cancels, and is listed as a workflow that must not`);
      assert.ok(/cancel-in-progress: false/.test(text), `${name} is listed as never cancelled and says nothing of the kind`);
      assert.ok(!/cancel-in-progress: true/.test(text), `${name} cancels a job and is listed as never cancelled`);
      continue;
    }
    if (!topLevel) {
      problems.push(`${name}: no top-level concurrency group`);
      continue;
    }
    if (!/group:\s*\S*\$\{\{\s*github\.ref\s*\}\}/.test(topLevel[1])) problems.push(`${name}: its group is not keyed on the ref`);
    if (!/cancel-in-progress: true/.test(topLevel[1])) problems.push(`${name}: a newer push does not cancel the older run`);
  }
  assert.deepEqual(problems, []);
});

test("every job runs on an explicit, versioned runner image, never a *-latest label", () => {
  const problems = [];
  let seen = 0;
  for (const name of files) {
    for (const job of jobsOf(readFileSync(join(WORKFLOW_DIR, name), "utf8"))) {
      const m = job.code.match(/\n {4}runs-on:\s*(\S+)/);
      if (!m) {
        problems.push(`${name}: job "${job.id}" has no runs-on the reader could find`);
        continue;
      }
      seen += 1;
      if (/latest/.test(m[1]) || !/\d/.test(m[1])) problems.push(`${name}: job "${job.id}" runs on "${m[1]}", which is not an explicit versioned label`);
    }
  }
  assert.ok(seen >= 12, "found too few jobs: the reader reads nothing");
  assert.deepEqual(problems, []);
});

test("the Playwright install is cached on the pinned version, bounded and retried", () => {
  // The end-to-end workflow has two browser jobs; the browser spec's workflow has one.
  const pinsSeen = new Set();
  for (const [file, expected] of [["e2e.yml", 2], ["browser-spec.yml", 1]]) {
    const text = readFileSync(join(WORKFLOW_DIR, file), "utf8");
    const pins = [...text.matchAll(/npm install --no-save playwright@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
    const installs = pins.length;
    assert.ok(installs >= expected, `${file}: expected ${expected} install(s) of the browser`);
    const keys = [...text.matchAll(/key: playwright-\$\{\{ runner\.os \}\}-(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
    assert.equal(keys.length, installs, `${file}: every install has a cache before it`);
    for (const pin of pins) {
      pinsSeen.add(pin);
      assert.ok(keys.every((k) => k === pin), `${file}: a cache key names a different Playwright than the pinned ${pin}`);
    }

    for (const job of jobsOf(text).filter((j) => /npx playwright install/.test(j.code))) {
      const cacheAt = job.code.indexOf("path: ~/.cache/ms-playwright");
      const installAt = job.code.indexOf("npx playwright install");
      assert.ok(cacheAt > 0 && cacheAt < installAt, `${job.id}: the cache is not restored before the install`);
      const from = job.code.lastIndexOf("- name: Install Playwright", installAt);
      const step = job.code.slice(from, from + 2200);
      assert.match(step, /timeout-minutes: \d+/, `${job.id}: the install step has no time limit`);
      assert.ok(!/\bwhile\b|\buntil\b/.test(step), `${job.id}: the install has a loop that may not end`);
      const tries = [...step.matchAll(/^\s*(?:if )?(timeout \d+ )?npx playwright install\b.*$/gm)];
      assert.ok(tries.length >= 3 && tries.every((m) => m[1]), `${job.id}: every try must be bounded and there must be three`);
      assert.equal(tries.filter((m) => /--with-deps/.test(m[0])).length, 2, `${job.id}: two tries with system packages`);
      assert.match(tries[tries.length - 1][0], /npx playwright install chromium$/, `${job.id}: the last try is not the browser alone`);
      assert.match(step, /sudo add-apt-repository -y universe/, `${job.id}: no universe step`);
      assert.match(step, /sudo apt-get update/, `${job.id}: no apt update`);
      assert.ok(step.indexOf("add-apt-repository") > step.indexOf("--with-deps") && step.indexOf("add-apt-repository") < step.lastIndexOf("--with-deps"), `${job.id}: the universe step is not between the two tries`);
      assert.match(step, /::warning::[^\n]*\$\{ImageOS[^\n]*\$\{ImageVersion/, `${job.id}: the fallback does not name the image`);
    }
  }
  assert.equal(pinsSeen.size, 1, "the two workflows pin different Playwright releases");
});

test("every job that runs npm ci caches npm through setup-node", () => {
  const problems = [];
  let seen = 0;
  for (const name of files) {
    for (const job of jobsOf(readFileSync(join(WORKFLOW_DIR, name), "utf8"))) {
      if (!/run: npm ci\b/.test(job.code)) continue;
      seen += 1;
      if (!/actions\/setup-node@/.test(job.code) || !/\n\s+cache: npm\n/.test(job.code)) {
        problems.push(`${name}: job "${job.id}" runs npm ci with no setup-node cache: npm`);
      }
      if (/working-directory: scripts\/rules-tests/.test(job.code) && !/scripts\/rules-tests\/package-lock\.json/.test(job.code)) {
        problems.push(`${name}: job "${job.id}" installs the rules-test package and its lockfile does not key the cache`);
      }
    }
  }
  assert.ok(seen >= 4, "found too few npm ci jobs: the reader reads nothing");
  assert.deepEqual(problems, []);
});

function walkLockfiles(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const full = join(dir, n);
    const isDir = statSync(full).isDirectory();
    // Dot-directories are tooling and local state, never workflow or package
    // sources, so every one is skipped except `.github`.
    if (isDir && (n === "node_modules" || (n.startsWith(".") && n !== ".github"))) continue;
    if (isDir) walkLockfiles(full, out);
    else if (n === "package-lock.json") out.push("/" + relative(REPO_ROOT, dirname(full)).replace(/^\.$/, ""));
  }
  return out;
}

test("dependabot covers every npm lockfile and the workflows' actions", () => {
  const yml = readFileSync(join(REPO_ROOT, ".github", "dependabot.yml"), "utf8");
  const entries = [...yml.matchAll(/- package-ecosystem: (\S+)\n\s+directory: (\S+)/g)].map((m) => [m[1], m[2]]);
  const has = (eco, dir) => entries.some(([e, d]) => e === eco && d === dir);
  const lockDirs = walkLockfiles(REPO_ROOT).map((d) => (d === "/" || d === "" ? "/" : d));
  assert.ok(lockDirs.includes("/"), "the walk did not find the root lockfile");
  for (const dir of lockDirs) assert.ok(has("npm", dir), `no npm entry for ${dir}, which has a lockfile`);
  assert.ok(has("github-actions", "/"), "no github-actions entry for the repository root, where the workflows live");
  assert.ok(!existsSync(join(REPO_ROOT, ".github", "actions")), "a local actions directory exists and dependabot.yml does not cover it");
  // Weekly, and a block for security updates beside the version-update block.
  for (const eco of ["npm", "github-actions"]) {
    assert.ok(new RegExp(`package-ecosystem: ${eco}\\n(?:.*\\n)*?\\s+interval: weekly`).test(yml), `${eco} is not weekly`);
    assert.ok(new RegExp(`package-ecosystem: ${eco}\\n(?:.*\\n)*?\\s+applies-to: security-updates`).test(yml), `${eco} has no grouped security block`);
  }
});

test("CodeQL runs on both languages, both long-lived branches, pull requests and a schedule", () => {
  const text = readFileSync(join(WORKFLOW_DIR, "codeql.yml"), "utf8");
  const on = triggersOf(text);
  assert.match(on, /push:\n\s+branches: \[main, dev\]/);
  assert.match(on, /pull_request:\n\s+branches: \[main, dev\]/);
  assert.match(on, /schedule:/);
  assert.match(text, /- language: actions\n\s+build-mode: none/);
  assert.match(text, /- language: javascript-typescript\n\s+build-mode: none/);
});
