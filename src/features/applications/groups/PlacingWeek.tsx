"use client";

import { useState, type ReactNode } from "react";
import { HydratedButton } from "@/components/ui/Hydrated";
import { own } from "@/lib/applications/keys";
import type { ChoiceView, PlacingBoardView } from "@/lib/applications/intakes/placing/model";
import { NUMBER_IS_FREE, START_A_GROUP_HERE, hourHintWords, weekTitle } from "@/lib/applications/intakes/placing/startWords";
import { NO_ROOM_YET, clashPill } from "@/lib/applications/intakes/placing/words";
import { weeklySlotWords } from "@/lib/applications/intakes/whenFree/words";
import { canMakeHint } from "@/lib/courses/groupTimes/words";
import styles from "./PlacingWeek.module.css";

/**
 * THE PLACING BOARD'S WEEK VIEW, for an intake: the week as a calendar, the
 * days across (Monday to Sunday) and the hours down, beside Not placed (the
 * board's own list, handed in) and above the board's own foot.
 *
 * In every part of an hour not under a group, the number of people not
 * placed who are free that hour (the board's grid's own count,
 * `ChoiceView.cells`; with a campus chosen, its "n" and "+n"), and a button:
 * pointed at, it reads "Start a group here", with how many could come to a
 * group of the usual length from then when it starts on the hour
 * (`ChoiceView.slots`, the grid's own count for that slot; the dialog's count
 * for it leaves out anybody held back, and names them under it); pressed, it
 * opens "Start a group" at the start of that
 * part. An hour a group covers only partly is drawn for the part it leaves
 * free (`freePartsOf`) and pressed through the hour's whole cell, drawn clear
 * over the group, so no cell is left blank and dead and no target is under
 * 44px (an hour is 3rem) at any width. The chosen
 * campus's groups sit as blocks at their times (name, "{n} of {N}", room or
 * "No room yet", "{n} clash"); a group at another campus leaves its hours
 * free to press.
 *
 * Counts and words only, from the board's view: no week reaches it. The
 * calendar scrolls sideways inside its own box on a phone.
 */

const QUARTER = 15;

type Block = { from: number; to: number; ids: string[] };

/** One day's outlines as blocks: groups whose times overlap share one. */
function blocksOf(outlines: ChoiceView["outlines"]): Block[] {
  const blocks: Block[] = [];
  for (const outline of [...outlines].sort((a, b) => a.start - b.start)) {
    const last = blocks[blocks.length - 1];
    if (last && outline.start < last.to) {
      last.to = Math.max(last.to, outline.end);
      last.ids.push(outline.id);
    } else blocks.push({ from: outline.start, to: outline.end, ids: [outline.id] });
  }
  return blocks;
}

/**
 * The parts of the hour from `start` that no block covers, a quarter of an
 * hour at a time (a quarter a block touches is covered): `[from, to)`, in
 * order. A whole free hour is one part; an hour under a block is none.
 */
export function freePartsOf(start: number, blocks: readonly { from: number; to: number }[]): { from: number; to: number }[] {
  const parts: { from: number; to: number }[] = [];
  let open: number | null = null;
  for (let at = start; at < start + 60; at += QUARTER) {
    const covered = blocks.some((block) => block.from < at + QUARTER && at < block.to);
    if (!covered && open === null) open = at;
    if (covered && open !== null) {
      parts.push({ from: open, to: at });
      open = null;
    }
  }
  if (open !== null) parts.push({ from: open, to: start + 60 });
  return parts;
}

/** How deep a cell is shaded, from 0 to 4, against the fullest cell. */
function shadeOf(count: number, most: number): number {
  if (count <= 0 || most <= 0) return 0;
  return Math.max(1, Math.min(4, Math.ceil((count / most) * 4)));
}

