"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import { INTAKE_LIMITS, type PhaseColour, type TimelinePhase, type TimelineWeek } from "@/lib/applications/intakes/model";
import styles from "./courseAdmin.module.css";

/**
 * THE TIMELINE AN INTAKE'S PAGE SHOWS: phases (each a name and one of two
 * colours, the course's own or a second) and weeks (each a number, a title, a
 * phase and a summary). It starts as a copy of the course page's weekly
 * themes in one phase named for the course, and is changed here for this
 * intake alone. The limits are the stored ones (`INTAKE_LIMITS`), and the
 * server holds them again.
 */

type Timeline = { phases: TimelinePhase[]; weeks: TimelineWeek[] };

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
}: {
  initial: Timeline;
  saving: boolean;
  onSave: (timeline: Timeline) => void;
}) {
  const [phases, setPhases] = useState<TimelinePhase[]>(initial.phases);
  const [weeks, setWeeks] = useState<TimelineWeek[]>(initial.weeks);

  const phaseOptions: ResponsiveSelectOption[] = [
    { value: "", label: "No phase" },
    ...phases.map((phase) => ({ value: phase.id, label: phase.name || "Unnamed phase" })),
  ];
  const patchPhase = (id: string, patch: Partial<TimelinePhase>) =>
    setPhases((now) => now.map((phase) => (phase.id === id ? { ...phase, ...patch } : phase)));
  const patchWeek = (index: number, patch: Partial<TimelineWeek>) =>
    setWeeks((now) => now.map((week, at) => (at === index ? { ...week, ...patch } : week)));
  const nextNumber = Math.max(0, ...weeks.map((week) => week.number)) + 1;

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
          <Button
            variant="ghost"
            onClick={() => {
              setPhases((now) => now.filter((each) => each.id !== phase.id));
              setWeeks((now) => now.map((week) => (week.phaseId === phase.id ? { ...week, phaseId: null } : week)));
            }}
            disabled={saving}
          >
            Remove phase
          </Button>
        </div>
      ))}
      <div className={styles.actions}>
        <Button
          variant="secondary"
          onClick={() => setPhases((now) => [...now, { id: freshPhaseId(now), name: "", colour: "programme" }])}
          disabled={saving || phases.length >= INTAKE_LIMITS.maxPhases}
        >
          Add a phase
        </Button>
      </div>

      <div className={styles.scrollX}>
        {weeks.map((week, index) => (
          <div key={week.number} className={styles.timelineRow}>
            <Field id={`week-number-${index}`} label="Week">
              <Input
                id={`week-number-${index}`}
                type="number"
                min={1}
                max={INTAKE_LIMITS.maxTimelineWeeks}
                value={week.number}
                onChange={(e) => patchWeek(index, { number: Number(e.target.value) })}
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
                ariaLabel={`Phase of week ${week.number}`}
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
            <Button variant="ghost" onClick={() => setWeeks((now) => now.filter((_, at) => at !== index))} disabled={saving}>
              Remove week {week.number}
            </Button>
          </div>
        ))}
      </div>

      <div className={styles.actions}>
        <Button
          variant="secondary"
          onClick={() => setWeeks((now) => [...now, { number: nextNumber, title: "", phaseId: null, summary: "" }])}
          disabled={saving || weeks.length >= INTAKE_LIMITS.maxTimelineWeeks}
        >
          Add a week
        </Button>
        <Button onClick={() => onSave({ phases, weeks })} disabled={saving}>
          {saving ? "Saving…" : "Save the timeline"}
        </Button>
      </div>
    </div>
  );
}
