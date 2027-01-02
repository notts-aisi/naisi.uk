import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Card from "@/components/ui/Card";
import ProgrammeMark from "@/components/ProgrammeMark";
import CoFacilitatorOffer from "@/features/applications/facilitate/CoFacilitatorOffer";
import FacilitateApply from "@/features/applications/facilitate/FacilitateApply";
import ReadOnlyAnswers from "@/features/applications/applyIntake/ReadOnlyAnswers";
import * as O from "@/features/applications/applyIntake/outcomeWords";
import * as A from "@/features/applications/applyIntake/words";
import facilitateStyles from "@/features/applications/facilitate/facilitate.module.css";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import { facilitatePath } from "@/lib/courses/facilitating/application";
import { loadFacilitatePage } from "@/lib/courses/facilitating/applyPage";
import * as W from "@/lib/courses/facilitating/applyWords";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import styles from "../../../applications.module.css";

/**
 * `/applications/<term>/<course>/facilitate`: applying to facilitate one
 * course of a term, for a signed-in APPROVED account with a confirmed
 * university email, while the intake's form for facilitators is open (a
 * closing day set, today on or before it, at least one question).
 *
 * Its address is shared by the course's team from the intake's Settings tab:
 * nothing on the course's own apply page links here. It is the signed-in
 * person's own (`loadFacilitatePage`, asked of their own session). Signed out,
 * it sends them to sign in and back. A view-as session sees the notice and
 * nothing of the member's is read. A waiting account is told it can apply once
 * approved, and a collaborator's session, which approval never makes a
 * member's, that the account cannot apply; a closed form says it is not open
 * (as it does while the course is taken off its term or the term archived);
 * once sent, the answers are read
 * back with the one line about who reads them, and an offer to co-facilitate
 * on it is answered here (its email's two buttons open this page).
 *
 * It hands its client part fields, never a document. Answers save through the
 * person's own route; the week and campuses through the free page's part and
 * its own route; Send through the person's own route; the answer to an
 * offer through the person's own route, which emails them alone what they
 * chose.
 *
 * In `(public)` for the application pages' reason (a waiting account must
 * reach it to be told), and under `/applications`, which `src/proxy.ts`
 * protects.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Apply to facilitate", robots: { index: false, follow: true } };

type Params = { params: Promise<{ roundId: string; intakeId: string }> };

export default async function FacilitatePage({ params }: Params) {
  const { roundId, intakeId } = await params;
  const here = facilitatePath(roundId, intakeId);
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(here)}`);

  const shell = (children: React.ReactNode, title: string) => (
    <section className={styles.page}>
      <div className="container">
        <header className={styles.hero}>
          <h1 className={styles.title}>{title}</h1>
        </header>
        {children}
      </div>
    </section>
  );

  if (markerIsLive(await getImpersonator(), user.uid)) {
    return shell(
      <Card padding="lg" className={styles.empty}>
        <h2 className={styles.emptyTitle}>{VIEW_AS_NOTICE.title}</h2>
        <p className={styles.emptyBody}>{VIEW_AS_NOTICE.body}</p>
      </Card>,
      "Apply to facilitate",
    );
  }

  const db = getAdminDb();
  const page = db ? await loadFacilitatePage(db, user, roundId, intakeId, new Date()).catch(() => null) : null;
  if (!page || page.state === "missing") {
    return shell(
      <Card padding="lg" className={styles.empty}>
        <h2 className={styles.emptyTitle}>{A.NOT_HERE_TITLE}</h2>
        <p className={styles.emptyBody}>{A.NOT_HERE_BODY}</p>
        <Link href="/courses" className={styles.button}>{A.SEE_COURSES}</Link>
      </Card>,
      "Apply to facilitate",
    );
  }

  const head = (lede: string | null) => (
    <header className={styles.hero}>
      <p className={styles.courseLine}>
        <ProgrammeMark shown={page.shownCrest} size={28} />
        <span>{O.courseAndTerm(page.courseName, page.term)}</span>
      </p>
      <h1 className={styles.title}>{W.applyTitle(page.courseName)}</h1>
      {lede ? <p className={facilitateStyles.sentLine}>{lede}</p> : null}
    </header>
  );

  const card = (words: string) => (
    <section className={styles.page}>
      <div className="container">
        {head(null)}
        <Card padding="lg" className={styles.empty}>
          <p className={styles.emptyBody}>{words}</p>
        </Card>
      </div>
    </section>
  );

  if (page.state === "waiting") return card(W.APPROVED_FIRST);
  if (page.state === "cannot-apply") {
    return (
      <section className={styles.page}>
        <div className="container">
          {head(null)}
          <Card padding="lg" className={styles.empty}>
            <h2 className={styles.emptyTitle}>{A.REJECTED_TITLE}</h2>
            <p className={styles.emptyBody}>{A.REJECTED_BODY}</p>
          </Card>
        </div>
      </section>
    );
  }
  if (page.state === "confirm-email") return card(W.CONFIRM_UNI_EMAIL_FIRST);
  if (page.state === "closed") return card(W.notOpen(page.courseName));

  if (page.state === "sent") {
    return (
      <section className={styles.page}>
        <div className="container">
          {head(page.waiting ? W.sentLine(page.courseName, page.leadFirstName) : W.receivedLine(page.courseName))}
          {page.offer ? (
            // One offer's press and what it was told: made afresh for another term or course.
            <CoFacilitatorOffer key={`${roundId}/${intakeId}`} termId={roundId} intakeId={intakeId} offer={page.offer} />
          ) : null}
          <ReadOnlyAnswers sections={[{ id: "facilitate", label: A.YOUR_ANSWERS, kind: "own", questions: page.answers }]} />
        </div>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <div className="container">
        {head(W.closesLine(page.closesOn))}
        <FacilitateApply
          termId={roundId}
          intakeId={intakeId}
          questions={page.questions}
          answers={page.answers}
          started={page.started}
          usual={page.usual}
          campuses={page.campuses}
          confirmedOn={page.confirmedOn}
        />
      </div>
    </section>
  );
}
