# The application system

One application form a term, for every programme. A person ticks the
programmes they want, ranks them, says whether they would facilitate, and
answers only the question sets that apply to them. Each programme's lead
reviews and decides for that programme. Everybody hears on one decision day.

This document is the contract. The shapes are in
`src/lib/applications/model.ts`, and every rule below is a pure function with a
test, so where this page and the code disagree, the code and its tests win and
this page is the bug.

## The words

Use these, one way each, in code and in the interface.

| Word | Means |
| --- | --- |
| application form | The one form for a term. Stored on an admission round. |
| programme | A fellowship or the incubator, for one term. |
| stream | A programme's own questions. The only questions that can be scored. |
| question set | A group of questions shown to the people it applies to: everybody, a kind of programme, one programme, or people who would facilitate. |
| rank, 1st choice | Applicants rank what they tick. `choiceNumber()` gives 1 for a 1st choice. |
| lead | Decides one programme. |
| reviewer | Reads, scores and comments on one programme. Cannot decide. |
| Accept, Pool, Decline | The three decisions a lead can make. Decline is for spam or not eligible. |
| pooled applicant | Somebody no programme they ranked took. The committee's word, never shown to them. |
| invitation | An offer of a programme they did not pick. They accept it. |
| No offer this time | What a pooled applicant with no invitation hears. |

Applicants never read "waitlist" or "rejected" about a programme decision.
`WORDS_APPLICANTS_NEVER_SEE` in `words.ts` is the list a test holds copy to.

## Where the data is

| What | Where | Written by |
| --- | --- | --- |
| The form | `admissionRounds/{roundId}` with `formVersion: 2` | Admins, through routes |
| Question sets | `admissionRounds/{roundId}/questionSets/{setId}` | Admins, through routes |
| An application | `admissionApplications/{roundId}__{uid}` | The applicant, through routes; decision day |
| A review | `admissionReviews/{roundId}__{applicantUid}__{reviewerUid}` | That reviewer, through a route |
| Decisions | `admissionDecisions/{roundId}__{uid}` | Leads and admins, through routes |
| Assessments | `admissionAssessments/{roundId}__{uid}` | An admin asking Claude or Pangram, through a route |

Every one of these is `allow read, write: if false`. Nothing is read or written
from a browser. The routes run on the Admin SDK and are the boundary.

A round with `formVersion: 2` is an application form and is edited only by the
application form's own routes. The older round editor and its routes belong to
rounds without it.

A round with `formVersion: 3` is the second kind of term, one whose courses
each take their own applications: see "A term whose courses each take their
own applications". Nothing in this table reads one.

### What is kept apart from an application

Three things about a person are not on the application, and each is held
narrower than the application is.

**The access-requirements answer.** The last step has one optional box, with
the older form's question, and what somebody writes there is in practice
about their health, a disability or who they care for. It is stored where the
older rounds store it, `admissionApplicationPrivate/{roundId}__{uid}`: a
collection of its own, at the application's own id, holding that one answer.

- It is not in `draft` and not in `sent`. It is saved as it is typed, through
  a route of its own (`application/access-requirements`), there is one copy,
  and an admin reads what is stored at that moment. It can be changed until
  the close and needs no second Send. The form saves the draft first, because
  the first save of a draft is what creates the application, and a row is
  only ever written beside one: the application's id is the only way back to
  the row. Both deletions take the row in the application's own batch.
- The applicant reads back their own, and a view-as session is refused, the
  read included, because the session is then not theirs.
- **Only an admin reads anybody else's**, by pressing a button on the review
  screen, and every read appends a log line of kind `access-requirements-read`
  in the transaction that reads it
  (`applications/[uid]/access-requirements`, a POST). A lead and a reviewer
  are refused before anything is read. The answer is in no payload a review
  screen is sent and not in the record kept afterwards.
- One file under `src/lib/applications/` names the collection
  (`applicant/accessRequirementsDoc.ts`), two modules import it, and two
  routes import those. `tests/applications-d2-zeta-access-requirements-boundary.test.mjs`
  walks the tree for anything wider, and lists every route in the site that
  can reach an answer with what it is.

**The record kept after a term.** `memberRecords/{uid}/applications/{roundId}`
(what they applied for, the outcome, average scores, each reviewer's overall
comment) is written when a term settles or a form is destroyed, and it
outlives both the form and the account. It holds reviewers' comments about a
named person, so it is read by admins and nobody else: one panel shows it, on
the admin Members page, and `tests/applications-d2-zeta-member-record-readers.test.mjs`
walks the tree for a second.

**The log.** A log line about an application names the applicant by account
id and never by name. The log is kept when an account is deleted, so a name on
a line would outlive the person's account; the id leads to the name only while
there is an account. That covers the five `application-` kinds and
`access-requirements-read`: who a line is about is `subjectUid`, and the
sentence says "an applicant". Anything that draws a line looks the name up
then, and says "somebody whose account has been deleted" when there is none
(`subjectLabel()` in `review/audit.ts`).
`tests/applications-d2-zeta-audit-names.test.mjs` lists every file that
names one of those kinds and runs every writer.

### The fence

A form sits in the same collection as the rounds that came before it, so every
route, page, job and lookup written for those rounds can be pointed at one.
None of them knows a form's programmes, its question sets or decision day, and
none may treat a form as a round. Each asks `isApplicationForm` of the stored
document and then does one of three things.

- **It refuses.** Every older route answers 409 with one sentence
  (`refuseApplicationForm` in `src/lib/admissions/formFence.ts`), after its own
  "not found" answers and before it writes, sends or serves anything. The
  older applicant routes do it through `loadRound`. The older pages stand
  aside the same way. The round page shows that sentence and, for an admin,
  keeps the danger zone, and it links to the form's own pages for somebody
  those pages open for: an admin, or a lead or reviewer the form names. The
  appointment queue answers as it does for a round that is not there.
- **It leaves the form alone.** The two scheduler jobs that walk open rounds
  skip a form and count it, so nothing older emails an applicant on one. The
  lookup behind the course pages drops a form, so one is never offered as a
  single course's own intake. A course's page does offer the form, by another
  door that the form's own code decides: see "A programme and its course
  page".
- **It serves both**, on purpose: destroying a round, deleting an account, the
  member record, the list of one person's applications, the apply page and
  the page that reads one application back. Each of those two pages shows a
  form on the form's own screen, which it asks for first. Everything after
  that is the page's older half, and to it a form is a round that is not
  there: the older apply flow's loader answers nothing for one, and the page
  that reads an application back answers not found, so neither older screen
  is ever drawn for a form. The apply page's title keeps the same order, so a
  form that is still a draft has no title of its own, as it has no page.

The refusal comes after a route's "not found" answers, never before them. A
form nobody has opened reads to an applicant as a round that is not there, and
somebody who may not see a round is not told it is a form. So who is asking
comes before what the round is, on every older route that refuses: an account
with no role is given one answer by each of them, whatever its id addresses
(a form, a form nobody has opened, a round of the older kind in any state, or
nothing). The decide route reads the round first, because its decider is
named on the round, and answers "not found" to anybody who may not see it
before it says anything else.

`tests/admissions-form-fence.test.mjs` walks the tree for every route, page and
layout with a round id in its address, and for every other file that can
address a round. Each is listed with what it does about a form, and what its
entry says is read out of the source and then executed. Every handler that
refuses a form itself also says what its refusal comes after, and each staff
route is run as an account with no role against everything an id can address.
A new one fails until somebody decides what it does.

The routes under `/api/admissions/forms` are the form's own, and the routes
under `/api/admissions/rounds` are the older ones. A form's own route reaches a
round only through `src/lib/applications/`, whose loader answers null for a
round that is not a form, so the fence holds in the other direction too.

**A per-course term is fenced the same way.** Every older place that asks
`isApplicationForm` asks `isPerCourseTerm` beside it and does the same with the
answer: an older route refuses one (`refuseApplicationForm` refuses both
kinds, each in its own sentence), and the older jobs and lookups leave one out.
The combined form's own code never reads one either: `loadForm` answers null
for it, so every route of the form's application side answers it as a round
that is not there. Only the course hub's loaders that opt in read one, through
`hubTermOf`. The fence test lists what every file that can address a round
does with this kind (`perCourse`), lists every caller of a door to one
(`PER_COURSE_READERS`), and runs every older handler against one.

## The four rules everything else follows from

**1. An applicant's own document changes only when the applicant acts, when
decision day publishes, or when an admin offers a place somebody gave back
after it** (see "A place given back after decision day"). Scores and comments
are in `admissionReviews`. Each
lead's decision, each pooled applicant's outcome and each exception are in
`admissionDecisions`. Neither is reachable from anything that serves an
applicant: `tests/applications-boundary.test.mjs` walks the import graph of
every route gated by `requireApplicant(`, every public page and
`src/lib/applications/repo.ts`, and fails if one arrives at
`src/lib/applications/staffRepo.ts` or at a file that names either collection.
So "nobody hears anything early" is a property of the import graph, not
something each screen has to remember.

One field is written by neither: `invitation.lastReminderOn`, the London day
of the last reminder for an invitation nobody has answered. The reminder job
(`src/lib/scheduler/jobs/applicationInvitationReminders.ts`) writes today
into it before it sends, so a day sends at most one. It reads no decision
document and changes nothing the person was told. `confirmReminderOn` is its
twin for the reminder to confirm a place
(`src/lib/scheduler/jobs/applicationPlaceConfirmations.ts`, below).

**2. There are two copies of what the applicant wrote, and what a send
replaces is kept.** `draft` is what the form is showing and is saved as they
type. `sent` is the application of record and is replaced whole each time
they press Send. Reviewers read `sent` and nothing else. An applicant can
change their answers until the close, and a half-made change never unseats
the application they already sent.

When they do send again and something is different, the application of
record that send replaces is kept on the same document (`sentHistory`), with
when it was sent, and the people reviewing the application are shown what
each part said before. A send that changes nothing keeps nothing. See "What
an application said before".

**3. One place a term.** A person is placed on the highest programme in their
own ranking that accepted them (`placementFor`). A second place exists only as
an admin's named exception, given after decision day (see "A second place").

**4. Nothing is stored that can be worked out.** Section scores, choice
numbers, who is pooled, free places and whether decision day is ready are all
derived when they are read (`scoring.ts`, `decisions.ts`). A lead changing
their mind needs no recount.

## Who can do what

`src/lib/applications/access.ts` holds the only predicates a staff route uses.

| | Reads an application | Scores and comments | Decides | Edits the programme | Runs the term |
| --- | --- | --- | --- | --- | --- |
| Admin | every one | every programme | every programme | every programme | yes |
| Lead of a programme | those that ranked it, and anybody who joined it by invitation | that programme | that programme | that programme | no |
| Reviewer of a programme | those that ranked it, and anybody who joined it by invitation | that programme | no | no | no |

"Runs the term" is the form itself, the outcome each pooled applicant hears,
revoking an acceptance, an exception, the decision-day send, and offering a
place given back after it.

**A refusal says nothing about an application its caller may not read.**
Deciding is a right over a programme, and reading is a right over one
person's application. So a writer that is handed somebody's id asks
`canReadApplication()`, the predicate the review screens read by, before it
names the applicant or says where their application stands. Somebody who may
not read the application is answered exactly as if nothing had been sent: the
same status, the same words and no name, whatever the real reason, for one
decision and for several at once. Somebody who may read it is told what is
in the way. `tests/applications-readable-before-answering.test.mjs` lists
every function under `review/` and `decisionDay/` that takes the database,
with what it is handed and what holds it, and reads each entry's claim out
of the source.

**Nobody reads or decides their own application on a committee screen.**
Anybody on the committee can apply, an admin included, and what is scored
and decided about a person is not theirs to see before decision day. So
every committee screen is built for whoever is looking, with their own
application left out before anything is listed or counted: the review list
and the review screen (`termPictureFor()` in `review/term.ts`), and pooled
applicants, decision day and the term page's pooled numbers (`termsFor()` in
`decisionDay/plan.ts`, read as `shown`). A number that counted it, beside a
list that did not show it, would say where it stands, so it is in no number
either: not a count of people, and not a programme's places. The two pages
an admin runs the term from say so in one line whenever the viewer has
applied, wherever their application stands.

Every writer refuses the caller's own id in one sentence (`OWN_APPLICATION`
in `review/refusals.ts`), before anything is read: a decision, an acceptance
taken back, and the outcome a pooled applicant hears. "Everybody with nothing
picked" is everybody but the caller. Their own outcome is another admin's to
choose. The writer of a pooled outcome still counts free places over the
whole term, whoever is asking, so an invitation always has a real place
behind it.

**The send still tells them.** Decision day is one send for the whole term,
and an admin who applied hears on it like everybody else. `termsFor()` hands
back the whole term beside the one the viewer is shown, and the whole term is
read for two things only: the send itself, and whether it may go
(`sendBlockersFor()`). An application of the viewer's with no outcome holds
the send like anybody's, a press publishes their result and emails them, and
the term is marked as sent only when they have one. What holds the send is
said in the words of what the viewer is shown, and when the only thing in
the way is their own application, one sentence says that and nothing about
what it needs. The number a press sends back is the number the page showed,
so it is counted the way the page counted it.

`tests/applications-own-application.test.mjs` lists every function that
reads the committee's lists of applications, decisions or reviews, with
whether it leaves the viewer's own out or why it reads everybody, and every
function that holds the whole term, with what it does with it.

**A view-as session is not the applicant.** Admin "view as" borrows a
member's session, so every read addressed by "the caller's own uid" would be
the member's. An application is its owner's to read: the people who review it
read what was sent and never the draft, and the SU membership answer is
shown to nobody but an admin, on one page. So while a view-as session is live
(`markerIsLive`, the one comparison the admin area and the write guard go by)
the person's own application is not shown and not read. The form
(`/apply/<roundId>`), the list (`/applications`) and the page for one
application (`/applications/<roundId>`) each draw a notice in its place
(`src/features/applications/viewAsNotice.ts`). The form's own `GET` and the
list's `GET` refuse, as every write already does. The dashboard card offers
the way to the list and names nothing on it. Whether the member holds a
place is not asked either (`holdsPlace()`), so the dashboard and the list of
their programmes (`/learn`) cannot tell, and do what they do for somebody
who holds one: neither says the member is on nothing, and neither says they
are not. The check comes before the read
on each of them, so nothing of the application is fetched to be left out
afterwards, and nothing of it is in the page. A marker left over from a
session that has ended is not a session. A round of the older kind keeps the
rule its own page states. `tests/applications-view-as-own-application.test.mjs`
lists every place under `src/app` and `src/features` that reads the caller's
own application, with how each is held to the check.

**Somebody who joins by invitation is read from the moment they accept, and
not before.** An invitation is to a programme the person did not pick, so
while it is only picked, or sent and not yet answered, that programme's lead
and reviewers are shown a number of places kept for invitations and never
the person. Once the person accepts (`joinedByInvitation()` in
`decisions.ts`), the programme's lead and reviewers read the application as
if it had ranked the programme (`canReadApplication()` takes the joined
programme beside the ranking), and it has a row in the programme's list,
marked `byInvitation`, standing as accepted, with no decision to make and
nothing of that programme's to score. If they later cannot make it, the row
stays, marked withdrawn, like anybody else's who left after applying.
Somebody who says no thanks is never read by the programme they turned down.
`tests/applications-wave-h-joined.test.mjs` runs every kind of account
against every way an invitation can stand.

A lead edits their own programme's settings, with two exceptions that are
an admin's: closing the programme, and switching its scores on or off once
reviewing has begun on it (see "Scores").

A lead or a reviewer has to be an admin or SU-recognised committee, because
applications are personal. That is checked against their live user document
when they are named (`setProgrammeRoles` in `roles.ts`, the one writer) and
again every time the role is used (`isNamedWithStanding`), because nothing
takes a name off a form when its owner's standing changes. Only an admin
changes a lead. A lead can add and remove their own programme's reviewers.

Naming somebody is an access grant, so both of its questions (is the caller
this programme's lead, or an admin; is each person named eligible) are asked
inside the transaction that writes, of the form and the user documents that
transaction read. A lead who was replaced, or somebody named who stopped
being eligible, after the request began makes the transaction run again and
meet the refusal. The same two questions are asked once before it, to answer
a request that is plainly not allowed without opening a transaction, and that
earlier answer decides nothing by itself.

The round's `reviewerUids` is kept as the union of every lead and reviewer on
the form, with the `users.admissionsReviewer` flag that draws the sidebar
entry, so every existing gate keeps working without knowing about programmes.

**Somebody's answer about SU membership is an admin's to see, on one page.**
The form's last step asks whether a person has SU membership and tells them
the answer will not affect their application. The decision-day page shows an
admin each person's answer under their name, so that somebody can help the
people joining a programme to get their membership before term. That is the
one place the answer leaves its owner's own form, and four things about it
hold together:

- **Only an admin is sent it.** The page and its route answer whoever
  `canRunTerm()` refuses, and leave, before the page is built. No payload a
  lead or a reviewer is sent has the key in it, on any screen.
- **Nothing that decides, recommends or orders applications reads it.** It is
  read in one expression, where the page's three groups are listed (`groupOf`
  in `decisionDay/send.ts`), for people whose outcome is already chosen. The
  plan, the scores, the review screens and the send itself are never handed
  it, and pooled applicants, where an admin chooses what somebody hears, does
  not show it.
- **Never the viewer's own.** The groups are of the term as the viewer is
  shown it, so an admin who has applied is not on their own page.
- **Not in a view-as session.** A session borrowed from a member is not an
  admin's, and the member's own form and route answer it as the paragraph
  above says.

The site's privacy page says who is shown the answer and that it does not
affect whether a place is offered. `tests/applications-su-membership-answer.test.mjs`
lists every file outside the applicant's own form that names the answer, and
runs the page, the review screens and pooled applicants as an admin, a lead,
a reviewer and a view-as session.

## The Programmes page, the term's page and a programme's own address

The menu's Programmes entry opens `/admin/admissions/programmes`: every
programme of a term that is not over that the reader may open, a section a
term, then Earlier terms. The list is made on the server, by one module,
`src/lib/applications/programmes/list.ts` (`loadProgrammesList`), so that
anything else that lists programmes asks the same question. Nothing is
filtered in the browser.

- **Who is given what.** An admin every programme, a lead the ones they
  lead, a reviewer the ones they review (`roleOnProgramme`), and nobody else
  any. A form the reader has no role on is not read past its listing.
  Nothing about an applicant leaves the module but counts.
- **What a card says.** Its kind, then the programme's short name. For an
  admin and the lead, the two who open a programme's groups
  (`opensProgrammeGroups`): where the run is ("Week 2 of 6"), its live
  groups and how many hold a place, and at most one line of what needs them,
  the Overview's own sentence for a week a group has reached that is not
  ready or for a register not finished (`firstNeedsYou` in
  `src/lib/courses/programmeOverview.ts`; the Overview's other lines are too
  costly to work out for every programme). "Holding a place" is the run's
  learners' seats that are active or completed, by an aggregate count: the
  hand-over writes one for each person holding a place and giving the place
  back takes it off, so once people are handed over it is the term page's
  "places accepted", and before then the card says nothing of places. While
  a term takes or decides applications, a card the reader leads or reviews
  says how many applications there are and how many are the reader's to
  read, and that is the only time applications are read. "Review N" counts
  only on a programme the reader leads or reviews, as the term's page counts
  it: an admin who leads nothing is offered no Review on somebody else's
  programme.
- **The first button** is "Open AGI Strategy", to the Overview, for an admin
  and the lead, with "Review 3" beside it where it applies; for a reviewer it
  is the term's page's own button to the applications ("See applications" or
  "Review 3").
- **Where a term is**, in the Programmes page's words: Not open yet, Taking
  applications, Deciding, then Starting or Running, Running once any of its
  runs' own calendars has begun (a run's stored status is set by hand, so
  it is not asked). The chips on the term's page and the list of forms are
  unchanged.
- **When a term is over.** When its form is cancelled or archived, or when
  decision day has gone out and every programme on it is over. A programme
  is over when it is closed, when the run it names is gone, being destroyed
  or archived, when that run is marked completed or cancelled (none of these
  has its groups read, so a past term whose runs say so costs one read of
  its runs), or once the run's last session has ended (`runEndOf`, an archived group and a
  cancelled session left out). A programme that names no run, or whose run
  has no group with a dated session, is never over, and keeps its term in
  the list until an admin marks the run completed or cancelled or closes the
  programme. So a term with an incubator stays until the incubator's last
  session, after its fellowships have finished.

The term's page (`/admin/admissions/forms/[roundId]`) is titled by the term's
one name, the form's label, under a crumb back to Programmes, and each card's
first button opens the programme for an admin and its lead. Every page under
a term (a programme's tabs, the pooled applicants, the intake, the send, next
term, the form editor and the rooms) has "Programmes · Autumn 2026" as its
crumb, each part a link to its own page (`TermCrumb`). A programme's
own address with no tab (`.../programmes/[programmeId]`) forwards an admin
and the lead to the Overview and a reviewer to the applications, and draws
anybody else the tabs' "there is no programme here", as a programme that
does not exist does.

In the area's strip Programmes comes first and is lit on the term's page and
everything beneath it; Application forms keeps the list of forms and the form
editor. The course pages are a section of their own, with their own menu
entry for admins and course authors, since a course outlives its terms. The
Programmes entry is shown, as before, to admins and to anybody named on a
form.
`tests/programmes-page.test.mjs` runs all three pages and the list as every
kind of reader.

### Each programme in the menu, and the Programmes card on Home

The same list feeds two more places, and neither filters anything in the
browser.

- **The menu** (the sidebar and the phone's Menu). Under the Programmes
  entry, for an admin and a lead, the programmes of each term that is not
  over, under the term's name ("Autumn 2026", "Spring 2027 · applying",
  "Spring 2027 · deciding": the suffix only while the form takes or decides
  applications), each by its short name, opening its Overview and lit
  anywhere under the programme's own address, with "Review 3" where
  applications wait for this reader's reading as the list counts them. An
  admin is given every programme, a lead the ones they lead; a reviewer keeps
  the plain Programmes entry and is given none under it, and a run's track
  lead and a facilitator nothing new. A term leaves the menu when the list
  says it is over. The shell asks `GET /api/admissions/programmes/menu` once
  when it mounts, and only for somebody the Programmes entry is drawn for
  (`useProgrammesMenu`); the route answers `{ terms: [{ heading, programmes:
  [{ name, href, review }] }] }` and nothing else, and refuses anybody but an
  admin or an account named on a form that still stands
  (`readsProgrammesFor`); every answer, refusals included, carries
  `Cache-Control: private, no-store`. It is made by `loadProgrammesMenu` in the same
  module, which decides "over" as the list does and reads none of the cards'
  figures: the forms (a reviewer who leads nothing is answered there), the
  runs of the reader's terms past decision day in one `getAll`, each run's
  groups, and only while a term takes or decides applications and the reader
  leads one of its programmes, its applications and decisions. Until it
  answers, if it fails, and if it takes longer than three seconds, the menu
  is the one it always was: nothing is held open for the entries, and
  nothing is said. The answer is dropped, and asked again, when the account
  signed in or its role changes without a reload. A programme whose name is
  listed under two terms carries its term after its name for a screen
  reader. Nothing of the answer is kept in the browser.
- **Home.** A Programmes card first on an admin's Home ("Programmes", first
  in its column) and a lead's ("Your programmes", straight after the line
  saying the privacy policy changed, when it shows): a row for each programme whose groups the
  reader opens, by term ("Autumn 2026 · running"), each with its kind (on a
  laptop) and where it is ("Week 2 of 6", "3 applications for you to read",
  "No lead yet"), the card's first needs-you line where there is one, and
  Open to its Overview; "All programmes" (on a phone "All") opens the
  Programmes page. Rendered on the server from `loadProgrammesList` with
  `groupsOnly` (only the programmes whose groups the reader opens, so a
  reviewer who leads nothing costs the one query of the forms), by
  `homeProgrammesOf` in `programmes/home.ts`, inside its own Suspense
  boundary so Home never waits on it, and drawn not at all when the list
  cannot be read. It is asked for only for an admin or somebody named on a
  form, and never in a view-as session, as Requests waiting is not. An
  admin's "Applications to read" takes its figure from the same answer when
  it comes: how many applications wait for the admin's own reading ("Spring
  2027: 3 for AGI Strategy."), opening the term's page, where the Review
  buttons are, or the Programmes page when two terms have applications
  waiting for the admin. Until then, and without it, the row is the sentence and the
  list of forms it was.

`tests/programmes-menu-home.test.mjs` runs the route, the menu and Home as
every kind of reader.

### A programme's Overview, where every way in lands

The menu, the Programmes page, Home, search and a programme's own address
all open its Overview, for an admin and the programme's lead (a reviewer is
told the tab is theirs, as before). Two cards join today's, each worked out
on the server and drawn only when it has something to say:

