/**
 * ONE ORDER OF GROUPS ON A PROGRAMME'S PAGE.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 * Every tab of a programme's page lists a run's groups in one order: the
 * order People in groups draws its columns in, by the day each group meets,
 * Monday first, then its start time, then its name (`compareGroupsByMeeting`
 * in `src/lib/firestore/courseGroups.ts`). Until the walk of stage two's
 * fixes they came in four orders on one page: Monday first on People in
 * groups and Facilitators, A to D on Attendance, the Times view and the freed
 * places page, meeting order on the Overview's sessions, and stored order in
 * the Messages tab's To. The stage two journey holds the order the tabs show
 * at every moment of a term; this file holds the tree, so a list of groups a
 * new tab or view adds is caught without anybody remembering it:
 *
 *  1. It reads every module a programme's page imports (its pages and
 *     layouts under `.../programmes/[programmeId]/`, and everything they
 *     import, type imports aside), every route those modules fetch, and
 *     everything those routes import.
 *  2. Each of them that queries a run's groups (`courseGroups` where
 *     `runId`) orders them with `compareGroupsByMeeting`, or is listed in
 *     `READS_WITHOUT_A_LIST` with the reason it lists none of them, or with
 *     the module that orders the list it hands on, which must ask the
 *     comparator itself.
 *  3. The list is checked both ways: every entry is a module the walk
 *     reaches that queries a run's groups.
 *  4. A fetch whose address the walk cannot read is listed in
 *     `FETCHES_IT_CANNOT_READ` with a reason, never skipped, and that list
 *     is checked both ways too.
 *  5. The order has one definition: no other module in `src` works out the
 *     Monday-first difference of two groups' weekdays for itself.
 *
 * A sentence that names several groups ("Groups A and D") is not a list,
 * and reads in name order (`groupsInWords`); nothing here is about one.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const PROGRAMME_PAGES = join(SRC, "app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const COMPARATOR_HOME = "src/lib/firestore/courseGroups.ts";

/**
 * Modules the walk reaches that query a run's groups and draw no list of
 * them, each with why. `orderedBy` names the module that orders the list
 * the groups are handed on to, which must ask the comparator.
 */
