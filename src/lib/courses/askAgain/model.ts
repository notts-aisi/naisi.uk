import { addDaysToKey, daysBetween, londonDateKey } from "../weekPlan";
import { HANDED_IN_KINDS, type AskFacts, type HandedInKind } from "../coursework/pieceState";

/**
 * ASKING FOR A PIECE OF SOMEBODY'S WORK AGAIN: the one store of the asks.
 *
 * Somebody on the team who has read a piece of a person's week and decided it
 * does not meet the bar (it does not answer the question, does not read as
 * the person's own work, does not show the readings were done, or something
 * else) asks for a new version, saying why, what they would like to see and
 * by which day. One piece at a time; at most three asks on one piece.
 *
 * WHAT CAN BE ASKED FOR AGAIN: a written answer, a task or a link box of a
 * week written in sections, once it is handed in (sent, finished, holding a
 * link) and may be read in full now (`readableInFull`). Never a reflection, a
 * fill-in box or a tick: they are typed as they are read and never handed in.
 * On a course of a per-course term only.
 *
 * WHERE THE ASKS ARE KEPT: on the person's week record,
 * `courseWeekWork/{runId}__{uid}__{weekId}` (closed to every browser, gone
 * with the account and with the run), in one field, `askedAgain`: piece id
 * to the list of asks on it, oldest first, each
 *
 *   { id, at, byUid, byRole ("admin" | "lead" | "facilitator"), kind
 *     ("answer" | "task" | "linkBox"), why ("question" | "own-work" |
 *     "readings" | "other"), wanted (plain text, 1 to 1,000 characters),
 *     wantedBy (a London day, "YYYY-MM-DD"), aboutSavedAt (the mark of the
 *     written answer's version asked about, or null), version (the piece's
 *     version as the team read it when asking), copy (for a task or a link
 *     box: { text, linkUrl, handedInAt }, what was handed in; null for a
 *     written answer, whose version is kept on its own row), remindedAt }
 *
 * Every time is the asking route's clock (a list cannot hold the server's
 * own stamp). `normalizeCourseWeekWork` leaves the field out, so nothing the
 * person is sent through the record's reader names it: the person's own
 * pages read their asks only through `./own.ts`, which hands on the fields
 * `./person.ts` lists and nothing else (never `byUid`, `version` or anything
 * of the team's marks).
 *
 * AN ASK IS OPEN while nothing has been handed in after it. Nothing lapses by
 * itself: an ask stays open until something is handed in.
 *
 * Pure: no reads, no clock of its own. Read and written only through
 * `src/lib/courses/askAgain/` and the asking route.
 */

export const ASKED_AGAIN_FIELD = "askedAgain";

/** Why somebody on the team asked for a piece again. */
export const ASK_REASONS = ["question", "own-work", "readings", "other"] as const;
export type AskReason = (typeof ASK_REASONS)[number];

/** As what somebody asked: an admin, the course's lead, or a facilitator of the person's group. */
export const ASKER_ROLES = ["admin", "lead", "facilitator"] as const;
export type AskerRole = (typeof ASKER_ROLES)[number];

export const ASK_LIMITS = {
  /** What they would like to see, in characters. */
  wanted: 1000,
  /** Asks on one piece, ever. A fourth is refused. */
  perPiece: 3,
  /** The latest day a new version can be wanted by, in days from today. */
  daysAhead: 28,
  /** Asks one person may make in a day, on every course. */
  perPresserDay: 30,
} as const;

/** What a task or a link box held when it was asked for again. A link is kept as words. */
export type AskCopy = { text: string; linkUrl: string; handedInAt: Date | null };

/** One ask, as stored. */
export type AskEntry = {
  id: string;
  at: Date;
  byUid: string;
  byRole: AskerRole;
  kind: HandedInKind;
  why: AskReason;
  wanted: string;
  /** A London day, "YYYY-MM-DD". */
  wantedBy: string;
  /** A written answer's version asked about (its `savedAt`), or null. */
  aboutSavedAt: Date | null;
  /** The piece's version as the team read it when asking (`pieceVersionOf`), or null. */
  version: Date | null;
  copy: AskCopy | null;
  /** When the one reminder went, or null. */
  remindedAt: Date | null;
};

type Raw = Record<string, unknown>;

