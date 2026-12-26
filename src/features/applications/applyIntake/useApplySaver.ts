"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SaveQueue, type SaverState } from "./saveQueue";
import type { CampusSaveBody } from "./client";

export type { SaverState };

/**
 * The React side of saving as somebody goes (`./saveQueue.ts` is the queue and
 * says what it does). It keeps one queue for the screen's life, shows its
 * state, and puts what is waiting away when the screen goes: on `pagehide`
 * and `visibilitychange` (a phone switching apps), on `beforeunload` (leaving
 * the site, with the browser's own question when something is unsaved), and
 * when the component unmounts, which is every way out inside the app: "Finish
 * later", "Close", a link, the browser's Back.
 */
export function useApplySaver({ termId, intakeId, started }: { termId: string; intakeId: string; started: boolean }) {
  const [state, setState] = useState<SaverState>({ kind: "idle" });
  const queue = useRef<SaveQueue | null>(null);
  if (queue.current === null) queue.current = new SaveQueue({ termId, intakeId, started, onState: setState });

  useEffect(() => {
    const current = queue.current;
    if (!current) return;
    const hide = () => {
      if (document.visibilityState === "hidden") void current.flush(true);
    };
    const gone = () => void current.flush(true);
    const asking = (event: BeforeUnloadEvent) => {
      if (!current.dirty) return;
      void current.flush(true);
      event.preventDefault();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", gone);
    window.addEventListener("beforeunload", asking);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", gone);
      window.removeEventListener("beforeunload", asking);
      void current.dispose();
    };
  }, []);

  const changed = useCallback((setId: string, questionId: string, value: unknown) => queue.current?.changed(setId, questionId, value), []);
  const weekChanged = useCallback((days: string[]) => queue.current?.weekChanged(days), []);
  const campusChanged = useCallback((campus: CampusSaveBody) => queue.current?.campusChanged(campus), []);
  const flush = useCallback((leaving = false, confirm = false) => queue.current?.flush(leaving, confirm) ?? Promise.resolve(true), []);
  const failure = useCallback(() => queue.current?.failure() ?? null, []);
  return { state, changed, weekChanged, campusChanged, flush, failure };
}
