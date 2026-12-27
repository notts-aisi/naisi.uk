import type { WeekPlanEntry } from "@/lib/firestore/courses";
import { applyStep, type PlanChange, type StepProblem } from "./model";

/**
 * A RUN'S WEEK PLAN, MADE FROM AN INTAKE'S WEEKS: what the Dates step of
 * setting an intake up asks of the run its people go onto. Pure, so the
 * writer (`./write.ts`) and a test work it out the same way.
 *
 * The intake's timeline numbers its weeks 1 and up (a week 0 before week 1
 * is the public page's alone, and has no place in the plan), each in a phase
 * whose weeks have a session or none. The plan it makes has exactly one taught
 * week for each of them, in order, each marked `sessions: "none"` where its
 * phase has none, and keeps every break the plan has where it stands.
 *
 * It is reached in the plan's own steps, one at a time, so every step meets
 * the judgement a change on the Weeks tab meets (`judgeChange`): a week added
 * at the end while there are too few, or the last week removed while there
 * are too many. Nothing is ever moved or renumbered.
 */

/** What the timeline asks of the plan: how many taught weeks, and which of them have no session. */
export type WantedWeeks = { count: number; noSessions: ReadonlySet<number> };

/**
 * The timeline's weeks as a plan's: weeks numbered 1 and up, which have to run
 * 1, 2, 3 with none missing (each has to name a week of the plan), and which
 * of them are in a phase with no sessions. Null when the numbers skip one.
 */
export function wantedWeeksOf(timeline: {
  phases: readonly { id: string; sessions?: string }[];
  weeks: readonly { number: number; phaseId: string | null }[];
}): WantedWeeks | null {
  const taught = timeline.weeks.filter((week) => week.number >= 1).sort((a, b) => a.number - b.number);
  const noSessions = new Set<number>();
  for (const [at, week] of taught.entries()) {
    if (week.number !== at + 1) return null;
    const phase = week.phaseId === null ? undefined : timeline.phases.find((each) => each.id === week.phaseId);
    if (phase?.sessions === "none") noSessions.add(week.number);
  }
  return { count: taught.length, noSessions };
}

/** How many taught weeks a plan has. */
export function taughtWeeks(plan: readonly WeekPlanEntry[]): number {
  return plan.filter((entry) => entry.kind === "week").length;
}

/**
 * The steps that give `plan` `count` taught weeks, each worked out on the plan
 * the one before it left: weeks added at the end, or the last week removed,
 * one at a time. Empty when it already has that many.
 */
export function stepsToCount(
  plan: readonly WeekPlanEntry[],
  count: number,
): { ok: true; changes: PlanChange[]; plan: WeekPlanEntry[] } | { ok: false; why: StepProblem } {
  const changes: PlanChange[] = [];
  let now: WeekPlanEntry[] = [...plan];
  while (taughtWeeks(now) !== count) {
    const adding = taughtWeeks(now) < count;
    const lastWeek = now.map((entry) => entry.kind).lastIndexOf("week");
    const step = applyStep(now, adding ? { kind: "add-week" } : { kind: "remove", index: lastWeek });
    if (!step.ok) return step;
    changes.push(step.change);
    now = step.change.plan;
  }
  return { ok: true, changes, plan: now };
}

/** The plan with each taught week marked as the timeline says: `sessions: "none"` where it has none, no mark otherwise. */
export function markedPlan(plan: readonly WeekPlanEntry[], noSessions: ReadonlySet<number>): WeekPlanEntry[] {
  return plan.map((entry) => {
    if (entry.kind !== "week") return entry;
    const week = { kind: "week" as const, weekNumber: entry.weekNumber, weekId: entry.weekId };
    return noSessions.has(entry.weekNumber) ? { ...week, sessions: "none" as const } : week;
  });
}

/** Whether any taught week's mark differs between two plans of the same weeks. */
export function marksDiffer(before: readonly WeekPlanEntry[], after: readonly WeekPlanEntry[]): boolean {
  const marks = (plan: readonly WeekPlanEntry[]) =>
    plan.flatMap((entry) => (entry.kind === "week" ? [`${entry.weekNumber}:${entry.sessions === "none" ? "none" : ""}`] : []));
  return marks(before).join("|") !== marks(after).join("|");
}
