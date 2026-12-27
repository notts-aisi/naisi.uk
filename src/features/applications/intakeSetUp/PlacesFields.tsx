"use client";

import { Field, Input } from "@/components/ui/Input";
import ResponsiveSelect from "@/components/ui/ResponsiveSelect";
import { INTAKE_LIMITS, type SessionsMode } from "@/lib/applications/intakes/model";
import styles from "./setUp.module.css";

/**
 * An intake's places, as fields: places in all, people in a group, and
 * whether sessions are in person, online or either. Controlled; the caller
 * sends what changed. A number box holding something the browser cannot read
 * as a number (its value is then empty) is marked, and the save refused with
 * the field's own line: never read as empty, which would clear it.
 */

export type PlacesForm = {
  places: string;
  peoplePerGroup: string;
  sessionsMode: SessionsMode;
  /** The number boxes holding something that is not a number. */
  unreadable?: ("places" | "peoplePerGroup")[];
};

export const SESSIONS_OPTIONS: { value: SessionsMode; label: string }[] = [
  { value: "in-person", label: "In person" },
  { value: "either", label: "In person, or online" },
  { value: "online", label: "Online" },
];

/** What each choice means, under the field. */
export const SESSIONS_HINT: Record<SessionsMode, string> = {
  "in-person": "Everybody comes in person.",
  either: "People can join a session online. It counts as coming, but not as in person.",
  online: "Every session is held online.",
};

export function placesFormOf(view: { places: number | null; peoplePerGroup: number | null; sessionsMode: SessionsMode }): PlacesForm {
  return {
    places: view.places === null ? "" : String(view.places),
    peoplePerGroup: view.peoplePerGroup === null ? "" : String(view.peoplePerGroup),
    sessionsMode: view.sessionsMode,
    unreadable: [],
  };
}

export const NOT_PLACES = "Places is a whole number, or empty for no limit.";
export const NOT_A_GROUP_SIZE = `People in a group is a whole number from ${INTAKE_LIMITS.minPeoplePerGroup} to ${INTAKE_LIMITS.maxPeoplePerGroup}, or empty.`;

/** What to send for what changed, or the sentence a field's value is refused with. */
export function placesBody(form: PlacesForm, from: PlacesForm): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  const body: Record<string, unknown> = {};
  if (form.unreadable?.includes("places")) return { ok: false, error: NOT_PLACES };
  if (form.unreadable?.includes("peoplePerGroup")) return { ok: false, error: NOT_A_GROUP_SIZE };
  if (form.places.trim() !== from.places.trim()) {
    const text = form.places.trim();
    const n = Number(text);
    if (text !== "" && (!Number.isInteger(n) || n < 0)) return { ok: false, error: NOT_PLACES };
    body.places = text === "" ? null : n;
  }
  if (form.peoplePerGroup.trim() !== from.peoplePerGroup.trim()) {
    const text = form.peoplePerGroup.trim();
    const n = Number(text);
    if (text !== "" && (!Number.isInteger(n) || n < INTAKE_LIMITS.minPeoplePerGroup || n > INTAKE_LIMITS.maxPeoplePerGroup)) {
      return { ok: false, error: NOT_A_GROUP_SIZE };
    }
    body.peoplePerGroup = text === "" ? null : n;
  }
  if (form.sessionsMode !== from.sessionsMode) body.sessionsMode = form.sessionsMode;
  return { ok: true, body };
}

export default function PlacesFields({
  idPrefix,
  form,
  onChange,
  disabled,
}: {
  idPrefix: string;
  form: PlacesForm;
  onChange: (next: PlacesForm) => void;
  disabled?: boolean;
}) {
  const patch = (next: Partial<PlacesForm>) => onChange({ ...form, ...next });
  /** A number box's change, marked when it holds what the browser cannot read as a number. */
  const typed = (key: "places" | "peoplePerGroup") => (e: { target: HTMLInputElement }) => {
    const others = (form.unreadable ?? []).filter((each) => each !== key);
    patch({ [key]: e.target.value, unreadable: e.target.validity?.badInput === true ? [...others, key] : others });
  };
  return (
    <div className={styles.fieldGrid}>
      <Field id={`${idPrefix}-places`} label="Places" hint="Leave empty for no limit.">
        <Input
          id={`${idPrefix}-places`}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={form.places}
          onChange={typed("places")}
          onBlur={typed("places")}
          disabled={disabled}
        />
      </Field>
      <Field id={`${idPrefix}-group`} label="People in a group">
        <Input
          id={`${idPrefix}-group`}
          type="number"
          inputMode="numeric"
          min={INTAKE_LIMITS.minPeoplePerGroup}
          max={INTAKE_LIMITS.maxPeoplePerGroup}
          step={1}
          value={form.peoplePerGroup}
          onChange={typed("peoplePerGroup")}
          onBlur={typed("peoplePerGroup")}
          disabled={disabled}
        />
      </Field>
      <Field id={`${idPrefix}-sessions`} label="Sessions" hint={SESSIONS_HINT[form.sessionsMode]}>
        <ResponsiveSelect<SessionsMode>
          id={`${idPrefix}-sessions`}
          value={form.sessionsMode}
          onChange={(sessionsMode) => patch({ sessionsMode })}
          options={SESSIONS_OPTIONS}
          ariaLabel="Sessions"
          disabled={disabled}
        />
      </Field>
    </div>
  );
}
