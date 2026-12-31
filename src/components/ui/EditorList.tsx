"use client";

import { useCallback, useId, useRef, useState, type KeyboardEvent } from "react";
import { useHydrated } from "@/hooks/useHydrated";
import EditorListDrag, { useListRow, type EditorListSay } from "./EditorListDrag";
import { EditorMenuButton, EditorMenuItem, EditorMenuPanel, EditorMenuRule, afterTheDraw, announce, useMenuDismiss } from "./EditorMenu";
import { NearLimit } from "./EditorParts";
import { HydratedUiButton } from "./Hydrated";
import { addRow, keysAfter, moveRow, nearMost, removeRow, type ListChange } from "./editorListOrder";
import styles from "./EditorList.module.css";

/**
 * THE EDITOR'S LIST OF THINGS INSIDE A BLOCK, ONCE: the rows a block holds
 * (an outcome's lines, Go further's pieces), drawn in a panel, and every
 * form that holds such a list draws it through this part and no other.
 *
 *  - Each row: a handle that drags it (a pointer, or the keyboard: Space,
 *    the arrows, Space; Escape puts it back), its name, a quieter word after
 *    it, and its menu (Move up, Move down, Remove).
 *  - With `onOpen`, the row's name is a press that opens its settings (the
 *    caller draws them), marked while open.
 *  - An add button under the rows, off at the most, with the count said once
 *    it is near (`near`) and why it is off at the most (`full`).
 *  - After Add, a move by the menu and Remove, the focus stays in the list
 *    (the new row's press or what `afterAdd` chooses; the moved row's menu;
 *    the row before the one taken out, or the add button when none is left)
 *    and what changed is said to a screen reader. A drag says its own.
 *
 * The rows and their words are the caller's; each change is handed back
 * whole (`onChange`, with where each row came from, so the caller carries
 * what it keeps beside the rows). The list keeps a key per row of its own,
 * never stored, so two rows with the same words are still two rows. The
 * drag itself is `EditorListDrag.tsx`.
 *
 * Every press is at least 44px on a phone; the focus ring is the site's.
 */

/** The list's words, the caller's: its name, its presses, and what is said to a screen reader. */
export type EditorListWords = {
  /** The list's name, over its rows ("Lines"). */
  title: string;
  add: string;
  moveUp: string;
  moveDown: string;
  remove: string;
  /** A row's menu, to assistive technology. */
  more: (name: string) => string;
  /** A row's handle, to assistive technology. */
  drag: (name: string) => string;
  /** Read with every handle: how to move a row without a pointer. */
  howTo: string;
  pickedUp: (name: string) => string;
  willGo: (name: string, place: number, count: number) => string;
  wentTo: (name: string, place: number, count: number) => string;
  putBack: string;
  /** After a move by the menu. */
  moved: (place: number, count: number) => string;
  added: (place: number) => string;
  removed: (place: number, left: number) => string;
  /** The count, once the most is near. */
  near: (count: number, max: number) => string;
  /** Why Add is off, at the most. */
  full: string;
};

/** How close to the most a count is said. */
const NEAR_WITHIN = 3;

