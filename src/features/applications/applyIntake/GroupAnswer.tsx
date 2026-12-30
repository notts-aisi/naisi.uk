"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CountedTextarea from "@/components/ui/CountedTextarea";
import Modal from "@/components/ui/Modal";
import { useHydrated } from "@/hooks/useHydrated";
import type { GroupBox } from "@/lib/applications/intakes/apply/groupAnswer";
import { OUTCOME_LIMITS } from "@/lib/applications/intakes/apply/outcome";
import { WithAddress } from "./OutcomeReply";
import * as W from "./outcomeWords";
import styles from "./outcome.module.css";

/**
 * A GROUP, AND THE THREE CHOICES ABOUT IT: the box (its name, when it meets,
 * where, who facilitates it, the session it meets from), the day to answer
 * by, "Accept this group", "I’d like a different group" and
 * "Decline", and the line under them. ONE component for every page that asks
 * somebody about a group: it is handed the facts as strings already said and
 * where each choice goes, so a page that asks about a group some other way
 * hands it other addresses and changes nothing here.
 *
 *  - ACCEPT posts `choices.accept.body` to `choices.accept.route`, one press.
 *  - A DIFFERENT GROUP is a link to `choices.differentHref`: it records
 *    nothing, and the page it opens asks. Null when no other group of the
 *    course still meets: no link, and the note under the choices says only
 *    what declining does.
 *  - DECLINE gives the place back, so it is asked once more in the site's own
 *    dialog with the place's own words ("Give your place back?", the short
 *    optional why), then posts `{ answer: "cannot", reason }` to
 *    `choices.declineRoute`.
 *
 * Each press asks the server to draw the page again, so what is on the
 * screen afterwards is what is stored, never what this guessed. A refusal is
 * the sentence the route answered with. Nothing works before the page's
 * scripts have loaded. With `choices` null (answered), the box alone.
 */

/** What "Accept this group" posts: the answer and the group shown, two named fields and no more. */
export type AcceptPost = { answer: string; groupId: string };
/** What "Decline" posts, after the give-back question. */
type DeclinePost = { answer: "cannot"; reason: string };

export type GroupChoices = {
  accept: { route: string; body: AcceptPost };
  /** The first button's words, when they are not "Accept this group" (an offer that names a group: its own). */
  acceptLabel?: string;
  differentHref: string | null;
  declineRoute: string;
  /** While an ask of theirs for a different group is open: the sentence that says so, drawn over the choices, Accept then at the secondary weight. */
  openAsk?: string | null;
};

type Props = {
  box: GroupBox;
  /** "Thu 25 Feb", said under the box while there are choices; null says no day. */
  replyBy: string | null;
  choices: GroupChoices | null;
  /** What makes the why box's id unique on the page. */
  formId: string;
  /**
   * The group a place named no longer meets: this sentence in place of the box and the choices, and Decline alone
   * (it still gives the place back). Absent or null otherwise.
   */
  gone?: string | null;
};

type Problem = { text: string; leaveHref: string | null };

