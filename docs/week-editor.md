# The week editor

A week of an intake's course is changed on a page of its own,
`/edit/<run>/weeks/<week>`, reached by **Edit** on each week of the
intake's Weeks tab. The site's menu is not drawn round it: `AppShell` draws
no frame for the addresses in its list of pages that draw their own
(`OWN_FRAME_ROUTES`), and the editor's pages are the only ones. Each part of the
editor that has settings of its own is described in a file of its own
beside this one, `docs/week-editor-<part>.md`.

- The intake's Weeks tab as an outline, where each week is opened from:
  [week-editor-outline.md](week-editor-outline.md).
- [The outcomes, In the session and Go further](week-editor-outcomes-session-further.md), and the panel's list of things inside a block.
- The editor's pages that are not a week (a course's Start here with its
  dates from the course, its Glossary, and the frame they share), which draw
  their own frame as well:
  [week-editor-course-pages.md](week-editor-course-pages.md).
- The course's own pages (its details and its public page, changed by an
  admin or the lead of an intake of the course, and the card that lists them):
  [week-editor-course-details.md](week-editor-course-details.md).
- Bringing a whole week in from a document:
  [week-editor-bringing-in.md](week-editor-bringing-in.md).
- Start from another term, which fills the tab's empty weeks from another
  term of the course or a saved set, and keeps or replaces each week with
  something in it, and Start here and the Glossary:
  [week-editor-start-from.md](week-editor-start-from.md).
- [In the session's two switches](week-editor-outcomes-session-further.md#in-the-sessions-two-switches), "People work in pairs this week" and "Bring a laptop".

The Save it calls, and every rule a Save is held to, are in
[course-weeks.md](course-weeks.md).

## Who and which weeks

- **Who.** An admin, or the lead of the intake that names the run while they
  stand: `weekEditGate`, the gate of every route the page calls, asked by the
  tree's layout and again by the page (`src/features/courses/weekEditor/open.ts`).
  A view-as session is sent to the member's course page, somebody signed out
  to sign in, anybody else to My programmes.
- **Which weeks.** Only a week of a run an intake names. A run no intake
  names (a programme on a combined form, Autumn's among them) keeps its
  week's page on the Weeks tab, and whoever the gate admits is forwarded
  there. A week written the older way, with content the editor cannot hold,
  goes to its page on the Weeks tab too.

## The page

A top bar (the way back to Weeks, the course and term, the week with where
it stands, the saved line, Save), a rail of what is in the week in the
page's own order (This week, Why this week, After this week you can, each
section with its minutes or "No minutes yet", each block by its kind and
title), the week as a participant reads it, and a panel.

- The cards a participant answers (a reading, a reflection, a task, a link
  box, the written answer) are the member's own, drawn for a participant
  with nothing done, and inert under no write provider, so nothing in them
  can be typed or sent.
- This week is worked out from the sections by the one reader
  (`thisWeekRows`), never typed. It can be chosen as a block is.
- Each block's frame holds a real button that chooses it, so a keyboard and
  a screen reader reach it as something that can be pressed.
- "Also on the public page" marks what the course's public page draws of the
  week: only on a published week of the run the public page reads its weeks
  from, and only on what its own drawing (`publicBlockWeek`) shows. Which
  blocks those are is asked of that drawing in the page, from the week as
  typed (`src/lib/courses/weekEditor/publicMarks.ts`), so the marker follows
  a Text typed into Why this week, a section's title, a reading and a Choose
  one at once.
- The top bar's tools keep their presses whole: no press is narrower than
  its label. What "See it as" and Mark as ready have to say (a refusal, why
  Mark as ready is off, its email line) is drawn on a line of its own under
  the bar's row, and when the tools no longer fit beside the week's title
  they take a row of their own at the right, so Save stays in the window.
  The rail and the panel stick just under the bar, at its height as drawn.

## What can be typed, and Save

The week's title and each section's title are typed in place. Every other
block's settings are changed on the week's page in Weeks for now (the paste,
or Change); the panel says so.

Nothing typed is sent until Save is pressed. Save sends the whole week to
the editor's Save, its blocks as the reader of weeks stores them and the
mark of the week as it was opened; a problem the typing brings is said on
the page before anything is sent. Its answers:

- The one question, asked in a dialog with the Save's own words.
- A week saved elsewhere meanwhile, a week somebody else holds, and a week
  refused for what was sent: the Save's own sentence, the typing kept, with
  "Open it as it is now".
- Signed out: the Save's own sentence and a way on that keeps the typing
  (sign in again in another tab, then press Save here). No longer an admin
  or the course's lead: the page says so in its own words, and to copy what
  was typed. Never "Open it as it is now", which would lose it.
- Not reaching the site: the typing kept, and said.

## Leaving, and one editor at a time

- **Nothing is kept in the browser.** What is typed lives in the page alone.
  The browser's own warning comes before the tab is closed or reloaded with
  something not saved. The page asks before "Weeks" or "Open it as it is
  now" leaves it, and before the browser's Back does: while anything is
  unsaved the page keeps one entry of its own on the history, holding a mark
  and nothing typed (`backGuard.ts`), takes it off once everything is saved,
  and leaving by Back goes where Back would have gone; on a tab opened on the
  editor, where Back has nowhere to go, it goes to the Weeks tab.
- **One editor at a time.** The week's lock is taken when the page opens and
  kept and given back as the Weeks tab's own (`useWeekLock`). While somebody
  else holds it the page reads, with the lock's own words, and nothing can be
  typed. When the site cannot be reached to take it, the page says it does
  not hold the week and tries again.
- `tests/week-editor-writes-guard.test.mjs` holds that the page's browser
  half calls only the routes it lists, each with why (the Save and the lock,
  and the routes of the parts described beside this file, such as Copy to
  another week's read of the other week and that week's own Save), keeps
  nothing in the browser, and sends nothing any other way.

## How the page is put together

Every change to the week goes through one store
(`src/lib/courses/weekEditor/store.ts`): the week as stored and as typed,
what is chosen (a block, This week, or nothing), where the week stands
(published, ready, its owner), and for a reading whose link changed whether
it is the same reading. The page is handed, by its server half, the week, its
counts per block (how many people have ticked, answered or sent each, never
who), who its owner can be, and whether the public page draws the run's
weeks.

Each part a later change fills is a file of its own, handed what it needs:
each kind's drawing and panel (one list, `kindList.ts`, with each panel
saying whether it has a form yet), the panel at rest and This week's, the
top bar's tools, the save notice, the space where a block can be added
(between two blocks, at a foot, before a first section, after a section, and
in an empty week), the block's menu and handle, and the rail's foot. A
kind's file declares where each of its fields is set (`KindFields` in
`kinds/types.tsx`) once its panel has a form. `tests/week-editor-page.test.mjs` fills each with a stand-in
and holds that it works without any other file changing.
