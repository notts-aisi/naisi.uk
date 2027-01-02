# Courses platform: operations runbook

Operational reference for the parts of the courses platform that live outside
the codebase: secrets, the external scheduler, and the order things have to be
deployed in.

> Status: this file starts with the scheduler tick, which is the first piece of
> courses V3 infrastructure that needs work in the Google Cloud console, and
> now also carries the draft course and run reads, the membership cutover, the
> SU list import and the logged export.

> continues with FINISHING A REGISTER and "Week N is open", which goes when
> the register is pushed or, once its job is switched on, on a schedule, and
> the membership cutover, import and export. Later PRs extend it with the
> rules-and-indexes deploy order.

---

## The scheduler tick

### What it is

One endpoint, `POST /api/scheduler/tick`, called by an external scheduler every
15 minutes. It runs the registered jobs in
[`src/lib/scheduler/registry.ts`](../src/lib/scheduler/registry.ts) in order,
inside a single time budget.

Nothing about it is a queue. Every job works out what is due from live data at
tick time, so a tick that never fires costs latency and never work: the next one
rediscovers the same due work. What stops a rediscovered send going out twice is
a **marker** in `schedulerMarkers`, written before the send and stamped after it
(see [`src/lib/firestore/schedulerMarkers.ts`](../src/lib/firestore/schedulerMarkers.ts)).

There is no cron inside App Hosting. Cloud Run scales to zero and holds no
timers, so the schedule has to come from outside the container.

### Required environment

| Variable | Availability | Where it comes from |
| --- | --- | --- |
| `SCHEDULER_SECRET` | `RUNTIME` only | Secret Manager, per project |
| `NEXT_PUBLIC_APP_URL` | `BUILD, RUNTIME` | already in `apphosting.yaml` |

The `apphosting.yaml` entry must read exactly:

```yaml
  - variable: SCHEDULER_SECRET
    secret: SCHEDULER_SECRET
    availability: [RUNTIME]
```

`RUNTIME` and no `NEXT_PUBLIC_` prefix, both load-bearing. Only `NEXT_PUBLIC_`
variables are inlined into the client bundle at build time, and a bearer token
that reaches a browser is not a bearer token. `availability` controls the
**server**: `BUILD` means present during `next build`, `RUNTIME` means present
in the running container. A `RUNTIME`-only variable is not reachable by anyone
loading the site.

Note that the `availability` restriction exists only in `apphosting.yaml`. A
variable added through the Firebase console UI is always `[BUILD, RUNTIME]`, so
**do not add `SCHEDULER_SECRET` in the console**, which would build it into
something it has no business being in. It belongs in the yaml, as a secret
reference.

`NEXT_PUBLIC_APP_URL` is needed because the tick re-arms itself by calling its
own public URL. The host header is not usable: on App Hosting a server component
sees the internal Cloud Run revision URL, not the public domain.

### One-time setup, per project

Do this once for each project that runs the site.

```sh
# 1. Mint a secret. Any long random string; 32 bytes of base64 is plenty.
openssl rand -base64 32

# 2. Store it. The CLI prompts for the value.
firebase apphosting:secrets:set SCHEDULER_SECRET --project <default|dev>

# 3. Let the backend read it.
firebase apphosting:secrets:grantaccess SCHEDULER_SECRET \
  --backend <BACKEND_ID> --project <default|dev>
```

Then create the Cloud Scheduler job in the same GCP project:

```sh
gcloud scheduler jobs create http <JOB_NAME> \
  --project=<PROJECT_ID> \
  --location=<REGION> \
  --schedule="*/15 * * * *" \
  --time-zone="Etc/UTC" \
  --uri="https://<public-domain>/api/scheduler/tick" \
  --http-method=POST \
  --headers="X-Scheduler-Key=<the secret>,Content-Type=application/json" \
  --message-body='{"depth":0}' \
  --attempt-deadline=60s
```

`Etc/UTC` on purpose: the receipt bucket is floored in UTC, so a London-local
schedule would produce two identical buckets on the October clock change and
skip an hour in March.

Create the prod job **paused** and unpause it as the last step of cutover.

Cutover order, because two of these are switches rather than deploys:

1. deploy, with `admissions-deadline-reminders` still dark (it ships that way);
2. unpause the Cloud Scheduler job and watch heartbeat receipts for 24 hours;
3. prove the reminders job on dev with **Run now** on a round with a due date;
4. only then turn **Application deadline reminders** on from Site status, on the
   environment you mean to send from.

### Verifying it

Everything below is answerable from **/admin/site-status**, which is the point
of the panel. If you find yourself in Cloud Logging to answer one of these, the
panel has a gap worth filling.

1. Is the scheduler running? Recent ticks shows a row every 15 minutes.
2. Is a job on? The Jobs list has a switch each, plus one global switch.
3. Did anything throw? A job that threw shows its error inline.
4. Is a send stuck? Stuck sends lists markers that gave up, each with a Retry.

**Before any job that mails a human is registered, watch heartbeat receipts
accumulate on dev for 24 hours.** The heartbeat job exists for exactly this: it
sends nothing and proves the whole path (secret, receipt, config, budget, panel)
end to end.

A quick manual check with the secret to hand:

```sh
curl -i -X POST https://<public-domain>/api/scheduler/tick \
  -H "X-Scheduler-Key: <the secret>" \
  -H "content-type: application/json" \
  -d '{"depth":0}'
```

A wrong or missing key answers **404**, not 401. That is deliberate: a 401
confirms both that the path exists and that the guard is a key check. If you get
a 404 with a key you believe is right, check the secret is granted to that
backend and that the rollout since granting it has finished.

#### What a failed tick looks like, and what recovers it

Not the scheduler's own retry. Cloud Scheduler retries a non-2xx, but the retry
arrives inside the same 15-minute bucket, resolves to the same receipt id, hits
ALREADY_EXISTS and returns `{"deduped": true}` having done nothing. That is the
dedupe working as designed: it cannot tell a retry of a failed delivery from a
duplicate of a successful one, and of the two mistakes, doing the work twice is
the worse one.

**What recovers a failed tick is the next delivery, 15 minutes later.** No job
loses work when one tick dies, because no job has a queue: each derives what is
due from live data at tick time, and the markers stop anything already done
being done again.

On the panel, a tick that died mid-list is a **Recent ticks row with no finish
time** (`finishedAt` is null, so the duration column has nothing to show). The
receipt is opened before the first job runs precisely so that this row exists at
all. One of them is a container that went away; a run of them in consecutive
buckets is a job wedging the tick every time, and the job list on that row names
the last job that reported.

### Kill switches

`config/scheduler` holds `{ enabled, jobs: { <jobId>: { enabled, lastRunAt,
lastError } } }`. **Missing means enabled** for the site-wide switch, and for a
job it means **that job's own default**, which is enabled for everything except
a job that mails people. A fresh project therefore runs, and a job registered by
a later PR is never silently off on an environment nobody has touched the panel
on.

The exception is declared in the registry as `enabledByDefault: false` and is
set on every job that emails people: `admissions-deadline-reminders`,
`admissions-stage-release`, `application-invitation-reminders`,
`courses-next-week-email`, `courses-register-reminders`,
`courses-week-reminders`, `worksheet-due-reminders`, `event-announcements` and `event-surveys`. A job that emails a live
audience must not arm itself the moment it deploys, so each ships dark and the
owner switches it on from the panel, per environment. The panel says so on the
job's row.

`event-announcements` carries one extra condition, and so does
`courses-next-week-email`: they are the two jobs whose switch changes what a
REQUEST does. `POST /api/events/[id]/publish` reads the first to decide whether
to send the new-event announcement inline or queue it (see
docs/notifications.md). `POST /api/courses/groups/[groupId]/attendance/push`
reads the second to decide whether finishing a register still sends the
group's "Week N is open" (see "Finishing a register" below). So each may only be
armed where the tick is actually armed. On a backend with a `SCHEDULER_SECRET`
and nothing calling it, turning either on would take the send off the request
and leave it with a job nobody runs.
`courses-unmarked-registers` is NOT on that list (it raises tasks rather than
mail), so it must be switched off on the panel before a deploy reaches an
environment with real facilitators and re-armed only once dev has shown it
working.

A stored row only counts as somebody having touched the switch when it actually
carries an `enabled` boolean: **Run now** writes `lastRunAt` onto a job's row
without one, and that must not arm a job that ships dark.

- Global off: ticks still arrive and still leave a receipt (so the panel does
  not go blank and read as "the scheduler has died"), but no job runs.
- Per job off: that job is skipped and says so on its receipt row.

Both switches live on the panel. Turning the global switch off also blocks
**Run now**, on the grounds that a site-wide off is usually off because
something is actively going wrong. **Run now** deliberately ignores a job's OWN
switch (the admin is looking straight at that switch when they press it), so it
is the lane for proving a dark job on dev without arming it.

### Markers, and what to do about a stuck one

A job claims a marker with `.create()` **before** the send and stamps `sentAt`
**after** it. Claim first is the right order: the reverse turns any crash into a
duplicate send, and duplicates are the failure people complain about publicly.
The cost of this order is that a crash between claim and stamp leaves work
undone, which is why there is a recovery rule:

- an unsent marker whose claim is older than the job's `reclaimAfterMinutes` is
  re-claimed by a later tick;
- after three claims with no stamp it is stamped `failedAt` and appears under
  **Stuck sends**;
- **Retry** clears it, and the next tick works the send out from scratch.

Work that is simply too late (the tick was down for days) is stamped
`skippedReason: "stale"` rather than sent, per the job's `maxLateHours`. A
"closes in 7 days" email that lands nine days after the deadline is worse than
no email.

**Not every gap is a stuck marker.** Work that was never reached leaves no
marker at all, so it cannot appear here: the unmarked-register scan considers
at most 200 live runs and at most 50 groups per run, and anything past either
cap is never chased and never recorded. Both caps are far above the shapes the
platform plans, and hitting one is logged (`candidate run cap reached` and
`group cap reached` in Cloud Logging, filtered on
`scheduler:courses-unmarked-registers`), which is the only place it shows.

Marker families and where they live:

| Family | Id | Written by |
| --- | --- | --- |
| `remind__` | `{roundId}__{uid}__{dueAtKey}` | admissions deadline reminders |
| `stagerel__` | `{roundId}__{stageId}__{uid}` | application stage release notices (one per recipient; the `{roundId}__{stageId}` form, with no uid, is the stale verdict for a whole stage) |
| `unmarked__` | `{groupId}__{sessionKey}` | unmarked-register follow-ups |
| `regremind__` | `{groupId}__{sessionKey}__{uid}` | the one reminder each facilitator gets about an unfinished register |
| `weekremind__` | `{groupId}__{sessionKey}__{uid}__{3\|1}` | one person's reminder, 3 days or 1 day before a session they are due at |
| `breakret__` | `{runId}__{groupId}__{slotStartKey}` | back-after-the-break notices |
| `wsremind__` | `{circulationId}__{uid}__{dueKey}` | worksheet due-soon reminders (not a courses job, but it shares this collection, so an operator sweeping markers meets it here) |
| `evannounce__` | `{eventId}__{email\|push}__{recipientKey}` | queued new-event announcements (not a courses job either; one marker per recipient per leg, and `recipientKey` is `u{uid}` for a member or `g{hash}` for a guest row, never an address) |

House rule: **scheduler-tick markers live in `schedulerMarkers`; human-triggered
course send markers stay in `courseNudges`.** The facilitator's attendance push
is a human action and keeps its `gnudge__` marker where it is.

One tick job claims a `courseNudges` marker, on purpose: `courses-next-week-email`
claims the SAME `gnudge__{runId}__{groupId}__{slotStartKey}` document the push
claims, because the two are two lanes of one email and the claim that keeps
them from both sending has to be one document. The marker says which lane
took it (`via: "push"` with `sentByUid`, or `via: "schedule"` with
`sentByJob`). It never reaches **Stuck sends**: a scheduled send that failed
part way is recovered the way a push's is, by an admin's **Resend** on the
register (see "Finishing a register").

### The registered jobs

`JOBS` in [`src/lib/scheduler/registry.ts`](../src/lib/scheduler/registry.ts) is
ordered **alphabetically by job id**. Not an aesthetic: that array is the one
line every job-adding PR touches, so alphabetical gives each new entry exactly
one correct position and the parallel merges stop arguing. Nothing depends on
the order, because the budget is checked before each job runs and a job the
tick could not reach is reported as skipped for budget on its receipt.

#### `admissions-deadline-reminders`

Emails everybody still holding an **unsubmitted draft** on an open admission
round, on the dates that round's reminder schedule works out from its deadline.

| | |
| --- | --- |
| Handler | [`src/lib/scheduler/jobs/admissionsReminders.ts`](../src/lib/scheduler/jobs/admissionsReminders.ts) |
| Marker | `remind__{roundId}__{uid}__{dueAtKey}` |
| Audience | `admissionApplications` where `roundId` matches and `status == "draft"` |
| Cap | 200 sends per tick |
| Stale after | 24 hours |
| Template | `admissions-deadline-reminder`, editable under Admin → Email designs |

**A round carries a free list of reminder slots**, up to six, each one a number
of days before the deadline and a London wall clock on that day. A new round
starts with three presets (seven days out at 10:00, three days out at 10:00,
and deadline day at 12:00) and an author edits, deletes and adds rows from the
round page's **Deadline reminders** section. An empty list means this round
sends none: the tick skips it and Send now refuses it. A list that is there but
unreadable (a hand edit, a partial restore) is read the same way, as empty
rather than as the presets, so a document in a state nobody intended goes quiet
instead of mailing everyone holding a draft three times. The list is the same
shape, and the same editor, as a worksheet circulation's due-soon slots
([`src/lib/reminders/slots.ts`](../src/lib/reminders/slots.ts)); the field on
the round document is still called `reminderOffsets`.

**A slot is labelled from its own numbers**: "3 days before the closing date at
10:00", "On the closing date at 12:00". It used to be three fixed rows with
fixed names over an editable number of days, so a row edited from seven days to
four still read "A week out". A label written from the numbers cannot be wrong
about what it sends.

**Nothing is scheduled.** Each tick reads every open round's `closesAt` and its
slots and derives the due instants again: `closesAt` minus the slot's days, in
**civil** days, then set to that slot's London wall clock. So moving a deadline
moves its reminders with it, and there is nothing to reschedule.

**The marker keys on the resolved civil date**, never on the slot id. Two
consequences, both deliberate:

- editing the schedule cannot re-send a date that has already gone out (nudging
  "10:00" to "12:00" on the morning it went is the same key, so nobody is
  mailed twice);
- two slots that resolve to the same day are **one** email, sent at the
  earlier of the two times.

A slot id is opaque: nothing reads one, and the three ids the fixed rows used
to carry (`t7`, `t3`, `dday`) are still perfectly good ids, so a round authored
before the free list existed keeps its rows, its dates and its markers.

**Stale work is dropped whole, not mailed late.** A due date more than 24 hours
old is recorded with `skippedReason: "stale"` and nobody is emailed: a "closes
in 7 days" email that lands three days after the deadline is worse than
silence. That stamp is **one marker per round and date**, with `nobody` in the
uid slot, rather than one per applicant, because the verdict is
identical for everybody on that date and is re-derived on every tick.

**A stale date is not on Stuck sends, and there is no button for it.** Stuck
sends lists markers stamped `failedAt`; a stale one is stamped
`skippedReason: "stale"` with `failedAt` null, so it never appears there.
Neither the tick nor **Send now** will send that date afterwards either: both
re-derive it from the same clock and reach the same verdict. The only signal
that a date went by unsent is the **stale** count on a Send now receipt (and
the job's log line).

If a date really has been missed and the email is still worth sending, the
remedy is a manual one-off, outside the scheduler entirely: read the wording
under Admin, Email designs (its Send test mails it to you, not to the round),
and have the committee send that note by hand to the people who need it. An
explicit admin override that puts a stale date back in play is a plausible
follow-up; it does not exist today.

**Who is skipped.** A suppressed address, an explicit courses opt-out
(`profile.notifications.categories.courses === false`; an unanswered preference
is not a refusal), or an applicant with no address on file. Each is stamped with
its reason rather than left unmarked, so the tick does not re-decide it every
fifteen minutes.

**It ships switched off.** `admissions-deadline-reminders` is registered with
`enabledByDefault: false`, so on a fresh environment it is dark and the panel
says why on its row. **The owner turns it on from Site status once the round is
open and a run has been proven on dev.** Until then the tick skips it and
**Send now** refuses, naming the switch, so the manual lane cannot bypass the
dark period by accident.
**Run now** on the panel still runs it, which is how you prove it on dev without
arming it.

**Send now.** The round page's Deadline reminders section has a **Send due
reminders now** button (admins and `approveCourse` holders). It calls
`POST /api/admissions/rounds/[roundId]/reminders/send-now`, which runs the SAME
handler scoped to that round: it claims the same markers, so pressing it twice
sends nothing the second time, and it honours the same 24-hour rule, so it
cannot be used to mail a reminder late. It refuses a round that is not open, refuses
while the site-wide scheduler switch is off, and refuses while the reminders
job's own switch is off. The receipt it shows is
`sent / skipped / stale`, plus `failed` when it is not zero, and "There may be more: press again" when the run stopped at its ceiling.

Use it when a tick has slipped on one of the dates. It is also what makes this
whole lane safe to cut under time pressure: without the scheduler, deadline
reminders are a committee member pressing one button on each of the days the
round's schedule names.

#### `admissions-stage-release`

Tells everybody still live on an admission round when the **next part of its
form** opens.

| | |
| --- | --- |
| Handler | [`src/lib/scheduler/jobs/admissionsStageRelease.ts`](../src/lib/scheduler/jobs/admissionsStageRelease.ts) |
| Marker | `stagerel__{roundId}__{stageId}__{uid}`, one per recipient |
| Audience | `admissionApplications` where `roundId` matches and `status` is `draft` or `submitted` |
| Cap | 200 sends per tick |
| Stale after | 72 hours |
| Template | `admissions-stage-released`, editable under Admin, Email designs |
| Push | Yes, alongside the email, under the member's `courses` push switch |

**It announces; it does not release.** The release is derived at read time by
`isStageReleased`, on every serialisation of every stage, so a stage whose
release instant has passed is already serving its questions whatever this job
does. A tick that never ran, a scheduler somebody switched off, a send that
bounced: none of them can hold a question back. That is the whole point of
putting the boundary in a predicate, and it is why this job is safe to leave
switched off.

**Who hears about it.** Everybody on the round holding a `draft` (still
writing) or a `submitted` application (sent an earlier stage, and now has more
to write). Withdrawn and decided rows are out.

**The announcement goes by email AND push.**
The push carries the round's name and the stage's title, links
to the same form the email's button does, and goes through the same shared
mirror as the decision push, so it obeys the member's **Course and application
updates** switch on /profile and reaches only devices that person enabled. It
is sent inside the same per-recipient marker as the email, after a send this
job has counted and before that person's stamp, which is what makes "once per
recipient" cover both channels: a retried tick repeats neither. A push that
fails is logged and counted and costs the push alone. It never marks a send
failed, never leaves a marker unstamped, and therefore can never re-mail a
round. Nobody the email skipped (opted out, suppressed, no address) is pushed,
so the 200-per-tick send ceiling bounds the push volume too. Push is dormant in
any environment without VAPID secrets ([docs/pwa.md](pwa.md)); the email is
unaffected there.

**A stage that opens WITH the round is never announced.** `releaseAt: null`
means "this stage is the form": it becomes readable the moment the round opens,
which is when the round's own announcement and apply link are the news. Such a
stage claims no marker and sends nothing.

**One marker per RECIPIENT**, `stagerel__{roundId}__{stageId}__{uid}`, claimed
before that person's send and stamped after it. Exactly the deadline
reminder's shape, and for the same two reasons.

The first is the attempt budget. A claim is capped at three attempts, and a
round bigger than one tick's 200-send ceiling needs a re-claim per partial run.
A stage-wide marker therefore spent its whole budget on ordinary partial runs:
a round over roughly ninety live applications was given up on after three
healthy ticks, stamped `failedAt` with a "no send" error it had not had, and
the last applicants were never told. The second is write throughput. The
stage-wide shape carried a resume cursor on one document, written once per
recipient, against Firestore's ceiling of about one write per second per
document; the write was swallowed on failure, so under load the cursor quietly
stopped advancing and a re-claim re-mailed people who had already had the
email. Both are gone: there is no cursor, and each person carries their own
attempt budget.

**A single failed send IS retried**, on the next tick, for that person alone. A
failed send leaves that recipient's marker unstamped (`stampError` writes only
`lastError`), which is what the re-claim rule picks up after
`reclaimAfterMinutes`. Nobody else is touched, and nobody is mailed twice. A
recipient who is still failing after three claims is stamped `failedAt` and
appears under **Stuck sends** with a Retry button.

**Stale work is dropped whole.** A release more than 72 hours old is recorded
on ONE stage-level marker, `stagerel__{roundId}__{stageId}` with no uid, as
`skippedReason: "stale"`, and nobody is mailed. Three days rather than the
reminders job's one, because this is news rather than a countdown. That marker
is written already settled and is never claimed: it records a verdict rather
than authorising a send, so it spends no attempt on anything. Once a stage is
stamped stale, **neither the tick nor the Release now button will announce it
afterwards**: both re-derive the same verdict from the same clock. **Retry on a
stale marker will not announce the stage either**: the button puts the marker
back in play, and the next run re-derives "too late" and settles it again, so
the only thing Retry changes is the marker. The stage is still released and its
questions are still being served. If the announcement is still worth making,
send it by hand (the wording is under Admin, Email designs; its Send test mails
it to you, not to the round).

**Lateness is measured from when the stage could first be SEEN**, which is the
later of its release instant and the round's `opensAt`. A stage scheduled for a
date before the round opened was visible to nobody on that date, and measuring
from the schedule alone would have stamped it stale on the day it first
appeared.

**It ships switched off.** `enabledByDefault: false`, same reasoning as the
deadline reminders: it emails applicants, and a missing `config/scheduler` row
must not arm it on whatever data an environment happens to hold. Arm it from
Site status once a round's stages are authored and a run has been proven on
dev. **Run now** on the panel still runs it while it is dark, which is how you
prove it without arming it.

**Release now.** The round console's stage card has a **Release now** button
(admins and `approveCourse` holders). It is a POST and only ever a POST: a read
path that could publish an intake's questions is the one thing this tree cannot
have. It stamps `manualReleasedAt`, which brings a release forward and can
never push one back, and then runs THIS job scoped to that one stage, claiming
the same per-recipient markers. So a hand release and a tick a minute later
cannot both mail anybody, and a second press reports the release it already
made, moves no timestamp and sends nothing.

It refuses a round whose application window is not open (draft, archived,
not yet opened, closed, or cancelled), mirroring the predicate the job itself
gates on: releasing a stage there either does nothing or quietly publishes the
questions the moment the window opens, neither of which is what the button
says.

The button honours both switches, so while the scheduler is off site-wide or
this job is dark it releases the stage and says plainly that nobody was
emailed. The release is committed before the send is attempted, so a Resend
outage can only cost the email. The receipt names WHICH kind of nothing
happened: announced, already announced, the round not in its window, the stage
not read as newly opened, too late, the scheduler or the job switched off, no
live applications, or a send that failed. Each is its own sentence, because an
admin told "already announced" about a round whose window is shut goes looking
for an announcement nobody made.

#### `heartbeat`

Sends nothing and claims no marker. Leave it on: it is how you tell a scheduler
that is running from one that is silently down.

`src/lib/scheduler/registry.ts` is the list, and it is ordered **alphabetically
by job id**. That is a mechanical rule, not a curated order: several PRs splice
into the same array in the same fortnight, and alphabetical is an order every
branch computes the same way, so a rebase stays a rebase. Every handler carries
a wall-clock budget of its own, so no job needs to be earlier in the list to be
safe. The heartbeat is somewhere in the middle now; a tick that runs out of
budget before reaching it still writes a receipt with its row on it, marked
skipped, so "is the scheduler running" is still answered by the panel.

#### `courses-excused-reasons-off`

Deletes the reason on every request to be excused from a session of a run once
that run has closed (the moment every week of it shuts: `workClosesAt` in
`src/lib/courses/weekWork/closes.ts`, the end of the London day 14 days after
its last session unless the run says otherwise), as privacy policy v17 promises
("until your programme closes. After that we keep only that you were
excused"). The weeks, what was decided, by whom, when and the reply stay.

| | |
| --- | --- |
| Handler | [`src/lib/scheduler/jobs/excusedReasonsOff.ts`](../src/lib/scheduler/jobs/excusedReasonsOff.ts), the work in `src/lib/courses/excused/tidy.ts` |
| Reads | `courseRequests` where `reasonHeld == true` (one equality), then each of their runs and its groups |
| Marker | none: a request whose reason is gone no longer matches the read, so twice is once |
| Stale after | never: whatever is due goes whenever the tick next runs it |

**Ships switched ON**, because it emails nobody and a promise to delete must not
wait on a switch. It deletes the reason of a request still waiting too: the
promise has no exception, and the request can still be decided without it. A
run with no session to date has no close moment and keeps its reasons. It logs
counts, never a reason. Each run closes on its own: a fellowship whose groups
last meet in the week of Mon 7 Dec 2026 closes at midnight at the end of the
fourteenth day after its latest session (Sun 13 Dec gives the start of Mon 28
Dec, London), and an incubator only after its weeks after the winter break.

#### `courses-next-week-email`

"Week N is open" (its label on Site status): emails everybody holding a place
in each group the week, when and where the group meets, and what the week asks
for, 6 days before each of the group's sessions at 9am in London (the group's
first session included), whatever happens to the register. **Ships switched
off.** While it is off, finishing a register (then called Push attendance)
sends the email instead; switching it on moves the email here and makes the
register's button "Finish the register", which emails nobody. See "Finishing a
register" below for how the two lanes never both send. The id is the one it
shipped with as next week's email, so a switch set then still means what it
meant.

| | |
| --- | --- |
| Claim | `courseNudges/gnudge__{runId}__{groupId}__{slotStartKey}`, shared with the push |
| Due | from 9am six days before the session until it starts |
| Runs scanned | status `applications-open`, `applications-closed` or `running`; archived groups skipped |
| Recipients | everybody holding a place in the group whose group has gone out, whatever they unsubscribed from: a notice (docs/notifications.md, surface `course-week`); suppression still applies |
| Held card | `tasks/course-register__{runId}__{groupId}__{sessionKey}__email`, for the run's lead and every admin |
| Config | `weeklyFeedbackUrl` |

**Days on the calendar, 9am on the wall.** Six days before a Tuesday session is
the Wednesday before, at 9am, on either side of a clock change. There is no
setting for it any more: `nextWeekEmailDaysBefore`, where it was stored, is
read by nothing.

**Held, not skipped.** Every tick between the send instant and the session's
start asks again, so:

- a week that is not **published** holds the email (published stands in for a
  week being ready), and the first tick after it is published sends it, if the
  session is still ahead;
- a week published only after its session has started is never sent about;
- an email with an **empty fact** (the group's day and time, the week's
  title, what the week asks for) is held whole rather than sent without it,
  and one card goes on the boards of the programme's lead and the admins
  saying what is missing ("Week 4's email held: Group B"). Filling it in sends
  the email on the next tick and archives the card. The weekly feedback form
  and a recipient's name are values it may go without, and so is the room:
  a session in a room not booked yet goes with its own line, "Room to be
  confirmed: we'll email you as soon as it's booked, and it'll be on your
  programme page." (since November 2026; it used to be held for one).

**Each person's own line about an earlier week.** Somebody whose earlier
week is not done (its session has passed, they had joined the group by then,
and the week is written as blocks and published) gets one more line in their
email: "Week 1 isn't done yet either: it's still open on your programme
page.", or "Weeks 1 and 2 aren't done yet either: ...". Read before the claim
with the rest (`earlierWeeksNotDone`); a read of it that fails leaves the line
out of everybody's email rather than hold it. The same holds for the push
lane, which builds the email in the same place.

**Never a meeting link.** An online week says "online"; a room with a link in
it is not printed. It goes as a room not booked yet, saying "Room to be
confirmed", and since it is a mistake rather than a room still to book, the
schedule puts one card on the boards of the programme's lead and the admins
("Week 2's room holds a link: Group B"), as it did while such an email was
held. A group set to meet online with no link yet is told the day and time
and nothing of where; Publish's "What can follow by itself" says which groups
are which, by the email's own `weekOpenPlace`.

**It may only be switched on where the scheduler is running**, because
switching it on also stops the push from sending. Prove it on dev with **Run
now** on a run whose next session is inside the window, then switch it on.
Switched on in the middle of a week, it sends at once to every group whose
session is within six days and whose email has not gone yet; the shared claim
stops anybody getting a second email about the same session.

#### `courses-week-reminders`

"Reminders before a session": 3 days and 1 day before each of a group's
sessions, at 9am in London, one email to each person due at it: that week's
day, time and place, how to say they can't make it, what a certificate needs
where the run has a rule, and what is left of their week if anything is (the
lines the check before Submit names). **Ships switched off.** A notice
(docs/notifications.md, surface `course-week-reminder`): it reaches them
whatever they unsubscribed from, and says why above its words.

| | |
| --- | --- |
| Marker | `schedulerMarkers/weekremind__{groupId}__{sessionKey}__{uid}__{3\|1}`, one per person per reminder |
| Due | from 9am on its day for 12 hours (`maxLateHours`), and never once the session has started |
| Who | every active learner whose session that week is the session's group's (somebody on a one-week visit at the host's, never their own group's) and who has been told their group; never a facilitator |
| Weeks | each week the session covers (two, for the session after a cancelled one); a session none of whose weeks is written as blocks and published is reminded about by nobody |
| Runs scanned | status `applications-open`, `applications-closed` or `running`; archived groups skipped |
| `maxPerTick` | 100 |

**Who is sent what** is decided in one place, `sessionReminderVerdict` in
`src/lib/scheduler/jobs/weekReminders.ts`:

- Everybody due at the session gets the reminder of the session. Its first
  sentence is that week's, from the resolver every reader of a session uses:
  "Group C's week 5 session is on Thu 26 Nov, 6pm to 8pm, in Portland A21
  (University Park), with Rahul." A week with its own room says that room; a
  moved week its new day, time and room; a week with no room, or whose room
  was cleared for that week on a group with a usual room, says the room is
  still to be confirmed and will be on their programme page as soon as it's
  booked, never the usual room; a week held online (its own
  mode, or the Online campus, the rule the rooms pages use) says "online",
  and that the link is on their programme page only when one is set for that
  week and passes the card's own check (the link the programme page's
  session card shows). Never a meeting
  link. The
  facilitators named are the group's who still stand behind the role, by first
  name; an incubator's people are told of no group and no facilitator ("Your
  week 5 session is ..."). Then "Can't make it?", then the certificate
  sentence (`certificateNeedsFor`, worked out from the same facts the
  programme page uses, so the two say the same; never a count of what they
  missed), then what is left of each week the session covers for them that is
  not done, each with its own list. A week that is done has no list; the
  reminder still goes. Somebody moved to another group from a later week is
  reminded by the group they are leaving for the weeks before, but their
  programme page shows the new group's card, so their email leaves out
  "Can't make it?" and the link sentence (`programmePageShowsSession`).
  Somebody on a one-week visit is reminded of the HOST's session that week
  alone, once at each of the two moments, and never of their own group's
  session that week: the host's day, time and place and the host's
  facilitators, about the visit's week alone, judged on their own group's copy.
  Their page shows the visit's card for that session, so the reminder says the
  link is on their programme page as the card shows the host's link, and says
  "Can't make it?" where the card offers it (never to somebody who
  facilitates their own group, whose own Can't make it is the instant one);
  where the page draws no visit card (their own group no longer meets, or the
  host's register already says the session was not held) it says neither.
  An excusal for their own group's session is no excusal from the host's:
  they are reminded of it. Who is not coming is asked of the host's session,
  its register and its requests. The certificate sentence reads each week's
  session's group, the host's register for the visit's week, as their
  programme page does.
  Its button is "Open your programme page", for
  everybody, to the run's own page. The line above its words says why it
  reached them in its own words (`sessionReminderReason`, naming the
  programme); the reminder about what is left keeps the reminders' own line,
  and its own button to the week.
- Somebody who will not be at the session is never told to come to it: an
  excusal for the session that stands (an approved request, or their line
  marked excused, as the register reads it with `excusalStandsFor`), or a word
  in advance that they can't make it (the programme page's `cantMakeItState`:
  "Most weeks, not all", or a word said before requests). With something of
  the week left they are sent the reminder about what is left, in its own
  words ("Your AGI Strategy session is on ..."); with nothing left, nothing. A
  request still waiting for an admin, or declined, is no excusal: they are
  reminded of the session.

**Done is the one meaning** (`weekDone`, "The week stays open"): every
reading and step its tasks count ticked, and either the old Submit pressed or
everything written it counts written and sent. It is asked as each reminder
goes, so somebody who finishes after the 3-day reminder is sent the 1-day one
with no list. A session that is cancelled has no reminders; the session after
it reminds about both weeks. A moved session is reminded about on its new date.

Somebody claimed and not mailed is stamped on their marker with why:
`excused` (not coming, and nothing of the week left); `locked` (the programme
has closed, so nothing could be done in it now; `submitted` on a marker
written while weeks locked at Submit); `joined-late` (the session started
before they were told their group, or they have none); `stale` (the reminder
is more than 12 hours late; stamped once, within a day of going stale, and
then left alone); and the notice audience's own reasons, `no-account`,
`no-address`, `same-inbox` and `suppressed`. `done` is no longer a reason; it
is on markers written before everybody due at a session was reminded.
Somebody who left the programme holds no place and is not considered at all.

**Proving it on dev.** Run now emails REAL people: every person due at a
session 1 or 3 days away on every live run of the dev project. Prove it only
on a run the test harness made, whose people are the harness's own
addresses.

#### `courses-register-reminders`

Emails a group's facilitators ONCE when a session's register is still not
finished `unmarkedRegisterGraceHours` (36 by default) after the session ENDED.
Once somebody took the register in a facilitator's place it emails the person
who took it, or who gave it, instead, and with no cover it emails only the
facilitator who last saved it when one did (see "Covering a register").
**Ships switched off.** Each facilitator's own "Tasks and worksheets" email
switch is its off switch; a facilitator whose account no longer has standing
is skipped.

| | |
| --- | --- |
| Marker | `schedulerMarkers/regremind__{groupId}__{sessionKey}__{uid}`, one per facilitator |
| Window | sessions whose END is between the hours and the hours plus 24 |
| Runs scanned | status `applications-open`, `applications-closed` or `running`; archived groups skipped |
| `maxLateHours` | 72 |
| Config | `unmarkedRegisterGraceHours` (36) |

A skipped facilitator is stamped on their marker with the reason (`opted-out`,
`no-standing`, `no-address`, `suppressed`), so "why did Sofia not get it" is a
marker to read rather than a log to search.

#### `courses-runs-complete`

Moves each live course run whose groups have gone out (its
`allocationPublishedAt` is set) to Completed once its work has closed: the end
of the London day 14 days after its last session unless the run says otherwise
(`workClosesAt` in `src/lib/courses/weekWork/closes.ts`, the moment every week
of it shuts). Never at the end of the last session: until work closes the last
week's register reminder, the unmarked-register card, the check-in reminder,
each facilitator's My programmes and people's Home still need the run to be
live, and a completed run drops out of all of them.

| | |
| --- | --- |
| Handler | [`src/lib/scheduler/jobs/runsComplete.ts`](../src/lib/scheduler/jobs/runsComplete.ts), the move in `src/lib/courses/runStatusMove.ts` |
| Reads | `courseRuns` where `status` is one of Applications open, Applications closed, Running (one `in`), then each one's groups (one equality) |
| Writes | the run's `status` and `updatedAt`, through the status route's own checked move, stepping through Running from an application stage |
| Marker | none: a completed run no longer matches the read, and the move is a transaction that writes nothing when the status is already there |
| Stale after | never: a run whose work closed is completed whenever the tick next reaches it |

**Ships switched OFF.** It emails nobody, but completing a run stops its
emails and reminders and takes it off people's Home, so an admin arms it from
the scheduler panel. While it is off the tick never calls it, so it reads
nothing, and a running run stays live until an admin presses "Mark it
completed now…" on the programme's Settings. Skipped: an archived run, a run
being destroyed, a draft, a run whose groups have not gone out, and a run whose
groups date no session.

**Only once the groups have gone out, so its day cannot be moved from a
browser.** From then on every date the close is worked out from (the run's
start date and week plan, each group's slot and overrides) is held for every
browser writer (`runDatesKeptOnceGroupsOut`, `groupTimeKeptOnceGroupsOut`), and
`workClosesAfterDays` is an approver's or an admin's at any time, beside the
status, and a run is created without it unless an approver creates it. So the
day it acts on moves only through the routes or through somebody who may
complete the run anyway. Before then the start date and the groups' times
still change from the run editor, so a run whose groups never go out stays
live until an admin marks it completed.
`scripts/rules-tests/tests/course-run-complete-day.test.mjs` runs the number
as each kind of writer.

Its record is the tick's receipt (how many, in the note) and one log line per
run, by id. The programme's Settings reads the same switch
(`RUNS_COMPLETE_JOB` in `src/lib/scheduler/registerJobs.ts`, held to the
registration by `tests/course-register-jobs.test.mjs`), with the scheduler's
own switch and whether the run's groups have gone out, to say whether a run
completes by itself.

**Which runs it completes, and which it never does.** It completes a live run
only once Publish has sent its groups out: `allocationPublishedAt` is stamped
by the publish route and nothing else. Every other live run stays live until
an admin marks it completed, however long ago its work closed: a run nobody
has pressed Publish on, which includes an open-mode run where people choose
their own group. When an admin first switches the job on, every live run in
the project whose groups have gone out and whose work has already closed is
completed on its first tick, whether a programme names it or not and
whatever its stage (Applications open or closed, or Running). Each leaves the
catalogue, people's Home and the facilitators' menu at once. Before switching
it on, look at which live runs those are.

#### `courses-unmarked-registers`

Raises a task for every group whose register is still not finished
`registerTaskHours` (60 by default) after the session ended. Assigned to the
lead of the programme that names the run, while that account still meets the
bar a lead is appointed behind, and to every admin; a run no programme names
goes to the admins alone. `committee` visibility, `source: "course-register"`,
due at the session's end plus the hours, born notified so it emails nobody.

| | |
| --- | --- |
| Marker | `schedulerMarkers/unmarked__{groupId}__{sessionKey}` |
| Task id | `tasks/course-register__{runId}__{groupId}__{sessionKey}` |
| Window | sessions whose END is between the task's hours and those hours plus 24 |
| Runs scanned | status `applications-open`, `applications-closed` or `running`; archived groups skipped |
| `maxLateHours` | 72 |
| Config | `registerTaskHours` (60), `unmarkedScanBudgetMs` (12000), `maxFollowUpTasksPerTick` (25) |

**The window is a band, not a threshold.** "Older than the grace" would
re-derive every unmarked session of the whole term on every tick; the marker
would suppress the writes and the reads would still happen. A 24-hour band over
a tick every 15 minutes gives each session about ninety-six chances to be seen,
which covers a scheduler that has been down for most of a day. The cost: a
register still unpushed a week later has one card and gets no second one, so
the board is the only record.

**An archived group raises no card**, as the facilitators' reminder skips it:
nobody is chased for the register of a group that no longer meets. Its
finished registers count exactly as before.

**It scans every live status, not `running` alone.** The pre-course holds its
six sessions while the admission round is still open, so its run sits at
`applications-open` throughout. Scanning `running` only would miss the one
cohort the job exists for: brand-new facilitators marking their first register.

**Unmarked means NOT PUSHED**, which subsumes "no register document" and "a
register with no marks". The push is the thing the card asks for, and a
half-marked register has had none of a pushed one's effects. A session switched
to **Didn't happen** is complete and is never chased.

**It is resumable.** `maxFollowUpTasksPerTick` caps writes, and writes are not
where a tick runs out of time: a quiet week writes nothing at all and still
walks every run, every group and every session in the band. So the scan carries
its own budget (`unmarkedScanBudgetMs`, floored by whatever the tick has left)
and a cursor over the run list at `config/schedulerCursors`. Out of time means
"stop, remember the last run finished end to end, report `hasMore`". A run
interrupted part-way through is rescanned from its first group next time, which
costs reads and writes nothing.

**If a card lands at a weird id.** A task's id says nothing about who made it.
When a task already sits at the job's deterministic id, the job reads the
document back and accepts it as
its own only when the source, the cohort pointer and an admin completer all
agree; otherwise it mints at `…__alt` and logs
`follow-up id occupied by a foreign task`. If both ids are taken the marker is
left unsent, so it reaches **Stuck sends** rather than pretending a card exists.

**Closing a card by hand.** Push the register and it archives itself. If the
register genuinely cannot be pushed, archive the task from the board: nothing
re-raises it, because the marker is already stamped.

**Losing the cursor is safe.** Clearing `config/schedulerCursors` by hand means
"start from the top", which costs one repeated scan; every unit of work is
marker-guarded, so a second look writes nothing.

**A run that keeps throwing is stepped over.** One bad run never stops the pass:
the scan logs it, counts it in the row's `failures` map on
`config/schedulerCursors`, and carries on down the queue. A run that has thrown
on three consecutive passes is skipped from then on, logged as `stepping over a
run that keeps failing` on every pass it happens and counted on the receipt. The
count clears itself the moment the run scans cleanly; to force a retry after
fixing the run, delete this job's row from `config/schedulerCursors`. Nothing
else recovers it, so a receipt reporting `runs stepped over` week after week is
a thing to go and look at rather than background noise.

**Switch it off on the panel until dev has seen it work.** The job has no
per-job default-off flag of its own yet, so the first tick after a deploy runs
it for real against whatever cohorts are live. Turn it off on the site status
page **before** the deploy reaches an environment with real facilitators on it,
and only turn it back on once dev has shown all four scenarios: a session
crossing the 64-hour mark raising exactly one card; a second tick over the same
session raising none; finishing the register archiving the card it raised; and
a task id that is already taken going to the `__alt` fallback rather than
overwriting anything.

#### `event-surveys`

"Surveys after events" on Site status. The survey after an event that its
event's Survey after step set up, when publishing set it up: on every tick it
reads the surveys still waiting for it (`auto.pending`), opens each at its
event's start (making its QR code then), emails it when its step said (a
number of whole hours after the event ends, never when it goes only by hand),
with the one question for people who had a place and weren't checked in, and
sends its one reminder 3 days after it went. The contract is docs/surveys.md,
"Surveys after events".

| | |
| --- | --- |
| Handler | [`src/lib/scheduler/jobs/eventSurveys.ts`](../src/lib/scheduler/jobs/eventSurveys.ts) |
| Marker | `evsurvey__{surveyId}__send` and `__remind`, per survey; the press itself writes each person's row with their own link |
| Surveys looked at | those with `auto.pending`, which a survey drops once nothing is left for it, or when it closes a week after its event |
| Cap | 300 emails per tick, and its share of the tick's budget |
| Stale after | 24 hours: later than that nothing goes by itself, the event's Survey after tab says so, and its organisers can still send it there |

**Ships switched off.** It emails people. While it is off nothing opens or goes
by itself, and the editor's step and the Survey after tab say so; an event's
organisers send it with "Send it now", which opens it too. Switched on, a
survey whose time passed more than a day before is not sent by itself, so
switching it on never mails the people of every recent event at once.

#### `surveys-check-in-weeks`

"Check-in weeks for programme leads" on Site status. A programme's lead reads
the check-ins at the end of its groups' sessions a week at a time, and a
week's check-ins are fixed when it first shows: on every tick this job looks at
every run exactly one programme or intake names, on a term of either kind, and for each week that is whole (every
session of it that can have a check-in is past its check-in time, and none of
its check-ins is open), has begun and is not fixed yet, it records which
check-ins the week has. The lead's Check-ins view and the Overview read only
weeks so fixed, so a week shows to the lead from the first tick after it is
whole. The contract is docs/surveys.md, "Check-ins at the end of a session".

| | |
| --- | --- |
| Handler | [`src/lib/scheduler/jobs/surveyCheckInWeeks.ts`](../src/lib/scheduler/jobs/surveyCheckInWeeks.ts) |
| Record | `checkInWeeks/{runId}__w03`, one per run and week, created once and never changed |
| Marker | none: the record is created with `.create()`, so two ticks at once fix a week once |
| Runs looked at | every run exactly one programme names, whatever its status; a run being destroyed is left alone |
| `maxLateHours` | 0: a whole week is fixed whenever the tick next reaches it |

**Ships switched on.** It emails nobody, so it takes the registry's default,
as `surveys-names-off` and `anonymous-feedback-move` do. Switched off, no new
week of check-ins shows to any programme's lead (the Surveys tab says "Shows
shortly after every group's check-in this week has closed" for as long as it
is off), and each week then shows at the first tick once it is on again. Where
the tick is not armed at all, no week shows to a lead.

**A run that fails to read** is logged (`a run's weeks of check-ins could not
be looked at`) and stepped over, so other runs' weeks still show, and the
receipt's note says how many runs were not looked at. The next tick tries it
again.

**Deploying it** owes the rules block for `checkInWeeks`
(`allow read, write: if false`), which a rules deploy carries; it needs no
index. A week that was already showing on the day it deploys shows again from
the first tick, with the check-ins it has then.

### Budget, re-arm, and the Cloud Run caveat

The backend's request timeout was 60s when this was written and is 300s since
27 October 2026 (`apphosting.yaml`, `runConfig.timeoutSeconds`), raised for
Claude's comparisons of a programme's applications. The tick still keeps inside
60s. The tick declares `maxDuration = 45` and gives the
job list 28s of that, leaving room to write its receipt and hand off.

When a job reports `hasMore`, the tick calls itself again with `depth + 1`, up
to depth 3. The re-arm gets its own receipt because the receipt id carries the
depth: without it the re-arm would floor to the same 15-minute bucket, hit
ALREADY_EXISTS and return having done nothing, so a backlog would wait a full 15
minutes for the next external call.

The re-arm is **awaited with a short handoff window**, not fired and forgotten.
Outside a request, a Cloud Run container's CPU is throttled to near zero, so a
detached `fetch` after the response has been sent may never open its socket, and
the re-arm silently never happens. Awaiting keeps the parent's CPU allocated
until the child request has at least been accepted.

The trade-off, stated plainly: the child does not answer until it has finished
its own work, so the parent cannot wait for it (that would chain four full ticks
into one request and bust the platform timeout). It waits 8 seconds and aborts,
which Cloud Run may propagate to the child as a client disconnection. If it
does, the backlog waits for the next 15-minute call. That is safe by
construction (every job derives its due state at tick time and every send is
marker-guarded), so a dropped re-arm costs latency, never correctness. The
receipt records what happened either way, under **More** on the Recent ticks
table.

**Ticks overlap, and that is expected.** The parent stops answering when the
handoff window closes but the child keeps working, so a re-arm chain that starts
near the end of a bucket is still running when the external scheduler delivers
the next tick. Nothing prevents that and nothing should: the alternative is a
lock, and a lock that outlives a crashed container is how a scheduler goes quiet
for a day.

The rule that follows, for anyone writing a job handler: **every handler must be
safe to run concurrently with itself.** Claim a marker before the side effect,
one marker per unit of work, and let the `.create()` decide who owns it. A
handler that instead reads a list, does the work and writes a "done" flag at the
end will double-send the first time two ticks meet.

### If the scheduler is down on a day something is due

Every job ships with a manual path, and that is deliberate: this whole lane is
survivable to cut under time pressure.

- **Run now** on the panel runs one job immediately.
- Deadline reminders additionally have a Send now on the round page, so a
  slipped tick is a click on three named dates rather than a missed deadline.

### Rules and indexes

`schedulerMarkers` and `schedulerRuns` are both `allow read, write: if false`,
shut to every client, admins included, because a client able to write a marker
could permanently and silently suppress a send, and a client able to write a
receipt could make the next real tick believe it had already run. With
`if false` on both, the blocks are identical to Firestore's implicit deny, so no
rules deploy is strictly owed for them; they are written out so the lockdown is
stated rather than assumed.

`config/schedulerCursors`, where a resumable job leaves its place, is one more
document in the existing server-only `config` collection and rides that
collection's explicit `allow read, write: if false` block. No new collection, no
rules change, and nothing in it names a person.

One composite index is owed before the panel's per-job marker drill-down works:

```
schedulerMarkers: job ASC, claimedAt ASC
```

Deploy with the rest:

```sh
npx firebase deploy --only firestore:rules,firestore:indexes --project <default|dev>
```

Composite indexes take a few minutes to build and the query fails until they
are `READY`.

### Retention (a one-time owner step, per project)

Both collections grow forever on their own. A tick every 15 minutes is about
35,000 receipts a year, and a marker is written for every unit of timed work the
platform ever does.

The code already writes the field the cleanup keys on:

| Collection | Field | Written when | Horizon |
| --- | --- | --- | --- |
| `schedulerRuns` | `expiresAt` | the receipt opens | 90 days |
| `schedulerMarkers` | `expiresAt` | the marker settles (`sentAt` or `skippedReason`) | 180 days |

A marker still in flight, and one stamped `failedAt` waiting on **Stuck sends**,
deliberately get no `expiresAt`: neither may vanish from under the person it is
waiting for. Retry clears the field along with the skip that set it.

Markers get twice the receipt horizon because they answer a question that
arrives late: "did this person actually get their email", asked in February
about a January send.

**The field does nothing until a TTL policy exists**, and creating one is an
owner-level step (`datastore.owner`, or Firestore Database Admin) that is not
part of a deploy. Do it once per project, on both:

```sh
gcloud firestore fields ttls update expiresAt \
  --collection-group=schedulerRuns --enable-ttl --project=<PROJECT_ID>

gcloud firestore fields ttls update expiresAt \
  --collection-group=schedulerMarkers --enable-ttl --project=<PROJECT_ID>
```

The same two switches live in the Firebase console under Firestore, TTL. Either
way it is a setting on the project and not part of a deploy. Check it with:

```sh
gcloud firestore fields ttls list --project=<PROJECT_ID>
```

Deletion begins within 24 hours of a document's `expiresAt` and is a background
sweep, not an instant. A row with no `expiresAt` is never collected: delete
such rows by hand if they matter.

---

## Draft course and run reads (V3 W3 PR20)

### What changed

A course with `status: 'draft'` and a run with
`status: 'draft'` are readable only by staff, and the authored programme
page follows the course it belongs to:

| Collection | Who may read a DRAFT |
| --- | --- |
| `courses` | admins, `draftCourse` or `approveCourse` holders, the `authorUid`, anyone in the course's `collaboratorUids` |
| `courseRuns` | admins, `draftCourse` or `approveCourse` holders, the run's `authorUid` |
| `coursePages` | admins, `draftCourse` or `approveCourse` holders, at EVERY status |

Every other status is readable by any signed-in account for the first two.
For `courseRuns` the predicate is `status != 'draft'`, not "published or
archived": there is no `published` member of `CourseRunStatus` (it is `draft`,
`applications-open`, `applications-closed`, `running`, `completed`,
`cancelled`), and `archived` is a separate boolean orthogonal to status. A
pending applicant can read an `applications-open` run, which is
what the funnel needs.

`coursePages` is the flat staff predicate rather than a status test because
the page document carries no status of its own: the status lives on the parent
course, and resolving it would need a `get()` billed once per candidate
document on a list, which is the pattern the rest of `firestore.rules`
refuses. Nothing loses a surface. The only client-direct reader is
`useCoursePage`, mounted by `CoursePageEditor` at
`/admin/courses/[courseId]/page`, whose gate is `requireCourseAuthorPage()`
(admin, `draftCourse` or `approveCourse`), exactly the predicate. The
logged-out marketing page is served by `fetchCoursePage.ts` on a server
component through the Admin SDK, which bypasses rules.

### Three consequences worth knowing before you debug something

**1. A course collaborator without a course permission cannot read a draft
run.** `collaboratorUids` lives on the COURSE document; a run carries only
`authorUid`. Honouring collaborators on the run would need a `get()` on the
parent course from inside a read rule, which is billed once per candidate
document on a list and is the pattern the rest of `firestore.rules` refuses.
Nothing loses a surface today: every client-side reader of a run document
(`RunEditor`, `WeekEditor`, `CoursesList`) sits under `/admin/courses`,
whose gate is admin OR `draftCourse` OR `approveCourse`, so a permissionless
collaborator cannot reach any of them anyway. If that changes, denormalise the
roster onto the run as a server-pinned array rather than adding the `get()`.

**2. An unfiltered client list over `courses` or `courseRuns` fails for a
caller with no course permission.** Firestore judges a list on the query's
potential result set, not on the rows that come back, so an unfiltered query
is refused even when every stored document happens to be published. This is
fine today because no such list is issued: `useCourses()` and
`CoursesList` both run inside `/admin/courses`, and every public and
learner surface reads through the Admin SDK fetchers in
`src/features/courses`, which bypass rules. A future member-facing list must
constrain on status, and the constraint DIFFERS by collection because the two
rules do: `where("status", "==", "published")` for `courses`, and
`where("status", "!=", "draft")` for `courseRuns`, which has no `published`
member to ask for. Either narrows the candidate set to documents the rule
already allows. `RoundEditor` is the one caller that can
run as a permissionless account (an appointed admissions reviewer who is SU
committee and holds no course key): its unfiltered `courseRuns` read fails
for that person, it catches its own rejection, and the run pickers it
feeds render only for `canAuthor`, so nothing that person is shown depends on it.

**3. A read of a course or run document that does not exist returns
`permission-denied` to a non-staff caller, not `exists === false`.** Both
rules dereference `resource.data` to test the status, and on a missing
document `resource` is null, so the clause cannot pass and Firestore refuses
rather than returning an empty snapshot. A staff caller is unaffected, because
the permission clauses that follow are resource-independent and one of them
still matches. So a client that distinguishes "no such course" from "not
allowed" by catching the error has to stop: for a plain member the two are
the same response, and the honest message is "we couldn't load that course".

### What signed-in accounts can read

`courseRuns/{runId}/weeks` is `allow read: if isSignedIn()`. The week documents
are read client-direct by `useWeek`,
`ProgressBody` and `useGroupWeeks`, the last of which issues an unfiltered
`getDocs` over the subcollection, and a week document carries no status of its
own to test.

### Deploying it

The usual ordering worry (deploy rules before the
code that needs them) does not apply: nothing in the app needs this rule to
function. It is a rules-only deploy:

```sh
npx firebase deploy --only firestore:rules --project <default|dev>
```

No index is owed.

**Rollback** is a rules-only deploy of the previous file; there is no data
migration and no code depends on the rule. If a surface breaks after the
deploy, the symptom is a `permission-denied` on a `courses`, `courseRuns` or
`coursePages` read, and the first question is whether the caller holds
`draftCourse` or `approveCourse`, followed by whether the failing read is an
unfiltered list, and then whether the document exists at all (consequence 3).

## FINISHING A REGISTER, and "Week N is open"

A facilitator marks their register during the session, and every tap saves:
the page says "Saved 7:58pm" after each one. Nothing has left the building at
that point: the register is a draft and nobody outside the room can see it.
The button under it ends the register, and **what it is called and what it
does depend on one switch**, the `courses-next-week-email` job's on Site
status:

| The switch | The button | What pressing it does |
| --- | --- | --- |
| Off (how it ships) | **Push attendance** | locks the register, rebuilds everyone's totals, shows people their marks, closes the follow-up card, and emails the group about its next session |
| On | **Finish the register** | the same, and emails NOBODY: the job sends "Week N is open" 6 days before each session at 9am, whatever happens to the register |

The register's page says which, in the board's words, every value read from
records: the group, when the next "Week N is open" goes, who is reminded and who gets
a task if nobody finishes.

While the push sends the email, the page also says what each press will email
before anybody presses. The foot under the register and the confirm in front
of its button read one answer, which the register's GET works out for every
register on the page from the push's own decision (`src/lib/courses/pushEmail.ts`):
the session after the one being finished, in the group's whole schedule with
each week's changes applied, and whether its email can go and to how many. So
the confirm names the group and how many it reaches ("Everyone in Group B gets
one email about week 4 on Tue 10 Nov: 3 people.", or "2 of the 3 people in
Group B get one email ..." when somebody's address is suppressed or there is
none: the email is a notice, so switching course emails off does not stop it), says that the email about a cancelled session
tells them it is off, and says why nobody is emailed when nobody is: the
group's last session, a week not published yet ("Nobody is emailed: week 4
isn’t published yet, so the group won’t be sent a reminder."), an email that
has already gone, nobody in the group set up to receive email. The push asks
the same decision again when it is pressed, so a week published after the
page was read is sent about, and the push's answer says what happened.

### What finishing does, in the order it does it

1. **One transaction** stamps `pushedAt` and `pushedByUid` on the register, and
   recomputes every member's `courseEnrolments.attendance` rollup IN FULL from
   that group's finished registers. Never a delta: a mirror that can be rebuilt
   from its source cannot drift from it.
2. **The follow-up card closes**, if the scheduler raised one.
3. **Only while the switch is off**, the group is emailed about its next
   session: the send marker is claimed by a standalone `.create()` OUTSIDE that
   transaction, at `courseNudges/gnudge__{runId}__{groupId}__{nextSlotStartKey}`
   (plus a `-{occurrence}` suffix from a week's second session onwards), and
   then one message goes to each member. A create collision inside a
   transaction aborts the whole transaction, so claiming it there would unlock
   a register because an email had already gone.

The consequence worth knowing on the night: **a send failure leaves the
register locked and the figures correct**. A second press is an idempotent 200
that sends nothing, and the mail is recovered by an admin (below) rather than
by pressing again.

### The push and the schedule never both send

Two things hold it, and either alone would:

1. **The switch.** The push route and the tick read the same switch through
   one function (`nextWeekEmailIsScheduled`): the push sends only while it is
   off, and the tick runs the job only while it is on. A switch read that fails
   in the push route is taken as "off", the direction that still sends.
2. **One claim.** Both lanes claim the same `gnudge__` document with
   `.create()` before the first message. A switch flipped between a push and a
   tick finds the claim taken and sends nothing.

`tests/course-register-ends.test.mjs` holds both: the push after the schedule
has sent, and the schedule after the push has sent, each send nothing.

**Turning the schedule on is the whole switch-over.** Do it only where the
scheduler is running (a backend whose tick is armed), because it also stops the
push from sending. Prove it on dev first with **Run now**.

### After finishing

The register is admin-only. An admin corrects it from the same grid: marks, the
**Didn't happen** switch and the session note all stay available to them on a
finished column, and every change appends its own `courseAudit` row with the
before and the after. Participant notes stay open to the facilitator,
deliberately: they are usually written after the session rather than during it.

Finishing is also what makes the session visible to the LEARNER. Their own row
appears on their course home (the **Your progress** card) as soon as the
register is finished, and not before: `courseAttendance` stays `read: if false`,
and the only route to a member's own mark is the overview payload's
`ownAttendance`, which drops any register with no `pushedAt`. So a register a
facilitator is halfway through saving shows nobody anything, and a session
nobody ever finished simply does not appear on any member's list.

A cell left blank in a FINISHED register reads "Not marked" on that list, while
the summary line above it (and the reviewer's figures, and any completion bar)
counts it as an absence. That disagreement is deliberate: the count has to
treat a finished register as finished, and the row should not turn a
facilitator's slip into an accusation. If a member reports a wrong mark, an
admin corrects the register and the figures follow.

### Recovering a send that failed

The register locks and the figures move BEFORE the first message goes out, so a
transport failure leaves a locked register and an unmailed group. The marker is
already claimed, so pressing again reports "already" and sends nothing. That is
the correct default, and it is why there is a second lane.

**Resend the week's email** sits on a finished column for admins only. It
re-sends this group's email and **nobody else's**, and it records the re-send
on the group's marker (`forceCount`, `lastForcedAt`, `lastForcedByUid`, and an
entry in `forces` naming the marker it went over). Use it when a facilitator
reports "nobody got the email". While the email is on its schedule, Resend
only ever re-sends an email that has gone: it never sends one early, and it
holds the schedule's rule, whole or not at all. It is also how an admin sends
a week's email whose week was not published when its register was pushed:
mark the week ready, then Resend.

What can and cannot fail after the claim, so the failure a report describes can
be placed: the settings, the template, the week and the audience are all read
BEFORE the marker is claimed, so the only thing left that can fail after it is
the transport itself.

### The sends, and which is which

| Send | Who presses it | When |
| --- | --- | --- |
| "Week N is open", while the schedule is off | the group's facilitator, by pushing the register | after every session, about the next one |
| "Week N is open", while the schedule is on | the `courses-next-week-email` job | 6 days before each session at 9am, the first included |
| The reminders before a session | the `courses-week-reminders` job | 3 days and 1 day before each session at 9am, to everybody due at it, with what is left of their week if anything is |
| Remind, by hand | the group's facilitators, the programme's lead, admins, on the group's page | any week whose work is open, before its session or after it, to the people whose week is not done |
| Resend the week's email | an admin, on a finished register | recovery |

**Week 1 is open goes only on the schedule.** No register is finished before a
group's first session, so the push cannot send it; while the job is off, the
placement email Publish sends is what tells people about their first session.
The weekly nudge and the run-wide catch-up it was are gone.

**Residual risk: a mid-term `startDate` edit.** The group's claim is keyed on
the session's slot, and an edit of a few days can move a slot while leaving
its session on the same date (`tests/course-schedule-changes.test.mjs` pins
it). That session's email then has no claim under its new key, so the job can
send it again while its window is open. Remedy: edit a live run's start date
by whole weeks only, or switch `courses-next-week-email` off until the edited
sessions have started. A whole-week edit moves every session to a new date,
and an email about a new date is a new email.

### If nobody finishes it

The group's record waits, and so (while the schedule is off) does its email.

**First, the facilitators are reminded.** `unmarkedRegisterGraceHours` (36 by
default) after the session ENDS, the `courses-register-reminders` job emails
each of the group's facilitators once, naming the register and the button.
It ships switched off.

**Then the lead and admins get a task.** `registerTaskHours` (60 by default)
after the session ends, `courses-unmarked-registers` raises a card for the
lead of the programme that names the run and every admin, saying what is
waiting on the press and what to do about it. Finishing the register archives
the card. The card emails nobody, so watch the board in the first fortnight:
with several groups a quiet week can put a dozen cards on it, and a board
people mute is a board that stops working.

### The knobs

All live on the site status page, under Course settings:

- **Weekly feedback form** (`config/courses.weeklyFeedbackUrl`). Rides "Week
  N is open" from a group's second session on, as a line of its own ("Tell us
  how the last session went"). Leave it empty and the email has no such line,
  which is a complete state rather than a broken one.
- **Unfinished register: reminder to facilitators after (hours)**
  (`unmarkedRegisterGraceHours`, 36). The key is older than the reminder: it
  used to be when the admins' task was raised, and kept its name and number
  when the task moved later.
- **Unfinished register: task for the lead and admins after (hours)**
  (`registerTaskHours`, 60). Always later than the reminder; the panel refuses
  a value that is not.

Two more sit on `config/courses` with no editor, because they are scheduler
cost dials rather than product settings: `unmarkedScanBudgetMs` (12000, the
scan's own wall-clock bound) and `maxFollowUpTasksPerTick` (25, the cap on
cards raised in one tick). Set them from the Firestore console if a scan is
consistently reporting `hasMore`. Missing means the default, always.

`unmarkedScanBudgetMs` is a share of the 28s the tick hands its whole job list,
and it is meant to **shrink as jobs are added**. The two register jobs added
beside it carry their own fixed budgets (10s for "Week N is open", 8s for the
reminders), and every job checks what the tick has left before it starts, so a
slow one costs the jobs after it a quarter of an hour, never an email.

### A cancelled session

A session that did not happen is called off with **Change this week**, after
the fact as before it: Cancel and keep pace, or Cancel and push the rest back a
week, with a reason, a preview and an optional notice (see "It didn't happen"
under "Covering a register"). The register's own **Didn't happen** switch no
longer takes a NEW not-held: its write route answers with one sentence saying
where It didn't happen now lives. A register that already says it did not
happen (none on production) reads exactly as before, leaves every denominator
and is never chased, and an admin's correction of a finished register keeps
its switch.

A session cancelled ahead of time, through "Change a session", is never chased
either, and its own email says it is off: see Changing a session. Its column
reads **Not held** and its register needs nothing: a mark, the switch, a note
and the push are each refused. To hold it after all, use Hold it as usual in
Change a session.

### "Can't make it", before a session

Somebody taking part in a group can press **Can't make it** on the ticket of
their group's next session, on their programme page, until the session starts
(`POST /api/courses/groups/[groupId]/cant-make-it`). It writes their own line
of that session's register and nothing else: `records.<uid>` as `excused`, and
`excusedInAdvance.<uid>` as when they said so. **I can make it after all**
deletes both while the session has not started. On a course a combined form
names, nobody is emailed either way. On an intake's course it is open to
everybody named in the group, and the first press for a person and a session
emails the group's facilitators, once; see "A participant's four choices on an
intake" below.

The same write records the sessions ticked under "Most weeks, not all" on the
"Can you make this time most weeks?" card (any session still to come, not only
the next; one unticked later is taken back the same way), and the sessions
staff choose under **They meant some weeks**. When somebody's answer is "Most
weeks, not all", the ticket keeps its list of sessions in step: a press adds
the session, taking it back removes it.

So a register can exist before its session, holding nothing but excused marks.
It is still a draft nobody has marked: nothing has been finished, and the
reminder and the task chase it after the session exactly as they chase a
register with no document. The register's page says who told us, in a line
over the grid for each session still to come, and on that person's cell for a
screen reader. A facilitator may record that the person came after all, or
put the line back to excused, and nothing else (see "Excused is an admin's or
the programme's lead's" under Covering a register): the person's
`excusedInAdvance` entry stays with the line, so putting it back restores
their word. An admin's or the lead's mark takes the line over: the marking
route deletes the entry. While the line says somebody else's mark, the person
is asked to tell their facilitators rather than press again.

The press is refused once the session has started, on a session called off
through Change a session, and on a register that is finished or says the
session did not happen. Deleting an account clears its `excusedInAdvance`
entries with its other register keys. A session moved through Change a session
keeps its register, so a person who told us about the old day is still
excused on the new one until they press **I can make it after all**. And a
group's pace that would stop teaching a week whose register holds such a word
is refused, as it is for any mark on that register: ask the person to take it
back first. "Most weeks, not all" can record weeks well ahead, so this refusal
is likelier after people answer it: the register's line over the grid names
who told us, for each session still to come.

### "Joining online", before a session

Somebody taking part in a group can press **I'm joining online** on the card
of their next session, on their programme page and on Home, until the session
starts (`POST /api/courses/groups/[groupId]/joining-online`,
`src/lib/courses/joiningOnline/`). It keeps their word on that session's
register (`onlineSaid.<uid>`, when they said it), never as a mark; **I'll be
in the room instead** takes it back. The box at the top of the
facilitators' group page and register asks for a meeting link for that week
while the session has none.

The first time somebody says it for a session, each of the group's
facilitators named on the group, with standing and an address, is emailed
("Daniel Kim is joining week 2 online"): who, the group, the week, its day
and time, and, with no link yet, that the box at the top of their group page
has a field "Meeting link for week 2" and a button "Add the link"; with a
link already, that there is nothing to add. It says it is automated and why
it was sent, and its one button opens the group's page. NEVER THE MEETING
LINK. Never the person who said it: a facilitator who holds a place in the
group they run tells only their co-facilitators. Taking the word back emails
nobody.

Once per person per session, ever: the press decides it in the transaction
that writes the word, from `onlineEmailed.<uid>` on the register, and stamps
it when it tells them. Taking the word back leaves the stamp, so saying it
again emails nobody a second time. The stamp is server only (no route or
page sends it to a browser) and goes with the account. The email is sent
after the write, outside its transaction (`tell.ts`); a failed send never
fails the press, and the press is answered the same either way. Its rows in
the log carry `kind: "course-joining-online"`, the run as the reference
(docs/notifications.md).

### Excused weeks: asking, and an admin deciding

"Can't make it" above records somebody as excused on the spot, with nobody
deciding. Its replacement is a request an admin approves or declines, with a
short reason only admins read. The code is `src/lib/courses/excused/`; the
record is the `excused` kind of `courseRequests`, read by its own normaliser
(`src/lib/firestore/courseExcusedRequests.ts`), so no correction reader sees
one.

On an intake's course nobody asks: the route answers 409 and one sentence to
somebody whose own told place is in the group, before anything is written,
and they use **Can't make it** instead, which stores no reason. Requests
stored before keep their states and are decided as below; the job that takes
their reasons off when the programme closes keeps running.

- **Who asks** (`POST /api/courses/groups/[groupId]/excused`, body
  `{ sessionKeys, reason, inPerson, ownOnline, otherOnline }`): somebody holding a told place in the group, for
  sessions of it from the week they joined, one or several in one request.
  Before a session; or after it, once its register is finished and says
  Absent. Never twice for a week that waits or was approved, never for a line
  that already says excused or that they came, and not once the programme has
  closed. A facilitator of the group is refused and keeps "Can't make it".
  The reason is one line, no link, at most 200 characters. Before it, the form
  asks them to confirm, in order and about the weeks still to come, that they
  can't go to another group's session in person, can't join their own group's
  session online (only where it is held in a room, `onlineOfferedFor`;
  elsewhere the form says so and asks nothing) and can't join another group's
  session online. A session already past (asked about after it) is confirmed
  nothing about, so a request about one alone asks none. The three are plain
  booleans; the route works out which apply from the same rule
  (`confirmationsNeeded`) and refuses in one sentence when one is missing.
  Ticks stand for the weeks they were given for (`confirmationsFor`): changing
  the weeks clears them. The request stores `confirmed: { at, inPerson,
  ownOnline, otherOnline }`, `ownOnline` null where it was no choice, and
  none when nothing was asked; a request made before has none and reads as
  before. Only an admin's page of the request
  shows it, as one line. Asking writes the request and nothing on a register:
  a waiting request never holds a register up. It emails the admins, never the
  reason (see docs/notifications.md); nobody else.
- **Withdraw** (`.../requests/[requestId]/excused/withdraw`, `{ sessionKey? }`):
  the asker, one week or every week still waiting. Nobody is emailed.
- **Approve one week** (`.../excused/approve`, `{ sessionKey, reply? }`):
  admins only, never the person who asked, and only while the person still
  holds an active learner's place in the request's group and the group is not
  archived (otherwise a 409, and the request's page says so before the press).
  In the same transaction the
  register follows: before the session an empty line is written exactly as
  "Can't make it" writes it (`writeExcusedInAdvance`, dated when they asked),
  with `setBy.<uid>.how` `approval`; after it, on a register still being
  taken, an empty or Absent line says excused, set by the approval; on a
  finished register, Absent becomes Excused as a correction made by the
  approval (`registerCorrection/line.ts`'s `ApprovalCorrection`: the
  `corrected` stamp, the figures, one `attendance-edit` history row with the
  request's id and NO reason). A line that says they came, or already says
  excused, a session that did not happen, and a finished register with no
  line for them are left alone, and the week is approved all the same. A
  facilitator's own entry afterwards wins: it is their register. Emails the
  person, with the reply, and, while the register says excused, each of the
  group's facilitators with standing, without the reason.
- **Decline one week** (`.../excused/decline`, `{ sessionKey, reply }`):
  admins only, a reply needed. Nothing on a register changes. Emails the
  person, with the reply.
- **Reply without deciding** (`.../excused/reply`, `{ reply }`): admins only,
  kept on the request and emailed to the person.

Each week is decided on its own, with its own status, who decided, when and
the reply; the request's own `status` follows its weeks (waiting while any
waits, then approved, declined or withdrawn).

**Who is sent what.** The reason, and how often somebody has been excused
this term, reach admins only: one request's page (`loadExcusedRequestPage` in
`excused/page.ts`) and the Requests page, where excused rows are an admin's
alone. A facilitator, the programme's lead and a track lead are sent one of
two facts per person per session and nothing else, on the register's GET
(`excuseRequests`) and the group's page (`people[].excuse`): `waiting` or
`excused` (`excused/facts.ts`). Who approved a line, and when, reach admins
alone; anybody else reads that an approved request set it. The person reads
their own (`excusedFor` in `excused/own.ts`): each session's state, their own
reason while it is kept, who approved and the reply, what a finished register
says when it says Absent over an approval, and never a count.

**Ticks under "Most weeks, not all"** are taken only in a person's first
answer to the group's current asking (`timeQuestionSince`): once they have
answered it (`currentTimeAnswer` is not null), they may untick a week there
and nothing more, and a week to miss later is asked for on the session's card.
A tick never excuses a session whose request waits or was declined. Ticked
weeks read "Said when the time was set". A line said in advance with no
request reads "Said in advance, before requests" only when it was said before
requests began: `REQUESTS_BEGAN` in `excused/model.ts`, the start of
12 November 2026, London time. Set it to the day requests go live or earlier,
never later: a later day would label lines said once requests were open as
said before them, while an earlier one only gives a line the plainer words,
which are still true. One said since, or a tick kept from an earlier asking,
reads "Said in advance".

**The old button** records somebody as excused on the spot only for a
facilitator, on their own place in a group they facilitate (who cannot ask:
the ask route refuses them), and not from a session whose request waits or
was declined. Anybody else taking part, an old page still open included, is
refused in one sentence that says to ask to be excused from the programme
page. "I can make it after all" stays open to everybody, so a line somebody
said before requests can always be taken back by them.

**Deleting an account** deletes the requests the person asked and those about
them, the excused kind with the rest. **Reverting**: every field is optional
and new; older code reads an approved line before the session as a word in
advance, an approved correction as a correction, and skips the requests.
Decide any waiting request first: it would have no page.

## Placing a term's accepted people on a course run

The term's application form decides who holds a place on each programme
(see [docs/applications.md](applications.md), "From the form onto a course
run"). Groups are formed on a course run's allocation board. This is the
order the two are joined in. Steps 1 to 4 are an admin's. The programme's
lead does steps 5 and 7 too, on the run their programme names, from the
programme's own page (see "A programme's lead on the run their programme
names" below). Step 6, Publish, is an admin's alone.

### The order

1. **Make the run, and leave it a draft.** One run per programme, on the
   course the programme is tied to, with its groups: a weekday, a start
   time, a length, a room and facilitators for each.
2. **Name the run on the programme.** Admin, Admissions, the form, the
   programme, Settings, "Course run". From this moment the run's own apply
   page (`/courses/<course>/apply`) refuses for everybody, whatever the
   run's status and dates say.
3. **Leave the run a draft, or start it early.** Step 4 starts a draft
   run running by itself, the first time it hands anybody over (after the
   week id check every exit from draft meets). An admin can start it
   sooner from the same Settings section, "Start it running now…", which
   asks first. Because step 2 came first, nothing can be applied for
   whatever its status.
4. **After decisions have been sent, press "Hand over".** On the same panel.
   Everybody who holds a place on the programme gets a row on the run's own
   list. Nobody is emailed and nobody is put in a group.
5. **Put people in groups**, on People in groups (the run's allocation
   board), shown as Columns or as Rings (the same groups as rings round each
   group's time; "Show as" in the toolbar, kept in the address as
   `?show=rings`, so a link to the board opens Columns). Every move either
   way saves at once and moves nobody else. Each card says which groups that
   person can make, from the week they painted on the form, or that they gave
   no availability; on Rings a red tag says the same, for the people whose
   application the reader may read. "Suggest groups", for an admin and the
   programme's lead, opens Circles' arranging: a preview over the groups as
   they are (an admin's with or without Claude, the lead's without) that
   seats only people in no group, keeps every appointed facilitator in their
   group, and "Apply N changes" sends only what it lists. Circles' old address opens People in groups shown as Rings.
   Before the groups go out, Columns' "Select several" puts a box on every
   card: choose people, then "Move to…" moves everybody chosen in one
   request, or nobody. A group without room for them all, an archived group,
   a facilitator who sits in their group, somebody who no longer holds a
   place, or the groups having gone out since the board was loaded refuses
   the whole move with nothing written, in one sentence that says who stopped
   it. Nobody is emailed. Once the groups have gone out the button is not
   there: each move asks its own question. Give each group its campus (Jubilee, University Park, Sutton Bonington or Online) and
   the room it meets in every week on the group's own page (its Room row: the
   Room panel holds both), or on Circles. The campus emails nobody: it saves
   as it is chosen. On the group's page the room's own button says how many
   it emails, and it tells the group whenever anybody is in it (Circles'
   room field emails nobody). People see both on their programme page and in
   their calendar. One week's room is that week's Change this week on the
   group's page, or The week's rooms, never the group's own.
6. **Publish** from the board when everybody is in a group. ONLY AN ADMIN
   PUBLISHES: it emails everybody on the run, so a press, and the test that
   unlocks it, are refused for anybody else (the programme's lead and the
   run's track leads included) with "Only an admin publishes. Ask an admin
   when the groups are ready.", once the run is read and before anything
   about its people is. They still read Publish's own page, with that line
   where the two buttons are, in words that say an admin publishes; whether
   the reader is an admin is decided by the server page from the session.
   An admin who also leads the programme publishes as an admin. That is the
   email that tells each person their group, and the first email anybody
   gets after decision day. First press **Send a test to me**: it sends you
   the first person's "your group" email and the first facilitator's
   "You're facilitating" email exactly as Publish would, marked as a test,
   and Publish stays locked until a test of the wording in force has reached
   you. The button then says how many emails a press sends ("Publish and send
   37 emails"), the confirmation says the same number, and afterwards the
   board says what became of every email: sent, held, on the do-not-email
   list, failed (named, and tried again by the next press) or no address
   (named). Publish's own page lists, before the press, exactly what it
   sends and to whom, and which scheduled course emails are switched on in
   Site status (it only reads them).
7. **Somebody placed outside the times they gave** (the board's "Not free"
   mark, by one predicate, `placedOutsideTheirTimes`) is listed on Publish's
   own page, and Publish waits until each has a note or "Send without a
   note". A note is the admin's or the programme lead's own words (the lead
   writes notes, and an admin then publishes), written
   or drafted by Claude (admins only, from the application alone and the
   bare fact, never anybody's times), and goes above the site's own details
   in that person's email only. Kept server-only in `coursePlacementNotes`;
   a move voids it.

### Things worth knowing before you do it

- **Somebody who accepts an invitation after decision day is handed over
  by accepting** (a freed place included): they arrive in To place, in no
  group, and nobody is emailed. "Hand over" stays for everybody else and as
  the catch-all; pressing it again adds only who is missing.
- **Every "Your group" email carries a section the site writes itself**
  (`src/lib/courses/timeAnswer/emailSection.ts`), so an edited template
  keeps it: the group's campus, and "Can you make this time most weeks?"
  with three buttons to the person's programme page, where they answer.
  "Yes" saves. "Most weeks, not all" lists the group's sessions still to
  come and records each one ticked as excused on its register, exactly as
  "Can't make it" on a ticket does (below); the board's card then says
  "Misses week 3", and nobody moves them for it. "No, I need a different
  time" asks why and which other times would work, KEEPS THEIR PLACE (it
  is not leaving), and shows on their card on the board and in Circles for
  the lead and admins, never facilitators. Remove and putting somebody
  back after they left clear it; a move keeps it on the seat, shown only
  while they are in the group it is about.
- **An answer given before the third answer existed** (until 5 Nov 2026 the
  question had two, and some people who could not make one week said they
  could not make the time): under that answer's "Why, and what would work"
  on the board's card, or in Circles, an admin or the programme's lead can
  press **They meant some weeks**, choose the session or sessions they
  meant (none, when the week is over), and save. The answer becomes "Most
  weeks, not all" with their words kept; each session chosen is recorded as
  excused on its register, dated when they answered; a session they already
  told us about themselves is kept as theirs; a `courseAudit` row of kind
  `time-answer-changed` says who did it and which sessions, without their
  words. Nobody is emailed.
- **Publishing again after people join a group** emails each of its
  facilitators already told, once per person who has joined it since.
  Pressing it twice writes nothing twice: a press that finds everybody
  already there says so and changes nothing.
- **Moving somebody already told their group sends nothing, and hides
  nobody.** They see their new group at once, and so do its people, its
  facilitators, its register and its check-in. Their card on the board and
  in Circles says they were moved since they were told and will be emailed
  at the next Publish, which sends them "You’ve moved" (their new group,
  the first session of it they are due at counted from the press, where,
  its facilitators, and that it replaces the group they were told about), tells the new group's
  facilitators who has joined and the old group's who is no longer in it,
  and lists them on its own ("Raj: moved to Group H, was Group D"), with
  "Send a test to me" sending the first "You’ve moved" too. A swap and a
  swap back before the press owes nothing, and Publish never sends somebody
  told the first email again. A move made once a session of their group has
  started keeps the weeks already met: see "A move on the board, mid-term"
  under "Moving somebody to another group mid-term" below.
- **A run has to start with no applications of its own.** A run that
  already took applications through its own page cannot be named. Make a
  new run for the term.
- **One run, one programme.** A run another programme already names cannot
  be named again.
- **Once anybody has been handed over, the run cannot be changed** on the
  programme. Check the run before the first press.
- **A track lead on such a run is not shown these people.** The board, the
  run's own applications page and Publish serve somebody the form placed to
  an admin and to the lead of the programme that names the run, and to
  nobody else. A track lead still edits the run, staffs its groups and sees
  everybody who applied to the run itself. A row the form wrote is one an
  admin or that lead places, and an admin publishes: a track lead who
  presses Publish, or its test, on any run is told only an admin publishes,
  and nothing happens. The
  run's own counts do include
  them, as numbers: the run's applications page shows a track lead "8
  accepted" above an empty list.
- **The "Paid" or "Unpaid" badge on a card is the membership record's.** It
  is read from the person's account when the board is drawn, against the
  run's academic year, so it says what the membership record says that day.
  It is not what they answered on the form about Students' Union
  membership. A card with no badge means the account could not be read.
- **A hand-over shows the person nothing.** Their member area reads as it
  did before the press, and their own application page says what comes
  next for their kind of programme. Nothing on a run is announced to them
  because of the row, whatever is done to it on the run's applications
  page.
- **Nobody sees their group until Publish has emailed it to them.** The
  first placement on the board makes the place on the run, but the place is
  the board's working copy until Publish tells its owner: until then their
  member area reads as it did before, the run stays shut to them, and the
  group's facilitators and other members are not shown their name. A
  facilitator sees their group's day, time and room from the moment they
  are added, and reads "You’ll see your group’s names when groups go out."
  where the names will be. Moving people around on the board emails nobody
  and shows nobody anything.
- **After Publish, an admin presses Publish again soon after any move or
  late placement.** Somebody already told their group sees a move at once
  (see "Moving somebody already told their group" above), and the next press
  emails them that they have moved. Somebody placed late, or put back after
  they left, reads nothing of the run, is on no group's roster or register,
  and gets none of the group's mail until Publish emails them their group.
  A programme's lead who moves somebody, places somebody late or puts
  somebody back after the groups have gone out emails nobody by doing it:
  the person waits for an admin to publish again, so the lead asks one.
- **Publish never emails somebody who gave their place back.** Somebody
  placed and not told yet who replies "I can’t make it" keeps their seat
  until somebody Removes it, and their card says "Gave their place back".
  Publish asks the card's own question of the card's own facts
  (`gaveTheirPlaceBack` in `src/lib/courses/placeGivenBack.ts`), so its
  button does not count them, "Send a test to me" never shows their email,
  and a press neither emails them nor marks them as told; the facilitators'
  email does not count them either. The Publish area and the confirmation
  say how many ("1 person gave their place back, so they aren’t emailed.
  Remove them to free their seat."). See "When somebody gives their place
  back" below.
- **What each person's email says: the board's words.** "Your AGI Strategy
  group: Tuesdays at 6pm": the group, its weekly time and room (or that it
  meets online, and that the link is on their programme's page), the day it
  meets from, how long its sessions last (the group's own length), its
  facilitators by first name, how many are in it (as their roster will show
  them: the reader among them, never somebody untold), how long week 1 takes,
  a button to their programme's page, and the lead's sign-off, or NAISI's
  when no lead stands. Week 1's time is its This week's "In all" on a week
  written in blocks, or its readings' own minutes added up on a week written
  before them, read through one function (`weekReadingTime` in
  `src/lib/courses/weekTime.ts`) from week 1 as the group's people read it.
  A sentence whose value has no record is left out whole: no room, no
  facilitator, a group of one, no length, and week 1 not published, with no
  time, or already behind a group that has met. Somebody told after their
  group first met is told its next session. Wording saved in Email designs
  before these words is what sends while it is saved: press "Reset to
  default" on "Placed in a group", then Save, and check its button, to take
  them.
- **An incubator's people are sent their own email.** When the programme
  that names the run is an incubator, Publish sends its people "Placed on an
  incubator" in place of "Placed in a group": the weekly session (day, time
  and where), the date of the first session, who runs it (the programme's
  lead) and a button to their programme's page. It never says "group": an
  incubator's people are never told about one. Its wording is in Email
  designs beside "Placed in a group", with its own test send there; a
  fellowship's run, and a run no programme names, are sent "Placed in a
  group" as before.
- **Each facilitator is told once a group, at Publish.** "You're
  facilitating" goes to every facilitator of every group with somebody in
  it, in the board's words: the group's weekly time, where it meets (inside
  that sentence, and left out of it when no room is set), its first and last
  session on the group's own calendar, who else facilitates it, how many in
  it have been told their group and that their names are on the group page,
  and a button to their group page, signed by the lead of the programme that
  names the run, or by NAISI when no lead stands, as the group email is
  (wording for "You're facilitating" saved in Email designs before 26
  October 2026 has no `{naisiSignOff}` and says nothing in its place, until
  the token is added in a paragraph of its own or the wording is reset to
  the default). The board's "and week 1’s guide" is said only while the
  facilitator's group page shows it: the group's next session is its week
  1 and week 1 of the course's facilitator guide has its session plan or
  its notes (load it before Publish to have it said). That number counts only the people
  told by the end of the press, so it is the number of names on their
  roster: somebody with no address on file, or whose email failed, is
  counted once a later press tells them. Never a meeting link: an online
  group is told the link is on the group page. A facilitator added later is
  told by the next press. A group with nobody in it waits, and the board
  says so; so does a group nobody in which can be told yet (the board names
  whoever has no address, and a press whose every send to the group failed
  counts the facilitators' email as still to send). The lead who signs it
  is never sent it, whatever group they facilitate (an incubator's lead
  facilitates its one group), and the button's count leaves them out. Its
  wording is in Email designs as "You're facilitating", beside "Placed in a
  group".
- **The facilitators' email links their guide (since November 2026).** A
  second button, after "Open your group", opens the course's facilitator
  guide: "Facilitator guide for week 1", to week 1's page of the guide,
  when the email says week 1's guide is on the group page, and "Facilitator
  guide", to the guide's front page, otherwise. It is the optional pair
  `{guideUrl}` and `{guideButton}` in a paragraph of its own, so a run with
  no course to link to loses the button and nothing else, and Publish is
  never refused for it. Wording saved in Email designs before then has
  neither and sends as saved, without the button. To add it, open "You're
  facilitating" in Email designs and either press Reset to default, then
  Save (and make any earlier changes again), or add a paragraph of its own
  with a link whose address is `{guideUrl}` and whose words are
  `{guideButton}`. Either is a change to the saved wording, so the next
  Publish that sends email asks for a new test, as any wording change does.
- **A link to a token is the token's own address.** In Email designs the
  link box saves an address that is exactly one token, typed alone or after
  the `https://` it starts with, as the token alone (`{groupUrl}`), and
  adds `https://` to a bare domain as before. When a course email is
  written, a link whose address is a scheme and then exactly one token whose
  value is a whole address is sent with that value alone, so wording saved
  as `https://{groupUrl}` links to the group page. The saved wording is not
  changed, so the test before Publish reads it as it did.
- **A changed wording needs a fresh test.** Saving either of the two emails
  a run sends in Email designs ("You're facilitating", and "Placed in a
  group" or, on a run an incubator names, "Placed on an incubator") locks
  its Publish again until somebody sends themselves a test. A test that this
  copy of the site held, or that went to an address on the do-not-email
  list, reached nobody and does not count. The one thing left out of the
  comparison is the guide's button paragraph exactly as the default words
  it, so adding it to the default in November 2026 locked no run's Publish.
- **Do not destroy the form while its people are waiting for a group.**
  Until somebody is in a group, their member area knows they hold a place
  only from their application. Destroy the form in between and it tells
  them they are not on a programme, though they are still on the run's
  list and the board still places them. Put everybody in a group first.
- **Nothing is deployed for any of this.** No rule and no index changes.
  The rows are written by routes into a collection that was already shut to
  every browser write, and read back by one equality on `runId`. Publish's
  test record, its once-only facilitator markers and the hold one press keeps
  on the run live in `courseNudges`, which is shut to browsers too, and each
  carries `runId`, so destroying the run clears them.

### When somebody gives their place back

Before the hand-over, they are simply not handed over.

**Once Publish has told them their group**, "I can’t make it" on their
application page is leaving the programme: it takes them out of their
group at once, exactly as "Leave the programme" does (the next section), so
there is nothing to do on the board. Their application page no longer
offers the button by then: it points them to their programme's page, where
leaving is, and the reply only reaches somebody whose page was open from
before. Their row on the run's own list can still be changed from Accepted
(step 2 below), but nothing waits for it: Publish waits for nobody who has
left.

**Before that** (handed over and not placed, or placed and not told yet),
nothing takes them off the run. The panel names them under "No longer hold
a place", and their card on the board says "Gave their place back". Once
they are removed it lists them under "Taken off the programme" instead, as
it lists somebody who left under "Left the programme": nothing is left to do
for either. Then, by hand:

1. on the board, **Remove** them if they are in a group. That frees the
   seat. Publish leaves them out whether or not this comes first: a press
   does not email them, count them on its button or mark them as told, and
   the Publish area says how many are waiting to be removed;
2. on the run's own applications page, change their row from Accepted. A
   row the form wrote carries no address, so that page emails nobody about
   it. Nothing waits for this step: Publish waits for nobody whose card says
   "Gave their place back", in a group or not, and the board counts
   somebody in Unallocated whose card says it apart from the people still
   to place ("1 gave their place back" at the end of the rail's numbers).
   This step is an admin's (or the run's admissions reviewer's): the
   programme's lead does step 1 from the Groups tab and asks an admin for
   this one.

Their own application page says they gave the place back as soon as they
reply, and, for somebody who left their group, that they left the programme
and when.

### When somebody leaves the programme

Somebody taking part leaves from their programme page: "Leave the
programme" at its foot opens a confirmation page, which says what leaving
does, asks why (optional: the programme's lead and admins read it, on the
Overview; for an intake's course, its lead and admins, on the person's page)
and asks for the course's title, typed exactly. The line under the box names
the lead by first name ("Only <first name>, who leads <course>, and admins
read this.") for a programme on a combined form and an intake alike: the
lead is read from the run for a term of either kind (`readRunLead`), and with
no lead who stands it says the programme's lead. An open run's says only
admins read it, and so it is: a seat somebody enrolled on themselves
(`selfEnrolled`) has its reason read out to admins alone, on the Overview
and on an intake's person page (`leaverReasonFor` in
`src/lib/firestore/courseEnrolments.ts`, the one rule both ask). It is the leave an
open run's session picker has always offered, for a run the form placed them
on too. Somebody who applied to the run itself is still told to ask the
team, and an admin uses Remove.

The same leave has a second door: "I can’t make it" on the application page
of somebody in a group Publish has told them about (the section above). It
is asked twice and asks why from a short list, and leaves exactly as the
first door does, with the words of what they chose as the reason. Whatever
the first door refuses, it refuses in the same words. Both doors are one
function (`leaveRun` in `src/lib/courses/leaveRun.ts`), so they cannot
come to write different things.

Leaving closes when the run's last session is over, the moment who finished
opens: the programme page draws no link, the confirmation sends anybody who
opens it back to the programme page, and a press is refused with a sentence
that says the programme has ended and where to write. Somebody who finished
keeps their record, and no place on the form goes back after the end.

- They leave their group at once. Their row keeps the group, Publish's stamp
  and the day they left (`droppedOutAt`), with the reason (`dropOutReason`).
- Their place on the form goes back exactly as "I can’t make it" gives it,
  in the same transaction (see "Leaving the programme gives the place back"
  in `docs/applications.md`). After the end of week 1 no freed place can be
  offered for it.
- They come off the cohort's mailing list, their weekly cards leave their
  tasks, one line is logged ("Left the course.": the log of course actions
  outlives the account, so it says what was done and never what they said;
  their reason stays with their seat), and one email goes to them and
  nobody else (the "Left a course" template in Email designs). When the
  programme has an open leaving survey, their own row on it is made as they
  leave, and the email links their own link to it in place of the outside
  form in Settings, which it offers otherwise (`docs/surveys.md`, "The
  leaving survey").
- Publish waits for nobody who has left.
- They keep nothing of the programme. Its page now says only that they left
  and when, with the leaving survey's card while it is theirs to answer and
  the society's address in case it was a mistake, and the notes and reading
  list pages say the same; My programmes has a card that
  says they left and links to it. Their marks, notes and reflections stay
  where they are, for the programme's lead and admins, and the notes they
  shared stay with their group, but none of it is shown to them. Nothing else
  of the run opens to them either: not the group's names, its updates, its
  sessions or its registers.

Their facilitators' register lists them last, read only, with the marks
they had, "Left" and the day, and refuses a mark for them; the lead's
Attendance tab, its CSV and the Overview say the same. **Remove** records
the day too, so both kinds of leaving show it, deletes every one-week visit
on their place (for each whose session has not started and is happening,
the host group's facilitators are sent the visit's called-off email, counted
in the sheet before the press; see "A one-week visit to another group's
session" and the sheet below), and it gives a place the
application form gave them back, exactly as leaving does and with no
reason (nothing goes back after the run's last session). Their application
page then says "Taken off the programme" and the day, and the form's count
of places held drops. Somebody who left by
themselves is not offered Remove on the board, and the Remove route refuses
them in a sentence with the day they left ("They left on Tue 17 Nov, so
their seat is already free and there’s nothing to remove."), writing
nothing. Somebody removed does not get the page that says they left: the
run closes to them.

**Taking somebody off asks first, in one sheet.** The card's menu on People
in groups ("Take off the run…") and Remove on the older allocation board
open the same sheet, whose every sentence is the route's own preview: what
happens to the seat and the place, who is emailed and to say what, and a
button that says how many people it emails. Once the removal is written:

- the person is emailed that their place has ended, whatever their
  settings (a decision about their own place), at their account's address;
- each facilitator of their group, with standing and an address, never
  whoever pressed, is emailed that they have left and from which week they
  come off the register, only when Publish had told the person their group.
  The week is the first session of the group whose register holds no saved
  mark for them, because the register stops listing them as a row the
  moment they are off; when every session has one, that sentence goes;
- each visit still to come sends the visit's own called-off email to its
  host's facilitators, as above. Nobody else is emailed, and no email carries
  a reason.

The sheet has an optional line for the person: one line, no link, at most
300 characters. It goes in the person's email and nowhere else: not the
facilitators' or the visits' emails, not the group's History, not the seat,
not the email log (which keeps the subject only) and not the server log.
The press sends back the count of emails the sheet showed, and the
removal's transaction works it out again and refuses a different one (409,
with the count as it is now), so the sheet asks again. A press that emails
is held to four presses about one person on one run and forty by one
presser in a day, and one that ends a visit to the visits' own limits; at
either it is refused with nothing written. The group's History gets one line
under People, "Maya Rao took Rahul Mehta off the run.", and Course run's
"Taken off the programme" says who took them off and when. Somebody whose
seat is recorded as finished is refused.

If the server stops after the removal is written and before the emails go,
the removal stands, a second press says they are already off and emails
nobody, and the sheet says the emails may not have gone. Look on Email
delivery for `course-taken-off` rows to that person and their group's
facilitators, and if none went, tell the person by hand.

To put somebody back, an admin or the programme's lead places them again on
the board, which emails nobody, and an admin presses Publish, which emails
them (a lead asks an admin to publish again): placing them clears the
day, the reason and Publish's stamp, and gives them back the place on the
form that leaving or Remove gave up, in the same transaction
(`readPlaceToRestore` and `restorePlaces` in
`src/lib/applications/status/record.ts`). Their application holds the place
again, with no reply on record and no reason, and the form's count of places
held goes back up, so their own page, My programmes, People, the Course run
panel and the count of free places all say they hold a place. Where the form
has no such place to give (it was not given back on that programme), the seat
records when they were put back instead (`putBackAt`), as before. Either way
their card stops saying "Gave their place back" while they are back, so
Publish tells them; if they leave again, or say "I can’t make it" before the
next Publish, it says so again.

### What is logged

Each press that puts anybody on a run appends one line to the course log
(`courseAudit`, kind `run-hand-over`), keyed to the run: who pressed, which
programme, and how many people. It names none of them. Destroying the run
clears it with the run's other lines.

## Where a run stands, on a programme's Settings

The Course run section of a programme's Settings (admins only, as the rest of
the section) says where the run the programme names stands, and holds the
run's details. The words are in `src/lib/courses/runStands/words.ts` and
`details.ts`; the read is `src/lib/courses/runStands/load.ts`, inside the
section's one read (`loadRunPanel`).

**Three stages for six stored values.** Draft, Running, Completed. A run a
programme names takes no application of its own, and every course job treats
Applications open, Applications closed and Running alike, so all three show as
Running. Cancelled shows as itself and offers nothing.

**It follows the term by itself.**

- It starts running the first time an admin's Hand people over puts anybody
  on it (see "Placing a term's accepted people on a course run", step 3). The
  hand-over after an accepted invitation never starts a run.
- It completes when its work closes, only while `courses-runs-complete` is
  switched on and once its groups have gone out. The line under the stages
  says which: "It completes by itself on Wed 23 Dec, when work closes." with
  the job on and the groups gone out, and "Work closes on Wed 23 Dec. An admin
  marks it completed after that." otherwise (the scheduler's own switch counts
  too). A run with no session dated says neither.
- "Running since Thu 29 Oct, when people were first handed over." is said
  only for a run the hand-over started: the press that starts a draft writes
  `before: { status: "draft" }, after: { status: "running" }` on its
  `run-hand-over` line of the course log, and the earliest such line gives
  the day. A run started any other way (the early move, the older editor, or
  out of draft before this was built) says "It is running." With the job on,
  an archived run or one being destroyed says an admin marks it completed,
  because the job skips them. A completed run names its last session only
  once that session has happened.

**Two early moves, each asking first.** "Start it running now…" on a draft and
"Mark it completed now…" on a live run, through `POST
/api/courses/runs/[runId]/status`, the route the older editor uses. From
Applications open or closed, Completed is two moves of the table, to Running
and then to Completed, asked for with `through: "running"`. There is no way
back, and nobody is emailed. Every move, by the route or by the job, goes
through `moveRunStatus` (`src/lib/courses/runStatusMove.ts`): one transaction
that refuses a run being destroyed, treats the status it already has as no
change, holds the table and asks the week id check on leaving draft.

**The run's details.** Run label, academic year, cohort term, cohort year and
number, and the day week 1 starts, saved through `PUT
/api/admissions/forms/[roundId]/programmes/[programmeId]/run/details` (admins
only) with the older run editor's checks in its order: a label, an academic
year like 2026/27, a real start date, the cohort all three or none within its
bounds. Once Publish has sent the groups out (`allocationPublishedAt`), the
route itself refuses a new start date (the Admin SDK skips the rules that pin
it for a browser), and the form shows the date as words with "The groups have
gone out, so the start date can’t change here: a new one would move every
group’s weeks, the ones that met included." While a Publish holds its press lock
(`courseNudges/publishing__<runId>`, `src/lib/courses/publishLock.ts`) the
route refuses a new start date too, with "Groups are being published. Try
again in a minute.", read in the same transaction; and Publish works out
every email from the run as it reads it once its lock is held. So no email
Publish sends can carry a start date that changed under it.

A new label is read from then on wherever the run's label is read: the admin
lists and pages, search, the run's eyebrow on staff pages, a member's run
list, the public apply and week pages' badges, and the emails sent after it.
Emails already sent keep the label they were sent with, and so do the rows
that copied it (a destroy's or a drop-out's course log line, a saved
template's summary). Cancel and destroy ask for the label as it is now.

## Making a run, the older roles and Careful, on a programme's Settings

The rest of the Course run section (admins only). Every part asks first, and
only the take-off emails anybody. The words are in
`src/lib/courses/runCareful/words.ts`.

**Making a new run.** Where the programme names no run and is tied to a
course, "Make a new run of AGI Strategy" asks for the run's label, academic
year, cohort and the day week 1 starts, with the run's details checks, and
`POST /api/admissions/forms/[roundId]/programmes/[programmeId]/run/new`
makes it and names it on the programme in one transaction
(`makeProgrammeRun` in `src/lib/applications/handover/run.ts`). The run is
written with exactly the fields the older course editor's New run writes
(`createRun`): a draft, every server owned field clean, channel
`cohort:<runId>`, the admin as its author, plus the cohort when one was
given. Refused: a programme not tied to a course, one that names a run
already (with the hand-over's sentence once anybody is handed over), a
course no longer on the site, and a label another run of the course already
carries, compared ignoring case and runs of spaces, archived and cancelled
runs included. The refusal says "Name that one instead" only when that run
could be named here (the picker's rules); otherwise it says only to give this
one another label. Two presses at once make one run. A run made stays a draft
until somebody destroys it. Naming a run already made is unchanged.

**Somebody who gave their place back.** See "A place given back" in
docs/applications.md: "Take Rahul off the run…" opens the take-off sheet,
which says who is emailed and counts them on its button. Their row on the
run's list stays open, so staff can put them back through the board. One
switch, off, would close the row in the same act instead.

**The older roles.** When the run names anybody as a track lead
(`trackLeadUids`) or a run facilitator (`runFacilitatorUids`) on the older
run page, the section lists them with "Remove…". The question says what
they can no longer do: as a track lead, work on the run's weeks,
applications, groups, registers or coursework, or email everybody on it
(`doesTrackLeadWork` in `src/lib/courses/runStaffing.ts`, the coursework
door and the cohort email's gate); as a run facilitator, open the run or email everybody on it
(`/learn/[runId]` and `/learn/[runId]/email`). What they do as the
programme's lead, a group's facilitator or an admin stays. `POST
.../run/roles` takes one person off one list and writes what the older
roles route writes, the list and `updatedAt`. Nobody is added here. An older run page left open
from before the removal saves its whole lists, so it can put somebody back:
read it again before saving there. The
rules are unchanged: an admin's browser may write every field of a run, as
before, and nothing on the site writes these two lists from a browser.

**Careful.** Archive is offered once the run is completed or cancelled,
never while it runs (archiving a run people are on hides it from them while
its emails go on), through `PATCH /api/courses/runs/[runId]/archive`; an
archived run says so and offers "Restore the run…" through the same route.
On a running run, Cancel carries the older page's warning to tell the cohort.
"Cancel this cohort…" and "Destroy this run…" are the older run page's
dialogs, word for word (`CancelCohortDialog` and `DestroyDialog`, shared
from `src/features/courses/DangerZoneParts.tsx`): the typed label, the live
manifest and the receipt. A run being destroyed offers neither archive nor
cancel, and Destroy resumes it.

## Which group somebody was in, week by week

A place on a run (`courseEnrolments/{runId}__{uid}`) has one group,
`groupId`: the group the person is in NOW. A place can also carry a record of
which group it was in from which week, `groupsByWeek`, a list of
`{ groupId, fromWeek }` in week order whose last entry is the group they are in
now. Somebody moved from Group C to Group F from week 3 has
`[{ C, 1 }, { F, 3 }]`: weeks 1 and 2 are Group C's, and every week from 3 is
Group F's.

**Written by one thing.** The record is written only by `moveFromWeek`
(`src/lib/courses/moveFromWeek.ts`), which sets the group and the record in one
transaction, and the two things that call it are the staff move made
mid-term and a move made mid-term on the allocation board (below; a test
fails if anything else does). A place with no record reads
exactly as it always has: the group it is in now, for every week. That
includes everybody moved before the record existed, whose earlier weeks read
the group they are in now, as they did.

**The one question.** `groupForWeek(place, weekNumber)`
(`src/lib/firestore/courseEnrolments.ts`) answers which group a person was in
for a week: the record's last entry from that week or earlier, the first
entry's group for a week before it, and the place's group when there is no
record. The helpers in `src/lib/courses/groupsByWeek.ts` are made of it. It
answers the group the record names whether or not that group still meets. A
week in a group that no longer meets (it is archived) has no session to come,
no reminder, no calendar entry and nothing to be excused from, and work in it
reads as undated. But where that group's register for the week was finished
and does not say the session didn't happen (and the session was not called
off), the session happened: for the people whose record gives them that week
it counts as held and their mark on it is their mark, dated as that group's
session was, on the rollup on their place, their own attendance on the run
home, their row of the Attendance tab and its download, a group page's grid
where they are a row, who finished, what a certificate counts, and their
own excused weeks (the week, what was asked and how it was decided, with
nothing offered about it)
(`countsFromArchivedGroup`, `src/lib/courses/archivedWeeks.ts`). An admin's
correction of that register still reaches their figures. A register of an
archived group never finished, or saying the session didn't happen, counts
for nothing, and an archived group is still no block of the Attendance tab,
with no figures of its own; the programme's figure for a week (the tab's
footer, the Overview's chart, the lead's overview) counts those marks once,
and a line on that register of somebody whose record does not name it counts
nowhere. Nothing reads an archived group's registers for somebody whose
record does not name it.

**Kept true.** The normaliser reads a record whole or not at all: every entry a
group id and a whole week, weeks rising, and the last group the place's group.
A record that contradicts the place reads as none. The writer keeps it that
way, and every other writer of a place's group deletes the record whenever it
changes the group: a move on the allocation board (to another group or to
none, before the term or of a place nobody has told), Remove, somebody changing the session of a seat they took on an open
run, and placing a facilitator who holds a place in the group they facilitate.
Each of those is a move for every week, so the place then reads the group it
is in now for every week, as every such move always has. A move on the board
to ANOTHER group of a told place, once a session of its group has started,
is not one of them: it goes through the writer (below). A write that leaves
the group where it is (a press on the board that changes nothing, reinstate,
Publish) keeps the record. Deleting an account and destroying a run delete the
place whole; an account's marks are cleared from every register of the run,
whichever group.

**Who reads a week's group, and who reads now.** Every reader about one
session or one week of a person asks `groupForWeek`, whether the session is
past or still to come, and `tests/course-groups-by-week-readers.test.mjs`
lists every file that reads a place's group (or a group's people, through
the notice audience) beside a week's mark, a due session, a group's sessions
or register rows, and runs each reader for a mover with a record and without.
`tests/course-groups-by-week-sessions.test.mjs` runs the readers about one
session three ways: moved from the next week to meet, moved from two weeks
ahead, and moved with no record. The readers:

- *The session they were due at*: `sessionSourceFor`, so Late, Feedback to
  write's seven days and the reminders before a session, which reach the
  people whose group for the session's week is the session's group (the
  notice audience's `weekNumber`).
- *Their mark for a week*: their own attendance on the run home, their row of
  the Attendance tab and of the group page's grid, who finished, what a
  certificate needs, and the rollup on their place. A mover is ONE row, under
  the group they are in now, each week read off the register of the group they
  were in that week; a group's figure for a week counts the marks on its own
  register. A session of their new group finished before they were in it is
  never an absence of theirs. "Of your group's 6 sessions" is not said to
  somebody whose sessions were more than one group's.
- *Which register a week's line is on*: a group's register lists everybody in
  it for a week of its registers, and a mover's row carries the weeks they
  were in it (`inGroupWeeks`): their cells in other weeks are inert, and a
  mark there is refused. The check-ins, the session report, Ask for a
  correction and the participant notes take the rows of their session's week.
  The rollup's people for a group are everybody with a week in it, so a
  correction of an old group's register reaches a mover's figures.
- *Everything else about one session*: their calendar link (each week's
  session from that week's group, past and future); their own excused weeks
  (each session and its outcome off that week's group's register, with
  nothing offered to ask of the group they are in now about another group's
  week); deciding a request to be excused (it belongs to the group they were
  in for its week, so one asked before a move about a week that stays with
  the old group is still decided, and written on that group's register);
  "Can't make it" and "Joining online" (on the register of the group the
  session's week was spent in, and the ticket's session is the next one they
  are due at; "Joining online" tells that group's facilitators); when a pick
  closes and This week's due dates on the run home; when a sealed prediction
  opens; a new regular time, which takes back ticks only for the weeks the
  person is in that group; and the group's "Week N is open" email, with what
  a register's button says of it, which reach the people in the group for the
  session's week.

Which copy of a week they work in, and are read on, is the group their place
BELONGED to in that week (`ownGroupForWeek`, through `copyGroupIdFor` in
`src/lib/courses/weekCopy.ts`): see "Moving somebody to another group
mid-term" below. `tests/course-staff-move-readers.test.mjs` lists every file
that reads a group's copy of a week (through the resolver, `weeksRead`, a
seat's `copyGroupId` or the week states' `copyGroupOf`) where it handles
places, works by people's ids or answers for a group's page, and says whose
copy each reads.

Everything that means the group they are in NOW keeps reading `groupId`: their
facilitators, the roster, who reads their work and gives feedback on it, who
Publish tells what, "Can you make this time?", and the group a leaver no
register marked is named under. A group's This week's work and Remind are the
people in it now whose place belonged to it in that week (see "Moving
somebody to another group mid-term" below).
Asking to be excused is asked of the group they are in now, and so is the
request page's Approve button, which is offered while the person is in the
request's group now. A move does not change who reads whose work here. With
no record of groups by week, every reader answers as it always has, because
every week reads the group they are in now. The readers of one session above
read a move dated further ahead than the next week to meet as it is, the
weeks in between staying with the old group.

## Moving somebody to another group mid-term

An admin or the programme's lead moves one person to another group for good
from the person's page under the programme
(`.../programmes/[programmeId]/people/[uid]/move`), reached from their row's
More menu on the People tab and from their name on the programme's page of a
group. It is offered for somebody whose place is active, in a group whom
Publish has told, and who facilitates no group of the run, on a run with
more than one group that is not an incubator's and is not over, archived or
being destroyed; the route refuses each of those in one sentence, and asks
the run's state again inside the save's transaction. Somebody whose group no
longer meets (it is archived) is refused in its own sentence ("Group C no
longer meets, so there is nothing to move Leo from."). Moves made before groups go out are still made in
Arrange and told at Publish.

On a run an intake of a per-course term names, a group's places are no wall,
as on its placing board: a group at or over its size is offered and never
refused, its choice and the move's group line count its people as the board
counts them (the people who hold a place in it, each once: a facilitator
counts only by holding a place there; `groupCountOf`, the one count on the
page), and the board's own sentence for it sits over the button; a press
that did not see it is asked it (409, nothing written) and the same press
with the yes moves (`src/lib/courses/staffMove/size.ts`). Putting somebody
who left back in the group they left (`POST .../enrolments/[uid]/reinstate`)
is the same there: never refused for the group's size, it asks the board's
sentence when it takes the group over, and goes on a yes; a run's track lead
is asked nothing. On any other run a full group refuses it, as before.

**The week is the server's** (`src/lib/courses/staffMove/week.ts`): a move
takes effect from the week of the old group's next session still to come
(week N; a session that has started counts as met, and a week counts as met
once any of its sessions has started). Every week before N stays with the old
group, where they met; week N and every later week go to the new group. It is
offered only when the new group has a session for week N that has not
started. So no week still to come is left with the old group, and no week the
new group has already met is given to them. Each group is read in its own
sessions and week numbers, never calendar weeks, and the old group's sessions
are the person's own (each week's from the group they were in that week), so a
move back is never from a week they spent elsewhere. When no week can be
offered the page says why in place of the button: the new group has already
met that week (and when to come back), the old group has no session left, the
old group has no session set at all, the old group still has a session to
come in a week before N (its weeks met out of order, or a second session of a
week whose first has started: move them after that session), or the new
group has no session that week. When the new group has met week N and
calling off the old group's week N session, keeping pace, would let the move
go ahead now, the refusal says so ("If Group C’s week 2 session is called
off with “Cancel and keep pace”, Leo can be moved now, from week 3."): the
rule is asked again with that session called off (`ifCalledOff`), so it is
never said when another session still to come, or a new group's week already
met, would refuse it all the same. A week nobody met with the old group
counts too: between the last week the old group met and week N, a week whose
old session is dated and called off (keeping pace) or marked as not held on
its register is one the person never met, and the move is from the EARLIEST
such week whose new group's session has not started (`readNotHeld` reads
the registers). Old group's week 3 called off on Tuesday, new group meets on
Saturday, moved on Thursday: from week 3, and the page says why in place of
the session they skip ("Group C’s week 3 session on Tue 17 Nov was called
off, so Leo is with Group F from week 3."). The new group's week 3 already
started: from week 4, and week 3 counts for nobody. Held: from week 4. A
session of the old group still to come is never left behind the move's
week, so when the new group has met week N and the old group's week N is
still to come, it is refused as before, never moved from the week after.
Likewise a week of
the old group with no time set, between its last week met and the next dated
one, stays with the old group: it has no session for anybody to go to, and
the rule is left as it is. The press sends back the week and the
count of emails the page showed; both are worked out again inside the save's
transaction, and a change answers 409 with the facts as they now are.

**What follows at once, in one transaction**: the group and the record of
groups by week, both groups' counts, the group they join written as the group
they were told about (so the next Publish says nothing about this move),
Publish's markers for this move forgotten (so a later move back is announced
afresh), and one row on EACH group's History (`member-moved`, under People),
with the reason given, if any, which the programme's lead and admins read and
a group's facilitators never see. The reason is kept, and put in the row's
sentence, in one form (every run of white space one space), so taking it out
of the sentence for a facilitator never misses it; and when the person's
account is deleted it comes off both rows, which stay. `allocatedEmailAt` is never written: it is
the instant Late is measured from, so a week done on time before the move
stays on time. `timeAnswer` is left as it is, as the allocation board leaves a
told seat's: it is about the group it was given about, and shows only while
they are in that group. A move from the first week they would have met leaves
no record: it is a plain move, and the emails still go.

**The three emails**, after the commit (`src/lib/email/moveEmail.ts`, kind
`course-move`; a failed send never fails the move, and the answer says what
went): "You’re moving to Group F" to the person, "Leo Park joins Group F from
week 3" to each of the new group's facilitators, and "Leo Park leaves Group C
from week 3" to each of the old group's, each with standing and an address,
never the person moved and never whoever pressed; somebody who facilitates
both groups is told once, as the new group's. One function decides who, for
the page's count and the send alike. Never the reason, never a meeting link.

**How often it emails** is held to two stored counters
(`src/lib/courses/staffMove/limits.ts`, the notice lane's `courseNudges`
counters): four moves of one person on one run in a day, and forty moves by
one presser in a day. Both are read and claimed in the move's own transaction, so past
either the move is refused in one sentence (429), nothing is written or
claimed and nobody is emailed, and a move changed under the press (409)
claims nothing; the page and the preview read the same counters and say the
same sentence before the press. Every move counts, whoever it emails.

**Who reads whose work is the group now, at once**: the new group's
facilitators read every week with its feedback, the old group's read nothing
more. **Which copy of a week** is per week: weeks before N on the old group's
copy, week N on on the new group's, so an answer keeps the question as they
saw it and feedback given on an old week is given on that old copy. One
helper answers it (`copyGroupIdFor`) for every save, the reading views, the
feedback gate, the prediction card, exercise submit, who finished, the
week's card in their tasks, the page of one question, the Coursework tab,
the run's questions for Claude and Pangram and "Week N is open"; the person's own week page reads the copy the
server names for each week (`forkedWeekGroups` on the overview), never one it
works out in the browser. A week spent in a group that has since been
archived is still that group's copy; a group with no copy of a week reads the
run's own week, as any group does. The move page names, before the press,
each week from N on that the person has already written in on the old
group's version where the new group's version differs: that week is then
read on the new group's version, and nothing is deleted. A group's page of
one week (This week's work, the summer exercises' queue, the page of one
question) reads that group's copy. On the page of one question, somebody
moved in who did that week with another group, on another week document than
the page reads (compared as documents, never as words), keeps their row and
the link to their week, and the row says only "Leo did week 2 with Group C,
on Group C’s version of the week." ("Leo did week 2 with Group C." where
Group C read the run's own week) to the programme's lead and admins, who see
the move on History and the People tab, and "Leo did week 2 with another
group, on that group’s version of the week." ("Leo did week 2 with another
group.") to a group's facilitator, whose view carries neither the old
group's name nor its id: none of their words, no state, no control,
nothing named as first read and no count of any filter, and their work that
week does not choose the week the page opens on. A week both groups read from
one document is an ordinary row. "After its deadline" is dated on the
calendar of the group whose copy of the week the person read, the group the
session they were due at comes from, on the reading view, the page of one
question and the lists behind This week's work's Written answer column
(which still list everybody in the group now for every week, though the
column draws no row for a week spent elsewhere). "Week N is open"'s line
about an earlier week not done judges each person's week on the copy they
read it on, so a week finished on the old group's version is never called
not done because the new group's asks something more. The reminders before
a session remind somebody about a week the session covers only when their
work for that week was due at this group's session (`dueWith`): a week spent
in another group was due at that group's session, finished or not. The Coursework tab reads
the copies of a group archived since that somebody's record names, so a week
spent there keeps its answers; such a week has no session for anybody
reading it, so it reads as undated there, as everywhere. The run's questions
for Claude and Pangram are the run's and the live groups' copies' for
everybody, as before; a question only the own copy of a group archived since
asks is gathered only for the people whose own record names that group for
its week, never for anybody else who once answered it. The new group's pages, for a week before
N, list them with that week's people as joining later ("Joins Group F from
week 3, with weeks 1 and 2 to read", chip "New from week 3"), not in its work
or its counts, never reached by its Remind for that week, not expected at its
session, with no word said and no register line; and the old group's pages
no longer list them at all. So for a week before the move they are on neither
group's This week's work: the new group's facilitators read that week through
their name, and the programme's lead and admins on the Coursework tab. The
person's own programme page and Home show, as theirs, only sessions they are
due at, and offer Can't make it and Joining online only for those; their own
group's card takes its room, time and link from the week of the next session
they are due at in it, so the new group's earlier week, still to come, never
lends it its link. Their own week page says "Customised by your facilitator"
only of a week read from the own copy of the group they are in now, and of a
week read from another group's copy says nothing.

**What stays behind on the old group**: a line excusing them from one of its
sessions from week N on, a "Most weeks, not all" tick about one, and a request
to be excused still waiting about one. The page names each before the press;
none of them applies once they move, and a waiting request is declined with a
line on the Requests page.

**A move on the board, mid-term** (People in groups, Circles and the run's
own board, all through `POST /api/courses/runs/[runId]/allocate`;
`src/lib/courses/staffMove/board.ts`). A move to another group of a place
Publish has told, once it has met (a session of a group it belongs to has
started and was neither called off nor marked as not held on its register,
the week rule's own test of a week met), or a place that already has a
record, goes through `moveFromWeek` from the week
this page's rule gives (`moveWeekFor`, the one function both ask): every
week before it stays with the old group, the record is extended, or folded
back when the person returns to a group before an earlier move took effect,
and a visit to the group moved into from that week on goes in the same
write. It is made by an admin or the programme's lead, as on this page
(`movesForGoodMidTerm`): a run's track lead, who places people on the board
before their group has met, is refused it in the preview and at the press,
nothing written, in one sentence that says who to ask ("Leo has already met
with Group C, so only an admin or the programme’s lead can move Leo now. Ask
one of them."). It EMAILS NOBODY and is held to no limit: the next Publish sends
"You’ve moved", as for any move on the board, so `toldGroupId` and
Publish's markers are left as the board leaves them. One row on each group's
History ("Leo Park moved to Group F from week 3 on the Groups tab, to be
told at the next Publish." and "Leo Park moved here from Group C, from week
3, on the Groups tab, to be told at the next Publish."), no reason. Before
the press every board asks the same question, through one shared piece of
code (`askMidTermMoves` in `src/features/courses/askMidTermMoves.ts`, called
by the run's own board, People in groups and Circles), from the route's
preview (`preview: true`, which writes nothing and answers only for people
the caller may place): "Move Leo Park to Group F from week 3? Weeks 1 and 2
stay with Group C, where Leo met. Nobody is emailed now: Leo sees Group F
straight away, and the next Publish emails them that they have moved."
Between the weeks and the last sentence it says what stays behind on the old
group from week N on, in this page's own sentence for it (`leftBehindOf` and
`leftBehindWords`, shared): a line excusing them, a "Most weeks, not all"
tick, a request still waiting. Several moves in one press are asked in one
confirmation. A move the preview already knows will be refused (no week by
the rule, or out of every group once the person has met) is said by each of
the three boards before the press, in its sentence, and is never pressed;
the rest of the press goes ahead. The press sends the week back (`fromWeek`); a
week that no longer holds is refused ("The move is now from week 4. Move Leo
again to see what it does."), nothing written. When the rule offers no week
the move is refused in this page's sentence for it, prefixed "Leo Park
wasn’t moved."; so is a move out of a group that no longer meets. Several
people in one press are each decided on their own, after the chunk of plain
moves they came in, so one refusal never loses another's move.

*A seat such a move frees is free before it is taken.* Every capacity check
reads the count its own transaction read, so no group is ever over its
capacity at any commit, and a move made mid-term frees its seat only once it
is written. So a press goes in rounds: the plain placements in their chunks,
then the moves made mid-term one by one, then every placement of the press
still refused because its group was full (in that round or an earlier one),
into a group a move made mid-term has just left, is tried again the same
way, until a round makes no such move. It always ends: a round follows only
one in which a move made mid-term was written, and nobody's move is written
twice, so there is at most one round more than there are such moves. Moving
a told person out of a full group mid-term and placing somebody else into
it in one press works, in either order, and so does a chain (Amara from A to
full B, Chloe from B to C, Una from C to full A) in whatever order the board
sends it. A move that is refused frees nothing, so nobody is placed
into its seat. A press with no move made mid-term is one round, exactly as
before. Two people swapped between two full groups are refused, before the
term and after, as the board always has: neither can go first. What one move
made mid-term costs: outside a transaction, the place, the run's groups (one
equality), the person's account and the registers of their own sessions that
have started; then one transaction reading the place, the run, the run's
groups and those registers again, and writing the place, two counts and two
History rows. And the chunk the move came in reads, for each told place
moved out of its group, the registers of its sessions that have started, to
know whether it has met. Each move is its own commit, so a press cut off part way (a
request that runs out of time) keeps every move written before it stopped,
the board shows the error and, once reloaded, where everybody is; pressing
again makes the rest, and a move already made is "already exactly where they
are", nothing to do.

*Never into no group mid-term.* A place in no group keeps no record of the
weeks it met: every week reads its group, and it has none. So a told person
who has met (a session of their own started and was neither called off nor
marked as not held), or who has a record, is never taken out of every group
by the board, on any of its three views: the move is refused, before the
press and at it, with nothing written ("Amara has already met with Group A,
so Amara can’t be taken out of every group: the weeks met with Group A
would be lost. Move Amara straight to the new group instead, or take Amara
off the run."). Before the term, for somebody nobody has told, and for
somebody whose only past sessions were called off or not held (they met
nobody), the pool works as always. Somebody ALREADY in that state (told, in no group, mid-term,
taken out before this was refused) has no weeks left to keep: placing them in
a group is the board's plain move, for every week, as it always was.

A move before the term (nobody told, or no session of the group started),
Remove, and somebody changing their own session on an open run, are as
before.

## Archiving a group

A group is archived and restored from two places, both through
`PATCH /api/courses/groups/[groupId]/archive`: "Archive Group C…" under the
six rows of "How Group C meets" on the group's own page under its
programme's Groups tab, and, on a run no programme names (which has no such
page), the Archived switch on its card in the older run editor. On a run a
programme names, that card says "Archive and restore are on Group C’s page."
with the way there instead.

**Who.** An admin, and the lead of the programme that names the run
(`programmeLedBy`). Nobody else: a course approver who leads nothing, a
group's own facilitators and a run's track leads are refused, and to all of
them a group that is not there is the same 403 as one that is. On a run no
programme names that leaves admins: the older card's switch is disabled for
anybody else, with "Only an admin archives or restores a group here."

**The fields.** `archived`, `archivedAt`, `archivedByUid` and `restoredAt`
are the route's alone: `firestore.rules` pins all four against every browser
write, an admin's included (`groupArchivedUnchanged`), and a group is born
with none set. Archiving writes the first three and `updatedAt`; restoring
writes `archived`, `restoredAt` and `updatedAt` and keeps who archived it.
A group archived before the day and the name were kept says "Group F is
archived." with neither. Each writes one row of the group's History, the
person in its own column beside "Archived Group F." or "Restored Group F.",
under Everything only.

**Archiving asks first.** The question says what it does ("Group E leaves
the board, All groups and every reminder, and drops out of allocation. It
stays on the run for the record, with its registers and history, and can be
restored.") and "Nobody is emailed.", with "Archive Group E" and "Keep Group
E". Once it goes through the page goes to the Groups tab's All groups view,
which says "Group E is archived. Nobody was emailed." from its address
(`?archived=`) only while the group is archived, and once: as soon as it is
said the address loses the mark, so a reload or a second visit says
nothing.

**What archiving keeps.** The group stays on the run for the record, with its
registers, its history and its places as they are; nothing is moved, counted
again or sent, and nobody is told. From then on it has no session to come, no
reminder, no calendar entry, no register its facilitators can take and no
block of the Attendance tab, and of its registers only the finished ones of a
session held count, for the people whose record of groups by week names that
week (`countsFromArchivedGroup`, above).

**When a group may be archived.** Only when that loses nothing. The route
refuses, in one sentence that names the group, with the way to put it right
beside it on the page, and writes nothing (409), in this order:

- the run is being destroyed;
- the run is over: completed, cancelled or archived by its status ("AGI
  Strategy’s run is completed, so its groups stay as they are for the
  record."), or its last session has ended while its status still says
  running ("AGI Strategy’s run has had its last session, so …"). Emptied
  groups too: a term is put away by archiving the run;
- it is the last group of a run under way that still meets ("Group A is
  Alignment’s only group, so it can’t be archived. To end the programme
  early, an admin cancels the cohort.");
- anybody still holds a place in it (a learner who has not left, as the Groups
  tab counts them), with "Open People in groups"; when one of them
  facilitates it too, whom the board will not move, the sentence says to
  take them off its facilitators first;
- a freed place offered in its name is not answered yet;
- somebody moved to another group from a week still to come is in it until
  then;
- a one-week visit to one of its sessions is still to come, naming the
  visitor and the day, with "Open Agnes’s page", their visit's page, where it
  is called off (calling it off emails the visitor and both groups'
  facilitators, as it always has). Whether it can still be called off is the
  call-off's own deadline (`cancelDeadline`): once the visitor's own session
  that week has started it cannot, and the sentence says to archive the
  group once that session has met and its register is finished; a visitor
  whose own session that week was called off, or whose group is archived,
  can be called off until this group's session starts;
- one of its sessions not called off is given to somebody to cover and the
  cover still holds. Nothing takes a given session back: moving it or calling
  it off under Change this week ends the cover (a move takes it off the
  register, with a History line; a session called off is not one to cover),
  and nothing tells the person covering, so the sentence says to let them
  know, with "Change week 3’s session". Once the session has started the
  cover holds until midnight and the sentence says to archive it after that;
- a register of a session that has started, in a week somebody's place still
  names for this group, is neither finished nor marked as not having
  happened, with "Open week 2’s register". A week nobody's place names is not
  asked about.

**The archived group's page**, for the lead and admins: the chip, "Group F
was archived on Mon 2 Nov by Maya Rao. It is out of allocation, lists and
reminders. Its registers and history stay here.", "Restore Group F…", "How
Group F met" as its six rows with no buttons, "Nothing here changes while the
group is archived. Restore it first.", then Week by week (no buttons, no
register notice, and `?take=` opens no sheet) and History. Every route
behind the live page's rows and week cards (the time, a new regular time,
Change this week, the room, the campus, the meeting link, the facilitators,
the places, the name, covering a session or giving it to somebody, the
group's own pace and writing to the group) refuses an archived group, an
admin's press included. The routes behind the rows, covering a session and
the pace ask it again on the group their write's own transaction reads, so
an archive that lands while a press is on its way refuses it the same way,
with nothing written and nobody emailed
(`tests/course-group-archive.test.mjs`, section 8). Saving a register is left open to an admin on
purpose: admins correct registers. The run's archived groups are at the
foot of the Groups tab's All groups view, under "Archived groups (N)",
closed until opened: each with what it was ("Was Fridays, 11am to 1pm"),
when and by whom it was archived ("Archived Mon 2 Nov by Maya Rao", or
"Archived" alone for a group archived before those were kept), whether
anybody is in it, the way to this page and "Restore Group F…", which opens
this page's own restore question (`RestorePanel`, its words read by
`readRestoreQuestion` for both). All groups reads them only when Restore is
pressed, one group at a time, through `GET /api/courses/groups/[groupId]/archive`
(the press's own gate: an admin or the programme's lead; reads only), so the
list itself costs no read per archived group.

**Restoring** asks first too: "Group F comes back on the board, All groups and
reminders, as it was when it was archived: Fridays, 11am to 1pm, no room.",
"Nobody is emailed.", "Keep it archived" and "Restore Group F"; then "Group F
is back. Nobody was emailed." on its page. It is refused on a run being
destroyed or over, and while another group of the run that still meets has
its name ("Another group is now called Group F. Rename that group first, then
restore this one."). A facilitator who now holds a place in another group of
the run is no reason to refuse: the question says so beforehand ("Rahul Mehta
now sits in Group B as one of its people, so Group F comes back with no
facilitator. Add one on Facilitators."), and the restore takes them off
through the one writer of a group's facilitators (`writeFacilitatorChange`),
with its usual `facilitator-removed` History line; their place is untouched.
So does a facilitator who now holds a place on the run in no group. On a
course of a per-course term, so does a facilitator who was added to the course
by hand after the group was archived and has not given their availability
(the question the two naming routes ask, `allNeedingAvailability`): the
question names them ("… won’t be put back on Group F: we don’t know when
they’re free and their main campus yet. Ask for their availability from the
facilitators’ list."), and the restore leaves them off the same way. A
combined form's course restores exactly as before.

**A restore emails nobody, later as well as now, and nothing asks for a
register of a session that passed while the group was archived.** Those
sessions come back with no register. One question decides whether a register
is owed for a session of a group (`registerOwed`,
`src/lib/courses/groupArchive/restored.ts`): none while the group is
archived, and none for a session that started before `restoredAt`. Every
reader of an unfinished register asks it: the Overview's sessions (such a
session reads "Not held"), its Needs attention and its promises of a reminder
and a task, the Remind press and its route (which sends nothing and says no
register is owed), the Attendance tab's "not finished", the facilitator's
own list of registers, the group page's ways to take a register, a
correction's word on whether the chase comes back, archiving's own check,
and the register reminder and the "register not taken" card.
`tests/course-group-archive.test.mjs` walks every reader and fails one that
does not ask. Next week's email and the reminders before a session, which
are only ever about a session still to start, ask `startedBeforeRestore` too.
A register that was taken for such a session still shows and counts as any
register does. A check-in is
opened by a facilitator at a session, which an archived group's facilitators
cannot reach, so its reminder has none to send.

**What its facilitators see.** A facilitator the archived group still names
who opens its page (by an old link: My programmes lists no archived group,
and Home links to the run) is told "Group F
was archived on Mon 2 Nov." and "Its registers are kept. Maya, the
programme’s lead, can tell you more." (the lead's first name; "An admin can
tell you more." with no lead), with the way to My programmes. Home says the
same in place of "You don’t have a group yet." when their only group on the
run was archived, and still says "You don’t have a group yet." to somebody
with no group at all. Anybody else who is not staff gets the page that says
it is not for them, the same as for a group that is not there.

The checks are read once, then read again inside the transaction that
writes, so a change in between is answered rather than archived over.
`tests/course-group-archive.test.mjs` presses the route as every kind of
caller and in each of these states, holds the routes behind the six rows to
refusing an archived group, and holds that nothing else in `src` or
`scripts` writes the field; `tests/course-group-page.test.mjs` draws the
question, the archived page and the facilitator's sentence;
`scripts/rules-tests/tests/course-group-archived.test.mjs` holds the pins.

## The Courses list and a course's own page

The menu's Courses entry opens `/admin/courses`, and a course opens
`/admin/courses/[courseId]`. Both are newer pages now, at the addresses they
always had, behind the same gate (`requireCourseAuthorPage()`: admin,
`draftCourse` or `approveCourse`; a programme's lead with no course
permission is sent to the dashboard), and closed during a view-as session
with the rest of the admin area. They draw their own heads (the Courses
entry's `ownHeadAt` in `src/layout/appNav.ts`); the older pages beneath a
course keep the shared head. Their words are in
`src/lib/courses/coursePage/words.ts`, and `tests/course-pages-redrawn.test.mjs`
holds them as every kind of reader. Nothing here emails anybody, and nothing
new is stored.

**The Courses list** (`CoursesList.tsx`) says what a course is, offers New
course to an admin or a `draftCourse` holder (the rule a course is created
under; an approver alone, whose create the rule refuses, is no longer
offered it), and lists the courses in a table: track, status, level, weekly
hours ("Up to 5"), and each live run with its stage in Course run's words
("Autumn 2026, running · Spring 2027, draft"). Archived courses fold at the
foot. A course's row opens its page; no run is opened from the list. It
reads what it always read, client-direct: every course, and every run in one
unfiltered query.

**A course's page** (`CourseEditor.tsx`) has the head (the course's name, its
status, and its track, level and hours), a strip of its sections down the
side, then Course details (Save changes and Revert), Public page (Edit the
public page, to today's public page editor), Runs, and the course's other
cards as they were: Crest, Rubric for written answers, Routes and deadlines,
Sealed predictions, Facilitator guide (an admin's), Publishing, Archive and
the danger zone. Every card reads and writes exactly as before: the course
and its runs client-direct, the details, credit, introduction and Archive by
a client write under the rules, the crest, rubric, routes, predictions,
publish and destroy through their own routes.

**Runs** says each run's stage and the programme that names it ("Running ·
named on AGI Strategy, Autumn 2026"), read by the page on the server
(`readRunProgrammes` in `src/lib/courses/coursePage/runProgrammes.ts`: the
forms once, then `namingProgrammeIn` for each run, the answer
`readNamingProgramme` gives). "Open the programme" goes to that programme's
Overview, offered only to a reader the Overview opens for (the admissions
tree's page gate, then an admin or the programme's lead). Anybody else on
the page (a course drafter or approver who does not lead it) gets "Open the
run", to the run's older page, until the older run pages are forwarded. A
run no programme names (a run people join without applying is one, since no
programme can name it) says so, and "Open the run" takes it to its older run
page, which stays for such runs; so does every run when the server read
fails. Archived runs fold under the live ones with the same row. There is no
New run: "A run is made, changed and closed on its programme’s Settings,
under Course run." So a course no programme is tied to cannot get a new run
anywhere on the site, and no new run that people join without applying can
be made.

## The older course editor, while it is retired

The older course editor (`/admin/courses/**` beneath a course: a run, a
run's week, its applications, its allocation board and its retrospective,
and the public page editor and the facilitator guide's loader) is being
retired: its jobs move, one at a time, to each programme's own pages. Until
the last has moved it stays, with its risky controls held by checks or
turned into words. Nothing here emails anybody, and nothing a member, a
facilitator or a scheduled job reads has changed.

**The line at the top of every older page.** "This editor is being retired.
Groups, weeks and the run’s settings are on each programme’s own pages now."
On a run a programme names it carries "Open AGI Strategy" (the programme's
short name), to that programme's Overview. Rendered by the run's own layout
for a run's pages and by each other page except the Courses list and a
course's page, which are newer pages, and held by
`tests/older-editor-doors.test.mjs`.

**A group's card on a run a programme names.** The name, the capacity, the
session notes and the facilitators stay fields. The day, time and length
are words once the groups have gone out (as before), and the campus and
room, and the meeting link, are words at any time, each with "Change it on
Group C’s page"; the card's save never sends them, so a card left open
cannot put back a room changed on that page. The Archived switch is "Archive
and restore are on Group C’s page." and a link. New group is "Add groups on
the programme’s Times view, which checks the name and the length." with
Open Times, and no form.

**A group's card on a run no programme names** is as it was, with its
Archived switch through the archive route, except that the campus, room and
link are an admin's: for anybody else they are words with "Only an admin can
change these here." The card sends the three only when they changed.

**The room, the link and the campus in the rules.** No browser write but an
admin's changes `session.location`, `session.meetingUrl` or `campus` on a
group (`groupRoomAndLinkUnchanged` in `firestore.rules`). Every newer writer
of the three is an Admin SDK route that writes the group's History
(`src/lib/courses/roomSet.ts`, `campusSet.ts`, `meetingLink/save.ts`). So a
course approver, a run's track lead and a group's facilitator can no longer
change them from the older card; on the group's page the lead and admins set
the room and the campus, and the link too, as do the group's facilitators
and the run's track leads through the link's route.

**The run's status asks first.** Picking a status in the older run page's
select opens a question saying what the move changes, that it can't be moved
back and that nobody is emailed, with "Keep it Running" and "Move it to
Completed" (the statuses named). Only "Move it to …" calls the status route,
the one a programme's Settings uses too (see "Where a run stands, on a
programme's Settings" below). A draft can now move to Running as well as to
Applications open. The words are in `src/lib/courses/olderEditor/words.ts`,
each with the readers that make it true.

**A week stays published once it is in use.** A week stays published once
anybody has ticked or written in it (any `courseProgress` row with its run
and week number, any `courseExerciseResponses` row with its run and week
id), or a live group's session for it has passed. That is the whole rule:
week 1 open early to everybody holding a place, which nobody has started and
no group has met for, is taken back as any week can be. Taking a week
back is `PATCH /api/courses/runs/[runId]/weeks/[weekId]/published` alone,
`{ "published": false }`, for an admin, a course approver, the course drafter
who wrote the run, its track leads and the programme's lead; it checks and
writes in one transaction and refuses with "People have started week 3, so it
stays published. Change its blocks instead: each save is kept in its
history." (409, nothing written; no count of people, no names). The rules
refuse any browser write that takes `published` from true to false, admins
included (`publishedNotTakenBack`), and no browser deletes a run's week at
all, admins included: the routes remove weeks (the destroy cascade,
Normalise week ids, the copies, and the week plan's route on a programme's
Weeks tab, docs/course-weeks.md, "The week plan"). Publishing stays a browser write. The
older week page shows the sentence in place of its switch when it already
knows.

**Copying weeks in with Replace refuses once anybody has started.** Both
copies, from another run (`clone-weeks`) and from a saved template
(`apply-template`), refuse to replace a run's weeks once anybody has started
the run (any `courseProgress` or `courseExerciseResponses` row with its id),
counted in the transaction that writes. The Weeks tab's copy page never
asks either to replace: "Copy its weeks" copies only the weeks the run has
no page for, and "Copy it in" (a saved template) only the weeks that are
empty (docs/course-weeks.md, "Saved templates"). The copy from another run says
"People have started this run, so copying in can’t replace its weeks. Copy
into empty weeks only.", and copying into weeks the run does not have goes
on. The run page counts the same rows on the server and shows the sentence
before the press. Both copies also leave published every week a live
group's session for has passed, the unpublish route's own judgement
(`firstWeekMet`, `src/lib/courses/olderEditor/weekInUse.ts`), asked in the
same transaction: a Replace that would unpublish such a week, or delete it
as a week a saved template lacks, is refused with that route's sentence
(409, `inUse: "met"`, nothing written). A week that stays published, or was
not published, copies as before. The copy from another run decides who may
copy before it reads either run for anything else: one 403 for everybody
with no right on the target run, whether or not either run is there.

**The doors.** Nothing in the newer pages leads into the older editor where
the job has a newer home: the Overview's "Open week N" opens the week on the
Weeks tab (for the lead too), Get ready's "Set rooms" opens the Groups tab's
All groups view (the lead too) and its "People in groups" the Groups tab,
Course run's "Open People in groups" the Groups tab, Times and a week's page
no longer link there, and an admin on a facilitator's week editor is sent to
the Weeks tab. Left for a later step, each listed with why in
`tests/older-editor-doors.test.mjs`: Pitches' and the Teams tab's "Open the
run editor", the copy page's "Open the run's editor", Course run's link to
the run's own applications list, Certificates' "Change it on the course",
the menu's Courses entry, and a facilitator's week editor on a run no
programme names. The Courses list and a course's page are newer files, so
their links are doors too: a course's page from the list, the list from a
course's page and after a destroy, Edit the public page, Load the
facilitator guide, and Open the run (on a run no programme names, and for a
reader the programme's Overview does not open for). A new door fails that
test.

**Deploying.** The two rule changes go out with the code: to the staging
project after the merge, and to production only with the promotion that
carries this code, because production's older pages still write these
fields from the browser until then.

## A person's page, for the team, and a facilitator's cut of it

One page per person on a programme, at
`.../programmes/[programmeId]/people/[uid]`: the one profile staff have of a
person on a programme. Reached from their name on the People tab, on the
Attendance tab (every name the page opens for, which is every row of the
reader's People tab; any other name stays words), on the Applications tab
after decision day for an admin and the lead (the names of people holding a
place; a reviewer, and the name of anybody holding no place, keep opening
the application), and, for somebody holding a place, on the Coursework tab and its
list of what waits for feedback. The facilitator's cut never links here. Read by `loadTeamPersonPage`
(`src/lib/courses/personPage/load.ts`); the words are turned out by the pure
functions beside it (`model.ts`, `words.ts`). NOTHING ON IT WRITES: Move is
its own page, and the notes write through their own routes.

**Who opens it.** The programme's own gate (`loadHubProgrammeRun`, from the
term, before anything else is read): an admin or the programme's lead. A
reviewer is told it is the lead's and an admin's; anybody with no role on the
programme, the lead of another programme among them, is told there is no
programme here. Then the person must be a row of the People tab for this
reader (`loadHubProgrammePeople`: on a combined form, the people whose
application the reader may open; on an intake, everybody the list of
everybody on the course gave a place to, whatever became of it); anybody
else, whether or not the account exists, gets one calm sentence. The admin tree is closed in a view-as session, as
everywhere under `/admin`.

**On an intake of a per-course term** the page is the same, its rows the list
of everybody on the course (`docs/applications.md`, "Who is on an intake, in
the hub"). It reads nothing only the combined form holds: no application line
or day the place became theirs, no week of when they are free, and no Claude
or Pangram (an intake keeps its own with its decisions; the form's place
would say Claude hasn't read it). Each week the person reached links to its
reading on the Coursework tab, as on a programme.

**Somebody the Coursework tab has no row for.** The tab's rows are the people
holding a place, the facilitators of the run's live groups, and anybody placed
in one of them; the reading view of a week opens only for a row. Somebody who
LEFT the run gave the form's place back in the same act (the People tab lists
them under Gave their place back, "Left the programme"), and their seat is
withdrawn or removed, so they are no row: the tab shows nothing of their work
and the reading view refuses them. The Attendance tab still lists them with
the marks a register kept. So their page, like the page of somebody who gave
a place back before the run or is invited, is the head (no group), Place and
group (where the place stands, no group line), When they're free, their
application where it may be opened, their attendance, and for an admin
Claude and Pangram and the account, and none of the Coursework tab's.

**Each section, and who it is read for.** A section a reader may not see is
not read for them, and its key is absent from what the page is handed.

- *The head*: the name as the Coursework tab names them to this reader, their
  group and its weekly time (a placement Publish has not told shows to admins
  alone, marked "Not told yet", as the Coursework tab shows it), and where
  their place stands in the People tab's words. "Goes by" (the name on their
  account they go by) and "Joined" (the month their account was approved as
  a member, `users.approvedAt`; where none is on record, the month it was
  made, `createdAt`; with neither, nothing), for an admin and the lead. Their
  account's address (`users.email`) with "(admins only)" beside it, for an
  ADMIN ALONE: it is put in the view only for an admin, never sent to a lead
  or a facilitator. "Visit another group for one week" and "Move to another
  group", drawn exactly where the People tab offers them: one decision on the
  server (`movingLinks` in `src/lib/applications/people/model.ts`, which sets
  `visitHref` and `moveHref` together), drawn by the tab's More menu and here,
  in the Place and group card.
- *Place and group*, first on the page: "Place", where the place stands in the
  People tab's words, and for somebody holding one "Holds a place on AGI
  Strategy since Wed 28 Oct" (the day decision day accepted them, or the day
  they said yes to an invitation, read only where the reader is handed the
  application's link); "Group", their group as the head shows it to this
  reader with its weekly time and "told on Fri 30 Oct" (the day Publish's
  email went, never one held or stopped) or "Not told yet"; "Coming", for
  somebody holding a place: "Said they’re coming", or the People tab's words.
  On an intake, for somebody who left the run by themselves or gave their
  place back, "Place" says the reason they gave between the status and its
  day, in the words the Overview's card for a leaver says it in (the first
  word of the name they go by, as the Overview names them, "said:", then
  their words in quotation marks): the reason kept on their seat when they
  left, through the Overview's own rule (`leaverReasonFor`: only while the
  seat is withdrawn, never for somebody staff took off, and for a seat they
  enrolled on themselves an admin's alone), or kept with "I can’t make it"
  on their own application (`reply.reason`). With none, nothing. Read
  only for the intake's lead and an admin, the two the page opens for, as a
  programme's Overview reads a leaver's reason for its lead and admins; the
  People tab's list never carries it.
- *When they're free*, beside it on a wide screen: the one gated read of the
  week they marked on their application (`personWeekFor` in
  `src/lib/applications/people/week.ts`), which answers the week only where
  `canReadApplication` lets this reader open that application (an admin; the
  programme's lead for every row of their People tab, since every row is
  somebody whose application the lead may read). Drawn read only: the chart
  beside a person in Circles, worked out on the server (`weekChartOf`), with
  the lighter shade and "Marked under 4 hours in the week. The lighter shade
  runs from their first mark each day to the end of the day." for somebody
  who marked little; under it each timed group with how much of its session
  falls in their time ("All 2 hours in their time", "1 hour of it in their
  time", "None of it in their time") and "In this group". "They haven’t said
  when they’re free, so nothing is shaded." with nothing marked. A reader who
  may not read the application is told "Only admins see when Sofia is free."
  and nothing derived from the week (no stretch, no hours, no fit), and not
  whether or where they applied. Never on the reader's own page, never sent
  to Claude, never in an email. The same read answers the person's panel on
  People in groups for everybody on the board at once (`boardWeeksFor`). Under it, their answer about their group's
  time ("Their answer about Group C’s time", the board's marks, Why and Would
  work), for a reader the board reads answers to (`readsTimeAnswers`), and
  "Admins and AGI Strategy’s lead see this. Facilitators never do."
- *Application*: "Applied on Sat 24 Oct: AGI Strategy first, Technical AI
  Safety second." (the day they first sent it, and the programmes they
  ranked in their order), then, on a form that asks, "Offered to
  facilitate." or "Didn’t offer to facilitate." (`wouldFacilitate`), and
  "Open their application". Inside it, for an ADMIN alone and labelled "Only
  admins see this": Claude and Pangram, Circles' own lines from Claude's
  earlier read of the application for this programme and Pangram's check
  (`notesFor`, read only once the reader is known to be an admin, never about
  themselves). Claude's rating of somebody as a facilitator exists only
  inside an arrangement an admin asked for, and is never on this page.
- *Account*, last, for an ADMIN alone: "Open Leo’s account", their page under
  Accounts (`/admin/members/[uid]`).
- *The strip of section links* at the top: one link to each section this
  reader is handed, in the page's order, and none for a section that is not
  there.
- *Coursework*, week by week: the Coursework tab's own reads and cell
  (`readRunCoursework` with nobody's words, `courseworkRows`), each week on
  the copy the person worked in (`readsGroupIdFor`): its state, readings
  ticked, the last save of its reflections, the written answer's first send
  and whether it was late, and who gave feedback when, with its email. A week
  of a one-week visit that stands, to a session still happening, says where
  its work was due: "Due at Group F, Thu 5 Nov, 5pm: a visit" (the cell's own
  due moment, which is the host's session for that week). Nobody's words: "Read week N" opens the reading view of that week. The
  "Team rating" column is read only for a reader `mayRateWorkOf` admits
  (`readsWorkRatings`: an admin, or the programme's lead while they stand;
  never on their own work), as the number and who gave it, never the comment;
  for anybody else the column is not there.
- *Attendance*, counts only: in the room and online, from the one record of a
  person's attendance (`buildRunAttendance`, each week off the register of the
  group they were in that week, a group archived since among them where its
  register was finished and says the session was held, dated as that session
  was), and a line per week: what the register says,
  "Not marked" for a session that happened with no mark, "Didn’t happen", and
  the next session alone, "Tomorrow, with Group C" (or "Today, ...", or "With
  Group C" on another day) with the chip "Coming". A third count, "Visits to
  another group": the visits' sessions they came to, off the host's register
  (each also counted in the room or online). A visit week's line names the
  host's session ("At Group F’s session, in the room") with the chip "Visit".
  A visit is one that stands on the place (`visitInWeek`) to a session that
  is happening (`held`): a visit called off is gone from the place, and one
  whose session was called off (Change a session, or a finished register's
  "It didn't happen") is no visit here; it shows nothing beyond its History
  rows. Never an allowance and never how many sessions anybody may still
  miss.
- *Feedback*: every piece about them on the run (`readOwnFeedback`), and
  feedback given before pieces existed, kept on the written answer's own row
  (its facts, who and when, handed by `readRunCoursework` as `legacy`, on an
  answer its readers may read, as the reading view shows it), as who wrote
  it, about which week and when. What became of its email is said in the
  reading view's own words (`emailStateWords`): a piece stopped by the
  do-not-email list, or held by this copy of the site, is "Not emailed", and
  older feedback was emailed when it was given. On the team's page an email
  that went adds who pressed Send on its batch ("in a batch sent by Zach",
  from the piece's `emailedByUid`); older feedback records no batch, so it
  says none, and neither does the facilitator's cut. Never its words.
- *Notes*: the notes' own component (`PersonNotes`), through the notes' own
  routes, which decide who reads which note (see "Claude and Pangram on
  coursework, and the notes the team keeps"). Never on the reader's own page.
- *The application's link* is the People tab's (`applicationHref`, the review
  screens' `canReadApplication`); absent for the reader's own, and so is its
  line, and so is When they're free.
- *Events* and *Activity*: an admin's alone (`if (!isAdmin) return` comes
  before either is read). Events are the events tree's own reader
  (`eventsOfPersonInTerm`, privacy v15's "Attendance"), drawn by the admin
  profile's own card body, with one line above it: "Signed up to 3 this
  term. Came to 1 of the 2 that are over where they held a place and check-in
  was used." THIS TERM is the run's own dates: from its first day
  (`courseRuns.startDate`, midnight in London) to the end of its last session
  (`runEndOf`), with no end while none is dated. Counted: each published
  event starting inside them for which their newest own sign-up (never a test
  one) is a place, a request not decided or the waiting list (`signedUpWithin`
  in `src/lib/events/missedEvents.ts`); not a place given back, a request
  turned down, a cancelled event, an undated one or a drop-in with no sign-up.
  The second sentence is NOT over those: it is over the events in the same
  dates that the policy's rule on missed events counts (`countedEvents`, the
  one decision the line beside a request and the card's "came" ask: over, not
  cancelled, a confirmed place held when it started, check-in used at its
  door, this academic year, after they agreed), how many there are and how
  many they came to (a check-in by their account or through one of their
  sign-ups, `cameWithSignups`). So an event still to come, the waiting list, a
  request nobody decided, a place given back beforehand and an event whose
  door list was never opened are never set against "came"; a drop-in they
  came to with no sign-up is in no number. It is said with a nought too
  ("Came to 0 of the 2 ..."), because it says what it is out of, and left out
  when no event counts yet. Never "missed". With no sign-ups the line is "Not
  signed up to any this term." alone. Nothing for somebody who has not accepted privacy v15, as the
  card lists nothing for them. It comes from the card's own read. Activity is made only of records the page has already read,
  and the History rows one-week visits wrote about them:
  when Publish told them their group ("Publish told them their group", never
  a group's name, because a move keeps the day Publish first told them; and
  nothing when that email was held or stopped), the last save of each week's
  reflections, each written answer's first send and each email of feedback
  that went (never one held or stopped), and the History rows a one-week visit
  wrote about them, in their own words with who did it as the row kept the
  name ("Amara Okafor visits Group C for week 4.", "...’s visit to Group C for
  week 4 is off."; `visitHistoryOf`: `courseAudit` by `subjectUid`, `runId`
  and the two kinds, at most 240 rows, the arranging row kept from their own
  group's side and a calling off once), newest first, the first twelve.
  Nothing is recorded for it.

**The facilitator's cut**, `/learn/[runId]/group/[groupId]/people/[uid]`,
reached from a name on the group's "Your group" card (`GroupPeopleCard`'s
`personBase`, handed only to a facilitator of the group; never on the reader's
own name or a name of one of the group's facilitators, `unlinked`). Read by
`loadFacilitatorPersonPage`: a live facilitator of the group with standing,
and nobody else (the lead and admins have the team's page); about somebody
placed in the group now and told, whose work the one gate lets them read
(`writtenReviewRole`), never a co-facilitator and never themselves. Anybody
else is sent to the run's home. It holds the name they go by, the weeks they
spent in this group (`inGroupForWeek`) with their coursework as above,
"Weeks 1 and 2 were with another group." for the rest (never which), their
attendance at this group's sessions counted from those weeks alone (and a week
they spent at another group's session on a one-week visit, which stays this
group's week: its line names the host's session with the chip "Visit", it is
counted among visits, and its coursework row says where its work was due, as
the group's facilitators are emailed when the visit is arranged), and the
feedback this facilitator wrote, pieces and older feedback alike. No
application, notes, ratings, contact details, events or activity. Somebody
moved out of the group, who left, in an archived group or on another run is
sent to the run's home.

**Reads per view.** Every query is an equality on one or two fields, so
nothing needs a declared index, and no read is added to any other page. The
team's page reads what its neighbours read, each through their own reader:
the gate's (the form, the run, its pitching week), the People tab's (the
form, its sent applications and decisions, the run, its groups and seats),
the Coursework tab's for one row (the run, its groups and seats again, the
run's own weeks and each group copy the person's weeks name, every answer,
tick and week record on the run as facts, the run's feedback, the person's
packs by id), the Attendance tab's (the run, its groups, seats and
registers, the scheduler's switches and the accounts of its learners and
facilitators), the person's account, their feedback (one query) and its
writers' accounts; for an admin or the lead, their ratings (one query for
the person on the run, split by week) and the raters' accounts; for a lead,
the forms (`reviewerFactsOf`); for whoever is handed the application's link,
the form and the one application by address; for an admin, their sign-ups,
check-ins and the events those name, and the History rows about their visits
(one query, at most 240 rows). About thirty-five queries and addressed reads.

IN DOCUMENTS that is a lot more: the Coursework tab's reads are the whole
run's, so one view reads every reflection, box, written answer and tick on
the run, every week record, the run's feedback twice, every seat three times,
the run's registers and the accounts of everybody on it, and every sent
application and decision on the form. For a run of sixty people six weeks
in, with the usual week, that is roughly four to six thousand documents a
view, about what opening the reading view of one week costs plus the People
and Attendance tabs; fewer early in a term. Bounded by the run and the form,
never by anything a person can grow. Narrowing it to one person's rows would
mean a per-person mode in `readRunCoursework` and in the week states it
reads, which every coursework page shares; that is not a small change, so it
is left. The facilitator's cut: the group, the run's groups, the forms
(`reviewerFactsOf`), the person's place and account, the run's seats, the
same coursework reads, their feedback and its writers' accounts, and the
Attendance tab's read: the same order of documents.

`tests/course-person-page.test.mjs` draws both pages as every reader and
holds each to what it is handed.

## A one-week visit to another group's session

For ONE week somebody goes to another group's session and stays in their own
group. An admin or the programme's lead arranges it from the person's page
under the programme (`.../programmes/[programmeId]/people/[uid]/visit`),
reached from their row's More menu on the People tab and from their name on
the programme's page of a group, offered for exactly the places and runs a
move is. The person may cancel it themselves. Nobody asks for one yet. On an
intake's course the person also writes one themselves, at once, from their
session card (`POST /api/courses/runs/[runId]/swap`; see the next section),
and the host group's facilitators read none of the visitor's work.

**The record.** A place can carry `visits`, a list of
`{ weekNumber, groupId, arrangedByUid, arrangedAt }`, one a week at most
(`src/lib/firestore/courseEnrolments.ts`). The normaliser reads the list whole
or not at all, and a visit to the group they belong to that week, or in a week
before they joined, reads as none. A place with no list reads exactly as
before. Written only by the visit's own saves (`src/lib/courses/visit/save.ts`):
arranging one, and calling one off by staff or by the person. A move on the
allocation board and a change of session on an open run keep every visit but
one to the group they now belong to (a board move made mid-term, from the
move's week on, as a staff move does); Remove and placing a facilitator
delete the list (Remove keeps each visit's week and host beside the removal,
`visitsWhenRemoved`, so the host's register, which marked them like anybody
else, is never the group they are listed under as having left: that is the
last of their own groups whose register marked them), and Remove tells the host group's facilitators of each
visit whose session has not started and is happening, with the visit's
called-off email in its form without "as usual" (the person removed is sent
nothing), counted in the confirmation before the press, the count sent back
and worked out again in the removal's transaction (a different one refused,
409), held to the visit limit claimed in that transaction (429, nothing
written; `src/lib/courses/visit/removed.ts`); a staff move drops a visit from its week on to the group moved into
and keeps every other; deleting an account and destroying a run delete the
place whole.

**The two functions.** `groupForWeek(place, week)` answers the HOST for the
visit's week: the session they go to, so their Late, the reminders before it,
the register their line is on, its check-in, its meeting link, their mark and
everything about one session follow it with no change of their own.
`ownGroupForWeek(place, week)` never answers a host: the copy of the week they
work in, whose member they are, whose Remind reaches them, who gives the
feedback, and a staff move's week rule. `tests/course-groups-by-week-readers.test.mjs`
lists every caller of either, and of the helpers made of them, as `week` (the
session's group), `own` (the group they belong to) or `now`, checked both ways.
The helpers in `src/lib/courses/groupsByWeek.ts` answer the session's group;
handed `belonging(place)` they answer the groups it belongs to.

**The copy of each week stays their own group's.** A visitor works in, and is
judged on, their own group's copy of every week, the visit's week included.
The run's week states (`src/lib/courses/weekWork/readers.ts`) answer three
questions for anybody whose weeks differ (a move or a visit): `belongsTo`
(whose member they are that week), `dueWith` (whose session their work for a
week is due at: the host for the visit's week) and `copyGroupOf` (the copy they
work in). "Week N is open" judges a visitor's earlier weeks on their own
copies. Each group's email goes once, to the people due at its session when it
goes, and a visit can be arranged or called off between two groups' sends, so
a person's email of a week is also claimed once across the run's groups (a
`wkopen__` marker per person and week in `courseNudges`, created just before
their message as the group's claim is); a send leaves out somebody whose
marker another group's send made when either send found them on a visit that
week, and a marker made with no visit in play stops nobody, so with no visit
anywhere every send goes to whom it always did (somebody moved between two
groups' sends still gets both, as before). A visitor is in the host's
audience for the week and in their own group's too (`belongingToo`), so
whichever send reaches them first is theirs, never two; a send that reaches
them while the visit stands is about the session they go to (the host's day,
time and place while the host still meets), and a visit arranged after their
own group's send leaves the email they already had, about their own session.
The words about the week are read from their own copy. A claim that cannot be
written is logged and the message goes, as before there were claims. When
everybody a send would reach has had the week's email elsewhere, nothing is
claimed and the register says so ("Everybody in Group B has already had week
5’s email from another group, so nobody’s emailed."). Account deletion takes a
person's claims (`deleteWeekEmailClaims`), and a run's destroy drains them by
`runId`. A visitor whose
own copy is not published when a send goes is left out of it and of the
register's count, and gets the next send that reaches them once it is; with no
send after, none.
The reminders before the host's session remind them about the visit's week
alone, judged on their own copy. The host's This week's work judges their row
on their own copy (`readGroupWeek`'s `copies`).

**Places left for a week** (`placesLeftInWeek` in `src/lib/courses/visit/places.ts`):
the group's capacity less everybody whose session that week is the group's,
its own people that week and visitors in, less its people away. No capacity
is no limit. Staff may send somebody to a full session: the page warns ("Group
K is full this week: this makes 7, one over its limit of 6.") and the press
must say it was shown the warning.

**What is refused**, one sentence each and nothing written: a place that is not
an active learner's, told its group; somebody who facilitates a group of the
run; a run with one group, or over, archived or being destroyed (asked again
inside the save); a host that is missing, archived, of another run or the
group they belong to that week; a host session that week that is missing,
called off, marked as not held or started; somebody already marked as having
come on their own group's register that week; a week that already has a
visit to a session that is happening; a week whose own group's session has a
request to be excused waiting ("Chloe is waiting to hear about being excused
from week 4. Decide that request first, on the Requests page."); or a host
register at its limit of people. A visit CAN be arranged for a week the
person is excused from: the excusal stays where it is, on their own group's
register; on the host's they are a visitor with no excusal, counted as there
when marked there; if the visit ends they are back with their own group,
still excused. A request asked about a visit's session records it
(`aboutVisit`), and such a request, or any request while a visit stands that
week, is paired with a session by group as well as key (`weeksAbout`): a
request about a host's session says nothing about the person's own group's
once the visit is off. When a visit ends, by any path, a request of theirs
still waiting about its session is withdrawn quietly in the same write
(`withdrawVisitRequestsIn`): no email, a line in the request's history by
whoever ended the visit, that week left off the person's own list of
requests (no words there say that somebody else withdrew it), and on the
admins' Requests page "Withdrawn when the visit ended" with when. It is kept
on each week it withdrew (`withdrawnWithVisit` on the week), so another week
of the same request the person withdrew themselves reads as theirs; a
request stored with the mark on the whole request reads it on each of its
withdrawn weeks, as before. Every other request pairs by the
key alone, as it always has, a person moved to another group included.

**A limit on the emails** (`src/lib/courses/visit/limits.ts`): every staff press
that arranges or calls off a visit is counted on the notice lane's stored
counters, per person visited on that run (10 a day) and per presser (40 a
day), read and claimed inside the save's own transaction (`noticeSlotsIn`), so
a press refused at a limit, refused for any other reason, answered 409 or whose
commit fails claims nothing. The page and the preview read the same counters
first (`noticeSlotsRefusal`) and say so before the press. The person's own
cancel is never counted and never refused for a limit.

**The save**, one transaction: the visit on the place; the person's rollup
rebuilt from the place as written when a register of that week (theirs or the
host's) is already finished; one History row on each group (`member-visits`,
"Aisha Rahman visits Group F for week 2." and "Aisha Rahman is at Group F for
week 2."), with the optional reason in the move's one form, read by the
programme's lead and admins only, and cleared when the person's account is
deleted. After the commit: the person, the host's facilitators and their own
group's facilitators are emailed (`src/lib/email/visitEmail.ts`, kind
`course-visit`), each with standing and an address, never the person among
them and never whoever pressed. One function decides who, for the button's
count and the send.

**Calling it off.** The person, from their programme page, until the earlier of
the two sessions of that week starts (`cancelDeadline` in
`src/lib/courses/visit/plan.ts`, the one answer the card and the route both
ask; a session of their own group called off that week is no session, and the
line said when it comes too late names the group whose session has started):
both groups' facilitators are emailed, exactly the people the card names. Their
own cancel decides their own place first, and answers one 404 for anything that
is not their own standing visit on a run they hold a place on.
Staff, from the same page that arranges it, until the same moment (the
earlier of the two sessions' starts, the host's read from its own schedule
even once its group is archived): the person is emailed too. Once the
person's own group's session has started, calling it off would count them
absent from a session they were told not to go to, so it is refused in one
sentence that says the visit stays and what to do instead (the person's Can't
make it on the visit card, where the card offers one, or an admin marking
them excused on the host's register); once both sessions have started, the
sentence closes "The visit can no longer be cancelled."; once the host's has,
it is refused as too late. There is no exception for when a visit was
arranged: a replacement arranged after the person's own session started can
never be ended, by them or by staff (its card shows no Cancel and no "You can
cancel until" line, and its email leaves out "Changed your mind?"). When the host's
session is not happening (called off, marked as not held, or its group
archived before it finished a register of the session held), staff can call
the visit off whatever the clock says of the host's until the person's own
group's session that week starts; after that the sentence says the week is
not counted for them. Staff can still call one off on a run down to one
group that still meets. The person's own card draws nothing for a host
session called off or marked as not held, and their own cancel reads such a
visit as none. Either way the visit comes off the place, their
own words on the host's register for that session (joining online, can't make
it) come off while it is not finished, the rollup is rebuilt when it must be,
and each group's History gets a row (`member-visit-off`).

**When the session they visit is called off.** By Change a session (kept
pace or pushed back, before it or after the fact) or by a finished register's
own correction, It didn't happen (`POST .../attendance/column`, admins and the
people leading the programme), through the same code
(`src/lib/courses/visit/hostOff.ts`):

- Their own group's session that week is still to come: the visit ENDS in the
  same write as the change. The person is sent "Your visit to Group I for week
  2 is off" and their own group's facilitators the visit's called-off email,
  whether or not the group is told of the change, and they are left out of the
  group's notice and its count. Somebody excused from their own group's session
  that week has the "as usual" sentence left out of both emails. A History row
  on each group; their own words on the host's register taken back while it is
  not finished; a request waiting about the visit withdrawn quietly; back on
  their own group's register; their figures rebuilt from their own group's
  registers. The preview says, before the press, how many people visiting are
  told and how many emails that is ("1 person visiting this session is told
  their visit is off, whatever Tell the group says, and so are their own
  group’s facilitators: 3 emails."; on the register's correction "whether or
  not the group is emailed"); the press carries that number, and the
  transaction works it out again and refuses a different one ("Who is visiting
  this session has changed since the page was opened. Check it, then press
  again."). The limits on these emails are read and claimed in the same
  transaction, the presser's once per visit; at a limit the whole change is
  refused with nothing written. The emails go after the commit; one that
  cannot be sent is said to staff by count.
- Their own session has started, or their own group has none that week: the
  visit STANDS, counts for nothing, and can be REPLACED: a visit to another
  group's session that week that has not started may be arranged over it, the
  old entry going in the same write with a History row, with the emails an
  arranged visit always sends and a preview line ("This replaces Chloe’s visit
  to Group D’s session that week, which is not happening.").
- A session put back keeps an ended visit ended; staff arrange it again. Said
  to have happened after all, the same.

With nobody visiting the session, the change's answers, writes and emails are
as they always were.

**The registers.** The host's register lists the visitor as a row of that week
alone, with the line "Visiting from Group C"; they are marked like anybody and
take the host's check-in. Their own group's register shows "At Group F this
week" in that week's cell, never marked and never counted; a mark sent for it
is refused ("Aisha is at Group F this week."). A correction of a visitor's line
is asked on the host's register, and its panel says where their week lives.
Their own attendance, the Attendance tab, who finished and a certificate's count
read the host's mark for that week. The Overview counts them on the host's
session for that week (its "N of M came" and "N in the group"), never on
their own group's, and once in the week's figure; their coursework for the
week is counted under their own group. A host archived since keeps that week as
it keeps a week of a record of groups by week: its finished register of a
session held counts, anything else counts for nothing
(`countsFromArchivedGroup`).

**Who reads the work.** The written work's gate (`writtenReviewRole`) is
unchanged. Beside it, `hostReadsWeek` (`src/lib/courses/visit/reading.ts`) lets
a facilitator of the host group, standing behind the role, read the visitor's
work for the visit's week, from the moment it is arranged until it is called
off: through the reading view's door on the host's group page (that week
alone, with no feedback shown or offered, no private notes, no ratings, no
session report lines and no Remind), the fill-in boxes route (that week
alone) and the first read (that week alone; the day is kept, never who). They
never give feedback, rate or reopen the week, and the visitor's answer is never
on the host's Feedback to write or a row of the host's page of one question.
The person's week page names them in its existing sentences about who can
read their work, for that week alone (`visitReadersOf`); somebody who also
facilitates the person's own group is named once, and a host's facilitator who
shares a first name with one of the person's own group's facilitators is named
in full, and so is that facilitator, so nobody is dropped from the sentence.

**The pages.** The host group's pages list the visitor with that week's people
("Visiting from Group C, week 2 only. You can read Aisha’s week 2; Rahul gives
the feedback.", chip "Visiting"), expected at the session, and as a row of
This week's work that the host's Remind never reaches, and in the facilitator's
detailed This week's work for that week, a row to read (chip "Visiting", each
part's reflection judged on their own group's copy, counted in no number, no
ticks or notes) whose name opens the reading view of that week alone. Their own group's pages
list them as "At Group F this week", not expected; their work stays in its
This week's work. The person's programme page shows the visiting card for the
session while it has not ended, with "I’m joining online" acting on the host's
session and the host's link for that session, "Can't make it" asking to be
excused from the host's session (the request is filed against the host, so the
host's facilitators' side and the admins' Requests page find it; the form's
week line reads "Week 2 · Wed 11 Nov, at Group I"; it is asked alone, never
beside a week of their own group's; an approval is written on the host's
register and the visit stands), and "Cancel this visit" until the earlier
session starts. The card is drawn where the next session's card goes when the
visit is their next session; a visit further ahead is listed below the ticket.

**A move for good with a visit ahead.** The move's week rule reads the sessions
of the groups the place belongs to, never a visit's host. The move page's
"What will happen" names each visit from the move's week on: one to the group
they move into goes, every other stays.


## A participant's four choices on an intake

On a run an intake of a per-course term names (`intakeOfRunIn` in
`src/lib/courses/fourChoices/intake.ts`: the one programme naming the run,
on a term of that kind), somebody taking part has four choices on their
session card, and three of them need nobody. A run a combined form names
keeps everything above exactly: requests to go to another session and to be
excused, an admin deciding, "Can't make it" a facilitator's only, and a host
group's facilitators reading a visitor's week.

**Who has them.** An active learner's own place in a group, told its group
and NAMED in it (`placementIsNamedTo` with no staff: accepted, or never
asked), on an account that stands. A facilitator holding a place in the group
they facilitate has the same three (not the move for good, which a staff move
never takes). Somebody asked to accept their group and not yet accepted has
none: the swap, "Can't make it" and saying they are joining online answer
403, "Accept your group first.", with nothing written, and the card is
handed nothing (a word about joining online said before stays theirs to
take back).

1. **Go to another session this week** (`POST /api/courses/runs/[runId]/swap`,
   body `{ weekNumber, groupId }` and nothing else; the place is the
   session's uid). It writes the one-week visit the place already keeps, at
   once, with `arrangedByUid` the person's own uid, through `planVisit`'s
   person mode inside the save's transaction (place, registers of the week
   and the run's active places read again): into a session of that week that
   has not started, never their own group's, one visit a week, and a FULL
   session (`placesLeft` at or below nothing with a capacity set) is refused
   to the person where staff are only warned. After an absence (their own
   session that week has started) it is still allowed while their own line
   does not say they came (`cameToOwnSession` in `visit/plan.ts`, the one
   rule). Held to the visit's email limit with the person as presser (ten a
   day on the run). After the commit both groups' facilitators get the
   visit's emails (`visitRecipients`); never the person. Going back is the
   person's own cancel, until the earlier of the two sessions starts; the
   answer's `until` is that instant, or null once it has passed.
2. **Join online**, as above, except that on an intake whose `sessionsMode`
   is `in-person` (`intakeSettings/{termId}__{intakeId}`) the press answers
   409, "This course meets in person, so there’s no joining online.", and the
   card offers nothing. `either` and `online` are as today.
3. **Miss this week** is "Can't make it", open to everybody with the
   choices. It writes `records.<uid>` as `excused` and `excusedInAdvance`,
   and NO REASON: the body is `{ sessionKey, cantMakeIt }` and any other
   field is refused with nothing written. They can still swap afterwards, or
   come. The press that writes the line emails the group's facilitators that
   they will miss it (`kind: "course-missed-week"`; never the person, never a
   reason), ONCE for a person and a session: it stamps the register
   (`missedEmailed.<uid>`, which taking it back leaves and account deletion
   clears), so saying it again, taking it back and saying it once more email
   nobody. The press reads the course's kind once, BEFORE its transaction
   (`readCourseKindOfGroup`, through `readCourseKind`): a combined form's
   course is answered as it always was, also when the per-course terms
   cannot be read, and when the kind cannot be known at all the press is
   refused with one sentence, as every other press about a person's own
   sessions is (below): nothing written, stamped or emailed.
4. **Move to another group for good** is the request it already is, decided
   by the intake's lead or an admin.

The request forms to go to another session and to be excused answer 409 on
an intake's course to somebody whose own told place is there, before
anything is written: "You don’t need to ask any more: use Can’t make it on
your session’s card." Stored requests keep their states.

**What the card is handed** (`fourChoicesFor` in
`src/lib/courses/fourChoices/load.ts`, as `fourChoices` on
`nextSessionAnswersFor`'s answer and so on `GET .../next-session`): the week
the card is about (the next week whose due session has not started, or the
week of an absence while a later session that week is still to come), their
own session (its group's name, day, time, room, start and end as instants,
facilitators and whoever covers it), `afterAbsence` ("You missed Tuesday’s
session.", only when they were due at their own session, it has ENDED and
their line does not say they came: never after a swap made ahead, never
while it runs), a standing visit with its `until` and who its emails told,
the week's other sessions (the same facts, places left, full, already over,
and whether the swap's plan would write it now), joining online offered or
why not, whether they can miss it and who is told (`miss.facilitators`), and
who decides a move. Every person's name is as the names rule names them to
the reader (`nameForViewer`). `GET .../next-session?week=N` asks it for any
week of theirs (with that week's own "Joining online" answer); a `week` that
is not a whole number in range is a 400. Who is due where is asked of
`src/lib/courses/dueAt/` throughout.

"Full" for the person's own swap is the size every other page uses
(`swapSizedGroup`, through `groupSizeOf`): a group with no number of its own
has the intake's people in a group, else 15, read inside the swap's
transaction. Staff are only warned, against the group's own number, as
before. The swap's emails carry no footnote saying a visit was approved
(nobody approved it); a visit staff arrange keeps its footnote. A host
group's pages show a visitor by name alone on an intake's course: no row on
the week's work, nothing of what they handed in, and no link to their week
(their own group's facilitators read it).

**The participant's pages.** Everything is drawn from the card's own answer
(`fourChoices` on `nextSessionAnswersFor`, which the course page hands its
card and Home reads from `GET /api/courses/runs/[runId]/next-session`); no
page works out a time, a name, who is told or whether something is full.

- The card has one button, "Can't make it"
  (`src/features/courses/fourChoices/FourChoicesSheet.tsx`), which opens ONE
  PAGE for that week, `/learn/[runId]/miss?week=N` (below), in the owner's
  order (2 Jan 2027): another session the same week first, then joining
  online, then missing it. Nothing online is pressed from a card on an
  intake's course: not their own card, not the card of a week they swapped
  into, not a visit staff arranged (each offers "Can't make it" for its
  week), and nothing online at all before they accept their group. Once they
  have said they will miss it the card has today's "I can make it after
  all"; once they have said they are joining online, today's way back.
  The request to be excused, the two request buttons and the card after the
  last session that asks to be excused are not drawn on an intake's course;
  requests stored before keep their states.
- `/learn/[runId]/another-session` on an intake's course is the week's other
  sessions in day order, with the places left this week; "Go to this one"
  (only where the answer offers it) presses the swap at once and goes Home.
  `?week=N` asks for that week of theirs.
- After their own swap the visit's card says "This week you're with ..."
  and, while going back is open, "Changed your mind?" with today's cancel,
  pressed at once. Who was told is said only straight after the press, from
  its answer (`POST .../swap` answers `emailed`): "... have been told." when
  every email went, else "... couldn't be emailed just now, but it shows on
  their register." The answer is kept in the page's memory alone
  (`src/features/courses/fourChoices/swapPressed.ts`), so read again later (a
  reload, another device) the card says nothing about telling: nothing
  stored says whether an email went. A visit staff arranged keeps today's
  card, with its "Arranged by" line and its cancel question.
- `/learn/[runId]/miss` is the one page "Can't make it" opens, top to bottom:
  the week's other sessions, with the line above them that going to one
  counts as coming in person unless it says it is online (no allowance is
  named: the page does not read the course's certificate rule), "Go to this
  one" on each the swap would write now (the only primary button), and on a
  session held online for everybody its own line that it counts as coming
  online; with none that has room (all full, all over, or none), "No other
  session this week has room." in their place, and the page goes on. In a
  week they go to another group's session (their own swap, or a visit staff
  arranged) that part is left out altogether while the swap would take none:
  the week's card carries the way back (a visit to a session not happening may
  be replaced, so there it is drawn). Then the
  named place for where they stand against their allowance (`STANDING` in
  `MissForm.tsx`, empty: its line is the certificate pieces'), then "Join
  online" (secondary, with its line that it is for when they are ill or
  cannot travel), which writes their word on the session they are due at
  that week (the host's in a week they go to another group's), then "Miss
  this week" (secondary, last): today's "Can't make it", which sends the
  session and the press and nothing else. Last, a quiet link to move for
  good where the course offers it. A week already over, opened by its
  address with nothing offered and nothing said (`nothingForTheWeek`), goes to
  the course's home. Whether each of the week's other sessions
  is held online for everybody is worked out on the server
  (`heldOnline` on each session of `fourChoices.swap.sessions`,
  `sessionHeldOnline`, the rule joining online asks).
- On an intake's course somebody taking part is handed a session's meeting
  link (the overview's `group.meetingUrl`, `calendar.nextSession.meetingUrl`
  and `visits[].meetingUrl`) only for a session held online for everybody, or
  one they have said they are joining online; the answer carries it to
  nobody else, so no card offers the link before the page. A word taken back
  on the card has the overview read again (`OverviewRefresh`, provided by Home
  and the course page), so the link goes at once. Staff, a
  facilitator of the run and a combined form's course are as before.
- After an absence (only when the answer says so: the register is finished
  and does not say they came) the answer's card comes first with the week's
  sessions still to come, then next week's card, whose "Can't make it" reads
  that week's answer on the press (`weekChoices`, through the page's writes).
- `/learn/[runId]/sessions`, Your sessions, lists each week they were or are
  due at a session from their own line (`yourSessionsFor`, `linesOf`): in
  person, online, missed, didn't happen, or tonight, tomorrow, to come, with
  "Can't make it" on the next week and "Can't make a later week?" for the
  rest. The course's menu section links it on an intake's course only (the
  `yourSessions` flag on `GET /api/courses/me`'s rows).
- Nothing on these pages counts a person against what a certificate needs:
  where they stand against it is a named place left empty in the code, for
  its own change (`tests/course-four-choices-pages.test.mjs`).
- Somebody asked to accept their group who has not (`acceptGroupFirst` on
  the card's answers) is offered none of the four choices and none of the
  requests: the card and each page say "Accept your group first.", the
  routes' own sentence.
- The card chooses by the course's kind (`onIntake`), never by whether the
  four choices came back, and a page and the card it draws go by ONE read of
  that kind (`readCourseKind`, handed from `intakePageData` to
  `nextSessionAnswersFor`). After the course's last session, or when the four
  choices cannot be read, a participant on an intake's course is offered
  nothing to press rather than a request nobody there would decide.
- When the per-course terms cannot be read, the combined forms are read
  alone (`runNamingIfKnown`, through `readCourse`): a run one of them names is
  answered what its card's own readers answer, so a combined form's card and
  its pages (Go to another session this week and Change group for good
  included) are drawn as they are with every read working. When the kind
  cannot be known (the combined forms were read and none names the run, or
  they could not be read either), the card and those two pages draw one
  sentence in place of their choices, "We couldn’t check your course just
  now. Try again in a moment." (`COURSE_NOT_CHECKED`, the card's
  `courseNotChecked`), with nothing to press, and so does the page "Can't
  make it" opens; Your sessions sends them to the course's home. See it as, with its own read of
  the terms failed and no combined form naming the run, offers nothing to
  press.
- Each press reads the course's kind ONCE, before its transaction
  (`readCourse`, `readCourseOfGroup` or `readCourseKindOfGroup`, which never
  throw), and nothing reads a term inside a transaction: "Can't make it",
  joining online, asking to be excused, asking for another session, asking
  to move for good (and the move's page) and going to another session this
  week. On a combined form's course
  each is answered, stores and emails exactly as with every read working,
  with the per-course terms unread too, the requests keeping the programme's
  ids read from the combined forms alone. When the kind cannot be known,
  each is refused before anything is written, stamped, counted or emailed
  (what is read first is the group or the run and the terms, and, when the
  group could not be read a moment before, the press's usual reads of the
  group, the run and the seat): 500 and that same sentence. On an intake's
  course the request to be excused is refused 409 at every group's address of
  the person's (the group they are in now, the host of a week they swapped
  into, a group they were in before a move), so no reason to be excused is
  ever stored on a course that may not offer the request. That holds for a press the card does not offer too (a crafted
  one), for a press whose own read of its group failed a moment before, and
  for "Can't make it" and the swap as for the others.
- A week held online shows no room anywhere a session of it is drawn
  (`roomOf`). Your sessions keeps the weeks spent in a group archived since,
  with how they counted. "No other session this week has room." is said
  where the week's other sessions would be, only when every one is full or
  over, or there is none. The card after an absence is
  drawn in the course's last week too; on Home, "No more sessions are
  planned for your group." sits above it on an intake's course.
- After saying they will miss a week, the card says today's line that the
  register records them as excused, and names nobody as told. The
  cant-make-it route's `emailed`, present only when the press had the
  group's facilitators to email, says whether every one of those emails went.
- Each person's own counter of changes to their sessions on a run
  (`courseNudges`, `emailrate__visitperson__<run>__<uid>`) goes with their
  account (with their places, in one batch) and with the run's destroy (by
  the start of its key, this run's alone).
- Not built: moving to another group for good keeps today's change-group
  request and its words, and no browser journey opens these pages yet.
- A combined form's card, its request pages and Autumn 2026 are unchanged;
  Miss this week and Your sessions send its people back to the course's home.

## A member asks to go to another group's session for a week

The person asks; an admin decides. Only admins decide these for now, through
the gate requests to be excused use, and every sentence the person reads says
"An admin decides." A programme's lead sees and decides none.

**The record.** One `courseRequests` document of kind `visit`, read only by
its own normaliser (`normalizeVisitRequest`, `src/lib/firestore/courseMemberRequests.ts`),
which answers null for every other kind, as the other kinds' answer null for
it. `groupId` and `sessionKey` are the person's own group's for that week;
`change` holds the week, the host group, the host's session key and the
host's session as offered (so the request's page can say it has moved since),
and the replies sent without deciding. The shared base (who, the run, status,
Take it, the decision, replies, `dismissedAt`, `adminsToldOn`, history) is
`MemberRequestBase`, so a later kind adds its own `kind`, its own `change`
reader and its own normaliser, and changes no stored row of this one.

**What can be asked.** Only the week of the person's next session with their
own group, still to come, and only somebody the staff visit could arrange a
visit for (an active learner's told place, a run with more than one live group
that is not an incubator, nobody who facilitates a live group of it). Nothing
while a visit stands that week, a request to be excused about that session
waits, or a request of this kind waits ("One request at a time"). The sessions
offered and the places left are the staff visit's own (`memberSessionChoices`
over `hostSessionRefusal` and `placesLeftInWeek`), in the order they start,
full ones shown and not choosable. The ask route re-reads all of it in its
transaction, and also asks the staff visit's plan, so a request never asks for
what its approval would refuse at that moment.

**Where it stands** is worked out at read time, never stored
(`visitRequestStandingOf`, `src/lib/courses/visitRequest/standing.ts`): a
stored `waiting` request CLOSES BY ITSELF once the earlier of the two sessions
that week starts (the visit's own cancel deadline), and is GONE once the person
no longer holds that place that week (taken off the run, left, or moved for
good from that week or before). Neither is written, emailed or listed for
staff; a closed one is a row "Not decided before Tue 17 Nov, 6pm" on the
person's own list, a gone one is on no list. While the host's session is
called off or marked as not held, the person's card says it can't go ahead and
offers Withdraw. Every reader hands the rule the same facts, the host's
register of that week among them (`hostRegisterIdOf`, `notHeldIn`), so the
card, the routes and the staff pages always agree.

A request that closes by itself or goes with the place keeps its stored
`waiting` until the run is destroyed or the account deleted, and the admins'
Requests page and Home read every stored `waiting` request (500 at most) to
work out where each stands. They accumulate slowly; a later tidy can mark
them, should a term ever come near that.

A programme's lead arranging a visit for a week a member's request still
waits about is told only "Week 2 for Daniel is with the admins at the
moment. Ask an admin to arrange this visit."; an admin is told to decide the
request first.

**Approving** calls `arrangeVisit` with the request's decision as a hook in
the same transaction (`approves`): the request is read again there, and the
visit and the decision are written together or not at all. The visit written
is the staff visit's own, with the approver as `arrangedByUid` and no reason in
the history rows; the count on the button and the over-the-limit warning are
checked at the press, and staff's email limits apply. Staff arranging a visit
themselves for a week the person's own request waits about are told to decide
that request first.

**"I'd join online".** A tick on the form, off unless ticked, stored on the
request as `change.online` (only a strict `true` is the tick; a request stored
before it reads as not ticked). The admin deciding it reads "<first name> would join
online." under "Asks for"; the member is told nothing new. Approving a ticked
request puts the person's word on the HOST'S register for that week's session
in the same transaction as the decision and the visit, by the one writer of
that word (`sayingOnlineOn`, `src/lib/courses/joiningOnline/seat.ts`, which
the person's own press of "I'm joining online" also uses), with its
`onlineEmailed` stamp, so the email that press sends the facilitators never
also goes: the host's facilitators' email about the visit carries the approved
lines instead ("<first name> will join online." and where the link goes, by whether
the session has one; never the link). Approving is refused, on the request's
page and at the press, while the host's register cannot take the word (already
finished, the person's line already filled in, or full), in a sentence the
visit already says; a session held online for everybody takes no word and its
email has no such line. A staff-arranged visit has no tick and is unchanged.
The host's group page lists every visitor with a visit standing to the group
in the box at the top, each under the weeks they visit alone (`boxPeopleOf`),
whatever week the page's next session is, so the field and the button the
email names are there.

**The word goes with the visit.** Every way a visit ends takes the person's
word off the host's register for that session while it is not finished, with
its two stamps (that its email went, and that they set the line), by one rule
(`onlineWordGone`, `src/lib/courses/joiningOnline/gone.ts`): their own cancel
and staff's, the host's session called off, being taken off the run, leaving
it, and a placement made by an appointment (`onlineWordsGoWithVisitsIn`). An
approved excusal takes it off the session it excuses: excused wins. No single
place writes every end of a visit (the allocation board taking somebody out of
their group also drops their visits), so "Change a session" also counts and
names a word only from the session's own rows, and never beside an excused
line (`saidFacts` handed the register's rows): a word left behind by any path is
never counted. So if they
are due at that session again and say it again, its facilitators are told
again. That cannot email in a loop: between two such emails an admin or the
programme's lead has to make them due at the session again, which is itself
held to the visit's limits and tells the same facilitators; taking the word
back and saying it again, which the person can do alone, keeps the stamp and
sends nothing.

**"Why:" under each session offered.** Read from the times the person gave
on the application form that names the run, back to them alone, by
`whyOfferedFor` (`src/lib/applications/handover/whyOffered.ts`): their own
application as they last sent it, through the one reading of a painted week
(`paintedWeekOf`), with the part of the week said as the freed-place email
says it (`freeOnInTheirWeek`). It returns finished sentences only, never the
week. "Why: you said you're free Wednesday evenings" for a session with a
place in their times; "Why: not a time you gave, but there's room" for one
with a place outside them; NO LINE with no application on that form (somebody
who applied to the run itself), nothing painted, a full session, or a session
in their times whose part of the day their week does not say (somebody who
marked little time). In a view-as session it is not read. It changes neither
the order of the list nor what can be chosen. The staff page for arranging a
visit has no such line: it lists the sessions on offer, and staff read a
person's week wherever they may read that person's application (its review
page, and the screens that ask the one gated read, `personWeekFor`: a
person's page and the person's panel on People in groups; see "A person's
page, for the team").

**What the person sees.** On the card (Home and the programme page): "Go to
another session this week" for the week offered; while it waits, the request
first with "Withdraw the request", "Can't make it" and "I'm joining online"
kept beside it (a member can always say something about their own session;
asking to be excused from that week is refused with "You already have a
request waiting. Withdraw it to send another." until it is withdrawn or
decided); once withdrawn, "You withdrew your request to go to Group I.",
worked out on the server from the request, until that week's session ends; a decline at the top
with "Dismiss" until dismissed or that week's session has passed; and, once
approved, the visiting card with "Approved by Zach, Tue 10 Nov, 1:40pm" and
the reply. "Your requests" lists these with their requests to be excused, one
list, newest first. The form is at `/learn/[runId]/another-session` and says
for itself when nothing can be asked.

## A member asks to change group for good

The person asks from their programme page ("Change group for good", with the
card's buttons, and a line at the foot of the one-week form); an admin
decides. On a combined form's run only admins decide, and a programme's lead
sees nothing of these: no row, no page, no count, and every sentence the
person reads says "An admin decides." On a run an intake of a per-course term
names, that intake's lead decides too, while they stand as one, exactly as an
admin does: the row on the Requests page, its count on their Home, the
intake's head and its home's "Needs you", the request's page, and approving,
declining, replying and taking it. The lead of another course, a track lead,
a reviewer and a facilitator decide none. One function says who decides
(`decidesMoveRequestsOn`, `src/lib/courses/moveRequest/decider.ts`), and every
gate asks it; the person's sentence about who decides comes from one function
too (`whoDecidesWords`). Nobody is emailed anything new: the lead is not told
of a new request, and each press of theirs emails what an admin's would. The
form is at `/learn/[runId]/change-group`.

**The record.** One `courseRequests` document of kind `move`, read only by its
own normaliser (`normalizeMoveRequest`, `src/lib/firestore/courseMemberRequests.ts`),
on the shared base the one-week request uses. `groupId` is the group they are
in when they ask; `sessionKey` and `weekId` are empty; `change` holds the
group they ask for, the week the move was made from once approved
(`fromWeek`), and the place's record of groups by week as it read when they
asked (`recordAsked`). Their reason ("Why (needed)", one line, no link) is
kept on the request alone and read only by whoever decides it, on the
request's page: never in a row, a count, an email, a group's history or a log
line. It goes with the account and with the run like every request.

**What can be asked.** Only somebody the staff move could move (an active
learner's told place in a group that still meets, a run that takes a move
with more than one live group and no incubator, nobody who facilitates a live
group of it), with a session of their own still to come to move from, and
nothing else of theirs waiting: one request at a time across this kind and a
request to go to another session (`src/lib/courses/requests/oneAtATime.ts`,
asked by both kinds' asks and both ways in). Requests to be excused keep
their own rules. "Groups with a place" is the staff move's own count (its
capacity less its people now), full ones left out, each with the one-week
form's "Why:" line from the times the person gave (`whyOfferedFor`, by the
group's usual weekly slot), never read in a view-as session. On a run an
intake names, a full group is offered too, as the placing board counts it
(the people who hold a place in it, against the group's size), with
the pill "Full" and "Tick it and we’ll ask" under its line, and the list is
called "Move to"; its places left are the board's too. The week is never asked:
the staff move's rule decides it at the approval, and the request's page shows
what it gives now, or its refusal.

**Where it stands** is worked out at read time, never stored
(`moveRequestStandingOf`, `src/lib/courses/moveRequest/standing.ts`, handed
the run, its groups and the place by every reader): a stored `waiting`
request is GONE in every state in which no move could ever approve it: the
run takes no move; the person no longer holds a place the staff move would
move (taken off, left, a seat Publish has not told, or they now facilitate a
group of the run); they have been moved since they asked (a staff move, a
move on the allocation board, its own approval); or the group they asked
from or for no longer meets. Nothing is written and nobody is emailed; it is
on no list and in no count, and its page says why. A staff move of somebody
whose request waits is therefore never refused: the request goes with the
move. A request whose person has no session left to move from stays waiting
(the week rule refuses it at the approval): an admin declines it, and the
person can withdraw it from their programme page, where it is drawn on its own
when no session card is left to carry it.

**Approving** calls `saveMove` with the request's decision as a hook in the
same transaction (`approves`): the request is read again inside the move's
own transaction after every other check, and the move and the decision (with
`fromWeek`) are written together or not at all. Everything the staff move
refuses is refused in its own sentence (a full group, the week rule, the
limits on a move's emails, a week or a count that changed since the page).
On a run an intake names a full group is never refused: the approval meets
the placing board's size warning, as a staff move does, and goes on a yes.
The rows on both groups' history are the staff move's own with no reason.

**What the person sees** (the programme page only, never Home): while it
waits, the request on the card with "Withdraw the request"; a decline at the
top with "Dismiss", until dismissed or a week after the decision (there is no
session for it to pass); once approved, "You're in Group I from week 3. Your
work, its feedback and your attendance came with you." with who approved it,
while they are still in that group, until their first session with it starts
and never longer than a week. "Your requests" lists these with the other kinds, one list.

## A programme's lead on the run their programme names

Each programme's lead does, for their own programme, what an admin does from
the allocation board on, except Publish: they place its people and staff its
groups, and an admin publishes them (Publish emails everybody, so it stays
with admins). Everything is reached from the programme's own page, which
they already open; nothing under `/admin/courses` is needed.

### What the lead does, and where

- **Groups tab, People in groups**: the run's allocation board, the same
  board and routes an admin's mount uses. Place, move and remove people.
  Publish's own page ("What Publish sends…" for the lead) shows the lead
  everything it shows an admin, who a press emails by name, the emails and
  the readiness check, with "Only an admin publishes. Ask an admin when the
  groups are ready." in place of "Send a test to me" and Publish, and the
  two routes refuse the lead with the same sentence. The Overview's "Get
  ready for week 1" and the board's lines say an admin publishes, never
  that the lead should.
- **People in groups, shown as Columns or Rings**: "Show as" in the
  toolbar, kept in the address alone (`?show=rings`; anything else is
  Columns), and carried on by the tab's row of views and Publish's way back.
  Rings is the same board, panel, moves and Publish, each group drawn as a
  ring, for the lead as for an admin. Its marks about anybody's time come
  only from the panel's read below, made at once on Rings: the lead is drawn
  them for the people whose application the lead may read, and nothing for
  anybody else; Pangram's flag and the legend's Claude and Pangram are an
  admin's. "Suggest groups", on Columns and on Rings, opens Circles'
  arranging in place of the board: for an admin as it was, and for the
  programme's lead read through the lead's own route, worked out only from
  the rows the board serves them and the weeks they may read, with nothing
  of Claude or Pangram; asking Claude stays an admin's.
- **People in groups, Select several**: on Columns, before the groups go
  out (`allocationPublishedAt` unset), for the lead and admins. A box on
  every card, a bar naming who is chosen ("3 selected: Daniel, Raj and
  Tom") with "Move to…", "Clear" and "Done", and "Move to…" listing To place
  and each group with its room. The move goes to the allocate route with
  `together: true`: one transaction of at most 100 people (the route's own
  transaction size) that re-reads the run, each row, each seat and each
  group, and moves everybody or nobody. A refusal is a 409 naming the first
  who stopped it (`stopped`), said on the board in one sentence; a full
  group's count of who wanted it counts only the people the caller may
  place, so a person whose row is not served to the caller is answered as
  a uid with no accepted row, in every field. Without
  `together` the route moves whoever fits, as it always has. Select several
  is on Columns alone: Rings keeps its own moves.
  `tests/course-board-move-together.test.mjs` runs it.
- **People in groups, a person's panel**: every name on the board (a card,
  somebody invited, a facilitator in a column's head, a name in "Gave their
  place back") opens a panel beside the board, which then scrolls sideways
  inside itself; on a narrow screen it is a sheet over the page, which is
  dimmed behind it. Closing it gives the focus back to the name that opened
  it, or to the person's name where it is now, or to the board. Its one
  read is `GET .../programmes/[programmeId]/panel` (`loadBoardPanel` in
  `src/lib/applications/handover/boardPanel.ts`), made only once a panel is
  first opened and again when a group or its time changes, behind the Groups
  tab's own gate (an admin and the programme's lead; a reviewer is told the
  groups are the lead's). It answers everybody on the board at once: every
  People row for this reader and everybody who facilitates one of the run's
  groups. It reads what the board's People read already reads (the form, its
  sent applications and decisions, the run, its groups and seats), the
  form's question sets once where the form asks about facilitating, and for
  an admin alone Claude's and Pangram's stored reads (one `getAll` per
  hundred people with an application); for a programme of 26 that is the
  same reads as the People tab plus one question-set read, and for an admin
  one `getAll` more. When each person is free goes through the one gated
  read, once per person (`boardWeeksFor` beside `personWeekFor` in
  `src/lib/applications/people/week.ts`): a person the reader may not read
  the application of is answered with nothing but that, and the panel says
  "Only admins see when Sofia is free." and nothing of where or whether they
  applied; an admin is told nothing about the week of somebody with no
  application on the form at all. The panel draws the person's page's chart
  (pressable bars where they can be moved), each group's line ("All 2 hours
  in their time", "Move here", "Move here (can’t make it)", "In this
  group"), "Placing" for somebody to place, "Offered to facilitate." or
  "Didn’t offer to facilitate." where the reader may read the application,
  and for an admin alone "Claude and Pangram" marked "Only admins see this".
  Under the week, "Admins and AGI Strategy’s lead see this. Facilitators
  never do."; an admin looking at somebody whose application the programme's
  lead may not read (the person neither ranked the programme nor accepted
  its invitation, `programmeLeadReadsWeek`) is told "Only admins see this."
  instead, and the lead is never sent which.
  A facilitator who holds a place is told why they can't be moved, with
  "Stop facilitating Group C"; somebody invited, that they can't be placed
  until they accept; somebody who gave their place back, their reason and
  their page. Every move is the card's own (the allocate route with every
  refusal it has, and the mid-term question once the groups have gone out);
  "Take off the run…" opens the take-off sheet; "Stop facilitating" reads
  the group's facilitators as they are now, asks in the browser, and sends
  that list without them to the facilitators route, which emails nobody. The panel
  sends nothing of its own and stores nothing. With no panel open the board
  is as it was. A card's menu leaves out the group the card is in, and a
  failed load says "The groups couldn’t be loaded. Check your connection."
  (or, for a refusal or a run that is gone, the route's own reason in a
  sentence), never a raw word.
- **Groups tab, Times**: the times picture.
- **Groups tab, Facilitators**: who facilitates each group, the people who
  said on the form they would like to facilitate the programme, and asking
  them (see "Asking people to facilitate" below). Each group can still be
  changed by hand: the list to pick from is names only, a change emails
  nobody, and somebody added after groups have gone out is told by the next
  press of Publish.
- **Overview tab**: the run's week, attendance by week across the
  programme, one row per group for a chosen week, each group's session this
  week and its register, what needs attention and how many are taking part
  (see "The lead's Overview and Attendance" and "The Overview, by week"
  below). Applications to read comes first while the form takes or decides
  applications, and a Requests card follows Needs attention while requests
  about the programme's people wait (docs/applications.md, "A programme's
  Overview, where every way in lands").
- **Attendance tab**: every register of the run as one grid, By person or
  By week, read only, with Download CSV. Marking stays with the group's
  facilitators and admins. Under the grid, the notes each group's
  facilitators share (see "A facilitator's week" below), read only. The
  register's own notes, on a person or on a session, are not sent to the
  lead: the register's GET leaves them out for a caller it admits only as
  the lead, and keeps the marks.
- **People tab**: everyone who holds a place on the programme or gave it
  back, with filters and their counts (Everyone, Coming, Haven't said, Not
  said when they're free, Gave their place back, Invited), a search over
  names and degrees, and per person their group, whether they have said they
  are coming and on which day, when they are free as fit marks against the
  run's groups, and where the place stands (with the reason and the day for
  a place given back, "Left the programme" with the day for somebody who
  left the run by themselves, and "Taken off the programme" with the day for
  somebody staff took off it, as the Course run panel and their own page say
  it). Read only, from `src/lib/applications/people/`. Who holds a
  place is the hand-over's own test, so the tab's number is the times
  picture's and Publish's people; "said they are coming" is one reading
  (`comingReplyOf`) that a facilitator's Home asks too. A row is somebody
  whose application the viewer may open, so the lead meets an invitation to
  somebody who did not rank the programme only once they accept. No email
  address, access requirement, answer or leaver's reason is on it.
  Each name opens the person's page (see "A person's page, for the team,
  and a facilitator's cut of it").
- **Applications tab, Offer freed places** (see the next section).
- Everything else a run's track lead may do on the run, through the same
  routes: the run's own applications queue, putting somebody back on the
  run, copying weeks, a note on a material, the retrospective, a group's
  week and the run's email. Their doors under `/learn` stay
  the cohort's; the programme's page is the lead's.

### What stays an admin's

Naming the run and the hand-over (the Settings tab's Course run panel),
Publish and its test, changing a row on the run's own applications page,
and correcting a finished register. Groups are added on the Times view and their day, time,
room, campus and link changed on each group's page, by the lead and admins
alike (see "The older course editor, while it is retired").

### How it is decided

The lead's power is worked out from the form each time it is used: the
programme whose `runId` names the run, that programme's `leadUid`, and that
account still meeting the bar a lead is appointed behind (an admin or
SU-recognised committee). Nothing is copied onto the run: the run's
`trackLeadUids` stay who an admin named. So a lead who is replaced, whose
account changes, or whose programme stops naming the run has none of it at
the next request, and the new lead has it at once. A lead of one programme
is nobody on another programme's run, and a programme's reviewers gain
nothing. Nothing is deployed for any of this: no rule and no index changes.

### The lead's Overview and Attendance

Both tabs, and the line under the programme's name once the run is under
way ("Running · week 3 of 6", how many are taking part in how many groups,
the day of the last sessions), are worked out on the server from the run's
own records, once, by `src/lib/courses/programmeAttendance.ts`, so every
number agrees between them and the CSV.

The Attendance tab's CSV route still serves an intake of a per-course term
as it serves a programme on a combined form: it reads the term through
`loadHubProgrammeRun`, and everything after it is the intake's run's. No page
of an intake offers it. An intake's Sessions tab (below) has no CSV download,
on purpose: the file's "Came" and "Of" follow the Attendance tab's counting,
which can differ from the Sessions tab's for a one-week visit or a register
not finished. A combined form's Attendance tab keeps its own. The register
reminder's route serves an intake too; its button is on the Overview, which
does not open for an intake.

AN INTAKE HAS A SESSIONS TAB IN ATTENDANCE'S PLACE
(`(tabs)/sessions/page.tsx`, worked out by `src/lib/courses/sessionsTab/`):
every session of the intake's run by group and week (By session) and every
participant's weeks (By person, `?view=person`), each cell and each week's
word opening that session's register on the group's register page. It is
counted by the one rule of who is due where (`src/lib/courses/dueAt/`):
`peopleDueAt` for who is due, `weekLineOf` for a person's week and whether
they came, so a register not finished counts nothing yet and a person counts
once a week, at the session they were due at, wherever it was. That is not
the Attendance tab's counting (above), which a combined form keeps. Who is
counted is who the register lists for the reader, and a group's head says
when somebody placed in it is not on the register yet because they have not
been told their group; "Nobody here yet." is said only of a group nobody is
placed in. A week a person spent in a group archived since is read from that
group's finished registers of sessions held, as their person page and who
finished read it (`countsFromArchivedGroup`), so it counts. A session that
ended with no finished register is "Not finished" only when a register is
owed for it (`registerOwed`): one that passed while its group was archived
reads "Not held", as the Overview says it. The Attendance tab's
address forwards an intake's lead and admins to Sessions after the gate, and
Sessions draws under it what the Attendance tab drew there for an intake: the
written answers card and the week card (linking to the page of one question
and to the lead's view of a group's week), the notes a group's facilitators
share, whose line names the intake's lead (`readRunLead`), and the notes a
group shares on its week pages. On a combined form the Sessions address
forwards to Attendance, and its bar has no Sessions.

- **Who is a row** follows the register: the lead sees the people Publish
  has told; an admin sees everybody placed. Somebody who left (withdrawn,
  or taken off the run) stays listed with the marks they had, only in the
  group whose register marked them; somebody who left before any register
  marked them is nobody's row.
- **"Came"** counts present, late and left early; excused and absent count
  in "of". On the Attendance tab a mark saved on a register not finished
  yet counts, drawn with a ring; the Overview counts finished registers only
  (see "The Overview, by week"). A session the register says did not happen
  counts for nobody.
- **Download CSV** is logged in the export log before the file is handed
  over, and refused when the log cannot be written. It holds group, name,
  each week's mark in words, "Came" and "Of", and when somebody left: never
  an address or a note.
- **Needs attention** lists what the records say, and each item goes with
  its record: somebody absent at two sessions in a row without saying, a
  week not published that a group has reached, a register not finished
  once its session has ended (with the reminder's and the task's times from
  Course settings and their jobs' switches), and somebody who left, with
  what they said (to the lead only for a place the form gave; the reason of
  somebody who enrolled themselves is an admin's alone). Once the
  run's last session is over it chases nobody's absences, and the
  Attendance grid draws no "in a row": there is no session left to miss.
- **Updates** shows the two newest updates on the run, each with the line the
  Messages tab gives it (who wrote it, who it was to, the day, what its email
  did), and "Write an update". Both lead to the Messages tab.
- **Remind** emails the register reminder to that group's facilitators
  only, after a confirm with the count, and claims the reminder job's own
  marker for each, so a facilitator hears about one register once, whether
  the press or the job comes first. It works while the job is switched off:
  the press is a person's decision. A facilitator who has turned off their
  "Tasks and worksheets" emails is not offered.

### The Overview, by week

Two cards under the week card, worked out on the server by
`buildProgrammeOverview` through `src/lib/courses/overviewByWeek.ts`. Who may
open them is the tab's gate (`loadProgrammeRun`): an admin, and the
programme's own lead; a reviewer is told the tab is theirs, and anybody with
no role on the programme, a lead of another programme included, is shown
"there is no programme here". Before any group has met the tab is still "Get
ready for week 1", and neither card is drawn.

- **Attendance by week**: a row per week of the run, counted from FINISHED
  registers only, through the Attendance tab's own rows (`listGroups`), so a
  mark is read off the register of the group the person was in that week
  (`groupForWeek`) and somebody moved between groups counts once, in that
  week's own group. Each row draws in the room, online, excused and absent
  as a bar and in words, then "52 of 54 came" once every group that holds a
  dated session that week has a finished register, "2 of 11 groups have met
  so far" until then (with "1 register not finished yet" for a group that
  met whose register is not counted), or "Not met yet". A WHOLE WEEK'S
  "came" and "of" are the Attendance tab's own weekly total
  (`buildRunAttendance`), whatever that total counts, so the two can never
  differ once every register of the week is finished; only the split of
  excused and absent inside it is counted here. A week no live group held
  that the tab's total still counts reads that total, never "No group meets
  in week N". A session that didn't happen, or was cancelled, is no session.
  A held session with no date and no finished register has no day to meet
  on: the week neither waits for it nor counts it, and its group's row says
  "No date yet". A mark saved on a register not finished counts here for
  nobody, so for a week still in progress these figures can differ from the
  Attendance tab's, which counts it "so far". Under the rows: "Late and left
  early count as came." Each week's name opens the Attendance tab, which the
  card's line says.
- **Groups in week N**: one row per group that still meets, in every tab's
  order, for the week in the address (`?week=3`, chosen with the card's
  Week picker, a plain form), else the programme's week now: its
  facilitators, that week's session (day and time, "moved" when the week was
  moved on its own, "online this week", "room to be confirmed" when no room
  is set, by `weekOpenPlace`, the answer "Week N is open" uses), readings
  done and coursework done, and who came the week before and that week, from
  the group's own finished register ("Tonight", "Tomorrow", "Not finished",
  "No register yet", "No date yet" or "Not held" otherwise), the group's
  facilitators apart as its own page sets them apart, one holding a place in
  the group included, so every number on a row is out of the same people;
  the week's figure above counts that place, as the tab's total does.
  Readings and coursework are the
  group's page's own numbers for that week: its view of the week
  (`groupWeekWorkView`) over the people its page lists, the readings bar's
  done and "N of M have done week N". A week not published says "Not
  published yet"; a week not written as blocks, or an incubator's group,
  "Not tracked", as its page draws no card. Each row opens the group's page
  on that week. On a phone the table gives way to a list of the same rows.

**Reads.** The week's work is read once for every group
(`readGroupsWeek` in `src/lib/courses/groupWeekWork/load.ts`), never while
"Get ready for week 1" takes the tab's place: the run's groups and places
are the ones the tab read already, then its stored weeks (one equality),
each group's copy of the week (two reads a group), the week's answers and
ticks once (two equalities, projected, `readWeekRows`) split by copy of the
week, and each person's pack records by id. For 11 groups and 54 people
that is about 22 reads of the week's copies, the run's stored weeks (up to
one a person a week: about 330 late in a 6-week term) and the week's
answers and ticks (about 54 times the week's readings, answers and boxes:
some 200 to 400), so roughly 550 to 750 documents a view beyond what the
tab read before. Everything else comes from the records the tab already
read. No index, rule or stored field is added, and nothing on these cards
writes or emails anything.

## Searching for a person or a group

"Search people and groups" sits at the top of the app's sidebar, and in the
phone's menu, for the people who run things. "/" anywhere opens it, except
while somebody is typing in a field or an editor, with a modifier held, or
over another dialog. It finds people and groups, and for an admin and a
programme's lead programmes too; their box reads "Search people, groups and
programmes" (`GET /api/search` answers `programmes: true` for them), and
everybody else's keeps today's words, so a facilitator who leads nothing is
never promised programmes.

### Who may, and what each finds

Worked out on the server, on every query, by `src/lib/search/load.ts`, from
the lists each reader can already open, through those lists' own gates:

| Reader | People, from | Groups, from | Each result opens |
| --- | --- | --- | --- |
| An admin | every account, by the full name the Members page shows | every live group of every run that is not being destroyed | the person's page under Members; the group's page under the programme that names its run, or the group's own page when no programme names it |
| A programme's lead | the People tab's rows of each programme they lead (`readProgrammePeople`, after the tab's own gate and the admissions tree's page gate), by the tab's names | the live groups of the run each of those programmes names | the People tab opened on the person's row (`?person=`: under the filter that holds the row, Invited for somebody invited, with the search set to their name and enough pages to reach it, `openedOn`); the group's page under the programme |
| A group's facilitator | the people their group's page lists (`listGroups` over `readRunRecords`, as `loadFacilitatorGroup` reads them), by the page's names | the live groups that name them, held to the facilitator's bar | the group's page, for both |

Programmes, drawn first and only when one matched, at most four: for an
admin every programme on every form, for a lead the ones they lead, by the
Programmes list's own rule (`programmesOpenedOn`); a reviewer, a run's track
lead and a facilitator find none. Each reads "AGI Strategy", then
"Fellowship · Autumn 2026 · Lead: Maya Rao" ("Lead: you" for the reader's
own), with where it is beside it in the Programmes page's words (Not open
yet, Taking applications, Deciding, Starting, Running, and Finished or
Closed), and opens its Overview. It matches on the programme's names and its
term's. They come in their term's order: a term its form says is over
(cancelled or archived) after every other, the newest form first within
each, then how well they matched and their name, so older terms never crowd
out the one being run; when more matched than the four shown, "More
programmes match. Type more of the name." follows, as for people and groups.

Somebody who is both a lead and a facilitator finds each person once, by the
People tab. Anybody else (a reviewer, the committee, a member, a waiting or
refused account, somebody signed out) is drawn no box, and the route answers
them one 403 with one sentence, whatever they send.

A lead or a facilitator is never answered from a query over `users`. An
admin's search reads the three name fields of each account (`select`), never
an address.

### What a result says

A name as the reader is already shown it, one line saying what it is ("AGI
Strategy · Group C", or for a group its programme, its run and its weekly
time), and the page. Never an email address, a role or a status. Matching is
on the name shown, folded for case and accents; a word of one or two letters
has to start a word of the name; a group also matches on its programme and
run. Nothing is matched on an address. The same answer comes back for a name
nobody holds and for a name the reader may not see, after the same reads:
the reader's whole list is read whatever was typed.

At most six people and four groups, with a line when more matched.

### Limits, and what is kept

- Fewer than two letters asks nothing; more than 80 characters is refused.
- The box asks after a pause in typing (350 milliseconds) or on Enter, never
  on every key, and never twice for the same words: Enter while they are on
  their way, or once they are answered, does not ask again.
- Thirty requests a minute and three hundred an hour per account, and per
  address for somebody signed out, by the site's own throttles
  (`src/lib/rateLimit.ts`), checked before anything works out who the caller
  is, so a refused caller cannot spend reads without limit either. Kept in
  the server's memory, so nothing is written to count them; over it, a 429
  with `Retry-After`. The menu's one question has a count of its own.
- The words typed travel in a POST body, never in an address a request log
  keeps. Nothing about a query (the words, what was found, that it was asked)
  is written or logged anywhere, and no index of people is built or stored.

### What one query reads

- An admin: every account (three fields each), every group, each group's run
  by address, every application form, and for the six people at most in the
  answer, their places on courses (one `in`).
- Programmes, for an admin or a lead: nothing more to find them (the forms
  are already read), and for the four at most in the answer, past decision
  day and on a form not cancelled or archived, their runs in one `getAll`,
  for the chip; an admin's world already holds every live group's run, so
  only the runs it lacks are read. None when no programme matched.
- A lead: every form, then per form whose decisions have gone out its sent
  applications and decisions once, however many of its programmes they lead,
  and per programme the run, its groups and its places, each once (the People
  tab's own reader is handed the form's read). One programme: forms + A + D +
  1 + g + e; two on one form: forms + A + D + 2 + g1 + g2 + e1 + e2.
- A facilitator: the groups that name them (one `array-contains`), then per
  run those groups are on, the run's records as the group page reads them
  (the run, its groups, places and registers, the register switches, and the
  accounts of its people and facilitators by address), and every form for the
  programme's name.

Every read is an equality, an `in` or an `array-contains` on one field, or a
whole collection, so nothing needs a declared index. Nothing is written.

### Deploy

Nothing: no rule, no index and no setting changes.

## Asking people to facilitate

The Facilitators view and the page that asks somebody to facilitate ("Ask, then
train"). The programme's lead, or an admin, asks somebody who said on the
application form that they would like to facilitate; they get one email and
say yes or no on the site; training is a dated session with a room.

### Who can be asked

The Groups tab's Facilitators view lists everybody whose application said
yes to facilitating and chose this programme or "Either" (read from the
form's own facilitator questions, whatever they are called), with their
answers to those questions and nothing else of the application. The viewer's
own application is never listed. Asking opens once decision day has been
sent. Somebody holding a place on the programme can be asked: a facilitator
can be one of its fellows too, in the group they facilitate (the rule that
nobody facilitates a programme they take part in was lifted on 26 October
2026). Somebody invited to it and not yet answered is asked once they have
answered, and only an approved account can facilitate. Somebody taking part
in another programme can be asked.

### A facilitator who holds a place

A facilitator who holds a place on the run is one of its fellows: a
learner's row in a group, like everybody else's, beside their name on the
group's facilitators. They SIT IN THE GROUP THEY FACILITATE. So every
appointment, by an answer or by hand, asks where the person sits first
(`seatFor` in
`src/lib/courses/groupFacilitators.ts`):

- in that group already: nothing moves;
- in no group yet (handed over and never placed, or taken out of their
  group on People in groups): the appointment places them in that group, in
  the same transaction, as the board's own placement would, and the group's
  count of people moves with them. By hand, the saved sentence names them;
- in another group: nothing is saved. The board decides where people sit,
  so they are moved on People in groups first, or made a facilitator of
  their own group. Asking them for another group is refused before any
  email, with both groups named;
- a group with no room left for somebody it would place saves nothing;
  except on a run an intake of a per-course term names, where a group's
  places are no wall, as on its placing board: by hand, an admin or the
  intake's lead is asked the board's size warning instead when the
  appointment places somebody in a group that then goes over its size, and
  the same press with the yes goes through (`appointmentSizeWords`,
  `src/lib/courses/staffMove/size.ts`). The board counts the people who hold
  a place in a group, so naming a facilitator who holds no place in it, or
  one placed in it already, asks nothing; a track lead, who cannot read the
  board, is asked nothing;
- holding no place on the run: a facilitator's row, as before.

The person asked is never told where staff have placed them: a yes that
cannot be placed is answered with one sentence that names only the group
they were asked about. A yes from somebody holding a place who has not been
handed over yet waits until they have. A row on the run's list that the
application form wrote is placed only by an admin or the programme's lead,
so a track lead adding that person saves nothing. Taking a facilitator off a
group leaves their place where it is.

Everywhere else the hub treats them as both:

- **The board** places them in the group they facilitate and no other, and
  will not move them to another group while they facilitate theirs (the
  refusal's reason is `facilitates-another-group`): change who facilitates
  first, on the Facilitators view, then move them. Somebody made a
  facilitator before anybody placed them has a facilitator's row; the
  board's placement turns it into their learner's row, on the group's clock
  and counted. Their card says "Facilitates Group A", and warns when it sits
  anywhere else.
- **Publish** sends them both of its emails: "placed in a group", which
  names the group's other facilitators and never them (or leaves that line
  out when there is nobody else), and "You're facilitating", which counts
  the group's people as their roster shows them, themselves included. The
  button counts every email.
- **The register** lists them with the group's people. Whoever takes the
  register marks them, a co-facilitator or they themselves while they run
  the session; the lead reads it and marks nothing.
- **Who finished** lists and counts them like everybody in the group, and
  they are sent both certificates once those are built.
- **Their own coursework** is read and reviewed by the programme's lead and
  admins, and by nobody who facilitates, themselves included: one rule that
  every kind of answer asks (`facilitatesOnRun` and
  `readsFacilitatorsOwnWork` in `src/lib/courses/writtenAnswers/access.ts`).
  The lead gives feedback on a written answer from the Attendance tab's
  Feedback to write card. The summer's review queue and the group page's To
  review leave their exercise answers out for everybody else who
  facilitates, and the review route refuses everybody else's verdict.
- **Leaving and Remove**: while they facilitate a live group of the run,
  "Leave the programme" and "I can't make it" are refused with one sentence,
  their programme page says it where the way out would be, and Remove is
  refused too. The programme's lead or an admin takes them off the group's
  facilitators first (their place stays), and then they leave or are
  removed like anybody else.
- **The hub and Home**: the hub reads the facilitator role off the groups
  that name them as well as off their row, so their run carries both roles
  and Home is the facilitator's Home, with one line to their own week on
  the programme's page. Before Publish tells them their own place, their
  run reaches them as any facilitator's does, with no seat on it.
- **Writing to the group**: the group email and the group notice go to
  everybody in the group but whoever sends them, so a facilitator who holds
  a place is never sent their own message.
- **The week pages** open every published week to them, as to any
  facilitator (they run the sessions), and their own ticks and answers are
  recorded through their learner's row.
- **A run anyone can join**: they keep the session they run. Changing it is
  refused while they facilitate a live group of the run (changing stream
  within it is not); staff take them off the group's facilitators first.

### Asking

"Ask to facilitate…" picks the group and the day and time to answer by,
shows the email as it will read, and holds the ask until "Send a test to
me" has reached whoever is asking for that day and time (another day or time
asks for a new test). The ask emails that one person, from NAISI, replies to
ai-safety@uonsu.com, signed by the programme's lead. It names the group's
weekly time, its room (left out while it has none), its first session and
weeks on its own calendar, its size, the training (left out while none is
set) and the day and time to answer by. It is written whole or not at all:
a group with no day and time, or nothing still to come, cannot be asked for.
An email that fails takes the ask back with it.

"Remind" sends the ask again under a line saying it is a reminder, to that
person only, while the ask is waiting: at most three times, twelve hours
apart. "Ask someone else" asks another person for the same place; whoever
says yes first takes it, and the other ask closes.

### Making the case to somebody who did not offer

Under the list, an admin (and only an admin) sees "Didn’t offer, but worth
asking": everybody holding a place on the programme who did not offer to
facilitate it (`loadCasePeople`). "Make the case…" is the same ask with a
sentence of the admin's own on why them: the email opens "You didn’t put
yourself forward to facilitate, but we think you’d be very good at it." and
goes on with that sentence. Its test is kept apart from the usual one
(`{runId}__casetest`), so testing one never makes the other stale, and the
sentence is kept on the ask (`case`) so a reminder makes the same case. Use
it for a group that already has a facilitator who offered, so the group
never waits on the answer; the panel says so when the group has none. This
is how the term's plan's "worth asking" list is followed up after decision
day.

### Telling the facilitators who offered

Publish already emails each facilitator their group ("You’re facilitating",
in Email designs). To treat an offer as a yes, put the lines into that
template before Publish: that training is coming and to look out for its
email, and that anybody who can no longer commit should reply to the email
by a day you name. Replies reach the site's default reply-to address.

### The answer

"Say yes or no" opens `/learn/facilitate/<ask>`, for the person asked,
signed in, and nobody else (anybody else is told the page is somebody
else's). Yes puts them on the group as a facilitator through the same code
the run editor's group card uses (`src/lib/courses/groupFacilitators.ts`),
in one transaction with the answer, places them in the group when they hold
a place and sit in no group yet (above), and records who asked them and when
they agreed in the group's `facilitatorAppointments`. Somebody invited to the
programme answers that invitation before their yes is taken. No is
recorded. After the
day and time to answer by, or once somebody else has the place, the page
says so and nothing can be answered. Nobody is emailed by an answer: groups
going out (Publish) tells the new facilitator their group, as it tells
everybody, and until then they see no names.

### The training

A setting of the run on the programme's Settings tab, for the lead and
admins: a day, a time and a room, all three, or none. There is no default.

### What is kept

`courseFacilitating`, server only: each ask (who, which group, by when, the
answer, the email exactly as it went, and for a case the admin's sentence),
the run's training, and the last test of each email.
Destroying the run drains it; deleting an account deletes every ask sent to
it, and clears the account's uid where it asked somebody or set the training.

### Facilitators before any group

On a course of a per-course term, somebody can be a facilitator before any
group exists. Their STANDING is one document in `courseFacilitating`,
`{runId}__standing__{uid}` (`src/lib/courses/facilitating/standing.ts`): the
run, the term and intake, the person, the role ("facilitator", or
"co-facilitator", a participant who also reads the facilitators' side), how
they came to it ("by-hand", "invitation" or "application"), who did it and
when, the last email asking when they are free and how many went, and when it
ended and by whom. One writer, `standingStore.ts`, called by the add, the yes
to an invitation, a decision of Facilitator and the yes to an offer to
co-facilitate (`tests/facilitator-standing.test.mjs` holds both ways).

A CO-FACILITATOR is a participant with a place and a seat like anybody else
(the attendance rule, the work and the participant's certificate are theirs
as for any participant) whose standing says `role: "co-facilitator"`. They are
never on a group's list of facilitators, so the register stays with the
group's experienced facilitator, and they are never listed as a facilitator
waiting for a group. They come to it by saying yes to an offer on their
application to facilitate (`docs/applications.md`). An admin or the intake's
lead can PUT THEM BACK to a participant at any time, from "Co-facilitators" on
the intake's Facilitators view (`POST …/facilitators/co-facilitators/<uid>/put-back`
with `{ note }`, view-as refused first): one write, the standing ended
(`endedAt`, `endedByUid`), their place, seat, register and work untouched.
"Your part in {course}" always goes to them, naming their group once they
have been told it (the course while they have none, or one Publish has not
told them), with the sender's note when there is one; the press is refused
before anything is written when it cannot go (no address, or no test of it
for the intake). What the press was told stays above the list after the
person's row has gone, whether the email went or not; a put back whose email
did not go is not sent again from the site. A facilitator's standing is refused ("{Name} isn’t a
co-facilitator on this course."), and a second press is told it is done. The
account's deletion clears `endedByUid` as it clears `byUid`.

- **What it gives, and what it does not.** It writes no group's list and no
  seat. A group's own list of facilitators stays the only thing that gives a
  register, a group's people or anything a group's facilitator has. Their own
  page for when they are free (`/applications/<term>/<course>/free`) opens to
  them while it holds, with no place needed.
- **What they read before a group: the facilitators' side only.** While a
  standing with the "facilitator" role holds on a run of the course that the
  menu shows (the menu's own rule: not a draft, completed, cancelled,
  archived or being destroyed; asked once, for every door below), their
  account still approved, and no live group of the course names them
  (`src/lib/courses/facilitating/noGroup.ts`, however the standing was made):
  - the course's facilitator guide, every page of it, through the guide's
    fourth door ([course-facilitator-guide.md](course-facilitator-guide.md));
  - the menu's Facilitator guide (with no group entries; on a phone, Guide
    alone), and the course on the short list of guides, "No group yet" under
    it;
  - a card on their Home for each such run (by run, so somebody whose group
    on an earlier run of the course still counts is drawn the new run's
    card too): while Availability needed, "Tell us
    when you’re free and which campuses you can get to, so we can give you a
    group." with the way to their own free page; once it is given, "We’ll
    give you a group once we have the groups’ times, and tell you its day,
    time and campus then."; then "Open the facilitator guide", and the run's
    training while it is set and its day (London's) has not passed, as the
    page that asks somebody to facilitate says it, naming every lead who
    stands. Home never tells somebody it draws such a card that they are not
    on a programme.
  Nothing about anybody taking part reaches them through any of it: no
  register, no group page, no name. A facilitator of a group on the run has
  that group's Home and pages, as before, and no card for it.
- **Placing reads their week.** For an admin and every lead of the intake who
  stands (placing's own gate), the
  placing reader of when people are free (`whenFree/read.ts`) lists, beside
  the facilitators named on a group of the run that still meets, everybody
  with a standing as a facilitator on the run, with their week and campuses
  read as anybody's are. In "Start a group" they are under Facilitator, with
  the same line about when they are free as a group's facilitator; somebody
  whose availability is needed is shown "Needs availability first" and
  cannot be chosen.
- **Add a facilitator**, on the intake's Groups tab, Facilitators view, for an
  admin or the intake's lead: an approved account that is not already named
  on one of the run's groups and holds no standing that has not ended. They
  are a facilitator at once. With the box ticked, one email asks when they
  are free and which campuses they can get to (docs/notifications.md); a
  test of it to yourself for the intake comes first.
- **Availability needed** is worked out, never stored: added by hand, and no
  main campus with a usual week confirmed since they were added (a by-hand
  standing with no moment on it reads as needed whatever they hold). Their
  own page counts the same confirmation for somebody added by hand, and any
  confirmation they hold for somebody who came by an invitation or an
  application, which ask the week as they answer. While it
  reads so they cannot be given a group: the group's facilitators route and
  Start the group refuse them in one sentence and write nothing. Somebody
  with no standing is named as before, and a combined form's run never asks.
  "Ask for their availability", on the list of facilitators with no group,
  sends the same email again, at most once a London day.
- **Kept and gone.** Destroying the run drains it with the rest of the
  collection; deleting the account deletes a standing about it and clears
  `byUid` where it added somebody. Nothing ends a standing by the clock.

### Inviting somebody to facilitate

The second way in, on the same Facilitators view: **Invite to facilitate**,
for an admin or the intake's lead. The invitation is another kind of document
in `courseFacilitating` (`kind: "invitation"`, at an id the database makes,
which is the address in its email: `src/lib/courses/facilitating/invitation.ts`,
one store, `invitationStore.ts`).

- **Who may be invited**: the people Add a facilitator takes (an approved
  account, not named on one of the run's groups, no standing that holds), and
  nobody with an invitation on the run still waiting for an answer ("{Name}
  already has an invitation. Remind them instead."). Refused until the
  intake's week 1 is set and its weeks have a session: the email says both.
- **The dialog** names the person, the course, an optional line of the
  sender's own (at most 600 characters), the day to answer by (tomorrow at the
  earliest, a day with no time, read as the end of that London day) and the
  three things they will be asked, which are fixed: when they are free, which
  campuses they can get to, and why they would like to facilitate. "Invite and
  email {Name}" creates the invitation and sends one email to that one person
  (docs/notifications.md), after a test of it to yourself for the intake. An
  email that did not go leaves nobody invited; they may be invited again at
  once.
- **Nothing lapses.** Past the day to answer by the row reads "Was due
  {day}", and the person can still answer and still be reminded.
- **Remind {Name}** opens the email first: the same email as it went, with
  one line above it. At most three, at least twelve hours after the last
  email about it, only while it waits for an answer.
- **The person's page**, `/learn/facilitate/invited/<id>`, is theirs alone
  (anybody else is told it is somebody else's and shown nothing). It shows the
  course's weeks, the sender's line, their own campuses and week (the free
  page's own parts, saved through their own route), and asks why. Its line on
  who reads the answers names the course's lead only while the intake's gate
  lets that lead read the course, and says the course's lead otherwise.
  **Send** (their yes) is refused until their main campus is said and their
  usual week has been confirmed since the invitation was sent; then one transaction
  records the answer and their why, and writes their standing (`how:
  "invitation"`, by whoever invited them). Their yes settles it: nobody
  decides afterwards, and nobody is emailed. A yes is closed, writing nothing,
  once the intake is gone from the term or names another run, or the run is
  completed or cancelled; that is asked before the campus, the week and the
  why, and in those same states the page draws its closed answer instead of
  the form. **I can’t this term** records the answer alone; nothing of why is
  kept with it.
- **Who reads the answers**: nobody yet. Their reason is kept on the
  invitation with a yes and is read only by the one staff reader
  (`readInvitationsOfRun`), whose one caller, the Facilitators view's read
  route, drops it; `tests/facilitator-invitation.test.mjs` lists every file
  that reads them. The Facilitators view lists who is waiting and who said
  no, never their answers.
- **Kept and gone.** It goes with the run, and with the person's account
  (the step that clears the asks finds it by `uid`). When the sender's
  account goes, their id (`byUid`) and the name they go by (`senderName`) are
  cleared from it; their line stays, as their words inside a copy of an email
  somebody received, and the person's page then draws it with no name under
  it.

## Updates on a run

An update is a short post to the people on a run: everyone, one group, or
the facilitators. It is kept for them on the site and, with "Also email it"
on, emailed to each of them too. The code is under `src/lib/courses/updates/`
and one route, `/api/courses/runs/[runId]/updates`.

### Who writes, and where

- **The programme's lead and admins**: the programme page's Messages tab.
  To offers everyone, each live group and the facilitators, each with how
  many people it is to. Below the composer, every update on the run, with
  who it was to and what its email did. Above it, "Write in Messages" opens
  Messages set to the programme's people, where a message to one programme's
  people or one of its groups is posted here as well ([messages.md](messages.md)).
- **A group's facilitators**: "Write to Group B (8)" on their group's page,
  which opens the composer for that group alone.
- **A run's track leads** may write as the lead does, through the same
  route; no page offers it to them yet.

### Who reads, and where

- A member of the run reads the updates to everyone and to their own group,
  under Updates on the programme's page, once Publish has told them their
  group. Three show first; "Show older updates" shows the rest.
- A group's facilitators read the updates to everyone, to the facilitators
  and to their own groups. Their group's page lists that group's.
- The lead, the track leads and admins read them all, on the Messages tab.
- Nobody else: not a reviewer, not somebody Publish has not told, not
  somebody who left. An update to one group is never shown to another
  group's people.

### The email

- A notice (docs/notifications.md): it reaches each person whatever their
  course email switch says and whatever they unsubscribed from, and says so
  at its top. To everyone and to a group it goes to everybody holding a place
  there whose group has gone out (`resolveNoticeAudience`), at the address
  their cohort row holds or else their account's own, so somebody who
  unsubscribed from the run's cohort list is emailed it as well as reading it
  on the site; to the facilitators it goes to each one's own address. The
  suppression list always applies.
- The number on the switch and the button is the number the press emails.
  If it has changed by the time of the press, the press is refused with the
  new number and nothing is posted.
- Replies go to ai-safety@uonsu.com. The email carries no meeting link of its
  own; what goes out is the title and the message as typed.
- "Send a test to me" emails the presser alone, marked [TEST], and posts
  nothing. Ten an hour.
- Caps, on counters of their own: three emailed updates an hour per writer
  and audience, ten a day per audience; ten an hour posted without an email.
  The run's own email composers keep their own. A message written in
  Messages and posted here takes Messages' caps, not these.

### What the list says about an email

"Emailed to N" counts the messages handed to the mail service. "N held"
means this copy of the site does not email those addresses (every address on
a staging copy). "Email not finished" means the send began and its result
was never written: the request was cut off part way, so some people may
have it and some may not. The send log in Deliverability says who.

### Deleting

Destroying the run deletes its updates (the dialog counts them as Updates).
Deleting somebody's account leaves the updates they wrote: they belong to
the run and the people they were to. Such an update shows its writer as
NAISI.

## A facilitator's week: the group page, the register and Home

The facilitator's group page (and its phone copy) and the facilitator's Home. Everything a
facilitator reads about their group is worked out on the server by
`src/lib/courses/facilitatorGroup.ts`, from the records the lead's tabs read
(`programmeAttendance.ts`), so the two never tell different stories.

### The group page, `/learn/[runId]/group/[groupId]`

For the group's live facilitators and admins (the same gate as before).
The head (the group, its week, its programme, its usual day, time and room,
the other facilitators), "Write to Group B (7)" and "Change a session", the
next session as a ticket with how many are expected and "Take the register",
"Your group" with each FINISHED register's mark (a register not finished is
the facilitator's draft and shows nothing here) and who left, last, with the
day, "Registers" with how many came, "To review" (an answer sent and not
reviewed, a row per person per week, each "Review" opening the review queue
on that week), the updates, the pace against the programme, and the notes.
Once every session is over, the ticket's place says there are no more.

Under how the group meets, in the order a facilitator needs them before a
session: the box about who is joining online (unchanged); **Before the
session**; who has done the week, with Remind; and **Meeting links**.

### Before the session

The group's next session still to end (not cancelled, dated), whichever week
the row of weeks has chosen, and who has said what about it, one row each, a
person in the first row that fits them: asked to be excused and waiting
("Waiting"); excused by an approved request or on their own word that they
can't make it ("Excused"); joining online ("Online", only for a session held
in a room); visiting from another group that week, with their line
("Visiting"); one of the group's own people at another group's session that
week, with where; and everybody else ("Coming", in the room). Somebody moved
in from a later week is left out. Worked out by `beforeTheSessionOf`
(`src/lib/courses/groupPage/model.ts`) from the same facts the staff page's
week card and the register read (`loadGroupPage`, the facilitator's view):
the name each person goes by, one of two facts about a request to be excused,
and nothing else. Never a reason, never when anybody asked, never an address,
never a place Publish has not told. The only read it adds is the group's
requests to be excused (one equality on `groupId`), for that one session.
Admins and the programme's lead are given none: their week card lists the
week's people already.

### Each week's meeting link

**Meeting links** lists every week of the plan with its date and state and
which link it reads, in words ("Set: every week", "Set: week 3 only", "Kept
the link it had before", "No link"), never the link (`weekLinkKind`, the rooms page's reading). A week
still to come has Change (or Set the link); the panel offers **Week 3 only**,
the default, and **Week 3 onwards**. Admins and the lead have the same panel
on each week of the programme's group page. Both save through
`POST .../groups/[groupId]/meeting-link` (`everyWeek` is "onwards"), which
works it out with `planLinkSave` (`src/lib/courses/meetingLink/plan.ts`):

- **Week 3 only**: week 3's own link, set on purpose. Every other week stays
  as it is.
- **Week 3 onwards**: the every-week link becomes this one and week 3's own
  link goes. A later week still to come with a link set for it on purpose
  keeps it; the panel names each such week before the press ("Week 5 keeps
  the link set for it, and won’t get this one."), and so do the saved line
  and the history line. Every week before week 3, and any week that has
  ended, keeps what it read: one that read the every-week link is given it
  as its own, MARKED as kept (`linkPinned: true` beside `meetingUrl` on the
  week's entry), where it had none, none. A later press from an earlier week
  replaces kept links from its week on, and keeps links set on purpose. An
  entry with no mark is set on purpose, which is every entry stored before
  the mark, so stored data reads as it did. The list says "Kept the link it
  had before" of a kept week, never that it was set for that week. "Week 3
  only" on a kept week makes it set on purpose. An entry left holding only a
  link and its mark is deleted whole. Nothing is kept when the every-week
  link does not change. The box's tick, "Also use it for every week after
  week 3 that has no link of its own", is the same press from its week.
- A week that has ended is refused, as before. A press that would set apart
  more weeks than a group keeps (20) is refused with nothing written, and the
  refusal says whether the other choice can still be saved.
- In a view-as session the list has nothing to press, as the box has none.
- The week's rooms page reads a week's link by the same decision
  (`weekLinkKind`) and the same words (`weekLinkWords`), so it says "Kept the
  link it had before" of a kept week too.

Nobody is emailed, and the history row says which weeks and whether there
was a link before, never the link.

### Who has done the week, and Remind

On both of a group's pages (the programme's Groups tab, for admins and the
lead, and the facilitator's group page) the row of weeks chooses a week, and
the address carries it (`?week=2`), so the server reads that week's work
(`readGroupWeekWork` and `groupWeekWorkView`,
`src/lib/courses/groupWeekWork/`). Nothing new is stored about the work:
every number is worked out when the page is read, by the one meaning of done
and of late ("The week stays open").

- **The facilitator's page** draws "4 of 6 have done week 1", the week's bar,
  Remind as a sheet, and what is true of the automatic reminders. Who each
  person is and where their week stands stays This week's work's, which now
  reads each cell through the same function the count does
  (`personWeekStateOf`), so the two cannot disagree.
- **The programme's page** draws the same count with a bar for the week and
  one for each of its pieces (readings, steps, the reflection, fill-in boxes,
  the written answer), chips that filter the people table (Everyone, Week not
  done, a piece not done, Late), the table itself with when each person was
  last reminded and a Remind of their own, "Late in week 1", and the
  facilitators' own weeks.
- **A facilitator's own week is never the group's business.** The rows are the
  group's fellows only, whoever is looking: never anybody who facilitates a
  live group of the run, this one or another, wherever they hold a place (the
  rule the reading pages keep, `facilitatesOnRun`; This week's
  work's week column keeps it too). The facilitators' own weeks, and whether
  they were late, are read for admins and the programme's lead alone, and
  counted in no number.
- **The count on Remind's button comes from the rows**, so a visit reads no
  subscription list and no address: told, not done, not joined late, not a
  facilitator. Somebody whose week isn't done and who has no Remind is named
  under the button, with why. The preview reads the addresses when it is
  opened, and says who it emails. No week card for an incubator's group, on
  either page.
- **A visit asks every read at once**, each waiting only for what it needs
  (`loadGroupPage`): the group's places, the registers, the weeks, the
  programme and the group's history together; the names, the programme's lead
  and the week's card as soon as what each needs has arrived; inside the card,
  the week with the run's live groups, then everybody's place with what each
  person did, then each fellow's last reminder with the jobs' switches.
- **Somebody told their group after a week's session** reads "Joined late"
  for it, whatever they have done, and is never late for it.

**Remind** (`POST /api/courses/groups/[groupId]/remind`) is for the people
who read the group's work (privacy v17, "Who reads it"), since its preview
names whose week is not done: the group's live facilitators, the programme's
lead and admins; a run's track lead who is none of those is refused. It
refuses a view-as session. It reaches people holding a told place in the
group whose week is not done at the press, never anybody who facilitates a
live group of the run, never the presser, never somebody who joined after the
week's session, and nobody once the programme has closed; everybody not done,
or one person.
The panel previews it first (`preview: true`: the names, each one's last
reminder, a warning for anybody reminded in the last day, the email word for
word, the count). Before the person's session the preview says an answer
over its word limit as "sending your written answer", since the people who
read their work may see only that it is started until then; the email they
are sent says it in full. The press carries the count it showed and is refused with
a 409 and the new count when that changed.

It is built on the reminders before a session: the same list of what is left
(`weekLeft`) and the same template, on a notice surface of its own
(`course-week-remind-by-hand`, whose line says "our records show week 1 isn't
done", labelled "reminder by hand about a week" on the Deliverability tab and
in Messages' sent list), under the notice lane's caps (3 an hour per presser
and audience, 10 a day per group). Before the session the email says
"Rahul asked us to remind you: your session is Wed 11 Nov, 3pm. Still to
do: ..."; after it, "Group C met for week 1 on Wed 4 Nov, and week 1 is still
open. Still to do: ... Anything you add now shows as late, with how late, to
the people who read your work." It is signed "Rahul and the AGI Strategy
team". Never a meeting link.

Each person reminded has one record per week,
`courseNudges/handremind__{runId}__{uid}__{weekId}` (kind
`week-remind-by-hand`: when the latest went, who pressed, how many), which
browsers cannot read or write, and which "Last reminded" reads beside the
automatic reminders' markers. A press claims each person's record before their
email goes, so a retry of the same press (or anybody's press within two
minutes) emails nobody again; the claim is let go when the email did not go.
The press writes one row in the group's history, `week-reminded`, with how
many it was for and how many were emailed, naming nobody. A person's records
go with their account.

### The register, `/learn/[runId]/group/[groupId]/register`

The register is a page of its own, behind the register's
own gate. "Take the register" and each register's "See it" lead there. The
grid is the one the group page used to hold. Before Publish has told anybody
their group the page says when the names come.

The register opens with what people said already in: an excused line is
excused as the write that excused it left it; somebody whose request is
waiting carries "Asked to be excused, waiting"; a visitor carries "Visiting
from Group K"; and somebody who said they are joining online, on a line not
marked yet, carries "Said joining online" with their place drawn online, so
the one tap that marks them records them as present and online. Nothing is
written until that tap: everybody else is set by a tap, so a register is
never finished with people present by default.

### The check-in, on the register

Between the grid and its foot, for the session the foot finishes: "Last 10
minutes: the check-in" (`src/features/courses/register/CheckInCard.tsx`, the
survey at the end of a session, `docs/surveys.md`, "Check-ins at the end of a
session"). Its own route, `GET /api/courses/groups/[groupId]/check-in`, behind
the register's own gate, so the programme's lead, who reads the register,
is shown nothing of it there: the lead reads check-ins a whole week at a time,
every group's together, on the programme's Surveys tab.

- From the session's start until 11pm the next day: "Open it for the
  6 here", counted from the grid as it is tapped (marked present, late or left
  early, among the rows the route says it can reach: never the group's
  facilitators, nor anybody Publish has not told their group, whom an admin's
  register shows), or "Take the register first" while nobody is. The press
  counts again on the server and refuses a number that has moved, with the
  new one.
- While it is open: how many have sent it, never who; "Show the QR code";
  "Close it now", asked once; and when it closes by itself (11pm the day after
  the session; one an admin opened late from the programme's Check-ins view,
  11pm the day after it opened).
- Once it has closed: the group's totals from three answers, with how many
  answered, never a comment. Beside it, the group's latest closed check-in
  before this session's.

Marking somebody there while the session's check-in is open gives them their
own row on it, with no email (`reachLateMarks`): the register's marking route
asks it after it keeps the mark, and the mark is kept whatever happens there.
Finishing the register changes nothing of the check-in, before or after.

So the page reads in the order the end of a session runs: the grid, then the
check-in for the room's last ten minutes, then the foot that finishes the
register, which once it is finished leads the group's facilitators on to
their own session report ("Next: two minutes on how it went.", "A
facilitator's session report" below). The check-in is the group's answers
about the session; the report is the facilitator's own, and neither reads the
other.

### Notes for the group's facilitators

`courseGroupNotes`: one document per note (run, group, writer, words, day).
Written only by `POST /api/courses/groups/[groupId]/notes`, and only by a
live facilitator of the group; read only on the server, by the group page
(its facilitators and admins) and the programme's Attendance tab (its lead
and admins). Nobody else, and no browser: the rules refuse every client.
An empty note, or one over 2,000 characters, is refused with a sentence.
Destroying the run deletes its groups' notes (the dialog counts them);
deleting the writer's account deletes every note they wrote.

### Home

For a facilitator: the next session's ticket with how many are expected,
"Take the register", this week's theme and what waits for a review, when
the next "Week N is open" goes while it is on its schedule (nothing while the
push still sends it), and a line for somebody who left recently, said by name,
until the first session after they left is over. What only the group's
facilitators are told comes from `GET /api/courses/groups/[groupId]/summary`,
behind the group page's gate.

On every day before the day of the group's first session, Home is the facilitator's before-the-first-session Home instead: the first session as a ticket with "Open your
group", Who's coming, and Say hello (the way to write an update to the group,
with how many it emails, while anybody in it has been told). Who's coming is
the one thing a facilitator sees from applications (privacy policy version
7): each person in the group by first name, and whether they have said they
are coming, read by `src/lib/courses/whosComing.ts` and handed by the summary
only to a live facilitator of the group, only before the first session's
day, and only about the people Publish has told. Never a reason; somebody who
gave their place back is not in it. From the first session's day, Home is the
weekly Home above.

## Covering a register

When a facilitator is not there, somebody else takes the register, and the
register records who did and in whose place. The rules are in one place,
`src/lib/courses/registerAccess.ts` (who reaches which door) and
`src/lib/courses/registerCover/` (the arithmetic, the words, the people).

### Who can take a register

| Who | What |
| --- | --- |
| The group's facilitators | Their own group's sessions, as before. Notes included. |
| Admins | Any session, as before. Notes included. |
| The programme's lead and the run's track leads | NEW: any session of their run, in the facilitators' place. Marks only: never the session's note or the notes about named people, which are refused in a sentence. |
| Somebody given one session | NEW: that session's register, check-in and report, and that session's meeting link on its register, and nothing else of the group, until midnight. Names only, as a facilitator sees them; no note, no email address, no application. |

An admin's correction of a finished register (PATCH) stays an admin's. The note
drawer (`participant-notes`) stays the facilitators' and admins'.

**Excused is an admin's or the programme's lead's.** Only an admin or the
programme's lead (whether or not they also facilitate the group; never a run's
track lead by that alone: `marksExcused` in `registerAccess.ts`) sets a line to
excused by hand, on any session, on a draft register or in a correction of a
finished one, and only they change a line where an excusal stands to absent or
not marked. An excusal stands for a person on a session when an approved
request to be excused covers it, their line is excused now, or the register
keeps (`excusalKept`, one optional map, keyed by person, cleared by account
deletion) that it was excused when somebody else recorded that they came.
There, a facilitator, a co-facilitator and somebody given the session record
only that the person came (present, late, left early) or put the line back to
excused; the person's own word in advance (`excusedInAdvance`) stays with the
line through that, so putting it back restores it. Anywhere else they mark
everything but excused, as before. A line already excused goes through their
save untouched. Anything else is refused in one sentence ("Only an admin or
the programme’s lead can mark somebody excused." or "Only an admin or the
programme’s lead can change an excused line to absent or not marked."), and
nothing of the save is written. On a finished register a run's track lead is
held to the same rule: a line correction to Absent or not marked, a move or
a clear that would leave such a line absent or not marked (or would move a
line that does not say the person came onto one, on the week it goes to), or
an Absent line in "It did happen", is refused in the second sentence before
anything is written, while present, late and left early stay theirs. A
session called off keeps every excusal that stands.
`excusalKept` holds the stamp of the excused line it displaced, so putting the
line back gives an approval's line back its approval's stamp. Any write of a
line by an admin or the lead, and every correction they make, clears it; a
track lead's correction keeps it, and a track lead's move of a line that says
the person came onto a line excused on the week it goes to writes it there,
with that line's stamp. A save that only
sets or clears excused never takes the register in a facilitator's place and
leaves who took it as it was. On the page, their cycle skips Excused; a cell
where an excusal stands cycles Excused, Present, Late, Left early and back;
the caption says both; and a line under the legend says "Only an admin or the
programme’s lead can excuse somebody, or take an excusal away. People ask on
their programme page." The sheets that correct a finished register offer a
track lead only what the route takes from them on each line. The register's
GET says which reader is which
(`caller.marksExcused`) and where an excusal stands (`excusalStands`). A
person's own word ("Can't make it", the weeks ticked under "Most weeks, not
all"), an approved request and a correction an admin or the lead approves
still write excused, as before.

### Taking it, and giving it

`POST /api/courses/groups/[groupId]/attendance/cover`, for admins and the
people leading the programme who are not facilitators of the group:

- **I'm covering it** (no `person`): stamps the register's `cover` as `self`,
  before any line is set. The facilitators with standing at that moment are the
  people whose place is taken (`cover.covering`, possibly empty), and each is
  recorded as not there when the cover is taken or given before the session
  ends. Taken after it ended (catching up an old register), nobody knows who
  was there, so nobody is recorded: an admin or the programme's lead can say.
  A register that holds only a cover is NOT taken (`registerIsTaken`):
  covering it says who will take it, not that anybody has.
- **Someone else is covering** (`person`): somebody who runs things on the
  programme (`runsThingsOn` in `src/lib/courses/registerCover/runsThings.ts`): an
  admin, a committee member, the programme's lead, one of the run's track
  leads, or a facilitator of one of the run's groups that still meets, each
  held to the bar they were appointed behind. Never the presser, never a
  facilitator of the group, and never a plain member, who is refused in one
  sentence; the group page's person picker lists the same people
  (`coverCandidatesOf`). Giving the same session to the same person again while
  the grant holds (a retry, or the same pick twice) is a 409 that writes and
  sends nothing, and the preview's `replaces` names who has the session now.
  Stores who gave it, when,
  an optional one-line reason (200 characters, nothing followable) and `until`:
  the end of the London day on which the later of now and the session's start
  falls. They are emailed once (transactional): "You're covering Group E today
  at 4pm", with a link to that session's register and never a meeting link.
  With `tell`, the group's told people get a notice ("Ola is running today's
  session"), never the presser or the person given it, with the count on the
  tick checked again at the press (409 with the new count) and the group's ten
  a day claimed. The notice never carries the reason.
- `preview: true` changes nothing: whose place, until when, both emails'
  words and the count.
- **Limits.** Each give emails the person given it, so it claims stored
  counters before anything is written (`GIVE_LIMITS` in
  `src/lib/courses/registerCover/model.ts`): twelve by one giver on one group
  in an hour, twenty on one group in a day, twelve to one person in a day
  across every group, so that handing one person the rest of a ten-week term
  in one sitting is not refused, and with `tell` the group's ten notices a day, all
  in one transaction. Past any of them the give is refused in one sentence
  (429) that says the session was not given, and nothing is written, claimed
  or sent; past the group's notices, the sentence says to untick Tell the
  group, and the give goes without it.

THE BAR IS ASKED AT EVERY USE. The register's gate admits somebody given a
session only while the grant holds AND they run things on the
programme, through the same `runsThingsOn` (`givenSessionStands` in
`registerAccess.ts`; `courseAttendance.cover.byUid` is in the authority
registry). Somebody taken off the only group they facilitated keeps nothing:
the register, its check-in, Finish and the report all refuse them. The
register's page tells them in a sentence that the session is not theirs, and
tells admins and the programme's lead that it does not stand; the session
can be given again.

A new grant for the same session replaces the old one, and "I'm covering it"
replaces a grant; nothing of the old grant is left behind. Refused: a session
called off, a finished register, a register one of the group's facilitators
has started (they are there), a session with no day to give it until. A
facilitator's OWN word before the session (`how: self`: "Can't make it",
"Joining online") is not starting the register: a facilitator who also holds a
place in the group and says they can't make it is the person somebody may
need to cover for.

A COVER DOES NOT RIDE ALONG. When a change moves the start of a session whose
register nobody has taken but somebody holds the cover of (a one-week move or
push back, a new regular time, a group's own pace, It didn't happen on a
finished column pushing the rest back), the same transaction takes
the cover off, with the facilitator record's entries it wrote (`how: cover`),
and the change's history row says who had been covering; a pace change, which
writes no row of its own, writes a `register-cover-removed` row
(`src/lib/courses/registerCover/moves.ts`). Cancelling and keeping pace moves
nothing, so the cover stays. The preview of a one-week change, of a new
regular time and of It didn't happen on a finished column says so first, in
one Cover line holding a sentence for each ("Ola Example's cover of week 4's
session ends: the session moves. Give it again if they can still take it."),
from `coversEndLines`, which asks the press's own `coversOffOf` of the same
registers, so the person pressing knows to tell whoever was given the
session. A group's own pace has no preview.

An admin's or a lead's FIRST LINE on a register nobody covered and none of its
facilitators has started stamps the same cover in the same write, so a
register is never taken in somebody's place without the record. An admin who
helps a facilitator who started the register covers nothing.

Each of these writes one `courseAudit` row in the registers category:
`register-covered` ("Took week 2's register in Josh's place.") or
`register-given` ("Gave week 2's session to Ola Nowak, in Josh's place."),
with `weekId`, `after`, `reason` and `emailed`.

An unfinished register stays a draft after a grant ends: the person given it
simply stops reaching it, and the chase below takes over.

### The check-in and the session report

- **The check-in** (open, close, and the card): the group's facilitators and
  admins as before, and whoever took THAT session's register (`cover.byUid`).
  A register somebody took themselves counts as theirs only while they are an
  admin or lead the run, the people the cover route lets take one; a session
  given to somebody counts while the grant holds and stands
  (`registerSessionAccess`). A lead who has not taken it is refused, as
  before. Somebody given a session sees that it is
  open, how many have sent it and when it closes, and is never sent the
  totals, of that check-in or the group's last.
- **The session report**: the group's live facilitators, and whoever took the
  session's register, counted the same way, whose report is stored with
  `coveringFor` (the facilitators whose place they took) so readers label it
  "covering for Josh". One report per writer per session, as before. An admin
  or a lead who did not take the register writes none, and nor does somebody
  who took it but no longer passes the register's own gate when they write
  (a lead replaced since, a grant that has ended).

### Who set each line

`courseAttendance.setBy{uid: {byUid, at, how}}`, written only by routes, in
the same write that moved the line: a line's stamp moves when its mark, or
where somebody who came was (in the room or online), moved; never when a save
did not move it; and it goes when the line is cleared. `how` is `facilitator`
(one of the group's facilitators), `cover` (anybody else: an admin, a lead,
somebody given the session), `self` (the person's own word before the session:
"Can't make it", "Joining online", "Most weeks, not all", and taking any of
them back clears it), and `correction` (an admin's change to a finished
register). `approval` is reserved for excused weeks.

The register's GET returns it per line, by name and time, to everybody who
reads the marks. A register written before it has no stamps and shows nobody.

### Whether each facilitator was there

`courseAttendance.facilitatorRecord{uid: {state, arrivedAt?, byUid, at, how}}`,
`state` there, late or not there. Written only by routes:

- a cover records the facilitators it covers as not there (`how: cover`);
- one of them saving anything on the register DURING the session becomes late,
  at that moment (`arrived`); a save after the session has ended is the
  paperwork, not an arrival, and changes nothing;
- Finish by a facilitator: the finisher is there unless they have an entry
  already (recorded not there by a cover and finishing during the session:
  late). In a group with more than one facilitator Finish takes an optional
  `facilitatorsHere` list (the ticks), and records each facilitator with no
  entry there or not there; without the list only the finisher is recorded.
  Only a facilitator of the group sends the list. Finish never overwrites an
  entry;
- `POST /api/courses/groups/[groupId]/attendance/facilitators`
  (`{ weekNumber, occurrence?, uid, state, arrivedAt? }`): an admin or a lead
  changes one entry (`changed`), with a `facilitator-record-changed` history
  row holding the before and the after.

**Who is sent it: admins and the programme's lead, and never anybody who
facilitates the group, however else they stand, nor a run's track lead by that
alone, nor anybody given a session, nor a member.** The register's GET leaves
the key out of everybody else's answer, and a group's history
(`loadGroupHistory`) drops the `facilitator-record-changed` rows unless its page
asks for them with `{ facilitatorRecord: true }`, which only a page drawn for
an admin or the programme's lead who does not facilitate the group may do. A
cover's reason goes to the same people only: drawn for anybody else, the
`register-covered` and `register-given` rows keep their sentence without its
"Reason:" part and no `reason`.

### The chase, once somebody covered

`courses-register-reminders` asks `chasedUids`
(`src/lib/scheduler/jobs/registerReminders.ts`), and so does a lead's Remind
on the Overview:

- covered `self`: the person who took it, never the facilitators covered;
- covered `given`: the person who gave it (the grant has ended by then);
- not covered, last saved by a facilitator with standing: that facilitator;
- otherwise (nobody saved it, or the last to save it is not one of them):
  every facilitator, as before.

Somebody who is not a facilitator is held to an approved account, an address,
their own "Tasks and worksheets" switch and the do-not-email list. Each email's
"Open the register" goes to a page its reader can open
(`registerReminderLink`): the run's own register under `/learn` for the
group's facilitators, admins and the run's track leads, and the group's
register under the programme's Groups tab, on that session, for the
programme's lead. A lead's Remind never emails the person pressing it, and its
count never includes them. Markers
stay keyed as before (`regremind__{groupId}__{sessionKey}__{uid}`), so nothing
already sent is sent again. On the day this ships no register has a cover, so a
reminder due that day goes to every facilitator, or to the one who last saved
it; a group's other facilitators whose markers were not yet claimed are not
emailed about a register one of them started. `courses-unmarked-registers` (the
card at 60 hours) is unchanged. The register's foot names who the reminder
goes to by the same answer, to every reader of the register; so the register's
GET sends every reader who gave a session and until when (`givenBy`, `until`
on its cover), and the person the foot names about a given session is the
`givenBy` that reader is sent.

### Finish

The push takes the optional `facilitatorsHere` above, and its history row's
sentence is the register's summary: "Finished week 1's register. 3 in the room,
1 absent, 1 excused.", with ", covering for Josh" when the register has a cover,
and `weekId`. Finishing still sends next week's "Week N is open" to the group
while that email is off its schedule; the register's GET says so before the
press, per register, in `ending.pushEmails` (whether it emails, which week, and
how many).

### Deleting an account

A register's `records`, `participantNotes`, `excusedInAdvance`, `onlineSaid`,
`onlineEmailed` and `online` are keyed by the person they are about and go with the account,
key by key; `markedByUid` and `pushedByUid` name who acted and stay. The new
fields follow that: `setBy.<uid>` and `facilitatorRecord.<uid>` go, and the
uids naming who acted (a stamp's `byUid`, a cover's `byUid`, `covering` and
`grantedByUid`, an entry's `byUid`) stay. The sweep also covers the runs of the
groups the account facilitated, so a facilitator holding no place loses their
own entries. A session report written for them keeps its writer and loses them
from `coveringFor`.

### It didn't happen

The register's switch is replaced by the one-week change's two cancels
(`POST /api/courses/groups/[groupId]/session/change`, `cancel` or `push`),
asked with a reason, previewed, and with an optional notice:

- **No register, or one not taken**: the one-week change does it, as for any
  session whose time has passed. Its preview, for a session that has started,
  adds `didNotHappen`: the week leaves everyone's attendance, whether a check-in
  was opened and how many session reports exist (counts, never what one says),
  the chase stops, and which lines would be cleared with what each said.
- **A draft with marks, not finished**: allowed for the group's facilitators
  with standing, the programme's lead, the run's track leads and admins. In the
  same transaction the lines set for the session are cleared (marks, where each
  person who came was, who set each), the person who last saved it is cleared,
  so the register is no longer taken, and one `session-did-not-happen` history
  row (registers) keeps what each line said in its `before`, beside the
  change's own row. What people said in advance stays, as for any cancelled or
  pushed week, and so does every excusal that stands: an excused line stays
  excused, and a line that says somebody came over one goes back to excused
  with the stamp it displaced (`linesCalledOff`), named with what it said in
  the row's sentence ("Put back to excused: ...") and `before`, and in both
  previews ("Dev (in the room) goes back to excused."). Pushed back, the register becomes the next session's, so its
  cover and its facilitator record go too (the row's `before` keeps them
  beside the lines, as plain values: `cover`, `coverByUid`, `coverUntil`,
  `facilitator:<uid>`, and its sentence says who was covering) and its
  `sessionAt` follows the session; kept pace, they stay as the record of a
  session nobody ran. The session's notes are not lines and stay. The pages
  work out whether "push the rest back" is offered from LATER weeks only: the
  pressed week's own draft is cleared in the same press.
- **A session with a check-in or a session report**: both are kept by the
  week, so pushed back, the session a week later would open with them. Push
  back is refused (409, in a sentence saying why, preview and press alike) and
  not offered on the pages; keep pace stays.
- **A finished register**: refused in a sentence, since whether it happened is
  a correction now (an admin's).
- A card the unfinished-register job already raised for the session is
  archived after the change, best effort.

Called off after the fact, a session is out of every figure, is never chased
(neither the 36-hour reminder nor the 60-hour card), and refuses its check-in
and its report, as any cancelled session does. Its notice is "No session for
week 2" ("Group E didn't meet on Tue 10 Nov. Week 3 is still Tue 17 Nov, 4pm,
Monica Partridge E05, and week 2's work is still on your programme page.", and
the reason); a push back sends the cancelled and pushed back words. Where the
next session meets is asked the way the rest of the site asks it
(`heldOnline`: the week's own mode and campus, and the room): a session held
online for everybody is "online", never its stored room, and the same holds
for the notice of a week put back as usual.

### Where it is done

- **The group's page** (the programme's Groups tab, admins and the
  programme's lead). When a session has started and nobody has saved a line
  on its register, a notice says so with three ways forward: take the
  register in the facilitators' place (the cover is taken first, then the
  register opens), give the session to somebody else, or say it didn't
  happen (the Change panel on that week with its two cancels alone). The
  group's facilitators reach the same two cancels in Change one week, for a
  week that has started whose register is a draft with marks. Every
  week whose register is not finished offers the same from its own Take the
  register, past weeks included; once a facilitator has started a register it
  opens the register itself. Overview's Needs attention leads to the same
  ways (`?take=N` on the group's page). History has a Registers filter; rows
  about the facilitator record load only for an admin or the programme's lead
  who does not facilitate the group.
- **The register**. The facilitators' own page under `/learn`, and the same
  page under the group's page for admins and the programme's lead (the run's
  pages under `/learn` do not admit a programme's lead, and opening that
  layout to them would open other pages too). The run's layout lets through
  somebody holding a live given session (`holdsGivenSessionOn`), and their
  register page shows that one session's column, names only, with no notes
  and no way into the group's page, and that session's meeting link while the
  grant holds (through `seesSessionLink`, never in an email); every other page
  under the run refuses them. The register says who took it and when, who
  gave a session and until when, and who set each line and when, to
  everybody who reads it; whose place was taken to admins and the
  programme's lead, and to a facilitator when it was their own place alone;
  and to a facilitator who arrives late, who started it. Finish shows the
  marks before the lock and, in a group with more than one facilitator, asks
  the finishing facilitator who was here. Admins and the programme's lead get
  a panel about the session: who took it, the facilitator record with its
  Change, when the reminders stopped, the check-in and the report.
- **The session report** of whoever took the register says whose place they
  took, on its page and in the programme's reports list.

### Reverting

Every field is optional and server-written. Code from before this ignores
`setBy`, `cover`, `facilitatorRecord` and `coveringFor`, and reads every
register exactly as it did: a cover alone was never `markedByUid`, so no
register reads as taken because of one.

## When a register is wrong

Before Finish the group's facilitators change anything themselves. After it,
a finished register is corrected by admins and the people leading the
programme (its lead and the run's track leads: `leads` on the register's gate,
not on an archived group), a line at a time or a whole column, and a
facilitator of the group asks for a correction instead. Every correction needs
a reason, and nobody is emailed by one. The code is
`src/lib/courses/registerCorrection/` and `src/lib/courses/requests/`.

### Correcting a line

`PATCH /api/courses/groups/[groupId]/attendance` with `{ weekNumber,
occurrence?, marks: [{ uid, status|null, online? }], reason, notes? }`.

- **Who**: admins and the people leading the programme. A facilitator of the
  group is told "A finished register is corrected by an admin or the
  programme's lead. Ask for a correction on the line instead."; anybody else
  is the register gate's one 403.
- **The roster floor**: a line for somebody whose place says they joined the
  group after the week (`joinedWeekNumber`) is refused ("Dev Patel hadn't
  joined the group in week 1."). The board stamps the week the group's clock
  is in when it places somebody, so a person placed in week 3 has no line on
  weeks 1 and 2. On a run an intake names, four placers stamp instead the
  first week whose session in the group had not started when they were
  placed: the placing board (a first placement, a facilitator's row turned
  into a place, and its own move of somebody told their group whose group
  has not met, or who is in no group, into a group), a place given by hand
  with a group, a yes to an offer that names a group, and a facilitator who
  holds a place seated in the group they facilitate (on the Facilitators
  view, or by a yes to an ask to facilitate). Send groups' first email to
  somebody moves it on to the first week still to come when it goes. None of
  them raises the week of somebody a register of that group already marks as
  having come or been excused (finished or not), or whose week an admin has
  set below, and none moves a week back
  (`src/lib/courses/joinedWeekOnIntake.ts`, `src/lib/courses/toldWeek.ts`).
  So somebody placed or told on the evening of their group's session, after
  it met, has no line for it and is not counted absent for it, except in the
  course's last week: with no session still to come they start at the last
  week, as before, and its finished register counts them absent. Not built
  here: a move keeps the weeks already marked for everybody who has been
  told their group, on every course, as it already did (a move made
  mid-term goes from a week); two rare cases still move for every week:
  somebody nobody has told whom an admin marked on a register, and somebody
  who left and is put back into a different group. Nothing is deleted by
  either, and an admin can correct the registers. An admin who knows they
  have been there from earlier sets it on their page under the programme:
  "In the group since week N"
  (`POST /api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/joined-week`
  with `{ weekNumber, reason }`, `src/lib/courses/joinedWeek.ts`), any week
  from 1 to the one the group's clock is in, or the week the place already
  starts at (which can be ahead of the clock on an intake's course, and is
  saved as it is), for an active place in a group of the run. It writes the place's `joinedWeekNumber` and one
  `member-joined-week` row on the group's History (the week before and
  after, and the reason, which only the programme's lead and admins read),
  and emails nobody. The registers of the earlier weeks then list them with
  no mark, and a correction saves. Until each of those weeks is corrected,
  the next finish or correction of one of the group's registers counts it
  absent in their figures while the screens show it as not marked, so fill
  every one.
- **The reason**: one line, no link, at most 300 characters. A body with no
  `reason` at all (a page from before reasons were asked) is told "A
  correction needs a reason now. Reload the page, and say why."; `held` is
  refused here, because whether it happened is the column's.
- **What it writes, in one transaction** (`registerCorrection/line.ts`): the
  line's mark and where they were; `setBy.<uid>` with `how: "correction"`; the
  new optional `corrected.<uid>: { at, byUid }`; everybody's figures, worked
  out again in full from the registers; and one `attendance-edit` row
  (registers) per line it moved, with `weekId`, `sessionKey`, `subjectUid`,
  `before` (`mark`, `online`, `line` in words, and who set it: `setByUid`,
  `setAt`, `setHow`), `after`, `reason`, `emailed: 0`, and `requestId` when an
  approved request made it. "Corrected week 1's register: Daniel Kim, Absent to
  In the room. Asked by Rahul at 9:40am. Why: "...""
- **A session's note** may change beside the lines on the admin's lane (the
  notes are the facilitators' and admins'). Its row says that it changed and
  never what it said: the history is read by the programme's lead.
- **The person** is not emailed. Their own list of sessions gains
  `correctedOn`, the London date their line was last corrected
  (`ownAttendance.ts`): never who, why or a count.

### Correcting a whole column, and whether a session happened

`POST /api/courses/groups/[groupId]/attendance/column` with `{ weekNumber,
occurrence?, kind, reason, preview? }` and the kind's own fields; the same
gate, and `preview: true` says what would change and writes nothing. One
history row per correction (`sessionKey`, `before` and `after` by person, the
reason), and `corrected` stamps on every line it changed; a cleared line has
none, being no line.

- **`online`**, it was held online: every line in the room becomes online;
  the others stay (`register-held-online`). The lines keep who set them.
- **`move`** with `to: { weekNumber, occurrence? }`, these lines belong to
  another session: to another week's session of the group that has met and
  whose register nobody took or is covering. The lines, who set them, who took
  it, the facilitator record and the finished stamps move; the source goes
  back to not taken. What people said in advance stays with its own session, and
  so do the source's check-in and its reports. Its notes stay too on a register
  of the older kind; on a register of an intake's course the note on each moved
  line goes with it. The preview says which plainly (`stays`, with
  `lineNotesMove` on an intake's register). A preview without `to` lists `targets`, each with
  whether it can take them and why not (`register-moved`, with `toSessionKey`).
  A line already on the target is the person's own word in advance (nobody
  took that register); the move writes over it, so the row keeps what it said
  as `before["replaced:<uid>"]` ("Excused (said in advance)") and its sentence
  names it, to be put back by hand.
- **`clear`**, taken for the wrong session: back to not taken, every cleared
  line in the row's `before` (`register-cleared`). Who took it, the
  facilitator record and the notes stay on the register.
- **`did-not-happen`** with `pace: "keep" | "push"`, `dateKey`, `tell`,
  `emailCount`: calls the session off through the one-week change's own logic
  (`checkPress`, the rule that nothing moves a session whose register is taken,
  the change's history row and its notice), clears the lines into a
  `session-did-not-happen` row and takes the finished stamps away. With Tell
  the group ticked the answer carries `update`, which the page posts through
  the updates route as the change dialog does. `push` is refused, in its
  preview and its press, once the session has a check-in or a session report
  (both are kept by the week, so the session a week later would open with
  them), in the one-week change's own sentence; the sheet does not offer it.
  Pushed back, the register's cover and the record of whether each facilitator
  was there go too, kept in the same row's `before` (`cover`, `coverByUid`,
  `facilitator:<uid>`).
- **`did-happen`** with `lines: [{ uid, status, online? }]` for every row who
  had joined by that week: for a session called off keeping pace (the week is
  put back as Hold it as usual puts it back) or a register from before that
  says it did not happen. The lines are set by the person correcting, who
  finishes it (`session-did-happen`). A week whose cancel pushed the rest back
  is refused: the later weeks have moved, which is a change of time. The
  preview sends each person's line as it is now, and the sheet starts each
  from it: somebody who said in advance they couldn't make it starts as
  Excused, one of the four it offers. A run's track lead is offered Excused
  only where an excusal stands, and Absent only where none does.

Whether a session happened is changed for a week's first session only, as a
week's change of time is: `did-not-happen` and `did-happen` on a week's second
session are refused with a sentence that says so, and no page offers them.

When a register goes back to not taken (moved away, or cleared) it is chased
again as far as the jobs allow (`registerCorrection/chase.ts`): the 36-hour
reminder's and the 60-hour card's markers for the session are taken away, so
each goes again in its own band; a card finishing archived is put back on the
board. The preview's `chase` says which is true: `returns`, `passed` (its band
for this session has gone by), or `off`. While the email returns it also says
who it goes to (`emailTo`: the job's own `chaseTargets` on the register as the
correction leaves it, so whoever is covering a cleared register, else the
group's facilitators with standing, named for the reader) and when its band
opens (`emailFrom`), and Before you save's Told says so in one sentence in
place of "Nobody is emailed".

### Asking for a correction

A new server-only collection, `courseRequests` (`allow read, write: if
false`), designed for every kind of request this round needs; only
`register-correction` is built. Each holds `kind`, `runId`, `groupId`,
`roundId` and `programmeId` (so a lead's list needs no join), `sessionKey`,
`weekId`, `subjectUid`, `askedByUid`, `askedAt`, `change` (`from` and `to`
lines), `reason`, `status` (`waiting`, `approved`, `declined`, `withdrawn`),
`handlingUid` and `handlingAt`, `decidedByUid` and `decidedAt`, `withdrawnAt`,
`reply`, and a short `history[]`. Every list reads one field (waiting by
`status`, a run's by `runId`, a register's by `groupId`, this week's decided by
a range on `decidedAt`), so no index is declared.

- **Ask**: `POST /api/courses/groups/[groupId]/attendance/requests`, `{
  weekNumber, occurrence?, uid, to: { status, online? }, reason }`, by a
  facilitator of the group with standing, for a line of a finished register.
  Refused while it is not finished, when the line already says that, and when
  a request for that line is waiting.
- **Withdraw**, **approve**, **decline** (`{ reply }`, needed) and **take
  it**: `POST /api/courses/requests/[requestId]/<action>`. Withdraw is the
  asker's while it waits; the others are admins' and the programme's lead's
  (a run's track lead by that alone is refused as anybody else is), never the
  asker's. Approve corrects the line in the same
  transaction as the decision, with the request's reason and id, and is
  refused (the request still waiting) when the line no longer says what the
  request says it did.
- The register's GET adds `corrections` (each corrected line's story: what it
  said before, who set that and when, who corrected it, when, who asked) and
  `requests` (a waiting ask, or the newest outcome). A reason and a reply go
  only to the people who correct registers and the person who gave or got it:
  a facilitator never reads a reason somebody else gave.

### The Requests page, and one request's page

`loadRequestsPage` (`src/lib/courses/requests/load.ts`): the people who
decide requests. Admins read every programme's; a programme's lead the
requests of the runs it names (`programmeLedBy`), less what one request's page
would not open for them (a group they facilitate, or an archived one); anybody
else, a run's track lead who is neither among them, `none`. Home's count and
the programme's head count the same.
`?run=<runId>` narrows the page to one programme, by the run it names (each
programme's head and its Overview's Requests card link there, with one count
from one read): of the rows the
reader is shown anyway, only that run's, counted again, with the programme
named at the top and "All requests" beside it. It never widens: a lead given
another programme's run, or an id that is no run at all, is shown nothing
and the programme is called "A programme", so nothing says whether it
exists. A message to the team or an access ask belongs to no run and is in
no programme's list. The Overview's count is the head's, so it is the
number of open rows behind the link.
Counts for waiting,
being handled and done this week (since Monday in London), and each row with
who asked, about whom, what, when and who has it. `loadRequestPage`, for the
people who decide it: the line now and whether it still says what was asked,
the reason, who finished the register and when, what approving does (the
line, the figures, nobody emailed), who has it and its history.

Messages to the team are an admin's: their own section of the Requests
page ("Something’s wrong, something else", `teamMessageRows`), their own page
(`loadTeamMessagePage`, `TeamMessagePage`), their own count in Home's line
("Somebody has sent the team a message."), and a reply as their `replied`
state, counted as done this week. A programme's lead the tree admits is sent
no row and drawn the calm "That request isn't here" on the page, for every
message but one kind: a message sent from an "asked again" card about a
course they stand as lead of, whose row, page, Take it and reply they have
as admins do, counted in their own Home line. See "Ask the team" below.

### Ask the team

A signed-in member sends the people running NAISI a message from
`/ask-the-team`, reached from the foot of every signed-in page (before
Anonymous feedback), from "Need something?" on a learner's programme page and
from the anonymous form's two pointers. Signed out there is nothing: the
public footer already gives the society's address.

- **The topics are only those whose flows exist.** "One week at another
  session" is a link to that programme's own form
  (`/learn/[runId]/another-session`), shown for a told learner's place on a
  live run, with "Which programme?" first for somebody holding two; it
  decides nothing. "Something’s wrong on the site" and "Something else" are
  written here, and "Access needs" opens its own short form (below).
  Changing group for good and a week with no session each add their own
  topic with their own flow.
- **The record** (`src/lib/firestore/courseTeamAsks.ts`): one `courseRequests`
  document of kind `team-message` with `runId: ""`, so it belongs to no
  programme and no reader of a run or of another kind sees it; its own
  status `replied`; the words up to 2,000 characters, shown as plain text;
  `replies` a list, though one reply answers a message and closes it today.
  It goes only with the account (`deleteCourseRequestsOf`).
- **The send** (`POST /api/courses/requests/ask`, `{ topic, words }`): view-as
  first, then signed out, then an approved account, then the body, then five a
  London day counted from the messages themselves in the send's own
  transaction (`askedByUid`, `askedOn`: two equalities, no declared index).
- **Staff** (`POST /api/courses/requests/[requestId]/team/take` and
  `/team/reply`): admins only, never their own message, one 403 for anybody
  below the bar a lead stands behind before anything is read, and the same
  403 for anybody else not admitted (below). A reply is one paragraph, no
  link, up to 600 characters, stored on the message and emailed
  (docs/notifications.md).
- **From an "asked again" card** (`src/lib/courses/teamAsk/course.ts`): the
  card's "Ask the team" opens `/ask-the-team?course=<run id>`. The page and
  the send route decide the course again from the sender's own records: an
  intake's course (a combined form's asks for nothing again), not being
  destroyed, on which they hold a live, told learner's place or facilitate a
  live group, and on which they have been asked for a piece again. Then the
  form says "Goes to NAISI’s admins and {lead}, who leads {course}.", and
  the message keeps the course in a field of its own, `aboutRunId`, never
  `runId`, so no reader keyed by a run finds it (the run's lists, counts and
  destroy). It keeps it only when the form NAMED a lead to the person and a
  lead still stands at the moment it is sent: the form sends back one yes or
  no, `namedLead` (true exactly when it drew "…and {lead}, who leads
  {course}."), and the send asks the same reader that names the lead to the
  form (`courseTheMessageKeeps`). With no lead standing the form says "Goes
  to NAISI’s admins." and sends `namedLead: false`, and the message keeps no
  course, so a lead named later, or between loading the form and pressing
  Send, never reads it. A missing or false value keeps no course (an older
  tab), and a true keeps none without a lead standing, so the value can only
  narrow who reads. Any other course is no course: stored, told and answered
  exactly as a message from anywhere else. An access ask never carries one,
  whatever its body says. Whoever stands as that course's lead when it is
  read (`programmeLedBy`, asked of the message's own course at every press,
  so after a change of lead the next lead reads it and the one before does
  not) lists it on the Requests page (one equality on
  `aboutRunId` for each run they lead), reads its page (with the person's
  place on that course alone, and nothing in its place when they hold no
  learner's place there, as a facilitator asked again about their own work
  does not), takes it and replies; nobody else does, and
  the lead of another course, a facilitator, a reviewer and a member are
  refused as for any message. A course that is being destroyed, or gone,
  has no lead who reads it (`coursesTheirLeadReads`, asked by the list and
  by every door): the destroy writes no term, so the intake may still name
  the run, and the message, which belongs to no run, outlives the destroy.
  Admins read it as any message. Who is emailed: the admins who switched it
  on, and every standing lead of that course whom the Requests page opens
  for and who has not switched off the same switch (on for a lead until
  they do), "Email me about messages to
  the team", which the Requests page
  draws, under a line of their own, only for a lead of a course such a
  message can carry (docs/notifications.md). It goes with the account; a lead's reply
  stays when the lead's account goes, as an admin's does. The course's
  leads are named to the person through `src/lib/courses/askAgain/lead.ts`,
  whose one line reads them.
- **The member's list** (`ownTeamMessages`, `askedByUid` and `kind`, two
  equalities, newest first in code): their own messages, "Waiting" or "Replied" with the reply in quotes.
  Requests about sessions and groups stay on the programme page, and the list
  says so.

#### Access needs

"Access needs" on the same form opens a short form of its own: "Only admins
read this: not your facilitator, not the programme's lead. We record each
time an admin opens it." It asks what would help and never why ("You don't
need to tell us why, or anything about your health."), with a tick, "You may
tell my facilitator what's needed, but not why", off unless ticked.

- **The record** is a `courseRequests` document of kind `access-needs`, shaped
  like a message (no run, gone only with the account, `waiting` then
  `replied`), with `change: { words, tellFacilitator, replies }` and an
  `opened` entry in its history. It goes through the same send route
  (`{ topic: "access", words, tellFacilitator }`) under the same five a day.
- **One module reads what was written**:
  `src/lib/courses/teamAsk/openAccessNeeds.ts`, behind
  `POST /api/courses/requests/[requestId]/team/open` (admins only, never the
  sender, view-as refused first), through the one store helper that takes the
  words and the tick out of the document (`accessNeedsWordsOf`,
  `src/lib/firestore/courseAccessNeedsWords.ts`, imported by the opening
  alone). In the transaction that reads them it writes a `courseAudit` row of
  kind `access-needs-read` (who opened it, whose ask by account id, the ask's
  id, when; never the words, the tick or the person's name) and the ask's own
  `opened` history entry. If that commit fails, nothing is returned. Every
  other reader goes through `normalizeAccessNeeds`, which has no field for
  either.
- **The guard** (`tests/ask-access-needs-boundary.test.mjs`) lists every file
  that reads the requests collection, and in each follows every raw document
  (`.data()` and every name bound to one) through the syntax tree: it may
  have a field other than `change` read by name, be tested, or be handed to a
  listed function (each a normaliser that checks the kind first, or a reader
  of another collection). A spread, a return, a log, a `JSON.stringify`, a
  `change` read in any spelling, a computed name or a raw document kept in an
  object fails. What it cannot see is a listed function changing what it
  does with a request's document; each is named with why it is safe.
  `tests/course-ask-access-needs.test.mjs` plants the words as a marker, runs
  every flow as every kind of caller, and searches the answers, the pages
  drawn (the request page, Ask the team, the programme page, the register,
  the roster, the overview), each email rendered as HTML and as plain text,
  the email log rows a real send writes, every log line and every stored
  document but the ask itself.
- **What each reader sees.** The Requests page: an admin's own section,
  "Access needs" tagged "Admins only", each row who and when, never the
  words. One request's page, for an admin: the person and their places, and
  "Open what Elena wrote" in place of the words; once opened, the words and
  whether the tick is on, held in the page alone and forgotten when the page
  is left. Under the reply box: "Keep the reply general. It is emailed, and
  other admins see it without opening what was written.", because a reply is
  on every admin's first render with no opening recorded. Home counts an access ask as a message to the team.
  The member's own list: "Access needs", the day and the state, never the
  words (there is no page of one ask for the member). A programme's lead, a
  facilitator and any other member: nothing, not even that one exists; the
  request page is the calm "That request isn't here".
- **The tick is passed to nobody by the site**: no email, no page of a
  facilitator's or a lead's. It is shown to the admin who opened the ask.
- **Take it and the reply** are a message's, through the same routes; the
  reply email is any message's reply word for word, subject and body, so
  nothing in it, its preview or its plain text says "access needs". The
  admins' alert names nobody ("Somebody sent the admins a message about
  access needs"), because its subject is kept in the email log, which
  outlives the account.
- **Deleting the account** deletes the ask with its words
  (`deleteCourseRequestsOf`). Each `access-needs-read` row stays, as each
  `access-requirements-read` row does at account deletion: the staff log is
  kept, holds no words and no name, and its `subjectUid` and `requestId` then
  lead nowhere.
- **Kept until the yearly clear-out, by hand.** Unlike an
  `access-requirements-read` row, which goes when its form is destroyed, an
  `access-needs-read` row belongs to no form and no run (`runId` "",
  `roundId` and `groupId` null), so nothing ever deletes one by itself, and
  nothing is meant to: as with every record about somebody who may have
  left, an admin clears them out by hand once a year. Each holds who opened
  an ask (uid and name), whose ask it was by account id, the ask's id and
  when. Find them with `courseAudit where kind == "access-needs-read"`
  (one equality); those whose `subjectUid` no longer has an account, or
  whose `requestId` names no ask, are the ones to weigh first.

### A group's attendance across every week

`loadGroupAttendance` (`src/lib/courses/groupAttendance/load.ts`), for the
group's page: the people by weeks, each cell as facts (the grid's own state,
the mark, online, saved, corrected, said in advance), the two counts per
person (in the room, online), and each column's facts (held, taken, finished
by whom and when, taken in whose place, how many lines corrected). Worked out
by the Attendance tab's own functions, so every page agrees. A facilitator
holding a place in their own group is listed with the facilitators, not among
the people; the facilitators' own row goes to admins and the people leading
the programme, and whether each was there only to admins and the programme's
lead (`readsFacilitatorRecord`). A facilitator reading it is sent neither.

### The pages

Nothing on any page changes a finished register without asking why.

- **The register** (`AttendanceGrid`, on `/learn/[runId]/group/[groupId]/register`
  and under the programme's group page). A finished column's lines are never
  tapped through: each opens a sheet (`src/features/courses/registerCorrection/LineSheet.tsx`).
  For the people who correct registers (`caller.corrects`) it is "Correct this
  line": who set the line and when, what it should say (every line but the one
  it says), why, "Save the correction"; nobody is emailed. For the group's
  facilitators it is "Ask for a correction" with the same choices and why,
  saying where it goes; a line with an ask waiting says what was asked and
  when, with "Withdraw the correction", and a decided ask says "Corrected by
  Sam at 10:05am, as you asked" or the decline with its reply (the reply only
  to the person who asked). A corrected line opens to its story. Under each
  finished line a word says "Corrected", "Asked" or "Declined". The column's
  head carries "Correct week N's whole column" (or "Week N did happen" for a
  column that says it didn't) for the people who correct registers, in place
  of the old switch, which stays only on a draft for the people who do not; an
  admin's session note on a finished register asks why. The Finish sheet says
  a change after Finish goes through an admin or the programme's lead, asked
  for from the line.
- **The column's sheet** (`ColumnSheet.tsx`): the four ways it can be wrong,
  why, and "Before you save" from the route's own preview, then one button
  that names what it does ("Correct 5 lines"). It didn't happen asks keep pace
  or push the rest back, and offers the group's notice with its count; the
  notice is posted through the updates route as the group's Change panel posts
  one, and is the only email anything here sends.
- **The Requests page** (`/admin/admissions/requests`) and one request's page
  (`/admin/admissions/requests/[requestId]`). In the admissions tree because
  its gate (`requireAdmissionsPage`) admits a programme's lead, who cannot
  open most of `/admin`; the admin strip lists it under Programmes. A run's
  track lead decides nothing: the list, its count and one request's page are
  not theirs, and the routes refuse them (the register lets them correct,
  with a reason).
  The page offers the person who asked neither Approve nor Decline. Home links
  to it while something waits (an admin's To do; a card under the lead's
  greeting, `requestsWaitingFor`, never in a view-as session), and so does the
  programme's head ("2 requests waiting"), narrowed to the programme as its
  Overview's Requests card is.
- **Attendance, all weeks**: the group's page's third tab, handed by the page
  only to admins and the programme's lead (never to somebody the register's
  gate answers as the group's facilitator, a lead who runs the group
  included). Cells in words with "Corrected", the two counts, a correction
  from any finished cell and the column's menu, and the facilitators' own row
  with whether each was there only when the loader sends it.
- **A member's own sessions**: under the marks, "Week 1, Wed 4 Nov: corrected
  on Tue 10 Nov." for each corrected line, and nothing about who or why.

### Deleting an account, and reverting

`corrected.<uid>` goes with the account, key by key, as `records` does; the
`byUid` naming who corrected somebody else's line stays. Requests go with the
account, as the privacy policy keeps them "while your account exists": every
request the person asked and every request about them is deleted
(`deleteCourseRequestsOf`, one equality on `askedByUid` and one on
`subjectUid`, so no index). A request the person only took or decided stays,
naming them by an id that no longer resolves. The group's history rows stay,
as every `courseAudit` row does on deletion, and a correction's `requestId`
then names nothing. The run's destroy drains requests by `runId`.

Every field is optional and server-written. Code from before this ignores
`corrected`, the audit rows' `sessionKey`, `toSessionKey` and `requestId`, and
`courseRequests`, and reads every register as it is: a corrected line is a
line, a moved or cleared register a register that is not finished. Requests
still waiting would have no page, so decide them first.

## The register on an intake's course

A register on a course an intake names is taken one line at a time, with six answers, and each choice saves itself: there is no Save button. A register on a course of the older combined form is taken exactly as before, by the register's own route and grid, and nothing below applies to it.

### What is stored

Everything is on the register document that already exists (`courseAttendance/{runId}__{groupId}__wNN`, closed to every browser). Nothing new is a collection, a rule or an index.

| Answer | `records[uid]` | Beside it |
| --- | --- | --- |
| Here | `present` | `online[uid]` false, or true while "Held online for everybody" is on |
| Late (about 15 minutes, about 30 minutes, an hour or more) | `late` | `lateBy[uid]` 15, 30 or 60 |
| Left early | `left-early` | |
| Joined online | `present` | `online[uid]` true |
| Not here: told us beforehand | `excused` | `excusedInAdvance[uid]` only when the person told us on the site |
| Not here: no word | `absent` | |

- `shape: 2` marks the register as an intake's. It is written by the register's first save on such a course and never taken away; every reader that tells the six answers from the older five marks asks the stored value, never the run. A register on an intake's course already taken the older way keeps the older way.
- `lateBy` is kept beside `late` alone. The line route, the register's own save and the corrections of a finished register delete it with any other mark or a clear, and a Late written without minutes over a line that was not Late deletes an entry left beside the old mark, so it is never read back as the new Late's. Writers that do not know how late (an approved request to be excused, Can't make it, and the column correction's clear and It didn't happen) can leave an entry beside another mark; the document's reader drops it, and the next of those writes takes it away.
- `lineNotes[uid]` is `{ text, byUid, at }`, at most 500 characters of plain text. Saving empty text deletes it. These notes are apart from the older notes about named people (`participantNotes`), which stay on the older registers with their own readers.
- `heldOnlineForAll` is `{ byUid, at }` or null. Switching it on sets `online` true on every line that says the person came, in the same write; off sets them false. Every figure still reads `online` alone. A register on an intake that holds its sessions online, or for a session that is online for everybody, starts with it on, written by its first save.

### Who saves and reads what

The route is `POST /api/courses/groups/[groupId]/attendance/line`, behind the register's own gate (the group's live facilitators, somebody given that session while it holds, the people leading the programme and admins), and the view-as guard first. Each body saves one thing: `{ sessionKey, line: { uid, answer, lateBy?, seen, note? } }`, `{ sessionKey, lineNote: { uid, text } }`, `{ sessionKey, heldOnlineForAll }` or `{ sessionKey, everyoneElse: true }`. A line's `answer: null` clears it back to no answer (its mark, where they were, how late and its stamp go), with the same stale check. A `note` beside the answer is saved in the same write as it, so the two land together or neither does.

- The rows a save may name are the caller's register rows: somebody asked to accept their group and not yet accepted is a row for the course's lead and admins only.
- Every one of the six answers, "Not here: told us beforehand" included, is set by everybody who takes the register. The older rule (only an admin or the programme's lead marks excused) stays for every older register.
- A note on a line is written and read by the group's facilitators, the person given that session (for that session's register alone, while the grant holds), the course's lead and admins (`readsLineNotesAt`, one predicate asked for one session by every door). A run's track lead by that alone reads none, and the register's GET sends the key to nobody else. Anybody else is refused in one sentence: "Notes on lines are for the people running this session, the course’s lead and admins, so this wasn’t saved." A note is never shown to the person it is about or to their group: a reader who holds a place in the group (a facilitator who also takes part, or the person given the session) is sent their own line's answer and never its note, and nobody writes, changes or takes away the note on their own line. On a register of this kind the older notes about named people leave out the reader's own line the same way; an older register answers as it always has.
- One save a line, in order: each line save carries `seen`, the line's stamp as the page last saw it (null for a line never set). A save whose line has moved on since is refused with 409 and the line as it is now, and nothing is written.
- A save by somebody who is not one of the group's facilitators can take the register in their place, exactly as the register's own save does.

### What counts as set, Everyone else is here, and Finish

- A line with a mark is set. A line with no mark also counts as set when the person said on the site they are joining online (it reads as Joined online), or when they run the session and hold a place in the group (one of its facilitators the register does not record as not there, or the person given the session; it reads as "Counted as here").
- "Everyone else is here" writes Here (online while held online for everybody, or when the person said they are joining online) on every line due at the session that is not set, and writes the counted lines as what they count as. Who is due at the session is the one rule's answer (`isDueAt`, which the register's loader asks of each row's place, `RegisterRoster.dueHere`), never worked out again. Somebody of the group with a place at another group's session that week keeps a line here that says where they are going: the register's GET names it (`elsewhere`, for that session earlier or later in the week, with `went` once that session's own register records them as having come). Everyone else is here leaves that line and Finish does not wait for it. The person taking the register may set it to an answer that says they came here (Here, Late, Left early or Joined online), once this session has started (before then it is refused, "{First name} has a place at {group} on {day}. You can set this line once this session has started.", and nothing is written), and only when the line's body says they were asked and said yes (`givesUpPlace: true`). Without that the route answers 409 with the question ("{First name} has a place at {group} on {day}. Marking them here gives that place up, and the register can’t give it back. Mark them here?") and `elsewhere: { uid, groupName, dateKey }` for the page to ask it, and writes nothing; on any other line the key is ignored. Said yes, in the same transaction their place at the other session that week is called off by the visit's own writer (`callOffIn`, with its history rows on both groups and its rollup), nobody is emailed, and the other session's register no longer lists them. Any other answer, or a note, on that line is refused and nothing is written ("{First name} has a place at {group} on {day}. Set this line only if they came here."), and so is any answer once the other session's register records them as having come there. A visit called off while the line was being saved answers as a line that changed since it was opened. Any other answer that says somebody came reads their place again inside the save and is refused the same way when they are no longer due at this session (a visit arranged meanwhile), so no line says they came to two sessions.
- Finish is the push, stamping what it always stamped. On a register of an intake's course it is refused with "{n} lines to set." while a line due at the session is not set, counted among the rows the presser may set, and it writes the counted lines as marks in the same write, so a finished register stores every line. Who is running it is asked of the record of whether each facilitator was there as Finish leaves it: a facilitator Finish records as not there is not counted as here. A refused Finish uses up none of the presses an hour allows. A register on a course an intake names that is stored as neither kind yet (nothing on it taken the older way) is finished as an intake's, as the register's GET reads it: Finish asks whether an intake names the run, never the stored shape alone, so a register whose every line counts as set finishes, and Finish, as its first save, stores the kind (and held online for everybody where the line route's first save would switch it on). What Finish emails is the push's own decision, as before.

### Corrections

A facilitator's request, the lead's or an admin's correction of a line and an approved request carry how late beside Late (`lateBy` on the request's line and on a correction's marks). It is kept only on a register of an intake's course: on any other register an ask drops it, as a correction does, and a request stored before this reads as it always did. A correction and an approval treat Late the same way: minutes given are written, and Late with none keeps the minutes the line had. The history row keeps how late in its before and after values and in its sentence. The column correction "these lines belong to another session" carries, on a register of an intake's course, how late beside each moved Late line, the note on each moved line and "Held online for everybody" to the session the lines belong to, which is stored as that kind too, and takes them off the one they were on (held online for everybody stays on the emptied register too where it would start that way: the intake holds its sessions online, or the session is online for everybody). It is refused, writing nothing, where a moved line and its line on the other session both hold a note ("{n} of these lines already have a note on that session. Remove one of the two notes, then move them."), and its preview's `targets` says so for that session. An older register moves exactly as before.

### What the GET adds

Only while a column is of the new kind, so the answer about every other register is as it was: `shape`, `lateBy`, `lineNotes` (to its readers alone), `heldOnlineForAll` (`at` null for a column not taken yet that its first save will switch on), `elsewhere` and `running`. With `lineNotes`, to the same readers, `noteReaders`: for each such session, who else reads a note on a line by first name (the course's lead, and the person given that session while it is theirs); the group's facilitators and the admins are said by role.

### Not here

The register's export to a spreadsheet keeps today's columns: no note on a line, and no minutes late. The page that draws these answers is built separately; nobody sees a change until it is.

Account deletion clears the person's `lateBy` and `lineNotes` keys on every register by `FieldPath`, with the register's other maps. Who wrote a note and who switched a register online stay as ids, as `setBy` does.

## A facilitator's session report

Privacy policy v15's "Session reports": two minutes on a phone straight after
the register. How the session went (1 to 5, the one answer it needs), what
went well, what didn't, what seemed unclear (the week's parts and "Something
else"), who engaged well and what made each of them stand out, who seemed not
to have done the readings, who might need a hand and a word about each, and
anything for the programme's lead or admins. It is a course record of its
own, not a survey and not a note: the register's notes about a named person
stay exactly as they are beside it.

### Who writes, and when

- **Each of the group's live facilitators writes their own**, at
  `/learn/[runId]/group/[groupId]/report?session=w03`. Two co-facilitators
  write two reports, and neither reads the other's. The programme's lead and
  admins write none; the page sends anybody but a live facilitator of the
  group (an admin included) to the run's home.
- **The way in** is the register: once the session its foot is about is
  finished, the foot says "Next: two minutes on how it went." to the group's
  facilitators. With no `?session=` the page takes the latest of the group's
  sessions that has started.
- **It is open** from the session's start until the group's next session
  starts (the next one held and dated), and can be changed and sent again
  until then; after the group's last session, for a week from its start. A
  session called off through "Change a session", one with no date, and one
  the register says did not happen have no report. Sending again replaces the
  answers and keeps when it was first sent.
- **People are picked, never typed**, from the session's register as the
  group's facilitators see it (the people Publish has told): who engaged well
  and who seemed not to have done the readings from those it has down as
  present, late or left early; who might need a hand from everybody on it.
  Never the group's facilitators, even one who holds a place. The route
  refuses anybody else in a sentence rather than dropping them.
- Nobody is emailed or told.

### Who reads

- **On an intake of a per-course term**, its leads (the lead and its
  co-leads, while they stand) and admins read the reports
  on its Feedback tab, From facilitators (`.../programmes/[programmeId]/feedback/facilitators`,
  the tab's gate, `openFeedbackTab`): a week at a time, a card a report with
  part two alone (never part one's notes about people), an older report of
  the eight questions as the card below, and each session of the week that
  has ended with no report on it (docs/surveys.md, "The Feedback tab on an intake"). The
  reports page below still opens for an intake, whole, with part one's notes
  about people, for the links that lead to one report.
- **The programme's lead and admins**, on the programme's Surveys tab, its
  Facilitators' reports view (`.../programmes/[programmeId]/surveys/reports`,
  the tab's own gate, `loadHubProgrammeRun`, an intake's as a programme's):
  every report of the run, week by week, newest first, each whole with its group, its writer, its session's
  day, when it was sent, and the people it picks by their whole names. The
  tab's Overview names nobody: it counts each week's reports, their average
  for how it went, the parts they named beside the check-ins' and the
  sessions held so far that a report is about (`countRunReportsByWeek`), and
  leads to the week on this page.
- **The writer**, their own report, on their page: in the form while it is
  open, read only once it has closed.
- **Beside a written answer** (the reading view of the person's week behind
  both its doors, beside an answer its readers may read; the written answer's
  review page, which showed them before, is retired and its addresses forward
  there): what that week's reports say about
  the person whose answer it is,
  and nothing else of a report: who engaged well and why, who seemed not to
  have done the readings, who might need a hand and the word about them
  (`src/lib/courses/sessionReports/beside.ts`, `readReportLinesAbout`). The
  programme's lead and admins see every report's lines, each under its
  writer's first name ("A former facilitator" once the writer's account is
  gone); a facilitator of the person's group sees only the lines of the
  reports they wrote ("From your session report"), never a co-facilitator's,
  whose report is not even read for them (`writerUid` equality, where the
  lead's and admins' read is `aboutUids` array-contains). Read only once the
  page's gate lets the reader review the answer; nobody sees what a report
  says about themselves, and nothing is emailed. The card sits between the
  feedback and the ratings for the team, says "Not shown to Chloe", and is
  not drawn when no report says anything about the person.
- Nobody in the group and no other facilitator reads a report on the site. A
  person can ask for what is written about them (see below).

### Records

`courseSessionReports/{runId}__{groupId}__{sessionKey}__{writerUid}`, one per
writer per session (`src/lib/firestore/courseSessionReports.ts`): the run,
group, session, week and writer; `answers`, keyed by the questions' fixed ids
(`how`, `wentWell`, `didnt`, `unclear`, `engaged`, `notRead`, `needsHand`,
`forLead`), everybody picked as `{ uid, note }` or a uid; `aboutUids`, every
uid the answers pick; `parts`, the week's parts as they read when it was
sent (the group's own copy of the week first); `sentAt` and `updatedAt`.
Written only by `PUT /api/courses/groups/[groupId]/session-report` (view-as
refused first, the body checked before anything is read), read only on the
server through `src/lib/courses/sessionReports/`, and refused to every
browser by the rules. Every read is one equality or one `array-contains` on
one field, so nothing needs a declared index.

**It is never filed in the notes kept about a person.** Nothing under
`src/lib/memberNotes/` or the member notes routes reads a report, and
`tests/course-session-reports.test.mjs` lists every file that addresses the
collection and every caller of its readers, both ways.

### A copy of somebody's data, and deleting an account

- **A copy** of somebody's data includes every entry about them: find the
  reports with `aboutUids array-contains <uid>`, and their line in `engaged`,
  `notRead` and `needsHand`. Names typed into the free-text answers can't be
  found that way; read those by hand, and leave out what is about somebody
  else where the policy says we may.
- **Deleting an account** (`clearSessionReports` in
  `src/lib/firestore/accountDeletion.ts`) takes the person out of every report
  that picks them (their line, why they stood out, the word about them), and
  keeps the reports the account wrote for the lead and admins with no writer
  at all: each moves to an automatic id, since its own id names its writer,
  with `writerUid` cleared, as a register keeps the notes on it. The page
  then says "A former facilitator". Names typed into a report's own words
  stay, as they do in a group's notes.
- **Destroying the run** deletes every report on it; the destroy dialog
  counts them as "Session reports".

### Deploy

`firestore.rules` gains `match /courseSessionReports/{reportId}` refusing
every browser. Deploy the rules after merging. No index, no storage rule, no
job and no setting.

## Reading coursework: reflections with names, and the Coursework tab

Owner decision, 30 October 2026. Staff read what people write WITH their
names; only the page where a facilitator picks lines to read out in the
session stays without. Privacy policy v12 already says a person's
reflections are read by their group's facilitators, the programme's lead and
admins, and promises no names only on the read-out page.

### Who reads which reflections, and where

Reflections are read with names on the two reading pages (Fri 13 Nov 2026):
the page of one question across a group, a reflection at a time, and the
reading view of one person's week. Who reads whose is the one gate on whose
work (`readableInGroup`, see "One question, the whole group" below).

- The group's live facilitators: the page of one question on the group's
  side, `/learn/[runId]/group/[groupId]/question?week=N&first=reflection`,
  linked as "Read them with names" from the group page's review queue and
  from the read-out page. The group's FELLOWS only, each answer under the
  writer's name by the names rule (`nameForViewer`: a facilitator on the
  committee is shown the whole name, one who is not, the name people go by)
  with when it was last written, how late and, where they differ, the
  question when it was written and the answer as it stood at the session; a
  fellow with nothing written says so. Never a facilitator's own
  reflections and never a private note. Under a reflection, who reads
  reflections with names and "Pick lines to read out", for the readers the
  read-out page admits (its facilitators and admins).
- The programme's lead and admins: the same page on the programme's side,
  `.../programmes/[programmeId]/question?group=&week=&first=reflection`
  (from "Read them" on the lead's view of a group's week), and on the group's
  side where the run's layout admits them. The group's facilitators' own
  reflections are listed too, each marked "Facilitator", with the line saying
  who reads them ("Only you and admins read these. They’re never read out.").
- An ARCHIVED group, behind its door: admins bypass archiving, and the
  group's reflections with names, which the page of one question replaced,
  showed an admin its fellows' reflections under their names in the weeks the
  group taught, and nothing else of theirs. So, for an admin alone
  (`archivedGroupFellows`), the page of one question lists the archived
  group's fellows on a reflection in a week the group teaches: each
  reflection under its writer's name, with when it was saved, how late, the
  words as they stood at the session and the question as it was when
  written, and "Nothing written yet" for a fellow with none. Nothing else of
  theirs: they are not listed on a fill-in box, on the written answer or in a
  week the group does not teach; their names lead nowhere, since the reading
  view of one person's week refuses them as it always did; no "Not told
  yet", no read state, nothing named to the first-read route; and the week
  the page opens on by default counts only those reflections. Its
  facilitators' own work is listed to the lead and admins as it always was
  there. The programme's lead reads only that there, never a fellow's, and
  everybody else is sent to the run's home, as before. The group's page,
  which an admin alone opens on an archived group, still shows its one week's
  boxes, ticks and notes as it always did, and names nobody to the first-read
  route.
- The read-out page, `/learn/[runId]/group/[groupId]/reflections`, is
  unchanged: words only, in the order of the words, no name, no time. Its
  loader (`loadReadOutWeek`) and component (`ReadOutView`) carry no name
  beside an answer for anybody, no uid and no row id, and it names nothing to
  the first-read route; `tests/course-hub-facilitator-week.test.mjs` fails if
  it ever draws a reading page's layout, and `tests/course-question-view.test.mjs`
  if anything it imports can draw the beacon.

### The older pages' addresses

Three older pages are retired (Fri 13 Nov 2026), and each address forwards,
worked out from the address alone (`src/lib/courses/coursework/forwards.ts`,
a `redirect` from the page, nothing in `next.config.ts`). The forwarding page
reads nothing and asks nobody anything, so it tells nobody whether a run, a
group or a person exists; the page it forwards to answers with its own gate,
as it does for anybody who typed its address. Only an id or a week number is
carried over: anything else is left out and the new page opens its own
default. An address already sent, in an email or on Home, keeps working.

- The written answer's review page, `.../programmes/[programmeId]/written`
  and `/learn/[runId]/group/[groupId]/written`: with a person
  (`?week=N&person=<uid>`), the reading view of their week on the same side,
  at the written answer (`.../coursework/<uid>?week=N#reading-answer`);
  without one (`?group=&week=`), the page of one question across the group
  at the week's written answer (`question?...&first=answer`).
- The programme's reflections with names, `.../programmes/[programmeId]/reflections?group=&week=`,
  and the group's, `/learn/[runId]/group/[groupId]/reflections/names?week=`:
  the page of one question across the group at the week's first reflection
  (`question?...&first=reflection`).

`first=answer` and `first=reflection` ask the page of one question for the
week's written answer or its first reflection without its id; a question
named wins, and a week that asks no such question opens on its first.
The review page's loader (`loadWrittenReview` in
`src/lib/courses/writtenAnswers/reviewPage.ts`) stays only as the reader
behind This week's work's Written answer column, and works out that column's
lists of people alone: it opens nobody's answer, and reads no rating, no
Pangram reading, no session report's lines and no earlier wording of a
question. On the programme's side the lead and admins still choose the group
on the page of one question (see "One question, the whole group").
What changed for anybody, persona by persona: the lead now opens the group's
reflections with names from the group's side too (the page of one question
admits the lead there; the older page sent the lead to the run's home); an
admin reading them from the group's side now sees the facilitators' own,
marked, as on the programme's side; a person named in an address whose week
the reader may not read is no longer swapped for another answer (the
reading view sends the reader to the run's home); and a reviewer on the form
is told the Coursework tab, not the Attendance tab, is the lead's and an
admin's.
- Reflections get no "read" mark and no reply. Written answers keep their
  own feedback flow.
- Reflections and fill-in boxes are read as they are typed (privacy v17). A
  WRITTEN ANSWER is not: its words, and its count of words, reach the review
  page, the review queue, the Coursework tab, a person's page and Claude only
  as `readableAnswer` hands them: before the session the person is due at,
  the words as LAST SENT (a change since is not read until it is sent again);
  once that session has started, the latest words, sent or not (see "The week
  stays open" below). `tests/course-written-answer-readers.test.mjs` walks
  the tree for every reader of an answer's words.

### The Coursework tab, `.../programmes/[programmeId]/coursework`

For the programme's lead and admins (the Weeks tab's gate,
`loadHubProgrammeRun`, a programme on a combined form or an intake of a
per-course term); a reviewer is told it is theirs. A row per person holding
a place (on a combined form the People tab's set; on an intake its places
held, sent or given by its run alone, `hubPlacesOn`; in a group or not
yet), anybody else placed in one of the run's live groups, and each
facilitator, marked as facilitating;
grouped by group, each group's head naming its facilitators. A column per
week of the run's plan written as blocks, read in the week the person reads
(their group's copy once Publish has told them their group, the run's own
week before that). The loader is `loadCourseworkTab` in
`src/lib/courses/coursework/tabLoad.ts`; its rules are pure, in `model.ts`
and `overview.ts` beside it.

**A cell says one thing, in words** (`cellStateOf`): "Done", "Done on time"
or "Done late" (with how late), by the one meaning of done every page uses
(`weekDone`: every tick its tasks count is ticked, the person's own pathway
reading among them, and either the old Submit was pressed or every box its
tasks count is written and every answer it counts sent), against the session
they were due at; "Joined late" for a week before they were told their group;
"Opens Thu 12 Nov" for a week not begun for them, the first day of its slot on
the calendar of the group whose weeks they read (`weekOpensOn`, the day
`currentWeekFor` first anchors to it, which also decides whether a week has
begun); otherwise "Started" where they have done anything in it (a tick, a
reflection, a box, an answer begun) and "Not started" where nothing. No counts
are drawn: the reading view one click away has them. The whole cell opens the
reading view of that person's week; the name opens the person's page ("A
person's page, for the team"), or, for somebody holding no place, the reading
view. Never anybody's words in a cell.

**Beside the state, up to three flags**, each only where it is true, and only
for a reader who may read that person's work (`writtenReviewRole` over the
person's seat, the gate the first-read route asks): never on the reader's own
row, an admin and the lead included, and to the lead never on a placement
Publish has not told. "Not read yet": something of the week its readers may
read in full is unread, by `readStateOf` (see "When an answer was first
read"; a box counts only for a reader the boxes' gate admits). "No feedback
yet": the week's written answer may be read, holds words and has no feedback
from anyone. "Changed since feedback": the person changed it after the newest
piece of feedback on it, decided by that newest piece alone
(`changedSinceFeedback` in `src/lib/courses/feedback/model.ts`), so feedback
written on the new words takes the flag off. The page is handed whether each
flag is true, never a time anything was read and never who read it.

**Filters, one at a time, as plain links, each with its count** of the people
of the chosen group: Everyone; Week not done (a week that has begun for them
and is not done); Late (a week done late); Not read yet; No feedback yet;
Changed since feedback. Their addresses are `?notdone=1`, `?late=1`,
`?unread=1`, `?waiting=1` and `?changed=1`, so the two kept from before still
open what they opened; of two asked for, the first in that order. The group
filter is its own row of links: All groups, each group, Not in a group yet.
"Read one question" opens the page of one question across the chosen group
(the first group when none is), on the week the tab is on. A key to the words
sits above the table.

**At phone width** the table gives way to one week at a time: the week the
address names, else the newest week that has begun for anybody of the chosen
group, as a list of its people with each one's state and flags, and the way to
the week before and after. The table scrolls inside its own card on a wide
screen; the page never scrolls sideways.

A placement Publish has not told is shown to admins alone (marked "Not told
yet"); the lead sees that person under "Not in a group yet".

Everything above is the tab of a programme on a combined form. **An intake of
a per-course term is drawn the grid instead**, described next.

### The Coursework tab of an intake: the grid

The page reads the term's kind (one read of the term, which says nothing to
anybody), then asks the tab's one gate in either branch (`openCoursework`, so
the same people reach it and everybody else is answered as before): a
combined form's programme keeps the table above, its flags,
its filters and "Waiting for feedback" exactly; an intake is drawn the grid
(`loadCourseworkGrid` in `src/lib/courses/coursework/gridLoad.ts`, its rules
pure in `grid.ts`, its words in `gridWords.ts`, the components in
`src/features/courses/coursework/grid/`). For the course's lead and admins
only, as the tab always was; a facilitator, a reviewer and the lead of
another course never reach it.

**Rows**: a row a group (its name and weekly time; pressing it opens or
closes its people), then its people, the group's facilitators first with
"Facilitator", then "Not in a group yet". A group starts open when somebody
in it has something to read in the reading list's week, or when a filter or
a group is chosen. **A cell is the week's one word** (`weekCellOf` over
facts from `pieceFactsOf`, for the copy of the week the person read and the
session they were due at): Sent, Late, Changed, Read, Started, Not started,
and, once asks for a piece again are read here, Asked again and New version
in. A week not begun for them with nothing in is an empty cell. The whole
cell opens the reading view at that person and week (`.../coursework/[uid]
?week=N`); the name opens the person's page. The team's read marks are read
(`readMarksOf`, `pieceMarksOf`) only for somebody whose work the reader acts
on (`writtenReviewRole`): never the reader's own row, which shows what its
owner handed in, opens nothing and is left out of the counts. Never a
point-out, never who marked what, never a word anybody wrote.

**A group's row** counts its participants without the facilitator, week by
week: "{n} to read" for the reading list's week or an earlier one with
something to read; "{n} of {m} sent, all read" once all of it is read;
"{n} of {m} sent" otherwise, and always for a week still being written.

**The head reads the reading list's week**: the newest week that asks for
something to be handed in (a written answer, a task or a link box) and whose
last session, across every live group's own calendar, has ended. A week of
reflections or readings alone is never on the list, so the head and Home
never say "0 of 0 read". A group with no weekday or time set has no dated
session and holds no week back; while no live group has one, nothing joins
the list: the head says "Nothing to read yet.", Home draws no card, and every
cell still opens its week. "Week {n}: {r} of
{m} read", then what is to read ("{t} to read: {a} sent in time, {b} sent late
and {c} changed after feedback.", a part with nothing in it left out, new
versions in a part of their own) and "{d} asked again." Read is Read and
Asked again; to read is Sent, Late, Changed and New version in; people, one
word each (`weekCountsOf`). "Start reading" opens the reading view at the
first person to read: a new version first, then whoever has waited longest
(the oldest version of what they handed in that is still to read). While a
later week has begun, "Week {n} is still being written: {s} of {p} sent. It
joins the reading list after {day}’s session, and any of it can be read
now." Before any week is on the list: "Nothing to read yet." A week joins the
list only by the clock; anything sent opens from its cell before that.

**Filters, one at a time, as plain links, each with its count** of the
chosen group's people on the reading list's week: Everybody, To read, Late,
Changed, Asked again (`?show=to-read`, `?show=late`, `?show=changed`,
`?show=asked-again`), and the group links (`?group=<id>`, `?group=none`).
Under the grid, "A group’s row counts its participants without the
facilitator. The totals at the top count all {n}.", then what the words mean
(the eight lines of `KEY_LINES`). At phone width the grid gives way to one
week at a time (`?week=N`, else the reading list's week), each group with its
count for that week and each person with their word. For an admin, Claude's
best answers and Pangram stay under the grid, as they are under the table.

**The feedback emails** move here for an intake (an intake has a Home in
place of the Overview), beside the head, once anybody has saved feedback on
the run: "{n} people have feedback waiting that they haven’t been told
about." For an admin, "Send feedback emails to {n} people" opens today's list
of what is owed (`FeedbackToSend`, `loadFeedbackBatch`), with its test to
yourself first and the count on its own send; nothing about the send, its
test rule or its route changes, and nothing emails until that send is
pressed. The lead reads the count and "An admin sends these emails."

**There is no "Waiting for feedback, oldest first" on an intake**: the
reading view's own list of who is left replaces it.

**Home's "Work to read"** (`loadWorkToRead`, the same gate and the same
reading) is drawn on an intake's Home once a week is on the reading list:
"{t} to read", "{b} sent late", "{c} changed", "Week {n}’s work. {r} of {m}
already read." and "Start reading", opening where the tab's does.

### Waiting for feedback, oldest first

On a combined form's programme only. Under the table, one list for the reader: every written answer of the people
of the chosen group that this reader may review (never their own), that its
readers may read and that holds words, with no feedback from anyone or changed
since the newest feedback (the same rules as the flags). Not bounded by any
date: it is the complete list. Oldest first, by when it was first sent (one
never sent and read since its session: when that session started), or, for a
changed answer, by when the words its readers read were saved. Each row: the
person's name (opening their page), "week N written answer", when it was sent
("· late" where it was late), never sent and read since the session, or
"Changed since feedback" with the day, "Not read yet" where the answer is,
and "Read", which opens the reading view at the answer (`#reading-answer`).
Ten are drawn, with "Show all N" (`?list=all`) when there are more; with none,
one sentence says so. A reflection or a fill-in box is never on it: nobody
gives feedback on one alone.

### One person's week: the reading view

One person's coursework is read one week at a time, from two places, both
drawn by one loader (`readPersonWeek` in
`src/lib/courses/coursework/readingLoad.ts`) and one page
(`src/features/courses/coursework/ReadingView.tsx`):

- **The programme's side**, `.../programmes/[programmeId]/coursework/[uid]?week=N`:
  for the same two, and only for somebody who is a row of the tab (otherwise
  a calm not-here page). Previous and next are the people of the same section
  of the tab.
- **The group's side**, `/learn/[runId]/group/[groupId]/coursework/[uid]?week=N`:
  the group's reading pages' gate (its live facilitator, the
  programme's lead, an admin), then, for the person named, `reviewableIn`
  (`writtenReviewRole`): a facilitator never reads a co-facilitator's own
  work, and nobody reads their own. Anybody else goes to the run's home.
  Previous and next are the group's people this reader may read, by name.

With no week named, it opens the newest week the person has anything in,
else the newest that has begun on their group's calendar, else the first.
It shows the week's title, the week's state in the group page's words, when
the group met, the readings with when each was ticked, each reflection and
box under its question with when it was last saved and how late, the written
answer as its readers may read it, under its question with its range of
words, with where it stands ("No feedback yet", "Feedback given"), how many
words, when it was sent and how late, or, staff only, "After its deadline"
(first sent after its own deadline but before the session), for an admin
Pangram's last reading of it beside that (read as it is kept, never sent to
Pangram; never for the lead or a facilitator, and nothing when it was never
checked), when the words shown last changed and how late, that the person has
changed it since sending it while its readers still read it as sent, the
question as it was when the answer was written and the answer as it stood at
the session, and beside it the feedback on it,
what the week's session reports say about the person (their own lines and
nothing else of a report: every report's for an admin or the lead, the lines
of the reports a facilitator wrote for that facilitator, never a
co-facilitator's, and nothing on the reader's own page) and, for an admin or
the lead, the ratings for the team (for an admin, Claude's draft grade while
the words graded are the words read, once that admin has saved their own
rating of those words), the feedback on the week as a whole,
the sealed prediction's row for an admin (opened through its own route,
which records the opening first), and the private notes on the material
where `privateNotesOf` allows: the group's facilitators and admins, never
the lead. An answer changed since the version a piece of feedback was about
shows both versions, what changed struck through and underlined and said in
words; the change is told against the words its readers read, so before the
session a change not sent yet is no change to them. A week with nothing in it says so, when the person was last reminded,
and offers the group's own Remind for that one person and week. A run with no
week written as blocks keeps the person's page, with the column below.

The programme's side keeps the column for the notes the team keeps about a
person: for an admin, with Claude's draft and Pangram; for the lead, only the
notes kept for leads (see "Claude and Pangram on coursework, and the notes the
team keeps"). Survey answers never appear on the tab or the page.

It is reached from each cell of the Coursework tab, each name in the week's
people on the programme's page for a group, each name and each "Write
feedback" in Feedback to write and This week's work's Written answer column
(at the answer) on the facilitator's group page and the programme's page for
a group's week (only where its own gate would admit the reader), Home's
"Write feedback" for a facilitator, the strongest and weakest answers of a
week's review, the page of one question across a group, and every address of
the retired written answer's review page that names a person.

### One question, the whole group

The same week read the other way: one question, asked once at the top, with
every person of one group this reader may read and their answer to it in
full, in the group's order. One loader (`loadGroupQuestion` in
`src/lib/courses/coursework/questionLoad.ts`) and one page
(`src/features/courses/coursework/QuestionView.tsx`), from two places:

- **The programme's side**, `.../programmes/[programmeId]/question?group=G&week=N&question=ID`:
  an admin or the programme's lead (`openLeadDoor`), any live group of the
  programme's run, as the programme's other pages about one group are
  addressed. The lead chooses the group on the page, as the retired review
  page let them: under the title, with the Coursework tab's Group filter's
  look and words, a plain link per live group of the run in the one order
  the tabs list them, each keeping the week, the question and the filters the
  address named, the one shown marked (`aria-current`). With one live group
  there is nothing to choose and none is drawn.
- **The group's side**, `/learn/[runId]/group/[groupId]/question?week=N&question=ID`:
  the reading view's own gate on that side (the group's live facilitator, the
  programme's lead, an admin); anybody else goes to the run's home. No choice
  of group is drawn here: a facilitator's page is the one group's own.

Whose answers it lists is `readableInGroup` (`reviewableIn`, so
`writtenReviewRole` person by person): a facilitator their group's fellows,
never a co-facilitator's own answer; the lead and admins the facilitators'
own too; nobody their own. A fill-in box only for the people `boxesReaderFor`
admits. With no week named it opens the newest week anybody listed has
written in, else the newest that has begun for the group; with no question
named, the week's first of the kind `first=answer` or `first=reflection` asks
for (what the retired pages' addresses forward to), else the week's first.
Previous and next step through the week's questions
in its own order: its reflections, its fill-in boxes and its written answer.

Each person shows their answer in full (a written answer as `readableAnswer`
hands it: before their session the words as last sent, once it has started
the latest), when it was written or sent, Late, "Not sent yet" for an answer
never sent, "Nothing written yet" where there is none ("Joined late" beside
it for somebody told their group after that week's session), and the way to
their week at that question. What the retired written answer's review page
and the reflections with names showed of each answer is here too, with the
same words: on the written answer the question's range of words and, staff
only, "After its deadline" (first sent after its own deadline but before the
session); under any answer the question as it was when the answer was
written, where reworded since, and the answer as it stood at the session,
where it has changed since; under the rows, for the lead and admins when a
facilitator's own answer is listed, who reads a facilitator's own work; and
on a reflection on the group's side, for its facilitators and admins, who
reads reflections with names and "Pick lines to read out". Two states, at a glance and apart: "Not read yet"
until somebody on the team has opened the answer (see below), and, on the
written answer, which alone takes feedback, "No feedback yet", "Feedback
given" or "Changed since feedback" (the newest piece of feedback on the
answer is about earlier words than the words shown, `changedSinceFeedback`,
with "See what changed" leading to both versions on the person's week). Beside a written answer: the feedback on it with who wrote it
and when, the existing writer behind "Add feedback", and for an admin or the
lead the rating for the team. No draft grade is shown on this page. Filters,
each with its count of the people this reader may read: everybody, not read
yet, no feedback yet (on the written answer) and late, any of them together.

The switch "One person, one week" and "One question, whole group" is drawn on
both pages, landing on the same week and the same person or question. It is
not drawn for somebody in no group this reader may see.

### One person's week on an intake

On a run an intake of a per-course term names, both pages of one person's
week (`.../programmes/[programmeId]/coursework/[uid]?week=N` and
`/learn/[runId]/group/[groupId]/coursework/[uid]?week=N`) are drawn as the
desk (`src/features/courses/coursework/desk/`, read by `loadDesk` in
`src/lib/courses/coursework/deskLoad.ts`, its words in `deskWords.ts`). A
course of a combined form keeps the reading view above exactly as it is
(`deskRunOf`, which is `runNamedByIntake`). Each door asks its own gate first,
as above, then hands the loader the view `readPersonWeek` read and the people
it read for that gate; nothing about who may see what is decided again.

**Who is left**, on the left: the people of the chosen group that week whose
work the reader acts on (`writtenReviewRole`), under To read (a new version
first, then whoever has waited longest: `toReadOrder` in `grid.ts`, the
grid's own order), Asked again and Read. Beside each name its group and one
word (Late, Changed, New version in, Asked again), and under Read, for the
lead and admins, their OWN rating ("Rated {n}", "Not rated"). Somebody with
nothing handed in that week is not listed. On the programme's side a menu
chooses the group (`?group=`, "All groups" by default); on the group's side
the list is that group's, and somebody asked to accept it who has not
answered is counted under it ("1 more has been asked and hasn’t answered
yet."), never named. Everybody's weeks are read by the grid's own reader
(`readWorkWorld` in `gridLoad.ts`), so a word on the list is the word in the
grid's cell.

**The middle**, in large type: the written answer first (with "What changed"
when it changed since feedback), then each task (its short answer and link
once it is finished) and link box (its link while it holds one), then the
reflections and boxes, then the readings ticked and the private notes on
them where the reader reads them; who asked for a piece again and when; and
the person's other weeks, each with its word. A link somebody handed in is
drawn as its host and path, its address built in `DeskView.tsx` under the
scheme that file writes, with "Open in Google Docs", "Open in Google Drive"
or "Open".

**The panel**, for a reader who acts on the person's work and is not the
person: feedback to them; "Point out to the team" (the written answer, or the
first piece handed in when there is none); "Ask for it again" for a reader
the asking route's gate admits, on a piece handed in with no ask open and
fewer than three made, with what the person will read built by the ask
email's own words; Save and next. The lead and admins also get the rating
(1 to 10, optional), the team's note with "Write this as if the person may
read it." under it, and the facilitator's report fold with the facilitators'
notes about the person that week (`forLeadOrAdmin`); an admin alone gets
"Checks (admins only)" (Pangram's reading and Claude's draft grade, as
today). A facilitator is handed none of those (`deskFieldsFor`, held per
reader both ways in `tests/course-hub-coursework-intake.test.mjs`, section
12). A view-as session is closed on the programme's side; on the group's
side it draws as the person viewed would see it, and every press is refused
by its route.

**Save and next** calls `saveAndNext` (feedback if it changed, the rating if
the reader rates and it changed, then the read marks for every piece drawn in
full at the version drawn, and the point-out) and opens the next person in the
list who still has something to read (`hasSomethingToRead`, the rule the list's
count of who is left asks too), looking on from this person and then from the
top, so somebody skipped above is reached. Somebody asked again who has sent
nothing new has nothing to read, and neither has somebody already read: their
names still open their weeks, and Save and next passes them. With nobody left
it opens nobody and says the list's end where that is said. A
refusal stays on the person with its sentence, and the next press is that
press less what it saved (`leftToSave`); a piece changed while it was read
stays too, with its own sentence, and the page is drawn again. The ask saves
the rest of the panel the same way first, then asks, then moves on. Nothing
is marked read by opening the page: the desk mounts no first-read beacon.

**The keys**, only while the focus is not in a box (`deskKeyOf`): J the next
person, K the one before, 1 to 0 the rating for a reader who rates (the
rating scale's own keys); Ctrl or Cmd with Enter, anywhere, Save and next.

**On a phone** one person fills the page: the arrows move, the name with
"{group} · {n} left to read" opens the list as a sheet, the panel follows
the week with "For the team" grouping the note and the point-out, and a bar
at the foot keeps the rating (a menu) and Save and next.

### One question on an intake

On a run an intake of a per-course term names (`runNamedByIntake`), both
addresses above draw reading by question instead: one loader
(`loadByQuestion` in `src/lib/courses/coursework/byQuestionLoad.ts`), a frame
drawn on the server (`src/features/courses/coursework/byQuestion/ByQuestionView.tsx`)
and the column in the browser (`ByQuestionColumn.tsx`, its presses in
`presses.ts`). A course of a combined form keeps the page above exactly as it
was. Nothing new is stored, no route is added and no rule changes.

- **The doors** are the page's own, unchanged: the programme's side for the
  lead and admins reads every live group of the run, and `?group=` narrows it
  to one (a link per group and "All groups", the one shown marked); the
  group's side reads the one group. Whose work: `readableInGroup` and
  `reviewableIn` over the same places for each further group, so
  `writtenReviewRole` person by person, and never the reader's own. Somebody
  asked to accept their group and not yet is read by the lead and admins
  alone. A fill-in box only for the people `boxesReaderFor` admits.
- **The week's questions**, on the left, from the copy of the week the page
  reads (a group's own copy behind the group's door or with a group chosen,
  else the run's own week): the written answer first, then each task, each
  link box, each reflection and each fill-in box (`weekPiecesOf`), each with
  "{r} of {m} read" over the people whose piece is in. Each person's piece is
  read on the copy they worked in that week (`copyGroupIdFor`); somebody
  whose copy does not ask the piece is not in the column for it. The head
  says how much of the week is read, people counted once each
  (`weekCellOf`, `weekCountsOf`). `week=`, `question=` and `first=` choose
  as above.
- **A card a person**, for everybody whose piece is in (handed in, or for a
  reflection or a box, written): the state is `readingStateOf` over facts
  from `pieceFactsOf` built as the read marks' route builds them (the marks
  and the asks handed in together), so a version sent back is the one the
  route stores. Filters: To read (the default), Everybody, Late and Changed;
  To read first, a new version first and then whoever has waited longest,
  the rest by name. A written answer never sent before the session has no
  card, as today. A task's link and a link box's are drawn as an address
  built where they are drawn, https only.
- **Reading**: for a reader who rates (the lead and admins), on the written
  answer, pressing a number saves the rating for the team (its note kept as
  it is while the answer is the one the note was written about, else none)
  and then marks the answer read: each press is an input of the one Save and
  next (`saveAndNext.ts`, which both reading views call; `presses.ts` builds
  the inputs), so no mark for a rating refused, each press waited for, and a
  piece with no time on record is marked too. Every other piece, and every
  piece for a facilitator, has "Mark as read". "Read. Saved just now." shows
  only once the read marks' route has marked that piece, never on a card
  drawn read (it stays "Read" as drawn); a piece it did not mark says the
  route's own sentence. Undo is offered only for a press that made the mark,
  on a card drawn with none (sent, late, or typed and not read yet), so no
  press here takes away a mark somebody else made; it takes the reader's own
  mark off, draws the card as the page drew it, and leaves the rating. The
  column is keyed by the week and the question, so another question starts
  it afresh; a card acted on stays in the column until the page is left,
  whatever the filter. The To read order is the one both reading views take
  (`toReadOrder`), by how long this piece has waited. The switch at the top
  is the one an intake's two reading views draw (`desk/ReadingSwitch.tsx`). Standout and Needs a hand are the reader's own point-out on the
  piece, each pressed again to take it off. "Add feedback" opens the site's
  feedback writer in the card, on the written answer alone. A changed answer
  says who gave the feedback, the reader's own earlier rating (to a reader
  who rates), and "See what changed", the two versions word by word.
- **The keys**: J and K move the outlined card and mark nothing; 1 to 0 rate
  the outlined card (0 is 10); neither in a box nor with Ctrl, Cmd or Alt.
- **A facilitator** is handed no rating at all (`CARD_FIELDS`;
  `tests/course-by-question.test.mjs` holds every card's keys both ways), no
  numbers and no line about them.
- **Not here**: asking for a piece again (a card asked for again says so and
  leads to that person's week), and the first-read beacon: work here is read
  when somebody says so.

### When an answer was first read

**What is kept**: for each answer of a person's week (a reflection, a fill-in
box, the written answer), the day it was first put in front of somebody on the
team who may read it, in full and under its owner's name, on the reading view
of one person's week, on the page of one question, or (a fill-in box) under
This week's work on the facilitator's
group page and on the programme's page for a group's week, once that person's
"Read it" is opened. Once set it never changes. The page where a facilitator
picks lines to read out marks nothing: it carries no names, no uids and no row
ids by design, so an answer read only there still says "Not read yet". Never who read it, and no count of readings. The day, as the
start of the London day, not the moment: nothing shows or compares it finer
than whether there is one, and a moment could be laid beside a host's request
log to say who made the request.

**Where**: on the person's week record, `courseWeekWork`, as the map
`firstReadAt` from the answer's id to the day, beside `reviewedVersions`.
Browsers are refused that record by the rules, and nothing the person's own
pages and routes read hands it on: `normalizeCourseWeekWork`, which every
reader of a person's own record goes through, leaves the field out. An answer
missing from the map has no time kept (see "What counts as read" for what that
says). The account deletion sweep (by `uid`) and a run's destroy (by `runId`)
take the record whole, the days with it; a record the route makes carries both
fields for that reason.

**When the site began keeping them**: one server-only document,
`config/firstReadTimes`, field `keptSince`, in the `config` collection every
browser is refused. The route makes it, with the server's time, the first time
a call gets past its refusals and before any day is kept on anybody's record,
and never moves it; the loaders read it through
`readFirstReadsKeptFrom` in `src/lib/courses/weekWork/firstRead.ts`, which a
server keeps in memory once found, since it never changes. It is the exact
instant, not a day: a day's start would call answers saved earlier that same
day "not read yet", when somebody may have read them on the pages before. It
names nobody and is about no run, so no deletion sweep touches it. Each
environment makes its own.

**How it is written**: the two reading pages, once drawn in the browser and
looked at, name the answers they showed in full (`MarkFirstRead`) to
`POST /api/courses/runs/[runId]/first-read`; never the page's GET and never
while it renders, so a link preview or a prefetch marks nothing. (The written
answer's review page named the one answer it opened, until it was retired.)
Under This week's work (`ThisWeeksWork`, on the facilitator's group page and
the programme's page for a group's week) a person's boxes sit behind "Read
it": the server works out which boxes of each person it draws hold words
(`groupBoxesFirstRead`: exactly the people the boxes' own gate lets the reader
read, never the reader's own), and the browser names that person's boxes only
once their "Read it" is first opened (the disclosure's `whenOpened`), so a box
nobody opened is never marked. An archived group's page, which an admin
alone opens, names nobody. The
route refuses a view-as session first, then anybody signed out, a body that
does not say (an id over 128 characters among it), a call naming the caller's
own work, and anybody who reads nobody's work on the run. For each answer
named it asks what reading it asks (`src/lib/courses/weekWork/firstRead.ts`):
the one gate on whose work (`feedbackGate`); for a box, `boxesReaderFor`; for
the written answer, that its readers may read it and it holds words
(`feedbackStandingIn`, `feedbackRefusalFor`), so an answer still hidden before
the session is never marked. It writes only the days that are missing, and
answers `{ ok: true }` and nothing else.

**What counts as read** (`readStateOf` in
`src/lib/courses/coursework/question.ts`, held against `keptSince`): an answer
with a day kept is read; a written answer with feedback on it, on any version,
is read whatever is kept, because somebody on the team opened it to write that
(a rating never counts); an answer with nothing written, or not shown to its
readers in full yet, is neither read nor unread; and so is an answer with
neither a day nor feedback that became readable in the words shown before the
site began keeping read times, or while it has not begun (no document yet),
because the team read and gave feedback on answers before then and nobody can
say which. When an answer became readable in the words shown
(`readableSinceOf`): a reflection or a box, its last change; a written answer,
the later of the save of the words shown and either their send (when they were
sent as they are) or the start of the session they are read from (when they
never were). Any other answer is "Not read yet". Neither of the two kinds
with no state is counted by a filter.

**Who sees it**: the people who may read the answer, as "Not read yet" on
the page of one question and as its filter, as things stood when they
arrived (their own opening marks it read for the next reader), and as a flag
and a filter on the Coursework tab and beside an answer on its list of what
waits for feedback (an admin or the lead, never on their own row). The tab
reads the run's week records once, through the store's own run-wide reader
(`readRunWeekRecords`), and is handed only whether something is unread. The person
whose answer it is never sees it, on any page or in anything they can fetch.
`tests/course-question-view.test.mjs` runs the route as every kind of caller,
reads what the person's own routes and week page send them, walks the tree
for every page and route that can reach the store of the times, and for every
page that can draw the beacon naming answers to the route, the read-out page
never among them.

### Reads

Everything is read on the server after the gate. One equality on the run per
store (`readRunCoursework` in `src/lib/courses/facilitatorWeek/readers.ts`):
the answers store whole, the progress store through a projection with no
rating, comment or private note, and where each week stands
(`loadRunWeekStates`, one equality on the run). For the tab, each person's
pack in the pathways their weeks count, by id (`readPackCaseRecords`), for
whether a week is done; never the ready box for a talk. One person's week
also reads where it stands as counts and times (`loadPeopleWeekFacts`), and,
for an empty week, when they were last reminded. No query needs a composite
index. Nothing on any of these pages writes while it is drawn; the three
reading pages name what they showed to the first-read route afterwards.

### Read marks and a piece's state

On a course of a per-course term, what the team has read is said by a press,
never by a page opening. A course of a combined form keeps "When an answer
was first read" above exactly as it was, beacon and all.

**A piece's state, in one function** (`readingStateOf` in
`src/lib/courses/coursework/pieceState.ts`, pure, with no clock of its own;
its words are `pieceStateWords.ts`; a group's page has its own
`pieceStateOf`, which says whether a piece is done, not whether it is read).
A handed-in piece (a written answer, a task, a link box) is Not started,
Started (something saved, not handed in), Sent (handed in by the session it
was due at, nobody has read it), Late (first handed in after that session,
nobody has read it), Read, or Changed (saved or handed in again after the
version somebody read). With an ask for it again it is Asked again until
something new is handed in, then New version in until somebody reads that. A
typed piece (a reflection, a fill-in box) is Not started, written and not
read yet, Read, or Changed. Changed is worked out, never stored; late is
worked out against the session, as everywhere.

**The facts, built in one place** (`pieceFactsOf` in `pieceFacts.ts`): from
the person's stored rows of a week, the session they were due at, the marks
and the latest asks, one set of facts a piece, with its version (the later of
its readable save and its latest hand-in) and whether it may be marked read
(`readableInFull`: a written answer whose readable version holds words, a task
finished, a link box holding a link, a reflection with words, a fill-in box
with words for a reader the boxes' own gate lets read them). A written answer
asked for again, sent since the ask and read since that send is HELD at the
version that was read (`heldReadable`): its facts go on taking that version
as the one read once the session has started, so words typed before the
read and never sent never read as a change. A builder holds it only when it is handed
both the marks and the asks, as the read marks' route, the asking route and
the person's one door are. The grid, both
reading views, the person's own card and the route all build them there, and
`tests/course-piece-facts.test.mjs` walks the tree for a file that builds them
anywhere else.

**A week's one word** (`weekCellOf`) is worked out from the pieces handed in:
a piece not finished or not sent never hides one that is, and a typed piece is
never handed in. Among those in, the word is the one that most needs a reader:
New version in, Changed, Late (handed in late and not read yet), Sent, Asked
again, Read. With nothing in, the week is Started when anything is begun,
else Not started, and never Sent. A late piece keeps "Handed in late on
{day}" for ever; only the week's word stops being Late once it is read. The
counts (`weekCountsOf`) count people: read is Read and Asked again, to read is
Sent, Late, Changed and New version in, and "{r} of {m} read" has the two
together as `m`. `tests/course-piece-state.test.mjs` walks the tree for a file
that decides a state, or reads the marks, anywhere else.

**What is kept** (`src/lib/courses/coursework/readMarks.ts`, the one reader
and writer), on the person's week record, `courseWeekWork`:

- `teamRead`: piece id to `{ at, byUid, version }`, the last time somebody on
  the team said they had read it, who, and the version they read (sent back
  by the page that drew it). One mark for the whole team, overwritten by the
  next reader; Undo takes off only the reader's own, so undoing a mark that
  replaced somebody else's leaves the piece unmarked (one mark a piece does
  not remember the one it replaced).
- `pointOuts`: a writer's uid to piece id to `{ kind, role, at }`, "Standout"
  or "Needs a hand" on one piece, one a writer a piece, pressed again to take
  it off. `pointOutByUids` lists the writers holding any, written in the same
  write, so an account's deletion finds them.

Times are the server's. The record's normaliser leaves all three out, so
nothing the person is sent names them (`tests/course-read-marks.test.mjs`).
The person's own pages may ask one thing, through one door
(`newVersionReadBy` in `newVersionRead.ts`, the only export there): for a
piece asked for again, whether its new version has been read since it was
handed in, by whom (a name by the names rule for the person) and on which
day. Nothing for a piece never asked for again, nothing of point-outs or
ratings, never a uid. The same suite fails on a page or route of the
person's own that reaches the marks any other way.

**Who**: the marks are written and read by anybody the one gate on whose work
lets act on the person's work (the facilitators named on their group, the
course's lead and admins; never the person themselves; a facilitator's own
work the lead's and admins' alone; somebody asked to accept their group and
not yet, the lead's and admins' alone). The point-outs are read with who wrote
them by the lead and admins; a facilitator reads back only their own; the
person never. A rating and the team's note stay the lead's and admins', in
`courseWorkRatings`; on a course of a per-course term a rating saves with no
note, asked only once the ratings gate has admitted the caller.

**The route**: `POST /api/courses/runs/[runId]/work-read`
`{ uid, weekId, read?: { id, version }[], unread?, pointedOut? }`. View-as is
refused first, then the session, then the body; then the one gate, every
refusal the same 404, so nobody it refuses learns what kind of course the run
is; then, for those it admits, a run no intake names is told "Reading marks
are kept on a course’s new pages only." (409). Each piece named in `read` is
asked inside the write's transaction, by the same builder of the facts: one
whose stored version is no longer the one sent is not marked ("{piece} changed
while you were reading it. Open it again to read the latest."), one that may
not be marked read is not marked ("{piece} isn’t finished yet, so it isn’t
marked as read."), one the week no longer asks for is not marked ("Somebody
changed this since you opened it. Open it again to read the latest."), and the
rest are marked. It answers the week's pieces read, each piece not saved with
why and its sentence (`notSaved`), and the caller's own point-outs by piece
(`pointedOut`). Nothing is emailed.

**Save and next** (`src/features/courses/coursework/saveAndNext.ts`) is one
press and three routes in order, stopping at the first refusal: feedback
(only if the box changed), the rating (only for the lead and admins, only if
it changed), then the read marks with every piece the view drew in full and
the version of each. Its outcome says what was saved (the feedback as its
route answered it, the rating, whether the marks were answered), refused or
not, and `leftToSave` gives the next press only what was not, so the same
feedback is never saved twice.

**Taken away**: the person's records go whole with their account and with the
run's destroy. A deleted account's own point-outs on other people's weeks are
taken off by `clearPointOutsBy` in the account sweep, by an update that skips
a record deleted since it was found rather than bringing it back; a read mark
naming it stays as an id.

### Asking for a piece again

On a course of a per-course term, somebody on the team who has read a piece
of a person's week can ask for a new version of it: `POST
/api/courses/runs/[runId]/asked-again` with `{ uid, weekId, itemId, version,
why, wanted, wantedBy }`, where `version` is the piece's version the asker's
page drew (`FactsOfPiece.version`, as the read marks' route takes one). A
piece whose version is no longer that one (sent again while the asker read
it) is refused with 409 and the read marks' own sentence, "{piece} changed
while you were reading it. Open it again to read the latest.", before
anything is written: no ask, no mark of read, no email and nothing counted
against the day's limit. The staff's panel that presses it comes later; this
is the store, the route, the person's card, the lock and the one reminder.

**What can be asked for**: a written answer, a task or a link box, once it is
handed in (sent, finished, holding a link) and may be read in full now. Never
a reflection, a fill-in box or a tick. One piece at a time, one open ask on a
piece (open while nothing has been handed in after it), at most three asks
on one piece ("This has been asked for again three times. Talk to {first
name} instead."), and thirty asks a day per presser (a fixed 24 hours from
their first ask in it, as the visits' limits are, not a London day), counted
in `courseNudges` as the notice lane's counters are. The day wanted is from tomorrow to four
weeks ahead, in London. A course of a combined form answers 409.

**Who may ask** (`mayAskAgain`, `src/lib/courses/askAgain/access.ts`, after the
one gate on whose work): an admin; the course's lead; a facilitator named on
the person's group. A facilitator's own work is the lead's and admins' alone;
nobody asks for their own work; somebody asked to accept their group and not
yet is the lead's and admins' alone (the gate's own rule). Every refusal
before the run is read is the same 404.

**Where it is kept**: on the person's week record, `askedAgain`, piece id to
the list of asks, oldest first (`src/lib/courses/askAgain/model.ts`). Asking
is reading: the same write sets the team's mark of read at the version asked
about. A written answer's version asked about is kept on its own row at the
first change after the ask (the version reason `asked-again`, which the cap
on earlier versions never drops, by count or by length: at most three asks
are made on a piece, so this can hold the row over that cap by at most one
version, far inside a document's size); a task's or a link box's words are
kept on the ask itself (`copy`). Nothing is written to the site's task
system.

**What the person sees**: their card first on the week's page and among the
week's work on the course home, read on the server for them alone
(`askedAgainCardsFor`, `src/lib/courses/askAgain/own.ts`), built from one
whitelist of what they may be told (`askForThePerson`): who asked and as what,
when, why, what is wanted, the day, and the version asked about. Never a read
mark, a point-out, a rating or the team's note: of the team's marks they learn
one thing, through `newVersionReadBy`, whether their new version has been read
and by whom. Who can see it names the person, their group's facilitators, the
course's lead and the admins; for a facilitator's own work, which only the
lead and the admins read, the card and the ask's email name the person, the
lead and the admins alone. Three states: asked; a new version in ("You can change it until
somebody reads it."); read (on the week's page alone, above the piece, which
is then drawn read only: no box to type in, no Send or Change my answer, no
line under a written answer saying the version sent is read until it is sent
again (once the session has started, the line that its readers see the latest
words, as under every answer), and
a task's or a link box's line of who reads it without "You can change it
later."; its "Your new version" of a written answer is the answer as last
sent, dated by that send, never words typed since). Once a
new version handed in after the latest ask has been read, the person's save,
Send, Finish and link routes refuse a change with 409, and so does the week's
older Submit when it would send such an answer (nothing of that press is
written). The lock is decided by the read against the latest hand-in after
the ask, never against words saved and not sent, so it holds across the
session's start: words typed after the send and before the read are never
sent, never read as a change, and stay in the person's own box; from the
session's start the people who read the person's work read what is written
on the piece, sent or not, as for every piece. An Undo by the reader whose
mark is the latest takes the mark off: the lock lifts on every route, the
card says the new version is waiting to be read again, and the ask and the
version kept stay.

**The reminder**: once, the day before the day wanted, by the
`courses-asked-again-reminders` job, which ships switched off (see
docs/notifications.md). Its records are `courseNudges` of kind
`ask-again-reminder`, deleted with the person's account; the asks go with
their week records and with the run's destroy. Before it is switched on:
its read of the day's records is three equalities, one of them on null
(`claimedAt == null`, which every record is written with), with no declared
index, and the emulator
enforces none; run that query once, read only, against the dev project, to
prove Firestore serves it without one.

**Not built**: taking an ask back, and anything about the certificate (the
card leaves a named place for it).

**Known limits**: the team keeps one mark of read a piece, so an Undo by the
reader who marked it last reopens a piece asked for again even when an earlier
reader had also read it, and an earlier reader's Undo takes off nothing.

## Editing a week in place

A run's week written as blocks can be changed one block at a time where it
stands, as well as by pasting the whole week again. Both are for admins and
the lead of the programme that names the run, the people the paste has always
admitted (`weekEditGate`, `src/lib/courses/weekEdit/gate.ts`), and both go
through one save (`saveWeekBlocks`, `src/lib/courses/weekEdit/save.ts`): one
transaction, the same checks, the same lock and the same history. The routes
are under `/api/courses/runs/[runId]/weeks/[weekId]/`. An edit and a restore
write the whole week back as the reader of weeks returns it, and that reader
cuts what is over today's caps, so both are refused (409) when the item ids
as read differ from the item ids as stored (`readDropsItems`): a tightened
cap never drops items and detaches their ticks.

**One block, in place** (`PATCH blocks/[blockId]`). Four kinds: a source
(kind, title, link, author, date, time, note), a text (its heading, time and
words), a reflection (the words of its one or two prompts) and a written
answer (its heading, which is its part's title, its question, guidance, word
range and due rule). Every other kind is refused with one sentence; the paste
still changes anything, and adding, moving or removing a block is the
paste's. Rich fields travel as Markdown and are read by the reader a week's
text is read with, so anything a paste would leave out (HTML, a picture, a link
that is not https) is refused here rather than dropped, and so is anything the
paste refuses as facilitator material. The block keeps its
id, and so do its prompts and boxes, so every tick and answer stays with it
with no further work. The edited week is held to `weekBlocksProblems` and must
read back from the reader of weeks exactly as written; only a problem the edit
brings refuses it. A save names the block's fingerprint as the editor loaded
it, and a block changed meanwhile (somebody pasted) is refused with a 409 so
the page loads the week again. A new word range is also put right where the
week repeats it: the exact old words in the part's time and in This week's
rows that cover the part or the answer.

Two things are refused on purpose for now. A changed link must say it is
**the same reading at a new address**, which keeps every tick; a different
reading (a new id, its ticks cleared for the people still on the week) changes
what "done" means and comes in a later change. And a written answer's due rule
cannot change once anybody has sent it: that is the rule their answer was sent
against.

**The week's history** (`courseRuns/{runId}/weeks/{weekId}/history/{saveId}`,
`src/lib/courses/weekEdit/history.ts`). One record for every save of a week,
by an edit in place, a paste or a restore: who, when, its one line ("Part 2:
new link for Ada Example's reading", "Pasted the week: 16 blocks"), who it is
for (every group reading the run's week, less any group with its own copy,
which a save does not reach), what it did to people's work (ticks and answers
kept, and answers on whatever a paste or a restore took out, still kept with
the people who wrote them), whether people were told and how many, and the
week's title and blocks after it. Before a save, when the newest record is
not what the week holds (its first save here, or a change made somewhere that
keeps no history), the week as found is stored first, so every week has a
before and there is nothing to backfill. Records are numbered (`s000001`)
and only ever added. Server-only, shut to every browser in `firestore.rules`;
`GET history` lists them, `GET history/[saveId]` compares one with now or with
another, block by block in words (`compareWeeks`), and `POST
history/[saveId]/restore` brings it back as a new save with its ids as they
were: anything removed since comes back with its answers, and a restore that
takes out answered items asks for the count first, as a paste does. What
people wrote where a written answer no longer asks counts too, each person
once for that answer (one box turned into labelled boxes or back, a box
dropped, boxes brought back under new ids); the save's record (`takenOut`,
which picks the notice's words) counts what it always did.

**The words a question had when it was answered.** Each record also keeps the
words of every prompt and written answer after that save (`asked`). The
loaders that hand an answer to a page beside its question (a person's own
week page through `my-exercises`, the page of one question across a group,
a person's coursework page) also hand the words the
question had when the answer was first written, only where they differ
(`src/lib/courses/weekEdit/askedThen.ts`). Nothing is stored on any answer.
The page to read reflections out, which carries nothing beside an answer, is
left as it is. The pages draw them under the answer (`EarlierWording`), only
where the question's own words differ (a range or due rule changed alone
shows nothing): "You answered an earlier wording:" on the person's week
page, "The question when this was written:" for the people who read it. A
person's coursework page is handed them only for words it shows, so never
beside a written answer that is only started.

**One editor at a time** (`lock`, `src/lib/courses/weekEdit/lock.ts`). A hold
on one week while somebody has an edit open: `POST` takes it, `PUT` keeps it
alive (every 30 seconds), `DELETE` gives it back, and a hold not kept alive
for 90 seconds lapses by itself. While somebody else holds it, an edit, a
paste and a restore of that week are refused with their name; reading the
week never is, and other weeks stay free. A save does not need the hold. It
is stored server-only at `editLock/current` under the week, apart from the
admin console's page lock (`adminLocks`), which admits admins alone and whose
messages are written from the browser, so this lock has no messages. The
page never holds a week from a hidden tab or an idle page (`lockBeat` in
`pageModel.ts`): it gives the hold back the moment the tab is hidden, as the
admin console's lock does, and after ten minutes with no input, then says
the hold ended, keeps what was typed and takes it again once the person is
back.

**Telling people** (`tell`, `src/lib/courses/weekEdit/notice.ts`). After a
save to a published week, a notice is a choice and never automatic: nobody
(the default), the people who have started the week (a tick, a word or a pick
on it), everyone it is open for (whose group reads the run's week), or
everyone on the programme. `GET tell?save=` gives each choice's live count and
the email's words; `POST` sends only with the count it was shown (409 with the
new count otherwise), only about the newest save, once per save, recorded on
that save's record. It is a notice on the `course-run` surface, never to the
person pressing and never with a meeting link, under the lane's caps (3 an
hour per presser and choice, 10 a day per week, and for everyone it is open
for or everyone on the programme 10 a day for the run across every week);
"Send me a test first" goes to the presser alone, marked [TEST].

**Paste the week, then check it.** The paste's check (`POST blocks`) also says
what the pasted week holds by kind (`kinds`) and how it differs from the live
week (`comparison`, `comparisonLine`). Its save (`PUT blocks`) is the
transaction above: it is refused while somebody else holds the week, and when
the week changed after it was read.

**Destroying a run** drains each week's history and lock week by week before
the weeks (Firestore keeps a subcollection when its parent is deleted), and
the manifest counts both (`weekHistory`, `weekEditLocks`). It walks every
week id a plan can have (w01 to w60) as well as the week documents, because a
lock is taken on a planned week nobody has opened and renumbering a run's
weeks deletes week documents and leaves their history. Archiving deletes
nothing. A run being destroyed refuses every save.

**The pages** (`src/features/applications/weeks/edit/`, on a programme's
Weeks tab, for its lead and admins). A week written as blocks is drawn on its
week's page as it reads, block by block, with the member's own renderers and
nobody's ticks or words, and beside each block people tick or answer the
count the editor's loader gives ("7 ticked", "3 answers", "2 sent"; numbers
only). Above it: whether the week is live, for how many groups, how many
people have started it, "Paste the week" (the paste further down the page)
and "History". A source, a text, a reflection or a written answer carries a
Change button (the card opens it on a click too); any other block carries
nothing pressable. Change takes the week's lock, then opens the block's
fields in the side panel (a sheet on a phone): a save sends only the fields
whose boxes changed, with the block's fingerprint as the panel opened it
(`changesOf`, `src/lib/courses/weekEdit/pageModel.ts`), and a changed link
always as the same reading, saying so with the count of ticks it keeps. The
route's refusals are shown as they come: a block changed since it opened
reads the week again and offers the block as it is now, keeping what was
typed until then; a holder named turns every editing control off. A due rule
is shown and cannot change once anybody has sent the answer. "Save for"
names every group, and the groups reading their own copy, which a save does
not reach. A save to a live week opens "Saved. Tell people about it?",
Nobody chosen, with each choice's live count, the email as it would go,
"Send me a test first" and "Don't tell anyone"; the same dialog is on the
newest row of the history while that save has told nobody. The lock is kept
alive while a panel or a paste is open and given back on a save, on cancel,
on emptying the paste and on leaving the page; while somebody else holds it
the page names them and since when, reads the lock again on a timer and on
focus, and every Change and the paste are off. The history is a page of its
own under the week (`weeks/[weekId]/history`), because a comparison sets two
versions side by side: tick one save to compare it with now, or two to
compare them, and restore one against now as a new save, asked first with the
count when it takes out answered items. The paste's check also says what the
pasted week holds by kind, what each changed block keeps and what each
removed one takes out, and its press says for how many groups ("Replace week
3 for every group (11)").

**Other editors of a week.** The run's week editor in Courses links to the
programme's Weeks page for the week's blocks and for Mark ready when a
programme names the run, and keeps both when none does; everything else it
changes stays there (the title, summary, estimated minutes, Published,
pitching week, the questions, and a week written before blocks), because the
Weeks page cannot change any of it on its own. A group's own editor no
longer makes or edits a group's copy of a week, until a later phase: it says
the programme's weeks are edited by the programme's lead, keeps how each week
meets, and shows a copy a group already has, read only; the group keeps
reading it. The Weeks page's own "Week 3 for one group" paste stays, for the
lead and admins. The routes hold the same line: making a group's copy (the
fork), changing its content (the group week's edit) and saving a group's
paste refuse a facilitator, and the run's track lead at the edit, in one
plain sentence, for an old tab; how each week meets is the group's session
route and is untouched. Neither the run's editor nor a group's routes write the history,
so a week they change is found again ("as it stood") before the next save
here.

## A week's settings, unpublishing, how it landed, and the course documents

Four jobs that only the older course editor did now sit on a programme's
Weeks tab and a week's page there, for admins and the programme's lead (the
tab's own gate, `loadProgrammeRun`). Nothing here emails anybody, and nothing
a member, a facilitator or a scheduled job reads changes until somebody
presses Save, Unpublish or a loader's Save.

**Course documents, first on the tab** (`loadCourseDocuments`,
`src/lib/courses/weeksTab/documents.ts`). For an admin: the run's Start here
and Glossary, and the course's Handbook and Printables, each saying whose it
is and whether it is loaded; Load or Replace opens today's paste under the
row (the run editor's `GuideLoader`, the facilitator guide's
`FacilitatorGuideLoader` on that one place). The programme's lead is shown
one line, "Course documents: an admin loads these.", and no row: the run's
two load through an admins-only route, and the Handbook and Printables are
shared by every run of the course, live ones included, so the facilitator
guide's loader reads, loads and replaces them for an admin only
(`facilitatorGuideWriter`, `writerLoads`). A course
document says the day it was last saved ("Loaded on Mon 19 Oct", its guide
row's `updatedAt`); the run's two live on the run's own document, whose time
any save of the run moves, so they say only "Loaded". Nothing new is written.

**This week's settings** gains the title, the summary, "This is pitching
week" and "Questions to think about", saved together by "Save the week’s
settings" through `PUT /api/courses/runs/[runId]/weeks/[weekId]/settings`.
Its gate is the week's other edits' (an admin, or the lead of the programme
that names the run, from the forms before anything is read); then the
address, the run, the week (a week with no page is refused), then each field
with the older editor's checks and the rules' limits (`checkSettings`,
`src/lib/courses/weekSettings/model.ts`): a title that is not empty and at
most 120 characters, a summary of at most 1,000, the tick true or false, and
at most five questions of one line each, none empty and none over 160, in
the group week route's words. Like every save of a week it is refused while
somebody else holds the week's lock, and refused when the settings as stored
are not the ones the page read (the page sends their fingerprint as `base`,
`settingsFingerprint`): "This week’s settings have changed since you opened
them: somebody saved the week meanwhile. Load the week again to see what they
say now." So a save from an older page never writes back what somebody
changed meanwhile. The pitching week tick keeps to one pitching week (see
"Pitching week", Setting it up). A save that changes nothing writes nothing
("Nothing changed, so nothing was saved."). A save writes the changed fields
and, for a week written as blocks, one line in the week's history (kind
`edit`, no block named, the blocks kept as they stand: "This week’s
settings: new title and questions"), with the week as found first when the
history does not end with it. A week not written as blocks has no history,
so its settings save with no line. "How long it takes" (the older estimated
minutes) is not offered: only a course's public week page shows it, and only
for a week not written as blocks. A group with its own copy of the week
reads that copy whole (`resolveWeekDoc`), so it keeps its own title, summary
and questions, which a save never touches: its facilitators and its people
go on seeing them as the copy has them, and the line under the questions
says so. Restoring an older save from the week's history brings back that
save's title too, so it can undo a title changed here; it never touches the
summary, the questions or the tick.

**Published, and unpublishing.** The week's page asks `readWeekInUse`
(`src/lib/courses/olderEditor/weekInUse.ts`) for a published week and says,
in use, the unpublish route's own sentence ("People have started week 3, so
it stays published. Change its blocks instead: each save is kept in its
history."), and otherwise "Nobody has started week 5 yet." with
"Unpublish week 5…", which asks first and then sends the checked route
(`PATCH .../published`, above). Whatever that route refuses is said in its
own words: a week somebody has ticked or written in and a week whose session
has passed get the sentence above, which tells the lead to change its blocks
instead. Week 1 open early to everybody holding a place is not refused while
nobody has started it, as the route's rule says; while it is open early
(ready, decisions sent, groups not gone out) the question adds "People
holding a place can open week 1 now. Unpublishing closes it to them, with
Start here and the Glossary, until it’s marked ready again." After the
press: "Week 5 is back to draft. Nobody was emailed." Unpublishing writes `published` only; a
week reads as ready only while published (`weekIsReady`), so Mark ready
publishes it again.

**How it landed**, staff only, for each reading of the week: its rating and
how many finished it, from the run's look back
(`GET /api/courses/runs/[runId]/retrospective`, through `useRetrospective`)
filtered to the week's own readings, and the team's notes through
`POST .../material-notes`. The look back admits admins, course drafters and
approvers, the run's track leads and the programme's lead; the week's page is
drawn for admins and the lead, so they see it. An average shows once three
people have rated a reading (`RETRO_ANONYMITY_FLOOR`); below that "Rated by 2
so far" with no average; nobody's name or id is beside a rating, and the only
names are on the notes, each signed by the member of staff who wrote it.

## The week stays open

A week written as blocks saves as its person goes, and NOTHING CLOSES AT THE
SESSION, or at a send (`src/lib/courses/weekWork/`). Weeks written before
blocks, and an incubator's team page, keep their own pages and never close
here.

- **The programme's close** (`closes.ts`): every week of a run takes ticks,
  words, picks and sends until the end of the London day N days after the
  day of the run's last session (the latest any live group has, a cancelled
  one not counted), where N is the run's optional `workClosesAfterDays`
  (missing: 14). After that every week of the run is read only, for
  everybody. A run with no session to date never closes by the clock. No page
  sets the number yet. Every write route asks inside its own transaction
  (`assertWeekTakesWork`) and refuses with one sentence that says when it
  closed (`closedWords`). A rating or a private note on a reading stays open:
  it is about the material.
- **The session a person is due at** (`sessionDue.ts`, `weekDueOf`): their
  told placement's group's session that week (a facilitator holding a place,
  that group's; holding none, the earliest of the groups they run); moved or
  put right, when it meets or met; pushed back, the week's new session;
  cancelled with the group keeping pace, when it WOULD have started. Told
  their group after it started: no moment for that week ("Joined late"),
  and nothing of theirs in it is ever late. It is the one moment late is
  told against, from which an unsent answer may be read, and after which
  the first change keeps the earlier version. That very session's own end
  (`weekDueEndsAt`, `dueEndOf` on `loadRunWeekStates`; cancelled with the
  group keeping pace, when it would have ended) is when the weekly notes may
  draw on the week.
- **Late is worked out when read, never stored** (`lateBy`, its words
  `lateWords`: "40 minutes", "5 hours", "3 days"): the time of a change, a
  send or a tick against that moment. "After its deadline" (staff only) is an
  answer first sent after the block's own deadline but before the session.
- **Send** (`POST /api/courses/runs/[runId]/written-answers/[answerId]/send`,
  `{ weekId }`, the writer's own): an answer with words, within its word
  limit. It stamps `firstSentAt` (with `submittedAt`) once and `sentAt` every
  time; the work log gets `send` or `send-again`. Sending words already sent,
  unchanged, writes nothing. The answer may then be changed ("Change my
  answer") and sent again; before the session its readers read it as last
  sent.
- **The old Submit** (`POST .../weeks/[weekId]/submit`) stays for a page open
  since before: it sends every answer of the week with words that is not sent
  as it stands (an answer over its limit stops it, nothing written), stamps
  `courseWeekWork.submittedAt` (when it was pressed, as it always meant) and
  closes nothing. A week submitted under it is done once its ticks are.
- **Earlier versions** (`versions.ts`): an optional `earlierVersions` list
  on the answer's, reflection's or fill-in box's own row, written by the save
  that changes the words, in the same transaction, only at the first change
  after the session started (`session`), after a send before it (`sent`), or
  after feedback or a rating on these very words (`reviewed`, one word for
  both, so the writer's own row never says a rating was given), or, on a
  written answer, at the first save while its row holds words where the
  block no longer asks (`shape`: a paste or a restore turned one box into
  labelled boxes or back, dropped a labelled box, or brought labelled boxes
  back under new ids). That save writes only where the block asks, so the
  words elsewhere are kept first, an emptied box included, then taken off
  place by place, never by writing an empty map over them, and the row is
  never deleted while it holds words nobody has kept; its writer sees them
  above the box. One change crossing several lines keeps one version with
  every reason. At most 12 versions and 120,000 characters between them: at
  the cap the oldest that is neither the one at the session nor one kept
  because the block changed gives way, so a version kept because the block
  changed is the last to go: what can still drop it is that cap (12
  versions, or 120,000 characters between them), reached only after many
  such changes on one answer, fewer for very long answers. A box emptied
  when a version is owed keeps its row, empty, with
  `emptiedAt`, which reads as nothing written (`boxIsWritten`). A save that
  changes nothing writes nothing, so a version's mark (its last save) stays
  exact.
- **Reopen is gone.** `POST .../weeks/[weekId]/reopen` asks the one gate as
  it did and answers `{ ok: true, message }` that weeks no longer lock,
  writing nothing. Stored reopen facts change nothing: a week reopened once
  reads as first submitted. An answer opened by a reviewer before weeks were
  submitted (`openedAt`) locks nothing.
- **Ticks** go through `PUT /api/courses/runs/[runId]/ticks/[itemId]` with
  `{ weekId, completed }`, for everybody, a holder's week 1 before groups go
  out included. `firestore.rules` refuses a browser write that sets or changes
  `completed` or `completedAt`; a rating or a comment carries both through.
- **The log** (`courseWorkLog`, server only): a row per tick and untick, the
  first save of each writing spell (30 minutes without a save starts a new
  one), each emptied box, each send and send again, and each press of the old
  Submit, with the server's time. Nothing reads it yet. Page opens are never
  logged.
- **One meaning of done** (`weekDone`): every tick This week's tasks count
  ticked, the person's own pack among them, and either the old Submit pressed
  or every reflection and fill-in box its tasks count written and every
  answer it counts sent. Nobody done under the old rule is not done under
  this one. `weekDoneAt` says when it became done; staff pages say "Done on
  time" or "Done late" against the session. "N of M done" stays the one count.
  This week's work's head says when the group meets that week ("Meets Wed
  3pm"); a facilitator's own row, and so whether it was late, is worked out
  only for the lead and admins.
- **Deleting**: the week's records and the log go with an account (by `uid`)
  and with a run's destroy (by `runId`), and the destroy dialog counts them.
  Earlier versions live on the rows they belong to, and go with them.
- **The pages** say it in the week's own words (`words.ts`). The person's
  week page: under the title, before the session, the session and that the
  work stays open after it, then the day the programme closes (`untilWhenWords`,
  privacy v17's "the week's page says until when"); once it has closed, that
  it can't change now, and every box is read only. Once the session has
  started, one neutral line at the top says the group met, that they can
  still finish it, and that what is added or changed now shows as late
  (`sessionMetWords`); a facilitator's own work says who reads it and that
  what they add after their group's session shows those people as late
  (`ownWorkWords`). Beside each thing, when it was ticked, saved or sent, and
  once the session has started, before it or how long after; nobody with no
  session to be due at is ever told late. Each written answer has "Send my
  answer" while something is unsent (with what makes the week done under it)
  and "Change my answer" after; changed since a send, it says who sees which
  version. Feedback on words changed since carries the version it was about.
  Staff pages say "Sent", "Changed" or "Saved" with "Late: 3 days after the
  session", "After its deadline" for staff alone, "Done on time", "Done late"
  and "Joined late", and stack the answer as it stood at the session under
  the latest. No page has Submit or Reopen.
- **The emails**: "Week N is open" says the work saves as you go and can
  still be added to once the session has passed, what is added then showing
  as late; the reminders before a session list what is left (a written
  answer with words and not sent among it: "Your written answer isn't sent
  yet.") and say the same.


## Feedback

Feedback on somebody's week is a short comment signed with its writer's name
(`src/lib/courses/feedback/`, privacy v15's "Feedback"). Any number of pieces
may be on one week, from different people, each on the week's written answer
or on the week as a whole. No rubric level goes back to the person, and
nothing in it is a mark.

- **Who writes it**: the one gate on whose work a reader may act on
  (`writtenReviewRole`): the group's facilitators, the programme's lead and
  admins; for a facilitator's own work, the lead and admins. Never the person.
  Each piece stores as what it was written (`byRole`): one of the person's
  group's facilitators as their facilitator, else the lead as the lead, else an
  admin. The person's page signs it "Feedback from Rahul, Your facilitator", or
  "From the NAISI team, Claudia, who leads AGI Strategy".
- **Whose name**: the name the writer goes by (`fullNameOfUser`, which puts
  it first; the signature is its first word, as the member area names
  people), for every reader. The person need not be on the committee, and
  privacy v15 shows a full name to the committee alone, so a piece is signed
  with the name anybody may see, and the people running the group read each
  piece signed as the person does. A writer's chip takes its initials from
  that name, so no initial comes from a full name.
- **On what**: a week written as blocks, once its readers may read it,
  asked inside the save's transaction: a piece on the written answer once
  `readableAnswer` hands its readers words; a piece on the week as a whole
  once the session has started, the answer may be read, or the old Submit
  was pressed. A piece on the written answer stores which version it was
  about (`aboutSavedAt`), and stamps that version's mark on the person's
  week record (`reviewedVersions`, never on the answer's own row) so the
  answer's next change keeps those words; a card on the words since changed
  carries the version it was about, to staff and to the person.
- **Where**: beside the written answer on the reading view of the person's
  week and on the page of one question across the group ("Your feedback", the
  reader's own piece, changed in place until its email goes), and on the
  reading view ("Feedback on the week"). `POST|PATCH|DELETE /api/courses/runs/[runId]/feedback`.
- **Saving emails nobody.** A piece shows on the person's week page, in its
  Feedback section under the week's status, as soon as it is saved. Its writer
  can change or delete it until its email has gone; an admin can delete any
  piece; nobody can while a press is sending it.
- **The email, in a batch.** "Feedback to send" on the programme's Overview
  lists every piece whose email has not gone, about somebody who still takes
  part. An admin unticks any to leave for later, sends a test to themselves
  (it counts for a day), then "Send 6 emails": one email per person, however
  many pieces (`POST .../feedback/send` and `.../send/test`). The press carries
  the ticked pieces and the two numbers it showed, and is refused when either
  moved; one press at a time; each piece is claimed in a transaction, so two
  presses send once; a send that fails lets its pieces go for the next press.
  The lead sees the same list, and that an admin sends the emails. Each send is
  recorded in `courseFeedbackSends`. The email is transactional
  (`docs/notifications.md`): who left feedback, on which weeks, and a button to
  the newest of those weeks' pages at `#feedback`, never the feedback itself.
- **Feedback to write** (the group page, Home, the lead's Attendance tab):
  written answers its reader may give feedback on, readable, with words and no
  feedback from anyone, whose week's session started in the last seven days;
  and each such answer that has feedback and was changed after the newest of
  it (`changedSinceFeedback`, the Coursework tab's rule), for seven days from
  that change, marked "Changed since feedback" with when, and opening the
  reading view at that answer, where both versions are drawn. Feedback is
  optional, so a count of every answer without any would never reach zero;
  Home's line and the lead's line per group count what the card counts. The
  Coursework tab's own list is the complete one, with no window.
- **Feedback given before pieces existed** (the answer row's `feedback`, with
  rubric levels, emailed when it was given) is never migrated. It reads as one
  more signed card, its comment or, with none, its levels as plain lines, and
  counts as emailed, so it is never in a batch. The notes draft still reads its
  levels.
- **The old feedback page**, `/learn/[runId]/weeks/[n]/feedback`, sends its
  reader to the week page's Feedback, so links in emails already sent keep
  working.
- **Deleting**: an account takes the feedback on its work and the feedback it
  wrote (a piece is signed with its writer's name), and clears its name from
  the presses it made; a run's destroy deletes both collections, and its dialog
  counts them.


## Ratings for the team

Admins and the programme's lead may rate a person's written answer from 1 to
10, with a comment for the team, beside that answer on the reading view of
the person's week and on the page of one question
(`src/lib/courses/workRatings/`, privacy v15's "Ratings for the team"). The
person rated never sees a rating or its comment, and nor does a facilitator as
such. Not the ratings at a programme's end (`src/lib/ratings/`, the Ratings
tab), which facilitators give and which the Kairos report counts in totals:
nothing here reaches the Ratings tab or the Kairos report.

- **Who gives them, and who reads them**: admins, and the lead of the
  programme that names the run while they stand (`programmeLedBy`, through
  `reviewerFactsOf`): never a track lead, a reviewer, another programme's lead
  or a facilitator as such. A lead who also facilitates the group rates and
  reads as the lead. They rate anybody whose answer the one gate lets them
  read (`writtenReviewRole`), a facilitator's own among them, never their own.
  The same people read them, on the same page; for anybody else the page is
  handed no rating at all. A term's Next term page shows an admin the ratings
  about the people a note suggests, only those of answers written after the
  person agreed to version 13, and one comment beside the highest
  (`docs/applications.md`, "Next term: who to ask").
- **What is rated**: the week's written answer, as its readers may read it
  (`readableAnswer`, asked inside the save's transaction), and only with words
  in it. Reflections are not rated. A rating stores which version it was
  about (`aboutSavedAt`) and stamps the person's week record as feedback does,
  so the answer's next change keeps the rated words.
- **One each**: `courseWorkRatings/{runId}__{uid}__{weekId}__{raterUid}`, with
  `itemId` (the answer's block), `rating` (a whole number from 1 to 10),
  `comment` (needed; 300 words at most), `raterRole` (`admin` or `lead`),
  `programmeLabel` (the programme's name when it was first rated),
  `weekNumber`, `createdAt` and `updatedAt`. Saving again changes it; "Clear my
  rating" deletes it. Nobody changes or clears anybody else's.
  `PUT|DELETE /api/courses/runs/[runId]/work-ratings`, view-as refused first,
  the body checked before anything is read, the gate before anything of the
  person's. Nothing is emailed.
- **On the page**: "Rating for the team" (ten 44px choices and the comment)
  and "What the team said" (every rating on the answer, oldest first, and
  "Not rated yet" for the reader until they rate it), under the feedback. An
  admin also sees Pangram's last reading of the answer beside when it was sent
  ("Pangram: worth a look", "nothing to flag", or "changed since it checked"),
  read for an admin alone; the lead never sees a reading.
- **A copy of somebody's data** includes the ratings about them and those they
  gave: `courseWorkRatings` where `uid` is theirs, and where `raterUid` is.
- **Deleting**: an account takes the ratings about it and those it gave
  (`deleteCourseWorkRatings`). Destroying a run keeps them: each still names
  the programme and the week, as the notes kept about a person do, and the
  destroy dialog counts them as kept ("Ratings for the team"). The policy keeps
  them while the person is a member: once a year an admin clears out those
  about people who have left, by hand. Nothing deletes them on a timer.
- **Rules**: `match /courseWorkRatings/{docId}` refuses every browser, admins
  included, the same as Firestore's default, so nothing has to be deployed for
  the feature to work. Deploy the rules anyway so the file and the live rules
  agree. No index, no job and no setting.


## Changing a session

One week's session of one group can be held online, moved for that week only,
cancelled with the group keeping pace, or cancelled with the rest of the
group's weeks pushed back a week; a changed session can be put back as usual.
The code is `src/lib/courses/sessionChange/` and one route,
`/api/courses/groups/[groupId]/session/change`.

### Who, and where

- **The programme's lead and admins**: the group's own page under the
  Groups tab, "Change this week" on any week's card (the same five choices:
  online, move, cancel keeping pace, cancel and push the rest back, put it
  back as usual). The Groups tab's All groups view lists every group with its
  session in the programme's week, each name opening that page; it changes
  nothing. Its week cell says what this week's session really is, today and
  tomorrow included: its real time, moved, online or cancelled in the group
  page's words, this week's room where it is not the regular one, and the
  group's own week when it is running behind ("Week 4, Tue 1 Dec, 6pm ·
  moved"). Its People column is the people who hold a place in the group
  (`groupCountOf`) against its places ("7 of 8", "8 of 8 · Full"): on a run an
  intake of a per-course term names, its places are read as the placing board
  reads them (`groupPlacesOf`: a group with no number of its own has the
  intake's people in a group, else 15), so it says Full exactly when the board
  says the group is at its size; on any other run, the group's own number, and
  a group with none reads its count alone. The run editor's group card says
  the same ("7/8 placed"). Its "Add a group" opens Times' own, and is offered only once
  decisions have gone out, as Times draws one only then. For an intake of a
  per-course term, which has no decision day and whose Times view does not
  open, the same dialog is drawn on All groups itself as soon as the intake's
  run is there. An old address with `?week=5` (from when the view was Sessions)
  opens All groups as it is; a week is chosen on the group's page now, or on
  The week's rooms for every group's room in one week.
- **A group's facilitators**: "Change a session" on their group's page, which
  lists the group's sessions from today.
- **A run's track leads** may change a session through the same route; the
  group's page is the lead's and admins', as the tab's views are.
- Nobody else.

### A session whose time has passed

A session whose start has passed may still be put right while its register
has not been taken. Taken means the register exists and is finished
(`pushedAt`), somebody marked it (`markedByUid`), or it says the session did
not happen (`held: false`): `registerIsTaken` in
`src/lib/firestore/courseAttendance.ts`. A register that exists only because
somebody said in advance they can't make it, or are joining online, is not
taken. For such a session:

- **It met at another time**: a move to when it really met, which may itself be
  in the past (`metAtAnotherTime` on the press). Telling the group is off by
  default: it has already happened.
- **It hasn't met yet: move it**: a move to a time still to come.
- **Cancel it**, either way.

Holding it online and putting it back as usual are for a session still to
come. A session whose register was taken met, and its time cannot change: the
register is corrected instead. A move always stays inside the week's own
seven days.

### Nothing moves a session that met

Whatever the change, it must not move the start of any session whose register
was taken (`takenStartMoves` in `src/lib/courses/sessionChange/metSessions.ts`):
"Cancel it, and push the rest back a week" moves every later week, so it is
refused (409, "This would move week 4's session, which has met: its register
has been taken.") once a later week met, in the press and in its preview, and
the group's page greys it out with "A later week has already met, so the rest
can't be pushed back." Cancel and keep pace moves nothing and stays open. The
group's own pace (`/api/courses/groups/[groupId]/pace`) asks the same rule: a
plan or a start date that would move a session that met is refused in the same
sentence; one that moves only weeks nobody took a register for goes through.

A second press of a cancel, or of holding a week online, that already went
through (its answer lost on the way) is refused (409, "That session is already
cancelled." / "That session is already being held online."), so nothing
changes and the group is not told twice.

### What each one does

- **Hold it online**: same day and time, the week switched online. Only for a
  group with a join link; the link is on the group's programme page, never in
  an email.
- **Move it**: that week's day (within its week), time and room, and when the
  press says them its length and its campus (`sessionOverrides.wNN.durationMinutes`
  and `.campus`; `campusForWeek` reads the week's campus, else the group's).
  "Room to be confirmed" is an empty room, accepted only when the press says
  so. A moved session meets in its room, so an online switch for that week
  goes.
- **Cancel it, and keep pace**: nobody meets that evening, the week's reading
  stays open, the next session covers both weeks, and the group finishes when
  it would have (or a week sooner, when the cancelled session was its last).
- **Cancel it, and push the rest back a week**: a "No session this week" break
  goes into the group's own plan where the week was, so it and every week
  after it move back one week, and the group finishes a week later. From then
  on the group keeps its own plan, as after Add break in the pace editor.
- **Hold it as usual** (only for a week with a change record that is online,
  moved or cancelled): back to what the week was before the change. The
  week's own meeting link and notes stay. The week's day, start, length, room
  and campus go back to what the change record says the override held before
  the week's first change still on record (`was`, empty when it held none,
  carried over when the same week is changed again), so an unpinned week
  returns to the weekly slot, a pinned one to its pin, and a week moved and
  then held online to where it was before the move. A record written before
  `was` existed puts back as before: a move's fields are removed, and a week
  held online or cancelled keeps them. A week whose override has no change
  record is a week pinned to when it met (see "A new regular time") or a link
  for that week alone: there is nothing to put back.

A cancellation is of one evening: if the run is re-dated, or the group
re-paced, so that the week's session falls on another date, the week is held
on its new date.

### Telling the group

With "Tell the group" on (as it opens), the button says how many people it
emails, and the press posts an update to the group through the updates route
with `withFacilitators`, emailed as any update to a group is (see Updates on a
run) and to the group's facilitators with standing too, never to the person
pressing. The words are the change's own: "Week 2 moves to Thu 12 Nov, 3pm",
"Week 4 is online: Wed 25 Nov, 3pm", "No session for week 2", "Week 2 moves
to next week, and the rest follow", "Week 2 is back to its usual time"
(`oneWeekNoticeWords`), with the reason as "Why: ..." and, for a move, "Can't
make the new time? Tell us on your programme page." If the change went
through and the update did not, the dialog says so and offers to tell the
group again. The reason and a moved room are refused if they hold a link.

The press may first be asked with `preview: true`, which changes nothing and
answers with what it would do: the session before and after, from when the
week's work counts as late before and after (`lateFrom`, the session its
people are due at, through `groupSessionAt`; the panel's "Late from"),
whether "Week N is open" and the reminders
before a session are switched on and whether this session's have already
gone, who said they are joining online or can't make it, who would be told,
and the notice.

The group's programme page shows a cancelled evening as "No session tonight"
(before the day, "No session on Tue 24 Nov"), with the reason and when the
group meets next, until that evening has passed.

### What else follows

- **"Week N is open"** about a cancelled session says it is off, why, and when
  the group meets next, and leaves out when and where the group meets; the email
  about the session after it says it covers both weeks. A moved session's email
  names its new day, time and room, and an online one says online.
- **The reminders before a session** follow the session that meets: a cancelled
  evening has none, the session after it reminds about both weeks, and a moved
  session is reminded about on its new date.
- **The register chase** skips a cancelled session: no reminder, no task. Its
  register still has a column, which reads Not held and takes nothing, and the
  register's foot is about another session.
- **Everybody's figures** leave it out: the lead's tabs, the stored figures on
  each person's row and their own marks, and Home's attendance reads the week
  as no session.

- **The register's stored start**: a register nobody has taken (words in
  advance only) has its `sessionAt` moved with its session, in the same
  transaction.
- **The group's history**: every press writes one `courseAudit` row
  (`session-moved`, `session-online`, `session-cancelled`, `session-pushed`,
  `session-restored`, `session-put-right`), with the week, what it was, what
  it became, the reason and how many the button said it would email.

### Rules

`courseGroups.sessionChanges` is server-owned like `sessionModes`: only the
change route writes it, and no client lane may set it, change it or create a
group carrying it.

Once a run's groups have gone out (its `allocationPublishedAt` is set), a
group's time changes only through the routes in this section and the next,
for every writer, admins included. No browser may then change a group's
`session.weekday`, `session.startTimeLocal` or `session.durationMinutes`, its
`sessionOverrides`, `sessionModes`, `sessionChanges`, `paceStartDate`,
`paceWeekPlan`, `timeQuestionSince` or `runId`, nor the run's `startDate` or
`weekPlan` (`groupTimeKeptOnceGroupsOut` and `runDatesKeptOnceGroupsOut` in
`firestore.rules`). The stamp itself is the publish route's at any time: no
browser write changes it, set or unset, and no run is created carrying it.
The notes stay writable from the run editor's group card. The room, the
meeting link and the campus, the name and the capacity change only through
the routes, at any time, for everybody but an admin
(`groupRoomAndLinkUnchanged`, `groupNameAndPlacesUnchanged`); an admin still
changes those five on that card, on a run no programme names. The weeks set
apart (`sessionOverrides`: each week's own day, start, length, room, meeting
link and campus) change only through the routes, at any time, for everybody
but an admin (`groupSessionOverridesUnchanged`, one comparison of the whole
map): the group card does not send them. The run editor shows the start date
and the week plan read only. Before the groups go out the rules are otherwise
as they were. A group write reads its
run only when it touches one of those fields: at most two documents
a write (the writer's own and the run), as before for a track lead or a
facilitator. `scripts/rules-tests/tests/course-told-times.test.mjs` runs each
field as each kind of writer, before and after.

## A new regular time, from a week onwards

`POST /api/courses/groups/[groupId]/session/regular`: a group's regular day,
start, length and room (or "Room to be confirmed"), and its campus when
given, from one taught week on. Admins, the lead of the programme that names
the run and the run's track leads; a plain facilitator changes one week. The
code is `src/lib/courses/regularTime/`.

### Why it pins earlier weeks

A week has no stored date. Every session is dated from the group's standing
slot plus that week's override (`resolveSessions`), so changing the slot
alone re-dates every week, the ones that met included. That happened on
production when a group's regular day was changed by hand. So before the slot
changes, every earlier taught week is pinned: for each of day, start, length,
room and campus, when the week's override does not already carry it and the
old value differs from the new one, the old value is written into the week's
override. An existing override value always wins. For a week whose register
was taken and holds `sessionAt`, the day and start kept are that instant's in
London (when it falls inside the week's own seven days), not the slot's: a
week already re-dated by hand is pinned to when it met, and its kept date in
the preview is the register's. An earlier week that carries its own one-week
change (held online, moved, cancelled) also has the same old values written
into that change's `was`, for each field it holds none of, so putting the
change back later returns the week to its pin and not to the new slot. A
pinned week gets no change
record: it is not a change, and there is nothing to put back. It is done with
overrides rather than a new "regular from week N" field on purpose: the code
from before this already reads overrides, so the dates stay right even if the
change is reverted.

### What else it does, in the same transaction

- Refuses a week the group does not teach, a starting week whose register was
  taken ("take that register first and start from the next week"), a later
  week whose register was taken, a starting session that would land on a time
  that has passed, nothing changed, and more than the 20 weeks a group can set
  apart.
- Later weeks keep their own one-week change. A cancelled evening's record
  moves to its week's new date, so it stays cancelled.
- When the day or the start changed, stamps `timeQuestionSince` on the group.
  Every answer to "Can you make this time?" given before it stops being the
  person's answer (`currentTimeAnswer`): they are asked again, on the people
  in groups board, Circles, Arrange, the allocation board and their own card.
  The stored answer is kept. A group without the stamp counts every answer, as
  before.
- For each active fellow whose answer is "Most weeks, not all", each ticked
  session whose start this change moves, that has not started on the new dates
  and whose register line is still their own word, is taken back, through the
  writer "I can make it after all" uses. A week that keeps its time (pinned, or
  keeping its own change) keeps the word. A one-off "can't make it" or
  "joining online" stays.
- Moves `sessionAt` on every register nobody has taken, and writes one
  `group-time-changed` row of the group's history.

With "Tell the group" on, one notice ("Group A now meets on Tuesdays, 5:30pm")
goes to the group's told people and its facilitators with standing, never the
presser, once the change is written, with the count on the button checked and
the group's notice for the day claimed before anything changes. It says from
when, the room or "Room to be confirmed: we'll email you as soon as it's
booked, and it'll show on your programme page.", the reason, "Can you make
this time?" with its three answers (the site-written section of the "Your
group" email) when the day or start changed, for the people holding a place
and never a facilitator, and that earlier weeks stay as they were. It never
carries a meeting link. `preview: true` answers with the weeks that move and
to when, the weeks kept and their dates, the weeks keeping their own change,
the lock moments, the member email jobs for the first two weeks that move,
whether the time question is asked again, who would be told, and the notice.

## A room, a link, facilitators: telling and history

- **The regular room** (`PUT .../programmes/[programmeId]/groups/[groupId]/room`)
  takes an optional `tell` with the count on the button, and then sends "Room
  for Group A: Monica Partridge C10" to the group's told people and its
  facilitators once the room is saved and only when it changed. Without it,
  nobody is emailed, as before. A change writes a `group-room-changed` row
  either way.
- **The meeting link** (`POST .../groups/[groupId]/meeting-link`) and a week's
  mode (`PATCH .../groups/[groupId]/session`) also admit the programme's lead
  and the run's track leads. A link saved writes a `group-link-set` row saying
  which weeks and whether there was a link before. The row never holds the
  link.
- **Facilitators by hand** (`POST .../groups/[groupId]/facilitators`): each
  person added or taken off writes a `facilitator-appointed` or
  `facilitator-removed` row.

Group notices from the regular-time and room routes take ten a day per group
on a counter of their own (`groupchangeday__{groupId}`), no hourly window.

## A group's places and name

Both are rows of "How Group C meets" on the group's page under its
programme, for an admin and the programme's lead (`loadProgrammeRun`, the
gate of the room, campus and time routes beside them). Neither emails
anybody. Each route decides inside one transaction, and a change writes the
field, `updatedAt` and one row of the group's History; a press for what the
group already has (the same number, or the same name once trimmed and its
spaces folded) writes nothing and closes the panel with nothing said
(`src/lib/courses/placesAndName/set.ts`).

- **Places** (`PUT .../programmes/[programmeId]/groups/[groupId]/places`,
  `{ places }`, a whole number or null for no limit) is the group's own limit
  (`capacity`): people are placed up to it and the group shows Full when it is
  reached. On a run an intake of a per-course term names, null is no limit
  nowhere: such a group has the intake's people in a group as its size, as the
  placing board reads it, and the page says so ("15 places, the group size for
  this course · 6 in the group", and the hint "Leave it empty for the group
  size for this course, 15."); emptying it says "Group C now takes the group
  size for this course. Nobody was emailed." and History "Changed the places
  from 8 to the group size for this course.". On such a run the page's
  header ("6 people") is the Places row's own number for the page's staff:
  everybody who holds a place in the group, a facilitator who holds one among
  them, who is listed with the facilitators ("Rahul holds a place too, and is
  listed with the facilitators."), a facilitator the header no longer lists
  not named there. On any other run the header counts the group's people less
  its facilitators, and the line says "counted with the facilitators", both
  exactly as before. What the programme's public page says about places is Settings',
  under Dates and places, and is never copied onto a group. The number passes
  Times' rule (`placesProblem`: at least one, then `groupCapacityError`, at most
  40 and none left out on an open-enrolment run, whose hint then does not
  offer no limit), and can't go below the people in the group plus the seats
  freed places hold in it. People are counted as the Groups tab counts them
  (`placesInGroup`: learner places on the run whose group it is and who have
  not left), never by the stored `memberCount`. Held seats are the site's own
  count wherever it says how many seats a group has free (`waitingOnGroups`,
  which `seatsFree` relies on, read by `readHeldSeats`): a freed place offered
  in the group's name and not answered, and one accepted by somebody not put
  in a group yet. A visit arranged into the group, or a request to move into
  it, holds no seat here: lowering the places to the people in it can leave a
  host week over its number, or a request meeting Full when it is decided.
  No job acts on either; both follow from a press staff made. A typo in the Places field is refused in the panel ("Places must be
  a whole number, or left empty for no limit."), never saved as no limit. A
  group already below that
  floor reads true on its page ("1 place · 12 in the group") and is refused
  every save but a number at least the floor or no limit, a save of the number
  it has included. History: `group-places-changed`, "Changed the places from 8
  to 10.", with `before.places` and `after.places`.
- **Name** (`PUT .../programmes/[programmeId]/groups/[groupId]/name`,
  `{ name }`) is trimmed with its spaces folded; blank ("Give the group a
  name.") and longer than 80 characters are refused before anything is read,
  and so, in the transaction, is a name another live group of the run has,
  compared as Times' Add a group compares (`sameName`, case and spacing aside;
  an archived group's name is free). History: `group-renamed`, "Renamed Group
  C to Wednesday afternoons.". Every reader takes the name live: an email when
  it is sent, the registers, search, and the calendar feed, whose entries are
  keyed by hashed ids and so change in place. What was copied before keeps the
  old name: emails already sent, open task cards (a held email's card), survey
  check-ins (on purpose, so a check-in stands as it was opened) and earlier
  History sentences.

**From a browser**, `name` and `capacity` are pinned for every writer but an
admin (`groupNameAndPlacesUnchanged` in firestore.rules, beside the room's
pin): an approver, the run's track lead and the group's own facilitator are
refused a change to either, and a save that leaves both alone passes. Creating
a group is unchanged. On a run a programme names the older group card shows
both as words with "Change it on Group C's page" and never sends them, an
admin's save included. On a run no programme names there is no group page, so
an admin still changes both on the older card, as before: that change is NOT
checked against the people in the group and writes NO History. Anybody else
sees them there as words under "Only an admin can change these here."

## A group's history

`loadGroupHistory` (`src/lib/courses/groupHistory/load.ts`) reads the run's
`courseAudit` rows newest first with the index that exists (`runId`, `at`
descending), keeps the group's, and gives each its label and a category for
the page's filters: name and places, time and room, people, link, registers,
or other. Rows
carry their one sentence (`detail`) and, from the day this shipped, the optional
`weekId`, `before`, `after`, `reason` and `emailed`; an older row, and a kind
this build does not know, read as they were written. History of times, rooms
and links starts the day this shipped; the register finishes logged before it
show too. It is server-only and for staff pages.

## The week's rooms and the term's rooms

Two pages on a term's application form, across its programmes: every group's
room for one week, and every group's room for every week. The code is
`src/lib/courses/weekRooms/`; the pages are
`/admin/admissions/forms/[roundId]/rooms` and `.../rooms/term`. Each
programme's All groups view links to both, filtered to that programme.

### Who may open them

An admin, every programme on the form; a programme's lead, their own
programme and nothing else. The admissions tree's gate, repeated on each page,
then the question every Groups view asks of each programme on the form (an
admin, or its lead, with the standing a lead is held to), before anything of a
run is read (`load.ts`). A reviewer, a track lead, a facilitator, a member and
anybody signed out are refused: the tree sends those it does not admit to the
dashboard, and those it does are drawn "There is no programme here", the same
answer as a form that is not there and as `?programme=` naming a programme the
reader may not see. A lead of another programme learns nothing of this one.
The whole admin tree is closed in a view-as session.

### The week's rooms

One calendar week, Monday to Sunday in London (`?week=` any day of it; this
week without one), one row per group's session that week, the week's first
session as every group's sessions resolve (`resolveSessions`). A row says the
day and time, the campus that week, that week's room and where it comes from
(the week's own, "This week only"; the group's usual room, "Usual room"; or
none, "To be confirmed"), whether the meeting link is set for every week, for
that week only, or not at all (never the link), and three counts:

- **Away**: lines on the session's register that say excused, and everybody
  who said in advance they can't make it (`excusedInAdvance`).
- **Online**: everybody who said they are joining online (`onlineSaid`).
- **Requests**: requests about that session waiting, as the Requests page
  would show this reader: a register correction to an admin and to the lead
  (none on a group the lead facilitates); a week of a request to be excused to
  an admin alone, as the programme head counts them.

Away and Online count only the people whose group THAT WEEK is the row's
(`inGroupForWeek` over the run's places, a place given up or taken off left
out): a register keeps a line written
before its person moved to another group, and that line is not counted, as the
group's own page does not count it. One-week visits to another group are not
on the site yet, so there is no visiting count; a row takes one beside Online
when they are. "N not booked" counts only rows that can take a room.

A session held online for the week (its own mode, or the Online campus) reads
"Online this week" and has no field. So does one called off, started or met.

Weeks run from the first with a session to the last, each a link; a week with
no session says so and offers the nearest week that has some.

**What it reads, a view**: the form (1), each visible programme's run (P) and
its groups (G, one equality on `runId`), each shown row's register by id (R),
each shown run's requests (one equality on `runId`, at most 500) and each
shown run's places (E, one equality on `runId`): 1 + P + G + R + Q + E
documents. No account.

### A room and nothing else: the room-only change

A room typed or pasted on either page is saved by the one-week change route,
`POST /api/courses/groups/[groupId]/session/change`, with `kind: "room"`
(`src/lib/courses/sessionChange/room.ts`, written by `roomWrite.ts`), behind
that route's own gate (view-as refused first) and then for an admin or the
programme's own lead alone, the people these pages are for. A facilitator of
the group and a track lead pass the route's gate and are refused this kind in
one sentence that sends them to the group's page, where they change a week's
room with Change a session as before, so nobody changes many weeks of rooms
through the route without the pages. Its body is
`{ kind: "room", weeks: [{ week, dateKey, room }], reason?, tell?, emailCount?, preview? }`.

It writes the week's own `sessionOverrides.<week>.location` and nothing else:
never the week's day, start or length, and no `sessionChanges` record. So the
week is not moved: a later new regular time still reaches it (the week takes
the new day and time and keeps its own room; the preview lists it as keeping
"its own room for that week"), the Weeks tab's "This week is online" treats
the group as unchanged, and nothing says Moved. A week that already carries a
one-week move keeps it, and only its room changes.

**To be confirmed is a choice.** An empty room, "TBC" or "TBA" (any case,
with or without dots), "to be confirmed" or a lone "-", each with or without
a full stop after it, is no room, stored as the week's own empty room (on a
group with a usual room or without one, so a usual room set later never lands
on such a week), as a one-week move with Room to be confirmed stores it,
so the week reads To be confirmed even when the group has a usual room. Every
room field on both pages has a To be confirmed control beside it. A room typed
that is the group's usual room, on a week with no change record, takes the
week's own room away instead, so the week follows the group's room again.

A room that differs from the one the week has only in case or spacing is
saved as typed and tells nobody: nothing the group reads has changed, and the
row says so.

Refused, with the sentence the page shows: a week the group has no session in,
a session no longer on the date the page showed, one that has started or met,
one called off, one held online, the room it already has, a room of more than
one line or 200 characters, and a link. Several weeks of one group are checked
in one transaction, each on the group as the weeks before it leave it: a
refused week says why and the rest are written. One History row a week
(`session-room`, "Room set or taken off for one week", under Time and room): "Set week 5’s
room to George Green B06, for that week only.", "Changed ...", or "Took week
5’s room off, for that week only: Room to be confirmed.", then the room before,
the reason when one was given, and who was emailed.

**Telling the group** (one week at a time, with Tell the group on): the same
lane, limits and people as a one-week move's notice. An update to the group,
kept on its programme page, emailed to the people in the group FOR THAT WEEK
and its facilitators with standing, never the presser; the updates lane's
windows for the group (three an hour per presser, ten a day) claimed before
anything changes; the count on the button checked first, and a count that
changed, fell to nobody or passed one send's limit answered 409 with the new
facts (`emails`, `overCap`) and nothing changed, so the row asks again. Unlike
the move, the route tells the group ITSELF, after the commit, in the same
request: a tab closed mid-save cannot leave the room saved with History
claiming an email that never went. A send that fails keeps the room, the
answer says how many did not go, and the History row is brought to what was
really sent. The words are `roomNoticeWords`
(`src/lib/courses/sessionChange/roomWords.ts`), the only words a member
receives from either page:

- a room set where there was none: "Week 5 is in George Green B06" / "Group
  A’s week 5 session, Thu 26 Nov, 6pm to 7:30pm, is in George Green B06
  (University Park).";
- a room changed: the same subject / "... is now in George Green B06
  (University Park), not Portland A21. The day and time are the same.";
- a room taken off: "Week 5: room to be confirmed" / "... has no room yet.
  We’ll email you as soon as it’s booked. The day and time are the same.";

then "Why: ..." only when a reason was given. A missing campus or length drops
out of the sentence. An incubator's people read "Your week 5 session".

The group's own page still changes one week with a move, as before. Its notice
(and the dialog's) now posts its week with the update (`weekNumber` on the
updates route, for an update to one group only), so the update reaches the
people the change route counted: with nobody moved, the same people as before.
The updates route takes that week only when it is one the change route can
have changed: a week in which the group has a session whose register nobody
has taken (`weekNoticeRefusal` in `src/lib/courses/updates/week.ts`), and,
for a session that has started, only from the record the change route wrote
for that week (`sessionChanges[weekId]`), by the person posting, within a day
of the change. Any other week (a session that met and was marked, a session
that has started with no such record, a week past the group's last session,
a week only another group has) is refused in one sentence before anything is
posted or sent.

### The week's page: Save

As soon as a field changes, the route is asked with `preview: true` (nothing
changes; its refusal, or whom the notice would email). Save presses each
changed row in turn with the reason (optional, one for the whole save) and,
with Tell the group on (the default), the count: "Save 2 rooms and email 2
groups (10 people)". Each row says what happened. While a save is going the
browser asks before the page is left; groups saved whose email did not go are
listed under the button.

### The paste boxes

On the week's page: two columns from a spreadsheet, group then room, for the
week shown. Each line's group is matched in any case and spacing: the
programme's short name, its first word or its initials (a word in capitals
kept whole, so "Technical AI Safety" is "TAIS"), then the group's name or the
letter after "Group"; a programme with one group may be named alone. A line
that fits one row is matched; one that fits two, or none, is asked about with a
Select, with a suggestion when its last word is one group's letter and nothing
in front of it names a programme not shown. Only the rows of the week shown are
candidates. A cell a spreadsheet copies in quotes is read whole, so a room over
two lines is refused ("A room is one line."); a third column is ignored and the
line says so. A choice is kept under the line's group as pasted, so more typing
keeps it. Matched rooms go into the rows' fields, and the box takes back only a
field still holding what it put there, so a room typed into the table stays;
Cancel takes back what the box put; nothing is saved until Save.

On the term's grid: a block, the group then a column a week. A first line whose
columns name weeks ("Week 3", "Wk 3", "w3", "3", or a date) is a header;
without one the columns are the grid's weeks from its first. The box says
which week each column was taken as, for each programme, before anything is
saved. A DATE takes, for each group, the session whose own date falls in that
date's calendar week, so a group pushed back a week gets the room on the
session it holds then, and the line names that day where it is not the
column's week. Groups are matched as above. AN EMPTY CELL LEAVES ITS WEEK AS IT
IS (the box counts them); only "TBC" and its spellings take a room off there.
A cell for a week that cannot take a room is skipped and says why
(`gridPaste.ts`).

### The term's rooms

A table a programme, a row a group, a column a taught week of the run. Every
cell that can take a room (a session still to come, not called off, not held
online) is a field with its room and where it comes from, a To be confirmed
control and a link to its week; other cells say what they are (called off,
online, started, met, moved) and link to their week. One Save applies every
changed cell as the room-only change, every changed week of one group in one
request and one transaction, with Tell the group off: SAVING FROM THE GRID
EMAILS NOBODY, and the button says so ("Save 34 rooms. Emails nobody."), with a
line saying a change people need telling about is saved on that week's page.
History records each as not emailed.

It reads the form, each shown programme's run and groups, and one register a
group and taught week by id: 1 + S + G + G x W (for fifteen groups over ten
weeks, about 170). A Save of every cell is one request a group (fifteen). Each
reads the group and its run (the route's gate), the form naming the run (the
lead's check and the naming programme, one or two), then inside one
transaction the group again and its ten registers: about 16 a group with ten
weeks. It writes the group once and one History row a week: about 240
documents read and 165 written for fifteen groups over ten weeks.

**Where a week with no room is told it is**: the emails that print a
session's place through `courseNudgeSessionWhere` (Week N is open, the
register's end, the explainers, and the reminder about what is left to
somebody not coming to the session) and the calendar feed
decide "online" from the week's campus, as the ticket does (`heldOnline`): a
blank room is online only on the Online campus or none. A week with no room on
a group that meets on a campus is told exactly what a week with no room and no
link is told, whatever link the group keeps. The reminder of a session to everybody due at it
says its place through `reminderPlaceOf`: online only when the week is held
online (its own mode, or the Online campus), and a room still to be
confirmed for any week with no room.

### Emailing a group its rooms

Under the term's grid, each group has a button, "Email Group C its rooms",
with when its rooms were last emailed and by whom, and there is one button for
every group shown. It is the only way the email goes: saving the grid or a
week's rooms emails nobody, and no job sends it. The route is
`POST /api/courses/groups/[groupId]/rooms-email`; the code is
`src/lib/courses/termRoomsEmail/`.

**Who may press**: an admin and the lead of the programme that names the run
(`programmeLedBy`), the people who save rooms on the page. A facilitator and a
track lead are refused. View-as is refused first.

**The email**, a notice on the `course-group` surface, so its marker line is the
room-change notice's own. The words are approved and live in
`TERM_ROOMS_EMAIL_WORDS` (`words.ts`):

> Where Group C meets for the rest of term
>
> Hi Daniel,
>
> Here is where each of Group C’s sessions is:
>
> Week 4 · Wed 25 Nov, 3pm to 5pm · Portland A21 (University Park)
> Week 5 · Wed 2 Dec, 3pm to 5pm · room to be confirmed
>
> The latest is always on your programme page.
>
> [Open your programme page]

One line a session still to come (dated, not called off, not started when the
email goes), as every reader resolves it (`resolveSessions`): a moved week
shows its new day and time, a week with its own room that room, a week held
online "online", and a week with no room, its room cleared, or a link typed as
its room "room to be confirmed" (`reminderPlaceOf`). Never a meeting link. The
button opens the person's programme page for the run. No greeting when the
account gives no name.

**Who it goes to**: everybody whose place Publish has told and whose place
BELONGS to the group (`ownGroupForWeek`) in a week of a session still to come,
so somebody only visiting the group for a week is not sent it. Each person's
email lists their own timetable with the group: the sessions of the weeks they
are due at its session (`groupForWeek`). Somebody moving out from a later week
gets the weeks before it, somebody moving in the weeks from it, and a member
visiting another group for one week has that week left out (and is counted
among those whose emails list fewer weeks); somebody whose only week left in
the group is one they spend visiting elsewhere gets no email. Then the group's
facilitators who meet their bar, every line. Never the
presser, nobody who left, nobody not yet told, the do-not-email list applied.

**No email goes** for an incubator (its people are never told the word group,
and the email names it: the page says so instead of a button), a group with no
name, a group with no session still to come, or a group nobody would get it
for. The dialog says which; the press is refused (409) in the same sentence.

**The press**: the dialog asks with `{ preview: true }` (who, how many, how
many get fewer lines, one email exactly as it goes, and a limit already met),
then presses with `{ emailCount, pressKey }`. The count is worked out again
and a difference is a 409 with the new count and nothing sent. Then one
transaction reads the group's record (`courseNudges/termrooms__<groupId>`) and
both limits: the record holding the same `pressKey` is the same press again
(a double press) and sends nothing; a limit met is a 429 in one sentence with
nothing claimed; otherwise it claims both limits, writes the record (the key,
when, the History row's id, how many; never a uid) and a `rooms-emailed`
History row (under Time and room), and only then do the emails go, one a
person. A send that fails is counted and reported ("1 email didn’t go. Nothing
is sent again by itself: pressing again emails everybody in the group again."),
and the History row and the record are brought to what went. A press none of
whose sends went is not the group's last email: the record puts back the last
press that reached anybody, so the page goes on saying when that was and by
whom, or "Not emailed its rooms yet." when there was none.

**Limits** (`limits.ts`): three a day per group, whoever presses (once after a
term is filled in, perhaps again after a correction), and sixty a day per
presser across every group. The preview says a limit met before the press.

**What it reads**: the page adds each shown group's record by id and the
History row each record names, by id (2 x G at most). A preview or a press
reads the forms (the naming programme), the run's active places twice (the
notice audience, then whose weeks are whose), the cohort list, the accounts
of those in scope and the group's facilitators.

### Download


Both pages make a CSV in the browser of what they show (groups, rooms and
counts), with the site's CSV helper. No read, no route, nothing about anybody.

## Pinning weeks that met: `scripts/pin-met-sessions.mjs`

Finds every week whose register was taken and holds a `sessionAt` that is not
the start the week resolves to today, and pins it back: the week's override
gets the weekday and the start of `sessionAt` in London time, keeping what
else it carries. A week whose override already has its own day or start (a
one-week change made through the site), or whose `sessionAt` falls outside its
own seven days, is reported and never written. It needs
`--project naisi-uk-dev` or `--project naisi-uk` and refuses anything else,
changes nothing without `--write` (it prints each week, the two times, the
override and a count), uses application default credentials, re-reads inside
a transaction for each write, and plans nothing on a second run. The plan is
`scripts/lib/pinMetSessions.mjs`, held to the site's own resolver by
`tests/pin-met-sessions.test.mjs`, across a clock change. Run it on dev, show
a production dry run, and write to production only on the owner's yes.

## Deleting the Kairos choices: `scripts/delete-kairos-choices.mjs`

- When: once, at the promotion that takes the named Kairos file off the live site, after it is live.
- Who: the owner, by hand. Before a run against either project, sign application default credentials in as the project's owner yourself (`gcloud auth application-default login`), and sign them out after (`gcloud auth application-default revoke`): the credentials set up for local work and the end-to-end suite reach the dev project only, and the live project refuses them. Signing in this way replaces those local credentials and signing out removes them, so set them up again before the next local run.
- The command: `node scripts/delete-kairos-choices.mjs --project naisi-uk` for a dry run, then the same with `--apply`. It refuses to run, saying so, while `FIRESTORE_EMULATOR_HOST` is set in the shell, since it would count the emulator instead: `unset FIRESTORE_EMULATOR_HOST` first.
- What it prints: counts only, how many it found and, with `--apply`, how many it deleted and how many are left; never an id, a name or an address.

## Add to calendar

One private link per person, which their calendar app subscribes to and
fetches again by itself, so a moved, online or cancelled session reaches
their calendar without them doing anything. The
record is `src/lib/firestore/calendarLinks.ts`; making, finding, replacing
and deleting a link is `src/lib/courses/calendarLink.ts`; what a link's
calendar holds is `src/lib/courses/calendarFeed.ts`; the file is
`src/lib/events/ics.ts`.

### Where people find it

"Add to calendar" is on the session ticket of the programme page and of
Home, for whoever's group the ticket is: a member Publish has told, or one of
the group's facilitators. An online week's ticket carries Join online in its
place. The dialog says how many sessions the link adds and when, and has four
buttons: Apple Calendar (the link's `webcal:` address, which an iPhone or a
Mac subscribes to), Google Calendar and Outlook (each one's own "add a
calendar from a link"; Outlook is Microsoft 365, the university's, and
somebody with a personal Outlook.com account adds the copied link instead),
and Copy the link. Under the board's note, "Get a new link" replaces it.

### What the calendar holds

Every session of every group Publish has told the person about, and of every
group they facilitate, dated as the site dates it, with each week's move,
online week and cancellation applied. A seat counts from the week its owner
joined; a seat that left (by themselves, or taken off by staff) keeps only
the sessions that started before the day it left. A draft or cancelled run, a
run being destroyed and an archived group add nothing, and nothing at all is
shown while the account does not stand.

Each session says its day and time, its programme and group ("AGI Strategy ·
Group B") and that week's room. An online week says "Join on naisi.uk" with a
link to the person's programme page, where Join online is. The meeting link,
anybody's name and anybody's address are never in it. An evening cancelled
through Change a session stays, marked cancelled; a week pushed back moves.
Each session keeps the same id from one fetch to the next, and its sequence
number grows with every change, so a calendar moves the entry it holds rather
than adding a second.

### The link

`calendarLinks/{uid}`: `{ uid, token, createdAt }`, made the first time the
person opens the dialog and the same every time after. "Get a new link"
writes a new token over it, and the old link opens nothing from that moment.
The link is deleted with the person's account.

Every link that opens nothing (never made, mistyped, replaced, deleted, an
account that does not stand) answers the same empty calendar, never a 404:
a calendar app that holds a replaced link keeps its last copy when the link
stops answering, and an empty answer empties that copy on its next fetch. A
failure of ours (the database unreachable) answers 503 with Retry-After, so
calendars keep what they had. The token is never written to a log line.

### How often a calendar looks

The file asks to be fetched again every hour, which Apple Calendar and
Outlook heed. Google Calendar fetches on its own schedule, which can be many
hours, so a change can take that long to reach a Google calendar; the
programme page and the update the group is sent say it first. Nothing caches
the file on the way (`private, no-store`).

### If somebody's link has got out

They open the dialog and press "Get a new link"; every calendar holding the
old one empties on its next fetch. If they cannot open the dialog (they have
left the programme), deleting their `calendarLinks/{uid}` document does the
same.

### Rules

`calendarLinks` refuses every browser, its owner's and admins' included: the
link route shows the owner their link, and the feed route reads it on the
server.

## Offering a place somebody gave back

A place given back after decision day can be offered, on the site, to
somebody who was told "No offer this time" and ranked that programme (see
[docs/applications.md](applications.md), "A place given back after decision
day"). It uses decision day's invitation and its Accept, with an email of its
own, and it is the job of an admin or the programme's lead. A lead who is
not an admin is shown a person's score once their own review of that
application is done, as on every other list of applications.

The window is from the send until the end of week 1 of the course run the
programme names: midnight in London at the end of the last day of the week
its plan numbers 1. The page says the day. After it, nobody new can be
offered a place, and the page and the route say so.

### The order

1. **Take the person who gave the place back off the run**, as above ("When
   somebody gives their place back"). The place is free from the moment they
   reply; this only tidies the board.
2. **Open the programme's Applications tab** and press "Offer freed places",
   under the count of places left. It is drawn once decisions have gone out.
3. **Pick who to offer a place to.** The list is the people told "No offer
   this time" who ranked the programme and whom it pooled, with their score,
   when they are free and which groups they can make. For each one picked,
   choose the group whose time their email names: only groups whose whole
   session they can make, with a seat, are offered.
4. **Choose "Invitations accepted by"**, the day the email asks them to
   accept by. There is no default.
5. **Press "Send a test to me".** The first person's real email arrives at
   your own address, marked as a test. Read it.
6. **Press "Send N invitations".** It is refused until a test for the same
   day to accept by has reached you.
7. **When somebody accepts** (on their own application page, as on decision
   day), press **Hand over** on the programme's Settings tab: it adds only
   who is missing. Put them in the group their email named on the allocation
   board, then press **Publish**, which emails only them.
8. **When somebody says no thanks**, the place is free again: offer it to
   somebody else while the window is open.

### Things worth knowing before you do it

- **The day to accept by is not a wall**, as on decision day: somebody who
  accepts late still has the place. The window closing stops new offers,
  not replies.
- **An unanswered offer keeps its place**, and a seat in the group its email
  named, until it is answered. The page counts both.
- **The daily invitation reminder does not remind a freed place.** Chase it
  by hand if you need to; the page lists every offer and where it stands.
- **An email that did not go** is listed as "Email still to go" with a button
  that sends it. One nobody can vouch for is never sent again: the person can
  still read their offer on their own page.
- **Decision day's page does not change.** It reports what decision day
  sent, so somebody offered a freed place is still under "No offer this
  time" there.
- **Settle the term after the window has closed.** A settled form offers
  nothing, and settling writes each person's record of the term, which then
  says "no-offer, then invited" for somebody who was offered a freed place.
- **Nothing is deployed for any of this.** No rule and no index changes: the
  offer is written by a route onto the person's own application, in a
  collection already shut to every browser.

### What is logged

Each press appends one line to the course log (`courseAudit`, kind
`application-freed-places-offered`), keyed to the form: who pressed, how
many places, on which programme and the day to accept by. It names nobody
offered one. A test leaves no line: it is recorded on the form instead.

## Pitching week

An incubator's pitching week: each person in a group pitches a paper and a
twist, alone or with one partner from their own group, then says which of
their group's other pitches they would join, up to a limit, before their
group's session that week starts. The lead makes teams from that on the
programme's Teams tab (see Teams, below). The code is
`src/lib/courses/pitching/`.

### Setting it up

1. **Tick the week.** On the programme's Weeks tab, open the week, tick
   **This is pitching week** under This week's settings, and press "Save the
   week’s settings" (the run editor's week page still has the same switch).
   It is off by default and there is no week number anywhere in the code:
   the run's pitching week is the lowest-numbered week ticked, and the line
   under the tick on every week's page names it. The Weeks tab's save keeps
   to one pitching week: it refuses to tick a week while another is ticked
   ("Week 3 is pitching week. Untick it there first."), and once any pitch
   or team is on the run it refuses to untick pitching week or tick another
   ("Pitches or teams are on this run already, so pitching week can’t be
   moved or unticked."), because every pitch and pick is read by that week.
2. **Set the run's numbers** in pitching week's settings, the card at the
   top of the programme's Groups, Pitches, by the programme's lead or an
   admin (`PUT /api/admissions/forms/[roundId]/programmes/[programmeId]/pitching-week`,
   `src/lib/applications/handover/pitchingWeekSave.ts`): how many pitches
   each person may pick, the smallest and largest a team may be, and the day
   the teams are made. The card names the week and the day of its first
   session. Each is blank until somebody types it, and nothing stands in for
   a blank one: the sentence it would fill is left out. With no pick limit,
   people can pitch and nobody can pick. The run editor's Pitching week
   section writes the same fields and stays, as it was, for whoever may edit
   the run there. Pitches is offered on Groups for every incubator, and for
   any other run once it has a pitching week; a programme with no teams is
   offered only the pick limit.
3. **Publish the week.** Pitching opens to a group once the ticked week is
   published, and closes, for each group, at the start of that group's
   session in that week, from the group's own calendar: a group that meets
   on another day, or whose session that week has moved, closes at its own
   time. A week the group's calendar cannot date (no start time) never
   opens. Times are London's.

### What people see

- **Somebody taking part** (a live seat in one of the run's groups, told by
  Publish, whose account still stands) sees a card on the programme's home
  from the moment the week is published until the end of their group's
  session day in it, and a page, `/learn/<run>/pitching`: their own pitch,
  their own group's pitches with who pitched each (names only, as the group
  already sees them), "I’d join this" on each, and how many they have
  picked of their limit. After the close, everything on the page is read
  only, and both routes refuse.
- **Nobody is told who picked what.** A person sees only which pitches they
  picked themselves. The programme's lead and admins see how many would
  join each pitch, most first, on the programme's Groups tab under
  **Pitches** (`.../programmes/<programme>/groups/pitches`), and nobody who
  picked is named there. A pick counts while its owner is still in that
  pitch's group, told, with an account that stands.
- **Facilitators, the lead and admins do not take part**: the page sends
  them back to the run's home. A reviewer of the programme is told the list
  is the lead's and admins'.

### Things worth knowing

- **One pitch each.** Saving again changes the one you have. Either person
  on a pitch may change its words; only the one who sent it chooses or
  changes the partner. A partner taken off a pitch may pitch again.
- **The paper** is one of the week's readings, as the group has the week, or
  typed in. The pitch keeps the reading's title as it was when pitched.
- **Copying weeks does not carry the tick.** Copying a curriculum in from a
  template or another run, and a group's own copy of a week, leave pitching
  week unticked: tick it again on the run's week.
- **Somebody moved to another group** after pitching keeps their pitch in the
  old group, and their picks there stop counting.
- **Deleting an account** takes the person off pitching week: a pitch only
  they pitched is deleted, one they pitched with a partner stays the
  partner's, and their name comes off every list of who would join a pitch.
  **Destroying the run** deletes its pitches, and the destroy dialog counts
  them as "Pitches".
- **Nobody is emailed** by any of this.
- **Deploy**: one new rules block, `coursePitches` shut to every browser
  (the routes are the only writers and readers). No index.

## Pathways, cases and talks

A week written as blocks can hold a **Choose one** (packs to read, such as
week 3's pathways) and a **talk** (the case study, given out at the end of
the session before, or a pitch). Who settles which pack a person has is the
week's own (`givenBy`, from the guide's words): each person picks on the
week page, or a facilitator hands the slips out on paper and types the draw
in. The record is `coursePacksAndCases`, one per person per Choose one or
talk; the code is `src/lib/courses/packsAndCases/`.

### Typing in the draw

1. **Which week.** A week's slips are handed out at the session before it
   (the last session held before that week's first, so a session called off
   moves the hand-out to the one before it; week 1 has none). The group page,
   the draw page and the draw's route ask one rule
   (`src/lib/courses/packsAndCases/drawWeek.ts`): the earliest week still to
   come that gives something out and where somebody has not got theirs,
   looking no further than the next two such weeks. From the start of the
   hand-out session that is next week, never the session's own. With no
   such week still to come, the draw page opens on the last week that gave
   something out, and the group page shows no card.
2. **The card.** While that week is still to come, the group page shows its
   spread ("Pathways in Group B" over "Week 4": each pathway with who has it,
   and who has nothing yet) and links to the draw page on it, "Change
   pathways and cases" (`/learn/draw/<group>?week=<n>`).
3. **The draw page** opens on the same week without `?week=`; the address
   still opens any week. Its Week picker lists every week that gives
   something out, past ones too ("Week 3 · Pathways and cases"). It says
   "Copy in the slips you handed out tonight." on the hand-out night only,
   and before the hand-out session when the slips go out.
4. **Copy the slips in.** Each person in the group has a row, the group's
   facilitators included (they take part too): their pathway, then their
   case. A case list offers only that pathway's cases. A case with a content
   note is never in a list: it stays out of the draw.
5. **Swaps** go through the group's facilitators: "Swap two people" swaps
   everything two people have; Save keeps it. Changing somebody's pathway
   takes back a case the new one does not offer.
6. **Save** writes only what changed. Nobody is emailed: each person sees
   theirs on that week's page.
7. **A week whose session has started or been held.** The page says which
   week it is before any change ("Week 3 is the week people are working on
   now. Its session has started." or "Week 2's session was on Tue 10 Nov."),
   and Save asks again, with what the save changes: "Changing a case takes
   back that person's Ready for my talk." on a week that gives out cases, and
   for a pathway or plan that counts towards the week, that the person's
   week is done only once the new one is ticked. The route refuses such a
   save without that yes, and a page opened before the session started asks
   then, in the route's own words. A group with no session time set has no
   dates, so its weeks all count as still to come and Save never asks.
8. **Once the programme closes** for work (`workClosesAt`), the draw is read
   only: the page shows the lists with no Save, and the route refuses a save.

### Who sees what

- **The group's live facilitators, the programme's lead and admins** type
  and read the draw. The lead has no link to the draw page yet: open it by
  its address. Nobody else in the group sees anybody's.
- **The person** sees their own pack and case on the week page, their case
  on the programme page's This week card, and their own pack among Home's
  rows to tick.
- **A pick** is the person's work for the week: This week's work's reader
  (`weekWorkOf`) hands it to the group's facilitators, the lead and admins,
  and leaves a facilitator's own pick blank for their co-facilitators. No
  page draws that table yet. A pick can change until the person's group's
  session for that week starts.
- **"Ready for my talk"** is the person's own: no page shows it to anybody
  else. It waits for a case on a case study, and a case changed or taken
  back clears it.

### Things worth knowing

- **Done counts the pack the person has**, ticked as one, and the talk once
  they mark themselves ready; until a pack is given out, the task is not
  done.
- **Somebody who left** is in no draw and is shown nothing; their records
  stay for the lead and admins.
- **Deleting an account** deletes the person's records. **Destroying the
  run** deletes them all, and the destroy dialog counts them as "Packs,
  cases and ready marks".
- **Deploy**: one new rules block, `coursePacksAndCases` shut to every
  browser (two routes are the only writers, and pages read on the server).
  No index.

## Pairs for a session in pairs

A week asks for pairs when its In the session block is switched to "People
work in pairs this week" in the week editor, and asks who is bringing a
laptop when "Bring a laptop" is on too. On a block nobody has switched, its
"Before you come" decides as it always did: pairs when it says people are
paired (Technical AI Safety's week 5: hands-on, in pairs, with at least one
laptop in each pair), laptops when the same words name one. The week itself
decides (`pairsAskOf`, see `docs/course-weeks.md`, "In the session"); no
week number is in code, and a group's own copy of the week decides for that
group. The record is `coursePairs`, one per person per group per
session in pairs: which pair they are in, and whether they are bringing a
laptop. The code is `src/lib/courses/pairs/`.

### Pairing a group

1. **Before the session**, the group page shows "Pairs in Group B" for the
   week the group meets next, when that week asks: each pair with who is in
   it and who is bringing a laptop, and the check that every pair has one.
   It links to the pairs page, "Pair people up", then "Change pairs and
   laptops" (`/learn/pairs/<group>?week=<n>`).
2. **Pair everybody.** Each person in the group has a row, the group's
   facilitators included (they take part too, so a facilitator can pair
   themselves): a "Pair" select (Pair 1, Pair 2 and so on, or "Not paired
   yet"), and "Bringing a laptop" on a week that asks. Two or three people
   given one number are a pair.
3. **The check.** The pairs as they stand sit above the rows: a pair with
   nobody bringing a laptop is said ("Pair 2 has no laptop yet."), and so is
   anybody not paired yet. It is a check, never a refusal: Save still saves.
4. **Save** writes only what changed. A save that would leave one person
   alone in a pair, or put four in one, is refused with a sentence. Nobody
   is emailed: each person sees their pair on that week's page.

### Who sees what

- **The group's live facilitators, the programme's lead and admins** type
  them and see every pair, on the pairs page; the group's facilitators and
  admins also on the group page. The lead (and an admin) reaches it from the
  group's page under the programme's Groups tab: the card of a week that asks
  for pairs, by the group's own copy of the week, has "Pairs and laptops" (or
  "Pairs") beside "Change this week", to that group's pairs page for that
  week (`readPairsLink`).
- **Each person** sees their own pair on that week's page, under the
  guide's "Before you come": who they are paired with, by first name, and
  who in their pair is bringing a laptop ("You’re paired with Kofi.",
  "Kofi is bringing a laptop."). Before they are paired, the guide's words
  alone. Nobody else in the group sees their pair.
- **A facilitator paired in two groups** sees each, with the group named.

### Things worth knowing

- **Somebody who left** is in no pair, and nobody is shown them as a
  partner; their record stays until the account or the run goes. A pair
  left with one person says so on the pairs page, and does not stop the
  facilitators saving anything else.
- **Somebody who moves group** is in no pair of the new group until its
  facilitators pair them.
- **Deleting an account** deletes the person's records; a partner's record
  names nothing of them. **Destroying the run** deletes them all, and the
  destroy dialog counts them as "Pairs and laptops".
- **Deploy**: one new rules block, `coursePairs` shut to every browser (one
  route is the only writer, and pages read on the server). No index.

## Teams

An incubator meets as one weekly group, and its people work in small teams
inside it. The programme's lead (or an admin) makes the teams on the
programme page's **Teams** tab, in one of two ways, moves people between
them, and tells everyone their team by email. The weekly session stays as it
is. The code is `src/lib/courses/teams/` (the record, the making, the words)
and `src/lib/applications/handover/teams*.ts` (who may, the tab, the writes,
the email); the agenda's answers are read by
`src/lib/applications/handover/agenda.ts`.

### Setting it up

In pitching week's settings on the programme's Groups, Pitches, by the
programme's lead or an admin (the run editor's **Pitching week** section
sets the same fields, for whoever may edit the run there). An incubator
whose teams are made from the agenda has no pitching week, and the card says
so; its sizes and day are set there all the same. The Teams tab, before
teams are made, says when and from what they are made and offers Go to
Pitches.

1. **Teams are made from**: the pitches from pitching week, or the agenda
   people ranked on the application form. It has no default, and the Teams
   tab makes no team until it is set. Once the run has any team, it cannot
   change from Pitches: the Teams tab draws the teams through the way they
   were made, and another way, or none, would hide them. The sizes and the
   day can still change, and a team already made keeps its people.
2. **Smallest team** and **Largest team**: teams are made within them. With
   no sizes set, nothing is made.
3. **Teams are made on**: the day the teams are due. The programme's head
   says "Teams by" that day on every tab, and the Teams tab says "You can
   change them until" it, up to and on that day. Nothing locks the teams
   after it: the lead can still move somebody who leaves or joins late.

### Who takes part, and who sees what

- **Taking part** is a live seat in one of the run's groups that Publish has
  told, with an account that stands, the same rule pitching week keeps, for
  an admin too. Somebody placed and not yet told is put in no team, named
  nowhere and emailed nothing. Somebody who leaves, moves to another group,
  or whose account no longer stands drops off their team at once.
- **A team works inside one group.** It is made from the people of one
  group, and a person moves only between their own group's teams.
- **The tab is the lead's and admins'.** A reviewer of the programme is told
  so; the run's track lead, a group's facilitator and the people taking part
  never reach it. The email tells each person their team, and from then on
  their team's page is theirs (see A team's page and its hand-in, below).
- **What each person ranked** on the form ("1st: Compute governance") is read
  only for the lead and admins, only for a run whose teams come from the
  agenda, and only from an application the caller may read.

### From the pitches

Each pitch from pitching week is listed with how many would join it, who
pitched it and its twist, with **Make it a team**. Pressing it makes a team
named after the pitch, with its project line ("Replicate [the paper], then:
[the twist]"), of:

- the people who pitched it, taken out of any team they were in (a pitch's
  pitchers belong to its team);
- then the people who said they would join it and are in no team yet, the
  ones who picked fewest pitches first, then by name, up to the largest team.

It is refused when the team would be smaller than the smallest, and a pitch
is a team once. Once any team exists, a pitch with none says **Not taken
forward**, and can still be made a team.

### From the agenda

The agenda is the first question that asks for a ranking among the
programme's own question sets on the form (the questions only its applicants
were asked). **Make teams from first choices** (while the run has no team)
makes each group's teams from its own people: in rounds by rank, each item
takes people up to the largest team, the people who ranked fewest items first
where more ask than it has room for, and somebody turned away tries their next
choice; then a team below the smallest is let go, one at a time (the smallest,
then the one fewest put first, then the one fewest ranked at all), and its
people try their next choices. Somebody who ranked nothing, or whose choices
all filled, is left in no team for the lead to place. To make them again from
first choices, remove every team first.

### Changing them

- **Move to…** beside each person is a menu of their group's other teams and
  **No team**. A move may take a team past the largest size or below the
  smallest; the team's card says so.
- **Remove team** puts its people in no team, and its pitch can be made a
  team again.

### Telling everyone their team

- **Send a test to me** first: the first person's email, marked as a test,
  to the address on your own session. Nothing else goes until a test of
  yours has reached you (a test this copy of the site held, or the
  do-not-email list stopped, does not count). Each presser sends their own.
- **Tell everyone their team** says how many people it emails. Each person in
  a team gets their team's name, its project line and their teammates' names,
  never an address, signed with the lead's first name; replies go to
  ai-safety@uonsu.com. The press sends the number back, and is refused with
  the new number if the teams changed under it.
- **Pressing again** emails only the people whose team changed: each email's
  facts (the team, its name and project line, and who else is in it) are
  stored on the team as a fingerprint when it goes, and a person is owed an
  email when theirs would now say something else. So after a move, the person
  moved and the people of the two teams are told again, and nobody else.
  Somebody moved to no team is not emailed.
- A send that fails stays owed and the next press tries it; one held by this
  copy of the site, or stopped by the do-not-email list, is settled. Somebody
  with no address on file is named on the tab and not emailed. One press at a
  time on a run.
- Every email is written before any is sent: one that cannot be written whole
  (a team with no name) stops the press, and nothing goes.

### Deleting

- **Deleting an account** takes the person off every team and off its record
  of who was told; the team stays with whoever else is in it. Their test
  markers go too.
- **Destroying the run** deletes its teams, and the destroy dialog counts
  them as "Teams". The email's markers in `courseNudges` carry the run and
  go with it.

### Deploy

One new rules block, `courseTeams` shut to every browser (the teams routes
are the only writers and readers). No index: every query is one equality or
one `array-contains`. The run's `teamsFrom` rides the run editor's existing
write, and the run's rules cap no key set, so it needs nothing.

## A team's page and its hand-in

Each of an incubator's teams has a page of its own,
`/learn/<run>/team`, reached from "Your team" on the programme's page: the
team and its people with the group's slot and room, the project from its
pitch, the group's next session, this week's check-in, the team's links, the
hand-in and the weeks across both terms. The hand-in has its own page,
`/learn/<run>/team/hand-in`. The code is `src/lib/courses/teamPage/` (the
record, who reads and writes, what each page shows, the words) and
`src/features/courses/team/`.

### Setting it up

On the programme's **Teams** tab, under the teams, **Hand-ins**: the day
hand-ins are due and the week whose session is the showcase. Both are
blank until the lead or an admin sets them, and nothing stands in for a
blank one: the sentence it would fill is left out, and with no due day the
hand-in stays open. A team can hand in and change it until 23:59 in London
on the due day. The showcase is that week's session as each team's group
holds it, so a showcase held in another room or at another time is a change
to that week's session (Changing a session), which tells the group.

The page's calendar is the run's own: an incubator that meets for seven
weeks this term and three in February has a week plan of weeks 1 to 7,
seven breaks and weeks 8 to 10 (the week plan on the programme's Weeks
tab; an admin can add breaks and weeks at the end of a running run until the
run's groups have gone out, when the plan becomes read only). "The weeks" splits the
taught weeks at the breaks and says where this term ends and when the next
meets.

### Who reads and writes what

- **The team's people** read and write their team's page: somebody among a
  team's people now (a live seat in the team's group, told by Publish, on an
  account that stands) who has been told their team by its email. Somebody
  moved into a team sees it once the next "Tell everyone their team" has
  told them. A facilitator who holds a place is in a team like anybody.
- **Anybody in the team can change anything on it**: this week's check-in
  (one per team per week, for the week the team's group is in now), the
  links (up to twelve, https only), and the one hand-in (a link, a summary
  of up to 200 words, who did what if the team wants), behind the box "I've
  shared this with ..." that whoever presses ticks. The page says beside
  each that the team, the programme's lead and admins see it.
- **The programme's lead and admins** read every team's hand-in on the
  Teams tab, and each team's page, with every week's check-in and who last
  saved it, from "Read the team's page". They write nothing on it.
- **Nobody else**: not another team, somebody in no team, somebody who
  left, a facilitator who holds no place, a track lead or a reviewer.
- Nothing is emailed by any of it.

### Things worth knowing

- **What a team writes is the team's.** Each entry records who saved it
  last. Somebody who leaves stops reading and writing at once, and what they
  wrote stays with the team. Deleting an account takes its uid off what it
  saved, and the words stay (`clearCourseTeamEntries`).
- **A removed team's page** is not deleted with it: its entries stay, read
  by nobody, until the run is destroyed.
- **Destroying the run** deletes every team's page, and the destroy dialog
  counts them as "Team pages".
- **Not drawn yet**, though the boards draw them: "food provided" beside the
  slot and "Pairs tonight" on the session. No record holds either.

### Deploy

One new rules block, `courseTeamEntries` shut to every browser (the team
page routes are the only writers, and the server the only reader). No index:
every query is one equality. The run's `teamHandIn` is written by the Teams
tab's route.

## Routes and deadlines

Technical AI Safety's week 6 ends with "Where to go next": routes a fellow
could take next (a sprint, a fellowship, a grant), in two tables, under a
line saying when somebody last checked them. Deadlines pass, so the list is a
record on the course (`CourseDoc.routes`, `src/lib/courses/routes/`), kept in
one place and read wherever it is needed.

### Where it is set

The course's page in the admin area (`/admin/courses/<course>`), the card
"Routes and deadlines". Admins only: anybody else who can open the course sees
the list and that an admin changes it. The card's box holds the list as text
in the guide's own shape; change it there, or paste the guide's section in,
then Read it, check what it found, and Save. "Take them off" puts the guide's
own tables back on the week.

The shape (`docs/course-weeks.md`, "A section of routes"):

- the first line is the day they were checked: "Checked on 25 October 2026.";
- each group is its heading in bold, then its table;
- a table's first column is Route (the route's name as its link), then What
  it is, and, where you want them, Who it suits, Deadline (a day such as
  1 November 2026, or Rolling) and Next round;
- anything after the last table (the guide's line on funding) is kept.

The guide's own tables have no Deadline column, so pasted as they are no
route has a deadline. Add the column for the routes whose round closes on a
known day.

### Where it shows

- **The week that asks for it.** A week whose section has a table with Route
  as its first column (week 6's "Where to go next") shows the course's list
  there in place of what the guide wrote, on every run of the course, for
  everybody who opens the week. Until the course has a list, the guide's
  tables show as written.
- **A route past its deadline says so**: "Closed on Fri 20 Nov", worked out
  from the day it is in London. A route still to close says "Apply by ...",
  a rolling one "Rolling".
- **The facilitators' notes.** "Opportunities to mention this week" is to read
  the same list, leaving out what has closed (`openRoutes`), once the
  facilitator guide is on the site.

### Keeping it true

Around the start of week 6, check each route's own page, change what has
moved, and change the "Checked on" day: it is what a fellow reads first.

### Rules

The field is written only by its route (`/api/courses/[courseId]/routes`,
admins, view-as refused); the rules keep every browser write off it, admins'
included.

## Sealed predictions

On paper, each fellow fills in a credence card in session 1, seals it in an
envelope and opens it in session 6, after filling in the same card again. On
the site the card is a record on the course (`CourseDoc.predictionCard`,
`src/lib/courses/predictions/`), and each person's two cards are one record
of theirs on the run (`coursePredictions`, `src/lib/firestore/coursePredictions.ts`).

### Where it is set

The course's page in the admin area (`/admin/courses/<course>`), the card
"Sealed predictions". Admins only. Say the week it is filled in and sealed in
and the week it opens in, paste the card as the session plans print it, then
Read it, check what it found, and Save. "Take it off" stops every week
showing a card; the cards people filled in are kept, and admins can still
open them.

The shape (`src/lib/courses/predictions/cardText.ts`):

- the first line is the card's heading, kept as printed; when it says
  "sealed until week N", N has to be the week it opens in;
- a "Name:" line is left out;
- a line before the first question that is not one is the line under the
  heading;
- each question is numbered, or ends in a blank or a colon: a blank and a %
  sign (`____%`) asks for a percentage, a blank alone with the ends in
  brackets (`(0 = not at all, 10 = completely) ____`) a number on that
  scale, a colon and no blank a sentence. A number answer may have one
  decimal place.

A person's card keeps a copy of the questions from their first answer, so
saving a new card changes nothing anybody has started.

### Where it shows

No line of a week's Markdown places it, so the guides paste as written. On the
week it is sealed in and the week it opens in, the card goes after In the
session when the week has one, otherwise before Go further and the hands-on
route, otherwise at the end of the week.

- **The week it is sealed in.** Somebody taking part (a live, told place, or a
  facilitator of a live group, as themselves) answers on their own; each
  answer saves as they type. "Seal my predictions" asks first, then seals it:
  from then nothing changes it and its answers are never handed back, to its
  owner either, until their group's session before the week it opens in has
  ended and they open it there. A card never sealed shuts for good once that
  session has ended; its owner can still read it on the week it was filled in
  on.
- **The week it opens in.** Once the card has opened, the same questions
  again first, saving as they type, then "Open my sealed card": both cards
  side by side, with how each number moved, and neither changes again.
  Somebody who sealed nothing answers again with nothing to open.
- **When a card opens to them.** Their group's own clock, for everybody with a
  card: straight after their group's session before the week it opens in
  (`cardOpenTo`, `src/lib/courses/weekOpening.ts`). Everybody reads every
  published week at once (Zach, 27 October 2026), so the week a card opens in
  can be read early, but the card opens with their group and never before.
  The card is filled in once the week it is sealed in is published for them.

### Who reads a card

Its owner, and admins at any time. Nobody else: not the group's facilitators
(a facilitator who holds a place included), not the programme's lead, not
another fellow. An admin opens one from the run's page in the admin area, the
panel "Sealed predictions": it lists who has a card and where it stands, never
an answer, and "Open card" records the opening before anything of the card is
read (`recordOpenings`, `src/lib/firestore/recordOpenings.ts`), refusing to open
it when the record cannot be written. An admin cannot open their own card
there. Nothing of a card is shown in a view-as session.

### Deleting

Deleting an account deletes that person's cards. The records of admins opening
a card stay, in both directions, as the log of course actions does: they hold
ids, the opening admin's name and when, never what a card said. Destroying a
run deletes its cards and the records of opening them.

### Rules

`coursePredictions` and `recordOpenings` are shut to every browser, admins
included: the routes on the Admin SDK are their only readers and writers. The
course's `predictionCard` is written only by its route
(`/api/courses/[courseId]/predictions`, admins, view-as refused); the rules keep
every browser write off it, admins' included.

## Who finished

Once a programme's last session is over, its lead (or an admin) says who
finished it. The site ticks everybody who came to at least the run's rule,
the lead changes any they disagree with, and a member's own pages say they
finished only where their record says so: everybody else is told the
programme has ended. The code is `src/lib/courses/finishing/` (the record,
the suggestion, the list, the words) and
`src/lib/applications/handover/finishingAct.ts` (who may, and the writes).

### Setting the rule

On the programme's **Settings** tab, the **Who finished** card, for a
programme that names a run: **Came to at least [ ] sessions**, of the
sessions their group held. Somebody whose group held fewer than that while
they were in it (a session was cancelled, or they joined after the start)
meets the rule by coming to every session it held; a group that held none
while they were in it meets nobody's. There is no default: with no number
the site ticks nobody, and the lead ticks people by hand. A number above the most
sessions any of the run's groups is due to hold is refused. It can be set or
changed at any time, before the end or after it. The people taking part are
told what a certificate needs, in one sentence (`certificateNeedsWords` in
`finishing/words.ts`, the overview route's `certificateNeeds`): "To get your
certificate you need to come to at least 5 of your group’s 6 sessions. A
session you’re excused from doesn’t count as coming." It is drawn under their
marks on the programme page, beside the certificate line on Home's last week,
where "Most weeks, not all" asks which sessions they can't make, and where
they ask to be excused. 6 is the sessions their group is due to hold from the
week they joined, each week's first, none called off and none whose register
says it was not held; a group due fewer than the rule asks says its own number
for both; with no group yet, for somebody who joined after their group began,
or where their group meets more than once in a week, it says "at least 5
sessions";
an incubator's people are told of no group ("of your 6 sessions"). Never
their own count against the rule, never to a facilitator's place or to a
learner who facilitates a group of the run, nothing once their programme is
over (they are told whether they finished), and nothing with no rule. Only
the lead and admins see who is ticked.

### What counts

- **Came** is the Attendance tab's own count: present, late and left early,
  on the registers of the person's group, from the week they joined. Excused
  counts in "of" and never as came. A session cancelled through Change a
  session, or a register that says it was not held, counts for nobody, and
  the list says so under it ("Group B met 5 times. Its session on Tue 24 Nov
  was cancelled, and it doesn’t count against anyone.").
- **The end** is the end of the run's last session: the latest end among its
  groups' dated sessions, a cancelled one left out. Before then the Overview
  has no list (its People card says when it can be done), a switch is
  refused, and nobody is told they finished.
- **Written answers** beside each person are the ones set on the weeks their group
  was taught (its own copy of a week where it has one), published weeks only,
  and how many of those they sent.

### The list

It leads the **Overview** once the last session is over, above the rest of
the page: everybody who took part (the lead sees the people Publish told, an
admin everybody placed), fewest sessions first, each with a **Finished**
switch. While there is no rule the sentence over the list says so, and its
"Settings" leads to the rule's card. A switch saves at once. A change is stored only where it disagrees
with the rule, with who made it and when, and is marked "Changed by you" (or
by whoever made it); putting a switch back to what the rule says removes the
change, so a register corrected afterwards still counts for that person.
Somebody who left is listed under **Left the programme** with the day they
left, and has no switch: they are never "not finished". On a phone the list
is a card a row, each switch beside the person's name, so none is behind a
sideways scroll.

A register that is still not finished after the last session changes who
came: Needs attention, lower on the same page, names it.

### What members see

Each member's run home, their card on My programmes and Home ask their own
record (`finishedForMember`): "You finished [course]." and "Finished" where it
says so, "[course] has ended." and "Ended" for everybody else, staff
included. Nobody is told they did not finish, and no page names the rule. The
programme's head reads "Finished · [the last session's day]" and how many
stayed to the end, from the moment that session ends.

### Deleting

- **Deleting an account** deletes the lead's decisions about that person; on
  decisions they made about other people, who made them is cleared and the
  decision stays.
- **Destroying the run** deletes its rule and decisions, and the destroy
  dialog counts them as "Who finished".

### Deploy

One new rules block, `courseFinishing` shut to every browser (only the
server writes and reads it: the two finishing routes for the combined form's
rule and decisions, and for an intake the rule's one writer and the
presenting writers, below). No index: every query is one equality on one
field.

## An intake's certificate rule, underneath

A course that takes its own applications (an intake of a per-course term)
has a certificate rule of its own: whether it gives a certificate at all,
the sessions needed (a number, or a share of the taught sessions), how many
of them in person, and the coursework that counts. Nothing about one course
is in code. The code is `src/lib/courses/certificateRule/` (the model, the
words, the one writer, where somebody stands, the readers). Only a run an
intake of a per-course term names keeps one: the writer refuses any other
run, and the readers answer no standing for one. Any page, route or email
that shows it reads it through these functions, which send nothing
themselves.

### What is stored, and why

`courseFinishing/{runId}`, a document of its own kind, `"intake-rule"`, at
the run's own id, so a run holds either the combined form's rule or an
intake's, never both. Its fields: `gives`; `sessions` (`{ as: "count",
atLeast }` or `{ as: "share", percent }`); `inPerson`; `pieces` (each `{
weekId, blockId, kind }`); `taught`; `words` (the sentence people read);
`fingerprint` (the first 16 hex characters of the words' SHA-256, `"none"`
with no certificate); `setAt`, `firstSetAt` and `byUid` (who last saved it).
Every reader of the combined form's rule reads only `"rule"`, so on such a
run who finished, certificates at the end and the funder's file see no rule
at all, and none of them can read a share or an in-person number as the
combined form's number.

The pieces and the words are stored, not worked out at each read: what
people were told must not change because somebody switched a piece off or
renamed it in the editor afterwards. They change only through the rule's own
save. The one writer, `writeIntakeRuleIn`, builds everything nobody types at
that save: the pieces switched on in the run's own weeks (a task, a link box
or a written answer whose block carries `countsForCertificate: true`, read by
`countingPiecesOf`; no key when off, so every week stored before it reads as
it did). Only a piece with something handed in can count: a task closed by a
tick alone is left out even with the key on it, and
`canCountTowardsCertificate` in `weekBlocks/model.ts` is the one answer to
whether a block can count, for the list and for the editor's switch. Then the
taught sessions of the run's plan (a week with no session left
out), the sentence (`certificateRuleSentence`) and its fingerprint. A share
becomes a number once, in `sessionsNeededOf`: rounded up, never below one,
never above the taught sessions. A course that gives no certificate stores
no words, and says nothing anywhere.

### Where somebody stands

`standingOf` decides it, and nothing else does
(`tests/certificate-rule-one-standing.test.mjs`). From each person's one
line a week (`linesOf`):

- came: in the room, online, and a session that did not happen (called off,
  or a register that says it was not held);
- in person: in the room, and a session that did not happen;
- still to come: a register not finished yet, or a session to come;
- a session that passed while its group was archived (it started at or
  after the group was last archived and before it was restored) with no
  register document did not happen; a register opened for it and never
  finished counts for nobody, and so does a session before the group's last
  archive with no register (only the last archive and restore are kept).
  The Sessions tab reads these differently: it shows every session before
  the restore whose register is not finished as not held. So for such a week
  staff can read "not held" on Sessions and a session short on
  Certificates; one predicate, shared by the two, is for the pieces that
  draw those pages;
- a week spent in a group archived since counts from its finished registers
  of sessions held, and from its sessions that did not happen, which count as
  any session that did not happen does.

During the course somebody is **Past the rule** when what they came to and
what is still to come cannot reach the sessions needed (or the same in
person), **At the limit** while they still need something and need every
session left for it, and **On track** otherwise. Coursework never puts
anybody at the limit during the course. Once the run's last session is over
they **Meet the rule**, or are short, with what is short in words ("1
session short, no Map the harbour", "No written answer from week 2"; and
"Joined in week 3" alone for somebody who joined after a session they were
due at, the counts staying on the standing). A piece counts once it is handed
in, read or not, late or not, and stops counting only while it is asked for
again with nothing new in.

The register's own figures (`rollupOfLines`) and the Sessions tab's numbers
are unchanged: they still count a session that did not happen for nobody.
Counting it as came and in person is the certificate's rule alone.

### Presenting

A course can count presenting towards its certificate: a switch on the rule,
`presenting: true`, off unless switched on (absent when off, so a rule saved
before it reads exactly as it did). While it is on the rule also keeps the
occasion, `symposium: { name?, first, second }`: `name` is the occasion's
name as it reads in a sentence, "the symposium" unless changed (one line, at
most 40 characters, stored only when it differs), and `first` and `second`
are its two dates, each a London day, a start time and a place, or null until
set; a second date only with a first and on a later day, and no date more
than two years after the day of the save (the save refuses either, in words
of its own). A stored second date not after the first reads as no second
date, and a stored date that cannot be turned into an instant reads as not
set, so no reader of a date throws. The name, a place and a person's line of
why are cleaned at the save and again at every read, by one cleaner
(`cleanTypedLine`, and `cleanOccasionName` for the name): a tab or a line
break (the line and paragraph separators among them) becomes a space, other
control characters and bidirectional controls are removed, a run of spaces
becomes one and the ends are trimmed;
the name also loses any full stops at its end, and a name of nothing but
full stops is the default. The limits apply to what is left. One function
answers the name (`occasionOf` in `words.ts`, `occasionAtLineStartOf` at the
start of a line), and every word that names the occasion asks it. With
presenting on, the sentence ends ", and present your work, in person at the
symposium if you can", and the pieces' clause loses its "and". No date, time
or place is in the words, so setting or moving a date changes neither the
words nor their fingerprint; switching presenting on or off, or renaming the
occasion, changes both.

The requirement is that the person presented, in any of four ways, in this
order of preference: in person at the occasion's first date; in person on
its second date, where the course holds one; live over a video call; a video
recorded beforehand, only when nothing live is possible (`PRESENTING_WAYS`).
Saying nothing means the first way. Anybody choosing another way gives one
line of why (at most 200 characters); nobody approves it. Each person's
record is `courseFinishing/{runId}__{uid}__presenting`, of the kind
`"intake-presenting"`: `chose` and `choseAt`, `why` and `whyHeld` (written
only by the person's own choice, `writePresentingChoiceIn`), and
`presented`, `presentedAt` and `byUid` (written only by
`writePresentedIn`: a lead or an admin records it and which way, or undoes
it, and nobody records their own). Facilitators read nothing of it and
cannot record it. Nothing about a recorded video is stored on the site. The
line of why is for the person, the course's standing leads and admins only;
it is never emailed, logged, exported or put in the funder's file
(`tests/certificate-presenting-one-writer.test.mjs`). It is deleted when the
course closes, and at once when the person goes back to the first way or
presenting is switched off (`readLinesOfWhyIn`, for both; nothing calls it
yet). The record goes with the person's account, who recorded it is cleared
when that account is deleted, and the run's destroy takes every record.

During the course presenting moves nobody's state. At the end, "Meets the
rule" needs a record that the person presented, in any of the four ways;
without one they are short, "not presented". The end of such a course is the
later of its last session and midnight (London) after the occasion's latest
date: the second where one is set, else the first (`certificateEndOf`), so
somebody who chose the second date is never short before it has passed.
While no first date is set the course has no end yet (`dateNotSet`), so
nobody reads "not presented" for an occasion with no date. A standing
carries the way chosen and the way recorded, never the line of why. Every
route or page that reads or writes any of this does so through these
functions, which send nothing.

### Readers

`readIntakeRule` (the rule by its address), `readStandings` (everybody
taking part, for staff: one equality on the run for its groups, registers,
places, answer rows and week records, and the run's own weeks for the
pieces' names) and `readOwnStanding` (one person). They decide nothing about
who may read: each is for a page or route behind its own gate, and hands
back uids and counts, never a group or a name.

Left for later: copying the rule when an intake starts from another term (no
earlier term has one to copy); the certificate's face and photos.

### Deploy

No rules, index or storage rules change: the document is in the
`courseFinishing` collection, which is shut to every browser already, and
every query is one equality on one field.

## Certificates

When a programme ends, its lead (or an admin) sends a certificate to
everybody its record says finished and to each of its facilitators, from the
Overview. Each is a page at `naisi.uk/c/<code>`, private until its owner turns
its link on, and a PDF its owner downloads. Privacy policy version 7
("Certificates" and "Retention") is the contract. The code is
`src/lib/courses/certificates/` (the record, the words, the page's reads, the
send, the PDF), the page `src/app/(public)/c/[code]/`, the section
`src/features/applications/overview/CertificatesSection.tsx` and the card
`src/features/courses/CertificateCard.tsx`.

### Before it goes out

- **The credit line.** Every certificate of a course prints the course's
  credit line after its weeks ("6 weeks · based on the BlueDot Impact
  curriculum"). It is set on the course's own page in the course editor,
  **Credit on certificates**, typed as it prints after the dot (so it starts
  with a small letter), and empty for none. The programme's Settings show it
  read-only, first letter in capitals, with a link to the course's page for
  somebody that page opens for. A change reaches certificates sent after it:
  each certificate keeps the words it was issued with.
- **Who finished** is said on the Overview first (above). The send reads the
  record as it is when the button is pressed.

### Sending

The **Certificates** card follows Who finished on the Overview once the last
session is over: who they go to ("28 people who finished and 5
facilitators."), a smaller copy of one person's certificate, the email's
subject, and two buttons.

1. **Send a test to me** emails the presser the first person's email, marked
   `[TEST]`, at the address on their own session. Its button opens the lead's
   preview (nothing is made by a test). Only a test that arrived unlocks the
   send, and each presser needs their own.
2. **Send 33 certificates** makes each certificate (private, with a code of
   its own) and emails each person, one email a person: a facilitator who
   held a place and finished gets both certificates in one email, a button
   to each. The button counts certificates and the line under it counts
   people; both numbers are checked again when it is pressed, and a press is
   refused with the new numbers if either moved. One press at a time on a
   run; two presses at once send one batch.
3. **Send N more** reaches only people without theirs: somebody ticked later,
   or an email that failed. A send held by a copy of the site that does not
   email that address, or stopped by the do-not-email list, is not tried
   again.

Who is sent one: the people the record says finished, as the presser's own
list shows them (a lead sees the people Publish told, an admin everybody
placed), whose account still stands; and each facilitator of a group
anybody was in, held to their standing, once however many groups they ran.
Somebody who did not finish is sent nothing and is not told. Somebody with
no email address on file is named under the buttons and not counted. A
certificate whose name, term or weeks cannot be written stops the press,
naming the person, and nothing is sent.

The preview (the thumbnail, and **Preview** beside the subject) shows one
person's certificate page as its owner will see it, link off, and the email
laid out as it will arrive. Nothing is made or sent by opening it.

### After it goes out

- **The page.** Its owner, signed in as themselves, sees the certificate and
  **Download PDF**, **Add to LinkedIn**, the switch **Anyone with the link
  can see it**, and **Copy link**. Anybody else sees it, with "Check it at
  naisi.uk/c/…", only while its link is on. A link that is off, a code that
  opens nothing and one that cannot be a code all get one calm page, the
  same in every case. An admin viewing as the owner is not the owner. The
  page is never indexed and nothing public links to it.
- **The PDF** is the page's certificate on an A4 page, landscape, saved as
  `naisi-certificate-<code>.pdf`, for its owner alone, whether or not the
  link is on; it carries the check line only while the link is on.
- **Add to LinkedIn** opens LinkedIn's own "add a certification" form with
  the certificate's title, its year and month, and its page's address,
  nothing else. LinkedIn may not fill its form in from the address; people
  then type the title and date themselves.
- **The programme page** shows its owner "Your certificate" under the head:
  the certificate made smaller, the day it was issued, who can see it, **See
  your certificate** and **Add to LinkedIn**. Nothing for anybody sent none.
- **Who finished keeps the certificate's word.** Once somebody has a
  certificate for finishing, neither their switch nor a stricter rule can
  mark them not finished; both are refused with a sentence. To change it the
  certificate has to be withdrawn first, by hand (below).

### Withdrawing one

There is no button. An admin deletes the certificate's document in
`courseCertificates` (its id is `<runId>__<uid>__<kind>`); its page then shows
the calm page to everybody. Do this when its owner asks, or when a
certificate was sent in error, and tell its owner.

### Deleting

- **Deleting an account** deletes its certificates whose link is off; one
  whose link is on stays, without its owner, and goes on showing what it was
  issued with (policy v7, Retention). The markers of tests the account sent
  go too.
- **Destroying the run** deletes its certificates whose link is off and keeps
  those whose link is on, without the run; the destroy dialog counts both.

### Deploy

- One new rules block, `courseCertificates` shut to every browser (the send,
  the owner's switch and the two deletions write it; only the server reads
  it). No index: every query is one equality on one field.
- PDFKit runs outside the server bundle (`serverExternalPackages` in
  `next.config.ts`), and the PDF's fonts are traced into its route
  (`outputFileTracingIncludes`). The fonts are in
  `src/lib/courses/certificates/fonts/`, each beside its licence.

## Claude and Pangram on coursework, and the notes the team keeps

Privacy policy version 13 took back version 12's promise that nothing
written in a course is used outside its programme, from its own agreement on,
and the current policy (`src/content/legal/privacy/v25.tsx`) keeps those
words. Three features rest on that, each an admin's press and never
automatic, all built like the applications' second reader
(`docs/applications.md`, "Claude and Pangram"): labels to Claude, names put
back on the way to the screen, a hash of what was sent so a stored answer
shows as out of date.

- **The cut-off** (`src/lib/legal/courseworkUse.ts`). An account keeps
  `courseworkUseAgreedAt`, the moment it FIRST agreed to version 13 or a later
  one: written once, on the server only, by the re-consent route in the
  agreement's own transaction and by registration's profile-complete route
  (`courseworkUseStamp.ts`). The rules refuse it in a browser's create and
  hold it unchanged in every browser's update, an admin's included. Until it
  lands after a registration, an agreement to version 13 or later counts from
  its own time, which is never earlier. A ROW OF COURSEWORK COUNTS only when
  it was first written strictly after that moment: the reflection, fill-in
  box and written answer routes stamp `firstWrittenAt` once on a new row, and
  a row without it (every row written before this change) never counts. A
  written answer counts only once sent. Somebody with no moment is sent to
  nobody, and their writing is used only within its programme.
- **Notes the team keeps about a person** (`src/lib/memberNotes/`,
  `memberNotes`). Admins read and write every note through the routes under
  `/api/admin/members/[uid]/notes`; a programme's lead reads and writes
  through the programme's own,
  `.../programmes/[programmeId]/people/[uid]/notes` (`programme.ts`).
  Nobody is shown the notes about themselves, an admin included; the person
  never sees them on the site. One record per person: a note belongs to the
  person, not a run, keeps the name of the programme it was written from, and
  stays when that run is destroyed. WHERE A NOTE SHOWS (`notesShownIn`): the
  profile (`/admin/members/[uid]`) shows every note and marks one written
  before its person's moment; beside an application only notes written after
  it; a programme's pages those, and earlier notes written from that
  programme. Each place says its rule in one line. "Draft a note with Claude"
  (`draft.ts`) sends what the end-of-week notes send (below), over every
  week of one run: the weeks whose session that person was due at has
  ended, their work in them as it stands, sent or not, written after they
  agreed to privacy v15, and the
  team's feedback, ratings and comments on it, with every name of everybody
  on the run swapped for a label ("the fellow", "Rater 1"); the draft is
  returned and never stored, and only Save note keeps it, with
  `draftedByClaude`, an admin's alone. Deleted with the person's account; a
  note an account wrote about somebody else stays, and no longer names its
  author.
- **Who reads a note** (privacy v15). Each note keeps `audience`: "admins"
  or "leads" (admins and the programme's leads). A note with none, every note
  written before this, is admins only, and nothing back-fills it. An admin
  chooses for every note they write, nothing chosen for them, and can change
  it later. A programme's lead reads a note only when it is kept for leads,
  is about somebody holding a place on the lead's programme now or
  facilitating one of its run's live groups (the coursework door's set,
  decided after `loadProgrammeRun`, so `roleOnProgramme` says who leads),
  was written after that person agreed to privacy v15 (`reviewUseFrom` in
  `src/lib/legal/reviewUse.ts`: the agreement's own time while it is to v15
  or later), and passes the programme's place rule above: the lead's place in
  `notesShownIn`, the one rule. Never notes about the lead themselves. A
  lead's own notes are always kept for leads, never one Claude drafted, and
  only about somebody who has agreed to v15; a lead changes or deletes only
  their own, while they may read it. A lead is sent each note field by field
  (`projectNotesForLead`) and never how many notes the place leaves out, nor
  anything an admin is sent for Claude. A note is kept for leads only when
  its person has agreed to v15 and it was written after: asking for leads on
  any other note is refused, so no note ever says leads read it when none
  may. The moment is `policyAgreedAt`, which a new version of the Terms of
  Use would move forward; `tests/notes-for-leads.test.mjs` fails the day the
  Terms move past version 1, saying to keep the moment once first.
- **Suggest for next term**. Any note may keep `suggest`: facilitating, an
  incubator, the committee. The boxes start unticked on every note, Claude's
  drafts included, and only a person ticks them. A term's Next term page
  (`/admin/admissions/forms/[roundId]/next-term`, an admin's alone) lists the
  people the notes from that term's runs suggest, counting only notes
  written, and answers rated, after the person agreed to version 13
  (`docs/applications.md`, "Next term: who to ask").
- **Best answers to a week** (`src/lib/courses/coursework/bestAnswers.ts`,
  `courseBestAnswers/{runId}__{weekId}`, the route
  `.../programmes/[programmeId]/coursework/best-answers`). ADMINS ONLY since
  privacy version 15, which says what Claude returns is seen by admins only:
  the route refuses anybody else on the session before anything is read, and
  the Coursework tab's door refuses them again (`adminOnly`), so the
  programme's lead neither asks for them nor sees them, and the tab draws the
  week's panels for an admin alone. Sent: every counted answer
  to the week's questions (reflection prompts, written answers, fill-in
  boxes; from every group's copy of the week, by prompt id) by somebody
  holding a place, never a facilitator's own work, each person "Fellow N" in
  account order, every typed name and email address swapped out. Claude picks
  up to three per question with a reason and says what was hard. Kept by
  account, never by name; names put back from who holds a place NOW, so a
  pick of somebody who gave their place back is dropped. The panel says how
  many answers can be sent and how many are "not included yet". Replaced by
  the next press; deleted with the run; an account's deletion takes it out of
  every week's picks (`clearBestAnswerPicks`).
- **Pangram** (`src/lib/courses/coursework/pangram.ts`,
  `coursePangramChecks/{runId}__{uid}`, the routes
  `.../coursework/[uid]/pangram` and `.../coursework/pangram`). ADMINS ONLY,
  refused on the session before anything is read: the programme's lead never
  sees a reading on any page or route. One person's counted written answers
  and reflections of 50 words or more (never a fill-in box), joined into one
  request, each read back through `readingsForParts`; a week's check says who
  and how many before the press, then the browser sends one person at a
  time. Kept per answer with a hash of its words, so a changed answer shows
  as out of date. A flag reads "worth a look". Deleted with the run and with
  the account. A written answer's last reading also shows as a chip beside it
  on the reading view of the person's week, read for
  an admin alone, on an answer that admin may review (`pangramReadings.ts`,
  which only reads what is kept and never reaches the code that sends).
- **Who is scrubbed** (`runPeopleToScrub` in
  `src/lib/courses/coursework/door.ts`, for the best answers, the week
  review and the end-of-week notes; the profile's note draft reads the same
  people). Every name of
  everybody holding a place and anybody else with a seat on the run ("a
  fellow" unless numbered), the run's facilitators ("a facilitator"), and the
  people running the programme, its lead, the run's helpers and every admin
  ("someone running the programme"), so "as Claudia said in the session"
  leaves without Claudia. Everybody who has explained on the run (see
  "Explainers" below), a cancelled explainer's included, is in that last
  group too, so "Maya's explainer helped" leaves without Maya.
- **What Claude is never sent**: a name, an email address, an account id, a
  group's name, a facilitator's name, availability, a review score, a
  register or a tick, a private note, or anything written before its
  writer's moment. Survey answers go only to the week review, and only the
  week's check-ins, pooled by group with no person attached, for what people
  found hard and for nothing else. The team's comments on somebody's work
  (feedback, and a rating's comment) go only to a note's draft, scrubbed like
  the work, each writer by what they are ("their facilitator", "the
  programme's lead", "an admin", "Rater 1") and never who; the best answers,
  Pangram and the week review carry none. Claude is told never to judge somebody's
  English or whether AI wrote anything, and that a thin answer is thin.

`tests/coursework-use-cut-off.test.mjs` holds the moment and the rows at the
boundary; `tests/coursework-claude.test.mjs` drives every route as an admin,
the lead, a reviewer, a facilitator and a fellow, reads every message that
would go, and runs the account cascade over the three records;
`tests/notes-for-leads.test.mjs` drives the programme's notes routes as every
one of them, with notes kept for each reader and from before and after the
v15 moment.

### The week review

A week's review is an admin's page under the week on a programme's Weeks tab
(`.../weeks/[weekId]/review`), offered from the week's first session on: the
tab's row says **Review** to an admin and "Review: admins only" to the
programme's lead, whom the page shows a calm "a week's review is for admins"
and reads nothing of the week for. Privacy version 15 lets admins ask Claude
to help review coursework, survey answers and session reports: to grade
answers, pick out the strongest and weakest, and say what people found hard
and who might need a hand. `src/lib/courses/weekReview/` holds it.

- **The door** (`door.ts`): the coursework door with `adminOnly`, the week a
  taught week of the run's plan, and each live group's session of it, so the
  page says how many groups have met. Who is reviewed is the coursework
  door's: people holding a place, never a facilitator's own work.
- **What would be sent, before any press.** The page builds the three
  messages and shows only their counts ("2 written answers · 1 reflection ·
  2 check-ins · 1 facilitator report") and how many are not included yet.
  The press carries a hash of the three (`seen`), and the route refuses one
  whose page saw something else, so nothing goes that the admin was not told
  of.
- **Three requests, side by side** (`input.ts`, `claude.ts`): DRAFT GRADES,
  the written answers by an item id alone, no person and no group, each
  graded 1 to 10 on the team's scale; WHAT PEOPLE FOUND HARD, the answers and
  reflections by item id and group, the check-ins POOLED BY GROUP (survey
  code hands them over with no sender, id or time, `poolWeekCheckIns` in
  `src/lib/surveys/checkIns/reviewPool.ts`) and the reports' own words, with
  no label for any person anywhere in it; WHO MIGHT NEED A HAND, the answers
  and reflections by fellow ("Fellow 3") and group and the reports with the
  people they pick as labels, and never a check-in. Each carries the
  coursework fairness lines; the themes are also told never to quote or
  attribute a check-in, and the hands to rest on answers and reports alone.
- **The moment.** Version 15 is what tells people their check-ins, the
  reports about them and their work may go to Claude for this, so each
  counts from the moment that person agreed to version 15 (`reviewUseFrom`):
  work also only once it counts under version 13, a check-in only when every
  send came after its sender's moment, a report only when it was last sent
  after its writer's, and a report's line about somebody (or their name in
  anybody's words) only when it was written after THEIR moment; otherwise the
  line goes and the name becomes "someone in the group".
- **What comes back is checked** (`check.ts`): ids that were sent, whole
  grades from 1 to 10, one per answer; a theme's groups worked out from what
  it cites, never Claude's list, and a title or line that repeats six words
  of a check-in dropped; a hand only for a fellow's label that was sent,
  resting on their own answers or a report that names them, and a hand that
  cites or mentions a check-in dropped whole.
- **Kept** (`courseWeekReviews/{runId}__{weekId}`, `store.ts`): three parts,
  each replaced whole by its next answer, so one that failed says so and the
  others stay, and "Ask for this part again" asks for it alone. People by
  account; Claude's words keep its labels and the page puts names back from
  who holds a place NOW, so somebody who gave their place back drops out,
  and a grade whose answer has changed since leaves the chart. Deleted with
  the run (`weekReviews`); an account's deletion takes the account out of
  every review (`clearWeekReviewEntries`). The rules refuse every browser.
- **The page**: the draft grades as a chart in the theme's accent with each
  count beside its bar, and "Read the strongest 6" and "Read the weakest 6",
  each answer a link to the reading view of the person's week at the answer;
  what people found hard, each theme
  with its counts by source and the groups they came from, and never a
  check-in's words; might need a hand, the site's own facts (absent at the
  last two sessions without saying, from the Attendance tab's count; the week
  not started when the group met, or locked unsent; named under "might need a
  hand" or "hadn't done the readings" in this week's reports, `facts.ts`, never
  sent) beside Claude's picks, each line saying where it came from; Pangram on
  the week, as on the Coursework tab; and what was sent.
- **"Ask Rahul to have a word with Grace"** (`followUp.ts`, the route
  `.../review/follow-up`): one task for the person's group's live
  facilitators, `source: "review-follow-up"`, `assignees-only`, with fixed
  words and no reason (the reason may be Claude's or a check-in's, and
  neither may reach a facilitator), due at the group's next session, made
  once a week per person. The you-have-been-added email goes as it is made,
  on each facilitator's tasks row (a grid send); the task is born notified.
  Its `sourceRef` names the run, week, group and person (`aboutUid`): the
  run's destroy sweeps it (`reviewFollowUps`), and the person's account
  deletion deletes it, because it names them.
- **Schedule an explainer**, from each theme and with a typed topic: see
  "Explainers" below.
- **Beside the team's rating of an answer**: on the reading view of one
  person's week, an admin who may review the answer is shown Claude's draft
  grade for it under the rating for the team, with the review's own line that
  grades are for choosing what to read first, ONLY ONCE THAT ADMIN HAS SAVED
  THEIR OWN RATING of the words read now (Zach, Fri 13 Nov 2026; a rating of
  earlier words, the answer changed since, does not count), so the grade never
  leads the rating. Before then the grade's place says "Claude's draft grade
  shows here once you've saved your own rating." and the page is handed
  nothing of the grade; somebody else's rating does not count. Saving a
  rating, or taking it back, draws the page again, so the grade appears and
  goes by itself. It is read through the review's store (`readDraftGrade` in
  `src/lib/courses/weekReview/store.ts`), by the reading view's loader alone
  and after its admin check, and there is no row, and no line, while the
  words read are not the words graded. The week's review page still shows its
  draft grades as it always has, and the page of one question across a group
  shows none. `tests/claude-output-readers.test.mjs` lists the reader and holds
  the rating rule; `tests/course-reading-view.test.mjs` runs it (not rated,
  rated, taken back, the lead's rating).

`tests/week-review.test.mjs` reads every message that would go, the checkers,
the facts, the page as every reader, every press and the follow-up as every
caller, and the account cascade; `tests/claude-output-readers.test.mjs` walks
the tree for every reader of a review, both ways, and fails one in the notes
kept about a person.

### Explainers

An explainer is a few minutes at the start of a session in which somebody on
the committee (or an admin) explains one topic, scheduled by an admin from a
week's review: "Schedule an explainer" on each theme of what people found
hard, or on the review's Explainers card with a typed topic. The form is a
page under the review (`.../weeks/[weekId]/review/explainer`, `?theme=N`
opening it from the review's Nth theme), an admin's alone as the review is:
the programme's lead is shown the review's calm "admins only" and nothing is
read for them. `src/lib/courses/explainers/` holds it;
`courseExplainers/{autoId}` is the record.

- **What it is made of.** The topic, the admin's own words on one line, at
  most 120 characters (a theme's title to start from, which the admin may
  change); who explains, anybody whose role is committee or admin, read and
  held to that on the server; how long, 5, 10, 15 or 20 minutes; and the
  sessions, each live group's NEXT session that meets (the soonest of its
  own sessions, at its own day and time, that is not cancelled and has not
  started), listed in the order they meet, the theme's groups ticked. A group
  with no session to come that has a day and time is not listed, and the
  form says so. The record keeps nothing of the review: no theme, no count,
  no words of Claude's, so nothing that reads an explainer reaches what
  Claude returned (`tests/claude-output-readers.test.mjs`).
- **One to a session.** A session that already starts with an explainer is
  shown as taken, and the route refuses a second inside the transaction that
  writes the record, so two presses never put two on one session. Each
  session asked for must still be its group's next, or the press is refused
  and the page says to look again.
- **What "Schedule for N groups" does.** One record, one task per session
  for whoever explains (`source: "explainer"`, `assignees-only`, due when the
  session starts, the session's day, time and room and never a link to join;
  an online session says to ask its facilitators for the link), and ONE
  email to them for all of it, on their tasks row (a grid send, behind the
  site's task-email switch), with the push beside it. The tasks are born
  notified, so the task system sends nothing more. The line under the press
  says so: "Maya gets a task for each session, and an email if their task
  emails are on."
- **Who is told, and where.** Nobody in the groups is emailed for it. The
  group's facilitators see it on their session ticket at once, on the group
  page and on Home ("Starts with an explainer: 10 minutes on ..., by Maya.
  Then the week as planned.", and under the ticket who scheduled it from
  which week's review); each person in the group sees "Your session starts
  with a 10-minute explainer on ..." on their own ticket (the overview's
  `nextSession.explainer`: how long and what about, never who); and "Week N
  is open" carries that line when it is built, so it is in that email only
  when the email had not gone when the explainer was scheduled. A ticket
  follows the session's key: a session moved for one week keeps it, and a
  cancelled one drops off every ticket (its task stays until somebody closes
  it). Names are each viewer's (`nameForViewer`): a facilitator who is not
  on the committee reads the name people go by.
- **The lead** sees, on the week's page on the Weeks tab, the explainers
  scheduled from that week's review (topic, how long, who, and each
  session), and the Surveys tab's Overview says under what was unclear "The
  week 3 review has an explainer booked for four groups." Never the theme,
  its counts or anything Claude said.
- **Cancel**, an admin's, on the review's Explainers card, asked once more
  before it goes: the record is stamped `cancelledAt` and kept, its tasks are
  archived, and every ticket and the week's email drop it. Nobody is
  emailed, so an email that has gone is never followed by another.
- **Deleting.** The run's destroy deletes the run's explainers
  (`explainers`) and sweeps their tasks (`explainerTasks`, a fourth sourced
  sweep of `tasks`), each counted in the dialog. An account's deletion leaves
  each explainer it gave, scheduled or cancelled, and takes its id off
  (`clearExplainerNames`: who explains, who scheduled, who cancelled), so the
  ticket says "Starts with an explainer" without a name; its tasks are left as
  every task is.
- **Rules.** `courseExplainers` refuses every browser, admins included: the
  route, the pages and routes that draw a ticket, "Week N is open" and the two
  deletions read and write it on the Admin SDK. Deploy the rules after this
  lands.

`tests/course-explainers.test.mjs` drives the page as every reader, the press
and Cancel as every caller, both kinds of ticket, Home, the overview, "Week N
is open" (the line while the email has not gone, and no second email), the
week's page, the scrub and the account cascade.

### End-of-week notes

Beside a week's review, a week has **Notes** (`.../weeks/[weekId]/notes`,
"Review | Notes about people" at the head of both pages), offered from the
week's first session on, to an admin and to the programme's lead. Privacy
version 15 lets Claude draft, once a week, a short note on how each person is
doing, and version 18 says what it uses: "It is drafted after your session,
usually about a week after it, and uses your work on that week as it stands
then, sent or not, with the feedback, ratings and comments people on the team
gave it." (Versions 15 to 17 said "using only the work they submitted"; the
week's old Submit counts for nothing here since 18.)
`src/lib/courses/weekNotes/` holds it.

- **The door** (`door.ts`): the coursework door, the week a taught week of
  the run's plan, and each live group's session of it. Drafting waits until
  every group that meets the week has met (a cancelled or undated session
  does not count either way). The draft, save and discard routes pass
  `adminOnly`, so the lead is turned away there and on the session before.
- **Who**: the people holding a place, never a facilitator's own work. **No
  session, no note**: a week is drawn on for somebody once the session they
  were due at for it has ENDED ("drafted after your session"): the same
  "due" every reader of work asks (`weekDueOf`) and that very session's own
  end (`weekDueEndsAt`, both through `loadRunWeekStates`), never a second
  sum; cancelled with the group keeping pace, when it would have ended.
  Never before or during it, so not even an answer already sent, nor what
  is typed during the session. With no such session (no group, no time set,
  told their group after it started) the week is not drawn on.
  Nothing waits a number of days after the session: the press waits only
  for every group to have met (the door, above). The page counts who has
  nothing written this week or no session yet, and who wrote something
  none of which may be sent.
- **What is sent** (`noteDraftInput` in `src/lib/courses/coursework/input.ts`,
  the one builder, the profile's draft too; read by `gather.ts`): that
  week's work AS IT STANDS when the note is drafted, read by `loadAnswers`
  against the same sessions and clock: each reflection and box as last
  saved, each written answer as its latest saved words, sent or not (which
  is how its readers read it once the session has started,
  `readableAnswer`); counted under version 13 and first written after the
  person agreed to version 15. Claude's instructions and the message say
  "coursework" and "work", no longer "submitted". A week submitted under
  the old button reads as its latest words like any other. Each piece of
  feedback on an answer
  that went, or on the week, as a comment by its writer's role; each rating
  for the team of an answer that went, from 1 to 10 with its comment, its
  rater as "Rater 1".
  A writer's words go only when written after THEIR version 15 moment.
  Feedback from before pieces existed goes as its levels. NEVER a check-in
  or survey, a session report, Claude's own grades or a register: the
  gatherer imports none of their code, and `tests/week-notes.test.mjs` holds
  it. Claude is told the team's words are other people's views, and the
  facilitating question stays; "Offered to facilitate" is drawn beside a
  draft as a fact from this term's application, never sent and never in
  Claude's words.
- **The press**: "Draft this week's notes" sends one request per person from
  the browser, three at a time, each kept as it returns ("Drafted 12 of
  41…"), for everybody whose session has ended with something that may
  be sent and neither a draft nor a note from this week; a second press
  drafts only who is still without one. "Draft again" on a card replaces
  that unsaved draft, and the card says when a rating or feedback came in
  after it, or that what would be sent has changed (the work as it stands,
  so a change since the draft, sent or not, says so). A draft naming a
  label it was never sent is refused, never kept. Nobody is emailed.
- **Kept** (`courseNoteDrafts/{runId}__{weekId}__{uid}`): Claude's words with
  its labels, what was sent item for item (`builtFrom`, shown as "Built only
  from": the week's work "as it stood on" the day it was drafted, `asOf`; a
  draft or note kept before version 18 has no `asOf` and says the day its
  week was submitted, `submittedAt`), each "Rater N"'s account, a hash of
  the message, the model, when and whose press. Never on anybody's profile. Deleted with the run
  (`noteDrafts`); an account's deletion deletes the drafts about it.
- **Saved** (`keepWeeklyNoteIn` in `src/lib/memberNotes/store.ts`, in the
  transaction that deletes the draft): the admin's own words from the box,
  "Suggest for next term" with its boxes UNTICKED until a person ticks one,
  and who reads it, admins and the programme's leads unless the admin keeps
  it to admins. A `memberNotes` note with `draftedByClaude`, `kind: "weekly"`,
  its week and `builtFrom`; one per person per week. Refused while the week
  is not drawn on for them (no session of theirs that week has ended).
  The saved card says "Drafted by Claude from week 3. Saved
  by Zach."
- **The lead** reads the saved notes kept for leads, by the notes' one rule
  (`notesShownIn`, the lead's place), about somebody holding a place now:
  never a draft, a count of drafts or of who wrote what, and never the
  application's answer.
- **Deleting an account** deletes the drafts about it, and takes its
  feedback and ratings out of what every draft and saved note about
  somebody else was built from (`sourceUids`, `clearNoteSourcesBy`): "the
  ratings you gave" go with the account.

`tests/week-notes.test.mjs` reads every message that would go, the press as
every caller, the page as every reader, save and discard, and both
deletions; `tests/claude-output-readers.test.mjs` walks the tree for every
reader of a draft, both ways.

## Cutover: membership periods

Membership is a period-per-year object (`membershipPeriods/{periodId}`), and
one of them has to be marked CURRENT before any badge on the site can say
anything. Without that step every membership badge reads "not recorded", which
is indistinguishable from a broken deploy.

So, on each environment, as part of cutover and before anyone looks at a
profile:

1. Open **Admin, Membership** and create the period for the year. The year goes
   in as `2026/27`; the document id is derived (`2026-27`) and the `year` field
   keeps the slash, which is the same string `users.paidMembershipYears` has
   always stored.
2. Set the dates from the SU's membership year, and use the note for anything
   the next admin should know about that year.
3. Press **Make current**. That button is admin-only, and the route refuses
   anyone else: moving the pointer re-badges every member at once.

Then record members: from the table on the Membership page, or from their rows
on the Members tab. The rules need no deploy (every membership collection is
`allow read, write: if false`, which is identical to Firestore's implicit
deny), but the export DOES need one index: `memberships (periodId, tier)`,
which is what the CSV's tier ordering pages on. Deploy indexes before the first
export or it fails with a link to create it.

## Importing the SU list

**Deploy the indexes before the first import.** `firestore.indexes.json`
carries a `fieldOverrides` entry putting a COLLECTION_GROUP index on
`rows.matchedUid`. Firestore builds single-field indexes automatically for a
collection but never for a collection group, so that one has to be declared and
deployed by hand:

```sh
npx firebase deploy --only firestore:indexes --project <default|dev>
```

Without it the import still runs, and so does everything on the console. The
casualty is quiet and later: deleting an account sweeps the import rows that
name that person with a collection-group query, and an undeclared index makes
that query fail rather than return nothing, so the rows outlive the account.
Deploy it on a backend before its first import, not after.

The Students' Union sends a CSV. On **Admin, Membership**, under *Import the SU
list*:

1. Pick the period the list is for, and the tier to use for rows whose file has
   no membership type column (nearly always **paid**).
2. Choose the file or paste it, then press **Read the file**. This is a DRY
   RUN. It records nothing. It reports how many rows matched on a verified
   university email, how many on a sign-in email, how many matched only on a
   name, how many repeated somebody from an earlier line, and how many have no
   account here at all. Most society members have no account, and that is
   normal rather than a fault in the file.
3. Tick each name-only match you are willing to vouch for. They will not commit
   otherwise, whatever the browser sends, and the row records who ticked it.
4. Press **Commit**. It works in chunks of two hundred people and keeps going
   until the list is done, so a six hundred row file is three calls and a
   dropped connection costs you a press rather than the import.

Things worth knowing before you run it:

- **It never overwrites.** A person who already has a membership row for that
  period is skipped with the reason on the row, so a bursary you granted by
  hand this morning survives a list that says they paid. Settle those from the
  table.
- **Running it twice does nothing twice.** Committed rows are stamped, so a
  second press is a no-op.
- **A name matching two accounts is not a match.** It is reported unmatched
  with the reason, because there is nothing for a person to confirm except a
  guess.
- **An import survives closing the tab.** The panel lists every unfinished
  import on the period when it loads, so you can pick one up where it stopped.
  **Abandon** closes one you are not going back to: it deletes no rows and
  takes back no membership already recorded, it only stops the import showing
  as unfinished.
- **An upload that says it did not finish writing its rows** cannot be
  committed. Abandon it and read the file again. It means the dry run died
  partway through, so the row count on it is a promise the rows did not keep.
- **An alumni row will not take away a badge it cannot account for.** If
  somebody's account says they were a member this year and there is no
  membership row behind that, the row is skipped with the reason rather than
  quietly stripping it. Settle those from the Members page.
- **If a commit says the totals could not be moved**, the memberships were
  still written and only the four counts above the table are behind. Press
  **Recount** on the Members card: it counts the membership rows and rewrites
  all four.
- **Deleting an account deletes its import rows** and keeps the batch, which is
  the provenance behind every membership that import recorded.

## Exporting the membership list

**Export CSV** on the Membership page. Every export is recorded: who took it,
which period, how many people were in it, and the filename. If that record
cannot be written the export is refused, so a file never leaves without a log
line behind it. Say so if anybody asks why the button failed.

## Anonymous feedback, the admins' page

Numbers › Surveys › Anonymous feedback (`/admin/surveys/anonymous-feedback`),
admins only. It reads every application form (one query, for when this term
began), this term's kept entries (one range on `day`, at most 2,000) and the
oldest kept entry (one), never the waiting place. Dealt with and a note write
`dealtWith` and `note` on the entry, with the admin's uid, name and the time;
Download writes nothing; Delete this entry deletes that one kept entry, after a
confirm; the clear-out deletes kept entries sent before a chosen day no later
than a year before today, after a confirm that counts them. Each deletion
writes one record to `societyFeedbackDeletions`: who, when, one entry or a
clear-out, and how many, never what was in an entry. The whole of it is in docs/surveys.md, "Anonymous feedback for the
whole society".

## Destroying an admission round

Cancelling is the normal way to end a round, and it is the one to reach for
first. It is a status on the round, it stops the form and the reminders, and it
keeps every application, every review and every decision readable as history.
Nothing about a cancelled round is lost.

Destroying is the other thing. It removes the round, its stages, every
application made to it with the access-requirements answer filed beside it, and
every review written about those applications. It is for a round created by
mistake, a test round on a dev backend, and data somebody has decided must not
be retained. It cannot be undone.

**The member record is written first.** Before anything is deleted, each
applicant gets an entry at `memberRecords/{uid}/applications/{roundId}`: when
they applied, what for, the outcome, the score summary and the reviewers' notes
as plain text. That record hangs off the person, so it survives the round, and a
later application can be read with the history in view. If any one of those
writes fails the destroy REFUSES and nothing is deleted, naming the applicants
whose record could not be written.

Settling a round writes the same records, so in the normal case every entry
already exists and the destroy writes nothing. It fills gaps and it never
rewrites an entry that is already on file, which matters for one specific
reason: an entry's reviewer notes are built from the reviews that exist at the
moment it is written, and deleting an account deletes the reviews that account
wrote. Rewriting a settled entry could therefore drop a departed reviewer's
assessment that had been safely kept. So "0 member records written" on a
destroyed round that had settled is the healthy answer, not a sweep that failed
to run.

How to run one, on Admin, Admissions, the round's own page:

1. Move the round out of **Open** or **Deciding** first. The destroy refuses
   both, and the refusal says so: an intake somebody can still apply to would
   lose an application mid-sentence, and a round mid-decision has decisions that
   are not on anybody's record yet.
2. Open the **Danger zone** at the foot of the page. It reads a live manifest:
   how many applications, private access-requirements rows, reviews and stages
   will go, how many member records the destroy guarantees are on file first,
   and how many people lose the Admissions entry in their sidebar.
3. Type the round's label exactly. The check is byte-for-byte and nothing is
   trimmed. A round with no label cannot be destroyed until it is given one.
4. Press it and leave the dialog open. A large round takes more than one pass;
   the dialog repeats the call itself and shows the running total.

Things worth knowing before you do it:

- **Nobody is emailed.** Not the applicants, not the reviewers. If somebody is
  owed an explanation it is a conversation to have, not a template.
- **Admins only.** An `approveCourse` holder authors rounds and can see this
  page, but the two routes behind the danger zone refuse anybody else.
- **The runs are untouched.** A round feeds course runs, and the runs outlive
  it. Somebody sitting on a cohort keeps their place when the intake that put
  them there is destroyed.
- **People an application form handed over to a run, and who are not in a
  group yet, are then told they are on nothing.** Their rows stay on the
  run and the board still places them, but until each is in a group their
  member area knows they hold a place only from the application the destroy
  removes. So Home and the list of their programmes say "not on a programme
  yet" to them until they are placed. Put everybody in a group before
  destroying a form whose people are on a run ("Placing a term's accepted
  people on a course run").
- **Two logs survive.** `emailSends` (what was sent to whom) and `dataExports`
  (which spreadsheets were downloaded, and by whom) are append-only records that
  outlive what they describe. The manifest counts both and marks them kept.
- **The Admissions sidebar entry disappears for some reviewers.** The flag
  clears for anybody this round named who is named on no other round. It is a
  nav hint and nothing else, so a person who is appointed again gets it back.
- **An interrupted destroy resumes, and the round is frozen until it does.**
  Every attempt opens a row in `destroyAudits` before anything dies, and a row
  with no `completedAt` is a destroy that stopped. The round's page shows it on
  the next visit and offers to carry on; the fact of the destroy, who ran it and
  what it removed outlive the data either way.

  A round that is part way through a destroy also carries a marker, and while it
  is there the status control refuses every move with a sentence saying so. That
  is deliberate and it is the only case where a round will not budge: half of it
  is already gone, its status still says whatever it said when the destroy
  started, and reopening it would take applications that finishing the destroy
  would then delete. The only way forward is to resume, and the marker
  disappears with the round.

## Facilitators' notes about people

On a course an intake of a per-course term names, a facilitator's session
report comes in two parts. A combined form's course keeps the eight
questions, exactly as before, and every report already stored keeps every
answer and every reader.

### The two parts

1. **"Anybody to mention?"** Every person the session's register has down as
   having come (present, late or left early; in the room or online; a visitor
   from another group too), each with three choices that are on or off, any
   number at once: "Hadn’t done the reading", "Stood out", "One for the
   committee", and an optional note (at most 300 characters) with the quiet
   line under it. Never the writer or the group's facilitators, and never
   somebody asked to accept their group who has not (they are no row for a
   facilitator). "Save and go to the questions" keeps the notes; "Nobody this
   week" keeps an empty list, and asks first when something is chosen.
2. **Three questions**: how it went (really well, well, mixed, hard going),
   anything the lead should know, and whether the writer wants a hand (with
   what would help, kept only beside a yes). "Send my report" sends it.

Both are `PUT /api/courses/groups/[groupId]/session-report`, the one writer,
told apart by the body (`part: "people"` or `part: "questions"`), behind the
same gate as the eight questions: the group's live facilitators, each their
own report, and whoever took the session's register. Before any note is kept
the route asks `writesNotesAboutPeople(gated)`
(`src/lib/courses/sessionReports/context.ts`), the one predicate for who may
note people. Part two sends only the notes that still stand: about people the
register still has down as having come, and none from a writer that
predicate answers no for, so a register corrected between the two parts
leaves no note about somebody who was not there.

**Which kind a press takes.** A report already stored decides its own kind,
and neither kind is ever written over the other: a report of the eight
questions sent on a course before it took two parts is drawn and changed as
the eight questions, and a report in two parts never takes them. With none
stored, the course decides: two parts where an intake names it, the eight
questions anywhere else. A press of the other kind is a 400 that writes
nothing. When the terms cannot be read and nothing stored decides, every
press is a 503 that stores nothing ("Your report wasn’t sent. Check your
connection and try again."), except on a run a combined form names, where the
eight questions go on as they always have (`runNamedByIntakeIfKnown`, which
reads the combined forms again as `runOpensWeeksWhenReady` does).

### How it is kept

On the report itself (`courseSessionReports`, closed to every browser), never
in a collection of its own: `kind: "two-part"`, and in `answers` the
`mentions` (`{uid, notRead, stoodOut, committee, note}`, one entry a person
with at least one choice), `howWord`, `forLead`, `wantsHand`, `handNote`
(`how` stays null). `mentionsSavedAt` is when part one was last saved.

**Part one alone is not sent.** It stores `sentAt: null`, and every reader
of reports reads sent reports only (`isSentReport`): the programme's reports
page, the Overview's counts, an intake's home, the admins' week review, the
lines beside written work and the notes' own reader. What asks only whether
a record is kept against a session (the week plan's check, a group's removal,
pushing a session back) counts it, since it is kept by the week as a sent
report is.

Staff's lines sit on the same report and no save of the writer's touches them:
`spokenTo.{uid}` (the lead's talk after a second note), `committeeSettled.{uid}`
(`how: "flag"` when an admin set the Prioritise flag from a suggestion,
`"not-now"` otherwise) and `followUp` (somebody followed up the hand asked
for). `forCommittee` is true while any mention is one for the committee, so
the admins' list is one equality. Every uid those maps are keyed by is in
`aboutUids`, and every member of staff named inside them (`byUid`,
`followUp.doneByUid`) is in `staffUids`. A writer of staff's lines writes them
only through the store's patches (`spokenToPatch`, `committeeSettledPatch`,
`followUpPatch` in `src/lib/firestore/courseSessionReports.ts`), inside a
transaction over the report it read: each writes its map whole and works both
arrays out again, so neither can be forgotten.

### Who reads them

The course's lead and admins, and nobody else: never the person, never their
group, never another facilitator of the group (each writer reads their own
report back on their own form). Notes are read in three places. By person and
across reports (one person's notes, the second notes, the suggestions for the
committee), only through `src/lib/courses/facilitatorNotes/reader.ts`, whose
functions each take a reader its own gate mints. Report by report, behind each
page's own gate, through `twoPartViewOf` in
`src/lib/courses/sessionReports/readers.ts`: the programme's reports page (its
lead and admins) and the writer's own closed page (their own report). And the
writer's own form, their own report so far. The reader's gates:

- `forLeadOrAdmin(db, user, runId)` (an admin, or a lead of the programme
  or intake that names the run, every co-lead who stands included):
  `notesAbout(reader, runId, uid)` and `secondNotesOn(reader, runId)`, never
  about the reader themselves, and only notes the session's register still
  supports (the rule the committee's list and part two keep). How a
  suggestion was settled is shown to an admin alone.
- `forAdmin(user)`: `suggestedForCommittee(reader)`, the open suggestions
  across every course, never the reader's own.
- `forReportWriter(db, user, groupId, sessionKey)`: the signed-in writer,
  through the report's own gate asked inside it, minted for their own uid:
  `ownEarlierNotes(writer, runId, uid)`, their own earlier notes and nobody
  else's.

Each note it hands on carries its group's name and when its session starts
(`sessionPlacesOf`, the reports page's own), and its writer's name, or "A
former facilitator" once the writer's account is gone. A second note carries
who wrote the notes it counts. Each report on the programme's reports page has
an anchor of its own (`reportAnchorId`), for a link to that one report.

The programme's reports page (lead and admins) draws a report in two parts
with each note as "Name: Hadn’t done the reading, Stood out" and its note,
through the module's words. `tests/facilitator-notes.test.mjs` walks `src`
for every file naming the stored keys and every importer of the module.

**A second note**: "Hadn’t done the reading" about one person on two
different sessions of one course, whoever wrote them (two facilitators on one
evening count once). The lead's prompt is open while some report holding such
a note has no `spokenTo` line for the person; another such note on a report
not yet marked opens it again. Nothing lapses by itself: it is worked out
when it is read.

**Not sent out**: the admins' week review sends no note and no `handNote` to
the outside model, and the lines beside written work read the eight
questions' picks only.

### From facilitators, and the lead's two lines on Home

On an intake's course, an admin and the course's leads (every co-lead who
stands) read every note about a person on that course on the person's panel
beside the People list and at the top of their page on a phone, and on the
laptop's person page after the team's notes: the card "From facilitators",
newest first, each note's week and day, its choices and its note, and who
wrote it ("{writer}, {group}’s facilitator"; "covering {group}’s session" for
whoever took the register in a facilitator's place; "A former facilitator of
{group}" once the account is gone). Its foot says who reads them: "Only you
and the admins read these." to a lead (every other lead named after "you"),
"Only the course’s lead and the admins read these." to an admin. Read through
`src/lib/courses/personPage/fromFacilitators.ts` (`notesAbout`, behind
`forLeadOrAdmin`), from the person page's loader after its own gate; nothing
is drawn about the reader, or while no note stands.

After a second note the card asks "Noted as not prepared twice. Talk to
them." ("{n} times" beyond two) with "Mark as spoken to", and the course's
Home says under Needs you, in amber, "{name} has been noted as not prepared
twice. Talk to them." with who wrote the notes and in which weeks, the way to
the panel, and the same press (`src/lib/applications/intakes/home/noteLines.ts`,
one line in the home's loader). `POST .../programmes/[programmeId]/people/[uid]/spoken-to`
stamps `spokenTo.{uid}` (who pressed, when) on every report holding such a
note about the person with no stamp, through `spokenToPatch`
(`src/lib/courses/facilitatorNotes/leadLines.ts`). The card then says "{first
name} spoke to them on {day}." (who pressed; the day alone once that account
is gone) with "Undo", and "If {first name} is noted again after this, Home
asks again.": a note on a report not yet stamped opens it again. `DELETE` with
the press's time takes off exactly that press's stamps. The notes stay.

A hand a facilitator asked for in a sent report ("Yes, please" to "Do you
want a hand with anything?") is a line under Needs you too: "{first name}
asked for a hand in the week {n} report", what would help quoted, "Read it"
(that report on the reports page, by its anchor) and "Done", which stamps
`followUp` (who, when) through `followUpPatch`
(`POST .../programmes/[programmeId]/reports/[reportId]/follow-up`). Never a
report the reader wrote.

Both routes refuse a view-as session first, then decide from the term
(`loadHubProgrammeRun`) and the notes' own gate; a course of a combined form
keeps no such notes and is refused. Nobody is emailed and nobody is told:
not the person, not their group, not the facilitator who wrote the note.
`tests/from-facilitators.test.mjs` asks both, and draws the card and Home, as
every kind of reader.

### Suggested for the committee (admins)

The Flags page's second view, `/admin/flags?view=suggested`, lists for
admins the people facilitators picked out as "One for the committee", one row
a person: their latest open suggestion (course and group, who wrote it and
the session's day and week, its note, "and {n} more" for the rest) and the
sessions they came to on that course, from their place's stored attendance.
A note about a session somebody came to on a one-week visit says so under
the group, in the host's register's words ("Visiting from {group}"). A note
the session's register no longer supports (the person since put down as not
having come) is not listed while the register says so, as part two would no
longer send it. There is no count of coursework here: none is stored for one
person. It is read through `GET /api/admin/committee-suggestions` and
`src/lib/courses/facilitatorNotes/committee.ts`, behind `forAdmin`; it reads
no flag, so it records no opening, and never lists the reading admin's own
suggestions. A person's record opened from a row leads back to this view.

"Set Prioritise" opens the existing flag form held to the Prioritise kind,
about the suggestion's course, with the note as its reason (the form's
`start`, with `kindHeld`); the flag is saved through the flag routes as any
flag is. Only once the form says a Prioritise flag saved, and at once for
"Not now", `POST /api/admin/committee-suggestions/[uid]` stamps
`committeeSettled.{uid}` (`how: "flag"` or `"not-now"`, who and when) on
every report holding an open suggestion about the person, through
`committeeSettledPatch`. A flag that does not save stamps nothing; a stamp
that fails after the flag saved leaves the line open, and the row says so
and offers Try again alone. A suggestion in a report written later is open
again; the same report saved again by its writer keeps the stamp. Leads and
facilitators see neither the list nor what an admin decides, nobody is
emailed and the person is not told.

### Deletion

Deleting an account takes the person's mention out of every report, and
their lines out of `spokenTo` and `committeeSettled` (written whole inside
the report's own transaction, so no uid is read as a dotted path);
`forCommittee`, `aboutUids` and `staffUids` are worked out again. Deleting the
account of a member of staff named inside a line (found by `staffUids`) makes
that `byUid` or `doneByUid` null and keeps the line with its time and its
`how`, as who pressed is cleared elsewhere. A report the account wrote and
sent stays, in two parts, with no writer, as any report does; part one it
never sent, which nobody else could read, is deleted with the account.
