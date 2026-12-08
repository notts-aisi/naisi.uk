"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Select from "@/components/ui/Select";
import type { StageName } from "@/lib/applications/intakes/review/model";
import { STAGE_LABEL, STAGE_NAMES, LEANS, LEAN_LABEL } from "@/lib/applications/intakes/review/model";
import type { AllRow, AllView } from "@/lib/applications/intakes/review/project";
import type { ReviewPaths } from "./IntakeReviewScreen";
import { loadAll } from "./reviewClient";
import styles from "./intakeReview.module.css";

/**
 * The deciders' list of an intake's applications: the stage tiles, the
 * filters, the search (run on the server, over names, addresses and every
 * answer), "Flagged" with its count, and the table. A started application
 * shows how many sections it has and nothing to review. The table scrolls
 * inside its own box.
 */

type FilterState = { stage: string; batch: string; lean: string; score: string; late: string; ranked: string; flagged: boolean; q: string };
const NONE: FilterState = { stage: "", batch: "", lean: "", score: "", late: "", ranked: "", flagged: false, q: "" };

function queryOf(f: FilterState): string {
  const params = new URLSearchParams();
  if (f.stage) params.set("stage", f.stage);
  if (f.batch) params.set("batch", f.batch);
  if (f.lean) params.set("lean", f.lean);
  if (f.score) params.set("score", f.score);
  if (f.late) params.set("late", "1");
  if (f.ranked) params.set("ranked", f.ranked);
  if (f.flagged) params.set("flagged", "1");
  if (f.q.trim()) params.set("q", f.q.trim());
  const text = params.toString();
  return text ? `&${text}` : "";
}

function RowView({ row, base }: { row: AllRow; base: string }) {
  return (
    <tr>
      <td>
        <Link href={`${base}/${encodeURIComponent(row.uid)}`} className={styles.applicant}>
          {row.name || "No name"}
        </Link>
        <span className={styles.sub}>{row.sentLine}</span>
      </td>
      <td>{row.stageLabel}</td>
      <td>{row.stage === "started" ? <span className={styles.muted}>—</span> : `${row.reviews.done} of ${row.reviews.needed}`}</td>
      <td className={styles.score}>{row.score ?? "—"}</td>
      <td>{row.leans.map((lean) => `${lean.label}${lean.count > 1 ? ` ×${lean.count}` : ""}`).join(" · ")}</td>
      <td>
        {row.flags.map((flag, at) => (
          <span key={at} className={`${styles.pill} ${flag.kind === "standout" ? styles.pillStandout : styles.pillWorrying}`} title={`${flag.by}: ${flag.reason}`}>
            {flag.label}
          </span>
        ))}
      </td>
      <td className={styles.note}>{row.tags.join(" · ")}</td>
      <td>
        {row.decision ? (
          <span className={`${styles.pill} ${row.decision.tone === "warn" ? styles.pillWarn : row.decision.tone === "accent" ? styles.pillAccent : ""}`}>{row.decision.label}</span>
        ) : (
          <span className={styles.muted}>—</span>
        )}
      </td>
    </tr>
  );
}

