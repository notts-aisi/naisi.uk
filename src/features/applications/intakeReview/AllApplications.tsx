"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Select from "@/components/ui/Select";
import { FlagColumnHeading, FlagFilters, FlagMarkCell, FlagsProblem, NotOfferedStrip, holdsKind, useApplicationsFlags, type FlagCourseIds } from "@/features/admin/flags/CourseFlags";
import { FLAG_LIST_FOOT } from "@/features/admin/flags/courseFlagWords";
import type { ListedStage } from "@/lib/applications/intakes/review/model";
import {
  ADMIN_LETS_THROUGH,
  LET_THROUGH,
  LET_THROUGH_ANYWAY,
  LET_THROUGH_ANYWAY_NOTE,
  NOT_CONFIRMED_YET,
  STAGE_LABEL,
  STAGE_NAMES,
  LEANS,
  LEAN_LABEL,
  WAITING_LEDE,
  waitingHeading,
} from "@/lib/applications/intakes/review/model";
import { own } from "@/lib/applications/keys";
import { ordinal } from "@/lib/applications/intakes/review/ordinal";
import type { AllRow, AllView } from "@/lib/applications/intakes/review/project";
import type { ReviewPaths } from "./IntakeReviewScreen";
import { type FilterState, queryOf } from "./filterState";
import { useAccessMarkers } from "./useAccessMarkers";
import { ReviewError, letThrough, loadAll } from "./reviewClient";
import styles from "./intakeReview.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * The deciders' list of an intake's applications: the stage tiles, the
 * filters, the search (run on the server, over names, addresses and every
 * answer), "Flagged" with its count, and the table. A started application
 * shows how many sections it has and nothing to review. The table scrolls
 * inside its own box.
 *
 * FOR AN ADMIN ALONE (`flags`, handed only to an admin): the admins' own
 * flags, apart from the reviewers' Flags column above. A last column "Flag",
 * "Prioritised" and "Deprioritised" on a row of their own, which pick out
 * rows the list already holds, and a strip above when anybody prioritised has
 * not been offered a place (`@/features/admin/flags/CourseFlags`). None of it
 * is drawn until the column has answered for the list on screen, and the
 * column is asked again each time the list is fetched again. For anybody else
 * none of it is drawn or asked for.
 */

function RowView({ row, base, marker, flag }: { row: AllRow; base: string; marker: string | null; flag?: ReactNode }) {
  return (
    <tr>
      <td>
        <Link href={`${base}/${encodeURIComponent(row.uid)}`} className={styles.applicant}>
          {row.name || "No name"}
        </Link>
        <span className={styles.sub}>{row.sentLine}</span>
        {marker ? <span className={styles.sub}>{marker}</span> : null}
      </td>
      <td>{row.stageLabel}</td>
      <td>{row.stage === "invited" ? <span className={styles.muted}>Awaiting their answer</span> : row.stage === "started" ? <span className={styles.muted}>Not sent</span> : `${row.reviews.done} of ${row.reviews.needed}`}</td>
      <td className={styles.score}>{row.score ?? <span className={styles.muted}>Not scored</span>}</td>
      <td>{row.leans.map((lean) => `${lean.label}${lean.count > 1 ? ` ×${lean.count}` : ""}`).join(" · ")}</td>
      <td>
        {row.flags.map((flag, at) => (
          <span key={at}>
            <span className={`${styles.pill} ${flag.kind === "standout" ? styles.pillStandout : styles.pillWorrying}`}>{flag.label}</span>
            <span className={styles.sub}>
              {flag.by}: {flag.reason}
            </span>
          </span>
        ))}
      </td>
      <td className={styles.note}>{row.tags.join(" · ")}</td>
      <td>
        {row.decision ? (
          <span className={`${styles.pill} ${row.decision.tone === "warn" ? styles.pillWarn : row.decision.tone === "accent" ? styles.pillAccent : ""}`}>{row.decision.label}</span>
        ) : (
          <span className={styles.muted}>None</span>
        )}
      </td>
      {flag !== undefined ? <td>{flag}</td> : null}
    </tr>
  );
}

/**
 * "Sent, waiting for a check": applications kept out of review until an admin lets them through. Drawn for the
 * deciders only (an admin and the course's lead); only an admin gets the button, and a lead is told who does.
 */
