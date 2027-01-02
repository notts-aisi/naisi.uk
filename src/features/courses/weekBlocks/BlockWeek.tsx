"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import Chip from "@/components/ui/Chip";
import ProgressBar from "@/components/ui/ProgressBar";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import PageEnter from "@/components/motion/PageEnter";
import type { OverviewPayload, OverviewThisWeekRow } from "@/app/api/courses/runs/[runId]/overview/route";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import { firstName } from "@/app/(app)/dashboard/homeWords";
import {
  BOXES_SAVE_LINE,
  GO_FURTHER_SHORT,
  HANDS_ON_SHORT,
  PRIVATE_NOTE_HINT,
  PRIVATE_NOTE_HINT_FACILITATOR,
  NOT_COUNTED,
  ON_THIS_PAGE,
  SHARED_NOTES_SHORT,
  TASK_DONE,
  TASK_MARK_WORDS,
  THIS_WEEK,
  blockWeekEyebrow,
  doneWords,
  facilitatorReflectionsReadByWords,
  facilitatorTicksSeenByWords,
  inAllWords,
  itemsWords,
  ofWords,
  partWords,
  readOutWords,
  reflectionsReadByWords,
  taskWhenWords,
  ticksSeenByWords,
} from "@/lib/courses/memberPageWords";
import { CANCELLED_CARD, ONLINE_NOTICE_LINK_LINE, dayRangeWords } from "@/lib/courses/sessionChange/words";
import type { WeekSharedNotes } from "@/lib/courses/sharedNotes/views";
import type { AskedWords } from "@/lib/courses/weekEdit/wordsThen";
import type { GuideLinks } from "@/lib/courses/guide/model";
import { addDaysToKey, isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import {
  SOURCE_KIND_LABEL,
  allBlocks,
  partsOf,
  type CasesBlock,
  type ChecklistBlock,
  type ContentNoteBlock,
  type GoFurtherBlock,
  type HandsOnBlock,
  type InTheSessionBlock,
  type OutcomesBlock,
  type PartBlock,
  type PartChild,
  type SourceBlock,
  type TextBlock,
  type ThisWeekBlock,
  type ThisWeekRow,
  type WeekBlock,
} from "@/lib/courses/weekBlocks/model";
import { safeSourceUrl } from "@/lib/courses/weekBlocks/prose";
import { drawnInSections, weekSections, type SectionRow } from "@/lib/courses/weekBlocks/sections";
import { thisWeekRows, weekTaskNeeds } from "@/lib/courses/weekBlocks/thisWeekRows";
import {
  NEXT_SECTION,
  SECTIONS_NAV,
  goToSectionWords,
  lookBackWords,
  rangeSaidOnce,
  sectionCaptionWords,
  sectionClosesWords,
  sectionListBesideWords,
  sectionListLineWords,
  sectionTimeWords,
  shownMinutesWords,
  sectionWords,
  sectionsDoneWords,
} from "@/lib/courses/weekBlocks/sectionWords";
import { wordRuleOf, type PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import { wordsWhereAsked } from "@/lib/courses/writtenAnswers/model";
import { facilitatorTaskReadersWords, taskReadersWords } from "@/lib/courses/handIns/words";
import type { TaskAsk } from "@/lib/courses/askAgain/card";
import { leadNamesOf, leadsAndAdminsWords, type LeadNames } from "@/lib/courses/leadNames";
import {
  boxesFilled,
  isCounted,
  neededAfterSession,
  partNeeds,
  taskDone,
  taskNeeds,
  tasksDone,
  type DoneState,
  type TaskNeeds,
} from "@/lib/courses/weekBlocks/progress";
import { taskWaitsOn, waitingOf, type WaitingPart } from "@/lib/courses/weekWork/waiting";
import { WAITING, waitingForWords, waitingLineWords } from "@/lib/courses/weekWork/waitingWords";
import {
  FILL_IN_DRAFT,
  draftFilledWords,
  facilitatorFillInReadersWords,
  fillInReadersWords,
} from "@/lib/courses/fillInWords";
import type { CourseWeekDoc } from "@/lib/firestore/courses";
import { isRoutesSection, type CourseRoutes } from "@/lib/courses/routes/model";
import type { OwnPair } from "@/lib/courses/pairs/model";
import type { ProgressItemKind } from "@/lib/firestore/courseProgress";
import { findCase, keyingChooseOne } from "@/lib/courses/packsAndCases/model";
import { NOT_GIVEN_YET, NOT_READY_YET, NOT_SAVED, YOUR_CASE_LABEL } from "@/lib/courses/packsAndCases/words";
import { usePageLinks } from "../pageLinks";
import ChooseOneView from "../packsAndCases/ChooseOneView";
import TalkView from "../packsAndCases/TalkView";
import { usePicks, type Picks } from "../packsAndCases/usePicks";
import PacingBanner from "../PacingBanner";
import { setWeekNavDirection } from "../weekNavDirection";
import GroupSharedNotes from "../weekly/GroupSharedNotes";
import TickRows from "../weekly/TickRows";
import type { MaterialTicks } from "../weekly/useMaterialTicks";
import weekly from "../weekly/weekly.module.css";
import Prose, { Runs } from "./Prose";
import ReflectStop from "./ReflectStop";
import SourceCard, { SourceTitle } from "./SourceCard";
import { WeekGuideLinks } from "../guide/GuideLinks";
import WrittenAnswerCard from "./WrittenAnswerCard";
import TaskCard from "./TaskCard";
import LinkBoxCard from "./LinkBoxCard";
import {
  DRAFT,
  DUE_TODAY,
  DUE_TONIGHT,
  SENT,
  draftStateWords,
  sentOnWords,
} from "@/lib/courses/writtenAnswerWords";
import type { OwnFeedbackCard } from "@/lib/courses/feedback/model";
import { FEEDBACK_HEADING, feedbackLinkWords } from "@/lib/courses/feedback/words";
import WeekFeedback, { FEEDBACK_ANCHOR } from "../feedback/WeekFeedback";
import { weekDone, weekWorkStateOf, weekWritingNeeds, type WeekDue, type WeekWorkWire } from "@/lib/courses/weekWork/model";
import { dueOfWire, latestOf, restOfWeekOnceSent, sessionHeldOf } from "@/lib/courses/weekWork/pageFacts";
import { allTickedWords, ownWorkWords, sessionMetWords, untilWhenWords } from "@/lib/courses/weekWork/words";
import WeekStatus from "./WeekStatus";
import { WeekSavesProvider, useWeekSaves } from "./weekSaves";
import { useMemberWrites } from "../memberWrites";
import weekWorkStyles from "./weekWork.module.css";
import FillInCard from "./FillInCard";
import PredictionsCard from "./PredictionsCard";
import type { PredictionsView } from "@/lib/courses/predictions/wire";
import { PREDICTIONS_HEADING } from "@/lib/courses/predictions/words";
import YourPair from "../pairs/YourPair";
import SeeItAsLink from "../seeItAs/SeeItAsLink";
import { OTHER_WEEKS, STAFF_NO_GROUP_LINE, STAFF_NO_PLACE_LINE } from "@/lib/courses/seeItAs/words";
import RoutesList from "./RoutesList";
import styles from "./blockWeek.module.css";
import answerStyles from "./writtenAnswer.module.css";
import fillIn from "./fillIn.module.css";

/**
 * A WEEK WRITTEN AS BLOCKS, AS THE PERSON TAKING PART READS IT
 * (week 1 before groups go out, a week on a phone, and a week at 1440 with
 * "On this page").
 * A week written before blocks never reaches this file: `WeekView` draws it
 * exactly as it always has.
 *
 * In page order: This week (its tasks, each with its time and when it is due
 * for the reader's group, a row with nothing to do, a row that is only
 * offered, "In all" and its note, and "N of M done" for somebody taking
 * part), then the week's blocks as the week holds them: Why this week, After
 * this week you can, a content note, Before the session, each part with its
 * time, its framing, its Done chip, its sources to tick, its reflection stops
 * and its checklist, a section of the guide's own, In the session with what
 * to do before you come, Go further and the hands-on route (both optional,
 * never counted); then the notes the group shares, and the way to the weeks
 * either side. Tables and code in a week's text are drawn inside the
 * column, each scrolling sideways on its own when it is wider than the page.
 *
 * THE WRITTEN ANSWER (`WrittenAnswerCard`): the question, the box, the count
 * against its range, its own Send ("Send my answer", and "Change my answer"
 * after), the day it is due and who reads it. Its part carries "Draft" or
 * "Sent" where another part carries Done, and This week's task for it says
 * where it stands ("Draft · 241 words", "Sent Mon 16 Nov", "Feedback from
 * Rahul"). Never "After its deadline": that is staff's alone.
 *
 * A CHOOSE ONE: its packs, the person's own open and ticked as
 * one, given out by a facilitator or picked here until the session starts
 * (`../packsAndCases/ChooseOneView.tsx`); only that pack counts. A TALK: Your
 * case study (the case given out, "Ready for my talk", every case of the
 * week) or a pitch inside its part (`../packsAndCases/TalkView.tsx`); This
 * week says "Your case: ..." and "Not ready yet" under its task.
 *
 * FILL-IN BOXES (`FillInCard`, week 6's action plan): each numbered heading
 * with its boxes, saving as the person types, "Saved", and who reads them.
 * Their part carries "Draft" where another part carries Done once some boxes
 * hold something and not all, and This week's task for it says "Draft · 6 of
 * 12 filled". A facilitator's own are read by the lead and admins alone, and
 * the line under them says so.
 *
 * ROUTES AND DEADLINES (`RoutesList`): a section that lists routes in tables
 * whose first column is Route (the guide's "Where to go next" in Technical
 * AI Safety's week 6) shows the course's own record of them in its place,
 * once the course has one, each route past its deadline saying so; until
 * then, the guide's tables as written.
 *
 * A SESSION IN PAIRS (`YourPair`): when In the session's "Before you come"
 * says people are paired (Technical AI Safety's hands-on night), the
 * reader's own pair is drawn under the guide's words once their group's
 * facilitators have paired them: who they are paired with, by first name,
 * and whether to bring a laptop. Until then, the guide's words alone.
 *
 * DRAWN BY A LATER PAGE, AND NOTHING HERE YET: a table, which asks nothing
 * of anybody, so no task waits on it. Under the title, "Start here ·
 * Glossary": each linked when the run has its document (`guide`).
 *
 * "DONE" IS WORKED OUT IN ONE PLACE, `src/lib/courses/weekBlocks/progress.ts`,
 * from the reader's own live ticks and their own reflection boxes as they
 * save. When each task is due comes from the overview payload, worked out on
 * the server from the reader's group's own calendar (`due.ts`).
 *
 * THE WEEK STAYS OPEN (`src/lib/courses/weekWork/`), for somebody taking
 * part: under the title, until when the work can change (privacy v17: "The
 * week's page says until when you can change your work"): before their
 * session, the session and that the work stays open after it, then the day
 * the programme closes. A box at the top: "1 of 3 done · Saved as you go";
 * once the session has started, one neutral line that the group met, that
 * they can still finish it and that anything added or changed now shows as
 * late to the people who read their work (`sessionMetWords`); for a
 * facilitator's own work, who reads it and that what they add after their
 * group's session shows those people as late (`ownWorkWords`). Beside each
 * thing they did, when, and once the session has started whether it was
 * before it or how long after ("Ticked Sat 7 Nov: 3 days after your
 * session", "Saved Tue 3 Nov, 8:15pm, before the session."). Nothing closes
 * at the session or at a send: only once the programme has closed is every
 * tick, box, pack and ready mark read only, and the line says so. Where the
 * week stands comes from the overview payload (`work`).
 *
 * WHO TAKES PART on the page: somebody placed in a group, and (Zach, Mon 26
 * Oct) a facilitator of a group of the run, as themselves: each ticks the
 * sources, writes in the boxes and has their own count. A facilitator's own
 * reflections, ticks and private notes are read by the programme's lead and
 * admins, never by their co-facilitators or the group, and the lines under
 * their boxes say so. Admins and the run's other staff read the week with no
 * ticks, boxes or count.
 *
 * BEFORE GROUPS GO OUT, somebody holding a place whom Publish has
 * not told reads week 1 through its door (`payload.beforeGroups`): they take
 * part as somebody placed does (ticks, boxes, their count), with no due day,
 * no group, no rating panel, and "back" to My programmes. Their line
 * ("Week 1 is open now...") is handed in as `leadCards`.
 *
 * `leadCards` draws above This week: week 1's line before groups go out
 * and, later, the before survey's card.
 *
 * SEALED PREDICTIONS (`PredictionsCard`): on the week the course's card is
 * sealed in and the week it opens in, the reader's own card, read on the
 * server and handed in (`predictions`). No line of a week's Markdown places
 * it, so the guides paste as written: it goes after In the session when the
 * week has one, otherwise before Go further and the hands-on route, otherwise
 * at the end of the week.
 */

type Props = {
  runId: string;
  weekNumber: number;
  uid: string;
  week: CourseWeekDoc & { blocks: WeekBlock[] };
  /** The reader's group's own copy of the week. */
  forked: boolean;
  payload: OverviewPayload;
  ticks: MaterialTicks;
  /** Ticks or unticks one item; the caller puts a refused tick back and says so. */
  onTick: (kind: ProgressItemKind, itemId: string, next: boolean) => void;
  /** The reader's own stored rows for this week (their reflections among them), by item id. */
  ownRows: {
    byId: ReadonlyMap<string, ExerciseResponseWire>;
    loaded: boolean;
    loading: boolean;
    reload: () => void;
    apply: (row: ExerciseResponseWire) => void;
    /** The words a question had when the reader first answered it, by item id, only where reworded since. */
    askedThen?: Readonly<Record<string, AskedWords>>;
  };
  sharedNotes: WeekSharedNotes;
  /**
   * Every lead's first name, the lead first (an intake's co-leads after the
   * lead), or one lead's, for who reads a reflection, a box, an answer and a
   * task; null or empty when nobody leads the run who stands. Every line that
   * says who reads names each of them (`leadNames.ts`).
   */
  leadFirstName: LeadNames;
  /** Cards drawn above This week by later pieces (week 1's line before groups go out, a survey waiting). */
  leadCards?: ReactNode;
  /** A card drawn above one piece of a part, by the piece's block id (a piece asked for again, once its new version is read). */
  pieceCards?: ReadonlyMap<string, ReactNode>;
  /**
   * The pieces drawn read only although the week takes work, by block id: a
   * piece asked for again whose new version has been read, which its routes
   * refuse to change. Its card above it already says there is nothing more
   * to do, so nothing new is said here.
   */
  readOnlyPieces?: ReadonlySet<string>;
  /** A task's latest ask for it again, by its block id, from the person's own reader of their asks (`askedAgainCardsFor`): what its card offers Finish again by. */
  taskAsks?: ReadonlyMap<string, TaskAsk>;
  /** The programme's Start here and Glossary, linked under the title when the run has them. */
  guide?: GuideLinks | null;
  /**
   * The run's course's routes and deadlines, read on the server, or null for
   * a course with none: a section that lists routes shows them in place of
   * the guide's tables.
   */
  routes?: CourseRoutes | null;
  /**
   * The reader's own sealed predictions card on this week, read on the
   * server, or null on a week that holds none for them.
   */
  predictions?: PredictionsView | null;
  /**
   * The reader's own pairs for this week's session in pairs, read on the
   * server for them alone (`readOwnPairs`); none until their group's
   * facilitators pair them, and on every other week.
   */
  pairs?: readonly OwnPair[];
  /**
   * The person's next session, drawn on the right of a week in sections on a
   * laptop: the member's page hands Home's own card (`WeekSessionCard`); the
   * Weeks tab's preview hands none.
   */
  sessionCard?: ReactNode;
  /** "See it as" this week, for an admin or the run's lead on their own view; null for everybody else. */
  seeItAsHref?: string | null;
};

const NO_PAIRS: readonly OwnPair[] = [];

const FORKED_HINT =
  "Your facilitator has made this week their own: you’re reading your group’s version, which may differ from the other groups on this run.";

export default function BlockWeek({
  runId,
  weekNumber,
  uid,
  week,
  forked,
  payload,
  ticks,
  onTick,
  ownRows,
  sharedNotes,
  leadFirstName,
  leadCards = null,
  pieceCards,
  readOnlyPieces,
  taskAsks,
  guide = null,
  routes = null,
  predictions = null,
  pairs = NO_PAIRS,
  sessionCard = null,
  seeItAsHref = null,
}: Props) {
  const todayKey = londonDateKey(new Date());
  // The course's word rule, from the payload: on an intake's course a range its answer carries is said on the
  // answer, so a section's drawn time leaves it out (`rangeSaidOnce`); nothing stored changes.
  const wordRule = wordRuleOf(payload.wordRule);
  const blocks = useMemo(() => rangeSaidOnce(week.blocks, wordRule), [week.blocks, wordRule]);
  // Every box's waiting save, written before anything on the page sends.
  const saves = useWeekSaves();
  // Whether what is written here is kept: not in "See it as", where nothing says it saves.
  const { keeps } = useMemberWrites();
  // Where the page's own links go: the member's own pages, or the same pages in "See it as".
  const links = usePageLinks();
  const homeHref = links.home(runId, Boolean(payload.beforeGroups));

  // Who is reading. Somebody placed in a group takes part: an active
  // enrolment writes, a finished one reads what it wrote. A facilitator of a
  // group of the run takes part as themselves. Anybody else reads.
  const learner = payload.enrolment?.role === "learner" ? payload.enrolment : null;
  const placementGroupId = learner?.groupId ?? null;
  const asFacilitator =
    learner === null && payload.access.isFacilitator && payload.groups.some((group) => group.id !== placementGroupId);
  // Somebody holding a place whom Publish has not told yet takes part
  // in week 1 without a group: their ticks and boxes go through week 1's
  // door, and there is no group, session or rating to draw for them. So does
  // somebody with a place and no group yet on a course of a per-course term,
  // in every week open to them, through their own door (`placeNoGroup`).
  const beforeGroups = Boolean(payload.beforeGroups) || Boolean(payload.placeNoGroup);
  const participant = learner !== null || asFacilitator || beforeGroups;
  const overviewWeek = payload.weeks.find((entry) => entry.weekNumber === weekNumber) ?? null;
  // Where the reader's own week stands: open until the programme closes, then read only.
  const work: WeekWorkWire | null = participant ? (overviewWeek?.work ?? null) : null;
  const closed = work?.closed === true;
  // The session they are due at this week, which late is told against.
  const due: WeekDue = dueOfWire(work);
  const now = new Date();
  // Their place is active (or they take part as a facilitator, or before groups go out).
  const mayWrite = learner ? learner.status === "active" : asFacilitator || beforeGroups;
  const canWrite = mayWrite && !closed;
  // The person's own packs, cases and ready marks, as handed in and as changed here.
  const picks = usePicks(runId, week.id, participant ? (overviewWeek?.picks ?? null) : null, NOT_SAVED);

  const state: DoneState = {
    isTicked: ticks.isDone,
    // A reflection box by its prompt's id, a fill-in box by its own: both are the reader's own rows.
    isWritten: (boxId) => Boolean(ownRows.byId.get(boxId)?.text?.trim()),
    // Sent once its first-sent time is stored: editing it after, or a reviewer opening it, changes nothing.
    isSent: (answerId) => Boolean(ownRows.byId.get(answerId)?.written?.firstSentAt),
    // A task once finished, a link box while it holds a link: the reader's own rows, by the block's id.
    isHandedIn: (blockId) => {
      const row = ownRows.byId.get(blockId);
      if (row?.kind === "task") return Boolean(row.finishedAt);
      if (row?.kind === "linkBox") return Boolean(row.linkUrl?.trim());
      return false;
    },
    packOf: (chooseOneId) => (participant ? picks.packOf(chooseOneId) : null),
    isReady: (talkId) => participant && picks.isReady(talkId),
    caseOf: (talkId) => (participant ? picks.caseOf(talkId) : null),
  };
  // What of the reader's own week waits on their facilitator's slip (`waitingOf`): never for somebody only reading.
  const waiting = participant ? waitingOf(blocks, state) : [];
  // When the week's slips go out, from the one rule the draw asks, for "Given out at the end of session 2.".
  const handOut = participant ? (overviewWeek?.handOut ?? null) : null;
  const handOutSession = handOut === null || handOut.kind === "undated" ? undefined : handOut.kind === "session" ? handOut.weekNumber : null;
  // The line under the first part that waits, in the design's words, or none where it has none.
  const firstWaiting = waiting[0] ?? null;
  // Named as the card beside it names whoever to ask: a case that follows a pathway the person picked
  // by `askToSwapPicked` (nobody when they facilitate their own group), everything else by `askToSwap`.
  const firstWaitingTalk =
    firstWaiting?.kind === "case" ? (allBlocks(blocks).find((each): each is CasesBlock => each.type === "cases" && each.id === firstWaiting.id) ?? null) : null;
  const followsPick = firstWaitingTalk !== null && keyingChooseOne(blocks, firstWaitingTalk)?.givenBy === "fellow";
  const waitingLine = waitingLineWords(handOut, (followsPick ? payload.askToSwapPicked : payload.askToSwap) ?? []);
  const waitingLineOf = (blockId: string): string | null => (firstWaiting?.id === blockId ? waitingLine : null);
  // A later part waiting says nothing more when the first one carries the line.
  const waitingSaidAbove = (blockId: string): boolean =>
    waitingLine !== null && firstWaiting !== null && firstWaiting.id !== blockId && waiting.some((part) => part.id === blockId);

  // The week's seven days and its session, in the reader's own calendar.
  const schedule = payload.weekSchedule.find((entry) => entry.weekNumber === weekNumber) ?? null;
  const slotStartKey = schedule?.slotStartKey ?? "";
  const range = slotStartKey && isValidDateKey(slotStartKey) ? dayRangeWords(slotStartKey, addDaysToKey(slotStartKey, 6)) : "";
  // Before groups go out there is no calendar yet, and the week is week 1: the first.
  const first = payload.beforeGroups ? weekNumber === 1 : payload.weekSchedule[0]?.weekNumber === weekNumber;
  const cancelled = schedule?.cancelled === true ? (payload.group?.cancelledSessions.find((entry) => entry.weekNumber === weekNumber) ?? null) : null;
  const online = payload.group?.sessionModes[week.id] === "virtual";

  // The way to the weeks either side, on the reader's own calendar.
  const taught = payload.weekSchedule;
  const at = taught.findIndex((entry) => entry.weekNumber === weekNumber);
  const prev = at > 0 ? taught[at - 1] : null;
  const next = at >= 0 && at < taught.length - 1 ? taught[at + 1] : null;
  // "Other weeks", on the right of a week in sections: the week before and the week after, with its title from the
  // page's own read. For somebody taking part, each only when that read says it is open to them. For a reader who
  // takes no part (staff, who open every week there is), each that exists, marked when it is not published.
  const otherWeeks = [prev, next].flatMap((entry) => {
    const row = entry ? (payload.weeks.find((each) => each.weekNumber === entry.weekNumber) ?? null) : null;
    if (!entry || (participant ? !entry.open : row === null)) return [];
    return [{ weekNumber: entry.weekNumber, title: row?.title ?? "", unpublished: !participant && row !== null && !row.published }];
  });
  // Somebody reading the week who does not take part in it is told, in one line, what the page leaves out for them:
  // a facilitator of the run whose group is not made yet (an admin among them), or anybody else (an admin, a
  // course's lead) with no place.
  const staffLine = participant ? null : payload.access.isFacilitator ? STAFF_NO_GROUP_LINE : STAFF_NO_PLACE_LINE;

  // Names from records, for who reads what: the group's facilitators, and in
  // a week of a one-week visit the host's facilitators the reading rule lets
  // read that week (the server's `visitReaders`), in the same sentences.
  // Where one of the host's readers shares a first name with one of their own
  // group's facilitators, both are named in full, so neither is dropped.
  const visitWeekReaders = payload.visitReaders?.find((entry) => entry.weekNumber === weekNumber) ?? null;
  const hostReaderFirsts = visitWeekReaders?.firstNames ?? [];
  const groupFacilitatorNames = (payload.group?.facilitatorNames ?? []).map((name) => {
    const first = firstName(name) || name;
    return hostReaderFirsts.includes(first) ? name : first;
  });
  const hostReaderNames = visitWeekReaders?.names ?? [];
  const facilitatorNames = [...groupFacilitatorNames, ...hostReaderNames];

  // Who reads the written answer and gives feedback on it: the
  // group's facilitators, or the lead and admins for a facilitator's own.
  const answerReaders: AnswerReaders =
    overviewWeek?.thisWeek?.answersReadBy === "lead"
      ? { kind: "lead", leadName: leadFirstName }
      : { kind: "facilitators", names: groupFacilitatorNames, ...(hostReaderNames.length > 0 ? { alsoRead: hostReaderNames } : {}) };
  // Whose work this is, for the lines under the boxes and the ticks: a
  // facilitator's own work is read by the programme's lead and admins and
  // never by a co-facilitator (`readsFacilitatorsOwnWork`), and nobody
  // running the session reads it out. That is a facilitator with no place
  // (`asFacilitator`), and a facilitator who holds a place, who takes part
  // through their learner's row in the group they facilitate: the overview
  // says the caller facilitates a group of the run (`answersReadBy`).
  const ownWorkIsTheLeads = asFacilitator || overviewWeek?.thisWeek?.answersReadBy === "lead";
  const answerDue = new Map((overviewWeek?.thisWeek?.answers ?? []).map((answer) => [answer.id, answer.due]));
  // The feedback on the reader's own week (the overview's, theirs alone), and the first on each written answer.
  const feedbackCards: OwnFeedbackCard[] = participant ? (overviewWeek?.feedback ?? []) : [];
  const firstFeedbackOn = (answerId: string): OwnFeedbackCard | null => feedbackCards.find((card) => card.itemId === answerId) ?? null;
  /**
   * This week's line for a task that covers a written answer: "Draft · 241
   * words" with "Due tonight" on its last day, "Sent Mon 16 Nov", then
   * "Feedback from Rahul", leading to the week's Feedback. Nothing before
   * anything is written.
   *
   * The draft's count: on an intake's course, the words themselves where the
   * answer asks now, by the course's rule (`wordsWhereAsked`, through the one
   * function), the count the answer's own counter and Send make, so a row
   * saved under an older count says what the page says. On any other course,
   * and on a page that could not read the rule, the stored count, as always.
   */
  const answerTaskLine = (answerIds: readonly string[], dueKey: string | null): ReactNode => {
    if (!participant || answerIds.length === 0) return null;
    const row = ownRows.byId.get(answerIds[0]) ?? null;
    const own = row?.written ?? null;
    if (!row || !own) return null;
    const given = firstFeedbackOn(answerIds[0]);
    if (given) {
      return (
        <p className={styles.taskWhen}>
          <a href={`#${FEEDBACK_ANCHOR}`} className={styles.inlineLink}>
            {feedbackLinkWords(given)}
          </a>
        </p>
      );
    }
    if (own.firstSentAt) return <p className={styles.taskWhen}>{sentOnWords(new Date(own.firstSentAt))}</p>;
    if (own.words === 0) return null;
    const dueToday = dueKey !== null && dueKey === todayKey;
    const block = wordRule === "intake" ? allBlocks(blocks).find((each) => each.type === "writtenAnswer" && each.id === answerIds[0]) : undefined;
    const asked = block?.type === "writtenAnswer" ? block.boxes.map((box) => box.id) : [];
    const words = wordRule === "intake" ? wordsWhereAsked({ text: row.text ?? "", boxes: own.boxes }, asked, "intake") : own.words;
    return (
      <p className={answerStyles.taskState}>
        <span>{draftStateWords(words)}</span>
        {dueToday && (
          <span className={answerStyles.dueChip}>{overviewWeek?.thisWeek?.dayBeforeTime ? DUE_TODAY : DUE_TONIGHT}</span>
        )}
      </p>
    );
  };
  /** Where the reader's own written answer in a part stands, for its chip: "Draft", "Sent", or nothing yet. */
  const answerChipOf = (part: PartBlock): string | null => {
    const answer = part.blocks.find((child) => child.type === "writtenAnswer");
    if (!answer || !participant) return null;
    const own = ownRows.byId.get(answer.id)?.written ?? null;
    if (own?.firstSentAt) return SENT;
    if (own && own.words > 0) return DRAFT;
    return null;
  };
  // Who reads the reader's own fill-in boxes: the group's
  // facilitators with the lead and admins, or for somebody who facilitates a
  // group of the run, a facilitator holding a place included, the lead and
  // admins alone. The server's one reader keeps the same rule.
  const fillInReaders = (title: string) =>
    overviewWeek?.thisWeek?.answersReadBy === "lead"
      ? facilitatorFillInReadersWords(leadFirstName, title)
      : fillInReadersWords(facilitatorNames, leadFirstName, title);
  // Who reads a task's link and answer, and a link box's link: the group's own facilitators, the lead and
  // admins (a facilitator's own, the lead and admins alone). Never a group visited for one week.
  // A lead who is also one of the group's facilitators is named once, as the reflections' line does.
  const leadsBeyondFacilitators = leadNamesOf(leadFirstName).filter((name) => !groupFacilitatorNames.includes(name));
  const handInOpenFor = ownWorkIsTheLeads
    ? [...leadNamesOf(leadFirstName), "the admins"]
    : [...groupFacilitatorNames, ...leadsBeyondFacilitators, "the admins"];
  const handInReaders = ownWorkIsTheLeads
    ? facilitatorTaskReadersWords(leadFirstName)
    : taskReadersWords([...groupFacilitatorNames, ...leadsBeyondFacilitators]);
  // The same, under a piece drawn read only (`readOnlyPieces`): without "You can change it later.".
  const handInReadersFixed = ownWorkIsTheLeads
    ? facilitatorTaskReadersWords(leadFirstName, false)
    : taskReadersWords([...groupFacilitatorNames, ...leadsBeyondFacilitators], false);
  /** "Draft" for a part or a task whose fill-in boxes are started and not done; null otherwise. */
  const draftOf = (needs: TaskNeeds, done: boolean): string | null => {
    if (!participant || done || needs.fillInIds.length === 0) return null;
    return boxesFilled(needs, state.isWritten).filled > 0 ? FILL_IN_DRAFT : null;
  };
  // What This week counts, from the one reader every page, email and staff count asks (`thisWeekRows`): the
  // rows of a This week its author wrote, or on a week in sections each section. Done, the box above the week
  // and the line under Send all read it, so the page and every other reader agree.
  const taskNeedsList = weekTaskNeeds(blocks);
  // Once their group's session that week has happened (`sessionHeldOf`), a talk's ready mark not ticked no
  // longer counts towards done: every count and mark on this page asks what a row needs through the one rule
  // (`neededAfterSession`).
  const sessionHeld = sessionHeldOf(work, now);
  const neededNow = (needs: TaskNeeds): TaskNeeds => neededAfterSession(needs, sessionHeld, state.isReady ?? (() => false));
  const counts = tasksDone(taskNeedsList.map(neededNow), state);

  // THE WEEK IN SECTIONS (a Part, in the store): This week worked out from them, each with its own
  // done mark, the first one not done open on a phone and in the middle on a laptop. A week with a This
  // week of its author's own is drawn as it always was, with every row its author wrote (`drawnInSections`).
  const sectioned = drawnInSections(blocks);
  const sections = weekSections(blocks);
  const sectionCounted = (row: SectionRow): boolean => isCounted(neededNow(row.needs));
  const sectionDone = (row: SectionRow): boolean => participant && sectionCounted(row) && taskDone(neededNow(row.needs), state);
  const nextSection = participant ? (sections.rows.find((row) => sectionCounted(row) && !sectionDone(row)) ?? null) : null;
  const firstSectionId = sections.rows.find((row) => row.number !== null)?.id ?? null;
  const startOpen = nextSection && nextSection.number !== null ? nextSection.id : firstSectionId;
  // Which sections are open, and which one the middle shows, settled once the reader's own work has
  // loaded, so a section never closes under somebody as they finish it.
  const [chosen, setChosen] = useState<{ open: ReadonlySet<string>; selected: string | null } | null>(null);
  if (chosen === null && (!participant || ownRows.loaded)) setChosen({ open: new Set(startOpen ? [startOpen] : []), selected: startOpen });
  const openIds: ReadonlySet<string> = chosen?.open ?? new Set(startOpen ? [startOpen] : []);
  const selectedId = chosen?.selected ?? startOpen;
  const toggleSection = (id: string) => {
    const open = new Set(openIds);
    if (open.has(id)) open.delete(id);
    else open.add(id);
    setChosen({ open, selected: selectedId });
  };
  /** A row of This week pressed: that section open, in the middle on a laptop, and scrolled to. */
  const goToSection = (id: string) => {
    const isSection = sections.rows.some((row) => row.id === id && row.number !== null);
    setChosen({ open: new Set([...openIds, id]), selected: isSection ? id : selectedId });
    // Once the section is drawn open: a closed one is not on the page to scroll to.
    if (typeof window !== "undefined") window.requestAnimationFrame(() => document.getElementById(anchor(id))?.scrollIntoView({ block: "start" }));
  };
  const sectionCounts = {
    done: sections.rows.filter((row) => sectionDone(row)).length,
    of: sections.rows.filter((row) => sectionCounted(row)).length,
  };

  // Done, as everywhere (`weekDone`): every counted tick, and the old Submit or everything written sent.
  const asks = weekWritingNeeds(blocks);
  const weekIsDone = participant && weekDone({ tasks: taskNeedsList, state, submitted: Boolean(work?.submittedAt), asks });
  /** What the rest of the week needs once this answer is sent, for the line under Send. */
  const restOf = (answerId: string) =>
    participant ? restOfWeekOnceSent({ tasks: taskNeedsList, asks, state, submitted: Boolean(work?.submittedAt), answerId }) : null;
  /** When a task that is only ticks was all ticked, for "All ticked by Tue 3 Nov."; null otherwise. */
  const allTickedAt = (needs: TaskNeeds): Date | null => {
    if (needs.promptIds.length + needs.fillInIds.length + needs.answerIds.length + needs.talkIds.length > 0) return null;
    const ids = [...needs.tickIds, ...needs.chooseOneIds.map((id) => (participant ? picks.packOf(id) : null))];
    if (ids.length === 0) return null;
    return latestOf(ids.map((id) => (id && ticks.isDone(id) ? (ticks.byItemId.get(id)?.completedAt ?? null) : null)));
  };
  // The box at the top of the week: a facilitator's own work, or once the session has started, that it met.
  const placementGroupName = learner ? (payload.group?.name ?? null) : null;
  const facilitatedGroups = payload.groups.filter((group) => group.id !== placementGroupId);
  const ownRuns = facilitatedGroups.length === 1 ? facilitatedGroups[0].name : facilitatedGroups.length === 0 ? placementGroupName : null;
  const statusLine = !work
    ? null
    : ownWorkIsTheLeads
      ? ownWorkWords({
          due,
          runs: ownRuns,
          meets: placementGroupName ?? (facilitatedGroups.length === 1 ? facilitatedGroups[0].name : null),
          readers: leadsAndAdminsWords(leadFirstName),
          now,
        })
      : sessionMetWords({ due, weekNumber, groupName: payload.group?.name ?? null, done: weekIsDone, now });

  /** A written answer's labelled boxes, in the week's order, for the version a piece of feedback was about. */
  const answerBoxLabels = (answerId: string): Array<{ id: string; label: string }> => {
    const found = allBlocks(blocks).find((candidate) => candidate.type === "writtenAnswer" && candidate.id === answerId);
    return found?.type === "writtenAnswer" ? found.boxes.map((box) => ({ id: box.id, label: box.label })) : [];
  };

  // The page's first stop and first sources carry who reads and who sees.
  const everything = allBlocks(blocks);
  const firstStopId = everything.find((block) => block.type === "reflection")?.id ?? null;
  const firstSourceId = everything.find((block) => block.type === "source")?.id ?? null;
  const hasBoxes = firstStopId !== null;
  const partNumber = new Map(partsOf(blocks).map((part, index) => [part.id, index + 1]));

  const header = (
    <header className={styles.head}>
      <p className={styles.eyebrow}>
        {blockWeekEyebrow({
          kind: payload.programme?.kind ?? null,
          name: payload.programme?.name || payload.run.courseTitle,
          weekNumber,
          // M is the run's own plan, whoever reads (`runTaughtWeeks`), never a group's.
          totalWeeks: payload.run.planWeekCount,
          range,
        })}
      </p>
      <h1 className={styles.title}>{week.title || `Week ${weekNumber}`}</h1>
      {work && <p className={weekWorkStyles.untilLine}>{untilWhenWords(weekWorkStateOf(work), { room: schedule?.location ?? "", now })}</p>}
      <WeekGuideLinks runId={runId} links={guide} hrefOf={(page) => links.guide(runId, page)} />
      {/* For somebody who takes part; staff who do not have it on the line that says what the page leaves out. */}
      {!staffLine && <SeeItAsLink href={seeItAsHref} />}
      {(forked || !week.published) && (
        <p className={styles.chips}>
          {forked && (
            <Chip tone="neutral" size="sm" title={FORKED_HINT}>
              Customised by your facilitator
            </Chip>
          )}
          {!week.published && (
            // Only staff ever reach an unpublished week (useWeek withholds it).
            <Chip tone="warning" size="sm">
              Unpublished
            </Chip>
          )}
        </p>
      )}
      <WeekWays runId={runId} prev={prev?.weekNumber ?? null} next={next} landmark={false} />
    </header>
  );

  const rail: RailEntry[] = [];
  // The week's Feedback sits under its status, so it heads "On this page" when there is any.
  if (feedbackCards.length > 0) rail.push({ id: FEEDBACK_ANCHOR, label: FEEDBACK_HEADING, count: null, mark: null, indent: false });

  const body: ReactNode[] = [];
  // The reader's own predictions card, once, at its place in the week.
  let predictionsPlaced = predictions === null;
  const placePredictions = () => {
    if (predictionsPlaced || !predictions) return;
    predictionsPlaced = true;
    rail.push({ id: "your-predictions", label: PREDICTIONS_HEADING, count: null, mark: null, indent: false });
    body.push(<PredictionsCard key={`your-predictions-${predictions.stage}-${predictions.weekNumber}`} runId={runId} view={predictions} />);
  };
  for (const block of blocks) {
    if (block.type === "goFurther" || block.type === "handsOn") placePredictions();
    switch (block.type) {
      case "thisWeek":
        // Only a week drawn as it always was has a This week of its own (`drawnInSections`).
        rail.push({ id: anchor(block.id), label: THIS_WEEK, count: participant && counts.of > 0 ? ofWords(counts.done, counts.of) : null, mark: null, indent: false });
        body.push(
          <ThisWeekBox
            key={block.id}
            block={block}
            answerLine={(answerIds, dueKey) => answerTaskLine(answerIds, dueKey)}
            tickedLine={(needs) => {
              const at = allTickedAt(needs);
              return at ? allTickedWords(at, due, now) : null;
            }}
            rows={overviewWeek?.thisWeek?.rows ?? []}
            dayBeforeTime={overviewWeek?.thisWeek?.dayBeforeTime ?? null}
            blocks={blocks}
            learner={participant}
            state={state}
            waiting={waiting}
            draftOf={draftOf}
            neededNow={neededNow}
            counts={counts}
            first={first}
            todayKey={todayKey}
            talkLine={(talkId) => {
              const talk = blocks.find((candidate): candidate is CasesBlock => candidate.type === "cases" && candidate.id === talkId) ??
                partsOf(blocks).flatMap((part) => part.blocks).find((candidate): candidate is CasesBlock => candidate.type === "cases" && candidate.id === talkId);
              if (!talk) return null;
              const found = findCase(talk, picks.caseOf(talk.id));
              return {
                hasCases: talk.groups.some((group) => group.cases.length > 0),
                caseTitle: found ? found.item.title : null,
                ready: picks.isReady(talk.id),
              };
            }}
          />,
        );
        break;
      case "text":
        if (block.heading && block.role !== "plain") rail.push({ id: anchor(block.id), label: block.heading, count: null, mark: null, indent: false });
        body.push(
          <TextSection
            key={block.id}
            block={block}
            replaced={routes && isRoutesSection(block) ? <RoutesList routes={routes} todayKey={todayKey} /> : null}
            extra={
              block.role === "before" ? (
                <>
                  {cancelled && (
                    <p className={styles.sessionNote}>
                      <span className={weekly.plainChip}>{CANCELLED_CARD}</span>
                      {cancelled.reason && <span>{cancelled.reason}</span>}
                    </p>
                  )}
                  {!cancelled && online && <p className={styles.sessionNote}>{ONLINE_NOTICE_LINK_LINE}</p>}
                  {hasBoxes && participant && canWrite && keeps && <p className={styles.quietLine}>{BOXES_SAVE_LINE}</p>}
                </>
              ) : null
            }
          />,
        );
        break;
      case "outcomes":
        body.push(<Outcomes key={block.id} block={block} />);
        break;
      case "contentNote":
        body.push(<ContentNote key={block.id} block={block} />);
        break;
      case "part": {
        const needs = neededNow(partNeeds(block));
        const done = participant && isCounted(needs) && taskDone(needs, state);
        const chip = answerChipOf(block);
        const draft = draftOf(needs, done);
        const number = partNumber.get(block.id) ?? 1;
        const row = sections.rows.find((each) => each.id === block.id) ?? null;
        const previousRow = sections.rows.filter((each) => each.number !== null && each.number === number - 1)[0] ?? null;
        const nextRow = sections.rows.filter((each) => each.number !== null && each.number === number + 1)[0] ?? null;
        rail.push({
          id: anchor(block.id),
          label: block.title,
          count: chip ?? draft,
          mark: participant && isCounted(needs) ? (done ? "done" : "open") : null,
          indent: true,
        });
        const partView = (
          <PartView
            part={block}
            number={number}
            sectioned={sectioned}
            done={done}
            chip={chip}
            draft={draft}
            renderChild={(child, rest) =>
              renderPartChild(child, rest, {
                runId,
                uid,
                weekNumber,
                weekId: week.id,
                learner: participant,
                canWrite,
                mayWrite,
                ticks,
                onTick,
                ownRows,
                firstStopId,
                firstSourceId,
                wordRule,
                readers: ownWorkIsTheLeads
                  ? { access: facilitatorReflectionsReadByWords(leadFirstName), readOut: null }
                  : {
                      access: reflectionsReadByWords(facilitatorNames, leadFirstName),
                      readOut: readOutWords(groupFacilitatorNames),
                    },
                ticksLine: ownWorkIsTheLeads
                  ? facilitatorTicksSeenByWords(leadFirstName)
                  : ticksSeenByWords(facilitatorNames, leadFirstName),
                privateNoteHint: ownWorkIsTheLeads ? PRIVATE_NOTE_HINT_FACILITATOR : PRIVATE_NOTE_HINT,
                canRate: !beforeGroups,
                due,
                now,
                answer: {
                  readers: answerReaders,
                  leadName: leadFirstName,
                  feedbackOf: firstFeedbackOn,
                  dueOf: (id) => answerDue.get(id) ?? null,
                  dayBeforeTime: overviewWeek?.thisWeek?.dayBeforeTime ?? null,
                  first,
                  todayKey,
                  restOf,
                },
                picks,
                askToSwap: payload.askToSwap ?? [],
                askToSwapPicked: payload.askToSwapPicked ?? [],
                handOutSession,
                waitingLineOf,
                waitingSaidAbove,
                blocks,
                fillInReaders,
                handIn: {
                  openFor: handInOpenFor,
                  readers: handInReaders,
                  readersFixed: handInReadersFixed,
                },
                pairs,
                pieceCards,
                readOnlyPieces,
                taskAsks,
              })
            }
          />
        );
        // A week drawn in sections shows each in its frame; a week drawn as it always was, down the page.
        body.push(
          sectioned ? (
            <SectionFrame
              key={block.id}
              id={block.id}
              number={number}
              title={block.title}
              time={row ? sectionTimeWords(row) : block.time}
              done={done}
              mark={participant && isCounted(needs)}
              open={openIds.has(block.id)}
              selected={selectedId === block.id}
              onToggle={() => toggleSection(block.id)}
              back={previousRow ? { label: lookBackWords(number - 1), go: () => goToSection(previousRow.id) } : null}
              forward={nextRow ? { label: goToSectionWords(number + 1, nextRow.title), go: () => goToSection(nextRow.id) } : null}
            >
              {partView}
            </SectionFrame>
          ) : (
            <Fragment key={block.id}>{partView}</Fragment>
          ),
        );
        break;
      }
      case "inTheSession":
        rail.push({ id: anchor(block.id), label: "In the session", count: null, mark: null, indent: false });
        body.push(<InTheSession key={block.id} block={block} pairs={pairs.filter((pair) => pair.blockId === block.id)} />);
        placePredictions();
        break;
      case "goFurther":
        rail.push({ id: anchor(block.id), label: GO_FURTHER_SHORT, count: null, mark: null, indent: false });
        body.push(<GoFurther key={block.id} block={block} />);
        break;
      case "handsOn":
        rail.push({ id: anchor(block.id), label: HANDS_ON_SHORT, count: null, mark: null, indent: false });
        body.push(<HandsOn key={block.id} block={block} />);
        break;
      case "cases": {
        const keying = keyingChooseOne(blocks, block);
        rail.push({ id: anchor(block.id), label: block.heading || "Your case study", count: null, mark: null, indent: false });
        body.push(
          <TalkView
            key={block.id}
            block={block}
            weekNumber={weekNumber}
            participant={participant}
            canWrite={canWrite}
            picks={picks}
            // A case that follows a pick is named to whoever can change it (`askToSwapPicked`).
            askToSwap={(keying?.givenBy === "fellow" ? payload.askToSwapPicked : payload.askToSwap) ?? []}
            handOutSession={handOutSession}
            waitingLine={waitingLineOf(block.id)}
            waitingSaidAbove={waitingSaidAbove(block.id)}
            packId={keying && participant ? picks.packOf(keying.id) : null}
            variant="section"
            anchorId={anchor(block.id)}
          />,
        );
        break;
      }
    }
  }

  placePredictions();

  const sharedNotesSections = sharedNotes?.sections ?? [];
  if (sharedNotesSections.length > 0) rail.push({ id: "shared-notes", label: SHARED_NOTES_SHORT, count: null, mark: null, indent: false });

  /** The talk a row covers, as its line says it: the case given and the person's own mark. */
  const talkLineOf = (talkId: string): { hasCases: boolean; caseTitle: string | null; ready: boolean } | null => {
    const talk = allBlocks(blocks).find((candidate): candidate is CasesBlock => candidate.type === "cases" && candidate.id === talkId);
    if (!talk) return null;
    const found = findCase(talk, picks.caseOf(talk.id));
    return { hasCases: talk.groups.some((group) => group.cases.length > 0), caseTitle: found ? found.item.title : null, ready: picks.isReady(talk.id) };
  };

  /**
   * When a row of This week in sections is due, in the words a This week its author wrote says it
   * (`taskWhenWords`): its rule from the one reader of This week, the day for the reader's own group from
   * the overview's row for it (matched by place and title, as an author's rows are), and the course's
   * day-before time. With no day to give (no group yet, or nobody's group) the rule alone. A row with
   * nothing anybody could finish has nothing due, and says nothing.
   */
  const whenOfRow = new Map(thisWeekRows(blocks).rows.map((row) => [row.key, row.when] as const));
  const overviewSectionRows = overviewWeek?.thisWeek?.shape === "sections" ? overviewWeek.thisWeek.rows : [];
  const dueLineOf = (row: SectionRow, index: number): string | null => {
    const when = whenOfRow.get(row.id);
    if (!row.counted || !when) return null;
    const fromOverview = overviewSectionRows[index];
    const due = fromOverview && fromOverview.type === "task" && fromOverview.what === row.title ? fromOverview.due : null;
    return taskWhenWords(when, due, { first, todayKey, dayBeforeTime: overviewWeek?.thisWeek?.dayBeforeTime ?? null });
  };

  // This week, worked out from the sections, counting them: a week in sections has no This week of its own.
  const thisWeekNode = sectioned ? (
    <SectionsThisWeek
      rows={sections.rows}
      dueLineOf={dueLineOf}
      totalMinutes={sections.totalMinutes}
      count={
        participant && sectionCounts.of > 0
          ? { words: sectionsDoneWords(sectionCounts.done, sectionCounts.of), done: sectionCounts.done, of: sectionCounts.of }
          : null
      }
      learner={participant}
      counted={sectionCounted}
      done={sectionDone}
      next={nextSection?.id ?? null}
      selected={selectedId}
      onPick={goToSection}
      waitsOf={(row) => participant && taskWaitsOn(neededNow(row.needs), waiting, state) !== null}
      lineOf={(row) => {
        if (!participant) return null;
        const waits = taskWaitsOn(neededNow(row.needs), waiting, state);
        if (waits) {
          return (
            <p className={styles.taskWhen}>
              <span>{waitingForWords(waits)}</span> <span className={weekly.plainChip}>{WAITING}</span>
            </p>
          );
        }
        // A talk it holds: the case given, and the person's own ready mark, as This week always said.
        const talk = row.needs.talkIds.length > 0 ? talkLineOf(row.needs.talkIds[0]) : null;
        const draft = draftOf(row.needs, sectionDone(row));
        return (
          <>
            {talk?.hasCases && (
              <p className={styles.taskWhen}>
                {YOUR_CASE_LABEL} {talk.caseTitle ?? NOT_GIVEN_YET}
              </p>
            )}
            {/* The ready mark: This week counts the talk, the case study or a pitch, until its session. */}
            {talk && !talk.ready && !sectionDone(row) && <p className={styles.taskWhen}>{NOT_READY_YET}</p>}
            {row.needs.answerIds.length > 0
              ? answerTaskLine(row.needs.answerIds, null)
              : draft && <p className={fillIn.taskDraft}>{draftFilledWords(boxesFilled(row.needs, state.isWritten).filled, row.needs.fillInIds.length)}</p>}
          </>
        );
      }}
    />
  ) : null;

  // The right-hand column, on a laptop: the session card and Other weeks. A reader who takes no part with neither (a
  // course of one week) has no column there at all, rather than a blank one.
  const hasSide = Boolean(sessionCard) || otherWeeks.length > 0;
  const sectionedClass = hasSide || participant ? styles.sectioned : `${styles.sectioned} ${styles.noSide}`;

  if (sectioned) {
    return (
      <div className={styles.page}>
        <div className={`${weekly.bar} ${styles.phoneBar}`}>
          <div className={weekly.barStart}>
            <BackHome href={homeHref} name={payload.programme?.name || payload.run.courseTitle || "Your programme"} />
          </div>
          <div className={weekly.barTitle}>Week {weekNumber}</div>
          <div className={weekly.barEnd} />
        </div>

        <WeekSavesProvider registry={saves.registry}>
          <PageEnter direction="up" className={sectionedClass}>
            <div className={styles.headArea}>{header}</div>
            {/* Busy until the person's own work has loaded and the section that starts open is settled. */}
            <nav className={styles.sectionsNav} aria-label={SECTIONS_NAV} aria-busy={chosen === null ? true : undefined}>
              {thisWeekNode}
            </nav>
            <div className={styles.main}>
              {/* One count on the page: This week carries it, so the box above the week keeps only its line. */}
              {staffLine && <StaffLine line={staffLine} seeItAsHref={seeItAsHref} />}
              {work && <WeekStatus work={work} counts={{ done: 0, of: 0 }} line={statusLine} keeps={keeps} />}
              <WeekFeedback cards={feedbackCards} programme={payload.programme?.name ?? ""} answerBoxes={answerBoxLabels} />
              <PacingBanner
                runId={runId}
                viewedWeek={weekNumber}
                currentWeek={payload.currentWeek}
                pacedByGroup={payload.calendarSource === "group"}
              />
              {leadCards}
              {body}
              {sharedNotesSections.length > 0 && (
                <div id="shared-notes" className={styles.sharedNotes}>
                  {sharedNotesSections.map((section) => (
                    <GroupSharedNotes key={section.groupId} section={section} weekNumber={weekNumber} />
                  ))}
                </div>
              )}
              <WeekWays runId={runId} prev={prev?.weekNumber ?? null} next={next} landmark />
              {learner && (
                <div>
                  <ProgressLink href={links.progress(runId)} />
                </div>
              )}
            </div>
            {hasSide && (
              <aside className={styles.side}>
                {sessionCard}
                <OtherWeeks runId={runId} weeks={otherWeeks} />
              </aside>
            )}
          </PageEnter>
        </WeekSavesProvider>
      </div>
    );
  }

  return (
    // A week not in sections keeps its reading width, on a page the shell lets run wider for a week in sections.
    <div className={`${styles.page} ${styles.reading}`}>
      <div className={`${weekly.bar} ${styles.phoneBar}`}>
        <div className={weekly.barStart}>
          {/* Before groups go out the run's home is not theirs yet: back is My programmes. */}
          <BackHome href={homeHref} name={payload.programme?.name || payload.run.courseTitle || "Your programme"} />
        </div>
        <div className={weekly.barTitle}>Week {weekNumber}</div>
        <div className={weekly.barEnd} />
      </div>

      <WeekSavesProvider registry={saves.registry}>
      <div className={styles.layout}>
        <PageEnter direction="up" className={styles.main}>
          {header}
          {staffLine && <StaffLine line={staffLine} seeItAsHref={seeItAsHref} />}
          {work && <WeekStatus work={work} counts={counts} line={statusLine} keeps={keeps} />}
          <WeekFeedback cards={feedbackCards} programme={payload.programme?.name ?? ""} answerBoxes={answerBoxLabels} />
          <PacingBanner
            runId={runId}
            viewedWeek={weekNumber}
            currentWeek={payload.currentWeek}
            pacedByGroup={payload.calendarSource === "group"}
          />
          {leadCards}
          {body}
          {sharedNotesSections.length > 0 && (
            <div id="shared-notes" className={styles.sharedNotes}>
              {sharedNotesSections.map((section) => (
                <GroupSharedNotes key={section.groupId} section={section} weekNumber={weekNumber} />
              ))}
            </div>
          )}
          <WeekWays runId={runId} prev={prev?.weekNumber ?? null} next={next} landmark />
          {learner && (
            // The progress page is the learner's own, as on every week page.
            <div>
              <ProgressLink href={links.progress(runId)} />
            </div>
          )}
        </PageEnter>

        {rail.length > 0 && <OnThisPage entries={rail} />}
      </div>
      </WeekSavesProvider>
    </div>
  );
}

function anchor(id: string): string {
  return `block-${id}`;
}

// ---------------------------------------------------------------------------
// What staff are told on their own view, and "Other weeks"
// ---------------------------------------------------------------------------

/**
 * ONE LINE FOR SOMEBODY WHO DOES NOT TAKE PART IN THE WEEK (an admin or a
 * course's lead with no place, a facilitator whose group is not made yet):
 * what the page leaves out for them. For an admin or the lead it carries "See
 * it as", the way to the page as somebody taking part reads it.
 */
function StaffLine({ line, seeItAsHref }: { line: string; seeItAsHref: string | null }) {
  return (
    <div className={styles.staffLine}>
      <p className={styles.staffLineText}>{line}</p>
      <SeeItAsLink href={seeItAsHref} />
    </div>
  );
}

/** The way back from the week, under the course's name: words that lead nowhere where the page has no link for it ("See it as"). */
function BackHome({ href, name }: { href: string | null; name: string }) {
  const inner = (
    <>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={weekly.icon}>
        <path d="M15 6l-6 6 6 6" />
      </svg>
      <span>{name}</span>
    </>
  );
  return href ? (
    <Link href={href} className={weekly.back}>
      {inner}
    </Link>
  ) : (
    <span className={weekly.back}>{inner}</span>
  );
}

/** The way to the progress page, the learner's own: words that lead nowhere where the page has no link for it ("See it as"). */
function ProgressLink({ href }: { href: string | null }) {
  return href ? (
    <Link href={href} className={styles.progressLink}>
      See your progress week by week
    </Link>
  ) : (
    <span className={styles.progressLink}>See your progress week by week</span>
  );
}

/**
 * "OTHER WEEKS", on the right of a week in sections on a laptop, under the
 * session card for somebody who has one: the week before and the week after,
 * each its title and "Week N" as a link, each only when this reader can open
 * it, a week staff open before it is published marked as the page's own head
 * marks it. No week is listed with a day it opens: no date opens a week.
 * With neither, nothing.
 */
function OtherWeeks({ runId, weeks }: { runId: string; weeks: Array<{ weekNumber: number; title: string; unpublished: boolean }> }) {
  const links = usePageLinks();
  if (weeks.length === 0) return null;
  return (
    <section className={styles.otherWeeks} aria-labelledby="other-weeks-title">
      <h2 id="other-weeks-title" className={styles.otherWeeksTitle}>
        {OTHER_WEEKS}
      </h2>
      <ul className={styles.otherWeeksList} role="list">
        {weeks.map((week) => (
          <li key={week.weekNumber}>
            <Link href={links.week(runId, week.weekNumber)} className={styles.otherWeek}>
              {week.title && <span className={styles.otherWeekTitle}>{week.title}</span>}
              <span className={styles.otherWeekNumber}>
                {`Week ${week.weekNumber}`}
                {week.unpublished && (
                  <>
                    {" "}
                    <Chip tone="warning" size="sm">
                      Unpublished
                    </Chip>
                  </>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// The way to the weeks either side
// ---------------------------------------------------------------------------

function WeekWays({
  runId,
  prev,
  next,
  landmark,
}: {
  runId: string;
  prev: number | null;
  next: OverviewPayload["weekSchedule"][number] | null;
  /** The foot's is the page's "Weeks" landmark; the head's is the same two ways again. */
  landmark: boolean;
}) {
  const links = usePageLinks();
  const weekHref = links.week;
  if (prev === null && !next?.open) return null;
  const inner = (
    <>
      {prev !== null ? (
        <Link href={weekHref(runId, prev)} className={weekly.weekNavLink} onClick={() => setWeekNavDirection("right")}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={weekly.icon}>
            <path d="M15 6l-6 6 6 6" />
          </svg>
          <span>Week {prev}</span>
        </Link>
      ) : (
        <span />
      )}
      {next?.open ? (
        <Link href={weekHref(runId, next.weekNumber)} className={weekly.weekNavLink} onClick={() => setWeekNavDirection("left")}>
          <span>Week {next.weekNumber}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={weekly.icon}>
            <path d="M9 6l6 6-6 6" />
          </svg>
        </Link>
      ) : (
        <span />
      )}
    </>
  );
  return landmark ? (
    <nav className={styles.waysFoot} aria-label="Weeks">
      {inner}
    </nav>
  ) : (
    <div className={styles.waysHead}>{inner}</div>
  );
}

// ---------------------------------------------------------------------------
// This week
// ---------------------------------------------------------------------------

function DoneMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true" className={styles.markDone}>
      <circle cx="13" cy="13" r="12" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 13.5l3.2 3.2L18 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function OpenMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true" className={styles.markOpen}>
      <circle cx="13" cy="13" r="12" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function NoneMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true" className={styles.markNone}>
      <path d="M9 13h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ThisWeekBox({
  block,
  answerLine,
  tickedLine,
  rows,
  dayBeforeTime,
  blocks,
  learner,
  state,
  waiting,
  draftOf,
  neededNow,
  counts,
  first,
  todayKey,
  talkLine,
}: {
  block: ThisWeekBlock;
  /** A task's line about the reader's own written answer, when it covers one. */
  answerLine: (answerIds: readonly string[], dueKey: string | null) => ReactNode;
  /** "All ticked by Tue 3 Nov." for a done task that is only ticks, with how late once the session has started; null otherwise. */
  tickedLine: (needs: TaskNeeds) => string | null;
  /** The overview's rows for this week, for when each task is due. */
  rows: OverviewThisWeekRow[];
  /** The course's time for work due the day before a session, or null for by the end of that day. */
  dayBeforeTime: string | null;
  blocks: WeekBlock[];
  learner: boolean;
  state: DoneState;
  /** What of the reader's week waits on the facilitator's slip (`waitingOf`). */
  waiting: readonly WaitingPart[];
  /** "Draft" for a task whose fill-in boxes are started and not done, else null. */
  draftOf: (needs: TaskNeeds, done: boolean) => string | null;
  /** What a task needs towards done now: without a talk not marked ready once the session has started (`neededAfterSession`). */
  neededNow: (needs: TaskNeeds) => TaskNeeds;
  counts: { done: number; of: number };
  first: boolean;
  todayKey: string;
  /** The talk a task covers, as its line says it: the case given and the person's own mark. */
  talkLine: (talkId: string) => { hasCases: boolean; caseTitle: string | null; ready: boolean } | null;
}) {
  const id = anchor(block.id);
  return (
    <section id={id} className={styles.thisWeek} aria-labelledby={`${id}-title`}>
      <div className={styles.twHead}>
        <h2 id={`${id}-title`} className={styles.h2}>
          {THIS_WEEK}
        </h2>
        {learner && counts.of > 0 && <p className={styles.twCount}>{doneWords(counts.done, counts.of)}</p>}
      </div>
      <ul className={styles.tasks} role="list">
        {block.rows.map((row, index) => {
          // A row with nothing to do this week, and a row that is only offered
          // (the hands-on route): neither is counted, and both carry the drawn
          // line rather than a mark that says done or not done.
          if (row.type === "none" || row.type === "optional") return <UncountedRow key={index} row={row} />;
          const needs = taskNeeds(blocks, row);
          // What counts towards done: once the session has started, not a talk's ready mark that is not ticked.
          const counting = neededNow(needs);
          // A task waiting on the facilitator's slip (the slip the one thing
          // left in it) says "Waiting" in place of not done. It stays in the
          // count, not done, as it always was.
          const waits = learner ? taskWaitsOn(counting, waiting, state) : null;
          // A task with nothing anybody could finish is left out of the count,
          // so it carries no mark that says done or not done.
          const counted = isCounted(counting);
          const done = learner && counted && taskDone(counting, state);
          const fromOverview = rows[index];
          const due = fromOverview && fromOverview.type === "task" && fromOverview.what === row.what ? fromOverview.due : null;
          const talk = learner && !waits && needs.talkIds.length > 0 ? talkLine(needs.talkIds[0]) : null;
          return (
            <li key={index} className={styles.task}>
              {!counted ? <NoneMark /> : learner && done ? <DoneMark /> : <OpenMark />}
              <div className={styles.taskBody}>
                <p className={styles.taskWhat}>
                  {learner && counted && <span className={styles.srOnly}>{waits ? WAITING : done ? TASK_MARK_WORDS.done : TASK_MARK_WORDS.notDone}: </span>}
                  {row.what}
                </p>
                <p className={styles.taskMeta}>
                  {row.time && <span className={styles.mono}>{row.time}</span>}
                  <span className={styles.taskWhen}>
                    {taskWhenWords(row.when, due, { first, todayKey, dayBeforeTime, whenText: row.whenText })}
                  </span>
                </p>
                {talk?.hasCases && (
                  <p className={styles.taskWhen}>
                    {YOUR_CASE_LABEL} {talk.caseTitle ?? NOT_GIVEN_YET}
                  </p>
                )}
                {talk && !talk.ready && !done && <p className={styles.taskWhen}>{NOT_READY_YET}</p>}
                {waits && (
                  <p className={styles.taskWhen}>
                    <span>{waitingForWords(waits)}</span> <span className={weekly.plainChip}>{WAITING}</span>
                  </p>
                )}
                {waits ? null : needs.answerIds.length > 0 ? (
                  answerLine(needs.answerIds, due?.dateKey ?? null)
                ) : done ? (
                  <p className={styles.taskDone}>{tickedLine(needs) ?? TASK_DONE}</p>
                ) : (
                  draftOf(needs, done) && (
                    <p className={fillIn.taskDraft}>{draftFilledWords(boxesFilled(needs, state.isWritten).filled, needs.fillInIds.length)}</p>
                  )
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {block.total && (
        <p className={styles.inAll}>{inAllWords(block.total)}</p>
      )}
      <Prose prose={block.note} className={styles.twNote} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
    </section>
  );
}

/**
 * A row of the stored This week with nothing to do this week, or one that is
 * only offered (the hands-on route): neither is counted, and both carry the
 * drawn line rather than a mark that says done or not done, with what the
 * row says, its time and its note.
 */
function UncountedRow({ row }: { row: Extract<ThisWeekRow, { type: "none" | "optional" }> }) {
  return (
    <li className={styles.task}>
      <NoneMark />
      <div className={styles.taskBody}>
        <p className={styles.taskWhat}>
          <span className={styles.srOnly}>{row.type === "none" ? TASK_MARK_WORDS.none : TASK_MARK_WORDS.optional}: </span>
          {row.what}
        </p>
        <p className={styles.taskMeta}>{row.time && <span className={styles.mono}>{row.time}</span>}</p>
        {row.note && <p className={styles.taskWhen}>{row.note}</p>}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// This week, worked out from the sections; a section that opens and closes
// ---------------------------------------------------------------------------

/**
 * THIS WEEK FOR A WEEK IN SECTIONS: each section (and a case study at the top
 * of the week) with its title and one line, its time and when it is due
 * ("25 min · before your session": the time as the phone's section button
 * says it, `sectionTimeWords`; what finishes a section is said in its own
 * head, `PartView`), a done mark for somebody
 * taking part, "Next" on the first not done, the week's time when every
 * section has its minutes, and the count with its bar. Each row takes the
 * reader to its section (and names it, for a screen reader, by
 * `aria-controls`). A week with a This week of its own is never drawn in
 * sections (`drawnInSections`), so there is never a stored one to draw here.
 *
 * Two forms of a row, one markup, chosen by the stylesheet's width rule:
 * above the sections (a tablet, a phone) a round mark, the line and a Done or
 * Next chip; beside the sections (a laptop) a small mark, the title and one
 * quiet line that starts with the state ("Done · 25 min", "Next · 25 min ·
 * before your session"), with no chip column. Where the two lines are the
 * same (a row with no state) the line is drawn once. The form not shown is
 * `display: none`, so a screen reader hears the form on the screen.
 */
function SectionsThisWeek({
  rows,
  totalMinutes,
  count,
  learner,
  counted,
  done,
  next,
  selected,
  onPick,
  waitsOf,
  lineOf,
  dueLineOf,
}: {
  rows: readonly SectionRow[];
  totalMinutes: number | null;
  /** The count and its words, or null for somebody only reading, or a week that counts nothing. */
  count: { words: string; done: number; of: number } | null;
  learner: boolean;
  /** The row is in the count now: once the session has started, not for a talk's ready mark alone that is not ticked (`neededAfterSession`). */
  counted: (row: SectionRow) => boolean;
  done: (row: SectionRow) => boolean;
  next: string | null;
  selected: string | null;
  onPick: (id: string) => void;
  /** All that is left of a row waits on the facilitator's slip: its mark says Waiting. */
  waitsOf: (row: SectionRow) => boolean;
  /** A row's line about the reader's own work in it (a written answer, boxes started, a slip waiting), or null. */
  lineOf: (row: SectionRow) => ReactNode;
  /** When the row is due ("Before your session, Tue 17 Nov"), or null for a row with nothing due. */
  dueLineOf: (row: SectionRow, index: number) => string | null;
}) {
  const thisWeekSectionId = "block-this-week";
  return (
    <section id={thisWeekSectionId} className={styles.thisWeek} aria-labelledby={`${thisWeekSectionId}-title`}>
      <div className={styles.twHead}>
        <h2 id={`${thisWeekSectionId}-title`} className={styles.h2}>
          {THIS_WEEK}
        </h2>
        {count && <p className={styles.twCount}>{count.words}</p>}
        {totalMinutes !== null && shownMinutesWords(totalMinutes) && <p className={styles.twTotal}>{shownMinutesWords(totalMinutes)}</p>}
      </div>
      {count && <ProgressBar value={count.done} max={count.of} ariaLabel={count.words} />}
      <ul className={styles.tasks} role="list">
        {rows.map((row, index) => {
          const isDone = learner && done(row);
          const time = sectionTimeWords(row);
          const due = dueLineOf(row, index);
          // The row's state, for somebody taking part: a chip above the sections, first in the line beside them.
          const state = learner && counted(row) ? (isDone ? "done" : next === row.id ? "next" : null) : null;
          // One line: the time as the section's button says it, then when it is due ("25 min · before your session").
          const line = sectionListLineWords(time, due);
          // Beside the sections, the state first: "Done · 25 min", "Next · 25 min · before your session".
          const besideLine = sectionListBesideWords(state, time, due);
          return (
            <li key={row.id} className={styles.sectionItem}>
              <HydratedButton
                type="button"
                className={styles.sectionRow}
                aria-current={selected === row.id ? "true" : undefined}
                aria-controls={anchor(row.id)}
                onClick={() => onPick(row.id)}
              >
                {!counted(row) ? <NoneMark /> : isDone ? <DoneMark /> : <NumberMark n={row.number} />}
                <span className={styles.taskBody}>
                  <span className={styles.taskWhat}>
                    {learner && counted(row) && (
                      <span className={styles.srOnly}>{waitsOf(row) ? WAITING : isDone ? TASK_MARK_WORDS.done : TASK_MARK_WORDS.notDone}: </span>
                    )}
                    {row.title}
                  </span>
                  {state === null ? (
                    line && <span className={styles.taskMeta}>{line}</span>
                  ) : (
                    <>
                      {line && <span className={`${styles.taskMeta} ${styles.sectionLineAbove}`}>{line}</span>}
                      <span className={`${styles.taskMeta} ${styles.sectionLineBeside}`}>{besideLine}</span>
                    </>
                  )}
                </span>
                {state === "done" ? (
                  <Chip tone="success" size="sm" className={styles.sectionChip}>
                    {TASK_DONE}
                  </Chip>
                ) : state === "next" ? (
                  <Chip tone="accent" size="sm" className={styles.sectionChip}>
                    {NEXT_SECTION}
                  </Chip>
                ) : null}
              </HydratedButton>
              {lineOf(row)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A section's number in its round mark, or the drawn line for a row with no number (a case study). */
function NumberMark({ n }: { n: number | null }) {
  if (n === null) return <OpenMark />;
  return (
    <span className={styles.numberMark} aria-hidden="true">
      {n}
    </span>
  );
}

/**
 * ONE SECTION: on a phone, a button with its mark, title and time that opens
 * and closes it (the first one not done starts open); on a laptop, shown in
 * the middle when it is the one chosen, with its head and the ways to the
 * sections either side under it. Closed is drawn and hidden, so nothing typed
 * in it is lost.
 */
function SectionFrame({
  id,
  number,
  title,
  time,
  done,
  mark,
  open,
  selected,
  onToggle,
  back,
  forward,
  children,
}: {
  id: string;
  number: number;
  title: string;
  time: string;
  done: boolean;
  /** It is counted, for somebody taking part: its mark says done or its number. */
  mark: boolean;
  open: boolean;
  selected: boolean;
  onToggle: () => void;
  back: { label: string; go: () => void } | null;
  forward: { label: string; go: () => void } | null;
  children: ReactNode;
}) {
  const body = anchor(id);
  return (
    <div className={styles.sectionFrame} data-open={open ? "true" : "false"} data-selected={selected ? "true" : "false"}>
      <HydratedButton type="button" className={styles.sectionToggle} aria-expanded={open} aria-controls={body} onClick={onToggle}>
        {mark && done ? <DoneMark /> : <span className={styles.numberMark} aria-hidden="true">{number}</span>}
        <span className={styles.sectionToggleText}>
          <span className={styles.sectionToggleTitle}>{title}</span>
          {(time || (mark && done)) && <span className={styles.sectionToggleCaption}>{sectionCaptionWords(mark && done, time)}</span>}
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.sectionChevron}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </HydratedButton>
      <div className={styles.sectionBody}>
        {children}
        {(back || forward) && (
          <div className={styles.sectionWays}>
            {back ? (
              <HydratedButton type="button" className={styles.quietButton} onClick={back.go}>
                {back.label}
              </HydratedButton>
            ) : (
              <span />
            )}
            {forward && (
              <HydratedUiButton type="button" onClick={forward.go}>
                {forward.label}
              </HydratedUiButton>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Text, outcomes, the content note
// ---------------------------------------------------------------------------

function TextSection({ block, extra, replaced = null }: { block: TextBlock; extra: ReactNode; replaced?: ReactNode }) {
  const id = anchor(block.id);
  if (block.role === "plain") {
    return (
      <div id={id} className={styles.section}>
        <Prose prose={block.body} className={styles.body} listClassName={styles.list} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
      </div>
    );
  }
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <div className={styles.sectionHead}>
        <h2 id={`${id}-title`} className={styles.h2}>
          {block.heading}
        </h2>
        {block.time && <span className={styles.mono}>{block.time}</span>}
      </div>
      {/* A section the course's own record speaks for (its routes) draws that in place of what the guide wrote. */}
      {replaced ?? (
        <Prose
          prose={block.body}
          className={block.role === "why" ? styles.lede : styles.body}
          listClassName={styles.list}
          linkClassName={styles.inlineLink}
          tableClassName={styles.table}
          codeClassName={styles.code}
        />
      )}
      {extra}
    </section>
  );
}

function Outcomes({ block }: { block: OutcomesBlock }) {
  return (
    <div id={anchor(block.id)} className={styles.outcomes}>
      <h3 className={styles.h3}>{block.heading || "After this week you can"}</h3>
      <ul className={styles.dots} role="list">
        {block.items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function ContentNote({ block }: { block: ContentNoteBlock }) {
  const id = anchor(block.id);
  return (
    <section id={id} className={styles.contentNote} aria-labelledby={`${id}-title`}>
      <div className={styles.contentNoteHead}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.infoIcon}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        <h3 id={`${id}-title`} className={styles.h3}>
          Content note
        </h3>
      </div>
      <Prose prose={block.body} className={styles.body} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
      {block.links.length > 0 && (
        <ul className={styles.supportLinks} role="list">
          {block.links.map((link, index) => (
            <li key={index} className={styles.supportLink}>
              <a href={link.url} className={styles.supportLabel} {...(link.url.startsWith("mailto:") ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
                {link.label}
              </a>
              {link.detail && <span className={styles.supportDetail}>{link.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// A part
// ---------------------------------------------------------------------------

function PartView({
  part,
  number,
  sectioned,
  done,
  chip = null,
  draft = null,
  renderChild,
}: {
  part: PartBlock;
  number: number;
  /** Drawn in sections: headed "Section 2". A week drawn as it always was keeps its author's "Part 2". */
  sectioned: boolean;
  done: boolean;
  /** A written answer's part: "Draft" or "Sent" in place of Done. */
  chip?: string | null;
  /** A part whose fill-in boxes are started and not done: "Draft" where Done goes. */
  draft?: string | null;
  renderChild: (child: PartChild, rest: PartChild[]) => { node: ReactNode; used: number };
}) {
  const id = anchor(part.id);
  const children: ReactNode[] = [];
  for (let index = 0; index < part.blocks.length; ) {
    const { node, used } = renderChild(part.blocks[index], part.blocks.slice(index));
    if (node) children.push(<Fragment key={part.blocks[index].id}>{node}</Fragment>);
    index += Math.max(1, used);
  }
  // What finishes a section, said in its own head in the words This week's list used to say it
  // (`sectionClosesWords`), for everybody who reads the week: under the title on a laptop, and first inside
  // the open section on a phone, where the head above it is the section's button. Standing as a line of its
  // own it starts with a capital ("Tick both pieces"); the shared words stay lower case for the programme
  // card's " · " line. A week drawn as it always was says nothing here.
  const closesWords = sectioned ? sectionClosesWords(weekSections([part]).rows[0]?.closes ?? []) : "";
  const closes = closesWords ? `${closesWords.charAt(0).toUpperCase()}${closesWords.slice(1)}` : "";
  return (
    <section id={id} className={styles.part} aria-labelledby={`${id}-title`}>
      <div className={styles.partHead}>
        <p className={styles.partEyebrow}>
          <span className={styles.partNumber}>{sectioned ? sectionWords(number) : partWords(number)}</span>
          {part.time && (
            <>
              <span className={styles.partSep} aria-hidden="true">
                ·
              </span>
              <span className={styles.mono}>{part.time}</span>
            </>
          )}
        </p>
        {draft && <span className={fillIn.draftChip}>{draft}</span>}
        {chip ? (
          <span className={answerStyles.stateChip}>{chip}</span>
        ) : done && (
          <span className={styles.doneChip}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            {TASK_DONE}
          </span>
        )}
      </div>
      <h3 id={`${id}-title`} className={styles.partTitle}>
        {part.title}
      </h3>
      {closes && <p className={styles.partCloses}>{closes}</p>}
      <Prose prose={part.framing} className={styles.body} listClassName={styles.list} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
      {children}
    </section>
  );
}

type ChildContext = {
  runId: string;
  uid: string;
  weekNumber: number;
  weekId: string;
  learner: boolean;
  /** The week takes work: ticks, boxes, packs and ready marks. */
  canWrite: boolean;
  /** Their place is active, locked week or not: a reading's rating and private note. */
  mayWrite: boolean;
  ticks: MaterialTicks;
  onTick: (kind: ProgressItemKind, itemId: string, next: boolean) => void;
  ownRows: Props["ownRows"];
  firstStopId: string | null;
  firstSourceId: string | null;
  /** The course's word rule: what each card's count, range line and Send or Finish follow. */
  wordRule: PageWordRule;
  readers: { access: string; readOut: string | null };
  ticksLine: string;
  privateNoteHint: string;
  /** A ticked reading opens "Rate it or leave a note": not before groups go out, when nobody it names reads it yet. */
  canRate: boolean;
  /** The session the reader is due at this week, which when each thing was done is told against. */
  due: WeekDue;
  /** The moment the page was drawn. */
  now: Date;
  /** What the written answer's card needs beside its block. */
  answer: {
    readers: AnswerReaders;
    leadName: LeadNames;
    /** The first piece of feedback on a written answer, for its "Feedback from Rahul"; null with none. */
    feedbackOf: (answerId: string) => OwnFeedbackCard | null;
    dueOf: (answerId: string) => { dateKey: string } | null;
    dayBeforeTime: string | null;
    first: boolean;
    todayKey: string;
    /** What the rest of the week needs once this answer is sent, for the line under Send. */
    restOf: (answerId: string) => ReturnType<typeof restOfWeekOnceSent>;
  };
  /** The person's own packs, cases and ready marks. */
  picks: Picks;
  /** Who the person asks to switch a pack or swap a case. */
  askToSwap: readonly string[];
  /** Who they ask to swap a case that follows a pack they picked: nobody when they facilitate their own group. */
  askToSwapPicked: readonly string[];
  /** The session that hands the week's slips out, for "Given out at the end of session 2." (`givenOutWords`). */
  handOutSession: number | null | undefined;
  /** The line under a part that waits on the facilitator's slip, by the part's block id: only the first such part has one. */
  waitingLineOf: (blockId: string) => string | null;
  /** Whether that line is said already under an earlier part, so this one says nothing more. */
  waitingSaidAbove: (blockId: string) => boolean;
  /** The week's blocks, for the Choose one a talk's cases are grouped by. */
  blocks: WeekBlock[];
  /** Who reads the reader's own boxes on a fill-in card titled so. */
  fillInReaders: (title: string) => string;
  /** A task's and a link box's: who the link must open for, and who reads what is left there (`readersFixed` under a piece drawn read only). */
  handIn: { openFor: readonly string[]; readers: string; readersFixed: string };
  /** The reader's own pairs, as the top of the week is handed them: an In the session inside a section draws its own. */
  pairs: readonly OwnPair[];
  /** A card drawn above a piece, by its block id. */
  pieceCards?: ReadonlyMap<string, ReactNode>;
  /** The pieces drawn read only, by block id: a piece asked for again whose new version has been read. */
  readOnlyPieces?: ReadonlySet<string>;
  /** A task's latest ask for it again, by its block id. */
  taskAsks?: ReadonlyMap<string, TaskAsk>;
};

type AnswerReaders = { kind: "facilitators"; names: string[]; alsoRead?: string[] } | { kind: "lead"; leadName: LeadNames };

/**
 * One block of a part, drawn; sources that follow one another share one card,
 * so `used` says how many blocks the drawing took.
 */
function renderPartChild(child: PartChild, rest: PartChild[], ctx: ChildContext): { node: ReactNode; used: number } {
  const drawn = renderPartChildAlone(child, rest, ctx);
  const above = ctx.pieceCards?.get(child.id) ?? null;
  return above ? { used: drawn.used, node: <>{above}{drawn.node}</> } : drawn;
}

function renderPartChildAlone(child: PartChild, rest: PartChild[], ctx: ChildContext): { node: ReactNode; used: number } {
  switch (child.type) {
    case "source": {
      const run: SourceBlock[] = [];
      for (const next of rest) {
        if (next.type !== "source") break;
        run.push(next);
      }
      return {
        used: run.length,
        node: (
          <SourceCard
            sources={run}
            runId={ctx.runId}
            uid={ctx.uid}
            weekNumber={ctx.weekNumber}
            showTicks={ctx.learner}
            canWrite={ctx.canWrite && ctx.ticks.canTick}
            canNote={ctx.mayWrite}
            isDone={ctx.ticks.isDone}
            rows={ctx.ticks.byItemId}
            due={ctx.due}
            now={ctx.now}
            onTick={ctx.onTick}
            ticksLine={ctx.learner && run.some((source) => source.id === ctx.firstSourceId) ? ctx.ticksLine : null}
            privateNoteHint={ctx.privateNoteHint}
            canRate={ctx.canRate}
          />
        ),
      };
    }
    case "reflection":
      return {
        used: 1,
        node: (
          <ReflectStop
            block={child}
            runId={ctx.runId}
            weekId={ctx.weekId}
            rows={ctx.ownRows.byId}
            loaded={ctx.ownRows.loaded}
            loading={ctx.ownRows.loading}
            onRetry={ctx.ownRows.reload}
            ownBoxes={ctx.learner}
            canWrite={ctx.canWrite}
            readers={child.id === ctx.firstStopId ? ctx.readers : null}
            due={ctx.due}
            now={ctx.now}
            askedThen={ctx.ownRows.askedThen}
            wordRule={ctx.wordRule}
            onSaved={ctx.ownRows.apply}
          />
        ),
      };
    case "text":
      return {
        used: 1,
        node: (
          <div className={styles.partText}>
            {child.heading && <h4 className={styles.h4}>{child.heading}</h4>}
            <Prose prose={child.body} className={styles.body} listClassName={styles.list} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
          </div>
        ),
      };
    case "checklist":
      return { used: 1, node: <Checklist block={child} ctx={ctx} /> };
    case "writtenAnswer":
      return {
        used: 1,
        node: (
          <WrittenAnswerCard
            block={child}
            runId={ctx.runId}
            weekId={ctx.weekId}
            weekNumber={ctx.weekNumber}
            row={ctx.ownRows.byId.get(child.id) ?? null}
            loaded={ctx.ownRows.loaded}
            loading={ctx.ownRows.loading}
            onRetry={ctx.ownRows.reload}
            ownBox={ctx.learner}
            canWrite={ctx.canWrite && !ctx.readOnlyPieces?.has(child.id)}
            readSince={ctx.readOnlyPieces?.has(child.id) ?? false}
            readers={ctx.answer.readers}
            leadName={ctx.answer.leadName}
            feedback={ctx.answer.feedbackOf(child.id)}
            dueDay={ctx.answer.dueOf(child.id)}
            dayBeforeTime={ctx.answer.dayBeforeTime}
            first={ctx.answer.first}
            todayKey={ctx.answer.todayKey}
            due={ctx.due}
            rest={ctx.answer.restOf(child.id)}
            askedThen={ctx.ownRows.askedThen?.[child.id] ?? null}
            wordRule={ctx.wordRule}
            onSaved={ctx.ownRows.apply}
          />
        ),
      };
    case "chooseOne":
      return {
        used: 1,
        node: (
          <ChooseOneView
            block={child}
            weekNumber={ctx.weekNumber}
            participant={ctx.learner}
            canWrite={ctx.canWrite}
            picks={ctx.picks}
            askToSwap={ctx.askToSwap}
            handOutSession={ctx.handOutSession}
            waitingLine={ctx.waitingLineOf(child.id)}
            waitingSaidAbove={ctx.waitingSaidAbove(child.id)}
            isDone={ctx.ticks.isDone}
            canTick={ctx.ticks.canTick}
            rows={ctx.ticks.byItemId}
            onTick={ctx.onTick}
            runId={ctx.runId}
            uid={ctx.uid}
            privateNoteHint={ctx.privateNoteHint}
          />
        ),
      };
    case "cases": {
      const keying = keyingChooseOne(ctx.blocks, child);
      return {
        used: 1,
        node: (
          <TalkView
            block={child}
            weekNumber={ctx.weekNumber}
            participant={ctx.learner}
            canWrite={ctx.canWrite}
            picks={ctx.picks}
            askToSwap={keying?.givenBy === "fellow" ? ctx.askToSwapPicked : ctx.askToSwap}
            handOutSession={ctx.handOutSession}
            waitingLine={ctx.waitingLineOf(child.id)}
            waitingSaidAbove={ctx.waitingSaidAbove(child.id)}
            packId={keying && ctx.learner ? ctx.picks.packOf(keying.id) : null}
            variant="part"
            anchorId={anchor(child.id)}
          />
        ),
      };
    }
    case "fillIn":
      return {
        used: 1,
        node: (
          <FillInCard
            block={child}
            runId={ctx.runId}
            weekId={ctx.weekId}
            rows={ctx.ownRows.byId}
            loaded={ctx.ownRows.loaded}
            loading={ctx.ownRows.loading}
            onRetry={ctx.ownRows.reload}
            ownBoxes={ctx.learner}
            canWrite={ctx.canWrite}
            readers={ctx.fillInReaders(child.title)}
            due={ctx.due}
            now={ctx.now}
            onSaved={ctx.ownRows.apply}
          />
        ),
      };
    case "task":
      return {
        used: 1,
        node: (
          <TaskCard
            wordRule={ctx.wordRule}
            block={child}
            runId={ctx.runId}
            weekId={ctx.weekId}
            row={ctx.ownRows.byId.get(child.id) ?? null}
            loaded={ctx.ownRows.loaded}
            ownBox={ctx.learner}
            canWrite={ctx.canWrite && !ctx.readOnlyPieces?.has(child.id)}
            openFor={ctx.handIn.openFor}
            readers={ctx.readOnlyPieces?.has(child.id) ? ctx.handIn.readersFixed : ctx.handIn.readers}
            due={ctx.due}
            now={ctx.now}
            onSaved={ctx.ownRows.apply}
            asked={ctx.taskAsks?.get(child.id) ?? null}
          />
        ),
      };
    case "linkBox":
      return {
        used: 1,
        node: (
          <LinkBoxCard
            block={child}
            runId={ctx.runId}
            weekId={ctx.weekId}
            row={ctx.ownRows.byId.get(child.id) ?? null}
            loaded={ctx.ownRows.loaded}
            ownBox={ctx.learner}
            canWrite={ctx.canWrite && !ctx.readOnlyPieces?.has(child.id)}
            openFor={ctx.handIn.openFor}
            readers={ctx.readOnlyPieces?.has(child.id) ? ctx.handIn.readersFixed : ctx.handIn.readers}
            due={ctx.due}
            now={ctx.now}
            onSaved={ctx.ownRows.apply}
          />
        ),
      };
    // In the session and Go further inside a section are drawn as at the top of a week, the reader's own pair with it; neither asks anything.
    case "inTheSession":
      return { used: 1, node: <InTheSession block={child} pairs={ctx.pairs.filter((pair) => pair.blockId === child.id)} /> };
    case "goFurther":
      return { used: 1, node: <GoFurther block={child} /> };
    // Drawn by a later page: a table.
    default:
      return { used: 1, node: null };
  }
}

function Checklist({ block, ctx }: { block: ChecklistBlock; ctx: ChildContext }) {
  return (
    <div className={styles.sources}>
      <TickRows
        items={block.items.map((item) => ({
          id: item.id,
          kind: "checklist",
          title: item.title,
          chip: null,
          minutes: null,
          source: null,
          href: null,
          body: item.detail?.trim() || null,
          optional: false,
        }))}
        isDone={ctx.ticks.isDone}
        canTick={ctx.canWrite && ctx.ticks.canTick}
        showTicks={ctx.learner}
        onTick={ctx.onTick}
        open="icon"
        steps
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Go further: optional, never counted
// ---------------------------------------------------------------------------

function GoFurther({ block }: { block: GoFurtherBlock }) {
  const id = anchor(block.id);
  return (
    <section id={id} className={styles.goFurther} aria-labelledby={`${id}-title`}>
      <details className={styles.goDetails}>
        <summary className={styles.goSummary}>
          <h2 id={`${id}-title`} className={styles.goTitle}>
            {block.heading || "Go further (optional)"}
          </h2>
          <span className={styles.goCount}>{itemsWords(block.items.length)}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.goChevron}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <div className={styles.goBody}>
          <Prose prose={block.intro} className={styles.body} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
          <p className={styles.quietLine}>{NOT_COUNTED}</p>
          <ul className={styles.goList} role="list">
            {block.items.map((item, index) => {
              const href = item.title ? safeSourceUrl(item.url) : null;
              const byLine = [item.by, item.date].map((part) => part.trim()).filter(Boolean).join(" · ");
              return (
                <li key={index} className={styles.goItem}>
                  {/* An item with no single link of its own has no title: its line carries the links. */}
                  {item.title && <SourceTitle lead={item.lead} title={item.title} href={href} />}
                  <p className={styles.sourceMeta}>
                    <span className={styles.kindPill}>{SOURCE_KIND_LABEL[item.kind]}</span>
                    {item.time && <span className={styles.mono}>{item.time}</span>}
                    {byLine && <span className={styles.sourceByInline}>{byLine}</span>}
                  </p>
                  {item.why.length > 0 && (
                    <p className={styles.goWhy}>
                      <Runs runs={item.why} linkClassName={styles.inlineLink} />
                    </p>
                  )}
                  {item.compute.trim() && <p className={styles.goWhy}>{item.compute.trim()}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      </details>
    </section>
  );
}

// ---------------------------------------------------------------------------
// In the session, and the hands-on route
// ---------------------------------------------------------------------------

/**
 * What happens in the session, then what to do before you come, as the guide
 * writes it ("Before you come (about 5 minutes). ..."). A This week task that
 * says "Get ready" covers this block; nothing on it is ticked or written, so
 * `progress.ts` counts such a task for nothing. A session in pairs draws the
 * reader's own pair under what to do before you come.
 */
function InTheSession({ block, pairs }: { block: InTheSessionBlock; pairs: readonly OwnPair[] }) {
  const id = anchor(block.id);
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <div className={styles.sectionHead}>
        <h2 id={`${id}-title`} className={styles.h2}>
          In the session
        </h2>
      </div>
      <Prose prose={block.body} className={styles.body} listClassName={styles.list} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
      {block.beforeYouCome.length > 0 && (
        <Prose
          prose={block.beforeYouCome}
          className={`${styles.body} ${styles.beforeYouCome}`}
          listClassName={styles.list}
          linkClassName={styles.inlineLink}
          tableClassName={styles.table}
          codeClassName={styles.code}
        />
      )}
      <YourPair pairs={pairs} />
    </section>
  );
}

/**
 * The hands-on route (optional, for people who code): outside This week's
 * total and never counted, closed until opened, as Go further is. Its
 * notebooks, exercises and code are the guide's own words, code shown exactly
 * as written.
 */
function HandsOn({ block }: { block: HandsOnBlock }) {
  const id = anchor(block.id);
  return (
    <section id={id} className={styles.goFurther} aria-labelledby={`${id}-title`}>
      <details className={styles.goDetails}>
        <summary className={styles.goSummary}>
          <h2 id={`${id}-title`} className={styles.goTitle}>
            {block.heading || HANDS_ON_SHORT}
          </h2>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.goChevron}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <div className={styles.goBody}>
          <p className={styles.quietLine}>{NOT_COUNTED}</p>
          <Prose
            prose={block.body}
            className={`${styles.body} ${styles.handsOnBody}`}
            listClassName={styles.list}
            linkClassName={styles.inlineLink}
            tableClassName={styles.table}
            codeClassName={styles.code}
          />
        </div>
      </details>
    </section>
  );
}

// ---------------------------------------------------------------------------
// On this page (at 1440)
// ---------------------------------------------------------------------------

type RailEntry = {
  id: string;
  label: string;
  /** "1 of 3", beside This week. */
  count: string | null;
  /** A part's mark, for somebody taking part. */
  mark: "done" | "open" | null;
  indent: boolean;
};

function OnThisPage({ entries }: { entries: RailEntry[] }) {
  return (
    <nav className={styles.rail} aria-label={ON_THIS_PAGE}>
      <p className={styles.railTitle}>{ON_THIS_PAGE}</p>
      <ul className={styles.railList} role="list">
        {entries.map((entry) => (
          <li key={entry.id} className={entry.indent ? styles.railItemIndent : styles.railItem}>
            <a href={`#${entry.id}`} className={styles.railLink}>
              {entry.mark && (
                <span className={entry.mark === "done" ? styles.railMarkDone : styles.railMarkOpen} aria-hidden="true">
                  {entry.mark === "done" && (
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
              )}
              <span className={styles.railLabel}>
                {entry.label}
                {entry.mark && <span className={styles.srOnly}>, {entry.mark === "done" ? TASK_MARK_WORDS.done : TASK_MARK_WORDS.notDone}</span>}
              </span>
              {entry.count && <span className={styles.railCount}>{entry.count}</span>}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
