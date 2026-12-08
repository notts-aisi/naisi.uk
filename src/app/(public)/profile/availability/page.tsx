import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import kit from "@/features/applications/kit/kit.module.css";
import statusStyles from "@/features/applications/status/status.module.css";
import styles from "@/features/applications/availability/availability.module.css";
import WhenYoureFreePage from "@/features/applications/availability/WhenYoureFreePage";
import { FREE_WORDS } from "@/features/applications/availability/words";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import { viewOf } from "@/lib/applications/availability/model";
import { readOwnAvailabilityState } from "@/lib/applications/availability/store";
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
  let state: Awaited<ReturnType<typeof readOwnAvailabilityState>> | null = null;
  try {
    state = db ? await readOwnAvailabilityState(db, user.uid) : null;
  } catch (err) {
    // A read that fails draws the page's own line, never a 500.
    console.error("[availability] page read failed", err);
  }
  const pending = user.role === "pending";
  const back = { href: pending ? "/applications" : "/profile", label: pending ? "Your applications" : "Profile" };

  return (
    <ApplicationsRoot className={root}>
      <div className={styles.shell}>
        <div className={styles.column}>
          <div>
            <div className={`${kit.mono} ${styles.eyebrow}`}>Profile · {FREE_WORDS.title}</div>
            <h1 className={styles.title}>{FREE_WORDS.title}</h1>
          </div>
          {state ? (
            <>
              <p className={styles.intro}>{state.exists ? FREE_WORDS.intro : FREE_WORDS.introNoRecord}</p>
              <WhenYoureFreePage initial={viewOf(state.record, new Date(), state.exists)} back={back} />
            </>
          ) : (
            <p role="alert">{FREE_WORDS.loadFailed}</p>
          )}
        </div>
      </div>
    </ApplicationsRoot>
  );
}
