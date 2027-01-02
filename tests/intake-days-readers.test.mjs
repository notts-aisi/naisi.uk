/**
 * EVERY READER OF AN INTAKE'S FOUR DAYS SAYS WHAT IT DOES WHEN ONE IS NOT SET
 * (run via `npm test`; no emulator, no credentials).
 *
 * An intake's four days (the apply-by day, the day decisions are made by,
 * the day groups go out and week 1's first day) can each be not set, on a
 * draft and on an open intake. A page, an email or a count that reads one of
 * them and meets none must leave its sentence out (anybody outside staff) or
 * say "Not set" (staff), never print an empty day, "undefined", "Invalid
 * Date", "null", today's date, or a sentence that stops at "by" or "on".
 *
 * 1. THE READERS, BOTH WAYS. Every file in `src` whose code names one of the
 *    days (`applyBy`, `resultsBy`, `groupsGoOutOn` or `groupsOutOn`, `week1`)
 *    has a row in `READERS` saying who reads what it makes, what it does with
 *    a day not set, and why; a row whose file no longer names the days it
 *    lists fails. A file that names a day only inside a string (a key looked
 *    up at run time) is what a walk of the code cannot resolve: it is
 *    reported, and its row has to say what the string does.
 * 2. THE RUN'S FIRST DAY IN THE INTAKE'S OWN CODE. A run made the old way
 *    carries its term's first day, so reading the run's first day as the
 *    intake's week 1 is the class this file holds. Every file under the
 *    intake's own code that names the run's `startDate` is listed with what
 *    it does with it, both ways, and the one place it is read as a week 1 is
 *    the combined form's, where it is that form's own.
 *    The places that ACT on such a run for people outside staff (Publish, the
 *    register reminder, the unmarked-registers card, a lead's Remind press)
 *    and the move to Running each ask which runs wait for their intake's
 *    week 1, and are listed, both ways (2b); every job and route that dates a
 *    run's sessions itself either asks or says why it need not, both ways;
 *    a new intake's run is made with no first day, never its term's again.
 * 3. THE WORDS, AS A TABLE. Every function a row names as turning one of the
 *    days into words is called with the days missing, and every string it
 *    hands back is read for an empty day, the bad strings above, and today.
 *    The table and the rows agree both ways.
 *
 * Real: the words, the arithmetic and the readers' sources. Faked: only
 * `server-only`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { assertReadable, stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });

/** The four days by the names code gives them. The day groups go out is the run's `groupsGoOutOn`, and `groupsOutOn` on an intake's views. */
const DAY_NAMES = ["applyBy", "resultsBy", "groupsGoOutOn", "groupsOutOn", "week1"];
const DAY_TOKEN = new RegExp(`\\b(${DAY_NAMES.join("|")})\\b`, "g");

/**
 * Who reads what a file makes from the days:
 *  - `outside`: an applicant, a member, a visitor or an email to one of them;
 *  - `staff`: an admin, an intake's lead or reviewer, on a page or a refusal;
 *  - `both`: a reader whose words reach both;
 *  - `none`: nobody reads words from it (it stores, parses, carries or compares the days);
 *  - `not-an-intake`: the name is another thing's (an AI survey's, a combined form's window).
 */
const AUDIENCES = new Set(["outside", "staff", "both", "none", "not-an-intake"]);

/**
 * EVERY FILE IN `src` WHOSE CODE NAMES ONE OF THE DAYS. `days` are the names
 * its code uses; `says` is what it does when the day is not set; `words`
 * names the functions (`file#name`) that turn one of the days into words and
 * are called in the table below; `byString`, for a file that names a day
 * only inside a string, says what that string does.
 */
