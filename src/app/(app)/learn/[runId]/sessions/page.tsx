import { redirect } from "next/navigation";
import LiveMemberWrites from "@/features/courses/memberWritesLive";
import { KIND_UNREAD, intakePageData } from "@/features/courses/fourChoices/pageData";
import YourSessionsList from "@/features/courses/fourChoices/YourSessionsList";
import styles from "@/features/courses/leaving/Leaving.module.css";
import { ProgrammeBar } from "@/features/courses/leaving/Parts";
import { getRunAccess } from "@/features/courses/runAccess";
import { SESSIONS_AFTER_GROUP, YOUR_SESSIONS } from "@/lib/courses/fourChoices/pageWords";
import { yourSessionsFor } from "@/lib/courses/fourChoices/yourSessions";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * "YOUR SESSIONS", on an intake's course: each week they were or are due at
 * a session, with its day, group and room, and how it counted (in person,
 * online, missed, didn’t happen) or when it is (tonight, tomorrow, to come),
 * from their own line for each week (`yourSessionsFor`). The next week to
 * come has "Can’t make it"; "Can’t make a later week?" chooses another. Never
 * a count, and nothing against what a certificate needs.
 *
 * WHO. Somebody taking part (`isEnrolled`) on an intake's course; anybody
 * else, and every combined form's course, goes back to the course's home.
 * Somebody asked to accept their group who has not reads their weeks and the
 * one sentence the routes answer, with nothing to press. In a view-as
 * session it is drawn and nothing can be pressed (the routes refuse it too).
 */

export const dynamic = "force-dynamic";

export default async function YourSessionsPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const home = `/learn/${encodeURIComponent(runId)}`;
  const access = await getRunAccess(runId);
  if (!access) redirect("/learn");
  if (!access.isEnrolled) redirect(home);
  const db = getAdminDb();
  if (!db) redirect(home);
  const page = await intakePageData(db, access);
  // A combined form's course, or one whose kind could not be read: the course's home.
  if (!page || page === KIND_UNREAD) redirect(home);
  const place = access.enrolment;
  const weeks = place?.groupId ? await yourSessionsFor(db, { run: access.run, enrolment: place, groups: access.groups, now: new Date() }).catch(() => null) : [];
  const { acceptGroupFirst } = page.answers;

  return (
    <LiveMemberWrites>
      <div className={styles.page}>
        <ProgrammeBar backHref={home} backLabel={page.name} title={YOUR_SESSIONS} />
        <div className={styles.body}>
          <section className={styles.section}>
            <h1 className={styles.pageTitle}>{YOUR_SESSIONS}</h1>
            {acceptGroupFirst && <p className={`${styles.text} ${styles.lede}`}>{acceptGroupFirst}</p>}
            {weeks && weeks.length > 0 ? (
              <YourSessionsList runId={access.run.id} weeks={weeks} locked={page.locked} canChoose={!acceptGroupFirst} />
            ) : (
              weeks && <p className={`${styles.text} ${styles.lede}`}>{SESSIONS_AFTER_GROUP}</p>
            )}
          </section>
        </div>
      </div>
    </LiveMemberWrites>
  );
}
