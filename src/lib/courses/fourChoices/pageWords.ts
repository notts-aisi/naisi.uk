import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { namesWords } from "./words";

/**
 * THE WORDS OF A PARTICIPANT'S OWN PAGES FOR THE FOUR CHOICES, on an intake's
 * course: the sheet "Can’t make it" opens, the page of the week's other
 * sessions, the card after a swap and after an absence, missing a week and
 * Your sessions.
 *
 * Every slot is filled from what the server answered (`FourChoicesView`):
 * names, days, times, places and who is told are never worked out here. The
 * only thing done to an answer is to SAY it: an instant the card was handed
 * ("5pm", "Thu 4 Mar", read in London) and a list of names ("Juno and
 * Tove"). No count against what a certificate needs is said anywhere here.
 *
 * Pure, with no server import, so the pages, the cards in the browser and
 * the tests read the same sentences. No dash of either kind.
 */

const at = (iso: string | null): Date | null => {
  if (!iso) return null;
  const when = new Date(iso);
  return Number.isNaN(when.getTime()) ? null : when;
};

/** "5pm", from an instant the card was handed; "" with none. */
export function clockOf(iso: string | null): string {
  const when = at(iso);
  return when ? londonClockLabel(when) : "";
}

/** "5pm to 7pm", from a session's two instants; the start alone with no end; "" with no start. */
export function hoursOf(startsAt: string | null, endsAt: string | null): string {
  const start = clockOf(startsAt);
  const end = clockOf(endsAt);
  if (!start) return "";
  return end ? `${start} to ${end}` : start;
}

/** "Thu 4 Mar", London, of an instant; "" with none. */
export function dayOf(iso: string | null): string {
  const when = at(iso);
  return when ? londonDayLabel(when) : "";
}

