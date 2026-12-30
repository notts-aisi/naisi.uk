import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { facilitatesOnRun } from "@/lib/courses/writtenAnswers/access";
import { seesSessionLink } from "@/lib/courses/meetingLink/audience";
import { getCurrentUser } from "@/lib/firebase/session";
import { londonDateKey, runTaughtWeeks, type CurrentWeek, type WeekPlanEntry } from "@/lib/courses/weekPlan";
import {
  resolveGroupCalendar,
  resolveGroupCalendars,
  resolveOwnWeekDocs,
  resolveWeekDocs,
  type GroupCalendar,
  type ResolvedWeekEntry,
  type WeekSource,
} from "@/lib/courses/groupResolve";
import { runProgrammeOf } from "@/lib/applications/handover/runProgramme";
import { readRunLead } from "@/lib/courses/programmeLead";
import { runCrests } from "@/lib/crests/runs";
import type { ShownCrest } from "@/lib/crests/resolve";
import type { ProgrammeKind } from "@/lib/applications/model";
import { certificateNeedsFor } from "@/lib/courses/finishing/needs";
import { finishedForMember, readFinishRule } from "@/lib/courses/finishing/record";
import { inLastWeek } from "@/lib/courses/programmeEnd";
import { whatsNextFor, type WhatsNext } from "@/lib/courses/whatsNext";
import { differsByWeek, groupsOfWeeks, hasGroupsByWeek, hasVisits, inGroupForWeek, sessionsByWeekGroup, sessionsWithGroup } from "@/lib/courses/groupsByWeek";
import { rawCountsFromArchivedGroup } from "@/lib/courses/archivedWeeks";
import { ownVisitsOf, visitReadersOf } from "@/lib/courses/visit/card";
import type { OverviewVisit, OverviewVisitReaders } from "@/lib/courses/visit/view";
import { resolveSessions, sessionInstants, sessionRange, type ResolvedSession } from "@/lib/courses/sessions";
import { cardChangeFacts } from "@/lib/courses/sessionChange/model";
import { memberExplainerOn, type MemberExplainer } from "@/lib/courses/explainers/model";
import { readRunExplainers } from "@/lib/courses/explainers/readers";
import type { CourseExplainerDoc } from "@/lib/firestore/courseExplainers";
import { slotRangeWords } from "@/lib/courses/sessionChange/words";
import type { GroupCampus } from "@/lib/courses/campus";
import { weekOneDoorFor, type PlaceBeforeGroups } from "@/lib/courses/weekOne/door";
import { placeNoGroupDoorFor, type PlaceNoGroup } from "@/lib/courses/placeNoGroup/door";
import { intakeLedBy } from "@/lib/courses/intakeLead";
import { runOpensWeeksWhenReady } from "@/lib/applications/intakes/placing/intakeRun";
import { weekOpensTo } from "@/lib/courses/weekOpens";
import { yourSessionLine } from "@/lib/courses/placeNoGroup/words";
import { groupsGoOutDay, weekOneOpenWords } from "@/lib/courses/groupsGoOut";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { dueMoment } from "@/lib/courses/weekBlocks/due";
import { weekWrittenAnswers } from "@/lib/courses/weekBlocks/reader";
import type { When } from "@/lib/courses/weekBlocks/model";
import { taskSubject, type TaskNeeds } from "@/lib/courses/weekBlocks/progress";
import { thisWeekRows, type ThisWeekEntry } from "@/lib/courses/weekBlocks/thisWeekRows";
import type { SectionCloses } from "@/lib/courses/weekBlocks/sections";
import { rangeSaidOnce, sectionTimeWords } from "@/lib/courses/weekBlocks/sectionWords";
import { taskLabelWords } from "@/lib/courses/memberPageWords";
import { findCase, talksOf } from "@/lib/courses/packsAndCases/model";
import { NO_PICKS, readOwnPacksAndCases, type OwnPicks } from "@/lib/courses/packsAndCases/readers";
import { handOutOf } from "@/lib/courses/weekWork/handOut";
import { NOTHING_GIVEN_OUT, givenOutOf, waitingParts, waitingPartsIn, type WaitingPart } from "@/lib/courses/weekWork/waiting";
import type { HandOut } from "@/lib/courses/weekWork/waitingWords";
import { workCloseOf, workClosesAt, type WorkClose } from "@/lib/courses/weekWork/closes";
import { workCloseFor } from "@/lib/courses/weekWork/closeFor";
import type { PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import { wordRuleOfRun } from "@/lib/courses/wordRuleOfRun";
import { NO_GROUP } from "@/lib/courses/weekWork/sessionDue";
import type { WeekWorkWire } from "@/lib/courses/weekWork/model";
import { sessionSourceFor, ownWeekWires } from "@/lib/courses/weekWork/readers";
import { isFillInResponse, isHandInResponse, isHandedIn, isReflectionResponse } from "@/lib/firestore/courseExercises";
import { byOldest, ownCardOf, ownLegacyCardOf, type CardNames, type OwnFeedbackCard } from "@/lib/courses/feedback/model";
import { cardNamesOf, legacyRoleOf, readOwnFeedback } from "@/lib/courses/feedback/readers";
import type { CourseFeedbackDoc } from "@/lib/firestore/courseFeedback";
import { answerPiece, isWordCountedAnswer, readWrittenAnswer, type WrittenAnswerRecord } from "@/lib/courses/writtenAnswers/model";
import {
  ownAttendanceSessions,
  sessionsFromJoinWeek,
  type OwnAttendanceSession,
} from "@/lib/courses/ownAttendance";
import { attendanceDocId } from "@/lib/firestore/courseAttendance";
import {
  courseEnrolmentId,
  normalizeCourseEnrolment,
  placementIsShownTo,
  type CourseEnrolmentDoc,
  type CourseEnrolmentRole,
  type CourseEnrolmentStatus,
} from "@/lib/firestore/courseEnrolments";
import {
  campusForWeek,
  normalizeCourseGroup,
  sessionForWeek,
  sessionModesOf,
  type CourseGroupDoc,
  type GroupSession,
  type GroupSessionMode,
} from "@/lib/firestore/courseGroups";
import {
  normalizeCourse,
  normalizeCourseRun,
  normalizeCourseWeek,
  weekDocId,
  type CourseDoc,
  type CourseRunDoc,
  type CourseRunStatus,
} from "@/lib/firestore/courses";
import type { SessionUser } from "@/lib/firebase/session";

/**
 * The learning space's one round trip: everything `/learn/[runId]` needs to
 * render — the run, its recomputed current week, the week index the WeekRail
 * draws, the caller's own enrolment, and their group's session card.
 *
 * ── WHO MAY READ (locked product decision) ──────────────────────────────────
 * Enrolled members of the run ∪ its facilitators ∪ admins. Admissions
 * reviewers and TRACK LEADS get 403 unless they also hold one of those:
 * admissions is a separate lane from the cohort, and staffing a run is not
 * membership of it. A track lead who wants the cohort view gets a facilitator
 * enrolment like everyone else. This is the same boundary the applications
 * route states from the other side — reviewing applications grants no access
 * to the cohort, facilitating grants no sight of applications.
 *
 * An enrolled member is one whose placement has been TOLD: an admin's
 * placement is shown to its owner once Publish has emailed them their group
 * (`placementIsShownTo`). Until then they are answered as before they were
 * placed. A facilitator reads their group's day, time and room from the
 * start, and no member's name is in this payload either way.
 *
 * WEEK 1 BEFORE GROUPS GO OUT is the one change to that, on purpose:
 * somebody holding a place whom Publish has not told is answered week 1 and
 * nothing else once week 1's door is open to them (`weekOneDoorFor`, the one
 * answer; `beforeGroupsPayload` below). Their group, its sessions and every
 * other week still wait for Publish.
 *
 * `completed` enrolments read too: a finished cohort is the member's own
 * history, and nothing here is more sensitive to them than it was on their
 * last active day. Writing is unaffected — the courseProgress rules gate the
 * check-off path on an ACTIVE enrolment, so a completed run is read-only by
 * construction rather than by a flag in this payload.
 *
 * ── WHY THIS ROUTE EXISTS AT ALL ────────────────────────────────────────────
 * `courseGroups` is read-locked to the authoring tier in firestore.rules
 * because group docs carry the MEETING LINK; an enumerable meet link is an
 * open door onto a cohort call. So a member's own group card cannot come from
 * the client SDK — it comes from here, scoped to the one group they belong to,
 * with `meetingUrl` gated separately below.
 *
 * PII: facilitators travel as NAMES only (displayNameOf, never an email), and
 * no other member of the cohort appears in this payload at all.
 *
 * ── V2-3: THIS PAYLOAD IS THE MEMBER'S VIEW, NOT THE RUN'S ──────────────────
 * Per-group autonomy (copy-on-write) means a group can run its own calendar
 * and its own version of individual weeks. `run.startDate`, `run.weekPlan`,
 * `run.totalWeeks`, `currentWeek` and the `weeks` index below are therefore
 * all RESOLVED FOR THE CALLER through `groupResolve.ts` — their group's
 * override when it has one, the run canonical otherwise — rather than being
 * the run document's raw fields.
 *
 * That is deliberate and it is the cheap way to hold THE ONE DESIGN RULE:
 * every surface fed by this route (the run home, the WeekRail, the pacing
 * banner, the week page's session date, the Continue CTA) becomes group-aware
 * without any of them learning that groups can diverge. `calendarSource` says
 * WHICH calendar answered so a surface can disclose it; `forkedWeekIds` says
 * which weeks the caller must read out of their group's subcollection instead
 * of the run's (the client SDK can address either, and `useWeek` picks using
 * exactly this list).
 *
 * A caller with no group — unallocated, an admin, a facilitator of two groups
 * — resolves to the run canonical by construction, because `ownGroup` is null
 * and `resolveCalendar(run, null)` is the run's own calendar.
 *
 * ── ONE CALENDAR PER GROUP, NOT ONE PER CALLER ──────────────────────────────
 * The paragraph above is still true of the TOP-LEVEL fields, and it was once
 * the whole story: the page drew at most one group card, so the caller's
 * calendar and that card's calendar were the same object. They are not the
 * same thing, and a facilitator holding two groups is where the difference
 * shows. Their `ownGroup` is null, so every top-level field resolves to the
 * run canonical, and a card drawn off that would show a group three weeks
 * behind the run its own start date, its own week number and the wrong week's
 * session override, twice, identically, with nothing on the page to say which
 * of the two rooms was being described.
 *
 * So every entry in `groups[]` carries its OWN resolved calendar
 * (`OverviewGroup.calendar`) and every slot field on that entry is resolved
 * through it. `resolveGroupCalendar` is the same helper the singular path
 * uses, called once per group on one clock.
 *
 * `group` (singular) stays NULL for a multi-group facilitator rather than
 * becoming `groups[0]`. `ownGroup` is resolved BEFORE the calendar and that
 * ordering is load-bearing: picking an arbitrary group there would anchor the
 * whole run home, the rail, the pacing banner and the week forks to one of
 * two rooms.
 *
 * ── THE CALLER'S OWN ATTENDANCE ─────────────────────────────────────────────
 * `ownAttendance` is a learner's own row out of their group's registers, and
 * it is the only place a member ever sees one. `courseAttendance` stays
 * `read: if false` because one register holds the whole room's marks plus the
 * facilitator's private notes about named students; `ownAttendanceSessions`
 * projects four fields out of each register and copies nothing.
 *
 * GATED ON `pushedAt`, so a register the facilitator is still filling in
 * during the session is invisible here by construction rather than by a flag
 * a later edit could forget.
 * ────────────────────────────────────────────────────────────────────────────
 */

// ---------------------------------------------------------------------------
// Wire types (the contract the run home renders from)
// ---------------------------------------------------------------------------

/**
 * The next session a group holds that has not finished yet, or null once its
 * term is over. Resolved from `resolveSessions` + `sessionRange`, so a group
 * that meets twice a week gets its NEXT meeting rather than its next week.
 */
export type OverviewNextSession = {
  weekNumber: number;
  /** 1-based. 2 and up are the week's later meetings. */
  occurrence: number;
  /** `sessionKey(weekNumber, occurrence)`, the register's own key. */
  sessionKey: string;
  /** Civil date "YYYY-MM-DD" (Europe/London). Never empty on a next session. */
  dateKey: string;
  /** Wall-clock start in Europe/London, "HH:MM" 24h. */
  startTimeLocal: string;
  durationMinutes: number;
  /**
   * The weeks this session covers: its own, and those of the cancelled
   * sessions straight before it: `[4, 5]` after week 4's was cancelled
   * and the group kept pace. `[5]` otherwise.
   */
  weekNumbers: number[];
  /** Its room, resolved for its own week (a one-week move included). */
  location: string;
  /**
   * The campus it meets on, resolved for its own week (`campusForWeek`: the
   * week's own when it was moved to another campus, else the group's), or
   * null when neither has one. Optional so a card built before the field
   * reads the group's campus, as it always did.
   */
  campus?: GroupCampus | null;
  /**
   * Its joining link, resolved for its own week, under the same gate as the
   * group's `meetingUrl`: null for anybody that one is null for. The link is
   * on the site only: no email or calendar feed carries it.
   */
  meetingUrl: string | null;
  /**
   * The explainer an admin scheduled at the start of this session, as each
   * person in the group reads it on their ticket: how long and what about
   * (the admin's own words), or null. Never who explains, who scheduled it
   * or the review it came from (`src/lib/courses/explainers/`).
   */
  explainer: MemberExplainer | null;
  /**
   * The session was moved for its week alone ("Change a session"), with the
   * reason typed there, which the panel labels "Reason (the group sees
   * this)" and the email about the move already carries: written for exactly
   * the people this card is for, and it can hold no link. Null when it was
   * not moved. Optional so a card built before the field reads as not moved.
   */
  moved?: { reason: string } | null;
};

/**
 * A cancelled evening the group's people must read about before their next
 * session: "No session tonight", why, and what to do
 * instead. Worked out by `sessionNoticeFor`.
 */
export type OverviewSessionNotice = {
  /** "cancelled": the group keeps pace. "pushed": every session from that week moved back one. */
  kind: "cancelled" | "pushed";
  /** The evening nobody meets, "YYYY-MM-DD". */
  dateKey: string;
  /** When it would have started, "HH:MM", for "tonight" or "today". */
  startTimeLocal: string;
  weekNumber: number;
  /** What the group was told: one line, never a link. */
  reason: string;
  /** The next session and the weeks it covers, or the pushed week's new session. */
  next: { dateKey: string; weekNumbers: number[] } | null;
};

/** A session of the group that was cancelled and kept pace, for a page that draws that week. */
export type OverviewCancelledSession = {
  weekNumber: number;
  dateKey: string;
  reason: string;
};

/**
 * ONE TAUGHT WEEK OF THE CALLER'S OWN CALENDAR, as the pages a member uses
 * every week draw it: the
 * week's session as their group holds it, and whether its page is open to
 * them.
 *
 * THE SESSION IS THE WEEK'S OWN, read off the group's calendar with "Change a
 * session" applied: a one-week move's day, time and room, an online week, a
 * cancelled evening. Never the group's usual slot dated to another week.
 *
 * OPEN: every published week, to everybody the run is open to (Zach, 27
 * October 2026: each week is published at the start, so people can read
 * ahead). Nobody waits on a session to read or work in a published week; an
 * unpublished one stays shut. Which week is this week, when work is due and
 * the weekly emails stay on the group's calendar. The one thing that still
 * waits on the group's previous session is a sealed predictions card, which
 * keeps that clock for itself (`src/lib/courses/predictions/taker.ts`).
 */
export type OverviewWeekSchedule = {
  weekNumber: number;
  /** The first day of the week's seven, "YYYY-MM-DD"; "" on an undated calendar. */
  slotStartKey: string;
  /** The day the caller's group meets that week, "YYYY-MM-DD"; "" when there is no session to date. */
  dateKey: string;
  /** "HH:MM" in London; "" with no session. */
  startTimeLocal: string;
  durationMinutes: number;
  /** The room that week, a one-week move applied; "" for none. */
  location: string;
  /** That week's room is not the group's usual one. */
  roomChanged: boolean;
  /** How that week meets, when somebody has said; null when nothing is set. */
  sessionMode: GroupSessionMode | null;
  /** Cancelled through "Change a session", the group keeping pace. */
  cancelled: boolean;
  /** The session has ended. A cancelled one is over once its evening has passed. */
  over: boolean;
  /** Whether the week's page is open to the caller now: whether it is published. */
  open: boolean;
};

/**
 * ONE GROUP'S OWN CALENDAR: the fix this shape exists for.
 *
 * Every group on `groups[]` carries its own, resolved through the group's
 * pacing overrides rather than the caller's. Two groups on different pacing
 * therefore report different current weeks and different date ranges on the
 * same payload, which is what a facilitator holding both needs to read.
 *
 * `source` is the same disclosure `calendarSource` makes at the top level, per
 * group: `"group"` means this room has left the run's clock.
 */
export type OverviewGroupCalendar = {
  source: WeekSource;
  /** Civil date "YYYY-MM-DD", empty on a half-authored calendar. */
  startDate: string;
  /** Taught weeks in THIS group's plan, breaks excluded. */
  totalWeeks: number;
  /** Null on a draft run or one with no usable start date. */
  currentWeek: CurrentWeek | null;
  /** First taught session's civil date, empty when none can be dated. */
  firstSessionDate: string;
  /** Last taught session's civil date, empty when none can be dated. */
  lastSessionDate: string;
  nextSession: OverviewNextSession | null;
};

export type OverviewGroup = {
  id: string;
  name: string;
  /**
   * THIS group's calendar, never the caller's. Every slot field below is
   * resolved through it, for the group's current week; on the caller's own
   * card when their place records a move, for the week of the next session
   * they are due at in the group. See the module header.
   */
  calendar: OverviewGroupCalendar;
  /** e.g. "Tuesdays 6pm to 7:30pm"; empty when the slot isn't set up yet. */
  sessionLabel: string;
  /** 0 = Sunday .. 6 = Saturday (JS `Date.getDay()` convention). */
  weekday: number;
  /** Wall-clock start in Europe/London, "HH:MM" 24h. */
  startTimeLocal: string;
  durationMinutes: number;
  location: string;
  /**
   * Null unless the caller is an active member of THIS group, a facilitator of
   * it, or an admin — see `canSeeMeetingUrl` below. Also null when the group
   * simply meets in person.
   */
  meetingUrl: string | null;
  /**
   * HOW EACH WEEK MEETS (v2 decision 7), by week doc id: `{ w03: "virtual" }`.
   * `"virtual"` = the link is the destination and the room is not;
   * `"in-person"` = the reverse; a MISSING key = the facilitator has never set
   * one for that week and the card shows whatever the slot carries (the legacy
   * state, and NOT the same thing as `"in-person"`).
   *
   * THE WHOLE MAP, not the current week's answer, and that is the fix for a
   * real bug: the slot fields above are resolved for ONE week (the current
   * one), but the week page renders ANY week, so a single resolved `mode`
   * rendered week 5's "Online this week" over week 3's evening and hid week
   * 3's room with it. Every surface now picks the week IT is drawing —
   * `WeekView` the viewed week, the run home the current one — through
   * `sessionModesOf`, which is also where the ≤20 bound lives.
   *
   * This travels because the flip is a MEMBER-FACING promise: the facilitator
   * editor says in as many words that switching it "changes what your group
   * sees on the week page and in the reminder emails". Without this field the
   * setting was written, audited and read by nobody but staff.
   *
   * It is NOT a second meeting-link gate, and widening it from one week to all
   * of them does not make it one: a mode is a display fact of the same tier as
   * `sessionLabel`, `meetingUrl` is redacted above by `canSeeMeetingUrl`
   * exactly as before, and a caller who may not see the link still may not see
   * it on a `"virtual"` week.
   */
  sessionModes: Record<string, GroupSessionMode>;
  /**
   * Names only: the group's facilitators, the caller left out, so nobody is
   * named to themselves (a facilitator who holds a place reads "with Rahul
   * and Sofia" of the group they run with them, as the placement email says).
   */
  facilitatorNames: string[];
  /**
   * The group's usual weekly slot, with no week's own arrangement applied:
   * what "Group B · Tuesdays 6pm · Room C20" says at the head of a member's
   * programme page, where a room changed for one week must not read as the
   * group's room. The link is not part of it.
   */
  usualSlot: { weekday: number; startTimeLocal: string; durationMinutes: number; location: string };
  /**
   * The campus the group meets on (`src/lib/courses/campus.ts`), or null while
   * none is chosen: shown beside the group's time, and in place of the room
   * while it has none. A display fact of the same tier as the room.
   */
  campus: GroupCampus | null;
  /**
   * A cancelled evening to tell the card's reader about, or null. The
   * reason travels because "the group sees this": it is written for exactly
   * the people this card is for, and it can hold no link.
   */
  sessionNotice: OverviewSessionNotice | null;
  /** The group's sessions that are cancelled and kept pace, in week order. */
  cancelledSessions: OverviewCancelledSession[];
};

/**
 * THIS WEEK ON A WEEK WRITTEN AS BLOCKS: its rows in order, each task with what it needs to be done
 * (ids only), which of its boxes (reflection prompts and fill-in
 * boxes) the caller has written in, and the day it is due for the caller's
 * group. Which rows those are is decided by the one reader of This week
 * (`src/lib/courses/weekBlocks/thisWeekRows.ts`): the rows of a This week
 * its author wrote, or on a week in sections each section (`shape:
 * "sections"`). Every page that
 * says "N of M done" of a block week counts from this through
 * `src/lib/courses/weekBlocks/progress.ts`, the one place "done" is worked
 * out, with the caller's own live ticks.
 */
export type OverviewThisWeek = {
  /**
   * "sections" for a week in sections with no This week of its author's
   * own: each row is a section (or a case study at the top of the week),
   * carrying `section`. Absent for a This week its author wrote, whose
   * payload is exactly what it always was.
   */
  shape?: "sections";
  rows: OverviewThisWeekRow[];
  /**
   * How long the week takes: the author's "In all" ("About 2¼ hours"), or
   * on a week in sections the sections' total ("1 hour 50 min") or Before
   * the session's time; "" for none.
   */
  total: string;
  /**
   * The course's time for work due the day before a session
   * (`CourseDoc.dayBeforeDueTime`, "12:00"), or null for by the end of that
   * day: what a page says for a task due the day before.
   */
  dayBeforeTime: string | null;
  /**
   * The week's written answers, each with the day it is due for the caller's
   * own group by its own rule (`dueMoment`), or null while there is none to
   * give. What the week page's due line says.
   */
  answers: Array<{ id: string; due: { dateKey: string; moved: boolean } | null }>;
  /**
   * Who reads the caller's own written answer and gives feedback on it
   * (`writtenReviewRole`), and who reads what they write in a week's fill-in
   * boxes (`src/lib/courses/fillInBoxes/access.ts`): their group's
   * facilitators, or, for somebody who facilitates a live group of the run (a
   * facilitator holding a place included), the programme's lead and admins
   * (Zach, Mon 26 Oct). One rule, which both readers keep.
   */
  answersReadBy: "facilitators" | "lead";
};

/** A section of a week in sections, as its row of This week carries it (`SectionRow`'s facts for its line). */
export type OverviewSection = {
  number: number | null;
  minutes: number | null;
  time: string;
  closes: SectionCloses[];
};

/** A talk a This week task covers, as the programme page draws its line. */
export type OverviewTalk = {
  /** The talk hands out cases (a case study), so "Not given yet" means something. */
  hasCases: boolean;
  /** The title of the case the caller was given, or null. */
  caseTitle: string | null;
  ready: boolean;
};

/**
 * THE CALLER'S OWN PACKS, CASES AND READY MARKS IN ONE WEEK WRITTEN AS BLOCKS,
 * for the week page: the pack they have in each Choose
 * one, picked or given out, the case they were given in each talk, and the
 * talks they marked themselves ready for, each held to the week's blocks as
 * they are now. `open` says whether a pack the caller picks themselves can
 * still change: until their group's session for the week starts. Only ever
 * the caller's own (`readOwnPacksAndCases`, addressed by their uid).
 */
export type OverviewPicks = OwnPicks & { open: boolean };

export type OverviewThisWeekRow =
  | {
      type: "task";
      what: string;
      /** "About 80 minutes": words, so it can be a range. */
      time: string;
      when: When;
      /** The when as the guide writes it ("Before session 1, if you can"), or "". */
      whenText: string;
      /** The programme page's short line: "Parts 1 to 3", "Your written answer", "Your case talk". */
      label: string;
      needs: TaskNeeds;
      /**
       * Which of `needs.promptIds` and `needs.fillInIds` the caller has
       * written in. Empty for anybody not taking part.
       */
      written: string[];
      /** Which of `needs.answerIds` the caller has sent. Empty for anybody not taking part. */
      sent: string[];
      /**
       * The caller's own written answer this task covers, for the programme
       * page's task row ("Draft · 241 words", "Submitted Mon 16 Nov",
       * "Feedback from Rahul"): its count of words, the London day it was
       * first sent, and the first name of whoever first left feedback on it.
       * Null when the task covers none, or the caller has written nothing in
       * it. Never whether it was late.
       */
      answer: { words: number; sentOn: string | null; feedbackFrom: string | null } | null;
      /** The caller's pack in each Choose one of `needs.chooseOneIds`, by the Choose one's id. */
      packs: Record<string, string>;
      /** Which of `needs.talkIds` the caller marked themselves ready for. */
      ready: string[];
      /** Which of `needs.handInIds` the caller has handed in: a task finished, a link box holding a link. */
      handedIn: string[];
      /**
       * The talk this task covers, for the programme page's line under "Your
       * case talk": the case the caller was given (its title, or null before
       * it is given), whether the talk has cases at all, and the caller's own
       * mark. Null for a task that covers no talk.
       */
      talk: OverviewTalk | null;
      /**
       * The day it is due for the caller's own group (`dueMoment`), or null
       * while there is none to give ("Due dates wait for the group").
       * `moved`: the week's session is cancelled and it is due by the next.
       */
      due: { dateKey: string; moved: boolean } | null;
      /**
       * Every part of it that waits on the caller's facilitator's slip
       * (`waitingPartsIn`, `src/lib/courses/weekWork/waiting.ts`): a pack
       * given out not given yet, with its word ("pathway"), or a case.
       * Whether the task itself waits is decided on the page with the
       * caller's live ticks (`handedTaskWaitsOn`), once everything else in
       * it is done, for its row's words alone: no count reads it. Absent
       * when nothing waits, and for anybody not taking part.
       */
      waiting?: Array<{ kind: "pack"; id: string; word: string } | { kind: "case"; id: string }>;
      /**
       * On a week in sections, the section this row is (`SectionRow`): its
       * number (null for a case study at the top of the week), its minutes,
       * the time it was written with and what finishes it, for its line
       * ("40 min · tick both pieces", `sectionLineWords`). Absent on a row
       * of a This week its author wrote.
       */
      section?: OverviewSection;
    }
  | { type: "none"; what: string; time: string; note: string }
  /** Offered, not set (the hands-on route): outside "In all", never counted. */
  | { type: "optional"; what: string; time: string; note: string };

/**
 * The first name of whoever leads the programme or intake that names the run,
 * while they stand, or null: a combined form's programme as `runProgrammeOf`
 * already read it, and otherwise the one answer for a term of either kind
 * (`readRunLead`), so an intake's lead is named where they read somebody's
 * work. A read that fails names nobody.
 */
async function runLeadFirstName(
  db: NonNullable<ReturnType<typeof getAdminDb>>,
  runId: string,
  programme: { leadFirstName: string | null } | null,
): Promise<string | null> {
  if (programme) return programme.leadFirstName;
  return (await readRunLead(db, runId).catch(() => null))?.firstName || null;
}

export type OverviewPayload = {
  run: {
    id: string;
    courseId: string;
    courseTitle: string;
    label: string;
    academicYear: string;
    status: CourseRunStatus;
    /**
     * Civil date "YYYY-MM-DD" (Europe/London), empty on a half-authored run.
     *
     * THE CALLER'S EFFECTIVE calendar, not necessarily the run's — see the
     * module header. `calendarSource` says which one answered.
     */
    startDate: string;
    weekPlan: WeekPlanEntry[];
    /** Taught weeks in the EFFECTIVE plan (breaks excluded). */
    totalWeeks: number;
    /**
     * Taught weeks in the RUN'S OWN plan (breaks excluded), never a group's,
     * whoever reads (`runTaughtWeeks`): the M of "Week N of M" over a week's
     * page. `totalWeeks` above keeps its meaning for its other readers.
     */
    planWeekCount: number;
  };
  /**
   * Which calendar the three fields above came from. `"group"` means the
   * caller's group has set its own pacing and is no longer tracking the run;
   * surfaces that say "your cohort" should say "your group" when they read it.
   */
  calendarSource: "run" | "group";
  /** Recomputed here on every request; null for a draft/undated run. */
  currentWeek: CurrentWeek | null;
  /**
   * The authored week index the WeekRail draws. Each row carries `published`,
   * which the rail's "week 6 is ready" affordance reads.
   *
   * Group forks are laid OVER the canonical index by week id, so a rail row
   * whose group has personalised that week shows the group's title, its
   * estimate and its own `published` flag — the same document the week page
   * will open.
   */
  weeks: Array<{
    id: string;
    weekNumber: number;
    title: string;
    published: boolean;
    estimatedMinutes: number | null;
    /** True when this row came from the caller's group's forked copy. */
    forked: boolean;
    /**
     * The ids of what a member ticks off in the week, the ones its count of
     * "done" is out of: every material that is not optional, then every
     * checklist item, as the week page counts them. Ids only, so a page can
     * say "1 of 3 done" beside a week without reading the week. A week
     * written as blocks counts by `thisWeek` instead, and has none here.
     */
    countableIds: string[];
    /** A week written as blocks: This week's rows and what each task needs. Null on any other week. */
    thisWeek: OverviewThisWeek | null;
    /**
     * A week written as blocks, for somebody taking part: their own packs,
     * cases and ready marks (`OverviewPicks`). Null on any other week and for
     * anybody not taking part.
     */
    picks: OverviewPicks | null;
    /**
     * A week written as blocks, for somebody taking part: where their own
     * week stands (`src/lib/courses/weekWork/`): the session they are due at,
     * whether it has started, when the programme closes and whether it has,
     * and when they pressed the week's old Submit. Null on any other week and
     * for anybody not taking part.
     */
    work: WeekWorkWire | null;
    /**
     * A week written as blocks, for somebody taking part: the feedback on
     * their own week (`src/lib/courses/feedback/`), each piece signed as they
     * read it, oldest first, feedback given before pieces existed among them.
     * Empty with none; null on any other week and for anybody not taking
     * part. Never whether a piece was emailed, and never anybody else's.
     */
    feedback: OwnFeedbackCard[] | null;
    /**
     * A week written as blocks where the caller's facilitator gives something
     * out, for somebody taking part: when the slips go out (`handOutOf`, from
     * the one rule the draw asks, on the caller's own sessions), for the week
     * page's "Given out at the end of session 2." and its line under what
     * waits. Absent otherwise.
     */
    handOut?: HandOut;
  }>;
  /**
   * Who a person taking part asks to switch a pack or swap a case
   * ("To swap, ask Rahul or Sofia"): the first names of their own group's
   * facilitators other than themselves. Empty with no group.
   */
  askToSwap: string[];
  /**
   * Who they ask to swap a case that follows a pack they PICKED: as
   * `askToSwap`, but nobody for somebody who facilitates the group they take
   * part in. That case is their own work, given by them, the programme's lead
   * or an admin, never by a co-facilitator, so a co-facilitator is never named
   * as somebody who can do it.
   */
  askToSwapPicked: string[];
  /**
   * The caller's own calendar's taught weeks, in its order, with each week's
   * session and whether its page is open to them. See `OverviewWeekSchedule`.
   */
  weekSchedule: OverviewWeekSchedule[];
  /**
   * The programme on the application form that names this run, as a member's
   * pages name it ("AGI Strategy", a fellowship), or null when no programme
   * names it. Nothing else of the form travels but its lead's first name,
   * which a week page says when it tells someone who reads their reflections;
   * null when no lead stands.
   */
  programme: { name: string; kind: ProgrammeKind; leadFirstName: string | null } | null;
  /**
   * The first name of whoever leads the programme or the intake that names
   * this run, while they stand (`runLeadFirstName`), or null. What a week
   * page says when it tells somebody who reads their reflections, ticks,
   * boxes and answers: an intake's lead reads them as a programme's does,
   * and an intake names no programme above. For a programme it is
   * `programme.leadFirstName`, the same answer.
   */
  leadFirstName: string | null;
  /**
   * The course's word rule (`wordRuleOfRun`, `weekBlocks/wordRule.ts`): on an
   * intake's course a written answer's and a task's short answer's fewest
   * stops a send and their most is a suggestion, and the page says a range
   * once, on the answer; on any other course, the rule there always was. A
   * read that fails answers "unread": the page then blocks nothing and shows
   * no rule's refusal, and each route decides at the press.
   */
  wordRule: PageWordRule;
  /**
   * The crest the run's page shows beside its name: `crestForRun`'s answer
   * (the programme that names the run, else its course's), or null for the
   * NAISI emblem. Only the key travels.
   */
  shownCrest: ShownCrest;
  /**
   * Week doc ids that exist under `courseGroups/{ownGroup}/weeks` — i.e. the
   * weeks this caller must read from their group rather than from the run.
   * Always empty for a caller with no group of their own. For somebody whose
   * place records a move, a week they spent in another group is listed when
   * THAT group has its own copy, and `forkedWeekGroups` names the group.
   *
   * The client CANNOT derive this: a group's forked weeks are the only thing
   * distinguishing "read the fork" from "read the canonical", and a wrong
   * guess shows the wrong curriculum. So the list travels, and `useWeek`
   * resolves against it rather than probing for a document that usually isn't
   * there.
   */
  forkedWeekIds: string[];
  /**
   * For somebody whose place records a move mid-term, and nobody else: each id
   * in `forkedWeekIds` with the group whose own copy it is. A week they spent
   * in another group is that group's copy (`ownGroupForWeek`, the same answer
   * every save route gives), so their week page reads, and saves against, the
   * copy they worked in. ABSENT for everybody else: every week in
   * `forkedWeekIds` is then their own group's, as it always was.
   */
  forkedWeekGroups?: Record<string, string>;
  /**
   * The caller's own one-week visits to another group's session still to
   * come or under way, in week order, each as their programme page's card
   * draws it (`OverviewVisit`). ABSENT for everybody with none.
   */
  visits?: OverviewVisit[];
  /**
   * For each week of a one-week visit that stands, the first names of the
   * host group's facilitators who may read that week of the caller's work
   * (`hostReadsWeek`, the rule that decides they may): their week page's
   * existing sentences about who can read their work name them too, that
   * week alone. ABSENT for everybody with no visit.
   */
  visitReaders?: OverviewVisitReaders[];
  /** The caller's OWN enrolment summary; null when they read as facilitator/admin. */
  enrolment: {
    status: CourseEnrolmentStatus;
    role: CourseEnrolmentRole;
    groupId: string | null;
    joinedWeekNumber: number;
  } | null;
  /**
   * @deprecated Read `groups[]` instead. REMOVED IN PR38, which rebuilds the
   * learn hub's structure and is the last consumer that needs it.
   *
   * The card the run home has always drawn: the caller's own placement, or the
   * single group they facilitate. Still the group the TOP-LEVEL fields are
   * resolved through (the run calendar, `currentWeek`, `forkedWeekIds`), which
   * is why it cannot simply be deleted today.
   *
   * NULL FOR A MULTI-GROUP FACILITATOR, never `groups[0]`. `ownGroup` is the
   * anchor of every top-level resolution below it, so naming one of two rooms
   * here would silently pace the whole page by that room. A caller who wants a
   * group's dates reads them off that group's own `calendar` entry.
   *
   * When set, it is `groups[0]`, but the implication runs one way only.
   */
  group: OverviewGroup | null;
  /**
   * EVERY group this caller has staff or member standing in: their placement
   * first, then each group they facilitate, deduped by id.
   *
   * `group` alone was the bug. A facilitator holding two groups had no
   * "current" one, so the single field was null and the run home drew nothing
   * for the person who most needs it: no roster, no register, no review queue,
   * no group email. Running two sessions is ordinary here, so the payload
   * carries the list and the page draws a card each.
   *
   * Never empty when `group` is set, and `group`, when set, is its first
   * entry.
   */
  groups: OverviewGroup[];
  /**
   * THE CALLER'S OWN ATTENDANCE, and nobody else's. Null for anyone without a
   * live learner enrolment placed in a group: a facilitator, an admin reading
   * over the cohort's shoulder, an unallocated member.
   *
   * `sessions` lists only the sessions whose register has been PUSHED (see the
   * module header); `rollup` is the mirror already stored on the caller's own
   * enrolment row, recomputed by the push. The two can disagree on an unmarked
   * cell on purpose: the rollup counts it as an absence, the session list
   * leaves it null so a page can say "not marked" rather than accuse anyone.
   */
  ownAttendance: {
    sessions: OwnAttendanceSession[];
    rollup: {
      sessionsHeld: number;
      attendedInFull: number;
      late: number;
      leftEarly: number;
      absent: number;
      excused: number;
      /** Of the sessions they came to, how many they joined online; the rest were in the room. */
      online: number;
      lastPushedSessionKey: string | null;
      /** ISO 8601, or null before the first push. */
      lastComputedAt: string | null;
    };
  } | null;
  /**
   * WHETHER THE CALLER FINISHED THIS RUN: true only once its last session is
   * over and their own finished record says so (`finishedForMember`, the one
   * answer every page asks). False says nothing more: not over yet, not
   * decided, not finished, or not a learner here, so a page told false says
   * the run has ended and claims nothing. Never the rule, and never the
   * suggestion apart from the record.
   */
  finished: boolean;
  access: {
    isAdmin: boolean;
    /** An active or completed LEARNER enrolment — `enrolment.status` distinguishes. */
    isEnrolled: boolean;
    isFacilitator: boolean;
    isReviewer: boolean;
    isTrackLead: boolean;
  };
  /**
   * WEEK 1 BEFORE GROUPS GO OUT: set only for somebody answered
   * through week 1's door (`weekOneDoorFor`), who holds a place and has not
   * been told a group. They are answered week 1 and nothing else: `weeks`
   * holds week 1 alone, with no due day, and there is no group, no session,
   * no schedule and no current week. `line` is the sentence on week 1's page before groups go out,
   * worded here from the run's planned day groups go out. Null for everybody
   * else.
   */
  beforeGroups: { line: string } | null;
  /**
   * A PLACE AND NO GROUP YET, on a course of a per-course term: set only for
   * somebody answered through that door (`placeNoGroupDoorFor`), who holds an
   * accepted place on the intake that names the run and has been told no
   * group. They are answered the course as somebody with a place: the weeks,
   * This week of each with what they have done and no due day, the run's own
   * plan with each week's days and nothing of a session, and no group.
   * `sessionLine` is the one sentence of the "Your session" card
   * (`yourSessionLine`). ABSENT for everybody else.
   */
  placeNoGroup?: { sessionLine: string };
  /**
   * WHAT'S NEXT, for somebody taking part, in their own
   * calendar's last week and once it is over: the term's form taking
   * applications or opening (`whatsNextFor`, the form's own public facts), and
   * whether to say they can ask to facilitate. Null for everybody else, on
   * every other week, and when it could not be read.
   */
  whatsNext: WhatsNext | null;
  /**
   * WHAT A CERTIFICATE NEEDS, for a learner on a run with a rule for who
   * finished: "To get your certificate you need to come to at least 5 of
   * your group’s 6 sessions. A session you’re excused from doesn’t count as
   * coming." (`certificateNeedsFor`). The rule's number and their group's
   * count, never their own count against it. Null for everybody else: no
   * rule, a facilitator's place, a learner who facilitates a group of the
   * run, an admin reading, and once their programme is over.
   */
  certificateNeeds: string | null;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Read cap on the caller's own registers. A course is a term long, and the
 * week plan is already bounded at 60 entries by the rules, but a group that
 * meets twice a week doubles the session count and this route runs on the page
 * members open daily. Ninety sessions is far past any real cohort and still a
 * bounded `getAll`.
 */
const MAX_OWN_ATTENDANCE_SESSIONS = 90;

/**
 * THE CALLER'S OWN SESSIONS ACROSS THE GROUPS THEIR PLACE RECORDS, each with
 * the group whose register holds its mark (`sessionsWithGroup`): from the
 * week they joined and capped, as their own group's are. Only ever asked of
 * the caller's own place, so the registers it names are their own weeks'.
 */
function ownSessionsAcrossGroups(
  place: CourseEnrolmentDoc,
  sessionsOf: (groupId: string) => readonly ResolvedSession[] | null,
): Array<{ groupId: string; session: ResolvedSession }> {
  const paired = sessionsWithGroup(place, sessionsOf);
  const kept = new Set(
    sessionsFromJoinWeek(
      paired.map((each) => each.session),
      place.joinedWeekNumber,
    ).slice(0, MAX_OWN_ATTENDANCE_SESSIONS),
  );
  return paired.filter((each) => kept.has(each.session));
}

/**
 * The caller's own rows of the run's answers read for their reflection boxes:
 * a run's weeks of answers and boxes for one person, with room to spare.
 */
const MAX_OWN_ANSWER_ROWS = 600;

/**
 * "Tuesdays 6pm to 7:30pm", in the house's clock: what a member's card falls
 * back to when it has no session of its own to name. The group page sends the
 * same label for its own card, through the same `slotRangeWords`.
 */
function sessionLabel(session: GroupSession): string {
  return slotRangeWords(session.weekday, session.startTimeLocal, session.durationMinutes);
}

/**
 * Display-name fallback chain: preferred name, then account name, then a
 * neutral placeholder — NEVER an email address, which is what makes this safe
 * for a member-facing payload. (Same local helper P1/P5/P6 carry.)
 */
export function displayNameOf(data: Record<string, unknown>): string {
  const profile = (data.profile as Record<string, unknown> | undefined) ?? {};
  const preferred = profile.preferredName;
  const display = data.displayName;
  return (
    (typeof preferred === "string" && preferred.trim()) ||
    (typeof display === "string" && display.trim()) ||
    "NAISI member"
  );
}

/**
 * The week id whose session override applies right now. Breaks and the
 * before/after phases have no week doc of their own, so they fall back to the
 * anchor (the last taught week that started) — a cohort on reading week still
 * sees the slot it will return to. An empty string means "no override", which
 * `sessionForWeek` resolves to the recurring slot.
 */
/** The first talk a task covers, as the programme page draws its line, or null. */
function talkLine(blocks: Parameters<typeof talksOf>[0], talkIds: readonly string[], picks: OwnPicks): OverviewTalk | null {
  const talk = talksOf(blocks).find((candidate) => talkIds.includes(candidate.id));
  if (!talk) return null;
  const given = findCase(talk, picks.cases[talk.id] ?? null);
  return {
    hasCases: talk.groups.some((group) => group.cases.length > 0),
    caseTitle: given ? given.item.title : null,
    ready: picks.ready.includes(talk.id),
  };
}

function currentWeekId(currentWeek: CurrentWeek | null): string {
  if (!currentWeek) return "";
  const n = currentWeek.weekNumber ?? currentWeek.anchorWeekNumber;
  return n >= 1 ? weekDocId(n) : "";
}

/**
 * "weekId::itemId" of every box `uid` has written in, out of their own rows:
 * a reflection prompt's and a fill-in box's, each keyed by its own id.
 */
function writtenBoxesOf(docs: ReadonlyArray<{ data: () => unknown }>, uid: string): Set<string> {
  const written = new Set<string>();
  for (const doc of docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (!(isReflectionResponse(data) || isFillInResponse(data)) || data.uid !== uid) continue;
    if (typeof data.text !== "string" || !data.text.trim()) continue;
    if (typeof data.weekId === "string" && typeof data.exerciseId === "string") {
      written.add(`${data.weekId}::${data.exerciseId}`);
    }
  }
  return written;
}

/**
 * "weekId::blockId" of every task `uid` has finished and every link box of
 * theirs holding a link, out of their own rows: whether, never what.
 */
function handedInOf(docs: ReadonlyArray<{ data: () => unknown }>, uid: string): Set<string> {
  const handedIn = new Set<string>();
  for (const doc of docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.uid !== uid || !isHandInResponse(data) || !isHandedIn(data)) continue;
    if (typeof data.weekId === "string" && typeof data.exerciseId === "string") handedIn.add(`${data.weekId}::${data.exerciseId}`);
  }
  return handedIn;
}

/**
 * "weekId::answerId" of every written answer of `uid`'s, as stored, out of
 * their own rows: a row counted in words (`isWordCountedAnswer`) that is not
 * a reflection. A summer answer carries no count of words and is left out.
 */
function writtenAnswersOf(
  docs: ReadonlyArray<{ data: () => unknown }>,
  uid: string,
): Map<string, WrittenAnswerRecord> {
  const answers = new Map<string, WrittenAnswerRecord>();
  for (const doc of docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.uid !== uid || isReflectionResponse(data) || !isWordCountedAnswer(data)) continue;
    if (typeof data.weekId === "string" && typeof data.exerciseId === "string") {
      answers.set(`${data.weekId}::${data.exerciseId}`, readWrittenAnswer(data));
    }
  }
  return answers;
}

