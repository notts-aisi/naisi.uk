import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { firstWord } from "@/lib/firestore/applicationEmails";
import type { CourseApplicationDoc } from "@/lib/firestore/courseApplications";
import {
  courseEnrolmentId,
  enrolmentHasLeft,
  groupAcceptedIs,
  groupAnswerAsked,
  placementWasNamedIn,
  enrolmentIsPutBack,
  groupForWeek,
  movedSinceTold,
  normalizeCourseEnrolment,
  placementIsTold,
  groupToldAbout,
  type CourseEnrolmentDoc,
} from "@/lib/firestore/courseEnrolments";
import {
  normalizeCourseGroup,
  sessionForWeek,
  sessionModeForWeek,
  type CourseGroupDoc,
} from "@/lib/firestore/courseGroups";
import type { ProgrammeKind } from "@/lib/applications/model";
import { weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import type { Block } from "@/lib/firestore/newsletterBlocks";
import { FACILITATING_GROUP_BUTTON_HTML, FACILITATING_GUIDE_BUTTON_HTML } from "@/lib/firestore/courseEmails";
import { loadCourseEmailTemplate, type CourseEmailTemplate } from "@/lib/email/courseApplicationEmails";
// The three composers by their `@/` paths, as every caller of a token filler
// imports one, so the tree walk in tests/email-unfilled-tokens.test.mjs
// finds these calls and holds them to "whole".
import {
  clockWords,
  composeFacilitatingEmail,
  facilitatingRefusal,
  namesInWords,
  weeklySlotWords,
  type FacilitatingFacts,
  type RefusedFacilitatorGroup,
} from "@/lib/courses/facilitatingEmail";
import {
  composeIncubatorStartEmail,
  incubatorStartRefusal,
  type IncubatorStartFacts,
  type RefusedIncubatorGroup,
} from "@/lib/courses/incubatorStartEmail";
import {
  composePlacementEmail,
  placementRefusal,
  placementWhere,
  WEEK_ONE_NOT_SET,
  type NoFirstSession,
  type PlacementFacts,
  type PlacementWhere,
  type RefusedGroup,
} from "@/lib/courses/placementEmail";
import { composeJoinedEmail, type JoinedFacts } from "@/lib/courses/joinedEmail";
import { composeLeftEmail, type LeftFacts } from "@/lib/courses/leftEmail";
import { composeMovedEmail } from "@/lib/courses/movedEmail";
// By its `@/` path, so a suite can count that every person is asked of it.
import { groupEmailFor, type GroupEmailKind } from "@/lib/courses/sendGroups/choose";
import {
  GROUP_ANSWER_PUSH_SAMPLE,
  GROUP_ANSWER_PUSH_TITLE,
  GROUP_ANSWER_SAMPLES,
  composeGroupAnswerEmail,
  groupAnswerPagePath,
  groupAnswerPushBody,
  groupAnswerRefusal,
  type GroupAnswerFacts,
  type RefusedAnswerGroup,
} from "@/lib/courses/sendGroups/answerEmail";
import type { SendPlace, SendStops } from "@/lib/applications/intakes/placing/sendFacts";
import { facilitatorGuideReaderForGroup } from "./facilitatorGuide/access";
import { facilitatorGuidePath } from "./facilitatorGuide/model";
import { readGuideIndex } from "./facilitatorGuide/store";
import { resolveCalendar, resolveWeekDoc } from "./groupResolve";
import { placedOutsideTheirTimes, sessionLabelOf } from "./outsideTheirTimes";
import { gaveTheirPlaceBack, type PlaceOnTheForm } from "./placeGivenBack";
import { noteStandingFor, withPlacementNote, type NoteStanding } from "./placementNotes/model";
import { withTimeQuestion } from "./timeAnswer/emailSection";
import { readPlacementNotes } from "./placementNotes/store";
import { readNamingProgramme, readSigningLead, type RunLead } from "./programmeLead";
import { readRunsAwaitingWeekOne } from "@/lib/applications/intakes/weekOneWait";
import { settledOutOfByAsk } from "./settledOutOf";
import { meetingFromOf, resolveSessions, sessionRange, type ResolvedSession } from "./sessions";
import { COURSE_TZ, daysBetween, isValidDateKey, londonDateKey } from "./weekPlan";
import { weekReadingTime } from "./weekTime";
import { formatRunStart, formatRunStartShort } from "./window";

/**
 * WHAT A PRESS OF PUBLISH WOULD DO, worked out before anything is sent.
 *
 * Publish tells each person placed in a group which group they are in (or,
 * on an incubator, when its weekly session is), and each facilitator of a
 * group with somebody in it that they are facilitating it. Three requests
 * ask the same question of a run and have to get the same answer: the
 * allocation board (the count on its button and the line about the last
 * test), "Send a test to me" (the first email of each kind), and Publish
 * itself. So the reading and the deciding are done here once, by
 * `loadPublishPlan`, and each route takes what it needs from the plan.
 *
 * ## Who is owed an email
 *
 *  - A PERSON whose application is accepted and whose enrolment is active and
 *    in a group, whom Publish has not told about a group (`placementIsTold`):
 *    their first email about their group. The stamp is written after it went,
 *    with the group it was about (`toldGroupId`). A PRESS NEVER SENDS THIS
 *    EMAIL TO A SEAT THAT IS TOLD.
 *  - A PERSON MOVED SINCE THEY WERE TOLD: told, and in a group other than the
 *    one they were told about (`movedSinceTold`, worked out, never stored).
 *    Nothing is sent as they move, and they see their new group at once; the
 *    press sends them "You’ve moved" (`composeMovedEmail`): their new group,
 *    when it next meets counted from now, never a first session gone by,
 *    where, its facilitators, and that it replaces the group they were told
 *    about, by name. Then their stamp is written again with the group it was
 *    about. Moved back to the group they were told about, they are owed
 *    nothing; moved from A to B to C, one email, about C. Somebody who gave
 *    their place back is owed nothing, moved or not.
 *  - NEVER SOMEBODY WHO GAVE THEIR PLACE BACK. A person the application form
 *    put on the run who has since given their place back on the form keeps
 *    their seat until somebody Removes it, and their card on the board says
 *    "Gave their place back". They are owed nothing: no press writes to them,
 *    the count leaves them out, "Send a test to me" never borrows their
 *    email, and nothing stamps them as told. The board says how many
 *    (`gaveBack`). It is asked of the facts the board's cards are drawn from
 *    (`PlanInput.formPlaces`, and their seat) through the function the card
 *    asks (`gaveTheirPlaceBack` in `./placeGivenBack.ts`), so a card and the
 *    press cannot disagree about anybody. Somebody staff put back on the run
 *    after they left (`enrolmentIsPutBack`) is back: their place on the form
 *    stays given back, but their card no longer says so, and they are told.
 *    Somebody with no group whose card says it is not waited for either: a
 *    press never refuses for them (`unplaced`), as it never does for
 *    somebody who has left.
 *  - A FACILITATOR of a live group with somebody in it whom Publish has told
 *    or this press writes to, who has no marker for that group yet
 *    (`facilitatingMarkerId`). Once per facilitator per group: a facilitator
 *    of two groups is told about each, and nobody is told twice about one. A
 *    group with nobody in it is not one its facilitators are told about yet,
 *    nor is one whose people this press cannot write to; they are told by the
 *    press that tells somebody there. An archived group's facilitators are
 *    never told: its page refuses them.
 *  - NEVER THE LEAD WHO SIGNS: the lead who pressed, while they stand, or
 *    with an admin pressing the first lead who stands (`readSigningLead`),
 *    whatever group they facilitate. "You’re facilitating" is signed by that
 *    lead, so it would be a letter to themselves from themselves (an
 *    incubator's lead facilitates its one group). They are left out before
 *    anything is counted, so the button, the test, the press and what it
 *    reports all leave them out alike, and no group waits on them. Another
 *    lead of the intake who facilitates a group is told as any facilitator is.
 *
 *  - A FACILITATOR ALREADY TOLD about a group in which this press tells
 *    somebody new: ONE email for the press naming who has joined, by first
 *    name, as their group page names them ("Ana and Raj have joined Group
 *    B", `composeJoinedEmail` in `./joinedEmail.ts`). Transactional, like
 *    "You're facilitating", and never to the programme's lead. Each person is
 *    announced to each facilitator once (`joinedMarkerId`), so a press that
 *    finds everybody announced already sends nothing. A facilitator told for
 *    the first time by this press gets "You're facilitating" alone, which
 *    already counts the group. Sent after the people's emails, naming only
 *    those whose email went, so a send that fails is never announced. A
 *    person this press tells they have moved is announced to their new
 *    group's facilitators the same way.
 *
 *  - A FACILITATOR ALREADY TOLD about the group somebody this press tells
 *    they have moved was told about: ONE email naming who is no longer in
 *    their group, and never where they went ("Ana is no longer in Group D",
 *    `composeLeftEmail` in `./leftEmail.ts`). Transactional, never to the
 *    programme's lead, each person claimed once (`leftMarkerId`), named only
 *    once their own email went, and announced again by the next press when
 *    the send failed.
 *
 * ## Somebody placed outside the times they gave waits for a choice
 *
 * A person owed their group's email whose group meets at a time they said
 * they cannot make (`placedOutsideTheirTimes`, the one answer the board's
 * "Not free" card and the readiness check ask too) is told nothing until
 * somebody who may publish has chosen, for them in that group, a note of our
 * own words or "Send without a note" (`./placementNotes/`). Until then the
 * plan names them in `notesNeeded` and Publish refuses. A saved note goes
 * into their "Your group" email as a section above the site's own details
 * (`withPlacementNote`), and nowhere else.
 *
 * ## What the people are sent depends on the programme
 *
 * The people of a run a fellowship names, or that no programme names, are
 * sent "Placed in a group" (`composePlacementEmail`): their group, its
 * facilitators, and when and where it first meets. An incubator has one
 * weekly session for everybody and its people are never told the word
 * "group", so the people of a run an incubator names are sent "Placed on an
 * incubator" (`composeIncubatorStartEmail`) in its place: the weekly
 * session, the day it starts, who runs it and their programme's page. The
 * kind is read off the programme that names the run, through the one answer
 * that finds it (`readNamingProgramme` in `./programmeLead.ts`), and the
 * wording in force is that template's, so a test is of the email the press
 * will send.
 *
 * ## A facilitator is told how many have been told
 *
 * The facilitators' email says how many are in the group, and the number is
 * the people in it who will have been told once the press is done: those
 * told before it and those it writes to. Never somebody it cannot write to,
 * never somebody untold: it is the number of names the facilitator's roster
 * shows them, which shows nobody untold. A send can fail, and a press finds
 * out only as it sends, so each facilitator's email is written for every
 * number the group can come to (`emailBySize`) and the press sends the one
 * that is true (`facilitatorEmailFor`). When every send to a group's people
 * fails, its facilitators wait for the next press. "Send a test to me" shows
 * the email for every send going.
 *
 * Each PERSON's email says the same number ("There are 8 of you."), worked
 * out before anything is sent for every send going: those told before the
 * press and those it writes to, the person among them. Somebody whose send
 * fails is still in the group and is told by the next press, so the number
 * stays the group's.
 *
 * ## The people's email says what the board says
 *
 * "Your AGI Strategy group: Tuesdays at 6pm": the group,
 * its weekly time and room, the day it meets from, how long its sessions
 * last, its facilitators by first name, how many are in it, how long week 1
 * takes while the group has not met yet (`weekReadingTime`, from week 1 as
 * the group's people read it), and the programme's lead, or NAISI where none
 * stands. Every value is a record's (`groupEmailFacts` in `loadPublishPlan`),
 * and the composer leaves out what a record does not hold.
 *
 * ## The count is what a press sends
 *
 * `pressBatch` is the one place a press's emails are counted: the people owed
 * an email who have an address, then the facilitators owed one who have an
 * address, at most `MAX_EMAILS_PER_PRESS` of them. The board shows that
 * number on its button and sends it back with the press, and Publish refuses
 * when it is no longer true, so what goes is what the admin read.
 *
 * ## Every email is written before anything is sent
 *
 * Each person's email and each facilitator's email is composed here, by the
 * composers that refuse rather than send something with a hole in it. A
 * refusal is a sentence an admin can act on, and Publish sends nothing while
 * there is one.
 *
 * ## A run the application form fills is published by an admin or its lead
 *
 * A row the form put on a run is served to an admin and to the lead of the
 * programme that names the run (`rowIsServedTo`). Each route reads the run's
 * rows itself and asks that of each, as every staff reader of the list does
 * (`tests/applications-handover-row-readers.test.mjs`), and hands this
 * module the rows it may act on. When the run holds a row from the form the
 * caller is not served, which is to say the caller is a track lead and no
 * more, the route says so (`adminOnly`) and the plan is only that.
 *
 * ## A run an intake names: Send groups
 *
 * On a run an intake of a per-course term names, this plan is what its
 * placing board's "Send groups" presses, held to the board's own facts
 * (`PlanInput.intake`, read by `readIntakeSend` in `./sendGroups/intake.ts`):
 * who a press waits for is the board's "Not placed" and nobody else (held
 * back people are not waited for, and are never emailed); an empty group and
 * a group with no room that does not meet online stop the press (`intake`,
 * which the route refuses with); everything the board only warns about stops
 * nothing. Nobody is asked to choose a note for being placed outside the
 * times they gave: an intake's people are not read off the combined form, so
 * none is. Every email, stamp, marker and count is the one above. On every
 * other run, `intake` is null and nothing in this file reads differently.
 *
 * ## Each person's email is chosen in one place
 *
 * `groupEmailFor` (`./sendGroups/choose.ts`) is asked once for each person
 * owed their first email about a group, and names the email; the plan writes
 * it with that email's writer and wording, and the press sends what it was
 * handed with the sender it names (`PlannedPerson.fromName`).
 *
 * ## What lives where
 *
 * Three families of document in `courseNudges`, the server-only collection
 * the course emails keep their markers in (`firestore.rules` shuts it to
 * every browser), each carrying `runId` so destroying the run sweeps them:
 *
 *  - `publishtest__{runId}`: the last test that reached whoever sent it, and
 *    the wording it was made from (`wordingFingerprint`).
 *  - `facilitating__{runId}__{groupId}__{uid}`: a facilitator told about a
 *    group. Created before the send, so two presses cannot both send it.
 *  - `publishing__{runId}`: a press in progress (`takePressLock`).
 *  - `joined__{runId}__{groupId}__{facilitatorUid}__{uid}`: a person
 *    announced to a facilitator who had already been told about the group.
 *    Created before the send, so two presses cannot both send it; a send
 *    that fails leaves it `failed`, and the next press announces them again.
 *  - `left__{runId}__{groupId}__{facilitatorUid}__{uid}`: a person announced
 *    as no longer in a group to a facilitator told about it, the same way.
 *
 * Both of the last two are about one stretch of a person's time in a group:
 * once a press has told somebody they moved from D to H, the markers saying
 * they joined D and left H are deleted (`PlannedMoved.forget`), so a later
 * move back is announced afresh.
 */

/**
 * Hard cap on emails per press: App Hosting's 60s request budget is the real
 * constraint (each send is SMTP plus a pacing pause). Whoever is past the cap
 * is not failed: they are still owed, and the next press carries on.
 */
export const MAX_EMAILS_PER_PRESS = 200;

// How long a press in progress holds the run, the lock's document id, and
// taking and giving it: in `./publishLock.ts`, which the run's details read
// and a place given by hand holds too.
export { PRESS_STALE_MS, pressLockId, releasePressLock, takePressLock, type PressLock } from "./publishLock";

const NUDGES = "courseNudges";

/** What the route read and decided before asking for a plan. */
export type PlanInput = {
  /**
   * The run's ACCEPTED rows the caller may act on: each asked
   * `rowIsServedTo` with the caller's own standing on the run, by the route.
   */
  accepted: CourseApplicationDoc[];
  /**
   * The run holds a row from the application form this caller is not served:
   * only an admin or the lead of the programme that names the run may
   * publish it.
   */
  adminOnly: boolean;
  /**
   * Whether each person the application form put on the run still holds the
   * place that put them there, by uid: what the board's cards are drawn from,
   * read the same way (`formPlaceFactsFor` in
   * `src/lib/applications/handover/board.ts`). A person this has no entry
   * for (they applied to the run itself) has no place on the form to give
   * back. Every route that reads a plan hands it over:
   * `tests/course-publish-place-given-back.test.mjs` holds that.
   *
   * Read against the run's groups, each entry also says which groups their
   * painted week covers, which is how the plan knows who is placed outside
   * the times they gave. An entry without that says nothing about it.
   */
  formPlaces: ReadonlyMap<string, PlanFormPlace>;
  /**
   * ON A RUN AN INTAKE NAMES, the intake's placing board's facts, read for
   * this caller (`readIntakeSend` in `./sendGroups/intake.ts`), which every
   * route that reads a plan hands over: who a press waits for, who is held
   * back, and what stops the press. Null on a run no intake names, and the
   * plan is then exactly what it always was. `"unreadable"` when the board
   * cannot be read for this caller: the plan then says nothing about who is
   * on the run, as for a row the caller is not served.
   */
  intake: PlanIntake | "unreadable" | null;
  /**
   * The day, a London civil date, the group email that takes an answer asks
   * its people to answer by: the day the press carries (chosen in the Send
   * groups dialog), or the one a test or a preview is drawn with. Absent or
   * null: none chosen, and that email is not written (the press and the test
   * refuse without one). Read by nothing else.
   */
  groupReplyBy?: string | null;
  /**
   * Who is reading or pressing: the facilitators' email is signed by them
   * while they stand as a lead of the programme that names the run (an
   * intake's co-lead signs what they send), else by the first lead who
   * stands, so an admin pressing signs as the lead, as before
   * (`readSigningLead`). Absent: the first lead who stands.
   */
  signerUid?: string;
};

/** What a plan of a run an intake names is held to: its placing board's facts, every campus counted. */
export type PlanIntake = {
  termId: string;
  intakeId: string;
  /**
   * The intake's own name, as the offer its people accepted said it ("You’re
   * in: {course}, {term}"): what the group email that takes an answer calls
   * the course, since it thanks them for accepting that place. "" when the
   * term holds none.
   */
  courseName: string;
  /** Holding a place, in no group that still meets, and not held back, by name: who a press waits for. */
  notPlaced: string[];
  /** Held back, by uid, while the hold counts: never waited for, never emailed. */
  heldBack: ReadonlySet<string>;
  /**
   * Seated in a group before they answered their offer, by uid: owed nothing
   * (neither their first email nor "You’ve moved") and counted nowhere until
   * they say yes; the first press after tells them.
   */
  unanswered: ReadonlySet<string>;
  /**
   * How each person placed in a group that still meets came to hold their
   * place, by uid (`SendPlace`): what the one choice of their email is asked
   * with. Somebody with no entry reads as nothing on file that says.
   */
  places: ReadonlyMap<string, SendPlace>;
  /** The three things that stop groups being sent (`sendStops`). */
  stops: SendStops;
};

/** What the plan reads of somebody's place on the form: whether they hold it, and when they are free. */
export type PlanFormPlace = PlaceOnTheForm & {
  availability?: "given" | "none-given" | "not-on-file";
  canMakeGroupIds?: readonly string[];
};

/** One finished email: what a composer returned, ready for the mail door. */
type WrittenEmail = { subject: string; blocks: Block[] };

/** Where a person or a facilitator owed an email stands. */
type Recipient = {
  uid: string;
  /** What the board and the result words call them. Names only. */
  name: string;
  /** Their own address, or null when there is none on file. Never sent to a browser. */
  to: string | null;
  groupId: string;
  groupName: string;
  /**
   * The finished email, or null when it could not be written (`refusals`
   * says why). A facilitator's counts the people in the group who will have
   * been told once every email this press writes to them has gone.
   */
  email: WrittenEmail | null;
};

/**
 * Somebody owed their first email about their group: the email the one
 * choice named for them (`groupEmailFor`), and the sender of its wording,
 * so a press sends it as it is without asking which it was.
 */
export type PlannedPerson = Recipient & {
  chosen: GroupEmailKind;
  /** The sender the email's wording names, or undefined for the site's own. */
  fromName: string | undefined;
  /**
   * WHAT THE EMAIL ASKS OF THEM: null for an email that asks nothing (the
   * group's email and the incubator's), and for the group email that takes
   * an answer, the day it asks them to answer by (null while none was handed
   * over, when it is not written) and the push that mirrors it. The press
   * asks this, never which email it was.
   */
  asks: { replyBy: string | null; push: { title: string; body: string; url: string } | null } | null;
};
export type PlannedFacilitator = Recipient & {
  markerId: string;
  /** How many people in the group Publish had told before this press. */
  toldBefore: number;
  /**
   * The email again for each number of people the group can have been told
   * once this press's people's emails are done: from `toldBefore` (every
   * send to somebody in it failed) up to the number `email` counts (every
   * one went). Never for nobody. See `facilitatorEmailFor`.
   */
  emailBySize: ReadonlyMap<number, WrittenEmail>;
};

/**
 * A facilitator already told about a group, owed one email naming who has
 * joined it since. `email` names every person this press may announce, and
 * is what "Send a test to me" and the preview show; the press writes it again
 * for those whose own email went (`joinedEmailFor`).
 */
export type PlannedJoined = Recipient & {
  /** How many people in the group Publish had told before this press. */
  toldBefore: number;
  /**
   * Who this press may announce to them, each with its marker: those it
   * writes to, in the order it tells them, then anybody told before whose
   * announcement failed to send (`already`), whose marker says so (`retry`).
   */
  people: { uid: string; firstName: string; markerId: string; already: boolean; retry: boolean }[];
  /** Everything the email says but who has joined and how many are in the group. */
  facts: Omit<JoinedFacts, "joined" | "groupSize">;
};

/**
 * Somebody told about a group and moved since, owed "You’ve moved" about the
 * group they are in now (`movedSinceTold`).
 */
export type PlannedMoved = Recipient & {
  /** The group they were told about, or null when it has gone. */
  fromGroupId: string | null;
  /** Its name, or null when it has gone or has none. */
  fromGroupName: string | null;
  /**
   * The markers about their time in the groups they move between, deleted
   * once their email has gone: that they joined the group they left, and
   * that they left the group they joined. So moving back is announced afresh.
   */
  forget: string[];
};

/**
 * A facilitator told about a group somebody this press tells they have moved
 * was told about: one email naming who is no longer in it. `email` names
 * every person it may announce; the press writes it again for those whose
 * own email went, or who are announced again after a failed send
 * (`leftEmailFor`).
 */
export type PlannedLeft = Recipient & {
  /** How many people in the group Publish had told before this press: those moved out of it are not in it. */
  toldBefore: number;
  people: { uid: string; firstName: string; markerId: string; retry: boolean }[];
  /** Everything the email says but who is no longer in the group and how many are in it. */
  facts: Omit<LeftFacts, "left" | "groupSize">;
};

/**
 * Somebody this press would tell their group who is placed outside the times
 * they gave, and what was chosen for them. Names and ids only.
 */
export type PlannedOutside = {
  uid: string;
  name: string;
  groupId: string;
  groupName: string;
  /** "Tuesdays at 6pm", or null. */
  meets: string | null;
  note: NoteStanding;
  /** The form they applied on, for Claude's draft, or null for somebody who applied to the run itself. */
  fromForm: { roundId: string; programmeId: string } | null;
};

/**
 * `stale`: the wording in Email designs changed after the test. `site-stale`:
 * that wording did not, but the site's own words of the group email that
 * takes an answer did (a new version of the site), so the test is of words
 * that no longer go.
 */
export type TestState = "none" | "stale" | "site-stale" | "fresh";

/** The last test that reached its sender, and whether it was of the wording in force now. */
export type PublishTestStanding = {
  state: TestState;
  byUid: string | null;
  at: Date | null;
};

export type PublishPlan = {
  /** Rows from the application form are on this run and the viewer is neither an admin nor its programme's lead. */
  adminOnly: boolean;
  /**
   * The programme that names the run is an incubator, so its people are sent
   * "Placed on an incubator", which names no group, and nothing else Publish
   * says to them may name one either.
   */
  incubator: boolean;
  /**
   * Accepted people with no active place in a group, by name: who a press
   * waits for. Never somebody who has left the run, and never somebody with
   * no group whose card says they gave their place back.
   */
  unplaced: string[];
  /**
   * People placed in a group and not told yet who gave their place back on
   * the form, by name: their cards say "Gave their place back", and no press
   * writes to them. Each still holds a seat until somebody Removes it.
   */
  gaveBack: string[];
  /** Why an email cannot be written, a sentence each. Empty when every email can be. */
  refusals: string[];
  /** Everybody owed their group's email, in the order a press sends them. */
  people: PlannedPerson[];
  /** Everybody moved since they were told, owed "You’ve moved", in the order a press sends them. */
  moved: PlannedMoved[];
  /** Every facilitator owed theirs, in the order a press sends them. */
  facilitators: PlannedFacilitator[];
  /** Every facilitator owed an email naming who has joined their group, in the order a press sends them. */
  joined: PlannedJoined[];
  /** Every facilitator owed an email naming who is no longer in their group, in the order a press sends them. */
  left: PlannedLeft[];
  /** Everybody `people` holds who is placed outside the times they gave, with what was chosen for them. */
  outside: PlannedOutside[];
  /** Of `outside`, who has nothing chosen yet, by name: a press waits for them. */
  notesNeeded: string[];
  /** Groups with a facilitator who is not told yet because nobody is placed there. */
  emptyGroups: string[];
  /**
   * On a run an intake names, what stops its groups being sent, by its
   * placing board's rules (`PlanInput.intake`); null on every other run.
   */
  intake: { stops: SendStops } | null;
  /**
   * The wording in force: `allocated` is the people's email this run is sent,
   * "Placed in a group" or, for a run an incubator names, "Placed on an
   * incubator".
   */
  templates: { allocated: CourseEmailTemplate; facilitating: CourseEmailTemplate };
  /** `wordingFingerprint` of the two templates, as this plan read them. */
  wording: string;
  /**
   * When a press would send the group email that takes an answer, the
   * fingerprint of its fixed words (`groupAnswerFingerprint`), which a test
   * must have been of too; null when it would send none.
   */
  answerWording: string | null;
  test: PublishTestStanding;
  /** The uid of everybody this plan read a name for, by uid. Names only. */
  names: Map<string, string>;
};

// ---------------------------------------------------------------------------
// Names and addresses
// ---------------------------------------------------------------------------

/** Display-name fallback chain: names only, never an email. */
function displayNameOf(data: Record<string, unknown>): string {
  const profile = (data.profile as Record<string, unknown> | undefined) ?? {};
  const preferred = profile.preferredName;
  const display = data.displayName;
  return (
    (typeof preferred === "string" && preferred.trim()) ||
    (typeof display === "string" && display.trim()) ||
    "NAISI member"
  );
}

/** The first name somebody goes by: the first word of their preferred name, else of their display name. */
function firstNameOf(data: Record<string, unknown>): string {
  const profile = (data.profile as Record<string, unknown> | undefined) ?? {};
  const preferred = typeof profile.preferredName === "string" ? profile.preferredName : "";
  const display = typeof data.displayName === "string" ? data.displayName : "";
  return firstWord(preferred.trim() || display.trim());
}

function emailOf(data: Record<string, unknown> | undefined): string {
  return typeof data?.email === "string" ? data.email.trim() : "";
}

/** This site's own address, with no trailing slash. Empty when it is not set. */
function appUrl(): string {
  let base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim();
  while (base.endsWith("/")) base = base.slice(0, -1);
  return base;
}

/** A facilitator's group page, as a whole address, or null when the site does not know its own. */
export function groupPageUrl(runId: string, groupId: string): string | null {
  const base = appUrl();
  if (!base) return null;
  return `${base}/learn/${encodeURIComponent(runId)}/group/${encodeURIComponent(groupId)}`;
}

/**
 * A course's facilitator guide, as a whole address, for the second button in
 * "You’re facilitating", or null when the site does not know its own address
 * or the run names no course. The id is the run's own `courseId`: Publish
 * reads the run already, so the button costs no read.
 *
 * With `weekOne` (the email says week 1's guide is on the group page, and
 * the button says "Facilitator guide for week 1") it is week 1's page of the
 * guide, where those words lead everywhere else on the site
 * (`src/lib/courses/facilitatorGuide/links.ts`); otherwise the guide's front
 * page, which "Facilitator guide" opens.
 */
export function facilitatorGuideUrl(courseId: string, weekOne = false): string | null {
  const base = appUrl();
  if (!base || !isAddressableId(courseId)) return null;
  return `${base}${facilitatorGuidePath(courseId, weekOne ? { kind: "week", weekNumber: 1 } : undefined)}`;
}

/** The run's own page in the member area, where its weeks are, or null when the site does not know its own address. */
export function programmePageUrl(runId: string): string | null {
  const base = appUrl();
  if (!base) return null;
  return `${base}/learn/${encodeURIComponent(runId)}`;
}

// ---------------------------------------------------------------------------
// When and where a group first meets, on its own calendar
// ---------------------------------------------------------------------------

/**
 * A group's first session, on the GROUP's own calendar: a group that paces
 * itself apart from its run is dated by its own start and plan, as its
 * members see it (`resolveSessions`, which every schedule surface uses).
 * The standing slot of its first taught week, with that week's override
 * applied. Null when the calendar cannot date it.
 */
function firstSessionOf(run: CourseRunDoc, group: CourseGroupDoc): ResolvedSession | null {
  const first = resolveSessions(run, group).find((session) => session.occurrence === 1) ?? null;
  return first && first.dateKey && first.session.startTimeLocal ? first : null;
}

/**
 * "Tue 3 Nov, 6pm" for a group's first taught session: the placement email's
 * {firstSessionWhen} token, in the words the facilitators' email and the
 * member's Home write a session in ("Tue 3 Nov", "6pm"). A HUMAN label,
 * deliberately not an instant: the session is a London wall-clock slot and
 * the email should read the way a facilitator would say it. Undefined when
 * the group's calendar has no valid start date, no taught week, or its slot
 * has no time yet, and publishing is then refused for that group
 * (`whyNoFirstSession` says which it was).
 *
 * THE SHAPE STAYS A DATE, A COMMA AND A TIME, as it was when it read
 * "Tuesday 3 November, 18:00", so wording an admin saved around the token in
 * Email designs ("Your first session is {firstSessionWhen}.") reads as it
 * did.
 */
export function firstSessionWhen(run: CourseRunDoc, group: CourseGroupDoc): string | undefined {
  const first = firstSessionOf(run, group);
  if (!first) return undefined;
  const day = formatRunStartShort(first.dateKey);
  const at = clockWords(first.session.startTimeLocal);
  return day && at ? `${day}, ${at}` : undefined;
}

/** Why a group has no first session, so the refusal can say what to set. */
export function whyNoFirstSession(run: CourseRunDoc, group: CourseGroupDoc): NoFirstSession {
  const calendar = resolveCalendar(run, group);
  if (!isValidDateKey(calendar.startDate)) return "no-start-date";
  if (!calendar.weekPlan.some((entry) => entry.kind === "week")) return "no-taught-week";
  return "no-session-time";
}

/**
 * Where that first session is: the group's room, or that it is online. The
 * same session `firstSessionWhen` dates, so the email's when and where are
 * one session's. The link itself never leaves `placementWhere`.
 */
function firstSessionWhere(run: CourseRunDoc, group: CourseGroupDoc): PlacementWhere | null {
  const first = resolveSessions(run, group).find((session) => session.occurrence === 1);
  if (!first) return null;
  return placementWhere(sessionForWeek(group, first.weekId), sessionModeForWeek(group, first.weekId));
}

/**
 * What one group lends the email every person placed in it is sent: the
 * same for each of them, worked out once (see `loadPublishPlan`).
 */
type GroupEmailFacts = Pick<
  PlacementFacts,
  | "programmeName"
  | "weeklySlot"
  | "firstSession"
  | "firstSessionDay"
  | "where"
  | "sessionMinutes"
  | "groupSize"
  | "weekOneTime"
  | "programmeUrl"
  | "leadName"
>;

/** The group's facilitators as one person placed in it is told them: never that person. */
type FacilitatorsFor = { names: string[]; firstNames: string[] };

/** What the placement email is told about one person in one group. */
function placementFacts(
  run: CourseRunDoc,
  group: CourseGroupDoc,
  name: string,
  facilitators: FacilitatorsFor,
  shared: GroupEmailFacts,
): PlacementFacts {
  return {
    name,
    courseTitle: run.courseTitle,
    runLabel: run.label,
    startDate: formatRunStart(run.startDate) ?? null,
    groupName: group.name.trim() || null,
    facilitatorNames: facilitators.names.length > 0 ? namesInWords(facilitators.names) : null,
    firstSessionWhen: firstSessionWhen(run, group) ?? null,
    firstSessionWhere: firstSessionWhere(run, group),
    facilitatorFirstNames: facilitators.firstNames,
    ...shared,
  };
}

/**
 * THE SESSION THE GROUP'S TWO EMAILS NAME as the one it meets from: its
 * first, or once that has finished, the next one, so somebody told after the
 * group first met is told when they next meet it and never a day already
 * past. The next session is the soonest still to finish on the group's own
 * calendar (`sessionRange`); with none left, it is the first, as it always
 * was. `first` says whether it is the group's first, which is when the
 * person's email says how long week 1 takes. Null when the calendar cannot
 * date a session. The rule is `meetingFromOf` (`./sessions.ts`), which the
 * person's own page asks too, so the page and the email name one session.
 */
function meetingFrom(run: CourseRunDoc, group: CourseGroupDoc, now: Date): { dateKey: string; first: boolean } | null {
  return meetingFromOf(run, group, now);
}

/**
 * WHAT THE GROUP EMAIL THAT TAKES AN ANSWER CALLS THE COURSE: the intake's
 * own name, as the offer they accepted said it, else what the group's other
 * emails say (the programme's short name, then the course's title).
 */
export function groupAnswerCourseName(intakeName: string, programmeName: string | null, courseTitle: string): string {
  return intakeName || (programmeName ?? courseTitle);
}

/**
 * THE FACTS OF THE GROUP EMAIL THAT TAKES AN ANSWER, for one person, built in
 * this one place: the press's plan writes the email from them, and a Remind of
 * a group answer (`src/lib/applications/intakes/decide/groupRemind.ts`) writes
 * the SAME email from them, so the two can never be drawn two ways. The first
 * name the account goes by; the group's name, weekly session, place and
 * campus; the session it meets from (`meetingFrom`); the day to answer by, a
 * London civil date said as "Thu 25 Feb" (null: none, and no email is
 * written); and the person's own page on the intake as a whole address ("" on
 * a copy of the site that does not know its own, or on a run no intake names).
 */
export function groupAnswerFactsOf(input: {
  run: CourseRunDoc;
  group: CourseGroupDoc;
  account: Record<string, unknown> | undefined;
  courseName: string;
  replyBy: string | null;
  page: { termId: string; intakeId: string } | null;
  now: Date;
}): GroupAnswerFacts {
  const { run, group, account, now } = input;
  const from = meetingFrom(run, group, now);
  const base = appUrl();
  const page = input.page ? groupAnswerPagePath(input.page.termId, input.page.intakeId) : null;
  const replyBy = input.replyBy && isValidDateKey(input.replyBy) ? (formatRunStartShort(input.replyBy) ?? null) : null;
  return {
    firstName: account ? firstNameOf(account) : "",
    courseName: input.courseName,
    groupName: group.name.trim() || null,
    session: { weekday: group.session.weekday, startTimeLocal: group.session.startTimeLocal, durationMinutes: group.session.durationMinutes },
    // The weekly slot's own place, not one week's change of room.
    where: placementWhere(group.session, null),
    campus: group.campus,
    firstSession: from ? (formatRunStartShort(from.dateKey) ?? null) : null,
    replyBy,
    pageUrl: base && page ? `${base}${page}` : "",
  };
}

/**
 * The day "Have a look before ..." names: the session's day of the week while
 * it is within the next six days, as people say it ("Tuesday"), and its date
 * on the day itself and further off, where a day's name alone could be read as
 * another ("Tue 3 Nov"), as a freed place's email says the day somebody was
 * told. Null for a date that is not one.
 */
export function sessionDayWords(dateKey: string, now: Date): string | null {
  if (!isValidDateKey(dateKey)) return null;
  const days = daysBetween(londonDateKey(now), dateKey);
  if (days >= 1 && days <= 6) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: COURSE_TZ, weekday: "long" }).format(new Date(`${dateKey}T12:00:00Z`));
  }
  return formatRunStartShort(dateKey) ?? null;
}

