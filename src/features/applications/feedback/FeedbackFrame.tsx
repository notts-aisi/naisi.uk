import Link from "next/link";
import type { ReactNode } from "react";
import Chip from "@/components/ui/Chip";
import ViewLinks from "@/components/ui/ViewLinks";
import type { FeedbackFrameView } from "@/lib/surveys/feedbackTab/frame";
import { FEEDBACK_WORDS } from "@/lib/surveys/feedbackTab/words";
import styles from "./feedback.module.css";

/**
 * THE FRAME OF AN INTAKE'S FEEDBACK TAB: the switch between its three views
 * (each its own address, the kit's `ViewLinks`, shorter labels on a phone),
 * the line of weeks (one tile a week, each a link to that week on the view on
 * screen, the open one marked `aria-current`), then the view's own week.
 *
 * A server component, drawn from what the server worked out (`frameOf`):
 * nothing here decides what a reader may see. The row of weeks scrolls
 * inside itself when it is wider than the page, never the page.
 */
export default function FeedbackFrame({ frame, children }: { frame: FeedbackFrameView; children: ReactNode }) {
  return (
    <div className={styles.tab}>
      <ViewLinks
        ariaLabel={FEEDBACK_WORDS.switchLabel}
        current={frame.view}
        views={frame.views.map((view) => ({ key: view.key, label: view.label, short: view.short, href: view.href }))}
      />
      {frame.tiles.length > 0 && (
        <nav className={styles.weeks} aria-label={FEEDBACK_WORDS.weeksLabel}>
          <ul className={styles.weekRow}>
            {frame.tiles.map((tile) => (
              <li key={tile.weekNumber} className={styles.weekItem}>
                <Link
                  href={tile.href}
                  className={tile.open ? `${styles.week} ${styles.weekOpen}` : styles.week}
                  aria-current={tile.open ? "page" : undefined}
                >
                  <span className={styles.weekTop}>
                    <span className={styles.weekName}>{tile.label}</span>
                    {tile.marks.map((mark) => (
                      <Chip key={mark.words} tone={mark.tone} size="sm">
                        {mark.words}
                      </Chip>
                    ))}
                  </span>
                  {tile.opens && <span className={styles.weekLine}>{tile.opens}</span>}
                  {tile.answered && <span className={styles.weekLine}>{tile.answered}</span>}
                  {tile.reports && <span className={styles.weekLine}>{tile.reports}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {children}
    </div>
  );
}
