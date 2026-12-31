"use client";

import { useEffect, useId, useMemo, useState } from "react";
import AdminsOnly from "@/components/ui/AdminsOnly";
import Button from "@/components/ui/Button";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { Field, Input } from "@/components/ui/Input";
import MayReadLine from "@/components/ui/MayReadLine";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import OptionRow from "@/components/ui/OptionRow";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import {
  CONDUCT_FLAG_FIELD_LIMITS,
  FLAG_KINDS,
  FLAG_KIND_MEANS,
  FLAG_KIND_WORDS,
  FLAG_WORDS,
  type FlagAbout,
  type FlagEntryView,
  type FlagKind,
} from "@/lib/firestore/memberConductFlags";
import { addFlag, changeFlag, readChoices, type CourseChoice, type FlagChangeBody, type FlagChoices } from "./flagCalls";
import styles from "./FlagForm.module.css";

/** The form's line by the reason box, as the privacy policy asks of anyone adding to a record. */
export const PERSONAL_DATA_LINE =
  "This is personal data about a named person, and they can ask to see it. Leave out health information and allegations of crimes.";

/**
 * Where a NEW flag starts, for a screen that opens the form from something an
 * admin is deciding: the kind chosen, the course it is about (by its course
 * record, chosen once the courses are read, when one of them is it) and the
 * reason's words, each for the admin to change or finish. Nothing is saved
 * until they press Add the flag. Ignored when changing a flag.
 *
 * `kindHeld`: the form offers that kind alone, so what is saved is that
 * kind (a screen that settles something on the strength of the kind saved).
 * The other kinds stay on the record's own form.
 */
export type FlagStart = { kind: FlagKind; runId: string | null; reason: string; kindHeld?: boolean };

/** What a save wrote, handed to `onSaved` once the flag route has answered that it saved. */
export type FlagSaved = { kind: FlagKind };

/** The kinds the form offers: the started kind alone for a new flag whose kind is held, else all three. */
export function kindsOffered(entry: FlagEntryView | null, start: FlagStart | null | undefined): readonly FlagKind[] {
  return !entry && start?.kindHeld ? [start.kind] : FLAG_KINDS;
}

/** The option for the course whose record is `runId`, or "" when no course offered is it. */
export function courseChoiceFor(courses: readonly CourseChoice[], runId: string | null): string {
  const course = runId ? courses.find((each) => each.runId === runId) : undefined;
  return course ? `course:${course.termId}:${course.intakeId}` : "";
}

type Props = {
  open: boolean;
  onClose: () => void;
  uid: string;
  /** The person's name as the heading says it: "Flag <name>". */
  name: string;
  /** What the reason's hint calls them: "as you would say it to <first name>". */
  firstName: string;
  /** Null to add a flag; a flag to change it. */
  entry: FlagEntryView | null;
  /** After a write lands, with the kind it saved: the card reads the record back through its opening. */
  onSaved: (saved: FlagSaved) => void;
  /** Where a new flag starts (`FlagStart`); left out, the form opens empty, as it always has. */
  start?: FlagStart;
};

const OTHER = "other";
const CURRENT = "current";

/** The select's value for what a flag is about. */
function aboutValue(about: FlagAbout): string {
  if (about.kind === "course") return `course:${about.termId}:${about.intakeId}`;
  if (about.kind === "event") return `event:${about.eventId}`;
  return OTHER;
}

/**
 * ADD A FLAG, OR CHANGE ONE, in a dialog over a person's record: what it
 * says (three kinds, each with what it does), what it is about (a course, an
 * event or something else), the day to look at it again, and the reason.
 * Beside the reason, what the form asks of anybody writing one: it is
 * personal data the person can ask to see, with no health information and no
 * allegation of a crime, and it is written as if they may read it. Nobody is
 * emailed.
 *
 * It writes and reads nothing of the record: the route answers `{ ok, id }`,
 * and the card reads the record back through its opening.
 */
