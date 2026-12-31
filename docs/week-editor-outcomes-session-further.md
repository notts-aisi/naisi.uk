# The week editor: the outcomes, In the session and Go further

The settings of three things on the week editor's page (see
[week-editor.md](week-editor.md) for the page itself), and the panel's one
list of things inside a block. Each is drawn on the page as a participant
reads it, typed where its words stand, set in the panel beside it, held by
the page's store, and sent only by Save. Nothing new is stored: every field
set here is a field the week's blocks already have, and the member's page
draws them exactly as it did.

## Adding them

The add menu offers a kind where the model lets it sit, once its panel has a
form and it has a shape to start from (`STARTS` in
`src/lib/courses/weekEditor/moves.ts`):

- **After this week you can** (the outcomes), at the top of a week only:
  headed "After this week you can", with no lines.
- **In the session**, at the top or inside a section: no words, no minutes.
- **Go further**, at the top or inside a section: headed "Go further
  (optional)" (the heading the week's Markdown writes for it, so a week a
  paste stores and a week added to here hold the same), no opening words,
  no pieces.

Each gets a new id when it is added, and the Save gives a block it has not
stored before an id of its own, as it does for every kind. The outcomes are
one of the kinds a week holds once (`heldOnce`): Duplicate is off for them, a
copy to a week that has them is refused, and the add menu asks about its own
week, so a week that already has them is not offered them anywhere (and
adding them there is refused). A week pasted or brought in with a second set
is the model's to check at Save, as before.

## Where each field is set

Each kind's file exports `FIELDS` (`KindFields<TheBlock>` from
`kinds/types.tsx`), and the editor's field guard
(`tests/week-editor-kind-fields.test.mjs`) holds what the forms draw to it.

