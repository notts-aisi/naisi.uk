"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Button from "@/components/ui/Button";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { Field, Input } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import { useHydrated } from "@/hooks/useHydrated";
import { ALREADY_OFF_COURSE, surveyStartsOn, type IntakeSheet, type TakeOffFlagKind, type TakeOffHow } from "@/lib/courses/takeOff/intakeWords";
import { ALREADY_OFF, ASKING, LINE_LIMIT, OFF_BUT_EMAILS_UNSURE, TAKING_OFF, type TakeOffSheet as SheetWords } from "@/lib/courses/takeOff/words";
import styles from "./TakeOffSheet.module.css";

/**
 * TAKE SOMEBODY OFF THE RUN, AS A QUESTION: a sheet rising from the bottom on
 * a phone, a dialog wider, in place of the browser's own confirmation. Both
 * boards open it (the card's menu on People in groups, and Remove on the
 * older allocation board), so there is one question however somebody is
 * taken off.
 *
 * Everything it says is the route's (`POST
 * /api/courses/runs/[runId]/enrolments/[uid]/remove`): asked with
 * `preview: true` when the sheet opens, then pressed with the count of emails
 * it showed and the line typed for the person. A count that changed in
 * between comes back as a 409 with the new one, and the sheet asks again
 * before anybody can press. Nothing here decides who is emailed.
 *
 * Course run on a programme's Settings opens it too, for somebody who gave
 * their place back: the same question. With `closeRow` (which Course run
 * sends only when `COURSE_RUN_CLOSES_THE_ROW` is on, and it is off) the
 * route would close their row on the run's own list in the same act.
 *
 * AN INTAKE'S COURSE (the question's answer carries `intake`, which the
 * route hands for a run an intake names and for no other): the same sheet,
 * wider, asks which it is ("has left", their choice; "We're taking them
 * off", ours), says what happens and who is told, takes the line for the
 * person and the team's reason (needed, with the quiet line by it), whether
 * to send the leaving survey (starting on Send for "has left" and on Don't
 * for "taking off", until whoever presses chooses), and for an admin alone
 * the flag. The press stays shut until a choice and a reason are given. On
 * every other run it is the question it always was, word for word.
 *
 * THE DONE STATE, for a door that keeps the sheet open after the press
 * (`said`, which only the person page's door hands it): the route's sentence
 * and one Close, and nothing else, until it is closed. Every other door
 * closes the sheet itself when the press goes, as it always has.
 *
 * It draws with what it always drew with (the kit's Modal, Button and
 * fields, and its own stylesheet): its choices are real radios in rows of
 * its own, and the quiet line and "Admins only" are the route's words, so
 * every page that opens it loads nothing new.
 */

/** `closesRow`: Course run's one sentence more, only when it closes the row. `intake`: an intake's parts, on its run alone. */
type Preview = { emails: number; sheet: SheetWords; limit: string | null; closesRow?: string; intake?: IntakeSheet };

/** What a press that did not go through says, when the route said nothing. */
const UNKNOWN = "That didn’t go through. Reload the page and try again.";

/** The quiet button before anything is shown, and the one button of the done state. */
const CLOSE = "Close";

/** The flag's three cards, "No flag" among them. */
type FlagChoice = TakeOffFlagKind | "none";

