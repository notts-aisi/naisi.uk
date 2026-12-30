"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import PageEnter from "@/components/motion/PageEnter";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import EmptyState from "@/components/ui/EmptyState";
import ProgressBar from "@/components/ui/ProgressBar";
import Skeleton from "@/components/ui/Skeleton";
import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import { getClientDb } from "@/lib/firebase/client";
import { handedAfterSession, handedTasksDone } from "@/lib/courses/weekBlocks/progress";
import { sessionHeldOf } from "@/lib/courses/weekWork/pageFacts";
import { normalizeCourseWeek } from "@/lib/firestore/courses";
import useRunOverview from "@/features/courses/useRunOverview";
import useRunProgress from "@/features/courses/useRunProgress";
import type { WeekSource } from "@/features/courses/useWeek";
import styles from "./ProgressBody.module.css";

/**
 * The data half of `/learn/[runId]/progress`. Split from `page.tsx` only
 * because the gate is server-side and the data is client-side — a module is
 * either "use client" or it is not, so the two cannot share a file.
 *
 * ── WHERE THE DENOMINATOR COMES FROM ────────────────────────────────────────
 * The overview payload's week INDEX carries titles and publish flags but no
 * item counts, so a bar built from it alone would have a numerator and no
 * denominator — which is not progress, it is a tally. The week docs
 * themselves are `allow read: if isSignedIn()` in the rules (both the run's
 * and a group's forks), so this reads them directly: no route needed, and the
 * counts are the real ones.
 *
 * ── AND WHOSE DEFINITION THAT IS (V2-3, decision 6) ─────────────────────────
 * THE GROUP'S. `useRunWeekItems` used to read `courseRuns/{runId}/weeks` alone
 * while the row TITLES beside its numbers came from the overview's fork-overlaid
 * index — so a member of a group whose facilitator had swapped a week's
 * materials read their own week's title above the RUN's item count. Decision 6
 * is explicit that denominators come from the group's current definition
 * (it is the same rule the fork PATCH route's orphan warning leans on when it
 * says orphaned rows are tolerated because "denominators are always recomputed
 * from the group's current week definition"), so the ids are resolved
 * group-first here too and the two halves of a row describe one document.
 *
 * THE CHEAPER OF THE TWO HONEST FIXES, stated: the overview already sends
 * `forkedWeekIds`, so this hook reads the group's fork subcollection ONLY when
 * that list is non-empty — one extra `getDocs` for a group that has
 * personalised something, and NONE at all for the overwhelmingly common group
 * that has not. The alternative was to put item ids in the overview payload,
 * which would have meant shipping every week's full item list to every member
 * on every run-home mount, for a page most of them never open.
 *
 * Completion is counted against the CURRENT item list rather than by grouping
 * progress rows on `weekNumber`: a row left behind by a material the author
 * has since deleted would otherwise push a week past 100%.
 *
 * Optional materials are excluded from every denominator — that is the
 * meaning of the flag (see `Material.optional`), not a choice made here.
 *
 * ── A WEEK WRITTEN AS BLOCKS COUNTS ITS TASKS ───────────────────────────────
 * Such a week has no materials or checklist of its own: its count is This
 * week's tasks, which the overview hands with what each one needs
 * (`weeks[].thisWeek`), worked out where "done" is decided for every page
 * (`handedTasksDone` in `src/lib/courses/weekBlocks/progress.ts`, as the
 * programme page and Home count them). A week written before blocks counts its
 * readings and checklist items, as it always has.
 * ────────────────────────────────────────────────────────────────────────────
 */

type Props = { runId: string };

/** Shared empty result. Read-only by contract — nothing here mutates it. */
const EMPTY_ITEMS: Map<number, string[]> = new Map();

type WeekItems = {
  /** Check-offable item ids per week number (materials + checklist). */
  byWeek: Map<number, string[]>;
  loading: boolean;
  error: Error | null;
};

/**
 * THIS MEMBER's check-offable item ids, one shot, resolved group-first. Local
 * to this file on purpose: it exists to supply a denominator on one page, and a
 * week page that needs the full week document wants the document, not this
 * projection of it.
 *
 * `source` is the same pair `useWeek` resolves against — the reader's group and
 * the ids of the weeks it has forked, both straight off the overview payload,
 * neither derivable client-side. `null` means the overview has not landed yet,
 * and the hook reports `loading` rather than counting the run's items and
 * swapping the numbers under the reader a moment later.
 *
 * A fork REPLACES its canonical week by doc id — the fork route copies through
 * `templateWeekFields`, so ids and `weekNumber` survive it — which is exactly
 * how `resolveWeekDocs` overlays them server-side for the overview's own index.
 * Same overlay, same order, so the count and the title on a row agree.
 *
 * Key-tagged state (the `useRunProgress` idiom) so `loading` derives on a run
 * or group switch instead of being reset by a setState in the effect body.
 */
