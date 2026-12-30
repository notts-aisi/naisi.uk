# The week editor: the Weeks tab as an outline

This part of the week editor (`docs/week-editor.md`) is the intake's Weeks
tab, where each week is opened in the editor from. Everything here is for an
admin and the intake's lead (the tab's own gate, `loadHubProgrammeRun`); a
facilitator, a reviewer, the lead of another course and a member are given
what they were given before. Nothing here is stored, nothing is written, and
nobody is emailed.

A programme on a combined form keeps its list of weeks (`WeeksList.tsx`)
exactly as it was. So does the list drawn above a week's own page on the tab.

## The head

`src/features/applications/weeks/outline/OutlineHead.tsx`: the tab's name,
the line about when a week opens on an intake (`WEEKS_LINE_PER_COURSE`,
unchanged), and the head's buttons:

- **Start from another term**, today's copy page (Copy weeks from the course,
  `copyWeeksPath`) until starting from another term has a page of its own;
- the week plan's own **Add a week** and **Add a break** (`PlanAdd`,
  unchanged), each only where the plan's route would take it now.

## Each week's row

`src/features/applications/weeks/outline/OutlineWeeks.tsx`, from
`loadOutline` (`src/lib/courses/weeksTab/outline.ts`), in the plan's order
with its breaks between:

- **The week**: its number, and its title, or "No title yet". The title is a
  link to the week's own page on the tab, as the list's row always was.
- **What is in it**: "4 sections · 1 hour 40 min", the minutes in the
  editor's rail's own words (`weekMinutesWords`: "so far" while a block that
  takes time has none, "No minutes yet" while none has any), or "Nothing in
  it" for a week with no page or no blocks. A week written the older way has
  no sections to count, and says nothing here.
- The week's first session, the day to have it ready by and its owner, as the
  list's row has them.
- **Who has it open**: "{name} is editing", with their initials, while
  somebody other than the reader holds a live hold on the week
  (`editLock/current`, `heldByAnother`). An expired hold, and the reader's
  own, say nothing. The name is the names rule's for the reader
  (`nameForViewer`).
- **For participants**: Ready, Draft or Empty (`weekReadiness`, the same as
  every list of weeks). Under it, "Open to participants" where the one
  function that decides it says so (`weekOpensTo(week, "participant", true)`:
  on an intake a week marked ready is open, with no date), and for a draft
  what it still lacks, by name: "2 things missing: minutes in section 1,
  minutes for a task in section 3". The list is `missingOf`'s
  (`src/lib/courses/weekEditor/missing.ts`), the same the editor's panel and
  its Ready press read: each thing carries its short words (`short`) beside
  its long ones, built in the same loop, so the outline and the editor name
  the same things in the same order.
- **For facilitators**, to an admin: "Plan loaded" or "No plan yet", whether
  the course's facilitator guide holds that week's session plan, read on the
  page behind the guide's own gates (`facilitatorGuideWriter`, then
  `facilitatorGuideReader` and `readGuideIndex`, titles only, nothing drawn
  of them). The guide is the course's, shared by every term of it, so the
  intake's lead is read nothing of it: their outline has no such column, and
  one line under the weeks says "The facilitators’ side belongs to the
  course for now, and an admin loads it."
- **Edit**, to the week editor (`editWeekPath`), or **Read it** while somebody
  else has the week open (the editor opens read only then). A week's review
  and notes, where an intake's pages open them, as on the list. The plan's
  Move up, Move down and Remove…, unchanged.

Under the weeks: a page left after the plan's last week, Match the plan to
the pages, the plan's own line, and where the weeks meet, as on the list.

## Reads

The tab's loader (`loadWeeksTab`) reads the weeks but keeps no blocks, so
`loadOutline` reads each week's document again beside its lock, in one
`getAll` of the plan's weeks (at most two documents a week), then the account
of each person holding a week, in one `getAll`. No query, so no index.

## What the outline does not draw yet

- Weeks grouped as taught weeks and project weeks, with their days: nothing
  stored says which weeks are project weeks.
- A line saying the order is fixed and a new week goes at the end once
  groups have gone out: on the site a run whose groups have gone out has a
  plan that cannot change at all (`WEEK_PLAN_READ_ONLY`), so no week can be
  added at the end either, and the plan's own line already says so.
- A handle to drag a week by, and its label: weeks move with Move up and Move
  down.
- When a week opens, by date: on an intake no date opens anything.
- The facilitators' side for each term: the guide is the course's for now.

## Held by

`tests/week-editor-outline.test.mjs`: each row from its stored week, over
the tree's own week fixtures; the short and long words of what a week lacks
from one loop; the open line exactly `weekOpensTo`'s answer; the page as the
intake's lead, an admin, the lead of another intake, the intake's reviewer
and a member; a week somebody else holds, an expired hold and the reader's
own; a combined form's tab unchanged. Two guards walk `src`: one place builds
a sentence about what a week lacks (`missing.ts`, with the two words files
that define them), and the outline's open line comes from `weekOpensTo`
alone, with no test of its own on a stored flag or a date.
