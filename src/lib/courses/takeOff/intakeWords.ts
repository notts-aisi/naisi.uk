/**
 * TAKING SOMEBODY OFF AN INTAKE'S COURSE: every sentence the one dialog adds
 * for a run an intake of a per-course term names, the request it sends, and
 * the lines its History row and the person's page carry. The route builds
 * them from what it read (`POST
 * /api/courses/runs/[runId]/enrolments/[uid]/remove`, with
 * `./words.ts` for what both kinds of run share), so the sheet prints what
 * the route says and nothing it worked out itself.
 *
 * A combined form's run never reaches this file: its question, its emails
 * and its refusals are `./words.ts` alone, as they always were.
 *
 * THE TEAM'S REASON is read by admins and the course's lead, never sent to
 * the person and never in a facilitator's email. The line typed for the
 * person goes in their email alone. Neither is in any sentence here.
 *
 * Pure: no reads, no clock. Client safe.
 */

/** One line of typed text, or "". */
function line(value: string | null | undefined): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** "Ana Costa", "Ana Costa and Ben Carter", "Ana Costa, Ben Carter and Ola Reid". */
function andList(items: readonly string[]): string {
  const clean = items.map(line).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")} and ${clean[clean.length - 1]}`;
}

/** "Group C’s". */
function possessive(name: string): string {
  return `${line(name)}’s`;
}

const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** "Three questions", or "11 questions". */
function questionsCount(n: number): string {
  const count = NUMBER_WORDS[n] ?? String(n);
  return `${count} ${n === 1 ? "question" : "questions"}`;
}

/** "about a minute", "about 3 minutes". */
function minutesCount(n: number): string {
  return n === 1 ? "about a minute" : `about ${n} minutes`;
}

// ---------------------------------------------------------------------------
// The request
// ---------------------------------------------------------------------------

/** Which it is: they asked to leave, or the team is taking them off. */
export const TAKE_OFF_HOWS = ["left", "taken-off"] as const;
export type TakeOffHow = (typeof TAKE_OFF_HOWS)[number];

/** The two kinds of flag the dialog sets; "No flag" is no `flag` in the request at all. */
export const TAKE_OFF_FLAG_KINDS = ["deprioritise", "record"] as const;
export type TakeOffFlagKind = (typeof TAKE_OFF_FLAG_KINDS)[number];

/**
 * The owner's quiet line by every box where staff write about a person, the
 * kit's `WRITE_AS_IF_READ` (`src/components/ui/MayReadLine.tsx`) word for
 * word: said here too because the sheet draws only what the route hands it,
 * and its suites load no stylesheet beyond today's (the suite holds the two
 * equal).
 */
export const MAY_READ = "Write this as if the person may read it.";

/** What marks the flag's part as an admin's, the kit's `AdminsOnly` words. */
export const ADMINS_ONLY = "Admins only";

/** The team's reason: one line, needed, kept on the course's History row (its field's own limit). */
export const TEAM_REASON_LIMIT = 300;

/** A flag's own reason, when the admin writes a different one: the flags' own limit. */
export const FLAG_REASON_LIMIT = 500;

/** What an intake's press adds to the request, as the route reads it. */
export type IntakePress = {
  how: TakeOffHow;
  reason: string;
  /** Send the leaving survey. */
  survey: boolean;
  /** An admin's flag, or null for "No flag". `reason` null copies the team's. */
  flag: { kind: TakeOffFlagKind; lookAgainOn: string; reason: string | null } | null;
};

/** The refusals of an intake's press, said before anything is read about the person. */
export const INTAKE_REFUSAL = {
  how: "Choose whether they’ve left or you’re taking them off.",
  reason: "Give a reason for the team: what happened, in a sentence or two.",
  reasonLong: `Keep the reason for the team to ${TEAM_REASON_LIMIT} characters or fewer.`,
  survey: "Choose whether to send the leaving survey.",
  flag: "Choose what the flag says, and the day to look at it again.",
  flagKind: "Choose what the flag says: Deprioritise or For the record.",
  flagReasonLong: `Keep the flag’s reason to ${FLAG_REASON_LIMIT} characters or fewer.`,
  /** b6's own sentence: a flag is an admin's alone. */
  flagAdmin: "Only an admin can read or change flags.",
  /** b6's own sentence: never on the admin's own record. */
  flagOwn: "You cannot flag your own account. Ask another admin.",
  /** 409: the survey closed between the question and the press. */
  surveyShut: "There’s no leaving survey open on this course now, so nothing was changed. Check it, then press again.",
} as const;

