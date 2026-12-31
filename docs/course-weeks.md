# Course weeks: blocks and their Markdown

A week of a course run is an ordered list of blocks, stored on the week's
document as `CourseWeekDoc.blocks`. A week is written, loaded, copied and
pasted back as Markdown in the fellow guide's own shape. This file is the
contract between four things that must agree: the guide's export, what an
admin pastes into the run's week editor, what "Copy as Markdown" writes, and
the code that reads and writes it.

| Where | What it does |
| --- | --- |
| `src/lib/courses/weekBlocks/model.ts` | The blocks, the read side (`sanitizeWeekBlocks`) and the check (`weekBlocksProblems`) |
| `src/lib/courses/weekBlocks/prose.ts` | Text inside blocks: runs with bold, italic and links, as data |
| `src/lib/courses/weekBlocks/limits.ts` | Every cap, spread into `COURSE_FIELD_LIMITS` |
| `src/lib/courses/weekBlocks/markdownRead.ts` | Markdown to blocks |
| `src/lib/courses/weekBlocks/markdownWrite.ts` | Blocks to Markdown ("Copy as Markdown") |
| `src/lib/courses/weekBlocks/merge.ts` | Ids kept across a paste, and what points at what |
| `src/lib/courses/weekBlocks/paste.ts` | A paste, read whole: the one way from Markdown to blocks |
| `src/lib/courses/weekBlocks/found.ts` | "What we found" and "things to check" |
| `src/lib/courses/weekBlocks/reader.ts` | The one reader of a week's sources, answers and checklist, for both shapes |
| `src/lib/courses/weekBlocks/due.ts` | When work is due, for one group, from its own calendar |
| `src/lib/courses/weekBlocks/minutes.ts` | Minutes as numbers, and the time a block says in words |
| `src/lib/courses/weekBlocks/settle.ts` | What every save writes from minutes and a section's Due, and the one check of a sent answer's due |

## Two shapes of week

A week written before blocks existed has no `blocks` key at all. It reads
and draws exactly as it always has, from its guide, materials, exercises and
checklist. A week with `blocks` (a list, even an empty one) is a block week:
what its people read, tick and answer is in the blocks, and the old arrays
are not drawn for it. `isBlockWeek` is the one test.

