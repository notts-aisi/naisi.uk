"use client";

import { useCallback } from "react";
import { saveOutcomeOf, type SaveBody, type SaveOutcome } from "@/lib/courses/weekEditor/store";

/**
 * THE ONE WRITE THE EDITOR'S PAGE MAKES: the week, whole, to the week
 * editor's Save (`PUT /api/courses/runs/[runId]/weeks/[weekId]/save`), only
 * when Save is pressed. Its answer is read by `saveOutcomeOf`; a request that
 * never comes back is told apart by whether the browser says it is offline.
 * Nothing is kept anywhere but the page.
 */
export function useSendSave(runId: string, weekId: string): (body: SaveBody) => Promise<SaveOutcome> {
  return useCallback(
    async (body: SaveBody) => {
      const url = `/api/courses/runs/${encodeURIComponent(runId)}/weeks/${encodeURIComponent(weekId)}/save`;
      try {
        const res = await fetch(url, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
        });
        const answer = (await res.json().catch(() => ({}))) as unknown;
        return saveOutcomeOf(res.status, answer);
      } catch {
        return saveOutcomeOf(null, null, typeof navigator === "undefined" ? true : navigator.onLine);
      }
    },
    [runId, weekId],
  );
}
