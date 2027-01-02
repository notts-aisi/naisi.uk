import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./SurveysViews.module.css";

/**
 * THE VIEWS OF A PROGRAMME'S SURVEYS TAB, and the row they sit in.
 *
 * Six, in the order a programme meets them: the Overview the tab opens on;
 * Before, the survey before it; Check-ins, each week's check-ins at the end of
 * its sessions; Facilitators' reports, the session reports, on a page of their
 * own because they name people; End, the survey at the end and the survey
 * about leaving, with Ratings and the anonymous form's answers; and Follow-ups,
 * at 6 and 12 months. Each is its own address under the tab, so a view is a
 * link and the one on screen says so (`aria-current`); a survey's own results
 * page draws the row with its stage's view current.
 *
 * Every view sits behind the same gate as the tab (the programme's lead or an
 * admin), and each page draws this row only once its gate has answered, so a
 * reviewer told the tab is not theirs is never shown its views. The team's
 * ratings of written work have no view until they exist.
 *
 * AN INTAKE of a term whose courses each take their own applications reads
 * its check-ins and its reports week by week on its Feedback tab, which is in
 * this tab's place on its bar: the tab's own address forwards an intake
 * there, and its Before, End and Follow-ups forward to Feedback's The whole
 * course. Its Facilitators' reports (whole, with part one's notes about
 * people) and one survey's results still open here, and their row draws
 * Before, Facilitators' reports, End and Follow-ups (`perCourse`); a
 * combined form's row is all six.
 */

export type SurveysView = "overview" | "before" | "check-ins" | "reports" | "end" | "follow-ups";

const VIEWS: readonly { view: SurveysView; label: string; segment: string; perCourse: boolean }[] = [
  { view: "overview", label: "Overview", segment: "", perCourse: false },
  { view: "before", label: "Before", segment: "/before", perCourse: true },
  { view: "check-ins", label: "Check-ins", segment: "/check-ins", perCourse: false },
  { view: "reports", label: "Facilitators’ reports", segment: "/reports", perCourse: true },
  { view: "end", label: "End", segment: "/end", perCourse: true },
  { view: "follow-ups", label: "Follow-ups", segment: "/follow-ups", perCourse: true },
];

/** The views the row draws: all six for a combined form, the four that open for an intake (`perCourse`). */
export function surveysViewsFor(perCourse: boolean): SurveysView[] {
  return VIEWS.filter((entry) => !perCourse || entry.perCourse).map((entry) => entry.view);
}

/** The first view a row draws: the Overview, or for an intake Before. */
export function surveysLandingFor(perCourse: boolean): SurveysView {
  return surveysViewsFor(perCourse)[0];
}

/** The Surveys tab's own address, with no trailing slash. */
export function surveysPath(roundId: string, programmeId: string): string {
  return `/admin/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/surveys`;
}

/** The address of one view. */
export function surveysViewPath(roundId: string, programmeId: string, view: SurveysView): string {
  const found = VIEWS.find((entry) => entry.view === view);
  return `${surveysPath(roundId, programmeId)}${found?.segment ?? ""}`;
}

export default function SurveysViews({
  roundId,
  programmeId,
  current,
  perCourse = false,
}: {
  roundId: string;
  programmeId: string;
  /** The view on screen, or null on a page that is none of them (a survey that is not the programme's). */
  current: SurveysView | null;
  /** An intake of a per-course term: only the views that open for one. */
  perCourse?: boolean;
}) {
  const shown = surveysViewsFor(perCourse);
  return (
    <nav className={styles.views} aria-label="Surveys views">
      {VIEWS.filter((entry) => shown.includes(entry.view)).map(({ view, label }) => {
        const here = view === current;
        return (
          <Link
            key={view}
            href={surveysViewPath(roundId, programmeId, view)}
            className={here ? `${styles.view} ${styles.viewCurrent}` : styles.view}
            aria-current={here ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** A view's page: the row of views over what the view shows. */
export function SurveysFrame({
  roundId,
  programmeId,
  current,
  perCourse = false,
  children,
}: {
  roundId: string;
  programmeId: string;
  current: SurveysView | null;
  /** An intake of a per-course term: the row draws only the views that open for one. */
  perCourse?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <SurveysViews roundId={roundId} programmeId={programmeId} current={current} perCourse={perCourse} />
      {children}
    </div>
  );
}
