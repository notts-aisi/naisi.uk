import type { GroupCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { lengthWords } from "@/lib/courses/sessionLength";
import { NOT_PLACED_FREE } from "./words";
import { numberWords } from "../whenFree/words";

/**
 * EVERY WORD OF STARTING A GROUP FROM THE PLACING BOARD, and of its Week view:
 * the ways in (a free hour, the best time's link, the panel's row, a slot on
 * the week), the dialog "Start a group at {campus}" with who could come and
 * the facilitator's line, what it says when the group was made and a later
 * step was not, and the Week view's title and line.
 *
 * The board's words, with the course's own names, campuses, days, times and
 * counts filled in; the online count, the facilitator's other lines and the
 * sentences after a part failed were approved beside them. Every name, day,
 * time and count is a slot.
 *
 * Pure, with no server import, so the server that works a slot out and the
 * dialog that draws it say the same words.
 */

// ---------------------------------------------------------------------------
// The ways in
// ---------------------------------------------------------------------------

/** Over the board's week, beside its title. */
export const PRESS_A_FREE_HOUR = "Press a free hour to start a group there.";

/** The best time's link: "Start a group on {Thursdays}". */
export function startOnWords(day: string): string {
  return `Start a group on ${day}`;
}

/** The person's panel, at the end of Move to. */
export const START_AT_ANOTHER_TIME = "Start a group at another time";

/** A free slot on the Week view, pointed at, with "{n} of {m} can make it" under it (`canMakeHint`, the times picture's own words). */
export const START_A_GROUP_HERE = "Start a group here";

/** What a free hour's button says to a screen reader after its count: "Start a group here: {Thursdays, 6pm to 8pm}." */
export function hourHintWords(slot: string): string {
  return `${START_A_GROUP_HERE}: ${slot}.`;
}

// ---------------------------------------------------------------------------
// The Week view
// ---------------------------------------------------------------------------

/**
 * "The {five} groups, and when the {6} not placed are free": with no group
 * drawn, the board's own title; with nobody not placed, the groups alone.
 */
export function weekTitle(groups: number, notPlaced: number): string {
  if (groups === 0) return NOT_PLACED_FREE;
  const theGroups = `The ${numberWords(groups)} ${groups === 1 ? "group" : "groups"}`;
  if (notPlaced === 0) return theGroups;
  return `${theGroups}, and when the ${notPlaced} not placed ${notPlaced === 1 ? "is" : "are"} free`;
}

export const NUMBER_IS_FREE = "The number is how many are free that hour.";

// ---------------------------------------------------------------------------
// The dialog
// ---------------------------------------------------------------------------

/** "Start a group at {University Park}"; online, "Start a group online"; no campus chosen yet, "Start a group". */
export function startTitle(campus: GroupCampus | null): string {
  if (campus === null) return "Start a group";
  if (campus === "online") return "Start a group online";
  return `Start a group at ${CAMPUS_LABEL[campus]}`;
}

export const FROM = "From";
export const TO = "To";
export const ROOM_LATER = "You can add it later";
export const NOT_NOW = "Not now";
export const START_THE_GROUP = "Start the group";
export const STARTING = "Starting…";

/**
 * Who could come, counted, the part set in bold apart:
 *  - at a campus: "{n} at {campus}, and {m} more who can get here on
 *    weekdays, can make all of it." ("at weekends" for a weekend slot), or
 *    with nobody more, "{n} at {campus} can make all of it." and at a weekend
 *    " Nobody else can get here at weekends." after it;
 *  - online, or no campus chosen yet: "{n} of the {m} not placed can make all
 *    of it."
 */
export function slotCountParts(input: { campus: GroupCampus | null; weekend: boolean; here: number; also: number; notPlaced: number }): { strong: string; rest: string } {
  const { campus, weekend, here, also, notPlaced } = input;
  if (campus === null || campus === "online") return { strong: "", rest: `${here} of the ${notPlaced} not placed can make all of it.` };
  const label = CAMPUS_LABEL[campus];
  if (also > 0) return { strong: `${here} at ${label}, and ${also} more who can get here ${weekend ? "at weekends" : "on weekdays"},`, rest: " can make all of it." };
  return { strong: `${here} at ${label}`, rest: weekend ? " can make all of it. Nobody else can get here at weekends." : " can make all of it." };
}

/** Under somebody who could come from another campus: "From {Jubilee}". */
export function fromCampusWords(campus: GroupCampus): string {
  return `From ${CAMPUS_LABEL[campus]}`;
}

/** "{name} is free then too, but can’t get here." */
export function cantGetHereLine(name: string): string {
  return `${name} is free then too, but can’t get here.`;
}

/** At a weekend: "{name} is free then too, but can get here only on weekdays." */
export function weekdaysOnlyLine(name: string): string {
  return `${name} is free then too, but can get here only on weekdays.`;
}

/** The box: "Put these {n} people in it now", or "Put {name} in it now" for one. */
export function putInWords(names: readonly string[]): string {
  return names.length === 1 ? `Put ${names[0]} in it now` : `Put these ${names.length} people in it now`;
}

/**
 * The line under the chosen facilitator, its parts each a sentence:
 * how much of the slot is in their time ("Free for all of it.", "Free for {1
 * hour} of it.", "Not free then.", "They haven’t said when they’re free."),
 * their main campus when they said one ("Main campus {campus}."), and the
 * groups they already run ("{first name} also runs {Group A}, on
 * {Mondays}.", each group with its day, two or more joined ", and").
 */
export type FacilitatorTime = { kind: "all" } | { kind: "part"; minutes: number } | { kind: "none" } | { kind: "unknown" };

export function facilitatorLine(input: {
  firstName: string;
  time: FacilitatorTime;
  mainCampus: GroupCampus | null;
  runs: readonly { name: string; day: string }[];
}): string {
  const parts: string[] = [];
  const { time } = input;
  parts.push(
    time.kind === "all"
      ? "Free for all of it."
      : time.kind === "part"
        ? `Free for ${lengthWords(time.minutes)} of it.`
        : time.kind === "none"
          ? "Not free then."
          : "They haven’t said when they’re free.",
  );
  if (input.mainCampus && input.mainCampus !== "online") parts.push(`Main campus ${CAMPUS_LABEL[input.mainCampus]}.`);
  if (input.runs.length > 0) {
    const groups = input.runs.map((group) => (group.day ? `${group.name}, on ${group.day}` : group.name)).join(", and ");
    parts.push(`${input.firstName} also runs ${groups}.`);
  }
  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// After a press that made the group, when a later step did not go
// ---------------------------------------------------------------------------

/** The facilitator chosen was not set: "{name} isn’t its facilitator yet." and the writer's own sentence after it. */
export function facilitatorNotSetWords(name: string, reason: string | null): string {
  return `${name} isn’t its facilitator yet.${reason ? ` ${reason}` : ""}`;
}

/** Some of the people ticked were put in: "{n} of the {m} are in it." */
export function someInWords(placed: number, asked: number): string {
  return `${placed} of the ${asked} are in it.`;
}

/** Nobody ticked could be put in, the route taking none of them. */
export const NOBODY_PUT_IN = "Nobody is in it yet. Place them from the board.";
