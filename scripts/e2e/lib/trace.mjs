/**
 * WHEN A BROWSER TRACE MAY BE RECORDED, AND WHAT IS KEPT OUT OF ONE.
 *
 * A Playwright trace is not a screenshot. It holds what was typed into every
 * input, the network (the sign-in exchange, and the session cookie on every
 * request after it) and a snapshot of every screen the page showed. It is
 * useful on a person's own machine and has no business in a log, an artifact
 * or a pull request, so:
 *
 *  1. TRACING IS OFF unless `E2E_TRACE=1` is in the environment. With it off
 *     nothing is recorded and no `*.trace.zip` is ever written; a failed step
 *     still keeps its screenshot and page text.
 *  2. EVEN WITH IT ON, a typed secret is not recorded: a helper that types
 *     one runs inside `pauseTracingFor`, which stops the trace, throwing
 *     away what it holds, for exactly the typing and the exchange it starts,
 *     and starts a new one after. A NEW ONE STARTS ONLY WHEN THE SECRET IS
 *     GONE FROM THE SCREEN: a snapshot of a page keeps the value of every
 *     input on it, a password box included, so when the work throws (the
 *     sign-in failed with the box still filled), or ends with a password box
 *     still holding something, no new trace starts and none is saved for that
 *     context. The failed step still keeps its screenshot and page text.
 *     (The session cookie that the exchange sets is on the requests after
 *     it; that is what rule 3 is for.)
 *  3. A RUN THAT HOLDS A REAL SIGN-IN NEVER TRACES IN CI. `E2E_TRACE=1` in CI
 *     (`CI` or `GITHUB_ACTIONS` set) with the admin's password or any other
 *     credential given, or with the run pointed at a real project, stops
 *     before a browser opens. The one place tracing in CI may pass is
 *     `traceMayRunInCi`: an emulator-only run (both emulator hosts on this
 *     machine, every project id named a reserved `demo-` one) that holds no
 *     credential, where every person is a seeded fixture.
 *
 * Pure apart from the context it is handed, so the rules are unit tested
 * (scripts/e2e/tests/trace.test.mjs) without a browser.
 */

/** Set to "1" to record traces, on your own machine. */
export const TRACE_ENV = "E2E_TRACE";

function isSet(value) {
  if (value === undefined || value === null) return false;
  const text = String(value).trim().toLowerCase();
  return text !== "" && text !== "0" && text !== "false";
}

/** True only when a person asked for traces. */
export function tracingRequested(env = process.env) {
  return env[TRACE_ENV] === "1";
}

/** True on a CI runner (`CI` or `GITHUB_ACTIONS` set to something other than empty, 0 or false). */
export function inCi(env = process.env) {
  return isSet(env.CI) || isSet(env.GITHUB_ACTIONS);
}

/** An emulator's address on this machine, and nothing else. */
const LOOPBACK_EMULATOR = /^(127\.0\.0\.1|localhost|\[::1\]):\d{2,5}$/;

/** Every name a run can be told its project by. */
const PROJECT_ID_NAMES = ["GCLOUD_PROJECT", "GOOGLE_CLOUD_PROJECT", "FIREBASE_ADMIN_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_PROJECT_ID"];

/** A credential in the environment, each of which is a reason not to trace in CI. */
const CREDENTIAL_NAMES = ["E2E_ADMIN_PASSWORD", "E2E_RECAPTCHA_BYPASS_SECRET", "GOOGLE_APPLICATION_CREDENTIALS"];

/**
 * True when no real project is reachable: Firestore and Auth are both
 * emulators ON THIS MACHINE, and the run names its project, every time it
 * names one, by a reserved `demo-` id (which can never reach a real resource).
 * Two variables that are merely set say nothing about where they point.
 */
export function emulatorOnly(env = process.env) {
  const host = (name) => LOOPBACK_EMULATOR.test(String(env[name] ?? "").trim());
  if (!host("FIRESTORE_EMULATOR_HOST") || !host("FIREBASE_AUTH_EMULATOR_HOST")) return false;
  const projects = PROJECT_ID_NAMES.map((name) => env[name]).filter(isSet);
  return projects.length > 0 && projects.every((id) => String(id).trim().startsWith("demo-"));
}

