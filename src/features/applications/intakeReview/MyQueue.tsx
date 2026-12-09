"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { QueueRow, QueueView } from "@/lib/applications/intakes/review/project";
import { ordinal } from "@/lib/applications/intakes/review/ordinal";
import type { ReviewPaths } from "./IntakeReviewScreen";
import { loadQueue } from "./reviewClient";
import styles from "./intakeReview.module.css";

/**
 * "My queue": what the caller has left to review, "Review next" (oldest sent
 * first, then the ones sent after the apply-by day), and "Done". Only their
 * own reviews are in it, and no address.
 */

function Row({ row, base }: { row: QueueRow; base: string }) {
  return (
    <li className={styles.person}>
      <Link href={`${base}/${encodeURIComponent(row.uid)}`} className={`${styles.applicant} ${styles.personName}`}>
        {row.name || "No name"}
        <span className={styles.sub}>{row.sentLine}</span>
      </Link>
      {row.place !== null ? <span className={styles.note}>Ranked {ordinal(row.place)}</span> : null}
      {row.mine === "saved" ? <span className={styles.pill}>Saved, not submitted</span> : null}
      {row.mine === "submitted" ? <span className={`${styles.pill} ${styles.pillAccent}`}>Submitted</span> : null}
      {row.decisionSent ? <span className={styles.note}>A decision has been sent</span> : null}
    </li>
  );
}

export default function MyQueue({ paths, initial }: { paths: ReviewPaths; initial: QueueView | null }) {
  const [view, setView] = useState<QueueView | null>(initial);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);

  useEffect(() => {
    // The page drew the whole queue; the first fetch is only for a search, and an emptied search brings the whole queue back.
    if (first.current) {
      first.current = false;
      if (initial) return;
    }
    const wait = setTimeout(async () => {
      try {
        setView((await loadQueue(paths.api, search.trim())).view);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "That did not load.");
      }
    }, search ? 300 : 0);
    return () => clearTimeout(wait);
  }, [search, paths.api, initial]);

  const base = `${paths.page}/applications`;
  const todo = view ? view.rows.filter((row) => row.mine !== "submitted" && !row.decisionSent) : [];
  const done = view ? view.rows.filter((row) => !todo.includes(row)) : [];
  const share = view && view.total > 0 ? Math.round(((view.total - view.left) / view.total) * 100) : 0;

  return (
    <>
      <div className={styles.card}>
        <span className={styles.note}>A reviewer’s view</span>
        <h2 className={styles.cardTitle}>{view ? `My queue · ${view.left} left of ${view.total}` : "My queue"}</h2>
        <div className={styles.bar} role="img" aria-label={`${share} per cent done`}>
          <div className={styles.barFill} style={{ width: `${share}%` }} />
        </div>
        {view?.next ? (
          <Link href={`${base}/${encodeURIComponent(view.next)}`} className={`${styles.view} ${styles.viewOn}`} style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            Review next
          </Link>
        ) : null}
        <span className={styles.note}>Oldest first, then after-the-deadline ones. Flagged ones you raised stay in “Done”.</span>
        <input
          className={styles.search}
          type="search"
          aria-label="Search your queue"
          placeholder="Search names or any answer"
          value={search}
          maxLength={200}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {view && view.total === 0 ? <p className={styles.note}>There are no applications in your queue yet.</p> : null}
      {todo.length > 0 ? (
        <section className={styles.card}>
          <h3 className={styles.cardTitle}>Review next</h3>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            {todo.map((row) => (
              <Row key={row.uid} row={row} base={base} />
            ))}
          </ul>
        </section>
      ) : null}
      {done.length > 0 ? (
        <section className={styles.card}>
          <h3 className={styles.cardTitle}>Done</h3>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            {done.map((row) => (
              <Row key={row.uid} row={row} base={base} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
