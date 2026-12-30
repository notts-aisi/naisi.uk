import { leadNamesOf, leadsAndAdminsWords, leadsInWords, leadsOrTheAdminsWords, type LeadNames } from "@/lib/courses/leadNames";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import type { HowWord } from "@/lib/firestore/courseSessionReports";

/**
 * THE WORDS OF A SESSION REPORT: the facilitator's page that writes one, the
 * route's refusals and the lead's page that reads them. The Surveys tab's
 * Overview counts them in its own words (`LEAD_OVERVIEW_WORDS` and the
 * functions beside it in `src/lib/surveys/words.ts`).
 *
 * Every name, week, day and time is a slot the caller fills from a record.
 * Times go through the house clock (`londonClockLabel`), never a stored wall
 * clock. No pronoun is guessed: a person is named. No sentence carries a dash
 * of either kind. Pure, with one import of the house date words, so the
 * server pages, the form in the browser and the tests read the same
 * sentences.
 */

export const REPORT_WORDS = {
  /** The phone bar's title. */
  barTitle: "Session report",
  /**
   * Beside the register's check-in, the way on to the report on its session:
   * from the session's start, whether or not the register is finished.
   */
  next: "Next: two minutes on how it went.",
  /** Set in capitals by the page's style. */
  eyebrow: "After the register · 2 minutes",
  how: "How did the session go?",
  howLow: "Badly",
  howHigh: "Really well",
  wentWell: "What went well?",
  didnt: "What didn’t?",
  unclear: "What seemed unclear to the group?",
  somethingElse: "Something else",
  engaged: "Who engaged well?",
  notRead: "Did anyone seem not to have done the readings?",
  needsHand: "Anyone who might need a hand?",
  optional: "Optional",
  send: "Send report",
  sending: "Sending…",
  sent: "Report sent.",
  failed: "Your report wasn’t sent. Check your connection and try again.",
  /** Under the people questions, before anybody is down as here. */
  nobodyHere: "Nobody is down as here on this session’s register yet.",
  /**
   * Over the people down as here, while the session's register is not
   * finished: the list is the register as it stood when the page opened.
   */
  hereSoFar: "This is who’s down as here on this session’s register so far.",
  /** Under "Anyone who might need a hand?" with nobody on the register. */
  nobodyInGroup: "Nobody in the group is on the register yet.",
  /** Before the group's first session has started. */
  nothingYet: "Reports open when the group’s first session starts.",
  /** The closed page's heading over the report its writer sent. */
  whatYouSent: "What you sent",
  /** The closed page with no report from its writer. */
  noneSent: "You didn’t send a report on this session.",
} as const;

/** The words the report's questions are asked in: every one an admin may reword on Run NAISI › Surveys › Question sets. */
export type ReportQuestionWords = Record<
  "how" | "howLow" | "howHigh" | "wentWell" | "didnt" | "unclear" | "somethingElse" | "engaged" | "notRead" | "needsHand",
  string
>;

/**
 * The questions' words as this file writes them. The form asks in a question
 * set's words where an admin changed them (`sessionReportWordsWith` in
 * `src/lib/surveys/questionSets.ts`), and these everywhere else. "Anything
 * for Claudia or the admins?" is not among them: it names the programme's
 * lead (`forLeadLabel`).
 */
export const REPORT_QUESTION_WORDS: ReportQuestionWords = {
  how: REPORT_WORDS.how,
  howLow: REPORT_WORDS.howLow,
  howHigh: REPORT_WORDS.howHigh,
  wentWell: REPORT_WORDS.wentWell,
  didnt: REPORT_WORDS.didnt,
  unclear: REPORT_WORDS.unclear,
  somethingElse: REPORT_WORDS.somethingElse,
  engaged: REPORT_WORDS.engaged,
  notRead: REPORT_WORDS.notRead,
  needsHand: REPORT_WORDS.needsHand,
};

/** "Week 3", or "Week 3, session 2" for a week's second meeting. */
export function sessionName(weekNumber: number, occurrence = 1): string {
  return occurrence > 1 ? `Week ${weekNumber}, session ${occurrence}` : `Week ${weekNumber}`;
}

/** The page's heading: "How did week 3 go?". */
export function reportTitle(weekNumber: number, occurrence = 1): string {
  return `How did ${lowerFirst(sessionName(weekNumber, occurrence))} go?`;
}

/**
 * The line under the heading: "Group C, Wed 18 Nov. Claudia and admins read
 * this. Nobody in the group does on the site, though anyone can ask for
 * what’s written about them." Every lead where an intake has co-leads
 * ("Claudia, Tess and admins read this."); admins alone when the run has no lead.
 */
