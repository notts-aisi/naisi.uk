"use client";

import { useState } from "react";
import ChoiceCards from "@/components/ui/ChoiceCards";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { Input } from "@/components/ui/Input";
import MayReadLine from "@/components/ui/MayReadLine";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { AN_ADMIN_DECIDES, askAbout } from "@/lib/applications/intakes/decide/adminFirstWords";
import type { SentEmailView } from "@/lib/applications/intakes/decide/read";
import type { ChaseDialogView } from "@/lib/applications/intakes/decide/offersChase";
import {
  CHASE_WORDS as W,
  MORE_TIME_CARD_LINE,
  chaseButton,
  moreTimeTold,
  remindedTold,
  withdrawnTestSent,
  withdrawnTold,
  type ChaseChoice,
} from "@/lib/applications/intakes/decide/chaseWords";
import { DECIDE_LIMITS } from "@/lib/applications/intakes/decide/model";
import { DecideError, loadSentOffer, sendTest } from "./decideClient";
import { pressMoreTime, pressRemind, pressWithdraw } from "./chaseClient";
import type { AdminFirst } from "./useAdminFirst";
import styles from "./decide.module.css";
import chase from "./chase.module.css";

/**
 * ONE PERSON HASN'T ANSWERED: the dialog behind each of the three buttons on
 * their Needs you line, opened with that choice picked.
 *
 * The box: when the offer was sent ("Read the email" opens it as it went), the
 * day to reply by and how long ago it was, each reminder and each more time
 * with who and when. Then the three choices as cards, each with its line:
 * Remind (only while the offer has had fewer than three), Give more time
 * (with the new day, from the day after theirs, or from today once theirs has
 * passed or when they have none) and Withdraw the offer (only for an offer
 * that asked for a day to reply by: the reason for the team, typed in the
 * kit's counted box with its limit shown and the quiet line beside it, and
 * the email, from the approved words, to edit before it goes). "Until you
 * choose, the offer stands." Then "Leave it for now" and the main button,
 * which follows the choice and says it emails them.
 *
 * Everything is asked again on the server, which decides; this draws what the
 * Offers view's loader handed it, and nothing here reads the email log.
 *
 * AN ADMIN DECIDES SOME APPLICATIONS ALONE, and a withdrawal changes a
 * decision that was sent. For the intake's lead the dialog waits for the
 * marker's answer (`adminFirst`, asked through the recorded POST that the
 * person's application page asks) before it draws a choice or the main
 * button: "Loading." until then, the read's failure and Try again when it
 * could not be had. With the marker it draws "An admin decides this one."
 * and the admins to ask IN PLACE OF Withdraw; Remind and Give more time,
 * which decide nothing, stay. An admin is answered at once and never shown
 * it. The server refuses such a withdrawal anyway (`decide/withdraw.ts`), and
 * the refusal carries the marker: a press refused because the flag was set
 * after the dialog was drawn turns the dialog to the marker at once
 * (`onAdminFirst`), with nothing picked and no error.
 */

type Props = {
  open: boolean;
  onClose: () => void;
  api: string;
  dialog: ChaseDialogView;
  first: ChaseChoice;
  /** The sentence each press would be refused with for want of its email's test, or null while it is current. */
  untested: { accept: string | null; withdrawn: string | null };
  /** Told what happened, once a press went. */
  onDone: (told: string) => void;
  /** Whether an admin decides this one, for the lead; "clear" for an admin. Until it has come, no choice is drawn. */
  adminFirst?: AdminFirst;
  retryAdminFirst?: () => void;
  /** Told the admins to ask when a withdrawal is refused because an admin decides it: the dialog turns to the marker. */
  onAdminFirst?: (admins: string[]) => void;
};

