# The week editor: See it as on what is typed

The week editor's top bar has "See it as". It shows the week as the editor's
page holds it at the moment of the press, saved or not, drawn the way one of
See it as's readers would see it: a participant (to start), a facilitator, a
co-facilitator, or somebody with a place and no group yet, in a group of the
course's.

## What is pressed, and what is sent

`src/features/courses/weekEditor/SeeItAsTool.tsx`. Nothing is asked of the site
before the press. The press, and each choice of reader or group in the view,
sends the reader, the group and the week as typed (its title and its blocks) to
one route:

    POST /api/courses/runs/[runId]/weeks/[weekId]/see-as

While the request is on its way the press says so. When it is refused the
route's own sentence is shown (the page's own sentence for the gate's bare
refusal), and when it never comes back the page says it could not draw the
week and that what was typed is still on the page. The view does not open in
either case. That line is drawn under the top bar's row, inside the bar
(`EditorTopBar`'s `line`), so its words wrap there and never push Save off
the row. A refusal of something typed (an empty line of the outcomes, said
"Line 2 of the outcomes is empty. Write it, or take it out.", or another of
the typing's own checks) goes as soon as the typing no longer has it
(`typedProblemNow`), not only at the next press, and is then let go, so the
same cause typed again says nothing until the next press. An empty line of
the outcomes is said while any line is empty, as the lines now stand: its
number follows a line taken out or moved. The Save's notice does the same.

## The route

`src/app/api/courses/runs/[runId]/weeks/[weekId]/see-as/route.ts`, with its
work in `src/lib/courses/seeItAs/typed.ts`.

- Who: an admin, or the lead of the programme or intake that names the run
  (`weekEditGate`, the gate of every route the editor calls). A view-as
  session is refused first. Decided before the body or anything of the run is
  read.
- On what: only a course an intake of a per-course term names
  (`intakeNamingRun`, which the editor's page asks before it opens), also
  before the body is read. A course of the older combined form is refused
  (403, the gate's own word), since its editor's page never opens.
- The body is read as the Save reads a week: under the Save's size limit, the
  title by the Save's own check, the blocks by the Save's own reader
  (`settleIds`, `readSentWeek`) and the course's rule on words. A week the Save
  would refuse for what it holds is refused here in the same sentence. What the
  Save also asks of people's work (who answered, who sent, what a change would
  stop showing) is not asked: nothing of any person is read, and a reading
  whose link changed is drawn as the same reading.
- It answers what the See it as week page would draw for that reader and
  group, with the week as typed in the place of the stored one for this week
  alone: the group choices, the staff lines, whether the reader can open the
  week at all and whether anybody taking part can yet, the week as typed, the
  payload the member's week page is drawn from (`seeAsPayload`, handed the
  typed week), the course's Start here and Glossary, its routes and the sealed
  predictions card.
- It writes nothing, and keeps nothing of what was sent.

Where the chosen group has its own copy of the week, its people read that copy,
and nothing typed in the editor reaches it. So the view draws THAT COPY for a
reader in that group, exactly as the See it as week page draws it (the same
resolver, `resolveWeekDoc`, and marked as that page marks a group's copy), not
the week as typed, with one more staff line over it: "{group} has its own copy
of week {N}. Its people see that copy, shown here, not what you’ve typed."
(`SEE_TYPED_WORDS.ownCopy`; staff only, as everything the route answers is).
A group's copy written the older way is not drawn, as that page does not draw
it ("Week {N} is written the older way…"), and the same staff line says whose
copy it is. Every other reader and group sees the week as typed.

## The view

`src/features/courses/seeItAs/SeeAsTypedWeek.tsx`, a modal over the editor,
which stays where it is underneath: everything typed is kept. It fetches
nothing and writes nothing; every choice is handed back to the tool.

- A modal: a `<dialog>` opened with `showModal()`, so while it is open the
  browser makes the rest of the page inert. Nothing of the editor (the Week
  menu, "Mark as ready", Save, the way back, the "See it as" press) can be
  reached by the keyboard or read by a screen reader, and Tab stays in the
  view. The kit's `Modal` is not used: it is a centred panel at most 56rem
  wide and 85% of the window high over a scrim, which holds Tab with a
  listener of its own and leaves the page behind it in the accessibility
  tree, and this view is the member's whole week page across the window.
- The reader's line takes the focus as it opens. On "Back to editing" or
  Escape the focus goes back to the press; on "Go to it", to the block. Both
  happen once the view is off the page.
- A closed view stays closed: an answer for another reader that lands after
  "Back to editing", Escape or "Go to it" is dropped.
- The browser's Back closes the view first: while it is open the view keeps
  one history entry of its own on top (`useHistoryDismiss`, as the kit's
  `Modal` does), and Back takes it off and goes back to editing, the focus on
  the press. With something typed the editor's "Leave without saving?" is not
  asked from under the view (a second Back asks it, as before); with nothing
  typed Back does not leave the editor. "Back to editing", Escape, the
  browser's own request to close and "Go to it" take the same entry off
  first, and only the first of them counts.

- Across the top, as on every See it as page: the reader's line ("You're seeing
  this as a participant. Nothing you type here is saved."), the staff lines,
  the choice of reader and of group, and "Back to editing" in place of "Back to
  my view". Escape goes back to editing too.
- "Still missing", from the one list of what a week lacks (`missingOf`, which
  the panel at rest and "Mark as ready" read), each with "Go to it", which goes
  back to editing on that block; on a week not marked ready, the line saying
  it cannot be marked ready until these are done.
- The week, drawn by the member's own week page (`SeeAsWeek`), under the line
  over a week nobody taking part can open yet where that is so.
- The member's page's links to other pages are not followed from here, since
  they would leave the editor and what is typed in it.

## One construction for a week's cards

This week, the feedback on a reader's own week, their picks and when the slips
go out are worked out of a week's blocks in `src/lib/courses/overviewWeek.ts`,
moved word for word out of the overview route, which imports them. The
overview and See it as build every week by it.

## How it is held

- `tests/week-editor-see-it-as.test.mjs`: the route as every reader the
  editor's other routes are asked as, and nothing written for any of them; a
  combined form's course refused at the route, for its admin and its lead; its
  answer (the same for an admin as for the lead) and its refusals in the
  Save's sentences; only the week typed replaced; for a week typed and then
  saved, and for a group with its own copy, its answer and the See it as week
  page's, reader by reader, the same and drawn the same (no line about a copy
  where the group has none, or has a copy of another week only; the line over
  a copy written the older way, which is not drawn); the tool on the page
  as the lead and as an admin: the view a modal, Escape and the focus, the
  browser's Back closing the view first (with something typed and with
  nothing), every way out taking the view's own history entry off once, a
  late answer dropped, a link not followed, and nothing sent from the
  member's page drawn in it.
- `tests/e2e-emulators/editor.spec.mjs` (the editor's journey): in a real
  browser, the browser's Back closes the view and stays in the editor with
  nothing typed, and with something typed asks nothing until a second Back;
  Tab and Shift+Tab stay in the view and the editor's Save cannot take the
  focus while it is open; Escape and "Back to editing" close it with the
  typing kept and the focus back on the press.
- `tests/see-as-writes-by-construction.test.mjs` walks the route, the view and
  the moved module with the See it as pages: nothing of anybody's read, nothing
  in the browser that sends.
- `tests/week-editor-writes-guard.test.mjs` lists the route among those the
  editor may call.
