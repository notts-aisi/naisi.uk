/**
 * THE WORDS OF AN INTAKE'S FEEDBACK TAB, for its lead and admins: the three
 * views, the line of weeks, From participants, From facilitators and Home's
 * Feedback card. Pure: words only, one function for each sentence that takes
 * a value, so a test can hold each.
 */

export const FEEDBACK_WORDS = {
  tab: "Feedback",
  /** The switch's labels: in full on a laptop, shorter on a phone. */
  views: {
    participants: { full: "From participants", short: "Participants" },
    facilitators: { full: "From facilitators", short: "Facilitators" },
    course: { full: "The whole course", short: "Whole course" },
  },
  switchLabel: "Feedback views",
  weeksLabel: "Weeks",
  thisWeek: "This week",
  isNew: "New",
  /** A week whose check-ins are not all in yet. */
  noCheckInYet: "No check-in for this week yet.",
  /** A week fixed with no check-in opened for any of its groups. */
  noCheckIn: "Nobody opened a check-in this week.",
  /** A week with no report in yet. */
  nothingYet: "Nothing from this week yet.",
  /** A week of the plan with no session. */
  noSession: "This week has no session.",
  /** "Was anything unclear?" is pick any. */
  pickAny: "People could choose more than one section",
  inTheirWords: "In their words",
  all: "All",
  newSince: "New since you last looked",
  participantsFoot:
    "Totals show from 3 answers and comments from 5. Comments are in alphabetical order, never the order they came in. Only NAISI’s admins can see who said what. Facilitators never see this page.",
  /** The phone's foot, under the reports' rows too. */
  participantsFootPhone:
    "Totals show from 3 answers and comments from 5. Comments are in alphabetical order, without names. Only NAISI’s admins can see who said what. Facilitators never see the comments.",
  eachGroup: "Each group’s check-in",
  results: "Results",
  wantsHand: "Wants a hand",
  how: "How did it go?",
  hand: "Do you want a hand with anything?",
  allFine: "No, all fine.",
  notInYet: "Not in yet",
  facilitatorsFoot: "Only the lead and admins read these.",
  /** Drawn with "Follow up" once that button is on the cards. */
  followUpFoot: "“Follow up” puts a line in Needs you, and nobody is emailed.",
  reports: "Facilitators’ reports",
  home: {
    title: "Feedback",
    open: "Open feedback",
    reports: "Facilitators’ reports",
    hand: "Asked for a hand",
  },
} as const;

/** "Week 3". */
export function weekWords(weekNumber: number): string {
  return `Week ${weekNumber}`;
}

/** "Week 4 · Reading a case", or "Week 4" for a week with no title. */
export function weekHeadingWords(weekNumber: number, title: string): string {
  const named = title.replace(/\s+/g, " ").trim();
  return named ? `${weekWords(weekNumber)} · ${named}` : weekWords(weekNumber);
}

/** "12 of 13 answered". */
export function answeredWords(answered: number, of: number): string {
  return `${answered} of ${of} answered`;
}

/** "2 of 3 reports in". */
export function reportsInWords(reports: number, of: number): string {
  return `${reports} of ${of} reports in`;
}

/** "Opens Thu 8 Apr". */
export function opensWords(day: string): string {
  return `Opens ${day}`;
}

/** "2 new", the tile's mark when it can say how many. */
export function newCountWords(count: number): string {
  return `${count} new`;
}

/**
 * The week's line under its heading: "12 of the 13 people asked answered the
 * check-in. Whoever runs a session isn’t asked. It closed on Thu 8 Apr."
 * The last sentence is left out when no close can be said.
 */
export function askedLine(answered: number, of: number, closedOn: string | null): string {
  const first = `${answered} of the ${of} ${of === 1 ? "person" : "people"} asked answered the check-in. Whoever runs a session isn’t asked.`;
  return closedOn ? `${first} It closed on ${closedOn}.` : first;
}

/** The phone's shorter line: "12 of the 13 people asked answered. Whoever runs a session isn’t asked." */
export function askedLinePhone(answered: number, of: number): string {
  return `${answered} of the ${of} ${of === 1 ? "person" : "people"} asked answered. Whoever runs a session isn’t asked.`;
}

