import { campusOf, type GroupCampus } from "../courses/campus";
import { isValidDateKey, type WeekPlanEntry } from "../courses/weekPlan";
import {
  normalizeCourseWeek,
  sanitizeWeekPlan,
  type CourseWeekDoc,
} from "./courses";

/**
 * `courseGroups/{id}` (top-level) — the small facilitated groups inside a
 * course run. Doc id = `slugId(runLabel + name)`; `runId`/`courseId` are
 * stored as queryable fields.
 *
 * Groups carry the weekly session slot and the meeting link, so READ access
 * is restricted (admin / draft / approve holders + the group's facilitators);
 * members get their own group's card via a server route. `facilitatorUids`
 * and `memberCount` are server-owned (routes only, pinned in rules) — the
 * member count is maintained by the allocation transaction so it can never
 * drift from the enrolment docs it summarises.
 *
 * ## Per-group autonomy (v2 decision 4 — COPY-ON-WRITE)
 *
 * A group reads its run's canonical weeks and calendar until its facilitator
 * first personalises them:
 *
 *  - CONTENT forks per week into `courseGroups/{groupId}/weeks/{wNN}`
 *    (`GroupWeekDoc` below) via the fork route. An unforked week keeps
 *    tracking the run canonical, so admin refinements propagate right up to
 *    the moment a facilitator makes the week their own. Nothing ever merges
 *    back.
 *  - CALENDAR overrides live on this doc as `paceStartDate`/`paceWeekPlan`,
 *    both `null` (= track the run) until the pace route sets them.
 *
 * Every consumer resolves group-first through `src/lib/courses/groupResolve.ts`
 * — NOTHING resolves group content ad hoc.
 *
 * `paceStartDate`, `paceWeekPlan` and the `sessionModes` map (the stored form
 * of every override's `mode` — see `GroupSessionMode`) are SERVER-OWNED like
 * `memberCount` (pinned in rules for the non-admin client lanes; the
 * pace/session routes are the writers). So is `sessionChanges`, the record of
 * what "Change a session" did and why (see `SessionChange`), whose one writer
 * is the change route. So, for everybody but an admin, is `sessionOverrides`
 * (each week set apart), which the routes that change one week write; the
 * room, the link and the campus are the routes' too. The slot's day, start
 * and length (until the run's groups go out) and its notes stay editable
 * client-direct.
 */

/*
 * V3 SEAM, AND WHAT IS DELIBERATELY NOT BUILT HERE.
 *
 * The contract specifies ONE field on this document that this PR does not
 * ship:
 *
 *   courseGroups.extraSession: GroupSession | null
 *     A second weekly slot for a group that meets twice. Readers would be
 *     `resolveSessions`, the register's columns and the session cards.
 *
 * It is not built because it has a BLOCKING PRECONDITION that is an owner
 * decision, not a coding one: the pre-course cadence (does a group ever meet
 * twice in a week, and if so is the second meeting a fixed extra slot or an
 * irregular date). Until that is answered the key shape below cannot be
 * chosen, and the key shape is a birth-pinned data decision.
 *
 * THE KEY SHAPE, stated exactly. `sessionOverrides` and `sessionModes` are
 * both `Record<weekId, ...>` (weekId = "w03"), with NO occurrence component.
 * So a group meeting twice in one week cannot move, virtualise or
 * room-notice one of its two sessions: both requests address the same key.
 * Adding `extraSession` (or the pre-committed fallback for an irregular
 * rhythm, an explicit `sessionDates` list) means re-keying both maps to
 * something like `w03#1` / `w03#2`, which changes what is stored, what
 * firestore.rules pins flat at the `sessionModes` comparison, and what
 * `normalizeCourseGroup` reads.
 *
 * The other half of the same decision is `courseAttendance.occurrence`; see
 * the matching note in `courseAttendance.ts`. They land together or not at
 * all, because a second session with no register is not a session. Start at
 * both.
 */

export type GroupSession = {
  /** 0 = Sunday .. 6 = Saturday (JS `Date.getDay()` convention). */
  weekday: number;
  /** Wall-clock start in Europe/London, "HH:MM" 24h (e.g. "18:00"). */
  startTimeLocal: string;
  durationMinutes: number;
  location: string;
  /** Video-call link; null when the group meets in person only. */
  meetingUrl: string | null;
  notes: string;
};