export default function EditorList<T>({
  id,
  words,
  items,
  name,
  line,
  onChange,
  make,
  max,
  readOnly,
  open = null,
  onOpen,
  afterAdd,
}: {
  /** Every element's id in the list starts with this, so two lists on a page never share one. */
  id: string;
  words: EditorListWords;
  items: readonly T[];
  /** A row's name: its words, or what to call it while it has none. */
  name: (item: T, index: number) => string;
  /** A quieter word after the name, or none. */
  line?: (item: T, index: number) => string | null;
  /** Every change, whole: the rows as they now stand, and where each came from (-1 for a new row). */
  onChange: (change: ListChange<T>) => void;
  /** A new, empty row. */
  make: () => T;
  max: number;
  readOnly: boolean;
  /** The row whose settings are open, by its place. */
  open?: number | null;
  /** Pressing a row's name opens its settings. */
  onOpen?: (index: number) => void;
  /** Where the focus goes once a row is added (it runs once the list is drawn again); by default the new row's own press. */
  afterAdd?: (index: number) => void;
}) {
  const hydrated = useHydrated();
  const off = readOnly || !hydrated;
  const titleId = useId();
  // The rows' own keys, a fresh set whenever the rows came from somewhere else (another block, a paste).
  const [held, setHeld] = useState(() => ({ keys: items.map((_, at) => `r${at}`), next: items.length }));
  const keys = held.keys.length === items.length ? held.keys : items.map((_, at) => `r${held.next + at}`);
  if (keys !== held.keys) setHeld({ keys, next: held.next + items.length });
  const count = items.length;
  const full = count >= max;
  const names = items.map((item, at) => name(item, at));

  const rowId = (key: string, part: "open" | "more") => `${id}-${key}-${part}`;
  const addId = `${id}-add`;
  const focusRow = (key: string) => {
    const press = onOpen ? document.getElementById(rowId(key, "open")) : null;
    (press ?? document.getElementById(rowId(key, "more")))?.focus();
  };

  const change = (next: ListChange<T> | null): string[] | null => {
    if (!next || readOnly) return null;
    let fresh = held.next;
    const nextKeys = keysAfter(keys, next.from, () => `r${fresh++}`);
    setHeld({ keys: nextKeys, next: fresh });
    onChange(next);
    return nextKeys;
  };
  const add = () => {
    const nextKeys = change(addRow(items, make(), max));
    if (!nextKeys) return;
    const at = nextKeys.length - 1;
    afterTheDraw(() => {
      if (afterAdd) afterAdd(at);
      else focusRow(nextKeys[at]);
      announce(words.added(at + 1));
    });
  };
  const step = (at: number, by: -1 | 1) => {
    const nextKeys = change(moveRow(items, at, at + by));
    if (!nextKeys) return;
    const key = keys[at];
    afterTheDraw(() => {
      document.getElementById(rowId(key, "more"))?.focus();
      announce(words.moved(at + by + 1, count));
    });
  };
  const takeOut = (at: number) => {
    const nextKeys = change(removeRow(items, at));
    if (!nextKeys) return;
    // The row before it, or for the first, the row now first; with none left, the add button.
    const near = nextKeys[Math.max(0, at - 1)] ?? null;
    afterTheDraw(() => {
      if (near) focusRow(near);
      else document.getElementById(addId)?.focus();
      announce(words.removed(at + 1, nextKeys.length));
    });
  };
  const dragTo = (from: number, to: number) => {
    change(moveRow(items, from, to));
  };

  const placeOf = (key: string) => keys.indexOf(key);
  const nameOfKey = (key: string) => names[placeOf(key)] ?? "";
  const say: EditorListSay = {
    pickedUp: (key) => words.pickedUp(nameOfKey(key)),
    over: (key, over) => words.willGo(nameOfKey(key), placeOf(over) + 1, count),
    dropped: (key, over) => (over === null ? words.putBack : words.wentTo(nameOfKey(key), placeOf(over) + 1, count)),
    putBack: () => words.putBack,
  };

  return (
    <div className={styles.list}>
      <p id={titleId} className={styles.title}>
        {words.title}
      </p>
      {count > 0 && (
        <EditorListDrag ids={keys} off={off} howTo={words.howTo} say={say} onMove={dragTo}>
          <ol className={styles.rows} aria-labelledby={titleId}>
            {items.map((item, at) => (
              <Row
                key={keys[at]}
                rowKey={keys[at]}
                openId={rowId(keys[at], "open")}
                moreId={rowId(keys[at], "more")}
                name={names[at]}
                line={line ? line(item, at) : null}
                first={at === 0}
                last={at === count - 1}
                isOpen={onOpen ? open === at : null}
                off={off}
                live={hydrated}
                words={words}
                onOpen={onOpen ? () => onOpen(at) : null}
                onStep={(by) => step(at, by)}
                onRemove={() => takeOut(at)}
              />
            ))}
          </ol>
        </EditorListDrag>
      )}
      <div className={styles.foot}>
        {/* The plus in the button's own slot beside its words: inside the words a picture is a block of its own, on a line of its own. */}
        <HydratedUiButton
          id={addId}
          type="button"
          variant="secondary"
          size="md"
          disabled={readOnly || full}
          onClick={add}
          leading={
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          }
        >
          {words.add}
        </HydratedUiButton>
        {nearMost(count, max, NEAR_WITHIN) && <NearLimit words={full ? words.full : words.near(count, max)} />}
      </div>
    </div>
  );
}

/** One row: its handle, its name (a press for its settings when the caller has them), its quieter word, its menu. */
function Row({
  rowKey,
  openId,
  moreId,
  name,
  line,
  first,
  last,
  isOpen,
  off,
  live,
  words,
  onOpen,
  onStep,
  onRemove,
}: {
  rowKey: string;
  openId: string;
  moreId: string;
  name: string;
  line: string | null;
  first: boolean;
  last: boolean;
  /** Whether its settings are open; null for a list with none. */
  isOpen: boolean | null;
  /** Nothing is dragged, moved or taken out: read only, or not live yet. */
  off: boolean;
  /** The page is live: a row's settings open even while read only, to be read. */
  live: boolean;
  words: EditorListWords;
  onOpen: (() => void) | null;
  onStep: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { setNodeRef, handleRef, handleProps, style, dragging } = useListRow(rowKey, off);
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setMenu(false), []);
  useMenuDismiss(root, menu, close);
  const menuId = `${moreId}-menu`;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || !menu) return;
    event.stopPropagation();
    setMenu(false);
    document.getElementById(moreId)?.focus();
  };
  const press = (run: () => void) => () => {
    setMenu(false);
    run();
  };
  return (
    <li ref={setNodeRef} style={style} className={`${styles.row} ${isOpen ? styles.open : ""} ${dragging ? styles.dragging : ""}`}>
      <button type="button" ref={handleRef} {...handleProps} className={styles.handle} aria-label={words.drag(name)} disabled={off}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="9" cy="6" r="1.6" />
          <circle cx="15" cy="6" r="1.6" />
          <circle cx="9" cy="12" r="1.6" />
          <circle cx="15" cy="12" r="1.6" />
          <circle cx="9" cy="18" r="1.6" />
          <circle cx="15" cy="18" r="1.6" />
        </svg>
      </button>
      {onOpen ? (
        <button type="button" id={openId} className={styles.name} aria-pressed={isOpen === true} disabled={!live} onClick={onOpen}>
          {name}
        </button>
      ) : (
        <span className={styles.name}>{name}</span>
      )}
      {line && <span className={styles.line}>{line}</span>}
      <div ref={root} className={styles.menu} onKeyDown={onKeyDown}>
        <EditorMenuButton id={moreId} label={words.more(name)} open={menu} controls={menuId} disabled={off} onPress={() => setMenu((was) => !was)} />
        {menu && (
          <EditorMenuPanel id={menuId} label={words.more(name)} align="right">
            <EditorMenuItem name={words.moveUp} disabled={first} onPress={press(() => onStep(-1))} />
            <EditorMenuItem name={words.moveDown} disabled={last} onPress={press(() => onStep(1))} />
            <EditorMenuRule />
            <EditorMenuItem name={words.remove} onPress={press(onRemove)} />
          </EditorMenuPanel>
        )}
      </div>
    </li>
  );
}