/**
 * The team's reason as stored: control characters and runs of spaces become
 * one space, trimmed. Null when there is none; the route refuses one over the
 * limit rather than cutting it.
 */
export function cleanTeamReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
  return value || null;
}

// ---------------------------------------------------------------------------
// The question
// ---------------------------------------------------------------------------

/** What the dialog says, as the route read it. */
export type IntakeTakeOffFacts = {
  /** The name they go by. */
  firstName: string;
  /** The group their seat is in, or null for none. */
  groupName: string | null;
  /** The week of the group's first session whose register holds no saved mark for them (`registerWeek`), or null. */
  registerWeek: number | null;
  /** They have an address, so are emailed. */
  personEmailed: boolean;
  /** Their group's facilitators who are emailed, by full name and the name each goes by. */
  facilitators: ReadonlyArray<{ name: string; firstName: string }>;
  /** Every one of the group's facilitators is among them. */
  allFacilitators: boolean;
  /** Each visit still to come that is called off with its host's facilitators emailed. */
  visits: ReadonlyArray<{ hostName: string; weekNumber: number; emails: number }>;
};

/** One of the two first choices: "Jack has left" with "Jack’s choice". */
export type HowChoice = { value: TakeOffHow; label: string; note: string };

/** The leaving survey's part: open, or shut with the line that says why. */
export type SurveyPart = {
  legend: string;
  /** Whether "Send the leaving survey" can be chosen. */
  open: boolean;
  send: { label: string; note: string | null };
  dont: { label: string };
  /** Why it cannot be sent, or null while it can. */
  shut: string | null;
};

/** For admins only: the flag. Absent from anybody else's question. */
export type FlagPart = {
  heading: string;
  /** "Admins only", beside the heading. */
  adminsOnly: string;
  kinds: ReadonlyArray<{ value: TakeOffFlagKind | "none"; label: string; note: string | null }>;
  lookAgainLabel: string;
  /** The day it is looked at again unless changed, "YYYY-MM-DD": a term ahead. */
  lookAgainOn: string;
  copies: string;
  different: string;
  differentLabel: string;
  personal: string;
  /** The quiet line by the flag's own reason box. */
  mayRead: string;
  limit: number;
};

/** Everything an intake's dialog adds to the shared question (`TakeOffSheet` in `./words.ts`). */
export type IntakeSheet = {
  choices: HowChoice[];
  happensTitle: string;
  happens: string[];
  toldTitle: string;
  told: string;
  /** The box for a line to the person, or null when they are not emailed. */
  box: { label: string; hint: string } | null;
  /** The team's reason: its label, its hint, the quiet line by it, its limit. */
  reason: { label: string; hint: string; mayRead: string; limit: number };
  survey: SurveyPart;
  /** "Keep Jack on". */
  keep: string;
  /** An admin's alone; absent for anybody else. */
  flag?: FlagPart;
};

/** "Jack has left" (their choice) and "We’re taking Jack off" (ours). */
export function howChoices(firstName: string): HowChoice[] {
  const first = line(firstName) || "They";
  return [
    { value: "left", label: `${first} has left`, note: `${first}’s choice` },
    { value: "taken-off", label: `We’re taking ${first} off`, note: "Our choice" },
  ];
}

/**
 * What happens, a line each: "The place ends now and is free again." "Jack
 * leaves Group E, and its registers from week 5." "Sessions and work so far
 * are kept." With no register week left the register part goes; with no
 * group the person is in none and only their work is kept.
 */