/**
 * How one (group, week) session happens (v2 decision 7). Binary and
 * facilitator-set — but through the session ROUTE, never client-direct (see
 * the module comment): "virtual" surfaces the meeting link and suppresses the
 * location, "in-person" the reverse. Absent = legacy behaviour (both shown).
 *
 * STORAGE vs RESOLVED SHAPE, deliberately different: on the WIRE the modes
 * live in a flat, server-owned top-level map `sessionModes: { w03: "virtual" }`
 * — pinnable in rules with ONE comparison, exactly like `memberCount`. (The
 * first cut stored `mode` inside each `sessionOverrides` value; pinning a
 * nested field across an arbitrary-keyed map forced a 60-key enumeration
 * that blew Firestore's 1000-expression evaluation budget and denied every
 * legitimate group write.) `normalizeCourseGroup` FOLDS the map into
 * `sessionOverrides[weekId].mode`, so every consumer still reads the one
 * resolved shape — and a `mode` smuggled INTO a stored override value by a
 * client write is dead data the normaliser never reads.
 */
export type GroupSessionMode = "in-person" | "virtual";

export const GROUP_SESSION_MODES: GroupSessionMode[] = ["in-person", "virtual"];

/**
 * One week's deviation from the recurring slot, AS RESOLVED: the partial
 * session fields a facilitator may edit client-direct, plus the server-owned
 * `mode` folded in from `sessionModes` (see `GroupSessionMode`).
 *
 * `campus` is the campus that week meets on when it is not the group's own
 * (a session moved to another building for one week, or a week pinned to the
 * campus it met on before the group's regular campus changed). Missing means
 * the group's campus, which is every override written before the field
 * existed. Read it through `campusForWeek`, never off the override.
 */
export type GroupSessionOverride = Partial<GroupSession> & {
  /** SERVER-OWNED — folded from `sessionModes` at normalise time. */
  mode?: GroupSessionMode;
  /** The week's own campus; missing means the group's (`campusForWeek`). */
  campus?: GroupCampus;
  /**
   * The week's `meetingUrl` is the link it had before a press from a later
   * week on changed the group's standing link, kept for it, not one set for
   * it on purpose (`src/lib/courses/meetingLink/plan.ts`). Missing, which is
   * every entry stored before the mark existed, means on purpose. Written
   * only by the meeting link route.
   */
  linkPinned?: true;
};

/**
 * What "Change a session" did to one week's session, as the group's
 * people are told it.
 *
 *  - `online`: the week's session is held online, same day and time. The
 *    effect itself is `sessionModes[weekId] = "virtual"`; this is the record of
 *    who did it and why.
 *  - `moved`: the week's session moved, that week only. The effect is the
 *    week's `sessionOverrides` entry (day, time, room).
 *  - `cancelled`: the week's session is off and the group keeps pace: its
 *    reading stays open and the next session covers both weeks. The record IS
 *    the effect, and only while the week's session still falls on `dateKey`
 *    (see `isCancelledOn`).
 *  - `pushed`: the session on `dateKey` was cancelled and this week, with
 *    every week after it, moved back one week. The effect is a break slot in
 *    the group's own plan (`paceWeekPlan`); this is the record of the
 *    cancelled evening.
 *
 * SERVER-OWNED, like `sessionModes`: written only by the change route, and
 * pinned in firestore.rules for every non-admin client lane, so the reason a
 * group reads and the cancellation it acts on come from the one place that
 * also tells them.
 */
export type SessionChangeKind = "online" | "moved" | "cancelled" | "pushed";

export const SESSION_CHANGE_KINDS: readonly SessionChangeKind[] = [
  "online",
  "moved",
  "cancelled",
  "pushed",
];

export type SessionChange = {
  kind: SessionChangeKind;
  /** What the group was told, as typed: one line, no link. */
  reason: string;
  /**
   * The session's civil date when it was changed, "YYYY-MM-DD": the evening
   * nobody meets for `cancelled` and `pushed`, the date it moved FROM for
   * `moved`, the evening held online for `online`.
   */
  dateKey: string;
  /** Who changed it. */
  byUid: string;
  at: Date | null;
  /**
   * On `online`, `moved` and `cancelled`: what the week's override held of
   * the fields a move sets (day, start, length, room, campus) before the
   * week's first change still on record (a later change carries it over), so
   * "Put it back as usual" puts back exactly that and a week pinned to when
   * it met returns to its pin. Empty when it held none. Absent on a record
   * written before the field existed: putting it back then behaves as it
   * always did. Code from before it ignores it.
   */
  was?: SessionChangeWas;
};

/** The override fields a move sets, as a `moved` record remembers them (`SessionChange.was`). */
export type SessionChangeWas = Pick<GroupSessionOverride, "weekday" | "startTimeLocal" | "durationMinutes" | "location" | "campus">;

