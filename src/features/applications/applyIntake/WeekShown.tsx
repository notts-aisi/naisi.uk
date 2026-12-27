import type { CSSProperties } from "react";
import type { AvailabilityGrid } from "@/lib/admissions/availability";
import type { DayColumns } from "@/features/admissions/availabilityModel";
import { DAY_LONG, DAY_SHORT, DISPLAY_DAYS, clockLabel, runLabel, runsOf } from "@/features/applications/apply/availabilityText";
import styles from "./free.module.css";

/**
 * A WEEK OF TIMES, READ ONLY: seven days side by side, Monday first, one cell
 * an hour from the grid's first hour to its last, each cell filled for the
 * part of the hour the person is free (a quarter hour is a quarter of the
 * cell), so a week marked in quarter hours is drawn as it is and never
 * rounded. Nothing in it can be pressed.
 *
 * The picture is for the eye and is hidden from a screen reader, which reads
 * the same times as a list instead, in the grid's own words ("Monday, free
 * 6pm to 8pm"), or that none are painted. Colour is never the only signal: a
 * free cell is filled and an empty one is an outline.
 */
export default function WeekShown({ grid, columns }: { grid: AvailabilityGrid; columns: DayColumns }) {
  const perHour = Math.max(1, Math.round(60 / grid.slotMinutes));
  const hours: number[] = [];
  for (let minute = grid.startMinute; minute < grid.endMinute; minute += 60) hours.push(minute);
  const runs = DISPLAY_DAYS.map((day) => ({ day, runs: runsOf(columns[day]) }));
  const any = runs.some((entry) => entry.runs.length > 0);

  return (
    <>
      <div className={styles.week} style={{ "--hours": hours.length } as CSSProperties} aria-hidden="true">
        <span className={styles.corner} />
        {DISPLAY_DAYS.map((day) => (
          <span key={`head-${day}`} className={styles.dayHead}>
            {DAY_SHORT[day]}
          </span>
        ))}
        <span className={styles.hours}>
          {hours.map((minute) => (
            <span key={minute} className={styles.hour}>
              {clockLabel(minute)}
            </span>
          ))}
        </span>
        {runs.map(({ day, runs: dayRuns }) => (
          <span key={day} className={styles.day}>
            {hours.map((minute, row) => {
              const first = row * perHour;
              const last = first + perHour;
              return (
                <span key={minute} className={styles.cell}>
                  {dayRuns
                    .filter((run) => run.from < last && run.to > first)
                    .map((run) => {
                      const from = Math.max(run.from, first) - first;
                      const to = Math.min(run.to, last) - first;
                      return (
                        <span
                          key={`${run.from}-${run.to}`}
                          className={styles.free}
                          style={{ "--from": from / perHour, "--len": (to - from) / perHour } as CSSProperties}
                        />
                      );
                    })}
                </span>
              );
            })}
          </span>
        ))}
      </div>
      <ul className="visually-hidden">
        {any ? (
          runs.flatMap(({ day, runs: dayRuns }) =>
            dayRuns.map((run) => <li key={`${day}-${run.from}`}>{`${DAY_LONG[day]}, free ${runLabel(run, grid)}`}</li>),
          )
        ) : (
          <li>No time painted yet</li>
        )}
      </ul>
    </>
  );
}
