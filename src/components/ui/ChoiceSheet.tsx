"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { maxWidth, type BreakpointKey } from "@/theme/breakpoints";
import { Input } from "./Input";
import Modal from "./Modal";
import styles from "./ChoiceSheet.module.css";
import { scrollMovesAnchor } from "./scrollMovesAnchor";

export const CLOSE_WORDS = "Close";

/** One answer. */
export type Choice<T extends string = string> = {
  value: T;
  label: string;
  disabled?: boolean;
  /** A line under the label ("Counts as coming, but not as in person."): the answer is then a whole row, its words to the left. */
  detail?: string;
};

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
  /**
   * Quiet lines under the box, read with it by a screen reader: the line
   * asking for words fit to be read by the person (`MayReadLine`) and who
   * reads the note, where staff write about a person.
   */
  after?: ReactNode;
};

/** One quiet press at the foot, beside the answers: "Clear this line". It closes the sheet as an answer does. */
export type ChoiceAction = { label: string; onPress: () => void };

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
  /** A quiet press under the answers, or none. */
  action?: ChoiceAction;
  /** A line under the title, in the sheet and at the top of the laptop menu ("Group K, 5pm to 7pm. Pick what suits you."). */
  lead?: string;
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

/** What can take focus inside the menu, in order: the note box, each answer that can be chosen, then the quiet press at the foot. */
export const MENU_TABBABLE = "input, button[data-choice]:not(:disabled), button[data-action]";
/** The answers that can be chosen. */
export const MENU_ANSWERS = "button[data-choice]:not(:disabled)";

/** As much of an element as the keys need: somewhere focus can go. */
export type Focusable = { focus(): void };
/** As much of the menu as the keys need. */
export type MenuLike = { querySelectorAll(selector: string): ArrayLike<unknown>; contains(node: unknown): boolean };
/** As much of a key press as the keys need. */
export type MenuKeyPress = { key: string; shiftKey: boolean; preventDefault(): void; stopPropagation(): void };

/**
 * THE KEYS, as `Dropdown`'s are: Up and Down move between the answers (Down
 * from the note box goes to the first), round from the last to the first;
 * Home and End go to the first and the last answer; Enter and Space press
 * the answer that has focus, which is a button. On the laptop menu also:
 * Escape closes it, and Tab past the last answer or Shift+Tab before the
 * note box (or the first answer) closes it, each handing focus back to the
 * control that opened it (`leave`) rather than on to the end of the page.
 * In the sheet, Escape and Tab are Modal's.
 *
 * `active` is what has focus now (`document.activeElement`). Returns true
 * when the key was the menu's, having stopped the browser doing its own.
 */
export function menuKey(press: MenuKeyPress, menu: MenuLike, active: unknown, leave: () => void, inSheet = false): boolean {
  if (!inSheet && press.key === "Escape") {
    press.preventDefault();
    press.stopPropagation();
    leave();
    return true;
  }
  if (!inSheet && press.key === "Tab") {
    const stops = Array.from(menu.querySelectorAll(MENU_TABBABLE)) as Focusable[];
    const at = stops.indexOf(active as Focusable);
    const offTheEnd = stops.length === 0 || at < 0 || (press.shiftKey ? at === 0 : at === stops.length - 1);
    if (!offTheEnd) return false;
    press.preventDefault();
    leave();
    return true;
  }
  const answers = Array.from(menu.querySelectorAll(MENU_ANSWERS)) as Focusable[];
  if (answers.length === 0) return false;
  const at = answers.indexOf(active as Focusable);
  let next: number | null = null;
  if (press.key === "ArrowDown") next = at < 0 ? 0 : (at + 1) % answers.length;
  else if (press.key === "ArrowUp" && at >= 0) next = (at - 1 + answers.length) % answers.length;
  else if (press.key === "Home" && at >= 0) next = 0;
  else if (press.key === "End" && at >= 0) next = answers.length - 1;
  if (next === null) return false;
  press.preventDefault();
  answers.at(next)?.focus();
  return true;
}

/**
 * Whether focus or a press going to `next` leaves the laptop menu: somewhere
 * on the page that is neither the menu nor the control that opened it. A
 * press on the control is the control's own (it closes the menu once); and
 * focus going nowhere (the window losing focus) does not close it.
 */
