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
 * (`lookedAtWatch`): a move to another page or to the tab's other view, the
 * page going away, or the browser tab going hidden; once for each mount, and
 * only after the view was in front of its reader. Never while it is drawn on
 * the server, so a link preview or a prefetch marks nothing. What the page
 * marks as new was worked out from the reader's last look, and stays so while
 * they open one week after another (a press of a week changes only `?week=`,
 * and this stays mounted); the next visit counts from when they left.
 *
 * It draws nothing and says nothing: a refusal (a view-as session among them)
 * changes nothing on the page. The route asks the tab's gate again and keeps
 * the server's own time.
 */
export default function LookedAtBeacon({ runId, view }: { runId: string; view: "participants" | "facilitators" | "course" }) {
  const watch = useRef<ReturnType<typeof lookedAtWatch> | null>(null);
  useEffect(() => {
    watch.current ??= lookedAtWatch(browserPage());
    return watch.current(() => {
      void fetch(`/api/courses/runs/${encodeURIComponent(runId)}/looked-at`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view }),
        keepalive: true,
      }).catch(() => {});
    });
  }, [runId, view]);
  return null;
}