/** True when the run was handed a password, a bypass secret or a cloud credential, by its secrets or its environment. */
export function holdsACredential(env = process.env, secrets = {}) {
  return Boolean(secrets?.adminPassword) || Boolean(secrets?.recaptchaBypassSecret) || CREDENTIAL_NAMES.some((name) => isSet(env[name]));
}

/**
 * Does this run hold a real sign-in? It does when it was given a credential
 * (the admin's password above all) or is not emulator-only, which means it
 * can reach a real project (the dev project's Firestore and Auth or the
 * deployed dev backend).
 */
export function holdsRealSignIn(env = process.env, secrets = {}) {
  return holdsACredential(env, secrets) || !emulatorOnly(env);
}

/**
 * THE ONE PLACE TRACING IN CI MAY PASS. True only for a run with no real
 * sign-in: emulators on this machine only, a `demo-` project, seeded people
 * only, no credential of any kind.
 */
export function traceMayRunInCi(env = process.env, secrets = {}) {
  return !holdsRealSignIn(env, secrets);
}

/** The sentence a refused run stops with, or null when the run may go ahead. */
export function traceRefusal(env = process.env, secrets = {}) {
  if (!tracingRequested(env) || !inCi(env) || traceMayRunInCi(env, secrets)) return null;
  return (
    `REFUSING TO TRACE: ${TRACE_ENV}=1 on a CI runner that holds a real sign-in (the admin's password or a real project), ` +
    "and a browser trace records what was typed, the session and every screen, so unset " +
    `${TRACE_ENV} for this run and trace on your own machine instead.`
  );
}

/** Throws `traceRefusal`'s sentence, before a browser opens. */
export function assertTracingAllowed(env = process.env, secrets = {}) {
  const refusal = traceRefusal(env, secrets);
  if (refusal) throw new Error(refusal);
}

/** The contexts that are recording, with the options each started with. */
const recording = new WeakMap();

/** Starts a trace on `context` when one was asked for. Returns whether it did. */
export async function startTracing(context, options, env = process.env) {
  if (!tracingRequested(env)) return false;
  await context.tracing.start(options);
  recording.set(context, options);
  return true;
}

/** Is `context` recording a trace? */
export function isTracing(context) {
  return recording.has(context);
}

/**
 * Is a password box anywhere in the context still holding something? A frame
 * that cannot be asked has gone, and a document that has gone cannot be
 * snapshotted, so it counts as clean.
 */
async function aPasswordBoxIsFilled(context) {
  for (const page of context.pages?.() ?? []) {
    for (const frame of page.frames()) {
      try {
        const filled = await frame.evaluate(() => [...document.querySelectorAll('input[type="password"]')].some((box) => box.value !== ""));
        if (filled) return true;
      } catch {
        /* the frame has gone */
      }
    }
  }
  return false;
}

/**
 * Runs `fn` (the typing of a secret and the exchange it starts) with the
 * context's trace stopped. What was recorded so far is DISCARDED, which is
 * what drops the typing. A new trace starts when `fn` ends well and no
 * password box still holds anything, so a trace saved after a later failure
 * holds what happened from the sign-in on.
 *
 * WHEN `fn` THROWS, OR A PASSWORD BOX IS STILL FILLED, NO NEW TRACE STARTS and
 * `saveTrace` then writes nothing for this context: the next snapshot of that
 * page (the failure capture reads its text, and a read is a snapshot) would
 * keep the box's value. Not starting is the whole rule; emptying the box
 * first would not be one, because a form that holds its value in state writes
 * it back.
 *
 * With no trace running it simply runs `fn`.
 */
export async function pauseTracingFor(context, fn) {
  if (!recording.has(context)) return fn();
  // A full stop and start, not a chunk: a chunk restart keeps the network
  // log of the whole trace, and the sign-in request (with the password in its
  // body) stays in it. Stopping with no path throws what was recorded away.
  const options = recording.get(context);
  await context.tracing.stop();
  let result;
  try {
    result = await fn();
  } catch (error) {
    recording.delete(context);
    throw error;
  }
  if (await aPasswordBoxIsFilled(context)) {
    recording.delete(context);
    return result;
  }
  await context.tracing.start(options);
  return result;
}

/**
 * Saves the context's trace to `path` and says whether there was one. With
 * tracing off there is nothing to save and nothing is written.
 */
export async function saveTrace(context, path) {
  if (!recording.has(context)) return false;
  recording.delete(context);
  await context.tracing.stop({ path });
  return true;
}