/** The group's first and last session, as "Tue 3 Nov", on its own calendar. */
function groupTerm(run: CourseRunDoc, group: CourseGroupDoc): { first: string | null; last: string | null } {
  const range = sessionRange(resolveSessions(run, group));
  return {
    first: range.firstDateKey ? (formatRunStartShort(range.firstDateKey) ?? null) : null,
    last: range.lastDateKey ? (formatRunStartShort(range.lastDateKey) ?? null) : null,
  };
}

/**
 * WHEN THE GROUP IS SAID TO MEET FROM, as "Tue 3 Nov", in both of its emails:
 * the session `meetingFrom` names, so somebody added after the group first
 * met is told when they next meet it ("from Thu 5 Nov to Thu 3 Dec"). Still a
 * date, so wording saved around `{firstSession}` in Email designs reads as it
 * did.
 */
function facilitatingFrom(run: CourseRunDoc, group: CourseGroupDoc, now: Date): string | null {
  const from = meetingFrom(run, group, now);
  return from ? (formatRunStartShort(from.dateKey) ?? null) : null;
}

/**
 * What an incubator's email is told about one person on its run: the weekly
 * session of the group they are placed in, as the facilitators' email says
 * it (its standing slot and place, and its first session on its own
 * calendar), who runs it, and their programme's page. Nothing of the group's
 * name or who facilitates it: the email has no token for either.
 */
