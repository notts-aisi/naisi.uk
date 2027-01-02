import Link from "next/link";
import PageHead from "@/components/ui/PageHead";
import { AdminPage } from "@/features/admin/adminList";
import styles from "@/features/kairos/kairos.module.css";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdminPage } from "@/lib/firebase/pageGates";
import { listKairosProgrammes } from "@/lib/kairos/programmes";
import { KAIROS_PAGE_WORDS, KAIROS_REPORT_WORDS } from "@/lib/kairos/words";
import { REPORTS_WORDS } from "@/lib/reports/words";

export const dynamic = "force-dynamic";

/**
 * Run NAISI › Reports › Kairos: what goes to Kairos, programme by programme.
 * Each programme that names a course run has its report of totals, and
 * nothing else: no file with names is made.
 *
 * The page asks `requireAdminPage()` itself before it reads, as the
 * `(admin-only)` group's layout does. Read on the server.
 */
export default async function KairosPage() {
  await requireAdminPage();
  const db = getAdminDb();
  const programmes = db ? await listKairosProgrammes(db) : [];
  return (
    <AdminPage wide>
      <PageHead
        title={KAIROS_PAGE_WORDS.title}
        description={KAIROS_PAGE_WORDS.lede}
        crumb={<Link href="/admin/reports">{REPORTS_WORDS.title}</Link>}
      />
      {programmes.length === 0 ? (
        <p className={styles.line}>{KAIROS_PAGE_WORDS.none}</p>
      ) : (
        <ul className={styles.list}>
          {programmes.map((programme) => (
            <li key={`${programme.roundId}/${programme.programmeId}`} className={styles.card}>
              <div className={styles.cardHead}>
                <h2 className={styles.name}>{programme.name}</h2>
                <p className={styles.meta}>{programme.term}</p>
              </div>
              <div className={styles.actions}>
                <Link
                  href={`/admin/surveys/kairos/${encodeURIComponent(programme.roundId)}/${encodeURIComponent(programme.programmeId)}`}
                  className={styles.link}
                >
                  {KAIROS_REPORT_WORDS.see}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AdminPage>
  );
}
