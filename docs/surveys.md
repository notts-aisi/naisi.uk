# Surveys

A survey is questions an admin sends to find out how something went or what
people think. This file is the contract for **a programme's surveys**, which
ask the programme impact questionnaire (Zach, 26 Oct 2026): one before the
programme, one at its end, and follow-ups 6 and 12 months on. Each is
confidential, sent by an admin by hand with a personal link each, a test
first, reminders by hand, results made on the server and a logged export
with names. Every later survey (the leaving survey, surveys after events) is
built on these records and these rules.

The code: `src/lib/surveys/` (the library), `src/lib/firestore/surveys.ts` (the
records), `src/app/api/surveys/` (the routes), `src/app/survey/[token]/` and
`src/app/(app)/learn/[runId]/survey/[surveyId]/` (the answer page),
`src/app/(app)/admin/(admin-only)/surveys/` (the admins' pages),
`src/lib/scheduler/jobs/surveyNamesOff.ts` (names off),
`src/lib/surveys/onePerson.ts` (one person's answers, opened by an admin),
`src/lib/surveys/charts.ts`, `seeWho.ts`, `answersTable.ts`, `resultsFilters.ts`,
`questionFile.ts` and `surveyLog.ts` (the results as charts, the names behind
them and the Answers tab, each opening recorded first, the file of one question
and the survey's log), `chart.ts`, `chartLoad.ts` and `chartWords.ts` with
`src/features/surveys/chart/` (Make a chart, an admin's, of a survey's question
or across a programme's check-ins),
`src/lib/surveys/blanks.ts`, `blanksStore.ts` and `blanksView.ts` (the
questions somebody left blank, sent to them by an admin's press), and
`src/lib/surveys/questionSets.ts` and `questionSetsStore.ts` with
`src/features/surveys/questionSets/` (the question sets: the questions each
kind of survey starts with, changed by an admin).

## The rules, in one place

- **Only admins** make, change, send, remind, close and read a survey, and only
  admins see a name beside an answer. A programme's lead reads totals and
  comments for their own programme's surveys, never a name, as answers come
  in, on the programme's Surveys tab and each survey's page under it (below).
  Nothing here holds results back until a survey closes. **The one exception
  is the check-in at the end of a session** (below): the group's live
  facilitators open it from the register and may close it (an admin may also
  open it, late too, and close it from the programme's Check-ins view), and
  see their own group's count while it is open and its totals from three
  answers once it has closed, never a comment or who said what; the lead
  reads check-ins a whole week at a time, once every group's check-in that
  week has closed and none can still be opened, every group's together,
  totals from three answers and comments from five,
  and a week's check-ins are fixed when it first shows: one opened for that
  week later never joins it. Facilitators see nothing else of any survey,
  about themselves included. **The other exception is the survey after an
  event that its event sets up** (below): the event's author and
  collaborators set it up in the event editor's Survey after step, change it
  on the event's Survey after tab until it goes, and may send it sooner
  there ("Send it now"), which at a started event with no survey of its own
  sets one up with the standard questions and sends it; the `event-surveys`
  job sends it by itself. They see
  what is set, that it went, when and to how many, never an answer, a count
  of answers or who answered: its results stay admins' alone.
- **Confidential, never anonymous.** Every survey on the site knows who answered.
  The confidential box at the top of every survey says so, in the words
  `src/lib/surveys/words.ts` keeps for it.
  The one anonymous form on the site is not a survey and has no anonymous mode
  of one: it is the keep, change and drop form below, with its own records.
- **Every question needs an answer unless it is marked optional** (Zach, 30
  Oct 2026), in every survey on the site, the ones already open included.
  `isQuestionRequired` in `src/lib/surveys/items.ts` is the one rule: a
  question's own `optional` wins (the editor's Required switch, below); with
  none, a question is optional only when its id is on `NOT_FOR_EVERYBODY`,
  the template text questions that do not apply to everybody, each with its
  reason. Worksheets' `required` field is never read (every survey stored
  before the rule carries `required: false`, which means nothing), so the
  open surveys became required with no data migration. **Consent boxes are
  never required** and have no switch: the follow-ups box and "You can quote
  this, without my name". Consent is freely given.
- **Nothing is kept before "Send my answers"**: no draft, no record of when the
  survey was opened or for how long, and no IP address, ever.
  `tests/surveys-no-tracking.test.mjs` walks every survey file for that.
- **One answer per person, and nothing in it ever changes once sent.**
  Somebody who sent a survey with required questions left blank may be sent,
  by an admin's press for that one person, a link to just those questions.
  What they send through it is kept beside their first answers, never over
  them, and every reader merges the two through one function (see "Sending
  the questions left blank").
- **No reminder goes on its own**, but two. An admin presses Remind, and no
  schedule sends anything, except the survey after an event that its event
  set up: its Survey after step may ask for it to go by itself a number of
  hours after the event, and for one reminder 3 days after it went, which
  the `event-surveys` job sends (below); and the check-in at the end of a
  session, whose one reminder the `surveys-check-in-reminders` job sends at
  9am the day after it, while the job is on (below). Nothing sends the
  questions somebody left blank but an admin's press for that one person.
- **No floors**, but on check-ins. Results show from the first answer (Zach,
  25 Oct 2026), and public numbers have no threshold either (Zach, 26 Oct
  2026): an admin chooses what is published, and every number says what it
  rests on. A check-in's totals reach its group's facilitators only once it
  has closed and only from three answers (Zach, 1 Nov 2026), so a small group's
  answers are never read one by one; its programme's lead reads a week of them
  only once every group's has closed, never a group's alone, totals from three
  answers and comments from five, decided on the server, and only the
  check-ins the week had when it first showed.
- **No answer or result is ever in an email.**
- **Names come off** two years after the programme's last session (Zach, 26
  Oct 2026), the same day for every stage, and at once when an account is
  deleted. The answers stay, so the totals stay.
- **A facilitator's session report is not a survey.** It is a course record
  written by staff about named people and read with those names by the
  programme's lead and admins, kept while the account exists; none of the
  rules here apply to it (docs/courses-ops.md, "A facilitator's session
  report").
- **Check-ins may go to Claude, pooled by group, never by person.** An
  admin's week review (docs/courses-ops.md, "The week review") sends a week's
  check-in answers to Claude for what people found hard, pooled by group with
  no sender, id or time (`poolWeekCheckIns`), only those sent after their
  sender agreed to privacy version 15, and never for who might need a hand, a
  grade, a note or a place. Nothing a check-in says is ever shown on the
  review.

## The records

Three collections, **server-only in both directions**: no browser reads or writes
them, an admin's included. Every write is a route on the Admin SDK and every read
is a server page or route. The rules blocks are deny-all.

| Collection | One per | Holds |
| --- | --- | --- |
| `surveys/{autoId}` | survey | its stage (`before`, `after`, `followUp6`, `followUp12`, `leaving`, `event`, or `checkIn`), privacy (`confidential`), the admins' name, the title and intro people see, its items, about how many minutes, its audience (`{ kind: "programme", roundId, programmeId }`, or for a follow-up `{ kind: "followUps", roundId, programmeId, consentFrom }`, or for a check-in `{ kind: "checkIn", roundId, programmeId, groupId, sessionKey, weekNumber }`), the programme's short name and kind as they were when it was made, the run the programme named, the survey it pairs with (`pairOf`), an incubator's strand, a check-in's session as it was when it opened (`checkIn`: the group's name, when the session started and ended), when it closes, when it was closed by hand, the day names come off and when they did, when it was first sent, a record of each press of a send button (kind, time, how many), the last test of each email (who, when, the wording's fingerprint), the secret of its test link; for a survey after an event that its event set up, `auto` (when it goes by itself, its reminder, its QR code, the question for people who didn't come, and where the `event-surveys` job has got to). A check-in's id is worked out from its session (`ci-` and a hash of the run, the group and the session), and it carries no `roundId` at its top |
| `surveyPeople/{surveyId}__{uid}` | person a survey is for | the survey and form, the person (`respondent: { kind: "account", uid }`), the secret in their personal link, the press that sent it, when it was sent and what became of it, when they were last reminded and how often, whether they have answered, what their consent boxes say (`consents`, `consentsAt`), and once an admin has sent them the questions they left blank, that link (`blanks`: its own secret, what became of its email, when it was used) and each press for it (`blanksPresses`: when, by whom, how many questions) |
| `surveyAnswers/{autoId}` | person who answered | the survey and form, the person (`respondent`, null once names come off), the answers, when "Send my answers" was pressed (day and time), how (`link` or `signed-in`), and whether their group had met for the first time by then; and each later send of questions they had left blank (`fills`, oldest first: its answers, when, how, and whether the group had met by then), beside the first answers and never over them |

Beside them, `checkInWeeks/{runId}__w03` holds which check-ins each week of a
programme showed its lead, by their survey ids, fixed the first time the week
was whole ("Check-ins at the end of a session", below). It names nobody, its
one writer is the scheduler's job, and its rules block is deny-all as well.

And `surveyQuestionSets/{kind}` holds the questions one kind of survey starts
with, while an admin's set differs from the code's ("Question sets", below):
a words-only set's changed words, or the survey after an event's questions,
and who changed it last and when. Its one writer is the question sets route,
an admin's, and its rules block is deny-all, admins included.

**The person is a map**, `respondent: { kind: "account", uid }`, found by one
equality on `respondent.uid`. Another kind (an event guest's sign-up,
`{ kind: "guest", signupId }`) can sit beside it later without a rewrite, and
names come off by setting the whole map to null.

**Every query is one equality, one `in` or one range on one field**
(`surveyId`, `token`, `testToken`, `blanks.token`, `roundId`, `runId`, `kind`,
`respondent.uid`, `respondent.signupId`; `kind in` every kind but the
check-in, which is the list of surveys, a handful a term, sorted in memory
(`listSurveys`); `namesOffOn <=` today, for the job that takes names off).
Nothing needs a declared index. A check-in is one per group per session, so
it is never in the list of surveys: its readers ask for a run's check-ins
(`checkInsOfRun`), every check-in (`listCheckIns`, the admins' list) or one
by the id its session gives. A person's own earlier answer (Q3's) is one
equality on `respondent.uid`, filtered to the survey in memory.

**A link's secret** is 32 random bytes, base64url, minted the way
`calendarLinks` mints one (`mintSurveyToken`). It is the person's own: the
answer route takes it as its credential, it is never logged, and the answer page
sends no referrer.

## The questionnaire's templates

`templateItems(stage, kind, strand)` in `src/lib/surveys/templates.ts` writes
each stage's questions word for word from the questionnaire, a page per
section:

| Stage | Questions | About |
| --- | --- | --- |
| Before the programme (`before`) | P3 (level and subject, offered from the profile), P4, P5, C1 to C9, P6, and P7's consent | 5 minutes; 14 questions, 17 for an incubator |
| At the end (`after`) | C1 to C9 again (C9 "since the programme started"), T1 to T3 looking back, A1 to A5, Q1 to Q3, N1 to N3 | 10 minutes; 23 questions, 32 for an incubator |
| Six months on, a year on (`followUp6`, `followUp12`) | F1 to F4, F5 (C1 and C2 again), F6 (A2 and A4 again), F7; F2 scored as FTE | 3 minutes; 11 questions |

An incubator adds I1 (before), I2 and I3 (before and at the end, with I2 looked
back on at the end) and I4 to I7 (at the end). I2's first line is worded for
the incubator's research (`strand`: alignment or governance), picked when its
survey is made; its survey at the end takes its before survey's.

P1 (the email registered with) and P2 (the programme) are not asked: the site
knows both. The questionnaire's second opt-in, sharing with Kairos, is not
asked: nothing with a name goes to Kairos (see "The Kairos choice").

**Optional by default: the questions that do not apply to everybody.** The
site cannot show a question only to some people, so these template text
questions start with their Required switch off (`NOT_FOR_EVERYBODY`; a
survey made from a template writes `optional: true` on them, and nothing on
the rest):

| Id | Question | Why |
| --- | --- | --- |
| `q_i4_links` | Links to what your team produced | a team with nothing finished, or nothing public, has none |
| `q_i4_when` | If nothing is finished yet, when do you expect it to be? | only for a team with nothing finished |
| `q_f1_where` | The organisation or course | somebody doing independent work has none |
| `q_f3` | What is that work? | only for somebody whose working time goes on AI safety |
| `q_f4_applied` | Since the programme, which programmes or jobs have you applied to? | not everybody has applied |
| `q_f4_accepted` | Which of those accepted you? | only for somebody who applied and was accepted |
| `q_f7` | Anything else that happened partly because of NAISI? | a catch-all |
| `q_ev_change` | Anything we should change? (after an event) | a catch-all |

Every other question is required: every choice, scale, number, percentage and
grid, and every text question anybody can answer ("What do you most want to
get out of this programme?", "Did the programme have any negative effect on
you or your plans?", "What would have helped you stay?"). An admin can turn
any switch either way until the first send. `tests/surveys-required.test.mjs`
walks every template both ways: every question not on the list is required,
every listed one is a text question some template asks, and no consent box
is ever required; and it walks every question set as an admin keeps it: a
words-only set's words never move a switch, and the survey after an event's
set writes every switch out, the listed one optional until an admin turns it
on.

**The ids are the pairing.** A question asked at more than one stage has the
same id, type and option ids at every stage and in every programme (C1 is
`q_c1` before, at the end and in each follow-up), so answers pair by person
and compare across programmes. Change a question's words freely, never its id.
An admin changes them per survey on its Questions tab, or for every survey of
a stage made from then on in its question set (below), which holds words
alone.

## Question sets

Numbers › Surveys › Question sets (`/admin/surveys?tab=question-sets`):
"The questions each kind starts with. Change them here, or per survey." One
row a kind, in this order, each with its size and Edit, which leads to the
kind's own page (`/admin/surveys/question-sets/<kind>`), and the day it was
last changed once it has been:

| Set | Kind | What changes |
| --- | --- | --- |
| After an event | `event` | its questions, whole: added, removed, reworded and retyped |
| Weekly check-in | `check-in` | words only |
| Facilitator’s session report | `session-report` | words only |
| Before a programme | `before` | words only |
| End of a programme | `after` | words only |
| Leaving | `leaving` | words only |

The follow-ups at 6 and 12 months have no set: they ask in the code's words,
and an admin rewords one per survey.

- **Admins only.** The page and its tab sit in the `(admin-only)` tree and ask
  `canRunSurveys` before anything is read; `PUT
  /api/surveys/question-sets/[kind]` refuses a view-as session first, then
  the session and the admin bar, before the body is read or the database
  touched.
- **Words only, but after an event** (`src/lib/surveys/questionSets.ts`). A
  programme's stages pair answers by question id, and check-ins and session
  reports are read by id for the facilitators' totals, the lead's weeks and
  the Surveys tab, so those five sets change their words and nothing else:
  every question keeps its id, kind, answers, scores, Required switch and
  place. A save is `{ words }`, each word under its place in the set
  (`q_c1:title`, `q_c1:option:o_stage0`, `how:low`); the route refuses a save
  that names any place the code's set does not hold, so nothing can add,
  take out or retype a question or an answer (`checkWordsChange`), and the
  set keeps only the words that differ from the code's. The reader takes only
  words that have a place in the code's set and would pass a save
  (`withSetWords`, `sessionReportWordsWith`), so nothing stored can do more.
  A few words stay the code's, each with why on the page: an incubator's
  first skills line, worded for its research when its survey is made; the
  week's parts in a check-in, as each group's copy names them; and the
  session report's last question, which names the programme's lead.
- **The survey after an event's set is edited whole** (`checkWholeChange`), as
  the event editor's step edits one event's: Edit, Up, Down, Remove, Add a
  question of the step's five kinds (choose one, pick any, 1 to 5, short or
  long answer), each question's Required switch, and its kind. A question
  whose kind changes is a new question with a new id, so its answers never sit
  beside another kind's under one id (This term in numbers reads "How was it?"
  by its id); changed back to its own kind it takes its own id again. A
  question the code asks never changes its kind there, and the route holds
  that. The set is the standard the step starts from (`items: null`, read when
  publishing sets the survey up) and the one After a social makes a survey
  from (`eventStandardItems`).
- **A change reaches surveys made after it, never one already made.** Every
  survey copies its questions when it is made, through one reader per kind in
  `src/lib/surveys/questionSetsStore.ts`: a programme's survey
  (`programmeTemplateItems`), a check-in as it opens (`checkInSetItems`), and
  a survey after an event as publishing sets it up or an admin makes one
  (`eventStandardItems`). Nothing reads a set again for a survey that exists:
  opening one, refreshing its words from its event, and the job all keep its
  own questions. A session report keeps its answers by question, never by
  its words, so its form asks in the set's words as it is drawn
  (`sessionReportWords`), and a report already sent keeps every answer.
- **Back to the original** puts the code's words, or questions, in the form;
  saved, a set that is the code's again is deleted, so the code's own are read
  again, later changes to them included.

## Stages and pairs

New survey offers a card per stage. Each programme has at most one survey of
each stage, and each pairs with the nearest earlier one it has (`pairOf`,
fixed when it is made): the end with the before, six months on with the end
(or the before), a year on with six months on. Results compare a question
with the earliest survey of the pair chain that asks it.

| Stage | Who it goes to | Can be made |
| --- | --- | --- |
| Before, at the end | everybody holding a place when it is sent (`programme`): at the start everybody starting, at the end everybody still on it, finished or not | once decisions are sent and the programme names its run |
| The follow-ups | everybody whose row on the programme's before survey says yes to follow-ups now, and everybody whose row there says nothing who said yes at the end (`followUps`, `consentFrom`) | once the before survey has been sent |

**An intake of a per-course term** has the same stages, made and sent the
same way and keyed by the term's id and the intake's (`roundId`,
`programmeId`). New survey lists every intake under its term beside the
programmes (`listProgrammeChoices`, which reads both kinds of term), and a
survey is made for one through the hub's door for either kind
(`loadTermForHub`). An intake has no decision day, each place being its own,
so who a survey before it or at its end goes to is everybody holding a place
on the intake when it is sent, by the hub's one answer for an intake
(`hubPlacesOn`, read as the admin pressing: a place sent and still held, or,
with nothing sent, a learner's seat on its run or its accepted row; never
somebody who left the run or was taken off it; somebody asked to accept their
group who has not answered holds their place, so is reached and counted). The
survey before it can be made once the intake names its run and somebody holds
a place on it ("Nobody holds a place on this course yet." until then), the
survey at the end once it names its run ("This course has no course record
yet." while it names none), and the follow-ups as a programme's. Every other
rule is a programme's. Not for an intake: Home's and My programmes' "A survey
for you" card, which reads a place through the combined form's loader (the
email's own link opens the survey), and Kairos (below), which reads the
combined forms alone.

The eyebrow beside the programme says "Week 1" before, the run's last week at
the end, and nothing on a follow-up. Q3 at the end shows each person their own
answer to P6, read for them alone ("At the start you said: ..."); a test link
shows where it would go and nobody's words.

## Follow-ups and changing a consent

P7's box, "Contact me at 6 and 12 months", starts unticked. What the person
says is kept on their row on the before survey (`consents.followUps`, with
`consentsAt`), not in their answers, because it can change.

**The survey at the end asks the same box** (`c_end`, the last item of What's
next) of somebody whose before survey has not had their word (they missed it,
or joined after it), and keeps it on their row there. Whoever said yes or no
on the before survey is not shown the box again (`consentsAskedOf`), and a box
sent for somebody it was not shown to says nothing for them.

**One row holds each person's word** (`followUpsHolderFor`): the before
survey's once it says yes or no, otherwise the survey at the end's once that
does. They change it on any of the programme's survey pages, through their
link (`POST /api/surveys/consent`) or signed in
(`POST /api/surveys/[surveyId]/consent`): on a survey whose form asks them the
box, once it can no longer be answered there (answered or closed), and
anywhere else at any time; "Stop the follow-ups" changes the row that holds
their word. The follow-ups go to everybody whose before row says yes, and to
everybody whose before row says nothing and whose row at the end says yes.
Each press of a follow-up's send or Remind reads the rows again, so the
change holds from the next press. Nobody is emailed by a change, and nothing
about it reaches the admins but the count on the send button.

## The Kairos choice

Nothing with a person's name goes to Kairos, so nothing asks about it. The
site once made a file with names, programme records and ratings for Kairos,
and every programme survey's form and the profile carried a way to say no. The file, the survey's box, the profile's section and its route
are gone.

- **The record**, `kairosChoices/{uid}` (`src/lib/kairos/model.ts`), one
  document per person who ever changed the choice, server-only in both
  directions. Nothing reads or writes it. The documents written before stay
  until they are deleted: with the person's account (`deleteKairosChoice` in
  `src/lib/kairos/choice.ts`, step 1f of the account's deletion, the one
  thing in `src` that touches the collection), or all at once by the script
  an admin runs by hand (`scripts/delete-kairos-choices.mjs`, in
  docs/courses-ops.md). `tests/kairos-choice.test.mjs` walks the tree for
  anything else that names it.
- **No survey draws the box**, of either kind of term. An answer that still
  carries a choice as a yes or a no (`kairos` in the body, from a form left
  open in a tab) is kept with the choice dropped: nothing of it is stored,
  logged or counted, and the answer stores exactly what the same answer
  without it stores, so nobody loses what they typed. A `kairos` that is
  neither is refused as a body the route cannot read, and nothing is kept.
- **Profile has no Kairos section**, and `POST /api/account/kairos` is gone.
- **The download log keeps its past**: `kairos` stays a known kind of
  `dataExports` row, so a row written when the file was made still reads and
  is drawn as a "Kairos file" download on the Exports tab. It is retired:
  `logExport` refuses it, so no new one can be written.

**The Kairos page** (Numbers › Reports › Kairos) lists each programme of a
combined form that names a run, with "See the report". No file is made.

**The Kairos report** (Numbers › Reports › Kairos › a programme,
`src/lib/surveys/kairosReport.ts`, read by `kairosReportLoad.ts`): the
questionnaire's fourteen measures for one programme, in totals and never a
name. Every figure has its n beside it, and that as a share of the people who
started (on the programme at its end, and those who left after a register
marked them). Pairs are by person (`q_c1` before against `q_c1` at the end,
and so on), so only people who answered both count, and an answer whose name
has come off pairs with nothing. Counterfactual FTE is labelled
self-reported. Completions are the finished record (the lead's decision, or
the rule's suggestion), and the figure says so. Applications are those still
in the term (`isInTerm`). The cost per outcome and who goes on to organise next
term say what they need instead of a number. Nothing here compares with
near-misses: none were surveyed this term. The one written answer it lists is
an incubator's links to what each team produced (the questionnaire asks for
the outputs "with links"); the question's hint says they may be passed on to
funders, and privacy v7 says so beside the totals. Any other written answer
is only counted.

## Ratings at a programme's end

The questionnaire's facilitator rating (F1 to F5) and, on an incubator, its
mentor rating (M1 to M3) are **not survey answers**: they are the raters'
own form about each fellow, staff only and never shown to the person rated
(`src/lib/ratings/`, `src/features/ratings/`). They are kept out of survey
code on purpose: the privacy policy holds that no facilitator's page reaches
survey code.

- **Who rates whom** (`src/lib/ratings/rules.ts`): a facilitator is a fellow of
  the group they run (Zach, 26 Oct 2026), so nobody rates themselves, a
  co-facilitator never rates a co-facilitator (whatever else either is), and
  the programme's lead or an admin rates a facilitator. A group's live
  facilitator rates the other fellows of their group; the lead and admins may
  rate any fellow. Only somebody taking part in the group at the end is
  rated, never somebody who left.
- **When**: once the run's last session is over (`runEndOf`), about two
  minutes a person. F1, the sessions they came to, is read from the register
  each time and never typed or stored.
- **Mentors**: nobody is modelled as an incubator's mentor (a team has people
  and a project), so an incubator's facilitators give M1 to M3 on the same
  form, after F2 to F5, with each fellow's team named on their card (the
  Teams tab's own rule of who stands in a team). A test fails the day a team
  names a mentor, so who gives the mentor rating is decided again then.
- **Where**: a group's facilitators at `/learn/<run>/group/<group>/ratings`
  (linked from the group page once the run is over); the programme's lead and
  admins on the programme's Ratings page
  (`/admin/admissions/forms/<form>/programmes/<programme>/ratings`), every
  group, with what everybody said and the rater's name, and their own form
  for the facilitators. A facilitator reads only what they gave. Nobody is
  ever one of the rows on any page, so nobody is shown what was said about
  them. `POST /api/courses/groups/[groupId]/ratings` is the one writer.
- **The record**: `programmeRatings`, server-only. A rating is
  `{runId}__{rater}__{rated}` (`kind: "rating"`); clearing every answer
  deletes it. The run's sheet, `{runId}` (`kind: "sheet"`), holds the day of
  its last session, written with its first rating.
- **Two years**: the `surveys-names-off` job deletes a run's ratings and its
  sheet two years after its last session (`twoYearsAfter`, the day names come
  off its surveys). Deleting an account deletes every rating it gave or was
  given (step 1g), and destroying a run deletes its ratings and its sheet (the
  `ratings` stage, named in the destroy dialog).
- `tests/course-ratings.test.mjs` walks the tree: only the ratings' own
  modules name the collection, and every file outside them that reaches them
  is listed with why it may (no email, no participant's page).

The items are **Worksheets' item model**, sanitised and validated by Worksheets'
own functions, with the questions Worksheets lacks defined beside them in
`src/lib/surveys/items.ts`. Worksheets itself is unchanged.

## The question types

Every one is drawn phone first with real labelled form controls and targets
of at least 44px, works before the page's script arrives, and needs an answer
unless it is marked optional.

| Kind | Stored as | Answer |
| --- | --- | --- |
| Choose one, pick any, short and long answer, 1 to 5 | Worksheets' own | Worksheets' own |
| Every point described (a stage, 0 to 5) | a single choice, `look: "points"`, `scores` | the option's id; results read its number |
| Each answer counts as a number (a share of working time as FTE) | a single choice, `scores`, `scoreUnit` | the option's id |
| A menu, offered from the profile | a single choice, `look: "menu"`, `profile` | the option's id |
| Pick up to some number | pick any, `maxPicks` | the ids, refused over the limit |
| Pick any, then which mattered most | pick any, `most` | the ids and `most`, which must be one of them |
| 1 to 5 for each line (an agreement grid gives every point its words) | `lines`, `scale.points` | a number per line |
| 0 to 100% | `percent`, with words at the ends | a whole number; the typed box is the answer and the slider beside it a second way in |
| A number | `number`, with its largest | a whole number from 0 |
| A scale with words at chosen points (1 to 7, 0 to 10) | `scale`, `min`, `max`, `anchors` | a whole number; 0 to 10 also gives a net promoter score |
| A consent statement and its boxes | `kind: "consent"` (not a question) | what is ticked goes on the person's row, `consents`, never into the answers |

Any question may also carry a line under it (`hint`), the question it looks
back on (`lookBackOf`, so results set a look-back beside what it looks back
on), an earlier answer of the person's own shown above it (`pipe`) and the
editor's Required switch turned off or on (`optional`).

**What answered means**, for a required question (`missingRequired` in
`src/lib/surveys/items.ts`, which the answer form, both answer routes and the
resend of blank questions all ask): a single choice, one option; pick any, at
least one tick (a "none of these" counts; "which mattered most" is not
needed); a scale, a percentage or a number, a value (0 counts); a text answer,
something other than spaces; an agreement grid (every point has words), every
line the person is shown; a grid of a programme's parts (words at its ends
only, "How valuable was each part?"), any one line, since its own line says to
leave a part blank you didn't have. A line somebody is not shown (the
Facilitator line, to somebody who facilitates) is never needed. A menu offered
from the profile counts once it holds an answer.

**A consent box starts unticked**, and only a tick is a yes. When the answers
are sent, each box's yes or no is written on the person's own row with when it
was said (`consentsAt`), because an answer can never change and a consent can.

**What a profile offers** (`src/lib/surveys/profileOffer.ts`): the level of
study from `profile.status` (a master's, a PhD, staff, other; an
undergraduate's profile does not say which year, so nothing is offered), and
the subject from `profile.subject` when exactly one subject's words are in it.
The menu starts on that answer and says so; the person can change it. Nothing
else of the profile is read.

**Until the first send** an admin may change the words, the options, the lines,
the scale's words, the line under a question, each question's Required switch,
the consent's words, the order, the title, the intro, the minutes and the
closing day. The switch writes `optional` on the question, true or false, so
the admin's choice holds whatever the list says; the validator no longer
refuses Worksheets' `required` and names only a contradiction (`required: true`
on a question the survey holds optional). A sent survey's read-only list marks
each optional question "(optional)". Questions are never
added, taken out or retyped here (`sameQuestions`), and an answer that counts
as a number is reworded, never added or taken out. **From the first send
everything is fixed**: the email people got names the closing day, and the
later stages have to ask the same questions.

The day names come off is worked out from records, two years after the run's last
session (`namesOffDayFor`, through `runEndOf`), each time the survey is saved or
tested, and fixed by the first send.

## Sending and reminding

Who it is for: **everybody holding a place on the programme**, through
`placeHoldersOn`, the one test the hand-over, its panel and Publish share. It is
read fresh every time a button is drawn or pressed; the people rows record who
was SENT it, and the difference is "who joined since".

Three presses, each by an admin, each saying on its button how many people it
reaches, and each sending the number back: when it no longer matches, nothing is
sent and the answer carries the new number.

1. **"Email 30 people"**, the first send, to everybody holding a place. Refused
   until the presser has sent themselves a test of this very wording, signed by
   them (the Publish lock). Claimed once (`firstSentAt`, in a transaction), so
   two presses send it once.
2. **"Send to the 2 who joined since"**, the same email, to whoever holds a place
   and has not been sent it.
3. **"Email 12 people"** under Remind: the reminder, to people it was sent to who
   have not answered and still hold a place. Refused until the presser has sent
   themselves a test of the reminder.

One press at a time per survey (`inFlight`, lapsing after five minutes). The
notice lane's caps apply: three presses an hour for one admin, ten a day per
survey, and a press over the lane's recipient ceiling is refused whole.

Each person's row, with their secret, is written before their email; the email
goes to their account's address, one message each; the row is then stamped with
what became of it. A send that throws leaves the row unstamped, so they are still
owed it.

**The emails** are word for word as they were designed: the survey's intro,
then "It’s confidential: only NAISI’s admins can see who said what, and your
facilitators never see it.", the closing day, a button to the person's own
link, and the name of whoever pressed, "For NAISI". Every value is from the
survey's record. They reply to ai-safety@uonsu.com and come from the site's
own sender.

**They are notices** (`docs/notifications.md`): they reach everybody holding a
place whatever their notification settings say, with the lane's visible line,
its receipt (`kind: "notice"`, surface `course-survey`) and no unsubscribe. A
follow-up's say instead that the person said yes to follow-ups (surface
`course-follow-up`), since months on they may hold no place. A
test is never a notice: it goes to the presser alone, marked `[TEST]`, as
`course-test`, and its button opens the survey's test link, which keeps nothing.

**Close it now** ends a survey early. Nobody is emailed.

## The quote tick

Every survey's confidential box says "Totals, and comments you tick to be
quoted, may go in reports to the committee and our funder, Kairos, or on our
site." The tick it speaks of is the box under each long answer, "You can quote
this, without my name", with the line "We might put it in a report for the
committee or our funder, Kairos, or on our site."

- **One decision, `asksQuotes`** (`src/lib/firestore/surveys.ts`): a
  programme's before survey, its survey at the end, its follow-ups and a
  survey after an event draw the box under every long answer (`isQuotable` in
  `src/lib/surveys/items.ts`); a short answer never has one. The survey about
  leaving draws none: its box says only that totals may go in reports, so none
  of its comments can ever be quoted. The anonymous form is not a survey and
  needs none: it holds no name. `tests/surveys-quote-tick.test.mjs` holds the
  box at the top and the tick to the same answer for every kind.
- **Unticked until the person ticks it.** The tick is sent with the words it
  is under and kept on that text answer as `quote: true`; an answer left
  unticked carries no `quote` at all, and a tick under an answer left blank
  keeps nothing. Like the rest of the answers it cannot change once sent.
- **Refused where no box was drawn**: a tick on a short answer, on the survey
  about leaving, or in any shape but a yes or no, is a 400 and nothing is
  kept. Nothing but the person's own tick marks a comment as one that may be
  quoted.

## Answering

One page, two doors: `/survey/<secret>` with no sign-in, and
`/learn/<run>/survey/<survey>` signed in, the same page inside the programme.
The cards on Home, My programmes, week 1 and the page that says somebody left
link the first, the person's own link (see The cards). The page shows the programme, the title and intro, "Every question
needs an answer unless it’s marked optional." (followed by "The boxes asking
your permission are up to you." on a form with a consent box or the quote
tick: `answerRuleWords`), the confidential box, the questions a
page (a section) at a time with Back and Next, an optional question marked
"(optional)", "Send my answers", and "It closes on Wed 4 Nov. Once sent, your
answers can’t change."

**A required question left blank.** Next does not leave a page with one, and
Send does not send: each says "This question needs an answer." beside it (on
every line for an agreement grid), a line by the buttons names them by number
("Questions 3 and 7 still need an answer."), and focus moves to the first. The
form checks with `missingOf` over each question's `need` (`requiredNeedOf`,
built on the server for the person, hidden lines left out), the check the
routes make. Before the script arrives the controls carry the browser's own
`required` where the control allows it (a radio group, a menu, a typed box, a
text box; never pick any, which has no "at least one", and never a consent
box), and Send is disabled. **The server is the real check**: both answer
writers (`recordAnswer`, and `recordEventAnswer` for a survey after an event)
refuse a send with a required question blank, 400, before anything is
written, with the questions by number in words and their ids in `missing`
(`blankRefusal` in `src/lib/surveys/blank.ts`); the form marks those the same
way.

