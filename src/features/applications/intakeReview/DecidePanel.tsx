"use client";

import { useCallback, useEffect, useState } from "react";
import Select from "@/components/ui/Select";
import type { PanelView } from "@/lib/applications/intakes/decide/read";
import { DECIDE_LIMITS, NOT_DELIVERED_PREFIX, OUTCOME_LABEL, type DecideOutcome } from "@/lib/applications/intakes/decide/model";
import { reversalTemplate } from "@/lib/applications/intakes/decide/words";
import AssessmentBlock from "./AssessmentBlock";
import { DecideError, loadPanel, reverseDecision, saveDecision } from "./decideClient";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * The Decide panel on one application, for a decider (an admin, or this
 * course's lead). Four outcomes, "Put on hold" and "Decline", each of which
 * only STORES a decision: "Nothing sends from here. It waits in Ready to send
 * until you send it." On hold and Decline never email anybody.
 *
 * What it draws is read from the server for the caller (`readDecisionPanel`),
 * so nothing here decides who may. After a Let’s talk has gone it shows
 * "Invited", a Met tick and notes, and offers a final outcome once they have
 * met. After a final outcome has gone it shows what was sent, and to an admin
 * alone, a reversal: a reason, and a message to the person, pre-filled for the
 * admin to edit, that goes only when the admin presses send.
 */

const FIRST_FOUR: DecideOutcome[] = ["accept", "interview", "suggest", "not-this-time"];
const AFTER_INTERVIEW: DecideOutcome[] = ["accept", "suggest", "not-this-time"];

export default function DecidePanel({ api, uid }: { api: string; uid: string }) {
  const [panel, setPanel] = useState<PanelView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<DecideOutcome | "hold" | null>(null);
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [suggest, setSuggest] = useState("");
  const [line, setLine] = useState("");
  const [reason, setReason] = useState("");
  const [lookAgain, setLookAgain] = useState("");
  const [notes, setNotes] = useState("");
  const [reverseReason, setReverseReason] = useState("");
  const [reverseMessage, setReverseMessage] = useState("");

  const show = useCallback((loaded: PanelView) => {
    setPanel(loaded);
    setNotes(loaded.interview.notes);
    // An edit starts from what was chosen: a waiting decision's words go back in their boxes.
    if (loaded.waiting) {
      setPicked(loaded.outcome);
      if (loaded.outcome === "interview") {
        setMessage(loaded.message);
        setLink(loaded.bookingLink);
      }
      if (loaded.outcome === "suggest") {
        setLine(loaded.message);
        setSuggest(loaded.suggestedIntakeId ?? "");
      }
    }
    setReverseMessage(reversalTemplate({ firstName: loaded.firstName, course: loaded.course, term: loaded.term }));
    setError(null);
  }, []);
  const refresh = useCallback(
    () =>
      loadPanel(api, uid).then(
        ({ panel: loaded }) => show(loaded),
        (err) => setError(err instanceof DecideError ? err.message : "That could not be loaded."),
      ),
    [api, uid, show],
  );
  useEffect(() => {
    let alive = true;
    loadPanel(api, uid).then(
      ({ panel: loaded }) => {
        if (alive) show(loaded);
      },
      (err) => {
        if (alive) setError(err instanceof DecideError ? err.message : "That could not be loaded.");
      },
    );
    return () => {
      alive = false;
    };
  }, [api, uid, show]);

  async function act(run: () => Promise<string | void>, done: string) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const told = await run();
      setSaid(told || done);
      await refresh();
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  if (!panel) return <section className={styles.panel}><p className={review.note}>{error ?? "Loading."}</p></section>;

  const wasDecline = panel.outcome === "decline";
  const choices = panel.state === "interview-sent" ? AFTER_INTERVIEW : FIRST_FOUR;
  const met = panel.interview.metOn !== null;
  const canChoose = panel.state === "open" || (panel.state === "interview-sent" && met);

  function confirm() {
    if (picked === "hold") {
      return act(() => saveDecision(api, uid, { kind: "hold", reason, lookAgainOn: lookAgain.trim() || null }).then(() => undefined), "Put on hold. Nothing is emailed.");
    }
    if (picked === null) return Promise.resolve();
    return act(
      () =>
        saveDecision(api, uid, {
          kind: "decide",
          outcome: picked,
          message: picked === "interview" ? message : picked === "suggest" ? line : "",
          bookingLink: picked === "interview" ? link : "",
          suggestedIntakeId: picked === "suggest" ? suggest : null,
        }).then(() => undefined),
      "Added to Ready to send. Nothing has been sent.",
    );
  }

  return (
    <>
    {panel.assessment ? <AssessmentBlock api={api} uid={uid} initial={panel.assessment} /> : null}
    <section className={styles.panel} aria-label="Decide">
      <h2 className={styles.title}>Decide</h2>

      {panel.secondPlace ? (
        <p className={review.note}>
          They already hold a place on another course this term. Accepting them is a second place: you can decide it, and only an admin can send it, with a message to them.
        </p>
      ) : null}

      {panel.state === "sent" ? (
        <>
          <p>{panel.sentLine ? `Sent: ${panel.sentLine}.` : "A decision has been sent."}</p>
          {panel.role === "admin" ? (
            <div className={styles.stack}>
              <strong>Reverse this decision</strong>
              <label className={review.field}>
                Why
                <input className={review.input} value={reverseReason} maxLength={DECIDE_LIMITS.reversalReason} onChange={(event) => setReverseReason(event.target.value)} />
              </label>
              {wasDecline ? (
                <span className={review.note}>They were never told anything, so reversing a decline takes a reason only and sends no message.</span>
              ) : (
                <>
                  <label className={review.field}>
                    Your message to them
                    <textarea className={review.textarea} rows={6} value={reverseMessage} maxLength={DECIDE_LIMITS.message} onChange={(event) => setReverseMessage(event.target.value)} />
                  </label>
                  <span className={review.note}>They will read this. Nothing is emailed until you press the button. The person’s page goes back to saying their application is being read, and a place they held is given back.</span>
                </>
              )}
              <HydratedButton
                type="button"
                className={styles.confirm}
                disabled={busy || !reverseReason.trim() || (!wasDecline && !reverseMessage.trim())}
                onClick={() =>
                  void act(async () => {
                    const done = await reverseDecision(api, uid, reverseReason, wasDecline ? "" : reverseMessage);
                    const invited =
                      done.invitation?.state === "accepted"
                        ? ` ${done.invitation.person} has already accepted the invitation to ${done.invitation.course}. That place is not changed by this.`
                        : done.invitation?.state === "withdrawn"
                          ? ` The invitation to ${done.invitation.course} that this decision made was withdrawn, because ${done.invitation.person} had not answered it.`
                          : "";
                    const gave = (done.placeGivenBack === false ? " No place on the run was given back: there was none left to give." : "") + invited;
                    if (wasDecline) return `Reversed. Nobody was emailed.${gave}`;
                    return done.emailed ? `Reversed, and your message was emailed.${gave}` : `Reversed. ${NOT_DELIVERED_PREFIX}${done.why ? `: ${done.why}` : ""}.${gave}`;
                  }, "Reversed.")
                }
              >
                {wasDecline ? "Reverse this decision" : "Reverse and send my message"}
              </HydratedButton>
            </div>
          ) : (
            <p className={review.note}>Only an admin can reverse a sent decision.</p>
          )}
        </>
      ) : (
        <>
          {panel.state === "interview-sent" ? (
            <div className={styles.stack}>
              <p>Invited {panel.interview.invitedOn ?? ""}. Mark them as met when you have talked, then choose what happens next.</p>
              <label className={review.radio}>
                <input type="checkbox" checked={met} disabled={busy} onChange={() => void act(() => saveDecision(api, uid, { kind: "met", notes }).then(() => undefined), "Saved.")} />
                Met
              </label>
              <label className={review.field}>
                Interview notes
                <textarea className={review.textarea} rows={3} value={notes} maxLength={DECIDE_LIMITS.interviewNotes} onChange={(event) => setNotes(event.target.value)} />
              </label>
              {met ? (
                <HydratedButton type="button" className={styles.outcome} disabled={busy} onClick={() => void act(() => saveDecision(api, uid, { kind: "met", notes }).then(() => undefined), "Notes saved.")}>
                  Save notes
                </HydratedButton>
              ) : null}
            </div>
          ) : null}

          {panel.waiting && panel.outcome ? (
            <p>
              Waiting in Ready to send: <strong>{OUTCOME_LABEL[panel.outcome]}</strong>. Choose again to change it.
            </p>
          ) : null}
          {panel.hold ? (
            <p>
              On hold: {panel.hold.reason}
              {panel.hold.lookAgainOn ? ` (look again ${panel.hold.lookAgainOn})` : ""}.
            </p>
          ) : null}

          <div className={styles.outcomes}>
            {choices.map((outcome) => (
              <HydratedButton
                key={outcome}
                type="button"
                className={`${styles.outcome} ${picked === outcome ? styles.outcomeOn : ""}`}
                aria-pressed={picked === outcome}
                disabled={busy || !canChoose}
                onClick={() => setPicked(outcome)}
              >
                {OUTCOME_LABEL[outcome]}
              </HydratedButton>
            ))}
          </div>
          {panel.state === "open" ? (
            <div className={review.buttons}>
              <HydratedButton type="button" className={`${styles.outcome} ${styles.hold} ${picked === "hold" ? styles.outcomeOn : ""}`} aria-pressed={picked === "hold"} disabled={busy} onClick={() => setPicked("hold")}>
                Put on hold
              </HydratedButton>
              <HydratedButton type="button" className={`${styles.outcome} ${styles.quiet} ${picked === "decline" ? styles.outcomeOn : ""}`} aria-pressed={picked === "decline"} disabled={busy} onClick={() => setPicked("decline")}>
                {OUTCOME_LABEL.decline}
              </HydratedButton>
            </div>
          ) : null}
          {panel.state === "interview-sent" && !met ? <span className={review.note}>Mark them as met first.</span> : null}

          {picked === "interview" ? (
            <>
              <label className={review.field}>
                Your message to them
                <textarea className={review.textarea} rows={4} value={message} maxLength={DECIDE_LIMITS.message} onChange={(event) => setMessage(event.target.value)} />
                <span className={styles.note}>They will read this.</span>
              </label>
              <label className={review.field}>
                Booking link (optional)
                <input className={review.input} value={link} maxLength={DECIDE_LIMITS.bookingLink} onChange={(event) => setLink(event.target.value)} />
                <span className={styles.note}>It must start with https://, and the button will name the site it goes to.</span>
              </label>
            </>
          ) : null}
          {picked === "suggest" ? (
            <>
              <label className={review.field}>
                Suggest
                <Select value={suggest} onChange={(event) => setSuggest(event.target.value)}>
                  <option value="">Choose a course</option>
                  {panel.intakes.map((each) => (
                    <option key={each.id} value={each.id}>
                      {each.name}
                      {each.invitationOnly ? " (invitation)" : ""}
                    </option>
                  ))}
                </Select>
              </label>
              <label className={review.field}>
                A line from you (optional)
                <input className={review.input} value={line} maxLength={DECIDE_LIMITS.message} onChange={(event) => setLine(event.target.value)} />
                <span className={styles.note}>They will read this.</span>
              </label>
            </>
          ) : null}
          {picked === "hold" ? (
            <>
              <label className={review.field}>
                Why
                <input className={review.input} value={reason} maxLength={DECIDE_LIMITS.holdReason} onChange={(event) => setReason(event.target.value)} />
              </label>
              <label className={review.field}>
                Look again on
                <input className={`${review.input} ${styles.mono} ${styles.narrow}`} placeholder="2027-02-01" value={lookAgain} onChange={(event) => setLookAgain(event.target.value)} />
              </label>
              <span className={review.note}>Nothing is emailed. It sits under On hold until you decide.</span>
            </>
          ) : null}
          {picked === "decline" ? <span className={review.note}>No email goes to them, ever. Their page will just say the application is closed.</span> : null}

          <HydratedButton
            type="button"
            className={styles.confirm}
            disabled={busy || picked === null || (picked === "hold" && !reason.trim()) || (picked === "interview" && !message.trim()) || (picked === "suggest" && !suggest)}
            onClick={() => void confirm()}
          >
            {picked === "hold" ? "Put on hold" : "Add to Ready to send"}
          </HydratedButton>
          {panel.waiting || panel.hold ? (
            <HydratedButton type="button" className={styles.outcome} disabled={busy} onClick={() => void act(() => saveDecision(api, uid, { kind: "clear" }).then(() => undefined), "Cleared.")}>
              Clear this decision
            </HydratedButton>
          ) : null}
          <span className={review.note}>Nothing sends from here. It waits in Ready to send until you send it.</span>
        </>
      )}
      {error ? <p className={review.error} role="alert">{error}</p> : null}
      {said ? <p className={review.said} role="status">{said}</p> : null}
    </section>
    </>
  );
}
