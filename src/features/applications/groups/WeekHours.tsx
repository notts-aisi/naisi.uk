import { HydratedButton } from "@/components/ui/Hydrated";
import styles from "./WeekHours.module.css";

/**
 * THE WEEK, SIDEWAYS: how many people can make each hour, the hours across
 * and the days down (Monday to Sunday), for the Groups tab of an intake.
 * Shared by "When people are free" and the placing board's own view of the
 * week, so both draw a count one way.
 *
 * EVERY CELL CARRIES ITS NUMBER, so the shade (deeper the more people) is
 * never the only signal. Each group with a weekly time is outlined across the
 * hours it meets, in place of their cells, with its name and count: "Group 2
 * 9 of 24" with every campus counted (`of`), or, with a campus chosen
 * (`split`), its count of people whose main campus it is and, lighter and
 * dashed, "+2" more who said they can also get there that kind of day. Two
 * groups that meet at once share one outline, each named in it.
 *
 * What it is handed is counts and names: no week reaches it, and it reads
 * nothing. Nothing in it can be pressed unless the page hands it `onHour`:
 * then every hour not under an outline is a button with its count in it (the
 * placing board starts a group from one), at least 44px tall on a phone.
 *
 * A table, so a screen reader hears each count with its day and hour. Wider
 * than a phone: it scrolls sideways inside its own box, never the page.
 */

export type HourCount = { main: number; also: number };

export type HourOutline = HourCount & { id: string; name: string; weekday: number; start: number; end: number };

type Props = {
  /** What the table is, for a screen reader. */
  caption: string;
  /** The hours across: each one's start in minutes past midnight, and its label ("9am"). */
  hours: readonly { start: number; label: string }[];
  /** The days down, Monday first: `Date.getDay()` numbers and their labels ("Mon"). */
  days: readonly { weekday: number; label: string }[];
  /** `cells[day][hour]`, in the order of `days` and `hours`. */
  cells: readonly (readonly HourCount[])[];
  groups: readonly HourOutline[];
  /** "of 24" after a group's count with every campus counted; null with a campus chosen. */
  of: number | null;
  /** A campus is chosen: each count is split into the main campus's and "+n" more. */
  split: boolean;
  /**
   * Makes every hour not under a group's outline a button: pressed, it is
   * handed the day and the hour's start. The page that passes it routes the
   * press through its own gated action. The count stays in the button, so
   * shade is still not the only signal.
   */
  onHour?: (weekday: number, start: number) => void;
  /** What a screen reader hears after a pressable hour's count ("Start a group here: {day}, {from} to {to}."). */
  hourHint?: (weekday: number, start: number) => string;
};

type Block = { from: number; to: number; groups: HourOutline[] };

/** The hour columns a stretch of minutes touches, as indexes, or null when it falls outside every one. */
function columnsOf(hours: readonly { start: number }[], start: number, end: number): { from: number; to: number } | null {
  const touched = hours.map((hour, at) => (hour.start < end && start < hour.start + 60 ? at : -1)).filter((at) => at >= 0);
  return touched.length > 0 ? { from: touched[0], to: touched[touched.length - 1] } : null;
}

/** One day's groups as outlines: groups whose hours overlap share one. */
function blocksOf(hours: readonly { start: number }[], groups: readonly HourOutline[]): Block[] {
  const blocks: Block[] = [];
  for (const group of [...groups].sort((a, b) => a.start - b.start)) {
    const span = columnsOf(hours, group.start, group.end);
    if (!span) continue;
    const last = blocks[blocks.length - 1];
    if (last && span.from <= last.to) {
      last.to = Math.max(last.to, span.to);
      last.groups.push(group);
    } else blocks.push({ from: span.from, to: span.to, groups: [group] });
  }
  return blocks;
}

/** How deep a cell is shaded, from 0 to 4, against the fullest cell. */
function shadeOf(count: number, most: number): number {
  if (count <= 0 || most <= 0) return 0;
  return Math.max(1, Math.min(4, Math.ceil((count / most) * 4)));
}

function Counted({ count, split }: { count: HourCount; split: boolean }) {
  if (!split) return <span className={styles.count}>{count.main}</span>;
  return (
    <span className={styles.split}>
      {count.main > 0 || count.also === 0 ? <span className={styles.count}>{count.main}</span> : null}
      {count.also > 0 ? <span className={styles.also}>+{count.also}</span> : null}
    </span>
  );
}

export default function WeekHours({ caption, hours, days, cells, groups, of, split, onHour, hourHint }: Props) {
  const most = Math.max(0, ...cells.flatMap((row) => row.map((cell) => cell.main + cell.also)));
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <caption className={styles.caption}>{caption}</caption>
        <thead>
          <tr>
            <td className={styles.corner} />
            {hours.map((hour) => (
              <th key={hour.start} scope="col" className={styles.hour}>
                {hour.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day, row) => {
            const blocks = blocksOf(
              hours,
              groups.filter((group) => group.weekday === day.weekday),
            );
            const cellsOut = [];
            for (let at = 0; at < hours.length; at += 1) {
              const block = blocks.find((each) => each.from === at);
              if (block) {
                cellsOut.push(
                  <td key={`g${at}`} colSpan={block.to - block.from + 1} className={styles.groupCell}>
                    <span className={styles.groups}>
                      {block.groups.map((group) => (
                        <span key={group.id} className={styles.group}>
                          <span className={styles.groupName}>{group.name}</span>{" "}
                          {split ? (
                            <Counted count={group} split />
                          ) : (
                            <span className={styles.count}>{`${group.main} of ${of ?? 0}`}</span>
                          )}
                        </span>
                      ))}
                    </span>
                  </td>,
                );
                at = block.to;
                continue;
              }
              const count = cells[row]?.[at] ?? { main: 0, also: 0 };
              const onlyAlso = split && count.main === 0 && count.also > 0;
              const start = hours[at].start;
              cellsOut.push(
                <td
                  key={at}
                  className={[styles.cell, onHour ? styles.pressable : "", styles[`shade${shadeOf(count.main + count.also, most)}`], onlyAlso ? styles.dashed : ""].filter(Boolean).join(" ")}
                >
                  {onHour ? (
                    <HydratedButton type="button" className={styles.hourButton} onClick={() => onHour(day.weekday, start)}>
                      <Counted count={count} split={split} />
                      {hourHint ? <span className={styles.caption}>{` ${hourHint(day.weekday, start)}`}</span> : null}
                    </HydratedButton>
                  ) : (
                    <Counted count={count} split={split} />
                  )}
                </td>,
              );
            }
            return (
              <tr key={day.weekday}>
                <th scope="row" className={styles.day}>
                  {day.label}
                </th>
                {cellsOut}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
