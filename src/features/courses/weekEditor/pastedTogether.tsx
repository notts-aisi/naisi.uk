import { useSyncExternalStore, type ReactNode } from "react";
import pasteStyles from "./paste.module.css";

/**
 * WHAT ONE PASTE MADE, MARKED TOGETHER: the Texts a paste split off at its
 * headings are drawn as one selection until the next click anywhere, or
 * until the paste is undone. Held in the page only, for the one week editor
 * open; nothing here is stored or sent.
 */

let marked: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function told(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The next click anywhere ends the mark. */
function onNextClick(): void {
  clearPasted();
}

/** Mark these blocks as what one paste made. */
export function markPasted(ids: readonly string[]): void {
  marked = new Set(ids);
  told();
  if (typeof document !== "undefined" && ids.length > 0) document.addEventListener("pointerdown", onNextClick, { capture: true, once: true });
}

/** Take the mark off. */
export function clearPasted(): void {
  if (typeof document !== "undefined") document.removeEventListener("pointerdown", onNextClick, { capture: true });
  if (marked.size === 0) return;
  marked = new Set();
  told();
}

/** Whether this block is marked as made by the last paste. */
export function usePastedTogether(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => marked.has(id),
    () => false,
  );
}

/** A block's drawing, marked when the last paste made it: its own class, and the mark's beside it. */
export function PastedTogether({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  const together = usePastedTogether(id);
  return <div className={together ? `${className} ${pasteStyles.together}` : className}>{children}</div>;
}
