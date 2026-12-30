# The editor's course pages: Start here

A course's own pages for participants (Start here, and the Glossary) belong
to the term: they are stored on the course record of that term's intake, as
`startHere` and `glossary` (`src/lib/courses/guide/model.ts`). Start here is
changed on a page of its own in the editor, `/edit/<run>/pages/start-here`,
reached by **Edit** on the Course pages card of the intake's Weeks tab. The
Glossary is still loaded from Markdown on that card, by an admin.

## Who and which courses

- **Who.** An admin, or the lead of the intake that names the run while they
  stand (`intakeLedBy`); never a facilitator, a reviewer or the lead of
  another course, and not the lead of a programme on a combined form. The
  tree's layout and its page each ask the gate
  (`src/features/courses/weekEditor/coursePage/open.ts`); a view-as session
  is sent to the member's course page, somebody signed out to sign in,
  anybody else to My programmes.
- **Which courses.** Only a course an intake names. A course of a combined
  form keeps its Course documents card and today's Markdown loader, and an
  admin who opens its address is forwarded to its Weeks tab.

## The page

The frame every editor page that is not a week shares
(`src/features/courses/weekEditor/pageFrame/PageFrame.tsx`): the way back to
Weeks, the course and term over "Course pages" and the page's name, the
saved line, See it as, the page's menu and Save, with one quiet line under
Save saying a Save is live at once. Leaving with anything unsaved asks
"Leave without saving?" (by Weeks, or by the browser's Back, with the week
editor's own `useBackGuard`), and closing the tab gives the browser's own
warning.

Under it, Start here as a participant reads it, drawn with the member's
Start here's own classes: the course over "Start here", its opening and its
sections typed as ONE text editor where a heading starts each section, and
the credit line typed at the foot (one line, with bold, italic and links).
The title line is kept as stored and never offered: the member's page never
draws it. Where the member's page names who reads each person's
reflections, a quiet staff line is drawn beside the words, never in them.

- **The text editor** holds a week's words and one thing more, a heading of
  two levels (`src/features/courses/weekEditor/coursePageSchema.ts`). The
  toolbar is a week's with one more part last, Heading: Heading, Smaller
  heading, Plain words (levels 2 and 3, or a paragraph again). A heading
  made Plain words joins its words to the section above. A heading's words
  are plain: in a heading the toolbar offers no bold, italic or link, and
  any mark that reaches one (a key, words made a heading, a paste) is taken
  off in the same change, so nothing is shown that Save would drop. Nothing
  is turned into anything as it is typed: "## " stays words.
- **The converter** (`src/lib/courses/weekEditor/coursePageDoc.ts`):
  everything before the first heading is the opening; each heading and the
  words under it, a section; a heading's words are plain. A round trip of a
  stored Start here is the same page. Start here's own limits (sections, a
  heading's characters, the opening's, a section's, all of them) and a
  week's inside each part stop the words growing past them while they are
  typed, and say which.
- **Pasting from a document** goes through the week editor's own reading
  (`readPastedHtml`, `planPaste`). Each heading found becomes a Heading (the
  reading keeps no level, so it is never a Smaller heading); lists, tables
  and links are kept as a week's words keep them; one line says what was
  kept and left out, with Undo. With the cursor in a heading, the words that
  join the heading's line are made plain at the paste, and the line says
  "bold, italic and links in a heading" were left out.
- **See it as** opens the SAVED Start here as a participant sees it
  (`/see-as/<run>/participant/start-here`). With anything unsaved it opens
  nothing and says "Save first: See it as shows what is saved."
- **The menu** offers Copy as Markdown: the page as typed, by the guide's own
  writer, which the Markdown loader reads back.

## Save

`PUT /api/courses/runs/[runId]/guide/[doc]/save` (`start-here` or
`glossary`) stores the page whole, in place, live at once for everybody with
a place; no draft, no lock and no earlier version, as for the loader. The
page sends the mark it opened on (`guidePageMark`); a Save from a page that
changed since is refused and names who and when. The page is held to the
model's own check and stored as its sanitiser reads it, never as markup. A
view-as session and a missing session are refused first, then the gate,
then a course no intake names (for an admin too), all before the body or
the run is read. The intake's lead saves Start here; until the Glossary has
a form of its own in the editor, only an admin saves the Glossary, and the
lead is refused in its own words (`leadSavesPage` in
`src/lib/courses/guide/pageSave.ts`, the one place that lifts it). Nobody is
emailed.

Each Save writes `changedAt` and `changedByUid` inside the stored map
(`startHere.changedAt`, ...). Every reader of the page reads its named fields
alone (`readRunStartHere`, `runGuideFields`), so neither key reaches a page,
a copy or the Markdown; the Weeks tab's card and the Save's refusal read
them through `readGuideChange`. A load from Markdown replaces the map whole,
so the card then says "Written".

## The Course pages card

On an intake's Weeks tab, under its weeks (the tab's head, then the weeks,
then this card), for an admin and the intake's lead: "These belong to
{term}.", then For participants: Start here (its line, and Edit)
and the Glossary (its line; Load or Replace for an admin, "An admin loads
the Glossary for now." for the lead). For facilitators: the Handbook and
Printables, an admin's alone, as before. An admin keeps Start here's
Markdown loader, folded under "Load from Markdown". A combined form's Weeks
tab keeps its Course documents card unchanged.

## How it is held

- `tests/course-page-editor-words.test.mjs`: the converter and the schema,
  round trips of every Start here fixture, the limits, a paste.
- `tests/course-page-editor.test.mjs`: the Save, the page and the card as
  every reader.
- `tests/course-page-editor-writes-guard.test.mjs`: the page calls only its
  Save, keeps nothing in the browser, and asks before it is left.
- `tests/week-editor-words-guard.test.mjs`: the course page's editor writes
  no markup and takes its document only through its own converter.
