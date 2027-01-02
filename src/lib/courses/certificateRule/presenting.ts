import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { runEndOf, type RunEnd } from "../finishing/runEnd";
import { cleanTypedLine, dayOverOf, type IntakeRule } from "./model";

/**
 * PRESENTING, WHERE IT COUNTS TOWARDS AN INTAKE'S CERTIFICATE: the ways a
 * person can present, the record of how they said they would and whether a
 * lead or an admin recorded that they did, and when such a course is over.
 *
 * A course's rule says whether presenting counts (`presenting: true` on the
 * rule, `./model.ts`) and names the occasion and its dates (`symposium`). The
 * requirement is that the person presented: any of the four ways meets it,
 * once a lead or an admin has recorded it. The ways are an order of
 * preference, not equal choices (the owner, Sat 2 Jan 2027), and every page
 * draws them in this order.
 *
 * ## Where it is kept
 *
 * One document per person per course, `courseFinishing/{runId}__{uid}__presenting`
 * (`presentingId`), of its own kind, `"intake-presenting"`, in the collection
 * the rule lives in, which every browser is refused. Every older reader of
 * that collection reads only its own kind, so this one is invisible to who
 * finished, certificates at the end and the funder's file. Its fields:
 *
 *  - `kind`, `runId`, `uid`: written by either writer, at creation;
 *  - `chose`, `choseAt`: how the person said they would present, and when.
 *    Absent until they say: saying nothing means the first way;
 *  - `why`, `whyHeld`: for any way but the first, one line of why, in their
 *    own words (it may hold a reason about health). "" and false for the
 *    first way, and once the line is deleted;
 *  - `presented`, `presentedAt`, `byUid`: the way a lead or an admin recorded
 *    that they presented, when, and who; null after an undo. `byUid` is
 *    top-level, so the account deletion clears it by one equality.
 *
 * The two writers, and the one function that deletes every line of why on a
 * run, are in `./presentingWrite.ts`. This module is pure: a page's client
 * code may import the ways, the limits and the parsers from here.
 *
 * THE LINE OF WHY IS NEVER HANDED ON by anything here but the normaliser,
 * and where somebody stands (`standingOf`) is given the way chosen and the
 * way recorded, never the line.
 */

/** The kind that tells a person's presenting record from the rule and the lead's decisions. */
export const PRESENTING_KIND = "intake-presenting";

/**
 * THE WAYS OF PRESENTING, in the owner's order of preference: in person at
 * the occasion's first date; in person on its second date, where the course
 * holds one; live over a video call; a video recorded beforehand, only when
 * nothing live is possible.
 */
export const PRESENTING_WAYS = ["first-date", "second-date", "live-call", "recorded"] as const;
export type PresentingWay = (typeof PRESENTING_WAYS)[number];

/** Bounds of the stored values. */
export const PRESENTING_LIMITS = {
  /** The line of why, in characters. */
  maxWhy: 200,
} as const;

/** One person's presenting record on a run. CONSTRUCT-ONLY, NEVER PARSE: every part is stored as a field. */
export function presentingId(runId: string, uid: string): string {
  return `${runId}__${uid}__presenting`;
}

/** A person's presenting record, as every reader reads it. */
export type PresentingRecord = {
  runId: string;
  uid: string;
  /** The way they said they would present, or null while they have said nothing (the first way). */
  chose: PresentingWay | null;
  /** Their line of why, "" for none: never handed to anybody but the person, the course's leads and admins. */
  why: string;
  choseAt: Date | null;
  /** The way a lead or an admin recorded that they presented, or null while nobody has. */
  presented: PresentingWay | null;
  presentedAt: Date | null;
  /** Who recorded it, or null once that account is deleted or the record is undone. */
  byUid: string | null;
};

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw => value !== null && typeof value === "object" && !Array.isArray(value);

