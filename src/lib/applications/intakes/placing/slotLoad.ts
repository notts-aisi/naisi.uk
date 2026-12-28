import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isGroupCampus, type GroupCampus } from "@/lib/courses/campus";
import { CAMPUS_REFUSAL } from "@/lib/courses/campusWords";
import { isWeekday, startOf } from "@/lib/courses/groupTimes/rules";
import { REFUSAL } from "@/lib/courses/groupTimes/words";
import { GROUP_FIELD_LIMITS } from "@/lib/firestore/courseGroups";
import type { SessionUser } from "@/lib/firebase/session";
import type { StartWanted } from "@/lib/courses/groupTimes/start";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "../collections";
import type { FreePerson } from "../whenFree/counts";
import { readPlacingWeeks, type PlacingReading } from "../whenFree/read";
import { heldBackOf } from "./heldBack";
import { readOtherPlaces } from "./load";
import { PLACING_WARNING_KINDS, newGroupWarningWords, newGroupWarningsOf, type PlacingWarningKind } from "./model";
import { heldAmongNotPlaced, slotView, type SlotView } from "./slot";
import { heldBackRefusalWords, placedRefusalWords } from "./startWords";
import { HOLD_REFUSAL, warningQuestion, type BarWords } from "./words";

/**
 * WHO COULD COME TO A NEW GROUP, READ ON THE SERVER for the dialog "Start a
 * group at {campus}" (`./slot.ts` works it out), each time its day, times or
 * campus change; and THE START'S OWN CHECKS, asked by the start route before
 * anything is made (`askBeforeStart`).
 *
 * WHO MAY: the placing reader's own gate (`readPlacingWeeks`), the board's: an
 * admin, or the intake's lead. A reviewer `not-yours`; everybody else, a
 * view-as session and a combined form's programme `none`. Behind it, and only
 * then: the intake's settings by id (who is held back), and the people's
 * seats on the term's other courses by id with the groups those seats name
 * (`readOtherPlaces`, the board's own read, for the two-groups warning).
 * Nothing is written. What leaves is counts, names and words, and for a
 * warning the facts its bar names: no week, no address.
 */

export type SlotQuery = {
  weekday: number;
  /** "HH:MM", a London wall clock. */
  start: string;
  minutes: number;
  /** One of the four, or null while none is chosen. */
  campus: GroupCampus | null;
  /** The person the dialog was opened for, from their panel, or null. */
  withUid: string | null;
};

export type SlotOutcome =
  | { status: "ok"; slot: SlotView }
  /** The question does not read as a slot: said only to somebody the gate let through. */
  | { status: "bad"; error: string }
  | { status: "none" }
  | { status: "not-yours" };

/** The address's question: `day`, `from` ("HH:MM", or a time as typed), `minutes`, `campus` ("" for none) and `with` ("" for nobody). */
export function parseSlotQuery(params: URLSearchParams): { ok: true; value: SlotQuery } | { ok: false; error: string } {
  const day = Number(params.get("day") ?? "");
  if (params.get("day") === "" || !isWeekday(day)) return { ok: false, error: REFUSAL.weekday };
  const start = startOf(params.get("from") ?? "");
  if (start === null) return { ok: false, error: REFUSAL.start };
  const minutes = Number(params.get("minutes") ?? "");
  if (!Number.isInteger(minutes) || minutes <= 0 || minutes > GROUP_FIELD_LIMITS.maxDurationMinutes) return { ok: false, error: REFUSAL.length };
  const rawCampus = params.get("campus") ?? "";
  if (rawCampus !== "" && !isGroupCampus(rawCampus)) return { ok: false, error: CAMPUS_REFUSAL.notACampus };
  const withUid = params.get("with") ?? "";
  return {
    ok: true,
    value: { weekday: day, start, minutes, campus: rawCampus === "" ? null : (rawCampus as GroupCampus), withUid: withUid && withUid.length <= 128 ? withUid : null },
  };
}

type StartRead =
  | {
      status: "ok";
      reading: PlacingReading & { run: NonNullable<PlacingReading["run"]> };
      /** The people holding a place who are in no group that still meets, as the board reads them. */
      notPlaced: FreePerson[];
      /** Held back as stored; whether a hold counts is `heldAmongNotPlaced`'s. */
      heldBack: Set<string>;
    }
  | { status: "none" }
  | { status: "not-yours" };

/** The placing reader behind its gate, then the intake's holds: everything a slot and a start ask, but the other places. */
async function readForStart(db: Firestore, actor: SessionUser | null, termId: string, intakeId: string, now: Date): Promise<StartRead> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status !== "ok") return read;
  const { reading } = read;
  const run = reading.run;
  if (!run) return { status: "none" };
  const settings = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(reading.termId, reading.intakeId)).get();
  // Not placed as the board reads it: in no group that still meets.
  const live = new Set(reading.groups.map((group) => group.id));
  const notPlaced: FreePerson[] = reading.people
    .filter((person) => !(person.status === "placed" && person.group && live.has(person.group.id)))
    .map((person) => ({
      uid: person.uid,
      name: person.name,
      status: "coming" as const,
      group: null,
      week: person.week,
      campuses: person.campuses,
      confirmedAt: person.confirmedAt,
    }));
  return {
    status: "ok",
    reading: { ...reading, run },
    notPlaced,
    heldBack: new Set(heldBackOf(settings.exists ? settings.data()?.heldBack : undefined).keys()),
  };
}

