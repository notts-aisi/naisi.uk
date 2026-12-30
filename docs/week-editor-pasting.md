# The week editor: pasting from a document

Words copied from a Google Doc, a Word document or a web page and pasted
into a week's words keep what a week can hold: paragraphs, headings, bold,
italic, links a week keeps (`safeLinkUrl`: an https address with a host and
no password, or a mail address), both kinds of list, tables where the field
holds one, and code. Everything else is left out and said: pictures,
drawings, videos and embeds, links a week cannot hold (their words kept),
quotes (their words kept), footnotes, comments, dividing lines, colours and
fonts, underlining and crossing out. One calm line under the words says it,
with Undo, for example "Pasted from a Google Doc. Kept: 3 headings, each as
a text of its own; 2 lists; 4 links. Left out: 2 pictures." It goes after
the next change or after a minute, never while it has the focus. The rest
of the editor is described in [week-editor.md](week-editor.md).

## What a paste does

- **A heading in a text's words** becomes a text of its own with that
  heading and the words under it, straight after the text pasted into, with
  new ids: at the week's top a heading and words, inside a section plain
  words with the heading as its small heading. The texts one paste made are
  drawn as one selection until the next click.
- **Anywhere else** (a written answer's question, a task's steps, a
  section's opening words) a heading is kept as bold words, and the line
  says so. So is a heading when the texts it would make would pass the
  section's or the week's number of blocks; the line says which.
- **Undo** on the line puts the page back as it was before the paste: the
  blocks, their ids and the block chosen, in the page only. **Ctrl or Cmd+Z**
  straight after a paste that made new texts does the same, once, and so
  does the Edit menu's Undo; after that the field's undo is its own again.
  Any other change straight after the paste is an edit like any other, even
  one that leaves the field's words as they were before it (choosing
  everything and deleting it, a cut): the line goes and the new texts stay.
  A redo after an undo brings back none of the paste (it would bring back the
  words without the texts). Nothing pasted is stored until Save, and then as
  a week's own words, never HTML.
- **What the line counts** is what the field holds once the editor has taken
  the paste: a link is counted once however its words are marked, and where
  the editor fits a piece to the place it lands (in a list's item or a block
  of code it may close the item or drop a link) the line says less, never
  more.
- **A paste no field could hold** is not read to its end: a table wider or
  longer than a week's table (as wide as it will be drawn: a cell that spans
  rows down takes its places in the rows below, so the cells of those rows
  are drawn further right), more words under one heading than a text holds,
  or more than a week holds in all. Nothing is put in, and the field says so
  in its own line for a limit (for example "Not added: that would make 9
  columns in a table; the most is 8."). Words refused before the paste was
  read to its end have no count that would be true, so the line says only
  that they are more than the most ("Not added: that would make more than
  8,000 characters, the most this can hold."). A paste with
  nothing a week's words can hold, or one built deeper than any document,
  puts nothing in and says "Not added: nothing in this paste could be taken."
  What lies too deep to keep its shape (past 64 elements one inside the next)
  keeps its words, and its pictures, drawings, videos, dividing lines, links
  and quotes are still counted as left out.
- **Left to the editor, as before:** plain words (a paste with no HTML, or
  one made with Shift held; Shift+Insert is a paste like any other) are typed
  as words, with no line. A copy from a text editor built the same way (the
  week editor's own, the site's other editors, others of their kind) is read
  by the field's own schema, as typing is. Code copied from a code editor
  (its copy names the code's language) comes in as one block of code, kept
  exactly; a copy whose mark names no language that way is read like any
  other paste. Cells copied from a
  spreadsheet or a table and pasted into a cell of a week's table fill the
  table's cells.

## How it is held

`src/lib/courses/weekEditor/pasteDoc.ts` reads the clipboard's HTML with
`htmlparser2` (a direct dependency, at the version the site's HTML cleaner
already uses) into the converter's document and back through
`proseFromEditor`, so what a paste makes is a week's words; it counts what it
passes over and stops reading at the bounds above. The line is built from the
words the plan puts in and said again from the field's own words once the
editor has taken them (`pasteWordsTaken`), so it never says more was kept
than was. Its words are in `words/paste.ts`. The paste is taken in one place,
`src/features/courses/weekEditor/pastePlugin.ts`, which also says Ctrl or
Cmd+Z to the field and refuses the half redo, and the field puts it in
(`ProseSlot.tsx`).

`tests/week-editor-paste.test.mjs` holds each source over hand-made clipboard
fixtures in `tests/fixtures/paste/` (a code editor's among them), the line
against the words for every fixture and field and against the field's own
document after the editor has taken a paste, the editor's own pastes left to
it, a hostile paste from the clipboard to what is stored and drawn, pastes
built to be deep or huge (each bounded in what it costs), Undo, Ctrl or
Cmd+Z, redo and Save; `tests/week-editor-words-guard.test.mjs` holds that
nothing else in the editor takes a clipboard or reads HTML. The editor's
browser journey pastes the Google Doc fixture, takes it back with Ctrl or
Cmd+Z and with Undo, and saves it.