function instantOf(stamp: unknown): Date | null {
  const at = stamp instanceof Date ? stamp : typeof (stamp as { toDate?: unknown })?.toDate === "function" ? (stamp as { toDate: () => Date }).toDate() : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

function mapOf(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
}

export function isAskReason(value: unknown): value is AskReason {
  return (ASK_REASONS as readonly unknown[]).includes(value);
}

function isAskerRole(value: unknown): value is AskerRole {
  return (ASKER_ROLES as readonly unknown[]).includes(value);
}

export function isAskableKind(value: unknown): value is HandedInKind {
  return (HANDED_IN_KINDS as readonly unknown[]).includes(value);
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function copyOf(value: unknown): AskCopy | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Raw;
  return {
    text: typeof raw.text === "string" ? raw.text : "",
    linkUrl: typeof raw.linkUrl === "string" ? raw.linkUrl : "",
    handedInAt: instantOf(raw.handedInAt),
  };
}

/** One stored ask, or null for one not of the shape. */
function askOf(value: unknown): AskEntry | null {
  const raw = mapOf(value);
  const at = instantOf(raw.at);
  if (!at || typeof raw.id !== "string" || !raw.id) return null;
  if (!isAskerRole(raw.byRole) || !isAskReason(raw.why) || !isAskableKind(raw.kind)) return null;
  if (typeof raw.wantedBy !== "string" || !DAY_KEY.test(raw.wantedBy)) return null;
  return {
    id: raw.id,
    at,
    byUid: typeof raw.byUid === "string" ? raw.byUid : "",
    byRole: raw.byRole,
    kind: raw.kind,
    why: raw.why,
    wanted: typeof raw.wanted === "string" ? raw.wanted : "",
    wantedBy: raw.wantedBy,
    aboutSavedAt: instantOf(raw.aboutSavedAt),
    version: instantOf(raw.version),
    copy: copyOf(raw.copy),
    remindedAt: instantOf(raw.remindedAt),
  };
}

/** Every piece's asks on a record, oldest first. Never throws: an entry not of the shape is left out. */
export function readAsks(data: Raw | null | undefined): Map<string, AskEntry[]> {
  const out = new Map<string, AskEntry[]>();
  if (!data) return out;
  for (const [pieceId, list] of Object.entries(mapOf(data[ASKED_AGAIN_FIELD]))) {
    if (!pieceId || !Array.isArray(list)) continue;
    const asks = list.map(askOf).filter((ask): ask is AskEntry => ask !== null);
    asks.sort((a, b) => a.at.getTime() - b.at.getTime());
    if (asks.length > 0) out.set(pieceId, asks);
  }
  return out;
}

/** The latest ask on a piece, or null. */
export function latestAskOf(asks: ReadonlyMap<string, readonly AskEntry[]>, pieceId: string): AskEntry | null {
  const list = asks.get(pieceId);
  return list && list.length > 0 ? list[list.length - 1] : null;
}

/** The latest ask's facts, as `readingStateOf` takes them. */
export function askFactsOf(ask: AskEntry | null): AskFacts {
  return ask ? { askedAt: ask.at, wantedBy: ask.wantedBy } : null;
}

/** THE LATEST ASK ON A PIECE AS `readingStateOf` TAKES IT, read off a stored record, or null. */
export function latestAskFacts(record: Raw | null | undefined, pieceId: string): AskFacts {
  return askFactsOf(latestAskOf(readAsks(record), pieceId));
}

/** Every piece's latest ask, as `pieceFactsOf` takes them. */
export function asksFactsOf(asks: ReadonlyMap<string, readonly AskEntry[]>): Map<string, AskFacts> {
  return new Map([...asks.keys()].map((pieceId) => [pieceId, askFactsOf(latestAskOf(asks, pieceId))]));
}

/** Every version a piece's asks were about (a written answer's), for the cap on earlier versions. */
export function askedSavedAtsOf(asks: ReadonlyMap<string, readonly AskEntry[]>, pieceId: string): Date[] {
  return (asks.get(pieceId) ?? []).flatMap((ask) => (ask.aboutSavedAt ? [ask.aboutSavedAt] : []));
}

/** An ask is open while nothing has been handed in after it. */
export function askIsOpen(ask: AskEntry, handedInAt: Date | null): boolean {
  return handedInAt === null || handedInAt.getTime() <= ask.at.getTime();
}

/** One ask as it is stored: only the fields it has. */
export function storedAsk(ask: AskEntry): Raw {
  return {
    id: ask.id,
    at: ask.at,
    byUid: ask.byUid,
    byRole: ask.byRole,
    kind: ask.kind,
    why: ask.why,
    wanted: ask.wanted,
    wantedBy: ask.wantedBy,
    aboutSavedAt: ask.aboutSavedAt,
    version: ask.version,
    copy: ask.copy ? { text: ask.copy.text, linkUrl: ask.copy.linkUrl, handedInAt: ask.copy.handedInAt } : null,
    remindedAt: ask.remindedAt,
  };
}

/**
 * A PIECE'S LIST OF ASKS, written whole, for `set(ref, patch, { merge: true })`:
 * the nested map names this piece alone, so every other piece's list stays
 * as it is.
 */
export function asksPatch(pieceId: string, list: readonly AskEntry[]): Raw {
  return { [ASKED_AGAIN_FIELD]: { [pieceId]: list.map(storedAsk) } };
}

// ---------------------------------------------------------------------------
// The day it is wanted by
// ---------------------------------------------------------------------------

/** Whether a London day is from tomorrow to `daysAhead` days ahead of `now`'s London day. */
export function wantedByIsOpen(wantedBy: string, now: Date): boolean {
  if (!DAY_KEY.test(wantedBy)) return false;
  let ahead: number;
  try {
    ahead = daysBetween(londonDateKey(now), wantedBy);
  } catch {
    return false;
  }
  return Number.isFinite(ahead) && ahead >= 1 && ahead <= ASK_LIMITS.daysAhead;
}

/** The London day the one reminder goes on: the day before the day wanted. */
export function remindOnOf(wantedBy: string): string {
  return addDaysToKey(wantedBy, -1);
}

/** The London day a key falls on, as an instant at its London noon, for labelling it. */
export function dayKeyInstant(key: string): Date {
  return new Date(`${key}T12:00:00Z`);
}

// ---------------------------------------------------------------------------
// The asking route's body
// ---------------------------------------------------------------------------

/**
 * What the asking route is sent: whose work, which week, which piece, the
 * version of the piece the asker's page drew (`FactsOfPiece.version`, an
 * ISO 8601 instant, or null for a piece with nothing saved), why, what is
 * wanted and by when.
 */
export type AskBody = { uid: string; weekId: string; itemId: string; version: string | null; why: AskReason; wanted: string; wantedBy: string };

/** Why a body was refused. */
export type AskBodyProblem = "shape" | "wanted" | "day";

const WEEK_ID = /^w(\d{2})$/;
const MAX_ID_LENGTH = 128;
/** A version as `pieceFactsOf` writes it: an ISO 8601 instant, as the read marks' route takes one. */
const VERSION = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** Whether a version is as `pieceFactsOf` writes one, or null for a piece with nothing saved. */
function isVersion(version: unknown): version is string | null {
  return version === null || (typeof version === "string" && VERSION.test(version) && !Number.isNaN(Date.parse(version)));
}
const ID = /^[A-Za-z0-9_-]+$/;

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH && ID.test(value);
}

