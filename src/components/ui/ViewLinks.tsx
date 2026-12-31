import Link from "next/link";
import styles from "./ViewLinks.module.css";

export type ViewLink = {
  /** What `current` names this view by. */
  key: string;
  label: string;
  /** A shorter label drawn in its place on a phone, when the full ones do not fit in a row. */
  short?: string;
  /** Every view is its own address. */
  href: string;
  /** A number in a pill after the label. Nothing is drawn when it is left out. */
  count?: number;
};

/**
 * A ROW OF VIEWS OF ONE TAB, EACH ITS OWN ADDRESS: a segmented row of links,
 * the one on screen raised and marked `aria-current="page"`, each with an
 * optional count. A view is a link, so a reload or a shared address opens the
 * same view; a row of views swapped in place is `SegmentedControl`, and the
 * tabs across a page's sections are `SectionTabs`.
 *
 * On a narrow screen the row wraps inside its own width, never the page's,
 * and every link keeps a 44px target. A view given a `short` label draws it
 * in place of its label on a phone (the label stays in the page for a
 * screen reader, as the link's name).
 */
export default function ViewLinks({
  views,
  current,
  ariaLabel,
  className,
}: {
  views: readonly ViewLink[];
  current: string;
  /** Names the set for a screen reader: "Views". */
  ariaLabel: string;
  className?: string;
}) {
  return (
    <nav className={[styles.views, className ?? ""].filter(Boolean).join(" ")} aria-label={ariaLabel}>
      {views.map((view) => {
        const here = view.key === current;
        return (
          <Link key={view.key} href={view.href} className={here ? `${styles.view} ${styles.current}` : styles.view} aria-current={here ? "page" : undefined}>
            {view.short ? (
              <>
                <span className={styles.full}>{view.label}</span>
                <span className={styles.short} aria-hidden="true">
                  {view.short}
                </span>
              </>
            ) : (
              view.label
            )}
            {view.count !== undefined ? <span className={styles.count}>{view.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
