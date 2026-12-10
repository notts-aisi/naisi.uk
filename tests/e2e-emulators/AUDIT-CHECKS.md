# What each audit finding is checked by

One row for each finding the site's audits raised on the apply, review and
decide journey, worded as what the site does now. The second column names the
check that holds it: a step of a browser spec in this folder (the spec file,
then the step's own words in quotes), or a unit test that already holds it.
`tests/e2e-emulators-audit-checks.test.mjs` reads this table and fails when a
named spec, step or test file does not exist. A row marked `pending` names a
step in `arriving.spec.mjs`, which is not part of the job's run yet because
the behaviour it checks is not in this build.

| What the site does | Checked by | State |
| --- | --- | --- |
| A sent application cannot be changed by its owner, through any route | `applicant.spec.mjs` "a sent application is refused every change by a direct request, in the site's own sentence, and its answers are unchanged"; `negative.spec.mjs` "a sent application is refused every change by a direct request, in the site's own sentence, and its stored answers are unchanged; the order may change only while one application is on a course still taking them" | held |
| Another person's application answers exactly as one that does not exist | `negative.spec.mjs` "another person's application, by its id, is answered exactly as one that does not exist, as a page and as a request" | held |
| The order of a person's courses can only change while one of their applications is on a course still taking applications | `tests/intake-apply-security.test.mjs` | held |
| A send rechecks every answer against its question as stored | `tests/intake-apply-security.test.mjs` | held |
| A reviewer's pages and responses carry no applicant email address | `reviewer.spec.mjs` "no page or response a reviewer received carries an applicant's email address or anything of the two outside checks" | held |
| A reviewer's pages and responses carry nothing of the two outside checks, and a lead's page has no such block | `reviewer.spec.mjs` "no page or response a reviewer received carries an applicant's email address or anything of the two outside checks"; `lead.spec.mjs` "a lead sees an application with the address and the whole of what reviewers wrote, and no block for the outside checks" | held |
| The outside checks run only on an admin's press, and a caller who is not an admin is told "Not found" whatever is set up | `admin.spec.mjs` "the two outside checks on one application run on the admin's press and are answered by the stand-ins"; `lead.spec.mjs` "a direct request for an outside check as the lead is answered as if there were no such page" | held |
| Nobody reads, reviews or decides their own application | `tests/intakes-who-sees-what.test.mjs`; `tests/intake-review.test.mjs`; `tests/intake-decide.test.mjs` | held |
| A person on hold is told nothing and sent nothing | `lead.spec.mjs` "the person on hold is sent nothing, and their page says nothing of a hold" | held |
| A send is locked until a test of those words has been sent for that course | `lead.spec.mjs` "sending is locked until a test of that kind has been sent, each test arrives in the catcher addressed to the lead, and an invitation to another course waits for its own course's test" | held |
| A second place in a term is an admin's alone, including through an invitation | `tests/intake-second-place-invitations.test.mjs` | held |
| An outcome email is sent only for a decision that still stands | `tests/intake-decision-email-stands.test.mjs` | held |
| The staff pages ask who is calling before loading an intake | `tests/intake-staff-reads-role-first.test.mjs` | held |
| "Book a time" is an https link and its button names the site it goes to | `lead.spec.mjs` "a booking link that is not https is refused"; `lead.spec.mjs` "sending sends one email to each person whose kind is tested, with the booking link's site named"; `lead.spec.mjs` "an applicant's page shows their own outcome and nothing of the committee's words" | held |
| The staff search reads only sent applications' answers | `tests/intake-review.test.mjs` | held |
| An intake that has not been opened answers as one that is not there | `negative.spec.mjs` "applying to a closed intake is refused in the site's words, and a draft or invitation intake answers as one that is not there" | held |
| A signed-out visitor to an apply page is drawn the sign-in card | `negative.spec.mjs` "a signed-out visitor to an apply page is drawn the sign-in card, and every response asks crawlers not to list it"; `applicant.spec.mjs` "a signed-out visitor to an apply page is offered sign-in and a way to make an account" | held |
| In the emulator run nothing is sent to an outside service | `tests/e2e-emulators-blocker.test.mjs`; the runner's own check at the end of every run (`outsideProblems`), which fails the run on any host the server's blocker or a browser recorded | held |
| An intake still switched open after its apply-by day takes an application and marks it late | `negative.spec.mjs` "an intake still switched open after its apply-by day takes an application, says it is late, and the deciders' list shows it after the deadline" | held |
| The answer to deleting your own account lists nothing staff wrote | `tests/account-self-deletion-answer.test.mjs` | held |
| A mail failure is logged by its code | `tests/mail-failure-log.test.mjs` | held |
| Email by stage goes once to each person in the group, and to nobody else | `admin.spec.mjs` "email by stage is tested to the admin and then sent once to each person who started and did not send, and the mailbox grows by exactly those"; `admin.spec.mjs` "a second attempt to send it, by the button and by a direct request, sends nothing" | held |
| A browser trace is never recorded by a run that holds a real sign-in | `tests/e2e-trace.test.mjs`; `tests/e2e-trace-workflows.test.mjs` | held |
| Every build that is not production tells crawlers not to list it | `tests/only-production-is-indexed.test.mjs`; `negative.spec.mjs` "a signed-out visitor to an apply page is drawn the sign-in card, and every response asks crawlers not to list it" | held |
| A public course page shows only published testimonials and only the lines switched on | `admin.spec.mjs` "testimonials are added with each line's own switch, and only a published one, on the lines switched on, is on the public course page" | held |
| The Open button on a link answer opens a new tab and names the site first | `reviewer.spec.mjs` "a link answer is shown as text with a button that opens a new tab and names the site first" | held |
| An application from a waiting account with no confirmed university email is sent, kept out of review and of every count, shown to admins and the lead apart, and let into review only by an admin | `arriving.spec.mjs` "an application from a waiting account is sent, kept out of the reviewer's queue, shown apart to the lead and the admin, and let into review by the admin" | pending |
| No receipt is emailed for an application that is kept back, until it is let through | `arriving.spec.mjs` "no receipt is emailed for an application that is kept back, and one is emailed when it is let through" | pending |
| An admin can open one person's access requirements, each opening recorded, and a lead and a reviewer see neither the answer nor the marker | `arriving.spec.mjs` "an admin opens one person's access requirements and a lead and a reviewer see no marker" | pending |
| A person whose application is kept back has a "Confirm it now" button beside the sentence about their university email, on "Check and send" and on their application's page | `arriving.spec.mjs` "a kept-back applicant is offered Confirm it now beside the sentence about their university email, on Check and send and on their application's page" | pending |
| Once that person confirms their university email, the staff block reads "Email confirmed, ready to let through" on their row and counts it in its heading, and it is still only an admin who lets it through | `arriving.spec.mjs` "once the university email is confirmed the staff block says it is ready to let through and counts it, and only an admin lets it through" | pending |
| An application let through after the apply-by date keeps its original sent date and is not late | `arriving.spec.mjs` "an application let through after the apply-by date keeps its original sent date and is not late" | pending |
| Every link answer starts https://, and a question set to Google Drive or Docs only takes only those two hosts | `arriving.spec.mjs` "a link answer must start https:// and a Drive-only question takes only Drive and Docs links" | pending |
| Somebody with no profile is sent to finish joining first, then brought back to the application | `arriving.spec.mjs` "somebody with no profile is sent to finish joining, then brought back to the application" | pending |
| "Send n now" on a large batch stops in time and says how many are left | `arriving.spec.mjs` is not used: a unit test with a moved clock is named when the other change lands | pending |
| A place sent by a lead or an admin approves a waiting account, recorded with who and when | `arriving.spec.mjs` "a place sent to a waiting account approves it, recorded with who and when" | pending |
| A test email can go to the sender or to the society's shared inbox, and nowhere else | `arriving.spec.mjs` "a test email goes to the sender or the shared inbox and nowhere else" | pending |
