/**
 * WHEN THE BROWSER'S FIREBASE CLIENT TALKS TO THE LOCAL EMULATORS, AND WHICH.
 *
 * The browser suite that runs against the Firebase emulators
 * (`npm run e2e:emulators`, see scripts/e2e/README.md) needs the client's
 * Auth, Firestore and Storage pointed at them. That is the only reason this
 * file exists, and it is built so that it cannot be switched on by accident:
 *
 *  1. A BUILD-TIME FLAG. `NEXT_PUBLIC_FIREBASE_EMULATORS` must be exactly
 *     "on". It is inlined into the bundle at build, so a running server cannot
 *     be made to use it. No `apphosting*.yaml`, workflow job that holds a
 *     secret or a real project id, or `.env*.example` sets it
 *     (`tests/firebase-emulator-wiring.test.mjs`).
 *  2. A RESERVED PROJECT ID. The configured project id must begin `demo-`,
 *     Firebase's reserved prefix: a project with that id can never reach a
 *     real resource. Both conditions are checked here, in code.
 *  3. LOOPBACK ONLY. The host is fixed to 127.0.0.1; only the ports come from
 *     the environment, and each must be a plain port number.
 *
 * Pure: `emulatorWiring` and `isEmulatorMode` read nothing but what they are handed, so the rules are tested by
 * execution with both conditions, and the client module only calls them.
 *
 * ONE PREDICATE, TWO USES. `isEmulatorMode` is the two build-time facts (the flag AND a `demo-` project id) and nothing
 * else. The wiring applies it, and so does the one other thing that is allowed to differ in emulator mode: the
 * university-email rule accepts the reserved domain `university.example` (`validateUniversityEmail`), so the emulator
 * suite's seeded person need not carry an address on the university's own domain. With either fact missing, which is
 * every real build, that rule is what it always was. `emulatorModeNow` reads the two facts as literal
 * `process.env.NEXT_PUBLIC_*` (the only form Next inlines at build) for callers that have no input of their own.
 */

export const EMULATOR_HOST = "127.0.0.1";

export type EmulatorWiring = {
  host: typeof EMULATOR_HOST;
  authPort: number;
  firestorePort: number;
  storagePort: number;
};

export type EmulatorWiringInput = {
  flag: string | undefined;
  projectId: string | undefined;
  authPort: string | undefined;
  firestorePort: string | undefined;
  storagePort: string | undefined;
};

function port(value: string | undefined): number | null {
  if (typeof value !== "string" || !/^[0-9]{4,5}$/.test(value)) return null;
  const n = Number(value);
  return n >= 1024 && n <= 65535 ? n : null;
}

/** Whether this build is an emulator build: the flag is exactly "on" AND the project id is a reserved `demo-` one. */
export function isEmulatorMode(input: Pick<EmulatorWiringInput, "flag" | "projectId">): boolean {
  return input.flag === "on" && typeof input.projectId === "string" && input.projectId.startsWith("demo-");
}

/** {@link isEmulatorMode} for the two facts this build was made with, each read as a literal so Next inlines it. */
export function emulatorModeNow(): boolean {
  return isEmulatorMode({
    flag: process.env.NEXT_PUBLIC_FIREBASE_EMULATORS,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  });
}

/** The wiring to apply, or null when the client must talk to the real services. */
export function emulatorWiring(input: EmulatorWiringInput): EmulatorWiring | null {
  if (!isEmulatorMode(input)) return null;
  const authPort = port(input.authPort);
  const firestorePort = port(input.firestorePort);
  const storagePort = port(input.storagePort);
  if (authPort === null || firestorePort === null || storagePort === null) return null;
  return { host: EMULATOR_HOST, authPort, firestorePort, storagePort };
}
