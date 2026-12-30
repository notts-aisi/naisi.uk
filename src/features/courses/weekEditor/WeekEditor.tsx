"use client";

import { useCallback, useEffect, useReducer, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import ProgrammeMark from "@/components/ProgrammeMark";
import Chip, { type ChipTone } from "@/components/ui/Chip";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { CalmNotice, EditorBack, EditorTopBar } from "@/components/ui/EditorParts";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { useWeekLock } from "@/features/applications/weeks/edit/useWeekLock";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import { londonClockLabel } from "@/lib/courses/londonLabels";
import { weekOfWords } from "@/lib/courses/memberPageWords";
import { allBlocks, type PartBlock, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import { LOCK_NOTICE, PANEL_WORDS } from "@/lib/courses/weekEdit/pageWords";
import type { WeekEditorData } from "@/lib/courses/weekEditor/pageData";
import { editorReducer, openEditor, saveBodyOf, type SaveOutcome } from "@/lib/courses/weekEditor/store";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { STATE_WORDS } from "@/lib/courses/weeksTab/words";
import AddLine from "./AddLine";
import EditorBlock from "./EditorBlock";
import LineSlot from "./LineSlot";
import MarkAsReady from "./MarkAsReady";
import Panel from "./Panel";
import Rail from "./Rail";
import SeeItAsTool from "./SeeItAsTool";
import ThisWeekBox, { THIS_WEEK_ID } from "./ThisWeekBox";
import WeekMenu from "./WeekMenu";
import { frameIdOf, type KindContext } from "./kinds/types";
import { useSendSave } from "./sendSave";
import styles from "./weekEditor.module.css";

/**
 * THE WEEK EDITOR: a page of its own. Four parts, in this order: the top bar
 * (the way back to Weeks, the course and term, the week and where it stands,
 * the saved line, the tools and Save), the rail (what is in the week), the
 * page (the week as a participant reads it, in a column of cards), and the
 * panel (what is chosen, or the week's minutes).
 *
 * THE OWNER'S RULE: an edit goes live on Save, never as it is typed. What is
 * typed is held in this page alone (`editorReducer`) and sent only when Save
 * is pressed, whole, to the week editor's Save, which asks the one question
 * itself when a Save would take out anything people answered. Nothing is kept
 * in the browser's storage: closing the tab loses what was not saved, and the
 * browser's own warning says so first; leaving by "Weeks" or "Open it as it
 * is now" asks in the page first.
 *
 * ONE EDITOR AT A TIME (`useWeekLock`, the Weeks tab's own): the week is
 * taken when the page opens, kept while it is open and in use, and given back
 * when it is hidden, left, or idle for ten minutes. While somebody else holds
 * it the page reads and nothing can be typed; a block can still be chosen to
 * read its panel.
 */

const TONE: Record<WeekEditorData["state"], ChipTone> = { ready: "success", draft: "warning", empty: "neutral" };

/** A notice under the top bar: the Save's answer, or what stops it. */
type Notice = { words: string; lines: string[]; tone: "calm" | "warn"; reopen: boolean };

type Asking = { error: string; question: string; takeOut: string; keep: string; confirm: string };

/** The page's cards: the blocks at the week's top share one; each section is a card of its own. */
type Card = { kind: "top"; blocks: WeekBlock[] } | { kind: "section"; block: PartBlock; number: number };

function cardsOf(blocks: readonly WeekBlock[]): Card[] {
  const cards: Card[] = [];
  let number = 0;
  for (const block of blocks) {
    if (block.type === "part") {
      number += 1;
      cards.push({ kind: "section", block, number });
      continue;
    }
    const last = cards[cards.length - 1];
    if (last?.kind === "top") last.blocks.push(block);
    else cards.push({ kind: "top", blocks: [block] });
  }
  return cards;
}

/** What a Save's answer says on the page, or null for a Save with nothing to add. */
export function noticeOf(outcome: SaveOutcome): Notice | null {
  switch (outcome.kind) {
    case "saved": {
      const lines = [...(outcome.remintedLine ? [outcome.remintedLine] : []), ...outcome.timesWritten];
      return lines.length > 0 ? { words: lines[0], lines: lines.slice(1), tone: "calm", reopen: false } : null;
    }
    case "nothing":
      return { words: outcome.summary, lines: outcome.timesWritten, tone: "calm", reopen: false };
    case "held":
    case "stale":
    case "refused":
      return { words: outcome.error, lines: [], tone: "warn", reopen: true };
    case "offline":
      return { words: EDITOR_WORDS.offline, lines: [], tone: "warn", reopen: false };
    case "failed":
      return { words: EDITOR_WORDS.failed, lines: [], tone: "warn", reopen: false };
    case "asks":
      return null;
  }
}

export default function WeekEditor({ data }: { data: WeekEditorData }) {
  const { runId, weekId, weekNumber } = data;
  const router = useRouter();
  const [state, dispatch] = useReducer(editorReducer, data.stored, openEditor);
  const lock = useWeekLock(runId, weekId, data.lock);
  const send = useSendSave(runId, weekId);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  // Leaving on purpose, after the page asked: the browser's own warning has nothing left to say.
  const onPurpose = useRef(false);
  const heldElsewhere = lock.heldBy !== null;
  // Nothing is typed while somebody else holds the week, or while a Save is on its way: the Save's answer
  // replaces the week as typed, and words typed in between would be lost under it.
  const readOnly = heldElsewhere || saving;

  // The week is taken when the page opens, and again when whoever held it lets it go.
  const { take, holding } = lock;
  const lockState = lock.lock.state;
  useEffect(() => {
    if (!holding && lockState !== "held") void take();
  }, [holding, lockState, take]);

  // The browser's own warning before the tab is closed or reloaded with something not saved.
  const unsaved = state.unsaved;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (onPurpose.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  /** Leave, asking first when something is not saved. */
  const leave = useCallback(
    (go: () => void) => {
      if (!unsaved) {
        onPurpose.current = true;
        go();
        return;
      }
      setLeaving({ go });
    },
    [unsaved],
  );
  // The week read again: the page drawn afresh from the server (the history's own way to reload it).
  const reopen = useCallback(() => leave(() => window.history.go(0)), [leave]);
  const backToWeeks = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!unsaved) return;
    event.preventDefault();
    setLeaving({ go: () => router.push(data.weeksHref) });
  };

  const save = async (confirm: string | null = null) => {
    if (heldElsewhere || saving) return;
    const built = saveBodyOf(state, confirm);
    if (!built.ok) {
      setNotice({ words: built.problems[0], lines: built.problems.slice(1), tone: "warn", reopen: false });
      return;
    }
    setSaving(true);
    const outcome = await send(built.body);
    setSaving(false);
    if (outcome.kind === "saved" || outcome.kind === "nothing") {
      dispatch({ type: "saved", answer: outcome.answer });
      if (outcome.kind === "saved") setSavedAt(londonClockLabel(new Date()));
    }
    if (outcome.kind === "held") lock.refusedBy(outcome.holder, outcome.error);
    if (outcome.kind === "asks") {
      setAsking({ error: outcome.error, question: outcome.question, takeOut: outcome.takeOut, keep: outcome.keep, confirm: outcome.confirm });
      setNotice(null);
      return;
    }
    setNotice(noticeOf(outcome));
  };

  /** Choose a block, and bring its frame into view with focus. */
  const pick = (blockId: string) => {
    dispatch({ type: "select", id: blockId });
    const frame = document.getElementById(frameIdOf(blockId));
    frame?.scrollIntoView({ block: "center", behavior: "smooth" });
    frame?.focus({ preventScroll: true });
  };

  const blocks = state.blocks;
  const everything = allBlocks(blocks);
  const ctx: KindContext = {
    runId,
    weekId,
    weekNumber,
    readOnly,
    selected: state.selected,
    select: (id) => dispatch({ type: "select", id }),
    setBlock: (id, next) => {
      if (!readOnly) dispatch({ type: "setBlock", id, next });
    },
    publicIds: new Set(data.publicIds),
    firstStopId: everything.find((block) => block.type === "reflection")?.id ?? null,
    firstSourceId: everything.find((block) => block.type === "source")?.id ?? null,
    sectionTitleMax: data.limits.sectionTitle,
    renderBlock: (child) => <EditorBlock block={child} ctx={ctx} inSection />,
  };

  const savedLine = saving ? PANEL_WORDS.saving : unsaved ? EDITOR_WORDS.notSavedYet : savedAt ? EDITOR_WORDS.savedAt(savedAt) : "";
  const tools = { data, title: state.title, blocks, unsaved, readOnly };
  const cards = cardsOf(blocks);
  const held = lock.heldBy;

  const card = (key: string, children: ReactNode) => (
    <section key={key} className={styles.card}>
      {children}
    </section>
  );

  return (
    <div
      className={styles.editor}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !asking && !leaving) dispatch({ type: "select", id: null });
      }}
    >
      <EditorTopBar
        back={<EditorBack href={data.weeksHref} label={EDITOR_WORDS.back} onClick={backToWeeks} />}
        where={
          <>
            <ProgrammeMark shown={data.shownCrest} size={28} />
            <div className={styles.whereWords}>
              <span className={styles.whereCourse}>{`${data.courseName} · ${data.termLabel}`}</span>
              <span className={styles.whereWeek}>
                <span className={styles.weekN}>{EDITOR_WORDS.weekHead(weekNumber)}</span>
                <Chip tone={TONE[data.state]} size="sm">
                  {STATE_WORDS[data.state]}
                </Chip>
                <span className={styles.weekTitle}>{state.title}</span>
              </span>
            </div>
          </>
        }
        tools={
          <>
            <span className={styles.savedLine} role="status" aria-live="polite">
              {savedLine}
            </span>
            <SeeItAsTool {...tools} />
            <WeekMenu {...tools} />
            <MarkAsReady {...tools} />
            <HydratedUiButton size="sm" onClick={() => void save()} disabled={!unsaved || heldElsewhere || saving}>
              {EDITOR_WORDS.save}
            </HydratedUiButton>
          </>
        }
      />

      <Rail
        weekNumber={weekNumber}
        blocks={blocks}
        selected={state.selected}
        onPick={pick}
        onThisWeek={() => document.getElementById(THIS_WEEK_ID)?.scrollIntoView({ block: "start", behavior: "smooth" })}
        readOnly={readOnly}
        replaceBlocks={(next) => dispatch({ type: "replaceBlocks", blocks: next })}
      />

      <main className={styles.page} onClick={() => dispatch({ type: "select", id: null })}>
        <div className={styles.sheet}>
          <header className={styles.sheetHead}>
            <p className={blockStyles.eyebrow}>{weekOfWords(weekNumber, data.totalWeeks)}</p>
            <h1 className={blockStyles.title}>
              <LineSlot
                value={state.title}
                onChange={(title) => dispatch({ type: "setTitle", title })}
                label={EDITOR_WORDS.weekTitleLabel}
                max={data.limits.weekTitle}
                readOnly={readOnly}
              />
            </h1>
          </header>
          <div className={styles.notices}>
            {held && <CalmNotice words={LOCK_NOTICE.title(held.name, weekNumber)} lines={[LOCK_NOTICE.line(held.name, held.since)]} />}
            {lock.lost && unsaved && <CalmNotice tone="warn" words={PANEL_WORDS.lost} />}
            {notice && (
              <CalmNotice
                tone={notice.tone}
                words={notice.words}
                lines={notice.lines}
                action={notice.reopen ? { label: PANEL_WORDS.openAgain, onPress: reopen } : null}
              />
            )}
          </div>
          <ThisWeekBox blocks={blocks} />
          {cards.map((each) =>
            each.kind === "section"
              ? card(each.block.id, <EditorBlock block={each.block} ctx={ctx} sectionNumber={each.number} />)
              : card(
                  each.blocks[0].id,
                  each.blocks.map((block, index) => (
                    <div key={block.id}>
                      {index > 0 && <AddLine sectionId={null} index={index} readOnly={readOnly} />}
                      <EditorBlock block={block} ctx={ctx} />
                    </div>
                  )),
                ),
          )}
        </div>
      </main>

      <Panel
        blocks={blocks}
        selected={state.selected}
        setBlock={(id, next) => {
          if (!readOnly) dispatch({ type: "setBlock", id, next });
        }}
        readOnly={readOnly}
      />

      <ConfirmDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking ? EDITOR_WORDS.questionTitle(asking.takeOut) : ""}
        body={
          asking ? (
            <>
              {asking.error && asking.error !== asking.question && <p>{asking.error}</p>}
              <p>{asking.question}</p>
            </>
          ) : null
        }
        confirmLabel={asking?.takeOut ?? null}
        cancelLabel={asking?.keep}
        danger
        onConfirm={() => {
          const confirm = asking?.confirm ?? null;
          setAsking(null);
          void save(confirm);
        }}
      />
      <ConfirmDialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title={EDITOR_WORDS.leaveTitle}
        body={<p>{EDITOR_WORDS.leaveLine}</p>}
        confirmLabel={EDITOR_WORDS.leaveWithout}
        cancelLabel={EDITOR_WORDS.keepEditing}
        danger
        onConfirm={() => {
          const go = leaving?.go;
          setLeaving(null);
          onPurpose.current = true;
          go?.();
        }}
      />
    </div>
  );
}
