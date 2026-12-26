import { CAMPUS_LABEL, CAMPUS_REFUSAL } from "./campusWords";

/**
 * WHERE A GROUP MEETS, AS A CAMPUS (`courseGroups.campus`), AND A PERSON'S
 * MAIN CAMPUS (`availability/{uid}.mainCampus`).
 *
 * A group's campus is one of four: Jubilee, University Park, Sutton
 * Bonington, or Online for a group that meets online. Null is "not chosen
 * yet", which is every group made before campuses existed, and every group
 * until somebody chooses. A room is where in a campus a group meets and is
 * released separately; the campus is what a group is told first.
 *
 * A person's main campus is one of the three real campuses, never Online, or
 * null while they have not said. It is kept with when they are free, and only
 * the person writes it (`src/lib/applications/availability/`).
 *
 * WHO SETS A GROUP'S: whoever edits a group in the run editor (the group card,
 * a client-direct write the rules hold to exactly these values), and the
 * programme's lead or an admin on the Groups tab, through
 * `PUT /api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/campus`.
 * Setting it emails nobody.
 *
 * WHERE IT IS SHOWN: wherever a member reads their group's time (the head of
 * their programme's page, their calendar), and where a room would be shown
 * and there is none yet, the campus stands in for it (`roomOrCampus`).
 *
 * Pure, so the browser, the server and the tests read one answer.
 */

export type GroupCampus = "jubilee" | "university-park" | "sutton-bonington" | "online";

/** The four, in the order a control offers them. `firestore.rules` holds the same list for a group's write. */
export const GROUP_CAMPUSES: readonly GroupCampus[] = ["jubilee", "university-park", "sutton-bonington", "online"];

export function isGroupCampus(value: unknown): value is GroupCampus {
  return typeof value === "string" && (GROUP_CAMPUSES as readonly string[]).includes(value);
}

/**
 * A stored campus, or null. Anything that is not one of the four reads as
 * "not chosen yet", the widest safe state: a garbled value never names a
 * campus nobody chose.
 */
export function campusOf(raw: unknown): GroupCampus | null {
  return isGroupCampus(raw) ? raw : null;
}

/**
 * The campus route's body, `{ campus }`: one of the four, or null to clear
 * it. Nothing else is a campus, and a body without the key says nothing, so
 * both are refused rather than read as "not chosen".
 */
export function parseCampusBody(
  raw: unknown,
): { ok: true; value: GroupCampus | null } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: CAMPUS_REFUSAL.body };
  const body = raw as Record<string, unknown>;
  if (!Object.hasOwn(body, "campus")) return { ok: false, error: CAMPUS_REFUSAL.notACampus };
  if (body.campus === null) return { ok: true, value: null };
  return isGroupCampus(body.campus) ? { ok: true, value: body.campus } : { ok: false, error: CAMPUS_REFUSAL.notACampus };
}

/** "Jubilee", or "" for no campus. */
export function campusLabel(campus: GroupCampus | null): string {
  return campus ? CAMPUS_LABEL[campus] : "";
}

/**
 * The room, or where a room would be and there is none yet, the campus:
 * "Portland A13", "Jubilee", "Online", or "" with neither.
 */
export function roomOrCampus(room: string, campus: GroupCampus | null): string {
  return room.trim() || campusLabel(campus);
}

// ---------------------------------------------------------------------------
// A person's main campus
// ---------------------------------------------------------------------------

/** A campus a person can call their main one: a group's campuses less Online. */
export type MainCampus = Exclude<GroupCampus, "online">;

/** The three, in the order the question offers them. */
export const MAIN_CAMPUSES: readonly MainCampus[] = ["jubilee", "university-park", "sutton-bonington"];

export function isMainCampus(value: unknown): value is MainCampus {
  return typeof value === "string" && (MAIN_CAMPUSES as readonly string[]).includes(value);
}

/**
 * A stored main campus, or null for "not said". A record saved before the
 * question existed has none, and anything that is not one of the three
 * (Online included) reads the same way.
 */
export function mainCampusOf(raw: unknown): MainCampus | null {
  return isMainCampus(raw) ? raw : null;
}

/**
 * WHETHER A PERSON'S MAIN CAMPUS MATCHES A GROUP'S CAMPUS:
 *
 *  - `matches`: both are said, and they are the same campus;
 *  - `does-not-match`: both are said, and they differ;
 *  - `nothing-to-say`: the person has not said, the group has no campus yet,
 *    or the group meets online. An online group is never a mismatch.
 *
 * Each side is read through its own reader first, so a value that is not a
 * campus says nothing rather than a mismatch.
 */
export type CampusMatch = "matches" | "does-not-match" | "nothing-to-say";

export function mainCampusMatch(main: unknown, group: unknown): CampusMatch {
  const person = mainCampusOf(main);
  const meets = campusOf(group);
  if (person === null || meets === null || meets === "online") return "nothing-to-say";
  return person === meets ? "matches" : "does-not-match";
}
