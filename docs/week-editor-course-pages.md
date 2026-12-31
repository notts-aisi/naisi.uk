# The editor's course pages: Start here and the Glossary

A course's own pages for participants (Start here, and the Glossary) belong
to the term: they are stored on the course record of that term's intake, as
`startHere` and `glossary` (`src/lib/courses/guide/model.ts`). Each is
changed on a page of its own in the editor, `/edit/<run>/pages/start-here`
and `/edit/<run>/pages/glossary`, reached by **Edit** on the Course pages
card of the intake's Weeks tab. An admin can still load either from
Markdown on that card.

## Who and which courses

- **Who.** An admin, or the lead of the intake that names the run while they
  stand (`intakeLedBy`); never a facilitator, a reviewer or the lead of
  another course, and not the lead of a programme on a combined form. The
  tree's layout and its page each ask the gate
  (`src/features/courses/weekEditor/coursePage/open.ts`); a view-as session
  is sent to the member's course page, somebody signed out to sign in,
  anybody else to My programmes.
- **Which courses.** Only a course an intake names. A course of a combined
  form keeps its Course documents card and today's Markdown loader, and an
  admin who opens its address is forwarded to its Weeks tab.

## The page

The frame every editor page that is not a week shares
(`src/features/courses/weekEditor/pageFrame/PageFrame.tsx`): the way back to
Weeks, the course and term over "Course pages" and the page's name, the
saved line, See it as, the page's menu and Save, with one quiet line under
Save saying a Save is live at once. A page can name its own words for both:
`crumb` (in place of "Course pages") and `saveNote` (the line under Save);
Start here and the Glossary pass neither. The frame keeps where you are at
least 15rem wide in the kit's top bar (`--top-where-least`, as the week
editor does), so a line beside See it as moves the tools to a row of their
own rather than squeezing the page's name out. Leaving with anything unsaved asks
"Leave without saving?" (by Weeks, or by the browser's Back, with the week
editor's own `useBackGuard`), and closing the tab gives the browser's own
warning.

Under it, Start here as a participant reads it, drawn with the member's
Start here's own classes: the course over "Start here", its opening and its
sections typed as ONE text editor where a heading starts each section, and
the credit line typed at the foot (one line, with bold, italic and links).
The title line is kept as stored and never offered: the member's page never
draws it. Where the member's page names who reads each person's
reflections, a quiet staff line is drawn beside the words, never in them.

- **The text editor** holds a week's words and one thing more, a heading of
  two levels (`src/features/courses/weekEditor/coursePageSchema.ts`). The
  toolbar is a week's with one more part last, Heading: Heading, Smaller
  heading, Plain words (levels 2 and 3, or a paragraph again). A heading
  made Plain words joins its words to the section above. A heading's words
  are plain: in a heading the toolbar offers no bold, italic or link, and
  any mark that reaches one (a key, words made a heading, a paste) is taken
  off in the same change, so nothing is shown that Save would drop. Nothing
  is turned into anything as it is typed: "## " stays words.
- **The converter** (`src/lib/courses/weekEditor/coursePageDoc.ts`):
  everything before the first heading is the opening; each heading and the
  words under it, a section; a heading's words are plain. A round trip of a
  stored Start here is the same page. Start here's own limits (sections, a
  heading's characters, the opening's, a section's, all of them) and a
  week's inside each part stop the words growing past them while they are
  typed, and say which.
- **Pasting from a document** goes through the week editor's own reading
  (`readPastedHtml`, `planPaste`). Each heading found becomes a Heading (the
  reading keeps no level, so it is never a Smaller heading); lists, tables
  and links are kept as a week's words keep them; one line says what was
  kept and left out, with Undo. With the cursor in a heading, the words that
  join the heading's line are made plain at the paste, and the line says
  "bold, italic and links in a heading" were left out.
- **See it as** opens the SAVED Start here as a participant sees it
  (`/see-as/<run>/participant/start-here`). With anything unsaved it opens
  nothing and says "Save first: See it as shows what is saved."
- **The menu** offers Copy as Markdown: the page as typed, by the guide's own
  writer, which the Markdown loader reads back.

## Save

`PUT /api/courses/runs/[runId]/guide/[doc]/save` (`start-here` or
`glossary`) stores the page whole, in place, live at once for everybody with
a place; no draft, no lock and no earlier version, as for the loader. The
page sends the mark it opened on (`guidePageMark`); a Save from a page that
changed since is refused and names who and when. The page is held to the
model's own check and stored as its sanitiser reads it, never as markup. A
view-as session and a missing session are refused first, then the gate,
then a course no intake names (for an admin too), all before the body or
the run is read. The intake's lead saves both pages, each from its own form
in the editor. Nobody is emailed.

Each Save writes `changedAt` and `changedByUid` inside the stored map
(`startHere.changedAt`, ...). Every reader of the page reads its named fields
alone (`readRunStartHere`, `runGuideFields`), so neither key reaches a page,
a copy or the Markdown; the Weeks tab's card and the Save's refusal read
them through `readGuideChange`. A load from Markdown replaces the map whole,
so the card then says "Written".

## The Course pages card

On an intake's Weeks tab, under its weeks (the tab's head, then the weeks,
then this card), for an admin and the intake's lead: "These belong to
{term}.", then For participants: Start here and the Glossary, each with
its line and Edit. For facilitators: the Handbook and Printables, an
admin's alone, as before. An admin keeps both pages' Markdown loaders,
folded under "Load from Markdown". A combined form's Weeks tab keeps its
Course documents card unchanged.

