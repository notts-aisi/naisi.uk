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
    "a sent application is refused every change by a direct request, in the site's own sentence, and its answers are unchanged",
    "a second application has the shared sections done, asks for an order and is sent",
  ],
  /**
   * Written against behaviour that is not in this build yet, so the runner
   * leaves the file out unless it is asked for (`--arriving`). The table in
   * tests/e2e-emulators/AUDIT-CHECKS.md marks each of these rows pending.
   */
  arriving: [
    "an application from a waiting account is sent, kept out of the reviewer's queue, shown apart to the lead and the admin, and let into review by the admin",
    "no receipt is emailed for an application that is kept back, and one is emailed when it is let through",
    "an admin opens one person's access requirements and a lead and a reviewer see no marker",
    "a link answer must start https:// and a Drive-only question takes only Drive and Docs links",
    "somebody with no profile is sent to finish joining, then brought back to the application",
    "a place sent to a waiting account approves it, recorded with who and when",
    "a test email goes to the sender or the shared inbox and nowhere else",
    "a kept-back applicant is offered Confirm it now beside the sentence about their university email, on Check and send and on their application's page",
    "once the university email is confirmed the staff block says it is ready to let through and counts it, and only an admin lets it through",
    "an application let through after the apply-by date keeps its original sent date and is not late",
  ],
  negative: [
    "a reviewer opening an admin-only page is told there is no form here, and an admin-only request is refused",
    "another person's application, by its id, is answered exactly as one that does not exist, as a page and as a request",
    "a sent application is refused every change by a direct request, in the site's own sentence, and its stored answers are unchanged; the order may change only while one application is on a course still taking them",
    "applying to a closed intake is refused in the site's words, and a draft or invitation intake answers as one that is not there",
    "an Autumn application still opens and draws what its record holds",
    "an intake still switched open after its apply-by day takes an application, says it is late, and the deciders' list shows it after the deadline",
    "a signed-out visitor to an apply page is drawn the sign-in card, and every response asks crawlers not to list it",
  ],
  admin: [
    "testimonials are added with each line's own switch, and only a published one, on the lines switched on, is on the public course page",
    "the two outside checks on one application run on the admin's press and are answered by the stand-ins",
    "email by stage is tested to the admin and then sent once to each person who started and did not send, and the mailbox grows by exactly those",
    "a second attempt to send it, by the button and by a direct request, sends nothing",
  ],
  lead: [
    "a lead sees an application with the address and the whole of what reviewers wrote, and no block for the outside checks",
    "a direct request for an outside check as the lead is answered as if there were no such page",
    "four decisions are added to Ready to send: accept, let's talk with an https booking link, another course and not this time",
    "a booking link that is not https is refused",
    "one person is put on hold with a reason",
    "sending is locked until a test of that kind has been sent, each test arrives in the catcher addressed to the lead, and an invitation to another course waits for its own course's test",
    "sending sends one email to each person whose kind is tested, with the booking link's site named",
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