function incubatorStartFacts(
  run: CourseRunDoc,
  group: CourseGroupDoc,
  name: string,
  naming: Naming,
  leadName: string | null,
): IncubatorStartFacts {
  return {
    name,
    courseTitle: run.courseTitle,
    runLabel: run.label,
    // A programme with no short name is called what the run's course is.
    programmeName: naming.programmeName ?? run.courseTitle,
    weeklySlot: weeklySlotWords(group.session),
    firstSession: groupTerm(run, group).first,
    // The weekly slot's own place, not one week's change of room.
    where: placementWhere(group.session, null),
    leadName,
    programmeUrl: programmePageUrl(run.id),
  };
}

// ---------------------------------------------------------------------------
// The wording, and the test of it
// ---------------------------------------------------------------------------

/** What a block prints, without the id a seed copy is given afresh by each server. */
function blockWords(block: Block): unknown[] {
  switch (block.type) {
    case "heading":
      return [block.type, block.level, block.text];
    case "richText":
      return [block.type, block.html];
    case "image":
      return [block.type, block.url, block.alt, block.caption ?? ""];
    case "divider":
      return [block.type];
    case "video":
      return [block.type, block.url, block.caption ?? ""];
  }
}

/**
 * A block of "You’re facilitating" as a test is compared, without the
 * facilitators' button to their guide.
 *
 * THE GUIDE'S BUTTON IS LEFT OUT OF WHAT A TEST IS COMPARED WITH. It was
 * added to the seed copy of "You’re facilitating" in November 2026, mid-term,
 * through two optional tokens (`FACILITATING_GUIDE_BUTTON_HTML`). Compared,
 * it would have made the test of every run on a site with no saved copy
 * stale at the deploy, and held the next press, a re-publish to tell one new
 * facilitator included, until somebody sent a test again. So ONE copy of that
 * exact paragraph is left out, and only where the seed has it: straight
 * after the seed's "Open your group" paragraph, the first time that pair
 * appears. A copy moved elsewhere, a second copy, a copy inside another
 * sentence, the same button in other words, and everything else are
 * compared as before.
 */
