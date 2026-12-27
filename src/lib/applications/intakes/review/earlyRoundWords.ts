import { londonDayLabel } from "@/lib/courses/londonLabels";
import { formatRunStartShort } from "@/lib/courses/window";

/**
 * THE EARLY ROUND'S TWO LINES, in the words the intake's applications head
 * says them: "Early round: {n} sent by {day}. Decisions by {day}." then
 * "Rolling: {n} since." The deadline is an instant, said as its London
 * day; the day decisions are due is a civil date. With nothing sent by the
 * deadline there is no early round to decide, so no day is given for it, as
 * the intake's own head leaves it out. With no count since (`since` null: the
 * intake is not taking rolling applications), the second line is not said.
 * Pure.
 */

export type EarlyRoundLines = { early: string; rolling: string | null };

export function earlyRoundLines(round: { early: number; since: number | null; applyBy: Date; resultsBy: string | null }): EarlyRoundLines {
  const decisions = round.resultsBy && round.early > 0 ? formatRunStartShort(round.resultsBy) : undefined;
  return {
    early: `Early round: ${round.early} sent by ${londonDayLabel(round.applyBy)}.${decisions ? ` Decisions by ${decisions}.` : ""}`,
    rolling: round.since === null ? null : `Rolling: ${round.since} since.`,
  };
}
