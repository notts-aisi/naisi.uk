"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ChoiceCards from "@/components/ui/ChoiceCards";
import Modal from "@/components/ui/Modal";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { useHydrated } from "@/hooks/useHydrated";
import {
  afterFillLines,
  answered,
  choose,
  everyMarkRead,
  marksOffered,
  pressWords,
  pressWrites,
  replaceAsks,
  rowLines,
  rowsOffered,
  sourceName,
  sourceNote,
  ticked,
  weeksToReplace,
  type ReplacePreviewRead,
  type StartFromChoice,
  type StartFromFilled,
  type StartFromSourceRef as SourceRef,
} from "@/lib/courses/weeksTab/startFromDialog";
import { REPLACE_WORDS as R, START_FROM_WORDS as W, type CoursePage } from "@/lib/courses/weeksTab/startFromWords";
import styles from "../weeks.module.css";
import own from "./startFrom.module.css";

/**
 * "START FROM ANOTHER TERM" in the head of an intake's Weeks tab: a dialog
 * over the tab that reads, then fills, through the one route
 * (`/api/courses/runs/[runId]/start-from`): POST says what would happen and
 * writes nothing, PUT fills. The sources are offered as a choice (the
 * course's other terms first, then its saved sets), and each choice is read
 * again. A week with something in it that the source has a week for is a row
 * with Keep mine (chosen to start) or Replace, and so is Start here or the
 * Glossary where both have words; marking a week Replace reads again, and the
 * question of what replacing it would take out is under its row before the
 * press can be made. The press is the yes, and carries each question's mark.
 * Keep mine and Replace are never shut while a read is out: a press then is
 * taken at once and read again, only the latest read's answer is taken, and
 * the press waits (shut, and marked busy) until the latest read is back; so focus
 * stays on the control pressed and no choice is lost. Each row's line is a
 * polite live region, so its question is announced when it appears.
 * Afterwards lines say what happened, under the head's buttons, and the tab
 * is read again. Nobody is emailed. What it decides (the choice, the press,
 * the lines) is `src/lib/courses/weeksTab/startFromDialog.ts`.
 */

type Source = { kind: "term"; id: string; label: string; weeks: number; earlier: boolean } | { kind: "saved"; id: string; label: string; by: string; savedOn: string | null };
type Week = { weekNumber: number; why: string };
type Stay = {
  weekNumber: number;
  source: { weekNumber: number; title: string } | null;
  why: string;
  title: string;
  contents: string | null;
  groupLine: string | null;
  open: boolean;
  mark: string;
  replace: ReplacePreviewRead | null;
};
type Read = {
  term: string;
  sources: Source[];
  source: SourceRef | null;
  fills: number[];
  stays: Stay[];
  older: number[];
  pastPlan: number[];
  refused: Week[];
  guide: ("startHere" | "glossary")[];
  pages: { page: CoursePage; mark: string }[];
};

type Choice = "keep" | "replace";
const CHOICES = [
  { value: "keep" as const, label: R.keepMine },
  { value: "replace" as const, label: R.replace },
];

const keyOf = (ref: SourceRef) => `${ref.kind}:${ref.id}`;

function refOf(key: string): SourceRef | null {
  const at = key.indexOf(":");
  const kind = key.slice(0, at);
  return kind === "term" || kind === "saved" ? { kind, id: key.slice(at + 1) } : null;
}