/**
 * One facilitator's appointment to this group: who appointed them, when, and
 * whether the facilitator has agreed to it yet.
 *
 * Keyed by uid alongside `facilitatorUids` rather than replacing it, because
 * `facilitatorUids` is what every rule, query and route already reads and an
 * array is what Firestore can index on. This map is the RECORD of how each of
 * those uids got there: facilitator appointments have to be recorded, and
 * "the array contains them" answers neither who nor when.
 *
 * Routes-only and birth-pinned empty, exactly like `facilitatorUids` itself:
 * a group that could be born carrying appointments nobody issued would make
 * the record worth less than no record.
 */
export type FacilitatorAppointment = {
  at: Date | null;
  byUid: string;
  byName: string;
  /**
   * When the facilitator confirmed. Null = appointed but not yet agreed,
   * which is a real state during the weeks-3-to-4 training window and not an
   * error.
   */
  agreedAt: Date | null;
};

export type CourseGroupDoc = {
  /** Firestore doc id: `slugId(runLabel + name)`. */
  id: string;
  runId: string;
  courseId: string;
  name: string;
  /** Server-owned (routes only, pinned in rules). Max 5. */
  facilitatorUids: string[];
  /**
   * Appointment provenance for the uids above (see `FacilitatorAppointment`).
   * Server-owned, birth-pinned empty, capped at `maxFacilitatorAppointments`.
   */
  facilitatorAppointments: Record<string, FacilitatorAppointment>;
  /**
   * The stream this group teaches, or null when it is open to every stream.
   *
   * SERVER-OWNED, birth-pinned null, pinned on update, like
   * `courseRuns.streams`: the enrol route decides who may pick this group by
   * comparing their stream against this field, and `courseEnrolments.streamId`
   * is `allow write: if false`.
   */
  streamId: string | null;
  /**
   * Allocation cap; null = uncapped.
   *
   * REQUIRED, and at most `MAX_OPEN_MODE_CAPACITY`, for a group belonging to
   * an OPEN-mode run; see `groupCapacityError`. Still nullable in the type
   * because the admissions runs that predate open mode legitimately carry
   * null, and because this doc alone cannot tell which kind of run it is on.
   */
  capacity: number | null;
  /** Server-owned counter, maintained by the allocation transaction. */
  memberCount: number;
  /** The recurring weekly slot. */
  session: GroupSession;
  /**
   * Per-week deviations from the recurring slot, keyed by week doc id
   * ("w03"). A partial: only the fields that differ that week are stored
   * (e.g. just a `location` change, or a moved `startTimeLocal`). Capped at
   * 20 keys so a group doc can't grow unboundedly. Values may carry the
   * server-owned `mode` (see `GroupSessionOverride`).
   */
  sessionOverrides: Record<string, GroupSessionOverride>;
  /**
   * CALENDAR COPY-ON-WRITE (v2 decision 4). `null` = track the run's
   * `startDate`; a "YYYY-MM-DD" civil date when the facilitator has re-paced
   * this group. SERVER-OWNED — written only by the pace route, pinned in
   * rules for non-admin client lanes; stored as a REAL null when tracking so
   * the rules pin (`get(field, null)`) compares equal whether the field is
   * absent (legacy doc) or cleared.
   */
  paceStartDate: string | null;
  /**
   * `null` = track the run's `weekPlan`; a full plan when overridden. Same
   * ownership, storage and null semantics as `paceStartDate`. Interpreted
   * ONLY through `resolveCalendar()` in `src/lib/courses/groupResolve.ts`.
   */
  paceWeekPlan: WeekPlanEntry[] | null;
  /**
   * What "Change a session" did, by week doc id ("w04"). SERVER-OWNED (the
   * change route is the one writer; pinned in rules like `sessionModes`).
   * Bounded by `maxSessionOverrides`, taken in week order. See `SessionChange`.
   */
  sessionChanges: Record<string, SessionChange>;
  /**
   * The campus the group meets on (`src/lib/courses/campus.ts`): one of
   * Jubilee, University Park, Sutton Bonington and Online, or null while nobody has chosen,
   * which is every group made before campuses. Written by the run editor's
   * group card (client-direct, held by the rules to exactly these values)
   * and by the Groups tab's campus route. Not a room and never a link.
   */
  campus: GroupCampus | null;
  /**
   * When the group's regular day or time last changed through "From a week
   * onwards" (`POST /api/courses/groups/[groupId]/session/regular`). An answer
   * to "Can you make this time?" given before it is about the old time, so it
   * no longer counts as the person's answer and they are asked again
   * (`currentTimeAnswer`); the stored answer is kept. Missing, which is every
   * group whose time never changed that way, means every answer about the
   * group counts, as before the field existed. Server-written only.
   */
  timeQuestionSince?: Date | null;
  archived: boolean;
  /**
   * WHEN AND BY WHOM THE GROUP WAS LAST ARCHIVED, and when it was last
   * restored: written only by `PATCH /api/courses/groups/[groupId]/archive`
   * and pinned in firestore.rules exactly as `archived` is. A group archived
   * before the fields existed has neither `archivedAt` nor `archivedByUid`,
   * and its page says only that it is archived. Restoring keeps the two and
   * stamps `restoredAt`; archiving again writes both afresh.
   *
   * `restoredAt` is what keeps a restore from emailing anybody later: a
   * session that started before it passed while the group was archived, has
   * no register, and is chased, reminded and written about by no job
   * (`startedBeforeRestore` in src/lib/courses/groupArchive/restored.ts).
   */
  archivedAt?: Date | null;
  archivedByUid?: string | null;
  restoredAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

/**
 * THE ORDER A RUN'S GROUPS ARE LISTED IN, on every tab of a programme's page
 * and wherever its groups are listed for staff: the order the Groups tab's
 * People in groups draws its columns in. By the day of the week each group
 * meets, Monday first, then the time it starts, then its name. A list that
 * sorts its groups any other way puts them in two orders on one page.
 *
 * A sentence that names several groups ("Groups A and D") is not a list and
 * reads in name order (`groupsInWords`).
 */
export function compareGroupsByMeeting(
  a: { name: string; session: { weekday: number; startTimeLocal: string } },
  b: { name: string; session: { weekday: number; startTimeLocal: string } },
): number {
  // `weekday` is stored Sunday first (`Date.getDay()`).
  const day = ((a.session.weekday + 6) % 7) - ((b.session.weekday + 6) % 7);
  return day || a.session.startTimeLocal.localeCompare(b.session.startTimeLocal) || a.name.localeCompare(b.name);
}

/**
 * Field budgets for group editing. Keep in sync with firestore.rules — the
 * session fields are client-editable by facilitators/editors, so the rules
 * enforce these caps as the security boundary.
 */
export const GROUP_FIELD_LIMITS = {
  name: 80,
  location: 200,
  meetingUrl: 300,
  notes: 500,
  maxDurationMinutes: 480,
  maxFacilitators: 5,
  maxSessionOverrides: 20,
  /** One appointment record per facilitator slot; see `maxFacilitators`. */
  maxFacilitatorAppointments: 5,
  appointedByName: 120,
  /** The reason a group is given for a changed session: one line. */
  changeReason: 200,
} as const;

/**
 * The hard ceiling on an OPEN-mode group's capacity, and it is not a taste
 * decision: `attendance/route.ts` throws `RegisterFullError` on the MERGED
 * records map for the WHOLE POST once a register passes
 * `ATTENDANCE_LIMITS.maxRecords` keys. So an uncapped "everyone gets a place"
 * group does not merely leave its 41st member unmarked: it makes a bulk
 * "rest present" fail for everyone in the room, and zeroes the completion
 * signal the pre-course bar is computed from.
 *
 * Kept as its own named constant rather than an inline 40 so the two numbers
 * are visibly the same number.
 */
export const MAX_OPEN_MODE_CAPACITY = 40;

/**
 * Why this group's capacity is not acceptable for the given enrolment mode,
 * or null when it is. Human sentences: the group editor shows them verbatim.
 *
 * NOT part of `normalizeCourseGroup`, and it cannot be: the normaliser is
 * handed one group document and the constraint depends on the parent RUN's
 * `enrolMode`. Callers that know both (the group routes, the group editor,
 * the enrol transaction) call this; `groupContentOk()` in firestore.rules
 * expresses as much of it as a rule can reach.
 */
export function groupCapacityError(
  capacity: number | null,
  enrolMode: "admissions" | "open",
): string | null {
  if (capacity !== null) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      return "Capacity must be a whole number of places, or left unset.";
    }
    if (capacity > MAX_OPEN_MODE_CAPACITY) {
      return `A group can hold at most ${MAX_OPEN_MODE_CAPACITY} people, because that is the ceiling on one session's register.`;
    }
    return null;
  }
  if (enrolMode === "open") {
    return `Groups on an open-enrolment run need a capacity, at most ${MAX_OPEN_MODE_CAPACITY}. Without one the group can fill past the size a register can hold, and marking attendance then fails for everybody in it.`;
  }
  return null;
}

