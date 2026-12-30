"use client";

import { useState } from "react";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import Modal from "@/components/ui/Modal";
import OptionRow from "@/components/ui/OptionRow";
import * as A from "@/lib/applications/intakes/apply/groupAskWords";
import { movedTold, writtenBackTold, type DecisionEmailed } from "@/lib/applications/intakes/decide/chaseWords";
import type { GroupAskView } from "@/lib/applications/intakes/decide/groupAsks";
import { MEMBER_REQUEST_LIMITS } from "@/lib/firestore/courseMemberRequests";
import styles from "./groupAskDecision.module.css";

/**
 * ONE ASK FOR A DIFFERENT GROUP, DECIDED IN PLACE under Needs you: what they
 * were given, their own line, the groups they ticked as a choice with each
 * one's places left, "Move to {group} and email {first}" (following the
 * choice), "Write back", and "{first} keeps the place either way."
 *
 * Each press posts to the intake's own route (`{api}/different-group`) and
 * then hands back what happened, in words (`onDone`): who moved or kept their
 * group, and whether the one email went, said as the chase dialogs beside it
 * say it ("…, and was emailed." or "The email did not go: {why}."), never the
 * button's own words; the page is then drawn again from what is stored. When
 * none of the groups they ticked still meets, the decision says so and offers
 * Write back alone. A group at or past its size is answered with the placing
 * board's sentence; the same button, pressed again, names it and goes on.
 * Until the test of the two emails counts, the decision says so and offers
 * the test in its place.
 */

type Props = { ask: GroupAskView; api: string; onDone: (words: string) => void };

const EMAILED: readonly DecisionEmailed[] = ["sent", "held", "suppressed", "failed", "no-address"];
/** What the route said became of the email; anything else is said as not gone. */
const emailedOf = (value: unknown): DecisionEmailed => EMAILED.find((each) => each === value) ?? "failed";

export default function GroupAskDecision({ ask, api, onDone }: Props) {
  const [chosen, setChosen] = useState<string>(ask.choices.find((each) => !each.full)?.groupId ?? ask.choices[0]?.groupId ?? "");
  const [sizeSeen, setSizeSeen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const [words, setWords] = useState("");
  const choice = ask.choices.find((each) => each.groupId === chosen) ?? null;
  const route = `${api}/different-group`;

  async function press(body: Record<string, unknown>, told: (emailed: DecisionEmailed) => string) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const answer = (await response.json().catch(() => null)) as { error?: string; warnings?: string[]; emailed?: string } | null;
      if (response.ok) {
        setWriting(false);
        onDone(told(emailedOf(answer?.emailed)));
        return;
      }
      // The placing board's size warning: said, and the next press names it.
      if (response.status === 409 && Array.isArray(answer?.warnings) && answer.warnings.includes("size")) setSizeSeen(chosen);
      setProblem(answer?.error ?? A.NOT_DONE);
    } catch {
      setProblem(A.NOT_DONE);
    } finally {
      setBusy(false);
    }
  }

  const move = () => {
    if (!choice) return;
    void press(
      { action: "move", requestId: ask.requestId, groupId: chosen, ...(sizeSeen === chosen ? { warningsSeen: ["size"] } : {}) },
      (emailed) => movedTold(ask.firstName, choice.name, emailed),
    );
  };

  return (
    <div className={styles.panel}>
      <div className={styles.columns}>
        <div className={styles.column}>
          <p className={styles.label}>{A.wasGiven(ask.firstName)}</p>
          <div className={styles.box}>
            <p className={styles.boxName}>{ask.given.name}</p>
            {ask.given.line ? <p className={styles.boxLine}>{ask.given.line}</p> : null}
          </div>
          {ask.words ? (
            <figure className={styles.quote}>
              <blockquote className={styles.words}>{`“${ask.words}”`}</blockquote>
              <figcaption className={styles.who}>{ask.name}</figcaption>
            </figure>
          ) : null}
        </div>
        <fieldset className={styles.column}>
          <legend className={styles.label}>{A.couldMake(ask.firstName)}</legend>
          {ask.choices.length === 0 ? <p className={styles.untested}>{A.NONE_TICKED_MEETS}</p> : null}
          {ask.choices.map((each) => (
            <OptionRow
              key={each.groupId}
              type="radio"
              name={`group-ask-${ask.uid}`}
              checked={chosen === each.groupId}
              onChange={() => {
                setChosen(each.groupId);
                setProblem(null);
              }}
              description={each.line || undefined}
            >
              <span className={styles.choiceHead}>
                <span>{each.name}</span>
                <span className={styles.places}>{each.places}</span>
              </span>
            </OptionRow>
          ))}
        </fieldset>
      </div>
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        {ask.tested ? (
          <>
            {choice ? (
              <HydratedUiButton type="button" disabled={busy} onClick={move}>
                {A.moveAndEmail(choice.name, ask.firstName)}
              </HydratedUiButton>
            ) : null}
            <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => setWriting(true)}>
              {A.WRITE_BACK}
            </HydratedUiButton>
          </>
        ) : (
          <>
            <p className={styles.untested}>{A.DECIDE_REFUSAL.test}</p>
            <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => void press({ action: "test" }, () => A.TEST_SENT)}>
              {A.SEND_YOURSELF_A_TEST}
            </HydratedUiButton>
          </>
        )}
        <p className={styles.keeps}>{A.keepsThePlace(ask.firstName)}</p>
      </div>
      <Modal open={writing} onClose={() => setWriting(false)} ariaLabel={A.writeBackTitle(ask.firstName)} width="sm" sheet>
        {(dismiss) => (
          <div className={styles.dialog}>
            <h3 className={styles.dialogTitle}>{A.writeBackTitle(ask.firstName)}</h3>
            <label htmlFor={`write-back-${ask.uid}`} className={styles.label}>
              {A.yourWordsTo(ask.firstName)}
            </label>
            <CountedTextarea id={`write-back-${ask.uid}`} value={words} max={MEMBER_REQUEST_LIMITS.reply} onChange={(event) => setWords(event.target.value)} />
            <p className={styles.hint}>{A.writeBackHint(ask.firstName, ask.given.name)}</p>
            {problem ? (
              <p className={styles.problem} role="alert">
                {problem}
              </p>
            ) : null}
            <div className={styles.actions}>
              <HydratedUiButton
                type="button"
                disabled={busy || !words.trim()}
                onClick={() =>
                  void press({ action: "write-back", requestId: ask.requestId, words: words.replace(/\s+/g, " ").trim() }, (emailed) =>
                    writtenBackTold(ask.firstName, ask.given.name, emailed),
                  )
                }
              >
                {A.writeBackAndEmail(ask.firstName)}
              </HydratedUiButton>
              <HydratedUiButton type="button" variant="ghost" disabled={busy} onClick={dismiss}>
                {A.GO_BACK}
              </HydratedUiButton>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
