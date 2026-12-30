"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import styles from "./EditorMenu.module.css";

/**
 * THE EDITOR'S MENUS, ONCE: what a page that edits something in place (the
 * week editor first) offers from a press, drawn here and nowhere else.
 *
 *  - `EditorMenuButton`: the small square press that opens a menu, three
 *    dots, named to assistive technology ("More for this block").
 *  - `EditorMenuPanel`: the menu, floating over the page under what opened
 *    it, so nothing under it moves. Its first press takes the focus as it
 *    opens; the arrow keys, Home and End move between its presses; Escape
 *    and a press outside it close it (`useMenuDismiss`).
 *  - `EditorMenuGroup`: a named group of presses ("Move to").
 *  - `EditorMenuItem`: one press, with a quieter line under its name; off,
 *    with the line saying why, and still reached by Tab and the arrow keys
 *    so the reason is read with it (`aria-disabled`, a press that does
 *    nothing).
 *  - `EditorMenuNote`, `EditorMenuRule`: a quiet line, and a rule between
 *    parts of a menu.
 *
 *  - `announce(words)`: words said once to a screen reader, politely, from
 *    one region the page keeps (a block that has moved says where it is).
 *
 * Every press is at least 44px on a phone; the focus ring is the site's.
 */

/** Run `fn` once the page has drawn what was just changed: to bring a new block into view, or give it the focus. */
export function afterTheDraw(fn: () => void): void {
  if (typeof window === "undefined") return;
  window.setTimeout(fn, 0);
}

const ANNOUNCER = "editor-announcer";

/** Say `words` once to a screen reader, politely, from the page's one region for it (made the first time). */
export function announce(words: string): void {
  if (!words || typeof document === "undefined" || typeof document.createElement !== "function") return;
  let region = document.getElementById(ANNOUNCER);
  if (!region) {
    region = document.createElement("div");
    region.id = ANNOUNCER;
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    region.className = styles.announcer;
    document.body.appendChild(region);
  }
  const said = region;
  // Emptied first, so the same words said twice are said twice.
  said.textContent = "";
  window.setTimeout(() => {
    said.textContent = words;
  }, 50);
}

/**
 * Close an open menu when a press lands outside `root` (the element holding
 * the menu and the press that opened it). Escape is the caller's, on
 * `root`'s keydown, so it is not also taken by the page.
 */
export function useMenuDismiss(root: RefObject<HTMLElement | null>, open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const onDown = (event: Event) => {
      const target = event.target as Node | null;
      if (root.current && target && !root.current.contains(target)) close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [root, open, close]);
}

/** The square press that opens a menu: three dots, named to assistive technology. */
export function EditorMenuButton({
  id,
  label,
  open,
  controls,
  disabled = false,
  onPress,
}: {
  id: string;
  label: string;
  open: boolean;
  controls: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      className={styles.dots}
      aria-label={label}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      disabled={disabled}
      onClick={onPress}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="1.8" />
        <circle cx="12" cy="12" r="1.8" />
        <circle cx="19" cy="12" r="1.8" />
      </svg>
    </button>
  );
}

/** Every press in a menu, an off one included (it is reached so its reason is read), in order. */
function pressesIn(panel: HTMLElement | null): HTMLButtonElement[] {
  return panel ? [...panel.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")] : [];
}

/**
 * The menu itself. `align` puts it under the left or the right of what
 * opened it; `wide` gives it room for two columns of groups.
 */
export function EditorMenuPanel({
  id,
  label,
  align = "left",
  wide = false,
  children,
}: {
  id: string;
  label: string;
  align?: "left" | "right";
  wide?: boolean;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    pressesIn(panel.current)[0]?.focus();
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const presses = pressesIn(panel.current);
    if (presses.length === 0) return;
    const at = presses.indexOf(document.activeElement as HTMLButtonElement);
    const to =
      event.key === "ArrowDown" ? (at + 1) % presses.length
      : event.key === "ArrowUp" ? (at - 1 + presses.length) % presses.length
      : event.key === "Home" ? 0
      : event.key === "End" ? presses.length - 1
      : null;
    if (to === null) return;
    event.preventDefault();
    presses[to].focus();
  };
  return (
    <div
      ref={panel}
      id={id}
      role="group"
      aria-label={label}
      className={`${styles.panel} ${align === "right" ? styles.right : ""} ${wide ? styles.wide : ""}`}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  );
}

/** A named group of presses. */
export function EditorMenuGroup({ name, children }: { name: string; children: ReactNode }) {
  const nameId = useId();
  return (
    <div role="group" aria-labelledby={nameId} className={styles.group}>
      <p id={nameId} className={styles.groupName}>
        {name}
      </p>
      {children}
    </div>
  );
}

/** One press: its name, and a line under it; off, the line says why, and the press is still reached by the keyboard. */
export function EditorMenuItem({ name, line = null, disabled = false, onPress }: { name: string; line?: string | null; disabled?: boolean; onPress: () => void }) {
  return (
    <button type="button" className={styles.item} aria-disabled={disabled || undefined} onClick={disabled ? undefined : onPress}>
      <span className={styles.itemName}>{name}</span>
      {line && <span className={styles.itemLine}>{line}</span>}
    </button>
  );
}

/** A quiet line in a menu. */
export function EditorMenuNote({ children }: { children: ReactNode }) {
  return <p className={styles.note}>{children}</p>;
}

/** A rule between two parts of a menu. */
export function EditorMenuRule() {
  return <hr className={styles.rule} />;
}
