import { londonWallClockOf, londonWallClockToInstant } from "@/lib/courses/weekPlan";
import { isId } from "../../keys";
import { bookingLinkTarget } from "../apply/outcome";
import { isIdPart } from "../collections";
import { parseTestTo, type TestTo } from "../testDestination";
import { WITHDRAW_REASON_TOO_LONG } from "./chaseWords";
import {
  BODY_NOT_READ,
  CHOOSE_THE_DAY,
  CHOOSE_THE_TIME,
  DECIDE_LIMITS,
  DECIDE_OUTCOMES,
  INTERVIEW_FROM_ITS_DIALOG,
  LOOK_AGAIN_NOT_A_DATE,
  MAX_SENDS,
  MEET_LINK_NOT_OPENABLE,
  NEEDS_A_HOLD_REASON,
  NEEDS_A_SUGGESTED_COURSE,
  NEEDS_YOUR_MESSAGE,
  NOT_A_LONDON_TIME,
  SAY_WHERE,
  type DecideChange,
  type DecideOutcome,
  type InterviewInvite,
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
  // An interview is not chosen and left waiting: it has its own dialog, which sends it with a day and a time at once.
  if (outcome === "interview") return bad(INTERVIEW_FROM_ITS_DIALOG);
  const message = text(body.message, DECIDE_LIMITS.message);
  if (message === null) return bad();
  let suggestedIntakeId: string | null = null;
  if (outcome === "suggest") {
    if (!isIdPart(body.suggestedIntakeId)) return bad(NEEDS_A_SUGGESTED_COURSE);
    suggestedIntakeId = body.suggestedIntakeId;
  }
  // A place may name one of the run's groups (its id), or none; every other outcome names none, whatever is sent.
  const groupId = outcome === "accept" ? offerGroupIdOf(body.groupId) : null;
  if (groupId === undefined) return bad();
  // Words belong to the outcomes that carry them; for every other outcome they are dropped, not stored.
  const keepsMessage = outcome === "suggest" || outcome === "accept" || outcome === "waiting-list";
  return {
    ok: true,
    value: { kind: "decide", outcome, message: keepsMessage ? message : "", suggestedIntakeId, groupId },
  };
}

/** A group named for an offer: an id, or null for none (absent, null or ""); undefined for anything else, which refuses the body. */
export function offerGroupIdOf(v: unknown): string | null | undefined {
  if (v === undefined || v === null || v === "") return null;
  return isId(v) ? v : undefined;
}

const WALL_CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * An invitation to interview: who, in person or remote, the London day and
 * time, the place (in person) or the link (remote, held to the site's link
 * rule over https, as a booking link is), and the decider's line to them,
 * which is required as an interview's message always has been. A day and time
 * the clocks skip in London is refused rather than moved. Whether the time has
 * passed is asked by the writer, which holds the clock. `seen`, when sent, is
 * how many sends the caller's screen saw, so a press from a screen that is out
 * of date is refused rather than sent twice.
 */
export function parseInterviewInvite(body: unknown): Parsed<InterviewInvite> {
  if (!isRecord(body) || !isIdPart(body.uid)) return bad();
  const mode = body.mode === "in-person" || body.mode === "remote" ? body.mode : null;
  if (!mode) return bad();
  const message = text(body.message, DECIDE_LIMITS.message);
  const place = text(body.place, DECIDE_LIMITS.meetingPlace);
  const link = text(body.link, DECIDE_LIMITS.bookingLink);
  if (message === null || place === null || link === null) return bad();
  if (typeof body.day !== "string" || !isCivilDate(body.day)) return bad(CHOOSE_THE_DAY);
  if (typeof body.time !== "string" || !WALL_CLOCK.test(body.time)) return bad(CHOOSE_THE_TIME);
  const at = londonWallClockToInstant(body.day, body.time);
  const back = londonWallClockOf(at);
  if (back.dateKey !== body.day || back.hhmm !== body.time) return bad(NOT_A_LONDON_TIME);
  if (mode === "in-person" && !place) return bad(SAY_WHERE);
  if (mode === "remote" && !bookingLinkTarget(link)) return bad(MEET_LINK_NOT_OPENABLE);
  if (!message) return bad(NEEDS_YOUR_MESSAGE);
  // How many sends the screen saw, when it says: a whole number, or absent. Anything else cannot be read.
  let seen: number | null = null;
  if (body.seen !== undefined && body.seen !== null) {
    if (typeof body.seen !== "number" || !Number.isInteger(body.seen) || body.seen < 0 || body.seen > MAX_SENDS) return bad();
    seen = body.seen;
  }
  return {
    ok: true,
    value: { uid: body.uid, message, meeting: { at, mode, place: mode === "in-person" ? place : "", link: mode === "remote" ? link : "" }, seen },
  };
}

