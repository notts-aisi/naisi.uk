import { isId, isQuestionKey } from "../../keys";
import { isIdPart } from "../collections";
import { INTAKE_LIMITS } from "../model";
import { STAGE_NAMES, LEANS, BODY_NOT_READ, FLAG_NEEDS_REASON, REVIEW_LIMITS, type Lean, type ReviewInput, type StageName } from "./model";
import { readFlag, readLean } from "./normalise";
import { NO_FILTERS, type Filters } from "./project";

/**
 * READING WHAT A BROWSER SENDS, before anything is read or written. A value
 * of the wrong type is refused with one plain sentence; nothing is repaired
 * silently except the length of a note, which is cut. Pure.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const bad = (error = BODY_NOT_READ): { ok: false; error: string } => ({ ok: false, error });
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function mapOf<T>(v: unknown, keyOk: (k: string) => boolean, valueOf: (value: unknown) => T | null, cap: number): Record<string, T> | null {
  if (v === undefined || v === null) return {};
  if (!isRecord(v)) return null;
  const out: Record<string, T> = {};
  const entries = Object.entries(v);
  if (entries.length > cap) return null;
  for (const [key, value] of entries) {
    if (!keyOk(key)) return null;
    const read = valueOf(value);
    if (read === null) return null;
    out[key] = read;
  }
  return out;
}

/** A review sent to be saved. The scored keys are checked against the application's questions later, inside the transaction. */
export function parseReviewInput(body: unknown): Parsed<ReviewInput> {
  if (!isRecord(body)) return bad();
  const scores = mapOf(
    body.scores,
    isQuestionKey,
    (value) => (typeof value === "number" && Number.isInteger(value) && value >= REVIEW_LIMITS.minScore && value <= REVIEW_LIMITS.maxScore ? value : null),
    REVIEW_LIMITS.maxKeys,
  );
  const text = (max: number) => (value: unknown) => (typeof value === "string" ? value.slice(0, max) : null);
  const notes = mapOf(body.notes, isQuestionKey, text(REVIEW_LIMITS.note), REVIEW_LIMITS.maxKeys);
  const sectionNotes = mapOf(body.sectionNotes, isId, text(REVIEW_LIMITS.sectionNote), REVIEW_LIMITS.maxSections);
  if (!scores || !notes || !sectionNotes) return bad();
  if (body.candidateNote !== undefined && typeof body.candidateNote !== "string") return bad();
  let lean: Lean | null = null;
  if (body.lean !== undefined && body.lean !== null) {
    lean = readLean(body.lean);
    if (lean === null) return bad();
  }
  let flag: ReviewInput["flag"] = null;
  if (body.flag !== undefined && body.flag !== null) {
    flag = readFlag(body.flag);
    // A flag without a reason, or of a kind nobody knows, is refused, not dropped.
    if (flag === null) return bad(FLAG_NEEDS_REASON);
  }
  if (body.submit !== undefined && typeof body.submit !== "boolean") return bad();
  return {
    ok: true,
    value: {
      scores,
      notes,
      sectionNotes,
      candidateNote: typeof body.candidateNote === "string" ? body.candidateNote.slice(0, REVIEW_LIMITS.candidateNote) : "",
      lean,
      flag,
      submit: body.submit === true,
    },
  };
}

/** The filters of the deciders' list, from a query string. An unknown value is no filter, never a refusal. */
export function parseFilters(params: URLSearchParams): Filters {
  const one = (name: string) => params.get(name) ?? "";
  const stage = one("stage");
  const lean = one("lean");
  const score = one("score");
  const ranked = one("ranked");
  const batch = one("batch");
  return {
    stage: (STAGE_NAMES as readonly string[]).includes(stage) ? (stage as StageName) : null,
    batch: batch === "none" || isIdPart(batch) ? batch : null,
    lean: (LEANS as readonly string[]).includes(lean) ? (lean as Lean) : null,
    score: score === "high" || score === "mid" || score === "low" || score === "none" ? score : null,
    late: one("late") === "1",
    ranked: ranked === "none" ? "none" : /^[1-9]\d?$/.test(ranked) ? Number(ranked) : null,
    flagged: one("flagged") === "1",
    search: one("q").slice(0, 200),
  };
}

export { NO_FILTERS };

// ---------------------------------------------------------------------------
// Who reviews what
// ---------------------------------------------------------------------------

export type SettingsChange =
  | { kind: "mode"; reviewMode: "everyone" | "batches" }
  | { kind: "needed"; reviewsNeeded: number }
  | { kind: "split" }
  | { kind: "from-filter"; label: string; reviewerUids: string[]; filters: Filters; dryRun: boolean }
  | { kind: "reassign"; reviewerUid: string; batchId: string | null };

export function parseSettingsChange(body: unknown): Parsed<SettingsChange> {
  if (!isRecord(body)) return bad();
  switch (body.kind) {
    case "mode":
      return body.reviewMode === "everyone" || body.reviewMode === "batches" ? { ok: true, value: { kind: "mode", reviewMode: body.reviewMode } } : bad();
    case "needed":
      return typeof body.reviewsNeeded === "number" &&
        Number.isInteger(body.reviewsNeeded) &&
        body.reviewsNeeded >= 1 &&
        body.reviewsNeeded <= INTAKE_LIMITS.maxReviewsNeeded
        ? { ok: true, value: { kind: "needed", reviewsNeeded: body.reviewsNeeded } }
        : bad(`Reviews needed is a whole number from 1 to ${INTAKE_LIMITS.maxReviewsNeeded}.`);
    case "split":
      return { ok: true, value: { kind: "split" } };
    case "from-filter": {
      const label = typeof body.label === "string" ? body.label.replace(/\s+/g, " ").trim().slice(0, INTAKE_LIMITS.batchLabel) : "";
      const uids = uidList(body.reviewerUids, INTAKE_LIMITS.maxBatchReviewers);
      if (!uids) return bad();
      const query = new URLSearchParams(isRecord(body.filters) ? Object.entries(body.filters).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v as string]) : []);
      return { ok: true, value: { kind: "from-filter", label, reviewerUids: uids, filters: parseFilters(query), dryRun: body.dryRun === true } };
    }
    case "reassign":
      if (!isIdPart(body.reviewerUid)) return bad();
      if (body.batchId !== null && !isIdPart(body.batchId)) return bad();
      return { ok: true, value: { kind: "reassign", reviewerUid: body.reviewerUid, batchId: body.batchId } };
    default:
      return bad();
  }
}

function uidList(v: unknown, cap: number): string[] | null {
  if (!Array.isArray(v) || v.length > cap) return null;
  const out: string[] = [];
  for (const item of v) {
    if (!isIdPart(item)) return null;
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

/** A change to the intake's reviewers: ONE person added or ONE taken off, never a whole list. */
export type ReviewerChange = { add: string } | { remove: string };

export function parseReviewerChange(body: unknown): Parsed<ReviewerChange> {
  if (!isRecord(body)) return bad();
  const hasAdd = "add" in body;
  const hasRemove = "remove" in body;
  if (hasAdd === hasRemove) return bad("Add one reviewer or remove one.");
  if (hasAdd) return isIdPart(body.add) ? { ok: true, value: { add: body.add } } : bad("Add one reviewer or remove one.");
  return isIdPart(body.remove) ? { ok: true, value: { remove: body.remove } } : bad("Add one reviewer or remove one.");
}