Every server reader that asks what a week holds asks `reader.ts`, which
answers for both shapes. Every copy of a whole week (a template, a run's copy
forward, a group's copy, renumbering) carries the blocks through
`weekBlocksField`; a test walks the tree for a whole-week copy that does not.

## The round trip

What the writer writes, pasted back, is the same week with the same ids:
`readPastedWeek(weekToMarkdown(week))` gives back `week`, and copying what
was read writes the same text again. The format suite holds this for a
synthetic week with every kind of block in it. Two things make it hold:

- every id is written at the end of the line that opens its block or item,
  or on a line of its own just before a block that has no line of its own
  (plain text, a table);
- every character Markdown would read as markup is escaped, and two lists
  that meet change their marker (`-` then `*`, `1.` then `1)`) so they read
  back as two lists.

## Ids

Every block, and every thing a person answers or ticks inside one (a source,
a reflection prompt, a pack, a case, a fill-in box, an answer box, a
checklist item), has an id: letters, digits, `-` and `_`, at most 48, never
holding `__`. Ticks, answers and per-person records key on them, so they
survive every copy.

```
### Part 2: Two views (about 40 minutes) {#pt-k3j9x2ab4c}

1. **Read:** [A hopeful view](https://example.com/hopeful), Ada Example, 2025. 20 minutes. {#src-0m2kq81bza}

{#tx-b81kd03mxa}

A paragraph with no line of its own carries its id on the line before it.
```

When a week is pasted:

- an id the stored week has, on the same kind of thing, is kept, wherever the
  thing has moved to;
- an id the stored week does not have, an id on a different kind of thing,
  or the second use of one id, gets a fresh id, so a paste can never point
  one person's answers at somebody else's question;
- a line with no id gets a fresh one;
- whatever the stored week has that the paste does not is listed, and the
  loader counts the answers on it. When any would go it says how many and
  saves only once that is confirmed.

## Ready and Published

`published` means the week's people can open it. `ready` means the
programme's lead has marked the week ready: week 1 opens to everyone who holds
a place once it is ready, before groups go out. Ready counts only on a
published week (`normalizeCourseWeek` reads `ready` as false otherwise), so
taking a week down takes its Ready with it. Marking a week ready publishes it
in the same write (Zach, 26 October 2026), so the lead needs nobody else to
open a week they have finished; a week with nothing in it cannot be marked.
"Not ready" takes back the mark alone and leaves Published as it is. A copy of a week never carries
Ready, as it never carries `pitching`: each run's lead marks their own. No
browser write may change it.

## When work is due

A block names only its rule: before the session, the day before it, or at
it (`When`). The moment is each group's, from the group's own calendar
(`dueMoment`). "The day before" is read by the course's setting
(`CourseDoc.dayBeforeDueTime`, in the course's details): a London time on the
day before, such as 12:00, or none, for by the end of that day. When the
group's session is cancelled, the work is due by the same rule before the
group's next session. Work first sent after the moment, but before the
session, shows as "After its deadline" to the group's facilitators, the lead
and admins, and to nobody else.

Nothing closes a week at its session, or at a send: it takes work until
the programme closes (14 days after the run's last session, unless the run
says otherwise), and what is added or changed after the session shows as late
to its readers, with how late. "Late" is from the session; an answer first
sent after its own due moment but before the session is "After its deadline",
to its readers alone. The week page says until when under the title. See "The
week stays open" in `docs/courses-ops.md` and `src/lib/courses/weekWork/`.

The loader says when the Markdown's words ("by noon the day before") and the
course's setting disagree. The site goes by the setting.

## The Markdown, section by section

The examples here are made up. Headings are matched on their words, in any
case; an id may follow any heading.

### Title

```
# Week 3: How sure are you?
```

The number must be the week being loaded; the loader refuses another week's
Markdown.

### This week

```
## This week

| Do this | Time | When |
| --- | --- | --- |
| Parts 1 to 3 below: two readings, then your pack | About 55 to 70 minutes | Before session 3 |
| Part 4: your forecast, the week's written answer (200 to 300 words) | About 30 minutes | To your facilitator by the end of the day before session 3 |
| Your case study: a 3-minute talk | About 30 minutes | At session 3 |
| Case study and written question | None this week | You'll draw your first case at the end of session 1 |
| Hands-on route (optional, for coders) | An hour or more | Any time; not counted in the total |
| **In all** | **About 2 hours** |  |
```

- A row's "When" reads as one of the three rules: "day before" is the day
  before; "at session" or "in the session" is at it; "before" or "bring it"
  is before. The guide's own words are kept as written.
- "None this week" is a row with nothing to do. "Not counted" makes a row
  optional: outside In all, never counted.
- What a task covers is worked out from its words once the ids are settled:
  "Part 4", "Parts 1 to 3", "Parts 1 and 2", "the three parts below" (every
  part), "your case study", "the written answer", a talk or pitch a part
  prepares, and "Get ready" or "Before you come" (In the session). A part's
  sources, reflection stops and checklist items are covered through their
  part. A task that names nothing it covers is listed to check.

A week with sections and no This week table is drawn in sections. Its This
week is not stored and not written into the Markdown: its rows (each
section, and a case study at the top of the week), what each needs, when
each is due and the week's time are worked out from its sections by one
function, `src/lib/courses/weekBlocks/thisWeekRows.ts`, which every page,
email, reminder and staff count asks. A section holding a written answer is
due by the earliest of its answers' own rules, a section or case study
holding a talk at the session, and every other section before it. The
week's time is the sections' minutes added up when every counted section
carries them, otherwise the time in Before the session's heading. The paste
report says This week is worked out from the sections, and how many.

### Why this week, and After this week you can

```
## Why this week

A first look at the questions the course asks.

After this week you can:

- Find a base rate for a question.
- Say how confident you are, as a number.
```

The outcomes may also be a heading of their own (`### After this week you
can`). The public course pages show Why this week and the outcomes.

### Content note

Added on the site, not in the guide's export. Its body, then its support
links as a list:

```
## Content note

If anything this week weighs on you, talk to your facilitator, or to one of these.

- [A listening line](https://example.org/listen): Open overnight
- [Write to the society](mailto:someone@example.com)
```

### Before the session, and the parts

```
## Before the session (about 70 minutes, plus your forecast)

Everyone does parts 1 and 2.

### Part 1: Start with a base rate (about 20 minutes)

Most questions have happened before, in some form.

1. **Read:** ["A field guide to base rates"](https://example.com/base-rates), Ada Example, 2024. 15 minutes.
2. **Read:** section 2, "Counting", of ["The handbook"](https://example.org/handbook), Example Press, 2023. 5 minutes. Only the first table.
3. **Notebook:** ["Score your own forecasts"](https://example.com/notebook), Example Lab. About 10 minutes. Runs on a free notebook service.

**Reflect**

- Pick a question you care about. What is its base rate?
- What makes your case different?
```

- A part's brackets hold its time, or for the written answer's part its word
  range ("250 to 350 words", or one end alone: "at least 250 words", "up to
  350 words").
- A source line opens with its kind in bold: Read, Watch, Listen, Watch or
  listen, Watch or read, Explore, Notebook. Words before the link are its
  lead. After the link: who, and when, then the time, then a note. A
  notebook's "Runs on ..." or "Needs ..." sentence is what it needs to run.
  Only a notebook has one: on any other kind such a sentence is part of the
  note, where it stays, and a copy of the week writes what a notebook needs
  for a notebook alone, so a week copied out and pasted back is the same week.
  Every source is a link, an `https://` one; a source with no link of
  its own carries its links in its note.
- Reflect, then one or two prompts as a list, is one reflection stop.
  Another Reflect starts another stop.
- Paragraphs between the blocks of a part stay where they are, as text.

### Choose one: packs from a table

```
Read the pack you chose or were given at the end of session 2. Read it against these:

- **Base rate:** what has happened before?
- **Change:** what is different now?

| Pack | Read | Time |
| --- | --- | --- |
| Elections | Example Press, ["Polls and their errors"](https://example.com/polls) (2023), and Example Radio, ["A podcast"](https://example.org/swing) (2022) | 25 minutes |
| Markets | Example Journal, ["Prices as forecasts"](https://example.com/prices) (2021) | About 30 minutes |
```

- Each row is one pack: its name, what to read as written (as many links as
  it has) and one time. A pack is ticked as one. An extra column after the
  name ("In one line") is the pack's note.
- A list straight before the table is the questions to read every pack
  against.
- Who settles which pack a person has: "Choose one" or "pick one" with
  no word of choosing earlier or being given is each person's pick on the
  site; anything else ("the one you chose at session 2", "you'll be given")
  is a facilitator's draw, typed into the group page.
- Copied out, a Choose one opens with a line saying so: `**Choose one** ·
  given out by your facilitator` or `· picked by each person`.

### Choose one: options in a list

```
2. **Read:** one short guide that fits you, 10 to 15 minutes:
   - [Forecasting at work](https://example.com/work), if you like numbers
   - [Forecasting in public](https://example.org/public), if you like writing
```

A source line ending in a colon, with linked options under it, is a Choose
one picked by each person. Each option is a pack.

### Tables

A table inside a part, other than a table of packs or cases, is a Table
block. A table inside a section's text stays in that text.

### The written answer

The guide's shape: the part's heading names the week's written answer (or
written piece), and its brackets the word range.

```
### Part 4: Your forecast, the week's written answer (200 to 300 words)

**Will your pack's question come true by next year?**

1. Give a number.
2. Give three reasons, from your pack.

A strong answer names its base rate and says what would change it.

Send it to your facilitator by the end of the day before your session.
```

- The paragraphs after the heading, up to the question, stay the part's
  framing; the question runs to the guidance, which starts "A strong answer"
  (or "A strong memo", "A strong plan"). The send line is left out: the site
  says when and to whom, from the due rule and the group.
- With no word range, the question's last numbered list of bold headings is
  the answer's boxes, sent together (a one-page plan):
  `1. **What I bring:** your subject, skills, and anything you've made.`
- Copied out, it opens with its own line:
  `**Written answer** · 200 to 300 words · due by the end of the day before the session`.
- A word range has a fewest and a most, either of which may be left out:
  `200 to 300 words` (both), `at least 200 words` (the fewest alone), `up to
  300 words` (the most alone). Copy as Markdown writes whichever the answer
  has, and the paste reads all three back, on the answer's own line and in
  the part's brackets. A range stored with both ends copies out and pastes
  back as it always did. One end alone is read as a part's time (and so as
  the range of an answer written the guide's way) only when it is the whole
  of that time, or when what stands on the other side of its comma,
  semicolon or middle dot is itself a time (`(at least 200 words, about 30
  minutes)`); a line that names one end in a sentence ("Write at least 200
  words on the question below:", "At least 200 words, about why the plan
  could fail") stays the part's words. The answer's own line reads one end
  wherever it sits.
- Only a course that takes its own applications (an intake of a per-course
  term names its run) holds one end alone, or a task's fewest. On every
  other course the paste's check lists either as a problem, and the paste
  (a run's week and a group's own copy), the in-place panel, the week
  editor's Save and a restore refuse it ("A word range is two whole
  numbers, at least and at most, or none."; "only a course that takes its
  own applications holds a short answer's fewest words, so leave them out
  here."), because nothing there would hold it (`combinedCourseWordProblems`,
  asked through `courseWordProblems`). A copy of whole weeks onto such a
  run (another run's weeks, a template replacing or filling them) refuses a
  week that carries either, naming the week and the part ("Part 4's written
  answer of week 3: ...", `copiedWeeksWordRefusal`); nothing is dropped.
- WHAT A RANGE DOES depends on the course (`src/lib/courses/weekBlocks/wordRule.ts`,
  and `wordRuleOfRun` for which rule a run takes). On a course an intake of a
  per-course term names, the page says the range on the answer itself ("200
  to 300 words"), so a part's time leaves out a range written there ("200 to
  300 words, about 30 minutes" reads "About 30 minutes"; nothing stored is
  rewritten); under the fewest the count says so ("120 of at least 200
  words") and the answer can't be sent; over the most the count turns amber
  in words ("340 words, aim for 300 or fewer") and it can still be sent;
  typing always saves. An answer sent and not changed since keeps the rule
  it was sent against: if the fewest rises later its count reads alone,
  Send and the week's old Submit refuse nothing about it, and nothing lists
  it as left to do; a change to it is a new send, held to the fewest as it
  is now, and what was sent stands until it goes. Send and the old Submit
  count the words where the answer asks for them now, as the page does,
  never a count kept from the shape it had before staff changed its boxes
  (`wordsWhereAsked`). A page whose read of the
  course's rule failed ("unread" in the payload) blocks nothing and shows no
  refusal; each route reads the rule for itself when it is pressed. On
  every other course (a combined form's), exactly
  the rule there always was: over the most an answer can't be sent, a week
  can't be submitted and a sent answer's change isn't saved; under the
  fewest nothing is refused; no range line, and the count reads "241 words ·
  250 to 350". On an intake's course a reflection box shows its count too
  ("12 words"), never stored and never stopping anything.

What each person writes in it, who reads it and "Late" are
`src/lib/courses/writtenAnswers/`: `access.ts` is the one gate and `model.ts`
the stored fields. It is sent by submitting the week, which also locks it,
and its readers read its words only once the week is submitted or locked
(`workIsReadable`, `src/lib/courses/weekWork/model.ts`). Feedback on it is a
signed comment (`src/lib/courses/feedback/`, "Feedback" in
`docs/courses-ops.md`); the course's rubric (`src/lib/courses/rubric.ts`)
is guidance for writing, and no level of it goes back to the person. Admins
and the programme's lead may also rate it for the team, from 1 to 10 with a
comment the person never sees (`src/lib/courses/workRatings/`, "Ratings for
the team" in `docs/courses-ops.md`). The answer keeps the block's id, so a
paste that keeps the id keeps everybody's answers to it.

### Fill-in boxes, a checklist and a talk

- Fill-in boxes: the guide's code block template, numbered headings and
  labelled blanks, read as headings and boxes; copied out as
  `**Fill in: My plan**` and a numbered list, each box with its id. On the
  week page each box saves as the person types, as a row of their own
  (`courseExerciseResponses`, kind `fillIn`, keyed on the box's id), read by
  the people the line under the boxes names; a part with boxes is done when
  every box holds something.
- A checklist: in a part with nothing to read or answer, its bullets are
  steps to tick; copied out as `**Checklist**` and `- [ ]` items. Each step
  is ticked as a week's checklist item always has been (the person's own
  progress row of the checklist kind, keyed on the step's id).
- A talk inside a part: a part titled for a pitch or talk ("Your 2-minute
  pitch") is a talk to get ready for, its "Prepare ..." paragraph and list
  how to prepare; copied out as `**Talk:** a 2-minute pitch · picked by each
  person`.

### A task and a link box

Both sit only inside a part (every page calls a part a section). Neither has
a line in the guide's export: each is written with its id mark, which is how
it is told from a guide's own sentence that starts with a bold "Task:". A new
one takes any id (`{#tk-1}`); the paste gives it a fresh one.

```
**Task:** Name a pattern {#tk-k3j9x2ab4c}

**Settings:** a link and a short answer of up to 80 words · Google Drive or Docs only · 25 minutes

**Label on the link box:** Link to your notes

**Question for the short answer:** What did you name it, and why?

1. Open the explorer and pick one pattern.
2. Give it a name, and say how sure you are.

**Link box:** Somewhere a check went wrong {#lb-k3j9x2ab4c}

**Settings:** any site · 5 minutes

From the news or a film. Leave a link to it here.
```

- What finishes a task is one of four: `a tick`, `a link`, `a short answer`,
  `a link and a short answer`, with the words its answer takes after `of`
  (each at most 300): `of up to 80 words` (its most), `of 50 to 80 words`
  (its fewest and its most), `of at least 50 words` (its fewest), or nothing
  for neither. On an intake's course Finish waits for the fewest and over
  the most is a suggestion, and the range stays in view beside the count
  while the person types ("50 to 80 words", one end where only one is set);
  on every other course Finish is refused over the most, as always, and a
  fewest cannot be set.
  Then `Google Drive or Docs only` when only those two sites are
  taken (`any site` otherwise, on a link box), and its minutes.
- What follows a task's settings, up to the next block, is what to do.
  What follows a link box's is the one line under its label. Only a block's
  own opening line ends it (an id on a line of its own, another Task or Link
  box line, or a bold label such as `**Reflect**`), so a plain paragraph of
  the task's that starts "Fill in" or "Talk" stays in the task.
- On the week page a person's task is a row of their own
  (`courseExerciseResponses`, kind `task`, keyed on the task's id): its link
  and short answer save as they type, and "Finish the task" finishes it,
  whatever it asks for. A link box is a row of kind `linkBox`, done while it
  holds a link. A link is one https address, at most 500 characters, and on
  Google Drive or Docs alone where the block says so, by the check an
  application's link questions use. No staff page reads either yet.
- Once what finishes a task changes after somebody saved, a save keeps only
  the parts the task asks for now: a part it no longer asks for is neither
  refused nor stored, and what was saved for it stays as it was.
- A section's time on the page is its blocks' minutes added up only when
  every block of it that takes time carries a number, or the section was
  written with no time; otherwise the time it was written with. This week's
  list, the phone's section button and the programme page's card say it short
  ("25 min", "1 hour", `sectionTimeWords`): the sum, or the written time where
  that is one simple time of a whole number of minutes with nothing beside it
  ("About 25 minutes"); any other written time ("20 to 30 minutes", "200 to
  300 words, about 30 minutes", "A full day") as written. The section's head
  on a laptop keeps the time in words. See "Minutes, a section's Due, and what
  a section holds" below.

### Minutes, a section's Due, and what a section holds

Minutes. Every block that takes a person time may carry its minutes, a
whole number from 0 to 600: a source, a reflection, each pack of a Choose
one (the block counts as its longest pack), a written answer, a talk, fill-in
boxes, a checklist, a task, a link box and In the session. `blockMinutes` is
the one reader, for every kind. A section's minutes are never typed or
stored: they are its blocks' added up (`minutesOf`), and every reader that
asks for the number gets the sum. At a save, a source's or a pack's time in
words follows its own minutes ("About 20 minutes", keeping the author's words
where they already say that number). A section's time in words follows its
blocks' sum once every block of it that takes time carries minutes, and only
where the save changed what the section adds up to: a block's or a pack's
minutes set, changed or taken off; a block that takes time put in or taken
out, with minutes or without (taking out its last block with none counts),
a move in or out included; a pack put in or taken out; the section's Due set,
changed or taken off. Words, links, order and blocks that take no time are
no such change, so a section nobody set a number in keeps its words,
whatever its blocks carry. And only where its time is one simple time ("About
30 minutes", "20 to 30 minutes", perhaps beside a word range, which stays:
"200 to 300 words, about 45 minutes"); any other words ("30 minutes reading,
15 minutes writing", "An hour or more") are left exactly as written. Before
the session's time follows the same rule for the sections it adds up (those
not due at the session): a change in a section due at the session never
touches it. The paste's check says every time in words it writes.

In the Markdown a block's minutes are a mark, never words: "{20 min}" (a
whole number of minutes and "min", in braces), at the end of the line that
opens the block, beside its id and in either order with it, and only on a
block that has them. A task's and a link box's stay on their Settings line.

```
**Reflect** {10 min} {#rs-k3j9x2ab4c}

1. **Read:** [A hopeful view](https://example.com/hopeful), Ada Example, 2025. About 20 minutes. {20 min} {#src-0m2kq81bza}

| Pathway | Read | Time |
| --- | --- | --- |
| Markets {15 min} {#pk-k3j9x2ab4c} | [A short guide](https://example.com/guide) | 15 minutes |

## In the session {10 min} {#is-k3j9x2ab4c}
```

A time in words ("20 minutes", "· 10 minutes") is never read as minutes, so a
week stored before minutes existed gains none from being copied and pasted
back. Braces in a week's words are words, as they always were ("$x^{2}$",
"one of {A, B}"). Only braces plainly meant as a mark and not one stop the
save: at the end of a line, one that opens with "#" and is not an id, or one
shaped like a time ("{25}", "{25 mins}", "{min 25}"), or a second id or time;
and a mark's shape ("{#…", "{25 min") anywhere but at the end of a line. So a
slip never makes a new id or leaves braces on a member's page. A time mark on
a line that takes none (a section's heading, a prompt, Go further) is a
problem too. To write such braces as words, escape them ("\{"); "Copy as
Markdown" escapes every brace of a week's words a mark could be read from.

A section's Due. A section may be due before the session, by the end of the
day before (by the course's time, when it has one) or at the session, set
once on the section. A written answer in it takes the section's: the server
writes the answer's own due to match at every save, so the answer's card,
"late", the reading view and the reminders read the section's. A section
with no Due is due as it always was, worked out from what it holds. Copied
out, the Due is one line straight under the section's heading, and the
written answer in it says no due of its own:

```
### Part 2: Your forecast (about 45 minutes) {#pt-k3j9x2ab4c}

**Due:** by the end of the day before the session

**Written answer** · 200 to 300 words {30 min} {#wa-k3j9x2ab4c}
```

The "Due:" line is read only when its words are exactly one of those
phrases ("before the session", "by the end of the day before the session",
"by noon the day before the session" or another time of day, "at the
session"); any other words keep the whole line as words, and the check says
so. A due on an answer's own line that differs from its section's gives way,
and the check says that too. Once anybody has sent a written answer, the rule
it is due by stays as it is, whether the answer's own or its section's sets
it: every route that writes a week's blocks asks one check
(`dueLockedChanges`) and refuses a save that would change it: the paste of a
run's week and of a group's own copy (counting the group's own people), the
in-place edit, a restore and the week editor's Save. "Read it" says so before
the press.
`tests/week-blocks-due-lock-guard.test.mjs` walks the tree for every writer of
a week's document and fails one that neither asks nor is listed with why it
need not (a copy into an empty week, a move with the blocks unchanged).

What a section holds. A section may hold text of its own, sources,
reflections, a Choose one, a table, a written answer, a talk, fill-in boxes,
a checklist, a task, a link box, In the session and Go further
(`PART_CHILD_TYPES`), and nothing else: no section inside a section, This
week, Why this week, Before the session, outcomes, content note, case study
with its cases, hands-on route or section of routes. In the session and Go
further sit in a section or at the top of a week, and ask nothing either way;
In the session's minutes count toward the section that holds it, its
person's own pair is drawn under it wherever it sits, and Go further's
sources are never counted or public. Inside a section each opens with a bold
line carrying its id, since a heading would end the section:

```
**In the session** {5 min} {#is-k3j9x2ab4c}

You'll try the tool in pairs.

**Before you come.** Bring a laptop.

**Go further (optional)** {#gf-k3j9x2ab4c}

- **Read:** [A longer view](https://example.org/longer), Example Press. The whole story.
```

In the session's words run to the next block's own line, a heading, or a list
of readings whose every line carries its id mark (the section's own, as "Copy
as Markdown" writes them). A list of readings with no id marks under it is In
the session's own words, and the check says so: nothing written under In the
session becomes one of the section's readings, counted and public, by where
it sits. A reading of the section goes before that line, or carries its id
mark. Go further takes its introduction and ends with its own list of
sources, each opening with its kind in bold ("**Read:**"), so a reading of
the section written after it stays the section's, counted and public, exactly
as it would be with no Go further line.

### Your case study

```
## Your case study

You'll get a case from your pack at the end of session 2.

| Pack | Case | What happened | Start here |
| --- | --- | --- | --- |
| Elections | The surprise result, 2016 | Most polls pointed the other way. | [A summary](https://example.com/surprise) (2 min) |
| Elections | The close call, 2019 | A forecast within a point. The sources quote abusive posts: talk to your facilitator before you take this one. | [Report](https://example.com/close) |

If a case weighs on you, swap it.
```

- An optional first column groups the cases ("Pathway", "Pack"); a group
  with a pack's name points at that pack. Groups may instead be headings
  over tables of their own.
- A content note on one case is written into "What happened": a sentence
  telling the person to talk to their facilitator before taking it, or
  "Content note: ...". It is kept apart from what happened, and that case
  stays out of the draw.
- The talk is named in This week ("a 3-minute talk") or in a "Prepare ..."
  paragraph, which starts how to prepare. Copied out, the case study opens
  with `**Talk:** a 3-minute talk · given out by your facilitator`.

### In the session

```
## In the session

You'll compare forecasts in pairs, then as a group.

**Before you come (about 5 minutes).** Bring your number on a slip of paper.
```

The paragraph that starts "Before you come" and what follows it are what to
do before the session, kept as written. In the session may also sit inside a
section: see "Minutes, a section's Due, and what a section holds".

Whether people work in pairs, and whether each pair needs a laptop, are two
switches on In the session, set in the week editor's panel ("People work in
pairs this week", "Bring a laptop") and stored as `pairs` and `laptop`, each
`true` or `false` or absent. A block with either switch is decided by its
switches alone (a missing one is off), never by its words. A block with
neither, as every week stored before the switches, is decided by its words
as before: the week asks for pairs when "Before you come" says people are
paired ("Your facilitators pair you up"), and asks who is bringing a laptop
when the same words name one. One function reads both (`sessionSwitches`,
which `pairsAskOf` in `src/lib/courses/pairs/model.ts` asks of each In the
session in page order). The group's facilitators pair people on the pairs
page, and each person's week page shows their own pair under these words. In
the Markdown the switches are marks on In the session's own line, beside its
minutes and its id and in any order with them, written only for a switch the
block stores: `## In the session {in pairs} {laptops} {10 min}
{#is-k3j9x2ab4c}` (or `{not in pairs}`, `{no laptops}`; in a section, on the
`**In the session**` line). So a week nobody has switched copies out and
reads back exactly as before. A line that marks one switch alone stores both,
the other where the block's words put it, as the panel's first press does
(`withSwitchesSet`): `{laptops}` added to a week whose words pair people
keeps it in pairs. On any other line those braces are words. On In the
session's line, braces plainly meant as a switch and not one (`{pairs}`,
`{In pairs}`, `{laptop}`) or a switch said twice stop the paste; any other
braces there leave the line a heading of words, as they always did.
See `docs/courses-ops.md`, "Pairs for a session in pairs".

### Go further, and the hands-on route

```
## Go further (optional)

Extra reading for anyone who wants more.

- **Read:** ["A summary"](https://example.com/super), Example Reviews, 2020. 10 minutes. The classic, in short.
- **Watch or read:** the same story told twice, in [a video](https://example.org/video) or [an essay](https://example.com/essay).

## Hands-on route (optional, for coders)

Score a forecast in code.
```

- Go further's items are its last list; it is never on the path and never
  counted. It may also sit inside a section (see "Minutes, a section's Due,
  and what a section holds").
- The hands-on route keeps everything under its heading as written: lists,
  links and code blocks, every character. It is outside This week's total.

### Any other section

A section with a heading of its own ("Where to go next") is kept as text:
paragraphs, lists and tables, as written.

### A section of routes

A section holding a table whose first column is Route (Technical AI
Safety's week 6, "Where to go next") is a section of routes
(`isRoutesSection` in `src/lib/courses/routes/model.ts`). It is read and
copied as any other section, so the round trip is the same. On the week
page, once the run's course has its routes and deadlines as a record
(`CourseDoc.routes`, set by an admin in the course's details: see
`docs/courses-ops.md`, "Routes and deadlines"), the section shows that list
in place of what the guide wrote under its heading, each route past its
deadline saying so. Until then it shows the guide's tables as written.

The record is written in the same shape, read by its own reader
(`src/lib/courses/routes/markdown.ts`) with the week's text reading:

```
Checked on 25 October 2026. Dates change, so check each route's own page.

**Part-time, alongside a degree**

| Route | What it is | Who it suits | Deadline | Next round |
| --- | --- | --- | --- | --- |
| [A sprint](https://example.com/sprint) | Five weeks, remote. | Anyone who codes | 1 November 2026 | Monthly |
| [A workshop](https://example.org/workshop) | Online, any time. | | Rolling | |

**Funding:** words after the last table are kept as written.
```

- The first line is the day they were checked. A table's first column is
  Route, its name as one https link; What it is follows; Who it suits,
  Deadline (a day, or Rolling, or empty) and Next round are written where a
  table's routes use them.
- Between two tables there is only the next group's heading, in bold.

## Text inside blocks

Bold, italics, links, bullet and numbered lists, tables and code blocks are
kept as data, never as markup, and drawn as elements and text. A link is
`https://` or `mailto:`; any other link is kept as words and said. Pictures
and HTML are left out and said. Nothing is cut short: a field longer than its
cap is named, with the cap, and the week is not saved until it fits.

## What the loader says

After "Read it" the loader shows:

- **What we found**: one row per section in the board's order, each found,
  missing, or to check, with a short count ("1 source, 1 reflection stop").
- **Things to check**, in the board's words, none of which stops a save: no
  In the session section; a week Why this week calls heavy with no content
  note; lines that call the written answer "the week's one exercise" or point
  to "the Start here tab"; links a link checker cannot read (they work in a
  browser); a This week task that names nothing it covers; packs with one
  time each where each holds several sources; anything left out.
- **Who chooses?**: each Choose one and each case study with cases, given out
  by the facilitator or picked by each person, and one line naming the rule
  that decided it (the block's own line, the words before a table, a list,
  the case study's heading). The author can change it before saving: a
  Choose one table either way; Cases only to given out, since no page lets a
  member pick a case; a list never, since copying a week out writes no words
  for one. A talk with no cases has no row. The change is sent with Read it
  and again with Save as an override by the block's place among the week's
  Choose ones and Cases blocks (`src/lib/courses/weekBlocks/whoChooses.ts`),
  applied to the paste as it is read, behind the paste's own gate. Nothing
  new is stored: the week copies out with "given out by your facilitator" or
  "picked by each person", so pasting it back keeps the choice, and a fresh
  paste of the guide's own words goes back to what they say. Where the
  change reaches a Choose one people already hold a pack in, the check
  counts them: picked to given keeps every pick and stops people changing
  theirs; given to picked makes what was given each person's own pick,
  which they can change until their session for the week starts. On the
  programme's own week the count is of everybody on the programme, and the
  check says it can be a little high.
- **Who has picked never stops a change.** A Choose one turned from picked
  to given out always saves, whether the check's switch or the pasted words
  make the change: everybody who picked keeps their pick as the pack they
  are given, somebody who facilitates a group included, and the check's
  count includes them. Given out, the pathways and cases page shows that
  pack to the group's other facilitators, as the privacy policy says from
  version 21 ("If you facilitate your own group."). A save reads who holds
  a pack only to answer a refused save with the check.
- **The comparison and the history** name a change of who chooses on a
  Choose one or Cases block: "Who chooses changed."
- **What stops a save**: another week's Markdown, a source with no https
  link, a Reflect with no prompt or more than two, a field over its cap, an
  id used twice, and the rest of the check, each in a sentence that says what
  to change.

## What never goes in a week

Anyone who can open a week can read every block in it. Facilitator material
(session plans, facilitator guides, answer keys, printables) is never
written into a week's blocks or its Markdown: it is the course's facilitator
guide (`docs/course-facilitator-guide.md`), and the loader refuses a paste
whose title or headings say it is facilitator material. Start here and the
Glossary are pages of their own, not blocks.

## Start here and the Glossary

A programme's Start here and its Glossary are the two pages of the fellow
guide that are not weeks. Each is a document of its own, read from the
guide's Markdown with the same reading of text as a week (runs, links,
lists, tables, code), with caps of its own, and loaded by an admin from the
run's editor as a week is (paste, Read it, what we found, things to check,
Save, Copy as Markdown).

| Where | What it does |
| --- | --- |
| `src/lib/courses/guide/model.ts` | The two documents, the read side, the check, and `runGuideFields`, the one copy of them |
| `src/lib/courses/guide/limits.ts` | Their caps, each sized from the real guides with room |
| `src/lib/courses/guide/markdown.ts` | Markdown to each document and back, what was found and what to check |

Both are stored on the run's own document (`startHere`, `glossary`), beside
its weeks, and only the server writes them. Every copy of a run's
curriculum carries them through `runGuideFields`: a copy forward (each kept
where the target has its own, unless it overwrites), a template saved from
the run, and a template applied to a run (each the template holds replaces
the run's; one it does not hold leaves the run's). They go with the run's
document. Neither is public: the pages are `/learn/<run>/start-here` and
`/learn/<run>/glossary`, open to exactly the people the run's week 1 opens
to.

### Start here

```
# Lighthouse Fellowship: fellow guide

Mar 3, 2026

Four weeks, one evening a week by the sea.

## A week, step by step

| Part | What you do | Time |
| --- | --- | --- |
| Before the evening | Readings and a short film | About an hour |

**Reflections.** Jot a few lines for each stop as you go.

### Support

If the sea is weighing on you, tell your facilitator.

Adapted from [Example Harbour's course](https://example.org/course), redesigned for a group on the rocks.
```

- The title line is kept for the copy and never drawn: the page is "Start
  here". A line holding only a date straight under it is the guide's
  byline, left out and said.
- The paragraphs before the first `##` are the opening. Each `##` or `###`
  heading starts a section, its text kept as written: lists, numbered
  lists, tables (a rubric whose first heading is empty included) and code.
  A deeper heading becomes a bold line, and says so. A section headed
  "Support" is drawn in a box of its own.
- The page puts its line about who reads a person's reflections (their
  group's facilitators and the programme's lead, named from records) under
  the first paragraph that opens with a bold "Reflections". The loader says
  when no paragraph does.
- The document's last paragraph, when its first words are "Adapted from", is the
  credit line, drawn at the foot.

### The Glossary

```
# Glossary

The words you'll meet most, in plain words.

| Term | In plain words |
| --- | --- |
| Beam | The light a lamp throws, turning over the water. |
| Fresnel lens | Rings of glass that bend the light into one [narrow beam](https://example.com/fresnel). |
```

- One table of two columns: each row a term and what it means, kept in the
  table's order. A definition is a line of rich text with its links. The
  column headings are kept for the copy and not drawn.
- The text before the table is the opening; any text after it is drawn
  after the terms.
- No table, more than one, a third column, a row with no term or a term
  with no definition stops a save. A term in the table twice is a thing to
  check.

## The lead's Weeks tab, and a week for one group

A programme's lead writes its run's weeks on the programme's Weeks tab
(by copying a week out as Markdown and pasting it back), and so do admins. The run's week
editor under `/admin/courses` stays an admin's.

| Where | What it does |
| --- | --- |
| `(tabs)/weeks/page.tsx` | Each week of the run's plan: Ready, Draft or Empty, its first session, the day it should be ready by and its owner |
| `(tabs)/weeks/[weekId]/page.tsx` | One week's page: paste and check, its settings, See it as, Mark ready, and the week for one group |
| `(tabs)/weeks/[weekId]/preview/page.tsx` | The old preview address: forwards to See it as on the same week, for a participant (`/see-as/[runId]/participant/weeks/[n]`) |
| `(tabs)/weeks/copy/page.tsx` | Copy weeks from another run of the course, or from a saved template; save this term's weeks as one (admins) |
| `(tabs)/weeks/[weekId]/review/page.tsx` | The week's review, an admin's alone, from the week's first session (docs/courses-ops.md, "The week review"); each row of the tab says Review to an admin and "Review: admins only" to the lead |
| `(tabs)/weeks/[weekId]/review/explainer/page.tsx` | Schedule an explainer from the week's review, an admin's alone (docs/courses-ops.md, "Explainers"); the week's page lists the explainers scheduled from its review to the lead and admins |
| `(tabs)/weeks/[weekId]/notes/page.tsx` | The week's notes about people, from the week's first session (docs/courses-ops.md, "End-of-week notes"): an admin's drafts and saved notes, and the saved notes kept for leads to the lead; each row of the tab says Notes beside Review to both |
| `src/lib/courses/weeksTab/` | What the tab shows, its words and its addresses |
| `src/lib/courses/weekPaste.ts` | The checks every paste is held to, for the run's week and a group's copy alike |

- **Who.** The lead of the programme that names the run (`programmeLedBy`)
  and admins: the tab's pages, the week loader, Mark ready, the owner route,
  the route that sets how a week meets, and the facilitator guide's loader
  for a week's session plan and notes (its course-wide places are an
  admin's alone).
  Everybody else gets one refusal, decided before anything of the run is read.
  A programme here is one on Autumn's combined form or an intake of a term
  whose courses each take their own applications: the tab, a week's page, its
  history, its preview and Copy weeks load the term through
  `loadHubProgrammeRun`, and the routes they send decide the lead through
  `programmeLedBy`, which reads both. The week's review, its notes and its
  explainers open for an intake too, through the coursework door, which reads
  who holds a place by the term's own kind (an intake's places held, sent or
  given by its run alone).
- **States.** Ready is `weekIsReady` (marked, on a published week); Empty is a
  week with nothing in it, or with no page; Draft is anything else, published
  or not. A published week that is not marked ready still opens to each
  group. Every published week is open at once to everybody the run is open
  to (Zach, 27 October 2026: weeks are published at the start so people can
  read ahead); which week is this week, when work is due and the weekly
  emails stay on each group's calendar, and a sealed predictions card still
  opens only after the group's session before its week.
- **First session and ready by.** The earliest session that week among the
  run's groups that still meet, each on its own calendar, a cancelled one left
  out; ready by is seven days before it.
- **Owner** is `ownerUid` on the run's week, null for the programme's lead,
  written only by `PUT .../weeks/[weekId]/owner`. The owner can be the lead or
  one of the run's helpers (its track leads, with an approved account). A
  stored owner who is neither any more is shown as the lead. No copy of a
  week carries it.
- **In person or Online** is the groups' own week mode, `sessionModes`, the
  field "Change a session" writes: online shows the session's join link on the
  programme page, never in an email. `PUT .../weeks/[weekId]/mode` sets it for
  every group of the run whose session that week can change, leaves alone a
  group that has met that week and one whose session was changed on its own
  (moved, cancelled or pushed back), and refuses whole when a group that would
  go online has no meeting link. It emails nobody.
- **The facilitator guide box** loads the week's session plan and notes
  through the guide's own route, which admits the lead the guide's reader gate
  admits. The guide never goes on a week.
- **A week with no page yet** (Zach, 26 October 2026). A week of the run's
  plan that nobody has opened in the run's week editor shows the paste box,
  and its first save makes its page: the document the week editor makes
  (`emptyWeekFields`, unpublished) with the pasted blocks and title.
- **A week for one group** goes through
  `/api/courses/groups/[groupId]/weeks/[weekId]/blocks`, for admins and the
  programme's lead on any group of the run. A group's facilitators may copy
  their group's week out (its Markdown, which counts nobody's work), and are
  refused Read it and Save in one plain sentence, as they are at the older
  fork and edit routes: a group's own copy is made and changed only by the
  programme's lead and admins, and Read it counts what a paste would take out
  of everybody's work, the facilitators' own included. The
  first save makes the group's copy through `templateWeekFields`
  with the pasted blocks, so every id the paste keeps stays and ticks and
  answers stay with their blocks; later saves change the copy's blocks and
  title. A copy is made only of a published week. The answers a paste would
  take out are counted for that group's people and facilitators alone. The
  run's week and every other group's are never written.

### The week plan

The run's weeks in order, with any breaks, from which every group's dates
are worked out (`courseRuns.weekPlan`). On a run a programme names it is
changed only on the programme's Weeks tab, by an admin or the programme's
lead, through `POST /api/courses/runs/[runId]/week-plan`; the older run
editor shows a line pointing there instead of its builder, and a run no
programme names keeps that builder as it was.

| Where | What it does |
| --- | --- |
| `src/lib/courses/weekPlanEdit/model.ts` | Each step worked out on a plan: the new plan, each week's new address and where its page is stored now |
| `src/lib/courses/weekPlanEdit/facts.ts` | What the owner's rule asks, and the one judgement the page and the route both ask (`judgeChange`) |
| `src/lib/courses/weekPlanEdit/guide.ts` | Which week numbers the course's facilitator guide holds something for, by slot alone |
| `src/lib/courses/weekPlanEdit/write.ts` | The step, in one transaction |
| `src/lib/courses/weekPlanEdit/view.ts` | The list as the tab draws it, each control only where the route would take it |

- **Every week at its number's address.** The Nth week of the plan is week N
  and its page is `weeks/{weekDocId(N)}`: every reader by a member, a
  register or a group opens that address. After every step each week's page
  sits there, moved in the step's own transaction with everything stored in
  it and under it (every field of the page, its saved versions in `history`;
  an edit lock is let go).
- **A plan out of step with its pages.** The older run editor's builder kept
  each week's stored address when it moved or removed a week, so a plan it
  left can list a week under another week's address, and leave a page behind
  after the plan's last week. On such a plan the tab offers no step but
  "Match the plan to the pages", which rewrites the plan's addresses to the
  pages people see (`weekDocId(N)`), moving and deleting nothing, so it is
  safe whatever is kept against the weeks. After it the ordinary steps apply.
- **A page after the plan's last week** is listed under the plan. "Put it
  back as week N" adds it as the next week: taken where it is when it sits at
  that week's address, otherwise moved there with everything under it, only
  while nothing is kept against the run's weeks (else the page says to press
  Add a week until the plan reaches it). "Remove the page" deletes it only
  when it holds no more than its title and settings, has no saved version and
  nothing is kept. Neither holds up the hand-over. Putting back a page from
  further on gives it a new number, so it asks the same guide check as a
  move.
- **Week numbers out of order.** A plan whose stored week numbers are not 1,
  2, 3 in order (only a write from outside the site's pages makes one) is
  never acted on: every step refuses, Match the plan to the pages included,
  because members date and open each week by its stored number.
- **The steps.** Add a week (at the end; a page already kept at its address,
  copied in from the course, becomes its page). Add a break after a week, with
  a label. Move a week or a break up or down by one. Remove a week or a break.
- **The owner's rule.** A week or a break is moved or removed only while
  nothing is kept against the run's weeks: no tick, answer, pick or other
  work of anybody's, no register, review, note, request, check-in, reminder
  or My Work row, no place with a one-week visit, a move from a week or an
  answer about the time, no group with its own copy of a week, a change to
  one week, a week's mode or its own calendar, and week 1 not open to
  everybody holding a place (decision day begun, by the form's counts or its
  sent stamp, and week 1 ready). Once decision day has begun, a step that
  would change which page is week 1 is refused, since people holding a place
  open week 1 as soon as it is ready. A break
  anywhere, or a week at the end, can be added until the groups go out
  (Publish has stamped the run, or told anybody their group). From then the
  plan is read only, in the run editor's sentence. A completed, cancelled or
  archived run's plan does not change.
- **Removing.** A removed week's page is deleted only when it holds no more
  than its title and settings (title, summary, questions, how long it takes,
  owner, pitching week, published and ready) and no saved version. A week
  with blocks, with material written before blocks, or with saved versions is
  never removed. Removing a break deletes nothing. Undo is a revert: a
  removed empty page is gone.
- **The facilitators' guide.** A week's session plan and notes are kept on
  the course by week number, and every run of the course reads them by
  number. The route never writes them, and refuses any step that would give a
  week a new number when the guide holds something for the old number or the
  new one, and the removal of a week the guide holds something for. So a
  facilitator of this run never reads one week's plan against another week,
  and a facilitator of another run of the course reads what they read before.
- **Refused too:** a week being edited right now, a step that would move more
  than 450 writes or about 8 MB in one transaction, and a step made on a
  drawing of the plan older than the one stored (two changes at once: the
  second is refused, and reloading shows the first).
- **Dates.** A break, or a moved week or break, moves the dates of every
  later week by seven days: each group's sessions, the Weeks tab's first
  session and ready-by day, and the days week 1's door and the run's Home
  cards say. A break moved past week 1 moves every group's first session;
  once decision day has begun its question says so and that people holding a
  place see the new dates, and, once the form's log holds an offer of freed
  places, that such an email may have named the old start date. On the course's showcase run, a step that renumbers weeks
  changes the course's public week pages, and its question says so. Nothing
  is emailed by a step.
- **The older Normalise week ids** route refuses a run a programme names and
  points to the Weeks tab.
- **The printables** offer as many session PDFs as the longest plan of the
  course's runs, so adding or removing the last week of the longest run
  changes that count for every run of the course.
- **Leaving draft** still meets the week id check (`src/lib/courses/draftExit.ts`).
  On a run a programme names its sentence sends the reader to the Weeks tab's
  "Match the plan to the pages".

### Saved templates

"Copy weeks from the course" lists the course's saved templates beside its
other runs (`src/lib/courses/weeksTab/templates.ts`), each with who saved it,
the day, and its count of weeks. Its first sentence is the promise both
copies on the page keep: "Copying fills weeks that are empty. A week with
anything in it is left as it is."

- **Who.** The programme's lead and admins see the list and Copy it in.
  Delete… (with its question) and "Save this term's weeks as a template" are
  an admin's, and so are their routes. `GET /api/courses/[courseId]/templates`
  admits the lead for the run their programme names (`?runId=`), beside the
  course's authors and its runs' track leads, and answers the lead the rows
  the page draws them (`loadTemplateList`: the template, its label, the day,
  who saved it by the names rule, its count of weeks) and nothing more.
- **Copy it in** is always `POST .../runs/[runId]/apply-template` with
  `fill: true` (`src/lib/courses/weeksTab/fill.ts`), and the lead may ask for
  nothing else: the older Replace stays an admin's and an approver's, in the
  run editor, as it was. A fill writes week N only where week N is a week of
  the run's plan and is EMPTY: the run has no page at `wNN`, or the page
  holds nothing but its number and when and by whom it was last written
  (every other field an empty string, list or map, null, false or 0), and no
  group of the run has its own copy of it. A week with a title alone, a
  summary, a question, blocks, readings, published, ready, pitching week or
  an owner is left as it is. It deletes nothing, never touches the week
  plan, and writes each week unpublished (Mark ready publishes it). It copies
  weeks only: never the template's Start here or Glossary, which people
  holding a place would read at once (an admin loads those from Course
  documents). A template week that holds nothing is never written or
  counted; one past the run's last week is not copied; and "Copied N weeks
  in" counts only what was written. Somebody having started the run
  does not stop it, because nothing they have done is in an empty week.
- **What a template holds.** Each week's blocks (or, for an older week, its
  readings, exercises, checklist and guide prose), title, summary, questions
  and minutes, at the week ids it was saved from, the run's Start here and
  Glossary (which only the run editor's older copy carries to a run), and
  three counts about the cohort (`TemplateRetrospective`). Its line on the
  page counts the weeks that hold something. No
  week plan, so no breaks; not a week's pitching week, owner, way it meets
  or Ready; and nobody's work or note (the one person it names is the admin
  who saved it).
- **Deleting one** deletes the template and its weeks only. A run made from
  it keeps its weeks, and its `templateLabel` still says which it was.

### Not built, on purpose

- **An "Add a block" editor** (write a week block by block, no
  Markdown). The Markdown round trip was chosen instead; a page to build a
  week by hand comes later.
- **The board's block-by-block fields**: a found row opening its block's
  fields to edit in place. A week is changed by copying it as Markdown,
  editing that and pasting it back; what was read is checked through What we
  found, the things to check and See it as.
- **A course's own weeks.** A course holds none yet, so "Copy weeks from the
  course" copies another run's, through the copy route the run editor uses,
  never overwriting a week the run has, or a saved template's (below).

## See it as

An admin, or the lead of the programme or intake that names a run, sees the
run's week pages, Start here, the Glossary and the course home as one of
four readers would: a participant placed in a
group, a facilitator of a group, a co-facilitator (a participant's page, with
a line for staff), or somebody with a place and no group yet. The pages live
at `/see-as/[runId]/[role]/weeks/[n]` (`?group=<id>` chooses the group; the
first to start when none is asked for), never under `/learn`, and are reached
from the Weeks tab's "See it as" (where the old preview address forwards).

- **What is drawn** is the member's own week page (`BlockWeek`), from a
  payload built on the server by `src/lib/courses/seeItAs/payload.ts` out of
  the overview route's own pieces, for a reader who is nobody with nothing
  done. `tests/see-as-payload-agrees.test.mjs` holds it equal to the route's
  answer for a seeded participant, facilitator and holder before groups, but
  for the fields that name them.
- **Who may open what** is asked of the member pages' own functions
  (`canLearnWith`, `guideDoor`, week 1's door asked for a place that is
  nobody's), never a rule of "See it as"'s own.
- **Nothing leaves the page.** Every write a member's week page and course
  home make goes through one interface (`src/features/courses/memberWrites.tsx`);
  the live writes are in `memberWritesLive.tsx`, which no "See it as" page
  reaches. The course home is drawn by `RunHomeView`, which reads nothing:
  `RunHome` reads the overview and the ticks as the signed-in person, hands
  the view the cards that read their own routes, and draws it inside the
  live writes. Every page that draws a card asking for a write has a
  provider above it, which the guard below holds too.
  In "See it as" what is typed, ticked, sent, sealed or finished is held in
  the page and gone on reload, and nothing says it was saved.
  `tests/see-as-writes-by-construction.test.mjs` holds the class: nothing the
  pages run in the browser imports the Firebase client or the Admin SDK,
  reaches the app's client handle, or does any of the ways it lists to send,
  load or keep (`fetch` in any form, a beacon, a socket, an image, a frame,
  a video or a style that loads an address, a navigation built in code, an
  address put in the history, a cookie, a worker, the browser's storage, a
  form with nothing to stop it, a link or a router push built from what the
  page holds, a dynamic import it cannot read), but for a few named
  modules each with why, or carries `"use server"`; and nothing the pages,
  `src/features/courses/seeItAs/` or `src/lib/courses/seeItAs/` import, at
  any depth, imports a person's store (every module under
  `src/lib/firestore/` is classified a person's or nobody's there) but for
  named pure imports, calls another route's handler, sends a request from
  the server, or reads a collection not listed for the module that reads it
  (a read by a path in a variable counts as one it cannot name). Its own
  self-test puts each way round it back in memory and holds that it is
  found.
- **The course home** (`/see-as/[runId]/[role]`) is drawn by the home's own
  view (`RunHomeView`), never its shell, from props built on the server by
  `src/lib/courses/seeItAs/home.ts`: the overview as above, the time question
  unanswered with the group's sessions still to come, marks with none filled
  in, the way out as somebody placed through the course's own door reads it,
  the next session's card with everything somebody who has said and asked
  nothing is offered (`src/lib/courses/nextSession/nothingSaid.ts`, on no
  register and no request), drawn locked as a view-as session draws it, the
  run's Start here and Glossary, and for a facilitator the guide asked of
  its door for the group. Nobody's answers, requests, team, certificate,
  survey or messages are handed. A participant's group card names its
  facilitators and nobody else; a facilitator's names nobody, under one staff
  line. It opens to a reader exactly when the learning space does
  (`canLearn`); somebody with a place and no group yet is told in one line
  that they cannot open it today. `tests/see-as-payload-agrees.test.mjs`
  holds what it hands the view equal to what the real page and its shell
  hand it for a seeded participant and facilitator, but for listed fields.
  The real course home offers "See it as" to whoever "See it as" admits.
- **The sealed predictions card** is the one a reader who has sealed nothing
  meets on the week (`src/lib/courses/seeItAs/predictions.ts`, through the
  member's own `viewFor` and the card's own clock for the chosen group);
  sealing it is held in the page like everything else.
- **Never handed**: a meeting link, anybody's answers, ticks, picks, pairs,
  notes, attendance or survey cards. The staff member stays signed in as
  themselves. A link to the course home, a week, Start here or the Glossary
  leads to the same page in "See it as" for the same reader and group; every
  other link (progress, My programmes, a group's page, leaving, Messages, the
  facilitators' guide) is drawn and leads nowhere (`PageLink`, through
  `usePageLinks().page`, which is the address itself on a member's own page).

## Saving a week from the week editor

The week editor holds a week as blocks while somebody types, and stores
nothing until they press Save. Then the whole week goes through
`PUT /api/courses/runs/[runId]/weeks/[weekId]/save`, with its title, its
one-line summary and the mark of the week the editor opened (`saveMarkOf`:
the title, the summary and the blocks as stored, worked out by the page from
the week it loaded, and handed back by every Save). The rules are
`src/lib/courses/weekEdit/saveWeek.ts`, and what a Save would stop showing
is `stillShown.ts` beside it.

- **What a Save does.** It lands at once, on any week of the run's plan,
  ready or not, open or not: nothing waits and nothing is approved. It goes
  through the one save every change to a week goes through (`save.ts`), and
  writes one record in the week's history, kind `editor`, whose one line is
  the comparison of the week before and after ("Changed: 2 · Removed: 1, 3
  answers kept with the people who wrote them", then "New title" when the
  title changed). History lists it, compares it and restores the week before
  it as for any other save. The record keeps the week's summary
  (`weekSummary`). A Save that changes the title or the summary keeps the
  ones it replaces too, whatever saved the week before: the newest record
  holds them, or the week as it stood is stored first with them ("The week
  as it stood, with the title and summary this save replaced"), so a restore
  of the record before the Save always brings them back. A record without a
  summary (made before this, or by an edit in place, a paste, or the week's
  settings) leaves the summary as it is. A week of the plan with no page gets its page
  from its first Save, unpublished. Nobody is emailed: the page may offer
  "Tell people about it?" afterwards, which words an editor's record as the
  whole week updated. Who may: an admin, or the lead of the programme or
  intake that names the run.
- **Ids.** An edit and a move keep every id the week holds. An id is kept
  only when the week as stored holds it now, for the same kind of thing; any
  other id sent (one the page made for something new, one copied from
  another week, another run or a group's own copy, one this week held only in
  an earlier version) gets a new id with its kind's prefix, as one that is
  missing, unusable or used twice does, so a tick or a note keyed on an id
  from elsewhere is never read against this week. The answer says which
  (`reminted`, with where it sat in the blocks sent, and a line only for the
  ids that came wrong), and This week's covers and a talk's pack follow it.
  An id stored as one kind that arrives as another is a change of kind: the
  old thing is taken out and the new one gets its own id. A reading whose
  link changed says whether it is the same reading at a new address (its id
  and ticks kept) or a different reading (the old one taken out, the new one
  given a new id), so a tick never moves to another reading.
- **Minutes and a section's Due.** What a Save stores is settled as every
  save of a week's blocks is (`settleWeekBlocks`), against the week as
  stored: a reading's and a pack's time in words follow their minutes, a
  section's time and Before the session's follow what they add up to where
  the Save changed that, and a written answer in a section with a Due takes
  the section's. The answer lists every time it wrote, in the paste's own
  words (`timesWritten`: "Part 1 said “About 45 minutes”; what it holds adds
  up to “About 20 minutes”, which is its time now."), and the record's line
  counts such a section as changed. Minutes are a whole number on what takes
  time, with no key at all for none. A Due or a minute set or changed hides
  nobody's work, so it adds nothing to the question. A week with sections
  that was stored with no This week of its own is never given one by a Save:
  its This week is worked out from its sections on every read. Saved, read
  and saved again, a week is the same document.
- **The one question.** A Save after which anything a person made in the
  week would no longer be shown to them where it was is refused (409) until
  it carries the mark the question came with (`confirmTakesOut`). That is a
  block taken out or turned into another kind, a different reading in a
  source's place, something inside a block taken out, a pack, a case or a
  written answer's box moved to another block (a pick, a case given and a
  box's words are kept by the block they were in), a task that no longer
  asks for the link or the short answer people left, and a session in pairs
  whose words no longer pair people. It counts every row the paste counts
  (any tick, rating, comment or note on a source, any answer, any
  facilitator's note), and picks, cases, ready marks and pairs besides. The
  question lists each block with its kind, its title or first words and how
  many people, never who; the mark is made from exactly that list (and which
  things inside each block, by id), and the server works it out again at
  every Save, so a list that changed meanwhile, or another set of blocks or
  things with the same counts, asks again. Where a pick or a case given stops
  showing in a block that stays, its line says a new pick (or a case given
  again) there replaces theirs, since a restore would then bring back the new
  one. Moving a
  block, a source, a prompt, a fill-in box or a checklist item loses
  nothing (each is found by its own id) and asks nothing.
- **What is kept.** Nothing is deleted. Ticks, ratings, comments and notes
  (`courseProgress`), answers, links and finished tasks
  (`courseExerciseResponses`), picks, cases given and ready marks
  (`coursePacksAndCases`), facilitators' notes (`courseMaterialNotes`) and
  pairs (`coursePairs`) on whatever a Save stops showing stay where they are
  stored. While they are not found no page shows them and no count counts
  them; a restore of the version before the Save brings the week back with
  its ids, and everything shows and counts again. One thing can change in
  between: a person (or the draw) can set a new pick or case in a block that
  stayed, which replaces the one held there, and the question says so.
- **What is refused,** and nothing written: a week somebody else holds
  (naming them); a week whose blocks, title or summary changed since the
  editor opened it (naming who changed it and when, from the newest record of
  its history); a page not written as blocks that holds the older kind of
  content, which is pasted instead; blocks the reader of weeks would not
  store exactly as sent, or that the paste's checks refuse, facilitator
  material among them; a changed link that does not say which reading it is,
  on a reading anybody has ticked, rated or noted (409: the question, with
  how many people and never who; on a reading nobody has anything on, the
  Save keeps it as the same reading);
  a change to what a written answer somebody has sent is due by, its own due
  or its section's, a move into a section with another Due included, because
  it decides whether the answers already sent were late (`dueLockedChanges`,
  the check every writer of a week's blocks asks); an answer's own due
  changed where its section sets one; a This week brought onto a week with
  sections; and a written answer
  somebody has written in changed between one box and labelled boxes,
  because the answer keeps one shape at a time and their words would not
  survive their next save (add a new written answer and take the old one
  out instead). That one is checked again inside the save's transaction, so
  a first word typed while the Save is on its way is seen. The question's
  other counts, and who has sent each answer, are read just before the save,
  as the paste and a restore read theirs: an answer landing in that moment is
  kept like everything else and comes back on a restore.
- **A restore from History** is held to the same mark: the comparison hands
  the page the mark of the week as it stands (`restore.base`, its title,
  summary and blocks), and the restore is refused (409) when any of the
  three changed since, before the save and again inside it, so it never
  writes a title or summary over one somebody changed meanwhile.

## The week editor

A week of an intake's course is changed on a page of its own,
`/edit/<run>/weeks/<week>`, reached by **Edit** on each week of the
intake's Weeks tab. How it works is described in
[week-editor.md](week-editor.md).
