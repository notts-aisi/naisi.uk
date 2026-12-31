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
    `{ weekNumber, source, why }`: `source` is the source week it would be
    replaced from (`{ weekNumber, title }`), or null when the source has none
    written as blocks for it, and `why` is the step's own sentence for why it
    stays (`STAY_REASON`: it has something in it; a group reads its own copy
    of it); `older` and `pastPlan`, the source weeks written the older way
    and past this term's weeks; `refused`, each empty week that will not be
    filled with why (somebody else has it open, in the lock's own sentence;
    or its source week could not be stored as it is, in the Save's own
    sentence); and `guide`, which of Start here and the Glossary come: only
    with a week to fill, and only where this run has none.
- `PUT` names its source, reads the same again, then fills. The answer: the
  weeks filled (`filled`), each week not filled with why (`notFilled`), which
  of Start here and the Glossary came (`guide`), and every id given a new one,
  by week (`reminted`: where it sat, the id it came with, the new one, why).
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
  page's own rule, unchanged). A week with anything in it stays as it is.
  Whether to replace it is not asked here;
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

They come only with a fill that fills at least one week: a press that fills
none writes neither, and a read with no week to fill offers neither. Each
comes only where this run has none, read through its one reader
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
stored, with "A saved set, by {name}." under it. Then the weeks it fills, the
weeks that stay (those the source has a week for), the weeks that will not be
filled and why, the weeks not copied and why; What comes across and What
doesn't, only when there is a week to fill; Nobody is emailed; Cancel and
Fill {n} weeks, which is on once there is a week to fill. Afterwards lines
under the head's buttons say how many weeks were filled, which of Start here
and the Glossary came, and why each week that was not filled was not, and
the tab is read again.

What the dialog decides is pure, in `src/lib/courses/weeksTab/startFromDialog.ts`:
the card ticked (the source asked for while its read is on its way, else the
source last read; after a failed read of a newly chosen source, the choice
goes back to the source last read, which is what Fill sends), each card's
name and line, the weeks the stay line names, and the lines afterwards.

## Known limits

- The run's other weeks and its groups' copies are read once, before the
  weeks are written: an id typed into another week in that moment is not
  seen, nor a group's own copy of an empty week made in that moment.
- An id this run's weeks held only in an earlier version (their histories) is
  not read.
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
- `tests/week-save-kind-readers.test.mjs`: every reader of a save's kind.
- The editor's Save keeps its own suites, unedited
  (`tests/course-week-save.test.mjs`, `tests/course-week-save-intake.test.mjs`).
- `tests/e2e-emulators/editor.spec.mjs`, one step: the lead fills an empty
  week from an earlier term and opens it in the editor.
