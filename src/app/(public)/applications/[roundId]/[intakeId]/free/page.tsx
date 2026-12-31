import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Card from "@/components/ui/Card";
import ProgrammeMark from "@/components/ProgrammeMark";
import ConfirmFree from "@/features/applications/applyIntake/ConfirmFree";
import { FREE_CONFIRM_TITLE, FREE_CONFIRM_TITLE_NO_TIMES, sessionLine } from "@/features/applications/applyIntake/freeWords";
import * as O from "@/features/applications/applyIntake/outcomeWords";
import * as W from "@/features/applications/applyIntake/words";
import freeStyles from "@/features/applications/applyIntake/free.module.css";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import { loadFreeConfirmPage } from "@/lib/applications/intakes/apply/freePage";
import { hasTimesOnFile } from "@/lib/applications/intakes/apply/timesOnFile";
import { freeConfirmPath } from "@/lib/applications/intakes/apply/placing";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import styles from "../../../applications.module.css";

/**
 * `/applications/<term>/<course>/free`: "Is this still when you're free?",
 * for somebody holding a place on one course of a term, about their own week
 * and the campuses they can get to, before they are placed in a group; "When
 * are you free?" for somebody with no times on file (`hasTimesOnFile`, the
 * question the email that links here asks too).
 *
 * It is the signed-in person's own, and theirs only while they hold a place
 * on that course for placing, or a standing as a facilitator of its run that
 * has not ended (`loadFreeConfirmPage`, asked of their own session): anybody else, and
 * anybody whose place has ended or was never said yes to, is given the
 * application pages' own answer that there is nothing here. Signed out, it
 * sends them to sign in and back. A view-as session sees the notice and
 * nothing of the member's is read.
 *
 * It reads only the person's own records and the course's (see the loader),
 * and hands its client part fields, never a document. "Yes, this is right"
 * goes through the person's own route, `POST /api/availability/usual/right`.
 * Nothing on it emails anybody.
 *
 * In `(public)` for the application pages' reason (a pending account must
 * reach it), and under `/applications`, which `src/proxy.ts` protects.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "When you’re free", robots: { index: false, follow: true } };

type Params = { params: Promise<{ roundId: string; intakeId: string }> };

export default async function ConfirmFreePage({ params }: Params) {
  const { roundId, intakeId } = await params;
  const here = freeConfirmPath(roundId, intakeId);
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
  const page =
    db && user.role !== "rejected" ? await loadFreeConfirmPage(db, user.uid, roundId, intakeId, new Date(), user).catch(() => null) : null;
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

  const line = sessionLine(page.session.minutes, page.session.mode);
  return (
    <section className={styles.page}>
      <div className="container">
        <header className={styles.hero}>
          <p className={styles.courseLine}>
            <ProgrammeMark shown={page.shownCrest} size={28} />
            <span>{O.courseAndTerm(page.courseName, page.term)}</span>
          </p>
          <h1 className={styles.title}>{hasTimesOnFile(page.usual) ? FREE_CONFIRM_TITLE : FREE_CONFIRM_TITLE_NO_TIMES}</h1>
          {line ? <p className={freeStyles.lede}>{line}</p> : null}
        </header>
        <div className={freeStyles.form}>
          <ConfirmFree
            usual={page.usual}
            campuses={page.campuses}
            applicationWeek={page.applicationWeek}
            placeBy={page.placeBy}
            confirmedOn={page.confirmedOn}
          />
        </div>
      </div>
    </section>
  );
}
