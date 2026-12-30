import type { Metadata } from "next";
import ConfirmEmailButton from "@/features/applications/applyIntake/ConfirmEmailButton";
import Link from "next/link";
import { redirect } from "next/navigation";
import Card from "@/components/ui/Card";
import OutcomeSlot from "@/features/applications/applyIntake/OutcomeSlot";
import SentAccessRequirements from "@/features/applications/applyIntake/SentAccessRequirements";
import ReadOnlyAnswers from "@/features/applications/applyIntake/ReadOnlyAnswers";
import * as W from "@/features/applications/applyIntake/words";
import * as O from "@/features/applications/applyIntake/outcomeWords";
import ProgrammeMark from "@/components/ProgrammeMark";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import { loadOwnApplicationPage } from "@/lib/applications/intakes/apply/mine";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import styles from "../../applications.module.css";

/**
 * `/applications/<term>/<course>`: one application to one course of a term,
 * read back to its owner. A sibling of `/applications/[roundId]`, which stays
 * the combined form's.
 *
 * NOT SENT: where they are, and a link to carry on. SENT, being read or put
 * aside: one sentence, "Sent [date]. We're reading applications as they come
 * in, and we'll be in touch.", then their answers, read-only. That sentence
 * is all a person sees until something is sent: THIS PAGE READS NOTHING THE
 * COMMITTEE WROTE. Once a send has written a readable `result` on the person's
 * own application, one card by outcome is drawn in the named place
 * (`OutcomeSlot`), above their answers; a `result` that cannot be read draws
 * nothing and the sentence stays. A place says it in its own head; a place
 * they gave back says that alone, without the sentence. An invitation to an
 * intake joined by
 * invitation has no application, so its page is the card alone.
 *
 * In `(public)` for the combined form's reason (a pending account must reach
 * it), and in the proxy's protected prefixes: it is per-account state, so a
 * signed-out visitor is sent to sign in with a way back. A view-as session sees
 * the notice and nothing of the member's is read.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your application",
  robots: { index: false, follow: true },
};

type Params = { params: Promise<{ roundId: string; intakeId: string }> };

export default async function OwnIntakeApplicationPage({ params }: Params) {
  const { roundId, intakeId } = await params;
  const here = `/applications/${encodeURIComponent(roundId)}/${encodeURIComponent(intakeId)}`;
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
      "Your application",
    );
  }
  const db = getAdminDb();
  const page = db
    ? await loadOwnApplicationPage(db, { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null }, roundId, intakeId, new Date()).catch(() => null)
    : null;
  if (!page || page.state === "missing") {
    return shell(
      <Card padding="lg" className={styles.empty}>
        <h2 className={styles.emptyTitle}>{W.NOT_HERE_TITLE}</h2>
        <p className={styles.emptyBody}>{W.NOT_HERE_BODY}</p>
        <Link href="/applications" className={styles.button}>Your applications</Link>
      </Card>,
      "Your application",
    );
  }
  const title = W.applyingFor(page.course, page.term);
  if (page.state === "invited" || page.state === "added") {
    // An invitation to an intake joined by invitation, or a place given by hand: there is no application to read back.
    return shell(<OutcomeSlot termId={roundId} intakeId={intakeId} outcome={page.outcome} />, title);
  }
  if (page.state === "none") {
    return shell(
      <Card padding="lg" className={styles.empty}>
        <h2 className={styles.emptyTitle}>{W.NOT_STARTED_TITLE}</h2>
        <p className={styles.emptyBody}>{W.NOT_STARTED_BODY}</p>
        <Link href={page.applyHref} className={styles.button}>{W.START_IT}</Link>
      </Card>,
      title,
    );
  }
  if (page.state === "started") {
    return shell(
      <>
        <Card padding="lg" className={styles.empty}>
          <h2 className={styles.emptyTitle}>{W.startedLine(page.done, page.total)}</h2>
          {page.closed ? <p className={styles.emptyBody}>{W.STARTED_NOT_SENT}</p> : null}
          {page.closed ? null : (
            <Link href={page.carryOnHref} className={styles.button}>{W.CARRY_ON}</Link>
          )}
        </Card>
        <ReadOnlyAnswers sections={page.sections} />
      </>,
      title,
    );
  }
  const answers = (
    <>
      {page.acceptsAccess ? (
        <Card padding="lg" className={styles.empty}>
          <SentAccessRequirements termId={roundId} intakeId={intakeId} />
        </Card>
      ) : null}
      <h2 className={styles.rowTitle}>{W.YOUR_ANSWERS}</h2>
      <p className={styles.rowBlurb}>{W.SHOWN_AS_SENT}{page.hadWeek ? ` ${W.WEEK_SENT}` : ""}</p>
      <ReadOnlyAnswers about={page.about} sections={page.sections} strays={page.strayAnswers} />
    </>
  );
  // A PLACE NOT GIVEN BACK OR ENDED: the course and its term beside its crest, "You're in" with their name, and the
  // place's own card in the named place, then what they sent. No bar of tabs: nobody on this page has a course yet.
  // Once Send groups has asked them to accept their group, "Your group is ready" over the group's card; a place that
  // named its group keeps "You're in" over it, answered or not.
  if (page.outcome?.kind === "accept" && page.outcome.reply?.answer !== "cannot" && !page.outcome.ended) {
    return (
      <section className={styles.page}>
        <div className="container">
          <header className={styles.hero}>
            <p className={styles.courseLine}>
              <ProgrammeMark shown={page.shownCrest} size={28} />
              <span>{O.courseAndTerm(page.course, page.term)}</span>
            </p>
            <h1 className={styles.title}>{page.outcome.group && !page.outcome.namedGroup ? O.GROUP_READY : O.offerTitle(page.outcome.offer.firstName)}</h1>
          </header>
          <OutcomeSlot termId={roundId} intakeId={intakeId} outcome={page.outcome} />
          {answers}
        </div>
      </section>
    );
  }
  // A PLACE GIVEN BACK OR ENDED (by staff, or by their own leave): what they told us, or that the place has ended, and
  // nothing that says we are still reading or that they are in.
  if (page.outcome?.kind === "accept") {
    return shell(
      <>
        <OutcomeSlot termId={roundId} intakeId={intakeId} outcome={page.outcome} />
        {answers}
      </>,
      title,
    );
  }
  return shell(
    <>
      <Card padding="lg" className={styles.empty}>
        <p className={styles.emptyBody}>{W.sentOn(page.sentLabel, page.keptBack, W.onlyTheCheckLeft(page.confirm))}</p>
        {page.confirm ? <div className={styles.emptyBody}><ConfirmEmailButton target={page.confirm} /></div> : null}
      </Card>
      <OutcomeSlot termId={roundId} intakeId={intakeId} outcome={page.outcome} />
      {answers}
    </>,
    title,
  );
}
