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
  lead: [
    "a lead sees an application with the address and the whole of what reviewers wrote, and no block for the outside checks",
    "a direct request for an outside check as the lead is answered as if there were no such page",
    "four decisions are added to Ready to send: accept, let's talk with an https booking link, another course and not this time",
    "a booking link that is not https is refused",
    "one person is put on hold with a reason",
    "sending is locked until a test of that kind has been sent, and each test arrives in the catcher addressed to the lead",
    "sending sends one email to each person decided on, with the booking link's site named",
    "the person on hold is sent nothing, and their page says nothing of a hold",
    "an applicant's page shows their own outcome and nothing of the committee's words",
  ],
  reviewer: [
    "a reviewer's queue lists every sent application by name, with no address",
    "a reviewer reads an application, scores it, notes it, leans, flags it and submits",
    "the queue shows it submitted, and another reviewer sees none of those scores, leans or flags",
    "a link answer is shown as text with a button that opens a new tab and names the site first",
    "no page or response a reviewer received carries an applicant's email address or anything of the two outside checks",
  ],
  smoke: ["a seeded member signs in through the login form and reaches the member area"],
};
