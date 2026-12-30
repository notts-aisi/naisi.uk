import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Card from "@/components/ui/Card";
import ProgrammeMark from "@/components/ProgrammeMark";
import GroupAskForm from "@/features/applications/applyIntake/GroupAskForm";
import * as O from "@/features/applications/applyIntake/outcomeWords";
import * as W from "@/features/applications/applyIntake/words";
import askStyles from "@/features/applications/applyIntake/groupAsk.module.css";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import { groupAskHref, groupAskRoute } from "@/lib/applications/intakes/apply/groupAnswer";
import * as A from "@/lib/applications/intakes/apply/groupAskWords";
import { loadGroupAskPage } from "@/lib/applications/intakes/apply/groupAskStore";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import styles from "../../../applications.module.css";

/**
 * `/applications/<term>/<course>/different-group`: "Which groups could you
 * make?", for somebody Send groups asked to accept their group, who would
 * rather another. Every other group of the course that still meets, each
 * with its day and time, name, campus and places left (a full one can still
 * be ticked), an optional line, and "Send my ask"; once sent, the day they
 * asked and that their place is safe.
 *
 * It is the signed-in person's own, and theirs only while they are asked
 * about their group, or hold an offer that names a group and is not
 * answered yet, whose "Send my ask" here accepts the place
 * (`loadGroupAskPage`; opening the page writes nothing): anybody else, and anybody whose
 * place has ended or was given back, is given the application pages' own
 * answer that there is nothing here. Signed out, it sends them to sign in
 * and back. A view-as session sees the notice and nothing of the member's is
 * read.
 *
 * It reads only the person's own records and the course's counts (see the
 * loader), and hands its client part fields, never a document. "Send my
 * ask" goes through the person's own route; nothing on this page emails
 * anybody.
 *
 * In `(public)` for the application pages' reason (a pending account must
 * reach it), and under `/applications`, which `src/proxy.ts` protects.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: A.A_DIFFERENT_GROUP, robots: { index: false, follow: true } };

type Params = { params: Promise<{ roundId: string; intakeId: string }> };

export default async function GroupAskPage({ params }: Params) {
  const { roundId, intakeId } = await params;
  const here = groupAskHref(roundId, intakeId);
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
  const page = db && user.role !== "rejected" ? await loadGroupAskPage(db, user.uid, roundId, intakeId, new Date()).catch(() => null) : null;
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

  // THE WAY BACK, built here where it is drawn, from this page's own params under a fixed path on this site (the
  // person's own application page, as `ownApplicationPath` says it): never an address read from anywhere else.
  const back = `/applications/${encodeURIComponent(roundId)}/${encodeURIComponent(intakeId)}`;
  return (
    <section className={styles.page}>
      <div className="container">
        <header className={styles.hero}>
          <Link href={back} className={askStyles.back}>
            {page.fromOffer ? A.BACK_TO_YOUR_OFFER : A.BACK_TO_YOUR_GROUP}
          </Link>
          <p className={styles.courseLine}>
            <ProgrammeMark shown={page.shownCrest} size={28} />
            <span>{O.courseAndTerm(page.courseName, page.term)}</span>
          </p>
          {/* Once asked, the page no longer asks which groups: it says the ask went, under the tab's own title. */}
          <h1 className={styles.title}>{page.state === "ask" ? A.WHICH_GROUPS : A.A_DIFFERENT_GROUP}</h1>
          {page.state === "ask" ? <p className={askStyles.lede}>{A.weGaveYou(page.given.name, page.given.when)}</p> : null}
        </header>
        {page.state === "open" ? (
          <p className={askStyles.asked} role="status">
            {A.askedOn(page.askedOn)}
          </p>
        ) : page.state === "none" ? (
          // Reached by its address with no other group that meets: one line where the form would be, and the way back.
          <p className={askStyles.asked}>
            {A.NO_OTHER_GROUP}{" "}
            <Link href={back}>{page.fromOffer ? A.BACK_TO_YOUR_OFFER : A.BACK_TO_YOUR_GROUP}</Link>
          </p>
        ) : (
          <GroupAskForm
            rows={page.rows}
            route={groupAskRoute(roundId, intakeId)}
            // From an offer that named their group: the offer's two lines.
            note={page.fromOffer ? { title: A.SENDING_ACCEPTS, body: A.offerAskNote(page.leads) } : { title: null, body: A.groupAskNote(page.leads) }}
          />
        )}
      </div>
    </section>
  );
}