**The box** names the programme's lead (while they still stand as its lead) and
the person's own group's facilitators, from records. A placement Publish has not
told them yet is no group of theirs: the box then says "Your facilitators never
see your answers.", the nearest true line, which the design does not have. A
lead who also facilitates their group is left out of the facilitators.

Every control is a real form control left to the browser, so nothing typed
before the page's script arrives is lost; until it arrives every page shows at
once and Send is disabled.

**"Send my answers"** keeps the answers once, in a transaction on the person's
own row, refused after the survey closes (by hand or at its time) and refused a
second time. Only the survey's own questions are kept, each checked against its
question. The answer is stamped with the day and time, how it came, and whether
the person's group had met by then (from the start of its first session that is
not cancelled). The signed-in route refuses during a view-as session. The link
route is rate limited by a count in memory that keeps no address.

## Sending the questions left blank

Somebody may have sent a survey with required questions left blank (before
every question was required, Zach, 30 Oct 2026). An admin can send that one
person a link to just those questions. Their first answers are never changed
or deleted: what they send later is added beside them.

- **Where**: on the survey's Answers tab (a programme's survey and a
  survey after an event), in its "Left blank" column, and on the person's own
  answers page, under "Questions left blank" for each survey shown: "Left 3
  blank" and the button "Send the questions they left blank". The button asks
  once more, naming the person and the count, before anything is sent.
  While the survey does not take answers it says why instead. Once pressed,
  the line says when and by whom ("Sent Fri 30 Oct, 2:05pm by Zach Levin", or
  what became of the email), and the button stays only while blanks remain.
  Never a bulk button, never automatic, never scheduled.