export function reportIntro(groupName: string, day: string, leadFirstName: LeadNames): string {
  const where = [groupName.trim() || "Your group", day].filter(Boolean).join(", ");
  const readers = leadNamesOf(leadFirstName).length > 0 ? `${leadsAndAdminsWords(leadFirstName)} read this.` : "Admins read this.";
  return `${where}. ${readers} Nobody in the group does on the site, though anyone can ask for what’s written about them.`;
}

/** "What made Aisha stand out?" */
export function standOutLabel(firstName: string): string {
  return `What made ${firstName.trim() || "them"} stand out?`;
}

/** "A word about Leo" */
export function aWordAboutLabel(firstName: string): string {
  return `A word about ${firstName.trim() || "them"}`;
}

/**
 * "Anything for Claudia or the admins?", "Anything for Claudia, Tess or the
 * admins?" where an intake has co-leads, or "Anything for the admins?" when
 * the run has no lead.
 */
export function forLeadLabel(leadFirstName: LeadNames): string {
  return `Anything for ${leadsOrTheAdminsWords(leadFirstName)}?`;
}

/** "Wed 18 Nov at 6pm". */
function at(instant: Date): string {
  return `${londonDayLabel(instant)} at ${londonClockLabel(instant)}`;
}

/** "Sent Wed 18 Nov at 8:14pm." */
export function sentLine(sentAt: Date): string {
  return `Sent ${at(sentAt)}.`;
}

/**
 * How long the report can still be changed: until the group's next session
 * starts ("You can change it until week 4 starts, Tue 24 Nov at 6pm."), or,
 * after the group's last session, until the day a week on.
 */
export function changeUntilLine(closesAt: Date, nextWeekNumber: number | null): string {
  return nextWeekNumber !== null
    ? `You can change it until week ${nextWeekNumber} starts, ${at(closesAt)}.`
    : `You can change it until ${at(closesAt)}.`;
}

/** "Week 4’s report opens when the session starts, Tue 24 Nov at 6pm." */
export function opensLine(weekNumber: number, occurrence: number, opensAt: Date): string {
  return `${sessionName(weekNumber, occurrence)}’s report opens when the session starts, ${at(opensAt)}.`;
}

/** "Week 3’s report closed when week 4 started, Tue 24 Nov at 6pm." */
export function closedLine(weekNumber: number, occurrence: number, closesAt: Date, nextWeekNumber: number | null): string {
  const name = sessionName(weekNumber, occurrence);
  return nextWeekNumber !== null
    ? `${name}’s report closed when week ${nextWeekNumber} started, ${at(closesAt)}.`
    : `${name}’s report closed ${at(closesAt)}, a week after the session.`;
}

/** A session that was called off, or the register says did not happen: no report. */
export function noReportLine(weekNumber: number, occurrence: number): string {
  return `${sessionName(weekNumber, occurrence)} didn’t happen, so it has no report.`;
}

/** A session with no day or time yet: its report cannot open. */
export function undatedLine(weekNumber: number, occurrence: number): string {
  return `${sessionName(weekNumber, occurrence)} has no day and time yet, so its report can’t open.`;
}

// ---------------------------------------------------------------------------
// The route's refusals: sentences a person can act on
// ---------------------------------------------------------------------------

export const REPORT_REFUSAL = {
  body: "That report couldn’t be read. Reload the page and send it again.",
  session: "That report doesn’t name one of the group’s sessions.",
  how: "Pick how the session went, from 1 to 5, before you send it.",
  /** An admin who facilitates no live group here. */
  notYours: "Session reports are written by the group’s facilitators, each their own.",
  pickedCame: "Somebody you picked isn’t down as here on the register any more. Reload the page to see who is.",
  pickedGroup: "Somebody you picked isn’t in the group any more. Reload the page to see who is.",
  parts: "The week’s parts have changed since the page opened. Reload the page and tick them again.",
  /** A report in two parts sent without how it went. */
  howWord: "Pick how it went before you send it.",
  /** Part one names somebody the register no longer has down as having come. */
  mentionedCame: "Somebody you mentioned isn’t down as having come on the register any more. Reload the page to see who is.",
  /** The eight questions sent to a course whose report is in two parts. */
  twoParts: "This course’s report is in two parts now. Reload the page to see them.",
  /** Part one from a writer who may not note people. */
  noNotes: "Notes about people after a session are written by the group’s facilitators.",
} as const;

/** "What went well is too long: keep it to 2,000 characters." */
export function tooLongWords(what: string, limit: number): string {
  return `${what} is too long: keep it to ${new Intl.NumberFormat("en-GB").format(limit)} characters.`;
}

/** What each free-text answer is called in a refusal. */
export const ANSWER_NAMES = {
  wentWell: "What went well",
  didnt: "What didn’t go well",
  forLead: "Your note for the lead and admins",
  aboutOne: "What you wrote about somebody you picked",
  mention: "Your note about somebody you mentioned",
  shouldKnow: "What you wrote for the lead and admins",
  handNote: "What would help",
} as const;

