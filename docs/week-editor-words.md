# The week editor: words typed on the page

A week's words with marks (a Text's words and a section's opening words,
and every other kind's as its own file draws them through the same field)
are typed where they stand on the week editor's page
([week-editor.md](week-editor.md)): click the words and type. They are stored exactly as before, as a week's own words
(`Prose`, or a line of `Run`s: `src/lib/courses/weekBlocks/prose.ts`), never
as HTML, and nothing is stored until Save.

## One field: `ProseSlot`

`src/features/courses/weekEditor/ProseSlot.tsx` is the one field every kind
uses for words with marks. Its props are the ones it had when it only drew
the words, and a caller passes nothing new:

- `value`, `onChange(next)`: the words as the store holds them, and the
  store's `setBlock` for what is typed. With `line`, one line of `Run`s;
  without, `Prose`.
- `label`, `readOnly`, `max`, `placeholder`, `className`, `holds` (`lists`,
  `table`): what the field is called, whether it can be typed in, the most
  it holds (none: the week's own limit for its shape), what it asks for when
  empty, the member page's class for its box, and what it may hold beyond
  paragraphs and marks.

The field is the Tiptap editor (`@tiptap/react`, already the site's editor
for the newsletter and the task board; its table extension,
`@tiptap/extension-table`, is the same maintainers' and the same version).
Before the page is live, and on the server, it draws the words as the
member's page draws them. A field read only with nothing written draws
nothing.

## Never HTML: the converter

`src/lib/courses/weekEditor/proseDoc.ts` is the one place the editor's
document meets a week's words. It is pure (no editor and no browser import)
and tested alone:

- `proseToEditor`, `runsToEditor`: the stored words as the editor's
  document.
- `proseOut`, `runsOut`: the document read back (`proseFromEditor`,
  `runsFromEditor`: canonical lines, nothing cut), then cut by the reader of
  weeks (`sanitizeProse`, `sanitizeRuns`) to the field's limit. That is what
  `ProseSlot` hands to `onChange`, and what the Save's own reader keeps
  unchanged.

Words handed in from outside (a Save's answer, the week opened again)
replace what is in the field only when they differ from what it last handed
back, so typing never jumps.

## What the field may hold

`src/features/courses/weekEditor/proseSchema.ts` makes the editor with
exactly a week's words: paragraphs; bold, italic and a link; lists of one
line an item and a table of one line a cell (the first row its header) when
the field holds them; code kept exactly. No press or key starts a block of
code, but code pasted from a code editor or a page comes in as one, kept
exactly (a week's words can hold code). No heading, quote, strike,
underline, inline code, rule or line break. A table pasted with merged cells
keeps each word in its own column; the other places a merged cell covered
are empty. A one-line field holds one paragraph and takes no Enter. Words stored
in a shape a field does not offer (a table in a field with no table press)
are kept exactly.

- **No Markdown as it is typed.** The editor is made with its input and
  paste rules off: `- ` is a dash, `**` two stars. Lists come from the
  toolbar or Ctrl or Cmd with Shift and 8 or 7.
- **Links** are only addresses the reader of weeks keeps (`safeLinkUrl`: an
  https address with a host, or mailto). An address typed or pasted that it
  refuses is not set, and the link's box says why, by its reason: "A link
  starts https:// or mailto:.", "A link holds at most 500 characters." or
  "That address cannot be a link." (a user name in it, or no site). Nothing
  becomes a link by itself.
- **Limits.** A change that takes the words past any of the field's limits
  (`capsFor`: its characters, and the caps every week's words keep on
  paragraphs, list items, a table's rows and columns, a cell, changes of
  style and code) is not taken, whether it is typed, pasted or pressed (Add
  a column), and nothing is dropped without a word: what was there stays as
  it was, and the field says so at that moment, in a line under the words
  that is a status and part of the field's description ("Not added: that
  would make 41 paragraphs, lists, tables and code blocks; the most is
  40."). Words already past a limit can always be cut. From nine tenths of
  its characters the field also says "7,250 of 8,000 characters" under the
  words, before the limit.

## The toolbar and the link's box

While words are being typed, the text toolbar floats over them
(`src/components/ui/EditorToolbar.tsx`): Bold, Italic, Link, then Bulleted
list and Numbered list where the field holds lists, and Table where it holds
a table. There is no Quote (a week's words hold none) and no Heading (a Text
has its own). Inside a table, Table opens a short menu: Add a row, Add a
column, Remove this row, Remove this column, Remove the table.

Keyboard: Ctrl or Cmd with B and I; Ctrl or Cmd with K opens the link's
box; Alt and F10 goes to the toolbar, the arrow keys move along it and
Escape goes back to the words. A field that holds a stored list it does not
offer makes no new list from Ctrl or Cmd with Shift and 8 or 7. Each press
is 44 by 44 on a phone. The browser spec presses the toolbar: no browser run
has yet shown the keys working, so they are tried by hand.

To a screen reader, the words of a Text with no heading are "The text’s
words" (never "Text", the toolbar's name); what an empty field asks for is
read only while it is empty; a table's menu takes the focus as it opens.

The link's box (`src/components/ui/EditorLinkPopover.tsx`) leaves the words
as they are: "Link", the address, "Opens in a new tab" for an https address,
"Take the link off" and "Change the link" for words with a link, "Add the
link" for words without.

## A Text

`kinds/text.tsx` draws a Text as the member's week draws it, typed where it
stands, and `panels/text.tsx` says what it is
(`src/lib/courses/weekEditor/textBlock.ts` holds the rules):

- **What it is**, at the top of a week: Why this week, Before the session,
  or A heading and words (the role `section`). A week has one Why this week:
  on a second Text the choice is off and says "This week already has a Why
  this week.". Words at the top with no role of their own (`plain`) keep it
  until one of the three is chosen. A Text in a section is always words.
- **Its heading.** Why this week and Before the session carry their own,
  set with the role and never typed (the Markdown a week is copied out as
  reads a text back by that heading). A heading and words has its heading
  typed in place; a Text in a section has a small heading typed in place
  when it has one or is chosen.
- **Before the session's time** is never typed, and nothing fills it in when
  a Text is made Before the session. Save writes it (`settleWeekBlocks`)
  from the minutes set on the blocks due before the session, once every one
  of them has its minutes and one of those minutes has changed. Minutes are
  set on each block, where its own panel says (a block whose panel has no
  form yet is changed on the week's page in Weeks for now). The panel says
  so.
- **Also on the public page** follows the role as the page works it out
  from the week as typed: a Text made Why this week gains the marker, one
  set away loses it.

`kinds/text.tsx` exports `FIELDS`, where each of a Text's fields is set.

## How it is held

- `tests/week-editor-words.test.mjs`: the converter, both ways, over every
  shape; the editor's schema (what it holds, its links, its limits, through
  the editor's own model); typing through the store to the Save, through the
  real route as the intake's lead and as an admin, and the member's drawing;
  a Text drawn in each role; its panel.
- `tests/week-editor-words-guard.test.mjs`: every module under `src` that
  uses the editor is listed, both ways, as the week editor's (which never
  names `getHTML` or any other way to markup, puts in only the converter's
  document and takes out only through it) or as an older HTML editor (whose
  output never reaches a week); and over every week the tree's fixtures
  build, `sanitizeProse(fromEditor(toEditor(p)))` is `p`.
- `tests/e2e-emulators/editor.spec.mjs`, its fifth step: words typed in a
  section's opening words, made bold and a link from the text toolbar, saved,
  and stored as a week's own words.
