import type { MainCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { clockWords } from "@/lib/courses/sessionChange/words";
import { lengthWords } from "@/lib/courses/sessionLength";
import { emailedLine } from "@/lib/words/emails";
import { testFirst } from "../decide/model";
import { ALL_CAMPUSES } from "../whenFree/words";
import { ELSEWHERE_SUBJECT } from "./elsewhereEmail";

/**
 * EVERY WORD OF AN INTAKE'S PLACING BOARD, in one place: the line over it,
 * the week of the people not placed, Not placed and its cards, each group's
 * column and its short card when it meets at another campus, the foot, the
 * bars that ask before somebody is placed where a warning holds, the person's
 * panel, holding back, and "Ask if they can get elsewhere".
 *
 * The words are the board's, with the course's own names, groups, campuses,
 * counts and days filled in; the bars for a group at its size, a campus at
 * weekends and two groups at once, a card's weekend lines, "{n} over" and the
 * panel's line for somebody who has not confirmed were approved beside it.
 * Nothing here is a person's week: each function is handed counts, names and
 * days, and says them.
 *
 * Pure, with no server import, so the server that works the board out and
 * the page that draws it say the same words.
 */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "A", "A and B", "A, B and C". */
export function listWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Index = `Date.getDay()`, 0 = Sunday. */
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "{Day}s": the day a group meets each week, or "" with no day. */
export function weeklyDayWords(weekday: number): string {
  const day = DAYS[weekday];
  return day ? `${day}s` : "";
}

/** "{from} to {to}": a group's weekly time, or "" with no time. */
export function weeklyTimeWords(startTimeLocal: string, minutes: number): string {
  const start = clockWords(startTimeLocal);
  if (!start) return "";
  if (!Number.isInteger(minutes) || minutes <= 0) return start;
  const [hour, minute] = startTimeLocal.split(":").map(Number);
  const end = (hour * 60 + minute + minutes) % (24 * 60);
  const endWords = clockWords(`${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`);
  return endWords ? `${start} to ${endWords}` : start;
}

// ---------------------------------------------------------------------------
// Over the board
// ---------------------------------------------------------------------------

/** "{n} of {m} placed". */
export function placedLine(placed: number, of: number): string {
  return `${placed} of ${of} placed`;
}

export const BOARD = "Board";
export const WEEK = "Week";
/** The accessible name of the Board and Week choice. */
export const SHOW_AS_LABEL = "Show as";

// ---------------------------------------------------------------------------
// The week of the people not placed
// ---------------------------------------------------------------------------

export const NOT_PLACED_FREE = "When people not placed are free";
export const MAIN_CAMPUS_IS_HERE = "Main campus is here";
export const MORE_WHO_CAN_ALSO_GET_HERE = "More who can also get here";

/**
 * The best time line with a campus chosen: the slot ("{days}, {from} to {to}") set
 * apart, then " has no group here yet. {n} can make all of it, and {m} more who
 * can get here." The last clause only when somebody who can also get there can
 * make it.
 */
export function bestHereParts(slot: string, main: number, also: number): { slot: string; rest: string } {
  return {
    slot,
    rest: ` has no group here yet. ${main} can make all of it${also > 0 ? `, and ${also} more who can get here` : ""}.`,
  };
}

/** The best time line with every campus: " has no group yet, and {n} of the {m} can make all of it." */
export function bestAllParts(slot: string, count: number, of: number): { slot: string; rest: string } {
  return { slot, rest: ` has no group yet, and ${count} of the ${of} can make all of it.` };
}

// ---------------------------------------------------------------------------
// Not placed
// ---------------------------------------------------------------------------

export const NOT_PLACED_HEADING = "Not placed";

/** The line under Not placed: with a campus chosen it says who is listed first. */
export function notPlacedLine(campus: MainCampus | null): string {
  const rest = "Fewest options first. Drag somebody to a group, or press their name.";
  return campus ? `People who can get to ${CAMPUS_LABEL[campus]}. ${rest}` : rest;
}

export const CAN_ALSO_GET_HERE = "Can also get here";
export const HELD_BACK = "Held back";
export const HELD_BACK_GET_NO_EMAIL = "Held back people get no email.";

/** "Can make {n} of {m} groups". */
export function canMakeGroupsWords(count: number, of: number): string {
  return `Can make ${count} of ${plural(of, "group", "groups")}`;
}

/**
 * Group names said together: "Group X", "Groups X and Y" when every one is
 * called "Group" and a short name, else "Spring A and Spring B".
 */
export function groupNamesWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  const shortNames = names.map((name) => /^Group\s+(\S+)$/.exec(name.trim())?.[1] ?? null);
  if (shortNames.every((name): name is string => name !== null)) return `Groups ${listWords(shortNames)}`;
  return listWords(names);
}

