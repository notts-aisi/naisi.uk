import { clockWords, dayWords, namesWords } from "@/lib/courses/sessionChange/words";

/**
 * THE WORDS OF AN INTAKE'S SESSIONS TAB, in one place: what the lead and
 * admins read on By session and By person. Pure, and it imports only the
 * session words' own module (which imports nothing), so the page on the
 * server and the person list in the browser say the same thing.
 *
 * Every number handed in here was worked out by the tab's loader from the
 * one rule (`src/lib/courses/dueAt/`); these functions only say it.
 */

export const SESSIONS_TITLE = "Every session";
export const SESSIONS_LEAD = "Open one to see its register or take it yourself, for this week or a past one.";
export const BY_SESSION = "By session";
export const BY_PERSON = "By person";
export const GROUP_HEAD = "Group";
export const NAME_HEAD = "Name";
export const SO_FAR_HEAD = "So far";
export const IN_PERSON_HEAD = "In person";
export const EVERYBODY = "Everybody";
export const EVERY_GROUP = "Every group";
export const FIND_A_PERSON = "Find a person";
export const WAITING_FOR_YOU = "Waiting for you";
export const NOBODY_HERE_YET = "Nobody here yet.";
/** A group's head when people are placed in it and none has been told their group yet: an intake's words on the Attendance grid. */
export const NOBODY_TOLD_YET = "Nobody in this group has been told their group yet, so the register is empty until they are.";
/**
 * A group's head when somebody placed in it is left off the register, not told their group yet: the Attendance grid's
 * words, with the press named as an intake names it (Send groups; the grid's Publish is a combined form's press).
 */
export const SOMEBODY_NOT_TOLD = "Somebody placed in this group isn’t on the register yet: Send groups hasn’t told them their group.";

/** What a group's head says of who is placed in it, or null for nothing. */
export function placedWords(placed: "nobody" | "none-told" | "some-not-told" | null): string | null {
  switch (placed) {
    case "nobody":
      return NOBODY_HERE_YET;
    case "none-told":
      return NOBODY_TOLD_YET;
    case "some-not-told":
      return SOMEBODY_NOT_TOLD;
    default:
      return null;
  }
}
export const PERSON_FOOT = "A person has one word a week, wherever they went. A word leads to that session’s register.";
/** Said under the person list when a search or a group leaves nobody to show. */
export const NOBODY_MATCHES = "Nobody matches that.";

/** The tab's name on an intake's bar. */
export const SESSIONS_TAB = "Sessions";

