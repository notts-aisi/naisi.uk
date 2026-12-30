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
    "an account with no profile is shown the finish-joining card and cannot start an application",
    "the university email is confirmed through its own emailed link and the profile is completed",
    "the apply page opens for the new account at the first section not yet done",
    "the shared sections, the course's own and the time step are answered",
    "leaving and coming back keeps every answer",
    "the application is sent and the receipt is in the mail catcher",
    "a sent application is refused every change by a direct request, in the site's own sentence, and its answers are unchanged",
    "a second application has the shared sections done, asks for an order and is sent",
  ],
  waiting: [
    "a waiting applicant with an unconfirmed university email is told on Check and send that the application will be read later, is offered Confirm it now beside it, and sends",
    "after sending, the page says the sent date and the same promise with Confirm it now, and the mailbox holds no email for that person",
    "nobody who reads applications is shown it: the reviewer's list and a direct request, the counts, the lead's block with no button, and a direct request from the lead",
    "Confirm it now sends the confirmation to the university address, its link confirms it and offers the way back, and the staff block then says it is ready to let through and counts it",
    "only an admin lets it through, and then the reviewer's list has it and exactly one receipt has arrived",
    "an account with no university address reads the shorter sentence and a form to add one, and a place sent to it leaves it waiting, in the site's sentence",
    "a place sent to a waiting account with a confirmed university email approves it, with who and when, and the person can open their course pages",
  ],
  waitingtwo: [
    "an account with no university address adds one from the form, one email arrives, its link confirms it, and the staff row then reads ready",
    "an account with a mistyped address uses a different one: the old link confirms nothing, the new link does, and a taken address is answered and stored as a free one is, with only the email the send route sends for it",
    "a batch sent with Send n now says how many accounts stayed waiting",
    "a kept-back application whose question changed is refused, then let through anyway by an admin, and the reviewer and the applicant both read the answer under Question changed after sending",
  ],
  details: [
    "an admin sees the access-requirements marker where something was written and none where the box is empty, opening shows the text, and each opening is recorded",
    "an answer changed after sending is marked as updated after sending, with the date",
    "a lead and a reviewer see no marker and no text, in the page or in any response, and a direct request answers as not found",
    "a link question takes only https addresses, and a Google-only one takes only a real Drive or Docs address and refuses look-alikes and a typed port",
    "a test email goes to the sender or to the shared inbox and nowhere else, and the mailbox grows by exactly one each time",
    "the access-requirements box on a sent application's own page is filled in again after sending, saves, is held on reload, and the admin's marker reads updated after sending",
  ],
  negative: [
    "a reviewer opening an admin-only page is told there is no form here, and an admin-only request is refused",
    "another person's application, by its id, is answered exactly as one that does not exist, as a page and as a request",
    "a sent application is refused every change by a direct request, in the site's own sentence, and its stored answers are unchanged; the order may change only while one application is on a course still taking them, and the access-requirements answer, kept apart from the application, is still saved",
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
    "four decisions are added to Ready to send: accept, the waiting list with a line from the lead, another course and not this time",
    "an interview whose Meet link is not https is refused, and nothing is written",
    "one person is put on hold with a reason",
    "a place on a course with no day set for its groups to go out is refused: the decision and Ready to send say so in the site's sentence, its row stays shut once its email is tested, and a direct request is refused in the same words with nothing written or emailed",
    "sending is locked until a test of that kind has been sent, each test arrives in the catcher addressed to the lead, an invitation to another course is not this lead's to send and its row says why, and for an admin it waits for its own course's test",
    "sending sends one email to each person whose kind is tested, and the waiting list's says its one sentence and nothing of places",
    "the person on hold is sent nothing, and their page says nothing of a hold",
    "an applicant's page shows their own outcome and nothing of the committee's words",
    "reviewers added one at a time, with another view opened and the first opened again between them, are all still named on the server",
    "the review of the person on the waiting list stays open on the lead's page, with one line saying so, and the review of the person offered a place is shut in the site's sentence",
  ],
  reviewer: [
    "a reviewer's queue lists every sent application by name, with no address",
    "a reviewer reads an application, scores it, notes it, leans, flags it and submits",
    "the queue shows it submitted, and another reviewer sees none of those scores, leans or flags",
    "a link answer is shown as text with a button that opens a new tab and names the site first",
    "no page or response a reviewer received carries an applicant's email address or anything of the two outside checks",
  ],
  approvals: [
    "one admin approves several waiting accounts one after another, reloading between them, and each card leaves the queue and each stored account is a member, approved by that admin just now",
    "an approval made while a second admin session has the queue open leaves no card for that account on the second session after its own refresh, and leaves the other waiting account there",
  ],
  smoke: ["a seeded member signs in through the login form and reaches the member area"],
  editor: [
    "the intake's lead opens week 1 from Edit on the intake's Weeks tab, and the editor draws it on a page of its own",
    "a section's title typed in place is not stored until Save, and after Save the saved line reads Saved at and the week holds the new title",
    "after a reload the section's title is the one saved",
    "with a title typed and not saved, the browser's Back asks first, and staying keeps the title typed",
    "seen as a participant, the week's list of sections draws one form of each row for the width (the state first in its line beside the sections, a chip above them) and a screen reader is given each row's line once",
    "in the panel, This week sets a section's due, a reading's minutes change and its note is typed through the words slot, and a reflection takes a second question typed in place; after Save the week holds all four, and after a reload the note is drawn again",
    "words typed in a section's opening words are made bold and linked from the text toolbar, saved, and stored as a week's own words with their marks",
    "a section added from the rail and titled, moved up among the sections with its menu, and a reading taken out with its block's menu, are stored by Save in that order, with section 1's title typed before them",
    "in the panel, a task's Fewest words and a written answer's Most words are set and saved, and the week seen as a participant says each range",
    "with a title typed and not saved, See it as draws the week as typed for a participant, Back to editing keeps the typing, and nothing is saved",
    "Mark as ready is off while the week lacks minutes, and once nothing is missing it marks the week ready through its route, which publishes it",
  ],
};
