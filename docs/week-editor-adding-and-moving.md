# The week editor: adding, moving, duplicating and removing

How blocks and sections are added to a week on the editor's page, moved,
duplicated and taken out. The page itself is in
[week-editor.md](week-editor.md); the Save every change waits for, and the one
question it asks, are in [course-weeks.md](course-weeks.md).

Nothing here is stored until Save. Every change below is one new list of the
week's blocks, worked out by a pure function in
`src/lib/courses/weekEditor/moves.ts` and handed to the page's store whole
(`replaceBlocks`), with the block to choose after it.

## Adding

- **What is offered today.** Only kinds whose panel has a form can be added
  (below): a reading, a reflection and a text are offered wherever the model
  lets them sit, and a task, a link box and a written answer join as their
  forms do, with nothing here changed. A section is added by "Add a section"
  at the rail's foot (its title is typed in place).
- **Between any two blocks**, once something can be added there, the space
  between them is where: pointed at, or reached by the keyboard, a "+" ("Add
  a block here"). **At a section's foot** it is then always there, "Add to
  section N". A gap before a first section, after a section, and an empty
  week each have one too. They are drawn by `AddLine.tsx`; `addLinePlaces`
  lists every place the page draws one, and the suite holds the two to each
  other.
- **The add menu** (`AddMenu.tsx`) floats over the page, grouped ("To read
  or watch", "To think", "To do", "To hand in", "Words", "For the session",
  "Extra"), each kind with its line, and says "A section is added from the
  rail." It offers a kind only where all three hold: the model lets that kind
  sit there (`TOP_LEVEL_TYPES`, `PART_CHILD_TYPES`), its panel has a form
  (`kindHasForm`, the kinds' own list), and it has a shape to start from
  (`STARTS` in `moves.ts`). A kind with no form is never offered: it could
  only be added empty, and not filled. A place with nothing to offer draws
  only its space.
- **What a new block starts as**: new ids, empty, chosen, its panel open. A
  reading is "read" and nothing else; a reflection has one empty question; a
  task is closed by a tick; a link box has nothing; a written answer has one
  box, no range of words, and is due as its section is (before the session
  where the section says nothing); a Text is a heading and words (plain in a
  section; at the top, a section of the week's own, so a second Why this week
  or Before the session is never added). Each is missing what it needs until
  its form fills it, and the Save says so before anything is sent.
- **Add a section**, at the rail's foot (`RailFoot.tsx`), puts an empty
  section with no title after the week's last section, chooses it, and puts
  the focus in its title.
- **A limit that is near** is said before it is reached: "N of 30 blocks in
  this section" at the section's foot and in the menu (from three below the
  most), and the same for the top of the week (of 40) at the rail's foot. At
  the limit, adding there is off and the line says so.

## The block's menu

A chosen block's frame carries "More for this block" (`BlockMenu.tsx`):

- **Move to** every other section by its number, with "Everybody's work goes
  too.": a move keeps every id, so what people did with the block moves with
  it. A section that cannot take the block is offered off: a full one, or,
  for a written answer people have sent, a section that would change the
  rule it is due by (read off the week as a Save writes it,
  `settleWeekBlocks`; the Save refuses such a move too). Not offered for a
  block that cannot sit in a section, nor for a block at the week's top,
  which moves only up and down, so no move made here is one way.
- **Move up**, **Move down**, inside its section, off at the ends. After any
  move the focus is on the moved block's own press (which names its kind and
  title), and where it is now is said to a screen reader ("Moved up: N of M
  in section S").
- An item that is off stays in the menu's order for the keyboard, with its
  reason as its own line, so the reason is read with it.
- **Duplicate**: a copy straight after it, with a new id for it and for
  everything inside it a person ticks or answers, so nobody's work comes with
  it. Off for a kind a week holds once (This week, the outcomes, Why this
  week, Before the session) and in a full place.
- **Remove**: it goes from the page at once. Nothing is asked on the page:
  the Save asks, once, for everything, when anybody answered what it takes
  out, and keeps their answers.

A section's frame carries "More for this section": Move up and Move down
among the sections (the blocks at the top between them stay where they are),
and Remove, which takes its blocks with it.

"Copy to another week" sits before Duplicate in a block's menu; it and
dragging are described in `docs/week-editor-dragging-and-copying.md`.

## Where something was taken out

A block in the week as stored and not in the week as typed was taken out and
not saved yet (`takenOut`). Where it stood, the add line says so in one quiet
line, with "Put it back as last saved": always for a section ("and its N
blocks"), and for a block when people did something with it, counted as its
kind counts (ticked; answered; started or finished, for a task; for a
reflection or fill-in boxes, answers written in it). The line ends "What you
typed into it since you last saved isn’t kept.": Put it back puts it back
exactly as the week was stored, its ids, its place, and the pointers at it,
and never words typed into it on the page since. Where its place is now full
the press is off, with why beside it. A block nobody did anything with gets
no line: it goes, and the only way back is to leave without saving. A removal takes off every pointer inside the week at
what it takes out (This week's covers, a talk's pack), so the week stays one
the model accepts; Put it back puts them back.

## How it is held

`tests/week-editor-adding-and-moving.test.mjs`:

- Over every week fixture in the tree, every block moved to every other
  section and up and down at every place: what the menu offers is exactly
  what the model accepts (its checks find nothing and its reader keeps the
  week as it is), both ways, and every id is kept.
- Every block duplicated: the copy shares no id with anything in the week.
- Everything taken out and put back gives the week exactly as it was; the
  line saying so is always at a place the page draws an add line.
- Every kind of block is in the add menu or named as never added, once; the
  menu offers a kind exactly when it fits, has a form and has a shape to
  start from, both ways; a kind given a form with no shape to start from
  fails until one is decided.

- A sent written answer's Move to agrees with the Save's own check of its
  due, both ways, over every fixture with every Due on its sections.

`tests/week-editor-adding-and-moving-saved.test.mjs` saves each change (a
reading and a section added, a task moved, a reflection duplicated and taken
out) through the real Save route, each as the programme's lead and as an
admin, and holds that a member and the lead of another programme are
refused with nothing written.
