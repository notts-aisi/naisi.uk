import { normaliseAvailability, usualConfirmedSince, type AvailabilityRecord } from "@/lib/applications/availability/model";
import { FACILITATING_COLLECTION } from "../facilitatorAsks/model";

/**
 * A PERSON'S STANDING AS A FACILITATOR OF A COURSE RUN: one record for "a
 * facilitator of this course", whatever the way in (added by hand, a yes to an
 * invitation, a decision on an application to facilitate).
 *
 * ## Where it is kept
 *
 * In `courseFacilitating` (the facilitators' collection, closed to every
 * browser by `firestore.rules`, written and read only by routes), at
 * `{runId}__standing__{uid}`: one document a person a run. The id is
 * CONSTRUCT-ONLY (`standingId`): run ids already contain `__`, so it is never
 * parsed, and every part of it is also a field.
 *
 *   `{ kind: "standing", runId, termId, intakeId, uid,
 *      role: "facilitator" | "co-facilitator",
 *      how: "by-hand" | "invitation" | "application",
 *      byUid, at, availabilityAskedAt, availabilityAsks,
 *      endedAt, endedByUid }`
 *
 *  - `role` names both roles. The co-facilitator role is a participant in a
 *    group who also reads the facilitators' side; it is NOT what today's code
 *    means by "co-facilitators" (the other facilitators of the same group).
 *  - `how` and `byUid`, `at`: how they came to facilitate, who did it, when.
 *  - `availabilityAskedAt`, `availabilityAsks`: the last time they were emailed
 *    to give when they are free and their campuses, and how many times.
 *  - `endedAt`, `endedByUid`: null and "" while the standing holds.
 *
 * ## What it gives, and what it does not
 *
 * It does NOT put anybody on a group: a group's own list of facilitators
 * (`courseGroups.facilitatorUids`) stays the only thing that gives a register,
 * a group's people or anything a group's facilitator has. It does not write a
 * seat on the run. Being named on a group later goes through the two writers
 * that exist (`src/lib/courses/groupFacilitators.ts`).
 *
 * ## Availability needed
 *
 * Worked out, never stored (`availabilityNeeded`): somebody added BY HAND
 * cannot be given a group until they have said their main campus and
 * confirmed their usual week AFTER they were added. An invitation and an
 * application ask the week and the campuses when the person answers, so they
 * never read it.
 *
 * WHICH CONFIRMATION COUNTS is told apart by the stored `how` alone
 * (`confirmedForStanding`): by hand, one made after `at`; an invitation or an
 * application, any they hold, because both ask the week as part of answering,
 * so it is always made BEFORE the standing's `at`.
 *
 * A DAMAGED RECORD GRANTS NOTHING: a document whose `kind`, `role`, `how`,
 * `runId` or `uid` cannot be read is not a standing at all (`normaliseStanding`
 * answers null).
 *
 * Pure: no reads, no writes, nothing server-only, so a client component may
 * import the types. The one writer is `./standingStore.ts`.
 */

export { FACILITATING_COLLECTION };

/** The two roles a standing names. */
export type StandingRole = "facilitator" | "co-facilitator";
export const STANDING_ROLES: readonly StandingRole[] = ["facilitator", "co-facilitator"];

/** The co-facilitator role, by name: a participant who also reads the facilitators' side. */
export const coFacilitatorRole: StandingRole = "co-facilitator";

/** How somebody came to facilitate. */
export type StandingHow = "by-hand" | "invitation" | "application";
export const STANDING_HOWS: readonly StandingHow[] = ["by-hand", "invitation", "application"];

export const STANDING_KIND = "standing";

export type FacilitatorStanding = {
  kind: typeof STANDING_KIND;
  runId: string;
  /** The term and intake that name the run, or "" when the record has none. */
  termId: string;
  intakeId: string;
  uid: string;
  role: StandingRole;
  how: StandingHow;
  /** Who added them, or "" (an account since deleted). */
  byUid: string;
  at: Date | null;
  /** The last email asking when they are free, or null for none. */
  availabilityAskedAt: Date | null;
  /** How many such emails went. */
  availabilityAsks: number;
  /** When the standing ended, or null while it holds. */
  endedAt: Date | null;
  endedByUid: string;
};