/** Their places on the term's other courses, read for these people alone (the board's own read). */
function otherPlacesOf(db: Firestore, reading: PlacingReading, uids: ReadonlySet<string>) {
  return readOtherPlaces(db, { termId: reading.termId, intakeId: reading.intakeId, people: reading.people.filter((person) => uids.has(person.uid)) });
}

export async function loadStartSlot(
  db: Firestore,
  actor: SessionUser | null,
  termId: string,
  intakeId: string,
  asked: { ok: true; value: SlotQuery } | { ok: false; error: string },
  now: Date = new Date(),
): Promise<SlotOutcome> {
  const read = await readForStart(db, actor, termId, intakeId, now);
  if (read.status !== "ok") return read;
  if (!asked.ok) return { status: "bad", error: asked.error };
  const query = asked.value;
  const { reading, notPlaced, heldBack } = read;
  const otherPlaces = await otherPlacesOf(db, reading, new Set(notPlaced.map((person) => person.uid)));
  return {
    status: "ok",
    slot: slotView({
      notPlaced,
      groups: reading.groups.map((group) => ({ id: group.id, name: group.name, session: group.session, facilitatorUids: group.facilitatorUids })),
      facilitators: reading.facilitators,
      session: { weekday: query.weekday, startTimeLocal: query.start, durationMinutes: query.minutes },
      campus: query.campus,
      withUid: query.withUid,
      heldBack,
      otherPlaces,
    }),
  };
}

// ---------------------------------------------------------------------------
// The start's own checks
// ---------------------------------------------------------------------------

/** What "Start the group" says it showed, by person: the warnings' kinds. */
export type StartSeen = ReadonlyMap<string, readonly PlacingWarningKind[]>;

/**
 * The start's `warningsSeen`: `[{ uid, kinds }]`, the kinds of warning the
 * dialog showed for each person it places (absent reads as none shown). Not
 * ok when it is anything else.
 */
export function parseStartSeen(raw: unknown, most: number): { ok: true; seen: StartSeen } | { ok: false } {
  const list = raw && typeof raw === "object" ? (raw as { warningsSeen?: unknown }).warningsSeen : undefined;
  const seen = new Map<string, PlacingWarningKind[]>();
  if (list === undefined) return { ok: true, seen };
  if (!Array.isArray(list) || list.length > most) return { ok: false };
  for (const entry of list) {
    if (!entry || typeof entry !== "object") return { ok: false };
    const { uid, kinds } = entry as { uid?: unknown; kinds?: unknown };
    if (typeof uid !== "string" || uid.length === 0 || uid.length > 128) return { ok: false };
    if (!Array.isArray(kinds) || kinds.length > PLACING_WARNING_KINDS.length * 2) return { ok: false };
    const known: PlacingWarningKind[] = [...(seen.get(uid) ?? [])];
    for (const kind of kinds) {
      const each = PLACING_WARNING_KINDS.find((one) => one === kind);
      if (!each) return { ok: false };
      if (!known.includes(each)) known.push(each);
    }
    seen.set(uid, known);
  }
  return { ok: true, seen };
}

/** One warning the start asks about: whom, which kind, and the bar's words. */
export type StartWarning = { uid: string; kind: PlacingWarningKind; words: BarWords };

/** The brand only a start cleared here carries: its key is never exported, so no other module can write one. */
declare const CLEARED: unique symbol;

/**
 * A START ASKED AND CLEARED: what `askBeforeStart` answers when it found
 * nothing to refuse and nothing to ask, and the one thing `startGroup` takes
 * to go ahead. Made only here, for one run and one exact start (its name, day,
 * time, length, places, campus, room, facilitator and people), and taken
 * once: `startGroup` hands it to `takeStartCleared`, which says no to anything
 * not made here, to one already taken, and to a start that differs from the
 * one asked about. So nobody starts a group without the questions asked,
 * whoever calls.
 */
export type StartCleared = { readonly kind: "clear"; readonly [CLEARED]: true };

/** Every start cleared and not yet taken, with what it was cleared for. Read only here. */
const cleared = new WeakMap<object, { runId: string; print: string }>();

/** One start, as a cleared start is matched against it. */
function startPrint(runId: string, wanted: StartWanted): string {
  const { name, slot, minutes, places, campus, room, facilitatorUid, place } = wanted;
  return JSON.stringify([runId, name, slot.weekday, slot.startTimeLocal, minutes, places, campus, room, facilitatorUid, [...new Set(place)].sort()]);
}

