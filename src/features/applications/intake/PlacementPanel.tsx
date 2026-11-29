"use client";

import { useEffect, useState } from "react";
import type { PlacementView } from "@/lib/applications/intake/placement";
import type { SecondPlaceView } from "@/lib/applications/intake/secondPlace";
import PlacementBox from "./PlacementBox";
import SecondPlaceBox from "./SecondPlaceBox";
import styles from "./PlacementBox.module.css";

/**
 * The Placement box beside one application, for an admin: the same box, and
 * the same answer, whichever programme the application is opened from
 * (`src/lib/applications/intake/placement.ts`). Once decisions have gone out
 * there is nothing to place, and its place is the second place box
 * (`src/lib/applications/intake/secondPlace.ts`). Read when the screen opens;
 * keyed by the applicant on the screen, so the next application never shows
 * the last one's.
 */
export default function PlacementPanel({ apiBase, applicantUid }: { apiBase: string; applicantUid: string }) {
  const [view, setView] = useState<PlacementView | null>(null);
  const [second, setSecond] = useState<SecondPlaceView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const response = await fetch(`${apiBase}/applications/${encodeURIComponent(applicantUid)}/placement`);
        const data = (await response.json().catch(() => ({}))) as { placement?: PlacementView; error?: string };
        if (!live) return;
        if (response.status === 409) {
          // Decision day has gone out: nothing to place, and a second place may be given
          // beside a place they hold. Somebody with neither has no box.
          const after = await fetch(`${apiBase}/applications/${encodeURIComponent(applicantUid)}/second-place`);
          const read = (await after.json().catch(() => ({}))) as { secondPlace?: SecondPlaceView };
          const shown = read.secondPlace && (read.secondPlace.holds !== null || read.secondPlace.given.length > 0);
          if (live && after.ok && shown) setSecond(read.secondPlace ?? null);
          return;
        }
        if (!response.ok || !data.placement) {
          // Not in the term: nothing to place.
          setProblem(response.status === 404 ? null : (data.error ?? "This couldn’t be loaded."));
          return;
        }
        setView(data.placement);
      } catch {
        if (live) setProblem("The placement couldn’t be loaded. Check your connection.");
      }
    })();
    return () => {
      live = false;
    };
  }, [apiBase, applicantUid]);

  if (problem) return <p className={styles.error}>{problem}</p>;
  if (second) return <SecondPlaceBox apiBase={apiBase} view={second} />;
  if (!view) return null;
  return <PlacementBox apiBase={apiBase} view={view} />;
}