/**
 * The sentence a member reads when the session they picked has no seat left,
 * or null when it has one.
 *
 * PURE, and exported, for one reason: the open-enrol transaction's capacity
 * gate has to be testable without a Firestore emulator. The route calls this
 * against the count it read INSIDE the transaction, and
 * `tests/course-enrol.test.mjs` calls the same function while modelling two
 * concurrent enrols into a group holding one seat. If the gate lived inline
 * in the route, the concurrency test could only assert its own model of it.
 *
 * `memberCount` is the count of enrolments that are BOTH active AND grouped
 * (the allocate route's definition), so a withdrawn member's seat is already
 * back before this is asked.
 *
 * An uncapped group is never full: the open-enrol run REFUSES to exist with
 * one (see `groupCapacityError`), so `capacity === null` here means an
 * admissions group, where seats are decided by allocation rather than by
 * whoever clicks first.
 */
export function groupFullError(group: {
  name: string;
  capacity: number | null;
  memberCount: number;
}): string | null {
  if (group.capacity === null) return null;
  if (group.memberCount < group.capacity) return null;
  const name = group.name || "That session";
  return `${name} is full. Pick another session, or email the team and we'll let you know if a place opens up.`;
}

type Raw = Record<string, unknown>;

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

function asUidList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  for (const u of v) {
    if (typeof u === "string" && u) seen.add(u);
  }
  return Array.from(seen);
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

