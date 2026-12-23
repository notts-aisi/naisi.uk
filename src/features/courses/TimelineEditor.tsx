"use client";

import { useState } from "react";
import { Field, Input } from "@/components/ui/Input";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import { FIRST_TIMELINE_WEEK, INTAKE_LIMITS, type PhaseColour, type TimelinePhase, type TimelineWeek } from "@/lib/applications/intakes/model";
import styles from "./courseAdmin.module.css";
import { HydratedUiButton } from "@/components/ui/Hydrated";

/**
 * THE TIMELINE AN INTAKE'S PAGE SHOWS: phases (each a name and one of two
 * colours, the course's own or a second) and weeks (each a number, a title, a
 * phase and a summary; a week before week 1 is numbered 0). It starts as a copy of the course page's weekly
 * themes in one phase named for the course, and is changed here for this
 * intake alone. The limits are the stored ones (`INTAKE_LIMITS`), and the
 * server holds them again.
 */

type Timeline = { phases: TimelinePhase[]; weeks: TimelineWeek[] };

/**
 * A week as the editor holds it: its number as typed, so a half-typed or
 * empty box stays what it is, and a key made when the row was added, so a
 * keystroke never remounts the row and two rows with one number are not one.
 */
type Row = { key: string; numberText: string; title: string; phaseId: string | null; summary: string };

let nextRowKey = 0;
const newKey = () => `week-row-${(nextRowKey += 1)}`;

const COLOUR_OPTIONS: ResponsiveSelectOption<PhaseColour>[] = [
  { value: "programme", label: "The course's colour" },
  { value: "second", label: "The second colour" },
];

/** A phase id nobody else on the timeline holds. */
function freshPhaseId(phases: readonly TimelinePhase[]): string {
  for (let n = phases.length + 1; ; n += 1) {
    const id = `phase-${n}`;
    if (!phases.some((phase) => phase.id === id)) return id;
  }
}

