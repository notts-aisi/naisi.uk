"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DraggableSyntheticListeners,
  type KeyboardCoordinateGetter,
  type Modifier,
} from "@dnd-kit/core";
import { aimAt, type DragView } from "@/lib/courses/weekEditor/drag";
import styles from "./drag.module.css";

/**
 * THE WEEK EDITOR'S DRAG SURFACE: the one file of the editor that holds the
 * drag package the site's other boards use (`@dnd-kit`), its pointer and
 * keyboard sensors, how a pointer finds a spot, the card that follows the
 * pointer and what is said to a screen reader. What may land where, and
 * every word, are the page's (`WeekDrag.tsx`, `drag.ts`): this file only
 * tells the page what happened and says what the page answers.
 *
 *  - A pointer drag starts once the pointer has moved 6px, so a press still
 *    chooses. It lands on the spot nearest the pointer by height, in the view
 *    the pointer is over (the rail, or the page's column, each marked
 *    `data-drag-view`, found under the pointer, so the top bar over them is
 *    neither); over neither, it lands nowhere, and letting go puts it back. Near a scrolling edge the page or the rail scrolls.
 *  - The keyboard: Space or Enter on a handle picks it up; each arrow (Up and
 *    Left, Down and Right) asks the page for the place one on, brings it into
 *    view and says it, at either end too; Space or Enter puts it there; Escape
 *    or Tab puts it back. The arrow never also scrolls the page. The handle
 *    keeps the focus, and has it again afterwards.
 *  - Escape, the window losing the focus, the tab hidden, the window resized,
 *    a press elsewhere while the keyboard drags, a second finger, or the page
 *    turning read only: each puts it back. Escape never also reaches the
 *    page's own Escape, and the Escape made up to put it back (`putBack`)
 *    reaches nothing but the package.
 *
 * The editor's page suites draw the page with hand-drawn hooks, under which a
 * package's own React cannot run: they stand in for this file, by its name.
 * This file's own suite stands in for the package, by its name, and drives
 * what it is handed; the browser journey drags through both for real.
 */

/** How a drag is made. */
export type DragVia = "pointer" | "keyboard";

/** What the page is told of a drag, and what it answers. Every id is one the page gave a source or a spot. */
export type DragEvents = {
  /** A drag began from `source`: what is said, and (by the keyboard) the spot it starts on. */
  start: (source: string, via: DragVia) => { target: string | null; said: string | undefined };
  /** An arrow pressed while the keyboard drags: the spot one place on (`by`), and what is said of it. */
  step: (by: -1 | 1) => { target: string | null; said: string | undefined };
  /** The pointer is over `target` now, or over nothing. */
  over: (target: string | null) => void;
  /** It ended: put down where it would land (`drop`), or put back. What is said of it. */
  end: (drop: boolean) => string;
};

/** The keys a handle's drag answers to: Tab puts it back, as Escape does, so the focus never moves on mid-drag. */
const KEYS = { start: ["Space", "Enter"], cancel: ["Escape", "Tab"], end: ["Space", "Enter"] };
const STEPS: Record<string, -1 | 1> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
/** Where the card sits from the pointer. */
const CARD_OFFSET = { x: 14, y: 10 };

/**
 * A drag under way: how it is made, the spot the keyboard is on, the line last
 * handed to the package to say, the line the next move says (an arrow's), and
 * which way the next arrow nudges the package (`step`).
 */
type Live = { via: DragVia; target: string | null; said: string | undefined; toSay: string | undefined; nudge: 1 | -1 };

/**
 * The words to hand the package: the page's own, and where they are the words
 * said last (an arrow at either end, which moves nothing), the same words
 * followed by a no-break space, because the package's region speaks only when
 * what it holds changes. A screen reader reads the same words; the next
 * repeat is the plain words again.
 */
function sayAgain(words: string, last: string | undefined): string {
  return words === last ? `${words}\u00a0` : words;
}