/**
 * What the caller has done on the run, as This week reads it: the reflection
 * boxes they have written in, their written answers as stored, the feedback
 * on their weeks (`courseFeedback`, their own alone), and the names that
 * feedback is signed with. Names only.
 */
export type OwnWork = {
  boxes: ReadonlySet<string>;
  /** "weekId::blockId" of every task finished and link box holding a link. */
  handedIn: ReadonlySet<string>;
  answers: ReadonlyMap<string, WrittenAnswerRecord>;
  feedback: readonly CourseFeedbackDoc[];
  names: CardNames;
};

/**
 * NOTHING DONE: no box written, nothing handed in, no answer, no feedback, and
 * nobody to name. What This week and the week page's Feedback are built from
 * for a reader who has done nothing, "See it as" among them.
 */
export const NO_OWN_WORK: OwnWork = {
  boxes: new Set(),
  handedIn: new Set(),
  answers: new Map(),
  feedback: [],
  names: { firstName: () => "", goByName: () => "" },
};

/**
 * The caller's own work, out of their own rows on the run (`docs`, already
 * read), the pieces of feedback on their weeks (by their uid and the run),
 * and one read of the accounts that left feedback on any of it. Both
 * payloads draw This week and the week page's Feedback from it, so a holder
 * before groups and somebody placed are answered by the same construction.
 */
