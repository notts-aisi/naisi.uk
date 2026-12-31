"use client";

import { useEffect, useState } from "react";
import ViewLinks from "@/components/ui/ViewLinks";
import { readSuggested } from "./committeeCalls";
import { flagsViewLinks, type FlagsView } from "./flagViews";

/**
 * THE FLAGS PAGE'S TWO VIEWS, under its heading: Every flag, and Suggested
 * for the committee with the number of people it lists. The second view
 * hands its own count (`count`); on Every flag the count is asked of the
 * list's route, which reads no flag and records no opening, and is left off
 * when that cannot be read.
 */
export default function FlagsViews({ current, count }: { current: FlagsView; count?: number | null }) {
  const [asked, setAsked] = useState<number | null>(null);
  const handed = count !== undefined;

  useEffect(() => {
    if (handed) return;
    let cancelled = false;
    readSuggested()
      .then((rows) => {
        if (!cancelled) setAsked(rows.length);
      })
      .catch(() => {
        // The links work without the number.
      });
    return () => {
      cancelled = true;
    };
  }, [handed]);

  return <ViewLinks ariaLabel="Views" current={current} views={flagsViewLinks(handed ? (count ?? null) : asked)} />;
}
