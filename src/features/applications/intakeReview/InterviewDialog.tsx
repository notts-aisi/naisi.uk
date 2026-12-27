"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import OptionRow from "@/components/ui/OptionRow";
import TimeField from "@/components/ui/TimeField";
import { HydratedButton } from "@/components/ui/Hydrated";
import TestToChoice from "@/features/applications/kit/TestToChoice";
import { DECIDE_LIMITS, INTERVIEW_DIALOG as D, NOT_DELIVERED_PREFIX, testFirst } from "@/lib/applications/intakes/decide/model";
import { OUTCOME_KIND_LABEL } from "@/lib/applications/intakes/decide/words";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import { DecideError, inviteToInterview, sendTest } from "./decideClient";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";

/**
 * "INVITE TO INTERVIEW", THE DIALOG IT IS SENT FROM: in person (the decider
 * says where) or remote (they paste a Meet link), a day, a time, the place or
 * the link, and a line to the person. One press decides it and emails the
 * person at once; it never waits in Ready to send. An interview still open,
 * before they have met, is changed in the same dialog, opened with what it
 * says now; the email then says it is a new time.
 *
 * The Interview email has to have been tested for this intake first, as every
 * outcome email does: until it is, the dialog says so and offers the test,
 * and the invitation cannot be pressed. Everything is asked again on the
 * server (`src/lib/applications/intakes/decide/interview.ts`), which is what
 * decides; this only draws what the panel's own read said.
 */

/** What an interview still open says now: the dialog opens with it, to be changed. */
export type InterviewNow = { mode: "in-person" | "remote"; day: string; time: string; place: string; link: string; message: string };

type Props = {
  open: boolean;
  onClose: () => void;
  api: string;
  uid: string;
  /** An interview still open, when this changes it; null for a first invitation. */
  current: InterviewNow | null;
  /** How many sends the panel saw, sent back with the press. */
  seen: number;
  /** The name on their application, for the title. */
  name: string;
  firstName: string;
  /** The Interview email's test is current for this intake. */
  tested: boolean;
  sharedInbox: string | null;
  /** Told what happened, in words, once the invitation went; the panel reads itself again. */
  onSent: (told: string) => void;
  /** After a test went, so the panel reads whether the email is tested now. */
  onTested: (told: string) => void;
  /**
   * The send was refused because an admin decides this one (set since the page was drawn): the dialog closes itself
   * and hands the panel the admins to ask, so it turns to the marker.
   */
  onAdminFirst?: (admins: string[]) => void;
};

export default function InterviewDialog({ open, onClose, api, uid, current, seen, name, firstName, tested, sharedInbox, onSent, onTested, onAdminFirst }: Props) {
  const [mode, setMode] = useState<"in-person" | "remote">(current?.mode ?? "in-person");
  const [day, setDay] = useState(current?.day ?? "");
  const [time, setTime] = useState(current?.time ?? "");
  const [place, setPlace] = useState(current?.place ?? "");
  const [link, setLink] = useState(current?.link ?? "");
  const [message, setMessage] = useState(current?.message ?? "");
  const title = current ? D.changeTitle(name) : D.title(name);
  const [testTo, setTestTo] = useState<TestTo>("me");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const where = mode === "in-person" ? place.trim() : link.trim();
  const ready = tested && day !== "" && time !== "" && where !== "" && message.trim() !== "";

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} ariaLabel={title} width="md" sheet>
      {(dismiss) => (
        <div className={styles.dialog}>
          <h2 className={styles.title}>{title}</h2>
          <fieldset className={styles.modes}>
            <legend className="visually-hidden">{`${D.inPerson} or ${D.remote.toLowerCase()}`}</legend>
            <OptionRow type="radio" name={`interview-mode-${uid}`} checked={mode === "in-person"} onChange={() => setMode("in-person")} description={D.inPersonHint}>
              {D.inPerson}
            </OptionRow>
            <OptionRow type="radio" name={`interview-mode-${uid}`} checked={mode === "remote"} onChange={() => setMode("remote")} description={D.remoteHint}>
              {D.remote}
            </OptionRow>
          </fieldset>
          <div className={styles.dayTime}>
            <label className={review.field}>
              {D.day}
              <input className={review.input} type="date" value={day} onChange={(event) => setDay(event.target.value)} />
            </label>
            <div className={review.field}>
              <span aria-hidden="true">{D.time}</span>
              <TimeField value={time} onChange={setTime} disabled={busy} />
            </div>
          </div>
          {mode === "in-person" ? (
            <label className={review.field}>
              {D.place}
              <input className={review.input} value={place} maxLength={DECIDE_LIMITS.meetingPlace} onChange={(event) => setPlace(event.target.value)} />
            </label>
          ) : (
            <label className={review.field}>
              {D.link}
              <input className={review.input} type="url" inputMode="url" value={link} maxLength={DECIDE_LIMITS.bookingLink} onChange={(event) => setLink(event.target.value)} />
            </label>
          )}
          <label className={review.field}>
            {D.line(firstName)}
            <textarea className={review.textarea} rows={4} value={message} maxLength={DECIDE_LIMITS.message} onChange={(event) => setMessage(event.target.value)} />
          </label>
          <p className={styles.note}>{mode === "in-person" ? D.emailGives : D.emailGivesRemote}</p>
          <p className={styles.note}>{D.pill}</p>
          {current ? <p className={styles.note}>{D.changeNote}</p> : null}
          {!tested ? (
            <div className={styles.stack}>
              <p className={review.note}>{testFirst(OUTCOME_KIND_LABEL.interview)}</p>
              <TestToChoice id={`interview-test-to-${uid}`} value={testTo} onChange={setTestTo} sharedInbox={sharedInbox} disabled={busy} />
              <HydratedButton
                type="button"
                className={styles.outcome}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const went = await sendTest(api, "interview", testTo);
                    onTested(D.testSent(went.sentTo));
                  })
                }
              >
                Send me the {OUTCOME_KIND_LABEL.interview} test
              </HydratedButton>
            </div>
          ) : null}
          {error ? (
            <p className={review.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.askButtons}>
            <HydratedButton type="button" className={styles.outcome} onClick={dismiss}>
              {D.cancel}
            </HydratedButton>
            <HydratedButton
              type="button"
              className={`${styles.confirm} ${styles.wideButton}`}
              disabled={busy || !ready}
              onClick={() =>
                void run(async () => {
                  let done: Awaited<ReturnType<typeof inviteToInterview>>;
                  try {
                    done = await inviteToInterview(api, { uid, mode, day, time, place: mode === "in-person" ? place : "", link: mode === "remote" ? link : "", message, seen });
                  } catch (err) {
                    // Refused because an admin decides this one: closed, and the panel turns to the marker.
                    if (!(err instanceof DecideError) || !err.adminFirst || !onAdminFirst) throw err;
                    dismiss();
                    onAdminFirst(err.adminFirst.admins);
                    return;
                  }
                  dismiss();
                  const what = current ? "Interview changed" : "Invited to interview";
                  onSent(done.emailed ? `${what}, and emailed.` : `${what}. ${NOT_DELIVERED_PREFIX}${done.why ? `: ${done.why}` : ""}.`);
                })
              }
            >
              {current ? D.changeSend(firstName) : D.send(firstName)}
            </HydratedButton>
          </div>
        </div>
      )}
    </Modal>
  );
}