export default function GroupAnswer({ box, replyBy, choices, formId, gone = null }: Props) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [sending, setSending] = useState<"accept" | "cannot" | null>(null);
  const [redrawing, startRedraw] = useTransition();
  const [error, setError] = useState<Problem | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  // Held from the press itself, so two taps before the buttons are disabled send one answer.
  const inFlight = useRef(false);
  const busy = !hydrated || sending !== null || redrawing;

  async function post(which: "accept" | "cannot", route: string, body: AcceptPost | DeclinePost) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(which);
    setError(null);
    try {
      const response = await fetch(route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const answer = (await response.json().catch(() => null)) as { error?: string; leaveHref?: string } | null;
      if (!response.ok) {
        setError({ text: answer?.error ?? W.COULD_NOT_RECORD, leaveHref: typeof answer?.leaveHref === "string" && answer.leaveHref.startsWith("/learn/") ? answer.leaveHref : null });
      } else setAsking(false);
      // Whatever was answered, the page is drawn again from what is stored.
      startRedraw(() => router.refresh());
    } catch {
      setError({ text: W.COULD_NOT_REACH, leaveHref: null });
    } finally {
      inFlight.current = false;
      setSending(null);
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

  return (
    <>
      {gone ? (
        <p className={styles.said}>
          <WithAddress text={gone} />
        </p>
      ) : null}
      {gone ? null : (
        <div className={styles.groupBox}>
          <p className={styles.groupName}>{W.yourGroup(box.name)}</p>
          {box.when ? <p className={styles.groupWhen}>{box.when}</p> : null}
          <dl className={styles.groupFacts}>
            {box.campus || box.room ? (
              <div className={styles.groupFact}>
                <dt className={styles.groupFactLabel}>{W.CAMPUS}</dt>
                <dd className={styles.groupFactValue}>
                  <span>{box.campus ?? box.room}</span>
                  {box.campus && box.room ? <span className={styles.groupFactSub}>{box.room}</span> : null}
                </dd>
              </div>
            ) : null}
            {box.facilitators.length > 0 ? (
              <div className={styles.groupFact}>
                <dt className={styles.groupFactLabel}>{W.FACILITATOR}</dt>
                <dd className={styles.groupFactValue}>{W.namesInARow(box.facilitators)}</dd>
              </div>
            ) : null}
            {box.firstSession ? (
              <div className={styles.groupFact}>
                <dt className={styles.groupFactLabel}>{W.FIRST_SESSION}</dt>
                <dd className={styles.groupFactValue}>{box.firstSession}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      )}
      {choices ? (
        <>
          {choices.openAsk ? <p className={styles.said}>{choices.openAsk}</p> : null}
          {replyBy && !gone ? (
            <p className={styles.body}>
              {W.PLEASE_ANSWER_BY} <strong className={styles.answerBy}>{replyBy}</strong>.
            </p>
          ) : null}
          {asking ? null : problem}
          <div className={styles.choices}>
            {gone ? null : (
              <button type="button" className={choices.openAsk ? styles.secondary : styles.primary} disabled={busy} onClick={() => post("accept", choices.accept.route, choices.accept.body)}>
                {sending === "accept" ? W.SENDING : (choices.acceptLabel ?? W.ACCEPT_THIS_GROUP)}
              </button>
            )}
            {!gone && choices.differentHref ? (
              <Link href={choices.differentHref} className={styles.secondary}>
                {W.DIFFERENT_GROUP}
              </Link>
            ) : null}
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => setAsking(true)}>
              {W.DECLINE_THE_PLACE}
            </button>
          </div>
          <p className={styles.hint}>{choices.differentHref && !gone ? W.GROUP_CHOICES_NOTE : W.DECLINING_GIVES_IT_BACK}</p>
          {/* "Decline" gives the place back: asked once more, in the place's own words, with the same short "why". */}
          <Modal open={asking} onClose={() => setAsking(false)} ariaLabel={W.GIVE_BACK_TITLE} width="sm" sheet>
            {(dismiss) => (
              <div className={styles.ask}>
                <h3 className={styles.askTitle}>{W.GIVE_BACK_TITLE}</h3>
                <p className={styles.body}>{W.GIVE_BACK_BODY}</p>
                <div className={styles.field}>
                  <label htmlFor={`group-why-${formId}`} className={styles.label}>
                    {W.WHY_LABEL}
                  </label>
                  <CountedTextarea id={`group-why-${formId}`} value={reason} max={OUTCOME_LIMITS.replyReason} onChange={(event) => setReason(event.target.value)} />
                </div>
                {problem}
                <div className={styles.actions}>
                  <button type="button" className={styles.primary} disabled={busy} onClick={() => post("cannot", choices.declineRoute, { answer: "cannot", reason: reason.trim() })}>
                    {sending === "cannot" ? W.SENDING : W.CONFIRM_CANNOT}
                  </button>
                  <button type="button" className={styles.quiet} disabled={busy} onClick={dismiss}>
                    {W.GO_BACK}
                  </button>
                </div>
              </div>
            )}
          </Modal>
        </>
      ) : null}
    </>
  );
}
