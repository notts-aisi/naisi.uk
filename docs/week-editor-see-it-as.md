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

While the request is on its way the press says so beside it. When it is refused
the route's own sentence is shown (the page's own sentence for the gate's bare
refusal), and when it never comes back the page says it could not draw the
week and that what was typed is still on the page. The view does not open in
either case.

## The route

`src/app/api/courses/runs/[runId]/weeks/[weekId]/see-as/route.ts`, with its
work in `src/lib/courses/seeItAs/typed.ts`.

- Who: an admin, or the lead of the programme or intake that names the run
  (`weekEditGate`, the gate of every route the editor calls). A view-as
  session is refused first. Decided before the body or anything of the run is
  read.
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

Where the chosen group reads its own copy of the week, the view still draws the
week as typed (the run's own week): it is the run's week that is being edited.

## The view

`src/features/courses/seeItAs/SeeAsTypedWeek.tsx`, drawn over the editor, which
stays where it is underneath: everything typed is kept. It fetches nothing and
writes nothing; every choice is handed back to the tool.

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
  editor's other routes are asked as, and nothing written for any of them; its
  answer and its refusals in the Save's sentences; for a week typed and then
  saved, its answer and the See it as week page's, reader by reader, the same
  and drawn the same; the tool on the page as the lead and as an admin.
- `tests/see-as-writes-by-construction.test.mjs` walks the route, the view and
  the moved module with the See it as pages: nothing of anybody's read, nothing
  in the browser that sends.
- `tests/week-editor-writes-guard.test.mjs` lists the route among those the
  editor may call.
