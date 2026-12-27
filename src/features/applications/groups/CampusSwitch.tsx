"use client";

import SegmentedControl from "@/components/ui/SegmentedControl";
import { CAMPUS_SWITCH_LABEL } from "@/lib/applications/intakes/whenFree/words";
import styles from "./CampusSwitch.module.css";

/**
 * THE CAMPUS SWITCH ABOVE THE SIDEWAYS WEEK (`./WeekHours.tsx`): "All", then
 * each campus, each with its count beside its name. Shared by every view of
 * an intake's Groups tab that draws the week, and each hands it its own
 * counts: "When people are free" counts the main campuses of everybody
 * coming, the placing board those of the people not yet placed.
 *
 * It only chooses: the caller keeps the value and decides what a choice
 * shows. Every option is at least 44px tall on a phone (the kit's `touch`).
 */

export type CampusSwitchOption<T extends string> = {
  value: T;
  /** "All", "Jubilee". */
  label: string;
  count: number;
};

export default function CampusSwitch<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly CampusSwitchOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <SegmentedControl
      ariaLabel={CAMPUS_SWITCH_LABEL}
      touch
      value={value}
      onChange={onChange}
      options={options.map((each) => ({
        value: each.value,
        label: (
          <span className={styles.option}>
            {each.label} <span className={styles.count}>{each.count}</span>
          </span>
        ),
      }))}
    />
  );
}