function facilitatingBlockWords(block: Block): unknown[] {
  // `replace` with a string replaces the first match only.
  return block.type === "richText"
    ? blockWords({
        ...block,
        html: block.html.replace(FACILITATING_GROUP_BUTTON_HTML + FACILITATING_GUIDE_BUTTON_HTML, FACILITATING_GROUP_BUTTON_HTML),
      })
    : blockWords(block);
}

/**
 * One string for the wording of both emails Publish sends: 64 hex characters,
 * equal exactly when each template's subject, blocks and sender name are. A
 * block's id is left out: the seed copy is given new ids every time a server
 * starts, and an id is not wording. So is the facilitators' button to their
 * guide, once, exactly as and where the seed has it (`facilitatingBlockWords`).
 */
export function wordingFingerprint(templates: PublishPlan["templates"]): string {
  const lines = (["allocated", "facilitating"] as const).map((kind) => {
    const template = templates[kind];
    const words = kind === "facilitating" ? facilitatingBlockWords : blockWords;
    return JSON.stringify([kind, template.subject, template.fromName ?? "", template.blocks.map(words)]);
  });
  return createHash("sha256").update(lines.join("\n"), "utf8").digest("hex");
}

/**
 * The fingerprint of the group email that takes an answer: its fixed words,
 * drawn with fixed values (`GROUP_ANSWER_SAMPLES`, which between them carry
 * every line it can say, so every constant it says), and its push with the
 * page it opens. A change of any word, or of the page's address, makes a test
 * of it stale.
 */
export function groupAnswerFingerprint(): string {
  const emails = GROUP_ANSWER_SAMPLES.map((sample) => {
    const email = composeGroupAnswerEmail(sample);
    return email.ok ? [email.subject, email.blocks.map(blockWords)] : ["unwritten"];
  });
  const push = [GROUP_ANSWER_PUSH_SAMPLE.title, GROUP_ANSWER_PUSH_SAMPLE.body, GROUP_ANSWER_PUSH_SAMPLE.url];
  return createHash("sha256").update(JSON.stringify(["group-to-answer", emails, push]), "utf8").digest("hex");
}

export function publishTestId(runId: string): string {
  return `publishtest__${runId}`;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  const stamp = value as { toDate?: () => Date } | null;
  return typeof stamp?.toDate === "function" ? stamp.toDate() : null;
}

/**
 * Where a run stands on its test: none sent, one sent before the wording last
 * changed, or one that still counts. ANYTHING BUT `fresh` HOLDS A PRESS.
 *
 * `answerWording`, when the press would send the group email that takes an
 * answer: the test must have been of that email too (its record carries
 * `answerWording`). One that was not is no test of it ("none"); one of words
 * since changed is stale: "stale" when Email designs' wording changed,
 * "site-stale" when only the site's own words of that email did. A press that
 * would send none asks nothing more of the test, so a test of both still
 * counts for a press of one.
 */
export function testStandingOf(record: Record<string, unknown> | undefined, wording: string, answerWording: string | null = null): PublishTestStanding {
  if (!record || typeof record.wording !== "string") return { state: "none", byUid: null, at: null };
  if (answerWording !== null && record.wording === wording && typeof record.answerWording !== "string") {
    return { state: "none", byUid: null, at: null };
  }
  const fresh = record.wording === wording && (answerWording === null || record.answerWording === answerWording);
  return {
    state: fresh ? "fresh" : record.wording === wording ? "site-stale" : "stale",
    byUid: typeof record.byUid === "string" ? record.byUid : null,
    at: toDate(record.at),
  };
}

/**
 * Record a test that reached whoever sent it, and the wording it was made
 * from: with `answerWording` when it sent the group email that takes an
 * answer too. A test that sent no group email KEEPS the record's earlier
 * test of it while that still matches the email's words as they are now
 * (it never drops a part it did not send); one of words since changed is
 * dropped, as before.
 */
export async function recordPublishTest(db: Firestore, runId: string, byUid: string, wording: string, answerWording: string | null = null): Promise<void> {
  const ref = db.collection(NUDGES).doc(publishTestId(runId));
  await db.runTransaction(async (tx) => {
    const earlier = (await tx.get(ref)).data()?.answerWording;
    const kept = answerWording ?? (earlier === groupAnswerFingerprint() ? earlier : null);
    tx.set(ref, {
      kind: "allocation-test",
      runId,
      byUid,
      at: FieldValue.serverTimestamp(),
      wording,
      ...(kept !== null ? { answerWording: kept } : {}),
    });
  });
}

/** "5:38pm" for a moment today in London, and "Mon 26 Oct at 5:38pm" for one on another day. */
export function testWhen(at: Date, now: Date = new Date()): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: COURSE_TZ, ...options }).format(at);
  const [hour, minute] = part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  const clock = `${twelve}${minute === 0 ? "" : `:${String(minute).padStart(2, "0")}`}${hour < 12 ? "am" : "pm"}`;
  const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: COURSE_TZ, dateStyle: "short" }).format(d);
  if (day(at) === day(now)) return clock;
  return `${part({ weekday: "short", day: "numeric", month: "short" })} at ${clock}`;
}

/**
 * The sentence that holds a press for want of a test, or null when a test
 * still counts. A caller that hands over nothing is refused: a press is never
 * let through by an answer nobody gave.
 */
export function publishTestBlocker(test: TestState | undefined): string | null {
  if (test === "fresh") return null;
  if (test === "stale") {
    return "The wording of these emails changed in Email designs after the last test. Send yourself a test again before you publish.";
  }
  if (test === "site-stale") {
    // Said only on Send groups: the email that asks arises only on a run an intake names.
    return "The site’s own words in the email that asks people to accept their group changed after the last test. Send yourself a test again before you send groups.";
  }
  return "Nobody has sent themselves a test of these emails yet. Send yourself one before you publish.";
}

// ---------------------------------------------------------------------------
// The facilitators' marker, and the press in progress
// ---------------------------------------------------------------------------

export function facilitatingMarkerId(runId: string, groupId: string, uid: string): string {
  return `facilitating__${runId}__${groupId}__${uid}`;
}

function isAlreadyExists(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 6 || code === "already-exists" || code === "ALREADY_EXISTS";
}

/**
 * Claim one facilitator's email for one group, before it is sent. The marker
 * is created at a fixed id, so of two presses only one can claim it. False
 * when it was claimed already.
 */
export async function claimFacilitatorEmail(
  db: Firestore,
  runId: string,
  facilitator: PlannedFacilitator,
  byUid: string,
): Promise<boolean> {
  try {
    await db.collection(NUDGES).doc(facilitator.markerId).create({
      kind: "group-facilitating",
      runId,
      groupId: facilitator.groupId,
      uid: facilitator.uid,
      state: "sending",
      claimedAt: FieldValue.serverTimestamp(),
      byUid,
    });
    return true;
  } catch (err) {
    if (isAlreadyExists(err)) return false;
    throw err;
  }
}

/** What became of a claimed email. A send that threw gives the claim back, so the next press tries again. */
export async function settleFacilitatorEmail(
  db: Firestore,
  facilitator: PlannedFacilitator,
  delivery: "sent" | "held" | "suppressed" | "failed",
): Promise<void> {
  const ref = db.collection(NUDGES).doc(facilitator.markerId);
  if (delivery === "failed") {
    await ref.delete();
    return;
  }
  await ref.update({ state: delivery, settledAt: FieldValue.serverTimestamp() });
}

export function joinedMarkerId(runId: string, groupId: string, facilitatorUid: string, uid: string): string {
  return `joined__${runId}__${groupId}__${facilitatorUid}__${uid}`;
}

/**
 * Claim the announcement of each of these people to one facilitator, before
 * the email goes. A first announcement is created at a fixed id, so of two
 * presses only one can claim it; one that failed before is taken back from
 * `failed` in a transaction, for the same reason. Answers the people this
 * press claimed: an empty list when another press had claimed them all.
 */
export async function claimJoined(
  db: Firestore,
  runId: string,
  letter: Pick<PlannedJoined, "groupId" | "uid">,
  people: readonly PlannedJoined["people"][number][],
  byUid: string,
): Promise<PlannedJoined["people"]> {
  const claimed: PlannedJoined["people"] = [];
  for (const person of people) {
    const ref = db.collection(NUDGES).doc(person.markerId);
    if (person.retry) {
      const taken = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || (snap.data() ?? {}).state !== "failed") return false;
        tx.update(ref, { state: "sending", claimedAt: FieldValue.serverTimestamp(), byUid });
        return true;
      });
      if (taken) claimed.push(person);
      continue;
    }
    try {
      await ref.create({
        kind: "group-joined",
        runId,
        groupId: letter.groupId,
        uid: letter.uid,
        joinedUid: person.uid,
        state: "sending",
        claimedAt: FieldValue.serverTimestamp(),
        byUid,
      });
      claimed.push(person);
    } catch (err) {
      if (!isAlreadyExists(err)) throw err;
    }
  }
  return claimed;
}

/**
 * What became of a claimed announcement. A send that threw marks each claim
 * `failed`, so the next press announces them again, whoever else it tells.
 */
export async function settleJoined(
  db: Firestore,
  people: readonly PlannedJoined["people"][number][],
  delivery: "sent" | "held" | "suppressed" | "failed",
): Promise<void> {
  for (const person of people) {
    await db
      .collection(NUDGES)
      .doc(person.markerId)
      .update({ state: delivery, settledAt: FieldValue.serverTimestamp() });
  }
}

export function leftMarkerId(runId: string, groupId: string, facilitatorUid: string, uid: string): string {
  return `left__${runId}__${groupId}__${facilitatorUid}__${uid}`;
}

/**
 * Claim the announcement to one facilitator that each of these people is no
 * longer in their group, before the email goes: created at a fixed id, or
 * taken back from `failed`, as `claimJoined` claims "joined". Answers the
 * people this press claimed.
 */
export async function claimLeft(
  db: Firestore,
  runId: string,
  letter: PlannedLeft,
  people: readonly PlannedLeft["people"][number][],
  byUid: string,
): Promise<PlannedLeft["people"]> {
  const claimed: PlannedLeft["people"] = [];
  for (const person of people) {
    const ref = db.collection(NUDGES).doc(person.markerId);
    if (person.retry) {
      const taken = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || (snap.data() ?? {}).state !== "failed") return false;
        tx.update(ref, { state: "sending", claimedAt: FieldValue.serverTimestamp(), byUid });
        return true;
      });
      if (taken) claimed.push(person);
      continue;
    }
    try {
      await ref.create({
        kind: "group-left",
        runId,
        groupId: letter.groupId,
        uid: letter.uid,
        leftUid: person.uid,
        state: "sending",
        claimedAt: FieldValue.serverTimestamp(),
        byUid,
      });
      claimed.push(person);
    } catch (err) {
      if (!isAlreadyExists(err)) throw err;
    }
  }
  return claimed;
}

/** What became of a claimed "no longer in" email: `failed` lets the next press announce them again. */
export async function settleLeft(
  db: Firestore,
  people: readonly PlannedLeft["people"][number][],
  delivery: "sent" | "held" | "suppressed" | "failed",
): Promise<void> {
  for (const person of people) {
    await db
      .collection(NUDGES)
      .doc(person.markerId)
      .update({ state: delivery, settledAt: FieldValue.serverTimestamp() });
  }
}

/**
 * Forget a moved person's time in the groups they moved between, once their
 * email has gone (`PlannedMoved.forget`). Never fails a press: a marker left
 * behind costs at most one announcement that is not sent again.
 */
export async function forgetMoveMarkers(db: Firestore, moved: Pick<PlannedMoved, "forget">): Promise<void> {
  for (const id of moved.forget) {
    await db
      .collection(NUDGES)
      .doc(id)
      .delete()
      .catch((err) => console.error("[allocation publish] could not forget a marker", id, err));
  }
}

// ---------------------------------------------------------------------------
// The programme that names the run
// ---------------------------------------------------------------------------

/** The programme that names a run, as far as Publish needs it. */
type Naming = {
  /**
   * Its lead, while they still meet the bar a lead is appointed behind: who
   * signs the facilitators' email and runs an incubator's sessions, and who
   * is never sent "You're facilitating".
   */
  lead: RunLead | null;
  /** Its short name ("AGI Strategy"), or null when it has none. */
  programmeName: string | null;
  /** Its kind: an incubator's people are sent their own email. */
  kind: ProgrammeKind | null;
};

const NAMED_BY_NOBODY: Naming = { lead: null, programmeName: null, kind: null };

