"use client";

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";

/**
 * THE DRAG OF THE EDITOR'S LIST OF THINGS INSIDE A BLOCK: the one file of the
 * list (`EditorList.tsx`) that holds the drag package the site's other lists
 * use (`@dnd-kit`, its sortable list), so the suites that draw a panel with
 * React's hooks drawn by hand stand in for this file by its name, as the
 * week editor's own suites stand in for its drag surface.
 *
 *  - A pointer drags a row by its handle once it has moved 4px, so a press
 *    on the handle alone does nothing.
 *  - The keyboard: Space or Enter on a handle picks the row up, the up and
 *    down arrows move it a place, Space or Enter puts it there, Escape or
 *    Tab puts it back (Tab never drops it, so the focus never moves on
 *    mid-drag); the handle keeps the focus, and has it again afterwards.
 *  - While a row is dragged, a person's Escape is the drag's alone: it is
 *    taken before anything on the page hears it (the editor's page drops
 *    the chosen block on any Escape, which would close the panel and the
 *    list with it), and the drag is put back by an Escape made up for the
 *    package, as the week's own drag surface does.
 *  - Only the caller's words are said (`say`), from the package's own polite
 *    region: what was picked up, where it would go, where it went, and that
 *    it was put back. `howTo` is read with every handle.
 *  - Letting go over another row moves the dragged row to that row's place
 *    (`onMove(from, to)`); anywhere else, or Escape, moves nothing.
 *
 * Nothing here holds the rows or their words: `ids` are the list's own keys
 * for the rows, in order.
 */

/** The keys a handle's drag answers to: Tab puts it back, as Escape does, where the package's own keys drop on Tab. */
const KEYS = { start: ["Space", "Enter"], cancel: ["Escape", "Tab"], end: ["Space", "Enter"] };

/**
 * Puts back whatever row is being dragged. The package has no public call to
 * cancel a drag: both its sensors take an Escape on the document to mean it,
 * so one is made up and handed to the document, and STOPPED there, so nothing
 * listening on the window ever hears it (the kit's dialog dismisses on any
 * Escape there). Listeners on one node run in the order they were added, so
 * the stop, added now, runs after the sensors', added when the drag began.
 * The watch below takes only a key a person pressed, so this one never comes
 * back to it.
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

/** What is said while a row is dragged, by the rows' keys. */
export type EditorListSay = {
  pickedUp: (id: string) => string;
  /** Over the row whose key is `over`: where the dragged row would go. */
  over: (id: string, over: string) => string;
  /** Let go over `over` (or nowhere, null): where it went, or that it was put back. */
  dropped: (id: string, over: string | null) => string;
  putBack: (id: string) => string;
};

export default function EditorListDrag({
  ids,
  off,
  howTo,
  say,
  onMove,
  children,
}: {
  /** The rows' own keys, in the order drawn. */
  ids: readonly string[];
  /** Nothing is dragged (read only, or not yet live). */
  off: boolean;
  /** How to move a row without a pointer, read with every handle. */
  howTo: string;
  say: EditorListSay;
  /** A row let go over another: from its place to that one's. */
  onMove: (from: number, to: number) => void;
  children: ReactNode;
}) {
  // The package's own name for this list: the same on the server and in the browser, and one per list on a page.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { keyboardCodes: KEYS, coordinateGetter: sortableKeyboardCoordinates }),
  );
  // While a row is dragged: a person's Escape, taken at the window before the page hears it, puts the drag back.
  const unwatch = useRef<(() => void) | null>(null);
  const watch = () => {
    unwatch.current?.();
    const onKey = (event: KeyboardEvent) => {
      if (!event.isTrusted || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      putBack();
    };
    window.addEventListener("keydown", onKey, true);
    unwatch.current = () => window.removeEventListener("keydown", onKey, true);
  };
  const stopWatching = () => {
    unwatch.current?.();
    unwatch.current = null;
  };
  useEffect(() => () => unwatch.current?.(), []);
  const announcements: Announcements = {
    onDragStart: ({ active }) => say.pickedUp(String(active.id)),
    onDragOver: ({ active, over }) => (over ? say.over(String(active.id), String(over.id)) : undefined),
    onDragEnd: ({ active, over }) => say.dropped(String(active.id), over ? String(over.id) : null),
    onDragCancel: ({ active }) => say.putBack(String(active.id)),
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    stopWatching();
    if (off || !over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    onMove(from, to);
  };
  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ announcements, screenReaderInstructions: { draggable: howTo } }}
      onDragStart={watch}
      onDragEnd={onDragEnd}
      onDragCancel={stopWatching}
    >
      <SortableContext items={[...ids]} strategy={verticalListSortingStrategy} disabled={off}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

/** One row of the list, as the drag sees it: the row's node, its handle's node and what the handle answers, and how it is drawn while it moves. */
export function useListRow(id: string, off: boolean) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: off });
  const style: CSSProperties | undefined = transform ? { transform: `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`, transition } : transition ? { transition } : undefined;
  return {
    setNodeRef,
    handleRef: setActivatorNodeRef,
    handleProps: off ? {} : { ...attributes, ...listeners },
    style,
    dragging: isDragging,
  };
}
