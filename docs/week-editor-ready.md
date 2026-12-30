# The week editor: Ready, the week's settings, its menu and telling people

This part of the week editor (`docs/week-editor.md`) is the top bar's tools and
the panel with nothing chosen. Everything here is for an admin and the
course's lead; nothing here is read by a member.

## What a week still lacks

`src/lib/courses/weekEditor/missing.ts` (`missingOf`) is the one list of what
the week, as typed, still lacks before it can be marked ready. It is built on
the rail's rows (`railOf`), in the rail's order:

- a written answer with no question ("Section 3 has no question");
- a section with no minutes ("Section 4 has no minutes"), and a section where
  one block that takes time has none though others have some ("Section 3 has
  a task with no minutes"): a section's time is written down only when every
  such block carries its own (`wholeMinutesOf`).

Each thing names the block "Go to it" chooses. Two places read the list and
none works any part of it out again (held by `tests/week-editor-ready.test.mjs`):
the panel at rest ("Before it can be ready", or "Still missing" on a week
already marked ready), and the top bar's "Mark as ready".

## Mark as ready

`MarkAsReady.tsx`, through the one route that stores Ready
(`PUT /api/courses/runs/[runId]/weeks/[weekId]/ready`). It publishes the week
it marks and emails nobody. The press is off while anything is missing and
while anything typed is not saved (it marks the week as stored), each with one
line saying why (`readyPressOf`). On a ready week it reads "Not ready" and
takes Ready back through the same route; Published is left as it is. A refusal
(a week with nothing in it) is said in the route's own words.

The route itself is not changed: the Weeks tab's "Mark ready" still marks a
week with things missing.

## The week's settings

The panel at rest draws the week's owner through the Weeks tab's own field
(`WeekOwnerField`, with `onChosen`), so the route's answer is told to the page
and nothing is read again. When the week opens is not drawn yet: its line
(`OPENS_LINE` in `words/ready.ts`) is drawn only beside the one function that
says when a week opens, which this page does not have.

## The week's menu

`WeekMenu.tsx`, two things:

- "Copy as Markdown": the week as the page holds it, typed and not saved
  included, written by the paste's own writer (`weekToMarkdown`) with the
  course's day-before time (`data.dayBeforeTime`). Put on the clipboard;
  nothing is sent.
- "History": the week's History page on the Weeks tab, after the page's own
  "Leave without saving?" when anything is unsaved.

## Telling people after a Save

`SaveNotice.tsx`. After a Save of a published week, and only while nothing is
typed since, the notice reads "Saved. Tell people about it?" with "Tell people
about it", which opens the Weeks tab's own `TellDialog` (Nobody to start).
Nothing opens by itself, and a Save of a week nobody reads offers nothing. The
dialog and the `tell` route are unchanged.

A Save refused by the gate's bare "Forbidden" says the page's own sentence;
any other refusal of who is asking (a view-as session started in another tab)
says the route's sentence.

## The line on the test copy

The save notice draws one staff line on the test copy of the site only
(`TestCopyLine.tsx`, words in `TEST_COPY_LINE`). Whether a copy is the test
copy is decided on the server (`isTestCopy` in
`src/lib/courses/weekEditor/testCopy.ts`) from `NEXT_PUBLIC_FIREBASE_PROJECT_ID`,
which both backends set, against the project the live site runs as
(`PRODUCTION_PROJECT_ID`, the email audience's). Any other project, or none,
is a test copy. No hostname is read.

## The routes

`tests/week-editor-writes-guard.test.mjs` lists every route the editor's page
may call, each with why: the Save, the lock, `ready`, `owner`, and `tell`
(its read, `tell?save=`, and its send).
