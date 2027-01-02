import { weekNumberOf } from "../askAgain/model";
import { finishRuleId } from "../finishing/model";
import { resolveSessions } from "../sessions";
import { isValidDateKey } from "../weekPlan";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { DEFAULT_OCCASION } from "./words";

/**
 * AN INTAKE'S CERTIFICATE RULE: the settings a course of a per-course term
 * gives its certificate, stored once per run. Whether the course gives a
 * certificate at all, the sessions needed (a number, or a share of the taught
 * sessions), how many of them in person, and the coursework that counts.
 * Nothing about one course is in code: every number comes from the stored
 * rule, and the sentence people read is built from it (`./words.ts`), never
 * typed.
 *
 * ## Where it is kept
 *
 * `courseFinishing/{runId}`, a document of its own kind, `"intake-rule"`, in
 * the collection who finished already keeps (`../finishing/model.ts`). A new
 * kind and not new fields on the combined form's `"rule"`: every older reader
 * of that collection (`normalizeFinishRule`, `readFinishRule`,
 * `readFinishing`, `finishedForMember`, who finished, certificates at the
 * end, the funder's file) reads only `"rule"`, so it reads "no rule" here and
 * can never take a share, an in-person number or "no certificate" for a
 * combined form's number. The id is the run's own, so a run holds one or the
 * other, never both. Closed to every browser by `firestore.rules`, as the
 * whole collection is.
 *
 * ## What it holds
 *
 * `{ kind: "intake-rule", runId, gives, sessions, inPerson, pieces, taught,
 * words, fingerprint, setAt, firstSetAt, byUid }`:
 *  - `gives`: whether the course gives a certificate. With false, `sessions`
 *    is null, `inPerson` 0, `pieces` empty, `words` "" and `fingerprint`
 *    `"none"`: nothing is said anywhere.
 *  - `sessions`: `{ as: "count", atLeast }` (1 to 60) or `{ as: "share",
 *    percent }` (1 to 100), turned into a number of the taught sessions by
 *    `sessionsNeededOf` alone, rounded up.
 *  - `inPerson`: how many of the sessions needed must be in person, 0 for
 *    none; never more than the sessions needed once worked out.
 *  - `pieces`: the coursework switched on in the weeks ("Counts towards the
 *    certificate") WHEN THE RULE WAS LAST SAVED, in page order, each `{
 *    weekId, blockId, kind }`, at most 20. Read from the weeks, never typed.
 *  - `taught`: the number of taught sessions the sentence said.
 *  - `words`: the sentence people read, built at the save by the one builder.
 *    `fingerprint`: the first 16 hex characters of the SHA-256 of `words`.
 *  - `setAt`, `firstSetAt`: when it was last saved, and first. `byUid`: who
 *    last saved it, cleared when that account is deleted
 *    (`clearCourseFinishing`).
 *  - `presenting`: `true` where presenting counts towards the certificate,
 *    and absent otherwise, so a rule stored before it reads exactly as it did.
 *  - `symposium`: kept only while `presenting` is on: `{ name?, first,
 *    second }`. `name` is the occasion's name as it reads in a sentence,
 *    kept only when it is not the default (`occasionOf` in `./words.ts`
 *    answers it); `first` and `second` are each a date (`{ dateKey,
 *    startTimeLocal, place }`, London) or null for not set yet, and `second`
 *    only with a `first`. No date is in the words, so a date moved changes
 *    neither the words nor their fingerprint. How each person presents is
 *    a record of its own (`./presenting.ts`).
 *
 * WHY THE PIECES AND THE WORDS ARE STORED and not worked out at each read:
 * what people were told must not change because somebody switched a piece or
 * renamed it in the editor afterwards. A change reaches people only through
 * the rule's own save, which writes them again (`writeIntakeRuleIn` in
 * `./write.ts`, the one writer).
 *
 * The document goes with the run when it is destroyed (by `runId`, as every
 * document of the collection does).
 *
 * Pure: no reads, no writes, nothing server-only, so a page's client code may
 * import the types, the limits and the parser from here.
 */

/** The kind that tells an intake's rule from the combined form's `"rule"` and the lead's `"person"`. */
export const INTAKE_RULE_KIND = "intake-rule";

/** The fingerprint of a course that gives no certificate: it has no words. */
export const NO_CERTIFICATE_FINGERPRINT = "none";

