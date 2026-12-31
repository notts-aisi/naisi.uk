import type { MainCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { lengthWords } from "@/lib/courses/sessionLength";
import { NO_GROUP_FITS, ONLY_BEFORE_NOON } from "../whenFree/words";
import { NO_CAMPUS_FITS } from "./sendWords";
import { NOBODY_IS_EMAILED, listWords, placeInWords, placedLine, type BarWords } from "./words";

/**
 * EVERY WORD OF "SUGGEST GROUPS" ON AN INTAKE'S PLACING BOARD: the button in
 * the board's foot, the dialog that shows the suggestion campus by campus,
 * and what "Use these groups" says once it has placed people. Staff read
 * them all (an admin, or the intake's lead).
 *
 * The dialog's own words are the design's; the course's own names, groups,
 * campuses, counts and days are filled in. Nothing here is a person's week:
 * each function is handed counts, names and days, and says them. Pure.
 */

export const SUGGEST_GROUPS = "Suggest groups";
export const SUGGESTED_TITLE = "Suggested groups, campus by campus";
export const LOADING = "Loading…";

/** The line under the title, the count set apart: "{n} of {m} placed." then why people go to another campus. */
export function placedLede(placed: number, of: number): { strong: string; rest: string } {
  return { strong: `${placedLine(placed, of)}.`, rest: " Main campus first. People go to another campus they can get to only if they’d have no group." };
}

export const EVERYBODY_PLACED = "Everybody is placed. There is nothing to suggest.";

/** Nobody is left to place while somebody held back is not placed, or while nobody holds a place. */
export const NOBODY_LEFT_TO_PLACE = "Nobody is left to place. There is nothing to suggest.";

/** Each campus's table: its columns after the campus's name. */
export const COLUMNS = { people: "People", fits: "How well it fits", changes: "What changes" } as const;

/** A new group's line under its name: "New group, {Fridays, 1pm to 3pm}". */
export function newGroupWords(slot: string): string {
  return `New group, ${slot}`;
}

// ---------------------------------------------------------------------------
// How well it fits
// ---------------------------------------------------------------------------

export const NOBODY_IN_IT = "Nobody in it";

/**
 * How much of a group's time is in its people's, after the suggestion: "All
 * of it for {n}", then for each person it is not all of, "{1 hour} for
 * {name}" or "none for {name}", joined with commas.
 */
export function fitsWords(all: number, parts: readonly { name: string; minutes: number }[]): string {
  const said = [
    ...(all > 0 ? [`All of it for ${all}`] : []),
    ...parts.map((part) => (part.minutes > 0 ? `${lengthWords(part.minutes)} for ${part.name}` : `none for ${part.name}`)),
  ];
  if (said.length === 0) return NOBODY_IN_IT;
  const [first, ...rest] = said;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(", ");
}

// ---------------------------------------------------------------------------
// What changes
// ---------------------------------------------------------------------------

/** "Adds {names}". */
export function addsWords(names: readonly string[]): string {
  return `Adds ${listWords(names)}`;
}

/** A new group's people: "Starts with {names}". */
export function startsWithWords(names: readonly string[]): string {
  return `Starts with ${listWords(names)}`;
}

/** Under somebody brought from another campus: "From {campus}: can get here on weekdays", or "at weekends". */
export function fromCampusWords(campus: MainCampus, weekend: boolean): string {
  return `From ${CAMPUS_LABEL[campus]}: can get here ${weekend ? "at weekends" : "on weekdays"}`;
}

export const NOTHING = "Nothing.";

/** A group that stays empty: "Nothing. Only {names} could make it". */
export function onlyCouldMakeWords(names: readonly string[]): string {
  return `${NOTHING} Only ${listWords(names)} could make it`;
}

/** Somebody in a group already who said they cannot get to its campus: "{names}, already in it, can’t get here", after "Nothing." when nothing else changes. */
export function alreadyInWords(names: readonly string[], nothingElse: boolean): string {
  const said = `${listWords(names)}, already in it, can’t get here`;
  return nothingElse ? `${NOTHING} ${said}` : said;
}

// ---------------------------------------------------------------------------
// A campus with too few
// ---------------------------------------------------------------------------

/** "{campus}: {n} people, too few for a new group." */
export function tooFewWords(campus: MainCampus, count: number): string {
  return `${CAMPUS_LABEL[campus]}: ${count === 1 ? "1 person" : `${count} people`}, too few for a new group.`;
}

/** Where one of them went: "{name} can get to {campus} on weekdays, so they’re in {group} above." (or "at weekends"). */
export function wentElsewhereWords(name: string, campus: MainCampus, weekend: boolean, group: string): string {
  return `${name} can get to ${CAMPUS_LABEL[campus]} ${weekend ? "at weekends" : "on weekdays"}, so they’re in ${group} above.`;
}

/** Where one of them went, to a group that meets online: "{name} is in {group} above, which meets online." */
export function wentOnlineWords(name: string, group: string): string {
  return `${name} is in ${group} above, which meets online.`;
}

/** Where one of them went, anywhere else: "{name} is in {group} above." */
export function wentWords(name: string, group: string): string {
  return `${name} is in ${group} above.`;
}

/** "{name}: no group possible at their campus." set apart, then " They ticked nowhere else." */
export function noGroupPossibleParts(name: string): { strong: string; rest: string } {
  return { strong: `${name}: no group possible at their campus.`, rest: " They ticked nowhere else." };
}

// ---------------------------------------------------------------------------
// What else it couldn't do
// ---------------------------------------------------------------------------

export const COULDNT_HEADING = "What else it couldn’t do";

/**
 * Somebody the board would place, as its panel names the group for them: "{name}: Place in {group}." (the panel's
 * own button, `placeInWords`), then what that placement asks before anything is written, as the board draws it: the
 * bold part of each bar (`barsOfPlacing`), in its order. A group the suggestion leaves as it is (no campus set), an
 * empty one too few could start, or one that meets when their group on another course does.
 */
export function boardWouldPlaceWords(name: string, group: string, bars: readonly BarWords[]): string {
  return [`${name}: ${placeInWords(group)}.`, ...bars.map((each) => each.lead)].join(" ");
}

/** Every group they are free for is at a campus they said they cannot get to, in the board's own words: "Place {name}. Every group that fits …" */
export function noCampusFitsWords(name: string): string {
  return `Place ${name}. ${NO_CAMPUS_FITS}`;
}

/** Left, where the board says nothing of why: "Place {name}." */
export function placeOnlyWords(name: string): string {
  return `Place ${name}.`;
}

/**
 * Why somebody is not placed, said after "who is": from what Worth knowing says of their week, where it says
 * anything. "free at no time a group meets" only when that is so (`freeAtNoGroupTime`: groups with a time exist, and
 * not a minute of any of them is in their week, the new groups the suggestion makes among them). Null when none of these is the reason: the dialog then says the
 * board's own words for them (`noGroupFitsWords` only where Worth knowing says "No group fits").
 */
export function whoIsWords(input: { noWeek: boolean; summary: string | null; mainCampus: boolean; freeAtNoGroupTime: boolean }): string | null {
  if (input.noWeek) return "yet to say when they’re free";
  const summary = input.summary;
  if (summary === ONLY_BEFORE_NOON) return "only free before noon";
  if (summary?.startsWith("Only ")) return `only free on ${summary.slice("Only ".length)}`;
  if (summary?.startsWith("No ")) return `not free on ${summary.slice("No ".length)}`;
  if (!input.mainCampus) return "yet to say a main campus";
  if (input.freeAtNoGroupTime) return "free at no time a group meets";
  return null;
}

/** Somebody Worth knowing says no group fits, in its own words: "Place {name}. No group fits." */
export function noGroupFitsWords(name: string): string {
  return `Place ${name}. ${NO_GROUP_FITS}.`;
}

/** "Place {name}, who is {why}." */
export function placeWords(name: string, why: string): string {
  return `Place ${name}, who is ${why}.`;
}

/** "Find a room for {group}." */
export function findRoomWords(group: string): string {
  return `Find a room for ${group}.`;
}

export const ADD_A_ROOM = "Add a room";

/** A group of the run with no campus set, which a suggestion leaves as it is: "Choose a campus for {group}." */
export function chooseCampusWords(group: string): string {
  return `Choose a campus for ${group}.`;
}

export const CHOOSE_A_CAMPUS = "Choose a campus";

// ---------------------------------------------------------------------------
// The foot, and after
// ---------------------------------------------------------------------------

export const USING_EMAILS_NOBODY = "Using these emails nobody. You can still move anybody afterwards.";
export const KEEP_WHAT_I_HAVE = "Keep what I have";
export const USE_THESE_GROUPS = "Use these groups";

/** After "Use these groups": "{n} of {m} placed. Nobody is emailed." */
export function usedWords(placed: number, of: number): string {
  return `${placedLine(placed, of)}. ${NOBODY_IS_EMAILED}`;
}

/** The board changed between showing the suggestion and "Use these groups": nothing is placed, and it is shown again. */
export const SUGGESTION_CHANGED = "The board has changed since these were suggested. Here they are again, from the board as it is now.";

/** Placing people in the run's groups stopped part way: some may be in. */
export const PLACING_DIDNT_FINISH = "Placing didn’t finish. Check the board to see who is where.";

/** The route's refusal of a body that names no suggestion. */
export const SUGGEST_REFUSAL = { body: "Say which suggestion to use." } as const;