export function happensWords(facts: Pick<IntakeTakeOffFacts, "firstName" | "groupName" | "registerWeek">): string[] {
  const first = line(facts.firstName) || "They";
  const group = line(facts.groupName);
  if (!group) return ["The place ends now and is free again.", `${first} isn’t in a group.`, "Work so far is kept."];
  return [
    "The place ends now and is free again.",
    facts.registerWeek !== null ? `${first} leaves ${group}, and its registers from week ${facts.registerWeek}.` : `${first} leaves ${group}.`,
    "Sessions and work so far are kept.",
  ];
}

/**
 * Who is told: "Jack, and Ana Costa, who runs Group E. Ana’s email doesn’t
 * say why." Several facilitators run it together; one of several who is
 * emailed (the presser, or one with no address, is not) "helps run" it. Each
 * visit called off adds its host's sentence. Somebody with no address is
 * said to be told nothing; nobody at all is "Nobody is emailed."
 */
export function toldWords(facts: IntakeTakeOffFacts): string {
  const first = line(facts.firstName) || "They";
  const group = line(facts.groupName) || "their group";
  const names = facts.facilitators.map((each) => line(each.name) || line(each.firstName)).filter(Boolean);
  const runs =
    names.length === 0
      ? ""
      : facts.allFacilitators
        ? `who ${names.length === 1 ? "runs" : "run"} ${group}`
        : `who ${names.length === 1 ? "helps" : "help"} run ${group}`;
  const facilitatorsSay =
    names.length === 0
      ? ""
      : names.length === 1
        ? `${possessive(line(facts.facilitators[0].firstName) || names[0])} email doesn’t say why.`
        : "Their emails don’t say why.";
  const visits = facts.visits
    .filter((visit) => visit.emails > 0)
    .map(
      (visit) =>
        `${possessive(line(visit.hostName) || "Untitled group")} ${visit.emails === 1 ? "facilitator is" : "facilitators are"} told ${possessive(first)} week ${visit.weekNumber} visit is off.`,
    );
  const parts: string[] = [];
  if (facts.personEmailed && names.length > 0) parts.push(`${first}, and ${andList(names)}, ${runs}.`, facilitatorsSay);
  else if (facts.personEmailed) parts.push(visits.length > 0 ? `${first}.` : `Only ${first}.`);
  else if (names.length > 0) parts.push(`${andList(names)}, ${runs}.`, facilitatorsSay, `${first} has no email address on file, so isn’t told.`);
  else if (visits.length === 0) parts.push(`Nobody is emailed: ${first} has no email address on file.`);
  else parts.push(`${first} has no email address on file, so isn’t told.`);
  return [...parts, ...visits].join(" ");
}

/** The leaving survey's part, open (with its size) or shut (with why). */
export function surveyPart(input: { firstName: string; survey: { questions: number; minutes: number } | null; personEmailed: boolean }): SurveyPart {
  const first = line(input.firstName) || "them";
  const base = { legend: `Ask ${first} about it?`, dont: { label: "Don’t send it" } };
  if (!input.survey) {
    return { ...base, open: false, send: { label: "Send the leaving survey", note: null }, shut: "There’s no leaving survey open on this course, so none can be sent." };
  }
  if (!input.personEmailed) {
    return { ...base, open: false, send: { label: "Send the leaving survey", note: null }, shut: `${first} has no email address on file, so the leaving survey can’t be sent.` };
  }
  return {
    ...base,
    open: true,
    send: {
      label: "Send the leaving survey",
      note: `${questionsCount(input.survey.questions)}, ${minutesCount(input.survey.minutes)}. The link goes in ${possessive(first)} email.`,
    },
    shut: null,
  };
}

/** For admins only: the flag's part. `leadFirstName` is null with no lead on the course (or the admin pressing leads it). */
export function flagPart(input: { firstName: string; leadFirstName: string | null; lookAgainOn: string }): FlagPart {
  const first = line(input.firstName) || "them";
  const lead = line(input.leadFirstName);
  return {
    heading: "For next time",
    adminsOnly: ADMINS_ONLY,
    kinds: [
      { value: "deprioritise", label: "Deprioritise", note: "Consider after others" },
      { value: "record", label: "For the record", note: "A fact, no effect" },
      { value: "none", label: "No flag", note: null },
    ],
    lookAgainLabel: "Look again on",
    lookAgainOn: input.lookAgainOn,
    copies: lead
      ? `The flag copies the reason above, which ${lead} can read. ${lead} isn’t shown the flag.`
      : "The flag copies the reason above. Only admins are shown the flag.",
    different: "Write a different reason",
    differentLabel: "The flag’s reason",
    personal: `This is personal data about ${first}, who can ask to see it. Leave out health information and allegations of crimes.`,
    mayRead: MAY_READ,
    limit: FLAG_REASON_LIMIT,
  };
}