async function ask(runId: string, method: "POST" | "PUT", body: Record<string, unknown>): Promise<{ ok: true; body: unknown } | { ok: false; error: string | null }> {
  try {
    const res = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/start-from`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const answer = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (!res.ok || !answer) return { ok: false, error: typeof answer?.error === "string" ? answer.error : null };
    return { ok: true, body: answer };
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
  // The weeks and course pages marked Replace: Keep mine is chosen to start, and again for every source chosen.
  const [marked, setMarked] = useState<number[]>([]);
  const [pagesMarked, setPagesMarked] = useState<CoursePage[]>([]);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string[] | null>(null);
  // Which read is the latest: only its answer is taken, so a read asked before a later press never undoes that press.
  const latest = useRef(0);

  const readFor = async (source: SourceRef | null, weeks: readonly number[]) => {
    const mine = (latest.current += 1);
    setChoice((state) => choose(state, source));
    setReading(true);
    setProblem(null);
    const answer = await ask(runId, "POST", { ...(source ? { source } : {}), replace: weeks });
    // A later read was asked meanwhile, for the choices as they are now: its answer is the one taken.
    if (mine !== latest.current) return;
    setReading(false);
    // Not read: the choice goes back to the source last read, which is what Fill would send.
    setChoice((state) => answered(state, answer.ok ? { ok: true, read: answer.body as Read } : { ok: false }));
    if (answer.ok) setMarked((now) => marksOffered((answer.body as Read).stays, now));
    else setProblem(answer.error ?? W.couldNotRead);
  };

  const openDialog = () => {
    setSaid(null);
    setChoice({ asked: null, read: null });
    setMarked([]);
    setPagesMarked([]);
    setOpen(true);
    void readFor(null, []);
  };

  const chooseSource = (ref: SourceRef) => {
    setMarked([]);
    setPagesMarked([]);
    void readFor(ref, []);
  };

  // A week marked or kept: taken at once, even while a read is out (the control is never shut, so focus stays on the
  // one pressed), and read again for the choices as they are now, so the row says what replacing it would do before
  // the press can be made. The press waits until the latest read is back.
  const markWeek = (weekNumber: number, to: Choice) => {
    const next = to === "replace" ? [...new Set([...marked, weekNumber])] : marked.filter((n) => n !== weekNumber);
    setMarked(next);
    void readFor(ticked(choice), next);
  };

  const markPage = (page: CoursePage, to: Choice) => {
    setPagesMarked((now) => (to === "replace" ? [...new Set([...now, page])] : now.filter((each) => each !== page)));
  };

  const fill = async () => {
    if (!read?.source) return;
    setBusy(true);
    setProblem(null);
    const pages = read.pages.filter((row) => pagesMarked.includes(row.page)).map((row) => ({ page: row.page, mark: row.mark }));
    const answer = await ask(runId, "PUT", { source: read.source, replace: replaceAsks(read.stays, marked), pages });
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
  const rows = read ? rowsOffered(read.stays) : [];
  const pageRows = read?.pages ?? [];
  const pagesChosen = pageRows.filter((row) => pagesMarked.includes(row.page)).map((row) => row.page);
  const replacing = read ? weeksToReplace(read.stays, marked) : [];
  const written = read ? [...read.fills, ...replacing].sort((a, b) => a - b) : [];
  // What comes across is offered only when the press writes something: Start here and the Glossary never come on their own.
  const comes = read !== null && chosen !== null && (written.length > 0 || pagesChosen.length > 0);
  const lead = read ? [read.fills.length > 0 ? W.willFill(read.fills) : null, rows.length > 0 ? R.haveSomething(rows.length) : null].filter((line) => line !== null) : [];
  const canPress = read !== null && chosen !== null && pressWrites(read.fills.length, read.stays, marked, pagesChosen) && everyMarkRead(read.stays, marked);
  const around = rowLines(rows.length, pageRows.length);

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
                  if (ref) chooseSource(ref);
                }}
                disabled={reading || busy}
              />
            )}

            {read && chosen && (
              <div className={own.lines}>
                {lead.length > 0 && <p className={own.strong}>{lead.join(" ")}</p>}
                {rows.length > 0 && (
                  <ul className={own.rows}>
                    {rows.map((week) => {
                      const name = R.row(week.weekNumber, week.title);
                      const isMarked = marked.includes(week.weekNumber);
                      return (
                        <li key={`stay-${week.weekNumber}`} className={own.row}>
                          <div className={own.rowHead}>
                            <div className={own.rowText}>
                              <p className={own.rowName}>{name}</p>
                              {week.contents && <p className={styles.muted}>{week.contents}</p>}
                              {week.groupLine && <p className={styles.muted}>{week.groupLine}</p>}
                            </div>
                            <SegmentedControl
                              ariaLabel={name}
                              value={isMarked ? "replace" : "keep"}
                              options={CHOICES}
                              onChange={(to) => markWeek(week.weekNumber, to)}
                              disabled={busy}
                              touch
                            />
                          </div>
                          {/* Always drawn, empty until there is something to say, so what appears in it is announced. */}
                          <div className={own.rowSaid} role="status" aria-live="polite">
                            {isMarked &&
                              week.replace &&
                              (week.replace.ok ? (
                                <>
                                  {week.replace.question && <p>{week.replace.question}</p>}
                                  {week.open && <p>{R.openNow(week.weekNumber)}</p>}
                                </>
                              ) : (
                                <p className={own.rowRefused}>{R.cantReplace(week.weekNumber, week.replace.why)}</p>
                              ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {around.afterWeeks && <p className={styles.muted}>{around.afterWeeks}</p>}
                {around.beforePages && <p className={styles.muted}>{around.beforePages}</p>}
                {pageRows.length > 0 && (
                  <ul className={own.rows}>
                    {pageRows.map((row) => {
                      const isMarked = pagesMarked.includes(row.page);
                      return (
                        <li key={`page-${row.page}`} className={own.row}>
                          <div className={own.rowHead}>
                            <div className={own.rowText}>
                              <p className={own.rowName}>{R.pageRow(row.page)}</p>
                            </div>
                            <SegmentedControl
                              ariaLabel={R.pageRow(row.page)}
                              value={isMarked ? "replace" : "keep"}
                              options={CHOICES}
                              onChange={(to) => markPage(row.page, to)}
                              disabled={busy}
                              touch
                            />
                          </div>
                          <div className={own.rowSaid} role="status" aria-live="polite">
                            {isMarked && <p>{R.pageForGood(row.page)}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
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
                    {written.length > 0 && (
                      <li>
                        <Mark yes />
                        <span>{W.forParticipants(written)}</span>
                      </li>
                    )}
                    {read.guide.length > 0 && (
                      <li>
                        <Mark yes />
                        <span>{W.guide(read.guide.includes("startHere"), read.guide.includes("glossary"))}</span>
                      </li>
                    )}
                    {pagesChosen.length > 0 && (
                      <li>
                        <Mark yes />
                        <span>{R.pagesComeAcross(pagesChosen)}</span>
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
                  disabled={busy || reading || !canPress}
                  aria-busy={reading || busy || undefined}
                >
                  {read ? pressWords(read.fills.length, read.stays, marked, pagesChosen) : W.fill(0)}
                </button>
              </div>
            </div>
          </section>
        )}
      </Modal>
    </div>
  );
}
