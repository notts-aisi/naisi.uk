import { shortDate } from "@/features/events/eventWhen";
import { isAddressableId } from "@/lib/addressableId";
import { TALK_TO_AN_ADMIN_FIRST } from "@/lib/applications/intakes/decide/adminFirstWords";
import { formatSiteDate, siteDayKey } from "@/lib/datetime/siteTime";

/**
 * `memberConductFlags/{uid}`: THE FLAGS ON ONE PERSON'S RECORD. A flag is a
 * light note admins keep about a member: Prioritise, Deprioritise or For the
 * record, with what it is about, a reason, who set it and when, who wrote the
 * words now shown, and a day to look at it again. Several to a person, at
 * most `CONDUCT_FLAG_FIELD_LIMITS.entries`.
 *
 * ## Why this is not a field on users/{uid}
 *
 * `users/{uid}` is OWN-ROW READABLE, and `AuthProvider` holds a live
 * `onSnapshot` on that exact document for the whole session. A reason written
 * there would stream into the person's own browser on every authed page, the
 * instant an admin wrote it, and could name whoever reported them. So the
 * flags live in their own collection, `allow read, write: if false` for every
 * browser, admins included, and only the admin routes under
 * `src/app/api/admin/` read or write it.
 *
 * ## Who reads a flag: admins, and every reading is an opening
 *
 * Nothing a flag holds, not even that one exists or its kind, reaches anybody
 * who is not an admin, the person it is about included, with one exception:
 * where an intake's lead decides on the person's application, a
 * Deprioritise flag shows the lead the marker and nothing else
 * (`./conductFlagMarker.ts`), each showing recorded. A reviewer is never
 * shown it. An answer from the
 * server that shows a named person's flag is recorded in `recordOpenings`
 * BEFORE it is given (`src/lib/firestore/recordOpenings.ts`): one person's
 * record as a `conduct-flag` row, a list that shows kinds as a
 * `conduct-flags-list` row naming everybody on it. A count with no names is
 * not an opening. No write answers with anything of a flag: each answers
 * `{ ok, id }`, and the screen reads back through the opening route.
 *
 * ## The doc id is the uid
 *
 * One document a person, addressed, holding a list. The account-deletion
 * sweep is a single addressed delete with no query and no index, and the
 * Flags page is one read of a small collection. Removing the last flag
 * deletes the document, so absence is the empty record everywhere.
 *
 * ## A flag set before there were several
 *
 * Until flags came in kinds, a document held one flag at its top level
 * (`flagged`, `reason`, `byUid`, `byName`, `at`). Such a document READS as
 * one entry of the plain kind ("For the record"), about something else, to be
 * looked at again on the day it is read, so it comes to an admin's attention
 * and is given its kind by hand. The first write to the document moves it
 * into the list, in the same write, with its words, who set it and when.
 *
 * Pure and client safe: no Firestore import. The routes read and write; this
 * file decides what a stored document means, what a write may change, and
 * what an admin's answer carries.
 */

export const CONDUCT_FLAG_FIELD_LIMITS = {
  /** The most flags one record holds. */
  entries: 20,
  reason: 500,
  /** What a flag is about, as it read when it was set. */
  label: 120,
  /** A name kept beside a flag: who set it, who wrote its words. */
  name: 120,
  /** An id inside what a flag is about. */
  id: 200,
} as const;

/** What a flag says. */
export const FLAG_KINDS = ["prioritise", "deprioritise", "record"] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];

/** Each kind's name, as its pill says it. */
export const FLAG_KIND_WORDS: Record<FlagKind, string> = {
  prioritise: "Prioritise",
  deprioritise: "Deprioritise",
  record: "For the record",
};

/**
 * What each kind does, as the form says it beside the choice. Prioritise and
 * For the record are seen by admins alone; a Deprioritise flag shows an
 * intake's leads the marker on the person's applications, and nothing else
 * (never its reviewers).
 */
export const FLAG_KIND_MEANS: Record<FlagKind, string> = {
  prioritise: "Consider first for places, facilitating and the incubators. Only admins see it.",
  deprioritise: `Consider after others. On their applications, leads see only “${TALK_TO_AN_ADMIN_FIRST}”.`,
  record: "No effect. A fact worth keeping. Only admins see it.",
};

/**
 * What others see of one flag, as a person's record says it on that flag:
 * for Deprioritise, the marker on their applications and never the reason;
 * null for the other two kinds, which nobody but an admin sees.
 */