/**
 * The programme that names this run: its kind, its short name and its lead.
 * Both come from the one answer (`./programmeLead.ts`): one programme naming
 * the run or nobody, and its lead only while they still meet the bar, so a
 * lead who has been replaced, or no longer stands, signs nothing: the
 * facilitators' sign-off is an optional unit, and goes without them. The
 * lead who signs is the one reading or pressing while they stand as a lead
 * (`signerUid`), else the first who stands.
 */
async function namingOf(db: Firestore, runId: string, signerUid: string): Promise<Naming> {
  const naming = await readNamingProgramme(db, runId);
  if (!naming) return NAMED_BY_NOBODY;
  const lead = await readSigningLead(db, runId, signerUid, naming);
  return { lead, programmeName: naming.shortName, kind: naming.kind };
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

/**
 * The run's groups as the form's facts are read against them: each one's id
 * and weekly session, archived ones included, because a group archived after
 * placements landed still holds its people and Publish still writes to them.
 * Every route that reads a plan reads this, and hands it to
 * `formPlaceFactsFor`, so the plan knows who is placed outside the times they
 * gave by the board's own reading.
 */
export async function readGroupSessions(
  db: Firestore,
  runId: string,
): Promise<{ id: string; session: CourseGroupDoc["session"] }[]> {
  const snap = await db.collection("courseGroups").where("runId", "==", runId).limit(50).get();
  return snap.docs.map((doc) => {
    const group = normalizeCourseGroup(doc.id, doc.data() ?? {});
    return { id: group.id, session: group.session };
  });
}

async function readUsers(db: Firestore, uids: Iterable<string>): Promise<Map<string, Record<string, unknown>>> {
  const list = [...new Set([...uids].filter(Boolean))];
  const out = new Map<string, Record<string, unknown>>();
  if (list.length === 0) return out;
  const docs = await db.getAll(...list.map((uid) => db.collection("users").doc(uid)));
  for (const doc of docs) if (doc.exists) out.set(doc.id, doc.data() ?? {});
  return out;
}

/**
 * Everything a press of Publish would do for this caller, read and decided
 * now. Writes nothing and sends nothing. The route has already decided that
 * the caller is an admin, one of the run's track leads or the lead of the
 * programme that names it (`doesTrackLeadWork`), and has read the run's rows
 * (see `PlanInput`).
 *
 * A RUN WAITING FOR ITS INTAKE'S WEEK 1 (`readRunsAwaitingWeekOne`): an
 * intake of a per-course term names it and has no week 1 set, so whatever
 * first day the run holds is one nobody set on the intake (a run made before
 * intakes' runs were made with none holds its term's first day). The plan
 * reads it as having no first day, so no email in it names a session; every
 * group it cannot date is refused for `week-one-not-set`, which each email's
 * composer says in the one sentence that names where the day is set
 * (`WEEK_ONE_NOT_SET`), in the place of the run editor's "set the start date
 * on the run"; and the plan carries that sentence whatever its groups hold,
 * so a press is refused while the week 1 is not set. A run no intake names is
 * read as it always was.
 */
export async function loadPublishPlan(db: Firestore, given: CourseRunDoc, input: PlanInput): Promise<PublishPlan> {
  const runId = given.id;
  const now = new Date();
  const awaitingWeekOne = (await readRunsAwaitingWeekOne(db)).has(runId);
  const run: CourseRunDoc = awaitingWeekOne ? { ...given, startDate: "" } : given;
  // Why a group has no first session, said for this run: with no first day because its intake's week 1 is not set,
  // the day is the intake's to set.
  const whyNoFirst = (group: CourseGroupDoc): NoFirstSession => {
    const why = whyNoFirstSession(run, group);
    return awaitingWeekOne && why === "no-start-date" ? "week-one-not-set" : why;
  };
  const templatesRead = Promise.all([
    loadCourseEmailTemplate("course-allocated"),
    loadCourseEmailTemplate("course-allocated-incubator"),
    loadCourseEmailTemplate("course-facilitating"),
  ]);
  // Same cost ceiling as the board's read. Groups are NOT filtered on
  // archived here: a group archived after placements landed still owns those
  // placements, and its members' emails still need its name and slot.
  const [groupSnap, testSnap, naming] = await Promise.all([
    db.collection("courseGroups").where("runId", "==", runId).limit(50).get(),
    db.collection(NUDGES).doc(publishTestId(runId)).get(),
    namingOf(db, runId, input.signerUid ?? ""),
  ]);
  const [inAGroup, onAnIncubator, facilitating] = await templatesRead;
  // The people's email is the one for the kind of programme that names the
  // run (see the note at the top), and the wording in force is that one's.
  const incubator = naming.kind === "incubator";
  const templates = { allocated: incubator ? onAnIncubator : inAGroup, facilitating };
  const wording = wordingFingerprint(templates);
  const testRecord = testSnap.exists ? testSnap.data() : undefined;
  const test = testStandingOf(testRecord, wording);

  const empty: PublishPlan = {
    adminOnly: false,
    incubator,
    unplaced: [],
    gaveBack: [],
    refusals: [],
    people: [],
    moved: [],
    facilitators: [],
    joined: [],
    left: [],
    outside: [],
    notesNeeded: [],
    emptyGroups: [],
    intake: null,
    templates,
    wording,
    answerWording: null,
    test,
    names: new Map(),
  };
  // A RUN THE APPLICATION FORM FILLS IS PUBLISHED BY AN ADMIN OR THE LEAD OF
  // ITS PROGRAMME, and the plan for anybody else says only that, and nothing
  // about who is on it. So is a run an intake names whose placing board this
  // caller cannot read.
  if (input.adminOnly || input.intake === "unreadable") return { ...empty, adminOnly: true };
  // A run no intake names: everything below is exactly as it always was.
  // (A caller that hands no answer at all is one: `undefined` reads as none.)
  const intake = input.intake ?? null;

  const accepted = input.accepted;
  const groupById = new Map<string, CourseGroupDoc>();
  for (const doc of groupSnap.docs) {
    const group = normalizeCourseGroup(doc.id, doc.data() ?? {});
    groupById.set(group.id, group);
  }

  // Join by construction: each accepted applicant's enrolment lives at
  // exactly one deterministic path.
  const enrolmentSnaps = accepted.length
    ? await db.getAll(...accepted.map((row) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, row.uid))))
    : [];
  const enrolmentByUid = new Map<string, CourseEnrolmentDoc>();
  for (const snap of enrolmentSnaps) {
    if (!snap.exists) continue;
    const enrolment = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
    enrolmentByUid.set(enrolment.uid, enrolment);
  }

  // NOBODY WHO GAVE THEIR PLACE BACK IS OWED ANYTHING (see the note at the
  // top). This asks the question their card asks, of the facts the card is
  // drawn from. A person with no facts, or a plan read with none, gave
  // nothing back, as a card with no facts says nothing. Names come from the
  // application's own copy, as the unplaced ones' do.
  const gaveBack = (uid: string): boolean => {
    const seat = enrolmentByUid.get(uid);
    return gaveTheirPlaceBack(input.formPlaces?.get(uid), { putBack: seat !== undefined && enrolmentIsPutBack(seat) });
  };

  // Unplaced = accepted but without an active enrolment in a group that is
  // still there (the board shows somebody whose group has gone back in its
  // pool). Names come from the application's own copy: the refusal path
  // reads no account.
  //
  // NOBODY WHO HAS LEFT THE RUN IS WAITED FOR. An enrolment withdrawn by its
  // owner or removed by staff (`enrolmentHasLeft`) may sit beside a row that
  // still says Accepted, because changing that row is an admin's step, and
  // the lead who removed them cannot take it. They are not somebody to
  // place: the board names them as having left, and Publish neither waits
  // for them nor writes to them. Somebody accepted with no enrolment at all
  // is still waited for.
  //
  // NOR IS ANYBODY WITH NO GROUP WHO GAVE THEIR PLACE BACK. Somebody handed
  // over and never placed whose card says "Gave their place back" is nobody
  // to place either: their row can still say Accepted, and only an admin can
  // change it. The board's rail leaves them out of who is still to place by
  // the same answer (`boardTally`), so the board and the press agree.
  const groupOf = (uid: string): CourseGroupDoc | null => {
    const e = enrolmentByUid.get(uid);
    if (!e || e.groupId === null || e.status !== "active" || !groupById.has(e.groupId)) return null;
    return groupById.get(e.groupId) ?? null;
  };
  const hasLeftTheRun = (uid: string): boolean => {
    const e = enrolmentByUid.get(uid);
    return e !== undefined && enrolmentHasLeft(e.status);
  };
  //
  // ON A RUN AN INTAKE NAMES, WHO A PRESS WAITS FOR IS ITS PLACING BOARD'S
  // "NOT PLACED", AND NOBODY ELSE: people holding a place in no group that
  // still meets, less anybody held back. An offer nobody has answered yet
  // (its row on the run is written as the offer is sent) is not waited for,
  // as the board says ("They join this list when they say yes").
  const unplaced = intake
    ? [...intake.notPlaced]
    : accepted
        .filter((row) => !hasLeftTheRun(row.uid) && groupOf(row.uid) === null && !gaveBack(row.uid))
        .map((row) => row.displayName || "NAISI member");

  // WHETHER PUBLISH HAS TOLD THEM ABOUT A GROUP: the question every reader of
  // a placement asks. A told seat stays told whatever group it is moved to,
  // and is never sent the first email about a group again.
  const told = (uid: string): boolean => {
    const seat = enrolmentByUid.get(uid);
    return seat !== undefined && placementIsTold(seat);
  };

  // How many are placed in each group, told or not: whether a group has
  // anybody in it for its facilitators to be told about at all. And how many
  // of them Publish has told already: where each facilitator's count starts,
  // and the people the group's roster names now, somebody moved into it
  // since they were told among them. Somebody who gave their place back
  // still sits in their group until they are Removed, so it is not empty; a
  // group with nobody else in it keeps its facilitators waiting, as one
  // nobody in which can be told yet does.
  const placedIn = new Map<string, number>();
  const toldIn = new Map<string, number>();
  for (const row of accepted) {
    const group = groupOf(row.uid);
    if (!group) continue;
    placedIn.set(group.id, (placedIn.get(group.id) ?? 0) + 1);
    if (told(row.uid)) toldIn.set(group.id, (toldIn.get(group.id) ?? 0) + 1);
  }

  // Everyone placed but not yet told: their first email about their group.
  // The stamp is the once-only guard: it is written after their email went.
  // Of them, nobody who gave their place back is owed an email (`gaveBack`).
  const placedUntold = accepted.flatMap((row) => {
    const group = groupOf(row.uid);
    return group && !told(row.uid) ? [{ row, group }] : [];
  });
  // On a run an intake names, nobody held back is owed one either: a hold
  // counts only while they are in no group that still meets, so once placed
  // in one, the next press tells them. Nor is anybody seated before they
  // answered their offer (its row on the run is written as the offer is
  // sent): nobody is told a group before they have said yes, and the first
  // press after their yes tells them.
  const waitsForTheirYes = (uid: string): boolean => intake?.unanswered.has(uid) ?? false;
  const owed = placedUntold.filter(({ row }) => !gaveBack(row.uid) && !(intake?.heldBack.has(row.uid) ?? false) && !waitsForTheirYes(row.uid));
  const givenBack = placedUntold
    .filter(({ row }) => gaveBack(row.uid))
    .map(({ row }) => row.displayName || "NAISI member");

  // Everyone told and moved since, into a group other than the one they were
  // told about (`movedSinceTold`): "You’ve moved". The group they were told
  // about is read from the run's groups, archived ones too, for its name.
  const movedOwed = accepted.flatMap((row) => {
    const group = groupOf(row.uid);
    const seat = enrolmentByUid.get(row.uid);
    if (!group || !seat || !movedSinceTold(seat) || gaveBack(row.uid) || waitsForTheirYes(row.uid)) return [];
    const fromId = groupToldAbout(seat);
    return [{ row, group, from: fromId ? (groupById.get(fromId) ?? null) : null }];
  });

  // The facilitators of every live group, and whether each has been told
  // about that group yet. Only a group with somebody in it is one they are
  // told about; a group still empty is named so the board can say why its
  // facilitators are waiting. Which of the others are owed their email now
  // is settled once the people's addresses are read, below.
  const facilitatorSlots: { group: CourseGroupDoc; uid: string; markerId: string }[] = [];
  for (const group of groupById.values()) {
    if (group.archived) continue;
    for (const uid of group.facilitatorUids) {
      // NEVER THE LEAD WHO SIGNS (the lead who pressed, or with an admin
      // pressing the first lead who stands): the email is theirs to sign.
      // Left out here, before anything is counted, so no count, test, press
      // or report includes them (see the note at the top).
      if (uid === naming.lead?.uid) continue;
      facilitatorSlots.push({ group, uid, markerId: facilitatingMarkerId(runId, group.id, uid) });
    }
  }
  const markers = facilitatorSlots.length
    ? await db.getAll(...facilitatorSlots.map((slot) => db.collection(NUDGES).doc(slot.markerId)))
    : [];
  const toldMarkers = new Set(markers.filter((snap) => snap.exists).map((snap) => snap.id));
  /** When each facilitator was told about each group: who has joined since is who they are told about. */
  const toldAt = new Map(markers.filter((snap) => snap.exists).map((snap) => [snap.id, toDate(snap.data()?.claimedAt)] as const));
  const untold = facilitatorSlots.filter((slot) => !toldMarkers.has(slot.markerId));
  const mayTell = untold.filter((slot) => (placedIn.get(slot.group.id) ?? 0) > 0);
  const emptyGroups = [
    ...new Set(
      untold
        .filter((slot) => (placedIn.get(slot.group.id) ?? 0) === 0)
        .map((slot) => slot.group.name.trim() || "A group with no name"),
    ),
  ];

  // One read for every account this needs: the people owed an email
  // (address and greeting), and every facilitator of their groups and of the
  // groups that may be owed a facilitators' email (names, and for those owed
  // one, the address). The programme's lead is read by \`namingOf\`.
  const uids = new Set<string>();
  for (const { row, group } of owed) {
    uids.add(row.uid);
    for (const uid of group.facilitatorUids) uids.add(uid);
  }
  for (const slot of mayTell) for (const uid of slot.group.facilitatorUids) uids.add(uid);
  // And everybody moved since they were told, with the facilitators of the
  // group they are in now (their email names them) and of the one they left.
  for (const { row, group, from } of movedOwed) {
    uids.add(row.uid);
    for (const uid of group.facilitatorUids) uids.add(uid);
    for (const uid of from?.facilitatorUids ?? []) uids.add(uid);
  }
  const users = await readUsers(db, uids);
  const names = new Map<string, string>();
  for (const [uid, data] of users) names.set(uid, displayNameOf(data));
  // The first name the lead goes by, while they still stand.
  const leadName = naming.lead?.firstName || null;

  // The group's facilitators as a person placed in it is told them: never
  // the person themselves. A facilitator who holds a place sits in the group
  // they facilitate, so they are placed in it and told it like anybody else,
  // and their own email names the others who facilitate it, or nobody (the
  // email then leaves that sentence out). Their "You’re facilitating" email,
  // below, is the one that tells them they facilitate it. Whole names for
  // wording saved before the board's, first names for the board's.
  const facilitatorNamesOf = (group: CourseGroupDoc, recipientUid: string): FacilitatorsFor => {
    const others = group.facilitatorUids.filter((uid) => uid !== recipientUid).map((uid) => users.get(uid));
    return {
      names: others.map((data) => (data ? displayNameOf(data) : "")).filter(Boolean),
      firstNames: others.map((data) => (data ? firstNameOf(data) : "")).filter(Boolean),
    };
  };

  // ── Who is written to, and where ────────────────────────────────────────
  // Each person owed an email, with the name it greets them by and the
  // address it goes to.
  const addressed = owed.map(({ row, group }) => {
    const data = users.get(row.uid);
    return {
      row,
      group,
      name: data ? displayNameOf(data) : row.displayName || "NAISI member",
      // The proven address: `users.email` is the Google sign-in address. The
      // application's own copy is the fallback for a since-deleted account.
      to: emailOf(data) || row.email?.trim() || null,
    };
  });

  // ── How many each group's emails count ──────────────────────────────────
  // The people in each group this press writes to: everybody owed an email
  // there who has an address. A press takes the people first, so a press
  // that carries a facilitator's email carries every one of these.
  const writesIn = new Map<string, number>();
  for (const person of addressed) {
    if (person.to) writesIn.set(person.group.id, (writesIn.get(person.group.id) ?? 0) + 1);
  }

  // ── Who is placed outside the times they gave ────────────────────────────
  // Of the people owed their group's email, those whose group meets at a time
  // they said they cannot make: the one answer the board's card and the
  // readiness check ask (`placedOutsideTheirTimes`), of the same facts. Each
  // waits for a choice, made for them in that group (`noteStandingFor`).
  const timesGiven = (row: CourseApplicationDoc) => {
    const place = row.fromForm !== null ? input.formPlaces?.get(row.uid) : undefined;
    return {
      availability: row.availability
        .split(",")
        .map((label) => label.trim())
        .filter(Boolean),
      fromForm:
        place && place.availability !== undefined && place.canMakeGroupIds !== undefined
          ? { availability: place.availability, canMakeGroupIds: place.canMakeGroupIds }
          : null,
    };
  };
  // Everybody owed, with an address or not, so this is the same list the
  // readiness check names from the seats alone. NEVER ON A RUN AN INTAKE
  // NAMES: its placing board says who is placed outside their time, and warns
  // without stopping, so no note is ever waited for there.
  const outsideOwed = intake
    ? []
    : addressed.filter(({ row, group }) => placedOutsideTheirTimes(timesGiven(row), { id: group.id, sessionLabel: sessionLabelOf(group.session) }));
  const notes = outsideOwed.length > 0 ? await readPlacementNotes(db, runId, outsideOwed.map(({ row }) => row.uid)) : new Map();
  const outside: PlannedOutside[] = outsideOwed.map(({ row, group, name }) => {
    const stored = notes.get(row.uid) ?? null;
    return {
      uid: row.uid,
      name,
      groupId: group.id,
      groupName: group.name.trim() || "A group with no name",
      meets: weeklySlotWords(group.session),
      note: noteStandingFor(stored, group.id),
      fromForm: row.fromForm ? { roundId: row.fromForm.roundId, programmeId: row.fromForm.programmeId } : null,
    };
  });
  const noteFor = new Map(outside.map((entry) => [entry.uid, entry.note] as const));
  const notesNeeded = outside.filter((entry) => entry.note.state === "missing").map((entry) => entry.name);

  // ── Week 1's time ────────────────────────────────────────────────────────
  // Read for each group of a fellowship's run whose people are owed their
  // email, as its people read week 1 (the group's own copy, else the run's,
  // `resolveWeekDoc`), and timed by the one function (`weekReadingTime`):
  // its This week's "In all", or its materials' own minutes. Nothing for a
  // week that is not published. An incubator's email says nothing of it.
  const weekOneTimes = new Map<string, string | null>();
  if (!incubator) {
    const groups = [...new Map(owed.map(({ group }) => [group.id, group])).values()];
    const weeks = await Promise.all(groups.map((group) => resolveWeekDoc(db, runId, group.id, weekDocId(1))));
    groups.forEach((group, at) => weekOneTimes.set(group.id, weekReadingTime(weeks[at].week)));
  }

  /**
   * What a group lends each of its people's emails. THE GROUP'S SIZE is the
   * people in it who will have been told once this press is done, those told
   * before it and those it writes to, the number the facilitators' email and
   * the roster say: never somebody untold, and never somebody who gave their
   * place back. WEEK 1'S TIME only while the session the email names is the
   * group's first: somebody told after the group has met is told when they
   * next meet it, and week 1 is behind them.
   */
  const groupEmailFacts = (group: CourseGroupDoc): GroupEmailFacts => {
    const from = meetingFrom(run, group, now);
    return {
      // A run no programme names is called what its course is.
      programmeName: naming.programmeName ?? run.courseTitle,
      weeklySlot: weeklySlotWords(group.session),
      firstSession: from ? (formatRunStartShort(from.dateKey) ?? null) : null,
      firstSessionDay: from ? sessionDayWords(from.dateKey, now) : null,
      // The weekly slot's own place, not one week's change of room.
      where: placementWhere(group.session, null),
      sessionMinutes: group.session.durationMinutes > 0 ? group.session.durationMinutes : null,
      groupSize: (toldIn.get(group.id) ?? 0) + (writesIn.get(group.id) ?? 0),
      weekOneTime: from?.first ? (weekOneTimes.get(group.id) ?? null) : null,
      programmeUrl: programmePageUrl(runId),
      leadName: naming.programmeName ? leadName : null,
    };
  };

  // ── The people's emails ─────────────────────────────────────────────────
  // "Placed in a group", or on a run an incubator names "Placed on an
  // incubator", which names no group (see the note at the top).
  const people: PlannedPerson[] = [];
  const refusedPeople = new Map<string, RefusedGroup>();
  const refusedIncubator = new Map<string, RefusedIncubatorGroup>();
  const writeIncubatorStart = (group: CourseGroupDoc, name: string): WrittenEmail | null => {
    const written = composeIncubatorStartEmail(onAnIncubator, incubatorStartFacts(run, group, name, naming, leadName));
    if (!written.ok && !refusedIncubator.has(group.id)) {
      refusedIncubator.set(group.id, {
        name: group.name.trim(),
        problems: written.problems,
        ...(written.problems.some((problem) => problem.kind === "missing" && problem.token === "firstSession")
          ? { noFirstSession: whyNoFirst(group) }
          : {}),
      });
    }
    return written.ok ? { subject: written.subject, blocks: written.blocks } : null;
  };
  const writePlacement = (group: CourseGroupDoc, name: string, uid: string): WrittenEmail | null => {
    const facts = placementFacts(run, group, name, facilitatorNamesOf(group, uid), groupEmailFacts(group));
    const written = composePlacementEmail(inAGroup, facts);
    if (!written.ok && !refusedPeople.has(group.id)) {
      refusedPeople.set(group.id, {
        name: group.name.trim(),
        problems: written.problems,
        ...(written.problems.some((problem) => problem.kind === "no-first-session")
          ? { noFirstSession: whyNoFirst(group) }
          : {}),
      });
    }
    return written.ok ? { subject: written.subject, blocks: written.blocks } : null;
  };
  // THE GROUP EMAIL THAT TAKES AN ANSWER (`./sendGroups/answerEmail.ts`):
  // fixed words, the site's own sender, and the day to answer by the press
  // carries. Its refusals are its own (`groupAnswerRefusal`); with no day
  // handed over it is not written and nothing is refused, since the day is
  // chosen at the press, which refuses without one.
  const refusedAnswer = new Map<string, RefusedAnswerGroup>();
  const replyByKey = input.groupReplyBy && isValidDateKey(input.groupReplyBy) ? input.groupReplyBy : null;
  const replyByDay = replyByKey ? (formatRunStartShort(replyByKey) ?? null) : null;
  // What the email and its push call the course: the name the offer they accepted said, else what the group's other emails say.
  const courseName = groupAnswerCourseName(intake?.courseName ?? "", naming.programmeName, run.courseTitle);
  const answerPage = intake ? groupAnswerPagePath(intake.termId, intake.intakeId) : null;
  const writeGroupAnswer = (group: CourseGroupDoc, uid: string): WrittenEmail | null => {
    const written = composeGroupAnswerEmail(
      groupAnswerFactsOf({ run, group, account: users.get(uid), courseName, replyBy: replyByKey, page: intake ? { termId: intake.termId, intakeId: intake.intakeId } : null, now }),
    );
    if (written.ok) return { subject: written.subject, blocks: written.blocks };
    const problems = written.problems.filter((problem) => problem.kind !== "no-reply-by");
    if (problems.length > 0 && !refusedAnswer.has(group.id)) {
      refusedAnswer.set(group.id, {
        name: group.name.trim(),
        problems,
        ...(problems.some((problem) => problem.kind === "no-first-session") ? { noFirstSession: whyNoFirst(group) } : {}),
      });
    }
    return null;
  };
  // EACH PERSON'S EMAIL IS CHOSEN IN ONE PLACE (`groupEmailFor`), asked once
  // for each of them, and written by the writer and the wording it names.
  // Nothing after this loop asks which it was, only what it asked of them
  // (`PlannedPerson.asks`). Each of the first two writers reads its own
  // wording, which is the run's `templates.allocated` for the one the run's
  // kind names, so a test of the wording in force is of what goes; the third
  // writes fixed words, fingerprinted on their own (`answerWording`).
  const writeChosen = (
    chosen: GroupEmailKind,
    group: CourseGroupDoc,
    name: string,
    uid: string,
  ): { email: WrittenEmail | null; fromName: string | undefined } => {
    switch (chosen) {
      case "placed-in-a-group":
        return { email: writePlacement(group, name, uid), fromName: inAGroup.fromName };
      case "placed-on-an-incubator":
        return { email: writeIncubatorStart(group, name), fromName: onAnIncubator.fromName };
      case "group-to-answer":
        // The site's own sender: its words are no template's.
        return { email: writeGroupAnswer(group, uid), fromName: undefined };
    }
  };
  const askedOf = intake ? { termId: intake.termId, intakeId: intake.intakeId } : null;
  for (const { row, group, name, to } of addressed) {
    const chosen = groupEmailFor({
      uid: row.uid,
      incubator,
      intake: askedOf,
      place: intake?.places?.get(row.uid) ?? null,
      facilitatesTheirGroup: group.facilitatorUids.includes(row.uid),
    });
    const writer = writeChosen(chosen, group, name, row.uid);
    const written = writer.email;
    if (chosen === "group-to-answer") {
      // Its own three choices are its question: no note, and no "Can you make this time?".
      people.push({
        uid: row.uid,
        name,
        to,
        groupId: group.id,
        groupName: group.name,
        email: written,
        chosen,
        fromName: writer.fromName,
        asks: {
          replyBy: replyByKey,
          push:
            replyByDay && answerPage
              ? { title: GROUP_ANSWER_PUSH_TITLE, body: groupAnswerPushBody(courseName, group.name.trim(), replyByDay), url: answerPage }
              : null,
        },
      });
      continue;
    }
    // A saved note goes above the site's own details, in this email only.
    const note = noteFor.get(row.uid);
    const noted = written && note?.state === "noted" ? withPlacementNote(written, note.text) : written;
    // The site's own section: the group's campus, and "Can you make this
    // time?" with its two buttons, which a facilitator sitting in the group
    // they facilitate is not asked (`./timeAnswer/emailSection.ts`).
    const url = programmePageUrl(runId);
    people.push({
      uid: row.uid,
      name,
      to,
      groupId: group.id,
      groupName: group.name,
      email:
        noted && url
          ? withTimeQuestion(noted, {
              campus: group.campus,
              asks: !group.facilitatorUids.includes(row.uid),
              incubator,
              programmeUrl: url,
            })
          : noted,
      chosen,
      fromName: writer.fromName,
      asks: null,
    });
  }

  // ── "You’ve moved" ───────────────────────────────────────────────────────
  // Each person told about a group and moved since: their new group, when it
  // next meets counted from now (never a first session gone by), where, its
  // facilitators, that it replaces the group they were told about, and "Can
  // you make this time?" (not for somebody still asked to accept their group,
  // whose own page asks about it). Fixed words: nothing here can refuse a press. They
  // are counted in their new group already (`toldIn`): they see it now.
  const moved: PlannedMoved[] = movedOwed.map(({ row, group, from }) => {
    const data = users.get(row.uid);
    const name = data ? displayNameOf(data) : row.displayName || "NAISI member";
    // Their next session in the group is the first they are due at there: a
    // move made mid-term leaves its earlier weeks with the group they left,
    // and a week visiting another group's session is that session's. With no
    // record and no visit, every week is the group's, as it always was.
    const seat = enrolmentByUid.get(row.uid);
    const theirs = resolveSessions(run, group).filter((session) => !seat || groupForWeek(seat, session.weekNumber) === group.id);
    const next = sessionRange(theirs, now).next;
    return {
      uid: row.uid,
      name,
      to: emailOf(data) || row.email?.trim() || null,
      groupId: group.id,
      groupName: group.name,
      fromGroupId: from?.id ?? null,
      fromGroupName: from?.name.trim() || null,
      email: composeMovedEmail({
        name: (data ? firstNameOf(data) : "") || firstWord(row.displayName ?? ""),
        incubator,
        programmeName: naming.programmeName ?? run.courseTitle,
        groupName: group.name,
        fromGroupName: from?.name.trim() || null,
        weeklySlot: weeklySlotWords(group.session),
        nextSession: next?.dateKey ? (formatRunStartShort(next.dateKey) ?? null) : null,
        // The weekly slot's own place, not one week's change of room.
        where: placementWhere(group.session, null),
        sessionMinutes: group.session.durationMinutes > 0 ? group.session.durationMinutes : null,
        facilitatorFirstNames: facilitatorNamesOf(group, row.uid).firstNames,
        campus: group.campus,
        // A facilitator sitting in the group they facilitate is not asked.
        // Nor is somebody still asked to accept their group: their own page
        // asks them about the group they are in now, with its three choices,
        // and one question about one group is enough.
        asks: !group.facilitatorUids.includes(row.uid) && !(seat !== undefined && groupAnswerAsked(seat)),
        programmeUrl: programmePageUrl(runId),
        leadName: naming.programmeName ? leadName : null,
      }),
      // Their time in the group they left, and any earlier time out of the
      // group they joined, is over once they are told.
      forget: [
        ...(from ? from.facilitatorUids.map((uid) => joinedMarkerId(runId, from.id, uid, row.uid)) : []),
        ...group.facilitatorUids.map((uid) => leftMarkerId(runId, group.id, uid, row.uid)),
      ],
    };
  });

  // ── Who each facilitators' email counts ─────────────────────────────────
  // The people in each group this press writes to (`writesIn`, above).
  // A facilitator is told about a group once somebody in it is told: a group
  // whose people this press cannot write to waits, as an empty one does, for
  // the press that tells somebody there.
  const owedFacilitators = mayTell.filter(
    (slot) => (toldIn.get(slot.group.id) ?? 0) + (writesIn.get(slot.group.id) ?? 0) > 0,
  );

  // ── Week 1's guide on the group page ─────────────────────────────────────
  // "Their names and week 1’s guide are on your group page." is said only
  // when that page shows it. A facilitator's group page links "Facilitator
  // guide for week N" on its ticket, for the group's next session, when week
  // N of the course's facilitator guide has its session plan or its notes.
  // So it is said while the group's next session is its week 1 and the
  // guide has week 1, asked through the guide's own gate for the group's
  // facilitators (`facilitatorGuideReaderForGroup`), once per course: the
  // guide's list of titles, of which only the week numbers are used, and
  // never what a document says.
  const weekOneGuide = new Map<string, boolean>();
  const guideWeeks = new Map<string, ReadonlySet<number>>();
  for (const group of new Map(owedFacilitators.map(({ group }) => [group.id, group])).values()) {
    const next = sessionRange(resolveSessions(run, group), now).next;
    const reader = next?.weekNumber === 1 ? await facilitatorGuideReaderForGroup(db, group) : null;
    if (reader && !guideWeeks.has(reader.courseId)) {
      guideWeeks.set(reader.courseId, new Set((await readGuideIndex(db, reader)).weeks.map((week) => week.weekNumber)));
    }
    weekOneGuide.set(group.id, reader ? (guideWeeks.get(reader.courseId)?.has(1) ?? false) : false);
  }

  // ── The facilitators' emails ────────────────────────────────────────────
  // THE GROUP'S SIZE IN A FACILITATOR'S EMAIL is the people in it who will
  // have been told once this press is done: those told already and those it
  // writes to, never somebody it cannot write to and never somebody untold,
  // so it is the number of names their roster shows them. Whether a send
  // fails is known only as the press sends, so each email is written here,
  // before anything goes, for every number the group can come to, and
  // Publish sends the one that is true once the people's emails are done
  // (`facilitatorEmailFor`). `email` is the one for every send going, which
  // is what "Send a test to me" shows.
  const facilitators: PlannedFacilitator[] = [];
  const refusedFacilitators = new Map<string, RefusedFacilitatorGroup>();
  const writeFacilitating = (facts: FacilitatingFacts) => composeFacilitatingEmail(templates.facilitating, facts);
  for (const slot of owedFacilitators) {
    const { group, uid } = slot;
    const data = users.get(uid);
    const name = data ? displayNameOf(data) : "NAISI member";
    const others = group.facilitatorUids
      .filter((other) => other !== uid)
      .map((other) => {
        const otherData = users.get(other);
        return otherData ? firstNameOf(otherData) : "";
      })
      .filter(Boolean);
    const term = groupTerm(run, group);
    const toldBefore = toldIn.get(group.id) ?? 0;
    const size = toldBefore + (writesIn.get(group.id) ?? 0);
    const facts: FacilitatingFacts = {
      name,
      courseTitle: run.courseTitle,
      runLabel: run.label,
      groupName: group.name.trim() || null,
      weeklySlot: weeklySlotWords(group.session),
      // From the next session once the group has met (`facilitatingFrom`).
      firstSession: facilitatingFrom(run, group, now),
      lastSession: term.last,
      // The weekly slot's own place, not one week's change of room.
      where: placementWhere(group.session, null),
      coFacilitators: others.length > 0 ? namesInWords(others) : null,
      groupSize: size,
      groupUrl: groupPageUrl(runId, group.id),
      leadName: naming.programmeName ? leadName : null,
      programmeName: naming.programmeName,
      weekOneGuide: weekOneGuide.get(group.id) ?? false,
      // The course's guide, which the guide's gate opens to a facilitator of
      // a live group on a live run of the course: every one written to here.
      // Week 1's page when the button names week 1, its front page otherwise.
      guideUrl: facilitatorGuideUrl(run.courseId, weekOneGuide.get(group.id) === true),
    };
    const written = writeFacilitating(facts);
    if (!written.ok && !refusedFacilitators.has(group.id)) {
      refusedFacilitators.set(group.id, {
        name: group.name.trim(),
        problems: written.problems,
        ...(written.problems.some(
          (problem) => problem.kind === "missing" && (problem.token === "firstSession" || problem.token === "lastSession"),
        )
          ? { noFirstSession: whyNoFirst(group) }
          : {}),
      });
    }
    const emailBySize = new Map<number, WrittenEmail>();
    if (written.ok) {
      emailBySize.set(size, { subject: written.subject, blocks: written.blocks });
      // And for fewer, should sends to people in the group fail. Never for
      // nobody: a group nobody in which is told has no facilitator to tell.
      for (let fewer = Math.max(1, toldBefore); fewer < size; fewer += 1) {
        const again = writeFacilitating({ ...facts, groupSize: fewer });
        if (again.ok) emailBySize.set(fewer, { subject: again.subject, blocks: again.blocks });
      }
    }
    facilitators.push({
      uid,
      name,
      to: emailOf(data) || null,
      groupId: group.id,
      groupName: group.name,
      markerId: slot.markerId,
      email: written.ok ? { subject: written.subject, blocks: written.blocks } : null,
      toldBefore,
      emailBySize,
    });
  }

  // ── "Ana and Raj have joined Group B" ───────────────────────────────────
  // Each facilitator already told about a group (they hold its marker) is
  // owed one email naming who has joined it since: everybody this press
  // writes to in that group who was not announced to them before, and
  // anybody told since whose announcement failed to send (its marker says
  // `failed`, and the next press tries again). Never the lead (left out of
  // the slots above), and never a facilitator about themselves. Somebody this
  // press tells they have moved has joined the group they are in now.
  //
  // NOBODY ASKED TO ACCEPT THEIR GROUP IS ANNOUNCED UNTIL THEY DO: neither
  // somebody this press asks (the group email that takes an answer), nor
  // somebody asked before who has not answered (`groupAnswerAsked`), moved
  // since or not. Once they accept the group they are in
  // (`groupAcceptedIs`), the next press announces them as it would have, had
  // nobody asked: to the facilitators told about the group before they were.
  const asksNow = new Set(people.filter((person) => person.asks !== null).map((person) => person.uid));
  const stillAsked = (uid: string): boolean => {
    const seat = enrolmentByUid.get(uid);
    return seat !== undefined && groupAnswerAsked(seat);
  };
  const writtenTo = new Map<string, string[]>();
  for (const person of addressed) {
    if (!person.to || asksNow.has(person.row.uid)) continue;
    writtenTo.set(person.group.id, [...(writtenTo.get(person.group.id) ?? []), person.row.uid]);
  }
  for (const person of moved) {
    if (!person.to || stillAsked(person.uid)) continue;
    writtenTo.set(person.groupId, [...(writtenTo.get(person.groupId) ?? []), person.uid]);
  }
  const toldSince = (slot: (typeof facilitatorSlots)[number]): string[] => {
    const since = toldAt.get(slot.markerId) ?? null;
    if (!since) return [];
    return accepted
      .filter((row) => {
        const seat = enrolmentByUid.get(row.uid);
        return groupOf(row.uid)?.id === slot.group.id && seat?.allocatedEmailAt instanceof Date && seat.allocatedEmailAt >= since;
      })
      .map((row) => row.uid);
  };
  const toldSlots = facilitatorSlots.filter((slot) => toldMarkers.has(slot.markerId));
  const pairs = toldSlots.flatMap((slot) => {
    const fresh = (writtenTo.get(slot.group.id) ?? []).map((uid) => ({ uid, already: false, accepted: false }));
    // Somebody moved in, whom this press writes to, was told before it too:
    // they are named once, as somebody this press tells. Somebody told
    // before who was asked to accept their group and has accepted this one
    // is announced now, as they were not when they were told.
    const writing = new Set(fresh.map((person) => person.uid));
    const before = toldSince(slot)
      .filter((uid) => !writing.has(uid) && !stillAsked(uid))
      .map((uid) => {
        const seat = enrolmentByUid.get(uid);
        return { uid, already: true, accepted: seat !== undefined && groupAcceptedIs(seat, slot.group.id) };
      });
    return [...fresh, ...before]
      .filter((person) => person.uid !== slot.uid)
      .map((person) => ({ slot, ...person, markerId: joinedMarkerId(runId, slot.group.id, slot.uid, person.uid) }));
  });
  const joinedState = new Map<string, unknown>();
  if (pairs.length > 0) {
    for (const snap of await db.getAll(...pairs.map((pair) => db.collection(NUDGES).doc(pair.markerId)))) {
      if (snap.exists) joinedState.set(snap.id, (snap.data() ?? {}).state);
    }
  }
  const facilitatorData = toldSlots.length ? await readUsers(db, toldSlots.map((slot) => slot.uid).filter((uid) => !users.has(uid))) : new Map();
  const peopleData = await readUsers(
    db,
    pairs.map((pair) => pair.uid).filter((uid) => !users.has(uid)),
  );
  const joined: PlannedJoined[] = [];
  for (const slot of toldSlots) {
    // Somebody this press writes to with no announcement yet, or anybody
    // whose announcement failed: never one that went, or is going.
    const due = pairs.filter((pair) => {
      if (pair.slot !== slot) return false;
      const state = joinedState.get(pair.markerId);
      return state === undefined ? !pair.already || pair.accepted : state === "failed";
    });
    if (due.length === 0) continue;
    const data = users.get(slot.uid) ?? facilitatorData.get(slot.uid);
    const toldBefore = toldIn.get(slot.group.id) ?? 0;
    const people = due.map((pair) => {
      const account = users.get(pair.uid) ?? peopleData.get(pair.uid);
      return {
        uid: pair.uid,
        firstName: (account ? firstNameOf(account) : "") || "Somebody new",
        markerId: pair.markerId,
        already: pair.already,
        retry: joinedState.get(pair.markerId) === "failed",
      };
    });
    const facts: PlannedJoined["facts"] = {
      firstName: data ? firstNameOf(data) : "",
      groupName: slot.group.name.trim(),
      weeklySlot: weeklySlotWords(slot.group.session),
      groupUrl: groupPageUrl(runId, slot.group.id),
      leadName: naming.programmeName ? leadName : null,
      programmeName: naming.programmeName,
    };
    joined.push({
      uid: slot.uid,
      name: data ? displayNameOf(data) : "NAISI member",
      to: emailOf(data) || null,
      groupId: slot.group.id,
      groupName: slot.group.name,
      toldBefore,
      people,
      facts,
      email: composeJoinedEmail({
        ...facts,
        joined: people.map((person) => person.firstName),
        groupSize: toldBefore + (writesIn.get(slot.group.id) ?? 0),
      }),
    });
  }

  // ── "Ana is no longer in Group D" ───────────────────────────────────────
  // Each facilitator told about the group somebody this press tells they
  // have moved was told about (they hold its marker) is owed one email naming
  // who is no longer in it, and never where they went: everybody this press
  // writes to who moved out of it, and anybody whose announcement failed to
  // send and who is still out of it (its marker says `failed`, found by the
  // one read below). Never the lead (left out of the slots above), never a
  // facilitator about themselves, and never the facilitators of an archived
  // group, who are no slot.
  // NOBODY IS NAMED TO A GROUP'S FACILITATORS AS GONE WHO WAS NEVER NAMED TO THEM: somebody asked to accept the group
  // they moved out of who never accepted it, whose acceptance is the move to the group they asked for, out of that
  // group (the move told from its ask), or who accepted another group only after they left it (`placementWasNamedIn`).
  // DECIDED ONCE, on the press that tells them they moved, of the seat as read before this press tells it anything: a
  // retry of an email that failed acts on its failed marker and never asks again, since the press restamps the seat
  // told about the group it moved them to, and the moment they left the group would be read from that.
  const settledOutOf = await settledOutOfByAsk(db, moved.flatMap((person) => enrolmentByUid.get(person.uid) ?? []));
  const namedIn = (uid: string, groupId: string): boolean => {
    const seat = enrolmentByUid.get(uid);
    return seat === undefined || placementWasNamedIn(seat, groupId, settledOutOf.get(uid) ?? null, run);
  };
  const leftFresh = new Map<string, string[]>();
  for (const person of moved) {
    if (!person.to || !person.fromGroupId || !namedIn(person.uid, person.fromGroupId)) continue;
    leftFresh.set(person.fromGroupId, [...(leftFresh.get(person.fromGroupId) ?? []), person.uid]);
  }
  // Three equalities on one collection, served by its single-field indexes.
  const failedLeft = await db
    .collection(NUDGES)
    .where("runId", "==", runId)
    .where("kind", "==", "group-left")
    .where("state", "==", "failed")
    .get();
  const retryLeft = new Map<string, string[]>();
  for (const doc of failedLeft.docs) {
    const data = doc.data() ?? {};
    const groupId = typeof data.groupId === "string" ? data.groupId : "";
    const facilitatorUid = typeof data.uid === "string" ? data.uid : "";
    const leftUid = typeof data.leftUid === "string" ? data.leftUid : "";
    if (!groupId || !facilitatorUid || !leftUid || doc.id !== leftMarkerId(runId, groupId, facilitatorUid, leftUid)) continue;
    // Back in the group since: there is nothing to say. Whether they were named there was decided by the press that
    // wrote this marker (above), and is not asked again.
    if (groupOf(leftUid)?.id === groupId) continue;
    const key = `${groupId}__${facilitatorUid}`;
    retryLeft.set(key, [...(retryLeft.get(key) ?? []), leftUid]);
  }
  const leftSlots = toldSlots.filter(
    (slot) => leftFresh.has(slot.group.id) || retryLeft.has(`${slot.group.id}__${slot.uid}`),
  );
  const leftPairs = leftSlots.flatMap((slot) => {
    const fresh = (leftFresh.get(slot.group.id) ?? []).filter((uid) => uid !== slot.uid);
    const retry = (retryLeft.get(`${slot.group.id}__${slot.uid}`) ?? []).filter((uid) => uid !== slot.uid && !fresh.includes(uid));
    return [
      ...fresh.map((uid) => ({ slot, uid, retry: false })),
      ...retry.map((uid) => ({ slot, uid, retry: true })),
    ].map((pair) => ({ ...pair, markerId: leftMarkerId(runId, slot.group.id, slot.uid, pair.uid) }));
  });
  const leftState = new Map<string, unknown>();
  if (leftPairs.length > 0) {
    for (const snap of await db.getAll(...leftPairs.map((pair) => db.collection(NUDGES).doc(pair.markerId)))) {
      if (snap.exists) leftState.set(snap.id, (snap.data() ?? {}).state);
    }
  }
  const known = (uid: string) => users.get(uid) ?? facilitatorData.get(uid) ?? peopleData.get(uid);
  const leftAccounts = await readUsers(
    db,
    [...leftSlots.map((slot) => slot.uid), ...leftPairs.map((pair) => pair.uid)].filter((uid) => !known(uid)),
  );
  const accountOf = (uid: string) => known(uid) ?? leftAccounts.get(uid);
  const left: PlannedLeft[] = [];
  for (const slot of leftSlots) {
    // Somebody this press writes to with no announcement yet, or anybody
    // whose announcement failed: never one that went, or is going.
    const due = leftPairs.filter(
      (pair) => pair.slot === slot && (pair.retry ? leftState.get(pair.markerId) === "failed" : !leftState.has(pair.markerId)),
    );
    if (due.length === 0) continue;
    const data = accountOf(slot.uid);
    const toldBefore = toldIn.get(slot.group.id) ?? 0;
    const people = due.map((pair) => {
      const account = accountOf(pair.uid);
      return {
        uid: pair.uid,
        firstName: (account ? firstNameOf(account) : "") || "Somebody",
        markerId: pair.markerId,
        retry: pair.retry,
      };
    });
    const facts: PlannedLeft["facts"] = {
      firstName: data ? firstNameOf(data) : "",
      groupName: slot.group.name.trim(),
      weeklySlot: weeklySlotWords(slot.group.session),
      groupUrl: groupPageUrl(runId, slot.group.id),
      leadName: naming.programmeName ? leadName : null,
      programmeName: naming.programmeName,
    };
    left.push({
      uid: slot.uid,
      name: data ? displayNameOf(data) : "NAISI member",
      to: emailOf(data) || null,
      groupId: slot.group.id,
      groupName: slot.group.name,
      toldBefore,
      people,
      facts,
      email: composeLeftEmail({
        ...facts,
        left: people.map((person) => person.firstName),
        groupSize: toldBefore + (writesIn.get(slot.group.id) ?? 0),
      }),
    });
  }

  // A group whose people's email cannot be written is refused for that, in
  // the people's words, and its facilitators' email adds nothing new to say:
  // its sentences are for groups the first list does not name.
  const facilitatorOnly = [...refusedFacilitators.entries()]
    .filter(([groupId]) => !refusedPeople.has(groupId) && !refusedIncubator.has(groupId) && !refusedAnswer.has(groupId))
    .map(([, refused]) => refused);
  // The group email that takes an answer, when a press would send it: its own fingerprint, a test must be of it too.
  const answerWording = people.some((person) => person.asks !== null && person.to) ? groupAnswerFingerprint() : null;
  const refusals = [
    ...placementRefusal([...refusedPeople.values()]),
    ...incubatorStartRefusal([...refusedIncubator.values()]),
    ...groupAnswerRefusal([...refusedAnswer.values()]),
    ...facilitatingRefusal(facilitatorOnly),
  ];

  return {
    adminOnly: false,
    incubator,
    unplaced,
    gaveBack: givenBack,
    refusals: [...new Set(awaitingWeekOne ? [WEEK_ONE_NOT_SET, ...refusals] : refusals)],
    people,
    moved,
    facilitators,
    joined,
    left,
    outside,
    notesNeeded,
    emptyGroups,
    intake: intake ? { stops: intake.stops } : null,
    templates,
    wording,
    answerWording,
    // A press that would ask somebody to accept their group needs a test of that email too.
    test: answerWording === null ? test : testStandingOf(testRecord, wording, answerWording),
    names,
  };
}

