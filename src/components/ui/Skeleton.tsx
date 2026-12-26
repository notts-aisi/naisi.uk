import styles from "./Skeleton.module.css";

type Props = {
  /** Width of the whole block. Lines fill it (the last of several runs short). */
  width?: string;
  /** Height of each line. */
  height?: string;
  radius?: string;
  lines?: number;
  ariaLabel?: string;
};

/**
 * Loading placeholder for client-listener surfaces. Size it to match the
 * layout it stands in for — a skeleton that doesn't match its real content
 * costs a reflow the moment data arrives, which is the shift it exists to
 * prevent.
 *
 * The wrapper is the live region: one `role="status"` per placeholder with a
 * visually-hidden label, so a screen reader hears "Loading…" once rather than
 * a bar per line.
 */
export default function Skeleton({
  width = "100%",
  height = "1rem",
  radius = "var(--radius-md)",
  lines = 1,
  ariaLabel = "Loading…",
}: Props) {
  const count = Math.max(1, Math.floor(lines));
  return (
    <div className={styles.root} role="status" style={{ width }}>
      <span className={styles.label}>{ariaLabel}</span>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={i === count - 1 && count > 1 ? `${styles.bar} ${styles.short}` : styles.bar}
          style={{ height, borderRadius: radius }}
        />
      ))}
    </div>
  );
}

/** Widths that vary row to row, so a list of placeholders reads as a list. */
const ROW_MAIN = ["34%", "46%", "28%", "40%"];
const ROW_END = ["18%", "14%", "18%", "12%"];

type RowsProps = {
  /** How many rows stand in. */
  rows?: number;
  /** A round shape at the start of each row, where a person's initials will be. */
  avatar?: boolean;
  /** What is loading, for a screen reader: "Loading people". */
  ariaLabel?: string;
};

/**
 * LOADING, ONE WAY, FOR A LIST: the list's shape stands in until its words
 * arrive. Each row is a round shape where the initials go, a bar where the
 * name goes, and a short bar at the end where the figures go, on the row's
 * own hairline, so nothing moves when the real rows land.
 *
 * One live region for the whole list, as `Skeleton` has, so a screen reader
 * hears what is loading once.
 */
export function SkeletonRows({ rows = 3, avatar = true, ariaLabel = "Loading…" }: RowsProps) {
  const count = Math.max(1, Math.floor(rows));
  return (
    <div className={styles.rows} role="status">
      <span className={styles.label}>{ariaLabel}</span>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={styles.row} aria-hidden="true">
          {avatar && <span className={`${styles.bar} ${styles.dot}`} />}
          <span className={`${styles.bar} ${styles.line}`} style={{ width: ROW_MAIN[i % ROW_MAIN.length] }} />
          <span className={styles.grow} />
          <span className={`${styles.bar} ${styles.line}`} style={{ width: ROW_END[i % ROW_END.length] }} />
        </span>
      ))}
    </div>
  );
}
