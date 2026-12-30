import Link from "next/link";
import type { WeekPlanView } from "@/lib/courses/weekPlanEdit/view";
import { OUTLINE_WORDS } from "@/lib/courses/weeksTab/outlineWords";
import { copyWeeksPath } from "@/lib/courses/weeksTab/paths";
import { WEEKS_LINE_PER_COURSE, WEEKS_TAB } from "@/lib/courses/weeksTab/words";
import { PlanAdd } from "../WeekPlanControls";
import styles from "../weeks.module.css";
import own from "./outline.module.css";

/**
 * THE HEAD OF AN INTAKE'S WEEKS TAB, drawn as its outline: the tab's name and
 * the line about when a week opens (the per-course line the list has always
 * had), then the head's buttons: "Start from another term", today's copy
 * page ("Copy weeks from the course") until starting from another term has a
 * page of its own, and the week plan's own Add a break and Add a week, each
 * only where the plan's route would take it now (`PlanAdd`, unchanged).
 *
 * A server component: the plan's buttons are the plan's own client part.
 */
export default function OutlineHead({
  roundId,
  programmeId,
  plan,
}: {
  roundId: string;
  programmeId: string;
  /** The run's week plan with its controls (`loadWeekPlanView`), or null when it could not be read. */
  plan: WeekPlanView | null;
}) {
  return (
    <div className={own.head}>
      <div className={own.headText}>
        <h2 className={own.title}>{WEEKS_TAB}</h2>
        <p className={own.headLine}>{WEEKS_LINE_PER_COURSE}</p>
      </div>
      <div className={own.headActions}>
        <Link href={copyWeeksPath(roundId, programmeId)} className={styles.button}>
          {OUTLINE_WORDS.startFromAnotherTerm}
        </Link>
        {plan && <PlanAdd runId={plan.runId} planKey={plan.planKey} addWeek={plan.addWeek} addBreak={plan.addBreak} />}
      </div>
    </div>
  );
}