// ---------------------------------------------------------------------------
// A report in two parts, on a course an intake names
// ---------------------------------------------------------------------------

/**
 * THE FACILITATOR'S REPORT IN TWO PARTS: "Anybody to mention?", then three
 * questions. Every sentence that says who reads what, or what happens next,
 * is built here once.
 */
export const TWO_PART_WORDS = {
  step: "Report",
  partOne: "Part 1 of 2",
  partTwo: "Part 2 of 2",
  aboutTwoMinutes: "About two minutes",
  mentionTitle: "Anybody to mention?",
  nobody: "Nobody this week",
  addNote: "Add a note",
  noteLabel: "A note, if it helps",
  online: "Online",
  /** Under the people, by the notes. */
  writeWhatYouSaw: "Write what you saw. People can ask to see what NAISI holds about them, so leave out anything about their health.",
  saveAndGo: "Save and go to the questions",
  saving: "Saving…",
  saveFailed: "That wasn’t saved. Check your connection and try again.",
  clearIt: "Clear it",
  keepIt: "Keep it",
  howTitle: "How did it go?",
  handTitle: "Do you want a hand with anything?",
  handNo: "No, all fine",
  handYes: "Yes, please",
  handNoteLabel: "What would help?",
  send: "Send my report",
  sending: "Sending…",
  backToPeople: "Back to part 1",
} as const;

/** "Really well", "Well", "Mixed", "Hard going": the answers to "How did it go?", by their stored ids. */
export const HOW_WORD_LABELS: Record<HowWord, string> = {
  "really-well": "Really well",
  well: "Well",
  mixed: "Mixed",
  "hard-going": "Hard going",
};

/** "Odile and Bastian", or "Odile, Bastian and Marit". */
function andList(names: readonly string[]): string {
  const kept = names.map((name) => name.trim()).filter(Boolean);
  return kept.length <= 1 ? (kept[0] ?? "") : `${kept.slice(0, -1).join(", ")} and ${kept[kept.length - 1]}`;
}

/**
 * "{lead} and the admins read this.", every lead who stands named (an
 * intake's co-leads after the lead, "{lead}, {co-lead} and the admins read
 * this."); "The admins read this." with no lead.
 */
function readersOfReportWords(leadFirstNames: LeadNames): string {
  const names = leadNamesOf(leadFirstNames);
  return names.length > 0 ? `${leadsInWords([...names, "the admins"])} read this.` : "The admins read this.";
}

/** Over part one: who reads the notes, and that the person and their group are not told. */
export function mentionReadersLine(leadFirstNames: LeadNames): string {
  return `${readersOfReportWords(leadFirstNames)} The person isn’t told, and neither is the rest of the group.`;
}

/** Under part two: who reads it, that the group doesn't, and that nobody is emailed. */
export function questionsReadersLine(leadFirstNames: LeadNames): string {
  return `${readersOfReportWords(leadFirstNames)} Your group doesn’t. Nobody is emailed.`;
}

/**
 * "Anything Odile should know?", with every lead who stands named (an
 * intake's co-leads after the lead, joined as the helper joins them), or
 * "Anything the admins should know?" with no lead.
 */
export function shouldKnowLabel(leadFirstNames: LeadNames): string {
  const leads = leadsInWords(leadFirstNames);
  return leads ? `Anything ${leads} should know?` : "Anything the admins should know?";
}

/** Beside a visitor: "From Lakeside", the group they belong to that week. */
export function fromGroupWords(groupName: string): string {
  return `From ${groupName.trim() || "another group"}`;
}

/** Under the people: who is listed, and who the register says wasn't here. */
export function onlyCameLine(notHere: readonly string[]): string {
  const named = notHere.map((name) => name.trim()).filter(Boolean);
  if (named.length === 0) return "Only people who came are listed.";
  return `Only people who came are listed. ${andList(named)} ${named.length === 1 ? "wasn’t" : "weren’t"} here.`;
}

/** The ask before "Nobody this week" clears what was chosen: "Clear what you chose for Odile and Bastian?" */
export function clearAskWords(names: readonly string[]): string {
  return `Clear what you chose for ${andList(names) || "them"}?`;
}

/** Over "Send my report": "Send it and you’re all done for week 3". */
export function sendItLine(weekNumber: number): string {
  return `Send it and you’re all done for week ${weekNumber}`;
}

/** Once sent: "All done for week 3". */
export function allDoneLine(weekNumber: number): string {
  return `All done for week ${weekNumber}`;
}

/**
 * How long a report in two parts can be changed: "You can change it until
 * week 4’s session, Tue 24 Nov at 6pm.", or, after the group's last session,
 * until the day a week on.
 */