export function flagOthersSee(kind: FlagKind, firstName: string): string | null {
  if (kind !== "deprioritise") return null;
  const whose = firstName.trim() ? `${firstName.trim()}’s` : "their";
  return `Leads see “${TALK_TO_AN_ADMIN_FIRST}” on ${whose} applications. Never the reason.`;
}

/** The id a flag set before there were several reads with, before and after it moves into the list. */
export const EARLIER_FLAG_ID = "earlierflag0";

const ID_LENGTH = 12;
const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const ENTRY_ID = /^[A-Za-z0-9]{1,40}$/;

/** The bytes at or above this are thrown away, so each of the 62 characters is as likely as the next. */
const UNBIASED_BELOW = 256 - (256 % ID_ALPHABET.length);

/** A new flag's id: twelve letters and digits from the platform's random source, each drawn evenly. */
export function mintFlagEntryId(taken: Iterable<string> = []): string {
  const used = new Set(taken);
  const bytes = new Uint8Array(ID_LENGTH * 2);
  for (;;) {
    let id = "";
    while (id.length < ID_LENGTH) {
      globalThis.crypto.getRandomValues(bytes);
      for (const byte of bytes) {
        if (byte >= UNBIASED_BELOW) continue;
        id += ID_ALPHABET[byte % ID_ALPHABET.length];
        if (id.length === ID_LENGTH) break;
      }
    }
    if (!used.has(id) && id !== EARLIER_FLAG_ID) return id;
  }
}

/** Whether a value could be a flag's id. */
export function isFlagEntryId(value: unknown): value is string {
  return typeof value === "string" && ENTRY_ID.test(value);
}

// ---------------------------------------------------------------------------
// The stored shape
// ---------------------------------------------------------------------------

/**
 * What a flag is about, with the words it had when it was set. A course is
 * one intake of a term (or one programme of an older combined form); its run
 * and course may be unnamed yet.
 */
export type FlagAbout =
  | { kind: "course"; courseId: string | null; runId: string | null; termId: string; intakeId: string; label: string }
  | { kind: "event"; eventId: string; label: string }
  | { kind: "other"; label: string };

export type FlagEntry = {
  id: string;
  kind: FlagKind;
  about: FlagAbout;
  /** Plain text, 1 to 500 characters. Admins only, and only through an opening. */
  reason: string;
  /** Who made the flag and when. Never changes. */
  setByUid: string;
  setByName: string;
  setAt: Date | null;
  /** Who wrote the words now shown, and when: the setter's until somebody rewords it. */
  reasonByUid: string;
  reasonByName: string;
  reasonAt: Date | null;
  /** The last change of kind, about or day, or a "Keep it" at a second look. */
  changedByUid: string | null;
  changedByName: string | null;
  changedAt: Date | null;
  /** The day to look at it again, a London civil date, "YYYY-MM-DD". */
  lookAgainOn: string;
};

export type MemberConductFlagDoc = {
  /** Firestore doc id: the uid of the person the flags are about. */
  uid: string;
  entries: FlagEntry[];
  /** Read from the shape before there were several: the next write moves it into the list. */
  earlier: boolean;
};

type Raw = Record<string, unknown>;

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

function str(v: unknown, max?: number): string {
  const s = typeof v === "string" ? v : "";
  return max === undefined ? s : s.slice(0, max);
}