export default function FlagForm({ open, onClose, uid, name, firstName, entry, onSaved, start }: Props) {
  const ids = useId();
  // Only a new flag starts anywhere: a flag being changed opens as it is.
  const begin = entry ? null : (start ?? null);
  const beginRunId = begin?.runId ?? null;
  // A held kind is the only one offered, and the only one a save sends.
  const offered = kindsOffered(entry, begin);
  const heldKind = begin?.kindHeld ? begin.kind : null;
  const [choices, setChoices] = useState<FlagChoices | null>(null);
  const [choicesProblem, setChoicesProblem] = useState<string | null>(null);
  const [kind, setKind] = useState<FlagKind | null>(entry?.kind ?? begin?.kind ?? null);
  const [about, setAbout] = useState<string>(entry ? (entry.about.kind === "other" ? OTHER : CURRENT) : "");
  const [otherLabel, setOtherLabel] = useState(entry?.about.kind === "other" ? entry.about.label : "");
  const [lookAgainOn, setLookAgainOn] = useState(entry?.lookAgainOn ?? "");
  const [reason, setReason] = useState(entry?.reason ?? begin?.reason ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    readChoices()
      .then((read) => {
        if (cancelled) return;
        setChoices(read);
        // A new flag is looked at again a term ahead unless the admin changes it.
        if (!entry) setLookAgainOn((day) => day || read.lookAgainOn);
        // A new flag that starts about a course: that course, once it is among those offered, unless the admin chose first.
        const startsAbout = entry ? "" : courseChoiceFor(read.courses, beginRunId);
        if (startsAbout) setAbout((chosen) => chosen || startsAbout);
      })
      .catch((err: unknown) => {
        if (!cancelled) setChoicesProblem(err instanceof Error ? err.message : "Could not read the courses and events.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, entry, beginRunId]);

  const options = useMemo<ResponsiveSelectOption[]>(() => {
    const out: ResponsiveSelectOption[] = [];
    if (!entry) out.push({ value: "", label: "Choose what it is about", disabled: true });
    if (entry && entry.about.kind !== "other") out.push({ value: CURRENT, label: entry.about.label });
    const current = entry ? aboutValue(entry.about) : "";
    for (const course of choices?.courses ?? []) {
      const value = `course:${course.termId}:${course.intakeId}`;
      if (value !== current) out.push({ value, label: course.label });
    }
    for (const event of choices?.events ?? []) {
      const value = `event:${event.eventId}`;
      if (value !== current) out.push({ value, label: event.label });
    }
    out.push({ value: OTHER, label: "Something else" });
    return out;
  }, [choices, entry]);

  /** What the chosen option says a flag is about, or null while nothing is chosen. */
  function chosenAbout(): FlagAbout | null {
    if (about === CURRENT && entry) return entry.about;
    if (about === OTHER) return otherLabel.trim() ? { kind: "other", label: otherLabel.trim() } : null;
    if (about.startsWith("course:")) {
      const course = choices?.courses.find((each) => `course:${each.termId}:${each.intakeId}` === about);
      return course
        ? { kind: "course", termId: course.termId, intakeId: course.intakeId, courseId: course.courseId, runId: course.runId, label: course.label }
        : null;
    }
    if (about.startsWith("event:")) {
      const event = choices?.events.find((each) => `event:${each.eventId}` === about);
      return event ? { kind: "event", eventId: event.eventId, label: event.label } : null;
    }
    return null;
  }

  /** A change that leaves what the flag is about as it was: nothing to check and nothing to send. */
  const aboutKept =
    entry !== null &&
    (about === CURRENT || (about === OTHER && entry.about.kind === "other" && otherLabel.trim() === entry.about.label));

  async function submit() {
    setProblem(null);
    const sending = heldKind ?? kind;
    if (!sending) return setProblem(FLAG_WORDS.kind);
    const chosen = aboutKept ? null : chosenAbout();
    if (!aboutKept && !chosen) return setProblem(FLAG_WORDS.about);
    if (!reason.trim()) return setProblem(FLAG_WORDS.reason);
    if (!lookAgainOn) return setProblem(FLAG_WORDS.day);
    setBusy(true);
    try {
      if (!entry) {
        if (!chosen) return setProblem(FLAG_WORDS.about);
        await addFlag(uid, { kind: sending, about: chosen, reason, lookAgainOn });
      } else {
        const change: FlagChangeBody = {};
        if (sending !== entry.kind) change.kind = sending;
        if (chosen) change.about = chosen;
        if (reason.trim() !== entry.reason) change.reason = reason;
        if (lookAgainOn !== entry.lookAgainOn) change.lookAgainOn = lookAgainOn;
        if (Object.keys(change).length > 0) await changeFlag(uid, entry.id, change);
      }
      // Only here, once the route has answered that it saved: what it saved.
      onSaved({ kind: sending });
      onClose();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "That did not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const reasonHint = `${ids}-reason-hint`;
  const mayRead = `${ids}-may-read`;
  const personal = `${ids}-personal`;

  return (
    <Modal open={open} onClose={() => (busy ? undefined : onClose())} ariaLabel={entry ? "Change this flag" : `Flag ${name}`} width="md">
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void submit();
        }}
      >
        <div className={styles.head}>
          <h2 className={styles.title}>{entry ? "Change this flag" : `Flag ${name}`}</h2>
          <AdminsOnly />
        </div>

        <fieldset className={styles.kinds}>
          <legend className="visually-hidden">What the flag says</legend>
          {offered.map((each) => (
            <OptionRow
              key={each}
              type="radio"
              name={`${ids}-kind`}
              value={each}
              checked={kind === each}
              onChange={() => setKind(each)}
              disabled={busy}
              description={FLAG_KIND_MEANS[each]}
              className={styles.kind}
            >
              {FLAG_KIND_WORDS[each]}
            </OptionRow>
          ))}
        </fieldset>

        <div className={styles.pair}>
          <Field id={`${ids}-about`} label="About" hint="A course, an event or something else.">
            <ResponsiveSelect
              id={`${ids}-about`}
              value={about}
              onChange={setAbout}
              options={options}
              disabled={busy}
              ariaLabel="About"
            />
          </Field>
          <Field id={`${ids}-day`} label="Look again on" hint={entry ? undefined : "A term ahead unless you change it."}>
            <Input
              id={`${ids}-day`}
              type="date"
              value={lookAgainOn}
              onChange={(e) => setLookAgainOn(e.target.value)}
              disabled={busy}
            />
          </Field>
        </div>

        {about === OTHER && (
          <Field id={`${ids}-other`} label="What it is about">
            <Input
              id={`${ids}-other`}
              value={otherLabel}
              maxLength={CONDUCT_FLAG_FIELD_LIMITS.label}
              onChange={(e) => setOtherLabel(e.target.value)}
              disabled={busy}
            />
          </Field>
        )}

        {choicesProblem && <p className={styles.quiet}>{choicesProblem} Something else can still be chosen.</p>}

        <div className={styles.reason}>
          <label htmlFor={`${ids}-reason`} className={styles.label}>
            Reason
          </label>
          <CountedTextarea
            id={`${ids}-reason`}
            value={reason}
            max={CONDUCT_FLAG_FIELD_LIMITS.reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            disabled={busy}
            aria-describedby={`${reasonHint} ${mayRead} ${personal}`}
          />
          <p id={reasonHint} className={styles.quiet}>
            Needed. What happened, as you would say it to {firstName}.
          </p>
          <MayReadLine id={mayRead} />
        </div>

        <Notice tone="info" role="note">
          <span id={personal}>{PERSONAL_DATA_LINE}</span>
        </Notice>

        {problem && (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        )}

        <div className={styles.foot}>
          <p className={styles.quiet}>Nobody is emailed.</p>
          <div className={styles.buttons}>
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : entry ? "Save the change" : "Add the flag"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
