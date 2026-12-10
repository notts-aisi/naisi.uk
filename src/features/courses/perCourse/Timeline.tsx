"use client";

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import Chip from "@/components/ui/Chip";
import styles from "./timeline.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * A COURSE'S WEEKS, AS A LINE OF NUMBERED CIRCLES OR AS TWO COLUMNS OF ROWS.
 * Both are the same set of tabs with the same panel under them; `drawing` (the
 * course page record's `timelineStyle`) only changes how the row is drawn.
 *
 * The weeks are a set of tabs: a click, a tap, or the arrow keys (with Home
 * and End) pick one, and its title, phase and summary show underneath. A week
 * with no summary says "Curriculum in progress". Circles take their colour
 * from the phase the week is in, the line between them from the phase of the
 * week it leaves, and one dot travels the line every five seconds. Under
 * `prefers-reduced-motion` nothing moves.
 *
 * Everything it draws is handed in as plain fields (never a document: a
 * public page's props are written into its HTML), and the markup is complete
 * before any script runs, so a week can be read with none. On a phone the row
 * of circles swipes sideways inside its own box.
 */

export type TimelineCircle = {
  number: number;
  title: string;
  summary: string;
  /** The phase's name, or null for a week in no phase. */
  phaseName: string | null;
  colour: "programme" | "second" | "none";
};

export type TimelineLegendRow = { id: string; label: string; colour: "programme" | "second" };

type Props = {
  /** `circles` is a line of numbered circles; `list` a grid of rows. */
  drawing: "circles" | "list";
  weeks: TimelineCircle[];
  legend: TimelineLegendRow[];
  /** The number of the week that is happening, or null. */
  currentWeek: number | null;
};

export default function Timeline({ drawing, weeks, legend, currentWeek }: Props) {
  const base = useId();
  const firstShown = Math.max(0, weeks.findIndex((week) => week.number === currentWeek));
  const [picked, setPicked] = useState(firstShown);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  if (weeks.length === 0) return null;
  const at = Math.min(picked, weeks.length - 1);
  const shown = weeks[at];

  const move = (to: number) => {
    const next = (to + weeks.length) % weeks.length;
    setPicked(next);
    const el = tabs.current[next];
    el?.focus();
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        move(at + 1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        move(at - 1);
        break;
      case "Home":
        event.preventDefault();
        move(0);
        break;
      case "End":
        event.preventDefault();
        move(weeks.length - 1);
        break;
    }
  };

  const tabId = (index: number) => `${base}-tab-${index}`;
  const panelId = `${base}-panel`;
  const cells = { "--n": weeks.length } as CSSProperties;

  const asList = drawing === "list";
  const tablist = (
    <div
      role="tablist"
      aria-label="The weeks"
      aria-orientation="horizontal"
      className={asList ? styles.listRow : styles.row}
      onKeyDown={onKeyDown}
    >
      {weeks.map((week, index) => {
        const selected = index === at;
        const now = week.number === currentWeek;
        return (
          <HydratedButton
            key={week.number}
            ref={(el) => {
              tabs.current[index] = el;
            }}
            id={tabId(index)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            className={asList ? styles.rowWeek : styles.week}
            data-colour={week.colour}
            data-selected={selected ? "true" : undefined}
            onClick={() => setPicked(index)}
          >
            <span className={asList ? styles.rowTag : styles.dot} aria-hidden="true">
              {week.number}
            </span>
            <span className={asList ? styles.rowWords : styles.weekWords}>
              <span className={styles.weekName}>Week {week.number}</span>
              {week.phaseName ? <span className={styles.weekPhase}>{week.phaseName}</span> : null}
              {now ? <span className={styles.thisWeek}>This week</span> : null}
            </span>
          </HydratedButton>
        );
      })}
    </div>
  );

  const mark = shown.number === currentWeek;
  const empty = !shown.summary;

  return (
    <div className={styles.circles}>
      {asList ? (
        tablist
      ) : (
        <div className={styles.scroller}>
          <div className={styles.inner} style={cells}>
            {weeks.length > 1 ? (
              <div className={styles.track} aria-hidden="true">
                <div className={styles.segments} style={{ gridTemplateColumns: `repeat(${weeks.length - 1}, minmax(0, 1fr))` }}>
                  {weeks.slice(0, -1).map((week) => (
                    <span key={week.number} className={styles.segment} data-colour={week.colour} />
                  ))}
                </div>
                <span className={styles.pulse} />
              </div>
            ) : null}
            {tablist}
          </div>
        </div>
      )}

      {!asList && legend.length > 0 ? (
        <ul className={styles.legend}>
          {legend.map((row) => (
            <li key={row.id} className={styles.legendRow}>
              <span className={styles.swatch} data-colour={row.colour} aria-hidden="true" />
              {row.label}
            </li>
          ))}
        </ul>
      ) : null}

      {/* A polite live region: a week picked with the arrow keys is read out. */}
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId(at)}
        aria-live="polite"
        aria-atomic="true"
        tabIndex={0}
        className={styles.panel}
      >
        <div className={styles.panelMain}>
          <p className={styles.panelLabel}>
            Week {shown.number}
            {shown.phaseName ? ` · ${shown.phaseName}` : ""}
          </p>
          <h3 className={styles.panelTitle}>{shown.title || `Week ${shown.number}`}</h3>
          {shown.summary ? <p className={styles.panelBody}>{shown.summary}</p> : null}
        </div>
        {mark || empty ? (
          <div className={styles.panelAside}>
            {mark ? (
              <Chip tone="live" dot>
                This week
              </Chip>
            ) : null}
            {empty ? <Chip tone="warning">Curriculum in progress</Chip> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