export default function AllApplications({ paths, initial }: { paths: ReviewPaths; initial: AllView | null }) {
  const [filters, setFilters] = useState<FilterState>(NONE);
  const [view, setView] = useState<AllView | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);

  const fetchNow = useCallback(
    async (next: FilterState) => {
      try {
        setView((await loadAll(paths.api, queryOf(next))).view);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "That did not load.");
      }
    },
    [paths.api],
  );

  useEffect(() => {
    // The page drew the unfiltered list; the first fetch is only for a change.
    if (first.current && initial) {
      first.current = false;
      return;
    }
    first.current = false;
    const wait = setTimeout(() => void fetchNow(filters), filters.q ? 300 : 0);
    return () => clearTimeout(wait);
  }, [filters, fetchNow, initial]);

  const set = (patch: Partial<FilterState>) => setFilters((current) => ({ ...current, ...patch }));
  const counts = view?.counts;

  return (
    <>
      <div className={styles.tiles}>
        {STAGE_NAMES.map((stage: StageName) => (
          <button
            key={stage}
            type="button"
            className={`${styles.tile} ${filters.stage === stage ? styles.tileOn : ""}`}
            aria-pressed={filters.stage === stage}
            onClick={() => set({ stage: filters.stage === stage ? "" : stage })}
          >
            <span className={styles.tileNumber}>{counts ? counts[stage] : "—"}</span>
            <span className={styles.tileLabel}>{STAGE_LABEL[stage]}</span>
          </button>
        ))}
      </div>

      <div className={styles.tools}>
        <input
          className={styles.search}
          type="search"
          aria-label="Search"
          placeholder="Search names, emails or any answer"
          value={filters.q}
          maxLength={200}
          onChange={(event) => set({ q: event.target.value })}
        />
        <Select className={styles.filter} aria-label="Stage" value={filters.stage} onChange={(e) => set({ stage: e.target.value })}>
          <option value="">Stage</option>
          {STAGE_NAMES.map((stage) => (
            <option key={stage} value={stage}>
              {STAGE_LABEL[stage]}
            </option>
          ))}
        </Select>
        <Select className={styles.filter} aria-label="Batch" value={filters.batch} onChange={(e) => set({ batch: e.target.value })}>
          <option value="">Batch</option>
          {(view?.batches ?? []).map((batch) => (
            <option key={batch.id} value={batch.id}>
              {batch.label}
            </option>
          ))}
          <option value="none">In no batch</option>
        </Select>
        <Select className={styles.filter} aria-label="Lean" value={filters.lean} onChange={(e) => set({ lean: e.target.value })}>
          <option value="">Lean</option>
          {LEANS.map((lean) => (
            <option key={lean} value={lean}>
              {LEAN_LABEL[lean]}
            </option>
          ))}
        </Select>
        <Select className={styles.filter} aria-label="Score" value={filters.score} onChange={(e) => set({ score: e.target.value })}>
          <option value="">Score</option>
          <option value="high">4 and over</option>
          <option value="mid">3 to under 4</option>
          <option value="low">Under 3</option>
          <option value="none">Not scored</option>
        </Select>
        <Select className={styles.filter} aria-label="After the deadline" value={filters.late} onChange={(e) => set({ late: e.target.value })}>
          <option value="">After the deadline</option>
          <option value="1">Only after the deadline</option>
        </Select>
        <Select className={styles.filter} aria-label="Ranked" value={filters.ranked} onChange={(e) => set({ ranked: e.target.value })}>
          <option value="">Ranked</option>
          <option value="1">1st</option>
          <option value="2">2nd</option>
          <option value="3">3rd</option>
          <option value="none">Not ranked</option>
        </Select>
        <button
          type="button"
          className={`${styles.flaggedPill} ${filters.flagged ? styles.flaggedOn : ""}`}
          aria-pressed={filters.flagged}
          onClick={() => set({ flagged: !filters.flagged })}
        >
          Flagged · {view?.flaggedCount ?? 0}
        </button>
      </div>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <div className={styles.tableBox}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Applicant</th>
              <th>Stage</th>
              <th>Reviews</th>
              <th>Score</th>
              <th>Leans</th>
              <th>Flags</th>
              <th>Notes</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {(view?.rows ?? []).map((row) => (
              <RowView key={row.uid} row={row} base={`${paths.page}/applications`} />
            ))}
            {view && view.rows.length === 0 ? (
              <tr>
                <td colSpan={8} className={styles.muted}>
                  {view.total === 0 ? "Nobody has started an application to this course yet." : "No application matches those filters."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Admins and this course’s lead see this whole list. Reviewers see only “My queue”: their batch, their own scores, never anyone else’s scores, leans or flags.
      </p>
    </>
  );
}
