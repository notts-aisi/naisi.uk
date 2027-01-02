import Link from "next/link";
import { Chip } from "@/features/applications/editor/controls";
import shared from "@/features/applications/editor/editor.module.css";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import kit from "@/features/applications/kit/kit.module.css";
import type { TermPage } from "@/lib/applications/intakes/adminLoad";
import type { IntakeStatus } from "@/lib/applications/intakes/model";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { dayWords, shownStatusOf } from "@/lib/applications/intakes/words";
import { PROGRAMMES_PATH } from "@/lib/applications/programmes/path";
import { intakeTabId } from "@/lib/courses/coursePage/adminTabs";
import styles from "./courseAdmin.module.css";

/**
 * A TERM WHOSE COURSES EACH TAKE THEIR OWN APPLICATIONS, as its own page
 * (`/admin/admissions/forms/<termId>`): its name and days, its intakes with
 * where each stands, and the place its shared sections are edited. For an
 * admin; the page asks before it draws this.
 *
 * Each intake leads to its tab on its course's page, where it is
 * configured. The shared sections are edited at their own page, linked from
 * the Shared sections card.
 */

/** By the status the words are drawn from (`shownStatusOf`): still taking applications past the apply-by day is open's tone. */
const TONE: Record<IntakeStatus, "neutral" | "accent" | "live"> = {
  draft: "neutral",
  open: "accent",
  "past-deadline": "accent",
  closed: "neutral",
  running: "live",
  completed: "neutral",
};

export const SHARED_SECTIONS_NOTE =
  "The questions every course in this term asks, answered once and saved on the person.";

export default function PerCourseTermPage({ term }: { term: TermPage }) {
  const days = [dayWords(term.startsOn), dayWords(term.endsOn)];
  return (
    <ApplicationsRoot className={shared.page}>
      <nav className={shared.crumb} aria-label="Breadcrumb">
        <Link href={PROGRAMMES_PATH}>Courses</Link>
      </nav>
      <header className={shared.head}>
        <div className={shared.headMain}>
          <div className={kit.mono}>Term</div>
          <div className={shared.titleRow}>
            <h1 className={shared.title}>{term.label}</h1>
          </div>
          <p className={shared.lede}>
            {days[0] && days[1] ? `${days[0]} to ${days[1]}. ` : ""}
            Each course in the term takes its own applications.
          </p>
        </div>
      </header>

      <section className={shared.card} aria-label="Shared sections">
        <h2 className={shared.cardTitle}>Shared sections</h2>
        <p className={shared.cardNote}>{SHARED_SECTIONS_NOTE}</p>
        <div className={shared.emptyActions}>
          <Link href={`${applicationFormPath(term.id)}/form`} className={shared.btn}>
            Edit the shared sections
          </Link>
        </div>
      </section>

      {term.intakes.length === 0 ? (
        <section className={`${shared.card} ${shared.empty}`}>
          <h2 className={shared.cardTitle}>No courses yet</h2>
          <p className={shared.cardNote}>Open a course and press Add to a term to make its intake for {term.label}.</p>
        </section>
      ) : (
        <ul className={styles.termList} aria-label={`Intakes of ${term.label}`}>
          {term.intakes.map((intake) => (
            <li key={intake.intakeId} className={styles.termRow}>
              <div>
                <div className={kit.mono}>{intake.kind === "incubator" ? "Incubator" : "Fellowship"}</div>
                <strong>{intake.name}</strong>
                <p className={styles.quietNote}>
                  {intake.leadName ?? "No lead yet"} · {intake.placesWords}
                  {intake.applyByWords ? ` · apply by ${intake.applyByWords}` : ""}
                </p>
              </div>
              <Chip tone={TONE[shownStatusOf(intake)]}>{intake.statusWords}</Chip>
              {intake.courseId && (
                <Link
                  href={`/admin/courses/${encodeURIComponent(intake.courseId)}?tab=${encodeURIComponent(intakeTabId(intake.termId, intake.intakeId))}`}
                  className={styles.linkButton}
                >
                  Open the intake
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </ApplicationsRoot>
  );
}
