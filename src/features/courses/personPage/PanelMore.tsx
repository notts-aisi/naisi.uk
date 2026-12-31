"use client";

import { useId, useState, type ReactNode } from "react";
import { HydratedButton } from "@/components/ui/Hydrated";
import styles from "./PersonPanel.module.css";

/**
 * "More" at the foot of a person's page on a phone: it opens the actions that
 * exist for them above itself, in the page, so a question one of them asks
 * (a role's, Take off the course's) stays open over the page while it is
 * answered. Pressed again, it closes.
 */
export default function PanelMore({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.more}>
      {open ? (
        <div id={id} className={styles.moreSheet}>
          {children}
        </div>
      ) : null}
      <HydratedButton type="button" className={`${styles.button} ${styles.moreButton}`} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((was) => !was)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="5" cy="12" r="1.3" />
          <circle cx="12" cy="12" r="1.3" />
          <circle cx="19" cy="12" r="1.3" />
        </svg>
        {label}
      </HydratedButton>
    </div>
  );
}
