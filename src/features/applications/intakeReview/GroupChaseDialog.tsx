"use client";

import { useState } from "react";
import ChoiceCards from "@/components/ui/ChoiceCards";
import Modal from "@/components/ui/Modal";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import type { GroupChaseDialogView } from "@/lib/applications/intakes/decide/groupChase";
import { CHASE_WORDS as W, chaseButton, remindedTold } from "@/lib/applications/intakes/decide/chaseWords";
import { GROUP_TEST_SENT, KEEP_THEIR_PLACE, SEND_ME_A_TEST, groupTestDidNotGo } from "@/lib/applications/intakes/decide/groupChaseWords";
import { DecideError } from "./decideClient";
import { pressGroupRemind, pressGroupRemindTest } from "./chaseClient";
import styles from "./decide.module.css";
import chase from "./chase.module.css";

/**
 * ONE PERSON HASN'T ANSWERED ABOUT THEIR GROUP: the dialog behind Remind on
 * their Needs you line. The box: when the group email went, the day to answer
 * by and how long ago it was, and each reminder with who and when. Then the
 * one choice, Remind, with its line ("Sends the group email again. The date
 * stays {day}."), and the line that they keep their place either way: there
 * is no more time and no withdrawal for a group answer. "Leave it for now"
 * and "Remind and email {first name}".
 *
 * While the group email has no current test, the dialog says so and offers
 * "Send me a test": the reminder exactly as it would go to this person, to the
 * presser's own address, recorded as a test of the group email. Once it went,
 * Remind is offered. It reaches nobody else.
 *
 * The server asks everything again and decides; afterwards the page says what
 * became of the email in the words the decision panel uses. Nothing here reads
 * the email log or an address.
 */

type Props = {
  open: boolean;
  onClose: () => void;
  api: string;
  dialog: GroupChaseDialogView;
  /** The sentence a press would be refused with for want of a current test of the group email, or null. */
  untested: string | null;
  onDone: (told: string) => void;
  /** After a test that went: the page is drawn again, so every count and dialog reads the test as recorded. */
  onTested: () => void;
};

export default function GroupChaseDialog({ open, onClose, api, dialog, untested, onDone, onTested }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A test sent from here counts at once: the server recorded it, and asks again at the press.
  const [tested, setTested] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const remind = dialog.remind;
  const untestedNow = tested ? null : untested;

  async function sendTest() {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const went = await pressGroupRemindTest(api, dialog.uid);
      if (went.emailed) setTested(true);
      setSaid(went.emailed ? GROUP_TEST_SENT : groupTestDidNotGo(went.why));
      if (went.emailed) onTested();
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function press(dismiss: () => void) {
    setBusy(true);
    setError(null);
    try {
      const done = await pressGroupRemind(api, dialog.uid);
      dismiss();
      onDone(remindedTold(dialog.firstName, done.emailed, done.why));
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} ariaLabel={dialog.title} width="md" sheet>
      {(dismiss) => (
        <div className={styles.dialog}>
          <h2 className={styles.title}>{dialog.title}</h2>
          <dl className={chase.box}>
            <div className={chase.boxRow}>
              <dt className={chase.boxTerm}>{W.sent}</dt>
              <dd className={chase.boxValue}>
                <span>{dialog.sent}</span>
              </dd>
            </div>
            <div className={chase.boxRow}>
              <dt className={chase.boxTerm}>{W.replyBy}</dt>
              <dd className={chase.boxValue}>
                <span>{dialog.replyBy}</span>
                {dialog.replyByAgo ? <strong className={chase.late}>{dialog.replyByAgo}</strong> : null}
              </dd>
            </div>
            <div className={chase.boxRow}>
              <dt className={chase.boxTerm}>{W.reminders}</dt>
              <dd className={chase.boxValue}>
                {dialog.reminders.length === 0 ? (
                  <span>{W.noneYet}</span>
                ) : (
                  <ul className={chase.history}>
                    {dialog.reminders.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
          {remind ? (
            <ChoiceCards
              name={`group-chase-${dialog.uid}`}
              legend={<span className="visually-hidden">{dialog.title}</span>}
              options={[{ value: "remind" as const, label: W.remind, note: remind.line }]}
              value="remind"
              onChange={() => undefined}
              disabled={busy}
            />
          ) : null}
          {remind && untestedNow ? (
            <div className={styles.stack}>
              <p className={styles.note}>{untestedNow}</p>
              <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => void sendTest()}>
                {SEND_ME_A_TEST}
              </HydratedUiButton>
            </div>
          ) : null}
          {said ? (
            <p className={styles.note} role="status">
              {said}
            </p>
          ) : null}
          <p className={styles.note}>{KEEP_THEIR_PLACE}</p>
          {error ? (
            <p className={chase.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.askButtons}>
            <HydratedUiButton type="button" variant="secondary" onClick={dismiss}>
              {W.leave}
            </HydratedUiButton>
            {remind ? (
              <HydratedUiButton type="button" variant="primary" disabled={busy || untestedNow !== null} onClick={() => void press(dismiss)}>
                {chaseButton("remind", dialog.firstName)}
              </HydratedUiButton>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
