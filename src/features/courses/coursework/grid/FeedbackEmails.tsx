"use client";

import { useState } from "react";
import AdminsOnly from "@/components/ui/AdminsOnly";
import { useHydrated } from "@/hooks/useHydrated";
import FeedbackToSend from "@/features/courses/feedback/FeedbackToSend";
import type { GridFeedback } from "@/lib/courses/coursework/gridLoad";
import styles from "./grid.module.css";

/**
 * THE FEEDBACK EMAILS, beside the head of an intake's grid: how many people
 * have feedback they have not been emailed about. For an admin, "Send
 * feedback emails to N people" opens today's list of what is owed, with its
 * test to yourself first and its own count on the send (`FeedbackToSend`),
 * so nothing is emailed by this press alone. The lead reads the count and
 * that an admin sends these emails.
 *
 * Once opened, the list stays mounted and closing only hides it: after a send
 * it holds the list the send route answered, so closing and opening it again
 * never shows the list from before the send.
 */
export default function FeedbackEmails({ feedback, title }: { feedback: GridFeedback; title: string }) {
  // Before the page is live a press would reach no handler, so the button waits for it.
  const live = useHydrated();
  const [open, setOpen] = useState(false);
  // Opened once: kept mounted from then on, so what a send answered is what is shown again.
  const [opened, setOpened] = useState(false);
  return (
    <section className={open ? `${styles.card} ${styles.feedback} ${styles.feedbackOpen}` : `${styles.card} ${styles.feedback}`} aria-labelledby="grid-feedback-emails">
      <div className={styles.feedbackHead}>
        <h2 id="grid-feedback-emails" className={styles.cardTitle}>
          {title}
        </h2>
        <AdminsOnly />
      </div>
      <p className={styles.line}>{feedback.line}</p>
      {feedback.leadLine && <p className={styles.line}>{feedback.leadLine}</p>}
      {feedback.send && (
        <>
          <button type="button" className={styles.secondaryButton} aria-expanded={open} aria-controls="grid-feedback-send" disabled={!live} onClick={() => {
              setOpened(true);
              setOpen((was) => !was);
            }}
          >
            {feedback.send.label}
          </button>
          <div id="grid-feedback-send" hidden={!open}>
            {(open || opened) && <FeedbackToSend model={feedback.send.model} runId={feedback.send.runId} />}
          </div>
        </>
      )}
    </section>
  );
}
