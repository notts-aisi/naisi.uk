"use client";

import Link from "next/link";
import { useState } from "react";
import type { IntakeRole } from "@/lib/applications/intakes/access";
import type { AllView, QueueView } from "@/lib/applications/intakes/review/project";
import type { SetupView } from "@/lib/applications/intakes/review/read";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import AllApplications from "./AllApplications";
import MyQueue from "./MyQueue";
import { NOTHING_DRAWN, servedStateFor, usesServedCopy, type Served, type ServedState } from "./servedViews";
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
 * EACH VIEW'S FIRST PAINT is the copy the page read on the server for the
 * address now named (`servedViews.ts`): the page is drawn again on the server
 * whenever the address names another view, while this screen stays, so a
 * change of view reads that view once and fetches nothing more. A copy is
 * drawn once: one handed back again (the router's own, on Back or Forward) is
 * not a reading of now, so the view is fetched, and shows what the server
 * holds now. Every one is chosen for the caller's role on the server, so
 * nothing here decides who may see what. The list's filter is kept here
 * across the views, so "Make a batch from the filter" is made from what the
 * list showed.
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
  servedRead,
  initialQueue,
  initialAll,
  initialSetup,
  flags,
}: {
  paths: ReviewPaths;
  role: IntakeRole;
  /** The intake, handed by the page to an admin alone: All applications draws the admins' flag column from it. */
  flags?: { roundId: string; programmeId: string };
  /** The view the address names, as `reviewViewFor` read it for this reader. */
  view: View;
  /** Which view the page read on the server for this drawing, and that read's id; null when it read none. */
  servedRead: Served | null;
  initialQueue: QueueView | null;
  initialAll: AllView | null;
  initialSetup: SetupView | null;
}) {
  const decider = role === "admin" || role === "lead";
  // A copy the page read for the view now named is that view's first paint, once; a copy drawn before, never.
  const [drawn, setDrawn] = useState<ServedState>(() => servedStateFor(NOTHING_DRAWN, view, servedRead));
  const now = servedStateFor(drawn, view, servedRead);
  if (now !== drawn) setDrawn(now);
  const served = <T,>(shown: T | null, own: View): T | null => (usesServedCopy(own, view, servedRead, now) ? shown : null);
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
      {view === "all" && decider ? (
        <AllApplications paths={paths} initial={served(initialAll, "all")} filters={filters} onFilters={setFilters} admin={role === "admin"} flags={role === "admin" ? flags : undefined} />
      ) : null}
      {view === "mine" ? <MyQueue paths={paths} initial={served(initialQueue, "mine")} /> : null}
      {view === "batches" && decider ? <ReviewersAndBatches paths={paths} initial={served(initialSetup, "batches")} filters={filters} /> : null}
      {view === "emails" && decider ? <StageEmails paths={paths} /> : null}
    </ApplicationsRoot>
  );
}