async function ownWorkOf(
  db: NonNullable<ReturnType<typeof getAdminDb>>,
  docs: ReadonlyArray<{ data: () => unknown }>,
  uid: string,
  runId: string,
  readsFeedback: boolean,
): Promise<OwnWork> {
  const answers = writtenAnswersOf(docs, uid);
  const feedback = readsFeedback ? await readOwnFeedback(db, runId, uid) : [];
  const names = await cardNamesOf(db, [
    ...[...answers.values()].map((record) => record.feedback?.byUid ?? ""),
    ...feedback.map((piece) => piece.byUid),
  ]);
  return { boxes: writtenBoxesOf(docs, uid), handedIn: handedInOf(docs, uid), answers, feedback, names };
}

/**
 * The feedback on the caller's own week, as their week page's Feedback
 * section draws it: each piece on the week, and feedback given before pieces
 * existed on any of its written answers, signed as their facilitator when it
 * was one of `groupFacilitatorUids` and as the team otherwise. Oldest first.
 */
function ownFeedbackCards(work: OwnWork, weekId: string, blocks: WeekBlock[], groupFacilitatorUids: readonly string[]): OwnFeedbackCard[] {
  const legacy = weekWrittenAnswers({ summary: "", materials: [], exercises: [], checklist: [], blocks }).flatMap((answer) => {
    const given = work.answers.get(`${weekId}::${answer.id}`)?.feedback ?? null;
    return given ? [ownLegacyCardOf(answer.id, given, legacyRoleOf(given.byUid, groupFacilitatorUids), work.names)] : [];
  });
  // A piece on the written answer carries the version it was about, when the answer has changed since.
  const answerOf = (piece: CourseFeedbackDoc) => {
    const record = piece.on.kind === "writtenAnswer" ? (work.answers.get(`${weekId}::${piece.on.itemId}`) ?? null) : null;
    return record ? answerPiece(record) : null;
  };
  const pieces = work.feedback.filter((piece) => piece.weekId === weekId).map((piece) => ownCardOf(piece, work.names, answerOf(piece)));
  return byOldest([...legacy, ...pieces]);
}

