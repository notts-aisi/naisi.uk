import "server-only";
import type { OverviewPayload, OverviewTalk, OverviewThisWeek, OverviewThisWeekRow } from "@/app/api/courses/runs/[runId]/overview/route";
import { byOldest, ownCardOf, ownLegacyCardOf, type CardNames, type OwnFeedbackCard } from "@/lib/courses/feedback/model";
import { legacyRoleOf } from "@/lib/courses/feedback/readers";
import { taskLabelWords } from "@/lib/courses/memberPageWords";
import { findCase, talksOf } from "@/lib/courses/packsAndCases/model";
import type { OwnPicks } from "@/lib/courses/packsAndCases/readers";
import type { ResolvedSession } from "@/lib/courses/sessions";
import { dueMoment } from "@/lib/courses/weekBlocks/due";
import type { WeekBlock, When } from "@/lib/courses/weekBlocks/model";
import { taskSubject } from "@/lib/courses/weekBlocks/progress";
import { weekWrittenAnswers } from "@/lib/courses/weekBlocks/reader";
import { rangeSaidOnce, sectionTimeWords } from "@/lib/courses/weekBlocks/sectionWords";
import { thisWeekRows, type ThisWeekEntry } from "@/lib/courses/weekBlocks/thisWeekRows";
import type { PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { handOutOf } from "@/lib/courses/weekWork/handOut";
import type { WeekWorkWire } from "@/lib/courses/weekWork/model";
import { NOTHING_GIVEN_OUT, givenOutOf, waitingParts, waitingPartsIn, type WaitingPart } from "@/lib/courses/weekWork/waiting";
import { answerPiece, type WrittenAnswerRecord } from "@/lib/courses/writtenAnswers/model";
import type { CourseFeedbackDoc } from "@/lib/firestore/courseFeedback";
import type { CourseDoc } from "@/lib/firestore/courses";

/**
 * ONE WEEK OF A WEEK PAGE'S PAYLOAD, WORKED OUT OF ITS BLOCKS: This week with
 * what the reader has done and the day each row is due, the feedback on the
 * reader's own week, their picks and when the slips go out
 * (`weekEntryFacts`, `thisWeekPayload`, `ownFeedbackCards`), from the blocks
 * and the reader's own work handed in. Nothing here reads: the overview route
 * (`GET /api/courses/runs/[runId]/overview`) reads the caller's own work and
 * hands it in, and "See it as" hands in nothing done (`NO_OWN_WORK`) for a
 * reader who is nobody, with the week's blocks as stored, or as the week
 * editor holds them typed and not yet saved.
 *
 * Moved here word for word from the overview route, which imports them, so
 * the route and "See it as" build a week's cards by one construction.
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
 * The feedback on the caller's own week, as their week page's Feedback
 * section draws it: each piece on the week, and feedback given before pieces
 * existed on any of its written answers, signed as their facilitator when it
 * was one of `groupFacilitatorUids` and as the team otherwise. Oldest first.
 */
export function ownFeedbackCards(work: OwnWork, weekId: string, blocks: WeekBlock[], groupFacilitatorUids: readonly string[]): OwnFeedbackCard[] {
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
export function thisWeekPayload(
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