/** "2027-03-04", London, of a moment: the day a page is drawn on, beside a session's own `dateKey` (the course's one reading, `londonDateKey`). */
export function londonKeyOf(now: Date): string {
  return londonDateKey(now);
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Thursday", from a London civil date ("2027-03-04"); "" for none. The one reading: the server's `weekdayOf` asks it too. */
export function weekdayOfKey(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  const day = new Date(`${dateKey}T12:00:00Z`);
  return Number.isNaN(day.getTime()) ? "" : WEEKDAYS[day.getUTCDay()];
}

/** The day after a London civil date ("2027-03-04" to "2027-03-05"). */
export function nextDayKey(dateKey: string): string {
  const day = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(day.getTime())) return "";
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// The card's button, and the sheet it opens
// ---------------------------------------------------------------------------

/** The sheet's title: "Can’t make tonight?" for a session this evening, else "Can’t make Thu 4 Mar?". */
export function cantMakeTitleWords(input: { tonight: boolean; day: string }): string {
  if (input.tonight) return "Can’t make tonight?";
  return input.day.trim() ? `Can’t make ${input.day.trim()}?` : "Can’t make it?";
}

/** Under the title: "Group K, 5pm to 7pm. Pick what suits you." */
export function sheetLeadWords(groupName: string, hours: string): string {
  const where = [groupName.trim(), hours.trim()].filter(Boolean).join(", ");
  return where ? `${where}. Pick what suits you.` : "Pick what suits you.";
}

export const GO_TO_ANOTHER_SESSION = "Go to another session this week";

/** Beside "Go to another session this week": "2 have room. It counts just as yours would." */
export function haveRoomWords(n: number): string {
  return `${n} ${n === 1 ? "has" : "have"} room. It counts just as yours would.`;
}

export const JOIN_ONLINE_CHOICE = "Join online";
export const COUNTS_AS_COMING = "Counts as coming, but not as in person.";
export const MISS_THIS_WEEK = "Miss this week";
export const MOVE_FOR_GOOD = "Move to another group for good";

// ---------------------------------------------------------------------------
// Another session this week
// ---------------------------------------------------------------------------

/** Under the page's title: "Every group is on week 4. It happens at once, both facilitators are told, and you’re back in Group K next week." */
export function swapIntroWords(weekNumber: number, groupName: string): string {
  return `Every group is on week ${weekNumber}. It happens at once, both facilitators are told, and you’re back in ${groupName.trim() || "your group"} next week.`;
}

/** A session's day over it: "Tomorrow · Wed 3 Mar" for tomorrow's, else its day. */
export function sessionDayWords(input: { dateKey: string; day: string }, todayKey: string): string {
  return input.dateKey && input.dateKey === nextDayKey(todayKey) ? `Tomorrow · ${input.day}` : input.day;
}

export const ROOM_LABEL = "Room";
export const GROUP_LABEL = "Group";

/** "Group L with Odo", or the group's name alone when it has no facilitator (then "Facilitator to be confirmed" under it). */
export function groupWithWords(groupName: string, facilitators: readonly string[]): string {
  const names = namesWords(facilitators);
  return names ? `${groupName} with ${names}` : groupName;
}

/** "Odo is covering". */
export function coveringWords(name: string): string {
  return `${name.trim()} is covering`;
}

export const GO_TO_THIS_ONE = "Go to this one";
export const GOING = "Going…";
export const ALREADY_OVER_HEADING = "Already over";

/** One session already over: "Wed 3 Mar, 4pm to 5pm · Group M". */
export function overLineWords(input: { day: string; hours: string; groupName: string }): string {
  const when = [input.day, input.hours].filter(Boolean).join(", ");
  return [when, input.groupName].filter(Boolean).join(" · ");
}

/** With no session to go to this week. */
export const NOTHING_TO_SWAP = "Nothing to swap to this week: every other session is full or over.";
/** Whether "Nothing to swap to this week: …" is why nothing is offered: there are other sessions, and every one is full or over. */
export function everySessionFullOrOver(sessions: ReadonlyArray<{ full: boolean; over: boolean }>): boolean {
  return sessions.length > 0 && sessions.every((each) => each.full || each.over);
}

// ---------------------------------------------------------------------------
// After a swap
// ---------------------------------------------------------------------------

export const SWAPPED_THIS_WEEK = "You’ve swapped for this week";

/** "Juno and Odo have been told.", "Odo has been told."; "" with nobody. */
export function haveBeenToldWords(names: readonly string[]): string {
  const said = names.map((name) => name.trim()).filter(Boolean);
  if (said.length === 0) return "";
  return `${namesWords(said)} ${said.length === 1 ? "has" : "have"} been told.`;
}

/**
 * When a press's emails did not all go: "Juno and Odo couldn’t be emailed
 * just now, but it shows on their register."; "" with nobody. True at once
 * of a swap (both groups' registers list it) and of a missed week (the
 * group's register has the line).
 */
export function couldntBeEmailedWords(names: readonly string[]): string {
  const said = names.map((name) => name.trim()).filter(Boolean);
  if (said.length === 0) return "";
  return `${namesWords(said)} couldn’t be emailed just now, but it shows on their register.`;
}

/**
 * Who a press told, said straight after it from the press's own answer: who
 * its emails were for, and whether every one went. With no answer of the
 * press to go by (the card read again later), nothing: nothing kept says
 * whether an email went.
 */
export function pressToldWords(pressed: { told: readonly string[]; emailed: boolean } | null): string {
  if (!pressed) return "";
  return pressed.emailed ? haveBeenToldWords(pressed.told) : couldntBeEmailedWords(pressed.told);
}

/** "This week you’re with Group L". */
export function withGroupThisWeekWords(groupName: string): string {
  return `This week you’re with ${groupName}`;
}

/** "With Odo", or "" with nobody. */
export function withNamesWords(names: readonly string[]): string {
  const said = namesWords(names);
  return said ? `With ${said}` : "";
}

export const CHANGED_YOUR_MIND = "Changed your mind?";

/**
 * "You can go back until 5pm today. Otherwise you’re back in Group K on Tue 2
 * Mar." The second sentence only when their own group's next session after
 * the week is known.
 */
export function goBackUntilWords(input: { until: string | null; now: Date; groupName: string; backOn: string }): string {
  const when = at(input.until);
  const first = when
    ? `You can go back until ${londonClockLabel(when)} ${londonKeyOf(when) === londonKeyOf(input.now) ? "today" : londonDayLabel(when)}.`
    : "";
  const second = input.backOn ? `Otherwise you’re back in ${input.groupName.trim() || "your group"} on ${input.backOn}.` : "";
  return [first, second].filter(Boolean).join(" ");
}

/** "Go back to tonight’s session", or "Go back to Thursday’s session". */
export function goBackWords(input: { tonight: boolean; weekday: string }): string {
  if (input.tonight) return "Go back to tonight’s session";
  return input.weekday ? `Go back to ${input.weekday}’s session` : "Go back to your session";
}

// ---------------------------------------------------------------------------
// Missing a week
// ---------------------------------------------------------------------------

/** "Week 4 · Group K, Thu 4 Mar, 5pm to 7pm". */
export function missSessionWords(input: { weekNumber: number; groupName: string; day: string; hours: string }): string {
  return `Week ${input.weekNumber} · ${[input.groupName, input.day, input.hours].filter(Boolean).join(", ")}`;
}

export const BEFORE_YOU_DECIDE = "Before you decide";
export const ANOTHER_SESSION_INSTEAD = "Could you make another session instead?";

/** Under it: the certificate's half only where the course has a rule for one. */
export function insteadWords(hasRule: boolean): string {
  return hasRule
    ? "It counts just the same and keeps the certificate in reach. It’s done at once, and both facilitators are told."
    : "It’s done at once, and both facilitators are told.";
}

/** "Or join Group K online". */
export function orJoinOnlineWords(groupName: string): string {
  return `Or join ${groupName.trim() || "your group"} online`;
}

export const IF_YOU_CANT_MAKE_ANY = "If you can’t make any of them";

/** The outlined button: "Tell Bryn I’ll miss week 3"; with nobody to name, "I’ll miss week 3". */
export function tellMissWords(names: readonly string[], weekNumber: number): string {
  const said = namesWords(names);
  return said ? `Tell ${said} I’ll miss week ${weekNumber}` : `I’ll miss week ${weekNumber}`;
}

/** Under it: "Nobody has to approve it. If your week changes, you can still go to another session until the last one starts on Friday." */
export function nobodyApprovesMissWords(lastWeekday: string): string {
  return lastWeekday
    ? `Nobody has to approve it. If your week changes, you can still go to another session until the last one starts on ${lastWeekday}.`
    : "Nobody has to approve it.";
}

// ---------------------------------------------------------------------------
// After an absence
// ---------------------------------------------------------------------------

/** The card's heading, the server's sentence with its full stop taken off: "You missed Thursday’s session". */
export function missedHeadingWords(words: string): string {
  return words.trim().replace(/\.$/, "");
}

/** "You can still come this week. Go to one of these and week 4 counts just the same." */
export function stillComeWords(weekNumber: number): string {
  return `You can still come this week. Go to one of these and week ${weekNumber} counts just the same.`;
}

export const IF_YOU_CANT_MAKE_EITHER = "If you can’t make either";
export const SEE_YOUR_SESSIONS = "See your sessions";
export const NEXT_WEEK = "Next week";

// ---------------------------------------------------------------------------
// Your sessions
// ---------------------------------------------------------------------------

export const YOUR_SESSIONS = "Your sessions";
export const WEEK_BY_WEEK = "Week by week";
export const CANT_MAKE_A_LATER_WEEK = "Can’t make a later week?";
/** Before they are in a group. */
export const SESSIONS_AFTER_GROUP = "Your sessions appear here once you’re in a group.";

/** How a week counted, or where it stands, as Your sessions says it. */
export type WeekState = "in-person" | "online" | "missed" | "not-held" | "waiting" | "tonight" | "today" | "tomorrow" | "to-come";

export const WEEK_STATE_WORDS: Record<WeekState, string> = {
  "in-person": "In person",
  online: "Online",
  missed: "Missed",
  "not-held": "Didn’t happen",
  // A session over whose register is not finished: nothing to say yet.
  waiting: "",
  tonight: "Tonight",
  today: "Today",
  tomorrow: "Tomorrow",
  "to-come": "To come",
};

/** One week of Your sessions, as the server hands the page (`yourSessionsFor`). */
export type YourWeek = {
  weekNumber: number;
  dateKey: string;
  /** "Thu 4 Mar". */
  day: string;
  groupName: string;
  room: string;
  startsAt: string | null;
  endsAt: string | null;
  state: WeekState;
  /** Still to come: "Can’t make it" can be asked about it. */
  ahead: boolean;
};

/** A week's line under its date: "Group K, Room B4" for a week that has been, "Group K, 5pm to 7pm" for one to come. */
export function weekLineWords(input: { groupName: string; room: string; hours: string; past: boolean }): string {
  return [input.groupName, input.past ? input.room : input.hours].filter(Boolean).join(", ");
}

/** Choosing a later week: "Week 4, Thu 11 Mar". */
export function weekChoiceWords(weekNumber: number, day: string): string {
  return day ? `Week ${weekNumber}, ${day}` : `Week ${weekNumber}`;
}
