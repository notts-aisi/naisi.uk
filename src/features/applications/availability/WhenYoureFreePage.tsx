"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Modal from "@/components/ui/Modal";
import { own } from "@/lib/applications/keys";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import { AVAILABILITY_GRID, type AvailabilityView } from "@/lib/applications/availability/model";
import { columnsToMask, maskToColumns, type DayColumns } from "@/features/admissions/availabilityModel";
import AvailabilityStep from "@/features/applications/apply/AvailabilityStep";
import { CampusQuestions } from "@/features/courses/CampusChoice";
import { useHydrated } from "@/hooks/useHydrated";
import { campusFormOf, sameTicks, type CampusForm } from "@/lib/courses/campusForm";
import { MAIN_CAMPUS_NEEDED_TO_SAVE, WEEK_FOR_TICKED_CAMPUSES } from "@/lib/courses/campusWords";
import { FREE_WORDS, leaveBodyOf, weekLineOf } from "./words";
import { USUAL_TAB, freeSaveOf, rightBodyOf } from "./saves";
import styles from "./availability.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

const USUAL = USUAL_TAB;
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
 * after this one. It takes fields (the view of their own record, and where
 * the way back goes), never a document. Every save goes through a route and
 * the line under the grid says honestly whether it was saved.
 *
 * Painting is never lost silently: a tab with painting that is not saved says
 * so on its tab, leaving the page asks first, and painting done while a save
 * is in flight is kept when the save comes back.
 *
 * THE CAMPUSES sit above the weeks, each question in its own card: the main
 * campus, then where else the person can get to on weekdays and at weekends.
 * Every save carries all three, as ticked at that moment (the usual week, one
 * week, "This week is right"): nothing on the page saves until a main campus
 * is chosen, and changing any tick counts as a change to save. A default
 * tick alone is not a change. A change of campus alone is no change to a
 * week: the week's own line and the tab labels speak of painting only, and
 * saving it sends the usual week back exactly as drawn (`save`). Every save
 * carries the usual week the page was drawn from, and the route refuses it,
 * with the fresh week, when the stored one has moved since.
 */
