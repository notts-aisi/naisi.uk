import type { PublicTimelinePhase, PublicTimelineWeek } from "@/lib/applications/intakes/public";
import { legendOf, orderedWeeks } from "./timelineWords";
import Chip from "@/components/ui/Chip";
import styles from "./timeline.module.css";

/**
 * A COURSE'S WEEKS AS A PLAIN LIST, GROUPED BY PHASE.
 *
 * The same data as the circles, drawn for a course whose page says
 * `timelineStyle: "list"`. No script: every week is on the page, with its
 * summary or "Curriculum in progress". The current week carries "This week".
 * Weeks in no phase come last, under no heading.
 */

type Props = {
  phases: PublicTimelinePhase[];
  weeks: PublicTimelineWeek[];
  currentWeek: number | null;
};

export default function TimelineList({ phases, weeks, currentWeek }: Props) {
  const ordered = orderedWeeks(weeks);
  if (ordered.length === 0) return null;
  const legend = new Map(legendOf(phases, ordered).map((row) => [row.id, row.label]));
  const groups = [
    ...phases
      .map((phase) => ({
        key: phase.id,
        heading: legend.get(phase.id) ?? null,
        colour: phase.colour as "programme" | "second" | "none",
        weeks: ordered.filter((week) => week.phaseId === phase.id),
      }))
      .filter((group) => group.weeks.length > 0),
    {
      key: "none",
      heading: null,
      colour: "none" as const,
      weeks: ordered.filter((week) => !phases.some((phase) => phase.id === week.phaseId)),
    },
  ].filter((group) => group.weeks.length > 0);

  return (
    <div className={styles.list}>
      {groups.map((group) => (
        <section key={group.key} className={styles.group} aria-label={group.heading ?? "Other weeks"}>
          {group.heading ? (
            <h3 className={styles.groupHead}>
              <span className={styles.swatch} data-colour={group.colour} aria-hidden="true" />
              {group.heading}
            </h3>
          ) : null}
          <ol className={styles.items}>
            {group.weeks.map((week) => (
              <li key={week.number} value={week.number} className={styles.item} data-colour={group.colour}>
                <span className={styles.itemNumber} aria-hidden="true">
                  {week.number}
                </span>
                <div className={styles.itemWords}>
                  <p className={styles.itemTitle}>
                    <span className="visually-hidden">Week {week.number}: </span>
                    {week.title || `Week ${week.number}`}
                    {week.number === currentWeek ? <Chip tone="live" dot className={styles.panelNow}>This week</Chip> : null}
                  </p>
                  {week.summary ? (
                    <p className={styles.itemBody}>{week.summary}</p>
                  ) : (
                    <p className={styles.inProgress}><Chip tone="warning">Curriculum in progress</Chip></p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
