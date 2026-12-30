"use client";

import { useId, useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import SeeAsTypedWeek from "@/features/courses/seeItAs/SeeAsTypedWeek";
import { readsAsAGroup, type SeeAsRole } from "@/lib/courses/seeItAs/roles";
import type { SeeTypedAnswer } from "@/lib/courses/seeItAs/typed";
import { SEE_IT_AS } from "@/lib/courses/seeItAs/words";
import { SEE_TYPED_WORDS } from "@/lib/courses/weekEditor/words/seeItAs";
import type { ToolProps } from "./tools";
import styles from "./seeItAs.module.css";

/**
 * "SEE IT AS", in the top bar: the week as the page holds it at the moment
 * of the press, saved or not, seen as one of "See it as"'s readers (a
 * participant to start). The press, and each choice of reader or group in the
 * view, asks the one route that draws a typed week
 * (`POST /api/courses/runs/[runId]/weeks/[weekId]/see-as`), which reads and
 * writes nothing of anybody's; nothing is asked before the press. The answer
 * is drawn by `SeeAsTypedWeek`, over the editor, which stays where it is
 * underneath: "Back to editing" (or Escape) closes the view, and every word
 * typed is where it was. "Go to it" beside a missing thing closes it and
 * chooses that block.
 *
 * While the request is on its way the press says so beside it; when it is
 * refused, or never comes back, one sentence says why, in the route's own
 * words where it has some, and the page is as it was.
 */

/** What a press came to: the week drawn, or one sentence saying why not. */
export type SeeTypedOutcome = { ok: true; answer: SeeTypedAnswer } | { ok: false; problem: string };

/** The route's answer as the tool says it. The gate's bare code gets the page's own sentence. */
export function seeTypedOutcomeOf(status: number, body: unknown): SeeTypedOutcome {
  const raw = body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (status >= 200 && status < 300 && "payload" in raw && "week" in raw) return { ok: true, answer: body as SeeTypedAnswer };
  if (raw.error === "Forbidden") return { ok: false, problem: SEE_TYPED_WORDS.notAllowed };
  if (typeof raw.error === "string" && raw.error.trim()) return { ok: false, problem: raw.error };
  return { ok: false, problem: SEE_TYPED_WORDS.failed };
}

export default function SeeItAsTool({ data, title, blocks, facts, select }: ToolProps) {
  const { runId, weekId, weekNumber } = data;
  const pressId = useId();
  const [shown, setShown] = useState<{ role: SeeAsRole; answer: SeeTypedAnswer } | null>(null);
  // The reader and group last drawn: the press opens the view on them again.
  const [last, setLast] = useState<{ role: SeeAsRole; groupId: string | null }>({ role: "participant", groupId: null });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function draw(role: SeeAsRole, groupId: string | null) {
    setBusy(true);
    setProblem(null);
    let outcome: SeeTypedOutcome;
    try {
      const res = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/weeks/${encodeURIComponent(weekId)}/see-as`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, groupId, title, blocks }),
      });
      outcome = seeTypedOutcomeOf(res.status, await res.json().catch(() => null));
    } catch {
      outcome = { ok: false, problem: typeof navigator !== "undefined" && navigator.onLine === false ? SEE_TYPED_WORDS.offline : SEE_TYPED_WORDS.failed };
    } finally {
      setBusy(false);
    }
    if (!outcome.ok) {
      setProblem(outcome.problem);
      return;
    }
    setShown({ role, answer: outcome.answer });
    setLast({ role, groupId: outcome.answer.groupId });
  }

  /** Back to editing: the view closed, the page underneath as it was, the focus back on the press. */
  function back() {
    setShown(null);
    setProblem(null);
    document.getElementById(pressId)?.focus();
  }

  return (
    <span className={styles.tool}>
      <HydratedUiButton id={pressId} size="md" variant="secondary" disabled={busy} onClick={() => void draw(last.role, last.groupId)}>
        {SEE_IT_AS}
      </HydratedUiButton>
      {!shown && busy && (
        <span className={styles.line} role="status">
          {SEE_TYPED_WORDS.drawing}
        </span>
      )}
      {!shown && problem && (
        <span className={styles.problem} role="alert">
          {problem}
        </span>
      )}
      {shown && (
        <SeeAsTypedWeek
          runId={runId}
          weekNumber={weekNumber}
          role={shown.role}
          answer={shown.answer}
          blocks={blocks}
          ready={facts.ready}
          busy={busy}
          problem={problem}
          onRole={(role) => void draw(role, readsAsAGroup(role) ? shown.answer.groupId : null)}
          onGroup={(groupId) => void draw(shown.role, groupId)}
          onBack={back}
          onGo={(blockId) => {
            setShown(null);
            setProblem(null);
            select(blockId);
          }}
        />
      )}
    </span>
  );
}
