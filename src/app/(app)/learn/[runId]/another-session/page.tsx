import Link from "next/link";
import { redirect } from "next/navigation";
import OwnRequests from "@/features/courses/excused/OwnRequests";
import LiveMemberWrites from "@/features/courses/memberWritesLive";
import styles from "@/features/courses/leaving/Leaving.module.css";
import { ProgrammeBar } from "@/features/courses/leaving/Parts";
import { getRunAccess } from "@/features/courses/runAccess";
import AnotherSessionForm from "@/features/courses/visitRequest/AnotherSessionForm";
import { KIND_UNREAD, intakePageData, weekAsked } from "@/features/courses/fourChoices/pageData";
import SwapList from "@/features/courses/fourChoices/SwapList";
import { GO_TO_ANOTHER_SESSION } from "@/lib/courses/fourChoices/pageWords";
import { COURSE_NOT_CHECKED } from "@/lib/courses/fourChoices/words";
import { KIND_UNKNOWN } from "@/lib/courses/fourChoices/intake";
import { VisitRequestWaiting, VisitRequestWithdrawn } from "@/features/courses/visitRequest/CardParts";
import { runProgrammeOf } from "@/lib/applications/handover/runProgramme";
import { nextSessionAnswersFor } from "@/lib/courses/nextSession/answers";
import { anotherSessionPageFor } from "@/lib/courses/visitRequest/own";
import { changeGroupFor } from "@/lib/courses/moveRequest/own";
import { CHANGE_GROUP_FOR_GOOD, NEED_A_DIFFERENT_GROUP } from "@/lib/courses/moveRequest/words";
import { ANOTHER_SESSION_TITLE, ASK_REFUSAL } from "@/lib/courses/visitRequest/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";

/**
 * "ANOTHER SESSION THIS WEEK": the person's own form for asking to go to
 * another group's session in the week of their next session, at a stable
 * address the card's "Go to another session this week" leads to.
 *
 * WHO. Somebody taking part (the programme page's own gate, `isEnrolled`);
 * anybody else goes back to the run's home, which decides the rest. A
 * redirect, not a refusal, the learning space's rule: a guessed address says
 * nothing.
 *
 * WHAT. When something can be asked now (`anotherSessionPageFor`): "You stay
 * in Group C. An admin approves it. ...", the week's sessions with the places
 * left in each and the full ones shown and not choosable, "Anything to add
 * (optional)" with the line about medical details, "Send the request" and
 * "One request at a time. ...". When nothing can be asked, the page says so
 * for itself in one sentence, and a request still waiting is shown with its
 * Withdraw. Under each session, "Why:" when the times they gave on the
 * application form say something true. At the foot of the form, while a
 * request to change group for good could be sent: "Need a different group
 * every week? Change group for good.", the last words a link to that form.
 * Under it, "Your requests": one list with their requests to be excused. In a
 * view-as session everything is drawn but the "Why:" lines, which are not
 * read, and nothing can be pressed (the routes refuse it too).
 *
 * ON AN INTAKE'S COURSE nobody asks: the page is the week's other sessions
 * to go to at once (`SwapList`), for the card's week or the week asked with
 * `?week=N`, from the card's own answer; somebody asked to accept their group
 * who has not reads the one sentence the routes answer; anybody the four
 * choices say nothing to for that week goes back to the course's home. A
 * combined form's page is everything above, unchanged, also when the terms
 * cannot be read and the combined forms say one names the course. When the
 * course's kind cannot be known, the page says so in one sentence under its
 * title ("We couldn’t check your course just now. Try again in a moment.",
 * the ask's own refusal then) and offers nothing to press: never the
 * request, which on an intake's course nobody would decide.
 */

export const dynamic = "force-dynamic";

