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
 * null while they have not said. Beside it, two lists: the campuses they can
 * ALSO get to on weekdays (never the main one), and the campuses they can get
 * to at weekends (any of the three). Each list is either not said (null) or
 * said, and a said list may be empty. All three are kept with when they are
 * free, and only the person writes them (`src/lib/applications/availability/`).
 * Whether somebody can be placed in a group from all this is
 * `./campusPlacing.ts`.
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

// ---------------------------------------------------------------------------
// Where else a person can get to
// ---------------------------------------------------------------------------

/**
 * A list of campuses a person can get to, or null while they have NOT SAID.
 * A said list may be empty ("nowhere else", "nowhere at weekends"), and the
 * two never read as each other: a record saved before the question, or by
 * anything that does not ask it, has no list and reads null.
 */
export type CampusList = MainCampus[] | null;

/**
 * A stored list: null when it is not a list at all (not said), else the
 * campuses it names, each once, in the order the questions offer them. A
 * value that is not one of the three (Online included) is dropped.
 */
export function campusListOf(raw: unknown): CampusList {
  if (!Array.isArray(raw)) return null;
  return MAIN_CAMPUSES.filter((campus) => raw.includes(campus));
}

/**
 * The campuses a person can ALSO get to on weekdays: a list as `campusListOf`
 * reads it, less their main campus, which is never one of them.
 */
export function weekdayCampusesOf(raw: unknown, main: MainCampus | null): CampusList {
  const list = campusListOf(raw);
  return list === null ? null : list.filter((campus) => campus !== main);
}

/** What a person has said about campuses: their main one, where else on weekdays, where at weekends. */
export type CampusAnswer = {
  mainCampus: MainCampus | null;
  weekdayCampuses: CampusList;
  weekendCampuses: CampusList;
};

/** The three, each read through its own reader, from anything that carries them (a saved week, a sent copy). */
export function campusAnswerOf(raw: unknown): CampusAnswer {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const mainCampus = mainCampusOf(data.mainCampus);
  return {
    mainCampus,
    weekdayCampuses: weekdayCampusesOf(data.weekdayCampuses, mainCampus),
    weekendCampuses: campusListOf(data.weekendCampuses),
  };
}

/**
 * A person's answer as it is after they give a main campus and, when a save
 * carries them, the two lists. A list the save does not carry (null) stays as
 * it was said, or not said. The main campus always leaves the weekday list;
 * the weekend list stays exactly as the person said it.
 */
export function withCampusAnswer(
  current: CampusAnswer,
  next: { mainCampus: MainCampus; weekdayCampuses: CampusList; weekendCampuses: CampusList },
): CampusAnswer {
  const mainCampus = next.mainCampus;
  const weekday = next.weekdayCampuses ?? current.weekdayCampuses;
  return {
    mainCampus,
    weekdayCampuses: weekday === null ? null : weekday.filter((campus) => campus !== mainCampus),
    weekendCampuses: next.weekendCampuses ?? current.weekendCampuses,
  };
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