/** "Read the 4 reports", or "Read the report" for one. */
export function readReportsWords(count: number): string {
  return count === 1 ? "Read the report" : `Read the ${count} reports`;
}

/** "9 of 12 chose 4 or 5", under a question rated 1 to 5. */
export function choseTopWords(top: number, of: number, max: number): string {
  return `${top} of ${of} chose ${max - 1} or ${max}`;
}

/** The phone's folded rating question: "Chose 4 or 5". */
export function choseTopShortWords(max: number): string {
  return `Chose ${max - 1} or ${max}`;
}

/** "8 of 12 did most or all of it", under the reading question. */
export function readMostWords(most: number, of: number): string {
  return `${most} of ${of} did most or all of it`;
}

/** The phone's folded reading question. */
export const READ_MOST_SHORT = "Did most or all of it";

/** "9 of 12", beside a folded question's one bar. */
export function ofWords(count: number, of: number): string {
  return `${count} of ${of}`;
}

/** The phone's folded "Was anything unclear?": "Named most: 3 · The case in pairs". */
export function namedMostWords(label: string): string {
  return `Named most: ${label}`;
}

/** A section of the week in "Was anything unclear?": "3 · The case in pairs". */
export function sectionWords(number: number, title: string): string {
  return `${number} · ${title}`;
}

/** A rating's end beside its number: "5 · Very", "1 · Not at all"; a middle point is its number. */
export function ratingPointWords(point: number, label: string): string {
  return label ? `${point} · ${label}` : String(point);
}

/** "What could have gone better? · 5", a written question's heading on a phone. */
export function questionCountWords(title: string, count: number): string {
  return `${title} · ${count}`;
}

/** "2 of 3 reports are in. 1 facilitator wants a hand." */
export function reportsLine(reports: number, of: number, hand: number): string {
  const first = `${reports} of ${of} reports are in.`;
  if (hand === 0) return first;
  return `${first} ${hand} ${hand === 1 ? "facilitator wants" : "facilitators want"} a hand.`;
}

/** "Wednesdays · Sent Wed 7 Apr, 8:30pm". */
export function sentWords(groupName: string, day: string, time: string): string {
  return `${groupName} · Sent ${day}, ${time}`;
}

/** "Wednesdays · Met on Wed 7 Apr, 6pm." */
export function metWords(groupName: string, day: string, time: string): string {
  return `${groupName} · Met on ${day}, ${time}.`;
}

/** The phone's report row: "Wednesdays · Well", or "Wednesdays · Not in yet". */
export function rowWords(groupName: string, said: string): string {
  return said ? `${groupName} · ${said}` : groupName;
}

/** "2 of 3 in for week 4", over the phone's rows of reports. */
export function inForWeekWords(reports: number, of: number, weekNumber: number): string {
  return `${reports} of ${of} in for week ${weekNumber}`;
}

/** Home's card: "Week 2 check-in". */
export function homeCheckInWords(weekNumber: number): string {
  return `Week ${weekNumber} check-in`;
}

/** Home's card: "2 of 3 in". */
export function homeReportsWords(reports: number, of: number): string {
  return `${reports} of ${of} in`;
}

/** Home's card: "1 facilitator", "2 facilitators". */
export function homeHandWords(count: number): string {
  return `${count} ${count === 1 ? "facilitator" : "facilitators"}`;
}

/** Home's card, under its one comment. */
export function homeCommentLine(count: number): string {
  return `One of ${count} comments this week. Only NAISI’s admins can see who said what.`;
}

/** A quotation as the boards set one: in curly quotes. */
export function quoted(text: string): string {
  return `“${text}”`;
}

/** What the course's reviewer is told, the tab being its lead's and admins'. */
export const FEEDBACK_REFUSAL = {
  title: "Only the course’s lead and admins can open Feedback",
  body: "Feedback shows what participants and facilitators said about the course, so only its lead or an admin can open it.",
} as const;
