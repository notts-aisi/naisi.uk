import { FIELD_KEYS, LIMITS, DELETE_CONFIRMATION, type Consent, type FieldKey, type TestimonialField } from "./model";
import { isCivilDate, keptLinkFor, oneLine, passage } from "./text";
import { FIELD_LABELS, REFUSALS } from "./words";

/** The body of a request, read; or the sentence to refuse it with. */
export type Read<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Today in the site's own day, plus one for a clock a day ahead: a consent date cannot be later. */
function latestConsentDate(now: Date): string {
  const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return next.toISOString().slice(0, 10);
}

function readQuote(value: unknown): Read<string> {
  const quote = passage(value);
  if (quote === "") return fail(REFUSALS.quoteRequired);
  if (quote.length > LIMITS.quote) return fail(REFUSALS.quoteTooLong(LIMITS.quote));
  return { ok: true, value: quote };
}

function readIntakeLabel(value: unknown): Read<string> {
  const term = oneLine(value);
  if (term === "") return fail(REFUSALS.termRequired);
  if (term.length > LIMITS.intakeLabel) return fail(REFUSALS.termTooLong(LIMITS.intakeLabel));
  return { ok: true, value: term };
}

function readConsentDate(value: unknown, now: Date): Read<string> {
  const on = typeof value === "string" ? value.trim() : "";
  if (on === "") return fail(REFUSALS.consentRequired);
  if (!isCivilDate(on) || on > latestConsentDate(now)) return fail(REFUSALS.consentDateInvalid);
  return { ok: true, value: on };
}

function readConsentHow(value: unknown): Read<string> {
  const how = oneLine(value);
  if (how === "") return fail(REFUSALS.consentHowRequired);
  if (how.length > LIMITS.consentHow) return fail(REFUSALS.consentHowTooLong(LIMITS.consentHow));
  return { ok: true, value: how };
}

/**
 * One line's new value, checked. An address is held to its limit as it will be
 * STORED (the parsed address, which can be longer than what was typed) and, for
 * LinkedIn, to LinkedIn's own host.
 */
function readFieldValue(key: FieldKey, value: unknown): Read<string> {
  const text = oneLine(value);
  const label = FIELD_LABELS[key];
  if (key === "linkedin" || key === "website") {
    if (text === "") return { ok: true, value: "" };
    const kept = keptLinkFor(key, text);
    if (!kept) return fail(REFUSALS.linkNotOpenable(label, key === "linkedin"));
    if (kept.href.length > LIMITS.field[key]) return fail(REFUSALS.fieldTooLong(label, LIMITS.field[key]));
    return { ok: true, value: kept.href };
  }
  if (text.length > LIMITS.field[key]) return fail(REFUSALS.fieldTooLong(label, LIMITS.field[key]));
  return { ok: true, value: text };
}

export type FieldPatch = { value?: string; shown?: boolean };

function readFieldPatches(raw: unknown): Read<Partial<Record<FieldKey, FieldPatch>>> {
  if (raw === undefined) return { ok: true, value: {} };
  if (!isRecord(raw)) return fail(REFUSALS.badBody);
  const out: Partial<Record<FieldKey, FieldPatch>> = {};
  for (const key of FIELD_KEYS) {
    if (!(key in raw)) continue;
    const entry = raw[key];
    if (!isRecord(entry)) return fail(REFUSALS.badBody);
    const patch: FieldPatch = {};
    if (entry.value !== undefined) {
      const value = readFieldValue(key, entry.value);
      if (!value.ok) return value;
      patch.value = value.value;
    }
    if (entry.shown !== undefined) {
      if (typeof entry.shown !== "boolean") return fail(REFUSALS.badBody);
      patch.shown = entry.shown;
    }
    out[key] = patch;
  }
  return { ok: true, value: out };
}

export type NewTestimonial = {
  quote: string;
  intakeLabel: string;
  published: boolean;
  consent: Consent;
  fields: Partial<Record<FieldKey, FieldPatch>>;
};