/**
 * What This week reads of the run's course: its time for work due the day
 * before a session (`dayBeforeDueTime`). Nothing else of the course travels.
 */
export type ThisWeekCourse = { dayBeforeTime: string | null };

export function thisWeekCourseOf(course: CourseDoc | null): ThisWeekCourse {
  return { dayBeforeTime: course?.dayBeforeDueTime ?? null };
}

/** The caller's own written answer, as a task row carries it. Null for nothing written. */
function ownAnswerOf(
  record: WrittenAnswerRecord | null,
  feedbackFrom: string | null,
): { words: number; sentOn: string | null; feedbackFrom: string | null } | null {
  if (!record || (record.words === 0 && !record.firstSentAt)) return null;
  return {
    words: record.words,
    sentOn: record.firstSentAt ? londonDateKey(record.firstSentAt) : null,
    feedbackFrom,
  };
}

/**
 * The first name of whoever first left feedback on one of the caller's
 * written answers (feedback from before pieces, or the oldest piece on it),
 * or null with none; "Your facilitator" when their name is not on record.
 */
function firstFeedbackOn(work: OwnWork, weekId: string, answerId: string): string | null {
  const given = work.answers.get(`${weekId}::${answerId}`)?.feedback ?? null;
  const pieces = work.feedback
    .filter((piece) => piece.weekId === weekId && piece.on.kind === "writtenAnswer" && piece.on.itemId === answerId)
    .sort((a, b) => (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0));
  const byUid = given?.byUid ?? pieces[0]?.byUid ?? null;
  if (byUid === null) return given || pieces.length > 0 ? "Your facilitator" : null;
  return work.names.firstName(byUid) || "Your facilitator";
}

/**
 * This week of one week written as blocks, for the caller: each task with
 * what it needs, which of its boxes the caller has written in, which of its
 * written answers they have sent and where their own answer stands, the pack
 * they picked in each Choose one and the talks they marked themselves ready
 * for (`picks`), and the day it is due (`dueOf`, null while there is none to
 * give); the week's
 * written answers, each due by the same `dueOf`; the rubric's rows; and who
 * reads the caller's own answer. Which rows, what each needs and when each
 * is due come from the one reader of This week (`thisWeekRows`): a This week
 * its author wrote, exactly as it always travelled, or on a week in sections
 * one row per section. Null for a week of neither shape. Both payloads build
 * This week here and nowhere else.
 */
function thisWeekPayload(
  blocks: WeekBlock[],
  weekId: string,
  course: ThisWeekCourse,
  work: OwnWork,
  picks: OwnPicks,
  answersReadBy: OverviewThisWeek["answersReadBy"],
  dueOf: (when: When) => { dateKey: string; moved: boolean } | null,
  /** What of the caller's own week waits on their facilitator's slip (`waitingOf`): none for anybody not taking part. */
  waiting: readonly WaitingPart[] = [],
): OverviewThisWeek | null {
  const shaped = thisWeekRows(blocks);
  if (shaped.shape === "none") return null;
  const answerOf = (id: string): WrittenAnswerRecord | null => work.answers.get(`${weekId}::${id}`) ?? null;
  /** A row's own facts for the caller: their boxes, sends, packs, ready marks, hand-ins, the talk, the due day, what waits. */
  const ownOf = (entry: ThisWeekEntry) => {
    const { needs } = entry;
    const due = dueOf(entry.when);
    const waits = waitingPartsIn(needs, waiting);
    return {
      needs,
      written: [...needs.promptIds, ...needs.fillInIds].filter((id) => work.boxes.has(`${weekId}::${id}`)),
      sent: needs.answerIds.filter((id) => answerOf(id)?.firstSentAt != null),
      answer: needs.answerIds[0]
        ? ownAnswerOf(answerOf(needs.answerIds[0]), firstFeedbackOn(work, weekId, needs.answerIds[0]))
        : null,
      packs: Object.fromEntries(
        needs.chooseOneIds.flatMap((id) => (picks.packs[id] ? [[id, picks.packs[id]] as const] : [])),
      ),
      ready: needs.talkIds.filter((id) => picks.ready.includes(id)),
      handedIn: (needs.handInIds ?? []).filter((id) => work.handedIn.has(`${weekId}::${id}`)),
      talk: talkLine(blocks, needs.talkIds, picks),
      due: due ? { dateKey: due.dateKey, moved: due.moved } : null,
      ...(waits.length > 0
        ? { waiting: waits.map((part) => (part.kind === "pack" ? { kind: "pack" as const, id: part.id, word: part.word } : { kind: "case" as const, id: part.id })) }
        : {}),
    };
  };
  const common = {
    total: shaped.time,
    dayBeforeTime: course.dayBeforeTime,
    answersReadBy,
    // Through the one reader of a week's written answers, which reads a week
    // written as blocks by its blocks alone.
    answers: weekWrittenAnswers({ summary: "", materials: [], exercises: [], checklist: [], blocks }).map((answer) => {
      const due = answer.due ? dueOf(answer.due) : null;
      return { id: answer.id, due: due ? { dateKey: due.dateKey, moved: due.moved } : null };
    }),
  };
  if (shaped.table) {
    // A This week its author wrote: every row, in its own words, as it always travelled.
    const byRow = new Map(shaped.rows.flatMap((entry) => (entry.from.kind === "table" ? [[entry.from.row, entry] as const] : [])));
    return {
      ...common,
      rows: shaped.table.rows.map((row): OverviewThisWeekRow => {
        if (row.type === "none") return { type: "none", what: row.what, time: row.time, note: row.note };
        if (row.type === "optional") return { type: "optional", what: row.what, time: row.time, note: row.note };
        const entry = byRow.get(row) as ThisWeekEntry;
        const own = ownOf(entry);
        return {
          type: "task",
          what: row.what,
          time: row.time,
          when: row.when,
          whenText: row.whenText,
          label: taskLabelWords(taskSubject(blocks, row), row.what),
          ...own,
        };
      }),
    };
  }
  // A week in sections: one row a section (and a case study at the top), each named by its title.
  return {
    shape: "sections",
    ...common,
    rows: shaped.rows.flatMap((entry): OverviewThisWeekRow[] => {
      if (entry.from.kind !== "section") return [];
      const section = entry.from.row;
      return [
        {
          type: "task",
          what: section.title,
          time: sectionTimeWords(section),
          when: entry.when,
          whenText: "",
          label: section.title,
          ...ownOf(entry),
          section: { number: section.number, minutes: section.minutes, time: section.time, closes: section.closes },
        },
      ];
    }),
  };
}

/**
 * WEEK 1, AND NOTHING ELSE, for somebody through week 1's door: the
 * run's own facts a week page names (its course, label and how many weeks it
 * has), week 1 as the run holds it, This week with what the caller has
 * written and no due day (due dates wait for the group), the programme as
 * the pages name it, and the line on week 1's page before groups go out. No group, no session, no
 * schedule, no other week, no current week, no attendance: those wait for
 * Publish. Built field by field.
 */
async function beforeGroupsPayload(
  db: NonNullable<ReturnType<typeof getAdminDb>>,
  run: CourseRunDoc,
  actor: SessionUser,
  place: PlaceBeforeGroups,
  roles: { isReviewer: boolean; isTrackLead: boolean },
  closesAt: Date | null,
): Promise<OverviewPayload> {
  const weekId = weekDocId(1);
  const [weekSnap, programme, ownAnswerSnap, courseSnap, shownCrests] = await Promise.all([
    db.collection("courseRuns").doc(run.id).collection("weeks").doc(weekId).get(),
    runProgrammeOf(db, run.id).catch(() => null),
    // Their own rows on the run, for the boxes they have written in:
    // equalities on (uid, runId), the existing composite.
    db
      .collection("courseExerciseResponses")
      .where("uid", "==", actor.uid)
      .where("runId", "==", run.id)
      .limit(MAX_OWN_ANSWER_ROWS)
      .get(),
    run.courseId ? db.collection("courses").doc(run.courseId).get() : Promise.resolve(null),
    // The crest beside the run's name, as the run's own page shows it. A read
    // that fails shows the emblem.
    runCrests(db, [{ id: run.id, courseId: run.courseId }]).catch(() => new Map<string, ShownCrest>()),
  ]);
  const course = thisWeekCourseOf(courseSnap?.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null);
  const week = weekSnap.exists ? normalizeCourseWeek(weekSnap.id, weekSnap.data() ?? {}) : null;
  const work = await ownWorkOf(db, ownAnswerSnap.docs, actor.uid, run.id, true);
  // The course's word rule. A read that fails answers "unread": the page blocks nothing, and each route decides.
  const wordRule = await wordRuleOfRun(db, run.id).catch((): PageWordRule => "unread");
  // Where their week 1 stands: with no group there is no session, and nothing of theirs is late; it closes with the programme.
  const weekWork =
    week && Array.isArray(week.blocks)
      ? ((
          await ownWeekWires(db, { runId: run.id, uid: actor.uid, weeks: [{ id: week.id, weekNumber: 1 }], source: NO_GROUP, closesAt, now: new Date() })
        ).get(week.id) ?? null)
      : null;
  return beforeGroupsPayloadOf({
    run,
    week,
    programme,
    leadFirstName: await runLeadFirstName(db, run.id, programme),
    wordRule,
    shownCrest: shownCrests.get(run.id) ?? null,
    thisWeekCourse: course,
    work,
    weekWork,
    place,
    roles,
    now: new Date(),
  });
}

