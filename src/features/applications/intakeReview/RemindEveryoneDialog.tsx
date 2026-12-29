"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import OptionRow from "@/components/ui/OptionRow";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import type { OffersChaseView } from "@/lib/applications/intakes/decide/offersChase";
import { CHASE_WORDS as W, hoursAgo, peopleCount, remindPeople, remindedEveryoneTold } from "@/lib/applications/intakes/decide/chaseWords";
import { DecideError } from "./decideClient";
import { pressRemindEveryone } from "./chaseClient";
import styles from "./decide.module.css";
import chase from "./chase.module.css";

/**
 * "REMIND EVERYONE WHO HASN'T ANSWERED": last emailed more than 24, 48 or 72
 * hours ago (each with how many it reaches, 48 first), who it reaches with
 * what each was last sent and when (from the offer's own records) and which
 * reminder it will be, how many are left out and why, and what each person
 * gets: their own offer again with the reminder's one line above it. "Remind
 * {n} people" sends the number shown; the server reads everything again and
 * refuses a number that has changed.
 */

type Props = {
  open: boolean;
  onClose: () => void;
  api: string;
  everyone: NonNullable<OffersChaseView["everyone"]>;
  untested: string | null;
  onDone: (told: string) => void;
};

export default function RemindEveryoneDialog({ open, onClose, api, everyone, untested, onDone }: Props) {
  const [hours, setHours] = useState<number>(everyone.first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = everyone.windows.find((each) => each.hours === hours) ?? everyone.windows[0];
  const title = W.remindEveryone;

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
          <p className={styles.note}>{W.whatTheyGet}</p>
          <p className={styles.note}>{W.ownPage}</p>
          {untested ? <p className={styles.note}>{untested}</p> : null}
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
              disabled={busy || chosen.count === 0 || untested !== null}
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
