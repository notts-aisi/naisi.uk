"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import styles from "./EditorToolbar.module.css";

/**
 * THE TEXT TOOLBAR, ONCE: the small bar of presses over words being typed
 * (bold, italic, link, the two lists, a table where the words can hold one).
 * Each press is a picture with its name for assistive technology; a press
 * that is on (the words are bold, the cursor is in a list) says so with
 * `aria-pressed` and its own ground, never by colour alone.
 *
 * It is one tab stop (a toolbar's roving focus): the arrow keys, Home and
 * End move along it, Escape leaves it (`onLeave`, which hands the focus back
 * to the words). A press never takes the focus from the words when pointed
 * at, so the words chosen stay chosen. Each press is 44 by 44 on a phone.
 *
 * `menu` floats under the bar, over the words: the link's little box, or a
 * short list of words to press (a table's rows and columns, `EditorToolMenu`).
 *
 * `choice` (optional, none by default, so a week's toolbar is unchanged): a
 * press drawn LAST, after a rule, as the word for what the cursor is in now
 * (a course page's Heading: "Heading", "Smaller heading", "Plain words"),
 * which opens its short menu under the bar. It is one more stop of the same
 * roving focus. Several are drawn in their order after the one rule (Start
 * here's Heading, then "Date from the course"); one with no `current` is
 * drawn and named as its label alone.
 */

/** A choice of a few words, drawn as its current word; pressed, it opens its menu (handed in as `menu`). */
export type EditorToolChoice = {
  key: string;
  /** Its name, to assistive technology: said before the current word ("Heading: Plain words"). */
  label: string;
  /** The word for what the cursor is in now, drawn on the press; none: the press is drawn as its label. */
  current?: string;
  expanded: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/** The pictures the bar can draw, one a press. */
export type EditorToolIcon = "bold" | "italic" | "link" | "bulletList" | "numberedList" | "table";

export type EditorTool = {
  key: string;
  /** Its name, to assistive technology. */
  label: string;
  icon: EditorToolIcon;
  /** On: the words carry it, or the cursor is in it. */
  pressed?: boolean;
  /** It opens something (the link's box, a table's menu): whether that is open. */
  expanded?: boolean;
  disabled?: boolean;
  /** A rule before it, between groups. */
  ruleBefore?: boolean;
  onPress: () => void;
};

const PATHS: Record<EditorToolIcon, ReactNode> = {
  bold: <path strokeWidth="2.6" d="M7.5 5h5.5a3.5 3.5 0 010 7H7.5zM7.5 12h6.5a3.5 3.5 0 010 7H7.5z" />,
  italic: <path d="M10 5h7M7 19h7M14 5l-4 14" />,
  link: (
    <>
      <path d="M10 14a4.5 4.5 0 006.4 0l3-3a4.5 4.5 0 00-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 00-6.4 0l-3 3A4.5 4.5 0 0011 19.4l1.2-1.2" />
    </>
  ),
  bulletList: (
    <>
      <path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20" />
      <circle cx="5" cy="6.5" r="1" />
      <circle cx="5" cy="12" r="1" />
      <circle cx="5" cy="17.5" r="1" />
    </>
  ),
  numberedList: <path d="M10.5 6.5H20M10.5 12H20M10.5 17.5H20M4 5.5l1.5-1v5M4 14.8c.5-1 2.5-.9 2.5.4 0 1-1.2 1.6-2.5 3.3h2.7" />,
  table: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="1.5" />
      <path d="M4 10h16M10 10v9" />
    </>
  ),
};

