import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { namesWords } from "@/lib/courses/sessionChange/words";
import { LATE_BY_WORDS } from "@/lib/courses/registerLine/words";
import type { LateBy } from "@/lib/firestore/courseAttendance";

/**
 * THE WORDS OF THE REGISTER ON AN INTAKE'S COURSE, as its page says them:
 * the two buttons a line, what a set line says under its name, the head's
 * counts, the foot's two presses, the sheet, Finish's dialog and the head a
 * reader sees taking the register in a facilitator's place. Read by the
 * people who take the register (the group's facilitators, somebody given the
 * session, the course's lead and admins); never by the people on it.
 *
 * Every value in a sentence comes from the register's GET: names by the
 * names rule for the reader, the readers of a note, a group's name, a day.
 * Pure, with no server import. No dash of either kind.
 */

export const HERE = "Here";
export const SOMETHING_ELSE = "Something else";
export const HELD_ONLINE_FOR_EVERYBODY = "Held online for everybody";
export const COUNTED_AS_HERE = "Counted as here";
export const RUNNING_IT = "Running it";
export const RAN_IT = "Ran it";
export const SAID_SO_BEFOREHAND = "Said so beforehand";
export const ADD_A_NOTE = "Add a note";
export const EVERY_LINE_IS_SET = "Every line is set";
export const SAVES_AS_YOU_GO = "Saves as you go";
export const EVERYONE_ELSE_IS_HERE = "Everyone else is here";
export const FINISH_THE_REGISTER = "Finish the register";
export const NOBODY_ELSE_AWAY = "Nobody else is at another session this week.";
/** A session that did not happen, as the grid heads its column. */
export const NOT_HELD = "Not held";
/** No session to show yet, in the grid's own words for the same case. */
export const NO_SESSIONS_TITLE = "This run has no taught weeks yet.";
export const NO_SESSIONS_BODY = "Add weeks to the run's plan and the register will follow the cohort.";
/** When the GET could not say which kind of register this session takes. */
export const REGISTER_UNREAD = "This register couldn’t be read just now. Try again in a moment.";

/** What the second button reads once a line is set: the answer, short. */
export const SECOND_BUTTON = {
  online: "Online",
  late: "Late",
  "left-early": "Left early",
  "not-here": "Not here",
} as const;

// ---------------------------------------------------------------------------
// The sheet (a phone) and the menu (a laptop): one component, the kit's
// ---------------------------------------------------------------------------

export const NOTE_LABEL = "Note";
export const NOTE_HINT = "Optional. Write it first if you want one.";
export const LATE_HEADING = "Late";
export const CAME_BUT_HEADING = "Came, but";
export const NOT_HERE_HEADING = "Not here";
export const CHOOSING_SAVES_IT = "Choosing an answer saves it.";
export const CLEAR_THIS_LINE = "Clear this line";

/** Each answer as the sheet names it. */
export const SHEET_WORDS = {
  here: "Here",
  "late-15": "About 15 minutes",
  "late-30": "About 30 minutes",
  "late-60": "An hour or more",
  "left-early": "Left early",
  online: "Joined online",
  "told-us": "Told us beforehand",
  "no-word": "No word",
} as const;

/**
 * WHO READS A NOTE ON A LINE, under the note box, from the GET's own answer
 * (`noteReaders`): the course's lead or leads by first name, the group's
 * facilitators, the person given this session while it is theirs, and the
 * admins. "Isolde, this group’s facilitators and the admins read notes."
 * A lead whose account holds no name (sent as "") still reads, and is said
 * as the course's lead; a course with no lead names none. When who leads
 * could not be read (`leadUnread`), no lead is named and the sentence ends
 * "and so does the course’s lead when it has one.": true whatever was read,
 * never a reader left out and never one who may not exist.
 */
export function noteReadersWords(readers: { leads: readonly string[]; given: string | null; leadUnread?: boolean }): string {
  const parts: string[] = [];
  const leads = readers.leads.map((name) => name.trim()).filter(Boolean);
  if (leads.length > 0) parts.push(namesWords(leads));
  else if (readers.leads.length > 0) parts.push("The course’s lead");
  parts.push(parts.length > 0 ? "this group’s facilitators" : "This group’s facilitators");
  const given = readers.given?.trim();
  if (given) parts.push(`${given} (covering this session)`);
  const sentence = `${parts.join(", ")} and the admins read notes`;
  return readers.leadUnread === true && readers.leads.length === 0 ? `${sentence}, and so does the course’s lead when it has one.` : `${sentence}.`;
}

// ---------------------------------------------------------------------------
// Under a line's name
// ---------------------------------------------------------------------------

/** "Told us Sun 9 May": when somebody said on the site that they can't make it; "" with no instant. */
export function toldUsWords(atIso: string): string {
  const at = new Date(atIso);
  if (!atIso || Number.isNaN(at.getTime())) return "";
  return `Told us ${londonDayLabel(at)}`;
}

/** "Swapping in from Group Q": a visitor in for this week. */
export function swappingInWords(groupName: string): string {
  return `Swapping in from ${groupName.trim() || "another group"}`;
}

