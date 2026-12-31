"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { useHydrated } from "@/hooks/useHydrated";
import { INVITATION_LIMITS } from "@/lib/courses/facilitating/invitation";
import { CANT_THIS_TERM_BUTTON, COULD_NOT_ANSWER, SEND, WHY_FACILITATE, WHY_HINT } from "@/lib/courses/facilitating/invitationWords";
import styles from "./Facilitating.module.css";
import own from "./Invitation.module.css";

/**
 * WHY THEY WOULD LIKE TO FACILITATE, AND THE TWO ANSWERS, on the page an
 * invitation to facilitate opens: "I can’t this term" and "Send".
 *
 * Each press posts to the person's own route and then asks the server to draw
 * the page again, so what is on the screen afterwards is what is stored and
 * never what this component guessed. A refusal (their week not confirmed yet,
 * no main campus, no words of why) is shown as the sentence the route answered
 * with, above the buttons. Takes the invitation's id and the line saying who
 * reads the answers, and nothing else.
 *
 * Nothing here works before the page's scripts have loaded, so both buttons
 * are disabled until they have.
 */

const COULD_NOT_REACH = "We couldn’t reach the site, so nothing was recorded. Check your connection and try again.";

export default function InvitationAnswer({ inviteId, readsLine }: { inviteId: string; readsLine: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const ids = useId();
  const [why, setWhy] = useState("");
  const [sending, setSending] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [redrawing, startRedraw] = useTransition();
  // Held from the press itself, so two taps before the buttons are disabled send one answer.
  const inFlight = useRef(false);

  async function send(answer: "yes" | "no") {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(answer);
    setError(null);
    try {
      const response = await fetch(`/api/courses/facilitating/invitations/${encodeURIComponent(inviteId)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(answer === "yes" ? { answer, why } : { answer }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? COULD_NOT_ANSWER);
        return;
      }
      startRedraw(() => router.refresh());
      document.getElementById("facilitate-heading")?.focus();
    } catch {
      setError(COULD_NOT_REACH);
    } finally {
      inFlight.current = false;
      setSending(null);
    }
  }

  const off = !hydrated || sending !== null || redrawing;
  return (
    <>
      <section className={own.card} aria-labelledby={`${ids}-why`}>
        <h2 id={`${ids}-why`} className={own.cardTitle}>
          {WHY_FACILITATE}
        </h2>
        <p className={own.hint} id={`${ids}-hint`}>
          {WHY_HINT}
        </p>
        <CountedTextarea
          aria-labelledby={`${ids}-why`}
          aria-describedby={`${ids}-hint`}
          value={why}
          max={INVITATION_LIMITS.why}
          rows={5}
          disabled={off}
          onChange={(event) => setWhy(event.currentTarget.value)}
        />
      </section>
      <p className={styles.foot}>{readsLine}</p>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={own.pair}>
        <button type="button" className={styles.no} disabled={off} onClick={() => void send("no")}>
          {CANT_THIS_TERM_BUTTON}
        </button>
        <button type="button" className={styles.yes} disabled={off} onClick={() => void send("yes")}>
          {SEND}
        </button>
      </div>
    </>
  );
}
