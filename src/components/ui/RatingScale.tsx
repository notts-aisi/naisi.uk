"use client";

import { useEffect, useRef } from "react";
import styles from "./RatingScale.module.css";

/** The scale's ten numbers, 1 to 10. */
export const RATING_SCALE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** The number a key gives: "1" to "9" are themselves, "0" is 10; anything else none. */
export function ratingForKey(key: string): number | null {
  if (key === "0") return 10;
  return /^[1-9]$/.test(key) ? Number(key) : null;
}

/** The kinds of input nobody types in. */
const NOT_TYPED_IN = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

/** Whether a key press lands in somewhere a person types: a box, a menu, anything editable. The scale leaves those alone. */
export function typingIn(target: EventTarget | null): boolean {
  const element = target as { tagName?: unknown; type?: unknown; isContentEditable?: unknown; closest?: (selector: string) => unknown } | null;
  if (!element || typeof element.tagName !== "string") return false;
  if (element.isContentEditable === true) return true;
  const tag = element.tagName.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  // A tick box, a choice or a button is not a box: the keys still rate.
  if (tag === "INPUT") return !NOT_TYPED_IN.has(typeof element.type === "string" ? element.type.toLowerCase() : "text");
  return typeof element.closest === "function" && element.closest('[contenteditable="true"], [role="textbox"]') !== null;
}

type Props = {
  /** The number pressed now, or null for none. */
  value: number | null;
  /** A number pressed (by a button or a key). Pressing the one already pressed hands it again: the caller decides what that means. */
  onChange: (rating: number) => void;
  /** What the ten buttons rate, for a screen reader ("Rating for the written answer"). */
  label: string;
  /** `lg` for a panel beside the work, `sm` for a card in a list. Either is at least 44px on a phone. */
  size?: "lg" | "sm";
  disabled?: boolean;
  /**
   * Take the keys 1 to 0 (0 is 10) anywhere on the page while the focus is
   * not in a box. Off by default: only the one scale a page acts on takes them.
   */
  keys?: boolean;
  /** The id of a line that says what the scale means ("1 is weak, 10 is exceptional"), read with the group. */
  describedBy?: string;
};

/**
 * TEN REAL BUTTONS FROM 1 TO 10, for rating somebody's work for the team.
 * The pressed one carries `aria-pressed` and is drawn raised, outlined and in
 * full-strength text, so colour is never the only sign of it. With `keys`,
 * the number keys press a button while the focus is not in a box, never
 * with Ctrl, Cmd or Alt held. Every button is at least 44px on a phone, and
 * the ten wrap onto two lines rather than push the page sideways.
 */
export default function RatingScale({ value, onChange, label, size = "lg", disabled = false, keys = false, describedBy }: Props) {
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!keys || disabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typingIn(event.target)) return;
      const rating = ratingForKey(event.key);
      if (rating === null) return;
      event.preventDefault();
      change.current(rating);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keys, disabled]);

  return (
    <div role="group" aria-label={label} aria-describedby={describedBy} className={`${styles.scale} ${size === "sm" ? styles.sm : styles.lg}`}>
      {RATING_SCALE_NUMBERS.map((n) => {
        const pressed = value === n;
        return (
          <button
            key={n}
            type="button"
            className={`${styles.number} ${pressed ? styles.pressed : ""}`}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}
