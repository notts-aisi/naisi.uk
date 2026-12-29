import { minuteLabel } from "@/lib/admissions/availability";
import type { MainCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { clockWords } from "@/lib/courses/sessionChange/words";
import { FREE_ASKS_IN_ALL } from "@/lib/firestore/courseFreeAsks";
import { peopleWords } from "@/lib/words/emails";

/**
 * EVERY WORD OF "WHEN PEOPLE ARE FREE" ON AN INTAKE'S GROUPS TAB, and of the
 * refusals of "Ask N people", in one place.
 *
 * The view's words are its design's, with the course's own names, numbers,
 * campuses, days and length filled in; the session-length words, the extra
 * lines of "Worth knowing", the weekend line and the two refusals were
 * approved beside it. Nothing here is a person's week: each function is
 * handed counts, names and days, and says them.
 *
 * Pure, with no server import, so the server that works the view out and the
 * page that draws it say the same words.
 */

/** The view's name in the Groups tab's row of views. */
export const WHEN_PEOPLE_ARE_FREE = "When people are free";
/** The first view's name, for an intake. */
export const PLACING = "Placing";

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "five", or the figure from 11 up. */
export function numberWords(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n] : String(n);
}

/** "When the 24 people coming are free" (one: "When the 1 person coming is free"). */
export function freeTitle(people: number): string {
  return people === 1 ? "When the 1 person coming is free" : `When the ${people} people coming are free`;
}

export const HOW_MANY_EACH_HOUR = "How many can make each hour.";

/** "The outlines are the five groups.", or nothing with no group outlined. */
export function outlinesLine(groups: number): string {
  if (groups <= 0) return "";
  return groups === 1 ? "The outline is the one group." : `The outlines are the ${numberWords(groups)} groups.`;
}

export const CHOOSE_A_CAMPUS = "Choose a campus to count only the people who can get there.";

/** The campus switch's first option. */
export const ALL_CAMPUSES = "All";

/** The switch's accessible name. */
export const CAMPUS_SWITCH_LABEL = "Campus";

/** "Tuesdays, 2pm to 4pm": a weekly slot of the best time line. */
export function weeklySlotWords(weekday: number, start: number, minutes: number): string {
  const day = DAY_NAMES[weekday] ?? "";
  return `${day}s, ${clockWords(minuteLabel(start))} to ${clockWords(minuteLabel((start + minutes) % (24 * 60)))}`;
}

/** The best time line in parts, the slot set apart: "The best time without a group is ", "Tuesdays, 2pm to 4pm", ": 9 of the 24 can make all of it." */
export function bestTimeParts(slot: string, count: number, of: number, notOneCampus: boolean): { before: string; slot: string; after: string } {
  return {
    before: "The best time without a group is ",
    slot,
    after: `: ${count} of the ${of} can make all of it${notOneCampus ? ", but not all of them can get to the same campus" : ""}.`,
  };
}

export const WHO_HAS_CONFIRMED = "Who has confirmed, and where they can get to";

/** "21 of 24 have. 3 haven’t yet said which campuses they can get to, or that their week is still right." */
export function confirmedLine(confirmed: number, of: number): string {
  const notYet = of - confirmed;
  const first = `${confirmed} of ${of} ${confirmed === 1 ? "has" : "have"}.`;
  if (notYet <= 0) return first;
  return `${first} ${notYet} ${notYet === 1 ? "hasn’t" : "haven’t"} yet said which campuses they can get to, or that their week is still right.`;
}

export const EMAILS_THEM_A_LINK = "Emails them a link to the form";

/** "Ask 3 people", "Ask 1 person". */
export function askLabel(count: number): string {
  return `Ask ${peopleWords(count)}`;
}

/** The confirm dialog's title: "Ask 3 people to check their week and campuses?" */
export function askTitle(count: number): string {
  return `Ask ${peopleWords(count)} to check their week and campuses?`;
}

/** The dialog's line for the people "Not yet" whom the press does not email. Existing words. */
export const NOT_EMAILED = "Not emailed";

/**
 * Why the people "Not yet" whom a press does not email are left out, each
 * counted once, under the first reason that holds in this order: Publish has
 * told them their group; asked today already; asked as many times as there
 * may be; no address the site can email (none on their account, or it is on
 * the do-not-email list); an offer they have not answered yet.
 */
export type LeftOutCounts = { told: number; today: number; inAll: number; noAddress: number; unanswered: number };

