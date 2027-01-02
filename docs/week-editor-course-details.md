# The course's own pages: Course details

A course keeps a few things that belong to the COURSE, not to a term of it:
its details, its public page, its rubric for written answers, its routes and
deadlines and its predictions. On an intake's Weeks tab they are the card
"The course’s own pages", under the Course pages card: "These belong to the
course, not to one term. A certificate already issued keeps its line." (each
certificate copies the line when it is issued,
`src/lib/courses/certificates/snapshot.ts`). Nothing keeps a version of them
yet, so a term that is over reads the current values too.

Of the five, Course details and the public page are changed in the editor
today, each on a page of its own (`/edit/<run>/course/details`,
`/edit/<run>/course/public-page`), reached by its **Edit** on the card, for an
admin and the lead alike. The rubric, the routes and the predictions are
changed where they always were: an admin's **Edit** on each row leads to the
older course page's cards (its Settings tab), and the lead reads "Only an
admin changes these for now."

## Who: the course's own gate

`courseOwnPagesGate` (`src/lib/courses/courseOwnPages/gate.ts`) is the one
gate, keyed by the course, that the card, both pages and both Saves ask:

- an admin; or
- the lead of an intake of THIS course that is not over, while they stand as
  a lead. An intake is a programme of a per-course term; its run is of this
  course when the run's own record says so; it is over when
  `programmeIsOver` says (closed on its term, its run gone, being destroyed,
  archived, marked completed or cancelled, or past its last session), with
  the run read as that function needs it, or when its term is cancelled or
  archived (the term's stage as `termStageFor` names it: nothing closes a
  cancelled or archived term's intakes or marks their runs). Standing is the
  lead's bar, asked of the live session, and a run two programmes name is led
  through neither.

Never a facilitator, a reviewer, the lead of another course, or the lead of a
programme on a combined form, which is no intake.

## Who writes these fields today

Two surfaces, each with its own writers:

- THIS PAGE (`PUT /api/courses/[courseId]/details`): an admin, and the lead
  of an intake of the course that the gate above admits; the name an admin's
  only. A course of the older combined form, Autumn 2026's among them, is
  changed here too when an intake of a per-course term runs the same course.
- THE OLDER COURSE PAGE (`/admin/courses/<course>`), its writers unchanged:
  its client-direct save of the name, tagline, hours and line, under the
  `courses` update rule in `firestore.rules` (an admin, an `approveCourse`
  holder, the course's collaborators, and a `draftCourse` holder on their own
  course), and the admins' crest and kind and colour routes
  (`/api/courses/[courseId]/crest`, `/api/courses/[courseId]/kind-and-colour`).

So on the older page the name is not an admin's alone, and here the lead
sets the crest and the colour, which before were an admin's alone. The older
page's save sends only the fields its reader changed from what the page
loaded (`changedOnly` in `src/features/courses/courseMeta.ts`; nothing
changed, nothing written), and its kind and colour card sends only the one
its reader changed from what the card loaded or last saved, never from the
course as the page reads it again (the card keeps its place through a reload,
so a colour saved here since is not sent back from an untouched pick; the
route takes either alone, or both), so a save there
from a tab opened before a Save here keeps what was saved here, unless the
reader changed that same field. Held by `tests/course-older-page-saves-changes.test.mjs`.

`tests/course-details-editor.test.mjs` holds the gate as every reader, a
table that it admits exactly whom `programmeIsOver` does not call over on a
term neither cancelled nor archived, and a
guard that every page under `/edit/<run>/course/` awaits one of the openers
in `src/features/courses/weekEditor/courseDetails/open.ts` first
(`requireCourseOwnPageEditor` in each layout, `openCourseOwnPage` in each
page: one opening for every part) and that every route of the course's own
pages is listed there and asks the gate after the view-as guard and before
its body. A route is found by its folder (`OWN_PAGES_ROUTE_FOLDERS`: anything
later put under `src/app/api/courses/[courseId]/details/` or
`src/app/api/courses/[courseId]/public-page/`), by importing anything of
`src/lib/courses/courseOwnPages/`, or by asking the gate.

The opening sends anybody but an admin to My programmes on a run no intake
names, and on a run another intake names that they do not lead (the page
would be drawn as that intake's term, with its Weeks tab as the way back).

## The page

Drawn in the frame every editor page that is not a week shares
(`docs/week-editor-course-pages.md`), with its own crumb, "The course’s own
pages", and its own line under Save: "Saved changes can take a minute to
show on the public pages. A term’s own pitch or crest, and the public page’s
own headline, show instead of these where they are set." The public pages
keep their read of a course for at most a minute
(`src/lib/cache/askedForAMinute.ts`); an intake's own pitch replaces the
tagline on its card (`src/lib/applications/intakes/public.ts`), a programme's
own crest wins wherever a run or an intake is drawn
(`src/lib/crests/resolve.ts`), and the public page's own headline replaces the
tagline there. The top bar names and draws the course as stored, so a Save
shows there at once. No See it as and no menu.

Six fields the course document already has, and nothing else:

| Field | Stored as | Checked as |
| --- | --- | --- |
| Name | `title` | words, at most 120 characters, never empty; an admin's alone |
| Tagline | `tagline` | at most 200 characters |
| Hours a week | `estimatedWeeklyHours` | a whole number from 1 to 40, or none |
| Crest | `crest` | the crest route's own check (`readCrestChoice`) |
| Colour | `colour` | the colour check the kind and colour route reads (`readColourChoice`) |
| The line on certificates | `credit` | at most 80 characters |

The course's track, level, kind, day-before time and introduction stay with
the older course page. A run copies the course's name when it is made, and
renaming the course does not change that copy.

THE NAME IS AN ADMIN'S. An admin is given its field, with "Shown on the
course’s public pages. Each term keeps the name it was made with." (a run copies
the name when it is made, and so does an intake; the course's public page
reads the course's own); anybody else is shown the name with nothing to
focus, and "Only an admin changes the name." Under the line on
certificates: "Printed on every certificate of this course, after its weeks.
Certificates already sent keep the line they were sent with." (each sent
certificate keeps the line it was issued with,
`src/lib/courses/certificates/snapshot.ts`).

Every field is shut until the page's script has taken it over. What is typed
stays on the page until Save, as on every editor page.

## The Save

`PUT /api/courses/[courseId]/details` with `{ mark, title?, tagline,
estimatedWeeklyHours, crest, colour, credit }`, the mark being the
fingerprint of the six as the page opened on them (`detailsMark`,
`src/lib/courses/courseOwnPages/details.ts`, shared by the page and the
route). In this order:

1. a view-as session is refused, then a missing session (401);
2. the course's own gate (403 `Forbidden`), before the body or the course is
   read;
3. the body, held to the checks above (400, the check's own sentence);
4. the course: not there (404), being deleted (409, "This course is being
   deleted, so it can’t be changed.": the destroy confirms by the name);
5. a request from anybody who is not an admin, decided from the session,
   naming the course anything but its stored name (a blank or over-long name
   among them: the name's own checks in step 3 are an admin's alone): refused
   whole (403, "Only an admin changes the name."), none of the other five
   saved either. One with the stored name, or none, saves the other five;
6. details changed since the page opened them (409, the editor's own
   "Nothing was saved: … has changed since you opened it." sentence; the
   course keeps no record of who changed its details, so it names nobody),
   checked again inside the write;
7. the fields as the check read them, through the Admin SDK, with
   `updatedAt`. A Save that changes nothing writes nothing.

It answers `{ saved, mark }`. Nobody is emailed. The older course page's own
writers of the same fields (its client-direct save of the name, tagline,
hours and line, and the admins' crest and kind and colour routes) stay as
they are; no Firestore rule changes.

## The public page

`/edit/<run>/course/public-page`, behind the same gate and the same opening
as Course details. The older public page editor's form as built
(`src/features/courses/CoursePageEditor.tsx`), in the frame, with its own
crumb, "The course’s own pages", and its own line under Save: "Saved changes
can take a minute to show on the course’s public page." (the course's public
page keeps its read of the page for at most a minute). No See it as and no
menu.

WHAT IT HOLDS: every field of `coursePages/{courseId}` the older form holds
(`PUBLIC_PAGE_FIELDS`, `src/lib/courses/courseOwnPages/publicPage.ts`) but
four. The pitch (`pitchBlocks`, stored as HTML), the cover picture and its
description (`coverImageUrl`, `coverAlt`: an upload the storage rules give to
course authors) and the artwork's seed (`visualSeed`, beside the cover on that
form) stay with the older editor, and so does generating the weekly themes
from a template or a run (its route is the course authors'). The page says
so under the headline. An admin reads "The pitch and the cover picture are
changed in the older course page for now.", the last words a link there (in a
tab of its own); anybody else, who cannot open the older page, reads "An admin
changes the pitch and the cover picture for now.". The provenance of the
themes is never in the form, as before.

THE DATES ARE DAYS. Each step of How the term goes takes its date from the
kit's date field (`<Input type="date">`), stored as the same London day
(`dateKey`, `YYYY-MM-DD`) the public page has always drawn, in the house's
short date words. A step with no date has none (the key is absent, never
empty). A field left holding part of a day is refused before a request:
"Step {n}’s date isn’t a whole day. Choose a day, or clear it."

The form's words are the older editor's, but where they named a syntax (the
date's "YYYY-MM-DD, or blank" and its example date), or said what this page
does not do: the themes' "Generate them from the curriculum below, then
edit." and the empty line's "The public page hides the section entirely
until there is at least one." (the course's public page draws the section
with a line of its own when there is none) are left out.

WHAT THE COURSE'S PUBLIC PAGE DRAWS OF IT is unchanged. A course with an
intake a term shows is drawn as that intake's page, which draws the headline,
the format, the cards (who it is for, how it works, what you leave with, then
the sessions, the weekly hours, the membership line and how people are
chosen, each under the form's own name), the timeline's drawing and line,
the weekly themes (Week by week, a section of its own after the cards, with
no week linked, drawn only when the intake's own timeline has no weeks: the
timeline starts as a copy of the same themes, so where it has weeks it is the
page's one list of weeks), the invitation's words and the questions, and
neither the sample week nor the journey. How people are chosen is drawn once:
for an intake by invitation that invites from no other course it stands under
the label in the head, as before, and is no card there. An empty part is left
out, and so is a week whose title and blurb are only spaces. Every other course
is drawn the older way, which draws the headline, the format, the sessions,
the weekly hours, who it is for, how people are chosen, the membership line,
the weekly themes, the sample week, the journey and the questions, and not
how it works, what you leave with, the timeline's drawing and its line, or
the invitation. The essentials' hint, kept from the older form ("they come
from the admission round, or from the run"), is true of the older drawing,
which has the facts rail.

THE FORM SAYS WHICH PARTS THE INTAKE'S PAGE LEAVES OUT: "Not shown on the
page of a course in a term of its own." under Sample week and How the term
goes, after each one's own hint. Section 5 of
`tests/course-public-page-editor.test.mjs` holds which parts carry the line
to the intake's page as it draws each part (each field changed, for a course
people apply to and for each kind by invitation), and holds each of those
parts to the older drawing, which draws it: a part that starts or stops
being drawn there fails until its line follows. Section 6 holds the five
parts the intake's page draws from the form (their order, their names, an
empty one left out) and the Membership part's example words. The older
drawing itself is held byte for byte to a frozen render with every part
typed (`tests/course-public-page-older-drawing.test.mjs`).

### Its Save

`PUT /api/courses/[courseId]/public-page` with `{ mark, ...PUBLIC_PAGE_FIELDS }`
(always every field, never a patch of some), the mark being the fingerprint
of those fields as the page opened on them (`publicPageMark`). In this order:

1. a view-as session is refused, then a missing session (401);
2. the course's own gate (403 `Forbidden`), before the body or the course is
   read;
3. the body: every field and the mark, or 400; then every field held to the
   page's one check (below; 400, the check's own sentence);
4. the course: not there (404), being deleted (409, "This course is being
   deleted, so it can’t be changed.");
5. the fields changed since the page opened them, here or on the older page
   (409, "Nothing was saved: Public page has changed since you opened it.
   Open it again to see the change."), checked again inside the write with
   the course;
6. the fields as the check read them, through the Admin SDK, with `updatedAt`
   and `updatedByUid` as the older Save writes them: the page's own fields
   updated and the rest left as stored (the four above, and the themes'
   provenance, but that it is cleared when the themes go empty, as the older
   Save clears it); for a course with no page yet, the page made with them. A
   Save that changes nothing writes nothing.

It answers `{ saved, mark }`. Nobody is emailed.

### One check, two Saves

`readCoursePageSave` (`src/lib/firestore/coursePageSave.ts`) is the page's
one check, moved out of the older Save (`PUT /api/courses/[courseId]/page`)
with its answers unchanged, and both Saves call it: every field each holds,
in one order (the plain words, the timeline's drawing, the course it invites
from, the cover picture, the lists' caps, the journey's dates, the pitch's
parts, the sample week). The older Save asks whether its pitch can be drawn
itself and hands the answer in, so it is said in its place in that order.

The older Save has no mark and is left so (it leaves with the older editor):
a save there from a tab opened before a Save here puts the older values back.
A Save here over a change made there is refused by its mark, but a change to
the pitch, the cover or the seed alone leaves the mark as it was, since this
page never writes them.

`tests/course-public-page-editor.test.mjs` holds every refusal of a field
both Saves hold as the same sentence through each, the older Save's own four
as before and in the same order, the Save as every reader, the page as every
reader, and a guard: every route under `src/app/api` that names
`coursePages` is listed, both ways, and each that takes the page from a
person calls the one check before it writes (the third, the route that
generates the themes, writes only them and their provenance). A write through
a module under `src/lib` is not seen by it: today the course's destroy, which
deletes the page with the course.