/** Bounds of the stored values. Field limits, not settings of any term. */
export const INTAKE_RULE_LIMITS = {
  /** A run's plan holds at most 60 entries, so nobody can be asked to come to more sessions than that. */
  maxAtLeast: 60,
  /** A share of the taught sessions, in whole per cent. */
  maxPercent: 100,
  /** Sessions in person, at most the most sessions there can be. */
  maxInPerson: 60,
  /** Pieces of coursework that count. */
  maxPieces: 20,
  /** The sentence people read, in characters. */
  maxWords: 1200,
  /** Taught sessions a rule can be said over. */
  maxTaught: 60,
  /** The occasion's name, in characters. */
  maxOccasion: 40,
  /** A date's place, in characters. */
  maxPlace: 120,
} as const;

/** The three kinds of coursework a course can count: a task, a link box and a written answer. */
export const COUNTING_PIECE_KINDS = ["task", "linkBox", "answer"] as const;
export type CountingPieceKind = (typeof COUNTING_PIECE_KINDS)[number];

/** One piece that counts, as the rule stores it: where it is, and what kind of block it is. */
export type RulePiece = { weekId: string; blockId: string; kind: CountingPieceKind };

/** The sessions needed, as set: a number of sessions, or a share of the taught sessions. */
export type RuleSessions = { as: "count"; atLeast: number } | { as: "share"; percent: number };

/** One date of the occasion people present at: a London day, a start time ("" for none yet) and a place ("" for none yet). */
export type SymposiumDate = { dateKey: string; startTimeLocal: string; place: string };

/** The occasion, while presenting counts: its name where it is not the default, and its two dates, each null until set. */
export type RuleSymposium = { name?: string; first: SymposiumDate | null; second: SymposiumDate | null };

/** What the settings page sends and the rule keeps of it: the rest is read from the weeks and the run. */
export type IntakeRuleSettings = {
  gives: boolean;
  /** Null when the course gives no certificate. */
  sessions: RuleSessions | null;
  /** 0 for none. */
  inPerson: number;
  /** Presenting counts towards the certificate. Absent when it does not. */
  presenting?: true;
  /** The occasion and its dates, only while `presenting` is on. */
  symposium?: RuleSymposium;
};

/** A stored rule, as every reader reads it. */
export type IntakeRule = IntakeRuleSettings & {
  runId: string;
  pieces: RulePiece[];
  taught: number;
  /** "" when the course gives no certificate. */
  words: string;
  fingerprint: string;
  setAt: Date | null;
  firstSetAt: Date | null;
  /** Who last saved it, or null once that account is deleted. */
  byUid: string | null;
};

/** The rule's document: its id is the run's own, as the combined form's rule is. CONSTRUCT-ONLY. */
export function intakeRuleId(runId: string): string {
  return finishRuleId(runId);
}

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw => value !== null && typeof value === "object" && !Array.isArray(value);

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const holder = value as { toDate?: () => Date } | null;
  if (holder && typeof holder.toDate === "function") {
    const date = holder.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  }
  return null;
}

/** A whole number from `least` to `most`, or null. */
function wholeIn(value: unknown, least: number, most: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most ? value : null;
}

function isCountingKind(value: unknown): value is CountingPieceKind {
  return (COUNTING_PIECE_KINDS as readonly unknown[]).includes(value);
}

/** The sessions needed as stored, or null for anything that is not one. */
function sessionsIn(value: unknown): RuleSessions | null {
  if (!isRecord(value)) return null;
  if (value.as === "count") {
    const atLeast = wholeIn(value.atLeast, 1, INTAKE_RULE_LIMITS.maxAtLeast);
    return atLeast === null ? null : { as: "count", atLeast };
  }
  if (value.as === "share") {
    const percent = wholeIn(value.percent, 1, INTAKE_RULE_LIMITS.maxPercent);
    return percent === null ? null : { as: "share", percent };
  }
  return null;
}

const LINE_BREAK = /[\r\n\u2028\u2029]/;