/** "HH:MM" 24h or empty string — never a garbled time. */
function asTimeLocal(v: unknown): string {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "";
}

function asWeekday(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 0;
  return Math.min(6, Math.max(0, Math.round(v)));
}

function asDurationMinutes(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return 0;
  return Math.min(GROUP_FIELD_LIMITS.maxDurationMinutes, Math.round(v));
}

function normalizeSession(v: unknown): GroupSession {
  const raw = (v ?? {}) as Raw;
  return {
    weekday: asWeekday(raw.weekday),
    startTimeLocal: asTimeLocal(raw.startTimeLocal),
    durationMinutes: asDurationMinutes(raw.durationMinutes),
    location: str(raw.location, GROUP_FIELD_LIMITS.location),
    meetingUrl:
      typeof raw.meetingUrl === "string" && raw.meetingUrl
        ? raw.meetingUrl.slice(0, GROUP_FIELD_LIMITS.meetingUrl)
        : null,
    notes: str(raw.notes, GROUP_FIELD_LIMITS.notes),
  };
}

/**
 * Overrides are partial by design — normalise keeps only the session fields
 * actually present (a week that just moves rooms stores only `location`).
 * A `mode` key inside a STORED override value is deliberately ignored: modes
 * are read exclusively from the server-owned `sessionModes` map (see
 * `GroupSessionMode`), so a client write cannot smuggle one in here.
 */
function normalizeSessionOverride(v: unknown): GroupSessionOverride {
  const raw = (v ?? {}) as Raw;
  const out: GroupSessionOverride = {};
  if (raw.weekday !== undefined) out.weekday = asWeekday(raw.weekday);
  if (raw.startTimeLocal !== undefined) {
    out.startTimeLocal = asTimeLocal(raw.startTimeLocal);
  }
  if (raw.durationMinutes !== undefined) {
    out.durationMinutes = asDurationMinutes(raw.durationMinutes);
  }
  if (raw.location !== undefined) {
    out.location = str(raw.location, GROUP_FIELD_LIMITS.location);
  }
  if (raw.meetingUrl !== undefined) {
    out.meetingUrl =
      typeof raw.meetingUrl === "string" && raw.meetingUrl
        ? raw.meetingUrl.slice(0, GROUP_FIELD_LIMITS.meetingUrl)
        : null;
  }
  if (raw.notes !== undefined) out.notes = str(raw.notes, GROUP_FIELD_LIMITS.notes);
  // A kept link's mark, only beside a link of the week's own.
  if (raw.linkPinned === true && raw.meetingUrl !== undefined) out.linkPinned = true;
  // Only one of the four campuses is a campus. Anything else (a garbled
  // value, a null) is left out, so the week reads the group's own.
  const campus = campusOf(raw.campus);
  if (campus) out.campus = campus;
  return out;
}

