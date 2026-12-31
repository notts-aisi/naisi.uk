import { londonClockLabel, londonDayLabel } from "../londonLabels";
import type { HandedInKind } from "../coursework/pieceState";
import { leadNamesOf, leadsInWords, type LeadNames } from "../leadNames";
import { dayKeyInstant, type AskReason, type AskerRole } from "./model";
import type { PersonAsk } from "./person";

/**
 * EVERY SENTENCE ABOUT ASKING FOR A PIECE AGAIN: the person's card, the two
 * emails, and the staff's refusals. One file, so the card, the emails and the
 * staff's preview of what the person reads say one thing. "Asked again" is
 * the one word for it everywhere, built by the one home of a piece's state
 * (`../coursework/pieceStateWords.ts`), never here.
 *
 * Never "flag", "returned" or "rejected", never "mark", "grade" or "score",
 * and never a word saying a tool found anything in somebody's writing: a
 * person read the work and decided, and the reason is said as theirs. Days
 * as "Thu 3 Dec", times as "2:40pm", in London. Pure.
 */

// ---------------------------------------------------------------------------
// Who asked, and why
// ---------------------------------------------------------------------------

/** The reason, as the clause that ends "asked you … to write this again". "Something else" has none. */
export const ASK_REASON_CLAUSE: Record<AskReason, string> = {
  question: "because it doesn’t answer the question",
  "own-work": "because it doesn’t read as your own work",
  readings: "because it doesn’t show you’ve done the readings",
  other: "",
};

/** ", because …", or nothing. */
export function reasonClauseWords(why: AskReason): string {
  const clause = ASK_REASON_CLAUSE[why];
  return clause ? `, ${clause}` : "";
}

/** What the person reads for somebody on the team whose name is not on record. */
export const SOMEBODY_ON_THE_TEAM = "Somebody on the team";

/** As what they asked, after their name: "who leads the course". */
const PART_WORDS: Record<AskerRole, string> = {
  lead: "who leads the course",
  facilitator: "your group’s facilitator",
  admin: "from NAISI’s team",
};

/** "Odile, who leads the course," or, with no name on record, "Somebody on the team". */
export function askerWords(ask: Pick<PersonAsk, "askerName" | "part">): string {
  return ask.askerName ? `${ask.askerName}, ${PART_WORDS[ask.part]},` : SOMEBODY_ON_THE_TEAM;
}

/** "Odile, who leads the course, asked you on Wed 2 Dec to write this again, because it doesn’t answer the question." */
export function askedLineWords(ask: Pick<PersonAsk, "askerName" | "part" | "at" | "why">): string {
  return `${askerWords(ask)} asked you on ${londonDayLabel(ask.at)} to write this again${reasonClauseWords(ask.why)}.`;
}

/** "What Odile would like to see". */
export function wantedHeadingWords(firstName: string | null): string {
  return firstName ? `What ${firstName} would like to see` : "What the team would like to see";
}

/** A London day key as the house says it: "Thu 3 Dec". */
export function wantedDayWords(wantedBy: string): string {
  return londonDayLabel(dayKeyInstant(wantedBy));
}

/** "New version by Thu 3 Dec". */
export function newVersionByWords(wantedBy: string): string {
  return `New version by ${wantedDayWords(wantedBy)}`;
}

// ---------------------------------------------------------------------------
// The person's card
// ---------------------------------------------------------------------------

/** "Your written answer", "Your task: Find a timetable", "Your link: Your map". */
export function pieceTitleWords(kind: HandedInKind, title: string): string {
  const named = title.trim();
  if (kind === "answer") return "Your written answer";
  if (kind === "task") return named ? `Your task: ${named}` : "Your task";
  return named ? `Your link: ${named}` : "Your link";
}

export const WRITE_A_NEW_VERSION = "Write a new version";

/** Drawn only while the reminders' job is running now (`jobRunsNow`) and a reminder is still to come. */
export const REMINDED_ONCE = "We’ll remind you once, the day before.";

/** Above the version asked about. */
export function earlierHeadingWords(kind: HandedInKind): string {
  return kind === "linkBox" ? "Your earlier link" : "Your earlier answer";
}

/** "Sent Tue 1 Dec, 3:05pm. It’s kept.", or "It’s kept." with no time on record. */
export function sentAndKeptWords(at: Date | null): string {
  return at ? `Sent ${londonDayLabel(at)}, ${londonClockLabel(at)}. It’s kept.` : "It’s kept.";
}

/**
 * "Only you, your group’s facilitators, Odile and NAISI’s admins can see this."
 * For a facilitator's own work (`ownWork`), which only the course's leads and
 * the admins read: "Only you, Odile and NAISI’s admins can see this." (with no
 * lead: "Only you and NAISI’s admins can see this."), naming nobody who does
 * not read it. Every lead is named, the lead first ("Only you, Odile, Pim and
 * NAISI’s admins can see this."); one lead, and none, read as above.
 */
export function whoCanSeeWords(leadName: LeadNames, { ownWork = false }: { ownWork?: boolean } = {}): string {
  const leads = leadNamesOf(leadName);
  if (ownWork) return `Only ${leadsInWords(["you", ...leads, "NAISI’s admins"])} can see this.`;
  return `Only ${leadsInWords(["you", "your group’s facilitators", ...leads, "NAISI’s admins"])} can see this.`;
}