/** A date's start time: "" for not set yet, or a 24-hour "HH:MM". */
function isStartTime(value: unknown): value is string {
  return typeof value === "string" && (value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
}

/** A date as stored, or null for one not of the shape. */
function symposiumDateIn(value: unknown): SymposiumDate | null {
  if (!isRecord(value)) return null;
  const { dateKey, startTimeLocal, place } = value;
  if (typeof dateKey !== "string" || !isValidDateKey(dateKey) || !isStartTime(startTimeLocal)) return null;
  if (typeof place !== "string" || place.length > INTAKE_RULE_LIMITS.maxPlace || LINE_BREAK.test(place) || place !== place.trim()) return null;
  return { dateKey, startTimeLocal, place };
}

/** The occasion as stored, or undefined for a value no rule can hold. */
function symposiumIn(value: unknown): RuleSymposium | undefined {
  if (!isRecord(value)) return undefined;
  let name: string | undefined;
  if (value.name !== undefined) {
    const given = value.name;
    if (typeof given !== "string" || !given || given !== given.trim() || given.length > INTAKE_RULE_LIMITS.maxOccasion || LINE_BREAK.test(given)) return undefined;
    name = given === DEFAULT_OCCASION ? undefined : given;
  }
  const first = value.first === null ? null : symposiumDateIn(value.first);
  const second = value.second === null ? null : symposiumDateIn(value.second);
  if ((value.first !== null && first === null) || (value.second !== null && second === null)) return undefined;
  if (second !== null && first === null) return undefined;
  return { ...(name !== undefined ? { name } : {}), first, second };
}

/** A stored piece, or null for one not of the shape: its week id must name a week ("w01" to "w60"). */
function pieceIn(value: unknown): RulePiece | null {
  if (!isRecord(value)) return null;
  const { weekId, blockId, kind } = value;
  if (typeof weekId !== "string" || weekNumberOf(weekId) === 0 || typeof blockId !== "string" || !blockId || !isCountingKind(kind)) return null;
  return { weekId, blockId, kind };
}

/**
 * THE SESSIONS NEEDED, AS A NUMBER: a count as set; a share of the taught
 * sessions rounded up (the owner: "round up, and show the number"), never
 * below 1 and never above the taught sessions. 0 for a course that gives no
 * certificate. The one place the share is worked out: every reader and the
 * sentence ask this.
 */
export function sessionsNeededOf(rule: Pick<IntakeRuleSettings, "gives" | "sessions">, taught: number): number {
  if (!rule.gives || !rule.sessions) return 0;
  if (rule.sessions.as === "count") return rule.sessions.atLeast;
  const most = Math.max(1, Math.floor(taught));
  // Whole numbers throughout: a percent of a whole number of sessions, rounded up.
  const share = Math.floor((rule.sessions.percent * most + 99) / 100);
  return Math.min(most, Math.max(1, share));
}

/** The sessions needed in person, as a number: never more than the sessions needed. */
export function inPersonNeededOf(rule: Pick<IntakeRuleSettings, "gives" | "sessions" | "inPerson">, taught: number): number {
  return Math.min(rule.gives ? rule.inPerson : 0, sessionsNeededOf(rule, taught));
}

/**
 * WHETHER A COURSE'S OFFERS MAY GO, AS FAR AS ITS RULE GOES: once its rule is
 * saved, giving a certificate or not. The hold on offers asks this beside the
 * switch that holds every course (`offersWaitForCertificateRule`); nothing in
 * this module asks it.
 */
export function offersOpenFor(rule: IntakeRule | null): boolean {
  return rule !== null;
}

/**
 * THE TAUGHT SESSIONS OF A RUN, from its own plan: every session of a taught
 * week, a week marked as having no session left out (`resolveSessions` skips
 * it). What the sentence's "of the {t} sessions" counts, and what a share is
 * a share of.
 */
export function taughtSessionsOf(run: CourseRunDoc): number {
  return resolveSessions(run, null).length;
}

/**
 * A stored rule, or null for a document that is not one: another kind, a run
 * id that is not the document's own, or values no rule can hold. A document
 * shaped like a rule but inconsistent is no rule either, never one that gives
 * a certificate: more sessions needed than it says are taught, more in person
 * than the sessions needed, or a piece whose week id names no week. A course
 * that gives no certificate reads with nothing else, whatever else is stored.
 * `presenting` reads off when absent; anything but `true` there, an occasion
 * stored without it, or an occasion not of its shape, is no rule (failing
 * closed, as every other value does).
 */
export function normalizeIntakeRule(id: string, data: Raw | undefined): IntakeRule | null {
  if (!data || data.kind !== INTAKE_RULE_KIND) return null;
  if (typeof data.runId !== "string" || data.runId !== id) return null;
  if (typeof data.gives !== "boolean") return null;
  const stamps = {
    setAt: asDate(data.setAt),
    firstSetAt: asDate(data.firstSetAt),
    byUid: typeof data.byUid === "string" && data.byUid ? data.byUid : null,
  };
  if (!data.gives) {
    return { runId: data.runId, gives: false, sessions: null, inPerson: 0, pieces: [], taught: 0, words: "", fingerprint: NO_CERTIFICATE_FINGERPRINT, ...stamps };
  }
  const sessions = sessionsIn(data.sessions);
  const taught = wholeIn(data.taught, 1, INTAKE_RULE_LIMITS.maxTaught);
  const inPerson = wholeIn(data.inPerson, 0, INTAKE_RULE_LIMITS.maxInPerson);
  if (!sessions || taught === null || inPerson === null) return null;
  // Only the one writer writes the document, and it refuses both at the save: only a hand edit could leave either.
  if (sessions.as === "count" && sessions.atLeast > taught) return null;
  if (inPerson > sessionsNeededOf({ gives: true, sessions }, taught)) return null;
  if (!Array.isArray(data.pieces) || data.pieces.length > INTAKE_RULE_LIMITS.maxPieces) return null;
  const pieces = data.pieces.map(pieceIn);
  if (pieces.some((piece) => piece === null)) return null;
  if (typeof data.words !== "string" || !data.words || data.words.length > INTAKE_RULE_LIMITS.maxWords) return null;
  if (typeof data.fingerprint !== "string" || !/^[0-9a-f]{16}$/.test(data.fingerprint)) return null;
  let presenting: Pick<IntakeRuleSettings, "presenting" | "symposium"> = {};
  if (data.presenting !== undefined || data.symposium !== undefined) {
    if (data.presenting !== true) return null;
    const symposium = symposiumIn(data.symposium);
    if (!symposium) return null;
    presenting = { presenting: true, symposium };
  }
  return {
    runId: data.runId,
    gives: true,
    sessions,
    inPerson,
    pieces: pieces as RulePiece[],
    taught,
    words: data.words,
    fingerprint: data.fingerprint,
    ...presenting,
    ...stamps,
  };
}

// ---------------------------------------------------------------------------
// The body the settings' route takes, checked before anything is read
// ---------------------------------------------------------------------------

/** What is wrong with a body, in staff words, from this one place. */
export const INTAKE_RULE_REFUSALS = {
  shape: "Say whether this course gives a certificate.",
  sessions: "Say how many sessions somebody has to come to: a number of sessions, or a share of them.",
  count: `The sessions needed have to be a whole number from 1 to ${INTAKE_RULE_LIMITS.maxAtLeast}.`,
  percent: `The share of sessions has to be a whole number from 1 to ${INTAKE_RULE_LIMITS.maxPercent}.`,
  inPerson: `The sessions in person have to be a whole number from 0 to ${INTAKE_RULE_LIMITS.maxInPerson}.`,
  noTaught: "This course has no taught sessions yet, so no rule for its certificate can be set.",
  tooManyPieces: `At most ${INTAKE_RULE_LIMITS.maxPieces} pieces of coursework can count towards the certificate. Switch some off in the weeks.`,
  wordsTooLong: "The sentence people read would be too long. Switch some coursework off in the weeks, or shorten its titles.",
  presenting: "Say whether presenting counts towards the certificate.",
  dates: "Send the dates as a first and a second, each a day or nothing yet.",
  occasion: `The name has to be one line, ${INTAKE_RULE_LIMITS.maxOccasion} characters at most.`,
  secondNeedsFirst: "Set the first date before a second one.",
  notADate: "That isn’t a date.",
  notATime: "A start time is like 18:00.",
  place: `The place has to be one line, ${INTAKE_RULE_LIMITS.maxPlace} characters at most.`,
} as const;

/** "The sessions needed can’t be more than the 6 taught sessions." */
export function moreThanTaughtWords(taught: number): string {
  return `The sessions needed can’t be more than the ${taught} taught ${taught === 1 ? "session" : "sessions"}.`;
}

/** "The sessions in person can’t be more than the 5 sessions needed." */
export function inPersonAboveNeededWords(needed: number): string {
  return `The sessions in person can’t be more than the ${needed} ${needed === 1 ? "session" : "sessions"} needed.`;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** One date from a body: null or absent for not set yet. */
function parseSymposiumDate(raw: unknown): Parsed<SymposiumDate | null> {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (!isRecord(raw)) return { ok: false, error: INTAKE_RULE_REFUSALS.dates };
  if (typeof raw.dateKey !== "string" || !isValidDateKey(raw.dateKey)) return { ok: false, error: INTAKE_RULE_REFUSALS.notADate };
  const startTimeLocal = raw.startTimeLocal === undefined || raw.startTimeLocal === null ? "" : raw.startTimeLocal;
  if (!isStartTime(startTimeLocal)) return { ok: false, error: INTAKE_RULE_REFUSALS.notATime };
  const given = raw.place === undefined || raw.place === null ? "" : raw.place;
  if (typeof given !== "string") return { ok: false, error: INTAKE_RULE_REFUSALS.place };
  const place = given.trim();
  if (place.length > INTAKE_RULE_LIMITS.maxPlace || LINE_BREAK.test(place)) return { ok: false, error: INTAKE_RULE_REFUSALS.place };
  return { ok: true, value: { dateKey: raw.dateKey, startTimeLocal, place } };
}

/**
 * The occasion from a body, `{ name?, first, second }`, any part absent for
 * not set yet. The name is trimmed and kept only when it is not the default;
 * a second date only with a first.
 */
function parseSymposium(raw: unknown): Parsed<RuleSymposium> {
  if (raw === undefined || raw === null) return { ok: true, value: { first: null, second: null } };
  if (!isRecord(raw)) return { ok: false, error: INTAKE_RULE_REFUSALS.dates };
  let name: string | undefined;
  if (raw.name !== undefined && raw.name !== null) {
    if (typeof raw.name !== "string") return { ok: false, error: INTAKE_RULE_REFUSALS.occasion };
    const trimmed = raw.name.trim();
    if (trimmed.length > INTAKE_RULE_LIMITS.maxOccasion || LINE_BREAK.test(trimmed)) return { ok: false, error: INTAKE_RULE_REFUSALS.occasion };
    name = trimmed && trimmed !== DEFAULT_OCCASION ? trimmed : undefined;
  }
  const first = parseSymposiumDate(raw.first);
  if (!first.ok) return first;
  const second = parseSymposiumDate(raw.second);
  if (!second.ok) return second;
  if (second.value !== null && first.value === null) return { ok: false, error: INTAKE_RULE_REFUSALS.secondNeedsFirst };
  return { ok: true, value: { ...(name !== undefined ? { name } : {}), first: first.value, second: second.value } };
}

/**
 * `{ gives, sessions, inPerson, presenting?, symposium? }`, checked against
 * the run's taught sessions. A course that gives no certificate keeps nothing
 * else, whatever else the page sent (the rest of the page goes with the
 * switch); with presenting off or absent, no occasion is kept either. Refusals
 * are in staff words, from `INTAKE_RULE_REFUSALS`.
 */
export function parseIntakeRuleSettings(raw: unknown, taught: number): Parsed<IntakeRuleSettings> {
  if (!isRecord(raw) || typeof raw.gives !== "boolean") return { ok: false, error: INTAKE_RULE_REFUSALS.shape };
  if (!raw.gives) return { ok: true, value: { gives: false, sessions: null, inPerson: 0 } };
  const most = wholeIn(taught, 1, INTAKE_RULE_LIMITS.maxTaught);
  if (most === null) return { ok: false, error: INTAKE_RULE_REFUSALS.noTaught };
  const given = raw.sessions;
  if (!isRecord(given) || (given.as !== "count" && given.as !== "share")) return { ok: false, error: INTAKE_RULE_REFUSALS.sessions };
  let sessions: RuleSessions;
  if (given.as === "count") {
    const atLeast = wholeIn(given.atLeast, 1, INTAKE_RULE_LIMITS.maxAtLeast);
    if (atLeast === null) return { ok: false, error: INTAKE_RULE_REFUSALS.count };
    if (atLeast > most) return { ok: false, error: moreThanTaughtWords(most) };
    sessions = { as: "count", atLeast };
  } else {
    const percent = wholeIn(given.percent, 1, INTAKE_RULE_LIMITS.maxPercent);
    if (percent === null) return { ok: false, error: INTAKE_RULE_REFUSALS.percent };
    sessions = { as: "share", percent };
  }
  const inPerson = wholeIn(raw.inPerson, 0, INTAKE_RULE_LIMITS.maxInPerson);
  if (inPerson === null) return { ok: false, error: INTAKE_RULE_REFUSALS.inPerson };
  const needed = sessionsNeededOf({ gives: true, sessions }, most);
  if (inPerson > needed) return { ok: false, error: inPersonAboveNeededWords(needed) };
  if (raw.presenting !== undefined && typeof raw.presenting !== "boolean") return { ok: false, error: INTAKE_RULE_REFUSALS.presenting };
  if (raw.presenting !== true) return { ok: true, value: { gives: true, sessions, inPerson } };
  const symposium = parseSymposium(raw.symposium);
  if (!symposium.ok) return symposium;
  return { ok: true, value: { gives: true, sessions, inPerson, presenting: true, symposium: symposium.value } };
}