/**
 * Puts back whatever is being dragged. The package has no public call to
 * cancel a drag: both its sensors take an Escape on the document to mean it,
 * so one is made up and handed to the document, and STOPPED there, so nothing
 * listening on the window ever hears it (the kit's dialog dismisses on any
 * Escape there, and its toast and popover listen there too). Listeners on one
 * node run in the order they were added, so the stop, added now, runs after
 * the sensors', added when the drag began. Our own Escape listener takes only
 * a key a person pressed (`watch`), so this one never comes back to it.
 */
function putBack(): void {
  const stop = (event: Event) => event.stopPropagation();
  document.addEventListener("keydown", stop);
  try {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
  } finally {
    document.removeEventListener("keydown", stop);
  }
}

/** The view drawn under the pointer: the rail or the page's column (each marked `data-drag-view`), or neither (the top bar over them, the panel, a margin). */
function viewAt(point: { x: number; y: number }): DragView | null {
  const view = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-drag-view]")?.dataset.dragView;
  return view === "page" || view === "rail" ? view : null;
}

export default function DragSurface({
  events,
  overlay,
  off,
  howTo,
  children,
}: {
  events: DragEvents;
  /** What follows the pointer while it drags; nothing while the keyboard does. */
  overlay: ReactNode;
  /** Nothing is dragged, and a drag under way is put back. */
  off: boolean;
  /** How to drag without a pointer, in the page's words. */
  howTo: string;
  children: ReactNode;
}) {
  // The page's answers as it is drawn now, for the package's callbacks, which fire between drawings.
  const latest = useRef(events);
  useEffect(() => {
    latest.current = events;
  });
  const live = useRef<Live | null>(null);
  const ended = useRef<string | undefined>(undefined);
  const grip = useRef<{ x: number; y: number } | null>(null);
  const unwatch = useRef<(() => void) | null>(null);

  /**
   * An arrow while the keyboard drags. The page says the place one on; that
   * place is brought into view here (the nearest the page need scroll), and
   * the arrow's own scroll of the page is prevented, for every arrow.
   *
   * The package is handed where the drag already is, one pixel to the side
   * (and back again on the next arrow), so that it moves, which is when it
   * says the arrow's line (`onDragMove`), and never scrolls anything itself:
   * handed the spot's own corner, it scrolled only toward Up or Down, and for
   * an Up or Down that moved nothing sideways it could scroll the page
   * without moving or preventing the arrow's own scroll (its keyboard
   * sensor's early return, `@dnd-kit/core` 6.3.1). By the keyboard the drag's
   * own box aims at nothing (`collide` asks the page's spot), so the pixel
   * moves nothing a person sees.
   */
  const step: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
    const by = STEPS[event.code];
    const now = live.current;
    if (!by || !now) return undefined;
    event.preventDefault();
    const next = latest.current.step(by);
    const said = next.said === undefined ? undefined : sayAgain(next.said, now.said);
    live.current = { ...now, target: next.target, said: said ?? now.said, toSay: said, nudge: now.nudge === 1 ? -1 : 1 };
    const spot = next.target ? context.droppableContainers.get(next.target)?.node.current : null;
    spot?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return { x: currentCoordinates.x + now.nudge, y: currentCoordinates.y };
  };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { keyboardCodes: KEYS, coordinateGetter: step }));

  /** By the keyboard, the spot the arrows chose; by a pointer, the spot it aims at. */
  const collide: CollisionDetection = ({ droppableContainers, droppableRects, pointerCoordinates }) => {
    if (!pointerCoordinates) return live.current?.target ? [{ id: live.current.target }] : [];
    const spots = droppableContainers.flatMap((container) => {
      const rect = droppableRects.get(container.id);
      const view = container.data.current?.view;
      return rect && (view === "page" || view === "rail") ? [{ id: String(container.id), view: view as DragView, top: rect.top, bottom: rect.bottom }] : [];
    });
    const id = aimAt(pointerCoordinates.y, viewAt(pointerCoordinates), spots);
    return id === null ? [] : [{ id }];
  };

  // The card follows the pointer, a little below and to the right of it, wherever the press began.
  const modifiers = useMemo<Modifier[]>(
    () => [
      ({ activatorEvent, activeNodeRect, transform }) => {
        if (!activeNodeRect || !activatorEvent || !("clientX" in activatorEvent)) return transform;
        const press = activatorEvent as PointerEvent;
        grip.current ??= { x: press.clientX - activeNodeRect.left, y: press.clientY - activeNodeRect.top };
        return { ...transform, x: transform.x + grip.current.x + CARD_OFFSET.x, y: transform.y + grip.current.y + CARD_OFFSET.y };
      },
    ],
    [],
  );

  // Only the page's words are said: on the pick up, an arrow's line once as the package moves for it, and where
  // it ended. A pointer's drag says nothing until it is let go (the page gives it nothing to say before then).
  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart: () => live.current?.said,
      onDragMove: () => {
        const now = live.current;
        if (!now?.toSay) return undefined;
        live.current = { ...now, toSay: undefined };
        return now.toSay;
      },
      onDragOver: () => undefined,
      onDragEnd: () => ended.current,
      onDragCancel: () => ended.current,
    }),
    [],
  );

  /** While it drags: Escape (kept from the page's own), the window losing the focus, a press elsewhere by the keyboard's drag, a second finger. */
  const watch = (via: DragVia) => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.isTrusted || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      putBack();
    };
    const onPress = (event: PointerEvent) => {
      if (via === "keyboard" || !event.isPrimary) putBack();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("blur", putBack);
    unwatch.current = () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("blur", putBack);
    };
  };
  const finish = (drop: boolean) => {
    unwatch.current?.();
    unwatch.current = null;
    live.current = null;
    ended.current = latest.current.end(drop);
  };

  useEffect(() => {
    if (off && live.current) putBack();
  }, [off]);
  useEffect(() => () => unwatch.current?.(), []);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      // The page never jumps when a drag starts; it scrolls only near an edge.
      autoScroll={{ layoutShiftCompensation: false, threshold: { x: 0, y: 0.08 } }}
      accessibility={{ announcements, screenReaderInstructions: { draggable: howTo } }}
      onDragStart={({ active, activatorEvent }) => {
        const via: DragVia = activatorEvent instanceof KeyboardEvent ? "keyboard" : "pointer";
        const begun = latest.current.start(String(active.id), via);
        live.current = { via, target: begun.target, said: begun.said, toSay: undefined, nudge: 1 };
        grip.current = null;
        watch(via);
      }}
      onDragOver={({ over }) => {
        if (live.current?.via === "pointer") latest.current.over(over ? String(over.id) : null);
      }}
      onDragEnd={() => finish(true)}
      onDragCancel={() => finish(false)}
    >
      {children}
      <DragOverlay className={styles.overlayLayer} dropAnimation={null} zIndex={60} modifiers={modifiers}>
        {overlay}
      </DragOverlay>
    </DndContext>
  );
}

/**
 * What a drag starts from (`id`, as the page names it): its node, and what
 * starts it, a pointer and, with `byKeyboard`, the keyboard (a handle; a row in the
 * rail is a pointer's alone, so its press still chooses it). Nothing while
 * `off`.
 */
export function useDragSource(id: string, { byKeyboard, off }: { byKeyboard: boolean; off: boolean }) {
  const { setNodeRef, listeners } = useDraggable({ id, disabled: off });
  const handlers: NonNullable<DraggableSyntheticListeners> = off || !listeners ? {} : byKeyboard ? listeners : { onPointerDown: listeners.onPointerDown };
  return { setNodeRef, handlers };
}

/** A spot a drag can land on (`id`, as the page names it), in `view`: its node. */
export function useDropTarget(id: string, view: DragView) {
  return useDroppable({ id, data: { view } }).setNodeRef;
}
