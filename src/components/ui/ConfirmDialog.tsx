"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { emailsFact, withEmails } from "@/lib/words/emails";
import { maxWidth } from "@/theme/breakpoints";
import Button from "./Button";
import { Textarea } from "./Input";
import Modal from "./Modal";
import styles from "./ConfirmDialog.module.css";

/**
 * The quiet button's words when the caller gives none. Name what it keeps
 * instead whenever you can ("Keep them in the group", "Keep writing"): both
 * buttons should say what they do.
 */
export const CANCEL_WORDS = "Cancel";
export const EMAILS_LABEL = "Emails";

/** One line of what a press does: "Changes", "Stays". */
export type ConfirmFact = { label: string; value: ReactNode };

/**
 * Who the press emails. The count is the one the button and the "Emails"
 * line both say, and it must be the number the server will email, taken from
 * the route that sends (its preview), never a tally of what the browser holds.
 */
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
  /**
   * What the main button does, without the email words: "Archive the group".
   * Null when there is nothing to offer (the dialog could not find out what a
   * press would do): only the quiet button is drawn.
   */
  confirmLabel: string | null;
  /** The other button. `CANCEL_WORDS` unless the caller names what it keeps. */
  cancelLabel?: string;
  /** A press that can't be taken back: the main button is the outlined danger one. */
  danger?: boolean;
  /** An optional box for a reason, handed to `onConfirm`. */
  reason?: ConfirmReason;
  /**
   * False while the dialog waits for something the question needs (a count
   * from the server): the main button waits, the quiet one does not.
   */
  ready?: boolean;
  /**
   * The press, handed the reason as written (trimmed) and `close`, the
   * history-aware close. By default the dialog closes first and then calls
   * this, the way a browser's confirm box answered. With
   * `closeOnConfirm={false}` it stays open: keep it open with `busy` while the
   * work is on its way, show `problem` if it failed (the main button can then
   * be pressed again), and call `close()` once it has landed, so focus goes
   * back to whatever opened the dialog.
   */
  onConfirm: (reason: string, close: () => void) => void;
  closeOnConfirm?: boolean;
  /**
   * The work is on its way: both buttons wait, the main one says so, and
   * Escape, the dimmed page and Back do not close the dialog under it.
   */
  busy?: boolean;
  /** What the main button reads while `busy`: "Archiving…". */
  busyLabel?: string;
  /** What went wrong, said in the dialog. */
  problem?: string | null;
};

