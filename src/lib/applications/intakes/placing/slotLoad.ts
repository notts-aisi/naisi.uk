import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isGroupCampus, type GroupCampus } from "@/lib/courses/campus";
import { CAMPUS_REFUSAL } from "@/lib/courses/campusWords";
import { isWeekday, startOf } from "@/lib/courses/groupTimes/rules";
import { REFUSAL } from "@/lib/courses/groupTimes/words";
import { GROUP_FIELD_LIMITS } from "@/lib/firestore/courseGroups";
import type { SessionUser } from "@/lib/firebase/session";
import type { FreePerson } from "../whenFree/counts";
import { readPlacingWeeks } from "../whenFree/read";
import { slotView, type SlotView } from "./slot";

/**
 * WHO COULD COME TO A NEW GROUP, READ ON THE SERVER for the dialog "Start a
 * group at {campus}" (`./slot.ts` works it out), each time its day, times or
 * campus change.
 *
 * WHO MAY: the placing reader's own gate (`readPlacingWeeks`), the board's: an
 * admin, or the intake's lead. A reviewer `not-yours`; everybody else, a
 * view-as session and a combined form's programme `none`. Only what the
 * reader reads is read, and nothing is written. What leaves is counts, names
 * and words: no week, no address.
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

export async function loadStartSlot(
  db: Firestore,
  actor: SessionUser | null,
  termId: string,
  intakeId: string,
  asked: { ok: true; value: SlotQuery } | { ok: false; error: string },
  now: Date = new Date(),
): Promise<SlotOutcome> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status !== "ok") return read;
  const { reading } = read;
  if (!reading.run) return { status: "none" };
  if (!asked.ok) return { status: "bad", error: asked.error };
  const query = asked.value;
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
    slot: slotView({
      notPlaced,
      groups: reading.groups.map((group) => ({ id: group.id, name: group.name, session: group.session })),
      facilitators: reading.facilitators,
      session: { weekday: query.weekday, startTimeLocal: query.start, durationMinutes: query.minutes },
      campus: query.campus,
      withUid: query.withUid,
    }),
  };
}
