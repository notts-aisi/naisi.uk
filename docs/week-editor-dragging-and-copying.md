# The week editor: dragging, and copying to another week

Two ways to move work about in the week editor, beside the block's menu
(`docs/week-editor-adding-and-moving.md`): dragging a block or a section, and
copying a block to another week of the course. Staff only: admins and the
course's lead, the editor's own gate.

## Dragging

- **What drags**: a block by its handle on the page ("Drag this block", just
  outside the frame's left edge, shown while the block is pointed at or
  chosen) or by its row in the rail; a section by its handle on its row in the
  rail ("Drag section N"). A section is never dragged on the page. A pointer
  drag starts only once the pointer has moved 6px, so a press on a rail row
  still chooses its block.
- **While it is dragged**: its row in the rail lifts (a section's with its
  blocks), the place it left on the page shows an outline, "{its title} was
  here" (its kind where it has no title), and one line shows where it will
  land, on the page and in the rail at once. A card with its kind, title and
  minutes follows the pointer. Near the window's edge (or the rail's, over the
  rail) the page scrolls.
- **Where a pointer aims** (`aimAt` in `drag.ts`): the spot nearest it by
  height in the view it is over, the rail or the page's column (each marked
  `data-drag-view`, and found by what the browser draws under the pointer, so
  the top bar over the page counts as neither). Over neither (the top bar,
  the panel, the margin between them) it aims at nothing: no line is drawn,
  and letting go there puts the block back.
- **Where it can land** (`src/lib/courses/weekEditor/drag.ts`, `dropAt`): any
  gap of the week, at the top or in a section, that the block's menu's own
  rules accept, asked of the same functions in `moves.ts`: a kind lands only
  where it may sit (`blockFits`: a section never inside a section, a kind that
  sits only at the top never inside one, a Text in a section plain); never in
  a place that is full (`roomIn`), unless it is moving within that place;
  never so a plain Text sits at the top after a section
  (`plainAfterSection`); and a written answer people have sent never so it is
  due another way than they sent it against (`dueRulesOf`, read as a Save
  writes it). Every other place draws no line. Its own place puts it back.
- **Dropped**: one new list handed to the store (`replaceBlocks`), the moved
  block chosen. Every id is kept, so what people did with it moves with it.
  Nothing is stored until Save.
