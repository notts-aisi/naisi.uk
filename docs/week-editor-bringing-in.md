# The week editor: bringing a document in

A whole week written elsewhere (a Google Doc, a Word document, a web page,
or a week copied out as Markdown) is brought into a week of the week editor
in one go: **Bring in a document**, in the week's menu ("…" in the top bar).
It is offered only while the page can be typed in (nobody else holds the
week, no Save is on its way).

Admins and the intake's lead only, as for everything in the editor. Nothing
anybody else reads changes until Save, and nobody is emailed.

## What the person sees

A dialog over the whole editor, which stays underneath with everything typed
in it. The top says which week, "Nothing is added until you press Add these
to week N, and nothing is saved until you press Save. Nothing is replaced,
and nobody is emailed.", "Nothing saved yet", **Cancel** and **Add these to
week N**.

- **What you pasted**, on the left: a box to paste into, then what was
  pasted as read, in plain words: headings at their depth, lines, list items,
  a table's rows and code. A link is drawn as its words, never as an address.
  **Paste something else** clears it for another paste.
- **What it made**, on the right: "Goes into N places", then anything that
  stops it being added, said first ("It can’t be added yet: …"), then **To
  check**, numbered, each that names a block with **Go to it** (which brings
  that block into view in the dialog), then each block it made, drawn by the
  editor's own kinds and read only.

**Add these to week N** stays off until a paste reads and fits. It puts the
blocks into the page as unsaved typing, at the end of the week, with only the
first one chosen. The texts among them are drawn marked as made together, as
the field's own paste marks the texts it makes, until the next click; no
other kind of block draws that mark. Cancel, Escape and Back close the dialog
with nothing added and put the focus back on the week's menu press.

After Add, a notice sits just under the top bar, wherever the bar's bottom is
(on a phone the bar wraps to two or three rows), and never reaches past the
window's bottom. At its top, always in view: "Added N blocks to week N. K
things to check.", the line "The week’s title is now “…”, from the
document." when Add set the title, **Undo**, which puts the page's blocks,
title and chosen block back exactly as they were, in the page only, and
**Close** (named "Close. The blocks stay in the week."), which leaves the
blocks in the week and takes the Undo offer with it. Under them, each thing
to check that names a block, with **Go to it**, in a list that scrolls inside
the notice. The notice also goes once the week changes from what Add left, a
Save included. The top bar's **Save** stores the week as it stores any
typing: one record in the week's history, and the one question if a Save
would take out anything people answered (bringing a document in takes
nothing out).

## One reader

What was pasted is read by the house Markdown reader (`readPastedWeek`, as
the Weeks tab's paste reads a week), never by a second grammar:

- A paste with HTML is read first by the clipboard's reader the field's own
  paste uses (`readPastedHtml` in `src/lib/courses/weekEditor/pasteDoc.ts`),
  under every bound it holds a paste to (see
  [week-editor-pasting.md](week-editor-pasting.md)), into pieces, each a
  heading and the words under it. The pieces are written as the house
  Markdown (`piecesToMarkdown` in `src/lib/courses/weekEditor/bringIn.ts`):
  each heading as `#` marks at its depth, the words through the writer's own
  `runsToMarkdown` and `proseToMarkdown`, which escape anything Markdown
  would read as a mark. That Markdown is what the reader reads.
- A paste of plain words is read as Markdown as it is, so a week copied out
  with **Copy as Markdown** comes back in. A copy from a code editor is read
  as its plain words. No page asks for Markdown.

The reader is asked with no stored week, so every id it gives is new.
Nothing is ever stored as HTML: HTML is only read, into a week's own typed
words.

### A heading's depth

The house Markdown reads `#` as the week's title line, `##` as a section of
the week and `###` as a part inside one (see "The Markdown, section by
section" in [course-weeks.md](course-weeks.md)). A document's headings are
written at those depths by their order in its own outline (`outlineOf`, the
one place this is worked out):

- a heading whose words name one of a week's own parts (Before the session,
  In the session, Why this week, This week, the outcomes, Go further and the
  others the house reader knows by name, `sectionKind`) is never the week's
  title;
- otherwise a heading is the week's title line only when it is the document's
  first heading, a Title or a Heading 1, and the only heading at the
  document's top level with a deeper heading under it (before the next top
  heading); the next level down is then the sections;
- in a document titled so, any other top heading has nothing under it (a
  "Notes" at the end): it is read as a section beside the others, at their
  depth, and that is a thing to check: "“Notes” was a top heading in the
  document. It was read as a section.";
