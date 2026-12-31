#!/usr/bin/env node
/**
 * THE BROWSER SPEC AGAINST THE FIREBASE EMULATORS (`npm run e2e:emulators`).
 *
 * Starts the Firestore, Auth and Storage emulators under a reserved `demo-`
 * project id, seeds made-up people and a per-course term into them, builds the
 * site with the browser's Firebase client pointed at them, starts it, starts
 * a mail catcher and the stand-ins for the two outside checks, runs the
 * specs in `tests/e2e-emulators/`, and stops everything it started, by
 * process id.
 *
 * WHAT MAKES IT SAFE TO RUN ANYWHERE, AND ON A FORK'S PULL REQUEST:
 *
 *  - It holds no credential and reads none. Every child gets an environment
 *    built from a short list of names, never `process.env` as it stands, so a
 *    cloud login, a service account or an API key on the machine is not
 *    passed down. It refuses to start while a `.env*` file that Next would
 *    load exists, because such a file could name a real project.
 *  - The project id is `demo-browser-spec`, Firebase's reserved prefix. It
 *    refuses to start unless that is so and both emulator hosts are loopback.
 *  - The browser client is built to talk to the emulators only when a
 *    build-time flag is on AND the project id is a `demo-` one
 *    (src/lib/firebase/emulatorWiring.ts).
 *  - The server's own outgoing requests are fenced to this machine
 *    (scripts/e2e/emulators/preload.cjs), and mail goes to the catcher on
 *    loopback: nothing in this mode can send a real email.
 *  - It stops only what it started, by process id, and refuses to start while
 *    one of its ports is already held.
 *
 * Usage:
 *   npm run e2e:emulators                       build, run every spec
 *   npm run e2e:emulators -- --skip-build       reuse this mode's last build
 *   npm run e2e:emulators -- --spec applicant   only specs whose name contains it
 *   npm run e2e:emulators -- --spec approvals --repeat 50
 *                                               one start, then that spec fifty times over, its own people put back before each
 *   npm run e2e:emulators -- --seed-only        start the emulators, seed, stop
 *   npm run e2e:emulators -- --serve            everything but the specs, left running until stopped
 */
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { OUTSIDE_ALLOWLIST, unallowedHosts } from "./e2e/emulators/outside.mjs";
import { startStandIns } from "./e2e/emulators/standIns.mjs";
import { STEPS } from "./e2e/emulators/steps.mjs";
import { withBuildHeap } from "./lib/buildHeap.mjs";
import { FAKE_CLAUDE_KEY, startFakeClaude } from "./e2e/lib/fakeClaude.mjs";
import { clearMailbox, mailpitAvailable } from "./e2e/lib/mailpit.mjs";
import {
  AUTH_EMULATOR_HOST,
  EMULATOR_WEB_API_KEY,
  FAKE_CLAUDE_URL,
  FIRESTORE_EMULATOR_HOST,
  HOST,
  MAILPIT_URL,
  ORIGIN,
  PORTS,
  PROJECT_ID as CONFIGURED_PROJECT_ID,
  STAND_INS_URL,
  STORAGE_EMULATOR_HOST,
} from "./e2e/emulators/config.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT_ID = CONFIGURED_PROJECT_ID;
const FIREBASE_CLI = join(ROOT, "scripts", "rules-tests", "node_modules", ".bin", "firebase");
const NEXT_BIN = join(ROOT, "node_modules", ".bin", "next");
const PRELOAD = join(ROOT, "scripts", "e2e", "emulators", "preload.cjs");
// Outside .next, which `next build` empties.
const WORK = join(ROOT, "node_modules", ".cache", "browser-spec");
const BUILD_MARKER = join(WORK, "build.json");
export const MARKER_DIR = join(WORK, "markers");
export const ARTIFACTS_DIR = join(WORK, "artifacts");
const SPEC_DIR = join(ROOT, "tests", "e2e-emulators");
const OUTBOUND_LOG = join(WORK, "outbound.log");
/** No spec file may run longer than this: a hung step ends the file, not the job. */
const SPEC_TIMEOUT_MS = 8 * 60 * 1000;

const log = (line) => console.log(`[e2e:emulators] ${line}`);