/** The standing's document id. CONSTRUCT-ONLY, NEVER PARSE: run ids already contain `__`. */
export function standingId(runId: string, uid: string): string {
  return `${runId}__standing__${uid}`;
}

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const holder = value as { toDate?: () => Date } | null;
  if (holder && typeof holder.toDate === "function") {
    const date = holder.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  }
  if (typeof value === "string" && value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * A stored standing, read safely, or null when the document is not one: a
 * `kind` other than "standing", a `role` or `how` that is not one of the
 * named values, or no run or person. A field that is missing or of the wrong
 * type reads as its empty value.
 */
export function normaliseStanding(raw: unknown): FacilitatorStanding | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  if (data.kind !== STANDING_KIND) return null;
  const role = STANDING_ROLES.find((each) => each === data.role);
  const how = STANDING_HOWS.find((each) => each === data.how);
  const runId = text(data.runId);
  const uid = text(data.uid);
  if (!role || !how || !runId || !uid) return null;
  const asks = data.availabilityAsks;
  return {
    kind: STANDING_KIND,
    runId,
    termId: text(data.termId),
    intakeId: text(data.intakeId),
    uid,
    role,
    how,
    byUid: text(data.byUid),
    at: asDate(data.at),
    availabilityAskedAt: asDate(data.availabilityAskedAt),
    availabilityAsks: typeof asks === "number" && Number.isInteger(asks) && asks > 0 ? asks : 0,
    endedAt: asDate(data.endedAt),
    endedByUid: text(data.endedByUid),
  };
}

/** A stored standing about this run and this person, or null: a record whose own fields name another is none. */
export function standingFor(raw: unknown, runId: string, uid: string): FacilitatorStanding | null {
  const standing = normaliseStanding(raw);
  return standing && standing.runId === runId && standing.uid === uid ? standing : null;
}

/** Whether the standing still holds: it has not ended. */
export function standingHolds(standing: Pick<FacilitatorStanding, "endedAt"> | null): boolean {
  return standing !== null && standing.endedAt === null;
}

/**
 * AVAILABILITY NEEDED: true exactly when somebody added BY HAND has not, since
 * they were added, said their main campus and confirmed their usual week
 * (`usualConfirmedSince`, which also asks both campus lists and some time on
 * the week). `record` is their `availability/{uid}`, or null for none. A
 * confirmation made before they were added never counts; an invitation and an
 * application never need it. A by-hand standing with no `at` (a damaged
 * record: the writer always writes one) is needed whatever they hold, so a
 * damaged record never lets anybody be given a group.
 */
export function availabilityNeeded(
  standing: Pick<FacilitatorStanding, "how" | "at">,
  record: AvailabilityRecord | null,
): boolean {
  if (standing.how !== "by-hand") return false;
  if (standing.at === null) return true;
  if (record === null || record.mainCampus === null) return true;
  return usualConfirmedSince(record, standing.at) === null;
}

/** When they gave it, as an instant (ISO), or null: the confirmation that ends Availability needed. */
export function availabilityGivenAt(standing: Pick<FacilitatorStanding, "how" | "at">, record: AvailabilityRecord | null): string | null {
  if (standing.how !== "by-hand" || standing.at === null || record === null || record.mainCampus === null) return null;
  return usualConfirmedSince(record, standing.at);
}

/**
 * THE CONFIRMATION OF THEIR USUAL WEEK THAT COUNTS FOR A STANDING, as an
 * instant (ISO), or null: what their own page for when they are free says
 * they confirmed. Told apart by how they came to facilitate, as stored:
 *
 *  - by hand: only one made AFTER they were added (`at`), the owner's rule
 *    that somebody added by hand gives their week and main campus; none for a
 *    by-hand standing with no `at`, as `availabilityNeeded` reads it;
 *  - an invitation or an application: any they hold, made before the
 *    standing began or after, because both ask the week as part of
 *    answering, so the confirmation is always made before `at`.
 */
export function confirmedForStanding(standing: Pick<FacilitatorStanding, "how" | "at">, record: AvailabilityRecord | null): string | null {
  if (record === null) return null;
  if (standing.how !== "by-hand") return usualConfirmedSince(record, null);
  return standing.at === null ? null : usualConfirmedSince(record, standing.at);
}

/** A stored `availability/{uid}` as a record, or null when there is none. */
export function availabilityRecordOf(raw: unknown): AvailabilityRecord | null {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? normaliseAvailability(raw) : null;
}

/** The collection, by name, for a caller that builds the reference itself. */
export const STANDING_COLLECTION = FACILITATING_COLLECTION;
