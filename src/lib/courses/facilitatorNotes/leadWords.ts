import { leadsInWords, leadsSaidTo, type NamedLead } from "@/lib/courses/leadNames";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { RUN_REPORTS_WORDS } from "@/lib/courses/sessionReports/words";
import { NOTE_WORDS, SECOND_NOTE_AT, noteKindsOf, type NoteView } from "./model";

/**
 * WHAT THE COURSE'S LEADS AND THE ADMINS READ OF FACILITATORS' NOTES, IN
 * WORDS: the card "From facilitators" on a person's panel, the line on an
 * intake's Home after a second "Hadn’t done the reading" note, and the line
 * when a facilitator asks for a hand in a report. Pure: every value is
 * handed in, nothing is read.
 *
 * Staff read every sentence here; the person a note is about, their group and
 * the facilitator who wrote it read none of them.
 */

export const LEAD_LINE_WORDS = {
  title: "From facilitators",
  markSpokenTo: "Mark as spoken to",
  undo: "Undo",
  saving: "Saving…",
  /** The way from Home's line to the person's panel, where the notes are. */
  readTheNotes: "Read the notes",
  /** The way from Home's line to the report that asked for a hand. */
  readIt: "Read it",
  /** A hand asked for, followed up. */
  done: "Done",
  failed: "That didn’t save. Try again.",
} as const;

/** The refusals of the two routes the lines press. */
export const LEAD_LINE_REFUSALS = {
  noCourse: "That course is not in this term.",
  notYours: "Only a lead of this course or an admin can do this.",
  /**
   * A course of a term whose courses share one form, where no line is pressed: answered as the other routes only an
   * intake's course has answer one (applications to facilitate, adding a facilitator, an intake's review), with the
   * house's "Not found", which says nothing of what that course keeps.
   */
  noNotesHere: "Not found",
  noRun: "This course isn’t running yet, so nothing has been noted on it.",
  aboutYou: "Notes about you are for an admin or another lead.",
  undoWhich: "That didn’t say which talk to undo. Reload the page and try again.",
  noReport: "That report isn’t on this course.",
} as const;

/** "twice" for the second note's sessions, "3 times" beyond. */
export function notedTimesWords(sessions: number): string {
  return sessions <= SECOND_NOTE_AT ? "twice" : `${sessions} times`;
}

/** Home's line: "{name} has been noted as not prepared twice. Talk to them." */
export function notedTitleWords(name: string, sessions: number): string {
  return `${name} has been noted as not prepared ${notedTimesWords(sessions)}. Talk to them.`;
}

/** The card's prompt: "Noted as not prepared twice. Talk to them." */
export function notedPromptWords(sessions: number): string {
  return `Noted as not prepared ${notedTimesWords(sessions)}. Talk to them.`;
}

/** "2 and 3", "2, 3 and 5". */
function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Under Home's line: "By {writers}, in weeks {a} and {b}.", the writers by
 * the names rule, with "a former facilitator" for notes whose writer's
 * account has gone; "In week {n}." when nobody can be named.
 */
export function notedByWords(writerNames: readonly string[], writerGone: boolean, weekNumbers: readonly number[]): string {
  const weeks = [...new Set(weekNumbers)].sort((a, b) => a - b).map(String);
  const when = weeks.length === 1 ? `week ${weeks[0]}` : `weeks ${andList(weeks)}`;
  const who = [...writerNames.filter((name) => name.trim()), ...(writerGone ? [RUN_REPORTS_WORDS.writerGone.toLowerCase()] : [])];
  return who.length > 0 ? `By ${andList(who)}, in ${when}.` : `In ${when}.`;
}

/** "{n} notes", or "1 note". */
export function notesCountWords(count: number): string {
  return count === 1 ? "1 note" : `${count} notes`;
}

/**
 * After "Mark as spoken to": "{first name} spoke to them on {day}.", by who
 * pressed. With no name to give (their account has gone), the day alone:
 * "Spoken to on {day}."
 */
export function spokeToWords(byFirstName: string | null, at: Date | null): string {
  const first = byFirstName?.trim() ?? "";
  const day = at ? londonDayLabel(at) : "";
  if (first) return day ? `${first} spoke to them on ${day}.` : `${first} spoke to them.`;
  return day ? `Spoken to on ${day}.` : "Spoken to.";
}

/** Under it: "If {first name} is noted again after this, Home asks again." */
export function notedAgainWords(firstName: string): string {
  return `If ${firstName} is noted again after this, Home asks again.`;
}

/** A note's head: "Week {n} · {day}", or "Week {n}" when the session's day cannot be read. */
export function noteWhenWords(weekNumber: number, startsAt: Date | null): string {
  return startsAt ? `Week ${weekNumber} · ${londonDayLabel(startsAt)}` : `Week ${weekNumber}`;
}

/** What a note chose, in the form's order: "Hadn’t done the reading", "Stood out, One for the committee". */
export function noteKindsWords(note: Pick<NoteView, "notRead" | "stoodOut" | "committee">): string {
  return noteKindsOf(note)
    .map((kind) => NOTE_WORDS[kind])
    .join(", ");
}

/**
 * Who wrote a note: "{writer}, {group}’s facilitator"; "{writer}, covering
 * {group}’s session" for whoever took the register in a facilitator's place;
 * "A former facilitator of {group}" when the writer's account has gone (the
 * reports page's own words for such a writer).
 */
export function noteByWords(writerName: string | null, groupName: string, covering: boolean): string {
  if (writerName === null) return `${RUN_REPORTS_WORDS.writerGone} of ${groupName}`;
  return covering ? `${writerName}, covering ${groupName}’s session` : `${writerName}, ${groupName}’s facilitator`;
}

/**
 * THE CARD'S FOOT, who reads these, for the reader. A lead of the course:
 * "Only you and the admins read these." (every other lead named after "you"),
 * then that the person and the group are not told, then that the other two
 * kinds of note show here too. Anybody else (an admin): "Only the course’s
 * lead and the admins read these." ("leads" with more than one; "Only the
 * admins" with none who stands), then that the person and the group are not
 * told.
 */
export function fromFacilitatorsFootWords(leads: readonly NamedLead[], readerUid: string, firstName: string): string {
  const notTold = `${firstName} isn’t told about them, and neither is the group.`;
  if (leads.some((lead) => lead.uid === readerUid)) {
    return `Only ${leadsInWords([...leadsSaidTo(leads, readerUid), "the admins"])} read these. ${notTold} “Stood out” and “One for the committee” notes show here too.`;
  }
  const readers = leads.length === 0 ? "the admins" : leads.length === 1 ? "the course’s lead and the admins" : "the course’s leads and the admins";
  return `Only ${readers} read these. ${notTold}`;
}

/**
 * Home's line for a hand asked for: "{first name} asked for a hand in the
 * week {n} report", by the writer's first name; the reports page's own word
 * for a writer whose account has gone (`null`); "A facilitator" for an
 * account with no name to give.
 */
export function handAskedWords(writerFirstName: string | null, weekNumber: number): string {
  const who = writerFirstName === null ? RUN_REPORTS_WORDS.writerGone : writerFirstName.trim() || "A facilitator";
  return `${who} asked for a hand in the week ${weekNumber} report`;
}

/** What would help, quoted under it, or nothing for none written. */
export function handNoteWords(handNote: string): string | null {
  const note = handNote.trim();
  return note ? `“${note}”` : null;
}