/** Names a child may inherit from this process: nothing that carries a credential. */
const INHERITED = ["PATH", "TMPDIR", "LANG", "LC_ALL", "TERM", "CI", "GITHUB_ACTIONS", "JAVA_HOME", "SHELL", "USER", "TZ", "PLAYWRIGHT_BROWSERS_PATH", "E2E_TRACE", "ImageOS", "ImageVersion"];

/**
 * A scratch home for everything that is not the browser: the emulators, the
 * seed, the build, the site and the mail catcher run with `HOME`, the config
 * folders and the cloud-tools folder pointed at a folder this run makes and
 * removes, and with no credential variable at all, so no login or key on a
 * developer's machine can be found by any library. Only the browser child
 * keeps the real home (Playwright's browser is cached under it), and it holds
 * no library that reads a credential.
 */
const REAL_HOME = homedir();
let scratchHome = null;

/** The variables that put a process's home somewhere, for a given folder. Pure. */
export function homeEnv(dir) {
  return {
    HOME: dir,
    XDG_CONFIG_HOME: join(dir, ".config"),
    XDG_CACHE_HOME: join(dir, ".cache"),
    CLOUDSDK_CONFIG: join(dir, ".gcloud"),
    // The emulator jars are cached under the real home, and are only read.
    FIREBASE_EMULATORS_PATH: join(REAL_HOME, ".cache", "firebase", "emulators"),
  };
}

function baseEnv({ realHome = false } = {}) {
  const env = {};
  for (const name of INHERITED) if (process.env[name] !== undefined) env[name] = process.env[name];
  if (realHome) env.HOME = REAL_HOME;
  else {
    if (!scratchHome) scratchHome = mkdtempSync(join(WORK, "home-"));
    Object.assign(env, homeEnv(scratchHome));
  }
  // Never consulted, and no update check or login prompt on a machine with one.
  env.FIREBASE_CLI_DISABLE_UPDATE_CHECK = "true";
  env.NO_UPDATE_NOTIFIER = "1";
  env.NEXT_TELEMETRY_DISABLED = "1";
  return env;
}

/** The emulators' addresses, for a child that talks to them. */
const emulatorEnv = () => ({
  GCLOUD_PROJECT: PROJECT_ID,
  FIRESTORE_EMULATOR_HOST,
  FIREBASE_AUTH_EMULATOR_HOST: AUTH_EMULATOR_HOST,
  FIREBASE_STORAGE_EMULATOR_HOST: STORAGE_EMULATOR_HOST,
});

/** The environment of the site's build and server. */
function siteEnv() {
  return {
    ...baseEnv(),
    ...emulatorEnv(),
    NODE_ENV: "production",
    // The browser's client, pointed at the emulators (src/lib/firebase/emulatorWiring.ts).
    // Inlined at build time, and honoured only beside a `demo-` project id.
    NEXT_PUBLIC_FIREBASE_EMULATORS: "on",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_EMULATOR_AUTH_PORT: String(PORTS.auth),
    NEXT_PUBLIC_FIREBASE_EMULATOR_FIRESTORE_PORT: String(PORTS.firestore),
    NEXT_PUBLIC_FIREBASE_EMULATOR_STORAGE_PORT: String(PORTS.storage),
    NEXT_PUBLIC_FIREBASE_API_KEY: EMULATOR_WEB_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT_ID}.invalid`,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${PROJECT_ID}.invalid`,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
    NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:0000000000000000",
    FIREBASE_ADMIN_PROJECT_ID: PROJECT_ID,
    NEXT_PUBLIC_APP_URL: ORIGIN,
    NEXT_PUBLIC_DEV_BYPASS_AUTH: "false",
    NEXT_PUBLIC_DEBUG_MONITOR: "false",
    // Offers of a place go, as on the staging site: a production build holds
    // them unless told "false" (src/lib/applications/intakes/offerHold.ts),
    // and the lead's journey sends one.
    INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE: "false",
    // The reCAPTCHA stand-in: the published always-pass secret, and a
    // non-empty site key so the widget mounts (the specs serve the script).
    RECAPTCHA_SECRET: "6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe",
    NEXT_PUBLIC_RECAPTCHA_SITE_KEY: "e2e-loopback-recaptcha-stubbed-in-playwright",
    EVENTS_TOKEN_SECRET: "browser-spec-token-secret-not-a-secret",
    // All mail into the catcher on loopback.
    SMTP_HOST: HOST,
    SMTP_PORT: String(PORTS.mailSmtp),
    SMTP_USER: "browser-spec",
    SMTP_PASSWORD: "browser-spec",
    SMTP_FROM_NAME: "NAISI (browser spec)",
    SMTP_FROM_EMAIL: "browser-spec-sender@example.com",
    EMAIL_DEFAULT_REPLY_TO: "browser-spec-reply@example.com",
    // The two outside checks, answered on this machine.
    ANTHROPIC_API_KEY: FAKE_CLAUDE_KEY,
    ANTHROPIC_BASE_URL: FAKE_CLAUDE_URL,
    PANGRAM_API_KEY: "browser-spec-stand-in-not-a-key",
    // The blocker (preload.cjs): refuses and records every connection to another host, and points the
    // detector's and the reCAPTCHA check's addresses at the stand-ins on loopback.
    BROWSER_SPEC_OUTBOUND_LOG: OUTBOUND_LOG,
    BROWSER_SPEC_STAND_INS: STAND_INS_URL,
    // The Admin SDK's credential lookup asks the cloud metadata address who it is; with emulators it needs no answer.
    METADATA_SERVER_DETECTION: "none",
    NODE_OPTIONS: `--require ${PRELOAD}`,
  };
}