/** The whole of what an intake adds, for the reader pressing: `flag` only when the route hands one (an admin's). */
export function intakeSheetWords(input: {
  facts: IntakeTakeOffFacts;
  byAdmin: boolean;
  survey: { questions: number; minutes: number } | null;
  flag?: FlagPart;
}): IntakeSheet {
  const { facts } = input;
  const first = line(facts.firstName) || "them";
  return {
    choices: howChoices(facts.firstName),
    happensTitle: "What happens",
    happens: happensWords(facts),
    toldTitle: "Who is told",
    told: toldWords(facts),
    box: facts.personEmailed ? { label: `A line for ${first} (optional)`, hint: `Goes in ${possessive(first)} email, and nowhere else.` } : null,
    reason: {
      label: "Reason, for the team",
      hint: input.byAdmin
        ? `Needed. The lead and admins read it. ${first} isn’t sent it, but can ask to see it.`
        : `Needed. You and the admins read it. ${first} isn’t sent it, but can ask to see it. Leave out anything about health.`,
      mayRead: MAY_READ,
      limit: TEAM_REASON_LIMIT,
    },
    survey: surveyPart({ firstName: facts.firstName, survey: input.survey, personEmailed: facts.personEmailed }),
    keep: `Keep ${first} on`,
    ...(input.flag ? { flag: input.flag } : {}),
  };
}

/** What the sheet starts the survey choice on, until the person pressing chooses: "Send" for "has left", "Don’t send it" otherwise, and never "Send" while it cannot be sent. */
export function surveyStartsOn(how: TakeOffHow | null, open: boolean): boolean {
  return open && how === "left";
}

// ---------------------------------------------------------------------------
// After the press
// ---------------------------------------------------------------------------

/** The question, and a second press, for somebody already off the course. */
export const ALREADY_OFF_COURSE = "They’re already off the course.";

/** The one line the person's email gains when the leaving survey is sent, as its own paragraph. */
export function surveyEmailLine(link: string): string {
  return `If you have two minutes, we’d be glad to know how it went: ${link}`;
}

/** Added to what the press came to when the survey was chosen and could not be added to the person's email. */
export function surveyNotAddedWords(firstName: string): string {
  return `The leaving survey couldn’t be added, so ${possessive(line(firstName) || "their")} email went without it.`;
}

/** The course's History, under People: "Tess Morgan took Amara Okafor off the course." Never a reason. */
export function takenOffHistoryWords(actorName: string, personName: string): string {
  return `${line(actorName) || "Somebody"} took ${line(personName) || "somebody"} off the course.`;
}

/** The course's History, under People: "Tess Morgan recorded that Amara Okafor has left the course." Never a reason. */
export function leftRecordedHistoryWords(actorName: string, personName: string): string {
  return `${line(actorName) || "Somebody"} recorded that ${line(personName) || "somebody"} has left the course.`;
}

// ---------------------------------------------------------------------------
// The person's page, for the course's lead and admins
// ---------------------------------------------------------------------------

/** Where the team's reason sits on a person's page, as the People list's column heads it. */
export const TEAM_REASON_HEADING = "Course team’s reason";

/** Who recorded how their place ended: "Taken off by Tess Morgan", "Recorded as left by Tess Morgan". */
export function endedByWords(how: TakeOffHow, actorName: string): string {
  const by = line(actorName) || "a member of the team";
  return how === "left" ? `Recorded as left by ${by}` : `Taken off by ${by}`;
}

/** "Written by Tess Morgan", under the reason. */
export function writtenByWords(actorName: string): string {
  return `Written by ${line(actorName) || "a member of the team"}`;
}

/** The door on an intake's person page and in the Groups tab's card menu. */
export const TAKE_OFF_THE_COURSE = "Take off the course";