// ---------------------------------------------------------------------------
// One press
// ---------------------------------------------------------------------------

export type PressBatch = {
  /** How many emails this press sends: the number Publish's button says, and the number a press is held to. */
  emails: number;
  /**
   * How many different people this press emails, each once whatever it sends
   * them: everybody it takes, by uid. A facilitator of two groups, or one who
   * holds a place in the group they facilitate, is one. The number "Send
   * groups to {n} people" says; the press is still held to `emails`.
   */
  headcount: number;
  people: PlannedPerson[];
  /** The people this press tells they have moved since they were told. */
  moved: PlannedMoved[];
  facilitators: PlannedFacilitator[];
  /** The facilitators this press tells who has joined their group. */
  joined: PlannedJoined[];
  /** The facilitators this press tells who is no longer in their group. */
  left: PlannedLeft[];
  /** Emails still owed after this press, past the cap. */
  more: number;
  /** People and facilitators owed an email with no address to send it to, by name. */
  noAddress: string[];
};

/**
 * What one press sends, counted the one way: the people owed their first
 * email who have an address, then the people moved since they were told,
 * then the facilitators, then the facilitators told who has joined their
 * group, then those told who is no longer in it, at most
 * `MAX_EMAILS_PER_PRESS`. The people go first, so the facilitators' emails
 * that follow can name them.
 */
