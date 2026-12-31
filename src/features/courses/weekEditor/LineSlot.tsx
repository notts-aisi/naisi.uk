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
 *  - `wraps`: words that may run longer than the line they stand on (a line of
 *    the outcomes, a reflection's question) wrap onto as many lines as they
 *    need, as the participant's page wraps them, instead of being cut in a
 *    one-line box: a box that grows with its words (`field-sizing`, or its
 *    height set to its words' where a browser has no such rule). Still one
 *    line of words: Enter adds no new line, and one pasted is a space.
 */

/** A wrapping slot's height, to its words, where the browser cannot size it to them by itself. */
function fitToWords(box: HTMLTextAreaElement | null): void {
  if (!box?.style || (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content"))) return;
  box.style.height = "auto";
  box.style.height = `${box.scrollHeight}px`;
}
export default function LineSlot({
  value,
  onChange,
  label,
  max,
  readOnly = false,
  placeholder,
  className,
  wraps = false,
}: {
  value: string;
  onChange: (next: string) => void;
  label: string;
  max: number;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
  wraps?: boolean;
}) {
  if (wraps) {
    return (
      <textarea
        // Called again at every draw, so the height follows the words as they change.
        ref={(box) => fitToWords(box)}
        rows={1}
        className={`${styles.lineSlot} ${styles.lineSlotWraps} ${className ?? ""}`}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, " "))}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        aria-label={label}
        maxLength={max}
        readOnly={readOnly}
        placeholder={placeholder}
        spellCheck
        autoComplete="off"
      />
    );
  }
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
