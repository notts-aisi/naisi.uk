/**
 * No workflow job that holds a real sign-in records or uploads a browser trace
 * (run via `npm test`, Node's built-in test runner, no dependencies).
 *
 * WHY. A Playwright trace carries what was typed into every input, the network
 * (the sign-in exchange and the session cookie on every request) and a
 * snapshot of every screen. A job that is given a secret, an `id-token` or a
 * real project's id signs in as a real account, so for such a job:
 *  - `E2E_TRACE` is never set, anywhere in the file's environment or the job's;
 *  - no upload-artifact step can match a `.trace.zip`: its `path` lists no
 *    directory or glob that reaches one, and it excludes `**\/*.trace.zip`.
 * The harness refuses to trace in CI on its own (tests/e2e-trace.test.mjs);
 * this is the second lock, on the workflow side. It walks every file under
 * `.github/workflows`, so a new job or workflow is held to it without anybody
 * remembering this file exists, and it fails with the job and the step named.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, ".github", "workflows");

/** What makes a job one that holds a real sign-in or a real project. */
const REAL = [
  [/\bsecrets\./, "is given a secret"],
  [/\bid-token:\s*write\b/, "is given an id-token"],
  [/google-github-actions\/auth@/, "authenticates to a cloud project"],
  [/workload_identity_provider/, "uses workload identity"],
  [/\bvars\.GCP_/, "reads a cloud project's variables"],
  [/\bE2E_ADMIN_(?:EMAIL|PASSWORD)\b/, "is given the admin's sign-in"],
  [/\bFIREBASE_ADMIN_PROJECT_ID\b/, "names a Firebase project"],
  [/\bnaisi-uk(?:-dev)?\b/, "names a real project's id"],
];

/** The jobs of one workflow file: `{ name, text, steps: [{ title, text }] }`. */
export function jobsOf(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  assert.ok(start >= 0, "a workflow file has no `jobs:` block");
  const jobs = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const match = /^  ([A-Za-z0-9_-]+):\s*$/.exec(lines[i]);
    if (!match) continue;
    let end = i + 1;
    while (end < lines.length && !/^  [A-Za-z0-9_-]+:\s*$/.test(lines[end]) && !/^\S/.test(lines[end])) end += 1;
    const body = lines.slice(i, end).join("\n");
    const stepLines = lines.slice(i + 1, end);
    const steps = [];
    let current = null;
    for (const line of stepLines) {
      if (/^      - /.test(line)) {
        current = { title: line.replace(/^      - (name:\s*)?/, "").trim(), lines: [line] };
        steps.push(current);
      } else if (current) current.lines.push(line);
    }
    jobs.push({ name: match[1], text: body, steps: steps.map((s) => ({ title: s.title, text: s.lines.join("\n") })) });
    i = end - 1;
  }
  return jobs;
}

/** The `path:` lines of an upload-artifact step, as written. */
export function uploadPaths(stepText) {
  const lines = stepText.split("\n");
  const at = lines.findIndex((l) => /^\s+path:/.test(l));
  if (at < 0) return [];
  const inline = lines[at].replace(/^\s+path:\s*/, "").trim();
  if (inline && inline !== "|" && inline !== ">") return [inline];
  const indent = /^\s*/.exec(lines[at])[0].length;
  const out = [];
  for (const line of lines.slice(at + 1)) {
    if (line.trim() === "") continue;
    if (/^\s*/.exec(line)[0].length <= indent) break;
    out.push(line.trim());
  }
  return out;
}