function record(v: unknown): Raw {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real "YYYY-MM-DD" civil date: the thirty-first of February is not one. */
export function isFlagDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/** An id inside what a flag is about, or null. */
function aboutId(v: unknown): string | null {
  return typeof v === "string" && v.length <= CONDUCT_FLAG_FIELD_LIMITS.id && isAddressableId(v) ? v : null;
}

function normaliseAbout(v: unknown): FlagAbout {
  const about = record(v);
  const label = str(about.label, CONDUCT_FLAG_FIELD_LIMITS.label);
  if (about.kind === "course") {
    const termId = aboutId(about.termId);
    const intakeId = aboutId(about.intakeId);
    if (termId && intakeId) {
      return { kind: "course", courseId: aboutId(about.courseId), runId: aboutId(about.runId), termId, intakeId, label };
    }
  }
  if (about.kind === "event") {
    const eventId = aboutId(about.eventId);
    if (eventId) return { kind: "event", eventId, label };
  }
  return { kind: "other", label };
}

function normaliseEntry(v: unknown, today: string): FlagEntry | null {
  const raw = record(v);
  if (!isFlagEntryId(raw.id)) return null;
  const kind = FLAG_KINDS.includes(raw.kind as FlagKind) ? (raw.kind as FlagKind) : "record";
  const setByUid = str(raw.setByUid);
  const setByName = str(raw.setByName, CONDUCT_FLAG_FIELD_LIMITS.name);
  const setAt = tsToDate(raw.setAt);
  const changedByUid = typeof raw.changedByUid === "string" && raw.changedByUid ? raw.changedByUid : null;
  return {
    id: raw.id,
    kind,
    about: normaliseAbout(raw.about),
    reason: str(raw.reason, CONDUCT_FLAG_FIELD_LIMITS.reason),
    setByUid,
    setByName,
    setAt,
    reasonByUid: str(raw.reasonByUid) || setByUid,
    reasonByName: str(raw.reasonByName, CONDUCT_FLAG_FIELD_LIMITS.name) || setByName,
    reasonAt: tsToDate(raw.reasonAt) ?? setAt,
    changedByUid,
    changedByName: changedByUid ? str(raw.changedByName, CONDUCT_FLAG_FIELD_LIMITS.name) : null,
    changedAt: changedByUid ? tsToDate(raw.changedAt) : null,
    lookAgainOn: isFlagDay(raw.lookAgainOn) ? raw.lookAgainOn : today,
  };
}

/**
 * One stored document as its list of flags. `today` is the London day the
 * read happens on: the day to look again of a flag set before there were
 * several, so it reads as due.
 */
export function normalizeMemberConductFlag(uid: string, data: Raw, today: string): MemberConductFlagDoc {
  if (Array.isArray(data.entries)) {
    const entries: FlagEntry[] = [];
    const seen = new Set<string>();
    for (const raw of data.entries) {
      const entry = normaliseEntry(raw, today);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      entries.push(entry);
      if (entries.length === CONDUCT_FLAG_FIELD_LIMITS.entries) break;
    }
    return { uid, entries, earlier: false };
  }
  if (data.flagged === true) {
    const byUid = str(data.byUid);
    const byName = str(data.byName, CONDUCT_FLAG_FIELD_LIMITS.name);
    const at = tsToDate(data.at);
    return {
      uid,
      earlier: true,
      entries: [
        {
          id: EARLIER_FLAG_ID,
          kind: "record",
          about: { kind: "other", label: "" },
          reason: str(data.reason, CONDUCT_FLAG_FIELD_LIMITS.reason),
          setByUid: byUid,
          setByName: byName,
          setAt: at,
          reasonByUid: byUid,
          reasonByName: byName,
          reasonAt: at,
          changedByUid: null,
          changedByName: null,
          changedAt: null,
          lookAgainOn: today,
        },
      ],
    };
  }
  return { uid, entries: [], earlier: false };
}

/**
 * The document a write stores: every field written, none of them undefined
 * (Firestore refuses one). Nothing of the shape before there were several
 * survives a write, because the write replaces the whole document.
 */
export function storedFlagDoc(uid: string, entries: readonly FlagEntry[], at: Date): Raw {
  return {
    uid,
    entries: entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      about: storedAbout(entry.about),
      reason: entry.reason,
      setByUid: entry.setByUid,
      setByName: entry.setByName,
      setAt: entry.setAt,
      reasonByUid: entry.reasonByUid,
      reasonByName: entry.reasonByName,
      reasonAt: entry.reasonAt,
      changedByUid: entry.changedByUid,
      changedByName: entry.changedByName,
      changedAt: entry.changedAt,
      lookAgainOn: entry.lookAgainOn,
    })),
    updatedAt: at,
  };
}

function storedAbout(about: FlagAbout): Raw {
  if (about.kind === "course") {
    return {
      kind: "course",
      courseId: about.courseId,
      runId: about.runId,
      termId: about.termId,
      intakeId: about.intakeId,
      label: about.label,
    };
  }
  if (about.kind === "event") return { kind: "event", eventId: about.eventId, label: about.label };
  return { kind: "other", label: about.label };
}

// ---------------------------------------------------------------------------
// What a write may say, and what it changes
// ---------------------------------------------------------------------------