export function isPresentingWay(value: unknown): value is PresentingWay {
  return (PRESENTING_WAYS as readonly unknown[]).includes(value);
}

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const holder = value as { toDate?: () => Date } | null;
  if (holder && typeof holder.toDate === "function") {
    const date = holder.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  }
  return null;
}

/** A way as stored: absent or null is none; anything else must be one of the four. Undefined for a value no record holds. */
function wayIn(value: unknown): PresentingWay | null | undefined {
  if (value === undefined || value === null) return null;
  return isPresentingWay(value) ? value : undefined;
}

/**
 * A stored record, or null for a document that is not one: another kind, a
 * run or person that does not build its id, or a way that is not one of the
 * four. A line of why is read only beside a way that asks for one, and
 * through the one cleaner (`cleanTypedLine`), so a line stored before reads
 * as one saved now would.
 */
export function normalizePresenting(id: string, data: Raw | undefined): PresentingRecord | null {
  if (!data || data.kind !== PRESENTING_KIND) return null;
  const { runId, uid } = data;
  if (typeof runId !== "string" || typeof uid !== "string" || !runId || !uid) return null;
  if (presentingId(runId, uid) !== id) return null;
  const chose = wayIn(data.chose);
  const presented = wayIn(data.presented);
  if (chose === undefined || presented === undefined) return null;
  const held = chose !== null && chose !== "first-date" && data.whyHeld === true && typeof data.why === "string";
  return {
    runId,
    uid,
    chose,
    why: held ? cleanTypedLine(data.why as string) : "",
    choseAt: asDate(data.choseAt),
    presented,
    presentedAt: presented === null ? null : asDate(data.presentedAt),
    byUid: presented !== null && typeof data.byUid === "string" && data.byUid ? data.byUid : null,
  };
}

// ---------------------------------------------------------------------------
// The two bodies, checked before anything is read
// ---------------------------------------------------------------------------

/** What is wrong with a body, from this one place. */
export const PRESENTING_REFUSALS = {
  /** The person's body names no way. */
  way: "Choose how you’ll present.",
  noLine: "Say why in a line first.",
  lineTooLong: `Keep it to one line: ${PRESENTING_LIMITS.maxWhy} characters at most.`,
  noSecondDate: "This course has no second date.",
  notCounted: "Presenting doesn’t count towards this course’s certificate.",
  /** A lead's or an admin's body names no way, and is not an undo. */
  recorded: "Say which way they presented, or undo it.",
  ownRecord: "Nobody records their own presenting.",
} as const;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** What a rule says of presenting, as the parsers need it. */
export type PresentingRule = Pick<IntakeRule, "gives" | "presenting" | "symposium">;

/** Whether the rule counts presenting at all. */
export function presentingCounts(rule: PresentingRule | null): boolean {
  return rule !== null && rule.gives && rule.presenting === true;
}

/** Whether the rule holds a second date. */
function holdsSecondDate(rule: PresentingRule): boolean {
  return rule.symposium?.second != null;
}

/** How a person says they will present: a way, and for any but the first, one line of why. */
export type PresentingChoice = { way: PresentingWay; why: string };

/**
 * `{ way, why }` from the person, checked against the course's rule. The
 * first way needs no line and keeps none, whatever was sent; the others need
 * one line, cleaned (`cleanTypedLine`: a tab or a line break becomes a
 * space, no other control character or bidirectional control, one space at a
 * time, trimmed) and then at most 200 characters. The second date only where the rule holds one.
 */
export function parsePresentingChoice(raw: unknown, rule: PresentingRule | null): Parsed<PresentingChoice> {
  if (!rule || !presentingCounts(rule)) return { ok: false, error: PRESENTING_REFUSALS.notCounted };
  if (!isRecord(raw) || !isPresentingWay(raw.way)) return { ok: false, error: PRESENTING_REFUSALS.way };
  const way = raw.way;
  if (way === "second-date" && !holdsSecondDate(rule)) return { ok: false, error: PRESENTING_REFUSALS.noSecondDate };
  if (way === "first-date") return { ok: true, value: { way, why: "" } };
  const why = typeof raw.why === "string" ? cleanTypedLine(raw.why) : "";
  if (!why) return { ok: false, error: PRESENTING_REFUSALS.noLine };
  if (why.length > PRESENTING_LIMITS.maxWhy) return { ok: false, error: PRESENTING_REFUSALS.lineTooLong };
  return { ok: true, value: { way, why } };
}

