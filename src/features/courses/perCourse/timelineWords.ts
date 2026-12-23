import type { PublicTimelinePhase, PublicTimelineWeek } from "@/lib/applications/intakes/public";
import { daysBetween } from "@/lib/courses/weekPlan";

/**
 * THE WORDS AND THE ARITHMETIC OF A COURSE'S TIMELINE. Pure: handed an
 * intake's phases and weeks and a day, and nothing here knows how many weeks a
 * course has, what its phases are called or how many there are.
 */

/** Weeks in the order of their numbers. */
export function orderedWeeks(weeks: readonly PublicTimelineWeek[]): PublicTimelineWeek[] {
  return [...weeks].sort((a, b) => a.number - b.number);
}

/** The week numbers a phase holds, as runs of consecutive weeks: [[1, 2, 3], [5]]. */
export function runsOf(weeks: readonly PublicTimelineWeek[], phaseId: string): number[][] {
  const numbers = orderedWeeks(weeks)
    .filter((week) => week.phaseId === phaseId)
    .map((week) => week.number);
  const runs: number[][] = [];
  for (const n of numbers) {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1] === n - 1) last.push(n);
    else runs.push([n]);
  }
  return runs;
}

/** "Weeks 1 to 6", "Week 7", "Weeks 1 to 3 and 5": the weeks of one phase, in words. */
export function weeksInWords(runs: readonly (readonly number[])[]): string {
  if (runs.length === 0) return "";
  const parts = runs.map((run) => (run.length === 1 ? `${run[0]}` : `${run[0]} to ${run[run.length - 1]}`));
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  const single = runs.length === 1 && runs[0].length === 1;
  return `${single ? "Week" : "Weeks"} ${joined}`;
}

export type LegendItem = { id: string; label: string; colour: PublicTimelinePhase["colour"] };

/** One legend row for each phase that has weeks: "Weeks 1 to 6: Readings and discussion". */
export function legendOf(
  phases: readonly PublicTimelinePhase[],
  weeks: readonly PublicTimelineWeek[],
): LegendItem[] {
  const out: LegendItem[] = [];
  for (const phase of phases) {
    const runs = runsOf(weeks, phase.id);
    if (runs.length === 0) continue;
    out.push({ id: phase.id, label: `${weeksInWords(runs)}: ${phase.name}`, colour: phase.colour });
  }
  return out;
}

/** Which of the two colours a week is drawn in: its phase's, or none for a week in no phase. */
export function colourOfWeek(
  week: PublicTimelineWeek,
  phases: readonly PublicTimelinePhase[],
): PublicTimelinePhase["colour"] | "none" {
  const phase = phases.find((each) => each.id === week.phaseId);
  return phase ? phase.colour : "none";
}

/**
 * The week that is happening, from the Monday of week 1 and today's London
 * day (both "YYYY-MM-DD"), or null before the timeline's first week, after
 * its last, or with no day for week 1. Week 1 runs for seven days from its
 * date; `lastWeek` and `firstWeek` are the numbers of the last and the first
 * week on the timeline. A timeline that starts at week 0 has a week before
 * week 1's date: the seven days up to it.
 */
export function currentWeekOf(week1: string | null, lastWeek: number, todayKey: string, firstWeek = 1): number | null {
  if (!week1 || lastWeek < firstWeek) return null;
  const elapsed = daysBetween(week1, todayKey);
  if (!Number.isFinite(elapsed)) return null;
  const week = Math.floor(elapsed / 7) + 1;
  return week >= firstWeek && week <= lastWeek ? week : null;
}