/**
 * Control characters out, surrounding whitespace trimmed, capped at the
 * shared limit. The reason is plain text and is drawn as a text node, never
 * as markup.
 *
 * NEWLINES SURVIVE. `MemberText` draws with `pre-wrap`, so an admin who wrote
 * what happened on one line and when on the next gets back what they wrote.
 * Carriage returns fold into newlines first, every other control character
 * becomes a space, and three or more newlines collapse to one blank line.
 */
export function cleanReason(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, CONDUCT_FLAG_FIELD_LIMITS.reason);
}

/** A one-line label: control characters and runs of spaces become one space, capped. */
function cleanLabel(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CONDUCT_FLAG_FIELD_LIMITS.label);
}

/** A name kept beside a flag: one line, capped, never empty. */
export function flagActorName(displayName: string | null | undefined): string {
  const name = cleanLabel(displayName ?? "").slice(0, CONDUCT_FLAG_FIELD_LIMITS.name);
  return name || "An admin";
}

export type FlagActor = { uid: string; name: string };

export type FlagInput = { kind: FlagKind; about: FlagAbout; reason: string; lookAgainOn: string };

export type FlagChange = {
  kind?: FlagKind;
  about?: FlagAbout;
  reason?: string;
  lookAgainOn?: string;
  /** "Keep it" at a second look: recorded as a change even when nothing else moves. */
  keep?: true;
};

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export const FLAG_WORDS = {
  kind: "Choose what the flag says: Prioritise, Deprioritise or For the record.",
  about: "Say what the flag is about: a course, an event or something else.",
  reason: "Give a reason: what happened, in a sentence or two.",
  day: "Choose the day to look at it again: today or a later day, within five years.",
  nothing: "There is nothing to change.",
  keep: "Keeping a flag needs the day to look at it again.",
} as const;

/** The latest day to look again: five years on, so a mistyped year is caught. */
function latestDay(today: string): string {
  const [year, rest] = [Number(today.slice(0, 4)), today.slice(4)];
  return `${year + 5}${rest}`;
}

function parseKind(v: unknown): FlagKind | null {
  return FLAG_KINDS.includes(v as FlagKind) ? (v as FlagKind) : null;
}

function parseAbout(v: unknown): FlagAbout | null {
  const about = record(v);
  const label = cleanLabel(about.label);
  if (!label) return null;
  if (about.kind === "course") {
    const termId = aboutId(about.termId);
    const intakeId = aboutId(about.intakeId);
    if (!termId || !intakeId) return null;
    const courseId = about.courseId === null || about.courseId === undefined ? null : aboutId(about.courseId);
    const runId = about.runId === null || about.runId === undefined ? null : aboutId(about.runId);
    if ((about.courseId != null && !courseId) || (about.runId != null && !runId)) return null;
    return { kind: "course", courseId, runId, termId, intakeId, label };
  }
  if (about.kind === "event") {
    const eventId = aboutId(about.eventId);
    return eventId ? { kind: "event", eventId, label } : null;
  }
  if (about.kind === "other") return { kind: "other", label };
  return null;
}

function parseDay(v: unknown, today: string): string | null {
  return isFlagDay(v) && v >= today && v <= latestDay(today) ? v : null;
}

/** A new flag, as a request body says it. Every field is needed. */
export function parseFlagInput(body: unknown, today: string): Parsed<FlagInput> {
  const raw = record(body);
  const kind = parseKind(raw.kind);
  if (!kind) return { ok: false, error: FLAG_WORDS.kind };
  const about = parseAbout(raw.about);
  if (!about) return { ok: false, error: FLAG_WORDS.about };
  const reason = cleanReason(raw.reason);
  if (!reason) return { ok: false, error: FLAG_WORDS.reason };
  const lookAgainOn = parseDay(raw.lookAgainOn, today);
  if (!lookAgainOn) return { ok: false, error: FLAG_WORDS.day };
  return { ok: true, value: { kind, about, reason, lookAgainOn } };
}

