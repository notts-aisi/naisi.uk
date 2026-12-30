# The week editor

A week of an intake's course is changed on a page of its own,
`/edit/<run>/weeks/<week>`, reached by **Edit** on each week of the
intake's Weeks tab. The site's menu is not drawn round it: `AppShell` draws
no frame for the addresses in its list of pages that draw their own
(`OWN_FRAME_ROUTES`), and the editor is the only one. Each part of the
editor that has settings of its own is described in a file of its own
beside this one, `docs/week-editor-<part>.md`.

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
it stands, the saved line, Save), a rail of what is in the week (This week,
Why this week, After this week you can, each section with its minutes or
"No minutes yet", each block by its kind and title), the week as a
participant reads it, and a panel.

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

## Pasting from a document

Words copied from a Google Doc, a Word document or a web page and pasted
into a week's words keep what a week can hold: paragraphs, headings, bold,
italic, links a week keeps (`safeLinkUrl`: an https address with a host and
no password, or a mail address), both kinds of list, tables where the field
holds one, and code. Everything else is left out and said: pictures,
drawings, videos and embeds, links a week cannot hold (their words kept),
quotes (their words kept), footnotes, comments, dividing lines, colours and
fonts, underlining and crossing out. One calm line under the words says it,
with Undo, for example "Pasted from a Google Doc. Kept: 2 headings, each as
a text of its own; 1 list; 3 links. Left out: 1 picture." It goes after the
next change or after a minute, never while it has the focus.

- **A heading in a text's words** becomes a text of its own with that
  heading and the words under it, straight after the text pasted into, with
  new ids: at the week's top a heading and words, inside a section plain
  words with the heading as its small heading. The texts one paste made are
  drawn as one selection until the next click.
- **Anywhere else** (a written answer's question, a task's steps, a
  section's opening words) a heading is kept as bold words, and the line
  says so. So is a heading when the texts it would make would pass the
  section's or the week's number of blocks; the line says which.
- **Undo** puts the page back as it was before the paste, the blocks, their
  ids and the block chosen, in the page only. Nothing pasted is stored until
  Save, and then as a week's own words, never HTML.
- **Plain words** (a paste with no HTML, or Shift held) are typed as words,
  with no line. A copy from a text editor (the week editor's own, or another
  of the site's) is read by the field's own schema, as typing is.

How it is held: `src/lib/courses/weekEditor/pasteDoc.ts` reads the
clipboard's HTML with `htmlparser2` into the converter's document and back
through `proseFromEditor`, so what a paste makes is a week's words; it counts
what it passes over, and the line is built from what the plan puts in, never
from the paste, so it can never say more was kept than was. Its words are in
`words/paste.ts`. The paste is taken in one place,
`src/features/courses/weekEditor/pastePlugin.ts`, and the field puts it in
(`ProseSlot.tsx`). A paste built to be deep or huge is read in one pass and
refused by the field's own limits. `tests/week-editor-paste.test.mjs` holds
each source over hand-made clipboard fixtures in `tests/fixtures/paste/`,
the line against the words for every fixture and field, a hostile paste from
the clipboard to what is stored and drawn, Undo and Save;
`tests/week-editor-words-guard.test.mjs` holds that nothing else in the
editor takes a clipboard or reads HTML.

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
  half calls only the Save and the lock, keeps nothing in the browser, and
  sends nothing any other way.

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