function globToRegExp(glob) {
  let source = "";
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      source += ".*";
      i += 1;
      if (glob[i + 1] === "/") i += 1;
    } else if (c === "*") source += "[^/]*";
    else if (c === "?") source += "[^/]";
    else source += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`);
}

/** Could an upload with these `path:` lines carry a file named like a trace? */
export function uploadReachesATrace(paths) {
  const sample = [".e2e-artifacts/a-step.trace.zip", "x/.e2e-artifacts/a-step.trace.zip", "a-step.trace.zip"];
  const included = paths.filter((p) => !p.startsWith("!"));
  const excluded = paths.filter((p) => p.startsWith("!")).map((p) => globToRegExp(p.slice(1)));
  return sample.some((file) => {
    const reached = included.some((p) => {
      const bare = p.replace(/\/+$/, "");
      // A directory (no glob, no extension in its last part) carries everything under it.
      if (!/[*?]/.test(bare) && !/\.[A-Za-z0-9]+$/.test(bare.split("/").pop())) {
        return file === bare || file.endsWith(`/${bare}/${file.split("/").pop()}`) || file.startsWith(`${bare}/`);
      }
      return globToRegExp(bare).test(file);
    });
    return reached && !excluded.some((re) => re.test(file));
  });
}

function workflows() {
  return readdirSync(DIR)
    .filter((n) => /\.ya?ml$/.test(n))
    .map((name) => ({ name, text: readFileSync(join(DIR, name), "utf8") }));
}

test("the upload matcher tells a directory, a png glob and an excluded trace apart", () => {
  assert.equal(uploadReachesATrace([".e2e-artifacts"]), true, "a bare directory carries traces");
  assert.equal(uploadReachesATrace([".e2e-artifacts/"]), true);
  assert.equal(uploadReachesATrace([".e2e-artifacts/**"]), true);
  assert.equal(uploadReachesATrace([".e2e-artifacts/*.zip"]), true);
  assert.equal(uploadReachesATrace([".e2e-artifacts", "!**/*.trace.zip"]), false, "an excluded directory is safe");
  assert.equal(uploadReachesATrace([".e2e-artifacts/*.png", ".e2e-artifacts/*.txt"]), false);
  assert.equal(uploadReachesATrace([".e2e-artifacts/*.png", ".e2e-artifacts/*.txt", "!**/*.trace.zip"]), false);
  assert.equal(uploadReachesATrace([".e2e-state"]), false, "a directory that holds no trace is not one");
});

test("no job that holds a real sign-in sets E2E_TRACE or can upload a trace", () => {
  const checked = [];
  for (const file of workflows()) {
    const header = file.text.slice(0, file.text.indexOf("\njobs:"));
    const fileWide = REAL.filter(([re]) => re.test(header));
    assert.doesNotMatch(
      header,
      /\bE2E_TRACE\b/,
      `${file.name}: E2E_TRACE is set for every job of the file, and some of them hold a real sign-in`,
    );
    for (const job of jobsOf(file.text)) {
      const reasons = [...fileWide, ...REAL.filter(([re]) => re.test(job.text))].map(([, why]) => why);
      if (reasons.length === 0) continue;
      checked.push(`${file.name}/${job.name}`);
      assert.doesNotMatch(
        job.text.replace(/^\s*#.*$/gm, ""),
        /\bE2E_TRACE\b/,
        `${file.name}: job "${job.name}" (${[...new Set(reasons)].join("; ")}) sets E2E_TRACE`,
      );
      for (const step of job.steps) {
        if (!/uses:\s*actions\/upload-artifact@/.test(step.text)) continue;
        const paths = uploadPaths(step.text);
        assert.ok(paths.length > 0, `${file.name}: job "${job.name}", step "${step.title}" names no path`);
        assert.equal(
          uploadReachesATrace(paths),
          false,
          `${file.name}: job "${job.name}", step "${step.title}" uploads ${JSON.stringify(paths)}, which can match a .trace.zip; ` +
            "list only the .png and .txt files and exclude **/*.trace.zip",
        );
      }
    }
  }
  assert.ok(checked.some((n) => n.startsWith("e2e.yml/")), `the end-to-end jobs were not recognised as holding a real sign-in: ${checked.join(", ")}`);
});

test("both of the end-to-end workflow's screenshot uploads exclude traces explicitly, keep their opt-in and their one-day retention", () => {
  const e2e = readFileSync(join(DIR, "e2e.yml"), "utf8");
  const uploads = jobsOf(e2e)
    .flatMap((job) => job.steps.map((step) => ({ job: job.name, ...step })))
    .filter((step) => /upload-artifact@/.test(step.text) && /path:[^\n]*\n?[^\n]*\.e2e-artifacts\//.test(step.text.replace(/^\s*#.*$/gm, "")));
  assert.equal(uploads.length, 2, "the two screenshot uploads moved or a third appeared");
  for (const step of uploads) {
    assert.match(step.text, /!\*\*\/\*\.trace\.zip/, `job "${step.job}", step "${step.title}" does not exclude **/*.trace.zip`);
    assert.match(step.text, /vars\.E2E_UPLOAD_SCREENSHOTS == 'true'/, `job "${step.job}": the opt-in is gone`);
    assert.match(step.text, /retention-days:\s*1\b/, `job "${step.job}": the retention is not one day`);
    assert.match(step.title, /screenshots and page text/, `job "${step.job}": the step is not named for what it uploads`);
  }
});

test("the emulator browser spec's job holds no real sign-in, so it may trace and may upload traces", () => {
  const file = workflows().find((f) => f.name === "browser-spec.yml");
  assert.ok(file, "the emulator browser spec's workflow is gone");
  const code = file.text.replace(/^\s*#.*$/gm, "");
  for (const [re, why] of REAL) assert.doesNotMatch(code, re, `browser-spec.yml ${why}, which a job that may trace must not`);
  assert.match(code, /E2E_TRACE:\s*"1"/, "the job does not trace");
  assert.doesNotMatch(code, /pull_request_target/);
  const uploads = jobsOf(file.text).flatMap((job) => job.steps).filter((step) => /upload-artifact@/.test(step.text));
  assert.equal(uploads.length, 1);
  assert.match(uploads[0].text, /if:\s*failure\(\)/, "the upload is not for a failure only");
  assert.match(uploads[0].text, /retention-days:\s*3\b/);
  assert.ok(uploadPaths(uploads[0].text).length > 0);
});

test("an upload whose path crosses a dot folder carries `include-hidden-files: true`, or it uploads nothing", () => {
  let checked = 0;
  for (const file of workflows()) {
    for (const job of jobsOf(file.text)) {
      for (const step of job.steps) {
        if (!/uses:\s*actions\/upload-artifact@/.test(step.text)) continue;
        const paths = uploadPaths(step.text).filter((p) => !p.startsWith("!"));
        const hidden = paths.filter((p) => p.split("/").some((part) => part.startsWith(".") && part !== "." && part !== ".."));
        if (hidden.length === 0) continue;
        checked += 1;
        assert.match(
          step.text.replace(/^\s*#.*$/gm, ""),
          /include-hidden-files:\s*true/,
          `${file.name}: job "${job.name}", step "${step.title}" uploads ${JSON.stringify(hidden)}, under a dot folder, with no include-hidden-files: true: the upload would report success and carry nothing`,
        );
      }
    }
  }
  assert.ok(checked >= 2, "the walk found too few uploads under a dot folder to be reading the workflows");
});