- **The outcomes** (`kinds/outcomes.tsx`, `panels/outcomes.tsx`). On the
  page: the heading and each line, typed in place, as a list with dots. In
  the panel: "Lines", the kit's list (below), each row named by its line;
  "Add a line" adds an empty line and hands the focus to its place on the
  page, up to 8. "See it as" refuses a week with any empty line of the
  outcomes, and names the line ("Line 2 of the outcomes is empty. Write it,
  or take it out.", `emptyOutcomeProblem`). Save does not: it leaves a line
  with no words out and stores the rest. Save refuses only where no line
  would be left: outcomes with no words at all are refused by the page's own
  check before anything is sent, and the panel says so first ("Write at
  least one line before you save."); outcomes whose only line is empty are
  refused by the route in See it as's sentence. Either refusal stays while
  any line of the outcomes is empty, names the line as the lines now stand,
  goes as soon as none is, and is not said again until the next press.
  Where the course's public page draws the week,
  the frame round the outcomes carries the quiet marker "Also on the public
  page", as `publicMarks.ts` works it out. The week's Markdown knows the
  outcomes by their heading "After this week you can": outcomes headed
  otherwise are stored and drawn as typed, and are read back from Markdown
  as a heading and a list.
- **In the session** (`kinds/inTheSession.tsx`, `panels/inTheSession.tsx`).
  On the page: its heading "In the session", what will happen, and what to
  do before coming, each typed through the words slot. What to do before
  coming starts "Before you come", as the week's reader knows it: under its
  slot a quiet line says so ("Start with a sentence, not a list, that
  begins “Before you come”.": the check reads the first paragraph and
  passes over a list), and the moment the words break it the week's own check's refusal
  is said there in its own words (`beforeYouComeRefusals`: the check run on
  the block alone, less what it says with nothing there), as the Save would
  say it. In the panel: "Minutes", a whole
  number or none ("No minutes yet"); they count toward the section that
  holds it. Under the minutes the panel has a part of its own for how the
  session runs (`SessionRuns`): its two switches, below.
- **Go further** (`kinds/goFurther.tsx`, `panels/goFurther.tsx`). On the
  page: drawn open (the member's page starts it closed), its heading and its
  opening words typed in place, the member's own count and "Not counted in
  your time or progress.", then each piece as a participant reads it,
  inert. In the panel: "Pieces", the kit's list, each row named by its title
  with its kind beside it; pressing a piece opens its settings under the
  list (the first is open to start; a piece added is opened, and the focus
  goes to its link): "Link for this piece", then the rest of a reading's
  form with no ticks: what it is, its title, who made it and when, its time
  as it reads on the page, the line before it, a line on why and, for a
  notebook, what it needs to run. A piece is never counted in anybody's time
  or progress, so it keeps no minutes. Up to 20 pieces. A Go further with no
  pieces is not kept by the week's reader, so the panel says "Add a piece
  before you save."

## In the session's two switches

Under the minutes, `SessionRuns` (`panels/inTheSession.tsx`) draws the
kit's `Switch` for "People work in pairs this week" ("Facilitators get a
page for setting the pairs.") and, only while it is on, "Bring a laptop"
("Facilitators note on the pairs page who is bringing one, and anybody in a
pair with none is asked to tell them if they can."), because a laptop is
asked only of a session in pairs.

- **What they show.** What the week does now, from the one reader the pairs
  page, the group page and each person's week page read (`sessionSwitches`
  in `src/lib/courses/pairs/model.ts`, which `pairsAskOf` asks). On a block
  that stores neither switch, that is what its words before you come say,
  and the panel says so: "Set by this week’s words until you change it."
- **What a change stores.** Either switch stores BOTH (`pairs` and
  `laptop`, each `true` or `false`), so from then on the block's switches
  decide and its words never do. Turning pairs off keeps the laptop switch
  where it was, for turning them back on. A block's words are never
  changed by a switch.
- **Nothing is saved by a switch.** The editor's Save stores the week. Where
  people are already paired and the Save would stop the week asking for
  pairs, the Save asks its one question first, with the count ("In the
  session, which no longer pairs people (2 people)"); their pairs are kept.
  The same where "Bring a laptop" goes off on a week still in pairs and
  facilitators have noted somebody bringing one ("In the session, which no
  longer asks who is bringing a laptop (1 person)"): how many, never who.
  The notes are kept, and shown again if it is switched back on.
- **Read only**, the switches show where they stand and take no press.
- In the Markdown they travel as marks on In the session's line (see
  `docs/course-weeks.md`, "In the session").

## A piece's link

A link typed for a piece that is not an https address is said under the
field ("Links start https://.") and the page's own check stops a Save with
it; one longer than a link may be is told that alone, whatever it starts
with. A piece's link is drawn as an address in two places, the piece's title
on the page and "Open it" in its settings, and in each only as an address
built in the same file as the link it draws: the address the week's reader
keeps (`safeSourceUrl`), parsed, and written again under the scheme the code
writes itself (`"https://"` with the host, the path, the query and the
fragment). Anything else draws no link.

## The list of things inside a block

`src/components/ui/EditorList.tsx` is the kit's one list of things inside a
block: every form whose block holds a list put in order draws it through
this part (`tests/week-editor-outcomes-session-further.test.mjs`, section 6,
fails a panel that orders a list of its own, with the written answer's
labelled boxes listed as the one older exception). Each row has a handle
that drags it, its name (a press for its settings where the form has
them), a quieter word, and its menu (Move up, Move down, Remove); "Add" sits
under the rows, off at the most, with the count said once it is within 3
of it. After Add, a move by the menu and Remove the focus stays in the list
and what changed is said to a screen reader. The rows are the caller's; the
list keeps a key of its own per row, never stored. Its pure order is
`editorListOrder.ts`; its drag is `EditorListDrag.tsx`, the one file of it
that holds the drag package (`@dnd-kit`, its sortable list): a pointer after
4px, or the keyboard (Space, the arrows, Space; Escape or Tab puts it back,
and Tab never drops it), with only the caller's words said. While a row is
dragged a person's Escape is the drag's alone: it is taken at the window
before the editor's page hears it (the page lets go of the chosen block on
any Escape, which would close the panel and the list), and the drag is put
back by an Escape made up for the package, as the week's own drag surface
does, so the block stays chosen and the focus stays on the row's handle.
On a phone or a small tablet (up to 48rem, where the row's own menu turns
too) the handle and the row's press are at least 44px. Suites that draw a
panel with React's hooks drawn by hand stand in for that file by its name.

## Tests

- `tests/editor-list.test.mjs`: the order, pure; the list drawn by hand
  (each press, the focus and what is said, the count, read only); its drag
  with the package stood in.
- `tests/week-editor-outcomes-session-further.test.mjs`: each kind added,
  typed and set as the intake's lead and as an admin, saved through the
  real Save route (refused for the lead of another intake and a member) and
  held to what a paste of the same week stores; the limits; a piece's link;
  each kind's words against the member's page; the one list, held of every
  panel.
- `tests/week-editor-pairs-and-laptops.test.mjs`: the two fields and the one
  reader, pure, over every fixture week; the Markdown marks both ways; the
  switches pressed in the panel; switched on and off through the real Save
  as the intake's lead and as an admin, with the group's pairs taken, then
  the one question with the count; and the guard that holds every
  expression of the pairs words and every read of a `pairs` or a `laptop`
  in `src` to a list with why.
