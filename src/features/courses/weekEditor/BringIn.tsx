"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ClipboardEvent, type ComponentType, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import Chip from "@/components/ui/Chip";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { useHistoryDismiss } from "@/hooks/useHistoryDismiss";
import { WEEK_BLOCK_LIMITS } from "@/lib/courses/weekBlocks/limits";
import { allBlocks, type PartBlock, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import {
  MAX_BRING_IN_HTML,
  MAX_BRING_IN_TEXT,
  addFitted,
  fitBroughtIn,
  noticeStanding,
  undoAdded,
  type AddNotice,
  type FitCheck,
  type Fitted,
} from "@/lib/courses/weekEditor/bringInFit";
import { NO_COUNTS } from "@/lib/courses/weekEditor/pageData";
import { BRING_IN_WORDS as W } from "@/lib/courses/weekEditor/words/bringIn";
import { editorKindOf } from "./kindList";
import { clearPasted, markPasted } from "./pastedTogether";
// Statements of their own: the props guard reads `type <Name>Props` in a file as a declaration.
import type { BringInRead, PastedLine } from "@/lib/courses/weekEditor/bringIn";
import type { KindContext, KindProps } from "./kinds/types";
import type { ToolProps } from "./tools";
import styles from "./bringIn.module.css";

/**
 * BRINGING A DOCUMENT IN: a whole week written elsewhere, pasted, shown as
 * what it would make, and added to the page only when the person says.
 *
 * A dialog over the whole editor (a modal `<dialog>`, as See it as's view of
 * the week as typed): the editor stays underneath with everything typed in
 * it. On the left, what was pasted, as read, in plain words (a link as its
 * words, never an address); on the right, what it made, drawn by the
 * editor's own kinds and read only, with the things to check numbered above
 * it, each that names a block with "Go to it". What cannot be read at all is
 * said first, and "Add these to week N" stays off until a paste reads.
 *
 * THE PASTE is taken here, in the one box that asks for it: the clipboard's
 * HTML (none from a code editor, whose words are read as typed) and its plain
 * words are sent to the bring-in route, which reads them and writes nothing
 * (`src/lib/courses/weekEditor/bringIn.ts`); this page never reads HTML. What
 * the route answers is fitted to the week as typed here
 * (`src/lib/courses/weekEditor/bringInFit.ts`).
 *
 * NOTHING IS SAVED UNTIL SAVE. "Add these to week N" puts the blocks into the
 * page through the store (`ToolProps.replaceBlocks`), at the end of the week,
 * marked as made together (`markPasted`), the first chosen; the top bar's
 * Save stores them, as it stores any typing. The notice after it, just under
 * the top bar wherever the bar's bottom is, says how many blocks and things
 * to check (and the week's title, when Add set it), and offers Undo, which
 * puts the page's blocks, title and chosen block back as they were, in the
 * page only, and a close, which leaves the blocks in the week and takes the
 * Undo offer with it. Both stay in view at its top; below them each thing to
 * check that names a block, with "Go to it", in a list that scrolls inside
 * the notice's most height. The notice goes once the week changes from what
 * Add left (a Save included). What Add hands the store, when the notice
 * stands and what Undo hands back are worked out in `bringInFit.ts`
 * (`addFitted`, `noticeStanding`, `undoAdded`).
 *
 * BACK CLOSES IT FIRST, as See it as's view: while it is open it keeps one
 * history entry of its own (`useHistoryDismiss`), and every way out takes
 * that entry off first.
 */

type Answer = Pick<BringInRead, "pasted" | "title" | "blocks" | "checks" | "problems">;

/** The element of a block drawn on the right: where "Go to it" in the dialog goes. */
const madeIdOf = (blockId: string) => `bring-in-${blockId}`;

/**
 * Where the notice sits: just under the editor's top bar, wherever the bar's
 * bottom is (on a phone the bar wraps to two or three rows). The bar is the
 * header the week's menu, and so this, is drawn in; it is measured once it
 * is observed and again whenever it changes size or anything scrolls. Null
 * until measured, and where there is no bar: the stylesheet's own place
 * stands in.
 */
function useUnderTheBar(anchor: RefObject<HTMLElement | null>, on: boolean): number | null {
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    if (!on) return;
    const bar = anchor.current?.closest("header");
    if (!bar) return;
    const measure = () => setTop(Math.max(0, Math.round(bar.getBoundingClientRect().bottom)));
    // A ResizeObserver tells once as soon as it observes, so the first measure is that.
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true, capture: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, { capture: true });
    };
  }, [anchor, on]);
  return top;
}

