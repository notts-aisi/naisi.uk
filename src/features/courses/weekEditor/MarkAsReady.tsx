"use client";

import { useId, useState } from "react";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { missingOf, peopleWithWorkOf, readyPressOf } from "@/lib/courses/weekEditor/missing";
import { READY_WORDS } from "@/lib/courses/weekEditor/words/ready";
import type { ToolProps } from "./tools";
import styles from "./ready.module.css";

/**
 * "MARK AS READY", in the top bar, through the one route that stores Ready
 * (`PUT /api/courses/runs/[runId]/weeks/[weekId]/ready`, which publishes the
 * week it marks and emails nobody). Off while the week has nothing in it,
 * while it still lacks anything (`missingOf`, the one list the panel shows)
 * and while anything typed is not saved, each with one line saying why. On a
 * week marked ready it reads "Not ready" and takes Ready back through the
 * same route; on a week people have work in it asks first, in the kit's
 * dialog, saying how many at least (counted, never named). The route's
 * answer is told to the store (`setFacts`), so the top bar says it at once;
 * a refusal is said in the route's own words.
 */
export default function MarkAsReady({ data, blocks, unsaved, readOnly, facts, setFacts }: ToolProps) {
  const { runId, weekId, weekNumber } = data;
  const whyId = useId();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const press = readyPressOf({ ready: facts.ready, empty: blocks.length === 0, missing: missingOf(blocks), unsaved, readOnly, busy });
  const people = peopleWithWorkOf(data.counts);

  async function send(ready: boolean) {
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
        setProblem(typeof body.error === "string" && body.error ? body.error : READY_WORDS.notSaved);
        return;
      }
      // Marking ready publishes the week in the same write; taking it back leaves Published as it is.
      setFacts(ready ? { ready: true, published: true } : { ready: false });
    } catch {
      setProblem(READY_WORDS.unreachable);
    } finally {
      setBusy(false);
    }
  }

  function pressed() {
    if (!press.on) return;
    // Taking Ready back from a week people have work in asks first; with nobody's work in it, it goes ahead.
    if (press.ready && people > 0) {
      setAsking(true);
      return;
    }
    void send(!press.ready);
  }

  return (
    <span className={styles.ready}>
      <HydratedUiButton size="md" variant="secondary" disabled={!press.on} aria-describedby={press.why ? whyId : undefined} onClick={pressed}>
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
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={READY_WORDS.notReadyTitle(weekNumber)}
        body={
          <>
            <p>{READY_WORDS.notReadyPeople(people, weekNumber)}</p>
            <p>{READY_WORDS.notReadyShut}</p>
          </>
        }
        confirmLabel={READY_WORDS.notReadyConfirm}
        cancelLabel={READY_WORDS.keepReady}
        danger
        onConfirm={() => {
          setAsking(false);
          void send(false);
        }}
      />
    </span>
  );
}