- **In the rail**, the rail lists everything in the order the page draws it
  (`railOf`, from the page's own cards, `cardsOf`), This week worked out
  first. The gaps round This week, Why this week and After this week you can
  have no row of their own, so they are drawn with the next row the rail
  lists in the week's order (`railSpotsOf`); a drop there lands at the one
  nearest that row. A section's own gaps are drawn under it.

### Without a pointer

A handle takes the focus like any button. Space or Enter picks it up ("Picked
up Reading: A short piece."); the arrows (up or left, down or right) step
through its own place and every place it may land, in the page's order, each
brought into view and said as it goes ("… will land in section 3, after …",
"… will land at the start of section 2.", "… will become section 1.", "… will
stay where it was."), and said again by an arrow at either end, where it stays;
an arrow never also scrolls the page; Space or Enter puts it there ("…
dropped in section 3."); Escape, Tab or a press elsewhere puts it back ("Put
back where it was."). The handle keeps the focus throughout, drawn
on the "… was here" outline while the block's frame is folded away, and has it
again after the drop. Every handle is described by those keys. The menu's
Move up, Move down and Move to stay the other way.

### Put back

Escape, the window losing the focus (another app), the tab hidden, the window
resized, a press elsewhere while the keyboard drags, a second finger, and the
page turning read only (somebody else took the week, or a Save began) each put
a drag back, with nothing changed. Escape during a drag never also reaches the
page's own Escape (which would un-choose the block). The package has no public
call to put a drag back, so the surface hands the document a made-up Escape,
which both its sensors take to mean that, and stops it there: nothing on the
window (where the kit's dialog, toast and popover listen for Escape) hears it.

### The drag package

The drag is the `@dnd-kit` package the task board, the placing board and the
worksheet editor use, behind one file
(`src/features/courses/weekEditor/DragSurface.tsx`, the only file of the editor
that imports it): its pointer sensor (the 6px start) and keyboard sensor, its
collision detection (asking `aimAt`), its overlay for the card, its spoken
announcements and its focus return. Everything it cannot know stays the
page's (`WeekDrag.tsx`, `drag.ts`): which places a block may land on, the
week once it has, and every word said. The page's suites draw the page with
hand-drawn hooks (`tests/lib/handRenderer.mjs`) under which a package's own
React cannot run, so they stand in for that one file by its name, as they
stand in for the words slot.

## Copy to another week

"Copy to another week", in the block's menu (not a section's), opens a small
dialog (`src/features/courses/weekEditor/CopyToWeek.tsx`):

- **Week**: any other taught week of the run's plan (the page's data carries
  the plan's weeks), the next one first. Chosen, it is read through the
  editor's own read of it, `GET /api/courses/runs/[runId]/weeks/[weekId]/editor`,
  which answers the week's `summary` and `mark` (the mark its Save expects,
  `saveMarkOf`, worked out as the editor's page works it out),
  `openToPeople` (whether it is open to the people taking part, the one
  answer, `weekOpensTo`, asked as the page's Opens line asks it) and
  `olderWay` (whether it is written the older way, which the Save refuses)
  beside what it answered before.
- **Section**: when that week has sections and the block may sit in one; the
  copy goes at the end of it. A block that sits only at the top, or any
  block where that week has no sections, goes at the end of the week.
- **Copy**: reads that week again, builds its blocks with the copy in
  (`src/lib/courses/weekEditor/copy.ts`, `copyInto`), and sends them through
  that week's own Save (`PUT …/weeks/[weekId]/save`) with the page's own Save
  body. So the Save does everything it does for a Save from that week's own
  page: the mark (somebody saved it since: refused in the Save's words), the
  lock (somebody has it open: refused in the lock's own sentence), any id it
  does not hold given anew, one record in that week's history. Nothing is
  written on a refusal.
- **What is copied**: the block as this page holds it now, typed and unsaved
  included, with a new id for it and for everything inside it a person ticks
  or answers (`withFreshIds`), so nobody's work comes with it. A written
  answer copied into a section with a Due is due as that section is. A
  pointer in it at something of this week (a talk's pack, This week's covers)
  points at nothing there.
- **A week that cannot take it** is said so before anything is sent, for each
  reason that week's own Save would refuse it (`copyIntoWeek`): "Week N can’t
  hold this here: …" (that week is written the older way; that week has no
  title yet; it can't sit in a section; it can only sit in a section and that
  week has none; that section isn't there any more; that section, or the top
  of the week, is full; a week holds one of these and it has one already;
  that week works out its This week from its sections, for an author's own
  This week table; the week's own checks, in their words; too long to store).
  The Save's own sentences, which speak of the week being edited ("Give the
  week a title…"), never appear in the dialog. Copy is off until another
  place or week is chosen.
- **A week open to the people taking part** (the read's `openToPeople`;
  published alone is not open)
  says so above Copy, in the dialog's own words: "Week N is live: people see
  this straight away. You can tell them about it from that week’s history."
  (that week's history offers to tell people about its newest save, which a
  copy is). The copy is not refused or held: a Save is live at once.
- **After a first read that failed**, Copy reads that week again and, where
  no section was offered yet, copies into its first section.
- **An answer that never came back** (the request failed, or the server
  answered 5xx): that week is read again. A copy already there (the list it
  went to, as it was when sent, with one block more at its end of the copy's
  kind and title, `copyLanded`: the Save gives a new block its own id, so the
  id is not what is asked) is said to be copied, and the dialog offers Open
  week N, so it is never copied twice. Not there: the dialog says nothing was
  saved, which it has just checked. That week could not be read either: it
  says it could not tell, and the next Copy looks first.
- **Afterwards**: "Copied to week N, section M." (or "Copied to week N."),
  and "Open week N", which leaves by the page's own question when anything
  here is unsaved.
- **The week being edited is untouched**, its unsaved typing too: nothing of
  the copy goes through this page's store.

The copy is live for everybody reading that week the moment it is copied, as
every Save is. Nobody is emailed.

## How it is held

- `tests/week-editor-dragging-and-copying.test.mjs`: over every week fixture
  in the tree (also with every section given a Due and every written answer
  sent, and with a first section full), every block and section dropped at
  every gap: accepted exactly when none of the menu's own reasons refuses it,
  both ways; at a section's end it is the menu's Move to, and one place up or
  down its Move up or Move down, exactly; every gap drawn by exactly one rail
  spot, which lands the block at the place of its own nearest the row after
  it; where a pointer aims, and nothing outside the rail and the page; the
  keyboard's stops; the page's half of the drag drawn with hand-drawn hooks
  and the package's file stood in (the handle and what starts a drag, each
  step said, the drop through the store, put back, a pointer over a spot or
  over nothing, the card, the lines); the drag surface's own half drawn with
  the package stood in by its name (its keys, Tab putting back and never
  dropping; every arrow preventing the page's scroll, bringing its place into
  view and said, at either end again; a person's Escape kept from the page and
  the made-up one heard by the package alone; put back on the window losing
  the focus, a press during a keyboard drag, a second pointer and the page
  turning read only; only the page's words said); only that one file imports
  the package; the copy's ids and places and refusals.
- `tests/week-editor-dragging-and-copying-saved.test.mjs`: drops and copies
  through the real routes, as the course's lead and as an admin: saved with
  every id kept and nobody's row touched; the dialog drawn and pressed
  (copied at once, a record there, this week untouched, Open week N);
  refused while somebody else holds the other week, and before sending
  where it cannot hold the copy; the read and the Save refused to a member
  and to another course's lead.
- `tests/week-editor-writes-guard.test.mjs` lists the editor read with why;
  `tests/persona-route-gates.registry.mjs` lists the read's two new fields.
- The editor's browser journey (`tests/e2e-emulators/editor.spec.mjs`) holds
  the package's half, for real: it drags a block to another section by the
  keyboard and saves; drags a block's row in the rail and a block by its page
  handle with the mouse, each line drawn and each block landing, and saves;
  puts a mouse drag back with Escape and lets one go outside the page, nothing
  moved; then copies a block to another week and opens it there.
