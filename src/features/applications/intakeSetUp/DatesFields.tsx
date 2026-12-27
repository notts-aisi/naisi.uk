"use client";

import { useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { Field, Input } from "@/components/ui/Input";
import Switch from "@/components/ui/Switch";
import TimeField from "@/components/ui/TimeField";
import { own } from "@/lib/applications/keys";
import { INTAKE_LIMITS } from "@/lib/applications/intakes/model";
import {
  spansOf,
  totalWeeks,
  withDateTyped,
  withPartAdded,
  withPartWeeksTyped,
  withWeeksTyped,
  type DateKey,
  type DatesForm,
  type FormPart,
} from "@/lib/applications/intakes/setUp/datesForm";
import { ONLY_AN_ADMIN_CHANGES, dayLabel, partDatesWords, weekEndsOn, type SetUpView } from "@/lib/applications/intakes/setUp/model";
import styles from "./setUp.module.css";

/**
 * AN INTAKE'S DATES AND WEEKS, as fields: when applications open, apply by,
 * decisions by, the day groups go out, week 1, and the weeks in their parts
 * (each a run of weeks with a session each week or none). Controlled: the
 * caller holds the form (`../../../lib/applications/intakes/setUp/datesForm.ts`)
 * and sends it. The Settings tab's Dates card and the guided page's Dates
 * step draw the same fields.
 *
 * Nothing typed is changed or dropped here: a box holding what the form
 * cannot take keeps it, and the save says what is wanted (`datesBody`).
 *
 * Times are London time, said once at the top. A date only an admin may
 * change now (`adminOnly`, worked out by `datesOnlyAnAdminChanges`) is shown
 * as it is, read only, with the words that say so.
 */

export const LONDON_TIME = "All times are London time";
export const APPLY_BY_HINT = "People can still apply after this. Later applications are read as places allow.";
export const DECISIONS_HINT = "Everybody who applied in time hears by this day.";
export const GROUPS_OUT_HINT = "Everybody with a place hears their group by this day.";
export const WEEK1_HINT = "Can’t be changed once week 1 has started.";
export const CLOSES_HINT = "Optional. After this nobody new can apply.";
export const ADD_ANOTHER_PART = "Add another part";
export const A_SESSION_EACH_WEEK = "a session each week";
export const NO_SESSIONS = "no sessions";

export default function DatesFields({
  idPrefix,
  form,
  onChange,
  plan,
  week1Fixed,
  withClosing,
  adminOnly = null,
  promised = null,
  disabled,
}: {
  idPrefix: string;
  form: DatesForm;
  onChange: (next: DatesForm) => void;
  /** The run's plan, for dating each week. */
  plan: SetUpView["plan"];
  week1Fixed: boolean;
  /** Draw the day rolling applications close. */
  withClosing: boolean;
  /** For a lead: the dates that would open or close applications, read only; null for an admin. */
  adminOnly?: { opens: boolean; closes: boolean } | null;
  /** Said under the day groups go out: how many people were promised the day stored now. Settings alone passes it. */
  promised?: string | null;
  disabled?: boolean;
}) {
  const opensLocked = adminOnly?.opens === true;
  const closesLocked = adminOnly?.closes === true;
  const [editing, setEditing] = useState<string | null>(null);
  const patch = (next: Partial<DatesForm>) => onChange({ ...form, ...next });
  /** A date box's change, with whether it holds half a date the browser could not read (its value is then empty). */
  const dateTyped = (key: DateKey) => (e: { target: HTMLInputElement }) =>
    onChange(withDateTyped(form, key, e.target.value, e.target.validity?.badInput === true));
  const total = totalWeeks(form.parts);
  const finishes = total > 0 ? dayLabel(weekEndsOn(form.week1 || null, plan, total)) : null;
  const spans = spansOf(form.parts);
  const setPart = (id: string, next: Partial<FormPart>) =>
    patch({ parts: form.parts.map((part) => (part.id === id ? { ...part, ...next } : part)) });

  return (
    <div className={styles.dates}>
      <p className={styles.londonTime}>{LONDON_TIME}</p>
      <div className={styles.fieldGrid}>
        <Field id={`${idPrefix}-opens`} label={opensLocked ? "Applications opened" : "Applications open"} hint={opensLocked ? ONLY_AN_ADMIN_CHANGES : undefined}>
          <div className={styles.dayAndTime}>
            <Input
              id={`${idPrefix}-opens`}
              type="date"
              value={form.opensDay}
              onChange={dateTyped("opensDay")}
              onBlur={dateTyped("opensDay")}
              disabled={disabled || opensLocked}
            />
            <div role="group" aria-label="Applications open, time">
              <TimeField value={form.opensTime} onChange={(opensTime) => patch({ opensTime })} disabled={disabled || opensLocked} />
            </div>
          </div>
        </Field>
        <Field id={`${idPrefix}-apply-by`} label="Apply by" hint={APPLY_BY_HINT}>
          <div className={styles.dayAndTime}>
            <Input
              id={`${idPrefix}-apply-by`}
              type="date"
              value={form.applyByDay}
              onChange={dateTyped("applyByDay")}
              onBlur={dateTyped("applyByDay")}
              disabled={disabled}
            />
            <div role="group" aria-label="Apply by, time">
              <TimeField value={form.applyByTime} onChange={(applyByTime) => patch({ applyByTime })} disabled={disabled} />
            </div>
          </div>
        </Field>
        <Field id={`${idPrefix}-results`} label="Decisions by" hint={DECISIONS_HINT}>
          <Input
            id={`${idPrefix}-results`}
            type="date"
            value={form.resultsBy}
            onChange={dateTyped("resultsBy")}
            onBlur={dateTyped("resultsBy")}
            disabled={disabled}
          />
        </Field>
        <Field id={`${idPrefix}-groups-out`} label="Groups go out" hint={GROUPS_OUT_HINT}>
          <Input
            id={`${idPrefix}-groups-out`}
            type="date"
            value={form.groupsOut}
            onChange={dateTyped("groupsOut")}
            onBlur={dateTyped("groupsOut")}
            disabled={disabled}
          />
          {promised ? <p className={styles.quiet}>{promised}</p> : null}
        </Field>
        <Field id={`${idPrefix}-week1`} label="Week 1 starts" hint={WEEK1_HINT}>
          <Input
            id={`${idPrefix}-week1`}
            type="date"
            value={form.week1}
            onChange={dateTyped("week1")}
            onBlur={dateTyped("week1")}
            disabled={disabled || week1Fixed}
          />
        </Field>
        {withClosing && (
          <Field id={`${idPrefix}-closes`} label={closesLocked ? "Applications closed" : "Applications close"} hint={closesLocked ? ONLY_AN_ADMIN_CHANGES : CLOSES_HINT}>
            <div className={styles.dayAndTime}>
              <Input
                id={`${idPrefix}-closes`}
                type="date"
                value={form.closesDay}
                onChange={dateTyped("closesDay")}
                onBlur={dateTyped("closesDay")}
                disabled={disabled || closesLocked}
              />
              <div role="group" aria-label="Applications close, time">
                <TimeField value={form.closesTime} onChange={(closesTime) => patch({ closesTime })} disabled={disabled || closesLocked} />
              </div>
            </div>
          </Field>
        )}
      </div>

      <div className={styles.weeksHead}>
        <label htmlFor={`${idPrefix}-weeks`} className={styles.weeksLabel}>
          Weeks
        </label>
        <Input
          id={`${idPrefix}-weeks`}
          className={styles.weeksCount}
          type="number"
          inputMode="numeric"
          min={1}
          max={INTAKE_LIMITS.maxTimelineWeeks}
          step={1}
          value={form.weeksTyped ?? (total === 0 ? "" : String(total))}
          onChange={(e) => onChange(withWeeksTyped(form, e.target.value))}
          disabled={disabled}
        />
        {finishes && form.weeksTyped === null && <span className={styles.quiet}>Finishes on {finishes}</span>}
        <span className={styles.weeksAdd}>
          <HydratedUiButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = withPartAdded(form.parts);
              patch({ parts: next });
              setEditing(next[next.length - 1].id);
            }}
            disabled={disabled || total >= INTAKE_LIMITS.maxTimelineWeeks || form.parts.length >= INTAKE_LIMITS.maxPhases}
          >
            <span aria-hidden="true">+ </span>
            {ADD_ANOTHER_PART}
          </HydratedUiButton>
        </span>
      </div>

      <ul className={styles.parts}>
        {form.parts.map((part, index) => {
          const span = spans[index];
          const open = editing === part.id;
          return (
            <li key={part.id} className={styles.part}>
              <div className={styles.partRow}>
                <div className={styles.partText}>
                  <span className={styles.partName}>{part.name || "Unnamed part"}</span>
                  <span className={styles.quiet}>
                    {partDatesWords({ week1: form.week1 || null, plan }, span, " · ")} · {part.sessions ? A_SESSION_EACH_WEEK : NO_SESSIONS}
                  </span>
                </div>
                <HydratedUiButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-expanded={open}
                  aria-controls={`${idPrefix}-part-${part.id}`}
                  onClick={() => setEditing(open ? null : part.id)}
                  disabled={disabled}
                >
                  {open ? "Done" : "Edit"}
                </HydratedUiButton>
              </div>
              {open && (
                <div id={`${idPrefix}-part-${part.id}`} className={styles.partEdit}>
                  <Field id={`${idPrefix}-part-${part.id}-name`} label="Name">
                    <Input
                      id={`${idPrefix}-part-${part.id}-name`}
                      value={part.name}
                      onChange={(e) => setPart(part.id, { name: e.target.value })}
                      disabled={disabled}
                    />
                  </Field>
                  <Field id={`${idPrefix}-part-${part.id}-weeks`} label="Weeks in this part">
                    <Input
                      id={`${idPrefix}-part-${part.id}-weeks`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={own(form.partWeeksTyped, part.id) ?? String(part.weeks)}
                      onChange={(e) => onChange(withPartWeeksTyped(form, part.id, e.target.value))}
                      disabled={disabled}
                    />
                  </Field>
                  <Switch
                    id={`${idPrefix}-part-${part.id}-sessions`}
                    checked={part.sessions}
                    onChange={(sessions) => setPart(part.id, { sessions })}
                    label="A session each week"
                    description="Off for weeks with no session, such as project weeks."
                    disabled={disabled}
                  />
                  {form.parts.length > 1 && (
                    <HydratedUiButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        patch({
                          parts: form.parts.filter((each) => each.id !== part.id),
                          partWeeksTyped: Object.fromEntries(Object.entries(form.partWeeksTyped).filter(([key]) => key !== part.id)),
                        });
                        setEditing(null);
                      }}
                      disabled={disabled}
                    >
                      Remove this part
                    </HydratedUiButton>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
