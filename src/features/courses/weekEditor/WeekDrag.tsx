"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import {
  DRAG_HOW_ID,
  draggedMinutesOf,
  dropAt,
  droppedWords,
  landingWords,
  movingIds,
  nameOf,
  placeKey,
  placeOfTarget,
  placesFor,
  sourceIdOf,
  sourceOf,
  spotPick,
  stopsFor,
  targetIdOf,
  wasHereOf,
  type DragView,
  type RailSpot,
} from "@/lib/courses/weekEditor/drag";
import { findBlock, type Place } from "@/lib/courses/weekEditor/moves";
import { kindOf, titleOf } from "@/lib/courses/weekEditor/outline";
import { DRAG_WORDS } from "@/lib/courses/weekEditor/words/moves";
import CopyToWeek from "./CopyToWeek";
import DragSurface, { useDragSource, useDropTarget, type DragEvents } from "./DragSurface";
import styles from "./drag.module.css";

/**
 * DRAGGING A BLOCK OR A SECTION, ON THE PAGE AND IN THE RAIL AT ONCE.
 *
 * A block is dragged by its handle on the page ("Drag this block") or by its
 * row in the rail; a section by its handle in the rail ("Drag section N").
 * While it is dragged the row lifts, the place it left shows "… was here",
 * and a line shows where it will land on the page and in the rail together.
 * It lands only where `drag.ts` says it may (the same rules as the block's
 * menu): any other place draws no line. Every drop is one new list handed to
 * the store (`replaceBlocks`), the moved block chosen; nothing is sent until
 * Save, and every id is kept.
 *
 * The drag itself is the package the site's other boards use, behind one file
 * (`DragSurface.tsx`): this file tells it what may be dragged and where it
 * can land, and answers what it is told (a drag began, an arrow was pressed,
 * the pointer is over a spot, it was let go) with the week and the words.
 * Without a pointer: a handle takes Space or Enter to pick it up, the arrows
 * to step through the places it may land (said as it goes), Space or Enter
 * to put it there, and Escape or Tab to put it back. The block's menu (Move
 * up, Move down, Move to) stays the other way.
 *
 * It also hands the block's menu what a copy to another week needs of the
 * page (`useCopyPage`), and draws that dialog outside the editor's own tree,
 * so a key pressed in it (Escape) never reaches the page's own.
 */

/** What a copy to another week needs of the page. */
export type CopyPage = {
  runId: string;
  weekId: string;
  weekNumber: number;
  /** The course's other weeks, by id and number. */
  weeks: readonly { weekId: string; weekNumber: number }[];
  unsaved: boolean;
  /** The page's own way to leave, asking first when anything is unsaved. */
  leave: (go: () => void) => void;
};

/** What the block's menu is handed: the page's facts, and the way to open the dialog with a block as typed now. */
export type CopyApi = CopyPage & { copy: (block: WeekBlock) => void };

/** Where a drag starts: a handle or a row on the page, or in the rail. */
export type DragFrom = DragView;

export type Dragging = {
  id: string;
  via: "pointer" | "keyboard";
  /** Where it would land now; null for nowhere yet. */
  target: Place | null;
  /** Its own place: dropped there, it is put back. */
  own: Place;
  /** Every place it may land, by `placeKey`. */
  allowed: ReadonlySet<string>;
  /** It and everything that moves with it (a section's blocks). */
  moving: ReadonlySet<string>;
};

type DragApi = {
  dragging: Dragging | null;
  readOnly: boolean;
  copy: CopyApi;
};

const DragContext = createContext<DragApi | null>(null);

/** The drag of the page this is drawn in, or null outside the editor's page. */
export function useWeekDrag(): DragApi | null {
  return useContext(DragContext);
}

/** What a copy to another week needs of the page, or null outside the editor's page. */
export function useCopyPage(): CopyApi | null {
  return useContext(DragContext)?.copy ?? null;
}

const NOTHING = { target: null, said: undefined };

