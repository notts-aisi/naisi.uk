import { FIELD_KEYS, LIMITS, type FieldKey, type TestimonialDoc, type TestimonialField } from "./model";
import type { TestimonialPatch } from "./validate";
import { FIELD_LABELS, HISTORY } from "./words";

/** The result of applying a change to a stored testimonial, before anything is written. */
export type Applied = {
  quote: string;
  intakeLabel: string;
  published: boolean;
  consent: TestimonialDoc["consent"];
  fields: Record<FieldKey, TestimonialField>;
  /** Plain words for the history: field NAMES only, never a value. Empty when nothing changed. */
  what: string[];
  /** True when a line that was shown no longer is: that needs a reason. */
  switchedOff: boolean;
  /** True when the change only switches lines off, unpublishes, or both: a withdrawal. */
  onlyWithdraws: boolean;
};

export function applyChange(current: TestimonialDoc, patch: TestimonialPatch): Applied {
  const what: string[] = [];
  let switchedOff = false;
  // Anything that is not a withdrawal (new words, a new value, switching on, publishing).
  let other = false;

  const quote = patch.quote ?? current.quote;
  if (quote !== current.quote) { what.push(HISTORY.changedQuote); other = true; }
  const intakeLabel = patch.intakeLabel ?? current.intakeLabel;
  if (intakeLabel !== current.intakeLabel) { what.push(HISTORY.changedTerm); other = true; }
  const published = patch.published ?? current.published;
  if (published !== current.published) {
    what.push(published ? HISTORY.published : HISTORY.hidden);
    if (published) other = true;
  }
  const consent = { on: patch.consent?.on ?? current.consent.on, how: patch.consent?.how ?? current.consent.how };
  if (consent.on !== current.consent.on) { what.push(HISTORY.changedConsentDate); other = true; }
  if (consent.how !== current.consent.how) { what.push(HISTORY.changedConsentHow); other = true; }

  const fields = {} as Record<FieldKey, TestimonialField>;
  for (const key of FIELD_KEYS) {
    const was = current.fields[key];
    const change = patch.fields[key] ?? {};
    const value = change.value ?? was.value;
    // A line with nothing in it cannot be shown.
    const shown = value === "" ? false : (change.shown ?? was.shown);
    fields[key] = { value, shown };
    if (value !== was.value) { what.push(HISTORY.changedField(FIELD_LABELS[key])); other = true; }
    if (was.shown && !shown) {
      what.push(HISTORY.switchedOff(FIELD_LABELS[key]));
      switchedOff = true;
    } else if (!was.shown && shown) {
      what.push(HISTORY.switchedOn(FIELD_LABELS[key]));
      other = true;
    }
  }
  return { quote, intakeLabel, published, consent, fields, what, switchedOff, onlyWithdraws: !other && what.length > 0 };
}

/** One history line's `what`, kept within its limit. */
export function whatLine(parts: readonly string[]): string {
  return parts.join("; ").slice(0, LIMITS.what);
}
