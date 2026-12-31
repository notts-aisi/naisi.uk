"use client";

import { useEffect, useId, useMemo, useState } from "react";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { missingOf, peopleWithWorkOf, readyPressOf } from "@/lib/courses/weekEditor/missing";
import { READY_WORDS } from "@/lib/courses/weekEditor/words/ready";
import { readySendsEmailShown, readySendsEmailWords } from "@/lib/courses/weeksTab/words";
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
 *
 * Beside it, while the week is not marked ready and has a page with something
 * in it, the Weeks tab's own staff line when marking it ready would send the
 * week's email to groups whose session is in the email's window
 * (`readySendsEmailWords`, of the groups the server read as the page opened,
 * `data.readyEmails`), shown when that tab shows it beside its Mark ready:
 * both ask the one function (`readySendsEmailShown`).
 *
 * Those lines (why it is off, the email line, a refusal) are handed to the
 * page (`onLines`), which draws them under the top bar's row, as it does
 * "See it as"'s, so they never squeeze a press or push Save off the row; the
 * press is still described by them.
 */

/** One line Mark as ready has to say, for the page to draw under the top bar's row: its element's id, its words, and whether it is a refusal. */
export type ReadyLine = { id: string; words: string; alert: boolean };

export default function MarkAsReady({ data, blocks, unsaved, readOnly, facts, setFacts, onLines }: ToolProps & { onLines?: (lines: readonly ReadyLine[]) => void }) {
  const { runId, weekId, weekNumber } = data;
  const whyId = useId();
  const emailsId = useId();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const press = readyPressOf({ ready: facts.ready, empty: blocks.length === 0, missing: missingOf(blocks), unsaved, readOnly, busy });
  const people = peopleWithWorkOf(data.counts);
  // Whether the week has a page with something in it, as stored when the page opened or saved since (with nothing
  // typed since a Save, the page's blocks are the stored ones); the editor opens only on a course of a per-course term.
  const somethingStored = data.stored.blocks.length > 0 || (!unsaved && blocks.length > 0);
  const stands = { hasPage: somethingStored, empty: !somethingStored, ready: facts.ready };
  const emails = readySendsEmailShown(stands, true, data.readyEmails) ? readySendsEmailWords(weekNumber, data.readyEmails) : null;
  const described = [press.why ? whyId : null, emails ? emailsId : null].filter(Boolean).join(" ");
  const problemId = useId();
  const lines = useMemo(
    (): ReadyLine[] => [
      ...(press.why ? [{ id: whyId, words: press.why, alert: false }] : []),
      ...(emails ? [{ id: emailsId, words: emails, alert: false }] : []),
      ...(problem ? [{ id: problemId, words: problem, alert: true }] : []),
    ],
    [press.why, emails, problem, whyId, emailsId, problemId],
  );
  useEffect(() => {
    onLines?.(lines);
  }, [onLines, lines]);
  // Gone with the press: nothing of it is left under the bar.
  useEffect(() => () => onLines?.([]), [onLines]);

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
      <HydratedUiButton size="md" variant="secondary" disabled={!press.on} aria-describedby={described || undefined} onClick={pressed}>
        {press.label}
      </HydratedUiButton>
      {/* Drawn by the press itself only where no page takes its lines. */}
      {!onLines &&
        lines.map((line) => (
          <span key={line.id} id={line.id} className={line.alert ? styles.problem : styles.why} role={line.alert ? "alert" : undefined}>
            {line.words}
          </span>
        ))}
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