const READERS = {
  // ---- The intake's own model, storage, parsing and writing: nobody reads words from these ----
  "src/lib/applications/intakes/model.ts": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "none",
    says: "types each day as a value or null: null is not set",
    why: "the stored shape of an intake's entry and its view; it draws nothing",
  },
  "src/lib/applications/intakes/normalise.ts": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "none",
    says: "reads a missing or unreadable day as null, and marks a stored date nobody can read so the intake reads closed",
    why: "the normaliser every reader of an intake's entry goes through",
  },
  "src/lib/applications/intakes/parse.ts": {
    days: ["applyBy", "groupsOutOn", "resultsBy", "week1"],
    audience: "none",
    says: "takes null as clearing a day and a missing key as leaving it; refuses a day that is not a whole date",
    why: "parses a change to an intake before the writer asks anything of it",
  },
  "src/lib/applications/intakes/write.ts": {
    days: ["applyBy", "groupsGoOutOn", "groupsOutOn", "resultsBy", "week1"],
    audience: "staff",
    says:
      "makes a new intake with none of the four and its run with no first day, opens it with only the apply-by day, refuses a set week 1 being cleared, and compares only days that are set (daysOutOfOrder); its refusals are a lead's or an admin's to read",
    why: "the writer of an intake and of the day its groups go out (the run's first day it makes is held in section 2b)",
  },
  "src/lib/applications/intakes/weekOneWait.ts": {
    days: ["week1"],
    audience: "none",
    says:
      "a run whose intake has no week 1 set is in the set it hands back: Publish reads that run as having no first day and refuses, and the two register jobs skip it",
    why: "the one place Publish and the register jobs learn which runs wait for their intake's week 1 (section 2 lists who asks it)",
  },
  "src/lib/applications/intakes/dayOrder.ts": {
    days: ["groupsOutOn", "resultsBy", "week1"],
    audience: "staff",
    says: "a day that is not set is never compared, so any one, two or three of the four are in order",
    why: "the order of the four days and its refusals, shared by the writer, the Groups tab and the Dates form",
  },
  "src/lib/applications/intakes/view.ts": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "none",
    says: "hands each day on as stored, null when not set; a combined form's week 1 is its own run's first day",
    why: "the one intake shape for both kinds of term; it draws nothing",
  },
  "src/lib/applications/intakes/formState.ts": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "staff",
    says: "an empty box is no day; week 1 emptied once set is sent as null and the writer refuses it in its words",
    why: "the older intake form on a course's own admin page (Add to a term, the intake's tab)",
    byString: "names the fields a refusal belongs to (`about(\"week1\")`), to put the writer's sentence under the right box",
  },
  "src/features/courses/IntakeFields.tsx": {
    days: ["resultsBy", "week1"],
    audience: "staff",
    says: "date boxes, empty while a day is not set",
    why: "the fields of that older form",
    byString: "names the field each refusal belongs to (`about(\"applyBy\")`, `about(\"week1\")`)",
  },

  // ---- Where an intake stands: staff ----
  "src/lib/applications/intakes/stands.ts": {
    days: ["applyBy", "groupsGoOutOn", "resultsBy", "week1"],
    audience: "staff",
    says:
      "reads no run calendar while week 1 is not set (dated); leaves a missing day out of the head and the sentence; the milestone line says Not set; with no decisions day the stage follows what has been sent",
    why: "the stage, the head, the milestone line and the sentence every page of an intake shares",
    words: [
      "src/lib/applications/intakes/stands.ts#headLineOf",
      "src/lib/applications/intakes/stands.ts#lineSentenceOf",
      "src/lib/applications/intakes/stands.ts#milestonesOf",
      "src/lib/applications/intakes/stands.ts#reviewerHeadLineOf",
      "src/lib/applications/intakes/stands.ts#nextWeekStartsWords",
    ],
    byString: "names days in the types it picks from its own facts (`Pick<StandsFacts, \"week1\">`)",
  },
  "src/lib/applications/intakes/home/standing.ts": {
    days: ["applyBy", "groupsGoOutOn", "resultsBy", "week1"],
    audience: "none",
    says: "hands each day on as stored, null when not set; stands.ts decides what is said",
    why: "reads the facts where an intake stands is worked out from",
  },
  "src/lib/applications/intakes/home/load.ts": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "staff",
    says: "the home's What applicants will see rows say Not set for each missing day; This week comes only from a week under way",
    why: "an intake's home, for its lead and admins",
  },
  "src/lib/applications/intakes/panel.ts": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "staff",
    says: "each day's words are null when not set, and the intake's tab on the course's admin page draws Not set",
    why: "the intake's tab on a course's own admin page",
    words: ["src/lib/applications/intakes/panel.ts#intakePanelOf"],
  },

  // ---- Setting an intake up: staff ----
  "src/lib/applications/intakes/setUp/model.ts": {
    days: ["applyBy", "groupsOutOn", "resultsBy", "week1"],
    audience: "staff",
    says: "Settings' Dates rows say Not set for each missing day; a part's dates are left out with no week 1",
    why: "the guided page's and Settings' view of an intake",
    words: ["src/lib/applications/intakes/setUp/model.ts#datesRows", "src/lib/applications/intakes/setUp/model.ts#partDatesWords"],
    byString: "names week 1 in the type it picks from its own view (`Pick<SetUpView, \"week1\" | \"plan\">`)",
  },
  "src/lib/applications/intakes/setUp/steps.ts": {
    days: ["applyBy", "groupsOutOn", "resultsBy", "week1"],
    audience: "staff",
    says: "the Dates step is To do until all four are set, its detail leaves each missing day out (or says No dates are set yet), and opening waits for the apply-by and decisions-by days, each named as a step to do",
    why: "the guided page's steps and the home's checklist",
    words: ["src/lib/applications/intakes/setUp/steps.ts#stepsOf"],
  },
  "src/lib/applications/intakes/setUp/load.ts": {
    days: ["applyBy", "groupsGoOutOn", "groupsOutOn", "resultsBy", "week1"],
    audience: "none",
    says: "hands each day on as stored, null when not set",
    why: "reads the guided page's and Settings' view",
  },
  "src/lib/applications/intakes/setUp/datesForm.ts": {
    days: ["applyBy", "groupsOutOn", "resultsBy", "week1"],
    audience: "staff",
    says: "an empty box is no day; week 1 emptied once set refuses the whole save in the writer's words",
    why: "the Dates form the guided page and Settings share",
    byString: "names days in the types it picks from the view (`Pick<SetUpView, \"applyBy\" | ...>`)",
  },
  "src/lib/applications/intakes/setUp/startFrom.ts": {
    days: ["applyBy", "groupsGoOutOn", "groupsOutOn", "resultsBy", "week1"],
    audience: "staff",
    says: "moves on only the days the source set, and sends nothing for a day the source left empty",
    why: "Start from another term, whose dates are then left to be said right",
    byString: "names days in the types it picks from an entry and a run",
  },
  "src/features/applications/intakeSetUp/DatesFields.tsx": {
    days: ["resultsBy", "week1"],
    audience: "staff",
    says: "date boxes, empty while a day is not set; the weeks' days are left out with no week 1",
    why: "the Dates form's fields",
    byString: "names the boxes it hands to the form's change (`dateTyped(\"week1\")`)",
  },
  "src/features/applications/intakeSetUp/IntakeSettings.tsx": {
    days: ["groupsOutOn"],
    audience: "staff",
    says: "the line about people promised the day is drawn only with a day set",
    why: "an intake's Settings",
  },

  // ---- Deciding and offering: staff, and the offer's email and page: outside ----
  "src/lib/applications/intakes/apply/offerDays.ts": {
    days: ["groupsGoOutOn", "week1"],
    audience: "both",
    says: "a place is refused without a day for groups to go out, in words naming the day and where to set it; a first send is refused without week 1 (`weekOneFirst`) in the same shape; a reminder's week 1 is \"\" when not set and its sentence is left out",
    why: "the days a place offered names, for the deciding pages, the email and the person's page",
    words: ["src/lib/applications/intakes/apply/offerDays.ts#offerPromise", "src/lib/applications/intakes/apply/offerDays.ts#placeByDay"],
  },
  "src/lib/applications/intakes/decide/offerGroup.ts": {
    days: ["week1"],
    audience: "outside",
    says: "a place that names a group says week 1 only when it is set (its email then says only that this is their group); every first send of one is refused without week 1 first (groupPlaceRefusalNow), a reminder or more time is not",
    why: "the days a place that names a group is emailed with; the email is the person's",
  },
  "src/lib/applications/intakes/decide/placeDays.ts": {
    days: ["groupsGoOutOn", "week1"],
    audience: "staff",
    says: "a first send asks offerPromise and then weekOneFirst, so with no groups-out day or no week 1 Ready to send says why a place cannot go; a send that may have reached the person keeps the days it stored",
    why: "the days of a place, now and as sent",
  },
  "src/lib/applications/intakes/decide/read.ts": {
    days: ["groupsGoOutOn", "week1"],
    audience: "staff",
    says: "with no groups-out day the place is refused in offerPromise's words; week 1 is said only when set",
    why: "Ready to send and the offers view",
  },
  "src/lib/applications/intakes/decide/sendOne.ts": {
    days: ["groupsGoOutOn", "week1"],
    audience: "outside",
    says: "sends no place without a groups-out day or without week 1, each refused in the sentence that says where to set it; stores week 1 on the send",
    why: "sends one place; the email is the person's",
  },
  "src/lib/applications/intakes/decide/resend.ts": {
    days: ["groupsGoOutOn", "week1"],
    audience: "outside",
    says: "keeps the days the first send promised; week 1 only when it was set",
    why: "sends the email of a place again",
    byString: "names the fields of a send's entry it may restore (`\"week1\"`)",
  },
  "src/lib/applications/intakes/decide/remind.ts": {
    days: ["groupsGoOutOn", "week1"],
    audience: "outside",
    says: "a reminder names the days its place promised, through offerPromise; week 1 only when set",
    why: "the reminder of a place not answered yet",
    byString: "names the fields it reads off the offer (`Pick<..., \"groupsBy\" | \"week1\">`)",
  },
  "src/lib/applications/intakes/decide/groupRemind.ts": {
    days: ["week1"],
    audience: "staff",
    says: "refuses a group reminder while week 1 has no day (weekOneFirst), in the sentence that says where to set it, since the group email names the first session",
    why: "the reminder of a group answer, refused to the intake's lead or an admin",
  },
  "src/lib/applications/intakes/decide/chase.ts": {
    days: ["week1"],
    audience: "staff",
    says: "carries the week 1 the last send stored, null when none",
    why: "what the chase of a place reads",
  },
  "src/lib/applications/intakes/decide/words.ts": {
    days: ["week1"],
    audience: "outside",
    says: "the offer's opening sentence leaves out when the course starts while week 1 is \"\"",
    why: "the words of every outcome email",
    words: ["src/lib/applications/intakes/decide/words.ts#outcomeLines"],
  },
  "src/lib/email/intakeOutcome.ts": {
    days: ["week1"],
    audience: "outside",
    says: "draws the offer's lines from outcomeLines, and refuses to draw an offer with no promised day",
    why: "the outcome email itself",
  },
  "src/lib/applications/intakes/review/decision.ts": {
    days: ["week1"],
    audience: "none",
    says: "reads the week 1 a send stored, null when none",
    why: "the normaliser of a decision's sends",
  },
  "src/lib/applications/intakes/review/earlyRound.ts": {
    days: ["applyBy", "resultsBy"],
    audience: "staff",
    says: "draws nothing before the apply-by day has passed, and leaves the decisions day out when it is not set",
    why: "the early round's head on Review",
  },
  "src/lib/applications/intakes/review/earlyRoundWords.ts": {
    days: ["applyBy", "resultsBy"],
    audience: "staff",
    says: "\"Decisions by\" is left out with no decisions day",
    why: "the early round's lines",
    words: ["src/lib/applications/intakes/review/earlyRoundWords.ts#earlyRoundLines"],
  },

  // ---- A place given by hand: staff refusals, and the person's email and page: outside ----
  "src/lib/applications/intakes/byHand/add.ts": {
    days: ["groupsGoOutOn", "week1"],
    audience: "both",
    says: "no place is given while week 1 is not set, refused in the sentence that says where to set it; the email and the page name week 1 only while it is to come, and an email before the groups go out needs a groups-out day to come, else it is refused saying where to set it",
    why: "a place given by hand on an intake's People tab: its refusals to staff, and the facts its email and the person's page say",
  },
  "src/lib/applications/intakes/byHand/words.ts": {
    days: ["week1"],
    audience: "outside",
    says: "\"Week 1 starts on {day}.\" is left out when the place carries no day",
    why: "the sentences of a place given by hand, its email and the person's own page",
    words: ["src/lib/applications/intakes/byHand/words.ts#addedSentences"],
  },
  "src/lib/applications/intakes/byHand/emailTest.ts": {
    days: ["week1"],
    audience: "staff",
    says: "a fixed sample day in the test sent to the sender's own address, never an intake's, so never missing",
    why: "the test of the email of a place given by hand",
  },

  // ---- When people are free: staff refusals, and the person's page and email ----
  "src/lib/applications/intakes/whenFree/ask.ts": {
    days: ["groupsGoOutOn"],
    audience: "staff",
    says: "asking is refused with no day, in words naming the day and where to set it",
    why: "whether the When you're free email can go",
    words: ["src/lib/applications/intakes/whenFree/ask.ts#askDayOf"],
  },
  "src/lib/applications/intakes/whenFree/read.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "the day a person is placed by is null with no day, and their page leaves the sentence out",
    why: "the person's When you're free page",
  },
  "src/lib/applications/intakes/whenFree/view.ts": {
    days: ["groupsGoOutOn"],
    audience: "staff",
    says: "the view's Ask shows the refusal in place of the button with no day",
    why: "the Groups tab's When people are free view",
  },
  "src/lib/applications/intakes/apply/freePage.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "the day a person is placed by is null with no day, and the page draws no sentence for it",
    why: "the person's own page to say when they are free",
  },
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask/route.ts": {
    days: ["groupsGoOutOn"],
    audience: "staff",
    says: "refuses the send with no day, in askDayOf's words",
    why: "the route that sends When you're free",
  },
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/remind/route.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "the reminder says \"until we email your group\" with no day",
    why: "the reminder to say when you are free",
    words: ["src/lib/courses/getReady/words.ts#composeFreeReminder"],
  },

  // ---- The applicant's own pages, and the public course page: outside ----
  "src/lib/applications/intakes/apply/mine.ts": {
    days: ["week1"],
    audience: "outside",
    says: "hands the intake's week 1 on to the outcome card, null when not set",
    why: "the person's own application page",
  },
  "src/lib/applications/intakes/apply/ownOutcome.ts": {
    days: ["week1", "groupsGoOutOn"],
    audience: "outside",
    says:
      "week 1's words are null when not set; the run's day groups go out is handed to `placeByDay` (null when not set), " +
      "which says the group is confirmed by email with no day to come",
    why: "what the person's outcome card is told, the day of their group by the reader Your session asks",
  },
  "src/features/applications/applyIntake/OutcomeCard.tsx": {
    days: ["week1"],
    audience: "outside",
    says: "the offer's lead sentence leaves out when the course starts",
    why: "the person's outcome card",
    words: ["src/features/applications/applyIntake/outcomeWords.ts#offerLead"],
  },
  "src/features/applications/applyIntake/outcomeWords.ts": {
    days: ["week1"],
    audience: "outside",
    says: "with no week 1, the welcome alone",
    why: "the outcome card's words",
    words: ["src/features/applications/applyIntake/outcomeWords.ts#offerLead"],
  },
  "src/lib/applications/intakes/apply/view.ts": {
    days: ["applyBy"],
    audience: "outside",
    says: "the apply-by words are null when not set",
    why: "what the application form is told",
  },
  "src/lib/applications/intakes/apply/props.ts": {
    days: ["applyBy"],
    audience: "none",
    says: "types the apply-by words as text or null",
    why: "the application form's props",
  },
  "src/features/applications/applyIntake/IntakeApply.tsx": {
    days: ["applyBy"],
    audience: "outside",
    says: "draws the apply-by line only when set, and the late note without a day",
    why: "the application form",
    words: ["src/features/applications/applyIntake/words.ts#lateNote"],
  },
  "src/lib/applications/intakes/apply/store.ts": {
    days: ["applyBy"],
    audience: "none",
    says: "with no apply-by day no application is counted after the deadline; an intake opens only with the day, so an open one has it",
    why: "saves and sends an application",
  },
  "src/lib/applications/intakes/public.ts": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "outside",
    says: "hands each day on as stored, null when not set, and the run's first day never as week 1",
    why: "the public reader of per-course terms",
  },
  "src/features/courses/perCourse/PerCoursePage.tsx": {
    days: ["applyBy", "resultsBy", "week1"],
    audience: "outside",
    says: "marks no week as this week with no week 1; the apply block says what applyView says",
    why: "the public course page of an intake",
  },
  "src/features/courses/perCourse/applyState.ts": {
    days: ["applyBy", "resultsBy"],
    audience: "outside",
    says: "\"Applications open\" with no apply-by day, and Hear back by left out with no decisions day; with no apply-by day the decisions day is told as it always was",
    why: "the public course page's apply block",
    words: [
      "src/features/courses/perCourse/applyState.ts#applyView",
      "src/features/courses/perCourse/applyState.ts#hearBackWords",
      "src/features/courses/perCourse/applyState.ts#hearBackFor",
    ],
  },
  "src/features/courses/perCourse/intakeWords.ts": {
    days: ["applyBy"],
    audience: "outside",
    says: "\"Open\" with no apply-by day",
    why: "a course's card on the public courses page",
    words: ["src/features/courses/perCourse/intakeWords.ts#stateLineOf"],
    byString: "names the apply-by day in the type it picks from a public intake",
  },
  "src/features/courses/perCourse/timelineWords.ts": {
    days: ["week1"],
    audience: "outside",
    says: "no week is this week with no week 1 (a number or null, never words)",
    why: "the public course page's weeks",
  },

  // ---- The course hub, on an intake's run and a combined form's ----
  "src/lib/courses/groupsGoOut.ts": {
    days: ["groupsGoOutOn"],
    audience: "both",
    says: "a day not set, or one gone, is null, and every sentence built on it is said without a day",
    why: "the one reader of the day groups go out as words",
    words: [
      "src/lib/courses/groupsGoOut.ts#groupsGoOutDay",
      "src/lib/courses/groupsGoOut.ts#groupEmailComingWords",
      "src/lib/courses/groupsGoOut.ts#weekOneOpenWords",
      "src/lib/courses/groupsGoOut.ts#freeUntilWords",
    ],
  },
  "src/lib/courses/groupsGoOutRead.ts": {
    days: ["groupsGoOutOn"],
    audience: "none",
    says: "reads the run's day, null when not set",
    why: "the hub head's read of a combined form's day",
  },
  "src/lib/firestore/courses.ts": {
    days: ["groupsGoOutOn"],
    audience: "none",
    says: "reads a day that is not a whole date as null",
    why: "the run's normaliser",
  },
  "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/sessions/page.tsx": {
    days: ["groupsGoOutOn"],
    audience: "staff",
    says: "an empty box, and no line about people promised the day",
    why: "the Groups tab's When groups go out card",
  },
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups-go-out/route.ts": {
    days: ["groupsGoOutOn"],
    audience: "staff",
    says: "clearing the day is allowed; on an intake a day out of order with its set days is refused in the writer's words",
    why: "the route the Groups tab's card saves through",
  },
  "src/lib/courses/getReady/read.ts": {
    days: ["groupsGoOutOn"],
    audience: "staff",
    says: "the lede leaves out each day not set; reads a combined form only (`loadForm`)",
    why: "Get ready for week 1, a combined form's page",
    words: ["src/lib/courses/getReady/words.ts#getReadyLede"],
  },
  "src/lib/courses/weekOne/cards.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "Home's card says the group email is coming without a day",
    why: "Home's week 1 card for somebody holding a place, from a combined form's place (`weekOneDoorFor` reads forms only)",
  },
  "src/lib/courses/weekOne/door.ts": {
    days: ["groupsGoOutOn"],
    audience: "none",
    says: "hands the run's day on, null when not set",
    why: "who may open week 1 before groups go out, a combined form's place",
  },
  "src/lib/courses/placeNoGroup/door.ts": {
    days: ["groupsGoOutOn"],
    audience: "none",
    says: "hands the run's day on, null when not set",
    why: "who may open a course of a per-course term with a place and no group yet, and the place it hands on",
  },
  "src/lib/courses/placeNoGroup/words.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "with no day to come (none on the offer, none set on the run, or both gone), Your session says the group is confirmed by email",
    why: "Your session, on the course's home, a week's page and Home, for somebody with a place and no group yet",
    words: ["src/lib/courses/placeNoGroup/words.ts#yourSessionLine"],
  },
  "src/app/api/courses/runs/[runId]/overview/route.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "\"Week 1 is open now.\" and, on a fellowship, \"You’ll hear your group and when it meets once groups go out.\", with no day (`weekOneOpenWords`)",
    why: "the member's course overview before groups go out, a combined form's place",
  },
  "src/lib/applications/status/whenFree.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "\"You can change it until we email your group.\" with no day",
    why: "a combined form's When you're free card",
  },

  // ---- Not an intake's day ----
  "src/features/courses/ctaRound.ts": {
    days: ["applyBy"],
    audience: "not-an-intake",
    says: "null once the combined form has closed or has no close; the button then says it without a day",
    why: "a combined form's window on its course pages: its close, not an intake's apply-by day",
  },
  "src/features/courses/CourseCTA.tsx": {
    days: ["applyBy"],
    audience: "not-an-intake",
    says: "\"Applications are open for <course>.\" with no day",
    why: "a combined form's call to action",
  },
  "src/lib/aiSurvey/types.ts": {
    days: ["resultsBy"],
    audience: "not-an-intake",
    says: "a survey's own field, never an intake's day",
    why: "the AI at Nottingham survey's types; nothing about an intake",
  },
  "src/content/aiSurvey/definition.ts": {
    days: [],
    audience: "not-an-intake",
    says: "a survey's own wording",
    why: "the AI at Nottingham survey's definition",
    byString: "a key of the survey's own, never read off an intake",
  },
  // ---- Inviting somebody to facilitate ----
  "src/lib/courses/facilitating/coFacilitatorAnswer.ts": {
    days: ["groupsGoOutOn"],
    audience: "outside",
    says: "nothing to the person: the place their answer gives records the groups-out day as the day their group was promised by only while it is set and to come (the add by hand's own rule), and none otherwise; the answer is never refused for it",
    why: "the person's own answer to an offer to co-facilitate, which gives somebody with no place an ordinary place as a place given by hand is",
  },
  "src/lib/courses/facilitating/invite.ts": {
    days: ["week1"],
    audience: "both",
    says: "no invitation goes while week 1 is not set, refused in the by-hand add's sentence that says where to set it; the email names week 1's day only once it is set",
    why: "an invitation to facilitate on an intake's Facilitators view: its refusals to staff, and the day its email says",
  },
  "src/lib/courses/facilitating/invitationPage.ts": {
    days: ["week1"],
    audience: "outside",
    says: "with no week 1 the line under the page's heading leaves out the weeks and the day and says its last sentence alone",
    why: "the person's own page for an invitation to facilitate",
  },
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/test/route.ts": {
    days: ["week1"],
    audience: "staff",
    says: "with no week 1 the test to its sender is drawn with the sample's day",
    why: "the test of the invitation to facilitate, to the person who presses it",
  },
  "src/lib/applications/intakes/byHand/invitationTest.ts": {
    days: ["week1"],
    audience: "staff",
    says: "hands the test route week 1 as stored, a day or null; the route draws the sample's day for null",
    why: "who may send the test of the invitation to facilitate, and the course it is drawn for",
  },
};