/** "{group}, at {campus}": groups a card's person can make that meet at another campus. */
export function atCampusWords(groups: string, campus: MainCampus): string {
  return `${groups}, at ${CAMPUS_LABEL[campus]}`;
}

/** "part of {group}": a group some, and not all, of which is in their time. */
export function partOfWords(group: string): string {
  return `part of ${group}`;
}

/** The parts of a card's line about the groups, joined with commas. */
export function groupsLineWords(parts: readonly string[]): string {
  return parts.join(", ");
}

/** A card's campus line: "{campus}". */
export function campusName(campus: MainCampus): string {
  return CAMPUS_LABEL[campus];
}

/** A card's weekend mark: "{campus}, not at weekends". */
export function notAtWeekendsWords(campus: MainCampus): string {
  return `${CAMPUS_LABEL[campus]}, not at weekends`;
}

/** After a card's main campus: "Also {campuses} on weekdays". */
export function alsoOnWeekdaysWords(campuses: readonly MainCampus[]): string {
  return `Also ${listWords(campuses.map((campus) => CAMPUS_LABEL[campus]))} on weekdays`;
}

export const HERE_ON_WEEKDAYS = "Here on weekdays";
export const HERE_AT_WEEKENDS = "Here at weekends";

/** The parts of a card's campus line, each a sentence: "{campus}. Here on weekdays". */
export function sentencesWords(parts: readonly string[]): string {
  return parts.join(". ");
}

/**
 * Above a campus's list, for the people not placed with no main campus on
 * file: "{n} people haven’t said a main campus. They are under All." ("1
 * person hasn’t …"), in three parts so "All" can be the switch's own way
 * there.
 */
export function noMainCampusParts(count: number): { before: string; all: string; after: string } {
  const who = count === 1 ? "1 person hasn’t" : `${count} people haven’t`;
  return { before: `${who} said a main campus. They are under `, all: ALL_CAMPUSES, after: "." };
}

/** "{names} can’t get here. They’re under {campus}." */
export function cantGetHereWords(names: readonly string[], campus: MainCampus): string {
  return `${listWords(names)} can’t get here. They’re under ${CAMPUS_LABEL[campus]}.`;
}

/** "{n} offers are waiting for a reply: {names}. They join this list when they say yes." */
export function offersWaitingWords(names: readonly string[]): string {
  const count = names.length;
  return `${count} ${count === 1 ? "offer is" : "offers are"} waiting for a reply: ${listWords(names)}. They join this list when they say yes.`;
}

// ---------------------------------------------------------------------------
// The groups
// ---------------------------------------------------------------------------

export const NO_ROOM_YET = "No room yet";
export const FACILITATOR = "Facilitator";
export const NO_FACILITATOR_YET = "No facilitator yet";
export const NOBODY_IN_IT_YET = "Nobody is in it yet.";

/** A weekend group's note: "At weekends, only people who ticked {campus} for weekends can make it." */
export function weekendGroupWords(campus: MainCampus): string {
  return `At weekends, only people who ticked ${CAMPUS_LABEL[campus]} for weekends can make it.`;
}

/** "{n} of {N}": the people who hold a place in the group (`groupCountOf`), against its size. */
export function countOfWords(count: number, size: number): string {
  return `${count} of ${size}`;
}

/** The drop place: "{n} places left", or "{n} over" once the group is over its size. */
export function placesLeftWords(count: number, size: number): string {
  if (count > size) return `${count - size} over`;
  return plural(size - count, "place left", "places left");
}

export const ALL_OF_IT = "All of it";
export const NONE_OF_IT = "None of it";

/**
 * How much of a group's session is in somebody's time, when it is some and
 * not all: "{x} of {y}", whole hours of a whole-hour session as a bare number
 * of hours ("{x} hours of {y}"), anything else in full.
 */
export function partWords(freeMinutes: number, sessionMinutes: number): string {
  const whole = freeMinutes % 60 === 0 && sessionMinutes % 60 === 0;
  return `${lengthWords(freeMinutes)} of ${whole ? String(sessionMinutes / 60) : lengthWords(sessionMinutes)}`;
}