export const NOBODY_LEFT_OUT: LeftOutCounts = { told: 0, today: 0, inAll: 0, noAddress: 0, unanswered: 0 };

/** One line for each reason that has anybody, in the order above, the count first. */
export function leftOutLines(left: LeftOutCounts): string[] {
  const lines: string[] = [];
  if (left.told > 0) lines.push(`${left.told} already told their group.`);
  if (left.today > 0) lines.push(`${left.today} asked already today.`);
  if (left.inAll > 0) lines.push(`${left.inAll} asked ${numberWords(FREE_ASKS_IN_ALL)} times already, the most for one course.`);
  if (left.noAddress > 0) lines.push(`${left.noAddress} with no address we can email.`);
  if (left.unanswered > 0) lines.push(`${left.unanswered} who haven’t answered their offer yet.`);
  return lines;
}

/** Where the button would be, when people are "Not yet" and none of them can be asked now; the reasons follow it. */
export const NOBODY_CAN_BE_ASKED = "Nobody can be asked just now.";

/**
 * By "Send a test to me" before the first test: the sentence the intake's
 * other emails say where a test to yourself comes before a send
 * (`testFirst`, with the email's subject as its label), then how many a press
 * would ask: "Then you can ask 3 people."
 */
export function askAfterTestWords(testFirstSentence: string, count: number): string {
  return `${testFirstSentence} Then you can ask ${peopleWords(count)}.`;
}

/**
 * After a press, from what the route answered: "Emailed 3 people.", and when
 * any send did not go (failed, held by this copy of the site, or found on the
 * do-not-email list on the way), "1 couldn’t be sent just now. Try again in a
 * few minutes." after it. Only what went is said to be sent.
 */
export function askedWords(tally: { sent: number; failed: number; held: number; suppressed: number }): string {
  const notGone = tally.failed + tally.held + tally.suppressed;
  const first = `Emailed ${peopleWords(tally.sent)}.`;
  return notGone > 0 ? `${first} ${notGone} couldn’t be sent just now. Try again in a few minutes.` : first;
}

/** "Ask N people" with no day groups go out set. */
export const ASK_NEEDS_A_DAY =
  "Set when groups go out, in Settings under Dates, before you ask people: the email tells them when they’ll be placed.";

/** "Ask N people" once the day groups go out has passed. */
export function askDayPassed(day: string): string {
  return `Groups were due to go out on ${day}, so this email can’t promise a day.`;
}

/**
 * The ask route's other refusals: each the site's existing words for the same
 * refusal on another button that emails the people holding a place.
 */
export const ASK_REFUSAL = {
  emails: "Say how many people the button said it would email.",
  notHere: "There is no programme here.",
  notYours: "Only the programme’s lead and admins can open Groups",
  countMoved: "The number of people this reminder emails has changed. Reload the page to see who it reaches now.",
  justAsked: "They’ve just been reminded. Reload the page to see who is left.",
  notSent: "The reminder couldn’t be sent just now. Try again in a few minutes.",
  noAddress: "This copy of the site doesn’t know its own address, so the email can’t link to the page.",
  noOwnAddress: "Your account has no email address to send a test to.",
  tooMany: "Too many attempts. Please wait a few minutes and try again.",
  notTestSent: "Could not send the test. Try again.",
} as const;

/** The course names no run: RunBlank's own sentence, as a lead reads it. */
export function noRunWords(course: string): string {
  return `${course} doesn’t name a course run yet. An admin names it on the Settings tab, under Course run.`;
}

export const SEND_A_TEST = "Send a test to me";
export const SENDING_THE_TEST = "Sending the test…";
export const SENDING = "Sending…";

/** "Test sent to <address>. Nobody else was emailed." */
export function testSentWords(sentTo: string): string {
  return `Test sent to ${sentTo}. Nobody else was emailed.`;
}

/**
 * After the test of "Ask N people", which sends both of its versions under one subject: which is which, in the form the
 * other two-email tests are said in.
 */
export function askTestSentWords(sentTo: string): string {
  return `Test sent to ${sentTo}, as two emails: one for somebody with times on file, and one for somebody without. Nobody else was emailed.`;
}

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------

export const FILTER_WORDS = {
  everybody: "Everybody",
  "not-yet": "Not yet",
  confirmed: "Confirmed",
  few: "5 times or fewer",
} as const;

/** "5 times or fewer": the filter's bound. */
export const FEW_TIMES = 5;

export const FIND_A_PERSON = "Find a person";