export default function EditorToolbar({
  label,
  tools: icons,
  onLeave,
  menu = null,
  rootRef,
  choice = null,
}: {
  label: string;
  tools: readonly EditorTool[];
  /** A choice of a few words drawn last, or several in their order, or none. */
  choice?: EditorToolChoice | readonly EditorToolChoice[] | null;
  /** Escape: back to the words. */
  onLeave: () => void;
  /** What floats under the bar, or nothing. */
  menu?: ReactNode;
  /** The bar itself, so the words can hand the focus to it (Alt and F10). */
  rootRef?: Ref<HTMLDivElement>;
}) {
  // The choices, when there are any, are the bar's last stops, after a rule; each press is drawn as its word, not a picture.
  const choices: readonly EditorToolChoice[] = choice === null ? [] : Array.isArray(choice) ? choice : [choice as EditorToolChoice];
  const tools: readonly EditorTool[] = [
    ...icons,
    ...choices.map((one, i) => ({
      key: one.key,
      label: one.current === undefined ? one.label : `${one.label}: ${one.current}`,
      icon: "bold" as const,
      expanded: one.expanded,
      disabled: one.disabled,
      ruleBefore: i === 0,
      onPress: one.onPress,
    })),
  ];
  const choiceOf = (index: number): EditorToolChoice | null => (index >= icons.length ? (choices[index - icons.length] ?? null) : null);
  const [current, setCurrent] = useState(0);
  const usable = tools.map((tool, index) => (tool.disabled ? -1 : index)).filter((index) => index >= 0);
  const focusAt = (index: number, bar: HTMLElement) => {
    setCurrent(index);
    bar.querySelectorAll<HTMLButtonElement>("button[data-tool]")[index]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (usable.length === 0) return;
    const at = usable.indexOf(current);
    let next: number | null = null;
    if (event.key === "ArrowRight") next = usable[(at + 1) % usable.length];
    else if (event.key === "ArrowLeft") next = usable[(at - 1 + usable.length) % usable.length];
    else if (event.key === "Home") next = usable[0];
    else if (event.key === "End") next = usable[usable.length - 1];
    else if (event.key === "Escape") {
      // Back to the words, and no further: the page's own Escape lets go of the chosen block.
      event.preventDefault();
      event.stopPropagation();
      onLeave();
      return;
    }
    if (next === null) return;
    event.preventDefault();
    focusAt(next, event.currentTarget);
  };
  const tabStop = usable.includes(current) ? current : (usable[0] ?? -1);
  return (
    <div className={styles.wrap}>
      <div ref={rootRef} className={styles.bar} role="toolbar" aria-label={label} onKeyDown={onKeyDown}>
        {tools.map((tool, index) => (
          <span key={tool.key} className={styles.slot}>
            {tool.ruleBefore && <span className={styles.rule} aria-hidden="true" />}
            <button
              type="button"
              data-tool={tool.key}
              className={`${styles.button} ${tool.pressed ? styles.on : ""}${choiceOf(index) ? ` ${styles.wordButton}` : ""}`}
              aria-label={tool.label}
              title={tool.label}
              aria-pressed={tool.expanded === undefined ? Boolean(tool.pressed) : undefined}
              aria-expanded={tool.expanded}
              aria-haspopup={tool.expanded === undefined ? undefined : "true"}
              disabled={tool.disabled}
              tabIndex={index === tabStop ? 0 : -1}
              onMouseDown={(event) => event.preventDefault()}
              onFocus={() => setCurrent(index)}
              onClick={tool.onPress}
            >
              {choiceOf(index) ? (
                <>
                  <span>{choiceOf(index)?.current ?? choiceOf(index)?.label}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  {PATHS[tool.icon]}
                </svg>
              )}
            </button>
          </span>
        ))}
      </div>
      {menu && <div className={styles.under}>{menu}</div>}
    </div>
  );
}

/**
 * A short menu of words under the toolbar: each item a press. It takes the
 * focus on its first item as it opens; Escape closes it (`onClose`); the
 * arrow keys move along it.
 */
export function EditorToolMenu({
  label,
  items,
  onClose,
}: {
  label: string;
  items: ReadonlyArray<{ key: string; label: string; disabled?: boolean; onPress: () => void }>;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const at = buttons.findIndex((button) => button === document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    }
  };
  return (
    <div ref={menuRef} className={styles.menu} role="menu" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          className={styles.menuItem}
          disabled={item.disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={item.onPress}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
