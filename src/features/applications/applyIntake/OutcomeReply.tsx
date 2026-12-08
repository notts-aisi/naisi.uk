"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/hooks/useHydrated";
import { OUTCOME_LIMITS, type ReplyAnswer } from "@/lib/applications/intakes/apply/outcome";
import * as W from "./outcomeWords";
import styles from "./outcome.module.css";

/**
 * The buttons that answer a place ("I'm coming", "I can't make it") or an
 * invitation ("Accept the invitation", "No thanks"), and what the card says
 * once the person has answered.
 *
 * A press posts one answer to the reply route and asks the server to draw the
 * page again, so what is on the screen afterwards is what is stored, never
 * what this component guessed. A refusal is the sentence the route answered
 * with, where the buttons are.
 *
 * "I CAN'T MAKE IT" IS ASKED TWICE. It gives the place back and cannot be
 * taken back, so the first press only opens the question, with a short
 * optional "why", and the second sends. "Accept the invitation" and "No
 * thanks" are final too, and say so on the card before the press. "I'm
 * coming" is one press, and can be changed to "I can't make it" afterwards.
 *
 * Nothing works before the page's scripts have loaded, so every button is
 * disabled until they have. It takes fields only: the ids to address the
 * route by, which card it is, and what was said.
 */

type Props = {
  termId: string;
  intakeId: string;
  mode: "accept" | "invitation";
  /** What the person said already, or null. */
  said: { answer: ReplyAnswer; label: string | null } | null;
};

function saidLine(answer: ReplyAnswer, label: string | null): string {
  switch (answer) {
    case "coming":
      return W.saidComing(label);
    case "cannot":
      return W.saidCannot(label);
    case "accepted":
      return W.saidAccepted(label);
    case "declined":
      return W.saidDeclined(label);
  }
}

export default function OutcomeReply({ termId, intakeId, mode, said }: Props) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [sending, setSending] = useState(false);
  const [redrawing, startRedraw] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  // Held from the press itself, so two taps before the buttons are disabled send one reply.
  const inFlight = useRef(false);
  const busy = !hydrated || sending || redrawing;

  async function send(answer: ReplyAnswer, why?: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/admissions/forms/${encodeURIComponent(termId)}/intakes/${encodeURIComponent(intakeId)}/application/reply`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(why ? { answer, reason: why } : { answer }),
        },
      );
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) setError(body?.error ?? W.COULD_NOT_RECORD);
      else setAsking(false);
      // Whatever was answered, the page is drawn again from what is stored.
      startRedraw(() => router.refresh());
    } catch {
      setError(W.COULD_NOT_REACH);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const problem = error ? (
    <p className={styles.problem} role="alert">
      {error}
    </p>
  ) : null;

  // The final answers, and the one that can still be changed.
  if (said && !(mode === "accept" && said.answer === "coming")) {
    return <p className={styles.said}>{saidLine(said.answer, said.label)}</p>;
  }

  if (asking) {
    return (
      <div className={styles.ask}>
        <h4 className={styles.askTitle}>{W.GIVE_BACK_TITLE}</h4>
        <p className={styles.body}>{W.GIVE_BACK_BODY}</p>
        <div className={styles.field}>
          <label htmlFor={`why-${intakeId}`} className={styles.label}>
            {W.WHY_LABEL}
          </label>
          <textarea
            id={`why-${intakeId}`}
            className={styles.box}
            value={reason}
            maxLength={OUTCOME_LIMITS.replyReason}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby={`why-help-${intakeId}`}
          />
          <span id={`why-help-${intakeId}`} className={styles.hint}>
            {W.WHY_HELP(OUTCOME_LIMITS.replyReason)}
          </span>
        </div>
        {problem}
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => send("cannot", reason.trim())}>
            {sending ? W.SENDING : W.CONFIRM_CANNOT}
          </button>
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => setAsking(false)}>
            {W.GO_BACK}
          </button>
        </div>
      </div>
    );
  }

  if (mode === "accept") {
    return (
      <>
        {said ? <p className={styles.said}>{saidLine(said.answer, said.label)}</p> : null}
        {problem}
        <div className={styles.actions}>
          {said ? null : (
            <button type="button" className={styles.primary} disabled={busy} onClick={() => send("coming")}>
              {sending ? W.SENDING : W.COMING}
            </button>
          )}
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => setAsking(true)}>
            {W.CANNOT}
          </button>
        </div>
        {said ? null : <p className={styles.hint}>{W.ACCEPT_HINT}</p>}
      </>
    );
  }

  return (
    <>
      {problem}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => send("accepted")}>
          {sending ? W.SENDING : W.ACCEPT_INVITE}
        </button>
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => send("declined")}>
          {W.NO_THANKS}
        </button>
      </div>
      <p className={styles.hint}>{W.INVITE_HINT}</p>
    </>
  );
}
