"use client";

import { useMemo, useState } from "react";
import {
  AVAILABILITY_GRID,
  type AvailabilityView,
} from "@/lib/applications/availability/model";
import { own } from "@/lib/applications/keys";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import { columnsToMask, maskToColumns, type DayColumns } from "@/features/admissions/availabilityModel";
import AvailabilityStep from "@/features/applications/apply/AvailabilityStep";
import { FREE_WORDS } from "./words";
import styles from "./availability.module.css";

const USUAL = "usual";
/** How many weeks the tabs show at once, before the arrow. */
const TABS_SHOWN = 4;

/** The tab's label for a Monday: "W/C 1 FEB". */
function tabLabel(week: string): string {
  const day = formatSiteDate(new Date(`${week}T12:00:00Z`), { day: "numeric", month: "short" });
  return `W/C ${day.toUpperCase()}`;
}

/** The London date a week was marked right, in the site's format: "5 Feb 2027". */
function markedOn(instant: string): string {
  return formatSiteDate(new Date(instant), { day: "numeric", month: "short", year: "numeric" });
}

function columnsOf(days: string[]): DayColumns {
  return maskToColumns({ ...AVAILABILITY_GRID, days }, AVAILABILITY_GRID);
}

function daysOf(columns: DayColumns): string[] {
  return columnsToMask(columns, AVAILABILITY_GRID).days;
}

/**
 * "When you're free": the signed-in person's own usual week and the weeks
 * after this one. It takes fields (the view of their own record), never a
 * document. Every
 * save goes through a route and the line under the grid says honestly
 * whether it was saved.
 */
export default function WhenYoureFreePage({ initial }: { initial: AvailabilityView }) {
  const [view, setView] = useState<AvailabilityView>(initial);
  const [tab, setTab] = useState<string>(USUAL);
  const [first, setFirst] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, DayColumns>>({});
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  const usual = useMemo(() => columnsOf(view.usual), [view.usual]);
  const weekView = view.weeks.find((w) => w.week === tab) ?? null;
  const stored = useMemo(() => (weekView ? columnsOf(weekView.days) : usual), [weekView, usual]);
  const draft = own(drafts, tab);
  const columns = draft ?? stored;
  const dirty = draft !== undefined;

  function choose(next: string) {
    setTab(next);
    setSaid(null);
  }

  function edit(next: DayColumns) {
    setDrafts((d) => ({ ...d, [tab]: next }));
    setSaid(null);
  }

  async function send(path: string, method: "PUT" | "POST", body: unknown): Promise<AvailabilityView> {
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as { availability?: AvailabilityView; error?: string } | null;
    if (!res.ok || !data?.availability) throw new Error(data?.error ?? FREE_WORDS.notSaved);
    return data.availability;
  }

  function settle(next: AvailabilityView) {
    setView(next);
    setDrafts((d) => {
      const rest = { ...d };
      delete rest[tab];
      return rest;
    });
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    try {
      const days = daysOf(columns);
      const next =
        tab === USUAL
          ? await send("/api/availability/usual", "PUT", { days })
          : await send("/api/availability/week", "PUT", { week: tab, days });
      settle(next);
      setSaid({ ok: true, text: FREE_WORDS.saved });
    } catch (err) {
      setSaid({ ok: false, text: err instanceof Error ? err.message : FREE_WORDS.notSaved });
    } finally {
      setBusy(false);
    }
  }

  async function markRight() {
    if (busy || tab === USUAL) return;
    setBusy(true);
    setSaid(null);
    try {
      // What is painted is what is marked right: save it first when it has changed.
      let next = dirty ? await send("/api/availability/week", "PUT", { week: tab, days: daysOf(columns) }) : view;
      next = await send("/api/availability/week/right", "POST", { week: tab });
      settle(next);
      setSaid({ ok: true, text: FREE_WORDS.saved });
    } catch (err) {
      setSaid({ ok: false, text: err instanceof Error ? err.message : FREE_WORDS.notSaved });
    } finally {
      setBusy(false);
    }
  }

  const shown = view.weeks.slice(first, first + TABS_SHOWN);

  return (
    <>
      <div className={styles.tabs} role="group" aria-label="Week">
        <button type="button" className={styles.tab} aria-pressed={tab === USUAL} onClick={() => choose(USUAL)}>
          {FREE_WORDS.usualTab}
        </button>
        {first > 0 ? (
          <button
            type="button"
            className={styles.tab}
            aria-label={FREE_WORDS.earlierWeeks}
            onClick={() => setFirst(Math.max(0, first - TABS_SHOWN))}
          >
            ←
          </button>
        ) : null}
        {shown.map((w) => (
          <button
            key={w.week}
            type="button"
            className={`${styles.tab} ${styles.weekMono}`}
            aria-pressed={tab === w.week}
            onClick={() => choose(w.week)}
          >
            {tabLabel(w.week)}
          </button>
        ))}
        {first + TABS_SHOWN < view.weeks.length ? (
          <button
            type="button"
            className={styles.tab}
            aria-label={FREE_WORDS.nextWeeks}
            onClick={() => setFirst(first + TABS_SHOWN)}
          >
            →
          </button>
        ) : null}
      </div>

      {tab === USUAL ? (
        <p className={styles.hint}>{FREE_WORDS.usualNote}</p>
      ) : weekView?.confirmedAt && !dirty ? (
        <p className={styles.right}>{FREE_WORDS.markedRight(markedOn(weekView.confirmedAt))}</p>
      ) : (
        <div className={styles.notice}>
          <p>{FREE_WORDS.weekNotRight}</p>
          <button type="button" className={styles.primary} onClick={() => void markRight()} disabled={busy}>
            {FREE_WORDS.weekRightButton}
          </button>
        </div>
      )}

      <div className={styles.gridBox}>
        <AvailabilityStep
          key={tab}
          grid={AVAILABILITY_GRID}
          columns={columns}
          onChange={edit}
          usual={tab === USUAL ? undefined : usual}
        />
      </div>

      {tab === USUAL ? null : (
        <ul className={styles.legend}>
          <li>
            <span className={styles.swatch} data-kind="usual" aria-hidden="true" />
            {FREE_WORDS.legendUsual}
          </li>
          <li>
            <span className={styles.swatch} data-kind="changed" aria-hidden="true" />
            {FREE_WORDS.legendChanged}
          </li>
          <li>
            <span className={styles.swatch} data-kind="none" aria-hidden="true" />
            {FREE_WORDS.legendNone}
          </li>
        </ul>
      )}
      <p className={styles.hint}>{FREE_WORDS.hint}</p>

      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => void save()} disabled={busy || !dirty}>
          {busy ? FREE_WORDS.saving : tab === USUAL ? FREE_WORDS.saveUsual : FREE_WORDS.saveWeek}
        </button>
        <p className={styles.status} role="status" data-ok={said ? String(said.ok) : "true"}>
          {said ? said.text : dirty ? FREE_WORDS.unsaved : ""}
        </p>
      </div>
    </>
  );
}
