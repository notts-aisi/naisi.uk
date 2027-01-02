import { redirect } from "next/navigation";
import LiveMemberWrites from "@/features/courses/memberWritesLive";
import MissForm from "@/features/courses/fourChoices/MissForm";
import { KIND_UNREAD, intakePageData, weekAsked } from "@/features/courses/fourChoices/pageData";
import styles from "@/features/courses/leaving/Leaving.module.css";
import { ProgrammeBar } from "@/features/courses/leaving/Parts";
import { getRunAccess } from "@/features/courses/runAccess";
import { MISS_THIS_WEEK } from "@/lib/courses/fourChoices/pageWords";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * "MISS THIS WEEK", on an intake's course: the session, what a certificate
 * needs where the course has a rule, the week's other sessions to go to
 * instead, joining online where it is offered, and "Tell Bryn I’ll miss
 * week 4" (today's "Can’t make it": no reason is asked for or kept).
 *
 * WHO. Somebody taking part (the course page's own gate, `isEnrolled`), on
 * an intake's course, whose card offers missing the week or says they
 * already have. Anybody else goes back to the course's home, which decides
 * the rest (a combined form's course has no such page). Somebody asked to
 * accept their group who has not reads the one sentence the routes answer.
 * A redirect, not a refusal, the learning space's rule. In a view-as session
 * it is drawn and nothing can be pressed (the routes refuse it too).
 */

export const dynamic = "force-dynamic";

export default async function MissPage({ params, searchParams }: { params: Promise<{ runId: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { runId } = await params;
  const home = `/learn/${encodeURIComponent(runId)}`;
  const access = await getRunAccess(runId);
  if (!access) redirect("/learn");
  if (!access.isEnrolled) redirect(home);
  const db = getAdminDb();
  if (!db) redirect(home);
  const week = weekAsked((await searchParams)?.week);
  const page = await intakePageData(db, access, week);
  // A combined form's course, or one whose kind could not be read: the course's home.
  if (!page || page === KIND_UNREAD) redirect(home);
  const { fourChoices: view, acceptGroupFirst } = page.answers;
  if (!acceptGroupFirst && (!view || (!view.miss.offered && !view.miss.told))) redirect(home);

  return (
    <LiveMemberWrites>
      <div className={styles.page}>
        <ProgrammeBar backHref={home} backLabel={page.name} title={MISS_THIS_WEEK} />
        <div className={styles.body}>
          <section className={styles.section}>
            <h1 className={styles.pageTitle}>{MISS_THIS_WEEK}</h1>
            {view ? <MissForm key={`${week ?? ""}`} runId={access.run.id} view={view} locked={page.locked} /> : <p className={`${styles.text} ${styles.lede}`}>{acceptGroupFirst}</p>}
          </section>
        </div>
      </div>
    </LiveMemberWrites>
  );
}
