"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ChoiceCards from "@/components/ui/ChoiceCards";
import Modal from "@/components/ui/Modal";
import { useHydrated } from "@/hooks/useHydrated";
import { afterFillLines, answered, choose, sourceName, sourceNote, staysDrawn, ticked, type StartFromChoice, type StartFromFilled, type StartFromSourceRef as SourceRef } from "@/lib/courses/weeksTab/startFromDialog";
import { START_FROM_WORDS as W } from "@/lib/courses/weeksTab/startFromWords";
import styles from "../weeks.module.css";
import own from "./startFrom.module.css";

/**
 * "START FROM ANOTHER TERM" in the head of an intake's Weeks tab: a dialog
 * over the tab that reads, then fills, through the one route
 * (`/api/courses/runs/[runId]/start-from`): POST says what would happen and
 * writes nothing, PUT fills. The sources are offered as a choice (the
 * course's other terms first, then its saved sets), and each choice is read
 * again. Afterwards one line says what happened, under the head's buttons,
 * and the tab is read again. Nobody is emailed. What it decides (the choice,
 * the lines) is `src/lib/courses/weeksTab/startFromDialog.ts`.
 */

type Source = { kind: "term"; id: string; label: string; weeks: number; earlier: boolean } | { kind: "saved"; id: string; label: string; by: string; savedOn: string | null };
type Week = { weekNumber: number; why: string };
type Read = {
  term: string;
  sources: Source[];
  source: SourceRef | null;
  fills: number[];
  stays: { weekNumber: number; source: { weekNumber: number; title: string } | null; why: string }[];
  older: number[];
  pastPlan: number[];
  refused: Week[];
  guide: ("startHere" | "glossary")[];
};

const keyOf = (ref: SourceRef) => `${ref.kind}:${ref.id}`;

function refOf(key: string): SourceRef | null {
  const at = key.indexOf(":");
  const kind = key.slice(0, at);
  return kind === "term" || kind === "saved" ? { kind, id: key.slice(at + 1) } : null;
}

