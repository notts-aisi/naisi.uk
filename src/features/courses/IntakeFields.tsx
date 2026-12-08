"use client";

import { Field, Input } from "@/components/ui/Input";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import TimeField from "@/components/ui/TimeField";
import type { LeadChoice } from "@/lib/applications/intakes/adminLoad";
import type { IntakeFormState } from "@/lib/applications/intakes/formState";
import type { JoinMode } from "@/lib/applications/intakes/model";
import { JOIN_WORDS } from "@/lib/applications/intakes/words";
import styles from "./courseAdmin.module.css";

/**
 * The fields an intake is configured with, shared by Add to a term and by an
 * intake's own tab: the lead, when applications open, apply by, results by,
 * when week 1 starts, places, and how people join. Controlled: the caller
 * holds the state and sends it.
 *
 * Times are London time, whatever the browser's zone is, and the form says
 * so once rather than on every field.
 */

const JOIN_OPTIONS: ResponsiveSelectOption<JoinMode>[] = [
  { value: "form", label: JOIN_WORDS.form },
  { value: "invitation", label: JOIN_WORDS.invitation },
];

export default function IntakeFields({
  idPrefix,
  state,
  onChange,
  leads,
  disabled,
}: {
  idPrefix: string;
  state: IntakeFormState;
  onChange: (patch: Partial<IntakeFormState>) => void;
  leads: LeadChoice[];
  disabled?: boolean;
}) {
  const leadOptions: ResponsiveSelectOption[] = [
    { value: "", label: "Nobody yet" },
    ...leads.map((lead) => ({ value: lead.uid, label: lead.name })),
  ];
  // A lead who is no longer on the list stays visible rather than vanishing from the control.
  if (state.leadUid && !leads.some((lead) => lead.uid === state.leadUid)) {
    leadOptions.push({ value: state.leadUid, label: "Somebody who is no longer eligible" });
  }
  return (
    <div className={styles.fieldGrid}>
      <Field id={`${idPrefix}-lead`} label="Lead">
        <ResponsiveSelect
          id={`${idPrefix}-lead`}
          value={state.leadUid}
          onChange={(leadUid) => onChange({ leadUid })}
          options={leadOptions}
          ariaLabel="Lead"
          disabled={disabled}
        />
      </Field>
      <Field id={`${idPrefix}-join`} label="How people join">
        <ResponsiveSelect<JoinMode>
          id={`${idPrefix}-join`}
          value={state.joinMode}
          onChange={(joinMode) => onChange({ joinMode })}
          options={JOIN_OPTIONS}
          ariaLabel="How people join"
          disabled={disabled}
        />
      </Field>
      <div className={styles.when}>
        <Field id={`${idPrefix}-opens`} label="Applications open" hint="London time.">
          <div className={styles.dayAndTime}>
            <Input
              id={`${idPrefix}-opens`}
              type="date"
              value={state.opensDay}
              onChange={(e) => onChange({ opensDay: e.target.value })}
              disabled={disabled}
            />
            <TimeField value={state.opensTime} onChange={(opensTime) => onChange({ opensTime })} disabled={disabled} />
          </div>
        </Field>
      </div>
      <div className={styles.when}>
        <Field id={`${idPrefix}-apply-by`} label="Apply by" hint="London time.">
          <div className={styles.dayAndTime}>
            <Input
              id={`${idPrefix}-apply-by`}
              type="date"
              value={state.applyByDay}
              onChange={(e) => onChange({ applyByDay: e.target.value })}
              disabled={disabled}
            />
            <TimeField value={state.applyByTime} onChange={(applyByTime) => onChange({ applyByTime })} disabled={disabled} />
          </div>
        </Field>
      </div>
      <Field id={`${idPrefix}-results`} label="Results by (shown on the page)">
        <Input
          id={`${idPrefix}-results`}
          type="date"
          value={state.resultsBy}
          onChange={(e) => onChange({ resultsBy: e.target.value })}
          disabled={disabled}
        />
      </Field>
      <Field id={`${idPrefix}-week1`} label="Week 1 starts">
        <Input
          id={`${idPrefix}-week1`}
          type="date"
          value={state.week1}
          onChange={(e) => onChange({ week1: e.target.value })}
          disabled={disabled}
        />
      </Field>
      <Field id={`${idPrefix}-places`} label="Places" hint="Leave empty for no limit.">
        <Input
          id={`${idPrefix}-places`}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={state.places}
          onChange={(e) => onChange({ places: e.target.value })}
          disabled={disabled}
        />
      </Field>
    </div>
  );
}
