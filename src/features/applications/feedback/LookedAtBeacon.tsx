"use client";

import { useEffect } from "react";

/**
 * RECORDS THAT THE READER LOOKED AT ONE VIEW OF A COURSE'S FEEDBACK TAB
 * (`/api/courses/runs/[runId]/looked-at`), once the view is in the browser
 * and in front of its reader: never while it is drawn on the server, so a
 * link preview or a prefetch marks nothing, and a tab nobody is looking at
 * waits until it is looked at. What the page marks as new was worked out
 * before this, from the reader's last look; the next visit counts from now.
 *
 * It draws nothing and says nothing: a refusal (a view-as session among them)
 * changes nothing on the page. The route asks the tab's gate again and keeps
 * the server's own time.
 */
export default function LookedAtBeacon({ runId, view }: { runId: string; view: "participants" | "facilitators" | "course" }) {
  useEffect(() => {
    let sent = false;
    const send = () => {
      if (sent || document.visibilityState !== "visible") return;
      sent = true;
      document.removeEventListener("visibilitychange", send);
      void fetch(`/api/courses/runs/${encodeURIComponent(runId)}/looked-at`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view }),
        keepalive: true,
      }).catch(() => {});
    };
    send();
    if (!sent) document.addEventListener("visibilitychange", send);
    return () => document.removeEventListener("visibilitychange", send);
  }, [runId, view]);
  return null;
}