- **What is blank** (`blanksOf` in `src/lib/surveys/blanks.ts`): every
  REQUIRED question of the survey's items as they are now that the person's
  merged answers leave blank, in the survey's order, by the survey's one rule
  (`isQuestionRequired` and `missingRequired`, see "A required question left
  blank"). A question marked optional and left blank is never a blank: it is
  not counted and never sent. An agreement grid is blank in the lines it
  shows the person with no point yet; "How valuable was each part?" (any one
  line answers it) is blank only when no line has a point, and then shows
  every line. A line hidden from the person (the facilitators line, to a
  facilitator) is never theirs. A consent box and the quote tick are never
  blanks.
- **The press** (`POST /api/surveys/[surveyId]/people/[who]/blanks`, body
  `{ questions }`, `pressBlanks` in `src/lib/surveys/blanksStore.ts`): admins
  only, view-as refused first, the session and the admin bar, then the body,
  before any read, as every other survey send. Refused while the survey does
  not take answers, for nobody, for somebody who has not sent it, when
  nothing is blank, and when the count the confirmation named is no longer
  the count blank (nothing is sent and the answer carries the new count). It
  mints a NEW secret for the person's link of blanks, so the first link never
  reopens the whole survey, and writes it on their row with the press (who,
  when, how many questions) before the email; a later press mints another,
  and the old link opens nothing. At most three presses for one person in a
  day, and twenty an hour for one admin on one survey (the notice lane's
  durable counter).
- **The email** is a notice, like the survey's own (`docs/notifications.md`,
  surface `survey-blanks`, whose line says the person sent the survey with
  some of its questions left blank), through the one door that reads the
  do-not-email list, to an account's own address or the address a guest gave
  the event, with the survey's own confidential line. Its words are
  `blanksEmailWords`: the survey's name, how many questions, that the link
  shows only those and never an answer, that the first answers stay as they
  were sent, when it closes, and the presser's name. Never an answer, never a
  result. It reuses the survey's email template (`SurveyEmail`).
- **The link** (`/survey/<secret>`, the page every survey link opens, by
  `openBlanksLink`, one equality on `blanks.token`), and the signed-in survey
  pages (a programme's under `/learn`, and a survey after an event's QR code
  page) while a link of blanks is waiting: the survey's title, "These are the
  questions you left blank last time. ...", the survey's confidential box,
  and only the questions still blank, each required, drawn by the survey's
  own form (`blanksScreenFor` in `src/lib/surveys/blanksView.ts`). Never an
  earlier answer: not their answers to this survey, and not an earlier
  survey's answer a question would show above itself. A menu offered from the
  profile is still offered. Nothing is kept before "Send my answers" and
  nothing records the link being opened. Once used it says "You’ve sent
  these"; a closed survey and a link with nothing left blank each say so in a
  sentence.
- **Sending them** (`POST /api/surveys/blanks` with the secret, rate limited
  by a count in memory that keeps no address, and `POST
  /api/surveys/[surveyId]/blanks` signed in, view-as refused; `recordBlanks`):
  refused for an answer to a question that was not blank (or a grid's line
  that was not), for a question still blank left blank again (400, the
  answer routes' own `blankRefusal`, naming it by its number on the link and
  its id in `missing`), for a spent or replaced link and once the survey has
  closed. Kept once,
  in a transaction that reads the row, the answer and the survey again,
  appends one entry to the answer's `fills` (its answers, when, how, and on a
  programme's survey whether the group had met) and spends the link. The
  first send's `answers` are never written.
- **ONE MERGE** (`mergedAnswers`): the first answers, then each later send in
  order, each adding only to what was still blank; a grid merges line by
  line. The two answer normalisers call it, so every reader reads merged
  answers: the results and the lead's totals and comments, the Answers tab, one
  person's page, the spreadsheet, This term in numbers, public numbers, the
  Kairos report, before and after, and the leaving and event surveys'
  results. The admins' switch that leaves out before-survey answers sent after
  someone's first session merges again without the later sends that came
  after it. `tests/surveys-blanks-merge.test.mjs` walks `src` for every file
  that names the answers collection and fails on one that reads answers round
  the normalisers.
- **One person's page** marks each answer, or grid line, that came later:
  "Sent later, Fri 30 Oct, 2:05pm".
- **Names off and deletion**: a later send sits on the answer and names
  nobody of its own, so names coming off and an account's deletion leave it
  nameless with the answer; the link of blanks and its presses are on the
  person's row, which both delete. No collection is added.

## The cards

