import { blankFields, FIELD_KEYS, LIMITS, LINK_KEYS, type HistoryLine, type TestimonialDoc } from "./model";
import { isCivilDate, keptLink, oneLine, passage } from "./text";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A stored document as the code reads it. Tolerant: whatever is missing or
 * damaged becomes empty, every string is cut to its limit, and an address
 * that cannot be opened is dropped (and its line made Hidden), so a value
 * typed straight into a console cannot reach a page unchecked.
 */
export function normalizeTestimonial(id: string, data: Record<string, unknown>): TestimonialDoc {
  const fields = blankFields();
  const stored = isRecord(data.fields) ? data.fields : {};
  for (const key of FIELD_KEYS) {
    const entry = isRecord(stored[key]) ? stored[key] : {};
    let value = oneLine(entry.value).slice(0, LIMITS.field[key]);
    let shown = entry.shown === true;
    if ((LINK_KEYS as readonly string[]).includes(key) && value !== "") {
      const kept = keptLink(value);
      value = kept ? kept.href : "";
    }
    if (value === "") shown = false;
    fields[key] = { value, shown };
  }
  const consent = isRecord(data.consent) ? data.consent : {};
  const on = typeof consent.on === "string" && isCivilDate(consent.on) ? consent.on : "";
  const history: HistoryLine[] = Array.isArray(data.history)
    ? data.history.filter(isRecord).map((line) => ({
        byUid: typeof line.byUid === "string" ? line.byUid : "",
        at: typeof line.at === "string" ? line.at : "",
        what: oneLine(line.what).slice(0, LIMITS.what),
        why: oneLine(line.why).slice(0, LIMITS.reason),
      }))
    : [];
  return {
    id,
    courseId: typeof data.courseId === "string" ? data.courseId : "",
    quote: passage(data.quote).slice(0, LIMITS.quote),
    intakeLabel: oneLine(data.intakeLabel).slice(0, LIMITS.intakeLabel),
    published: data.published === true,
    order: typeof data.order === "number" && Number.isFinite(data.order) ? data.order : 0,
    consent: { on, how: oneLine(consent.how).slice(0, LIMITS.consentHow) },
    fields,
    history,
  };
}

/** Stored order, then id, so two with the same order keep a stable place. */
export function inOrder<T extends { order: number; id: string }>(docs: readonly T[]): T[] {
  return [...docs].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
}
