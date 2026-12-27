import ViewLinks from "@/components/ui/ViewLinks";
import { applicationsViewLinks, type ApplicationsView, type ApplicationsViewCounts } from "./viewsRow";
import styles from "./intakeReview.module.css";

/**
 * THE ROW OF VIEWS AT THE HEAD OF EACH PAGE OF AN INTAKE'S APPLICATIONS TAB,
 * for its deciders: the six, in their one order, each a link
 * (`applicationsViewLinks`), the view on screen marked. Drawn by the pages
 * themselves (Review, Ready to send, Offers and the Application form), which
 * know which view they are and read the numbers for their reader. A reviewer
 * is drawn none.
 */
export default function ApplicationsViews({
  roundId,
  programmeId,
  current,
  counts,
}: {
  roundId: string;
  programmeId: string;
  current: ApplicationsView;
  counts: ApplicationsViewCounts;
}) {
  const base = `/admin/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  return <ViewLinks className={styles.applicationsViews} ariaLabel="Views" current={current} views={applicationsViewLinks(base, counts)} />;
}
