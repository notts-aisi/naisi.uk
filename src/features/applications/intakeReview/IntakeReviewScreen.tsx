"use client";

import Link from "next/link";
import { useState } from "react";
import type { IntakeRole } from "@/lib/applications/intakes/access";
import type { AllView, QueueView } from "@/lib/applications/intakes/review/project";
import type { SetupView } from "@/lib/applications/intakes/review/read";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import AllApplications from "./AllApplications";
import MyQueue from "./MyQueue";
import { leftFirstView, usesServedCopy } from "./servedViews";
import { NO_FILTER, type FilterState } from "./filterState";
import ReviewersAndBatches from "./ReviewersAndBatches";
import StageEmails from "./StageEmails";
import styles from "./intakeReview.module.css";
import { REVIEWERS_AND_BATCHES, type ReviewView as View } from "./viewsRow";

/**
 * An intake's Review page: "All applications", "Reviewers and batches" and
 * "Email by stage" for its deciders (admins and the course's lead), "My queue"
 * (the row's "To review") for everybody who reviews, a decider included. A
 * reviewer is shown "My queue" alone.
 *
 * EACH VIEW IS AN ADDRESS (`review?view=`), so a reload or a link opens the
 * same view: the page reads which from the address, for the caller's role
 * (`reviewViewFor`), and hands it in. The row of views above is the page's,
 * links all of them (`ApplicationsViews`); "Reviewers and batches" is reached
 * from the head of All applications.
 *
 * The FIRST view is drawn from what the page read on the server, and only
 * until the caller leaves it. Every view opened after that, the first one
 * opened again included, is fetched, so it shows what the server holds now
 * and never what the page first loaded. Every one is chosen for the caller's
 * role on the server, so nothing here decides who may see what. The list's
 * filter is kept here across the views, so "Make a batch from the filter" is
 * made from what the list showed.
 */

export type ReviewPaths = {
  /** The API under the intake: `/api/admissions/forms/<term>/programmes/<intake>/review`. */
  api: string;
  /** The page's own address, with no trailing slash. */
  page: string;
};

export default function IntakeReviewScreen({
  paths,
  role,
  view,
  initialQueue,
  initialAll,
  initialSetup,
}: {
  paths: ReviewPaths;
  role: IntakeRole;
  /** The view the address names, as `reviewViewFor` read it for this reader. */
  view: View;
  initialQueue: QueueView | null;
  initialAll: AllView | null;
  initialSetup: SetupView | null;
}) {
  const decider = role === "admin" || role === "lead";
  // The server-drawn copies are the first paint of the first view alone: once the address names another view, never.
  const [first] = useState<View>(view);
  const [left, setLeft] = useState(false);
  const away = leftFirstView(left, first, view);
  if (away !== left) setLeft(away);
  const served = <T,>(shown: T | null, own: View): T | null => (usesServedCopy(own, view, away) ? shown : null);
  // The list's filter lives here, so "Make a batch from the filter" is made from what the list shows.
  const [filters, setFilters] = useState<FilterState>(NO_FILTER);
  return (
    <ApplicationsRoot className={styles.page}>
      {view === "all" && decider ? (
        <p className={styles.headLinks}>
          <Link href={`${paths.page}?view=batches`} className={styles.headLink}>
            {REVIEWERS_AND_BATCHES}
          </Link>
        </p>
      ) : null}
      {view === "all" && decider ? <AllApplications paths={paths} initial={served(initialAll, "all")} filters={filters} onFilters={setFilters} admin={role === "admin"} /> : null}
      {view === "mine" ? <MyQueue paths={paths} initial={served(initialQueue, "mine")} /> : null}
      {view === "batches" && decider ? <ReviewersAndBatches paths={paths} initial={served(initialSetup, "batches")} filters={filters} /> : null}
      {view === "emails" && decider ? <StageEmails paths={paths} /> : null}
    </ApplicationsRoot>
  );
}