## Dates in Start here, never typed

A date in Start here is a NAMED PLACE in its words, filled as the page
draws (`src/lib/courses/guide/slots.ts`). It is held as words: the slot's
name in braces inside an ordinary run of text, stored as typed, so nothing
in the text model changes, a reader that has not learnt slots shows the name
and never a wrong date, and Copy as Markdown writes it as stored (a copy to
another term carries the slot, never this term's date).

- **The set**, and no other: `{first day}` (the first day of the course's
  first taught week), `{last day}` (the last day of its last taught week),
  `{week starts}` and `{week ends}` (the weekdays a week runs between, in
  full), `{due time}` (the course's time for work due the day before a
  session: "noon", "4:30pm", "the end of the day"). The days come from the
  run's start date and plan as the week maths counts them, breaks included
  (`weekOpensOn`), so a last week with no session still counts. Letters'
  case and spaces aside; braces round anything that is not a name of
  letters ("{A, B}", "{2}") are words.
- **The check** (`startHereProblems`) refuses any other name in braces,
  with the names it knows: at the loader's read and at the editor's Save.
- **Filled as the page draws**, by `fillStartHere`, on both pages that draw
  Start here (the member's and See it as's), from the run each page already
  holds and the course's day-before time (read only when Start here names
  `{due time}`), in the house's London date words ("Wed 7 May"). Before the
  course has a date, each reads as plain words: "your first week", "your
  last week", "the first day of each week", "the last day of each week",
  "the time your week’s page gives". Headings, the opening, a section's
  words, a table's cells and the credit line are filled; a block of code is
  shown as written. Nothing filled is stored.
- **In the editor** a slot is one piece of its own in the words (a node,
  `SLOT_NODE`), drawn as a chip of what a participant reads now ("First
  day: Wed 7 May", or its plain words). The toolbar's "Date from the
  course" (after Heading; off in a block of code) offers the five, each with
  its words now, and puts the one pressed in where the cursor is, through
  the editor's own change. On a phone the toolbar wraps onto a second row
  inside the words' box, and a chip's words wrap inside the chip, so neither
  runs past the window. While a long page is typed the toolbar sticks just
  under the top bar, at the bar's height as drawn (`--editor-top`, which the
  frame keeps with the week editor's own measure, `useTopBarHeight`), so it
  is never painted under the bar when the bar takes two or three rows. Backspace takes a chip away whole; its name in
  braces typed by hand or pasted becomes one in the same change. A copy of
  a chip is its name in braces. What leaves the editor (`startHereOut`) is
  the slot's name, never the date the chip shows. The credit line is the
  week's one-line words slot (`ProseSlot` with `line`: bold, italic and
  links, unlike the plain `LineSlot` below), with no chip and no Date from
  the course: a name
  typed there by hand is filled on both pages and passes the check, and the
  editor shows it as its name in braces.

## The Glossary in the editor

`/edit/<run>/pages/glossary`, in the same frame, for the same people, saved
by the same route: the Glossary as a participant reads it, drawn with the
member's Glossary's classes. Its opening and the words after the table are
typed in place (a week's words: bold, italic, links and lists; no table, as
the Glossary's one table is its terms, and no heading, which its stored
shape does not hold). The table: its two column headings typed in place
(kept for the copy), then each term and what it means typed where they
stand, one line each (bold, italic, links), in the stored order, each row
with its menu (Move up, Move down, Remove), and "Add a term" at the foot.
The two headings are the editor's one-line field (`LineSlot`), as a week's
title is. After Remove the keyboard goes to the next row's menu, else the
previous row's, else "Add a term". The guide's limits (`src/lib/courses/guide/limits.ts`) are said once near
("240 of 250 terms"). A row with no term, or a term with no definition, is
named by the model's own check at Save. See it as opens the saved Glossary
as a participant (`/see-as/<run>/participant/glossary`); the menu offers
Copy as Markdown.

## How it is held

- `tests/course-page-editor-words.test.mjs`: the converter and the schema,
  round trips of every Start here fixture, the limits, a paste.
- `tests/course-page-editor.test.mjs`: the Save, the page and the card as
  every reader.
- `tests/course-page-editor-writes-guard.test.mjs`: the page calls only its
  Save, keeps nothing in the browser, and asks before it is left.
- `tests/week-editor-words-guard.test.mjs`: the course page's editor writes
  no markup and takes its document only through its own converter.
- `tests/course-start-here-dates.test.mjs`: the slots, the check, the fill,
  the round trip, both pages filled, and the one filler (every module that
  imports the slots module, and every caller of Start here's three readers,
  listed with what it does with the words).
- `tests/course-start-here-dates-editor.test.mjs`: the chip, the menu, a slot
  typed by hand, the keymap's own Backspace and Delete on a chosen chip, and
  a property that what leaves the editor is the words that went in, each
  slot as its name.
- `tests/course-glossary-editor.test.mjs`: the Glossary's page, its Save as
  every reader, and the card's row.
- `tests/course-page-top-bar.test.mjs`: the top bar's measure (shared with
  the week editor, by behaviour), the frame handing it its bar, and every
  sticky part of the frame's pages (walked) sticking at the bar's height; the
  editor's journey measures the toolbar under the bar, scrolled, at 1,050 and
  320 px.