/** Index = `Date.getUTCDay()` of a civil date at noon, 0 = Sunday. */
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Tue", the weekday of a civil date in London. "" for anything that is not one. */
export function shortDayOf(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  const at = new Date(`${dateKey}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? "" : DAY_SHORT[at.getUTCDay()];
}

/**
 * "Tue, 6:30pm to 8pm", a group's weekly slot under its name. "Tue, 6:30pm" with no
 * length, and null while it has no day or time. The end is the start plus the
 * length on the wall clock: a label, never an instant.
 */
export function groupSlotWords(session: { weekday: number; startTimeLocal: string; durationMinutes: number }): string | null {
  const day = Number.isInteger(session.weekday) ? DAY_SHORT[session.weekday] : undefined;
  const start = clockWords(session.startTimeLocal);
  if (!day || !start) return null;
  const minutes = session.durationMinutes;
  if (!Number.isInteger(minutes) || minutes <= 0) return `${day}, ${start}`;
  const [hour, minute] = session.startTimeLocal.split(":").map(Number);
  const end = (hour * 60 + minute + minutes) % (24 * 60);
  const endWords = clockWords(`${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`);
  return endWords ? `${day}, ${start} to ${endWords}` : `${day}, ${start}`;
}

/** "Week 3", or "Week 3 · now" over the run's current week. */
export function weekHeadWords(weekNumber: number, now: boolean): string {
  return now ? `Week ${weekNumber} · now` : `Week ${weekNumber}`;
}

/** The head of weeks with no session drawn as one column: "Week 7" for one, "7 and 8" for two or more. */
export function noSessionHeadWords(weeks: readonly number[]): string {
  return weeks.length === 1 ? `Week ${weeks[0]}` : namesWords(weeks.map(String));
}

/** What a column of weeks with no session says in each group's cell. */
export function noSessionCellWords(weeks: readonly number[]): string {
  return weeks.length === 1 ? "Project week" : "Project weeks";
}

/**
 * The line under By session: how came is counted, then the weeks with no
 * session, said for none, for one and for several.
 */
export function sessionsFootWords(projectWeeks: readonly number[]): string {
  const came = "Came counts in person and online.";
  if (projectWeeks.length === 0) return came;
  if (projectWeeks.length === 1) return `${came} Week ${projectWeeks[0]} has no session.`;
  return `${came} Weeks ${namesWords(projectWeeks.map(String))} are project weeks, with no sessions to take a register for.`;
}

/**
 * WHAT ONE SESSION'S CELL ON BY SESSION SAYS, from the facts the loader
 * worked out:
 *
 *  - `finished`: its register is finished: how many of the people due came;
 *  - `not-finished`: it has ended and its register is not finished: how many
 *    lines are set, of the people due, and its day;
 *  - `soon`: it is tonight (or today, in the daytime), tomorrow, or later
 *    this week: its time and how many are due, and whether it is full;
 *  - `to-come`: a later week's;
 *  - `not-held`: its register says it did not happen, or it was called off;
 *  - `no-session`: the group holds no session that week.
 *
 * The one place a cell's words are made, so a new state of a session (cover
 * it needs, say) is added here and drawn wherever cells are.
 */
export type CellFacts =
  | { state: "finished"; came: number; of: number }
  | { state: "not-finished"; set: number; due: number; dateKey: string }
  | { state: "soon"; when: "tonight" | "today" | "tomorrow" | "day"; dateKey: string; startTimeLocal: string; due: number; full: boolean }
  | { state: "to-come" }
  | { state: "not-held" }
  | { state: "no-session" };

export type CellWords = { head: string; detail: string | null };

export function cellWords(facts: CellFacts): CellWords {
  switch (facts.state) {
    case "finished":
      return { head: "Finished", detail: `${facts.came} of ${facts.of} came` };
    case "not-finished": {
      const day = dayWords(facts.dateKey);
      return { head: "Not finished", detail: day ? `${facts.set} of ${facts.due} set · ${day}` : `${facts.set} of ${facts.due} set` };
    }
    case "soon": {
      const head =
        facts.when === "tonight" ? "Tonight" : facts.when === "today" ? "Today" : facts.when === "tomorrow" ? "Tomorrow" : dayWords(facts.dateKey) || "To come";
      const time = clockWords(facts.startTimeLocal);
      const due = `${facts.due} due${facts.full ? ", full" : ""}`;
      return { head, detail: time ? `${time} · ${due}` : due };
    }
    case "to-come":
      return { head: "To come", detail: null };
    case "not-held":
      return { head: "Not held", detail: null };
    case "no-session":
      return { head: "No session", detail: null };
  }
}

/**
 * WHAT ONE PERSON'S WEEK ON BY PERSON SAYS: one word a week, from their one
 * line that week (`weekLineOf`), wherever it was.
 *
 *  - `here`, `online`, `not-here`: the line on a finished register;
 *  - `not-coming`: they told us beforehand, on a register not finished;
 *  - `not-finished`: the session has ended and its register is not finished;
 *  - `visiting`: due at another group's session still to come this week;
 *  - `tonight`, `today`, `tomorrow`, `day`: their own session still to come this week;
 *  - `to-come`: a later week's;
 *  - `not-held`: the session did not happen;
 *  - `joined-later`: a week before they joined;
 *  - `no-session`: no session for them that week.
 */
export type PersonWeekFacts =
  | {
      state:
        | "here"
        | "online"
        | "not-here"
        | "not-coming"
        | "not-finished"
        | "tonight"
        | "today"
        | "tomorrow"
        | "to-come"
        | "not-held"
        | "joined-later"
        | "no-session";
    }
  | { state: "day"; dateKey: string }
  | { state: "visiting"; groupName: string; dateKey: string };

export function personWeekWords(facts: PersonWeekFacts): string {
  switch (facts.state) {
    case "here":
      return "Here";
    case "online":
      return "Online";
    case "not-here":
      return "Not here";
    case "not-coming":
      return "Not coming";
    case "not-finished":
      return "Not finished";
    case "tonight":
      return "Tonight";
    case "today":
      return "Today";
    case "tomorrow":
      return "Tomorrow";
    case "to-come":
      return "To come";
    case "not-held":
      return "Not held";
    case "joined-later":
      return "Joined later";
    case "no-session":
      return "No session";
    case "day":
      return shortDayOf(facts.dateKey) || "To come";
    case "visiting": {
      const day = shortDayOf(facts.dateKey);
      return day ? `At ${facts.groupName}, ${day}` : `At ${facts.groupName}`;
    }
  }
}

/** "4 of 5": of the weeks that count so far, how many they came to. */
export function soFarWords(came: number, of: number): string {
  return `${came} of ${of}`;
}

/** "Showing 20 of 31: swaps this week first, then by surname." */
export function showingWords(shown: number, total: number): string {
  return `Showing ${shown} of ${total}: swaps this week first, then by surname.`;
}

/** "Show all 31". */
export function showAllWords(total: number): string {
  return `Show all ${total}`;
}

/** "2 waiting for you", the way to the requests from By person. */
export function waitingWords(count: number): string {
  return `${count} waiting for you`;
}

/** A group's name as the person list's Group column draws it: "Q" for "Group Q", the name otherwise. */
export function groupShortWords(name: string): string {
  const after = /^group\s+(\S{1,3})$/i.exec(name.trim());
  return after ? after[1].toUpperCase() : name.trim();
}