export function changeUntilSessionLine(closesAt: Date, nextWeekNumber: number | null): string {
  return nextWeekNumber !== null
    ? `You can change it until week ${nextWeekNumber}’s session, ${at(closesAt)}.`
    : `You can change it until ${at(closesAt)}.`;
}

/** "Week 4’s report opens when the session starts." */
export function notOpenRefusal(weekNumber: number, occurrence: number): string {
  return `${sessionName(weekNumber, occurrence)}’s report opens when the session starts.`;
}

/** "Week 3’s report has closed: it could be changed until week 4 started." */
export function closedRefusal(weekNumber: number, occurrence: number, nextWeekNumber: number | null): string {
  const name = sessionName(weekNumber, occurrence);
  return nextWeekNumber !== null
    ? `${name}’s report has closed: it could be changed until week ${nextWeekNumber} started.`
    : `${name}’s report has closed: it could be changed for a week after the session.`;
}

// ---------------------------------------------------------------------------
// The lead's page
// ---------------------------------------------------------------------------

/**
 * The anchor of one report on the programme's reports page, from the
 * report's id, so a page can link to that one report:
 * `.../surveys/reports#${reportAnchorId(id)}`. Anything an id could hold
 * beyond letters, digits, `_` and `-` is made `-`.
 */
export function reportAnchorId(reportId: string): string {
  return `report-${reportId.replace(/[^A-Za-z0-9_-]/g, "-")}`;
}

export const RUN_REPORTS_WORDS = {
  title: "Session reports",
  line:
    "What each group’s facilitators reported after each session, with names. Only the programme’s lead and admins read these: " +
    "nobody in a group does on the site, though anyone can ask for what’s written about them.",
  none: "No facilitator has sent a report yet.",
  /** The writer of a report whose account was deleted. */
  writerGone: "A former facilitator",
  how: "How it went",
  wentWell: "What went well",
  didnt: "What didn’t",
  unclear: "What seemed unclear",
  engaged: "Engaged well",
  notRead: "Seemed not to have done the readings",
  needsHand: "Might need a hand",
  forLead: "For the lead and admins",
  /** A report in two parts: "Yes, please" to "Do you want a hand with anything?", with what would help. */
  handAsked: "Asked for a hand",
  /** A report in two parts: the facilitator's notes about the people who came, one line a person. */
  mentioned: "Notes about people",
  /** A part the report ticked that the week no longer names. */
  partGone: "A part since taken out of the week",
  refusalTitle: "Only the programme’s lead and admins can read session reports",
  refusalBody: "Session reports name the people in each group, so only the programme’s lead or an admin can open them.",
  refusalAction: "Go to applications",
} as const;

/** "4 of 5". */
export function howWords(how: number): string {
  return `${how} of 5`;
}

/** "Sent Wed 18 Nov at 8:14pm", or "Sent Wed 18 Nov at 8:14pm, changed Thu 19 Nov at 9am". */
export function sentWords(sentAt: Date | null, updatedAt: Date | null): string {
  if (!sentAt) return "";
  const first = `Sent ${at(sentAt)}`;
  return updatedAt && updatedAt.getTime() - sentAt.getTime() >= 60_000 ? `${first}, changed ${at(updatedAt)}` : first;
}

// ---------------------------------------------------------------------------
// Beside a written answer: what the week's reports say about its writer
// ---------------------------------------------------------------------------

/**
 * The card beside a written answer in the reading view (`./beside.ts`). Each
 * line is named as the lead's page names its answer
 * (`RUN_REPORTS_WORDS.engaged`, `notRead`, `needsHand`), so the two pages
 * say one thing.
 */
export const BESIDE_WORDS = {
  /** The title for the programme's lead and admins, who read every report. */
  every: "From the session reports",
  /** The title for a facilitator, beside the lines of the report they wrote. */
  own: "From your session report",
  /** The same, for a week whose two sessions they each wrote a report on. */
  ownMany: "From your session reports",
  /** Who wrote a report, when the reader did, on the lead's and admins' card. */
  you: "You",
} as const;

/** The card's title: "From the session reports", or the facilitator's own. */
export function besideTitleWords(whose: "every" | "own", reports: number): string {
  if (whose === "every") return BESIDE_WORDS.every;
  return reports > 1 ? BESIDE_WORDS.ownMany : BESIDE_WORDS.own;
}

/** "Not shown to Chloe", the chip beside the card's title. */
export function besideNotShownWords(firstName: string): string {
  return `Not shown to ${firstName.trim() || "the person whose answer it is"}`;
}

/** "Session 2", which of a week's sessions a report is on, for a week that met more than once. */
export function besideSessionWords(occurrence: number): string {
  return `Session ${occurrence}`;
}

function lowerFirst(textValue: string): string {
  return textValue ? `${textValue.charAt(0).toLowerCase()}${textValue.slice(1)}` : textValue;
}