function WaitingBlock({ waiting, api, onChanged }: { waiting: AllView["waiting"]; api: string; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The row whose questions changed since it was sent: its second step is offered under it.
  const [changedUid, setChangedUid] = useState<string | null>(null);
  if (waiting.count === 0) return null;
  async function let_(uid: string, anyway = false) {
    setBusy(uid);
    setNote(null);
    try {
      await letThrough(api, uid, anyway);
      setChangedUid(null);
      onChanged();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That did not work.");
      setChangedUid(err instanceof ReviewError && err.noLongerFits ? uid : null);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className={styles.waiting} aria-labelledby="waiting-title">
      <h2 id="waiting-title" className={styles.waitingTitle}>
        {waitingHeading(waiting.count, waiting.ready)}
      </h2>
      <p className={styles.note}>{WAITING_LEDE}</p>
      {waiting.canLetThrough ? null : <p className={styles.note}>{ADMIN_LETS_THROUGH}</p>}
      {note ? <p className={styles.error} role="alert">{note}</p> : null}
      <ul className={styles.waitingList}>
        {waiting.rows.map((row) => (
          <li key={row.uid} className={styles.waitingRow}>
            <span className={styles.applicant}>{row.name || "No name"}</span>
            <span className={styles.sub}>{row.sentLine}</span>
            <span className={styles.sub}>{row.why}</span>
            {row.confirmedSince ? null : <span className={styles.sub}>{NOT_CONFIRMED_YET}</span>}
            {waiting.canLetThrough ? (
              <HydratedButton type="button" className={styles.tile} disabled={busy !== null} onClick={() => void let_(row.uid)}>
                {busy === row.uid ? "Letting it through…" : LET_THROUGH}
              </HydratedButton>
            ) : null}
            {waiting.canLetThrough && changedUid === row.uid ? (
              <span className={styles.sub}>
                {LET_THROUGH_ANYWAY_NOTE}{" "}
                <HydratedButton type="button" className={styles.tile} disabled={busy !== null} onClick={() => void let_(row.uid, true)}>
                  {LET_THROUGH_ANYWAY}
                </HydratedButton>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AllApplications({
  paths,
  initial,
  filters,
  onFilters,
  admin = false,
  flags,
}: {
  paths: ReviewPaths;
  /** The caller is an admin: they are shown where there is an access-requirements answer to open. */
  admin?: boolean;
  /** The intake, handed only to an admin: the admins' flag column and its two filters are drawn from it. */
  flags?: FlagCourseIds;
  initial: AllView | null;
  filters: FilterState;
  onFilters: (next: FilterState) => void;
}) {
  const [view, setView] = useState<AllView | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);
  // An admin's own flags: the column, and the two filters over the rows the list already holds. Asked once the list
  // is drawn and again each time it is fetched again; nothing is asked for anybody not handed the intake.
  const adminFlags = useApplicationsFlags(flags ?? null, view !== null);
  const { redraw } = adminFlags;

  const fetchNow = useCallback(
    async (next: FilterState) => {
      try {
        setView((await loadAll(paths.api, queryOf(next))).view);
        setError(null);
        // The list fetched again is asked its column again, another opening, so no number beside it describes the older one.
        void redraw();
      } catch (err) {
        setError(err instanceof Error ? err.message : "That did not load.");
      }
    },
    [paths.api, redraw],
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

  const markers = useAccessMarkers(paths.api, admin);
  const set = (patch: Partial<FilterState>) => onFilters({ ...filters, ...patch });
  const counts = view?.counts;
  const [only, setOnly] = useState<"prioritise" | "deprioritise" | null>(null);
  const held = view?.rows ?? [];
  // The column as answered for this list: null while it is asked and after a read that failed, when nothing of it is
  // drawn (no pill, filter, number or strip). While it is asked again a filter that is on keeps the rows the last
  // answer gave it (`kept`), so every row does not flash up; after a read that failed it picks out nothing.
  const known = flags && adminFlags.problem === null ? adminFlags.marks : null;
  const picking = flags && adminFlags.problem === null ? (known ?? adminFlags.kept) : null;
  const rows = flags && only && picking ? held.filter((row) => holdsKind(picking, row.uid, only)) : held;

  return (
    <>
      {flags && known && adminFlags.notOffered ? <NotOfferedStrip notOffered={adminFlags.notOffered} applications={`${paths.page}/applications`} /> : null}
      {view ? <WaitingBlock waiting={view.waiting} api={paths.api} onChanged={() => void fetchNow(filters)} /> : null}
      <div className={styles.tiles}>
        {STAGE_NAMES.map((stage: ListedStage) => (
          <HydratedButton
            key={stage}
            type="button"
            className={`${styles.tile} ${filters.stage === stage ? styles.tileOn : ""}`}
            aria-pressed={filters.stage === stage}
            onClick={() => set({ stage: filters.stage === stage ? "" : stage })}
          >
            <span className={styles.tileNumber}>{counts ? counts[stage] : 0}</span>
            <span className={styles.tileLabel}>{STAGE_LABEL[stage]}</span>
          </HydratedButton>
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
          {Array.from({ length: view?.maxPlace ?? 3 }, (_, at) => at + 1).map((place) => (
            <option key={place} value={String(place)}>
              {ordinal(place)}
            </option>
          ))}
          <option value="none">Not ranked</option>
        </Select>
        <HydratedButton
          type="button"
          className={`${styles.flaggedPill} ${filters.flagged ? styles.flaggedOn : ""}`}
          aria-pressed={filters.flagged}
          onClick={() => set({ flagged: !filters.flagged })}
        >
          Flagged · {view?.flaggedCount ?? 0}
        </HydratedButton>
      </div>
      {flags && known ? <FlagFilters marks={known} uids={held.map((row) => row.uid)} only={only} onOnly={setOnly} /> : null}
      {flags && adminFlags.problem ? <FlagsProblem problem={adminFlags.problem} onRetry={() => void adminFlags.draw()} /> : null}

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
              {flags ? (
                <th>
                  <FlagColumnHeading />
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <RowView
                key={row.uid}
                row={row}
                base={`${paths.page}/applications`}
                marker={own(markers, row.uid) ?? null}
                {...(flags ? { flag: <FlagMarkCell mark={known?.get(row.uid)} /> } : {})}
              />
            ))}
            {view && rows.length === 0 ? (
              <tr>
                <td colSpan={flags ? 9 : 8} className={styles.muted}>
                  {view.total === 0 ? "Nobody has applied to this course yet." : "No application matches those filters."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Admins and this course’s lead see this whole list. Reviewers see only “My queue”: their batch, their own scores, never anyone else’s scores, leans or flags.
      </p>
      {flags ? <p className={styles.note}>{FLAG_LIST_FOOT}</p> : null}
    </>
  );
}