One function decides whether a survey is waiting for somebody,
`surveysWaitingFor` in `src/lib/surveys/waiting.ts`, and Home, My programmes
and week 1's page all ask it. A survey waits for a person while it is **open**
(`isOpen`), it is **theirs** (they have a row on it that was sent to them,
and for a programme's survey before it or at its end they still hold the
place, by `holdsPlaceOn`, the test the reminder asks through
`placeHoldersOn`; for a course's own survey, an intake of a per-course term,
by their own records alone, `holdsOwnIntakePlace` in
`src/lib/applications/intakes/apply/ownPlace.ts`: their own application by
the applicant's rule, `holdsAPlace`, or with nothing sent their own seat or
row on the course's run, and never once they left, declined or were taken
off; never the staff's reader of places), and they **have not answered it**.

- **Home** draws "A survey for you" first under the greeting, above the cards
  for a place, in every form a member's Home takes; **My programmes** draws it
  first under its heading. Week 1's page draws the run's before survey as its
  first card, above This week (`beforeSurveyCardFor`).
- A card says what it is ("A survey for you", the survey's title), its
  programme, how long ("14 questions, about 5 minutes"), when it closes and
  "Answer". **Never how many others have answered**: nothing of anybody else is
  read.
- "Answer" opens **the person's own link** (`/survey/<secret>`), the page their
  email opens, so it opens their own row whatever the run's own gate says
  about them that day. A card is drawn only on the person's own pages.
- **Nothing is read in a view-as session**, and a read that fails draws no card.
  What Home and My programmes may show for a place is held by `MAY_SHOW` in
  `tests/applications-place-in-the-member-area.test.mjs`; the card is its third
  entry.
- **A survey after an event has no card.** It reaches people by its email and
  its QR code, and a card's lines are a programme's; a row of one is never
  "theirs" here (`stillTheirs`).
- **A check-in's card** says "A check-in for you" and when it closes ("Closes
  Wed 18 Nov, 11pm", or "Closes 11pm" on that day), while it is open and the
  person's seat on its run is live and told.

### The survey at the end, on its programme's pages

The survey at the end goes to everybody still on the programme at its end,
finished or not, and its programme's own pages draw it as "The survey at the
end", by `EndSurveyCard` in `src/features/surveys/cards/`:

- **On Home in the run's last week** (the reader's own calendar's last taught
  week), while it is theirs to answer: when to answer it (at the end of
  tonight's session, or of the last session on its day), the same questions as
  week 1 then how it went, how long, that the facilitators leave them the time,
  "Open the survey" and when it closes. It is the card `surveysWaitingFor`
  answers, moved from the top of Home to its place in the programme's cards,
  so it is never drawn twice.
- **On the programme page once the programme is over**: while it is theirs to
  answer, what it asks, how long and when it closes, with "Answer it"; once
  they have sent it, "Your survey at the end", the day they sent it and the
  day their name comes off it (`endSurveyFor`).

What it says of the survey comes from its own record (`atTheEnd` on the
card): its questions and minutes, how many questions it shares by id with the
survey it pairs with ("the same 9 questions as week 1"), and its closing day.
Nothing of anybody else's is read: never how many others have answered. There
is no "then and now" page.

## The leaving survey

Confidential, like every survey on the site (Zach: "to allow us to do better
... technically optional but we have good reason to ask"). One per programme,
made by an admin from New survey's "Leaving a programme", from its own
template (`templateItems("leaving", ...)`): three questions, all required, about a minute,
written in the voice they were designed in, for Zach to change before it is
used. Its ids (`q_leave_why`, `q_leave_stay`, `q_leave_again`) are the same in
every programme and are none of the stages', so leaving surveys compare with
each other and with nothing else.

- **It pairs with nothing**, and the stages still pair with each other.
- **It has no closing day.** It takes answers from when it is opened until an
  admin closes it by hand (`isOpen`).
- **Nobody presses send.** An admin **opens** it on its Open tab
  (`POST /api/surveys/[surveyId]/open`, `openLeavingSurvey` in
  `src/lib/surveys/leaving.ts`), which fixes its questions and words and the day
  names come off, as a first send does (`firstSentAt`), claimed once. Send,
  Remind and an email's test are refused for it in a sentence. Its test link
  is made with it, so an admin can see it as people will before opening it.
- **Its box** is the confidential box as first designed for leaving, with the
  words that called it anonymous replaced by what confidential means here:
  only admins see who said what, the lead sees totals and comments and never
  names, facilitators never see the answers, nothing said changes the
  person's account or a future application, totals may go in reports to the
  committee and Kairos, and the name comes off two years after the programme
  ends, as for every survey.

**Reaching it.** Somebody who leaves the programme by their own hand, by
either door ("Leave the programme" or "I can’t make it", the one `leaveRun`),
while the leaving survey is open, gets their own row on it as they leave,
after the leave has committed (`reachLeaver`), with the secret in their own
link, counted once on the survey (`reached`). A second leave makes no second
row, so each person answers once per programme. Then:

- **The leaving email** (the existing one, transactional) links their own link
  in words that say it is confidential, in place of the outside form
  (`config/courses.dropOutFeedbackUrl`), which it offers only where no leaving
  survey reached the person: an open run, a programme with no open leaving
  survey.
- **The page that says they left** (`LeftProgramme`, and the notes and reading
  list pages, which draw it for somebody who left) draws its card, "Tell us
  why", while it is theirs to answer (`leavingSurveyCardFor`), and once they
  have answered, only that they left. Home and My programmes draw it as "A
  survey for you", as any waiting survey.
- **Nothing reaches anybody who did not leave.** Somebody staff took off the
  programme is not reached: they did not choose to leave, the run closes to
  them, and they get no leaving email. Nobody presses send, and nobody is
  reminded.

**On an intake of a per-course term** (a course that takes its own
applications) the leaving survey is a course's own, keyed by the term's id
and the intake's, and the site makes it with the course and opens it the
first time it is needed, so no admin has to remember (the owner, 27 Dec
2026): when somebody leaves by their own press, or when a member of staff
opens the take-off dialog. While the course has no dated sessions yet it is
made and waits (the day names come off is fixed when it opens, and a course
just added has no first day and no groups). One function,
`ensureCourseLeavingSurvey` in `src/lib/surveys/courseLeaving.ts`, safe to
call again, is called where the course record is made (adding a course to a
term, once that has committed), where somebody's leaving is recorded on such
a course (`leaveRun`, before the leaver's own link is made, and the run's
remove route for taking somebody off or recording that they left, after the
commit), and in that route's question, just before it reads whether one is
open, so the first person staff take off is offered it as everybody after
them is (the one thing that question writes; a combined form's question
writes nothing). It makes the survey at an id worked out from the term and
the intake, so two calls make one, with nobody named as its maker; opens it
in the same write once the course's last session can be dated, and otherwise
leaves it for the next call to open. It does nothing once the course has one
open, or one an admin closed by hand, and nothing for a combined form's
programme. New survey makes it at the same id, from the same words. Nobody is
emailed by any of it.

- **Its questions** are a course's own (`courseLeavingItems`), the same for
  every such course and never a question set's: "What got in the way?" (tick
  any, the programme's seven options), "What would have helped?" ("Anything
  we could change, however small."), and "Would you take part in a NAISI
  programme again?", under the programme's ids, so every leaving survey
  compares with every other.
- **Its box** opens with the line the owner approved, in place of the two
  that say who reads a programme's: "NAISI’s admins read your answers with
  your name. [Lead], who leads [course], reads them without it; on a small
  course they may be able to tell whose they are." (`courseLeavingTopLine`;
  with no lead who stands, its first sentence alone). The rest is the
  programme's leaving box.
- **It reaches** somebody who leaves the intake's run by their own hand as
  above, and, on an intake alone, somebody staff take off when whoever takes
  them off chooses to send it (the take-off's box starts ticked for "has
  left" and unticked for "We’re taking them off"), by the same `reachLeaver`
  (`src/lib/surveys/leaving.ts`). Who reads it stays as for a programme's:
  admins with the name, each opening recorded, and the course's lead without
  names.

## Check-ins at the end of a session

A two-minute survey at the end of one session of one group (a fellowship's or
an incubator's weekly meeting, never an event's door): in the session's last
ten minutes the group's facilitator opens it from the register, everybody the
register marks there gets it on their phone while the facilitator goes round
the room, and it closes by itself at 11pm the next day, so somebody who reads
the email the next morning can still answer. Confidential like every survey.
The code: `src/lib/surveys/checkIns/` (the rules in `model.ts`, the questions in
`template.ts`, the words in `words.ts`, opening in `open.ts`, closing in
`close.ts`, somebody marked later in `lateMark.ts`, the register's card in
`facilitatorView.ts`, the page in `answerView.ts`, the admins' pages in
`adminView.ts`, the lead's weeks in `leadView.ts`, which check-ins each
week has, fixed the first time it is whole, in `weeks.ts`, an admin's table of
the week's sessions in `weekTable.ts`, the reminder to a group's facilitators
in `facilitatorReminder.ts`, and the reminder the morning after in `remind.ts`),
`src/app/api/courses/groups/[groupId]/check-in/` (the routes),
`src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/check-ins/remind/`
(an admin's Remind), `src/features/courses/register/CheckInCard.tsx` (the card),
`src/features/surveys/lead/ThisWeeksCheckIns.tsx` (an admin's table),
`src/lib/scheduler/jobs/surveyCheckInWeeks.ts` (the job that fixes the weeks)
and `src/lib/scheduler/jobs/surveyCheckInReminders.ts` (the job that sends the
reminder the morning after).

- **Its own kind on the same records.** A `surveys` document with `kind:
  "checkIn"`, its audience `{ kind: "checkIn", roundId, programmeId, groupId,
  sessionKey, weekNumber }` and its session as it was when it opened
  (`checkIn`). One per group per session, at an id worked out from the session
  (`checkInSurveyId`), so two presses make one. Its rows and answers are
  `surveyPeople` and `surveyAnswers` as every survey's, and an answer keeps
  exactly what every survey's does. Every reader that tells kinds apart asks
  `isCheckIn`, so none reads it as a programme's before survey: no consent box,
  no quote tick, and the lead's survey pages never read it (`LEAD_READS`): the
  lead reads check-ins only a whole week at a time, floored (below).
- **Who opens it**: the group's live facilitators and admins, the register's
  own gate (`gateGroupRegister`), never the programme's lead, who reads the
  register and runs no session. `POST /api/courses/groups/[groupId]/check-in`
  with `{ session, people }`, view-as refused first. Refused, each in a
  sentence, for a session the group does not hold, one that cannot be dated,
  one cancelled through "Change a session" or marked as not held, before the
  session starts, once its window has passed (11pm the day after the
  session), with nobody marked there, for a run no programme names, and when
  the number on the button is not the register's now (nothing is opened and
  the answer carries the new number).
- **On an intake's run**, a check-in opens exactly as on a programme's: the
  opener asks `checkInProgrammeOf` (`src/lib/surveys/checkIns/programme.ts`),
  which reads the run's naming from both kinds of term and the term through
  the hub's door for either kind (`loadTermForHub`), and the register's card
  asks the same question. The check-in carries the intake's own course name,
  its audience is keyed by the term's id and the intake's, the confidential
  box names whoever leads the intake (`readRunLead`), and it reaches the
  register's told rows as on any run, so somebody asked to accept their group
  who has not answered, whom a facilitator's register does not show, is not
  reached by it until they accept. Its email, its reminder the morning after
  and its weeks are a programme's.
- **Opened late, by an admin**: once the window has passed, an admin (and only
  an admin: facilitators keep the window) may open it from the programme's
  Check-ins view, up to 48 hours from the end of the session, saying so
  (`late: true`); a late one closes at 11pm on the day after it is opened, and
  its email does not call the session fresh (`openingAt` in `model.ts`). An
  admin's Open after the window, or `late` while the window is open, is
  refused with what to do instead, so nobody opens one that closes when they
  did not see; `late` from anybody else is refused before anything is read.
- **Who it reaches**: the people the register marks present, late or left
  early, among its rows Publish has told (`loadToldRegisterMembers`, whoever
  presses: an admin's register also shows people Publish has not told their
  group, and the check-in never counts or reaches them), never the group's
  facilitators, a facilitator holding a place included; at most forty, a
  register's own cap. Each gets their own row, with their own link, written
  with the check-in in one batch, then one notice (surface `course-check-in`,
  `docs/notifications.md`) at their account's address, whatever their settings
  say, signed by whoever opened it. No test first: its words are fixed, and it
  opens in the room. Two a London day per group. Its one reminder is the
  morning after (below).
- **Somebody marked there later**, while it is open, gets a row as they are
  marked (`reachLateMarks`, called by the register's marking route after it
  keeps the mark) and no email; the rows made are counted as one `joined`
  press, so its rate is of everybody it reached.
- **Three ways in**: the email's link; Home and My programmes' card ("A
  check-in for you", while it is open and their seat on the run is live and
  told, `surveysWaitingFor`); and the code the facilitator shows the room
  ("Show the QR code"), which opens `/learn/<run>/survey/<id>` signed in. The
  code is drawn on the screen only (`src/lib/qr/pageCode.ts`), never printed or
  downloaded, so it encodes the page itself rather than a short link.
- **When it closes**: at 11pm on the day after the session's London day
  (`checkInWindow`; one an admin opened late, at 11pm on the day after it was
  opened), by `closesAt`, which `isOpen` reads like every survey's; or earlier
  by "Close it now" on the register or on the programme's Check-ins view
  (`POST .../check-in/close`, asked once, never undone), or an admin's Close on
  its Opening tab.
- **Its questions**, from the group's own copy of the week the session is
  about (`checkInItems`), in the words of the check-in's question set as it
  opens (`checkInSetItems`; "Question sets", above): how useful the session was (1 to 5, "Not at all" to
  "Very"), the most useful thing, what could have gone better (optional, on
  `NOT_FOR_EVERYBODY`), what was unclear (the week's parts by their own ids, so
  answers count by part across groups, "Something else", and "Nothing was
  unclear", a `noneIds` option, so the question stays required and the totals
  tell nothing unclear from skipped), how much of the week's reading they did
  (None, Some, Most or All, asked only when the week has a source on its path),
  and how confident they feel about the week's topic now (1 to 5, "Lost" to
  "Could explain it"). Fixed ids (`q_ci_*`); fixed when it opens.
- **Its page** (`checkInSurveyFor`): "Check-in · 2 minutes", "How was week
  3?", "Group C, today at 3pm." (the day and time on any other London day), the
  confidential box at the top, the questions on one page, "Send check-in", and
  "It closes at 11pm on Wed 18 Nov. Once sent, your answers can’t change." (the
  day left out on the day it closes). The box: only
  admins see who said what; the lead, by name, sees totals and comments
  without names; the facilitators see the group's totals, never the person's
  answers; and the day the name comes off.
- **What its group's facilitators see** (`checkInRegisterView`, the one
  floored view, `GET .../check-in?session=w03`, the register's own gate):
  within its window, before it opens, "Open it for the 6 here" counted from the
  register as it is tapped, among the rows the route says it can reach; while
  it is open, "4 of 6 have sent it", never who,
  the code and "Close it now"; once it has closed, its totals from three
  answers (`TOTALS_FROM`: usefulness and confidence on average, how many of
  how many answered, how many did most or all of the reading, the parts named
  unclear with how many named each), below that "2 of 6 answered. Too few
  answers to show.", never a comment; and beside it the group's latest closed check-in before this
  session's, the same way. The short answers are never read for it.
- **What admins see**: each programme's Weekly check-ins row on Numbers ›
  Surveys, opening on its check-ins and on Make a chart across them (below),
  each with a survey's own pages: Results, Make a chart, Answers, one
  person's answers (a check-in among them, week by week, the opening recorded
  first), the questions (fixed, said so) and the logged download. In place of a Send tab, an Opening tab: who opened it, when and
  for how many, how many
  more were marked there after, and when it closes, with Close. Send, Remind,
  a test, the questions' editor and the questions left blank each refuse a
  check-in in a sentence.
- **What the programme's lead and admins read**, on the programme's Surveys
  tab (below): its Check-ins view and the Overview's figures, by
  `readProgrammeCheckIns` (`src/lib/surveys/checkIns/leadView.ts`), which an
  intake's weeks are read by too, with the term's id and the intake's as its
  keys and every rule below unchanged. A week,
  never a group: nothing of it until it is **whole** (`weekIsWhole`: none of
  the week's check-ins is open and none can still be opened: a session with a
  check-in can have no other, so the week waits for that one to close, and a
  session of the week with none, dated and not called off, keeps it waiting
  until an admin could no longer open one late, 48 hours after it ended, so a
  late one joins its week) and its check-ins are **fixed** (below), then every
  group's answers together (`leadWeekOf`), totals from three answers
  (`TOTALS_FROM`) and comments from five (`COMMENTS_FROM`), the comments in
  the order of their words. Below three it says how many answered and that
  totals show from three, so nobody can be worked out. A share of a smaller
  slice than the week (the reading question, asked only where the week had
  something to read) shows from three answers to it. Nothing of a week that
  is not fixed is read at all, not even how many have answered so far, so no
  group's answers can be had by reading the week before and after its
  check-in closed. An admin also has a row for each group's check-in (when
  its session started, how many answered of how many it reached, open or
  closed), with the way to its Results and Answers on the admins' own
  pages; the lead never has those rows. One count: the facilitators' totals
  and the lead's week both count answers through `tallyOf`, and the comments
  are each check-in's Results' own.
- **A week's check-ins are fixed when it first shows.** On every tick the
  scheduler's `surveys-check-in-weeks` job
  (`src/lib/scheduler/jobs/surveyCheckInWeeks.ts`) looks at every run exactly
  one programme or intake names, on a term of either kind (`listTermsForHub`),
  the rule a check-in is opened by, and records, for
  each week that is whole, has begun (a session of it has started, or it has
  a check-in) and is not fixed yet, which check-ins the week has: a
  `checkInWeeks/{runId}__w03` document holding their survey ids
  (`freezeWholeWeeks` in `src/lib/surveys/checkIns/weeks.ts`, created once,
  so two ticks at once fix it once). The lead's views read only fixed weeks,
  and only the check-ins each was fixed with, so a week shows from the first
  tick after it is whole (the scheduler ticks every 15 minutes; the words say
  "shortly after"), and stays as it first showed whatever its sessions do
  afterwards: a check-in opened for it later, because a group's session was
  dated, moved or put back after the week was fixed, never joins it. An
  admin's row for such a check-in says "Not counted in the week above: it
  opened after the week had already shown."; the lead is never told. A week
  is not fixed before it has begun, so a run whose groups have no times yet
  has nothing fixed early, empty, for weeks still to come. No page or route
  writes the record: the job is its one writer
  (`tests/get-handlers-readonly.test.mjs` names both its helpers). **The job
  registers on**, as `surveys-names-off` does: it emails nobody, and while it
  is off no new week of check-ins shows to any lead (each shows at the first
  tick once it is on again). A run being destroyed is left alone.
- **Names come off** on the day the survey says, two years after the run's last
  session, by the same job: it finds every survey due by its day
  (`surveysNamesDueBy`), so the check-ins the list of surveys leaves out are
  found too. An account's deletion takes its name off its check-in answers and
  deletes its rows, as for every survey.
- **This week's check-ins, for admins**: above the weeks on the programme's
  Check-ins view, an admin (and never the lead, who reads a whole week and
  never a group's alone) has a table of one week's sessions
  (`readWeekTable` in `weekTable.ts`, drawn by `ThisWeeksCheckIns`): the week
  the run is in, or another chosen with `?week=`, a row for each session of
  each of the run's groups that still meet. Each row says the group, when the
  session was, its register (not taken, being taken, finished or pushed in
  the register's own word, or that it didn't happen), its check-in (not
  opened, open until when, closed) and how many answered of how many it
  reached, counted as its Results count them; never a name or an answer.
  And what an admin can do, each through the route that already does it:
  open it for the people the register marks there (the open route's own
  count, from the register's told rows), late once its window has passed
  ("Open it late for 6 people", with when it would close), or, with nobody
  marked there, the way to the register; close it now; and remind the
  group's facilitators (below). Drawing it writes nothing.
- **Remind the facilitators** ("Remind 2 facilitators", an admin's press on
  that table; `POST /api/admissions/forms/[roundId]/programmes/[programmeId]/check-ins/remind`
  with `{ groupId, sessionKey, emails }`): once a session has ended, when its
  register is not finished or its check-in has not been opened while its
  facilitators can still open it (`reminderNeedOf` in `facilitatorReminder.ts`), one email to
  each of the group's live facilitators (standing behind the role, with an
  address, not on the do-not-email list) saying what is not done, with the
  way to the register, signed by whoever pressed. Transactional: about the
  session they facilitate, owed to them by the press, so it reads no
  notification row (`docs/notifications.md`). The number on the button is
  the number emailed, or nothing goes. At most once a session a London day:
  the press claims `courseNudges/cinudge__{runId}__{groupId}__{sessionKey}__{dateKey}`
  first and gives it back when every send fails. An admin's alone: the
  programme's lead is refused before the run is read. No answer, no count of
  who answered and no meeting link is ever in it.
- **The reminder the morning after**: at 9am in London the day after a
  session, the `surveys-check-in-reminders` job (which ships switched off)
  sends one notice to each person an open check-in reached who has not sent
  it, whose seat on the run is still live and told (the Home card's own test,
  `onTheRun` in `src/lib/surveys/seat.ts`), with their own link: surface
  `course-check-in-reminder`, about their own programme like the reminders
  before a session, whatever their settings say. Only for a check-in opened
  on its session's own London day: one opened the next morning, or late by an
  admin, sent its own email then. Once a person, by a scheduler marker
  (`ciremind__{groupId}__{sessionKey}__{uid}`) claimed before the send;
  somebody who answered first or left is stamped with why, and twelve hours
  late it is stale. Their row is stamped with when they were reminded, and
  the check-in still reached the same people: a reminder is no send.
- Guards: `tests/surveys-check-ins.test.mjs` (the rules, the floors, and every
  route, page and card as every kind of caller),
  `tests/surveys-check-ins-week.test.mjs` (an admin's table, Remind and the
  reminder the morning after, as every kind of caller, and every file that
  reads the table), and the policy's confidential block in
  `tests/privacy-policy.test.mjs`.

## The admins' pages

Numbers › Surveys (`/admin/surveys`) lists every survey by what it is for,
on three tabs of one page, and New survey. The page asks `canRunSurveys`
before any tab reads anything; the code is `src/lib/surveys/hub/` and
`src/features/surveys/admin/SurveyList.tsx`.

- **By programme** (the page itself): a card for each of the term's programmes
  (`chooseTerm`, the term This term in numbers counts), in the form's order,
  with a row for every stage it will have, made or not: Before the programme,
  Weekly check-ins (one row from its check-ins, the weeks they were at and how
  many, opening in place on each one and, once there is one, on Make a chart
  across them), Facilitators' reports (how many
  questions a report asks, from the record's own list, and the way to the
  programme's page of reports; no report is read for it), At the end of the
  programme, and Leaving a programme, with the follow-ups once made. Each
  survey's row says when it went, how many of the people it went to have
  answered and when it closes, with Remind (and the number it reaches) while
  it is open, and leads to its Results, or a draft to its Questions. A survey
  at the end not sent yet says "Not sent yet · due at the last session, Wed 9
  Dec", the run's last session by the finishing record's rule
  (`readRunEndById`): programme surveys are sent by hand, so it is never said
  to be scheduled. Below them, every other programme with a survey or a
  check-in, the most recent first, with the rows it has, named as its form
  names it or, once the form has gone, as its survey kept it.
- **Events** (`?tab=events`): each survey after an event, the newest event
  first, its answers a count (never "of" anybody), and nobody reminded from
  here.
- **Question sets** (`?tab=question-sets`): the questions each kind of survey
  starts with ("Question sets", above), reading the stored sets alone and no
  survey.

Every survey is the way in of exactly one row on exactly one tab, whatever
its programme's term and whether or not its form is still there. A survey's
own head leads back to the tab it is on.

**Reports** (Numbers › Reports, `/admin/reports`, its own entry in the menu)
holds This term in numbers, Public numbers and Kairos, which were buttons on
this page's head. Each kept its page and its address beneath
`/admin/surveys` and leads back to Reports; the menu lights Reports on them
(`currentEntry`: an entry that leads into one admin section is never lit on
another section's page). Reports reads nothing itself.

Each survey has five tabs: **Questions** (the editor until it is sent),
**Send** (above), **Answers** (every answer in one table, with names, for
admins only, and the spreadsheet; below), **Results**, and beside it **Make a
chart** (below).

**Results** are made on the server and never carry a name. Every question is a
chart (`src/lib/surveys/charts.ts`, from the totals `results.ts` counts): its
bars in the theme's accent, one colour whatever they count, with each bar's
words and its count and share written outside it ("7 · 47%"), a scale from its
top point down with its two ends in their words ("5: Loved it"), one group of
bars per line of a grid, a percentage or a number by its bands. Comments are
listed by their words, never in the order they came, the first five and the
rest behind "Show all". Every number has its
n beside it and the share of the people the survey was sent to (taken from the
survey's own record of each send, so it outlives names coming off); for the
leaving survey, which nobody sends, of the people it reached as they left
(`reached`, kept the same way). For each
kind: a choice's count per answer, and a scored one's average or total ("6.4
FTE in all"); pick any then which mattered most counted on its own; a scale,
a percentage or a number by its counts or bands, average, middle value and
spread, and 0 to 10 with its net promoter score; a grid line by line; comments
in full. A survey that pairs with an earlier one shows, under each question
the earlier one asked the same way, **Before and now** for the people who
answered both times, paired by person on the server (`src/lib/surveys/change.ts`):
who moved up, stayed and moved down with the averages and middle values, a
grid's lines, or a choice's counts then and now. A question with a look-back
in the same survey shows **Looking back** beside it the same way. The before
survey also shows how many said yes to follow-ups. A switch leaves out
before-survey answers sent after someone's first session, on its own Results
and on the before side of every later stage's comparison.

**For admins only, on the Results tab**:

- **Filters**: Who (everybody who answered, or one group, by the group the
  person has been told on the run, the groups in the one order of a run's
  groups, `compareGroupsByMeeting`, or nobody's group), on a programme's
  survey; Came as (members and guests, members, guests), on a survey after an
  event. Held in the page's address, so the charts, See who and the file of a
  question count the same answers (`src/lib/surveys/resultsFilters.ts`). None
  once names have come off. Narrowed results say whose they are ("5 answers
  from Group A.") and every rate is of those answers.
- **"See who (7)"** behind each bar and **"Whose is this?"** beside each
  comment (below, "Names on a survey's own pages").
- **"Download this question"**: its totals and comments as a file
  (`GET /api/surveys/[surveyId]/totals?question=`, `questionFile.ts`), built
  from the very result its chart is drawn from. It names nobody, so it is not
  a recorded download. **"Download the chart"**: the bars as a picture, drawn
  in the admin's browser from what the page holds; nothing is asked of the
  server.

Not drawn: a choice of chart ("Chart: bars"), since bars are the one kind
there is.

**Make a chart**, for admins only (the programme's lead never has it, nor any
figure by group): one question drawn as an admin chooses, on a survey's own
tab (`/admin/surveys/<id>/chart`) and across a programme's check-ins
(`/admin/surveys/check-ins/<form>/<programme>/chart`, from the programme's
Weekly check-ins row on Numbers › Surveys, and from each check-in's own
tab). The model is `src/lib/surveys/chart.ts`, pure; the reads are
`chartLoad.ts`; the components `src/features/surveys/chart/`.

- **Question**: every question that draws as bars, a survey's by its number as
  its Results list it, a check-in's by its words (its number moves with the
  week). Comments are not charted: Results list them.
- **Show**: Counts, Shares, or the Average where the question has one (a
  rating, a scale, a grid by its lines, a number, a percentage, a choice that
  scores); for check-ins every one of them by week: an average a column a
  week, a dot for a week with no answers, and counts or shares a run of bars a
  week that any check-in asked the question in.
- **Split by**: nothing, one chart; or Group, one chart each, every chart on
  one scale (an average on its question's own, 1 to 5 for a rating; counts on
  the largest count drawn; shares on 0 to 100%). The first four groups are
  drawn and the rest are behind "Show all 11 groups", a press that needs no
  script. A survey's groups are the Results' Who filter's (the group the
  person was told on the run, then nobody's group); a check-in's group is the
  group whose session it was, so no seat is read, and its groups are the run's
  that still meet in their one order, then any group a check-in was opened for
  that no longer meets.
- **Who**: the Results' own filter, with its keys (`?who=`, `?as=`): everyone,
  one group, or nobody's group on a programme's survey; members and guests,
  members or guests after an event; everyone or one group across check-ins.
  None, and no split, once names have come off.
- **One count.** Every figure is counted by the Results' own counting
  (`surveyResults`, `chartGroupsOf`): a chart of everybody's answers to a
  question is its Results counting every answer (the before survey's switch
  that leaves some out is the Results' alone), a group's chart is what Results
  show under Who for that group, and a check-in week's average is the average the programme's
  lead's week counts (`tallyOf`) over the same check-ins. A week's question is
  every group's copy put together, a part once by its id, "Something else" and
  "Nothing was unclear" last.
- **No floor.** An admin's chart shows small counts, as an admin's Results do.
  It counts every check-in of the programme as it stands, open ones and one
  opened after its week was fixed included. The floors the facilitators and
  the lead read check-ins behind are theirs, and neither reaches a chart.
- **"Download the chart"**: every chart, those behind the press included, as
  one picture drawn in the admin's browser. **"Download the numbers"**: the
  chart as a spreadsheet (`GET /api/surveys/[surveyId]/chart`, `GET
  /api/surveys/check-ins/[roundId]/[programmeId]/chart`, `chartNumbersCsv`),
  built by the same reads and the same model as the page. Both name nobody, so
  neither is a recorded download; drawing the page reads no name and writes
  nothing. Guards: `tests/surveys-chart.test.mjs`.

**A programme's survey results for its lead** are at
`/admin/admissions/forms/<form>/programmes/<programme>/surveys/<survey>`, under
the programme's head and linked from its Surveys tab (below): the same results,
for the programme's lead and admins (`loadHubProgrammeRun` first, for a programme
or an intake of a per-course term alike, a reviewer told in a sentence), from the first answer, never a name, each question's comments
listed by their words and not in the order they came, so their order says
nothing of when, or after whom, each was written, and without the admins'
switch that leaves out answers sent after someone's first session (a smaller
set beside a larger one). The lead reads the same charts, and never a filter,
"See who", "Whose is this?", a download or the key of a bar or a comment: the
page asks `resultsView` for none, and hands the charts no admin's part. The
lead reads every kind of survey the programme
has of its own: before it, at its end, the follow-ups and leaving
(`LEAD_READS` in `src/lib/surveys/leadResults.ts`). A survey after an event is
no programme's, and another programme's is not this one's: each is answered
in a sentence. A check-in is never one the lead reads here: its weeks are on
the tab's Check-ins view, floored. The page sits under the tab's row of
views, with the view its stage is listed on current (Before; End for the
survey at the end and the survey about leaving; Follow-ups).

## The lead's Surveys tab

Each programme's tabs have **Surveys**, between Messages and Settings
(`/admin/admissions/forms/<form>/programmes/<programme>/surveys`), a link for
the programme's lead and admins and not drawn for a reviewer, whose tabs are
Applications alone. A survey's results there have no floor and show as answers
come in (a week of check-ins keeps its floors, below). Every page under it asks
who the caller is before it reads anything: the Overview, Before, End,
Follow-ups, one survey's results and the facilitators' reports through
`loadHubProgrammeRun`, which reads a programme on a combined form and an intake
of a per-course term alike; Check-ins through `loadProgrammeRun`, the combined
form's alone. An intake has no Overview or Check-ins view yet, though its
check-ins open and the `surveys-check-in-weeks` job fixes its weeks as a
programme's: an intake reads its check-ins and its reports on its Feedback
tab, which is in the Surveys tab's place on its bar (below, "The Feedback tab
on an intake"). The tab's own address forwards an intake's lead and admins
there, and Before, End and Follow-ups forward them to its The whole course;
Facilitators' reports (whole, with part one's notes about people) and one
survey's results still open here, their row of views drawing two for one
(`surveysViewsFor`): The whole course, once, in the place of the three that
forward to it (named and led to as the Feedback tab's switch does), then
Facilitators' reports; and Check-ins says there is no programme here. The admin area is closed during a view-as session,
and no page writes.

**Its views**, each an address under the tab, in a row each page draws once
its gate has answered (`SurveysViews` in `src/features/applications/surveys/`),
the one on screen current: **Overview** (the tab's own address), **Before**
(`/before`), **Check-ins** (`/check-ins`), **Facilitators' reports**
(`/reports`, the session reports, on a page of their own because they name
people: docs/courses-ops.md, "A facilitator's session report"), **End**
(`/end`) and **Follow-ups** (`/follow-ups`). The team's ratings of written work
have no view until they exist.

**The Overview**, made on the server by `leadSurveysOverview`
(`src/lib/surveys/leadOverview.ts`) and drawn by
`src/features/surveys/lead/SurveysOverview.tsx`, the same for the lead and an
admin but for who came (each sees the Attendance tab's count for them), and
nameless:

- **A card for each view**, each the way to it: Before, End and Follow-ups
  with their survey's count and closing day once it has gone out ("Not sent
  yet" before, with the run's last session for End); Check-ins with the
  answers over the weeks that have shown ("139 answers over 3 weeks");
  Facilitators' reports with the sessions held so far that a report is about
  ("31 of 33 sessions", the Attendance tab's facts: held, and started).
- **How useful the sessions were** and **how much of the reading people did**,
  week by week, a column a week of the run in the theme's accent with its
  figure on its cap, a dot for a week not shown yet; from the check-ins'
  weeks once each is whole and fixed, the Check-ins view's own weeks (the
  reading's share of everybody asked about it).
- **What was unclear** in a chosen week (`?week=3`, among the weeks that show;
  the latest by default): each part the check-ins named, with how many named
  it and their share of the week's answers, and beside it how many of the
  week's session reports named it; a part only the reports named is a row too.
  When an admin scheduled an explainer from that week's review, one line
  under it says so in counts ("The week 3 review has an explainer booked for
  four groups."), never its topic, a group, a name or anything of the review
  (docs/courses-ops.md, "Explainers").
- **Came to the session**, week by week, the Attendance tab's own count
  (`buildRunAttendance` for the same viewer) in its words ("50 of 54 came",
  "so far" while a register of the week is not finished).
- **The week's reports**: their average for how it went, and "Read the 10
  reports", to that week on the reports page.
- "Check-ins show without names. Admins can open who said what, and every
  opening is recorded."

Not drawn, because no record holds it yet: the share who ticked every
reading, the team's ratings of written work and a summary of what the reports
say.

**Check-ins**: the weeks of the programme's check-ins (Check-ins, above),
newest first, each with how many answered of how many its check-ins reached,
usefulness and confidence on average, the share who did most or all of the
reading, what was unclear, and from five answers what people wrote; for an
admin, each group's check-in under its week, and above the weeks this week's
check-ins, a row for each group's session with what can be done about it
(Check-ins, above). The lead has neither.

**Before, End and Follow-ups** draw what the tab drew before it had views, made
on the server by `leadSurveysTab` (`src/lib/surveys/leadTab.ts`) and drawn by
`src/features/surveys/lead/LeadSurveysTab.tsx` for its stage:

- **This programme's surveys**, each view its stage's: each of the programme's
  own surveys of the kinds the lead reads, once it has gone out (sent, or
  opened for the survey about leaving), with "29 of 32 answered · closed Wed
  4 Nov" and a way to its results. Before lists the before survey; End the
  survey at the end and the survey about leaving, then **Ratings** once the
  programme names a run and **What to keep, change and drop** (the anonymous
  form's answers) once the survey at the end has gone out; Follow-ups the
  follow-ups at 6 and 12 months. A view whose survey has not gone out says so.
- On End, **what changed**, once the survey at the end pairs with the before
  survey: how many answered both, C1 at stage 2 and up at each end
  ("Considering, planning or already doing it", "8 → 15 of 25") with who moved
  a stage, and C4's averages then and now with how many moved up. Beside it,
  **Beliefs about AI**, which reports and never targets, with a way to them at
  the start and the end. Once names come off, nothing pairs: it says so in the
  Results' own words and compares nothing, and every survey's totals stay.
- On End, **How it went**, once the survey at the end has an answer: Q1, Q2 and
  Q3 of the questionnaire, each an average with a bar per point or per line.
- On End, **The weeks**: the sources people rated on the week pages, up to
  three highest and the lowest, from the retrospective's count and its floor
  (an average shows from three ratings).
- On End, **Your facilitators**: the Facilitator line of "How valuable was each
  part?", for every group together, with the note that facilitators never see
  it.
- On End, **In their words**: every written answer's question of the survey at
  the end, five comments shown and the rest behind "See all", in the order of
  their words.

**One count each.** Every number on the tab is the one its own page shows,
through that page's reader: a survey's answers, its rate, its totals and
comments are its Results (`resultsView`, with the lead's order of comments),
and the Overview's cards are the views' own rows (`leadSurveyRows`);
"answered both" is the change view's pairing (`bothOf`); "considering,
planning or already doing it" is public numbers' count (`consideringOf` in
`src/lib/surveys/publicNumbers.ts`, which its own measure uses); moved up,
stayed and moved down, and the averages then and now, are the Results' Before
and now; the sources people rated are the retrospective's
(`readSourceRatings` in `src/lib/courses/sourceRatings.ts`, with its
projection of `itemId`, `rating` and `completed`, and `aggregateRetrospective`);
a week of check-ins is its check-ins counted by the facilitators' own tally,
its comments their Results' own; who came is the Attendance tab's
(`buildRunAttendance`, through its words, `cameWords`); and the reports are
counted from the records the reports page lists (`countRunReportsByWeek`).

**Nothing about a person** reaches the tab: no name, uid, email address, row
per person, who answered or who did not, and nothing of the check-ins by
group but an admin's rows. The lead never has the download with names (an
admin's alone). The session reports, which name people, are on their own view
behind the same gate; the Overview only counts them and leads there.

**Not drawn**, because no record holds it (the questionnaire replaced the
questions first drawn for it): each facilitator's own scores, the comments by
group and "Comments about facilitators are never quoted or put in reports".
How useful the sessions were, week by week, is drawn from the check-ins
instead (the Overview, above). Also not drawn: "Can be quoted" beside a comment
(not on Results either) and the report's download (the report is not built).
Where the design said "Results show once each survey closes" (Zach chose
otherwise), the tab says "Results show as answers come in, never with a name.",
and where it said "Anonymous totals" for the source ratings, "totals, never a
name" (ratings are kept with the account).

**The spreadsheet with names** ("Download all answers", on the Answers tab;
`POST /api/surveys/[id]/export`) is one row per
person who answered and one column per question (and per line), choices in their
words, never an address. It is a download the site records before it hands it
over (`dataExports`, kind `survey-answers`, scope `surveyId` and `roundId`), and
it is refused when that record cannot be written.

## The Feedback tab on an intake

An intake of a per-course term has **Feedback** on its bar where a combined
form's programme has Surveys (`intakeTabs`, from the day its groups go out),
at `/admin/admissions/forms/<term>/programmes/<intake>/feedback`. A combined
form's programme has no Feedback tab (its pages say there is no programme
here) and its Surveys tab is unchanged.

**Who opens it** is the Surveys tab's gate (`openFeedbackTab` in
`src/lib/surveys/feedbackTab/frame.ts`, through `loadHubProgrammeRun`): an
admin and that intake's lead and co-leads, each while they stand
(`leadsWithStanding`). Its reviewer is told it is the lead's and admins';
anybody else holding no role on the term is told there is no programme here, and facilitators and the people taking part are sent away by
the admissions pages' gate. The admin area is closed during a view-as
session.

**Three views**, a switch at the top, each its own address: From participants
(the tab's own), From facilitators (`/feedback/facilitators`) and The whole
course (`/feedback/course`, where one constant says: `WHOLE_COURSE_SEGMENT`
in `src/lib/surveys/feedbackTab/paths.ts`). Under the switch of the first
two, **the line of weeks**: one tile a
week that has a session, each with how many answered its check-in (once the
week is fixed), how many of its sessions' reports are in (one report a
session, counted by `reportedSessionsByWeek` as "Not in yet" counts them), and "This week",
"Opens" with the day, or what is new; the chosen week (`?week=2`, else the newest
week whose check-ins are fixed) open below. On a phone the line scrolls
inside its own row.

**From participants** (`src/lib/surveys/feedbackTab/participants.ts`) reads a
week of check-ins only once it is fixed, for an admin as for the lead, with
ONE SET OF FLOORS, whatever `leadWeekOf` answers: totals from three answers
and comments from five, counted as people who answered the week; each choice
question as bars with numbers and its summary line (how many chose the top
two of a rating, how many did most or all of the reading, and "People could
choose more than one section"); the
comments under "In their words", every group's together in the order of
their words, never a name or the time of one answer; and the way to the
week's reports. A week not fixed says "No check-in for this week yet." and
nothing of its answers, not even how many. An admin also has "Each group’s
check-in", one press away, leading to each check-in's results on the admins'
own pages. On a phone each question after the first is folded to one bar,
and the week's reports sit under it as rows.

**From facilitators** (`src/lib/surveys/feedbackTab/facilitators.ts`) reads the
week's reports through the reports page's own reader, a card a report: those
that want a hand first, then the new, then the rest by group, then each
session of the week that has ENDED with no report on it ("Not in yet"): a
report answers for its own session, so a group that meets twice in a week
with one report in still shows its other session, and the week's line ("{r}
of {g} reports are in.") counts the same sessions. A report in two parts
draws part two alone: how it went, what the lead should know (naming every
lead who stands, in one list, through `leadFirstNames` and `leadsInWords`),
and whether the facilitator wants a hand with what would help; never part one's notes about people. An older report of
the eight questions draws today's card. Each card carries an empty named
place for its next press (`followUpSlot`, `remindSlot`). There is no "Write
to" on a card: Messages does not open with one person chosen.

**New since you last looked** is kept per reader per run in
`courseLookedAt/{runId}__{uid}` (`src/lib/firestore/courseLookedAt.ts`):
`{ runId, uid, feedback: { participants, facilitators, course }, updatedAt }`,
when each view was last drawn for that reader before they left it, and
nothing else. Each view's page draws a beacon (`LookedAtBeacon`, its timing
in `lookedAtWatch.ts`), handing it `drawnAt`: the server's own moment of that
draw, in milliseconds, taken before the page reads anything. When the reader
LEAVES the view the beacon sends `POST /api/courses/runs/[runId]/looked-at`
with `{ view, drawnAt }`: on a move to another page or to the tab's other
view, or on the page going away (closed, reloaded, or left for another site);
never when the browser tab merely goes hidden, so a reader who switches to
another tab or app and comes back keeps every week's New. Once for each
mount, and only after the view was in front of its reader, so a link
preview, a prefetch or a tab never shown marks nothing. A press of a week
changes only `?week=`, and the beacon stays mounted through it, handed the
newer draw's moment, so what is new stays new for the whole visit, whichever
week is opened, unless another tab of the same view is left meanwhile. The look is the moment of the LAST DRAW, never of the
leaving, so a report sent or a week fixed while the view stood open is still
new next time. If the post never arrives (a phone locked on the page and
never woken), what was new is new again next time. The route refuses view-as
first, then checks the session, then the body (a `drawnAt` that is not a
whole number of milliseconds, or is later than the route's clock, is the
same 400 as a missing view), then the tab's gate (every refusal the same
404); it stores the earlier of `drawnAt` and its own clock on the caller's
own record, and never moves a stored look back (an older moment writes
nothing). A value from a browser therefore moves only the reader's own
record, and never past the route's clock. No GET writes it. What is new, ONE RULE FOR EVERY READER, an admin
or a lead: on From participants, a week fixed after the reader's last look
there, with all of its comments or none (its tile says how many comments, or
"New" where none are drawn). Nothing on the tab is worked out from when one
answer came: a week is drawn only once fixed and no answer reaches it after
that, so one answer's time could never say what the reader has not seen, and
marking one comment would hint at its group. On From facilitators, each
report sent after the reader's last look there. The record is closed to every browser (`firestore.rules`), deleted
with its reader's account (`deleteCourseLookedAtOf`, one equality on `uid`)
and with the run's destroy (by `runId`).

**The whole course** (`src/lib/surveys/feedbackTab/course.ts`, drawn by
`src/features/applications/feedback/course/WholeCourse.tsx`) has no line of
weeks and reads nothing from the address but the term and the intake, behind
the same gate. Nothing new is stored, and nothing on it is marked new. What
it draws, and who is handed it:

- **Before the course**, for the lead and admins: the intake's before survey
  once it has gone out, how many answered of how many it went to, and the
  questions the survey at the end asks again (its own once made, else its
  template's), each as totals from its Results (`resultsView`, with no floor,
  as on the survey's own page), folded; "Read every question" leads to the
  survey's results under the Surveys tab. "Not sent yet" or "Not made yet."
  otherwise.
- **After the course**, for the lead and admins: the survey at the end, made
  or not, sent or not, with how many answered; once somebody has, each
  question asked both times with how it changed for the people who answered
  both, in the Results' own words (`change`), or the Results' sentence once
  names have come off. Before that, what will show, with "An anonymous form at
  the end asks what to keep, change and drop." only where the course has its
  anonymous form taking answers (`anonymousFormLinkFor`, whose link is not kept). "See the questions" leads an admin to the
  admins' page of its questions; the lead has no such page.
- **How each reading landed**, for the lead and admins: each reading somebody
  rated on the week pages, by week, "Rated {average} of 5 by {n}" from three
  ratings, else "Shows from 3" and how many so far (`readSourceLandings` in
  `src/lib/courses/sourceRatings.ts`, the retrospective's count and floor).
  A reading nobody rated is left out; with none rated the card is not drawn.
- **Anonymous feedback**, for ADMINS ALONE: every kept entry naming the
  course (`readKeptNaming` in `src/lib/societyFeedback/admin.ts`: two
  equalities on the entry's course, never the admins' page's window of the
  current term, so a course of an earlier term reads its own), in the order
  the admins' page lists them, their words and nothing else (no day, id,
  note or mark). Nothing of it is read for the lead, and the lead's page has
  no such card.
- **Why people gave a place back or left**, the leaving survey's written
  answers from the first, in the order of their words, never of when they
  came. An admin reads each with "Whose is this?" (`SeeWho`), which names its
  writer only through the survey's own route, the opening recorded first; the
  answer's id is the only thing beside it. The lead reads the words alone,
  with no name, key, survey id, week, time or group and no press, as the lead
  reads them on the survey's own results page and as the leaving survey's
  box tells the person who leaves (the course's leads read the answers
  without the name). Both read how many gave a place back before the course
  began, from the intake's People list (`loadEverybodyOnIntake`, its own
  gate), a count only.

Nothing on it carries an answer's time or day. Its beacon is mounted as the
first two views mount theirs, once, with no key, and is handed the draw's
moment (`drawnAt`, taken before the page reads anything) as theirs are. `tests/feedback-course.test.mjs`
holds it as every reader, with a co-lead who stands and one whose standing has
ended, walks what its loader hands each reader against a list of its keys,
both ways, with a red case, and holds the forwards.

**Home's Feedback card** on the intake's home (`loadHomeFeedback`): the newest
fixed week's check-in count, its reports, how many facilitators asked for a
hand, and one comment, the first of the week's in the order of their words,
only where the comments floor is met, with "One of {n} comments this week.
Only NAISI’s admins can see who said what."; then "Open feedback". No card until a
week is fixed.

`tests/feedback-tab.test.mjs` holds the tab as every reader, the floors, the
marks of what is new, the beacon, the record's deletion and Home's card, and
walks what the participants' view hands its page against a list of its keys,
both ways, with a red case.

## Public numbers

Numbers › Reports › Public numbers (`/admin/surveys/public-numbers`): an
admin picks numbers and quotes from a programme's own surveys and publishes
them as a "Last term" block on the public page of the course the programme is
tied to, and can take them down at any time.

- **Only the programme's own surveys** (`src/lib/surveys/publicNumbersLoad.ts`):
  its before survey, its survey at the end and its follow-ups, one per stage.
  Never the survey about leaving, a survey after an event, the anonymous form,
  the ratings or the Kairos report, even where they hold the same question ids.
- **The numbers** (`src/lib/surveys/publicNumbers.ts`, `MEASURES`): a fixed
  list, each a sentence true of the counting beside it, read by the
  questionnaire's fixed ids: would recommend it (Q1, 9 or 10 out of 10), getting
  what they wanted from it (Q3's average), considering, planning or already
  doing work on AI safety (C1 at stage 2 and up, at the start and at the end:
  `consideringOf`, the one count of it, which the lead's Surveys tab shows too),
  explaining the case and the main objections (C4's averages), knowing the field
  (C5's averages), knowing their next concrete step (C7's first line, agree and
  strongly agree), moved towards AI safety (A1) and took a concrete step (C9).
  Before and after count only the people who answered that question both
  times, while their names are on the answers. **Beliefs about AI are never
  offered**: they are reported, never targets (`MEASURE_QUESTIONS` never names
  C8, which holds "Not sure the risk is real", or C2).
- **No threshold** (Zach, 26 Oct 2026): every number is offered from its first
  answer, with its base beside it for the admin ("From 27 answers", "From the
  25 who answered both"), and the block's closing line says how many answered
  at the end and how many of them at the start too.
- **Quotes**: only comments whose writers ticked "You can quote this, without
  my name" (see The quote tick), folded to one paragraph, listed by their words
  and never by when they came. Nothing else of any answer is offered.
- **The record**, `publicNumbers/{roundId}__{programmeId}` (one per programme
  of a term's form; `src/lib/publicNumbers/model.ts`), server-only in both
  directions, holds exactly what is published: each number's figure, words and
  base, each quote's words, the heading, the line under each quote ("Autumn 2026
  fellow"), the closing line, the course, the term, the day of the run's last
  session (which orders a course's terms) and when and by whom. Never a
  respondent, an answer or a survey, so a published quote is linked to nobody
  and a later answer never moves a published number.
- **Publish** (`POST /api/surveys/public-numbers`): admins only, refused during
  view-as. It works the offer out again from the surveys and refuses (409) a
  pick it no longer holds, so what is published is what was previewed; it
  replaces the programme's record whole. **Take it down**
  (`POST /api/surveys/public-numbers/take-down`) deletes it.
- **The public page** reads it on the server through `fetchLastTerm`
  (`src/lib/publicNumbers/fetch.ts`), one equality on `courseId`, the latest
  term's, projected to the block's own fields (`blockOf`): no publisher, id,
  base or date reaches the HTML. Nothing published, no section; a failed read,
  no section. The block (`src/features/publicNumbers/LastTermBlock.tsx`) lays
  itself out by its own width, so the admins' preview shows it as a phone (390)
  and a computer (78% of 1440) will.

## One person's answers

Each name on a survey's Answers tab opens
`/admin/surveys/<survey>/answered/<who>`: that person's answers, usually for a
request to see or delete them. `<who>` is the person's uid, or on a survey
after an event `g_<signupId>` for a guest (`whoOf` and `subjectOf`).

- **Admins only**, never a programme's lead, a facilitator or a committee
  member: the page sits in the `(admin-only)` tree, which a view-as session
  closes, and the route it asks
  (`POST /api/surveys/[surveyId]/people/[who]`) refuses view-as first and then
  anybody but an admin, before the database.
- **The page reads nothing of the person.** It reads the survey's name for the
  way back; once it is open in the admin's browser it asks the route, once. So
  a prefetch or a preview of the address records nothing and shows nothing.
- **Every opening is recorded first** (`openSurveyAnswersRecorded`, in the
  openings log `recordOpenings`, `src/lib/firestore/recordOpenings.ts`): kind
  `survey-answers`, who opened them and their name then, whose they were
  (`subjectUid`, or `subjectSignupId` for a guest), the survey they were
  opened from, every survey shown (`surveyIds`), and when. Never anything the
  answers say. Before the row is written only the surveys' own records are
  read; the person's name, rows, answers and group are read once it is
  stored. When it cannot be written the route answers 500 "We couldn’t record
  that you opened these answers, so they stay closed. Try again." and nothing
  of the person has been read. An opening of somebody with nothing there is
  recorded too.
- **What it shows** (`src/lib/surveys/onePersonLayout.ts`): on a programme,
  every survey of the same programme that has been sent or opened (the four
  stages and leaving), in that order. When the person was on both the start
  and the end and answered at least one, **The change questions**: those the
  two ask the same way (same id, same type), in the before survey's order and
  numbering, the start and the end side by side, each column read against its
  own survey's options, the end's wording beside the start's where it
  differs. Then each survey's own questions under its title ("The before
  survey only.", "The after survey only." beside the change questions, the
  survey's name otherwise), a survey they were sent and did not answer said
  in a line. After an event, its one survey. Every question as the survey
  holds it: its words, its line, its scale's words. A question left blank
  says "No answer": an optional one, a part of a grid of parts, or any
  question of answers sent before every question was required (30 Oct
  2026). The side column says when the name comes off (the surveys' own
  `namesOffOn`) and who has opened these answers (the log, newest first: each
  opening of them alone, and each bar, comment and Answers tab that named
  them, with where it was, "the Answers tab"). The
  head names their programme, their told group, and how many of the surveys
  they were on they answered ("Answered both").
- **A name that has come off has nothing to open.** When names have come off
  every survey shown, the route says so (410) and records nothing. A deleted
  account's answers name nobody, so its page says the account was deleted and
  there are none.
- **Not built**: a download of one person's answers, and deleting them.
  Neither is drawn until it exists.

## Names on a survey's own pages

Three ways an admin reads names on a survey's own pages, each **admins only**,
each **recorded before any name is read**, and each **refused whole** when the
opening cannot be recorded. Names, never an address: an account by the site's
one rule for the admin opening it (`nameForViewer` in
`src/lib/names/staffName.ts`), as every admin survey screen names people, so
"Priya Shah (Pri)": the full name, with the name they go by after it when it
adds something; a guest by the name they gave the event.

- **"See who (7)"** behind a bar of Results (`POST /api/surveys/[surveyId]/who`
  with the question, the bar and the count on its button, and the filters on
  the screen; `src/lib/surveys/seeWho.ts`). The people behind a bar are found
  by the same counting the bar was drawn from, one person's answers at a time
  (`behindBar` in `charts.ts`), so the count and the people can never
  disagree; a bar whose count has moved since the page was drawn opens
  nothing (409) until the page is reloaded. A bar nobody is behind says
  "Nobody".
- **"Whose is this?"** beside a comment: the same route, with the comment's
  key, the id of the answer it came from (never its place in the list, which
  an answer arriving between the draw and the press would move).
- **The Answers tab** (`/admin/surveys/<survey>/answered`; `POST
  /api/surveys/[surveyId]/answers`; `src/lib/surveys/answersTable.ts`): every
  answer in one table, one person to a row (their name, how they came after
  an event or their group on a programme, one column for each question as the
  spreadsheet lays it out, and Left blank with the button that sends them
  those questions), one person's answers beside it with the way to their
  page, and who it was sent to and has not answered yet. "You’re seeing names
  because you’re an admin. Opening this tab was recorded: Zach, Sat 21 Nov,
  11:02am." with "See the log". Every opening of the tab is recorded, one
  with no answers yet included.

**The order is the point.** Before the row is written only the survey, its
answers and who it was sent to are read, by id (and, for a group's results,
the run's seats and groups, which hold no name). The row
(`openSurveyNamesRecorded` in `src/lib/firestore/recordOpenings.ts`, kinds
`survey-bar`, `survey-comment`, `survey-table`) holds who opened them and
their name then, whose answers they were (`subjectUids`, and for a survey
after an event's guests `subjectSignupIds`), the survey and when. **Never
which bar or which comment**: beside the people it names, that would be what
they answered, kept in a log that outlives their names coming off. When the
row cannot be written the route answers 500 and names nobody.

**The pages read nothing of anybody.** The Results page and the Answers tab's
page read no name and write nothing; the names come only from the routes,
which a page asks once it is open in the admin's browser. So a prefetch or a
preview of either records and shows nothing.

**The name shows only to the admin who opened it, in that view.** Hidden
again, what stays beside the bar or the comment is "Opened by Zach, Sat 21
Nov"; nothing about an opening is kept on any page for another admin to read.

**The survey's log** ("See the log", `/admin/surveys/<survey>/log`,
`src/lib/surveys/surveyLog.ts`): each time an admin opened names on the survey
(one person's answers, a bar, a comment, the Answers tab) and each download of
its answers with names, newest first: who, when, what and how many people,
never whose. Reading it is no opening, so it names nobody.

## Deletion

- **An account deleted**: its survey rows are deleted and its name comes off
  its answers at once (`takeNamesOffForAccount`, step 1e of
  `deleteAccountCascade`), both counted in the summary. A link of blanks goes
  with its row, and a later send of blanks stays, naming nobody, beside the
  answer it belongs to.
- **A form destroyed**: its surveys are left alone. A survey is the programme's,
  with its own retention, as the course run the form fed outlives the form; it
  stands without its form (it keeps the programme's name and kind), keeps its
  results, who answered and its export, and refuses any further send.
  `tests/surveys-deletion.test.mjs` holds both destroy engines to naming no
  survey collection, so a destroy that takes surveys is a decision made here
  first.
- **Names come off** two years after the programme: the `surveys-names-off` job
  sets every answer's person to null and deletes the survey's people rows on the
  survey's day, then stamps it. It emails nobody, so it registers on.
- **What is published** (public numbers) names nobody and holds nothing that
  points back at an answer, so an account's deletion has nothing of it to find
  and leaves it; a quote whose writer's account is gone stays until an admin
  takes it down, which the policy says they will on request. A form's destroy,
  a run's destroy and names coming off leave it too: it is the programme's
  public page's, and only Take it down deletes it.
- **The openings of one person's answers** are kept as the record of
  downloads (`dataExports`) is: an account's deletion takes none, in either
  direction (the openings of the account's answers, and those it made as an
  admin), names coming off take none, and a run's destroy, which deletes the
  openings log's rows by `runId`, never finds one, since none holds a run. The
  answers outlive every run, and a survey after an event has none. A row names
  a person by an id and holds nothing they said.
- **The anonymous form's answers** (below) name nobody, so an account's deletion
  has nothing of them to find and removes none. They go with the programme's
  course run, in the run's destroy (stage `anonymousFeedback`: the form first,
  then the answers waiting and the answers kept), and a form's destroy leaves
  them, as it leaves the surveys.
- **Which check-ins each week showed the lead** (`checkInWeeks`, "A week's
  check-ins are fixed when it first shows" above) is survey ids, a run and a
  week, and names nobody, so an account's deletion has nothing of it to find
  and names coming off leave it. It goes with the run, in the run's destroy
  (stage `checkInWeeks`, counted on its dialog as "Weeks of check-ins shown
  to the lead"); the check-ins themselves are surveys, which the destroy
  leaves alone.

## The anonymous form at a programme's end

The questionnaire's separate anonymous form asks what to keep, what to change
and what to drop (Zach, 26 Oct 2026: "anonymous feedback form should be
somewhere else"). It is its own small thing, never an anonymous mode of the
surveys: `src/lib/anonymousFeedback/` (the library),
`src/features/anonymousFeedback/` (the page's parts and the card),
`src/app/feedback/[token]/` (the page), `src/app/api/feedback/` (the route),
the job `anonymous-feedback-move` and the readers' page under a programme's
tabs, `.../programmes/[programmeId]/anonymous-feedback`. No file of it reaches
survey code, and survey code takes from it only `openAnonymousForm`,
`closeAnonymousForm`, `anonymousFormLinkFor` and the card.

| Collection | One per | Holds |
| --- | --- | --- |
| `anonymousFeedbackForms/{surveyId}` | programme, keyed by its survey at the end | the form it was on, the programme, its run, its name and kind, the secret in its one link, when it opened, when it closes, when it was closed by hand |
| `anonymousFeedbackWaiting/{autoId}` | answer, until the night's move | `ANSWER_FIELDS`: `roundId`, `programmeId`, `runId`, `keep`, `change`, `drop`, `day` |
| `anonymousFeedback/{autoId}` | answer, kept | the same seven fields |

All three are server-only in both directions (deny-all rules). Every query is
one equality (`token`, `roundId`, `runId`) or a read of the small waiting
collection.

**Opened, linked and closed by the survey at the end.** Its first send opens the
form (asked again by "joined since", which changes nothing once open), with the
closing time that send fixes; Close closes it with the survey. Once a person
has sent the survey at the end, its end shows a card linking the form, at one
address for the programme (`/feedback/<secret>`), the same for everybody, with
no referrer. A test link, the before survey and the follow-ups show no card.

**What it keeps, and what it never reads.** The page and the route are drawn
from the link alone: no session, no cookie, no view-as marker, no header but
the client's address inside the in-memory rate limit's key, and nothing is
logged. The route does not call the view-as guard, which reads a cookie: nothing
it keeps names anybody, so there is nobody for a view-as session to be recorded
as. The browser sends the answers with `credentials: "omit"` and no referrer.
An answer is the three answers (each up to 2,000 characters, all three blank
refused), the programme and the London day. Two limits keep floods out, both
in memory: 30 a minute per address, 200 an hour per form. No captcha: one would
hand the caller's address and browser to a third party.

**The day, not the time.** The database stamps every record with the minute it
was written, and an answer comes in minutes after its writer sent the survey at
the end, which is kept with their name. So an answer waits in
`anonymousFeedbackWaiting`, and once its London day is over the job
`anonymous-feedback-move` (every tick; registers on, since it emails nobody)
moves that day's answers in random order, up to 200 to a transaction, into
`anonymousFeedback`, each under a new id, and deletes what waited. A kept
answer's own time is then the move's, shared with its day. The database's
recovery copies (up to 14 days) and the hosting provider's request logs still
hold a time for a while, and neither is ever matched to the answers. The
privacy policy speaks of the request logs, and from version 21 of the
recovery copies too (version 20 does not).

**Who reads it.** The programme's lead and admins, on the readers' page,
decided by `loadHubProgrammeRun` before any answer is read, for a programme or
an intake of a per-course term alike (a reviewer is told it
is the lead's and admins'; anybody else meets the admissions gate or "there is
no programme here"; the admin tree is closed during view-as). It shows the
form's link and where it stands, how many answers, and each question's
answers in alphabetical order, from a day that is over only (waiting answers
included, so it reads the same before and after the move). Nothing it is handed
holds a day, a time or an id.

## Anonymous feedback for the whole society

One form for the whole society, always open, for any signed-in member, at
`/anonymous-feedback`, linked from the foot of every signed-in page (the
member's own and the admins' alike). It is the privacy policy's "second form
that never records who fills it in". It is not the keep, change and drop form
above and not a survey: `src/lib/societyFeedback/` (the library),
`src/features/societyFeedback/` (the form, the admins' list and the clear-out),
`src/app/(app)/anonymous-feedback/` (the page), `src/app/api/anonymous-feedback/`
(sending), `src/app/(app)/admin/(admin-only)/surveys/anonymous-feedback/` (the
admins' page, reached from a button on the head of Surveys) and
`src/app/api/admin/anonymous-feedback/` (Dealt with and a note, the clear-out,
the download). It shares the night's move job with the form above, and the
term's choice (`chooseTerm`), and nothing else.

Nobody can reply to an entry, so the form's intro and its thanks both point to
Ask the team (`/ask-the-team`, docs/courses-ops.md, "Ask the team") for
somebody who would like an answer: a plain link, which shares nothing with
the form. The two links sit side by side at the foot of every signed-in page,
Ask the team first.

| Collection | One per | Holds |
| --- | --- | --- |
| `societyFeedbackWaiting/{autoId}` | entry, until the night's move | `ENTRY_FIELDS`: `words`, `day`, `roundId`, `programmeId`, `programmeName`, `week`, `about` |
| `societyFeedback/{autoId}` | entry, kept | the same seven fields, and later `dealtWith` and `note`, each `{ byUid, byName, at }` (the note with its `text`): admins acting |
| `societyFeedbackDeletions/{autoId}` | deletion an admin makes | `DELETION_FIELDS`: `kind` (`one` or `clear-out`), `count`, `byUid`, `at`. Never anything that was in an entry |

All three are server-only in both directions (deny-all rules). The admins' page
reads `societyFeedback` by one range on `day`; the clear-out counts and
deletes by one range on `day`; the move reads the whole small waiting
collection. No index is declared for any of them.

**Who may send, and what is kept.** The route asks the session once, for a yes
or a no: an approved account (member, committee or admin) may send, a stranger
is told to sign in (401), a waiting or refused account is refused (403), and a
view-as session is refused first. Nothing else of the session goes further: the
writer is handed what was sent, the programme the server found for it and the
time, and writes exactly the seven fields. The programme's name is the form's,
found again on the server (one form read and one run read); a session is a week
of that programme's run, never past its last; "who it is about" is a role from a
fixed list (`ABOUT_KEYS`), never a name. The words are up to 4,000 characters.
Nothing is logged, and the answer is `{ ok: true }` with no id. Three limits
keep floods out, all counts in the server's memory alone: per address 30 a
minute and 30 an hour (the address is read for those two keys and nothing
else), so one address cannot use up the whole form's allowance, and 300 an hour
for the whole form. Only a caller who may send is counted: the session is read
first, and somebody signed out or not a member is refused before any limit
moves. No captcha. The browser sends its sign-in (only members may
send) and no referrer, and keeps nothing: the installed app's relaunch record
(`recordLastRoute`, `NOT_RECORDED`) never keeps this page's address.

**The day, not the time.** As for the form above: an entry waits in
`societyFeedbackWaiting`, and once its London day is over the job
`anonymous-feedback-move` moves that day's entries, shuffled, into
`societyFeedback` under new random ids and deletes what waited. The database's
recovery copies (up to 14 days) still hold a waiting record, and when it was
written, until they expire; version 21 of the privacy policy says so for both
anonymous forms. Nothing that shows an entry ever reads the waiting place, so admins read an entry from the
day after it was sent, once the move has run. The job runs each form's half
whatever the other did; when one fails, the run's report names that half and
says what the other moved.

**The admins' page.** Admins only (`requireAdminPage()`, and the page asks
again). Reads per view: every application form (one query, for when this term
began), this term's kept entries (one range on `day`, at most 2,000) and the
oldest kept entry (one, ordered by `day`). It says that it shows this term's
feedback and that Download holds every entry kept. It shows only days before
today, the newest first, ordered within a day by the
entry's random id; a tab per programme named, one for "Not about a
programme", and All, each with its count; a filter by role. Words are shown as
text, never HTML, and no link in them is made live. Dealt with, and Add a note
for admins (one note, replaced if written again), each record which admin and
when on the entry; the page shows the note's line with the admin's name and the
day. Delete this entry, behind a confirm that says it can't be undone, deletes
that one kept entry and nothing else (for abuse, or when a named person asks for
what is written about them to be erased) and records who deleted one entry and
when, in `societyFeedbackDeletions`, never what was in it. An entry still
waiting for the move has no id anybody is shown, so it cannot be reached.
Download is every kept entry as a CSV, naming no admin. Before any term
has begun the page shows every kept entry and no count line.

**Clearing out, by hand.** Nothing deletes an entry on a timer. At the foot of
the admins' page it says when the oldest kept entry is from, and, when some is
more than a year old, that it is due to be cleared out at the yearly review. An
admin chooses a day, presses Count them, and is asked to confirm that number.
The day can be no later than the same day a year before today in London
(`clearDayFits`, at the route as on the page), so a press only ever deletes
entries more than a year old: the privacy policy (version 21) says an admin
deletes by hand "every entry more than a year old", once a year, so none is
kept longer than two years. The route refuses a count that has changed since
(409, with the new one), deletes only kept entries sent before the day and never
the waiting place, and at most 5,000 in one press; a clear that reaches that
says how many are left and to press again. Each clear-out that deletes
something is recorded the way deleting one entry is: who, when, a clear-out,
and how many.

**Guards.** `tests/society-feedback.test.mjs` runs the routes, the move and
both pages in the programme surveys' world; `tests/society-feedback-no-trace.test.mjs`
walks the form's files with allow-lists: a session read only in the send
route, the three admin routes and the admins' page; a database write only in
the writer, the move and the admins' library; every file the send route and
the form's page reach that can say who is calling, named; no log anywhere (the
process's streams and a throw built from anything but a plain sentence count),
the rate limiter included; only the seven fields written; and no reader of the
waiting place but the writer and the move;
`scripts/rules-tests/tests/society-feedback.test.mjs` holds all three collections
shut to every browser.

## Surveys after events

The survey an admin sends after one of NAISI's events, made from New survey's
"After a social", sent from its Send tab and read on its Results, with the
event's own Survey after tab. Confidential like every survey: the answers keep
the person, an account or a guest, and only admins see who said what.
Event-only code lives in
`src/lib/surveys/events/`; the shared survey files tell an event's survey apart
with `isEventSurvey` and hand it over.

- **The record.** A `surveys` document with `kind: "event"`, `audience: { kind:
  "event-came" | "event-signups" | "event-missed", eventId }`, a top-level
  `eventId` (one equality finds an event's survey; one survey per event, and
  beside it, at most, the one question for people who didn't come, which the
  readers tell apart by its audience) and `event: { title,
  startAt, endAt }` as it was when made, so it stands without the event. The
  programme fields are empty. Its rows and answers are `surveyPeople` and
  `surveyAnswers` like every survey's, read and written by
  `src/lib/surveys/events/store.ts` alone, but for the questions somebody
  left blank (`src/lib/surveys/blanksStore.ts`, as for a programme's survey).
- **Who it reaches** (`events/audience.ts`, through `readAudience`): the people
  who came, from check-in (a sign-up's account, or the guest by their sign-up;
  an account that walked in; a walk-in with no account, by the check-in the door
  made, emailable only when they left an address), or everybody whose sign-up
  is confirmed (never a test sign-up). Never anybody who did neither. A person
  with no account is `respondent: { kind: "guest", signupId }`, the sign-up's or
  the door's record's id; their row is `{surveyId}__g_{signupId}`. The
  programme code reads accounts only (`normalizeSurveyPerson`); the event code
  reads both (`normalizeEventPerson`).
- **Set up by its event** (since November 2026; the rest of this list holds
  for both ways of making one):
  - *The editor's Survey after step* (between Sign-up and Who's it for):
    "Ask people how it went", on for a new event (`newSurveyAfter` in
    `src/lib/events/surveyAfter.ts`, written by `createEvent`); its questions,
    the standard set to reword, move, remove and add to (choose one, pick any,
    1 to 5, short or long answer), never retyping a standard one, and "Back to
    the standard questions". The standard set is the question set an admin
    keeps for the survey after an event, else the code's ("Question sets",
    above), read by the page on the server and handed to the step; who gets it, everyone who came or everyone with a
    place, and the one question instead for people with a place who weren't
    checked in; when it goes, by itself 12 hours after the event ends, after
    another number of whole hours from 1 to 96, or only when somebody sends
    it; one reminder 3 days after it went; and whether its QR code shows on
    the Check-in tab. Saved with the event, on `events/{id}.surveyAfter`. Only
    a stored setting counts: an event made before the step has none, and
    nothing reads a missing one as on. Publishing and the job set nothing up
    for an event switched off or with none; only "Send it now" (below) does,
    by a person's press once it has started.
  - *Publishing sets it up* (`setUpEventSurvey` in `events/setUp.ts`, from the
    publish route): the survey as an admin's is made, with the step's
    questions and who, closing a week after the event (when a walk-in's
    address goes) and carrying `auto` (when it goes, the reminder, the code,
    the question about not coming, and `pending` while the job has work for
    it). A draft until the event starts; nobody is emailed, and no code is
    made yet. Best effort after the publish: a survey that could not be set up
    says so in the publish's answer, and Save on the Survey after tab sets it
    up again. Until it opens its words and days follow the event's name and
    times (`refreshFromEvent`).
  - *The `event-surveys` job* (ships switched off, like every job that emails;
    while it is off the step and the tab say nothing goes by itself) reads the
    surveys with `auto.pending` (one equality) and, from the event as it
    stands: opens it at the event's start, making its code then; emails it
    when it is due, signed by the event's author, "For NAISI", with the one
    question beside it; and reminds once, 3 days after it went (by itself or
    by hand), whoever it reached who hasn't answered. Each email and reminder
    is claimed once per survey by a scheduler marker
    (`evsurvey__{surveyId}__send|remind`) and keeps the survey's own claim, so
    a tick racing "Send it now" sends once. More than a day late, nothing goes
    by itself and the tab says so. A cancelled or deleted event sends nothing.
  - *The one question for people who had a place and weren't checked in*
    ("What stopped you coming?", `missedTemplateItems`): a survey of its own,
    audience `event-missed`, id `{surveyId}-missed`, made as the survey's email
    goes, with who = everyone who came, and only at an event whose door was
    opened (otherwise nobody was checked in, and everybody with a place would
    look as if they hadn't come). It closes and its names come off with the
    survey beside it, and it is answered from its email alone.
  - *"Send it now (21)"* on the event's Survey after tab, for the event's
    author and collaborators while they stand and admins (`runsSurveyAfter`,
    `POST /api/events/[id]/survey-after/send`), from the event's start until it
    has gone, with the number it emails on the button, refused when that has
    changed; no test first, the words being fixed and shown in the step.
    At a published event with no survey of its own (switched off, published
    before the step, or one whose setting up failed), from its start until a
    week after, the same press sets one up first and sends it: from its
    stored setting when switched on, otherwise from the step's defaults
    (everyone who came, the one question about not coming under the usual
    rule about the door, the reminder, the code) with the standard questions,
    going only by hand (`STANDARD_BY_HAND` and `sendNowSetting` in
    `events/setUp.ts`), and the event keeps that setting, written in the same
    transaction. It is counted before anything is written
    (`sendNowCountBefore`), so a press refused for its number leaves nothing
    behind, and two presses at once make one survey (the set up's
    transaction) and send it once (the survey's claim). The tab says so above
    the button ("No survey is set up for this event, so this sends the
    standard questions to everyone who came."), and before the start that it
    can be sent from then; an event with no stored setting has the button and
    no setting to change. Nothing in the press waits on the `event-surveys`
    job: its first email opens the survey, and the press that opened it makes
    its QR code, as the job's opening would have.
    "Send a test to me" (`.../survey-after/test`) is offered beside it, once
    the survey is there. The
    setting changes there too (`PATCH /api/events/[id]/survey-after`): its
    questions until it opens, who and when until it goes, its reminder until
    that has gone, the code at any time; switched off before it opens, the
    draft goes.
- **Made by an admin** from "After a social" (the same standard set: the
  question set an admin keeps, else `events/template.ts`'s five questions,
  about a minute, fixed ids `q_ev_*`, every one required but "Anything we
  should change?", which starts optional; "What
  should we run next?" is a short answer, `q_ev_next_text`, since November
  2026, and the pick-any `q_ev_next` stays on every survey made before it) for
  a published event that is coming up or no more than a week over, with who it
  emails and a closing day no earlier than the event's (`POST /api/surveys`
  with `template: "event"`). Names come off two years after the event
  (`eventNamesOffOn`), by the `surveys-names-off` job as for every survey.
- **Opened, then emailed.** "Open it" on the Send tab (`POST
  /api/surveys/[surveyId]/open-at-event`, admins, emails nobody) opens it for
  its QR code at the event; the first email opens it too if nobody did. Either
  stamps `firstSentAt`, which fixes its questions as every first send does. The
  first email ("Email 14 people", a test first, claimed once by a `first`
  press) may name its audience (`audience: "came" | "signups"` in the send's
  body), which it fixes; "Send to the 2 who came since" and Remind work as for
  a programme's. Every press records who pressed it (`byUid`). The emails are
  notices, surface `event-survey`, in the words designed for them
  (`events/words.ts`), to an account's own address or to the address a guest
  or walk-in gave the event, each with their own link. The email skips anybody
  who has answered.
- **The QR code** (`events/code.ts`): a short link per event's survey,
  `<word>-survey`, campaign "Surveys", to `/events/<id>/survey`, made with the
  survey (and again by Open), permanent like every printed code, drawn and
  downloaded through check-in's QR routes by admins and, while the survey
  takes answers, by the people who may draw the event's door code (admins and
  SU-recognised committee, `runsCheckIn`), who show it at the end of the event
  from the event's Check-in tab (`surveyCodeAtEvent`, below). A survey its
  event set up makes its code when it opens, and shows it only where its step
  left the code on. Its page
  (`events/codePage.ts`) is outside the route groups and never `notFound()`:
  signed in, somebody who signed up or came answers it (their row is made as
  they answer, `via: "signed-in"`); somebody who did neither is told so, with
  the way to check in while they can check themselves in (the event lets
  people, and its door is open: `selfCheckInOpen`, the check-in page's own
  rule); signed out, it asks them to sign in and tells a guest to use their
  emailed link.
- **What an answer keeps**: `surveyId`, `eventId`, `respondent`, `answers`,
  `sentAt`, `via`. No group, nothing before Send, no record of opening it.
- **The admins' pages** draw it with its own Send tab (`EventSendTab`: who
  answers, the QR code with Open it, the email with the choice of who it goes
  to), Answers (guests by the name they gave the event, each a member or a
  guest), and Results with its own numbers above (answers by QR code and by
  email, who came, the email's rate) and every rate of the answers
  (`ofAnswers`). Its download, on the Answers tab, is the programme table less
  the group's column, logged as `survey-answers` with scope `{ surveyId }`.
- **The event's Survey after tab** (`/events/manage/[id]/survey`): everybody in
  the events area reads what is set, that it went, who sent it (or that it
  went by itself), when and to how many, and who to ask for the summary
  (`events/tab.ts`, which reads no answer and no row); admins read the results
  there too. An event's organiser does not see its results. Its
  organisers (`runsSurveyAfter`) have the setting, "Send it now" and the test
  there (`events/afterView.ts`, counts only).
- **The code on the Check-in tab.** The people who may draw the event's door
  code (`runsCheckIn`: admins and SU-recognised committee) are shown the
  survey's QR code on the event's Check-in tab while it takes answers, with
  "Download PNG" and "Show full screen" and nothing else of the survey's: not
  "Open it" (opening fixes its questions, an admin's act on the Send tab, or
  the job's at the event's start), not its answers, not who answered. While it
  is a draft they read when it shows: "Its QR code shows here once an admin
  opens the survey." for an admin's, and for one its event set up, that it
  shows when the event starts (or, while the job is off, once it opens). One
  function decides it for the tab and for the image route:
  `surveyCodeAtEvent` in `src/lib/surveys/events/code.ts`.
- **A walk-in's email** goes at the earlier of the survey's close and a week
  after the event: `walkInEmailGoesAt(event, surveyClosesAt)`, kept on
  the check-in record and moved by `setWalkInEmailDeadlines` whenever the
  survey is made, saved or closed by hand (at once when closed), so the
  `event-check-ins-tidy` job stays the one deleter. Adding somebody who came
  stops when the survey closes too.
- **Deletion.** An account deleted takes its name off its answers at once
  (`takeNamesOffForAccount`); a guest's comes off with everybody's, two years
  after the event. An event deleted leaves its survey, as a form's destroy
  leaves a programme's: the survey keeps the event's name and day.
- Guards: `tests/surveys-events.test.mjs` (every route and page as every kind of
  caller), `tests/event-survey-after.test.mjs` (the step's setting, publishing
  setting it up, the job on time, late, by hand only and for an event published
  before, the question about not coming, Send it now and the setting's locks,
  the tabs, each as every kind of caller), and the policy's "survey after an
  event" block in `tests/privacy-policy.test.mjs`.

## This term in numbers

Numbers › Reports › This term in numbers (`/admin/surveys/term`): the term
at a glance for admins, each event's check-ins and
survey, how many different people came and how many came back, and each
programme's before and after. Counts only, never a name; every count with its
base; no threshold (Zach, 26 Oct 2026). The code: `src/lib/surveys/term/`
(`choose.ts` the term, `load.ts` the reads, `model.ts` the counting,
`words.ts` its words, `totals.ts` the file), the page and
`GET /api/surveys/term/totals`.

- **Admins only, three times over**: the `(admin-only)` layout, the page's own
  `canRunSurveys`, and the loader, which asks `canRunSurveys` and the check-in
  bar (`runsCheckIn`) before it reads anything. A view-as session's account is
  never an admin's, so it never gets in.
- **The term, chosen from records** (`chooseTerm`): an application form that
  has opened (not a draft, cancelled or archived). This term is the one whose
  decision day went out most recently, so next term's form, open and
  undecided, does not take over and this term's surveys at the end stay on the
  page; before any decisions, the one that opened most recently. Its label is
  the form's. Its **events** are the published events that started since its
  form opened, up to now (one range on `startAt`), oldest first; its
  **programmes** are the form's that name a course run, in the form's order.
  Only this term is shown: there is no way to look at an earlier one.
- **Every number through the reader its own page uses**, so the two can never
  disagree: an event's Came is its Check-in tab's rows (`doorRows` over
  `loadEventAtTheDoor`) and its check-ins whose names have come off, what
  `doorCounts` counts with `namesOffOf`; its survey's answers and
  "How was it?" are its Results (`resultsView`); Started and Finished are the
  Kairos report's, through the one shared count (`headcountOf` in
  `src/lib/courses/finishing/headcount.ts`); Answered both is the change
  view's pairing (`bothOf` in `change.ts`); the survey at the end's "27 of 31"
  is every answer it holds of the people its sends reached (`sentCountOf`, as
  its Results). `tests/surveys-term-numbers.test.mjs` holds each to its reader.
- **Different people, and who came to two or more**: the counted check-ins of
  the term's events, matched by account (and the account's own address), and
  a sign-up made without an account by the address it gave. A walk-in with no
  account is never matched: the address a walk-in leaves is for that event's
  survey and nothing else. When such walk-ins came to two or more of the
  events, a sentence says the count may hold one twice and the repeat count
  may miss some. A check-in whose names have come off is one more person
  nobody can match; it is no walk-in, so it never shows that sentence.
- **The notes**: nobody counted and the event ended before check-in was first
  used on the site (the first check-in its events hold, or any before the
  term): "Before check-in"; else "No sign-up and no check-in" for an event
  with no sign-up, else "No check-in". A no-sign-up event with people counted
  says how they were checked in, as the Check-in tab groups them ("by
  themselves", whichever way they did it, never called a scan; "at the door"
  for the door list and those added later).
- **A programme's row**: "Considering, planning or already doing it" is C1 at
  stage 2 or more (`CONSIDERING_STAGE`), at the start and at the end, of the
  people who answered both surveys; somebody who skipped C1 at one end is not
  counted at that end. Until the survey at the end is sent, the cell says when
  it comes: the month of the run's last session and its last taught week
  (`lastTaughtWeek`), "In February, after week 10".
- **The file** ("Download totals (CSV)") is the page's own view as three
  blocks (the term, its events, its programmes). It names nobody, so it is
  **not** a download the site records: `dataExports` is for files of named
  people, the five the privacy policy lists, and the Kairos report of totals
  is not recorded either. A GET that writes nothing, so the link works before
  the page's script arrives.
- **Retention**: nothing is stored. The counts are worked out each time from
  the check-ins as the Check-in tab counts them, and the check-ins keep names
  for a year after the event.
- The privacy policy says it in "When you come to an event", tied in
  `tests/privacy-policy.test.mjs` ("this term in numbers").

## Not built yet

Downloading or deleting one person's answers from their page; "Can be quoted"
beside a ticked comment on Results and on the lead's tab; the
lead's Surveys tab's per-facilitator scores, which no survey asks (its
usefulness week by week comes from the check-ins); and an option's own words
("Something else: ..."). The model is built so none
of them needs a rewrite: another `audience.kind`, another `respondent.kind`,
the same records.

## Check-in, for the surveys after events

Check-in is built (`src/lib/events/checkIns.ts`, `eventCheckIns`), so an event
survey has who came to send to. What it can rely on:

- One record per person per event: a sign-up (`rsvpId`, and `uid` when the
  sign-up has an account), an account with no sign-up (`uid`), or a walk-in
  with no account (`name`, and `email` only if they want that event's
  survey). A guest's sign-up is the `{ kind: "guest", signupId }` respondent
  above.
- A walk-in's email goes on `emailGoesAt`: when the event's survey closes, or
  a week after the event if that comes first (see "Surveys after events"). The
  walk-in form and the Check-in tab say whichever day it is.
- How they came in, each way as itself (`how`): `door` on the door list,
  `page` added from the event's page afterwards, and by themselves `code` (a
  page the door code opened), `email` (the link in their confirmation email)
  or `site` (the check-in page, signed in). A record from before the ways were
  told apart says `qr`: it counts as somebody who checked themselves in, the
  way not recorded, and is never written again. Who checked them in
  (`byUid`) is null for every way of their own.
- Names come off a year after the event (`event-check-ins-tidy`), and at once
  when an account is deleted. The record still counts as one person who came,
  by a sign-up or walking in and how, wherever who came is counted
  (`namesOffOf` and `doorCounts` in `src/lib/events/checkInView.ts`): the
  Check-in tab, the door list, a survey's results and This term in numbers. It
  is listed nowhere, and the sign-up it came by keeps no tick, so each is taken
  to be one of the confirmed sign-ups with no tick, and the lists say so.

## The guards

`tests/surveys-intake.test.mjs` holds an intake's check-ins, its weeks, its
surveys made and sent, Kairos leaving it out, and every call of `listForms`
and `listTermsForHub` under the surveys, the scheduler's jobs and Kairos
listed with which kind of term it reads and why, both ways.

`tests/surveys-items.test.mjs` (the template word for word, the model, the box,
both emails, totals), `tests/surveys-required.test.mjs` (required unless
marked optional: the rule, every template and every question set walked both
ways, what answered means for each type), `tests/surveys-routes.test.mjs` (every route and page as
every kind of caller), `tests/surveys-hub.test.mjs` (Numbers › Surveys' three
tabs and Reports as every kind of caller, and every survey the way in of one
row on one tab), `tests/survey-question-sets.test.mjs` (the question sets:
words only over every shape a template takes, the survey after an event's set
whole, the route and pages as every kind of caller, programme surveys made
before and after a change, and a walk of every place a survey is made from a
template; the check-in, event and session report suites prove a change never
reaches one of theirs already made), `tests/surveys-blanks.test.mjs` (the questions left
blank: the press, the link, the later send and every reader, as every kind of
caller), `tests/surveys-blanks-merge.test.mjs` (the one merge, and no reader
round it), `tests/surveys-deletion.test.mjs` (both cascades),
`tests/surveys-no-tracking.test.mjs` (no activity, no address, no page that
writes), `tests/surveys-quote-tick.test.mjs` (the box and the tick, one
decision; the tick kept with its answer), `tests/surveys-public-numbers.test.mjs`
(the counting, what is read and never read, both routes and the admins' page as
every kind of caller), `tests/public-numbers-last-term.test.mjs` (the block
on the public page, from the record alone), `tests/surveys-one-person.test.mjs`
(one person's answers as every kind of caller, the opening recorded before
anything is read, and refused whole when it cannot be), and This term in
numbers' three: `tests/surveys-term-numbers.test.mjs` (the counting, and every
number held to its own page's reader), `tests/surveys-term-numbers-page.test.mjs`
and `tests/surveys-term-numbers-file.test.mjs` (the page and the file as every
kind of caller, and nothing about a person in either), and
`tests/surveys-see-who.test.mjs` (See who, Whose is this?, the Answers tab,
the file of one question and the survey's log as every kind of caller; every
opening recorded before any name is read, and refused whole when it cannot
be; what a row keeps; every bar's people its count, for every template), and
`tests/surveys-lead-tab.test.mjs` (the lead's Surveys tab, every view of it,
and each survey's results under it as every kind of caller, over check-ins and
session reports sent through their routes; every number held to its own
page's reader; a week of check-ins only once whole and fixed, with its
floors; nothing about a person, and no group for the lead; and a walk of
every file that finds check-ins), and
`tests/surveys-check-ins.test.mjs` (the check-in at the end of a session: its
window, an admin's late opening, who it reaches, its questions and its floors,
and every route, page and card as every kind of caller), and
`tests/surveys-check-ins-week.test.mjs` (an admin's table of the week's
sessions, never the lead's; Remind to a group's facilitators, once a session a
day; the reminder the morning after, once each; and every file that reads the
table), and
`tests/surveys-check-in-weeks.test.mjs` (the job that fixes each week's
check-ins: once, at the first tick the week is whole and has begun, two ticks
at once included; a week not fixed shows the lead nothing; a check-in opened
for a fixed week later left out of the lead's week and the Overview, and
said so on an admin's row alone; the record naming nobody, and the run's
destroy deleting it), and `tests/surveys-chart.test.mjs` (Make a chart: every
bar of every template's question its Results' bar, a check-in week's average
the lead's own count of it, one scale over every chart; the tab, the page
across check-ins and both files as every kind of caller, reading no name and
writing nothing; and no page of the lead's reaching it).

The privacy policy says what a survey keeps, who sees it, when names come off
and what a deletion does, under "When you answer a survey", and
`tests/privacy-policy.test.mjs` holds each of those sentences to the code here:
who reaches survey code, the fields an answer keeps, the notice lane, the
names-off job and the deletion step; what the surveys ask, by kind, against
every question of every template, both ways; the two profile values a survey
offers; the survey at the end showing a person their own earlier answer; and
the follow-ups' box, who it sends them to and how it is changed; and the
survey about leaving: who it reaches and how, what it asks, who reads it,
that the lead may still tell whose an answer is when few have left, and the
page that says somebody left showing its card; and the lead's reading of the
programme's surveys: totals and comments as answers come in, never a name, who
answered or a download, that the lead may still tell whose an answer is when
few answer, and the average rating of each source from three; and the lead's
reading of the check-ins, a whole week at a time with its floors, and who may
call it. A change that
alters any of them changes the policy first: a template that asks a new kind
of question fails until the policy names it.

`tests/anonymous-feedback.test.mjs` drives the anonymous form, its link, its
move, its readers and its destroy as every kind of caller, and reads back every
record it keeps. `tests/anonymous-feedback-no-trace.test.mjs` walks every file
both of its doors reach for a session, a cookie, a header, an address, a uid or
a log line, and holds the wall between it and survey code both ways.

`tests/surveys-no-tracking.test.mjs` passes over exactly one sentence that holds
one of its activity names as prose, F1's "What’s your main activity now?",
written as a string; the name anywhere else is still caught, and the entry
fails when the sentence is gone.