/** The week's number from its id ("w03" is 3), or 0. */
export function weekNumberOf(weekId: string): number {
  const match = WEEK_ID.exec(weekId);
  const n = match ? Number(match[1]) : 0;
  return n >= 1 && n <= 60 ? n : 0;
}

/** The body, or what is wrong with it. `wanted` is trimmed; its line breaks are kept. */
export function parseAskBody(raw: unknown, now: Date): { ok: true; body: AskBody } | { ok: false; problem: AskBodyProblem } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, problem: "shape" };
  const body = raw as Raw;
  if (!isId(body.uid) || !isId(body.itemId) || typeof body.weekId !== "string" || weekNumberOf(body.weekId) === 0) return { ok: false, problem: "shape" };
  // The version drawn is required: a page that sends none could ask about words its asker never read.
  if (!("version" in body) || !isVersion(body.version)) return { ok: false, problem: "shape" };
  if (!isAskReason(body.why) || typeof body.wanted !== "string" || typeof body.wantedBy !== "string") return { ok: false, problem: "shape" };
  const wanted = body.wanted.trim();
  if (wanted.length === 0 || wanted.length > ASK_LIMITS.wanted) return { ok: false, problem: "wanted" };
  if (!wantedByIsOpen(body.wantedBy, now)) return { ok: false, problem: "day" };
  return { ok: true, body: { uid: body.uid, weekId: body.weekId, itemId: body.itemId, version: body.version, why: body.why, wanted, wantedBy: body.wantedBy } };
}