function normalizeSessionOverrides(
  v: unknown,
): Record<string, GroupSessionOverride> {
  if (!v || typeof v !== "object") return {};
  const out: Record<string, GroupSessionOverride> = {};
  let count = 0;
  for (const [weekId, value] of Object.entries(v as Record<string, unknown>)) {
    if (count >= GROUP_FIELD_LIMITS.maxSessionOverrides) break;
    if (!value || typeof value !== "object") continue;
    out[weekId] = normalizeSessionOverride(value);
    count += 1;
  }
  return out;
}

/** Week doc ids are "w01".."w60" — a mode under any other key is unreadable. */
const WEEK_ID_SHAPE = /^w[0-9][0-9]$/;

/**
 * The server-owned mode map, folded onto the overrides (see
 * `GroupSessionMode`). Only legal values under addressable week ids survive;
 * an entry for a week with no other override CREATES the override, because
 * "meets online, same room field untouched" is a normal state.
 */
function foldSessionModes(
  overrides: Record<string, GroupSessionOverride>,
  v: unknown,
): Record<string, GroupSessionOverride> {
  if (!v || typeof v !== "object") return overrides;
  for (const [weekId, mode] of Object.entries(v as Record<string, unknown>)) {
    if (!WEEK_ID_SHAPE.test(weekId)) continue;
    if (!GROUP_SESSION_MODES.includes(mode as GroupSessionMode)) continue;
    overrides[weekId] = { ...overrides[weekId], mode: mode as GroupSessionMode };
  }
  return overrides;
}

/**
 * The effective session for a given week: the recurring slot with that week's
 * override (if any) laid over it. Pure derivation — nothing stores the merged
 * result, so a corrected override is instantly right everywhere.
 */
export function sessionForWeek(group: CourseGroupDoc, weekId: string): GroupSession {
  const override = group.sessionOverrides[weekId];
  if (!override) return group.session;
  // `mode`, `campus` and a kept link's mark are deliberately not part of GroupSession: strip them
  // so the merged slot stays the shape every existing consumer expects; each
  // has its own reader below.
  const { mode: _mode, campus: _campus, linkPinned: _kept, ...sessionFields } = override;
  return { ...group.session, ...sessionFields };
}

/**
 * THE CAMPUS ONE WEEK'S SESSION MEETS ON: the week's own (a session moved to
 * another campus for that week, or a week pinned to the campus it met on),
 * else the group's. Every place that shows a week's campus beside its session
 * asks this, so a week moved to Jubilee never reads University Park. Same
 * `weekDocId(n)` addressing as `sessionForWeek`.
 */
export function campusForWeek(
  group: Pick<CourseGroupDoc, "campus" | "sessionOverrides">,
  weekId: string,
): GroupCampus | null {
  return group.sessionOverrides?.[weekId]?.campus ?? group.campus ?? null;
}

/**
 * The effective virtual/in-person mode for a (group, week), or `null` when
 * the facilitator has never set one (legacy behaviour: show whatever the
 * session carries). Same `weekDocId(n)` addressing doctrine as
 * `sessionForWeek` — never a plan entry's own `weekId`.
 */
export function sessionModeForWeek(
  group: CourseGroupDoc,
  weekId: string,
): GroupSessionMode | null {
  return group.sessionOverrides[weekId]?.mode ?? null;
}

/**
 * What "Change a session" last did to a (group, week)'s session, or null.
 * The same `weekDocId(n)` addressing as `sessionForWeek`. Defensive about a
 * group shape that predates the field.
 */
export function sessionChangeForWeek(
  group: Pick<CourseGroupDoc, "sessionChanges">,
  weekId: string,
): SessionChange | null {
  return group.sessionChanges?.[weekId] ?? null;
}

/**
 * IS THIS WEEK'S SESSION, ON THIS DATE, CANCELLED (and the group keeping
 * pace)? The one predicate every reader asks: the resolver that marks a
 * session cancelled, and through it the register chase, next week's email and
 * every session card.
 *
 * The date is part of the answer on purpose. A cancellation is of one
 * evening: "Cancel Tue 24 Nov’s session". If the week's session later falls
 * on another date (the run was re-dated, the group re-paced), that is not the
 * evening that was cancelled, and the session is held again on its new date
 * rather than silently staying off.
 */
export function isCancelledOn(
  group: Pick<CourseGroupDoc, "sessionChanges">,
  weekId: string,
  dateKey: string,
): boolean {
  if (!dateKey) return false;
  const change = sessionChangeForWeek(group, weekId);
  return change !== null && change.kind === "cancelled" && change.dateKey === dateKey;
}

