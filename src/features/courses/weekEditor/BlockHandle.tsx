"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { DRAG_HOW_ID, handleIdOf, railHandleIdOf, sourceIdOf } from "@/lib/courses/weekEditor/drag";
import { useDragSource } from "./DragSurface";
import { useWeekDrag, type DragFrom } from "./WeekDrag";
import styles from "./drag.module.css";

/**
 * THE HANDLE A BLOCK IS DRAGGED BY, in its frame on the page ("Drag this
 * block", shown while the block is pointed at or chosen), and a section by on
 * its row in the rail ("Drag section 2"). A pointer drags it; the keyboard
 * picks it up with Space or Enter (`DragSurface.tsx`), and every handle is
 * described by the way to do that. Off while the week cannot be typed in.
 * Drawn alone, outside the editor's page, it draws nothing: there is nothing
 * to drag it in.
 *
 * Props: `blockId`, `label` (its name to assistive technology), `readOnly`,
 * `where` (the page, or the rail).
 */
export default function BlockHandle({ blockId, label, readOnly, where = "page" }: { blockId: string; label: string; readOnly: boolean; where?: DragFrom }) {
  const hydrated = useHydrated();
  const drag = useWeekDrag();
  const off = readOnly || !hydrated || !drag;
  const { setNodeRef, handlers } = useDragSource(sourceIdOf(where, blockId), { byKeyboard: true, off });
  if (!drag) return null;
  return (
    <button
      ref={setNodeRef}
      type="button"
      id={where === "rail" ? railHandleIdOf(blockId) : handleIdOf(blockId)}
      className={`${styles.handle} ${where === "rail" ? styles.handleRail : styles.handlePage}`}
      aria-label={label}
      aria-describedby={DRAG_HOW_ID}
      aria-disabled={off ? true : undefined}
      {...handlers}
    >
      <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
        <circle cx="3" cy="3" r="1.4" />
        <circle cx="9" cy="3" r="1.4" />
        <circle cx="3" cy="8" r="1.4" />
        <circle cx="9" cy="8" r="1.4" />
        <circle cx="3" cy="13" r="1.4" />
        <circle cx="9" cy="13" r="1.4" />
      </svg>
    </button>
  );
}
