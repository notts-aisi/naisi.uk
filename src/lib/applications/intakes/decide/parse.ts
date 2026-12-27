import { isId } from "../../keys";
import { bookingLinkTarget } from "../apply/outcome";
import { isIdPart } from "../collections";
import { parseTestTo, type TestTo } from "../testDestination";
import {
  BODY_NOT_READ,
  BOOKING_LINK_NOT_OPENABLE,
  DECIDE_LIMITS,
  DECIDE_OUTCOMES,
  LOOK_AGAIN_NOT_A_DATE,
  NEEDS_A_HOLD_REASON,
  NEEDS_A_SUGGESTED_COURSE,
  NEEDS_YOUR_MESSAGE,
  type DecideChange,
  type DecideOutcome,
} from "./model";

/**
 * READING WHAT A BROWSER SENDS to decide, send and reverse, before anything is
 * read or written. A value of the wrong type is refused with one plain
 * sentence; text is trimmed and cut at its limit. Pure.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const bad = (error: string = BODY_NOT_READ): { ok: false; error: string } => ({ ok: false, error });
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): string | null => (v === undefined || v === null ? "" : typeof v === "string" ? v.trim().slice(0, max) : null);

/**
 * The sender's yes to going past the number of places, after they were asked.
 * Only a strict `true` is a yes; absent is no; anything else is refused, so a
 * body that cannot say which is never read as either.
 */
function confirmation(v: unknown): boolean | null {
  if (v === undefined || v === false) return false;
  return v === true ? true : null;
}

/** A real civil date, "2027-02-01". */
function isCivilDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const at = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(v);
}

/** A change to one application's decision. */
export function parseDecideChange(body: unknown): Parsed<DecideChange> {
  if (!isRecord(body)) return bad();
  if (body.kind === "clear") return { ok: true, value: { kind: "clear" } };
  if (body.kind === "met") {
    const notes = text(body.notes, DECIDE_LIMITS.interviewNotes);
    return notes === null ? bad() : { ok: true, value: { kind: "met", notes } };
  }
  if (body.kind === "hold") {
    const reason = text(body.reason, DECIDE_LIMITS.holdReason);
    if (reason === null) return bad();
    if (!reason) return bad(NEEDS_A_HOLD_REASON);
    let lookAgainOn: string | null = null;
    if (body.lookAgainOn !== undefined && body.lookAgainOn !== null && body.lookAgainOn !== "") {
      if (typeof body.lookAgainOn !== "string" || !isCivilDate(body.lookAgainOn)) return bad(LOOK_AGAIN_NOT_A_DATE);
      lookAgainOn = body.lookAgainOn;
    }
    return { ok: true, value: { kind: "hold", reason, lookAgainOn } };
  }
  if (body.kind !== "decide") return bad();
  const outcome = typeof body.outcome === "string" && (DECIDE_OUTCOMES as readonly string[]).includes(body.outcome) ? (body.outcome as DecideOutcome) : null;
  if (!outcome) return bad();
  const message = text(body.message, DECIDE_LIMITS.message);
  const link = text(body.bookingLink, DECIDE_LIMITS.bookingLink);
  if (message === null || link === null) return bad();
  if (outcome === "interview") {
    if (!message) return bad(NEEDS_YOUR_MESSAGE);
    if (link && !bookingLinkTarget(link)) return bad(BOOKING_LINK_NOT_OPENABLE);
  }
  let suggestedIntakeId: string | null = null;
  if (outcome === "suggest") {
    if (!isIdPart(body.suggestedIntakeId)) return bad(NEEDS_A_SUGGESTED_COURSE);
    suggestedIntakeId = body.suggestedIntakeId;
  }
  // Words belong to the outcomes that carry them; for every other outcome they are dropped, not stored.
  const keepsMessage = outcome === "interview" || outcome === "suggest" || outcome === "accept";
  return {
    ok: true,
    value: { kind: "decide", outcome, message: keepsMessage ? message : "", bookingLink: outcome === "interview" ? link : "", suggestedIntakeId },
  };
}

/** A send of one application, with the admin's own message when it is a second place. */
export function parseSendOne(body: unknown): Parsed<{ uid: string; message: string; confirmOverPlaces: boolean }> {
  if (!isRecord(body) || !isIdPart(body.uid)) return bad();
  const message = text(body.message, DECIDE_LIMITS.message);
  const confirmOverPlaces = confirmation(body.confirmOverPlaces);
  if (message === null || confirmOverPlaces === null) return bad();
  return { ok: true, value: { uid: body.uid, message, confirmOverPlaces } };
}

/** A reversal: why, and the admin's message to the person. Both are checked for being there inside the writer too. */
export function parseReversal(body: unknown): Parsed<{ uid: string; reason: string; message: string }> {
  if (!isRecord(body) || !isIdPart(body.uid)) return bad();
  const reason = text(body.reason, DECIDE_LIMITS.reversalReason);
  const message = text(body.message, DECIDE_LIMITS.message);
  if (reason === null || message === null) return bad();
  return { ok: true, value: { uid: body.uid, reason, message } };
}

/** The kind a test-to-self is for. */
export function parseTestKind(body: unknown, kinds: readonly string[]): Parsed<string> {
  if (!isRecord(body) || typeof body.kind !== "string" || !kinds.includes(body.kind)) return bad("Say which email to test.");
  return { ok: true, value: body.kind };
}

/** Where a test goes: one of two words (`me`, `shared`), never an address. Absent means `me`. */
export function parseTestWhere(body: unknown): Parsed<TestTo> {
  return parseTestTo(isRecord(body) ? body.to : undefined);
}

export const isUid = (v: unknown): v is string => isIdPart(v) && isId(v);

/** An invitation: who, and an admin's own message when it is a second place. */
export function parseInvite(body: unknown): Parsed<{ uid: string; message: string }> {
  if (!isRecord(body) || !isIdPart(body.uid)) return bad();
  const message = text(body.message, DECIDE_LIMITS.message);
  if (message === null) return bad();
  return { ok: true, value: { uid: body.uid, message } };
}

/** Which part to run: Claude's read or Pangram's check. */
export function parseAssessPart(body: unknown): Parsed<{ part: "claude" | "pangram" }> {
  if (!isRecord(body) || (body.part !== "claude" && body.part !== "pangram")) return bad();
  return { ok: true, value: { part: body.part } };
}

/**
 * "Send n now": the ticked rows, named. A body that is absent, cannot be read,
 * or names no list is refused, never read as "every row": the one input that
 * narrows a bulk send must not fail open.
 */
export function parseSendAll(body: unknown): Parsed<{ uids: string[]; confirmOverPlaces: boolean }> {
  if (!isRecord(body)) return bad();
  if (!Array.isArray(body.uids) || body.uids.length > DECIDE_LIMITS.maxSendAll || !body.uids.every(isIdPart)) return bad();
  const confirmOverPlaces = confirmation(body.confirmOverPlaces);
  if (confirmOverPlaces === null) return bad();
  return { ok: true, value: { uids: [...new Set(body.uids as string[])], confirmOverPlaces } };
}

/** Send a sent decision's email again: who. */
export const parseResend = parseInvite;