/**
 * EVERY week's mode for this group, flat — `sessionModeForWeek` for a surface
 * that cannot name its week in advance.
 *
 * WHY A MAP AND NOT ONE RESOLVED MODE. A payload can only resolve one week,
 * and the week page is opened on ANY week: a card resolved for the CURRENT
 * week but dated to the VIEWED one said "Online this week" over week 3's
 * evening because week 5 had been flipped, and hid week 3's room to do it.
 * The map lets each surface answer for the week it is actually drawing —
 * `WeekView` the viewed week, the run home and the group page the current one.
 *
 * SAFE TO SEND TO A MEMBER, and that is why it may travel whole: a mode is a
 * display fact of the same tier as `sessionLabel` — no PII, no meeting link
 * (`meetingUrl` keeps its own gate), and it says nothing about any other group.
 *
 * BOUNDED by `GROUP_FIELD_LIMITS.maxSessionOverrides` and taken in week-id
 * order, so a group doc that somehow carries more modes than the cap (the fold
 * can create an override that `normalizeSessionOverrides` never counted)
 * truncates deterministically instead of shipping an unbounded map.
 */
export function sessionModesOf(
  group: CourseGroupDoc,
): Record<string, GroupSessionMode> {
  const out: Record<string, GroupSessionMode> = {};
  let count = 0;
  for (const weekId of Object.keys(group.sessionOverrides).sort()) {
    if (count >= GROUP_FIELD_LIMITS.maxSessionOverrides) break;
    const mode = group.sessionOverrides[weekId]?.mode;
    if (!mode) continue;
    out[weekId] = mode;
    count += 1;
  }
  return out;
}

/**
 * The change records, keeping only what a reader can trust: a week id key, a
 * known kind, a real civil date, a one-line reason within its cap. Bounded by
 * `maxSessionOverrides` and taken in week order, the `sessionModesOf`
 * doctrine, so a hand-edited document truncates the same way every time.
 */
function normalizeSessionChanges(v: unknown): Record<string, SessionChange> {
  if (!v || typeof v !== "object") return {};
  const out: Record<string, SessionChange> = {};
  let count = 0;
  for (const weekId of Object.keys(v as Record<string, unknown>).sort()) {
    if (count >= GROUP_FIELD_LIMITS.maxSessionOverrides) break;
    if (!WEEK_ID_SHAPE.test(weekId)) continue;
    const raw = (v as Record<string, unknown>)[weekId];
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Raw;
    if (!SESSION_CHANGE_KINDS.includes(entry.kind as SessionChangeKind)) continue;
    if (typeof entry.dateKey !== "string" || !isValidDateKey(entry.dateKey)) continue;
    out[weekId] = {
      kind: entry.kind as SessionChangeKind,
      reason: str(entry.reason, GROUP_FIELD_LIMITS.changeReason).replace(/\s+/g, " ").trim(),
      dateKey: entry.dateKey,
      byUid: typeof entry.byUid === "string" ? entry.byUid : "",
      at: tsToDate(entry.at),
      ...(entry.kind !== "pushed" && entry.was && typeof entry.was === "object" && !Array.isArray(entry.was)
        ? { was: changeWasOf(entry.was) }
        : {}),
    };
    count += 1;
  }
  return out;
}

/** A record's `was`, read as an override is read and kept to the fields a move sets. */
function changeWasOf(v: unknown): SessionChangeWas {
  const { weekday, startTimeLocal, durationMinutes, location, campus } = normalizeSessionOverride(v);
  const out: SessionChangeWas = {};
  if (weekday !== undefined) out.weekday = weekday;
  if (startTimeLocal !== undefined) out.startTimeLocal = startTimeLocal;
  if (durationMinutes !== undefined) out.durationMinutes = durationMinutes;
  if (location !== undefined) out.location = location;
  if (campus !== undefined) out.campus = campus;
  return out;
}

/**
 * Appointment records, capped and taken in uid order so a group doc carrying
 * more than the cap truncates deterministically rather than shipping an
 * unbounded map (the `sessionModesOf` doctrine).
 */
function normalizeFacilitatorAppointments(
  v: unknown,
): Record<string, FacilitatorAppointment> {
  if (!v || typeof v !== "object") return {};
  const out: Record<string, FacilitatorAppointment> = {};
  let count = 0;
  for (const uid of Object.keys(v as Record<string, unknown>).sort()) {
    if (count >= GROUP_FIELD_LIMITS.maxFacilitatorAppointments) break;
    const value = (v as Record<string, unknown>)[uid];
    if (!uid || !value || typeof value !== "object") continue;
    const raw = value as Raw;
    out[uid] = {
      at: tsToDate(raw.at),
      byUid: typeof raw.byUid === "string" ? raw.byUid : "",
      byName: str(raw.byName, GROUP_FIELD_LIMITS.appointedByName),
      agreedAt: tsToDate(raw.agreedAt),
    };
    count += 1;
  }
  return out;
}