export default function TimelineEditor({
  initial,
  saving,
  onSave,
  error,
}: {
  initial: Timeline;
  saving: boolean;
  onSave: (timeline: Timeline) => void;
  /** The server's sentence for the last save, shown beside the save button. */
  error?: string | null;
}) {
  const [phases, setPhases] = useState<TimelinePhase[]>(initial.phases);
  const [weeks, setWeeks] = useState<Row[]>(() =>
    initial.weeks.map((week) => ({
      key: newKey(),
      numberText: String(week.number),
      title: week.title,
      phaseId: week.phaseId,
      summary: week.summary,
    })),
  );
  const [wrong, setWrong] = useState<{ key: string; text: string } | null>(null);

  /** Check the numbers before anything is sent, and say which row is wrong. */
  function save() {
    const seen = new Set<number>();
    const out: TimelineWeek[] = [];
    for (const [index, row] of weeks.entries()) {
      const n = Number(row.numberText);
      if (row.numberText.trim() === "" || !Number.isInteger(n) || n < FIRST_TIMELINE_WEEK || n > INTAKE_LIMITS.maxTimelineWeeks) {
        setWrong({ key: row.key, text: `Row ${index + 1}: the week number is a whole number from ${FIRST_TIMELINE_WEEK} to ${INTAKE_LIMITS.maxTimelineWeeks}.` });
        return;
      }
      if (seen.has(n)) {
        setWrong({ key: row.key, text: `Row ${index + 1}: week ${n} is on the timeline twice.` });
        return;
      }
      seen.add(n);
      out.push({ number: n, title: row.title, phaseId: row.phaseId, summary: row.summary });
    }
    setWrong(null);
    onSave({ phases, weeks: out });
  }

  const phaseOptions: ResponsiveSelectOption[] = [
    { value: "", label: "No phase" },
    ...phases.map((phase) => ({ value: phase.id, label: phase.name || "Unnamed phase" })),
  ];
  const patchPhase = (id: string, patch: Partial<TimelinePhase>) =>
    setPhases((now) => now.map((phase) => (phase.id === id ? { ...phase, ...patch } : phase)));
  const patchWeek = (index: number, patch: Partial<Row>) =>
    setWeeks((now) => now.map((week, at) => (at === index ? { ...week, ...patch } : week)));
  const nextNumber = Math.max(0, ...weeks.map((week) => Number(week.numberText) || 0)) + 1;

  return (
    <div className={styles.timeline}>
      <h3 className={styles.dialogTitle}>Timeline</h3>
      <p className={styles.quietNote}>What the intake&apos;s page shows of the weeks: its phases, then each week in one.</p>

      {phases.map((phase, index) => (
        <div key={phase.id} className={styles.phaseRow}>
          <Field id={`phase-name-${phase.id}`} label={`Phase ${index + 1}`}>
            <Input
              id={`phase-name-${phase.id}`}
              value={phase.name}
              maxLength={INTAKE_LIMITS.phaseName}
              onChange={(e) => patchPhase(phase.id, { name: e.target.value })}
              disabled={saving}
            />
          </Field>
          <Field id={`phase-colour-${phase.id}`} label="Colour">
            <ResponsiveSelect<PhaseColour>
              id={`phase-colour-${phase.id}`}
              value={phase.colour}
              onChange={(colour) => patchPhase(phase.id, { colour })}
              options={COLOUR_OPTIONS}
              ariaLabel={`Colour of phase ${index + 1}`}
              disabled={saving}
            />
          </Field>
          <HydratedUiButton
            variant="ghost"
            onClick={() => {
              setPhases((now) => now.filter((each) => each.id !== phase.id));
              setWeeks((now) => now.map((week) => (week.phaseId === phase.id ? { ...week, phaseId: null } : week)));
            }}
            disabled={saving}
          >
            Remove phase
          </HydratedUiButton>
        </div>
      ))}
      <div className={styles.actions}>
        <HydratedUiButton
          variant="secondary"
          onClick={() => setPhases((now) => [...now, { id: freshPhaseId(now), name: "", colour: "programme" }])}
          disabled={saving || phases.length >= INTAKE_LIMITS.maxPhases}
        >
          Add a phase
        </HydratedUiButton>
      </div>

      <div className={styles.scrollX}>
        {weeks.map((week, index) => (
          <div key={week.key} className={styles.timelineRow}>
            <Field
              id={`week-number-${index}`}
              label="Week"
              error={wrong?.key === week.key ? <span id="timeline-wrong" role="alert">{wrong.text}</span> : undefined}
            >
              <Input
                id={`week-number-${index}`}
                type="number"
                inputMode="numeric"
                value={week.numberText}
                onChange={(e) => patchWeek(index, { numberText: e.target.value })}
                aria-invalid={wrong?.key === week.key ? true : undefined}
                aria-describedby={wrong?.key === week.key ? "timeline-wrong" : undefined}
                disabled={saving}
              />
            </Field>
            <Field id={`week-title-${index}`} label="Title">
              <Input
                id={`week-title-${index}`}
                value={week.title}
                maxLength={INTAKE_LIMITS.weekTitle}
                onChange={(e) => patchWeek(index, { title: e.target.value })}
                disabled={saving}
              />
            </Field>
            <Field id={`week-phase-${index}`} label="Phase">
              <ResponsiveSelect
                id={`week-phase-${index}`}
                value={week.phaseId ?? ""}
                onChange={(phaseId) => patchWeek(index, { phaseId: phaseId || null })}
                options={phaseOptions}
                ariaLabel={`Phase of row ${index + 1}`}
                disabled={saving}
              />
            </Field>
            <div className={styles.timelineWide}>
              <Field id={`week-summary-${index}`} label="Summary">
                <Input
                  id={`week-summary-${index}`}
                  value={week.summary}
                  maxLength={INTAKE_LIMITS.weekSummary}
                  onChange={(e) => patchWeek(index, { summary: e.target.value })}
                  disabled={saving}
                />
              </Field>
            </div>
            <HydratedUiButton variant="ghost" onClick={() => setWeeks((now) => now.filter((_, at) => at !== index))} disabled={saving}>
              Remove row {index + 1}
            </HydratedUiButton>
          </div>
        ))}
      </div>

      <div className={styles.actions}>
        <HydratedUiButton
          variant="secondary"
          onClick={() => setWeeks((now) => [...now, { key: newKey(), numberText: String(nextNumber), title: "", phaseId: null, summary: "" }])}
          disabled={saving || weeks.length >= INTAKE_LIMITS.maxTimelineWeeks}
        >
          Add a week
        </HydratedUiButton>
        <HydratedUiButton onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save the timeline"}
        </HydratedUiButton>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