export default function WeekDrag({
  blocks,
  replaceBlocks,
  readOnly,
  sentOf,
  copy,
  children,
}: {
  blocks: readonly WeekBlock[];
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  readOnly: boolean;
  /** How many people have sent a written answer. */
  sentOf: (id: string) => number;
  copy: CopyPage;
  children: ReactNode;
}) {
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const [copying, setCopying] = useState<WeekBlock | null>(null);
  // The week as the page holds it now, for what the drag is told between drawings: read when it is told.
  const latest = useRef({ blocks, replaceBlocks, sentOf });
  useEffect(() => {
    latest.current = { blocks, replaceBlocks, sentOf };
  });
  const current = useRef<Dragging | null>(null);
  const set = (next: Dragging | null) => {
    current.current = next;
    setDragging(next);
  };

  const events: DragEvents = {
    start(source, via) {
      const from = sourceOf(source);
      const { blocks: now, sentOf: sent } = latest.current;
      const found = from ? findBlock(now, from.blockId) : null;
      if (!from || !found) return NOTHING;
      const own = { sectionId: found.sectionId, index: found.index };
      const id = from.blockId;
      set({ id, via, target: via === "keyboard" ? own : null, own, allowed: new Set(placesFor(now, id, sent).map(placeKey)), moving: movingIds(now, id) });
      document.body.classList.add(styles.bodyDragging);
      // A pointer's drag says nothing until it is let go; the keyboard's starts on its own place.
      return via === "keyboard" ? { target: targetIdOf("page", "own"), said: DRAG_WORDS.pickedUp(nameOf(found.block)) } : NOTHING;
    },
    step(by) {
      const drag = current.current;
      if (!drag) return NOTHING;
      const { blocks: now, sentOf: sent } = latest.current;
      const { stops } = stopsFor(now, drag.id, sent);
      const from = drag.target ? stops.findIndex((place) => placeKey(place) === placeKey(drag.target as Place)) : -1;
      const next = stops[Math.max(0, Math.min(stops.length - 1, from + by))];
      if (!next) return NOTHING;
      set({ ...drag, target: next });
      const own = placeKey(next) === placeKey(drag.own);
      return { target: targetIdOf("page", own ? "own" : next), said: landingWords(now, drag.id, next, sent) };
    },
    over(target) {
      const drag = current.current;
      if (!drag) return;
      const place = placeOfTarget(target, drag.own);
      if ((place ? placeKey(place) : null) !== (drag.target ? placeKey(drag.target) : null)) set({ ...drag, target: place });
    },
    end(drop) {
      const was = current.current;
      if (!was) return DRAG_WORDS.putBack;
      set(null);
      document.body.classList.remove(styles.bodyDragging);
      const { blocks: now, replaceBlocks: replace, sentOf: sent } = latest.current;
      const next = drop && was.target ? dropAt(now, was.id, was.target, sent) : null;
      if (next) replace(next, was.id);
      return next ? droppedWords(next, was.id) : DRAG_WORDS.putBack;
    },
  };

  const api = useMemo(() => ({ dragging, readOnly, copy: { ...copy, copy: setCopying } }), [dragging, readOnly, copy]);
  const lifted = dragging && dragging.via === "pointer" ? findBlock(blocks, dragging.id)?.block ?? null : null;
  const minutes = lifted ? draggedMinutesOf(lifted) : null;
  return (
    <DragContext.Provider value={api}>
      <DragSurface
        events={events}
        off={readOnly}
        howTo={DRAG_WORDS.howTo}
        overlay={
          lifted && (
            <div className={styles.overlay} aria-hidden="true">
              <span className={styles.overlayKind}>{kindOf(lifted.type)}</span>
              <span className={styles.overlayTitle}>{titleOf(lifted) || kindOf(lifted.type)}</span>
              {minutes && <span className={styles.overlayMinutes}>{minutes}</span>}
            </div>
          )
        }
      >
        {children}
      </DragSurface>
      {copying && <CopyToWeek block={copying} page={copy} onClose={() => setCopying(null)} />}
      <p id={DRAG_HOW_ID} className={styles.how}>
        {DRAG_WORDS.howTo}
      </p>
    </DragContext.Provider>
  );
}

/**
 * ONE PLACE A DRAGGED BLOCK CAN LAND, drawn only while something is dragged
 * and only where it may land: the line, when it would land here. On the page
 * a spot is one place; in the rail it stands for the places its spot holds
 * (`railSpotsOf`), and drops at the one nearest the row after it.
 */
export function DropSpot({ view, place = null, spot = null }: { view: DragFrom; place?: Place | null; spot?: RailSpot | null }) {
  const drag = useWeekDrag()?.dragging ?? null;
  if (!drag) return null;
  const places = spot ? spot.places : place ? [place] : [];
  const pick = spot ? spotPick(spot, drag.allowed) : place && drag.allowed.has(placeKey(place)) ? place : null;
  if (!pick) return null;
  const shown = drag.target !== null && places.some((each) => placeKey(each) === placeKey(drag.target as Place));
  return <Spot view={view} pick={pick} shown={shown} indent={spot?.indent === true} />;
}

function Spot({ view, pick, shown, indent }: { view: DragFrom; pick: Place; shown: boolean; indent: boolean }) {
  const ref = useDropTarget(targetIdOf(view, pick), view);
  return (
    <div ref={ref} className={`${styles.spot} ${view === "rail" ? styles.spotRail : ""} ${indent ? styles.spotIndent : ""}`} data-drop-view={view} data-drop-place={placeKey(pick)} aria-hidden="true">
      {shown && <span className={styles.line} />}
    </div>
  );
}

/** Where the dragged block stood on the page, "… was here": dropped on, it is put back. */
export function WasHere({ block }: { block: WeekBlock }) {
  const ref = useDropTarget(targetIdOf("page", "own"), "page");
  return (
    <div ref={ref} className={styles.wasHere} data-drop-view="page" data-drop-place="own">
      {wasHereOf(block)}
    </div>
  );
}

/** The dragged row's own place in the rail, over the row: dropped on, it is put back. */
function RailOwnSpot() {
  const ref = useDropTarget(targetIdOf("rail", "own"), "rail");
  return <div ref={ref} className={styles.railOwn} data-drop-view="rail" data-drop-place="own" aria-hidden="true" />;
}

/**
 * ONE ROW OF THE RAIL, as dragging draws it: lifted while it moves (a
 * section's rows with it), its own place while it is the one dragged, and,
 * where `drags`, dragged by a pointer from the row itself (a press still
 * chooses it; the keyboard drags a section by its handle).
 */
export function DragRow({ blockId, drags, children }: { blockId: string; drags: boolean; children: ReactNode }) {
  const api = useWeekDrag();
  const { setNodeRef, handlers } = useDragSource(sourceIdOf("row", blockId), { byKeyboard: false, off: !drags || !api || api.readOnly });
  const dragging = api?.dragging ?? null;
  const lifted = dragging?.moving.has(blockId) === true;
  return (
    <div ref={setNodeRef} className={`${styles.railRow} ${lifted ? styles.liftedRow : ""}`} {...handlers}>
      {dragging?.id === blockId && <RailOwnSpot />}
      {children}
    </div>
  );
}