export function leavesMenu(next: unknown, menu: MenuLike | null, anchor: MenuLike | null): boolean {
  if (next === null || next === undefined || typeof next !== "object") return false;
  return !menu?.contains(next) && !anchor?.contains(next);
}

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
 * close it; Tab runs top to bottom. On a laptop the menu takes focus (the
 * text box when there is one, else the answer already chosen), and its keys
 * are `menuKey`'s: Up, Down, Home and End move between answers, Enter and
 * Space choose, Escape closes, and Tab off either end closes, each handing
 * focus back to the control. A press outside, a scroll or a resize close it
 * where focus already is. Back does not close the laptop menu, as it does
 * not close `Dropdown`'s.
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
  action,
  lead,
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

  // A press outside, a scroll that moves the control the menu hangs from (the
  // page, or a box holding the control) or a resize closes the laptop menu. A
  // scroll inside the menu, or in a box beside the control, does not.
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (target: EventTarget | null) => leavesMenu(target, menuRef.current, anchorRef.current);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target)) onClose();
    };
    const onScroll = (event: Event) => {
      if (scrollMovesAnchor(event.target, anchorRef.current)) onClose();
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
  const shared = { id, title, groups, value, note, written, onWrite: setWritten, foot, lead };

  return (
    <>
      <Modal open={open && isSheet} onClose={onClose} ariaLabel={title} width="sm" sheet>
        {(dismiss) => (
          <ChoiceBody
            {...shared}
            inSheet
            // The quiet press closes the sheet as an answer does.
            action={
              action
                ? {
                    label: action.label,
                    onPress: () => {
                      action.onPress();
                      dismiss();
                      anchorRef.current?.focus();
                    },
                  }
                : undefined
            }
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
            onKeyDown={(event) => menuKey(event, event.currentTarget, document.activeElement, closeMenu)}
            onBlur={(event) => {
              // Focus leaving for the page closes it (focus stays where it
              // went). Focus going back to its own control does not: that
              // press is the control's, which closes it once.
              if (leavesMenu(event.relatedTarget, event.currentTarget, anchorRef.current)) onClose();
            }}
          >
            <ChoiceBody
              {...shared}
              inSheet={false}
              action={
                action
                  ? {
                      label: action.label,
                      onPress: () => {
                        action.onPress();
                        closeMenu();
                      },
                    }
                  : undefined
              }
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
  action?: ChoiceAction;
  lead?: string;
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
  action,
  lead,
  onClose,
  onChoose,
}: BodyProps<T>) {
  const describedBy = [note?.hint ? `${id}-note-hint` : null, note?.after ? `${id}-note-after` : null].filter(Boolean).join(" ");
  return (
    <div
      className={inSheet ? `${styles.body} ${styles.inSheet}` : styles.body}
      // The sheet's own keys (Up, Down, Home, End); the laptop menu's root
      // handles them, with Escape and Tab, for both its parts.
      onKeyDown={inSheet ? (event) => void menuKey(event, event.currentTarget, document.activeElement, onClose, true) : undefined}
    >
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
      {lead && <p className={styles.lead}>{lead}</p>}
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
            aria-describedby={describedBy || undefined}
          />
          {note.after && (
            <div id={`${id}-note-after`} className={styles.noteAfter}>
              {note.after}
            </div>
          )}
        </div>
      )}
      <div className={styles.groups}>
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
                      className={[styles.choice, chosen ? styles.chosen : "", choice.detail ? styles.withDetail : ""].filter(Boolean).join(" ")}
                      aria-current={chosen ? "true" : undefined}
                      disabled={choice.disabled}
                      onClick={() => onChoose(choice.value)}
                    >
                      {choice.detail ? (
                        <span className={styles.choiceWords}>
                          <span className={styles.choiceLabel}>{choice.label}</span>
                          <span className={styles.choiceDetail}>{choice.detail}</span>
                        </span>
                      ) : (
                        <span className={styles.choiceLabel}>{choice.label}</span>
                      )}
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
      {action && (
        <div className={styles.action}>
          <button type="button" data-action="" className={styles.actionButton} onClick={action.onPress}>
            {action.label}
          </button>
        </div>
      )}
      {foot && <p className={styles.foot}>{foot}</p>}
    </div>
  );
}
