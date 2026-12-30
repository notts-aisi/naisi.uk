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
  answer); with a link, the label on its link box and the switch "Google
  Drive or Docs only"; with a short answer, its question and "Fewest words"
  and "Most words".
- **A link box** (`kinds/linkBox.tsx`, `panels/linkBox.tsx`). On the page:
  its label and the line under it, each typed in place, then the box, inert.
  In the panel: its minutes, and the switch "Google Drive or Docs only",
  with "Any link that starts https:// is taken." under it while it is off.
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
a link box) is the kit's `Switch` in the panel; on a task it sits with the
link's label, so it is drawn only while the task asks for a link. The page
shows the line a participant reads under the box while it is on. A task
that asks for no link keeps what is stored, and every Save keeps it. The
field guard presses the switch (a tick box inside its own label) like any
other control.

## Fewest words and Most words

On a written answer in one box and on a task's short answer. Each is a whole
number from 1 to the most the model takes (5000 for a written answer, 300 for
a short answer), or empty for no such end; either may be left empty. Anything
else typed is not taken: the field keeps what it had and says why. A fewest
over the most is taken as typed and said under both fields ("The fewest can’t
be more than the most."), so lowering the most a digit at a time never
sticks; the page's own check and the Save refuse it until it is put right.
Both lines sit in one status region under the two fields, always drawn and
named by both fields as their description, so a screen reader hears them.

Stored as the model keeps them: a written answer's `words` is `{ min, max }`
with either end null, or null for none; a task's most is `answerWords` (null
for none) and its fewest `answerFewest`, no key for none (never null).

## What closes a task

Closed another way, a part the task no longer asks for is emptied (a label
of "", no question, no words), as a task keeps none, and comes back if it is
asked for again before a Save: as typed while the panel stays on the task,
otherwise as stored. After a Save the emptied part is stored empty. The same
holds for a written answer's boxes and range. Whether only Google Drive or
Docs is taken is left as it is.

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
- Add, Move up, Move down and Remove each leave the focus in the list and
  say what changed to a screen reader, from the page's one region for it
  (`announce`): after Add, the new box's label ("Box 3 added."); after a
  move, the press that moved it, or the other way once it is off at the
  first or the last place ("Moved. Now box 1 of 3."); after Remove, the
  label of the box before it, or of the box now first ("Box 2 removed. 2
  boxes left.").

## Rewording what people have answered

Where the page's counts show people have left something, a quiet line says
so beside the words it belongs to before anything is changed, people
counted and never named: under a task's label on the link box and under its
question ("… left a link or a short answer in this task. If you change this
label, any link they left stays, under the new label."); at the top of a
written answer's panel for its question, which is typed on the page; and
over the labelled boxes for a box's label. Rewording asks nothing and is
refused nowhere: their work keeps its ids, so it stays and sits under the
new words. Nothing more is stored. With nobody's work there, no line.

## A written answer's Due

Inside a section with a Due of its own, the answer takes the section's: the
panel shows it as words and a lock ("Before the session · set on the
section"), changed only on the section, and the page draws that Due too,
before a Save writes it onto the answer. Otherwise its own choice of three.
Once anybody has sent it, either is words and a lock ("It can’t change now:
N people have sent this answer."): the rule it was sent against stays, and
the Save refuses a change anyway (`dueLockedChanges`, 409). An answer's own
due changed where its section sets one is refused at any time
(`ownDueOnSection`, 400).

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
words, with each way a task closes and each range. A forced Save is refused
for each Due path (the answer's own once sent; the section's once an answer
in it is sent, and the answer's own where its section sets one). The
boxes list's focus and what it says are held through a stand-in page that
records them.
