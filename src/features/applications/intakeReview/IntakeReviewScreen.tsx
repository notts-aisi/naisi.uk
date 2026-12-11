"use client";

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
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * An intake's Review tab: "All applications", "Reviewers and batches" and
 * "Email by stage" for its deciders (admins and the course's lead), "My queue"
 * for everybody who reviews, a decider included. A reviewer is shown "My queue"
 * alone.
 *
 * The FIRST view is drawn from what the page read on the server, and only
 * until the caller leaves it. Every view opened after that, the first one
 * opened again included, is fetched, so it shows what the server holds now
 * and never what the page first loaded. Every one is chosen for the caller's
 * role on the server, so nothing here decides who may see what.
 */

export type ReviewPaths = {
  /** The API under the intake: `/api/admissions/forms/<term>/programmes/<intake>/review`. */
  api: string;
  /** The page's own address, with no trailing slash. */
  page: string;
};

type View = "all" | "mine" | "batches" | "emails";

export default function IntakeReviewScreen({
  paths,
  role,
  initialQueue,
  initialAll,
  initialSetup,
}: {
  paths: ReviewPaths;
  role: IntakeRole;
  initialQueue: QueueView | null;
  initialAll: AllView | null;
  initialSetup: SetupView | null;
}) {
  const decider = role === "admin" || role === "lead";
  const [view, setView] = useState<View>(decider ? "all" : "mine");
  // The server-drawn copies are the first paint of the first view alone.
  const [left, setLeft] = useState(false);
  const show = (next: View) => {
    setLeft(leftFirstView(left, view, next));
    setView(next);
  };
  const served = <T,>(shown: T | null, own: View): T | null => (usesServedCopy(own, view, left) ? shown : null);
  // The list's filter lives here, so "Make a batch from the filter" is made from what the list shows.
  const [filters, setFilters] = useState<FilterState>(NO_FILTER);
  const tabs: { id: View; label: string }[] = [
    ...(decider ? [{ id: "all" as const, label: "All applications" }] : []),
    { id: "mine", label: "My queue" },
    ...(decider ? [{ id: "batches" as const, label: "Reviewers and batches" }] : []),
    ...(decider ? [{ id: "emails" as const, label: "Email by stage" }] : []),
  ];
  return (
    <ApplicationsRoot className={styles.page}>
      {tabs.length > 1 ? (
        <div className={styles.views} role="group" aria-label="Views">
          {tabs.map((tab) => (
            <HydratedButton
              key={tab.id}
              type="button"
              className={`${styles.view} ${view === tab.id ? styles.viewOn : ""}`}
              aria-pressed={view === tab.id}
              onClick={() => show(tab.id)}
            >
              {tab.label}
            </HydratedButton>
          ))}
        </div>
      ) : null}
      {view === "all" && decider ? <AllApplications paths={paths} initial={served(initialAll, "all")} filters={filters} onFilters={setFilters} admin={role === "admin"} /> : null}
      {view === "mine" ? <MyQueue paths={paths} initial={served(initialQueue, "mine")} /> : null}
      {view === "batches" && decider ? <ReviewersAndBatches paths={paths} initial={served(initialSetup, "batches")} filters={filters} /> : null}
      {view === "emails" && decider ? <StageEmails paths={paths} /> : null}
    </ApplicationsRoot>
  );
}
