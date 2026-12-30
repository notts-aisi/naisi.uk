"use client";

import styles from "./weekEditor.module.css";

/**
 * WORDS TYPED IN PLACE, ONE LINE, NO MARKS: the week's title, a section's
 * title. Drawn where the words stand, in the heading's own type, with the
 * look of words being typed while it has focus (a darker ground) and, with
 * nothing written, the question in `placeholder`.
 *
 * Props, for every step that types a line in place:
 *  - `value`, `onChange(next)`: the words, held by the page's store; nothing
 *    is sent from here.
 *  - `label`: its name to assistive technology ("Section 2’s title").
 *  - `max`: the most it holds, from the limits the server reads with.
 *  - `readOnly`: somebody else holds the week; it reads, and cannot be typed in.
 *  - `placeholder`: what to write, when nothing is.
 *  - `className`: the heading's own class, so it reads as the heading does.
 */
export default function LineSlot({
  value,
  onChange,
  label,
  max,
  readOnly = false,
  placeholder,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  label: string;
  max: number;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
}) {
  return (
    <input
      type="text"
      className={`${styles.lineSlot} ${className ?? ""}`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      maxLength={max}
      readOnly={readOnly}
      placeholder={placeholder}
      spellCheck
      autoComplete="off"
    />
  );
}