/** A change to one flag, as a request body says it: any of its four parts, or "Keep it" with a day. */
export function parseFlagChange(body: unknown, today: string): Parsed<FlagChange> {
  const raw = record(body);
  const change: FlagChange = {};
  if (raw.kind !== undefined) {
    const kind = parseKind(raw.kind);
    if (!kind) return { ok: false, error: FLAG_WORDS.kind };
    change.kind = kind;
  }
  if (raw.about !== undefined) {
    const about = parseAbout(raw.about);
    if (!about) return { ok: false, error: FLAG_WORDS.about };
    change.about = about;
  }
  if (raw.reason !== undefined) {
    const reason = cleanReason(raw.reason);
    if (!reason) return { ok: false, error: FLAG_WORDS.reason };
    change.reason = reason;
  }
  if (raw.lookAgainOn !== undefined) {
    const day = parseDay(raw.lookAgainOn, today);
    if (!day) return { ok: false, error: FLAG_WORDS.day };
    change.lookAgainOn = day;
  }
  if (raw.keep !== undefined) {
    if (raw.keep !== true) return { ok: false, error: FLAG_WORDS.nothing };
    if (change.lookAgainOn === undefined) return { ok: false, error: FLAG_WORDS.keep };
    change.keep = true;
  }
  if (Object.keys(change).length === 0) return { ok: false, error: FLAG_WORDS.nothing };
  return { ok: true, value: change };
}

export type FlagRefusal = { status: 404 | 409; error: string };
export type FlagWrite = { ok: true; entries: FlagEntry[] } | ({ ok: false } & FlagRefusal);

const NO_FLAG: FlagRefusal = { status: 404, error: "That flag is not on this record any more." };

function sameAbout(a: FlagAbout, b: FlagAbout): boolean {
  return JSON.stringify(storedAbout(a)) === JSON.stringify(storedAbout(b));
}

/** The list with one more flag at its end, or the refusal when the record is full. */
export function addFlagEntry(entries: readonly FlagEntry[], input: FlagInput, actor: FlagActor, at: Date, id: string): FlagWrite {
  if (entries.length >= CONDUCT_FLAG_FIELD_LIMITS.entries) {
    return {
      ok: false,
      status: 409,
      error: `This record holds ${CONDUCT_FLAG_FIELD_LIMITS.entries} flags, the most it can. Remove one before adding another.`,
    };
  }
  const entry: FlagEntry = {
    id,
    kind: input.kind,
    about: input.about,
    reason: input.reason,
    setByUid: actor.uid,
    setByName: actor.name,
    setAt: at,
    reasonByUid: actor.uid,
    reasonByName: actor.name,
    reasonAt: at,
    changedByUid: null,
    changedByName: null,
    changedAt: null,
    lookAgainOn: input.lookAgainOn,
  };
  return { ok: true, entries: [...entries, entry] };
}

/**
 * The list with one flag changed. New words name whoever wrote them
 * (`reasonBy*`), never the admin who set the flag; a new kind, about or day,
 * or "Keep it", names whoever changed it (`changedBy*`). Who set the flag and
 * when never moves. A change that changes nothing is a write of nothing.
 */
export function changeFlagEntry(entries: readonly FlagEntry[], id: string, change: FlagChange, actor: FlagActor, at: Date): FlagWrite {
  const index = entries.findIndex((entry) => entry.id === id);
  if (index === -1) return { ok: false, ...NO_FLAG };
  const was = entries[index];
  const next: FlagEntry = { ...was };
  if (change.reason !== undefined && change.reason !== was.reason) {
    next.reason = change.reason;
    next.reasonByUid = actor.uid;
    next.reasonByName = actor.name;
    next.reasonAt = at;
  }
  let changed = change.keep === true;
  if (change.kind !== undefined && change.kind !== was.kind) {
    next.kind = change.kind;
    changed = true;
  }
  if (change.about !== undefined && !sameAbout(change.about, was.about)) {
    next.about = change.about;
    changed = true;
  }
  if (change.lookAgainOn !== undefined && change.lookAgainOn !== was.lookAgainOn) {
    next.lookAgainOn = change.lookAgainOn;
    changed = true;
  }
  if (changed) {
    next.changedByUid = actor.uid;
    next.changedByName = actor.name;
    next.changedAt = at;
  }
  const out = [...entries];
  out[index] = next;
  return { ok: true, entries: out };
}

/** The list without one flag. Its words go with it; the openings of the record are not here and stay. */
export function removeFlagEntry(entries: readonly FlagEntry[], id: string): FlagWrite {
  if (!entries.some((entry) => entry.id === id)) return { ok: false, ...NO_FLAG };
  return { ok: true, entries: entries.filter((entry) => entry.id !== id) };
}

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

/** Today in London, as "YYYY-MM-DD". */
export function flagToday(now: Date = new Date()): string {
  return siteDayKey(now);
}