export default function ChaseDialog({ open, onClose, api, dialog, first, untested, onDone, adminFirst, retryAdminFirst, onAdminFirst }: Props) {
  const [choice, setChoice] = useState<ChaseChoice | null>(first);
  const [day, setDay] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState(dialog.withdraw?.message ?? "");
  const [reading, setReading] = useState<SentEmailView | null>(null);
  const [withdrawTested, setWithdrawTested] = useState(untested.withdrawn === null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Nothing is chosen until the marker's answer has come; with the marker, Withdraw is not offered.
  const answered = adminFirst?.state === "clear" || adminFirst?.state === "marked";
  const decides = adminFirst?.state === "clear";
  const options = [
    ...(dialog.remind ? [{ value: "remind" as const, label: W.remind, note: dialog.remind.line }] : []),
    { value: "more-time" as const, label: W.moreTime, note: MORE_TIME_CARD_LINE },
    ...(dialog.withdraw && decides ? [{ value: "withdraw" as const, label: W.withdraw, note: dialog.withdraw.line }] : []),
  ];
  // The choice, only while it is one of the cards drawn: opened on Withdraw for somebody an admin decides, none is.
  const picked = answered && choice !== null && options.some((option) => option.value === choice) ? choice : null;
  const untestedNow = picked === "withdraw" ? (withdrawTested ? null : untested.withdrawn) : untested.accept;
  const ready =
    untestedNow === null &&
    (picked === "remind" ||
      (picked === "more-time" && day !== "" && day >= dialog.moreTimeFrom) ||
      (picked === "withdraw" && reason.trim() !== "" && message.trim() !== ""));

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (err) {
      // A withdrawal refused because an admin decides it: the dialog turns to the marker, with nothing picked and no error.
      if (err instanceof DecideError && err.adminFirst && onAdminFirst) {
        setChoice(null);
        onAdminFirst(err.adminFirst.admins);
      } else {
        setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function press(dismiss: () => void) {
    if (picked === null) return;
    await run(async () => {
      if (picked === "remind") {
        const done = await pressRemind(api, dialog.uid);
        dismiss();
        onDone(remindedTold(dialog.firstName, done.emailed, done.why));
      } else if (picked === "more-time") {
        const done = await pressMoreTime(api, dialog.uid, day);
        dismiss();
        onDone(moreTimeTold(dialog.firstName, done.replyBy, done.emailed, done.why));
      } else {
        const done = await pressWithdraw(api, dialog.uid, reason, message);
        dismiss();
        onDone(withdrawnTold(dialog.firstName, done.emailed, done.why));
      }
    });
  }

  const reasonId = `chase-reason-${dialog.uid}`;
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
                <HydratedUiButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={chase.inline}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setReading(await loadSentOffer(api, dialog.uid));
                    })
                  }
                >
                  {W.readTheEmail}
                </HydratedUiButton>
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
            {dialog.moreTime.length > 0 ? (
              <div className={chase.boxRow}>
                <dt className={chase.boxTerm}>{W.moreTimeGiven}</dt>
                <dd className={chase.boxValue}>
                  <ul className={chase.history}>
                    {dialog.moreTime.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null}
          </dl>
          {reading ? (
            <div className={styles.previewBox} aria-label={W.readTheEmail}>
              {reading.kept ? (
                <>
                  <strong>{reading.subject}</strong>
                  <span className={styles.keptText}>{reading.text}</span>
                </>
              ) : (
                <>
                  <span className={styles.note}>{reading.note}</span>
                  <strong>{reading.email.subject}</strong>
                  <span className={styles.keptText}>{[reading.email.greeting, reading.email.first, ...reading.email.paragraphs].filter(Boolean).join("\n\n")}</span>
                </>
              )}
            </div>
          ) : null}
          {answered ? (
            <>
              <ChoiceCards
                name={`chase-${dialog.uid}`}
                legend={<span className="visually-hidden">{dialog.title}</span>}
                options={options}
                value={picked}
                onChange={setChoice}
                disabled={busy}
              />
              {picked === "more-time" ? (
                <label className={chase.field}>
                  <span className={chase.label}>{W.newDate}</span>
                  <Input type="date" min={dialog.moreTimeFrom} value={day} disabled={busy} onChange={(event) => setDay(event.target.value)} />
                </label>
              ) : null}
              {picked === "withdraw" && dialog.withdraw ? (
                <div className={styles.stack}>
                  <label className={chase.field}>
                    <span className={chase.label}>{W.reasonLabel}</span>
                    <CountedTextarea
                      rows={3}
                      value={reason}
                      max={DECIDE_LIMITS.withdrawalReason}
                      aria-describedby={`${reasonId}-quiet ${reasonId}-hint`}
                      disabled={busy}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                  <MayReadLine id={`${reasonId}-quiet`} />
                  <p id={`${reasonId}-hint`} className={styles.note}>
                    {W.reasonHint}
                  </p>
                  <p className={styles.eyebrow}>{W.emailTitle}</p>
                  <p className={chase.subject}>
                    <span className={chase.label}>{W.subject}</span> {dialog.withdraw.subject}
                  </p>
                  <label className={chase.field}>
                    <span className={chase.label}>{W.message}</span>
                    <textarea className={chase.textarea} rows={6} value={message} maxLength={DECIDE_LIMITS.message} disabled={busy} onChange={(event) => setMessage(event.target.value)} />
                  </label>
                  {!withdrawTested ? (
                    <div className={styles.stack}>
                      <p className={styles.note}>{untested.withdrawn}</p>
                      <HydratedUiButton
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const went = await sendTest(api, "withdrawn", "me");
                            setWithdrawTested(true);
                            setSaid(withdrawnTestSent(went.sentTo));
                          })
                        }
                      >
                        {W.testFirstButton}
                      </HydratedUiButton>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {picked !== null && picked !== "withdraw" && untested.accept ? <p className={styles.note}>{untested.accept}</p> : null}
              {adminFirst?.state === "marked" ? (
                <Notice tone="warning" title={AN_ADMIN_DECIDES}>
                  {askAbout(adminFirst.admins)}
                </Notice>
              ) : !dialog.withdraw && dialog.withdrawRefusal ? (
                <p className={styles.note}>{dialog.withdrawRefusal}</p>
              ) : null}
            </>
          ) : adminFirst?.state === "failed" ? (
            <div className={styles.stack}>
              <p className={chase.error} role="alert">
                {adminFirst.error}
              </p>
              {retryAdminFirst ? (
                <HydratedUiButton type="button" variant="secondary" onClick={retryAdminFirst}>
                  Try again
                </HydratedUiButton>
              ) : null}
            </div>
          ) : (
            <p className={styles.note}>Loading.</p>
          )}
          <p className={styles.note}>{W.stands}</p>
          {said ? (
            <p className={styles.note} role="status">
              {said}
            </p>
          ) : null}
          {error ? (
            <p className={chase.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.askButtons}>
            <HydratedUiButton type="button" variant="secondary" onClick={dismiss}>
              {W.leave}
            </HydratedUiButton>
            {picked !== null ? (
              <HydratedUiButton type="button" variant={picked === "withdraw" ? "danger" : "primary"} disabled={busy || !ready} onClick={() => void press(dismiss)}>
                {chaseButton(picked, dialog.firstName)}
              </HydratedUiButton>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