async function ask(runId: string, method: "POST" | "PUT", source: SourceRef | null): Promise<{ ok: true; body: unknown } | { ok: false; error: string | null }> {
  try {
    const res = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/start-from`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(source ? { source } : {}),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (!res.ok || !body) return { ok: false, error: typeof body?.error === "string" ? body.error : null };
    return { ok: true, body };
  } catch {
    return { ok: false, error: null };
  }
}

function Mark({ yes }: { yes: boolean }) {
  return (
    <svg className={yes ? own.yes : own.no} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      {yes ? <path d="M3 8.5l3.2 3L13 4.5" /> : <path d="M4 4l8 8M12 4l-8 8" />}
    </svg>
  );
}

export default function StartFromAnotherTerm({ runId }: { runId: string }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // The source last chosen (ticked at once while its read is on its way) and the last read that came back.
  const [choice, setChoice] = useState<StartFromChoice<Read>>({ asked: null, read: null });
  const read = choice.read;
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string[] | null>(null);

  const readFor = async (source: SourceRef | null) => {
    setChoice((state) => choose(state, source));
    setReading(true);
    setProblem(null);
    const answer = await ask(runId, "POST", source);
    setReading(false);
    // Not read: the choice goes back to the source last read, which is what Fill would send.
    setChoice((state) => answered(state, answer.ok ? { ok: true, read: answer.body as Read } : { ok: false }));
    if (!answer.ok) setProblem(answer.error ?? W.couldNotRead);
  };

  const openDialog = () => {
    setSaid(null);
    setChoice({ asked: null, read: null });
    setOpen(true);
    void readFor(null);
  };

  const fill = async () => {
    if (!read?.source) return;
    setBusy(true);
    setProblem(null);
    const answer = await ask(runId, "PUT", read.source);
    setBusy(false);
    if (!answer.ok && answer.error !== null) {
      // Refused, and nothing written: said here, in the route's words.
      setProblem(answer.error);
      return;
    }
    setSaid(answer.ok ? afterFillLines(answer.body as StartFromFilled) : [W.failed]);
    setOpen(false);
    router.refresh();
  };

  const chosen = read?.source ?? null;
  const shown = ticked(choice);
  const staying = read ? staysDrawn(read.stays) : [];
  // What comes across is offered only when there is a week to fill: Start here and the Glossary never come on their own.
  const comes = read !== null && chosen !== null && read.fills.length > 0;

  return (
    <div className={own.wrap}>
      <button type="button" className={styles.button} onClick={openDialog} disabled={!hydrated}>
        {W.title}
      </button>
      {said && (
        <div className={own.said} role="status">
          {said.map((line) => (
            <p key={line} className={line === said[0] ? styles.done : styles.muted}>
              {line}
            </p>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} ariaLabel={W.title} width="lg">
        {(dismiss) => (
          <section className={own.dialog} aria-labelledby="start-from-title" aria-busy={reading || busy}>
            <div className={own.top}>
              <h2 id="start-from-title" className={styles.subheading}>
                {W.title}
              </h2>
              {read && <p className={styles.muted}>{W.fills(read.term)}</p>}
            </div>

            {read && read.sources.length === 0 && <p className={styles.muted}>{W.noSources}</p>}
            {read && read.sources.length > 0 && (
              <ChoiceCards
                name="start-from"
                legend={W.startFrom}
                columns={2}
                options={read.sources.map((source) => ({
                  value: keyOf(source),
                  label: sourceName(source),
                  note: sourceNote(source),
                }))}
                value={shown ? keyOf(shown) : null}
                onChange={(value) => {
                  const ref = refOf(value);
                  if (ref) void readFor(ref);
                }}
                disabled={reading || busy}
              />
            )}

            {read && chosen && (
              <div className={own.lines}>
                {read.fills.length > 0 && <p className={own.strong}>{W.willFill(read.fills)}</p>}
                {staying.length > 0 && <p>{W.stays(staying)}</p>}
                {read.refused.map((week) => (
                  <p key={`refused-${week.weekNumber}`}>{W.wontFill(week.weekNumber, week.why)}</p>
                ))}
                {read.older.map((n) => (
                  <p key={`older-${n}`} className={styles.muted}>
                    {W.older(n)}
                  </p>
                ))}
                {read.pastPlan.map((n) => (
                  <p key={`past-${n}`} className={styles.muted}>
                    {W.pastPlan(n)}
                  </p>
                ))}
              </div>
            )}

            {comes && (
              <div className={own.across}>
                <div className={own.column}>
                  <h3 className={own.columnHead}>{W.comesAcross}</h3>
                  <ul className={own.list}>
                    {read.fills.length > 0 && (
                      <li>
                        <Mark yes />
                        <span>{W.forParticipants(read.fills)}</span>
                      </li>
                    )}
                    {read.guide.length > 0 && (
                      <li>
                        <Mark yes />
                        <span>{W.guide(read.guide.includes("startHere"), read.guide.includes("glossary"))}</span>
                      </li>
                    )}
                  </ul>
                </div>
                <div className={own.column}>
                  <h3 className={own.columnHead}>{W.doesNot}</h3>
                  <ul className={own.list}>
                    {[W.datesAndOwners, W.anybodysWork, W.facilitators].map((line) => (
                      <li key={line}>
                        <Mark yes={false} />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {problem && (
              <p className={own.refusal} role="alert">
                {problem}
              </p>
            )}

            <div className={own.foot}>
              <p className={styles.muted}>{W.nobodyEmailed}</p>
              <div className={styles.actions}>
                <button type="button" className={styles.button} onClick={dismiss} disabled={busy}>
                  {W.cancel}
                </button>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  onClick={() => void fill()}
                  disabled={busy || reading || !chosen || !read || read.fills.length === 0}
                >
                  {W.fill(read?.fills.length ?? 0)}
                </button>
              </div>
            </div>
          </section>
        )}
      </Modal>
    </div>
  );
}
