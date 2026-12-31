"use client";

import { useState } from "react";
import Link from "next/link";
import { useHydrated } from "@/hooks/useHydrated";
import type { GridCell, GridSection, GridView } from "@/lib/courses/coursework/gridLoad";
import Word from "./Word";
import styles from "./grid.module.css";

/**
 * THE WIDE GRID of an intake's Coursework tab: a row a group (pressing it
 * opens or closes its people), then its people, a week a column, scrolling
 * inside its own card. Every word and address was worked out on the server
 * (`loadCourseworkGrid`); this holds only which groups are open, starting
 * from the server's choice (those with something to read on the reading
 * list's week, or every group a filter or a chosen group shows).
 */

function Cell({ cell }: { cell: GridCell }) {
  if (!cell.word) return null;
  if (!cell.href) return <span className={styles.cellStill}><Word cell={cell} /></span>;
  return (
    <Link href={cell.href} className={styles.cellLink} aria-label={cell.aria ?? undefined}>
      <Word cell={cell} />
    </Link>
  );
}

function Section({ section, columns, open, live, onToggle }: { section: GridSection; columns: GridView["columns"]; open: boolean; live: boolean; onToggle: () => void }) {
  return (
    <tbody>
      <tr className={styles.groupRow}>
        <th scope="rowgroup" className={`${styles.nameCol} ${styles.groupHead}`}>
          <button type="button" className={styles.groupButton} aria-expanded={open} disabled={!live} onClick={onToggle}>
            <svg className={open ? `${styles.chevron} ${styles.chevronOpen}` : styles.chevron} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="M6 9l6 6 6-6" />
            </svg>
            <span className={styles.groupName}>{section.title}</span>
            {section.when && <span className={styles.groupWhen}>{section.when}</span>}
          </button>
        </th>
        {columns.map((column, index) => (
          <td key={column.weekNumber} className={styles.groupCount}>
            {section.counts[index] ?? ""}
          </td>
        ))}
      </tr>
      {open &&
        section.rows.map((row) => (
          <tr key={row.uid}>
            <th scope="row" className={`${styles.nameCol} ${styles.rowHead}`}>
              <Link href={row.href} className={styles.person}>
                {row.name}
              </Link>
              {row.marks.map((mark) => (
                <span key={mark} className={styles.pill}>
                  {mark}
                </span>
              ))}
            </th>
            {row.cells.map((cell) => (
              <td key={cell.weekNumber} className={styles.td}>
                <Cell cell={cell} />
              </td>
            ))}
          </tr>
        ))}
    </tbody>
  );
}

/** Handed the columns and the sections alone: nothing else of the view crosses to the browser twice. */
export default function GridTable({ columns, sections, label, nameHead }: { columns: GridView["columns"]; sections: GridSection[]; label: string; nameHead: string }) {
  // Before the page is live a press would reach no handler, so the group rows wait for it.
  const live = useHydrated();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(sections.filter((section) => section.open).map((section) => section.key)));
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  return (
    // The weeks scroll inside the card, never the page; a keyboard can scroll it too.
    <div className={styles.scroll} role="region" aria-label={label} tabIndex={0}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col" className={`${styles.th} ${styles.nameCol}`}>
              {nameHead}
            </th>
            {columns.map((column) => (
              <th key={column.weekNumber} scope="col" className={styles.th}>
                {column.label}
                {column.title && <span className={styles.thTitle}>{column.title}</span>}
              </th>
            ))}
          </tr>
        </thead>
        {sections.map((section) => (
          <Section key={section.key} section={section} columns={columns} open={open.has(section.key)} live={live} onToggle={() => toggle(section.key)} />
        ))}
      </table>
    </div>
  );
}