export const NOT_SURE_WHATS_WANTED = "Not sure what’s wanted?";
export const ASK_THE_TEAM = "Ask the team";

export const NEW_VERSION_SENT = "New version sent, waiting to be read";

/** "Sent Wed 2 Dec, 2:40pm." */
export function sentAtWords(at: Date): string {
  return `Sent ${londonDayLabel(at)}, ${londonClockLabel(at)}.`;
}

export const CHANGE_UNTIL_READ = "You can change it until somebody reads it.";
export const OPEN_YOUR_NEW_VERSION = "Open your new version";
export const READ_THANK_YOU = "Read: thank you";

/** "Odile read your new version on Fri 4 Dec, and there’s nothing more to do." */
export function readByWords(name: string | null, day: string): string {
  return `${name ?? SOMEBODY_ON_THE_TEAM} read your new version on ${day}, and there’s nothing more to do.`;
}

export const OPEN_BOTH_VERSIONS = "Open both versions";
export const YOUR_NEW_VERSION = "Your new version";

/** A person route's refusal once the new version is read. */
export const READ_SINCE_LOCKED = "This has been read since you sent your new version, so it can’t be changed now.";

// ---------------------------------------------------------------------------
// The staff's refusals
// ---------------------------------------------------------------------------

/** "This has been asked for again three times. Talk to Odile instead." */
export function askedThreeTimesWords(firstName: string): string {
  return `This has been asked for again three times. Talk to ${firstName || "them"} instead.`;
}

export const NOT_HANDED_IN = "It isn’t handed in yet, so there’s nothing to ask for again.";
export const ALREADY_ASKED = "It’s already been asked for again, and nothing new is in yet.";
export const CHOOSE_A_DAY = "Choose a day from tomorrow, up to four weeks ahead.";
export const SAY_WHATS_WANTED = "Say what you’d like to see.";

/** "You’ve asked for 30 pieces again today. Try again tomorrow." */
export function askedTooManyTodayWords(limit: number): string {
  return `You’ve asked for ${limit} pieces again today. Try again tomorrow.`;
}

export const ASK_AGAIN_INTAKE_ONLY = "Asking for a piece again is kept on a course’s new pages only.";
export const SAY_WHICH_PIECE = "Say whose work it is, which week and which piece, why, what you’d like to see and by when.";
export const ASK_NOT_SAVED = "That wasn’t saved. Try again.";

// ---------------------------------------------------------------------------
// The emails
// ---------------------------------------------------------------------------

/** The piece as an email names it: "written answer", "task “Find a timetable”", "link “Your map”". */
export function pieceNounWords(kind: HandedInKind, title: string): string {
  const named = title.trim();
  if (kind === "answer") return "written answer";
  if (kind === "task") return named ? `task “${named}”` : "task";
  return named ? `link “${named}”` : "link";
}

/** The ask's email, every line of it. */
export type AskEmailWords = {
  subject: string;
  lead: string;
  wantedHeading: string;
  wanted: string;
  byDay: string;
  buttonLabel: string;
  kept: string;
};

/**
 * THE ASK'S EMAIL, to the person alone (transactional: about their own work).
 * For a facilitator's own work (`readers.ownWork`) its line of who can see it
 * names the same people as the card: the person, every lead of the course
 * (`readers.leadName`) and the admins.
 */
export function askEmailWords(
  ask: PersonAsk,
  piece: { title: string; weekNumber: number },
  readers: { ownWork: boolean; leadName: LeadNames } = { ownWork: false, leadName: null },
): AskEmailWords {
  const noun = pieceNounWords(ask.kind, piece.title);
  const who = ask.askerName ? `${ask.askerName}, ${PART_WORDS[ask.part]},` : SOMEBODY_ON_THE_TEAM;
  return {
    subject: `Week ${piece.weekNumber}: please write your ${noun} again`,
    lead: `${who} has asked you to write your ${noun} for week ${piece.weekNumber} again${reasonClauseWords(ask.why)}.`,
    wantedHeading: `${wantedHeadingWords(ask.askerFirstName)}:`,
    wanted: ask.wanted,
    byDay: `Please send a new version by ${wantedDayWords(ask.wantedBy)}.`,
    buttonLabel: `Open week ${piece.weekNumber}`,
    kept: readers.ownWork
      ? `Your earlier version is kept. ${whoCanSeeWords(readers.leadName, { ownWork: true })}`
      : "Your earlier version is kept. Only you, the people running your group and NAISI’s admins can see this.",
  };
}

/** The one reminder, every line of it. */
export type ReminderEmailWords = { subject: string; lead: string; buttonLabel: string };

/** THE ONE REMINDER, the day before the day wanted (a notice: part of running the programme). */
export function reminderEmailWords(ask: PersonAsk, piece: { title: string; weekNumber: number }): ReminderEmailWords {
  const noun = pieceNounWords(ask.kind, piece.title);
  return {
    subject: `Tomorrow: your new version of week ${piece.weekNumber}’s ${noun}`,
    lead: `${ask.askerName ?? SOMEBODY_ON_THE_TEAM} asked you on ${londonDayLabel(ask.at)} to write your ${noun} for week ${piece.weekNumber} again, and would like the new version by tomorrow, ${wantedDayWords(ask.wantedBy)}.`,
    buttonLabel: `Open week ${piece.weekNumber}`,
  };
}
