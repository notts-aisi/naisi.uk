import Link from "next/link";
import Badge from "@/components/ui/Badge";
import { EDITED_IN_THE_APPLICATION_FORM, NOT_EDITED_HERE_AS_A_TERM } from "@/lib/admissions/formFence";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import ApplicationFormDangerZone from "./ApplicationFormDangerZone";
import styles from "./RoundEditor.module.css";

/**
 * What the older round page shows when the round it was asked for is an
 * application form.
 *
 * The older editor edits rounds of the older kind. Pointed at a form it would
 * draw sections a form does not have and offer saves that every route behind
 * them refuses, so none of it renders: the page shows the form's name, one
 * sentence saying where a form is edited, and, for an admin, the danger zone.
 * See `src/lib/admissions/formFence.ts` for the rule.
 *
 * `canOpen` draws the link to the form's own pages. The page that renders
 * this decides it, with the question those pages ask of a caller, so the link
 * is only ever offered to somebody it will open for.
 *
 * `perCourse` is a term whose courses each take their own applications. It is
 * shown the same way, with the older routes' own sentence for one, and the
 * page never offers it the link.
 *
 * A server component. The sentence is the same one the older routes answer
 * with, read from the same constant, so the page and a refused save cannot
 * come to say different things.
 *
 * The header reuses the older editor's own classes so the two pages at this
 * address look like one console.
 */
export default function ApplicationFormStaffNotice({
  roundId,
  label,
  academicYear,
  isAdmin,
  canOpen,
  perCourse = false,
}: {
  roundId: string;
  label: string;
  academicYear: string;
  isAdmin: boolean;
  canOpen: boolean;
  perCourse?: boolean;
}) {
  const kindLabel = perCourse ? "Term" : "Application form";
  return (
    <div className={styles.column}>
      <header className={styles.head}>
        <Link className={styles.back} href="/admin/admissions">
          ← All rounds
        </Link>
        <div className={styles.headRow}>
          <h1 className={styles.title}>{label}</h1>
          <Badge tone="accent">{kindLabel}</Badge>
        </div>
      </header>

      <section className={styles.section}>
        <p style={{ margin: 0 }}>{perCourse ? NOT_EDITED_HERE_AS_A_TERM : EDITED_IN_THE_APPLICATION_FORM}</p>
        {canOpen && (
          <p style={{ margin: "var(--space-3) 0 0" }}>
            <Link href={applicationFormPath(roundId)}>Open the application form</Link>
          </p>
        )}
      </section>

      {isAdmin && (
        <ApplicationFormDangerZone
          roundId={roundId}
          label={label}
          subtitle={academicYear ? `${kindLabel} · ${academicYear}` : kindLabel}
        />
      )}
    </div>
  );
}
