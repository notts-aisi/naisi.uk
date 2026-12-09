import { isId, isQuestionKey } from "../../keys";
import { parseIntakeReviewId } from "../collections";
import {
  FLAG_KINDS,
  LEANS,
  REVIEW_LIMITS,
  type FlagKind,
  type IntakeReviewDoc,
  type Lean,
  type ReviewFlag,
} from "./model";

/**
 * READING A REVIEW BACK. A field this build does not know is dropped, a value
 * of the wrong type becomes the empty value for its field, a map is cut at
 * its cap and nothing throws. Pure.
 *
 * A map keyed from storage is built only from keys that pass `isQuestionKey`
 * or `isId`, both of which refuse every name a plain object inherits, and a
 * score is kept only when it is a whole number from 1 to 5.
 */

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const obj = v as { toDate?: () => Date };
  if (typeof obj?.toDate === "function") {
    const at = obj.toDate();
    return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
  }
  return null;
}

/** A flag needs a kind we know and a reason: without either it is no flag. */
export function readFlag(v: unknown): ReviewFlag | null {
  const raw = asRecord(v);
  const kind = raw.kind as FlagKind;
  if (!FLAG_KINDS.includes(kind)) return null;
  const reason = str(raw.reason, REVIEW_LIMITS.flagReason).replace(/\s+/g, " ").trim();
  return reason ? { kind, reason } : null;
}

export function readLean(v: unknown): Lean | null {
  return typeof v === "string" && (LEANS as readonly string[]).includes(v) ? (v as Lean) : null;
}

function scoreMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  let count = 0;
  for (const [key, value] of Object.entries(asRecord(v))) {
    if (!isQuestionKey(key)) continue;
    if (typeof value !== "number" || !Number.isInteger(value)) continue;
    if (value < REVIEW_LIMITS.minScore || value > REVIEW_LIMITS.maxScore) continue;
    out[key] = value;
    count += 1;
    if (count >= REVIEW_LIMITS.maxKeys) break;
  }
  return out;
}

function textMap(v: unknown, keyOk: (key: string) => boolean, max: number, cap: number): Record<string, string> {
  const out: Record<string, string> = {};
  let count = 0;
  for (const [key, value] of Object.entries(asRecord(v))) {
    if (!keyOk(key) || typeof value !== "string") continue;
    const text = value.slice(0, max);
    if (!text.trim()) continue;
    out[key] = text;
    count += 1;
    if (count >= cap) break;
  }
  return out;
}

/** `intakeReviews/{id}`, or null when the id is not a review's. */
export function normaliseIntakeReview(id: string, data: unknown): IntakeReviewDoc | null {
  const key = parseIntakeReviewId(id);
  if (!key) return null;
  const raw = asRecord(data);
  return {
    id,
    applicationId: key.applicationId,
    termId: key.termId,
    intakeId: key.intakeId,
    applicantUid: key.uid,
    reviewerUid: key.reviewerUid,
    scores: scoreMap(raw.scores),
    notes: textMap(raw.notes, isQuestionKey, REVIEW_LIMITS.note, REVIEW_LIMITS.maxKeys),
    sectionNotes: textMap(raw.sectionNotes, isId, REVIEW_LIMITS.sectionNote, REVIEW_LIMITS.maxSections),
    candidateNote: str(raw.candidateNote, REVIEW_LIMITS.candidateNote),
    lean: readLean(raw.lean),
    flag: readFlag(raw.flag),
    submittedAt: tsToDate(raw.submittedAt),
    createdAt: tsToDate(raw.createdAt),
    updatedAt: tsToDate(raw.updatedAt),
  };
}