function clearStart(runId: string, wanted: StartWanted): StartCleared {
  const token = Object.freeze({ kind: "clear" as const }) as unknown as StartCleared;
  cleared.set(token, { runId, print: startPrint(runId, wanted) });
  return token;
}

/** Whether `token` is a start cleared here for exactly this run and start, not taken before. Taken by asking, whatever the answer. */
export function takeStartCleared(token: unknown, runId: string, wanted: StartWanted): boolean {
  if (!token || typeof token !== "object") return false;
  const known = cleared.get(token);
  if (!known) return false;
  cleared.delete(token);
  return known.runId === runId && known.print === startPrint(runId, wanted);
}

export type StartCheck =
  /** Refused with nothing made: the route answers this status and sentence. */
  | { kind: "refused"; status: 403 | 404 | 409; error: string }
  /** A warning applies that the dialog did not show: the question, nothing made. */
  | { kind: "ask"; question: string; warnings: StartWarning[] }
  /** Nothing to refuse or ask: hand it to `startGroup`. */
  | StartCleared;

/**
 * BEFORE A START MAKES ANYTHING, for the people it would put in (nothing to
 * ask when it puts in nobody), read behind the placing reader's gate:
 *
 *  1. Each must be somebody the placing reader returns (holding a place for
 *     placing: a place that has ended is not), else the hold route's own
 *     refusal "They don’t hold a place on this course now. Reload the board
 *     to see who does.";
 *  2. in no group that still meets, else "{name} is in a group now. Reload
 *     the board to see where they are." (the hold route's sentence, naming
 *     them, as they are on the board the caller reads);
 *  3. not held back (`heldAmongNotPlaced`, the board's rule), else "{name} is
 *     held back. Reload the board to see where they stand.": a hold is ended
 *     by placing somebody on the board, never by starting a group;
 *  4. every warning the board's rules find for a group not made yet
 *     (`newGroupWarningsOf`: a campus they said they cannot get to, two
 *     groups of theirs at once) is among the kinds the dialog showed for that
 *     person; else the question, worded as the board's bars, and nothing is
 *     made. A press that names them goes through: a warning never refuses.
 *
 * Clear, it answers a `StartCleared` for exactly this start, which
 * `startGroup` requires.
 */
export async function askBeforeStart(
  db: Firestore,
  actor: SessionUser,
  intake: { termId: string; intakeId: string },
  runId: string,
  wanted: StartWanted,
  seen: StartSeen,
  now: Date = new Date(),
): Promise<StartCheck> {
  if (wanted.place.length === 0) return clearStart(runId, wanted);
  const read = await readForStart(db, actor, intake.termId, intake.intakeId, now);
  if (read.status === "not-yours") return { kind: "refused", status: 403, error: REFUSAL.notYoursAdd };
  if (read.status === "none" || read.reading.run.id !== runId) return { kind: "refused", status: 404, error: REFUSAL.noProgramme };
  const { reading, notPlaced, heldBack } = read;

  const holding = new Map(reading.people.map((person) => [person.uid, person] as const));
  const free = new Map(notPlaced.map((person) => [person.uid, person] as const));
  if (wanted.place.some((uid) => !holding.has(uid))) return { kind: "refused", status: 409, error: HOLD_REFUSAL.notHolding };
  const placed = wanted.place.filter((uid) => !free.has(uid));
  if (placed.length > 0) return { kind: "refused", status: 409, error: placedRefusalWords(placed.map((uid) => holding.get(uid)?.name ?? "").filter(Boolean)) };
  const isHeld = heldAmongNotPlaced(heldBack, reading.groups);
  const held = wanted.place.filter((uid) => isHeld(uid));
  if (held.length > 0) {
    return { kind: "refused", status: 409, error: heldBackRefusalWords(held.map((uid) => free.get(uid)?.name ?? "").filter(Boolean)) };
  }

  const session = { weekday: wanted.slot.weekday, startTimeLocal: wanted.slot.startTimeLocal, durationMinutes: wanted.minutes };
  const otherPlaces = await otherPlacesOf(db, reading, new Set(wanted.place));
  const unseen: StartWarning[] = [];
  for (const uid of wanted.place) {
    const person = free.get(uid);
    if (!person) continue;
    const shown = seen.get(uid) ?? [];
    for (const warning of newGroupWarningsOf(person, otherPlaces.get(uid) ?? [], { session, campus: wanted.campus })) {
      if (shown.includes(warning.kind)) continue;
      const worded = newGroupWarningWords(person.name, warning, { name: wanted.name, weekday: session.weekday, campus: wanted.campus });
      if (worded) unseen.push({ uid, kind: worded.kind, words: worded.words });
    }
  }
  if (unseen.length > 0) return { kind: "ask", question: warningQuestion(unseen.map((each) => each.words)), warnings: unseen };
  return clearStart(runId, wanted);
}