const READS_WITHOUT_A_LIST = new Map([
  // ADDED: beside the Weeks tab's Mark ready on a course of a per-course term.
  [
    "src/lib/courses/weekEmails/onReady.ts",
    {
      why:
        "Which groups marking a week ready would email at the next check: it reads the run's groups to ask each one's " +
        "session and the weekly email's marker, and hands back their names for one staff sentence, never a list drawn " +
        "group by group on a page.",
    },
  ],
  // ADDED (December 2026): reached through the placing board's "Start the group", which makes its group here.
  [
    "src/lib/courses/groupTimes/act.ts",
    {
      why:
        "Adding a group, and starting one from the placing board, reads the run's groups to refuse a name a live group " +
        "has, a run with as many groups as it holds and a length no group may last: never a list of groups on a page.",
    },
  ],
  // What Add a group starts on, drawn on All groups for an intake.
  [
    "src/lib/courses/groupTimes/offer.ts",
    {
      why:
        "What Add a group starts on reads the run's groups for the lengths they last, the next group's name and the " +
        "places they share: never a list of groups on a page.",
    },
  ],
  // Archiving or restoring a group, from the run editor and the group's page.
  [
    "src/lib/courses/groupArchive/read.ts",
    {
      why:
        "Archiving or restoring a group reads the run's groups to ask whether another still meets and to name the group " +
        "a facilitator sits in: never a list of groups on a page.",
    },
  ],
  // A note for the team on one reading, from How it landed on a week's page.
  [
    "src/app/api/courses/runs/[runId]/material-notes/route.ts",
    {
      why:
        "Saving a note on one reading reads the run's groups to ask whether the author facilitates one and where that " +
        "reading sits: a yes or no and a week number, never a list of groups on a page.",
    },
  ],
  // Where a run stands, on a programme's Settings, reached from the run route.
  [
    "src/lib/courses/runStands/load.ts",
    {
      why:
        "Where a run stands reads the run's groups for their sessions, to say the day of the last session and the day " +
        "work closes: one day each, never a list of groups on a page.",
    },
  ],
  // A saved template copied into a run's empty weeks, from the Weeks tab's copy page.
  [
    "src/lib/courses/weeksTab/fill.ts",
    {
      why:
        "Copying a saved template in reads the run's groups to ask which have their own copy of a week, so that week " +
        "is left as it is: never a list of groups on a page.",
    },
  ],
  // Start from another term, from an intake's Weeks tab.
  [
    "src/lib/courses/weekEdit/startFrom.ts",
    {
      why:
        "Start from another term reads the run's groups to ask which have their own copy of a week, so that week is left " +
        "as it is unless it is chosen to be replaced (the group's copy never is), which ids their copies use, and the live ones' " +
        "names, said in one sentence on the week's row in name order (`groupsInWords`): never a list of groups on a page.",
    },
  ],
  // The week plan's check, before a week or a break moves or goes.
  [
    "src/lib/courses/weekPlanEdit/facts.ts",
    {
      why:
        "The week plan's check reads the run's groups to ask whether any has its own copy of a week, a change to one " +
        "week or its own calendar, and names the first it finds in a sentence: never a list of groups on a page.",
    },
  ],
  // Whether a week is in use, for the older week editor's unpublish refusal.
  [
    "src/lib/courses/olderEditor/weekInUse.ts",
    {
      why:
        "Asking whether any live group's session for a week has passed reads the run's groups for their sessions: " +
        "a yes or no for a refusal, never a list of groups on a page.",
    },
  ],
  // A move made mid-term on the board, reached from the allocate route.
  [
    "src/lib/courses/moveFromWeek.ts",
    {
      why:
        "The writer of a move from a week reads the run's groups to find the group moved into, the group left and any " +
        "group the person facilitates: never a list of groups on a page.",
    },
  ],
  [
    "src/lib/courses/staffMove/board.ts",
    {
      why:
        "A move made mid-term on the board reads the run's groups to work out the move's week from the sessions of the " +
        "groups the place belongs to: never a list of groups on a page.",
    },
  ],
  // A request to change group for good: its two groups, by name.
  [
    "src/lib/courses/moveRequest/page.ts",
    {
      why:
        "The admins' rows and page of requests to change group read each run's groups to name the group asked from and " +
        "the group asked for, and the one asked for's places: never a list of groups on a page.",
    },
  ],
  // A request to go to another session: whether it still waits.
  [
    "src/lib/courses/visitRequest/page.ts",
    {
      why:
        "The admins' rows and page of requests to go to another session read each run's groups to say whether a request " +
        "still waits and to name its two groups: never a list of groups on a page.",
    },
  ],
  // A one-week visit: whether a facilitator of the host group reads a visitor's week.
  [
    "src/lib/courses/visit/reading.ts",
    {
      why:
        "Who reads a visitor's work reads the run's groups only to find the host group of one visit and whether the " +
        "reader facilitates it: a yes or no, never a list of groups on a page.",
    },
  ],
  // A group's page on the programme's side: whether there is another group to
  // move anybody to, a count.
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/page.tsx",
    {
      why:
        "One group's page reads the run's groups only to count those that still meet, so that the way to move somebody " +
        "to another group for good is offered only where there is another group: a number, never a list on the page.",
    },
  ],
  // Giving one session to somebody: whether that person facilitates any of
  // the run's groups that still meet.
  [
    "src/lib/courses/registerCover/runsThings.ts",
    {
      why:
        "Who may be given one session (`runsThingsOn`): it reads the run's groups only to ask whether the person named " +
        "facilitates one that still meets, a yes or no, never a list of groups on any page.",
    },
  ],
  // Reached from the Check-ins view's table, whose Open press is the check-in's
  // own route: opening one works out the day names come off.
  [
    "src/lib/surveys/namesOff.ts",
    {
      why:
        "The day a survey's names come off: it reads the run's groups only for the last session any of them holds " +
        "(`runEndOf`), one date two years on, never a list of groups on any page.",
    },
  ],
  [
    "src/lib/courses/excused/ask.ts",
    {
      why:
        "Asking to be excused reads the run's groups only for when the programme closes (`workClosesAt`, from the last " +
        "session any live group holds), one moment, never a list of groups on any page; the excused weeks' clean-up " +
        "job asks the same function.",
    },
  ],
  [
    "src/lib/courses/feedback/send.ts",
    {
      why:
        "The feedback batch reads the run's groups only to know who still takes part (a told place in a live group, or a " +
        "live group facilitated) and the name of each person's group for their row, a map by id; its rows are ordered by " +
        "person, never as a list of groups.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/ticks/[itemId]/route.ts",
    {
      why:
        "The tick route reads the run's groups only to know whether the caller facilitates one and which group's copy of " +
        "the week they read, and whose sessions lock it: a yes or no and maps by id, never a list of groups on any page.",
    },
  ],
  [
    "src/lib/courses/weekWork/own.ts",
    {
      why:
        "Who takes part in their own week, for Submit: the run's groups read only to know whether the caller facilitates one " +
        "and whose sessions lock their week, a yes or no and maps by id, never a list of groups on any page.",
    },
  ],
  [
    "src/lib/courses/coursework/gather.ts",
    {
      why:
        "Claude and Pangram on coursework read the run's live groups only to know who facilitates (whose own work is " +
        "left out of the best answers) and which group's copy of a week each person reads: maps by id, never a list of " +
        "groups on any page.",
    },
  ],
  [
    "src/lib/courses/fillInBoxes/access.ts",
    {
      why:
        "The gate for somebody's fill-in boxes reads the run's live groups only to find whether the person facilitates " +
        "one and which group a fellow sits in: it answers whether one reader may read one person's boxes, never a list " +
        "of groups. A programme's page reaches it through the lead's view of a group's week, which asks it person by person.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts",
    {
      why:
        "Reads the run's groups only to find the ones the caller facilitates, for whether a written answer is theirs to " +
        "write and who gives feedback on it: it answers one answer, never a list of groups. A programme's page reaches " +
        "it through the week page's live writes (memberWritesLive.tsx), which the Attendance tab draws a group's shared notes inside, and which name every route the week page sends.",
    },
  ],
  [
    "src/lib/courses/placeNoGroup/door.ts",
    {
      why:
        "The door for a place with no group yet reads the run's groups only to ask whether the caller facilitates a " +
        "live one, and whether their seat's group still meets: it answers whether the course is open to one person, " +
        "never a list of groups. A programme's page reaches it by way of the routes named by the week page's live " +
        "writes (memberWritesLive.tsx), which the Attendance tab draws a group's shared notes inside.",
    },
  ],
  [
    "src/lib/courses/weekOne/door.ts",
    {
      why:
        "Week 1's door reads the run's groups only to ask whether the caller facilitates a live one: it answers whether " +
        "week 1 is open to one person, never a list of groups. A programme's page reaches it by way of the routes " +
        "named by the week page's live writes (memberWritesLive.tsx), which the Attendance tab draws a group's shared notes inside, and which name every route the week page sends.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
    {
      why:
        "Reads the run's groups only to find the ones the caller facilitates and the caller's own, for whether a fill-in " +
        "box is theirs to write and who reads it: it answers one box, never a list of groups. A programme's page reaches " +
        "it through the week page's live writes (memberWritesLive.tsx), which the Attendance tab draws a group's shared notes inside, and which name every route the week page sends.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts",
    {
      why:
        "Reads the run's groups only to find the ones the caller facilitates and the caller's own, whose session says " +
        "whether a pick is still open: it answers one person's pick or ready mark, never a list of groups. A programme's " +
        "page reaches it through the week page's live writes (memberWritesLive.tsx), which the Attendance tab draws a group's shared notes inside, and which name every route the week page sends.",
    },
  ],
  [
    "src/lib/courses/predictions/taker.ts",
    {
      why:
        "Reads the run's groups only to find the caller's own group and the ones they facilitate, for whether they have " +
        "a predictions card and when its two weeks open to them: it answers one person's own card, never a list of " +
        "groups. A programme's page reaches it by way of the predictions route, named by the week page's live writes (memberWritesLive.tsx), which the Attendance tab draws a group's shared notes inside, and which name every route the week page sends.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
    {
      why:
        "Reads the run's groups only to find the ones the caller facilitates, for whether a reflection box is theirs " +
        "and who reads it: it answers one reflection, never a list of groups. A programme's page reaches it through " +
        "the week page's live writes (memberWritesLive.tsx), which the Attendance tab draws a group's shared notes inside, and which name every route the week page sends.",
    },
  ],
  [
    "src/lib/courses/updates/readers.ts",
    {
      why:
        "`loadRunGroups` hands every group of the run to the updates readers and counts, which list none of " +
        "them; the Messages tab, the one page that lists them (in To), orders them itself.",
      orderedBy: "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/messages/page.tsx",
    },
  ],
  [
    "src/lib/applications/handover/timesLoad.ts",
    {
      why: "Reads the run's groups for the Times view and hands them to `timesPicture`, which orders the list the view draws.",
      orderedBy: "src/lib/applications/handover/times.ts",
    },
  ],
  [
    "src/lib/applications/handover/pitchesLoad.ts",
    { why: "Reads the run's groups only to name the group each pitch comes from: it lists pitches, never groups." },
  ],
  [
    "src/lib/applications/handover/teamsLoad.ts",
    { why: "Reads the run's groups only to name the group each team and each pitch is in: it lists teams and pitches, never groups." },
  ],
  [
    "src/lib/scheduler/jobs/registerReminders.ts",
    {
      why:
        "Reached through Remind on the Overview, which shares the reminder job's own lookup: it reads a run's " +
        "groups to find the registers to chase, and lists none of them.",
    },
  ],
  [
    "src/lib/courses/allocationPublish.ts",
    {
      why:
        "Plans a press of Publish from the run's groups; the only names it hands back (the groups whose " +
        "facilitators wait for somebody to be placed) are said in a sentence, not listed.",
    },
  ],
  [
    "src/lib/courses/leaving.ts",
    {
      why:
        "Reached through Remove on People in groups, which asks leaving's own answer where a seat's place on the " +
        "form came from: it reads a run's groups only to find when the run's last session ends and whether the " +
        "person facilitates one of them (a facilitator who holds a place is stood down first), and lists none of them.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/allocate/route.ts",
    {
      why:
        "A placement reads the run's groups in its transaction only to find who facilitates which live group, so a " +
        "facilitator who holds a place is placed in their own group and no other. It lists none of them.",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts",
    {
      why:
        "Remove reads the run's groups in its transaction only to find whether the person facilitates one, so a " +
        "facilitator who holds a place is taken off its facilitators first. It names that one group in a sentence " +
        "and lists none.",
    },
  ],
  [
    "src/lib/courses/facilitating/add.ts",
    {
      why:
        "Adding a facilitator by hand reads the run's groups only to find whether the person already facilitates one, which " +
        "the found card's line and the add's refusal name in a sentence. It lists none.",
    },
  ],
  // ADDED (December 2026): Ask the team opened from an asked-again card.
  [
    "src/lib/courses/teamAsk/course.ts",
    {
      why:
        "Whether a message to the team keeps the course an asked-again card names reads the run's groups to ask whether " +
        "the sender's place is in a live one or the sender facilitates one, a yes or no: never a list of groups on a page.",
    },
  ],
  // ADDED: reached through a session card's writes, which read one week's four choices from the next-session route.
  [
    "src/features/courses/runAccess.ts",
    {
      why:
        "The learning space's gate: it reads the run's live groups to decide who may enter (who facilitates one, which " +
        "group a place is in) and hands them on to the page or route it guards; it draws no list, and each list drawn " +
        "from them is ordered where it is drawn.",
    },
  ],
]);

/** Modules the walk reaches that fetch an address it cannot read, each with what they fetch and why it lists no run's groups. */
const FETCHES_IT_CANNOT_READ = new Map([
  // ADDED (December 2026), with the register on an intake's course.
  [
    "src/features/courses/sessionRegister/api.ts",
    "the register on an intake's course: its GET, the line route and the push, each addressed by the group's id through one helper " +
      "(send(url, init)). None lists a run's groups: the register reads one group's own register, and its rows come ordered from the server.",
  ],
  // ADDED (December 2026), with the reading view of one person's week on an intake.
  [
    "src/features/courses/coursework/saveAndNext.ts",
    "Save and next's three presses through one helper (press(send, url, method, body, fallback)): the feedback, the rating " +
      "and the read marks of one person's week, each addressed by the run's id. None lists a run's groups: the reading " +
      "view's list comes from the server, ordered there.",
  ],
  // ADDED (December 2026), with When people are free on an intake's Groups tab.
  [
    "src/features/applications/groups/WhenPeopleFree.tsx",
    "When people are free's two presses, Send a test to me and Ask N people, each a POST to the ask route addressed by the " +
      "term's id and the intake's id through one helper (post(path, body)). Neither lists a run's groups: the view's groups " +
      "come from the server, ordered there.",
  ],
  // ADDED (December 2026), with Add somebody on an intake's People tab.
  [
    "src/features/applications/people/AddSomebody.tsx",
    "Add somebody's reads and presses through one helper (api(termId, intakeId, tail)): finding an account, the add and the " +
      "link to join first, each addressed by the term's and the intake's ids. The groups it offers come from the server, " +
      "from the placing board, ordered there.",
  ],
  // ADDED (December 2026), with an intake's placing board.
  [
    "src/features/applications/groups/PlacingBoard.tsx",
    "The placing board's reads and presses through one helper (call(path, method, body)): the panel's week (the weeks " +
      "route), a placement (the run's allocate route) and holding back, each addressed by the term's and the intake's ids " +
      "or the run's. The panel's week lists the run's groups through the placing reader, which orders them with the " +
      "comparator; the board's own groups come from the server, ordered there.",
  ],
  // ADDED (December 2026), with Send groups and removing an empty group on an intake's placing board.
  [
    "src/features/applications/groups/SendGroups.tsx",
    "Send groups' reads and presses through one helper (call(path, method, body)): Publish's summary of the run (the board's " +
      "summary route), its preview, its test and its press, each addressed by the run's id. None lists a run's groups: what " +
      "the dialog checks comes from the placing board's view, worked out on the server.",
  ],
  [
    "src/features/applications/groups/RemoveGroup.tsx",
    "Removing an empty group through one helper (call(path, method)): whether it would go for good and the delete, each " +
      "addressed by the group's id. Neither lists a run's groups.",
  ],
  // ADDED: a press on a line the course's leads and admins read (Home's Needs you, and From facilitators on a panel).
  [
    "src/features/applications/intakeHome/LinePress.tsx",
    "One press on a line staff read: a POST or DELETE to the route the server named (`action`, built there from the term's, " +
      "the intake's and a person's or a report's ids), then the page drawn again from the server. It lists no run's groups.",
  ],
  // ADDED (December 2026), with an intake's Settings tab and the guided page that starts it.
  [
    "src/features/courses/intakeMutations.ts",
    "The intake's setting-up door to its routes: make a term, add a course, change an intake and send the confirmation " +
      "email's test, addressed by the term's id and the intake's id, sending what changed. None lists a run's groups.",
  ],
  // ADDED (December 2026), with the deciding screens of an intake.
  [
    "src/features/applications/intakeReview/decideClient.ts",
    "The deciding screens' one door to their routes, for one intake's decisions, its waiting sends, its tests and an " +
      "admin's assessments, addressed by the term's id, the intake's id and an applicant's id. None lists a run's groups.",
  ],
  // ADDED (December 2026), with an admin's Flags card beside an intake's decision.
  [
    "src/features/admin/flags/flagCalls.ts",
    "The flag screens' door to the admin flag routes, reached through the Flags card an admin has beside an intake's " +
      "decision: one person's record opened, a flag added, changed or removed, addressed by the person's account id, " +
      "and the choices a new flag offers. None lists a run's groups.",
  ],
  // ADDED (December 2026), with chasing an offer nobody has answered on an intake's Offers view.
  [
    "src/features/applications/intakeReview/chaseClient.ts",
    "The Offers view's door to the routes that chase an offer: Remind, Give more time, Withdraw the offer and Remind " +
      "everyone, addressed by the intake's deciding routes and an applicant's id. None lists a run's groups.",
  ],
  // ADDED (December 2026), with email by stage on an intake's Review tab.
  [
    "src/features/applications/intakeReview/stageEmailClient.ts",
    "The email-by-stage view's one door to its routes, for one intake's five groups of applicants, a test of an email to " +
      "its decider and its send, addressed by the term's id and the intake's id. None lists a run's groups.",
  ],
  [
    "src/lib/ai/pangram.ts",
    "Pangram's client, reached through an admin's press on one application's check: it posts a text and polls a " +
      "task at Pangram's own address. It lists no run's groups.",
  ],
  // ADDED (December 2026), with the review screens of an intake.
  [
    "src/features/applications/intakeReview/reviewClient.ts",
    "The review screens' one door to their routes, for one intake's applications, its own review and who reviews " +
      "what, addressed by the term's id, the intake's id and an applicant's id. None lists a run's groups.",
  ],
  // ADDED (December 2026), with the form builder on an intake's Application form tab.
  [
    "src/features/applications/formBuilder/formBuilderClient.ts",
    "The form builder's one door to its routes, for a per-course term's sections (make, save, delete) and a " +
      "question's preview, addressed by the term's id and the section's id. None lists a run's groups.",
  ],
  // ADDED (November 2026), with Careful in Course run on a programme's Settings.
  [
    "src/features/courses/useDestroy.ts",
    "Destroying one run from Careful: the run's destroy manifest (counts, blockers and an interrupted destroy) and " +
      "its destroy route, both addressed by the one run's id. Neither lists the run's groups for anybody to read in an " +
      "order: the manifest counts them, and the destroy removes them.",
  ],
  // ADDED (November 2026), with saved templates on the Weeks tab's copy page.
  [
    "src/features/applications/weeks/SavedTemplates.tsx",
    "Saved templates on the Weeks tab's copy page: copying one template into the run's empty weeks (the apply route), " +
      "deleting one template, and saving the run's weeks as one (the course's templates route). None lists a run's groups.",
  ],
  // ADDED (November 2026), with a one-week visit to another group's session.
  [
    "src/features/courses/visit/VisitPage.tsx",
    "Arranging a one-week visit for one person: the visit route of the one person the page is for (previewed, pressed, " +
      "or called off). The sessions it offers come from the server page, already ordered by `compareGroupsByMeeting` " +
      "(`sessionChoices`); the route lists no run's groups.",
  ],
  // ADDED (November 2026), with moving somebody to another group mid-term.
  [
    "src/features/courses/staffMove/MovePage.tsx",
    "Moving one person to another group for good: the move route of the one person the page is for (previewed, then " +
      "pressed). The groups it offers come from the server page, already ordered by `compareGroupsByMeeting` " +
      "(`moveChoices`); the route lists no run's groups.",
  ],
  // ADDED (December 2026), with asking for a different group.
  [
    "src/features/applications/intakeReview/GroupAskDecision.tsx",
    "Deciding one person's ask for a different group, under Needs you: the intake's decide route for that one ask. " +
      "The groups it offers come from the server, already ordered by `compareGroupsByMeeting` (`groupAskViewsOf`); " +
      "the route lists no run's groups.",
  ],
  // ADDED (November 2026), with covering a register.
  [
    "src/features/courses/groupPage/GivePanel.tsx",
    "Giving one session to somebody, from a group's page: the cover route of the one group it is handed (previewed, " +
      "then pressed), and the run's list of approved accounts to pick from (`/runs/[runId]/facilitators`, the " +
      "Facilitators view's own picker list): one group's register, never a run's groups listed.",
  ],
  // ADDED (November 2026), with correcting a register.
  [
    "src/features/courses/registerCorrection/api.ts",
    "The presses of correcting a register: the attendance routes of the one group a sheet is open on (a line's " +
      "correction, an ask, a column's correction and its preview), one request's own routes by its id, and It " +
      "didn't happen's notice to that one group through the run's updates route: one group's register, never a " +
      "run's groups listed.",
  ],
  [
    "src/features/courses/register/CheckInCard.tsx",
    "The register's check-in card, now drawn under the register under the programme's group page too: the check-in " +
      "route of the one group it is handed, for one session: one group's check-in, never a run's groups.",
  ],
  [
    "src/features/courses/useAttendance.ts",
    "The register's own reads and writes, now drawn under the programme's group page too: the attendance route of the " +
      "one group it is handed, and its push and notes beside it: one group's register, never a run's groups.",
  ],
  [
    "src/features/courses/groupPage/ChangePanel.tsx",
    "A group's page's Change panel: the one-week change route and the regular time route of the one group it is " +
      "handed (each previewed, then pressed), and the updates route of its run for that group's notice, through one " +
      "helper that takes the address: one group's sessions, never a run's groups.",
  ],
  // ADDED (November 2026), with who has done the week and Remind.
  [
    "src/features/courses/groupPage/RemindPanel.tsx",
    "Remind, from a group's page or its facilitators' page: the Remind route of the one group it is handed, for one " +
      "week (previewed, then pressed with the count it showed): the people of one group's week, never a run's groups.",
  ],
  [
    "src/features/courses/groupPage/RoomPanel.tsx",
    "A group's page's room panel: the programme's room route for the one group it is handed (`roomPath`, built by " +
      "the page from the form's, the programme's and the group's ids): one group's room, never a run's groups.",
  ],
  // ADDED (November 2026), with a group's places and name on its page.
  [
    "src/features/courses/groupPage/PlacesPanel.tsx",
    "A group's page's places panel: the programme's places route for the one group it is handed (`placesPath`, built " +
      "by the page from the form's, the programme's and the group's ids): one group's places, never a run's groups.",
  ],
  [
    "src/features/courses/groupPage/NamePanel.tsx",
    "A group's page's name panel: the programme's name route for the one group it is handed (`namePath`, built by " +
      "the page from the form's, the programme's and the group's ids): one group's name, never a run's groups.",
  ],
  [
    "src/features/courses/feedback/FeedbackToSend.tsx",
    "Feedback to send's two presses (its test and its send), at the address built from the run id it is handed " +
      "(`base`): feedback and its emails, never a run's groups.",
  ],
  [
    "src/features/courses/feedback/FeedbackWriter.tsx",
    "Saving, changing and deleting one piece of feedback, at the feedback route built from the run id it is handed " +
      "(`base`): one piece, never a run's groups.",
  ],
  [
    "src/features/courses/weekNotes/DraftAll.tsx",
    "Draft this week's notes, one request per person at the notes' draft route built from the ids it is handed " +
      "(`route`): a draft each, never a run's groups.",
  ],
  [
    "src/features/courses/weekNotes/NoteDraftCard.tsx",
    "Save, Discard and Draft again on one person's end-of-week draft, at the notes routes built from the ids it is " +
      "handed (`base`): one draft or note, never a run's groups.",
  ],
  [
    "src/features/courses/written/RatingForTheTeam.tsx",
    "Saving and clearing the reader's own rating for the team of one written answer, at the ratings route built " +
      "from the run id it is handed (`base`): one rating, never a run's groups.",
  ],
  [
    "src/features/admin/memberNotes/PersonNotes.tsx",
    "The notes kept about one person, at the notes route under the member address, or under the programme's " +
      "address for its lead, each built from the ids it is handed: it draws notes, who reads each and the runs " +
      "a note may come from by name, and no group.",
  ],
  [
    "src/features/applications/intake/PlacementBox.tsx",
    "One person's Placement box, at the placement route under the form address it is handed: it draws " +
      "programmes in the order the person ranked them, and no group.",
  ],
  [
    "src/features/applications/intake/SecondPlaceBox.tsx",
    "One person's second place, at the second place route under the form address it is handed: it draws the " +
      "form's programmes, and no group.",
  ],
  [
    "src/features/courses/personPage/JoinedWeekControl.tsx",
    "In the group since week N on a person's page under the programme, at the address the page hands it: it draws " +
      "a list of week numbers and the person's own group is named by the page around it, so it lists no group.",
  ],
  [
    "src/features/applications/intake/PlacementPanel.tsx",
    "Reads one person's placement for the box beside their application, at the placement route under the " +
      "form address it is handed: no group is in what it draws.",
  ],
  [
    "src/features/applications/circles/Circles.tsx",
    "An admin's Circles, or the programme's lead's, at the circles route (the lead's own arranging route for the lead) " +
      "and the arrangement route and the group, place and facilitator routes under " +
      "the addresses it builds: it draws the run's groups in the order the circles route answers them, and a " +
      "suggestion's in the order the arrangement route does, each compareGroupsByMeeting's " +
      "(src/lib/applications/arrange/circles.ts, src/lib/applications/arrange/advise.ts).",
  ],
  [
    "src/features/applications/circles/AskClaude.tsx",
    "Circles' Ask Claude, at the arrangement route under the address it is handed: it lists Claude's answer and " +
      "its moves, and draws no group.",
  ],
  [
    "src/features/applications/review/AssessAllBar.tsx",
    "An admin's \"Assess the rest\" on a programme's list, at each application's assessment route under the form's " +
      "API base it is handed: Claude's and Pangram's reads of applications, never a run's groups.",
  ],
  [
    "src/features/applications/review/ProgrammeClaude.tsx",
    "An admin's Compare and Ask on a programme's list, at the programme's assessments route it is handed: " +
      "Claude's comparison of applications, never a run's groups.",
  ],
  [
    "src/features/applications/review/AssessmentBlock.tsx",
    "An admin's Claude and Pangram block on one application, at that application's assessment route under the " +
      "form's API base it is handed: one application's reads, never a run's groups.",
  ],
  [
    "src/features/courses/courseworkClaude/BestAnswersPanel.tsx",
    "Claude's best answers to one week under the Coursework tab, at the best answers route under the programme " +
      "address it builds and asked again with that same address: it draws the week's questions and the people " +
      "picked for each, and no group.",
  ],
  [
    "src/features/courses/courseworkClaude/PangramPanel.tsx",
    "An admin's Pangram on one person's page on the Coursework tab, at that person's Pangram route under the " +
      "programme address it builds: their answers with each reading, and no group.",
  ],
  [
    "src/features/applications/weeks/edit/TellDialog.tsx",
    "Telling people about a change to a live week, at the week's own tell route it builds from the run's and the " +
      "week's ids: the choices and their counts, numbers only, and the email's words; never a run's groups.",
  ],
  [
    "src/features/applications/weeks/edit/useWeekLock.ts",
    "The week's lock, at the week's own lock route it builds from the run's and the week's ids: who is editing the " +
      "week and since when; never a run's groups.",
  ],
  [
    "src/features/courses/WeekBlocksLoader.tsx",
    "The week loader's card, at the address it is handed (the run's week, or one group's own copy of it, on the " +
      "Weeks tab): it reads and saves one week's blocks, never a run's groups.",
  ],
  [
    "src/features/courses/GuideLoader.tsx",
    "The run's Start here or Glossary paste card, at that document's own route (`/runs/[runId]/guide/[doc]`, the Weeks " +
      "tab's Course documents, for an admin): it reads and saves one document on the run, never a run's groups.",
  ],
  [
    "src/features/courses/facilitatorGuide/FacilitatorGuideLoader.tsx",
    "The facilitator guide's paste card, at the guide's own route for one place in a course's guide (the Weeks " +
      "tab's guide box): it reads and saves one document, never a run's groups.",
  ],
  [
    "src/features/applications/teams/ProgrammeTeams.tsx",
    "The Teams tab's own actions (making a team, a move, removing one, the email and its test), at the address the " +
      "page hands it: teams, never a run's groups.",
  ],
  [
    "src/features/applications/overview/CertificatesSection.tsx",
    "The Certificates section's two presses (its test and its send), at the address built from the round and " +
      "programme ids it is handed (`base`): certificates and their emails, never a run's groups.",
  ],
  [
    "src/features/applications/review/ReviewScreen.tsx",
    "The review screen's own routes, under the round's admissions address it is handed (`apiBase`): they read " +
      "applications, reviews and review settings, never a run's groups.",
  ],
  [
    "src/features/applications/review/AccessRequirementsBlock.tsx",
    "An application's access requirements, under the same admissions address (`apiBase`): no group is read.",
  ],
  [
    "src/features/applications/review/ApplicationsBoard.tsx",
    "The Applications tab's list actions, at the address the page hands it (`apiPath`): applications and " +
      "decisions, never a run's groups.",
  ],
  [
    "src/features/applications/editor/editorClient.ts",
    "The form editor's calls (`call(url)`), to the form, its question sets, its programmes and their roles under " +
      "`/api/admissions/forms`: programmes and questions, never a run's groups.",
  ],
  [
    "src/features/applications/freedPlaces/FreedPlacesBoard.tsx",
    "Posts an offer and its test (`post(path)`) to the programme's freed places routes; the groups it offers are " +
      "the ones the page's loader lists, which `timedGroupsOf` orders with the comparator.",
  ],
  [
    "src/features/applications/times/TimesActions.tsx",
    "The Times view's two writes (`send(url)`), to the programme's own routes under " +
      "`.../programmes/[programmeId]/groups`: one group's day and start, or a new group. Each names one group or " +
      "none and lists none; the groups the view lists are the picture's, which orders them with the comparator.",
  ],
  [
    "src/features/applications/groups/GroupFacilitators.tsx",
    "The Facilitators view's asks, their test and Remind (`post(url)`), to the programme's own routes under " +
      "`.../programmes/[programmeId]/facilitators`: each names one group of the ones the view's read listed, and " +
      "lists none.",
  ],
  [
    "src/features/courses/courseMutations.ts",
    "Reached from the Facilitators view for `setGroupFacilitators` alone, which posts one group's facilitators " +
      "(`postJson(url)`); its other calls are the course editor's, not a programme page's.",
  ],
  [
    "src/features/courses/weekly/sharedNotesWrites.ts",
    "Reached from the Attendance tab, where a group's shared notes are drawn inside the live writes: a note added or " +
      "deleted, each addressed by one group's id through one helper (base(groupId)). Neither lists a run's groups.",
  ],
  [
    "src/features/courses/excused/api.ts",
    "Reached from the Attendance tab through the live writes, which hand on the person's own request presses: asking to be " +
      "excused and the request routes' decisions, each a POST addressed by one group's or one request's id through one " +
      "sender (send(url, body)). None lists a run's groups.",
  ],
  // ADDED (December 2026), with Suggest groups on an intake's placing board.
  [
    "src/features/applications/groups/SuggestGroups.tsx",
    "Suggest groups' reads and presses through one helper (call(path, method, body)): the suggestion and Use these groups " +
      "(the suggest route), each addressed by the term's and the intake's ids. Neither lists a run's groups: the " +
      "suggestion's tables come from the server, in the placing reader's order.",
  ],
  [
    "src/features/applications/groups/AskElsewhere.tsx",
    "The placing board's Ask if they can get elsewhere, drawn by its panel and by Suggest groups, through one helper " +
      "(post(path, body)): the ask and its test, each a POST to the ask route addressed by the term's and the intake's ids. " +
      "Neither lists a run's groups.",
  ],
  // ADDED, with Add a facilitator on an intake's Groups tab.
  [
    "src/features/applications/groups/facilitators/FacilitatorsWithNoGroup.tsx",
    "Add a facilitator's reads and presses through one helper (post(url, body)) and the address the base names: finding an " +
      "account, the add, its test and Ask for their availability, each addressed by the term's and the intake's ids, and the " +
      "run's facilitators read for its list of people with no group. It lists no run's groups.",
  ],
  [
    "src/features/applications/intakeSetUp/FacilitatorFormCard.tsx",
    "The card Applying to facilitate on an intake's Settings tab: its reads and saves through one helper (call(url, method, body)) " +
      "to the form's route and its start-from route, addressed by the term's and the intake's ids. It reads questions and a closing " +
      "day, and lists no run's groups.",
  ],
  // ADDED, with Invite to facilitate on an intake's Groups tab.
  [
    "src/features/applications/groups/facilitators/InvitedFacilitators.tsx",
    "Invite to facilitate's reads and presses through one helper (post(url, body)) and the address the base names: finding an " +
      "account, the invitation, its test and a reminder, each addressed by the term's and the intake's ids. It reads no run's " +
      "groups: the people it lists are handed to it by the list of facilitators with no group.",
  ],
  [
    "src/features/applications/facilitate/FacilitatorDecidePanel.tsx",
    "The decision panel on one application to facilitate, and Send the email again beside it: their presses through one helper " +
      "(post(url, body)) to the decide route, the send-again route and the test route, addressed by the term's and the intake's " +
      "ids and the applicant's uid. They read nothing back but a sentence and whether the email went, and list no run's groups.",
  ],
  // ADDED (December 2026), with reading by question on an intake.
  [
    "src/features/courses/coursework/byQuestion/ByQuestionColumn.tsx",
    "Reading by question's presses through one helper (send(url, init), handed to pressInOrder in ./presses.ts): the rating " +
      "for the team and the read marks of one person's week, each addressed by the run's id. None lists a run's groups: the " +
      "column's people come from the server, ordered there.",
  ],
]);

// ---------------------------------------------------------------------------
// The walk
// ---------------------------------------------------------------------------

const rel = (file) => relative(ROOT, file).split(sep).join("/");
const read = (file) => readFileSync(file, "utf8");

function filesUnder(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) filesUnder(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** The file an `@/` or relative import names, or null when it names no TypeScript. */
function resolveImport(specifier, from) {
  const base = specifier.startsWith("@/") ? join(SRC, specifier.slice(2)) : resolve(dirname(from), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile() && /\.(ts|tsx)$/.test(candidate)) return candidate;
  }
  return null;
}

/** Every module reached from `starts` by imports that are not type-only. */
function importClosure(starts) {
  const seen = new Set();
  const stack = [...starts];
  while (stack.length > 0) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const match of read(file).matchAll(/^\s*import\s+(?!type\b)[\s\S]*?\sfrom\s+["']([^"']+)["']/gm)) {
      const specifier = match[1];
      if (!specifier.startsWith("@/") && !specifier.startsWith(".")) continue;
      const found = resolveImport(specifier, file);
      if (found) stack.push(found);
    }
  }
  return seen;
}

/** The route file an `/api/...` address names, a `${...}` part matching the one `[param]` folder there is. */
function routeFile(address) {
  const parts = address.replace(/[?#].*$/, "").split("/").filter(Boolean);
  if (parts[0] !== "api") return null;
  let dir = join(SRC, "app");
  for (const part of parts) {
    if (part.includes("${")) {
      const params = readdirSync(dir).filter((name) => /^\[[^\]]+\]$/.test(name));
      if (params.length !== 1) return null;
      dir = join(dir, params[0]);
    } else {
      dir = join(dir, part);
      if (!existsSync(dir)) return null;
    }
  }
  const file = join(dir, "route.ts");
  return existsSync(file) ? file : null;
}

/** Each fetch in a module: the route it reaches, or null when its address cannot be read. */
function fetchesIn(file) {
  const text = read(file);
  // An address built once and fetched below it: `const base = \`/api/...\``.
  const bases = new Map(
    [...text.matchAll(/const (\w+) = (?:useMemo\(\s*\(\)\s*=>\s*)?`(\/api\/[^`]+)`/g)].map((match) => [match[1], match[2]]),
  );
  const out = [];
  for (const match of text.matchAll(/\bfetch\(\s*(?:`([^`]+)`|"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$.]*))/g)) {
    let address = match[1] ?? match[2] ?? match[3] ?? null;
    if (address) {
      const leading = /^\$\{(\w+)\}/.exec(address);
      if (leading && bases.has(leading[1])) address = bases.get(leading[1]) + address.slice(leading[0].length);
    }
    out.push(address ? routeFile(address) : null);
  }
  return out;
}

/** Whether a module queries a run's groups: `courseGroups`, by name or through a constant, where `runId`. */
function queriesRunGroups(text) {
  const flat = text.replace(/\s+/g, " ");
  const constants = new Set([...flat.matchAll(/const (\w+) = "courseGroups"/g)].map((match) => match[1]));
  return [...flat.matchAll(/\.collection\(\s*("courseGroups"|\w+)\s*\)\s*\.where\(\s*"runId"/g)].some(
    (match) => match[1] === '"courseGroups"' || constants.has(match[1]),
  );
}

/** Whether a module orders groups with the one comparator. */
const ordersWithTheComparator = (text) => /\.sort\(\s*compareGroupsByMeeting\s*\)|\bcompareGroupsByMeeting\(/.test(text);

const pages = filesUnder(PROGRAMME_PAGES);
const fromPages = importClosure(pages);
const routes = new Set();
const unreadable = new Set();
for (const file of fromPages) {
  for (const route of fetchesIn(file)) {
    if (route) routes.add(route);
    else unreadable.add(rel(file));
  }
}
const reached = new Set([...fromPages, ...importClosure([...routes])]);
const readsGroups = [...reached].filter((file) => queriesRunGroups(read(file))).map(rel).sort();

describe("one order of groups on every tab of a programme's page", () => {
  test("the walk reaches the programme's pages, the routes their views fetch, and what those import", () => {
    assert.ok(pages.length > 10, `only ${pages.length} pages under the programme's folder`);
    // The routes the tabs' own views fetch that list a run's groups.
    for (const route of [
      "src/app/api/courses/runs/[runId]/allocation/route.ts",
      "src/app/api/courses/runs/[runId]/facilitators/route.ts",
    ]) {
      assert.ok([...routes].map(rel).includes(route), `${route} is not among the routes the walk reached`);
    }
    for (const lister of [
      "src/lib/courses/programmeAttendance.ts",
      "src/lib/applications/handover/timesLoad.ts",
      "src/lib/applications/freedPlaces/groups.ts",
    ]) {
      assert.ok(readsGroups.includes(lister), `${lister} was not found reading a run's groups`);
    }
  });

  test("every module that queries a run's groups orders them with the one comparator, or says why it lists none", () => {
    const problems = [];
    for (const file of readsGroups) {
      if (ordersWithTheComparator(read(join(ROOT, file)))) continue;
      const listed = READS_WITHOUT_A_LIST.get(file);
      if (!listed) {
        problems.push(
          `${file} queries a run's groups and neither orders them with compareGroupsByMeeting nor is in READS_WITHOUT_A_LIST`,
        );
        continue;
      }
      assert.ok(listed.why.length > 40, `${file}: the reason is too short to be one`);
      if (listed.orderedBy && !ordersWithTheComparator(read(join(ROOT, listed.orderedBy)))) {
        problems.push(`${file} hands its groups to ${listed.orderedBy}, which does not order them with compareGroupsByMeeting`);
      }
    }
    assert.deepEqual(problems, []);
  });

  test("the list of reads without a list is checked both ways", () => {
    for (const [file, { orderedBy }] of READS_WITHOUT_A_LIST) {
      assert.ok(readsGroups.includes(file), `${file} is listed, and the walk does not find it reading a run's groups`);
      assert.ok(!ordersWithTheComparator(read(join(ROOT, file))), `${file} orders its groups now: take it off the list`);
      if (orderedBy) assert.ok(reached.has(join(ROOT, orderedBy)), `${orderedBy} is not reached from a programme's page`);
    }
  });

  test("every fetch the walk cannot read is listed with a reason, and every listed one is still there", () => {
    assert.deepEqual([...unreadable].filter((file) => !FETCHES_IT_CANNOT_READ.has(file)).sort(), []);
    for (const [file, why] of FETCHES_IT_CANNOT_READ) {
      assert.ok(unreadable.has(file), `${file} is listed, and its fetches can all be read now: take it off the list`);
      assert.ok(why.length > 40, `${file}: the reason is too short to be one`);
    }
  });

  test("the order has one definition: no other module works out the Monday-first difference of two groups' weekdays", () => {
    const MONDAY_FIRST = /\(\(\s*[\w.]+\.weekday\s*\+\s*6\s*\)\s*%\s*7\s*\)\s*-\s*\(\(\s*[\w.]+\.weekday\s*\+\s*6\s*\)\s*%\s*7\s*\)/;
    const copies = filesUnder(SRC)
      .filter((file) => MONDAY_FIRST.test(read(file)))
      .map(rel);
    assert.deepEqual(copies, [COMPARATOR_HOME]);
    assert.match(read(join(ROOT, COMPARATOR_HOME)), /export function compareGroupsByMeeting\(/);
  });
});
