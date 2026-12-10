"use client";

import { useCallback, useEffect, useState } from "react";
import { NOTICE_USE_NOTE, STAGE_EMAIL_LIMITS, fillInNote, heldWords, type StageGroup } from "@/lib/applications/intakes/stageEmail/model";
import TestToChoice from "@/features/applications/kit/TestToChoice";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import type { StageView } from "@/lib/applications/intakes/stageEmail/view";
import type { ReviewPaths } from "./IntakeReviewScreen";
import { StageEmailError, loadStageView, mayHavePartlyGone, sendStageEmail, testStageEmail } from "./stageEmailClient";
import styles from "./intakeReview.module.css";
import own from "./stageEmail.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * "Email by stage", the fourth view of an intake's Review tab, for its
 * deciders: write one message to everybody in one of five groups, test it on
 * yourself and send it.
 *
 * Send is locked until a test has gone to the decider's own address with the
 * subject and message exactly as they are now: edit a word and it locks again,
 * and so does changing the group, because a test shows the first person of the
 * group it was sent for. The server checks all of it again (the test's
 * fingerprint, who may, who is in the group at that moment, the caps), so
 * nothing here is the gate.
 *
 * The list below is what has been sent from this tab, with the sender's name,
 * the words, and how many it reached. An email that missed some people has a
 * button that sends only to those.
 */