/**
 * `{ presented }` from a lead or an admin: one of the four ways, or null to
 * undo a record. The second date only where the rule holds one.
 */
export function parsePresented(raw: unknown, rule: PresentingRule | null): Parsed<{ presented: PresentingWay | null }> {
  if (!rule || !presentingCounts(rule)) return { ok: false, error: PRESENTING_REFUSALS.notCounted };
  if (!isRecord(raw) || !("presented" in raw)) return { ok: false, error: PRESENTING_REFUSALS.recorded };
  if (raw.presented === null) return { ok: true, value: { presented: null } };
  if (!isPresentingWay(raw.presented)) return { ok: false, error: PRESENTING_REFUSALS.recorded };
  if (raw.presented === "second-date" && !holdsSecondDate(rule)) return { ok: false, error: PRESENTING_REFUSALS.noSecondDate };
  return { ok: true, value: { presented: raw.presented } };
}

// ---------------------------------------------------------------------------
// When a course where presenting counts is over
// ---------------------------------------------------------------------------

export type CertificateEnd = {
  /** The run's own end: its last session (`runEndOf`). */
  run: RunEnd;
  /** When the course is over for its certificate; null when its sessions cannot be dated, or while `dateNotSet`. */
  endsAt: Date | null;
  /** True once it is over. Never true for a run whose sessions cannot be dated, nor while `dateNotSet`. */
  over: boolean;
  /**
   * True where presenting counts and the occasion's first date is not set
   * yet (or cannot be turned into an instant): the course has no end yet, so
   * it is not over and nobody reads short for an occasion with no date. A
   * page that draws the end says so to staff ("its date isn’t set yet").
   * False otherwise, and always with presenting off.
   */
  dateNotSet: boolean;
};

/**
 * WHEN A COURSE IS OVER FOR ITS CERTIFICATE: the end of the run's last
 * session (`runEndOf`) or, where presenting counts, the later of that and the
 * end of the LATEST date the occasion has (the second where one is set, else
 * the first: midnight after it, London time), so nobody reads short before
 * their own date has passed. Where presenting counts and no first date is
 * set, there is no end yet (`dateNotSet`). With presenting off, exactly the
 * run's own end. The one answer the readers and the end of the course both
 * ask. Never throws, whatever date is stored (`dayOverOf`).
 */
export function certificateEndOf(
  run: CourseRunDoc,
  groups: readonly CourseGroupDoc[],
  rule: Pick<IntakeRule, "presenting" | "symposium"> | null,
  now: Date,
): CertificateEnd {
  const end = runEndOf(run, groups, now);
  if (rule?.presenting !== true) return { run: end, endsAt: end.endsAt, over: end.over, dateNotSet: false };
  const first = rule.symposium?.first ?? null;
  const firstOver = first ? dayOverOf(first.dateKey) : null;
  if (firstOver === null) return { run: end, endsAt: null, over: false, dateNotSet: true };
  const second = rule.symposium?.second ?? null;
  const secondOver = second ? dayOverOf(second.dateKey) : null;
  // A second date on or before the first is no second date (the model reads it so too).
  const dayOver = secondOver !== null && secondOver.getTime() > firstOver.getTime() ? secondOver : firstOver;
  if (end.endsAt === null) return { run: end, endsAt: null, over: false, dateNotSet: false };
  const endsAt = dayOver.getTime() > end.endsAt.getTime() ? dayOver : end.endsAt;
  return { run: end, endsAt, over: endsAt.getTime() <= now.getTime(), dateNotSet: false };
}
