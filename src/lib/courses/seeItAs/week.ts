import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { CourseWeekDoc } from "@/lib/firestore/courses";
import type { SeeAsRole } from "./roles";

/**
 * ONE WEEK AS "SEE IT AS" HANDS IT TO THE PAGE: the week's own fields, as the
 * member's page reads them (the run's week, or the group's own copy of it),
 * with nothing of who last changed it and no date, so it is plain data.
 */
export function seeAsWeekOf(stored: CourseWeekDoc & { blocks: WeekBlock[] }, weekNumber: number): CourseWeekDoc & { blocks: WeekBlock[] } {
  return {
    id: stored.id,
    weekNumber,
    title: stored.title,
    summary: stored.summary,
    guideBlocks: stored.guideBlocks,
    materials: stored.materials,
    exercises: stored.exercises,
    checklist: stored.checklist,
    questions: stored.questions,
    estimatedMinutes: stored.estimatedMinutes,
    published: stored.published,
    ready: stored.ready,
    blocks: stored.blocks,
    pitching: stored.pitching,
    ownerUid: null,
    updatedAt: null,
    updatedByUid: null,
  };
}

/**
 * Whether week `weekNumber` is open to the reader, by the payload's own answer
 * for the week (`weekSchedule`), or week 1's door before groups go out; a
 * facilitator reads every week, as on their own page. Where it is not, "See
 * it as" still draws the week, under one staff line.
 */
export function opensToReaderOf(role: SeeAsRole, payload: Pick<OverviewPayload, "beforeGroups" | "weekSchedule">, weekNumber: number): boolean {
  return role === "facilitator" || payload.beforeGroups !== null || payload.weekSchedule.some((week) => week.weekNumber === weekNumber && week.open);
}

/**
 * Any week as "See it as" hands it to the page, written in blocks or the
 * older way: the same plain fields, with its blocks only when it has them.
 */
export function seeAsPlainWeekOf(stored: CourseWeekDoc): CourseWeekDoc {
  const { blocks, ...older } = seeAsWeekOf({ ...stored, blocks: stored.blocks ?? [] }, stored.weekNumber);
  return Array.isArray(stored.blocks) ? { ...older, blocks } : older;
}
