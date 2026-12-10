/**
 * Every step of every spec of the emulator browser suite, by spec, in the
 * order each runs. A spec runs its steps by these exact names, the runner
 * checks that each spec's completion marker names all of them and none was
 * skipped, and `tests/e2e-emulators/AUDIT-CHECKS.md` names a step by the
 * words here (`tests/e2e-emulators-audit-checks.test.mjs`).
 */
export const STEPS = {
  applicant: [
    "a signed-out visitor to an apply page is offered sign-in and a way to make an account",
    "an account is made with an email address and the confirmation is read from the mail catcher",
    "the emailed link confirms the address and a password is set",
    "the university email is confirmed through its own emailed link and the profile is completed",
    "the apply page opens for the new account at the first section not yet done",
    "the shared sections, the course's own and the time step are answered",
    "leaving and coming back keeps every answer",
    "the application is sent and the receipt is in the mail catcher",
    "a sent application cannot be changed, by the page or by a direct request",
    "a second application has the shared sections done, asks for an order and is sent",
  ],
  smoke: ["a seeded member signs in through the login form and reaches the member area"],
};
