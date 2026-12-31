"use client";

import { Fragment, useCallback, useEffect, useMemo, useReducer, useRef, useState, type MouseEvent, type ReactNode } from "react";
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
import { WEEK_BLOCK_LIMITS } from "@/lib/courses/weekBlocks/limits";
import { allBlocks, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { ReadingChoice } from "@/lib/courses/weekEdit/model";
import { LOCK_NOTICE, PANEL_WORDS } from "@/lib/courses/weekEdit/pageWords";
import { countsFor, type WeekEditorData } from "@/lib/courses/weekEditor/pageData";
import { cardsOf } from "@/lib/courses/weekEditor/outline";
import { publicMarksOf } from "@/lib/courses/weekEditor/publicMarks";
import { THIS_WEEK, editorReducer, openEditor, saveBodyOf, stillTypedProblem, typedProblemNow, weekStateOf } from "@/lib/courses/weekEditor/store";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { shownOwner } from "@/lib/courses/weeksTab/owners";
import { STATE_WORDS } from "@/lib/courses/weeksTab/words";
import AddLine from "./AddLine";
import EditorBlock from "./EditorBlock";
import LineSlot from "./LineSlot";
import MarkAsReady, { type ReadyLine } from "./MarkAsReady";
import Panel from "./Panel";
import Rail from "./Rail";
import SaveNotice, { type Said } from "./SaveNotice";
import SeeItAsTool, { type SeeItAsLine } from "./SeeItAsTool";
import ThisWeekBox from "./ThisWeekBox";
import WeekDrag from "./WeekDrag";
import WeekMenu from "./WeekMenu";
import { useBackGuard } from "./backGuard";
import { chooseIdOf, frameIdOf, type KindContext } from "./kinds/types";
import { useSendSave } from "./sendSave";
import type { ToolProps } from "./tools";
import styles from "./weekEditor.module.css";

/**
 * THE WEEK EDITOR: a page of its own. Four parts, in this order: the top bar
 * (the way back to Weeks, the course and term, the week and where it stands,
 * the saved line, the tools and Save), the rail (what is in the week), the
 * page (the week as a participant reads it, in a column of cards), and the
 * panel (what is chosen, This week, or the week at rest).
 *
 * THE OWNER'S RULE: an edit goes live on Save, never as it is typed. What is
 * typed is held in this page alone (`editorReducer`) and sent only when Save
 * is pressed, whole, to the week editor's Save, which asks the one question
 * itself when a Save would take out anything people answered. Nothing is kept
 * in the browser's storage: closing the tab loses what was not saved, and the
 * browser's own warning says so first; leaving by "Weeks", by "Open it as it
 * is now" or by the browser's Back (a swipe, a mouse's back button) asks in
 * the page first.
 *
 * ONE EDITOR AT A TIME (`useWeekLock`, the Weeks tab's own): the week is
 * taken when the page opens, kept while it is open and in use, and given back
 * when it is hidden, left, or idle for ten minutes. While somebody else holds
 * it the page reads and nothing can be typed; a block can still be chosen to
 * read its panel. When the site cannot be reached to take it, the page says
 * it does not hold the week and tries again.
 *
 * WHAT LATER WORK FILLS, each in a file of its own and none of them here:
 * a kind's drawing and panel (`kindList.ts`, `kinds/`, `panels/`), the
 * panel at rest and This week's (`panels/resting.tsx`, `panels/thisWeek.tsx`),
 * the top bar's tools (`ToolProps`), the save notice (`SaveNotice.tsx`), the
 * space where a block is added (`AddLine.tsx`), the block's menu and handle,
 * and the rail's foot. Dragging, on the page and in the rail at once, and
 * the copy to another week are `WeekDrag.tsx`'s, round the whole page.
 */

const TONE: Record<"ready" | "draft" | "empty", ChipTone> = { ready: "success", draft: "warning", empty: "neutral" };

/** How long the page waits before trying again to take a week it could not reach the site to take. */
const RETAKE_MS = 10_000;

type Asking = { error: string; question: string; takeOut: string; keep: string; confirm: string };

export default function WeekEditor({ data }: { data: WeekEditorData }) {
  const { runId, weekId, weekNumber } = data;
  const router = useRouter();
  const [state, dispatch] = useReducer(editorReducer, data, (opened: WeekEditorData) => openEditor(opened.stored, opened.facts));
  const lock = useWeekLock(runId, weekId, data.lock);
  const send = useSendSave(runId, weekId);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  // What "See it as" and Mark as ready have to say, drawn under the top bar's row so their words never squeeze a
  // press or push Save off it.
  const [toolLine, setToolLine] = useState<SeeItAsLine>(null);
  const [readyLines, setReadyLines] = useState<readonly ReadyLine[]>([]);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  // Leaving on purpose, after the page asked: the browser's own warning has nothing left to say.
  const onPurpose = useRef(false);
  // The rail and the panel stick just under the top bar at its height as drawn (`--editor-top`), which grows with its
  // line and with its tools wrapping, so neither starts under it when the page is scrolled.
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const editor = frame.current;
    const bar = editor?.querySelector(":scope > header");
    if (!editor || !bar || typeof ResizeObserver === "undefined") return;
    const follow = () => editor.style.setProperty("--editor-top", `${bar.getBoundingClientRect().height}px`);
    follow();
    const watch = new ResizeObserver(follow);
    watch.observe(bar);
    return () => watch.disconnect();
  }, []);
  const heldElsewhere = lock.heldBy !== null;
  // Nothing is typed while somebody else holds the week, or while a Save is on its way: the Save's answer
  // replaces the week as typed, and words typed in between would be lost under it.
  const readOnly = heldElsewhere || saving;

  // The week is taken when the page opens, and again when whoever held it lets it go. When the site cannot be
  // reached to take it, the page says it does not hold the week and tries again a little later.
  const { take, holding } = lock;
  const lockState = lock.lock.state;
  const [unreached, setUnreached] = useState(false);
  const [retakes, setRetakes] = useState(0);
  useEffect(() => {
    if (holding || lockState === "held") return;
    let over = false;
    let timer: number | null = null;
    void take().then((answer) => {
      if (over) return;
      const missed = !answer.ok && !answer.reached;
      setUnreached(missed);
      if (missed) timer = window.setTimeout(() => setRetakes((n) => n + 1), RETAKE_MS);
    });
    return () => {
      over = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [holding, lockState, take, retakes]);
  const notHolding = unreached && !holding && !heldElsewhere;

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

  // The browser's Back (a swipe, a mouse's back button) while something is typed asks the same question first.
  // On a tab opened on the editor, where Back has nowhere to go, leaving goes to the Weeks tab instead.
  useBackGuard(
    unsaved,
    onPurpose,
    (go) => setLeaving({ go }),
    () => router.replace(data.weeksHref),
  );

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
    // Replacing the page's own entry on the history (put on while anything is unsaved, `useBackGuard`), so Back
    // from Weeks comes straight back to the editor.
    setLeaving({ go: () => router.replace(data.weeksHref) });
  };

  const save = async (confirm: string | null = null) => {
    if (heldElsewhere || saving) return;
    const built = saveBodyOf(state, confirm);
    const sentBlocks = state.blocks;
    if (!built.ok) {
      setSaid({ kind: "problems", problems: built.problems });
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
      setSaid(null);
      return;
    }
    // A refusal of something typed (the route's sentence for an empty line of the outcomes) goes with its cause.
    setSaid({ kind: "outcome", outcome, typed: outcome.kind === "refused" && stillTypedProblem(outcome.error, sentBlocks) });
  };

  /** Choose a block, or This week, and bring its frame into view with the focus on the press that chose it. */
  const pick = (id: string) => {
    dispatch({ type: "select", id });
    document.getElementById(frameIdOf(id))?.scrollIntoView({ block: "center", behavior: "smooth" });
    document.getElementById(chooseIdOf(id))?.focus({ preventScroll: true });
  };
  const setBlock = (id: string, next: WeekBlock) => {
    if (!readOnly) dispatch({ type: "setBlock", id, next });
  };
  const replaceBlocks = (next: WeekBlock[], select?: string | null) => {
    if (!readOnly) dispatch({ type: "replaceBlocks", blocks: next, select });
  };
  const countsOf = (blockId: string) => countsFor(data.counts, blockId);
  const chooseReading = (id: string, choice: ReadingChoice | null) => {
    if (!readOnly) dispatch({ type: "chooseReading", id, choice });
  };

  const blocks = state.blocks;
  const everything = allBlocks(blocks);
  const published = state.facts.published;
  // What the public page would draw of the week as typed, asked of its own function, on every change.
  const publicIds = useMemo(() => new Set(publicMarksOf(data.publicPage, published, blocks)), [data.publicPage, published, blocks]);

  /** The space where a block can be added: between two blocks, at a foot, or in the gap between cards. */
  const addLine = (sectionId: string | null, index: number, at: "between" | "foot" | "gap") => (
    <AddLine
      sectionId={sectionId}
      index={index}
      at={at}
      blocks={blocks}
      stored={state.stored.blocks}
      countsOf={countsOf}
      replaceBlocks={replaceBlocks}
      select={pick}
      readOnly={readOnly}
    />
  );

  const ctx: KindContext = {
    runId,
    weekId,
    weekNumber,
    readOnly,
    selected: state.selected,
    select: (id) => dispatch({ type: "select", id }),
    setBlock,
    blocks,
    stored: state.stored.blocks,
    replaceBlocks,
    publicIds,
    countsOf,
    readings: state.readings,
    chooseReading,
    firstStopId: everything.find((block) => block.type === "reflection")?.id ?? null,
    firstSourceId: everything.find((block) => block.type === "source")?.id ?? null,
    sectionTitleMax: data.limits.sectionTitle,
    dayBeforeTime: data.dayBeforeTime,
    limits: WEEK_BLOCK_LIMITS,
    renderBlock: (child) => <EditorBlock block={child} ctx={ctx} inSection />,
    renderSectionBlocks: (section) => (
      <>
        {section.blocks.map((child, index) => (
          <div key={child.id}>
            {index > 0 && addLine(section.id, index, "between")}
            {ctx.renderBlock(child)}
          </div>
        ))}
        {addLine(section.id, section.blocks.length, "foot")}
      </>
    ),
  };

  const savedLine = saving ? PANEL_WORDS.saving : unsaved ? EDITOR_WORDS.notSavedYet : savedAt ? EDITOR_WORDS.savedAt(savedAt) : "";
  const weekState = weekStateOf(state);
  const tools: ToolProps = {
    data,
    title: state.title,
    blocks,
    unsaved,
    readOnly,
    facts: state.facts,
    state: weekState,
    owner: shownOwner(state.facts, data.owners),
    owners: data.owners,
    setFacts: (facts) => dispatch({ type: "facts", facts }),
    selected: state.selected,
    select: pick,
    setStored: (week) => dispatch({ type: "storedElsewhere", week }),
    reopen,
    leave,
    replaceBlocks: (next, select, title) => {
      if (readOnly) return;
      dispatch({ type: "replaceBlocks", blocks: next, select });
      if (title !== undefined) dispatch({ type: "setTitle", title });
    },
  };
  const cards = cardsOf(blocks);
  const held = lock.heldBy;
  // What the Save said of the typing (the page's own check, or the route's refusal of an empty line of the
  // outcomes), each only while the typing still has it and as it now reads (`typedProblemNow`): gone as soon as its
  // cause is, and then let go, so it never comes back by itself.
  const saidNow = useMemo((): Said | null => {
    if (said?.kind === "problems") {
      const still = said.problems.map((problem) => typedProblemNow(problem, blocks)).filter((problem): problem is string => problem !== null);
      return still.length > 0 ? { kind: "problems", problems: still } : null;
    }
    if (said?.kind === "outcome" && said.typed && said.outcome.kind === "refused") {
      const now = typedProblemNow(said.outcome.error, blocks);
      if (now === null) return null;
      return now === said.outcome.error ? said : { ...said, outcome: { ...said.outcome, error: now } };
    }
    return said;
  }, [said, blocks]);
  if (said !== null && saidNow === null) setSaid(null);

  const card = (key: string, children: ReactNode) => (
    <section key={key} className={styles.card}>
      {children}
    </section>
  );

  return (
    <WeekDrag
      blocks={blocks}
      replaceBlocks={replaceBlocks}
      readOnly={readOnly}
      sentOf={(id) => countsOf(id).sent}
      copy={{ runId, weekId, weekNumber, weeks: data.weeks ?? [], unsaved, leave }}
    >
    <div
      ref={frame}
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
                <Chip tone={TONE[weekState]} size="sm">
                  {STATE_WORDS[weekState]}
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
            <SeeItAsTool {...tools} onLine={setToolLine} />
            <WeekMenu {...tools} />
            <MarkAsReady {...tools} onLines={setReadyLines} />
            <HydratedUiButton size="md" onClick={() => void save()} disabled={!unsaved || heldElsewhere || saving}>
              {EDITOR_WORDS.save}
            </HydratedUiButton>
          </>
        }
        line={
          (toolLine || readyLines.length > 0) && (
            <span className={styles.toolLines}>
              {toolLine && (
                <span className={toolLine.alert ? styles.toolProblem : styles.toolLine} role={toolLine.alert ? "alert" : "status"}>
                  {toolLine.words}
                </span>
              )}
              {readyLines.map((line) => (
                <span key={line.id} id={line.id} className={line.alert ? styles.toolProblem : styles.toolLine} role={line.alert ? "alert" : undefined}>
                  {line.words}
                </span>
              ))}
            </span>
          )
        }
      />

      <Rail weekNumber={weekNumber} blocks={blocks} selected={state.selected} onPick={pick} readOnly={readOnly} replaceBlocks={replaceBlocks} />

      {/* The page's column: a block dragged over it lands on the page; let go outside it and the rail, it is put back. */}
      <main className={styles.page} data-drag-view="page" onClick={() => dispatch({ type: "select", id: null })}>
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
            {notHolding && <CalmNotice tone="warn" words={EDITOR_WORDS.notHolding} />}
            {lock.lost && unsaved && <CalmNotice tone="warn" words={PANEL_WORDS.lost} />}
            <SaveNotice data={data} said={saidNow} unsaved={unsaved} facts={state.facts} reopen={reopen} />
          </div>
          <ThisWeekBox blocks={blocks} dayBeforeTime={data.dayBeforeTime} selected={state.selected === THIS_WEEK} onSelect={() => dispatch({ type: "select", id: THIS_WEEK })} />
          {/* An empty sheet: the one place a first block can be added. */}
          {cards.length === 0 && addLine(null, 0, "gap")}
          {cards.map((each, at) => {
            const previous = cards[at - 1];
            // Before a first card that is a section, and between a section and the card after it: the place a
            // block added there takes. After a run of blocks at the week's top, that run's own foot is the place.
            const gap =
              previous === undefined ? (each.kind === "section" ? addLine(null, 0, "gap") : null)
              : previous.kind === "section" ? addLine(null, each.kind === "section" ? blocks.indexOf(each.block) : each.blocks[0].index, "gap")
              : null;
            const drawn =
              each.kind === "section"
              ? card(each.block.id, <EditorBlock block={each.block} ctx={ctx} sectionNumber={each.number} />)
              : card(
                  each.blocks[0].block.id,
                  <>
                    {each.blocks.map(({ block, index }, at) => (
                      <div key={block.id}>
                        {at > 0 && addLine(null, index, "between")}
                        <EditorBlock block={block} ctx={ctx} />
                      </div>
                    ))}
                    {addLine(null, each.blocks[each.blocks.length - 1].index + 1, "foot")}
                  </>,
                );
            return (
              <Fragment key={each.kind === "section" ? each.block.id : each.blocks[0].block.id}>
                {gap}
                {drawn}
              </Fragment>
            );
          })}
        </div>
      </main>

      <Panel
        blocks={blocks}
        stored={state.stored.blocks}
        selected={state.selected}
        setBlock={setBlock}
        replaceBlocks={replaceBlocks}
        select={pick}
        readOnly={readOnly}
        countsOf={countsOf}
        readings={state.readings}
        chooseReading={chooseReading}
        ids={{ runId, weekId, weekNumber }}
        limits={WEEK_BLOCK_LIMITS}
        tools={tools}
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
    </WeekDrag>
  );
}
