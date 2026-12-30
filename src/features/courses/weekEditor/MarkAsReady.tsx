"use client";

import { useId, useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { missingOf, readyPressOf } from "@/lib/courses/weekEditor/missing";
import type { ToolProps } from "./tools";
import styles from "./ready.module.css";

/**
 * "MARK AS READY", in the top bar, through the one route that stores Ready
 * (`PUT /api/courses/runs/[runId]/weeks/[weekId]/ready`, which publishes the
 * week it marks and emails nobody). Off while the week still lacks anything
 * (`missingOf`, the one list the panel shows) and while anything typed is
 * not saved, each with one line saying why. On a week marked ready it reads
 * "Not ready" and takes Ready back through the same route. The route's
 * answer is told to the store (`setFacts`), so the top bar says it at once;
 * a refusal is said in the route's own words.
 */
export default function MarkAsReady({ data, blocks, unsaved, readOnly, facts, setFacts }: ToolProps) {
  const { runId, weekId } = data;
  const whyId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const press = readyPressOf({ ready: facts.ready, missing: missingOf(blocks), unsaved, readOnly, busy });

  async function mark() {
    if (!press.on) return;
    const ready = !press.ready;
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/weeks/${encodeURIComponent(weekId)}/ready`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ready }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (!res.ok) {
        setProblem(typeof body.error === "string" && body.error ? body.error : "That didn’t save. Try again.");
        return;
      }
      // Marking ready publishes the week in the same write; taking it back leaves Published as it is.
      setFacts(ready ? { ready: true, published: true } : { ready: false });
    } catch {
      setProblem("Couldn’t reach the site. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={styles.ready}>
      <HydratedUiButton size="md" variant="secondary" disabled={!press.on} aria-describedby={press.why ? whyId : undefined} onClick={() => void mark()}>
        {press.label}
      </HydratedUiButton>
      {press.why && (
        <span id={whyId} className={styles.why}>
          {press.why}
        </span>
      )}
      {problem && (
        <span className={styles.problem} role="alert">
          {problem}
        </span>
      )}
    </span>
  );
}