export default function TakeOffSheet({
  runId,
  uid,
  onClose,
  onDone,
  closeRow = false,
  said = null,
}: {
  runId: string;
  uid: string;
  /** Course run's take-off of somebody who gave their place back: their row on the run's list is closed with it. */
  closeRow?: boolean;
  onClose: () => void;
  /** The press went: what it came to, in the route's sentence. */
  onDone: (said: string) => void;
  /** What the press came to, from a door that keeps the sheet open on it until it is closed: the done state. */
  said?: string | null;
}) {
  const hydrated = useHydrated();
  const boxId = useId();
  const [nonce, setNonce] = useState(0);
  const [answered, setAnswered] = useState<{ nonce: number; preview: Preview | null; problem: string | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pressing, setPressing] = useState(false);
  const [line, setLine] = useState("");
  // An intake's course: which it is, why, the survey (null follows which it is until chosen) and an admin's flag.
  const [how, setHow] = useState<TakeOffHow | null>(null);
  const [reason, setReason] = useState("");
  const [survey, setSurvey] = useState<boolean | null>(null);
  const [flagKind, setFlagKind] = useState<FlagChoice>("none");
  const [lookAgainOn, setLookAgainOn] = useState<string | null>(null);
  const [different, setDifferent] = useState(false);
  const [flagReason, setFlagReason] = useState("");
  const base = `/api/courses/runs/${encodeURIComponent(runId)}/enrolments/${encodeURIComponent(uid)}`;

  // Ask what a press would do when the sheet opens, and again (`nonce`) after
  // a press whose count had changed. An answer to a question no longer asked
  // is dropped.
  useEffect(() => {
    let stale = false;
    const asked = nonce;
    void (async () => {
      let next: { nonce: number; preview: Preview | null; problem: string | null };
      try {
        const response = await fetch(`${base}/remove`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preview: true, ...(closeRow ? { closeRow } : {}) }) });
        const body = (await response.json().catch(() => null)) as { ok?: boolean; preview?: Preview; error?: string } | null;
        next =
          response.ok && body?.preview?.sheet
            ? { nonce: asked, preview: body.preview, problem: null }
            : { nonce: asked, preview: null, problem: body?.error ?? UNKNOWN };
      } catch {
        next = { nonce: asked, preview: null, problem: UNKNOWN };
      }
      if (!stale) setAnswered(next);
    })();
    return () => {
      stale = true;
    };
  }, [base, nonce, closeRow]);

  const loading = answered?.nonce !== nonce;
  const preview = loading ? null : (answered?.preview ?? null);
  const shownProblem = problem ?? (loading ? null : (answered?.problem ?? null));
  const intake = preview?.intake ?? null;
  // Whether the leaving survey goes: never while it cannot; otherwise the presser's choice, or the first choice's.
  const surveyOn = intake !== null && intake.survey.open && (survey ?? surveyStartsOn(how, intake.survey.open));
  const flag = intake?.flag ?? null;
  const flagDay = lookAgainOn ?? flag?.lookAgainOn ?? "";
  const flagSet = flag !== null && flagKind !== "none";

  async function press() {
    if (!preview) return;
    setPressing(true);
    setProblem(null);
    try {
      const response = await fetch(`${base}/remove`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emails: preview.emails,
          ...(line.trim() ? { line: line.trim() } : {}),
          ...(closeRow ? { closeRow } : {}),
          ...(intake
            ? {
                how,
                reason: reason.trim(),
                survey: surveyOn,
                ...(flagSet ? { flag: { kind: flagKind, lookAgainOn: flagDay, ...(different ? { reason: flagReason.trim() } : {}) } } : {}),
              }
            : {}),
        }),
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; said?: string; error?: string } | null;
      if (response.ok && body?.ok) {
        onDone(body.said ?? "");
        return;
      }
      // A press refused for a reason the route said: say it, and after a 409
      // (the count changed while the sheet was open) ask again before anybody
      // can press. A press that did not answer is looked at again.
      if (response.status < 500 && body?.error) {
        setProblem(body.error);
        if (response.status === 409) setNonce((n) => n + 1);
        return;
      }
      await afterNoAnswer();
    } catch {
      await afterNoAnswer();
    } finally {
      setPressing(false);
    }
  }

  /**
   * A press that did not answer: the removal may have been written and the
   * server stopped before its emails. Asked again, a person already off the
   * run is said as such, with the emails unsure; anything else is the
   * general sentence.
   */
  async function afterNoAnswer() {
    try {
      const response = await fetch(`${base}/remove`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preview: true, ...(closeRow ? { closeRow } : {}) }) });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (response.status === 409 && (body?.error === ALREADY_OFF || body?.error === ALREADY_OFF_COURSE)) {
        onDone(OFF_BUT_EMAILS_UNSURE);
        return;
      }
    } catch {
      // Nothing more is known: the general sentence below.
    }
    setProblem(UNKNOWN);
  }

  const sheet = preview?.sheet ?? null;
  // The done state (see the note at the top): the route's sentence and Close, in place of the question's parts.
  const finished = said !== null;
  const asked = finished ? null : sheet;
  // An intake's press waits for which it is and the team's reason, and a different flag reason once asked for.
  const unanswered = intake !== null && (how === null || !reason.trim() || (flagSet && (!flagDay || (different && !flagReason.trim()))));
  const off = !hydrated || pressing || !preview || preview.limit !== null || unanswered;

  return (
    <Modal open onClose={onClose} ariaLabel={sheet?.title ?? ASKING} width={intake ? "lg" : "sm"} sheet>
      {(dismiss) => (
        <section className={styles.sheet} aria-labelledby={`${boxId}-title`}>
          <h2 id={`${boxId}-title`} className={styles.title}>
            {sheet?.title ?? ASKING}
          </h2>
          {finished && (
            <p className={styles.line} role="status">
              {said}
            </p>
          )}
          {asked && !intake && (
            <>
              <p className={styles.line}>{asked.seat}</p>
              {preview?.closesRow && <p className={styles.line}>{preview.closesRow}</p>}
              <p className={styles.line}>{asked.emailed}</p>
              {asked.box && (
                <Field id={`${boxId}-line`} label={asked.box.label} hint={asked.box.hint}>
                  <Input
                    id={`${boxId}-line`}
                    value={line}
                    maxLength={LINE_LIMIT}
                    disabled={pressing}
                    onChange={(event) => setLine(event.target.value)}
                  />
                </Field>
              )}
            </>
          )}
          {asked && intake && (
            <IntakeQuestion
              intake={intake}
              boxId={boxId}
              title={asked.title}
              disabled={pressing}
              how={how}
              onHow={setHow}
              line={line}
              onLine={setLine}
              reason={reason}
              onReason={setReason}
              surveyOn={surveyOn}
              onSurvey={setSurvey}
              flagKind={flagKind}
              onFlagKind={setFlagKind}
              flagDay={flagDay}
              onFlagDay={setLookAgainOn}
              different={different}
              onDifferent={() => setDifferent(true)}
              flagReason={flagReason}
              onFlagReason={setFlagReason}
            />
          )}
          {!finished && preview?.limit && (
            <p className={styles.problem} role="status">
              {preview.limit}
            </p>
          )}
          {!finished && shownProblem && (
            <p className={styles.problem} role="status">
              {shownProblem}
            </p>
          )}
          <div className={styles.actions}>
            <Button type="button" variant="secondary" onClick={dismiss} disabled={pressing}>
              {finished ? CLOSE : (intake?.keep ?? sheet?.keep ?? CLOSE)}
            </Button>
            {asked && (
              <Button type="button" variant="danger" onClick={() => void press()} disabled={off}>
                {pressing ? TAKING_OFF : asked.go}
              </Button>
            )}
          </div>
        </section>
      )}
    </Modal>
  );
}