/** What the empty fields show as examples: placeholders, never text a decider would send by mistake. */
const SUBJECT_EXAMPLE = "A note about your application";
const MESSAGE_EXAMPLE = "Hi {first name},\n\n…\n\nYour application: {link to their application}";

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export default function StageEmails({ paths, initial = null }: { paths: ReviewPaths; initial?: StageView | null }) {
  const [view, setView] = useState<StageView | null>(initial);
  const [group, setGroup] = useState<StageGroup>("started");
  // Where a test goes: "me" until the person chooses the shared inbox.
  const [testTo, setTestTo] = useState<TestTo>("me");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [tested, setTested] = useState<{ group: StageGroup; subject: string; body: string; recordId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setView(await loadStageView(paths.api));
    } catch (err) {
      setError(err instanceof StageEmailError ? err.message : "That did not load.");
    }
  }, [paths.api]);

  useEffect(() => {
    if (initial) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh, initial]);

  useEffect(() => {
    // The counts on the button can be minutes old: they are read again when the tab comes back into view.
    const again = () => void refresh();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [refresh]);

  if (!view) {
    return (
      <section className={styles.card} aria-label="Email people at a stage">
        <h2 className={styles.cardTitle}>Email people at a stage</h2>
        {error ? <p className={styles.error} role="alert">{error}</p> : <p className={styles.note}>Loading…</p>}
      </section>
    );
  }

  const count = view.groups.find((each) => each.id === group)?.count ?? 0;
  const unlocked =
    tested !== null && tested.group === group && tested.subject === subject.trim() && tested.body === message.trim() && count > 0;
  const hasWords = subject.trim() !== "" && message.trim() !== "";

  async function act(run: () => Promise<string | void>, what: "test" | "send" = "send") {
    setBusy(true);
    setError(null);
    setSaid(null);
    setWorking(what === "send" ? "Sending… this can take a few minutes. Keep this page open." : "Sending your test…");
    try {
      const told = await run();
      if (told) setSaid(told);
    } catch (err) {
      // A request that got no answer, or a server error, may have gone part of the way: never "That did not work".
      setError(
        mayHavePartlyGone(err)
          ? "This may have partly gone. The list below shows what was sent."
          : err instanceof StageEmailError
            ? err.message
            : "That did not work. Try again in a moment.",
      );
    } finally {
      // Whatever happened, the list is read again: it is the truth about what went.
      await refresh();
      setWorking(null);
      setBusy(false);
    }
  }

  const receiptWords = (done: { sent: number; held: number; failed: number; skipped: number; planned: number; left: number }) => {
    if (done.planned === 0) return "Nobody was left to send it to.";
    const parts = [`Sent to ${people(done.sent)}.`];
    if (done.left > 0) parts.push(`${done.left} ${done.left === 1 ? "is" : "are"} left: press “Send to the ${done.left} it missed”.`);
    if (done.held > 0) parts.push(`${heldWords(done.held)}`);
    if (done.failed > 0) parts.push(`${done.failed} did not go. “Send to the ${done.failed} it missed” below tries them again.`);
    if (done.skipped > 0) parts.push(`${done.skipped} ${done.skipped === 1 ? "was" : "were"} already being sent by another press.`);
    return parts.join(" ");
  };

  return (
    <div className={styles.columns}>
      <section className={`${styles.card} ${styles.colNarrow}`} aria-label="Email people at a stage">
        <h2 className={styles.cardTitle}>Email people at a stage</h2>
        <div role="radiogroup" aria-label="Who to email">
          {view.groups.map((each) => (
            <div key={each.id}>
              <label className={`${styles.radio} ${own.groupRow}`}>
                <input type="radio" name="stage-group" checked={group === each.id} onChange={() => setGroup(each.id)} />
                <span className={own.groupLabel}>{each.label}</span>
                <span className={own.count}>{each.count}</span>
              </label>
              {each.note ? <p className={own.holdNote}>{each.note}</p> : null}
            </div>
          ))}
        </div>
      </section>

      <section className={`${styles.card} ${styles.colWide}`} aria-label="The email" aria-busy={busy}>
        <label className={styles.field}>
          Subject
          <input className={styles.input} value={subject} placeholder={SUBJECT_EXAMPLE} maxLength={STAGE_EMAIL_LIMITS.subject} onChange={(event) => setSubject(event.target.value)} />
        </label>
        <label className={styles.field}>
          Message
          <textarea className={styles.textarea} rows={6} value={message} placeholder={MESSAGE_EXAMPLE} maxLength={STAGE_EMAIL_LIMITS.body} onChange={(event) => setMessage(event.target.value)} />
        </label>
        <span className={styles.note}>{fillInNote(view.replyTo)}</span>
        <TestToChoice id="stage-test-to" value={testTo} onChange={setTestTo} sharedInbox={view.sharedInbox} disabled={busy} />
        <div className={own.send}>
          <HydratedButton
            type="button"
            className={styles.view}
            disabled={busy || !hasWords || count === 0}
            onClick={() =>
              act(async () => {
                const done = await testStageEmail(paths.api, { group, subject, body: message, draftId, to: testTo });
                setDraftId(done.recordId);
                setTested({ group, subject: subject.trim(), body: message.trim(), recordId: done.recordId });
                return `The test went to ${done.sentTo}.`;
              }, "test")
            }
          >
            Send me a test
          </HydratedButton>
          <HydratedButton
            type="button"
            className={`${styles.view} ${unlocked ? styles.viewOn : ""}`}
            disabled={busy || !unlocked}
            aria-describedby={unlocked ? undefined : "stage-unlock"}
            onClick={() =>
              act(async () => {
                if (!tested) return;
                const done = await sendStageEmail(paths.api, { recordId: tested.recordId, group, subject, body: message });
                // Sent: the next email is written and tested afresh, so a press cannot send this one again by accident.
                setTested(null);
                setDraftId(null);
                return receiptWords(done);
              })
            }
          >
            {busy && working && working.startsWith("Sending…") ? "Sending…" : `Send to ${people(count)}`}
          </HydratedButton>
          {!unlocked ? <span id="stage-unlock" className={own.unlock}>Unlocks after the test.</span> : null}
        </div>
        <span className={styles.note}>
          Sent as an important notice, so it reaches people whatever their settings say. {NOTICE_USE_NOTE} You can send a group three emails an hour, and each group can have ten a day. One email goes to at most {STAGE_EMAIL_LIMITS.maxRecipients} people.
        </span>
        {working ? <p className={styles.note} role="status">{working}</p> : null}
        {said ? <p className={styles.said} role="status">{said}</p> : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </section>

      <section className={`${styles.card} ${styles.colWide}`} aria-label="Sent from this tab" style={{ flexBasis: "100%" }}>
        <h2 className={styles.cardTitle}>Sent from this tab · {view.sent.length}</h2>
        {view.sent.length === 0 ? <p className={styles.note}>Nothing has been sent from here yet.</p> : null}
        <div className={own.sentList}>
          {view.sent.map((row) => (
            <div key={row.id} className={own.sentRow}>
              <div className={own.sentTop}>
                <span className={own.sentSubject}>{row.subject}</span>
                <span className={styles.pill}>{row.groupLabel}</span>
              </div>
              <span className={styles.note}>
                Sent by {row.sentBy}, {row.sentOn}. Reached {people(row.reached)}
                {row.held > 0 ? `, ${row.held} could not be emailed (their address is not accepting email, or this copy of the site only emails its own testers)` : ""}
                {row.missed > 0 ? `, ${row.missed} missed` : ""}.
              </span>
              <details>
                <summary>The words</summary>
                <pre className={own.words}>{row.body}</pre>
              </details>
              {row.missed > 0 && row.group ? (
                <div className={styles.buttons}>
                  <HydratedButton
                    type="button"
                    className={styles.view}
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const done = await sendStageEmail(paths.api, { recordId: row.id, group: row.group as StageGroup, subject: row.subject, body: row.body, only: "missed" });
                        return receiptWords(done);
                      })
                    }
                  >
                    Send to the {row.missed} it missed
                  </HydratedButton>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
