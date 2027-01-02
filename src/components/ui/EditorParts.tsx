"use client";

import { useEffect, type MouseEvent, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import styles from "./EditorParts.module.css";

/**
 * THE EDITOR'S PARTS, ONCE: the pieces a page of its own that edits
 * something in place is built from (the week editor first), each drawn here
 * and nowhere else, from the theme's tokens.
 *
 *  - `EditorTopBar`, `EditorBack`: the bar across the top, and its way back;
 *    `useTopBarHeight`: the bar's height as drawn, for what sticks under it.
 *  - `RailRow`: one row of the list down the left of what is on the page.
 *  - `BlockFrame`: a block on the page that can be chosen: a quiet frame and
 *    its kind's tab when pointed at, a clear one when chosen.
 *  - `PanelPart`, `PanelHead`: the panel beside the page, one titled part at
 *    a time, and its head naming what is chosen.
 *  - `FieldWithWord`: a field with a word after it ("min").
 *  - `ChoiceOfFew`: two to four choices in view, stacked when their words
 *    are long.
 *  - `SetElsewhere`: a line saying where a thing is set, with a lock.
 *  - `MissingThing`: something still missing, and "Go to it".
 *  - `NearLimit`: a limit that is near, said before it is reached.
 *  - `CalmNotice`: one calm line, and at most one action.
 *  - `PublicMarker`: the quiet "also shown publicly" marker.
 *
 * Every control is at least 44px on a phone; the focus ring is the site's.
 */

// ---------------------------------------------------------------------------
// The top bar
// ---------------------------------------------------------------------------

/**
 * THE BAR ACROSS THE TOP: the way back, where you are, and the tools, on one
 * row; and, when a tool has something to say (a refusal, a request on its
 * way, why a press is off), one `line` of its own under that row, inside the
 * bar, so the words wrap there and never push a tool off the row. Where you
 * are keeps a least width (`--top-where-least`, set by the page) and the
 * tools' own words give way first; no press is ever narrower than its label.
 * Where the tools no longer fit beside where you are, they take a row of
 * their own at the right, so every one stays in the window.
 */
export function EditorTopBar({ back, where, tools, line = null }: { back: ReactNode; where: ReactNode; tools: ReactNode; line?: ReactNode }) {
  return (
    <header className={line ? `${styles.top} ${styles.topWithLine}` : styles.top}>
      {back}
      <div className={styles.where}>{where}</div>
      <div className={styles.tools}>{tools}</div>
      {line && <div className={styles.topLine}>{line}</div>}
    </header>
  );
}

/**
 * THE TOP BAR'S HEIGHT AS DRAWN, kept on the element that holds the bar as
 * `--editor-top`, so what sticks under the bar (the week editor's rail and
 * panel, Start here's text toolbar) starts just below it however tall it
 * grows: with its line, and with its tools wrapping onto rows of their own on
 * a narrow window. Never a typed offset. `followTopBar` measures the
 * element's own bar (its `header` child) now and on every change of its size,
 * and hands back what stops it; `useTopBarHeight` does that for the element a
 * page holds in `frame`, from the page's first drawing until it is left.
 */
export function followTopBar(root: HTMLElement | null): (() => void) | undefined {
  const bar = root?.querySelector(":scope > header");
  if (!root || !bar || typeof ResizeObserver === "undefined") return;
  const follow = () => root.style.setProperty("--editor-top", `${bar.getBoundingClientRect().height}px`);
  follow();
  const watch = new ResizeObserver(follow);
  watch.observe(bar);
  return () => watch.disconnect();
}

export function useTopBarHeight(frame: RefObject<HTMLElement | null>): void {
  useEffect(() => followTopBar(frame.current), [frame]);
}

export function EditorBack({ href, label, onClick }: { href: string; label: string; onClick?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  return (
    <Link href={href} className={styles.back} onClick={onClick}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 6l-6 6 6 6" />
      </svg>
      <span>{label}</span>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// The rail
// ---------------------------------------------------------------------------

/**
 * One row of the rail: a plain row ("Why this week"), a section's ("1.
 * title", its minutes or what it lacks at the end) or a block's (its kind
 * over its title). Pressed, it chooses what it names. `handle` is the room a
 * drag handle takes on a section's row; `current` marks the chosen one.
 */
export function RailRow({
  shape,
  title,
  kindName = null,
  end = null,
  missing = null,
  current = false,
  handle = null,
  onSelect,
}: {
  shape: "plain" | "section" | "block";
  title: string;
  kindName?: string | null;
  end?: string | null;
  missing?: string | null;
  current?: boolean;
  handle?: ReactNode;
  onSelect: () => void;
}) {
  return (
    <div className={`${styles.node} ${styles[`node_${shape}`]} ${current ? styles.nodeOn : ""}`}>
      {handle}
      <button type="button" className={styles.nodeButton} aria-current={current ? "true" : undefined} onClick={onSelect}>
        <span className={styles.nodeMain}>
          {kindName && <span className={styles.nodeKind}>{kindName}</span>}
          {title && <span className={styles.nodeTitle}>{title}</span>}
          {missing && <span className={styles.nodeMissing}>{missing}</span>}
        </span>
        {end && <span className={styles.nodeEnd}>{end}</span>}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A block on the page
// ---------------------------------------------------------------------------

/**
 * A block that can be chosen. At rest only the block shows; pointed at, a
 * quiet frame and its kind's tab; chosen, a clear frame, the tab, and the
 * handle and the block's menu where the page gives them. A click anywhere on
 * the frame chooses it (a click inside a frame inside it chooses the inner
 * one alone). For the keyboard and assistive technology the frame holds one
 * real button, `choose`, named by `chooseLabel`: it takes the focus for the
 * block, says it can be pressed, and is marked current while the block is
 * chosen. The button is not drawn on screen; the frame shows the focus ring
 * while the button has it. The frame itself is a named group, because what it
 * holds (a title typed in place, the blocks of a section) is not a button's.
 */
export function BlockFrame({
  id,
  chooseId,
  kindName,
  label,
  chooseLabel,
  selected,
  onSelect,
  handle = null,
  more = null,
  marker = null,
  children,
}: {
  id: string;
  /** The id of the button that chooses the block, so a page can put the focus on it. */
  chooseId: string;
  kindName: string;
  /** What the frame is called to assistive technology: "Task: Plan a check". */
  label: string;
  /** What the press that chooses it says: "Choose Task: Plan a check". */
  chooseLabel: string;
  selected: boolean;
  onSelect: () => void;
  handle?: ReactNode;
  more?: ReactNode;
  /** A quiet marker in the block's top line, on the right ("Also on the public page"). */
  marker?: ReactNode;
  children: ReactNode;
}) {
  const choose = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    onSelect();
  };
  return (
    <div id={id} role="group" aria-label={label} className={`${styles.block} ${selected ? styles.blockOn : ""}`} onClick={choose}>
      <button type="button" id={chooseId} className={styles.choose} aria-current={selected ? "true" : undefined} onClick={choose}>
        {chooseLabel}
      </button>
      <span className={styles.kindTab} aria-hidden="true">
        {kindName}
      </span>
      {handle}
      {more}
      {marker && <div className={styles.markerLine}>{marker}</div>}
      {children}
    </div>
  );
}

/** "Also on the public page", with the mark for a page elsewhere: quiet, never the only sign of anything. */
export function PublicMarker({ words }: { words: string }) {
  return (
    <span className={styles.publicMarker}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
      </svg>
      <span>{words}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------

export function PanelHead({ title, kindName }: { title: string; kindName: string }) {
  return (
    <div className={styles.panelHead}>
      <h2 className={styles.panelTitle}>{title || kindName}</h2>
      <span className={styles.panelKind}>{kindName}</span>
    </div>
  );
}

export function PanelPart({ title = null, children }: { title?: string | null; children: ReactNode }) {
  return (
    <section className={styles.panelPart}>
      {title && <h3 className={styles.panelPartTitle}>{title}</h3>}
      {children}
    </section>
  );
}

/** A quiet line under a field, or alone in a part of the panel. */
export function PanelHint({ children }: { children: ReactNode }) {
  return <p className={styles.hint}>{children}</p>;
}

/** A label over a control with a word after it: "Minutes", [ 20 ] "min". */
export function FieldWithWord({ id, label, word, hint = null, children }: { id: string; label: string; word: string; hint?: string | null; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.fieldRow}>
        {children}
        <span className={styles.fieldWord}>{word}</span>
      </div>
      {hint && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}

/** Two to four choices, all in view; more than four belongs in the kit's `Select`. */
export function ChoiceOfFew<T extends string>({
  label,
  options,
  value,
  onChange,
  stacked = false,
  disabled = false,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string; line?: string }>;
  value: T;
  onChange: (next: T) => void;
  stacked?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div role="radiogroup" aria-label={label} className={`${styles.choice} ${stacked ? styles.choiceStack : ""}`}>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              className={`${styles.choiceOpt} ${on ? styles.choiceOn : ""}`}
              onClick={() => onChange(option.value)}
            >
              <span className={styles.choiceMark} aria-hidden="true" />
              <span className={styles.choiceWords}>
                <span>{option.label}</span>
                {option.line && <span className={styles.choiceLine}>{option.line}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Words, not a control: where a thing is set, and why it cannot change here. */
export function SetElsewhere({ label, value, reason = null }: { label: string; value: string; reason?: string | null }) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <p className={styles.elsewhere}>
        <span>{value}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      </p>
      {reason && <p className={styles.hint}>{reason}</p>}
    </div>
  );
}

/** Something still missing, with the way to it. */
export function MissingThing({ words, goLabel, onGo }: { words: string; goLabel: string; onGo: () => void }) {
  return (
    <div className={styles.missing}>
      <span>{words}</span>
      <button type="button" className={styles.smallButton} onClick={onGo}>
        {goLabel}
      </button>
    </div>
  );
}

/** A limit that is near, said before it is reached, never as an error after. */
export function NearLimit({ words }: { words: string }) {
  return <p className={styles.limit}>{words}</p>;
}

/** One calm line, and at most one action after it. `lines` follow it, quieter, one to a line. */
export function CalmNotice({
  words,
  lines = [],
  action = null,
  tone = "calm",
}: {
  words: string;
  lines?: readonly string[];
  action?: { label: string; onPress: () => void } | null;
  tone?: "calm" | "warn";
}) {
  return (
    <div className={`${styles.notice} ${tone === "warn" ? styles.noticeWarn : ""}`} role="status">
      <div className={styles.noticeWords}>
        <p>{words}</p>
        {lines.map((line, index) => (
          <p key={index} className={styles.noticeLine}>
            {line}
          </p>
        ))}
      </div>
      {action && (
        <button type="button" className={styles.smallButton} onClick={action.onPress}>
          {action.label}
        </button>
      )}
    </div>
  );
}
