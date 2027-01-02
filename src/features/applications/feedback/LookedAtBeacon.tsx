"use client";

import { useEffect, useRef } from "react";
import { lookedAtWatch, type LeaveEnv } from "./lookedAtWatch";

/** The browser's page, as the watch reads it. */
function browserPage(): LeaveEnv {
  return {
    visible: () => document.visibilityState === "visible",
    on: (event, handler) => {
      if (event === "pagehide") window.addEventListener("pagehide", handler);
      else document.addEventListener("visibilitychange", handler);
    },
    off: (event, handler) => {
      if (event === "pagehide") window.removeEventListener("pagehide", handler);
      else document.removeEventListener("visibilitychange", handler);
    },
    later: (task) => window.setTimeout(task, 0),
    cancel: (timer) => window.clearTimeout(timer as number),
  };
}

/**
 * RECORDS THAT THE READER LOOKED AT ONE VIEW OF A COURSE'S FEEDBACK TAB
 * (`/api/courses/runs/[runId]/looked-at`), WHEN THEY LEAVE IT
 * (`lookedAtWatch`): a move to another page or to the tab's other view, or
 * the page going away (closed, reloaded, or left for another site); never
 * the browser tab merely going hidden. Once for each mount, and only after
 * the view was in front of its reader. Never while it is drawn on the
 * server, so a link preview or a prefetch marks nothing. What the page marks
 * as new was worked out from the reader's last look, and stays so while they
 * open one week after another (a press of a week changes only `?week=`, and
 * this stays mounted).
 *
 * `drawnAt` is the SERVER'S OWN TIME OF THE DRAW the reader has in front of
 * them (in milliseconds; the moment the page was drawn, made on the server
 * before it read anything), handed afresh on every draw: a press of a week
 * hands the newest. The post carries the newest it was handed, never the
 * moment of leaving, so whatever arrived after the last draw is still new
 * next time. The route stores the earlier of it and its own clock, and never
 * moves a stored look back.
 *
 * It draws nothing and says nothing: a refusal (a view-as session among them)
 * changes nothing on the page. The route asks the tab's gate again.
 */
export default function LookedAtBeacon({ runId, view, drawnAt }: { runId: string; view: "participants" | "facilitators" | "course"; drawnAt: number }) {
  const watch = useRef<ReturnType<typeof lookedAtWatch> | null>(null);
  const newest = useRef(drawnAt);
  useEffect(() => {
    // A copy the router kept (the browser's Back) can hand an older draw: the newest stands.
    if (drawnAt > newest.current) newest.current = drawnAt;
  }, [drawnAt]);
  useEffect(() => {
    watch.current ??= lookedAtWatch(browserPage());
    return watch.current(() => {
      void fetch(`/api/courses/runs/${encodeURIComponent(runId)}/looked-at`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view, drawnAt: newest.current }),
        keepalive: true,
      }).catch(() => {});
    });
  }, [runId, view]);
  return null;
}
