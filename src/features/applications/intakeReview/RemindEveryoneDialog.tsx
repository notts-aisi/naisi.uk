"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import OptionRow from "@/components/ui/OptionRow";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import type { OffersChaseView } from "@/lib/applications/intakes/decide/offersChase";
import { CHASE_WORDS as W, hoursAgo, peopleCount, remindPeople, remindedEveryoneTold } from "@/lib/applications/intakes/decide/chaseWords";
import { GROUP_TEST_SENT, SEND_ME_A_TEST, WHAT_THEY_GET_BOTH, groupTestDidNotGo } from "@/lib/applications/intakes/decide/groupChaseWords";
import { DecideError } from "./decideClient";
import { pressGroupRemindTest, pressRemindEveryone } from "./chaseClient";
import styles from "./decide.module.css";
import chase from "./chase.module.css";

/**
 * "REMIND EVERYONE WHO HASN'T ANSWERED": last emailed more than 24, 48 or 72
 * hours ago (each with how many it reaches, 48 first), who it reaches with
 * what each was last sent and when (from the offer's own records) and which
 * reminder it will be, how many are left out and why, and what each person
 * gets: their own offer again with the reminder's one line above it, or,
 * for somebody who has not answered about their group, their group email
 * (the list says "The group email" for what they were last sent). While the
 * group email has no current test, the people about their group are left out
 * with a reason and the rest are reminded, and "Send me a test" is offered
 * here: one of them's reminder, to the presser's own address, recorded as a
 * test of the group email, after which the page is drawn again and they are
 * counted. "Remind {n} people" sends the number shown; the server reads
 * everything again and refuses a number that has changed.
 */

type Props = {
  open: boolean;
  onClose: () => void;
  api: string;
  everyone: NonNullable<OffersChaseView["everyone"]>;
  /** The sentence a press is refused with for want of a current test of the Accepted email, while it reaches anybody about their place. */
  untested: string | null;
  onDone: (told: string) => void;
  /** After a test of the group email that went: the page is drawn again, so the windows count the people it frees. */
  onTested: () => void;
};

export default function RemindEveryoneDialog({ open, onClose, api, everyone, untested, onDone, onTested }: Props) {
  const [hours, setHours] = useState<number>(everyone.first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  async function sendTest(uid: string) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const went = await pressGroupRemindTest(api, uid);
      setSaid(went.emailed ? GROUP_TEST_SENT : groupTestDidNotGo(went.why));
      if (went.emailed) onTested();
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }
  const chosen = everyone.windows.find((each) => each.hours === hours) ?? everyone.windows[0];
  const title = W.remindEveryone;
  // Somebody it reaches is reminded about their group: they get the group email. While its test is not current the
  // server leaves them out of the window (with a reason), so it never holds the press. The Accepted email's test is
  // asked only of a press that reaches somebody about their place.
  const aboutGroup = chosen.rows.some((row) => row.group === true);
  const aboutPlace = chosen.rows.some((row) => row.group !== true);
  const untestedNow = aboutPlace ? untested : null;

  return (
    <Modal open={open} onClose={onClose} ariaLabel={title} width="md" sheet>
      {(dismiss) => (
        <div className={styles.dialog}>
          <h2 className={styles.title}>{title}</h2>
          <fieldset className={chase.windows}>
            <legend className={chase.legend}>{W.lastEmailed}</legend>
            {everyone.windows.map((each) => (
              <OptionRow
                key={each.hours}
                type="radio"
                name="remind-everyone-hours"
                checked={hours === each.hours}
                disabled={busy}
                onChange={() => setHours(each.hours)}
                description={peopleCount(each.count)}
              >
                {hoursAgo(each.hours)}
              </OptionRow>
            ))}
          </fieldset>
          {chosen.rows.length > 0 ? (
            <div className={chase.tableScroll}>
              <table className={chase.table}>
                <thead>
                  <tr>
                    <th scope="col">{W.whoGetsIt}</th>
                    <th scope="col">{W.lastSent}</th>
                    <th scope="col">{W.when}</th>
                    <th scope="col">{W.thisWillBe}</th>
                  </tr>
                </thead>
                <tbody>
                  {chosen.rows.map((row) => (
                    <tr key={row.uid}>
                      <td>{row.name}</td>
                      <td>{row.lastSent}</td>
                      <td>{row.when ?? ""}</td>
                      <td>{row.nth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.note}>{W.nobodyToRemind}</p>
          )}
          {chosen.leftOut ? (
            <p className={chase.leftOut}>
              <strong>{chosen.leftOut.lead}</strong> {chosen.leftOut.reasons}
            </p>
          ) : null}
          <p className={styles.note}>{aboutGroup ? WHAT_THEY_GET_BOTH : W.whatTheyGet}</p>
          <p className={styles.note}>{W.ownPage}</p>
          {untestedNow ? <p className={styles.note}>{untestedNow}</p> : null}
          {everyone.groupTest ? (
            <div className={styles.stack}>
              <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => void sendTest(everyone.groupTest!.uid)}>
                {SEND_ME_A_TEST}
              </HydratedUiButton>
            </div>
          ) : null}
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
              {W.cancel}
            </HydratedUiButton>
            <HydratedUiButton
              type="button"
              disabled={busy || chosen.count === 0 || untestedNow !== null}
              onClick={() => {
                setBusy(true);
                setError(null);
                pressRemindEveryone(api, chosen.hours, chosen.count).then(
                  (done) => {
                    setBusy(false);
                    dismiss();
                    onDone(remindedEveryoneTold(done));
                  },
                  (err) => {
                    setBusy(false);
                    setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
                  },
                );
              }}
            >
              {remindPeople(chosen.count)}
            </HydratedUiButton>
          </div>
        </div>
      )}
    </Modal>
  );
}
