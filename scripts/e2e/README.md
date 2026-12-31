# e2e auth harness (dev only, local only)

Headless tests that drive the auth/registration surface without a human inbox,
so it stops being hand-verified. Two modes:

- **`npm run e2e`** — against **dev.naisi.uk** (the deployed dev backend).
  The reCAPTCHA-gated `/api/register` batteries and everything that reads
  email bodies skip in this mode; nothing here can make dev send mail.
- **`npm run e2e:local`** — the full suite. `scripts/e2e/run.mjs` builds and
  starts the real app on `127.0.0.1:3100` with Google's always-pass reCAPTCHA
  test secret and SMTP pointed at a loopback **Mailpit**, runs every battery
  against it, and tears it all down. `-- --skip-build` reuses the previous
  local build. See "The local server" below before trusting or changing it.
- **`npm run e2e:browser`**: the BROWSER suite (Chromium only), every spec
  module under `scripts/e2e-fixtures/`: seed each throwaway world, drive it in
  a real browser, tear it down, and prove each manifest reads zero.
  **`npm run e2e:funnel`** is the same runner with `--spec applicant-funnel`,
  the applicant journey (apply, withdraw, re-apply, enrol, drop out). These sit
  beside the batteries above but are a different kind of test and need
  Playwright, which this repo deliberately does not depend on. Against dev the
  reCAPTCHA-dependent legs are SKIPPED and reported (the real widget challenges
  headless Chromium); `-- --local` drives them. See "The browser suite" below.

