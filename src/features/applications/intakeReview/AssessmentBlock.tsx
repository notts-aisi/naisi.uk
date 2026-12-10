"use client";

import { useState } from "react";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import type { PanelView } from "@/lib/applications/intakes/decide/read";
import { DecideError, runAssessment } from "./decideClient";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * Pangram's check and Claude's read, for an ADMIN: the block is only ever
 * sent to one, so a lead's page has none of it. Each runs only when an admin
 * presses its button on this application, never by itself, and says when it
 * was last run and by whom. Claude's read is a reading aid and never decides.
 */

const when = (iso: string) => formatSiteDate(new Date(iso), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function AssessmentBlock({ api, uid, initial }: { api: string; uid: string; initial: NonNullable<PanelView["assessment"]> }) {
  const [block, setBlock] = useState(initial);
  const [busy, setBusy] = useState<"claude" | "pangram" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(part: "claude" | "pangram") {
    setBusy(part);
    setError(null);
    try {
      setBlock((await runAssessment(api, uid, part)).assessment);
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That could not be run. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={review.card} aria-label="Pangram and Claude, admins only">
      <h2 className={review.cardTitle}>Pangram and Claude · admins only</h2>
      <p className={review.note}>Each runs only when you press its button, on this application alone. Neither decides anything.</p>
      <div className={styles.stack}>
        <div className={styles.row}>
          <strong className={styles.rowName}>Pangram check</strong>
          <HydratedButton type="button" className={styles.outcome} disabled={busy !== null || !block.pangramConfigured} onClick={() => void run("pangram")}>
            {busy === "pangram" ? "Checking…" : block.pangram ? "Check again" : "Run the Pangram check"}
          </HydratedButton>
        </div>
        {!block.pangramConfigured ? <span className={review.note}>Pangram isn’t set up on this site yet.</span> : null}
        {block.pangram ? (
          <div className={styles.stack}>
            <span className={`${styles.rowSub} ${styles.mono}`}>
              Last run {when(block.pangram.at)} by {block.pangram.byName}
            </span>
            {block.pangram.answers.map((answer) => (
              <div key={answer.key} className={styles.row}>
                <span className={styles.rowName}>{answer.question}</span>
                <span className={`${review.pill} ${answer.worthALook ? review.pillWarn : ""}`}>{answer.headline}</span>
                <span className={styles.rowSub}>{answer.words} words</span>
              </div>
            ))}
            {block.pangram.failed.map((failed) => (
              <span key={failed.key} className={review.note}>
                {failed.question}: {failed.reason}
              </span>
            ))}
            {block.pangram.tooShort > 0 ? <span className={review.note}>{block.pangram.tooShort} answer(s) too short to check.</span> : null}
          </div>
        ) : (
          <span className={review.note}>Not run yet.</span>
        )}

        <div className={styles.row}>
          <strong className={styles.rowName}>Claude read</strong>
          <HydratedButton type="button" className={styles.outcome} disabled={busy !== null || !block.claudeConfigured} onClick={() => void run("claude")}>
            {busy === "claude" ? "Reading…" : block.claude ? "Read again" : "Ask Claude for a read"}
          </HydratedButton>
        </div>
        {!block.claudeConfigured ? <span className={review.note}>Claude isn’t set up on this site yet.</span> : null}
        {block.claude ? (
          <div className={styles.stack}>
            <span className={`${styles.rowSub} ${styles.mono}`}>
              Last run {when(block.claude.at)} by {block.claude.byName}
              {block.claude.outOfDate ? ". The application has changed since." : ""}
            </span>
            <strong>{block.claude.lean}</strong>
            <span>{block.claude.leanReason}</span>
            <span>{block.claude.summary}</span>
            {block.claude.strengths.length > 0 ? <span>Strengths: {block.claude.strengths.join(" ")}</span> : null}
            {block.claude.concerns.length > 0 ? <span>Concerns: {block.claude.concerns.join(" ")}</span> : null}
          </div>
        ) : (
          <span className={review.note}>Not run yet.</span>
        )}
      </div>
      {error ? <p className={review.error} role="alert">{error}</p> : null}
    </section>
  );
}
