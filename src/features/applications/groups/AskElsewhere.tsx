"use client";

import { useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { ASK_ELSEWHERE, ELSEWHERE_REFUSAL, emailsLinkWords } from "@/lib/applications/intakes/placing/words";
import { SEND_A_TEST, SENDING, SENDING_THE_TEST, askedWords, testSentWords } from "@/lib/applications/intakes/whenFree/words";
import styles from "./PlacingBoard.module.css";

/**
 * "ASK IF THEY CAN GET ELSEWHERE", the placing board's control for somebody
 * with no group possible at their campus: the ONE control, drawn by the
 * board's panel and by Suggest groups' dialog, so the two cannot drift.
 *
 * It posts `{ uid }` to the intake's ask route, which decides everything on
 * the server (no group possible now, the email tested, an address, the
 * claim and its limits, one send for two presses). While the email is
 * untested as it is worded now, the press offered is the test, to the
 * presser alone. It emails the person asked (or, for the test, the presser)
 * and nobody else; an ask that went is not pressed again from here.
 */

async function post(path: string, body: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const response = await fetch(path, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: response.ok, body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, body: {} };
  }
}

/** The ask route's answer, counted: what the control says back ("Emailed 1 person."). */
const tallyOf = (body: Record<string, unknown>) => {
  const n = (key: string) => (typeof body[key] === "number" && Number.isFinite(body[key]) ? Math.max(0, Math.floor(body[key] as number)) : 0);
  return { sent: n("sent"), failed: n("failed"), held: n("held"), suppressed: n("suppressed") };
};

/** The route's own sentence, or the site's plain one when it gave none. */
const problemOf = (body: Record<string, unknown>) => (typeof body.error === "string" && body.error ? body.error : "That didn’t go. Try again in a minute.");

export default function AskElsewhere({
  roundApi,
  uid,
  name,
  tested,
  fullWidth = false,
  onTested,
}: {
  /** `/api/admissions/forms/{term}/programmes/{intake}`, encoded by the caller. */
  roundApi: string;
  uid: string;
  name: string;
  /** "Ask if they can get elsewhere" has been tested as it is worded now, for this intake. */
  tested: boolean;
  fullWidth?: boolean;
  /** The test went: read what the control is drawn from again. */
  onTested: () => void;
}) {
  const [sending, setSending] = useState<"test" | "ask" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asked, setAsked] = useState<Record<string, unknown> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const sendTest = async () => {
    setSending("test");
    setProblem(null);
    setNote(null);
    const answer = await post(`${roundApi}/placing/ask-elsewhere/test`, {});
    setSending(null);
    if (!answer.ok) return setProblem(problemOf(answer.body));
    setNote(testSentWords(String(answer.body.sentTo ?? "")));
    onTested();
  };
  const ask = async () => {
    setSending("ask");
    setProblem(null);
    setAsked(null);
    const answer = await post(`${roundApi}/placing/ask-elsewhere`, { uid });
    setSending(null);
    if (!answer.ok) return setProblem(problemOf(answer.body));
    setAsked(answer.body);
  };
  // An ask that went is not pressed again from here; one that did not go may be.
  const askWent = asked !== null && tallyOf(asked).sent > 0;

  return (
    <div className={styles.ask}>
      {tested ? (
        <HydratedUiButton type="button" variant="secondary" fullWidth={fullWidth} disabled={sending !== null || askWent} onClick={() => void ask()}>
          {sending === "ask" ? SENDING : ASK_ELSEWHERE}
        </HydratedUiButton>
      ) : (
        <HydratedUiButton type="button" variant="secondary" fullWidth={fullWidth} disabled={sending !== null} onClick={() => void sendTest()}>
          {sending === "test" ? SENDING_THE_TEST : SEND_A_TEST}
        </HydratedUiButton>
      )}
      <span className={`${styles.line} ${styles.quiet}`}>{emailsLinkWords(name)}</span>
      {tested ? null : <span className={`${styles.line} ${styles.quiet}`}>{ELSEWHERE_REFUSAL.testFirst}</span>}
      {note ? (
        <p className={styles.line} role="status">
          {note}
        </p>
      ) : null}
      {asked ? (
        <p className={styles.line} role="status">
          {askedWords(tallyOf(asked))}
        </p>
      ) : null}
      {problem ? (
        <p className={`${styles.line} ${styles.danger}`} role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
