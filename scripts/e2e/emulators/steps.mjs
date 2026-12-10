/**
 * Every step of every spec of the emulator browser suite, by spec, in the
 * order each runs. A spec runs its steps by these exact names, the runner
 * checks that each spec's completion marker names all of them and none was
 * skipped, and `tests/e2e-emulators/AUDIT-CHECKS.md` names a step by the
 * words here (`tests/e2e-emulators-audit-checks.test.mjs`).
 */
export const STEPS = {
  smoke: ["a seeded member signs in through the login form and reaches the member area"],
};