/** Every file whose code names a day, with the days it names, and every one that names a day only in a string. */
function walk() {
  const named = new Map();
  const onlyStrings = new Map();
  for (const file of walkSource(SRC)) {
    const source = readFileSync(file, "utf8");
    const literals = [];
    const code = stripSource(source, { literals });
    const days = new Set([...code.matchAll(DAY_TOKEN)].map((match) => match[1]));
    const strings = new Set(literals.filter((literal) => DAY_NAMES.includes(literal)));
    if (days.size > 0) {
      assertReadable(source, code, rel(file), assert);
      named.set(rel(file), { days: [...days].sort(), strings: [...strings].sort() });
    } else if (strings.size > 0) {
      onlyStrings.set(rel(file), [...strings].sort());
    }
  }
  return { named, onlyStrings };
}

const found = walk();

describe("1. every reader of an intake's four days, both ways", () => {
  test("the walk sees the readers it has always seen", () => {
    assert.ok(found.named.size >= 50, `only ${found.named.size} files name a day: the walk has stopped seeing them`);
    for (const known of ["src/lib/applications/intakes/stands.ts", "src/lib/applications/intakes/write.ts", "src/features/courses/perCourse/applyState.ts"]) {
      assert.ok(found.named.has(known), known);
    }
  });

  test("every file whose code names a day has a row, and every row's file names exactly the days it lists", () => {
    const listed = Object.keys(READERS).filter((file) => READERS[file].days.length > 0);
    const missing = [...found.named.keys()].filter((file) => !READERS[file]);
    assert.deepEqual(missing, [], "these files read one of an intake's days and say nothing of what they do when it is not set: add a row to READERS");
    const gone = listed.filter((file) => !found.named.has(file));
    assert.deepEqual(gone, [], "these rows name days their files no longer name in code: take the row out or mend its days");
    for (const file of listed) {
      assert.deepEqual([...READERS[file].days].sort(), found.named.get(file).days, `${file}: the row's days are not the ones its code names`);
    }
  });

  test("every row says who reads it, what it does with a day not set, and why", () => {
    for (const [file, row] of Object.entries(READERS)) {
      assert.ok(existsSync(join(REPO_ROOT, file)), `${file} is not there`);
      assert.ok(AUDIENCES.has(row.audience), `${file}: who reads it is one of ${[...AUDIENCES].join(", ")}`);
      assert.ok(typeof row.says === "string" && row.says.length > 20, `${file} needs what it does with a day not set`);
      assert.ok(typeof row.why === "string" && row.why.length > 15, `${file} needs its reason`);
      if (row.audience === "outside" || row.audience === "both") {
        assert.doesNotMatch(row.says, /\bNot set\b/, `${file}: "Not set" is said to staff alone; a reader outside staff leaves the sentence out`);
      }
    }
  });

  test("what the walk cannot resolve is reported: a day named only in a string has a row that says what the string does", () => {
    const unresolved = [...found.onlyStrings.keys()].filter((file) => !READERS[file]?.byString);
    assert.deepEqual(unresolved, [], "these files name one of an intake's days only inside a string, which a walk of the code cannot follow: add a row with `byString`");
    for (const [file, row] of Object.entries(READERS)) {
      if (row.days.length === 0) {
        assert.ok(found.onlyStrings.has(file), `${file} has no days and names none in a string: take the row out`);
      }
      if (row.byString) {
        const strings = row.days.length === 0 ? found.onlyStrings.get(file) : found.named.get(file)?.strings;
        assert.ok(strings && strings.length > 0, `${file} says it names a day in a string, and names none`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 2. The run's first day in the intake's own code
// ---------------------------------------------------------------------------

/** The intake's own code: where an intake is read, set up, applied to and decided. */
const INTAKE_TREES = [
  "src/lib/applications/intakes",
  "src/features/applications/intakeHome",
  "src/features/applications/intakeSetUp",
  "src/features/applications/intakeReview",
  "src/features/applications/applyIntake",
  "src/features/courses/perCourse",
];

/** Every file there that names a run's `startDate`, and what it does with it. Never read as an intake's week 1. */
const RUN_START_READERS = {
  "src/lib/applications/intakes/view.ts": "a combined form's week 1 is its run's own first day; a per-course intake's is its own entry's, and the run's is handed in only for its status",
  "src/lib/applications/intakes/stands.ts": "reads the run's calendar only through `dated`, which empties it while the intake's own week 1 is not set",
  "src/lib/applications/intakes/write.ts": "makes a new intake's run with no first day (`NEW_INTAKE_RUN_START`), and writes a saved week 1 onto the run",
  "src/lib/applications/intakes/home/standing.ts": "hands the run's first day to the intake's view for its status and to stands.ts, which reads it through `dated`",
  "src/lib/applications/intakes/setUp/load.ts": "hands the run to the intake's view for its status; the view's week 1 is the entry's",
  "src/lib/applications/intakes/load.ts": "hands each run to the intake's view for its status",
  "src/lib/applications/intakes/public.ts": "hands each run to the intake's view for its status; the visitor is told the entry's week 1",
  "src/lib/applications/intakes/apply/context.ts": "hands the run to the intake's view for its status",
  "src/lib/applications/intakes/apply/store.ts": "hands each run to the intake's view for its status",
};

const START_TOKEN = /\bstartDate\b/;

describe("2. the run's first day is never an intake's week 1", () => {
  test("every file of the intake's own code that names a run's first day is listed, both ways, with what it does", () => {
    const named = [];
    for (const tree of INTAKE_TREES) {
      const dir = join(REPO_ROOT, tree);
      if (!existsSync(dir)) continue;
      for (const file of walkSource(dir)) {
        const source = readFileSync(file, "utf8");
        if (START_TOKEN.test(stripSource(source))) named.push(rel(file));
      }
    }
    assert.deepEqual(named.sort(), Object.keys(RUN_START_READERS).sort(), "a file of the intake's own code reads a run's first day: say what it does with it here, and never read it as the intake's week 1");
    for (const [file, why] of Object.entries(RUN_START_READERS)) assert.ok(why.length > 30, `${file} needs its reason`);
  });

  test("the one reading of a run's first day as week 1 is a combined form's, and stands.ts reads the run's calendar only through `dated`", () => {
    const view = stripSource(readFileSync(join(REPO_ROOT, "src/lib/applications/intakes/view.ts"), "utf8"));
    const perCourse = view.slice(view.indexOf("const { term } = read;"));
    assert.match(perCourse, /week1:\s*entry\.week1,/, "a per-course intake's week 1 is its own entry's");
    assert.doesNotMatch(perCourse, /week1:[^,]*startDate/, "a per-course intake's week 1 is never its run's first day");
    const stands = stripSource(readFileSync(join(REPO_ROOT, "src/lib/applications/intakes/stands.ts"), "utf8"));
    for (const name of ["stageOf", "weekOf", "milestonesOf", "headLineOf", "lineSentenceOf"]) {
      const at = stands.indexOf(`export function ${name}(`);
      assert.ok(at !== -1, name);
      assert.match(stands.slice(at, at + 200), /const facts = dated\(given\);/, `${name} reads the run through dated`);
    }
    for (const name of ["nextWeekOf", "nextWeekWords"]) {
      const at = stands.indexOf(`function ${name}(`);
      assert.match(stands.slice(at, at + 200), /const run = dated\(facts\)\.run;/, `${name} reads the run through dated`);
    }
    const weekOne = stands.slice(stands.indexOf("export function weekOneDay("));
    assert.match(weekOne.slice(0, 200), /if \(!isSet\(facts\.week1\)\) return null;/, "week 1 is null while the intake's own is not set");
  });
});

/**
 * EVERY PLACE THAT ACTS ON A RUN FOR PEOPLE OUTSIDE STAFF AND ASKS WHETHER ITS
 * INTAKE'S WEEK 1 IS SET, by the one question (`readRunsAwaitingWeekOne`),
 * both ways: a new caller says what it stops, and an entry whose file no
 * longer asks fails.
 */
const WEEK_ONE_STOPS = {
  "src/lib/courses/allocationPublish.ts":
    "Publish: a run waiting for its intake's week 1 is read with no first day, so no email names a session, and every press is refused in the sentence that says where week 1 is set",
  "src/lib/scheduler/jobs/registerReminders.ts":
    "the register reminder skips a run waiting for its intake's week 1, so no facilitator is chased about a session dated from a day nobody set",
  "src/lib/scheduler/jobs/unmarkedRegisters.ts":
    "the unmarked-registers card skips a run waiting for its intake's week 1, so no lead or admin is given a card about such a session",
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/registers/remind/route.ts":
    "a lead's or an admin's Remind press is refused on a run waiting for its intake's week 1, so no facilitator is emailed about a session dated from a day nobody set",
  "src/app/api/courses/runs/[runId]/status/route.ts":
    "a run waiting for its intake's week 1 is never moved to Running (nor stepped through it), so the intake's Dates never take that week 1 as fixed before anybody set it",
};

/**
 * EVERY JOB AND ROUTE THAT DATES A RUN'S SESSIONS ITSELF, both ways: a file
 * under `src/lib/scheduler/jobs` or `src/app/api` whose code names
 * `resolveSessions`, `groupSessions` or `sessionInstants` either asks which
 * runs wait (a key of WEEK_ONE_STOPS) or is listed here with why it need not.
 * A new job or route that dates sessions and asks nothing fails until it says
 * which.
 *
 * ITS LIMIT, said rather than hidden: the walk sees a file that names one of
 * the three itself. A job or route that dates sessions only through another
 * helper (`currentWeekFor`, `runEndOf`, a sender in `src/lib` that dates its
 * own) is not seen, and neither is a sender in `src/lib` that a route calls
 * without naming the three. Those are held by the behaviour suites
 * (`tests/intake-run-no-first-day.test.mjs`), not by this walk.
 */
const DATES_SESSIONS_IN = ["src/lib/scheduler/jobs", "src/app/api"];
const DATES_SESSIONS = /\b(?:resolveSessions|groupSessions|sessionInstants)\b/;
const NEED_NOT_ASK = {
  "src/lib/scheduler/jobs/nextWeekEmail.ts":
    "emails only people Publish told their group, and Publish waits for week 1, so a waiting run has nobody to email; its tasks are staff's",
  "src/lib/scheduler/jobs/weekReminders.ts": "reminds only seats Publish told, and Publish waits for week 1, so a waiting run has nobody to remind",
  "src/app/api/courses/groups/[groupId]/attendance/push/route.ts":
    "a press on a register by its facilitator or a lead; the next week's email it may send reaches only people Publish told",
  "src/app/api/courses/groups/[groupId]/attendance/cover/route.ts":
    "a press by somebody running the programme, giving or taking one session's register; what it emails is about the session they chose on its page",
  "src/app/api/courses/groups/[groupId]/session/change/route.ts":
    "a press by staff changing one session; its notice names the session they chose, for the group's told people and facilitators",
  "src/app/api/courses/groups/[groupId]/session/regular/route.ts":
    "a press by staff changing a group's regular time; its notice goes to the group's told people and facilitators",
  "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room/route.ts":
    "a press by staff setting a group's room; its notice goes to the group's told people and facilitators",
  "src/app/api/courses/groups/[groupId]/attendance/route.ts": "reads and takes a register, by its facilitator or staff; nobody is emailed",
  "src/app/api/courses/groups/[groupId]/attendance/column/route.ts": "corrects a whole column of a finished register, by staff; nobody is emailed",
  "src/app/api/courses/groups/[groupId]/attendance/line/route.ts": "saves one line of a register of an intake's course, by its facilitator, somebody given the session or staff; nobody is emailed",
  "src/app/api/courses/groups/[groupId]/attendance/facilitators/route.ts": "changes whether a facilitator was at a session, by staff; nobody is emailed",
  "src/app/api/courses/groups/[groupId]/draw/route.ts": "types a session's handed-out packs and cases in, by a facilitator or staff; nobody is emailed",
  "src/app/api/courses/groups/[groupId]/pace/route.ts": "re-paces one group, by its facilitator or an admin; nobody is emailed",
  "src/app/api/courses/groups/[groupId]/participant-notes/route.ts": "a facilitator's note about one person after one session; nobody is emailed",
  "src/app/api/courses/groups/[groupId]/summary/route.ts": "a facilitator's read of their own group; nobody is emailed",
  "src/app/api/courses/runs/[runId]/overview/route.ts": "a member's read of their own course, which dates sessions only for somebody Publish told; nobody is emailed",
  "src/app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts": "a person's own pick of a pack or a talk; nobody is emailed",
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/mode/route.ts": "sets how a whole week meets, by staff on the Weeks tab; it sends no email",
};

describe("2b. the stops: a run waiting for its intake's week 1 is acted on by nothing outside staff", () => {
  test("every file that asks which runs wait is listed, both ways, with what it stops", () => {
    const asking = [];
    for (const file of walkSource(SRC)) {
      const code = stripSource(readFileSync(file, "utf8"));
      if (/\breadRunsAwaitingWeekOne\s*\(/.test(code) && !rel(file).endsWith("intakes/weekOneWait.ts")) asking.push(rel(file));
    }
    assert.deepEqual(asking.sort(), Object.keys(WEEK_ONE_STOPS).sort(), "a file asks which runs wait for their intake's week 1 and says nothing of what it stops, or a listed one no longer asks");
    for (const [file, why] of Object.entries(WEEK_ONE_STOPS)) assert.ok(why.length > 40, `${file} needs its reason`);
  });

  test("every job and route that dates a run's sessions itself asks which runs wait, or says why it need not, both ways", () => {
    const dating = [];
    for (const root of DATES_SESSIONS_IN) {
      for (const file of walkSource(join(REPO_ROOT, root))) {
        if (DATES_SESSIONS.test(stripSource(readFileSync(file, "utf8")))) dating.push(rel(file));
      }
    }
    assert.ok(dating.length >= 15, `only ${dating.length} jobs and routes date a run's sessions: the walk has stopped seeing them`);
    const unsaid = dating.filter((file) => !WEEK_ONE_STOPS[file] && !NEED_NOT_ASK[file]);
    assert.deepEqual(unsaid, [], "a job or route dates a run's sessions and neither asks which runs wait for their intake's week 1 nor says why it need not");
    const gone = Object.keys(NEED_NOT_ASK).filter((file) => !dating.includes(file));
    assert.deepEqual(gone, [], "a listed file no longer dates a run's sessions: take its row out");
    const both = Object.keys(NEED_NOT_ASK).filter((file) => WEEK_ONE_STOPS[file]);
    assert.deepEqual(both, [], "a file that asks is a stop, not a file that need not ask");
    for (const [file, why] of Object.entries(NEED_NOT_ASK)) assert.ok(why.length > 40, `${file} needs its reason`);
  });

  test("a new intake's run is made with no first day, and never with the term's again", () => {
    const write = stripSource(readFileSync(join(REPO_ROOT, "src/lib/applications/intakes/write.ts"), "utf8"), { keepStrings: true });
    const adding = write.slice(write.indexOf("export async function addCourseToTerm("), write.indexOf("export function shortNameFrom("));
    assert.ok(adding.length > 500, "addCourseToTerm was not found");
    assert.match(adding, /startDate:\s*NEW_INTAKE_RUN_START,/, "the run is made with NEW_INTAKE_RUN_START");
    assert.doesNotMatch(adding, /startDate:\s*[^,\n]*startsOn/, "the run takes the term's first day as its own again");
    assert.match(write, /export const NEW_INTAKE_RUN_START = "";/, "a new intake's run's first day is none");
  });
});

// ---------------------------------------------------------------------------
// 3. The words, as a table
// ---------------------------------------------------------------------------

/** Tue 16 Feb 2027, noon in London: the clock every row is called at. */
const NOW = new Date("2027-02-16T12:00:00Z");
const TODAY_KEY = "2027-02-16";
const TODAY_WORDS = ["16 Feb", "16 February"];
const at = (iso) => new Date(iso);

const stands = await loadTs("lib/applications/intakes/stands.ts");
const setUpModel = await loadTs("lib/applications/intakes/setUp/model.ts");
const steps = await loadTs("lib/applications/intakes/setUp/steps.ts");
const panel = await loadTs("lib/applications/intakes/panel.ts");
const offerDays = await loadTs("lib/applications/intakes/apply/offerDays.ts");
const placeNoGroupWords = await loadTs("lib/courses/placeNoGroup/words.ts");
const byHandWords = await loadTs("lib/applications/intakes/byHand/words.ts");
const decideWords = await loadTs("lib/applications/intakes/decide/words.ts");
const earlyRoundWords = await loadTs("lib/applications/intakes/review/earlyRoundWords.ts");
const ask = await loadTs("lib/applications/intakes/whenFree/ask.ts");
const getReadyWords = await loadTs("lib/courses/getReady/words.ts");
const groupsGoOut = await loadTs("lib/courses/groupsGoOut.ts");
const applyState = await loadTs("features/courses/perCourse/applyState.ts");
const intakeWords = await loadTs("features/courses/perCourse/intakeWords.ts");
const outcomeWords = await loadTs("features/applications/applyIntake/outcomeWords.ts");
const applyWords = await loadTs("features/applications/applyIntake/words.ts");

const SIX_WEEKS = Array.from({ length: 6 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` }));

/**
 * An intake's facts with none of its four days set, its run made with the
 * term's first day and read three weeks in, and `over` laid on top: each row
 * below lays on only what its stage needs, so every other day is missing.
 */
function bare(over = {}, run = {}) {
  return {
    status: "draft",
    joinMode: "form",
    opensAt: null,
    applyBy: null,
    resultsBy: null,
    week1: null,
    setUpOn: null,
    offerSent: false,
    run: {
      startDate: "2027-01-25",
      weekPlan: SIX_WEEKS,
      groupsGoOutOn: null,
      groupsOutAt: null,
      groupCount: 0,
      end: { over: false, lastDateKey: "2027-03-05" },
      completed: false,
      cancelled: false,
      current: { phase: "running", weekNumber: 4, breakLabel: null },
      ...run,
    },
    ...over,
  };
}

/** Each stage an intake can be at with days missing, and the facts it is at it with. */
const STAGES = [
  ["setting up", bare()],
  ["applying, only the apply-by day", bare({ status: "open", applyBy: at("2027-03-01T17:00:00Z") })],
  ["rolling, only the apply-by day", bare({ status: "past-deadline", applyBy: at("2027-02-01T17:00:00Z") })],
  ["closed with nothing", bare({ status: "closed" })],
  ["placing, no decisions day nor week 1", bare({ status: "past-deadline", applyBy: at("2027-02-01T17:00:00Z"), offerSent: true }, { groupCount: 2 })],
  ["placing, with only the groups-out day", bare({ status: "closed", offerSent: true }, { groupsGoOutOn: "2027-02-20" })],
  ["groups gone out, no week 1", bare({ status: "closed", offerSent: true }, { groupCount: 2, groupsOutAt: at("2027-02-12T10:00:00Z") })],
  ["by invitation, nothing", bare({ joinMode: "invitation" })],
];

/** A setting-up view with none of the four days. */
function setUpView(over = {}) {
  return {
    reader: "admin",
    termId: "t",
    termLabel: "A term",
    intakeId: "i",
    courseId: "c",
    name: "A course",
    hub: "/admin/x",
    reviewApi: "/api/x",
    status: "draft",
    applications: "draft",
    joinMode: "form",
    takenOff: false,
    opensAt: null,
    applyBy: null,
    rollingEndsAt: null,
    resultsBy: null,
    groupsOutOn: null,
    week1: null,
    week1Fixed: false,
    plan: SIX_WEEKS,
    timeline: { phases: [{ id: "p", name: "Weeks", colour: "programme" }], weeks: [1, 2, 3].map((number) => ({ number, title: "", phaseId: "p", summary: "" })) },
    places: null,
    held: 0,
    coming: 0,
    peoplePerGroup: null,
    sessionsMode: "either",
    lead: null,
    reviewers: [],
    leadChoices: [],
    reviewerChoices: [],
    confirmation: "none",
    outcomeEmailsUntested: 0,
    questions: { sections: 1, questions: 2 },
    checked: { dates: false, questions: false },
    startedFrom: null,
    lastTerm: null,
    ...over,
  };
}

const intakeView = (over = {}) => ({
  termId: "t",
  termLabel: "A term",
  termKind: "per-course",
  intakeId: "i",
  courseId: "c",
  runId: "r",
  name: "A course",
  shortName: "A course",
  kind: "fellowship",
  crest: null,
  leadUid: null,
  reviewerUids: [],
  places: null,
  joinMode: "form",
  opensAt: null,
  applyBy: null,
  resultsBy: null,
  week1: null,
  rollingEndsAt: null,
  status: "draft",
  ...over,
});

const OFFER_VALUES = {
  course: "A course",
  term: "A term",
  applicationUrl: "https://example.org/applications/t/i",
  message: "",
  bookingLink: "",
  otherCourse: "",
  firstName: "Sam",
  offer: { week1: "", groupsBy: "Wed 10 Mar", replyBy: "" },
};

/**
 * EVERY FUNCTION A ROW NAMES, called with the days missing. Each hands back
 * what it hands a page or an email; the strings in it are read below.
 */
const WORDS = {
  "src/lib/applications/intakes/stands.ts#headLineOf": () => STAGES.map(([, f]) => stands.headLineOf(f, null, NOW, { held: 0, earlyRound: 3 })),
  "src/lib/applications/intakes/stands.ts#lineSentenceOf": () =>
    STAGES.map(([, f]) => [stands.lineSentenceOf(f, NOW), stands.lineSentenceOf(f, NOW, { rounds: { early: 3, later: 1 }, placing: { coming: 2, placed: 1 } })]),
  "src/lib/applications/intakes/stands.ts#milestonesOf": () => STAGES.map(([, f]) => stands.milestonesOf(f, NOW, { toPlace: 1 })),
  "src/lib/applications/intakes/stands.ts#reviewerHeadLineOf": () => STAGES.map(([, f]) => stands.reviewerHeadLineOf(f, null, NOW)),
  "src/lib/applications/intakes/stands.ts#nextWeekStartsWords": () => STAGES.map(([, f]) => stands.nextWeekStartsWords(f, NOW)),
  // A row is its label and its value, read together: "Apply by Not set".
  "src/lib/applications/intakes/setUp/model.ts#datesRows": () => setUpModel.datesRows(setUpView(), NOW).map((row) => `${row.label} ${row.value}`),
  "src/lib/applications/intakes/setUp/model.ts#partDatesWords": () => setUpModel.partDatesWords(setUpView(), { from: 1, to: 3 }),
  "src/lib/applications/intakes/setUp/steps.ts#stepsOf": () => [steps.stepsOf(setUpView()), steps.stepsOf(setUpView({ applyBy: "2027-03-01T17:00:00.000Z" }))],
  "src/lib/applications/intakes/panel.ts#intakePanelOf": () =>
    panel.intakePanelOf(intakeView(), { applications: "draft", settings: null, leadName: null, termStart: "" }),
  "src/lib/applications/intakes/apply/offerDays.ts#offerPromise": () => offerDays.offerPromise({ week1: null, groupsGoOutOn: null, replyBy: null }, TODAY_KEY),
  "src/lib/courses/placeNoGroup/words.ts#yourSessionLine": () => placeNoGroupWords.yourSessionLine({ sent: null, groupsGoOutOn: null }, TODAY_KEY),
  "src/lib/applications/intakes/apply/offerDays.ts#placeByDay": () => [offerDays.placeByDay(null, null, TODAY_KEY), offerDays.placeByDay({ outcome: "accept", groupsBy: null }, null, TODAY_KEY)],
  "src/lib/applications/intakes/byHand/words.ts#addedSentences": () => [
    byHandWords.addedSentences({ who: "Sam", courseName: "A course", week1: null, group: null, groupsBy: null }),
    byHandWords.addedSentences({ who: "", courseName: "A course", week1: null, group: { name: "Tuesdays", when: null, campus: null }, groupsBy: null }),
  ],
  // The promise is drawn as one sentence round its day: read it so.
  "src/lib/applications/intakes/decide/words.ts#outcomeLines": () => {
    const lines = decideWords.outcomeLines("accept", OFFER_VALUES, null);
    const { before, day, after } = lines.offer.promise;
    return { ...lines, offer: { ...lines.offer, promise: `${before}${day}${after}` } };
  },
  "src/lib/applications/intakes/review/earlyRoundWords.ts#earlyRoundLines": () =>
    earlyRoundWords.earlyRoundLines({ early: 3, since: 1, applyBy: at("2027-02-01T17:00:00Z"), resultsBy: null }),
  "src/lib/applications/intakes/whenFree/ask.ts#askDayOf": () => ask.askDayOf(null, NOW),
  "src/lib/courses/getReady/words.ts#getReadyLede": () => [getReadyWords.getReadyLede(null, null)],
  "src/lib/courses/getReady/words.ts#composeFreeReminder": () =>
    getReadyWords.composeFreeReminder({ firstName: "Sam", shortName: "A course", groupsGoOut: null, link: "https://example.org/free", leadName: "" }),
  "src/lib/courses/groupsGoOut.ts#groupsGoOutDay": () => [groupsGoOut.groupsGoOutDay(null, TODAY_KEY), groupsGoOut.groupsGoOutDay("2027-02-01", TODAY_KEY)],
  "src/lib/courses/groupsGoOut.ts#groupEmailComingWords": () => groupsGoOut.groupEmailComingWords(null),
  "src/lib/courses/groupsGoOut.ts#weekOneOpenWords": () => [groupsGoOut.weekOneOpenWords(null, "fellowship"), groupsGoOut.weekOneOpenWords(null, "incubator")],
  "src/lib/courses/groupsGoOut.ts#freeUntilWords": () => groupsGoOut.freeUntilWords(null),
  "src/features/courses/perCourse/applyState.ts#applyView": () =>
    ["not-open", "open", "past-apply-by", "closed"].map((stage) =>
      applyState.applyView({ stage, termId: "t", intakeId: "i", courseId: "c", opensAt: null, applyBy: null, resultsBy: null, mine: null, now: NOW }),
    ),
  "src/features/courses/perCourse/applyState.ts#hearBackWords": () => [applyState.hearBackWords(null)],
  "src/features/courses/perCourse/applyState.ts#hearBackFor": () => [
    applyState.hearBackFor(null, { applyBy: null, now: NOW, sentAt: null }),
    applyState.hearBackFor(null, { applyBy: new Date("2027-01-20T12:00:00Z"), now: NOW, sentAt: null }),
  ],
  "src/features/courses/perCourse/intakeWords.ts#stateLineOf": () =>
    ["open", "past-apply-by", "not-open", "closed"].map((stage) => intakeWords.stateLineOf({ stage, opensAt: null, applyBy: null, invitesFrom: null })),
  "src/features/applications/applyIntake/outcomeWords.ts#offerLead": () => [outcomeWords.offerLead(null), outcomeWords.offerLead("")],
  "src/features/applications/applyIntake/words.ts#lateNote": () => applyWords.lateNote(null),
};

/** Every string in what a function handed back. */
function stringsIn(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const each of value) stringsIn(each, out);
  else if (value && typeof value === "object") for (const each of Object.values(value)) stringsIn(each, out);
  return out;
}

/** What no words may say with a day missing: an empty day, a value that is not words, today, or a sentence stopped at "by" or "on". */
function wordsFault(text) {
  for (const bad of ["undefined", "Invalid Date", "NaN"]) if (text.includes(bad)) return `says ${bad}`;
  if (/\bnull\b/.test(text)) return "says null";
  for (const today of TODAY_WORDS) if (text.includes(today)) return "names today as one of its days";
  if (/\b(?:by|on|from|starts|after|until)\s*(?:[.,·]|$)/i.test(text)) return "a sentence stops where a day should be";
  if (/\s[.,]|\s{2,}|·\s*·/.test(text)) return "an empty day left a gap";
  return null;
}

describe("3. every function that turns one of the days into words, called with the days missing", () => {
  test("the table and the rows name the same functions, both ways", () => {
    const named = new Set(Object.values(READERS).flatMap((row) => row.words ?? []));
    assert.deepEqual([...named].sort(), Object.keys(WORDS).sort(), "a row names a function the table does not call, or the table calls one no row names");
  });

  test("each says nothing it does not know", () => {
    for (const [name, call] of Object.entries(WORDS)) {
      const strings = stringsIn(call());
      for (const text of strings) {
        const fault = wordsFault(text);
        assert.equal(fault, null, `${name}: "${text}" ${fault}`);
      }
    }
  });

  test("a milestone that would say one of the four days says Not set when it is missing, to staff, and never an empty day", () => {
    const ofTheDays = new Set(["early-deadline", "rolling", "early-decisions", "groups", "weeks"]);
    for (const [stage, f] of STAGES) {
      for (const milestone of stands.milestonesOf(f, NOW)) {
        if (!ofTheDays.has(milestone.key)) continue;
        assert.notEqual(milestone.when, "", `${stage}: ${milestone.key} says nothing where a day or Not set belongs`);
      }
    }
  });

  test("the fault-finder finds each fault it is for", () => {
    for (const [text, why] of [
      ["Apply by .", "stops"],
      ["Groups go out on", "stops"],
      ["Week 1 starts undefined", "undefined"],
      ["Decisions by Invalid Date", "Invalid Date"],
      ["Week null of 6", "null"],
      ["Apply by Tue 16 Feb", "today"],
      ["Week 1 starts  .", "gap"],
    ]) {
      assert.ok(wordsFault(text) !== null, `${why}: ${text}`);
    }
    assert.equal(wordsFault("Apply by Mon 1 Mar"), null);
    assert.equal(wordsFault("You can change it until we email your group."), null);
  });
});