/** A person in a column who can also get to the group's campus: "{their campus}, can also get here". */
export function canAlsoGetHereWords(main: MainCampus): string {
  return `${CAMPUS_LABEL[main]}, can also get here`;
}

/** A person in a column who said they cannot get to its campus on a weekday: "{their campus}, group at {its campus}" (after the warning mark). */
export function groupAtWords(main: MainCampus, campus: MainCampus): string {
  return `${CAMPUS_LABEL[main]}, group at ${CAMPUS_LABEL[campus]}`;
}

/** Shown, with a mark, on a card of somebody placed where they cannot get to, and in front of each warning. */
export const WARNING_MARK = "⚠";

/** A group the person is shown in while a bar asks: "Not placed yet". */
export const NOT_PLACED_YET = "Not placed yet";

export const AT_ANOTHER_CAMPUS = "At another campus";
export const SHOW_ALL_CAMPUSES = "Show all campuses";

/** On a short card: "{n} clash: {names}". */
export function clashesWords(names: readonly string[]): string {
  return `${names.length} ${names.length === 1 ? "clash" : "clashes"}: ${listWords(names)}`;
}

/** On a short card, after the warning mark: "{name} can’t get there". */
export function cantGetThereWords(name: string): string {
  return `${name} can’t get there`;
}

// ---------------------------------------------------------------------------
// The foot
// ---------------------------------------------------------------------------

/** "{n} not placed". */
export function notPlacedPill(count: number): string {
  return `${count} not placed`;
}

/** "1 clash". */
export function clashPill(count: number): string {
  return `${count} ${count === 1 ? "clash" : "clashes"}`;
}

/** "{group} has no room". */
export function noRoomPill(group: string): string {
  return `${group} has no room`;
}

/** "{group} is empty". */
export function emptyPill(group: string): string {
  return `${group} is empty`;
}

/**
 * A group nobody is in yet that places offered name, waiting for an answer: not empty, so it stops nothing. "Group D
 * has nobody in it yet: 3 offers wait for an answer".
 */
export function offeredOnlyPill(group: string, offers: number): string {
  return `${group} has nobody in it yet: ${offers === 1 ? "1 offer waits" : `${offers} offers wait`} for an answer`;
}

/** "1 can’t get to their group". */
export function cantGetToGroupPill(count: number): string {
  return `${count} can’t get to their group`;
}

/** "1 group with no facilitator". */
export function noFacilitatorPill(count: number): string {
  return `${count} ${count === 1 ? "group" : "groups"} with no facilitator`;
}

/** "{group} is over {N}". */
export function overPill(group: string, size: number): string {
  return `${group} is over ${size}`;
}

/**
 * The foot's sentence: "This counts every campus." and, when anything stops
 * groups being sent, "To send groups, place or hold back the {n}, give
 * {group} a room, and fill or remove {group}." with only the clauses that hold.
 */
export function footSentence(input: { notPlaced: number; noRoom: readonly string[]; empty: readonly string[] }): string {
  const first = "This counts every campus.";
  const joined = sendClausesWords(input);
  return joined === null ? first : `${first} To send groups, ${joined}.`;
}

/**
 * What stands between the board and sending its groups, in the foot's own
 * clauses: "place or hold back the {n}", "give {group} a room", "fill or
 * remove {group}", only those that hold; null when none does. The foot's
 * sentence and the press's refusal both say them, so they cannot differ.
 */
export function sendClausesWords(input: { notPlaced: number; noRoom: readonly string[]; empty: readonly string[] }): string | null {
  const clauses: string[] = [];
  if (input.notPlaced > 0) clauses.push(`place or hold back the ${input.notPlaced}`);
  if (input.noRoom.length > 0) clauses.push(`give ${listWords(input.noRoom)} a room`);
  if (input.empty.length > 0) clauses.push(`fill or remove ${listWords(input.empty)}`);
  if (clauses.length === 0) return null;
  // Two clauses are joined by "and"; three by commas, the last with ", and", as the board says it.
  return clauses.length === 3 ? `${clauses[0]}, ${clauses[1]}, and ${clauses[2]}` : clauses.join(" and ");
}

// ---------------------------------------------------------------------------
// The bars that ask before a placement
// ---------------------------------------------------------------------------

/** What every bar ends with. */
export const NOBODY_IS_EMAILED = emailedLine(0);

