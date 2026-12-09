/**
 * When the browser suite may record a Playwright trace, and what a trace may
 * hold (run via `npm test`, Node's built-in test runner).
 *
 * WHY. A trace holds what was typed into every input, the network (the
 * sign-in exchange, and the session cookie on every request after it) and a
 * snapshot of every screen. The suite's CI jobs sign in as a real admin of a
 * shared project, so a trace must never be written or uploaded by a run that
 * holds a real sign-in. Rules held here (the workflow half is held by
 * tests/e2e-trace-workflows.test.mjs):
 *  1. no context records unless E2E_TRACE=1, and with it off no trace file is written;
 *  2. a helper that types a secret runs with the trace closed for exactly the
 *     typing and the exchange, PROVED against a real saved trace with a real
 *     browser when Playwright is installed (skipped, saying so, when not);
 *  3. E2E_TRACE=1 in CI with a real sign-in stops before a browser opens, and
 *     the one place that may pass is `traceMayRunInCi`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertTracingAllowed,
  emulatorOnly,
  holdsRealSignIn,
  inCi,
  isTracing,
  pauseTracingFor,
  saveTrace,
  startTracing,
  traceMayRunInCi,
  traceRefusal,
  tracingRequested,
} from "../scripts/e2e/lib/trace.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EMULATORS = { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080", FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099" };

// ---- 1. Off unless asked -----------------------------------------------------------

test("tracing is requested only by E2E_TRACE=1", () => {
  assert.equal(tracingRequested({}), false);
  for (const value of ["", "0", "true", "yes", "2"]) assert.equal(tracingRequested({ E2E_TRACE: value }), false, value);
  assert.equal(tracingRequested({ E2E_TRACE: "1" }), true);
});

test("with tracing off a context records nothing and saves no file", async () => {
  const calls = [];
  const context = { tracing: { start: async () => calls.push("start"), stop: async () => calls.push("stop"), stopChunk: async () => calls.push("stopChunk"), startChunk: async () => calls.push("startChunk") } };
  assert.equal(await startTracing(context, {}, {}), false);
  assert.equal(isTracing(context), false);
  assert.equal(await pauseTracingFor(context, async () => "ran"), "ran");
  assert.equal(await saveTrace(context, "/nowhere/x.trace.zip"), false);
  assert.deepEqual(calls, [], "a trace call was made with tracing off");
});

test("with tracing on, a pause stops the trace around the work and starts a new one, even when the work throws", async () => {
  const calls = [];
  const context = { tracing: { start: async () => calls.push("start"), stop: async () => calls.push("stop"), stopChunk: async () => calls.push("stopChunk"), startChunk: async () => calls.push("startChunk") } };
  assert.equal(await startTracing(context, {}, { E2E_TRACE: "1" }), true);
  await pauseTracingFor(context, async () => calls.push("work"));
  await assert.rejects(pauseTracingFor(context, async () => { calls.push("boom"); throw new Error("x"); }), /x/);
  assert.equal(await saveTrace(context, "/tmp/x.trace.zip"), true);
  assert.deepEqual(calls, ["start", "stop", "work", "start", "stop", "boom", "start", "stop"]);
});

// ---- 3. The CI refusal ---------------------------------------------------------------

test("CI, emulators and a real sign-in are told apart", () => {
  assert.equal(inCi({}), false);
  assert.equal(inCi({ CI: "true" }), true);
  assert.equal(inCi({ GITHUB_ACTIONS: "true" }), true);
  assert.equal(inCi({ CI: "false" }), false);
  assert.equal(emulatorOnly({}), false);
  assert.equal(emulatorOnly({ FIRESTORE_EMULATOR_HOST: "x:1" }), false, "one emulator is not both");
  assert.equal(emulatorOnly(EMULATORS), true);
  assert.equal(holdsRealSignIn({}, {}), true, "no emulators means a real project");
  assert.equal(holdsRealSignIn(EMULATORS, { adminPassword: "x" }), true, "the admin's password is a real sign-in");
  assert.equal(holdsRealSignIn(EMULATORS, {}), false);
  assert.equal(traceMayRunInCi(EMULATORS, {}), true);
  assert.equal(traceMayRunInCi({}, {}), false);
});

test("E2E_TRACE=1 in CI with a real sign-in is refused in one sentence; every other combination passes", () => {
  const refused = [
    [{ E2E_TRACE: "1", CI: "true" }, {}],
    [{ E2E_TRACE: "1", GITHUB_ACTIONS: "true", ...EMULATORS }, { adminPassword: "x" }],
    [{ E2E_TRACE: "1", CI: "true", FIREBASE_ADMIN_PROJECT_ID: "naisi-uk-dev" }, {}],
  ];
  for (const [env, secrets] of refused) {
    const said = traceRefusal(env, secrets);
    assert.match(said, /^REFUSING TO TRACE/);
    assert.equal(said.split(". ").length, 1, "the refusal is one sentence");
    assert.throws(() => assertTracingAllowed(env, secrets), /REFUSING TO TRACE/);
  }
  const allowed = [
    [{ CI: "true" }, {}],
    [{ E2E_TRACE: "1" }, { adminPassword: "x" }],
    [{ E2E_TRACE: "1", CI: "true", ...EMULATORS }, {}],
  ];
  for (const [env, secrets] of allowed) assert.equal(traceRefusal(env, secrets), null, JSON.stringify(env));
});

test("openBrowser refuses before it imports a browser", async () => {
  const { openBrowser } = await import("../scripts/e2e/lib/browser.mjs");
  const keep = { ...process.env };
  try {
    for (const key of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "E2E_ADMIN_PASSWORD"]) delete process.env[key];
    process.env.E2E_TRACE = "1";
    process.env.CI = "true";
    await assert.rejects(openBrowser(), /REFUSING TO TRACE/);
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in keep)) delete process.env[key];
    Object.assign(process.env, keep);
  }
});

// ---- 2. The pause, against a real saved trace ----------------------------------------

async function realBrowser() {
  let playwright;
  try {
    playwright = await import("playwright");
  } catch {
    return null;
  }
  try {
    return { playwright, browser: await playwright.chromium.launch() };
  } catch {
    return null;
  }
}

/** Types a secret on a login page, with or without the pause, then something else, and returns the whole saved trace. */
async function traceOf({ browser }, { pause, secret, control }) {
  const dir = mkdtempSync(join(tmpdir(), "naisi-trace-"));
  try {
    const context = await browser.newContext();
    await startTracing(context, { screenshots: true, snapshots: true }, { E2E_TRACE: "1" });
    const page = await context.newPage();
    await page.route("http://trace.test/**", (route) => {
      const url = new URL(route.request().url());
      const body =
        url.pathname === "/login"
          ? '<form action="/done" method="post"><input id="pw" type="password" name="p"><button type="submit">Sign in</button></form>'
          : '<input id="note" type="text"><button id="go">Go</button>';
      return route.fulfill({ status: 200, contentType: "text/html", body });
    });
    await page.goto("http://trace.test/login");
    const signIn = async () => {
      await page.locator("#pw").fill(secret);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.waitForURL((u) => u.pathname === "/done");
    };
    if (pause) await pauseTracingFor(context, signIn);
    else await signIn();
    await page.locator("#note").fill(control);
    await page.locator("#go").click();
    const file = join(dir, "t.trace.zip");
    assert.equal(await saveTrace(context, file), true);
    await context.close();
    return execFileSync("unzip", ["-p", file], { maxBuffer: 256 * 1024 * 1024 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a saved trace holds what was typed outside the pause and never the password typed inside it", async (t) => {
  const real = await realBrowser();
  if (!real) return t.skip("Playwright and a Chromium are not installed here, so the real trace is not read");
  try {
    const secret = "Pw-Secret-8c1f0d7a-sentinel";
    const control = "Control-Typed-3b9e44-sentinel";
    const paused = await traceOf(real, { pause: true, secret, control });
    assert.equal(paused.includes(control), true, "the control was not in the trace, so a missing password proves nothing");
    assert.equal(paused.includes(secret), false, "the password is in a trace saved after a paused sign-in");
    // And the check can see it: the same run without the pause records the password.
    const open = await traceOf(real, { pause: false, secret, control });
    assert.equal(open.includes(secret), true, "an unpaused trace did not hold the password, so the check above cannot see one");
  } finally {
    await real.browser.close();
  }
});

// ---- Every helper that types a secret is inside the pause -------------------------------

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === "node_modules") continue;
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.mjs$/.test(name)) out.push(full);
  }
  return out;
}