/**
 * WEEK 1 BEFORE GROUPS GO OUT, put together from what was read: the payload
 * `beforeGroupsPayload` answers, field by field, for a reader whose own work
 * (`work`, `weekWork`) is handed in. Pure: "See it as" draws somebody with a
 * place and no group yet from it, with nothing done.
 */
export function beforeGroupsPayloadOf(input: {
  run: CourseRunDoc;
  week: ReturnType<typeof normalizeCourseWeek> | null;
  programme: { shortName: string; kind: ProgrammeKind; leadFirstName: string | null } | null;
  leadFirstName: string | null;
  wordRule: PageWordRule;
  shownCrest: ShownCrest;
  thisWeekCourse: ThisWeekCourse;
  work: OwnWork;
  weekWork: WeekWorkWire | null;
  place: PlaceBeforeGroups;
  roles: { isReviewer: boolean; isTrackLead: boolean };
  now: Date;
}): OverviewPayload {
  const { run, week, programme, thisWeekCourse, work, weekWork, place, roles } = input;
  const taught = run.weekPlan.filter((entry) => entry.kind === "week").length;
  return {
    run: {
      id: run.id,
      courseId: run.courseId,
      courseTitle: run.courseTitle,
      label: run.label,
      academicYear: run.academicYear,
      status: run.status,
      startDate: "",
      weekPlan: [],
      totalWeeks: taught,
      planWeekCount: runTaughtWeeks(run),
    },
    calendarSource: "run",
    currentWeek: null,
    weeks: week
      ? [
          {
            id: week.id,
            weekNumber: 1,
            title: week.title,
            published: week.published,
            estimatedMinutes: week.estimatedMinutes,
            forked: false,
            countableIds: Array.isArray(week.blocks)
              ? []
              : [...week.materials.filter((m) => !m.optional).map((m) => m.id), ...week.checklist.map((c) => c.id)],
            // Nobody through week 1's door facilitates a group of the run
            // (that would have let them in as its facilitator), so by GET's
            // own rule below, feedback on their written answer is their
            // group's facilitators' to give.
            thisWeek: Array.isArray(week.blocks)
              ? thisWeekPayload(rangeSaidOnce(week.blocks, input.wordRule), week.id, thisWeekCourse, work, NO_PICKS, "facilitators", () => null)
              : null,
            // A pack is given out at a session and picked until one starts,
            // and nobody through week 1's door has a group or a session yet.
            picks: null,
            work: weekWork,
            // With no group yet, nobody signs as their facilitator.
            feedback: Array.isArray(week.blocks) ? ownFeedbackCards(work, week.id, week.blocks, []) : null,
          },
        ]
      : [],
    weekSchedule: [],
    askToSwap: [],
    askToSwapPicked: [],
    programme: programme ? { name: programme.shortName, kind: programme.kind, leadFirstName: programme.leadFirstName } : null,
    leadFirstName: input.leadFirstName,
    wordRule: input.wordRule,
    shownCrest: input.shownCrest,
    forkedWeekIds: [],
    enrolment: null,
    group: null,
    groups: [],
    ownAttendance: null,
    finished: false,
    access: {
      isAdmin: false,
      isEnrolled: false,
      isFacilitator: false,
      isReviewer: roles.isReviewer,
      isTrackLead: roles.isTrackLead,
    },
    whatsNext: null,
    certificateNeeds: null,
    beforeGroups: {
      line: weekOneOpenWords(groupsGoOutDay(place.groupsGoOutOn, londonDateKey(input.now)), place.kind),
    },
  };
}

/**
 * THE COURSE, FOR SOMEBODY WITH A PLACE AND NO GROUP YET, on a course of a
 * per-course term (`placeNoGroupDoorFor`): the run's own facts a week page
 * names, every week of the run as the run holds it (never a group's copy),
 * This week of each with what the caller has written and no due day (due
 * days wait for the group), their own work and feedback, the run's own plan
 * with each week's days and nothing of a session, and the "Your session"
 * card's sentence. No group, no groups, no session, no meeting link, no
 * attendance. Their own packs and ready marks, as anybody taking part reads
 * them: a pick stays open until a session starts, and they have none yet.
 * Built field by field.
 */
async function placeNoGroupPayload(
  db: NonNullable<ReturnType<typeof getAdminDb>>,
  run: CourseRunDoc,
  actor: SessionUser,
  place: PlaceNoGroup,
  roles: { isReviewer: boolean; isTrackLead: boolean },
  close: WorkClose,
  now: Date,
): Promise<OverviewPayload> {
  const [weekEntries, programme, ownAnswerSnap, courseSnap, shownCrests] = await Promise.all([
    // The run's own weeks: they read no group's copy, having no group.
    resolveWeekDocs(db, run.id, null),
    runProgrammeOf(db, run.id).catch(() => null),
    // Their own rows on the run: equalities on (uid, runId), the existing composite.
    db
      .collection("courseExerciseResponses")
      .where("uid", "==", actor.uid)
      .where("runId", "==", run.id)
      .limit(MAX_OWN_ANSWER_ROWS)
      .get(),
    run.courseId ? db.collection("courses").doc(run.courseId).get() : Promise.resolve(null),
    runCrests(db, [{ id: run.id, courseId: run.courseId }]).catch(() => new Map<string, ShownCrest>()),
  ]);
  const work = await ownWorkOf(db, ownAnswerSnap.docs, actor.uid, run.id, true);
  // The course's word rule, as every payload a week page is drawn from carries it.
  const wordRule = await wordRuleOfRun(db, run.id).catch((): PageWordRule => "unread");
  // Their own packs, cases and ready marks across the run's weeks written as blocks, by their own uid.
  const picks = await readOwnPacksAndCases(
    db,
    run.id,
    actor.uid,
    weekEntries.flatMap(({ week }) => (Array.isArray(week.blocks) ? [{ id: week.id, blocks: week.blocks }] : [])),
  );
  // Where each of their weeks written as blocks stands: with no group there is no session, and nothing of theirs is late.
  const weekWorks = await ownWeekWires(db, {
    runId: run.id,
    uid: actor.uid,
    weeks: weekEntries.flatMap(({ week }) => (Array.isArray(week.blocks) ? [{ id: week.id, weekNumber: week.weekNumber }] : [])),
    source: NO_GROUP,
    ...close,
    now,
  });
  return placeNoGroupPayloadOf({
    run,
    weekEntries,
    programme,
    leadFirstName: await runLeadFirstName(db, run.id, programme),
    shownCrest: shownCrests.get(run.id) ?? null,
    thisWeekCourse: thisWeekCourseOf(courseSnap?.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null),
    work,
    weekWorks,
    picks,
    wordRule,
    place,
    roles,
    now,
  });
}

/**
 * A PLACE AND NO GROUP YET, put together from what was read: the payload
 * `placeNoGroupPayload` answers, field by field, for a reader whose own work
 * (`work`, `weekWorks`) is handed in. Pure: "See it as" draws somebody with a
 * place and no group yet from it, with nothing done.
 */
