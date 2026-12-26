import styles from "./AdminsOnly.module.css";

/**
 * A SMALL LOCK AND "Admins only", beside the heading of something only admins
 * may read: a card, a page, a dialog, a column. The words carry the meaning;
 * the lock is decoration and is hidden from assistive technology.
 *
 * Inline, so it sits on a heading's line and wraps under it on a narrow
 * screen. It says who reads what it marks; it is not a control.
 */
export default function AdminsOnly({ className }: { className?: string }) {
  return (
    <span className={className ? `${styles.mark} ${className}` : styles.mark}>
      <svg
        className={styles.lock}
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      Admins only
    </span>
  );
}