export default function WhenYoureFreePage({
  initial,
  back,
}: {
  initial: AvailabilityView;
  back: { href: string; label: string };
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [view, setView] = useState<AvailabilityView>(initial);
  const [tab, setTab] = useState<string>(USUAL);
  const [first, setFirst] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, DayColumns>>({});
  const [campuses, setCampuses] = useState<CampusForm>(() => campusFormOf(initial));
  const [campusMissing, setCampusMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const allowLeave = useRef(false);

  const usual = useMemo(() => columnsOf(view.usual), [view.usual]);
  const weekView = view.weeks.find((w) => w.week === tab) ?? null;

  /** What is stored for a tab. */
  function storedFor(key: string): DayColumns {
    const w = view.weeks.find((each) => each.week === key);
    return key === USUAL || !w ? usual : columnsOf(w.days);
  }

  /** Whether a tab holds painting that differs from what is stored. */
  function unsaved(key: string): boolean {
    const draft = own(drafts, key);
    return draft !== undefined && daysOf(draft).join("") !== daysOf(storedFor(key)).join("");
  }

  const draft = own(drafts, tab);
  const columns = draft ?? storedFor(tab);
  const campusChanged = !sameTicks(campuses, campusFormOf(view));
  const dirty = unsaved(tab) || campusChanged;
  const anyPainting = Object.keys(drafts).some(unsaved);
  const anyUnsaved = anyPainting || campusChanged;

  useEffect(() => {
    if (!anyUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (allowLeave.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyUnsaved]);

  function choose(next: string) {
    setTab(next);
    setSaid(null);
  }

  function edit(next: DayColumns) {
    setDrafts((d) => ({ ...d, [tab]: next }));
    setSaid(null);
  }

  function changeCampuses(next: CampusForm) {
    setCampuses(next);
    if (next.mainCampus !== null) setCampusMissing(false);
    setSaid(null);
  }

  /** No save goes without a main campus: say so by the cards and in the line under the button. */
  function campusFirst(): boolean {
    if (campuses.mainCampus !== null) return true;
    setCampusMissing(true);
    setSaid({ ok: false, text: MAIN_CAMPUS_NEEDED_TO_SAVE });
    return false;
  }

  /** The stored campuses came back: the ticks are now what is said, so a new main campus leaves the weekend's. */
  function campusesSaved(next: AvailabilityView) {
    setCampuses(campusFormOf(next));
  }

  type Answer = { availability?: AvailabilityView; error?: string };

  async function send(path: string, method: "PUT" | "POST", body: unknown): Promise<{ ok: boolean; data: Answer | null }> {
    const res = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => null)) as Answer | null;
    return { ok: res.ok && !!data?.availability, data };
  }

  /** What was sent has been stored: take the stored view, and drop the painting only if it is still what was sent. */
  function settle(key: string, next: AvailabilityView, sent: string[]) {
    setView(next);
    setDrafts((d) => {
      const now = own(d, key);
      if (now === undefined || daysOf(now).join("") !== sent.join("")) return d;
      const rest = { ...d };
      delete rest[key];
      return rest;
    });
  }

  /** Show what is stored, after something failed, keeping the painting. */
  async function showStored() {
    try {
      const res = await fetch("/api/availability");
      const data = (await res.json().catch(() => null)) as Answer | null;
      if (res.ok && data?.availability) setView(data.availability);
    } catch {
      // The line says it did not save; the page stays as it was.
    }
  }

  /**
   * A save refused because the usual week changed since the page was drawn:
   * show the fresh week, as the refusal says, and the painting made on the old
   * one (`painted`, the tab that was sent, or none) goes. Any other refusal
   * reads what is stored, keeping the painting.
   */
  async function refused(painted: string | null, data: Answer | null) {
    if (!data?.availability) {
      await showStored();
      return;
    }
    setView(data.availability);
    if (painted === null) return;
    setDrafts((d) => {
      const rest = { ...d };
      delete rest[painted];
      return rest;
    });
  }

  /**
   * Save: the tab's painting when it has any, with the campuses as ticked.
   * When only the campuses changed, the week is not sent from the page's
   * copy: the usual week goes back exactly as it was drawn, which the route
   * writes only while it is still what is stored, so a week painted
   * elsewhere since is never overwritten. Every save carries the usual week
   * the page was drawn from.
   */
  async function save() {
    if (busy || !campusFirst()) return;
    const painted = unsaved(tab) ? tab : null;
    const request = freeSaveOf({ tab, painted: painted ? daysOf(columns) : null, view, campuses });
    if (!request) return;
    setBusy(true);
    setSaid(null);
    try {
      const { ok, data } = await send(request.path, "PUT", request.body);
      if (!ok || !data?.availability) {
        await refused(painted, data);
        throw new Error(data?.error ?? FREE_WORDS.notSaved);
      }
      settle(request.key, data.availability, request.days);
      campusesSaved(data.availability);
      setSaid({ ok: true, text: FREE_WORDS.saved });
    } catch (err) {
      setSaid({ ok: false, text: err instanceof Error ? err.message : FREE_WORDS.notSaved });
    } finally {
      setBusy(false);
    }
  }

  /** "This week is right": the week as shown, and the usual week it was drawn from, in one request. */
  async function markRight() {
    if (busy || tab === USUAL || !campusFirst()) return;
    const key = tab;
    const days = daysOf(columns);
    const body = rightBodyOf({ week: key, days, view, campuses });
    if (!body) return;
    setBusy(true);
    setSaid(null);
    try {
      const { ok, data } = await send("/api/availability/week/right", "POST", body);
      if (!ok || !data?.availability) {
        await refused(key, data);
        throw new Error(data?.error ?? FREE_WORDS.notSaved);
      }
      settle(key, data.availability, days);
      campusesSaved(data.availability);
      setSaid({ ok: true, text: FREE_WORDS.saved });
    } catch (err) {
      setSaid({ ok: false, text: err instanceof Error ? err.message : FREE_WORDS.notSaved });
    } finally {
      setBusy(false);
    }
  }

  const shown = view.weeks.slice(first, first + TABS_SHOWN);
  const named = (key: string, label: string) => (unsaved(key) ? FREE_WORDS.tabNotSaved(label) : label);

  // What the week line says is about the week alone: a change of campus is no change to the week.
  const line = weekLineOf(weekView, unsaved(tab));
  let weekLine: React.ReactNode = null;
  if (tab !== USUAL) {
    if (line === "marked" && weekView?.confirmedAt) {
      weekLine = <p className={styles.right}>{FREE_WORDS.markedRight(markedOn(weekView.confirmedAt))}</p>;
    } else {
      weekLine = (
        <div className={styles.notice}>
          <p>{line === "changed" ? FREE_WORDS.weekChangedNotRight : FREE_WORDS.weekNotRight}</p>
          <HydratedButton type="button" className={styles.primary} onClick={() => void markRight()} disabled={busy}>
            {FREE_WORDS.weekRightButton}
          </HydratedButton>
        </div>
      );
    }
  }

  return (
    <>
      <Link
        href={back.href}
        className={styles.back}
        onClick={(event) => {
          if (!anyUnsaved) return;
          event.preventDefault();
          setLeaving(true);
        }}
      >
        {back.label}
      </Link>

      {view.lostMarks > 0 ? (
        <p className={styles.lost} role="status">
          {FREE_WORDS.lostMarks(view.lostMarks)}
        </p>
      ) : null}

      <CampusQuestions
        name="free-main-campus"
        form={campuses}
        onChange={changeCampuses}
        error={campusMissing && campuses.mainCampus === null ? MAIN_CAMPUS_NEEDED_TO_SAVE : null}
        disabled={!hydrated || busy}
        boxClassName={styles.campusBox}
      />

      <p className={styles.hint}>{WEEK_FOR_TICKED_CAMPUSES}</p>

      <div className={styles.tabs} role="group" aria-label="Week">
        <HydratedButton type="button" className={styles.tab} aria-pressed={tab === USUAL} onClick={() => choose(USUAL)}>
          {named(USUAL, FREE_WORDS.usualTab)}
        </HydratedButton>
        {first > 0 ? (
          <HydratedButton
            type="button"
            className={styles.tab}
            aria-label={FREE_WORDS.earlierWeeks}
            onClick={() => setFirst(Math.max(0, first - TABS_SHOWN))}
          >
            ←
          </HydratedButton>
        ) : null}
        {shown.map((w) => (
          <HydratedButton
            key={w.week}
            type="button"
            className={`${styles.tab} ${styles.weekMono}`}
            aria-pressed={tab === w.week}
            onClick={() => choose(w.week)}
          >
            {named(w.week, tabLabel(w.week))}
          </HydratedButton>
        ))}
        {first + TABS_SHOWN < view.weeks.length ? (
          <HydratedButton
            type="button"
            className={styles.tab}
            aria-label={FREE_WORDS.nextWeeks}
            onClick={() => setFirst(first + TABS_SHOWN)}
          >
            →
          </HydratedButton>
        ) : null}
      </div>

      {tab === USUAL ? <p className={styles.hint}>{FREE_WORDS.usualNote}</p> : weekLine}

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
        <HydratedButton type="button" className={styles.primary} onClick={() => void save()} disabled={busy || !dirty}>
          {busy ? FREE_WORDS.saving : tab === USUAL ? FREE_WORDS.saveUsual : FREE_WORDS.saveWeek}
        </HydratedButton>
        <p className={styles.status} role="status" data-ok={said ? String(said.ok) : "true"}>
          {said ? said.text : dirty ? FREE_WORDS.unsaved : ""}
        </p>
      </div>

      <Modal open={leaving} onClose={() => setLeaving(false)} ariaLabel={FREE_WORDS.leaveTitle} width="sm">
        {(dismiss) => (
          <div className={styles.leave}>
            <h2 className={styles.leaveTitle}>{FREE_WORDS.leaveTitle}</h2>
            <p>{leaveBodyOf(anyPainting)}</p>
            <div className={styles.actions}>
              <HydratedButton type="button" className={styles.primary} onClick={dismiss}>
                {FREE_WORDS.leaveStay}
              </HydratedButton>
              <HydratedButton
                type="button"
                className={styles.secondary}
                onClick={() => {
                  allowLeave.current = true;
                  router.push(back.href);
                }}
              >
                {FREE_WORDS.leaveGo}
              </HydratedButton>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