- in every other case no title is taken (the week keeps its own, or none)
  and the document's top-level headings are its sections. So one section
  pasted with its parts (a Heading 2 over Heading 3s) stays a section, and a
  document that starts at the third level gives sections too;
- a document whose top level is a Title or a Heading 1 used for more than one
  heading, and that gave no title (a Google Doc's "Heading 1" for each
  section, or two top headings that each have deeper ones under them), is a
  thing to check: "The document has more than one top heading, so none was
  taken as the week’s title.";
- Word's Title is above every heading. A paragraph style that is not a
  heading is never a section: Word's Subtitle, and a Google Doc's Title and
  Subtitle (on its clipboard, plain paragraphs in large type), are read as
  words, so a Google Doc's title is typed in the editor by hand;
- a level the document skips is closed up.

## Fitting the week

What the read made is fitted to the week as the page holds it, in the page
(`fitBroughtIn` in `src/lib/courses/weekEditor/bringInFit.ts`). Nothing is
replaced: the blocks go after everything the week holds.

- **The title** is set from the document's title line only when the week has
  none, and the notice after Add says so on a line of its own ("The week’s
  title is now “…”, from the document."). Otherwise the week keeps its own,
  and that is a thing to check. A title longer than a week's title holds
  keeps Add off.
- **This week's table** is left out: a week in sections writes its own This
  week from its sections, and the Save refuses one brought onto it.
- **A second Why this week** (the week has one, or the document has two) is
  added as a text with a heading, its words as they were.
- **A second After this week you can** is left out.
- **Ids**: every id the read gives is new; one the week as typed or as stored
  already uses is given another, with everything inside its block
  (`withFreshIds`).
- **What stops it**: the week as it would be is held to the model's own
  checks (`weekBlocksProblems`). A problem the week as typed does not already
  have keeps Add off, in the model's words; passing the most blocks or
  characters a week holds is said as a limit.

### The things to check, in order

1. What fitting changed or left out that names no block (the title, This
   week, a second After this week you can).
2. That the document has more than one top heading, so gave no title, or
   each top heading read as a section beside a title's, then
   what the clipboard's reading left out (pictures, drawings, videos and
   embeds, links a week cannot hold, quotes, footnotes, comments, dividing
   lines, colours and fonts), in the field's paste's own words.
3. The reader's own things to check and what it left out.
4. What names a block: a second Why this week made a text with a heading,
   and what each block brought in still lacks before the week can be ready
   (`missingOf`, the one list the panel and **Mark as ready** read).

What the reader cannot read at all is not a thing to check: it is said
first, and Add stays off.

Known: the reader's own things to check are about the document alone. One
can number the document's parts ("Part 1 …") beside a line that numbers the
sections as the week would hold them ("Section 3 has no minutes"), and "No
“In the session” section" is said of a document without one even when the
week already has one.

## The route

`POST /api/courses/runs/[runId]/weeks/[weekId]/bring-in` with `{ html, text }`
reads and answers, and writes nothing: no week, no history, no lock, and
nothing of what was sent is kept. Behind the editor's own gate
(`weekEditGate`), after a view-as session and a missing session are refused;
a course of the older combined form is refused in the gate's own word, as
See it as is. The HTML is held to 2,000,000 characters and the plain words to
the Weeks tab's paste's own 200,000 (only when there is no HTML, since only
then are they read), each said in words; a body past both together is said
without a count. A paste with HTML whose Markdown would pass 200,000
characters is refused before the reader reads it, and nothing of it is
answered. It answers `source`, `pasted`, `title`, `blocks`, `checks` and
`problems`.

## Not built

- Numbers on the left beside what each thing to check came from: the reader
  keeps no place in what was pasted.
- Bringing in a session plan (the facilitators' side).
- Pictures: a week holds none.

## Tests

`tests/week-editor-bring-in.test.mjs` (each fixture in
`tests/fixtures/bring-in/`, made by hand with made-up words; heading depths;
each fitting rule; a hostile document from the paste box to what is stored
and drawn; the route as each reader; the page's own Add, Undo and the
notice's close (`addFitted`, `undoAdded`, `noticeStanding`) through the store
and Save through the real Save route; one reader). The editor's browser journey
(`tests/e2e-emulators/editor.spec.mjs`) brings a Google Doc in, adds it,
undoes it, adds it again and saves.
