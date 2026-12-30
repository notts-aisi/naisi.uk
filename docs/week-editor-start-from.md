# The week editor: Start from another term

This part of the week editor (`docs/week-editor.md`) fills the empty weeks of
an intake's run from an earlier term of the same course, or from a saved set
of it. It is pressed from the head of the intake's Weeks tab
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
  offered is read. The answer: the term's name (`term`); the course's other
  terms that hold weeks, newest first (`loadCopySources`), then its saved
  sets with who saved them (`loadTemplateList`) (`sources`); the source read
  (`source`); and, for it, the weeks that will be filled (`fills`), the weeks
  that have something in them and stay as they are (`stays`), the source
  weeks written the older way (`older`) and past this term's weeks
  (`pastPlan`), the empty weeks whose source week could not be stored as it
  is, each with the Save's own sentence (`refused`), and which of Start here
  and the Glossary come (`guide`).
- `PUT` names its source, reads the same again, then fills. The answer: the
  weeks filled (`filled`), each week not filled with why (`notFilled`), which
  of Start here and the Glossary came (`guide`), and every id given a new one,
  by week (`reminted`: where it sat, the id it came with, the new one, why).
- The source is checked as the older copies check theirs: another run of the
  same course, or a saved set of it. This term itself, a term or a set of
  another course, and one that is not there are refused (400 or 404), and
  nothing is written.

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
  Whether to replace it is not asked here.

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

Each week is held to exactly what the week editor's Save holds a week to,
through the one function both call (`weekToStore` in
`src/lib/courses/weekEdit/storeCheck.ts`: what the reader of weeks stores,
settled, the paste's checks, facilitator material, and what the course may
not set), asked of the source week as the week before. So a week is copied as
its source stands: a This week of its author's own comes with it, nothing is
settled again, and only what could not be stored as it is refuses a week.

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

Each comes only where this run has none, read through its one reader
(`runGuideFields`) and written onto the run through the Admin SDK as the
guide's own route writes it, in a transaction that reads the run again. They
have no publish step, so people with a place read them as soon as they
arrive, and the dialog says so.

## The dialog

The sources as a choice, an earlier term first, then saved sets, each read
again when it is chosen; the weeks it fills, the weeks that stay, the weeks not
copied and why; What comes across and What doesn't; Nobody is emailed;
Cancel and Fill {n} weeks, which is on once there is a week to fill.
Afterwards one line under the head's buttons says how many weeks were filled,
with a line for each week that was not, and the tab is read again.

## Known limits

- The run's other weeks and its groups' copies are read once, before the
  weeks are written: an id typed into another week in that moment is not
  seen, nor a group's own copy of an empty week made in that moment.
- An id this run's weeks held only in an earlier version (their histories) is
  not read.

## Tests

- `tests/week-editor-start-from.test.mjs`: what fills, stays and is not
  copied over the tree's week fixtures; the ids; the words; the route as the
  intake's lead and an admin; everybody refused; a view-as session; a combined
  form's run; a source of another course; a week somebody else holds; a week
  given something after the read.
- `tests/week-save-kind-readers.test.mjs`: every reader of a save's kind.
- The editor's Save keeps its own suites, unedited
  (`tests/course-week-save.test.mjs`, `tests/course-week-save-intake.test.mjs`).
- `tests/e2e-emulators/editor.spec.mjs`, one step: the lead fills an empty
  week from an earlier term and opens it in the editor.
