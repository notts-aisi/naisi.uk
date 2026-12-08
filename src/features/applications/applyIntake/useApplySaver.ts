"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveRequest, type SaveBody } from "./client";

/**
 * Saving as somebody goes, one section at a time.
 *
 * The screen says WHAT changed (a question of a section, or the week); this
 * decides WHEN: a couple of seconds after the last change, at the latest
 * after a longer stretch of typing, at once when the person moves on, and as
 * the page is put away. One request is in flight at a time. A failed save
 * says so, keeps what was typed, and is tried again unless trying again
 * cannot help (the intake has closed, the session has ended).
 *
 * NOTHING IS SAVED UNTIL THE PERSON HAS DONE SOMETHING: the first save is what
 * creates an application, and somebody who opened the page and left has not
 * started one.
 *
 * THE ONE PROMISE: "saved" is said only when the last thing the screen holds
 * is the last thing the server accepted.
 */

export type SaverState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "failed"; message: string; final: boolean; status: number };

const SETTLE_MS = 2000;
const MAX_WAIT_MS = 12_000;
const RETRY_FIRST_MS = 4000;
const RETRY_MAX_MS = 30_000;

/** What is waiting to be saved: each changed answer with the value it has now, and the week as it is now. */
type Pending = { sections: Map<string, Map<string, unknown>>; week: string[] | null };

export function useApplySaver({
  termId,
  intakeId,
  started,
}: {
  termId: string;
  intakeId: string;
  started: boolean;
}) {
  const [state, setState] = useState<SaverState>({ kind: "idle" });
  const pending = useRef<Pending>({ sections: new Map(), week: null });
  const began = useRef(started);
  const flight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const since = useRef<number | null>(null);
  const retryMs = useRef(RETRY_FIRST_MS);
  const stopped = useRef(false);
  const later = useRef<() => void>(() => {});
  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const schedule = useCallback(
    (delay: number) => {
      clear();
      timer.current = setTimeout(() => later.current(), delay);
    },
    [clear],
  );

  const empty = () => pending.current.sections.size === 0 && pending.current.week === null;

  /** Save what is waiting. `confirm` starts the application even when nothing is waiting. */
  const flush = useCallback(
    async (leaving = false, confirm = false): Promise<boolean> => {
      clear();
      if (stopped.current) return false;
      while (flight.current) await flight.current;
      if (empty() && (began.current || !confirm)) {
        since.current = null;
        setState((now) => (now.kind === "saving" ? { kind: "saved", at: Date.now() } : now));
        return true;
      }
      const taken = pending.current;
      pending.current = { sections: new Map(), week: null };
      setState({ kind: "saving" });
      const attempt = (async () => {
        const bodies: SaveBody[] = [];
        for (const [setId, held] of taken.sections) {
          bodies.push({ kind: "answers", setId, answers: Object.fromEntries(held) });
        }
        if (taken.week) bodies.push({ kind: "week", days: taken.week });
        if (bodies.length === 0) bodies.push({ kind: "start" });
        for (const body of bodies) {
          const result = await saveRequest(termId, intakeId, body, leaving);
          if (!result.ok) {
            // Put back what was not saved, so the next try carries it.
            // A newer value for the same question, typed meanwhile, wins.
            for (const [setId, held] of taken.sections) {
              const now = pending.current.sections.get(setId) ?? new Map<string, unknown>();
              for (const [id, value] of held) if (!now.has(id)) now.set(id, value);
              pending.current.sections.set(setId, now);
            }
            if (taken.week && pending.current.week === null) pending.current.week = taken.week;
            const final = !result.retry && result.status >= 400 && result.status < 500;
            if (final) stopped.current = true;
            setState({ kind: "failed", message: result.error, final, status: result.status });
            return false;
          }
          began.current = true;
        }
        since.current = null;
        retryMs.current = RETRY_FIRST_MS;
        return true;
      })();
      flight.current = attempt;
      const ok = await attempt;
      flight.current = null;
      if (ok) {
        if (empty()) setState({ kind: "saved", at: Date.now() });
        else schedule(SETTLE_MS);
      } else if (!stopped.current) {
        schedule(retryMs.current);
        retryMs.current = Math.min(RETRY_MAX_MS, retryMs.current * 2);
      }
      return ok;
    },
    [termId, intakeId, clear, schedule],
  );

  useEffect(() => {
    later.current = () => void flush();
  }, [flush]);

  const touch = useCallback(() => {
    if (stopped.current) return;
    const now = Date.now();
    if (since.current === null) since.current = now;
    setState((current) => (current.kind === "failed" ? current : { kind: "saving" }));
    schedule(Math.max(0, Math.min(SETTLE_MS, MAX_WAIT_MS - (now - since.current))));
  }, [schedule]);

  const changed = useCallback(
    (setId: string, questionId: string, value: unknown) => {
      const held = pending.current.sections.get(setId) ?? new Map<string, unknown>();
      held.set(questionId, value);
      pending.current.sections.set(setId, held);
      touch();
    },
    [touch],
  );
  const weekChanged = useCallback((days: string[]) => {
    pending.current.week = days;
    touch();
  }, [touch]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") void flush(true);
    };
    const gone = () => void flush(true);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", gone);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", gone);
      clear();
    };
  }, [flush, clear]);

  return { state, changed, weekChanged, flush };
}