export default function PlacingWeek({
  view,
  shown,
  switcher,
  notPlaced,
  onStart,
}: {
  view: PlacingBoardView;
  shown: ChoiceView;
  /** The campus switch and its legend, as the board draws them. */
  switcher: ReactNode;
  /** Not placed, as the board draws it. */
  notPlaced: ReactNode;
  onStart: (weekday: number, from: number) => void;
}) {
  const [pointed, setPointed] = useState<{ weekday: number; start: number } | null>(null);
  const hours = view.hours;
  const first = hours[0]?.start ?? 0;
  const last = (hours[hours.length - 1]?.start ?? first) + 60;
  const rows = Math.max(0, (last - first) / QUARTER);
  const rowOf = (minute: number) => 2 + Math.round((Math.min(Math.max(minute, first), last) - first) / QUARTER);
  const minutes = view.start.minutes;
  const most = Math.max(0, ...shown.cells.flatMap((row) => row.map((cell) => cell.main + cell.also)));
  const drawn = shown.outlines.filter((outline) => outline.end > first && outline.start < last);
  const title = weekTitle(new Set(drawn.map((outline) => outline.id)).size, shown.notPlacedCount);

  const items: ReactNode[] = [];
  view.days.forEach((day, column) => {
    const blocks = blocksOf(drawn.filter((outline) => outline.weekday === day.weekday));
    for (const block of blocks) {
      items.push(
        <div
          key={`b${day.weekday}-${block.from}`}
          className={styles.block}
          style={{ gridColumn: column + 2, gridRow: `${rowOf(block.from)} / ${rowOf(block.to)}` }}
        >
          {block.ids.map((id) => {
            const group = own(view.groups, id);
            if (!group) return null;
            return (
              <span key={id} className={styles.blockGroup}>
                <span className={styles.blockHead}>
                  <span className={styles.blockName}>{group.name}</span>
                  <span className={styles.blockCount}>{group.countLine}</span>
                </span>
                {group.room ? <span className={styles.blockLine}>{group.room}</span> : <span className={`${styles.blockLine} ${styles.warn}`}>{NO_ROOM_YET}</span>}
                {group.clashes > 0 ? <span className={`${styles.blockLine} ${styles.danger}`}>{clashPill(group.clashes)}</span> : null}
              </span>
            );
          })}
        </div>,
      );
    }
    hours.forEach((hour, at) => {
      const parts = freePartsOf(hour.start, blocks);
      if (parts.length === 0) return;
      const count = shown.cells[column]?.[at] ?? { main: 0, also: 0 };
      const could = shown.slots[column]?.[at] ?? { main: 0, also: 0 };
      const onlyAlso = shown.split && count.main === 0 && count.also > 0;
      const cell = [styles.hour, styles[`shade${shadeOf(count.main + count.also, most)}`], onlyAlso ? styles.dashed : ""].filter(Boolean).join(" ");
      const counted = (
        <span className={styles.counted}>
          {!shown.split || count.main > 0 || count.also === 0 ? <span>{count.main}</span> : null}
          {shown.split && count.also > 0 ? <span className={styles.also}>+{count.also}</span> : null}
        </span>
      );
      const whole = parts.length === 1 && parts[0].from === hour.start && parts[0].to === hour.start + 60;
      // A group covering part of the hour: its free part is drawn, and pressed through the hour's whole cell (never under 44px), opening at the free part.
      if (!whole) {
        for (const part of parts) {
          items.push(
            <div
              key={`p${day.weekday}-${part.from}`}
              className={`${cell} ${styles.part}`}
              aria-hidden="true"
              style={{ gridColumn: column + 2, gridRow: `${rowOf(part.from)} / ${rowOf(part.to)}` }}
            >
              {counted}
            </div>,
          );
        }
      }
      const from = parts[0].from;
      // How many could come is counted for a group starting on the hour; a part starting later says "Start a group here" alone.
      const can = from === hour.start ? canMakeHint(could.main + could.also, shown.notPlacedCount) : null;
      const slot = weeklySlotWords(day.weekday, from, minutes);
      items.push(
        <HydratedButton
          key={`h${day.weekday}-${hour.start}`}
          type="button"
          className={whole ? cell : styles.hourTarget}
          style={{ gridColumn: column + 2, gridRow: `${rowOf(hour.start)} / ${rowOf(hour.start + 60)}` }}
          onMouseEnter={() => setPointed({ weekday: day.weekday, start: from })}
          onMouseLeave={() => setPointed(null)}
          onFocus={() => setPointed({ weekday: day.weekday, start: from })}
          onBlur={() => setPointed(null)}
          onClick={() => onStart(day.weekday, from)}
        >
          {whole ? counted : null}
          <span className={styles.hidden}>{` ${hourHintWords(slot)}${can ? ` ${can}.` : ""}`}</span>
        </HydratedButton>,
      );
      if (pointed && pointed.weekday === day.weekday && pointed.start === from) {
        items.push(
          <div
            key="pointed"
            className={styles.start}
            aria-hidden="true"
            style={{ gridColumn: column + 2, gridRow: `${rowOf(from)} / ${rowOf(from + minutes)}` }}
          >
            <span className={styles.startTitle}>{START_A_GROUP_HERE}</span>
            {can ? <span>{can}</span> : null}
          </div>,
        );
      }
    });
  });

  return (
    <div className={styles.row}>
      {notPlaced}
      <section className={styles.week} aria-labelledby="placing-week-calendar-title">
        <div className={styles.head}>
          <h2 id="placing-week-calendar-title" className={styles.title}>
            {title}
          </h2>
          <p className={styles.note}>{NUMBER_IS_FREE}</p>
        </div>
        {switcher}
        <div className={styles.scroll}>
          <div className={styles.calendar} style={{ gridTemplateRows: `auto repeat(${rows}, 0.75rem)` }}>
            <span className={styles.corner} style={{ gridColumn: 1, gridRow: 1 }} />
            {view.days.map((day, column) => (
              <span key={day.weekday} className={styles.day} style={{ gridColumn: column + 2, gridRow: 1 }}>
                {day.label}
              </span>
            ))}
            {hours.map((hour) => (
              <span key={hour.start} className={styles.hourLabel} style={{ gridColumn: 1, gridRow: `${rowOf(hour.start)} / span 4` }}>
                {hour.label}
              </span>
            ))}
            {items}
          </div>
        </div>
      </section>
    </div>
  );
}