/** Children this run started, with the name each is stopped by. */
const CHILDREN = [];
let fakeClaude = null;
let standIns = null;
let tearingDown = false;

function portInUse(port) {
  try {
    return execFileSync("lsof", ["-ti", `TCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().length > 0;
  } catch {
    return false;
  }
}

function killAndWait(child, timeoutMs = 8000) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const escalate = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.once("exit", () => {
      clearTimeout(escalate);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

async function teardown() {
  if (tearingDown) return;
  tearingDown = true;
  for (const { child } of [...CHILDREN].reverse()) await killAndWait(child);
  if (fakeClaude) await fakeClaude.close();
  if (standIns) await standIns.close();
  if (scratchHome) rmSync(scratchHome, { recursive: true, force: true });
}

function killNow() {
  tearingDown = true;
  for (const { child } of [...CHILDREN].reverse()) if (child.exitCode === null) child.kill("SIGTERM");
}

function fail(message) {
  console.error(`[e2e:emulators] ${message}`);
  killNow();
  process.exit(1);
}

/** The refusals that come before anything starts. */
export function preflight() {
  if (!PROJECT_ID.startsWith("demo-")) fail(`The project id ${JSON.stringify(PROJECT_ID)} does not start with demo-. Refusing to start.`);
  for (const [name, host] of [
    ["Firestore", FIRESTORE_EMULATOR_HOST],
    ["Auth", AUTH_EMULATOR_HOST],
    ["Storage", STORAGE_EMULATOR_HOST],
  ]) {
    if (!/^127\.0\.0\.1:\d{4,5}$/.test(host)) fail(`The ${name} emulator host ${JSON.stringify(host)} is not a loopback address. Refusing to start.`);
  }
  // A file Next would load could name a real project: refuse rather than read it.
  const stray = readdirSync(ROOT).filter((name) => /^\.env(\..+)?$/.test(name) && !/example$/.test(name));
  if (stray.length) {
    fail(`${stray.join(", ")} exists in the repository folder, and Next loads it into a build. This mode takes every setting from the runner and refuses to build beside a file that could name a real project: move it aside and run again.`);
  }
  if (!existsSync(FIREBASE_CLI)) fail("firebase-tools is not installed: run `npm ci` in scripts/rules-tests.");
  try {
    execFileSync("java", ["-version"], { stdio: "ignore" });
  } catch {
    fail("java is not on the PATH, and the Firestore emulator is a Java process.");
  }
  const held = Object.entries(PORTS).filter(([, port]) => portInUse(port));
  if (held.length) {
    fail(`These ports are already held: ${held.map(([n, p]) => `${n} ${p}`).join(", ")}. This runner refuses to use a listener it did not start.`);
  }
}

function spawnLogged(name, cmd, args, { env, cwd = ROOT, logFile }) {
  const fd = openSync(logFile, "w");
  const child = spawn(cmd, args, { cwd, env, stdio: ["ignore", fd, fd] });
  child.on("error", () => {});
  child.on("exit", (code, signal) => {
    if (!tearingDown) console.error(`[e2e:emulators] ${name} EXITED MID-RUN (code=${code}, signal=${signal}); see ${logFile}.`);
  });
  CHILDREN.push({ name, child });
  return child;
}

async function waitFor(what, check, { timeoutMs, child, logFile }) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (child && child.exitCode !== null) fail(`${what} exited before it was ready; see ${logFile}.`);
    try {
      if (await check()) return;
    } catch {
      /* not yet */
    }
    if (Date.now() > deadline) fail(`${what} was not ready after ${Math.round(timeoutMs / 1000)}s; see ${logFile}.`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function startEmulators() {
  const logFile = join(WORK, "emulators.log");
  log(`Starting the Firestore, Auth and Storage emulators under ${PROJECT_ID} (log: ${logFile})...`);
  const child = spawnLogged(
    "emulators",
    FIREBASE_CLI,
    ["emulators:start", "--only", "auth,firestore,storage", "--project", PROJECT_ID, "--config", "firebase.browser-spec.json"],
    { env: { ...baseEnv(), GCLOUD_PROJECT: PROJECT_ID }, logFile },
  );
  for (const [name, port] of [["Firestore", PORTS.firestore], ["Auth", PORTS.auth], ["Storage", PORTS.storage]]) {
    await waitFor(`The ${name} emulator`, async () => (await fetch(`http://${HOST}:${port}/`)).status > 0, { timeoutMs: 180_000, child, logFile });
  }
  log("The emulators are up.");
}

async function seed() {
  log("Seeding made-up people and a per-course term into the emulators...");
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, "scripts", "e2e", "emulators", "seed.mjs")], {
      cwd: ROOT,
      env: { ...baseEnv(), ...emulatorEnv() },
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`the seed exited ${code}`))));
  });
}

