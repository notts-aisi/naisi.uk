"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReadyRow, ReadyView } from "@/lib/applications/intakes/decide/read";
import { DECIDE_LIMITS, TEST_FIRST_RULE } from "@/lib/applications/intakes/decide/model";
import { secondPlaceTemplate } from "@/lib/applications/intakes/decide/words";
import { own } from "@/lib/applications/keys";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import { DecideError, loadPreview, loadReady, saveDecision, sendAll, sendOne, sendTest } from "./decideClient";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";

/**
 * Ready to send, On hold and Interviews, for an intake's deciders alone.
 *
 *  - READY TO SEND lists each decided, unsent application with its outcome,
 *    who decided it and "Preview email" (the email exactly as that person
 *    would get it). "Each kind of email needs one test to yourself per
 *    intake", and "Send n now" sends every listed application whose kind is
 *    tested, and only those. A second place is an admin's own press, with a
 *    message the admin edits first.
 *  - ON HOLD lists what has been parked, with its reason and look-again day.
 *    Nothing is emailed from here.
 *  - INTERVIEWS lists everybody a Let’s talk was sent to: Invited, a Met tick
 *    and notes, and a link to decide what happens next.
 *
 * Everything drawn was chosen on the server for the caller.
 */

export default function ReadyToSendScreen({ paths, initial }: { paths: { api: string; page: string }; initial: ReadyView }) {
  const [view, setView] = useState<ReadyView>(initial);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ uid: string; subject: string; first: string; paragraphs: string[]; button: string | null } | null>(null);
  const [second, setSecond] = useState<{ uid: string; message: string } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(initial.interviews.map((row) => [row.uid, row.notes])));

  async function act(run: () => Promise<string | void>) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const told = await run();
      setView(await loadReady(paths.api));
      if (told) setSaid(told);
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function showPreview(row: ReadyRow) {
    setError(null);
    try {
      const drawn = await loadPreview(paths.api, row.uid);
      setPreview({ uid: row.uid, subject: drawn.subject, first: drawn.first, paragraphs: drawn.paragraphs, button: drawn.button?.label ?? null });
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That could not be shown.");
    }
  }

  const untested = view.tests.filter((test) => test.state !== "fresh" && test.waiting > 0);
  const others = view.tests.filter((test) => test.state !== "fresh" && test.waiting === 0);
  const decideHref = (uid: string) => `${paths.page.replace(/\/ready$/, "/review")}/applications/${encodeURIComponent(uid)}`;

  return (
    <ApplicationsRoot className={review.page}>
      <div className={styles.sections}>
        <section className={`${review.card} ${styles.wide}`} aria-label="Ready to send">
          <h2 className={review.cardTitle}>Ready to send · {view.ready.length}</h2>
          {view.ready.length === 0 ? <p className={review.note}>Nothing is waiting. Decide an application and it waits here until you send it.</p> : null}
          <div className={styles.stack}>
            {view.ready.map((row) => (
              <div key={row.uid} className={styles.row}>
                <span className={styles.rowName}>{row.name}</span>
                <span className={`${review.pill} ${row.outcome === "accept" ? review.pillAccent : ""}`}>{row.outcomeLabel}</span>
                <span className={styles.rowSub}>
                  Decided by {row.decidedBy}
                  {row.decidedOn ? `, ${row.decidedOn}` : ""}
                </span>
                {row.kind ? (
                  <button type="button" className={styles.outcome} onClick={() => void showPreview(row)}>
                    Preview email
                  </button>
                ) : (
                  <span className={styles.rowSub}>No email</span>
                )}
                <Link href={decideHref(row.uid)}>Open</Link>
                {row.secondPlace ? (
                  view.role === "admin" ? (
                    <button
                      type="button"
                      className={styles.outcome}
                      onClick={() => setSecond({ uid: row.uid, message: secondPlaceTemplate({ firstName: row.firstName, course: view.course, term: view.term }) })}
                    >
                      Write the second-place message
                    </button>
                  ) : (
                    <span className={styles.rowSub}>A second place this term: an admin sends this one.</span>
                  )
                ) : (
                  <button type="button" className={styles.outcome} disabled={busy || !row.tested} onClick={() => void act(async () => { const done = await sendOne(paths.api, row.uid); return done.emailed ? "Sent, and emailed." : "Sent."; })}>
                    Send
                  </button>
                )}
              </div>
            ))}
          </div>

          {preview ? (
            <div className={styles.previewBox} aria-label="Email preview">
              <strong>{preview.subject}</strong>
              <span>{preview.first}</span>
              {preview.paragraphs.map((text, at) => (
                <span key={at}>{text}</span>
              ))}
              {preview.button ? <span className={review.pill}>{preview.button}</span> : null}
              <button type="button" className={styles.outcome} onClick={() => setPreview(null)}>
                Close preview
              </button>
            </div>
          ) : null}

          {second ? (
            <div className={styles.stack}>
              <label className={review.field}>
                Your message to them
                <textarea className={review.textarea} rows={6} value={second.message} maxLength={DECIDE_LIMITS.message} onChange={(event) => setSecond({ ...second, message: event.target.value })} />
              </label>
              <span className={review.note}>This is a second place, so it goes with your own message, which is emailed when you press the button.</span>
              <button
                type="button"
                className={styles.confirm}
                disabled={busy || !second.message.trim()}
                onClick={() => void act(async () => { await sendOne(paths.api, second.uid, second.message); setSecond(null); return "Sent, and your message was emailed."; })}
              >
                Send the second place and my message
              </button>
            </div>
          ) : null}

          <div className={review.buttons} style={{ alignItems: "center" }}>
            <span className={review.note} style={{ flex: 1 }}>
              {TEST_FIRST_RULE}{" "}
              {view.tests.filter((test) => test.state === "fresh").length > 0
                ? `Tested: ${view.tests.filter((test) => test.state === "fresh").map((test) => test.label).join(", ")}.`
                : "None is tested yet."}
            </span>
            {untested.map((test) => (
              <button key={test.kind} type="button" className={styles.outcome} disabled={busy} onClick={() => void act(async () => { const done = await sendTest(paths.api, test.kind); return `The ${test.label} test went to ${done.sentTo}.`; })}>
                Send me the {test.label} test
              </button>
            ))}
            <button
              type="button"
              className={styles.confirm}
              style={{ paddingInline: 18 }}
              disabled={busy || view.sendable === 0}
              onClick={() => void act(async () => { const done = await sendAll(paths.api); return `${done.sent} sent, ${done.emailed} emailed${done.untested ? `, ${done.untested} left because their email is not tested` : ""}.`; })}
            >
              Send {view.sendable} now
            </button>
          </div>
          {others.length > 0 ? (
            <details>
              <summary>Other emails to test</summary>
              <div className={review.buttons}>
                {others.map((test) => (
                  <button key={test.kind} type="button" className={styles.outcome} disabled={busy} onClick={() => void act(async () => { const done = await sendTest(paths.api, test.kind); return `The ${test.label} test went to ${done.sentTo}.`; })}>
                    Send me the {test.label} test
                  </button>
                ))}
              </div>
            </details>
          ) : null}
          <span className={review.note}>Sending changes each application’s page straight away and logs who sent it.</span>
          {error ? <p className={review.error} role="alert">{error}</p> : null}
          {said ? <p className={review.said} role="status">{said}</p> : null}
        </section>

        <section className={review.card} aria-label="On hold">
          <h2 className={review.cardTitle}>On hold · {view.onHold.length}</h2>
          <p className={review.note}>Parked until you decide. No emails, ever, from here.</p>
          <div className={styles.stack}>
            {view.onHold.map((row) => (
              <div key={row.uid} className={styles.row} style={{ flexDirection: "column", alignItems: "stretch" }}>
                <strong>{row.name}</strong>
                <span className={styles.rowSub}>{row.reason}</span>
                {row.lookAgainOn ? <span className={`${styles.rowSub} ${styles.mono}`}>Look again {row.lookAgainOn}</span> : null}
                <Link href={decideHref(row.uid)}>Open</Link>
              </div>
            ))}
          </div>
        </section>

        <section className={`${review.card} ${styles.wide}`} aria-label="Interviews">
          <h2 className={review.cardTitle}>Interviews · {view.interviews.length}</h2>
          <p className={review.note}>After a Let’s talk goes out, the application shows Invited until you tick Met. Then add notes and choose the outcome.</p>
          <div className={styles.stack}>
            {view.interviews.map((row) => (
              <div key={row.uid} className={styles.row}>
                <strong className={styles.rowName}>{row.name}</strong>
                <span className={`${styles.rowSub} ${styles.mono}`}>Invited {row.invitedOn ?? ""}</span>
                <label className={review.radio}>
                  <input
                    type="checkbox"
                    checked={row.metOn !== null}
                    disabled={busy || row.metOn !== null}
                    onChange={() => void act(async () => { await saveDecision(paths.api, row.uid, { kind: "met", notes: own(notes, row.uid) ?? "" }); })}
                  />
                  Met
                </label>
                <input
                  className={review.input}
                  style={{ flex: "1 1 14rem" }}
                  aria-label={`Interview notes for ${row.name}`}
                  placeholder="Interview notes"
                  value={own(notes, row.uid) ?? ""}
                  maxLength={DECIDE_LIMITS.interviewNotes}
                  onChange={(event) => setNotes({ ...notes, [row.uid]: event.target.value })}
                />
                {row.metOn !== null ? (
                  <button type="button" className={styles.outcome} disabled={busy} onClick={() => void act(async () => { await saveDecision(paths.api, row.uid, { kind: "met", notes: own(notes, row.uid) ?? "" }); return "Notes saved."; })}>
                    Save notes
                  </button>
                ) : null}
                <Link href={decideHref(row.uid)}>{row.finalChosen ? "Waiting in Ready to send" : "Decide"}</Link>
              </div>
            ))}
          </div>
        </section>
      </div>
    </ApplicationsRoot>
  );
}

