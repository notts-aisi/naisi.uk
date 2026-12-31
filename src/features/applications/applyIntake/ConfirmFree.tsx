"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { columnsToMask, maskToColumns, type DayColumns } from "@/features/admissions/availabilityModel";
import AvailabilityStep from "@/features/applications/apply/AvailabilityStep";
import { FREE_WORDS } from "@/features/applications/availability/words";
import { CampusQuestions } from "@/features/courses/CampusChoice";
import { useHydrated } from "@/hooks/useHydrated";
import { ADD_AN_HOUR_TO_CONFIRM, AVAILABILITY_GRID, weekHasTime as hasTime } from "@/lib/applications/availability/model";
import type { CampusAnswer } from "@/lib/courses/campus";
import { campusFormOf, sameTicks, type CampusForm } from "@/lib/courses/campusForm";
import { MAIN_CAMPUS_NEEDED_TO_SAVE, WEEK_FOR_TICKED_CAMPUSES } from "@/lib/courses/campusWords";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { USUAL_RIGHT_PATH, usualRightBodyOf } from "./freeSave";
import { CHANGE_MY_WEEK, FREE_KEY, FROM_YOUR_APPLICATION, PLACE_YOU_BY, YES_THIS_IS_RIGHT, YOUR_WEEK, confirmedOn as confirmedOnWords } from "./freeWords";
import WeekShown from "./WeekShown";
import styles from "./free.module.css";

const columnsOf = (days: readonly string[]): DayColumns => maskToColumns({ ...AVAILABILITY_GRID, days: [...days] }, AVAILABILITY_GRID);
const daysOf = (columns: DayColumns): string[] => columnsToMask(columns, AVAILABILITY_GRID).days;

/** What the route answers: the record as it now stands, when the mark was made, or the refusal and the fresh week. */
type Answer = {
  availability?: { usual: string[]; mainCampus: CampusAnswer["mainCampus"]; weekdayCampuses: CampusAnswer["weekdayCampuses"]; weekendCampuses: CampusAnswer["weekendCampuses"] };
  confirmedAt?: string | null;
  error?: string;
};

/**
 * THE PART OF THE PAGE A PERSON ANSWERS: the three campus questions, each its
 * own card; "Your week", read only, with "Change my week" turning it into the
 * application's own painting grid in place; the day they will be placed by;
 * and the two buttons at the foot, in reach on a phone.
 *
 * It takes fields (their usual week, their campuses as said, the week sent
 * with their application, the day, when they last confirmed), never a
 * document. "Yes, this is right" sends what is on the page through the
 * person's own route (`usualRightBodyOf`): the ticks as shown, and the week
 * only if they changed it. A refusal says why in the line above the buttons,
 * in the route's own words; a week that moved since the page was drawn is
 * put on the page fresh, as When you're free does.
 *
 * A week with no time marked is never confirmed: the page opens with the
 * painting grid already out (as "Change my week" opens it), and "Yes, this is
 * right" cannot be pressed until a time is painted, with the line above it
 * saying so ("Add at least one hour you’re free, then confirm."). Somebody
 * who accepted an invitation was asked no week, so this is how they usually
 * arrive.
 *
 * `beforeConfirm`, when a page gives it, is awaited after the press and
 * before anything is sent: a page whose record has to exist for the
 * confirmation to count (applying to facilitate) starts it there. A sentence
 * back stops the press with that sentence in the line above the buttons.
 */