test("every fill of a password in the harness and the specs sits inside pauseTracingFor", () => {
  const files = [...walk(join(ROOT, "scripts/e2e")), ...walk(join(ROOT, "tests/e2e"))];
  const seen = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/(passwordBox|#set-password|#auth-password|#password)[^\n]*\.fill\(|passwordBox\.fill\(/g)) {
      const before = text.slice(Math.max(0, match.index - 900), match.index);
      const where = `${relative(ROOT, file)}: ${match[0].trim()}`;
      seen.push(where);
      assert.match(before, /pauseTracingFor\(/, `${where} types a password outside pauseTracingFor`);
    }
  }
  assert.ok(seen.length >= 3, `expected the three known password fills, found ${seen.length}: ${seen.join(" | ")}`);
});

test("browser.mjs starts a trace only through startTracing and saves one only through saveTrace", () => {
  const source = readFileSync(join(ROOT, "scripts/e2e/lib/browser.mjs"), "utf8");
  assert.doesNotMatch(source, /tracing\.start\(/);
  assert.doesNotMatch(source, /tracing\.stop\(/);
  assert.match(source, /assertTracingAllowed\(process\.env, loadSecrets\(\)\)/);
  assert.ok(existsSync(join(ROOT, "scripts/e2e/lib/trace.mjs")));
});
