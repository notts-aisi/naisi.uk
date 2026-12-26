"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { maxWidth, type BreakpointKey } from "@/theme/breakpoints";
import { Input } from "./Input";
import Modal from "./Modal";
import styles from "./ChoiceSheet.module.css";

export const CLOSE_WORDS = "Close";

/** One answer. */
export type Choice<T extends string = string> = { value: T; label: string; disabled?: boolean };

/** Answers under one heading ("Late"). A group with no heading is drawn without one. */
export type ChoiceGroup<T extends string = string> = { heading?: string; choices: readonly Choice<T>[] };

/** The optional text box above the answers. */
export type ChoiceNote = {
  label: string;
  /** A line under the label: "Optional. Write it first if you want one." */
  hint?: string;
  /** What the box holds when the sheet opens (the note already set). */
  initial?: string;
  maxLength?: number;
};

type Props<T extends string> = {
  open: boolean;
  onClose: () => void;
  /**
   * The control that opened it. On a laptop the menu hangs from it; on every
   * width focus goes back to it when the choice is made or the menu closes.
   */
  anchorRef: RefObject<HTMLElement | null>;
  /** The sheet's title on a phone ("the person's name"), and the menu's name for a screen reader on a laptop. */
  title: string;
  groups: readonly ChoiceGroup<T>[];
  /** The answer already chosen, ticked. */
  value?: T | null;
  /**
   * Choosing an answer: handed the answer and the note as written (trimmed).
   * The sheet closes itself straight after; there is no Save button.
   */
  onChoose: (value: T, note: string) => void;
  note?: ChoiceNote;
  /** A line at the foot: "Choosing an answer saves it." */
  foot?: string;
  /**
   * At or below this width it is a sheet from the bottom; wider, a menu under
   * the control. Defaults to `"md"` (48rem), as `Dropdown` does.
   */
  sheetBreakpoint?: BreakpointKey;
};

const subscribeClient = () => () => {};
const isClientSnapshot = () => true;
const isServerSnapshot = () => false;

/** How far the laptop menu keeps from the window's edges (its width is in the stylesheet). */
const EDGE_PX = 8;

/**
 * ONE SHEET FOR CHOOSING ONE OF SEVERAL ANSWERS: a sheet from the bottom on a
 * phone, a menu hanging from its control on a laptop, with the same answers in
 * the same order in both.
 *
 * A title, an optional text box above the answers (written first, handed over
 * with the answer), the answers under optional headings, each a row at least
 * 44px tall, and an optional line at the foot. Choosing an answer hands it
 * over and closes: there is no Save button. It is what a control with several
 * states opens instead of cycling through them on each press.
 *
 * Why not `Dropdown`: that is a combobox (focus stays on its trigger and the
 * list is announced through it), the right shape for a value in a form, and
 * it cannot hold a text box, a title or headed groups. Use `Dropdown` (or
 * `ResponsiveSelect`) for picking a value in a form; use this for an answer
 * that is acted on the moment it is chosen.
 *
 * The caller draws its own control (any button, with `aria-haspopup="dialog"`
 * and `aria-expanded`), holds `open`, and points `anchorRef` at it. Render one
 * ChoiceSheet for the page and point it at the control that was pressed,
 * rather than one per row.
 *
 * On a phone it is `Modal`'s sheet, so focus is held inside it and returned,
 * and Escape, the dimmed page, the Close button and the back gesture all
 * close it. On a laptop the menu takes focus (the text box when there is
 * one, else the answer already chosen), Up and Down move between answers,
 * and Escape, a press outside, Tab out of it, a scroll or a resize close it;
 * focus goes back to the control. Back does not close the laptop menu, as it
 * does not close `Dropdown`'s.
 */