/**
 * One of a few, as rows: a real radio with its whole row as the target, its
 * words and a muted second line, the row marked when chosen. A row that
 * cannot be chosen says so by being shut, never by colour alone.
 */
function Choices<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  disabled,
  columns = 1,
  note,
}: {
  name: string;
  legend: ReactNode;
  options: ReadonlyArray<{ value: T; label: string; note: string | null; shut?: boolean }>;
  value: T | null;
  onChange: (value: T) => void;
  disabled: boolean;
  columns?: 1 | 2 | 3;
  note?: string | null;
}) {
  return (
    <fieldset className={styles.choices} aria-describedby={note ? `${name}-note` : undefined}>
      <legend className={styles.partTitle}>{legend}</legend>
      <div className={styles.choiceRows} data-columns={columns}>
        {options.map((option) => (
          <label key={option.value} className={`${styles.choice} ${value === option.value ? styles.chosen : ""}`}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              disabled={disabled || option.shut === true}
              className={styles.radio}
            />
            <span className={styles.choiceText}>
              <span>{option.label}</span>
              {option.note ? <span className={styles.choiceNote}>{option.note}</span> : null}
            </span>
          </label>
        ))}
      </div>
      {note ? (
        <p id={`${name}-note`} className={styles.hint}>
          {note}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * AN INTAKE'S PARTS OF THE QUESTION, drawn from what the route said
 * (`intake`) and the choices made so far: which it is, what happens, who is
 * told, the line for the person, the team's reason with the quiet line by
 * it, the leaving survey, and for an admin the flag with its own lines.
 * Holds no state of its own, so a page or a test draws it as it stands.
 */
export function IntakeQuestion({
  intake,
  boxId,
  title,
  disabled,
  how,
  onHow,
  line,
  onLine,
  reason,
  onReason,
  surveyOn,
  onSurvey,
  flagKind,
  onFlagKind,
  flagDay,
  onFlagDay,
  different,
  onDifferent,
  flagReason,
  onFlagReason,
}: {
  intake: IntakeSheet;
  boxId: string;
  title: string;
  disabled: boolean;
  how: TakeOffHow | null;
  onHow: (how: TakeOffHow) => void;
  line: string;
  onLine: (line: string) => void;
  reason: string;
  onReason: (reason: string) => void;
  surveyOn: boolean;
  onSurvey: (on: boolean) => void;
  flagKind: FlagChoice;
  onFlagKind: (kind: FlagChoice) => void;
  flagDay: string;
  onFlagDay: (day: string) => void;
  different: boolean;
  onDifferent: () => void;
  flagReason: string;
  onFlagReason: (reason: string) => void;
}) {
  const flag = intake.flag ?? null;
  const flagSet = flag !== null && flagKind !== "none";
  return (
    <>
      <Choices
        name={`${boxId}-how`}
        legend={<span className="visually-hidden">{title}</span>}
        options={intake.choices}
        value={how}
        onChange={onHow}
        columns={2}
        disabled={disabled}
      />
      <div className={styles.columns}>
        <div className={styles.column}>
          <div className={styles.part}>
            <h3 className={styles.partTitle}>{intake.happensTitle}</h3>
            <ul className={styles.lines}>
              {intake.happens.map((each) => (
                <li key={each}>{each}</li>
              ))}
            </ul>
          </div>
          <div className={styles.part}>
            <h3 className={styles.partTitle}>{intake.toldTitle}</h3>
            <p className={styles.line}>{intake.told}</p>
          </div>
          {intake.box && (
            <Field id={`${boxId}-line`} label={intake.box.label} hint={intake.box.hint}>
              <Input id={`${boxId}-line`} value={line} maxLength={LINE_LIMIT} disabled={disabled} onChange={(event) => onLine(event.target.value)} />
            </Field>
          )}
        </div>
        <div className={styles.column}>
          <div className={styles.part}>
            <label htmlFor={`${boxId}-reason`} className={styles.partTitle}>
              {intake.reason.label}
            </label>
            <CountedTextarea
              id={`${boxId}-reason`}
              value={reason}
              max={intake.reason.limit}
              rows={3}
              disabled={disabled}
              required
              aria-describedby={`${boxId}-reason-hint ${boxId}-reason-may`}
              onChange={(event) => onReason(event.target.value)}
            />
            <p id={`${boxId}-reason-hint`} className={styles.hint}>
              {intake.reason.hint}
            </p>
            <p id={`${boxId}-reason-may`} className={styles.mayRead}>
              {intake.reason.mayRead}
            </p>
          </div>
          <Choices
            name={`${boxId}-survey`}
            legend={intake.survey.legend}
            options={[
              { value: "send", label: intake.survey.send.label, note: intake.survey.send.note, shut: !intake.survey.open },
              { value: "dont", label: intake.survey.dont.label, note: null },
            ]}
            value={surveyOn ? "send" : "dont"}
            onChange={(value) => onSurvey(value === "send")}
            note={intake.survey.shut}
            disabled={disabled}
          />
        </div>
      </div>
      {flag && (
        <div className={`${styles.part} ${styles.flag}`}>
          <Choices
            name={`${boxId}-flag`}
            legend={
              <span className={styles.flagHead}>
                <span>{flag.heading}</span>
                <span className={styles.adminsOnly}>{flag.adminsOnly}</span>
              </span>
            }
            options={flag.kinds}
            value={flagKind}
            onChange={onFlagKind}
            columns={3}
            disabled={disabled}
          />
          {flagSet && (
            <>
              <Field id={`${boxId}-day`} label={flag.lookAgainLabel}>
                <Input id={`${boxId}-day`} type="date" value={flagDay} disabled={disabled} onChange={(event) => onFlagDay(event.target.value)} />
              </Field>
              {!different && (
                <p className={styles.hint}>
                  {flag.copies}{" "}
                  <button type="button" className={styles.textButton} onClick={onDifferent} disabled={disabled}>
                    {flag.different}
                  </button>
                </p>
              )}
              {different && (
                <div className={styles.part}>
                  <label htmlFor={`${boxId}-flag-reason`} className={styles.partTitle}>
                    {flag.differentLabel}
                  </label>
                  <CountedTextarea
                    id={`${boxId}-flag-reason`}
                    value={flagReason}
                    max={flag.limit}
                    rows={3}
                    disabled={disabled}
                    aria-describedby={`${boxId}-flag-may ${boxId}-flag-personal`}
                    onChange={(event) => onFlagReason(event.target.value)}
                  />
                  <p id={`${boxId}-flag-may`} className={styles.mayRead}>
                    {flag.mayRead}
                  </p>
                </div>
              )}
              <p id={`${boxId}-flag-personal`} className={styles.hint}>
                {flag.personal}
              </p>
            </>
          )}
        </div>
      )}
    </>
  );
}