/** Whether a flag is due a second look: its day has come. */
export function isFlagDue(entry: Pick<FlagEntry, "lookAgainOn">, today: string): boolean {
  return entry.lookAgainOn <= today;
}

function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/**
 * The day a new flag is looked at again unless an admin changes it, "a term
 * ahead": the first day of the next term after the one running, from the
 * terms' own first and last days; with no term running, or none after it,
 * six months on.
 */
export function defaultLookAgainOn(terms: readonly { startsOn: string | null; endsOn: string | null }[], today: string): string {
  const running = terms.find((term) => isFlagDay(term.startsOn) && isFlagDay(term.endsOn) && term.startsOn <= today && today <= term.endsOn);
  if (running && running.startsOn) {
    const after = terms
      .map((term) => term.startsOn)
      .filter((day): day is string => isFlagDay(day) && day > today && day > (running.startsOn as string))
      .sort();
    if (after.length > 0) return after[0];
  }
  return addMonths(today, 6);
}

/**
 * A civil date in the site's own form, "Sun 27 Jun", with its year when that
 * is not this year's, "Sun 27 Jun 2027" (`shortDate`): a day to look again is
 * often next year. Read at midday UTC so no clock change moves it.
 */
export function flagDayWords(day: string, now: Date = new Date()): string {
  if (!isFlagDay(day)) return "";
  return shortDate(new Date(`${day}T12:00:00Z`), now);
}

/** An instant's London day in the site's own form, "Sun 27 Jun", with its year when that is not this year's (`shortDate`). */
export function flagWhenWords(at: Date | null, now: Date = new Date()): string {
  if (!at) return "a day not recorded";
  return shortDate(at, now);
}