/** Runs a spec's own seed module on its own, which puts the people it owns back as they were. */
async function resetPeople(file) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, "scripts", "e2e", "emulators", file)], {
      cwd: ROOT,
      env: { ...baseEnv(), ...emulatorEnv() },
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${file} exited ${code}`))));
  });
}

/** The applications, sent through the site's own routes as the people who apply. Needs the site up. */
async function seedApplications() {
  log("Sending the seeded applications through the site's routes...");
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, "scripts", "e2e", "emulators", "seedApplications.mjs")], {
      cwd: ROOT,
      env: { ...baseEnv(), ...emulatorEnv() },
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`the application seed exited ${code}`))));
  });
}

async function startMailpit() {
  log("Starting the mail catcher on loopback...");
  const child = spawn(
    "mailpit",
    ["--listen", `${HOST}:${PORTS.mailHttp}`, "--smtp", `${HOST}:${PORTS.mailSmtp}`, "--smtp-auth-accept-any", "--smtp-auth-allow-insecure"],
    { stdio: "ignore", env: baseEnv() },
  );
  child.on("error", () => {});
  CHILDREN.push({ name: "mailpit", child });
  process.env.MAILPIT_URL = MAILPIT_URL;
  await waitFor("The mail catcher", () => mailpitAvailable(), { timeoutMs: 15_000, child, logFile: "(no log)" });
}

/** The checked-out commit and a hash of what is changed on top of it, so a reused build is of THIS source. */
function sourceRevision() {
  try {
    const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
    return `${git(["rev-parse", "HEAD"]).trim()}+${createHash("sha1").update(git(["diff", "HEAD", "--", "src", "public", "next.config.ts", "package.json"])).digest("hex")}`;
  } catch {
    return "unknown";
  }
}

async function ensureBuild(skipBuild) {
  const wanted = { project: PROJECT_ID, origin: ORIGIN, authPort: PORTS.auth, firestorePort: PORTS.firestore, storagePort: PORTS.storage, source: sourceRevision() };
  if (skipBuild) {
    try {
      const marker = JSON.parse(readFileSync(BUILD_MARKER, "utf8"));
      if (Object.entries(wanted).every(([k, v]) => marker[k] === v)) {
        log("--skip-build: reusing this mode's last build.");
        return;
      }
    } catch {
      /* no marker */
    }
    log("--skip-build was asked for, but there is no build made for this mode: building.");
  }
  if (portInUse(3000)) fail("Something is listening on :3000 (probably `npm run dev`); `next build` would clobber the folder it serves from.");
  log("Building the site (next build)...");
  await new Promise((resolve, reject) => {
    // The build's own type check needs more heap than a runner gives a Node
    // process unasked (scripts/lib/buildHeap.mjs).
    const buildEnv = siteEnv();
    const child = spawn(NEXT_BIN, ["build"], {
      cwd: ROOT,
      env: { ...buildEnv, NODE_OPTIONS: withBuildHeap(buildEnv.NODE_OPTIONS) },
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`next build exited ${code}`))));
  });
  writeFileSync(BUILD_MARKER, JSON.stringify({ ...wanted, builtAt: new Date().toISOString() }, null, 2));
}

async function startServer() {
  const logFile = join(WORK, "server.log");
  log(`Starting the site on ${ORIGIN} (log: ${logFile})...`);
  const child = spawnLogged("server", NEXT_BIN, ["start", "-H", HOST, "-p", String(PORTS.server)], { env: siteEnv(), logFile });
  await waitFor("The site", async () => (await fetch(`${ORIGIN}/login`, { redirect: "manual" })).status > 0, { timeoutMs: 120_000, child, logFile });
  log("The site is up.");
}

/**
 * The order the specs run in. They share one seeded world, so the order is part
 * of what each assumes: the admin presses both outside checks on Bea's
 * application BEFORE the reviewer's search for them (a search that finds
 * nothing proves nothing unless there was something to find; the reviewer spec
 * checks the results are there), the reviewer counts the queue before the
 * applicant adds to it, and the lead decides before the waiting accounts are
 * sent a place (the lead's spec tests each kind of email once, and the place
 * needs the test), because a decision that has been sent changes what an
 * applicant's page says. The waiting accounts' spec then lets applications
 * into review, which changes every count, so the details come last. The second
 * waiting spec runs after them: it adds applications of its own and changes a course's
 * questions, which no earlier spec may meet. The week editor's spec writes a
 * week of its own on a run whose weeks no other spec reads, so it may run
 * anywhere; it runs after the others but one. The People list's spec seats
 * people of its own on that same run, which the editor's spec does not expect
 * to find there, so it runs after the editor's, last of those. The running
 * course's two journeys (the coursework grid, which changes nothing, then the
 * session report, which writes one report) read a term no other spec reads,
 * after them. A spec not listed runs after these.
 */
export const SPEC_ORDER = ["smoke", "admin", "reviewer", "negative", "applicant", "lead", "waiting", "details", "waitingtwo", "approvals", "editor", "people", "coursework", "session"];

/**
 * Specs that own people the seed does not write: a module that, run on its own,
 * puts those people back as they were before the spec ran (it is the seed
 * module's `reset`). The runner runs it right before the spec, so no other spec
 * sees them, and before every repeat, which is what makes a spec repeatable in
 * one world. Keyed by spec name, valued by a file in `scripts/e2e/emulators/`.
 *
 * The approvals spec runs LAST: it approves accounts (and so sends the
 * welcome email for each), which no earlier spec's counts should have to
 * allow for.
 */
export const SPEC_RESETS = { approvals: "approvalsPeople.mjs" };

/** Why `--repeat` cannot be used as asked, or null. Pure. */
export function repeatProblem({ repeat, only, files }) {
  if (!Number.isInteger(repeat) || repeat < 1) return "--repeat takes a whole number of one or more.";
  if (!only) return "--repeat needs --spec: a repeat of every spec would run them in a world they have already used.";
  const names = files.map((file) => file.split("/").pop().replace(/\.spec\.mjs$/, ""));
  const without = names.filter((name) => !SPEC_RESETS[name]);
  if (without.length) return `--repeat cannot repeat ${without.join(", ")}: nothing puts its people back (SPEC_RESETS), so a second run would find nobody left to act on.`;
  return null;
}

/** The spec files to run, by the filters given. */
export function specFiles({ only = null } = {}) {
  return readdirSync(SPEC_DIR)
    .filter((name) => name.endsWith(".spec.mjs"))
    .filter((name) => !only || name.includes(only))
    .sort((a, b) => {
      const at = (name) => {
        const index = SPEC_ORDER.indexOf(name.replace(/\.spec\.mjs$/, ""));
        return index === -1 ? SPEC_ORDER.length : index;
      };
      return at(a) - at(b) || a.localeCompare(b);
    })
    .map((name) => join("tests", "e2e-emulators", name));
}

/**
 * A spec that declines to run still exits 0, so each spec writes a marker of the
 * steps it finished. A run passes only if every marker names every step the
 * registry lists for that spec and none was skipped.
 */
export function markerProblems(files) {
  const problems = [];
  for (const file of files) {
    const name = file.split("/").pop().replace(/\.spec\.mjs$/, "");
    let marker;
    try {
      marker = JSON.parse(readFileSync(join(MARKER_DIR, `${name}.json`), "utf8"));
    } catch {
      problems.push(`${name}: no completion marker was written`);
      continue;
    }
    const missing = (STEPS[name] ?? []).filter((step) => !marker.steps.includes(step));
    if (missing.length) problems.push(`${name}: did not finish ${missing.length} step(s): ${missing.join("; ")}`);
    if (marker.skipped.length) problems.push(`${name}: skipped ${marker.skipped.length} step(s)`);
  }
  return problems;
}

/**
 * NOTHING LEAVES FOR AN OUTSIDE SERVICE. The server's blocker records the host
 * of every connection it refused, and every browser context records the host of
 * every request it refused (`outside-<spec>.json` in the marker folder). The
 * run fails if either holds a host that is not on the allowlist.
 */
export function outsideProblems() {
  const seen = [];
  const where = [];
  try {
    for (const host of readFileSync(OUTBOUND_LOG, "utf8").split("\n").filter(Boolean)) {
      seen.push(host);
      where.push(`the server tried ${host}`);
    }
  } catch {
    /* no record: nothing was refused */
  }
  for (const name of existsSync(MARKER_DIR) ? readdirSync(MARKER_DIR) : []) {
    if (!/^outside-.*\.json$/.test(name)) continue;
    for (const host of JSON.parse(readFileSync(join(MARKER_DIR, name), "utf8"))) {
      seen.push(host);
      where.push(`a browser in ${name.replace(/^outside-|\.json$/g, "")} tried ${host}`);
    }
  }
  const bad = unallowedHosts(seen, OUTSIDE_ALLOWLIST);
  return bad.length ? [`Something tried to leave this machine for: ${bad.join(", ")} (${[...new Set(where)].join("; ")}).`] : [];
}

/**
 * Runs the specs one file at a time, in the order given (Node's runner takes a
 * list of files in an order of its own), and says what happened to each. The
 * code is 0 only when every file passed.
 */
async function runSpecs(files, { artifactsDir = ARTIFACTS_DIR } = {}) {
  let worst = 0;
  for (const file of files) {
    const reset = SPEC_RESETS[file.split("/").pop().replace(/\.spec\.mjs$/, "")];
    if (reset) await resetPeople(reset);
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, ["--test", `--test-timeout=${SPEC_TIMEOUT_MS}`, file], {
        cwd: ROOT,
        stdio: "inherit",
        env: {
          ...baseEnv({ realHome: true }),
          ...emulatorEnv(),
          E2E_EMULATORS: "1",
          E2E_EMULATORS_ORIGIN: ORIGIN,
          E2E_EMULATORS_MARKER_DIR: MARKER_DIR,
          E2E_EMULATORS_ARTIFACTS_DIR: artifactsDir,
          MAILPIT_URL,
          E2E_FAKE_CLAUDE_URL: FAKE_CLAUDE_URL,
        },
      });
      child.on("exit", (exit) => resolve(exit ?? 1));
    });
    log(`${file}: ${code === 0 ? "passed" : "FAILED"}`);
    if (code !== 0) worst = code;
  }
  return worst;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name);
  const only = args.includes("--spec") ? args[args.indexOf("--spec") + 1] : null;
  const repeat = args.includes("--repeat") ? Number(args[args.indexOf("--repeat") + 1]) : null;
  const times = [];
  const lap = (name, from) => times.push(`${name} ${((Date.now() - from) / 1000).toFixed(0)}s`);
  const onSignal = (name, code) => () => {
    console.error(`[e2e:emulators] ${name} received: stopping what this run started.`);
    killNow();
    process.exit(code);
  };
  process.on("SIGINT", onSignal("SIGINT", 130));
  process.on("SIGTERM", onSignal("SIGTERM", 143));

  if (repeat !== null) {
    const problem = repeatProblem({ repeat, only, files: only ? specFiles({ only }) : [] });
    if (problem) fail(problem);
  }
  preflight();
  mkdirSync(WORK, { recursive: true });
  rmSync(OUTBOUND_LOG, { force: true });
  mkdirSync(MARKER_DIR, { recursive: true });
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  rmSync(MARKER_DIR, { recursive: true, force: true });
  mkdirSync(MARKER_DIR, { recursive: true });
  try {
    let t = Date.now();
    await startEmulators();
    await seed();
    lap("emulators and seed", t);
    if (flag("--seed-only")) {
      await teardown();
      log(`Done. ${times.join("; ")}`);
      process.exit(0);
    }
    t = Date.now();
    await ensureBuild(flag("--skip-build"));
    lap("build", t);
    t = Date.now();
    await startMailpit();
    fakeClaude = await startFakeClaude({ port: PORTS.fakeClaude, log });
    standIns = await startStandIns({ port: PORTS.standIns, log });
    await startServer();
    await seedApplications();
    await clearMailbox();
    lap("start", t);
    if (flag("--serve")) {
      log(`Everything is up for exploring at ${ORIGIN} (mail at ${MAILPIT_URL}). Stop it with SIGTERM.`);
      await new Promise(() => {});
    }
    const files = specFiles({ only });
    if (!files.length) fail("No spec file matches.");
    t = Date.now();
    if (repeat !== null) {
      // One start, `repeat` runs of the named specs, each with its people put back first and its own artefacts folder.
      const results = [];
      for (let run = 1; run <= repeat; run += 1) {
        const began = Date.now();
        rmSync(MARKER_DIR, { recursive: true, force: true });
        mkdirSync(MARKER_DIR, { recursive: true });
        const runCode = await runSpecs(files, { artifactsDir: join(ARTIFACTS_DIR, `repeat-${run}`) });
        const runProblems = runCode === 0 ? markerProblems(files) : [];
        for (const problem of runProblems) console.error(`[e2e:emulators] repeat ${run}: ${problem}`);
        const passed = runCode === 0 && runProblems.length === 0;
        results.push(passed);
        log(`repeat ${run} of ${repeat}: ${passed ? "passed" : "FAILED"} in ${((Date.now() - began) / 1000).toFixed(1)}s${passed ? "" : ` (artefacts: ${join(ARTIFACTS_DIR, `repeat-${run}`)})`}`);
        if (!passed && flag("--stop-on-failure")) break;
      }
      lap("specs", t);
      const outside = outsideProblems();
      for (const problem of outside) console.error(`[e2e:emulators] ${problem}`);
      await teardown();
      const passedCount = results.filter(Boolean).length;
      log(`${passedCount} of ${repeat} passed. ${times.join("; ")}`);
      process.exit(passedCount === repeat && outside.length === 0 ? 0 : 1);
    }
    const code = await runSpecs(files);
    lap("specs", t);
    const problems = [...(code === 0 ? markerProblems(files) : []), ...outsideProblems()];
    for (const problem of problems) console.error(`[e2e:emulators] ${problem}`);
    await teardown();
    const ok = code === 0 && problems.length === 0;
    log(`${ok ? "Passed" : "FAILED"}. ${times.join("; ")}`);
    process.exit(ok ? 0 : code || 1);
  } catch (err) {
    console.error(err);
    await teardown();
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
