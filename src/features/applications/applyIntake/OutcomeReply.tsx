"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import CountedTextarea from "@/components/ui/CountedTextarea";
import Modal from "@/components/ui/Modal";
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
 * "I CAN'T MAKE IT" IS ASKED TWICE, IN THE SITE'S OWN DIALOG (`Modal`: focus
 * moves in and is held there, Escape and "Go back" return it to the button,
 * and a screen reader hears the question). It gives the place back and cannot
 * be taken back, so the first press only opens the question, with a short
 * optional "why", and the second sends. "Accept the invitation" and "No
 * thanks" are final too, and say so on the card before the press. "I'm
 * coming" is one press, and can be changed to "I can't make it" afterwards.
 *
 * Nothing works before the page's scripts have loaded, so every button is
 * disabled until they have. It takes fields only: the ids to address the
 * route by, which card it is, and what was said.
 */

/** What a refusal carries: its sentence, and where else to go when the route said. */
type Problem = { text: string; leaveHref: string | null };

/** A sentence with the society's address made a real link. The group's choices (`GroupAnswer`) draw refusals with it too. */
const ADDRESS = "ai-safety@uonsu.com";
export function WithAddress({ text }: { text: string }) {
  const at = text.indexOf(ADDRESS);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <a href={`mailto:${ADDRESS}`}>{ADDRESS}</a>
      {text.slice(at + ADDRESS.length)}
    </>
  );
}

type Props = {
  termId: string;
  intakeId: string;
  /**
   * `offer`: a place offered before the groups are made, answered "Accept my place" (recorded as "coming") or
   * "Decline" (today's "I can't make it", asked once more). Its card says what was said; this draws the buttons.
   * `accept`: the older card of a place, kept for a place given back.
   * `hand`: a place given by hand, which asks for no answer: "I can't make it" alone, asked once more, as for a place.
   */
  mode: "accept" | "offer" | "invitation" | "hand";
  /** What the person said already, or null. */
  said: { answer: ReplyAnswer; label: string | null; on?: string | null; placeGone: boolean | null } | null;
};

function saidLine(answer: ReplyAnswer, label: string | null, placeGone: boolean | null): string {
  switch (answer) {
    case "coming":
      return W.saidComing(label);
    case "cannot":
      return W.saidCannot(label, placeGone === true);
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
  const [error, setError] = useState<Problem | null>(null);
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
      const body = (await response.json().catch(() => null)) as { error?: string; leaveHref?: string } | null;
      if (!response.ok) setError({ text: body?.error ?? W.COULD_NOT_RECORD, leaveHref: typeof body?.leaveHref === "string" && body.leaveHref.startsWith("/learn/") ? body.leaveHref : null });
      else setAsking(false);
      // Whatever was answered, the page is drawn again from what is stored.
      startRedraw(() => router.refresh());
    } catch {
      setError({ text: W.COULD_NOT_REACH, leaveHref: null });
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const problem = error ? (
    <p className={styles.problem} role="alert">
      <WithAddress text={error.text} />
      {error.leaveHref ? (
        <>
          {" "}
          <a href={error.leaveHref}>{W.LEAVE_FROM_COURSE_PAGE}</a>
        </>
      ) : null}
    </p>
  ) : null;

  // The final answers, and the one that can still be changed.
  if (said && !((mode === "accept" || mode === "offer") && said.answer === "coming")) {
    return <p className={styles.said}>{saidLine(said.answer, said.label, said.placeGone)}</p>;
  }

  // "Decline" asks once more, in the site's own dialog, with the same short "why" as "I can't make it", which it is.
  const askToGiveBack = (
    <Modal open={asking} onClose={() => setAsking(false)} ariaLabel={W.GIVE_BACK_TITLE} width="sm" sheet>
      {(dismiss) => (
        <div className={styles.ask}>
          <h3 className={styles.askTitle}>{W.GIVE_BACK_TITLE}</h3>
          <p className={styles.body}>{W.GIVE_BACK_BODY}</p>
          <div className={styles.field}>
            <label htmlFor={`why-${intakeId}`} className={styles.label}>
              {W.WHY_LABEL}
            </label>
            <CountedTextarea id={`why-${intakeId}`} value={reason} max={OUTCOME_LIMITS.replyReason} onChange={(event) => setReason(event.target.value)} />
          </div>
          {problem}
          <div className={styles.actions}>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => send("cannot", reason.trim())}>
              {sending ? W.SENDING : W.CONFIRM_CANNOT}
            </button>
            <button type="button" className={styles.quiet} disabled={busy} onClick={dismiss}>
              {W.GO_BACK}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );

  if (mode === "offer") {
    return (
      <>
        {asking ? null : problem}
        <div className={styles.choices}>
          {said ? null : (
            <button type="button" className={styles.primary} disabled={busy} onClick={() => send("coming")}>
              {sending ? W.SENDING : W.ACCEPT_MY_PLACE}
            </button>
          )}
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => setAsking(true)}>
            {W.DECLINE_THE_PLACE}
          </button>
        </div>
        {askToGiveBack}
      </>
    );
  }

  if (mode === "hand") {
    return (
      <>
        {asking ? null : problem}
        <div className={styles.actions}>
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => setAsking(true)}>
            {W.CANNOT}
          </button>
        </div>
        {askToGiveBack}
      </>
    );
  }

  if (mode === "accept") {
    return (
      <>
        {said ? <p className={styles.said}>{saidLine(said.answer, said.label, said.placeGone)}</p> : null}
        {asking ? null : problem}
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
        {askToGiveBack}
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