/** An instant's time of day in the house's clock (minutes only when they are not nought), in London. */
export function flagClockWords(at: Date): string {
  const [hour, minute] = formatSiteDate(at, { hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? "am" : "pm";
  return minute === 0 ? `${twelve}${suffix}` : `${twelve}:${String(minute).padStart(2, "0")}${suffix}`;
}

/** What a flag is about, in words: its label, or "Something else" for one that has none. */
export function flagAboutWords(about: Pick<FlagAbout, "label">): string {
  return about.label || "Something else";
}

// ---------------------------------------------------------------------------
// What an admin is sent
// ---------------------------------------------------------------------------

/** What a flag is about, as an admin's screen is sent it: the ids a change form needs, and its words. */
export type FlagAboutView = FlagAbout;

/** One flag on one person's record, as an admin who opened it is sent it. No account ids. */
export type FlagEntryView = {
  id: string;
  kind: FlagKind;
  about: FlagAboutView;
  reason: string;
  setByName: string;
  setAt: string | null;
  reasonByName: string;
  reasonAt: string | null;
  /** True when the words now shown were written by somebody else, or later, than the flag was set. */
  reworded: boolean;
  changedByName: string | null;
  changedAt: string | null;
  lookAgainOn: string;
  due: boolean;
};

/**
 * The admins a flag names (who set it, wrote its words, changed it, opened
 * the record), each by their whole name as their account holds it now, by
 * account id; an admin whose account is gone keeps the name kept beside the
 * flag. Read by the routes that answer an admin, and only for an admin.
 */
export type FlagNames = ReadonlyMap<string, string>;

/** The accounts a list of flags or a record names, to read for their whole names. */
export function flagNamedUids(entries: readonly FlagEntry[], openings: readonly Pick<FlagOpeningRow, "actorUid">[] = []): string[] {
  const uids = new Set<string>();
  for (const entry of entries) {
    for (const uid of [entry.setByUid, entry.reasonByUid, entry.changedByUid]) if (typeof uid === "string" && uid) uids.add(uid);
  }
  for (const opening of openings) if (opening.actorUid) uids.add(opening.actorUid);
  return [...uids];
}

/** An opening of a record as the log keeps it, read back for "Opened by". */
export type FlagOpeningRow = {
  actorUid: string;
  actorName: string;
  at: Date | null;
  /**
   * Where it was opened: this record, beside an application, or a list that
   * shows kinds; or "marker", the marker shown to a lead deciding on an
   * application (or, in a row from before reviewers stopped being shown it, a
   * reviewer), who were shown nothing of the record itself.
   */
  where: "record" | "application" | "list" | "marker";
};

/** The people the marker was shown to about this person, one row a person a day. Never where or why. */
export type FlagShownView = {
  byName: string;
  /** The London day, "YYYY-MM-DD". */
  day: string;
  count: number;
};

/** One admin's openings on one day, as "Opened by" lists them. */
export type FlagOpeningView = {
  byName: string;
  /** The London day, "YYYY-MM-DD". */
  day: string;
  /** The latest opening that day. */
  lastAt: string | null;
  count: number;
  /** Where they were made: this record, an application, a list. */
  where: ("record" | "application" | "list")[];
};

/**
 * One person's record as an opening answers it: the flags, the admins'
 * openings of it, and apart from those, who was shown the marker about them
 * and on which days (`shown`).
 */
export type FlagRecordView = { entries: FlagEntryView[]; openings: FlagOpeningView[]; shown: FlagShownView[] };

const iso = (at: Date | null): string | null => (at ? at.toISOString() : null);
const time = (at: Date | null | string): number => (at ? new Date(at).getTime() : 0);

function aboutView(about: FlagAbout): FlagAboutView {
  if (about.kind === "course") {
    return { kind: "course", courseId: about.courseId, runId: about.runId, termId: about.termId, intakeId: about.intakeId, label: about.label };
  }
  if (about.kind === "event") return { kind: "event", eventId: about.eventId, label: about.label };
  return { kind: "other", label: about.label };
}

/** Those due a second look first, the earliest day first; then the newest. */
function byDueThenNewest<T extends { lookAgainOn: string; setAt: Date | string | null }>(today: string) {
  return (a: T, b: T) => {
    const dueA = a.lookAgainOn <= today;
    const dueB = b.lookAgainOn <= today;
    if (dueA !== dueB) return dueA ? -1 : 1;
    if (dueA && a.lookAgainOn !== b.lookAgainOn) return a.lookAgainOn < b.lookAgainOn ? -1 : 1;
    return time(b.setAt) - time(a.setAt);
  };
}

/**
 * ONE PERSON'S RECORD, AS AN ADMIN WHO OPENED IT IS SENT IT: every flag with
 * its reason, who set it and when, who wrote its words, its day and whether it
 * is due; the openings of the record, by admin and day; and apart from those,
 * each showing of the marker about the person, by who it was
 * shown to and the day, with how many times. Called only after the opening
 * it answers is recorded. Carries no account id: names as they were kept, so
 * a deleted admin's flags still say who.
 */
export function projectFlagRecordForAdmin(
  entries: readonly FlagEntry[],
  openings: readonly FlagOpeningRow[],
  today: string,
  names: FlagNames = new Map(),
): FlagRecordView {
  const named = (uid: string, kept: string) => names.get(uid) || kept;
  const views = [...entries].sort(byDueThenNewest(today)).map<FlagEntryView>((entry) => ({
    id: entry.id,
    kind: entry.kind,
    about: aboutView(entry.about),
    reason: entry.reason,
    setByName: named(entry.setByUid, entry.setByName || "An admin"),
    setAt: iso(entry.setAt),
    reasonByName: named(entry.reasonByUid, entry.reasonByName || entry.setByName || "An admin"),
    reasonAt: iso(entry.reasonAt),
    reworded: entry.reasonByUid !== entry.setByUid || time(entry.reasonAt) !== time(entry.setAt),
    changedByName: entry.changedByUid ? named(entry.changedByUid, entry.changedByName || "An admin") : null,
    changedAt: entry.changedByUid ? iso(entry.changedAt) : null,
    lookAgainOn: entry.lookAgainOn,
    due: isFlagDue(entry, today),
  }));
  const groups = new Map<string, FlagOpeningView & { last: number }>();
  const shownGroups = new Map<string, FlagShownView & { last: number }>();
  for (const opening of openings) {
    const day = opening.at ? siteDayKey(opening.at) : "";
    if (opening.where === "marker") {
      // A showing of the marker, apart from the admins' openings: who, which day, how many times.
      const key = `${opening.actorUid}\u0000${day}`;
      const shown = shownGroups.get(key);
      const at = time(opening.at);
      if (shown) {
        shown.count += 1;
        shown.last = Math.max(shown.last, at);
      } else {
        shownGroups.set(key, { byName: named(opening.actorUid, opening.actorName || "Somebody with no name set"), day, count: 1, last: at });
      }
      continue;
    }
    const key = `${opening.actorUid}\u0000${day}`;
    const group = groups.get(key);
    const at = time(opening.at);
    if (!group) {
      groups.set(key, { byName: named(opening.actorUid, opening.actorName || "An admin"), day, lastAt: iso(opening.at), count: 1, where: [opening.where], last: at });
      continue;
    }
    group.count += 1;
    if (!group.where.includes(opening.where)) group.where.push(opening.where);
    if (at > group.last) {
      group.last = at;
      group.lastAt = iso(opening.at);
    }
  }
  const order = ["record", "application", "list"] as const;
  const opened = [...groups.values()]
    .sort((a, b) => b.last - a.last || a.byName.localeCompare(b.byName))
    .map<FlagOpeningView>(({ byName, day, lastAt, count, where }) => ({
      byName,
      day,
      lastAt,
      count,
      where: order.filter((each) => where.includes(each)),
    }));
  const shown = [...shownGroups.values()]
    .sort((a, b) => b.last - a.last || a.byName.localeCompare(b.byName))
    .map<FlagShownView>(({ byName, day, count }) => ({ byName, day, count }));
  return { entries: views, openings: opened, shown };
}

/**
 * One person's flags as a list's column shows them, beside a list an admin
 * already reads (an intake's All applications, a course's People): each kind
 * they hold once, in the kinds' own order, and on All applications what the
 * newest is about. NEVER a reason, who set one, a day, or how many there are.
 */
export type FlagMarkView = { uid: string; kinds: FlagKind[]; about?: string };

/**
 * THE MARKS OF A LIST'S FLAG COLUMN, for an admin: one for each person given
 * who holds at least one flag, in the order given, and nobody else. `withAbout`
 * adds what the newest flag is about (`flagAboutWords`), the newest being the
 * last set. Called only after the list's opening, naming exactly the people
 * answered, is recorded.
 */
export function projectFlagMarksForAdmin(people: readonly { uid: string; entries: readonly FlagEntry[] }[], withAbout: boolean): FlagMarkView[] {
  const marks: FlagMarkView[] = [];
  for (const person of people) {
    if (person.entries.length === 0) continue;
    const kinds = FLAG_KINDS.filter((kind) => person.entries.some((entry) => entry.kind === kind));
    if (!withAbout) {
      marks.push({ uid: person.uid, kinds });
      continue;
    }
    // The newest: the latest set, and of two set at once (or with no day kept) the later in the list.
    let newest = person.entries[0];
    for (const entry of person.entries) if (time(entry.setAt) >= time(newest.setAt)) newest = entry;
    marks.push({ uid: person.uid, kinds, about: flagAboutWords(newest.about) });
  }
  return marks;
}

/** One flag on the Flags page: whose it is, its kind, what it is about, who set it and when, its day. Never its reason. */
export type FlagListRow = {
  uid: string;
  /** Empty when the account has been deleted: there is no name to show. */
  name: string;
  /** The name they go by, when it adds something to the full name. */
  goBy: string | null;
  entryId: string;
  kind: FlagKind;
  about: string;
  setByName: string;
  setAt: string | null;
  lookAgainOn: string;
  due: boolean;
  /**
   * The account the flag is about has been deleted and the flags were left
   * behind (a deletion that failed part way). Such a flag can only be removed.
   */
  accountGone: boolean;
};

export type FlagListSource = { uid: string; name: string; goBy: string | null; accountGone: boolean; entries: readonly FlagEntry[] };

/**
 * EVERY FLAG, AS THE FLAGS PAGE IS SENT IT: one row a flag, those due a second
 * look first, then the newest. NEVER A REASON, nor who wrote the words: reading
 * those means opening the person's record. Called only after the list's own
 * opening, naming everybody on it, is recorded.
 */
export function projectFlagListForAdmin(people: readonly FlagListSource[], today: string, names: FlagNames = new Map()): { rows: FlagListRow[] } {
  const rows: FlagListRow[] = [];
  for (const person of people) {
    for (const entry of person.entries) {
      rows.push({
        uid: person.uid,
        name: person.name,
        goBy: person.goBy,
        entryId: entry.id,
        kind: entry.kind,
        about: flagAboutWords(entry.about),
        setByName: names.get(entry.setByUid) || entry.setByName || "An admin",
        setAt: iso(entry.setAt),
        lookAgainOn: entry.lookAgainOn,
        due: isFlagDue(entry, today),
        accountGone: person.accountGone,
      });
    }
  }
  return { rows: rows.sort(byDueThenNewest(today)) };
}