/** "About 15 minutes late", "An hour or more late". */
export function lateLineWords(lateBy: LateBy): string {
  const words = LATE_BY_WORDS[lateBy];
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} late`;
}

/** "Thu": a session's weekday from its date key, in London; "" for none. */
function weekdayOf(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" }).format(new Date(`${dateKey}T12:00:00Z`));
}

/** "Has a place at Group Q on Wed": somebody with a place at another session this week. */
export function placeElsewhereLineWords(groupName: string, dateKey: string): string {
  const day = weekdayOf(dateKey);
  return `Has a place at ${groupName.trim() || "another group"}${day ? ` on ${day}` : " this week"}`;
}

/** "Went to Group Q instead": that session's register records them as having come there. */
export function wentInsteadWords(groupName: string): string {
  return `Went to ${groupName.trim() || "another group"} instead`;
}

// ---------------------------------------------------------------------------
// The head and the foot
// ---------------------------------------------------------------------------

/** "Saved at 4:05pm"; "" with no usable instant. */
export function savedAtWords(atIso: string): string {
  const at = new Date(atIso);
  if (!atIso || Number.isNaN(at.getTime())) return "";
  return `Saved at ${londonClockLabel(at)}`;
}

/** The head's counts, in order: "9 due", "5 here", "2 online", "1 not here", "1 to set" (the last only while there is one). */
export function countWords(counts: { due: number; here: number; online: number; notHere: number; toSet: number }): string[] {
  const out = [`${counts.due} due`, `${counts.here} here`, `${counts.online} online`, `${counts.notHere} not here`];
  if (counts.toSet > 0) out.push(`${counts.toSet} to set`);
  return out;
}

/** Under "Everyone else is here": "Sets the 3 left". */
export function setsTheRestWords(n: number): string {
  return `Sets the ${n} left`;
}

/** Under "Finish the register" while lines are left: "3 lines to set", "1 line to set". */
export function linesLeftWords(n: number): string {
  return n === 1 ? "1 line to set" : `${n} lines to set`;
}

// ---------------------------------------------------------------------------
// Finish
// ---------------------------------------------------------------------------

export const FINISH_TITLE = "Finish the register?";
export const FINISH_HERE = "Here";
export const FINISH_ONLINE = "Online";
export const FINISH_NOT_HERE = "Not here";
export const LOCKS_LINE = "The register locks. To change a line after that, ask from the line itself.";
export const OWN_LINE_ONLY = "Each person can see their own line, and nobody else’s.";
export const NOBODY_IS_EMAILED = "Nobody is emailed.";
export const FINISH_AND_CHECK_IN = "Finish and go to the check-in";
export const FINISH_AND_REPORT = "Finish and go to your report";
/** Under the foot's buttons, for the lead and admins, where the push emails nobody. */
export const FINISHING_LOCKS_NOBODY_EMAILED = "Finishing locks the register. Nobody is emailed.";

/** What the push answered, as Finish reads it (`AttendancePushResult`). */
export type PushAnswer = { alreadyPushed: boolean; sent: number; reason: string | null; scheduled: boolean };

/**
 * The two instructions in the push's reasons that only an admin can follow
 * here: the register's Resend is an admin's (the push refuses `force` to
 * anybody else), and a second ordinary push sends nothing. Word for word the
 * push's (`marksReadyWords` in `registerEndingWords.ts`, and the push route's
 * answer when the course settings could not be read).
 */
export const ADMIN_ONLY_INSTRUCTIONS = ["Mark it ready, then use Resend on this register.", "Try the push again in a moment."] as const;
/** What a reader who is not an admin reads in place of either. */
export const AN_ADMIN_CAN_SEND_IT = "An admin can send it from this register.";

/**
 * The push's reason as `admin` may act on it: an admin reads it whole;
 * anybody else reads the sentence before an instruction only an admin can
 * follow, then "An admin can send it from this register.", never an
 * instruction they cannot follow.
 */
export function reasonForReader(reason: string, admin: boolean): string {
  if (admin) return reason;
  for (const instruction of ADMIN_ONLY_INSTRUCTIONS) {
    if (reason.endsWith(instruction)) return `${reason.slice(0, -instruction.length).trimEnd()} ${AN_ADMIN_CAN_SEND_IT}`.trimStart();
  }
  return reason;
}

/**
 * The grid's words that an intake's other pages say otherwise, and what they
 * say: the course's lead (as an intake's tabs name them), never the
 * programme's. Only a whole sentence is changed.
 */
export const INTAKE_WORDS_FOR_GRIDS: readonly (readonly [string, string])[] = [["The programme’s lead marks it ready.", "The course’s lead marks it ready."]];

/** The push's reason in an intake's words (`INTAKE_WORDS_FOR_GRIDS`). */
function inIntakeWords(reason: string): string {
  for (const [grid, intake] of INTAKE_WORDS_FOR_GRIDS) {
    if (reason.endsWith(grid)) return `${reason.slice(0, -grid.length)}${intake}`;
  }
  return reason;
}

/**
 * What the push answered, in the grid's own sentences for the same case
 * (`AttendanceGrid`'s finish): already finished, finished on the schedule,
 * emailed, or locked with the push's reason, as `admin` may act on it
 * (`reasonForReader`) and in an intake's words. A register somebody else had
 * finished is "already finished", the word this register uses for it where
 * the grid says "pushed".
 */
export function pushAnswerWords(answer: PushAnswer, admin = true): string {
  if (answer.scheduled) {
    return answer.alreadyPushed
      ? "That register was already finished, so nothing changed."
      : "Register finished. Everyone can see their mark, and nobody was emailed.";
  }
  if (answer.alreadyPushed) return "That register was already finished, so nothing was sent again.";
  if (answer.sent > 0) return `Register locked. ${answer.sent} ${answer.sent === 1 ? "person" : "people"} emailed about the next session.`;
  return `Register locked. ${answer.reason === null ? "No email was sent." : inIntakeWords(reasonForReader(answer.reason, admin))}`;
}

/**
 * WHAT FINISH SAYS BEFORE IT LEAVES, or null to go straight on: Finish stops
 * only when what happened differs from what its dialog said. `dialogEmails`
 * is the count the dialog's button said ("and email N people"), 0 where it
 * said "Nobody is emailed.". It stops when somebody else had finished the
 * register first; when the email it promised did not go, or went to fewer
 * people; and when an email went where it said nobody. Where nobody was to
 * be emailed and nobody was (on the schedule, the group's last session, a
 * hold the dialog already said), or the email went to everybody it said, it
 * goes on. Said in the grid's own words, as `admin` may act on them.
 */
export function finishSaysWords(answer: PushAnswer, dialogEmails: number, admin = true): string | null {
  if (answer.alreadyPushed) return pushAnswerWords(answer, admin);
  const differs = dialogEmails > 0 ? answer.sent < dialogEmails : answer.sent > 0;
  return differs ? pushAnswerWords(answer, admin) : null;
}

// ---------------------------------------------------------------------------
// The admin's Resend, in the grid's words (`AttendanceGrid`'s resend)
// ---------------------------------------------------------------------------

export const RESEND_THE_WEEKS_EMAIL = "Resend the week’s email";
export const RESEND_CONFIRM = "Re-send the email";
export const RESEND_BUSY = "Re-sending...";

/** "Re-send the week’s email after week 5?", ", session 2" for a second session that week. */
export function resendTitleWords(weekNumber: number, occurrence: number): string {
  return `Re-send the week’s email after week ${weekNumber}${occurrence > 1 ? `, session ${occurrence}` : ""}?`;
}

/** The grid's own line in its Resend's dialog, off the schedule: for an email that was claimed and failed. */
export function resendFailedWords(groupName: string): string {
  return `This group has already been sent (or claimed) this email. Use it when the push locked the register but the email failed: everyone in ${groupName.trim() || "this group"} gets the message again, and nobody outside the group is emailed. The re-send is recorded against your name.`;
}

/** The grid's last sentence of the same dialog, after the line saying who the email goes to. */
export const RESEND_RECORDED = "The re-send is recorded against your name.";

/**
 * What the Resend answered, in the grid's words: "6 people emailed again
 * about the next session." over an email that had gone; "6 people emailed
 * about the next session." (the push's own) where it had not; else the
 * push's reason.
 */
export function resendAnswerWords(answer: PushAnswer & { forced: boolean }): string {
  if (answer.sent > 0) return `${answer.sent} ${answer.sent === 1 ? "person" : "people"} emailed ${answer.forced ? "again " : ""}about the next session.`;
  return answer.reason ?? "No email was sent.";
}

/** The two buttons of the route's question before a line gives up a place at another session. */
export const MARK_THEM_HERE = "Mark them here";
export const LEAVE_IT = "Leave it";

/** "1 late: Abel Moss, about 30 minutes"; several are kept apart by a semicolon. */
export function lateSummaryWords(late: readonly { name: string; lateBy: LateBy | null }[]): string {
  const each = late.map((one) => (one.lateBy === null ? one.name : `${one.name}, ${LATE_BY_WORDS[one.lateBy]}`));
  return `${late.length} late: ${each.join("; ")}`;
}

/** "Cleo Brandt, who told us Sun 9 May", or the name alone with no day. */
export function notHereNameWords(name: string, toldUsIso: string | null): string {
  const at = toldUsIso ? new Date(toldUsIso) : null;
  return at && !Number.isNaN(at.getTime()) ? `${name}, who told us ${londonDayLabel(at)}` : name;
}

// ---------------------------------------------------------------------------
// Taking the register in a facilitator's place (the lead and admins)
// ---------------------------------------------------------------------------

/** "You’re taking this register in Dana Lowe’s place." */
export function takingInPlaceWords(names: readonly string[]): string {
  return `You’re taking this register in ${namesWords([...names])}’s place.`;
}

/** "The 4 lines Dana set are kept. The register will say who finished it." */
export function keptLinesWords(n: number, firstNames: readonly string[]): string {
  const lines = n === 1 ? "The 1 line" : `The ${n} lines`;
  return `${lines} ${namesWords([...firstNames])} set ${n === 1 ? "is" : "are"} kept. The register will say who finished it.`;
}
