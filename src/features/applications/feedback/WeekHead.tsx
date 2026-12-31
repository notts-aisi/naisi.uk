import type { ReactNode } from "react";
import styles from "./feedback.module.css";

/**
 * THE HEAD OF THE WEEK OPEN BELOW THE LINE: "Week 2 · How models learn", the
 * view's line under it, and the view's one press beside it. Nothing when the
 * run has no week with a session.
 */
export default function WeekHead({
  heading,
  line = null,
  phoneLine = null,
  press = null,
}: {
  heading: string | null;
  line?: string | null;
  /** A shorter line drawn in its place on a phone. */
  phoneLine?: string | null;
  press?: ReactNode;
}) {
  if (!heading) return null;
  return (
    <header className={styles.head}>
      <div className={styles.headMain}>
        <h2 className={styles.title}>{heading}</h2>
        {line && <p className={phoneLine ? `${styles.line} ${styles["line--wide"]}` : styles.line}>{line}</p>}
        {phoneLine && <p className={`${styles.line} ${styles["line--phone"]}`}>{phoneLine}</p>}
      </div>
      {press}
    </header>
  );
}
