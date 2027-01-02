# The week editor: Start from another term

This part of the week editor (`docs/week-editor.md`) fills the empty weeks of
an intake's run from another term of the same course, or from a saved set of
it. It is pressed from the head of the intake's Weeks tab
(`OutlineHead.tsx`), opens a dialog over the tab
(`src/features/applications/weeks/outline/StartFromAnotherTerm.tsx`), and
calls one route, `/api/courses/runs/[runId]/start-from`. What it fills, keeps
and leaves is `src/lib/courses/weekEdit/startFrom.ts`; its words are
`src/lib/courses/weeksTab/startFromWords.ts`. Nobody is emailed.

The older copy page (Copy weeks from the course, `clone-weeks` and
`apply-template`) is unchanged, for both kinds of term. A programme on a
combined form keeps it as its only copy.

## Who

An admin, or the lead of the intake that names the run while they stand
(`intakeLedBy`), decided from the terms before the body or anything of the
run is read. A view-as session is refused first, then a missing session.
Everybody else meets the same 403: a facilitator, a reviewer, the lead of
another course, a member. A run no intake of a per-course term names (a
programme on a combined form) is refused for everybody, an admin included, in
the gate's own word, as the week editor's See it as refuses such a run.

## The route

- `POST` reads what would happen and writes nothing. The body may name the
  source (`{ source: { kind: "term" | "saved", id } }`); with none, the first
  offered is read. The answer:
  - `term`: the term's name.
  - `sources`: first the course's other runs that hold at least one week with
    something in it, newest start first (`loadTermSources`, the route's own,
    not the older page's `loadCopySources`), each `{ kind: "term", id, label,
    weeks, earlier }`: `weeks` counts the weeks that hold something (a title,
    a summary, blocks, or the older kind of content), never the week pages,
    and `earlier` is true only when both runs have a start day and its is
    earlier. Then its saved sets (`loadTemplateList`), each `{ kind:
    "saved", id, label, by, savedOn }`: who saved it, and the day, or null
    when none is stored.
  - `source`: the source read.
  - For it: `fills`, the week numbers that will be filled; `stays`, every
    taught week of this run's plan that is not empty, lowest first, each
    `{ weekNumber, source, why, title, contents, groupLine, open, mark,
    replace }`: `source` is the source week it would be replaced from (`{
    weekNumber, title }`), or null when the source has none written as
    blocks for it; `why` is the step's own sentence for why it stays
    (`STAY_REASON`: it has something in it; a group reads its own copy of
    it); then what its keep or replace row draws (see Keep or replace,
    below); `older` and `pastPlan`, the source weeks written the older way
    and past this term's weeks; `refused`, each empty week that will not be
    filled with why (somebody else has it open, in the lock's own sentence;
    or its source week could not be stored as it is, in the Save's own
    sentence); `guide`, which of Start here and the Glossary come: only
    with a week to fill, and only where this run has none; and `pages`,
    Start here and the Glossary where this run has words and the source has
    its own, each `{ page, mark }`, to keep or replace.
  - The body may also name the weeks marked Replace (`replace: [weekNumber,
    ...]`); each comes back with what replacing it would do.
- `PUT` names its source, reads the same again, then fills, and replaces
  what is marked: `replace: [{ weekNumber, mark, confirm }]` and `pages: [{
  page, mark }]`. The answer: the weeks filled (`filled`), each week not
  filled with why (`notFilled`), which of Start here and the Glossary came
  (`guide`), the weeks replaced (`replaced`) and each not with why
  (`notReplaced`), the course pages replaced (`pages`) and each not with why
  (`pagesNotReplaced`), and every id given a new one, by week (`reminted`:
  where it sat, the id it came with, the new one, why).
- A body whose weeks or course pages to replace are not lists the dialog
  sends is refused (400) before anything of the run is read.
- The source is checked as the older copies check theirs: another run of the
  same course, or a saved set of it. This term itself is refused (400). A
  term or a set of another course and one that is not there are refused
  alike (400, "That isn't a term or a saved set of this course, so its weeks
  can't come here."), so a lead learns nothing of another course's ids. A
  term of this course that is being deleted is said to be gone (404).
  Nothing is written.

## What comes, and where

Week N of the source goes to this run's `wNN`, the address every page reads
week N by, and only:

- where week N is a taught week of this run's plan. A source week past the
  plan is not copied, and the dialog says so;
- where the source week is written as blocks. One written the older way is not
  copied, and the dialog says so;
- where this run's week N is empty: no page, or a page holding only
  bookkeeping, and no group's own copy of it (`weekDocIsEmpty`, the copy
  page's own rule, unchanged). A week with anything in it stays as it is,
  unless it is marked Replace (Keep or replace, below);
- where nobody else has week N open. The read asks each week's lock, so a
  week somebody else holds is said, in the lock's own sentence, as not to be
  filled, and is not counted in "Fill {n} weeks": the count before the press
  is the count the press can fill. The press meets the lock again inside
  each week's save.

A source week that holds no title, summary or blocks is not listed at all.

Its title, its summary and its blocks come. Dates, ready marks, owners, the
way a week meets and anybody's work do not: a filled week is unpublished and
not ready, so shut to participants, and its owner and way of meeting are this
run's. The facilitators' side belongs to the course, so nothing of it is
copied.

### The ids

Kept (`settleCopiedIds`, beside the editor's `settleIds` in
`src/lib/courses/weekEdit/saveWeek.ts`), as every copy of a week from another
run has kept them: every store of people's work is keyed by run, so an id from
another run never meets anything done on this one. An id is given a new one,
with its kind's prefix, only when it is missing, is not one the site can use,
is used twice in the copy (the second and later), or is already used by
another week of this run or a group's own copy of one, since a tick is kept by
run and item id with no week. What points at a re-minted id inside the week
(This week's covers, a talk's pack) follows it. The editor's Save keeps only
an id the stored week holds, so it is not used here: an empty week holds none.

## Each week is a Save

Each week is held to the week editor's Save's own checks, through the one
function both call (`weekToStore` in
`src/lib/courses/weekEdit/storeCheck.ts`: what the reader of weeks stores,
settled, the paste's checks, facilitator material, and what the course may
not set), asked of the source week as the week before. So a week is copied as
its source stands: what the source already stores passes, as it would pass
the source's own next Save; a This week of its author's own comes with it;
nothing is settled again; and only what could not be stored as it is (a block
the reader would cut, facilitator material) refuses a week. The read builds
each week the same way, so such a week is said before the press as not to be
filled.

Then it is written through the one save of a week (`saveWeekBlocks`):

- refused while somebody else holds the week's lock, in the lock's own
  sentence;
- checked again inside the save that the week is still empty, else left with
  "something was put in it meanwhile";
- the week as found kept first in its history where there was a page;
- one record in the week's history, kind `copied`, with the line "Started
  from {term}'s week {n}." or "Started from the saved set {label}, week
  {n}.", which the History page lists and a restore brings back like any
  other.

Each week is its own transaction: one week refused never stops the rest.
Every reader of a save's kind reads `copied` as it reads `editor`
(`tests/week-save-kind-readers.test.mjs`).

## Start here and the Glossary

Where this run has none, they come only with a fill that fills at least one
week: a press that fills none writes neither, and a read with no week to fill
offers neither. (Where this run has words, each is kept or replaced: see Keep
or replace.) Each comes only where this run has none, read through its one reader
(`runGuideFields`) and written onto the run through the Admin SDK as the
guide's own route writes it, in a transaction that reads the run again. They
have no publish step, so people with a place read them as soon as they
arrive: the dialog says so before the press, and the line afterwards says
which came ("Start here came across.", "The Glossary came across." or "Start
here and the Glossary came across.").

## The dialog

The sources as a choice, the course's other terms first, then saved sets,
each read again when it is chosen. A term's card is its label, with "An
earlier term. {n} weeks." under it when it is one and the count alone ("{n}
weeks.") otherwise; a saved set's is "{label}, saved {day}" when the day is
stored, with "A saved set, by {name}." under it. Then the weeks it fills
and how many weeks have something in them, a Keep mine or Replace row for
each of those weeks and for each course page offered (Keep or replace,
below), the weeks that will not be filled and why, the weeks not copied and
why; What comes across and What doesn't, only when the press writes
something; Nobody is emailed; Cancel and the press. Afterwards lines under
the head's buttons say how many weeks were filled and replaced, which of
Start here and the Glossary came or were replaced, and why each week or
page that was not was not, and the tab is read again.

What the dialog decides is pure, in `src/lib/courses/weeksTab/startFromDialog.ts`:
the card ticked (the source asked for while its read is on its way, else the
source last read; after a failed read of a newly chosen source, the choice
goes back to the source last read, which is what Fill sends), each card's
name and line, the rows offered, the press's words, whether it may be made
and what it sends, and the lines afterwards. A read opened with no source
chosen starts on the most recent term that starts before this one
(`defaultSource`), else the first offered.

## Keep or replace

A week that stays (it has something in it, or a group reads its own copy of
it) and that the source has a week for is offered as a row: "Week {n}:
{title}" with this term's own title, what is in it in the outline's words
("{n} sections", "Nothing in it"), and, where live groups read their own
copy of it, one line naming them ("{group} reads its own copy of week {n},
which this doesn't change."). Keep mine is chosen to start, for every
source chosen. Start here and the Glossary are offered the same way where
this run has words and the source has its own, to the intake's lead as to
an admin: the lead saves both, as the course pages' save route
(`guide/[doc]/save`) admits them.
Nothing is replaced unless it was marked Replace and the press sent it.
Under the weeks' rows, whatever the course pages: "What you replace stays in
its History. A course page that already has words asks the same: keep, or
replace."; with course pages offered and no week's row, the second sentence
alone before the course pages' rows (`rowLines`).

### A week replaced is the editor's Save of the source week

`buildReplace` in `startFrom.ts`:

- the week's title (when the source week has one; a save never writes an
  empty title), its summary and its blocks become the source's;
- the ids are settled as a fill settles them, with the week's own ids beside
  them (`settleCopiedIds` with `own`): an id the week holds as the same kind
  stays, so work on it keeps showing, even where another week holds it too;
  one it holds as another kind is given a new one (`otherKind`), so the
  thing it named is taken out and asked about; a fresh id never takes one of
  the week's;
- a reading the week holds under the same id at another link is taken as the
  editor's Save takes it when told it is a different reading: the same
  reading while nobody has ticked, rated or written a note on it, and once
  anybody has, a different reading, given a new id (`differentReading`) and
  listed in the question ("the reading “{title}”, now a different reading
  ({n} people)");
- an id people have work stored on that the week does not hold now (one an
  earlier save or replace took out, a different reading among them) is given
  a new id (`notHere`), as the editor's Save gives one to every id the week
  does not hold (`settleIds`); the ids people have work on are read from the
  Save's own read (`readSaveWork`), every map of it. So a later replace from
  a term that still holds that id never brings it back, and no tick, rating
  or note made on one reading shows as done on another; nothing showing is
  taken out by it, so the question lists nothing for it;
- held to the Save's own checks (`weekToStore`) asked of the source week as
  the week before, as a fill is, so the source week comes as it stands;
- refused, for that week alone, in the Save's own words wherever it has
  them: somebody else has it open (the lock's sentence); it changed since
  the read (its mark, `saveMarkOf`, checked here and again inside the save);
  it is written the older way (`EDIT_REFUSAL.notBlocks`); a sent answer's
  due rule would change (`dueLockedChanges`); a written answer somebody
  wrote in would change between one box and labelled boxes
  (`writtenAnswerReshaped`, read again inside the save); it already holds
  exactly what it would be replaced with;
- THE ONE QUESTION: `takeOutOf` and `waitsForYes`, the very functions the
  editor's Save asks, over what is stored and what people have done
  (`readSaveWork`). The read answers, for each week marked Replace, the
  rows (each block in the Save's own line, with how many people, never
  who), their total, the mark of exactly that list, and the sentence the
  row shows ("Replacing it takes out {n} things people have answered: ...
  Their work is kept, and comes back if you restore week {n} from its
  History."). The press is the yes: it carries each week's mark and its
  list's mark, and the server works both out again, so a week whose list
  changed since (or that was sent with no yes where something is taken out)
  is refused alone, with the list as it is now;
- written through the one save of a week, kind `copied`, the week as found
  kept first, with the line "Replaced with {term}'s week {n}." or "Replaced
  with the saved set {label}, week {n}.", and the question's total as the
  record's `takenOut`.

The week's ready mark, published, owner and way of meeting are its own and
stay, so a ready week replaced is live at once: the row says so when it is
marked ("Week {n} is open to participants, so they read the new version as
soon as it is replaced."), and the dialog's head says only of the weeks it
fills that they arrive as drafts ("Fills the empty weeks of {term}. Each
week it fills arrives as a draft, to change as you like."). A group's own
copy of the week is never touched.

Nothing is deleted. Ticks, answers and links on what a replace takes out
stay stored with the people who made them, stop showing and counting, and
come back when the week's version before the replace is restored from its
History. A pick of a pack, or a case given in a talk, comes back the same
way unless the person has since picked again in that same block (or been
given a case again in that talk), which replaces it, as the question's own
line says ("a new pick in this block replaces theirs").

The weeks a press writes (filled and replaced) are built lowest first, each
seeing the ids those before it wrote; an id another week of the run holds,
its groups' copies included, is given a new one, and a week replaced never
counts its own ids as elsewhere.

### Start here and the Glossary replaced

Neither keeps an earlier version, so a replace takes out the words it
replaces for good, which the row says when it is marked ("Start here keeps
no earlier versions yet: replacing it takes out its words for good."). Each
is written in the same transaction as any Start here or Glossary a fill
brings, only when it is still the page the dialog read (`guidePageMark`):
one changed since is refused and kept. A page not offered to the caller is
refused if sent anyway. A replace of a course page alone is a press of its
own ("Replace Start here").

### The press

"Fill {n} weeks" when nothing is replaced, "Fill {n} weeks and replace
{m}" when both, "Replace {m} weeks" when nothing is empty; the course pages
are counted under What comes across ("Start here, in place of this
term's"), not on the press. It waits until every week marked Replace was
read with it marked, so its question is under its row first, and until the
latest read is back it is shut and marked busy (`aria-busy`). Keep mine and Replace
are never shut while a read is out, so focus stays on the one pressed: a
press then is taken at once, the row shows it, and the dialog reads again for
the choices as they are now; only the latest read's answer is taken, so an
earlier one landing late never undoes a press (`marksOffered` lets go of a
mark on a week the latest read has no row for).

## Known limits

- The run's other weeks and its groups' copies are read once, before the
  weeks are written: an id typed into another week in that moment is not
  seen, nor a group's own copy of an empty week made in that moment.
- What people have done on a week being replaced is read just before its
  save, as the editor's Save reads it: a tick landing in that moment is not
  in the question, and is kept like everything else.
- An id this run's weeks held only in an earlier version (their histories) is
  not read. For a replace this changes nothing anybody sees: an id people
  have work on is given a new id whether or not a history holds it. A fill of
  an empty week keeps the ids it copies that no week holds now, as the first
  half has always kept them.
- A filled week's copied version can be restored like any other, but
  restoring the version before the fill does not undo it. A week that had no
  page has no earlier version to go back to. A week filled over a page
  holding only bookkeeping goes back to no blocks but keeps the copied title,
  since a restore never writes an empty title, so it is no longer empty and a
  later Start from another term leaves it as it is.

## Tests

- `tests/week-editor-start-from.test.mjs`: what fills, stays (with its
  source week and why) and is not copied over the tree's week fixtures; the
  ids; the words; the dialog's choice, card lines and lines afterwards; the
  route as the intake's lead and an admin; the terms offered and their
  counts; everybody refused; a view-as session; a combined form's run; a
  source of another course and one not there, alike; a week somebody else
  holds, before and at the press; a press that fills no week, which writes
  and says nothing of the guide; a source week the Save would not store; a
  week given something after the read.
- `tests/week-editor-start-from-replace.test.mjs`: keep or replace. The ids
  a replace keeps and gives new; its words; what the dialog decides; the
  read's question and rows; the press as the intake's lead and an admin (one
  record, the ready mark kept, every row of people's work still stored, an
  id kept as the same kind still found, a restore bringing it all back, a
  group's own copy untouched); each refusal alone, the rest written; Start
  here and the Glossary; everybody else refused; and the guard that the
  question here and the editor's Save's are one (the same functions, and
  over the week fixtures the same rows as the Save's own 409).
- `tests/week-save-kind-readers.test.mjs`: every reader of a save's kind.
- The editor's Save keeps its own suites, unedited
  (`tests/course-week-save.test.mjs`, `tests/course-week-save-intake.test.mjs`).
- `tests/e2e-emulators/editor.spec.mjs`, two steps: the lead fills an empty
  week from an earlier term and opens it in the editor; and the lead
  replaces a week holding a reading somebody ticked from another term, after
  the question with its count, and finds the record in its History.
