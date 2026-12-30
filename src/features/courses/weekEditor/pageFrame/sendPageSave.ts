"use client";

import { useCallback } from "react";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { COURSE_PAGE_WORDS } from "@/lib/courses/weekEditor/words/coursePages";

/**
 * THE ONE WRITE A COURSE PAGE IN THE EDITOR MAKES: the page, whole, to its
 * Save (`PUT /api/courses/runs/[runId]/guide/[doc]/save`), only when Save is
 * pressed, with the mark of the page as it was opened. Nothing is kept
 * anywhere but the page. Its answer is read by `pageSaveOutcomeOf`; a request
 * that never comes back is told apart by whether the browser says it is
 * offline.
 */

export type PageSaveBody = { mark: string; page: Record<string, unknown> };

export type PageSaveOutcome =
  | { kind: "saved"; mark: string }
  | { kind: "nothing"; mark: string }
  | { kind: "refused"; problem: string; problems: string[] };

/** The route's answer as the page says it. The gate's bare word gets the page's own sentence. */
export function pageSaveOutcomeOf(status: number | null, body: unknown, page: string, online = true): PageSaveOutcome {
  const raw = body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (status === null) return { kind: "refused", problem: online ? EDITOR_WORDS.failed : EDITOR_WORDS.offline, problems: [] };
  if (status >= 200 && status < 300 && typeof raw.mark === "string") return { kind: raw.saved === true ? "saved" : "nothing", mark: raw.mark };
  if (status === 401) return { kind: "refused", problem: EDITOR_WORDS.signedOut, problems: [] };
  if (raw.error === "Forbidden") return { kind: "refused", problem: COURSE_PAGE_WORDS.notAllowed(page), problems: [] };
  const problems = Array.isArray(raw.problems) ? raw.problems.filter((each): each is string => typeof each === "string") : [];
  if (typeof raw.error === "string" && raw.error.trim()) return { kind: "refused", problem: raw.error, problems: problems.slice(1) };
  return { kind: "refused", problem: EDITOR_WORDS.failed, problems: [] };
}

export function useSendPageSave(runId: string, doc: "start-here" | "glossary", page: string): (body: PageSaveBody) => Promise<PageSaveOutcome> {
  return useCallback(
    async (body: PageSaveBody) => {
      try {
        const res = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/guide/${encodeURIComponent(doc)}/save`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
        });
        return pageSaveOutcomeOf(res.status, await res.json().catch(() => ({})), page);
      } catch {
        return pageSaveOutcomeOf(null, null, page, typeof navigator === "undefined" ? true : navigator.onLine);
      }
    },
    [runId, doc, page],
  );
}
