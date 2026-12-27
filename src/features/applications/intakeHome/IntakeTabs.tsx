"use client";

import { useEffect, useRef } from "react";
import { useSelectedLayoutSegment } from "next/navigation";
import SectionTabs from "@/components/ui/SectionTabs";
import { intakeTabKey, intakeTabs, tabRowStart } from "@/features/applications/editor/programmeTabList";
import styles from "./IntakeFrame.module.css";

/**
 * THE TABS ACROSS AN INTAKE'S PAGES, for an intake of a per-course term: the
 * kit's tabs, drawn from `intakeTabs` (which tab is drawn, and why). Every
 * tab is a link to a page that opens for the reader. Applications is the
 * current tab on each of its pages (`intakeTabKey`); on a course people join
 * by invitation, which has no Applications tab, Ready to send is its own.
 *
 * When the tabs are wider than the row, it scrolls inside itself. When the
 * page opens, the row starts at Home whenever the current tab fits in view
 * beside it, and otherwise at the tab before the current one, so the current
 * tab is in view with the way back beside it (`tabRowStart`); the page itself
 * never scrolls sideways.
 */
export default function IntakeTabs({
  base,
  groupsOpen,
  offerSent,
  groupsOut,
  groups,
  weeks,
  invitation = false,
  applications = null,
}: {
  /** The intake's own address, with no trailing slash. */
  base: string;
  groupsOpen: boolean;
  offerSent: boolean;
  groupsOut: boolean;
  groups: number | null;
  weeks: number | null;
  /** People join it by invitation: no Applications tab, and Ready to send a tab of its own. */
  invitation?: boolean;
  /** The number beside Applications, or null to draw none. */
  applications?: number | null;
}) {
  const active = useSelectedLayoutSegment();
  const box = useRef<HTMLDivElement>(null);
  const tabs = intakeTabs({ groupsOpen, offerSent, groupsOut, groups, weeks, current: active, invitation, applications });

  useEffect(() => {
    const row = box.current?.querySelector("nav");
    const here = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !here || row.scrollWidth <= row.clientWidth) return;
    const from = row.getBoundingClientRect().left - row.scrollLeft;
    const rect = here.getBoundingClientRect();
    const before = here.previousElementSibling as HTMLElement | null;
    row.scrollLeft = tabRowStart(
      row.clientWidth,
      { left: rect.left - from, right: rect.right - from },
      before ? { left: before.getBoundingClientRect().left - from } : null,
    );
  }, [active]);

  // No tab to draw (a reviewer on a course people join by invitation): no bar.
  if (tabs.length === 0) return null;
  return (
    <div ref={box} className={styles.tabs}>
      <SectionTabs
        ariaLabel="Sections"
        current={intakeTabKey(active, invitation) ?? ""}
        tabs={tabs.map((tab) => ({
          key: tab.segment,
          label: tab.label,
          href: `${base}/${tab.segment}`,
          ...(typeof tab.count === "number" ? { count: tab.count } : {}),
        }))}
      />
    </div>
  );
}