export default function ChoiceSheet<T extends string = string>({
  open,
  onClose,
  anchorRef,
  title,
  groups,
  value = null,
  onChoose,
  note,
  foot,
  sheetBreakpoint = "md",
}: Props<T>) {
  const id = useId();
  const isClient = useSyncExternalStore(subscribeClient, isClientSnapshot, isServerSnapshot);
  const sheetQuery = maxWidth(sheetBreakpoint);
  const subscribeSheet = useCallback(
    (onChange: () => void) => {
      const mq = window.matchMedia(sheetQuery);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    [sheetQuery],
  );
  const isSheet = useSyncExternalStore(
    subscribeSheet,
    () => window.matchMedia(sheetQuery).matches,
    () => false,
  );

  const [written, setWritten] = useState(note?.initial ?? "");
  // A fresh box each time it opens, holding the note already set: the
  // render-phase reset Dropdown uses, so the old text never flashes.
  const [openedFor, setOpenedFor] = useState(open);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) setWritten(note?.initial ?? "");
  }

  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpen = isClient && open && !isSheet;

  /** Close the laptop menu and hand focus back to its control. */
  const closeMenu = useCallback(() => {
    onClose();
    anchorRef.current?.focus();
  }, [onClose, anchorRef]);

  // The laptop menu hangs from its control, right edges lined up, and turns
  // upward when there is more room above. Written straight onto the element:
  // it is measured, not state.
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const menu = menuRef.current;
    const anchor = anchorRef.current;
    if (!menu || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const below = window.innerHeight - rect.bottom;
    const upward = below < height + EDGE_PX && rect.top > below;
    const left = Math.max(EDGE_PX, Math.min(rect.right - width, window.innerWidth - width - EDGE_PX));
    const top = upward ? Math.max(EDGE_PX, rect.top - 4 - height) : rect.bottom + 4;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }, [menuOpen, anchorRef]);

  // Focus into the laptop menu: the text box first, then the chosen answer,
  // then the first answer.
  useEffect(() => {
    if (!menuOpen) return;
    const menu = menuRef.current;
    if (!menu) return;
    const box = menu.querySelector<HTMLElement>("input");
    const chosen = menu.querySelector<HTMLElement>('button[data-choice][aria-current="true"]:not(:disabled)');
    const first = menu.querySelector<HTMLElement>("button[data-choice]:not(:disabled)");
    (box ?? chosen ?? first ?? menu).focus();
  }, [menuOpen]);

  // A press outside, a scroll of the page or a resize closes the laptop menu.
  // A scroll inside the menu does not.
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (target: EventTarget | null) =>
      target instanceof Node && !menuRef.current?.contains(target) && !anchorRef.current?.contains(target);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target)) onClose();
    };
    const onScroll = (event: Event) => {
      if (event.target === document || outside(event.target)) onClose();
    };
    const onResize = () => onClose();
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen, onClose, anchorRef]);

  /** What both shapes hold, the same answers in the same order. */
  const shared = { id, title, groups, value, note, written, onWrite: setWritten, foot };

  return (
    <>
      <Modal open={open && isSheet} onClose={onClose} ariaLabel={title} width="sm" sheet>
        {(dismiss) => (
          <ChoiceBody
            {...shared}
            inSheet
            onClose={() => {
              dismiss();
              anchorRef.current?.focus();
            }}
            onChoose={(chosen) => {
              onChoose(chosen, written.trim());
              dismiss();
              anchorRef.current?.focus();
            }}
          />
        )}
      </Modal>
      {menuOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="dialog"
            aria-label={title}
            tabIndex={-1}
            className={styles.menu}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closeMenu();
              }
            }}
            onBlur={(event) => {
              // Focus leaving for the page closes it. Focus going back to its
              // own control does not: that press is the control's, which
              // closes it once rather than closing and opening it again.
              const next = event.relatedTarget;
              if (next instanceof Node && !event.currentTarget.contains(next) && !anchorRef.current?.contains(next)) onClose();
            }}
          >
            <ChoiceBody
              {...shared}
              inSheet={false}
              onClose={closeMenu}
              onChoose={(chosen) => {
                onChoose(chosen, written.trim());
                closeMenu();
              }}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

type BodyProps<T extends string> = {
  id: string;
  inSheet: boolean;
  title: string;
  groups: readonly ChoiceGroup<T>[];
  value: T | null;
  note?: ChoiceNote;
  written: string;
  onWrite: (next: string) => void;
  foot?: string;
  onClose: () => void;
  onChoose: (value: T) => void;
};

/**
 * What the sheet and the menu both hold, in the same order. Exported for the
 * kit's own tests, which draw it without a browser; pages use `ChoiceSheet`.
 */
export function ChoiceBody<T extends string>({
  id,
  inSheet,
  title,
  groups,
  value,
  note,
  written,
  onWrite,
  foot,
  onClose,
  onChoose,
}: BodyProps<T>) {
  /** Up and Down move between the answers that can be chosen. */
  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-choice]:not(:disabled)"));
    if (buttons.length === 0) return;
    event.preventDefault();
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = at < 0 ? (step > 0 ? 0 : buttons.length - 1) : (at + step + buttons.length) % buttons.length;
    buttons[next].focus();
  }

  return (
    <div className={inSheet ? `${styles.body} ${styles.inSheet}` : styles.body}>
      {inSheet && (
        <>
          <span className={styles.grabber} aria-hidden="true" />
          <div className={styles.head}>
            <h2 id={`${id}-title`} className={styles.title}>
              {title}
            </h2>
            <button type="button" className={styles.close} onClick={onClose} aria-label={CLOSE_WORDS}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </>
      )}
      {note && (
        <div className={styles.note}>
          <label htmlFor={`${id}-note`} className={styles.noteLabel}>
            {note.label}
          </label>
          {note.hint && (
            <p id={`${id}-note-hint`} className={styles.noteHint}>
              {note.hint}
            </p>
          )}
          <Input
            id={`${id}-note`}
            value={written}
            onChange={(event) => onWrite(event.target.value)}
            maxLength={note.maxLength}
            aria-describedby={note.hint ? `${id}-note-hint` : undefined}
          />
        </div>
      )}
      <div className={styles.groups} onKeyDown={onKeyDown}>
        {groups.map((group, index) => {
          const headingId = `${id}-group-${index}`;
          return (
            <div
              key={group.heading ?? index}
              role="group"
              aria-labelledby={group.heading ? headingId : undefined}
              className={styles.group}
            >
              {group.heading && (
                <p id={headingId} className={styles.heading}>
                  {group.heading}
                </p>
              )}
              <div className={styles.choices}>
                {group.choices.map((choice) => {
                  const chosen = choice.value === value;
                  return (
                    <button
                      key={choice.value}
                      type="button"
                      data-choice=""
                      className={chosen ? `${styles.choice} ${styles.chosen}` : styles.choice}
                      aria-current={chosen ? "true" : undefined}
                      disabled={choice.disabled}
                      onClick={() => onChoose(choice.value)}
                    >
                      <span className={styles.choiceLabel}>{choice.label}</span>
                      {chosen && (
                        <svg className={styles.tick} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                          <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {foot && <p className={styles.foot}>{foot}</p>}
    </div>
  );
}
