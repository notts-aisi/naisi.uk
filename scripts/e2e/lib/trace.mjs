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
 *     and starts a new one after. (The session cookie that the exchange sets is on the requests
 *     after it; that is what rule 3 is for.)
 *  3. A RUN THAT HOLDS A REAL SIGN-IN NEVER TRACES IN CI. `E2E_TRACE=1` in CI
 *     (`CI` or `GITHUB_ACTIONS` set) with the admin's password given, or with
 *     the run pointed at a real project, stops before a browser opens. The
 *     one place tracing in CI may pass is `traceMayRunInCi`: an emulator-only
 *     run (both emulator hosts set) with no admin password, where every
 *     person is a seeded fixture.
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

/** True when Firestore and Auth are both the emulators, so no real project is reachable. */
export function emulatorOnly(env = process.env) {
  return isSet(env.FIRESTORE_EMULATOR_HOST) && isSet(env.FIREBASE_AUTH_EMULATOR_HOST);
}

/**
 * Does this run hold a real sign-in? It does when it was given the admin's
 * password (`loadSecrets().adminPassword`) or is not emulator-only, which
 * means it is pointed at a real project (the dev project's Firestore and Auth
 * or the deployed dev backend: the facts `loadEnv` and `assertTarget` read).
 */
export function holdsRealSignIn(env = process.env, secrets = {}) {
  return Boolean(secrets?.adminPassword) || !emulatorOnly(env);
}

/**
 * THE ONE PLACE TRACING IN CI MAY PASS. True only for a run with no real
 * sign-in: emulators only, seeded people only, no admin password.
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
 * Runs `fn` (the typing of a secret and the exchange it starts) with the
 * context's trace stopped. What was recorded so far is DISCARDED, which is
 * what drops the typing; a new trace starts when `fn` ends, however it ends,
 * so a trace saved after a failure holds what happened from the sign-in on.
 * With no trace running it simply runs `fn`.
 */
export async function pauseTracingFor(context, fn) {
  if (!recording.has(context)) return fn();
  // A full stop and start, not a chunk: a chunk restart keeps the network
  // log of the whole trace, and the sign-in request (with the password in its
  // body) stays in it. Stopping with no path throws what was recorded away.
  const options = recording.get(context);
  await context.tracing.stop();
  try {
    return await fn();
  } finally {
    await context.tracing.start(options);
  }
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