export function pressBatch(
  plan: Pick<PublishPlan, "people" | "facilitators"> & Partial<Pick<PublishPlan, "moved" | "joined" | "left">>,
): PressBatch {
  const kinds = {
    people: plan.people,
    moved: plan.moved ?? [],
    facilitators: plan.facilitators,
    joined: plan.joined ?? [],
    left: plan.left ?? [],
  };
  let room = MAX_EMAILS_PER_PRESS;
  const take = <T extends { to: string | null }>(list: readonly T[]): T[] => {
    const taken = list.filter((recipient) => recipient.to).slice(0, Math.max(0, room));
    room -= taken.length;
    return taken;
  };
  const people = take(kinds.people);
  const moved = take(kinds.moved);
  const facilitators = take(kinds.facilitators);
  const joined = take(kinds.joined);
  const left = take(kinds.left);
  const emails = people.length + moved.length + facilitators.length + joined.length + left.length;
  const all = [...kinds.people, ...kinds.moved, ...kinds.facilitators, ...kinds.joined, ...kinds.left];
  const headcount = new Set([...people, ...moved, ...facilitators, ...joined, ...left].map((recipient) => recipient.uid)).size;
  return {
    emails,
    headcount,
    people,
    moved,
    facilitators,
    joined,
    left,
    more: all.filter((recipient) => recipient.to).length - emails,
    noAddress: [...new Set(all.filter((recipient) => !recipient.to).map((recipient) => recipient.name))],
  };
}