Plain Node — `node --test`, no new npm dependencies, **zero files under `src/`**
(two exceptions: the optional `FIREBASE_ADMIN_SERVICE_ACCOUNT_ID` hook in
`src/lib/firebase/admin.ts`, inert unless that env var is set, which only
run.mjs does; and `claudeBaseUrl` in `src/lib/ai/claude.ts`, which honours
`ANTHROPIC_BASE_URL` only when it names a loopback address, see "A fake
Claude in local mode"). Nothing here ships to production, so there is no
production guard that can be forgotten. It runs by hand from a laptop, and in CI on every
pull request and nightly (see "In CI" at the end).

```sh
gcloud auth application-default login
gcloud auth application-default set-quota-project <PROJECT_ID>
cp .env.e2e.local.example .env.e2e.local   # no secrets go in it
brew install mailpit                        # only needed for e2e:local
npm run e2e         # against dev.naisi.uk
npm run e2e:local   # everything, against a local server it starts itself
npm run e2e:browser # every browser spec, seeded and torn down per spec
```

`<PROJECT_ID>` is the dev project's id, `REQUIRED_PROJECT_ID` in
`scripts/e2e/lib/env.mjs`.

When you are done, `gcloud auth application-default revoke` removes the
laptop's access to the project entirely.

## What it covers today

| Battery | What it protects |
| --- | --- |
| `uni-email-gate` | `/api/verify-email/send` must refuse a non-Nottingham address, lookalike domains included. |
| `token-negatives` | Tampered signature, edited body, expired token, unsigned expiry extension, and cross-scope replay from all three other token scopes. Nobody hand-tests these, because producing them means forging an HMAC. |
| `password-set` | The server-random throwaway password is really replaced, the old session really revoked, and the recovery re-auth works. |
| `uni-email-stamp` | The two-phase `uniEmailVerifiedAt` stamp (PR #216) and its survival of the password-set session revocation (PR #221). |
| `recaptcha-gate` | The reCAPTCHA gate is actually live on every deployed backend — a junk token must bounce with 400. The one battery that touches production, safe precisely because it fails the gate. |
| `register-enumeration` | Account-enumeration uniformity on `/api/register`. **Local mode only** — see below. |
| `register-email-flow` | **Local mode only.** What `/api/register` puts in the inbox: the emailed magic link is extracted from the captured body and *driven*; the cooldown and the verified-account branch send nothing; the link → session → password chain ends in a working credential; links are absolute; no render artefacts. |
| `uni-email-inbox` | **Local mode only.** Enumeration uniformity extends to the inbox on the uni-email leg: the caller-visible responses stay indistinguishable, the duplicate case sends the already-registered notice with **no verify link** and a masked (never full) account address, the fresh case's emailed token matches the response's, nothing leaks uids or other recipients. |

And the browser specs (`npm run e2e:browser`), which drive whole journeys in
Chromium rather than posting to a route. `SPEC.status` in each fixture module
is the authority on the last column, and `tests/e2e-coverage-map.test.mjs`
prints every unverified spec on each `npm test`, so this table is a summary
rather than the record.

| Spec | What it protects | Verified | Modes |
| --- | --- | --- | --- |
| `applicant-funnel` | The applicant's whole path: the public course page, the sign-in gate on an apply link, a draft that saves and survives a reload, the availability grid under one real drag and under a click and a Shift-click, with every mark surviving a save and a reload, submit, withdraw, pick it back up, the status hub, taking a pre-course seat and leaving it again. | Yes | Both; against dev its 9 reCAPTCHA-dependent steps run only with the bypass secret, otherwise they are skipped and reported |
| `applicant-signup` | Registration end to end: the reCAPTCHA-gated `/api/register`, the emailed magic link driven out of Mailpit, the password set, the university-email verification and the profile completion. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because it clicks links it reads out of the local inbox, and the runner skips it anywhere else |
| `round-authoring` | An admission round built through the console as an admin: create, stages, roles, status, and the applicant-facing apply page that results. | Yes | Both |
| `appointment-queue` | The decision queue: an application decided by an admin and what the applicant is told afterwards. | Yes | Both |
| `membership-console` | The membership year: periods, the current-period pointer, the roster and a grant. | Yes | Both |
| `member-journey` | What an approved member actually does: approval on the Approvals page, the profile and its notification preferences, the membership read, and enrolling on a course. | Yes | Both |
| `register-push` | The facilitator's register: the roster, marking attendance and pushing it, with the participant notes beside it. | Yes | Both |
| `course-hub-groups-go-out` | Groups going out on a term just after decision day: the admin names the course run on the programme's Settings tab, moves it on from draft, hands the people holding a place over (a second press writes nothing), reads the Times view, places each person with the Move to menu, appoints a facilitator, sends the test of Publish's emails and presses Publish with its count. The person placed sees their group and first session, a person moved after Publish sees their new group at once with a card saying the next press emails them, that press sends them "You’ve moved" and tells the group they left, and the facilitator sees their roster and register. Every email is held to the board's words and checked for the meeting link. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the test of Publish's emails goes to the admin's own address |
| `course-hub-lead-week-three` | The lead's third week on the same term, three weeks in (places told, registers marked, one left unfinished, week 1's update): the admin names the running run and hands its people over, appoints a facilitator, reads the Overview (the week, this week's sessions and registers, what needs attention, the newest update), presses Remind and reads its email, reads the Attendance grid and downloads its CSV through the download log, sends a test of an update to one group and posts it with the count on its button. A member of that group reads it on their programme page and a member of the other group does not; every email is held to its words and checked for the meeting link. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the update's test goes to the admin's own address |
| `course-hub-facilitators-week` | A facilitator's week on the same term, three weeks in, with one group's register for the week never opened: the admin appoints the group's facilitator on the Facilitators view, and the facilitator, signed in as themselves, opens the group's page (the roster, this week's session, the register), marks the register in every state it offers, finishes it in the words of the target's ending (it then locks against them), and moves next week's session with a reason and the count on its button. A member reads their own marks only once the register is finished, both members read the change on their programme page, the update's email reaches exactly the group, word for word, with no meeting link, and the lead's Overview, All groups and the group's page show the register finished and the session moved. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because it reads the update's email out of each member's mailbox |
| `course-hub-incubator-pitching-and-teams` | An incubator's pitching week and its teams on the same term, at a point of its own: the form's one programme is an incubator three weeks into its run, its one weekly group of five told by Publish, and week 3 its pitching week. The admin approves the five and names the run on the programme's Settings tab; three of them pitch (alone on one of the week's readings, as a pair on a paper typed in, alone again), read each other's pitches and pick the ones they would join up to the limit, and a pick past it is refused in the page's words; the pitching read answers what each page drew and refuses the lead; the lead's Pitches view counts who would join each and names nobody who picked; on the Teams tab the lead makes teams from two pitches, moves the one person left over with the Move to… menu, sends the team email's test to themselves and tells everyone with the count on its button. Each person's email names their own team, word for word, and nobody else's, and no email carries the meeting link. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the team email's test goes to the admin's own address |
| `course-hub-leaving` | Leaving the programme by both doors, on the same term in week 4 (every register so far finished) and on a second run past its last session. One person leaves from their programme page: a title typed wrong is refused by the page and by the route, and they read the page that says they left and when, and nothing else, at the notes and reading list addresses too, with their group and its link gone from their programme page and Home, and a card on My programmes that says only that they left. A second gives the place back with "I can’t make it" on an application page opened before their place became a group, which a fresh look no longer offers. The leave's email is read word for word, with no reason and no link; the facilitator sees both last with the day on Home, the group page and a read only register; the lead reads each reason on the Overview and nowhere else, and the grid, its CSV, the board and Remove treat both as left. On the run past its end neither door offers leaving, and a press is refused in leaving's words. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because each leave's email is read out of the leaver's mailbox |
| `course-hub-week-one-before-groups` | Week 1 before groups go out, on the same term just after decision day with its weeks 2 to 6 published and week 1 not written. The admin names the run and moves it on from draft, sets the day groups go out and loads Start here and the Glossary; as the programme's lead, writes week 1 on the Weeks tab (a synthetic week in the guide's shape, read, saved as a draft, which makes its page, previewed as a fellow) and marks it ready, which publishes it. A person holding a place reads only that their group is on its way until then, and then opens week 1 from Home and My programmes before anybody is handed over, reads Start here and the Glossary from it (its find box filters by a term's definition too), ticks a source and writes a reflection that are there after a reload, and finds week 2 and the groups shut. Somebody who gives their place back and somebody who never held one are refused in the pages' and the routes' words. After the hand-over, placing and Publish with its test, week 1 gives the group's due day with the tick and the reflection kept, and no email carries the meeting link. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because Publish's test goes to the admin's own address |
| `course-hub-before-survey` | A programme's before survey on the term's first day, Publish having told everybody their group and no group met yet. The admin names the run, appoints a facilitator, makes the survey from its template on New survey (which then offers no second), changes its words, sends a test to themselves (read word for word, its link keeping nothing) and emails everybody holding a place their own link, after which the questions are fixed. One person answers every kind of question through their link signed out, the percentage by keyboard, and stops the follow-ups on the page that says they answered; one answers from the card on Home; one answers signed in inside the programme. The lead's results give totals with n and the response rate and the comments with no name; the facilitator is refused them and the download; the Answers tab, its opening recorded first, and the download with names agree and the download is logged; See who opens one bar's people, recorded first, one question's file names nobody, and the survey's log says who opened what and never whose; the reminder, after its own test, reaches only the person who has not answered; Close it now ends it. No email carries an answer or the meeting link. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the tests go to the admin's own address and each person's link is read out of their mailbox |
| `course-hub-programme-end` | A programme's end, on the same term at two points of its own: its last week, with its one group's last session tonight, and past its run's last session, with every register finished and somebody who left in week 3. In the last week the admin names the run, appoints the group's facilitator, makes the survey at the end from its template, sends a test to themselves and emails the person holding a place, whose Home then says tonight is the last session with the survey at the end under it, after tonight and what's next. After the last session the admin, as the programme's lead, sets the rule for who finished on Settings, appoints a facilitator, and on the Overview reads who finished by the rule with the person who left apart, ticks one more with the counts and the list agreeing, previews the first certificate and its email, sends a test to themselves and then the certificates, one email a person as the button says. The person who finished reads that they did, their certificate and what they keep, turns its link on and downloads its PDF; a stranger reads only what the certificate says and is refused the PDF, and a certificate whose link is off shows the same calm page as a code nobody has; the person who did not finish reads that the programme has ended and nothing about finishing; the person who left reads only that they left. No email carries the meeting link. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the survey's and the certificates' tests go to the admin's own address and each certificate email is read out of its owner's mailbox |
| `course-hub-check-in` | The check-in at the end of a session, on the same term three weeks in with one group of five whose session is under way: the admin names the run and appoints the group's facilitator, whose register offers the check-in on the session's day and counts the five once they are marked; opening it emails each a notice with a link of their own and none to the facilitator; two answer by their links, on its own page with the box at the top, and one signed in from the code the facilitator shows; a member who has not answered sees it on Home; the facilitator's card counts who has sent it and never who, and once closed shows the totals from three answers and no comment; once closed it is off Home and its link says so. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because each person's link is read out of their mailbox |
| `course-hub-draw` | The draw, on the same term three weeks in with one group of two whose week 3 session is under way and weeks 3 and 4 each giving out a pathway and a case study: the admin names the run and appoints the group's facilitator, whose group page card is about week 4 during the session and opens the draw on it; the draw page opens on week 4 with every week that gives something out in its Week picker and says tonight's slips go in here; two people's slips are copied in and saved ("2 of 3 have a pathway and a case"); a member reads their case on their week 4 page and nobody is emailed; week 3, the session's own, says it is the week people are working on now and Save asks before it changes anything; and leaving with a change not saved asks first. | Yes | Both |
| `messages` | Messages, on the same term three weeks in with everybody told their group, its form made the current term by the seed (a decision day later than any other form's on the server): the picker reads that term and offers the admin the programme's people; the admin names the running run, which gives its groups their tags, opens Messages from the programme's Messages tab set to its people (three people, all to be emailed, as a programme notice, with "Also post it on the programme's page" on) and reads See who; Send waits for a test, which reaches the admin's own address alone, marked as one, with no notice line; the send emails each of the three one notice saying why it reached them and nobody else, posts the message on the programme's page with what its email did, and leaves a record of the send with no address in it; Sent lists the send with who it reached by name and no address; and the run's home opens Messages set to the programme's people holding a place from "Email the whole cohort". | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the test goes to the admin's own address and each notice is read out of its person's mailbox |
| `course-hub-week-review` | A week's review, an admin's page, on the same term three weeks in with its weeks written as blocks: the admin names the run and appoints Group A's facilitator; the Weeks tab offers Review beside each week whose first session has started and none beside week 4; the review says what would be sent before any press (one written answer, two reflections, one not included yet); who might need a hand is read from the site's own records with where each line came from; asking the facilitator to have a word with somebody makes one task with fixed words and no reason, which the facilitator finds on My Work; Review with Claude, pressed once, brings back draft grades, a theme and a hand (in local mode the fake's, asked its three asks once each with nobody's name in them); on the week's Notes one waiting draft is saved to a person's notes, another discarded, and Draft this week's notes, pressed once, drafts the one person left; next term's page suggests the saved note's person for facilitating. | Yes | Both |
| `course-hub-work-loop` | The work loop on the same term three weeks in, two people in Group A with week 3 submitted and a written answer each: the admin names the run and appoints Group A's facilitator, who opens each answer from Feedback to write on the group's page (the reading view of the person's week, at the answer, drawing no rating for a facilitator) and saves feedback on it, emailing nobody; the admin, as the programme's lead, rates one answer for the team and reads the rating under What the team said; the programme's Overview lists both pieces under Feedback to send with the press locked until a test, the test reaches the admin alone, and the batch sends one email a person, each saying who left feedback and on what, with a link to the week's Feedback and none of its words, and nobody else in the term is emailed; the person follows the email to their week page and reads the feedback signed as their facilitator's and none of the rating, and the old feedback page lands on the same Feedback. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the batch's test goes to the admin's own address and each email is read out of its person's mailbox |
| `course-hub-sessions-and-work` | A group's sessions and a week's work, on the same term three weeks in with Group A's week 3 register never opened and weeks 1 to 4 written as blocks: the admin names the run and appoints Group A's facilitator. A member presses Can't make it on their next session's ticket, then answers Can you make this time most weeks? with Most weeks, not all, ticking the week after (the one the ticket recorded already ticked), and the register says so to the facilitator; the register leads to week 3's session report before it is finished, and the facilitator finishes it, follows its link to the session report and sends one. The member writes week 4's written answer and sends it with Send my answer (the week stays open), then changes it before the session, and the facilitator's reading view of the member's week still shows it as sent. The programme's lead opens the Surveys tab from the programme's head and follows its Overview's "Read the report" to the session reports, and reads the report there, with names, and the Attendance tab. Then the fixture starts the group's week 4 session: the member's page says the group met, a reflection and a changed answer sent now each say how many minutes after the session, the facilitator's reading view, page of one question (the group's reflections with names) and group page say "Late" with how late and show the answer as it stood at the session, and another fellow of the group reads none of it, nor through the older pages' addresses, which forward to those pages. | Yes | Both |
| `course-hub-group-time` | One way to change a group's time, on the same term three weeks in with every register of Group A's first three weeks finished: the admin names the run and hands its people over, then opens Group A's page from the Groups tab (how it meets, every week with its date and state, its people for the week). The admin moves week 4 by an hour from Change this week, reading What will happen from the route's preview first, and the button names the move and how many it emails; each of the group's people gets the move's email with its subject and no meeting link. The admin puts week 4 back as usual, the group told again, then changes the group's regular day from week 5 with From a week onwards: week 4 keeps the date it had, the met weeks are unmoved, week 5 is on the new day, and the notice reaches the group. The History tab, under Time and room, lists the three changes newest first with their reasons. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because each change's email is read out of the group's people's mailboxes |
| `course-hub-remind` | Who has done a week, and Remind by hand, on the same term three weeks in with its weeks written as blocks, week 1 counting its readings, reflections and written answer, and Ada's week 1 all done before her group met: the admin approves the facilitator and Ben, names the run and appoints the facilitator to Group A. The facilitator opens week 1 on their group page ("1 of 2 have done week 1"), previews Remind (Ben alone, never reminded, the email word for word) and sends it; Ben's mailbox holds the one email, in its words and with no meeting link, and nobody else's holds any. The panel then says when Ben was last reminded and by whom, and warns before a second reminder. Ben, signed in, finishes week 1 on its page, and the facilitator's page says everybody has done it, with nobody left to remind. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the reminder is read out of the fellow's mailbox |
| `course-hub-programme-surveys` | A programme's Surveys tab as its lead reads it, on the same term six months past its run's last session, with the records its surveys would hold by then: the before survey and the survey at the end (paired) each answered by four of five, the follow-up at 6 months answered by two of the three who ticked its box, and three weeks of check-ins each fixed as the scheduler fixes a week. The admin names the run and opens the tab from the programme's head: the Overview's five cards count each view, the usefulness chart shows the weeks with enough answers and a dot for the rest, what was unclear moves between the weeks that show, and who came is the registers' count. Before, End and Follow-ups each list their survey with its count and closing day and lead to its results under the tab; Check-ins draws every week newest first as its floors allow (comments from five answers, totals from three, too few, none) with each group's check-in for an admin; End says what changed between the paired surveys, how it went, the facilitator line and what people wrote, with its links to Ratings and the anonymous form's answers. No page names anybody. | Yes | Both |
| `course-hub-explainers-and-lead-notes` | An explainer and a lead's notes, on the same term three weeks in: the admin makes a waiting account SU-recognised committee on its member page and the programme's lead on the Settings tab (every grant on the real pages, none by the fixture), schedules an explainer with a typed topic from week 3's review for Group A's next session, given by that lead; the group's facilitator reads it on Home's ticket; the admin cancels it, its task closes and the ticket is clear; the lead, signed in, reads the note about a person kept for leads beside their weeks and never the one kept to admins, and adds, changes and deletes a note of their own. | Yes | Both |
| `course-hub-edit-a-week` | One block of a live week changed where it stands, on the same term three weeks in with its weeks written as blocks, Ada having ticked week 3's first reading and written in it and Cleo having written in it: the admin makes a waiting account the programme's lead on the real pages and appoints a facilitator. The lead opens week 3 on the Weeks page (the week as it reads, live, with the count beside each block), opens the reading in its side panel (the week is then theirs alone), fixes its title and saves it for every group, telling nobody; Ada still reads it ticked under its new title. The lead gives the same reading a new address, sends themselves the notice's test, then tells the people who have started the week, and the count on the button is the emails sent, none with the meeting link and none to the lead. A second admin opens the week while the lead has a panel open and reads the lead's name with every editing control off. The lead's history lists every save, compares the first with now and restores it, and Ada's tick is still there. A facilitator and a member are refused the page, its history and the editing routes. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the test goes to the lead and the notice to the people who have started the week |
| `events-rsvp` | A guest RSVP against a real event, through the public event page to the submitted confirmation, with the services page the privacy policy points to read on the way. | Yes | Both |
| `events-at-the-door` | An evening at the door, driven by the event's organiser, a member the admin lets draft events on their page: two events of theirs, one under way with two people holding a place (one a guest) and its survey switched off, one for chosen people (one person by name, and whoever came to the first) with a request waiting. The organiser finds both on Manage events, reads who is asking on Sign-ups with no address and approves them, opens the door and is shown numbers and no names; the admin checks the two in on the door list at a phone's size; the organiser presses Send it now, which sets the standard questions up and emails each person who came their own link, saves the other event's survey (which sets it up) and sends a test to their own address, and invites the one person new since, who finds it on Home; the admin reads that person's Events card. | Yes | Caught-mail modes only: it declares `requiresCaughtMail`, because the approval, the survey's emails and the test are read out of Mailpit |

## Safety properties

These are deliberate and enforced, not aspirational:

- **It cannot touch production.** `lib/env.mjs` exact-matches the target origin
  against an allowlist and names the production origins explicitly so aiming at
  one fails loudly. The Admin credential is pinned to one project id
  (`REQUIRED_PROJECT_ID` in that file): the configured project id must equal
  it, and the account that signs custom tokens must belong to it, so a copied
  env file cannot silently re-aim the harness.
- **It grants no privileges on the dev project.** Accounts it creates are bare
  Auth users, or (in the Phase 2+ batteries) users with a seeded document
  whose role is hard-coded to `pending` — the lowest role there is, which
  grants access to nothing. The design brief caps any future fixture ladder at
  `member`. The only places a role above `pending` is ever written are
  `lib/personas.mjs` and `lib/personaWorld.mjs` (the records the personas hold
  roles on), for the per-persona route battery, and they can only write to a
  **Firestore emulator**: every exported function in both refuses first
  unless `FIRESTORE_EMULATOR_HOST` names a loopback host (the world takes that
  test from the persona module rather than keeping its own), the fence guard
  imports both modules with the variable unset and proves the refusal, and the
  elevated personas' Auth accounts on dev are bare harness accounts with no
  document at all. `run.mjs` starts that emulator and a second copy of the
  build on `:3101` pointed at it, and kills both with the run. See "The
  persona battery" below.
- **Firestore access is allowlisted to three collections** — `users`,
  `emailVerifications`, `registrations` — and nothing else. Phase 1 held the
  line at "no Firestore handle at all"; Phase 2 needed reads/seeds to prove the
  two-phase stamp, and Phase 3 added *delete-only* access to the signup tracker
  so route-created accounts don't leave ghost rows. Every write is namespaced
  to harness accounts and ledgered for teardown. The one file held to a list
  of its own is `lib/personaWorld.mjs`, which writes the persona battery's
  records to the emulator only and nowhere else; its collections are declared,
  each with its reason, in the fence guard. Enforced offline by
  `tests/e2e-no-privilege-grants.test.mjs` under `npm test`, which also calls
  the real `assertTarget()` against a battery of production spellings
  (userinfo tricks, trailing dots, `www.`, uppercase) rather than
  pattern-matching the allowlist's source.
- **It cannot cause real email, and the guard is a proof rather than a
  promise.** In dev mode every address the batteries submit is rejected before
  the route reaches a send, and the uni-email leg is seeded directly instead of
  calling the send route. In local mode run.mjs forces the server's SMTP onto
  the loopback Mailpit. Fixture addresses are `.invalid` (RFC 2606 — no DNS, no
  inbox) except the uni-leg's `e2e-…@nottingham.ac.uk` fixtures, and *those*
  are gated on evidence: before using a real-domain address, `uni-email-inbox`
  sends to a `.invalid` probe and requires it to land in Mailpit, skipping if
  it does not. An env-var check alone would not do: the variable can be set by
  hand while the target is an ordinary `npm run dev` server, which can hand a
  message to a real sender.
- **Every uid- or address-taking helper re-checks the namespace**, so no single
  mistaken argument can reach real data. `deleteHarnessUser` and
  `sessionCookieForUid` resolve the account and refuse anything outside
  `e2e-…@e2e.invalid`; `deleteRegistrationRow` re-reads the row first;
  `deleteEmailVerificationsFor` matches the two fixture namespaces in full
  rather than a bare `e2e-` prefix (which would also accept a real address
  that happens to start with it).
- **Crashed runs get swept.** Cleanup lives in each battery's `after()` hook,
  which a killed process never reaches, so `e2e:local` also sweeps harness
  accounts older than an hour at start-up — old enough that it can never touch
  a concurrent run.

## Credentials — nothing permanent on disk

`.env.e2e.local` holds **no secrets**. It carries the target, the project id,
and the web API key, which is public by design (it ships in the client bundle).

- **Authentication** is Application Default Credentials, not a downloaded
  service-account key. A key file is a permanent credential in plaintext that
  any process running as you can read; ADC is a token you can revoke with one
  command. This also matches how the deployed app authenticates — see the
  `applicationDefault()` fallback in `src/lib/firebase/admin.ts`. The harness
  **rejects** a `FIREBASE_ADMIN_PRIVATE_KEY` in its config so a key cannot
  quietly come back.
- **`EVENTS_TOKEN_SECRET`**, the secret the target server signs magic links
  with, is what the token batteries need. Against a deployed target the
  harness fetches it at runtime (`getTokenSecret` in `lib/env.mjs`), which
  needs a credential allowed to read it, and holds it in memory only. Without
  access the token batteries skip rather than fail.

Two gotchas that cost an afternoon, recorded so they don't again:

1. The secret must be the one the **target server** runs with. Mint with any
   other value, a local development one for example, and every token is
   rejected. The positive control in `token-negatives` diagnoses exactly this:
   a validly-signed token for an unknown doc id must return **404**, not 400.
2. `createCustomToken` cannot sign under user ADC without help: it asks IAM to
   sign as a service account instead. So whoever runs the suite must be allowed
   to sign as that account (`roles/iam.serviceAccountTokenCreator` on it), and
   the ADC **quota project must be the dev project**. With either missing the
   call fails with an `iam.serviceAccounts.signBlob` denial.

## The local server (`npm run e2e:local`)

`run.mjs` is the only supported way to run the register/Mailpit batteries, and
its job is mostly refusing to do things:

- **Loopback or nothing.** The server is started with `-H 127.0.0.1` (Next
  otherwise binds every interface) and Mailpit is bound to `127.0.0.1` on both
  its SMTP and HTTP sockets. A captcha-relaxed registration endpoint must never
  be reachable from another machine.
- **The relaxation lives only in the child process's environment.** Google's
  published always-pass test secret and the Mailpit SMTP override are injected
  into the spawned server's env; no env file is written and nothing deployed
  reads this script. run.mjs also *refuses* a server already listening on the
  port, because it cannot know what environment that process carries.
- **A browser needs the other half of the relaxation.** The fetch batteries
  post a junk token string and the always-pass secret accepts it. A browser
  cannot: the client widget yields no token without a site key, and once a
  secret is set the server treats a missing token as a refusal, so every
  reCAPTCHA-gated route answered the funnel's first run with "recaptcha
  refused". Google's published test *site* key does not help either (it is a
  Checkbox key and the widget renders as Invisible, which fails with "Invalid
  key type"). So run.mjs inlines a non-empty, self-describing site key so the
  widget mounts, and the browser specs serve a stub `api.js` from Playwright
  (`lib/browser.mjs`, `stubRecaptchaOnLoopback`) that calls back a fixed
  token. The stub arms only when the target is loopback; against dev the real
  widget runs against the real secret. A spec waits for the widget to mount
  (`waitForRecaptchaWidget`) before every gated press, because a person takes
  seconds to press Start and a spec takes milliseconds, and the third run
  lost to that race. The site key is part of the build marker, since it is
  inlined at build time.
- **Dev project asserted on the EFFECTIVE environment**, not just the file.
  Next resolves `process.env` > `.env.production.local` > `.env.local`, and the
  child inherits this shell, so a check of `.env.local` alone would miss a
  value exported in the shell. Both project ids must resolve to the dev project
  (`DEV_PROJECT` in `run.mjs`) wherever they come from, a
  `FIREBASE_ADMIN_PRIVATE_KEY`/`CLIENT_EMAIL` from *any* source is refused,
  `FIREBASE_ADMIN_SERVICE_ACCOUNT_ID` must name a service account in that
  project, and a `.env.production*` file, which would outrank everything
  validated, aborts the run. Both project ids are then also *forced* in the
  child's env, so a future relaxation of a check still cannot re-aim it.
- **Per-run token secret.** `EVENTS_TOKEN_SECRET` is a fresh random value
  handed to both the server and the test process (`E2E_LOCAL_TOKEN_SECRET`),
  so local runs never touch Secret Manager and a stale secret cannot cause a
  silent mismatch. `lib/env.mjs` refuses the local secret when the target is
  not loopback.
- **The build is part of the run.** `NEXT_PUBLIC_APP_URL` is inlined at build
  time, so emailed links only point at the local server if the build was made
  for it — hence the build marker in `.next/` and the `--skip-build` guard
  that rebuilds when the marker disagrees. run.mjs refuses to build while
  something (a dev server) is listening on :3000, because `next build`
  clobbers the `.next` that server is running from.
- **Serial test files.** Batteries share one server and one mail catcher, so
  run.mjs passes `--test-concurrency=1`; mail assertions are additionally
  per-recipient (addresses embed the run id) so leftovers can never satisfy a
  wait.
- **Mailpit reuse is settled, not assumed.** A third gotcha, found by running
  the suite back-to-back: a *shutting-down* Mailpit still answers HTTP for a
  moment, so a single liveness probe made the next run decide to "reuse" an
  instance that then vanished (`ECONNREFUSED` on the first mailbox wipe). Two
  fixes, both kept: the runner now probes twice across a gap before reusing,
  and waits for its own children to actually exit rather than returning while
  one still holds the port. If Mailpit disappears anyway, the mailbox wipe
  restarts it instead of failing the run.
- **If a run is SIGKILLed, clean up by hand.** The teardown paths handle a
  normal exit, `fail()`, and SIGINT/SIGTERM — but nothing survives `kill -9`,
  so a hard kill (or a CI harness reaping the process group) orphans the
  server on `:3100` and possibly Mailpit on `:8025`. The next run then refuses
  with "already listening on :3100", which is correct and not a bug. Fix:
  `kill $(lsof -ti TCP:3100 -sTCP:LISTEN)`, same for `8025`. Symptom worth
  recognising: a run that reuses an *orphaned* Mailpit can have it vanish
  mid-suite, and the mail batteries then skip with "Mailpit is not answering"
  rather than failing — green-looking output that proved nothing.
- **It only kills what it started.** run.mjs reuses a Mailpit that is already
  running and leaves it alone; it spawns (and later kills) one only when none
  is there. So to *read* the captured mail after a run — Mailpit's DB is
  in-memory and dies with the process — start it yourself first (`mailpit`)
  and then run the suite; the UI at <http://127.0.0.1:8025> survives, and
  that is the "preview the emails" experience the original design brief
  wanted, on loopback instead of on dev.naisi.uk.

What a local run leaves behind on the **dev** project, honestly: the register
route increments `signupMetrics` daily counters and appends `emailSends` log
rows (both admin-dashboard surfaces; the rows are self-identifying —
`e2e-…@e2e.invalid` / `NAISI (e2e)`), and those are NOT cleaned up because the
harness's Firestore allowlist deliberately excludes those collections. The
Auth users, `registrations` rows and `emailVerifications` docs it causes ARE
cleaned up. This is the same residue a human testing registration against dev
leaves, minus the accounts. The browser sign-up spec (`applicant-signup`) drives
the same route and therefore leaves the same `signupMetrics` counters a fraction
higher, for the same reason and with the same excuse: a shared daily counter
cannot be drained without corrupting a real number. It does sweep its
`emailSends` rows, along with its `emailVerifications` tokens, its
`registrations` row, its subscription rows and the account itself, so the
counters are the only thing a run of it leaves behind.

### A fake Claude in local mode

The site's own Claude features (a note's draft, a week's review, the
end-of-week notes and the rest) all leave through one door,
`src/lib/ai/claude.ts`. In local mode they never reach Anthropic: `run.mjs`
starts a fake Claude in its own process on `127.0.0.1:3102`
(`scripts/e2e/lib/fakeClaude.mjs`), the way it owns Mailpit, and forces two
variables on the servers it starts (`:3100` and the persona server on
`:3101`), shadowing anything in the shell or `.env.local`:

- `ANTHROPIC_API_KEY` is `FAKE_CLAUDE_KEY`, which is not a key: Anthropic
  would refuse it, and the fake refuses any other.
- `ANTHROPIC_BASE_URL` is the fake's address. The door honours that variable
  only when it is plain http to `127.0.0.1` or `[::1]` (`claudeBaseUrl`), and
  gives the client Anthropic's address otherwise, so nothing a deployed
  backend holds can point its key anywhere else, and nothing on a deployed
  backend's loopback answers as Claude. `tests/claude-base-url.test.mjs` pins
  that rule by execution, keeps the variable out of every `apphosting*.yaml`
  and keeps every Claude variable out of the workflows.

So a local run costs nothing and says the same thing every time. Against a
deployed target (dev.naisi.uk) nothing here applies: the backend keeps its
real key and the real model, and a spec there accepts a draft or any of the
site's calm reasons and never asserts Claude's words.

**What it answers.** `CANNED` in `fakeClaude.mjs` holds one entry per caller,
recognised by the schema's top-level `required` keys and a phrase of the
system prompt, with an answer built to pass that caller's own checker:

| Caller | Stands in for | Routes that reach it |
| --- | --- | --- |
| `coursework-note-draft` | `askForNoteDraft` in `src/lib/courses/coursework/claude.ts` | a profile's note draft, a programme person's note draft, a week's end-of-week note draft (`.../weeks/[weekId]/notes/draft`) |
| `week-review-grades`, `week-review-themes`, `week-review-hands` | `askForGrades`, `askForThemes`, `askForHands` in `src/lib/courses/weekReview/claude.ts` | Review with Claude (`.../weeks/[weekId]/review`) |

The explainers (`.../weeks/[weekId]/explainers`, `.../explainers/[explainerId]`)
send nothing to Claude, so they need no answer. Every other caller (the
applications' reads after the first one (the second pass, with a committee), intake, arrangements, invitation notes, placement notes,
a facilitator's case, a week's best answers) has none yet: the fake answers it
400, which the site says as "Claude couldn't answer just now. Try again.", and
prints a loud block in the run's output naming the schema and the start of the
system prompt. A spec that presses one of those fails on purpose until it is
added.

The words are `FAKE_CLAUDE_WORDS`: a note's draft (with "the fellow", which the
site puts back as the person's first name), a grade of 7 for every written
answer, one theme on the first part citing every answer and report sent and no
check-in, and one hand for the first fellow sent, resting on their own
answers. Where a checker holds an answer to what was sent, the answer is
built from the request's own message, so it never cites an id that was not
sent.

**How a spec uses it.** Local mode is the fake, so the usual
`const deployed = origin !== HARNESS_LOCAL_ORIGIN` decides it:

```js
import { FAKE_CLAUDE_WORDS, fakeClaudeRequests } from "../../scripts/e2e/lib/fakeClaude.mjs";

const asked = deployed ? 0 : (await fakeClaudeRequests()).length;
// ... press the button, wait for its answer ...
if (!deployed) {
  // the page shows FAKE_CLAUDE_WORDS (with the person's name where the site puts it back)
  const sent = (await fakeClaudeRequests()).slice(asked);
  assert.deepEqual(sent.map((r) => r.caller), ["coursework-note-draft"]);
  assert.ok(!sent[0].message.includes(person.displayName)); // what would have gone to Anthropic
}
```

`fakeClaudeRequests()` reads the fake's log (`GET /fake/requests` on the
address run.mjs hands the specs as `E2E_FAKE_CLAUDE_URL`): every request the
servers sent since the run began, in order, each `{ at, caller, model,
required, system, message }`, with `caller` null for one it did not
recognise. The log spans the whole run, so take its length before the press
and read what came after. `coursework-notes` is the worked example: it
presses Claude's draft, holds the box to the fake's words with Ada's name put
back and reads that no name or address of hers was sent; `course-hub-week-review`
holds that drawing the review and the notes sends nothing, then presses Review
with Claude and Draft this week's notes once each and reads the fake's answers
on the page.

**Adding a canned answer for a new caller.**

1. Add an entry to `CANNED`: `caller` (a name for the log), `source` (the
   file and function it stands in for), `required` (the schema's top-level
   `required` keys), `system` (a phrase of the system prompt no other caller
   has), `routes`, and `answer(message)`, returning the object Claude would
   send. Read the caller's checker first: if it holds the answer to ids or
   labels that were sent, build them from `message`, as the week review's
   entries do. Put any words a spec will assert in `FAKE_CLAUDE_WORDS`.
2. Add a case to `tests/e2e-fake-claude.test.mjs` that drives the caller's
   REAL ask (its exported function, built from real input where the input is
   built by a pure function) through the real door against the fake, adds the
   caller to `DRIVEN`, and holds what the checker kept. The suite fails while
   a `CANNED` entry has no case, so the two land together, and a later change
   to the caller's prompt, schema or checker fails `npm test` rather than a
   browser run.
3. Run `node --test tests/e2e-fake-claude.test.mjs`, then the spec in local
   mode.

## The browser suite (`npm run e2e:browser`)

Browser-driven runs over whole journeys, so a dress rehearsal is one command
rather than an afternoon of clicking. Different in kind from the batteries
above: those are `fetch()` against routes, these are Chromium driving the
actual pages.

`scripts/run-e2e.mjs` is the runner for all of them. It walks
`scripts/e2e-fixtures/`, seeds each selected spec's world, drives the spec
files, tears every fixture down and proves each manifest reads zero.

**The exact sequence:**

```sh
# one-time, per machine (see "Credentials" above for the gcloud half)
cp .env.e2e.local.example .env.e2e.local
npm install --no-save playwright     # NOT a dependency: see below
npx playwright install chromium

# what it can run
node scripts/run-e2e.mjs --list

# every spec, against the deployed dev backend
npm run e2e:browser

# one spec (or several, comma-separated)
npm run e2e:browser -- --spec applicant-funnel
npm run e2e:funnel                           # the same thing, named

# against a server the run starts itself (captcha relaxed, SMTP on loopback)
npm run e2e:browser -- --local
npm run e2e:browser -- --local --skip-build  # reuse the previous local build

# against a loopback server that is ALREADY RUNNING (somebody else's --local,
# or one started by hand). Nothing is built or started; the reCAPTCHA stub
# still arms, because the origin is loopback.
E2E_TARGET=http://127.0.0.1:3100 node scripts/run-e2e.mjs --spec applicant-funnel

# fewer or more fake applicants (1 to 10, default 5)
npm run e2e:funnel -- --applicants 2

# the applicant-funnel fixture on its own, to click around it by hand
node scripts/seed-fake-applicants.mjs up
node scripts/seed-fake-applicants.mjs status   # the manifest, right now
node scripts/seed-fake-applicants.mjs down     # must end with total: 0
```

**Two modes that touch nothing but leftovers.** `--teardown` reads the ledgers
in `.e2e-state/` and tears down exactly what they name (no build, no browser,
no admin account), exit 1 if any row is left behind; the CI jobs run it as a
step with `if: always()` after the specs, because a CANCELLED runner is killed
before the runner's own `finally` finishes and the machine goes with the
ledgers. `--sweep
<runId,...>` is for when the ledgers are gone too: every fixture row embeds its
run id in the document id, a derived field or a harness address, so
`scripts/e2e/lib/sweep.mjs` scans the fixture collections for the ids and
removes the matches and the matching harness accounts, through the same doors
as a fixture. The run ids are in the cancelled job's log, on the `Seeding
fixture <id>` lines.

**A spec module is one file.** Everything directly in `scripts/e2e-fixtures/`
except `core.mjs` exports a single object named `SPEC`, and the runner discovers
it by walking the directory, so a new spec is added by adding a file. A world
several specs stand on (the course hub's term after decision day,
`worlds/course-hub-term.mjs`) is a helper module in a subdirectory, which the
runner does not walk: it exports no `SPEC`, a spec module imports it, and
`tests/funnel-harness-guards.test.mjs` holds both. A world can be asked for at
a point: the course hub's term exists just after decision day
(`decisions-sent`), three weeks into its run (`week-three`), three weeks in with
one group's register for the week never opened (`week-three-unmarked`),
the same with its weeks written as blocks and week 4 published (`week-three-work`),
with an incubator as the form's one programme, three weeks in and in its
pitching week (`pitching-week`), in week 4 with every register so far
finished and a fourth person in Group A (`week-four`), past its run's last
session (`after-the-end`), just after decision day with weeks 2 to 6
published and week 1 not written yet (`before-groups`), and on its run's
first day, Publish having told everybody their group and no group met yet
(`first-day`). The end of a programme is read at two more points: in its
last week, with its one group's last session late on the seed's own day
(`last-week`), and past its run's last session with every register finished
and somebody who left in week 3 (`programme-over`), and a programme's surveys
six months past its run's last session, with five people in two groups and
every register finished (`six-months-on`). A spec that needs two
points at once asks for both (`seedTerms`): each is a term of its own, keyed on the run id and a
letter. A spec module looks like this:

```js
export const SPEC = {
  name: "applicant-funnel",                 // unique; state + marker file stem
  specFile: "tests/e2e/applicant-funnel.spec.mjs",
  steps: [...],                             // the spec's step() calls, in order
  recaptchaDependentSteps: [...],           // skipped against a deployed target
  needs: { admin: false },                  // true when it signs in as an admin
  requiresCaughtMail: true,                 // optional; skipped where mail is not caught
  covers: { routes: [...], pages: [...] },  // src/app keys, minus /route.ts or /page.tsx
  status: "verified",                       // "unverified" until it has passed once
  seed: async ({ runId, suppress, options, onState }) => state,
  countRows: async (state) => counts,       // every row and account, plus counts.total
  teardown: async (state) => counts,        // remove everything, then countRows again
};
```

`seed` must call `onState(state)` **before its first write**, and then fill that
same object as it goes. A seed that throws half way is the expensive failure:
an account created, a document refused, no returned state, and a runner that
reports there was nothing to tear down while the rows sit on a shared project.
The published object is the ledger the runner writes and tears down instead.
The guard test fails a fixture module that never mentions `onState`.

A step a spec cannot run in this mode is skipped with `RECAPTCHA_SKIP_REASON`
from `core.mjs`, never with wording of its own: the runner accepts a skip only
when the step is on that spec's `recaptchaDependentSteps` **and** the marker
carries that exact reason, so a gated step that timed out is a shortfall rather
than an accepted gap.

`requiresCaughtMail` is the whole-spec version of that, and it is optional: a
spec declares it when the journey has to READ its own mail, and the runner
skips the spec entirely (printing why, exit code unaffected) wherever
`mailIsCaught()` says the messages could really be sent. The applicant sign-up
is the one that declares it: its confirmation link makes the account and its
verification link proves the university address, so against a deployed backend
there is no inbox to read either out of, and driving it would send for real and
then stall.

`core.mjs` holds what they share: the collection allowlist and its chokepoint,
`fixtureDoc` / `fixtureQuery` / `fixtureSubcollection` / `membershipConfigDoc`
(the only ways to Firestore), the id restatements, `createFixtureUser`, and the
scratch paths. It does no work at import time, so the guard test can import
every spec module offline to read its `SPEC`.

**Scratch files** live in `.e2e-state/` at the repo root, one
`<spec>.state.json` ledger and one `<spec>.steps.json` completion marker per
spec, with failed-step screenshots in `.e2e-artifacts/`. Both directories are
gitignored, and both are deliberately outside `.next/` (see below).

**A ledger holds no credential.** A fixture account's password is random, made
by `createFixtureUser` (or `fixturePassword()`), and `writeState` keeps it,
with every other key in `PRIVATE_KEYS`, in `.e2e-private/<spec>.private.json`:
a sibling of the state directory, gitignored, and never uploaded. `readState`
puts the two halves back together, so a spec reads its state through
`readState` and never by parsing the ledger file. A ledger carried to another
machine has no private half, and still names every row teardown has to remove.
`tests/e2e-ledger-credentials.test.mjs` holds each of those statements.

**A spec that signs in as an admin needs an admin account it is given.** This
harness can never create one, by design: the fence forbids writing any role
above `pending`. So `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` go in
`.env.e2e.secrets.local` at the repo root (git-ignored by the `.env*` rule,
never printed, and refused if it carries a service-account key), or in the
shell. The runner checks for them BEFORE it seeds anything and names the file
and the missing variables if they are not there.

**A policy version shipping needs no console edit.** On a production build the
member area sends any signed-in account whose stored `policyVersion` needs the
accept page (`needsPolicyAcceptance` in `src/lib/legal/acceptance.ts`: none,
or an agreement older than privacy v15 or the current terms) to `/re-consent`
before it renders a page, and that includes the supplied admin account the
first time it signs in after version 15 or a new terms version ships.
`signInWithPassword` handles it the way a person does: when the handoff lands
on the consent page it presses the real Accept button (`acceptReConsentIfAsked`
in `scripts/e2e/lib/browser.mjs`) and waits for the page's own navigation home,
so the account is current by its own acceptance through
`/api/account/reconsent`. Fixture accounts are seeded current, except
member-journey's member, which is seeded as a legacy account (no version on the
document) so the gate, the page and the route are driven on every production
run rather than only on the first after a bump. The harness never stamps a
version any other way: `tests/funnel-harness-guards.test.mjs` fails on a
`policyVersion` key written anywhere but the seed.

**`E2E_SIGNING_SERVICE_ACCOUNT`** overrides the identity custom tokens are
signed as. The default is `DEFAULT_SIGNING_SERVICE_ACCOUNT` in `lib/env.mjs`,
and whoever runs the suite must be allowed to sign as it
(`roles/iam.serviceAccountTokenCreator` on that account);
a CI workload sets this to its OWN federated service account instead and signs
as itself. It must belong to the dev project, or `env.mjs` throws.

### The applicant funnel (`npm run e2e:funnel`)

**What it drives**, in order, as one ordered test with named steps
(`tests/e2e/applicant-funnel.spec.mjs`):

1. the public course page renders the seeded session slots;
2. `/apply/[roundId]` gives a signed-out visitor the sign-in gate and does NOT
   render the form behind it;
3. applicant 1 signs in through the real `/login` form;
4. starting an application opens an editable draft;
5. the draft saves, and the save bar says so;
6. a reload brings the answer back off the server;
7. one real pointer drag paints a run on the availability grid: Playwright's
   own `dragTo`, retried once out loud, with a probe that says what the grid
   received if it did not;
8. a click and a Shift-click fill a second run, and all sixteen marks survive
   a save and a reload;
9. submitting moves the application to view-only, with the controls gone
   rather than disabled;
10. withdrawing is refused until the confirmation word is typed;
11. picking it back up restores every answer, and it submits again;
12. the status hub at `/applications` lists the round;
13. taking a place in a pre-course session;
14. leaving the course, behind the typed course title.

Step 11 used to skip while `/applications` 404ed. The status hub has landed,
the step ran for real on 6 September 2026, and a 404 there now fails the run:
the page an applicant is told to come back to is not allowed to be missing.

**Against dev, steps 4 to 11 are skipped and the run says so.** Start, Submit
and Pick it back up each send a reCAPTCHA token, and Google's real widget
answers headless Chromium with an image challenge ("Select all images with
crosswalks", found on the first dev run, 6 September 2026). No spec may solve
one: the gate being closed to automation is the property the `recaptcha-gate`
battery asserts. The spec skips exactly the steps in
`RECAPTCHA_DEPENDENT_STEPS` (the gated presses and the steps that need what
they create), records each with its reason in the completion marker, and the
runner accepts that set in dev mode, prints it as "SKIPPED, not run", and
treats any other skip, or any skip in `--local` mode, as a failure. So the
dev-mode funnel proves sign-in, the public course page, the signed-out gate
and the enrol and drop-out leg against the real backend; the apply leg is
proven in local mode, the same split the register batteries already have.

**CHROMIUM ONLY.** Playwright drives Chromium here and nothing else, so this is
a regression net and **never** a substitute for the manual Safari pass before
`dev` goes to `main`. This codebase has already shipped a Safari-only defect (a
`<button>` whose inline background WebKit painted its own grey face over), and
Google sign-in is not automatable at all by design (see "What this suite does
not cover").

**Playwright is not a dependency, on purpose.** The root `package.json` is what
App Hosting runs `npm ci` against on the critical path of every production
deploy, and a browser-automation library plus a downloaded Chromium has no
business there. That is the same argument that put the rules tests in
`scripts/rules-tests/` with their own manifest. So `npm install --no-save`
keeps it out of `package.json` and the lockfile, and the runner **refuses to
run** without it: it prints the install line and exits non-zero before seeding
anything, because a run that cannot open a browser has nothing to say about the
funnel and is not worth the rows on a shared project. (Running the spec file
directly still skips, which is what a bare `node --test tests/` needs.)

**A run that drove no browser fails.** Every way a spec can decline to run
(no Playwright, no fixture, a skip) exits `node --test` at 0, which is
indistinguishable from a pass. So the shared recorder in `lib/browser.mjs`
records each step as it finishes, writes the list to
`.e2e-state/<spec>.steps.json`, and the runner deletes that file before the run
and refuses to report success unless it comes back naming every step in
`SPEC.steps`. When it does not, the run exits non-zero with the step it stopped
at.

The scratch paths (`.e2e-state/`, holding one ledger and one marker per spec,
`.e2e-private/` beside it, and `.e2e-artifacts/`) sit at the repo root and are
gitignored. They are
deliberately **not** under `.next/`: `next build` clears that directory, so in
`--local` mode the ledger was deleted by the build before the spec ever looked
for it, and the run skipped its way to a green exit. `tests/funnel-harness-guards.test.mjs`
pins both paths out of the build output.

**A failed step leaves the page behind.** A selector timeout says what the
spec wanted and nothing about what the page showed instead, and on the first
real run that difference was the whole diagnosis (the form never appeared
because the route had refused the reCAPTCHA token, which only the server log
said). So a step that throws writes a full-page screenshot and the page's text
to `.e2e-artifacts/<step-name>.png|txt` (`ARTIFACTS_DIR`, gitignored, pinned
outside `.next/` by the same guard) before the failure is reported. That, the
step recording and the marker all live in `createStepRecorder`, so every spec
gets them without reimplementing any of it.

**A defect the suite found is pinned rather than papered over, and the pin
comes out with the fix.** The public course page rendered `CourseCTA` twice
(hero and foot) and each placement mounted its own `GroupPicker` with its own
state, so the foot one never learnt that the member had left through the hero
and went on offering "Take this place" under a hero saying signing up again is
not possible here. The funnel spec pinned that: it asserted the broken count
and told the fixer to delete the assertion. The fix landed (one picker, in the
hero; the foot links up to it with "Pick a session"), the pin came out with it,
and the same line now asserts the correct behaviour, that no control anywhere
on the page offers a place after a drop-out. That is the pattern to copy: a
real defect a spec finds is written down as an assertion that fails the moment
somebody fixes it, the same shape as `KNOWN_MISSING_INDEXES` in the index
guard, and the fix deletes its own pin.

### The fixture, and why teardown is the headline

`scripts/e2e-fixtures/applicant-funnel.mjs` creates, in the dev project (and
`node scripts/seed-fake-applicants.mjs up` is the hand-driven way to ask for
the same thing):

- N throwaway accounts (`e2e-<id>@e2e.invalid`, the auth harness's own
  namespace) each with a `users` document at role `pending`;
- one `admissionRounds` document in status `open` with one released stage, the
  default 09:00 to 18:00 quarter-hour availability grid, and no reviewers or
  final decider;
- one open-enrolment `courseRuns` pre-course under a published `courses`, with
  two capped `courseGroups` (2 places and 1, so "full" is reachable in a single
  run).

Teardown removes all of it, plus everything the ROUTES created underneath
(applications and their private rows, enrolments, audit rows, cohort
subscription rows and their event lines, mirrored tasks, progress), and then
**counts every one of those collections again**. A run whose suite was green
but whose teardown left rows behind still exits non-zero: the fixture lives on
a shared dev project, so a stray open round on the catalogue is as much a
defect as a failed assertion. The manifest counts the `users` document and the
Auth account each fixture applicant owns alongside the collections it declares,
so a teardown that stranded either is a non-zero total rather than a clean one,
and a delete it refused (an account whose address is outside the harness
namespace) is recorded in the manifest instead of logged and forgotten.
Teardown runs in a `finally`, leaves the state file in place when anything is
still standing, and an interrupted run says exactly which command clears up
(re-running the same spec, or `node scripts/seed-fake-applicants.mjs down` for
the funnel).

The send log is now part of that. `emailSends` used to be left behind on
purpose; that stance is withdrawn. When the run's mail is caught by Mailpit the
fixture addresses are NOT suppressed, because a spec wants the row a real send
leaves, so the rows are evidence, and evidence a fixture creates is evidence it
counts back to zero. Everywhere else the suppression stays on and there are no
rows to count. Note what that count is keyed on: the funnel counts and sweeps
`emailSends` by the RECIPIENT, which is run-scoped because a fixture address is
`e2e-f<runId><index>@e2e.invalid`. A send this harness causes to somebody else
(a facilitator, an admin, a group notice) is not covered by that key, and a
spec that drives such a route must count it by whatever key it is addressed
with.

### Its own fence, and why it is not inside this directory

`tests/e2e-no-privilege-grants.test.mjs` holds the AUTH harness to three
Firestore collections. The browser fixtures need everything in
`FIXTURE_COLLECTIONS`, far more than three, so they cannot live
inside that fence without tearing it down, and they sit at
`scripts/e2e-fixtures/` with a fence of their own shape, enforced by
`tests/funnel-harness-guards.test.mjs` under `npm test`. That guard WALKS the
harness (`scripts/e2e-fixtures/`, `scripts/run-e2e.mjs`,
`scripts/seed-fake-applicants.mjs`, `tests/e2e/`) rather than listing its
files, and asserts the walk found the four that must always be in it:

- **It can never be aimed at production.** The spec resolves its origin through
  the auth harness's own `assertTarget()`, and the guard asserts the production
  origin appears nowhere in the harness as a literal.
- **It grants no privilege.** Accounts are role `pending`, written by the auth
  harness's hard-coded seeder. The guard forbids any other role literal, a
  `permissions` map, `suRecognised`, `setCustomUserClaims`, and (specific to
  this fixture) a non-empty `reviewerUids`, a non-null `finalDeciderUid`, or a
  populated facilitator array: naming a reviewer would be minting a review
  permission.
- **It reaches only its declared collections.** One checked chokepoint,
  `assertFixtureCollection()`, which throws before any credential is obtained,
  tested behaviourally against both the list and a battery of collections it
  must refuse. The grep half then insists Firestore is reachable from
  `core.mjs` and nowhere else: only that file may call `.collection(...)`, and
  only with the checked `collection` parameter of `fixtureDoc` / `fixtureQuery`
  / `fixtureSubcollection`, or the literal `users` (the document each fixture
  account owns, written by the auth harness's guarded seeder and deleted under
  a namespace re-check on the account it belongs to, and counted by the
  manifest so a stranded one shows up). Subcollections have a list of their
  own, `FIXTURE_SUBCOLLECTIONS`, whose value the guard pins so the name cannot
  quietly become something else. `config` is narrower still: only
  `config/membership` is addressable, only through `membershipConfigDoc()`, so
  a membership spec can move the current-period pointer and put it back
  without any fixture going near the scheduler cursors or the task email copy.
  `surveyQuestionSets` has the same shape: only the end of a programme's set
  (`surveyQuestionSets/after`) is addressable, only through
  `surveyQuestionSetDoc()`, and the collection cannot be queried, so the survey
  admin spec can change that set's words in the browser and its fixture can
  put the set back exactly. The sweep skips both collections: a shared
  document is restored from a ledger, never deleted by a run id.
  The scheduler's markers are narrower still. `schedulerMarkers` is on no list
  and every chokepoint refuses it; `registerReminderMarkerDoc()` addresses one
  register reminder marker of a fixture's own group, by an id it builds from a
  fixture group id, a session key and an account uid, so a spec that presses a
  lead's Remind can count and remove the marker the press keeps. The guard pins
  that door and refuses everything else through it.
- **Every spec module declares what it covers.** The guard imports every
  module in `scripts/e2e-fixtures/`, checks the `SPEC` shape, checks the names
  are unique, checks the step names in the spec file equal `SPEC.steps` in
  order, and resolves every `covers` entry against a walk of `src/app`. A key
  that names no route or page fails with the key printed, rather than being
  skipped.

### It cannot cause real email

The drop-out route emails the member. Fixture addresses are `.invalid`
(RFC 2606, no DNS and no inbox), but against the deployed dev backend that
would still be a real hand-off to Resend and a hard bounce logged against the
sending domain. So seeding writes a `suppressedEmails` row for every fixture
address FIRST unless this run's mail is caught. The rows are ledgered and
removed by teardown like everything else.

The runner passes `suppress: false` only when `mailIsCaught()` in `core.mjs`
says so: a server this run started itself through `run.mjs`, which has forced
the SMTP onto the Mailpit catcher on this machine, or the port reserved for
one (`http://127.0.0.1:3100`). There a send cannot leave the laptop, and the
`emailSends` row it leaves is what a spec reads to prove a route really sent.
Those rows are counted and drained by the manifest.

That decision is a fact about the server, **not** the shape of the origin, and
the difference matters: `http://127.0.0.1:3000` and `http://localhost:3000` are
on the target allowlist too, and they are the ordinary `npm run dev` ports,
whose server can hand a message to a real sender. Suppressing
on those is the safe answer, so `mailIsCaught()` is a small exported function
with the guard test pinning both answers rather than an inline `isLoopback`
test that reads right and is wrong.

The suppression list is consulted in one place. `sendEmail()` in
`src/lib/email/send.ts` checks it, so every message this product posts passes
the list once, on the way out, and a suppressed recipient is dropped and left
an `emailSends` row at status `suppressed` saying what was withheld.

Two guards hold the property, on purpose:

- **`tests/email-suppression-chokepoint.test.mjs`** is the door. It reads
  `send.ts` for the check happening before anything is rendered or posted,
  walks `src` for a file building a mail transport of its own (there must be
  exactly one), and EXECUTES the decision against a fake Firestore so a check
  that runs and ignores its own answer fails too.
- **`tests/funnel-harness-guards.test.mjs`** keeps the per-feature helpers
  honest. Their checks are duplicates now, and worth keeping: an early return
  in `sendCourseDroppedOutEmail()` saves reading a template and rendering an
  email nobody will see. That check reads the `@/lib/email/*` imports of every
  route the spec drives and arms itself for new helpers automatically.

### It cannot be pointed at production, including "just once before launch"

This cannot run against production, and the harness refuses it by design:
the spec resolves its origin through `assertTarget()`, which allowlists the dev
origin and loopback and nothing else, and the fixture calls `loadEnv()`, which
exact-matches the project id against its pinned value before any credential is
obtained. Nor would relaxing either be wanted: this run CREATES accounts,
applications, enrolments and an open admission round on the catalogue, and
proves itself by deleting them again. Rehearse on dev; the production pass
before launch stays a human clicking through.

### Local mode reuses `run.mjs` rather than copying it

`--local` delegates the whole server bootstrap to `scripts/e2e/run.mjs`: the
loopback bind, the always-pass captcha secret, the Mailpit SMTP override, the
effective-environment dev assertion, the build marker. The only hook it needed
was `E2E_TEST_PATHS`, which defaults to `scripts/e2e/tests/`, so `npm run
e2e:local` is unchanged. Two places that must agree about which environment is
safe to relax is exactly what that file exists to prevent.

The third way in is `E2E_TARGET=http://127.0.0.1:3100`, with no `--local`:
the runner then starts nothing and drives a loopback server that is already
up. That is how several people share one built server
without each rebuilding `.next`, and the reCAPTCHA stub still arms, because it
keys off the origin rather than off the flag.

## The persona battery (`scripts/e2e/tests/persona-route-gates.test.mjs`)

The standing red team. Every route under `src/app/api` and every page under
`src/app/(app)` is requested as every persona (`anonymous`, `pending`,
`rejected`, `member`, non-SU `committee`, `suCommittee`, `admin`, a plain
member holding each `permissions` key, three who hold a role on a programme,
`lead`, `facilitator` and `participant`, two who hold a role on an event,
`eventAuthor` and `eventCollaborator`, and `invitee`, on an event's list of
the people invited to it), and the answer is held to
`tests/persona-route-gates.registry.mjs`, the answer key a person wrote, cell
by cell, with a reason per entry. Ids address nothing and bodies are empty, so
what is asserted is each gate's answer to each persona and never a handler's
work; a 2xx JSON body is also held to the `fields` list the entry allows.

**The second pass: records somebody holds a role on.** Ids that address
nothing never show whether a programme's lead can reach another programme's
records, or a facilitator another group's. So `lib/personaWorld.mjs` writes
two programmes to the same emulator after the personas exist: THEIRS, led by
the `lead` persona (SU-recognised committee, flagged as appointed, the bar a
lead stands behind), whose run is three weeks in with two groups, the
`facilitator` facilitating the first and holding a place in it and the
`participant` in the second, three published weeks, a before survey sent to
both and the lead's open ask to the participant to facilitate; and ANOTHER, the same shapes led and staffed by accounts that are
none of the personas. Every course hub route and page with a segment the
world fills (`asksBothSets` in the registry: walked from the address, never
listed) is asked again by every persona with each programme's ids and held to
its two columns, `REAL_ROUTES` and `REAL_PAGES`. A mutating route is sent an
empty body, unless its columns carry a whole `realDrive.body` to reach a gate
that checks the body first, and then every admitted cell is `ACTS`; a GET is
sent its `realDrive` query where a week or a person is required to reach the
gate; a cell the registry marks `ACTS` (the gate admits the persona and
nothing would stop the request) is not sent, so no write lands. Redirects to a real run are read back into key shape, and the
calm "not here" states a page draws in place of itself (`STATES`) are read as
words, because the refusal and the page are both a 200; that reading is
`lib/personaCells.mjs`, which reads and writes nothing, so the offline guard
holds it to its rules. `dispose()` deletes every document the world wrote,
before the personas are removed, reads every path again and returns what is
left, and the battery fails unless that is nothing.

**The same pass on two events.** The world also writes two published events,
each with a request for a place waiting for a decision from an account that
is none of the personas: THEIRS, written by the `eventAuthor` persona (a
member holding draftEvent) and helped by the `eventCollaborator` persona
(committee the SU does not recognise), and ANOTHER, written and helped by
accounts that are none of the personas. Each set's ids carry the event (`id`)
and the request (`rsvpId`). Each is for chosen people, its list naming its
asker and, on THEIRS, the `invitee` persona. Every route and page whose code
asks the sign-ups rule (`src/lib/events/signupAccess.ts`), or who runs an
event's list (`src/lib/events/invitationAccess.ts`), has columns saying
`world: "event"`, found from the code by the offline guard in both directions,
and is asked about both events the same way. Being invited is no role on any
of them, so no column names the invitee: it is held to the member's answers.

**Where the elevated roles live.** The battery needs the personas the fence
forbids, so `run.mjs` starts a Firestore emulator (a Java process, through the
`firebase-tools` in `scripts/rules-tests`) and a SECOND `next start` on
`127.0.0.1:3101` with `FIRESTORE_EMULATOR_HOST` set. The battery's own
process arms that variable for itself from `E2E_PERSONA_EMULATOR_HOST`; the
runner never sets it in the shared test environment, because the Admin SDK
reads it process-wide and every other battery seeds dev through the same
SDK. `lib/personas.mjs` seeds one `users` document per persona in the
emulator, mints a session cookie through that server, and removes both halves
in `after()`. Firebase Auth stays real (dev),
which is what makes the session cookies real; Firestore is the throwaway. So
the battery may drive every route as every persona, mutating ones included.

**Push is configured with a throwaway pair.** The push routes answer 503
before their gate on a server with no VAPID keys, which made the same cell
read differently on a machine configured with keys and on one without. So
`run.mjs` generates a VAPID pair for the loopback server the way it forges
the SMTP and captcha settings, keeps it in the build marker (the public half
is baked into the build), and never delivers anything: the harness holds no
push subscriptions.

**It runs in local mode only** (there is no emulator behind a deployed
backend) and skips with a printed reason when Java or `firebase-tools` is
missing, unless `E2E_PERSONA_BATTERY=required`, which the CI local job sets so
a missing emulator is a red job rather than a quiet skip. It refuses to start
when `:8080` is already held: the rules suite uses the same port, and an
emulator this run did not start holds data it knows nothing about.

**Retries with a growing pause, counted.** A refusal that reads as "no
session" (a 401, or a redirect to sign in) for a persona that has a cookie is
asked again after pauses that grow to about a minute in all, and only the last
answer counts, so a transient failure of the session check is not recorded as
a gate's answer; a genuine 401 answers 401 every time. The battery prints how
many answers it asked again and how many changed, so a run that leaned on the
retry says so rather than passing quietly, and `getCurrentUser` logs a
verification failure that is not the cookie's own doing.

**Re-keying the registry.** `E2E_PERSONA_RECORD=<path>` writes what was
observed as JSON instead of asserting, the second pass included (it sends a
cell only where the registry already has the key's columns, so a recording
never lands a write the registry has not ruled on). Diff it against the
registry, read the diff as a list of decisions, and edit the registry; the offline guard
`tests/persona-route-gates.test.mjs` then holds the tree and the registry to
each other in both directions on every `npm test`, so a new route fails on
arrival until somebody writes down what every persona should get.

## Diagnosing a failing step

Three things exist so that a failing step is read rather than reproduced, and
a new spec gets them without asking:

- **A trace, on your own machine only.** Nothing is recorded unless `E2E_TRACE=1`
  is in the environment. Then every browser context records a Playwright trace,
  and a step that throws saves it beside the screenshot and the page text, as
  `.e2e-artifacts/<step>.trace.zip`. Open it with `npx playwright show-trace
  <file>`: a DOM snapshot before and after every action, the screencast, the
  console and the network, so "what was under the pointer when the button went
  down" is a click in the viewer, not a hypothesis and a CI run. A trace carries
  what was typed into every input, the network (the sign-in exchange and the
  session cookie on every request) and every screen, so: the helpers that type
  a password stop the trace for exactly the typing and the exchange
  (`pauseTracingFor`, `scripts/e2e/lib/trace.mjs`), and start a new one only
  when the sign-in went through and no password box still holds anything: a
  sign-in that FAILS leaves no trace at all, because a snapshot of a page
  keeps the value of every input on it, and the failed step keeps its
  screenshot and page text as it does with tracing off; a run with
  `E2E_TRACE=1` on a CI runner that holds a real sign-in or any credential
  (the admin's password, the reCAPTCHA bypass secret, a cloud credential, or
  anything but emulators on that machine under a `demo-` project) stops before
  a browser opens; and the workflow's screenshot uploads name only `.png` and
  `.txt` files and exclude `**/*.trace.zip`. The CI jobs that hold a sign-in
  never write a trace, and with tracing off a failed step still leaves its
  screenshot and page text. A trace made after a sign-in still holds that
  session (its cookie and its tokens are on the requests), so a trace from a
  run against the dev project stays on the machine that made it: never attach
  one to an issue or a pull request.
- **Actionable actions, never measured coordinates.** A spec drives the page
  through Playwright's locator actions (`click`, `fill`, `press`, `hover`,
  `dragTo`, `selectOption`, `scrollIntoViewIfNeeded`), which scroll the target
  in, wait for it to hold still, check that it is what the pointer will hit,
  and retry until it is. A spec that measures a box, scrolls by the shortfall
  and moves the mouse itself is racing the page in every round trip between
  measuring and acting, which is how the availability-grid drag came to carry
  four stacked waits and still fail a deployed run in four (6 to 8 September
  2026). `tests/e2e-interaction-guard.test.mjs` fails a spec that reaches for
  raw mouse coordinates, `elementFromPoint`, `getBoundingClientRect`,
  `scrollIntoView`, `dispatchEvent` or a fixed sleep; measurement that ASSERTS
  (the events mobile baseline) is allowlisted with its reason.
- **A pointer probe.** For a component that paints under the pointer,
  `installPointerProbe` and `readPointerProbe` in `scripts/e2e/lib/browser.mjs`
  count the pointer events the element received and record what was under the
  pointer at each move, with listeners outside React, so a failure can say
  whether the moves never arrived or arrived and were dropped. Those are
  different files to open.
- **Setup calls retry once on a socket failure and name the cause.** Every
  `fetch` under `scripts/e2e/lib/` (the token exchange, the session cookie,
  Mailpit) goes through `fetchOrExplain` in `scripts/e2e/lib/net.mjs`, which
  retries once when no HTTP response arrived at all and otherwise fails with
  the socket error's code rather than undici's bare `fetch failed`. A response
  of any status comes back untouched. The batteries' own fetches are the thing
  under test and are deliberately not wrapped;
  `tests/e2e-harness-fetch-guard.test.mjs` keeps the split.

## The coverage map

Two guards, both under `npm test`, both offline:

- **`tests/e2e-coverage-map.test.mjs`** walks every `route.ts` and `page.tsx`
  under `src/app` and requires each to be exercised (by a verified `SPEC.covers`
  or by one of the batteries above, named in `AUTH_BATTERIES`) or written down
  in `NOT_COVERED` with a reason and a `coverWhen` trigger. It fails on a
  surface that is neither, on an entry whose key has moved, and on an entry a
  verified spec now covers. A spec whose `status` is `"unverified"` counts for
  nothing and is printed, because a spec that has never passed proves nothing
  about the routes it names. A `coverWhen` has to name an event outside the
  file (a rebuild landing, a cohort starting, a real export arriving), so the
  guard refuses one that recites its own key back: "when a spec drives this
  route" is the gap restating itself, not a trigger.
- **`tests/e2e-test-ids.test.mjs`** matches every `getByTestId("...")` in
  `tests/e2e/` and `scripts/e2e/lib/` against every `data-testid="..."` in
  `src/`, both directions, literals only. A wrapper that takes an id as a
  parameter is declared in `DYNAMIC_LOCATORS`, with the wrapper's name, the
  literal ids it is called with, and the requirement that each of them is still
  asked for literally in the same spec file. The guard reads the wrapper's own
  call sites as well, so handing it an id the entry does not declare fails
  here rather than as a locator timeout in a browser run.

**The burn-down rule**: when a spec starts covering a surface, its keys move
out of `NOT_COVERED` and into that spec's `covers` in the SAME pull request.
The stale-entry check is what makes that compulsory rather than tidy, and it is
the whole reason the map is worth keeping.

## What this suite does not cover

Read this before trusting a passing run.

- **Google sign-in is not covered and is not automatable.**
  `src/auth/signInWithGoogle.ts` documents that GIS/FedCM was chosen *because*
  extensions and interceptors cannot reach it; the same property defeats
  scripted automation. The harness signs in with a custom token, which decodes
  with `firebase.sign_in_provider === "custom"`, so the Google-orphan branch in
  `src/app/api/auth/session/route.ts` (`recordGoogleRegistrationCreated`) never
  executes. Keep Google as a manual smoke check before every `dev` → `main`.
- **`firestore.rules`.** The harness seeds through the Admin SDK, which does
  not pass through rules. Rules are tested by a separate emulator suite,
  `scripts/rules-tests/`, which is where any rules assertion belongs. Neither
  suite starts the Auth emulator.
- **Infrastructure.** Nothing here proves how a deployed backend is wired: its
  secrets, its permissions, its sign-in domain, its mail authentication. **A
  green run does not replace the manual dev smoke pass.** The local server
  runs with a test captcha secret, loopback SMTP and a made-up token secret,
  so `e2e:local` proves the *code paths*, while a deployed backend's *wiring*
  (real secret resolution, real SMTP, real reCAPTCHA keys) is only exercised
  by `npm run e2e` against dev plus the manual pass.
- **`/api/register` is covered in local mode only.** Against dev it stays
  behind the reCAPTCHA gate on purpose (that gate being closed is itself
  asserted by `recaptcha-gate`, on dev *and* production).
- **A browser-driven press behind reCAPTCHA, against a deployed target, when
  the run holds no bypass secret.** Google's real widget challenges headless
  Chromium with images, so the specs skip their reCAPTCHA-dependent steps
  (`recaptchaDependentSteps`) and the runner reports them. Given
  `E2E_RECAPTCHA_BYPASS_SECRET` (in `.env.e2e.secrets.local` or the
  environment), `armRecaptcha` presents it to the gate's harness bypass
  (`src/lib/recaptcha/bypass.ts`), which needs the target to hold the same
  value (the dev backend reads it from the dev project's Secret Manager,
  named in `apphosting.dev.yaml`); the steps then run and the runner stops
  accepting skips. In local
  mode they always run.
- **Email coverage is the three auth templates only** — `VerifyLoginEmail`,
  `VerifyUniEmail`, `AlreadyRegisteredEmail`, exercised through their real
  routes. The other `src/emails/` templates (newsletter, RSVP, task,
  application emails) render only when their flows run and are still
  uncovered here.
- **The site notice.** No battery or spec switches a maintenance notice on, so
  what the site does while one is live is not exercised.

## The emulator browser spec (`npm run e2e:emulators`)

A second browser suite, beside the one above and apart from it. It proves the
per-course applications journey (an applicant, a reviewer, a course lead, an
admin, and what the site refuses) in a real browser, and it touches NOTHING
but the Firebase emulators: no project of ours, no account, no password, no
real mail. Its specs are `tests/e2e-emulators/*.spec.mjs`, its runner is
`scripts/run-e2e-emulators.mjs`, and everything the specs share is in
`scripts/e2e/emulators/`. The older suite, its shards, its coverage map and
its required check are not touched by it.

**What `npm run e2e:emulators` does**, in order: refuses to start unless the
project id begins `demo-` (Firebase's reserved prefix, `demo-browser-spec`, so
it can never reach a real resource) and every emulator host is loopback;
refuses beside a `.env*` file that Next would load into the build; starts the
Auth, Firestore and Storage emulators (`firebase.browser-spec.json`);
seeds made-up people, a per-course term and a second term whose course is under
way (`seed.mjs`, `people.mjs`; the shapes test holds that course to the site's
writers where they can be called and to its readers everywhere else); builds
the site and starts it with `next start`; sends the seeded applications through
the site's own routes as the people who apply (`seedApplications.mjs`); starts
a mail catcher and the stand-ins; runs the specs in a fixed order; and stops
everything it started, by process id. Flags: `--skip-build`, `--spec <name>`,
`--seed-only`, `--serve` (leave it
all running to look at), and `--spec <name> --repeat <n>`: one start of the
emulators, the build and the server, then the named spec `n` times, each repeat
with that spec's own people put back first (`SPEC_RESETS` in the runner: the
spec's seed module, run on its own, which makes the same accounts fresh again)
and its failure artefacts kept in `artifacts/repeat-<number>`. Each repeat
prints a line with its number and time, the last line says how many of `n`
passed, and the exit code is non-zero if any failed. Only a spec with a reset
can be repeated. The CI job does not use it. `--stop-on-failure` ends the
repeats at the first failed one.

**The approvals spec** (`approvals.spec.mjs`) is the Approvals page step of the
older suite on this harness: it approves through the same
`approvePendingApplicant`, six accounts one after another by one admin in one
browser, then one account while a second admin session has the queue open. It
checks the stored account (role, who, when) beside the card, and on a failure
keeps the helper's message, every stored role and the page's last database
answers in `artifacts/approvals/*.why.json`. Its people are
`approvalsPeople.mjs`; it runs last, because approving sends a welcome email.

**Ports**, none of them a default another job uses: the site 3106, Firestore
8086, Auth 9096, Storage 9196, the emulator hub 4406, the mail catcher 1026
(SMTP) and 8026 (web), the fake Claude 3107, the stand-ins 3108. It refuses to start while one is
held.

**Why nothing in this mode can send real mail or reach a real service**:

 - The server is started with mail pointed at the catcher on loopback
   (`SMTP_HOST` is 127.0.0.1) and the site's own rule (`src/lib/email/audience.ts`)
   hands everything to a loopback server and to nowhere else.
 - Every child process gets an environment built from a short list of names
   (`INHERITED` in the runner), never `process.env` as it stands, so a cloud
   login, a key or a service account on the machine is not passed on.
 - NOTHING LEAVES FOR AN OUTSIDE SERVICE, checked two ways, and the run FAILS
   if either finds a host. The server's blocker
   (`scripts/e2e/emulators/preload.cjs`, loaded with `NODE_OPTIONS=--require`)
   patches `fetch`, `http`/`https`, `http2` and every socket, so a connection to
   any host that is not this machine throws and has its host (never a path or a
   body) appended to a file the runner reads at the end. Every browser context
   the specs make refuses and records each request to another host
   (`support.mjs`); the one script a page asks an outside host for (Google's
   sign-in script) is answered in the browser, empty, and the allowlist in
   `outside.mjs` is empty. The site's two service addresses that are written
   into its code, the AI-writing detector's and the reCAPTCHA check's, are
   pointed by the blocker at stand-ins on loopback (`standIns.mjs`), and Claude
   is the fake Claude, so the buttons for both outside checks answer here and
   nowhere else. `tests/e2e-emulators-blocker.test.mjs` tests the blocker itself.
 - Everything but the browser runs in a scratch home the runner makes and
   removes (`HOME`, the config folders and the cloud tools' folder), with no
   credential variable passed, so no login on the machine can be found.
 - The university address typed into the sign-up form is the one address on a
   real domain, because the site takes no other; the spec first proves a
   message reached the catcher (`proveSmtpReachesMailpit`), as the older suite does.

**The browser's own sign-in** is real, against the Auth emulator: the Firebase
client connects to the emulators only when the build flag
`NEXT_PUBLIC_FIREBASE_EMULATORS` is `on` AND the project id begins `demo-`
(`src/lib/firebase/emulatorWiring.ts`, held by
`tests/firebase-emulator-wiring.test.mjs`: nothing that ships, and no workflow,
sets the flag; only the runner does, beside a `demo-` id).

**The seed is made up**: every name is invented, every address is on
`example.com`, and `tests/e2e-emulators-harness.test.mjs` fails a seed file
that carries any other domain. All seeded accounts share one password that
opens nothing but an emulator thrown away with the run.

**The specs run in one world, in an order** (`SPEC_ORDER` in the runner), and
each writes a marker of the steps it finished; the run passes only if every
marker names every step of `scripts/e2e/emulators/steps.mjs` and none was
skipped. `tests/e2e-emulators/AUDIT-CHECKS.md` says which step (or unit test)
holds each audit finding, checked by `tests/e2e-emulators-audit-checks.test.mjs`.

**Traces.** The job in `.github/workflows/browser-spec.yml` records traces
(`E2E_TRACE=1`): the one place the harness allows it in CI, because the run is
emulators only with no admin password (`traceMayRunInCi`). A failing run
uploads the failing steps' screenshots, page text and traces for three days.

**The page a step failed on is kept, in whichever context it was.** Most steps
act as a second identity, in a context the spec opens with `newSitePage` and
closes in its own `finally`, so by the time the step recorder hears of a
failure that page is gone and the recorder's own page (often `about:blank`) is
all it has. `scripts/e2e/emulators/keepFailedPage.mjs` notes how each page's
last Playwright call ended, and a close that follows a failed call reads that
page first. A failed step then writes, beside the recorder's own capture,
`<step>.failed-page-<n>.png` and `.txt`: the page's address, why it was kept,
the call that failed, what its console and its requests said since it opened,
and its text. A close also notes any write to the site that a page of it had
sent and not had answered, which the close may cancel: a failed step writes
those to `<step>.cut-off-writes.txt`, because the step after such a close
reads a world the write may or may not have reached. On a passing step they
are dropped, not printed: pages send writes of their own as they open and as
they read again, and a close cuts some of those off in most runs.

On a passing run the keeper listens and notes, and does nothing else: every
page's console and request events are subscribed to, and every Page and
Locator call goes through a small wrapper that hands back a promise settling
as the call's own does (so a stack or a trace names `keepFailedPage.mjs` as
the first frame outside Playwright, with the spec's line under it). It reads
no page, takes no picture and writes no file. A failure that is not a
Playwright call (an assertion about a value already read) marks no page.
Held by `tests/e2e-emulators-keep-failed-page.test.mjs` and, for the wiring in
`support.mjs`, `tests/e2e-emulators-keep-wiring.test.mjs`. The first has one
check against a real browser, which runs only where the browser suite's own
`--no-save` install of Playwright is present (a laptop that has run this
suite); everywhere else, the unit jobs included, it skips and says in its
output that it proved nothing there.

## In CI

`.github/workflows/checks.yml` runs everything that needs no credentials on
every pull request: typegen, `tsc`, lint, `npm test` (which includes the two
offline fences on this harness, the coverage map and the test-id guard) and a
real build.

`.github/workflows/e2e.yml` is this harness:

| Job | Trigger | Mode |
| --- | --- | --- |
| `local` | every `pull_request` from a branch in this repository, unless Dependabot started the run | `npm run e2e:local` (the nine fetch batteries) then `node scripts/run-e2e.mjs --local --skip-build` (the browser specs): builds the app once, boots it on loopback with the always-pass captcha secret and Mailpit, so the reCAPTCHA-dependent legs really run |
| `dev` | nightly at 03:00 UTC (checking out `dev`, the branch the target deploys from), and `workflow_dispatch` (the ref it is given) | `npm run e2e` then `node scripts/run-e2e.mjs`, both against `https://dev.naisi.uk`: the deployed backend, real secret resolution, real SMTP, real reCAPTCHA, with the gated legs skipped and reported |

**Both halves run, and that is deliberate.** The coverage map credits the fetch
batteries with the registration and magic-link routes (`AUTH_BATTERIES` in
`tests/e2e-coverage-map.test.mjs`), so a CI job that ran only the browser specs
would leave that credit collected by nobody. The batteries go first in the
local job because they build the app; the browser step then reuses that build
with `--skip-build`, and `run.mjs` rebuilds anyway if the values baked in
differ from what it wants.

**The local job runs on seven machines at once.** The fetch batteries run on
one, and one part of the browser specs on each of six
(`node scripts/run-e2e.mjs --local --shard N/6`, split by
`scripts/e2e/lib/shard.mjs`). A run waits for its slowest part, so the specs
are dealt by how long each takes (`SPEC_SECONDS`, read off a run's log),
longest first, each to the part with the least work so far; a spec with no
recorded time is taken as two minutes, so a new one needs no entry. Each
machine builds and boots its own loopback server and Mailpit, so they share
nothing but the dev project, where every row carries its run id. The
exceptions are the specs that borrow a document the whole project shares,
`config/membership` (the membership console) and the end of a programme's
question set (the survey admin spec): each always runs in part 1
(`BORROWS_A_SHARED_SETTING`), and part 1 is the only part that waits in the
shared queue described next, which is why it is dealt the least work.
`tests/e2e-shards.test.mjs` holds that every spec lands in exactly one part,
that a fixture reaching either shared document is on the list, and that the
parts CI runs are level.

**Every run that borrows the shared setting waits behind the last one.** The
nightly `dev` job and part 1 of the local job share one concurrency group, not
one per ref, because both drive the SAME dev Firebase project. The group is declared on those
two jobs rather than on the workflow, with `queue: max`: by default a group
holds one waiting run and a newer arrival CANCELS it, which left the middle of
three pull requests with a cancelled run, and a run whose suite is skipped
should not sit in the queue at all. Ordinary rows never collide (fixture ids carry the run id),
but `config/membership` is a singleton: the membership spec snapshots that
pointer, borrows it, and restores it in teardown. Two overlapping runs would
restore a pointer to a period the other has already deleted, and both manifests
would still read zero, so the corruption would be invisible to the thing meant
to catch it. The question set is the same: the survey admin spec snapshots it,
changes its words and restores it, and an overlapping run would snapshot the
other's change and put that back. That is also why a pull request run and the
03:00 nightly cannot overlap.

**The nightly checks out `dev`, not the default branch.** A scheduled run
starts on `main`, and `dev.naisi.uk` deploys from `dev`, so a nightly that took
the default would drive one branch's app with another branch's specs and be
red or green for reasons nothing in either branch explains. The `dev` job
therefore checks out `dev` when the trigger is the schedule and keeps the ref
it was given when dispatched. The workflow file itself still comes from `main`
on a schedule, so a change to `e2e.yml` reaches the nightly only once it is
promoted.

**Credentials are federated, never stored.** GitHub mints an OIDC token for the
workflow, Google exchanges it for one on a service account, and the runner ends
up with Application Default Credentials in the same shape a laptop has after
`gcloud auth application-default login`. No key file exists to leak. That
needs a workload identity provider bound to this repository, and a service
account in the dev project that the provider lets the workflow impersonate.
The workflow signs custom tokens as that same account
(`E2E_SIGNING_SERVICE_ACCOUNT`), so it needs no rights over any other account.

One grant is still needed: `createCustomToken` signs by asking IAM to
`signBlob` as that account, so the account needs
`roles/iam.serviceAccountTokenCreator` **on itself**. Without it the first
spec that mints a session dies with
`Permission 'iam.serviceAccounts.signBlob' denied`, which reads like an
authentication failure and is not one:

```sh
SA=<the GCP_E2E_SERVICE_ACCOUNT address>
gcloud iam service-accounts add-iam-policy-binding "$SA" \
  --member="serviceAccount:$SA" \
  --role="roles/iam.serviceAccountTokenCreator" \
  --project=<PROJECT_ID>
```

**A second grant, for the API key guard.** Both jobs run
`scripts/check-api-key-restrictions.mjs` straight after authenticating. It
reads the dev project's API key restrictions and fails when they drift from the
allowlist the script carries, so it needs `apikeys.googleapis.com` enabled on
the project and `roles/serviceusage.apiKeysViewer` for the CI identity. It also
reads the project's sign-in settings to learn which key is the project's
default (the one Firebase writes into its email links) and looks that key up,
which needs `firebaseauth.configs.get` (held through `roles/firebaseauth.admin`,
which the harness has anyway) and `apikeys.keys.lookup` (in the viewer role
above). It is read-only: `keys.list` does not return key material, the one key
string it reads is the one every Firebase email already carries, and the script
never calls `getKeyString`.

Why it exists at all: `npm test` is offline by contract, so it guards
`firestore.rules` and `firestore.indexes.json` and can see nothing that lives
only in the cloud project. CI runs it against the dev project only. To check
another project the script lists, run it by hand with a credential for that
project:

```sh
node scripts/check-api-key-restrictions.mjs --project <PROJECT_ID>
```

**It is `pull_request`, never `pull_request_target`.** `pull_request_target`
would run the base branch's workflow with secrets available while a fork's code
is checked out, which is the standard way to hand a stranger's branch your
credentials. Under `pull_request` a fork gets no id-token at all, so the `local`
job skips fork pull requests explicitly rather than failing them with an
authentication error nobody outside the repository can fix.

**Dependabot pull requests do not run the suite.** GitHub gives a run started
by Dependabot none of the repository's secrets, so the browser specs could not
sign in as the admin they drive. It is also the right run to keep credentials
away from: the code under test is a dependency nobody has read yet. The
`local` job skips when `github.actor` is `dependabot[bot]`. To run the suite on
a bump you have read, push a commit to its branch (an empty one is enough); the
next run is yours. Re-running the existing run does not work, because a re-run
keeps the privileges of whoever started it.

**Nor does the weekly dependency update's pull request.** It is opened under a
maintainer's account, so the actor does not mark it, and its branch's name does:
the `local` job also skips when the branch starts `chore/dependency-updates-`
(`UNREAD_BRANCH_PREFIXES` in `scripts/ci/e2e-result.mjs`). Into `dev` the check
passes with a notice, as for Dependabot. To run the suite on updates you have
read, push the same commits to a branch of your own under another name and open
the pull request from that.

**The check to require is "End-to-end result", not the job.** GitHub counts a
job skipped by its own `if:` as a success, so requiring `local` would pass a
suite that never ran. The `result` job runs whatever became of `local` and
answers for it, and `scripts/ci/e2e-result.mjs` holds the table of what counts
as a pass. A skip because the test identity is missing FAILS: a suite that
cannot run has not passed.

**The nightly reports its result.** `nightly-alert` runs on the schedule
whatever became of `dev`, a skip included, and `scripts/ci/alert-issue.mjs`
opens or updates one issue when the run did not pass and closes it when the
nightly next passes.

**What it expects.** Both jobs skip when
`vars.GCP_WORKLOAD_IDENTITY_PROVIDER` is empty, and the "End-to-end result"
check then fails, as above:

| Setting | Kind | What it is |
| --- | --- | --- |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | repository variable | The full provider resource name, `projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>` |
| `GCP_E2E_SERVICE_ACCOUNT` | repository variable | The dedicated dev-project service account the workflow impersonates and signs tokens as |
| `E2E_ADMIN_EMAIL` | repository secret | An admin account for the specs that drive an admin-only screen to sign in as |
| `E2E_ADMIN_PASSWORD` | repository secret | Its password |
| `E2E_RECAPTCHA_BYPASS_SECRET` | repository secret, optional | Lets the `dev` job drive the reCAPTCHA-dependent browser steps against the deployed backend. Without it they are skipped and reported |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | repository variable | The DEV project's Firebase web key. Public by construction (Next inlines it into the client bundle), so a variable and not a secret. It is read from a variable so that the workflow file carries no key-shaped string |
| `ALERT_ASSIGNEES` | repository variable, optional | Who is assigned and mentioned on the issue opened when the nightly or the drift check does not pass, comma-separated. The workflow carries a fallback, so an unset variable cannot make the alert silent |
| `E2E_UPLOAD_SCREENSHOTS` | repository variable, optional | Set it to `true` while chasing a failure to have the failing step's screenshots uploaded. Off by default, for the reason below |

Neither address is a secret, which is why they are variables: seeing in the log
which identity a run used is worth more than hiding a service account's name.

**The screenshots are opt-in because this repository is public.**
`.e2e-artifacts` holds a full-page screenshot and the page text of the step
that failed (never a trace: see "Diagnosing a failing step"), and the admin-driven specs fail on screens (Approvals, Members,
the membership roster, the appointments queue) that render whatever the
project holds, not only the fixture's own rows. An artifact on a public
repository can be downloaded by anybody, so the upload waits for
`E2E_UPLOAD_SCREENSHOTS`, and keeps them for a day rather than a week. The
ledgers upload whenever a run fails, which is why a ledger may hold fixture ids
and harness addresses and nothing else (see "A ledger holds no credential").

**A cancelled run is the one bad case.** Teardown runs in a `finally`, so a
failed run still clears up, but a run killed part way leaves its fixture on the
dev project and its ledger in a workspace that is about to be deleted. Hence
`cancel-in-progress: false`, and hence the failure path always uploads
`.e2e-state`: the ledger is what a person needs to tear a stranded fixture down
by hand.

A red teardown step therefore has to keep meaning one thing: rows were left on
dev. It skips, with a line saying so, when `.env.e2e.local` was never written,
because the harness has no project to write to until that step runs and a job
that died before it cannot have seeded anything. Everything from that step
onward tears down as before.

The Mailpit download itself is retried (`--retry 5 --retry-all-errors`): it is
a third-party CDN on the critical path of every run including the nightly, and
retrying it blindly is safe because the download is pinned to a version and
checked against its published SHA256.

**Every run writes a job summary, and a failing spec writes an annotation.**
`writeJobSummary` in `scripts/run-e2e.mjs` puts a spec-by-spec table on the
run page (verdict, steps completed, steps skipped, and the sentence saying
where it stopped) and emits one `::error` per failing spec, anchored to that
spec's file so it surfaces at the top of the run and in the pull request's
checks. It writes only when `GITHUB_STEP_SUMMARY` is set, so a laptop run is
unaffected, and it is wrapped so a summary that cannot be written never fails
a run.

The verdict in that table comes from `markerShortfall` and is never
recomputed. That function is the guard: it knows a spec which wrote no marker
never ran, and that a skip for the wrong reason is not a pass. A table that
worked the verdict out for itself could disagree with the exit code, and a
green table over a red run is worse than no table. The step counts beside it
are presentation only.

**If you add a spec, you get a row for free**; the table is built from the same
`selected` list the runner drives. What needs maintaining is the shortfall
sentence: it is the whole content of the "Stopped at" column, so a new kind of
failure should say where it stopped in that sentence rather than only in the
log. The annotation is one per SPEC and not per step, on purpose: eight
annotations for one broken page is the noise that teaches people to scroll
past annotations.

**A green CI run still does not replace the manual dev smoke pass**, for every
reason in "What this suite does not cover" above: Chromium only, no Google
sign-in, no rules, and no infrastructure beyond what the specs happen to touch.
