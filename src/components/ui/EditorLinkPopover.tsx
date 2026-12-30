"use client";

import type { KeyboardEvent } from "react";
import Button from "./Button";
import { Input } from "./Input";
import styles from "./EditorLinkPopover.module.css";

/**
 * THE LINK'S LITTLE BOX, ONCE: opened from the text toolbar's link press
 * over chosen words. The words stay as they are; only their address is set,
 * changed or taken off. It floats under the toolbar, over the words.
 *
 * The caller says whether the words have a link already (`existing`: then
 * "Take the link off" and "Change the link"; otherwise the one press that
 * adds it), checks the address, and hands back `refusal`, one line saying
 * why an address was not set. Enter sets it; Escape closes the box and hands
 * the focus back to the words (`onClose`).
 */
export default function EditorLinkPopover({
  id,
  address,
  onAddress,
  existing,
  refusal,
  newTab,
  words,
  onSet,
  onTakeOff,
  onClose,
}: {
  /** The address field's id. */
  id: string;
  address: string;
  onAddress: (next: string) => void;
  existing: boolean;
  /** Why the address typed was not set, or null. */
  refusal: string | null;
  /** Whether the address opens in a new tab (an https address does; a mail address opens the mail program). */
  newTab: boolean;
  words: { label: string; opensNewTab: string; takeOff: string; change: string; add: string };
  onSet: () => void;
  onTakeOff: () => void;
  onClose: () => void;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };
  const hint = refusal ? null : newTab ? words.opensNewTab : null;
  return (
    <div className={styles.pop} role="dialog" aria-label={words.label} onKeyDown={onKeyDown}>
      <div className={styles.field}>
        <label htmlFor={id} className={styles.label}>
          {words.label}
        </label>
        <Input
          id={id}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          // The box opens on a press that means "type the address now".
          autoFocus
          value={address}
          aria-invalid={refusal ? true : undefined}
          aria-describedby={hint ? `${id}-hint ${id}-why` : `${id}-why`}
          onChange={(event) => onAddress(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onSet();
            }
          }}
        />
        {hint && (
          <p id={`${id}-hint`} className={styles.hint}>
            {hint}
          </p>
        )}
        {/* Always drawn, so a screen reader hears why the moment it is put in. */}
        <p id={`${id}-why`} className={styles.refusal} role="status">
          {refusal}
        </p>
      </div>
      <div className={styles.presses}>
        {existing ? (
          <Button type="button" variant="ghost" size="sm" className={styles.press} onClick={onTakeOff}>
            {words.takeOff}
          </Button>
        ) : (
          <span />
        )}
        <Button type="button" variant="primary" size="sm" className={styles.press} onClick={onSet}>
          {existing ? words.change : words.add}
        </Button>
      </div>
    </div>
  );
}