export function placeNoGroupPayloadOf(input: {
  run: CourseRunDoc;
  weekEntries: ReadonlyArray<ResolvedWeekEntry>;
  programme: { shortName: string; kind: ProgrammeKind; leadFirstName: string | null } | null;
  leadFirstName: string | null;
  shownCrest: ShownCrest;
  thisWeekCourse: ThisWeekCourse;
  work: OwnWork;
  weekWorks: ReadonlyMap<string, WeekWorkWire>;
  /** Their own packs, cases and ready marks, by week id; none for a week missing here. */
  picks: ReadonlyMap<string, OwnPicks>;
  /** The course's word rule (`wordRuleOfRun`), as every payload carries it. */
  wordRule: PageWordRule;
  place: Pick<PlaceNoGroup, "sent" | "groupsGoOutOn">;
  roles: { isReviewer: boolean; isTrackLead: boolean };
  now: Date;
}): OverviewPayload {
  const { run, programme, thisWeekCourse, work, roles, now } = input;
  // The run's own calendar, as an admin with no group reads it: no group's pacing.
  const resolved = resolveGroupCalendar(run, null, now);
  const own = run.status !== "draft" ? resolved : { ...resolved, currentWeek: null };
  const { weeks } = weekIndexOf(input.weekEntries, false);
  const blocksByWeekId = new Map(
    input.weekEntries.flatMap(({ week: w }) => (Array.isArray(w.blocks) ? [[w.id, w.blocks] as const] : [])),
  );
  for (const entry of weeks) {
    weekEntryFacts(entry, blocksByWeekId.get(entry.id), {
      wordRule: input.wordRule,
      work: input.weekWorks.get(entry.id) ?? null,
      takesPart: true,
      ownWork: work,
      // Their own picks: with no group there is no session, so a pick stays open (`weekEntryFacts`).
      picks: input.picks.get(entry.id) ?? NO_PICKS,
      // With no group, nobody signs as their facilitator.
      learnerGroupFacilitators: [],
      hasGroup: false,
      dueSessions: [],
      thisWeekCourse,
      // Feedback on their written answer is their group's facilitators' to give, once they have one.
      answersReadBy: "facilitators",
      now,
    });
  }
  // The run's own plan, each week with its days and whether its page is open to them (the one function: the
  // door opens only on a course of a per-course term, and they read the run's own weeks): nothing of a session.
  const open = openToParticipants(true, weeks, input.weekEntries);
  const weekSchedule = resolveSessions(run, null, own.calendar)
    .filter((session) => session.occurrence === 1)
    .map((session) => weekScheduleOf(session, null, open, now));
  return {
    run: {
      id: run.id,
      courseId: run.courseId,
      courseTitle: run.courseTitle,
      label: run.label,
      academicYear: run.academicYear,
      status: run.status,
      startDate: own.calendar.startDate,
      weekPlan: own.calendar.weekPlan,
      totalWeeks: own.totalWeeks,
      planWeekCount: runTaughtWeeks(run),
    },
    calendarSource: "run",
    currentWeek: own.currentWeek,
    // A week shut to them carries nothing of its content.
    weeks: shutWeeksEmptied(weeks, open),
    weekSchedule,
    askToSwap: [],
    askToSwapPicked: [],
    programme: programme ? { name: programme.shortName, kind: programme.kind, leadFirstName: programme.leadFirstName } : null,
    leadFirstName: input.leadFirstName,
    shownCrest: input.shownCrest,
    forkedWeekIds: [],
    enrolment: null,
    group: null,
    groups: [],
    ownAttendance: null,
    finished: false,
    access: {
      isAdmin: false,
      isEnrolled: false,
      isFacilitator: false,
      isReviewer: roles.isReviewer,
      isTrackLead: roles.isTrackLead,
    },
    beforeGroups: null,
    placeNoGroup: { sessionLine: yourSessionLine(input.place, londonDateKey(now)) },
    whatsNext: null,
    certificateNeeds: null,
    wordRule: input.wordRule,
  };
}

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ runId: string }> },
) {
  const { runId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // One round trip for all four reads — this is the run home's only fetch, and
  // the access decision below needs three of them anyway (the group query
  // resolves group-level facilitation, which the run's arrays don't cover).
  // Nothing is returned before the 403; the payload is the boundary, not the
  // individual reads.
  //
  // The enrolment is addressed by construction (`courseEnrolmentId`), never
  // by query — one doc read, and no way to spell another member's row.
  const [runSnap, enrolSnap, groupSnap] = await Promise.all([
    db.collection("courseRuns").doc(runId).get(),
    db.collection("courseEnrolments").doc(courseEnrolmentId(runId, actor.uid)).get(),
    db.collection("courseGroups").where("runId", "==", runId).limit(50).get(),
  ]);

  if (!runSnap.exists) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const isAdmin = actor.role === "admin";

  const stored: CourseEnrolmentDoc | null = enrolSnap.exists
    ? normalizeCourseEnrolment(enrolSnap.id, enrolSnap.data() ?? {})
    : null;
  // A placement Publish has not told its owner about is not there for them:
  // they are answered as they were before an admin placed them, and nothing
  // below, the payload's own `enrolment` included, carries their group.
  const enrolment =
    stored && placementIsShownTo(stored, { isAdmin }) ? stored : null;
  // Withdrawn / removed enrolments lose access the moment they are written,
  // whatever the member's open tab still shows.
  // The enrolment is an authority like the arrays are, and it is the first of
  // the three paths below. `isNamedWithStanding` asks the same roster floor of
  // it, so an account that was rejected loses the run whichever path put it
  // there.
  const liveEnrolment =
    enrolment &&
    (enrolment.status === "active" || enrolment.status === "completed") &&
    isNamedWithStanding(actor, "courseEnrolments.uid", enrolment.uid)
      ? enrolment
      : null;

  const groups: CourseGroupDoc[] = groupSnap.docs
    .map((d) => normalizeCourseGroup(d.id, d.data() ?? {}))
    .filter((g) => !g.archived);
  const facilitates = groups.filter((g) =>
    isNamedWithStanding(actor, "courseGroups.facilitatorUids", g.facilitatorUids),
  );

  const isEnrolled = liveEnrolment?.role === "learner";
  // Three routes to facilitator access: staffed onto a group (the usual one —
  // the facilitators route upserts a `role: "facilitator"` enrolment at the
  // same time), named on the run itself, or holding the group directly.
  const isFacilitator =
    (liveEnrolment?.role === "facilitator" && liveEnrolment.status === "active") ||
    isNamedWithStanding(actor, "courseRuns.runFacilitatorUids", run.runFacilitatorUids) ||
    facilitates.length > 0;
  const isReviewer = isNamedWithStanding(
    actor,
    "courseRuns.admissionsReviewerUids",
    run.admissionsReviewerUids,
  );
  const isTrackLead = isNamedWithStanding(
    actor,
    "courseRuns.trackLeadUids",
    run.trackLeadUids,
  );

  // Reviewer and track lead are deliberately NOT access grants here. THE
  // COURSE'S LEAD on a per-course term is (`intakeLedBy`): answered below
  // exactly what an admin with no place is answered (the run's calendar, every
  // week as the run holds it, drafts too, and no group, session or work of
  // anybody's), with `access.isAdmin` false and none of an admin's own facts.
  const leadsIntake = !isAdmin && !liveEnrolment && !isFacilitator && (await intakeLedBy(db, actor, run.id)) !== null;
  // Somebody reading as a person taking part, not as staff (an admin, a facilitator, the course's lead), and
  // whether an intake of a per-course term names the run: there a week opens to them once it is marked ready.
  const readsAsParticipant = !isAdmin && !isFacilitator && !leadsIntake;
  if (!isAdmin && !liveEnrolment && !isFacilitator && !leadsIntake) {
    // Week 1 before groups go out: somebody holding a place whom
    // Publish has not told is answered week 1, once it is ready, and nothing
    // else of the run. Everybody else is refused as before.
    const door = await weekOneDoorFor(db, actor, run.id);
    if (door.open) {
      return NextResponse.json(await beforeGroupsPayload(db, run, actor, door.place, { isReviewer, isTrackLead }, workClosesAt(run, groups)));
    }
    // A place and no group yet, on a course of a per-course term: the course
    // as somebody with a place, and nothing of a group. Everybody else is
    // refused as before.
    const placeDoor = await placeNoGroupDoorFor(db, actor, run.id);
    if (!placeDoor.open) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json(
      // The door opens only on a course of a per-course term, whose weeks never close for work (`workCloseOf`).
      await placeNoGroupPayload(db, run, actor, placeDoor.place, { isReviewer, isTrackLead }, workCloseOf(run, groups, true), new Date()),
    );
  }

  // The caller's OWN group: their placement if they have one, otherwise the
  // single group they facilitate. Facilitating two groups leaves this null
  // deliberately: there is no "current" one to resolve a calendar or a week
  // fork through, so those stay run-level. The CARDS are a separate question,
  // answered by `groupCards` below, which does cover that case.
  //
  // RESOLVED BEFORE THE CALENDAR, and that ordering is now load-bearing: the
  // group is the first half of every resolution below it (V2-3).
  const ownGroup =
    (liveEnrolment?.groupId
      ? (groups.find((g) => g.id === liveEnrolment.groupId) ?? null)
      : null) ?? (facilitates.length === 1 ? facilitates[0] : null);

  // ONE CLOCK for every resolution in this request. Two groups resolved a
  // millisecond apart across a midnight would land in different cohort weeks,
  // and the page would be reporting its own timing rather than their pacing.
  const now = new Date();

  /**
   * Every group that earns a card, in the order they are drawn: the caller's
   * own placement first (so a learner who also facilitates still leads with
   * their own room), then each group they facilitate, deduped by id.
   *
   * Built BEFORE the calendars because it is the list they are resolved over.
   */
  const groupCards: CourseGroupDoc[] = [];
  const seenGroupIds = new Set<string>();
  for (const candidate of [ownGroup, ...facilitates]) {
    if (!candidate || seenGroupIds.has(candidate.id)) continue;
    seenGroupIds.add(candidate.id);
    groupCards.push(candidate);
  }

  /**
   * ONE GROUP'S CALENDAR, THROUGH THE ONE HELPER: resolved ONCE PER GROUP over
   * the card list, plus one run-level resolution for the caller's top-level
   * fields when they hold no group.
   *
   * `resolveGroupCalendars` is that per-group pass, and it is the shared clock
   * in one place rather than a `now` threaded through a closure: every entry in
   * the map was resolved from the same instant, so no card can report the
   * request's timing as pacing. `calendarFor` then READS the map, which is why
   * the caller's own group is resolved once here and not again per card.
   *
   * `resolveGroupCalendar` returns the group's pacing override when it has set
   * one and the run's calendar otherwise, so an unallocated member and a group
   * that has never touched its pacing are byte-identical to the pre-V2-3
   * payload.
   *
   * SERVERS ALWAYS RECOMPUTE, and a half-authored run (created, no start date
   * chosen) is a legitimate state: the helper already returns a null week for
   * an unusable RESOLVED start date, since a group's own start date is just as
   * capable of being half-authored as the run's. The DRAFT suppression is this
   * route's own rule and is applied here so every group gets it identically.
   */
  const groupCalendars = resolveGroupCalendars(run, groupCards, now);
  // The explainers an admin scheduled on the run, for each card's next
  // session (one equality on the run). A read that fails says nothing of
  // one rather than fail the page every member opens.
  const explainers: CourseExplainerDoc[] =
    groupCards.length > 0
      ? await readRunExplainers(db, runId).catch((err: unknown) => {
          console.error("[overview] explainers could not be read", runId, err);
          return [];
        })
      : [];
  const scheduled = run.status !== "draft";
  const asScheduled = (resolved: GroupCalendar): GroupCalendar =>
    scheduled ? resolved : { ...resolved, currentWeek: null };
  // The run canonical, for a caller with no group of their own. Resolved once,
  // on the same clock, and never re-derived per card.
  const runCalendar = asScheduled(resolveGroupCalendar(run, null, now));
  const calendarFor = (group: CourseGroupDoc | null): GroupCalendar => {
    if (!group) return runCalendar;
    const resolved = groupCalendars.get(group.id);
    // Every group `calendarFor` is called with is a card, so the map answers.
    return resolved ? asScheduled(resolved) : asScheduled(resolveGroupCalendar(run, group, now));
  };

  const own = calendarFor(ownGroup);
  const calendar = own.calendar;
  const currentWeek = own.currentWeek;

  // Per group, not once: an admin sees every link, a member sees their own
  // room's, and a facilitator sees the link for each room they hold. Who
  // that is lives in one place (`seesSessionLink`), which is where somebody
  // visiting a group for one week is to be added.
  const canSeeMeetingUrlFor = (group: CourseGroupDoc): boolean =>
    seesSessionLink({ viewer: actor, isAdmin, seat: liveEnrolment ?? null, group, sessionKey: null });

  // The union across every card, deduped, so two groups sharing a facilitator
  // cost one user read rather than two.
  const facilitatorUids = [
    ...new Set(groupCards.flatMap((group) => group.facilitatorUids)),
  ];
  // One round trip for both: the facilitator names and the caller's own week
  // index, canonical with their group's forks laid over it by doc id. The fork
  // read is scoped to the ONE group this caller belongs to (never the run's
  // groups), so a member learns nothing about how anybody else's room has been
  // personalised.
  //
  // `resolveWeekDocs` is THE overlay — the same one every other week reader
  // resolves through — rather than a second merge written out here. A forked
  // week REPLACES its canonical row (same id, same number, the group's own
  // title and published flag), which is what makes the rail agree with the
  // page each row links to.
  /**
   * The caller's own registers, when they are a LEARNER placed in a group.
   *
   * A facilitator's own attendance is not a thing (they run the room), and an
   * admin reading over the cohort's shoulder has no row of their own either,
   * so both resolve to no reads at all rather than to an empty list built out
   * of documents nobody needed.
   *
   * ADDRESSED, never queried: the ids are `attendanceDocId`, which is
   * construct-only by contract, and the only registers spelled here are the
   * caller's own weeks' (their group's, or, for a week their place records
   * them in another group, that group's register for that week alone). Bounded by the
   * taught sessions and capped again below, so a corrupt plan cannot turn one
   * page load into a hundred reads.
   */
  /*
   * THEIR OWN PLACEMENT, never merely `ownGroup`. `ownGroup` falls back to the
   * single group the caller FACILITATES, so a learner whose own group has been
   * archived (it is filtered out above) would otherwise have their attendance
   * read out of the registers of a room they teach rather than sit in: real
   * marks, belonging to somebody, under the wrong group's dates. The id has to
   * match the enrolment for these registers to be theirs.
   */
  const ownLearnerGroup =
    liveEnrolment?.role === "learner" &&
    liveEnrolment.groupId &&
    ownGroup?.id === liveEnrolment.groupId
      ? ownGroup
      : null;
  // From the week they JOINED, then capped: a mid-run joiner has no row for
  // the weeks before their placement, and the read is bounded from that week
  // too rather than spending the cap on sessions about to be dropped.
  //
  // EACH WEEK FROM THE GROUP THEY WERE IN THAT WEEK (`sessionsWithGroup`):
  // somebody whose place records a move reads their earlier weeks off their
  // old group's registers and the rest off their group's now, as one record,
  // from the week they joined and capped the same way. A week of a one-week
  // visit is read off the host's register. A week in a group archived since
  // (a group the record or a visit gives that week) is read off its register,
  // which counts only once finished and held (`rawCountsFromArchivedGroup`,
  // below). With no such record and no visit, their own group's sessions, as
  // always.
  const archivedOfRecord = (groupId: string): CourseGroupDoc | null => {
    const doc = groupSnap.docs.find((each) => each.id === groupId);
    const group = doc ? normalizeCourseGroup(doc.id, doc.data() ?? {}) : null;
    return group && group.archived && group.runId === run.id ? group : null;
  };
  const ownSessionsWithGroup: Array<{ groupId: string; session: ResolvedSession }> =
    !ownLearnerGroup || !liveEnrolment
      ? []
      : differsByWeek(liveEnrolment)
        ? ownSessionsAcrossGroups(liveEnrolment, (groupId) => {
            const group = groups.find((each) => each.id === groupId);
            if (!group) {
              const archived = archivedOfRecord(groupId);
              return archived ? resolveSessions(run, archived) : null;
            }
            return resolveSessions(run, group, group.id === ownLearnerGroup.id ? own.calendar : undefined);
          })
        : sessionsFromJoinWeek(
            resolveSessions(run, ownLearnerGroup, own.calendar),
            liveEnrolment?.joinedWeekNumber ?? 1,
          )
            .slice(0, MAX_OWN_ATTENDANCE_SESSIONS)
            .map((session) => ({ groupId: ownLearnerGroup.id, session }));
  const ownSessions = ownSessionsWithGroup.map((each) => each.session);

  // The caller's own rows of the run's answers, for which reflection boxes
  // they have written in and where their written answers stand (a block
  // week's This week counts and draws them). Only for somebody taking part,
  // and only their own: `uid` is the session's.
  // Equalities on (uid, runId), the existing composite.
  const readsOwnAnswers = liveEnrolment?.role === "learner";
  // The course's word rule, read beside everything below. A read that fails answers "unread": the page blocks nothing, and each route decides.
  const wordRuleRead = wordRuleOfRun(db, runId).catch((): PageWordRule => "unread");
  const [userDocs, weekEntries, ownRegisterDocs, programme, ownAnswerSnap, courseSnap, shownCrests] = await Promise.all([
    facilitatorUids.length
      ? db.getAll(...facilitatorUids.map((uid) => db.collection("users").doc(uid)))
      : Promise.resolve([]),
    // Each week from the copy they saw: for somebody moved mid-term, the group
    // their place belonged to that week (`resolveOwnWeekDocs`); otherwise
    // their group's overlay, as always.
    ownLearnerGroup && liveEnrolment && hasGroupsByWeek(liveEnrolment)
      ? resolveOwnWeekDocs(db, runId, liveEnrolment, ownGroup?.id ?? null)
      : resolveWeekDocs(db, runId, ownGroup?.id ?? null),
    ownLearnerGroup && ownSessions.length
      ? db.getAll(
          ...ownSessionsWithGroup.map(({ groupId, session: s }) =>
            db
              .collection("courseAttendance")
              .doc(
                attendanceDocId(
                  runId,
                  groupId,
                  s.weekNumber,
                  s.occurrence,
                ),
              ),
          ),
        )
      : Promise.resolve([]),
    // The programme that names the run, for the pages' words. A form that
    // cannot be read leaves the pages naming the course instead.
    runProgrammeOf(db, runId).catch(() => null),
    readsOwnAnswers
      ? db
          .collection("courseExerciseResponses")
          .where("uid", "==", actor.uid)
          .where("runId", "==", runId)
          .limit(MAX_OWN_ANSWER_ROWS)
          .get()
      : Promise.resolve(null),
    // The run's course, for what This week reads of it (`thisWeekCourseOf`):
    // when work set for the day before a session is due, and its rubric's
    // rows by name. Nothing else of it travels.
    run.courseId ? db.collection("courses").doc(run.courseId).get() : Promise.resolve(null),
    // The crest beside the run's name. A read that fails shows the emblem.
    runCrests(db, [{ id: run.id, courseId: run.courseId }]).catch(() => new Map<string, ShownCrest>()),
  ]);
  const course = thisWeekCourseOf(courseSnap?.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null);
  // The reflection boxes the caller has written in, their written answers,
  // and the feedback on their weeks, for somebody taking part.
  const work = await ownWorkOf(
    db,
    ownAnswerSnap?.docs ?? [],
    actor.uid,
    runId,
    liveEnrolment?.role === "learner" || facilitates.length > 0,
  );
  const nameByUid = new Map<string, string>();
  for (const doc of userDocs) {
    if (doc.exists) nameByUid.set(doc.id, displayNameOf(doc.data() ?? {}));
  }

  // For somebody whose place records a move, whose own copy each listed week
  // is (`resolveOwnWeekDocs` says): the browser reads exactly that document.
  // Absent for everybody else, whose every listed week is their group's.
  const { weeks, forkedWeekIds, forkedWeekGroups } = weekIndexOf(
    weekEntries,
    Boolean(ownLearnerGroup && liveEnrolment && hasGroupsByWeek(liveEnrolment)),
  );
  const blocksByWeekId = new Map(
    weekEntries.flatMap(({ week: w }) => (Array.isArray(w.blocks) ? [[w.id, w.blocks] as const] : [])),
  );
  // The caller's own packs, cases and ready marks across the weeks written as
  // blocks, for somebody taking part: a learner on the run, or a facilitator
  // of one of its live groups, who takes part as themselves. Addressed by the
  // caller's own uid, so nobody else's is read.
  const readsOwnPicks = liveEnrolment?.role === "learner" || facilitates.length > 0;
  const ownPicks = readsOwnPicks
    ? await readOwnPacksAndCases(
        db,
        runId,
        actor.uid,
        [...blocksByWeekId].map(([id, blocks]) => ({ id, blocks })),
      )
    : new Map<string, OwnPicks>();

  // One card a group, each on its own group's clock (`groupCardsFor`).
  const toCard = groupCardsFor({
    run,
    calendarFor,
    now,
    explainers,
    canSeeMeetingUrlFor,
    nameByUid,
    actor,
    ownLearnerGroup,
    liveEnrolment: liveEnrolment ?? null,
  });

  const groupCardPayloads = groupCards.map(toCard);

  // THE CALLER'S OWN ONE-WEEK VISITS, while the session they go to has not
  // ended: the host's session that week (its day, room and link, behind the
  // same gate as any link), the group they stay in and their next session
  // there, who arranged it, and until when they can cancel it (the earlier of
  // the two sessions' starts) with who is told. Absent with none.
  const visits: OverviewVisit[] | undefined =
    ownLearnerGroup && liveEnrolment && hasVisits(liveEnrolment)
      ? await ownVisitsOf(db, { run, groups, place: liveEnrolment, actor, isAdmin, now })
      : undefined;
  const visitReaders: OverviewVisitReaders[] | undefined =
    ownLearnerGroup && liveEnrolment && hasVisits(liveEnrolment) ? await visitReadersOf(db, { groups, place: liveEnrolment }) : undefined;
  // `group` is the first card when there is one, which for every caller who
  // had a card before is the same object they had before. NULL for a
  // multi-group facilitator, because `ownGroup` is. See the wire type.
  const group: OverviewGroup | null =
    (ownGroup ? groupCardPayloads.find((c) => c.id === ownGroup.id) : null) ?? null;

  /*
   * THE CALLER'S WEEKS (`OverviewWeekSchedule`): each taught week of their own
   * calendar, its session as their group holds it, and whether its page is
   * open to them. Resolved through `ownGroup`, the group every top-level
   * field above is resolved through, so the weeks and the head agree.
   *
   * Every published week is open to everybody the run is open to: somebody
   * taking part reads ahead as a facilitator and an admin always have.
   */
  const ownSessionsAll = resolveSessions(run, ownGroup, calendar);
  // Which weeks are open to them, by the one function: for somebody taking part on a course of a per-course
  // term, the run's own weeks marked ready (read again only when they read a group's copies); for everybody
  // else, staff included, each published week, as before.
  // A read of the terms that fails keeps a combined form's rule, and answers any other run as an intake's (only a
  // week marked ready opens); with the forms unread as well, the overview fails as it did before it asked.
  const perCourse = readsAsParticipant && (await runOpensWeeksWhenReady(db, run.id));
  const runWeeksForReady = !perCourse ? [] : weekEntries.some((entry) => entry.source === "group") ? await resolveWeekDocs(db, runId, null) : weekEntries;
  const openWeeks = openToParticipants(perCourse, weeks, runWeeksForReady);
  const scheduleOf = (session: ResolvedSession, of: CourseGroupDoc | null = ownGroup): OverviewWeekSchedule =>
    weekScheduleOf(session, of, openWeeks, now);
  // Somebody whose place records a move is shown, each week, the session they
  // are due at: from the group they were in that week (`sessionsWithGroup`),
  // so never a session of the group they are in now from a week they spent
  // elsewhere. With no record, their group's sessions, as always.
  const weekSchedule =
    ownLearnerGroup && liveEnrolment && differsByWeek(liveEnrolment)
      ? sessionsWithGroup(liveEnrolment, (groupId) => {
          const each = groups.find((candidate) => candidate.id === groupId);
          return each ? resolveSessions(run, each, each.id === ownLearnerGroup.id ? calendar : undefined) : null;
        })
          .filter((each) => each.session.occurrence === 1)
          .map((each) => scheduleOf(each.session, groups.find((candidate) => candidate.id === each.groupId) ?? null))
      : ownSessionsAll.filter((session) => session.occurrence === 1).map((session) => scheduleOf(session));
  /*
   * THE SESSIONS EACH WEEK'S WORK IS DUE BY: the session they are due at that
   * week, from the group they were in that week (`sessionsByWeekGroup`), for
   * somebody whose place records a move; `ownSessionsAll` for everybody else,
   * as always. This week's due dates and whether a pick is still open both
   * go by it, and so does the schedule above.
   */
  const ownDueSessions: readonly ResolvedSession[] =
    ownLearnerGroup && liveEnrolment && differsByWeek(liveEnrolment)
      ? sessionsByWeekGroup(liveEnrolment, (groupId) => {
          const each = groups.find((candidate) => candidate.id === groupId);
          return each ? resolveSessions(run, each, each.id === ownLearnerGroup.id ? calendar : undefined) : null;
        })
      : ownSessionsAll;

  /*
   * THIS WEEK OF EACH WEEK WRITTEN AS BLOCKS (`OverviewThisWeek`): what each
   * task needs, the boxes the caller has written in, where their written
   * answers stand, and the day each is due on the caller's own calendar, a
   * session moved or cancelled through "Change a session" included
   * (`dueMoment`), "the day before" read by the course's own setting.
   * Nothing is dated for somebody with no group: their week has no session
   * to be due by. A row with nothing to do and a row that is only offered
   * (the hands-on route) travel as they are, and count for nothing. Who
   * gives feedback on the caller's own written answer (`answersReadBy`, the
   * rule `writtenReviewRole` holds): their group's facilitators, or, for
   * somebody who facilitates a group of the run, the programme's lead and
   * admins.
   */
  // WHERE EACH OF THE CALLER'S OWN WEEKS WRITTEN AS BLOCKS STANDS, for
  // somebody taking part: their own records alone, by address, the session
  // they are due at (their told placement's group, or the groups they
  // facilitate), and when the programme closes.
  const ownWork = readsOwnPicks
    ? await ownWeekWires(db, {
        runId,
        uid: actor.uid,
        weeks: weeks.filter((entry) => blocksByWeekId.has(entry.id)).map((entry) => ({ id: entry.id, weekNumber: entry.weekNumber })),
        source: sessionSourceFor(run, groups, actor.uid, liveEnrolment?.role === "learner" ? liveEnrolment : null),
        // The run's close for work, by the kind of course it is: none on a course of a per-course term.
        ...(await workCloseFor(db, run, groups)),
        now,
      })
    : new Map<string, WeekWorkWire>();
  // The feedback on their own week: signed as their facilitator by one of their own group's.
  const ownLearnerGroupFacilitators =
    (liveEnrolment?.role === "learner" && liveEnrolment.groupId ? groups.find((g) => g.id === liveEnrolment.groupId) : null)
      ?.facilitatorUids ?? [];
  const wordRule = await wordRuleRead;
  for (const entry of weeks) {
    weekEntryFacts(entry, blocksByWeekId.get(entry.id), {
      wordRule,
      work: ownWork.get(entry.id) ?? null,
      takesPart: readsOwnPicks,
      ownWork: work,
      picks: ownPicks.get(entry.id) ?? NO_PICKS,
      learnerGroupFacilitators: ownLearnerGroupFacilitators,
      hasGroup: ownGroup !== null,
      dueSessions: ownDueSessions,
      thisWeekCourse: course,
      answersReadBy: facilitates.length > 0 ? "lead" : "facilitators",
      now,
    });
  }

  /**
   * THE PROJECTION, keyed by session key rather than by array position.
   * `getAll` does answer in request order, but a register landing under the
   * wrong session would be a silent, plausible-looking lie about which evening
   * somebody missed, and `attendanceDocId` makes the id-to-session map free.
   *
   * `ownAttendanceSessions` reads four fields out of each register and copies
   * nothing: the whole room's marks and the facilitator's private participant
   * notes never enter this payload, and cannot start to when a field is added.
   */
  const ownRegisters = new Map<string, Record<string, unknown>>();
  if (ownLearnerGroup) {
    // One session a week key, each from the group they were in that week, so
    // two groups' registers never land under one key.
    const sessionByDocId = new Map(
      ownSessionsWithGroup.map(({ groupId, session: s }) => [
        attendanceDocId(runId, groupId, s.weekNumber, s.occurrence),
        { key: s.sessionKey, session: s, archived: !groups.some((each) => each.id === groupId) },
      ]),
    );
    for (const snap of ownRegisterDocs) {
      const entry = sessionByDocId.get(snap.id);
      if (!snap.exists || !entry) continue;
      // A week in a group archived since: its register only once finished, of a session held.
      if (entry.archived && !rawCountsFromArchivedGroup(entry.session, snap.data())) continue;
      ownRegisters.set(entry.key, snap.data() ?? {});
    }
  }

  const rollup = liveEnrolment?.attendance ?? null;
  const ownAttendance: OverviewPayload["ownAttendance"] =
    ownLearnerGroup && rollup
      ? {
          sessions: ownAttendanceSessions(actor.uid, ownSessions, ownRegisters),
          rollup: {
            sessionsHeld: rollup.sessionsHeld,
            attendedInFull: rollup.attendedInFull,
            late: rollup.late,
            leftEarly: rollup.leftEarly,
            absent: rollup.absent,
            excused: rollup.excused,
            online: rollup.online,
            lastPushedSessionKey: rollup.lastPushedSessionKey,
            lastComputedAt: rollup.lastComputedAt
              ? rollup.lastComputedAt.toISOString()
              : null,
          },
        }
      : null;

  // The run's groups are already read, so while the run is going this costs
  // no read at all: the answer is "not over" before anything else is asked.
  const finished =
    isEnrolled && liveEnrolment ? await finishedForMember(db, run, liveEnrolment, new Date(), groups) : false;

  // What's next, for somebody taking part, in their own last week and once
  // their programme is over: the term's
  // form, read only then. A read that fails says nothing.
  const takingPart = isEnrolled && liveEnrolment?.role === "learner";
  const atTheEnd = currentWeek?.phase === "after" || inLastWeek(currentWeek, own.totalWeeks);
  const whatsNext = takingPart && atTheEnd ? await whatsNextFor(db, new Date()).catch(() => null) : null;

  // What a certificate needs, for somebody taking part on a run with a rule,
  // until their programme is over (then they are told whether they
  // finished): one read, of the rule by its address. A read that fails says
  // nothing.
  const certificateRule =
    takingPart && facilitates.length === 0 && currentWeek?.phase !== "after" ? await readFinishRule(db, run.id).catch(() => null) : null;
  const certificateNeeds = certificateNeedsFor({
    rule: certificateRule,
    run,
    group: liveEnrolment?.groupId ? (groups.find((each) => each.id === liveEnrolment.groupId) ?? null) : null,
    enrolment: liveEnrolment,
    facilitates: facilitates.length > 0,
    incubator: programme?.kind === "incubator",
    // Their group's registers, already read: one that says its session was
    // not held (the old switch) counts for nothing, as the record counts it.
    registers: ownRegisters,
    // Each week's group, for a place that records a move.
    liveGroups: groups,
    archivedGroups: liveEnrolment && differsByWeek(liveEnrolment) ? groupsOfWeeks(liveEnrolment).map(archivedOfRecord).filter((group) => group !== null) : [],
  });

  // Who a person taking part asks to switch a pack or swap a case: their own group's other facilitators.
  const askToSwap = readsOwnPicks && ownGroup
      ? ownGroup.facilitatorUids
          .filter((uid) => uid !== actor.uid)
          .map((uid) => (nameByUid.get(uid) ?? "").trim().split(/\s+/)[0] ?? "")
          .filter(Boolean)
      : [];
  const payload: OverviewPayload = {
    run: {
      id: run.id,
      courseId: run.courseId,
      courseTitle: run.courseTitle,
      label: run.label,
      academicYear: run.academicYear,
      status: run.status,
      // THE RESOLVED calendar, not the run document's own — see the module
      // header. Identical to the run's for every caller without a group that
      // has overridden its pacing.
      startDate: calendar.startDate,
      weekPlan: calendar.weekPlan,
      totalWeeks: own.totalWeeks,
      // "Week N of M" counts the run's own plan, never the caller's group's.
      planWeekCount: runTaughtWeeks(run),
    },
    calendarSource: calendar.source,
    currentWeek,
    // Somebody taking part on a course of a per-course term is handed nothing of a week shut to them.
    weeks: perCourse ? shutWeeksEmptied(weeks, openWeeks) : weeks,
    weekSchedule,
    askToSwap,
    // A case that follows the pick of somebody who facilitates a live group of the run is named to nobody.
    askToSwapPicked: ownGroup && facilitatesOnRun(actor.uid, groups) ? [] : askToSwap,
    programme: programme
      ? { name: programme.shortName, kind: programme.kind, leadFirstName: programme.leadFirstName }
      : null,
    leadFirstName: await runLeadFirstName(db, run.id, programme),
    wordRule,
    shownCrest: shownCrests.get(run.id) ?? null,
    forkedWeekIds,
    ...(forkedWeekGroups ? { forkedWeekGroups } : {}),
    ...(visits && visits.length > 0 ? { visits } : {}),
    ...(visitReaders && visitReaders.length > 0 ? { visitReaders } : {}),
    enrolment: enrolment
      ? {
          status: enrolment.status,
          role: enrolment.role,
          groupId: enrolment.groupId,
          joinedWeekNumber: enrolment.joinedWeekNumber,
        }
      : null,
    group,
    groups: groupCardPayloads,
    ownAttendance,
    finished,
    access: {
      isAdmin,
      isEnrolled,
      isFacilitator,
      isReviewer,
      isTrackLead,
    },
    beforeGroups: null,
    whatsNext,
    certificateNeeds,
  };

  return NextResponse.json(payload);
}

// ---------------------------------------------------------------------------
// The payload's pieces, each pure: the route puts them together for the caller,
// and "See it as" (`src/lib/courses/seeItAs/`) for a reader who is nobody.
// ---------------------------------------------------------------------------

/**
 * THE WEEK INDEX, from the weeks as resolved for the caller (`resolveWeekDocs`,
 * or `resolveOwnWeekDocs` for somebody moved mid-term): one row a week, in
 * week order, with nothing of anybody's yet (This week, the picks, the work
 * and the feedback are laid on by `weekEntryFacts`); the ids of the weeks read
 * from a group's copy, in the order they were resolved; and, when `withCopies`,
 * the group whose copy each is.
 */
export function weekIndexOf(
  entries: ReadonlyArray<ResolvedWeekEntry & { copyGroupId?: string | null }>,
  withCopies: boolean,
): { weeks: OverviewPayload["weeks"]; forkedWeekIds: string[]; forkedWeekGroups: Record<string, string> | undefined } {
  const forkedWeekIds: string[] = [];
  const forkedWeekGroups: Record<string, string> | undefined = withCopies ? {} : undefined;
  const weeks: OverviewPayload["weeks"] = entries
    .map((entry) => {
      const { source, week: w } = entry;
      if (source === "group") forkedWeekIds.push(w.id);
      if (forkedWeekGroups && source === "group" && entry.copyGroupId) {
        forkedWeekGroups[w.id] = entry.copyGroupId;
      }
      return {
        id: w.id,
        weekNumber: w.weekNumber,
        title: w.title,
        published: w.published,
        estimatedMinutes: w.estimatedMinutes,
        forked: source === "group",
        // A week written as blocks counts by This week's tasks (`thisWeek`, set
        // below once the caller's sessions are known), never by these.
        countableIds: Array.isArray(w.blocks)
          ? []
          : [...w.materials.filter((m) => !m.optional).map((m) => m.id), ...w.checklist.map((c) => c.id)],
        thisWeek: null as OverviewThisWeek | null,
        picks: null as OverviewPicks | null,
        work: null as WeekWorkWire | null,
        feedback: null as OwnFeedbackCard[] | null,
      };
    })
    .sort((a, b) => a.weekNumber - b.weekNumber || a.id.localeCompare(b.id));
  return { weeks, forkedWeekIds, forkedWeekGroups };
}

/**
 * ONE WEEK OF THE INDEX, laid on for the caller: where their week stands
 * (`work`), and for somebody taking part the feedback on it and their picks
 * (open until their group's session for the week starts), when the slips go
 * out, and This week with what they have done and the day each row is due on
 * their own sessions (`dueSessions`; nothing is dated with no group).
 */
export function weekEntryFacts(
  entry: OverviewPayload["weeks"][number],
  blocks: WeekBlock[] | undefined,
  ctx: {
    /** The course's word rule: on an intake's course, a section's drawn time leaves out a range its answer says (`rangeSaidOnce`). */
    wordRule: PageWordRule;
    /** Where the caller's own week stands, or null. */
    work: WeekWorkWire | null;
    /** The caller takes part: a learner on the run, or a facilitator of one of its live groups. */
    takesPart: boolean;
    ownWork: OwnWork;
    /** The caller's own packs, cases and ready marks in this week. */
    picks: OwnPicks;
    /** Their own group's facilitators, who sign feedback given before pieces as their facilitator. */
    learnerGroupFacilitators: readonly string[];
    /** The caller has a group of their own to be due at. */
    hasGroup: boolean;
    dueSessions: readonly ResolvedSession[];
    thisWeekCourse: ThisWeekCourse;
    answersReadBy: OverviewThisWeek["answersReadBy"];
    now: Date;
  },
): void {
  const { now } = ctx;
  entry.work = ctx.work;
  if (blocks && ctx.takesPart) {
    entry.feedback = ownFeedbackCards(ctx.ownWork, entry.id, blocks, ctx.learnerGroupFacilitators);
    // A pick stays open until the caller's group's session for the week
    // starts (the week's own, or the next one when it is cancelled).
    const startsAt = ctx.hasGroup ? dueMoment(ctx.dueSessions, entry.weekNumber, "before") : null;
    entry.picks = { ...ctx.picks, open: !startsAt || now.getTime() < startsAt.at.getTime() };
  }
  // What of the caller's own week waits on their facilitator's slip, and when the slips go out: only for somebody taking part.
  const weekPicks = ctx.picks;
  const given = blocks && ctx.takesPart ? givenOutOf(blocks) : NOTHING_GIVEN_OUT;
  const waiting = waitingParts(given, { packOf: (id) => weekPicks.packs[id] ?? null, caseOf: (id) => weekPicks.cases[id] ?? null });
  if (given.packs.length + given.cases.length > 0) entry.handOut = handOutOf(ctx.hasGroup ? ctx.dueSessions : [], entry.weekNumber, now);
  if (!blocks) return;
  entry.thisWeek = thisWeekPayload(
    rangeSaidOnce(blocks, ctx.wordRule),
    entry.id,
    ctx.thisWeekCourse,
    ctx.ownWork,
    ctx.picks,
    ctx.answersReadBy,
    (when) => (ctx.hasGroup ? dueMoment(ctx.dueSessions, entry.weekNumber, when, ctx.thisWeekCourse.dayBeforeTime) : null),
    waiting,
  );
}

/**
 * ONE TAUGHT WEEK'S SESSION AS `of` HOLDS IT (`OverviewWeekSchedule`): its
 * day, time and room with "Change a session" applied, how it meets, whether
 * it is cancelled or over, and whether its page is open to the caller
 * (`openWeeks`, from `openToParticipants`). Nothing is dated, and no room
 * said, with no group.
 */
export function weekScheduleOf(
  session: ResolvedSession,
  of: CourseGroupDoc | null,
  openWeeks: ReadonlySet<number>,
  now: Date,
): OverviewWeekSchedule {
  const ownModes = of ? sessionModesOf(of) : {};
  const usualRoom = of?.session.location.trim() ?? "";
  const { endsAt } = sessionInstants(session);
  const open = openWeeks.has(session.weekNumber);
  const dated = of !== null && session.dateKey !== "";
  const room = of ? session.session.location.trim() : "";
  return {
    weekNumber: session.weekNumber,
    slotStartKey: session.slotStartKey,
    dateKey: dated ? session.dateKey : "",
    startTimeLocal: dated ? session.session.startTimeLocal : "",
    durationMinutes: dated ? session.session.durationMinutes : 0,
    location: room,
    roomChanged: room !== "" && room !== usualRoom,
    sessionMode: ownModes[session.weekId] ?? null,
    cancelled: session.cancelled,
    over: dated && endsAt !== null && endsAt.getTime() < now.getTime(),
    open,
  };
}

/**
 * THE WEEKS OPEN TO THE CALLER, by number, by the one function (`weekOpensTo`,
 * `src/lib/courses/weekOpens.ts`): with `perCourse` (somebody taking part on a
 * course of a per-course term), each week of the RUN's own (`runWeeks`) marked
 * ready, whatever a group's copy says; otherwise each week as the caller reads
 * it (`weeks`) that is published, exactly as before (staff, who open every
 * week, are told which weeks are published, as before).
 */
export function openToParticipants(
  perCourse: boolean,
  weeks: ReadonlyArray<{ weekNumber: number; published: boolean }>,
  runWeeks: ReadonlyArray<{ week: { weekNumber: number; published: boolean; ready?: boolean } }>,
): Set<number> {
  if (!perCourse) return new Set(weeks.filter((w) => weekOpensTo(w, "participant", false)).map((w) => w.weekNumber));
  return new Set(runWeeks.filter(({ week }) => weekOpensTo(week, "participant", true)).map(({ week }) => week.weekNumber));
}

/**
 * A WEEK SHUT TO SOMEBODY TAKING PART CARRIES NOTHING OF ITS CONTENT: each
 * week of the index not open to them (`open`) keeps its number, its title
 * (the list of weeks has always named a week that is not open yet) and
 * whether it is published, and nothing else: no row of This week, no section
 * title, no time, no count, no picks, no work, no feedback. Handed only to
 * somebody taking part on a course of a per-course term; staff read every
 * week.
 */
export function shutWeeksEmptied(weeks: OverviewPayload["weeks"], open: ReadonlySet<number>): OverviewPayload["weeks"] {
  return weeks.map((entry) =>
    open.has(entry.weekNumber)
      ? entry
      : {
          id: entry.id,
          weekNumber: entry.weekNumber,
          title: entry.title,
          published: entry.published,
          estimatedMinutes: null,
          forked: entry.forked,
          countableIds: [],
          thisWeek: null,
          picks: null,
          work: null,
          feedback: null,
        },
  );
}

/**
 * ONE GROUP'S CARD, ON ITS OWN GROUP'S CLOCK (`OverviewGroup`): the cards of a
 * request, each drawn by the function this returns, for the caller `ctx`
 * describes. `calendarFor` is each group's own calendar, resolved on the
 * request's one clock; `canSeeMeetingUrlFor` the one gate on a group's
 * joining link; `nameByUid` its facilitators' names, read for the request;
 * `actor` the one facilitator left out of their own card; `ownLearnerGroup`
 * and `liveEnrolment` the caller's own place, for a card of their own group
 * when the place records a move.
 */
export function groupCardsFor(ctx: {
  run: CourseRunDoc;
  calendarFor: (group: CourseGroupDoc | null) => GroupCalendar;
  now: Date;
  explainers: readonly CourseExplainerDoc[];
  canSeeMeetingUrlFor: (group: CourseGroupDoc) => boolean;
  nameByUid: ReadonlyMap<string, string>;
  actor: { uid: string };
  ownLearnerGroup: CourseGroupDoc | null;
  liveEnrolment: CourseEnrolmentDoc | null;
}): (source: CourseGroupDoc) => OverviewGroup {
  const { run, calendarFor, now, explainers, canSeeMeetingUrlFor, nameByUid, actor, ownLearnerGroup, liveEnrolment } = ctx;
  const toCard = (source: CourseGroupDoc): OverviewGroup => {
    const groupCalendar = calendarFor(source);
    // The group's own sessions, resolved off the calendar just resolved rather
    // than off a second one: `resolveSessions` would otherwise re-derive it,
    // and a second derivation is a second chance to disagree.
    const resolved = resolveSessions(run, source, groupCalendar.calendar);
    // The caller's own group's card, for somebody whose place records a move:
    // only the sessions of the weeks they are in it, so its next session is
    // one they are due at (moved in from week 3, never its week 2), and the
    // tickets beside it are offered for that one. With no record, every
    // session, as always.
    // A week of a one-week visit is the host's session, never their own
    // group's: their own group's card skips it, as it skips a week spent in
    // another group before a move.
    const movedHere = Boolean(
      ownLearnerGroup && liveEnrolment && source.id === ownLearnerGroup.id && differsByWeek(liveEnrolment),
    );
    const theirs =
      movedHere && liveEnrolment ? resolved.filter((each) => inGroupForWeek(liveEnrolment, source.id, each.weekNumber)) : resolved;
    const range = sessionRange(theirs, now);
    // The slot (when, where) and its link, of one week: the group's current
    // week, as always; for that same card of somebody whose place records a
    // move, the week of the next session they are due at in the group, so
    // between a move and the week it starts the card never carries the new
    // group's earlier week, a session they do not go to. The link stays
    // behind the one gate below.
    const slotWeekId = movedHere && range.next ? range.next.weekId : currentWeekId(groupCalendar.currentWeek);
    const session = sessionForWeek(source, slotWeekId);
    // What "Change a session" did, told to the people this card is for: the
    // next session's own weeks, room and link, and any evening that is off.
    const changes = cardChangeFacts(resolved, source, range.next, londonDateKey(now));
    return {
      id: source.id,
      name: source.name,
      calendar: {
        source: groupCalendar.calendar.source,
        startDate: groupCalendar.calendar.startDate,
        totalWeeks: groupCalendar.totalWeeks,
        currentWeek: groupCalendar.currentWeek,
        firstSessionDate: range.firstDateKey,
        lastSessionDate: range.lastDateKey,
        nextSession: range.next
          ? {
              weekNumber: range.next.weekNumber,
              occurrence: range.next.occurrence,
              sessionKey: range.next.sessionKey,
              dateKey: range.next.dateKey,
              startTimeLocal: range.next.session.startTimeLocal,
              durationMinutes: range.next.session.durationMinutes,
              weekNumbers: changes.next?.weekNumbers ?? [range.next.weekNumber],
              location: changes.next?.location ?? "",
              campus: range.next.occurrence === 1 ? campusForWeek(source, range.next.weekId) : source.campus,
              // The same gate as the group's own link, below.
              meetingUrl: canSeeMeetingUrlFor(source) ? (changes.next?.meetingUrl ?? null) : null,
              explainer: memberExplainerOn(explainers, source.id, range.next.sessionKey),
              moved: changes.next?.moved ?? null,
            }
          : null,
      },
      sessionLabel: sessionLabel(session),
      weekday: session.weekday,
      startTimeLocal: session.startTimeLocal,
      durationMinutes: session.durationMinutes,
      location: session.location,
      meetingUrl: canSeeMeetingUrlFor(source) ? session.meetingUrl : null,
      sessionModes: sessionModesOf(source),
      facilitatorNames: source.facilitatorUids
        .filter((uid) => uid !== actor.uid)
        .map((uid) => nameByUid.get(uid) ?? "NAISI member"),
      usualSlot: {
        weekday: source.session.weekday,
        startTimeLocal: source.session.startTimeLocal,
        durationMinutes: source.session.durationMinutes,
        location: source.session.location,
      },
      campus: source.campus,
      sessionNotice: changes.notice,
      cancelledSessions: changes.cancelled,
    };
  };

  return toCard;
}

/**
 * A GROUP WITH NOTHING SET: no name, no session, no day, no room and no link,
 * on the run's own calendar. Nobody's group: "See it as" lists it for a
 * facilitator on a course whose groups are not made yet, so their own work is
 * drawn with nothing dated, and names it nowhere.
 */
export function groupWithNoFacts(calendar: GroupCalendar): OverviewGroup {
  return {
    id: "",
    name: "",
    calendar: {
      source: calendar.calendar.source,
      startDate: calendar.calendar.startDate,
      totalWeeks: calendar.totalWeeks,
      currentWeek: calendar.currentWeek,
      firstSessionDate: "",
      lastSessionDate: "",
      nextSession: null,
    },
    sessionLabel: "",
    weekday: 0,
    startTimeLocal: "",
    durationMinutes: 0,
    location: "",
    meetingUrl: null,
    sessionModes: {},
    facilitatorNames: [],
    usualSlot: { weekday: 0, startTimeLocal: "", durationMinutes: 0, location: "" },
    campus: null,
    sessionNotice: null,
    cancelledSessions: [],
  };
}
