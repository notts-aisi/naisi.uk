import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BackIcon } from "@/features/applications/apply/icons";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import kit from "@/features/applications/kit/kit.module.css";
import statusStyles from "@/features/applications/status/status.module.css";
import styles from "@/features/applications/availability/availability.module.css";
import WhenYoureFreePage from "@/features/applications/availability/WhenYoureFreePage";
import { FREE_WORDS } from "@/features/applications/availability/words";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import { viewOf } from "@/lib/applications/availability/model";
import { readOwnAvailability } from "@/lib/applications/availability/store";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "When you're free": the signed-in person's own usual week, and any one
 * week's changes from it.
 *
 * ## Why it lives in `(public)` and not `(app)`
 *
 * The same reason `/applications` does: somebody who has sent an application
 * and whose account is still waiting for approval is a `pending` account, and
 * `(app)/layout.tsx` sends a pending account to `/pending-approval`. They are
 * exactly the people who must be able to say when they are free, so the page
 * sits beside the application pages and is reached from `/profile` by a
 * member. It is in `src/proxy.ts`'s protected prefixes (it is nothing but one
 * account's own record), and it still asks for the session itself.
 *
 * A view-as session is shown the view-as notice and no week: the record is
 * its owner's.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "When you’re free", robots: { index: false } };

export default async function WhenYoureFreeRoute() {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/profile/availability")}`);
  if (user.role === "rejected") redirect("/");
  const root = `${statusStyles.vars} ${statusStyles.root}`;

  if (markerIsLive(await getImpersonator(), user.uid)) {
    return (
      <ApplicationsRoot className={root}>
        <div className={statusStyles.shell}>
          <div className={statusStyles.column}>
            <h1 className={statusStyles.title}>{VIEW_AS_NOTICE.title}</h1>
            <div className={`${statusStyles.card} ${statusStyles.body}`}>
              <p>{VIEW_AS_NOTICE.body}</p>
            </div>
          </div>
        </div>
      </ApplicationsRoot>
    );
  }

  const db = getAdminDb();
  const record = db ? await readOwnAvailability(db, user.uid) : null;
  const back = user.role === "pending" ? "/applications" : "/profile";

  return (
    <ApplicationsRoot className={root}>
      <div className={styles.shell}>
        <div className={statusStyles.bar}>
          <Link href={back} className={statusStyles.back}>
            <BackIcon size={20} />
            <span>{user.role === "pending" ? "Your applications" : "Profile"}</span>
          </Link>
        </div>
        <div className={styles.column}>
          <div>
            <div className={`${kit.mono} ${styles.eyebrow}`}>Profile · {FREE_WORDS.title}</div>
            <h1 className={styles.title}>{FREE_WORDS.title}</h1>
          </div>
          <p className={styles.intro}>{FREE_WORDS.intro}</p>
          {record ? (
            <WhenYoureFreePage initial={viewOf(record, new Date())} />
          ) : (
            <p role="alert">{FREE_WORDS.loadFailed}</p>
          )}
        </div>
      </div>
    </ApplicationsRoot>
  );
}
