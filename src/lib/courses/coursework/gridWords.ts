/**
 * THE WORDS OF AN INTAKE'S COURSEWORK GRID AND HOME'S "WORK TO READ", for
 * staff (the course's lead and admins). The words of a piece's state and of a
 * week's one word are not here: they are `./pieceStateWords.ts`, the one home
 * of them, which this file's callers ask for every chip, filter and key line.
 *
 * Never "grade", "score" or "mark" as a word about a person's work, and never
 * a word saying a tool found anything in somebody's writing.
 */

export const START_READING = "Start reading";

/** The head before any week is on the reading list. */
export const NOTHING_TO_READ_YET = "Nothing to read yet.";

/** A filter's word; "Everybody" and "All groups" are the tab's own (`./words.ts`), the rest the state words'. */
export const TO_READ = "To read";

export const WHAT_THE_WORDS_MEAN = "What the words mean";

/** The head's first line: "Week 3: 12 of 20 read". */
export function headReadWords(weekNumber: number, read: number, of: number): string {
  return `Week ${weekNumber}: ${read} of ${of} read`;
}

/** What is to read in the reading list's week, by why. */
export type ToReadParts = { toRead: number; sent: number; late: number; changed: number; newVersion: number };

/** "a, b and c", or "a and b", or "a". */
function joined(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * "11 to read: 6 sent in time, 3 sent late and 2 changed after feedback.";
 * a part with nothing in it is left out; null with nothing to read.
 */
export function headToReadWords(parts: ToReadParts): string | null {
  if (parts.toRead <= 0) return null;
  const said = [
    ...(parts.sent > 0 ? [`${parts.sent} sent in time`] : []),
    ...(parts.late > 0 ? [`${parts.late} sent late`] : []),
    ...(parts.changed > 0 ? [`${parts.changed} changed after feedback`] : []),
    ...(parts.newVersion > 0 ? [`${parts.newVersion} ${parts.newVersion === 1 ? "new version" : "new versions"} in`] : []),
  ];
  return said.length > 0 ? `${parts.toRead} to read: ${joined(said)}.` : `${parts.toRead} to read.`;
}

/** "2 asked again.", after the line of what is to read; null for none. */
export function askedAgainWords(count: number): string | null {
  return count > 0 ? `${count} asked again.` : null;
}

/**
 * Under the head, while a later week has begun: "Week 4 is still being
 * written: 9 of 20 sent. It joins the reading list after Thursday’s session,
 * and any of it can be read now."
 */
export function stillBeingWrittenWords(weekNumber: number, sent: number, of: number, day: string): string {
  return `Week ${weekNumber} is still being written: ${sent} of ${of} sent. It joins the reading list after ${day}’s session, and any of it can be read now.`;
}

/** A group's row, for one week. */
export function groupToReadWords(count: number): string {
  return `${count} to read`;
}

export function groupSentWords(sent: number, of: number, allRead: boolean): string {
  return allRead ? `${sent} of ${of} sent, all read` : `${sent} of ${of} sent`;
}

/** Under the grid, while any group's row is drawn. */
export function groupRowNoteWords(everybody: number): string {
  return `A group’s row counts its participants without the facilitator. The totals at the top count all ${everybody}.`;
}

// ---------------------------------------------------------------------------
// The feedback emails, beside the head
// ---------------------------------------------------------------------------

export const FEEDBACK_EMAILS = "Feedback emails";

/** "8 people have feedback waiting that they haven’t been told about." */
export function feedbackWaitingWords(people: number): string {
  return people === 1
    ? "1 person has feedback waiting that they haven’t been told about."
    : `${people} people have feedback waiting that they haven’t been told about.`;
}

/** The admin's button: it opens the list, the test and the send, which ask before anything goes. */
export function sendFeedbackEmailsWords(people: number): string {
  return people === 1 ? "Send feedback emails to 1 person" : `Send feedback emails to ${people} people`;
}

// ---------------------------------------------------------------------------
// Home's card
// ---------------------------------------------------------------------------

export const WORK_TO_READ = "Work to read";

/** The card's three numbers' words, each under its number. */
export const HOME_TO_READ = "to read";
export const HOME_SENT_LATE = "sent late";
export const HOME_CHANGED = "changed";

/** "Week 3’s work. 12 of 20 already read." */
export function homeWeekLineWords(weekNumber: number, read: number, of: number): string {
  return `Week ${weekNumber}’s work. ${read} of ${of} already read.`;
}
