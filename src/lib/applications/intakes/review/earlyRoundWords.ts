import { londonDayLabel } from "@/lib/courses/londonLabels";
import { formatRunStartShort } from "@/lib/courses/window";

/**
 * THE EARLY ROUND'S TWO LINES, in the words the intake's applications head
 * says them: "Early round: 41 sent by Sun 24 Jan. Decisions by Fri 29 Jan."
 * then "Rolling: 9 since." The deadline is an instant, said as its London
 * day; the day decisions are due is a civil date. With nothing sent by the
 * deadline there is no early round to decide, so no day is given for it, as
 * the intake's own head leaves it out. Pure.
 */

export type EarlyRoundLines = { early: string; rolling: string };

export function earlyRoundLines(round: { early: number; since: number; applyBy: Date; resultsBy: string | null }): EarlyRoundLines {
  const decisions = round.resultsBy && round.early > 0 ? formatRunStartShort(round.resultsBy) : undefined;
  return {
    early: `Early round: ${round.early} sent by ${londonDayLabel(round.applyBy)}.${decisions ? ` Decisions by ${decisions}.` : ""}`,
    rolling: `Rolling: ${round.since} since.`,
  };
}
