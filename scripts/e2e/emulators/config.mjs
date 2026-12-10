/**
 * The emulator browser suite's fixed facts, in one place: the reserved
 * project id, the ports (not the defaults: other jobs on a machine use
 * those), and the address of every stand-in. Nothing here is a secret and
 * nothing here names a real project.
 *
 * `firebase.browser-spec.json` carries the same four emulator ports; a test
 * (`tests/e2e-emulators-harness.test.mjs`) holds the two together.
 */

/** Firebase's reserved `demo-` prefix: a project with this id can never reach a real resource. */
export const PROJECT_ID = "demo-browser-spec";

export const HOST = "127.0.0.1";

export const PORTS = {
  server: 3106,
  firestore: 8086,
  auth: 9096,
  storage: 9196,
  hub: 4406,
  mailSmtp: 1026,
  mailHttp: 8026,
  /** The fake Claude, beside the site's server. */
  fakeClaude: 3107,
  /** The stand-ins for the AI-writing detector and the reCAPTCHA check. */
  standIns: 3108,
};

export const ORIGIN = `http://${HOST}:${PORTS.server}`;
export const MAILPIT_URL = `http://${HOST}:${PORTS.mailHttp}`;
export const STAND_INS_URL = `http://${HOST}:${PORTS.standIns}`;
export const FAKE_CLAUDE_URL = `http://${HOST}:${PORTS.fakeClaude}`;
export const FIRESTORE_EMULATOR_HOST = `${HOST}:${PORTS.firestore}`;
export const AUTH_EMULATOR_HOST = `${HOST}:${PORTS.auth}`;
export const STORAGE_EMULATOR_HOST = `${HOST}:${PORTS.storage}`;

/**
 * The one password every SEEDED account has. It opens nothing but an account
 * in an emulator that is thrown away with the run, so it is not a secret and
 * says so.
 */
export const SEEDED_PASSWORD = "emulator-only-seeded-password";

/** The web API key the client is built with. The Auth emulator accepts any value. */
export const EMULATOR_WEB_API_KEY = "demo-emulator-api-key";