export const COLUMN_WORDS = {
  name: "Name",
  campus: "Main campus",
  confirmed: "Confirmed",
  canMake: "Can make",
  group: "Group",
  worth: "Worth knowing",
} as const;

export const NOT_YET = "Not yet";

/** "Yes, Thu 17 Jun". */
export function confirmedOnWords(day: string): string {
  return `Yes, ${day}`;
}

export const NOT_PLACED = "Not placed";

/** The main campus cell of somebody who has not said one. */
export const MAIN_CAMPUS_NOT_SAID = "Not said";

/**
 * "Can make" and "Worth knowing" for somebody with no week to read (none on
 * file, or one with no time marked): the words the allocation board and the
 * freed places board say for the same thing.
 */
export const NO_WEEK_ON_FILE = "No availability given";

/** "6 of 77". */
export function canMakeWords(count: number, of: number): string {
  return `${count} of ${of}`;
}

/** "Showing 20 of 24. “Can make” counts the times in the week a 90-minute session could start." */
export function showingLine(shown: number, of: number, length: string): string {
  return `Showing ${shown} of ${of}. “Can make” counts the times in the week a ${length} session could start.`;
}

export const SHOW_EVERYBODY = "Show everybody";

// ---------------------------------------------------------------------------
// Where else somebody can get to
// ---------------------------------------------------------------------------

export const OTHER_CAMPUSES_NOT_SAID = "Other campuses: not said yet";
export const NOWHERE_ELSE = "Nowhere else";
export const NOWHERE_AT_WEEKENDS = "Nowhere at weekends";

/** "Jubilee", "University Park and Sutton Bonington". */
export function campusesWords(campuses: readonly MainCampus[]): string {
  return listWords(campuses.map((campus) => CAMPUS_LABEL[campus]));
}

/** "also: Sutton Bonington (weekends)". Each part is campuses with the days they can be reached on. */
export function alsoWords(parts: readonly { campuses: readonly MainCampus[]; days: "weekdays" | "weekends" | "weekdays and weekends" }[]): string {
  return `also: ${parts.map((part) => `${campusesWords(part.campuses)} (${part.days})`).join(", ")}`;
}

/** "Not University Park at weekends": a weekend list without the main campus. */
export function notMainAtWeekends(main: MainCampus): string {
  return `Not ${CAMPUS_LABEL[main]} at weekends`;
}

// ---------------------------------------------------------------------------
// Worth knowing
// ---------------------------------------------------------------------------

export function noneOfGroup(group: string): string {
  return `None of ${group} falls in their time`;
}
export function cantMakeFirstHour(group: string): string {
  return `Can’t make ${group}’s first hour`;
}
export function cantMakeLastHour(group: string): string {
  return `Can’t make ${group}’s last hour`;
}
export function canMakeHoursOf(count: number, of: number, group: string): string {
  return `Can make ${count} of ${of} ${of === 1 ? "hour" : "hours"} of ${group}`;
}
export const NO_GROUP_POSSIBLE = "No group possible at their campus";
export const NO_GROUP_FITS = "No group fits";
export const ONLY_BEFORE_NOON = "Only before noon";

/** Index = `Date.getDay()`, 0 = Sunday. */
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The grid's day labels. */
export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Tuesdays and Saturdays". */
export function daysWords(weekdays: readonly number[], join: "and" | "or" = "and"): string {
  return listWords(weekdays.map((day) => `${DAY_NAMES[day]}s`), join);
}

/** "Only Tuesdays and Saturdays". */
export function onlyDays(weekdays: readonly number[]): string {
  return `Only ${daysWords(weekdays)}`;
}

/** "Only Saturdays after 2pm". */
export function onlyDayAfter(weekday: number, minute: number): string {
  return `Only ${DAY_NAMES[weekday]}s after ${clockWords(minuteLabel(minute))}`;
}

/** "No Tuesdays or Wednesdays". */
export function noDays(weekdays: readonly number[]): string {
  return `No ${daysWords(weekdays, "or")}`;
}

/** Two of Worth knowing's lines said together: "Only Saturdays. No group fits". */
export function bothLines(first: string, second: string): string {
  return `${first}. ${second}`;
}

/** "A", "A and B", "A, B and C". */
function listWords(items: readonly string[], join: "and" | "or" = "and"): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} ${join} ${items[items.length - 1]}`;
}

/** An hour across the top of the grid: "9am". */
export function hourWords(minute: number): string {
  return clockWords(minuteLabel(minute));
}