export function normalizeCourseGroup(id: string, data: Raw): CourseGroupDoc {
  const capacityRaw = data.capacity;
  const capacity =
    typeof capacityRaw === "number" && Number.isFinite(capacityRaw) && capacityRaw > 0
      ? Math.floor(capacityRaw)
      : null;
  return {
    id,
    runId: (data.runId as string) ?? "",
    courseId: (data.courseId as string) ?? "",
    name: str(data.name, GROUP_FIELD_LIMITS.name),
    facilitatorUids: asUidList(data.facilitatorUids),
    facilitatorAppointments: normalizeFacilitatorAppointments(
      data.facilitatorAppointments,
    ),
    // Absent, empty and non-string all mean "open to every stream", the same
    // degrade-to-the-widest-safe-state rule the pace fields follow. A garbled
    // id would otherwise scope a group to a stream nobody is on, which reads
    // as an empty group rather than as an error.
    streamId:
      typeof data.streamId === "string" && data.streamId ? data.streamId : null,
    capacity,
    memberCount:
      typeof data.memberCount === "number" && Number.isFinite(data.memberCount)
        ? Math.max(0, Math.floor(data.memberCount))
        : 0,
    session: normalizeSession(data.session),
    sessionOverrides: foldSessionModes(
      normalizeSessionOverrides(data.sessionOverrides),
      data.sessionModes,
    ),
    // Absent, null and INVALID all normalise to null (= track the run): a
    // garbled pace date must degrade to the run canonical, never pace a group
    // to a garbage week. `isValidDateKey` (not a bare regex) does the check.
    paceStartDate:
      typeof data.paceStartDate === "string" && isValidDateKey(data.paceStartDate)
        ? data.paceStartDate
        : null,
    paceWeekPlan: Array.isArray(data.paceWeekPlan)
      ? sanitizeWeekPlan(data.paceWeekPlan)
      : null,
    sessionChanges: normalizeSessionChanges(data.sessionChanges),
    // Absent, null and anything that is not one of the three all read as
    // "not chosen yet" (`campusOf`).
    campus: campusOf(data.campus),
    // Missing means no answer is stale for a change of time (see the type).
    timeQuestionSince: tsToDate(data.timeQuestionSince),
    archived: data.archived === true,
    archivedAt: tsToDate(data.archivedAt),
    archivedByUid: typeof data.archivedByUid === "string" && data.archivedByUid ? data.archivedByUid : null,
    restoredAt: tsToDate(data.restoredAt),
    createdAt: tsToDate(data.createdAt),
    updatedAt: tsToDate(data.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// Forked group weeks (v2 decision 4 — copy-on-write content)
// ---------------------------------------------------------------------------

/**
 * `courseGroups/{groupId}/weeks/{wNN}` — ONE group's fork of one canonical
 * week. EXACT `CourseWeekDoc` shape (same doc id, same `material.id` /
 * `exercise.id` / `checklist.id` — the id-preserving platform invariant from
 * `courseTemplates.templateWeekFields`, which the fork route copies through),
 * plus the fork provenance stamp.
 *
 * Existence IS the signal: a member's week content = their group's forked
 * week if this doc exists, else the run canonical — resolved only through
 * `src/lib/courses/groupResolve.ts`. All writes are server-routed
 * (`allow write: if false` in rules); signed-in read matches run weeks.
 */
export type GroupWeekDoc = CourseWeekDoc & {
  /** When this group's copy split from canonical. */
  forkedAt: Date | null;
  forkedByUid: string;
  /**
   * The canonical week's `updatedAt` AT FORK TIME (null when the canonical
   * carried none) — the point-in-time record of what was copied, so "has
   * canonical moved on since we forked" stays answerable after the fact.
   */
  forkedFromRunWeekAt: Date | null;
};

export function normalizeGroupWeek(id: string, data: Raw): GroupWeekDoc {
  return {
    ...normalizeCourseWeek(id, data),
    forkedAt: tsToDate(data.forkedAt),
    forkedByUid: typeof data.forkedByUid === "string" ? data.forkedByUid : "",
    forkedFromRunWeekAt: tsToDate(data.forkedFromRunWeekAt),
  };
}