/**
 * A send of one application, with the admin's own message when it is a second place. `offerNow`, a strict `true`,
 * decides a place and sends it in the same press ("Offer and send now"); absent is an ordinary send of what is
 * decided, and anything else is refused, so a body that cannot say which is never read as either.
 */
export function parseSendOne(body: unknown): Parsed<{ uid: string; message: string; confirmOverPlaces: boolean; offerNow: boolean; groupId: string | null }> {
  if (!isRecord(body) || !isIdPart(body.uid)) return bad();
  const message = text(body.message, DECIDE_LIMITS.message);
  const confirmOverPlaces = confirmation(body.confirmOverPlaces);
  const offerNow = confirmation(body.offerNow);
  // "Offer and send now" may name one of the run's groups; an ordinary send sends what was decided, group and all.
  const groupId = offerNow ? offerGroupIdOf(body.groupId) : body.groupId === undefined ? null : undefined;
  if (message === null || confirmOverPlaces === null || offerNow === null || groupId === undefined) return bad();
  return { ok: true, value: { uid: body.uid, message, confirmOverPlaces, offerNow, groupId } };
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

/** Remind one person of the offer they have not answered: who. */
export const parseRemind = parseInvite;

/** Give one person more time: who, and the new day to reply by ("2027-03-12"). Whether it is to come is the writer's to ask. */
export function parseMoreTime(body: unknown): Parsed<{ uid: string; replyBy: string }> {
  if (!isRecord(body) || !isIdPart(body.uid)) return bad();
  if (typeof body.replyBy !== "string" || !isCivilDate(body.replyBy)) return bad(CHOOSE_THE_DAY);
  return { ok: true, value: { uid: body.uid, replyBy: body.replyBy } };
}

/**
 * Withdraw one person's offer: who, the team's reason and the message to them. A reason past its limit is refused,
 * never cut; whether each is there is the writer's to ask.
 */
export function parseWithdraw(body: unknown): Parsed<{ uid: string; reason: string; message: string }> {
  if (!isRecord(body) || !isIdPart(body.uid)) return bad();
  if (typeof body.reason === "string" && body.reason.trim().length > DECIDE_LIMITS.withdrawalReason) return bad(WITHDRAW_REASON_TOO_LONG);
  const reason = text(body.reason, DECIDE_LIMITS.withdrawalReason);
  const message = text(body.message, DECIDE_LIMITS.message);
  if (reason === null || message === null) return bad();
  return { ok: true, value: { uid: body.uid, reason, message } };
}

/** Remind everyone who hasn't answered: the hours chosen (24, 48 or 72) and how many people the dialog said it emails. */
export function parseRemindEveryone(body: unknown): Parsed<{ hours: number; emails: number }> {
  if (!isRecord(body)) return bad();
  const { hours, emails } = body;
  if (typeof hours !== "number" || ![24, 48, 72].includes(hours)) return bad();
  if (typeof emails !== "number" || !Number.isInteger(emails) || emails < 1 || emails > DECIDE_LIMITS.maxSendAll) return bad();
  return { ok: true, value: { hours, emails } };
}
