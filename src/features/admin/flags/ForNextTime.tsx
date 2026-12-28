"use client";

import { useEffect, useId, useState } from "react";
import AdminsOnly from "@/components/ui/AdminsOnly";
import Button from "@/components/ui/Button";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { Field, Input } from "@/components/ui/Input";
import MayReadLine from "@/components/ui/MayReadLine";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { CONDUCT_FLAG_FIELD_LIMITS, FLAG_KINDS, FLAG_KIND_WORDS, FLAG_WORDS, type FlagKind } from "@/lib/firestore/memberConductFlags";
import { BAR_FOOT, CHOOSE_PEOPLE, PERSONAL_DATA_LINE_SEVERAL, SEVERAL_MOST, chosenNames, chosenWords, flagButton, reasonLabel } from "./courseFlagWords";
import { PERSONAL_DATA_LINE } from "./FlagForm";
import { flagSeveral, readChoices } from "./flagCalls";
import styles from "./ForNextTime.module.css";

/**
 * "FOR NEXT TIME": FLAG SEVERAL PEOPLE OF A FINISHED COURSE AT ONCE, for an
 * admin, on the People tab of a course that is over. Drawn while anybody is
 * ticked, at the foot of the window: who is chosen and Clear; the three
 * kinds; one reason for all of them, with the form's line about personal data
 * and the quiet line by it; the day to look again (a term ahead unless
 * changed); and the button, which says how many people it flags. Nobody is
 * emailed, and each flag is about this course. Past fifty ticks the button is
 * shut, with the route's own sentence beside it.
 *
 * It writes through the several-people route, which answers how many were
 * flagged and nothing of any flag, and reads nothing back itself: the tab
 * reads its column again, another recorded opening. A press that stops part
 * way hands back the people it dealt with first (`onStopped`) to be unticked;
 * the rest stay ticked with the kind, the reason and the day as typed, so a
 * second press of the same bar after a stop flags nobody twice (a write whose
 * answer was lost, or two presses at once from two places, can still double
 * one, as at every door that sets a flag).
 */
export default function ForNextTimeBar({
  roundId,
  programmeId,
  chosen,
  onClear,
  onFlagged,
  onStopped,
}: {
  roundId: string;
  programmeId: string;
  /** The people ticked, in the tab's order. */
  chosen: readonly { uid: string; firstName: string }[];
  onClear: () => void;
  /** After a press lands: how many were flagged and how many not. */
  onFlagged: (added: number, notAdded: number) => void;
  /** After a press that stopped part way: the people it dealt with before it stopped, the first of those sent. */
  onStopped: (done: string[]) => void;
}) {
  const ids = useId();
  const n = chosen.length;
  const tooMany = n > SEVERAL_MOST;
  const [kind, setKind] = useState<FlagKind | "">("");
  const [reason, setReason] = useState("");
  const [lookAgainOn, setLookAgainOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The day a new flag is looked at again unless the admin changes it: a term ahead.
  useEffect(() => {
    let live = true;
    readChoices()
      .then((read) => {
        if (live) setLookAgainOn((day) => day || read.lookAgainOn);
      })
      .catch(() => {
        // The day is the admin's to choose; the press asks for one when none is there.
      });
    return () => {
      live = false;
    };
  }, []);

  async function submit() {
    setProblem(null);
    if (tooMany) return setProblem(CHOOSE_PEOPLE);
    if (!kind) return setProblem(FLAG_WORDS.kind);
    if (!reason.trim()) return setProblem(FLAG_WORDS.reason);
    if (!lookAgainOn) return setProblem(FLAG_WORDS.day);
    setBusy(true);
    const outcome = await flagSeveral(roundId, programmeId, { uids: chosen.map((person) => person.uid), kind, reason, lookAgainOn });
    setBusy(false);
    if (outcome.ok) {
      setKind("");
      setReason("");
      onFlagged(outcome.added, outcome.notAdded);
      return;
    }
    // Stopped part way: those it dealt with are unticked; the rest stay ticked, with what was typed, for a second press.
    if (outcome.done.length > 0) onStopped(outcome.done);
    setProblem(outcome.problem);
  }

  const reasonId = `${ids}-reason`;
  const personal = `${ids}-personal`;
  const mayRead = `${ids}-may-read`;
  const limit = `${ids}-limit`;

  return (
    <section className={styles.bar} aria-labelledby={`${ids}-chosen`}>
      <div className={styles.head}>
        <p id={`${ids}-chosen`} className={styles.chosen}>
          <strong>{chosenWords(n)}</strong>
          <span className={styles.names}>{chosenNames(chosen.map((person) => person.firstName))}</span>
        </p>
        <button type="button" className={styles.clear} onClick={onClear} disabled={busy}>
          Clear
        </button>
        <span className={styles.kinds}>
          <AdminsOnly />
          <SegmentedControl<FlagKind | "">
            value={kind}
            onChange={setKind}
            options={FLAG_KINDS.map((each) => ({ value: each, label: FLAG_KIND_WORDS[each] }))}
            ariaLabel="What the flags say"
            disabled={busy}
            touch
          />
        </span>
      </div>

      <div className={styles.body}>
        <div className={styles.reason}>
          <label htmlFor={reasonId} className={styles.label}>
            {reasonLabel(n)}
          </label>
          <CountedTextarea
            id={reasonId}
            value={reason}
            max={CONDUCT_FLAG_FIELD_LIMITS.reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            disabled={busy}
            aria-describedby={`${personal} ${mayRead}`}
          />
          <p id={personal} className={styles.quiet}>
            {n === 1 ? PERSONAL_DATA_LINE : PERSONAL_DATA_LINE_SEVERAL}
          </p>
          <MayReadLine id={mayRead} />
        </div>
        <div className={styles.side}>
          <Field id={`${ids}-day`} label="Look again on">
            <Input id={`${ids}-day`} type="date" value={lookAgainOn} onChange={(event) => setLookAgainOn(event.target.value)} disabled={busy} />
          </Field>
          <Button onClick={() => void submit()} disabled={busy || tooMany} aria-describedby={tooMany ? limit : undefined}>
            {busy ? "Flagging…" : flagButton(n)}
          </Button>
          {tooMany ? (
            <p id={limit} className={styles.problem}>
              {CHOOSE_PEOPLE}
            </p>
          ) : null}
          <p className={styles.quiet}>{BAR_FOOT}</p>
        </div>
      </div>

      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