export default function ConfirmFree({
  usual: drawn,
  campuses: saidAtFirst,
  applicationWeek,
  placeBy,
  confirmedOn: confirmedAtFirst,
  beforeConfirm,
}: {
  usual: string[];
  campuses: CampusAnswer;
  applicationWeek: string[] | null;
  placeBy: string | null;
  confirmedOn: string | null;
  /** Awaited before the confirmation is sent; a sentence back is a refusal, and nothing is sent. */
  beforeConfirm?: () => Promise<string | null>;
}) {
  const hydrated = useHydrated();
  const weekTitleId = useId();
  const [usual, setUsual] = useState<string[]>(drawn);
  const [columns, setColumns] = useState<DayColumns>(() => columnsOf(drawn));
  // Nothing marked yet: the grid opens painting, as "Change my week" would open it.
  const [editing, setEditing] = useState(() => !hasTime(drawn));
  // Only a press of "Change my week" moves the keyboard into the grid, never the page opening.
  const pressedChange = useRef(false);
  const [said, setSaidCampuses] = useState<CampusAnswer>(saidAtFirst);
  const [campuses, setCampuses] = useState<CampusForm>(() => campusFormOf(saidAtFirst));
  const [campusMissing, setCampusMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [confirmedOn, setConfirmedOn] = useState<string | null>(confirmedAtFirst);
  const paintRef = useRef<HTMLDivElement | null>(null);

  const shown = useMemo(() => daysOf(columns), [columns]);
  const painted = shown.join("") !== usual.join("");
  const fromApplication = applicationWeek !== null && shown.join("") === applicationWeek.join("");
  const nothingMarked = !hasTime(shown);
  const unsaved = painted || !sameTicks(campuses, campusFormOf(said));

  // Painting or ticks not yet sent are never lost silently: leaving asks first, in the browser's own words.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // "Change my week" puts the keyboard in the painting grid it opened.
  useEffect(() => {
    if (!editing || !pressedChange.current) return;
    paintRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [editing]);

  function changeCampuses(next: CampusForm) {
    setCampuses(next);
    if (next.mainCampus !== null) setCampusMissing(false);
    setLine(null);
  }

  async function confirm() {
    if (busy || nothingMarked) return;
    const body = usualRightBodyOf({ usual, shown, campuses });
    if (body === null) {
      setCampusMissing(true);
      setLine(MAIN_CAMPUS_NEEDED_TO_SAVE);
      return;
    }
    setBusy(true);
    setLine(null);
    try {
      const refused = beforeConfirm ? await beforeConfirm() : null;
      if (refused) {
        setLine(refused);
        return;
      }
      const res = await fetch(USUAL_RIGHT_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as Answer | null;
      const fresh = data?.availability ?? null;
      if (res.ok && fresh && data?.confirmedAt) {
        setUsual(fresh.usual);
        setColumns(columnsOf(fresh.usual));
        setEditing(!hasTime(fresh.usual));
        setSaidCampuses(fresh);
        setCampuses(campusFormOf(fresh));
        setConfirmedOn(londonDayLabel(new Date(data.confirmedAt)));
        return;
      }
      // The week moved since the page was drawn: the fresh week goes on the page, and the painting made on the old one goes.
      if (fresh && res.status === 409) {
        setUsual(fresh.usual);
        setColumns(columnsOf(fresh.usual));
        setEditing(!hasTime(fresh.usual));
      }
      setLine(data?.error ?? FREE_WORDS.notSaved);
    } catch {
      setLine(FREE_WORDS.notSaved);
    } finally {
      setBusy(false);
    }
  }

  // A refusal first; then, while nothing is marked, why the button waits; then when they last confirmed.
  const status = line ?? (nothingMarked ? ADD_AN_HOUR_TO_CONFIRM : confirmedOn ? confirmedOnWords(confirmedOn) : "");
  const statusId = `${weekTitleId}-status`;

  return (
    <>
      <CampusQuestions
        name="confirm-campus"
        form={campuses}
        onChange={changeCampuses}
        error={campusMissing && campuses.mainCampus === null ? MAIN_CAMPUS_NEEDED_TO_SAVE : null}
        disabled={!hydrated || busy}
        boxClassName={styles.box}
      />

      <section className={styles.box} aria-labelledby={weekTitleId}>
        <div className={styles.weekHead}>
          <h2 id={weekTitleId} className={styles.weekTitle}>
            {YOUR_WEEK}
          </h2>
          {editing ? null : (
            <span className={styles.key}>
              <span className={styles.swatch} aria-hidden="true" />
              {FREE_KEY}
            </span>
          )}
        </div>
        <p className={styles.line}>{WEEK_FOR_TICKED_CAMPUSES}</p>
        {editing ? (
          <div ref={paintRef} className={styles.paint}>
            <AvailabilityStep grid={AVAILABILITY_GRID} columns={columns} onChange={setColumns} />
          </div>
        ) : (
          <WeekShown grid={AVAILABILITY_GRID} columns={columns} />
        )}
        {fromApplication ? <p className={styles.line}>{FROM_YOUR_APPLICATION}</p> : null}
      </section>

      {placeBy ? (
        <p className={styles.placeBy}>
          {PLACE_YOU_BY} <strong>{placeBy}</strong>.
        </p>
      ) : null}

      <div className={styles.foot}>
        <p id={statusId} className={styles.status} role="status" data-ok={line ? "false" : "true"}>
          {status}
        </p>
        <div className={styles.buttons}>
          {editing ? null : (
            <HydratedUiButton
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => {
                pressedChange.current = true;
                setEditing(true);
              }}
              disabled={busy}
            >
              {CHANGE_MY_WEEK}
            </HydratedUiButton>
          )}
          <HydratedUiButton
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => void confirm()}
            disabled={busy || nothingMarked}
            aria-describedby={nothingMarked ? statusId : undefined}
          >
            {busy ? FREE_WORDS.saving : YES_THIS_IS_RIGHT}
          </HydratedUiButton>
        </div>
      </div>
    </>
  );
}