/** `onClosed` is told whether the dialog closed by adding (the notice then takes over) or with nothing added. */
export default function BringIn({ tools, open, onClosed }: { tools: ToolProps; open: boolean; onClosed: (added: boolean) => void }) {
  const [notice, setNotice] = useState<AddNotice | null>(null);
  const shown = noticeStanding(notice, tools);
  const anchor = useRef<HTMLSpanElement>(null);
  const top = useUnderTheBar(anchor, shown !== null);
  const { weekNumber } = tools.data;

  const added = (fitted: Fitted, checks: FitCheck[]) => {
    const { change, notice: next } = addFitted(tools, fitted, checks);
    setNotice(next);
    tools.replaceBlocks(change.blocks, change.select, change.title);
    markPasted(fitted.added);
    // Brought into view once the page has drawn them.
    const first = change.select;
    if (first !== null) window.setTimeout(() => tools.select(first), 0);
  };

  const undo = () => {
    if (!shown || tools.readOnly) return;
    clearPasted();
    const change = undoAdded(shown, tools);
    tools.replaceBlocks(change.blocks, change.select, change.title);
    setNotice(null);
  };

  // Closing the notice leaves the blocks where Add put them, and takes the Undo offer with it.
  const closeNotice = () => setNotice(null);

  const placed = top !== null ? ({ "--notice-top": `${top}px` } as CSSProperties) : undefined;
  const notices = shown
    ? createPortal(
        <div className={styles.notice} style={placed} role="status">
          <div className={styles.noticeHead}>
            <div className={styles.noticeSaid}>
              <p className={styles.noticeWords}>{W.added(shown.added, weekNumber, shown.checks.length)}</p>
              {shown.titleSet !== null && <p className={styles.noticeWords}>{W.titleSet(shown.titleSet)}</p>}
            </div>
            <div className={styles.noticePresses}>
              <HydratedUiButton variant="secondary" size="md" onClick={undo} disabled={tools.readOnly}>
                {W.undo}
              </HydratedUiButton>
              <HydratedUiButton variant="ghost" size="md" aria-label={W.closeNotice} onClick={closeNotice}>
                {W.close}
              </HydratedUiButton>
            </div>
          </div>
          {shown.checks.some((check) => check.blockId !== null) && (
            <ul className={styles.noticeList} role="list">
              {shown.checks.map((check, i) =>
                check.blockId === null ? null : (
                  <li key={`${i}-${check.blockId}`} className={styles.noticeThing}>
                    <span>{check.words}</span>
                    <HydratedUiButton variant="secondary" size="md" onClick={() => tools.select(check.blockId as string)}>
                      {W.goToIt}
                    </HydratedUiButton>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      {/* In place, inside the top bar's tools: how the notice finds the bar it sits under. */}
      <span ref={anchor} hidden />
      {open && createPortal(<BringInDialog tools={tools} onClosed={onClosed} onAdded={added} />, document.body)}
      {notices}
    </>
  );
}

function BringInDialog({ tools, onClosed, onAdded }: { tools: ToolProps; onClosed: (added: boolean) => void; onAdded: (fitted: Fitted, checks: FitCheck[]) => void }) {
  const { runId, weekId, weekNumber } = tools.data;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  // Opened as a modal the moment it is on the page, with the focus in the paste box (drawn before the dialog's own ref is set).
  const openModal = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog || dialog.open) return;
    dialog.showModal();
    box.current?.focus();
  }, []);
  // What closing does once the dialog's history entry is off: add what it made, or nothing.
  const adding = useRef<{ fitted: Fitted; checks: FitCheck[] } | null>(null);
  const dismiss = useHistoryDismiss(true, () => {
    const add = adding.current;
    onClosed(add !== null);
    if (add) onAdded(add.fitted, add.checks);
  });
  const closing = useRef(false);
  const close = (add: { fitted: Fitted; checks: FitCheck[] } | null) => {
    if (closing.current) return;
    closing.current = true;
    adding.current = add;
    dismiss();
  };

  async function read(sent: { html: string | null; text: string }) {
    if (sent.html !== null && sent.html.length > MAX_BRING_IN_HTML) return setFailed(W.tooLong(sent.html.length, MAX_BRING_IN_HTML));
    if (sent.html === null && sent.text.length > MAX_BRING_IN_TEXT) return setFailed(W.textTooLong(sent.text.length, MAX_BRING_IN_TEXT));
    if (sent.html === null && sent.text.trim() === "") return setFailed(W.emptyPaste);
    setBusy(true);
    setFailed(null);
    setAnswer(null);
    try {
      const response = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/weeks/${encodeURIComponent(weekId)}/bring-in`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(sent),
      });
      const body = (await response.json().catch(() => null)) as (Answer & { error?: unknown }) | null;
      if (!response.ok || body === null || !Array.isArray(body.blocks) || !Array.isArray(body.pasted)) {
        setFailed(typeof body?.error === "string" ? body.error : W.notSent);
        return;
      }
      setAnswer({ pasted: body.pasted, title: body.title, blocks: body.blocks, checks: body.checks, problems: body.problems });
    } catch {
      setFailed(W.notSent);
    } finally {
      setBusy(false);
    }
  }

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = event.clipboardData;
    // A code editor's copy carries its words coloured as HTML: its plain words are what was written.
    const html = data.types.includes("vscode-editor-data") ? "" : data.getData("text/html");
    void read({ html: html.trim() !== "" ? html : null, text: data.getData("text/plain") });
  };

  const again = () => {
    setAnswer(null);
    setFailed(null);
    window.setTimeout(() => box.current?.focus(), 0);
  };

  const fitted = useMemo(
    () =>
      answer === null || answer.problems.length > 0
        ? null
        : fitBroughtIn({ blocks: tools.blocks, stored: tools.data.stored.blocks, title: tools.title, titleMax: tools.data.limits.weekTitle, made: answer }),
    [answer, tools.blocks, tools.data.stored.blocks, tools.title, tools.data.limits.weekTitle],
  );
  const problems = answer === null ? [] : answer.problems.length > 0 ? answer.problems : (fitted?.problems ?? []);
  const checks: FitCheck[] =
    answer === null || fitted === null
      ? []
      : [...fitted.checks.filter((check) => check.blockId === null), ...answer.checks.map((words) => ({ words, blockId: null })), ...fitted.checks.filter((check) => check.blockId !== null)];
  const canAdd = fitted !== null && problems.length === 0 && fitted.added.length > 0 && !busy && !tools.readOnly;

  const goTo = (blockId: string) => {
    const place = document.getElementById(madeIdOf(blockId));
    place?.scrollIntoView({ block: "center", behavior: "smooth" });
    place?.focus({ preventScroll: true });
  };

  return (
    <dialog
      ref={openModal}
      className={styles.view}
      aria-label={W.dialogLabel(weekNumber)}
      aria-busy={busy || undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close(null);
      }}
      onCancel={(event) => {
        event.preventDefault();
        close(null);
      }}
    >
      <div className={styles.inner}>
        <header className={styles.head}>
          <div className={styles.headWords}>
            <p className={styles.eyebrow}>{W.eyebrow(weekNumber)}</p>
            <h2 className={styles.title}>{W.title}</h2>
            <p className={styles.line}>{W.line(weekNumber)}</p>
          </div>
          <div className={styles.presses}>
            <span className={styles.saved} role="status">
              {W.nothingSaved}
            </span>
            <HydratedUiButton variant="secondary" size="md" onClick={() => close(null)}>
              {W.cancel}
            </HydratedUiButton>
            <HydratedUiButton size="md" disabled={!canAdd} onClick={() => fitted && close({ fitted, checks })}>
              {W.add(weekNumber)}
            </HydratedUiButton>
          </div>
        </header>

        <div className={styles.columns}>
          <section className={styles.column} aria-labelledby="bring-in-pasted">
            <div className={styles.columnHead}>
              <h3 className={styles.columnTitle} id="bring-in-pasted">
                {W.whatYouPasted}
              </h3>
              {answer !== null && (
                <HydratedUiButton variant="secondary" size="md" onClick={again}>
                  {W.pasteSomethingElse}
                </HydratedUiButton>
              )}
            </div>
            {answer === null ? (
              <div className={styles.pasteBox}>
                <label className={styles.pasteLabel} htmlFor="bring-in-paste">
                  {W.pasteLabel}
                </label>
                <textarea
                  ref={box}
                  id="bring-in-paste"
                  className={styles.paste}
                  value=""
                  onChange={() => {}}
                  onPaste={onPaste}
                  disabled={busy}
                  rows={8}
                  aria-describedby="bring-in-hint"
                />
                {/* Outside the label, so the box's name is its label alone and the hint is read once, as its description. */}
                <span className={styles.hint} id="bring-in-hint">
                  {W.pasteHint}
                </span>
              </div>
            ) : (
              <div className={styles.pasted}>
                <PastedLines lines={answer.pasted} />
              </div>
            )}
            {failed && (
              <p className={styles.problem} role="alert">
                {failed}
              </p>
            )}
          </section>

          {(busy || answer !== null) && (
            <section className={styles.column} aria-labelledby="bring-in-made">
              <div className={styles.columnHead}>
                <h3 className={styles.columnTitle} id="bring-in-made">
                  {W.whatItMade}
                </h3>
                {fitted !== null && fitted.added.length > 0 && <span className={styles.places}>{W.goesInto(fitted.added.length)}</span>}
              </div>
              {busy && (
                <p className={styles.reading} role="status">
                  {W.reading}
                </p>
              )}
              {problems.map((problem) => (
                <p key={problem} className={styles.problem} role="alert">
                  {problem}
                </p>
              ))}
              {checks.length > 0 && (
                <div className={styles.check}>
                  <div className={styles.checkHead}>
                    <h4 className={styles.checkTitle}>{W.toCheck}</h4>
                    <Chip tone="warning" size="sm">
                      {W.things(checks.length)}
                    </Chip>
                  </div>
                  <ol className={styles.checkList}>
                    {checks.map((check, i) => (
                      <li key={`${i}-${check.words}`} className={styles.checkThing}>
                        <span className={styles.checkNumber} aria-hidden="true">
                          {i + 1}
                        </span>
                        <span className={styles.checkWords}>{check.words}</span>
                        {check.blockId !== null && (
                          <HydratedUiButton variant="secondary" size="md" onClick={() => goTo(check.blockId as string)}>
                            {W.goToIt}
                          </HydratedUiButton>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {fitted !== null && problems.length === 0 && <MadeBlocks tools={tools} fitted={fitted} />}
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** What was pasted, as read: headings, lines, items, a table's rows and code, every one as words. */
function PastedLines({ lines }: { lines: readonly PastedLine[] }) {
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.kind === "row") {
      const rows: Extract<PastedLine, { kind: "row" }>[] = [];
      while (i < lines.length && lines[i].kind === "row") rows.push(lines[i++] as Extract<PastedLine, { kind: "row" }>);
      i -= 1;
      out.push(
        <div key={`t${i}`} className={styles.tableScroll}>
          <table className={styles.table}>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.cells.map((cell, c) => (row.head ? <th key={c}>{cell}</th> : <td key={c}>{cell}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (line.kind === "heading") out.push(<p key={i} className={line.depth <= 1 ? styles.h1 : line.depth === 2 ? styles.h2 : styles.h3}>{line.text}</p>);
    else if (line.kind === "item")
      out.push(
        <p key={i} className={styles.item}>
          <span className={styles.marker}>{line.marker}</span>
          <span>{line.text}</span>
        </p>,
      );
    else if (line.kind === "code") out.push(<pre key={i} className={styles.code}>{line.text}</pre>);
    else out.push(<p key={i} className={styles.words}>{line.text}</p>);
  }
  return <>{out}</>;
}

/** What it made, each top-level block a card, drawn by the editor's own kinds, read only. */
function MadeBlocks({ tools, fitted }: { tools: ToolProps; fitted: Fitted }) {
  const { runId, weekId, weekNumber } = tools.data;
  const made = fitted.blocks.slice(fitted.blocks.length - fitted.added.length);
  const before = fitted.blocks.length - made.length;
  const everything = allBlocks(fitted.blocks);
  const draw = (block: WeekBlock, inSection: boolean, sectionNumber: number | null = null) => {
    const Kind = editorKindOf(block.type).Kind as ComponentType<KindProps>;
    return <Kind block={block} ctx={ctx} sectionNumber={sectionNumber} inSection={inSection} />;
  };
  const ctx: KindContext = {
    runId,
    weekId,
    weekNumber,
    readOnly: true,
    selected: null,
    select: () => {},
    setBlock: () => {},
    blocks: fitted.blocks,
    stored: tools.data.stored.blocks,
    replaceBlocks: () => {},
    publicIds: new Set(),
    countsOf: () => NO_COUNTS,
    readings: {},
    chooseReading: () => {},
    firstStopId: everything.find((block) => block.type === "reflection")?.id ?? null,
    firstSourceId: everything.find((block) => block.type === "source")?.id ?? null,
    sectionTitleMax: tools.data.limits.sectionTitle,
    dayBeforeTime: tools.data.dayBeforeTime,
    limits: WEEK_BLOCK_LIMITS,
    renderBlock: (child) => draw(child, true),
    renderSectionBlocks: (section: PartBlock) => (
      <>
        {section.blocks.map((child) => (
          <div key={child.id} id={madeIdOf(child.id)} tabIndex={-1} className={styles.madeChild}>
            {draw(child, true)}
          </div>
        ))}
      </>
    ),
  };
  // Each section's number in the week as it would be: the week's own sections come first.
  const sectionsBefore = fitted.blocks.slice(0, before).filter((block) => block.type === "part").length;
  const numberOf = (index: number) => sectionsBefore + made.slice(0, index + 1).filter((block) => block.type === "part").length;
  return (
    <>
      {made.map((block, index) => (
        <div key={block.id} id={madeIdOf(block.id)} tabIndex={-1} className={styles.made}>
          {draw(block, false, block.type === "part" ? numberOf(index) : null)}
        </div>
      ))}
    </>
  );
}
