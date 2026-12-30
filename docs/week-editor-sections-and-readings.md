# The week editor: a section, This week, a reading and a reflection

The settings of four things on the week editor's page (see
[week-editor.md](week-editor.md) for the page itself). Each is changed on
the page and in the panel beside it, held by the page's store, and sent
only by Save. Nothing new is stored: every field set here is a field the
week's blocks already have.

## Where each field is set

Each kind's file exports `FIELDS` (`KindFields<TheBlock>` from
`kinds/types.tsx`), saying for every field of its block where it is set:
typed on the page, set in the panel, worked out, or not in this cut.

- **A section** (`kinds/section.tsx`, `panels/section.tsx`). Its title and
  its opening words are typed on the page. Its panel shows its minutes,
  added up from its blocks as the rail says them (nobody types a section's
  total; the server writes its time in words from them at Save), and when
  it is due. Its title is never checked against what is in it.
- **This week** (`panels/thisWeek.tsx`). It writes itself from the sections,
  so its panel's one choice is when each section is due, named by its
  number and title, then the week's minutes in all. Chosen from the rail's
  This week row or by the This week box on the page.
- **A reading** (`kinds/reading.tsx`, `panels/reading.tsx`). Drawn on the
  page as the member's card draws it for somebody with nothing ticked,
  inert. Every fact is set in the panel: its kind (seven, so the kit's
  menu), title, link (with Open it), who made it and when, minutes, the
  line before its title, the note under it (one line with marks), and for a
  notebook alone what it needs to run. Its time in words is the server's,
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
  before the session). Once chosen, there is no way back to none in this
  cut.
- Under a section holding a written answer, a line says that the answer
  takes the section's Due and that it is fixed once anybody has sent it.
- Once anybody has sent a written answer in the section (the page's counts,
  `sent`), the choice is replaced by its words and a lock: "It can’t change
  now: N people have sent this answer." The Save refuses the change anyway
  (`dueLockedChanges`, 409 with `EDIT_REFUSAL.dueAfterSent`).

## Minutes

A whole number from 0 to the model's most (`maxBlockMinutes`), typed as
digits alone (a larger number is held at the most), or nothing. Nothing is
no `minutes` key at all, never a null.

## A reading's link

The Save keeps a reading's id when its link changes only if it is told the
reading is the same at a new address (`readings` in the Save's body); told
it is a different one, the Save gives it a new id and asks before it takes
the old one out, keeping its ticks, no longer shown.

- On a reading nobody has ticked, the page says "same" without asking:
  nobody's ticks hang on it.
- Once people have ticked it (the page's counts, `ticks`), the panel asks
  "Is this the same reading at a new address?". The new link is held by the
  panel, not kept, until one is chosen: a Save meanwhile keeps the old link.
- Typed back to the stored link, any choice is taken back.

## Minutes and questions on a reflection

Two to one takes the second question out, and nothing is asked on the
page: the Save asks first when anybody wrote there, and keeps what they
wrote. One to two adds an empty question with a new id; the first, and what
people wrote to it, are untouched.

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
  when its panel has a form. A kind formed later sets its panel's
  `HAS_FORM` and exports its `FIELDS` in the same change, and the guard
  changes nothing.