/** Below this width the buttons stack, the one that acts on top. */
const STACKED = maxWidth("sm");
const subscribeStacked = (onChange: () => void) => {
  const mq = window.matchMedia(STACKED);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
const stackedSnapshot = () => window.matchMedia(STACKED).matches;
const stackedServerSnapshot = () => false;

/**
 * ASKING BEFORE ACTING, ONE WAY: the site's confirm, in place of the
 * browser's grey box and of confirms built by hand.
 *
 * Anything far-reaching asks once. The title is a question; the facts say
 * what changes, what stays and who is emailed; the main button says what it
 * does, and the quiet one says what it keeps when the caller names it. On a
 * laptop it is a dialog, the quiet button first and the one that acts at the
 * right; on a phone a sheet from the bottom, the one that acts on top under
 * the thumb. Either way the buttons come in the order they are drawn, so Tab
 * runs left to right on a laptop and top to bottom on a phone.
 *
 * Built on `Modal`, so it inherits what that already holds: Tab and Shift+Tab
 * stay inside it, and focus goes back to whatever opened it when it closes.
 * Escape, a press on the dimmed page and the phone's back gesture all close
 * it, as the quiet button does, without acting, except while `busy`. When it
 * opens, focus goes to the reason box if there is one, else to the quiet
 * button, so a stray Enter keeps things as they are.
 *
 * The main button stops answering the moment it is pressed, before anything
 * else happens, so a second press cannot act twice; it answers again only
 * when the dialog is opened afresh, or when a caller that kept it open has
 * finished being `busy` (a failure the caller is showing in `problem`).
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
  ready = true,
  onConfirm,
  closeOnConfirm = true,
  busy = false,
  busyLabel,
  problem,
}: Props) {
  const id = useId();
  const stacked = useSyncExternalStore(subscribeStacked, stackedSnapshot, stackedServerSnapshot);
  const panelRef = useRef<HTMLElement>(null);
  // The press latch: a ref so a second press in the same moment sees it, and
  // state so the button is drawn waiting at once.
  const latch = useRef(false);
  const [pressed, setPressed] = useState(false);
  const [written, setWritten] = useState("");
  // A fresh question each time it opens: the reason box empty and the main
  // button live again. The render-phase reset (as Dropdown does for its
  // cursor) rather than an effect, so nothing flashes the old state.
  const [askedOpen, setAskedOpen] = useState(open);
  if (open !== askedOpen) {
    setAskedOpen(open);
    if (open) {
      setWritten("");
      setPressed(false);
    }
  }
  // A caller that kept the dialog open takes over with `busy`; once it is no
  // longer busy (the work failed, and says so), the main button answers again.
  const [wasBusy, setWasBusy] = useState(busy);
  if (busy !== wasBusy) {
    setWasBusy(busy);
    if (!busy) setPressed(false);
  }
  useEffect(() => {
    if (open && !busy) latch.current = false;
  }, [open, busy]);

  // While `busy`, Escape, the dimmed page and Back do not close the dialog.
  // The caller's own `close()` always does: it marks itself as the closer, so
  // a close that lands before the page has caught up with `busy` going false
  // still goes through.
  const busyNow = useRef(busy);
  const closing = useRef(false);
  useEffect(() => {
    busyNow.current = busy;
  }, [busy]);
  useEffect(() => {
    if (open) closing.current = false;
  }, [open]);
  const closeUnlessBusy = useCallback(() => {
    if (busyNow.current && !closing.current) return;
    closing.current = false;
    onClose();
  }, [onClose]);

  // First focus: the reason box, else the quiet button. Modal (a child, so
  // its effect has already run) has remembered what opened the dialog.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    panel.querySelector<HTMLElement>("textarea, [data-quiet]")?.focus();
  }, [open]);

  const rows: ConfirmFact[] = [
    ...(facts ?? []),
    ...(emails
      ? [{ label: EMAILS_LABEL, value: emailsFact(emails.count, emails.names ?? (emails.name ? [emails.name] : undefined)) }]
      : []),
  ];
  const label = confirmLabel === null ? null : emails ? withEmails(confirmLabel, emails.count, emails.name) : confirmLabel;
  const missingReason = reason?.required === true && written.trim() === "";

  return (
    <Modal open={open} onClose={closeUnlessBusy} ariaLabel={title} width="sm" sheet>
      {(dismiss) => {
        let closed = false;
        const close = () => {
          if (closed) return;
          closed = true;
          closing.current = true;
          dismiss();
        };
        const quiet = (
          <Button key="quiet" type="button" variant="secondary" className={styles.button} onClick={dismiss} disabled={busy} data-quiet="">
            {cancelLabel}
          </Button>
        );
        const main =
          label === null ? null : (
            <Button
              key="main"
              type="button"
              variant={danger ? "danger" : "primary"}
              className={styles.button}
              disabled={busy || pressed || !ready || missingReason}
              onClick={() => {
                if (latch.current) return;
                latch.current = true;
                setPressed(true);
                const said = written.trim();
                if (closeOnConfirm) close();
                onConfirm(said, close);
              }}
            >
              {busy && busyLabel ? busyLabel : label}
            </Button>
          );
        return (
          <section ref={panelRef} className={styles.dialog} aria-labelledby={`${id}-title`}>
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
            <div className={styles.actions}>{stacked ? [main, quiet] : [quiet, main]}</div>
          </section>
        );
      }}
    </Modal>
  );
}