export default async function AnotherSessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { runId } = await params;
  const home = `/learn/${encodeURIComponent(runId)}`;
  const access = await getRunAccess(runId);
  if (!access) redirect("/learn");
  if (!access.isEnrolled) redirect(home);
  const db = getAdminDb();
  if (!db) redirect(home);

  const week = weekAsked((await searchParams)?.week);
  const intake = await intakePageData(db, access, week);
  if (intake === KIND_UNREAD) {
    return (
      <div className={styles.page}>
        <ProgrammeBar backHref={home} backLabel={access.run.courseTitle.trim() || "this programme"} title={ANOTHER_SESSION_TITLE} />
        <div className={styles.body}>
          <section className={styles.section}>
            <h1 className={styles.pageTitle}>{ANOTHER_SESSION_TITLE}</h1>
            <p className={`${styles.text} ${styles.lede}`}>{COURSE_NOT_CHECKED}</p>
          </section>
        </div>
      </div>
    );
  }
  if (intake) {
    const { fourChoices: choices, acceptGroupFirst } = intake.answers;
    if (!choices && !acceptGroupFirst) redirect(home);
    return (
      <LiveMemberWrites>
        <div className={styles.page}>
          <ProgrammeBar backHref={home} backLabel={intake.name} title={GO_TO_ANOTHER_SESSION} />
          <div className={styles.body}>
            <section className={styles.section}>
              <h1 className={styles.pageTitle}>{GO_TO_ANOTHER_SESSION}</h1>
              {choices ? <SwapList key={`${week ?? ""}`} runId={access.run.id} view={choices} locked={intake.locked} /> : <p className={`${styles.text} ${styles.lede}`}>{acceptGroupFirst}</p>}
            </section>
          </div>
        </div>
      </LiveMemberWrites>
    );
  }

  const now = new Date();
  const asked = { user: access.user, run: access.run, enrolment: access.enrolment, groups: access.groups, now };
  // Decided before anything is read: in a view-as session the "Why:" lines,
  // read from the person's own application, are neither read nor drawn.
  const locked = markerIsLive(await getImpersonator(), access.user.uid);
  const [view, answers, programme, change] = await Promise.all([
    // A read that fails is told apart from nothing to ask, and draws neither the form nor that sentence.
    anotherSessionPageFor(db, { ...asked, viewingAs: locked }).catch(() => "failed" as const),
    // Their requests to be excused, for the one list under the form: the card's own answers, by the course's kind
    // read once above (not an intake's: `intakePageData` answered null).
    nextSessionAnswersFor(db, { ...asked, takesPart: access.isEnrolled, kind: null }),
    runProgrammeOf(db, access.run.id).catch(() => null),
    // Whether a request to change group for good could be sent instead: the foot line's way there.
    changeGroupFor(db, asked).catch(() => null),
  ]);
  const name = programme?.shortName || access.run.courseTitle.trim() || "this programme";
  const failed = view === "failed";
  // The course's kind could not be known a moment after the page's own read: the one sentence, and nothing to press.
  const unchecked = view === KIND_UNKNOWN;
  const page = failed || unchecked ? null : view;
  const waiting = page?.card.waiting ?? null;
  const excused = answers.excused;
  const excusedRows = excused?.asks ? excused.requests : [];
  const visitRows = page?.card.rows ?? [];

  return (
    // Every press on the person's own requests is the route it always was.
    <LiveMemberWrites>
      <div className={styles.page}>
        <ProgrammeBar backHref={home} backLabel={name} title={ANOTHER_SESSION_TITLE} />
        <div className={styles.body}>
          <section className={styles.section}>
            <h1 className={styles.pageTitle}>{ANOTHER_SESSION_TITLE}</h1>
            {page?.card.withdrawn && <VisitRequestWithdrawn line={page.card.withdrawn.line} />}
            {unchecked ? (
              <p className={`${styles.text} ${styles.lede}`}>{COURSE_NOT_CHECKED}</p>
            ) : failed ? null : page?.form ? (
              <>
                <AnotherSessionForm runId={access.run.id} form={page.form} locked={locked} />
                {change?.offer && (
                  <p className={styles.text}>
                    {NEED_A_DIFFERENT_GROUP} <Link href={`${home}/change-group`}>{CHANGE_GROUP_FOR_GOOD}</Link>.
                  </p>
                )}
              </>
            ) : waiting ? (
              <VisitRequestWaiting waiting={waiting} locked={locked} />
            ) : (
              <p className={`${styles.text} ${styles.lede}`}>
                {ASK_REFUSAL.nothingToAsk}
              </p>
            )}
          </section>
          {(excusedRows.length > 0 || visitRows.length > 0) && <OwnRequests requests={excusedRows} visitRequests={visitRows} />}
        </div>
      </div>
    </LiveMemberWrites>
  );
}
