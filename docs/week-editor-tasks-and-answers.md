# The week editor: a task, a link box and a written answer

The settings of three things on the week editor's page (see
[week-editor.md](week-editor.md) for the page itself). Each is drawn on the
page as a participant meets it, typed where its words stand, set in the panel
beside it, held by the page's store, and sent only by Save. Nothing new is
stored: every field set here is a field the week's blocks already have.

## Where each field is set

Each kind's file exports `FIELDS` (`KindFields<TheBlock>` from
`kinds/types.tsx`), saying for every field of its block where it is set, and
the editor's field guard (`tests/week-editor-kind-fields.test.mjs`) holds what
the forms draw to it. What each form does to a block is one pure function in
`src/lib/courses/weekEditor/tasksAndAnswers.ts`.

- **A task** (`kinds/task.tsx`, `panels/task.tsx`). On the page: "Task", its
  title typed in place, and what to do typed through the words slot; then
  what closes it, drawn as the member's card draws it for somebody who has
  done nothing and inert (the link box, the short answer with its range,
  "Finish the task" with what to add first, who reads it). In the panel: its
  minutes; what closes it (a tick, a link, a short answer, a link and a short
  answer); with a link, the label on its link box; with a short answer, its
  question and "Fewest words" and "Most words".
- **A link box** (`kinds/linkBox.tsx`, `panels/linkBox.tsx`). On the page:
  its label and the line under it, each typed in place, then the box, inert.
  In the panel: its minutes.
- **A written answer** (`kinds/writtenAnswer.tsx`,
  `panels/writtenAnswer.tsx`). On the page: its question and what a strong
  answer does, each typed through the words slot, the range said once under
  them, then "Your answer", the count, when it is due, "Send my answer" and
  who reads it, inert. In the panel: how people answer (one box or labelled
  boxes); with one box, "Fewest words" and "Most words"; with labelled boxes,
  the boxes as a list; its Due; its minutes.

Every course the editor opens takes its own applications, so each drawing is
the member's card on such a course: the range line and the count in the
member's own words for one end or both.

Whether only a Google Drive or Docs link is taken (`driveOnly`, on a task and
a link box) has no control here yet: the field guard uses text fields, menus
and choices, and a switch is none of those. The page shows the line a
participant reads under the box while it is on, and every Save keeps it.

## Fewest words and Most words

On a written answer in one box and on a task's short answer. Each is a whole
number from 1 to the most the model takes (5000 for a written answer, 300 for
a short answer), or empty for no such end; either may be left empty. Anything
else typed is not taken: the field keeps what it had and says why. A fewest
over the most is taken as typed and said under both fields ("The fewest can’t
be more than the most."), so lowering the most a digit at a time never
sticks; the page's own check and the Save refuse it until it is put right.

Stored as the model keeps them: a written answer's `words` is `{ min, max }`
with either end null, or null for none; a task's most is `answerWords` (null
for none) and its fewest `answerFewest`, no key for none (never null).

## What closes a task

Closed another way, a part the task no longer asks for is emptied (a label
of "", no question, no words), as a task keeps none, and comes back if it is
asked for again: as typed while the panel stays on the task, otherwise as
stored. The same holds for a written answer's boxes and range.
Whether only Google Drive or Docs is taken is left as it is.

On a task people have left a link or a short answer in (the page's counts,
people never named), once it no longer asks for something the task as
stored asked for, a line under the choice says the Save asks first and that
what they left is kept. The Save's one question then asks, and what they
left stays where it is stored.

## How people answer a written answer, and its boxes

- One box to labelled boxes: the boxes it held before (typed or stored), or
  one new box to label, and no range (an answer in boxes has none). Back to
  one box: no boxes, and its range as it was.
- Once anybody has written in it (the page's counts), the way it was stored
  is the only one on: the other is off, with the Save's own sentence
  (`SAVE_WORDS.answerReshaped`). The Save refuses the change anyway (409).
- The boxes are a list: each its label and the line under it, Move up, Move
  down, Remove (never on the last box: one box is the other choice), and "Add
  a box" up to the model's twelve. The count is said once it is near, and at
  the most "Add a box" is off and the count says why. A box with no label is
  said under the list, as the Save cannot store one. Dragging the boxes is
  not built: Move up and Move down do the same.
- A box taken out of an answer people have written in: a line says the Save
  asks first and their words are kept; the Save's one question asks.

## A written answer's Due

Inside a section with a Due of its own, the answer takes the section's: the
panel shows it as words and a lock ("Before the session · set on the
section"), changed only on the section. Otherwise its own choice of three.
Once anybody has sent it, either is words and a lock ("It can’t change now:
N people have sent this answer."): the rule it was sent against stays, and
the Save refuses a change anyway (`dueLockedChanges`, 409).

## Telling people

Nothing here emails anybody. A Save from the editor is recorded as the whole
week updated, so on a published week the notice after it offers to tell
people about the week as a whole (see
[week-editor-ready.md](week-editor-ready.md)); a change to one end of a range
is not told about on its own.

## Tests

`tests/week-editor-tasks-and-answers.test.mjs`: each form pressed and typed
into over the page's store and saved through the real Save route as the
intake's lead and as an admin (and refused for the lead of the term's other
intake and a member of the course's group), what is stored read as the
member's cards read it; each kind's drawing held to the member's card's
words, with each way a task closes and each range.
