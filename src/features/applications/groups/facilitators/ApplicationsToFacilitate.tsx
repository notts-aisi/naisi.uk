import Link from "next/link";
import Chip from "@/components/ui/Chip";
import { facilitatorApplicationPath } from "@/lib/courses/facilitating/application";
import type { ApplicationRow } from "@/lib/courses/facilitating/applicationRead";
import * as D from "@/lib/courses/facilitating/decideWords";
import styles from "./applicationsToFacilitate.module.css";

/**
 * "APPLICATIONS TO FACILITATE" on an intake's Facilitators view: each sent
 * application to facilitate the course, oldest first, with when they applied,
 * "To decide" or the decision, and "Read their application". Drawn only on an
 * intake's course, from rows the page read on the server for its admin or
 * lead (`listFacilitatorApplications`): names and days, never an address.
 * A Server Component with no state; nothing is drawn while there are none.
 */
export default function ApplicationsToFacilitate({ termId, intakeId, rows }: { termId: string; intakeId: string; rows: readonly ApplicationRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="applications-to-facilitate">
      <h3 id="applications-to-facilitate" className={styles.title}>
        {D.APPLICATIONS_TO_FACILITATE}
      </h3>
      <div className={styles.scroll}>
        <ul className={styles.list}>
          {rows.map((row) => (
            <li key={row.uid} className={styles.row}>
              <span className={styles.name}>{row.name}</span>
              <span className={styles.quiet}>{row.appliedOn}</span>
              <Chip tone={row.toDecide ? "warning" : "neutral"}>{row.state}</Chip>
              <Link href={facilitatorApplicationPath(termId, intakeId, row.uid)} className={styles.read}>
                {D.READ_THEIR_APPLICATION}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
