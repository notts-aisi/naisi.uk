# The course's own pages: Course details

A course keeps a few things that belong to the COURSE, not to a term of it:
its details, its public page, its rubric for written answers, its routes and
deadlines and its predictions. On an intake's Weeks tab they are the card
"The course’s own pages", under the Course pages card: "These belong to the
course, not to one term. A certificate already issued keeps its line." (each
certificate copies the line when it is issued,
`src/lib/courses/certificates/snapshot.ts`). Nothing keeps a version of them
yet, so a term that is over reads the current values too.

Of the five, Course details is changed in the editor today, on a page of its
own: `/edit/<run>/course/details`, reached by its **Edit** on the card. The
public page, the rubric, the routes and the predictions are changed where
they always were: an admin's **Edit** on each row leads to the older public
page editor and to the older course page's cards (its Settings tab), and the
lead reads "An admin changes this for now." and "Only an admin changes these
for now."

## Who: the course's own gate

`courseOwnPagesGate` (`src/lib/courses/courseOwnPages/gate.ts`) is the one
gate, keyed by the course, that the card, the page and its Save ask:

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
page's save sends the name, tagline, hours and line as it read them when it
was opened, and its kind and colour card sends the colour with the kind, so a
save there from a tab opened before a Save here puts the older values back.

`tests/course-details-editor.test.mjs` holds the gate as every reader, a
table that it admits exactly whom `programmeIsOver` does not call over on a
term neither cancelled nor archived, and a
guard that every page under `/edit/<run>/course/` awaits one of the openers
in `src/features/courses/weekEditor/courseDetails/open.ts` first and that
every route of the course's own pages is listed there and asks the gate
after the view-as guard and before its body. A route is found by its folder
(`OWN_PAGES_ROUTE_FOLDERS`: anything later put under
`src/app/api/courses/[courseId]/details/`), by importing anything of
`src/lib/courses/courseOwnPages/`, or by asking the gate.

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
