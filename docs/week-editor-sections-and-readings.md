# The week editor: a section, This week, a reading and a reflection

The settings of four things on the week editor's page (see
[week-editor.md](week-editor.md) for the page itself). Each is changed on
the page and in the panel beside it, held by the page's store, and sent
only by Save. Nothing new is stored: every field set here is a field the
week's blocks already have.

## Where each field is set

Each kind's file exports `FIELDS` (`KindFields<TheBlock>` from
`kinds/types.tsx`), saying for every field of its block where it is set:
typed on the page, set in the panel, worked out, or not settable yet.

Words with marks (a section's opening words, a reading's note) go through
the one slot for them (`ProseSlot`), and are typed there: a section's
opening words on the page under its title, a reading's note in its panel.

- **A section** (`kinds/section.tsx`, `panels/section.tsx`). Its title is
  typed on the page, and its opening words are typed under it, through the
  words slot. Its panel shows its minutes,
  added up from its blocks as the rail says them (nobody types a section's
  total; the server writes its time in words from them at Save), and when
  it is due. Its title is never checked against what is in it.
- **This week** (`panels/thisWeek.tsx`). It writes itself from the sections,
  so its panel's one choice is when each section is due, named by its
  number and title, then the week's minutes in all. Chosen from the rail's
  This week row or by the This week box on the page. The box says when each
  section is due in the participant's own words for it (`taskWhenWords`,
  for staff), with the course's own time for the day before: "By noon the
  day before the session" where the course's time is noon, "By the end of
  the day before the session" where it has none.
- **A reading** (`kinds/reading.tsx`, `panels/reading.tsx`). Drawn on the
  page as the member's card draws it for somebody with nothing ticked,
  inert. Every fact is set in the panel: its kind (seven, so the kit's
  menu), title, link (with Open it), who made it and when, minutes, the
  line before its title, and for a notebook alone what it needs to run. The
  note under it (one line with marks) is typed in the panel, through the
  words slot. Its time in words is the server's,
  written from its minutes at Save; the card on the page draws what will be
  written.
- **A reflection** (`kinds/reflection.tsx`, `panels/reflection.tsx`). Each
  question is typed in place where a participant reads it, its box drawn
  under it and inert. The panel chooses one question or two, and its
  minutes. A question's limit is said only when it is near.

## A section's Due

One function sets it, `withSectionDue` in
`src/lib/courses/weekEditor/sectionsAndReadings.ts`, and the section's
panel and This week's both call it (through `SectionDue`, drawn by both).
It sets `due` on the section and the same due on each written answer in
it, as the Save writes it anyway.

- Nothing chosen: no choice is marked, and one quiet line says what the
  page works out now (`sectionWhen`: from the written answer in it, or
  before the session). Once chosen, there is no way back to none yet.
- Under a section holding a written answer, a line says that the answer
  takes the section's Due and that it is fixed once anybody has sent it.
- Once anybody has sent a written answer in the section (the page's counts,
  `sent`), the choice is replaced by its words and a lock: "It can’t change
  now: N people have sent this answer." The Save refuses the change anyway
  (`dueLockedChanges`, 409 with `EDIT_REFUSAL.dueAfterSent`).

## Minutes

A whole number from 0 to the model's most (`maxBlockMinutes`), or nothing.
Anything else typed (a word, a point, more than the most) is not taken: the
field keeps what it had and says why, so nothing typed is read as another
number. Nothing is no `minutes` key at all, never a null.

## A reading's link

A changed link on a reading is either the same reading at a new address
(its id kept, every tick, rating and note kept on it) or a different one (a
new id; the Save asks before it takes the old one out, and keeps its ticks,
no longer shown). The page sends which (`readings` in the Save's body) only
when staff chose it in the panel; the Save decides otherwise, at the Save.

- The panel offers the choice on any changed link of a stored reading. On a
  reading people had ticked when the page opened (the page's counts,
  `ticks`), the new link is held by the panel, not kept, until one is
  chosen: a Save meanwhile keeps the old link. On one nobody had ticked, the
  link is kept as typed and choosing is optional.
- Sent with no choice, the Save route counts, then, everybody with a row on
  that reading (a tick, a rating, a private note, a tick taken back, or a
  facilitator's note: `held.byId`, what the one question counts). Nobody: it
  keeps the reading as the same. Anybody: nothing is saved, and it answers
  409 with one sentence (`SAVE_WORDS.sayWhich`), each such reading with how
  many people (`sayWhich`, never who) and the total. The page shows the
  sentence; staff choose in that reading's panel and press Save again.
  So a tick made after the page opened, and a rating or a note with no tick,
  are never carried onto a different piece unasked.
- Typed back to the stored link, any choice is taken back.
- A link longer than a reading keeps is said under the field, never cut
  short.

## Minutes and questions on a reflection

Two to one takes the second question out, and nothing is asked on the
page: the Save asks first when anybody wrote there, and keeps what they
wrote. One to two brings back the second question as stored, its words and
its id, when the reflection as stored had one, and otherwise adds an empty
question with a new id; the first, and what people wrote to it, are
untouched.

## How it is held

- `tests/week-editor-sections-and-readings.test.mjs` draws each form inside
  the editor's own panel over the page's own store, with React's hooks
  drawn by hand, presses and types into it, and saves through the real Save
  route as the intake's lead and as an admin; it reads what is stored as
  the member's page reads it, and holds each kind's drawing to the member's
  card's words.
- `tests/week-editor-kind-fields.test.mjs` holds that every field of a kind
  with a form is accounted for: each formed kind's `FIELDS` against its type
  in the model, read with the compiler's parser; every file in `kinds/` a
  kind the list names or one listed as none; a kind has `FIELDS` exactly
  when its panel has a form. And it holds what the forms draw: each formed
  kind is drawn on the page and in the panel with nothing stood in but the
  words slot (one typeable line, since its editor brings a React of its own
  that the hand-drawn hooks cannot run), every
  control a person can use there is used, and each field said to be set on
  the page or in the panel must be changed by something drawn there, and a
  field said to be worked out or not settable yet by nothing. A switch is
  pressed, named by the label round it; a control that takes a value and
  that the guard has no way to use is reported, never skipped. A kind formed
  later sets its panel's `HAS_FORM` and exports its `FIELDS` in the same
  change, and the guard changes nothing.
- The Save route's tests (`tests/course-week-save.test.mjs`, section 6, and
  this step's suite, section 2b) hold the reading's question at the Save:
  asked for a tick made after the page opened and for a rating and a note
  with no tick, never asked with nobody on the reading, and staff's own
  choice taken each way, as the intake's lead and as an admin, with the
  callers it must refuse refused and nothing written.