- **Applications to read**, first, while the form takes or decides
  applications, and never for a closed programme (`applicationsToReadOn`,
  `programmes/overview.ts`): "14
  applications · 3 for you to read" and "Review 3" (or "See applications"),
  to the Applications tab. The count is the reader's own, by the term page's
  rule (`isTheirs`): the lead's, or an admin's who also leads it. An admin
  who neither leads nor reviews it reads "none for you to read" and is
  offered no count that is not theirs. Once decisions have gone out it is
  not shown. With no run yet, it comes first and "no run yet" under it. It
  reads the form's decisions for a reader whose count it is; the form's
  applications are the head's own read, shared within the page
  (`listSentApplicationsOnce`, React's `cache`), and an admin whose count it
  is not costs nothing more.
- **Requests**, after Needs attention, while requests about the
  programme's people wait: the head's own count (`requestsWaitingOnRunOnce`,
  one read shared by the head and the card), and "Open requests", the
  Requests page narrowed to the programme's run, where the head's "2 requests
  waiting" now goes too. For the lead that is the
  register corrections a lead decides (on a group they do not facilitate,
  not archived); for an admin requests to be excused, to go to another
  session and to change group too. Messages to the team and access needs
  belong to no programme and are in no programme's count. An admin reads "2
  requests from AGI Strategy’s people are waiting for an admin."; the lead
  "…waiting for you or an admin.".

Everything else on the Overview is as it was. `tests/programme-overview-front-door.test.mjs`
draws it, the narrowed Requests page and search as every kind of reader.

## A programme and its course page

A programme is for a course, and `programmes.<id>.courseId` says which: the
id of a course on the site, or null for a programme with no course page. It
is something else than `runId`. A course is the evergreen page; a run is one
term of it, and `runId` is the run accepted people are placed on: see "From
the form onto a course run".

**One writer.** The programme's `PATCH`
(`/api/admissions/forms/[roundId]/programmes/[programmeId]`) is the only
thing that stores it, for the programme's lead or an admin, from the "Course
page" box on the Settings tab. `editor/courses.ts` holds the one rule the box
and the route both go by, so the route accepts exactly what the box offered
the caller:

| A course that is | Can be picked by |
| --- | --- |
| published | the programme's lead, or an admin |
| a draft | somebody who may read a draft course: an admin, or a holder of `draftCourse` or `approveCourse` |
| archived, or not there | nobody |

"Not there" and "not yours to pick" are refused in the same sentence, after
the route has decided the caller may change the programme at all, so the
route says nothing about which ids exist. The box always shows the course
already chosen, whatever has become of it: by its title to somebody who may
read it, and by a few words in its place to somebody who may not, or when it
has been deleted. A tie already stored is never checked again by a later save
of the same page, so a course somebody else unpublished cannot stop a lead
changing their places.

**Nothing follows a course around.** A course can be unpublished, archived
or deleted after a programme is tied to it, and no write is made to the form
when that happens. Whatever reads `courseId` treats a course that is not
there, or has no public page, as no course.

### What the course's page says

`findFormsByCourse()` in `lifecycle/openForm.ts` answers, for each course,
the form that speaks for it and where that form is in its term. It is the one
place this is decided, for the course's own page and for the catalogue, and
it reads every form with the single equality `findOpenForm()` uses.

| The form is | The course's page |
| --- | --- |
| a draft, archived or cancelled | is told nothing, and is exactly the page it would be with no form |
| open, and its opening is still ahead | says the day applications open, and offers nothing to press |
| taking applications | says "Apply by Sun 18 Oct", and its button leads to `/apply/<roundId>` |
| closed, by the clock or by an admin, or further on | says applications have closed, and offers nothing to press |

"Taking applications" is `roundWindowState`, the predicate the form's own
routes refuse on, so a page never offers a button the form would turn away.
A draft is answered exactly as a form that does not exist, the same reading
the form's own page gives it. A cancelled form is the one status the two read
differently: its own page says applications have closed, and no course's page
says anything, because a term that was called off promises no decision day.

- **A programme that has been closed speaks for no course**, whatever it is
  still tied to: it is off the site and out of the form.
- **A closed form hands over only the times that have passed.** Closed by
  hand, the time written on it can still be ahead, and a page that printed it
  would say applications closed on a day that has not come.
- **It is one form whichever button somebody presses.** The button's address
  is `applyPathFor()`, built in one place, and it is the same for somebody
  signed in and somebody who is not: the form's own page decides what a
  person with no account sees.
- **Between two forms tied to one course**, taking applications beats opening
  soon beats closed (`pickLiveRound`, the ranking the course pages already
  used). So last term's form goes on saying it has closed until next term's
  is opened, and a draft for next term changes nothing.
- **A round of the older kind can still speak for a course.**
  `speakingRoundFor()` in `src/features/courses/fetchFormRound.ts` is the one
  rule: the form speaks, unless the older round is further along. With no
  tie, the page is handed the older lookup's own answer untouched.
- **An open-enrolment course keeps its own sign-up window.** The course
  pages' own rule (`roundOwnsDates`) is unchanged, so a tie to a course whose
  run admits everybody from a session picker puts no Apply button on it.
- **What a page is handed** is `CourseFormView`, written out field by field:
  the form's id and address, its state, its three dates, and from the tied
  programme when it starts as its lead wrote it and the run it places people
  on. Not the form's label, and not a programme's name, places or people.

## What the form asks

### About you, and the full name

The first step asks what joining the site asks (`AboutStep.tsx`), starting
with two names: **Full name** ("So the committee can tell people apart. Only
the committee sees it.") and **What should we call you?** ("What everyone else
sees."). Both are required to send (`aboutYouIssues` in `validate.ts`), and
for somebody with no account the step is their join request, so the full name
goes into their profile with the rest (`JOIN_FIELDS` in `applicant/join.ts`,
then `completeRegistration`).

For somebody with an account the step opens from their profile
(`aboutYouFromAccount`): the full name they gave, else the account's display
name, which for an account made with Google is Google's name for them. That
fills a box on their own form. It is saved on the application only when they
save, and never written back to the profile. A draft saved before the step
asked opens with the same name in the box (`openingContent` in
`ApplicationForm.tsx`).

Who sees which name follows the site's one rule (`src/lib/names/staffName.ts`):

- **The review screens** name an applicant by the staff rule, "Priya Shah
  (Pri)" (`applicantName` in `review/people.ts`): the full name on their About
  you, else the name on the account the application was made from, with the
  name they go by after it when it adds something. Everybody who reads an
  application is an admin or an SU-recognised committee member.
- **The application's own `displayName`** is the account's display name when
  it has one, as it always was (the save route builds it from `loadAccount`).
  It is read by the hand-over, the term's lists and the rows written onto a
  run, which course screens read, facilitators' included. So the full name is
  never copied into it: it travels on `aboutYou.fullName`, where every file
  that reads it names it and `tests/full-name-readers.test.mjs` lists them.
  `nameOnRecord` (`handover/holders.ts`), which writes the run's rows, reads
  `displayName` and never the full name.
- **A question an admin types** about a programme or about arranging its
  groups has every name each person holds taken out before it is sent: the
  full name on their application and the name they go by (a programme's row
  holds both, read back by `namesInStaffWords`; arranging reads the
  application), and every name on their account, the full name among them
  (`namesToScrubOf` in `src/lib/names/scrub.ts`).

### Question sets, and who is asked each

A question set's `scope` says who is shown it, and its role follows from its
scope. `setApplies()` in `sections.ts` is the one rule.

| Scope | Shown to | Role | Scored |
| --- | --- | --- | --- |
| `everybody` | anybody who has picked at least one programme the form carries, whatever its kind | `general` | never |
| `kind` | anybody who has picked a programme of that kind (a fellowship, or the incubator) | `general` | never |
| `programme` | anybody who has picked that programme | `stream` | where its questions say so and the programme uses scores |
| `facilitating` | anybody who said yes to facilitating | `facilitator` | never |

**The set for everybody is asked once, first.** Somebody who picks a
fellowship and the incubator is asked it once, before every other set. Where
it is asked is a rule and not a place in a stored list: `everybodyFirst()`
puts it first, `orderedSets()` and the editor's own list both go through it,
and `orderWithNewSet()` stores it first when it is made. Nobody is asked it
before they have picked a programme, because until then nobody reads the
answers.

**A form has at most one.** `createSet` (`editor/write.ts`) refuses a second,
inside the transaction that would have made it, from the sets the form
itself lists. The editor offers the choice only while the form has none.
Like any set it is made, renamed, edited and deleted by an admin, until
somebody sends an application and the questions lock. Its name is its
author's own, and `namedAsQuestions()` (`words.ts`) is how every screen says
it: "Shared" reads "Shared questions", and a name that already says it is
questions is left as it is.

**It is never scored.** The reader gives any set with this scope the role
`general` whatever is stored, so a scored question is refused on write and
cleared on read, and no programme's reviewers are offered a score for one of
its answers. A reviewer can still comment on one.

**Its answers are read by everybody who may read the application, and by
nobody else.** That is `canReadApplication()`: an admin, and the lead and
reviewers of each programme the person ranked or joined by accepting an
invitation. The review screen draws it as an open section, first, marked
"Asked of everyone" and "Not scored". It is what already held for a kind's
general set among the programmes of that kind. Nothing reaches anybody who
could not already read the application.

**Readiness.** Everybody who applies has to be asked something. A set for
everybody with a question in it meets that for every programme at once, and
then no kind of programme needs a general set of its own: one that is
missing or empty asks nobody anything, like a stream with no questions.
Without it, each kind with a programme open needs its own general set, as it
always has. An empty set for everybody is not there.

**A scope is copied by name.** Each function that copies a scope or turns
one into a role (`scopeForApplicant`, `scopeView`, `roleForScope`,
`familyOf`) is a switch with no default, so a scope it does not name fails
the build. `tests/applications-set-for-everybody.test.mjs` reads the scopes
out of `model.ts` and puts each through every copy, and runs the set through
the editor's routes, the applicant's and the review screen's.

### A set has two lines of its own

Besides its name and its questions, a question set stores two lines of text.
They are two fields, written in two boxes, and they are never one another.

| | The line shown to applicants | The note for admins |
| --- | --- | --- |
| Field | `applicantLine` | `intro` (the name is older than what it holds) |
| Who reads it | everybody who is asked the set | whoever edits the form: admins |
| Sent to an applicant | yes, with the set | never |
| Drawn | under the set's heading on its step, before its first question | in the editor only |
| Links | an `https://` address and `[words](https://address)`, as in a help line | none: it is shown as typed |
| Limit | `APPLICATION_LIMITS.setApplicantLine` characters, as typed | `APPLICATION_LIMITS.setIntro` characters |
| Which sets | every kind, the set for everybody included | every kind |

**Each is read from its own field and from no other.** The reader
(`normaliseQuestionSet`) gives a set stored before the line existed an empty
line, whatever its note says. The applicant's projection
(`projectQuestionSetForApplicant`) sends `applicantLine` and does not name
`intro`, so the note is not a field of what an applicant is sent, and it
does not stand in for a line that is empty. `SetLine`
(`src/features/applications/apply/SetLine.tsx`) draws the line and reads
nothing else of the set.

**Writing it.** Both go through the route that changes a set
(`changeSet`, `PATCH .../sets/[setId]`), each under its own name, and each
is refused under its own name when it is over its limit. A new set starts
with neither. Like the set's name and questions, both are an admin's, and
both lock once somebody has sent an application: the line is part of what
that person was shown. In the editor they are the two boxes under More, then
Rename: "Line shown to applicants" and "Note for admins".

**Where the line shown to applicants is drawn.**

| Where | Drawn | Why |
| --- | --- | --- |
| The applicant's form, on the set's step | yes, through `LinkedText` | it says how to fill that step in |
| "Preview as an applicant", from the editor | yes | it is the form itself, in a new tab |
| The form's last step, where the answers are checked | no | it lists answers under each set's name, and the line is not an answer |
| An applicant's page after sending | no | it lists no questions |
| The review screen | no | reviewers are shown the questions and the answers; the payload does not carry the line |
| What an application said before | no | a kept version holds what the person sent, and the line is the form's |

`tests/applications-set-line-for-applicants.test.mjs` holds each of these: it
writes both lines through the editor's route on every kind of set, reads
what the applicant's route and the review screen's then send, renders the
component, and reads the editor's two boxes out of the source.

### A question that asks for an order

A question's type is one of `short`, `long`, `choice`, `multi`, `scale` and
`rank`. A `rank` question's options are the things to put in order, two to
ten of them. The answer is the options the person placed, in their order:
each one of the question's own, none of them twice. They may place as many
as they like, and what they leave out is simply not in the answer. A required
ranking needs a first choice and nothing more.

**Stored as "several choices" is.** A list of option texts on the
application, so no rule and no stored shape changes: every collection here is
closed to browsers, and a list of option texts is a shape the routes already
wrote. The difference is the order. For `multi` the list is kept in the
question's own order. For `rank` it is kept in the person's, which is the
answer: the first entry is their first choice.

**A save cleans and a send checks.** `cleanContent` (`applicant/draft.ts`)
keeps only the question's own options, each once, in the order given, so
nothing stored can name an option twice or one the question never had. The
send reads the stored draft through the same clean-up and then
`answerProblem` (`validate.ts`), which refuses in words: "Pick at least a
first choice.", "Pick from the options.", "Put each one in your order once."

**Never scored.** `NEVER_SCORED_TYPES` in `model.ts` is the list, and it
holds `rank`. A ranking is an order somebody gave, not a piece of writing, so
there is nothing in it to give 1 to 5. The reader clears the flag whatever is
stored, the editor's route stores the question unscored whatever was sent,
and the editor never sends one. In a set whose Scored switch is on, the
switch passes a ranking by and its card says "Not scored". A reviewer can
still comment on it.

**One ranking control.** `RankList`
(`src/features/applications/apply/RankList.tsx`) is the form's one list that
somebody puts in order. The Rank step draws the programmes a person ticked
through it, and a ranking question draws the options they placed through it.
A row moves three ways, and none needs the others: drag its handle, focus
the handle and use the keyboard, or press its up or down button. So it works
with a keyboard alone and on a phone. For a ranking question the options are
tick boxes above the list (the chips "several choices" uses): ticking one
puts it at the end of the order and unticking takes it out. On a phone a row
that holds a sentence puts its two buttons under its name.

**How it is shown afterwards.** The review screen draws a ranking as a
numbered list, first choice first. What it is sent is the same field
"several choices" uses (`items`), and the question's `type` says which of
the two it is. The form's last step says the order in words ("1. Evals, 2.
Governance"). The same options in another order are another answer: the
applicant's page says they have changed something they have not sent, a send
keeps what it said before, and the review screen shows the earlier order
under the current one.

**When an author changes the options.** A ranking does what "pick one" and
"several choices" do. Once anybody has sent an application the questions are
locked, so nothing changes under an answer of record. Before that, only
drafts exist, and nothing writes to a draft but its owner: it says what it
said until their next save or send, which keeps what is still an option (a
ranking closes up in the person's order, "several choices" keep the ticks
that are left, and a "pick one" whose option has gone reads as not
answered). The form shows only what is still an option, and asks for the
answer again once they press Send.

**Every type is named wherever a type decides.** `answerProblem`,
`cleanAnswer` and the form's `controlFor` are each a switch with no default,
so a type they do not name fails the build: no type is ever checked, cleaned
or drawn as another. A question's options come from the programmes somebody
ranked only for a "pick one" (`optionsFor`).
`tests/applications-rank-question.test.mjs` reads the types out of
`model.ts` and runs each through all three, and runs a ranking through the
editor's routes, the applicant's and the review screen's.

### A help line can carry a link

A question's help line is plain text. An author types it, and an applicant
reads it under the question. A set's line shown to applicants is the same
kind of text, read under the set's heading, and everything below holds for
it too. Two shapes in such a line are drawn as a link, and nothing else in
it is ever markup:

- an address that begins `https://`, written out where it stands;
- `[words](https://address)`, which shows the words.

**One function and one component.** `linkedParts()` in `linkedText.ts` splits
a line into the parts that are text and the parts that are links.
`LinkedText` (`src/features/applications/kit/LinkedText.tsx`) draws them: a
text part as a text node and a link part as an anchor that opens in a new
tab with `rel="noopener noreferrer"`. Nothing is set as HTML. What a reader
sees is the words, or the address itself.

**Only `https:`.** Every other way of writing an address stays text exactly
as it was typed: `http:`, `javascript:`, `data:`, `mailto:`, an address with
no scheme, a path on this site. The scheme is read whatever its letter case.

**An address is on a named site, in plain characters.** Letters, digits,
hyphens and dots, ending in a name, with nothing before it: no name and
password, no number written as a site, and no character that only looks like
a letter. An address that fails this is not cut down to the part that
passes. The whole of it stays text, so no link goes anywhere but the address
a reader was shown.

**Where a bare address starts and stops.** It starts at the beginning of the
line, or after white space or an opening bracket or quote mark. It stops at
white space, a control character, a square bracket, `<`, `>` or `"`. A full
stop or a comma at its end belongs to the sentence, and so does a closing
bracket the address did not open.

**The words of a link are words.** `[words](address)` is a link only when
the words say something, carry no control or hidden direction character, and
name no site of their own other than the one the link goes to. Words that
read `example.org` over an address somewhere else are left as text, and each
address there that can stand by itself is linked to itself.

**The limit counts what was typed.** A help line is at most
`APPLICATION_LIMITS.questionHelp` characters and a set's line shown to
applicants at most `APPLICATION_LIMITS.setApplicantLine`, brackets and
address included.

**Two places draw one.** `HelpLine` in the form's `fields.tsx` draws a help
line and `SetLine` draws a set's line, both through `LinkedText`, and no
other file under the form's folders uses the component. The editor shows
either as typed, in its box.

**Where a help line is drawn.**

| Where | How | Why |
| --- | --- | --- |
| The applicant's form, under each question | through `LinkedText` | it is where the line is read and followed |
| "Preview as an applicant", from the editor | through `LinkedText` | it is the form itself, in a new tab |
| The editor's own Help text box | as typed, in the box | it is where the line is written. One sentence under the box says what becomes a link (`LINKS_HINT`), and a test runs that sentence's example through the function |
| The review screen | not drawn | reviewers are shown the question and the answer, not the help line |
| An applicant's page after sending | not drawn | it lists no questions |

`tests/applications-linked-text.test.mjs` runs the function against a table
of hostile input, renders the component and the form's own step over the
same table, and reads every `href` under the form's folders out of the
source. An address written out in full, or built on a fixed path of this
site, is what it says. Every other is on a list in that test with what it is
built from, and one entry there is made from what an author typed: the
component's.

## Scores

Scoring is per answer, 1 to 5, and optional per programme (`useScores`). Only a
stream set's questions can carry `scored`; the flag is cleared on read anywhere
else, the set asked of everybody included. A ranking is never scored, in any
set (`NEVER_SCORED_TYPES`).

- A reviewer's score for a programme is the mean of what they gave its answers.
- The section score is the mean of the reviewers' scores, one voice each.
- **A first review is blind to other reviewers.** A lead or a reviewer is not
  shown what anybody else gave or wrote about an application until they have
  saved a review of their own for it (`firstReviewOf` in `scoring.ts`). An
  admin can switch that off for the form (`revealOtherReviews`), which changes
  what leads and reviewers are shown.
- **What a review of their own is.** Where there is anything for them to
  score on the application, it is every one of those scores. Where there is
  nothing for them to score, it is an overall comment of their own, with
  something in it. Nothing to score is not already scored: a programme with
  scores switched off, a stream with no scored question, an applicant who
  left every scored question blank, and somebody who joined by invitation
  and so answered none of the programme's questions, all leave a reviewer
  with nothing to score, and none of those is a review. A comment on one
  answer is not one either. A score or an overall comment taken back makes
  it a first review again.
- **It is one answer for the application, across every programme on it that
  the person reviews.** An overall comment is one text about the whole
  application, and a comment on a shared answer belongs to no one programme.
  So somebody who reviews two programmes an applicant ranked has both to
  finish before either shows them anybody else's, and what they are shown is
  the same whichever of the two they open the application under. `lookingAt`
  in `review/term.ts` is the one place the rule's question is put together,
  with every programme the application is listed on, and the list and the
  review screen both ask through it.
- **While anything is held back, the screen says what is left to do.** The
  payload carries it (`others.until`) and
  `src/features/applications/review/otherReviewsWords.ts` words it: answers
  still to score here, answers still to score for another of their
  programmes, or an overall comment.
- **A programme's scores are its lead's to switch until reviewing begins on
  it, and an admin's from then on.** Scores decide what a review of the
  programme is. So once any review says something about an application on
  the programme's list (`reviewingHasBegunOn` in `scoring.ts`), switching
  them on or off is held to an admin, as closing the programme is.
  `changeProgramme` asks inside the transaction that writes, and the
  settings page shows a lead the switch switched off, with the reason.
- **An admin is never blind.** An admin is shown every score and comment, on
  every programme, whether or not they have scored and whatever the switch
  says: on a programme's list, on the single application and in the
  recommendations made from the scores. "Admin" is the role on the site,
  never a role on a programme, so a lead who is not an admin still scores
  blind first. `otherReviewsShownTo` in `scoring.ts` is the whole rule. Every
  caller hands it the one object `lookingAt` made, which carries the
  caller's own standing, and nothing else reads the switch as a condition:
  `tests/applications-review-routes.test.mjs` walks the tree for both, and
  holds that whether there is anything left to score (`hasScored`, which is
  true of nothing) decides the list of applications still waiting and
  nothing about whose work anybody is shown.
  `tests/applications-blind-first.test.mjs` runs the rule through the routes
  for every kind of "nothing to score".
- **Names are shown.** Reviewers see who they are reading. The form says who
  reads an application and does not mention names.

## What an application said before

An edit counts only once the applicant presses Send again. What that send
replaces is not lost: it is kept, and shown to whoever reviews the
application.

### What is stored

Three fields on the application document, beside `sent`. None is on a
document that has never needed it.

| Field | Means |
| --- | --- |
| `sentHistory` | The earlier applications of record, oldest first. Each is `{ content, sentAt }`: a whole content, exactly what `sent` held, and when THAT version became the application of record. |
| `sentHistoryDropped` | How many earlier versions are no longer kept. |
| `sentChangedAt` | When `sent` became what it is now: the first send, or the latest send that changed something. |

`sentAt` is the last press of Send and moves even when nothing changed, so it
cannot say when the current version began. `sentChangedAt` can, and the date
under an earlier answer and the line about a score both need it.

`sendApplication` (`applicant/store.ts`) is the one writer, inside the
transaction that replaces `sent`. It compares the new content with the stored
one, both read through `normaliseContent` (`sameContent`, in
`versions/kept.ts`). ANY difference is a change: an answer, About you, the
ranking, facilitating, availability, the SU membership answer, the university
address the account held at that moment. The comparison does not ask what a
screen shows, because what is kept must not depend on how it is drawn.

It is on the application document so that whatever deletes an application
deletes its history in the same write, and so that it needs no collection,
rule or index of its own.

### How much is kept

A document has a size limit, and the draft and the application of record have
to fit beside the history. `SENT_HISTORY_LIMITS` (`model.ts`) holds it to 10
earlier versions and 300,000 bytes. Beyond either, the oldest version THAT IS
NOT THE FIRST is dropped, and counted in `sentHistoryDropped`, so a screen
can say "Changed 14 times" truthfully when only 10 can be opened. **The first
version sent is never dropped** (`keepVersion`): with the first alone over
the weight, the history is the first, alone.

The cap only ever drops from between the first version kept and the next, so
that is the one place the kept versions are not consecutive (`hasGap`).

### Who is shown it

Whoever may read the application: an admin, and the lead and reviewers of a
programme the person ranked or joined by invitation. Nobody else, and never
the applicant. Their own routes build what they answer field by field
(`applicant/project.ts`) and name none of the three fields.
`tests/applications-versions.test.mjs` lists every file under `src` that
does name one, both ways, so a new reader is written down from the change
that adds it.

The record the committee keeps about a person (`memberRecords`) holds none of
the applicant's writing, from the version on record or from one before it.

### How the review screens show it

`review/earlier.ts` reads the versions PART BY PART, not as whole earlier
applications. A part is one thing the screen draws: one answer, one About
you fact, the ranking, whether they would facilitate, when they are free.
For each, the versions are collapsed into runs in which the part said the
same thing. The last run is what the screen already shows. The runs before
it are what it said before, newest first, each with the day the first
version of that run was sent. A part that never changed shows nothing extra.

- **Only what the screen shows is a part.** The SU membership answer is kept
  with every version and is not read there: the form tells applicants it
  does not affect their application, and reviewers are not shown it. An
  answer to a programme the person has since unticked is kept too and is not
  shown; the ranking's own history says the programme went. A university
  address in an earlier version is an admin's to read, as the one on record
  is.
- **So a change can be counted and have nothing to open.** The line under
  the applicant's name counts every change to the application of record, and
  says so plainly when none of it is on the screen.
- **A question they were not asked is not an answer they gave.** A version in
  which a question set did not apply (the programme was not ranked yet, or
  they had not said yes to facilitating) is passed over when that set's
  answers are compared, and the set's card says once when it joined the
  application (`setAddedOn`). Asked and left blank is different: that is an
  answer, and reads "No answer."
- **A score and a comment stay on the question, not on a version.** Where a
  score was given before the answer last changed, one line under the answer
  says so (`changedSinceScoredLine`). A review row records when it was last
  saved, not when each score was given, so the line is said only when it is
  certain: the reviewer has saved nothing since before the change. It names
  nobody whose review the reader is not shown.
- **When a part last changed is said only when it is known.** A value first
  seen right after the gap the cap leaves may have arrived in a version that
  is gone. Its day is still shown, and nothing is claimed about a score
  against it.

The words these screens use for all of it are in
`src/features/applications/review/changesWords.ts`.

## Decisions and decision day

A lead's decision for their programme is Accept, Pool or Decline.
`outcomeFor()` turns all of a person's decisions into the one thing they hear:

| Outcome | When |
| --- | --- |
| accepted | A programme they ranked accepted them, and none ranked higher still owes a decision. |
| invited | Pooled, and the committee picked an invitation to a programme on the form. |
| no-offer | Pooled, and the committee picked no offer. |
| declined | Every programme they ranked declined them. Not emailed unless an admin says so. |
| needs-outcome | Pooled, and nobody has picked yet. Holds the send. |
| undecided | A programme still owes a decision. Holds the send. |

A programme owes a decision until it decides, or until a programme the person
ranked higher accepts them (`owesDecision`).

Somebody who ranked nothing the form carries is pooled, never undecided. No
programme they ranked took them, which is what pooled means, and no programme
can owe them a decision, so the committee picks what they hear. The send
refuses an empty ranking, so this is only ever a stored application the form
has changed under.

`tallyTerm()` gives every count the manager shows and `readinessFor()` says
whether the send may go. `tests/applications-model.test.mjs` runs the whole
arithmetic against a term of 122 applicants: 66 accepted, 2 invited, 53 no
offer, 1 declined, 121 emails.

Nothing is emailed before decision day. The send is one action by an admin: it
publishes each outcome onto the applicant's own document (`result`, and
`invitation` where there is one) and sends the emails. Until it runs, every
applicant's status stays "sent".

### A test before the send

No press of Send is taken until an admin has sent themselves a test of the
emails as they are worded now. The test is the page's "Send a test to me":
the first person's real email in a group, to the admin's own address. It is
never the admin's own: an application of theirs is not in the group a test
is taken from, as it is not on the page. Each one that is handed to the mail
provider is recorded on the form as
`decisionEmailTest`: who sent it, when, and a fingerprint of every decision
email's wording at that moment (each programme's own `emailWording`, and the
form's `noOfferWording`). A test this copy of the site held, or one to an
address on the do-not-email list, reached nobody and is not recorded. A
programme's own test, sent from its settings page, is not this test and
leaves no record.

`testStanding()` in `decisionDay/tested.ts` compares the record's fingerprint
with the form as it stands: `fresh`, `stale` (a decision email's wording has
changed since), or `none`. Nothing stamps a "wording changed" time, so no
writer of wording has to remember to, and wording put back to exactly what
was tested is tested wording again. `sendBlockers()` and `owedBlockers()`
(`decisionDay/plan.ts`) hold both kinds of press on anything but `fresh`,
with a sentence that says which, and a caller that hands over no answer is
held too. A press composes its emails from the same reading of the form it
judged the test against. The decision-day page's last readiness row says who
tested and when, or that a test is owed.

### What became of the email

A result is published first and its email follows, so the two can come apart:
the mail can be down, or a press can be cut off between them. `result.email`
records what became of the email, and that record is what a later press of
Send goes by.

| `result.email` | Means | A later press |
| --- | --- | --- |
| `owed` | Not sent, for certain: never tried, or tried and known to have handed nothing over. | Sends it. |
| `sending` | A press has taken it up and has not yet recorded what happened. | Leaves it. |
| `sent` | Handed to the mail provider. `result.emailedAt` says when. | Leaves it. |
| `not-sent` | Deliberately not sent: a declined application with "Email them" off. | Leaves it. |
| `held` | This copy of the site may not write to that address. | Leaves it. |
| `suppressed` | The address is on the do-not-email list. | Leaves it. |
| `unconfirmed` | It may or may not have gone, and nothing can say which. | Leaves it. The page names the person. |

Only `owed` is ever sent, and it is taken up in a transaction that requires
the state to be `owed`, so two presses racing cannot both send it. That is the
whole of "nobody is emailed their decision twice". A failure is recorded as
`owed` only when it is positively known to have handed nothing over
(`handoverAfter`); anything else is `unconfirmed`. A `sending` older than any
press can live reads as `unconfirmed` (`emailStanding`), and so does a stored
result that does not say: nothing is sent on a guess. Both functions are in
`decisionDay/emailState.ts`.

This is still decision day writing to the applicant's own document, and
nothing else doing so: the press that publishes a result, and a later press
that sends an email the first one left owed, are the same send. Neither
changes what the person was told.

The term is marked as sent (`decisionsSentAt`) once everybody has a result. An
email still owed does not hold that back, and stays listed on the decision-day
page until it goes.

### What was sent is a record

A person's `result`, and what became of its email, are written once by the
send, and no reply and no offer of a freed place changes them. A reply does take its owner out of the term.
So the decision-day page reports the send from everybody it addressed
(`everybodyAddressed()` in `decisionDay/plan.ts`): the people in the term,
and anybody already told who has since left it (`left` on the plan), each
read through what they were told (`toldTo()`). "6 people applied" and each
group's list stay as they were when somebody gives a place back, and once
the term is marked as sent each readiness row's detail is counted from the
results too. What a press can still do (who is left to tell, which emails
are owed, whose account is waiting) is of the people in the term, as is
every count of places.

### Once somebody has been told

The send publishes one person at a time and can stop part way: a mail server
that is down, or a term too big for one press. So "this person has been told"
(`hasBeenTold()`: their own document carries a `result`) comes before "the
term has been sent" (`decisionsSentAt`), sometimes by a whole press, and a
later press skips anybody already told. From the moment a person is told,
what was decided about them is fixed: a lead's Accept, Pool or Decline, an
admin taking an acceptance back, and a different pooled outcome are each
refused for that person, inside the transaction that would have written, with
a sentence that says what can still be done. Otherwise the committee's
screens could come to say one thing while the person holds another. After
that, a place changes hands only when its holder gives it back (see
"Replies"), and a place given back can be offered, once, to somebody told
"No offer this time": that is the one outcome that changes after the send,
and it has a writer of its own (see "A place given back after decision
day"). The pooled applicants' writer still picks nothing after the send, and
its refusal says where a freed place is offered instead.

### Once decision day has begun

A form takes applications when its status is `open` and the clock is inside
its dates, and nothing moves the status when the close passes. So there are
two ways to take applications again, and from the first person told
(`decisionDayHasBegun()`: the stamp, or before it the form's own counters)
both are refused: the status route will not reopen the form, and the form's
editor will not move when applications open or close (`changeForm` in
`editor/write.ts`), because on a form still marked `open` a later close would
take applications again at once. From the first person and not the last,
because a send can stop part way: a form that took applications again then
would let somebody decided on and not yet told send a different application,
and the next press would tell them a decision made about the one before.

### Accepting somebody approves an account that is still waiting

A person can apply before their join request has been looked at. When they
are accepted, `approveWaitingAccount` (`accounts/approve.ts`) makes the
change the Approvals tab makes: `pending` becomes `member`, with who
approved and when. It checks three things itself, inside the transaction
that writes: the account is waiting (a member, a committee member, an admin
and a refused account are left exactly as they are), the person's own
application on the form shows an acceptance (a place they were told they
have and have not given up, or an invitation they have accepted), and the
approver named is an admin right now. The decision-day send calls it for
each person it tells they are in. The route an invited person accepts
through calls it too (`accounts/afterReply.ts`), naming the admin who sent
the decisions, after the reply has been written and never as part of it: an
approval that cannot be made leaves the reply standing and the account in
Approvals, and the next press of Send approves it.

### The daily reminder for an invitation

Somebody invited is reminded once a day, from 10:00 in London, from the day
after they were told up to their own reply-by day, until they reply
(`decisionDay/reminders.ts`). The job ships switched off. The decision-day
page says invited people are reminded only while a scheduled run has
actually run it (`decisionDay/armed.ts`). A freed place offered after
decision day is not reminded, by name (`freed-place`): see "A place given
back after decision day". A reminder is the invitation again, word for word,
so it repeats the personal note the invitation carried, if an admin saved
one (see "Claude and Pangram"); the job reads the person's own decision
document for that and writes nothing to it.

### Confirming a place by a day

A form may carry `placeConfirmBy` ("Places confirmed by" in the form's name
and dates). With none, a place is presumed and "I'm coming" is optional, as
below. With one (`status/confirming.ts`):

- the "You're in" email asks them to confirm by that day; a programme's own
  wording keeps its words and gets the sentence after them;
- their application page says "Please confirm by …" under "I'm coming", and
  after the day, that their place may go to someone else;
- the `application-place-confirmations` job reminds anybody holding a place
  who has not said they are coming, once a day from 10:00, from the day after
  they were told up to that day, through `confirmReminderOn`. It ships
  switched off; switch it on at Site status. The courses row of their
  notifications stops it;
- the programme's People tab says who has not confirmed, and after the day
  shows them as "Not confirmed by …".

AFTER THE DAY NOTHING HAPPENS BY ITSELF. The place is still theirs. To give
it to somebody else, the lead or an admin takes them off on People in groups
(Remove), which gives the place back on the form, then offers it from Freed
places. Accepting an invitation counts as saying they are coming, so nobody
who joined by an invitation is asked again.

## Replies

After decision day somebody answers on their own application, through one
applicant route (`application/reply`). A place is presumed: "I'm coming"
records `attendance` and changes nothing else. "I can't make it" (from anybody
holding a place) and "No thanks" (to an invitation) give the place back: the
reply is recorded, the status becomes `withdrawn`, and the form's counters
move with it. An accepted invitation records `invitation.response`, makes
the status `accepted`, and approves the account if it was still waiting (see
above). `result` is what decision day said and no reply changes it. A place given back cannot be taken again from the page. `standingOf()` in
`status/standing.ts` reads all of that off the document, and `decideReply()`
in `status/replies.ts` is the whole table.

**Once somebody is in a group, "I can't make it" is leaving the programme**.
When Publish has told them their group on the run their place's
programme names, the reply takes the one leave "Leave the programme" takes
on their programme page, in the same transaction and through the same
code (see "Leaving the programme gives the place back"): they leave their
group at once, and their reason goes where a leaver's does, with their seat
on the run and not on the application. Whatever leaving refuses is refused
in its words. Somebody not in such a group (not placed yet, or placed and
not told) gives their place back as described here.

### Why somebody did not take a place

The two replies that give something back are asked why: one of a short list
("The times don't work for me", "I have too much on this term", "I'm doing
something else instead") or "Other" with a few words of the person's own, at
most `APPLICATION_LIMITS.releaseReasonOther` characters. A reason is
required. The route refuses the reply without one before it reads a document
(`parseReplyRequest()`), and the transaction that writes the reply refuses
it too. It is stored on the person's own application as `releaseReason`, in
the same write as the reply, and by no other write: a reply that gives
nothing back carries none, and the first reason given stands. The one
exception is a reply that is leaving the programme (somebody in a group,
above): its reason is kept with their seat, in the words of the option they
chose or their own, where the programme's lead and admins read it, and the
application carries none.

The committee reads it wherever the person's row is, because the answer is
often something that can be put right. `gaveBackOf()` in `status/reasons.ts`
is the one reading: the button the person pressed and their reason, off
their own document. It is on the withdrawn row of each programme they ranked,
on the application itself, and on the pooled applicants page, which keeps
pooled people who left after they were told in a list of their own (`left`),
counted nowhere. So nobody disappears from a screen by replying. The reason
is not sent back to the applicant, and the programme whose invitation
somebody turned down still never reads them.

### One set of words for an outcome

Somebody reads where they stand on their own page and, one line each, on the
list of everything they have applied to (`/applications`), which is older
than application forms and words a row from the stored status. The status
does not say enough: a place given back and an invitation turned down are
both `withdrawn`, and a declined application must read exactly as no offer
does. So for an application made on a form the list takes its chip and its
sentence from `outcomeWords()` in `status/words.ts`, read with the view the
person's own page is drawn from (`loadListWords()` in `status/load.ts`).
With no outcome to state (a draft, sent and waiting, withdrawn before
anything was decided) there are no words, and the list keeps its own.
`tests/applications-wave-h-list-words.test.mjs` holds that function and the
page to the same words.

Somebody who left the programme, by "Leave the programme" or by "I can't
make it" once they were in a group, reads "Left the programme" and "You left
AGI Strategy." on both, never that they told us they can't make it, which is
said of somebody who gave the place back before a group. The view knows the
difference because the page's read asks the run the place's programme names
one thing (`readPlaceOnRun`, "Leaving the programme gives the place back").

The way back to that list is a card on the dashboard, "Your applications"
(`src/features/applications/home/YourApplications.tsx`), drawn for somebody
who has applied to anything. It names each application and links to it, and
it states no outcome at all: a summary card is a third place the words could
come to disagree, and nobody should learn a decision from one. A waiting
account, which the dashboard does not admit, has the same link on the page
it is held on.

Two pages of the member area tell a member with no run that they are on
nothing: the dashboard ("You’re not on a programme yet.") and the list of
their programmes (`/learn`, "You're not on a course yet"). A place is not a
run. Somebody decision day gave a place has no run until they are put on
one, and of them that sentence is untrue. So both pages ask whether the
member holds a place (`holdsPlace()` in
`src/features/applications/home/holdsPlace.ts`, which asks the read behind
the person's own page), and they ask it only so as not to tell somebody
with a place that they are on nothing. The answer is yes, no, or could not
tell. It carries no round, no programme and no words, so a page that asks
it has nothing of an outcome to print. On a no, the page reads as it always
has. On a yes, and on could not tell, it does one and the same thing: the
sentence is left out, and the way to the member's applications is on the
page, which is the card above on the dashboard and the same card, naming
nothing, where the empty state would be on `/learn`. NEITHER PAGE STATES AN
OUTCOME, for the reason the card does not.
`tests/applications-place-in-the-member-area.test.mjs` puts every way an
application can stand through both pages, and holds that what each draws
carries no outcome word and no programme's name, and that a member reads
one of two pages: the page of a member known to hold no place, and the page
of everybody else. In a view-as session it is one page, however the
member's application stands.

An admin's hand-over onto a course run changes none of this. The row it
writes is the course side's list to place people from, and it is announced
nowhere in the member area, so somebody who has been handed over goes on
reading these same two pages until they are put in a group ("What the
person sees", under "From the form onto a course run").

### Who is in the term

A reply cannot touch the decision documents, so they go on saying Accept for
somebody who has given the place back, and `tallyTerm()` counts a place from
the decision documents. What frees the place is `isInTerm()` in
`decisions.ts`: an application is part of the term's arithmetic when it has
been sent and is not `withdrawn`. Every caller of `tallyTerm()`, and anything
else that counts places, decisions owed or people to be told, filters by it
first, so a place given back is free on the review list, the term page, the
pooled applicants screen and the send in the same moment. A screen may still
list somebody who has left (the review list keeps the row, marked as
withdrawn). It may not count them.
`tests/applications-journey-in-term.test.mjs` walks the tree for callers.

### Who holds a place

`holdingOf()` in `decisions.ts` is the one answer to who holds a place on a
programme now. `tallyTerm()` counts `placed`, `joined` and `invited` from it
and from nothing else, and `freePlaces()` is worked out from those, so every
screen that shows a place shows the same one.

- **A place is held** by somebody the programme's lead accepted who is still
  in the term (the place their ranking gives them, and any second place an
  exception names), and by somebody invited to it who accepted.
- **A place is kept for an invitation** only while that invitation is
  unanswered and its person is still in the term.
- **A freed place is read the same way**: kept while it is unanswered, held
  once it is accepted, through the person's standing like decision day's
  own invitation. It is on a programme they ranked, so `joined` (somebody on
  a programme's list by an invitation alone) does not count them: they are
  among its applications by their ranking already.
- **On the programme's list, a freed place accepted reads as accepted**, as
  a place joined by an invitation does (`holdsFreedPlace` in
  `src/lib/applications/review/board.ts`, asked by the list and by the
  application itself): the row stands as accepted with the line "Accepted
  an invitation", it is counted under Accepted and not Pooled, and the
  lead's Pool stays on the application as the record of what was decided.
  So the tabs, the row and the places line say one thing.

It reads both halves of the record, because neither is enough: only the
decision documents know a lead's Accept and an exception, and only the
application knows a reply. Until a person is told, the committee's pick is
all there is, so before decision day every number is what the decisions
alone give. Once they are told, only their own document is asked about their
invitation, through `standingOf()`, the reading their own page is drawn
from. So the committee's screens and the person's page cannot disagree about
whether they are in.

Every caller of `tallyTerm()` hands each applicant over with its application.
`tests/applications-wave-h-places.test.mjs` runs one stored term, in which
every kind of reply has been made, through each of them.

### A second place

One place a term is the rule. Once decisions have gone out, an admin can give
somebody a second place on another programme of the form, and take it back.
Both are in the box beside their application, where the Placement box stood
before decision day (`src/lib/applications/intake/secondPlace.ts`, through
`.../applications/[uid]/second-place`: `GET`, `PUT { programmeId, reason }`
to give, `DELETE { programmeId, reason }` to take back). Admin only
(`canRunTerm`), refused before anything is read; a view-as session is refused
first.

- **Giving one writes exactly what the readers above read**, in one
  transaction: an Accept for the programme in the decision route's own shape,
  the exception naming it beside any it named already (with the reason and
  who gave it), and one `application-exception` line naming nobody. Nothing
  is emailed and the person's own application is not written: their page and
  their list go on speaking of the place decision day told them about. The
  programme's hand-over (the Course run panel on its Settings tab), its board
  and Publish then do what they do for anybody holding a place there.
- **Refused**, each with what can be done instead: before decision day; their
  own application; a person who has withdrawn, or who holds no place by their
  own ranking (an invitation accepted is not one, because an exception is
  read only beside the place `placementFor` gives); the place they hold, one
  the exception already names, one not on the form; one they ranked ABOVE
  the place they hold, because an Accept there would make it the place their
  ranking gives them and move their place rather than add one; and a
  programme whose run cannot take people, in the hand-over's own words
  (`handOverBlocker`). Ranking the programme lower, or not at all, makes no
  other difference.
- **A lead's own decision is never lost.** What the programme's entry was
  when the second place was given is kept beside the exception (`grants`, by
  programme, with that programme's own reason and giver): nothing, in which
  case the Accept is the second place's own; the lead's own Accept, which is
  left exactly as it is; or a Pool or Decline, kept and written over. An
  exception written before this was kept reads as nothing found, with the
  exception's one reason and giver.
- **Taking one back** is the same admin's act with a reason, whenever the
  person holds no active seat on that programme's run (not handed over,
  handed over and not yet in a group, or taken off the run): the programme
  leaves the exception (and the exception goes once it names nothing), the
  entry is put back as it was found (the Accept goes, the lead's Accept
  stays, a Pool or Decline comes back field for field), and one
  `application-exception-taken-back` line is written. The run's own row is
  left as it is: Course run lists somebody handed over who no longer holds a
  place. While they are in a group of the run it is refused: take them off
  the run first (Take off the run, on the Groups tab), then take the second
  place back. Taking somebody off the run gives no second place back by
  itself.
- **Who reads them.** The programme's lead and reviewers read the
  applications that ranked it and those of anybody who joined it by an
  invitation (`canReadApplication`), and nobody else's: the privacy policy
  and the form itself name exactly those readers. So the lead of a programme
  somebody holds a second place on without having ranked it sees them on the
  run (its board, its groups and registers) and not on the People tab, whose
  number counts them, and their page under the programme answers that they
  are not here. Admins read everybody.
- **The counts.** `placed` counts a second place, so free places and the
  hand-over agree with it; `applications` and `accepted` count the
  programmes a person ranked, so a second place on one they did not rank is
  in `placed` and in neither of those.
- **Giving the first place back gives the second back too.** A reply that
  takes them out of the term leaves the application withdrawn, and somebody
  withdrawn holds nothing on any programme of the form, so the reply route
  also leaves every group of the form's other runs they have been told
  about, through the one leave and with the same reason
  (`src/lib/courses/leaveSecondPlaces.ts`): the same writes and the same one
  email to them, "You've left ...", for each. A placement nobody has told
  them about is left as it is: every reader already answers it as no seat.
  It acts only on an active learner's seat in a group they have been told
  about, so it is safe to repeat: the reply's answer never depends on it (a
  failure is logged), and every later "I can't make it" from somebody out of
  the term asks again, so pressing again finishes what a failure left.
- **Joining a group that has already met.** The board gives somebody it
  places the week their group's clock is in as the week they joined. An
  admin sets an earlier one on their page under the programme ("In the group
  since week N", `src/lib/courses/joinedWeek.ts`): see "When a register is
  wrong" in `docs/courses-ops.md`.

`tests/applications-second-place.test.mjs` holds who may and every refusal;
`tests/applications-second-place-journey.test.mjs` runs the whole path on a
run in its third week, both when the person ranked the second programme and
when they did not.

## A place given back after decision day

Decision day tells everybody at once, and until this was built nothing could
change an outcome after it: the send was the only writer of one, somebody
told "No offer this time" had nothing to answer, and the run a programme
names takes no application of its own. So a place given back after the send
could only be offered by email, and the person could not then be put on the
run.

One change is now made after the send, and it is held strictly:

- **only from "No offer this time" to an invitation.** The invitation is
  written beside the result, which stays what decision day said;
- **only to a pooled applicant who ranked the programme**, and whom its own
  lead pooled. Somebody it declined is not offered its place: its lead said
  they were not eligible;
- **only while a place is free**, by `freePlaces()`, read and never
  rewritten, so a place kept for an invitation nobody has answered is not
  free;
- **only while the window is open**: from the send until midnight in London
  at the end of the last day of week 1 of the course run the programme
  names, worked out from that run's start date and week plan
  (`freedPlaceWindow`). No date is typed in code. A programme that names no
  run, or a run with no start date or no week 1, has no window;
- **only by whoever `offersFreedPlaces()` admits**, asked of the caller's role
  on the programme: an admin, or the programme's own lead. It is one line in
  `freedPlaces/rules.ts`, asked by the page, both routes and the writer's own
  transaction;
- **with one line in the log for each press**, of kind
  `application-freed-places-offered`, saying how many and on which
  programme, and naming nobody.

A settled, cancelled or archived form offers nothing, and neither does a
closed programme or one with no number of places.

### What a press writes

`offerFreedPlaces` (`freedPlaces/offer.ts`) is the one writer. One
transaction, for everybody picked at once, so a press offers all of them or
none. It reads the form, the run, every sent application and every decision
on the form, the groups it names and the places on the run of anybody an
earlier offer is waiting on, and asks everything above of what it read. Two
presses at once read the same documents, so the one that commits second runs
again and meets the refusal: the last place is offered once.

| Document | What |
| --- | --- |
| The person's own application | `invitation` in decision day's own shape, with the day to accept by the admin chose; `freedPlace` (`groupId`, `offeredAt`, and the email's own state, read like a result's through `decisionDay/emailState.ts`); `status` from `no-offer` to `invited` |
| The form | `applicationCounts`: `no-offer` down and `invited` up by as many, in the same transaction |
| `courseAudit/{auto}` | one line, `subjectUid: null`, `runId: ""`, the form's `roundId` |

`result` is not touched, and no decision document is written. So decision
day's page goes on reporting what decision day sent, and the pooled
applicants' page goes on saying what was picked before it.

### The email, and the test that comes first

"A place has come up on AGI Strategy", in the board's words, composed by
`composeFreedPlaceEmail` (`freedPlaces/words.ts`) from records: when the
person was told, the weekly time and next session of a group of the run, the
day to accept by, and the lead who signs it. It names when the group meets,
so it goes WHOLE OR NOT AT ALL: a slot with nothing in it refuses the press
with a sentence, before anything is written. "You told us you’re free on
Wednesday afternoons." is the one sentence that can go: it is said from the
person's OWN painted week (`freeOnInTheirWeek`), only when that week has at
least an hour painted in the part of the day the group's time falls in (the
rule the page's "Free Wed afternoons" reads a week by), and the page's
preview says it the same way. It never names the group, its room or a link: "Once you accept,
we'll email you your group and room", and Publish is what does. It goes
through decision day's own mail door (`sendDecisionEmail`), with the same
reply-to, after the offer has committed, because its buttons open the
person's own page.

THE GROUP whose time it names is picked for each person on the page, from
the run's groups whose whole weekly session their painted week covers
(`maskCoversSession`, #67's fit reading) and that have a seat: its places,
less the people in it and less the offers already waiting on a seat in it
(unanswered, or accepted and not yet placed). Somebody whose week covers no
group, or who painted nothing, cannot be picked: no true sentence says when
they are free.

NO PRESS GOES UNTIL THE ADMIN HAS SENT THEMSELVES A TEST: the first person's
real email, to the address on the admin's own session, marked as a test. A
test that reaches the mail provider is recorded on the form
(`freedPlaceTests.<programmeId>`: who, when, the day to accept by, and a
fingerprint of the email's wording with its slots marked,
`freedPlaces/tested.ts`). The press is refused unless the fingerprint it works
out for its own day to accept by is the one recorded, so choosing another day
asks for another test, and a build that changes the words makes every older
test stale. A press carries the number its button named ("Send 2
invitations") and is refused when the people picked are not that many.

What became of each email is recorded on `freedPlace` the way decision day
records its own. One known not to have gone is still to go, and a smaller
press ("Send the 1 email still to go") takes it up in a transaction that
requires that; one nobody can vouch for is never sent again.

### What the person sees, and how they answer

`standingOf()` reads an invitation beside a "No offer this time" result
exactly as it reads decision day's: an invitation until they answer, a place
once they accept, a place given back once they say no thanks. An invitation
beside a declined result is never read. So the person answers on their own
application page, with decision day's invitation card and its Accept and No
thanks, through the same reply route and the same transaction, which moves
the counters as it always did (`invited` to `accepted` or `withdrawn`), and
an acceptance approves an account that is still waiting
(`holdsAcceptance()`, which reads the standing). The card's first sentence is
the offer's own ("On Fri 23 Oct we couldn't offer you a place this term.
Someone has given theirs back, and we'd love you to have it."), because
decision day's "a great fit for it instead" is untrue of a programme they
ranked. The view says which it is (`freed`).

The day to accept by is decision day's soft rule (`REPLY_BY_IS_A_DEADLINE`):
shown, and not a wall. The board's email says "Please accept by" and draws no
wall, and the window closing stops offers, not replies.

Once they accept they hold a place, and `holdingOf()` says so with no second
reading: the hand-over, places left, the status page and the list of their
applications all see it. Accepting hands them over to the run by itself (see
"The hand-over", below), and puts them in no group: the group whose time
their email named is where an admin will usually place them, by hand, and
Publish then emails only them. `tests/applications-freed-places-journey.test.mjs`
runs that whole path through the real handlers.

The daily invitation reminder leaves a freed place alone: its day to accept
by is days away and chosen by the admin, who can see who has answered, and a
reminder would have to name the group's time again. The record kept when a
term settles says "no-offer, then invited (AGI Strategy)", with the run.

### Asking for a different group

Somebody Send groups asked to accept their group can press "I’d like a
different group" (on their page and in the email): the page
`/applications/{term}/{course}/different-group` lists every other group of the
course that still meets, each with its day and time, its name and campus and
its places left (the placing board's count against its size; a full group
says "Full" and can still be ticked), an optional line, and "Send my ask".
The ask is a request of the move kind in `courseRequests` with one field of
its own, `change.tickedGroupIds`, and no group to move to until somebody
decides it (`normalizeGroupAsk`; no reader of ordinary requests to change
group ever reads one). Asking accepts nothing, moves nothing and emails
nobody; while it is open the person's page says so, with no day to answer
by, and under that sentence keeps "Accept this group" and "Decline" (each as
it always is, drawn at the secondary weight) and no way to ask again. Their
own accept or decline closes it in the same write. Pressed at the same
moment as the lead's Move or Write back, whichever write lands first stands
and the other re-reads in its own transaction: a decision on an ask that has
closed is refused with nothing written and nobody emailed; an accept after
a move to the group they asked for changes nothing and the page shows the
move; a decline after that move is refused in the sentence that names the
course page's leave (and while the move holds the run, in "We could not
record that. Try again in a moment."); an accept or a decline after Write
back goes on, and the ask stays declined.

An ask is open (`groupAskIsOpen`, the one predicate every reader asks) only
while it waits, the person still sits asked in the group they asked from, and
they asked no earlier than the seat was last told its group: taken off or
left, put back and sent their group again, an old ask is over with no write.
A staff move of the seat to another group (the People tab's move, a move on
the allocation board before term or mid-term) closes an open ask in its own
write, withdrawn by whoever moved them, so a move away and back never brings
it back. With no other group of the course still meeting, the page shows
nothing to ask and their own page offers no way there.

It waits under Needs you on the intake's Offers view (the Group pill reads
"Asked to move", from the group they were given), and "Decide" opens it in
place, for an admin or the intake's lead. "Move to {group} and email {first}"
moves the seat through the staff move's writer from the week its rule gives
and settles their answer for that group (at the instant the ask is decided),
holding Send groups' press lock until its one email to the person is done.
Only once that email is told (handed over, held, or stopped by the
do-not-email list, as Send groups records it) is the seat stamped told for the
new group, with a new told moment only while none of their sessions there has
begun (so the next Send groups names them to that group's facilitators, and
Late is never measured from after a session they were due at). An email that
did not go leaves the seat told about the group they left: the next Send
groups sends them "You’ve moved" about the group they are in, and tells both
groups' facilitators. The decision says which, in the chase dialogs' words.
A group at or past its size asks the placing board's warning first. "Write
back" declines the ask with the decider's words and emails the person; they
keep their group, still asked to accept it by the same day. Neither goes before the
intake's test of the two emails (`emailTests["different-group"]`). "Remind
everyone" leaves out anybody with an ask open, and removing an empty group
keeps a group an ask ticked. Held by `tests/intake-group-ask.test.mjs`.

### Chasing a group answer

Somebody who accepted their place before groups were made and has not
answered the group email KEEPS THE PLACE: nothing lapses, nothing is sent by
itself, and nobody is moved or ended by a job. One fact says who waits
(`waitsForGroupAnswer`, `decide/groupWaiting.ts`): Send groups asked them
(`groupAnswerStateOf` says "asked": an offer said yes to and still held, a
learner's seat active, in a group, told, with a day to answer by and no
acceptance) and no ask of theirs for a different group is open, asked only
through the asks' own helpers (`openGroupAsksOn`, `openOwnAskIn`). A place
given by hand, an invitation, a facilitator's own seat, a declined or ended
place and an accepted group never wait.

On the intake's Offers view their row reads Place "Accepted" over "Place
kept", and Group "Emailed, no answer" with, once the day to answer by has
passed, "{n} days past the day to answer" said strongly above the group's
line (counted from that day, never from the group email; a third line of the
pill, drawn by the Offers table alone). Past the day, Needs you
says "{name} hasn’t answered about their group, {n} days past the date" over
"Told {day}. The answer was due {day}." with one button, Remind: there is no
more time and no withdrawal, since they keep the place. After three
reminders the line says so, with no button. Somebody moved on the board
since they were told keeps the line, with "They were moved since they were
told. Send groups tells them first." in place of when they were told, and
no button.

Remind (the offer's route, `decide/remind`, with `about: "group"`; the same
press on the same person, so the same gates and the same answer) sends the
group email again, written by the press's own composer from the facts the
press writes it from (`groupAnswerFactsOf`, exported by the press's plan for
both), with the group they are in now and the day on their seat, kept even
when it has passed, and the approved line above it: "A reminder: we haven’t
had your answer yet." Their own page drops "Please answer by" once the day
has passed; the reminder keeps it, as sent. It is logged `group-reminder`
(transactional), goes from the site's own sender, and writes NOTHING on the
seat: no told moment, no told group, so Late stays measured from the first
telling and an ask made after it is open. At most three for one group email,
counted on its own record, `courseNudges/groupremind__{run}__{uid}__t{told}`
(`src/lib/firestore/groupReminders.ts`, kind `group-remind-by-hand`, the
offer's record's shape with no more time; `told` is the moment the group
email went, so a later telling has its own count), claimed in the
transaction before the email goes, the person asked again before the send;
an email that did not go gives its claim back and is not counted, and the
press says so in the decision panel's words. Refused while the intake's week
1 has no day, while an ask for a different group is open, while they were
moved since they were told (`movedSinceTold`: the reminder would name a
group nobody has told them of; the next Send groups tells them "You’ve
moved", which is a new group email with a new told moment, so a fresh count
of three starts then, as it does for any new telling), and while the run's
last test of the group email was not of its words as they are now (the
reminder is that email with one line above it, so that test covers it, as
the Accepted email's covers an offer's reminder). An admin or the intake's
lead, never on their own application; view-as refused first.

That test is never out of reach. The Remind's dialog says so and offers
"Send me a test" (`about: "group", test: true` on the same route): the
reminder exactly as it would go to that person, marked "[TEST]" in its
subject and logged `course-test`, to the address on the presser's own
session alone, asked as the reminder is asked less the test and the claim.
One that reached the presser records the group email's words as tested BY
MERGE on the run's Send groups test record (`answerWording` only, with the
record's kind and run; who tested Send groups' emails, when, and their
wording stay), and Remind is offered. And a Send groups test that sends no
group email (only "You’ve moved", a facilitator's, "Who has joined" or
"left") KEEPS the record's earlier test of the group email while that still
matches its words (`recordPublishTest` reads the record in a transaction and
drops only a test of words since changed).

"Remind everyone who hasn't answered" counts both: everybody waiting about
their place and everybody waiting about their group, by the same hours from
the email log (one range read for both, `emailLogOnce`, only when somebody
could be reminded), each kind's own cap of three, an ask open left out,
somebody moved since they were told left out ("{n} was moved since they were
told"), and only seats whose group is on the course, as the Offers view
counts them. While the group email's test is not current every group answer
is left out under a reason of its own ("{n} about their group, until you
send yourself a test of the group email") and the press goes for everybody
waiting about their place: it is never refused whole for that test. The
Accepted email's test is asked only of a press that reaches somebody about
their place. Needs you's line keeps its head and says under it "{n} about their
place." and, when any, "{n} accepted early and haven’t answered about their
group: they keep the place."; the dialog's list says "The group email" for
what such a person was last sent, and the press sends each their own
reminder through each kind's own claim. The records go with the person's
account (deleted) and are unnamed for whoever pressed, as an offer's are.
Held by `tests/intake-group-chase.test.mjs` and, for the email itself,
`tests/intake-group-email.test.mjs`.

### An offer that names a group

On a course's own intake a decider may name one of the course's groups that
still meet when offering a place: in the decide panel's "Offer a place", on
each of Ready to send's rows, and with "Offer and send now". The choice lists
each group by when it meets, with its places left: its size less its people
(`groupCountOf`) less every offer that names it and is not answered yet
(`openOffersByGroup` in `placing/size.ts`, the one function that counts them).
An open offer is one of a group's places taken wherever places left are shown
(the choice, the send's own count, the ask page, Needs you's decision and the
placing board's "{n} places left" and its over), and never one of its people.
Going over asks and never refuses; when the intake's places and the group's
would both go over, the one question says both and one yes sends past both.
"Send n now" asks the same way, with a line for each group its ticked rows
would take past its size, and its yes sends them all. Ready to send's
"Preview email" on a row that names a group shows that row's email, the one
that will go.

Naming a group is optional until the day the intake's groups go out, and
required from then on: a place with no group is refused in the words that
already say so. A place that names a group promises no day, so it is never
asked that day; it is asked week 1, the day to reply by, that the group still
meets and that its first session can be dated. The group is kept as it went,
on the decision (`groupId`), on the send's entry and on the person's result
(`group`: its name, when it meets, where, and the day of its first session),
and the chases keep on the send's entry the group as they last said it.

Its email is the Accepted email's second form: the group's box, the day to
answer by, and three choices that open the person's page, "Accept my place
and this group", "I’d like a different group" and "Decline". The test of the
Accepted email sends both forms, and its fingerprint covers both. The decide
panel's confirm shows the email that names the chosen group.

The person's page draws the group as the offer named it, with no
facilitator's name until they accept. "Accept my place and this group" (the
reply route, with the group's id) writes the reply, seats them in that group
through the one writer of a first placement, and stamps the seat told and
settled, all in one transaction that reads the seat and reads Send groups'
press lock (a press under way refuses it, nothing written); it emails nobody,
Send groups then owes them nothing, and "Who has joined" names them at the
next press. "I’d like a different group" only opens the ask page, with the
offer's own lines ("Sending this accepts your place") and "Your offer" as the
way back; opening it writes nothing, so somebody who leaves it still holds an
unanswered offer. Its "Send my ask" accepts the place in one transaction with
the ask: the reply, the seat in the offered group told and asked (by the
offer's day to answer by or, for an offer that asked for none, by the day of
the group's first session, passed or not), the group's count and the ask,
the seat told and the ask made at one instant (`readOfferSeat` and
`writeOfferSeat` in `apply/groupAskStore.ts`, which the yes uses too). It is
refused, with nothing written, while a press is under way and when the offer
was withdrawn or answered or its group closed since the page loaded. The
reply route takes no "different group". "Decline" is as for any place. A group that has closed since is said on the page as it loads, in
place of the box and the choices, and Decline still gives the place back.

Remind, Give more time and sending the email again each send the offer again
with its group AS IT IS NOW (read live at the send, `chaseGroupNow`, and kept
on the send's entry, `keepGroupOnSend`), never asked a promised day; each is
refused once the group has closed. The person's page draws the live group too,
so a group whose day, time, room or campus changed is never said as it was. Withdraw is as for any offer, refused once
they are seated. The Offers view's Group pill reads "Emailed, no answer" over
the group the send named until they answer, and from the seat after.
A group nobody is in that unanswered offers name is not empty: it stops no
Send groups, and the board's foot says how many offers wait for an answer in
it. It cannot be closed (and so not removed) while such an offer names it: the
archive refuses, saying how many, to wait for their answers or withdraw them.
Removing an empty group keeps a group an offer or a decision ever named.
Held by `tests/intake-offer-with-a-group.test.mjs`.

### The page

"Offer freed places" (`.../programmes/[programmeId]/applications/freed-places`),
under the programme's Applications tab, which links to it under its count of
places left. It lists who gave a place on the programme back, how many places
are free and until when, and the people a freed place can be offered to, each
with their score for the programme, when they are free in a few words
(`freeInWords`), and the groups their week covers. Nothing it is sent carries
an address or a painted week. The preview is composed by the function the
send uses, from the page's own fields. A lead who is not an admin is shown a
person's score once their own review of that application is done, as on
every other list of applications (`reviewsVisibleTo`, through `lookingAt`). A
reviewer who opens it is told it is for the programme's lead and admins;
anybody with no role on the programme is not shown it.

`tests/applications-freed-places-offer.test.mjs` breaks each part of the rule
through the routes, as every kind of caller and across the window's edges in
London; `tests/applications-freed-places-person.test.mjs` holds the standing,
the replies, every count and the person's page; and
`tests/applications-freed-places-page.test.mjs` holds the page and the link.

## From the form onto a course run

Decision day tells everybody where they stand. What happens next happens on
a course run: groups with a time, a room and facilitators, a placement
email, and the member area. That is the course system, which was built
before application forms and keeps a list of its own of who may be placed:
the accepted rows in `courseApplications` for a run. Placing somebody
starts from such a row (the allocation board, a placement, Publish, the
cohort's mailing list), and what the person is shown starts from the place
on the run that a placement then makes.

So the two are joined at that list and nowhere else, in three steps. The
first two are an admin's. The third is an admin's and the programme's lead's,
on the run their programme names, from the programme's own Groups tab (see
"The programme's lead on the run" below).

| Step | When | The one function | What it writes |
| --- | --- | --- | --- |
| Name the run a programme places people on | any time | `setProgrammeRun` (`handover/run.ts`) | `programmes.<id>.runId` on the form |
| Hand over the people who hold a place | after decisions have been sent | `handOverProgramme` (`handover/handOver.ts`) | a row for each of them on the run's own list, the run's count, one line in the log |
| Put them into groups | after that | the allocation board's own routes, as they were | the place on the run, when a person is first put in a group |

Nothing in this section emails anybody, and decision day is unchanged. The
first email after decision day is the placement email Publish sends from
the board, as it always was. A hand-over tells an applicant nothing, and
neither does a placement: the first thing the course system shows somebody
is their group, once Publish has emailed it to them.

### The run a programme names

`programmes.<id>.runId` is the course run this term's accepted people go
onto. It is something else than `courseId`: the course is the evergreen
page, and the run is one term of it.

**One writer, and it is an admin's.** `setProgrammeRun` stores it, from the
"Course run" panel on the programme's Settings tab
(`PUT /api/admissions/forms/[roundId]/programmes/[programmeId]/run`).
Placing people on a run is part of running the term, so a programme's lead
is refused like anybody else, before anything is read. The programme's own
`PATCH` goes on refusing the field, and says where it is set.

**Which run.** A programme can name a run that:

1. is a run of the course the programme is tied to. So a programme needs
   its course tie before it can name a run;
2. is not archived, not being destroyed, not cancelled and not completed;
3. takes people by placement. A run in open enrolment hands out its own
   seats from a session picker and has no allocation board;
4. holds no application of its own;
5. is named by no other programme, on any form.

`runStanding` holds the first three, and is asked again at every hand-over,
because nothing follows a run around: it can be archived or moved to
another course after a programme names it. The last two are read inside
the transaction that writes, so a run that takes an application or is named
elsewhere while the request runs is refused.

Rule 4 is what makes the board's list a fact about the data. From the
moment a programme names a run, the run's own apply page refuses (below).
A run that starts with no application of its own therefore only ever holds
the rows a hand-over wrote, and the people on its board are the people who
hold a place on the programme.

**A draft run can be named.** That is the order to do it in: name the run
while it is a draft, and its own apply page is shut before the run passes
through "applications open".

**The picker offers what the writer accepts.** `loadRunPanel`
(`handover/load.ts`) lists the runs of the tied course by the same rules. A
run that cannot be picked for a reason an admin can act on (it has
applications of its own, another programme names it) is listed and not
pickable, with the reason. The run already named is always shown, whatever
has become of it.

**Once anybody has been handed over, the run stays.** It can no longer be
changed or cleared here. The rows a hand-over wrote sit on that run, and a
programme pointed somewhere else would leave them behind, on a run whose
own apply page had just opened again. The panel then stops listing why
other runs could not be picked: nothing can be picked any more.

### A run the form places people on takes no application of its own

A course run has an apply page and route of its own
(`/courses/[courseId]/apply`, `/api/courses/runs/[runId]/apply`), from before
application forms. A run leaves draft by way of "applications open" or,
since a run a programme names starts running at its first hand-over,
straight to running, and while it is in "applications open" that page
takes applications whenever the run's own dates allow, which with no dates
set is always.

A run that a programme names must not. Its people come through the form and
an admin's hand-over, and an application made to the run itself would be
read by nobody. So the question is asked of the forms, and not of the run:

- **`runTakesPeopleFromForm(db, runId)`** in `lifecycle/openForm.ts` is true
  when a programme on ANY form names the run, whatever state that form is
  in (a draft, open, closed, settled, archived or cancelled) and whether or
  not the programme has been closed. Every state, because a rule that
  waited for the form to open, or stopped once it settled, would leave a
  window in which the older page took applications after all.
- **The route** refuses to make an application (`POST`) and to change one
  (`PATCH`), with one sentence and a 409, after its "not found" answers and
  BEFORE the run's own window is read, so no status and no date opens the
  door. Withdrawing (`DELETE`) is untouched: it takes work off the team.
- **The page** draws a card in words for everybody, signed in or not. It
  draws no form and no status card, and reads nobody's application.
- **The words say nothing about the form.** A form that is still a draft is
  nobody's business. The reader is sent to the course's own page, which is
  told where the term's form is by the form's own code and says the right
  thing in every state. The sentence and the card are in
  `src/lib/courses/formPlacedRun.ts`.

The run's status machine is unchanged. `tests/applications-handover-older-way-in.test.mjs`
runs the route and renders the page for every way a run can stand.

### The hand-over

An admin presses it once for each programme, after decisions have been
sent, on the same panel (`POST .../programmes/[programmeId]/run/hand-over`).

**Who is handed over** is who holds a place on the programme now, and has
been told. That is `holdingOf()` and nothing else (`placeHoldersOn` in
`handover/holders.ts`), asked of the people `isInTerm` admits, so the
hand-over cannot disagree with any other screen about a place:

- somebody the programme's lead accepted, placed there by their own
  ranking;
- NOT somebody a higher choice took: one place a term;
- somebody invited who has ACCEPTED, and not before;
- NOT somebody who gave their place back.

**When.** Only once the term is marked as sent (`decisionsSentAt`), and
only for somebody decision day has reached (`hasBeenTold`). A row is its
owner's to read under the collection's own rule, and being put in a group
shows them the run, so neither may come before they have been told.
The run has to pass `runStanding` still. A draft run's own members cannot
open it, so it may not stay a draft with people on it: the first press that
hands anybody over to a draft run moves it to Running, in the same
transaction as the rows, after the week id check every exit from draft
meets (`draftExitBlocker` in `src/lib/courses/draftExit.ts`, which refuses
while the week plan's ids disagree with its week numbers, and nothing is
written; its sentence for a run a programme names sends the reader to the
programme's Weeks tab, whose "Match the plan to the pages" moves no page and
deletes nothing, docs/course-weeks.md, "The week plan"). A press that hands nobody over leaves a
draft as it is, and a run out of draft is never moved by a press.
`handOverBlocker` is the one answer, for the panel that draws the button
and for the writer, which asks it again inside each transaction of what
that transaction read.

**What a press writes, and all it writes.**

| Document | What |
| --- | --- |
| `courseApplications/{runId}__{uid}`, for each holder with no row | `runId`, `courseId`, `uid`, `displayName`, `status: "accepted"`, `fromForm: { roundId, programmeId }` and two timestamps (`buildFormPlaceRow`) |
| `courseRuns/{runId}` | `applicationCounts.accepted` moves by the number of rows made, in the same transaction; on a draft run, `status: "running"` too |
| `courseAudit/{auto}` | one line of kind `run-hand-over`: who pressed, the programme, how many. It is keyed to the run and names nobody. The press that starts a draft adds `before: { status: "draft" }` and `after: { status: "running" }` |

It puts nobody in a group: the board's first placement goes on making the
place on the run. It emails nobody. It writes no subscription.

**After an accepted invitation, by itself.** Somebody who takes a place
after decision day (an invitation decision day sent, or a freed place) is
handed over in the reply that takes it, with the same row, the same count
and a course log line that names them as the one who accepted
(`handOverAfterAcceptedInvitation` in `handover/onAcceptance.ts`, called by
the reply route after its transaction has committed, and never able to fail
the reply). It decides from the person's own document only, because the
reply route serves an applicant and may not reach the decisions
(`tests/applications-boundary.test.mjs`): once somebody has been told, a
place taken by accepting is read from their own document and nothing else,
so `holdsPlaceOn` with no decision gives the press's answer. Whatever stops
the press (`handOverBlocker`, which lives in `handover/blocker.ts` for that
reason) stops it too, and so does a run that is still a draft: only an
admin's press starts a run running. The panel then names them for the press
as before. It places nobody in a group, a freed place included, and emails
nobody. `tests/applications-handover.test.mjs` walks every caller of the
reply writer and fails one that takes a place without handing it over.

**Nothing of the application crosses over.** A row carries who the person
is and where the place came from. No address, no answer, no score, no
comment, no ranking, and not their availability either: the board asks for
what it needs when it is drawn (below). So there is one copy of everything
a person wrote, the one on their application, and whatever deletes that
application leaves nothing of it behind on a run.

**Pressed again, and twice at once.** A row's id is the run and the
person, so there is one place it can be. Each transaction reads the rows it
is about to write and creates only the ones that are missing. A second
press finds them all and writes nothing at all. Two presses at once read
the same gaps; the one that commits second has read rows that changed,
runs again and creates none, so the count moves once. So pressing again is
how somebody new is added (somebody who has since accepted an invitation),
and it is always safe.

**It only ever creates.** A row that is already there is left exactly as
it is, whatever it says, and nobody is ever taken off a run from here.

`tests/applications-handover.test.mjs` runs the press as every kind of
caller, against every way a term and a run can stand.

### A row from the form is an admin's and its programme's lead's

The course routes were written for people who applied to a run itself,
and the people a run names read those rows: its track leads open the
board, and its admissions reviewers and track leads open its queue. A row
a hand-over wrote is different. Its person applied on the form, where who
may read an application is decided programme by programme, and being named
on a run gives nobody that right.

So `rowIsServedTo()` (`src/lib/firestore/courseApplications.ts`) gives a
row with `fromForm` to an admin, and to the lead of the programme that names
the run for the rows that programme's hand-over wrote, and to nobody else,
on every staff route that reads or acts on rows. Who the caller is on the
run is worked out once per request by `runStaffingOf`
(`src/lib/courses/runStaffing.ts`), and the route hands that answer to
`rowIsServedTo`. The lead already reads those people's applications on the
programme's Applications tab, so nothing new about them reaches the lead,
and never an address:

| Route | For somebody who is neither an admin nor the programme's lead |
| --- | --- |
| the allocation board | such a row is not listed |
| a placement | answered `not-accepted`, exactly as for a uid with no accepted row |
| Publish, and its test | refused for anybody but an admin, the programme's lead included, with "Only an admin publishes. Ask an admin when the groups are ready.", before any row is read; nobody is emailed or named |
| the run's own queue | such a row is not listed. The run's counters still count it, as a number |
| decide, and reviewer notes | answered "Application not found", as for a row that is not there |

A track lead still opens the board, and still sees and places everybody
who applied to the run itself. Only an admin publishes any run (see
docs/courses-ops.md, step 6 of "The order"), so a track lead's press of
Publish, or of its test, is refused whatever the run holds.

**A browser reads no more than the routes serve.** `firestore.rules` gives
a `courseApplications` document to an admin and to nobody else, and shuts
every write. The rules suite holds that for a row with `fromForm`, as the
run's track lead, its reviewer, a course approver and SU-recognised
committee, and for a row with every field staff write, as its own person
under every role and permission that is not an admin
(`scripts/rules-tests/tests/course-applications-admin-read.test.mjs`).
`tests/course-applications-browser-reads.test.mjs` fails on any module that
ships to a browser and reads these rows outside the admin-only pages.

**The person reads what is theirs through their own route.**
`GET /api/courses/runs/[runId]/applications/mine` reads the caller's own
row at the id built from their uid, and sends
`projectCourseApplicationForOwner`: the status, their answers, the times
they can make and the row's two dates, and nothing staff write about them.
A row a hand-over wrote sends its status and dates: that they hold a place,
which they have been told. The run's own apply form is its one reader, and
the apply page draws no form for a run the application form places people
on.

`tests/applications-handover-row-readers.test.mjs` lists every file under
`src` that addresses the collection, with what it does about such a row,
and a new reader fails it until somebody decides.
`tests/applications-handover-board.test.mjs` runs each staff route as an
admin, as the run's track lead and as its reviewer, and
`tests/course-hub-lead-rows.test.mjs` as the programme's lead, with a row
from another programme planted on the run.

### What the board is told

The form asks for a painted week, and the board's own availability chips
compare session labels ticked on the run's older form. So for a row from
the form the board's read carries `fromForm` on the row, worked out when
the board is drawn (`formPlaceFactsFor` in `handover/board.ts`):

| Field | Means |
| --- | --- |
| `availability: "given"` | they painted a week, and `canMakeGroupIds` is each group whose WHOLE weekly session that week covers (`maskCoversSession`). It can be none of them |
| `availability: "none-given"` | they sent the form with nothing painted. Said in words, because "can make none" and "never said" are different |
| `availability: "not-on-file"` | their application is no longer there to read. They keep their place on the run, and nothing is claimed about when they are free |
| `holdsPlace` | false once they have given the place back on the form |

The painted week itself never leaves the application system: the board is
handed the outcome of the comparison and nothing else. A group with no
session time set is never one somebody can make. The read is an admin's and
the programme's lead's (`rowIsServedTo`): an admin may read every
application, and the lead is answered about their own programme's rows and
no others.

**What a card then says** is one function, `cardFit`
(`src/features/courses/allocationFit.ts`), for both kinds of person on the
board. Somebody from the form is shown the sessions they can make as
chips, and is marked when they sit in a group they cannot make. "No
availability given" is said in words and is never a clash. A week that
covers none of the sessions is a warning. Somebody who has given their
place back is marked "Gave their place back", wherever they sit. Somebody
who applied to the run itself is drawn from the labels they ticked, as
before. `tests/applications-handover-board-cards.test.mjs` puts the rows
the route sends through that function.

**The membership badge is the account's, and nothing about membership
crosses over.** The board and the run's own applications page draw "Paid
2026/27" or "Unpaid" on a card. Both read it when the screen is drawn, from
the person's account: `users.paidMembershipYears`, the cache the membership
record's own writers keep (the grant and the import routes, in the same
write as the membership row), against the run's academic year. That is the
same read for somebody from the form as for anybody, so the badge says what
the membership record says today. It is not the answer the form asks about
Students' Union membership, which stays on the application and is shown to
whoever its own rule says.

Only when the account cannot be read does a screen ask the row
(`membershipKnownFromRow` in `src/lib/firestore/courseApplications.ts`). A
row from the run's own form answers with the snapshot its apply route took.
A row the hand-over wrote carries none, so its answer is "not known" and no
badge is drawn. A screen never says "Unpaid" about somebody because a field
is absent.

### The programme's lead on the run

The lead of the programme that names a run does, on that run and no other,
everything a run's track lead may do there, through the same routes and the
same checks, and three things more: they are served the rows their
programme's hand-over wrote, they open the programme's Groups tab (People in
groups is the run's allocation board, Times the times picture, Facilitators
who staffs each group), and they read every register of the run on the
Attendance tab, read only. Naming the run and the hand-over stay an admin's.

Their power is worked out from the form each time it is used, by one module
(`src/lib/courses/programmeLead.ts`): the programme whose `runId` names the
run, its `leadUid`, and that account still meeting the bar a lead is
appointed behind, asked through `isNamedWithStanding`. Nothing is copied
onto the run, so a lead who is replaced, whose account changes, or whose
programme stops naming the run has none of it at the next request. Should
two programmes ever name one run, nobody leads it through either. The same
module says who signs Publish's facilitators' email.

`tests/course-hub-lead-routes.test.mjs`, `-rows`, `-registers` and `-pages`
run every route and page as an admin, the lead, the lead of another
programme, a lead who lost their standing, a lead replaced by another, a
reviewer, the run's track lead, a facilitator, a member placed on the run
and somebody signed out; `tests/course-hub-lead-every-gate.test.mjs` walks
the tree for a gate that admits a track lead and not the lead.

### A place given back

- **Before the hand-over**: they hold no place, so they are not handed
  over, and no list names them.
- **Afterwards, before Publish has told them a group**: nothing removes
  them by itself. Their row stays on the run, and so does their group if
  they are in one. The programme's own read (`GET
  .../programmes/[programmeId]/run`) names them under `gaveBack`, each with
  the day they gave it back and the group their seat is still in, and their
  card on the board says "Gave their place back". An admin takes them off
  from Course run ("Take Rahul off the run…"): the take-off sheet every
  board uses, an ordinary take-off, which frees the seat and emails whom the
  sheet says. Their row stays `accepted`, as a take-off from People in
  groups leaves it, so staff can put them back through the board. Either way
  they are then listed under "Taken off the programme". Whether Course run
  closes the row is one switch, `COURSE_RUN_CLOSES_THE_ROW` in
  `src/lib/courses/runCareful/options.ts`, and it is off. The remove route
  still accepts `closeRow: true` (an admin's alone), which Course run sends
  only with the switch on: it closes the row on the run's own list
  (`withdrawn`, with the run's counts moved from accepted to withdrawn) in
  the same transaction, and the sheet says in one sentence more that they
  can't be put back on this run, because no route reopens a withdrawn row
  (the allocate route needs an accepted one; the run's decide and apply
  routes refuse a withdrawn one). Course run offers the button exactly where the route goes
  through: both ask `gaveBackOnTheRun` (`src/lib/courses/takeOff/gaveBack.ts`).
  Somebody whose seat was never made (handed over, never placed) has nothing
  to take off: their line says so, with a link to the run's own
  applications list, where their row is changed as before. A holder whose
  row is withdrawn is listed apart ("Hold a place, and their row on the
  run’s list is closed"), with no action that the routes would refuse. Publish never writes to somebody whose card
  says it, and never waits for one with no group: the card, the board's
  count of who is still to place and Publish's plan ask the one answer
  (`gaveTheirPlaceBack` in `src/lib/courses/placeGivenBack.ts`) of the same
  facts, so the count on Publish's button, its test and its press leave them
  out, and the board says how many. Somebody staff put back on the run
  after they left is back: their place on the form is theirs again (the
  allocate route gives it back to them), so their card stops saying it, and
  Publish tells them.
- **Once they are off the run**, by leaving or because staff took them off,
  the same read names them apart, under `left` and `takenOff` (each one's
  seat is read by id to tell which): their seat is free and the place is
  given back, so the panel says there is nothing to do ("Left the
  programme", "Taken off the programme"). Somebody put back on the run since
  holds their place again and is in none of these lists.
- **Once Publish has told them their group**, giving the place back is
  leaving the programme, the person's own act (next section): their reply
  takes them out of their group. Their row on the run's own list stays.

The hand-over never takes anybody off a run. A person's own act does, from
either of the two doors to the one leave, and so does staff's Remove on the
board (next section), or Course run's take-off of somebody who gave their
place back, after its question.

### Leaving the programme gives the place back

The other way round is the person's own act on the run, and it has two
doors. Somebody in a group leaves from their programme page ("Leave the
programme", behind the course's title typed to confirm), through the run's
own leave (`DELETE /api/courses/runs/[runId]/enrol`). Or, once Publish has
told them their group, they reply "I can’t make it" on their application
page, which the reply route takes as the same leave. Both doors ask
`leavePathFor` (`src/lib/courses/leaving.ts`) whether the person may leave,
and `leaveRun` (`src/lib/courses/leaveRun.ts`) writes what leaving writes,
for both, so the two cannot come to differ. The reply door first asks
`readPlaceOnRun` (`src/lib/courses/placeOnRun.ts`) whether the person is in
a group Publish has told them about on the run their place's programme
names; the application page asks the same function, so the page and the
reply always agree about which side of that line somebody is on.

For a seat the hand-over's row gave them, the leave also gives their place
on the form back, in the same transaction, exactly as "I can’t make it"
gives it: `readPlaceToGiveBack` and `givePlaceBack` in `status/record.ts`
ask the reply's own decision (`decideReply`) and share its writer, so
`attendance` says they can't make it, the application is `withdrawn` with
`withdrawnAt`, and the form's counts move. Every count of places, the freed
places page and the programme's lists say so the moment they have left;
whether the place can then be offered is the freed places rules' to say,
and after the end of the run's week 1 it cannot.

- **The reply door refuses what leaving refuses, in its words**: after the
  run's last session, and a seat that is not theirs (the run's own older
  form gave it, or its row names another programme or form). Somebody not
  in a group Publish has told them about (not placed, or placed and not
  told) gives their place back as a reply always has, and the run is not
  touched.
- **Their application page, once they are in a group**, offers neither
  "I’m coming" nor "I can’t make it": it points them to their programme's
  page and says giving the place back now means leaving their group (whom
  to write to, on a seat the team takes them off; nothing, once the run has
  ended). An incubator's page names no group. Once they have left, by either
  door, it says "Left the programme" and the day. The words are on no
  board, and are listed for the boards' designers (`status/runWords.ts`).

- **Only a place they hold on the programme the run's row names** is given
  back. A place already given back, a place on another programme, or no
  application at all is left as it stands, and they leave the run anyway.
- **Not after the end.** Leaving closes when the run's last session is
  over, so no place on the form goes back after it, and somebody who
  finished keeps their finished record.
- **No reason is written onto the application**, by either door. What they
  say when they leave is kept with their place on the run, where the
  programme's lead and admins read it; a reason on the application is read
  by everybody who reads applications. The reply buttons still ask for one,
  and from somebody in a group it is kept with their seat, in the words of
  the option they chose. Nor is it copied into the log of course actions,
  which outlives the account: that line says "Left the course." and nothing
  of what they said.
- **Their row on the run's own list is not changed**, and Publish waits for
  nobody who has left (`enrolmentHasLeft`).

**Staff taking somebody off gives the place back the same way.** Remove on
the allocation board (`POST /api/courses/runs/[runId]/enrolments/[uid]/remove`)
asks `leavePathFor` where the seat's place came from, and for a seat the
hand-over's row gave them that is still on the run it gives the place on the
form back in its own transaction, with the same two functions and no reason.
Nothing goes back after the run's last session, as for leaving. Their
application page then says "Taken off the programme" and the day ("You’re no
longer on AGI Strategy."), never that they told us they can't make it, with
no link to the programme's page, which closes to them; the list of their
applications says the same. Somebody who gave the place back themselves
before the removal (their reply carries its reason) still reads what they
told us. The words are on no board, and are listed for the boards'
designers (`status/words.ts`). `tests/course-publish-follow-ups.test.mjs`
runs it as an admin and as the programme's lead.

**Putting somebody back gives the place to them again.** When an admin or the
programme's lead places a seat that has left back on the run (the allocate
route), the place on the form that leaving or Remove gave up is theirs again,
in the same transaction (`readPlaceToRestore` and `restorePlaces` in
`src/lib/applications/status/record.ts`): the application holds the place
(`accepted`), the "I can’t make it" that gave it up, any reason given with it
and the day it went are taken off, and the form's counters move back. So
their page says they hold a place (and, once Publish tells them, their
group), never "You’ve told us you can’t make it.", and every list and count
of the programme's places says the same through `standingOf` and
`holdsPlaceOn`, with no second rule. Only a place given back on that
programme by "I can’t make it" is given again; anything else stays as it is
and the seat records the put back (`putBackAt`), so the card and Publish
follow it as before. `tests/course-hub-put-back.test.mjs` runs it as an admin
and as the programme's lead.

`tests/course-hub-leaving.test.mjs` runs the leave as every kind of caller
and holds what it writes on both sides, and
`tests/course-hub-cant-make-it-after-placement.test.mjs` runs the reply door
beside it, holds the two doors to the same records, the application page
to its words in every state, and the tree to one writer of a seat that has
left and one answer to "in a group".

### What the person sees

**Nothing, because of the hand-over.** The hand-over writes a row the
course side places people from. That row is a working list and not news for
its owner. What became of their application is said on their own
application page and on the list of their applications and nowhere else,
and what comes next for their kind of programme is said there too ("One set
of words for an outcome"). So the member area says nothing because of the
row. `/api/courses/me` lists every run somebody is on, and has always drawn
a person's own accepted or waitlisted row on a run as a card ("Place
offered", "Waitlisted"). It passes a row with `fromForm` over before it
looks at its status. Whatever the run's own applications page then does to
the row (accepts it again, moves it to the run's waiting list, rejects it,
annotates it), nothing is announced, and the words of a run's own
application form are never drawn for somebody who never used that form.

**So after a hand-over they read what they read before it.** The dashboard
and the list of their programmes (`/learn`) are the two pages "One set of
words for an outcome" describes for a member who holds a place and has no
run: neither says they are on nothing, neither states an outcome, and the
way to their applications is on the page. A hand-over changes none of that.
It is invisible to the person, which is what the panel beside the button
tells the admin who presses it.

**The first thing the course system shows them is their group, once
Publish has told them it.** An admin's first placement of somebody on the
board makes their place on the run, and that place is the board's working
copy until Publish emails them their group (`allocatedEmailAt` on the
enrolment, with the group it was about in `toldGroupId`). Until then their
member area reads exactly as it did before the placement and the run stays
shut to them, and nobody but an admin is shown their name in the group: not
its facilitators, not its other members. Moving people on the board emails
nobody by itself. Once Publish has emailed them, the run and their group
show and the run opens to them, as for anybody in a group, and they stay
told whatever group they are moved to: they, their new group's people and
facilitators, its register and its check-in see them there at once. While
they sit in a group other than the one they were told about
(`movedSinceTold`, worked out and never stored), the next press of Publish
sends them "You’ve moved" about it, never the first email again, and tells
the facilitators of the group they joined who has joined and those of the
group they were told about who is no longer in it. Moved back before then,
nobody is owed anything. One function decides who is shown what,
`placementIsTold` in `src/lib/firestore/courseEnrolments.ts`, and
`tests/course-hub-group-published-readers.test.mjs` holds every reader of
placements to it. Once Publish has told somebody their group, "I can't make
it" on the form is leaving the programme and takes them off the run
("Leaving the programme gives the place back"); until then a reply on the
form leaves a placement where it is, and nothing here takes anybody off a
run.

**Nothing of the application is read for any of it.** The route reads the
collections it read before application forms existed and none of the
application system's, for the member and for an admin viewing the site as
them alike.

**One corner, accepted.** Whether a member holds a place is read off their
own application (`holdsPlace()`). If a form is destroyed between a
hand-over and a placement, the application has gone, the answer becomes
no, and both pages tell those people they are on nothing until they are put
in a group. Their rows stay on the run and the board still places them.
The operations runbook says so, under destroying an admission round.

`tests/applications-handover-member-area.test.mjs` runs the route as each
person, through every status the run's own applications page can give a
row, and draws the card somebody in a group then reads.

## Next term: who to ask

An admin's page under a term, `/admin/admissions/forms/[roundId]/next-term`,
reached from the term page's "Also this term" once decision day has gone
out. It lists the people a saved note suggests for next term, one tab for
each of a note's "Suggest for next term" boxes: Facilitating, An incubator,
The committee, each with how many it lists. A row says their programme and
group this term, the weeks the suggestion was made in (a note's week, or "a
note"), their ratings for the team this term, what they said about
facilitating on this term's application ("Offered", "No", or "No answer" for
somebody who sent none), and one comment in the team's words with whose it
is. On Facilitating a box keeps the list to the people who offered. It sends
nothing and writes nothing, and it has no "not suggested" list: somebody
nobody suggested is not on the page.

**What counts** (`src/lib/applications/nextTerm/rows.ts`) is only what may be
used when somebody is considered for something else, which the privacy
policy allows for what came after they first agreed to version 13
(`courseworkCountsFrom`):

- a note written from one of the term's runs, with a suggestion, after its
  person's moment, asked through the place beside an application in
  `notesShownIn`. Any note counts, by an admin or a programme's lead, and one
  Claude drafted for what the admin who saved it ticked; a note's own words
  are never shown here, so nothing Claude drafted is ever given as the
  team's;
- a rating for the team on one of the term's runs, of a written answer first
  written after the moment (`rowCountsFrom` on the rated row). "In the
  team's words" is the comment beside their highest counted rating, the
  newest on a tie, with the rater named by the name rule for the admin
  looking;
- nothing else: no check-in, no session report, nothing Claude returned.

**Who** (`nextTerm/load.ts`): an admin. The page asks the tree's gate, then
not found for somebody with no role on the form, then shows a lead or a
reviewer that the page is an admin's, as pooled applicants does, and the
loader asks `canRunTerm` again before it reads anything. Nobody is ever a row
on their own page. Every read is by id, or one `in` on one field (the notes
by `runId`, the ratings by `uid`), so nothing needs a declared index, and
somebody whose notes all came before their moment is read no further.

`tests/applications-next-term.test.mjs` builds the page from a stored term
holding every way to be left out, as an admin, a lead and a member.

## A term whose courses each take their own applications

The second kind of term. A course is made once and added to a term, and
adding it makes an INTAKE: the course in that term, which takes its own
applications. The shapes are in `src/lib/applications/intakes/model.ts`.

| What | Where | Written by |
| --- | --- | --- |
| The term | `admissionRounds/{termId}` with `formVersion: 3`, its first and last day (`startsOn`, `endsOn`) and `sharedLockedAt` | An admin, through `POST /api/admissions/forms/terms` |
| An intake | `programmes.<intakeId>` on the term: the combined form's programme fields, and beside them `opensAt`, `applyBy`, `resultsBy`, `week1`, `joinMode` and `applications` | An admin, through `POST /api/admissions/forms/[roundId]/courses` |
| An intake's run | `courseRuns/{runId}`, a draft named for the term, made as a programme's new run is made, and named on the intake | The same press |
| What the hub never reads | `intakeSettings/{termId}__{intakeId}`: the page's timeline, how applications are reviewed, email tests and wording, `questionsLockedAt` | The same press writes it, with no batches and the timeline copied from the course page's weekly themes |
| The term's questions | `admissionRounds/{termId}/questionSets`, the form's own subcollection: shared sections scoped to everybody, an intake's own scoped to its id | The same press, when asked to start from the last intake's questions |

**The term's collections, named once.** Nine collections hold what a term
like this keeps beside its round, and no file spells one of their names or
builds one of their ids by hand:

| Collection | Id | Holds |
| --- | --- | --- |
| `intakeSettings` | `{termId}__{intakeId}` | what the hub never reads about an intake |
| `intakeApplications` | `{termId}__{intakeId}__{uid}` | one person's application to one intake |
| `intakeReviews` | `{applicationId}__{reviewerUid}` | one reviewer's review of one application |
| `intakeDecisions` | `{applicationId}` | the decision on one application |
| `intakeStageEmails` | generated | one email sent to everybody at a stage |
| `savedAnswers` | `{uid}` | a person's answers to shared questions |
| `termRankings` | `{termId}__{uid}` | a person's order of preference for a term |
| `courseTestimonials` | generated | one testimonial of a course |
| `availability` | `{uid}` | a person's usual week, week-by-week changes, main campus, where else they can get to, and when they said the usual week is right |

Six are named in `intakes/collections.ts`, which also builds and reads back
every id. The three that hold what the committee thinks and does about
applicants (`intakeReviews`, `intakeDecisions`, `intakeStageEmails`) are
named in `intakes/staffCollections.ts`, which is server-only, and nothing an
applicant's route or a public page loads may reach it
(`tests/applications-boundary.test.mjs`). An id's parts are ids; every part
after the term's carries no double underscore and does not begin with an
underscore, so an id reads back one way only, and a builder throws on a part
that is not one. Every document carries the fields the two cascades find it
by (`termId`, `intakeId`, `uid` and the like, listed in `collections.ts`).

Every one of the nine is `allow read, write: if false`, the owner of a
document included: a person reads their own application, answers, ranking
and week through a route. A document in a subcollection under any of them
matches no block and falls to the default deny. `tests/intake-collections.test.mjs`
holds each name to its block, and every string and template in `src` to the
constants (a name inside a path such as `intakeDecisions/${id}` counts), and
`scripts/rules-tests/tests/intake-collections.test.mjs` runs every verb as
every kind of account, the owner included, against every collection and a
document under each.

**Who sees what on an intake.** `intakes/access.ts` holds the only
predicates a staff route for an intake uses.

| | Applicant | Reviewer | Decider |
| --- | --- | --- | --- |
| Their own application and its outcome | yes (read-only once sent) | | |
| Applications in their batch (all, if no batches) | | yes | yes, all |
| Applicants' names | | yes | yes |
| Applicants' email addresses | | no | yes |
| Write their own review | | yes | yes |
| Other reviewers' scores, leans, flags and notes | | never | yes |
| Pangram results and the Claude read | | no | admins only |
| Decide, hold, send | | | yes |
| Reverse a sent decision | | | admins only |
| Add reviewers and set batches | | | yes |
| Email by stage | | | yes |
| Testimonials | | | admins only |
| Make a term, add a course to a term, edit shared sections | | | admins only |

A decider is an admin, or that intake's lead, for that intake only. A
reviewer is somebody in the intake's `reviewerUids`. Both are held to the
bars a combined form's programme's lead and reviewers stand behind, asked at
every use (`isNamedWithStanding`).

Which applications a reviewer reads FAILS CLOSED. A reviewer reads every one
of the intake's only when its settings are there and the mode stored on them
is exactly "everyone". In every other case (switched to batches, a mode that
is neither or none, a settings document that is missing) a reviewer reads an
application only when a batch (`{ id, label, reviewerUids, applicantUids }`)
names both them and its applicant, so with batches on and none made,
reviewers read nothing. The settings' reader says when the mode could not be
read (`reviewModeUnreadable`), so the "everyone" a screen shows by default is
never what opens an intake to its reviewers. A name on a batch grants nothing
unless it is on the intake too. Deciders read every application whatever the
settings say.

A review belongs to one reviewer: `canWriteOwnReview` and `canReadOwnReview`
take the review's own reviewer and answer only for them, where they may read
the application. Nobody reviews, reads on a staff screen or decides their
own application, an admin included: every predicate that takes an
application refuses the caller's own, and one whose term, intake or person
is not an id matches nothing. The predicates that take no application (the
role, emailing a stage, managing reviewers and batches) cannot leave the
caller's own out, so a route that acts on a list passes it through
`withoutOwnApplication` first, and every file that imports the role
predicates is listed with why. Whether the applicant may still change their
own application is decided from what is stored on it (`stage`, `sentAt`):
sent if either says so. The predicates are handed the session, so a route
calls the view-as guard first. A route answers every application its caller
may not read the same way, whatever the reason.
`tests/intakes-who-sees-what.test.mjs` runs every row as every kind of
account, each of them as the applicant too.

**Some applications an admin decides alone.** When the person an
application is from holds a Deprioritise flag (admins' flags,
`memberConductFlags`), each standing lead of the intake (the lead, and every
co-lead who meets the lead's bar) is shown "Talk to an admin first" with the
admins to ask, and nothing else of the flag: not its kind, its words, how
many there are, who set one or when. Nobody else is told it, on any page: a
reviewer of the intake is answered exactly as for nobody flagged, whole, with
nothing read of a flag and nothing recorded, and so is a lead whose standing
has ended. Who is told is one function, `markerShownAs` (beside `roleOnIntake`
in `intakes/access.ts`), which the marker asks before it reads anything; a
walk in `tests/intake-admin-first.test.mjs` fails on any other reader.
Prioritise and For the record show nothing. The marker and the refusal that
carries it exist only for a SENT application of that intake the caller may
already read and decide: for an account with no application, one on another
intake only, a draft, one kept back or the caller's own, every press and
both POSTs answer exactly as for an account with no flag, and nothing is
recorded. The marker reaches a screen only through two POSTs (one sent
application, and which of a lead's own Ready to send and Interviews rows),
each recording the showing in `recordOpenings` (kind `conduct-flag-marker`,
who it was shown to, whom, where) before it answers; when that cannot be
recorded, nothing of the marker is answered. No GET and no page drawn on the
server differs for such a person, and the lead's decide panel and Ready to
send draw nothing that decides or sends for an application until the POST
has answered for it (a Ready to send read again keeps the rows already
answered for). A
decision by anybody who is not an admin (an outcome, on hold, clear, met, an
interview, a send, Offer and send now, and withdrawing an offer nobody has
answered) is refused inside its own transaction, after who may decide, the
term's own refusal and the check that the application is there and sent (for
a withdrawal, once `readChaseFacts` has also found the offer still waiting
for an answer), by reading the flags through that transaction, with the marker's words and the marker itself, so the screen
turns to it at once; the refusal records its showing first and writes
nothing else. Refused presses are throttled for one caller and one person
at a time (the limiter's own 429, nothing recorded), so a press about
anybody else always answers as it otherwise would; "Send n now" skips a row
whose refusal cannot be given (its showing not recorded, or the admins not
read) and goes on. An admin is never refused and never shown the marker:
beside the decision an admin has the person's Flags card, closed until Open,
on every application. The combined form's review never asks.
`decide/adminFirst.ts`, `decide/adminFirstMarkers.ts`;
`tests/intake-admin-first.test.mjs`.

**An admin's flag column beside an intake's lists.** On All applications and
on the People tab of an intake, an admin alone is shown a last column "Flag"
with each listed person's kinds (on All applications with what the newest is
about), and on All applications "Prioritised" and "Deprioritised", which pick
out rows the list already holds, and a strip when anybody prioritised has not
been offered a place: to decide, on hold, invited to interview, an interview
held and nothing decided since, on the waiting list, or decided and not yet
sent (an interview or the waiting list by the decide package's own rule of
what a sent decision leaves open, an interview held by the row's own
"Interview done"; a test fails if that rule gains an outcome the strip has no
words for and does not list as left off it with why: an offer withdrawn before it
was answered is left off, as the person was offered a place). Never
a reason, who set one, a day or how many. Each is read by its own POST under
`/api/admin/flags/courses/`, which works its list out on the server from the
admin's own reading of the intake (`readAllWithOpenDecisions`, the list's
every row with its open decisions; the tab's own `loadHubProgrammePeople`),
never from ids the browser sends, reads those people's flags by id, records
one `conduct-flags-list` opening naming exactly those answered a kind
(`where` "applications" or "people"), then answers; when that cannot be
recorded, nothing is. Nothing of a column, no filter and no number, is drawn
before it answers or after a read that failed, and All applications asks it
again each time its list is fetched again: a second look, recorded as a
second opening; meanwhile a filter that is on keeps the rows the last answer
gave it, and after a read that failed it picks out nothing. A flag changes no
row, count, average or order of the
list. The pages hand the intake to the screens for an admin alone, so a
lead's and a reviewer's screens are as they were, and a combined form's
course draws no column while it runs. `src/lib/applications/adminFlags/lists.ts`;
`tests/admin-flag-columns.test.mjs`.

**"For next time" on a course that is over.** Once a course's run has
finished by its own record (`readRunHasFinished`: marked completed, or past
its last dated session; never a date in code), an admin's People tab heads
the column "For next time" and gives each row but the admin's own a tick;
ticking anybody brings a bar at the foot of the window that flags them all at
once with one kind, one reason and one day, each flag about this course, and
nobody is emailed. Past fifty ticks its button is shut, with the route's own
sentence beside it. A programme closed on its form while its run still meets,
a cancelled run, a run that is gone and a run with no session that can be
dated have not finished: this is a rule of its own, and the Programmes list's
`programmeIsOver` is unchanged. This holds for a programme of a combined form
too, whose People tab draws nothing of a flag until then. The press goes to
`POST /api/admin/flags/courses/[roundId]/[programmeId]/several`: an admin
alone, its limit on presses asked before anything is read, the course and its
tab worked out on the server before the body is read (a course still running
is "Not found"), one to fifty people, never the admin's own account, only
people the tab lists and whose account is there, one transaction each on
their own record in the order sent; a record already holding twenty is
recorded as an opening of it before it is counted. It answers
`{ ok, added, notAdded }` and nothing else, and the column is read again
after it. A press that stops part way (a write that fails, or a full record
whose opening cannot be recorded) answers its failure and how many people,
from the front of the list as sent, it dealt with first (`done`), and nothing
else about anybody; the bar unticks exactly those, keeps the rest ticked with
what was typed, says so and reads the column again, so a second press of the
same bar after a stop flags nobody twice. A write that landed but whose answer
was lost, and two presses at the same moment from two places, can still give
somebody the flag twice, as every door that sets a flag can.

**A term being destroyed takes no writes.** Every writer of a term, an
intake or one of its collections asks `termRefusesWrites`
(`intakes/writable.ts`) inside the transaction that writes, of the term that
transaction read: a term marked `destroying` by the round destroy, or
archived, as a combined form's writers refuse an archived form, is refused in
one sentence: adding a course to the term, and configuring one of its intakes
(`updateIntake`). `tests/intakes-term-writes.test.mjs` lists every function
under `intakes/` that writes, with where it asks.

**An applicant route for an intake gates through `requireIntakeApplicant`**
(`intakes/applicantGate.ts`): a view-as session is refused first, then the
applicant lane's own bar (`requireApplicant`). It is the marker the boundary
guard goes by: every file that calls it is a root of the walk that keeps
`intakes/staffCollections.ts` out of an applicant's reach, and a route under
an applicant's path (`apply`, `application`, `applications/me`) that reads an
intake's applications without calling it fails `tests/applications-boundary.test.mjs`.

**What a person deleting their own account is sent.** The two routes that
delete the caller's own account answer with the summary's fields named one by
one (`selfDeletionAnswer` in `src/lib/firestore/accountDeletion.ts`): the
fields they always sent, and none of a per-course term's counts, because a
count of the reviews or decisions about a person tells them what the
committee wrote about them. The server logs the whole summary.
`tests/account-self-deletion-answer.test.mjs` holds every field of the summary
to being sent or held back, with why.

**A course says what it is.** `courses/{courseId}` carries `kind` (a
fellowship or an incubator) and `colour` (the key of a programme colour
token). A course made before these fields reads both as null, and a course
with no kind is not added to a term until it says. An admin sets either or
both through `PUT /api/courses/[courseId]/kind-and-colour` (one sent alone
leaves the other as it is), the one writer; the rules hold
them as they hold the crest: carried through unchanged by every other
browser write, absent on a new course, and one of their lists or none.

**Adding a course** (`addCourseToTerm` in `intakes/write.ts`) is an admin's,
asked before anything is read and again in the transaction that writes. It
refuses a combined form (409), a round of the older kind (404), a term that
holds its limit of courses or holds this course already (409), a course that
is not there (404), archived or saying no kind (409), and a course with a run
already named for the term (409). Asked to start from the last intake's
questions, it copies every question set scoped to the course's intake on the
term that began last, of either kind, with new set ids and the same question
ids, and refuses (409) a copy that would give the intake more than 6 sets or
the term's order more than 56: a term holds at most 8 shared sets and 6 for
each of its at most 8 intakes, its own limits and never the combined form's
12. Both of the term's orders are added to as they are stored and never
rewritten from a reading of them. It emails nobody.

**One intake shape for both kinds.** `intakeViewOf` (`intakes/view.ts`) reads
a programme on Autumn's combined form and an intake of a per-course term into
the same shape, and writes nothing of either. A combined form's programme is
the `legacy` kind: its dates are the form's window and decision day, its week
1 is its run's start, and it joins by the form. The status is worked out, never
stored: draft, open, past the deadline and closed from the intake's switch and
`applyBy` (or the form's status and close), then running and completed from
the run's own status. On a combined form both win. On a per-course term,
WHETHER PEOPLE CAN APPLY IS THE SWITCH AND THE DATES AND NOTHING ELSE: a
completed run closes the intake, and a run under way closes nothing (an intake
its switch and dates keep open stays open, and one whose opening is ahead is
still to open); it shows as running only where the switch and dates take no
applications anyway. `intakes/load.ts` lists one term's intakes and one
course's intakes across every term.

**What reads one.** The course hub's head over a programme's tabs, its Groups
tab, its Weeks tab (with a week's own page, its history, its preview and Copy
weeks from the course, all through `loadHubProgrammeRun`), and who leads a run
(`src/lib/courses/programmeLead.ts`) read a term of either kind, so an
intake's lead leads its run and writes its weeks through the run's own routes.
So do a programme's own address (`loadHubFormForStaff`), All groups, the
Facilitators view, a group's page, its register and its report, a group's week
and one question across it (`openLeadDoor`), and the routes behind them that sit
under the programme (add a group, a group's room, places, name and campus, and
the day groups go out). A per-course term has no decision day and its Times
view does not open, so All groups draws Times' own Add a group for an intake as
soon as its run is there, and the route serves it; a combined form keeps the
link to Times once decisions have gone out. On the Facilitators view an intake
lists nobody who offered (its form asks no facilitating question), and the
people an admin may make the case to are not read for it, so nothing there asks
anybody: a group's facilitators are named by hand.
So do the Attendance tab and its CSV, the register reminder's route (its
button is on the Overview, which does not open for an intake), and the
Coursework tab, a person's coursework, and a week's review, its notes and
Schedule an explainer, with their routes. The coursework pages open through the coursework door
(`src/lib/courses/coursework/door.ts`) and the tab's gate (`openCoursework`),
which read the term through `loadHubProgrammeRun` and ask who holds a place by
the term's own kind. On a combined form that is the
People tab's set, nobody before decision day; an intake has no decision day,
and its holders are the places it sent that are still held and, with nothing
sent, everybody a learner's seat on its run or the run's accepted row places
(`hubPlacesOn` in `src/lib/applications/intakes/everybody/`), never somebody
who left the run or was taken off it. An intake's lead is drawn the column of
notes beside a person's coursework, as a programme's lead is: it reads the notes route under
the programme, which serves an intake by the one notes rule, so the lead is
sent the notes kept for leads and never an admins' note.
So do its Messages tab (the updates on the run, posted through the run's own
updates route to the run's told places, one group or the facilitators, with
the number on the button the number emailed) and these views under its Surveys
tab: Before, End, Follow-ups, one survey's results, the facilitators' reports,
Ratings and the anonymous form's answers, each reading the run's own records
or the surveys whose audience names the term and the intake, with the same
readers' rule as a programme's. The Surveys tab's own address sends an
intake's lead and admins on to Before, and its row of views draws only the
four views that open for an intake. Ratings, of an intake or a programme,
does not say ratings go to Kairos: nothing with a name goes there, and the
Kairos report reads the combined forms alone. "Write in Messages" is not drawn for an intake: Messages chooses its
term from the combined forms alone. The run an intake names takes no
application of its own, and no programme on a combined form can name it. Every
other screen of the hub still loads through the combined form's own loaders,
and says there is no programme here for an intake. That includes Times,
Publish and asking somebody to facilitate: they read who holds a place from
the combined form's applications after decision day, and a per-course term has
neither. It includes the Surveys tab's Check-ins (and its Overview draws
nothing for an intake, sending it on to Before), though a check-in opens on
an intake's run as on a programme's, the `surveys-check-in-weeks` job fixes
its weeks, an admin makes and sends an intake's surveys from New survey
(with no Kairos box, as no survey has one), and the
course's own leaving survey is made by the site with the course and opened
the first time it is needed: when somebody leaves by their own press, or when
a member of staff opens the take-off dialog; while the course has no dated
sessions it waits (docs/surveys.md, "Stages and pairs", "The Kairos choice", "The leaving
survey" and "Check-ins at the end of a session"). The public pages read one through one reader
(see "What the public sees" below), and `/apply/<termId>` is not found.

**Which hub pages open for an intake, and the ways between them.** One list
says which of the hub's pages open for an intake (`INTAKE_HUB_PAGES`,
`src/lib/applications/intakes/hubPages.ts`), and it is held in both
directions against what each page's entry in
`tests/admissions-form-fence.test.mjs` says it does with an intake. A tab, a
view or a link to a page that may still be shut asks that list first
(`hubPageOpens`), so the step that opens a page adds it there and every way to
it is drawn from then on. Times, Publish, Pitches, Teams, Check-ins, the
Overview and a combined form's Settings (`setup`) are among the pages not on
it, and nothing on an intake's pages leads to them. An intake has its own
Settings (`settings`, its last tab from the day it exists) and the guided
page that sets it up (`set-up`, outside the tabs and never one), and both are
on it. `tests/intake-hub-links.test.mjs` walks every
page on the list, the head and tabs over them and every link and forward
between them, as the intake's lead and an admin, in the run's second week and
before its groups go out, and fails on a link to a page that is not on the
list or that answers "There is no programme here"; a link to one of the
term's own pages outside the intake must be on the test's short list of the
ones that serve that reader. The Application form tab names the term's page
for its shared sections, and links it only for an admin, whose page it is.
A reviewer turned away from any of
them is sent to the intake's Review tab in the same words on every page
(`ReviewerRefusal`, `src/features/applications/editor/Refusals.tsx`); on a
combined form the way back is the programme's Applications tab, as before.

**Who is on an intake, in the hub.** The People tab, a person's page, moving
somebody to another group for good, a one-week visit to another group's
session, "In the group since week N" and the notes about a person read a term
of either kind too. Who is on an intake is the list of everybody on the course
(`src/lib/applications/intakes/everybody/`), never the combined form: the tab
is that list drawn in the tab's own table (`loadHubProgrammePeople`,
`src/lib/applications/people/hubLoad.ts`), every person it gave a place to,
whatever became of it. A person's page opens for any row of the tab, so for
somebody who gave a place back, said no to an invitation, left the run or was
taken off it as well as for somebody holding one. Moving somebody, a one-week
visit and "In the group since week N" refuse anybody who holds no place on the
intake by that list (`holdsPlaceOnIntake`), whatever their seat on the run
says. The notes about a person open for somebody holding a place there or
facilitating one of its run's live groups, as on a programme. What only the
combined form holds is not read for an intake: when somebody is free (their
week is on their own record, which no staff screen reads yet), a degree line,
the application's line on a person's page and Claude's and Pangram's reads
beside it. The tab draws no column or filter for when people are free on an
intake. The reason somebody gave when their place ended is never on the tab's
list; a person's page says it where their place stands, in the words a
programme's Overview says a leaver's (the first word of the name they go by,
then "said:" and their words in quotation marks), for the intake's lead
and an admin, the two that page opens for: for somebody who left the run by
themselves, the reason kept on their seat, by the Overview's own rule
(`leaverReasonFor`, which gives a seat they enrolled on themselves to an
admin alone, as their leave page told them); for somebody who
gave the place back, the reason kept with that reply on their own application
(`reply.reason`). Nobody else is handed it.

**Taking somebody off an intake's course.** The take-off route
(`POST /api/courses/runs/[runId]/enrolments/[uid]/remove`) asks the term that
names the run whether it is an intake's; on any other run it answers exactly
as before, and refuses an intake's fields as unknown ones. On an intake's run
only an admin or the intake's lead may press, and the press says which it is
(`how`: "left" when they asked to leave, "taken-off" when it is the team's
choice) and the team's reason (needed, one line, at most 300). "Taken off" is
the take-off it always was; "left" writes what leaving writes to the seat
(`withdrawn`, the group kept) and who recorded it (`leaveRecordedByUid`).
Neither puts a reason on the seat. In the same transaction the person's own
application, when it gave the place, gains `placeEnded` (how, when, who, no
words), so `holdsAPlace` stops counting it, their page says the first
sentence of their email in place of its choices, and a reply is refused;
putting them back on the run (the allocate route) clears it. The person's
own leave ("Leave the programme", `leaveRun`) writes the same mark in the
transaction that ends their seat, with how "left" and their own account as
who recorded it, so their page says "Your place on {course} has ended, as you
asked." and every count of places, every second-place check on the term's
other courses and Add somebody read a place that has ended. A place that has
ended, however it ended, takes the page a place given back takes: headed by the
course and its term, never "You're in". Every writer that
ends a seat either ends the mark this way or is listed with why it need not
(`tests/intake-leave-ends-the-place.test.mjs`). Putting back
never makes a second place without an admin: when the person meanwhile
holds a place on another intake of the term, a put-back by anybody else is
refused in the second place's own sentence with nothing written, and an
admin's is marked as a second place (`secondPlaceByUid`), as an invitation
an admin makes one is. One History row
is written whether or not they had a group (`member-taken-off`, or
`member-left-recorded`), with the reason, the leaving survey's fate
(`leavingSurvey`: sent, not-sent or none-open) and `byAdmin`; the reason is
read on the person's page by the intake's lead and admins alone, a History
drawn for anybody else keeps the row without it, and deleting the account
takes it off the rows. When the intake has a leaving survey open and whoever
presses chooses to send it, the person's own row is made after the commit
(`reachLeaver`) and their email gains one line with their link. The question
itself makes the course's own leaving survey if nothing made it before, and
opens it once the course's sessions are dated (`ensureCourseLeavingSurvey`),
just before it reads whether one is open, so the first person taken off is
offered it (it starts on "Send the leaving survey" for "has left" and on
"Don’t send it" for "We’re taking them off"): the one thing that question
writes. After the commit the same call runs
again, for whoever leaves next. An admin may
set a flag in the same act (`memberConductFlags`), never on their own record;
a flag from anybody else is refused before the person is read. The sheet,
the person page's "Take off the course" and the Groups tab's card menu are
its doors (`src/lib/courses/takeOff/intake.ts`, `intakeWords.ts`). A place
that has ended is held by nobody for placing: the page that asks the person
whether their week is still right does not open for it and their card does
not link to it (`placingHoldOf`), and the staff view of when people are free
leaves them out of its count, its rows and "Ask N people"
(`readPlacingWeeks`). On the Offers view its Place pill reads "Left" or
"Taken off", red, with who recorded it and when, and sorts with the
declined (`placeStandsOf`). It awaits no reply, so Email by stage's
"Accepted, no reply yet" leaves it out; its email is not sent again
(`ENDED_NO_RESEND`, said in Ready to send in place of the button); and
reversing the decision clears the mark with the result and the reply.

**The admin screens for a term, a course and its intakes.** All of them are
an admin's. The Programmes page makes a term (`POST /api/admissions/forms/terms`)
and lists the per-course terms; a per-course term has its own page at
`/admin/admissions/forms/<termId>`, with its intakes and where each stands (for
anybody who is not an admin that address still says there is no form here). A
course's page at `/admin/courses/<courseId>` gains, for an admin only, a tab for
each of the course's intakes (newest term first, "Spring 2027 intake", and for
a combined form's programme just the term), then Course page and Settings, and
an Add to a term button; a course drafter who is not an admin sees the page as
it was. Settings holds the course's kind and colour
(`PUT /api/courses/[courseId]/kind-and-colour`). An Autumn programme's tab only
links to its hub and its Applications tab.

**Configuring an intake** is `PUT /api/admissions/forms/[roundId]/programmes/[programmeId]/intake`
(`updateIntake` in `intakes/write.ts`), one transaction that asks who may again
inside it: the dates (instants are entered and shown in London time; results by
and week 1 are civil dates), places, how people join, the lead, the page's
timeline and the applications switch. The lead is checked against their live
account as `setProgrammeRoles` checks one, and the round's reviewer union and
the reviewer flag are kept through the same parts (`everyoneNamedOn`,
`cannotBeNamed`, `syncReviewerFlags`). Week 1 is also the intake's run's first
day, held by the run's own refusals (`startDateRefusal`): not once its groups
have gone out, nor while a publish is under way, and in this writer not once
the run is running, completed or cancelled. A first day, once set, is changed
and never cleared (the Dates form refuses a save with the week 1 box emptied,
whole and in the writer's words, before anything is sent). The four days keep
their order whenever a save touches any of them: results by and week 1 not
before the apply-by day (London civil dates), the day groups go out not before
results by nor after week 1, and a day not set never compared, so an intake
saves with one, two or three of them (`daysOutOfOrder`, `intakes/dayOrder.ts`).
The Groups tab's day on an intake is held to the same (`setIntakeGroupsOut`).
Instants are held to the years 2020 to 2100 and a lead to
the shape of an id. The switch goes draft, open,
closed, and closed to open again, never back to a draft. Opening is refused
unless the intake's confirmation email has a current test
(`confirmationTestIsCurrent`, `intakes/confirmationTest.ts`: the test's
fingerprint of the wording must be the wording now), for an intake people join
by invitation, and without an apply-by date. A new intake's timeline starts as a
copy of the course page's weekly themes in one phase named for the course. A
combined form is refused with a 409 and never written to.

A new intake's run is made with no first day (`NEW_INTAKE_RUN_START`); a
week 1 saved on the intake sets it, and a week 1 changed moves it. A run made
before that was given its term's first day, so until the intake's week 1 is
set, nothing that says where the intake stands reads the run's calendar
(`dated` in `intakes/stands.ts`): no "Week 1 starts", no week under way, no
last session; the stage moves on the run's records alone, and the milestone
line, which staff read, says "Not set" where it would say a missing day. With
no decisions day, an intake past its apply-by day is placing people once a
place has been sent or the run has a group, as a closed one is.

Nothing that acts for people outside staff acts on a run while the intake that
names it has no week 1 (`readRunsAwaitingWeekOne` in
`intakes/weekOneWait.ts`, one read of the per-course terms): Publish reads the
run as having no first day and refuses, saying "Week 1 has no day set yet, so
nobody can be told when their first session is. Set when week 1 starts, in
Settings under Dates, then publish again." (`WEEK_ONE_NOT_SET`), and the
register reminder and the unmarked-registers card skip the run. The hub's run
pages read a run with no first day as they always have: "No session set yet"
on the Weeks tab, and no session day anywhere. A run no intake names is
untouched.

`tests/intakes-per-course-terms.test.mjs` runs all of this as an admin, the
intake's lead and reviewer, the lead of another programme, committee and a
member, and runs every route of the combined form's application side against
a per-course term.

**The form builder.** A per-course term's questions are records edited on two
screens: the term's shared sections at `/admin/admissions/forms/<termId>/form`
(an admin's alone, linked from the term's page) and, for an intake, its
Application form tab (a decider's: an admin, or that intake's lead). The tab
lists the shared sections first, read-only, then the course's own.

- **Stored** in the term's own `questionSets` subcollection. A shared section
  has scope `everybody`, a course's own is scoped to its intake; the line shown
  above the questions is `applicantLine`, and `timeQuestion` on a course
  section marks the course's time question, shown inside the shared "Time and
  availability" step under the grid (at most one per intake). A question
  carries `minWords` and `maxWords`, and its type is short, long, choice,
  multi, link or grid (at most one grid on a term). Only short and long
  answers are scored. The combined form's reader is never used on these: it
  would cut a question at 300 characters (a per-course question takes 600) and
  read a link as a long answer.
- **Written** by `createFormSet`, `changeFormSet` and `deleteFormSet`
  (`intakes/formWrite.ts`), behind `POST /api/admissions/forms/[roundId]/course-sets`,
  `PATCH` and `DELETE .../course-sets/[setId]` (the per-course term's own door
  beside `/sets`, which goes on refusing a per-course term). Each transaction
  asks again who may (a lead is refused on shared sections and on another
  intake's), refuses a combined form, a term being deleted or archived, and a
  locked scope. The term's order of sections is added to, removed from, or
  swapped as stored, never rebuilt from a reading of it. At most 8 shared
  sections and 6 for one intake.
- **The lock** is the combined form's rule: once an application has been
  sent, a section cannot be made, changed, moved or deleted. Shared sections
  lock on the term's `sharedLockedAt`, a course's own on its `intakeSettings`
  document's `questionsLockedAt`; the builder only reads and refuses. A lock
  reads open only when its document is there and the field is present and
  exactly `null`: one that cannot be read refuses in one sentence, as a lock
  does.
- **Who is told what.** Once the term is read, somebody who is not an admin
  and leads no intake of that per-course term is given one 403 sentence
  whatever the term or section is; only then come "combined form", "no such
  round", "being deleted or archived" (`termRefusesWrites`) and "no such
  section". Who may is `canEditTerm` (shared) and `isDecider` (an intake's
  own), through `intakes/formAccess.ts`.
- **The availability grid** belongs in a shared section: a question of the
  grid type in a course's section is refused, and a copy of an earlier
  intake's sections leaves any out. A copy keeps what the per-course reader
  reads of each question and nothing else.
- **Maths in question text** is held to a size: a command that defines a
  macro makes its maths text, and a segment whose markup is over 32,000
  characters is drawn as its source text.
- **The preview** of a question is drawn from segments the server made
  (`POST .../question-preview`, `intakes/formLoad.ts`): maths is never drawn
  in a browser.
- **Who may** is decided in one small file (`intakes/formAccess.ts`), which
  denies by default.
- **The starter questions** for a term are entered by
  `scripts/seed-intake-questions.mjs` from `scripts/data/intake-starter-questions.json`,
  through the same writers. It prints a plan unless told `--write`, can be run
  twice, replaces nothing that has locked, and refuses the production project
  by name.

`tests/intake-form-builder.test.mjs` runs all of this as every kind of caller.

### What the public sees

One server-only reader, `src/lib/applications/intakes/public.ts`, hands the
public pages a field-by-field projection of the terms and their intakes: no
lead, reviewer, place count or setting but the intake's timeline.

- **An intake is shown** when its course is published, it is still on its
  term, and either people join it by application and its stored switch is
  `open` or `closed` (whatever its dates), or people join it by invitation and
  another intake of its term that takes applications is shown. A draft is never
  shown, and nothing of an archived term is.
- **The public term** is the per-course term with a shown intake whose first
  day is latest. With none, the pages ask `findPublicTerm` as they always have.
  A course's **current intake** is its shown intake on the public term, else
  its most recent shown one.
- **Where an intake is** is `intakeViewOf`'s answer in a visitor's terms: not
  open yet, open, past the apply-by date, closed, or by invitation.

When the public term is a per-course term, `/courses` and the home page's "This
term" draw one card for each shown intake, the home page's two buttons are
"Explore our courses" and "Get the emails", and `/incubator` forwards to the
course page of its one shown invitation-only incubator. A course whose current
intake is of such a term is drawn by `PerCoursePage`
(`src/features/courses/perCourse/`): the timeline from the intake's settings
(circles or a plain list, by the course page record's `timelineStyle`), the
three cards from the record, then four cards more (Sessions, Weekly hours,
Membership and How we select, each as the course's lead typed it, an empty one
left out; on a course by invitation that invites from no other course, How we
select is no card, because it already stands under the label in the head) and
Week by week (the record's weekly themes, no week linked, drawn only when the
intake's timeline has no weeks: the timeline starts as a copy of the same
themes, so the page lists its weeks once), and the Apply button's six states
from the
intake's dates (`applyState.ts`; the person's own application is a `mine` prop
nothing hands it yet). "Tell me when it opens" and "Tell me about the next
intake" go to the home page's mailing list with `?course=<id>`, which the form
records in the subscription's `source` (`src/lib/campaign/attribution.ts`).
`PastFellows` is the place left for the drifting row of what past fellows said.
Every other course, and every page while Autumn's combined form is the only
public term, is drawn as it was.

A course joined by invitation whose page record names the course it invites
from (`invitesFromCourseId`, the "Invites from" picker) draws a label where the
Apply button would be, a sentence, and a button to that course. The three
wordings are the page record's own when it has them (`invitationLabel`,
`invitationBody`, `invitationButton`, typed under the picker) and the built-in
ones when a box is empty, each by itself. The button's address is never typed:
it is always the course chosen in the picker. The label is the one wording a
card needs, so it alone travels through the public reader (`invitesFrom.label`).

`tests/intakes-public-reader.test.mjs` holds the projection (every private
field planted and searched for), what is shown, the six states, the timeline
for two differently shaped courses, and the page record's new words.

### Applying to an intake

A person applies to one course of a per-course term at `/apply/<term>/<intake>` and reads the
application back at `/applications/<term>/<intake>`. Autumn's `/apply/<round>` and
`/applications/<round>` are untouched, and so is everything stored for the combined form.

**The records** (`src/lib/applications/intakes/apply/`, every collection `allow read, write: if
false`, nothing read or written from a browser):

| Record | Id | Holds |
| --- | --- | --- |
| `intakeApplications` | `{term}__{intake}__{uid}` | `stage` (`started` or `sent`), `answers` by section id (the intake's OWN sections only), `sharedSnapshot` (null until sent), `sentAt`, `afterDeadline`, `via` (`form`, or `invitation` for a record made by inviting somebody to an intake joined by invitation), and `result` (what a send said to the person, written only by a send) and `reply` (what the person answered, written only by the reply route below). Both read through `apply/outcome.ts`, which fails closed. |
| `savedAnswers` | `{uid}` | `answers{questionId: {value, updatedAt}}`: the one place an unsent application's answers to shared questions live. |
| `termRankings` | `{term}__{uid}` | `order[intakeId]`: the place of each course the person applied to, 1 first. One per person per term. |
| `admissionApplicationPrivate` | `{term}__{uid}` | The access-requirements answer, as narrow as the combined form's: one per person per term, through a door of its own, never in an application, a snapshot or a saved answer. |

A normaliser reads each back and fails closed: a stage that cannot be read shows as not sent and
is sent for refusing a change (`wasSent`, from `storedApplicationWasSent`).

**Live at three moments.** Whether an intake is taking applications is read from the stored term,
never from a public page that may be half an hour old and never from the browser, when the page
is drawn, when an application is started (the first save creates it) and when it is sent
(`intakeTaking`, `apply/window.ts`). A person who started while it was open and comes back after
it closed can read what they wrote and is told it has closed; they cannot save or send.

**The sections.** About you (read from the account, not questions), the term's shared sections,
the course's own, "Time and availability" (the person's main campus and where else they can get to,
the grid, then the section marked as the course's time question), "Your choices" (only when the
person has a second application in the term) and "Check and send". `apply/progress.ts` is the one
place that says which sections an intake has and how far through them a person is: the screen and
the send both ask it. Saving the grid writes the person's usual week through `saveUsualWeek`, and
choosing a main campus or ticking a campus writes all three on the same record through
`saveCampuses`, each in the save's own transaction. The main campus is one of Jubilee, University
Park and Sutton Bonington (never Online), it is asked on every application, and the send is refused
until it is chosen. Under it, "On weekdays, I can also get to" ticks the other two (none to start)
and "At weekends, I can get to" ticks any of the three (the main one to start), and a line above the
grid says what a tick means. Each list is either not said (a record saved before the questions, or
by anything that does not ask them) or said, and a said list may be empty. A tick shown by default
is not an answer: the application's autosave carries a list only once the person has touched it,
so the weekend default follows the main campus on a first visit and after a reload alike, and a send
stores both lists as shown, once the time step has been on the screen (`src/lib/courses/campusForm.ts`).
A new main campus leaves the weekday list; the weekend list stays as said. The send waits for
neither list. When you're free (`/profile/availability`) asks the same three, and every save there
carries them as ticked, with the usual week the page was drawn from: the route refuses a save, with
the fresh week, when the stored one has moved since (one check, `stillDrawnFrom`, for the usual
week, one week and "This week is right"), and a change of campus alone sends the usual week back
exactly as drawn, so it never rewrites a week painted elsewhere. Whether a person can then be placed
in a group (free at its time, and able to get to its campus on that day of the week) is one pure
function, `placingFit` in `src/lib/courses/campusPlacing.ts`; nothing draws it yet.

**Saved answers.** A shared section whose required questions all have a valid saved answer is
done the moment an application is started. Changing one while applying writes the saved answer
and never an application already sent: the send copies the shared answers into the application's
`sharedSnapshot`, so the sent application is what was sent.

**Send** (`sendIntakeApplication`, one transaction, everything decided from what it read): the
term takes writes, the intake is taking applications now, the application is the caller's and not
sent, the account has finished joining, every required answer is there and inside its word range,
the main campus is chosen, the order is given where one is owed, and both locks read. It writes the
stage, the time, `afterDeadline` and the snapshot (the shared answers, the usual week, the main
campus and the two lists as they were), and stamps the intake's `questionsLockedAt` and the term's
`sharedLockedAt` when they read open. A lock whose document or field is missing or unreadable
refuses the send; a send never creates either document. After the transaction, one confirmation
email goes to the address on the session. A waiting account (`pending`) whose university email is
absent or not confirmed is NOT refused: its send goes through and is kept back (see "Kept back"
below), which stamps neither lock and sends no receipt until an admin lets it through.

**The order of a person's courses** is held to the live check over every course it spans: it may change while at least one of the person's applications on the term (sent or not) is on an intake that still takes applications, and never on a term that is archived or being destroyed. **A link answer** passes the rule the reader's screen draws an Open button by (`isLinkAnswer`). **The send** rebuilds what it sends from the questions as they are stored now: an answer to a question no longer asked is dropped, and one that no longer fits its question refuses the send at that question. An intake that was never switched on is not named, on either page, to somebody with no application to it.

**The lock.** Every writer reads the application inside its transaction and refuses once it
reads as sent. `tests/intake-apply-routes.test.mjs` tries each route as the owner after a send
and compares the whole database before and after.

**The confirmation email and its test.** `ApplicationReceivedEmail` draws every sentence from
`confirmationLines` (`intakes/confirmationWords.ts`) and writes none of its own. The test an
intake needs before it opens (`POST .../programmes/<intake>/intake/confirmation-test`, an admin or
the intake's lead, to their own address, subject marked `[Test]`) records `emailTests.confirmation`
with a fingerprint of those lines drawn with fixed sample values plus the intake's own wording, so
editing a sentence makes every recorded test stale. The route asks for `{ kind: "confirmation" }`
before it reads anything, so an empty request sends nothing.

**Routes** (all under `/api/admissions/forms/[roundId]/intakes/[intakeId]/application`, each gated
by `requireIntakeApplicant`, each taking the account from the session): `PUT` (start, save a
section, save the week), `/send`, `/ranking`, `/access-requirements`, `/reply`. The page for a
person's own application reads nothing the committee wrote; `OutcomeSlot` is the one named place
the outcome cards go.

### After a decision: what a person sees, and their reply

Everything here reads ONLY the person's own application record: the `result` a send wrote and
the `reply` they gave (`apply/outcome.ts`), and, for a suggestion, the other intake's term and
switch, live. Nothing the committee wrote is imported by anything on this path
(`tests/applications-boundary.test.mjs`).

**While we read** nothing changes: no `result` means the one sentence and no card, and so does a
`result` nobody can read (an outcome this build does not know, a value that is not an object). An
unreadable `result` still counts as sent for refusing a change.

**One card by outcome** (`features/applications/applyIntake/OutcomeCard.tsx`, drawn in
`OutcomeSlot`, above the person's answers):

| Outcome | Card |
| --- | --- |
| `accept` | "You're in.", the course, "I'm coming" and "I can't make it". |
| `interview` | "We'd like to meet you". With a day and a time: "Thank you for applying. We'd like to talk to you before we decide:", a box with the day and time in London ("Tue 26 Jan, 3pm"), "In person" and the place as the decider typed it, or "Remote" and the Meet link (opened only when it passes the site's link rule, new tab), the decider's message as plain text, and "If you can't make it, email [the society's address] and we'll find another time." One sent the older way: the message, and "Book a time" only when the stored link passes the site's link rule (host named, new tab, same `rel` as `AnswerLink`). |
| `waiting-list` | No chip and no title: "Thank you for applying. We can't offer you a place yet and have put you on the waiting list.", the decider's own words when there are some, "If we can offer you one, we'll email you. You don't need to do anything." and "If you no longer want a place, email [the society's address] and tell us." Nothing about places, numbers or chances, and nothing to answer. |
| `suggest` | "We think X suits you better", the message, the saved-answers line, and one button read live from the other intake: "Apply for X" when it takes applications, "Tell me when it opens" when it has not opened, "Tell me about the next intake" when it has closed, and, when it is joined by invitation, "See your invitation" if the person has one there, else no button. |
| `invitation` | "Join the X", "There's no application: accepting takes the place.", "Accept the invitation" and "No thanks". |
| `not-this-time` | The message as sent, the events line, "See upcoming events". |
| `decline` | No card: "This application is closed." |

An invitation at an intake joined by invitation is a record with `via: "invitation"` and no
answers, so its page is the card alone, and the dashboard's "Your applications" block draws the
same card (with its two buttons) while it is unanswered. A `via: "invitation"` record whose
`result` cannot be read answers as no record.

**The list and the dashboard** say "News on your application" in place of "Sent [date]" once a
readable `result` is there (`MyApplicationLine.news`), and never the outcome itself.

**The reply** (`POST .../application/reply`, body `{ answer, reason? }`, `requireIntakeApplicant`
first, body checked before any document is read, the `send` throttle). `recordIntakeReply` (one
transaction, `apply/replyStore.ts`; the rules are pure in `apply/replyRules.ts`):

- A place takes "coming" or "cannot"; an invitation takes "accepted" or "declined"; every other
  outcome takes nothing; no `result` takes nothing.
- "coming" only records, and can be changed once, to "cannot". "cannot", "accepted" and
  "declined" are final; a second answer is refused inside the transaction (a stored reply that
  cannot be read counts as an answer given). Only "cannot" keeps a reason, plain text cut at
  1,000 characters, and nothing hands it back to the page.
- It writes `reply { answer, at, reason }` on the person's own application and nothing else of
  theirs, and emails nobody.
- THE PLACE is the row on the intake's run, `courseApplications/{runId}__{uid}` with
  `fromForm { roundId: termId, programmeId: intakeId }`, written as the combined form's hand-over
  writes one (`buildFormPlaceRow`). "cannot" closes an accepted row of THIS intake (`withdrawn`,
  as Course run's take-off closes one) and moves the run's `applicationCounts` (accepted down,
  withdrawn up) in the same transaction; no row means nothing to give back and the reply is
  still recorded. A "cannot" WITH NO PLACE TO GIVE BACK is kept on the application all the same,
  and the card then says only that they can't make it, never that a place went back. Whatever
  puts people on a run later (a hand-over, a re-send) must skip somebody whose reply is "cannot"
  and treat a `withdrawn` row as final. "accepted" creates the row (accepted), moves the count up
  and writes one line of the course log. A run that is still a draft moves on to Applications open
  in the same transaction, as a decider's offer moves one (`intakes/offerOpening.ts`), and never
  further. It is refused in a sentence, with nothing written, when the intake names no run, or the
  run is a draft whose week ids have drifted so it cannot leave draft ("isn't ready for people to
  join yet"), or is over (cancelled, completed,
  archived: "isn't running any more, so this invitation can't be taken up"), or takes sign-ups from
  its own page (open enrolment). A row that is not an open place of this intake is never taken
  over. Placing in a group stays somebody's decision.
- Somebody who already holds an active seat in a group is refused "cannot" (nothing written). If
  Publish has told them their group the sentence says so and names the society's address, and the
  refusal carries a link to the member's own leave page (`/learn/<run>/leave`, which exists and opens for an active
  learner seat on the run; it leaves the seat and, for a per-course term, ends the place their application holds
  in the same transaction, as recording that they left does, and leaves the row on the run's list as it is);
  if not, it says nothing of a group. That leave tells their
  facilitators and sends its own note, which this route never does.
- The term refuses writes while it is archived or being destroyed (`openContext`).

Guards: `tests/intake-outcome-reply.test.mjs` (the route as every kind of caller, the place,
finality), `tests/intake-outcome-cards.test.mjs` (the page, list and dashboard for a member and a
pending account), `tests/intake-apply-words.test.mjs` (the words applicants never see).

### "Is this still when you're free?": a place's week and campuses

`/applications/<term>/<course>/free` asks somebody holding a place on an intake whether their week
and the campuses they can get to are still right, before they are placed in a group. It is theirs
alone, and theirs only while they hold the place FOR PLACING (`apply/placing.ts`,
`placingHoldOf`): they said yes to a place, accepted an invitation, are in one of the run's groups,
or the run alone holds a place for them (their learner's seat, or an accepted row). An offer not
yet answered, a place given back, a seat they left, were taken off or finished, and everybody else
get the application pages' "nothing here"; signed out is sent to sign in and back; a view-as session
sees the notice. This is the Everybody list's own rule (`everybody/model.ts`) asked of one person,
written apart because the person's pages may not reach that module, and the suite holds the two to
one answer across every case.

The loader (`apply/freePage.ts`, `loadFreeConfirmPage`) reads by the session's uid: the person's
application on the intake, their seat and their row on the run, their saved week, and of the course
its name, crest, how its sessions are held (`intakeSettings.sessionsMode`), the length its live
groups last (`lengthFromGroups`, said only when every group with a time lasts the same) and the day
groups go out. It hands the page fields, never a record.

- The session line says the one length and where the course meets ("on campus" for in person or
  either, "online" for online alone); with no length known it says "on campus" without one, and an
  online course with no length known has no line.
- The week is the person's USUAL week, read only (`WeekShown`: an hour a cell, each filled for the
  part of the hour they are free, the times as a list for a screen reader). "The times are from
  your application." is drawn only while the week on the page reads exactly as the copy sent with
  their application. "Change my week" turns it into the application's own painting grid in place.
- "We'll place you in a group by {day}." is the day THEIR OWN offer promised (`result.groupsBy`), or
  the run's `groupsGoOutOn` only for a place no offer email gave (an invitation, or the run alone);
  never once that day has gone, and never once they are in a group Publish has told them about.
- "Yes, this is right" (`POST /api/availability/usual/right`, `requireIntakeApplicant` first)
  sends the usual week the page was drawn from, the week only if they changed it, and the three
  campus answers as ticked (`applyIntake/freeSave.ts`). `confirmUsualWeek` (`availability/store.ts`)
  does it in one transaction and one write: refused with the fresh view (409) when the stored usual
  week moved since the page was drawn; else the changed week as the usual week, the campuses as
  said, and the mark. A week with no time marked is never confirmed: the page opens with the
  painting grid out and holds "Yes, this is right" until a time is painted (somebody who accepted an
  invitation was asked no week), with "Add at least one hour you’re free, then confirm." beside the
  held button, and the route refuses a mark on an empty week in the same words, writing nothing.
- THE MARK is `usualConfirmedAt` and `usualConfirmedReading` on `availability/{uid}`: when, and the
  usual week as it read then. It counts only while the usual week still reads that way
  (`usualMarkOf`), so a later change by any writer lapses it with no write to the mark; a record
  from before it existed reads as not confirmed, and is stored exactly as before. Whether it counts
  for a place is `usualConfirmedSince(record, givenAt)`: it holds, it was made after the place was
  given (the offer's or the invitation's send; any mark for a place with no send on record), both
  campus lists are said, and the usual week has time marked (`weekHasTime`: decided here, for the
  person's page and the staff reader alike). The page says "You confirmed this on {day}." only then.
- THE WAY IN: once a place is accepted, its card's first step ("Accept, then check when you're
  free.") becomes the link "Check when you're free"; an accepted invitation's card carries the same
  link. Both exactly while the page opens for the person (`offersTheWayIn`, the page's own rule): the
  run's first Publish and a group they were told about close neither the page nor the link.
- THE DAY on the page, "We’ll place you in a group by {day}.", is `placeByDay`
  (`intakes/apply/offerDays.ts`): the day the person's own offer promised while that is today or
  later; otherwise (a place no offer sent, an offer that promised no day, or one whose day has gone)
  the run's day its groups go out while that is today or later; none when neither is to come. The
  page names none once they are in a group they were told about. Email 14 asks the same function,
  so the email and the page it opens cannot name different days.

Nothing here emails anybody, and nobody but the person reads their week or campuses through it.
Guards: `tests/availability-usual-right.test.mjs`, `tests/intake-free-confirm.test.mjs`.

### "When people are free": the staff side of a place's week and campuses

The one staff reader of a person's week and of where they can get to is `intakes/whenFree/read.ts`
(`readPlacingWeeks`), for one intake. WHO: an admin, or THIS intake's lead while they meet the
lead's bar, decided from the term's own document before anybody is read. Nobody else: not the
run's track leads (the privacy policy names "the admins and the course's lead who place people"),
not a reviewer (told the tab is the lead's and an admin's), a facilitator, a member, the lead of the
term's other intake, or a view-as session, whoever it views as. A combined form's programme has no
such reader. WHAT: for each person holding a place for placing (the Everybody list's `coming` or
`placed`), their USUAL week (`placingWeekOf`: week-by-week changes left out, as a group meets every
week), else the week sent with their application, else nothing on file; their three campus answers
from the same place; whether they have confirmed (`usualConfirmedSince`, which is never so for a
week with no time marked); the day they will be placed by (`placeByDay`, the confirm page's own
function); and whether an offer they were sent is still unanswered (staff can seat somebody before
they answer). Beside them, the weeks of the people who facilitate the run's live groups.
Reads are by id (`getAll`) and one equality on `runId`; no index. Each week is a predicate, never a
mask, and the reader's answer stays on the server.

`whenFree/counts.ts` works the view out from it, all through `placingFit` and the one reading of a
week: each hour's count (with a campus chosen, the main campus's people and "+n" more who can also
get there that kind of day); each group's; the best time a session of the counted length could
start with no group then (chosen by everybody but people who marked under four hours, as the times
picture chooses; with a campus chosen, chosen and counted by that campus's own people alone, never
the "+n", and never a slot none of them can make; "not all of them can get to the same campus" is
asked only of people who have said a main campus); each person's "Can make N of M" (start times by
time alone), where else they can get to, and "Worth knowing" (their own group's time, an hour of
it made when every quarter of it is free, and nothing from that rule when minutes are free and no
whole hour; "No group possible at their campus"; "No group fits"; a summary of their week, in
which a day counts as one they are free on when any quarter of it is free; "No availability given"
with no week to read). `whenFree/view.ts` hands the page counts and words only, field by field. The page is the Groups tab's `groups/free`, for an intake alone; an intake's views row reads
Placing, When people are free, All groups, Facilitators. The sideways week is
`features/applications/groups/WeekHours.tsx` and the campus switch above it `CampusSwitch.tsx` (each
option with its own count, handed in by the view that draws it), both shared with the placing board.

"Ask N people" (`POST .../when-free/ask`, `{ emails }`) emails everybody Not yet the approved
"Two quick things before we place you in a group", with a button to the person's own confirm page
and the day from the function that page asks (`placeByDay`), less, each counted once under the
first that holds: anybody Publish has told their group, anybody asked today, anybody asked three
times, anybody with no address we can email (none on their account, or on the do-not-email list) and anybody whose offer is not yet
answered. The dialog says each count under "Not emailed"; with nobody left to ask, the place of the
button says "Nobody can be asked just now." and the same lines; after a press the page says
"Emailed {n} people." and how many could not be sent, from the route's own counts. It is
refused until a test of the email as worded now is on record (`emailTests["free-confirm"]`,
`.../when-free/ask/test`), and while the run's day for groups to go out is not set or has passed,
because the email names it. Each person's claim (`courseNudges/freeconfirm__{runId}__{uid}`,
`firestore/courseFreeAsks.ts`) holds the caps, one a day and three in all for one course run, and
stops two presses at once emailing anybody twice; it goes with the person's account. Following the
link records nothing. Guard: `tests/intake-when-free.test.mjs`.

The email has TWO APPROVED VERSIONS, chosen for each person by one question, whether they have times on file for the
page the button opens (`apply/timesOnFile.ts`, `hasTimesOnFile`, asked of the week that page draws, read by id just
before their email is drawn), never by how they came by their place: with times, "Please check that the times you
gave us are still right, …" and "Check my times and campuses"; without, "Please tell us when you’re free …" and "Add
my times and campuses". The subject is the same. The page asks the same question for its title: "Is this still when
you're free?" with times on file, "When are you free?" without. The test sends both versions, each marked, the one
with times first, and its fingerprint is of both, so a test of the first version alone no longer counts and neither
version goes to anybody until somebody has seen both as they are worded now. After it the presser reads which is which
(`askTestSentWords`, in the form the other two-email tests are said in). Guard: `tests/intake-add-by-hand.test.mjs`,
section 11.

### Reviewing an intake's applications

An intake has a Review page in its hub, at `/admin/admissions/forms/<term>/programmes/<intake>/review`
(one application at `…/review/applications/<uid>`). It is drawn for an admin, the intake's lead and
its reviewers. For an intake, Review takes the place of the combined form's Applications tab, which has
nothing to show there; a combined form's tab list is unchanged (`programmeTabList.ts`, held for both). The code is in
`src/lib/applications/intakes/review/` and the screens in `src/features/applications/intakeReview/`.
Nothing here sends an email, and nothing is written to an applicant's own records.

**One Applications tab.** On an intake's bar, Review, Ready to send, Offers and the Application form are one
tab, "Applications" (`intakeTabs`, `APPLICATIONS_PAGES`), current on each of the four pages and opening Review.
Its number is the menu's "Review N" for the reader, and so is the To review number in the row of views: all
three come from ONE KEPT READING, the copy the menu keeps for a minute per reader and intake
(`keptIntakeWaiting`, through `reviewCountFor` in `review/applicationsCounts.ts`), asked only while the intake
takes applications (`reviewIsCounted`). Neither the head nor a page reads the intake's applications for that
number outside that reading. The head does read applications for its line, as it did before the tab was one:
past the day to apply by and before the early decisions go out (the stage `rolling`), it reads the applications
that hold a place (`readPlaceHolders`, in `home/standing.ts`) to say how many places are offered, and the early
round's count. Each number stays as it was drawn until the page, or the head, is drawn again:
moving between the intake's pages draws the page again and not the head. Each of the four pages draws one row of
views for the intake's deciders (`ApplicationsViews`, the kit's `ViewLinks`): To review (`review?view=mine`), All
applications (`review?view=all`), Ready to send, Offers, Email by stage (`review?view=emails`) and Questions
(`form`), with To review's number and how many decisions wait in Ready to send, each page reading its numbers
once. Review's views are addresses, so a reload or a link opens the same one; a decider is shown All
applications when none is named, a reviewer their queue whatever is named. Only the named view is read on the
server, a change of view draws the page again there, and that copy is the view's first paint, once
(`servedViews.ts`): a copy handed back again (the router's own, on Back or Forward) is never drawn again, and the
view is fetched. "Reviewers and batches" is not one of the six: it is a link at the head of
All applications (`review?view=batches`). A reviewer's tab is Applications over their queue, with no row of
views. A course people join by invitation has no Applications tab: Ready to send is a tab of its own there, its
one page about applications, with no row of views, and its Review, Offers and Questions answer as pages that are
not for it.

**Offers** (`(tabs)/offers`, `decide/offers.ts`) is where everybody whose application the committee reads
stands, for the intake's deciders alone and never with their own application: a row a person, four pills in
one order, Course review, Decision, Place and Group (`decide/offerStands.ts`, each worked out, never stored;
the Group pill's "Timings by" is the day each person's own place promised them, `result.groupsBy`, never the
course's day as it is now; once their seat is told, the pill names the group they are in now and its campus,
"Emailed, no answer" while they were asked to accept it and have not, "Accepted" otherwise), the line under each name, "what needs you first" as its order, filters by each pill and a search by name, and
the waiting list under it in its order (`waitingListOrder`). It writes nothing; a name and the waiting list's
two buttons open the person's application. Its reviewer is sent to Review; anybody else, a view-as session, a
combined form and a course joined by invitation are told there is no programme here.

**The group email that takes an answer** (`src/lib/courses/sendGroups/answerEmail.ts`, chosen by `groupEmailFor`
in `sendGroups/choose.ts`). When an intake's groups are sent, somebody whose place came from an offer that named no
group, who said yes to it and who does not facilitate the group they sit in, is sent this email instead of "Your
group": their group, when and where it meets (its room and campus, or "Online", never a link), its first session,
the day to answer by, and three buttons ("Accept this group", "I’d like a different group",
"Decline"), each a plain link to their own application page that records nothing when followed. It carries no note
and no "Can you make this time?". A place given by hand, an accepted invitation, a facilitator in their own group,
an incubator's people and every run no intake names are sent what they always were. The day to answer by is chosen
in the Send groups dialog (shown only while the press would ask somebody, opened with the day the last such press
kept on the intake, `intakeSettings.groupReplyBy`, while it is still to come), carried by the test and the press,
refused when missing or gone, and written on each seat asked beside its told stamp (`courseEnrolments.groupReplyBy`).
A seat with that day and no answer (`groupAcceptedAt`, `groupAcceptedGroupId`) is asked
(`groupAnswerAsked`): its push says "Your group is ready" and opens the application page, and its group's
facilitators are not told it has joined until the person accepts that group, when the next press tells them. Its
words are fixed in code; the test to yourself sends one email of each kind a press would send, and a test counts for
a press that asks somebody only when it was of this email's words too (`answerWording` on the test's record: a
fingerprint of the email drawn from samples that carry every line it can say, its push and the page it opens). A test
whose Email designs wording still stands but whose fingerprint of this email does not is said as a change of the
site's own words (`site-stale`), never as one in Email designs. The email and its push name the course as the offer
the person accepted named it (the intake's own name, `PlanIntake.courseName`). While no day is chosen, the dialog
says to choose one and draws no email as the people's. A press refused because the run is held (another press, or a
place given by hand with its email) says either, in Send groups' words.

**The person's answer to their group** (`apply/groupAnswer.ts`, `apply/groupAnswerStore.ts`, the route
`.../intakes/[intakeId]/application/group`, `GroupAnswer.tsx`). Their own application page (`ownApplicationPath`,
the one address the email's buttons and push also lead to) reads their own seat: while it is asked
(`groupAnswerStateOf`: an offer said yes to and still held, an active told seat in a group, a day to answer by and no
answer) the page is "Your group is ready", with the group they are in NOW (a staff move while they are asked moves
the question with them), its time, campus and room (or "Online", no link), its facilitators by the names they go by,
the session it meets from, the day to answer by while it is to come, and three choices drawn by one component
(`GroupAnswer`, which an offer naming a group reuses). "Accept this group" posts the group shown; one
transaction writes `groupAcceptedAt` and `groupAcceptedGroupId` on their own seat and nothing else, emails nobody, and
refuses a place given back or ended, a seat never asked or not told, and a group changed since the page was drawn;
a second press is a quiet no-op, and the day having passed refuses nothing. Once accepted the card says when, keeps
the box, and offers no choice: leaving is the course page's Leave. An acceptance counts whether or not the seat holds
a day (`groupAcceptedIs`), and the Group pill is green on any acceptance, a later staff move included. "I’d like a
different group" is a link to `groupAskHref`. "Decline" is the reply route's "cannot": for an asked seat it gives the
place back AND ends the seat in the same transaction (`withdrawn`, the day, no reason on the seat, the group kept as
its record and its count down), refused while Send groups holds the run's press lock; nobody is emailed and no
leaving survey goes, and they come off the course's mailing list. A seat whose group is accepted, or never asked,
keeps the refusal with the way to Leave. Wherever the told stamp is cleared (taking off, putting back, a re-placing,
an appointment, a session changed by its owner), and at every first email, the day and the answer go with it.

**Who a group's people are named to** (`placementIsNamedTo` in `src/lib/firestore/courseEnrolments.ts`, and
`placementWasNamedIn` for a group somebody has left). A told seat asked to accept its group that has not accepted
it (waiting, asking for a different group, or declined) is REACHED AND COUNTED wherever a facilitator writes to or
counts the group, and NAMED to staff of the intake alone: admins and the intake's lead (who does not facilitate the
group), who see everybody in every download and on every page (but one: the report of a session the lead covered, below), Offers, People, the placing board, Needs you, the
Attendance tab and its download, the group's attendance, the draw, the registers and the lead's week page. To the
group's facilitators, co-facilitators, somebody given one of its sessions, a run's track lead and its other members
it is nobody by name: not on the group page, Home, the register (so nobody but staff can mark them), the reading
view, the review queues, the fill-in boxes, the roster, See who in the message picker or Remind, Messages' Sent
(which reads the seats behind a message to a group when it is read, and draws the count line in their place), and no
facilitators' email names them (Send groups' "no longer in your group", a staff move's, a visit's, joining online, a
week excused). They hold a place, so the group email, a room notice, an update and a group's tag in the message
picker reach them, and every button that emails counts them: the roster answers its facilitators how many it leaves
out (`notAnsweredYet`) and how many a send reaches (`sendsTo`), never who. Wherever a count of the group is larger
than the names beside it (the group page's people card, Home's Who's coming, the run home's panel, the roster card,
the two composers, See who, the register's count of who its push emails), the line "2 more have been asked and
haven’t answered yet." ("1 more has been asked and hasn’t answered yet.") sits beside it; with nobody named yet, the
composers say "Nobody is in this group yet." and the line, and Send stays on; so does the review queue, which
answers the count beside its rows (`notAnsweredYet`). Somebody who declined is never counted
or mentioned, and somebody taken off before accepting keeps the day they were asked to answer by, so is never shown
to the group's facilitators as having left. Putting them back keeps that day too (the board's put back, a move of
theirs on the board before the next press, and reinstate), so they stay unnamed until they accept or the next Send
groups asks them again: not told since, they are named and counted nowhere; asked again, counted. Once they accept, or a move settles their ask, they are named as anybody
is in every group they are in from then on, and if they leave later they are listed as having left; a staff move
asks this of the seat before it moves, so somebody who accepted and is moved twice is told about to each group they
leave. FOR A GROUP SOMEBODY HAS LEFT there is one rule (`placementWasNamedIn`), asked by Send groups' "no longer in
your group", the register of the weeks they were in it and Messages' Sent: they were named in that group if and only
if they accepted that group itself, or accepted before they left it. When they left it is worked out in one place
(`leftGroupAt`): the opening of the week their record of groups by week says they left it, wherever the record says
so (a move from a week, on the People tab, the board's mid-term move or the lead's Move), and otherwise the moment
they were last told about a group, while that group is the one they left. So: accepted one group, moved to a second
and told, then moved back before the next press, the second group's facilitators are told they left it; asked in one
group, moved on the board while still asked, accepting the second and moved on to a third before the next press, the
first group's facilitators are told nothing. Send groups decides it once, on the press that tells them they moved:
a retry of an email that did not go acts on its marker and does not ask again, since that press told them about the
group they are in now. A move that settles an ask is the one acceptance that does not name them to the group it
took them out of (told from the ask, `settledOutOfByAsk`): that group's emails say nothing and its register shows
its facilitators no row for the weeks they were in it, while the lead's does. From week 2 on such a move tells the
group joined in a People-tab move's own words, once (the marker "Who has joined" claims), whether or not the person's
own email went.
Somebody asked CAN name themselves to the group by their own act (a note they share with the group, a public
comment on the course), and a note shared by somebody who later declines stays as anybody's does who leaves. What the
rule does not cover: an SU-recognised committee member who also facilitates may choose a person by name beside their
group's tag in the message picker, and tell from the count whether that one account is asked in the group; and the
report of a session the course's lead covered leaves an asked person out of its "came" and "in the group" choices,
though the register showed them. Where the seat cannot say when somebody left a group, they are not named there,
which can under-tell and never names: a group they were told about by a staff move before term (which writes the
group but never the moment) and then left by a move on the board before term (which keeps no record of weeks) is
told nothing of them; and on Sent, somebody who accepted a group other than the one a message was for, and has been
told about yet another group since, is named for it only where their record of weeks says when they left it. A
combined form's course never asks anybody, so nothing
there changes.

**Chasing an offer nobody has answered** (`decide/chase*.ts`, `decide/remind.ts`, `decide/moreTime.ts`,
`decide/withdraw.ts`, `decide/offersChase.ts`). NOTHING LAPSES OR MOVES BY ITSELF: past the day to reply by, an
offer stands until somebody presses something. Needs you sits above Offers' table, for the intake's deciders: each
person past their day ("Remind", "Give more time", "Withdraw the offer"), each person who has had three reminders,
past their day or not (the last two), and "Remind everyone who hasn't answered". Offers' number in the row of views is
how many lines Needs you has, drawn on the Offers page alone (working it out reads the email log, so the other pages
draw Offers with no number). The intake's home says the same from the list of everybody it already reads: who is past
their day, whose reply is due tomorrow, and how many others wait (`home/offerLines.ts`). Every chase acts on an
ordinary place the person has not answered, readable or not, and still holds (`offerAwaitingAnswer`, which asks
`holdsAPlace`: a place staff ended awaits no answer, so the three presses refuse it as they refuse an answered offer,
and Needs you, Remind everyone, the Offers number and the home never name it); a second place and an invitation
keep their own ways (the admin's reversal; Ready to send's resend). A place given by hand is never an offer waiting
for an answer, whatever else its record says: `offerAwaitingAnswer` asks `via` first, and every other reader of the
question (the placing readers, the list of everybody, the Offers view's Place pill, the places count, email by
stage's group of people who have not answered) says the same, held by one table in
`tests/intake-add-by-hand.test.mjs`, which also walks the tree for every function that reads a person's answer. Each is an admin's or the intake's lead's, never on
their own application, a view-as session refused first, the term asked whether it takes writes, all asked again in
the press's own transaction (`readChaseFacts`).

- **Remind** sends the person their offer again, drawn from today's words with the days this offer named (a day to
  reply by that has passed is kept; a promised day for the group that has passed refuses, as a new offer does), with
  one line above it: "A reminder: we haven’t had your answer yet." At most three for one offer, counted on the offer's
  chase record, `courseNudges/offerremind__{run}__{uid}__{send}` (`src/lib/firestore/offerReminders.ts`: the term,
  the intake, the run, the person, which send it chases, the count, each reminder's who and when, and the press's
  claim; never an address or a word of the email). The claim is taken in the transaction that asks everything, so two
  presses send one email; an email that did not go gives its claim back and is not counted. Between the claim and the
  email the application and the decision are read once more: an offer answered, withdrawn or ended in the meantime gives
  its claim back, and nothing is sent or counted. A later offer to the same person is another send, so another record.
  A single Remind has no rule about hours.
- **Give more time** moves the person's own `result.replyBy` to a later day (today or later, and later than the day
  they have now when they have one: the same day is "They already have that day", an earlier one is refused; the
  dialog's date starts the day after theirs, or today once theirs has passed or when they have none), with
  who and when on their application (`moreTimeByUid`, `moreTimeAt`, the latest; the person's readers never hand them
  on) and each one on the chase record, and sends the offer again with the new day and the line "We’ve given you a
  little longer: please answer by [new day]." Its email goes after the commit behind a claim on the chase record
  (`claims.t{n}`). It is not a reminder. The send's own entry keeps the day it went with, so "Read the email" stays the
  email as it went.
- **Withdraw the offer**, the lead's as well as an admin's, only for an offer that asked for a day to reply by (the email
  names it), that has reached the person (its own email went or may have gone, or a reminder or a more time for it
  went: its email says we offered a place and heard nothing back) and a person in no group of the run: a reason for the team (needed, at most 500 characters, kept on the
  decision and never sent, with "Write this as if the person may read it." beside it) and the email, from the approved
  words, for the sender to edit. Its own email kind, "Offer withdrawn", needs its test as every kind does. ONE
  TRANSACTION: a further entry on the decision's `sent` (outcome `withdrawn`, who, when, the reason, the message and its
  copy) with the decision's `outcome` saying the same, as the waiting list's does; the person's `result` a withdrawn one
  (its day, the day it was offered and the day it asked for, never a staff id); their row on the run closed
  (`withdrawn`, the counts moved) exactly as their own Decline closes it, never deleted. It is NOT FINAL
  (`NOT_FINAL_OUTCOMES`): any decider can decide them again, never on hold or declined, and a new place reopens the
  row. Reviews of the application stay locked, as the offer locked them (`reviewsLocked` opens them again only after
  the waiting list or an interview, `REVIEWS_STAY_OPEN_AFTER`), and a reviewer is handed exactly what they were handed
  for the offer. It is not the reversal, which is an admin's alone, empties `sent` and deletes the row. The email goes after the
  commit behind the decision's own marker; one that did not go is on Ready to send's "the email did not go" row and goes
  again with the message as it was sent. After it, Decision stays "Accepted", Place reads red "Withdrawn" with who and
  when, and the person's page says the email's first two sentences and offers nothing to press. A withdrawal changes
  a decision that was sent, so where an admin decides the application alone it is refused for anybody else as every
  other deciding press is (see "Some applications an admin decides alone"), asked in its own transaction once the
  chase's own checks have answered, its showing recorded first, nothing written and nobody emailed. For the lead, each
  person's dialog asks the same recorded POST their application's page asks as it opens, draws no choice until it has
  answered, and with the marker draws it in place of Withdraw. Remind, Give more time and Remind everyone decide
  nothing and never ask it.
- **Remind everyone who hasn't answered** reaches everybody waiting to answer, the reader's own left out, less anybody
  last emailed within the 24, 48 or 72 hours chosen (48 first), less anybody with three reminders for this offer, less
  anybody whose promised day for the group has passed; the dialog says how many are left out and why, and each person
  gets exactly what Remind sends them, through its claim and cap. "Last emailed" is read from the email log
  (`decide/lastEmailed.ts`): one range read on `sentAt` over 72 hours, matched on the server against the addresses the
  offers went to and every address the person's account has on file (read by id), an email held or suppressed not
  counted. Only who each window reaches leaves the server; the table's
  "Last sent" and "When" come from the offer's own records. The press reads everything again and refuses a number that
  is not the one the dialog showed.

The decide panel says, under a place that was sent, each reminder and each more time with who and when, and after a
withdrawal who withdrew it, when and why, with the choices of what happens next. The three emails are the Accepted
email with one line above it (logged `offer-reminder` and `offer-more-time`) and the withdrawal's own kind (logged
`offer-withdrawn`), each transactional, with the site's reply address; a reminder's and more time's buttons only open
the person's own page.

**What of an offer has reached the person** is one answer (`offerReach`, `decide/chaseFacts.ts`): its own email went,
or it did not but a reminder or a more time for it did, or its email may have gone, or nothing reached them. Ready to
send's "the email did not go" row leaves out an offer a reminder or a more time has reached, and its resend is refused
as for an email that went; a resend after a more time whose own email did not go sends the person's own day, whether
the offer's own email told them nothing or may have gone, keeps that day on the send's entry (so "Read the email" is
the email that went) and never writes it over with the intake's or the day the send first stored; once that day has
passed it is refused with a sentence that points to Give more time, never to the intake's day. Withdraw is refused for
an offer that reached nobody: while its email can still be sent, the refusal points to Ready to send; where the address
is held back from sending (the do-not-email list, or a copy of the site that does not write to it, asked as the mail
door asks every message), it says the email could not be sent to that address and that an admin can change the
decision. A staff account deleted is taken off the chase records (who claimed, the latest, each reminder and each more
time) and off the application's `moreTimeByUid`, as off the intake's other asks; a withdrawal keeps who withdrew it, as
every decision keeps who decided and sent it.

**Who sees what** is `intakes/access.ts` and nothing else. A reviewer reads the sent applications in their
batch (every sent one when the intake is stored as "everyone"), sees names and not addresses, and reads
and writes their own review alone. A decider (an admin, or the intake's lead) reads every application,
started ones too, with addresses and every submitted review. The Pangram check and the Claude read are
admins' alone and run only on an admin's press (see "Deciding and sending" below). Nobody reads, reviews or sees in a list their own application, whatever their role. Every answer
to "may not read it", "not there" and "your own" is the same `404 Not found`.

**What leaves the server** is chosen field by field for the role in `review/project.ts` (`queueFor`,
`allFor`, `oneFor`), never spread from a stored document. A reviewer's payload has no email address
(the university address in the snapshot's About you included), no other reviewer's score, lean, flag or
note, nothing of a decision beyond "a decision has been sent", and the keys for those are absent, not
null. `tests/intake-review.test.mjs` plants unique values and searches every payload.

| Record | Id | Holds |
| --- | --- | --- |
| `intakeReviews` | `{applicationId}__{reviewerUid}` | `scores` (`"setId.questionId"`, scored questions only, 1 to 5), `notes`, `sectionNotes`, `candidateNote`, `lean`, `flag {kind, reason}`, `submittedAt`. A section's score is the mean of its question scores, a review's the mean of its sections', an application's the mean of its submitted reviews': worked out, never stored. |
| `intakeDecisions` | `{applicationId}` | Read here (`review/decision.ts`), written by the next package. A document nobody can read counts as a FINAL decision sent for refusing a change to a review, and as nothing for showing an outcome. |
| `intakeSettings` | `{term}__{intake}` | `reviewMode` (`everyone` or `batches`), `reviewsNeeded` and `batches[{id, label, reviewerUids, applicantUids}]`. Batches fail closed: batches with none made, an unreadable mode and a missing document all give a reviewer nothing. |

**A started application** (deciders only see these) counts the sections it has an answer in, shared ones from the person's saved answers (read for the count only), and its page says its answers are not shown for review until it is sent.

**A stage is worked out, never stored** (`review/stage.ts`): started, sent, in review (at least one review
submitted), on hold, ready to send, decision sent. The tiles, the stage filter and the list all call that
one function; the "Sent" tile counts every sent application, whatever has happened to it since.

**Writers** (each one transaction that reads the term first and asks inside it who may, whether the term
takes writes, and whether every person named still clears the bar):

- `saveMyReview` (`review/store.ts`): the caller's own review of a sent application they may read, refused
  with a 409 once a FINAL decision on it is sent (`reviewsLocked`, `decide/state.ts`, asked inside its
  transaction; the page's loader asks the same function, and the screen draws its answer). The waiting list
  and an interview are not final, so a review can be added or changed after either, with the same checks of
  who may; a deciders' page says so in one line above the review, and a reviewer's page says nothing of the
  outcome. An offer withdrawn before it was answered is not final either, but keeps the reviews locked, as the offer
  did: reviews stay open only after the waiting list or an interview (`REVIEWS_STAY_OPEN_AFTER`). A record that says
  something was sent and cannot be read locks.
- `setIntakeReviewers` and `changeReviewSettings` (`review/settingsWrite.ts`): the intake's reviewers (the
  same bar as `setProgrammeRoles`, through `cannotBeNamed`), the mode, reviews needed, "Split evenly" (the
  reviewers are dealt into groups of at least `reviewsNeeded`, the applications dealt to the groups, and an
  applicant who is also a reviewer is put with a group they are not in; the sentence it answers with says
  how many applications will fall short), a batch made from a filter, and one reviewer moved to a batch.
  "Make a batch from the filter" takes the filter the All applications list holds, sent as it stands, and
  names any number of reviewers. It asks first (`dryRun`) and says how many of the applications are in other
  batches and will move; only a second press does it. A reviewer reads one batch, so naming them in a new one
  takes them out of the old, and an application sits in one batch. An application whose only reader would be
  its own applicant is left out, and every sentence says so by count, never by name; the caller's own
  application is left out of a split with the same plain sentence. Taking a reviewer off the intake takes
  them out of every batch in the same write, and everybody kept on the list is checked against their live
  account, as `setProgrammeRoles` checks them. A change on an intake with no settings document makes one with
  NO mode, so reviewers read nothing until a decider picks one.
- Who may is asked before whether the term takes writes, so a stranger is never told what state a term is in.

**The routes** are under `/api/admissions/forms/[roundId]/programmes/[programmeId]/review`: the list
(`?view=queue` or `?view=all` with the filters and `q`), `applications/[uid]` and `applications/[uid]/mine`,
`setup` and `setup/reviewers`. Each refuses a view-as session first, then the session, then asks who the
caller is on the intake.

**The review pages are outside the one-admin-at-a-time lease**, and only they are
(`src/features/admin/leaseExempt.ts`, held by `tests/intake-review-screens.test.mjs`, which walks every
admin page): several people review at once, and every write is a transaction.

**The decide panel** goes in `DecidePanelSlot.tsx`, drawn below "All reviews · deciders only"
(see "Deciding and sending" below).

### Deciding and sending

Deciding is a decider's act (an admin, or the intake's lead, never on their own application) and sending
is a separate act. The code is in `src/lib/applications/intakes/decide/`, the screens in
`src/features/applications/intakeReview/` (`DecidePanel.tsx`, `ReadyToSendScreen.tsx`) and the routes
under `/api/admissions/forms/[roundId]/programmes/[programmeId]/decide`.

**The life of a decision** (`intakeDecisions/{applicationId}`): decided and unsent (`outcome` is accept,
suggest, waiting-list, not-this-time or decline), on hold (a reason and an optional look-again day, and no
outcome), sent (the send wrote the person's own `result` and an entry in `sent[]`), and reversed. A
decision changes or clears until it is sent. Nothing is emailed by deciding, holding or declining, and
**on hold and decline never email anybody**: they have no email kind.

**Two sent outcomes are not final**: an interview and the waiting list (`decide/state.ts`: `finalWasSent`,
`openAfterSend`, `interviewIsOpen`, `waitingListIsOpen`, the one set of questions every reader asks). After
either, any decider chooses what happens next with no reversal, and it goes through Ready to send as a further
entry of `sent[]`; it is PENDING because it is not what was last sent (`pendingOutcome`), and `stageOf` reads
it as ready to send. Neither is chosen twice in a row, and neither is followed by a hold or a decline, because
the person has been told something. A decision keeps twelve sends, and a thirteenth is refused. Reviews of
the application stay open after either and lock on a final send (`reviewsLocked`, beside them; an offer withdrawn
before it was answered is a third not-final outcome, and keeps them locked); none of the
review counts changes, because an application something has been sent about is in nobody's queue.

- **Invite to interview** (`decide/interview.ts`, `POST …/decide/interview`) is not chosen and left waiting:
  it has its own dialog on the application, which decides and sends it in one transaction, with a day and a
  time (typed in London time, stored as an instant; a time the clocks skip is refused), in person with a
  place or remote with a Meet link (held to the site's link rule over https), and the decider's line, which is
  required. It is refused when the time has passed, after a final outcome, and when the Interview email has not
  been tested for the intake as it is worded now; the dialog offers the test, which sends both of the email's
  forms (in person; remote at a new time) to the tester. The day, time and place or link are one small map,
  `meeting`, on the decision (with who sent it) and on the person's `result` (without), and each interview's
  entry in `sent[]` keeps its own, kept through every later send (a reversal starts the record again). AN
  INTERVIEW STILL OPEN IS CHANGED from the same dialog, opened with what it says now, until they are marked as
  met: the same checks, a further entry in `sent[]`, the new day, time and place in place of the old on the
  decision and the `result`, so nothing the person reads keeps the old time, and the same email. Once an email
  of that interview has reached them, the entry is marked `moved` and the email's first sentence says it is a
  new time; until one has, the change goes as the first invitation, complete. A change to exactly what they
  have is refused, and so is a press from a screen that saw another number of sends (`seen`), so a double press
  or two deciders at once email once; closing the dialog reads the panel again, so the next press carries what
  is true now. A resend of an interview whose time has passed is refused. After it the
  application shows "Invited" until a decider ticks "Met", with notes, and only then is what happens next
  chosen; a new interview starts not met and keeps the notes. An
  interview sent the older way, with a booking link, reads and is sent again as it always was, and an older
  decided and unsent one is still sent from Ready to send as a Let's talk (its panel says it waits there and has
  nothing chosen); choosing one is refused now.
- **The waiting list** is chosen like any outcome, with the decider's own words if they wish, and sent through
  Ready to send with its own test, as its own email. Somebody on it holds no place (`holdsAPlace`), counts
  against no number of places, is on no course's list of people, and may hold or be offered a place on another
  course of the term (it is never a second place). "On hold", staff-only and never sent, is a different thing
  and is unchanged. Its order is when each person was put on it, earliest first (`waitingListOrder`); nothing is
  stored for it.

**The outcome a person is sent** is two fields on their own application, declared in one applicant-safe
file (`intakes/apply/outcome.ts`): `result`, written only by a send, and `reply`, written only by the
applicant's own routes. Each is read back fail closed: a `result` that cannot be read shows nothing of an
outcome and still counts as sent for refusing a change. An invitation to an invitation-only intake is the
person's own application record at that intake, `via: "invitation"`, created by a decider's send
(`decide/invite.ts`); a staff list reads it as its own stage, "Invited", worked out by the one stage function, and never as started or not sent. A decider's "Suggest another course" that names an invitation-only course IS an invitation: sending it writes the person's `suggest` result and creates their invitation record at that course in the one transaction, and they get one email, the Invitation, drawn from that course's wording and gated by that course's own test. Only an admin or that course's lead can send it. That is the only way an invitation is made from the screens (`inviteToIntake` is the same writer, kept for a route).

**A send** (`decide/sendOne.ts`, `sendDecision`) is one application and one transaction. It reads the
term, the intake and its settings, the decision, the application and the person's other applications to the
term, and refuses: not a decider of this intake (`Not found`); the term takes no writes; nothing waiting;
the kind's email not tested for this intake as it is worded now; a second place sent by somebody who is not
an admin, or by an admin with no message; and an accept that cannot be handed onto the run. It writes
together the decision (`sentAt`, `sentByUid`, an entry in `sent[]`) and the person's `result`, and for an
accept the hand-over onto the intake's run. That is the only moment anything here changes an applicant's own
document. The email goes AFTER the commit, once, behind a claimed marker on the decision
(`decide/emailMarker.ts`), and "emailed" means the address took it: a held, suppressed or refused email is told
as "Sent. The email did not go: [why]", the claim is let go, and the row is listed under "Sent, and the email did not
go" with "Send the email again" (`decide/resend.ts`), which goes through the same claim and is refused once the email
went. A double press cannot send twice.

**The hand-over of one accepted person** (`decide/handOver.ts`) is the combined form's hand-over done for one
person of a per-course term, beside it and not in place of it, because the combined form's reads the combined
form's decisions: it writes the same row, `courseApplications/{runId}__{uid}` with
`fromForm { roundId: termId, programmeId: intakeId }`, moves the run's accepted count by one and writes one
line to the course log, in the send's own transaction, after asking `handOverBlocker` of what that
transaction read. AN OFFER NEVER STARTS A RUN AND NEVER CLOSES APPLICATIONS: any decider's send, an admin's or the
lead's, the first or not, hands the person over, and a run that is still a draft moves on to Applications open in the
same transaction (the status people land in while applications stay open, and the first one a run's members can
read), past the week id check every exit from draft meets (`intakes/offerOpening.ts`). A sent invitation does the
same to its intake's run, and so does taking an invitation up, so accepting one never meets a draft. Nothing a decider
or an applicant does here sets a run running:
the run's own status route does, and the job that completes a run steps an Applications open run through Running. A
run that cannot take people refuses the send with the hand-over's own sentence, and so does a person whose row on the
run is not an accepted place. A reversal does not put a run back to draft.

**Places are counted** (`decide/places.ts`). For an intake: the number of places set, the places held (every sent
acceptance not given back and every accepted invitation, a second place included: `holdsAPlace`, per intake), and how
many of those said they are coming ("I'm coming", or an invitation taken up). An acceptance, or "Send n now", that
would take the places held past the number set is not sent: the route answers 409 with the question ("That's 13
offers for 12 places. Send anyway?") and the two numbers, and sends when called again with `confirmOverPlaces: true`.
Whoever is sending is asked, a lead as well as an admin. No number set, no question. A single send reads the count
inside its own transaction, so two sends racing for the last place meet and the second is asked; that read is only
the intake's applications whose result is an acceptance or an invitation (equalities alone, no declared index), so an
applicant's autosave never waits on a send. A "Send n now" that somebody else's send stops part-way sends what fits,
leaves the rest ready to send, and its receipt names the rows stopped for the places with the question's numbers for
exactly those, so the screen asks again about that one set and its yes sends that set and nothing else (a row left for
another reason stays on the list for an ordinary press). An invitation holds no place until it is accepted, so its send is never asked, and an applicant
never reads a number of places.

**A place offered before the groups are made.** Every place an intake sends is offered without a group: no offer
names one yet. It PROMISES A DAY: the person's group's day, time and campus will be confirmed by the day the intake's
groups go out, as its run stores it (`groupsGoOutOn`, set in Settings under Dates or on the Groups tab). With no such
day no place is sent, by one send or by "Send n now", and the refusal says to set it and where; with one already gone
in London none is sent either, and the refusal says groups were due to go out on that day, sending nobody to move it,
because the day is what everybody already offered was promised (`intakes/apply/offerDays.ts`, `offerPromise`). The
day a place promised is copied onto the person's own `result.groupsBy` and onto its send's entry, so their page says
the day THEY were promised whatever the intake's day becomes, and Settings says under that field how many places
sent and not withdrawn promised the day stored now ("Changing this does not tell them."). It may ask for AN ANSWER BY A
DAY: the intake's
`offerReplyBy`, set on Ready to send through the intake's own settings route by the lead or an admin (never a day
already gone), is copied at each send of a place onto the person's `result.replyBy` and onto that send's entry in
`sent[]`, so changing it later leaves the places already sent as they were; with none set a place asks for none, and an
invitation and a second place carry none. A send whose day to reply by has gone is refused. Nothing lapses on the
day: an answer after it is taken, and once it has passed the person's page stops asking for it. The send's entry also
keeps the days its email named (`groupsBy`, `week1`) and, for every place, the email's subject and plain-text part as
the mail door was handed them (`subject`, `text`, drawn by `outcomeCopy` in `src/lib/email/intakeOutcome.ts`). "Read
the email" on the application shows that copy, to the intake's deciders alone; a place sent before copies were kept
is shown drawn from today's words, under the line "Sent before the site kept a copy. This is how that email reads
today." "SEND THE EMAIL AGAIN" on a place never tells somebody a day that has passed or a day they were not told
(`decide/resend.ts`, `decide/placeDays.ts`): an email whose claim was never let go may have reached them, so it goes
with the days stored on its send, and is refused once its day to reply by or its promised day has passed; an email
whose claim was let go told them nothing, so it goes with the days a first send would use today, refused as a first
send is, and those become the days stored on it and on the person's result. An invitation a suggestion made is sent
again only by an admin or the invited course's own lead, as it was sent at first.

"OFFER AND SEND NOW" on one application decides a place and sends it in the one transaction of a send
(`sendDecision` with `offerNow`, through `POST …/decide/send`), after a confirm that says they appear on People as
Offered, the day to reply by, that applications stay open with the places left, the email itself and its test. It is
offered where the decide panel could choose a place (never after something final, and after an interview only once
they have met), it replaces whatever was decided and waiting or on hold, and every refusal of a send is asked of it;
refused, nothing is decided either. "Add to Ready to send" is the decision alone, as before. A second place goes from
Ready to send, where an admin writes the message. The person is on People as Offered the moment it is sent.

The person's page for a place says when the course starts, the day their group is promised by with the two steps
(accept, then check when they are free; the group email follows), the day to answer by, and two choices: "Accept my
place", recorded as "I'm coming" is, and "Decline", today's "I can't make it", asked once more with its optional
reason. Somebody Publish has told their group is promised no group "by email" (a placement nobody has told is as no
seat there). After "Decline" the page says what they
told us and nothing that says they are in or that applications are being read. Both choices in the email only OPEN that page: following a link records nothing, so a mail scanner answers
for nobody. Nobody is given a seat in a group by any of it.

WHO A SECOND PLACE IS FOR is one question (`intakes/heldAlongside.ts`, `isSecondPlaceBeside`), asked by every place
that decides it: planning an invitation, the decide panel's and Ready to send's reads, the send (and so "Send n now"),
the person's own yes to an invitation, putting somebody back after their place ended (by staff, or by their own leave),
and giving a place by hand.
It answers yes for any other intake of the term UNLESS the place's own intake holds that one in its settings'
`heldAlongside`: an admin's ticks on Settings ("People can hold this alongside:"), written on both intakes in one
transaction by `updateIntake` (an admin-only key). Each caller hands in the list from the settings it reads, inside its
transaction where it has one; a caller with no settings to read answers as before.

A PLACE GIVEN BY HAND ("Add somebody" on an intake's People tab, `intakes/byHand/`, `POST …/people/add`, for an admin
and the intake's lead) is the person's own record at the intake with `via: "hand"` and `addedByUid`: no answers, never
sent, and a `result` of a place with no message whose `sentAt` is when it was given (with `groupsBy` while the groups
have not gone out). It is written with the run's row, count and log line by the accept's own hand-over
(`decide/handOver.ts`), and with a group the seat by the one first-placement writer (`courses/firstPlacement.ts`), which
the allocate route calls too; the seat is written untold, and once the groups have gone out "Add and email" stamps it
told (with its group) only after its email went, behind a claimed marker on the record (`addedEmail`, as every email
sent after a commit is), so an email that did not go leaves it for the next publish. A mail call that threw is read
by the tree's one reading of a failed send (`decisionDay/emailState.ts`, `handoverAfter`): one the mail service refused
(a reply code of 400 or more), never reached, or stopped before the message did not go, and is answered as one that
did not go; any other throw may have gone: the staff are told nobody can say whether it went and to tell them
themselves, its marker records it (`threwAt`) and nothing sends it again, and a seat it named the group of is stamped
told with no word of how it went, so the next publish does not tell them a second time and their own page says the
group. The email is built whole before its mail call begins, so a throw while it is built did not go either. Review never lists it (`factsOf`
leaves it out); the places count it, as coming; People reads it as "Coming", nobody asked, marked "Added by hand"; the
Offers view as Not read, Accepted, Accepted; the placing readers hold it as coming (asking no answer), so "Ask N
people" reaches them and the page it links to (`/free`) opens, saving into their own availability record from blank;
the person's own page says email 1's sentences but its last and takes "I can't make it" alone, and their list and Home
say email 1's subject as a sentence, never "News on your application". The course's apply page (`/apply/<term>/<course>`)
says the same while the place holds, whatever the course takes: one card, that sentence and "See your place" to their
own page, decided by one function of how the place was reached (`apply/placeCard.ts`, `applyPageShowsThePlace`): the
same card is read by somebody who accepted an offer (while they are coming and the place has not ended) or accepted
an invitation (until it ends). The page also reads the caller's own learner's seat on the intake's run, by the
session's uid, and asks it as placing does (`placingHoldOf`): a seat they left, were taken off or finished holds
nothing, so the place has gone even where their record still holds it (a finished seat, or a seat left before "Leave
the programme" ended the place on the record as well). No seat yet (not placed in a group) ends nothing. Once a place reached
any of those ways is given back, ended or left with its seat (`placeGoneOf`), a course that is a draft or takes no
applications (closed, not open yet, by invitation, or a closed term) answers as for anybody with no application; one
taking applications answers as before (the card about an application), since the form would refuse their first save
(their record is at its address) and none of the page's other words is true for them. An offer turned down ("I can't
make it") without first being accepted reads the same as one accepted and given back, since the record cannot tell the
two apart (the answer is overwritten). The intake's home never counts it as an
application started. On a course people apply to it never moves the stage (the stage's "has an offer been sent"
counts offers and invitations alone); on a course people join by invitation a place given by hand moves it on to
placing, as an invitation sent does (`placeGiven`, one of the stage's facts, which the tabs read too: Groups is
offered once anybody holds a place). The add refuses anybody already on the course by any door (their record, a seat,
or an accepted row on the run), and the found account's card says what the add will do, from the same function
(`byHand/standing.ts`), and in the add's own sentences for a waiting account whose university email is not confirmed
and for somebody who facilitates a group on the course. Warnings (the places, and the placing board's own size and two-groups
rules) are questions answered with `warningsSeen`, every yes kept for the rest of the dialog; a second place is an
admin's unless held alongside; for anybody but an admin, a person an admin has marked is refused last, inside the add's
transaction, through the decide routes' recorded refusal. "No account? Send them a link to join first" (`POST
…/people/join-link`) emails "Join NAISI" at most once a day for one address and one course, read from the email log;
nothing else is stored. Neither email goes from an intake until somebody has sent themselves its test for that intake,
as it is worded now (`POST …/people/test`, `byHand/emailTest.ts`): the mechanism every intake email is tested by, its
record `intakeSettings.emailTests["added-by-hand"]` and `["join-link"]`; "Add without emailing" needs none.

The head of an intake's applications names the early round once the deadline has passed ("Early round: {n} sent by
{day}. Decisions by {day}." then, only while the intake takes rolling applications by the rule every head asks,
`applicationsStandOf`, "Rolling: {n} since."), for its deciders, from the intake's dates and two counts
(`intakes/review/earlyRound.ts`). Where one person's place and group stand, as the Offers view draws them, are two pure
answers in `decide/offerStands.ts`; the group is "not told yet" until their seat is told, then "Emailed, no answer"
or "Accepted".

**The older catalogue** (`listPublishedCourses`) never draws a run an intake names as a course's run
(`runsNamedByAnIntake`, one read of the per-course terms, failing closed): an offer leaves such a run at Applications
open for the whole term and it has no dates of its own, so the intake speaks for it. A run nobody names, and a combined
form's programme's run, are listed as before. When that read fails, the failing-closed answer is used for that one
request and never kept: the kept read asks with `throwIfUnread` (`readRunsNamedByAnIntake`), so the next request reads
again.

**The emails** (`decide/words.ts`, `src/emails/ApplicationOutcomeEmail.tsx`, `src/lib/email/intakeOutcome.ts`)
are nine kinds, all transactional: accepted, Let's talk (an interview sent the older way), Interview, another
course, invitation, waiting list, not this time, a reversal and a second place. Every sentence comes from
`outcomeLines` and the template writes none of its own. The accepted email is a place offered before the groups
are made: "You're in: [course], [term]", when week 1 starts, the day the group is promised by (in bold), "Please
answer by [day]." when there is one, and two buttons, "Accept my place" and "Decline", each opening the person's
page; it greets them by the first name on their application and is signed off, and it is never drawn without the
day it promises. The Interview and the waiting list greet the person
by the first name on their application, have no button and are signed off; the Interview gives the day and
time in London, the place or the link, the decider's line signed with their first name (as staff are named to
applicants), and "If you can't make it, reply to this email and we'll find another time." The waiting list
says its one sentence, the decider's own words after it, and nothing about places or chances. A reply to
any of them goes to the site's own reply address, the society's inbox, never to a person's address. Six of the
seven older kinds are drawn exactly as before, so their recorded tests stay current; the accepted email's words
changed, so its earlier tests went stale and each intake sends itself the Accepted test again (the fingerprints are pinned in
`tests/intake-waiting-list-and-interview.test.mjs`); the Interview's fingerprint covers its remote form too. Each kind has its own test to yourself per intake (`POST …/decide/test`, `decide/outcomeRecord.ts`),
recorded in `intakeSettings.emailTests.<kind>` with a fingerprint of the wording (`decide/outcomeTest.ts`,
which extends the confirmation test's mechanism), and a send of a kind with no current test is refused. A
decline sends nothing and needs no test. Nothing an applicant typed goes into an email.

**Ready to send** is a tab of the intake for its deciders, outside the one-admin-at-a-time lease like the
review pages. It lists each decided unsent application with "Preview email" (the email as that person
would get it), the tests per kind, and "Send n now", which sends every listed application whose kind is
tested and only those, one transaction each, and answers with counts. On hold and Interviews (each open
interview, with its day and time) are on the same page; an invitation to interview never waits there.

**A second place** is an accept for somebody who already holds a place on another intake of the term (a
sent accept, or an accepted invitation). The lead can decide it; only an admin can send it, with the admin's
own message, pre-filled from a template and edited, which is emailed at that moment as the second-place
kind. A blank message is refused. On Autumn's combined form the same message is now required when a second
place is given, and is emailed then (`intake/secondPlace.ts`); that is the one change to Autumn's side.

A second place can also be an INVITATION, and is an admin's alone wherever the place is taken. A person holds a
place when they have a sent accept they have not given back ("I can't make it" gives it back), or an accepted
invitation (`holdsAPlace`, the one function that says so). An invitation made to somebody who holds a place
elsewhere in the term, directly or by suggesting an invitation-only course, is refused for a lead; an admin must give
their own message, and the invitation record then carries the admin's account id as `secondPlaceByUid`, the one
mark that lets it be accepted beside another place. Only that route writes the mark, and it is read fail-closed
(anything that is not an account id is no mark). Accepting an UNMARKED invitation while another intake of the term
holds a place is refused in a sentence, whichever came first, and writes nothing; the person is told to email the
society. Ready to send shows such a suggestion as a second place, with the same words and the same admin-only press as
an accept that is one.

A booking link on an older "Let's talk" must be `https://`: one stored that is not is never drawn or sent. Its button,
on the person's page and in the email, reads "Book a time on [site]". An interview's Meet link is held to the same
rule when it is typed, and again when it is read.

**A reversal** (`decide/reverse.ts`) is an admin's alone (`canReverseSentDecision`), with a reason, kept in
`reversals[]` by account id, and a message to the person that the admin writes or edits and presses send on:
blank is refused and nothing sends by itself. One transaction returns the decision to unsent, clears the
person's `result` (their page reads the pending sentence again), and for an accept removes the hand-over row
and moves the run's count back. `leaveRun` is not used: it is the leaver's own door and emails them that they
left. A person already in a group of the run is refused, with a sentence to take them off the run first.
Their `reply` is cleared in the same write as their `result`, so an old answer never sits beside the next outcome. A place is given back once: only a row that is still an accepted place from this intake comes down, with its count; a row already gone or moved to another status changes nothing and the answer says so. Reversing a decline takes a reason only and emails nobody, because the person was never told anything. Reversing a suggestion that made an invitation withdraws that invitation in the same transaction when nobody has answered it (its `result` is cleared, so the person's page no longer shows it, and the admin is told), and leaves it, and any place it gave, alone when it was answered, readable or not. A withdrawn invitation can be made again: the new one replaces the old record whole, so nothing of it, its second-place mark above all, carries over.

Ready to send reads every application of the term once to know who already holds a place on another intake
(`placeHolders`): fine at a term's size, and the place to look if a term ever gets large.

**The Pangram check and the Claude read** (`decide/assess.ts`, `…/decide/applications/[uid]/assess`) run
only when an admin presses the button on one application. Neither the intake's lead nor a reviewer is sent
the block (the key is absent), neither runs automatically, and each says when it was last run and by whom.
They use the combined form's clients unchanged; what is sent is the application's answers and the
person's own "why", with no name, address, account id, review, lean or score, and Claude is asked for its
blind first pass alone. The record is kept staff-only on the application's decision record
(`intakeDecisions/{id}.assessment`), so no new collection was needed: the term's destroy and an
account's deletion already find it. A part cannot be run again for two minutes, and a call in flight holds
a claim that is let go on failure.

#### Offers wait for the certificate's rule

An offer of a place on a course that takes its own applications carries that course's certificate rule,
and until each course has certificate settings of its own there is no rule to carry. So, for now, such
offers are HELD on the live site and not on the staging site, where offers must still be tried.

- **Where the setting lives.** One server-only variable, `INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE`, read
  in one function (`src/lib/applications/intakes/offerHold.ts`). `apphosting.yaml` sets it to `"true"`,
  so the live site holds; `apphosting.dev.yaml` sets it to `"false"`, so the staging site does not.
  HELD UNLESS TOLD NOT TO: `"true"` holds, and so does any other value, a missing one included, in a
  production build (`next build`, `next start`); only `"false"` lets offers go there. So a live build
  that never received the value, or received a mistyped one, holds, and says so once in the server's log
  (without the value) the first time it is asked. Outside a production build (`next dev`, the unit
  tests) only `"true"` holds. Every production build that is not the live site says `"false"` itself:
  the staging backend's file, and the servers the two browser runners start (`buildServerEnv` in
  `scripts/e2e/run.mjs`, which the persona battery's server shares, and `siteEnv` in
  `scripts/run-e2e-emulators.mjs`). `tests/intake-offer-hold.test.mjs` reads both hosting files, and walks
  `scripts` and `.github` for anything else that starts a production server.
- **Proving what the live build received.** A value set in a backend's console overrides the file, and
  nothing in the repository can see the console. After a rollout, read the live build's own record of
  each variable it received and where it came from (`config.effectiveEnv`, through the App Hosting API,
  filtered to names and sources): `INTAKE_OFFERS_WAIT_FOR_CERTIFICATE_RULE` should be there from
  `apphosting.yaml` with `"true"` (a plain value, not a secret), and neither backend's console should
  carry a variable of that name.
- **What is held.** Every send of an offer: Send on one application (and Offer and send now), Send on a
  row of Ready to send, "Send n now", and sending a place's email again. AN INVITATION IS HELD TOO,
  because it is accepted on the person's own page and so offers a place: Invite on a course joined by
  invitation (`inviteToIntake`, asked before its plan), the send of a suggestion of such a course (which
  is an invitation), and sending that invitation's email again. Each refuses before anything is
  written, nobody is emailed, and the decider reads: "Offers for this course can’t go out yet. The offer
  carries the certificate’s rule, and that isn’t set for this course. Nothing was sent." Ready to send
  and the decide panel say the same sentence before the press, with Send off (`offersHeld` on Ready to
  send's answer; the row's `blocked` sentence, a place's or an invitation's, and the panel's); a second
  place's "Write the second-place message" is off, a place or an invitation alike.
- **An offer already sent, while held.** Only one sent before the hold can exist (a held press writes
  nothing). A reminder is the offer's email with a line above it, so Remind on it is refused, and so is
  "Remind everyone who hasn't answered" when it reaches anybody about their place (one reaching only
  people about their group goes). Its email is not sent again either. Beside such an offer, whose
  decision WAS sent, the sentence never says "Nothing was sent.": the refusal of a reminder or of sending
  the email again, and the row of Ready to send whose email did not go, say "Offers for this course can’t
  go out yet. The offer carries the certificate’s rule, and that isn’t set for this course."
- **What is not held, on purpose.** Recording a decision without sending it; more time or a withdrawal
  of an offer already sent (one sent on the staging site must stay workable); an interview, a waiting
  list, and a suggestion of a course that takes applications by its form (an Another course email,
  which offers nothing); a reminder about somebody's group, who holds a place already; a place given
  by hand, which is how people the society already knows are added, asks for no answer and is not an
  offer; a test email to the person pressing it; everything on a course of the older combined form.
- **Held offers never go by themselves.** A decision made while offers are held is recorded and waits
  in Ready to send. Nothing sends it later, the lifting of the hold included: it goes only when a decider
  presses Send or "Send n now" again, and every check is asked again then.
- **What lifts it.** The step that gives each course its certificate settings takes out the hold itself
  and the variable from both files together, and puts the real check in its place (a course's offers
  can be sent once its settings are saved). Nothing needs doing by hand on either site.

Somebody who may apply to such a course reads one line instead, "The certificate’s rule comes with your
offer." (`src/lib/applications/intakes/certificateRuleWords.ts`): on the course's page beside the facts
about applying, and on the apply screen, under the lede of the screen it opens on and on Check and send.
Somebody holding a place on such a course is never told the combined form's fixed sentence about what a
certificate needs (`certificateNeedsFor` says nothing for a run an intake names, whatever number is
stored), and the Setup tab, which serves only a combined form's programme, offers no number for it.
A course's own certificate rule, and where each person stands against it, is stored and read as
`docs/courses-ops.md` says ("An intake's certificate rule, underneath").

### Email by stage

A decider of an intake (an admin, or that intake's lead, never anybody else: `canEmailByStage`) writes one
message to everybody in one of five groups and sends it, after testing it on themselves. It is the fourth
view of the intake's Review tab, "Email by stage", drawn by `StageEmails.tsx`. The code is in
`src/lib/applications/intakes/stageEmail/`, the email in `src/lib/email/intakeStageEmail.ts` and the routes
under `/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails` (`GET` for the counts and the
list of what was sent, `POST …/test`, `POST …/send`).

**The five groups** are worked out, never stored, by one function (`groups.ts`, `inGroup`), from what is on
each person's own application and the decision on it, and the counts and the list a send emails are the same
function of the same facts: Started, not sent (only while the intake still takes applications, read live);
Sent, still in review (sent, and nothing sent to the person, not on hold); On hold (sent, with a decision on
hold); Accepted, no reply yet (an accept sent, and the person's `reply` says nothing); Everyone who sent one.
Somebody an admin or lead invited to an invitation-only course, who has applied for nothing, is in none of them.
It fails closed in the direction that matters: an application whose `result` cannot be read counts as told, a
decision that cannot be read puts nobody in review or on hold, a `reply` that cannot be read counts as an
answer given. Nobody is in a group through their own application when they are the one sending, whose account
is gone or whose application carries no address. **The list a send emails is worked out again inside the
send's transaction (`read.ts`, `readPeople`), never the list the page showed.**

**The message** (`message.ts`) is a subject and a body in plain text. Two things are filled in for each
person: `{first name}` (their preferred name from their account, else the first word of their name, never the
request's) and `{link to their application}` (their own `/applications/<termId>/<intakeId>` on the site's
configured address). Any other `{…}` is refused, in a sentence naming it, before a test or a send; a body with
no link is allowed; an empty subject or body is refused; limits are held on the server (150 and 5,000
characters) and nothing is cut to fit. The words are drawn by the house renderer for a person's own words
(escaped paragraphs), so no HTML reaches an email. A subject is one line: runs of white space, line breaks included, become one space when it is read.

**An email to the on-hold group never says so.** The screen says beside that group that they don't know
they're on hold, and the email carries nothing about a stage anywhere: no group, no stage, no decision in the
subject, the body's frame, the notice marker, the receipt's `surface` (`intake-applicants`) or its reference.

**Test, then send.** "Send me a test" sends the message as the first person of the group would get it (their
name and link filled in) to the address on the decider's own session and nowhere else, its subject marked as
a test (kind `application-test`), and only once it was delivered records it on the stage email's record
(`intakeStageEmails/{autoId}`: `termId`, `intakeId`, `group`, `subject`, `body`, `test {byUid, at,
fingerprint}`) in a transaction that asks again who may. The fingerprint is of the subject and body, so
editing a word locks Send until a new test (the screen locks it too, and also when the group changes). A send
(`press.ts`, `pressStageSend`) is one transaction that asks, from the term it read, who may, whether the term
takes writes, whether the test is of exactly these words, who is in the group at that moment, whether it is
over 300 people and the notice lane's caps; it stamps the record (`sentByUid`, `sentAt`, `recipientUids`).

**How "once" is held.** The emails go after the commit, one at a time, each behind a claim on the record
(`claims.<uid>`), the same claimed marker a decision's email uses (`decide/emailMarker.ts`): a claim
succeeds for one caller only, a finished claim (`doneAt`) is never taken again, and one older than any press
can live is taken over. So a second press, a retry and two presses at once email nobody twice for the same
record. A send that threw releases its claim and is a person the record missed. A send whose email DID go
never releases its claim, even if its finish write fails twice: the claim goes stale on its own and the
person is counted as sent. **A sent record only ever goes to its own people**: a second press of "all" is
refused, and "Send to the n it missed" (`only: "missed"`) goes to the people that record planned, who have
no finished claim and are still in the group at that moment, never to anybody who joined the group since. An
address the suppression list (or a copy of the site that may only email its testers) holds back is marked
held and not retried. The record's `sentCount` says how many went. **The test binds the group**: the
fingerprint is of the group, the subject and the body, and a send to a group other than the record's is
refused, on the server as well as on the screen.

**A press that cannot finish in the request says so.** The loop sends one email at a time and stops taking
new people at a time budget of 200 seconds (the route's own limit is 290), answering how many are `left`;
they stay on the record as missed, and the screen says "[m] are left: press “Send to the [m] it missed”". The
screen reads the list again after every press, and a request that got no answer or a server error says
"This may have partly gone. The list below shows what was sent." and never that it failed. Deleting a
recipient's account takes them off the record, so a sent email's "reached" count can drop by one.

**It is a notice**, not a grid send: an applicant has asked us something, and this is the people who run the
intake writing about their own application. It carries the notice marker and the `kind: "notice"` receipt
with `surface: "intake-applicants"`, no unsubscribe, and consults no notification preference
(`tests/notification-classification.test.mjs`). The lane's caps hold here: **three emails an hour per sender
and group, ten a day per group, and at most 300 people in one email**, claimed together before anybody is
emailed and only when somebody will be. A press over any of them is refused whole, in a sentence that says
which, with a `Retry-After`; nothing is sent and the record stays unsent. Reply-to is the site's default.

**What a decider reads.** The `GET` payload is counts, and for each email sent its group, words, the NAME of
whoever sent it (read from their account, "A former member" when it is gone), when, and how many it reached,
was held back or missed. It carries no recipient and no address. Deleting an account takes its uid off every
record's `recipientUids`, `claims`, `sentByUid` and `test.byUid`; destroying a term deletes its records.

### Kept back, access requirements, links, a place that approves, and tests to the shared inbox

Nine decisions on the audit of a per-course term, in one place. None of them changes Autumn's combined form: its
behaviour, its fixtures and its stored shapes are as they were.

**An application sent by an account that is not checked yet is KEPT BACK until an admin lets it through.** An
account still waiting for approval (read from the account in the send's own transaction: every role that is not
member, committee or admin counts as waiting, a record with no role included) whose
university email is absent or not confirmed CAN send. The application is sent and locked like any other, with one
more stored fact, `keptBack: { reason: "unconfirmed-email", email: "none" | "unconfirmed", at }`
(`apply/model.ts`, read fail-closed by `readKeptBack`: anything there that cannot be read counts as kept back, for
the review queue and for nothing else). A send that is kept back stamps NEITHER question lock (a throwaway
account must not freeze a form) and sends NO receipt (the address is unproved). The one function that works out a
stage (`review/stage.ts`) gives it a stage of its own, `kept-back`, which is first in the order and is in no
tile, count, filter, list, batch ("split evenly" never assigns it), queue, email-by-stage group, decision or
"Ready to send" (`isReviewable` in `apply/model.ts` is asked wherever a staff reader or writer used to ask
whether an application was sent). Nobody can open it, a lead and an admin included. The deciders' view of the
Review tab lists these in a block of their own, "Sent, waiting for a check", with the person's name, when they
sent, why ("University email not confirmed" or "No university email") and whether the address has been confirmed
since (read live from the account). A reviewer's payloads have no such key. Only an admin lets one through
(`POST …/review/applications/[uid]/let-through`, `review/letThrough.ts`): one transaction that asks the role from
the term it read and whether the caller's own record is still an admin's, whether the term takes writes, whether
the application is still kept back and whether the account has been turned down in Approvals since (one that has
is in nobody's block and is refused here, in a sentence that says so), clears the mark
(it cannot be put back), records `letThrough: { byUid, at }`, stamps the two question locks as a send does and
refuses, in a sentence that says so, when the questions changed so that the stored answers no longer fit (the answer
carries `noLongerFits: true`, and the admin is then offered "Let it into review anyway": the same route with the body
`{ anyway: true }`, an admin's alone, which lets it through as any other is and records
`letThrough.withAnswersThatDidNotFit`). The usual receipt goes then, once; the mark is cleared in the same transaction, so a second press is refused before
any email. A lead sees the block without the button and a sentence ("An admin lets these through."). The words
applicants read say "We’ll read it once your university email is confirmed and we’ve checked your account" (for an
account with no university address at all, which has nothing to confirm and no button, "We’ll read it once we’ve
checked your account"), and never "held", "flagged", "on hold" or "review queue" (`tests/intake-apply-words.test.mjs`). "Confirm it now" starts the existing emailed-link flow and
asks the landing page to offer the way back: the send route holds `next` to the funnel allowlist
(`src/lib/authReturn.ts`, which gained the one prefix `/applications/`), carries it inside the signed link as `n`
(never stored), and the landing page holds it to the list again before it shows "Back to where you were". A link
with none lands as it always did. The code and the
screens call it "kept back" and "waiting for a check", never a hold: "on hold" is a different thing, a decider's
parking spot.

**A sent application's answers are never dropped.** One function matches a sent per-course application's answers to the
questions as they stand now (`intakes/apply/answerFit.ts`), for the reviewer's and the decider's read of one application
and for the applicant's own read-only page. An answer that no longer fits is SHOWN, marked "Question changed after
sending", as plain text: one under a question that is gone (after its section's questions, or in a last group when its
section is gone: the question's words are not stored, so the marker stands alone), one whose question is still there
but which no longer fits it (another kind, a choice that no longer exists, over the limit), and a question new or newly
required with no answer ("No answer"). "Fits" is the rule a send holds an answer to (`questionProblem`). An application
whose answers all fit has no such key in any payload. The staff search reads what it read before.

**A waiting account adds or corrects its university address.** On the two places the kept-back sentence shows, an account
with no address is given a small form and one with an unconfirmed address a "Use a different address" button. They
post to `POST /api/admissions/applications/me/university-email`, which holds the address to the profile form's own
rules from the server (the same validator, one university address per account, the lock after a bounce, an old stamp
dropped on a change), stores it unconfirmed and sends the confirmation through the send route, so its limits apply. Only
a waiting account whose address is not confirmed may use it. `tests/intake-waiting-address.test.mjs`.

**An account that has not finished joining cannot START an application.** The first save, answer or week of
somebody with no `users` document is refused (`FINISH_JOINING_FIRST`) and nothing is created; the apply page
already sends them to finish joining with a way back (`/register?next=/apply/<term>/<intake>`, held to the
funnel allowlist in `src/lib/authReturn.ts`). Somebody who already has an application is not locked out of it.

**Access requirements, for an admin.** The box is one row per person per term
(`admissionApplicationPrivate/{termId}__{uid}`), as Autumn's is. The per-course term has its own door beside
Autumn's (`intakes/review/accessRequirements.ts`, which Autumn's reader does not share and which does not loosen
it): `POST …/review/applications/[uid]/access-requirements` opens one person's answer for an admin ALONE (the
lead, a reviewer and everybody else are refused before anything is read, in the same words) and records the
opening in the same log with the same fields as Autumn's (`courseAudit`, kind `access-requirements-read`), in
the transaction that reads, for an empty box as for a full one. `GET …/review/access-markers` tells an admin
alone where a person has written something (blank, or only spaces, is none), as "Access requirements", and
when the answer was last changed after the person's earliest sent application of the term, as "Access
requirements · updated after sending, 5 Feb 2027". It says nothing of the content and is not itself an opening.
The time the answer last CHANGED is kept on the row as `accessRequirementsUpdatedAt` by the applicant's own save
(a save that changes nothing keeps the time it had); a row from before it was kept makes no claim. For a lead
and a reviewer there is no key anywhere: the marker is fetched from a route that refuses them, so it is absent
from every payload they get. `tests/applications-d2-zeta-access-requirements-boundary.test.mjs` walks the import
graph and names this door and the marker's route as the only ways in beside Autumn's.

**Link answers.** Every link answer on a per-course application starts `https://`: `linkProblem` in
`apply/answers.ts` refuses `http://` at save and at send in the sentence that already says so, and a stored
answer that does not start so is drawn as plain text with no button (`AnswerLink`'s `httpsOnly`, passed by the
per-course screens; the shared default `answerLinkTarget` is unchanged and still opens `http://`). A link
question can be set to "Google Drive or Docs links only" (`googleOnly`, stored only when on, read as off when
absent or unreadable): the answer is accepted only when it is `https://` and its site is exactly
`drive.google.com` or `docs.google.com`, with no other subdomain, no look-alike, no userinfo and no port (any port
typed, the default one included), held on the server at save and at send. The CV question of the starter questions carries it, as data
(`scripts/data/intake-starter-questions.json`). The reader's Open button opens a new tab with
`rel="noopener noreferrer nofollow"` and names the site before the press ("Open drive.google.com").

**"Send n now" stops in time.** As email by stage does, it takes new applications until the same time budget
(`STAGE_SEND_BUDGET_MS`) is spent, the route sets `maxDuration` as its neighbours do, and the answer says how
many were sent and how many are `left` (a key present only when something was left): "Sent [n]. [m] are left:
press Send again." Those stay ready to send.

**A place approves a waiting account whose university email is confirmed.** When a place is SENT on a per-course
application (an accept, by the course's lead or by an admin), and when an invitation is ACCEPTED, an account that is
still `pending` AND whose university email is confirmed becomes a member (the emailed link is the only check that a
waiting account is at the university, and a place does not stand in for it: an unconfirmed account stays waiting, the
place is sent or the invitation accepted exactly as before, and the sender is told on the screen to approve them from
Approvals once it is), in the same transaction that writes the place or the reply (`intakes/accountApproval.ts`), recorded where
the combined form records it (`users/{uid}`: `role`, `approvedAt`, `approvedBy`, and no `rejectedAt` or
`rejectedBy`). The account's own role is the marker that makes a retry safe: only `pending` is approved, and a
rejected account and an approved one are left exactly as they are. One difference from Autumn, decided by the
owner: the approval may be in the name of the course's LEAD when the lead sent the place (Autumn's
`accounts/approve.ts` allows an admin's name alone, and still does). For an accepted invitation it is in the
name of whoever sent the invitation, while they may still stand behind it (an admin now, or this course's lead
with the standing the lead's appointment needs). The same question is asked of whoever SENDS a place, of their own
record as that transaction read it and not of the session the request began with: somebody who has lost the
standing since approves nobody, and the place still goes.

**Tests may go to the society's shared inbox.** The confirmation test, an outcome email's test and a stage
email's test each take `to`, one of two WORDS, `me` (the default) or `shared`, and never an address
(`intakes/testDestination.ts`): anything else is a 400 before anything is read. The server reads the shared
address from where the site's default reply-to is configured (`EMAIL_DEFAULT_REPLY_TO`); unset, `shared` is
refused in a sentence. A stage email's test to the shared inbox is drawn with a made-up first name ("Alex") in place of the first
person's, and its subject says so. A test to the shared inbox counts as a test exactly as one to yourself does (same
fingerprint, same unlocking), and its record says where it went (`to: "shared"`). `src/lib/email/audience.ts`
is not touched: on a copy of the site that only emails its own testers, a test to the shared inbox is held as any
other address is, nothing is recorded, and the screen says so. The test rule, as it really is: a send is
unlocked when somebody has sent a test of exactly these words for this course; it need not be the person who
then sends.

**The order of a person's courses** stays changeable after a send, with no marker: the order is a preference;
placement is decided by people.

### Applying to facilitate an intake

An intake of a per-course term can take applications to FACILITATE its course, separate from applications to take
it: a person may hold both. Code: `src/lib/courses/facilitating/` (`form.ts`, `formStore.ts`, `application.ts`,
`applicationStore.ts`, `applyPage.ts`, `applyWords.ts`).

**The form** lives on the intake's settings, `intakeSettings/{termId}__{intakeId}.facilitatorForm`:
`{ questions, closesOn, startedFrom, lockedAt }`. The questions are the per-course form's own shape (at most 12; never
the availability grid; never scored). It is written only by `formStore.ts`, by field path, so no other writer of the
settings document meets it, and it is not a section in `questionSets`, which the combined form's readers walk. An
admin or the intake's lead sets it up on the Settings tab ("Applying to facilitate"), through
`GET`/`PUT …/programmes/<intake>/facilitators/form`. While the form has no questions, "Start from {term}'s questions"
(`POST …/facilitators/form/start-from`) copies the facilitating set of an earlier combined form, by text and type: a
short or long answer stays one, a choice keeps its options when they fit, anything else becomes a long answer, and text
over 600 characters is kept up to the limit and the card says so. It never copies over questions already there, and it
copies only from a term the card offers (an earlier combined form with questions for facilitators): any other id is
refused, and nothing is read from it beyond that list. The
combined form's sets are read, never written. The card edits a question's text, type, options and whether it needs an
answer; its help text and word bounds (kept by a copied question, and held to on the server) are shown read only under
it.

**Open** means: a closing day is set (a London civil date), today in London is on or before it, and the form has at
least one question. Nothing else opens it: not the course's own application dates, and not its switch. **The questions
lock** at the first application to facilitate sent (`lockedAt`, stamped in that send's transaction), because answers
are keyed by question id; the closing day still changes after that. A course TAKEN OFF its term, and a term archived
or being destroyed, takes none whatever its form says: the page says the form is closed, a draft and a send are
refused (a course taken off as not open, a term with its own sentence; a sent application still reads back), the form's writes are refused with the sentence every
other Settings write answers, and the card is drawn read only, saying why.

**The address** people apply at is `/applications/<term>/<course>/facilitate`, built from the ids
(`facilitatePath`). Settings shows it with "Copy link". Nothing on the course's own apply page links to it: the team
shares it.

**Who may apply**: a signed-in APPROVED account (a member, committee or an admin: the accounts a facilitator may be)
with a confirmed university email. A waiting account is told "You can apply to facilitate once your account is
approved." A collaborator's session (no member's account, which approval never makes one) reads the house's card for an
account that cannot apply, and its requests are refused "This account cannot apply." A view-as session is shown the
notice and nothing of the member's. A term, an intake or a run that is not there is "There is no application form
here." to everybody, the course application's own words; a draft that did not save says so in the saver's words.

**The record** is `courseFacilitating/{runId}__facapply__{uid}` (construct-only id), one a person a run:
`{ kind: "application", runId, termId, intakeId, uid, startedAt, answers, questions, sentAt, decision: null,
byUid: "", decidedAt: null, toldAt: null, message: "" }`. The person's routes,
`PUT …/intakes/<intake>/facilitate` (the draft, saved as they type by the apply page's own queue) and
`POST …/facilitate/send`, key on the SESSION's uid alone. The record is started by the person's first CHANGE (the
queue's first save), never by a focus or a touch, and "Yes, this is right" under their week waits for that start before
it posts, so a week confirmed on the page always counts. Send is refused until every question is answered as it
asks, a main campus is said, and their usual week has been confirmed SINCE the record was started (their own
`availability/{uid}`, through the free page's part on the same page). After Send the answers read only, with the line
about who reads them. A closed form keeps every draft and every sent application. A run's applications are read by
`readFacilitatorApplicationsOfRun`, which returns the SENT ones only (a draft is the person's own until they send it);
the reader that returns drafts too says so in its name (`readFacilitatorApplicationsOfRunWithDrafts`). Nothing here emails anybody; the
decision and its emails are below, and only the decision's writer writes the decision's fields.

The record goes with the account (`uid`: a draft and a sent application alike; where the account decided somebody
else's, only its `byUid` is cleared) and with the run (`runId`), by the steps that already delete every document of the
collection naming them. The account's deletion also clears who started the form from another term
(`facilitatorForm.startedFrom.byUid`, by that one field path), beside the intake's own `startedFrom.byUid`.
`tests/facilitator-apply.test.mjs` holds all of this, including that only `formStore.ts` writes the form's field, only
`applicationStore.ts` builds the record's id, and no other file takes the record's ref and writes unless it is listed
with why (the decision's writer is).

**Reading one** (`applicationRead.ts`, the one staff reader; `tests/facilitator-decide.test.mjs` walks `src` for it)
is for an admin, the intake's lead and its reviewers, asked of the term before anybody is read; reviewers read every
application to facilitate, batches or none. Everybody else, a combined form's programme, a draft and the caller's own
application (an admin's included) are "Not found". The page is `…/programmes/<intake>/people/facilitate/<uid>`, under
the intake's tabs, server-rendered through the reader that `GET …/facilitators/applications/<uid>` answers from. It
shows "About them": what they study and when they graduate as their account holds it; "Done this course", which is
"Yes" when the finished record (`finishedForMember`) says they finished a learner's place on another run of the same
course; and, for an admin and every standing lead alone, their main campus and their usual week in words, both from
their own `availability/{uid}`, and which of the run's groups that still meet they can make, by the placing board's
rule (`placingFit` through `placeable`), "No group yet" with none. A reviewer is handed none of those three, in the
page or in the route's answer, and the reader makes neither the read of their week nor the read of the run's groups
for a reviewer. Then "Their answers", the questions as they read when it was sent beside each answer, and "{n} of {m}
to decide" with Next, walking the undecided by when they were sent. No address is shown. The intake's Facilitators
view lists every sent application ("Applications to facilitate") with a way to read it, for its admin and lead.

**Deciding one** is an admin's or a lead's of the intake, its lead or a co-lead who stands, each through the one
access these routes build (`intakeAccessOf`, `src/lib/courses/facilitating/intakeAccess.ts`); a reviewer's press is
"Not found":
`POST …/facilitators/applications/<uid>/decide` with `{ decision: "facilitator" | "co-facilitator" | "no", note,
answerBy, anyway }`, view-as refused first. The panel's choices are one list (`DECISION_CHOICES` in `decideWords.ts`). Refused, writing nothing: a course
taken off its term or a term that takes no writes (the house's sentences); then, in one transaction, who may again,
THE RECORD FIRST (there and sent, else "Not found" whatever the account; not decided already, as a decision is final),
and only then the account as that transaction reads it, so the address used is the one it saw: nobody whose standing
on the run holds, an account no longer approved or with no address, the site's own address missing for the email's
button, and a decision whose email has not been tested for this intake as it is worded now ("Send a test to yourself"
on the panel, `POST …/facilitators/applications/test`, recorded at
`intakeSettings.emailTests["facilitator-application-yes"]` and `["facilitator-application-no"]`). The transaction
writes `decision`, `byUid`, `decidedAt` and `message` (the note to the person for No, at
most 1,000 characters; "" for Facilitator), and for Facilitator the person's standing (`writeStandingIn`, `how:
"application"`). After the commit the one email to the person goes, transactional, under the claim below: "You're
facilitating {course}" with a button to their Home, or "Your application to facilitate {course}" with the note as a
paragraph. `toldAt` is written when it went. The decider's account going clears `byUid` and keeps the decision.

**An email that did not go** is said from the record on every later read, to every reader of the page: under
"Decided: …", "The email to {first} didn’t go.", and "Email didn’t go" on its row of the list. An admin or a lead of
the intake (never a reviewer) is offered "Send the email again" there (`POST …/facilitators/applications/<uid>/resend`,
no body, view-as refused first, the same gate and refusals as the decision, the account read inside its transaction):
THE SAME email for the decision on the record, with the note on the record, to the account's address as that
transaction read it. For a No it is refused, "{Name} is already a facilitator on this course.", when the person has
since been made a facilitator by hand (their standing read inside the same transaction), and the page offers no press.
Both sends go under one claim on the record, `sending: { byUid, since }`, taken inside a transaction before anything is
sent (the decision takes it in its own write) and cleared when the email went or did not, so two presses, two tabs or
a retry send ONE email. While a claim stands the page says "That email is being sent now." and offers no press; one
older than ten minutes was left by a send that never finished and is taken again. The presser's account going lets go
a claim they held.

**A send nobody can vouch for**: a mail call that threw, unless its error shows the message was never handed over (a
connection cut after the message went, a reply that never came, a fault inside the send the site cannot place), leaves
a stamp beside the claim, `emailThrewAt` (when, and nothing else). While it stands every reader of the page reads "Nobody can say whether the email to {first} went." in place of
"…didn’t go.", however long after, and the row says "Email may not have gone". "Send the email again" is still offered
to an admin or a lead under it: their informed choice, since it may reach the person twice. A clean failure (the sender
answers that it did not send: held, suppressed, refused) leaves no stamp and says "didn’t go"; one after a send that
threw keeps the stamp, since the earlier one may have reached them. A send of it that goes clears the stamp.

A second copy can reach the person in three rare ways, each after a send whose outcome nobody saw: a press after a send
nobody can vouch for (the page says so first); a press after ten minutes when a request died after the provider
accepted the message and before `toldAt` was written; and a press after ten minutes when both attempts to settle a
send failed, after a good send or after one that threw.

**Somebody who already facilitates the course** (a standing on the run that has not ended, added by hand before or
after they applied) has an application that is not to decide, worked out at each read from the standing with nothing
written: to an admin and the lead its row says "Already a facilitator" in place of "To decide", it is left out of
"{n} of {m} to decide" and Next never walks to it, and its page says "{Name} is already a facilitator on this course."
where the panel would be, with no choices; the decision's route refuses both choices. Their own page stops promising
an email. A reviewer, who is shown no standing anywhere, reads it as before. Nothing ends a standing today; were one
ended, the same rule would make the application to decide again. The person reads the decision only in the email: their own page stops saying "we'll
email you when it's decided" once it is decided, or once nobody can decide it (the course taken off its term, a term
that takes no writes).

**Co-facilitator, the third outcome, is an offer the person answers.** "Offer {Name} co-facilitator and email them",
for an admin or a lead of the intake, takes a day to answer by (tomorrow or later in London) and writes the decision
with it (`answerBy`; `answer` and `answeredAt` null) and nothing else: no place and no standing. Where the person
stands on the intake is one answer (`placeOnIntake`, `src/lib/courses/facilitating/coFacilitatorPlace.ts`), asked by
the panel's line, the writer and the person's answer alike: somebody who holds a place there ("{Name} already holds a
place on the course.") or who has no record there ("{Name} takes 1 of the {n} places left on the course.", from the
places count, less the places the open offers to co-facilitate hold) may be offered it; an application to the course
not decided or not sent, an offer of a place waiting for an answer, and a place that ended are each refused in their
own sentence, writing nothing. For somebody with no place, past the places set asks the house's question ("That’s N
offers for M places. Send anyway?", answered with `anyway: true`), never a refusal, counting each open offer to
co-facilitate whose answer will give a place as a place held (never one whose answer could only be refused: below),
read in the decision's transaction (a course's own count of its places is not changed by them); a second place in the term is an admin's to offer, and an admin's offer that is
one is marked so on the record (`offeredAsSecondPlace`); and whether an admin decides about this person is asked last,
as the add by hand asks it: a lead's offer to somebody an admin has marked is refused with "Talk to an admin first",
an admin's never is, and the application's page draws no marker. Its email, "An offer for {course}", goes under the same
claim as the other two, with the day and two buttons that both open the person's own page of the application. Once
they answered, nothing of it is sent again and its email is no longer spoken of.

**The answer** is the person's alone, on that page (`POST …/intakes/<course>/facilitate/answer` with `{ answer:
"yes" | "participant" }`, through the applicant lane's gate, view-as refused first), ONE transaction: the answer and
its time on the application, once (a second is told "You’ve answered this offer."); for somebody with no place, either
answer, an ordinary place written by the one writer of a place given by hand (`src/lib/applications/intakes/byHand/place.ts`,
which "Add somebody" calls too): `via: "hand"`, `addedByUid` the offer's maker, no group, no email of the add's; and
for yes, a standing with `role: "co-facilitator"`, `how: "application"`, `byUid` the offer's maker, unless one holds.
Somebody who holds a place already gets the standing alone (yes) or nothing but the answer (participant). Then one
email, transactional, with the owner's sentence for the answer ("You’re co-facilitating {course}" or "Your place on
{course}"), which the page then says from the record. Refused, writing nothing: no offer of theirs ("There is no
offer here."), a course no longer on the site, what they held when offered changed since (their page then draws the
offer with no buttons and that sentence), a place the hand-over cannot give ("We could not record that. Try again in a
moment."), and a place that would be a second place in the term beside one they hold on another course, unless an
admin made the offer as one (the invitation's sentence, naming that course). The answer's own question of that second
place (`placeHeldElsewhere`, `secondPlaceNoAdminGave` in `coFacilitatorAnswer.ts`) is asked by the two readers of an
open offer too: the person's page draws such an offer with no buttons and that sentence, and the places line and the
places question count it as holding no place. An answer after the day is taken: nothing lapses. To an admin and the intake's leads the decided card then says "Said yes, {day}" or "Chose to
take part as a participant, {day}"; a reviewer reads the decision alone.

## What deletes what

| When | What goes | What stays |
| --- | --- | --- |
| A form is destroyed | The form, its question sets, every application with the access-requirements row, the decision document and the assessment beside it, every review, every decision document, and the log lines about the form's decisions | Each applicant's member record, the delivery log, the download log, the course runs, and on those runs the rows a hand-over wrote |
| An account is deleted | Each of its applications with the access-requirements row, the decision document and the assessment beside it, the reviews about it, the reviews it wrote, and its name wherever a round carries it: the reviewer list, the final decider, and the lead and reviewers of each programme | Its member record, the log lines |
| A course run is destroyed | Nothing on a form. The run's own rows go with it, the ones a hand-over wrote included | The form, with any programme whose `runId` named that run |
| A per-course term is destroyed | The term and its question sets, by the round destroy, and every document of the term's in its own collections: each intake's side document, every application with the decision at its id, the reviews, the stage emails and the rankings | The course runs, each person's saved answers and week, and the courses' testimonials |
| An account is deleted (a per-course term) | Its applications to intakes with the decision at each id, the reviews about it and by it, its saved answers, its rankings and its week, and its name on every intake's review batches and on every email sent to a stage (as a person it was sent to, and as the person who sent or tested it) | Nobody else's documents. A decider's own account id stays on other people's decisions after their account is deleted (`decidedByUid`, `sentByUid`, `sent[].byUid`, `reversals[].byUid`, the assessment's `byUid` and an invitation's `invitedByUid`), as the combined form keeps the ids of those who acted on it: an id only, drawn as "Somebody with no name set" |
| A course is destroyed | Nothing on a form | The form, with any programme whose `courseId` named that course |

- **A form is destroyed through the round destroy**
  (`src/lib/admissions/destroy.ts`), the one older action a form shares. It
  writes the member record for every applicant before it deletes anything, and
  refuses outright if one cannot be written.
- **A per-course term is held by its intakes.** Its round's `status` stays
  "draft", so the destroy asks its intakes instead (`destroyBlockersFor` in
  `destroy.ts`): an intake whose applications are switched open holds it,
  past its deadline too, and so does any application that has been sent or
  carries a result (an invitation, accepted or not, counts as sent),
  because nothing writes a member record for an intake's applicant yet. A
  term holding only applications nobody sent can be destroyed, and its
  intakes' runs are left as a form's programmes leave theirs, so no run that
  holds anybody goes with it. The destroy dialog's manifest asks the same
  `destroyBlockersFor`, so the dialog and the press say the same thing.
- **Whatever deletes an application deletes the decision at its id in the same
  batch.** A decision is a judgement about a named applicant, and it never
  outlives the application it is about.
  `tests/application-decision-lifetime.test.mjs` lists every file that could
  delete an application and holds each to it. An applicant never deletes their
  own application: withdrawing is a status.
- **The destroy finds decisions two ways**: by the round they name, and at each
  application's id in that application's batch. A decision document still
  carries `roundId` and `uid`, because the staff screens list by them.
- **A log line about a decision carries `roundId`**, the form's id, and
  `runId: ""`. The destroy finds the lines by `roundId`, and one written
  without it is never found again.
- **Deleting an account takes its name off every programme that names it**, and
  out of the round's `reviewerUids` in the same update, so the two lists never
  disagree about somebody who has gone.
- **A programme's `runId` can name a run that has since been destroyed.** The
  run destroy writes no round. Whatever reads a programme's `runId` treats a
  run that is not there as no run.
- **A row a hand-over wrote belongs to the run, not to the form.** It is
  deleted with the run, or with its person's account, by the course
  system's own cascades, which delete a run's rows and an account's rows
  wherever they came from. Destroying a form removes no row and takes
  nobody off a run. What a row holds then is a name, that its person has a
  place, and the two ids in `fromForm`, which lead nowhere once the form
  has gone. Nothing a person wrote on the form was ever on it.
- **A programme's `courseId` can name a course that has since been
  destroyed**, for the same reason: the course destroy writes no round. The
  Settings tab shows such a tie as a course that is no longer on the site,
  and no public page can be offered the form through it, because there is no
  page.
- **An application's earlier versions go with the application.** They are
  fields of its own document, so every delete above takes them in the same
  write, and nothing else holds a copy.
- **So does the assessment at its id** (`admissionAssessments`), in the same
  batch, for the same reason as the decision: it is a reading of the
  application and of the reviews about it, and worth nothing without them.
- **So does a freed place offered on it** (`freedPlace` and its
  `invitation`), and the record of a freed-place test goes with the form
  (`freedPlaceTests`). Neither has a collection of its own.

## Claude and Pangram

An admin can ask two outside services about an application, as a second
reader beside the decision: Claude (Anthropic's API) writes a read of it, and
Pangram, an AI-writing detector, checks its longer answers. Both are named in
the privacy policy as processors. Neither decides anything, and nothing either
says reaches the applicant, with exceptions an admin controls: the personal
note in an invitation, the note in a "Your group" email to somebody placed
outside the times they gave, and the sentence that makes the case to somebody
who did not offer to facilitate. Claude may draft each, and only words a
person saved or sent go out (below).

- **An admin's alone.** The routes refuse everybody else before anything is
  read (`src/lib/applications/assessment/run.ts`). A lead scores blind first
  and the read draws every reviewer together, so it is never shown to one.
- **Asked for, never automatic.** Opening an application reads what is already
  stored and sends nothing. The review screen's button, "Assess the rest" on a
  programme's list, or "Read everyone" on Plan the intake, sends.
- **One read per application, in two passes**
  (`assessment/claudeRead.ts`). Claude reads the application blind first,
  with nothing the committee scored or wrote, then again with its own first
  view and the committee's scores and comments. The read is of the whole
  application, with a lean and a fit for every programme the person ranked,
  so it is made once and every programme's screens read their part of it
  through `assessment/stored.ts`. The blind view is kept beside it.
- **What is sent is built from the admin's own review payload**
  (`assessment/input.ts`), so the fences above hold by construction: the
  access-requirements answer and the SU membership answer are in no review
  payload. On top of that it takes out the applicant's name, addresses and
  account id, letters the reviewers ("Reviewer A") instead of naming them,
  and leaves out availability. Words an applicant typed are sent as typed.
- **Pangram sees only answers of 50 words or more** (`PANGRAM_MIN_WORDS`),
  joined into one text and sent once per application, because Pangram
  charges by the request as well as by the word. Each answer's reading is
  made from the stretches (`windows`) of that check that cover it
  (`readingsForParts` in `src/lib/ai/pangram.ts`). On a sentence or two a detector's verdict is close
  to a guess, and a wrong flag on a student is an accusation. A flag reads
  "worth a look", never a verdict. Claude is told not to judge whether
  anything was written with AI, and not to mark anybody down for their
  English.
- **What is kept.** `admissionAssessments` holds Claude's read (`read`) and
  Pangram's check, with the letters and the ACCOUNTS they stood for, never
  a reviewer's name: the names are put back on the way to the screen. A read
  carries a hash of what was sent, and is shown as out of date once the
  answers or the reviews change. It goes with its application (see What
  deletes what) and is never copied to a member record.
- **Across a programme.** On a programme's list an admin can ask Claude to
  compare the applications it has read (a shortlist up to the places, the
  borderline, the clear no's, who is worth a second look, who would suit
  another programme) or ask one question about them
  (`assessment/programmeInput.ts`, `assessment/overview.ts`). It is made from
  the stored reads, never the applications, with applicants numbered in
  account-id order and reviewers lettered once across the programme. A name
  an admin types into a question is swapped for its label before it is
  sent. Neither answer is stored.
- **People in groups, shown as Columns or Rings.** The Groups tab's first
  view draws the run's allocation board one of two ways, chosen in the
  toolbar ("Show as Columns / Rings") and KEPT IN THE ADDRESS AND NOWHERE
  ELSE: `?show=rings` is Rings, anything else, no choice included, is
  Columns (`boardShowOf` in `src/features/applications/groups/boardShow.ts`).
  No key in the browser's storage, no cookie and no stored field remembers
  it; a reload and a shared link keep it, and the tab's row of views and
  Publish's way back carry it on (`withShow`). RINGS IS THE SAME BOARD drawn
  as Circles drew it, for an admin and the programme's lead alike
  (`RingsBoard.tsx`): To place as a row of names (somebody invited among
  them), each group a ring with its name, how full it is and its time in the
  middle and its people round the edge, the same toolbar, counts, panel,
  moves (the middle of a ring is the card's own move) and Publish, and
  Circles' legend under it. EVERY MARK ABOUT SOMEBODY'S TIME on Rings (the
  red tag, "didn’t mark this time as free on their application", "(can’t
  make it)") comes from the person's panel's one gated read alone
  (`ringsOf` in `ringsModel.ts`, over `GET .../programmes/[programmeId]/panel`,
  which is made at once on Rings): a person whose application the reader may
  not read is drawn by name and nothing else. Pangram's "!" and the legend's
  words about Claude and Pangram are an admin's; the lead's legend leaves
  them out. Circles' old address (`(tabs)/groups/circles`) forwards an admin
  and the programme's lead to `groups?show=rings`, tells a reviewer the tab
  is the lead's and an admin's, and draws "there is no programme here" for
  anybody else; the row of views no longer offers Circles.
- **Arranging groups: Circles' arranging.** On People in groups shown as
  Rings, an admin's "Suggest groups" reads the run's groups through the
  `circles` GET and asks for a suggestion without Claude, then draws Circles'
  own arranging in place of the rings until "Back to the rings" (an admin's
  alone: it shows marked weeks and Claude's reads;
  `src/features/applications/circles/`). The lead is offered none of it, as
  before. IT OPENS ON THE RUN'S GROUPS AS THEY ARE
  (`arrange/circles.ts`, read again through the `circles` GET after every
  change, which writes nothing and asks Claude nothing): one ring per live
  group with the people in it now and its facilitators, "Not in a group" for
  everybody on the run's list in none, a line naming anybody who holds a
  place but is not on that list yet (pointing to Settings' hand-over), and,
  once the run has been published, "Not told yet" on anybody Publish has not
  told their group. THE PEOPLE ARE THE RUN'S OWN LIST, as the allocate route
  places them (`arrange/load.ts`): accepted, holding a place (or sitting in a
  group), seat not left. EVERY CHANGE ON THE LIVE RINGS SAVES STRAIGHT AWAY
  through the site's own routes, then reads again: a move is one placement to
  the allocate route; somebody who offered is made a facilitator, or anybody
  taken off a group's facilitators, through
  the group's facilitators route (somebody who did not offer is asked first,
  from Facilitators); a group is added, or an untold group given a time,
  through the programme's groups routes. A refusal is said in the board's own
  words (`notMovedWords`), never a code. Somebody who facilitates a group is
  never moved: their panel says to change who facilitates it first. The
  Times view keeps its heatmap, Best times and Your groups, with a link to
  People in groups shown as Rings where the rings were. SUGGESTIONS ARE A PREVIEW over the rings
  ("Suggest groups", or "Suggest with Claude"), up to five options, worked
  out from when each person said they are free (`arrange/plan.ts`):
  EVERYBODY ALREADY PLACED STAYS WHERE THEY ARE, told or not, and every
  appointed facilitator in the group they facilitate, unless the admin ticks
  "Start again", which lets the placed and untold move and still never the
  told or a facilitator; the run's groups first, more only when needed; THE
  PEOPLE WHO OFFERED TO FACILITATE ARE SEATED FIRST, each to a group without
  one where they can be, and a group the plan gives a time meets at a time
  one of them can make where there is one; then the most constrained, then
  the groups evened out. SOMEBODY WHO MARKED
  UNDER FOUR HOURS IN THE WEEK (`handover/paintedWeek.ts`, `minimal`) is read
  "from then on": on each day they marked anything, free from their first
  marked time until the grid closes, on every screen (the board, the People
  tab, the times picture, an arrangement). They never choose when groups meet
  (the times picture leaves them out of its counts and says how many), they
  are seated after everybody who marked a real week, and one who still fits
  no group goes to the nearest group with room (after their time on a day
  they marked, then after it on another day, then before it), flagged "near
  their time, not in it". Somebody who marked a real week that fits no group
  is still left for a person. SEVERAL OPTIONS (`arrange/options.ts`): every
  combination of the best start times for the groups that need one, and for
  any group of the run nobody stays in (a group somebody stays in, one with a
  facilitator, and one Publish has told anybody the time of keep their time;
  the run's groups at their own times is always among the first five), at
  the programme's group size and one smaller, each evened out so every group
  has somebody who offered to facilitate and the strongest are spread (no
  group holds two while another has none), never moving anybody who stays
  put; compared by how many are seated, how few only near their time, how
  many groups have a facilitator, how even they are. A group that has
  facilitators on the run already is drawn with their names, and the site
  picks no other for it. Claude is then told the people and the options by number and label
  (`arrange/advice.ts`): which of each option's groups a person can make
  (never their week), whether they offered, why somebody stays where they
  are, and its own earlier read (lean,
  summary, strengths, concerns, how many answers it found thin), never what
  Pangram found. It rates each possible facilitator (the committee wants
  people who might help run the society one day: values and engagement, not
  only fit; thin answers count against), ranks up to five options with pros
  and cons, gives a reason for every group, and picks one lead facilitator
  per group, with a second who offered beside a lead who did not. Only what
  fits is kept: a move within its option to a group the person can make,
  with room, never of somebody who stays put; a lead in the group they lead,
  leading one; a missing back-up or lead filled by the site's best guess who
  offered. The preview draws over the rings what would change: who moves in,
  new groups, new times and new facilitators; moving somebody in it changes
  the preview only. APPLY N CHANGES (`arrange/changes.ts`) lists every change
  in plain words before the press and sends only the differences, in order:
  new groups and times, then the places in one request to the allocate route
  (out of a group first, then between groups, then into one), then the
  facilitators who offered; somebody who did not offer is listed to ask, never
  sent. A new group an earlier press made (its name at the same time) is
  recognised, not made again. On any refusal it stops, reads the groups
  again and says per person what saved and what did not; pressing Apply
  again sends what is left. Nobody is emailed until Publish. BEFORE DECISION
  DAY a suggestion is a preview of the people the decisions as they stand
  place on the programme, with the admin's own application left out
  (`loadPreviewArranging`), and there is nothing to Apply. SESSION LENGTH: counted at the length
  picked on Circles, which starts as the Times view's own: the run's
  groups' length, else the programme's usual one (`usualLength` in
  `handover/times.ts`: a fellowship two hours, an incubator four, both in
  person). A group an arrangement adds is always named
  (`newGroupName`, and `freeGroupName` on the screen). ASK CLAUDE: under the rings an admin can ask about the
  groups on the screen, the run as it is or the preview, changes included
  (`askAboutArrangement`). Claude is
  told the same people lines, which of the screen's groups each person can
  make, and, for every programme on the form read as its own Times view reads
  it, how many people can make each start time for a session of that length
  (counts only, never who), so it can answer about joint sessions between
  programmes. Names typed into a question, and in the conversation the screen
  sends back (its last six turns), are swapped for labels first. Moves it
  suggests are kept only to a group on the screen the person can make, with
  room, never of somebody told or facilitating, and the screen previews them
  on one press, never saving them. Nothing is stored. LOOSE ENDS ARE THE
  ADMIN'S: clicking anybody, in a ring or in "Not in a group", draws their
  week (`WeekChart.tsx`: each stretch they marked, the "from then on" reading
  for somebody who marked little, every group's session as a bar, green where
  they can make all of it, red where not) and lists the groups with how much
  of each falls in their time, each with Move here. "Add a group" makes
  another group at any day and time, saying how many of the people left out,
  and of everybody, can make it; a person's panel offers a new group at a
  time they marked, with them in it; a group a preview adds can be removed.
  Who can make a group the page adds is worked out on the page from the
  stretches marked, by the same reading as the site's own. The stretches
  reach the admin's page only (`markedRanges` in
  `src/lib/admissions/availability.ts`); Claude is told only which groups a
  person can make. Where three or more who marked a real week are left out of
  an option, the options include it with one or two more groups at the times
  most of them can make. `tests/applications-arrange-plan.test.mjs`,
  `tests/applications-arrange-advice.test.mjs`,
  `tests/applications-arrange-options.test.mjs`,
  `tests/applications-arrange-changes.test.mjs` and
  `tests/applications-circles.test.mjs` run it.
- **A suggestion for the programme's lead, without Claude.** The
  arrangement route (`POST .../programmes/[programmeId]/arrangement`)
  answers the programme's lead as well as an admin once decisions have gone
  out, with `askClaude: false`. Asking Claude (`askClaude: true`) and a
  question about the arrangement (`ask`) stay an admin's, refused for
  anybody else before anything is read, whatever else the request says; the
  preview before decision day stays an admin's too. For the lead the
  suggestion is worked out only from what the lead may have
  (`loadArranging` in `arrange/load.ts`): the run's rows the board serves
  them (`rowIsServedTo`, with the lead's standing from `runStaffingOf`), and
  of each person's application only what `canReadApplication` lets the lead
  read. Somebody whose application the lead may not read is arranged as
  somebody who has not said when they are free, with no offer to facilitate
  and the name on the run's own row, so nothing in the answer (who can make
  each group, who is near their time, the times picture) is worked out from
  their week. Claude's and Pangram's earlier reads are never read for a lead,
  Claude is never called, and the answer says Claude was not asked. It reads
  the form, the run, its groups and seats, the form's sent applications,
  decisions and question sets, and writes nothing.
  `tests/course-hub-suggest-for-the-lead.test.mjs` runs it as every reader.
  ON THE BOARD "Suggest groups" is on Columns and on Rings: for an admin at
  any time (before decisions go out it opens the preview, an admin's alone),
  and for the programme's lead once decisions have gone out. It opens Circles' arranging in
  place of the board until "Back to the columns" or "Back to the rings",
  and showing the board the other way closes it. An admin's reads the
  groups through the `circles` GET, unchanged; the lead's through its own
  `GET .../programmes/[programmeId]/arranging` (`loadLeadArranging` in
  `arrange/circles.ts`, an admin or the programme's lead, a view-as session
  refused, after decision day only, and never for a run being destroyed),
  built through the same filtered `loadArranging`, with no read from Claude
  or Pangram, so the screen offers nothing that asks Claude. Somebody whose application the lead may not read is marked
  `unread`: no chart, no offer, no "Open their application", no red tag and
  "Only admins see when they’re free." The lead's screen (`forLead` on
  `Circles` and its person panel) draws the admin's words without Claude,
  Pangram or the Settings link, and no Suggest with Claude or Ask Claude.
  Apply is the admin's, through the same routes with the same refusals, in
  the same states (decisions out, the run named, a suggestion that is not a
  preview, before and after Publish alike), and emails nobody; Publish stays
  an admin's. `tests/course-hub-lead-arranging.test.mjs` runs it.
- **The whole term at once.** Plan the intake
  (`/admin/admissions/forms/[roundId]/intake`, admin only, before decision
  day) drafts who goes where across every programme: applicant-proposing
  deferred acceptance (`intake/match.ts`), each programme preferring its
  lead's acceptances, then Claude's leans, then the committee's scores, never
  past its places and never overruling a lead's Decline. Claude is then told
  the term by number (`intake/advice.ts`) and suggests changes, a facilitator
  shortlist from those who offered, and people who did NOT offer but should
  be asked; only what fits the rankings, the declines and the places is kept.
  Nothing is written. Apply makes each person's decisions through the
  decision route (`decisionsFor`: pool everything still undecided above the
  plan's programme as a better fit, then accept it), and nobody is emailed
  until decision day. APPLY ONLY FILLS IN DECISIONS NOBODY HAS MADE: a lead's
  or an admin's Accept, Pool or Decline is never changed. A plan that could
  only be carried out by undoing one leaves that person for a person, saying
  whose decision it is, and Claude's suggestions that would do so are dropped
  with that reason. `tests/applications-intake-plan.test.mjs` also sends
  Apply's decisions through the real decision route.
- **One placement per person** (`intake/placement.ts`). A placement is where
  somebody goes this term: one programme they ranked, or no place. It is not
  stored; it is what the per-programme decisions say through the one-place
  rule, so every other screen agrees with it. The Placement box beside each
  application (whichever programme it is opened from) and the Placements
  list on Plan the intake are the same box, read from one route
  (`applications/[uid]/placement`). It shows each choice with its decision
  and who made it, where they stand now, and the plan's suggestion. An
  admin's pick writes the decisions that make it so, through the decision
  route's own writer, as the admin, and may change decisions already made
  (the box says whose first). The one button (`intake/fill`) places only
  people nobody has placed and never changes a decision already made.
  Claude's suggestion for each person is kept on their assessment document
  (`suggestion`), so it shows after a reload, and Clear all reads clears it. Clear all reads deletes every `admissionAssessments` document
  on the form (`assessment/clear.ts`).
- **A personal note with an invitation** (`decisionDay/inviteNote.ts`,
  `decisionDay/pool.ts#setInviteNote`, privacy v11). On Pooled applicants,
  under each person with an invitation picked, an admin can save a few
  sentences on why that programme suits them. The note is kept on the
  invitation itself (`PooledOutcome.note`, on the decision document, so no
  browser reads it), goes under the invitation email's first paragraph on
  decision day and in its daily reminder (`inviteNoteFor`), and nowhere
  else. Claude can draft it ("Draft with Claude", or "Draft notes with
  Claude" for everybody invited without one, one at a time): it is sent the
  application ALONE, exactly as its blind first pass is
  (`assessment/run.ts#applicationAlone`), with the programmes' names and
  descriptions, and never the committee's scores or comments, because the
  note is written to the applicant. The draft is kept beside Claude's read
  (`inviteDraft` on the assessment document, `decisionDay/inviteDraft.ts`),
  where nothing that emails reads it, and is shown only for the invitation
  it was drafted for. ONLY AN ADMIN'S SAVE PUTS WORDS IN AN EMAIL, as theirs.
  Picking another programme, or no offer, drops the note with the old pick;
  nothing changes once the term is sent; the audit row says a note was saved
  and never what it says. `tests/applications-invite-notes.test.mjs` runs
  both routes, the words and the send's own composer.
- **The sentence that makes the case** (`courses/facilitatorAsks/caseDraft.ts`,
  `POST .../programmes/[programmeId]/facilitators/case/draft`, privacy v12).
  Asking somebody who did not offer to facilitate carries a sentence of the
  admin's on why them; "Draft with Claude" beside the box asks Claude for
  it. Admins only, as making the case is, and only for somebody who holds a
  place on the programme and did not offer. Claude is sent the application
  ALONE (`applicationAlone`) and the programme's description: never a name
  or address, never when they said they are free, never a group or its time,
  because the email states when from records. NOTHING IS STORED: the draft
  comes back to the admin's box, and only what is in the box when Ask is
  pressed is sent. Beside any ask, an admin (never the lead) sees a chart of
  the person's marked week against each group's session.
  `tests/course-hub-facilitator-case-draft.test.mjs` holds who may, what
  Claude is sent and that nothing is kept.
- **Inside one request.** The backend stops a request at 300 seconds (it was
  60 until the comparison needed more). A read is given 150 seconds, a
  comparison 240, and no call is retried. The two parts of a read are
  separate requests, and a programme's worth of reads is walked by the
  browser two at a time.
- **The keys** are `ANTHROPIC_API_KEY` and `PANGRAM_API_KEY`, secrets in each
  project's own Secret Manager, `RUNTIME` only in `apphosting.yaml`. A site
  with no key says so and sends nothing. Each project's key lives in its own
  workspace on the Claude Platform, with its own monthly spend limit.

Claude and Pangram on COURSEWORK, and the notes the team keeps about a
person (privacy v13 and v15), are built the same way and described in
`docs/courses-ops.md`, "Claude and Pangram on coursework, and the notes the
team keeps". Beside an application an admin sees only the notes written after
its person agreed to v13.

`tests/applications-assessment.test.mjs` runs the routes: who is refused,
that no name is sent or stored, that a changed review puts a read out of date,
that Pangram is sent only the long answers, in one request, and that a
comparison or a question sends labels, never names, and stores nothing.
`tests/applications-intake-plan.test.mjs` runs Plan the intake and Clear all
reads, and `tests/applications-intake-match.test.mjs` the draft.

## The modules

All in `src/lib/applications/`.

| Module | What it is | Runs |
| --- | --- | --- |
| `model.ts` | Types, limits, `questionKey()`, `applicationId()` | anywhere |
| `keys.ts` | What an id is, and `own()`, the one way a map is read by one | anywhere |
| `normalise.ts` | Reads stored documents into the model's shapes. Never throws. | anywhere |
| `sections.ts` | Which steps and question sets one person sees, and in what order | anywhere |
| `validate.ts` | What stops a send; what a good answer to each type of question is; what is copied into `sent`; word counts | anywhere |
| `versions/kept.ts` | What a send keeps of the application it replaces: what counts as a change, the cap, how the versions are read | anywhere |
| `scoring.ts` | Scored questions, section scores, first-review blindness | anywhere |
| `decisions.ts` | Placement, outcomes, who is in the term, who holds a place, tallies, readiness, recommendations | anywhere |
| `words.ts` | Labels, ordinals, how a set its author named is called, the words applicants never see | anywhere |
| `linkedText.ts` | Which parts of an author's line are links: `linkedParts()`, and the sentence the editor shows about it | anywhere |
| `access.ts` | Staff predicates | server |
| `roles.ts` | `setProgrammeRoles`, the one writer of leads and reviewers | server |
| `repo.ts` | The form, its sets, the caller's own application | server, applicant-safe |
| `staffRepo.ts` | Everybody's applications, reviews, decisions | server, staff only |
| `status/standing.ts`, `status/replies.ts`, `status/reasons.ts`, `status/view.ts`, `status/words.ts`, `status/runWords.ts` | Where one person stands after sending, what each reply does, why somebody gave a place back and how the committee reads it, what their page says, the chip and title of an outcome, what the page says once the place is a group and once they have left it | anywhere |
| `status/load.ts`, `status/record.ts` | The page's read, the one transaction a reply writes, and the same writes made inside the transaction that takes somebody off a run when they leave it | server, applicant-safe |
| `accounts/approve.ts`, `accounts/afterReply.ts` | Approving a waiting account on an acceptance, and the call an accepted invitation makes | server, applicant-safe |
| `lifecycle/openForm.ts` | Which form is open, which form speaks for each course, and whether a form places people on a course run, for a page that offers Apply | server, safe for a page any visitor can load |
| `lifecycle/publicTerm.ts` | Where the term is (`none`, `before`, `open`, `closed`, `running`) and what is on it, for a page that draws the term | server, safe for a page any visitor can load |
| `editor/courses.ts` | The courses a programme can be tied to, and the one rule the box and the route share | server, staff |
| `handover/run.ts` | The course run a programme names: which run it can name, and `setProgrammeRun`, the one writer | server, staff |
| `handover/holders.ts` | Who holds a place on a programme and has been told, and how that compares with a run's own list | anywhere |
| `handover/handOver.ts` | `handOverProgramme`, the one writer of a place holder's row on a course run, and what stops a press | server, staff |
| `handover/load.ts`, `handover/views.ts` | The read behind naming a run and handing people over, for an admin | server, staff; the shapes anywhere |
| `handover/board.ts` | What the allocation board is told about somebody the form placed: which groups they can make, and whether they still hold the place | server, staff |
| `freedPlaces/rules.ts`, `freedPlaces/words.ts`, `freedPlaces/views.ts` | Offering a place given back: who may, the window, who can be offered one, seats, what a request may carry; the email and the page's words; what the page is sent | anywhere |
| `freedPlaces/tested.ts` | The fingerprint a freed-place test is recorded with and a send compares | server |
| `freedPlaces/groups.ts`, `freedPlaces/load.ts`, `freedPlaces/offer.ts` | The run's calendar and groups; the page's read; the one writer of an offer, its emails and its test | server, staff |
| `nextTerm/rows.ts`, `nextTerm/words.ts` | Next term: who to ask: what counts, the rows and the page's words | anywhere |
| `nextTerm/load.ts` | Next term's read, for an admin | server, staff |
| `programmes/list.ts` | The Programmes page's list: the terms that are not over and the programmes on each the reader may open, when a term is over, and Earlier terms; and the menu's cut of it (`loadProgrammesMenu`) | server, staff |
| `programmes/path.ts` | Where the Programmes page is | anywhere |
| `programmes/menu.ts` | The menu's programmes as they travel from the route to the shell: their shape, a term's heading, and the browser's parse | anywhere |
| `programmes/home.ts` | Home's share of the list: the Programmes card's rows and what waits for an admin's reading | anywhere |
| `programmes/overview.ts` | The Overview's Applications to read: the reader's own count, its line and its door | server, staff |

## Rules for anything built on this

- **A route that serves an applicant** is gated by `requireApplicant()` (by
  `requireIntakeApplicant()` for an applicant to an intake of a per-course
  term) and imports `repo.ts`, never `staffRepo.ts` or `intakes/staffCollections.ts`. It returns a projection listed field
  by field, never a spread of a stored document.
- **Anything that reads the caller's own application asks first whether the
  session is a view-as session**, and reads nothing if it is: a route refuses
  with `assertNotImpersonating()` as its first statement, reads included, and
  a screen draws the notice. A new one is added to the list in
  `tests/applications-view-as-own-application.test.mjs`.
- **A route that serves staff** takes its answer from `access.ts`, after
  `getCurrentUser()` and before any read. A mutating route calls
  `assertNotImpersonating()` first.
- **A writer asks who may inside the transaction that writes.** A role on a
  form, a right to read an application and somebody's standing are all read
  off stored documents, which can change between a read and a write. So a
  function that writes in a transaction asks them of the documents that
  transaction read, as `editor/write.ts`, `roles.ts` and `review/decide.ts`
  do. `tests/applications-roles-in-transaction.test.mjs` walks every function
  in the library that reaches a transaction and fails one that asks on the
  way there and not inside. `canRunTerm` is asked of the session alone, so
  it is not one of them.
- **A function that is handed an applicant's id asks who may read the
  application before it answers about it.** A right to act on a programme is
  not a right to be told about a person. A new function under `review/` or
  `decisionDay/` that takes the database is added to the list in
  `tests/applications-readable-before-answering.test.mjs` with what it is
  handed: it asks `canReadApplication()`, or it is for an admin alone, or
  nothing outside this library can call it.
- **A committee screen is built for somebody.** A function that reads
  everybody's applications, decisions or reviews takes the viewer and leaves
  their own application out through `termPictureFor()` or `termsFor()`, or
  it is on the list in `tests/applications-own-application.test.mjs` with
  why it reads everybody. A term is never planned from a raw list anywhere
  else. A writer that is handed an applicant's id refuses the caller's own
  before it reads.
- **The SU membership answer is read in one place.** A new file outside the
  applicant's own form that names it is a new reader of something applicants
  are told does not affect their application, and that the privacy page says
  admins alone are shown. It is added to the list in
  `tests/applications-su-membership-answer.test.mjs` only once both of those
  still hold, and the privacy page's own list
  (`tests/privacy-policy.test.mjs`) with it.
- **Stored text becomes an address in one place.** A line an author wrote is
  drawn with its links through `LinkedText`, and nothing else under the
  form's folders makes an `href` out of text an author or an applicant
  typed. A new `href` that is not written out in full is added to the list
  in `tests/applications-linked-text.test.mjs` with what it is built from.
  Nothing there is set as HTML.
- **A set's note for admins is not an applicant's to read.** A set has two
  lines, `applicantLine` and `intro`, and only the first is sent to an
  applicant. Nothing that builds what an applicant is sent, and nothing the
  form draws, reads `intro` or falls back on it. A new line or label for
  applicants gets a field of its own.
- **A row the form puts on a course run is an admin's and its programme's
  lead's.** A staff route that reads or acts on `courseApplications` asks
  `rowIsServedTo()`, with the caller's standing from `runStaffingOf`, before
  it lists, places, publishes, decides or annotates a row, so that a row
  with `fromForm` goes to an admin and to the lead of the programme that
  wrote it, and to nobody else a run names. A new reader of the collection
  is added to the list in `tests/applications-handover-row-readers.test.mjs`
  with what it does about such a row.
- **Nothing of an application is stored on the course side.** A hand-over
  writes who somebody is and where their place came from. Whatever the
  course side needs to know about what they wrote, it asks for when it is
  drawn and is handed the answer, as the board is handed which groups a
  person can make and never the week they painted.
- **An outcome changes after the send in one way, through one writer.**
  "No offer this time" to an invitation for a place given back, by
  `offerFreedPlaces` (`freedPlaces/offer.ts`), on the terms in "A place given
  back after decision day". Nothing else writes `invitation` after the send,
  and nothing at all rewrites `result`. A new writer of either is the rule
  changing again, and needs saying so.
- **The hand-over only creates.** It never changes a row that is there and
  never takes anybody off a run, so pressing it again is always safe. A
  person is handed over only once decision day has reached them.
- **Who is handed over is `holdingOf()`.** Like every other count of
  places. A second test for "holds a place" is how the board and the
  programme's own screens would come to disagree.
- **A row a hand-over wrote is announced as nothing.** It is the course
  side's list to place people from. Anything that draws a person's own
  `courseApplications` row for them passes a row with `fromForm` over
  before it reads its status, and reads nothing of the application for it.
  What became of an application is said in the two places "One set of
  words for an outcome" names, and the first thing the course system shows
  somebody the form placed is their group, once Publish has emailed it to
  them.
- **Leaving a programme is one act with two doors.** A seat is left only
  through `leaveRun` (`src/lib/courses/leaveRun.ts`), which "Leave the
  programme" and a reply of "I can't make it" from somebody in a group both
  take, and whether somebody is in a group Publish has told them about, for
  the reply and for what they read about their application, is
  `readPlaceOnRun` and nothing else. A new way out calls the one, and a new
  page that says where somebody stands on the run asks the other.
  `tests/course-hub-cant-make-it-after-placement.test.mjs` lists the
  callers of both, and fails a second writer of a seat that has left.
- **No query that sorts or ranges on the server.** Every read here is one or
  two equalities, which need no composite index. A term is a few hundred
  documents: filter and sort in memory.
- **Ids are letters, digits, hyphen and underscore.** No dot: ids are keys in
  Firestore field paths and in `questionKey()`. And never a name every object
  carries (`constructor`, `toString`, `__proto__` and the rest): `isId` refuses
  those, so one can never be the id of a programme, a question set or a
  question.
- **A map is read by an id through `own()`, never as `map[id]`.** The id
  usually came from somewhere else: a ranking an applicant typed, a programme
  id in an address. A plain object answers to names it does not own, and
  `programmes["constructor"]` is a function, not a missing programme. `own()`
  (`keys.ts`) answers from the map's own keys only. This covers `programmes`,
  `answers`, `scores` and a decision's `programmes`, the tallies worked out
  from them, and every other map from a string that a file here declares.
  `tests/applications-own-key-reads.test.mjs` walks every file under `src`
  for a read written any other way, and no tree is let off: other features
  keep maps under the same names (an event's sign-up answers, a worksheet
  response's, the older apply flow's), the same is true of them, and they
  are read the same way. The guard lists where these maps are read by a key
  and what each place reads. It also holds that there is one accessor: a
  folder may hand `own` on under its own import path, and may not write a
  second. Validate an id from a request with `isId()` as well: the two rules
  fail differently, so both are kept.
- **Counters move with the status.** A route that changes an application's
  `status` moves the round's `applicationCounts` in the same transaction.
- **Count the people in the term.** Filter by `isInTerm()` before
  `tallyTerm()`, and before any other count of places, decisions owed or
  people to be told. Listing somebody who has left is fine; counting them is
  how two screens come to disagree about a place.
- **A place is counted one way.** Hand `tallyTerm()` each applicant with its
  application, and read places from its `placed`, `joined` and `invited`, or
  from `freePlaces()`. Never count a place from the decisions on their own:
  after decision day they do not know who accepted an invitation.
- **Questions lock once somebody has sent an application.** Editing a question
  set after that would change what an answer already given was an answer to.
- **An earlier version is for the people reviewing the application.** A new
  reader of `sentHistory` is added to the list in
  `tests/applications-versions.test.mjs` with what it does with it, and
  nothing that builds an applicant's page belongs on that list. On a review
  screen, compare versions a part at a time through `review/earlier.ts`, so
  that what is shown before is held to the same rules as what is shown now.
- **Email** goes through `sendEmail()` with reply-to set to the society's
  contact address, and nowhere else. See "Who a copy of the site may email" in
  `docs/notifications.md` for what staging does with it.