/** A bar's sentence in two: the part set in bold, and "Nobody is emailed." after it. */
export type BarWords = { lead: string; rest: string };

const bar = (lead: string): BarWords => ({ lead, rest: NOBODY_IS_EMAILED });

/** The whole of one bar's sentence. */
export function barSentence(words: BarWords): string {
  return `${words.lead} ${words.rest}`;
}

/** Placed in a weekday group at a campus they did not say they can get to. */
export function campusBar(name: string, main: MainCampus, group: string, campus: MainCampus): BarWords {
  return bar(`${name}’s main campus is ${CAMPUS_LABEL[main]}. ${group} is at ${CAMPUS_LABEL[campus]}.`);
}

/** Placed in a weekend group at a campus they did not tick for weekends. */
export function weekendBar(name: string, campus: MainCampus, group: string, weekday: number): BarWords {
  return bar(`${name} hasn’t said they can get to ${CAMPUS_LABEL[campus]} at weekends. ${group} meets on ${weeklyDayWords(weekday)}.`);
}

/**
 * Placed in a group already at its size: "{group} already has {n}, the group
 * size for this course."; over it, "{group} already has {n}, over its size of
 * {N}." (`size`, when given; without it the count is read as the size).
 */
export function sizeBar(group: string, count: number, size: number = count): BarWords {
  return bar(count > size ? `${group} already has ${count}, over its size of ${size}.` : `${group} already has ${count}, the group size for this course.`);
}

/** Placed so that their group here meets at the same time as their group on another course this term. */
export function twoGroupsBar(name: string, otherCourse: string): BarWords {
  return bar(`${name} also has a place on ${otherCourse}, and that group meets at the same time.`);
}

/**
 * The allocate route's question when it finds, at the press, a warning the
 * person pressing was not shown: the bars' bold parts, then "Nobody is
 * emailed." once, as the board's bar draws them.
 */
export function warningQuestion(bars: readonly BarWords[]): string {
  return `${bars.map((each) => each.lead).join(" ")} ${NOBODY_IS_EMAILED}`;
}

/** "Leave {first name} unplaced". */
export function leaveUnplacedWords(firstName: string): string {
  return `Leave ${firstName} unplaced`;
}

export const PLACE_ANYWAY = "Place anyway";

// ---------------------------------------------------------------------------
// Picking a person: the panel
// ---------------------------------------------------------------------------

export const WHEN_THEYRE_FREE = "When they’re free";
export const FILLED_IS_FREE = "Filled is free, the outlines are the groups.";

/** "Confirmed on {day}." */
export function confirmedOnWords(day: string): string {
  return `Confirmed on ${day}.`;
}

export const NOT_CONFIRMED = "Not confirmed since their place was offered.";

/** "Place in {group}". */
export function placeInWords(group: string): string {
  return `Place in ${group}`;
}

export const PLACE_HERE = "Place here";
export const MOVE_TO = "Move to";
export const HOLD_BACK = "Hold back for now";
export const STOP_HOLDING_BACK = "Stop holding back";
export const NOBODY_EMAILED_UNTIL_SENT = "Nobody is emailed until you send groups.";
export const CLOSE = "Close";

/** The panel's accessible name: "{name}, picked". */
export function panelLabel(name: string): string {
  return `${name}, picked`;
}

/** The holding back route's refusals, beside the Groups tab's own two (no programme, not the lead's). */
export const HOLD_REFUSAL = {
  body: "Say who to hold back, and whether to.",
  notHolding: "They don’t hold a place on this course now. Reload the board to see who does.",
  placed: "They’re in a group now. Reload the board to see where they are.",
  tooMany: (most: number) => `At most ${most} people can be held back at once.`,
} as const;

// ---------------------------------------------------------------------------
// Ask if they can get elsewhere
// ---------------------------------------------------------------------------

export const ASK_ELSEWHERE = "Ask if they can get elsewhere";

/** Under the button: "Emails {name} a link to the form". */
export function emailsLinkWords(name: string): string {
  return `Emails ${name} a link to the form`;
}

/** The route's refusals of its own, beside "Ask N people"'s. */
export const ELSEWHERE_REFUSAL = {
  body: "Say who to ask.",
  doesNotHold: "This email is only for somebody with no group possible at their campus. Reload the board to see where they stand.",
  /** The tree's own sentence for an email not tested yet, with this one's subject as its label. */
  testFirst: testFirst(`“${ELSEWHERE_SUBJECT}”`),
} as const;
