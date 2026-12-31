import type { WeekPlanView } from "@/lib/courses/weekPlanEdit/view";
import { WEEKS_LINE_PER_COURSE, WEEKS_TAB } from "@/lib/courses/weeksTab/words";
import { PlanAdd } from "../WeekPlanControls";
import own from "./outline.module.css";
import StartFromAnotherTerm from "./StartFromAnotherTerm";

/**
 * THE HEAD OF AN INTAKE'S WEEKS TAB, drawn as its outline: the tab's name and
 * the line about when a week opens (the per-course line the list has always
 * had), then the head's buttons: "Start from another term", which opens its
 * dialog over the tab (`StartFromAnotherTerm`), and the week plan's own Add a
 * break and Add a week, each only where the plan's route would take it now
 * (`PlanAdd`, unchanged). Both need the run the plan was read for, so neither
 * is drawn when the plan could not be read.
 *
 * A server component: the buttons are their own client parts.
 */
export default function OutlineHead({
  plan,
}: {
  /** The form's and the intake's ids, as the tab's other parts take them; the head's buttons need only the run. */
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
        {plan && <StartFromAnotherTerm runId={plan.runId} />}
        {plan && <PlanAdd runId={plan.runId} planKey={plan.planKey} addWeek={plan.addWeek} addBreak={plan.addBreak} />}
      </div>
    </div>
  );
}