/** A new testimonial. Consent (a date and a how) is required: nothing is saved without it. */
export function readNewTestimonial(body: unknown, now = new Date()): Read<NewTestimonial> {
  if (!isRecord(body)) return fail(REFUSALS.badBody);
  const quote = readQuote(body.quote);
  if (!quote.ok) return quote;
  const intakeLabel = readIntakeLabel(body.intakeLabel);
  if (!intakeLabel.ok) return intakeLabel;
  if (!isRecord(body.consent)) return fail(REFUSALS.consentRequired);
  const on = readConsentDate(body.consent.on, now);
  if (!on.ok) return on;
  const how = readConsentHow(body.consent.how);
  if (!how.ok) return how;
  const fields = readFieldPatches(body.fields);
  if (!fields.ok) return fields;
  if (body.published !== undefined && typeof body.published !== "boolean") return fail(REFUSALS.badBody);
  return {
    ok: true,
    value: {
      quote: quote.value,
      intakeLabel: intakeLabel.value,
      published: body.published === true,
      consent: { on: on.value, how: how.value },
      fields: fields.value,
    },
  };
}

export type TestimonialPatch = {
  quote?: string;
  intakeLabel?: string;
  published?: boolean;
  consent?: Partial<Consent>;
  fields: Partial<Record<FieldKey, FieldPatch>>;
  reason: string;
};

/** A change: only the keys that are present. Consent can be changed, never removed. */
export function readChange(body: unknown, now = new Date()): Read<TestimonialPatch> {
  if (!isRecord(body)) return fail(REFUSALS.badBody);
  const patch: TestimonialPatch = { fields: {}, reason: "" };
  if (body.quote !== undefined) {
    const quote = readQuote(body.quote);
    if (!quote.ok) return quote;
    patch.quote = quote.value;
  }
  if (body.intakeLabel !== undefined) {
    const term = readIntakeLabel(body.intakeLabel);
    if (!term.ok) return term;
    patch.intakeLabel = term.value;
  }
  if (body.published !== undefined) {
    if (typeof body.published !== "boolean") return fail(REFUSALS.badBody);
    patch.published = body.published;
  }
  if (body.consent !== undefined) {
    if (!isRecord(body.consent)) return fail(REFUSALS.badBody);
    patch.consent = {};
    if (body.consent.on !== undefined) {
      const on = readConsentDate(body.consent.on, now);
      if (!on.ok) return on;
      patch.consent.on = on.value;
    }
    if (body.consent.how !== undefined) {
      const how = readConsentHow(body.consent.how);
      if (!how.ok) return how;
      patch.consent.how = how.value;
    }
  }
  const fields = readFieldPatches(body.fields);
  if (!fields.ok) return fields;
  patch.fields = fields.value;
  if (body.reason !== undefined) {
    const reason = oneLine(body.reason);
    if (reason.length > LIMITS.reason) return fail(REFUSALS.reasonTooLong(LIMITS.reason));
    patch.reason = reason;
  }
  return { ok: true, value: patch };
}

/** The new order: every id of the course, once each. */
export function readOrder(body: unknown): Read<string[]> {
  if (!isRecord(body) || !Array.isArray(body.ids)) return fail(REFUSALS.badBody);
  const ids = body.ids;
  if (!ids.every((id) => typeof id === "string" && id !== "") || new Set(ids).size !== ids.length) {
    return fail(REFUSALS.badBody);
  }
  return { ok: true, value: ids as string[] };
}

/** Delete is refused without the confirmation the screen asks for. */
export function readDeleteConfirmation(body: unknown): Read<true> {
  if (!isRecord(body) || typeof body.confirm !== "string") return fail(REFUSALS.deleteNotConfirmed);
  if (body.confirm.trim().toLowerCase() !== DELETE_CONFIRMATION) return fail(REFUSALS.deleteNotConfirmed);
  return { ok: true, value: true };
}

export type { TestimonialField };