function useRunWeekItems(runId: string, source: WeekSource | null): WeekItems {
  const [state, setState] = useState<{
    key: string;
    byWeek: Map<number, string[]>;
    error: Error | null;
  }>({ key: "", byWeek: EMPTY_ITEMS, error: null });

  // Read the group's forks only when the overview says there ARE some: an
  // unforked group is the common case and must cost no extra read (see the
  // module comment's note on which of the two fixes this is).
  const groupId = source?.groupId ?? "";
  const hasForks = Boolean(groupId) && (source?.forkedWeekIds.length ?? 0) > 0;
  // Somebody moved mid-term: the overview names the group whose copy each
  // listed week is (`forkedWeekGroups`), and each week is counted from exactly
  // that copy. Empty for everybody else, who read their group's, as always.
  const named = source?.forkedWeekGroups ? JSON.stringify(Object.entries(source.forkedWeekGroups).sort()) : "";
  const key = runId && source ? `${runId}/${hasForks ? groupId : ""}${named}` : "";

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const db = getClientDb();
    const copies = new Map<string, string>(named ? (JSON.parse(named) as Array<[string, string]>) : []);
    const forkGroups = copies.size > 0 ? [...new Set(copies.values())] : hasForks ? [groupId] : [];
    Promise.all([
      getDocs(collection(db, "courseRuns", runId, "weeks")),
      Promise.all(forkGroups.map((copyGroupId) => getDocs(collection(db, "courseGroups", copyGroupId, "weeks")))),
    ])
      .then(([canonical, forkLists]) => {
        if (cancelled) return;
        // Overlaid by DOC ID first, then projected — a fork and its canonical
        // share an id, so laying them into one map is what makes "the group's
        // definition" a single list rather than two competing ones.
        const byId = new Map<string, ReturnType<typeof normalizeCourseWeek>>();
        for (const doc of canonical.docs) {
          byId.set(doc.id, normalizeCourseWeek(doc.id, doc.data()));
        }
        forkLists.forEach((forks, index) => {
          for (const doc of forks.docs) {
            // A moved person's week comes only from the group the overview names for it.
            if (copies.size > 0 && copies.get(doc.id) !== forkGroups[index]) continue;
            byId.set(doc.id, normalizeCourseWeek(doc.id, doc.data()));
          }
        });
        const byWeek = new Map<number, string[]>();
        for (const week of byId.values()) {
          byWeek.set(week.weekNumber, [
            ...week.materials.filter((m) => !m.optional).map((m) => m.id),
            ...week.checklist.map((c) => c.id),
          ]);
        }
        setState({ key, byWeek, error: null });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setState({
          key,
          byWeek: EMPTY_ITEMS,
          error: e instanceof Error ? e : new Error(String(e)),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [key, runId, groupId, hasForks, named]);

  if (!runId) return { byWeek: EMPTY_ITEMS, loading: false, error: null };
  if (!key || state.key !== key) {
    return { byWeek: EMPTY_ITEMS, loading: true, error: null };
  }
  return { byWeek: state.byWeek, loading: false, error: state.error };
}

export type WeekRow = {
  weekNumber: number;
  title: string;
  total: number;
  completed: number;
  /** False for weeks that predate the member's join — see the note below. */
  counted: boolean;
  isCurrent: boolean;
};

/**
 * One row per week open to the reader, counted as the module note says: a week written
 * as blocks by This week's tasks, through `handedTasksDone`, the one place
 * "done" is worked out; any other week by its own readings and checklist items.
 * Pure, so the page and a test count the same week the same way.
 */
export function progressRows(input: {
  weeks: OverviewPayload["weeks"];
  currentWeekNumber: number | null;
  /** Each week's readings and checklist items, by week number (empty for a week written as blocks). */
  byWeek: ReadonlyMap<number, readonly string[]>;
  byItemId: ReadonlyMap<string, { completed: boolean }>;
  joinedWeek: number;
  /** The moment the page is drawn, for whether each week's session has happened (`handedAfterSession`). */
  now?: Date;
  /**
   * The reader's own plan (`weekSchedule`), whose `open` is the one function's answer for each week
   * (`weekOpensTo`): a week it lists is counted when it is open to them, a week it does not list when it is
   * published, as before. Left out, every week is counted when it is published.
   */
  schedule?: OverviewPayload["weekSchedule"];
}): WeekRow[] {
  const { byWeek, byItemId, joinedWeek, currentWeekNumber, now = new Date() } = input;
  const openOf = new Map((input.schedule ?? []).map((entry) => [entry.weekNumber, entry.open] as const));
  return input.weeks
    .filter((week) => openOf.get(week.weekNumber) ?? week.published)
    .map((week) => {
      const items = byWeek.get(week.weekNumber) ?? [];
      let completed = 0;
      for (const itemId of items) {
        if (byItemId.get(itemId)?.completed) completed += 1;
      }
      // Once their group's session that week has happened (`sessionHeldOf`), a talk's ready mark not ticked no longer counts.
      const tasks = handedAfterSession(
        (week.thisWeek?.rows ?? []).flatMap((row) => (row.type === "task" ? [row] : [])),
        sessionHeldOf(week.work, now),
      );
      const byTasks = week.thisWeek
        ? handedTasksDone(tasks, (itemId) => byItemId.get(itemId)?.completed === true)
        : null;
      return {
        weekNumber: week.weekNumber,
        title: week.title,
        total: byTasks ? byTasks.of : items.length,
        completed: byTasks ? byTasks.done : completed,
        counted: week.weekNumber >= joinedWeek,
        isCurrent: week.weekNumber === currentWeekNumber,
      };
    });
}

const SKELETON_ROWS = 4;

export default function ProgressBody({ runId }: Props) {
  const overview = useRunOverview(runId);
  const progress = useRunProgress(runId);
  // WHOSE week definitions supply the denominators — the reader's group's forks
  // where it has them, the run canonical otherwise. Null until the overview
  // lands, which is the only thing that knows either half (same pair, same
  // reason, as `WeekView` hands `useWeek`).
  const weekSrc: WeekSource | null = overview.data
    ? {
        groupId: overview.data.enrolment?.groupId ?? overview.data.group?.id ?? null,
        forkedWeekIds: overview.data.forkedWeekIds,
        // Somebody moved mid-term: the group whose copy each listed week is, as the server says.
        forkedWeekGroups: overview.data.forkedWeekGroups,
      }
    : null;
  const weekItems = useRunWeekItems(runId, weekSrc);

  const loading = overview.loading || progress.loading || weekItems.loading;
  // The overview's message is the most specific one available (it carries the
  // route's own sentence), so it wins when several failed at once.
  const error = overview.error ?? weekItems.error ?? progress.error;

  const data = overview.data;
  const byItemId = progress.byItemId;
  const byWeek = weekItems.byWeek;

  /**
   * Weeks BEFORE `joinedWeekNumber` are shown but not counted: a mid-run
   * joiner never had those weeks, and scoring them as 0% would describe a
   * member who is exactly on track as three weeks behind. Facilitators and
   * admins read with no enrolment at all, which is week 1 — nothing excluded.
   */
  const joinedWeek = data?.enrolment?.joinedWeekNumber ?? 1;

  const rows: WeekRow[] = useMemo(() => {
    if (!data) return [];
    const currentWeekNumber = data.currentWeek?.weekNumber ?? null;
    return progressRows({ weeks: data.weeks, currentWeekNumber, byWeek, byItemId, joinedWeek, schedule: data.weekSchedule });
  }, [data, byWeek, byItemId, joinedWeek]);

  const totals = useMemo(() => {
    let done = 0;
    let total = 0;
    for (const row of rows) {
      if (!row.counted) continue;
      done += row.completed;
      total += row.total;
    }
    return { done, total };
  }, [rows]);

  if (loading) {
    return (
      <div className={styles.rows}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          // One labelled live region for the whole wait — see the hub page.
          <Skeleton
            key={i}
            height="4.5rem"
            ariaLabel={i === 0 ? "Loading your progress…" : ""}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Card padding="lg">
        <p className={styles.note}>{error.message}</p>
      </Card>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No weeks published yet"
        body="Weeks appear here as your facilitators publish them. Nothing to catch up on."
        action={
          <Link href={`/learn/${encodeURIComponent(runId)}`} className={styles.back}>
            Back to the course
          </Link>
        }
      />
    );
  }

  const finished = totals.total > 0 && totals.done === totals.total;

  return (
    <PageEnter className={styles.stack}>
      <Card padding="md" className={styles.summary}>
        <div className={styles.summaryHead}>
          <h2 className={styles.summaryTitle}>Everything so far</h2>
          <span className={styles.summaryCount}>
            {totals.done} of {totals.total}
          </span>
        </div>
        <ProgressBar
          value={totals.done}
          max={totals.total}
          tone={finished ? "success" : "accent"}
          ariaLabel="Overall course progress"
          animateOnMount
        />
        {joinedWeek > 1 && (
          <p className={styles.note}>
            You joined this cohort at week {joinedWeek}, so earlier weeks aren&apos;t
            counted.
          </p>
        )}
      </Card>

      <ol className={styles.rows}>
        {rows.map((row) => (
          <li key={row.weekNumber}>
            <Link
              href={`/learn/${encodeURIComponent(runId)}/weeks/${row.weekNumber}`}
              className={[styles.row, row.counted ? "" : styles.uncounted]
                .filter(Boolean)
                .join(" ")}
            >
              <div className={styles.rowHead}>
                <span className={styles.rowTitle}>
                  Week {row.weekNumber}
                  {row.title ? ` — ${row.title}` : ""}
                </span>
                {row.isCurrent && (
                  <Chip tone="accent" size="sm">
                    This week
                  </Chip>
                )}
                {!row.counted && (
                  <Chip tone="neutral" size="sm">
                    Before you joined
                  </Chip>
                )}
              </div>

              {row.total === 0 ? (
                <p className={styles.rowNote}>Nothing to check off this week.</p>
              ) : (
                <ProgressBar
                  value={row.completed}
                  max={row.total}
                  size="sm"
                  tone={row.completed === row.total ? "success" : "accent"}
                  ariaLabel={`Week ${row.weekNumber} progress`}
                  showLabel
                />
              )}
            </Link>
          </li>
        ))}
      </ol>
    </PageEnter>
  );
}
