import { redirect } from "next/navigation";
import LiveMemberWrites from "@/features/courses/memberWritesLive";
import MissForm from "@/features/courses/fourChoices/MissForm";
import { KIND_UNREAD, intakePageData, weekAsked } from "@/features/courses/fourChoices/pageData";
import styles from "@/features/courses/leaving/Leaving.module.css";
import { ProgrammeBar } from "@/features/courses/leaving/Parts";
import { getRunAccess } from "@/features/courses/runAccess";
import { CANT_MAKE_IT } from "@/lib/courses/cantMakeIt/words";
import { nothingForTheWeek } from "@/lib/courses/fourChoices/model";
import { cantMakeTitleWords } from "@/lib/courses/fourChoices/pageWords";
import { COURSE_NOT_CHECKED } from "@/lib/courses/fourChoices/words";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * THE ONE PAGE "CAN’T MAKE IT" OPENS, on an intake's course, for one week
 * (`?week=N`, else the card's week): the week's other sessions first, then
 * joining online, then missing the week, then a quiet link to move for good
 * (`MissForm`, which says the order and why). Its address is the older
 * "Miss this week" page's, which it replaces.
 *
 * WHO. Somebody taking part (the course page's own gate, `isEnrolled`), on
 * an intake's course, whose card has an answer for that week. Anybody else
 * goes back to the course's home, which decides the rest (a combined form's
 * course has no such page), and so does a week already over with nothing
 * offered and nothing said (`nothingForTheWeek`). Somebody asked to accept
 * their group who has not reads the one sentence the routes answer, and
 * nothing to press. When the course's kind cannot be known, the page says so
 * in one sentence under its title ("We couldn’t check your course just now.
 * Try again in a moment.", what every press on it answers then) and offers
 * nothing to press. A redirect, not a refusal, the learning space's rule. In
 * a view-as session it is drawn and nothing can be pressed (the routes refuse
 * it too).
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
  const page = await intakePageData(db, access, weekAsked((await searchParams)?.week));
  // A combined form's course: the course's home.
  if (!page) redirect(home);
  // The course's kind could not be known: the one sentence in place of the choices, and nothing to press.
  if (page === KIND_UNREAD) {
    return (
      <div className={styles.page}>
        <ProgrammeBar backHref={home} backLabel={access.run.courseTitle.trim() || "this programme"} title={CANT_MAKE_IT} />
        <div className={styles.body}>
          <section className={styles.section}>
            <h1 className={styles.pageTitle}>{cantMakeTitleWords({ tonight: false, day: "" })}</h1>
            <p className={`${styles.text} ${styles.lede}`}>{COURSE_NOT_CHECKED}</p>
          </section>
        </div>
      </div>
    );
  }
  const { fourChoices: view, acceptGroupFirst } = page.answers;
  if (!acceptGroupFirst && !view) redirect(home);
  // A week already over, opened by its address, with nothing offered and nothing said: the course's home, as before.
  if (view && nothingForTheWeek(view)) redirect(home);

  return (
    <LiveMemberWrites>
      <div className={styles.page}>
        <ProgrammeBar backHref={home} backLabel={page.name} title={CANT_MAKE_IT} />
        <div className={styles.body}>
          <section className={styles.section}>
            {view ? (
              <MissForm key={`${access.run.id}__${view.weekNumber}`} runId={access.run.id} view={view} locked={page.locked} />
            ) : (
              <>
                <h1 className={styles.pageTitle}>{cantMakeTitleWords({ tonight: false, day: "" })}</h1>
                <p className={`${styles.text} ${styles.lede}`}>{acceptGroupFirst}</p>
              </>
            )}
          </section>
        </div>
      </div>
    </LiveMemberWrites>
  );
}
