"use client";

import { useId, useState, type ReactNode } from "react";
import { emailsFact, withEmails } from "@/lib/words/emails";
import Button from "./Button";
import { Textarea } from "./Input";
import Modal from "./Modal";
import styles from "./ConfirmDialog.module.css";

export const CANCEL_WORDS = "Cancel";
export const EMAILS_LABEL = "Emails";

/** One line of what a press does: "Changes", "Stays". */
export type ConfirmFact = { label: string; value: ReactNode };

/** Who the press emails. The count is the one the button and the "Emails" line both say. */
export type ConfirmEmails = {
  count: number;
  /** The one person's name, for "and email <name>" when the count is one. */
  name?: string | null;
  /** Everybody's names, for "3 people: <a>, <b> and <c>." Used only when there is one for each. */
  names?: readonly (string | null | undefined)[];
};

/** The optional reason box. */
export type ConfirmReason = {
  label: string;
  hint?: string;
  /** The main button waits until something is written. */
  required?: boolean;
  maxLength?: number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** A question naming the thing: "Archive this group?" */
  title: string;
  /** Optional sentences under the title, for anything the facts don't hold. */
  body?: ReactNode;
  /** What changes and what stays, one fact a line. */
  facts?: readonly ConfirmFact[];
  /**
   * Who is emailed. Given, the dialog adds an "Emails" fact and the main
   * button ends "and email N people" (or "and email <name>"); with a count of
   * nought the fact reads "Nobody is emailed." and the button says only what
   * it does. Leave it out for a press that never emails.
   */
  emails?: ConfirmEmails;
  /** What the main button does, without the email words: "Archive the group". */
  confirmLabel: string;
  /** The other button. "Cancel" unless it can name what it keeps ("Keep the group"). */
  cancelLabel?: string;
  /** A press that can't be taken back: the main button is the outlined danger one. */
  danger?: boolean;
  /** An optional box for a reason, handed to `onConfirm`. */
  reason?: ConfirmReason;
  /**
   * The press. By default the dialog closes first (back through history, so
   * Back is not left holding a stale entry) and then calls this, the way a
   * browser's confirm box answered. With `closeOnConfirm={false}` it stays
   * open and the caller closes it once the work has landed, keeping it open
   * with `busy` and `problem` meanwhile.
   */
  onConfirm: (reason: string) => void;
  closeOnConfirm?: boolean;
  /** The work is on its way: both buttons wait, and the main one says so. */
  busy?: boolean;
  /** What the main button reads while `busy`: "Archiving…". */
  busyLabel?: string;
  /** What went wrong, said in the dialog. */
  problem?: string | null;
};

/**
 * ASKING BEFORE ACTING, ONE WAY: the site's confirm, in place of the
 * browser's grey box and of confirms built by hand.
 *
 * Anything far-reaching asks once. The title is a question; the facts say
 * what changes, what stays and who is emailed; both buttons say what they
 * do. On a laptop it is a dialog; on a phone a sheet from the bottom, the
 * main button on top under the thumb.
 *
 * Built on `Modal`, so it inherits what that already holds: focus moves into
 * the dialog when it opens (to the reason box when there is one, else to the
 * safe button, so a reader on a phone is not handed a keyboard for nothing
 * and a stray Enter keeps things as they are), Tab and Shift+Tab stay inside
 * it, and focus goes
 * back to whatever opened it when it closes. Escape, a press on the dimmed
 * page and the phone's back gesture all close it, as Cancel does, without
 * acting.
 *
 * Render it once for the page and keep it mounted (flip `open`), or mount it
 * only while asking; either works, as for `Modal`.
 */
export default function ConfirmDialog({
  open,
  onClose,
  title,
  body,
  facts,
  emails,
  confirmLabel,
  cancelLabel = CANCEL_WORDS,
  danger = false,
  reason,
  onConfirm,
  closeOnConfirm = true,
  busy = false,
  busyLabel,
  problem,
}: Props) {
  const id = useId();
  const [written, setWritten] = useState("");
  // A fresh reason box each time it asks: the render-phase reset (as Dropdown
  // does for its cursor) rather than an effect, so nothing flashes the old text.
  const [askedOpen, setAskedOpen] = useState(open);
  if (open !== askedOpen) {
    setAskedOpen(open);
    if (open) setWritten("");
  }
  const rows: ConfirmFact[] = [
    ...(facts ?? []),
    ...(emails
      ? [{ label: EMAILS_LABEL, value: emailsFact(emails.count, emails.names ?? (emails.name ? [emails.name] : undefined)) }]
      : []),
  ];
  const label = emails ? withEmails(confirmLabel, emails.count, emails.name) : confirmLabel;
  const missingReason = reason?.required === true && written.trim() === "";

  return (
    <Modal open={open} onClose={onClose} ariaLabel={title} width="sm" sheet>
      {(dismiss) => (
        <section className={styles.dialog} aria-labelledby={`${id}-title`}>
          <span className={styles.grabber} aria-hidden="true" />
          <h2 id={`${id}-title`} className={styles.title}>
            {title}
          </h2>
          {body ? <div className={styles.body}>{body}</div> : null}
          {rows.length > 0 && (
            <dl className={styles.facts}>
              {rows.map((row) => (
                <div key={row.label} className={styles.fact}>
                  <dt className={styles.factLabel}>{row.label}</dt>
                  <dd className={styles.factValue}>{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {reason && (
            <div className={styles.reason}>
              <label htmlFor={`${id}-reason`} className={styles.reasonLabel}>
                {reason.label}
              </label>
              {reason.hint && (
                <p id={`${id}-reason-hint`} className={styles.reasonHint}>
                  {reason.hint}
                </p>
              )}
              <Textarea
                id={`${id}-reason`}
                value={written}
                onChange={(event) => setWritten(event.target.value)}
                maxLength={reason.maxLength}
                rows={3}
                required={reason.required}
                aria-describedby={reason.hint ? `${id}-reason-hint` : undefined}
                disabled={busy}
              />
            </div>
          )}
          {problem ? (
            <p className={styles.problem} role="alert">
              {problem}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button type="button" variant="secondary" className={styles.button} onClick={dismiss} disabled={busy}>
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={danger ? "danger" : "primary"}
              className={styles.button}
              disabled={busy || missingReason}
              onClick={() => {
                const said = written.trim();
                if (closeOnConfirm) dismiss();
                onConfirm(said);
              }}
            >
              {busy && busyLabel ? busyLabel : label}
            </Button>
          </div>
        </section>
      )}
    </Modal>
  );
}