/**
 * The "no longer in your group" email a press sends once its people's emails
 * are done: naming those of `letter.people` whose own "You’ve moved" went
 * (`told`), or who are announced again after a failed send (`retry`), and
 * counting everybody in the group told by then. Null when none of them was
 * told: the next press says it, as it tells them.
 */
export function leftEmailFor(
  letter: PlannedLeft,
  told: ReadonlySet<string>,
  toldByPress: number,
): { email: WrittenEmail; people: PlannedLeft["people"] } | null {
  const people = letter.people.filter((person) => person.retry || told.has(person.uid));
  if (people.length === 0) return null;
  return {
    people,
    email: composeLeftEmail({
      ...letter.facts,
      left: people.map((person) => person.firstName),
      groupSize: letter.toldBefore + toldByPress,
    }),
  };
}

/**
 * The "joined your group" email a press sends once its people's emails are
 * done: naming those of `letter.people` whose own email went (`told`), or who
 * were told before and are announced again after a failed send (`already`),
 * and counting everybody in the group told by then. Null when none of them was
 * told: there is nobody new to announce yet, and the next press will.
 */
export function joinedEmailFor(
  letter: PlannedJoined,
  told: ReadonlySet<string>,
  toldByPress: number,
): { email: WrittenEmail; people: PlannedJoined["people"] } | null {
  const people = letter.people.filter((person) => person.already || told.has(person.uid));
  if (people.length === 0) return null;
  return {
    people,
    email: composeJoinedEmail({
      ...letter.facts,
      joined: people.map((person) => person.firstName),
      groupSize: letter.toldBefore + toldByPress,
    }),
  };
}

/**
 * The facilitators' email a press sends once its people's emails are done:
 * the one the plan wrote for the number of people in the group told by then,
 * which is those told before the press and `toldByPress` more. Null when that
 * is nobody: the facilitator waits, as for a group with nobody in it, for the
 * press that tells somebody there.
 */
export function facilitatorEmailFor(facilitator: PlannedFacilitator, toldByPress: number): WrittenEmail | null {
  return facilitator.emailBySize.get(facilitator.toldBefore + toldByPress) ?? null;
}
