# The week editor: Ready, the week's settings, its menu and telling people

This part of the week editor (`docs/week-editor.md`) is the top bar's tools and
the panel with nothing chosen. Everything here is for an admin and the
course's lead; nothing here is read by a member.

## What a week still lacks

`src/lib/courses/weekEditor/missing.ts` (`missingOf`) is the one list of what
the week, as typed, still lacks before it can be marked ready. It is built on
the rail's rows (`railOf`), in the rail's order:

- a written answer with no question ("Section N has no question");
- only a block that takes time needs minutes: a section whose blocks that
  take time carry none ("Section N has no minutes"), and a section where one
  such block has none though others have some ("Section N has a reading with
  no minutes", one phrase a kind, `UNTIMED_PHRASES`): a section's time is
  written down only when every such block carries its own (`wholeMinutesOf`).
  A section with nothing that takes time (words only, or nothing in it yet)
  is not listed.

Each thing names the block "Go to it" chooses. Two places read the list and
none works any part of it out again (held by `tests/week-editor-ready.test.mjs`):
the panel at rest ("Before it can be ready", or "Still missing" on a week
already marked ready), and the top bar's "Mark as ready".

## Mark as ready

`MarkAsReady.tsx`, through the one route that stores Ready
(`PUT /api/courses/runs/[runId]/weeks/[weekId]/ready`). It publishes the week
it marks and emails nobody. The press is off while the week has nothing in
it, while anything is missing, and while anything typed is not saved (it
marks the week as stored), each with one line saying why (`readyPressOf`). On
a ready week it reads "Not ready" and takes Ready back through the same route;
Published is left as it is. On a week people have work in, "Not ready" asks
first in the kit's dialog, with how many at least (`peopleWithWorkOf`: the
largest count any one block has, from the page's counts, never a name). A
refusal is said in the route's own words.

The route itself is not changed: the Weeks tab's "Mark ready" still marks a
week with things missing.

## The week's settings

The panel at rest draws the week's owner through the Weeks tab's own field
(`WeekOwnerField`, with `onChosen`), so the route's answer is told to the page
and nothing is read again. Until the week is stored with something in it the
owner is shown, not offered: the owner's route needs the week's page.

"Opens" says when the week opens to everybody with a place (`OPENS_LINE` in
`words/ready.ts`), asked of the one function for when a week opens
(`weekOpensTo` in `src/lib/courses/weekOpens.ts`) with the week as the page's
store holds it now, for a participant on a course of a per-course term (the
only kind the editor opens). Marking the week ready, or taking it back, says so
at once. The editor has no rule of its own for it.

Beside "Mark as ready", while the week is not marked ready and has a page with
something in it (one function, `readySendsEmailShown`, which the Weeks tab's
week page asks too), the Weeks tab's own staff line when marking it ready would
send the week's email to groups whose session is in the email's window
(`readySendsEmailWords`), of the groups the page's server half read as it
opened with the Weeks tab's own read (`groupsEmailedOnReady`, into
`data.readyEmails`). The question before "Not ready" ("…they can't open it
until it's marked ready again.") is the one function's answer on these
courses.

## The week's menu

`WeekMenu.tsx`, two things:

- "Copy as Markdown": the week as the page holds it, typed and not saved
  included, written by the paste's own writer (`weekToMarkdown`) with the
  course's day-before time (`data.dayBeforeTime`). Put on the clipboard;
  nothing is sent.
- "History": the week's History page on the Weeks tab, after the page's own
  "Leave without saving?" when anything is unsaved.

## Telling people after a Save

`SaveNotice.tsx`. After a Save of a week the people with a place can open, and
only while nothing is typed since, the notice reads "Saved. Tell people about
it?" with "Tell people about it", which opens the Weeks tab's own `TellDialog`
(Nobody to start). It asks two things: the Save's own `live` (the week was
published when it was saved), and the one function's answer (`weekOpensTo`) of
the week as the page's store holds it now (a press of Mark as ready or Not
ready since included). A Save of a published week not marked ready offers
nothing until the week is marked ready, which offers that Save at once; a Save
of a draft offers nothing, even once the week is marked ready (which publishes
it), since nobody could have seen it. Nothing opens by itself. The dialog, the
`tell` route and the Save's `live` are unchanged.

A Save refused by the gate's bare "Forbidden" says the page's own sentence;
any other refusal of who is asking (a view-as session started in another tab)
says the route's sentence, with the same way on as signed out.

## The line on the test copy

The save notice draws one staff line on the test copy of the site only
(`TestCopyLine.tsx`, words in `TEST_COPY_LINE`). Whether a copy is the test
copy is decided on the server (`isTestCopy` in
`src/lib/courses/weekEditor/testCopy.ts`) from `NEXT_PUBLIC_FIREBASE_PROJECT_ID`:
the line shows only when it EQUALS the test project's own id
(`TEST_PROJECT_ID`, held to `.firebaserc`). A missing, misspelt or new id
shows nothing, and neither does the live site. No hostname is read.

## The routes

`tests/week-editor-writes-guard.test.mjs` lists every route the editor's page
may call, each with why: the Save, the lock, `ready`, `owner`, and `tell`
(its read, `tell?save=`, and its send).
